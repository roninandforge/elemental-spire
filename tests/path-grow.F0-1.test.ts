import { describe, it, expect } from 'vitest';
import { generateGrid, growPath } from '../src/sim/grid';
import { Rng } from '../src/sim/rng';

describe('path-grow F0-1 regression', () => {
  it('growPath returns >0 and increases path.length by the returned amount', () => {
    const rng = new Rng(7);
    const grid = generateGrid(rng, { width: 25, height: 25, pathLength: 14, rockDensity: 0.06 });
    const blocked = new Set<number>();
    const before = grid.path.length;
    const added = growPath(grid, new Rng(1), 3, blocked);
    expect(added).toBeGreaterThan(0);
    expect(grid.path.length).toBe(before + added);
  });
});
