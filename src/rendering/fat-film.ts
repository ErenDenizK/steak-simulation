import * as THREE from 'three';
import { patchSurface, replaceChunks, shiftWorldNormal } from './shaders/patch.ts';

const DECLARATIONS = /* glsl */ `
uniform float uTime, uSteam, uButter, uFoam, uBrowning, uSteakPresent, uSteakSide, uResidue;
uniform sampler2D uShape;
uniform vec2 uSize;
float gHeight, gFilm, gRim;

float steakDistance(vec2 p) {
  vec2 uv = vec2(p.x / uSize.x + 0.5, -p.y * uSteakSide / uSize.y + 0.5);
  vec2 c = clamp(uv, 0.005, 0.995);
  return texture2D(uShape, c).z - length((uv - c) * uSize);
}

vec3 bubbles(vec2 p, float s, float speed) {
  vec2 q = p * s;
  vec2 i = floor(q), f = fract(q);
  vec3 o = vec3(0.0);
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(x, y);
      vec2 id = i + g;
      float phase = h21(id * 1.7) + uTime * speed * (0.6 + 0.8 * h21(id));
      float age = fract(phase);
      vec2 r = h22(id + floor(phase) * 3.1);
      float R = 0.18 + 0.34 * r.x;
      R *= smoothstep(0.0, 0.35, age);
      float d = length(g + r * 0.8 + 0.1 - f) / max(R, 0.01);
      if (d < 1.0 && age < 0.94) {
        float z = sqrt(1.0 - d * d);
        if (z > o.x) {
          o = vec3(z, d, 1.0);
        }
      }
    }
  }
  return o;
}
`;

const COLOR = /* glsl */ `
float radius = length(vObject.xz);
float d = uSteakPresent > 0.5 ? steakDistance(vObject.xz) : -1.0;
float outside = max(0.0, -d);
// Puddles: butter fills a height field above a threshold. It gathers near the steak and has
// a rounded rim.
float wave =
  f2(vObject.xz * 1.7 + vec2(uTime * 0.012, 3.0)) + 0.10 * n2(vObject.xz * 6.0);
float level = wave + 0.20 * exp(-outside / 0.30) * uSteakPresent -
  0.10 * smoothstep(0.75, 1.2, radius);
float threshold = 0.86 - 0.38 * uButter;
float butter = smoothstep(threshold, threshold + 0.03, level) * step(0.01, uButter);
float depth = clamp((level - threshold) * 3.2, 0.0, 1.0) * butter;
gRim = butter * (1.0 - smoothstep(threshold + 0.018, threshold + 0.075, level));
float nearSteak = exp(-outside * outside / 0.010) * uSteam;
float foam = clamp(
  uFoam * butter *
    (exp(-outside / 0.16) * 1.5 * uSteakPresent +
     smoothstep(0.56, 0.74, f2(vObject.xz * 3.6 + uTime * 0.03)) * 0.9),
  0.0, 1.0
);
vec3 large = bubbles(vObject.xz + n2(vObject.xz * 4.0) * 0.05, 17.0, 0.9),
     medium = bubbles(vObject.xz + 3.1, 34.0, 1.5),
     small = bubbles(vObject.xz + 7.7, 62.0, 2.0);
float largeMask =
        step(0.46, nearSteak * (0.55 + 0.8 * n2(vObject.xz * 9.0)) + foam * 0.55),
      mediumMask =
        step(0.28, nearSteak * (0.5 + n2(vObject.xz * 13.0 + 4.0)) + foam * 0.8),
      smallMask = step(0.20, nearSteak + foam);
float bubbleCover =
  max(large.z * largeMask, max(medium.z * mediumMask, small.z * smallMask));
float bubbleHeight =
  max(large.x * largeMask, max(medium.x * mediumMask * 0.6, small.x * smallMask * 0.35));
gHeight = bubbleHeight + gRim * 0.35;
gFilm = max(butter, 0.16 * smoothstep(0.3, 0.6, wave));
vec3 butterColor = mix(
  srgb(236.0, 158.0, 18.0), srgb(186.0, 92.0, 10.0), smoothstep(0.10, 0.8, uBrowning)
);
butterColor = mix(butterColor, srgb(74.0, 34.0, 10.0), smoothstep(0.8, 2.2, uBrowning));
vec3 color = mix(srgb(96.0, 60.0, 20.0), butterColor, butter);
float alpha =
  mix(0.06, 0.13 + 0.24 * depth + 0.12 * gRim + 0.20 * uBrowning * butter, butter);
float rings = large.z * largeMask * smoothstep(0.74, 0.98, large.y) +
  medium.z * mediumMask * smoothstep(0.68, 0.98, medium.y) + small.z * smallMask * 0.22;
vec3 foamColor = mix(srgb(206.0, 160.0, 92.0), srgb(255.0, 234.0, 178.0), butter);
foamColor =
  mix(foamColor, srgb(178.0, 106.0, 40.0), smoothstep(0.12, 0.75, uBrowning) * 0.85);
color = mix(
  color, foamColor, clamp(rings * 0.6 + foam * (0.40 + 0.25 * bubbleCover), 0.0, 0.95)
);
alpha = max(alpha, clamp(rings * 0.55 + foam * 0.62, 0.0, 0.92));
float residue = uResidue *
  smoothstep(-0.10, 0.05, uSteakPresent > 0.5 ? d : steakDistance(vObject.xz)) *
  smoothstep(0.38, 0.72, f2(vObject.xz * 17.0));
color = mix(color, srgb(52.0, 27.0, 14.0), residue * 0.7);
alpha = max(alpha, residue * 0.6);
float occlusion = uSteakPresent * exp(-outside / 0.10) * 0.75;
color = mix(color, vec3(0.006, 0.004, 0.003), occlusion * (1.0 - bubbleCover * 0.7));
alpha = max(alpha, occlusion);
alpha *= 1.0 - smoothstep(1.16, 1.235, radius + 0.03 * n2(vObject.xz * 6.0));
gFilm = max(gFilm, bubbleCover);
gFilm *= 1.0 - smoothstep(1.16, 1.235, radius);
diffuseColor = vec4(color, alpha);
`;

const ROUGHNESS = /* glsl */ `
roughnessFactor = mix(0.13, 0.32, foam);
`;

const NORMAL = /* glsl */ `
vec2 dg = vec2(dFdx(gHeight), dFdy(gHeight));
float e = 0.01;
vec2 dp = vObject.xz * 3.0 + uTime * 0.05;
vec3 g = vec3(n2(dp) - n2(dp + vec2(e, 0.0)), 0.0, n2(dp) - n2(dp + vec2(0.0, e))) / e;
${shiftWorldNormal('g * 0.05')}
normal = normalize(normal - vec3(dg, 0.0) * 1.8);
`;

/** Blends the color of a thin film with what is below, but keeps its reflection at full strength. */
const OPAQUE = /* glsl */ `
gl_FragColor = vec4(
  totalDiffuse * diffuseColor.a +
    max(outgoingLight - totalDiffuse, 0.0) * gFilm *
      mix(0.12, 1.0, smoothstep(0.15, 0.6, dot(normalize(vViewPosition), normal))),
  diffuseColor.a
);
`;

function createUniforms() {
  return {
    uTime: { value: 0 },
    /** Strength of the bubbles around the steak. */
    uSteam: { value: 0 },
    /** Amount of melted butter, from 0 to 1. */
    uButter: { value: 0 },
    uFoam: { value: 0 },
    uBrowning: { value: 0 },
    /** 1 while the steak lies in the pan, 0 while it does not. */
    uSteakPresent: { value: 0 },
    /** -1 while the steak is flipped, which mirrors its outline. */
    uSteakSide: { value: 1 },
    uShape: { value: null as THREE.Texture | null },
    uSize: { value: new THREE.Vector2(1, 1) },
    /** Strength of the residue that the steak leaves on the pan. */
    uResidue: { value: 0 },
  };
}

/** Values that the game sets on every frame to drive the film. */
export type FatFilmUniforms = ReturnType<typeof createUniforms>;

/** The film and the uniforms that drive it. */
export interface FatFilm {
  mesh: THREE.Mesh;
  uniforms: FatFilmUniforms;
}

/** Butter, foam, bubbles, and residue on the floor of the pan. */
export function createFatFilm(cutPlane: THREE.Plane): FatFilm {
  const uniforms = createUniforms();
  const material = patchSurface(
    new THREE.MeshPhysicalMaterial({
      transparent: true,
      depthWrite: false,
      roughness: 0.1,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      premultipliedAlpha: true,
      clippingPlanes: [cutPlane],
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
    { declarations: DECLARATIONS, color: COLOR, roughness: ROUGHNESS, normal: NORMAL, uniforms },
  );
  const applyPatch = material.onBeforeCompile.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    applyPatch(shader, renderer);
    shader.fragmentShader = replaceChunks(shader.fragmentShader, {
      opaque_fragment: OPAQUE,
      premultiplied_alpha_fragment: '',
    });
  };

  const mesh = new THREE.Mesh(new THREE.CircleGeometry(1.24, 96).rotateX(-Math.PI / 2), material);
  mesh.position.y = 0.006;
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  return { mesh, uniforms };
}
