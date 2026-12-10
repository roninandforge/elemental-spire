// @vitest-environment jsdom
// fusion-v3 phase 2 acceptance (2026-12-09): tower text says what a tower does, in plain numbers.
// Each it() is one check in the new loop (loop-harness/codeloop.py); do not merge or rename them.
import { describe, it, expect } from 'vitest';
import type { TowerType } from '../src/sim/types';
import { createTower } from '../src/sim/towers';
import { statLines } from '../src/sim/towerinfo';
import { Game } from '../src/sim/game';
import { Hud } from '../src/ui/hud';
import fusionsData from '../src/data/fusions.json';
import towersData from '../src/data/towers.json';

const F = fusionsData as any, TDATA = towersData as any;
const noop = () => {};
const acts = { onPickTower: noop, onPlace: noop, onSelectTower: noop, onStartWave: noop, onUpgrade: noop,
  onSell: noop, onCyclePriority: noop, onRestart: noop, onPause: noop, onCycleSpeed: noop } as any;
const one = (type: TowerType, level = 1, grade?: number) => {
  const g = new Game(2); g.state.towers.length = 0;
  const t = createTower(700, type, { tx: 0, ty: 0 }); t.level = level;
  if (F.towers[type]) t.elements = [...F.towers[type].elements];
  if (grade) (t as any).grade = grade;
  g.state.towers.push(t);
  return g;
};
const ALL = [...Object.keys(TDATA.towers), ...Object.keys(F.towers)] as TowerType[];

describe('fusion-v3 p2: statLines', () => {
  it('base tower: exact lines for Arc Coil Lv1', () => {
    expect(statLines('arc_coil' as TowerType, 1)).toEqual([
      'Hits for 14 every 0.9 s, range 3',
      'Jumps to 3 more enemies within 2, keeping 70% each jump',
    ]);
  });

  it('levels scale the numbers: Arc Coil Lv3', () => {
    expect(statLines('arc_coil' as TowerType, 3)[0]).toBe('Hits for 24 every 0.9 s, range 3.3');
  });

  it('a kit tower: exact lines, in the spec order (Ion Storm Battery Lv1)', () => {
    expect(statLines('ion_storm_battery' as TowerType, 1)).toEqual([
      'Hits for 70 every 2 s, range 5.5',
      'Splash radius 1.6',
      'Cannot hit closer than 1',
      'Slows by 60% for 1.5 s',
      'Burns for 12 per second for 2.5 s',
    ]);
  });

  it('the grade multiplies hit and burn damage (Elite Ion Storm Battery)', () => {
    const l = statLines('ion_storm_battery' as TowerType, 1, 2);
    expect(l[0]).toBe('Hits for 105 every 2 s, range 5.5');
    expect(l).toContain('Burns for 18 per second for 2.5 s');
  });

  it('crit, shock and pierce lines (Godslayer)', () => {
    expect(statLines('godslayer' as TowerType, 1)).toEqual([
      'Hits for 420 every 2 s, range 8',
      '30% chance to crit for x4, always on slowed enemies',
      'x1.5 damage to enemies that are slowed and burning',
      'Passes through every enemy in its line',
    ]);
  });

  it('every tower: a hit line first, no undefined/NaN, no duplicates', () => {
    for (const id of ALL) {
      const l = statLines(id, 1);
      expect(l[0], id).toMatch(/^Hits for \d+ every [\d.]+ s, range [\d.]+$/);
      expect(l.join('|'), id).not.toMatch(/undefined|NaN|null/);
      expect(new Set(l).size, id).toBe(l.length);
    }
  });
});

describe('fusion-v3 p2: the text in the UI', () => {
  it('the tower panel lists the stat lines (Thermite Mortar Lv2)', () => {
    const g = one('mortar' as TowerType, 2);
    const root = document.createElement('div'), hud = new Hud(root, g, acts);
    hud.setSelectedTower(700);
    const box = root.querySelector('.stat-lines');
    expect(box).not.toBeNull();
    expect(Array.from(box!.children).map((c) => c.textContent)).toEqual(statLines('mortar' as TowerType, 2));
  });

  it('a graded fused tower shows graded numbers in the panel (Veteran Cryo Arc Pylon)', () => {
    const g = one('cryo_arc' as TowerType, 1, 1);
    const root = document.createElement('div'), hud = new Hud(root, g, acts);
    hud.setSelectedTower(700);
    const box = root.querySelector('.stat-lines')!;
    expect(box.children[0].textContent).toBe(statLines('cryo_arc' as TowerType, 1, 1)[0]);
    expect(box.children[0].textContent).toBe('Hits for 28 every 0.8 s, range 3.5');
  });

  it('chart cells carry the Lv1 stat lines in their tooltip', () => {
    const g = one('arc_coil' as TowerType, 1);
    const root = document.createElement('div');
    new Hud(root, g, acts);
    const cell = root.querySelector<HTMLElement>('#fusion-chart [data-tower="cryo_arc"]');
    expect(cell).not.toBeNull();
    expect(cell!.title).toContain(statLines('cryo_arc' as TowerType, 1)[0]);
  });
});
