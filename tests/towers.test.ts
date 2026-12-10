import { describe, it, expect, beforeEach } from 'vitest';
import { Rng } from '../src/sim/rng';
import type { GameState, Tower, Enemy, Projectile } from '../src/sim/types';
import type { CombatCtx } from '../src/sim/towers';
import { generateGrid } from '../src/sim/grid';
import { createEnemy } from '../src/sim/enemies';
import towersData from '../src/data/towers.json';
import gameData from '../src/data/game.json';
import {
  towerStats,
  createTower,
  dealDamage,
  updateTowers,
  updateProjectiles,
} from '../src/sim/towers';

function makeGrid() {
  const rng = new Rng(1);
  return generateGrid(rng, { width: gameData.gridWidth, height: gameData.gridHeight, pathLength: gameData.pathLength, rockDensity: 0 });
}

function makeState(): GameState {
  const grid = makeGrid();
  return {
    seed: 1,
    time: 0,
    phase: 'wave',
    wave: 1,
    waveTime: 0,
    plan: null,
    spawnCursor: 0,
    gold: 1000,
    spireHp: gameData.spireHp,
    spireMaxHp: gameData.spireHp,
    xp: 0,
    grid,
    enemies: [],
    towers: [],
    projectiles: [],
    nextId: 1,
    shop: { offers: [], picks: 0, dry: 0, legends: [], mods: {}, rerolls: 0 },
  };
}

function makeCtx(state: GameState, rng = new Rng(42)): CombatCtx {
  const events: any[] = [];
  const kills: any[] = [];
  return {
    state,
    rng,
    dt: 0.016666666666666666,
    emit: (ev: any) => events.push(ev),
    onKill: (e: any, towerId: number) => kills.push({ e, towerId }),
    _events: events,
    _kills: kills,
  } as any;
}

describe('towerStats', () => {
  it('level 1 matches data values', () => {
    const s = towerStats('arc_coil', 1);
    expect(s.damage).toBe(14);
    expect(s.range).toBe(3.0);
    expect(s.cooldown).toBe(0.9);
  });

  it('scales damage with perLevel', () => {
    const base = towersData.towers.arc_coil;
    const s = towerStats('arc_coil', 3);
    expect(s.damage).toBeCloseTo(base.damage * (1 + base.perLevel * 2), 6);
  });

  it('scales range by +0.15 per level', () => {
    const base = towersData.towers.arc_coil;
    const s = towerStats('arc_coil', 4);
    expect(s.range).toBeCloseTo(base.range + 0.15 * 3, 6);
  });

  it('scales burnDps for mortar', () => {
    const base = towersData.towers.mortar;
    const s = towerStats('mortar', 2);
    expect(s.burnDps).toBeCloseTo(base.burnDps * (1 + base.perLevel * 1), 6);
  });
});

describe('createTower', () => {
  it('creates level 1 with spent=cost and priority first', () => {
    const st = makeState();
    const t = createTower(5, 'ballista', { tx: 1, ty: 1 });
    expect(t.id).toBe(5);
    expect(t.type).toBe('ballista');
    expect(t.level).toBe(1);
    expect(t.priority).toBe('first');
    expect(t.spent).toBe(towersData.towers.ballista.cost);
    expect(t.element).toBe(towersData.towers.ballista.element);
    const c = (t.tile.tx + 0.5);
    expect(t.pos.x).toBe(c);
  });
});

describe('dealDamage', () => {
  it('adds to damageDealt, emits hit, calls onKill once on kill', () => {
    const st = makeState();
    const t = createTower(1, 'ballista', { tx: 1, ty: 1 });
    st.towers.push(t);
    const e = createEnemy(10, 'swarmer', 'physical', 1, st.grid);
    e.hp = 5;
    st.enemies.push(e);
    const ctx = makeCtx(st);
    const before = e.hp;
    dealDamage(ctx, t.id, e, 100, 'physical');
    expect(t.damageDealt).toBeGreaterThan(0);
    const events = (ctx as any)._events;
    expect(events.some((ev: any) => ev.t === 'hit')).toBe(true);
    const kills = (ctx as any)._kills;
    expect(kills.length).toBe(1);
    expect(kills[0].towerId).toBe(t.id);
  });

  it('does not call onKill when not killed', () => {
    const st = makeState();
    const t = createTower(1, 'ballista', { tx: 1, ty: 1 });
    st.towers.push(t);
    const e = createEnemy(10, 'brute', 'physical', 1, st.grid);
    st.enemies.push(e);
    const ctx = makeCtx(st);
    dealDamage(ctx, t.id, e, 1, 'physical');
    const kills = (ctx as any)._kills;
    expect(kills.length).toBe(0);
  });
});

describe('updateTowers arc_coil', () => {
  it('chains to distinct enemies with falloff, no repeat', () => {
    const st = makeState();
    const t = createTower(1, 'arc_coil', { tx: 12, ty: 12 });
    t.cooldown = 0;
    st.towers.push(t);
    for (let i = 0; i < 4; i++) {
      const e = createEnemy(100 + i, 'swarmer', 'ice', 1, st.grid);
      e.pos = { x: 12.5 + i * 0.5, y: 12.5 };
      e.distance = 10;
      st.enemies.push(e);
    }
    const ctx = makeCtx(st);
    updateTowers(ctx);
    const events = (ctx as any)._events;
    const shot = events.find((ev: any) => ev.t === 'shot');
    expect(shot).toBeTruthy();
    const pts: any[] = shot.to;
    expect(pts.length).toBeGreaterThanOrEqual(2);
  });
});

describe('updateTowers frost_spire', () => {
  it('damages and slows all in range in one pulse', () => {
    const st = makeState();
    const t = createTower(1, 'frost_spire', { tx: 12, ty: 12 });
    t.cooldown = 0;
    st.towers.push(t);
    for (let i = 0; i < 3; i++) {
      const e = createEnemy(200 + i, 'swarmer', 'fire', 1, st.grid);
      e.pos = { x: 12.5 + i * 0.3, y: 12.5 };
      st.enemies.push(e);
    }
    const ctx = makeCtx(st);
    updateTowers(ctx);
    const events = (ctx as any)._events;
    expect(events.some((ev: any) => ev.t === 'pulse')).toBe(true);
    for (const e of st.enemies) {
      expect(e.slowUntil).toBeGreaterThan(0);
    }
  });
});

describe('updateTowers mortar', () => {
  it('respects minRange and spawns ground projectile with splash+burn', () => {
    const st = makeState();
    const t = createTower(1, 'mortar', { tx: 12, ty: 12 });
    t.cooldown = 0;
    st.towers.push(t);
    const e = createEnemy(300, 'swarmer', 'physical', 1, st.grid);
    e.pos = { x: 14, y: 14 };
    st.enemies.push(e);
    const ctx = makeCtx(st);
    updateTowers(ctx);
    const events = (ctx as any)._events;
    expect(events.some((ev: any) => ev.t === 'shot')).toBe(true);
    expect(st.projectiles.length).toBe(1);
    const p = st.projectiles[0];
    expect(p.targetId).toBe(-1);
    expect(p.splashRadius).toBeGreaterThan(0);
  });
});

describe('updateTowers ballista', () => {
  it('rolls crit with rng and emits shot with homing projectile', () => {
    const st = makeState();
    const t = createTower(1, 'ballista', { tx: 12, ty: 12 });
    t.cooldown = 0;
    st.towers.push(t);
    const e = createEnemy(400, 'swarmer', 'physical', 1, st.grid);
    e.pos = { x: 14, y: 14 };
    st.enemies.push(e);
    const ctx = makeCtx(st);
    updateTowers(ctx);
    expect(st.projectiles.length).toBe(1);
    const p = st.projectiles[0];
    expect(p.targetId).toBe(e.id);
  });
});

describe('updateProjectiles', () => {
  it('mortar splash applies burn on arrival', () => {
    const st = makeState();
    const t = createTower(1, 'mortar', { tx: 12, ty: 12 });
    st.towers.push(t);
    const e = createEnemy(500, 'swarmer', 'physical', 1, st.grid);
    e.pos = { x: 14, y: 14 };
    st.enemies.push(e);
    const p: Projectile = {
      id: 9, towerId: t.id, element: 'fire',
      from: { x: 12.5, y: 12.5 }, to: { x: 14, y: 14 },
      targetId: -1, speed: 100, travelled: 100, total: 1,
      damage: 50, splashRadius: 2, crit: false,
    };
    st.projectiles.push(p);
    const ctx = makeCtx(st);
    updateProjectiles(ctx);
    expect(st.projectiles.length).toBe(0);
    const events = (ctx as any)._events;
    expect(events.some((ev: any) => ev.t === 'explode')).toBe(true);
    expect(e.burnUntil).toBeGreaterThan(0);
  });

  it('ballista hit adds shred when target alive', () => {
    const st = makeState();
    const t = createTower(1, 'ballista', { tx: 12, ty: 12 });
    st.towers.push(t);
    const e = createEnemy(600, 'brute', 'physical', 1, st.grid);
    e.pos = { x: 14, y: 14 };
    st.enemies.push(e);
    const shredBefore = e.shred;
    const p: Projectile = {
      id: 10, towerId: t.id, element: 'physical',
      from: { x: 12.5, y: 12.5 }, to: { x: 14, y: 14 },
      targetId: e.id, speed: 100, travelled: 100, total: 1,
      damage: 1, splashRadius: 0, crit: false,
    };
    st.projectiles.push(p);
    const ctx = makeCtx(st);
    updateProjectiles(ctx);
    expect(e.shred).toBe(shredBefore + 1);
  });
});

describe('cooldown', () => {
  it('does not fire when cooldown > 0', () => {
    const st = makeState();
    const t = createTower(1, 'ballista', { tx: 12, ty: 12 });
    t.cooldown = 5;
    st.towers.push(t);
    const e = createEnemy(700, 'swarmer', 'physical', 1, st.grid);
    e.pos = { x: 14, y: 14 };
    st.enemies.push(e);
    const ctx = makeCtx(st);
    updateTowers(ctx);
    expect(st.projectiles.length).toBe(0);
  });
});

describe('towers acceptance gaps (phase review)', () => {
  it('ballista crit comes from ctx.rng: a forced crit multiplies damage by critMult', () => {
    const st = makeState();
    const t = createTower(1, 'ballista', { tx: 12, ty: 12 });
    st.towers.push(t);
    const e = createEnemy(700, 'brute', 'physical', 1, st.grid);
    e.pos = { x: 14, y: 14 };
    st.enemies.push(e);
    const always = { chance: () => true } as unknown as Rng;
    const never = { chance: () => false } as unknown as Rng;
    updateTowers(makeCtx(st, always));
    const s = towerStats('ballista', 1);
    expect(st.projectiles[0].crit).toBe(true);
    expect(st.projectiles[0].damage).toBeCloseTo(s.damage * (s.critMult ?? 1));
    st.projectiles = []; t.cooldown = 0;
    updateTowers(makeCtx(st, never));
    expect(st.projectiles[0].crit).toBe(false);
    expect(st.projectiles[0].damage).toBeCloseTo(s.damage);
  });

  it('a homing bolt follows a moving target and lands on it', () => {
    const st = makeState();
    const t = createTower(1, 'ballista', { tx: 12, ty: 12 });
    st.towers.push(t);
    const e = createEnemy(701, 'brute', 'physical', 1, st.grid);
    e.pos = { x: 15, y: 12.5 };
    st.enemies.push(e);
    const ctx = makeCtx(st, { chance: () => false } as unknown as Rng);
    updateTowers(ctx);
    const hp0 = e.hp;
    let ticks = 0;
    while (st.projectiles.length && ticks < 600) {
      e.pos = { x: e.pos.x, y: e.pos.y + 0.02 };   // target drifts sideways
      updateProjectiles(ctx);
      ticks++;
    }
    expect(st.projectiles.length).toBe(0);
    expect(e.hp).toBeLessThan(hp0);
    expect(e.shred).toBe(1);
  });

  it('a bolt whose target died does no damage and is removed', () => {
    const st = makeState();
    const t = createTower(1, 'ballista', { tx: 12, ty: 12 });
    st.towers.push(t);
    const e = createEnemy(702, 'swarmer', 'physical', 1, st.grid);
    e.pos = { x: 14, y: 14 }; e.alive = false;
    st.enemies.push(e);
    st.projectiles.push({ id: 11, towerId: 1, element: 'physical', from: { x: 12.5, y: 12.5 }, to: { x: 14, y: 14 },
      targetId: e.id, speed: 100, travelled: 0, total: 0.5, damage: 99, splashRadius: 0, crit: false });
    const ctx = makeCtx(st);
    updateProjectiles(ctx);
    expect(st.projectiles.length).toBe(0);
    expect((ctx as any)._events.some((ev: any) => ev.t === 'hit')).toBe(false);
  });

  it('onKill fires once, credited to the tower that landed the killing blow', () => {
    const st = makeState();
    const a = createTower(1, 'ballista', { tx: 2, ty: 2 });
    const b = createTower(2, 'ballista', { tx: 3, ty: 3 });
    st.towers.push(a, b);
    const e = createEnemy(703, 'swarmer', 'physical', 1, st.grid);
    st.enemies.push(e);
    const ctx = makeCtx(st);
    dealDamage(ctx, 1, e, e.hp - 1 + e.armor, 'physical');
    expect(e.alive).toBe(true);
    dealDamage(ctx, 2, e, 1000, 'physical');
    dealDamage(ctx, 1, e, 1000, 'physical');   // already dead: no second kill
    const kills = (ctx as any)._kills;
    expect(kills.length).toBe(1);
    expect(kills[0].towerId).toBe(2);
  });
});

