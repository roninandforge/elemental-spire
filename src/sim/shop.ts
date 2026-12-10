import type { GameState, Offer, Rarity, ShopState } from './types';
import { Rng } from './rng';
import shopData from '../data/shop.json';

/** R1 shop: seeded offers after each cleared wave; picks add to `ShopState.mods`, read by combat and the Spire. */
type Entry = { id: string; target: string; stat: string; base: number };
type Legend = { id: string; name: string; target: string; stat: string; effect: string };
export const SD = shopData as {
  slots: number; pityAfter: number; extraPickBase: number; extraPickPerWave: number; armourCap: number;
  rerollBase: number; rerollStep: number; interestRate: number; interestCap: number; caps: Record<string, number>;
  rarities: { id: Rarity; p: number; mult: number }[]; pool: Entry[]; legendaries: Legend[];
};
const BASE: Record<string, number> = Object.fromEntries(SD.pool.map((e) => [`${e.target}.${e.stat}`, e.base]));
const MULT = Object.fromEntries(SD.rarities.map((r) => [r.id, r.mult])) as Record<Rarity, number>;
const RANK: Record<Rarity, number> = { common: 0, uncommon: 1, rare: 2, legendary: 3 };

export const newShop = (): ShopState => ({ offers: [], picks: 0, dry: 0, legends: [], mods: {}, rerolls: 0 });

/** One rarity roll against the table in shop.json. */
export function rollRarity(rng: Rng): Rarity {
  let r = rng.next();
  for (const t of SD.rarities) if ((r -= t.p) < 0) return t.id;
  return SD.rarities[0].id;
}

const offer = (e: Entry | Legend, rarity: Rarity): Offer => ({
  id: e.id, rarity, target: e.target, stat: e.stat, amount: BASE[`${e.target}.${e.stat}`] * MULT[rarity],
  ...('effect' in e ? { legend: e.id, name: e.name, effect: e.effect } : {}),
});

/** Most a stat may stack to: tower stats per `caps`, Spire armour at armourCap; flat Spire stats never cap. */
export const cap = (target: string, stat: string): number =>
  target === 'spire' ? (stat === 'armour' ? SD.armourCap : Infinity) : SD.caps[stat] ?? Infinity;

/** Roll one shop: `slots` distinct offers; a Legendary only if one is left untaken; pity forces a Rare; a capped
 *  stat is never offered. `count` false (a reroll) leaves the pity counter alone. */
export function rollShop(shop: ShopState, rng: Rng, count = true): Offer[] {
  const out: Offer[] = [];
  const pick = <T extends Entry | Legend>(xs: T[]) => {
    const free = xs.filter((x) => !out.some((o) => o.id === x.id) && !shop.legends.includes(x.id)
      && mod(shop, x.target, x.stat) < cap(x.target, x.stat));
    return free.length ? free[rng.int(0, free.length - 1)] : null;
  };
  for (let i = 0; i < SD.slots; i++) {
    let rarity = rollRarity(rng);
    if (i === SD.slots - 1 && shop.dry >= SD.pityAfter && out.every((o) => RANK[o.rarity] < RANK.rare)) {
      rarity = RANK[rarity] < RANK.rare ? 'rare' : rarity;
    }
    const legend = rarity === 'legendary' ? pick(SD.legendaries) : null;
    out.push(legend ? offer(legend, rarity) : offer(pick(SD.pool)!, rarity === 'legendary' ? 'rare' : rarity));
  }
  if (count) shop.dry = out.some((o) => RANK[o.rarity] >= RANK.rare) ? 0 : shop.dry + 1;
  return out;
}

/** Gold for the next pick in this shop: the first is free, then extraPickBase × k, rising 5 % per wave. */
export const pickCost = (s: GameState): number =>
  s.shop.picks ? Math.round(SD.extraPickBase * s.shop.picks * (1 + SD.extraPickPerWave * s.wave)) : 0;

export const mod = (shop: ShopState, target: string, stat: string): number => shop.mods[target]?.[stat] ?? 0;

/** Gold for the next reroll in this shop: rerollBase, +rerollStep for each one already bought. */
export const rerollCost = (s: GameState): number => SD.rerollBase + SD.rerollStep * s.shop.rerolls;

/** Replace every open offer for gold; a reroll is not a shop for pity. */
export function reroll(s: GameState, rng: Rng): { ok: boolean; reason?: string } {
  const cost = rerollCost(s);
  if (s.phase !== 'shop') return { ok: false, reason: 'no shop' };
  if (s.gold < cost) return { ok: false, reason: 'gold' };
  s.gold -= cost;
  s.shop.rerolls++;
  s.shop.offers = rollShop(s.shop, rng, false);
  return { ok: true };
}

/** Wave-clear interest: interestRate of unspent gold, at most interestCap. */
export const interest = (gold: number): number => Math.min(SD.interestCap, Math.floor(gold * SD.interestRate));

/** Take offer `i`: pay, add its amount, mark a Legendary taken. The offer leaves the shop. */
export function takeOffer(s: GameState, i: number): { ok: boolean; reason?: string } {
  const o = s.shop.offers[i];
  if (s.phase !== 'shop' || !o) return { ok: false, reason: 'no offer' };
  const cost = pickCost(s);
  if (mod(s.shop, o.target, o.stat) >= cap(o.target, o.stat)) return { ok: false, reason: 'capped' };   // a twin offer capped it
  if (s.gold < cost) return { ok: false, reason: 'gold' };
  s.gold -= cost;
  s.shop.picks++;
  s.shop.offers.splice(i, 1);
  (s.shop.mods[o.target] ??= {})[o.stat] = Math.min(cap(o.target, o.stat), mod(s.shop, o.target, o.stat) + o.amount);
  if (o.legend) s.shop.legends.push(o.legend);
  if (o.target === 'spire' && o.stat === 'maxHp') { s.spireMaxHp += o.amount; s.spireHp += o.amount; }
  return { ok: true };
}

/** Tower stats with the shop's per-type mods: damage and burn scale, range grows, fire rate shortens cooldown. */
export function modStats<T extends { damage: number; range: number; cooldown: number; burnDps?: number }>(
  st: T, shop: ShopState, type: string,
): T {
  const m = shop.mods[type];
  if (!m) return st;
  const d = 1 + (m.damage ?? 0);
  return { ...st, damage: st.damage * d, range: st.range * (1 + (m.range ?? 0)),
    cooldown: st.cooldown / (1 + (m.rate ?? 0)), ...(st.burnDps !== undefined ? { burnDps: st.burnDps * d } : {}) };
}

/** Leak damage after Spire armour (capped). */
export const armoured = (shop: ShopState, dmg: number): number =>
  dmg * (1 - Math.min(SD.armourCap, mod(shop, 'spire', 'armour')));
