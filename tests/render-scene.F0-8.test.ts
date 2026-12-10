import { describe, it, expect } from 'vitest';
import * as sceneModule from '../src/render/scene';

describe('render-scene F0-8 dead code removal', () => {
  it('SceneView is exported and constructible signature present', () => {
    expect(typeof sceneModule.SceneView).toBe('function');
  });
});
