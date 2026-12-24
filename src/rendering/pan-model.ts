import * as THREE from 'three';
import { PAN_HEIGHT } from './layout.ts';
import { patchSurface, shiftWorldNormal } from './shaders/patch.ts';

const COLOR = /* glsl */ `
float grain = n3(vObject * 52.0);
float patina = f3(vObject * 5.0);
diffuseColor.rgb = mix(srgb(34.0, 33.0, 33.0), srgb(58.0, 54.0, 50.0), patina * 0.8) *
  (0.88 + 0.18 * grain);
`;

const ROUGHNESS = /* glsl */ `
roughnessFactor = 0.40 + 0.22 * patina + 0.10 * grain;
`;

const NORMAL = /* glsl */ `
float e = 0.004;
vec3 q = vObject * 48.0;
float n0 = n3(q);
vec3 g = n0 -
  vec3(n3(q + vec3(0.2, 0.0, 0.0)), n3(q + vec3(0.0, 0.2, 0.0)),
       n3(q + vec3(0.0, 0.0, 0.2)));
${shiftWorldNormal('g * 0.42')}
`;

/** Half of the pan's cross-section, from the middle of the floor over the rim and back. */
const PROFILE: readonly THREE.Vector2[] = [
  new THREE.Vector2(0, 0),
  new THREE.Vector2(1.2, 0),
  new THREE.Vector2(1.29, 0.03),
  new THREE.Vector2(1.42, 0.4),
  new THREE.Vector2(1.47, 0.47),
  new THREE.Vector2(1.51, 0.47),
  new THREE.Vector2(1.5, 0.43),
  new THREE.Vector2(1.345, -0.01),
  new THREE.Vector2(1.27, -0.055),
  new THREE.Vector2(0, -0.055),
];

/** The pan and the parts of it that change. */
export interface PanModel {
  group: THREE.Group;
  /** Flat faces that close the pan where the look-inside view cuts it. */
  cutFaces: THREE.Group;
}

/** Cast-iron pan with a handle. `cutPlane` removes the part in front of it. */
export function createPanModel(cutPlane: THREE.Plane): PanModel {
  const group = new THREE.Group();
  group.position.y = PAN_HEIGHT;
  group.add(createBody(cutPlane), createHandle());
  const cutFaces = createCutFaces();
  group.add(cutFaces);
  return { group, cutFaces };
}

function createBody(cutPlane: THREE.Plane): THREE.Mesh {
  const outline: THREE.Vector2[] = [];
  for (let i = 0; i < PROFILE.length - 1; i++) {
    for (let k = 0; k < 4; k++) outline.push(PROFILE[i].clone().lerp(PROFILE[i + 1], k / 4));
  }
  outline.push(PROFILE[PROFILE.length - 1]);

  const material = new THREE.MeshPhysicalMaterial({
    color: 0x232323,
    roughness: 0.5,
    metalness: 0.35,
    side: THREE.DoubleSide,
    clippingPlanes: [cutPlane],
    clipShadows: true,
    clearcoat: 0.25,
    clearcoatRoughness: 0.4,
  });
  const body = new THREE.Mesh(
    new THREE.LatheGeometry(outline, 128),
    patchSurface(material, { color: COLOR, roughness: ROUGHNESS, normal: NORMAL }),
  );
  body.castShadow = true;
  body.receiveShadow = true;
  return body;
}

function createHandle(): THREE.Group {
  const handle = new THREE.Mesh(
    createHandleGeometry(),
    new THREE.MeshPhysicalMaterial({
      color: 0x272625,
      roughness: 0.46,
      metalness: 0.35,
      clearcoat: 0.25,
      clearcoatRoughness: 0.4,
      side: THREE.DoubleSide,
    }),
  );
  handle.castShadow = true;
  handle.receiveShadow = true;
  handle.position.set(1.42, 0.33, 0);
  const pivot = new THREE.Group();
  pivot.rotation.y = 0.62;
  pivot.add(handle);
  return pivot;
}

/** Cast handle with an elliptical section, a narrow waist, and a groove along the top. */
function createHandleGeometry(): THREE.BufferGeometry {
  const rings = 60;
  const segments = 28;
  const positions: number[] = [];
  const indices: number[] = [];
  const roundedPower = (value: number): number => Math.sign(value) * Math.pow(Math.abs(value), 0.8);

  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const x = t * 2.35;
    const tip = Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, (t - 0.9) / 0.1), 2)));
    const halfWidth = (0.1 + 0.13 * Math.exp(-t * 7) + 0.045 * Math.pow(t, 1.5)) * tip;
    const halfHeight = (0.05 + 0.035 * Math.exp(-t * 6)) * Math.max(0.25, tip);
    const centerY = 0.26 * Math.sin((Math.min(1, t * 1.25) * Math.PI) / 2);
    for (let j = 0; j < segments; j++) {
      const angle = (j / segments) * Math.PI * 2;
      const across = Math.cos(angle);
      const up = Math.sin(angle);
      const groove =
        up > 0.3 && t > 0.22 && t < 0.86
          ? -0.35 * halfHeight * Math.exp(-Math.pow(across / 0.45, 2))
          : 0;
      positions.push(
        x,
        centerY + halfHeight * roundedPower(up) + groove,
        halfWidth * roundedPower(across),
      );
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < segments; j++) {
      const a = i * segments + j;
      const b = i * segments + ((j + 1) % segments);
      indices.push(a, b, a + segments, b, b + segments, a + segments);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createCutFaces(): THREE.Group {
  const material = new THREE.MeshStandardMaterial({
    color: 0x8d8a85,
    roughness: 0.38,
    metalness: 0.7,
    side: THREE.DoubleSide,
  });
  const right = new THREE.ShapeGeometry(new THREE.Shape([...PROFILE]));
  const left = right.clone();
  const position = left.getAttribute('position');
  for (let i = 0; i < position.count; i++) position.setX(i, -position.getX(i));
  // Mirroring turns the triangles around, so swap two corners of each.
  const { index } = left;
  if (index) {
    for (let i = 0; i < index.count; i += 3) {
      const first = index.getX(i);
      index.setX(i, index.getX(i + 1));
      index.setX(i + 1, first);
    }
  }
  const faces = new THREE.Group();
  faces.add(new THREE.Mesh(right, material), new THREE.Mesh(left, material));
  faces.visible = false;
  return faces;
}
