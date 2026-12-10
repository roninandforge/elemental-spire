// @vitest-environment jsdom
// fusion-v3 phase 1 acceptance (2026-11-05): the tier-3 and Apex chains as grids like the tier-2 chart, with the
// cells you hold the ingredients for outlined.
import { describe, it, expect } from 'vitest';
import type { TowerType } from '../src/sim/types';
import { createTower } from '../src/sim/towers';
import { apexResult } from '../src/sim/fusion';
import { tier3Grid, apexGrid, makeable } from '../src/sim/towerinfo';
import { Game } from '../src/sim/game';
import { Hud } from '../src/ui/hud';
import fusionsData from '../src/data/fusions.json';

const F = fusionsData as any;
const noop = () => {};
const acts = { onPickTower: noop, onPlace: noop, onSelectTower: noop, onStartWave: noop, onUpgrade: noop,
  onSell: noop, onCyclePriority: noop, onRestart: noop, onPause: noop, onCycleSpeed: noop } as any;
const field = (types: TowerType[]) => {
  const g = new Game(2); g.state.towers.length = 0;
  types.forEach((t, i) => { const x = createTower(500 + i, t, { tx: i, ty: 0 }); if (F.towers[t]) x.elements = [...F.towers[t].elements]; g.state.towers.push(x); });
  return g;
};

describe('fusion-v3 p1: the grids', () => {
  it('tier 3: 10 tier-2 rows x 4 base columns, every recipe in its cell, blank where there is none', () => {
    const { rows, cols, cells } = tier3Grid();
    expect([rows.length, cols.length]).toEqual([10, 4]);
    expect(cells.flat().filter(Boolean)).toHaveLength(Object.keys(F.recipes3).length);
    // F1-2: from the recipe side, so the check does not copy the grid's own lookup
    for (const [k, id] of Object.entries(F.recipes3)) {
      const [t2, b] = k.split('+');
      expect(cells[rows.findIndex((r) => r.id === t2)][cols.findIndex((c) => c.id === b)]?.id, k).toBe(id);
    }
  });

  it('Apex: 4 elements x area/line; each example pair really makes that Apex', () => {
    const { rows, cols, cells } = apexGrid();
    expect([rows, cols]).toEqual([Object.keys(F.apex), ['area', 'line']]);
    const byName = Object.fromEntries(Object.entries(F.towers).map(([id, d]: any) => [d.name, id]));
    rows.forEach((e, i) => cols.forEach((f, j) => {
      const c = cells[i][j];
      expect(c.id).toBe(F.apex[e][f]);
      const [a, b] = c.example.split(' + ').map((n) => byName[n]);
      expect(apexResult(a, b), `${e} ${f}: ${c.example}`).toBe(c.id);
    }));
  });

  it('the chart renders both grids: 20 tier-3 cells, 20 blanks, 8 Apex cells with their example pair', () => {
    const root = document.createElement('div'); new Hud(root, new Game(2), acts);
    const chart = root.querySelector('#fusion-chart')!;
    expect(chart.querySelectorAll('[data-tier3]')).toHaveLength(20);
    const apex = Array.from(chart.querySelectorAll<HTMLElement>('[data-apex]'));
    expect(apex).toHaveLength(8);
    apexGrid().cells.flat().forEach((c, i) => {   // F1-3: every cell, not just the first
      expect(c.example).toMatch(/^.+ \+ .+$/);
      expect(apex[i].textContent).toContain(`e.g. ${c.example}`);
    });
    expect(chart.textContent).toContain('Area (chain, shell, pulse first)');
    expect(chart.textContent).toContain('Line (rail, bolt first)');
  });
});

describe('fusion-v3 p1: what you can make', () => {
  it('makeable: tier 2 from two bases, tier 3 from a tier-2 and a base, an Apex from two tier-3s, none after the Apex', () => {
    expect([...makeable(field(['arc_coil', 'frost_spire']))]).toEqual(['cryo_arc']);
    expect(makeable(field(['arc_coil']))).toEqual(new Set());
    expect(makeable(field(['cryo_arc', 'mortar'])).has(F.recipes3['cryo_arc+mortar'])).toBe(true);
    const g = field(['tempest_array', 'cryo_railgun']);
    expect(makeable(g).has(apexResult('tempest_array', 'cryo_railgun')!)).toBe(true);
    g.state.apexBuilt = true;
    expect(makeable(g).has(apexResult('tempest_array', 'cryo_railgun')!)).toBe(false);
  });

  it('opening the chart outlines the cells you can make, and a build refreshes it while open', () => {
    const g = field(['arc_coil', 'frost_spire']), root = document.createElement('div'), hud = new Hud(root, g, acts);
    hud.toggleFusionChart(true);
    expect(Array.from(root.querySelectorAll<HTMLElement>('#fusion-chart .can-make')).map((n) => n.dataset.tower)).toEqual(['cryo_arc', 'cryo_arc']);
    g.state.towers.push(createTower(600, 'mortar', { tx: 5, ty: 0 }));
    hud.onEvents([{ t: 'build', towerId: 600, type: 'mortar', at: { x: 0, y: 0 } }]);
    expect(root.querySelectorAll('#fusion-chart .can-make').length).toBeGreaterThan(2);
  });

  it('fuse and sell refresh the outlines while the chart is open (F1-1)', () => {
    const g = field(['arc_coil', 'frost_spire', 'mortar']), root = document.createElement('div'), hud = new Hud(root, g, acts);
    const marked = () => new Set(Array.from(root.querySelectorAll<HTMLElement>('#fusion-chart .can-make')).map((n) => n.dataset.tower ?? n.dataset.tier3 ?? n.dataset.apex));
    hud.toggleFusionChart(true);
    expect(marked().has(F.recipes3['cryo_arc+mortar'])).toBe(false);
    g.state.towers.forEach((t) => (t.level = 3)); g.state.gold = 5000;
    const out = g.fuseTowers(500, 501)!;   // Arc + Frost -> Cryo Arc, next to a Mortar
    hud.onEvents([{ t: 'fuse', towerId: out.id, removedId: 501, type: out.type }]);
    expect(marked().has(F.recipes3['cryo_arc+mortar'])).toBe(true);
    g.state.towers.splice(g.state.towers.findIndex((t) => t.id === 502), 1);   // sell the Mortar
    hud.onEvents([{ t: 'sell', at: { x: 0, y: 0 }, refund: 0 }]);
    expect(marked().size).toBe(0);
  });
});
