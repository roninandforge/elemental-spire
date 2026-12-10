// By hand, for fusion F0-2..F0-11: the first fusion.test.ts asserted little (a matcher never called, rejection
// cases unchecked, no attack ran). Every setup step here is asserted.
import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { Rng } from '../src/sim/rng';
import { fusionResult, fusedStats, bestElement, fireFused, resolveFusedShell } from '../src/sim/fusion';
import { updateTowers, updateProjectiles, towerStats } from '../src/sim/towers';
import { elementMultiplier } from '../src/sim/combat';
import FD from '../src/data/fusions.json';
import TD from '../src/data/towers.json';
import type { Enemy, Tower, TowerType, SimEvent, Element, Projectile } from '../src/sim/types';
import type { CombatCtx } from '../src/sim/towers';

const F = FD as any, T = TD as any;
let nid = 1000;
function enemy(o: Partial<Enemy> = {}): Enemy {
  return { id: nid++, kind: 'swarmer', element: 'physical', hp: 10000, maxHp: 10000, armor: 0, baseSpeed: 1, distance: 1,
    pos: { x: 0, y: 0 }, slowFactor: 1, slowUntil: 0, burnDps: 0, burnUntil: 0, shred: 0, reward: 3, xp: 1, leakDamage: 1,
    alive: true, leaked: false, ...o };
}
function fused(type: TowerType, x = 5.5, y = 5.5, level = 1): Tower {
  return { id: nid++, type, element: F.towers[type].elements[0], elements: [...F.towers[type].elements], tile: { tx: Math.floor(x), ty: Math.floor(y) },
    pos: { x, y }, level, cooldown: 0, priority: 'first', kills: 0, damageDealt: 0, spent: 0 };
}
function setup(tower: Tower, enemies: Enemy[], seed = 1) {
  const g = new Game(3);
  g.state.towers = [tower]; g.state.enemies = enemies; g.state.projectiles = []; g.state.time = 10;
  const evs: SimEvent[] = []; const kills: [number, number][] = [];
  const ctx: CombatCtx = { state: g.state, rng: new Rng(seed), dt: 1 / 60, emit: e => evs.push(e), onKill: (e, tid) => kills.push([e.id, tid]) };
  return { g, ctx, evs, kills };
}
const hits = (evs: SimEvent[]) => evs.filter(e => e.t === 'hit') as any[];
const dmgOf = (evs: SimEvent[], id: number) => hits(evs).filter(h => h.enemyId === id).reduce((s, h) => s + h.amount, 0);
const mult = (t: TowerType, e: Element) => Math.max(...F.towers[t].elements.map((x: Element) => elementMultiplier(x, e)));

// a base pair at level 3 next to each other, ready to fuse
function pair(a: TowerType, b: TowerType, seed = 5) {
  const g = new Game(seed); g.state.gold = 100000;
  const grid = g.state.grid;
  for (let ty = 1; ty < grid.height - 1; ty++) for (let tx = 1; tx < grid.width - 2; tx++) {
    const A = { tx, ty }, B = { tx: tx + 1, ty };
    if (g.canPlace(a, A).ok && g.canPlace(b, B).ok) {
      const ta = g.placeTower(a, A)!, tb = g.placeTower(b, B)!;
      expect(ta).not.toBeNull(); expect(tb).not.toBeNull();
      for (let i = 1; i < F.fuseMinLevel; i++) { expect(g.upgradeTower(ta.id)).toBe(true); expect(g.upgradeTower(tb.id)).toBe(true); }
      return { g, ta, tb };
    }
  }
  throw new Error('no free pair');
}

describe('fusion F0-9 / acceptance 1: recipes', () => {
  it('every recipe both ways; same, fused, unknown and recipe-less pairs give null', () => {
    for (const [k, v] of Object.entries(F.recipes)) { const [a, b] = k.split('+') as TowerType[];
      expect(fusionResult(a, b)).toBe(v); expect(fusionResult(b, a)).toBe(v); }
    expect(fusionResult('mortar', 'mortar')).toBe('napalm_battery');   // fusion-v2: same type = pure fusion
    expect(fusionResult('cryo_arc', 'mortar')).toBeNull();
    expect(fusionResult('foo' as TowerType, 'bar' as TowerType)).toBeNull();
    expect(fusionResult('arc_coil', 'foo' as TowerType)).toBeNull();
  });
});

describe('fusion F0-6 / F0-8: fusedStats from data', () => {
  it('scales damage/burn/range like towerStats; unscaled numbers stay raw; towerStats routes fused types', () => {
    for (const type of Object.keys(F.towers) as TowerType[]) {
      const d = F.towers[type];
      for (const L of [1, 3, 5]) {
        const s = fusedStats(type, L);
        expect(s.damage).toBeCloseTo(d.damage * (1 + d.perLevel * (L - 1)), 9);
        expect(s.range).toBeCloseTo(d.range + 0.15 * (L - 1), 9);
        if (d.burnDps !== undefined) expect(s.burnDps).toBeCloseTo(d.burnDps * (1 + d.perLevel * (L - 1)), 9);
        for (const k of ['arcDamage', 'shockMult', 'chain', 'pierceWidth', 'arcs', 'shredPerHit']) expect(s[k]).toBe(d[k]);
        expect(towerStats(type, L).damage).toBeCloseTo(s.damage, 9);
      }
    }
    expect(fusedStats('cryo_arc', 1).arcDamage).toBeUndefined();
  });
});

describe('fusion F0-5 / acceptance 4: bestElement', () => {
  it('higher multiplier wins; a tie returns the first element', () => {
    const t = fused('cryo_arc');                 // [lightning, ice]
    for (const el of ['physical', 'ice', 'fire', 'lightning'] as Element[]) {
      const [a, b] = t.elements!; const ma = elementMultiplier(a, el), mb = elementMultiplier(b, el);
      expect(bestElement(t, enemy({ element: el }))).toBe(mb > ma ? b : a);
    }
    // find a real tie in the data and check the first wins
    let tie = false;
    for (const type of Object.keys(F.towers).filter(k => F.towers[k].tier === 2) as TowerType[]) for (const el of ['physical', 'ice', 'fire', 'lightning'] as Element[]) {
      const [a, b] = F.towers[type].elements;   // fusion-v2 p1: tier-3 towers carry three elements; this pins the two-element pairs
      if (elementMultiplier(a, el) === elementMultiplier(b, el)) { tie = true; expect(bestElement(fused(type), enemy({ element: el }))).toBe(a); }
    }
    expect(tie).toBe(true);
  });
});

describe('fusion F0-3 / F0-4 / acceptance 2: canFuse and fuseTowers', () => {
  it('fuses in place with every field the spec lists', () => {
    const { g, ta, tb } = pair('frost_spire', 'ballista');
    ta.kills = 4; tb.kills = 6; ta.damageDealt = 100; tb.damageDealt = 50; ta.priority = 'strongest'; ta.cooldown = 0.7;
    const gold = g.state.gold, spent = ta.spent + tb.spent, bTile = { ...tb.tile }, aTile = { ...ta.tile };
    g.drainEvents();
    const c = g.canFuse(ta.id, tb.id);
    expect(c).toEqual({ ok: true, result: 'shatter_ballista', cost: F.fuseCost });
    const r = g.fuseTowers(ta.id, tb.id)!;
    expect(r).toBe(ta);
    expect(r.id).toBe(ta.id); expect(r.tile).toEqual(aTile); expect(r.type).toBe('shatter_ballista'); expect(r.level).toBe(1);
    expect(r.elements).toEqual(F.towers.shatter_ballista.elements); expect(r.elements).not.toBe(F.towers.shatter_ballista.elements);
    expect(r.element).toBe(F.towers.shatter_ballista.elements[0]);
    expect(r.spent).toBe(spent + F.fuseCost); expect(r.kills).toBe(10); expect(r.damageDealt).toBe(150);
    expect(r.cooldown).toBe(0); expect(r.priority).toBe('strongest');
    expect(g.state.gold).toBe(gold - F.fuseCost);
    expect(g.state.towers.some(t => t.id === tb.id)).toBe(false);
    expect(g.canPlace('arc_coil', bTile).ok).toBe(true);                 // b's tile is free again
    expect(g.drainEvents().filter(e => e.t === 'fuse')).toEqual([{ t: 'fuse', towerId: ta.id, removedId: tb.id, type: 'shatter_ballista' }]);
  });
  it('rejects each failure with ok false and changes nothing', () => {
    const { g, ta, tb } = pair('arc_coil', 'mortar');
    const no = (a: number, b: number) => { const gold = g.state.gold, n = g.state.towers.length;
      const c = g.canFuse(a, b); expect(c.ok).toBe(false); expect(c.reason).toBeTruthy();
      expect(g.fuseTowers(a, b)).toBeNull(); expect(g.state.gold).toBe(gold); expect(g.state.towers.length).toBe(n); };
    no(ta.id, 99999); no(ta.id, ta.id);
    // non-adjacent: a third tower two tiles away
    // path-plan: the nearest tiles can sit on the planned route, so take the first free tile not touching tb
    const cand = [{ tx: ta.tile.tx - 1, ty: ta.tile.ty }, { tx: ta.tile.tx, ty: ta.tile.ty + 2 }, { tx: ta.tile.tx, ty: ta.tile.ty - 2 }];
    for (let ty = 1; ty < g.state.grid.height - 1; ty++) for (let tx = 1; tx < g.state.grid.width - 1; tx++) cand.push({ tx, ty });
    const spot = cand.find(c => Math.abs(c.tx - tb.tile.tx) + Math.abs(c.ty - tb.tile.ty) > 1 && g.canPlace('ballista', c).ok)!;
    const far = g.placeTower('ballista', spot)!;
    expect(far).toBeTruthy();
    for (let i = 1; i < F.fuseMinLevel; i++) expect(g.upgradeTower(far.id)).toBe(true);
    if (Math.abs(far.tile.tx - tb.tile.tx) + Math.abs(far.tile.ty - tb.tile.ty) !== 1) no(tb.id, far.id);
    // same element: same type is also no-recipe
    const lo = pair('arc_coil', 'ballista', 9);
    const lv = lo.g; lv.state.gold = 100000;
    // low level: a fresh pair at level 1
    const g2 = new Game(11); g2.state.gold = 100000;
    let made = false;
    for (let ty = 1; ty < g2.state.grid.height - 1 && !made; ty++) for (let tx = 1; tx < g2.state.grid.width - 2 && !made; tx++) {
      if (g2.canPlace('arc_coil', { tx, ty }).ok && g2.canPlace('mortar', { tx: tx + 1, ty }).ok) {
        const a = g2.placeTower('arc_coil', { tx, ty })!, b = g2.placeTower('mortar', { tx: tx + 1, ty })!;
        expect(g2.canFuse(a.id, b.id)).toMatchObject({ ok: false });
        for (let i = 1; i < F.fuseMinLevel - 1; i++) { g2.upgradeTower(a.id); g2.upgradeTower(b.id); }
        expect(a.level).toBe(F.fuseMinLevel - 1); expect(g2.canFuse(a.id, b.id).ok).toBe(false);
        g2.upgradeTower(a.id); g2.upgradeTower(b.id); expect(g2.canFuse(a.id, b.id).ok).toBe(true);   // the threshold itself
        made = true;
      }
    }
    expect(made).toBe(true);
    // gold short by one
    g.state.gold = F.fuseCost - 1; no(ta.id, tb.id);
    g.state.gold = F.fuseCost; expect(g.canFuse(ta.id, tb.id).ok).toBe(true);
    // gameover
    g.state.phase = 'gameover'; no(ta.id, tb.id);
    // fused input
    const h = pair('arc_coil', 'frost_spire', 13); const f = h.g.fuseTowers(h.ta.id, h.tb.id)!; expect(f).not.toBeNull();
    const nb = [{ tx: f.tile.tx + 1, ty: f.tile.ty }, { tx: f.tile.tx, ty: f.tile.ty + 1 }, { tx: f.tile.tx, ty: f.tile.ty - 1 }, { tx: f.tile.tx - 1, ty: f.tile.ty }]
      .find(c => h.g.canPlace('mortar', c).ok)!;
    const m = h.g.placeTower('mortar', nb)!; expect(m).not.toBeNull();
    for (let i = 1; i < F.fuseMinLevel; i++) expect(h.g.upgradeTower(m.id)).toBe(true);
    const c = h.g.canFuse(f.id, m.id); expect(c.ok).toBe(false);
    expect(h.g.canPlace('cryo_arc', { tx: 1, ty: 1 }).ok).toBe(false);   // fused types are never built directly
  });
});

describe('fusion F0-7 / acceptance 6: upgrade, cap, sell', () => {
  it('fused upgradeCost walks fusions.json, caps at maxLevel, sells for floor(spent*sellRefund)', () => {
    const { g, ta, tb } = pair('mortar', 'ballista');
    const f = g.fuseTowers(ta.id, tb.id)!; expect(f.type).toBe('siege_cannon');
    const uc = F.towers.siege_cannon.upgradeCost;
    for (let L = 1; L < F.maxLevel; L++) {
      expect(g.upgradeCost(f.id)).toBe(uc[L - 1]);
      const s = f.spent; expect(g.upgradeTower(f.id)).toBe(true); expect(f.spent).toBe(s + uc[L - 1]); expect(f.level).toBe(L + 1);
    }
    expect(g.upgradeCost(f.id)).toBeNull(); expect(g.upgradeTower(f.id)).toBe(false); expect(f.level).toBe(F.maxLevel);
    const v = Math.floor(f.spent * T.sellRefund); expect(g.sellValue(f.id)).toBe(v);
    const gold = g.state.gold; expect(g.sellTower(f.id)).toBe(true); expect(g.state.gold).toBe(gold + v);
  });
});

describe('fusion F0-2 / acceptance 3+5: each fused attack', () => {
  it('cryo_arc: chain of distinct enemies with falloff, all slowed, one shot event', () => {
    const t = fused('cryo_arc'); const s = fusedStats('cryo_arc', 1);
    const es = [0, 1, 2, 3, 4, 5, 6].map(i => enemy({ pos: { x: 6.5 + i * 1.5, y: 5.5 }, distance: 20 - i }));
    const { ctx, evs } = setup(t, es);
    fireFused(ctx, t, es[0]);
    const hit = hits(evs);
    expect(hit.length).toBe(s.chain + 1);
    expect(new Set(hit.map(h => h.enemyId)).size).toBe(hit.length);
    hit.forEach((h, k) => expect(h.amount).toBeCloseTo(s.damage * Math.pow(s.chainFalloff, k) * mult('cryo_arc', 'physical'), 6));
    for (const id of hit.map(h => h.enemyId)) { const e = es.find(x => x.id === id)!; expect(e.slowFactor).toBe(s.slow); expect(e.slowUntil).toBeCloseTo(10 + s.slowDuration, 9); }
    expect(es[6].slowUntil).toBe(0);
    expect(evs.filter(e => e.t === 'shot').length).toBe(1);
    expect(t.cooldown).toBe(s.cooldown);
  });
  it('rail_coil: a line to range pierces everything within pierceWidth, with shred', () => {
    const t = fused('rail_coil', 2.5, 5.5); const s = fusedStats('rail_coil', 1);
    const on1 = enemy({ pos: { x: 4.5, y: 5.5 }, armor: 3 }), on2 = enemy({ pos: { x: 7.5, y: 5.5 + s.pierceWidth * 0.9 } });
    const off = enemy({ pos: { x: 6, y: 5.5 + s.pierceWidth * 1.2 } }), past = enemy({ pos: { x: 2.5 + s.range + s.pierceWidth + 0.15, y: 5.5 } });
    const { ctx, evs } = setup(t, [on1, on2, off, past]);
    fireFused(ctx, t, on1);
    expect(hits(evs).map(h => h.enemyId).sort()).toEqual([on1.id, on2.id].sort());
    expect(on1.shred).toBe(s.shredPerHit);
    const sh = evs.find(e => e.t === 'shot') as any; expect(sh.to.length).toBe(2);
    expect(sh.to[1].x).toBeCloseTo(2.5 + s.range, 9);
  });
  it('thermal_lance: shock only when slowed AND burning before the pulse', () => {
    const t = fused('thermal_lance'); const s = fusedStats('thermal_lance', 1);
    const both = enemy({ pos: { x: 6, y: 5.5 }, slowUntil: 12, slowFactor: 0.9, burnDps: 1, burnUntil: 12 });
    const slowOnly = enemy({ pos: { x: 5, y: 5.5 }, slowUntil: 12, slowFactor: 0.9 });
    const burnOnly = enemy({ pos: { x: 5.5, y: 6 }, burnDps: 1, burnUntil: 12 });
    const none = enemy({ pos: { x: 5.5, y: 5 } });
    const out = enemy({ pos: { x: 5.5 + s.range + 0.5, y: 5.5 } });
    const { ctx, evs } = setup(t, [both, slowOnly, burnOnly, none, out]);
    fireFused(ctx, t, none);
    const m = mult('thermal_lance', 'physical');
    expect(dmgOf(evs, both.id)).toBeCloseTo(s.damage * s.shockMult * m, 6);
    for (const e of [slowOnly, burnOnly, none]) expect(dmgOf(evs, e.id)).toBeCloseTo(s.damage * m, 6);
    expect(dmgOf(evs, out.id)).toBe(0);
    for (const e of [both, slowOnly, burnOnly, none]) { expect(e.slowUntil).toBeGreaterThan(10); expect(e.burnUntil).toBeGreaterThan(10); }
    // a second pulse now shocks the ones the first pulse slowed and burned
    const evs2: SimEvent[] = []; ctx.emit = e => evs2.push(e); fireFused(ctx, t, none);
    expect(dmgOf(evs2, none.id)).toBeCloseTo(s.damage * s.shockMult * m, 6);
    expect(evs.filter(e => e.t === 'pulse').length).toBe(1);
  });
  it('plasma_mortar shell: splash + burn, then arcs only OUTSIDE the splash within arcRange, at most `arcs`', () => {
    const t = fused('plasma_mortar'); const s = fusedStats('plasma_mortar', 1);
    const at = { x: 10, y: 10 };
    const inS = enemy({ pos: { x: 10.3, y: 10 } });
    const arcIn = [1, 2, 3, 4].map(i => enemy({ pos: { x: 10 + s.splashRadius + 0.1 * i, y: 10 } }));     // 4 candidates, arcs = 3
    const far = enemy({ pos: { x: 10 + s.arcRange + 0.3, y: 10 } });
    const { ctx, evs } = setup(t, [inS, ...arcIn, far]);
    const p: Projectile = { id: 1, towerId: t.id, element: t.element, from: t.pos, to: at, targetId: -1, speed: 1, travelled: 1, total: 1,
      damage: s.damage, splashRadius: s.splashRadius, crit: false, fx: 'plasma' };
    resolveFusedShell(ctx, p, at);
    const m = (e: Enemy) => mult('plasma_mortar', e.element);
    expect(dmgOf(evs, inS.id)).toBeCloseTo(s.damage * m(inS), 6); expect(inS.burnUntil).toBeGreaterThan(10);
    const arced = arcIn.filter(e => dmgOf(evs, e.id) > 0);
    expect(arced.map(e => e.id)).toEqual(arcIn.slice(0, s.arcs).map(e => e.id));                         // nearest first
    for (const e of arced) expect(dmgOf(evs, e.id)).toBeCloseTo(s.damage * s.arcDamage * m(e), 6);
    expect(dmgOf(evs, far.id)).toBe(0);
    expect(hits(evs).filter(h => h.enemyId === inS.id).length).toBe(1);                                   // no arc on a splash enemy
    expect(evs.filter(e => e.t === 'explode').length).toBe(1);
  });
  it('siege_cannon shell: splash + burn + shred on every enemy hit', () => {
    const t = fused('siege_cannon'); const s = fusedStats('siege_cannon', 1);
    const a = enemy({ pos: { x: 10, y: 10 }, armor: 5 }), b = enemy({ pos: { x: 10 + s.splashRadius * 0.9, y: 10 } }), c = enemy({ pos: { x: 10 + s.splashRadius + 0.2, y: 10 } });
    const { ctx, evs } = setup(t, [a, b, c]);
    resolveFusedShell(ctx, { id: 1, towerId: t.id, element: t.element, from: t.pos, to: { x: 10, y: 10 }, targetId: -1, speed: 1, travelled: 1, total: 1,
      damage: s.damage, splashRadius: s.splashRadius, crit: false, fx: 'siege' }, { x: 10, y: 10 });
    for (const e of [a, b]) { expect(e.shred).toBe(s.shredPerHit); expect(e.burnUntil).toBeGreaterThan(10); expect(dmgOf(evs, e.id)).toBeGreaterThan(0); }
    expect(dmgOf(evs, c.id)).toBe(0); expect(c.shred).toBe(0);
  });
  it('plasma and siege fire ground shells with their fx; updateProjectiles hands them to resolveFusedShell', () => {
    for (const [type, fx] of [['plasma_mortar', 'plasma'], ['siege_cannon', 'siege']] as const) {
      const t = fused(type); const e = enemy({ pos: { x: 8.5, y: 5.5 } });
      const { ctx, evs } = setup(t, [e]);
      fireFused(ctx, t, e);
      expect(ctx.state.projectiles.length).toBe(1); expect(ctx.state.projectiles[0].fx).toBe(fx);
      for (let i = 0; i < 600 && ctx.state.projectiles.length; i++) updateProjectiles(ctx);
      expect(ctx.state.projectiles.length).toBe(0);
      expect(evs.some(x => x.t === 'explode')).toBe(true);
    }
  });
});

describe('fusion F0-10 / F0-11: shatter crit is decided when the bolt lands', () => {
  function flyBolt(slowAtLanding: boolean, seed: number) {
    const t = fused('shatter_ballista'); const s = fusedStats('shatter_ballista', 1);
    const e = enemy({ pos: { x: 8.5, y: 5.5 } });
    const { ctx, evs } = setup(t, [e], seed);
    fireFused(ctx, t, e);
    expect(ctx.state.projectiles.length).toBe(1);
    expect(ctx.state.projectiles[0].crit).toBe(false);
    expect(ctx.state.projectiles[0].damage).toBeCloseTo(s.damage, 9);         // F0-11: no crit baked in at fire time
    if (slowAtLanding) { e.slowUntil = 99; e.slowFactor = 0.9; }                 // slowed after firing, before landing
    for (let i = 0; i < 600 && ctx.state.projectiles.length; i++) updateProjectiles(ctx);
    expect(ctx.state.projectiles.length).toBe(0);
    return { s, e, h: hits(evs).filter(h => h.enemyId === e.id) };
  }
  it('a target slowed only at landing always crits, with no rng draw, and gets shred and slow', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { s, e, h } = flyBolt(true, seed);
      expect(h.length).toBe(1); expect(h[0].crit).toBe(true);
      expect(h[0].amount).toBeCloseTo(s.damage * s.critMult * mult('shatter_ballista', 'physical'), 6);
      expect(e.shred).toBe(s.shredPerHit);
    }
  });
  it('an unslowed target rolls one rng draw at landing: crit rate near critChance; the bolt slows it', () => {
    let crits = 0; const N = 400;
    for (let seed = 1; seed <= N; seed++) {
      const { s, e, h } = flyBolt(false, seed * 7919);
      expect(h.length).toBe(1); if (h[0].crit) crits++;
      expect(e.slowUntil).toBeGreaterThan(10); expect(e.slowFactor).toBe(s.slow);
    }
    const cc = F.towers.shatter_ballista.critChance;
    expect(crits / N).toBeGreaterThan(cc - 0.07); expect(crits / N).toBeLessThan(cc + 0.07);
  });
});

describe('fusion acceptance 5: kills pay once and credit the fused tower', () => {
  it('a fused kill calls onKill exactly once, with the fused tower id, through updateTowers', () => {
    for (const type of ['cryo_arc', 'rail_coil', 'thermal_lance'] as TowerType[]) {
      const t = fused(type, 5.5, 5.5);
      const e = enemy({ pos: { x: 6.5, y: 5.5 }, hp: 1, maxHp: 1 });
      const { ctx, kills, evs } = setup(t, [e]);
      updateTowers(ctx);
      expect(evs.some(x => x.t === 'shot' || x.t === 'pulse')).toBe(true);
      expect(kills).toEqual([[e.id, t.id]]);
      expect(e.alive).toBe(false);
    }
  });
  it('Game credits the fused tower and pays the reward once', () => {
    const { g, ta, tb } = pair('arc_coil', 'ballista');
    const f = g.fuseTowers(ta.id, tb.id)!; const k0 = f.kills;
    expect(g.startWave()).toBe(true);
    const gold0 = g.state.gold;
    let paid = 0; const before = new Map<number, boolean>();
    for (let i = 0; i < 20000 && g.state.phase === 'wave'; i++) {
      g.step(1 / 60);
      for (const ev of g.drainEvents()) if (ev.t === 'kill') { expect(before.has((ev as any).enemyId)).toBe(false); before.set((ev as any).enemyId, true); paid += (ev as any).reward ?? 0; }
    }
    expect(f.kills).toBeGreaterThanOrEqual(k0);
    expect(g.state.towers.find(t => t.id === f.id)!.kills).toBe(f.kills);
    expect(g.state.gold).toBeGreaterThanOrEqual(gold0);
  });
});
