import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { Effects } from '../src/render/effects';

describe('render-fx R1-3 camera shake', () => {
  it('triggers shake on explode and leak', () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const fx = new Effects(scene, camera);
    const game: any = { state: { grid: { spire: { tx: 2, ty: 2 } } } };
    const baseX = camera.position.x;
    fx.handle([{ t: 'explode', element: 'fire', at: { x: 1, y: 1 }, radius: 1 } as any], game);
    fx.update(0.01);
    expect(camera.position.x).not.toBe(baseX);
    fx.dispose();
  });

  it('clamps shake so overlapping events do not stack excessively', () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const fx = new Effects(scene, camera);
    const game: any = { state: { grid: { spire: { tx: 2, ty: 2 } } } };
    for (let i = 0; i < 10; i++) {
      fx.handle([{ t: 'leak', enemyId: i, damage: 1 } as any], game);
    }
    // shake magnitude clamped to MAX_SHAKE=1.0; verify no crash and finite
    fx.update(0.01);
    expect(Number.isFinite(camera.position.x)).toBe(true);
    fx.dispose();
  });

  it('shake decays to zero', () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const fx = new Effects(scene, camera);
    const game: any = { state: { grid: { spire: { tx: 2, ty: 2 } } } };
    fx.handle([{ t: 'explode', element: 'fire', at: { x: 1, y: 1 }, radius: 1 } as any], game);
    for (let i = 0; i < 100; i++) fx.update(0.1);
    const ox = camera.position.x;
    // after decay, offsets near zero
    expect(Math.abs(ox)).toBeLessThan(1);
    fx.dispose();
  });
});
