// @vitest-environment jsdom
// F0-7: restart rebuilds scene + effects on the new Game and clears selection.
import { describe, it, expect, vi } from 'vitest';
import { GameController } from '../src/main';
import { Hud } from '../src/ui/hud';

describe('ui F0-7 restart', () => {
  it('rebuilds views for the new game, disposes the old ones, clears selection', () => {
    const ctrl = new GameController(document.createElement('div'), document.createElement('div'), 1);
    const hud = new Hud(document.createElement('div'), ctrl.game, {} as any);
    const built: any[] = [];
    ctrl.viewFactory = (game) => {
      const v = { scene: { game, dispose: vi.fn(), setGhost: vi.fn() }, effects: { dispose: vi.fn() } };
      built.push(v);
      return v;
    };
    const first = ctrl.viewFactory(ctrl.game);
    ctrl.inject(first.scene, first.effects, hud);
    ctrl.selectedTowerType = 'mortar' as any;
    ctrl.selectedTowerId = 7;
    const oldGame = ctrl.game;
    ctrl.restart(2);
    expect(ctrl.game).not.toBe(oldGame);
    expect(first.scene.dispose).toHaveBeenCalled();
    expect(first.effects.dispose).toHaveBeenCalled();
    expect(ctrl.scene).toBe(built[1].scene);
    expect(ctrl.scene.game).toBe(ctrl.game);
    expect((hud as any).game).toBe(ctrl.game);
    expect(ctrl.selectedTowerType).toBeNull();
    expect(ctrl.selectedTowerId).toBeNull();
  });
});
