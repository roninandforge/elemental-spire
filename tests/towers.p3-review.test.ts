import { describe, it, expect } from 'vitest';
import { Rng } from '../src/sim/rng';
import type { GameState, Projectile } from '../src/sim/types';
import type { CombatCtx } from '../src/sim/towers';
import { generateGrid } from '../src/sim/grid';
import { createEnemy } from '../src/sim/enemies';
import { applyBurn } from '../src/sim/combat';
import gameData from '../src/data/game.json';
import { createTower, updateTowers, updateProjectiles, towerStats } from '../src/sim/towers';

// towers phase 3 review: pins the two defects found in R3-1 (stale alive snapshot) and R3-4 (burn skip).
function setup() {
  const grid = generateGrid(new Rng(1), { width: gameData.gridWidth, height: gameData.gridHeight, pathLength: gameData.pathLength, rockDensity: 0 });
  const state: GameState = {
    seed: 1, time: 5, phase: 'wave', wave: 1, waveTime: 0, plan: null, spawnCursor: 0,
    gold: 0, spireHp: gameData.spireHp, spireMaxHp: gameData.spireHp, xp: 0,
    grid, enemies: [], towers: [], projectiles: [], nextId: 1, shop: { offers: [], picks: 0, dry: 0, legends: [], mods: {}, rerolls: 0 },
  };
  const events: any[] = [];
  const ctx = { state, rng: new Rng(3), dt: 1 / 60, emit: (e: any) => events.push(e), onKill: () => {} } as CombatCtx;
  return { state, ctx, events };
}

describe('towers p3 review', () => {
  it('an arc chain never jumps to an enemy an earlier tower killed in the same pass', () => {
    const { state, ctx, events } = setup();
    state.towers.push(createTower(1, 'arc_coil', { tx: 12, ty: 12 }));
    state.towers.push(createTower(2, 'arc_coil', { tx: 12, ty: 12 }));
    const a = createEnemy(10, 'brute', 'fire', 50, state.grid);   // the target of both coils
    a.pos = { x: 14, y: 12.5 }; a.distance = 20;
    const d = createEnemy(11, 'swarmer', 'fire', 50, state.grid); // out of tower range, 2.0 from a, nearest the Spire
    d.pos = { x: 16, y: 12.5 }; d.distance = 30; d.hp = 1;
    const e = createEnemy(12, 'brute', 'fire', 50, state.grid);   // the next valid hop from a
    e.pos = { x: 14, y: 14 }; e.distance = 12;
    state.enemies.push(a, d, e);
    updateTowers(ctx);
    expect(d.alive).toBe(false);
    const hitsOnD = events.filter((x) => x.t === 'hit' && x.enemyId === d.id);
    expect(hitsOnD.length).toBe(1);                  // coil 1 killed it; coil 2 must not hit the corpse
    const shots = events.filter((x) => x.t === 'shot');
    expect(shots.length).toBe(2);
    expect(shots[1].to.some((p: any) => p.x === d.pos.x && p.y === d.pos.y)).toBe(false);
    expect(events.some((x) => x.t === 'hit' && x.enemyId === e.id)).toBe(true); // coil 2 chained to e instead
  });

  it('a stronger shell burn upgrades a weaker but longer existing burn and keeps the later end', () => {
    const { state, ctx } = setup();
    const t = createTower(1, 'mortar', { tx: 12, ty: 12 });
    state.towers.push(t);
    const e = createEnemy(1, 'brute', 'physical', 1, state.grid);
    e.pos = { x: 14, y: 14 };
    state.enemies.push(e);
    const shell = towerStats('mortar', 1);
    applyBurn(e, 0.5, 100, state.time); // weak, very long
    const untilBefore = e.burnUntil;
    const p: Projectile = {
      id: 9, towerId: t.id, element: 'fire',
      from: { x: 12.5, y: 12.5 }, to: { x: 14, y: 14 },
      targetId: -1, speed: 100, travelled: 100, total: 1,
      damage: 1, splashRadius: 2, crit: false,
    };
    state.projectiles.push(p);
    updateProjectiles(ctx);
    expect(shell.burnDps ?? 0).toBeGreaterThan(0.5);
    expect(e.burnDps).toBeCloseTo(shell.burnDps as number, 6); // spec rule 5: burn keeps the higher dps
    expect(e.burnUntil).toBe(untilBefore);                       // and the later end
  });

  it('a frost pulse after an earlier kill in the same pass ignores the corpse (F3-1)', () => {
    const { state, ctx, events } = setup();
    state.towers.push(createTower(1, 'arc_coil', { tx: 12, ty: 12 }));
    state.towers.push(createTower(2, 'frost_spire', { tx: 12, ty: 12 }));
    const a = createEnemy(10, 'swarmer', 'fire', 50, state.grid);
    a.pos = { x: 13.2, y: 12.5 }; a.distance = 20; a.hp = 1;   // the coil kills it first
    state.enemies.push(a);
    updateTowers(ctx);
    expect(a.alive).toBe(false);
    expect(events.filter((x) => x.t === 'hit' && x.enemyId === a.id).length).toBe(1);
    expect(a.slowFactor).toBe(1);
  });
});

