import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/** look-v1: the grade, after output (display space): a touch of contrast, cool shadows, warm highlights, soft vignette. */
export const GRADE = {
  uniforms: { tDiffuse: { value: null }, vignette: { value: 0.35 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float vignette; varying vec2 vUv;
void main() {
  vec3 c = texture2D(tDiffuse, vUv).rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(c, c * vec3(0.92, 0.97, 1.08), 1.0 - smoothstep(0.0, 0.45, l));
  c = mix(c, c * vec3(1.05, 1.0, 0.94), smoothstep(0.55, 1.0, l));
  c = (c - 0.5) * 1.06 + 0.5;
  vec2 d = vUv - 0.5;
  c *= 1.0 - vignette * smoothstep(0.25, 0.75, length(d * vec2(1.0, 0.8)) * 1.4);
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`,
};

export function createPost(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  w: number,
  h: number,
): { render(dt: number): void; setSize(w: number, h: number): void; dispose(): void } {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const bloom = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 1.0, 0.4, 0.85);
  composer.addPass(bloom);

  const output = new OutputPass();
  composer.addPass(output);
  composer.addPass(new ShaderPass(GRADE));
  // EffectComposer.addPass/setSize resize every pass to full size; put bloom back to half resolution (perf).
  const pr = renderer.getPixelRatio();
  bloom.setSize((w * pr) / 2, (h * pr) / 2);

  return {
    render(_dt: number): void {
      composer.render();
    },
    setSize(nw: number, nh: number): void {
      composer.setSize(nw, nh);
      const r = renderer.getPixelRatio();
      bloom.setSize((nw * r) / 2, (nh * r) / 2);
    },
    dispose(): void {
      composer.dispose();
    },
  };
}

