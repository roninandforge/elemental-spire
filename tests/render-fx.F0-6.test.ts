import * as THREE from 'three';
import { Effects } from '../src/render/effects';

describe('render-fx F0-6 crit sparks bigger', () => {
  it('crit hit uses larger spark radius than non-crit', () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const fx = new Effects(scene, camera);
    const evNonCrit = { t: 'hit', enemyId: 1, element: 'fire', at: { x: 1, y: 2 }, amount: 5, crit: false, mult: 1 };
    const evCrit = { t: 'hit', enemyId: 2, element: 'fire', at: { x: 1, y: 2 }, amount: 5, crit: true, mult: 2 };
    fx.handle([evNonCrit] as any, {} as any);
    const nonCritRadius = (scene.children[0] as any).children[0].geometry.parameters.radius;
    // reset scene
    const scene2 = new THREE.Scene();
    const fx2 = new Effects(scene2, camera);
    fx2.handle([evCrit] as any, {} as any);
    const critRadius = (scene2.children[0] as any).children[0].geometry.parameters.radius;
    expect(critRadius).toBeGreaterThan(nonCritRadius);
  });
});
