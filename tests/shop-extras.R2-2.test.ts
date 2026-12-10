// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { Hud } from '../src/ui/hud';
import { SD } from '../src/sim/shop';

function clearWave(g: Game): void {
  g.startWave();
  for (let i = 0; i < 20000 && g.state.phase === 'wave'; i++) {
    for (const e of g.state.enemies) { e.hp = 0; e.alive = false; }
    g.step(1 / 30);
  }
}

describe('shop-extras R2-2 pity line', () => {
  it('shows Pity: dry/pityAfter shops without a rare in the shop panel', () => {
    const g = new Game(1), root = document.createElement('div');
    const hud = new Hud(root, g, { onStartWave: () => {}, onPickTower: () => {} } as any);
    clearWave(g);
    hud.update();
    const el = root.querySelector('#shop-pity') as HTMLElement;
    expect(el).not.toBeNull();
    expect(el.textContent).toContain(`Pity: ${g.state.shop.dry}/${SD.pityAfter} shops without a rare`);
  });

  it('grey, then amber two short of pity, then gold at pity; gone outside the shop', () => {
    const g = new Game(2), root = document.createElement('div');
    const hud = new Hud(root, g, { onStartWave: () => {}, onPickTower: () => {} } as any);
    clearWave(g);
    const colour = (dry: number) => {
      g.state.shop.dry = dry; hud.update();
      return (root.querySelector('#shop-pity') as HTMLElement).style.color;
    };
    const p = SD.pityAfter;
    expect([colour(p - 3), colour(p - 2), colour(p - 1), colour(p)])
      .toEqual(['rgb(154, 164, 178)', 'rgb(255, 176, 32)', 'rgb(255, 176, 32)', 'rgb(255, 215, 0)']);
    g.startWave(); hud.update();
    expect(root.querySelector('#shop-pity')).toBeNull();
  });
});
