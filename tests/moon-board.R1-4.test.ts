// @vitest-environment jsdom

import { describe, it, expect, vi } from 'vitest';
import { Game } from '../src/sim/game';
import { Hud } from '../src/ui/hud';

describe('moon-board R1-4 wave banner a11y', () => {
  it('wave banner has role=status, aria-live=polite, aria-atomic=true and pointer-events:none', () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const game = new Game(1);
    const noop = () => {};
    const hud = new Hud(root, game, {
      onPickTower: noop, onPlace: noop, onSelectTower: noop, onStartWave: noop,
      onUpgrade: noop, onSell: noop, onCyclePriority: noop, onRestart: noop,
      onPause: noop, onCycleSpeed: noop,
    });
    const banner = (hud as any).waveBanner as HTMLElement;
    expect(banner).not.toBeNull();
    expect(banner.id).toBe('wave-banner');
    expect(banner.getAttribute('role')).toBe('status');
    expect(banner.getAttribute('aria-live')).toBe('polite');
    expect(banner.getAttribute('aria-atomic')).toBe('true');
    expect(banner.style.pointerEvents).toBe('none');
  });

  it('wave banner shows "HIVE CONTACT — WAVE n" on wave start and hides after 2.5s (fake timers)', () => {
    vi.useFakeTimers();
    const root = document.createElement('div');
    document.body.appendChild(root);
    const game = new Game(1);
    const noop = () => {};
    const hud = new Hud(root, game, {
      onPickTower: noop, onPlace: noop, onSelectTower: noop, onStartWave: noop,
      onUpgrade: noop, onSell: noop, onCyclePriority: noop, onRestart: noop,
      onPause: noop, onCycleSpeed: noop,
    });
    const banner = (hud as any).waveBanner as HTMLElement;
    game.startWave();
    (hud as any).onEvents?.([{ t: 'waveStart', wave: 1 }]);
    expect(banner.textContent).toBe('HIVE CONTACT — WAVE 1');
    expect(banner.style.display).not.toBe('none');
    vi.advanceTimersByTime(2600);
    expect(banner.style.display).toBe('none');
    vi.useRealTimers();
  });

  it('wave banner is hidden initially before any wave', () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const game = new Game(1);
    const noop = () => {};
    const hud = new Hud(root, game, {
      onPickTower: noop, onPlace: noop, onSelectTower: noop, onStartWave: noop,
      onUpgrade: noop, onSell: noop, onCyclePriority: noop, onRestart: noop,
      onPause: noop, onCycleSpeed: noop,
    });
    const banner = (hud as any).waveBanner as HTMLElement;
    expect(banner.style.display).toBe('none');
  });
});
