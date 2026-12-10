import { isBuildable } from '../src/sim/grid';
import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { towerDps, upgradePreview, fuseHint, recipeList } from '../src/sim/towerinfo';
import towersData from '../src/data/towers.json';
import fusionsData from '../src/data/fusions.json';

describe('towerDps', () => {
  it('finite for base and fused at levels 1,3,5', () => {
    const types = ['arc_coil','frost_spire','mortar','ballista','cryo_arc','siege_cannon'] as any;
    for (const t of types) {
      for (const lvl of [1,3,5]) {
        const v = towerDps(t, lvl);
        expect(Number.isFinite(v)).toBe(true);
      }
    }
  });
});

describe('upgradePreview', () => {
  it('null at max level and unknown id', () => {
    const g = new Game(1);
    const t = g.placeTower('arc_coil' as any, { tx: 1, ty: 1 } as any);
    expect(t).toBeTruthy();
    // force max
    if (t) { t.level = (towersData as any).maxLevel; }
    expect(upgradePreview(g, t!.id)).toBeNull();
    expect(upgradePreview(g, 99999)).toBeNull();
  });
});

describe('fuseHint', () => {
  it('ready sentence', () => {
    const g = new Game(2);
    // path-plan: route tiles are unbuildable, so find two free side-by-side tiles instead of hard-coding them
    let at = { tx: 1, ty: 1 };
    for (let ty = 1; ty < 24; ty++) for (let tx = 1; tx < 23; tx++)
      if (isBuildable(g.state.grid, { tx, ty }) && isBuildable(g.state.grid, { tx: tx + 1, ty })) { at = { tx, ty }; ty = 99; break; }
    const a = g.placeTower('arc_coil' as any, at as any)!;
    const b = g.placeTower('frost_spire' as any, { tx: at.tx + 1, ty: at.ty } as any)!;
    a.level = 3; b.level = 3;
    g.state.gold = 1000;
    const h = fuseHint(g, a.id, b.id);
    expect(h.ok).toBe(true);
    expect(h.text).toContain('Ready: fuse into');
  });
});

describe('recipeList', () => {
  it('one per recipe with names', () => {
    const r = recipeList();
    const recipes = (fusionsData as any).recipes;
    expect(r.length).toBe(Object.keys(recipes).length);
    expect(r[0].a).toBe('Arc Coil');
  });
});
