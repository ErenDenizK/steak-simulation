import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { replaceChunks } from './shaders/patch.ts';

const STREAM_POSITION = /* glsl */ `
vec3 transformed = position;
float fall = -position.y;
float radius = mix(0.055, 0.026, smoothstep(0.0, 0.5, fall)) +
  0.03 * smoothstep(0.88, 1.0, fall) + 0.006 * sin(fall * 16.0 - uTime * 16.0);
transformed.xz *= radius;
transformed.xz +=
  0.012 * vec2(sin(fall * 7.0 - uTime * 9.0), cos(fall * 6.0 - uTime * 8.0)) * fall;
transformed.y *= uLength;
`;

/** Piece of butter that drops into the pan. */
export function createButterPiece(): THREE.Mesh {
  const piece = new THREE.Mesh(
    new RoundedBoxGeometry(0.4, 0.2, 0.3, 5, 0.035),
    new THREE.MeshPhysicalMaterial({
      color: 0xf2cf6b,
      roughness: 0.38,
      clearcoat: 0.5,
      clearcoatRoughness: 0.25,
      sheen: 0.3,
    }),
  );
  piece.castShadow = true;
  piece.receiveShadow = true;
  piece.visible = false;
  return piece;
}

/** The spoon, its stream of butter, and the uniforms that drive the stream. */
export interface Spoon {
  group: THREE.Group;
  /** Butter that runs off the spoon. */
  stream: THREE.Mesh;
  streamUniforms: { uTime: THREE.IUniform<number>; uLength: THREE.IUniform<number> };
}

/** Steel spoon full of butter for basting. */
export function createSpoon(): Spoon {
  const steel = new THREE.MeshStandardMaterial({
    color: 0xd4d6d3,
    roughness: 0.2,
    metalness: 1,
    side: THREE.DoubleSide,
  });
  const bowl = new THREE.Mesh(
    new THREE.SphereGeometry(0.27, 32, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
    steel,
  );
  bowl.scale.set(1.2, 0.42, 0.85);
  const butter = new THREE.Mesh(
    new THREE.CircleGeometry(0.25, 32).rotateX(-Math.PI / 2),
    new THREE.MeshPhysicalMaterial({ color: 0x8a5512, roughness: 0.08, clearcoat: 1 }),
  );
  butter.scale.set(1.2, 1, 0.85);
  butter.position.y = -0.025;

  const handleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.3, -0.01, 0),
    new THREE.Vector3(0.5, 0.05, 0),
    new THREE.Vector3(0.95, 0.26, 0),
    new THREE.Vector3(1.6, 0.46, 0),
    new THREE.Vector3(2.0, 0.52, 0),
  ]);
  const handle = new THREE.Mesh(new THREE.TubeGeometry(handleCurve, 30, 0.045, 10), steel);
  handle.scale.z = 1.3;
  const handleEnd = new THREE.Mesh(new THREE.SphereGeometry(0.047, 16, 12), steel);
  handleEnd.position.set(2.0, 0.52, 0);
  handleEnd.scale.z = 1.3;

  const group = new THREE.Group();
  group.add(handleEnd, bowl, butter, handle);
  group.traverse((object) => {
    object.castShadow = true;
  });

  const streamUniforms = { uTime: { value: 0 }, uLength: { value: 0.6 } };
  const stream = createStream(streamUniforms);
  group.add(stream);
  group.rotation.set(0, -0.5, 0.16);
  group.visible = false;
  return { group, stream, streamUniforms };
}

function createStream(uniforms: Spoon['streamUniforms']): THREE.Mesh {
  const material = new THREE.MeshPhysicalMaterial({
    color: 0xd99a34,
    transparent: true,
    opacity: 0.82,
    roughness: 0.06,
    clearcoat: 1,
  });
  material.customProgramCacheKey = () => 'butter-stream';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = replaceChunks(shader.vertexShader, {
      common: '#include <common>\nuniform float uTime, uLength;',
      begin_vertex: STREAM_POSITION,
    });
  };
  const geometry = new THREE.CylinderGeometry(1, 1, 1, 14, 14, true).translate(0, -0.5, 0);
  const stream = new THREE.Mesh(geometry, material);
  stream.position.set(-0.3, -0.02, 0);
  return stream;
}

/** Chef's knife for the cut. */
export function createKnife(): THREE.Group {
  const outline = new THREE.Shape();
  outline.moveTo(-1.5, 0.08);
  outline.quadraticCurveTo(-1.2, -0.1, -0.6, -0.14);
  outline.lineTo(0.9, -0.14);
  outline.lineTo(0.9, 0.22);
  outline.lineTo(-0.7, 0.22);
  outline.quadraticCurveTo(-1.2, 0.2, -1.5, 0.08);
  const blade = new THREE.Mesh(
    new THREE.ExtrudeGeometry(outline, {
      depth: 0.016,
      bevelEnabled: true,
      bevelSize: 0.012,
      bevelThickness: 0.006,
      bevelSegments: 2,
    }),
    new THREE.MeshStandardMaterial({ color: 0xd9dcda, roughness: 0.22, metalness: 1 }),
  );
  blade.position.z = -0.008;
  const handle = new THREE.Mesh(
    new RoundedBoxGeometry(1.15, 0.24, 0.13, 4, 0.05),
    new THREE.MeshPhysicalMaterial({ color: 0x20262a, roughness: 0.4, clearcoat: 0.4 }),
  );
  handle.position.set(1.42, 0.09, 0);

  const knife = new THREE.Group();
  knife.add(blade, handle);
  knife.traverse((object) => {
    object.castShadow = true;
  });
  knife.visible = false;
  return knife;
}
