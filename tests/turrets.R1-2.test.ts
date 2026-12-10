// @vitest-environment jsdom
// R1-2: element-coloured trim rings + tinted platform edge strip.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { TurretField } from '../src/render/turrets';
import { MATERIALS, ELEMENT_COLOR } from '../src/render/scene';
import type { Tower, TowerType, Element, Vec2 } from '../src/sim/types';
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
const none = () => null;
const part = (scene: THREE.Scene, name: string) =>
  scene.children.filter((o): o is THREE.InstancedMesh => (o as any).isInstancedMesh && o.name === `turret:${name}`)[0]!;

describe('turrets R1-2', () => {
  it('trim part exists on MATERIALS.accent and is coloured', () => {
    const scene = new THREE.Scene();
    const f = new TurretField(scene);
    f.sync([tower('arc_coil')], none, 0.016);
    const trim = part(scene, 'trim');
    expect(trim.material).toBe(MATERIALS.accent);
    expect(trim.instanceColor).toBeTruthy();
    const c = new THREE.Color(); trim.getColorAt(0, c);
    expect(c.getHex()).toBe(ELEMENT_COLOR.lightning);
  });

  it('platformTrim part exists and carries the element colour', () => {
    const scene = new THREE.Scene();
    const f = new TurretField(scene);
    f.sync([tower('ballista')], none, 0.016);
    const pt = part(scene, 'platformTrim');
    expect(pt.material).toBe(MATERIALS.accent);
    const c = new THREE.Color(); pt.getColorAt(0, c);
    expect(c.getHex()).toBe(ELEMENT_COLOR.physical);
  });

  it('one trim per base tower; fused towers get two fusedtrim half-rings in both element colours', () => {
    const scene = new THREE.Scene();
    const f = new TurretField(scene);
    const ts = [tower('arc_coil'), tower('cryo_arc')];
    f.sync(ts, none, 0.016);
    const trim = part(scene, 'trim');
    expect(trim.count).toBe(1);
    const fusedtrim = part(scene, 'fusedtrim');
    expect(fusedtrim.count).toBe(2);
    const c0 = new THREE.Color(), c1 = new THREE.Color();
    fusedtrim.getColorAt(0, c0); fusedtrim.getColorAt(1, c1);
    const cols = [c0.getHex(), c1.getHex()];
    expect(cols).toContain(ELEMENT_COLOR.lightning);
    expect(cols).toContain(ELEMENT_COLOR.ice);
  });

  it('trim count tracks live towers after removal', () => {
    const scene = new THREE.Scene();
    const f = new TurretField(scene);
    const ts = [tower('mortar'), tower('frost_spire')];
    f.sync(ts, none, 0.016);
    f.sync(ts.slice(0, 1), none, 0.016);
    expect(part(scene, 'trim').count).toBe(1);
  });
});
