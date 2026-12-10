import { describe, it, expect } from 'vitest';
import { Rng } from '../src/sim/rng';
import { generateWave } from '../src/sim/waves';

describe('waves R2-3 no adjacent brutes', () => {
  it('no two adjacent brutes for waves 4-30', () => {
    for (let n = 4; n <= 30; n++) {
      for (let seed = 1; seed <= 5; seed++) {
        const plan = generateWave(n, new Rng(seed));
        const kinds = plan.spawns.map(s => s.kind);
        for (let i = 0; i < kinds.length - 1; i++) {
          expect(!(kinds[i] === 'brute' && kinds[i + 1] === 'brute')).toBe(true);
        }
      }
    }
  });
});
