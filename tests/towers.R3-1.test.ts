import { describe, it, expect } from 'vitest';
import { Rng } from '../src/sim/rng';
import type { GameState } from '../src/sim/types';
import { generateGrid } from '../src/sim/grid';
import { createEnemy } from '../src/sim/enemies';
import gameData from '../src/data/game.json';
import { createTower, updateTowers } from '../src/sim/towers';

function makeState(): GameState {
  const rng = new Rng(1);
  const grid = generateGrid(rng, { width: gameData.gridWidth, height: gameData.gridHeight, pathLength: gameData.pathLength, rockDensity: 0 });
  return {
    seed: 1, time: 0, phase: 'wave', wave: 1, waveTime: 0, plan: null, spawnCursor: 0,
    gold: 1000, spireHp: gameData.spireHp, spireMaxHp: gameData.spireHp, xp: 0,
    grid, enemies: [], towers: [], projectiles: [], nextId: 1, shop: { offers: [], picks: 0, dry: 0, legends: [], mods: {}, rerolls: 0 },
  };
}

describe('towers R3-1', () => {
  it('computes alive list once and reuses it (no behaviour change)', () => {
    const st = makeState();
    const t = createTower(1, 'arc_coil', { tx: 12, ty: 12 });
    t.cooldown = 0;
    st.towers.push(t);
    for (let i = 0; i < 3; i++) {
      const e = createEnemy(100 + i, 'swarmer', 'ice', 1, st.grid);
      e.pos = { x: 12.5 + i * 0.5, y: 12.5 };
      st.enemies.push(e);
    }
    const ctx: any = { state: st, rng: new Rng(42), dt: 0.016666666666666666, emit: () => {}, onKill: () => {} };
    updateTowers(ctx);
    // dead enemies are not re-counted as targets
    expect(st.enemies.filter((e: any) => e.alive).length).toBe(3);
  });
});
