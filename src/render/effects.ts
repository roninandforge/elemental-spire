import * as THREE from 'three';
import type { SimEvent } from '../sim/types';
import type { Game } from '../sim/game';
import { shakeOn } from '../juice/settings';

const ELEMENT_COLOR: Record<string, number> = {
  lightning: 0x66ccff,
  ice: 0x66ffff,
  fire: 0xff8833,
  physical: 0xcccccc,
};

const MAX_EFFECTS = 256;
const MAX_SHAKE = 1.0;
const MAX_DAMAGE_SCALE = 2.0;

interface Pooled {
  active: boolean;
  age: number;
  life: number;
  group: THREE.Group;
  update: (dt: number, e: Pooled) => boolean;
  chainPoints?: THREE.Vector3[];
  chainJitter?: number[];
}

function disposeMaterial(m: any): void {
  if (!m) return;
  if (Array.isArray(m)) { m.forEach(disposeMaterial); return; }
  if (m.map) { m.map.dispose(); m.map = null; }
  if (typeof m.dispose === 'function') m.dispose();
}

// p3 review: geometries in `keep` are the shared templates (R3-4); everything else an effect built is freed.
function disposeObject(o: THREE.Object3D, keep?: Set<THREE.BufferGeometry>): void {
  o.traverse((child: any) => {
    // F1-1: Sprite geometry is three's shared static; never dispose it.
    if (child.geometry && !child.isSprite && !keep?.has(child.geometry) && typeof child.geometry.dispose === 'function') child.geometry.dispose();
    disposeMaterial(child.material);
  });
}

function clearGroup(g: THREE.Group, keep?: Set<THREE.BufferGeometry>): void {
  disposeObject(g, keep);
  while (g.children.length) g.remove(g.children[0]);
}

export class Effects {
  private scene: THREE.Scene;
  private camera: THREE.Camera;
  private pool: Pooled[] = [];
  private free: Pooled[] = [];
  private damageNumbers = true;

  private shake = 0;
  private shakeOffset = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 };

  private damageNumberSeq = 0;

  // R3-4: shared template geometries, created once and reused across spawns.
  private sparkSmallGeom?: THREE.SphereGeometry;
  private sparkLargeGeom?: THREE.SphereGeometry;
  private pulseRingGeom?: THREE.RingGeometry;
  private explodeSphereGeom?: THREE.SphereGeometry;
  private explodeRingGeom?: THREE.RingGeometry;
  private killBurstGeom?: THREE.SphereGeometry;
  private killCoinGeom?: THREE.CylinderGeometry;
  private leakFlashGeom?: THREE.SphereGeometry;
  private leakRingGeom?: THREE.RingGeometry;
  private leakStreakGeom?: THREE.BoxGeometry;

  private getSparkSmallGeom(): THREE.SphereGeometry {
    if (!this.sparkSmallGeom) this.sparkSmallGeom = new THREE.SphereGeometry(0.05, 6, 6);
    return this.sparkSmallGeom;
  }
  private getSparkLargeGeom(): THREE.SphereGeometry {
    if (!this.sparkLargeGeom) this.sparkLargeGeom = new THREE.SphereGeometry(0.09, 6, 6);
    return this.sparkLargeGeom;
  }
  private getPulseRingGeom(): THREE.RingGeometry {
    if (!this.pulseRingGeom) this.pulseRingGeom = new THREE.RingGeometry(0.1, 0.2, 32);
    return this.pulseRingGeom;
  }
  private getExplodeSphereGeom(): THREE.SphereGeometry {
    if (!this.explodeSphereGeom) this.explodeSphereGeom = new THREE.SphereGeometry(0.2, 12, 12);
    return this.explodeSphereGeom;
  }
  private getExplodeRingGeom(): THREE.RingGeometry {
    if (!this.explodeRingGeom) this.explodeRingGeom = new THREE.RingGeometry(0.1, 0.3, 32);
    return this.explodeRingGeom;
  }
  private getKillBurstGeom(): THREE.SphereGeometry {
    if (!this.killBurstGeom) this.killBurstGeom = new THREE.SphereGeometry(0.15, 8, 8);
    return this.killBurstGeom;
  }
  private getKillCoinGeom(): THREE.CylinderGeometry {
    if (!this.killCoinGeom) this.killCoinGeom = new THREE.CylinderGeometry(0.1, 0.1, 0.03, 12);
    return this.killCoinGeom;
  }
  private getLeakFlashGeom(): THREE.SphereGeometry {
    if (!this.leakFlashGeom) this.leakFlashGeom = new THREE.SphereGeometry(0.6, 12, 12);
    return this.leakFlashGeom;
  }
  private getLeakRingGeom(): THREE.RingGeometry {
    if (!this.leakRingGeom) this.leakRingGeom = new THREE.RingGeometry(0.2, 0.7, 32);
    return this.leakRingGeom;
  }
  private getLeakStreakGeom(): THREE.BoxGeometry {
    if (!this.leakStreakGeom) this.leakStreakGeom = new THREE.BoxGeometry(0.04, 0.04, 0.6);
    return this.leakStreakGeom;
  }

  private sharedGeoms(): Set<THREE.BufferGeometry> {
    const s = new Set<THREE.BufferGeometry>();
    for (const g of [this.sparkSmallGeom, this.sparkLargeGeom, this.pulseRingGeom, this.explodeSphereGeom, this.explodeRingGeom,
      this.killBurstGeom, this.killCoinGeom, this.leakFlashGeom, this.leakRingGeom, this.leakStreakGeom]) if (g) s.add(g);
    return s;
  }

  constructor(scene: THREE.Scene, camera: THREE.Camera) {
    this.scene = scene;
    this.camera = camera;
  }

  formatDamageAmount(n: number): string {
    const a = Math.abs(n);
    if (a >= 1e9) return (n / 1e9).toFixed(1).replace(/\.0$/, '') + 'B';
    if (a >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
    if (a >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
    return String(Math.round(n));
  }

  handle(events: SimEvent[], game: Game): void {
    for (const ev of events) {
      switch (ev.t) {
        case 'shot': this.spawnShot(ev); break;
        case 'pulse': this.spawnPulse(ev); break;
        case 'hit': this.spawnHit(ev); break;
        case 'explode': this.kick(0.4); this.spawnExplode(ev); break;
        case 'kill': this.spawnKill(ev); this.spawnGoo(ev.at, ev.kind === 'brute' ? 1.6 : 1); break;
        case 'leak': this.kick(0.6); this.spawnLeak(ev, game); break;
        case 'build': this.spawnDust(ev.at, 1); break;
        case 'sell': this.spawnDust(ev.at, 0.8); break;
        case 'wall': this.spawnDust(ev.at, 0.6); break;
        case 'napalm': this.spawnNapalm(ev); break;
      }
      if (ev.t === 'hit' && this.damageNumbers) this.spawnDamageNumber(ev);
    }
  }

  update(frameDt: number): void {
    this.camera.position.x -= this.shakeOffset.x;
    this.camera.position.y -= this.shakeOffset.y;
    this.camera.position.z -= this.shakeOffset.z;
    this.camera.rotation.x -= this.shakeOffset.rx;
    this.camera.rotation.y -= this.shakeOffset.ry;
    this.camera.rotation.z -= this.shakeOffset.rz;

    this.shake = Math.max(0, this.shake - frameDt * 6);

    let off = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 };
    if (this.shake > 0) {
      const m = this.shake;
      off = {
        x: (Math.random() * 2 - 1) * m * 0.08,
        y: (Math.random() * 2 - 1) * m * 0.05,
        z: (Math.random() * 2 - 1) * m * 0.08,
        rx: (Math.random() * 2 - 1) * m * 0.004,
        ry: (Math.random() * 2 - 1) * m * 0.004,
        rz: (Math.random() * 2 - 1) * m * 0.004,
      };
    }
    this.shakeOffset = off;
    this.camera.position.x += off.x;
    this.camera.position.y += off.y;
    this.camera.position.z += off.z;
    this.camera.rotation.x += off.rx;
    this.camera.rotation.y += off.ry;
    this.camera.rotation.z += off.rz;

    for (const e of this.pool) {
      if (!e.active) continue;
      e.age += frameDt;
      const done = e.update(frameDt, e);
      if (done || e.age >= e.life) {
        e.active = false;
        e.group.visible = false;
        clearGroup(e.group, this.sharedGeoms());
        this.scene.remove(e.group);
        this.free.push(e);
      }
    }
  }

  setDamageNumbers(on: boolean): void { this.damageNumbers = on; }

  /** juice-v1: shake only when the player allows it (settings: shake on, reduce motion off). */
  private kick(n: number): void { if (shakeOn()) this.shake = Math.min(MAX_SHAKE, this.shake + n); }

  /** juice-v1: a grey dust ring where a tower or wall lands or leaves. */
  private spawnDust(at: { x: number; y: number }, size: number): void {
    const e = this.alloc(0.45, (_dt, eff) => {
      const k = eff.age / eff.life, r = eff.group.children[0] as THREE.Mesh;
      r.scale.setScalar(size * (1 + k * 5));
      (r.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - k) * (1 - k);
      return false;
    });
    if (!e) return;
    const ring = new THREE.Mesh(this.getPulseRingGeom(), new THREE.MeshBasicMaterial({ color: 0xb8bcc4, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(at.x, 0.05, at.y);
    e.group.add(ring);
  }

  /** fusion-v2: Napalm Battery ground fire: a flickering orange patch for the hazard's lifetime, fading in its last third. */
  private spawnNapalm(ev: { at: { x: number; y: number }; radius: number; duration: number }): void {
    const e = this.alloc(ev.duration, (_dt, eff) => {
      const k = eff.age / eff.life, s = eff.group.children[0] as THREE.Mesh;
      (s.material as THREE.MeshBasicMaterial).opacity = (0.45 + 0.15 * Math.sin(eff.age * 18)) * Math.min(1, 3 * (1 - k));
      return false;
    });
    if (!e) return;
    const patch = new THREE.Mesh(this.getKillCoinGeom(), new THREE.MeshBasicMaterial({ color: 0xff5a1f, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
    patch.scale.set(ev.radius * 10, 0.3, ev.radius * 10);   // coin geometry has radius 0.1
    patch.position.set(ev.at.x, 0.04, ev.at.y);
    e.group.add(patch);
  }

  /** juice-v1: a dead Hive body leaves acid goo on the deck: a splat that spreads, then fades over 1.8 s (every effect is gone inside 2 s). */
  private spawnGoo(at: { x: number; y: number }, size: number): void {
    if (this.pool.length - this.free.length >= MAX_EFFECTS * 0.75) return;   // goo is decoration: never starve shots
    const e = this.alloc(1.8, (_dt, eff) => {
      const k = eff.age / eff.life, s = eff.group.children[0] as THREE.Mesh, r = size * 3 * Math.min(1, 0.4 + eff.age * 6);
      s.scale.set(r, 0.3, r);
      (s.material as THREE.MeshBasicMaterial).opacity = 0.5 * (1 - k);
      return false;
    });
    if (!e) return;
    const splat = new THREE.Mesh(this.getKillCoinGeom(), new THREE.MeshBasicMaterial({ color: 0x39ff9f, transparent: true, opacity: 0.5, depthWrite: false }));
    splat.position.set(at.x, 0.03, at.y);
    e.group.add(splat);
  }

  dispose(): void {
    this.camera.position.x -= this.shakeOffset.x;
    this.camera.position.y -= this.shakeOffset.y;
    this.camera.position.z -= this.shakeOffset.z;
    this.camera.rotation.x -= this.shakeOffset.rx;
    this.camera.rotation.y -= this.shakeOffset.ry;
    this.camera.rotation.z -= this.shakeOffset.rz;
    this.shakeOffset = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 };
    this.shake = 0;
    for (const e of this.pool) {
      this.scene.remove(e.group);
      clearGroup(e.group);
    }
    this.pool.length = 0;
    this.free.length = 0;
    for (const g of [this.sparkSmallGeom, this.sparkLargeGeom, this.pulseRingGeom, this.explodeSphereGeom, this.explodeRingGeom, this.killBurstGeom, this.killCoinGeom, this.leakFlashGeom, this.leakRingGeom, this.leakStreakGeom]) {
      if (g) g.dispose();
    }
    this.sparkSmallGeom = undefined;
    this.sparkLargeGeom = undefined;
    this.pulseRingGeom = undefined;
    this.explodeSphereGeom = undefined;
    this.explodeRingGeom = undefined;
    this.killBurstGeom = undefined;
    this.killCoinGeom = undefined;
    this.leakFlashGeom = undefined;
    this.leakRingGeom = undefined;
    this.leakStreakGeom = undefined;
  }

  private alloc(life: number, update: (dt: number, e: Pooled) => boolean): Pooled | null {
    if (this.free.length > 0) {
      const e = this.free.pop()!;
      clearGroup(e.group, this.sharedGeoms());
      e.active = true; e.age = 0; e.life = life; e.update = update;
      e.chainPoints = undefined;
      e.chainJitter = undefined;
      e.group.visible = true;
      this.scene.add(e.group);
      return e;
    }
    if (this.pool.length >= MAX_EFFECTS) return null;
    const g = new THREE.Group();
    const e: Pooled = { active: true, age: 0, life, group: g, update };
    this.pool.push(e);
    this.scene.add(g);
    return e;
  }

  private jaggedPoints(points: THREE.Vector3[]): THREE.Vector3[] {
    const out: THREE.Vector3[] = [];
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len;
      const nz = dx / len;
      out.push(a.clone());
      const steps = 3 + (i % 3);
      for (let s = 1; s <= steps; s++) {
        const t = s / (steps + 1);
        const baseX = a.x + dx * t;
        const baseZ = a.z + dz * t;
        const seed = (i * 137 + s * 31 + Math.round(len * 100)) & 0xffff;
        const rnd = (seed / 0xffff) * 2 - 1;
        const mag = 0.12 * len * rnd;
        out.push(new THREE.Vector3(baseX + nx * mag, a.y, baseZ + nz * mag));
      }
    }
    if (points.length > 0) out.push(points[points.length - 1].clone());
    return out;
  }

  private spawnShot(ev: any): void {
    const points = ev.to as {x:number;y:number}[];
    const from = ev.from;
    const color = ELEMENT_COLOR[ev.element] ?? 0xffffff;
    const basePts = [new THREE.Vector3(from.x, 0.1, from.y), ...points.map((p:any)=>new THREE.Vector3(p.x,0.1,p.y))];
    const jagged = this.jaggedPoints(basePts);

    const e = this.alloc(0.15, (dt, eff) => {
      const k = eff.age / eff.life;
      const flicker = 0.5 + 0.5 * Math.sin(eff.age * 60);
      const glow = eff.group.children[0] as THREE.Line;
      const core = eff.group.children[1] as THREE.Line;
      if (glow) (glow.material as THREE.LineBasicMaterial).opacity = Math.max(0, 0.4 * (1 - k) * flicker);
      if (core) (core.material as THREE.LineBasicMaterial).opacity = Math.max(0, (1 - k) * (0.6 + 0.4 * flicker));
      return false;
    });
    if (!e) return;
    const glowGeo = new THREE.BufferGeometry().setFromPoints(jagged);
    const glowMat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.4, linewidth: 2 } as any);
    const glow = new THREE.Line(glowGeo, glowMat);
    const coreGeo = new THREE.BufferGeometry().setFromPoints(jagged);
    const coreMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1 });
    const core = new THREE.Line(coreGeo, coreMat);
    clearGroup(e.group, this.sharedGeoms());
    e.group.add(glow);
    e.group.add(core);
    e.chainPoints = jagged;
  }

  private spawnPulse(ev: any): void {
    const e = this.alloc(0.4, (dt, eff) => {
      const r = eff.group.children[0] as THREE.Mesh;
      if (!r) return false;
      const s = 1 + (eff.age / eff.life) * (ev.radius * 2);
      r.scale.set(s, s, 1);
      (r.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.8 * (1 - eff.age / eff.life));
      return false;
    });
    if (!e) return;
    const color = ELEMENT_COLOR[ev.element] ?? 0x66ffff;
    const ring = new THREE.Mesh(
      this.getPulseRingGeom(),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(ev.at.x, 0.1, ev.at.y);
    clearGroup(e.group, this.sharedGeoms());
    e.group.add(ring);
  }

  private spawnHit(ev: any): void {
    const count = ev.crit ? 12 : 6;
    const sparkGeom = ev.crit ? this.getSparkLargeGeom() : this.getSparkSmallGeom();
    const e = this.alloc(0.25, (dt, eff) => {
      eff.group.children.forEach((c, i) => {
        const m = c as THREE.Mesh;
        const ang = (i / count) * Math.PI * 2;
        const r = eff.age * 3;
        m.position.x = ev.at.x + Math.cos(ang) * r;
        m.position.z = ev.at.y + Math.sin(ang) * r;
        m.position.y = 0.2 + eff.age * 1.5;
        (m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - eff.age / eff.life);
      });
      return false;
    });
    if (!e) return;
    const color = ELEMENT_COLOR[ev.element] ?? 0xffffff;
    const meshes: THREE.Mesh[] = [];
    for (let i = 0; i < count; i++) {
      const sp = new THREE.Mesh(sparkGeom, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 }));
      sp.position.set(ev.at.x, 0.2, ev.at.y);
      meshes.push(sp);
    }
    clearGroup(e.group, this.sharedGeoms());
    for (const m of meshes) e.group.add(m);
  }

  private spawnExplode(ev: any): void {
    const e = this.alloc(0.35, (dt, eff) => {
      const s = eff.group.children[0] as THREE.Mesh;
      const r = eff.group.children[1] as THREE.Mesh;
      if (!s || !r) return false;
      const k = eff.age / eff.life, rad = ev.radius > 0 ? ev.radius : 1.5;
      const sc = 1 + k * (rad * 0.5 / 0.2 - 1);
      s.scale.set(sc, sc, sc);
      (s.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 * (1 - eff.age / eff.life));
      const rs = 1 + k * (rad / 0.3 - 1);
      r.scale.set(rs, rs, 1);
      (r.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 * (1 - eff.age / eff.life));
      return false;
    });
    if (!e) return;
    const color = 0xff8833;
    const sphere = new THREE.Mesh(this.getExplodeSphereGeom(), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 }));
    sphere.position.set(ev.at.x, 0.3, ev.at.y);
    const ring = new THREE.Mesh(this.getExplodeRingGeom(), new THREE.MeshBasicMaterial({ color: 0xffaa44, transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(ev.at.x, 0.1, ev.at.y);
    clearGroup(e.group, this.sharedGeoms());
    e.group.add(sphere);
    e.group.add(ring);
  }

  private spawnKill(ev: any): void {
    const e = this.alloc(0.5, (dt, eff) => {
      const b = eff.group.children[0] as THREE.Mesh;
      const c = eff.group.children[1] as THREE.Mesh;
      if (!b || !c) return false;
      const bs = 1 + eff.age * 4;
      b.scale.set(bs, bs, bs);
      (b.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 * (1 - eff.age / eff.life));
      c.position.y = 0.2 + eff.age * 2;
      c.rotation.y += dt * 8;
      (c.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - eff.age / eff.life);
      return false;
    });
    if (!e) return;
    const burst = new THREE.Mesh(this.getKillBurstGeom(), new THREE.MeshBasicMaterial({ color: 0xffdd66, transparent: true, opacity: 0.9 }));
    burst.position.set(ev.at.x, 0.2, ev.at.y);
    const coin = new THREE.Mesh(this.getKillCoinGeom(), new THREE.MeshBasicMaterial({ color: 0xffd700, transparent: true, opacity: 1 }));
    coin.position.set(ev.at.x, 0.2, ev.at.y);
    clearGroup(e.group, this.sharedGeoms());
    e.group.add(burst);
    e.group.add(coin);
  }

  private spawnLeak(ev: any, game: Game): void {
    const e = this.alloc(0.3, (dt, eff) => {
      const k = eff.age / eff.life;
      const opacity = Math.max(0, 0.7 * (1 - k));
      for (const c of eff.group.children) {
        const m = c as THREE.Mesh;
        if (m.material) (m.material as THREE.MeshBasicMaterial).opacity = opacity;
      }
      const flash = eff.group.children[0] as THREE.Mesh;
      if (flash) {
        const sc = 1 + eff.age * 3;
        flash.scale.set(sc, sc, sc);
      }
      const ring = eff.group.children[1] as THREE.Mesh;
      if (ring) {
        const rs = 1 + eff.age * 4;
        ring.scale.set(rs, rs, 1);
      }
      return false;
    });
    if (!e) return;
    const spire = game.state.grid.spire;
    const cx = spire.tx + 0.5, cz = spire.ty + 0.5;
    const flash = new THREE.Mesh(this.getLeakFlashGeom(), new THREE.MeshBasicMaterial({ color: 0xff3333, transparent: true, opacity: 0.7 }));
    flash.position.set(cx, 0.5, cz);
    const ring = new THREE.Mesh(this.getLeakRingGeom(), new THREE.MeshBasicMaterial({ color: 0xff3333, transparent: true, opacity: 0.7, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(cx, 0.1, cz);
    clearGroup(e.group, this.sharedGeoms());
    e.group.add(flash);
    e.group.add(ring);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const streak = new THREE.Mesh(this.getLeakStreakGeom(), new THREE.MeshBasicMaterial({ color: 0xff3333, transparent: true, opacity: 0.7 }));
      streak.position.set(cx + Math.cos(ang) * 0.3, 0.2, cz + Math.sin(ang) * 0.3);
      streak.rotation.y = Math.PI / 2 - ang;
      e.group.add(streak);
    }
  }

  private spawnDamageNumber(ev: any): void {
    const e = this.alloc(0.6, (dt, eff) => {
      const s = eff.group.children[0] as THREE.Sprite;
      if (!s) return false;
      s.position.y = 0.6 + eff.age * 1.2;
      (s.material as THREE.SpriteMaterial).opacity = Math.max(0, 1 - eff.age / eff.life);
      return false;
    });
    if (!e) return;
    const mult = ev.mult as number;
    const crit = !!ev.crit;
    const amount = Number(ev.amount ?? 0);

    let color: number;
    let cssColor: string;
    let fontSize: number;
    let baseScaleX: number;
    let baseScaleY: number;
    if (crit) {
      color = 0xffd700;
      cssColor = '#ffd700';
      fontSize = 26;
      baseScaleX = 0.8;
      baseScaleY = 0.4;
    } else if (mult >= 1.5) {
      color = 0xffff66;
      cssColor = '#ffff66';
      fontSize = 22;
      baseScaleX = 0.7;
      baseScaleY = 0.35;
    } else if (mult >= 0.75) {
      color = 0xffffff;
      cssColor = '#ffffff';
      fontSize = 20;
      baseScaleX = 0.6;
      baseScaleY = 0.3;
    } else {
      color = 0xaaaaaa;
      cssColor = '#aaaaaa';
      fontSize = 18;
      baseScaleX = 0.5;
      baseScaleY = 0.25;
    }

    const logAdd = Math.log10(Math.max(1, amount)) * 0.05;
    const scaleX = Math.min(MAX_DAMAGE_SCALE, baseScaleX + logAdd);
    const scaleY = Math.min(MAX_DAMAGE_SCALE, baseScaleY + logAdd);

    const seq = ++this.damageNumberSeq;
    const seed = (seq * 7919 + Number(ev.enemyId ?? 0) * 9301 + Math.round((ev.at?.x ?? 0) * 100) * 49297 + Math.round((ev.at?.y ?? 0) * 100) * 233280) >>> 0;
    const offset = ((seed % 1000) / 1000 - 0.5) * 0.6;

    const label = this.formatDamageAmount(amount);

    let tex: THREE.Texture | null = null;
    let sprite: THREE.Sprite;
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = 64; canvas.height = 32;
      const ctx = canvas.getContext('2d')!;
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.lineWidth = 3;
      ctx.font = 'bold ' + fontSize + 'px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeText(label, 32, 16);
      ctx.fillStyle = cssColor;
      ctx.fillText(label, 32, 16);
      tex = new THREE.CanvasTexture(canvas);
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, color });
      sprite = new THREE.Sprite(mat);
    } else {
      const mat = new THREE.SpriteMaterial({ transparent: true, color });
      sprite = new THREE.Sprite(mat);
    }
    sprite.position.set((ev.at?.x ?? 0) + offset, 0.6, (ev.at?.y ?? 0));
    sprite.scale.set(scaleX, scaleY, 1);
    clearGroup(e.group, this.sharedGeoms());
    e.group.add(sprite);
  }
}
