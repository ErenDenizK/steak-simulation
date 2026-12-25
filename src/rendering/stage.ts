import * as THREE from 'three';
import { createFatFilm, type FatFilm } from './fat-film.ts';
import { createHeatKnob, type HeatKnob } from './heat-knob.ts';
import { createSurroundings, type KitchenAssets } from './kitchen-set.ts';
import { Lens } from './lens.ts';
import { createPanModel, type PanModel } from './pan-model.ts';
import { installLighting } from './shaders/lighting.ts';
import { createFlames, type Flames } from './stove.ts';
import { createSun } from './window-light.ts';

/** Position of the {@link Stage.cutPlane} that leaves the whole pan visible. */
export const CUT_PLANE_OFF = 9;

/** Everything in the kitchen that stays when a new steak arrives. */
export interface Stage {
  renderer: THREE.WebGLRenderer;
  lens: Lens;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  flames: Flames;
  pan: PanModel;
  fatFilm: FatFilm;
  board: THREE.Mesh;
  knob: HeatKnob;
  /** Cuts the pan open for the look-inside view. */
  cutPlane: THREE.Plane;
}

/** Creates the renderer, the lights, and the kitchen on `canvas`. */
export function createStage(canvas: HTMLCanvasElement, assets: KitchenAssets): Stage {
  installLighting();
  const renderer = createRenderer(canvas);
  const scene = new THREE.Scene();
  const generator = new THREE.PMREMGenerator(renderer);
  scene.environment = generator.fromEquirectangular(assets.surroundings).texture;
  generator.dispose();
  assets.surroundings.dispose();
  scene.background = new THREE.Color(0x120e0b);
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 60);
  const sun = createSun();

  const cutPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), CUT_PLANE_OFF);
  const { group: surroundings, board } = createSurroundings(assets);
  const pan = createPanModel(assets, cutPlane);
  const fatFilm = createFatFilm(assets.textures, cutPlane);
  pan.group.add(fatFilm.mesh);
  const flames = createFlames();
  const knob = createHeatKnob();

  scene.add(sun, sun.target, surroundings, pan.body, pan.group, flames.mesh, knob.group);
  return {
    renderer,
    lens: new Lens(renderer),
    scene,
    camera,
    flames,
    pan,
    fatFilm,
    board,
    knob,
    cutPlane,
  };
}

function createRenderer(canvas: HTMLCanvasElement): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    // The lens draws into its own antialiased buffer.
    antialias: false,
    powerPreference: 'high-performance',
  });
  renderer.toneMapping = THREE.CustomToneMapping;
  renderer.toneMappingExposure = 1.32;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.localClippingEnabled = true;
  return renderer;
}
