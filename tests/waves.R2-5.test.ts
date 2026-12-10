import { describe, it, expect } from 'vitest';
import { Rng } from '../src/sim/rng';
import { spawnStartDelay, generateWave, spawnIntervalForWave } from '../src/sim/waves';

describe('waves R2-5 spawn start delay', () => {
  it('spawnStartDelay grows and caps at 3', () => {
    expect(spawnStartDelay(1)).toBeCloseTo(0.5);
    expect(spawnStartDelay(2)).toBeCloseTo(0.6);
    expect(spawnStartDelay(100)).toBe(3);
    expect(spawnStartDelay(1000)).toBe(3);
  });

  it('spawn times stay index x interval (spec); the delay is not baked into at', () => {
    for (const n of [1, 5, 30]) {
      const plan = generateWave(n, new Rng(7));
      plan.spawns.forEach((s, i) => expect(s.at).toBeCloseTo(i * spawnIntervalForWave(n)));
    }
  });

  it('spawns stay sorted with the delay applied', () => {
    for (let n = 1; n <= 50; n++) {
      const plan = generateWave(n, new Rng(42));
      for (let i = 1; i < plan.spawns.length; i++) {
        expect(plan.spawns[i].at).toBeGreaterThanOrEqual(plan.spawns[i - 1].at);
      }
    }
  });

  it('deterministic with delay', () => {
    const a = generateWave(5, new Rng(11));
    const b = generateWave(5, new Rng(11));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});
