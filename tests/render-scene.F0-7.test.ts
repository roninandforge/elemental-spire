// @vitest-environment jsdom
// hive: body bounding-sphere radius = the enemies.json radius within 10 %.
import { describe, it, expect } from 'vitest';
import { makeView } from './render-scene.harness';
import enemiesData from '../src/data/enemies.json';

describe('render-scene F0-7: enemy radii read from data', () => {
  for (const kind of ['swarmer', 'runner', 'brute'] as const) {
    it(`${kind} body is sized by enemies.json radius`, () => {
      const geo = (makeView().view as any).enemyMeshes.get(kind).geometry;
      geo.computeBoundingSphere();
      const r = enemiesData.enemies[kind].radius;
      expect(Math.abs(geo.boundingSphere.radius - r) / r).toBeLessThanOrEqual(0.1);
    });
  }
});
