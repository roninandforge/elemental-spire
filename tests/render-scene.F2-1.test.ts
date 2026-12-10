// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { makeView } from './render-scene.harness';
import { ELEMENT_COLOR } from '../src/render/scene';
import { HIVE_COLOR } from '../src/render/hive';

describe('render-scene F2-1 hit-flash instance color', () => {
  it('body is white during the flash after an hp drop, then its kind colour; the glow never changes', () => {
    const { view, game } = makeView();
    const v = view as any;
    game.startWave();
    game.step(1 / 60);
    const enemy = game.state.enemies[0];
    expect(enemy).toBeDefined();
    view.render(1 / 60);
    const body = v.enemyMeshes.get(enemy.kind) as THREE.InstancedMesh, glow = v.hive.glows.get(enemy.kind) as THREE.InstancedMesh;
    const c = new THREE.Color();
    // the Carapace greens with damage: expected = violet lerped to acid by the hp lost (computed, never read back)
    const kindHex = () => enemy.kind === 'brute'
      ? new THREE.Color(0x7a3cff).lerp(new THREE.Color(0x39ff9f), 1 - enemy.hp / enemy.maxHp).getHex() : HIVE_COLOR[enemy.kind];
    enemy.hp = Math.max(1, enemy.hp - 5);
    view.render(1 / 60);
    body.getColorAt(0, c); expect(c.getHex()).toBe(0xffffff);
    glow.getColorAt(0, c); expect(c.getHex()).toBe(ELEMENT_COLOR[enemy.element]);
    view.render(0.2);
    body.getColorAt(0, c); expect(c.getHex()).not.toBe(0xffffff);
    expect(c.getHex()).toBe(kindHex());
    glow.getColorAt(0, c); expect(c.getHex()).toBe(ELEMENT_COLOR[enemy.element]);
  });
});
