import { describe, it, expect } from 'vitest';
import { generateGrid } from '../src/sim/grid';
import { Rng } from '../src/sim/rng';
import {
  createEnemy,
  currentSpeed,
  moveEnemy,
  enemiesInRange,
  selectTarget,
  predictPosition,
} from '../src/sim/enemies';

function makeGrid() {
  const rng = new Rng(42);
  return generateGrid(rng, { width: 25, height: 25, pathLength: 34, rockDensity: 0.06 });
}

describe('enemies', () => {
  it('createEnemy uses base stats and multiplies hp', () => {
    const grid = makeGrid();
    const e = createEnemy(1, 'brute', 'fire', 2, grid);
    expect(e.hp).toBe(140 * 2);
    expect(e.maxHp).toBe(140 * 2);
    expect(e.baseSpeed).toBe(0.9);
    expect(e.armor).toBe(3);
    expect(e.distance).toBe(0);
    expect(e.alive).toBe(true);
    expect(e.leaked).toBe(false);
    expect(e.slowFactor).toBe(1);
  });

  it('moveEnemy advances distance and pos', () => {
    const grid = makeGrid();
    const e = createEnemy(1, 'runner', 'ice', 1, grid);
    const startDist = e.distance;
    moveEnemy(e, 0.5, 0, grid);
    expect(e.distance).toBeGreaterThan(startDist);
    expect(e.pos).toBeDefined();
  });

  it('moveEnemy respects slow', () => {
    const grid = makeGrid();
    const e = createEnemy(1, 'runner', 'ice', 1, grid);
    e.slowFactor = 0.4;
    e.slowUntil = 10;
    moveEnemy(e, 1, 0, grid);
    const slowedDist = e.distance;
    const e2 = createEnemy(2, 'runner', 'ice', 1, grid);
    moveEnemy(e2, 1, 0, grid);
    expect(slowedDist).toBeLessThan(e2.distance);
  });

  it('moveEnemy marks leak at path end', () => {
    const grid = makeGrid();
    const e = createEnemy(1, 'swarmer', 'lightning', 1, grid);
    e.distance = grid.pathLength - 0.1;
    moveEnemy(e, 10, 0, grid);
    expect(e.leaked).toBe(true);
    expect(e.alive).toBe(false);
    expect(e.distance).toBe(grid.pathLength);
  });

  it('enemiesInRange returns alive only within radius', () => {
    const grid = makeGrid();
    const e1 = createEnemy(1, 'swarmer', 'lightning', 1, grid);
    const e2 = createEnemy(2, 'swarmer', 'lightning', 1, grid);
    e2.alive = false;
    const center = { x: e1.pos.x, y: e1.pos.y };
    const res = enemiesInRange([e1, e2], center, 5);
    expect(res).toHaveLength(1);
    expect(res[0].id).toBe(1);
  });

  it('selectTarget first = greatest distance', () => {
    const grid = makeGrid();
    const e1 = createEnemy(1, 'swarmer', 'lightning', 1, grid);
    const e2 = createEnemy(2, 'swarmer', 'lightning', 1, grid);
    e1.distance = 5;
    e2.distance = 10;
    e1.pos = { x: 0, y: 0 };
    e2.pos = { x: 0, y: 0 };
    const t = selectTarget([e1, e2], { x: 0, y: 0 }, 100, 'first');
    expect(t?.id).toBe(2);
  });

  it('selectTarget last = least distance', () => {
    const grid = makeGrid();
    const e1 = createEnemy(1, 'swarmer', 'lightning', 1, grid);
    const e2 = createEnemy(2, 'swarmer', 'lightning', 1, grid);
    e1.distance = 5;
    e2.distance = 10;
    e1.pos = { x: 0, y: 0 };
    e2.pos = { x: 0, y: 0 };
    const t = selectTarget([e1, e2], { x: 0, y: 0 }, 100, 'last');
    expect(t?.id).toBe(1);
  });

  it('selectTarget strongest = highest hp', () => {
    const grid = makeGrid();
    const e1 = createEnemy(1, 'swarmer', 'lightning', 1, grid);
    const e2 = createEnemy(2, 'swarmer', 'lightning', 1, grid);
    e1.hp = 10;
    e2.hp = 30;
    e1.pos = { x: 0, y: 0 };
    e2.pos = { x: 0, y: 0 };
    const t = selectTarget([e1, e2], { x: 0, y: 0 }, 100, 'strongest');
    expect(t?.id).toBe(2);
  });

  it('selectTarget weakest = lowest hp', () => {
    const grid = makeGrid();
    const e1 = createEnemy(1, 'swarmer', 'lightning', 1, grid);
    const e2 = createEnemy(2, 'swarmer', 'lightning', 1, grid);
    e1.hp = 10;
    e2.hp = 30;
    e1.pos = { x: 0, y: 0 };
    e2.pos = { x: 0, y: 0 };
    const t = selectTarget([e1, e2], { x: 0, y: 0 }, 100, 'weakest');
    expect(t?.id).toBe(1);
  });

  it('selectTarget closest = nearest to center', () => {
    const grid = makeGrid();
    const e1 = createEnemy(1, 'swarmer', 'lightning', 1, grid);
    const e2 = createEnemy(2, 'swarmer', 'lightning', 1, grid);
    e1.pos = { x: 0, y: 0 };
    e2.pos = { x: 10, y: 0 };
    const t = selectTarget([e1, e2], { x: 0, y: 0 }, 100, 'closest');
    expect(t?.id).toBe(1);
  });

  it('selectTarget ignores dead and honours minRange', () => {
    const grid = makeGrid();
    const e1 = createEnemy(1, 'swarmer', 'lightning', 1, grid);
    const e2 = createEnemy(2, 'swarmer', 'lightning', 1, grid);
    e1.pos = { x: 0, y: 0 };
    e2.pos = { x: 5, y: 0 };
    e1.alive = false;
    const t = selectTarget([e1, e2], { x: 0, y: 0 }, 100, 'closest', 3);
    expect(t?.id).toBe(2);
  });

  it('selectTarget tie breaks by lowest id', () => {
    const grid = makeGrid();
    const e1 = createEnemy(2, 'swarmer', 'lightning', 1, grid);
    const e2 = createEnemy(1, 'swarmer', 'lightning', 1, grid);
    e1.pos = { x: 0, y: 0 };
    e2.pos = { x: 0, y: 0 };
    e1.distance = 5;
    e2.distance = 5;
    const t = selectTarget([e1, e2], { x: 0, y: 0 }, 100, 'first');
    expect(t?.id).toBe(1);
  });

  it('predictPosition clamps to path end', () => {
    const grid = makeGrid();
    const e = createEnemy(1, 'runner', 'ice', 1, grid);
    e.distance = grid.pathLength - 1;
    const p = predictPosition(e, grid, 1000, 0);
    // should be at end
    const end = grid.waypoints[grid.waypoints.length - 1];
    expect(p.x).toBeCloseTo(end.x, 5);
    expect(p.y).toBeCloseTo(end.y, 5);
  });

  it('minRange alone excludes a live enemy that is too close (phase review)', () => {
    const grid = makeGrid();
    const near = createEnemy(1, 'swarmer', 'fire', 1, grid);
    const far = createEnemy(2, 'swarmer', 'fire', 1, grid);
    near.pos = { x: 1, y: 0 };
    far.pos = { x: 4, y: 0 };
    expect(selectTarget([near, far], { x: 0, y: 0 }, 10, 'closest', 2)?.id).toBe(2);
    expect(selectTarget([near, far], { x: 0, y: 0 }, 10, 'closest', 0)?.id).toBe(1);
    expect(selectTarget([near], { x: 0, y: 0 }, 10, 'closest', 2)).toBeNull();
  });

  it('a dead enemy is ignored even when it is the best match (phase review)', () => {
    const grid = makeGrid();
    const dead = createEnemy(1, 'brute', 'fire', 5, grid);
    const live = createEnemy(2, 'swarmer', 'fire', 1, grid);
    dead.pos = live.pos = { x: 1, y: 0 };
    dead.alive = false;
    expect(selectTarget([dead, live], { x: 0, y: 0 }, 10, 'strongest')?.id).toBe(2);
  });

  it('ties break by lowest id for every priority, whatever the input order (phase review)', () => {
    const grid = makeGrid();
    for (const p of ['first', 'last', 'strongest', 'weakest', 'closest'] as const) {
      const a = createEnemy(7, 'swarmer', 'fire', 1, grid);
      const b = createEnemy(3, 'swarmer', 'fire', 1, grid);
      const c = createEnemy(5, 'swarmer', 'fire', 1, grid);
      for (const e of [a, b, c]) { e.pos = { x: 2, y: 0 }; e.distance = 4; }
      expect(selectTarget([a, b, c], { x: 0, y: 0 }, 10, p)?.id).toBe(3);
      expect(selectTarget([c, a, b], { x: 0, y: 0 }, 10, p)?.id).toBe(3);
    }
  });

  it('an enemy exactly at range is included (phase review)', () => {
    const grid = makeGrid();
    const e = createEnemy(1, 'swarmer', 'fire', 1, grid);
    e.pos = { x: 3, y: 4 };
    expect(selectTarget([e], { x: 0, y: 0 }, 5, 'first')?.id).toBe(1);
  });
});

