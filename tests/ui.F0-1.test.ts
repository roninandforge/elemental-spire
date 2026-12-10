// @vitest-environment jsdom
import { Game } from '../src/sim/game';
import { Hud } from '../src/ui/hud';

describe('ui F0-1 speed display', () => {
  it('renders the current speed into speedEl', () => {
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
    hud.speed = 2;
    hud.update();
    expect((hud as any).speedEl.textContent).toContain('2');
    hud.speed = 3;
    hud.update();
    expect((hud as any).speedEl.textContent).toContain('3');
  });
});
