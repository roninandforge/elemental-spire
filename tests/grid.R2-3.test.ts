import { Rng } from '../src/sim/rng';
import { generateGrid, tileVariant } from '../src/sim/grid';
import type { GridState } from '../src/sim/types';
import gameData from '../src/data/game.json';

const CFG = {
  width: gameData.gridWidth,
  height: gameData.gridHeight,
  pathLength: gameData.pathLength,
  rockDensity: gameData.rockDensity,
};

function makeGrid(seed: number): GridState {
  return generateGrid(new Rng(seed), CFG);
}

function minimalGrid(width: number, height = gameData.gridHeight): GridState {
  return {
    width,
    height,
    tiles: [],
    spire: { tx: 0, ty: 0 },
    path: [],
    waypoints: [],
    cumulative: [],
    pathLength: 0, route: []
  };
}

describe('tileVariant (R2-3)', () => {
  it('returns a deterministic integer in [0, variants) for every tile', () => {
    const grid = makeGrid(1234);

    for (const variants of [1, 2, 3, 4, 5, 8]) {
      for (let ty = 0; ty < grid.height; ty++) {
        for (let tx = 0; tx < grid.width; tx++) {
          const v = tileVariant(grid, { tx, ty }, variants);

          expect(Number.isInteger(v)).toBe(true);
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThan(variants);
        }
      }
    }
  });

  it('is independent of grid contents and RNG state', () => {
    const g1 = makeGrid(10);
    const g2 = makeGrid(987654321);

    for (let ty = 0; ty < g1.height; ty++) {
      for (let tx = 0; tx < g1.width; tx++) {
        expect(tileVariant(g1, { tx, ty }, 4)).toBe(tileVariant(g2, { tx, ty }, 4));
      }
    }

    const rng = new Rng(5);
    const tc = { tx: 3, ty: 4 };

    const before = tileVariant(g1, tc, 6);
    for (let i = 0; i < 10; i++) rng.next();

    expect(tileVariant(g1, tc, 6)).toBe(before);
  });

  it('returns 0 when variants is 1', () => {
    const grid = makeGrid(5);

    for (let ty = 0; ty < grid.height; ty++) {
      for (let tx = 0; tx < grid.width; tx++) {
        expect(tileVariant(grid, { tx, ty }, 1)).toBe(0);
      }
    }
  });

  it('returns 0 for non-positive or invalid variant counts', () => {
    const grid = makeGrid(5);
    const tc = { tx: 1, ty: 2 };

    expect(tileVariant(grid, tc, 0)).toBe(0);
    expect(tileVariant(grid, tc, -3)).toBe(0);
    expect(tileVariant(grid, tc, Number.NaN)).toBe(0);
    expect(tileVariant(grid, tc, Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('changes with tile coordinate for power-of-two variant counts', () => {
    const grid = minimalGrid(gameData.gridWidth);

    for (const variants of [2, 4, 8]) {
      expect(tileVariant(grid, { tx: 0, ty: 0 }, variants)).not.toBe(
        tileVariant(grid, { tx: 1, ty: 0 }, variants),
      );

      expect(tileVariant(grid, { tx: 0, ty: 0 }, variants)).not.toBe(
        tileVariant(grid, { tx: 0, ty: 1 }, variants),
      );
    }
  });

  it('changes with grid width for power-of-two variant counts', () => {
    const gA = minimalGrid(gameData.gridWidth);
    const gB = minimalGrid(gameData.gridWidth + 1);

    for (const variants of [2, 4, 8]) {
      expect(tileVariant(gA, { tx: 0, ty: 0 }, variants)).not.toBe(
        tileVariant(gB, { tx: 0, ty: 0 }, variants),
      );
    }
  });

  it('does not depend on grid height', () => {
    const gA = minimalGrid(gameData.gridWidth, 10);
    const gB = minimalGrid(gameData.gridWidth, 30);

    for (const variants of [2, 4, 8]) {
      expect(tileVariant(gA, { tx: 2, ty: 3 }, variants)).toBe(
        tileVariant(gB, { tx: 2, ty: 3 }, variants),
      );
    }
  });
});

