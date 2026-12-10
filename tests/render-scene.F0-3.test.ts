// @vitest-environment jsdom
// F0-3: HP bar quads face the camera (spec: "instanced quads facing the camera").
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { makeView } from './render-scene.harness';

describe('render-scene F0-3 hp bars face the camera', () => {
  it('each hp bar instance carries the camera rotation, the body does not', () => {
    const { view, game } = makeView();
    const v = view as any;
    game.startWave();
    for (let i = 0; i < 400 && !game.state.enemies.some((e: any) => e.alive); i++) game.step(1 / 30);
    const alive = game.state.enemies.filter((e: any) => e.alive);
    expect(alive.length).toBeGreaterThan(0);
    alive[0].hp = alive[0].maxHp / 2;   // feel-v1: full-HP bars are zero-scale (no rotation to read); hurt it
    v.camera.position.set(5, 20, 15); v.camera.lookAt(0, 0, 0); v.camera.updateMatrixWorld();
    view.render(1 / 60);
    const kind = alive[0].kind;
    const bar: THREE.InstancedMesh = v.enemyHpBars.get(kind);
    const body: THREE.InstancedMesh = v.enemyMeshes.get(kind);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), s = new THREE.Vector3();
    bar.getMatrixAt(0, m); m.decompose(pos, q, s);
    expect(q.angleTo(v.camera.quaternion)).toBeLessThan(1e-4);
    body.getMatrixAt(0, m); m.decompose(pos, q, s);
    expect(q.angleTo(new THREE.Quaternion())).toBeLessThan(1e-4);
  });
});
