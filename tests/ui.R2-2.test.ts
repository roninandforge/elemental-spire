// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { Hud } from '../src/ui/hud';

describe('ui R2-2 toast', () => {
  it('pushes a toast on kill event', () => {
    const root = document.createElement('div');
    const game = new Game(1);
    const hud = new Hud(root, game, {
      onPickTower: () => {},
      onPlace: () => {},
      onSelectTower: () => {},
      onStartWave: () => {},
      onUpgrade: () => {},
      onSell: () => {},
      onCyclePriority: () => {},
      onRestart: () => {},
      onPause: () => {},
      onCycleSpeed: () => {},
    });
    hud.onEvents([{ t: 'kill', enemyId: 1, towerId: 1, at: { x: 0, y: 0 }, gold: 12, xp: 1 }]);
    const toasts = root.querySelectorAll('div');
    let found = false;
    toasts.forEach((d) => { if (d.textContent === '+12g') found = true; });
    expect(found).toBe(true);
  });

  it('caps visible toasts at 6', () => {
    const root = document.createElement('div');
    const game = new Game(1);
    const hud = new Hud(root, game, {
      onPickTower: () => {},
      onPlace: () => {},
      onSelectTower: () => {},
      onStartWave: () => {},
      onUpgrade: () => {},
      onSell: () => {},
      onCyclePriority: () => {},
      onRestart: () => {},
      onPause: () => {},
      onCycleSpeed: () => {},
    });
    const evs = Array.from({ length: 8 }, (_, i) => ({ t: 'kill', enemyId: i, towerId: 1, at: { x: 0, y: 0 }, gold: 5, xp: 1 }));
    hud.onEvents(evs);
    const container = (hud as any).toastContainer as HTMLElement;
    expect(container.children.length).toBeLessThanOrEqual(6);
  });
});
