// @vitest-environment jsdom
// turrets acceptance (turrets spec, 2026-11-01 graphics phase 2).
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { TurretField } from '../src/render/turrets';
import { MATERIALS, ELEMENT_COLOR } from '../src/render/scene';
import type { Tower, TowerType, Element, Vec2 } from '../src/sim/types';
import { makeView } from './render-scene.harness';
import fusionsData from '../src/data/fusions.json';
import towersData from '../src/data/towers.json';

const FD = fusionsData as unknown as { recipes: Record<string, string>; towers: Record<string, { elements: Element[] }> };
const TD = towersData as unknown as { towers: Record<string, { element: Element }> };
const BASES = Object.keys(TD.towers) as TowerType[];
const FUSED = Object.keys(FD.towers) as TowerType[];

let nextId = 1;
function tower(type: TowerType, x = 5, y = 5, level = 1): Tower {
  const fused = FD.towers[type];
  return {
    id: nextId++, type, element: fused ? fused.elements[0] : TD.towers[type].element, tile: { tx: x, ty: y },
    pos: { x, y }, level, cooldown: 0, priority: 'first' as any, kills: 0, damageDealt: 0, spent: 0,
    ...(fused ? { elements: [...fused.elements] } : {}),
  };
}
const towerParts = (scene: THREE.Scene) =>
  scene.children.filter((o): o is THREE.InstancedMesh => (o as any).isInstancedMesh && o.name.startsWith('turret:'));
const part = (scene: THREE.Scene, name: string) => towerParts(scene).find(m => m.name === `turret:${name}`)!;
const total = (scene: THREE.Scene) => towerParts(scene).reduce((s, m) => s + m.count, 0);
const none = () => null;

describe('turrets', () => {
  it('1: every base and fused type builds; fused models are taller than both parents and carry both colours', () => {
    const scene = new THREE.Scene();
    const f = new TurretField(scene);
    const all = [...BASES, ...FUSED].map(t => tower(t));
    f.sync(all, none, 0.016);
    const byType = new Map(all.map(t => [t.type, f.view(t.id)!]));
    for (const t of all) {
      const v = f.view(t.id);
      expect(v, t.type).not.toBeNull();
      expect(v!.height).toBeGreaterThan(0);
    }
    for (const [recipe, fusedType] of Object.entries(FD.recipes)) {
      const [a, b] = recipe.split('+');
      const fv = byType.get(fusedType as TowerType)!;
      expect(fv.height).toBeGreaterThan(byType.get(a as TowerType)!.height);
      expect(fv.height).toBeGreaterThan(byType.get(b as TowerType)!.height);
      for (const el of FD.towers[fusedType].elements) expect(fv.colours).toContain(ELEMENT_COLOR[el]);
    }
  });

  it('2/3: 20 mixed towers add no Mesh, no InstancedMesh and no material; at most 30 part meshes', () => {
    const { view, game } = makeView();
    const v: any = view;
    view.render(0.016);
    const meshesOf = () => { let n = 0, i = 0; v.scene.traverse((o: any) => { if (o.isInstancedMesh) i++; else if (o.isMesh) n++; }); return { n, i }; };
    const matsOf = () => { const s = new Set<THREE.Material>(); v.scene.traverse((o: any) => { if (o.material) [].concat(o.material).forEach((m: any) => s.add(m)); }); return s; };
    const before = meshesOf();
    const mats = matsOf();
    const matKeys = Object.keys(MATERIALS).length;
    const types: TowerType[] = ['arc_coil', 'frost_spire', 'mortar', 'ballista'];
    game.state.gold = 1e6;
    let placed = 0;
    const g = game.state.grid;
    for (let ty = 0; ty < g.height && placed < 20; ty++) for (let tx = 0; tx < g.width && placed < 20; tx++) {
      if (game.placeTower(types[placed % 4], { tx, ty })) placed++;
    }
    expect(placed).toBe(20);
    view.render(0.016);
    const after = meshesOf();
    expect(after.n).toBe(before.n);
    expect(after.i).toBe(before.i);
    expect(towerParts(v.scene).length).toBeLessThanOrEqual(30);
    for (const t of [...game.state.towers]) game.sellTower(t.id);
    view.render(0.016);
    const matsAfter = matsOf();
    for (const m of matsAfter) expect(mats.has(m)).toBe(true);
    expect(Object.keys(MATERIALS).length).toBe(matKeys);
  });

  it('4: yaw converges, turns at most 6 rad/s, and takes the shortest way across ±π', () => {
    const scene = new THREE.Scene();
    const f = new TurretField(scene);
    const t = tower('ballista', 5, 5);
    let target: Vec2 = { x: 8, y: 9 };
    f.sync([t], () => target, 0.1);
    expect(Math.abs(f.view(t.id)!.yaw)).toBeLessThanOrEqual(0.6 + 1e-6);
    for (let i = 0; i < 20; i++) f.sync([t], () => target, 0.1);
    expect(Math.abs(f.view(t.id)!.yaw - Math.atan2(3, 4))).toBeLessThan(0.05);
    // aim to yaw ~ +3.0, then to ~ -3.0: the shortest way crosses π (yaw grows past π), not back through 0
    target = { x: 5 + Math.sin(3.0), y: 5 + Math.cos(3.0) };
    for (let i = 0; i < 30; i++) f.sync([t], () => target, 0.1);
    expect(f.view(t.id)!.yaw).toBeCloseTo(3.0, 2);
    target = { x: 5 + Math.sin(-3.0), y: 5 + Math.cos(-3.0) };
    f.sync([t], () => target, 0.01);  // one small step: 0.06 rad toward +π
    const y1 = f.view(t.id)!.yaw;
    expect(y1).toBeGreaterThan(3.0);
    expect(y1 - 3.0).toBeLessThanOrEqual(0.06 + 1e-6);
  });

  it('5: with no target the yaw stays where it is', () => {
    const scene = new THREE.Scene();
    const f = new TurretField(scene);
    const t = tower('mortar');
    for (let i = 0; i < 5; i++) f.sync([t], none, 0.1);
    expect(f.view(t.id)!.yaw).toBe(0);
    f.sync([t], () => ({ x: 6, y: 5 }), 1);
    const y = f.view(t.id)!.yaw;
    f.sync([t], none, 1);
    expect(f.view(t.id)!.yaw).toBe(y);
  });

  it('6: a shot event kicks the barrel; recoil is 0 after 0.15 s; the barrel moves while recoiling', () => {
    const { view, game } = makeView();
    game.state.gold = 1e6;
    const g = game.state.grid;
    let t: Tower | null = null;
    for (let i = 0; i < g.width * g.height && !t; i++) t = game.placeTower('ballista', { tx: i % g.width, ty: Math.floor(i / g.width) });
    expect(t).not.toBeNull();
    view.render(0.016);
    const barrel = part((view as any).scene, 'driverBarrel');
    const rest = new THREE.Matrix4(); barrel.getMatrixAt(0, rest);
    view.onEvents([{ t: 'shot', towerId: t!.id, element: 'physical', from: t!.pos, to: [t!.pos] }]);
    expect(view.towerView(t!.id)!.recoil).toBe(1);
    view.render(0.05);
    const kicked = new THREE.Matrix4(); barrel.getMatrixAt(0, kicked);
    expect(kicked.equals(rest)).toBe(false);
    for (let i = 0; i < 4; i++) view.render(0.05);
    expect(view.towerView(t!.id)!.recoil).toBe(0);
    const back = new THREE.Matrix4(); barrel.getMatrixAt(0, back);
    expect(back.equals(rest)).toBe(true);
    view.onEvents([{ t: 'shot', towerId: 99999, element: 'physical', from: t!.pos, to: [] }]); // unknown id: ignored
  });

  it('7: removed towers free their instances; capacity 2 grows to show 5 towers', () => {
    const scene = new THREE.Scene();
    const f = new TurretField(scene, 2);
    const ts = [1, 2, 3, 4, 5].map(i => tower('frost_spire', i, 1));
    f.sync(ts.slice(0, 1), none, 0.016);
    const one = total(scene);
    f.sync(ts, none, 0.016);
    expect(part(scene, 'pylon').count).toBe(5);
    expect(part(scene, 'cryoBarrel').count).toBe(5);
    for (const t of ts) expect(f.view(t.id)).not.toBeNull();
    expect(scene.children.filter(o => o.name === 'turret:pylon').length).toBe(1);
    f.sync(ts.slice(0, 1), none, 0.016);
    expect(total(scene)).toBe(one);
    expect(f.view(ts[4].id)).toBeNull();
    // a fused tower replacing two parents: counts follow the live list
    const fused = tower('cryo_arc', 1, 1);
    f.sync([fused], none, 0.016);
    expect(part(scene, 'pylon').count).toBe(0);
    expect(part(scene, 'fusedbase').count).toBe(1);
    expect(part(scene, 'cryoBarrel').count).toBe(1);
    expect(part(scene, 'arcBarrel').count).toBe(1);
  });

  it('8: chevrons equal the sum of levels; an upgrade adds one', () => {
    const { view, game } = makeView();
    game.state.gold = 1e6;
    const g = game.state.grid;
    const placed: Tower[] = [];
    for (let i = 0; i < g.width * g.height && placed.length < 3; i++) {
      const t = game.placeTower('arc_coil', { tx: i % g.width, ty: Math.floor(i / g.width) });
      if (t) placed.push(t);
    }
    game.upgradeTower(placed[0].id);
    view.render(0.016);
    const chev = part((view as any).scene, 'chevron');
    const sum = () => game.state.towers.reduce((s, t) => s + t.level, 0);
    expect(chev.count).toBe(sum());
    expect(game.upgradeTower(placed[1].id)).toBe(true);
    view.render(0.016);
    expect(chev.count).toBe(sum());
    expect(sum()).toBe(5);
  });

  it('9: dispose() leaves the shared MATERIALS usable', () => {
    const scene = new THREE.Scene();
    const f = new TurretField(scene);
    f.sync([tower('mortar'), tower('plasma_mortar')], none, 0.016);
    f.dispose();
    expect(towerParts(scene).length).toBe(0);
    const g = new TurretField(scene);
    g.sync([tower('arc_coil')], none, 0.016);
    expect(part(scene, 'ring').material).toBe(MATERIALS.hazard);
    expect(part(scene, 'arcHead').material).toBe(MATERIALS.hull);
    expect(part(scene, 'cryoAccent').material).toBe(MATERIALS.accent);
  });

  it('F0-1/F0-2: capacity growth keeps every barrel on its own tower', () => {
    const scene = new THREE.Scene();
    const f = new TurretField(scene, 2);
    const ts = [1, 4, 7].map(x => tower('ballista', x, 2));
    f.sync(ts, none, 0.016);
    const barrel = part(scene, 'driverBarrel');
    const m = new THREE.Matrix4(), p = new THREE.Vector3();
    ts.forEach((t, i) => { barrel.getMatrixAt(i, m); p.setFromMatrixPosition(m); expect(p.x).toBeCloseTo(t.pos.x, 5); });
  });

  it('F0-3: a shot before the first sync still kicks the barrel', () => {
    const scene = new THREE.Scene();
    const f = new TurretField(scene);
    const t = tower('mortar');
    f.kick(t.id);
    f.sync([t], none, 0.016);
    expect(f.view(t.id)!.recoil).toBeGreaterThan(0.8);
    f.kick(424242); f.sync([t], none, 0.016);             // a kick for a tower that never appears is dropped
    expect(f.view(424242)).toBeNull();
  });
});
