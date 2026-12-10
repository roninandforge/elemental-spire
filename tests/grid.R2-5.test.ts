import { Rng } from '../src/sim/rng';

describe('Rng.intRange (R2-5)', () => {
  it('is deterministic for the same seed', () => {
    const a = new Rng(1234);
    const b = new Rng(1234);
    for (let i = 0; i < 100; i++) {
      expect(a.intRange(2, 9)).toBe(b.intRange(2, 9));
    }
  });

  it('normalizes reversed arguments to the same sequence as int(min, max)', () => {
    const a = new Rng(77);
    const b = new Rng(77);
    for (let i = 0; i < 100; i++) {
      expect(a.intRange(9, 2)).toBe(b.int(2, 9));
    }
  });

  it('normalizes reversed negative arguments to the same sequence as int(min, max)', () => {
    const a = new Rng(8);
    const b = new Rng(8);
    for (let i = 0; i < 100; i++) {
      expect(a.intRange(-1, -5)).toBe(b.int(-5, -1));
    }
  });

  it('matches int for already-ordered arguments', () => {
    const a = new Rng(99);
    const b = new Rng(99);
    for (let i = 0; i < 100; i++) {
      expect(a.intRange(3, 7)).toBe(b.int(3, 7));
    }
  });

  it('returns integers within the normalized bounds', () => {
    const rng = new Rng(5);
    for (let i = 0; i < 1000; i++) {
      const v = rng.intRange(4, 12);
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(4);
      expect(v).toBeLessThanOrEqual(12);

      const w = rng.intRange(-3, 0);
      expect(Number.isInteger(w)).toBe(true);
      expect(w).toBeGreaterThanOrEqual(-3);
      expect(w).toBeLessThanOrEqual(0);
    }
  });

  it('returns the only value when both arguments are equal', () => {
    const rng = new Rng(1);
    for (let i = 0; i < 20; i++) {
      expect(rng.intRange(8, 8)).toBe(8);
      expect(rng.intRange(-4, -4)).toBe(-4);
    }
  });
});

describe('Rng.weightedIndex (R2-5)', () => {
  it('is deterministic for the same seed', () => {
    const a = new Rng(321);
    const b = new Rng(321);
    const weights = [1, 4, 2];
    for (let i = 0; i < 100; i++) {
      expect(a.weightedIndex(weights)).toBe(b.weightedIndex(weights));
    }
  });

  it('returns an index within bounds for valid weights', () => {
    const rng = new Rng(10);
    const weights = [2, 5, 3];
    for (let i = 0; i < 1000; i++) {
      const idx = rng.weightedIndex(weights);
      expect(idx).toBeGreaterThanOrEqual(0);
      expect(idx).toBeLessThan(weights.length);
    }
  });

  it('matches weightedPick for valid positive weights', () => {
    const a = new Rng(31);
    const b = new Rng(31);
    const weights = [1, 2, 5];
    const items = weights.map((_, i) => i);
    for (let i = 0; i < 100; i++) {
      expect(a.weightedIndex(weights)).toBe(b.weightedPick(items, weights));
    }
  });

  it('respects relative weights statistically', () => {
    const rng = new Rng(999);
    const weights = [1, 3, 6];
    const counts = [0, 0, 0];
    const n = 10000;

    for (let i = 0; i < n; i++) {
      counts[rng.weightedIndex(weights)]++;
    }

    expect(counts[0] / n).toBeGreaterThan(0.05);
    expect(counts[0] / n).toBeLessThan(0.15);
    expect(counts[1] / n).toBeGreaterThan(0.25);
    expect(counts[1] / n).toBeLessThan(0.35);
    expect(counts[2] / n).toBeGreaterThan(0.55);
    expect(counts[2] / n).toBeLessThan(0.65);
  });

  it('never selects entries with zero weight', () => {
    const rng = new Rng(12);
    for (let i = 0; i < 500; i++) {
      expect(rng.weightedIndex([0, 7, 0])).toBe(1);
    }
  });

  it('clamps negative weights to zero', () => {
    const rng = new Rng(13);
    for (let i = 0; i < 500; i++) {
      expect(rng.weightedIndex([-4, 2])).toBe(1);
    }
  });

  it('clamps non-finite weights to zero', () => {
    const rng = new Rng(14);
    for (let i = 0; i < 500; i++) {
      expect(rng.weightedIndex([Number.NaN, Number.POSITIVE_INFINITY, 3])).toBe(2);
      expect(rng.weightedIndex([Number.NEGATIVE_INFINITY, 0])).toBe(-1);
    }
  });

  it('returns -1 for empty weights without consuming RNG state', () => {
    const rng = new Rng(20);
    const before = rng.getState();
    expect(rng.weightedIndex([])).toBe(-1);
    expect(rng.getState()).toBe(before);
  });

  it('returns -1 when no positive weight remains without consuming RNG state', () => {
    const rng = new Rng(21);
    const before = rng.getState();
    expect(rng.weightedIndex([0, -1, Number.NaN])).toBe(-1);
    expect(rng.getState()).toBe(before);
  });

  it('returns -1 when the total overflows to non-finite without consuming RNG state', () => {
    const rng = new Rng(23);
    const before = rng.getState();
    expect(rng.weightedIndex([Number.MAX_VALUE, Number.MAX_VALUE])).toBe(-1);
    expect(rng.getState()).toBe(before);
  });

  it('returns the only index for a single positive weight', () => {
    const rng = new Rng(22);
    for (let i = 0; i < 50; i++) {
      expect(rng.weightedIndex([0.5])).toBe(0);
    }
  });

  it('consumes RNG state for a valid roll', () => {
    const rng = new Rng(30);
    const before = rng.getState();
    rng.weightedIndex([1, 2]);
    expect(rng.getState()).not.toBe(before);
  });
});

