import type { Enemy, EnemyKind, Element, GridState, Vec2, TargetPriority } from './types';
import enemiesData from '../data/enemies.json';
import { positionAt } from './grid';

const ENEMIES = enemiesData.enemies as Record<
  EnemyKind,
  { hp: number; armor: number; speed: number; reward: number; xp: number; leakDamage: number; radius: number }
>;

export function createEnemy(id: number, kind: EnemyKind, element: Element, hpMult: number, grid: GridState): Enemy {
  const base = ENEMIES[kind];
  const hp = base.hp * hpMult;
  const e: Enemy = {
    id,
    kind,
    element,
    hp,
    maxHp: hp,
    armor: base.armor,
    baseSpeed: base.speed,
    distance: 0,
    pos: positionAt(grid, 0),
    slowFactor: 1,
    slowUntil: 0,
    burnDps: 0,
    burnUntil: 0,
    shred: 0,
    reward: base.reward,
    xp: base.xp,
    leakDamage: base.leakDamage,
    alive: true,
    leaked: false,
  };
  return e;
}

export function currentSpeed(e: Enemy, now: number): number {
  const factor = e.slowUntil > now ? e.slowFactor : 1;
  return e.baseSpeed * factor;
}

export function moveEnemy(e: Enemy, dt: number, now: number, grid: GridState, mult = 1): void {
  if (!e.alive || e.leaked) return;
  const speed = currentSpeed(e, now) * mult;   // R2: mult = wall slow
  e.distance += speed * dt;
  if (e.distance >= grid.pathLength) {
    e.distance = grid.pathLength;
    e.pos = positionAt(grid, e.distance);
    e.leaked = true;
    e.alive = false;
  } else {
    e.pos = positionAt(grid, e.distance);
  }
}

export function enemiesInRange(enemies: Enemy[], center: Vec2, radius: number): Enemy[] {
  const out: Enemy[] = [];
  const r2 = radius * radius;
  for (const e of enemies) {
    if (!e.alive) continue;
    const dx = e.pos.x - center.x;
    const dy = e.pos.y - center.y;
    if (dx * dx + dy * dy <= r2) out.push(e);
  }
  return out;
}

export function selectTarget(
  enemies: Enemy[],
  center: Vec2,
  range: number,
  priority: TargetPriority,
  minRange: number = 0,
): Enemy | null {
  const min2 = minRange * minRange;
  const max2 = range * range;
  const candidates: Enemy[] = [];
  for (const e of enemies) {
    if (!e.alive) continue;
    const dx = e.pos.x - center.x;
    const dy = e.pos.y - center.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < min2 - 1e-12) continue;
    if (d2 > max2 + 1e-12) continue;
    candidates.push(e);
  }
  if (candidates.length === 0) return null;

  let best = candidates[0];
  for (const e of candidates) {
    let cmp = 0;
    switch (priority) {
      case 'first':
        cmp = e.distance - best.distance;
        break;
      case 'last':
        cmp = best.distance - e.distance;
        break;
      case 'strongest':
        cmp = e.hp - best.hp;
        break;
      case 'weakest':
        cmp = best.hp - e.hp;
        break;
      case 'closest': {
        const db = (best.pos.x - center.x) ** 2 + (best.pos.y - center.y) ** 2;
        const de = (e.pos.x - center.x) ** 2 + (e.pos.y - center.y) ** 2;
        cmp = db - de;
        break;
      }
    }
    if (cmp > 0) {
      best = e;
    } else if (cmp === 0 && e.id < best.id) {
      best = e;
    }
  }
  return best;
}

export function predictPosition(e: Enemy, grid: GridState, seconds: number, now: number): Vec2 {
  const horizon = Math.max(0, seconds);
  let remaining = horizon;
  let dist = e.distance;
  const slowEnd = e.slowUntil;
  if (slowEnd > now && remaining > 0) {
    const slowedDuration = Math.min(remaining, slowEnd - now);
    dist += e.baseSpeed * e.slowFactor * slowedDuration;
    remaining -= slowedDuration;
  }
  if (remaining > 0) {
    dist += e.baseSpeed * remaining;
  }
  const futureDist = Math.min(grid.pathLength, dist);
  return positionAt(grid, futureDist);
}

export function enemyStatuses(e: Enemy, now: number): Array<'slow' | 'burn' | 'shred'> {
  const out: Array<'slow' | 'burn' | 'shred'> = [];
  if (e.slowUntil > now) out.push('slow');
  if (e.burnUntil > now && e.burnDps > 0) out.push('burn'); // a zero-dps burn (clamped input) does no damage: not shown
  if (e.shred > 0) out.push('shred');
  return out;
}

export function isLeakThreat(e: Enemy, grid: GridState, threshold: number = 0.15): boolean {
  if (!e.alive) return false;
  const remaining = grid.pathLength - e.distance;
  return remaining <= grid.pathLength * threshold + 1e-9;
}
