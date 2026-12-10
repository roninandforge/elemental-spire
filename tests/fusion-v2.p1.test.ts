// @vitest-environment jsdom
// fusion-v2 phase 1 acceptance (2026-11-04): tier-3 towers (tier-2 + base + a Core) and boss Cores.
import { describe, it, expect } from 'vitest';
import { Rng } from '../src/sim/rng';
import type { GameState, TowerType, Element } from '../src/sim/types';
import type { CombatCtx } from '../src/sim/towers';
import { generateGrid } from '../src/sim/grid';
import { createEnemy } from '../src/sim/enemies';
import { createTower, updateTowers, updateProjectiles } from '../src/sim/towers';
import { fusion3Result, tierOf, isFused } from '../src/sim/fusion';
import { tickHazards } from '../src/sim/kit';
import { generateWave, bossSpawns, bossHpMult, hpMultForWave } from '../src/sim/waves';
import { Game } from '../src/sim/game';
import { Hud } from '../src/ui/hud';
import { fuseHint, tier3List } from '../src/sim/towerinfo';
import gameData from '../src/data/game.json';
import fusionsData from '../src/data/fusions.json';

const F = fusionsData as any;
const T3 = Object.values(F.recipes3) as TowerType[];
const T2 = Object.keys(F.towers).filter((k) => F.towers[k].tier === 2) as TowerType[];

/** a Game holding a tier-2 `cryo_arc` at (3,3) and a base `mortar` at (4,3), both at fuse level, with gold and cores */
function fuseGame(gold = 1000, cores = 1, level = F.fuseMinLevel) {
  const g = new Game(7);
  const a = createTower(9001, 'cryo_arc', { tx: 3, ty: 3 }), b = createTower(9002, 'mortar', { tx: 4, ty: 3 });
  a.elements = [...F.towers.cryo_arc.elements]; a.level = level; b.level = level; a.kills = 5; a.damageDealt = 100;
  g.state.towers.push(a, b); g.state.gold = gold; g.state.cores = cores;
  return { g, a, b };
}

describe('fusion-v2 p1: the tier-3 data', () => {
  it('20 recipes; each tier-2 tower has exactly two; each result is tier 3 and adds an element its parent lacks', () => {
    expect(T3).toHaveLength(20);
    expect(new Set(T3).size).toBe(20);
    for (const t2 of T2) expect(Object.keys(F.recipes3).filter((k) => k.split('+')[0] === t2)).toHaveLength(2);
    const BASE_EL: Record<string, string> = { arc_coil: 'lightning', frost_spire: 'ice', mortar: 'fire', ballista: 'physical' };
    for (const [k, t] of Object.entries(F.recipes3) as [string, TowerType][]) {
      const [t2, b] = k.split('+');
      expect(F.towers[t].elements).toEqual([...F.towers[t2].elements, BASE_EL[b]]);   // a pure parent keeps its double
      expect(F.towers[t2].elements).not.toContain(BASE_EL[b]);
    }
    for (const t of T3) {
      expect(F.towers[t].tier).toBe(3);
      expect(F.towers[t].elements).toHaveLength(3);
      expect(tierOf(t)).toBe(3);
      expect(isFused(t)).toBe(true);
    }
    expect(F.fuseCost3).toBe(350);   // p3 raised it from 250
  });

  it('fusion3Result is order-agnostic and null for base+base, tier-2+tier-2 and tier-3 inputs', () => {
    for (const [k, v] of Object.entries(F.recipes3) as [string, string][]) {
      const [t2, b] = k.split('+') as TowerType[];
      expect(fusion3Result(t2, b)).toBe(v);
      expect(fusion3Result(b, t2)).toBe(v);
    }
    expect(fusion3Result('arc_coil', 'mortar')).toBeNull();
    expect(fusion3Result('cryo_arc', 'plasma_mortar')).toBeNull();
    expect(fusion3Result('tempest_array', 'mortar')).toBeNull();
  });
});

describe('fusion-v2 p1: canFuse and fuseTowers for tier 3', () => {
  it('refuses without a Core, without fuseCost3, below the fuse level, and for tier-3 or tier-2+tier-2 inputs', () => {
    expect(fuseGame(1000, 0).g.canFuse(9001, 9002).reason).toBe('no core');
    expect(fuseGame(F.fuseCost3 - 1, 1).g.canFuse(9001, 9002).reason).toBe('not enough gold');
    expect(fuseGame(1000, 1, F.fuseMinLevel - 1).g.canFuse(9001, 9002).reason).toBe('level too low');
    const t3 = fuseGame(); t3.a.type = 'tempest_array';
    expect(t3.g.canFuse(9001, 9002).reason).toBe('fused input');
    const own = fuseGame(); own.b.type = 'arc_coil';   // review F1-1: a base the tier-2 already holds is no recipe, not final
    expect(own.g.canFuse(9001, 9002).reason).toBe('no recipe');
    expect(fuseHint(own.g, 9001, 9002).text).toBe(`No recipe for ${F.towers.cryo_arc.name} + Arc Coil`);
    const two = fuseGame(); two.b.type = 'plasma_mortar';
    expect(two.g.canFuse(9001, 9002).reason).toBe('fused input');
    expect(fuseGame().g.canFuse(9001, 9002)).toEqual({ ok: true, result: 'tempest_array', cost: F.fuseCost3, tier: 3 });
  });

  it('spends fuseCost3 and one Core; the tier-2 tower survives in place at Lv1 even when the base is named first', () => {
    const { g, a } = fuseGame(1000, 2);
    const events: any[] = []; (g as any).emit = (e: any) => events.push(e);
    const out = g.fuseTowers(9002, 9001)!;
    expect(out.id).toBe(9001);
    expect(out).toBe(a);
    expect(out.tile).toEqual({ tx: 3, ty: 3 });
    expect(out.type).toBe('tempest_array');
    expect(out.level).toBe(1);
    expect(out.elements).toEqual(F.towers.tempest_array.elements);
    expect(out.kills).toBe(5);
    expect(g.state.gold).toBe(1000 - F.fuseCost3);
    expect(g.state.cores).toBe(1);
    expect(g.state.towers.map((t) => t.id)).toEqual([9001]);
    expect(events.find((e) => e.t === 'fuse')).toMatchObject({ towerId: 9001, removedId: 9002, type: 'tempest_array', tier: 3 });
  });

  it('a tier-2 fusion of two bases is unchanged: no tier on the check or the event', () => {
    const g = new Game(7);
    const a = createTower(9101, 'arc_coil', { tx: 3, ty: 3 }), b = createTower(9102, 'frost_spire', { tx: 3, ty: 4 });
    a.level = b.level = F.fuseMinLevel; g.state.towers.push(a, b); g.state.gold = 1000; g.state.cores = 0;
    expect(g.canFuse(9101, 9102)).toEqual({ ok: true, result: 'cryo_arc', cost: F.fuseCost });
    expect(g.fuseTowers(9101, 9102)!.type).toBe('cryo_arc');
    expect(g.state.gold).toBe(1000 - F.fuseCost);
  });
});

describe('fusion-v2 p1: bosses and Cores', () => {
  it('a boss wave gets exactly one boss, last, at boss hp; a regular wave none; generateWave itself is unchanged', () => {
    const plan = generateWave(10, new Rng(1));
    expect(plan.spawns.some((s) => s.kind === 'boss')).toBe(false);
    const boss = bossSpawns(10, plan);
    expect(boss).toHaveLength(1);
    expect(boss[0].kind).toBe('boss');
    expect(boss[0].hpMult).toBeCloseTo(hpMultForWave(10) * bossHpMult(10), 9);
    expect(boss[0].at).toBeGreaterThan(plan.spawns[plan.spawns.length - 1].at);
    expect(bossSpawns(9, generateWave(9, new Rng(1)))).toHaveLength(0);
  });

  it('Game.startWave appends the boss; spawning it emits spawnBoss; killing it adds a Core and emits core', () => {
    const g = new Game(3);
    const events: any[] = []; const emit = (g as any).emit.bind(g); (g as any).emit = (e: any) => { events.push(e); emit(e); };
    g.state.wave = 9;
    expect(g.startWave()).toBe(true);
    const last = g.state.plan!.spawns[g.state.plan!.spawns.length - 1];
    expect(last.kind).toBe('boss');
    g.state.spireHp = 1e9;
    for (let i = 0; i < 60 * 600 && !events.some((e) => e.t === 'spawnBoss'); i++) g.step(1 / 60);
    const sb = events.find((e) => e.t === 'spawnBoss');
    expect(sb).toMatchObject({ wave: 10 });
    const boss = g.state.enemies.find((e) => e.id === sb.enemyId)!;
    expect(boss.kind).toBe('boss');
    expect(g.state.cores).toBe(0);
    (g as any).onKill(boss, -1);
    expect(g.state.cores).toBe(1);
    expect(events.find((e) => e.t === 'core')).toMatchObject({ enemyId: boss.id, cores: 1 });
  });
});

describe('fusion-v2 p1: every tier-3 tower fires', () => {
  it('each of the 20 deals damage to an enemy in range within 5 s', () => {
    for (const type of T3) {
      const grid = generateGrid(new Rng(1), { width: gameData.gridWidth, height: gameData.gridHeight, pathLength: gameData.pathLength, rockDensity: 0 });
      const state: GameState = {
        seed: 1, time: 0, phase: 'wave', wave: 1, waveTime: 0, plan: null, spawnCursor: 0,
        gold: 0, spireHp: gameData.spireHp, spireMaxHp: gameData.spireHp, xp: 0,
        grid, enemies: [], towers: [], projectiles: [], hazards: [], nextId: 1000, shop: { offers: [], picks: 0, dry: 0, legends: [], mods: {}, rerolls: 0 },
      };
      const t = createTower(1, type, { tx: 12, ty: 12 }); t.elements = [...F.towers[type].elements];
      state.towers.push(t);
      const ctx = { state, rng: new Rng(3), dt: 1 / 60, emit: () => {}, onKill: () => {} } as unknown as CombatCtx;
      const minR = F.towers[type].minRange ?? 0;
      const e = createEnemy(50, 'brute', 'fire' as Element, 1e4, grid);
      e.pos = { x: t.pos.x + minR + 1.5, y: t.pos.y }; e.distance = 10; state.enemies.push(e);
      for (let i = 0; i < 300; i++) { state.time += 1 / 60; updateTowers(ctx); updateProjectiles(ctx); tickHazards(state); }
      expect(t.damageDealt, type).toBeGreaterThan(0);
    }
  });
});

describe('fusion-v2 p1: the HUD shows Cores, tier-3 fuse buttons and the tier-3 chart', () => {
  const noop = () => {};
  const acts = { onPickTower: noop, onPlace: noop, onSelectTower: noop, onStartWave: noop, onUpgrade: noop,
    onSell: noop, onCyclePriority: noop, onRestart: noop, onPause: noop, onCycleSpeed: noop } as any;

  it('the top bar reads the Cores held, and a core event toasts', () => {
    const { g } = fuseGame(1000, 0);
    const root = document.createElement('div'), hud = new Hud(root, g, acts);
    expect(root.querySelector('#cores')!.textContent).toBe('Cores: 0');
    g.state.cores = 2; hud.onEvents([{ t: 'core', enemyId: 1, at: { x: 0, y: 0 }, cores: 2 }]);
    expect(root.querySelector('#cores')!.textContent).toBe('Cores: 2');
    expect(root.textContent).toContain('+1 Core');
  });

  it('a tier-2 tower beside a base offers the tier-3 fusion; without a Core it is disabled with the reason', () => {
    for (const [cores, ok] of [[0, false], [1, true]] as const) {
      const { g } = fuseGame(1000, cores);
      const root = document.createElement('div'), hud = new Hud(root, g, acts); hud.setSelectedTower(9001);
      const btn = Array.from(root.querySelectorAll<HTMLButtonElement>('button[data-fuse]'));
      expect(btn).toHaveLength(1);
      expect(btn[0].textContent).toContain(`Tempest Array (${F.fuseCost3}g + 1 Core)`);
      expect(btn[0].disabled).toBe(!ok);
      expect(fuseHint(g, 9001, 9002).text).toBe(ok ? `Ready: fuse into Tempest Array for ${F.fuseCost3}g + 1 Core` : 'Needs a Core (every boss drops one)');
    }
  });

  it('the base side of the pair offers the same fusion; a lone tier-3 tower points to the Apex (p2)', () => {
    const { g } = fuseGame();
    const root = document.createElement('div'), hud = new Hud(root, g, acts); hud.setSelectedTower(9002);
    expect(Array.from(root.querySelectorAll('button[data-fuse]')).map((b) => b.textContent)).toEqual([expect.stringContaining('Tempest Array')]);
    g.fuseTowers(9001, 9002); hud.setSelectedTower(9001);
    expect(root.querySelectorAll('button[data-fuse]')).toHaveLength(0);
    expect(root.textContent).toContain('Apex: fuse with an adjacent tier-3 tower');   // fusion-v2 p2: tier 3 is not final
  });

  it('the chart shows all 20 tier-3 recipes under the 4x4 grid (fusion-v3 p1: as a grid, not a list)', () => {
    const root = document.createElement('div'); new Hud(root, new Game(2), acts);
    const rows = Array.from(root.querySelectorAll<HTMLElement>('#fusion-chart [data-tier3]'));
    expect(rows.map((r) => r.dataset.tier3).sort()).toEqual([...T3].sort());
    expect(rows.find((r) => r.dataset.tier3 === tier3List()[0].id)!.textContent).toBe(`${tier3List()[0].name}${F.towers[tier3List()[0].id].role}`);
    expect(root.querySelectorAll('#fusion-chart [data-tower]')).toHaveLength(16);
  });
});
