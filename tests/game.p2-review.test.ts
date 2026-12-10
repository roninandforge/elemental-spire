import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import towersData from '../src/data/towers.json';

// game phase 2 review (D30): selling refunds floor(spent * sellRefund) in every phase (per the spec). R2-2 gave a full refund in any build phase, so towers could be repositioned for free each wave.
function firstEmpty(g: Game) {
  for (let y = 0; y < g.state.grid.height; y++)
    for (let x = 0; x < g.state.grid.width; x++)
      if (g.state.grid.tiles[y * g.state.grid.width + x] === 'empty' && g.canPlace('arc_coil', { tx: x, ty: y }).ok)
        return { tx: x, ty: y };
  throw new Error('no buildable tile');
}

describe('game p2 review: sell refund', () => {
  it('a tower sold in the build phase refunds sellRefund of its spend, not all of it', () => {
    const g = new Game(5);
    g.state.gold = 10000;
    const t = g.placeTower('arc_coil', firstEmpty(g))!;
    expect(g.state.phase).toBe('build');
    const refund = Math.floor(t.spent * (towersData as any).sellRefund);
    expect(refund).toBeLessThan(t.spent);
    expect(g.sellValue(t.id)).toBe(refund);
    const before = g.state.gold;
    expect(g.sellTower(t.id)).toBe(true);
    expect(g.state.gold).toBe(before + refund);
  });
});
