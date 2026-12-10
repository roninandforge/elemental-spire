import { describe, it, expect } from 'vitest';
import { enemyKindsForWave, newKindUnlockedAt } from '../src/sim/waves';

describe('waves R3-5', () => {
  it('enemyKindsForWave includes swarmer always', () => {
    expect(enemyKindsForWave(1)).toContain('swarmer');
  });

  it('runner unlocks at runnerFromWave', () => {
    expect(enemyKindsForWave(2)).not.toContain('runner');
    expect(enemyKindsForWave(3)).toContain('runner');
  });

  it('brute unlocks at bruteFromWave', () => {
    expect(enemyKindsForWave(3)).not.toContain('brute');
    expect(enemyKindsForWave(4)).toContain('brute');
  });

  it('only kinds that exist in the game are ever listed (phase review)', () => {
    for (const n of [1, 15, 25, 100, 1000]) {
      for (const k of enemyKindsForWave(n)) expect(['swarmer', 'runner', 'brute']).toContain(k);
    }
    expect(enemyKindsForWave(1000)).toEqual(['swarmer', 'runner', 'brute']);
  });

  it('newKindUnlockedAt returns newly unlocked kind on milestones', () => {
    expect(newKindUnlockedAt(3)).toBe('runner');
    expect(newKindUnlockedAt(4)).toBe('brute');
    expect(newKindUnlockedAt(15)).toBeNull();
    expect(newKindUnlockedAt(25)).toBeNull();
    expect(newKindUnlockedAt(5)).toBeNull();
  });
});
