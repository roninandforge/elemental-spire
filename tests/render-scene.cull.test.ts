// @vitest-environment jsdom
// instanced enemy meshes start empty; three r170 caches the bounding sphere on first render,
// so a culled empty mesh never shows enemies in a real browser. They must not be frustum-culled.
import { describe, it, expect } from 'vitest';
import { makeView } from './render-scene.harness';

describe('render-scene dynamic instanced meshes', () => {
  it('enemy meshes and HP bars are never frustum-culled', () => {
    const { view } = makeView();
    const v = view as any;
    expect(v.enemyMeshes.size).toBeGreaterThan(0);
    for (const m of v.enemyMeshes.values()) expect(m.frustumCulled).toBe(false);
    for (const b of v.enemyHpBars.values()) expect(b.frustumCulled).toBe(false);
  });
});
