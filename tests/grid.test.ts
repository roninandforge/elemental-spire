import { Rng } from '../src/sim/rng';
import { generateGrid, tileIndex, inBounds, getTile, tileCenter, worldToTile, positionAt, isBuildable } from '../src/sim/grid';
import type { GridState, TileCoord } from '../src/sim/types';

// ─── Rng Tests ──────────────────────────────────────────────────────────────────

describe('Rng', () => {
  it('is deterministic: same seed yields same sequence', () => {
    const a = new Rng(12345);
    const b = new Rng(12345);
    for (let i = 0; i < 100; i++) {
      expect(a.next()).toBe(b.next());
    }
  });

  it('different seeds yield different sequences', () => {
    const a = new Rng(1);
    const b = new Rng(2);
    let same = 0;
    for (let i = 0; i < 20; i++) {
      if (a.next() === b.next()) same++;
    }
    expect(same).toBeLessThan(5);
  });

  it('next() returns values in [0, 1)', () => {
    const rng = new Rng(42);
    for (let i = 0; i < 1000; i++) {
      const v = rng.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('range(a, b) returns values in [a, b)', () => {
    const rng = new Rng(99);
    for (let i = 0; i < 500; i++) {
      const v = rng.range(2.5, 7.5);
      expect(v).toBeGreaterThanOrEqual(2.5);
      expect(v).toBeLessThan(7.5);
    }
  });

  it('int(a, b) returns integers in [a, b] inclusive', () => {
    const rng = new Rng(7);
    for (let i = 0; i < 500; i++) {
      const v = rng.int(3, 10);
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(3);
      expect(v).toBeLessThanOrEqual(10);
    }
  });

  it('pick returns an element from the array', () => {
    const rng = new Rng(55);
    const arr = ['a', 'b', 'c'];
    for (let i = 0; i < 100; i++) {
      expect(arr).toContain(rng.pick(arr));
    }
  });

  it('chance(p) returns true approximately p fraction of the time', () => {
    const rng = new Rng(2024);
    let trueCount = 0;
    const n = 10000;
    for (let i = 0; i < n; i++) {
      if (rng.chance(0.5)) trueCount++;
    }
    // Should be roughly 50% ± 5%
    expect(trueCount / n).toBeGreaterThan(0.45);
    expect(trueCount / n).toBeLessThan(0.55);
  });

  // ─── shuffle ──────────────────────────────────────────────────────────────

  it('shuffle is deterministic: same seed yields same permutation', () => {
    const a = new Rng(777);
    const b = new Rng(777);
    const arrA = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const arrB = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    a.shuffle(arrA);
    b.shuffle(arrB);
    expect(arrA).toEqual(arrB);
  });

  it('shuffle produces a valid permutation (same elements, different order likely)', () => {
    const rng = new Rng(42);
    const original = [1, 2, 3, 4, 5, 6, 7, 8];
    const arr = [...original];
    rng.shuffle(arr);

    // Same elements
    expect([...arr].sort((a, b) => a - b)).toEqual(original);

    // Very unlikely to be unchanged for 8 elements
    expect(arr).not.toEqual(original);
  });

  it('shuffle returns the same array reference (in-place)', () => {
    const rng = new Rng(1);
    const arr = [1, 2, 3];
    const result = rng.shuffle(arr);
    expect(result).toBe(arr);
  });

  it('shuffle on empty array does not throw', () => {
    const rng = new Rng(1);
    expect(rng.shuffle([])).toEqual([]);
  });

  it('shuffle on single-element array does not throw', () => {
    const rng = new Rng(1);
    expect(rng.shuffle([42])).toEqual([42]);
  });

  // ─── weightedPick ─────────────────────────────────────────────────────────

  it('weightedPick is deterministic: same seed yields same selection', () => {
    const a = new Rng(500);
    const b = new Rng(500);
    const items = ['x', 'y', 'z'];
    const weights = [1, 2, 3];
    for (let i = 0; i < 50; i++) {
      expect(a.weightedPick(items, weights)).toBe(b.weightedPick(items, weights));
    }
  });

  it('weightedPick returns an element from the items array', () => {
    const rng = new Rng(123);
    const items = ['a', 'b', 'c'];
    const weights = [1, 1, 1];
    for (let i = 0; i < 200; i++) {
      expect(items).toContain(rng.weightedPick(items, weights));
    }
  });

  it('weightedPick respects relative weights (statistical check)', () => {
    const rng = new Rng(999);
    const items = ['low', 'mid', 'high'];
    const weights = [1, 3, 6]; // total = 10; expected: 10%, 30%, 60%
    const counts: Record<string, number> = { low: 0, mid: 0, high: 0 };
    const n = 10000;

    for (let i = 0; i < n; i++) {
      counts[rng.weightedPick(items, weights)]++;
    }

    // Allow ±5% tolerance
    expect(counts.low / n).toBeGreaterThan(0.05);
    expect(counts.low / n).toBeLessThan(0.15);
    expect(counts.mid / n).toBeGreaterThan(0.25);
    expect(counts.mid / n).toBeLessThan(0.35);
    expect(counts.high / n).toBeGreaterThan(0.55);
    expect(counts.high / n).toBeLessThan(0.65);
  });

  it('weightedPick with a single item always returns that item', () => {
    const rng = new Rng(1);
    for (let i = 0; i < 20; i++) {
      expect(rng.weightedPick(['only'], [5])).toBe('only');
    }
  });

  it('weightedPick with zero weight for an item never selects it', () => {
    const rng = new Rng(55);
    const items = ['a', 'b'];
    const weights = [1, 0];
    for (let i = 0; i < 200; i++) {
      expect(rng.weightedPick(items, weights)).toBe('a');
    }
  });

  it('weightedPick throws on empty items', () => {
    const rng = new Rng(1);
    expect(() => rng.weightedPick([], [])).toThrow();
  });

  it('weightedPick throws on length mismatch', () => {
    const rng = new Rng(1);
    expect(() => rng.weightedPick(['a', 'b'], [1])).toThrow();
  });

  it('weightedPick throws on all-zero weights', () => {
    const rng = new Rng(1);
    expect(() => rng.weightedPick(['a', 'b'], [0, 0])).toThrow();
  });

  it('weightedPick throws on negative weights', () => {
    const rng = new Rng(1);
    expect(() => rng.weightedPick(['a', 'b'], [-1, 2])).toThrow();
  });

  // ─── getState / setState ──────────────────────────────────────────────────

  it('getState returns the current internal state', () => {
    const rng = new Rng(12345);
    const s0 = rng.getState();
    expect(typeof s0).toBe('number');

    // Advance the state
    rng.next();
    const s1 = rng.getState();
    expect(s1).not.toBe(s0);
  });

  it('setState restores the RNG to a previous point in its sequence', () => {
    const rng = new Rng(42);

    // Generate a few values and save state
    const v0 = rng.next();
    const savedState = rng.getState();
    const v1 = rng.next();
    const v2 = rng.next();

    // Restore and verify we get the same subsequent values
    rng.setState(savedState);
    expect(rng.next()).toBe(v1);
    expect(rng.next()).toBe(v2);

    // And the first value is different (we are past v0 now)
    expect(rng.next()).not.toBe(v0);
  });

  it('getState/setState enables save-and-resume across Rng instances', () => {
    const rng1 = new Rng(777);
    // Advance some
    for (let i = 0; i < 10; i++) rng1.next();
    const savedState = rng1.getState();

    // Create a new Rng with a different seed, then restore
    const rng2 = new Rng(999);
    rng2.setState(savedState);

    // Both should now produce identical sequences
    for (let i = 0; i < 50; i++) {
      expect(rng1.next()).toBe(rng2.next());
    }
  });

  it('setState with a float truncates to integer (|0 semantics)', () => {
    const rng = new Rng(1);
    rng.setState(42.9);
    const expected = new Rng(0);
    expected.setState(42);
    for (let i = 0; i < 10; i++) {
      expect(rng.next()).toBe(expected.next());
    }
  });
});

// ─── Grid Generation Tests ──────────────────────────────────────────────────────

const CFG = { width: 25, height: 25, pathLength: 34, rockDensity: 0.06 };

function makeGrid(seed: number): GridState {
  const rng = new Rng(seed);
  return generateGrid(rng, CFG);
}

describe('generateGrid', () => {
  it('is deterministic: same seed produces identical grids', () => {
    const g1 = makeGrid(42);
    const g2 = makeGrid(42);

    expect(g1.tiles).toEqual(g2.tiles);
    expect(g1.path).toEqual(g2.path);
    expect(g1.waypoints).toEqual(g2.waypoints);
    expect(g1.cumulative).toEqual(g2.cumulative);
    expect(g1.pathLength).toBeCloseTo(g2.pathLength);
    expect(g1.spire).toEqual(g2.spire);
  });

  it('different seeds produce different grids', () => {
    const g1 = makeGrid(1);
    const g2 = makeGrid(999);
    // Very unlikely to be identical
    expect(g1.tiles).not.toEqual(g2.tiles);
  });

  it('places the spire at the centre tile and marks it "spire"', () => {
    const grid = makeGrid(123);
    const expectedTx = Math.floor(CFG.width / 2);
    const expectedTy = Math.floor(CFG.height / 2);

    expect(grid.spire).toEqual({ tx: expectedTx, ty: expectedTy });
    expect(grid.tiles[expectedTy * CFG.width + expectedTx]).toBe('spire');
  });

  it('path is 4-connected (consecutive tiles are adjacent)', () => {
    const grid = makeGrid(77);
    for (let i = 1; i < grid.path.length; i++) {
      const a = grid.path[i - 1];
      const b = grid.path[i];
      const dist = Math.abs(a.tx - b.tx) + Math.abs(a.ty - b.ty);
      expect(dist).toBe(1);
    }
  });

  it('path has no repeated tiles', () => {
    const grid = makeGrid(55);
    const seen = new Set<string>();
    for (const tc of grid.path) {
      const key = `${tc.tx},${tc.ty}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
    }
  });

  it('last path tile is 4-adjacent to the spire', () => {
    const grid = makeGrid(314);
    const last = grid.path[grid.path.length - 1];
    const dist = Math.abs(last.tx - grid.spire.tx) + Math.abs(last.ty - grid.spire.ty);
    expect(dist).toBe(1);
  });

  it('no two non-consecutive path tiles are 4-adjacent', () => {
    const grid = makeGrid(271);
    for (let i = 0; i < grid.path.length; i++) {
      for (let j = i + 2; j < grid.path.length; j++) {
        const dist = Math.abs(grid.path[i].tx - grid.path[j].tx) + Math.abs(grid.path[i].ty - grid.path[j].ty);
        expect(dist).not.toBe(1);
      }
    }
  });

  it('no path tile is on the border row or column', () => {
    const grid = makeGrid(88);
    for (const tc of grid.path) {
      expect(tc.tx).toBeGreaterThanOrEqual(1);
      expect(tc.tx).toBeLessThan(CFG.width - 1);
      expect(tc.ty).toBeGreaterThanOrEqual(1);
      expect(tc.ty).toBeLessThan(CFG.height - 1);
    }
  });

  it('spawn tile is marked "spawn" in the tiles array', () => {
    const grid = makeGrid(200);
    const spawn = grid.path[0];
    expect(grid.tiles[spawn.ty * CFG.width + spawn.tx]).toBe('spawn');
  });

  it('other path tiles are marked "path"', () => {
    const grid = makeGrid(201);
    for (let i = 1; i < grid.path.length; i++) {
      const tc = grid.path[i];
      expect(grid.tiles[tc.ty * CFG.width + tc.tx]).toBe('path');
    }
  });

  it('rocks are never placed on or 4-adjacent to path or spire tiles', () => {
    const grid = makeGrid(500);

    // Build set of forbidden positions (path tiles + spire and their 4-neighbors)
    const forbidden = new Set<string>();
    const dirs = [
      { dx: 0, dy: -1 }, { dx: 1, dy: 0 },
      { dx: 0, dy: 1 }, { dx: -1, dy: 0 },
    ];

    const addArea = (tc: TileCoord) => {
      forbidden.add(`${tc.tx},${tc.ty}`);
      for (const d of dirs) {
        forbidden.add(`${tc.tx + d.dx},${tc.ty + d.dy}`);
      }
    };

    addArea(grid.spire);
    for (const tc of grid.path) {
      addArea(tc);
    }

    // Check all rock tiles
    for (let ty = 0; ty < CFG.height; ty++) {
      for (let tx = 0; tx < CFG.width; tx++) {
        if (grid.tiles[ty * CFG.width + tx] === 'rock') {
          expect(forbidden.has(`${tx},${ty}`)).toBe(false);
        }
      }
    }
  });

  it('waypoints end at the spire centre', () => {
    const grid = makeGrid(600);
    const lastWp = grid.waypoints[grid.waypoints.length - 1];
    expect(lastWp.x).toBeCloseTo(grid.spire.tx + 0.5);
    expect(lastWp.y).toBeCloseTo(grid.spire.ty + 0.5);
  });

  it('cumulative distances are monotonically increasing', () => {
    const grid = makeGrid(601);
    for (let i = 1; i < grid.cumulative.length; i++) {
      expect(grid.cumulative[i]).toBeGreaterThan(grid.cumulative[i - 1]);
    }
  });

  it('pathLength equals the last cumulative value', () => {
    const grid = makeGrid(602);
    expect(grid.pathLength).toBeCloseTo(grid.cumulative[grid.cumulative.length - 1]);
  });

  it('waypoints count equals path length + 1 (including spire)', () => {
    const grid = makeGrid(603);
    expect(grid.waypoints.length).toBe(grid.path.length + 1);
  });
});

// ─── Helper Function Tests ──────────────────────────────────────────────────────

describe('tileIndex', () => {
  it('computes correct row-major index', () => {
    const grid = makeGrid(10);
    expect(tileIndex(grid, { tx: 0, ty: 0 })).toBe(0);
    expect(tileIndex(grid, { tx: 1, ty: 0 })).toBe(1);
    expect(tileIndex(grid, { tx: 0, ty: 1 })).toBe(CFG.width);
    expect(tileIndex(grid, { tx: CFG.width - 1, ty: CFG.height - 1 })).toBe(CFG.width * CFG.height - 1);
  });
});

describe('inBounds', () => {
  it('returns true for valid tiles and false for out-of-bounds', () => {
    const grid = makeGrid(10);
    expect(inBounds(grid, { tx: 0, ty: 0 })).toBe(true);
    expect(inBounds(grid, { tx: CFG.width - 1, ty: CFG.height - 1 })).toBe(true);
    expect(inBounds(grid, { tx: -1, ty: 0 })).toBe(false);
    expect(inBounds(grid, { tx: 0, ty: -1 })).toBe(false);
    expect(inBounds(grid, { tx: CFG.width, ty: 0 })).toBe(false);
    expect(inBounds(grid, { tx: 0, ty: CFG.height })).toBe(false);
  });
});

describe('getTile', () => {
  it('returns the correct tile kind', () => {
    const grid = makeGrid(10);
    expect(getTile(grid, grid.spire)).toBe('spire');
    expect(getTile(grid, grid.path[0])).toBe('spawn');
  });

  it('returns "empty" for out-of-bounds coordinates', () => {
    const grid = makeGrid(10);
    expect(getTile(grid, { tx: -5, ty: 0 })).toBe('empty');
    expect(getTile(grid, { tx: 0, ty: -5 })).toBe('empty');
  });
});

describe('tileCenter', () => {
  it('returns the centre of a tile in world space', () => {
    expect(tileCenter({ tx: 0, ty: 0 })).toEqual({ x: 0.5, y: 0.5 });
    expect(tileCenter({ tx: 3, ty: 7 })).toEqual({ x: 3.5, y: 7.5 });
  });
});

describe('worldToTile', () => {
  it('converts world position to tile coordinates', () => {
    const grid = makeGrid(10);
    expect(worldToTile(grid, { x: 0.5, y: 0.5 })).toEqual({ tx: 0, ty: 0 });
    expect(worldToTile(grid, { x: 3.9, y: 7.1 })).toEqual({ tx: 3, ty: 7 });
  });

  it('returns null for out-of-bounds positions', () => {
    const grid = makeGrid(10);
    expect(worldToTile(grid, { x: -0.1, y: 0.5 })).toBeNull();
    expect(worldToTile(grid, { x: CFG.width + 0.1, y: 0.5 })).toBeNull();
    expect(worldToTile(grid, { x: 0.5, y: -0.1 })).toBeNull();
    expect(worldToTile(grid, { x: 0.5, y: CFG.height + 0.1 })).toBeNull();
  });
});

describe('positionAt', () => {
  it('returns the first waypoint at distance 0', () => {
    const grid = makeGrid(300);
    const pos = positionAt(grid, 0);
    expect(pos.x).toBeCloseTo(grid.waypoints[0].x);
    expect(pos.y).toBeCloseTo(grid.waypoints[0].y);
  });

  it('returns the last waypoint (spire centre) at distance = pathLength', () => {
    const grid = makeGrid(300);
    const pos = positionAt(grid, grid.pathLength);
    expect(pos.x).toBeCloseTo(grid.waypoints[grid.waypoints.length - 1].x);
    expect(pos.y).toBeCloseTo(grid.waypoints[grid.waypoints.length - 1].y);
  });

  it('clamps negative distances to the start', () => {
    const grid = makeGrid(300);
    const pos = positionAt(grid, -10);
    expect(pos.x).toBeCloseTo(grid.waypoints[0].x);
    expect(pos.y).toBeCloseTo(grid.waypoints[0].y);
  });

  it('clamps distances beyond pathLength to the end', () => {
    const grid = makeGrid(300);
    const pos = positionAt(grid, grid.pathLength + 100);
    expect(pos.x).toBeCloseTo(grid.waypoints[grid.waypoints.length - 1].x);
    expect(pos.y).toBeCloseTo(grid.waypoints[grid.waypoints.length - 1].y);
  });

  it('interpolates linearly between waypoints', () => {
    const grid = makeGrid(300);

    // At distance 0.5, we should be halfway between waypoints[0] and waypoints[1]
    const pos = positionAt(grid, 0.5);
    const expectedX = (grid.waypoints[0].x + grid.waypoints[1].x) / 2;
    const expectedY = (grid.waypoints[0].y + grid.waypoints[1].y) / 2;
    expect(pos.x).toBeCloseTo(expectedX);
    expect(pos.y).toBeCloseTo(expectedY);

    // At distance 1.5, halfway between waypoints[1] and waypoints[2]
    const pos2 = positionAt(grid, 1.5);
    const expectedX2 = (grid.waypoints[1].x + grid.waypoints[2].x) / 2;
    const expectedY2 = (grid.waypoints[1].y + grid.waypoints[2].y) / 2;
    expect(pos2.x).toBeCloseTo(expectedX2);
    expect(pos2.y).toBeCloseTo(expectedY2);
  });

  it('returns exact waypoint positions at integer distances', () => {
    const grid = makeGrid(300);

    // At distance 1, should be exactly at waypoints[1]
    const pos = positionAt(grid, 1);
    expect(pos.x).toBeCloseTo(grid.waypoints[1].x);
    expect(pos.y).toBeCloseTo(grid.waypoints[1].y);

    // At distance 2, should be exactly at waypoints[2]
    const pos2 = positionAt(grid, 2);
    expect(pos2.x).toBeCloseTo(grid.waypoints[2].x);
    expect(pos2.y).toBeCloseTo(grid.waypoints[2].y);
  });

  it('position is monotonically moving (distance increases along path)', () => {
    const grid = makeGrid(300);

    // Sample several points and verify they are distinct
    const samples: { x: number; y: number }[] = [];
    for (let d = 0; d <= grid.pathLength; d += 1) {
      samples.push(positionAt(grid, d));
    }

    // Each consecutive pair should be exactly 1 unit apart (since each segment is 1 tile)
    for (let i = 1; i < samples.length; i++) {
      const dx = samples[i].x - samples[i - 1].x;
      const dy = samples[i].y - samples[i - 1].y;
      expect(Math.sqrt(dx * dx + dy * dy)).toBeCloseTo(1);
    }
  });
});

describe('isBuildable', () => {
  it('returns true only for empty tiles', () => {
    const grid = makeGrid(400);

    // Spire is not buildable
    expect(isBuildable(grid, grid.spire)).toBe(false);

    // Path tiles are not buildable
    for (const tc of grid.path) {
      expect(isBuildable(grid, tc)).toBe(false);
    }

    // Find an empty tile and verify it is buildable
    let foundEmpty = false;
    for (let ty = 0; ty < CFG.height && !foundEmpty; ty++) {
      for (let tx = 0; tx < CFG.width && !foundEmpty; tx++) {
        if (grid.tiles[ty * CFG.width + tx] === 'empty') {
          expect(isBuildable(grid, { tx, ty })).toBe(true);
          foundEmpty = true;
        }
      }
    }
    expect(foundEmpty).toBe(true);

    // Out of bounds is not buildable
    expect(isBuildable(grid, { tx: -1, ty: 0 })).toBe(false);
    expect(isBuildable(grid, { tx: CFG.width, ty: 0 })).toBe(false);
  });

  it('rock tiles are not buildable', () => {
    const grid = makeGrid(401);

    let foundRock = false;
    for (let ty = 0; ty < CFG.height && !foundRock; ty++) {
      for (let tx = 0; tx < CFG.width && !foundRock; tx++) {
        if (grid.tiles[ty * CFG.width + tx] === 'rock') {
          expect(isBuildable(grid, { tx, ty })).toBe(false);
          foundRock = true;
        }
      }
    }
    // With 6% density on a 25x25 grid, there should be rocks
    expect(foundRock).toBe(true);
  });
});

// ─── Multiple Seeds Stress Test ─────────────────────────────────────────────────

describe('multiple seeds (stress)', () => {
  it('generates valid grids for a range of seeds', () => {
    const seeds = [1, 2, 3, 7, 42, 99, 100, 500, 1000, 4242, 9999];

    for (const seed of seeds) {
      const grid = makeGrid(seed);

      // Spire at centre
      expect(grid.spire).toEqual({ tx: 12, ty: 12 });
      expect(grid.tiles[12 * 25 + 12]).toBe('spire');

      // Path connectivity
      for (let i = 1; i < grid.path.length; i++) {
        const dist = Math.abs(grid.path[i].tx - grid.path[i - 1].tx) +
                     Math.abs(grid.path[i].ty - grid.path[i - 1].ty);
        expect(dist).toBe(1);
      }

      // Last tile adjacent to spire
      const last = grid.path[grid.path.length - 1];
      expect(Math.abs(last.tx - 12) + Math.abs(last.ty - 12)).toBe(1);

      // No border tiles in path
      for (const tc of grid.path) {
        expect(tc.tx).toBeGreaterThanOrEqual(1);
        expect(tc.tx).toBeLessThan(24);
        expect(tc.ty).toBeGreaterThanOrEqual(1);
        expect(tc.ty).toBeLessThan(24);
      }

      // No non-consecutive adjacency
      for (let i = 0; i < grid.path.length; i++) {
        for (let j = i + 2; j < grid.path.length; j++) {
          const dist = Math.abs(grid.path[i].tx - grid.path[j].tx) +
                       Math.abs(grid.path[i].ty - grid.path[j].ty);
          expect(dist).not.toBe(1);
        }
      }

      // positionAt endpoints
      const start = positionAt(grid, 0);
      expect(start.x).toBeCloseTo(grid.waypoints[0].x);
      const end = positionAt(grid, grid.pathLength);
      expect(end.x).toBeCloseTo(12.5);
      expect(end.y).toBeCloseTo(12.5);
    }
  });
});
