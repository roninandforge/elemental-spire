import { applySlow, applyBurn } from '../src/sim/combat';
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

describe('combat.R2-2 applySlow/applyBurn return values', () => {
  it('applySlow reports refreshed on an expired slow and the new factor', () => {
    const e = makeEnemy();
    const r = applySlow(e, 0.5, 2, 10);
    expect(r.refreshed).toBe(true);
    expect(r.effective).toBe(0.5);
    expect(e.slowFactor).toBe(0.5);
    expect(e.slowUntil).toBe(12);
  });

  it('applySlow reports not refreshed while active and keeps the stronger factor', () => {
    const e = makeEnemy();
    applySlow(e, 0.4, 2, 10);
    const r = applySlow(e, 0.6, 2, 11);
    expect(r.refreshed).toBe(false);
    expect(r.effective).toBe(0.4);
    expect(e.slowFactor).toBe(0.4);
    expect(e.slowUntil).toBe(13);
  });

  it('applySlow reports refreshed at the exact expiry boundary', () => {
    const e = makeEnemy({ slowFactor: 0.4, slowUntil: 12 });
    const r = applySlow(e, 0.7, 2, 12);
    expect(r.refreshed).toBe(true);
    expect(r.effective).toBe(0.7);
  });

  it('applyBurn reports refreshed on an expired burn and the new dps', () => {
    const e = makeEnemy();
    const r = applyBurn(e, 5, 3, 10);
    expect(r.refreshed).toBe(true);
    expect(r.effective).toBe(5);
    expect(e.burnDps).toBe(5);
    expect(e.burnUntil).toBe(13);
  });

  it('applyBurn reports not refreshed while active and keeps the higher dps', () => {
    const e = makeEnemy();
    applyBurn(e, 8, 3, 10);
    const r = applyBurn(e, 4, 3, 11);
    expect(r.refreshed).toBe(false);
    expect(r.effective).toBe(8);
    expect(e.burnDps).toBe(8);
    expect(e.burnUntil).toBe(14);
  });

  it('applyBurn reports refreshed at the exact expiry boundary', () => {
    const e = makeEnemy({ burnDps: 8, burnUntil: 13 });
    const r = applyBurn(e, 4, 3, 13);
    expect(r.refreshed).toBe(true);
    expect(r.effective).toBe(4);
  });
});
