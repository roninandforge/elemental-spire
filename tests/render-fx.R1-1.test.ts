import * as THREE from 'three';
import { Effects } from '../src/render/effects';
import type { SimEvent } from '../src/sim/types';

describe('render-fx R1-1 lightning chain', () => {
  it('builds a jagged multi-point polyline with a fading glow and a core that flickers out (spec: flickers out over ~0.15 s; this overrides the constant core of R1-1)', () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const fx = new Effects(scene, camera);

    const events: SimEvent[] = [
      { t: 'shot', towerId: 1, element: 'lightning', from: { x: 0, y: 0 }, to: [{ x: 2, y: 2 }] },
    ];
    const game: any = { state: { grid: { spire: { tx: 0, ty: 0 } } } };

    fx.handle(events, game);

    const group = scene.children[0] as THREE.Group;
    expect(group).toBeDefined();
    expect(group.children.length).toBe(2);

    const glow = group.children[0] as THREE.Line;
    const core = group.children[1] as THREE.Line;

    // Jagged polyline has intermediate points, not just the two endpoints.
    expect(glow.geometry.attributes.position.count).toBeGreaterThan(2);

    const glowOpacityBefore = (glow.material as THREE.LineBasicMaterial).opacity;
    expect(glowOpacityBefore).toBeGreaterThan(0);

    fx.update(0.05);

    const glowOpacityAfter = (glow.material as THREE.LineBasicMaterial).opacity;
    expect(glowOpacityAfter).toBeLessThanOrEqual(glowOpacityBefore);
    expect((core.material as THREE.LineBasicMaterial).opacity).toBeLessThan(1);

    fx.dispose();
  });
});
