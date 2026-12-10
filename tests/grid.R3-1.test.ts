import { Rng } from '../src/sim/rng';
import { generateGrid, distanceField, tileIndex } from '../src/sim/grid';
import type { GridState, TileCoord, TileKind } from '../src/sim/types';
import gameData from '../src/data/game.json';

const cfg = {
  width: gameData.gridWidth,
  height: gameData.gridHeight,
  pathLength: gameData.pathLength,
  rockDensity: gameData.rockDensity,
};

function makeGrid(seed: number): GridState {
  return generateGrid(new Rng(seed), cfg);
}

function makeSmall(tiles: TileKind[], spire: TileCoord = { tx: 1, ty: 1 }): GridState {
  return {
    width: 3,
    height: 3,
    tiles,
    spire,
    path: [],
    waypoints: [],
    cumulative: [],
    pathLength: 0,
    route: [],
  };
}

describe('distanceField', () => {
  it('returns a flat array of the correct length and is deterministic per grid', () => {
    const g1 = makeGrid(42);
    expect(g1.path.length).toBeGreaterThan(0);

    const f1 = distanceField(g1);
    expect(f1.length).toBe(cfg.width * cfg.height);

    const g2 = makeGrid(42);
    const f2 = distanceField(g2);

    expect(f1).toEqual(f2);
    expect(f1).not.toBe(f2);
  });

  it('returns non-negative integers for reachable tiles and Infinity otherwise', () => {
    const g = makeGrid(13);
    const f = distanceField(g);

    for (const v of f) {
      expect(Number.isNaN(v)).toBe(false);
      if (Number.isFinite(v)) {
        expect(Number.isInteger(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('marks the spire as distance 0 and rocks as Infinity in generated grids', () => {
    const g = makeGrid(7);
    const f = distanceField(g);

    expect(f[tileIndex(g, g.spire)]).toBe(0);

    for (let i = 0; i < g.tiles.length; i++) {
      if (g.tiles[i] === 'rock') {
        expect(f[i]).toBe(Infinity);
      }
    }
  });

  it('keeps the route reachable and bounded by remaining route length', () => {
    const g = makeGrid(123);
    expect(g.path.length).toBeGreaterThan(0);

    const f = distanceField(g);

    for (let i = 0; i < g.path.length; i++) {
      const idx = tileIndex(g, g.path[i]);
      expect(Number.isFinite(f[idx])).toBe(true);
      expect(f[idx]).toBeGreaterThanOrEqual(1);
      expect(f[idx]).toBeLessThanOrEqual(g.path.length - i);
    }
  });

  it('gives distance 1 to walkable tiles that are 4-adjacent to the spire', () => {
    const g = makeGrid(9);
    const f = distanceField(g);

    const dirs = [
      { dx: 0, dy: -1 },
      { dx: 1, dy: 0 },
      { dx: 0, dy: 1 },
      { dx: -1, dy: 0 },
    ];

    for (const d of dirs) {
      const tc = { tx: g.spire.tx + d.dx, ty: g.spire.ty + d.dy };
      if (tc.tx < 0 || tc.tx >= g.width || tc.ty < 0 || tc.ty >= g.height) continue;

      const idx = tileIndex(g, tc);
      const kind = g.tiles[idx];
      if (kind === 'empty' || kind === 'path' || kind === 'spawn') {
        expect(f[idx]).toBe(1);
      }
    }
  });

  it('computes BFS distances on a hand-crafted grid', () => {
    // Row-major 3x3:
    // empty  empty  empty
    // rock   spire  empty
    // empty  empty  empty
    const tiles: TileKind[] = [
      'empty', 'empty', 'empty',
      'rock',  'spire', 'empty',
      'empty', 'empty', 'empty',
    ];

    const g = makeSmall(tiles);
    const f = distanceField(g);

    expect(f[tileIndex(g, { tx: 1, ty: 1 })]).toBe(0);
    expect(f[tileIndex(g, { tx: 1, ty: 0 })]).toBe(1);
    expect(f[tileIndex(g, { tx: 2, ty: 1 })]).toBe(1);
    expect(f[tileIndex(g, { tx: 1, ty: 2 })]).toBe(1);
    expect(f[tileIndex(g, { tx: 0, ty: 1 })]).toBe(Infinity);

    expect(f[tileIndex(g, { tx: 0, ty: 0 })]).toBe(2);
    expect(f[tileIndex(g, { tx: 2, ty: 0 })]).toBe(2);
    expect(f[tileIndex(g, { tx: 0, ty: 2 })]).toBe(2);
    expect(f[tileIndex(g, { tx: 2, ty: 2 })]).toBe(2);
  });

  it('treats path and spawn tiles as walkable', () => {
    // Row-major 3x3:
    // empty  empty  empty
    // spawn  path   spire
    // empty  empty  empty
    const tiles: TileKind[] = [
      'empty', 'empty', 'empty',
      'spawn', 'path',  'spire',
      'empty', 'empty', 'empty',
    ];

    const g = makeSmall(tiles, { tx: 2, ty: 1 });
    const f = distanceField(g);

    expect(f[tileIndex(g, { tx: 2, ty: 1 })]).toBe(0);
    expect(f[tileIndex(g, { tx: 1, ty: 1 })]).toBe(1);
    expect(f[tileIndex(g, { tx: 0, ty: 1 })]).toBe(2);
  });

  it('does not move diagonally through blocked tiles', () => {
    // Row-major 3x3:
    // empty  rock   empty
    // rock   spire  rock
    // empty  rock   empty
    const tiles: TileKind[] = [
      'empty', 'rock',  'empty',
      'rock',  'spire', 'rock',
      'empty', 'rock',  'empty',
    ];

    const g = makeSmall(tiles);
    const f = distanceField(g);

    expect(f[tileIndex(g, { tx: 1, ty: 1 })]).toBe(0);
    for (let i = 0; i < f.length; i++) {
      if (i !== tileIndex(g, { tx: 1, ty: 1 })) {
        expect(f[i]).toBe(Infinity);
      }
    }
  });

  it('returns all Infinity when the spire is out of bounds', () => {
    const tiles: TileKind[] = [
      'empty', 'empty', 'empty',
      'rock',  'spire', 'empty',
      'empty', 'empty', 'empty',
    ];

    const g = makeSmall(tiles, { tx: 5, ty: 0 });
    const f = distanceField(g);

    expect(f.every((v) => v === Infinity)).toBe(true);
  });

  it('does not mutate the grid', () => {
    const g = makeGrid(5);
    const tilesBefore = [...g.tiles];
    const pathBefore = g.path.map((p) => ({ ...p }));

    distanceField(g);

    expect(g.tiles).toEqual(tilesBefore);
    expect(g.path).toEqual(pathBefore);
  });
});

