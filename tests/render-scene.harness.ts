// r1 harness for render-scene tests. Use it in every render-scene test file:
//   // @vitest-environment jsdom
//   import { makeView } from './render-scene.harness';
//   const { view, game, renderer } = makeView();
// The fake renderer records render() calls; no WebGL is needed. Never import node:fs / node:path in tests.
import { Game } from '../src/sim/game';
import { SceneView, type RendererLike } from '../src/render/scene';

export function fakeRenderer(): RendererLike & { renders: number } {
  const domElement = document.createElement('canvas');
  return {
    domElement, shadowMap: { enabled: false }, renders: 0,
    setSize() {}, setPixelRatio() {},
    render() { (this as any).renders++; },
    dispose() {},
  };
}

export function makeView(seed = 7) {
  const container = document.createElement('div');
  Object.defineProperty(container, 'clientWidth', { value: 800 });
  Object.defineProperty(container, 'clientHeight', { value: 600 });
  document.body.appendChild(container);
  const game = new Game(seed);
  const renderer = fakeRenderer();
  const view = new SceneView(container, game, { renderer });
  return { view, game, renderer, container };
}
