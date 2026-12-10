// R3-4 cached geometries. Rewritten (F3-2): the old tests ended in expect(true).
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Effects } from '../src/render/effects';
import type { SimEvent } from '../src/sim/types';

const game = { state: { grid: { spire: { tx: 0, ty: 0 } } } } as any;
const hit = (id: number): SimEvent => ({ t: 'hit', enemyId: id, element: 'fire', at: { x: 1, y: 1 }, amount: 5, crit: false, mult: 1 } as any);

function sparkGeoms(scene: THREE.Scene): Set<THREE.BufferGeometry> {
  const s = new Set<THREE.BufferGeometry>();
  scene.traverse((o: any) => { if (o.isMesh && o.geometry?.type === 'SphereGeometry') s.add(o.geometry); });
  return s;
}

describe('render-fx R3-4 cached geometries', () => {
  it('sparks from many hits share one cached geometry, and the pool stays at its cap', () => {
    const scene = new THREE.Scene();
    const fx = new Effects(scene, new THREE.PerspectiveCamera());
    fx.setDamageNumbers(false);
    for (let i = 0; i < 500; i++) fx.handle([hit(i)], game);
    expect((fx as any).pool.length).toBeLessThanOrEqual(256);
    const geoms = sparkGeoms(scene);
    expect(geoms.size).toBeGreaterThan(0);
    expect(geoms.size).toBeLessThanOrEqual(2); // small + large templates, never one per spark
    fx.dispose();
  });

  it('dispose frees the shared templates and leaves the scene empty', () => {
    const scene = new THREE.Scene();
    const fx = new Effects(scene, new THREE.PerspectiveCamera());
    fx.setDamageNumbers(false);
    fx.handle([hit(1), hit(2)], game);
    const geoms = [...sparkGeoms(scene)];
    const freed = new Set<THREE.BufferGeometry>();
    for (const g of geoms) g.addEventListener('dispose', () => freed.add(g));
    fx.dispose();
    expect(freed.size).toBe(geoms.length);
    expect(sparkGeoms(scene).size).toBe(0);
  });
});
