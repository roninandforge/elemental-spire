import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Effects } from '../src/render/effects';
import { Game } from '../src/sim/game';

describe('render-fx R2-5 leak streaks', () => {
  it('spawnLeak adds 6 red streak meshes plus flash and ring', () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const fx = new Effects(scene, camera);
    const game = new Game(1);
    game.startWave();
    const spire = game.state.grid.spire;
    fx.handle([{ t: 'leak', enemyId: 1, damage: 1 } as any], game);
    // find the pooled group with children
    const groups = scene.children.filter((c) => c instanceof THREE.Group) as THREE.Group[];
    expect(groups.length).toBeGreaterThan(0);
    const g = groups[groups.length - 1];
    // flash + ring + 6 streaks = 8
    expect(g.children.length).toBe(8);
    fx.dispose();
  });
});
