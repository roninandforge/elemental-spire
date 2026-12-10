// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { Hud } from '../src/ui/hud';
import { GameController } from '../src/main';

function clearWave(g: Game): void {
  g.startWave();
  for (let i = 0; i < 20000 && g.state.phase === 'wave'; i++) {
    for (const e of g.state.enemies) { e.hp = 0; e.alive = false; }   // dead, never leaks
    g.step(1 / 30);
  }
}

const shown = (root: HTMLElement, id: string) => (root.querySelector('#' + id) as HTMLElement).style.display !== 'none';

describe('shop menu (the shop waits behind the Spire)', () => {
  it('a new shop starts hidden behind a Shop button; the button and B open and close it', () => {
    const g = new Game(8), root = document.createElement('div');
    const hud = new Hud(root, g, { onStartWave: () => {}, onPickTower: () => {} } as any);
    expect(shown(root, 'shop-btn')).toBe(false);
    clearWave(g);
    hud.update();
    expect([shown(root, 'shop-btn'), shown(root, 'shop-panel')]).toEqual([true, false]);
    (root.querySelector('#shop-btn') as HTMLButtonElement).click();
    expect(shown(root, 'shop-panel')).toBe(true);
    hud.toggleShop();
    expect(shown(root, 'shop-panel')).toBe(false);
  });

  it('closing the shop phase hides it, and the next shop starts hidden again', () => {
    const g = new Game(8), root = document.createElement('div');
    const hud = new Hud(root, g, { onStartWave: () => {}, onPickTower: () => {} } as any);
    clearWave(g); hud.update(); hud.toggleShop(true);
    g.state.phase = 'build'; hud.update();
    expect([shown(root, 'shop-btn'), shown(root, 'shop-panel'), hud.shopShown]).toEqual([false, false, false]);
    hud.toggleShop(true);
    expect(hud.shopShown).toBe(false);   // nothing to open outside a shop
    clearWave(g); hud.update();
    expect(shown(root, 'shop-panel')).toBe(false);
  });

  it('clicking the Spire or a tile beside it toggles the shop and builds nothing; Esc closes it', () => {
    const root = document.createElement('div'), c = new GameController(root, root, 8), g = c.game;
    c.hud = new Hud(root, g, { onStartWave: () => {}, onPickTower: () => {} } as any);
    clearWave(g); c.hud.update();
    const sp = g.state.grid.spire, n = g.state.towers.length;
    c.selectedTowerType = 'arc_coil';
    c.handleTileClick({ tx: sp.tx + 1, ty: sp.ty });
    expect([c.hud.shopShown, g.state.towers.length]).toEqual([true, n]);
    c.handleKey('Escape');
    expect(c.hud.shopShown).toBe(false);
    c.handleKey('b');
    expect(c.hud.shopShown).toBe(true);
  });

  it('the build drawer starts hidden; Tab and its button toggle it; number keys still pick a tower with it closed', () => {
    const root = document.createElement('div'), c = new GameController(root, root, 8), g = c.game;
    const picked: any[] = [];
    c.hud = new Hud(root, g, { onStartWave: () => {}, onPickTower: (t: any) => picked.push(t) } as any);
    expect([shown(root, 'drawer'), c.hud.drawerShown]).toEqual([false, false]);
    c.handleKey('Tab');
    expect(shown(root, 'drawer')).toBe(true);
    (root.querySelector('#drawer-btn') as HTMLButtonElement).click();
    expect(shown(root, 'drawer')).toBe(false);
    c.handleKey('1');
    expect(c.selectedTowerType ?? picked[0]).toBeTruthy();
    expect(Array.from(root.querySelectorAll('button')).some((b) => b.textContent === 'Start Wave')).toBe(true);
  });
});
