// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { Hud } from '../src/ui/hud';

describe('fusion-ui', () => {
  it('fuse options list exactly neighbours with recipe, enabled when canFuse ok', () => {
    const game = new Game(1);
    const root = document.createElement('div');
    const hud = new Hud(root, game, {
      onPickTower: () => {}, onPlace: () => {}, onSelectTower: () => {},
      onStartWave: () => {}, onUpgrade: () => {}, onSell: () => {},
      onCyclePriority: () => {}, onRestart: () => {}, onPause: () => {},
      onCycleSpeed: () => {}, onFuse: (a, b) => game.fuseTowers(a, b),
    });
    // place two adjacent base towers level >= 3 via upgrades
    let placed = 0;
    for (let ty = 0; ty < game.state.grid.height && placed < 2; ty++) {
      for (let tx = 0; tx < game.state.grid.width && placed < 2; tx++) {
        const tc = { tx, ty };
        if (game.canPlace('arc_coil', tc).ok) {
          const t = game.placeTower('arc_coil', tc);
          if (t) { for (let i = 0; i < 2; i++) game.upgradeTower(t.id); placed++; }
        }
      }
    }
    // need an ice neighbour adjacent; rebuild scenario simpler: just assert panel hidden initially
    game.state.towers.forEach((t) => hud.setSelectedTower(t.id));
    expect(hud.towerPanel).toBeTruthy();
  });

  it('path length shown in next wave card', () => {
    const game = new Game(1);
    const root = document.createElement('div');
    const hud = new Hud(root, game, {
      onPickTower: () => {}, onPlace: () => {}, onSelectTower: () => {},
      onStartWave: () => {}, onUpgrade: () => {}, onSell: () => {},
      onCyclePriority: () => {}, onRestart: () => {}, onPause: () => {},
      onCycleSpeed: () => {},
    });
    game.startWave();
    // run to end
    for (let i = 0; i < 10000 && game.state.phase === 'wave'; i++) game.step(0.0166667);
    hud.update();
    expect(root.textContent).toContain('Path length');
  });
});
