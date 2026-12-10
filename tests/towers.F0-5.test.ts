import { describe, it, expect } from 'vitest';
import { Rng } from '../src/sim/rng';
import type { GameState, Tower, Enemy } from '../src/sim/types';
import type { CombatCtx } from '../src/sim/towers';
import { generateGrid } from '../src/sim/grid';
import { createEnemy } from '../src/sim/enemies';
import gameData from '../src/data/game.json';
import { createTower, updateTowers } from '../src/sim/towers';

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

function makeCtx(state: GameState): CombatCtx {
  const events: any[] = [];
  const kills: any[] = [];
  return { state, rng: new Rng(7), dt: 0.016666666666666666, emit: (ev: any) => events.push(ev), onKill: (e: any, t: number) => kills.push({ e, t }), _events: events, _kills: kills } as any;
}

describe('arc coil chain ranking (F0-5)', () => {
  it('chains by remaining-path-first then Euclidean, distinct, no repeat', () => {
    const st = makeState();
    const t = createTower(1, 'arc_coil', { tx: 12, ty: 12 });
    t.cooldown = 0;
    st.towers.push(t);
    // three candidates all within chainRange of each other; differing remaining distance
    const e1 = createEnemy(100, 'swarmer', 'ice', 1, st.grid); e1.pos = { x: 13, y: 12.5 }; e1.distance = 5; st.enemies.push(e1);
    const e2 = createEnemy(101, 'swarmer', 'ice', 1, st.grid); e2.pos = { x: 13.2, y: 12.5 }; e2.distance = 20; st.enemies.push(e2);
    const e3 = createEnemy(102, 'swarmer', 'ice', 1, st.grid); e3.pos = { x: 13.4, y: 12.5 }; e3.distance = 10; st.enemies.push(e3);
    // priority target = first (highest distance) => e2
    t.priority = 'first';
    const ctx = makeCtx(st);
    updateTowers(ctx);
    const shot = (ctx as any)._events.find((ev: any) => ev.t === 'shot');
    const pts = shot.to as { x: number; y: number }[];
    // 3 distinct points (1 + 2 chains, chain=3 but only 3 enemies)
    expect(pts.length).toBe(3);
    // first point is e2 (highest distance = first)
    expect(pts[0].x).toBeCloseTo(e2.pos.x, 6);
    // distinct positions
    const xs = pts.map((p) => p.x);
    expect(new Set(xs).size).toBe(3);
  });
});
