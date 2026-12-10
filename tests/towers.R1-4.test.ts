import { describe, it, expect } from 'vitest';
import { Rng } from '../src/sim/rng';
import type { GameState } from '../src/sim/types';
import type { CombatCtx } from '../src/sim/towers';
import { generateGrid } from '../src/sim/grid';
import { createEnemy } from '../src/sim/enemies';
import gameData from '../src/data/game.json';
import { createTower, updateTowers, towerStats } from '../src/sim/towers';

function makeGrid() {
  const rng = new Rng(1);
  return generateGrid(rng, { width: gameData.gridWidth, height: gameData.gridHeight, pathLength: gameData.pathLength, rockDensity: 0 });
}

function makeState(): GameState {
  const grid = makeGrid();
  return {
    seed: 1, time: 0, phase: 'wave', wave: 1, waveTime: 0, plan: null, spawnCursor: 0,
    gold: 1000, spireHp: gameData.spireHp, spireMaxHp: gameData.spireHp, xp: 0,
    grid, enemies: [], towers: [], projectiles: [], nextId: 1, shop: { offers: [], picks: 0, dry: 0, legends: [], mods: {}, rerolls: 0 },
  };
}

function makeCtx(state: GameState, rng = new Rng(42)): CombatCtx {
  const events: any[] = [];
  return { state, rng, dt: 0.016666666666666666, emit: (ev: any) => events.push(ev), onKill: () => {}, _events: events } as any;
}

describe('towers R1-4 mortar minRange', () => {
  it('does not fire when the only enemy is inside minRange; cooldown stays 0', () => {
    const st = makeState();
    const t = createTower(1, 'mortar', { tx: 12, ty: 12 });
    t.cooldown = 0;
    st.towers.push(t);
    const e = createEnemy(1, 'swarmer', 'physical', 1, st.grid);
    e.pos = { x: 12.6, y: 12.6 }; // within minRange (1.0) of tower centre (12.5,12.5)
    st.enemies.push(e);
    const ctx = makeCtx(st);
    updateTowers(ctx);
    expect(st.projectiles.length).toBe(0);
    expect(t.cooldown).toBe(0);
    const events = (ctx as any)._events;
    expect(events.some((ev: any) => ev.t === 'shot')).toBe(false);
  });

  it('fires normally when an enemy is outside minRange but inside maxRange', () => {
    const st = makeState();
    const t = createTower(1, 'mortar', { tx: 12, ty: 12 });
    t.cooldown = 0;
    st.towers.push(t);
    const e = createEnemy(2, 'swarmer', 'physical', 1, st.grid);
    e.pos = { x: 15, y: 12.5 }; // 2.5 from the centre: outside minRange 1.0, inside range 4.5 ((16,16) was 4.95, out of range)
    st.enemies.push(e);
    const ctx = makeCtx(st);
    updateTowers(ctx);
    expect(st.projectiles.length).toBe(1);
    expect(st.projectiles[0].targetId).toBe(-1);
  });
});
