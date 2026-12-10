import { describe, it, expect } from 'vitest';
import { waveAnnouncement, elementForWave, isBossWave, waveCount } from '../src/sim/waves';

describe('waves R2-2', () => {
  it('composes element, boss, counts, clearBonus without rng', () => {
    const a = waveAnnouncement(10);
    expect(a.wave).toBe(10);
    expect(a.element).toBe(elementForWave(10));
    expect(a.isBoss).toBe(isBossWave(10));
    expect(a.counts.swarmer + a.counts.runner + a.counts.brute).toBe(waveCount(10));
    expect(a.clearBonus).toBe(20 + 4 * 10);
  });
  it('immutable payload', () => {
    const a = waveAnnouncement(4);
    const b = waveAnnouncement(4);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});

describe('waveAnnouncement matches the generated wave (phase review)', () => {
  it('counts equal the kinds actually spawned', async () => {
    const { generateWave, waveAnnouncement } = await import('../src/sim/waves');
    const { Rng } = await import('../src/sim/rng');
    for (const n of [1, 3, 4, 10, 37]) {
      const plan = generateWave(n, new Rng(n));
      const c = waveAnnouncement(n).counts;
      for (const k of ['swarmer', 'runner', 'brute'] as const)
        expect(plan.spawns.filter(s => s.kind === k).length).toBe(c[k]);
    }
  });
});

