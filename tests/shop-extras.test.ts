// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { Rng } from '../src/sim/rng';
import { SD, newShop, rollShop, rerollCost, interest, cap, takeOffer } from '../src/sim/shop';
import { Hud } from '../src/ui/hud';

/** Clear a wave with nothing on the board: kill everything by hand so the shop opens. */
function clearWave(g: Game): void {
  g.startWave();
  for (let i = 0; i < 20000 && g.state.phase === 'wave'; i++) {
    for (const e of g.state.enemies) { e.hp = 0; e.alive = false; }   // dead, never leaks
    g.step(1 / 30);
  }
}

describe('R1 extras (decision 6)', () => {
  it('reroll replaces every offer, costs 20 then 40 then 60, and resets next shop', () => {
    const g = new Game(1), s = g.state;
    clearWave(g);
    s.gold = 1000;
    g.shopPick(0);   // a taken offer comes back: a reroll refills every slot
    const costs: number[] = [], seen = new Set<string>();
    for (let i = 0; i < 3; i++) {
      const gold = s.gold, before = s.shop.offers;
      expect(g.shopReroll().ok).toBe(true);
      costs.push(gold - s.gold);
      expect(s.shop.offers.length).toBe(SD.slots);
      expect(s.shop.offers).not.toBe(before);
      s.shop.offers.forEach((o) => seen.add(o.id + o.rarity));
    }
    expect(seen.size).toBeGreaterThan(SD.slots);   // the draws really changed
    expect(costs).toEqual([20, 40, 60]);
    g.startWave();
    expect(g.shopReroll()).toEqual({ ok: false, reason: 'no shop' });
    clearWave(g);
    expect(rerollCost(s)).toBe(SD.rerollBase);
  });

  it('refuses a reroll without the gold and changes nothing', () => {
    const g = new Game(2), s = g.state;
    clearWave(g);
    s.gold = SD.rerollBase - 1;
    const offers = s.shop.offers, snap = JSON.stringify(offers);
    expect(g.shopReroll()).toEqual({ ok: false, reason: 'gold' });
    expect(s.shop.offers).toBe(offers);
    expect([s.gold, JSON.stringify(s.shop.offers), s.shop.rerolls]).toEqual([SD.rerollBase - 1, snap, 0]);
  });

  it('a reroll never moves the pity counter and never offers a taken Legendary', () => {
    const shop = newShop(), rng = new Rng(5);
    shop.legends = SD.legendaries.map((l) => l.id);
    shop.dry = 3;
    for (let i = 0; i < 2000; i++) {
      for (const o of rollShop(shop, rng, false)) expect(o.legend).toBeUndefined();
      expect(shop.dry).toBe(3);
    }
  });

  it('interest is 10% of unspent gold, at most 20, paid when the wave clears', () => {
    expect([interest(0), interest(99), interest(150), interest(5000)]).toEqual([0, 9, 15, SD.interestCap]);
    const a = new Game(3), b = new Game(3);
    a.state.gold = 150; b.state.gold = 0;
    a.drainEvents();
    clearWave(a); clearWave(b);
    expect(a.state.gold - 150 - b.state.gold).toBe(15);
    expect(a.drainEvents().filter((e) => e.t === 'interest')).toEqual([{ t: 'interest', amount: 15 }]);
    const root = document.createElement('div');
    new Hud(root, a, {} as any).onEvents([{ t: 'interest', amount: 15 }]);
    expect(root.textContent).toContain('+15g interest');
  });

  it('refuses a pick whose stat a twin offer already capped, and charges nothing', () => {
    const g = new Game(7), s = g.state;
    s.phase = 'shop'; s.gold = 500;
    s.shop.mods = { mortar: { range: 0.5 } };
    s.shop.offers = [{ id: 'mortar_range', rarity: 'common', target: 'mortar', stat: 'range', amount: 0.05 }];
    expect(takeOffer(s, 0)).toEqual({ ok: false, reason: 'capped' });
    expect([s.gold, s.shop.picks, s.shop.offers.length]).toEqual([500, 0, 1]);
  });

  it('an emptied shop still shows Reroll', () => {
    const g = new Game(8), root = document.createElement('div');
    const hud = new Hud(root, g, { onStartWave: () => {}, onPickTower: () => {} } as any);
    clearWave(g);
    g.state.shop.offers = [];
    hud.update();
    expect(root.querySelector('#shop-reroll')).not.toBeNull();
  });

  it('stacking caps: a pick stops at its cap; a capped stat is never offered; flat Spire stats never cap', () => {
    expect([cap('mortar', 'damage'), cap('mortar', 'range'), cap('mortar', 'rate')]).toEqual([3, 0.5, 1.5]);
    expect([cap('spire', 'armour'), cap('spire', 'regen'), cap('spire', 'maxHp')]).toEqual([SD.armourCap, Infinity, Infinity]);
    const g = new Game(4), s = g.state;
    s.phase = 'shop';
    s.shop.mods = { mortar: { range: 0.49 } };
    s.shop.offers = [{ id: 'mortar_range', rarity: 'rare', target: 'mortar', stat: 'range', amount: 0.16 }];
    takeOffer(s, 0);
    expect(s.shop.mods.mortar.range).toBe(0.5);
    const rng = new Rng(9);
    for (let i = 0; i < 3000; i++) for (const o of rollShop(s.shop, rng)) expect(o.id).not.toBe('mortar_range');
    s.shop.mods = Object.fromEntries(['arc_coil', 'frost_spire', 'mortar', 'ballista'].map((t) => [t, { damage: 3, range: 0.5, rate: 1.5 }]));
    s.shop.mods.spire = { armour: SD.armourCap };
    for (let i = 0; i < 500; i++) {   // everything capped but the flat Spire stats: the shop still fills
      const o = rollShop(s.shop, rng);
      expect(o.length).toBe(SD.slots);
      for (const x of o) expect(['regen', 'goldPerWave', 'maxHp']).toContain(x.stat);
    }
  });

  it('the shop panel shows a Reroll button with its price', () => {
    const g = new Game(6), root = document.createElement('div');
    let rerolled = 0;
    const hud = new Hud(root, g, { onStartWave: () => {}, onPickTower: () => {}, onShopReroll: () => rerolled++ } as any);
    clearWave(g);
    g.state.gold = 100;
    hud.update();
    const b = root.querySelector('#shop-reroll') as HTMLButtonElement;
    expect(b.textContent).toContain(`${SD.rerollBase}g`);
    b.click();
    expect(rerolled).toBe(1);
  });
});
