import * as THREE from 'three';
import { createCuttingBoard } from './cutting-board.ts';
import { createEnvironment } from './environment.ts';
import { createFatFilm, type FatFilm } from './fat-film.ts';
import { createHeatKnob, type HeatKnob } from './heat-knob.ts';
import { createPanModel, type PanModel } from './pan-model.ts';
import { createCounter, createWall } from './room.ts';
import { createStove, type Stove } from './stove.ts';

/** Position of the {@link Stage.cutPlane} that leaves the whole pan visible. */
export const CUT_PLANE_OFF = 9;

/**
 * Khronos Neutral without the toe that saturates dark tones: it keeps the hue and compresses only
 * the highlights.
 */
const TONE_MAPPING = /* glsl */ `
vec3 CustomToneMapping(vec3 color) {
  color *= toneMappingExposure;
  float peak = max(color.r, max(color.g, color.b));
  const float start = 0.62;
  if (peak < start) return color;
  float range = 1.0 - start;
  float mapped = 1.0 - range * range / (peak + range - start);
  color *= mapped / peak;
  float keep = 1.0 - 1.0 / (0.22 * (peak - mapped) + 1.0);
  return mix(color, vec3(mapped), keep);
}
`;

/** Everything in the kitchen that stays when a new steak arrives. */
export interface Stage {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  sun: THREE.DirectionalLight;
  fillLight: THREE.DirectionalLight;
  stove: Stove;
  pan: PanModel;
  fatFilm: FatFilm;
  board: THREE.Mesh;
  knob: HeatKnob;
  /** Cuts the pan open for the look-inside view. */
  cutPlane: THREE.Plane;
}

/** Creates the renderer, the lights, and the kitchen on `canvas`. */
export function createStage(canvas: HTMLCanvasElement): Stage {
  const renderer = createRenderer(canvas);
  const scene = new THREE.Scene();
  scene.environment = createEnvironment(renderer);
  scene.environmentIntensity = 0.54;
  scene.background = new THREE.Color(0x1d3a30);
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 60);

  const sun = createSun();
  const fillLight = new THREE.DirectionalLight(0xfff1e0, 1.15);
  fillLight.position.set(2.5, 4.2, 7.5);

  const cutPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), CUT_PLANE_OFF);
  // three.js draws opaque materials in the order of their creation.
  const counter = createCounter();
  const wall = createWall();
  const stove = createStove();
  const pan = createPanModel(cutPlane);
  const fatFilm = createFatFilm(cutPlane);
  pan.group.add(fatFilm.mesh);
  const board = createCuttingBoard();
  const knob = createHeatKnob();

  scene.add(sun, sun.target, fillLight, fillLight.target);
  scene.add(wall, counter, stove.group, pan.group, board, knob.group);
  return { renderer, scene, camera, sun, fillLight, stove, pan, fatFilm, board, knob, cutPlane };
}

function createRenderer(canvas: HTMLCanvasElement): THREE.WebGLRenderer {
  THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
    'vec3 CustomToneMapping( vec3 color ) { return color; }',
    TONE_MAPPING,
  );
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.toneMapping = THREE.CustomToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.localClippingEnabled = true;
  return renderer;
}

/** Strong light from the window. */
function createSun(): THREE.DirectionalLight {
  const sun = new THREE.DirectionalLight(0xfff0da, 4.7);
  sun.position.set(-5.2, 7.4, -4.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, {
    left: -3.2,
    right: 3.2,
    top: 3.2,
    bottom: -3.2,
    near: 2,
    far: 18,
  });
  sun.shadow.radius = 5;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.012;
  return sun;
}
