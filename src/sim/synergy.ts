// fusion-v2 p3: class synergy. A tower's class is its attack type: the kit `delivery`, else fusions.json `classOf` (the base and
// pre-kit dual towers). Every tower whose class has n towers on the field deals synergy[min(n, 4)] x damage.
import type { GameState, Tower, TowerType } from './types';
import fusionsData from '../data/fusions.json';

const FD = fusionsData as any;
const SYN = FD.synergy as number[];

export type TowerClass = 'chain' | 'rail' | 'shell' | 'pulse' | 'bolt';

export function classOf(type: TowerType): TowerClass {
  return (FD.towers[type]?.delivery ?? FD.classOf[type]) as TowerClass;
}

export function className(c: TowerClass): string {
  return FD.classes[c];
}

/** towers of `c` on the field */
export function classCount(state: GameState, c: TowerClass): number {
  let n = 0;
  for (const t of state.towers) if (classOf(t.type) === c) n++;
  return n;
}

export function synergyFor(n: number): number {
  return SYN[Math.min(n, SYN.length - 1)];
}

export function synergyMult(state: GameState, tower: Tower): number {
  return synergyFor(classCount(state, classOf(tower.type)));
}

// fusion-v3 p0: the fusion grade. The lower input level picks it: fuseMinLevel -> 0, +1 -> Veteran, +2 -> Elite.
const GRADES = FD.grades as { name: string; mult: number }[];

export const gradeFor = (aLevel: number, bLevel: number): number =>
  Math.max(0, Math.min(GRADES.length - 1, Math.min(aLevel, bLevel) - FD.fuseMinLevel));
export const gradeName = (g = 0): string => GRADES[g]?.name ?? '';
export const gradeMult = (g = 0): number => GRADES[g]?.mult ?? 1;

/** "Veteran Tempest Array"; a standard grade adds nothing */
export const gradedName = (name: string, g = 0): string => (gradeName(g) ? `${gradeName(g)} ${name}` : name);

/** every damage multiplier a tower carries: class synergy x fusion grade */
export function powerMult(state: GameState, tower: Tower): number {
  return synergyMult(state, tower) * gradeMult(tower.grade);
}
