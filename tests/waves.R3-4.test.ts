import { describe, it, expect } from 'vitest';
import { waveCount, spawnIntervalForWave, waveSpawnDurationSec, isWaveOverBudget } from '../src/sim/waves';

describe('waves R3-4', () => {
  it('waveSpawnDurationSec equals count * interval', () => {
    for (const n of [1, 3, 10, 50, 1000]) {
      expect(waveSpawnDurationSec(n)).toBe(waveCount(n) * spawnIntervalForWave(n));
    }
  });

  it('is finite and non-negative', () => {
    for (const n of [1, 2, 1000]) {
      const v = waveSpawnDurationSec(n);
      expect(Number.isFinite(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
    }
  });

  it('isWaveOverBudget default threshold 120', () => {
    expect(isWaveOverBudget(1)).toBe(false);
    expect(isWaveOverBudget(1000)).toBe(true);
  });

  it('respects custom maxSec', () => {
    const v = waveSpawnDurationSec(1);
    expect(isWaveOverBudget(1, v + 1)).toBe(false);
    expect(isWaveOverBudget(1, v - 1)).toBe(true);
  });
});
