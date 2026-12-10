import { Rng } from '../src/sim/rng';

function rngWithNext(value: number): Rng {
  const rng = new Rng(0);
  (rng as unknown as { next: () => number }).next = () => value;
  return rng;
}

describe('F1-1: weighted selection half-open intervals', () => {
  it('forced next()=0 skips leading zero-weight items', () => {
    const probe = new Rng(1);
    probe.setState(-0x6d2b79f5 | 0);
    expect(probe.next()).toBe(0);

    const pickRng = new Rng(1);
    pickRng.setState(-0x6d2b79f5 | 0);
    expect(pickRng.weightedPick(['zero', 'one'], [0, 1])).toBe('one');

    const indexRng = new Rng(1);
    indexRng.setState(-0x6d2b79f5 | 0);
    expect(indexRng.weightedIndex([0, 1])).toBe(1);

    const multiRng = new Rng(1);
    multiRng.setState(-0x6d2b79f5 | 0);
    expect(multiRng.weightedPick(['z1', 'z2', 'one'], [0, 0, 1])).toBe('one');
  });

  it('exact cumulative boundaries select the later interval', () => {
    expect(rngWithNext(0.5).weightedPick(['a', 'b'], [1, 1])).toBe('b');
    expect(rngWithNext(0.5).weightedIndex([1, 1])).toBe(1);

    expect(rngWithNext(0.5).weightedPick(['a', 'b'], [2, 2])).toBe('b');
    expect(rngWithNext(0.5).weightedIndex([2, 2])).toBe(1);
  });

  it('target=0 selects the first positive interval, not zero-weight items', () => {
    expect(rngWithNext(0).weightedPick(['zero-a', 'zero-b', 'positive'], [0, 0, 1])).toBe('positive');
    expect(rngWithNext(0).weightedIndex([0, 0, 1])).toBe(2);
  });

  it('target inside an interval selects that interval', () => {
    expect(rngWithNext(0.25).weightedPick(['a', 'b'], [1, 1])).toBe('a');
    expect(rngWithNext(0.25).weightedIndex([1, 1])).toBe(0);
    expect(rngWithNext(0.75).weightedPick(['a', 'b'], [1, 1])).toBe('b');
    expect(rngWithNext(0.75).weightedIndex([1, 1])).toBe(1);
  });
});

