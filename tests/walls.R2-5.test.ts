// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { GameController } from '../src/main';
import { Hud } from '../src/ui/hud';
import gameData from '../src/data/game.json';
import towersData from '../src/data/towers.json';

const cost = (gameData as { wallCost: number }).wallCost, refund = Math.floor(cost * (towersData as { sellRefund: number }).sellRefund);

function rig() {
  const root = document.createElement('div'), ctrl = new GameController(root, root, 1), g = ctrl.game;
  ctrl.inject(null, null, new Hud(root, g, {} as any));
  const { width: w, height: h } = g.state.grid;
  const t = Array.from({ length: w * h }, (_, i) => ({ tx: i % w, ty: Math.floor(i / w) })).find((c) => g.canPlaceWall(c).ok)!;
  return { ctrl, g, t, btn: () => root.querySelector('#wall-btn')!.innerHTML };
}

describe('R2-5 wall button says what a click does', () => {
  it('build over open ground, sell over a wall, and flips on the click itself', () => {
    const { ctrl, t, btn } = rig();
    ctrl.setWallMode(true);
    ctrl.handleMouseMove(t);
    expect(btn()).toContain(`${cost}<br>`); expect(btn()).toContain('click to build');
    ctrl.handleTileClick(t);   // builds: the same tile now sells
    expect(btn()).toContain(`${refund}<br>`); expect(btn()).toContain('click to sell');
    ctrl.handleTileClick(t);   // sells: back to build
    expect(btn()).toContain('click to build');
  });

  it('leaving wall mode drops back to the plain label, even over a wall', () => {
    const { ctrl, g, t, btn } = rig();
    g.placeWall(t);
    ctrl.setWallMode(true);
    ctrl.handleMouseMove(t);
    expect(btn()).toContain('click to sell');
    ctrl.setWallMode(false);
    expect(btn()).not.toContain('click to');
    expect(btn()).toContain(`${cost}<br>`);
  });
});
