// @vitest-environment jsdom
// hive: the element rides the glow disc; the body carries its kind colour.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { makeView } from './render-scene.harness';
import { ELEMENT_COLOR } from '../src/render/scene';
import { HIVE_COLOR } from '../src/render/hive';

describe('render-scene F0-4 enemy element colour', () => {
  it('each live enemy glow is its element colour, its body its kind colour', () => {
    const { view, game } = makeView();
    const v = view as any;
    game.startWave();
    for (let i = 0; i < 600 && game.state.enemies.filter(e => e.alive).length < 2; i++) game.step(1 / 30);
    view.render(1 / 60);
    const c = new THREE.Color();
    let checked = 0;
    for (const kind of ['swarmer', 'runner'] as const) {
      game.state.enemies.filter(e => e.alive && e.kind === kind).forEach((e, i) => {
        v.hive.glows.get(kind).getColorAt(i, c);
        expect(c.getHex()).toBe(ELEMENT_COLOR[e.element]);
        v.enemyMeshes.get(kind).getColorAt(i, c);
        expect(c.getHex()).toBe(HIVE_COLOR[kind]);
        checked++;
      });
    }
    expect(checked).toBeGreaterThan(0);
  });
});
