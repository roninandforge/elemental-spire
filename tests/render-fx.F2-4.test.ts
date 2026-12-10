import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as THREE from 'three';
import { Effects } from '../src/render/effects';
import { Game } from '../src/sim/game';

describe('render-fx F2-4 camera shake', () => {
  let randomSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    // 0.25 -> (0.25*2-1) = -0.5, a known nonzero factor (0.5 would be centered/zero).
    randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.25);
  });

  afterEach(() => {
    randomSpy.mockRestore();
  });

  it('explode triggers bounded nonzero shake offset, then decays to base', () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const basePos = { x: camera.position.x, y: camera.position.y, z: camera.position.z };
    const baseRot = { x: camera.rotation.x, y: camera.rotation.y, z: camera.rotation.z };

    const game = new Game(1);
    const fx = new Effects(scene, camera);

    fx.handle([{ t: 'explode', element: 'fire', at: { x: 5, y: 5 }, radius: 1.3 } as any], game);

    // First update applies shake offset.
    fx.update(1 / 60);
    const moved = camera.position.x !== basePos.x || camera.position.y !== basePos.y || camera.position.z !== basePos.z;
    expect(moved).toBe(true);
    // y is used in shake (0.05 factor) -> nonzero expected.
    expect(camera.position.y).not.toBe(basePos.y);

    // Decay: enough frames for shake to reach 0.
    for (let i = 0; i < 200; i++) fx.update(1 / 60);
    // Allow tiny floating residuals; check within tolerance.
    expect(Math.abs(camera.position.x - basePos.x)).toBeLessThan(1e-6);
    expect(Math.abs(camera.position.y - basePos.y)).toBeLessThan(1e-6);
    expect(Math.abs(camera.position.z - basePos.z)).toBeLessThan(1e-6);
    expect(Math.abs(camera.rotation.x - baseRot.x)).toBeLessThan(1e-6);
    expect(Math.abs(camera.rotation.y - baseRot.y)).toBeLessThan(1e-6);
    expect(Math.abs(camera.rotation.z - baseRot.z)).toBeLessThan(1e-6);

    fx.dispose();
  });
});
