// @vitest-environment jsdom
import { Game } from '../src/sim/game';
import { isBuildable } from '../src/sim/grid';
import { makeView } from './render-scene.harness';

describe('render-scene F0-5 turret target selection', () => {
  it('does not rotate turret when only enemy is out of range', () => {
    const { view, game } = makeView();
    // place a tower
    // path-plan: (1,1) can be a planned route tile now; use the first buildable tile
    let at = { tx: 1, ty: 1 };
    for (let i = 0; i < 625 && !isBuildable(game.state.grid, at); i++) at = { tx: i % 25, ty: (i / 25) | 0 };
    const tower = game.placeTower('arc_coil', at);
    expect(tower).not.toBeNull();
    // spawn an enemy far away by injecting
    const enemy = (game as any).state.enemies[0];
    // ensure no enemies in range by not starting wave; instead manually add a far enemy
    // Use game internals: push a fake enemy far away
    const farEnemy = {
      id: 999, kind: 'swarmer', element: 'fire', hp: 10, maxHp: 10, armor: 0,
      baseSpeed: 1, distance: 0, pos: { x: 24, y: 24 }, slowFactor: 1, slowUntil: 0,
      burnDps: 0, burnUntil: 0, shred: 0, reward: 1, xp: 1, leakDamage: 1, alive: true, leaked: false,
    };
    (game as any).state.enemies.push(farEnemy);
    (view as any).render(0.016);
    // turret rotation should remain default (0) since no in-range target (read via towerView, 2026-11-01)
    expect(view.towerView(tower!.id)!.yaw).toBe(0);
  });
});
