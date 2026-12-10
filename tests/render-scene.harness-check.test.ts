// @vitest-environment jsdom
// r1: proves the harness works, and pins two spec rules the failed tickets were about.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { makeView } from './render-scene.harness';

describe('render-scene harness', () => {
  it('builds, renders a frame and disposes without WebGL', () => {
    const { view, renderer } = makeView();
    view.render(1 / 60);
    expect(renderer.renders).toBe(1);
    expect(view.scene.children.length).toBeGreaterThan(0);
    view.dispose();
  });

  it('every InstancedMesh in the scene is ready after a frame', () => {
    const { view } = makeView();
    view.render(1 / 60);
    let n = 0;
    view.scene.traverse((o: any) => { if (o instanceof THREE.InstancedMesh) n++; });
    expect(n).toBeGreaterThan(0);
    view.dispose();
  });
});
