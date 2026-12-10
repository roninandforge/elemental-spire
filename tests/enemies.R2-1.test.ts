import { describe, it, expect } from 'vitest';
import { generateGrid } from '../src/sim/grid';
import { Rng } from '../src/sim/rng';
import { createEnemy, enemyStatuses } from '../src/sim/enemies';

function makeGrid() {
  const rng = new Rng(42);
  return generateGrid(rng, { width: 25, height: 25, pathLength: 34, rockDensity: 0.06 });
}

describe('enemies R2-1 enemyStatuses', () => {
  it('returns empty when no statuses active', () => {
    const grid = makeGrid();
    const e = createEnemy(1, 'swarmer', 'fire', 1, grid);
    expect(enemyStatuses(e, 0)).toEqual([]);
  });

  it('reports slow when slowUntil > now', () => {
    const grid = makeGrid();
    const e = createEnemy(1, 'swarmer', 'fire', 1, grid);
    e.slowFactor = 0.4;
    e.slowUntil = 5;
    expect(enemyStatuses(e, 0)).toEqual(['slow']);
    expect(enemyStatuses(e, 5)).toEqual([]);
  });

  it('reports burn when burnUntil > now', () => {
    const grid = makeGrid();
    const e = createEnemy(1, 'swarmer', 'fire', 1, grid);
    e.burnDps = 3;
    e.burnUntil = 2;
    expect(enemyStatuses(e, 0)).toEqual(['burn']);
    expect(enemyStatuses(e, 2)).toEqual([]);
  });

  it('reports shred when shred > 0', () => {
    const grid = makeGrid();
    const e = createEnemy(1, 'swarmer', 'fire', 1, grid);
    e.shred = 2;
    expect(enemyStatuses(e, 0)).toEqual(['shred']);
  });

  it('combines multiple active statuses', () => {
    const grid = makeGrid();
    const e = createEnemy(1, 'swarmer', 'fire', 1, grid);
    e.slowFactor = 0.4;
    e.slowUntil = 5;
    e.burnDps = 3;
    e.burnUntil = 5;
    e.shred = 1;
    expect(enemyStatuses(e, 0)).toEqual(['slow', 'burn', 'shred']);
  });
});

describe('enemyStatuses hides a zero-dps burn (phase review)', () => {
  it('burnUntil in the future but burnDps 0 is not a burn', async () => {
    const { generateGrid } = await import('../src/sim/grid');
    const { Rng } = await import('../src/sim/rng');
    const { createEnemy, enemyStatuses } = await import('../src/sim/enemies');
    const grid = generateGrid(new Rng(42), { width: 25, height: 25, pathLength: 34, rockDensity: 0.06 });
    const e = createEnemy(1, 'swarmer', 'fire', 1, grid);
    e.burnUntil = 10; e.burnDps = 0;
    expect(enemyStatuses(e, 1)).not.toContain('burn');
    e.burnDps = 3;
    expect(enemyStatuses(e, 1)).toContain('burn');
  });
});

