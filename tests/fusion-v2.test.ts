// @vitest-environment jsdom
// fusion-v2 phase 0 acceptance (2026-11-03): pure fusions, the kit engine, napalm ground, the fusion chart.
// One `describe` per acceptance line in the fusion-v2 spec.
import { describe, it, expect } from 'vitest';
import { Rng } from '../src/sim/rng';
import type { GameState, TowerType, Element } from '../src/sim/types';
import type { CombatCtx } from '../src/sim/towers';
import { generateGrid } from '../src/sim/grid';
import { createEnemy } from '../src/sim/enemies';
import { createTower, updateTowers, updateProjectiles, towerStats } from '../src/sim/towers';
import { damageEnemy } from '../src/sim/combat';
import { fusionResult, isFused } from '../src/sim/fusion';
import { tickHazards } from '../src/sim/kit';
import { fusionGrid } from '../src/sim/towerinfo';
import { Game } from '../src/sim/game';
import { Hud } from '../src/ui/hud';
import gameData from '../src/data/game.json';
import fusionsData from '../src/data/fusions.json';

const F = fusionsData as any;
const BASES = ['arc_coil', 'frost_spire', 'mortar', 'ballista'] as TowerType[];
const PURE: Record<string, [TowerType, Element]> = {
  arc_coil: ['storm_pylon', 'lightning'], frost_spire: ['stasis_field', 'ice'], mortar: ['napalm_battery', 'fire'], ballista: ['tandem_driver', 'physical'],
};

function world(type: TowerType, level = 1) {
  const grid = generateGrid(new Rng(1), { width: gameData.gridWidth, height: gameData.gridHeight, pathLength: gameData.pathLength, rockDensity: 0 });
  const state: GameState = {
    seed: 1, time: 0, phase: 'wave', wave: 1, waveTime: 0, plan: null, spawnCursor: 0,
    gold: 0, spireHp: gameData.spireHp, spireMaxHp: gameData.spireHp, xp: 0,
    grid, enemies: [], towers: [], projectiles: [], hazards: [], nextId: 1000, shop: { offers: [], picks: 0, dry: 0, legends: [], mods: {}, rerolls: 0 },
  };
  const t = createTower(1, type, { tx: 12, ty: 12 });
  t.level = level; t.elements = [...F.towers[type].elements];
  state.towers.push(t);
  const events: any[] = [];
  const ctx = { state, rng: new Rng(3), dt: 1 / 60, emit: (e: any) => events.push(e), onKill: () => {} } as CombatCtx;
  const put = (id: number, x: number, y: number, el: Element = 'fire', hp = 50, distance = 10) => {
    const e = createEnemy(id, 'brute', el, hp, grid); e.pos = { x, y }; e.distance = distance; e.armor = 0; state.enemies.push(e); return e;   // armour off: amounts are raw x mult
  };
  /** run towers + projectiles for `secs`, advancing time like Game.step */
  const run = (secs: number) => { for (let i = 0; i < Math.round(secs * 60); i++) { state.time += 1 / 60; updateTowers(ctx); updateProjectiles(ctx); tickHazards(state); } };
  return { state, t, ctx, events, put, run };
}

describe('fusion-v2 acceptance 1: every base pair has a recipe; the diagonal is pure', () => {
  it('10 tier-2 towers: 6 duals and 4 pure, each pure one has its element twice and a delivery', () => {
    for (const a of BASES) for (const b of BASES) {
      const r = fusionResult(a, b)!;
      expect(r && isFused(r)).toBe(true);
      expect(fusionResult(b, a)).toBe(r);
      if (a === b) { expect(r).toBe(PURE[a][0]); expect(F.towers[r].elements).toEqual([PURE[a][1], PURE[a][1]]); expect(F.towers[r].delivery).toBeTruthy(); }
    }
    expect(Object.values(F.towers).filter((d: any) => d.tier === 2)).toHaveLength(10);
    expect(fusionResult('storm_pylon' as TowerType, 'arc_coil')).toBeNull();   // fused towers still cannot fuse (phase 0)
  });
});

describe('fusion-v2 acceptance 2: two adjacent Lv3+ towers of one type fuse for fuseCost', () => {
  it('Cryo + Cryo becomes a Stasis Field on the first tile, the second consumed', () => {
    const g = new Game(5); g.state.gold = 100000;
    let a: any = null, b: any = null;
    for (let ty = 1; ty < g.state.grid.height - 1 && !a; ty++) for (let tx = 1; tx < g.state.grid.width - 2 && !a; tx++)
      if (g.canPlace('frost_spire', { tx, ty }).ok && g.canPlace('frost_spire', { tx: tx + 1, ty }).ok) { a = g.placeTower('frost_spire', { tx, ty }); b = g.placeTower('frost_spire', { tx: tx + 1, ty }); }
    expect(g.canFuse(a.id, b.id).reason).toBe('level too low');
    for (let i = 1; i < F.fuseMinLevel; i++) { g.upgradeTower(a.id); g.upgradeTower(b.id); }
    const gold = g.state.gold, n = g.state.towers.length;
    const out = g.fuseTowers(a.id, b.id)!;
    expect([out.type, out.level, out.elements, g.state.gold, g.state.towers.length]).toEqual(['stasis_field', 1, ['ice', 'ice'], gold - F.fuseCost, n - 1]);
  });
});

describe('fusion-v2 acceptance 3: Stasis Field slows every enemy in range; every freezeEvery-th pulse freezes', () => {
  it('pulses 1-2 slow to `slow`, pulse 3 sets speed x0.05 for freezeDuration', () => {
    const w = world('stasis_field'), d = F.towers.stasis_field;
    const a = w.put(1, 12.5, 13.5), b = w.put(2, 13.5, 12.5);
    const pulses = () => w.events.filter((e) => e.t === 'pulse').length;
    w.run(0.01); expect(pulses()).toBe(1); expect([a.slowFactor, b.slowFactor]).toEqual([d.slow, d.slow]);
    while (pulses() < d.freezeEvery) w.run(0.05);
    expect([a.slowFactor, b.slowFactor]).toEqual([0.05, 0.05]);
  });
});

describe('fusion-v2 acceptance 4: Storm Pylon chains to `chain` more enemies at chainFalloff per jump', () => {
  it('one volley hits 1 + chain enemies, damage x falloff^k', () => {
    const w = world('storm_pylon'), d = F.towers.storm_pylon;
    for (let i = 0; i < 9; i++) w.put(10 + i, 12.6 + i * 0.5, 12.5, 'fire', 1000, 50 - i);
    w.run(1 / 60);
    const hits = w.events.filter((e) => e.t === 'hit');
    expect(hits).toHaveLength(1 + d.chain);
    hits.forEach((h, k) => expect(h.amount).toBeCloseTo(d.damage * d.chainFalloff ** k * h.mult, 5));
  });
});

describe('fusion-v2 acceptance 5: Napalm Battery shells splash, burn, and leave burning ground', () => {
  it('a napalm patch keeps a groundDps burn on enemies inside it and is gone after groundDuration', () => {
    const w = world('napalm_battery'), d = F.towers.napalm_battery;
    const e = w.put(1, 15.5, 12.5, 'ice', 100000); e.baseSpeed = 0;
    while (!w.events.some((x) => x.t === 'napalm')) w.run(0.05);
    const nap = w.events.find((x) => x.t === 'napalm');
    expect([nap.radius, nap.duration]).toEqual([d.groundRadius, d.groundDuration]);
    expect(w.state.hazards).toHaveLength(1);
    const late = w.put(2, nap.at.x, nap.at.y, 'ice', 100000);   // walks in after the shell landed: only the ground burns it
    w.run(0.1);
    expect(late.burnDps).toBe(d.groundDps); expect(late.burnUntil).toBeGreaterThan(w.state.time);
    w.state.towers.length = 0; w.run(d.groundDuration);
    expect(w.state.hazards).toHaveLength(0);
  });
});

describe('fusion-v2 acceptance 6: Tandem Driver ignores armour', () => {
  it('damageEnemy with pierce skips armour; a Tandem bolt deals raw x mult against a heavily armoured enemy', () => {
    const e = createEnemy(1, 'brute', 'fire', 100, generateGrid(new Rng(1), { width: 12, height: 12, pathLength: 20, rockDensity: 0 }));
    e.armor = 50;
    expect(damageEnemy({ ...e }, 60, 'physical').dealt).toBe(Math.max(1, 60 - 50));
    expect(damageEnemy({ ...e }, 60, 'physical', { pierce: true }).dealt).toBe(60);
    const w = world('tandem_driver'), d = F.towers.tandem_driver;
    const t = w.put(1, 14.5, 12.5, 'lightning', 100000); t.armor = 80; t.baseSpeed = 0;
    w.run(1);
    const hit = w.events.find((x) => x.t === 'hit');
    expect(hit.amount).toBeCloseTo(d.damage * (hit.crit ? d.critMult : 1) * hit.mult, 5);   // armour 80 ignored
  });
});

describe('fusion-v2 acceptance 7: kit towers level like duals and take shop mods', () => {
  it('damage x (1 + perLevel*(L-1)), range + 0.15*(L-1); a +50% damage mod lands in the hit', () => {
    for (const [type] of Object.values(PURE)) {
      const d = F.towers[type], s = towerStats(type, 3) as any;
      expect(s.damage).toBeCloseTo(d.damage * (1 + d.perLevel * 2), 9); expect(s.range).toBeCloseTo(d.range + 0.3, 9);
      expect(s.delivery).toBe(d.delivery);
    }
    const w = world('storm_pylon'); w.state.shop.mods.storm_pylon = { damage: 0.5 };
    w.put(1, 13.0, 12.5, 'fire', 1000); w.run(1 / 60);
    const h = w.events.find((x) => x.t === 'hit'); expect(h.amount).toBeCloseTo(F.towers.storm_pylon.damage * 1.5 * h.mult, 5);
  });
});

describe('fusion-v2 acceptance 8: the fusion chart is closed until opened', () => {
  const noop = () => {};
  it('a Fusions button toggles a 4x4 recipe chart; the diagonal is the pure towers; it starts hidden', () => {
    const root = document.createElement('div');
    const hud = new Hud(root, new Game(2), { onPickTower: noop, onPlace: noop, onSelectTower: noop, onStartWave: noop, onUpgrade: noop,
      onSell: noop, onCyclePriority: noop, onRestart: noop, onPause: noop, onCycleSpeed: noop } as any);
    const chart = root.querySelector('#fusion-chart') as HTMLElement, btn = root.querySelector('#fusion-btn') as HTMLButtonElement;
    expect(chart.style.display).toBe('none');
    btn.click(); expect(chart.style.display).toBe('');
    const cells = Array.from(chart.querySelectorAll<HTMLElement>('[data-tower]'));
    expect(cells).toHaveLength(16);
    const { cells: grid } = fusionGrid();
    BASES.forEach((a, i) => BASES.forEach((b, j) => expect(cells[i * 4 + j].dataset.tower).toBe(fusionResult(a, b))));
    expect(grid.flat().filter((c) => c.pure).map((c) => c.id).sort()).toEqual(Object.values(PURE).map(([t]) => t).sort());
    hud.toggleFusionChart(); expect(chart.style.display).toBe('none');
  });
});
