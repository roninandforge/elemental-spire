// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import * as THREE from 'three';
import { Game } from '../src/sim/game';
import { isBuildable } from '../src/sim/grid';
import type { SimEvent, TileCoord } from '../src/sim/types';
import { juice, setJuice, defaults, motion, shakeOn } from '../src/juice/settings';
import { Sfx } from '../src/audio/sfx';
import { TurretField, popScale, BUILD_POP } from '../src/render/turrets';
import { createLoopState, stepLoop } from '../src/main';
import { settingsPanel } from '../src/ui/hud';

const mem = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), clear: () => mem.clear(),
} });
beforeEach(() => { mem.clear(); setJuice({ ...defaults(), reduceMotion: false }); });

/** A free buildable tile beside the path (walls need one; towers there see the enemies). */
function open(g: Game): TileCoord {
  for (const p of g.state.grid.path) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const tc = { tx: p.tx + dx, ty: p.ty + dy };
    if (isBuildable(g.state.grid, tc) && !g.towerAt(tc)) return tc;
  }
  throw new Error('no open tile');
}

/** A WebAudio stand-in that counts the nodes it was asked to start. */
function fakeAudio() {
  const started: string[] = [];
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = (kind: string): any => ({
    kind, gain: param(), frequency: param(), type: '', buffer: null,
    connect(n: any) { return n; }, start() { started.push(kind); }, stop() {},
  });
  const ctx: any = {
    currentTime: 0, sampleRate: 8000, state: 'running', destination: node('dest'),
    createGain: () => node('gain'), createOscillator: () => node('osc'), createBiquadFilter: () => node('filter'),
    createBufferSource: () => node('noise'), createDynamicsCompressor: () => node('comp'),
    createBuffer: (_c: number, n: number) => ({ getChannelData: () => new Float32Array(n) }),
  };
  return { ctx, started };
}

describe('juice-v1 sim events (feel only: no state change)', () => {
  it('build, upgrade, sell and wall each emit one event at the right place', () => {
    const g = new Game(3), s = g.state;
    s.gold = 10000;
    g.drainEvents();
    const tc = open(g);
    const t = g.placeTower('arc_coil', tc)!;
    expect(g.drainEvents().filter((e) => e.t === 'build')).toEqual([{ t: 'build', towerId: t.id, type: 'arc_coil', at: t.pos }]);
    expect(g.upgradeTower(t.id)).toBe(true);
    expect(g.drainEvents().filter((e) => e.t === 'upgrade')).toEqual([{ t: 'upgrade', towerId: t.id, level: 2, at: t.pos }]);
    expect(g.sellTower(t.id)).toBe(true);
    const sell = g.drainEvents().find((e) => e.t === 'sell') as Extract<SimEvent, { t: 'sell' }>;
    expect(sell.at).toEqual(t.pos);
    expect(sell.refund).toBeGreaterThan(0);
    const w = open(g);
    expect(g.placeWall(w)).toBe(true);
    expect(g.drainEvents().filter((e) => e.t === 'wall')).toEqual([{ t: 'wall', on: true, at: { x: w.tx + 0.5, y: w.ty + 0.5 } }]);
    expect(g.sellWall(w)).toBe(true);
    expect(g.drainEvents().filter((e) => e.t === 'wall').map((e) => (e as any).on)).toEqual([false]);
  });

  it('a refused action emits nothing', () => {
    const g = new Game(3);
    g.state.gold = 0;
    g.drainEvents();
    expect(g.placeTower('arc_coil', open(g))).toBeNull();
    expect(g.upgradeTower(999)).toBe(false);
    expect(g.sellTower(999)).toBe(false);
    expect(g.drainEvents().filter((e) => ['build', 'upgrade', 'sell', 'wall'].includes(e.t))).toEqual([]);
  });

  it('a kill carries the enemy kind', () => {
    const g = new Game(5);
    g.state.gold = 10000;
    for (let i = 0; i < 6; i++) g.placeTower('ballista', open(g));
    g.startWave();
    const kills: SimEvent[] = [];
    for (let i = 0; i < 6000 && !kills.length; i++) { g.step(1 / 30); kills.push(...g.drainEvents().filter((e) => e.t === 'kill')); }
    expect(kills.length).toBeGreaterThan(0);
    expect(typeof (kills[0] as any).kind).toBe('string');
  });
});

describe('juice-v1 settings', () => {
  it('persist, clamp volume, and notify', () => {
    setJuice({ volume: 7, muted: true });
    expect(juice.volume).toBe(1);
    expect(JSON.parse(localStorage.getItem('es.juice')!)).toMatchObject({ volume: 1, muted: true });
    setJuice({ volume: -1 });
    expect(juice.volume).toBe(0);
    setJuice({ volume: NaN as any });
    expect(juice.volume).toBe(0);
  });

  it('reduce motion turns shake off; shake off alone keeps other motion', () => {
    setJuice({ shake: false });
    expect([motion(), shakeOn()]).toEqual([true, false]);
    setJuice({ shake: true, reduceMotion: true });
    expect([motion(), shakeOn()]).toEqual([false, false]);
  });

  it('the panel and the settings stay in step both ways', () => {
    const p = settingsPanel();
    const box = (k: string) => p.querySelector(`[data-k="${k}"]`) as HTMLInputElement;
    setJuice({ muted: true });
    expect(box('muted').checked).toBe(true);
    box('shake').checked = false;
    box('shake').dispatchEvent(new Event('change'));
    expect(juice.shake).toBe(false);
    const vol = box('volume');
    vol.value = '0.25';
    vol.dispatchEvent(new Event('input'));
    expect(juice.volume).toBe(0.25);
  });
});

describe('juice-v1 sound', () => {
  const ev = (e: Partial<SimEvent> & { t: SimEvent['t'] }) => e as SimEvent;

  it('stays silent until unlocked, then plays each event kind', () => {
    const { ctx, started } = fakeAudio(), sfx = new Sfx(() => ctx);
    sfx.handle([ev({ t: 'waveStart' })]);
    expect(started.length).toBe(0);
    sfx.unlock();
    const kinds: SimEvent['t'][] = ['shot', 'explode', 'kill', 'leak', 'waveStart', 'waveEnd', 'gameOver', 'pathGrow',
      'shopOpen', 'shopPick', 'shopReroll', 'interest', 'build', 'upgrade', 'sell', 'wall', 'fuse', 'pulse'];
    for (const t of kinds) {
      const n = started.length;
      ctx.currentTime += 5;
      sfx.handle([ev({ t, element: 'fire', kind: 'grunt', gold: 5, rarity: 'rare', level: 2, on: true } as any)]);
      expect(started.length, t).toBeGreaterThan(n);
    }
  });

  it('a burst of the same sound inside its gap plays once; mute and zero volume play nothing', () => {
    const { ctx, started } = fakeAudio(), sfx = new Sfx(() => ctx);
    sfx.unlock();
    const shots = Array.from({ length: 30 }, () => ev({ t: 'shot', element: 'ice' } as any));
    sfx.handle(shots);
    expect(started.length).toBe(1);
    ctx.currentTime += 1;
    setJuice({ muted: true });
    sfx.handle(shots);
    setJuice({ muted: false, volume: 0 });
    sfx.handle(shots);
    expect(started.length).toBe(1);
  });

  it('never rings more than 24 voices at once', () => {
    const { ctx, started } = fakeAudio(), sfx = new Sfx(() => ctx);
    sfx.unlock();
    const all = ['lightning', 'ice', 'fire', 'kinetic'].map((element) => ev({ t: 'shot', element } as any));
    for (let i = 0; i < 40; i++) { ctx.currentTime += 0.06; sfx.handle([...all, ev({ t: 'fuse' }), ev({ t: 'explode' })]); }
    expect(sfx.voices()).toBeLessThanOrEqual(24);
    expect(started.length).toBeGreaterThan(24);
  });

  it('no AudioContext in this browser: unlock and handle are harmless', () => {
    const sfx = new Sfx(() => null);
    sfx.unlock();
    expect(() => sfx.handle([ev({ t: 'waveStart' })])).not.toThrow();
  });
});

describe('juice-v1 hitstop', () => {
  /** A game whose next step reports a brute kill. */
  const bruteGame = () => {
    const g = new Game(1);
    let fired = false;
    const step = g.step.bind(g);
    g.step = (dt: number) => {
      step(dt);
      if (!fired) { fired = true; (g as any).emit({ t: 'kill', enemyId: 1, towerId: 1, at: { x: 0, y: 0 }, gold: 1, xp: 1, kind: 'brute' }); }
    };
    return g;
  };

  it('a brute kill freezes the sim for 60 ms, then the cooldown stops a second freeze', () => {
    const g = bruteGame(), loop = createLoopState(), t0 = g.state.time;
    stepLoop(loop, g, null, null, null, 1 / 30);
    expect(loop.hitstop).toBeCloseTo(0.06);
    const frozen = g.state.time;
    stepLoop(loop, g, null, null, null, 0.03);
    expect(g.state.time).toBe(frozen);
    for (let i = 0; i < 4; i++) stepLoop(loop, g, null, null, null, 0.03);
    expect(g.state.time).toBeGreaterThan(frozen);
    expect(frozen).toBeGreaterThan(t0);
  });

  it('F0-1/2: the freeze starts at once, and a second brute kill inside the cooldown does not freeze', () => {
    const g = new Game(1), loop = createLoopState(), step = g.step.bind(g);
    let steps = 0;
    g.step = (dt: number) => { step(dt); steps++; (g as any).emit({ t: 'kill', enemyId: steps, towerId: 1, at: { x: 0, y: 0 }, gold: 1, xp: 1, kind: 'brute' }); };
    stepLoop(loop, g, null, null, null, 0.1);   // 3 fixed steps queued; the first kill stops the rest
    expect([steps, loop.accumulator]).toEqual([1, 0]);   // F1-1: the rest is dropped, no catch-up burst later
    let freezes = 0;
    for (let i = 0; i < 15; i++) {          // 0.45 s: freeze 0.06 + cooldown 0.4 still running, kills every step
      const was = loop.hitstop;
      stepLoop(loop, g, null, null, null, 0.03);
      if (!was && loop.hitstop) freezes++;
    }
    expect(freezes).toBe(0);
    let again = false;
    for (let i = 0; i < 3 && !again; i++) { stepLoop(loop, g, null, null, null, 0.03); again = loop.hitstop > 0; }
    expect(again).toBe(true);   // cooldown over: the next brute kill freezes again
  });

  it('F0-3: a corrupt saved volume is clamped on load', async () => {
    mem.set('es.juice', JSON.stringify({ volume: 9, muted: 'yes' }));
    const { vi } = await import('vitest');
    vi.resetModules();
    const fresh = await import('../src/juice/settings');
    expect(fresh.juice.volume).toBe(1);
    expect(fresh.juice.muted).toBe(true);
    mem.clear();   // F1-3: leave no corrupt save behind
  });

  it('reduce motion: no freeze', () => {
    setJuice({ reduceMotion: true });
    const g = bruteGame(), loop = createLoopState();
    stepLoop(loop, g, null, null, null, 1 / 30);
    expect(loop.hitstop).toBe(0);
  });

  it('sound hears every event the loop steps', () => {
    const g = new Game(1), loop = createLoopState(), seen: SimEvent[] = [];
    g.startWave();
    stepLoop(loop, g, null, null, null, 0.1, 5, { handle: (e) => seen.push(...e) });
    expect(seen.some((e) => e.t === 'waveStart')).toBe(true);
  });
});

describe('juice-v1 build pop', () => {
  it('starts at 0, overshoots, settles to 1 by BUILD_POP; a level-up bumps; reduce motion is flat', () => {
    expect(popScale(0, 0)[0]).toBeCloseTo(0);
    const peak = Math.max(...Array.from({ length: 45 }, (_, i) => popScale(i / 100, 0)[0]));
    expect(peak).toBeGreaterThan(1.05);
    expect(popScale(BUILD_POP, 0)).toEqual([1, 1]);
    const [w, h] = popScale(1, 0.25);
    expect(h).toBeGreaterThan(1.1);
    expect(w).toBeGreaterThan(1);
    setJuice({ reduceMotion: true });
    expect(popScale(0, 0.25)).toEqual([1, 1]);
  });

  it('only a built tower pops; one already standing is drawn at rest', () => {
    const scene = new THREE.Scene(), f = new TurretField(scene), none = () => null;
    const mk = (id: number, x: number): any => ({ id, type: 'arc_coil', element: 'lightning', tile: { tx: x, ty: 5 }, pos: { x, y: 5 }, level: 1, cooldown: 0, priority: 'first', kills: 0, damageDealt: 0, spent: 0 });
    const old = mk(1, 3), fresh = mk(2, 7);
    f.sync([old], none, 0.016);
    f.pop(2);
    f.sync([old, fresh], none, 0.016);
    expect(f.view(1)!.pop).toBe(1);
    expect(f.view(2)!.pop).toBeLessThan(0.5);
    for (let i = 0; i < 40; i++) f.sync([old, fresh], none, 0.016);
    expect(f.view(2)!.pop).toBe(1);
    f.pop(1);   // an already-synced tower can be popped again
    f.sync([old, fresh], none, 0.016);
    expect(f.view(1)!.pop).toBeLessThan(0.5);
  });
});
