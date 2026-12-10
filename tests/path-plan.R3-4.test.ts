import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { generateGrid, planRoute, revealPath, isBuildable, isRouteTile } from '../src/sim/grid';
import { Rng } from '../src/sim/rng';
import type { GridState, TileCoord } from '../src/sim/types';
import GD from '../src/data/game.json';

describe('path-plan R3-4', () => {
  it('route tiles become non-route after reveal', async () => {
    const g: GridState = generateGrid(new Rng(1), { width: GD.gridWidth, height: GD.gridHeight, pathLength: GD.startPathLength, rockDensity: 0.06 });
    expect(planRoute(g, new Rng(1), 10)).toBe(true);
    expect(g.route.length).toBe(10); // non-vacuous: the planned route exists
    const first: TileCoord = g.route[0];
    expect(isRouteTile(g, first)).toBe(true);
    revealPath(g, 1);
    expect(isRouteTile(g, first)).toBe(false);
  });

  it('isBuildable false on route tiles', () => {
    const g = new Game(5);
    for (const t of g.state.grid.route.slice(0, 5)) {
      expect(isBuildable(g.state.grid, t)).toBe(false);
    }
  });
});
