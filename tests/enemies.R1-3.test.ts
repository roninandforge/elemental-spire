import { describe, it, expect } from 'vitest';
import { generateGrid } from '../src/sim/grid';
import { positionAt } from '../src/sim/grid';
import { Rng } from '../src/sim/rng';
import { createEnemy, predictPosition } from '../src/sim/enemies';

function makeGrid() {
  const rng = new Rng(42);
  return generateGrid(rng, { width: 25, height: 25, pathLength: 34, rockDensity: 0.06 });
}

describe('enemies R1-3 predictPosition slow split', () => {
  it('uses slowFactor then base speed when slow expires mid-horizon', () => {
    const grid = makeGrid();
    const e = createEnemy(1, 'runner', 'ice', 1, grid);
    e.distance = 0;
    e.slowFactor = 0.4;
    e.slowUntil = 2;
    const p = predictPosition(e, grid, 5, 0);
    const end = positionAt(grid, 10.64);
    expect(p.x).toBeCloseTo(end.x, 5);
    expect(p.y).toBeCloseTo(end.y, 5);
  });
});
