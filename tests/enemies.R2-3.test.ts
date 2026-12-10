import { describe, it, expect } from 'vitest';
import { generateGrid } from '../src/sim/grid';
import { Rng } from '../src/sim/rng';
import { createEnemy, isLeakThreat } from '../src/sim/enemies';

function makeGrid() {
  const rng = new Rng(42);
  return generateGrid(rng, { width: 25, height: 25, pathLength: 34, rockDensity: 0.06 });
}

describe('enemies R2-3 isLeakThreat', () => {
  it('returns false for dead enemies', () => {
    const grid = makeGrid();
    const e = createEnemy(1, 'swarmer', 'lightning', 1, grid);
    e.alive = false;
    e.distance = grid.pathLength;
    expect(isLeakThreat(e, grid)).toBe(false);
  });

  it('returns false when far from path end', () => {
    const grid = makeGrid();
    const e = createEnemy(1, 'swarmer', 'lightning', 1, grid);
    e.distance = 0;
    expect(isLeakThreat(e, grid)).toBe(false);
  });

  it('returns true when within default threshold', () => {
    const grid = makeGrid();
    const e = createEnemy(1, 'swarmer', 'lightning', 1, grid);
    e.distance = grid.pathLength * 0.9;
    expect(isLeakThreat(e, grid)).toBe(true);
  });

  it('honours custom threshold', () => {
    const grid = makeGrid();
    const e = createEnemy(1, 'swarmer', 'lightning', 1, grid);
    e.distance = grid.pathLength * 0.5;
    expect(isLeakThreat(e, grid, 0.6)).toBe(true);
    expect(isLeakThreat(e, grid, 0.4)).toBe(false);
  });

  it('boundary: exactly at threshold returns true', () => {
    const grid = makeGrid();
    const e = createEnemy(1, 'swarmer', 'lightning', 1, grid);
    e.distance = grid.pathLength * (1 - 0.15);
    expect(isLeakThreat(e, grid)).toBe(true);
  });
});
