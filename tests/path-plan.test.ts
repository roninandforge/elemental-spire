// path-plan (v1 R0, 2026-11-02): the route is planned at game start and revealed growPerWave tiles per
// cleared wave until growUntilWave; acceptance 1-6 from the spec.
import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { generateGrid, planRoute, revealPath, growPath, isBuildable } from '../src/sim/grid';
import { Rng } from '../src/sim/rng';
import type { GridState, TileCoord } from '../src/sim/types';
import GD from '../src/data/game.json';

const N = GD.growPerWave * GD.growUntilWave;
const adj = (a: TileCoord, b: TileCoord) => Math.abs(a.tx - b.tx) + Math.abs(a.ty - b.ty) === 1;

/** Every path rule, checked on spawn → … → end-of-path order (route reversed in front of the path). */
function invariants(g: GridState) {
  const all = [...[...g.route].reverse(), ...g.path];
  const seen = new Set<number>();
  all.forEach((t, i) => {
    const k = t.ty * g.width + t.tx;
    expect(seen.has(k)).toBe(false); seen.add(k);
    expect(t.tx >= 1 && t.ty >= 1 && t.tx <= g.width - 2 && t.ty <= g.height - 2).toBe(true);
    expect(g.tiles[k]).not.toBe('rock');
    if (i > 0) expect(adj(all[i - 1], t)).toBe(true);
    for (let j = 0; j < i - 1; j++) expect(adj(all[j], t)).toBe(false);
  });
  for (const t of g.route) expect(Math.abs(t.tx - g.spire.tx) + Math.abs(t.ty - g.spire.ty)).toBeGreaterThan(1);
}

/** Clear the current wave instantly: start it, then drop every enemy and spawn. */
function clearWave(g: Game) {
  g.startWave();
  const s = g.state as any;
  s.spawnCursor = s.plan.spawns.length; s.enemies = [];
  g.step(GD.fixedDt);
}

describe('path-plan', () => {
  it('1 & 5: every seed plans the full route, keeps the grid rules, and is quick', () => {
    const ms: number[] = [];
    for (let seed = 1; seed <= 1000; seed++) {
      const t = performance.now(), g = new Game(seed);
      ms.push(performance.now() - t);
      expect(g.state.grid.route.length).toBe(N);
      expect(adj(g.state.grid.route[0], g.state.grid.path[0])).toBe(true);
      if (seed % 50 === 0) invariants(g.state.grid);
    }
    // P57 (2026-11-05): one wall-clock worst case failed under a loaded host (full suite plus other work, load 12.8). The typical
    // seed must stay quick; the single worst gets headroom for scheduler stalls, not for a slow planner.
    ms.sort((a, b) => a - b);
    expect(ms[Math.floor(ms.length * 0.95)]).toBeLessThan(250);
    expect(ms[ms.length - 1]).toBeLessThan(1000);
  }, 120_000);

  it('2: waves 1..50 reveal growPerWave each; pathFinal once at wave 50; then the path is final', () => {
    const g = new Game(3), evs: any[] = [];
    for (let w = 1; w <= 55; w++) {
      const before = g.state.grid.path.length;
      clearWave(g);
      const got = g.drainEvents();
      evs.push(...got);
      expect(g.state.grid.path.length - before).toBe(w <= GD.growUntilWave ? GD.growPerWave : 0);
    }
    expect(g.state.grid.path.length).toBe(GD.startPathLength + N);
    const fin = evs.filter((e) => e.t === 'pathFinal');
    expect(fin).toEqual([{ t: 'pathFinal', wave: 50 }]);
    invariants(g.state.grid);
  });

  it('3: planRoute fails cleanly on a boxed-in grid', () => {
    const g = generateGrid(new Rng(1), { width: GD.gridWidth, height: GD.gridHeight, pathLength: GD.startPathLength, rockDensity: 0 });
    const s = g.path[0];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const i = (s.ty + dy) * g.width + s.tx + dx;
      if (g.tiles[i] === 'empty') g.tiles[i] = 'rock';
    }
    expect(planRoute(g, new Rng(1), 10)).toBe(false);
    expect(g.route).toEqual([]);
    expect(planRoute(g, new Rng(1), 0)).toBe(true);
  });

  it('4: route tiles are not buildable and towers cannot go there', () => {
    const g = new Game(5);
    g.state.gold = 1e6;
    for (const t of g.state.grid.route.slice(0, 20)) {
      expect(isBuildable(g.state.grid, t)).toBe(false);
      expect(g.placeTower('arc_coil' as any, t)).toBeNull();
    }
  });

  it('5: same seed, same map, route and reveals', () => {
    const a = new Game(42), b = new Game(42);
    expect(a.state.grid.route).toEqual(b.state.grid.route);
    for (let w = 0; w < 5; w++) { clearWave(a); clearWave(b); }
    expect(a.state.grid.path).toEqual(b.state.grid.path);
  });

  it('6: waypoints after revealPath match a fresh rebuild; growPath still works', () => {
    const g = new Game(9).state.grid;
    revealPath(g, 7);
    const w = [...g.path.map((t) => ({ x: t.tx + 0.5, y: t.ty + 0.5 })), { x: g.spire.tx + 0.5, y: g.spire.ty + 0.5 }];
    expect(g.waypoints).toEqual(w);
    expect(g.pathLength).toBeCloseTo(w.length - 1, 9);
    expect(g.cumulative.length).toBe(w.length);
    const h = generateGrid(new Rng(2), { width: GD.gridWidth, height: GD.gridHeight, pathLength: GD.startPathLength, rockDensity: 0.06 });
    expect(growPath(h, new Rng(2), 3, new Set())).toBeGreaterThan(0);
  });
});
