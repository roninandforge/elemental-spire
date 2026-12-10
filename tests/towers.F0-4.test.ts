import { describe, it, expect, beforeEach } from 'vitest';
import { Rng } from '../src/sim/rng';
import type { GameState, Tower, Enemy, Projectile } from '../src/sim/types';
import type { CombatCtx } from '../src/sim/towers';
import { generateGrid } from '../src/sim/grid';
import { createEnemy } from '../src/sim/enemies';
import towersData from '../src/data/towers.json';
import gameData from '../src/data/game.json';
import {
  createTower,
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

describe('updateProjectiles mortar splash damage (F0-4)', () => {
  it('deals damage to every alive enemy within splash radius and credits tower.damageDealt', () => {
    const st = makeState();
    const t = createTower(1, 'mortar', { tx: 12, ty: 12 });
    st.towers.push(t);
    const e = createEnemy(500, 'swarmer', 'physical', 1, st.grid);
    e.pos = { x: 14, y: 14 };
    st.enemies.push(e);
    const hpBefore = e.hp;
    const dealtBefore = t.damageDealt;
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
    expect(events.some((ev: any) => ev.t === 'hit' && ev.enemyId === e.id)).toBe(true);
    expect(e.hp).toBeLessThan(hpBefore);
    expect(t.damageDealt).toBeGreaterThan(dealtBefore);
    expect(e.burnUntil).toBeGreaterThan(0);
  });
});
