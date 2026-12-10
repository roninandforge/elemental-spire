import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Game } from '../sim/game';
import type { TowerType, TileKind, Enemy, TileCoord, Element, TargetPriority, SimEvent } from '../sim/types';
import { towerStats } from '../sim/towers';
import { selectTarget } from '../sim/enemies';
import towersData from '../data/towers.json';
import gameData from '../data/game.json';
import fusionsData from '../data/fusions.json';
import { createPost } from './post';
import { TurretField } from './turrets';
import { HiveField } from './hive';

const FD = fusionsData as { towers: Record<string, { elements: Element[] }> };

export const ELEMENT_COLOR: Record<Element, number> = {
  lightning: 0xb48cff,
  ice: 0x6fe3ff,
  fire: 0xff8a3d,
  physical: 0xb8c0cc,
};

const TOWER_COLOR: Record<TowerType, number> = {
  arc_coil: 0xb48cff,
  frost_spire: 0x6fe3ff,
  mortar: 0xff8a3d,
  ballista: 0xb8c0cc,
  // M2 fused towers (blend of their two elements)
  cryo_arc: 0x8fb8ff,
  plasma_mortar: 0xe07ad0,
  rail_coil: 0xc8b0ff,
  thermal_lance: 0xffc0a0,
  shatter_ballista: 0xa0e8f0,
  siege_cannon: 0xd09060,
  // fusion-v2 pure towers: a deeper shade of their one element
  stasis_field: 0x3fc8ff,
  storm_pylon: 0x9a5cff,
  napalm_battery: 0xff5a1f,
  tandem_driver: 0xe2e8f0,
  // fusion-v2 p1 tier 3: the tier-2 parent's colour (the third element shows on the trim)
  tempest_array: 0x8fb8ff,
  glacier_lance: 0x8fb8ff,
  ion_storm_battery: 0xe07ad0,
  starbreak_cannon: 0xe07ad0,
  cryo_railgun: 0xc8b0ff,
  thermal_rail: 0xc8b0ff,
  flux_reactor: 0xffc0a0,
  immolator: 0xffc0a0,
  hailstorm_driver: 0xa0e8f0,
  permafrost_mortar: 0xa0e8f0,
  thunderhead_cannon: 0xd09060,
  avalanche_cannon: 0xd09060,
  blizzard_pylon: 0x9a5cff,
  lance_pylon: 0x9a5cff,
  null_field: 0x3fc8ff,
  thermal_shock_field: 0x3fc8ff,
  cinder_battery: 0xff5a1f,
  inferno_cannon: 0xff5a1f,
  meteor_driver: 0xe2e8f0,
  ion_driver: 0xe2e8f0,
  // fusion-v2 p2 Apex: a bright tone of the dominant element
  tesla_crown: 0xd8c0ff,
  ion_lance: 0xe6d8ff,
  absolute_zero: 0xc8f6ff,
  glacial_spear: 0xe0fbff,
  sunfall: 0xffb070,
  solar_lance: 0xffd0a0,
  mountain_breaker: 0xe8ecf2,
  godslayer: 0xffffff,
};

// moon-board (2026-11-01, style sheet v2): deck plates, regolith rock, Hive creep path.
const TILE_COLOR: Record<TileKind, number> = {
  empty: 0x5a616c,
  path: 0x4a1f63,
  spire: 0x2a2e35,
  spawn: 0x5a2a6a,
  rock: 0x8a8d93,
  wall: 0x3b4250,   // R2: dark bolted iron, a low barricade
};
// path-plan: planned-but-unrevealed route tiles wear a faint creep stain (empty lerped 25 % toward path).
const ROUTE_STAIN = new THREE.Color(TILE_COLOR.empty).lerp(new THREE.Color(TILE_COLOR.path), 0.25);
const CREEP_A = new THREE.Color(0x4a1f63);
const CREEP_B = new THREE.Color(0x7a35a0);

/** Glow colours are pushed above 1.0 so the bloom pass (threshold 0.85) picks them up; hulls never reach it. */
function glowMat(hex: number, boost: number): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color: hex, toneMapped: false });
  m.color.multiplyScalar(boost);
  return m;
}

/** moon-board: one shared material per surface kind. Board meshes never create their own; dispose() never frees these. */
export const MATERIALS = {
  deck: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0.0, flatShading: true }),   // look-v1: less metal, no env map to reflect
  outer: new THREE.MeshStandardMaterial({ color: 0x1d1f24, roughness: 1.0, metalness: 0.0 }),   // look-v1: the plain beyond the board stays darker than it
  regolith: new THREE.MeshStandardMaterial({ color: 0x6b6e74, roughness: 1.0, metalness: 0.0, flatShading: true }),
  creep: new THREE.MeshStandardMaterial({ color: 0x2a1830, roughness: 0.9, emissive: 0x1a0828 }),
  hull: new THREE.MeshStandardMaterial({ color: 0x4a5058, roughness: 0.6, metalness: 0.15, flatShading: true }),
  crate: new THREE.MeshStandardMaterial({ color: 0x5b6142, roughness: 0.85, metalness: 0.1, flatShading: true }),
  hazard: new THREE.MeshStandardMaterial({ color: 0xf5c400, roughness: 0.6, metalness: 0.2 }),
  glow: glowMat(0x4fd1ff, 2.5),
  lamp: glowMat(0xfff1c8, 1.4),   // look-v1: was 2.5; the floodlight heads bloomed into blobs
  shadow: new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, depthWrite: false }),
  // turrets (graphics phase 2): element accents come from instanceColor on white materials.
  accent: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.3 }),
  accentGlow: glowMat(0xffffff, 1.8),
  amber: glowMat(0xffb020, 2.0),
  // hive (graphics phase 3): enemy flesh and the element glow under it, hue from instanceColor.
  hive: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, flatShading: true }),
  hiveGlow: new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, transparent: true, opacity: 0.55, depthWrite: false }),
  hpBar: new THREE.MeshBasicMaterial({ color: 0xff4444, side: THREE.DoubleSide }),
};
const SHARED = new Set<THREE.Material>(Object.values(MATERIALS));

/** look-v1: smooth value noise in 0..1 (two octaves) so the deck reads as worn ground, not a checkerboard. */
export function groundNoise(x: number, y: number): number {
  const h = (i: number, j: number) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
  const oct = (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
    return (h(i, j) * (1 - su) + h(i + 1, j) * su) * (1 - sv) + (h(i, j + 1) * (1 - su) + h(i + 1, j + 1) * su) * sv;
  };
  return 0.65 * oct(x / 5, y / 5) + 0.35 * oct(x / 2, y / 2);
}
/** look-v1: a tile's shade: 0.86..1.08 of its base colour. */
export const groundShade = (tx: number, ty: number) => 0.86 + 0.22 * groundNoise(tx, ty);

/** Deterministic PRNG so the board decoration is identical every run. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A disc whose vertex alpha fades from 0.55 at the centre to 0 at the rim: a fake contact shadow. */
function shadowDiscGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CircleGeometry(0.5, 24);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.getAttribute('position');
  const col = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getZ(i)) / 0.5;
    col[i * 4 + 3] = 0.55 * (1 - Math.min(1, r));
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
  return geo;
}

// r1 review: the renderer is injectable so the scene graph can be tested under jsdom (no WebGL there).
// Production passes nothing and gets a WebGLRenderer. Tests: tests/render-scene.harness.ts.
export interface RendererLike {
  domElement: HTMLCanvasElement;
  shadowMap: { enabled: boolean };
  setSize(w: number, h: number): void;
  setPixelRatio(r: number): void;
  render(scene: THREE.Scene, camera: THREE.Camera): void;
  dispose(): void;
}

export class SceneView {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  private renderer: RendererLike;
  private controls: OrbitControls;
  private game: Game;
  private container: HTMLElement;
  private ghostMesh: THREE.Mesh | null = null;
  private ghostRange: THREE.Mesh | null = null;
  private selectedRing: THREE.Mesh | null = null;
  private hoverRing: THREE.Mesh | null = null;
  private hoveredTowerId: number | null = null;
  private listeners = new AbortController(); // F1-1: dispose() removes the hover listeners
  private spireCrystal: THREE.Mesh | null = null;
  private tileMesh: THREE.InstancedMesh | null = null;
  private projectilePool: THREE.Mesh[] = [];
  private projectileActive: THREE.Mesh[] = [];
  private dummy = new THREE.Object3D();
  private time = 0;
  // R3-6: per-tower cached selectTarget result, valid for ~0.1s.
  private targetCache: Map<number, { target: Enemy | null; until: number; priority: TargetPriority; range: number; minRange: number }> = new Map();
  // path-grow: track last path length to recolour ground without rebuilding mesh
  private lastPathLength: number = -1;
  // moon-board: creep pulse targets, the bloom composer (real WebGL only), contact shadows.
  private pathIdx: number[] = [];
  private composer?: { render(dt: number): void; setSize(w: number, h: number): void; dispose(): void };
  private shadowMesh: THREE.InstancedMesh | null = null;
  private shadowSig: string | null = null; // null forces the first sync (an empty tower list must still trim count)

  /** turrets: every tower part is one shared InstancedMesh (src/render/turrets.ts). */
  private turrets!: TurretField;
  /** hive: every enemy part is one shared InstancedMesh per kind (src/render/hive.ts). */
  private hive!: HiveField;
  private get enemyMeshes() { return this.hive.bodies; }
  private get enemyHpBars() { return this.hive.bars; }

  constructor(container: HTMLElement, game: Game, opts: { renderer?: RendererLike } = {}) {
    this.container = container;
    this.game = game;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x05070b);

    const w = container.clientWidth || 800;
    const h = container.clientHeight || 600;
    this.camera = new THREE.PerspectiveCamera(50, w / h, 0.1, 1000);


    const ownRenderer = !opts.renderer;
    this.renderer = opts.renderer ?? new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio ?? 1, 2));
    this.renderer.shadowMap.enabled = true;   // look-v1
    (this.renderer.shadowMap as { type?: THREE.ShadowMapType }).type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enablePan = true;
    this.controls.enableZoom = true;
    this.controls.enableRotate = true;
    this.controls.maxPolarAngle = Math.PI / 2.1;
    this.controls.minDistance = 5;
    this.controls.maxDistance = 60;
    this.fitCamera();

    this.buildLights();
    this.buildGround();
    this.lastPathLength = this.game.state.grid.path.length;
    this.buildMoon();
    this.buildSky();
    this.buildProps();
    this.buildShadows();
    this.buildSpire();
    this.hive = new HiveField(this.scene);
    this.buildProjectilePool();
    this.turrets = new TurretField(this.scene);
    this.buildGhost();
    this.buildSelectedRing();
    this.buildHoverRing();
    if (ownRenderer) {
      this.composer = createPost(this.renderer as THREE.WebGLRenderer, this.scene, this.camera, w, h);
      // The composer renders several passes a frame; count the whole frame, not just the last pass.
      (this.renderer as THREE.WebGLRenderer).info.autoReset = false;
    }

    // R1-3: track the tower under the cursor so its range ring can be shown on hover.
    const onMove = (ev: MouseEvent) => {
      const tc = this.pickTile(ev.clientX, ev.clientY);
      let id: number | null = null;
      if (tc) {
        const t = this.game.state.towers.find((tt) => tt.tile.tx === tc.tx && tt.tile.ty === tc.ty);
        if (t) id = t.id;
      }
      this.setHovered(id);
    };
    const onLeave = () => this.setHovered(null);
    container.addEventListener('mousemove', onMove, { signal: this.listeners.signal });
    container.addEventListener('mouseleave', onLeave, { signal: this.listeners.signal });
  }

  /** R1-3: drive the hover range ring from a tower id (null clears it). */
  setHovered(id: number | null): void {
    this.hoveredTowerId = id;
    const ring = this.hoverRing;
    if (!ring) return;
    if (id === null) {
      ring.visible = false;
      return;
    }
    const t = this.game.state.towers.find((tt) => tt.id === id);
    if (!t) { ring.visible = false; return; }
    const range = towerStats(t.type, t.level).range;
    ring.visible = true;
    ring.position.set(t.pos.x, 0.02, t.pos.y);
    ring.scale.set(range, range, 1);
  }

  /** moon-board: exactly three lights; look-v1: the warm sun alone casts soft shadows over the board. All glow is emissive. */
  private buildLights() {
    const g = this.game.state.grid;
    const cx = g.width / 2, cz = g.height / 2;
    const sun = new THREE.DirectionalLight(0xffe6c8, 2.6);
    sun.position.set(cx - 22, 14, cz + 10);
    sun.target.position.set(cx, 0, cz);
    const fill = new THREE.HemisphereLight(0x8090b0, 0x303030, 0.6);
    const rim = new THREE.DirectionalLight(0x6fa8ff, 0.5);
    rim.position.set(cx + 18, 10, cz - 24);
    rim.target.position.set(cx, 0, cz);
    for (const l of [sun, rim]) { l.castShadow = false; this.scene.add(l.target); }
    sun.castShadow = true;
    const r = Math.hypot(g.width, g.height) / 2 + 2, sc = sun.shadow.camera;
    [sc.left, sc.right, sc.top, sc.bottom, sc.near, sc.far] = [-r, r, r, -r, 1, 80];
    sc.updateProjectionMatrix();   // F0-1: never trust the renderer to do it
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
    sun.shadow.radius = 3;
    this.scene.add(sun, fill, rim);
  }

  /** moon-board: regolith plain under the grid plus a ring of low craters, one InstancedMesh. */
  private buildMoon() {
    const g = this.game.state.grid;
    const cx = g.width / 2, cz = g.height / 2;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(g.width * 3, g.height * 3, 1, 1), MATERIALS.outer);
    plane.receiveShadow = true;
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(cx, -0.06, cz);
    this.scene.add(plane);

    const rnd = mulberry32(1969);
    const n = 12;
    const craters = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.28, 5, 18), MATERIALS.regolith, n);
    const shade = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + rnd() * 0.4;
      const dist = Math.max(g.width, g.height) * (0.75 + rnd() * 0.55);
      const s = 1.2 + rnd() * 2.2;
      this.dummy.position.set(cx + Math.cos(ang) * dist, -0.06, cz + Math.sin(ang) * dist);
      this.dummy.rotation.set(-Math.PI / 2, 0, 0);
      this.dummy.scale.set(s, s, 0.35 * s);
      this.dummy.updateMatrix();
      craters.setMatrixAt(i, this.dummy.matrix);
      craters.setColorAt(i, shade.setScalar(0.75 + rnd() * 0.2));
    }
    this.dummy.rotation.set(0, 0, 0);
    this.dummy.scale.set(1, 1, 1);
    this.scene.add(craters);
  }

  /** moon-board: black sky, one Points starfield, one far planet low on the horizon. */
  private buildSky() {
    const g = this.game.state.grid;
    const rnd = mulberry32(42);
    const count = 1200;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const u = rnd() * 2 - 1, th = rnd() * Math.PI * 2, r = 420;
      const s = Math.sqrt(1 - u * u);
      pos[i * 3] = g.width / 2 + r * s * Math.cos(th);
      pos[i * 3 + 1] = Math.abs(r * u) * 0.9 + 5;
      pos[i * 3 + 2] = g.height / 2 + r * s * Math.sin(th);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const stars = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xdfe8ff, size: 1.6, sizeAttenuation: false }));
    this.scene.add(stars);

    const planet = new THREE.Mesh(
      new THREE.SphereGeometry(38, 32, 16),
      new THREE.MeshStandardMaterial({ color: 0x3b6ea8, roughness: 0.9, emissive: 0x0a1a30 }),
    );
    planet.position.set(g.width / 2 - 160, 18, g.height / 2 - 260);
    this.scene.add(planet);
  }

  /** moon-board: floodlight poles (+ lamp heads) and cargo crates outside the grid; one InstancedMesh per kind. */
  private buildProps() {
    const g = this.game.state.grid;
    const rnd = mulberry32(7);
    const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.1, 2.4, 6), MATERIALS.hull, 8);
    const lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(0.34, 0.14, 0.22), MATERIALS.lamp, 8);
    const corners: Array<[number, number]> = [
      [-1.2, -1.2], [g.width + 1.2, -1.2], [-1.2, g.height + 1.2], [g.width + 1.2, g.height + 1.2],
      [g.width / 2, -1.4], [g.width / 2, g.height + 1.4], [-1.4, g.height / 2], [g.width + 1.4, g.height / 2],
    ];
    corners.forEach(([x, z], i) => {
      this.dummy.position.set(x, 1.2, z);
      this.dummy.updateMatrix();
      poles.setMatrixAt(i, this.dummy.matrix);
      this.dummy.position.set(x, 2.45, z);
      this.dummy.lookAt(g.width / 2, 2.45, g.height / 2);
      this.dummy.updateMatrix();
      lamps.setMatrixAt(i, this.dummy.matrix);
      this.dummy.rotation.set(0, 0, 0);
    });
    const crates = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 0.55, 0.7), MATERIALS.crate, 10);
    for (let i = 0; i < 10; i++) {
      const side = i % 4;
      const t = 2 + rnd() * (Math.max(g.width, g.height) - 4);
      const off = 2.2 + rnd() * 1.2;
      const x = side === 0 ? -off : side === 1 ? g.width + off : t;
      const z = side === 2 ? -off : side === 3 ? g.height + off : t;
      const stack = i % 3 === 0 ? 0.55 : 0;
      this.dummy.position.set(x, 0.27 + stack, z);
      this.dummy.rotation.set(0, rnd() * Math.PI, 0);
      this.dummy.updateMatrix();
      crates.setMatrixAt(i, this.dummy.matrix);
    }
    this.dummy.rotation.set(0, 0, 0);
    this.scene.add(poles, lamps, crates);
  }

  /** moon-board: soft dark discs under the reactor and every tower (no shadow maps). */
  private buildShadows() {
    const g = this.game.state.grid;
    const max = g.width * g.height + 1;
    this.shadowMesh = new THREE.InstancedMesh(shadowDiscGeometry(), MATERIALS.shadow, max);
    this.shadowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.shadowMesh.renderOrder = 1;
    this.syncShadows();
    this.scene.add(this.shadowMesh);
  }

  private syncShadows() {
    const mesh = this.shadowMesh;
    if (!mesh) return;
    const st = this.game.state;
    const sig = st.towers.map(t => `${t.id}@${t.pos.x},${t.pos.y}`).join('|');
    if (sig === this.shadowSig) return;
    this.shadowSig = sig;
    const sp = st.grid.spire;
    this.dummy.position.set(sp.tx + 0.5, 0.061, sp.ty + 0.5);
    this.dummy.scale.set(2.6, 1, 2.6);
    this.dummy.updateMatrix();
    mesh.setMatrixAt(0, this.dummy.matrix);
    let i = 1;
    for (const t of st.towers) {
      this.dummy.position.set(t.pos.x, 0.061, t.pos.y);
      this.dummy.scale.set(1.5, 1, 1.5);
      this.dummy.updateMatrix();
      mesh.setMatrixAt(i++, this.dummy.matrix);
    }
    this.dummy.scale.set(1, 1, 1);
    mesh.count = i;
    mesh.instanceMatrix.needsUpdate = true;
  }

  /** moon-board: draw calls and triangles of the last frame (zeros for a renderer without info, e.g. tests). */
  stats(): { drawCalls: number; triangles: number } {
    const info = (this.renderer as unknown as { info?: { render?: { calls: number; triangles: number } } }).info;
    if (!info || !info.render) return { drawCalls: 0, triangles: 0 };
    return { drawCalls: info.render.calls, triangles: info.render.triangles };
  }

  private buildGround() {
    const grid = this.game.state.grid;
    const count = grid.width * grid.height;
    const geo = new THREE.BoxGeometry(0.95, 0.1, 0.95);
    // moon-board: one shared material; tile kind comes from instanceColor (deck / regolith / creep).
    const mesh = new THREE.InstancedMesh(geo, MATERIALS.deck, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.receiveShadow = true;
    this.tileMesh = mesh;
    this.recolourGround();
    this.scene.add(mesh);
  }

  private recolourGround() {
    const grid = this.game.state.grid;
    const mesh = this.tileMesh;
    if (!mesh) return;
    const color = new THREE.Color();
    const planned = new Set(grid.route.map((t) => t.ty * grid.width + t.tx));
    this.pathIdx = [];
    let i = 0;
    for (let ty = 0; ty < grid.height; ty++) {
      for (let tx = 0; tx < grid.width; tx++) {
        const kind = grid.tiles[ty * grid.width + tx];
        if (kind === 'path') this.pathIdx.push(i);
        mesh.setColorAt(i, (planned.has(i) ? color.copy(ROUTE_STAIN) : color.setHex(TILE_COLOR[kind])).multiplyScalar(groundShade(tx, ty)));
        const lift = kind === 'rock' ? 1.5 : kind === 'wall' ? 1.3 : kind === 'path' ? 0.5 : 1;   // R2: walls below rock; look-v1: the path is a sunken channel
        this.dummy.position.set(tx + 0.5, (lift - 1) * (kind === 'path' ? 0.1 : 0.3), ty + 0.5);
        this.dummy.scale.set(1, lift, 1);
        this.dummy.updateMatrix();
        mesh.setMatrixAt(i, this.dummy.matrix);
        i++;
      }
    }
    this.dummy.scale.set(1, 1, 1);
    mesh.instanceColor!.needsUpdate = true;
    mesh.instanceMatrix.needsUpdate = true;
  }

  /** moon-board: the Hive creep pulses between two violets; instanceColor only, no new meshes. */
  private pulseCreep() {
    const mesh = this.tileMesh;
    if (!mesh || this.pathIdx.length === 0) return;
    const w = this.game.state.grid.width;
    const c = new THREE.Color();
    for (const i of this.pathIdx) {
      const tx = i % w, ty = Math.floor(i / w);
      const k = 0.5 + 0.5 * Math.sin(this.time * 1.5 + tx * 0.7 + ty * 0.7);
      mesh.setColorAt(i, c.copy(CREEP_A).lerp(CREEP_B, k).multiplyScalar(groundShade(tx, ty)));
    }
    mesh.instanceColor!.needsUpdate = true;
  }

  /** moon-board: the Spire is the base reactor: a domed command bunker, two radio masts, the glowing core. */
  private buildSpire() {
    const grid = this.game.state.grid;
    const tc = grid.spire;
    const group = new THREE.Group();
    group.position.set(tc.tx + 0.5, 0, tc.ty + 0.5);

    const bunker = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.55, 1.7), MATERIALS.hull);
    bunker.position.y = 0.28;
    const trim = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.08, 1.78), MATERIALS.hazard);
    trim.position.y = 0.58;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.72, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), MATERIALS.hull);
    dome.position.y = 0.6;
    for (const m of [bunker, trim, dome]) m.castShadow = true;
    group.add(bunker, trim, dome);
    for (const [x, z, hgt] of [[-0.62, -0.62, 1.9], [0.62, 0.55, 1.4]] as const) {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, hgt, 5), MATERIALS.hull);
      mast.position.set(x, 0.55 + hgt / 2, z);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 4), MATERIALS.lamp);
      tip.position.set(x, 0.55 + hgt, z);
      group.add(mast, tip);
    }

    // The reactor core: its own material, because its emissive tracks spire hp. toneMapped:false lets it bloom.
    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0x4fd1ff,
      emissive: 0x4fd1ff,
      emissiveIntensity: 1.1,
      toneMapped: false,
    });
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.4, 0), crystalMat);
    crystal.position.y = 1.65;
    group.add(crystal);
    this.spireCrystal = crystal;

    this.scene.add(group);
  }

  private syncTowers(dt: number) {
    const state = this.game.state;
    const ids = new Set(state.towers.map(t => t.id));
    for (const id of [...this.targetCache.keys()]) if (!ids.has(id)) this.targetCache.delete(id);
    this.turrets.sync(state.towers, (t) => this.findTarget(t)?.pos ?? null, dt);
    // R1-3: drop hover if its tower no longer exists.
    if (this.hoveredTowerId !== null && !state.towers.some((t) => t.id === this.hoveredTowerId)) {
      this.setHovered(null);
    }
  }

  /** turrets: a shot kicks the firing tower's barrel. main.ts passes every drained batch of sim events. */
  onEvents(events: readonly SimEvent[]): void {
    for (const e of events) if (e.t === 'shot') this.turrets.kick(e.towerId); else if (e.t === 'build') this.turrets.pop(e.towerId);
  }

  /**
   * Read-only view of one tower's model (tests and the browser check use this, never towerMeshes internals).
   * yaw: turret heading in radians (0 until it first has a target); height: model top in world y;
   * colours: hex colours of the model's element accents; recoil: barrel kick 0..1 (0 at rest).
   */
  towerView(id: number): { yaw: number; height: number; colours: number[]; recoil: number } | null {
    return this.turrets.view(id);
  }

  private findTarget(t: any): Enemy | null {
    const state = this.game.state;
    const stats = towerStats(t.type, t.level);
    const range = stats.range;
    const minRange = stats.minRange ?? 0;
    const priority = t.priority as TargetPriority;
    const cached = this.targetCache.get(t.id);
    // R3-6: reuse cached result while still fresh and the cached target is still valid.
    if (cached && cached.until > this.time && cached.priority === priority && cached.range === range && cached.minRange === minRange) {
      const c = cached.target;
      // A cached miss may be stale: enemies move, so recompute instead of trusting a null.
      if (c !== null) {
        // recompute only if cached target died or left range
        if (c.alive) {
          const dx = c.pos.x - t.pos.x;
          const dy = c.pos.y - t.pos.y;
          if (dx * dx + dy * dy <= range * range + 1e-9 && dx * dx + dy * dy >= minRange * minRange - 1e-9) {
            return c;
          }
        }
      }
    }
    const target = selectTarget(state.enemies, t.pos, range, priority, minRange);
    this.targetCache.set(t.id, { target, until: this.time + 0.1, priority, range, minRange });
    return target;
  }

  private projectileCapacity = 64;

  private syncEnemies() {
    this.hive.sync(this.game.state.enemies, this.time, this.camera);
  }

  private buildProjectilePool() {
    const geo = new THREE.SphereGeometry(0.12, 6, 6);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffaa, emissive: 0xffff44, emissiveIntensity: 1 });
    for (let i = 0; i < this.projectileCapacity; i++) {
      const m = new THREE.Mesh(geo, mat.clone());
      m.visible = false;
      this.projectilePool.push(m);
      this.scene.add(m);
    }
  }

  private ensureProjectileCapacity(needed: number) {
    if (needed <= this.projectilePool.length) return;
    const geo = new THREE.SphereGeometry(0.12, 6, 6);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffaa, emissive: 0xffff44, emissiveIntensity: 1 });
    while (this.projectilePool.length < needed) {
      const m = new THREE.Mesh(geo, mat.clone());
      m.visible = false;
      this.projectilePool.push(m);
      this.scene.add(m);
    }
    this.projectileCapacity = this.projectilePool.length;
  }

  private syncProjectiles() {
    const state = this.game.state;
    const needed = state.projectiles.length;
    this.ensureProjectileCapacity(needed);
    this.projectileActive.length = 0;
    for (let i = 0; i < this.projectilePool.length; i++) {
      const m = this.projectilePool[i];
      if (i < needed) {
        const p = state.projectiles[i];
        const frac = p.total > 0 ? Math.min(1, p.travelled / p.total) : 0;
        const x = p.from.x + (p.to.x - p.from.x) * frac;
        const y = p.from.y + (p.to.y - p.from.y) * frac;
        m.position.set(x, 0.3, y);
        m.visible = true;
        this.projectileActive.push(m);
      } else {
        m.visible = false;
      }
    }
  }

  private buildGhost() {
    const geo = new THREE.CylinderGeometry(0.4, 0.4, 0.1, 16);
    const mat = new THREE.MeshBasicMaterial({ color: 0x00ff00, transparent: true, opacity: 0.5 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false;
    this.ghostMesh = mesh;
    this.scene.add(mesh);

    const ringGeo = new THREE.RingGeometry(0.95, 1.0, 32);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x00ff00, side: THREE.DoubleSide, transparent: true, opacity: 0.35 });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.visible = false;
    this.ghostRange = ring;
    this.scene.add(ring);
  }

  setGhost(type: TowerType | null, tc: TileCoord | null, valid: boolean) {
    if (!this.ghostMesh) return;
    if (!type || !tc) {
      this.ghostMesh.visible = false;
      if (this.ghostRange) this.ghostRange.visible = false;
      return;
    }
    this.ghostMesh.visible = true;
    this.ghostMesh.position.set(tc.tx + 0.5, 0.05, tc.ty + 0.5);
    const mat = this.ghostMesh.material as THREE.MeshBasicMaterial;
    mat.color.setHex(valid ? TOWER_COLOR[type] : 0xff3333);
    if (this.ghostRange) {
      const range = (towersData as any).towers[type]?.range ?? (fusionsData as any).towers[type]?.range;
      this.ghostRange.visible = true;
      this.ghostRange.position.set(tc.tx + 0.5, 0.02, tc.ty + 0.5);
      this.ghostRange.scale.set(range, range, 1);
      const rmat = this.ghostRange.material as THREE.MeshBasicMaterial;
      rmat.color.setHex(valid ? TOWER_COLOR[type] : 0xff3333);
    }
  }

  private buildSelectedRing() {
    const geo = new THREE.RingGeometry(0.95, 1.0, 32);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffff00, side: THREE.DoubleSide, transparent: true, opacity: 0.6 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    this.selectedRing = mesh;
    this.scene.add(mesh);
  }

  private buildHoverRing() {
    const geo = new THREE.RingGeometry(0.95, 1.0, 32);
    const mat = new THREE.MeshBasicMaterial({ color: 0x6fe3ff, side: THREE.DoubleSide, transparent: true, opacity: 0.45 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    this.hoverRing = mesh;
    this.scene.add(mesh);
  }

  setSelected(towerId: number | null) {
    if (!this.selectedRing) return;
    if (towerId === null) {
      this.selectedRing.visible = false;
      return;
    }
    const t = this.game.state.towers.find(tt => tt.id === towerId);
    if (!t) { this.selectedRing.visible = false; return; }
    const range = towerStats(t.type, t.level).range;
    this.selectedRing.visible = true;
    this.selectedRing.position.set(t.pos.x, 0.02, t.pos.y);
    this.selectedRing.scale.set(range, range, 1);
  }

  /** look-v1: frame the whole board from a tilted view (heights and shadows read), centred, a little margin. */
  fitCamera(): void {
    const g = this.game.state.grid, c = new THREE.Vector3(g.width / 2, 0, g.height / 2);
    const vf = THREE.MathUtils.degToRad(this.camera.fov), hf = 2 * Math.atan(Math.tan(vf / 2) * this.camera.aspect);
    const d = (Math.hypot(g.width, g.height) / 2) * 0.9 / Math.sin(Math.min(vf, hf) / 2);
    this.camera.position.copy(c).addScaledVector(SceneView.VIEW, d);
    this.camera.lookAt(c);
    this.controls.target.copy(c);
    this.controls.maxDistance = Math.max(60, d * 1.5);
    this.controls.update();
  }
  static readonly VIEW = new THREE.Vector3(0.3, 1, 0.55).normalize();

  pickTile(clientX: number, clientY: number): TileCoord | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, this.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const target = new THREE.Vector3();
    const hit = raycaster.ray.intersectPlane(plane, target);
    if (!hit) return null;
    const grid = this.game.state.grid;
    const tc = { tx: Math.floor(target.x), ty: Math.floor(target.z) };
    if (tc.tx < 0 || tc.ty < 0 || tc.tx >= grid.width || tc.ty >= grid.height) return null;
    return tc;
  }

  resize() {
    const w = this.container.clientWidth || 800;
    const h = this.container.clientHeight || 600;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.fitCamera();
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
  }

  render(frameDt: number) {
    this.time += frameDt;
    // path-grow + R2: recolour ground when the path grows or a wall goes up or down (no mesh rebuild)
    const g = this.game.state.grid;
    const curLen = g.tiles.reduce((h, k, i) => (k === 'wall' ? (h * 31 + i + 1) | 0 : h), g.path.length);   // which tiles, not how many
    if (curLen !== this.lastPathLength) {
      this.recolourGround();
      this.lastPathLength = curLen;
    }
    this.pulseCreep();
    // pulse spire crystal by hp ratio
    if (this.spireCrystal) {
      const ratio = this.game.state.spireHp / this.game.state.spireMaxHp;
      const mat = this.spireCrystal.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = 0.2 + ratio * 0.9;   // was 0.3 + 2.2·ratio; the core blew out the board around it
      this.spireCrystal.scale.setScalar(0.8 + Math.sin(this.time * 2) * 0.1);
    }
    this.controls.update(); // F0-3: camera first, so billboarded hp bars use this frame's orientation
    this.syncTowers(frameDt);
    this.syncEnemies();
    this.syncProjectiles();
    this.syncShadows();
    // R1-3: keep hover ring in sync with the tower under the cursor.
    this.setHovered(this.hoveredTowerId);
    if (this.composer) { (this.renderer as THREE.WebGLRenderer).info.reset(); this.composer.render(frameDt); }
    else this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.listeners.abort();
    this.controls.dispose();
    this.composer?.dispose();
    this.turrets.dispose();
    this.hive.dispose();
    this.scene.traverse(obj => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh || obj instanceof THREE.Points) {
        obj.geometry.dispose();
        // moon-board: shared MATERIALS live for the module; a second SceneView reuses them.
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) if (!SHARED.has(m)) m.dispose();
      }
    });
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
  }
}
