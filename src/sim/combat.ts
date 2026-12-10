import { Element, Enemy, ELEMENT_ORDER } from './types';
import gameData from '../data/game.json';
import enemiesData from '../data/enemies.json';

const SLOW_FLOOR = enemiesData.enemies as Record<string, { slowFloor?: number }>;   // fusion-v2 p3: the boss resists slows

const STRONG = gameData.elementStrong;
const WEAK = gameData.elementWeak;

/**
 * Returns the elemental multiplier for an attack.
 * - `strong` if defender is the element immediately after attacker in ELEMENT_ORDER (wrapping).
 * - `weak` if defender is the same element as attacker.
 * - 1 otherwise.
 */
export function elementMultiplier(
  attacker: Element,
  defender: Element,
  strong: number = STRONG,
  weak: number = WEAK
): number {
  if (attacker === defender) return weak;
  const idx = ELEMENT_ORDER.indexOf(attacker);
  const next = ELEMENT_ORDER[(idx + 1) % ELEMENT_ORDER.length];
  if (defender === next) return strong;
  return 1;
}

/**
 * Applies a hit to an enemy. Returns the actual damage dealt, the multiplier used, and whether
 * this hit killed the enemy, and the overkill (damage beyond remaining hp, >= 0). No-op (dealt 0) if the enemy is already dead.
 *
 * Formula: dealt = max(1, raw * mult - effectiveArmor), capped at remaining hp.
 * effectiveArmor = max(0, e.armor - e.shred)  (uses the enemy's *current* accumulated shred).
 * After damage resolution, opts.shred is added to e.shred for future hits.
 */
export function damageEnemy(
  e: Enemy,
  raw: number,
  element: Element,
  opts?: { shred?: number; pierce?: boolean }
): { dealt: number; mult: number; killed: boolean; overkill: number } {
  if (!e.alive) return { dealt: 0, mult: 1, killed: false, overkill: 0 };

  // R3-1: clamp and validate inputs at the boundary.
  if (!Number.isFinite(raw)) raw = 0;
  raw = Math.max(0, raw);
  let shred = opts?.shred;
  if (shred !== undefined) {
    if (!Number.isFinite(shred)) shred = 0;
    shred = Math.max(0, shred);
  }

  const mult = elementMultiplier(element, e.element);
  const effectiveArmor = opts?.pierce ? 0 : Math.max(0, e.armor - e.shred);   // fusion-v2: pierce ignores armour
  let dealt = Math.max(1, raw * mult - effectiveArmor);
  dealt = Math.min(dealt, e.hp);
  // Overkill: damage beyond what the enemy could absorb (towers module may retarget on high overkill).
  const overkill = Math.max(0, raw * mult - effectiveArmor - dealt);

  e.hp -= dealt;

  let killed = false;
  if (e.hp <= 0) {
    e.hp = 0;
    e.alive = false;
    killed = true;
  }

  if (shred) {
    e.shred += shred;
  }

  return { dealt, mult, killed, overkill };
}

/**
 * Applies a slow effect. Keeps the strongest (lowest factor) while the existing slow is still
 * active; refreshes duration to max(existing, now + duration).
 * Returns whether this was a fresh application (previous slow expired) and the effective factor now in effect.
 */
export function applySlow(e: Enemy, factor: number, duration: number, now: number): { refreshed: boolean; effective: number } {
  // R3-1: validate inputs; on violation return the previous effective value unchanged.
  if (!Number.isFinite(factor) || !Number.isFinite(duration) || !Number.isFinite(now)) {
    return { refreshed: false, effective: e.slowFactor };
  }
  // clamp factor to [0.05, 1]; a kind's slowFloor (the boss: 0.5) raises the floor, so stacked freezes cannot pin it
  factor = Math.min(1, Math.max(SLOW_FLOOR[e.kind]?.slowFloor ?? 0.05, factor));
  duration = Math.max(0, duration);

  const refreshed = now >= e.slowUntil;
  if (refreshed) {
    // Previous slow expired — apply fresh
    e.slowFactor = factor;
  } else {
    // Still active — keep the stronger (lower) factor
    e.slowFactor = Math.min(e.slowFactor, factor);
  }
  e.slowUntil = Math.max(e.slowUntil, now + duration);
  return { refreshed, effective: e.slowFactor };
}

/**
 * Applies a burn effect. Keeps the higher DPS while the existing burn is still active;
 * refreshes duration to max(existing, now + duration).
 * Returns whether this was a fresh application (previous burn expired) and the effective DPS now in effect.
 */
export function applyBurn(e: Enemy, dps: number, duration: number, now: number): { refreshed: boolean; effective: number } {
  // R3-1: validate inputs; on violation return the previous effective value unchanged.
  if (!Number.isFinite(dps) || !Number.isFinite(duration) || !Number.isFinite(now)) {
    return { refreshed: false, effective: e.burnDps };
  }
  // clamp dps to >= 0, duration to >= 0
  dps = Math.max(0, dps);
  duration = Math.max(0, duration);

  const refreshed = now >= e.burnUntil;
  if (refreshed) {
    // Previous burn expired — apply fresh
    e.burnDps = dps;
  } else {
    // Still active — keep the higher DPS
    e.burnDps = Math.max(e.burnDps, dps);
  }
  e.burnUntil = Math.max(e.burnUntil, now + duration);
  return { refreshed, effective: e.burnDps };
}

/**
 * Ticks status effects for one frame. Expires slow/burn when past their end times, and applies
 * burn damage (fire element) for the given dt. Burn ticks ignore armour and the minimum-1 rule.
 * Returns total damage dealt this tick and whether the enemy was killed by burn.
 */
export function tickStatuses(e: Enemy, dt: number, now: number): { dealt: number; killed: boolean; mult: number; expired: { slow: boolean; burn: boolean } } {
  let totalDealt = 0;
  let killed = false;
  let burnMult = 1;

  // Track whether each status was active last frame but has now passed its end time.
  const slowActiveLastFrame = e.slowUntil > 0 && (now - dt) < e.slowUntil;
  const burnActiveLastFrame = e.burnUntil > 0 && (now - dt) < e.burnUntil;

  // Expire slow
  if (now >= e.slowUntil) {
    e.slowFactor = 1;
  }

  // Burn: apply damage if active and enemy alive, otherwise expire
  if (now < e.burnUntil && e.alive) {
    const mult = elementMultiplier('fire', e.element);
    burnMult = mult;
    let dealt = e.burnDps * dt * mult;
    // No armour subtraction, no min-1 rule for burn ticks
    dealt = Math.min(dealt, e.hp);

    if (dealt > 0) {
      e.hp -= dealt;
      totalDealt += dealt;
      if (e.hp <= 0) {
        e.hp = 0;
        e.alive = false;
        killed = true;
      }
    }
  } else if (now >= e.burnUntil) {
    // Burn expired — reset
    e.burnDps = 0;
  }

  // mult is the element multiplier applied to burn when damage was dealt, else 1
  const mult = totalDealt > 0 ? burnMult : 1;

  const expired = {
    slow: slowActiveLastFrame && now >= e.slowUntil,
    burn: burnActiveLastFrame && now >= e.burnUntil,
  };
  // Note: slowUntil was already possibly unchanged; recompute expired using captured threshold.
  // The above slow expired flag should be based on the pre-expiry end time. Since e.slowUntil
  // is unchanged on expiry path (we only reset slowFactor), it still holds the end time.

  return { dealt: totalDealt, killed, mult, expired };
}

