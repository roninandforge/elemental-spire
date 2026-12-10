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

describe('turrets R3-1 ascend (ranks past 5)', () => {
  const AMBER = new THREE.Color(0xffb020), WHITE = new THREE.Color(0xffffff);

  it('rank 5 and below look exactly as before: trim scale 1, chevrons scale 1 and amber, trim the element colour', () => {
    const t = tower('arc_coil', 5);
    const { scene } = field([t]);
    expect(scaleOf(scene, 'trim').x).toBeCloseTo(1, 5);
    for (let i = 0; i < 5; i++) { expect(scaleOf(scene, 'chevron', i).x).toBeCloseTo(1, 5); near(colourOf(scene, 'chevron', i), AMBER); }
    near(colourOf(scene, 'trim'), new THREE.Color(ELEMENT_COLOR[t.element]));
    expect(mesh(scene, 'chevron').material).toBe(MATERIALS.accentGlow);   // white glow, so the instance colour is the hue
  });

  it('rank 7: ring 1.12, chevrons 1.19 and 24% toward white; trim colour unchanged (F3-1)', () => {
    const t = tower('arc_coil', 7);
    const { scene } = field([t]);
    expect(scaleOf(scene, 'trim').x).toBeCloseTo(1.12, 5);
    expect(scaleOf(scene, 'chevron').x).toBeCloseTo(1.19, 5);
    near(colourOf(scene, 'chevron'), AMBER.clone().lerp(WHITE, 0.24));
    near(colourOf(scene, 'trim'), new THREE.Color(ELEMENT_COLOR[t.element]));
  });

  it('rank 12 clamps: ring 1.35, chevrons 1.25 and 84% toward white; rank 14 fully white', () => {
    const { scene } = field([tower('arc_coil', 12)]);
    expect(scaleOf(scene, 'trim').x).toBeCloseTo(1.35, 5);
    expect(scaleOf(scene, 'chevron').x).toBeCloseTo(1.25, 5);
    near(colourOf(scene, 'chevron'), AMBER.clone().lerp(WHITE, 0.84));
    near(colourOf(field([tower('arc_coil', 14)]).scene, 'chevron'), WHITE);
  });

  it('a fused tower widens both trim halves (F3-8)', () => {
    const { scene } = field([tower('cryo_arc', 12)]);
    expect(mesh(scene, 'fusedtrim').count).toBe(2);
    for (const i of [0, 1]) { const s = scaleOf(scene, 'fusedtrim', i); expect(s.x).toBeCloseTo(1.35, 5); expect(s.z).toBeCloseTo(1.35, 5); }
  });
});
