import type {
  Element, Enemy, GameState, Projectile, SimEvent,
  TargetPriority, TileCoord, Tower, TowerType, Vec2,
} from './types';
import { Rng } from './rng';
import towersData from '../data/towers.json';
import fusionsData from '../data/fusions.json';
import { damageEnemy, applySlow, applyBurn } from './combat';
import { enemiesInRange, selectTarget, predictPosition } from './enemies';
import { fusedStats, isFused, fireFused, resolveFusedShell, resolveShatterBolt } from './fusion';
import { modStats } from './shop';
import { powerMult } from './synergy';

const TD = towersData as { maxLevel: number; sellRefund: number; towers: Record<string, any> };
const FD = fusionsData as { maxLevel: number; towers: Record<string, any> };

export function towerStats(type: TowerType, level: number): {
  cost: number; upgradeCost: number[];
  range: number; cooldown: number; damage: number; element: Element;
  chain?: number; chainRange?: number; chainFalloff?: number;
  slow?: number; slowDuration?: number;
  minRange?: number; splashRadius?: number; burnDps?: number; burnDuration?: number;
  shellSpeed?: number;
  critChance?: number; critMult?: number; shredPerHit?: number; boltSpeed?: number;
  perLevel: number;
} {
  if (isFused(type)) {
    return fusedStats(type, level);
  }
  const d = TD.towers[type];
  const pl = d.perLevel as number;
  // R3-3: clamp requested level to data maxLevel so out-of-range levels return max-level stats.
  const lvl = Math.min(level, TD.maxLevel);
  const damage = d.damage !== undefined ? d.damage * (1 + pl * (lvl - 1)) : 0;
  const range = d.range + 0.15 * (lvl - 1);
  const burnDps = d.burnDps !== undefined ? d.burnDps * (1 + pl * (lvl - 1)) : undefined;
  return {
    cost: d.cost,
    upgradeCost: d.upgradeCost,
    range,
    cooldown: d.cooldown,
    damage,
    element: d.element as Element,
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
    perLevel: pl,
  };
}

export function createTower(id: number, type: TowerType, tile: TileCoord): Tower {
  const d = (TD.towers[type] ?? { element: FD.towers[type].elements[0], cost: 0 }) as any;
  const center: Vec2 = { x: tile.tx + 0.5, y: tile.ty + 0.5 };
  return {
    id,
    type,
    element: d.element as Element,
    tile: { ...tile },
    pos: center,
    level: 1,
    cooldown: 0,
    priority: 'first',
    kills: 0,
    damageDealt: 0,
    spent: d.cost as number,
  };
}

export interface CombatCtx {
  state: GameState;
  rng: Rng;
  dt: number;
  emit(ev: SimEvent): void;
  onKill(e: Enemy, towerId: number): void;
}

export function dealDamage(
  ctx: CombatCtx,
  towerId: number,
  e: Enemy,
  raw: number,
  element: Element,
  opts?: { shred?: number; crit?: boolean; mult?: number; pierce?: boolean },
): { dealt: number; mult: number; killed: boolean } {
  const tower = ctx.state.towers.find((t: Tower) => t.id === towerId);
  if (tower) raw *= powerMult(ctx.state, tower);   // fusion-v2 p3 class synergy x fusion-v3 grade
  const res = damageEnemy(e, raw, element, opts?.shred !== undefined || opts?.pierce ? { shred: opts.shred, pierce: opts.pierce } : undefined);
  if (tower) tower.damageDealt += res.dealt;
  ctx.emit({
    t: 'hit',
    enemyId: e.id,
    element,
    at: { ...e.pos },
    amount: res.dealt,
    crit: opts?.crit ?? false,
    mult: res.mult,
  });
  // onKill is invoked exactly once here, only when this hit actually killed the enemy,
  // and is credited to the tower that dealt the killing blow (towerId).
  if (res.killed) ctx.onKill(e, towerId);
  return { dealt: res.dealt, mult: res.mult, killed: res.killed };
}

function dist(a: Vec2, b: Vec2): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

function aliveEnemies(state: GameState): Enemy[] {
  return state.enemies.filter((e: Enemy) => e.alive);
}

export function updateTowers(ctx: CombatCtx): void {
  const state = ctx.state;
  // R3-1: compute the alive-enemy list once per update pass; reuse it for every tower and chain.
  const alive = aliveEnemies(state);
  for (const tower of state.towers) {
    if (tower.cooldown > 0) {
      tower.cooldown = Math.max(0, tower.cooldown - ctx.dt);
      if (tower.cooldown > 0) continue;
    }
    const stats = modStats(towerStats(tower.type, tower.level), state.shop, tower.type);   // R1: shop mods
    const center = tower.pos;
    const rng = ctx.rng;

    if (isFused(tower.type)) {
      const target = selectTarget(alive, center, stats.range, tower.priority, stats.minRange ?? 0);
      if (!target) continue;
      fireFused(ctx, tower, target, stats);
      continue;
    }

    if (tower.type === 'arc_coil') {
      const target = selectTarget(alive, center, stats.range, tower.priority);
      if (!target) continue;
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
        dealDamage(ctx, tower.id, cur, raw, tower.element);
        k++;
        if (k > chain) break;
        // R1-2: rank eligible enemies by remaining path distance to the Spire first,
        // then by Euclidean distance from the previous hit, so chains follow the threat column.
        let next: Enemy | null = null;
        let bestRemaining = Infinity;
        let bestDist = Infinity;
        let bestId = Infinity;
        for (const e of alive) {
          // p3 review: `alive` is a pass-start snapshot; skip enemies an earlier tower killed this tick.
          if (!e.alive || hit.has(e.id)) continue;
          const d = dist(e.pos, cur.pos);
          if (d > chainRange + 1e-9) continue;
          const remaining = state.grid.pathLength - e.distance;
          if (
            remaining < bestRemaining - 1e-9 ||
            (Math.abs(remaining - bestRemaining) <= 1e-9 && d < bestDist - 1e-9) ||
            (Math.abs(remaining - bestRemaining) <= 1e-9 && Math.abs(d - bestDist) <= 1e-9 && e.id < bestId)
          ) {
            bestRemaining = remaining;
            bestDist = d;
            bestId = e.id;
            next = e;
          }
        }
        cur = next;
      }
      ctx.emit({ t: 'shot', towerId: tower.id, element: tower.element, from: { ...center }, to: points });
      tower.cooldown = stats.cooldown;
    } else if (tower.type === 'frost_spire') {
      const inRange = enemiesInRange(alive, center, stats.range);
      if (inRange.length === 0) continue;
      for (const e of inRange) {
        dealDamage(ctx, tower.id, e, stats.damage, tower.element);
        applySlow(e, stats.slow ?? 1, stats.slowDuration ?? 0, state.time);
      }
      ctx.emit({ t: 'pulse', towerId: tower.id, element: tower.element, at: { ...center }, radius: stats.range });
      tower.cooldown = stats.cooldown;
    } else if (tower.type === 'mortar') {
      const minRange = stats.minRange ?? 0;
      const target = selectTarget(alive, center, stats.range, tower.priority, minRange);
      if (!target) continue;
      const flightTime = dist(center, target.pos) / (stats.shellSpeed ?? 1);
      const aim = predictPosition(target, state.grid, flightTime, state.time);
      const proj: Projectile = {
        id: state.nextId++,
        towerId: tower.id,
        element: tower.element,
        from: { ...center },
        to: { ...aim },
        targetId: -1,
        speed: stats.shellSpeed ?? 1,
        travelled: 0,
        total: dist(center, aim),
        damage: stats.damage,
        splashRadius: stats.splashRadius ?? 0,
        crit: false,
      };
      // Burn (dps, duration) is read from the tower's current stats when the shell lands (Projectile has no burn fields).
      state.projectiles.push(proj);
      ctx.emit({ t: 'shot', towerId: tower.id, element: tower.element, from: { ...center }, to: [aim] });
      tower.cooldown = stats.cooldown;
    } else if (tower.type === 'ballista') {
      const target = selectTarget(alive, center, stats.range, tower.priority);
      if (!target) continue;
      // Roll crit with ctx.rng (shared RNG), not a local Math.random.
      const crit = rng.chance(stats.critChance ?? 0);
      const raw = crit ? stats.damage * (stats.critMult ?? 1) : stats.damage;
      const proj: Projectile = {
        id: state.nextId++,
        towerId: tower.id,
        element: tower.element,
        from: { ...center },
        to: { ...target.pos },
        targetId: target.id,
        speed: stats.boltSpeed ?? 1,
        travelled: 0,
        total: dist(center, target.pos),
        damage: raw,
        splashRadius: 0,
        crit,
      };
      state.projectiles.push(proj);
      ctx.emit({ t: 'shot', towerId: tower.id, element: tower.element, from: { ...center }, to: [{ ...target.pos }] });
      tower.cooldown = stats.cooldown;
    }
  }
}

export function updateProjectiles(ctx: CombatCtx): void {
  const state = ctx.state;
  const survivors: Projectile[] = [];
  for (const p of state.projectiles) {
    const step = p.speed * ctx.dt;
    // Homing bolt: restart the leg from its current point toward the live target, so from→to stays a straight line.
    if (p.targetId >= 0) {
      const t = state.enemies.find((e: Enemy) => e.id === p.targetId);
      if (t && t.alive) {
        const frac = p.total > 0 ? Math.min(1, p.travelled / p.total) : 1;
        const cur: Vec2 = { x: p.from.x + (p.to.x - p.from.x) * frac, y: p.from.y + (p.to.y - p.from.y) * frac };
        p.from = cur;
        p.to = { ...t.pos };
        p.travelled = 0;
        p.total = dist(cur, t.pos);
      }
    }
    p.travelled += step;
    const arrived = p.travelled >= p.total - 1e-9;
    if (arrived) {
      // arrival point
      const arrival: Vec2 = { ...p.to };
      if (p.fx) {
        resolveFusedShell(ctx, p, arrival);
      } else if (p.splashRadius > 0) {
        // mortar splash
        const tower = state.towers.find((t: Tower) => t.id === p.towerId);
        const stats = tower ? towerStats(tower.type, tower.level) : null;
        const burnDps = (stats?.burnDps ?? 0) * (tower ? powerMult(state, tower) : 1);   // burns take synergy x grade
        const burnDur = stats?.burnDuration ?? 0;
        const inSplash = state.enemies.filter((e: Enemy) => e.alive && dist(e.pos, arrival) <= p.splashRadius + 1e-9);
        for (const e of inSplash) {
          dealDamage(ctx, p.towerId, e, p.damage, p.element);
          // applyBurn keeps the higher dps and the later end (spec rule 5); R3-4's skip reverted.
          if (burnDps > 0) applyBurn(e, burnDps, burnDur, state.time);
        }
        ctx.emit({ t: 'explode', element: p.element, at: arrival, radius: p.splashRadius });
      } else {
        // bolt
        const target = state.enemies.find((e: Enemy) => e.id === p.targetId);
        if (target && target.alive) {
          const tower = state.towers.find((t: Tower) => t.id === p.towerId);
          if (tower && tower.type === 'shatter_ballista') { resolveShatterBolt(ctx, p, target, tower); }
          else {
          // shred is applied to the target on hit (ballista shredPerHit, scaled by level via tower stats).
          const shred = tower ? (towerStats(tower.type, tower.level).shredPerHit ?? 0) : 0;
          dealDamage(ctx, p.towerId, target, p.damage, p.element, { shred, crit: p.crit });
          }
        }
      }
      // remove (don't push)
    } else {
      survivors.push(p);
    }
  }
  state.projectiles = survivors;
}
