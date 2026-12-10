import { tickStatuses } from '../src/sim/combat';
import type { Enemy } from '../src/sim/types';

function makeEnemy(overrides: Partial<Enemy> = {}): Enemy {
  return {
    id: 1, kind: 'swarmer', element: 'physical', hp: 100, maxHp: 100, armor: 0,
    baseSpeed: 1.6, distance: 0, pos: { x: 0, y: 0 }, slowFactor: 1, slowUntil: 0,
    burnDps: 0, burnUntil: 0, shred: 0, reward: 3, xp: 1, leakDamage: 1,
    alive: true, leaked: false, ...overrides,
  };
}

describe('tickStatuses R2-5 expired', () => {
  it('reports slow expired when active last frame but now past end', () => {
    const e = makeEnemy({ slowFactor: 0.5, slowUntil: 10 });
    const r = tickStatuses(e, 0.016, 10);
    expect(r.expired.slow).toBe(true);
    expect(r.expired.burn).toBe(false);
  });

  it('reports burn expired when active last frame but now past end', () => {
    const e = makeEnemy({ burnDps: 6, burnUntil: 10 });
    const r = tickStatuses(e, 0.016, 10);
    expect(r.expired.burn).toBe(true);
    expect(r.expired.slow).toBe(false);
  });

  it('reports neither expired when still active', () => {
    const e = makeEnemy({ slowFactor: 0.5, slowUntil: 12, burnDps: 6, burnUntil: 12 });
    const r = tickStatuses(e, 0.016, 10);
    expect(r.expired.slow).toBe(false);
    expect(r.expired.burn).toBe(false);
  });

  it('reports neither expired when never active', () => {
    const e = makeEnemy();
    const r = tickStatuses(e, 0.016, 10);
    expect(r.expired.slow).toBe(false);
    expect(r.expired.burn).toBe(false);
  });
});

describe('tickStatuses R2-5 expired fires exactly once (phase review)', () => {
  it('a slow ending mid-run reports expired on one tick only', () => {
    const e = makeEnemy({ slowFactor: 0.5, slowUntil: 1 });
    const dt = 0.25;
    let fired = 0;
    for (let now = dt; now <= 2 + 1e-9; now += dt) if (tickStatuses(e, dt, now).expired.slow) fired++;
    expect(fired).toBe(1);
    expect(e.slowFactor).toBe(1);
  });
  it('a burn ending mid-run reports expired on one tick only', () => {
    const e = makeEnemy({ hp: 1000, maxHp: 1000, burnDps: 4, burnUntil: 1 });
    const dt = 0.25;
    let fired = 0;
    for (let now = dt; now <= 2 + 1e-9; now += dt) if (tickStatuses(e, dt, now).expired.burn) fired++;
    expect(fired).toBe(1);
  });
});

describe('tickStatuses expired is false for a status that ended before this tick (F2-3)', () => {
  it('slow and burn that ended long ago report no expiry', () => {
    const e = makeEnemy({ slowFactor: 1, slowUntil: 0.5, burnDps: 0, burnUntil: 0.5 });
    const r = tickStatuses(e, 0.25, 3);
    expect(r.expired.slow).toBe(false);
    expect(r.expired.burn).toBe(false);
  });
});

