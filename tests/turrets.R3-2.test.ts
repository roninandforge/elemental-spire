// @vitest-environment jsdom
// turrets round 3 (R3-1 ascend, R3-2 firing flash, R3-3 aim dot). Rewritten after the p3 review
// (F3-4/5/6/8: the first tests read private state or a channel that was 1 either way).
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { TurretField } from '../src/render/turrets';
import { ELEMENT_COLOR, MATERIALS } from '../src/render/scene';
import type { Tower, TowerType, Element } from '../src/sim/types';
import towersData from '../src/data/towers.json';
import fusionsData from '../src/data/fusions.json';

const TD = towersData as unknown as { towers: Record<string, { element: Element }> };
const FD = fusionsData as unknown as { towers: Record<string, { elements: Element[] }> };
let nextId = 1;
const tower = (type: TowerType, level = 1): Tower => {
  const fused = FD.towers[type];
  return {
    id: nextId++, type, element: fused ? fused.elements[0] : TD.towers[type].element, tile: { tx: 5, ty: 5 },
    pos: { x: 5, y: 5 }, level, cooldown: 0, priority: 'first' as any, kills: 0, damageDealt: 0, spent: 0,
    ...(fused ? { elements: [...fused.elements] } : {}),
  };
};
const none = () => null;
const mesh = (s: THREE.Scene, n: string) => s.getObjectByName(`turret:${n}`) as THREE.InstancedMesh;
const scaleOf = (s: THREE.Scene, n: string, i = 0) => {
  const m = new THREE.Matrix4(), v = new THREE.Vector3();
  mesh(s, n).getMatrixAt(i, m);
  m.decompose(new THREE.Vector3(), new THREE.Quaternion(), v);
  return v;
};
const colourOf = (s: THREE.Scene, n: string, i = 0) => { const c = new THREE.Color(); mesh(s, n).getColorAt(i, c); return c; };
const near = (a: THREE.Color, b: THREE.Color, k = 1) => { for (const ch of ['r', 'g', 'b'] as const) expect(a[ch]).toBeCloseTo(b[ch] * k, 4); };
const field = (ts: Tower[], aim: (t: Tower) => { x: number; y: number } | null = none) => {
  const scene = new THREE.Scene();
  const f = new TurretField(scene);
  f.sync(ts, aim, 0.016);
  return { scene, f };
};

describe('turrets R3-2 firing flash', () => {
  it('a shot brightens the weapon accent (x1.5) and platform trim (x1.3) on the next frame, then both return to base', () => {
    const t = tower('ballista');
    const { scene, f } = field([t]);
    const el = new THREE.Color(ELEMENT_COLOR[t.element]);
    near(colourOf(scene, 'driverAccent'), el);
    near(colourOf(scene, 'platformTrim'), el);
    f.kick(t.id);
    f.sync([t], none, 0);                          // dt 0: flash still 0.25
    near(colourOf(scene, 'driverAccent'), el, 1.5);
    near(colourOf(scene, 'platformTrim'), el, 1.3);
    f.sync([t], none, 0.25);                       // decayed after this frame's emit
    f.sync([t], none, 0.016);
    near(colourOf(scene, 'driverAccent'), el);
    near(colourOf(scene, 'platformTrim'), el);
  });

  it('a shot before the first sync still flashes', () => {
    const scene = new THREE.Scene();
    const f = new TurretField(scene);
    const t = tower('mortar');
    f.kick(t.id);
    f.sync([t], none, 0);
    near(colourOf(scene, 'mortarAccent'), new THREE.Color(ELEMENT_COLOR[t.element]), 1.5);
  });
});
