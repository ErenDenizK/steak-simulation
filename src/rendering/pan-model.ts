import * as THREE from 'three';
import {
  createIronMaterial,
  createKitchenMesh,
  type KitchenAssets,
  withBakedLight,
} from './kitchen-set.ts';
import { PAN_HEIGHT } from './layout.ts';
import { patchSurface, shiftWorldNormal } from './shaders/patch.ts';

/** Distance to the surface that the brightest value in the section texture stands for. */
const SECTION_DISTANCE_RANGE = 0.06;

const SECTION_DECLARATIONS = /* glsl */ `
uniform sampler2D uDistance;
varying vec2 vSection;

// Height of the grooves that a band saw leaves: fine lines, uneven bands, and a few deep scores.
float sawMarks(vec2 p) {
  float bow = p.y + 0.010 * p.x + 0.004 * sin(p.x * 2.1);
  float fine = n2(vec2(p.x * 1.3, bow * 620.0));
  float medium = n2(vec2(p.x * 0.8 + 7.0, bow * 210.0));
  float score = smoothstep(0.78, 0.95, n2(vec2(p.x * 0.5 + 3.0, bow * 95.0)));
  return fine * 0.45 + medium * 0.55 - 0.7 * score;
}
`;

/**
 * Freshly sawn gray iron: bright metal with dark flakes of graphite, a few casting pores, a
 * rounded burr, and a black skin of seasoning.
 */
const SECTION_COLOR = /* glsl */ `
vec2 p = vWorld.xy;
float fromSurface = texture2D(uDistance, vSection).r * ${SECTION_DISTANCE_RANGE.toFixed(3)};
float skin = 0.0030 + 0.0022 * n2(p * 26.0) + 0.0016 * n2(p * 110.0) + 0.0008 * n2(p * 380.0);
float seasoning = 1.0 - smoothstep(skin - 0.0007, skin + 0.0007, fromSurface);
float burr = smoothstep(skin + 0.0050, skin + 0.0010, fromSurface) * (1.0 - seasoning);
float marks = sawMarks(p);

// The chilled skin of a casting has a finer grain than the slowly cooled middle.
float middle = smoothstep(0.008, 0.030, fromSurface);
vec2 grain = cellular(p * mix(330.0, 210.0, middle) + n2(p * 90.0) * 1.5);
float crystals = smoothstep(0.0, 0.35, grain.y);
vec2 bent = p + 0.004 * vec2(n2(p * 90.0), n2(p * 90.0 + 5.0));
float flakes = abs(n2(bent * vec2(210.0, 330.0)) - 0.5) + abs(n2(bent.yx * vec2(260.0, 190.0) + 9.0) - 0.5) * 0.7;
float graphite = smoothstep(0.075, 0.02, flakes) * mix(0.35, 1.0, middle);
vec2 hole = cellular(p * 34.0 + 11.0);
float holeSize = 0.05 + 0.10 * h21(floor(p * 5.0) + 3.0);
float pores = (1.0 - smoothstep(holeSize * 0.6, holeSize, hole.x + 0.10 * n2(p * 300.0))) *
  step(0.62, h21(floor(p * 9.0))) * middle;

vec3 metal = mix(srgb(120.0, 120.0, 124.0), srgb(186.0, 184.0, 181.0), clamp(marks, 0.0, 1.0));
metal *= mix(0.90, 1.05, crystals) * mix(1.0, 0.50, graphite);
metal = mix(metal, srgb(24.0, 21.0, 20.0), pores);
metal = mix(metal, srgb(206.0, 202.0, 196.0), burr * 0.75);
// A band saw leaves blue and straw tints where the metal ran hot.
metal *= mix(vec3(1.0), vec3(1.06, 0.99, 0.88), smoothstep(0.45, 0.8, n2(p * vec2(1.7, 9.0) + 2.0)));
diffuseColor.rgb = mix(metal, srgb(20.0, 17.0, 16.0), seasoning);
float isMetal = 0.6 * (1.0 - seasoning) * (1.0 - pores) * (1.0 - 0.6 * graphite);

// Light glints across the grooves, so the window shows up as a tall streak. It slides along the
// metal when the camera moves.
float glint = (p.x - 0.25 * cameraPosition.x + 0.62 + 0.34 * (marks - 0.5)) / 0.52;
float second = (p.x - 0.25 * cameraPosition.x - 0.95 + 0.30 * (marks - 0.5)) / 0.36;
float streak = exp(-glint * glint) + 0.45 * exp(-second * second);
totalEmissiveRadiance += metal * isMetal * streak * (0.25 + 1.1 * clamp(marks, 0.0, 1.0)) *
  vec3(0.62, 0.55, 0.46);
totalEmissiveRadiance += vec3(0.30, 0.27, 0.23) * burr * (0.25 + 0.6 * streak);
`;

const SECTION_ROUGHNESS = /* glsl */ `
roughnessFactor = mix(0.36 + 0.18 * marks + 0.2 * graphite, 0.5, seasoning) - 0.10 * burr;
`;

const SECTION_NORMAL = /* glsl */ `
float e = 0.0008;
float slope = sawMarks(p + vec2(0.0, e)) - sawMarks(p - vec2(0.0, e));
vec2 inward = vec2(dFdx(fromSurface), dFdy(fromSurface));
inward /= max(length(inward), 1e-6);
normal = normalize(normal - vec3(inward * (0.75 * burr + 0.5 * seasoning), 0.0));
${shiftWorldNormal('vec3(0.05 * (n2(p * 55.0) - 0.5), -slope * 0.22 * (1.0 - seasoning), 0.0)')}
`;

/** The pan and the parts of it that change. */
export interface PanModel {
  /** Holds what lies in the pan. Its origin is the middle of the cooking surface. */
  group: THREE.Group;
  body: THREE.Group;
  /** Flat faces that close the pan where the look-inside view cuts it. */
  cutFaces: THREE.Mesh;
}

/** Cast-iron pan with a handle. `cutPlane` removes the part in front of it. */
export function createPanModel(assets: KitchenAssets, cutPlane: THREE.Plane): PanModel {
  const iron = createIronMaterial(assets.textures, {
    ...withBakedLight(assets.textures),
    clippingPlanes: [cutPlane],
  });
  const body = new THREE.Group();
  body.add(createKitchenMesh(assets, 'pan', iron), createKitchenMesh(assets, 'pan_handle', iron));
  const cutFaces = createKitchenMesh(assets, 'pan_section', createSectionMaterial(assets));
  cutFaces.castShadow = false;
  cutFaces.visible = false;
  body.add(cutFaces);
  const group = new THREE.Group();
  group.position.y = PAN_HEIGHT;
  return { group, body, cutFaces };
}

function createSectionMaterial({ textures }: KitchenAssets): THREE.Material {
  const material = new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide });
  patchSurface(material, {
    declarations: SECTION_DECLARATIONS,
    color: SECTION_COLOR,
    roughness: SECTION_ROUGHNESS,
    metalness: 'metalnessFactor = isMetal;',
    normal: SECTION_NORMAL,
    vertex: { declarations: 'varying vec2 vSection;', main: 'vSection = uv;' },
    uniforms: {
      uDistance: { value: textures.panSectionDistance },
    },
  });
  return material;
}
