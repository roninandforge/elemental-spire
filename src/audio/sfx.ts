import type { SimEvent, Element, Rarity } from '../sim/types';
import { juice, onJuice } from '../juice/settings';

/** juice-v1: every sound is synthesised with WebAudio (no asset files). The context opens on the first user gesture
 *  (browsers block audio before one); each sound has a minimum gap so a 3x-speed wave cannot turn into noise. */
const MAX_VOICES = 24, MOST_LAYERS = 5;   // a legendary pick rings 5 voices: refuse before it could pass the cap
const RARE: Record<Rarity, number[]> = { common: [660, 880], uncommon: [660, 990], rare: [660, 880, 1320], legendary: [523, 659, 784, 1047, 1319] };

export class Sfx {
  ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private last = new Map<string, number>();
  private ends: number[] = [];

  constructor(private make: () => AudioContext | null = () => {
    const C = (globalThis as any).AudioContext ?? (globalThis as any).webkitAudioContext;
    return C ? new C() : null;
  }) {
    onJuice(() => this.level());
  }

  /** Call from a click or key handler; safe to call on every one. */
  unlock(): void {
    if (!this.ctx) {
      const c = this.make();
      if (!c) return;
      this.ctx = c;
      this.out = c.createGain();
      this.out.connect(c.createDynamicsCompressor()).connect(c.destination);
      const n = c.sampleRate >> 1, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = b;
      this.level();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume?.();
  }

  level(): void { if (this.out) this.out.gain.value = juice.muted ? 0 : juice.volume; }

  /** Sounds still ringing (the voice cap; tests). */
  voices(): number { const t = this.ctx?.currentTime ?? 0; return (this.ends = this.ends.filter((e) => e > t)).length; }

  handle(evs: readonly SimEvent[]): void {
    if (!this.ctx || juice.muted || juice.volume <= 0) return;
    for (const e of evs) {
      switch (e.t) {
        case 'shot': this.shot(e.element); break;
        case 'pulse': this.gate('pulse', 0.15, () => this.tone('triangle', 620, 300, 0.18, 0.12)); break;
        case 'hit': if (e.crit) this.gate('crit', 0.06, () => this.tone('square', 1800, 1400, 0.05, 0.08)); break;
        case 'explode': this.gate('boom', 0.08, () => { this.noise(0.4, 0.5, 'lowpass', 900, 90); this.tone('sine', 90, 38, 0.35, 0.5); }); break;
        case 'kill': this.gate(`kill:${e.kind}`, 0.04, () => {
          if (e.kind === 'brute') { this.noise(0.25, 0.35, 'bandpass', 500, 160); this.tone('sine', 160, 60, 0.3, 0.4); }
          else this.tone('triangle', 520 + Math.min(e.gold, 20) * 22, 1100, 0.07, 0.16);
        }); break;
        case 'leak': this.gate('leak', 0.25, () => { this.tone('sawtooth', 233, 220, 0.32, 0.22); this.tone('sawtooth', 220, 207, 0.32, 0.22, 0.16); }); break;
        case 'waveStart': this.gate('horn', 1, () => { for (const f of [110, 165, 220]) this.tone('sawtooth', f, f, 0.9, 0.14, 0, 'lowpass', 900); }); break;
        case 'waveEnd': this.gate('clear', 1, () => [523, 659, 784].forEach((f, i) => this.tone('triangle', f, f, 0.22, 0.18, i * 0.08))); break;
        case 'gameOver': this.gate('over', 2, () => this.tone('sawtooth', 220, 55, 1.6, 0.3, 0, 'lowpass', 700)); break;
        case 'pathGrow': this.gate('grow', 0.5, () => this.noise(0.6, 0.25, 'lowpass', 220, 60)); break;
        case 'shopOpen': this.gate('shop', 0.5, () => this.tone('sine', 784, 784, 0.3, 0.12, 0.25)); break;
        case 'shopPick': this.gate('pick', 0.05, () => RARE[e.rarity].forEach((f, i) => this.tone('triangle', f, f, 0.16, 0.16, i * 0.05))); break;
        case 'shopReroll': this.gate('reroll', 0.05, () => this.noise(0.18, 0.3, 'bandpass', 2400, 600)); break;
        case 'interest': case 'sell': this.gate('coin', 0.05, () => this.coin()); break;
        case 'build': this.gate('build', 0.05, () => { this.noise(0.06, 0.4, 'highpass', 3000, 3000); this.tone('square', 150, 90, 0.14, 0.22); }); break;
        case 'upgrade': this.gate('up', 0.05, () => this.tone('triangle', 440, 880 + e.level * 60, 0.25, 0.2)); break;
        case 'wall': this.gate('wall', 0.05, () => this.tone('square', e.on ? 110 : 160, e.on ? 70 : 220, 0.1, 0.18)); break;
        case 'fuse': this.gate('fuse', 0.2, () => [392, 494, 587, 740].forEach((f, i) => this.tone('sine', f, f * 2, 0.5, 0.14, i * 0.04))); break;
      }
    }
  }

  private shot(el: Element): void {
    this.gate(`shot:${el}`, 0.05, () => {
      if (el === 'lightning') { this.noise(0.08, 0.25, 'bandpass', 5000, 1500); this.tone('square', 1800, 400, 0.08, 0.1); }
      else if (el === 'ice') this.tone('sine', 1300, 900, 0.12, 0.12);
      else if (el === 'fire') { this.tone('sine', 130, 50, 0.22, 0.35); this.noise(0.15, 0.2, 'lowpass', 600, 150); }
      else { this.tone('square', 320, 80, 0.06, 0.2); this.noise(0.04, 0.3, 'highpass', 4000, 4000); }
    });
  }

  private coin(): void { this.tone('square', 988, 988, 0.06, 0.1); this.tone('square', 1319, 1319, 0.18, 0.1, 0.06); }

  private gate(key: string, gap: number, play: () => void): void {
    const t = this.ctx!.currentTime;
    if (t - (this.last.get(key) ?? -1e9) < gap || this.voices() + MOST_LAYERS > MAX_VOICES) return;
    this.last.set(key, t);
    play();
  }

  private env(vol: number, at: number, dur: number): GainNode {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + Math.min(0.01, dur / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    g.connect(this.out!);
    this.ends.push(at + dur);
    return g;
  }

  private tone(w: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0, filt?: BiquadFilterType, ff = 1000): void {
    const c = this.ctx!, at = c.currentTime + delay, o = c.createOscillator();
    o.type = w;
    o.frequency.setValueAtTime(f0, at);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), at + dur);
    const g = this.env(vol, at, dur);
    if (filt) { const f = c.createBiquadFilter(); f.type = filt; f.frequency.value = ff; o.connect(f).connect(g); } else o.connect(g);
    o.start(at); o.stop(at + dur + 0.02);
  }

  private noise(dur: number, vol: number, filt: BiquadFilterType, f0: number, f1: number): void {
    const c = this.ctx!, at = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter();
    s.buffer = this.noiseBuf;
    f.type = filt;
    f.frequency.setValueAtTime(f0, at);
    f.frequency.exponentialRampToValueAtTime(Math.max(1, f1), at + dur);
    s.connect(f).connect(this.env(vol, at, dur));
    s.start(at); s.stop(at + dur + 0.02);
  }
}
