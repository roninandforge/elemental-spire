// @vitest-environment jsdom
// fusion-v3 phase 0 acceptance (2026-11-05): the fusion grade. The lower input level picks it: two Lv3s make the
// standard tower, two Lv4s a Veteran (+25% damage for life), two Lv5s an Elite (+50%). Same type, the label in front.
import { describe, it, expect } from 'vitest';
import { Rng } from '../src/sim/rng';
import type { TowerType, Element } from '../src/sim/types';
import type { CombatCtx } from '../src/sim/towers';
import { createEnemy } from '../src/sim/enemies';
import { createTower, dealDamage, updateTowers } from '../src/sim/towers';
import { gradeFor, gradedName, gradeMult, powerMult } from '../src/sim/synergy';
import { fuseHint } from '../src/sim/towerinfo';
import { Game } from '../src/sim/game';
import { Hud } from '../src/ui/hud';
import fusionsData from '../src/data/fusions.json';

const F = fusionsData as any;
const noop = () => {};
const acts = { onPickTower: noop, onPlace: noop, onSelectTower: noop, onStartWave: noop, onUpgrade: noop,
  onSell: noop, onCyclePriority: noop, onRestart: noop, onPause: noop, onCycleSpeed: noop } as any;

/** two adjacent towers at levels la, lb with plenty of gold and cores */
function pair(a: TowerType, b: TowerType, la: number, lb: number) {
  const g = new Game(5);
  const ta = createTower(9301, a, { tx: 3, ty: 3 }), tb = createTower(9302, b, { tx: 4, ty: 3 });
  for (const t of [ta, tb]) if (F.towers[t.type]) t.elements = [...F.towers[t.type].elements];
  [ta.level, tb.level] = [la, lb];
  g.state.towers.push(ta, tb); g.state.gold = 5000; g.state.cores = 4;
  return { g, ta, tb };
}

describe('fusion-v3 p0: the grade rule', () => {
  it('the lower level decides: 3 -> standard, 4 -> Veteran, 5 -> Elite', () => {
    expect([gradeFor(3, 3), gradeFor(4, 4), gradeFor(5, 5), gradeFor(3, 5), gradeFor(5, 4)]).toEqual([0, 1, 2, 0, 1]);
    expect([0, 1, 2].map((g) => gradedName('Cryo Arc', g))).toEqual(['Cryo Arc', 'Veteran Cryo Arc', 'Elite Cryo Arc']);
    expect([0, 1, 2].map(gradeMult)).toEqual([1, 1.25, 1.5]);
  });

  it('every fusion step carries it: tier 2, tier 3 and the Apex', () => {
    for (const [a, b, tier] of [['arc_coil', 'frost_spire', undefined], ['cryo_arc', 'mortar', 3], ['tempest_array', 'cryo_railgun', 4]] as const) {
      for (const [lv, grade] of [[3, undefined], [4, 1], [5, 2]] as const) {
        const { g } = pair(a, b, lv, 5);
        const c = g.canFuse(9301, 9302);
        expect(c.ok, `${a}+${b} Lv${lv}`).toBe(true);
        expect(c.tier).toBe(tier);
        expect(c.grade).toBe(grade);
        const out = g.fuseTowers(9301, 9302)!;
        expect([out.level, out.grade]).toEqual([1, grade]);
        expect(out.type).toBe(c.result);   // the same tower type: only the grade differs
      }
    }
  });

  it('a regrade replaces the old one: a Veteran tier-2 fused at Lv3 makes a standard tier-3', () => {
    const { g, ta } = pair('cryo_arc', 'mortar', 3, 3);
    ta.grade = 1;
    expect(g.fuseTowers(9301, 9302)!.grade).toBeUndefined();
  });
});

describe('fusion-v3 p0: the grade multiplies damage for life', () => {
  it('a Veteran hits for x1.25 and an Elite for x1.5, on top of class synergy', () => {
    const g = new Game(4), s = g.state;
    const t = createTower(1, 'cryo_arc', { tx: 1, ty: 1 }); s.towers.push(t);
    const ctx = { state: s, rng: new Rng(1), dt: 1 / 60, emit: noop, onKill: noop } as unknown as CombatCtx;
    const hit = () => { const e = createEnemy(99, 'brute', 'lightning', 100, s.grid); e.armor = 0; return dealDamage(ctx, t.id, e, 100, 'physical').dealt; };
    const base = hit();
    t.grade = 1; expect(hit()).toBeCloseTo(base * 1.25, 9);
    t.grade = 2; expect(hit()).toBeCloseTo(base * 1.5, 9);
    s.towers.push(createTower(2, 'arc_coil', { tx: 2, ty: 1 }));   // a second Arc: +6% synergy stacks
    expect(powerMult(s, t)).toBeCloseTo(1.5 * 1.06, 9);
    expect(hit()).toBeCloseTo(base * 1.5 * 1.06, 9);
  });

  it('a graded fusion is stronger than a standard one in a real fight (same type, same seed)', () => {
    const dmg = (grade?: number) => {
      const g = new Game(4), s = g.state; s.towers.length = 0; s.enemies.length = 0;
      const t = createTower(1, 'cryo_arc', { tx: 12, ty: 12 }); t.elements = [...F.towers.cryo_arc.elements] as Element[];
      if (grade) t.grade = grade;
      s.towers.push(t);
      const e = createEnemy(50, 'brute', 'fire', 1e6, s.grid); e.pos = { x: t.pos.x + 1.5, y: t.pos.y }; e.distance = 10; s.enemies.push(e);
      const ctx = { state: s, rng: new Rng(3), dt: 1 / 60, emit: noop, onKill: noop } as unknown as CombatCtx;
      for (let i = 0; i < 300; i++) { s.time += 1 / 60; updateTowers(ctx); }
      return t.damageDealt;
    };
    const [std, vet, eli] = [dmg(), dmg(1), dmg(2)];
    expect(std).toBeGreaterThan(0);
    // over a fight the ratio lands at or a little above the grade (damage-scaled side effects compound); the exact
    // x1.25 / x1.5 is per hit, above
    expect(vet / std).toBeGreaterThan(1.24);
    expect(eli / std).toBeGreaterThan(1.49);
    expect(eli).toBeGreaterThan(vet);
  });
});

describe('fusion-v3 p0: the grade in the UI', () => {
  it('the fuse button and hint name the grade; the panel shows it and its bonus; a toast on a graded fuse', () => {
    const { g } = pair('arc_coil', 'frost_spire', 4, 4);
    const root = document.createElement('div'), hud = new Hud(root, g, acts);
    hud.setSelectedTower(9301);
    const btn = root.querySelector<HTMLButtonElement>('button[data-fuse]')!;
    expect(btn.textContent).toContain(`→ Veteran ${F.towers.cryo_arc.name} (`);
    expect(fuseHint(g, 9301, 9302).text).toBe(`Ready: fuse into Veteran ${F.towers.cryo_arc.name} for ${F.fuseCost}g`);
    const out = g.fuseTowers(9301, 9302)!;
    hud.onEvents([{ t: 'fuse', towerId: out.id, removedId: 9302, type: out.type, grade: 1 }]);
    expect(root.textContent).toContain(`Veteran ${F.towers.cryo_arc.name}!`);
    hud.setSelectedTower(out.id);
    expect(root.textContent).toContain(`Veteran ${F.towers.cryo_arc.name} Fused Lv1`);
    expect(root.querySelector('.grade-line')!.textContent).toBe('Veteran fusion: +25% damage for life');
  });

  it('a standard fusion shows no grade; the chart states the rule', () => {
    const { g } = pair('arc_coil', 'frost_spire', 3, 5);
    const root = document.createElement('div'), hud = new Hud(root, g, acts);
    expect(fuseHint(g, 9301, 9302).text).toBe(`Ready: fuse into ${F.towers.cryo_arc.name} for ${F.fuseCost}g`);
    const out = g.fuseTowers(9301, 9302)!;
    hud.setSelectedTower(out.id);
    expect(root.querySelector('.grade-line')).toBeNull();
    expect(root.querySelector('#fusion-chart')!.textContent).toContain('Lv4 for a Veteran (+25%), Lv5 for an Elite (+50%)');
  });
});
