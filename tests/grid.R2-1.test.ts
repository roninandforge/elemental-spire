import { Rng } from '../src/sim/rng';
import { generateGrid, isOnPath, distanceToSpire } from '../src/sim/grid';
import type { GridConfig } from '../src/sim/grid';
import type { GridState, TileCoord } from '../src/sim/types';
import gameData from '../src/data/game.json';

const cfg: GridConfig = {
  width: gameData.gridWidth,
  height: gameData.gridHeight,
  pathLength: gameData.pathLength,
  rockDensity: gameData.rockDensity,
};

function makeGrid(seed: number): GridState {
  return generateGrid(new Rng(seed), cfg);
}

const SEEDS: readonly number[] = [1, 7, 42, 99, 500];

describe('R2-1 isOnPath', () => {
  it('returns true for spawn, path tiles and the spire', () => {
    for (const seed of SEEDS) {
      const grid = makeGrid(seed);

      expect(grid.path.length).toBeGreaterThan(0);

      for (const tc of grid.path) {
        expect(isOnPath(grid, tc)).toBe(true);
      }

      expect(isOnPath(grid, grid.spire)).toBe(true);
    }
  });

  it('returns false for empty and rock tiles', () => {
    for (const seed of SEEDS) {
      const grid = makeGrid(seed);

      for (let ty = 0; ty < grid.height; ty++) {
        for (let tx = 0; tx < grid.width; tx++) {
          const tc: TileCoord = { tx, ty };
          const kind = grid.tiles[ty * grid.width + tx];

          if (kind === 'empty' || kind === 'rock') {
            expect(isOnPath(grid, tc)).toBe(false);
          }
        }
      }
    }
  });

  it('returns false for out-of-bounds coordinates', () => {
    const grid = makeGrid(123);

    const outOfBounds: TileCoord[] = [
      { tx: -1, ty: 0 },
      { tx: grid.width, ty: 0 },
      { tx: 0, ty: -1 },
      { tx: 0, ty: grid.height },
    ];

    for (const tc of outOfBounds) {
      expect(isOnPath(grid, tc)).toBe(false);
    }
  });
});

describe('R2-1 distanceToSpire', () => {
  it('returns 0 on the spire', () => {
    for (const seed of SEEDS) {
      const grid = makeGrid(seed);
      expect(distanceToSpire(grid, grid.spire)).toBe(0);
    }
  });

  it('returns Infinity for non-route tiles and out-of-bounds coordinates', () => {
    for (const seed of SEEDS) {
      const grid = makeGrid(seed);

      for (let ty = 0; ty < grid.height; ty++) {
        for (let tx = 0; tx < grid.width; tx++) {
          const tc: TileCoord = { tx, ty };
          const kind = grid.tiles[ty * grid.width + tx];

          if (kind === 'empty' || kind === 'rock') {
            expect(distanceToSpire(grid, tc)).toBe(Infinity);
          }
        }
      }

      const outOfBounds: TileCoord[] = [
        { tx: -1, ty: 0 },
        { tx: grid.width, ty: 0 },
        { tx: 0, ty: -1 },
        { tx: 0, ty: grid.height },
      ];

      for (const tc of outOfBounds) {
        expect(distanceToSpire(grid, tc)).toBe(Infinity);
      }
    }
  });

  it('equals remaining route distance for every path tile', () => {
    for (const seed of SEEDS) {
      const grid = makeGrid(seed);

      for (let i = 0; i < grid.path.length; i++) {
        const tc = grid.path[i];
        const expected = grid.pathLength - grid.cumulative[i];

        expect(distanceToSpire(grid, tc)).toBeCloseTo(expected, 6);
      }
    }
  });

  it('decreases by the segment length from one route tile to the next', () => {
    for (const seed of SEEDS) {
      const grid = makeGrid(seed);

      for (let i = 0; i < grid.path.length - 1; i++) {
        const d0 = distanceToSpire(grid, grid.path[i]);
        const d1 = distanceToSpire(grid, grid.path[i + 1]);

        expect(d0).toBeGreaterThan(d1);
        expect(d0 - d1).toBeCloseTo(grid.cumulative[i + 1] - grid.cumulative[i], 6);
      }
    }
  });

  it('spawn is a full pathLength away and the last path tile is one segment from the spire', () => {
    for (const seed of SEEDS) {
      const grid = makeGrid(seed);

      expect(grid.path.length).toBeGreaterThan(0);
      expect(distanceToSpire(grid, grid.path[0])).toBeCloseTo(grid.pathLength, 6);

      const lastIndex = grid.path.length - 1;
      const expectedLast = grid.cumulative[lastIndex + 1] - grid.cumulative[lastIndex];

      expect(distanceToSpire(grid, grid.path[lastIndex])).toBeCloseTo(expectedLast, 6);
    }
  });

  it('agrees with isOnPath for every in-bounds tile', () => {
    for (const seed of SEEDS) {
      const grid = makeGrid(seed);

      for (let ty = 0; ty < grid.height; ty++) {
        for (let tx = 0; tx < grid.width; tx++) {
          const tc: TileCoord = { tx, ty };

          expect(isOnPath(grid, tc)).toBe(Number.isFinite(distanceToSpire(grid, tc)));
        }
      }
    }
  });
});
