import type { TowerType } from './types';
import { Game } from '../sim/game';
import towersData from '../data/towers.json';
import fusionsData from '../data/fusions.json';
import { towerStats } from './towers';
import { isFused, fusionResult, fusion3Result, apexResult, parent3, tierOf } from './fusion';
import { gradedName, gradeMult } from './synergy';

const TD = towersData as { maxLevel: number; towers: Record<string, any> };
const FD = fusionsData as { fuseMinLevel: number; fuseCost: number; fuseCost3: number; apexCost: number; apexCores: number; apex: Record<string, { area: string; line: string }>; maxLevel: number; recipes: Record<string, string>; recipes3: Record<string, string>; rules: string; towers: Record<string, any> };

export function towerDps(type: TowerType, level: number): number {
  const s = towerStats(type, level) as any;
  const damage = Number.isFinite(s?.damage) ? s.damage : 0;
  const critChance = Number.isFinite(s?.critChance) ? s.critChance : 0;
  const critMult = Number.isFinite(s?.critMult) ? s.critMult : 1;
  const burnDps = Number.isFinite(s?.burnDps) ? s.burnDps : 0;
  const cooldown = Number.isFinite(s?.cooldown) ? s.cooldown : 0;
  const denom = cooldown > 0 ? cooldown : 1;
  const raw = (damage * (1 + critChance * (critMult - 1))) / denom + burnDps;
  return Number.isFinite(raw) ? raw : 0;
}

export interface UpgradePreview {
  cost: number;
  level: [number, number];
  damage: [number, number];
  range: [number, number];
  dps: [number, number];
}

export function upgradePreview(game: Game, towerId: number): UpgradePreview | null {
  const t = game.state.towers.find((x: any) => x.id === towerId);
  if (!t) return null;
  const maxLevel = isFused(t.type) ? FD.maxLevel : TD.maxLevel;
  if (t.level >= maxLevel) return null;
  const cost = game.upgradeCost(towerId);
  if (cost === null) return null;
  const nowStats = towerStats(t.type, t.level) as any;
  const nextStats = towerStats(t.type, t.level + 1) as any;
  return {
    cost,
    level: [t.level, t.level + 1],
    damage: [nowStats.damage, nextStats.damage],
    range: [nowStats.range, nextStats.range],
    dps: [towerDps(t.type, t.level), towerDps(t.type, t.level + 1)],
  };
}

export function fuseHint(game: Game, aId: number, bId: number): { ok: boolean; text: string } {
  const res = game.canFuse(aId, bId);
  const a = game.state.towers.find((t: any) => t.id === aId);
  const b = game.state.towers.find((t: any) => t.id === bId);
  const nameA = a ? ((TD.towers as any)[a.type]?.name ?? (FD.towers as any)[a.type]?.name ?? a.type) : '';
  const nameB = b ? ((TD.towers as any)[b.type]?.name ?? (FD.towers as any)[b.type]?.name ?? b.type) : '';
  if (res.ok) {
    const rd = (FD.towers as any)[res.result];
    const resultName = gradedName(rd?.name ?? String(res.result), res.grade);   // fusion-v3: 'Veteran X' from two Lv4s
    return { ok: true, text: `Ready: fuse into ${resultName} for ${res.cost}g${res.tier === 3 ? ' + 1 Core' : res.tier === 4 ? ` + ${FD.apexCores} Cores` : ''}` };
  }
  const reason = res.reason ?? '';
  if (reason === 'level too low') {
    const fa = a && a.level < FD.fuseMinLevel ? FD.fuseMinLevel - a.level : 0;
    const fb = b && b.level < FD.fuseMinLevel ? FD.fuseMinLevel - b.level : 0;
    let lowerName = nameA;
    let more = fa;
    if (fb > fa) { lowerName = nameB; more = fb; }
    const needed = FD.fuseMinLevel;
    return { ok: false, text: `${lowerName} needs Lv${needed} (${more} more upgrade(s))` };
  }
  if (reason === 'not enough gold') {
    const cost = a && b && tierOf(a.type) === 3 ? FD.apexCost : a && b && fusion3Result(a.type, b.type) ? FD.fuseCost3 : FD.fuseCost;
    return { ok: false, text: `Need ${cost}g (you have ${game.state.gold}g)` };
  }
  if (reason === 'no core') return { ok: false, text: a && tierOf(a.type) === 3   // fusion-v2 p1 / p2
    ? `Needs ${FD.apexCores} Cores (you have ${game.state.cores ?? 0})` : 'Needs a Core (every boss drops one)' };
  if (reason === 'shared parent') {
    const p = a && parent3(a.type);
    return { ok: false, text: `Both come from ${p ? FD.towers[p].name : 'one tier-2 tower'}: pair tier-3 towers from different tier-2 towers` };
  }
  if (reason === 'apex limit') return { ok: false, text: 'One Apex per run' };
  if (reason === 'fused input') {
    return { ok: false, text: 'Fused towers cannot fuse again' };
  }
  if (reason === 'no recipe') {
    return { ok: false, text: `No recipe for ${nameA} + ${nameB}` };
  }
  return { ok: false, text: reason };
}

export interface RecipeEntry { a: string; b: string; result: string; role: string; }

export function recipeList(): RecipeEntry[] {
  const out: RecipeEntry[] = [];
  for (const key of Object.keys(FD.recipes)) {
    const [aId, bId] = key.split('+');
    const resultId = FD.recipes[key];
    const aName = (TD.towers as any)[aId]?.name ?? aId;
    const bName = (TD.towers as any)[bId]?.name ?? bId;
    const rd = (FD.towers as any)[resultId];
    const resultName = rd?.name ?? resultId;
    const role = rd?.role ?? '';
    out.push({ a: aName, b: bName, result: resultName, role });
  }
  return out;
}

export function fusionRulesText(): string { return FD.rules; }

/** fusion-v2 chart: the base towers in recipe order and the tower each pair makes (cells[i][j], symmetric; the diagonal is pure). */
/** fusion-v2 p1: the 20 tier-3 recipes in file order, for the chart: "<tier-2> + <base> -> <tier 3>". */
export function tier3List(): { id: string; from: string; base: string; name: string; role: string; signature: string }[] {
  return Object.entries(FD.recipes3).map(([k, id]) => {
    const [t2, b] = k.split('+'), d = FD.towers[id];
    return { id, from: FD.towers[t2].name, base: TD.towers[b].name, name: d.name, role: d.role, signature: d.signature };
  });
}

/** fusion-v2 p2: the 8 Apex towers, by dominant element then form, for the chart. */
export function apexList(): { id: string; element: string; form: string; name: string; role: string; signature: string }[] {
  return Object.entries(FD.apex).flatMap(([element, f]) => (['area', 'line'] as const).map((form) => {
    const d = FD.towers[f[form]];
    return { id: f[form], element, form, name: d.name, role: d.role, signature: d.signature };
  }));
}

export function fusionGrid(): { bases: { id: string; name: string; element: string }[]; cells: { id: string; name: string; role: string; signature: string; pure: boolean }[][] } {
  const ids = ['arc_coil', 'frost_spire', 'mortar', 'ballista'];
  const cell = (a: string, b: string) => {
    const id = FD.recipes[`${a}+${b}`] ?? FD.recipes[`${b}+${a}`], d = FD.towers[id];
    return { id, name: d.name, role: d.role, signature: d.signature, pure: a === b };
  };
  return { bases: ids.map((id) => ({ id, name: TD.towers[id].name, element: TD.towers[id].element })), cells: ids.map((a) => ids.map((b) => cell(a, b))) };
}

// fusion-v3 p1: the tier-3 and Apex chains as grids, like the tier-2 chart.
type Cell = { id: string; name: string; role: string; signature: string };
const cellOf = (id: string): Cell => { const d = FD.towers[id]; return { id, name: d.name, role: d.role, signature: d.signature }; };
const BASES = ['arc_coil', 'frost_spire', 'mortar', 'ballista'];

/** tier 3: the tier-2 towers down the side (recipe order), the four bases across; null where there is no recipe */
export function tier3Grid(): { rows: { id: string; name: string }[]; cols: { id: string; name: string; element: string }[]; cells: (Cell | null)[][] } {
  const rows = [...new Set(Object.keys(FD.recipes3).map((k) => k.split('+')[0]))]
    .sort((a, b) => Object.values(FD.recipes).indexOf(a) - Object.values(FD.recipes).indexOf(b));
  return {
    rows: rows.map((id) => ({ id, name: FD.towers[id].name })),
    cols: BASES.map((id) => ({ id, name: TD.towers[id].name, element: TD.towers[id].element })),
    cells: rows.map((t2) => BASES.map((b) => (FD.recipes3[`${t2}+${b}`] ? cellOf(FD.recipes3[`${t2}+${b}`]) : null))),
  };
}

/** every tier-3 pair (first one survives) that makes an Apex, in recipe order */
const T3 = () => Object.values(FD.recipes3) as TowerType[];
const apexPairs = () => T3().flatMap((a) => T3().map((b) => [a, b, apexResult(a, b)] as const)).filter(([, , r]) => r);

/** Apex: the four elements down the side, area and line across; each cell names one tier-3 pair that makes it */
export function apexGrid(): { rows: string[]; cols: ('area' | 'line')[]; cells: (Cell & { example: string })[][] } {
  const pairs = apexPairs();
  return {
    rows: Object.keys(FD.apex), cols: ['area', 'line'],
    cells: Object.entries(FD.apex).map(([, f]) => (['area', 'line'] as const).map((form) => {
      const [a, b] = pairs.find(([, , r]) => r === f[form]) ?? [];
      return { ...cellOf(f[form]), example: a ? `${FD.towers[a].name} + ${FD.towers[b!].name}` : '' };
    })),
  };
}

/** the towers you hold the ingredients for right now (two different towers on the field, any level or place) */
export function makeable(g: Game): Set<string> {
  const own = g.state.towers.map((t) => t.type), out = new Set<string>();
  own.forEach((a, i) => own.forEach((b, j) => {
    if (i === j) return;
    const r = tierOf(a) === 3 ? (g.state.apexBuilt ? null : apexResult(a, b)) : (fusion3Result(a, b) ?? (tierOf(a) === 1 && tierOf(b) === 1 ? fusionResult(a, b) : null));
    if (r) out.add(r);
  }));
  return out;
}

/** fusion-v3 p2 (2026-11-05): tower text must say what a tower does — plain numbers, one line per stat. */
/** One decimal, no trailing ".0": 3 -> "3", 3.3 -> "3.3". */
const fmt = (x: number): string => String(Math.round(x * 10) / 10);
const pct = (x: number): string => `${Math.round(x * 100)}%`;

/**
 * Every stat a tower has, in the spec's order, as plain sentences. Numbers come from `towerStats`;
 * the flags it does not return for every tower (critOnSlow, pierce, freezeEvery, freezeDuration,
 * groundDps, groundDuration) fall back to the tower's data entry. `groundDps` scales with level the
 * same way `burnDps` does. Damage figures carry the fusion grade.
 */
export function statLines(type: TowerType, level: number, grade = 0): string[] {
  const s: Record<string, any> = (towerStats(type, level) as any) ?? {};
  const d: Record<string, any> = (TD.towers as any)[type] ?? (FD.towers as any)[type] ?? {};
  const val = (k: string): number | undefined => {
    const v = k in s ? s[k] : d[k];
    return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
  };
  const flag = (k: string): any => (k in s ? s[k] : d[k]);
  const has = (k: string): boolean => { const v = val(k); return v !== undefined && v !== 0; };
  const dmg = (x: number): number => Math.round(x * gradeMult(grade));

  const out: string[] = [];
  out.push(`Hits for ${dmg(val('damage') ?? 0)} every ${fmt(val('cooldown') ?? 0)} s, range ${fmt(val('range') ?? 0)}`);

  if (has('chain')) out.push(`Jumps to ${val('chain')} more enemies within ${fmt(val('chainRange') ?? 0)}, keeping ${pct(val('chainFalloff') ?? 0)} each jump`);
  if (has('splashRadius')) out.push(`Splash radius ${fmt(val('splashRadius') as number)}`);
  if (has('minRange')) out.push(`Cannot hit closer than ${fmt(val('minRange') as number)}`);
  if (has('slow')) out.push(`Slows by ${pct(val('slow') as number)} for ${fmt(val('slowDuration') ?? 0)} s`);
  if (has('burnDps')) out.push(`Burns for ${dmg(val('burnDps') as number)} per second for ${fmt(val('burnDuration') ?? 0)} s`);
  if (has('critChance')) {
    const cm = val('critMult') ?? 1;
    out.push(`${pct(val('critChance') as number)} chance to crit for x${fmt(cm)}` + (flag('critOnSlow') ? ', always on slowed enemies' : ''));
  }
  if (has('shredPerHit')) out.push(`Each hit strips ${fmt(val('shredPerHit') as number)} armour`);
  if (has('arcs')) out.push(`Throws ${val('arcs')} arcs within ${fmt(val('arcRange') ?? 0)} for ${pct(val('arcDamage') ?? 0)} damage`);
  if (has('freezeEvery')) out.push(`Every ${val('freezeEvery')} volleys, a freeze for ${fmt(val('freezeDuration') ?? 0)} s`);

  // groundDps scales with level like burnDps: take the ratio the sim already applied to burnDps.
  const burnStat = val('burnDps'), burnBase = typeof d.burnDps === 'number' ? d.burnDps : 0;
  const burnScale = burnStat && burnBase ? burnStat / burnBase : 1;
  const groundDps = 'groundDps' in s && typeof s.groundDps === 'number'
    ? s.groundDps
    : (typeof d.groundDps === 'number' ? d.groundDps * burnScale : undefined);
  if (groundDps !== undefined && groundDps !== 0) out.push(`Leaves fire on the ground: ${dmg(groundDps)} per second for ${fmt(val('groundDuration') ?? 0)} s`);

  const shock = val('shockMult');
  if (shock !== undefined && shock > 1) out.push(`x${fmt(shock)} damage to enemies that are slowed and burning`);
  if (flag('pierce') === true || (val('pierceWidth') ?? 0) > 0) out.push('Passes through every enemy in its line');

  return out;
}
