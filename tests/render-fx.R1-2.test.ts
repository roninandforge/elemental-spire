import * as THREE from 'three';
import { describe, it, expect, beforeEach } from 'vitest';
import { Effects } from '../src/render/effects';
import type { SimEvent } from '../src/sim/types';

function makeGame() {
  // minimal game stub with grid spire
  return { state: { grid: { spire: { tx: 2, ty: 2 } } } } as any;
}

describe('render-fx R1-2 damage numbers', () => {
  let scene: THREE.Scene;
  let camera: THREE.Camera;
  let fx: Effects;

  beforeEach(() => {
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera();
    fx = new Effects(scene, camera);
  });

  it('hit event produces an effect (pool grows)', () => {
    const before = (fx as any).pool.length;
    fx.handle([{ t: 'hit', enemyId: 1, element: 'fire', at: { x: 1, y: 1 }, amount: 10, crit: false, mult: 1 } as SimEvent], makeGame());
    expect((fx as any).pool.length).toBeGreaterThan(before);
  });

  it('damage numbers toggle off prevents extra pooled effect on hit', () => {
    fx.setDamageNumbers(false);
    fx.handle([{ t: 'hit', enemyId: 1, element: 'fire', at: { x: 1, y: 1 }, amount: 10, crit: false, mult: 1 } as SimEvent], makeGame());
    // one effect for hit spark; no damage number
    expect((fx as any).pool.length).toBe(1);
    fx.setDamageNumbers(true);
    const before = (fx as any).pool.length;
    fx.handle([{ t: 'hit', enemyId: 2, element: 'fire', at: { x: 1, y: 1 }, amount: 10, crit: false, mult: 1 } as SimEvent], makeGame());
    // hit spark + damage number
    expect((fx as any).pool.length).toBe(before + 2);
  });

  it('crit hit renders gold damage number (sprite material color)', () => {
    fx.handle([{ t: 'hit', enemyId: 3, element: 'ice', at: { x: 0, y: 0 }, amount: 25, crit: true, mult: 2 } as SimEvent], makeGame());
    // find a sprite among pooled groups
    let foundGold = false;
    for (const e of (fx as any).pool) {
      e.group.traverse((c: any) => {
        if (c.isSprite && c.material && c.material.color && c.material.color.getHex() === 0xffd700) foundGold = true;
      });
    }
    expect(foundGold).toBe(true);
  });

  it('dispose clears pool', () => {
    fx.handle([{ t: 'shot', towerId: 1, element: 'lightning', from: { x: 0, y: 0 }, to: [{ x: 1, y: 1 }] } as SimEvent], makeGame());
    fx.dispose();
    expect((fx as any).pool.length).toBe(0);
    expect((fx as any).free.length).toBe(0);
  });
});
