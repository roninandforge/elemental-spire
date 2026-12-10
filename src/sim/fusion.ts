import type { Element, Enemy, Projectile, Tower, TowerType, Vec2, FusedTowerType, Tier3TowerType, ApexTowerType } from './types';
import fusionsData from '../data/fusions.json';
import { applySlow, applyBurn, elementMultiplier } from './combat';
import { enemiesInRange, selectTarget, predictPosition } from './enemies';
import { dealDamage } from './towers';
import type { CombatCtx } from './towers';
import { fireKit, resolveKit } from './kit';
import { powerMult } from './synergy';

const FD = fusionsData as any;
const MAX_LEVEL = FD.maxLevel as number;
const RECIPES = FD.recipes as Record<string, string>;
const RECIPES3 = FD.recipes3 as Record<string, string>;   // fusion-v2 p1: "<tier-2>+<base>" -> tier 3
const FUSED_TOWERS = FD.towers as Record<string, any>;
const APEX = FD.apex as Record<string, { area: string; line: string }>;   // fusion-v2 p2: dominant element -> Apex ids
const PARENT3: Record<string, string> = Object.fromEntries(Object.entries(RECIPES3).map(([k, v]) => [v, k.split('+')[0]]));
const FUSED_TYPES: ReadonlySet<string> = new Set([...Object.values(RECIPES), ...Object.values(RECIPES3),
  ...Object.values(APEX).flatMap((f) => [f.area, f.line])]);

export function isFused(type: TowerType): boolean {
  return FUSED_TYPES.has(type);
}

/** 1 for a base tower, else the fusions.json tier (2 dual/pure, 3 Core-fused, 4 Apex). */
export function tierOf(type: TowerType): number {
  return FUSED_TOWERS[type]?.tier ?? 1;
}

/** fusion-v2 p1: the tier-3 tower a tier-2 tower and a base tower make, in either order; null when neither is a tier-2. */
export function fusion3Result(a: TowerType, b: TowerType): Tier3TowerType | null {
  const [t2, base] = tierOf(a) === 2 ? [a, b] : [b, a];
  return tierOf(t2) === 2 && tierOf(base) === 1 ? (RECIPES3[`${t2}+${base}`] as Tier3TowerType) ?? null : null;
}

/** fusion-v2 p2: the tier-2 tower a tier-3 tower was made from. */
export function parent3(type: TowerType): TowerType | undefined {
  return PARENT3[type] as TowerType | undefined;
}

/** fusion-v2 p2: the Apex two tier-3 towers make, `a` first (it survives): the element most common across both towers'
 *  six slots picks the family (a tie goes to the one named first in a's then b's elements); a's delivery picks the form
 *  (rail and bolt: line; chain, shell, pulse: area). Null unless both are tier 3 from different tier-2 towers. */
export function apexResult(a: TowerType, b: TowerType): ApexTowerType | null {
  if (tierOf(a) !== 3 || tierOf(b) !== 3 || PARENT3[a] === PARENT3[b]) return null;
  const slots: Element[] = [...FUSED_TOWERS[a].elements, ...FUSED_TOWERS[b].elements];
  const n = (e: Element) => slots.filter((x) => x === e).length;
  const dom = slots.reduce((best, e) => (n(e) > n(best) ? e : best));
  const line = ['rail', 'bolt'].includes(FUSED_TOWERS[a].delivery);
  return (APEX[dom]?.[line ? 'line' : 'area'] as ApexTowerType) ?? null;
}

export function fusionResult(a: TowerType, b: TowerType): FusedTowerType | null {
  if (isFused(a) || isFused(b)) return null;   // fusion-v2: a === b is a pure fusion when a recipe names it
  const order = ['arc_coil', 'frost_spire', 'mortar', 'ballista'];
  const ia = order.indexOf(a);
  const ib = order.indexOf(b);
  if (ia < 0 || ib < 0) return null;
  const [first, second] = ia < ib ? [a, b] : [b, a];
  const key = `${first}+${second}`;
  const res = RECIPES[key];
  if (!res) return null;
  return res as FusedTowerType;
}

export function fusedStats(type: TowerType, level: number): any {
  const d = FUSED_TOWERS[type];
  if (!d) return null;
  const pl = d.perLevel as number;
  const lvl = Math.min(level, MAX_LEVEL);
  const damage = d.damage !== undefined ? d.damage * (1 + pl * (lvl - 1)) : 0;
  const range = d.range + 0.15 * (lvl - 1);
  const burnDps = d.burnDps !== undefined ? d.burnDps * (1 + pl * (lvl - 1)) : undefined;
  if (d.delivery) return { ...d, cost: 0, range, damage, burnDps, element: d.elements[0] as Element,   // fusion-v2 kit: the whole entry
    ...(d.groundDps !== undefined ? { groundDps: d.groundDps * (1 + pl * (lvl - 1)) } : {}) };
  return {
    cost: 0,
    upgradeCost: d.upgradeCost,
    range,
    cooldown: d.cooldown,
    damage,
    element: (d.elements ? d.elements[0] : undefined) as Element,
    elements: d.elements,
    chain: d.chain,
    chainRange: d.chainRange,
    chainFalloff: d.chainFalloff,
    slow: d.slow,
    slowDuration: d.slowDuration,
    minRange: d.minRange,
    splashRadius: d.splashRadius,
    burnDps,
    burnDuration: d.burnDuration,
    shellSpeed: d.shellSpeed,
    critChance: d.critChance,
    critMult: d.critMult,
    shredPerHit: d.shredPerHit,
    boltSpeed: d.boltSpeed,
    pierceWidth: d.pierceWidth,
    arcDamage: d.arcDamage,
    arcs: d.arcs,
    arcRange: d.arcRange,
    shockMult: d.shockMult,
    perLevel: pl,
  };
}

export function bestElement(tower: Tower, enemy: Enemy): Element {
  const els: Element[] = (tower.elements as Element[]) ?? [tower.element];
  if (els.length === 0) return tower.element;
  let best = els[0];
  let bestMult = elementMultiplier(best, enemy.element);
  for (let i = 1; i < els.length; i++) {
    const m = elementMultiplier(els[i], enemy.element);
    if (m > bestMult) {
      best = els[i];
      bestMult = m;
    }
  }
  return best;
}

export function fireFused(ctx: CombatCtx, tower: Tower, target: Enemy, modded?: any): void {
  const state = ctx.state;
  const stats: any = fusedStats(tower.type, tower.level);
  if (stats.delivery) return fireKit(ctx, tower, modded ?? stats, target);
  const center = tower.pos;
  const alive = state.enemies.filter((e: Enemy) => e.alive);

  if (tower.type === 'cryo_arc') {
    const points: Vec2[] = [];
    const hit = new Set<number>();
    let cur: Enemy | null = target;
    let k = 0;
    const chain = stats.chain ?? 0;
    const chainRange = stats.chainRange ?? 0;
    const falloff = stats.chainFalloff ?? 1;
    while (cur && !hit.has(cur.id)) {
      hit.add(cur.id);
      points.push({ ...cur.pos });
      const raw = stats.damage * Math.pow(falloff, k);
      const el = bestElement(tower, cur);
      dealDamage(ctx, tower.id, cur, raw, el);
      applySlow(cur, stats.slow ?? 1, stats.slowDuration ?? 0, state.time);
      k++;
      if (k > chain) break;
      let next: Enemy | null = null;
      let bestRemaining = Infinity;
      let bestDist = Infinity;
      let bestId = Infinity;
      for (const e of alive) {
        if (!e.alive || hit.has(e.id)) continue;
        const d = Math.hypot(e.pos.x - cur.pos.x, e.pos.y - cur.pos.y);
        if (d > chainRange + 1e-9) continue;
        const remaining = state.grid.pathLength - e.distance;
        if (remaining < bestRemaining - 1e-9 ||
            (Math.abs(remaining - bestRemaining) <= 1e-9 && d < bestDist - 1e-9) ||
            (Math.abs(remaining - bestRemaining) <= 1e-9 && Math.abs(d - bestDist) <= 1e-9 && e.id < bestId)) {
          bestRemaining = remaining; bestDist = d; bestId = e.id; next = e;
        }
      }
      cur = next;
    }
    ctx.emit({ t: 'shot', towerId: tower.id, element: tower.element, from: { ...center }, to: points });
    tower.cooldown = stats.cooldown;
  } else if (tower.type === 'plasma_mortar') {
    const minRange = stats.minRange ?? 0;
    const t = selectTarget(alive, center, stats.range, tower.priority, minRange);
    if (!t) return;
    const flightTime = Math.hypot(center.x - t.pos.x, center.y - t.pos.y) / (stats.shellSpeed ?? 1);
    const aim = predictPosition(t, state.grid, flightTime, state.time);
    const proj: Projectile = {
      id: state.nextId++,
      towerId: tower.id,
      element: tower.element,
      from: { ...center },
      to: { ...aim },
      targetId: -1,
      speed: stats.shellSpeed ?? 1,
      travelled: 0,
      total: Math.hypot(center.x - aim.x, center.y - aim.y),
      damage: stats.damage,
      splashRadius: stats.splashRadius ?? 0,
      crit: false,
      fx: 'plasma',
    };
    state.projectiles.push(proj);
    ctx.emit({ t: 'shot', towerId: tower.id, element: tower.element, from: { ...center }, to: [aim] });
    tower.cooldown = stats.cooldown;
  } else if (tower.type === 'rail_coil') {
    const dirx = target.pos.x - center.x;
    const diry = target.pos.y - center.y;
    const len = Math.hypot(dirx, diry) || 1;
    const ux = dirx / len;
    const uy = diry / len;
    const end: Vec2 = { x: center.x + ux * stats.range, y: center.y + uy * stats.range };
    const pw = stats.pierceWidth ?? 0;
    const enemies = alive.filter((e) => {
      const ax = e.pos.x - center.x, ay = e.pos.y - center.y;
      const t = (ax * ux + ay * uy);
      const clamped = Math.max(0, Math.min(stats.range, t));
      const closestX = center.x + ux * clamped;
      const closestY = center.y + uy * clamped;
      const d = Math.hypot(e.pos.x - closestX, e.pos.y - closestY);
      return d <= pw + 1e-9;
    });
    for (const e of enemies) {
      const el = bestElement(tower, e);
      dealDamage(ctx, tower.id, e, stats.damage, el, { shred: stats.shredPerHit });
    }
    ctx.emit({ t: 'shot', towerId: tower.id, element: tower.element, from: { ...center }, to: [{ ...center }, end] });
    tower.cooldown = stats.cooldown;
  } else if (tower.type === 'thermal_lance') {
    const inRange = enemiesInRange(alive, center, stats.range);
    if (inRange.length === 0) return;
    for (const e of inRange) {
      const wasSlowed = e.slowUntil > state.time;
      const wasBurning = e.burnUntil > state.time && e.burnDps > 0;
      const raw = (wasSlowed && wasBurning) ? stats.damage * (stats.shockMult ?? 1) : stats.damage;
      const el = bestElement(tower, e);
      dealDamage(ctx, tower.id, e, raw, el);
      applySlow(e, stats.slow ?? 1, stats.slowDuration ?? 0, state.time);
      applyBurn(e, (stats.burnDps ?? 0) * powerMult(state, tower), stats.burnDuration ?? 0, state.time);   // burns take synergy x grade
    }
    ctx.emit({ t: 'pulse', towerId: tower.id, element: tower.element, at: { ...center }, radius: stats.range });
    tower.cooldown = stats.cooldown;
  } else if (tower.type === 'shatter_ballista') {
    const t = selectTarget(alive, center, stats.range, tower.priority);
    if (!t) return;
    // Crit is decided when the bolt LANDS (resolveShatterBolt): a target slowed then always crits, no rng draw.
    const proj: Projectile = {
      id: state.nextId++,
      towerId: tower.id,
      element: tower.element,
      from: { ...center },
      to: { ...t.pos },
      targetId: t.id,
      speed: stats.boltSpeed ?? 1,
      travelled: 0,
      total: Math.hypot(center.x - t.pos.x, center.y - t.pos.y),
      damage: stats.damage,
      splashRadius: 0,
      crit: false,
    };
    state.projectiles.push(proj);
    ctx.emit({ t: 'shot', towerId: tower.id, element: tower.element, from: { ...center }, to: [{ ...t.pos }] });
    tower.cooldown = stats.cooldown;
  } else if (tower.type === 'siege_cannon') {
    const minRange = stats.minRange ?? 0;
    const t = selectTarget(alive, center, stats.range, tower.priority, minRange);
    if (!t) return;
    const flightTime = Math.hypot(center.x - t.pos.x, center.y - t.pos.y) / (stats.shellSpeed ?? 1);
    const aim = predictPosition(t, state.grid, flightTime, state.time);
    const proj: Projectile = {
      id: state.nextId++,
      towerId: tower.id,
      element: tower.element,
      from: { ...center },
      to: { ...aim },
      targetId: -1,
      speed: stats.shellSpeed ?? 1,
      travelled: 0,
      total: Math.hypot(center.x - aim.x, center.y - aim.y),
      damage: stats.damage,
      splashRadius: stats.splashRadius ?? 0,
      crit: false,
      fx: 'siege',
    };
    state.projectiles.push(proj);
    ctx.emit({ t: 'shot', towerId: tower.id, element: tower.element, from: { ...center }, to: [aim] });
    tower.cooldown = stats.cooldown;
  }
}

/** shatter_ballista bolt landing on its live target: crit (auto when the target is slowed now, else one rng draw),
 *  damage with bestElement and shredPerHit through dealDamage, then applySlow. */
export function resolveShatterBolt(ctx: CombatCtx, p: Projectile, target: Enemy, tower: Tower): void {
  const stats: any = fusedStats(tower.type, tower.level);
  const crit = target.slowUntil > ctx.state.time ? true : ctx.rng.chance(stats.critChance ?? 0);
  const raw = crit ? p.damage * (stats.critMult ?? 1) : p.damage;
  dealDamage(ctx, p.towerId, target, raw, bestElement(tower, target), { shred: stats.shredPerHit ?? 0, crit });
  applySlow(target, stats.slow ?? 1, stats.slowDuration ?? 0, ctx.state.time);
}

export function resolveFusedShell(ctx: CombatCtx, p: Projectile, at: Vec2): void {
  const state = ctx.state;
  const tower = state.towers.find((t: Tower) => t.id === p.towerId);
  const stats: any = tower ? fusedStats(tower.type, tower.level) : null;
  const splashR = p.splashRadius ?? 0;
  if (p.fx === 'kit') return resolveKit(ctx, p, at, tower, stats);

  if (p.fx === 'plasma') {
    const burnDps = (stats?.burnDps ?? 0) * (tower ? powerMult(state, tower) : 1);   // burns take synergy x grade
    const burnDur = stats?.burnDuration ?? 0;
    const inSplash = state.enemies.filter((e: Enemy) => e.alive && Math.hypot(e.pos.x - at.x, e.pos.y - at.y) <= splashR + 1e-9);
    for (const e of inSplash) {
      const el = tower ? bestElement(tower, e) : (p.element as Element);
      dealDamage(ctx, p.towerId, e, p.damage, el);
      if (burnDps > 0) applyBurn(e, burnDps, burnDur, state.time);
    }
    ctx.emit({ t: 'explode', element: p.element, at: { ...at }, radius: splashR });
    const arcs = stats?.arcs ?? 0;
    const arcRange = stats?.arcRange ?? 0;
    const arcDamage = stats?.arcDamage ?? 0;
    const outside = state.enemies.filter((e: Enemy) => e.alive && Math.hypot(e.pos.x - at.x, e.pos.y - at.y) > splashR + 1e-9);
    outside.sort((a, b) => Math.hypot(a.pos.x - at.x, a.pos.y - at.y) - Math.hypot(b.pos.x - at.x, b.pos.y - at.y));
    let count = 0;
    for (const e of outside) {
      if (count >= arcs) break;
      if (Math.hypot(e.pos.x - at.x, e.pos.y - at.y) > arcRange + 1e-9) continue;
      const el = tower ? bestElement(tower, e) : (p.element as Element);
      dealDamage(ctx, p.towerId, e, p.damage * arcDamage, el);
      count++;
    }
  } else if (p.fx === 'siege') {
    const burnDps = (stats?.burnDps ?? 0) * (tower ? powerMult(state, tower) : 1);   // burns take synergy x grade
    const burnDur = stats?.burnDuration ?? 0;
    const shred = stats?.shredPerHit ?? 0;
    const inSplash = state.enemies.filter((e: Enemy) => e.alive && Math.hypot(e.pos.x - at.x, e.pos.y - at.y) <= splashR + 1e-9);
    for (const e of inSplash) {
      const el = tower ? bestElement(tower, e) : (p.element as Element);
      dealDamage(ctx, p.towerId, e, p.damage, el, { shred });
      if (burnDps > 0) applyBurn(e, burnDps, burnDur, state.time);
    }
    ctx.emit({ t: 'explode', element: p.element, at: { ...at }, radius: splashR });
  }
}
