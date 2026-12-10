// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { Game } from '../src/sim/game';
import { GameController } from '../src/main';
import { touches, tileIndex } from '../src/sim/grid';
import gameData from '../src/data/game.json';
import type { TileCoord } from '../src/sim/types';

const GD = gameData as { wallCost: number; wallSlow: number };
const all = (g: Game) => Array.from({ length: g.state.grid.width * g.state.grid.height },
  (_, i) => ({ tx: i % g.state.grid.width, ty: Math.floor(i / g.state.grid.width) }));
const besidePath = (g: Game) => all(g).find((t) => g.canPlaceWall(t).ok)!;
const farTile = (g: Game) => all(g).find((t) => g.state.grid.tiles[tileIndex(g.state.grid, t)] === 'empty'
  && !touches(g.state.grid, t, ['path', 'spawn', 'spire'], true))!;

function makeCtrl(seed = 4) {
  const root = document.createElement('div');
  const ctrl = new GameController(root, root, seed);
  const showWallHint = vi.fn();
  ctrl.inject(null, null, { showWallHint, setPickedTower: vi.fn(), setWallMode: vi.fn(), setSelectedTower: vi.fn(), setWallCursor: vi.fn() } as any);
  ctrl.setWallMode(true);
  return { ctrl, showWallHint };
}

describe('R2 walls R1-3: failed wall placement shows a hint', () => {
  it('shows "not next to the path" for a far tile', () => {
    const { ctrl, showWallHint } = makeCtrl();
    ctrl.handleTileClick(farTile(ctrl.game));
    expect(showWallHint).toHaveBeenCalledWith('not next to the path');
  });

  it('shows "not enough gold" when broke', () => {
    const { ctrl, showWallHint } = makeCtrl();
    const open = besidePath(ctrl.game);
    ctrl.game.state.gold = GD.wallCost - 1;
    ctrl.handleTileClick(open);
    expect(showWallHint).toHaveBeenCalledWith('not enough gold');
  });

  it('shows "not buildable" on a path tile', () => {
    const { ctrl, showWallHint } = makeCtrl();
    ctrl.handleTileClick(ctrl.game.state.grid.path[3]);
    expect(showWallHint).toHaveBeenCalledWith('not buildable');
  });

  it('does not hint on a successful build', () => {
    const { ctrl, showWallHint } = makeCtrl();
    const open = besidePath(ctrl.game);
    ctrl.game.state.gold = 1000;
    ctrl.handleTileClick(open);
    expect(showWallHint).not.toHaveBeenCalled();
    expect(ctrl.game.state.grid.tiles[tileIndex(ctrl.game.state.grid, open)]).toBe('wall');
  });

  it('does not hint when selling an existing wall', () => {
    const { ctrl, showWallHint } = makeCtrl();
    const open = besidePath(ctrl.game);
    ctrl.game.state.gold = 1000;
    ctrl.game.placeWall(open);
    showWallHint.mockClear();
    ctrl.handleTileClick(open);
    expect(showWallHint).not.toHaveBeenCalled();
    expect(ctrl.game.state.grid.tiles[tileIndex(ctrl.game.state.grid, open)]).toBe('empty');
  });
});
