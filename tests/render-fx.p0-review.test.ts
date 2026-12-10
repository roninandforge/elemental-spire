import { describe, it, expect, beforeAll } from 'vitest';
import * as THREE from 'three';
import { Effects } from '../src/render/effects';

// render-fx p0 review: pins the render-fx spec acceptance 1-5 in the node test env.
// Resource rule: every geometry, material and texture an effect ever put in the scene must be disposed by the time it
// leaves for good, and the live (seen, not disposed) count must stay bounded however long the game runs.

beforeAll(() => {
  // Damage numbers draw on a canvas; node has no DOM, so give it a minimal one.
  const ctx = { fillStyle: '', font: '', textAlign: '', textBaseline: '', fillText() {}, strokeText() {}, clearRect() {}, beginPath() {}, arc() {}, fill() {}, stroke() {}, lineWidth: 1, strokeStyle: "", lineJoin: "", measureText: () => ({ width: 10 }) };
  (globalThis as any).document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
});

const game: any = { state: { grid: { spire: { tx: 5, ty: 5 } } } };
const at = { x: 3.5, y: 4.5 };
const EVENTS: Record<string, any> = {
  shot: { t: 'shot', towerId: 1, element: 'lightning', from: { x: 1.5, y: 1.5 }, to: [at, { x: 4.5, y: 4.5 }] },
  pulse: { t: 'pulse', towerId: 2, element: 'ice', at, radius: 2 },
  hit: { t: 'hit', enemyId: 3, element: 'fire', at, amount: 12, crit: false, mult: 1.5 },
  explode: { t: 'explode', element: 'fire', at, radius: 1.5 },
  kill: { t: 'kill', enemyId: 3, towerId: 1, at, gold: 5, xp: 2 },
  leak: { t: 'leak', enemyId: 4, damage: 1 },
};

class Tracker {
  seen = new Set<any>();
  disposed = new Set<any>();
  private watch(r: any) {
    if (!r || this.seen.has(r)) return;
    this.seen.add(r);
    r.addEventListener?.('dispose', () => this.disposed.add(r));
  }
  scan(scene: THREE.Object3D) {
    scene.traverse((o: any) => {
      if (o.geometry && !o.isSprite) this.watch(o.geometry); // Sprite geometry is three's shared static; never ours to free
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) { this.watch(m); if (m.map) this.watch(m.map); }
    });
  }
  live() { return [...this.seen].filter((r) => !this.disposed.has(r)).length; }
}

function fx() {
  const scene = new THREE.Scene();
  const effects = new Effects(scene, new THREE.PerspectiveCamera());
  return { scene, effects };
}

describe('render-fx (p0 review)', () => {
  it('1. each visual event kind adds something to the scene', () => {
    for (const [kind, ev] of Object.entries(EVENTS)) {
      const { scene, effects } = fx();
      effects.handle([ev], game);
      let meshes = 0;
      scene.traverse((o: any) => { if (o.visible && (o.isMesh || o.isLine || o.isSprite || o.isPoints)) meshes++; });
      expect(meshes, kind).toBeGreaterThan(0);
    }
  });

  it('2. capped: a flood of events never grows the scene past the cap', () => {
    const { scene, effects } = fx();
    for (let i = 0; i < 20; i++) effects.handle(Array.from({ length: 200 }, () => EVENTS.hit), game);
    let objs = 0;
    scene.traverse(() => objs++);
    expect(objs).toBeLessThan(256 * 16);
    expect(scene.children.length).toBeLessThanOrEqual(256);
  });

  it('2+5. no GPU-resource leak over a long game: live resources stay bounded', () => {
    const { scene, effects } = fx();
    const tr = new Tracker();
    let peakAt100 = 0;
    for (let frame = 0; frame < 600; frame++) {
      effects.handle(Object.values(EVENTS), game);
      tr.scan(scene);
      effects.update(1 / 30);
      if (frame === 100) peakAt100 = tr.live();
    }
    // A steady stream must reach a steady state: no growth between frame 100 and frame 600.
    expect(tr.live()).toBeLessThanOrEqual(Math.max(peakAt100, 1) * 1.2);
  });

  it('3. effects fade out (opacity falls, transparent materials) and are gone after their life', () => {
    for (const [kind, ev] of Object.entries(EVENTS)) {
      const { scene, effects } = fx();
      effects.handle([ev], game);
      effects.update(0.06);
      scene.traverse((o: any) => {
        if (!o.visible || !o.material || Array.isArray(o.material)) return;
        expect(o.material.transparent, `${kind} ${o.type} transparent`).toBe(true);
        expect(o.material.opacity, `${kind} ${o.type} fading`).toBeLessThan(1);
      });
      for (let i = 0; i < 40; i++) effects.update(0.05); // 2 s: longer than any effect
      let visible = 0;
      scene.traverse((o: any) => { if (o !== scene && o.visible && (o.isMesh || o.isLine || o.isSprite)) visible++; });
      expect(visible, `${kind} recycled`).toBe(0);
    }
  });

  it('4. damage numbers toggle off', () => {
    const { scene, effects } = fx();
    effects.setDamageNumbers(false);
    effects.handle([EVENTS.hit], game);
    let sprites = 0;
    scene.traverse((o: any) => { if (o.isSprite) sprites++; });
    expect(sprites).toBe(0);
    effects.setDamageNumbers(true);
    effects.handle([EVENTS.hit], game);
    scene.traverse((o: any) => { if (o.isSprite) sprites++; });
    expect(sprites).toBeGreaterThan(0);
  });

  it('5. dispose frees every geometry, material and texture it ever showed, and empties the scene', () => {
    const { scene, effects } = fx();
    const tr = new Tracker();
    for (let frame = 0; frame < 60; frame++) {
      effects.handle(Object.values(EVENTS), game);
      tr.scan(scene);
      effects.update(1 / 20);
    }
    effects.dispose();
    expect(tr.seen.size).toBeGreaterThan(0);
    expect(tr.live()).toBe(0);
    expect(scene.children.length).toBe(0);
  });
});
