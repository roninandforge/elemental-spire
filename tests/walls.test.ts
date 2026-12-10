// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { GameController } from '../src/main';
import { touches, wallFactor, isRouteTile, tileIndex, inBounds, tileCenter } from '../src/sim/grid';
import gameData from '../src/data/game.json';
import type { TileCoord } from '../src/sim/types';

const GD = gameData as { wallCost: number; wallSlow: number };
const all = (g: Game) => Array.from({ length: g.state.grid.width * g.state.grid.height },
  (_, i) => ({ tx: i % g.state.grid.width, ty: Math.floor(i / g.state.grid.width) }));
/** First open tile beside the revealed path, and one with nothing of the path or route nearby. */
const besidePath = (g: Game) => all(g).find((t) => g.canPlaceWall(t).ok)!;
const farTile = (g: Game) => all(g).find((t) => g.state.grid.tiles[tileIndex(g.state.grid, t)] === 'empty'
  && !isRouteTile(g.state.grid, t) && !touches(g.state.grid, t, ['path', 'spawn', 'spire'], true))!;

describe('R2 walls', () => {
  it('builds beside the path for wallCost, never on path, route, rock or far away', () => {
    const g = new Game(1), s = g.state, t = besidePath(g), gold = s.gold;
    expect(g.placeWall(t)).toBe(true);
    expect(s.grid.tiles[tileIndex(s.grid, t)]).toBe('wall');
    expect(s.gold).toBe(gold - GD.wallCost);
    expect(g.canPlaceWall(s.grid.path[3]).ok).toBe(false);
    if (s.grid.route.length) expect(g.canPlaceWall(s.grid.route[0]).ok).toBe(false);
    expect(g.canPlaceWall(farTile(g)).reason).toBe('not next to the path');
    expect(g.canPlace('arc_coil', t).ok).toBe(false);   // a tower can't share the tile
    const rock = all(g).find((r) => s.grid.tiles[tileIndex(s.grid, r)] === 'rock' && touches(s.grid, r, ['path'], true));
    if (rock) expect(g.canPlaceWall(rock).ok).toBe(false);
    const tw = all(g).find((r) => g.canPlaceWall(r).ok)!;
    expect(g.placeTower('arc_coil', tw)).toBeTruthy();
    expect(g.canPlaceWall(tw).ok).toBe(false);   // nor a wall on a tower
    expect(g.sellWall({ tx: s.grid.width + 3, ty: -1 })).toBe(false);
    const poor = new Game(1), open = besidePath(poor);
    poor.state.gold = GD.wallCost - 1;
    expect(poor.canPlaceWall(open)).toEqual({ ok: false, reason: 'not enough gold' });
  });

  it('never changes the route, now or as it grows', () => {
    const a = new Game(3), b = new Game(3), len0 = a.state.grid.path.length;
    a.state.gold = 10000;
    for (const t of all(a)) a.placeWall(t);   // wall every legal tile
    for (let w = 0; w < 6; w++) {
      for (const g of [a, b]) {   // clear a wave: the path grows through revealPath with walls beside it
        g.startWave();
        for (let i = 0; i < 20000 && g.state.phase === 'wave'; i++) {
          for (const e of g.state.enemies) { e.hp = 0; e.alive = false; }
          g.step(1 / 30);
        }
      }
      a.state.gold = 10000;
      for (const t of all(a)) a.placeWall(t);   // and wall the new edges too
      expect(a.state.grid.path).toEqual(b.state.grid.path);
      expect(a.state.grid.route).toEqual(b.state.grid.route);
    }
    expect(a.state.wave).toBe(6);
    expect(a.state.grid.path.length).toBeGreaterThan(len0);   // it really grew under the walls
  });

  it('slows to wallSlow only next to a wall, never stacked', () => {
    const g = new Game(5), grid = g.state.grid;
    const p = grid.path.find((c) => all(g).some((t) => g.canPlaceWall(t).ok && Math.abs(t.tx - c.tx) + Math.abs(t.ty - c.ty) === 1))!;
    expect(wallFactor(grid, tileCenter(p), GD.wallSlow)).toBe(1);
    g.state.gold = 1000;
    const walls = [{ tx: p.tx + 1, ty: p.ty }, { tx: p.tx - 1, ty: p.ty }, { tx: p.tx, ty: p.ty + 1 }, { tx: p.tx, ty: p.ty - 1 }]
      .filter((t: TileCoord) => inBounds(grid, t) && g.placeWall(t));
    expect(walls.length).toBeGreaterThan(0);
    expect(wallFactor(grid, tileCenter(p), GD.wallSlow)).toBe(GD.wallSlow);   // one wall or four: same
    const far = grid.path.find((c) => !touches(grid, c, ['wall']))!;
    expect(wallFactor(grid, tileCenter(far), GD.wallSlow)).toBe(1);
  });

  it('a walled enemy covers wallSlow of the distance', () => {
    const run = (wall: boolean) => {
      const g = new Game(7);
      g.state.gold = 100000;
      if (wall) for (const t of all(g)) g.placeWall(t);
      g.startWave();
      for (let i = 0; i < 40 && !g.state.enemies.length; i++) g.step(1 / 30);
      const e = g.state.enemies[0], d0 = e.distance;
      g.step(1 / 30);
      return e.distance - d0;
    };
    expect(run(true) / run(false)).toBeCloseTo(GD.wallSlow, 5);
  });

  it('selling refunds 70% and frees the tile', () => {
    const g = new Game(2), t = besidePath(g);
    g.placeWall(t);
    const gold = g.state.gold;
    expect(g.sellWall(t)).toBe(true);
    expect(g.state.gold).toBe(gold + Math.floor(GD.wallCost * 0.7));
    expect(g.state.grid.tiles[tileIndex(g.state.grid, t)]).toBe('empty');
    expect(g.sellWall(t)).toBe(false);
  });

  it('key 5 toggles wall mode; a click builds, a second click sells; a tower key leaves it', () => {
    const root = document.createElement('div'), ctrl = new GameController(root, root, 4), g = ctrl.game;
    const t = besidePath(g);
    ctrl.handleKey('5');
    expect(ctrl.wallMode).toBe(true);
    ctrl.handleTileClick(t);
    expect(g.state.grid.tiles[tileIndex(g.state.grid, t)]).toBe('wall');
    ctrl.handleTileClick(t);
    expect(g.state.grid.tiles[tileIndex(g.state.grid, t)]).toBe('empty');
    ctrl.handleKey('1');
    expect([ctrl.wallMode, ctrl.selectedTowerType]).toEqual([false, 'arc_coil']);
  });
});
