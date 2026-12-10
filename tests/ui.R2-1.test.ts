// @vitest-environment jsdom
import { Game } from '../src/sim/game';
import { Hud } from '../src/ui/hud';

describe('R2-1 enemies-remaining readout', () => {
  it('shows Wave N in build phase', () => {
    const game = new Game(1);
    const root = document.createElement('div');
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
    const waveEl = (hud as any).waveEl as HTMLElement;
    expect(waveEl.textContent).toBe('Wave 0');
  });

  it('appends (N left) during a wave', () => {
    const game = new Game(1);
    const root = document.createElement('div');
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
    game.startWave();
    const dt = game['state'] ? 0.016666666666666666 : 0.016666666666666666;
    game.step(dt);
    hud.update();
    const waveEl = (hud as any).waveEl as HTMLElement;
    expect(waveEl.textContent).toMatch(/^Wave 1 \(\d+ left\)$/);
  });

  it('reverts to Wave N after wave clears', () => {
    const game = new Game(1);
    const root = document.createElement('div');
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
    game.startWave();
    // run until wave clears
    let guard = 0;
    while (game.state.phase === 'wave' && guard < 100000) {
      game.step(0.016666666666666666);
      guard++;
    }
    hud.update();
    const waveEl = (hud as any).waveEl as HTMLElement;
    expect(waveEl.textContent).toBe(`Wave ${game.state.wave}`);
  });
});
