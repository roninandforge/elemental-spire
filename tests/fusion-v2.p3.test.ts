// @vitest-environment jsdom
// fusion-v2 phase 3 acceptance (2026-11-04): class synergy, the boss's slow floor, fusion costs as the gold sink.
import { describe, it, expect } from 'vitest';
import { Rng } from '../src/sim/rng';
import type { TowerType } from '../src/sim/types';
import type { CombatCtx } from '../src/sim/towers';
import { createEnemy } from '../src/sim/enemies';
import { createTower, dealDamage } from '../src/sim/towers';
import { applySlow } from '../src/sim/combat';
import { classOf, classCount, synergyFor, synergyMult } from '../src/sim/synergy';
import { Game } from '../src/sim/game';
import { Hud } from '../src/ui/hud';
import fusionsData from '../src/data/fusions.json';
import towersData from '../src/data/towers.json';

const F = fusionsData as any, T = towersData as any;
const ALL = [...Object.keys(T.towers), ...Object.keys(F.towers)] as TowerType[];

describe('fusion-v2 p3: every tower has a class', () => {
  it('kit towers take their delivery; the rest come from classOf; all five classes are named', () => {
    for (const t of ALL) expect(Object.keys(F.classes), t).toContain(classOf(t));
    for (const t of ALL) if (F.towers[t]?.delivery) expect(classOf(t)).toBe(F.towers[t].delivery);
    expect([classOf('arc_coil'), classOf('frost_spire'), classOf('mortar'), classOf('ballista'), classOf('rail_coil')])
      .toEqual(['chain', 'pulse', 'shell', 'bolt', 'rail']);
    expect(Object.keys(F.classes).sort()).toEqual(['bolt', 'chain', 'pulse', 'rail', 'shell']);
  });
});

describe('fusion-v2 p3: class synergy scales damage', () => {
  it('synergy is 1 / 1 / 1.06 / 1.12 / 1.2 for 0..4 towers and holds above 4', () => {
    expect([0, 1, 2, 3, 4, 9].map(synergyFor)).toEqual([1, 1, 1.06, 1.12, 1.2, 1.2]);
  });

  it('a hit deals raw x synergy for its class count; other classes do not count', () => {
    const g = new Game(4), s = g.state;
    const put = (id: number, type: TowerType, tx: number) => { const t = createTower(id, type, { tx, ty: 1 }); s.towers.push(t); return t; };
    const a = put(1, 'arc_coil', 1);
    put(2, 'ballista', 2); put(3, 'mortar', 3);   // other classes
    const ctx = { state: s, rng: new Rng(1), dt: 1 / 60, emit: () => {}, onKill: () => {} } as unknown as CombatCtx;
    const hit = () => { const e = createEnemy(99, 'brute', 'lightning', 100, s.grid); e.armor = 0; return dealDamage(ctx, a.id, e, 100, 'physical').dealt; };
    const base = hit();
    expect(synergyMult(s, a)).toBe(1);
    put(4, 'cryo_arc', 4);   // a chain dual: Arc class
    expect(classCount(s, 'chain')).toBe(2);
    expect(hit()).toBeCloseTo(base * 1.06, 9);
    put(5, 'storm_pylon', 5); put(6, 'tesla_crown', 6);
    expect(classCount(s, 'chain')).toBe(4);
    expect(hit()).toBeCloseTo(base * 1.2, 9);
  });

  it('the tower panel shows the class, the count, the bonus and the next step', () => {
    const g = new Game(4);
    for (const [id, tx] of [[1, 1], [2, 2]] as const) g.state.towers.push(createTower(id, 'mortar', { tx, ty: 1 }));
    const noop = () => {};
    const root = document.createElement('div'), hud = new Hud(root, g, { onPickTower: noop, onPlace: noop, onSelectTower: noop, onStartWave: noop,
      onUpgrade: noop, onSell: noop, onCyclePriority: noop, onRestart: noop, onPause: noop, onCycleSpeed: noop } as any);
    hud.setSelectedTower(1);
    expect(root.querySelector('.synergy-line')!.textContent).toBe('Artillery class: 2 on the field · +6% damage (1 more: +12%)');
    expect(root.querySelector('#fusion-chart')!.textContent).toContain('+6% / +12% / +20% damage with 2 / 3 / 4+ on the field');
  });
});

describe('fusion-v2 p3: the boss resists slows', () => {
  it('a boss is never slowed below x0.5, even by a freeze; a brute still freezes to x0.05', () => {
    const g = new Game(4);
    const boss = createEnemy(1, 'boss', 'fire', 1, g.state.grid), brute = createEnemy(2, 'brute', 'fire', 1, g.state.grid);
    for (const e of [boss, brute]) applySlow(e, 0.05, 2, 0);
    expect(boss.slowFactor).toBe(0.5);
    expect(brute.slowFactor).toBe(0.05);
    applySlow(boss, 0.3, 2, 1);
    expect(boss.slowFactor).toBe(0.5);
  });
});

import { updateTowers, updateProjectiles } from '../src/sim/towers';
import { tickHazards } from '../src/sim/kit';

/** one tower of `type` at (12,12), `mates` more of its class parked far away, one enemy in range; run `secs` */
function burnRun(type: TowerType, mates: TowerType[], kind: 'brute' | 'boss' = 'brute', secs = 4) {
  const g = new Game(4), s = g.state; s.towers.length = 0; s.enemies.length = 0; s.hazards = [];
  const t = createTower(1, type, { tx: 12, ty: 12 }); t.elements = [...(F.towers[type]?.elements ?? [])]; s.towers.push(t);
  mates.forEach((m, i) => s.towers.push(createTower(10 + i, m, { tx: 0, ty: i })));
  const e = createEnemy(50, kind, 'lightning', 1e6, s.grid);
  e.pos = { x: t.pos.x + (F.towers[type]?.minRange ?? 0) + 1.5, y: t.pos.y }; e.distance = 10; e.armor = 0; s.enemies.push(e);
  const ctx = { state: s, rng: new Rng(3), dt: 1 / 60, emit: () => {}, onKill: () => {} } as unknown as CombatCtx;
  let minSlow = 1;
  for (let i = 0; i < secs * 60; i++) { s.time += 1 / 60; updateTowers(ctx); updateProjectiles(ctx); tickHazards(s); minSlow = Math.min(minSlow, e.slowUntil > s.time ? e.slowFactor : 1); }
  return { e, s, minSlow };
}

describe('fusion-v2 p3 review fixes', () => {
  it('F3-4: a burn and the napalm ground it lays take class synergy (x1.2 with 4 of the class)', () => {
    // a pulse burner needs no aim: its burn lands on the enemy in range
    const solo = burnRun('thermal_shock_field', [], 'brute', 0.5), four = burnRun('thermal_shock_field', ['frost_spire', 'frost_spire', 'frost_spire'], 'brute', 0.5);
    expect(solo.e.burnDps).toBeCloseTo(F.towers.thermal_shock_field.burnDps, 6);
    expect(four.e.burnDps).toBeCloseTo(F.towers.thermal_shock_field.burnDps * 1.2, 6);
    // a napalm shell lays its patch where it lands, hit or miss: the patch carries the synergy
    const lone = burnRun('napalm_battery', [], 'brute', 1.5), arty = burnRun('napalm_battery', ['mortar', 'mortar', 'mortar'], 'brute', 1.5);
    expect(lone.s.hazards![0].dps).toBeCloseTo(F.towers.napalm_battery.groundDps, 6);
    expect(arty.s.hazards![0].dps).toBeCloseTo(F.towers.napalm_battery.groundDps * 1.2, 6);
  });

  it('F3-6: a real freezing tower (Stasis Field) freezes a brute to x0.05 but never takes the boss below x0.5', () => {
    expect(burnRun('stasis_field', [], 'brute').minSlow).toBe(0.05);
    expect(burnRun('stasis_field', [], 'boss').minSlow).toBe(0.5);
  });
});
