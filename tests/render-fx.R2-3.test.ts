// render-fx R2-3 damage numbers
import * as THREE from 'three';
import { Effects } from '../src/render/effects';

describe('render-fx R2-3 damage numbers', () => {
  it('toggles damage numbers off', () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const fx = new Effects(scene, camera);
    fx.setDamageNumbers(false);
    const ev = { t: 'hit', enemyId: 1, element: 'fire', at: { x: 1, y: 1 }, amount: 5, crit: false, mult: 1 } as any;
    fx.handle([ev], { state: { grid: { spire: { tx: 0, ty: 0 } } } } as any);
    // hit still produces sparks (1 group), but no damage-number sprite
    expect(scene.children.length).toBe(1);
    const group = scene.children[0] as THREE.Group;
    let hasSprite = false;
    group.traverse((c: any) => { if (c.isSprite) hasSprite = true; });
    expect(hasSprite).toBe(false);
    fx.dispose();
  });
});
