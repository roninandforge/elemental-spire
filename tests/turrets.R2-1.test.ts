// @vitest-environment jsdom
// turrets R2-1 level-up flash. Rewritten (F2-2: the first test asserted only c.r > 0).
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { TurretField } from '../src/render/turrets';
import { ELEMENT_COLOR } from '../src/render/scene';
import type { Tower, TowerType, Element } from '../src/sim/types';
import towersData from '../src/data/towers.json';

const TD = towersData as unknown as { towers: Record<string, { element: Element }> };
let nextId = 1;
const tower = (type: TowerType, level = 1): Tower => ({
  id: nextId++, type, element: TD.towers[type].element, tile: { tx: 5, ty: 5 }, pos: { x: 5, y: 5 }, level,
  cooldown: 0, priority: 'first' as any, kills: 0, damageDealt: 0, spent: 0,
});
const none = () => null;
const trimColour = (scene: THREE.Scene) => {
  const c = new THREE.Color();
  (scene.getObjectByName('turret:trim') as THREE.InstancedMesh).getColorAt(0, c);
  return c;
};
// instanceColor is a Float32 buffer: compare per channel, not with Color.equals.
const near = (a: THREE.Color, b: THREE.Color, k = 1) => { for (const ch of ['r', 'g', 'b'] as const) expect(a[ch]).toBeCloseTo(b[ch] * k, 4); };

describe('turrets R2-1 level flash', () => {
  it('an upgrade brightens every trim channel in proportion (no clipping, hue kept), then decays to the base', () => {
    for (const type of Object.keys(TD.towers) as TowerType[]) {
      const scene = new THREE.Scene();
      const f = new TurretField(scene);
      const t = tower(type);
      const base = new THREE.Color(ELEMENT_COLOR[t.element]);
      f.sync([t], none, 0.016);
      near(trimColour(scene), base);
      const up = { ...t, level: 2 };
      f.sync([up], none, 0.016);
      near(trimColour(scene), base, 2);
      for (let i = 0; i < 40; i++) f.sync([up], none, 0.016);
      near(trimColour(scene), base);
    }
  });

  it('no flash without a level change', () => {
    const scene = new THREE.Scene();
    const f = new TurretField(scene);
    const t = tower('arc_coil', 3);
    f.sync([t], none, 0.016);
    f.sync([t], none, 0.016);
    near(trimColour(scene), new THREE.Color(ELEMENT_COLOR[t.element]));
  });
});
