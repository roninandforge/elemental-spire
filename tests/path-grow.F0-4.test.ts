// @vitest-environment jsdom
// By hand, for F0-4, on the shared harness (the first version needed a try/catch hack in scene.ts; reverted).
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { makeView } from './render-scene.harness';
import { groundShade } from '../src/render/scene';
import { revealPath } from '../src/sim/grid';

describe('path-grow F0-4 scene recolour', () => {
  it('recolours the new path tiles on the next frame and keeps the same ground mesh', () => {
    const { view, game } = makeView(7);
    const grid = game.state.grid;
    const mesh = (view as any).tileMesh as THREE.InstancedMesh;
    expect(mesh).toBeTruthy();
    const oldSpawn = grid.path[0];
    const added = revealPath(grid, 3);   // path-plan: the game grows the path by revealing its planned route
    expect(added).toBeGreaterThan(0);
    const fresh = grid.path.slice(0, added).map(p => p.ty * grid.width + p.tx);
    const before = fresh.map(i => { const c = new THREE.Color(); mesh.getColorAt(i, c); return c.getHex(); });
    const oldIdx = oldSpawn.ty * grid.width + oldSpawn.tx;
    const pathIdx = grid.path[added + 1].ty * grid.width + grid.path[added + 1].tx;   // an old, untouched path tile
    view.render(0.016);
    expect((view as any).tileMesh).toBe(mesh);
    const hex = (i: number) => { const c = new THREE.Color(); mesh.getColorAt(i, c); return c.getHex(); };
    // moon-board (2026-11-01): path tiles pulse by position between two creep violets, so "looks like path" means
    // "lies on the creep colour line", not "equals one fixed hex".
    const A = new THREE.Color(0x4a1f63), B = new THREE.Color(0x7a35a0);
    const isCreep = (i: number) => { const c = new THREE.Color(); mesh.getColorAt(i, c);
      c.multiplyScalar(1 / groundShade(i % grid.width, Math.floor(i / grid.width)));   // look-v1: divide out the ground shade
      const k = (c.r - A.r) / (B.r - A.r);
      return k > -0.02 && k < 1.02 && Math.abs(A.g + (B.g - A.g) * k - c.g) < 0.01 && Math.abs(A.b + (B.b - A.b) * k - c.b) < 0.01; };
    const after = fresh.map(hex);
    // the old spawn is now plain path and looks like any old path tile
    expect(isCreep(oldIdx)).toBe(true);
    expect(isCreep(pathIdx)).toBe(true);
    // the new non-spawn tiles changed colour (empty -> path) and match old path tiles
    for (let k = 1; k < fresh.length; k++) { expect(after[k]).not.toBe(before[k]); expect(isCreep(fresh[k])).toBe(true); }
    expect(after[0]).not.toBe(before[0]);
    // F1-3: the new spawn uses the spawn colour of a fresh scene, and tile heights match buildGround (no spawn marker exists)
    const { view: v2 } = makeView(7);
    const m2 = (v2 as any).tileMesh as THREE.InstancedMesh;
    const sp0 = game.state.grid.path[added].ty * grid.width + game.state.grid.path[added].tx; // fresh view: spawn = old spawn
    const c2 = new THREE.Color(); m2.getColorAt(oldIdx, c2);
    const base = (c: THREE.Color, i: number) => c.multiplyScalar(1 / groundShade(i % grid.width, Math.floor(i / grid.width)));   // look-v1: compare unshaded
    const a0 = new THREE.Color(); mesh.getColorAt(fresh[0], a0);
    expect(base(a0, fresh[0]).getHex()).toBe(base(c2, oldIdx).getHex());
    expect(sp0).toBe(oldIdx);
    const ma = new THREE.Matrix4(), mb = new THREE.Matrix4();
    for (const i of fresh.slice(1)) { mesh.getMatrixAt(i, ma); m2.getMatrixAt(pathIdx, mb);
      expect(new THREE.Vector3().setFromMatrixScale(ma).y).toBeCloseTo(new THREE.Vector3().setFromMatrixScale(mb).y, 6);
      expect(new THREE.Vector3().setFromMatrixPosition(ma).y).toBeCloseTo(new THREE.Vector3().setFromMatrixPosition(mb).y, 6); }
  });
});
