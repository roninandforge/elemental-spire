// @vitest-environment jsdom
// F3-1: rewritten. Proves the 0.1 s target cache both holds and recomputes.
import { describe, it, expect } from 'vitest';
import { makeView } from './render-scene.harness';
import { createEnemy } from '../src/sim/enemies';

function setup() {
  const { view, game } = makeView();
  const grid = game.state.grid;
  let tc: { tx: number; ty: number } | null = null;
  for (let i = 0; i < grid.width * grid.height && !tc; i++) {
    if (grid.tiles[i] === 'empty') tc = { tx: i % grid.width, ty: Math.floor(i / grid.width) };
  }
  const tower = game.placeTower('arc_coil', tc!)!;
  tower.priority = 'first';
  const a = createEnemy(901, 'swarmer', 'fire', 1, grid);
  a.pos = { x: tower.pos.x + 0.5, y: tower.pos.y }; a.alive = true; a.distance = 10;
  const b = createEnemy(902, 'swarmer', 'fire', 1, grid);
  b.pos = { x: tower.pos.x + 1.0, y: tower.pos.y }; b.alive = true; b.distance = 5;
  game.state.enemies.push(a, b);
  return { view: view as any, tower, a, b };
}

describe('render-scene R3-6 target cache', () => {
  it('keeps the cached target inside 0.1 s even when the sim would now pick another', () => {
    const { view, tower, a, b } = setup();
    expect(view.findTarget(tower)).toBe(a);
    b.distance = 50;
    view.time += 0.05;
    expect(view.findTarget(tower)).toBe(a);
  });

  it('recomputes at once when the cached target dies', () => {
    const { view, tower, a, b } = setup();
    expect(view.findTarget(tower)).toBe(a);
    a.alive = false;
    view.time += 0.01;
    expect(view.findTarget(tower)).toBe(b);
  });

  it('recomputes after the 0.1 s window expires', () => {
    const { view, tower, a, b } = setup();
    expect(view.findTarget(tower)).toBe(a);
    b.distance = 50;
    view.time += 0.15;
    expect(view.findTarget(tower)).toBe(b);
  });
});
