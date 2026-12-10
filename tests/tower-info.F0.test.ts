// @vitest-environment jsdom
// By hand, for tower-info acceptance 1-5. The first tower-info.test.ts checked only finiteness, one null case,
// a "Ready" prefix and the first recipe name. Every setup step here is asserted, and every expected value is computed
// from the data files, not copied from the code under test.
import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { Hud } from '../src/ui/hud';
import { towerStats } from '../src/sim/towers';
import { towerDps, upgradePreview, fuseHint, recipeList } from '../src/sim/towerinfo';
import towersData from '../src/data/towers.json';
import fusionsData from '../src/data/fusions.json';
import type { TowerType } from '../src/sim/types';

const T = towersData as any, F = fusionsData as any;
const BASE = Object.keys(T.towers) as TowerType[];
const FUSED = Object.keys(F.towers) as TowerType[];
const noop = () => {};
const recipeOf = (a: string, b: string) => F.recipes[`${a}+${b}`] ?? F.recipes[`${b}+${a}`] ?? null;

function pair(game: Game, a: TowerType, b: TowerType, la: number, lb: number) {
  game.state.gold = 100000;
  const g = game.state.grid;
  for (let ty = 1; ty < g.height - 1; ty++) for (let tx = 1; tx < g.width - 2; tx++) {
    if (!game.canPlace(a, { tx, ty }).ok || !game.canPlace(b, { tx: tx + 1, ty }).ok) continue;
    const ta = game.placeTower(a, { tx, ty })!; expect(ta).not.toBeNull();
    const tb = game.placeTower(b, { tx: tx + 1, ty })!; expect(tb).not.toBeNull();
    for (let L = 1; L < la; L++) expect(game.upgradeTower(ta.id)).toBe(true);
    for (let L = 1; L < lb; L++) expect(game.upgradeTower(tb.id)).toBe(true);
    expect(ta.level).toBe(la); expect(tb.level).toBe(lb);
    return { ta, tb };
  }
  throw new Error('no room');
}

describe('tower-info acceptance 1: towerDps', () => {
  it('matches damage*(1+crit*(mult-1))/cooldown + burn for every tower at levels 1, 3, 5', () => {
    let sawCrit = false, sawBurn = false;
    for (const ty of [...BASE, ...FUSED]) for (const L of [1, 3, 5]) {
      const s = towerStats(ty, L) as any;
      const want = (s.damage ?? 0) * (1 + (s.critChance ?? 0) * ((s.critMult ?? 1) - 1)) / s.cooldown + (s.burnDps ?? 0);
      if (s.critChance) sawCrit = true; if (s.burnDps) sawBurn = true;
      const got = towerDps(ty, L);
      expect(Number.isFinite(got)).toBe(true);
      expect(got).toBeCloseTo(want, 6);
    }
    expect(sawCrit && sawBurn).toBe(true);   // the formula's crit and burn terms were actually exercised
  });
});

describe('tower-info acceptance 2: upgradePreview', () => {
  it('matches towerStats and upgradeCost below max; null at max and for an unknown id', () => {
    const game = new Game(11);
    const { ta } = pair(game, 'ballista', 'mortar', 1, 1);
    const p = upgradePreview(game, ta.id)!;
    expect(p).not.toBeNull();
    expect(p.cost).toBe(game.upgradeCost(ta.id));
    expect(p.level).toEqual([1, 2]);
    expect(p.damage).toEqual([towerStats('ballista', 1).damage, towerStats('ballista', 2).damage]);
    expect(p.range).toEqual([towerStats('ballista', 1).range, towerStats('ballista', 2).range]);
    expect(p.dps).toEqual([towerDps('ballista', 1), towerDps('ballista', 2)]);
    while (game.upgradeCost(ta.id) !== null) expect(game.upgradeTower(ta.id)).toBe(true);
    expect(ta.level).toBe(T.maxLevel);
    expect(upgradePreview(game, ta.id)).toBeNull();
    expect(upgradePreview(game, 987654)).toBeNull();
  });
});

describe('tower-info acceptance 3: fuseHint sentences', () => {
  const M = F.fuseMinLevel;
  it('ready', () => {
    const game = new Game(12); const { ta, tb } = pair(game, 'arc_coil', 'frost_spire', M, M);
    expect(game.canFuse(ta.id, tb.id).ok).toBe(true);
    expect(fuseHint(game, ta.id, tb.id)).toEqual({ ok: true, text: `Ready: fuse into ${F.towers[recipeOf('arc_coil', 'frost_spire')].name} for ${F.fuseCost}g` });
  });
  it('level too low names the tower needing more upgrades (tie -> tower a)', () => {
    const game = new Game(13); const { ta, tb } = pair(game, 'arc_coil', 'mortar', M, 1);
    expect(game.canFuse(ta.id, tb.id).reason).toBe('level too low');
    expect(fuseHint(game, ta.id, tb.id)).toEqual({ ok: false, text: `${T.towers.mortar.name} needs Lv${M} (${M - 1} more upgrade(s))` });
    const g2 = new Game(14); const p2 = pair(g2, 'ballista', 'frost_spire', 1, 1);
    expect(fuseHint(g2, p2.ta.id, p2.tb.id).text).toBe(`${T.towers.ballista.name} needs Lv${M} (${M - 1} more upgrade(s))`);
  });
  it('not enough gold', () => {
    const game = new Game(15); const { ta, tb } = pair(game, 'arc_coil', 'ballista', M, M);
    game.state.gold = F.fuseCost - 1;
    expect(game.canFuse(ta.id, tb.id).reason).toBe('not enough gold');
    expect(fuseHint(game, ta.id, tb.id)).toEqual({ ok: false, text: `Need ${F.fuseCost}g (you have ${F.fuseCost - 1}g)` });
  });
  it('fused input', () => {
    const game = new Game(16);
    game.state.gold = 100000;
    const g = game.state.grid;
    let done = false;
    for (let ty = 1; ty < g.height - 1 && !done; ty++) for (let tx = 1; tx < g.width - 3 && !done; tx++) {
      const tiles = [0, 1, 2].map(i => ({ tx: tx + i, ty }));
      const types: TowerType[] = ['arc_coil', 'frost_spire', 'mortar'];
      if (!tiles.every((t, i) => game.canPlace(types[i], t).ok)) continue;
      const [a, b, c] = tiles.map((t, i) => game.placeTower(types[i], t)!);
      for (const t of [a, b, c]) for (let L = 1; L < M; L++) expect(game.upgradeTower(t.id)).toBe(true);
      expect(game.fuseTowers(a.id, b.id)).not.toBeNull();
      // a is now fused on tile 0 and tile 1 is free: put a fresh Lv-M base tower there and ask about a + it
      const d = game.placeTower('ballista', tiles[1])!; expect(d).not.toBeNull();
      for (let L = 1; L < M; L++) expect(game.upgradeTower(d.id)).toBe(true);
      a.type = 'tempest_array' as any; a.level = M;   // fusion-v2 p1: tier-2 + base is a tier-3 recipe now; only tier 3 is final
      expect(game.canFuse(a.id, d.id).reason).toBe('fused input');
      expect(fuseHint(game, a.id, d.id)).toEqual({ ok: false, text: 'Fused towers cannot fuse again' });
      done = true;
    }
    expect(done).toBe(true);
  });
  it('same type is a pure fusion now (fusion-v2 retired "same element: no recipe")', () => {
    const game = new Game(17); const { ta, tb } = pair(game, 'mortar', 'mortar', M, M);
    expect(game.canFuse(ta.id, tb.id)).toMatchObject({ ok: true, result: 'napalm_battery' });
    expect(fuseHint(game, ta.id, tb.id)).toEqual({ ok: true, text: `Ready: fuse into ${F.towers.napalm_battery.name} for ${F.fuseCost}g` });
  });
});

describe('tower-info acceptance 4: recipeList', () => {
  it('one entry per recipe, in file order, with names and the result role', () => {
    const keys = Object.keys(F.recipes);
    const want = keys.map(k => { const [a, b] = k.split('+'); const r = F.recipes[k];
      return { a: T.towers[a].name, b: T.towers[b].name, result: F.towers[r].name, role: F.towers[r].role }; });
    expect(recipeList()).toEqual(want);
    expect(want.every(w => w.role && w.result && w.a && w.b)).toBe(true);
  });
});

describe('tower-info acceptance 5: the selected-tower panel', () => {
  function hudFor(game: Game) {
    const root = document.createElement('div');
    const hud = new Hud(root, game, { onPickTower: noop, onPlace: noop, onSelectTower: noop, onStartWave: noop, onUpgrade: noop,
      onSell: noop, onCyclePriority: noop, onRestart: noop, onPause: noop, onCycleSpeed: noop, onFuse: noop } as any);
    return { root, hud };
  }
  it('base tower: role, signature, DPS, history, upgrade line, fuse hint on the button, rules, recipes, lore', () => {
    const game = new Game(18); const { ta, tb } = pair(game, 'ballista', 'mortar', 1, 1);
    ta.damageDealt = 1234.4; ta.kills = 7;
    const { root, hud } = hudFor(game); hud.setSelectedTower(ta.id);
    const txt = root.textContent!;
    const d = T.towers.ballista;
    for (const s of [d.role, d.signature, d.lore, F.rules, `DPS (one target): ${towerDps('ballista', 1).toFixed(1)}`,
                     'Damage dealt: 1234 · Kills: 7']) expect(txt).toContain(s);
    const s1 = towerStats('ballista', 1), s2 = towerStats('ballista', 2);
    const r1 = (x: number) => Math.round(x * 10) / 10;
    expect(txt).toContain(`Upgrade ${game.upgradeCost(ta.id)}g: damage ${r1(s1.damage)} → ${r1(s2.damage)}, range ${r1(s1.range)} → ${r1(s2.range)}`);
    for (const r of recipeList()) expect(txt).toContain(`${r.a} + ${r.b} → ${r.result} (${r.role})`);
    const fb = Array.from(root.querySelectorAll('button')).filter(b => b.textContent!.startsWith('Fuse with'));
    expect(fb.length).toBe(1);
    const res = F.towers[recipeOf('ballista', 'mortar')].name;
    expect(fb[0].textContent).toBe(`Fuse with ${T.towers.mortar.name} → ${res} (${F.fuseCost}g) · ${fuseHint(game, ta.id, tb.id).text}`);
    expect(fb[0].textContent).toContain('needs Lv');
    expect(fb[0].disabled).toBe(true);
    const sums = Array.from(root.querySelectorAll('details > summary')).map(s => s.textContent);
    expect(sums).toEqual(['Fusion rules', 'Lore']);
    expect(root.querySelector('details')!.hasAttribute('open')).toBe(false);
  });
  it('fused tower: its own lore and role, "cannot fuse again", and Max level at max', () => {
    const game = new Game(19); const M = F.fuseMinLevel;
    const { ta, tb } = pair(game, 'arc_coil', 'ballista', M, M);
    const f = game.fuseTowers(ta.id, tb.id)!; expect(f).not.toBeNull();
    const fd = F.towers[f.type];
    const { root, hud } = hudFor(game); hud.setSelectedTower(f.id);
    const txt = root.textContent!;
    for (const s of [`${fd.name} Fused Lv1`, fd.role, fd.signature, fd.lore, 'Tier 3: fuse with an adjacent base tower',   // fusion-v2 p1: tier 2 is not final
                     `DPS (one target): ${towerDps(f.type, 1).toFixed(1)}`]) expect(txt).toContain(s);
    expect(Array.from(root.querySelectorAll('button')).some(b => b.textContent!.startsWith('Fuse with'))).toBe(false);
    while (game.upgradeCost(f.id) !== null) expect(game.upgradeTower(f.id)).toBe(true);
    hud.setSelectedTower(f.id);
    expect(root.textContent).toContain('Max level');
  });
  it('build buttons carry "<role>: <signature>" as their tooltip', () => {
    const game = new Game(20); const { root } = hudFor(game);
    for (const ty of BASE) {
      const b = root.querySelector(`button[data-type="${ty}"]`) as HTMLButtonElement;
      expect(b).not.toBeNull();
      expect(b.title).toBe(`${T.towers[ty].role}: ${T.towers[ty].signature}`);
    }
  });
});
