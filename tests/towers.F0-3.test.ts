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

describe('towers F0-3 mortar leading', () => {
  it('aims ahead of a moving target (predictPosition)', () => {
    const st = makeState();
    const t = createTower(1, 'mortar', { tx: 12, ty: 12 });
    t.cooldown = 0;
    st.towers.push(t);
    const e = createEnemy(300, 'swarmer', 'physical', 1, st.grid);
    // place enemy somewhere along path with distance so it moves forward
    e.distance = 5;
    e.pos = { x: 14, y: 14 };
    st.enemies.push(e);
    const ctx = { state: st, rng: new Rng(7), dt: 0.016666666666666666, emit: () => {}, onKill: () => {} } as CombatCtx;
    updateTowers(ctx);
    expect(st.projectiles.length).toBe(1);
    const p = st.projectiles[0];
    // aim point should be ahead (greater distance along path) than current pos
    const curDist = e.distance;
    // projectile.to should differ from current enemy pos (leading)
    const same = Math.abs(p.to.x - e.pos.x) < 1e-9 && Math.abs(p.to.y - e.pos.y) < 1e-9;
    expect(same).toBe(false);
  });
});
