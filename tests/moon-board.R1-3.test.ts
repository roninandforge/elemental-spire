// @vitest-environment jsdom

import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { makeView } from './render-scene.harness';
import { towerStats } from '../src/sim/towers';

describe('moon-board R1-3: hover range ring', () => {
  function findBuildable(game: any): { tx: number; ty: number } {
    const grid = game.state.grid;
    for (let ty = 0; ty < grid.height; ty++) {
      for (let tx = 0; tx < grid.width; tx++) {
        if (grid.tiles[ty * grid.width + tx] === 'empty') return { tx, ty };
      }
    }
    throw new Error('no buildable tile found');
  }

  it('setHovered(id) positions and scales the ring to the tower range', () => {
    const { view, game } = makeView();
    const v: any = view;

    const tc = findBuildable(game);
    const t = game.placeTower('arc_coil', tc);
    expect(t).not.toBeNull();
    if (!t) throw new Error('setup: placeTower returned null');

    const expectedRange = towerStats(t.type, t.level).range;
    v.setHovered(t.id);

    const ring = v.hoverRing as THREE.Mesh;
    expect(ring).toBeDefined();
    expect(ring.visible).toBe(true);
    expect(ring.position.x).toBeCloseTo(t.pos.x, 5);
    expect(ring.position.y).toBeCloseTo(0.02, 5);
    expect(ring.position.z).toBeCloseTo(t.pos.y, 5);
    expect(ring.scale.x).toBeCloseTo(expectedRange, 5);
    expect(ring.scale.y).toBeCloseTo(expectedRange, 5);
    expect(ring.scale.z).toBe(1);
  });

  it('setHovered(null) hides the ring', () => {
    const { view, game } = makeView();
    const v: any = view;

    const tc = findBuildable(game);
    const t = game.placeTower('arc_coil', tc);
    expect(t).not.toBeNull();
    if (!t) throw new Error('setup: placeTower returned null');

    v.setHovered(t.id);
    const ring = v.hoverRing as THREE.Mesh;
    expect(ring.visible).toBe(true);

    v.setHovered(null);
    expect(ring.visible).toBe(false);
  });

  it('render clears the hover ring when its tower is sold', () => {
    const { view, game } = makeView();
    const v: any = view;

    const tc = findBuildable(game);
    const t = game.placeTower('arc_coil', tc);
    expect(t).not.toBeNull();
    if (!t) throw new Error('setup: placeTower returned null');

    v.setHovered(t.id);
    view.render(1 / 60);
    const ring = v.hoverRing as THREE.Mesh;
    expect(ring.visible).toBe(true);

    game.sellTower(t.id);
    view.render(1 / 60);
    expect(ring.visible).toBe(false);
  });
});
