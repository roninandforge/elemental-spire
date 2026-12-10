// @vitest-environment jsdom
// path-plan-ui (v1 R0): planned route tiles carry a faint creep stain; 'pathFinal' shows the banner once.
import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { makeView } from './render-scene.harness';
import { groundShade } from '../src/render/scene';
import { Hud } from '../src/ui/hud';
import { Game } from '../src/sim/game';

const STAIN = new THREE.Color(0x5a616c).lerp(new THREE.Color(0x4a1f63), 0.25);
// look-v1: every tile is shaded by groundShade; divide it out so the stain check stays about the stain
const colourAt = (mesh: THREE.InstancedMesh, i: number, w = 25) => { const c = new THREE.Color(); mesh.getColorAt(i, c); return c.multiplyScalar(1 / groundShade(i % w, Math.floor(i / w))); };
// instanceColor is a Float32 buffer, so compare with a tolerance rather than exact equality
const isStain = (c: THREE.Color) => Math.abs(c.r - STAIN.r) + Math.abs(c.g - STAIN.g) + Math.abs(c.b - STAIN.b) < 1e-4;

describe('path-plan-ui', () => {
  it('1 & 2: route tiles wear the stain; revealed tiles leave it', () => {
    const { view, game } = makeView(11);
    const g = game.state.grid, mesh = (view as any).tileMesh as THREE.InstancedMesh;
    const draws = mesh.count;
    for (const t of g.route) expect(isStain(colourAt(mesh, t.ty * g.width + t.tx))).toBe(true);
    for (const t of g.path) if (g.tiles[t.ty * g.width + t.tx] === 'path')
      expect(isStain(colourAt(mesh, t.ty * g.width + t.tx))).toBe(false);
    const next = g.route.slice(0, 3);
    game.startWave(); (game.state as any).spawnCursor = 1e9; game.state.enemies = []; game.step(1 / 60);
    view.render(1 / 60);
    for (const t of next) expect(isStain(colourAt(mesh, t.ty * g.width + t.tx))).toBe(false);
    for (const t of g.route) expect(isStain(colourAt(mesh, t.ty * g.width + t.tx))).toBe(true);
    expect(mesh.count).toBe(draws); // 4: an instance colour, no new mesh
  });

  it('3: pathFinal shows the banner once; a later wave banner still works', () => {
    vi.useFakeTimers();
    const root = document.createElement('div'); document.body.appendChild(root);
    const hud = new Hud(root, new Game(1) as any, {} as any);
    hud.onEvents([{ t: 'pathFinal', wave: 50 }]);
    expect(hud.waveBanner.textContent).toBe('THE HIVE HAS DUG IN — THE ROUTE IS FINAL');
    expect(hud.waveBanner.style.display).toBe('block');
    vi.advanceTimersByTime(3000);
    expect(hud.waveBanner.style.display).toBe('none');
    hud.onEvents([{ t: 'waveStart', wave: 51 }]);
    expect(hud.waveBanner.textContent).toBe('HIVE CONTACT — WAVE 51');
    vi.useRealTimers();
  });
});
