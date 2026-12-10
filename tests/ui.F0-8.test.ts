// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { Hud } from '../src/ui/hud';
import { GameController } from '../src/main';

describe('F0-8 picked tower sync', () => {
  it('syncs hud picked tower on hotkey pick', () => {
    const root = document.createElement('div');
    const game = new Game(1);
    const ctrl = new GameController(root, root, 1);
    const hud = new Hud(root, game, {
      onPickTower: (t) => { ctrl.selectedTowerType = t; },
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
    ctrl.inject(null, null, hud);
    ctrl.handleKey('1');
    expect((hud as any).pickedTower).toBe('arc_coil');
  });

  it('clears hud picked tower on escape', () => {
    const root = document.createElement('div');
    const game = new Game(1);
    const ctrl = new GameController(root, root, 1);
    const hud = new Hud(root, game, {
      onPickTower: (t) => { ctrl.selectedTowerType = t; },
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
    ctrl.inject(null, null, hud);
    ctrl.handleKey('1');
    ctrl.handleKey('Escape');
    expect((hud as any).pickedTower).toBeNull();
  });
});
