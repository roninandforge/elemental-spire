/**
 * Mulberry32 deterministic PRNG.
 * Pure logic — no DOM, no Math.random.
 */
export class Rng {
  private state: number;

  constructor(seed: number) {
    this.state = seed | 0;
  }

  /** Returns a float in [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), 1 | t);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns a float in [a, b). */
  range(a: number, b: number): number {
    return a + this.next() * (b - a);
  }

  /** Returns an integer in [a, b] inclusive. */
  int(a: number, b: number): number {
    return a + Math.floor(this.next() * (b - a + 1));
  }

  /** Alias of int() that normalizes argument order to [min(a,b), max(a,b)]. */
  intRange(a: number, b: number): number {
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    return this.int(lo, hi);
  }

  /** Returns a random element from the array. */
  pick<T>(arr: T[]): T {
    return arr[this.int(0, arr.length - 1)];
  }

  /** Returns true with probability p. */
  chance(p: number): boolean {
    return this.next() < p;
  }

  /**
   * In-place Fisher-Yates shuffle using this RNG. Returns the same array for chaining.
   */
  shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = this.int(0, i);
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  /**
   * Weighted random selection. `weights[i]` is the relative weight of `items[i]`.
   * All weights must be non-negative and at least one must be positive.
   * Uses half-open intervals [cumulative, cumulative + weight) so exact boundaries select the later item.
   */
  weightedPick<T>(items: T[], weights: number[]): T {
    if (items.length === 0) throw new Error('weightedPick: items must not be empty');
    if (items.length !== weights.length) throw new Error('weightedPick: items and weights must have same length');

    const clamped = new Array<number>(weights.length);
    let total = 0;
    let lastPositiveIndex = -1;

    for (let i = 0; i < weights.length; i++) {
      const w = weights[i] ?? 0;
      if (w < 0) throw new Error('weightedPick: weights must be non-negative');
      const cw = Number.isFinite(w) && w > 0 ? w : 0;
      clamped[i] = cw;
      total += cw;
      if (cw > 0) lastPositiveIndex = i;
    }

    if (!Number.isFinite(total) || total <= 0) throw new Error('weightedPick: at least one weight must be positive');

    const target = this.next() * total;
    let cumulative = 0;
    for (let i = 0; i < clamped.length; i++) {
      const w = clamped[i];
      if (w > 0 && target < cumulative + w) return items[i];
      cumulative += w;
    }

    if (lastPositiveIndex < 0) throw new Error('weightedPick: at least one weight must be positive');
    return items[lastPositiveIndex];
  }

  /**
   * Rolls a weighted index from `weights` only.
   * Negative, NaN, and infinite weights are clamped to 0. Returns -1 when the input is empty,
   * no positive weight remains, or the total overflows to non-finite; in that case it does not
   * consume RNG state. Uses half-open intervals [cumulative, cumulative + weight).
   */
  weightedIndex(weights: number[]): number {
    if (weights.length === 0) return -1;

    const clamped = new Array<number>(weights.length);
    let total = 0;
    let lastPositiveIndex = -1;

    for (let i = 0; i < weights.length; i++) {
      const w = weights[i] ?? 0;
      const cw = Number.isFinite(w) && w > 0 ? w : 0;
      clamped[i] = cw;
      total += cw;
      if (cw > 0) lastPositiveIndex = i;
    }

    if (!Number.isFinite(total) || total <= 0) return -1;

    const target = this.next() * total;
    let cumulative = 0;
    for (let i = 0; i < clamped.length; i++) {
      const w = clamped[i];
      if (w > 0 && target < cumulative + w) return i;
      cumulative += w;
    }

    return lastPositiveIndex;
  }

  /** Returns the current internal state (for serialization). */
  getState(): number {
    return this.state;
  }

  /** Restores the internal state from a previously saved value. */
  setState(state: number): void {
    this.state = state | 0;
  }
}

