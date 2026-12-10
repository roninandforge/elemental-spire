// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { Hud } from '../src/ui/hud';

describe('ui R3-3 owned count badge', () => {
  it('shows (xN) badge when towers of a type are owned', () => {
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
    // place one ballista
    const tc = { tx: 0, ty: 0 };
    // find a buildable empty tile
    let placed = false;
    for (let y = 0; y < game.state.grid.height && !placed; y++) {
      for (let x = 0; x < game.state.grid.width && !placed; x++) {
        const c = { tx: x, ty: y };
        if (game.canPlace('ballista', c).ok) {
          game.placeTower('ballista', c);
          placed = true;
        }
      }
    }
    hud.update();
    const btns = Array.from(root.querySelectorAll('button')) as HTMLButtonElement[];
    const ballistaBtn = btns.find((b) => b.dataset.type === 'ballista');
    expect(ballistaBtn).toBeTruthy();
    const badge = ballistaBtn!.querySelector('[data-count]') as HTMLElement;
    expect(badge.textContent).toBe('(x1)');
  });

  it('shows no badge when none owned', () => {
    const root = document.createElement('div');
    const game = new Game(2);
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
    const btns = Array.from(root.querySelectorAll('button')) as HTMLButtonElement[];
    const arcBtn = btns.find((b) => b.dataset.type === 'arc_coil');
    const badge = arcBtn!.querySelector('[data-count]') as HTMLElement;
    expect(badge.textContent).toBe('');
  });
});
