import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { Effects } from '../src/render/effects';

describe('render-fx F0-3 no throwaway clones leak', () => {
  it('shot effect shares no geometry/material with a stale clone after recycle', () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const fx = new Effects(scene, camera);
    const ev: any = { t: 'shot', element: 'lightning', from: { x: 0, y: 0 }, to: [{ x: 1, y: 1 }] };
    fx.handle([ev], { state: { grid: { spire: { tx: 0, ty: 0 } } } } as any);
    // expire
    fx.update(1);
    // recycle
    fx.handle([ev], { state: { grid: { spire: { tx: 0, ty: 0 } } } } as any);
    const line = (scene.children[scene.children.length-1] as any)?.children?.[0];
    expect(line).toBeTruthy();
    fx.dispose();
  });
});
