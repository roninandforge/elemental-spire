// @vitest-environment jsdom
// 2026-11-01: moon-board acceptance checks that the first tests/moon-board.test.ts left loose
// (its creep test asserts nothing; no material, instancing or render-path checks).
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { makeView } from './render-scene.harness';
import { MATERIALS, groundShade } from '../src/render/scene';

const shared = new Set<THREE.Material>(Object.values(MATERIALS));

function materialsOf(scene: THREE.Scene): Set<THREE.Material> {
  const out = new Set<THREE.Material>();
  scene.traverse((o: any) => {
    if (!o.material) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) out.add(m);
  });
  return out;
}

describe('moon-board', () => {
  it('A1: board meshes use the shared MATERIALS, and a second view adds no material to them', () => {
    const before = Object.keys(MATERIALS).length;
    const { view } = makeView();
    const v: any = view;
    expect(v.tileMesh.material).toBe(MATERIALS.deck);
    expect(v.shadowMesh.material).toBe(MATERIALS.shadow);
    makeView();
    expect(Object.keys(MATERIALS).length).toBe(before);
    // Rendering frames creates no new materials anywhere in the scene.
    const m0 = materialsOf(v.scene).size;
    for (let i = 0; i < 5; i++) view.render(0.05);
    expect(materialsOf(v.scene).size).toBe(m0);
  });

  it('A2: craters, poles, lamps, crates and shadows are InstancedMesh on shared materials; one Points starfield', () => {
    const { view } = makeView();
    const scene = (view as any).scene as THREE.Scene;
    const inst = scene.children.filter((c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh);
    const sharedInst = inst.filter(m => shared.has(m.material as THREE.Material));
    // tiles + craters + poles + lamps + crates + shadows
    expect(sharedInst.length).toBeGreaterThanOrEqual(6);
    expect(inst.some(m => m.count === 12 && m.material === MATERIALS.regolith)).toBe(true);
    expect(inst.some(m => m.count === 10 && m.material === MATERIALS.crate)).toBe(true);
    expect(inst.filter(m => m.count === 8).length).toBeGreaterThanOrEqual(2);
    expect(scene.children.filter(c => c instanceof THREE.Points).length).toBe(1);
  });

  it('A3: path tiles pulse between renders; empty stays deck, rock stays regolith', () => {
    const { view, game } = makeView();
    const mesh = (view as any).tileMesh as THREE.InstancedMesh;
    const g = game.state.grid;
    const pi = g.tiles.findIndex(k => k === 'path');
    const ei = g.tiles.findIndex(k => k === 'empty');
    const ri = g.tiles.findIndex(k => k === 'rock');
    expect(pi).toBeGreaterThanOrEqual(0);
    expect(ei).toBeGreaterThanOrEqual(0);
    const at = (i: number) => { const c = new THREE.Color(); mesh.getColorAt(i, c); return c.getHex(); };
    view.render(0.1);
    const p1 = at(pi);
    view.render(0.9);
    expect(at(pi)).not.toBe(p1);
    const want = (i: number, hex: number) => new THREE.Color(hex).multiplyScalar(groundShade(i % g.width, Math.floor(i / g.width))).getHex();   // look-v1
    expect(at(ei)).toBe(want(ei, 0x5a616c));
    if (ri >= 0) expect(at(ri)).toBe(want(ri, 0x8a8d93));
  });

  it('A4: exactly a directional sun, a hemisphere fill and a directional rim; only the sun casts shadows (look-v1)', () => {
    const { view } = makeView();
    const lights: THREE.Light[] = [];
    (view as any).scene.traverse((o: any) => { if (o.isLight) lights.push(o); });
    expect(lights.length).toBe(3);
    expect(lights.filter(l => l instanceof THREE.DirectionalLight).length).toBe(2);
    expect(lights.filter(l => l instanceof THREE.HemisphereLight).length).toBe(1);
    expect(lights.filter(l => l.castShadow).length).toBe(1);
    expect(lights.find(l => l.castShadow)!.color.getHex()).toBe(0xffe6c8);
  });

  it('A5: the reactor core dims as spire hp falls', () => {
    const { view, game } = makeView();
    const mat = (view as any).spireCrystal.material as THREE.MeshStandardMaterial;
    view.render(0.016);
    const full = mat.emissiveIntensity;
    game.state.spireHp = Math.floor(game.state.spireMaxHp / 4);
    view.render(0.016);
    expect(mat.emissiveIntensity).toBeLessThan(full);
  });

  it('A6: with an injected renderer there is no composer and frames go through renderer.render', () => {
    const { view } = makeView();
    const v: any = view;
    expect(v.composer).toBeUndefined();
    let calls = 0;
    const orig = v.renderer.render;
    v.renderer.render = (...a: unknown[]) => { calls++; return orig?.apply(v.renderer, a); };
    view.render(0.016);
    expect(calls).toBe(1);
  });

  it('contact shadows follow towers: reactor + one disc per tower', () => {
    const { view, game } = makeView();
    const v: any = view;
    view.render(0.016);
    expect(v.shadowMesh.count).toBe(1 + game.state.towers.length);
  });

  it('dispose() leaves the shared MATERIALS usable for the next view', () => {
    const { view } = makeView();
    let disposed = 0;
    const onDispose = () => { disposed++; };
    for (const m of shared) m.addEventListener('dispose', onDispose);
    view.dispose();
    for (const m of shared) m.removeEventListener('dispose', onDispose);
    expect(disposed).toBe(0);
  });

  it('F1-1: dispose() removes the hover listeners from the container', () => {
    const { view, container } = makeView();
    const v: any = view;
    let calls = 0;
    const orig = v.setHovered.bind(v);
    v.setHovered = (id: number | null) => { calls++; return orig(id); };
    container.dispatchEvent(new MouseEvent('mouseleave'));
    expect(calls).toBe(1);                       // listener live before dispose
    view.dispose();
    container.dispatchEvent(new MouseEvent('mouseleave'));
    expect(calls).toBe(1);                       // and gone after
  });
});
