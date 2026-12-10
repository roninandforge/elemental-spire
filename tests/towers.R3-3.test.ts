import { describe, it, expect } from 'vitest';
import towersData from '../src/data/towers.json';
import { towerStats } from '../src/sim/towers';

describe('towers R3-3 level clamp', () => {
  it('clamps level above maxLevel to max-level stats', () => {
    const max = towersData.maxLevel;
    const high = towerStats('arc_coil', max + 10);
    const maxed = towerStats('arc_coil', max);
    expect(high.damage).toBeCloseTo(maxed.damage, 6);
    expect(high.range).toBeCloseTo(maxed.range, 6);
    expect(high.burnDps).toBe(maxed.burnDps);
  });

  it('mortar burnDps clamps at maxLevel', () => {
    const max = towersData.maxLevel;
    const high = towerStats('mortar', 99);
    const maxed = towerStats('mortar', max);
    expect(high.burnDps).toBeCloseTo(maxed.burnDps as number, 6);
  });
});
