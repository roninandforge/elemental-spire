import { describe, it, expect } from 'vitest';
import { Game, safeAdd } from '../src/sim/game';

describe('game R3-1 safeAdd', () => {
  it('safeAdd adds finite numbers normally', () => {
    expect(safeAdd(5, 7)).toBe(12);
    expect(safeAdd(0, 0)).toBe(0);
    expect(safeAdd(-3, 10)).toBe(7);
  });

  it('safeAdd clamps at Number.MAX_SAFE_INTEGER', () => {
    const cap = Number.MAX_SAFE_INTEGER;
    expect(safeAdd(cap, 1)).toBe(cap);
    expect(safeAdd(cap - 5, 100)).toBe(cap);
    expect(safeAdd(cap, cap)).toBe(cap);
  });

  it('safeAdd clamps negative overflow at -Number.MAX_SAFE_INTEGER', () => {
    const neg = -Number.MAX_SAFE_INTEGER;
    expect(safeAdd(-Number.MAX_SAFE_INTEGER, -1)).toBe(neg);
    expect(safeAdd(neg, -100)).toBe(neg);
  });

  it('safeAdd returns first operand when sum is NaN', () => {
    // F3-3: infinities now clamp (see the infinities block below); only NaN keeps a.
    expect(safeAdd(5, NaN)).toBe(5);
    expect(safeAdd(NaN, 3)).toBe(NaN);
  });

  it('gold accumulation through kills stays finite and uses safeAdd', () => {
    const g = new Game(9);
    g.state.gold = Number.MAX_SAFE_INTEGER - 2;
    g.startWave();
    for (let i = 0; i < 5; i++) g.step(1 / 60);
    expect(Number.isFinite(g.state.gold)).toBe(true);
    expect(g.state.gold).toBeLessThanOrEqual(Number.MAX_SAFE_INTEGER);
  });

  it('xp accumulation does not produce NaN', () => {
    const g = new Game(11);
    g.state.xp = Number.MAX_SAFE_INTEGER - 1;
    g.startWave();
    for (let i = 0; i < 10; i++) g.step(1 / 60);
    expect(Number.isFinite(g.state.xp)).toBe(true);
  });

  it('spireHp leak damage clamps via safeAdd (no NaN)', () => {
    const g = new Game(12);
    g.state.spireHp = 1;
    g.startWave();
    for (let i = 0; i < 60 * 5; i++) g.step(1 / 60);
    expect(Number.isFinite(g.state.spireHp)).toBe(true);
  });
});

describe('game R3-1 safeAdd infinities (F3-3)', () => {
  it('clamps an infinite operand instead of dropping it', async () => {
    const { safeAdd } = await import('../src/sim/game');
    expect(safeAdd(5, Infinity)).toBe(Number.MAX_SAFE_INTEGER);
    expect(safeAdd(5, -Infinity)).toBe(-Number.MAX_SAFE_INTEGER);
    expect(safeAdd(5, NaN)).toBe(5);
  });
});
