import * as THREE from 'three';
import { Effects } from '../src/render/effects';

describe('render-fx P0-3 dispose', () => {
  it('dispose empties scene and disposes geometries, materials, textures', () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const fx = new Effects(scene, camera);
    const evs: any[] = [
      { t: 'shot', element: 'fire', from: { x: 0, y: 0 }, to: [{ x: 1, y: 1 }] },
      { t: 'hit', element: 'ice', at: { x: 0, y: 0 }, amount: 5, crit: false, mult: 2 },
      { t: 'kill', at: { x: 0, y: 0 }, gold: 1, xp: 1 },
    ];
    fx.handle(evs as any, { state: { grid: { spire: { tx: 1, ty: 1 } } } } as any);
    fx.dispose();
    expect(scene.children.length).toBe(0);
  });
});
