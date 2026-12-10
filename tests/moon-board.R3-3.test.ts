// @vitest-environment jsdom
// hive: the hoisted colour now lives in HiveField.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { makeView } from './render-scene.harness';

describe('moon-board R3-3 (F3-1)', () => {
  it('render allocates no THREE.Color per enemy and passes the hoisted colour to every setColorAt', () => {
    const { view, game } = makeView();
    const hive = (view as any).hive;
    game.startWave();
    for (let i = 0; i < 600 && game.state.enemies.filter(e => e.alive).length < 3; i++) game.step(1 / 30);
    const alive = game.state.enemies.filter(e => e.alive).length;
    expect(alive).toBeGreaterThanOrEqual(3);     // never vacuous
    expect(hive.c).toBeInstanceOf(THREE.Color);
    const seen: unknown[] = [];
    const meshes = [...hive.bodies.values(), ...hive.glows.values()] as THREE.InstancedMesh[];
    const origs = meshes.map(m => m.setColorAt);
    meshes.forEach(m => { const o = m.setColorAt.bind(m); m.setColorAt = (i: number, c: THREE.Color) => { seen.push(c); return o(i, c); }; });
    view.render(1 / 60);
    game.state.enemies.find(e => e.alive)!.hp -= 1;  // hp change takes the hit-flash path too
    view.render(1 / 60);
    meshes.forEach((m, i) => { m.setColorAt = origs[i]; });
    expect(seen.length).toBeGreaterThanOrEqual(alive * 4);
    expect(seen.every(c => c === hive.c)).toBe(true);
  });
});
