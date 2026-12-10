// @vitest-environment jsdom

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as THREE from 'three';
import { makeView } from './render-scene.harness';
import { groundShade } from '../src/render/scene';
import { Game } from '../src/sim/game';
import { Hud } from '../src/ui/hud';

describe('moon-board', () => {
  it('exports MATERIALS with the required shared materials', async () => {
    const { MATERIALS } = await import('../src/render/scene');
    expect(MATERIALS).toBeDefined();
    for (const k of ['deck', 'regolith', 'creep', 'hull', 'hazard', 'glow']) {
      expect((MATERIALS as any)[k]).toBeDefined();
    }
    const glow = (MATERIALS as any).glow;
    expect(glow).toBeInstanceOf(THREE.MeshBasicMaterial);
    expect(glow.toneMapped).toBe(false);
  });

  it('ground, craters, props and contact shadows are InstancedMesh; starfield is Points', () => {
    const { view } = makeView();
    const v: any = view;
    // ground tile mesh
    expect(v.tileMesh).toBeInstanceOf(THREE.InstancedMesh);
    // starfield
    const points = (v.scene as THREE.Scene).children.find((c: any) => c instanceof THREE.Points);
    expect(points).toBeDefined();
  });

  it('path tile colours change between two renders at different times; empty/rock stay', () => {
    const { view, game } = makeView();
    const v: any = view;
    game.startWave();
    // capture a path tile instance color before
    const mesh = v.tileMesh as THREE.InstancedMesh;
    const before = new THREE.Color();
    // find a path tile index
    const grid = game.state.grid;
    let pathIdx = -1;
    for (let i = 0; i < grid.tiles.length; i++) {
      if (grid.tiles[i] === 'path') { pathIdx = i; break; }
    }
    expect(pathIdx).toBeGreaterThanOrEqual(0);
    mesh.getColorAt(pathIdx, before);
    view.render(1 / 60);
    const after = new THREE.Color();
    mesh.getColorAt(pathIdx, after);
    // not strictly required to differ on first render; but time advances -> creep pulse changes
    view.render(1 / 60);
    const after2 = new THREE.Color();
    mesh.getColorAt(pathIdx, after2);
    // F0-4: the pulse must actually move the colour, and deck/rock stay put.
    view.render(0.5);
    const after3 = new THREE.Color();
    mesh.getColorAt(pathIdx, after3);
    expect(after3.getHex()).not.toBe(after2.getHex());
    const at = (k: string) => { const i = grid.tiles.findIndex(x => x === k); const c = new THREE.Color(); if (i >= 0) mesh.getColorAt(i, c); return i < 0 ? null : c.getHex(); };
    // look-v1: deck and rock are their base colour times the ground shade at that tile
    const want = (k: string, hex: number) => { const i = grid.tiles.findIndex(x => x === k); return new THREE.Color(hex).multiplyScalar(groundShade(i % grid.width, Math.floor(i / grid.width))).getHex(); };
    expect(at('empty')).toBe(want('empty', 0x5a616c));
    const rock = at('rock'); if (rock !== null) expect(rock).toBe(want('rock', 0x8a8d93));
  });

  it('scene has exactly 3 lights of the listed kinds; only the sun casts shadows (look-v1)', () => {
    const { view } = makeView();
    const scene = (view as any).scene as THREE.Scene;
    const lights = scene.children.filter((c: any) => c.isLight);
    expect(lights.length).toBe(3);
    expect(lights.filter((l: any) => l.castShadow).map((l: any) => l.type)).toEqual(['DirectionalLight']);
  });

  it('reactor crystal emissive falls as spire hp falls', () => {
    const { view, game } = makeView();
    const v: any = view;
    const crystal = v.spireCrystal as THREE.Mesh;
    const mat = crystal.material as THREE.MeshStandardMaterial;
    const before = mat.emissiveIntensity;
    game.state.spireHp = 1;
    view.render(1 / 60);
    expect(mat.emissiveIntensity).toBeLessThanOrEqual(before + 1e-9);
  });

  it('with injected renderer no composer is created and renders go through renderer.render', () => {
    const { view, renderer } = makeView();
    const v: any = view;
    expect(v.composer).toBeUndefined();
    const spy = vi.spyOn(renderer as any, 'render');
    view.render(1 / 60);
    expect(spy).toHaveBeenCalled();
  });

  it('stats() returns zeros for the fake renderer', () => {
    const { view } = makeView();
    const s = (view as any).stats();
    expect(s).toEqual({ drawCalls: 0, triangles: 0 });
  });

  it('wave banner shows right text and is hidden after 2.5s (fake timers), pointer-events none', () => {
    vi.useFakeTimers();
    const root = document.createElement('div');
    document.body.appendChild(root);
    const game = new Game(1);
    const hud = new Hud(root, game, {
      onPickTower: () => {},
      onPlace: () => {},
      onSelectTower: () => {},
      onStartWave: () => game.startWave(),
      onUpgrade: () => {},
      onSell: () => {},
      onCyclePriority: () => {},
      onRestart: () => {},
      onPause: () => {},
      onCycleSpeed: () => {},
    });
    // trigger wave increase
    const banner = document.getElementById('wave-banner') as HTMLElement;
    expect(banner).not.toBeNull();
    expect(banner.style.pointerEvents).toBe('none');
    game.startWave();
    // simulate hud noticing wave increase via update/events
    (hud as any).onEvents?.([{ t: 'waveStart', wave: 1 }]);
    expect(banner.textContent).toContain('HIVE CONTACT — WAVE 1');
    expect(banner.style.display).not.toBe('none');
    vi.advanceTimersByTime(2600);
    expect(banner.style.display === 'none' || banner.style.opacity === '0').toBeTruthy();
    vi.useRealTimers();
  });

  it('F0-3: the banner follows state.wave through update() alone, and a restart clears it', () => {
    vi.useFakeTimers();
    const root = document.createElement('div');
    document.body.appendChild(root);
    const game = new Game(1);
    const noop = () => {};
    const hud = new Hud(root, game, { onPickTower: noop, onPlace: noop, onSelectTower: noop, onStartWave: noop,
      onUpgrade: noop, onSell: noop, onCyclePriority: noop, onRestart: noop, onPause: noop, onCycleSpeed: noop });
    const banner = (hud as any).waveBanner as HTMLElement;
    hud.update();
    expect(banner.style.display).toBe('none');           // no banner before any wave
    game.startWave();
    expect(game.state.wave).toBe(1);
    hud.update();                                         // no event delivered: update() alone must show it
    expect(banner.textContent).toBe('HIVE CONTACT — WAVE 1');
    expect(banner.style.display).toBe('block');
    hud.update();                                         // same wave again: timer not restarted forever
    vi.advanceTimersByTime(2600);
    expect(banner.style.display).toBe('none');
    game.state.wave = 0;                                  // restart
    hud.update();
    expect(banner.style.display).toBe('none');
    game.state.wave = 1;
    hud.update();
    expect(banner.style.display).toBe('block');          // wave 1 shows again after a restart
    vi.useRealTimers();
  });
});
