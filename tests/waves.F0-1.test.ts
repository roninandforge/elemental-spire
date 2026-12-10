import { describe, it, expect } from 'vitest';
import { Rng } from '../src/sim/rng';
import { elementForWave, hpMultForWave, generateWave } from '../src/sim/waves';

describe('waves F0-1: spawn entries carry wave element and hpMult', () => {
  it('all spawns carry computed element and hpMult for sample waves', () => {
    for (let n = 1; n <= 20; n++) {
      const plan = generateWave(n, new Rng(n));
      const el = elementForWave(n);
      const hm = hpMultForWave(n);
      expect(plan.spawns.length).toBeGreaterThan(0);
      for (const s of plan.spawns) {
        expect(s.element).toBe(el);
        expect(s.hpMult).toBe(hm);
      }
    }
  });

  it('wave 1000 spawns carry computed element and hpMult', () => {
    const plan = generateWave(1000, new Rng(1));
    expect(plan.spawns.length).toBeGreaterThan(0); // F4-1: no vacuous pass on an empty plan
    const el = elementForWave(1000);
    const hm = hpMultForWave(1000);
    for (const s of plan.spawns) {
      expect(s.element).toBe(el);
      expect(s.hpMult).toBe(hm);
    }
  });
});
