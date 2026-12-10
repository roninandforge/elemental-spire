// @vitest-environment jsdom
// 2026-11-03: look-v1 phase 0 acceptance.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { makeView } from './render-scene.harness';
import { groundNoise, groundShade, MATERIALS, SceneView } from '../src/render/scene';
import { GRADE } from '../src/render/post';
import { Hud } from '../src/ui/hud';
import { Game } from '../src/sim/game';

describe('look-v1', () => {
  it('1: ground noise is deterministic, in 0..1, smooth, and not flat', () => {
    const v: number[] = [];
    for (let y = 0; y < 25; y++) for (let x = 0; x < 25; x++) {
      const n = groundNoise(x, y);
      expect(n).toBeGreaterThanOrEqual(0); expect(n).toBeLessThanOrEqual(1);
      expect(groundNoise(x, y)).toBe(n);
      if (x) expect(Math.abs(n - groundNoise(x - 1, y))).toBeLessThan(0.35);
      v.push(n);
    }
    expect(Math.max(...v) - Math.min(...v)).toBeGreaterThan(0.3);
    expect(groundShade(3, 4)).toBeGreaterThanOrEqual(0.86); expect(groundShade(3, 4)).toBeLessThanOrEqual(1.08);
  });

  it('2: path tiles sit lower than buildable deck; the ground receives shadows', () => {
    const { view, game } = makeView(7);
    const g = game.state.grid, mesh = (view as any).tileMesh as THREE.InstancedMesh, m = new THREE.Matrix4(), p = new THREE.Vector3();
    const y = (k: string) => { const i = g.tiles.findIndex((t) => t === k); mesh.getMatrixAt(i, m); return p.setFromMatrixPosition(m).y; };
    expect(y('path')).toBeLessThan(y('empty'));
    expect(mesh.receiveShadow).toBe(true);
  });

  it('3: only the warm sun casts; its shadow box covers the board; the Spire casts', () => {
    const { view, game } = makeView(7);
    const scene = (view as any).scene as THREE.Scene, g = game.state.grid;
    const casters: THREE.DirectionalLight[] = [];
    scene.traverse((o: any) => { if (o.isLight && o.castShadow) casters.push(o); });
    expect(casters.length).toBe(1);
    const sun = casters[0], c = sun.shadow.camera as THREE.OrthographicCamera;
    expect(c.right - c.left).toBeGreaterThanOrEqual(Math.hypot(g.width, g.height));
    // F0-2: the projection really covers the board: every board corner lands inside the shadow clip box
    c.position.copy(sun.position); c.lookAt(sun.target.position); c.updateMatrixWorld(true);
    for (const [x, z] of [[0, 0], [g.width, 0], [0, g.height], [g.width, g.height]]) {
      const p = new THREE.Vector3(x, 0, z).project(c);
      for (const v of [p.x, p.y, p.z]) expect(Math.abs(v)).toBeLessThanOrEqual(1);
    }
    let spireCasts = false;
    scene.traverse((o: any) => { if (o.isMesh && o.castShadow && !o.isInstancedMesh) spireCasts = true; });
    expect(spireCasts).toBe(true);
  });

  it('4: the camera frames the board centre from the fixed tilt, outside the board radius', () => {
    const { view, game } = makeView(7);
    const g = game.state.grid, cam = (view as any).camera as THREE.PerspectiveCamera, c = new THREE.Vector3(g.width / 2, 0, g.height / 2);
    const dir = cam.position.clone().sub(c).normalize();
    expect(dir.distanceTo(SceneView.VIEW)).toBeLessThan(1e-6);
    expect(cam.position.distanceTo(c)).toBeGreaterThan(Math.hypot(g.width, g.height) / 2);
    expect((view as any).controls.target.distanceTo(c)).toBeLessThan(1e-6);
  });

  it('3b: lit turret parts and enemy bodies cast; glow meshes never do', () => {
    const { view } = makeView(7);
    const ims: THREE.InstancedMesh[] = [];
    ((view as any).scene as THREE.Scene).traverse((o: any) => { if (o.isInstancedMesh) ims.push(o); });
    const glow = ims.filter((m) => m.material instanceof THREE.MeshBasicMaterial);
    expect(glow.length).toBeGreaterThan(0);
    expect(glow.every((m) => !m.castShadow)).toBe(true);
    expect(ims.some((m) => m.castShadow && m.material instanceof THREE.MeshStandardMaterial)).toBe(true);
  });

  it('5: the plain beyond the board is darker than the deck; glow materials stay unlit', () => {
    expect(MATERIALS.outer.color.getHSL({ h: 0, s: 0, l: 0 }).l).toBeLessThan(new THREE.Color(0x5a616c).getHSL({ h: 0, s: 0, l: 0 }).l);
    expect(MATERIALS.lamp).toBeInstanceOf(THREE.MeshBasicMaterial);
  });

  it('6: the grade shader has a vignette uniform and reads the frame', () => {
    expect(GRADE.uniforms.vignette.value).toBeGreaterThan(0);
    expect(GRADE.fragmentShader).toContain('tDiffuse');
  });

  it('7: the HUD wears the dark-glass sheet once, however many HUDs mount', () => {
    for (let k = 0; k < 2; k++) new Hud(document.createElement('div'), new Game(8), { onStartWave: () => {}, onPickTower: () => {} } as any);
    expect(document.querySelectorAll('#td-hud-style').length).toBe(1);
  });
});
