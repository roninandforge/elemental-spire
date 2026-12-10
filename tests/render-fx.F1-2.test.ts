import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { Effects } from '../src/render/effects';

describe('render-fx F1-2 camera shake', () => {
  it('offset magnitude bounded by MAX_SHAKE*0.08 and camera returns to base after decay', () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const base = { x: camera.position.x, y: camera.position.y, z: camera.position.z };
    const fx = new Effects(scene, camera);
    // trigger shake via explode event
    (fx as any).handle([{ t: 'explode', element: 'fire', at: { x: 1, y: 1 }, radius: 1 }], { state: { grid: { spire: { tx: 0, ty: 0 } } } } as any);
    const rnd = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    fx.update(0.001);
    const off = (fx as any).shakeOffset;
    expect(Math.abs(off.x)).toBeLessThanOrEqual(1.0 * 0.08 + 1e-9);
    expect(Math.abs(off.z)).toBeLessThanOrEqual(1.0 * 0.08 + 1e-9);
    // decay fully
    for (let i = 0; i < 100; i++) fx.update(0.1);
    expect(camera.position.x).toBeCloseTo(base.x, 5);
    expect(camera.position.y).toBeCloseTo(base.y, 5);
    expect(camera.position.z).toBeCloseTo(base.z, 5);
    rnd.mockRestore();
    fx.dispose();
  });
});
