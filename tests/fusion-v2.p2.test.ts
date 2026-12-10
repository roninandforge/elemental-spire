// @vitest-environment jsdom
// fusion-v2 phase 2 acceptance (2026-11-04): the Apex (tier 4) — two tier-3 towers from different tier-2 towers + two Cores.
import { describe, it, expect } from 'vitest';
import { Rng } from '../src/sim/rng';
import type { GameState, TowerType, Element } from '../src/sim/types';
import type { CombatCtx } from '../src/sim/towers';
import { generateGrid } from '../src/sim/grid';
import { createEnemy } from '../src/sim/enemies';
import { createTower, updateTowers, updateProjectiles } from '../src/sim/towers';
import { apexResult, parent3, tierOf, isFused } from '../src/sim/fusion';
import { tickHazards } from '../src/sim/kit';
import { fuseHint, apexList } from '../src/sim/towerinfo';
import { Game } from '../src/sim/game';
import { Hud } from '../src/ui/hud';
import gameData from '../src/data/game.json';
import fusionsData from '../src/data/fusions.json';

const F = fusionsData as any;
const APEX = Object.values(F.apex as Record<string, { area: string; line: string }>).flatMap((f) => [f.area, f.line]) as TowerType[];
const ALL: Element[] = ['lightning', 'ice', 'fire', 'physical'];

/** a Game with tier-3 `a` at (3,3) and `b` at (4,3), both Lv3, plus gold and cores */
function apexGame(a: TowerType = 'tempest_array', b: TowerType = 'cryo_railgun', gold = 2000, cores = 2) {
  const g = new Game(5);
  const ta = createTower(9201, a, { tx: 3, ty: 3 }), tb = createTower(9202, b, { tx: 4, ty: 3 });
  for (const t of [ta, tb]) { t.elements = [...F.towers[t.type].elements]; t.level = F.fuseMinLevel; }
  ta.kills = 7; tb.kills = 3;
  g.state.towers.push(ta, tb); g.state.gold = gold; g.state.cores = cores;
  return { g, ta, tb };
}

describe('fusion-v2 p2: the Apex data', () => {
  it('8 Apex towers, two per element (area, line); tier 4; all four elements with the family element first', () => {
    expect(APEX).toHaveLength(8);
    for (const [el, f] of Object.entries(F.apex) as [Element, { area: string; line: string }][]) for (const id of [f.area, f.line]) {
      expect(F.towers[id].tier).toBe(4);
      expect([...F.towers[id].elements].sort()).toEqual([...ALL].sort());
      expect(F.towers[id].elements[0]).toBe(el);
      expect(tierOf(id as TowerType)).toBe(4);
      expect(isFused(id as TowerType)).toBe(true);
    }
    for (const el of ALL) expect(['rail', 'bolt']).toContain(F.towers[F.apex[el].line].delivery);
    expect([F.apexCost, F.apexCores]).toEqual([700, 2]);   // p3 raised the gold from 500
  });

  it('apexResult: dominant element picks the family, the first tower\'s delivery picks the form; null for a shared tier-2', () => {
    // tempest_array (chain: area) and cryo_railgun (rail: line) tie on two elements: the tie goes to the one named first in a's slots
    const ea = F.towers.tempest_array.elements[0];
    expect(apexResult('tempest_array', 'cryo_railgun')).toBe(F.apex[ea].area);
    const eb = F.towers.cryo_railgun.elements.find((e: Element) => ['lightning', 'ice'].includes(e));
    expect(apexResult('cryo_railgun', 'tempest_array')).toBe(F.apex[eb].line);
    // every pair in the data: the family element is a most-common one, the form follows a's delivery
    for (const a of Object.values(F.recipes3) as TowerType[]) for (const b of Object.values(F.recipes3) as TowerType[]) {
      const r = apexResult(a, b);
      if (parent3(a) === parent3(b)) { expect(r).toBeNull(); continue; }
      expect(APEX).toContain(r);
      const slots = [...F.towers[a].elements, ...F.towers[b].elements], n = (e: Element) => slots.filter((x) => x === e).length;
      const max = Math.max(...ALL.map(n));
      expect(n(F.towers[r!].elements[0])).toBe(max);
      expect(['rail', 'bolt'].includes(F.towers[a].delivery) ? F.apex[F.towers[r!].elements[0]].line : F.apex[F.towers[r!].elements[0]].area).toBe(r);
    }
  });
});

describe('fusion-v2 p2: canFuse and fuseTowers for the Apex', () => {
  it('refuses a shared tier-2, under Lv3, under two Cores, under apexCost, and a second Apex in the run', () => {
    expect(apexGame('tempest_array', 'glacier_lance').g.canFuse(9201, 9202).reason).toBe('shared parent');   // both from cryo_arc
    const low = apexGame(); low.tb.level = F.fuseMinLevel - 1;
    expect(low.g.canFuse(9201, 9202).reason).toBe('level too low');
    expect(apexGame(undefined, undefined, 2000, 1).g.canFuse(9201, 9202).reason).toBe('no core');
    expect(apexGame(undefined, undefined, F.apexCost - 1).g.canFuse(9201, 9202).reason).toBe('not enough gold');
    const done = apexGame(); done.g.state.apexBuilt = true;
    expect(done.g.canFuse(9201, 9202).reason).toBe('apex limit');
    expect(apexGame().g.canFuse(9201, 9202)).toEqual({ ok: true, result: apexResult('tempest_array', 'cryo_railgun'), cost: F.apexCost, tier: 4 });
  });

  it('spends apexCost and two Cores; the first tower survives at Lv1 with all four elements; the run is marked; an Apex is final', () => {
    const { g, ta } = apexGame(undefined, undefined, 2000, 3);
    const events: any[] = []; (g as any).emit = (e: any) => events.push(e);
    const want = apexResult('tempest_array', 'cryo_railgun')!;
    const out = g.fuseTowers(9201, 9202)!;
    expect(out).toBe(ta);
    expect([out.type, out.level, out.kills, out.tile.tx]).toEqual([want, 1, 10, 3]);
    expect(out.elements).toEqual(F.towers[want].elements);
    expect([g.state.gold, g.state.cores, g.state.apexBuilt]).toEqual([2000 - F.apexCost, 1, true]);
    expect(g.state.towers.map((t) => t.id)).toEqual([9201]);
    expect(events.find((e) => e.t === 'fuse')).toMatchObject({ towerId: 9201, removedId: 9202, type: want, tier: 4 });
    const t3 = createTower(9203, 'thermal_rail', { tx: 3, ty: 4 }); t3.level = F.fuseMinLevel; g.state.towers.push(t3);
    expect(g.canFuse(9201, 9203).reason).toBe('fused input');
    g.sellTower(9201);   // selling the Apex does not reopen the run's one Apex
    expect(g.state.towers.some((t) => t.id === 9201)).toBe(false);
    expect(g.state.apexBuilt).toBe(true);
    expect(new Game(1).state.apexBuilt).toBe(false);
  });

  it('every Apex fires and deals damage within 5 s', () => {
    for (const type of APEX) {
      const grid = generateGrid(new Rng(1), { width: gameData.gridWidth, height: gameData.gridHeight, pathLength: gameData.pathLength, rockDensity: 0 });
      const state: GameState = {
        seed: 1, time: 0, phase: 'wave', wave: 1, waveTime: 0, plan: null, spawnCursor: 0,
        gold: 0, spireHp: gameData.spireHp, spireMaxHp: gameData.spireHp, xp: 0,
        grid, enemies: [], towers: [], projectiles: [], hazards: [], nextId: 1000, shop: { offers: [], picks: 0, dry: 0, legends: [], mods: {}, rerolls: 0 },
      };
      const t = createTower(1, type, { tx: 12, ty: 12 }); t.elements = [...F.towers[type].elements]; state.towers.push(t);
      const ctx = { state, rng: new Rng(3), dt: 1 / 60, emit: () => {}, onKill: () => {} } as unknown as CombatCtx;
      const e = createEnemy(50, 'boss', 'fire' as Element, 1e4, grid);
      e.pos = { x: t.pos.x + (F.towers[type].minRange ?? 0) + 1.5, y: t.pos.y }; e.distance = 10; state.enemies.push(e);
      for (let i = 0; i < 300; i++) { state.time += 1 / 60; updateTowers(ctx); updateProjectiles(ctx); tickHazards(state); }
      expect(t.damageDealt, type).toBeGreaterThan(0);
    }
  });
});

describe('fusion-v2 p2: the HUD and chart', () => {
  const noop = () => {};
  const acts = { onPickTower: noop, onPlace: noop, onSelectTower: noop, onStartWave: noop, onUpgrade: noop,
    onSell: noop, onCyclePriority: noop, onRestart: noop, onPause: noop, onCycleSpeed: noop } as any;

  it('a tier-3 tower beside another offers the Apex at apexCost + 2 Cores; with one Core it is disabled and says so', () => {
    for (const [cores, ok] of [[1, false], [2, true]] as const) {
      const { g } = apexGame(undefined, undefined, 2000, cores);
      const root = document.createElement('div'), hud = new Hud(root, g, acts); hud.setSelectedTower(9201);
      const btn = Array.from(root.querySelectorAll<HTMLButtonElement>('button[data-fuse]'));
      expect(btn).toHaveLength(1);
      expect(btn[0].textContent).toContain(`${F.towers[apexResult('tempest_array', 'cryo_railgun')!].name} (${F.apexCost}g + 2 Cores)`);
      expect(btn[0].disabled).toBe(!ok);
      expect(fuseHint(g, 9201, 9202).text).toBe(ok ? `Ready: fuse into ${F.towers[apexResult('tempest_array', 'cryo_railgun')!].name} for ${F.apexCost}g + 2 Cores` : 'Needs 2 Cores (you have 1)');
    }
  });

  it('hints name the shared tier-2 and the one-per-run rule; the Apex fuse raises a banner; an Apex is final', () => {
    const sh = apexGame('tempest_array', 'glacier_lance');
    expect(fuseHint(sh.g, 9201, 9202).text).toBe(`Both come from ${F.towers.cryo_arc.name}: pair tier-3 towers from different tier-2 towers`);
    const lim = apexGame(); lim.g.state.apexBuilt = true;
    expect(fuseHint(lim.g, 9201, 9202).text).toBe('One Apex per run');
    const { g } = apexGame();
    const root = document.createElement('div'), hud = new Hud(root, g, acts);
    const out = g.fuseTowers(9201, 9202)!;
    hud.onEvents([{ t: 'fuse', towerId: out.id, removedId: 9202, type: out.type, tier: 4 }]);
    expect(root.textContent).toContain(`APEX ONLINE — ${F.towers[out.type].name}`);
    hud.setSelectedTower(out.id);
    expect(root.querySelectorAll('button[data-fuse]')).toHaveLength(0);
    expect(root.textContent).toContain('Fused towers cannot fuse again');
  });

  it('the chart lists the 8 Apex towers by element and form', () => {
    const root = document.createElement('div'); new Hud(root, new Game(2), acts);
    const rows = Array.from(root.querySelectorAll<HTMLElement>('#fusion-chart [data-apex]'));
    expect(rows.map((r) => r.dataset.apex)).toEqual(apexList().map((a) => a.id));
    expect(rows).toHaveLength(8);
    expect(rows[0].textContent).toContain(apexList()[0].name);   // fusion-v3 p1: a grid cell (name, role, example pair)
  });
});
