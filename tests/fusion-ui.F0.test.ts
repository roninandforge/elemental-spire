// @vitest-environment jsdom
// By hand, for fusion-ui F0-1/2/3/5: the first tests asserted only that the panel existed and that 'Path length'
// appeared. Every setup step here is asserted.
import { fuseHint } from '../src/sim/towerinfo';
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Game } from '../src/sim/game';
import { Hud } from '../src/ui/hud';
import { GameController } from '../src/main';
import { makeView } from './render-scene.harness';
import { towerStats } from '../src/sim/towers';
import { ELEMENT_COLOR } from '../src/render/scene';
import FD from '../src/data/fusions.json';
import TD from '../src/data/towers.json';
import type { TowerType, Tower } from '../src/sim/types';

const F = FD as any, T = TD as any;
const noop = () => {};
function hudFor(game: Game, onFuse?: (a: number, b: number) => void) {
  const root = document.createElement('div');
  const hud = new Hud(root, game, { onPickTower: noop, onPlace: noop, onSelectTower: noop, onStartWave: noop, onUpgrade: noop,
    onSell: noop, onCyclePriority: noop, onRestart: noop, onPause: noop, onCycleSpeed: noop, onFuse } as any);
  return { root, hud };
}
// a centre tower with up to 3 neighbours, each upgraded to `level`
function cluster(game: Game, centre: TowerType, nbs: TowerType[], level = F.fuseMinLevel) {
  game.state.gold = 100000;
  const g = game.state.grid;
  for (let ty = 1; ty < g.height - 1; ty++) for (let tx = 1; tx < g.width - 1; tx++) {
    const offs = [[1, 0], [-1, 0], [0, 1], [0, -1]].slice(0, nbs.length);
    if (!game.canPlace(centre, { tx, ty }).ok) continue;
    if (!offs.every(([dx, dy], i) => game.canPlace(nbs[i], { tx: tx + dx, ty: ty + dy }).ok)) continue;
    const c = game.placeTower(centre, { tx, ty })!; expect(c).not.toBeNull();
    const ns = offs.map(([dx, dy], i) => { const n = game.placeTower(nbs[i], { tx: tx + dx, ty: ty + dy })!; expect(n).not.toBeNull(); return n; });
    for (const t of [c, ...ns]) for (let L = 1; L < level; L++) expect(game.upgradeTower(t.id)).toBe(true);
    return { c, ns };
  }
  throw new Error('no room for the cluster');
}
const fuseButtons = (root: HTMLElement) => Array.from(root.querySelectorAll('button')).filter(b => b.textContent!.startsWith('Fuse with'));
const recipeOf = (a: TowerType, b: TowerType) => F.recipes[`${a}+${b}`] ?? F.recipes[`${b}+${a}`] ?? null;

describe('fusion-ui F0-1 / acceptance 1: fuse options', () => {
  it('one button per neighbour with a recipe, exact text, enabled exactly when canFuse is ok, reason as title', () => {
    const game = new Game(4);
    // arc_coil centre: neighbours frost_spire, mortar and arc_coil (fusion-v2: same type = pure recipe) all list
    const { c, ns } = cluster(game, 'arc_coil', ['frost_spire', 'mortar', 'arc_coil']);
    expect(recipeOf('arc_coil', 'frost_spire')).toBeTruthy(); expect(recipeOf('arc_coil', 'mortar')).toBeTruthy();
    expect(recipeOf('arc_coil', 'arc_coil')).toBe('storm_pylon');
    const { root, hud } = hudFor(game);
    hud.setSelectedTower(c.id);
    let btns = fuseButtons(root);
    expect(btns.length).toBe(3);
    for (const [i, n] of ns.entries()) {
      const r = recipeOf('arc_coil', n.type);
      expect(btns[i].textContent).toBe(`Fuse with ${T.towers[n.type].name} → ${F.towers[r].name} (${F.fuseCost}g) · ${fuseHint(game, c.id, n.id).text}`);
      expect(btns[i].disabled).toBe(false);
    }
    // gold short: the buttons stay listed but disabled, with the reason as title
    game.state.gold = F.fuseCost - 1; hud.setSelectedTower(c.id);
    btns = fuseButtons(root);
    if (F.fuseCost > 0) { expect(btns.length).toBe(3); for (const b of btns) { expect(b.disabled).toBe(true); expect(b.title).toBe('not enough gold'); } }
  });
  it('a level-too-low neighbour with a recipe is listed disabled; a fused tower shows no fuse options', () => {
    const game = new Game(6);
    const { c, ns } = cluster(game, 'ballista', ['mortar'], 1);
    const { root, hud } = hudFor(game);
    hud.setSelectedTower(c.id);
    const b = fuseButtons(root); expect(b.length).toBe(1); expect(b[0].disabled).toBe(true); expect(b[0].title).toBe('level too low');
    for (let L = 1; L < F.fuseMinLevel; L++) { expect(game.upgradeTower(c.id)).toBe(true); expect(game.upgradeTower(ns[0].id)).toBe(true); }
    expect(game.fuseTowers(c.id, ns[0].id)).not.toBeNull();
    hud.setSelectedTower(c.id);
    expect(fuseButtons(root).length).toBe(0);
  });
});

describe('fusion-ui F0-1 / F0-5 / acceptance 2: fusing from the panel and from G', () => {
  it('clicking a button fuses through the Game API and the panel shows the fused name and "Fused" at once', () => {
    const game = new Game(4);
    const { c, ns } = cluster(game, 'arc_coil', ['frost_spire']);
    let calls = 0;
    const { root, hud } = hudFor(game, (a, b) => { calls++; game.fuseTowers(a, b); });
    hud.setSelectedTower(c.id);
    const btn = fuseButtons(root)[0]; expect(btn).toBeTruthy();
    btn.click();
    expect(calls).toBe(1);
    const r = recipeOf('arc_coil', 'frost_spire');
    expect(c.type).toBe(r); expect(game.state.towers.some(t => t.id === ns[0].id)).toBe(false);
    // no hud.update() call: the click itself must refresh the panel (F0-5)
    expect(root.textContent).toContain(F.towers[r].name); expect(root.textContent).toContain('Fused');
    expect(fuseButtons(root).length).toBe(0);
  });
  it('the panel signature changes with the type, so update() refreshes after a fuse made elsewhere', () => {
    const game = new Game(4);
    const { c, ns } = cluster(game, 'arc_coil', ['frost_spire']);
    const { root, hud } = hudFor(game);
    hud.setSelectedTower(c.id); hud.update();
    const gold = game.state.gold;
    expect(game.fuseTowers(c.id, ns[0].id)).not.toBeNull();
    game.state.gold = gold;                       // same gold, level and kills story: only the type differs
    c.level = 3; c.kills = 0; c.damageDealt = 0;
    const was = root.textContent;
    hud.update();
    expect(root.textContent).not.toBe(was);
    expect(root.textContent).toContain('Fused');
  });
  it('G fuses the selected tower with its first ENABLED option', () => {
    const container = document.createElement('div'), root = document.createElement('div');
    const ctrl = new GameController(container, root, 4);
    const game = ctrl.game;
    // first neighbour (east) is too low to fuse; the second (west) is ready
    const { c, ns } = cluster(game, 'arc_coil', ['frost_spire', 'mortar']);
    ns[0].level = 1;
    const { hud } = hudFor(game);
    ctrl.inject(null, null, hud);
    ctrl.selectedTowerId = c.id;
    ctrl.handleKey('g');
    expect(c.type).toBe(recipeOf('arc_coil', 'mortar'));
    expect(game.state.towers.some(t => t.id === ns[1].id)).toBe(false);
    expect(game.state.towers.some(t => t.id === ns[0].id)).toBe(true);
  });
});

describe('fusion-ui F0-2: path length on the next-wave card', () => {
  it('shows the exact length and updates after a wave grows the path', () => {
    const game = new Game(1);
    const { root, hud } = hudFor(game);
    hud.update();
    const n0 = game.state.grid.path.length;
    expect(root.textContent).toContain(`Path length: ${n0}`);
    expect(game.startWave()).toBe(true);
    for (let i = 0; i < 200000 && game.state.phase === 'wave'; i++) game.step(1 / 60);
    expect(game.state.phase).not.toBe('wave');
    const n1 = game.state.grid.path.length;
    expect(n1).toBeGreaterThan(n0);
    hud.update();
    expect(root.textContent).toContain(`Path length: ${n1}`);
    expect(root.textContent).not.toContain(`Path length: ${n0}`);
  });
});

describe('fusion-ui F0-3 / acceptance 3: the scene after a fuse', () => {
  it('one taller two-colour fused model on a\'s tile, nothing for b, and the ring from towerStats', () => {
    const { view, game } = makeView(4);
    const { c, ns } = cluster(game, 'arc_coil', ['frost_spire']);
    view.render(0.016);
    const v = view as any;
    expect(view.towerView(c.id)).not.toBeNull(); expect(view.towerView(ns[0].id)).not.toBeNull();
    // 2026-11-01 (turrets): read the model through view.towerView(), so instanced turrets keep this check.
    const baseH = view.towerView(c.id)!.height;
    expect(game.fuseTowers(c.id, ns[0].id)).not.toBeNull();
    view.render(0.016);
    expect(view.towerView(ns[0].id)).toBeNull();
    const fused = view.towerView(c.id)!;
    expect(fused).not.toBeNull();
    expect(fused.height).toBeGreaterThan(baseH);
    const colours = new Set(fused.colours);
    for (const el of F.towers[c.type].elements) expect(colours.has(new THREE.Color(ELEMENT_COLOR[el as keyof typeof ELEMENT_COLOR]).getHex())).toBe(true);
    view.setSelected(c.id);
    expect(v.selectedRing.visible).toBe(true);
    expect(v.selectedRing.scale.x).toBeCloseTo(towerStats(c.type, c.level).range, 6);
  });
});
