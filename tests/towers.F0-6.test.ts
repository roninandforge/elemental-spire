import { describe, it, expect } from 'vitest';
import { Rng } from '../src/sim/rng';
import type { GameState } from '../src/sim/types';
import type { CombatCtx } from '../src/sim/towers';
import { generateGrid } from '../src/sim/grid';
import { createEnemy } from '../src/sim/enemies';
import towersData from '../src/data/towers.json';
import gameData from '../src/data/game.json';
import { towerStats, createTower, updateTowers } from '../src/sim/towers';

function makeState(): GameState {
  const rng = new Rng(1);
  const grid = generateGrid(rng, { width: gameData.gridWidth, height: gameData.gridHeight, pathLength: gameData.pathLength, rockDensity: 0 });
  return {
    seed: 1, time: 0, phase: 'wave', wave: 1, waveTime: 0, plan: null, spawnCursor: 0,
    gold: 1000, spireHp: gameData.spireHp, spireMaxHp: gameData.spireHp, xp: 0,
    grid, enemies: [], towers: [], projectiles: [], nextId: 1, shop: { offers: [], picks: 0, dry: 0, legends: [], mods: {}, rerolls: 0 },
  };
}

function makeCtx(state: GameState): CombatCtx {
  return { state, rng: new Rng(42), dt: 0.016666666666666666, emit: () => {}, onKill: () => {} } as any;
}

describe('cooldown F0-6', () => {
  it('firing resets tower.cooldown to stats.cooldown and blocks immediate next shot', () => {
    const st = makeState();
    const t = createTower(1, 'ballista', { tx: 12, ty: 12 });
    t.cooldown = 0;
    st.towers.push(t);
    const e = createEnemy(700, 'swarmer', 'physical', 1, st.grid);
    e.pos = { x: 14, y: 14 };
    st.enemies.push(e);
    const ctx = makeCtx(st);
    updateTowers(ctx);
    const s = towerStats('ballista', 1);
    expect(t.cooldown).toBeCloseTo(s.cooldown, 6);
    expect(st.projectiles.length).toBe(1);
    // second call with small dt must not fire
    const before = st.projectiles.length;
    updateTowers(ctx);
    expect(st.projectiles.length).toBe(before);
  });
});
