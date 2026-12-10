import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { Rng } from '../src/sim/rng';
import { SD, newShop, rollRarity, rollShop, pickCost, takeOffer, modStats, armoured } from '../src/sim/shop';
import { towerStats } from '../src/sim/towers';

/** Clear wave 1 with nothing on the board: kill everything by hand so the shop opens. */
function clearWave(g: Game): void {
  g.startWave();
  for (let i = 0; i < 20000 && g.state.phase === 'wave'; i++) {
    for (const e of g.state.enemies) { e.hp = 0; e.alive = false; }   // dead, never leaks
    g.step(1 / 30);
  }
}

describe('R1 shop', () => {
  it('rarity odds match the table (200k rolls)', () => {
    const rng = new Rng(7), n = 200000, c: Record<string, number> = {};
    for (let i = 0; i < n; i++) { const r = rollRarity(rng); c[r] = (c[r] ?? 0) + 1; }
    for (const t of SD.rarities) expect(Math.abs(c[t.id] / n - t.p)).toBeLessThan(0.005);
  });

  it('pity: never more than pityAfter shops in a row without a Rare or better', () => {
    const shop = newShop(), rng = new Rng(3);
    let run = 0, worst = 0;
    for (let i = 0; i < 5000; i++) {
      const o = rollShop(shop, rng);
      run = o.some((x) => x.rarity === 'rare' || x.rarity === 'legendary') ? 0 : run + 1;
      worst = Math.max(worst, run);
    }
    expect(worst).toBeLessThanOrEqual(SD.pityAfter);
  });

  it('offers are distinct; a Legendary is offered at most once per run once taken', () => {
    const shop = newShop(), rng = new Rng(11);
    let legends = 0;
    for (let i = 0; i < 4000; i++) {
      const o = rollShop(shop, rng);
      expect(new Set(o.map((x) => x.id)).size).toBe(o.length);
      for (const x of o) if (x.legend) { expect(shop.legends).not.toContain(x.legend); shop.legends.push(x.legend); legends++; }
    }
    expect(legends).toBe(SD.legendaries.length);   // every one shows up, none twice
  });

  it('rarity scales the amount 1/2/4/4x; a Legendary carries an effect', () => {
    const shop = newShop(), rng = new Rng(5), seen = new Map<string, number>();
    for (let i = 0; i < 3000; i++) for (const o of rollShop(shop, rng)) {
      if (o.legend) { expect(o.effect).toBeTruthy(); continue; }
      const base = SD.pool.find((e) => e.id === o.id)!.base;
      seen.set(o.rarity, o.amount / base);
    }
    expect(Object.fromEntries(seen)).toEqual({ common: 1, uncommon: 2, rare: 4 });
  });

  it('a cleared wave opens the shop; first pick free, then gold at a rising price', () => {
    const g = new Game(1);
    const hp = g.state.spireHp;
    clearWave(g);
    expect(g.state.phase).toBe('shop');
    expect(g.state.spireHp).toBe(hp);   // the helper kills, nothing leaks
    expect(g.state.shop.offers).toHaveLength(SD.slots);
    g.state.gold = 1000;
    expect(pickCost(g.state)).toBe(0);
    expect(g.shopPick(0).ok).toBe(true);
    expect(g.state.gold).toBe(1000);
    const c1 = pickCost(g.state), c2 = Math.round(SD.extraPickBase * 2 * (1 + SD.extraPickPerWave));
    expect(c1).toBeGreaterThan(0);
    expect(g.shopPick(0).ok).toBe(true);
    expect(g.state.gold).toBe(1000 - c1);
    expect(pickCost(g.state)).toBe(c2);
    g.state.gold = 0;
    expect(g.shopPick(0)).toEqual({ ok: false, reason: 'gold' });
  });

  it('startWave leaves the shop (Space skips); the next shop opens after the next wave', () => {
    const g = new Game(2);
    clearWave(g);
    expect(g.startWave()).toBe(true);
    expect(g.state.shop.offers).toHaveLength(0);
    expect(g.state.wave).toBe(2);
    clearWave(g);
    expect(g.state.phase).toBe('shop');
    expect(g.state.shop.offers).toHaveLength(SD.slots);
  });

  it('shop rolls use their own stream: picking changes nothing about wave 2', () => {
    const a = new Game(9), b = new Game(9);
    clearWave(a); clearWave(b);
    a.shopPick(0);
    a.startWave(); b.startWave();
    expect(a.state.plan!.spawns).toEqual(b.state.plan!.spawns);
  });

  it('mods reach tower stats, leak damage and the wave-end economy', () => {
    const shop = newShop();
    shop.mods.arc_coil = { damage: 0.2, range: 0.1, rate: 0.25 };
    shop.mods.spire = { armour: 0.9, goldPerWave: 10 };
    const st = towerStats('arc_coil', 1), m = modStats(st, shop, 'arc_coil');
    expect(m.damage).toBeCloseTo(st.damage * 1.2);
    expect(m.range).toBeCloseTo(st.range * 1.1);
    expect(m.cooldown).toBeCloseTo(st.cooldown / 1.25);
    expect(modStats(st, shop, 'ballista')).toBe(st);
    expect(armoured(shop, 10)).toBeCloseTo(10 * (1 - SD.armourCap));   // capped
    const g = new Game(4);
    g.state.shop.mods.spire = { goldPerWave: 10 };
    clearWave(g);
    const plain = new Game(4); clearWave(plain);
    expect(g.state.gold - plain.state.gold).toBe(10);
  });

  it('a maxHp pick raises max and current Spire HP', () => {
    const g = new Game(6);
    clearWave(g);
    g.state.shop.offers = [{ id: 'spire_maxhp', rarity: 'rare', target: 'spire', stat: 'maxHp', amount: 8 }];
    const hp = g.state.spireHp, max = g.state.spireMaxHp;
    expect(takeOffer(g.state, 0).ok).toBe(true);
    expect([g.state.spireHp, g.state.spireMaxHp]).toEqual([hp + 8, max + 8]);
  });
});
