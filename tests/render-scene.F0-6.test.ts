// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { makeView } from './render-scene.harness';
import { Game } from '../src/sim/game';

describe('render-scene F0-6 capacity growth', () => {
  it('supports more than 512 same-kind enemies without overflow', () => {
    const { view, game } = makeView();
    const g = game as any;
    // inject 600 swarmers
    for (let i = 0; i < 600; i++) {
      g.state.enemies.push({ id: i + 1000, kind: 'swarmer', element: 'fire', hp: 10, maxHp: 10, armor: 0, baseSpeed: 1, distance: 0, pos: { x: 1, y: 1 }, slowFactor: 1, slowUntil: 0, burnDps: 0, burnUntil: 0, shred: 0, reward: 1, xp: 1, leakDamage: 1, alive: true, leaked: false });
    }
    (view as any).render(0.016);
    const mesh = (view as any).enemyMeshes.get('swarmer');
    expect(mesh.count).toBe(600);
  });

  it('grows projectile pool beyond 64', () => {
    const { view, game } = makeView();
    const g = game as any;
    for (let i = 0; i < 80; i++) {
      g.state.projectiles.push({ id: i + 1, towerId: 1, element: 'fire', from: { x: 0, y: 0 }, to: { x: 1, y: 1 }, targetId: -1, speed: 1, travelled: 0, total: 1, damage: 1, splashRadius: 0, crit: false });
    }
    (view as any).render(0.016);
    const active = (view as any).projectileActive;
    expect(active.length).toBe(80);
  });
});
