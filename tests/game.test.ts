import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import gameData from '../src/data/game.json';

describe('game', () => {
  it('deterministic start', () => {
    const g = new Game(42);
    expect(g.state.phase).toBe('build');
    expect(g.state.gold).toBe(gameData.startGold);
    expect(g.state.spireHp).toBe(gameData.spireHp);
  });

  it('startWave moves to wave', () => {
    const g = new Game(1);
    expect(g.startWave()).toBe(true);
    expect(g.state.phase).toBe('wave');
    expect(g.state.plan).not.toBeNull();
    expect(g.startWave()).toBe(false);
  });

  it('placement rules', () => {
    const g = new Game(2);
    let tc = { tx: 0, ty: 0 };
    for (let y = 0; y < g.state.grid.height; y++) {
      for (let x = 0; x < g.state.grid.width; x++) {
        if (g.state.grid.tiles[y * g.state.grid.width + x] === 'empty') { tc = { tx: x, ty: y }; break; }
      }
    }
    const t = g.placeTower('arc_coil', tc);
    expect(t).not.toBeNull();
    expect(g.placeTower('arc_coil', tc)).toBeNull();
    expect(g.towerAt(tc)).toBeDefined();
  });

  it('upgrade cap', () => {
    const g = new Game(3);
    let tc = { tx: 0, ty: 0 };
    for (let y = 0; y < g.state.grid.height; y++) {
      for (let x = 0; x < g.state.grid.width; x++) {
        if (g.state.grid.tiles[y * g.state.grid.width + x] === 'empty') { tc = { tx: x, ty: y }; break; }
      }
      if (tc.tx !== 0 || tc.ty !== 0) break;
    }
    g.state.gold = 10000;
    const t = g.placeTower('arc_coil', tc)!;
    for (let i = 0; i < 4; i++) expect(g.upgradeTower(t.id)).toBe(true);
    expect(g.upgradeTower(t.id)).toBe(false);
  });

  it('sell refunds', () => {
    const g = new Game(4);
    let tc = { tx: 0, ty: 0 };
    for (let y = 0; y < g.state.grid.height; y++) {
      for (let x = 0; x < g.state.grid.width; x++) {
        if (g.state.grid.tiles[y * g.state.grid.width + x] === 'empty') { tc = { tx: x, ty: y }; break; }
      }
      if (tc.tx !== 0 || tc.ty !== 0) break;
    }
    const before = g.state.gold;
    const t = g.placeTower('arc_coil', tc)!;
    const refund = g.sellValue(t.id);
    expect(g.sellTower(t.id)).toBe(true);
    expect(g.state.gold).toBe(before - t.spent + refund);
  });

  it('headless run no NaN', () => {
    const g = new Game(7);
    let placed = 0;
    for (let y = 0; y < g.state.grid.height && placed < 3; y++) {
      for (let x = 0; x < g.state.grid.width && placed < 3; x++) {
        if (g.state.grid.tiles[y * g.state.grid.width + x] === 'empty') {
          if (g.placeTower('arc_coil', { tx: x, ty: y })) placed++;
        }
      }
    }
    for (let w = 0; w < 3; w++) {
      g.startWave();
      for (let i = 0; i < 60 * 8; i++) {
        g.step(1 / 60);
        const s = g.state;
        expect(Number.isFinite(s.time)).toBe(true);
        expect(Number.isFinite(s.spireHp)).toBe(true);
        expect(Number.isFinite(s.gold)).toBe(true);
        for (const e of s.enemies) {
          expect(Number.isFinite(e.hp)).toBe(true);
          expect(Number.isFinite(e.pos.x)).toBe(true);
        }
        for (const p of s.projectiles) {
          expect(Number.isFinite(p.travelled)).toBe(true);
          expect(Number.isFinite(p.total)).toBe(true);
        }
      }
    }
  });
});
