import { Rng } from '../src/sim/rng';

// Reference mulberry32 sequences (canonical implementation, computed independently of src/sim/rng.ts).
// Pins the spec's "Rng is mulberry32": any change to the core mixing breaks these.
const GOLDEN: Record<number, number[]> = {
  1: [0.6270739405881613, 0.002735721180215478, 0.5274470399599522, 0.9810509674716741, 0.9683778982143849],
  42: [0.6011037519201636, 0.44829055899754167, 0.8524657934904099, 0.6697340414393693, 0.17481389874592423],
  123456: [0.38233304349705577, 0.7972629074938595, 0.9965302373748273, 0.16001168475486338, 0.20857197884470224],
};

describe('Rng is canonical mulberry32', () => {
  for (const [seed, seq] of Object.entries(GOLDEN)) {
    it(`seed ${seed} yields the reference sequence`, () => {
      const r = new Rng(Number(seed));
      expect(seq.map(() => r.next())).toEqual(seq);
    });
  }
});
