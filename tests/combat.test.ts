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

// ─── elementMultiplier ────────────────────────────────────────────────────────

describe('elementMultiplier', () => {
  it('returns strong (2) for each adjacent pair in the wheel', () => {
    expect(elementMultiplier('lightning', 'ice')).toBe(2);
    expect(elementMultiplier('ice', 'fire')).toBe(2);
    expect(elementMultiplier('fire', 'physical')).toBe(2);
    expect(elementMultiplier('physical', 'lightning')).toBe(2); // wrapping
  });

  it('returns weak (0.5) for same element', () => {
    expect(elementMultiplier('lightning', 'lightning')).toBe(0.5);
    expect(elementMultiplier('ice', 'ice')).toBe(0.5);
    expect(elementMultiplier('fire', 'fire')).toBe(0.5);
    expect(elementMultiplier('physical', 'physical')).toBe(0.5);
  });

  it('returns 1 for all non-adjacent, different-element pairs', () => {
    expect(elementMultiplier('lightning', 'fire')).toBe(1);
    expect(elementMultiplier('lightning', 'physical')).toBe(1);
    expect(elementMultiplier('ice', 'lightning')).toBe(1);
    expect(elementMultiplier('ice', 'physical')).toBe(1);
    expect(elementMultiplier('fire', 'lightning')).toBe(1);
    expect(elementMultiplier('fire', 'ice')).toBe(1);
    expect(elementMultiplier('physical', 'ice')).toBe(1);
    expect(elementMultiplier('physical', 'fire')).toBe(1);
  });

  it('respects custom strong/weak parameters', () => {
    expect(elementMultiplier('lightning', 'ice', 3, 0.25)).toBe(3);
    expect(elementMultiplier('lightning', 'lightning', 3, 0.25)).toBe(0.25);
    expect(elementMultiplier('lightning', 'fire', 3, 0.25)).toBe(1);
  });
});

// ─── damageEnemy ──────────────────────────────────────────────────────────────

describe('damageEnemy', () => {
  it('applies strong multiplier (lightning → ice)', () => {
    const e = makeEnemy({ element: 'ice' });
    const r = damageEnemy(e, 10, 'lightning');
    expect(r.mult).toBe(2);
    expect(r.dealt).toBe(20); // 10 * 2, no armour
    expect(e.hp).toBe(80);
  });

  it('applies weak multiplier (same element)', () => {
    const e = makeEnemy({ element: 'fire' });
    const r = damageEnemy(e, 10, 'fire');
    expect(r.mult).toBe(0.5);
    expect(r.dealt).toBe(5); // 10 * 0.5, no armour
    expect(e.hp).toBe(95);
  });

  it('applies neutral multiplier (non-adjacent)', () => {
    const e = makeEnemy({ element: 'ice' }); // lightning vs ice is strong; use fire vs ice = 1
    const r = damageEnemy(e, 10, 'fire');
    expect(r.mult).toBe(1);
    expect(r.dealt).toBe(10);
    expect(e.hp).toBe(90);
  });

  it('reduces damage by armour', () => {
    const e = makeEnemy({ element: 'physical', armor: 3 }); // physical vs physical → weak
    const r = damageEnemy(e, 10, 'physical');
    // mult=0.5 → raw*mult=5; armour=3; dealt=max(1, 5-3)=2
    expect(r.dealt).toBe(2);
    expect(e.hp).toBe(98);
  });

  it('enforces minimum damage of 1 after armour', () => {
    const e = makeEnemy({ element: 'physical', armor: 10 }); // physical vs physical → weak
    const r = damageEnemy(e, 2, 'physical');
    // mult=0.5 → raw*mult=1; armour=10; dealt=max(1, 1-10)=1
    expect(r.dealt).toBe(1);
    expect(e.hp).toBe(99);
  });

  it('caps damage at remaining hp', () => {
    const e = makeEnemy({ element: 'ice', hp: 5, maxHp: 100 });
    const r = damageEnemy(e, 100, 'lightning'); // would deal 200
    expect(r.dealt).toBe(5);
    expect(e.hp).toBe(0);
  });

  it('returns dealt=0 and killed=false for a dead enemy', () => {
    const e = makeEnemy({ alive: false, hp: 0 });
    const r = damageEnemy(e, 50, 'lightning');
    expect(r.dealt).toBe(0);
    expect(r.killed).toBe(false);
  });

  it('reports killed=true exactly once (on the killing blow)', () => {
    const e = makeEnemy({ element: 'ice', hp: 10 });

    // First hit kills
    const r1 = damageEnemy(e, 5, 'lightning'); // deals 10
    expect(r1.killed).toBe(true);
    expect(e.alive).toBe(false);

    // Second hit on dead enemy: no kill
    const r2 = damageEnemy(e, 5, 'lightning');
    expect(r2.killed).toBe(false);
    expect(r2.dealt).toBe(0);
  });

  it('reports killed=false when the hit does not kill', () => {
    const e = makeEnemy({ element: 'ice', hp: 100 });
    const r = damageEnemy(e, 5, 'lightning'); // deals 10
    expect(r.killed).toBe(false);
    expect(e.alive).toBe(true);
  });

  it('uses accumulated e.shred for armour reduction on subsequent hits', () => {
    const e = makeEnemy({ element: 'physical', armor: 5 }); // physical vs physical → weak

    // Hit 1: e.shred=0, effective armor = max(0,5-0)=5
    const r1 = damageEnemy(e, 10, 'physical', { shred: 3 });
    // raw*mult = 5; dealt = max(1, 5-5) = 1
    expect(r1.dealt).toBe(1);
    expect(e.shred).toBe(3);

    // Hit 2: e.shred=3, effective armor = max(0,5-3)=2
    const r2 = damageEnemy(e, 10, 'physical', { shred: 1 });
    // raw*mult = 5; dealt = max(1, 5-2) = 3
    expect(r2.dealt).toBe(3);
    expect(e.shred).toBe(4);

    // Hit 3: e.shred=4, effective armor = max(0,5-4)=1
    const r3 = damageEnemy(e, 10, 'physical', { shred: 1 });
    // raw*mult = 5; dealt = max(1, 5-1) = 4
    expect(r3.dealt).toBe(4);
    expect(e.shred).toBe(5);

    // Hit 4: e.shred=5, effective armor = max(0,5-5)=0
    const r4 = damageEnemy(e, 10, 'physical', { shred: 1 });
    // raw*mult = 5; dealt = max(1, 5-0) = 5
    expect(r4.dealt).toBe(5);
    expect(e.shred).toBe(6);
  });

  it('shred exceeding armour yields zero effective armour', () => {
    const e = makeEnemy({ element: 'physical', armor: 2 }); // physical vs physical → weak
    const r1 = damageEnemy(e, 10, 'physical', { shred: 5 });
    // e.shred=0 → armor=2; dealt=max(1, 5-2)=3
    expect(r1.dealt).toBe(3);
    expect(e.shred).toBe(5);

    const r2 = damageEnemy(e, 10, 'physical', { shred: 1 });
    // e.shred=5 → armor=max(0,2-5)=0; dealt=max(1, 5-0)=5
    expect(r2.dealt).toBe(5);
    expect(e.shred).toBe(6);
  });

  it('does not add shred when opts is undefined', () => {
    const e = makeEnemy({ element: 'physical', armor: 3 });
    damageEnemy(e, 10, 'physical');
    expect(e.shred).toBe(0);
  });

  it('does not add shred when opts.shred is 0', () => {
    const e = makeEnemy({ element: 'physical', armor: 3 });
    damageEnemy(e, 10, 'physical', { shred: 0 });
    expect(e.shred).toBe(0);
  });
});

// ─── applySlow ────────────────────────────────────────────────────────────────

describe('applySlow', () => {
  it('applies a fresh slow to an enemy with no active slow', () => {
    const e = makeEnemy();
    applySlow(e, 0.5, 2, 10);
    expect(e.slowFactor).toBe(0.5);
    expect(e.slowUntil).toBe(12);
  });

  it('keeps the strongest (lowest) factor when a weaker slow is applied while active', () => {
    const e = makeEnemy();
    applySlow(e, 0.4, 2, 10); // factor 0.4 until t=12
    applySlow(e, 0.6, 2, 11); // factor 0.6 — should keep 0.4
    expect(e.slowFactor).toBe(0.4);
    expect(e.slowUntil).toBe(13); // max(12, 11+2)
  });

  it('replaces with a stronger factor when applied while active', () => {
    const e = makeEnemy();
    applySlow(e, 0.6, 2, 10); // factor 0.6 until t=12
    applySlow(e, 0.3, 2, 11); // factor 0.3 — should use 0.3
    expect(e.slowFactor).toBe(0.3);
    expect(e.slowUntil).toBe(13); // max(12, 11+2)
  });

  it('applies a new factor after the previous slow has expired', () => {
    const e = makeEnemy();
    applySlow(e, 0.4, 2, 10); // until t=12
    applySlow(e, 0.7, 2, 13); // now=13 >= 12 → expired, use new
    expect(e.slowFactor).toBe(0.7);
    expect(e.slowUntil).toBe(15); // max(12, 13+2)
  });

  it('refreshes duration even when keeping the existing factor', () => {
    const e = makeEnemy();
    applySlow(e, 0.4, 2, 10); // until t=12
    applySlow(e, 0.4, 5, 11); // same factor, longer duration
    expect(e.slowFactor).toBe(0.4);
    expect(e.slowUntil).toBe(16); // max(12, 11+5)
  });
});

// ─── applyBurn ────────────────────────────────────────────────────────────────

describe('applyBurn', () => {
  it('applies a fresh burn to an enemy with no active burn', () => {
    const e = makeEnemy();
    applyBurn(e, 5, 3, 10);
    expect(e.burnDps).toBe(5);
    expect(e.burnUntil).toBe(13);
  });

  it('keeps the higher DPS when a lower one is applied while active', () => {
    const e = makeEnemy();
    applyBurn(e, 8, 3, 10); // dps 8 until t=13
    applyBurn(e, 4, 3, 11); // dps 4 — should keep 8
    expect(e.burnDps).toBe(8);
    expect(e.burnUntil).toBe(14); // max(13, 11+3)
  });

  it('replaces with a higher DPS when applied while active', () => {
    const e = makeEnemy();
    applyBurn(e, 4, 3, 10); // dps 4 until t=13
    applyBurn(e, 8, 3, 11); // dps 8 — should use 8
    expect(e.burnDps).toBe(8);
    expect(e.burnUntil).toBe(14); // max(13, 11+3)
  });

  it('applies a new DPS after the previous burn has expired', () => {
    const e = makeEnemy();
    applyBurn(e, 8, 3, 10); // until t=13
    applyBurn(e, 4, 3, 14); // now=14 >= 13 → expired, use new
    expect(e.burnDps).toBe(4);
    expect(e.burnUntil).toBe(17); // max(13, 14+3)
  });

  it('refreshes duration even when keeping the existing DPS', () => {
    const e = makeEnemy();
    applyBurn(e, 6, 3, 10); // until t=13
    applyBurn(e, 6, 5, 11); // same dps, longer duration
    expect(e.burnDps).toBe(6);
    expect(e.burnUntil).toBe(16); // max(13, 11+5)
  });
});

// ─── tickStatuses ─────────────────────────────────────────────────────────────

describe('tickStatuses', () => {
  it('resets slowFactor to 1 after expiry', () => {
    const e = makeEnemy({ slowFactor: 0.5, slowUntil: 10 });
    tickStatuses(e, 0.016, 10); // now >= slowUntil
    expect(e.slowFactor).toBe(1);
  });

  it('keeps slowFactor active before expiry', () => {
    const e = makeEnemy({ slowFactor: 0.5, slowUntil: 12 });
    tickStatuses(e, 0.016, 10); // now < slowUntil
    expect(e.slowFactor).toBe(0.5);
  });

  it('applies burn damage ignoring armour', () => {
    const e = makeEnemy({ element: 'physical', armor: 10, burnDps: 6, burnUntil: 20 });
    const r = tickStatuses(e, 1, 10); // dt=1s
    // fire vs physical = strong (2x): dealt = 6 * 1 * 2 = 12, no armour
    expect(r.dealt).toBe(12);
    expect(e.hp).toBe(88); // 100 - 12
  });

  it('burn ticks ignore the minimum-1 rule (can deal fractional damage)', () => {
    const e = makeEnemy({ element: 'fire', burnDps: 1, burnUntil: 20 });
    // fire vs fire = weak (0.5x): dealt = 1 * 0.01 * 0.5 = 0.005
    const r = tickStatuses(e, 0.01, 10);
    expect(r.dealt).toBeCloseTo(0.005, 10);
    expect(e.hp).toBeCloseTo(99.995, 10);
  });

  it('caps burn damage at remaining hp', () => {
    const e = makeEnemy({ element: 'physical', hp: 5, maxHp: 100, burnDps: 6, burnUntil: 20 });
    const r = tickStatuses(e, 1, 10); // would deal 12 but only 5 hp
    expect(r.dealt).toBe(5);
    expect(e.hp).toBe(0);
  });

  it('reports killed=true when burn kills the enemy', () => {
    const e = makeEnemy({ element: 'physical', hp: 5, maxHp: 100, burnDps: 6, burnUntil: 20 });
    const r = tickStatuses(e, 1, 10); // deals min(12, 5) = 5
    expect(r.killed).toBe(true);
    expect(e.alive).toBe(false);
  });

  it('reports killed=false when burn does not kill', () => {
    const e = makeEnemy({ element: 'physical', hp: 100, burnDps: 6, burnUntil: 20 });
    const r = tickStatuses(e, 1, 10); // deals 12
    expect(r.killed).toBe(false);
    expect(e.alive).toBe(true);
  });

  it('resets burnDps to 0 after expiry', () => {
    const e = makeEnemy({ burnDps: 6, burnUntil: 10 });
    tickStatuses(e, 0.016, 10); // now >= burnUntil
    expect(e.burnDps).toBe(0);
  });

  it('does not deal burn damage after expiry', () => {
    const e = makeEnemy({ element: 'physical', burnDps: 6, burnUntil: 10 });
    const r = tickStatuses(e, 1, 10); // now >= burnUntil
    expect(r.dealt).toBe(0);
  });

  it('does not deal burn damage to a dead enemy', () => {
    const e = makeEnemy({ element: 'physical', hp: 0, alive: false, burnDps: 6, burnUntil: 20 });
    const r = tickStatuses(e, 1, 10);
    expect(r.dealt).toBe(0);
    expect(r.killed).toBe(false);
  });

  it('applies element multiplier to burn damage (fire vs physical = strong)', () => {
    const e = makeEnemy({ element: 'physical', burnDps: 6, burnUntil: 20 });
    const r = tickStatuses(e, 1, 10);
    expect(r.dealt).toBe(12); // 6 * 1 * 2
  });

  it('applies element multiplier to burn damage (fire vs ice = neutral)', () => {
    const e = makeEnemy({ element: 'ice', burnDps: 6, burnUntil: 20 });
    const r = tickStatuses(e, 1, 10);
    expect(r.dealt).toBe(6); // 6 * 1 * 1
  });

  it('applies element multiplier to burn damage (fire vs fire = weak)', () => {
    const e = makeEnemy({ element: 'fire', burnDps: 6, burnUntil: 20 });
    const r = tickStatuses(e, 1, 10);
    expect(r.dealt).toBe(3); // 6 * 1 * 0.5
  });

  it('handles simultaneous slow expiry and burn tick', () => {
    const e = makeEnemy({
      element: 'physical',
      slowFactor: 0.5,
      slowUntil: 10,
      burnDps: 6,
      burnUntil: 20,
    });
    const r = tickStatuses(e, 1, 10); // slow expires at t=10, burn still active
    expect(e.slowFactor).toBe(1); // slow expired
    expect(r.dealt).toBe(12); // burn still deals damage
  });

  it('handles simultaneous slow and burn expiry', () => {
    const e = makeEnemy({
      element: 'physical',
      slowFactor: 0.5,
      slowUntil: 10,
      burnDps: 6,
      burnUntil: 10,
    });
    const r = tickStatuses(e, 1, 10); // both expire at t=10
    expect(e.slowFactor).toBe(1);
    expect(e.burnDps).toBe(0);
    expect(r.dealt).toBe(0);
  });

  it('scales burn damage proportionally with dt', () => {
    const e = makeEnemy({ element: 'physical', burnDps: 10, burnUntil: 20 });
    const r = tickStatuses(e, 0.5, 10); // dt=0.5s
    expect(r.dealt).toBe(10); // 10 * 0.5 * 2 = 10
    expect(e.hp).toBe(90);
  });
});
