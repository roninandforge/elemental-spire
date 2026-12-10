// @vitest-environment jsdom
// turrets R1-4: priorityPip InstancedMesh on the platform, coloured by t.priority.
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

let nextId = 1;
function tower(type: TowerType, x = 5, y = 5, level = 1, priority: any = 'first'): Tower {
  const fused = FD.towers[type];
  return {
    id: nextId++, type, element: fused ? fused.elements[0] : TD.towers[type].element,
    tile: { tx: x, ty: y }, pos: { x, y }, level, cooldown: 0, priority, kills: 0, damageDealt: 0, spent: 0,
    ...(fused ? { elements: [...fused.elements] } : {}),
  };
}
const towerParts = (scene: THREE.Scene) =>
  scene.children.filter((o): o is THREE.InstancedMesh => (o as any).isInstancedMesh && o.name.startsWith('turret:'));
const part = (scene: THREE.Scene, name: string) => towerParts(scene).find(m => m.name === `turret:${name}`)!;

const PRIORITY_COLOR: Record<string, number> = {
  first: 0xffffff, last: 0xffb020, strongest: 0xff3333, weakest: 0x33ff33, closest: 0x00ffff,
};

describe('turrets.R1-4', () => {
  it('priorityPip mesh exists and uses MATERIALS.accentGlow (true priority hue)', () => {
    const scene = new THREE.Scene();
    const f = new TurretField(scene);
    f.sync([tower('ballista')], () => null, 0.016);
    const pip = part(scene, 'priorityPip');
    expect(pip).toBeDefined();
    expect(pip.material).toBe(MATERIALS.accentGlow);
  });

  it('priorityPip count equals tower count', () => {
    const scene = new THREE.Scene();
    const f = new TurretField(scene);
    const ts = ['arc_coil', 'frost_spire', 'mortar', 'ballista'].map((t, i) => tower(t as TowerType, i + 1, 1));
    f.sync(ts, () => null, 0.016);
    expect(part(scene, 'priorityPip').count).toBe(ts.length);
  });

  it('priorityPip instanceColor matches per-priority hue', () => {
    const scene = new THREE.Scene();
    const f = new TurretField(scene);
    const priorities = ['first', 'last', 'strongest', 'weakest', 'closest'];
    const ts = priorities.map((p, i) => tower('ballista', i + 1, 1, 1, p));
    f.sync(ts, () => null, 0.016);
    const pip = part(scene, 'priorityPip');
    const c = new THREE.Color();
    for (let i = 0; i < priorities.length; i++) {
      pip.getColorAt(i, c);
      expect(c.getHex()).toBe(PRIORITY_COLOR[priorities[i]]);
    }
  });

  it('priorityPip instanceColor updates when priority changes', () => {
    const scene = new THREE.Scene();
    const f = new TurretField(scene);
    const t = tower('ballista', 3, 3, 1, 'first');
    f.sync([t], () => null, 0.016);
    t.priority = 'strongest' as any;
    f.sync([t], () => null, 0.016);
    const pip = part(scene, 'priorityPip');
    const c = new THREE.Color();
    pip.getColorAt(0, c);
    expect(c.getHex()).toBe(PRIORITY_COLOR.strongest);
  });
});
