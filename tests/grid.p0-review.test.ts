import { describe, it, expect } from 'vitest';
import { Rng } from '../src/sim/rng';
import { generateGrid } from '../src/sim/grid';
import gameData from '../src/data/game.json';

// grid F0-1: the walk could loop back beside the spire (817 of 3000 seeds had 2+ spire-adjacent tiles).
describe('grid flash p0: path touches the spire exactly once', () => {
  it('over 500 seeds, only the last path tile is 4-adjacent to the spire and the length holds', () => {
    for (let seed = 1; seed <= 500; seed++) {
      const g = generateGrid(new Rng(seed), { width: gameData.gridWidth, height: gameData.gridHeight, pathLength: gameData.pathLength, rockDensity: 0.1 });
      const adj = g.path.map((t, i) => (Math.abs(t.tx - g.spire.tx) + Math.abs(t.ty - g.spire.ty) === 1 ? i : -1)).filter((i) => i >= 0);
      expect(adj, `seed ${seed}`).toEqual([g.path.length - 1]);
      expect(g.path.length, `seed ${seed}`).toBe(gameData.pathLength);
    }
  });
});
