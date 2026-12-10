import { describe, it, expect } from 'vitest';
import { bossCountForWave, bossHpMult, isBossWave } from '../src/sim/waves';

describe('waves R3-1 boss helpers', () => {
  it('bossCountForWave is 1 on boss waves, 0 otherwise', () => {
    for (let n = 1; n <= 50; n++) {
      expect(bossCountForWave(n)).toBe(isBossWave(n) ? 1 : 0);
    }
    expect(bossCountForWave(10)).toBe(1);
    expect(bossCountForWave(9)).toBe(0);
  });

  it('bossHpMult scales independently of base hpMult', () => {
    expect(bossHpMult(10)).toBeCloseTo(8 * Math.pow(1.05, 1));
    expect(bossHpMult(100)).toBeCloseTo(8 * Math.pow(1.05, 10));
    expect(bossHpMult(1)).toBeCloseTo(8);
  });
});
