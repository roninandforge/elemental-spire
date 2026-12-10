import { elementMultiplier, tickStatuses } from '../src/sim/combat';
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
    burnDps: 6,
    burnUntil: 20,
    shred: 0,
    reward: 3,
    xp: 1,
    leakDamage: 1,
    alive: true,
    leaked: false,
    ...overrides,
  };
}

describe('tickStatuses R2-3 mult', () => {
  it('returns mult = elementMultiplier(fire, element) when burn dealt damage', () => {
    const e = makeEnemy({ element: 'physical' }); // fire vs physical = strong (2)
    const r = tickStatuses(e, 1, 10);
    expect(r.mult).toBe(2);
    expect(r.dealt).toBe(12);
  });

  it('returns mult = 1 when burn dealt no damage (expired)', () => {
    const e = makeEnemy({ burnDps: 6, burnUntil: 10 });
    const r = tickStatuses(e, 1, 10); // now >= burnUntil
    expect(r.dealt).toBe(0);
    expect(r.mult).toBe(1);
  });

  it('returns mult = 1 when enemy is dead', () => {
    const e = makeEnemy({ alive: false, hp: 0 });
    const r = tickStatuses(e, 1, 10);
    expect(r.dealt).toBe(0);
    expect(r.mult).toBe(1);
  });

  it('returns mult matching weak matchup when burn dealt damage', () => {
    const e = makeEnemy({ element: 'fire' }); // fire vs fire = weak (0.5)
    const r = tickStatuses(e, 1, 10);
    expect(r.mult).toBe(0.5);
  });
});
