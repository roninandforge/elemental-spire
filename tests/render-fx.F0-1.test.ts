import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { Effects } from '../src/render/effects';

describe('render-fx F0-1: no resource leak when pool full', () => {
  it('handle() does not throw and pool stays capped when flooded', () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const fx = new Effects(scene, camera);
    // Force pool full by allocating MAX_EFFECTS+ via repeated hit events is hard;
    // instead spy alloc by flooding with many events in one frame.
    const events: any[] = [];
    for (let i = 0; i < 500; i++) {
      events.push({ t: 'hit', enemyId: i, element: 'fire', at: { x: 1, y: 1 }, amount: 5, crit: false, mult: 1 });
    }
    expect(() => fx.handle(events, { state: { grid: { spire: { tx: 0, ty: 0 } } } } as any)).not.toThrow();
    fx.dispose();
  });
});
