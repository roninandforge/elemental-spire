import { describe, it, expect } from 'vitest';
import { Rng } from '../src/sim/rng';
import type { GameState } from '../src/sim/types';
import type { CombatCtx } from '../src/sim/towers';
import { generateGrid } from '../src/sim/grid';
import { createEnemy } from '../src/sim/enemies';
import { createTower, updateTowers } from '../src/sim/towers';
import gameData from '../src/data/game.json';
import towersData from '../src/data/towers.json';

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
  return {
    state, rng, dt: gameData.fixedDt,
    emit: (ev: any) => events.push(ev),
    onKill: () => {},
    _events: events,
  } as any;
}

describe('towers.F0-2 frost_spire damage', () => {
  it('damages every in-range enemy and slows with correct amount/duration', () => {
    const st = makeState();
    const t = createTower(1, 'frost_spire', { tx: 12, ty: 12 });
    t.cooldown = 0;
    st.towers.push(t);
    const enemies = [];
    for (let i = 0; i < 3; i++) {
      const e = createEnemy(200 + i, 'swarmer', 'fire', 1, st.grid);
      e.pos = { x: 12.5 + i * 0.3, y: 12.5 };
      st.enemies.push(e);
      enemies.push(e);
    }
    const hpBefore = enemies.map(e => e.hp);
    const ctx = makeCtx(st);
    updateTowers(ctx);
    const events = (ctx as any)._events;
    const hits = events.filter((ev: any) => ev.t === 'hit');
    expect(hits.length).toBe(3);
    const s = (towersData.towers as any).frost_spire;
    for (let i = 0; i < 3; i++) {
      expect(enemies[i].hp).toBeLessThan(hpBefore[i]);
      expect(enemies[i].slowUntil).toBeCloseTo(st.time + s.slowDuration, 6);
      expect(enemies[i].slowFactor).toBeLessThanOrEqual(s.slow);
    }
    expect(events.some((ev: any) => ev.t === 'pulse')).toBe(true);
  });
});
