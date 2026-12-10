import { Rng } from '../src/sim/rng';
import { generateGrid, flowDirection, distanceField } from '../src/sim/grid';
import type { GridState, TileCoord } from '../src/sim/types';

const CFG = { width: 25, height: 25, pathLength: 34, rockDensity: 0.06 };

function makeGrid(seed: number): GridState {
  return generateGrid(new Rng(seed), CFG);
}

describe('flowDirection (R3-2)', () => {
  it('returns null for out-of-bounds tiles', () => {
    const grid = makeGrid(42);
    expect(flowDirection(grid, { tx: -1, ty: 0 })).toBeNull();
    expect(flowDirection(grid, { tx: CFG.width, ty: 0 })).toBeNull();
  });

  it('returns null for rock tiles (blocked)', () => {
    const grid = makeGrid(42);
    let rock: TileCoord | null = null;
    for (let ty = 0; ty < CFG.height && !rock; ty++) {
      for (let tx = 0; tx < CFG.width && !rock; tx++) {
        if (grid.tiles[ty * CFG.width + tx] === 'rock') rock = { tx, ty };
      }
    }
    expect(rock).not.toBeNull();
    expect(flowDirection(grid, rock!)).toBeNull();
  });

  it('returns a 4-neighbor for a reachable non-spire tile', () => {
    const grid = makeGrid(42);
    const tc = grid.path[0];
    const dir = flowDirection(grid, tc);
    expect(dir).not.toBeNull();
    const dist = Math.abs(dir!.tx - tc.tx) + Math.abs(dir!.ty - tc.ty);
    expect(dist).toBe(1);
  });

  it('the returned neighbor is strictly closer to the spire', () => {
    const grid = makeGrid(42);
    const df = distanceField(grid);
    for (const tc of grid.path) {
      const dir = flowDirection(grid, tc);
      expect(dir).not.toBeNull();
      expect(df[dir!.ty * CFG.width + dir!.tx]).toBe(df[tc.ty * CFG.width + tc.tx] - 1);
    }
  });

  it('returns null for the spire (no closer neighbor)', () => {
    const grid = makeGrid(42);
    expect(flowDirection(grid, grid.spire)).toBeNull();
  });

  it('is deterministic', () => {
    const g1 = makeGrid(7);
    const g2 = makeGrid(7);
    const tc = g1.path[5];
    expect(flowDirection(g1, tc)).toEqual(flowDirection(g2, tc));
  });
});

describe('flowDirection with a precomputed field (smoke review)', () => {
  it('gives the same answer as computing the field per call', () => {
    const grid = makeGrid(42);
    const df = distanceField(grid);
    for (const tc of grid.path) expect(flowDirection(grid, tc, df)).toEqual(flowDirection(grid, tc));
  });
  it('walking the flow from the spawn reaches the spire in exactly df(spawn) steps', () => {
    const grid = makeGrid(42);
    const df = distanceField(grid);
    let tc: TileCoord = grid.path[0];
    let steps = 0;
    while (!(tc.tx === grid.spire.tx && tc.ty === grid.spire.ty)) {
      const nxt = flowDirection(grid, tc, df);
      expect(nxt).not.toBeNull();
      tc = nxt!; steps++;
      expect(steps).toBeLessThanOrEqual(CFG.width * CFG.height);
    }
    expect(steps).toBe(df[grid.path[0].ty * CFG.width + grid.path[0].tx]);
  });
});
