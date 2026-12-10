import { describe, it, expect } from 'vitest';
import { Rng } from '../src/sim/rng';
import { generateWave, waveCounts, waveCount } from '../src/sim/waves';

describe('waves F2-1 no adjacent brutes trailing', () => {
  it('no adjacent brutes even in trailing positions', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const plan = generateWave(4, new Rng(seed));
      const kinds = plan.spawns.map(s => s.kind);
      for (let i = 0; i < kinds.length - 1; i++) {
        expect(!(kinds[i] === 'brute' && kinds[i + 1] === 'brute')).toBe(true);
      }
    }
  });

  it('no adjacent brutes wave 10 trailing brute pairs fixed', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const plan = generateWave(10, new Rng(seed));
      const kinds = plan.spawns.map(s => s.kind);
      for (let i = 0; i < kinds.length - 1; i++) {
        expect(!(kinds[i] === 'brute' && kinds[i + 1] === 'brute')).toBe(true);
      }
    }
  });

  it('never first, never adjacent, and counts unchanged for waves 1-60 and 1000 (phase review)', () => {
    for (const n of [...Array.from({ length: 60 }, (_, i) => i + 1), 1000]) {
      for (let seed = 1; seed <= 30; seed++) {
        const kinds = generateWave(n, new Rng(seed)).spawns.map((s) => s.kind);
        const c = waveCounts(n);
        expect(kinds.filter((k) => k === 'brute').length).toBe(c.brute);
        expect(kinds.filter((k) => k === 'runner').length).toBe(c.runner);
        expect(kinds.length).toBe(waveCount(n));
        if (c.brute <= c.swarmer + c.runner) {
          expect(kinds[0]).not.toBe('brute');
          for (let i = 0; i < kinds.length - 1; i++) expect(kinds[i] === 'brute' && kinds[i + 1] === 'brute').toBe(false);
        }
      }
    }
  });
});

