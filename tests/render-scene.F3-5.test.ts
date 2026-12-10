// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { makeView } from './render-scene.harness';
import { createEnemy } from '../src/sim/enemies';

describe('render-scene F3-5 mortar minRange', () => {
  it('mortar with enemy at distance 0.5 gets no target; at 2.0 gets one', () => {
    const { view, game } = makeView();
    // find a buildable tile
    const grid = game.state.grid;
    let tc: { tx: number; ty: number } | null = null;
    for (let ty = 0; ty < grid.height; ty++) {
      for (let tx = 0; tx < grid.width; tx++) {
        if (grid.tiles[ty * grid.width + tx] === 'empty') { tc = { tx, ty }; break; }
      }
      if (tc) break;
    }
    const tower = game.placeTower('mortar', tc!);
    expect(tower).not.toBeNull();

    // enemy at distance 0.5 (inside minRange 1.0) -> no target
    const e1 = createEnemy(999, 'swarmer', 'fire', 1, grid);
    e1.pos = { x: tower!.pos.x + 0.5, y: tower!.pos.y };
    e1.alive = true;
    game.state.enemies.push(e1);
    const t1 = (view as any).findTarget(tower);
    expect(t1).toBeNull();

    // enemy at distance 2.0 -> target
    e1.pos = { x: tower!.pos.x + 2.0, y: tower!.pos.y };
    const t2 = (view as any).findTarget(tower);
    expect(t2).not.toBeNull();
  });
});
