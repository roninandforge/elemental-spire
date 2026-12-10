import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Effects } from '../src/render/effects';
import type { SimEvent } from '../src/sim/types';

describe('render-fx F2-2 damage number offsets differ for simultaneous hits', () => {
  it('produces different horizontal offsets for repeated hits at same target/position', () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const fx = new Effects(scene, camera);
    const ev: SimEvent = { t: 'hit', enemyId: 1, element: 'lightning', at: { x: 2, y: 3 }, amount: 5, crit: false, mult: 1 } as any;
    fx.handle([ev, { ...ev } as SimEvent], {} as any);
    const sprites: THREE.Sprite[] = [];
    scene.traverse((o: any) => { if (o.isSprite) sprites.push(o); });
    expect(sprites.length).toBe(2);
    expect(sprites[0].position.x).not.toBe(sprites[1].position.x);
    fx.dispose();
  });
});
