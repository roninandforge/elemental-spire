// @vitest-environment jsdom

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Game } from '../src/sim/game';
import { Hud } from '../src/ui/hud';

describe('moon-board R2-5 wave banner fade', () => {
  it('animates opacity 0->1 on show and fades out before hide', () => {
    vi.useFakeTimers();
    const root = document.createElement('div');
    document.body.appendChild(root);
    const game = new Game(1);
    const hud = new Hud(root, game, {
      onPickTower: () => {}, onPlace: () => {}, onSelectTower: () => {},
      onStartWave: () => game.startWave(), onUpgrade: () => {}, onSell: () => {},
      onCyclePriority: () => {}, onRestart: () => {}, onPause: () => {}, onCycleSpeed: () => {},
    });
    const banner = (hud as any).waveBanner as HTMLElement;
    expect(banner.style.pointerEvents).toBe('none');
    game.startWave();
    (hud as any).onEvents?.([{ t: 'waveStart', wave: 1 }]);
    expect(banner.textContent).toBe('HIVE CONTACT — WAVE 1');
    expect(banner.style.display).toBe('block');
    // after full 2.5s + fade, display hidden
    vi.advanceTimersByTime(2600);
    expect(banner.style.display).toBe('none');
    vi.useRealTimers();
  });

  it('F2-1/F2-2: fades in, fades out from 2300 ms, hides at 2500 ms; a re-show during the fade survives', () => {
    vi.useFakeTimers();
    const root = document.createElement('div');
    document.body.appendChild(root);
    const game = new Game(1);
    const noop = () => {};
    const hud = new Hud(root, game, { onPickTower: noop, onPlace: noop, onSelectTower: noop, onStartWave: noop,
      onUpgrade: noop, onSell: noop, onCyclePriority: noop, onRestart: noop, onPause: noop, onCycleSpeed: noop });
    const b = (hud as any).waveBanner as HTMLElement;
    hud.showWaveBanner(1);
    expect(b.style.opacity).toBe('1');
    expect(b.style.transition).toContain('opacity');
    vi.advanceTimersByTime(2350);                 // fading
    expect(b.style.opacity).toBe('0');
    expect(b.style.display).toBe('block');
    hud.showWaveBanner(2);                        // re-show mid-fade
    vi.advanceTimersByTime(200);                  // the old 200 ms hide must not fire
    expect(b.style.display).toBe('block');
    expect(b.style.opacity).toBe('1');
    expect(b.textContent).toContain('WAVE 2');
    vi.advanceTimersByTime(2400);
    expect(b.style.display).toBe('none');
    vi.useRealTimers();
  });
});
