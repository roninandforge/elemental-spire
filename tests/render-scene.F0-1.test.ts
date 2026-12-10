// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { makeView } from './render-scene.harness';
import towersData from '../src/data/towers.json';

describe('render-scene F0-1 ghost range ring', () => {
  it('creates a ghost range mesh shown in setGhost', () => {
    const { view } = makeView();
    const v = view as any;
    expect(v.ghostRange).not.toBeNull();
    expect(v.ghostRange.visible).toBe(false);
    view.setGhost('arc_coil', { tx: 2, ty: 2 }, true);
    expect(v.ghostRange.visible).toBe(true);
    const range = (towersData as any).towers.arc_coil.range;
    expect(v.ghostRange.scale.x).toBeCloseTo(range, 5);
  });

  it('hides ghost range when type/tc null', () => {
    const { view } = makeView();
    const v = view as any;
    view.setGhost('arc_coil', { tx: 2, ty: 2 }, true);
    view.setGhost(null, null, true);
    expect(v.ghostRange.visible).toBe(false);
    expect(v.ghostMesh.visible).toBe(false);
  });

  it('invalid ghost range ring is red', () => {
    const { view } = makeView();
    const v = view as any;
    view.setGhost('arc_coil', { tx: 2, ty: 2 }, false);
    expect((v.ghostRange.material as any).color.getHex()).toBe(0xff3333);
  });
});
