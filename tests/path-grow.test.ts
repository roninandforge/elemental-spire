import { describe, it, expect } from 'vitest';
import { generateGrid, growPath } from '../src/sim/grid';
import { Game } from '../src/sim/game';
import gameData from '../src/data/game.json';
import { Rng } from '../src/sim/rng';

function invariants(grid: any) {
  // 4-connected, no repeats
  for (let i = 1; i < grid.path.length; i++) {
    const a = grid.path[i - 1], b = grid.path[i];
    expect(Math.abs(a.tx - b.tx) + Math.abs(a.ty - b.ty)).toBe(1);
  }
  const seen = new Set<string>();
  for (const p of grid.path) {
    const k = p.tx + ',' + p.ty;
    expect(seen.has(k)).toBe(false);
    seen.add(k);
  }
  // last tile adjacent to spire
  const last = grid.path[grid.path.length - 1];
  expect(Math.abs(last.tx - grid.spire.tx) + Math.abs(last.ty - grid.spire.ty)).toBe(1);
  // no two non-consecutive path tiles 4-adjacent
  for (let i = 0; i < grid.path.length; i++) {
    for (let j = i + 2; j < grid.path.length; j++) {
      const a = grid.path[i], b = grid.path[j];
      expect(Math.abs(a.tx - b.tx) + Math.abs(a.ty - b.ty)).not.toBe(1);
    }
  }
  // no border tiles
  for (const p of grid.path) {
    expect(p.tx).toBeGreaterThanOrEqual(1);
    expect(p.tx).toBeLessThanOrEqual(grid.width - 2);
    expect(p.ty).toBeGreaterThanOrEqual(1);
    expect(p.ty).toBeLessThanOrEqual(grid.height - 2);
  }
  // exactly one spawn tile at path[0]
  let spawnCount = 0;
  for (const t of grid.tiles) if (t === 'spawn') spawnCount++;
  expect(spawnCount).toBe(1);
  const spawnIdx = grid.path[0].ty * grid.width + grid.path[0].tx;
  expect(grid.tiles[spawnIdx]).toBe('spawn');
}

describe('path-grow', () => {
  it('keeps invariants over many seeds and growth steps', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const rng = new Rng(seed);
      const grid = generateGrid(rng, { width: 25, height: 25, pathLength: 14, rockDensity: 0.06 });
      const blocked = new Set<number>();
      for (let i = 0; i < 5; i++) {
        growPath(grid, new Rng(seed * 100 + i), 3, blocked);
        invariants(grid);
      }
    }
  });

  it('never takes rock/tower/spire/non-empty and returns 0 when boxed in', () => {
    const rng = new Rng(42);
    const grid = generateGrid(rng, { width: 5, height: 5, pathLength: 4, rockDensity: 0 });
    // block all neighbours of spawn
    const spawn = grid.path[0];
    const blocked = new Set<number>();
    for (const d of [{ dx: 0, dy: -1 }, { dx: 1, dy: 0 }, { dx: 0, dy: 1 }, { dx: -1, dy: 0 }]) {
      const idx = (spawn.ty + d.dy) * grid.width + (spawn.tx + d.dx);
      if (idx >= 0 && idx < grid.tiles.length) blocked.add(idx);
    }
    const added = growPath(grid, new Rng(7), 3, blocked);
    expect(added).toBe(0);
  });

  it('waypoints/cumulative/pathLength equal generateGrid computation', () => {
    const rng = new Rng(99);
    const grid = generateGrid(rng, { width: 25, height: 25, pathLength: 14, rockDensity: 0.06 });
    const before = grid.path.length;
    growPath(grid, new Rng(1), 2, new Set());
    // recompute expected
    const wps: any[] = [];
    for (const p of grid.path) wps.push({ x: p.tx + 0.5, y: p.ty + 0.5 });
    wps.push({ x: grid.spire.tx + 0.5, y: grid.spire.ty + 0.5 });
    const cum: number[] = [0];
    for (let i = 1; i < wps.length; i++) {
      const dx = wps[i].x - wps[i - 1].x;
      const dy = wps[i].y - wps[i - 1].y;
      cum.push(cum[i - 1] + Math.sqrt(dx * dx + dy * dy));
    }
    expect(grid.waypoints.length).toBe(wps.length);
    for (let i = 0; i < wps.length; i++) {
      expect(grid.waypoints[i].x).toBeCloseTo(wps[i].x);
      expect(grid.waypoints[i].y).toBeCloseTo(wps[i].y);
    }
    expect(grid.cumulative.length).toBe(cum.length);
    for (let i = 0; i < cum.length; i++) expect(grid.cumulative[i]).toBeCloseTo(cum[i]);
    expect(grid.pathLength).toBeCloseTo(cum[cum.length - 1]);
  });

  it('n <= 0 adds nothing and draws no random numbers', () => {
    const rng = new Rng(5);
    const before = rng.getState();
    const grid = generateGrid(new Rng(1), { width: 25, height: 25, pathLength: 14, rockDensity: 0.06 });
    const plen = grid.path.length;
    const added = growPath(grid, rng, 0, new Set());
    expect(added).toBe(0);
    expect(grid.path.length).toBe(plen);
    expect(rng.getState()).toBe(before);
  });

  it('Game starts with startPathLength path tiles', () => {
    const g = new Game(123);
    expect(g.state.grid.path.length).toBe((gameData as any).startPathLength);
  });

  it('clearing a wave grows path and emits pathGrow after waveEnd', () => {
    const g = new Game(1);
    g.startWave();
    // step until wave ends
    let steps = 0;
    while (g.state.phase === 'wave' && steps < 100000) {
      g.step(0.016666666666666666);
      steps++;
    }
    const evs = g.drainEvents();
    const weIdx = evs.findIndex((e: any) => e.t === 'waveEnd');
    const pgIdx = evs.findIndex((e: any) => e.t === 'pathGrow');
    expect(weIdx).toBeGreaterThanOrEqual(0);
    expect(pgIdx).toBeGreaterThan(weIdx);
  });
});
