import { Rng } from '../src/sim/rng';
import { generateGrid, floodFill, tileIndex } from '../src/sim/grid';
import type { GridState, TileCoord } from '../src/sim/types';

const CFG = { width: 25, height: 25, pathLength: 34, rockDensity: 0.06 };

function makeGrid(seed: number): GridState {
  return generateGrid(new Rng(seed), CFG);
}

describe('floodFill (R3-3)', () => {
  it('returns a Set of tile indices', () => {
    const grid = makeGrid(42);
    const res = floodFill(grid, { tx: 0, ty: 0 });
    expect(res instanceof Set).toBe(true);
  });

  it('includes the start tile when not blocked', () => {
    const grid = makeGrid(42);
    const from: TileCoord = { tx: 0, ty: 0 };
    const res = floodFill(grid, from);
    expect(res.has(tileIndex(grid, from))).toBe(true);
  });

  it('does not cross blocked tiles (rocks/spire by default)', () => {
    const grid = makeGrid(42);
    const res = floodFill(grid, { tx: 0, ty: 0 });
    for (const idx of res) {
      expect(grid.tiles[idx]).not.toBe('rock');
      expect(grid.tiles[idx]).not.toBe('spire');
    }
  });

  it('returns empty set when start is blocked', () => {
    const grid = makeGrid(42);
    const res = floodFill(grid, grid.spire);
    expect(res.size).toBe(0);
  });

  it('returns empty set for out-of-bounds start', () => {
    const grid = makeGrid(42);
    const res = floodFill(grid, { tx: -1, ty: 0 });
    expect(res.size).toBe(0);
  });

  it('custom blockedKinds are respected', () => {
    // hand-made 3x3: row 0 = empty, row 1 = path, row 2 = empty; start on the path
    const grid = makeGrid(42);
    const small: GridState = { ...grid, width: 3, height: 3,
      tiles: ['empty', 'empty', 'empty', 'path', 'path', 'path', 'empty', 'empty', 'empty'] };
    const all = floodFill(small, { tx: 0, ty: 1 }, []);
    expect(all.size).toBe(9);
    const noEmpty = floodFill(small, { tx: 0, ty: 1 }, ['empty']);
    expect([...noEmpty].sort((a, b) => a - b)).toEqual([3, 4, 5]);
    const noPath = floodFill(small, { tx: 0, ty: 0 }, ['path']);
    expect([...noPath].sort((a, b) => a - b)).toEqual([0, 1, 2]);
  });

  it('is deterministic', () => {
    const g1 = makeGrid(7);
    const g2 = makeGrid(7);
    const a = floodFill(g1, { tx: 1, ty: 1 });
    const b = floodFill(g2, { tx: 1, ty: 1 });
    expect([...a].sort((x, y) => x - y)).toEqual([...b].sort((x, y) => x - y));
  });
});
