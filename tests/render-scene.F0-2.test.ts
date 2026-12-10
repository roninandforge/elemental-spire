// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { makeView } from './render-scene.harness';

describe('render-scene F0-2 selected ring scales to tower range', () => {
  it('scales selected ring to the selected tower range', () => {
    const { view, game } = makeView();
    game.placeTower('arc_coil', { tx: 5, ty: 5 });
    const t = game.state.towers[0];
    (view as any).setSelected(t.id);
    const ring = (view as any).selectedRing as any;
    expect(ring.visible).toBe(true);
    // arc_coil range 3.0 at level 1
    expect(ring.scale.x).toBeCloseTo(3.0, 5);
  });

  it('uses different range for mortar', () => {
    const { view, game } = makeView();
    game.placeTower('mortar', { tx: 6, ty: 6 });
    const t = game.state.towers[0];
    (view as any).setSelected(t.id);
    const ring = (view as any).selectedRing as any;
    expect(ring.scale.x).toBeCloseTo(4.5, 5);
  });

  it('hides ring when null', () => {
    const { view } = makeView();
    (view as any).setSelected(null);
    const ring = (view as any).selectedRing as any;
    expect(ring.visible).toBe(false);
  });
});
