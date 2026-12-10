// @vitest-environment jsdom
// F1-5 (refactor, not a bug): the ring reads towerStats, the single source of the spec's range + 0.15*(level-1).
import { describe, it, expect } from 'vitest';
import { makeView } from './render-scene.harness';
import { towerStats } from '../src/sim/towers';

describe('render-scene F1-5 selected ring uses data range', () => {
  it('ring scale equals towerStats range for the tower level', () => {
    const { view } = makeView();
    const v = view as any;
    const t = { id: 1, type: 'frost_spire', level: 3, pos: { x: 4.5, y: 4.5 } } as any;
    v.game.state.towers.push?.(t);
    view.setSelected(t.id);
    const want = towerStats(t.type, t.level).range;
    expect(v.selectedRing.visible).toBe(true);
    expect(v.selectedRing.scale.x).toBeCloseTo(want, 6);
  });
});
