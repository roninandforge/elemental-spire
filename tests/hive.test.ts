// @vitest-environment jsdom
// hive (graphics phase 3): acceptance 1-8 of the hive spec.
import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { HiveField, HIVE_COLOR } from '../src/render/hive';
import { ELEMENT_COLOR, MATERIALS } from '../src/render/scene';
import { makeView } from './render-scene.harness';
import enemiesData from '../src/data/enemies.json';
import type { Enemy, EnemyKind, Element } from '../src/sim/types';

const KINDS: EnemyKind[] = ['swarmer', 'runner', 'brute'];
let nid = 1;
const foe = (kind: EnemyKind, x = 3, y = 4, element: Element = 'fire', hp = 100): Enemy => ({
  id: nid++, kind, element, hp, maxHp: 100, armor: 0, baseSpeed: 1, distance: 0, pos: { x, y }, slowFactor: 1, slowUntil: 0,
  burnDps: 0, burnUntil: 0, shred: 0, reward: 1, xp: 1, leakDamage: 1, alive: true, leaked: false,
} as Enemy);
const cam = new THREE.PerspectiveCamera();
const hive = () => { const scene = new THREE.Scene(); return { scene, h: new HiveField(scene) }; };
const colour = (im: THREE.InstancedMesh, i = 0) => { const c = new THREE.Color(); im.getColorAt(i, c); return c; };
const pose = (im: THREE.InstancedMesh, i = 0) => {
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  im.getMatrixAt(i, m); m.decompose(p, q, s); return { p, q, s };
};

describe('hive', () => {
  it('1. every kind builds body, glow and bar; body sized by data radius; the Skitter is flat', () => {
    const { h } = hive();
    for (const k of KINDS) {
      for (const map of [h.bodies, h.glows, h.bars]) expect(map.get(k)).toBeInstanceOf(THREE.InstancedMesh);
      const g = h.bodies.get(k)!.geometry;
      g.computeBoundingSphere();
      const r = enemiesData.enemies[k].radius;
      expect(Math.abs(g.boundingSphere!.radius - r) / r).toBeLessThanOrEqual(0.1);
    }
    const bb = h.bodies.get('runner')!.geometry.boundingBox!, sz = bb.getSize(new THREE.Vector3());
    expect(sz.y).toBeLessThanOrEqual(0.5 * Math.min(sz.x, sz.z));
  });

  it('2. body colours by kind; the Carapace greens with damage; no body takes an element colour', () => {
    const { h } = hive();
    const es = [foe('swarmer', 1, 1, 'ice'), foe('runner', 2, 2, 'lightning'), foe('brute', 3, 3, 'fire'), foe('brute', 4, 4, 'fire', 25)];
    h.sync(es, 1, cam);
    expect(colour(h.bodies.get('swarmer')!).getHex()).toBe(HIVE_COLOR.swarmer);
    expect(colour(h.bodies.get('runner')!).getHex()).toBe(HIVE_COLOR.runner);
    expect(colour(h.bodies.get('brute')!, 0).getHex()).toBe(0x7a3cff);
    const hurt = colour(h.bodies.get('brute')!, 1), V = new THREE.Color(0x7a3cff), A = new THREE.Color(0x39ff9f);
    expect(hurt.g).toBeGreaterThanOrEqual((V.g + A.g) / 2);    // at least half-way to acid green at 25 % hp
    const els = new Set(Object.values(ELEMENT_COLOR));
    for (const k of KINDS) for (let i = 0; i < h.bodies.get(k)!.count; i++) expect(els.has(colour(h.bodies.get(k)!, i).getHex())).toBe(false);
  });

  it('3. one element glow disc under each live enemy, at its x/z, in its element colour', () => {
    const { h } = hive();
    const es = [foe('swarmer', 2, 7, 'ice'), foe('swarmer', 5, 1, 'lightning'), { ...foe('swarmer'), alive: false }];
    h.sync(es, 0, cam);
    const g = h.glows.get('swarmer')!;
    expect(g.count).toBe(2);
    es.slice(0, 2).forEach((e, i) => {
      const { p, s } = pose(g, i);
      expect([p.x, p.z]).toEqual([e.pos.x, e.pos.y]);
      expect(p.y).toBeCloseTo(0.02, 5);
      expect(s.x).toBeCloseTo(1.6 * enemiesData.enemies.swarmer.radius, 5);
      expect(colour(g, i).getHex()).toBe(ELEMENT_COLOR[e.element]);
    });
  });

  it('4. an hp drop flashes the body white for 0.12 s; flash state is pruned for removed enemies', () => {
    const { h } = hive();
    const e = foe('runner');
    h.sync([e], 1, cam);
    e.hp -= 10;
    h.sync([e], 1.01, cam);
    expect(colour(h.bodies.get('runner')!).getHex()).toBe(0xffffff);
    h.sync([e], 1.12, cam);
    expect(colour(h.bodies.get('runner')!).getHex()).toBe(0xffffff);
    h.sync([e], 1.14, cam);
    expect(colour(h.bodies.get('runner')!).getHex()).toBe(HIVE_COLOR.runner);
    expect(h.flash.has(e.id)).toBe(true);
    h.sync([], 1.2, cam);
    expect(h.flash.size).toBe(0);
  });

  it('5. a Skitter faces its direction of travel (yaw 0 on its first frame)', () => {
    const { h } = hive();
    const e = foe('runner', 3, 3);
    h.sync([e], 0, cam);
    expect(pose(h.bodies.get('runner')!).q.angleTo(new THREE.Quaternion())).toBeLessThan(1e-6);
    const fwd = new THREE.Vector3(1, 0, 0);
    for (const [dx, dy] of [[0, 1], [-1, 0], [0.6, -0.8]]) {
      e.pos = { x: e.pos.x + dx, y: e.pos.y + dy };
      h.sync([e], 0, cam);
      const f = fwd.clone().applyQuaternion(pose(h.bodies.get('runner')!).q);
      expect(Math.atan2(f.z, f.x) - Math.atan2(dy, dx)).toBeCloseTo(0, 1);
      expect(f.angleTo(new THREE.Vector3(dx, 0, dy))).toBeLessThan(0.05);
    }
  });

  it('6. a full wave plus 600 Drones: no new material or Mesh, still 9 part meshes, all 600 drawn', () => {
    const { view, game } = makeView();
    const v = view as any;
    game.startWave();
    for (let i = 0; i < 300; i++) game.step(1 / 30);
    const mat = vi.spyOn(THREE.Material.prototype as any, 'setValues');
    let meshes = 0;
    const add = v.scene.add.bind(v.scene);
    v.scene.add = (...o: THREE.Object3D[]) => { meshes += o.filter(x => x.constructor === THREE.Mesh).length; return add(...o); };
    view.render(1 / 60);
    for (let i = 0; i < 600; i++) game.state.enemies.push(foe('swarmer', 1 + (i % 10), 1));
    view.render(1 / 60);
    expect(mat).not.toHaveBeenCalled();
    mat.mockRestore();
    expect(meshes).toBe(0);
    const parts = v.scene.children.filter((o: THREE.Object3D) => o.name.startsWith('hive:'));
    expect(parts.length).toBe(12);   // fusion-v2 p1: 4 kinds (boss added) x body/glow/bar
    const drones = game.state.enemies.filter(e => e.alive && e.kind === 'swarmer').length;
    expect(v.hive.bodies.get('swarmer').count).toBe(drones);
    expect(drones).toBeGreaterThanOrEqual(600);
    expect(v.hive.bodies.get('swarmer').material).toBe(MATERIALS.hive);
  });

  it('7. sync passes the one hoisted colour to every setColorAt', () => {
    const { h } = hive();
    const seen = new Set<THREE.Color>();
    for (const map of [h.bodies, h.glows]) for (const im of map.values()) {
      const o = im.setColorAt.bind(im);
      im.setColorAt = (i, c) => { seen.add(c); return o(i, c); };
    }
    h.sync(KINDS.flatMap(k => [foe(k), foe(k, 5, 5, 'ice', 40)]), 0.5, cam);
    expect([...seen]).toEqual([h.c]);
  });

  it('8. dispose leaves the shared MATERIALS usable', () => {
    const { scene, h } = hive();
    const spies = [MATERIALS.hive, MATERIALS.hiveGlow, MATERIALS.hpBar].map(m => vi.spyOn(m, 'dispose'));
    h.dispose();
    for (const s of spies) expect(s).not.toHaveBeenCalled();
    expect(scene.children.length).toBe(0);
    hive().h.sync([foe('brute')], 0, cam);
  });
});
