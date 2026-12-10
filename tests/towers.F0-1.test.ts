import { describe, it, expect } from 'vitest';
import { Rng } from '../src/sim/rng';
import type { GameState, Enemy } from '../src/sim/types';
import type { CombatCtx } from '../src/sim/towers';
import { generateGrid } from '../src/sim/grid';
import { createEnemy } from '../src/sim/enemies';
import { damageEnemy } from '../src/sim/combat';
import gameData from '../src/data/game.json';
import { createTower, updateTowers, towerStats } from '../src/sim/towers';

// towers F0-1: the arc chain hits distinct enemies, chain+1 at most, with falloff^k.
function setup() {
  const grid = generateGrid(new Rng(1), { width: gameData.gridWidth, height: gameData.gridHeight, pathLength: gameData.pathLength, rockDensity: 0 });
  const state: GameState = {
    seed: 1, time: 0, phase: 'wave', wave: 1, waveTime: 0, plan: null, spawnCursor: 0,
    gold: 0, spireHp: gameData.spireHp, spireMaxHp: gameData.spireHp, xp: 0,
    grid, enemies: [], towers: [], projectiles: [], nextId: 1, shop: { offers: [], picks: 0, dry: 0, legends: [], mods: {}, rerolls: 0 },
  };
  const events: any[] = [];
  const ctx = { state, rng: new Rng(3), dt: 1 / 60, emit: (e: any) => events.push(e), onKill: () => {} } as CombatCtx;
  return { state, ctx, events };
}

describe('towers F0-1 arc chain', () => {
  it('hits chain+1 distinct enemies with damage base * falloff^k (level 1 and 3)', () => {
    for (const level of [1, 3]) {
      const { state, ctx, events } = setup();
      const t = createTower(1, 'arc_coil', { tx: 12, ty: 12 });
      t.level = level;
      state.towers.push(t);
      const s = towerStats('arc_coil', level);
      const n = (s.chain ?? 0) + 3; // more enemies than the chain can reach
      const twins: Enemy[] = [];
      for (let i = 0; i < n; i++) {
        const e = createEnemy(100 + i, 'brute', 'fire', 50, state.grid);
        e.pos = { x: 13.0 + i * 1.0, y: 12.5 };   // 1 apart: inside chainRange, first one inside range
        e.distance = 10 + i;
        state.enemies.push(e);
        twins.push(createEnemy(200 + i, 'brute', 'fire', 50, state.grid));
      }
      updateTowers(ctx);
      const hits = events.filter((e) => e.t === 'hit');
      expect(hits.length).toBe((s.chain ?? 0) + 1);
      expect(new Set(hits.map((h) => h.enemyId)).size).toBe(hits.length);
      hits.forEach((h, k) => {
        const twin = twins[0];
        twin.hp = twin.maxHp; twin.shred = 0;
        const exp = damageEnemy({ ...twin }, s.damage * Math.pow(s.chainFalloff ?? 1, k), 'lightning').dealt;
        expect(h.amount).toBeCloseTo(exp, 6);
      });
      const shot = events.find((e) => e.t === 'shot');
      expect(shot.to.length).toBe(hits.length);
    }
  });
});
