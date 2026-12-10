import { describe, it, expect } from 'vitest';
import { isBossWave } from '../src/sim/waves';

describe('waves R1-1 boss wave', () => {
  it('isBossWave false for 9 and 11', () => {
    expect(isBossWave(9)).toBe(false);
    expect(isBossWave(11)).toBe(false);
  });

  it('isBossWave true for 10', () => {
    expect(isBossWave(10)).toBe(true);
  });

  it('isBossWave true for 1000', () => {
    expect(isBossWave(1000)).toBe(true);
  });
});
