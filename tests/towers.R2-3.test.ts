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

describe('towers R2-3 frost spire per-enemy hit', () => {
  it('emits one hit event per enemy affected by the pulse', () => {
    const st = makeState();
    const t = createTower(1, 'frost_spire', { tx: 12, ty: 12 });
    t.cooldown = 0;
    st.towers.push(t);
    for (let i = 0; i < 3; i++) {
      const e = createEnemy(200 + i, 'swarmer', 'fire', 1, st.grid);
      e.pos = { x: 12.5 + i * 0.3, y: 12.5 };
      st.enemies.push(e);
    }
    // F2-2: one enemy outside the pulse must get no hit and no slow.
    const far = createEnemy(299, 'swarmer', 'fire', 1, st.grid);
    far.pos = { x: 1.5, y: 1.5 };
    st.enemies.push(far);
    const ctx = makeCtx(st) as any;
    updateTowers(ctx);
    const hits = ctx._events.filter((ev: any) => ev.t === 'hit');
    expect(hits.length).toBe(3);
    expect(new Set(hits.map((h: any) => h.enemyId))).toEqual(new Set([200, 201, 202]));
    const stats = towerStats('frost_spire', 1);
    for (const h of hits) {
      expect(h.element).toBe('ice');
      expect(h.amount).toBeGreaterThan(0);
      const e = st.enemies.find((x: any) => x.id === h.enemyId)!;
      expect(e.slowFactor).toBeCloseTo(stats.slow as number, 6);
      expect(e.slowUntil).toBeCloseTo(st.time + (stats.slowDuration as number), 6);
    }
    expect(far.slowFactor).toBe(1);
    expect(hits.some((h: any) => h.enemyId === far.id)).toBe(false);
  });
});
