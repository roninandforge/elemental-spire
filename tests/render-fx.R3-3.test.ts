import * as THREE from 'three';
import { describe, it, expect, beforeEach } from 'vitest';
import { Effects } from '../src/render/effects';
import type { SimEvent } from '../src/sim/types';

describe('render-fx R3-3 damage numbers', () => {
  let scene: THREE.Scene;
  let camera: THREE.Camera;
  let fx: Effects;

  beforeEach(() => {
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera();
    fx = new Effects(scene, camera);
  });

  it('formatDamageAmount applies K/M/B suffixes', () => {
    const f = (fx as any).formatDamageAmount.bind(fx);
    expect(f(999)).toBe('999');
    expect(f(1500)).toBe('1.5K');
    expect(f(1_500_000)).toBe('1.5M');
    expect(f(2_000_000_000)).toBe('2B');
  });

  it('toggle off prevents damage number sprites', () => {
    fx.setDamageNumbers(false);
    const ev: SimEvent = { t: 'hit', enemyId: 1, element: 'fire', at: { x: 1, y: 2 }, amount: 10, crit: false, mult: 1 };
    const before = (fx as any).pool.length;
    fx.handle([ev], { state: {} } as any);
    const after = (fx as any).pool.length;
    // hit still spawns sparks (1 effect), but no extra damage number
    expect(after - before).toBe(1);
  });

  it('toggle on adds a damage number effect', () => {
    fx.setDamageNumbers(true);
    const ev: SimEvent = { t: 'hit', enemyId: 1, element: 'fire', at: { x: 1, y: 2 }, amount: 10, crit: false, mult: 1 };
    const before = (fx as any).pool.length;
    fx.handle([ev], { state: {} } as any);
    const after = (fx as any).pool.length;
    expect(after - before).toBe(2);
  });

  it('scales sprite by log curve and clamps to max', () => {
    fx.setDamageNumbers(true);
    const ev: SimEvent = { t: 'hit', enemyId: 1, element: 'fire', at: { x: 1, y: 2 }, amount: 100, crit: false, mult: 1 };
    fx.handle([ev], { state: {} } as any);
    const pooled = (fx as any).pool as any[];
    const dmg = pooled[pooled.length - 1];
    const sprite = dmg.group.children[0] as THREE.Sprite;
    // base 0.6 + log10(100)*0.05 = 0.7
    expect(sprite.scale.x).toBeCloseTo(0.7, 5);
    // huge amount clamps to MAX_DAMAGE_SCALE (2.0)
    fx.setDamageNumbers(true);
    const ev2: SimEvent = { t: 'hit', enemyId: 2, element: 'fire', at: { x: 1, y: 2 }, amount: 1e40, crit: false, mult: 1 };
    fx.handle([ev2], { state: {} } as any);
    const pooled2 = (fx as any).pool as any[];
    const dmg2 = pooled2[pooled2.length - 1];
    const sprite2 = dmg2.group.children[0] as THREE.Sprite;
    expect(sprite2.scale.x).toBeCloseTo(2.0, 5); // F3-3: 1e40 is past the clamp; 1e12 never reached it
  });

  it('crits are largest for same amount', () => {
    fx.setDamageNumbers(true);
    const base: SimEvent = { t: 'hit', enemyId: 1, element: 'fire', at: { x: 1, y: 2 }, amount: 50, crit: false, mult: 1 };
    const crit: SimEvent = { t: 'hit', enemyId: 2, element: 'fire', at: { x: 1, y: 2 }, amount: 50, crit: true, mult: 1 };
    fx.handle([base], { state: {} } as any);
    const p1 = (fx as any).pool as any[];
    const s1 = (p1[p1.length - 1].group.children[0] as THREE.Sprite).scale.x;
    fx.handle([crit], { state: {} } as any);
    const p2 = (fx as any).pool as any[];
    const s2 = (p2[p2.length - 1].group.children[0] as THREE.Sprite).scale.x;
    expect(s2).toBeGreaterThan(s1);
  });

  it('seeded horizontal offset staggers co-located hits', () => {
    fx.setDamageNumbers(true);
    const evA: SimEvent = { t: 'hit', enemyId: 1, element: 'fire', at: { x: 1, y: 2 }, amount: 10, crit: false, mult: 1 };
    const evB: SimEvent = { t: 'hit', enemyId: 2, element: 'fire', at: { x: 1, y: 2 }, amount: 10, crit: false, mult: 1 };
    fx.handle([evA], { state: {} } as any);
    const pA = (fx as any).pool as any[];
    const xA = (pA[pA.length - 1].group.children[0] as THREE.Sprite).position.x;
    fx.handle([evB], { state: {} } as any);
    const pB = (fx as any).pool as any[];
    const xB = (pB[pB.length - 1].group.children[0] as THREE.Sprite).position.x;
    expect(xA).not.toBe(xB);
  });

  it('dispose frees everything', () => {
    fx.setDamageNumbers(true);
    const ev: SimEvent = { t: 'hit', enemyId: 1, element: 'fire', at: { x: 1, y: 2 }, amount: 10, crit: false, mult: 1 };
    fx.handle([ev], { state: {} } as any);
    fx.dispose();
    expect((fx as any).pool.length).toBe(0);
    expect((fx as any).free.length).toBe(0);
  });
});
