import { describe, it, expect } from 'vitest';
import { Rng } from '../src/sim/rng';
import type { GameState } from '../src/sim/types';
import type { CombatCtx } from '../src/sim/towers';
import { generateGrid } from '../src/sim/grid';
import { createEnemy } from '../src/sim/enemies';
import gameData from '../src/data/game.json';
import { createTower, updateTowers } from '../src/sim/towers';

// towers F1-1/F1-2: pin the full chain ORDER, not just the first point.
// After the primary target, each hop takes the eligible enemy nearest the Spire (least remaining path),
// then the nearer one (Euclidean), then the lower id.
function run(place: (s: GameState) => void) {
  const grid = generateGrid(new Rng(1), { width: gameData.gridWidth, height: gameData.gridHeight, pathLength: gameData.pathLength, rockDensity: 0 });
  const state: GameState = {
    seed: 1, time: 0, phase: 'wave', wave: 1, waveTime: 0, plan: null, spawnCursor: 0,
    gold: 0, spireHp: gameData.spireHp, spireMaxHp: gameData.spireHp, xp: 0,
    grid, enemies: [], towers: [], projectiles: [], nextId: 1, shop: { offers: [], picks: 0, dry: 0, legends: [], mods: {}, rerolls: 0 },
  };
  const t = createTower(1, 'arc_coil', { tx: 12, ty: 12 });
  t.priority = 'first';
  state.towers.push(t);
  place(state);
  const events: any[] = [];
  updateTowers({ state, rng: new Rng(3), dt: 1 / 60, emit: (e: any) => events.push(e), onKill: () => {} } as CombatCtx);
  return events.filter((e) => e.t === 'hit').map((e) => e.enemyId);
}

function put(s: GameState, id: number, x: number, y: number, distance: number) {
  const e = createEnemy(id, 'brute', 'fire', 50, s.grid);
  e.pos = { x, y };
  e.distance = distance;
  s.enemies.push(e);
}

describe('arc chain order', () => {
  it('hops by least remaining path first, even past a nearer enemy', () => {
    const hits = run((s) => {
      put(s, 100, 13.0, 12.5, 40); // primary: most advanced in range
      put(s, 101, 13.8, 12.5, 10); // 0.8 away, far from the Spire
      put(s, 102, 14.6, 12.5, 30); // 1.6 away, nearer the Spire -> second hop
      put(s, 103, 15.4, 12.5, 20); // reached from 102 -> third hop, then 101
    });
    expect(hits).toEqual([100, 102, 103, 101]);
  });

  it('breaks an equal-remaining tie by Euclidean distance, then by id', () => {
    const hits = run((s) => {
      put(s, 100, 13.0, 12.5, 40);
      put(s, 102, 14.5, 12.5, 25); // 1.5 away
      put(s, 101, 13.0, 13.5, 25); // 1.0 away, same remaining -> wins on distance
      put(s, 104, 13.0, 14.5, 25); // from 101: 1.0 away vs 102 at ~1.8 -> 104; then 102 is 2.5 away, out of chainRange
    });
    expect(hits).toEqual([100, 101, 104]);
  });

  it('breaks a full tie (same remaining, same distance) by the lower id', () => {
    const hits = run((s) => {
      put(s, 100, 13.0, 12.5, 40);
      put(s, 107, 13.0, 13.5, 25); // 1.0 below
      put(s, 105, 13.0, 11.5, 25); // 1.0 above, lower id -> first
    });
    expect(hits).toEqual([100, 105, 107]);
  });
});
