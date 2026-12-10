import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Tower, TowerType, Element, Vec2 } from '../sim/types';
import towersData from '../data/towers.json';
import fusionsData from '../data/fusions.json';
import { MATERIALS, ELEMENT_COLOR } from './scene';
import { motion } from '../juice/settings';

/** juice-v1: a new tower drops in with an elastic overshoot and a squash; a level-up gives it a short bump.
 *  Returns [width/depth, height] scale about the tower's foot; [1, 1] at rest or with reduced motion. */
export const BUILD_POP = 0.45;
export function popScale(age: number, levelFlash: number): [number, number] {
  if (!motion()) return [1, 1];
  if (age < BUILD_POP) {
    const k = age / BUILD_POP, b = 1 - Math.exp(-7 * k) * Math.cos(12 * k);
    return [b, b * (1 - 0.25 * Math.exp(-5 * k) * Math.sin(16 * k))];
  }
  if (levelFlash > 0) { const u = Math.sin(Math.PI * (1 - levelFlash / 0.5)); return [1 + 0.1 * u, 1 + 0.18 * u]; }
  return [1, 1];
}

/**
 * turrets (2026-11-01, style sheet v2, graphics phase 2; turrets spec).
 * Every tower is base -> rotating armoured platform -> weapon. Every part is ONE InstancedMesh shared by all towers,
 * on a shared MATERIALS entry; geometries are built once per field. Each sync re-packs the instances densely, so a
 * removed tower frees its slots and nothing is drawn in a gap. Written after the first draft failed 4 fixes.
 * R1-2: each base carries an element-coloured trim ring (MATERIALS.accent, instanceColor = element colour) around
 * its top, and the platform's edge strip is tinted the same colour. Fused towers get two half-rings, one per element.
 * R1-4: a small priorityPip at the platform's rear, instanceColor by targeting priority, telegraphs first/last/strongest/weakest/closest.
 */

type PartName =
  | 'bunker' | 'pylon' | 'tracked' | 'lowbase' | 'fusedbase' | 'ring' | 'platform'
  | 'trim' | 'platformTrim' | 'fusedtrim'
  | 'arcHead' | 'arcBarrel' | 'arcAccent'
  | 'cryoHead' | 'cryoBarrel' | 'cryoAccent'
  | 'mortarHead' | 'mortarBarrel' | 'mortarAccent'
  | 'driverHead' | 'driverBarrel' | 'driverAccent'
  | 'chevron' | 'fusedring' | 'priorityPip' | 'aimDot';

type BaseKind = 'bunker' | 'pylon' | 'tracked' | 'lowbase' | 'fusedbase';
type BaseType = 'arc_coil' | 'frost_spire' | 'mortar' | 'ballista';

interface Weapon { head: PartName; barrel: PartName; accent: PartName; axis: THREE.Vector3 }

const WEAPON: Record<BaseType, Weapon> = {
  arc_coil: { head: 'arcHead', barrel: 'arcBarrel', accent: 'arcAccent', axis: new THREE.Vector3(0, 0, 1) },
  frost_spire: { head: 'cryoHead', barrel: 'cryoBarrel', accent: 'cryoAccent', axis: new THREE.Vector3(0, 0, 1) },
  mortar: { head: 'mortarHead', barrel: 'mortarBarrel', accent: 'mortarAccent', axis: new THREE.Vector3(0, Math.SQRT1_2, Math.SQRT1_2) },
  ballista: { head: 'driverHead', barrel: 'driverBarrel', accent: 'driverAccent', axis: new THREE.Vector3(0, 0, 1) },
};
const BASE_OF: Record<BaseType, BaseKind> = { arc_coil: 'bunker', frost_spire: 'pylon', mortar: 'tracked', ballista: 'lowbase' };
/** World y of each base's top (the platform sits here). fusedbase is drawn at scale 1.25: 0.68 * 1.25. */
const BASE_TOP: Record<BaseKind, number> = { bunker: 0.4, pylon: 0.7, tracked: 0.38, lowbase: 0.22, fusedbase: 0.85 };
const FUSED_SCALE = 1.25;
/** Level chevrons: first position and step, on the base front (+z). */
/** fusion-v3: a Veteran's level chevrons are ice-silver, an Elite's gold */
const GRADE_CHEV: Record<number, number> = { 1: 0xc8dcff, 2: 0xffd700 };

const CHEVRON: Record<BaseKind, { at: [number, number, number]; step: [number, number] }> = {
  bunker: { at: [0, 0.07, 0.415], step: [0, 0.065] },
  pylon: { at: [0, 0.16, 0.2], step: [0, 0.075] },
  tracked: { at: [0, 0.17, 0.315], step: [0, 0.04] },
  lowbase: { at: [-0.16, 0.11, 0.49], step: [0.08, 0] },
  fusedbase: { at: [0, 0.12, 0.54], step: [0, 0.07] },
};
const TURN_RATE = 6;        // rad/s
const RECOIL_TIME = 0.15;   // s
const RECOIL_DIST = 0.12;   // tile units
const FUSED_OFFSET = 0.18;

const TD = towersData as unknown as { towers: Record<string, { element: Element }> };
const FD = fusionsData as unknown as { recipes: Record<string, string>; towers: Record<string, { elements: Element[] }> };
const PARENTS: Record<string, BaseType[]> = {};
for (const [k, v] of Object.entries(FD.recipes)) PARENTS[v] = k.split('+') as BaseType[];
// fusion-v2 p1: a tier-3 tower carries its tier-2 parent's two weapons plus the base's, three abreast
for (const [k, v] of Object.entries((FD as any).recipes3 as Record<string, string>)) { const [t2, b] = k.split('+'); PARENTS[v] = [...PARENTS[t2], b as BaseType]; }
// fusion-v2 p2: an Apex carries all four base weapons abreast
for (const f of Object.values((FD as any).apex as Record<string, Record<string, string>>)) for (const v of Object.values(f)) PARENTS[v] = ['arc_coil', 'frost_spire', 'mortar', 'ballista'];

/** R1-4: per-priority hue telegraphed by the priorityPip instanceColor. */
const PRIORITY_COLOR: Record<string, number> = {
  first: 0xffffff,
  last: 0xffb020,
  strongest: 0xff3333,
  weakest: 0x33ff33,
  closest: 0x00ffff,
};

interface TypeSpec { base: BaseKind; weapons: { type: BaseType; ox: number }[]; elements: Element[]; fused: boolean; height: number }

/** Place a geometry: translate + rotate (euler XYZ). Returns the same geometry. */
function at(g: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): THREE.BufferGeometry {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
  g.applyMatrix4(m);
  return g;
}
function merge(...gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const out = mergeGeometries(gs.map(g => (g.index ? g.toNonIndexed() : g)), false);
  for (const g of gs) g.dispose();
  if (!out) throw new Error('turrets: mergeGeometries failed');
  out.computeBoundingBox();
  return out;
}
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt: number, rb: number, h: number, seg = 8) => new THREE.CylinderGeometry(rt, rb, h, seg);

function buildGeometries(): Record<PartName, THREE.BufferGeometry> {
  const tilt = Math.PI / 4;
  const muzzle = 0.18;
  const g: Record<PartName, THREE.BufferGeometry> = {
    // bases (world frame at the tile centre, y = 0 on the deck)
    bunker: merge(at(box(0.8, 0.34, 0.8), 0, 0.17, 0), at(box(0.66, 0.06, 0.66), 0, 0.37, 0)),
    pylon: merge(at(box(0.6, 0.1, 0.6), 0, 0.05, 0), at(cyl(0.16, 0.2, 0.58), 0, 0.33, 0),
      at(cyl(0.26, 0.26, 0.08), 0, 0.66, 0),
      ...[0, 1, 2, 3].map(i => at(box(0.05, 0.5, 0.05), Math.sin(i * Math.PI / 2 + Math.PI / 4) * 0.2, 0.3,
        Math.cos(i * Math.PI / 2 + Math.PI / 4) * 0.2, 0, i * Math.PI / 2 + Math.PI / 4, 0.25))),
    tracked: merge(at(box(0.56, 0.24, 0.6), 0, 0.26, 0), at(box(0.18, 0.18, 0.78), -0.3, 0.09, 0),
      at(box(0.18, 0.18, 0.78), 0.3, 0.09, 0)),
    lowbase: at(cyl(0.46, 0.5, 0.22), 0, 0.11, 0),
    fusedbase: merge(at(cyl(0.4, 0.45, 0.68), 0, 0.34, 0), at(box(0.62, 0.12, 0.62), 0, 0.06, 0, 0, Math.PI / 8, 0)),
    ring: at(new THREE.TorusGeometry(0.34, 0.04, 6, 20), 0, 0, 0, Math.PI / 2),
    // R1-2: element-coloured trim ring around the top of every base.
    trim: at(new THREE.TorusGeometry(0.43, 0.03, 6, 20), 0, 0, 0, Math.PI / 2),
    // R1-2: thin accent strip on the platform's edge.
    platformTrim: at(new THREE.TorusGeometry(0.32, 0.02, 6, 20), 0, 0.12, 0, Math.PI / 2),
    // R1-2: half-ring for fused towers, one per element.
    fusedtrim: at(new THREE.TorusGeometry(0.64, 0.03, 6, 20, Math.PI), 0, 0, 0, Math.PI / 2),
    // platform frame: origin on the base top, +z toward the target
    platform: merge(at(cyl(0.3, 0.34, 0.12), 0, 0.06, 0), at(box(0.4, 0.1, 0.12), 0, 0.08, 0.22)),
    // Arc Coil: twin prongs + glowing coil ring
    arcHead: at(box(0.26, 0.22, 0.26), 0, 0.23, 0),
    arcBarrel: merge(at(box(0.05, 0.05, 0.42), -0.08, 0.3, 0.25), at(box(0.05, 0.05, 0.42), 0.08, 0.3, 0.25)),
    arcAccent: at(new THREE.TorusGeometry(0.13, 0.035, 6, 14), 0, 0.3, 0.2),
    // Cryo Projector: wide nozzle + three coolant tanks
    cryoHead: at(box(0.3, 0.2, 0.3), 0, 0.22, 0),
    cryoBarrel: at(cyl(0.16, 0.09, 0.34, 10), 0, 0.26, 0.3, Math.PI / 2),
    cryoAccent: merge(...[-0.1, 0, 0.1].map(x => at(cyl(0.05, 0.05, 0.22), x, 0.3, -0.13))),
    // Thermite Mortar: short fat barrel at 45° up with a muzzle brake
    mortarHead: at(box(0.32, 0.2, 0.3), 0, 0.22, 0),
    mortarBarrel: merge(at(cyl(0.11, 0.11, 0.36, 10), 0, 0.36, 0.08, tilt),
      at(cyl(0.14, 0.14, 0.07, 10), 0, 0.36 + muzzle * Math.SQRT1_2, 0.08 + muzzle * Math.SQRT1_2, tilt)),
    mortarAccent: at(box(0.34, 0.04, 0.32), 0, 0.31, 0),
    // Mass Driver: long twin rails behind a gun shield (the longest shape on the board)
    driverHead: merge(at(box(0.42, 0.24, 0.06), 0, 0.26, 0.12), at(box(0.22, 0.16, 0.3), 0, 0.22, -0.02)),
    driverBarrel: merge(at(box(0.05, 0.06, 0.9), -0.06, 0.28, 0.5), at(box(0.05, 0.06, 0.9), 0.06, 0.28, 0.5)),
    driverAccent: at(box(0.025, 0.025, 0.7), 0, 0.28, 0.45),
    chevron: merge(at(box(0.11, 0.03, 0.02), -0.04, 0, 0, 0, 0, 0.55), at(box(0.11, 0.03, 0.02), 0.04, 0, 0, 0, 0, -0.55)),
    fusedring: at(new THREE.TorusGeometry(0.62, 0.035, 6, 16, Math.PI), 0, 0, 0, Math.PI / 2),
    // R1-4: small box on the platform, pointing along the barrel axis.
    priorityPip: at(box(0.06, 0.04, 0.12), 0, 0.02, -0.24),
    // R3-3: small glowing sphere telegraphing the tracked target's ground point.
    aimDot: new THREE.SphereGeometry(1, 8, 6), // unit sphere: emit() scales it to 0.12 (F3-7)
  };
  for (const geo of Object.values(g)) geo.computeBoundingBox();
  return g;
}

function materialOf(p: PartName): THREE.Material {
  if (p === 'ring') return MATERIALS.hazard;
  if (p === 'chevron') return MATERIALS.accentGlow; // white glow: instanceColor carries amber -> white (R3-1, F3-3)
  if (p === 'arcAccent' || p === 'fusedring') return MATERIALS.accentGlow;
  if (p === 'trim' || p === 'platformTrim' || p === 'fusedtrim') return MATERIALS.accent;
  if (p.endsWith('Accent')) return MATERIALS.accent;
  if (p === 'priorityPip') return MATERIALS.accentGlow; // white glow: instanceColor shows the true priority hue
  if (p === 'aimDot') return MATERIALS.accentGlow;
  return MATERIALS.hull;
}
const AMBER = new THREE.Color(0xffb020), WHITE = new THREE.Color(0xffffff);
const COLOURED = (p: PartName) => p.endsWith('Accent') || p === 'fusedring' || p === 'trim' || p === 'platformTrim' || p === 'fusedtrim' || p === 'priorityPip' || p === 'chevron' || p === 'aimDot';

interface Part { name: PartName; mesh: THREE.InstancedMesh; n: number }
interface TState { type: TowerType; level: number; ascend: number; yaw: number; recoil: number; prevLevel: number; levelFlash: number; firingFlash: number; aimPoint: Vec2 | null; age: number }

export class TurretField {
  private scene: THREE.Scene;
  private geos: Record<PartName, THREE.BufferGeometry>;
  private parts = new Map<PartName, Part>();
  private state = new Map<number, TState>();
  private specs = new Map<string, TypeSpec>();
  private time = 0;
  private m = new THREE.Matrix4();
  private pivot: THREE.Matrix4 | null = null;   // juice-v1: this tower's pop, applied about its foot
  private pm = new THREE.Matrix4();
  private tmp = new THREE.Matrix4();
  private back = new THREE.Matrix4();
  private p = new THREE.Matrix4();
  private t = new THREE.Matrix4();
  private c = new THREE.Color();
  private boost = new THREE.Color();
  private chev = new THREE.Color();
  private v = new THREE.Vector3();
  private g = new THREE.Matrix4();   // grow() only: put() may be passed this.t
  private pending = new Set<number>(); // F0-3: kicks for towers not yet synced
  private built = new Set<number>();   // juice-v1: towers whose build event arrived before their first sync

  constructor(scene: THREE.Scene, capacity = 64) {
    this.scene = scene;
    this.geos = buildGeometries();
    for (const name of Object.keys(this.geos) as PartName[]) {
      const part: Part = { name, mesh: this.makeMesh(name, Math.max(1, capacity)), n: 0 };
      this.parts.set(name, part);
      scene.add(part.mesh);
    }
  }

  private makeMesh(name: PartName, cap: number): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(this.geos[name], materialOf(name), cap);
    mesh.name = `turret:${name}`;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (COLOURED(name)) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
    mesh.count = 0;
    mesh.frustumCulled = false; // instances move every frame; a cached bounding sphere would cull new towers
    mesh.castShadow = !(mesh.material instanceof THREE.MeshBasicMaterial);   // look-v1: lit parts cast, glow does not
    return mesh;
  }

  /** Double a part's capacity, keeping the instances written so far (same geometry and material). */
  private grow(part: Part) {
    const old = part.mesh;
    const next = this.makeMesh(part.name, old.instanceMatrix.count * 2);
    for (let i = 0; i < part.n; i++) {
      old.getMatrixAt(i, this.g); next.setMatrixAt(i, this.g);
      if (old.instanceColor && next.instanceColor) { old.getColorAt(i, this.c); next.setColorAt(i, this.c); }
    }
    this.scene.remove(old);
    old.dispose();
    this.scene.add(next);
    part.mesh = next;
  }

  private put(name: PartName, matrix: THREE.Matrix4, colour?: number | THREE.Color) {
    const part = this.parts.get(name)!;
    if (part.n >= part.mesh.instanceMatrix.count) this.grow(part);
    part.mesh.setMatrixAt(part.n, this.pivot ? this.tmp.multiplyMatrices(this.pivot, matrix) : matrix);
    if (colour !== undefined && part.mesh.instanceColor)
      part.mesh.setColorAt(part.n, typeof colour === 'number' ? this.c.setHex(colour) : colour);
    part.n++;
  }

  private spec(type: TowerType): TypeSpec {
    let s = this.specs.get(type);
    if (s) return s;
    const parents = PARENTS[type];
    if (parents) {
      s = { base: 'fusedbase', weapons: parents.map((type, i) => ({ type, ox: (2 * i / (parents.length - 1) - 1) * FUSED_OFFSET })),
        elements: [...FD.towers[type].elements], fused: true, height: 0 };
    } else {
      const bt = type as BaseType;
      s = { base: BASE_OF[bt], weapons: [{ type: bt, ox: 0 }], elements: [TD.towers[type].element], fused: false, height: 0 };
    }
    const top = BASE_TOP[s.base];
    const maxY = (p: PartName) => this.geos[p].boundingBox!.max.y;
    let h = s.fused ? maxY('fusedbase') * FUSED_SCALE : maxY(s.base);
    h = Math.max(h, top + maxY('platform'));
    for (const w of s.weapons) {
      const wp = WEAPON[w.type];
      h = Math.max(h, top + maxY(wp.head), top + maxY(wp.barrel), top + maxY(wp.accent));
    }
    s.height = h;
    this.specs.set(type, s);
    return s;
  }

  sync(towers: readonly Tower[], aim: (t: Tower) => Vec2 | null, dt: number): void {
    this.time += dt;
    const live = new Set<number>();
    for (const part of this.parts.values()) part.n = 0;
    for (const t of towers) {
      live.add(t.id);
      const kicked = this.pending.delete(t.id);
      let st = this.state.get(t.id);
      if (!st) {
        st = { type: t.type, level: t.level, ascend: Math.max(0, t.level - 5), yaw: 0, recoil: kicked ? 1 : 0, prevLevel: t.level, levelFlash: 0, firingFlash: kicked ? 0.25 : 0, aimPoint: null, age: this.built.delete(t.id) ? 0 : BUILD_POP };
        this.state.set(t.id, st);
      }
      const leveledUp = t.level > st.prevLevel;
      if (leveledUp) st.levelFlash = 0.5;
      st.type = t.type;
      st.level = t.level;
      st.ascend = Math.max(0, t.level - 5);
      st.prevLevel = t.level;
      const target = aim(t);
      st.aimPoint = target ? { x: target.x, y: target.y } : null;
      if (target) {
        const want = Math.atan2(target.x - t.pos.x, target.y - t.pos.y);
        const diff = wrap(want - st.yaw);
        const maxStep = TURN_RATE * dt;
        st.yaw = wrap(st.yaw + Math.max(-maxStep, Math.min(maxStep, diff)));
      }
      if (st.recoil > 0) st.recoil = Math.max(0, st.recoil - dt / RECOIL_TIME);
      if (st.firingFlash > 0) st.firingFlash = Math.max(0, st.firingFlash - dt);
      const [w, h] = popScale(st.age, st.levelFlash);
      st.age += dt;
      this.pivot = w === 1 && h === 1 ? null
        : this.pm.makeTranslation(t.pos.x, 0, t.pos.y).multiply(this.tmp.makeScale(w, h, w)).multiply(this.back.makeTranslation(-t.pos.x, 0, -t.pos.y));
      this.emit(t, st, dt);
      this.pivot = null;
    }
    for (const id of [...this.state.keys()]) if (!live.has(id)) this.state.delete(id);
    this.pending.clear();
    this.built.clear();
    for (const part of this.parts.values()) {
      part.mesh.count = part.n;
      part.mesh.instanceMatrix.needsUpdate = true;
      if (part.mesh.instanceColor) part.mesh.instanceColor.needsUpdate = true;
    }
  }

  private emit(t: Tower, st: TState, dt: number) {
    const s = this.spec(t.type);
    const x = t.pos.x, z = t.pos.y;
    const top = BASE_TOP[s.base];
    const sc = s.fused ? FUSED_SCALE : 1;
    const { m, p } = this;
    // R2-1: level-up flash decays over 0.5 s; while active it boosts the trim ring colour and chevron size.
    const lf = st.levelFlash;
    const trimBoost = lf > 0 ? 1 + lf * 2 : 1;
    // R3-1: past rank 5 the trim ring widens and chevrons grow and whiten (F3-1: ascend scales, never colours, the trim).
    const a = st.ascend;
    const ringGrow = Math.min(1.35, 1 + a * 0.06);
    const chevBoost = (lf > 0 ? 1 + lf * 0.3 : 1) * (a > 0 ? Math.min(1.25, 1.15 + a * 0.02) : 1);
    // base, traverse ring, level chevrons (never rotate)
    m.makeScale(sc, sc, sc).setPosition(x, 0, z);
    this.put(s.base, m);
    m.makeScale(sc, 1, sc).setPosition(x, top, z);
    this.put('ring', m);
    // R1-2: element-coloured trim ring around the top of the base, outside the hazard ring (r 0.34) so both show.
    const trimY = s.fused ? 0.62 : top + 0.02;
    const trimScale = s.fused ? 1 : sc;
    if (s.fused) {
      for (let k = 0; k < 2; k++) {
        m.makeRotationY(k * Math.PI).scale(this.v.set(ringGrow, 1, ringGrow)).setPosition(x, trimY, z);
        // fusion-v2: a pure tower (both elements the same) wears gold on its second half, like the chart's diagonal
        this.put('fusedtrim', m, this.boost.setHex(k && s.elements[1] === s.elements[0] ? 0xffd700 : ELEMENT_COLOR[s.elements[k] ?? s.elements[0]]).multiplyScalar(trimBoost));
      }
    } else {
      m.makeScale(trimScale * ringGrow, 1, trimScale * ringGrow).setPosition(x, trimY, z);
      // F2-1: boost as a float Color; a hex round-trip clips channels over 1 and wraps them dark.
      this.put('trim', m, this.boost.setHex(ELEMENT_COLOR[s.elements[0]]).multiplyScalar(trimBoost));
    }
    const ch = CHEVRON[s.base];
    const chevColour = t.grade ? this.chev.setHex(GRADE_CHEV[t.grade] ?? 0xffd700) : this.chev.copy(AMBER).lerp(WHITE, Math.min(1, a * 0.12));   // fusion-v3: grade badge
    for (let i = 0; i < t.level; i++) {
      const cx = x + ch.at[0] + ch.step[0] * i;
      const cy = ch.at[1] + ch.step[1] * i;
      const cz = z + ch.at[2];
      m.makeScale(chevBoost, chevBoost, chevBoost).setPosition(cx, cy, cz);
      this.put('chevron', m, chevColour);
    }
    if (s.fused) {
      for (let k = 0; k < 2; k++) {
        m.makeRotationY(this.time * 0.8 + k * Math.PI).setPosition(x, 0.5, z);
        this.put('fusedring', m, ELEMENT_COLOR[s.elements[k] ?? s.elements[0]]);
      }
    }
    // rotating platform and weapons
    p.makeRotationY(st.yaw).setPosition(x, top, z);
    this.put('platform', p);
    // R1-2: tint the platform's edge strip the same element colour.
    const platformTrimBoost = 1 + st.firingFlash * 1.2;
    m.makeRotationY(st.yaw).setPosition(x, top, z);
    this.put('platformTrim', m, this.boost.setHex(ELEMENT_COLOR[s.elements[0]]).multiplyScalar(platformTrimBoost));
    // R1-4: priority pip on the platform, pointing along the barrel axis, coloured by priority.
    m.makeRotationY(st.yaw).setPosition(x, top + 0.13, z);
    this.put('priorityPip', m, PRIORITY_COLOR[t.priority] ?? 0xffffff);
    for (const w of s.weapons) {
      const wp = WEAPON[w.type];
      const colour = ELEMENT_COLOR[TD.towers[w.type].element];
      m.makeTranslation(w.ox, 0, 0).premultiply(p);
      this.put(wp.head, m);
      const accentBoost = 1 + st.firingFlash * 2;
      this.put(wp.accent, m, this.boost.setHex(colour).multiplyScalar(accentBoost));
      const back = -RECOIL_DIST * st.recoil;
      this.t.makeTranslation(w.ox + wp.axis.x * back, wp.axis.y * back, wp.axis.z * back).premultiply(p);
      this.put(wp.barrel, this.t);
    }
    // R3-3: aim telegraph — small glowing dot on the tracked target's ground point.
    if (st.aimPoint) {
      m.makeScale(0.12, 0.12, 0.12).setPosition(st.aimPoint.x, 0.05, st.aimPoint.y);
      this.put('aimDot', m, ELEMENT_COLOR[s.elements[0]]);
    }
    // R2-1: decay the level-up flash by this frame's dt.
    if (st.levelFlash > 0) st.levelFlash = Math.max(0, st.levelFlash - dt);
  }

  /** A tower fired: its barrel kicks back and returns over 0.15 s. A tower not yet synced kicks on its first sync. */
  kick(towerId: number): void {
    const st = this.state.get(towerId);
    if (st) { st.recoil = 1; st.firingFlash = 0.25; } else this.pending.add(towerId);
  }

  /** juice-v1: a tower was just built: it drops in on its first sync. Towers that appear without a build event
   *  (a fresh view of a running game) stand at rest. */
  pop(towerId: number): void {
    const st = this.state.get(towerId);
    if (st) st.age = 0; else this.built.add(towerId);
  }

  view(id: number): { yaw: number; height: number; colours: number[]; recoil: number; pop: number } | null {
    const st = this.state.get(id);
    if (!st) return null;
    const s = this.spec(st.type);
    return { yaw: st.yaw, height: s.height, colours: s.elements.map(e => ELEMENT_COLOR[e]), recoil: st.recoil, pop: popScale(st.age, st.levelFlash)[1] };
  }

  /** Disposes the field's geometries and meshes; the shared MATERIALS stay usable. */
  dispose(): void {
    for (const part of this.parts.values()) { this.scene.remove(part.mesh); part.mesh.dispose(); }
    for (const g of Object.values(this.geos)) g.dispose();
    this.parts.clear();
    this.state.clear();
    this.pending.clear();
  }
}

/** Wrap an angle into (-PI, PI]. */
function wrap(a: number): number {
  a = ((a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  return a === -Math.PI ? Math.PI : a;
}
