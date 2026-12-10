import type {
  Element, Enemy, GameState, Phase, PlaceCheck, Projectile, SimEvent,
  SpawnEntry, TileCoord, Tower, TowerType, Vec2, WavePlan,
} from './types';
import { Rng } from './rng';
import gameData from '../data/game.json';
import towersData from '../data/towers.json';
import fusionsData from '../data/fusions.json';
import enemiesData from '../data/enemies.json';
import { generateGrid, tileCenter, isBuildable, positionAt, planRoute, revealPath, touches, wallFactor, tileIndex, inBounds } from './grid';
import { createEnemy, moveEnemy, currentSpeed } from './enemies';
import { createTower, towerStats, updateTowers, updateProjectiles, dealDamage } from './towers';
import { tickStatuses } from './combat';
import { tickHazards } from './kit';
import { generateWave, bossSpawns, waveCount, hpMultForWave, elementForWave, spawnIntervalForWave } from './waves';
import { isFused, fusionResult, fusion3Result, apexResult, parent3, tierOf } from './fusion';
import { gradeFor } from './synergy';

/** fusion-v3: `{ grade }` for a Veteran or Elite fusion, nothing for a standard one (the check keeps its old shape) */
const graded = (a: number, b: number) => { const grade = gradeFor(a, b); return grade ? { grade } : {}; };
import { newShop, rollShop, takeOffer, pickCost, armoured, mod, reroll, rerollCost, interest } from './shop';

const GD = gameData as {
  startGold: number; spireHp: number; gridWidth: number; gridHeight: number;
  pathLength: number; rockDensity: number; elementStrong: number; elementWeak: number;
  fixedDt: number; startPathLength: number; growPerWave: number; growUntilWave: number;
  wallCost: number; wallSlow: number;
};
const TD = towersData as { maxLevel: number; sellRefund: number; towers: Record<string, { cost: number; upgradeCost: number[]; element: string }> };
const FD = fusionsData as { fuseMinLevel: number; fuseCost: number; maxLevel: number; recipes: Record<string, string>; fuseCost3: number; apexCost: number; apexCores: number; towers: Record<string, { upgradeCost: number[]; elements: Element[] }> };

/** Safe addition for accumulating economy/score values: clamps at Number.MAX_SAFE_INTEGER. */
export function safeAdd(a: number, b: number): number {
  const sum = a + b;
  // F3-3: an infinite operand clamps too (was: returned a). NaN keeps a.
  if (Number.isNaN(sum)) return a;
  if (sum > Number.MAX_SAFE_INTEGER) return Number.MAX_SAFE_INTEGER;
  if (sum < -Number.MAX_SAFE_INTEGER) return -Number.MAX_SAFE_INTEGER;
  return sum;
}

export class Game {
  state: GameState;
  private rng: Rng;
  private shopRng: Rng;   // R1: its own stream, so shop rolls never shift combat
  private events: SimEvent[] = [];

  constructor(seed: number) {
    this.rng = new Rng(seed);
    this.shopRng = new Rng(seed ^ 0x5a09);
    const cfg = { width: GD.gridWidth, height: GD.gridHeight, pathLength: GD.startPathLength, rockDensity: GD.rockDensity };
    // path-plan (v1 R0): plan the whole route now; a map that cannot hold it is re-rolled before anyone sees it.
    let grid = generateGrid(this.rng, cfg);
    for (let maps = 1; !planRoute(grid, this.rng, GD.growPerWave * GD.growUntilWave); maps++) {
      if (maps >= 20) throw new Error(`path-plan: no map held the route (seed ${seed})`);
      grid = generateGrid(this.rng, cfg);
    }
    this.state = {
      seed,
      time: 0,
      phase: 'build',
      wave: 0,
      waveTime: 0,
      plan: null,
      spawnCursor: 0,
      gold: GD.startGold,
      spireHp: GD.spireHp,
      spireMaxHp: GD.spireHp,
      xp: 0,
      cores: 0,
      apexBuilt: false,
      grid,
      shop: newShop(),
      enemies: [],
      towers: [],
      projectiles: [],
      hazards: [],
      nextId: 1,
    };
  }

  private emit(ev: SimEvent): void { this.events.push(ev); }

  drainEvents(): SimEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  private onKill(enemy: Enemy, towerId: number): void {
    this.state.gold = safeAdd(this.state.gold, enemy.reward);
    this.state.xp = safeAdd(this.state.xp, enemy.xp);
    if (towerId >= 0) {
      const t = this.state.towers.find((x) => x.id === towerId);
      if (t) t.kills++;
    }
    this.emit({ t: 'kill', enemyId: enemy.id, towerId, at: { ...enemy.pos }, gold: enemy.reward, xp: enemy.xp, kind: enemy.kind });
    if (enemy.kind === 'boss') {   // fusion-v2 p1: every boss drops a Core
      this.state.cores = (this.state.cores ?? 0) + 1;
      this.emit({ t: 'core', enemyId: enemy.id, at: { ...enemy.pos }, cores: this.state.cores });
    }
  }

  startWave(): boolean {
    if (this.state.phase === 'shop') this.closeShop();   // R1: Space skips the shop
    if (this.state.phase !== 'build') return false;
    const n = this.state.wave + 1;
    const plan = generateWave(n, this.rng);
    plan.spawns.push(...bossSpawns(n, plan));   // fusion-v2 p1
    this.state.wave = n;
    this.state.plan = plan;
    this.state.waveTime = 0;
    this.state.spawnCursor = 0;
    this.state.phase = 'wave';
    this.emit({ t: 'waveStart', wave: n, element: plan.element, count: plan.spawns.length });
    return true;
  }

  /** R1: take open offer `i` (first free, then pickCost gold). */
  /** R1: replace the open offers for gold (rerollCost). */
  shopReroll(): { ok: boolean; reason?: string } {
    const cost = rerollCost(this.state), r = reroll(this.state, this.shopRng);
    if (r.ok) this.emit({ t: 'shopReroll', cost });
    return r;
  }

  shopPick(i: number): { ok: boolean; reason?: string } {
    const o = this.state.shop.offers[i], cost = pickCost(this.state), r = takeOffer(this.state, i);
    if (r.ok) this.emit({ t: 'shopPick', id: o.id, rarity: o.rarity, cost });
    return r;
  }

  closeShop(): void {
    if (this.state.phase !== 'shop') return;
    this.state.shop.offers = [];
    this.state.phase = 'build';
  }

  nextWavePreview(): { wave: number; element: Element; count: number } {
    const n = this.state.wave + 1;
    return { wave: n, element: elementForWave(n), count: waveCount(n) };
  }

  canPlace(type: TowerType, tc: TileCoord): PlaceCheck {
    if (this.state.phase === 'gameover') return { ok: false, reason: 'gameover' };
    if (!isBuildable(this.state.grid, tc)) return { ok: false, reason: 'not buildable' };
    if (this.state.towers.some((t) => t.tile.tx === tc.tx && t.tile.ty === tc.ty)) return { ok: false, reason: 'occupied' };
    if (isFused(type)) return { ok: false, reason: 'fused towers are made by fusing' };
    const cost = (TD.towers[type]?.cost ?? 0) as number;
    if (this.state.gold < cost) return { ok: false, reason: 'not enough gold' };
    return { ok: true };
  }

  placeTower(type: TowerType, tc: TileCoord): Tower | null {
    if (!this.canPlace(type, tc).ok) return null;
    const t = createTower(this.state.nextId++, type, tc);
    const cost = t.spent;
    this.state.gold -= cost;
    this.state.towers.push(t);
    this.emit({ t: 'build', towerId: t.id, type, at: { ...t.pos } });
    return t;
  }

  /** R2: a wall goes on an open tile (no tower) beside the path or planned route; it never changes the route. */
  canPlaceWall(tc: TileCoord): PlaceCheck {
    const s = this.state;
    if (s.phase === 'gameover') return { ok: false, reason: 'gameover' };
    if (!isBuildable(s.grid, tc) || this.towerAt(tc)) return { ok: false, reason: 'not buildable' };
    if (!touches(s.grid, tc, ['path', 'spawn'], true)) return { ok: false, reason: 'not next to the path' };
    if (s.gold < GD.wallCost) return { ok: false, reason: 'not enough gold' };
    return { ok: true };
  }

  placeWall(tc: TileCoord): boolean {
    if (!this.canPlaceWall(tc).ok) return false;
    this.state.gold -= GD.wallCost;
    this.state.grid.tiles[tileIndex(this.state.grid, tc)] = 'wall';
    this.emit({ t: 'wall', on: true, at: tileCenter(tc) });
    return true;
  }

  /** R2: refund sellRefund of the wall's cost, like a tower. */
  sellWall(tc: TileCoord): boolean {
    const g = this.state.grid, i = tileIndex(g, tc);
    if (!inBounds(g, tc) || g.tiles[i] !== 'wall') return false;   // an off-grid tc would alias another tile
    g.tiles[i] = 'empty';
    this.state.gold += Math.floor(GD.wallCost * TD.sellRefund);
    this.emit({ t: 'wall', on: false, at: tileCenter(tc) });
    return true;
  }

  upgradeCost(id: number): number | null {
    const t = this.state.towers.find((x) => x.id === id);
    if (!t) return null;
    const maxLevel = isFused(t.type) ? FD.maxLevel : TD.maxLevel;
    if (t.level >= maxLevel) return null;
    const uc = isFused(t.type) ? FD.towers[t.type].upgradeCost : TD.towers[t.type].upgradeCost;
    return uc[t.level - 1] ?? null;
  }

  upgradeTower(id: number): boolean {
    const t = this.state.towers.find((x) => x.id === id);
    if (!t) return false;
    const maxLevel = isFused(t.type) ? FD.maxLevel : TD.maxLevel;
    if (t.level >= maxLevel) return false;
    const cost = this.upgradeCost(id);
    if (cost === null) return false;
    if (this.state.gold < cost) return false;
    this.state.gold -= cost;
    t.spent += cost;
    t.level += 1;
    this.emit({ t: 'upgrade', towerId: t.id, level: t.level, at: { ...t.pos } });
    return true;
  }

  sellValue(id: number): number {
    const t = this.state.towers.find((x) => x.id === id);
    if (!t) return 0;
    return Math.floor(t.spent * TD.sellRefund);
  }

  sellTower(id: number): boolean {
    const idx = this.state.towers.findIndex((x) => x.id === id);
    if (idx < 0) return false;
    const t = this.state.towers[idx];
    const refund = this.sellValue(id);
    this.state.gold += refund;
    this.state.towers.splice(idx, 1);
    this.emit({ t: 'sell', at: { ...t.pos }, refund });
    const grid = this.state.grid;
    const i = t.tile.ty * grid.width + t.tile.tx;
    if (grid.tiles[i] !== 'spire' && grid.tiles[i] !== 'path' && grid.tiles[i] !== 'spawn') {
      grid.tiles[i] = 'empty';
    }
    return true;
  }

  setPriority(id: number, p: any): void {
    const t = this.state.towers.find((x) => x.id === id);
    if (t) t.priority = p;
  }

  towerAt(tc: TileCoord): Tower | undefined {
    return this.state.towers.find((t) => t.tile.tx === tc.tx && t.tile.ty === tc.ty);
  }

  canFuse(aId: number, bId: number): { ok: boolean; reason?: string; result?: any; cost?: number; tier?: number; grade?: number } {
    if (this.state.phase === 'gameover') return { ok: false, reason: 'gameover' };
    const a = this.state.towers.find((t) => t.id === aId);
    const b = this.state.towers.find((t) => t.id === bId);
    if (!a || !b) return { ok: false, reason: 'missing tower' };
    if (a.id === b.id) return { ok: false, reason: 'same id' };
    if (Math.abs(a.tile.tx - b.tile.tx) + Math.abs(a.tile.ty - b.tile.ty) !== 1) return { ok: false, reason: 'not adjacent' };
    if (tierOf(a.type) === 3 && tierOf(b.type) === 3) {   // fusion-v2 p2: Apex = tier 3 + tier 3 + two Cores
      if (parent3(a.type) === parent3(b.type)) return { ok: false, reason: 'shared parent' };
      if (a.level < FD.fuseMinLevel || b.level < FD.fuseMinLevel) return { ok: false, reason: 'level too low' };
      if (this.state.apexBuilt) return { ok: false, reason: 'apex limit' };
      if ((this.state.cores ?? 0) < FD.apexCores) return { ok: false, reason: 'no core' };
      if (this.state.gold < FD.apexCost) return { ok: false, reason: 'not enough gold' };
      return { ok: true, result: apexResult(a.type, b.type), cost: FD.apexCost, tier: 4, ...graded(a.level, b.level) };
    }
    const t3 = fusion3Result(a.type, b.type);   // fusion-v2 p1: tier-2 + base + a Core
    const tiers = [tierOf(a.type), tierOf(b.type)].sort().join();   // '1,1' tier 2 · '1,2' tier 3 (if a recipe) · else final
    if (!t3 && tiers !== '1,1' && tiers !== '1,2') return { ok: false, reason: 'fused input' };
    if (a.level < FD.fuseMinLevel || b.level < FD.fuseMinLevel) return { ok: false, reason: 'level too low' };
    const result = t3 ?? fusionResult(a.type, b.type), cost = t3 ? FD.fuseCost3 : FD.fuseCost;
    if (!result) return { ok: false, reason: 'no recipe' };
    if (t3 && !(this.state.cores ?? 0)) return { ok: false, reason: 'no core' };
    if (this.state.gold < cost) return { ok: false, reason: 'not enough gold' };
    return { ok: true, result, cost, ...(t3 && { tier: 3 }), ...graded(a.level, b.level) };
  }

  fuseTowers(aId: number, bId: number): Tower | null {
    const check = this.canFuse(aId, bId);
    if (!check.ok) return null;
    let a = this.state.towers.find((t) => t.id === aId)!;
    let b = this.state.towers.find((t) => t.id === bId)!;
    if (check.tier === 3 && isFused(b.type)) [a, b] = [b, a];   // the tier-2 tower survives, whatever the order
    const result = check.result as TowerType, cost = check.cost!;
    this.state.gold -= cost;
    if (check.tier === 3) this.state.cores! -= 1;
    if (check.tier === 4) { this.state.cores! -= FD.apexCores; this.state.apexBuilt = true; }   // the first tower survives
    const fd = FD.towers[result];
    a.type = result;
    a.level = 1;
    if (check.grade) a.grade = check.grade; else delete a.grade;   // fusion-v3: Veteran / Elite from the lower input level
    a.elements = [...fd.elements] as Element[];   // a copy: never alias the JSON data
    a.element = fd.elements[0] as Element;
    a.spent = a.spent + b.spent + cost;
    a.kills = a.kills + b.kills;
    a.damageDealt = a.damageDealt + b.damageDealt;
    a.cooldown = 0;
    // priority kept from a
    const bIdx = this.state.towers.findIndex((t) => t.id === b.id);
    if (bIdx >= 0) this.state.towers.splice(bIdx, 1);
    // towers are not stored in grid.tiles, so removing b from the list frees its tile
    this.emit({ t: 'fuse', towerId: a.id, removedId: b.id, type: result, ...(check.tier && { tier: check.tier }), ...(check.grade && { grade: check.grade }) });
    return a;
  }

  step(dt: number): void {
    if (!Number.isFinite(dt) || dt < 0) return;
    const s = this.state;
    s.time += dt;
    if (s.phase === 'gameover') return;

    if (s.phase === 'wave') {
      s.waveTime += dt;
      const plan = s.plan;
      if (!plan) { s.phase = 'build'; return; }
      while (s.spawnCursor < plan.spawns.length && plan.spawns[s.spawnCursor].at <= s.waveTime) {
        const entry: SpawnEntry = plan.spawns[s.spawnCursor];
        const e = createEnemy(s.nextId++, entry.kind, entry.element, entry.hpMult, s.grid);
        s.enemies.push(e);
        this.emit({ t: 'spawn', enemyId: e.id });
        if (e.kind === 'boss') this.emit({ t: 'spawnBoss', enemyId: e.id, wave: s.wave });
        s.spawnCursor++;
      }

      const ctx = {
        state: s,
        rng: this.rng,
        dt,
        emit: (ev: SimEvent) => this.emit(ev),
        onKill: (e: Enemy, tid: number) => this.onKill(e, tid),
      };

      for (const e of s.enemies) {
        if (!e.alive || e.leaked) continue;
        const res = tickStatuses(e, dt, s.time);
        if (res.killed) {
          this.onKill(e, -1);
        }
        if (e.alive && !e.leaked) {
          moveEnemy(e, dt, s.time, s.grid, wallFactor(s.grid, e.pos, GD.wallSlow));
          if (e.leaked) {
            const dmg = armoured(s.shop, e.leakDamage);
            s.spireHp = safeAdd(s.spireHp, -dmg);
            this.emit({ t: 'leak', enemyId: e.id, damage: dmg });
          }
        }
      }

      updateTowers(ctx as any);
      updateProjectiles(ctx as any);
      tickHazards(s);   // fusion-v2: napalm tops up burns; burn ticks land next frame

      // R3-2: single in-place compaction pass after tower/projectile updates.
      // Preserves insertion order; drops only dead enemies.
      let write = 0;
      for (let read = 0; read < s.enemies.length; read++) {
        if (s.enemies[read].alive) {
          s.enemies[write++] = s.enemies[read];
        }
      }
      s.enemies.length = write;

      // p0 review: a lethal leak ends the game before the wave can count as cleared (no bonus, no waveEnd).
      if (s.spireHp <= 0) {
        s.phase = 'gameover';
        this.emit({ t: 'gameOver', wave: s.wave });
        return;
      }

      const allSpawned = s.spawnCursor >= plan.spawns.length;
      const noneAlive = s.enemies.length === 0;
      if (allSpawned && noneAlive) {
        const paid = interest(s.gold);   // R1: on the gold carried through the wave, before the bonus lands
        s.gold = safeAdd(s.gold, paid + plan.clearBonus + mod(s.shop, 'spire', 'goldPerWave'));
        if (paid) this.emit({ t: 'interest', amount: paid });
        s.spireHp = Math.min(s.spireMaxHp, s.spireHp + mod(s.shop, 'spire', 'regen'));
        // R1: the shop opens on every cleared wave; startWave or closeShop leaves it
        s.phase = 'shop';
        s.shop.picks = s.shop.rerolls = 0;
        s.shop.offers = rollShop(s.shop, this.shopRng);
        this.emit({ t: 'waveEnd', wave: plan.wave, bonus: plan.clearBonus });
        const added = plan.wave <= GD.growUntilWave ? revealPath(s.grid, GD.growPerWave) : 0;
        if (added > 0) this.emit({ t: 'pathGrow', added, length: s.grid.path.length });
        if (added > 0 && !s.grid.route.length) this.emit({ t: 'pathFinal', wave: plan.wave });
        this.emit({ t: 'shopOpen', wave: plan.wave, offers: s.shop.offers.length });
        s.plan = null;
      }

    } else {
      const ctx = {
        state: s,
        rng: this.rng,
        dt,
        emit: (ev: SimEvent) => this.emit(ev),
        onKill: (e: Enemy, tid: number) => this.onKill(e, tid),
      };
      updateProjectiles(ctx as any);

      // R3-2: single in-place compaction pass after projectile update.
      let write = 0;
      for (let read = 0; read < s.enemies.length; read++) {
        if (s.enemies[read].alive) {
          s.enemies[write++] = s.enemies[read];
        }
      }
      s.enemies.length = write;

      if (s.spireHp <= 0) {
        s.phase = 'gameover';
        this.emit({ t: 'gameOver', wave: s.wave });
      }
    }
  }
}
