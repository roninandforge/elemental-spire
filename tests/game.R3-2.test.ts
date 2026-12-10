import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';

describe('game R3-2 in-place compaction', () => {
  it('drops only dead enemies and preserves insertion order', () => {
    // F3-1: the old version asserted a no-op sort and voided its own snapshots.
    const g = new Game(7);
    g.startWave();
    let guard = 0;
    while (g.state.enemies.filter((e) => e.alive).length < 4 && guard++ < 20000) g.step(1 / 60);
    const live = g.state.enemies.filter((e) => e.alive);
    expect(live.length).toBeGreaterThanOrEqual(4);
    live[0].alive = false;
    live[2].alive = false;
    const dead = [live[0].id, live[2].id];
    const survivors = live.filter((e) => e.alive).map((e) => e.id);
    g.step(1 / 60);
    const after = g.state.enemies.map((e) => e.id);
    for (const id of dead) expect(after).not.toContain(id);
    expect(after.filter((id) => survivors.includes(id))).toEqual(survivors);
  });

  it('headless run still no NaN', () => {
    const g = new Game(9);
    let placed = 0;
    for (let y = 0; y < g.state.grid.height && placed < 2; y++) {
      for (let x = 0; x < g.state.grid.width && placed < 2; x++) {
        if (g.state.grid.tiles[y * g.state.grid.width + x] === 'empty') {
          if (g.placeTower('arc_coil', { tx: x, ty: y })) placed++;
        }
      }
    }
    g.startWave();
    for (let i = 0; i < 60 * 4; i++) g.step(1 / 60);
    for (const e of g.state.enemies) expect(Number.isFinite(e.pos.x)).toBe(true);
  });
});
