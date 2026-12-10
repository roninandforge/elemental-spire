import type { Element, EnemyKind, SpawnEntry, WavePlan } from './types';
import { ELEMENT_ORDER } from './types';
import type { Rng } from './rng';
import wavesData from '../data/waves.json';

const d = wavesData as {
  baseCount: number;
  countPerWave: number;
  countQuad: number;
  hpGrowth: number;
  spawnInterval: number;
  minSpawnInterval: number;
  intervalDecay: number;
  runnerFromWave: number;
  runnerShare: number;
  bruteFromWave: number;
  bruteShare: number;
  clearBonusBase: number;
  clearBonusPerWave: number;
};

const BOSS_EVERY = 10;
const BOSS_HP_BASE = 8;
const BOSS_HP_GROWTH = 1.05;

export function elementForWave(n: number): Element {
  return ELEMENT_ORDER[(n - 1) % 4] as Element;
}

export function waveCount(n: number): number {
  return Math.floor(d.baseCount + d.countPerWave * (n - 1) + d.countQuad * (n - 1) * (n - 1));
}

export function hpMultForWave(n: number): number {
  return Math.pow(d.hpGrowth, n - 1);
}

export function spawnIntervalForWave(n: number): number {
  const raw = d.spawnInterval * Math.pow(d.intervalDecay, n - 1);
  return Math.max(d.minSpawnInterval, raw);
}

/** Enemy counts per kind for wave n (shares rounded down, at least 1 each once unlocked; total = waveCount). */
export function waveCounts(n: number): { swarmer: number; runner: number; brute: number } {
  const count = waveCount(n);
  let runnerCount = 0;
  let bruteCount = 0;
  if (n >= d.runnerFromWave) {
    runnerCount = Math.max(1, Math.floor(count * d.runnerShare));
  }
  if (n >= d.bruteFromWave) {
    bruteCount = Math.max(1, Math.floor(count * d.bruteShare));
  }
  // keep total <= count
  if (runnerCount + bruteCount > count) {
    bruteCount = Math.max(0, count - runnerCount);
  }
  const swarmerCount = Math.max(0, count - runnerCount - bruteCount);
  return { swarmer: swarmerCount, runner: runnerCount, brute: bruteCount };
}

/** Grace window (s) before wave n's first spawn; the game loop waits this long — spawn `at` stays index x interval. */
export function spawnStartDelay(n: number): number {
  return Math.min(3, 0.5 + 0.1 * (n - 1));
}

export function isBossWave(n: number): boolean {
  return n > 0 && n % BOSS_EVERY === 0;
}

export function bossCountForWave(n: number): number {
  return isBossWave(n) ? 1 : 0;
}

export function bossHpMult(n: number): number {
  return BOSS_HP_BASE * Math.pow(BOSS_HP_GROWTH, Math.floor(n / BOSS_EVERY));
}

/** fusion-v2 p1: the boss(es) of wave n, one interval behind its last spawn; the game appends them (a boss drops a
 *  Core). Kept out of generateWave so the regular wave (counts, ordering, hpMult) is unchanged. */
export function bossSpawns(n: number, plan: WavePlan): SpawnEntry[] {
  const interval = spawnIntervalForWave(n), last = plan.spawns.length ? plan.spawns[plan.spawns.length - 1].at : -interval;
  return Array.from({ length: bossCountForWave(n) }, (_, i) =>
    ({ at: last + (i + 1) * interval, kind: 'boss' as const, element: plan.element, hpMult: hpMultForWave(n) * bossHpMult(n) }));
}

export function generateWave(n: number, rng: Rng): WavePlan {
  const count = waveCount(n);
  const element = elementForWave(n);
  const hpMult = hpMultForWave(n);
  const interval = spawnIntervalForWave(n);

  const { swarmer: swarmerCount, runner: runnerCount, brute: bruteCount } = waveCounts(n);

  const kinds: Array<'swarmer' | 'runner' | 'brute'> = [];
  for (let i = 0; i < swarmerCount; i++) kinds.push('swarmer');
  for (let i = 0; i < runnerCount; i++) kinds.push('runner');
  for (let i = 0; i < bruteCount; i++) kinds.push('brute');

  rng.shuffle(kinds);

  // Brutes never first and never two in a row (R2-3, F2-1). Swap passes left trailing pairs, so when the shuffle
  // breaks either rule, rebuild deterministically: keep the non-brutes in shuffled order and spread the brutes
  // evenly into the gaps after them. With brutes <= non-brutes that satisfies both rules; with more brutes than
  // non-brutes some pairs are unavoidable and the spread keeps runs as short as possible. Uses no rng.
  const broken = kinds[0] === 'brute' || kinds.some((k, i) => k === 'brute' && kinds[i + 1] === 'brute');
  const others = kinds.filter((k) => k !== 'brute');
  if (broken && others.length > 0) {
    const b = kinds.length - others.length;
    const gaps = others.length;
    kinds.length = 0;
    others.forEach((k, g) => {
      kinds.push(k);
      const here = Math.floor(((g + 1) * b) / gaps) - Math.floor((g * b) / gaps);
      for (let x = 0; x < here; x++) kinds.push('brute');
    });
  }

  const spawns: SpawnEntry[] = kinds.map((kind, idx) => ({
    at: idx * interval, // spec: spawn times = index x interval (the grace window is applied by the game loop)
    kind,
    element,
    hpMult,
  }));

  const clearBonus = d.clearBonusBase + d.clearBonusPerWave * n;

  return { wave: n, element, spawns, clearBonus };
}

export interface WaveAnnouncement {
  wave: number;
  element: Element;
  isBoss: boolean;
  counts: { swarmer: number; runner: number; brute: number };
  clearBonus: number;
}

export function waveAnnouncement(n: number): WaveAnnouncement {
  return {
    wave: n,
    element: elementForWave(n),
    isBoss: isBossWave(n),
    counts: waveCounts(n),
    clearBonus: d.clearBonusBase + d.clearBonusPerWave * n,
  };
}

/** R3-4: total seconds spanned by wave n's spawns (count × interval). Pure, finite, >= 0. */
export function waveSpawnDurationSec(n: number): number {
  return waveCount(n) * spawnIntervalForWave(n);
}

/** R3-4: true when wave n's spawn duration exceeds maxSec (default 120). Pure. */
export function isWaveOverBudget(n: number, maxSec: number = 120): boolean {
  return waveSpawnDurationSec(n) > maxSec;
}

export function enemyKindsForWave(n: number): EnemyKind[] {
  // Only kinds that exist in the game (EnemyKind); later kinds are added here when types.ts and enemies.json gain them.
  const kinds: EnemyKind[] = ['swarmer'];
  if (n >= d.runnerFromWave) kinds.push('runner');
  if (n >= d.bruteFromWave) kinds.push('brute');
  return kinds;
}

export function newKindUnlockedAt(n: number): EnemyKind | null {
  if (n === 1) return 'swarmer';
  if (n === d.runnerFromWave) return 'runner';
  if (n === d.bruteFromWave) return 'brute';
  return null;
}
