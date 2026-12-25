import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { patchSurface, shiftWorldNormal } from './shaders/patch.ts';

const FILE_URLS = import.meta.glob<string>('../assets/kitchen/*', {
  eager: true,
  query: '?url',
  import: 'default',
});
/** Radiance that the brightest value in the light map stands for. See `tools/kitchen/build.py`. */
const LIGHT_MAP_RANGE = 4;

const TEXTURES = {
  light: { file: 'light.webp', isColor: true, repeats: false },
  counterColor: { file: 'counter-color.webp', isColor: true, repeats: true },
  counterRoughness: { file: 'counter-roughness.webp', isColor: false, repeats: true },
  counterNormal: { file: 'counter-normal.webp', isColor: false, repeats: true },
  wallColor: { file: 'wall-color.webp', isColor: true, repeats: true },
  wallNormal: { file: 'wall-normal.webp', isColor: false, repeats: true },
  boardColor: { file: 'board-color.webp', isColor: true, repeats: false },
  boardSurface: { file: 'board-surface.webp', isColor: false, repeats: false },
  boardNormal: { file: 'board-normal.webp', isColor: false, repeats: false },
  brassColor: { file: 'brass-color.webp', isColor: true, repeats: false },
  brassSurface: { file: 'brass-surface.webp', isColor: false, repeats: false },
  brassNormal: { file: 'brass-normal.webp', isColor: false, repeats: false },
  onionColor: { file: 'onion-color.webp', isColor: true, repeats: false },
  onionNormal: { file: 'onion-normal.webp', isColor: false, repeats: false },
  iron: { file: 'iron.webp', isColor: false, repeats: true },
  panSectionDistance: { file: 'pan-section-distance.webp', isColor: false, repeats: false },
  foam: { file: 'foam.webp', isColor: false, repeats: true },
  meatMuscle: { file: 'meat-muscle.webp', isColor: false, repeats: true },
  meatFat: { file: 'meat-fat.webp', isColor: false, repeats: true },
  meatCrust: { file: 'meat-crust.webp', isColor: false, repeats: true },
} as const;

/** Textures by the names in {@link TEXTURES}. */
export type KitchenTextures = Record<keyof typeof TEXTURES, THREE.Texture>;

/** Everything that has to load before the game can start. */
export interface KitchenAssets {
  /** Meshes by the names that `tools/kitchen/build.py` gives them. */
  geometries: ReadonlyMap<string, THREE.BufferGeometry>;
  textures: KitchenTextures;
  /** Panorama of the room, seen from the pan. */
  surroundings: THREE.DataTexture;
}

function fileUrl(name: string): string {
  const url = FILE_URLS[`../assets/kitchen/${name}`];
  if (!url) throw new Error(`There is no kitchen asset named ${name}.`);
  return url;
}

/** Loads the scanned and baked parts of the kitchen. */
export async function loadKitchenAssets(): Promise<KitchenAssets> {
  const textureLoader = new THREE.TextureLoader();
  const loadTexture = async ([name, { file, isColor, repeats }]: [
    string,
    (typeof TEXTURES)[keyof typeof TEXTURES],
  ]): Promise<[string, THREE.Texture]> => {
    const texture = await textureLoader.loadAsync(fileUrl(file));
    // The texture coordinates come from a glTF file, which counts rows from the top.
    texture.flipY = false;
    if (isColor) texture.colorSpace = THREE.SRGBColorSpace;
    if (repeats) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 8;
    return [name, texture];
  };
  const [model, surroundings, textures] = await Promise.all([
    new GLTFLoader().loadAsync(fileUrl('kitchen.glb')),
    new HDRLoader().loadAsync(fileUrl('surroundings.hdr')),
    Promise.all(Object.entries(TEXTURES).map(loadTexture)),
  ]);

  const geometries = new Map<string, THREE.BufferGeometry>();
  model.scene.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      geometries.set(object.name, object.geometry as THREE.BufferGeometry);
    }
  });
  surroundings.mapping = THREE.EquirectangularReflectionMapping;
  return { geometries, surroundings, textures: Object.fromEntries(textures) as KitchenTextures };
}

/** GLSL that wraps the cast-iron texture around a surface. `iron.xyz` is a slope in the world. */
const IRON_DECLARATIONS = /* glsl */ `
uniform sampler2D uIron;

vec4 castIron(vec3 p, vec3 direction, float scale) {
  vec3 weight = pow(abs(direction), vec3(4.0));
  weight /= weight.x + weight.y + weight.z;
  vec3 x = texture2D(uIron, p.zy * scale).rgb, y = texture2D(uIron, p.xz * scale).rgb,
       z = texture2D(uIron, p.xy * scale).rgb;
  // Texture rows run down, so the green channel points the other way.
  vec3 slope = vec3(0.0, 0.5 - x.g, x.r - 0.5) * weight.x +
    vec3(y.r - 0.5, 0.0, 0.5 - y.g) * weight.y + vec3(z.r - 0.5, 0.5 - z.g, 0.0) * weight.z;
  return vec4(slope * 2.0, x.b * weight.x + y.b * weight.y + z.b * weight.z);
}
`;

const IRON_COLOR = /* glsl */ `
vec3 facing = inverseTransformDirection(normalize(vNormal), viewMatrix);
vec4 iron = castIron(vWorld, facing, 1.35);
float patina = smoothstep(0.25, 0.75, castIron(vWorld + 3.0, facing, 0.31).w);
// Scrubbed and heated again and again, the floor wears smooth and brown.
float floorWear = smoothstep(1.32, 1.05, length(vWorld.xz)) * step(0.4, facing.y);
diffuseColor.rgb = mix(srgb(33.0, 31.0, 31.0), srgb(50.0, 42.0, 38.0), patina) *
  mix(0.75, 1.2, iron.w);
`;

const IRON_ROUGHNESS = /* glsl */ `
roughnessFactor = 0.32 + 0.20 * patina + 0.18 * (iron.w - 0.5) - 0.06 * floorWear;
`;

const IRON_NORMAL = /* glsl */ `
${shiftWorldNormal('iron.xyz * mix(0.55, 0.25, floorWear)')}
`;

/** Cast iron with a layer of seasoning. */
export function createIronMaterial(
  textures: KitchenTextures,
  parameters: THREE.MeshPhysicalMaterialParameters = {},
): THREE.Material {
  const material = new THREE.MeshPhysicalMaterial({
    metalness: 0.35,
    clearcoat: 0.3,
    clearcoatRoughness: 0.38,
    ...parameters,
  });
  return patchSurface(material, {
    declarations: IRON_DECLARATIONS,
    color: IRON_COLOR,
    roughness: IRON_ROUGHNESS,
    normal: IRON_NORMAL,
    uniforms: { uIron: { value: textures.iron } },
  });
}

/** Lets a material take its indirect light from the light map. */
export function withBakedLight(textures: KitchenTextures): THREE.MeshPhysicalMaterialParameters {
  const lightMap = textures.light;
  lightMap.channel = 1;
  lightMap.generateMipmaps = false;
  lightMap.minFilter = THREE.LinearFilter;
  // Blender bakes the radiance of a white surface; three.js wants the irradiance.
  return { lightMap, lightMapIntensity: Math.PI * LIGHT_MAP_RANGE };
}

const HOB_COLOR = /* glsl */ `
float smear = f2(vWorld.xz * 1.3 + 4.0) * 0.7 + f2(vWorld.xz * vec2(9.0, 3.0)) * 0.3;
diffuseColor.rgb = vec3(0.007);
`;

const HOB_ROUGHNESS = /* glsl */ `
roughnessFactor = mix(0.10, 0.34, smoothstep(0.35, 0.75, smear));
`;

/** Returns a mesh from the kitchen file. Its light is baked, so it must not move. */
export function createKitchenMesh(
  { geometries }: KitchenAssets,
  name: string,
  material: THREE.Material,
): THREE.Mesh {
  const geometry = geometries.get(name);
  if (!geometry) throw new Error(`The kitchen file has no mesh named ${name}.`);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** The part of the kitchen that never moves, except for the pan. */
export interface Surroundings {
  group: THREE.Group;
  /** Board on which the steak starts and rests. */
  board: THREE.Mesh;
}

/** The counter, the wall, the hob, and the things that stand around. */
export function createSurroundings(assets: KitchenAssets): Surroundings {
  const { textures } = assets;
  const baked = withBakedLight(textures);
  const gain = 1.7;
  const wood = new THREE.MeshPhysicalMaterial({
    ...baked,
    color: new THREE.Color(gain, gain, gain),
    map: textures.counterColor,
    roughness: 0.75,
    roughnessMap: textures.counterRoughness,
    normalMap: textures.counterNormal,
    normalScale: new THREE.Vector2(1.3, 1.3),
    clearcoat: 0.1,
    clearcoatRoughness: 0.2,
  });
  const plaster = new THREE.MeshPhysicalMaterial({
    ...baked,
    color: new THREE.Color(0xfff0dc).multiplyScalar(gain),
    map: textures.wallColor,
    roughness: 0.95,
    normalMap: textures.wallNormal,
    normalScale: new THREE.Vector2(1.6, 1.6),
  });
  const glass = patchSurface(new THREE.MeshPhysicalMaterial(baked), {
    color: HOB_COLOR,
    roughness: HOB_ROUGHNESS,
    normal: '',
  });
  const scanned = (
    name: 'board' | 'brass' | 'onion',
    parameters: THREE.MeshPhysicalMaterialParameters,
  ): THREE.Material =>
    new THREE.MeshPhysicalMaterial({
      ...baked,
      map: textures[`${name}Color`],
      normalMap: textures[`${name}Normal`],
      ...parameters,
    });
  const board = scanned('board', {
    color: new THREE.Color(0.68, 0.64, 0.6),
    roughnessMap: textures.boardSurface,
    clearcoat: 0.08,
    clearcoatRoughness: 0.4,
  });
  const brass = scanned('brass', {
    roughnessMap: textures.brassSurface,
    metalnessMap: textures.brassSurface,
    metalness: 1,
  });
  const onion = scanned('onion', { roughness: 0.42 });

  const group = new THREE.Group();
  const add = (name: string, material: THREE.Material): THREE.Mesh => {
    const mesh = createKitchenMesh(assets, name, material);
    group.add(mesh);
    return mesh;
  };
  add('counter', wood).castShadow = false;
  add('wall', plaster).castShadow = false;
  add('hob', glass);
  add('grate', createIronMaterial(textures, baked));
  add('leaning_board', board);
  add('brass_pan', brass);
  add('onions', onion);
  return { group, board: add('board', board) };
}
