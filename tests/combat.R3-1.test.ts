import { elementMultiplier, damageEnemy, applySlow, applyBurn, tickStatuses } from '../src/sim/combat';
import type { Enemy } from '../src/sim/types';

function makeEnemy(overrides: Partial<Enemy> = {}): Enemy {
  return {
    id: 1,
    kind: 'swarmer',
    element: 'physical',
    hp: 100,
    maxHp: 100,
    armor: 0,
    baseSpeed: 1.6,
    distance: 0,
    pos: { x: 0, y: 0 },
    slowFactor: 1,
    slowUntil: 0,
    burnDps: 0,
    burnUntil: 0,
    shred: 0,
    reward: 3,
    xp: 1,
    leakDamage: 1,
    alive: true,
    leaked: false,
    ...overrides,
  };
}

describe('R3-1: input validation and clamping', () => {
  it('applySlow factor 0 is clamped to 0.05', () => {
    const e = makeEnemy();
    applySlow(e, 0, 2, 10);
    expect(e.slowFactor).toBe(0.05);
  });

  it('applySlow negative factor is clamped to 0.05', () => {
    const e = makeEnemy();
    applySlow(e, -5, 2, 10);
    expect(e.slowFactor).toBe(0.05);
  });

  it('applySlow factor above 1 is clamped to 1', () => {
    const e = makeEnemy();
    applySlow(e, 5, 2, 10);
    expect(e.slowFactor).toBe(1);
  });

  it('applySlow non-finite factor returns previous effective value unchanged', () => {
    const e = makeEnemy({ slowFactor: 0.4, slowUntil: 20 });
    const r = applySlow(e, NaN, 2, 10);
    expect(r.effective).toBe(0.4);
    expect(e.slowFactor).toBe(0.4);
  });

  it('applySlow non-finite duration returns previous effective value unchanged', () => {
    const e = makeEnemy({ slowFactor: 0.4, slowUntil: 20 });
    const r = applySlow(e, 0.3, Infinity, 10);
    expect(r.effective).toBe(0.4);
    expect(e.slowUntil).toBe(20);
  });

  it('applySlow negative duration is clamped to 0', () => {
    const e = makeEnemy();
    applySlow(e, 0.5, -3, 10);
    expect(e.slowUntil).toBe(10);
  });

  it('applyBurn negative dps is clamped to 0', () => {
    const e = makeEnemy();
    applyBurn(e, -5, 3, 10);
    expect(e.burnDps).toBe(0);
  });

  it('applyBurn non-finite dps returns previous effective value unchanged', () => {
    const e = makeEnemy({ burnDps: 6, burnUntil: 20 });
    const r = applyBurn(e, NaN, 3, 10);
    expect(r.effective).toBe(6);
    expect(e.burnDps).toBe(6);
  });

  it('applyBurn non-finite duration returns previous effective value unchanged', () => {
    const e = makeEnemy({ burnDps: 6, burnUntil: 20 });
    const r = applyBurn(e, 4, Infinity, 10);
    expect(r.effective).toBe(6);
    expect(e.burnUntil).toBe(20);
  });

  it('applyBurn negative duration is clamped to 0', () => {
    const e = makeEnemy();
    applyBurn(e, 5, -2, 10);
    expect(e.burnUntil).toBe(10);
  });

  it('damageEnemy non-finite raw is treated as 0 (min-1 rule applies)', () => {
    const e = makeEnemy({ element: 'physical', armor: 0 });
    const r = damageEnemy(e, NaN, 'physical');
    expect(r.dealt).toBe(1);
  });

  it('damageEnemy negative raw is clamped to 0 (min-1 rule applies)', () => {
    const e = makeEnemy({ element: 'physical', armor: 0 });
    const r = damageEnemy(e, -5, 'physical');
    expect(r.dealt).toBe(1);
  });

  it('damageEnemy Infinity raw is treated as 0', () => {
    const e = makeEnemy({ element: 'physical', armor: 0 });
    const r = damageEnemy(e, Infinity, 'physical');
    expect(r.dealt).toBe(1);
  });

  it('damageEnemy shred non-finite is treated as 0', () => {
    const e = makeEnemy({ element: 'physical', armor: 5 });
    damageEnemy(e, 10, 'physical', { shred: NaN });
    expect(e.shred).toBe(0);
  });

  it('damageEnemy shred negative is clamped to 0', () => {
    const e = makeEnemy({ element: 'physical', armor: 5 });
    damageEnemy(e, 10, 'physical', { shred: -3 });
    expect(e.shred).toBe(0);
  });
});
