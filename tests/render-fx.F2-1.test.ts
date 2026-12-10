import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Effects } from '../src/render/effects';
import type { SimEvent } from '../src/sim/types';

describe('render-fx F2-1 leak streaks radiate outward', () => {
  it('orients each streak radially (rotation.y = PI/2 - ang)', () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const fx = new Effects(scene, camera);
    const game: any = { state: { grid: { spire: { tx: 2, ty: 2 } } } };
    const ev: SimEvent = { t: 'leak', enemyId: 1, damage: 1 } as any;
    fx.handle([ev], game);
    const group = scene.children[0] as THREE.Group;
    // find streak meshes: BoxGeometry meshes after flash (sphere) and ring
    const streaks = group.children.slice(2);
    expect(streaks.length).toBe(6);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      expect(streaks[i].rotation.y).toBeCloseTo(Math.PI / 2 - ang, 5);
    }
    fx.dispose();
  });
});
