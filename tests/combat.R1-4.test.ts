import { damageEnemy } from '../src/sim/combat';
import type { Enemy } from '../src/sim/types';

function makeEnemy(overrides: Partial<Enemy> = {}): Enemy {
  return {
    id: 1, kind: 'swarmer', element: 'physical', hp: 100, maxHp: 100, armor: 0,
    baseSpeed: 1.6, distance: 0, pos: { x: 0, y: 0 }, slowFactor: 1, slowUntil: 0,
    burnDps: 0, burnUntil: 0, shred: 0, reward: 3, xp: 1, leakDamage: 1,
    alive: true, leaked: false, ...overrides,
  };
}

describe('damageEnemy overkill (R1-4)', () => {
  it('reports overkill when damage exceeds remaining hp', () => {
    const e = makeEnemy({ element: 'ice', hp: 5 });
    const r = damageEnemy(e, 100, 'lightning');
    expect(r.dealt).toBe(5);
    expect(r.overkill).toBe(195); // 200 - 5
  });

  it('reports zero overkill when damage fits within hp', () => {
    const e = makeEnemy({ element: 'ice', hp: 100 });
    const r = damageEnemy(e, 5, 'lightning');
    expect(r.overkill).toBe(0);
  });

  it('reports zero overkill for a dead enemy', () => {
    const e = makeEnemy({ alive: false, hp: 0 });
    const r = damageEnemy(e, 50, 'lightning');
    expect(r.overkill).toBe(0);
  });

  it('clamps overkill at 0 when min-1 rule inflates dealt', () => {
    const e = makeEnemy({ element: 'physical', armor: 10, hp: 100 });
    const r = damageEnemy(e, 2, 'physical');
    // raw*mult=1, armor=10 -> uncapped=1, dealt=1, overkill=max(0, 1-10-1)=0
    expect(r.overkill).toBe(0);
  });
});
