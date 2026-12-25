import * as THREE from 'three';
import type { KitchenTextures } from './kitchen-set.ts';
import { SCENE_UNITS_PER_METER } from './layout.ts';
import { NOISE } from './shaders/noise.ts';
import { replaceChunks, type Uniforms } from './shaders/patch.ts';
import {
  BODY_COAT_NORMAL,
  BODY_COLOR,
  BODY_DECLARATIONS,
  BODY_DISPLACEMENT,
  BODY_LIGHTS,
  BODY_NORMAL,
  BODY_OCCLUSION,
  BODY_ROUGHNESS,
} from './shaders/steak-body.ts';
import { STEAK_COLORS, STEAK_COMMON } from './shaders/steak-common.ts';
import {
  SECTION_COAT_NORMAL,
  SECTION_COLOR,
  SECTION_DECLARATIONS,
  SECTION_GLOW,
  SECTION_LIGHTS,
  SECTION_NORMAL,
  SECTION_POSITION,
  SECTION_ROUGHNESS,
} from './shaders/steak-section.ts';

const STEAK_LIBRARY = `${NOISE}${STEAK_COMMON}${STEAK_COLORS}`;
const DISCARD_CUT_PART = 'if (dot(uCut.xyz, vLocal) > uCut.w) discard;';
/** A cut position beyond the steak, so that nothing is cut off. */
const NO_CUT = 99;

function createUniforms(shape: THREE.Texture, details: KitchenTextures) {
  return {
    uMuscle: { value: details.meatMuscle },
    uMarbling: { value: details.meatFat },
    uCrust: { value: details.meatCrust },
    uShape: { value: shape },
    uBottomFace: { value: null as THREE.Texture | null },
    uTopFace: { value: null as THREE.Texture | null },
    uVolume: { value: null as THREE.Data3DTexture | null },
    uThickness: { value: 0.3 },
    /** Grading of the heat model's layers. */
    uGrading: { value: 1.5 },
    uSize: { value: new THREE.Vector2() },
    /** Cut plane: normal toward the part that is cut off, and position along it. */
    uCut: { value: new THREE.Vector4(0, 0, 1, NO_CUT) },
    /** Axis of the cut (0 for z, 1 for x) and its position on that axis. */
    uAxis: { value: 0 },
    uOffset: { value: 0 },
    /** Strength of the temperature colors and of the temperature lines on the cut face. */
    uHeatView: { value: 0 },
    uIsolines: { value: 0 },
    /** Height in the world of what the steak lies on. */
    uGround: { value: 0 },
    /** Butter from the spoon: where it lands (x, z), how far it has run, and its strength. */
    uPour: { value: new THREE.Vector4(0, 0, 0, 0) },
    uPourTime: { value: 0 },
    /** Face that the butter lands on: 1 for the top one, -1 for the bottom one. */
    uPourFace: { value: 1 },
  };
}

/** A steak, or half of one: the outside up to a cut plane, and the cut face. */
export class SteakPiece extends THREE.Group {
  readonly uniforms: ReturnType<typeof createUniforms>;
  readonly cutFace: THREE.Mesh;

  /** The geometry and the shape texture are shared between pieces. */
  constructor(geometry: THREE.BufferGeometry, shape: THREE.Texture, details: KitchenTextures) {
    super();
    this.uniforms = createUniforms(shape, details);

    const body = new THREE.Mesh(geometry, createBodyMaterial(this.uniforms));
    body.customDepthMaterial = createShadowMaterial(this.uniforms);
    body.castShadow = true;
    body.receiveShadow = true;
    body.frustumCulled = false;

    this.cutFace = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      createSectionMaterial(this.uniforms),
    );
    this.cutFace.receiveShadow = true;
    this.cutFace.frustumCulled = false;
    this.cutFace.visible = false;
    this.add(body, this.cutFace);
  }

  setThickness(meters: number): void {
    this.uniforms.uThickness.value = meters * SCENE_UNITS_PER_METER;
  }

  /**
   * Cuts the piece and shows the cut face.
   *
   * @param axis - Axis that the cut is perpendicular to.
   * @param removedSide - Side that disappears: 1 for the positive one, -1 for the negative one.
   * @param position - Position of the cut on the axis.
   */
  cut(axis: 'x' | 'z', removedSide: 1 | -1, position: number): void {
    const alongX = axis === 'x';
    this.uniforms.uCut.value.set(
      alongX ? removedSide : 0,
      0,
      alongX ? 0 : removedSide,
      position * removedSide,
    );
    this.uniforms.uAxis.value = alongX ? 1 : 0;
    this.uniforms.uOffset.value = position;
    this.cutFace.visible = true;
  }

  clearCut(): void {
    this.uniforms.uCut.value.set(0, 0, 1, NO_CUT);
    this.cutFace.visible = false;
  }

  /** Shows the current temperature on one half of the cut face, from 0 (off) to 1. */
  setHeatView(strength: number): void {
    this.uniforms.uHeatView.value = strength;
    this.uniforms.uIsolines.value = strength;
  }
}

function createBodyMaterial(uniforms: Uniforms): THREE.Material {
  const material = new THREE.MeshPhysicalMaterial({
    roughness: 0.5,
    clearcoat: 0.4,
    clearcoatRoughness: 0.28,
  });
  material.customProgramCacheKey = () => 'steak-body';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = displaceBody(shader.vertexShader);
    shader.fragmentShader = replaceChunks(shader.fragmentShader, {
      common: /* glsl */ `#include <common>
        varying vec3 vLocal;
        varying float vFace;
        uniform mat3 normalMatrix;
        ${STEAK_LIBRARY}${BODY_DECLARATIONS}`,
      clipping_planes_fragment: DISCARD_CUT_PART,
      color_fragment: BODY_COLOR,
      roughnessmap_fragment: BODY_ROUGHNESS,
      normal_fragment_maps: BODY_NORMAL,
      clearcoat_normal_fragment_maps: BODY_COAT_NORMAL,
      lights_physical_fragment: BODY_LIGHTS,
      lights_fragment_maps: BODY_OCCLUSION,
    });
  };
  return material;
}

/** Depth for the shadow map, so that the shadow follows the relief and the cut. */
function createShadowMaterial(uniforms: Uniforms): THREE.Material {
  const material = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    side: THREE.DoubleSide,
  });
  material.customProgramCacheKey = () => 'steak-shadow';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = displaceBody(shader.vertexShader);
    shader.fragmentShader = replaceChunks(shader.fragmentShader, {
      common: '#include <common>\nvarying vec3 vLocal;\nuniform vec4 uCut;',
      clipping_planes_fragment: DISCARD_CUT_PART,
    });
  };
  return material;
}

function displaceBody(vertexShader: string): string {
  return replaceChunks(vertexShader, {
    common: /* glsl */ `#include <common>
      attribute vec4 aRelief;
      varying vec3 vLocal;
      varying float vFace;
      ${STEAK_LIBRARY}`,
    begin_vertex: BODY_DISPLACEMENT,
  });
}

function createSectionMaterial(uniforms: Uniforms): THREE.Material {
  const material = new THREE.MeshPhysicalMaterial({
    roughness: 0.45,
    clearcoat: 0.5,
    clearcoatRoughness: 0.3,
    side: THREE.DoubleSide,
  });
  material.customProgramCacheKey = () => 'steak-section';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = replaceChunks(shader.vertexShader, {
      common: /* glsl */ `#include <common>
        varying vec3 vLocal;
        uniform float uAxis, uOffset;
        ${STEAK_COMMON}`,
      begin_vertex: SECTION_POSITION,
    });
    shader.fragmentShader = replaceChunks(shader.fragmentShader, {
      common: /* glsl */ `#include <common>
        varying vec3 vLocal;
        uniform mat3 normalMatrix;
        uniform float uAxis, uOffset, uHeatView, uIsolines;
        ${STEAK_LIBRARY}${SECTION_DECLARATIONS}`,
      clipping_planes_fragment: '',
      color_fragment: SECTION_COLOR,
      roughnessmap_fragment: SECTION_ROUGHNESS,
      normal_fragment_maps: SECTION_NORMAL,
      clearcoat_normal_fragment_maps: SECTION_COAT_NORMAL,
      lights_physical_fragment: SECTION_LIGHTS,
      lights_fragment_maps: SECTION_GLOW,
    });
  };
  return material;
}
