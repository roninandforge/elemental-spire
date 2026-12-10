import type { Enemy, Hazard, Projectile, Tower, Vec2 } from './types';
import { applySlow, applyBurn } from './combat';
import { enemiesInRange, selectTarget, predictPosition } from './enemies';
import { dealDamage } from './towers';
import type { CombatCtx } from './towers';
import { bestElement } from './fusion';
import { powerMult } from './synergy';

/**
 * fusion-v2 (2026-11-03): data-driven towers. A tower is a `delivery` (how it picks and reaches enemies)
 * plus a payload every hit applies, both read from its fusions.json entry — so pure, tier-3 and apex towers are
 * data, not code. The six M2 duals keep their own hand-written paths in fusion.ts.
 *
 * Deliveries: pulse (all in range) · chain (target + `chain` jumps, x chainFalloff each) · rail (instant line to
 * max range, pierceWidth) · bolt (homing projectile) · shell (ground projectile, splashRadius, optional napalm).
 * Payload, in order: crit (critChance x critMult; always on a slowed target when critOnSlow) · shock (shockMult
 * when the target is slowed AND burning) · damage (bestElement, shredPerHit, pierce = armour ignored) · slow ·
 * freeze (every freezeEvery-th volley: speed x0.05 for freezeDuration) · burn.
 */
export type Kit = Record<string, any>;

const near = (a: Vec2, b: Vec2, r: number) => Math.hypot(a.x - b.x, a.y - b.y) <= r + 1e-9;

/** One hit of a kit tower's payload on `e`. `freeze` is decided once per volley by the caller. */
export function kitHit(ctx: CombatCtx, tower: Tower, s: Kit, e: Enemy, raw: number, freeze: boolean): void {
  if (!e.alive) return;
  const now = ctx.state.time, slowed = e.slowUntil > now;
  const crit = !!s.critChance && ((s.critOnSlow && slowed) || ctx.rng.chance(s.critChance));
  if (crit) raw *= s.critMult ?? 1;
  if (s.shockMult && slowed && e.burnUntil > now && e.burnDps > 0) raw *= s.shockMult;
  dealDamage(ctx, tower.id, e, raw, bestElement(tower, e), { shred: s.shredPerHit ?? 0, crit, pierce: !!s.pierce });
  if (s.slow) applySlow(e, s.slow, s.slowDuration ?? 0, now);
  if (freeze) applySlow(e, 0.05, s.freezeDuration ?? 0, now);
  if (s.burnDps) applyBurn(e, s.burnDps * powerMult(ctx.state, tower), s.burnDuration ?? 0, now);   // burns take synergy x grade
}

/** Chain jump order (same rule as Arc Coil): nearest-to-Spire first, then nearest, then lowest id. */
function nextInChain(ctx: CombatCtx, alive: Enemy[], hit: Set<number>, from: Vec2, range: number): Enemy | null {
  let next: Enemy | null = null, bestRem = Infinity, bestD = Infinity;
  for (const e of alive) {
    if (!e.alive || hit.has(e.id)) continue;
    const d = Math.hypot(e.pos.x - from.x, e.pos.y - from.y);
    if (d > range + 1e-9) continue;
    const rem = ctx.state.grid.pathLength - e.distance;
    if (rem < bestRem - 1e-9 || (Math.abs(rem - bestRem) <= 1e-9 && (d < bestD - 1e-9 || (Math.abs(d - bestD) <= 1e-9 && e.id < next!.id)))) {
      next = e; bestRem = rem; bestD = d;
    }
  }
  return next;
}

export function fireKit(ctx: CombatCtx, tower: Tower, s: Kit, target: Enemy): void {
  const state = ctx.state, c = tower.pos, alive = state.enemies.filter((e) => e.alive);
  const freeze = !!s.freezeEvery && ((tower.shots = (tower.shots ?? 0) + 1) % s.freezeEvery === 0);
  const shot = (to: Vec2[]) => ctx.emit({ t: 'shot', towerId: tower.id, element: tower.element, from: { ...c }, to });
  switch (s.delivery) {
    case 'pulse': {
      const inRange = enemiesInRange(alive, c, s.range);
      if (!inRange.length) return;
      for (const e of inRange) kitHit(ctx, tower, s, e, s.damage, freeze);
      ctx.emit({ t: 'pulse', towerId: tower.id, element: tower.element, at: { ...c }, radius: s.range });
      break;
    }
    case 'chain': {
      const hit = new Set<number>(), pts: Vec2[] = [];
      for (let cur: Enemy | null = target, k = 0; cur && k <= (s.chain ?? 0); k++) {
        hit.add(cur.id); pts.push({ ...cur.pos });
        kitHit(ctx, tower, s, cur, s.damage * Math.pow(s.chainFalloff ?? 1, k), freeze);
        cur = nextInChain(ctx, alive, hit, cur.pos, s.chainRange ?? 0);
      }
      shot(pts);
      break;
    }
    case 'rail': {
      const dx = target.pos.x - c.x, dy = target.pos.y - c.y, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
      for (const e of alive) {
        const t = Math.max(0, Math.min(s.range, (e.pos.x - c.x) * ux + (e.pos.y - c.y) * uy));
        if (near(e.pos, { x: c.x + ux * t, y: c.y + uy * t }, s.pierceWidth ?? 0)) kitHit(ctx, tower, s, e, s.damage, freeze);
      }
      shot([{ ...c }, { x: c.x + ux * s.range, y: c.y + uy * s.range }]);
      break;
    }
    case 'bolt': case 'shell': {
      const shell = s.delivery === 'shell', speed = (shell ? s.shellSpeed : s.boltSpeed) ?? 1;
      const to = shell ? predictPosition(target, state.grid, Math.hypot(c.x - target.pos.x, c.y - target.pos.y) / speed, state.time) : { ...target.pos };
      const p: Projectile = { id: state.nextId++, towerId: tower.id, element: tower.element, from: { ...c }, to, targetId: shell ? -1 : target.id,
        speed, travelled: 0, total: Math.hypot(c.x - to.x, c.y - to.y), damage: s.damage, splashRadius: shell ? s.splashRadius ?? 0 : 0, crit: false, fx: 'kit', freeze };
      state.projectiles.push(p);   // crits are rolled on landing; the volley's freeze rides along
      shot([{ ...to }]);
      break;
    }
    default: return;
  }
  tower.cooldown = s.cooldown;
}

/** A kit projectile landed: a bolt hits its live target, a shell splashes and may leave napalm. */
export function resolveKit(ctx: CombatCtx, p: Projectile, at: Vec2, tower: Tower | undefined, s: Kit | null): void {
  const state = ctx.state;
  if (!tower || !s) return;
  if (p.targetId >= 0) {
    const t = state.enemies.find((e) => e.id === p.targetId);
    if (t?.alive) kitHit(ctx, tower, s, t, p.damage, !!p.freeze);
    return;
  }
  for (const e of state.enemies) if (e.alive && near(e.pos, at, p.splashRadius)) kitHit(ctx, tower, s, e, p.damage, !!p.freeze);
  ctx.emit({ t: 'explode', element: p.element, at: { ...at }, radius: p.splashRadius });
  if (s.groundDps) {
    (state.hazards ??= []).push({ towerId: tower.id, at: { ...at }, radius: s.groundRadius ?? p.splashRadius, dps: s.groundDps * powerMult(state, tower), until: state.time + (s.groundDuration ?? 0) });
    ctx.emit({ t: 'napalm', at: { ...at }, radius: s.groundRadius ?? p.splashRadius, duration: s.groundDuration ?? 0 });
  }
}

/** Napalm ground: every live enemy standing in a patch keeps a burn of the patch's dps topped up (0.5 s). */
export function tickHazards(state: { time: number; enemies: Enemy[]; hazards?: Hazard[] }): void {
  if (!state.hazards?.length) return;
  state.hazards = state.hazards.filter((h) => h.until > state.time);
  for (const h of state.hazards) for (const e of state.enemies) if (e.alive && near(e.pos, h.at, h.radius)) applyBurn(e, h.dps, 0.5, state.time);
}
