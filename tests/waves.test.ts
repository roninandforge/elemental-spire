import { describe, it, expect } from 'vitest';
import { Rng } from '../src/sim/rng';
import { elementForWave, waveCount, hpMultForWave, spawnIntervalForWave, generateWave } from '../src/sim/waves';

describe('waves', () => {
  it('rotates elements lightning ice fire physical', () => {
    expect(elementForWave(1)).toBe('lightning');
    expect(elementForWave(2)).toBe('ice');
    expect(elementForWave(3)).toBe('fire');
    expect(elementForWave(4)).toBe('physical');
    expect(elementForWave(5)).toBe('lightning');
  });

  it('counts grow with n', () => {
    expect(waveCount(1)).toBe(8);
    expect(waveCount(2)).toBeGreaterThan(waveCount(1));
    expect(waveCount(10)).toBeGreaterThan(waveCount(5));
  });

  it('hpMult grows', () => {
    expect(hpMultForWave(1)).toBe(1);
    expect(hpMultForWave(2)).toBeCloseTo(1.11);
  });

  it('interval never below min', () => {
    for (let n = 1; n <= 1000; n++) {
      const iv = spawnIntervalForWave(n);
      expect(iv).toBeGreaterThanOrEqual(0.18);
      expect(Number.isFinite(iv)).toBe(true);
    }
  });

  it('runners/brutes only from unlock waves', () => {
    const plan1 = generateWave(1, new Rng(1));
    expect(plan1.spawns.every(s => s.kind === 'swarmer')).toBe(true);
    const plan2 = generateWave(2, new Rng(1));
    expect(plan2.spawns.every(s => s.kind === 'swarmer')).toBe(true);
    const plan3 = generateWave(3, new Rng(1));
    expect(plan3.spawns.some(s => s.kind === 'runner')).toBe(true);
    const plan4 = generateWave(4, new Rng(1));
    expect(plan4.spawns.some(s => s.kind === 'brute')).toBe(true);
  });

  it('spawns sorted by time, first not brute', () => {
    for (let n = 1; n <= 20; n++) {
      const plan = generateWave(n, new Rng(42));
      for (let i = 1; i < plan.spawns.length; i++) {
        expect(plan.spawns[i].at).toBeGreaterThanOrEqual(plan.spawns[i - 1].at);
      }
      if (plan.spawns.length > 0) expect(plan.spawns[0].kind).not.toBe('brute');
    }
  });

  it('deterministic same seed', () => {
    const a = generateWave(7, new Rng(99));
    const b = generateWave(7, new Rng(99));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('generateWave(1000) finite', () => {
    const plan = generateWave(1000, new Rng(1));
    expect(plan.spawns.length).toBe(waveCount(1000));
    expect(plan.spawns.every(s => Number.isFinite(s.at) && Number.isFinite(s.hpMult))).toBe(true);
    expect(Number.isFinite(plan.clearBonus)).toBe(true);
  });

  it('shares: runners floor(count*0.25), brutes floor(count*0.12), at least 1 each once unlocked (phase review)', () => {
    for (const n of [3, 4, 5, 10, 50]) {
      const plan = generateWave(n, new Rng(n));
      const c = waveCount(n);
      const runners = plan.spawns.filter(s => s.kind === 'runner').length;
      const brutes = plan.spawns.filter(s => s.kind === 'brute').length;
      expect(plan.spawns.length).toBe(c);
      expect(runners).toBe(Math.max(1, Math.floor(c * 0.25)));
      expect(brutes).toBe(n >= 4 ? Math.max(1, Math.floor(c * 0.12)) : 0);
    }
  });

  it('wave 1000 numbers match the data formulas (phase review)', () => {
    expect(waveCount(1000)).toBe(Math.floor(8 + 2.2 * 999 + 0.04 * 999 * 999));
    expect(hpMultForWave(1000)).toBeCloseTo(Math.pow(1.11, 999) , -40);
    expect(spawnIntervalForWave(1000)).toBe(0.18);
    expect(generateWave(1000, new Rng(1)).clearBonus).toBe(20 + 4 * 1000);
  });
});
