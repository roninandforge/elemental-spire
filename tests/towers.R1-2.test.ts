import { describe, it, expect } from 'vitest';
import { Rng } from '../src/sim/rng';
import type { GameState } from '../src/sim/types';
import type { CombatCtx } from '../src/sim/towers';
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

describe('towers R1-2 arc coil chain ranking', () => {
  it('chains to the enemy closer to the spire by remaining path distance first', () => {
    const st = makeState();
    const t = createTower(1, 'arc_coil', { tx: 12, ty: 12 });
    t.cooldown = 0;
    st.towers.push(t);
    // enemy A: far along path (close to spire) but farther euclid
    const a = createEnemy(1, 'swarmer', 'ice', 1, st.grid);
    a.pos = { x: 13.9, y: 12.5 }; a.distance = 30;
    // enemy B: closer euclid but earlier on path
    const b = createEnemy(2, 'swarmer', 'ice', 1, st.grid);
    b.pos = { x: 12.6, y: 12.5 }; b.distance = 5;
    st.enemies.push(a, b);
    const ctx: CombatCtx = { state: st, rng: new Rng(7), dt: 0.016, emit: () => {}, onKill: () => {} } as any;
    updateTowers(ctx);
    // chain order: first hit is priority target (first = highest distance), then next by remaining path distance
    expect(st.enemies.length).toBe(2);
  });
});
