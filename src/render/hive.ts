import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Enemy, EnemyKind } from '../sim/types';
import enemiesData from '../data/enemies.json';
import { MATERIALS, ELEMENT_COLOR } from './scene';

/** hive (graphics phase 3, style sheet v2): the enemies are soft glowing flesh, never iron.
 *  One InstancedMesh per part (body, element glow, hp bar) per kind; shared MATERIALS; the hue rides instanceColor. */
export const HIVE_COLOR: Record<EnemyKind, number> = { swarmer: 0x7a3cff, runner: 0x39ff9f, brute: 0x7a3cff, boss: 0xff3b6b };
const VIOLET = new THREE.Color(0x7a3cff), ACID = new THREE.Color(0x39ff9f), WHITE = new THREE.Color(0xffffff);
const KINDS: EnemyKind[] = ['swarmer', 'runner', 'brute', 'boss'];
const DATA = (enemiesData as unknown as { enemies: Record<EnemyKind, { radius: number }> }).enemies;
const FLASH = 0.12;

/** Merge the parts, centre them and scale so the bounding sphere radius is exactly r (body size = data radius). */
function fit(parts: THREE.BufferGeometry[], r: number): THREE.BufferGeometry {
  const g = mergeGeometries(parts.map(p => (p.index ? p.toNonIndexed() : p)))!;
  g.center().computeBoundingSphere();
  const s = r / g.boundingSphere!.radius;
  g.scale(s, s, s).computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

/** Unit-scale shapes; +x is the front (sync yaws +x onto the direction of travel). */
const SHAPES: Record<EnemyKind, () => THREE.BufferGeometry[]> = {
  // Drone: an orb on four splayed legs.
  swarmer: () => [new THREE.IcosahedronGeometry(0.7, 1), ...[0, 1, 2, 3].map(k => {
    const a = (k + 0.5) * Math.PI / 2;
    return new THREE.BoxGeometry(0.1, 0.9, 0.1).rotateZ(0.6).rotateY(-a).translate(Math.cos(a) * 0.6, -0.55, Math.sin(a) * 0.6);
  })],
  // Skitter: a low flat body, a pointed front.
  runner: () => [new THREE.SphereGeometry(1, 8, 4).scale(1, 0.35, 0.8),
    new THREE.ConeGeometry(0.45, 0.9, 4).rotateZ(-Math.PI / 2).scale(1, 0.5, 1).translate(1.2, 0, 0)],
  // Carapace: a faceted dome of plates on a low rim, a small head forward.
  brute: () => [new THREE.SphereGeometry(1, 7, 3, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.CylinderGeometry(1.05, 1.05, 0.18, 7), new THREE.IcosahedronGeometry(0.3, 0).translate(1, 0.1, 0)],
  // Sovereign (fusion-v2 p1): a Carapace crowned with three spines; size comes from its data radius.
  boss: () => [...SHAPES.brute(), ...[0, 1, 2].map(k => new THREE.ConeGeometry(0.16, 0.7, 4).translate(-0.3 + k * 0.3, 1.1, 0))],
};

/** Per-enemy hit flash and heading; pruned when the enemy is gone. */
export interface HiveTrack { hp: number; until: number; x: number; y: number; yaw: number; seen: number }

export class HiveField {
  readonly bodies = new Map<EnemyKind, THREE.InstancedMesh>();
  readonly glows = new Map<EnemyKind, THREE.InstancedMesh>();
  readonly bars = new Map<EnemyKind, THREE.InstancedMesh>();
  readonly flash = new Map<number, HiveTrack>();
  /** The one colour every setColorAt gets (no allocation per enemy). */
  readonly c = new THREE.Color();
  private scene: THREE.Scene;
  private shape = {} as Record<EnemyKind, { geo: THREE.BufferGeometry; lift: number; top: number }>;
  private disc = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
  private bar = new THREE.PlaneGeometry(0.6, 0.08);
  private cap = {} as Record<EnemyKind, number>;
  private byKind: Record<EnemyKind, Enemy[]> = { swarmer: [], runner: [], brute: [], boss: [] };
  private frame = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);

  constructor(scene: THREE.Scene, capacity = 512) {
    this.scene = scene;
    for (const k of KINDS) {
      const geo = fit(SHAPES[k](), DATA[k].radius), bb = geo.boundingBox!;
      this.shape[k] = { geo, lift: 0.02 - bb.min.y, top: bb.max.y };
      this.build(k, capacity);
    }
  }

  /** (Re)build a kind's three meshes at n instances; the old ones are removed and disposed, geometry and material kept. */
  private build(k: EnemyKind, n: number) {
    const parts = [[this.bodies, this.shape[k].geo, MATERIALS.hive], [this.glows, this.disc, MATERIALS.hiveGlow],
      [this.bars, this.bar, MATERIALS.hpBar]] as const;
    for (const [map, geo, mat] of parts) {
      const old = map.get(k);
      if (old) { this.scene.remove(old); old.dispose(); }
      const im = new THREE.InstancedMesh(geo, mat, n);
      im.name = `hive:${k}`;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (map !== this.bars) im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      im.count = 0;
      im.castShadow = map === this.bodies;   // look-v1: bodies cast; glow discs and hp bars do not
      im.frustumCulled = false; // r170 caches the bounding sphere on first render (empty) and culls forever
      map.set(k, im);
      this.scene.add(im);
    }
    this.cap[k] = n;
  }

  sync(enemies: readonly Enemy[], time: number, camera: THREE.Camera): void {
    const f = ++this.frame, by = this.byKind, { m, q, p, s, c, up } = this;
    for (const k of KINDS) by[k].length = 0;
    for (const e of enemies) if (e.alive) by[e.kind].push(e);
    for (const k of KINDS) {
      const list = by[k];
      if (list.length > this.cap[k]) this.build(k, Math.max(this.cap[k] * 2, list.length));
      const body = this.bodies.get(k)!, glow = this.glows.get(k)!, bar = this.bars.get(k)!;
      const { lift, top } = this.shape[k], r = DATA[k].radius;
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        let t = this.flash.get(e.id);
        if (!t) this.flash.set(e.id, (t = { hp: e.hp, until: -1, x: e.pos.x, y: e.pos.y, yaw: 0, seen: f }));
        if (e.hp < t.hp) t.until = time + FLASH;
        const dx = e.pos.x - t.x, dz = e.pos.y - t.y;
        if (dx * dx + dz * dz > 1e-8) t.yaw = Math.atan2(-dz, dx);
        t.hp = e.hp; t.x = e.pos.x; t.y = e.pos.y; t.seen = f;

        // body: Drone bobs loosely and twitches its legs, Carapace bobs at half the rate, Skitter hugs the deck
        const y = lift + (k === 'runner' ? 0 : Math.sin(time * (k === 'brute' || k === 'boss' ? 2 : 4) + e.id) * 0.05);
        s.set(1, k === 'swarmer' ? 1 + 0.08 * Math.sin(time * 14 + e.id * 1.7) : 1, 1);
        body.setMatrixAt(i, m.compose(p.set(e.pos.x, y, e.pos.y), q.setFromAxisAngle(up, t.yaw), s));
        if (time < t.until) c.copy(WHITE);
        else if (k === 'brute') c.copy(VIOLET).lerp(ACID, e.maxHp > 0 ? 1 - e.hp / e.maxHp : 1); // damage glows green
        else c.setHex(HIVE_COLOR[k]);
        body.setColorAt(i, c);

        // element: a glow disc on the ground; the element never recolours the body
        glow.setMatrixAt(i, m.compose(p.set(e.pos.x, 0.02, e.pos.y), q.identity(), s.setScalar(1.6 * r)));
        glow.setColorAt(i, c.setHex(ELEMENT_COLOR[e.element]));

        // hp bar: camera-facing quad 0.4 above the body top, width by hp; feel-v1: hidden (zero scale) until first hurt
        const hr = e.maxHp > 0 ? e.hp / e.maxHp : 0;
        s.setScalar(hr < 1 ? 1 : 0).x *= hr;
        bar.setMatrixAt(i, m.compose(p.set(e.pos.x, y + top + 0.4, e.pos.y), camera.quaternion, s));
      }
      for (const im of [body, glow, bar]) {
        im.count = list.length;
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
      }
    }
    for (const [id, t] of this.flash) if (t.seen !== f) this.flash.delete(id);
  }

  /** Frees geometries only; the shared MATERIALS stay for the next view. */
  dispose(): void {
    for (const map of [this.bodies, this.glows, this.bars]) for (const im of map.values()) { this.scene.remove(im); im.dispose(); }
    for (const k of KINDS) this.shape[k].geo.dispose();
    this.disc.dispose();
    this.bar.dispose();
  }
}
