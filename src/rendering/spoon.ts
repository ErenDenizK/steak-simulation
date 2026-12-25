import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../simulation/math.ts';
import { patchSurface, replaceChunks } from './shaders/patch.ts';

/** Half axes of the bowl: along the handle, across it, and deep. */
const BOWL = new THREE.Vector3(0.34, 0.105, 0.215);
const STEEL_THICKNESS = 0.013;
/** How much narrower the bowl gets toward the tip than toward the handle. */
const TAPER = 0.2;
const HANDLE_LENGTH = 2.1;
/** Gravity in scene units per second squared. */
const GRAVITY = 98.1;
/** How fast butter above the lip runs off, per second. */
const SPILL_RATE = 9;
/** Share of the bowl that leaves per second when the stream is at its thickest. */
const FULL_FLOW = 1.5;

const UP = new THREE.Vector3(0, 1, 0);

/** Narrows the bowl toward the tip, like an egg. */
const taper = (x: number, z: number): number => z * (1 + (TAPER * x) / BOWL.x);

/** Where the spoon is and how it is held. Angles are in radians. */
interface Pose {
  position: THREE.Vector3;
  /** Lifts the handle, which lowers the tip. */
  pitch: number;
  /** Leans the bowl to its side. */
  roll: number;
}

/** One moment of the basting movement. `overSteak` positions count from the point of the pour. */
interface Key extends Pose {
  time: number;
  overSteak: boolean;
}

const key = (
  time: number,
  [x, y, z]: [number, number, number],
  pitch: number,
  roll: number,
  overSteak = false,
): Key => ({ time, position: new THREE.Vector3(x, y, z), pitch, roll, overSteak });

/**
 * One round of basting: dip in front of the steak, scoop, lift, pour off the tip, and go back.
 * Heights in the pan count from the cooking surface, and heights over the steak from its top.
 */
const MOVEMENT: readonly Key[] = [
  key(0, [0.62, 0.42, 0.92], 0.3, 0.3),
  key(0.28, [0.5, 0.13, 0.9], 0.3, 0.42),
  key(0.62, [0.12, 0.125, 0.92], 0.2, 0.1),
  key(0.9, [0.1, 0.5, 0.8], 0.02, 0),
  key(1.25, [0.32, 0.5, -0.12], 0.05, 0, true),
  key(1.6, [0.35, 0.47, -0.14], 0.42, 0.04, true),
  key(2.25, [0.37, 0.5, -0.15], 0.98, 0.1, true),
  key(2.55, [0.42, 0.56, -0.06], 0.7, 0.2, true),
  key(2.95, [0.62, 0.42, 0.92], 0.3, 0.3),
];
const ROUND_SECONDS = MOVEMENT[MOVEMENT.length - 1].time;
/** The spoon comes in full, just before the pour, so that the butter answers the button. */
const FIRST_MOMENT = 1.05;
const SCOOP_SECONDS = [0.3, 0.62] as const;
const YAW = 0.42;

/** What the rest of the kitchen has to know about the pour. */
export interface Pour {
  /** Flow of the butter that lands at this moment, from 0 to 1. */
  landing: number;
}

/** Steel spoon that scoops up butter and pours it over the steak. */
export class Spoon {
  /** The spoon and its stream, in world coordinates. */
  readonly group = new THREE.Group();

  private readonly body = new THREE.Group();
  private readonly liquid: THREE.Mesh<THREE.BufferGeometry>;
  private readonly stream: THREE.Mesh;
  private readonly streamUniforms = {
    uStart: { value: new THREE.Vector3() },
    uVelocity: { value: new THREE.Vector3() },
    uFallSeconds: { value: 0.1 },
    uFlow: { value: 0 },
    /** Change of the flow per second. The far end of the stream still has the earlier flow. */
    uFlowChange: { value: 0 },
    uTime: { value: 0 },
  };
  private presence = 0;
  private moment = FIRST_MOMENT;
  /** Butter in the bowl, as a share of a level bowl. */
  private volume = 1;
  private flow = 0;
  private seconds = 0;
  private readonly lip = new THREE.Vector3();

  constructor() {
    const steel = new THREE.MeshPhysicalMaterial({
      color: 0xb4afa7,
      metalness: 1,
      roughness: 0.2,
    });
    this.body.add(new THREE.Mesh(createBowl(), steel), new THREE.Mesh(createHandle(), steel));
    this.body.traverse((object) => {
      object.castShadow = true;
      object.receiveShadow = true;
    });
    this.body.rotation.order = 'YZX';
    this.liquid = new THREE.Mesh(
      createLiquid(),
      patchSurface(createButterMaterial(1), {
        declarations: 'varying vec2 vDisc;',
        color: LIQUID_COLOR,
        normal: '',
        vertex: { declarations: 'varying vec2 vDisc;', main: 'vDisc = uv;' },
      }),
    );
    this.liquid.frustumCulled = false;
    this.liquid.renderOrder = 2;
    this.body.add(this.liquid);
    this.stream = createStream(this.streamUniforms);
    this.group.add(this.body, this.stream);
    this.group.visible = false;
  }

  /**
   * Moves the spoon on by `dt` seconds.
   *
   * @param pouring - Whether the player bastes at the moment.
   * @param target - Point on the steak that the butter should hit.
   * @param panHeight - Height of the cooking surface.
   */
  update(dt: number, pouring: boolean, target: THREE.Vector3, panHeight: number): Pour {
    if (pouring && this.presence === 0) {
      this.moment = FIRST_MOMENT;
      this.volume = 0.86;
      this.flow = 0;
    }
    this.presence = clamp(this.presence + (pouring ? dt / 0.42 : -dt / 0.5), 0, 1);
    this.group.visible = this.presence > 0;
    if (!this.group.visible) return { landing: 0 };

    this.seconds += dt;
    // The movement waits until the spoon is above the steak.
    this.moment = (this.moment + dt * smoothstep(0.75, 1, this.presence)) % ROUND_SECONDS;
    this.pose(target, panHeight);
    this.pourButter(dt, pouring);
    const overSteak = this.moment > 1.1 && this.moment < 2.7;
    const flow = this.updateStream(dt, overSteak ? target.y : panHeight);
    return { landing: overSteak ? flow : 0 };
  }

  private pose(target: THREE.Vector3, panHeight: number): void {
    const { body } = this;
    const next = Math.max(
      1,
      MOVEMENT.findIndex(({ time }) => time > this.moment),
    );
    const from = MOVEMENT[next - 1];
    const to = MOVEMENT[next];
    const t = smoothstep(from.time, to.time, this.moment);
    const place = ({ position, overSteak }: Key): THREE.Vector3 =>
      overSteak
        ? position.clone().add(target)
        : new THREE.Vector3(position.x, position.y + panHeight, position.z);
    body.position.copy(place(from)).lerp(place(to), t);
    // Swing over the edge of the steak instead of through it.
    if (from.overSteak !== to.overSteak) body.position.y += 0.16 * Math.sin(Math.PI * t);

    const arrival = smoothstep(0, 1, this.presence);
    body.position.x += (1 - arrival) * 2.2;
    body.position.y += (1 - arrival) * 1.1;
    body.position.z -= (1 - arrival) * 1.0;
    const sway = 0.015 * Math.sin(this.seconds * 2.3);
    body.rotation.set(
      lerp(from.roll, to.roll, t) + sway,
      YAW + sway,
      lerp(from.pitch, to.pitch, t),
    );
    body.updateMatrixWorld();
  }

  /** Lets the butter above the lip run off and draws the level that is left. */
  private pourButter(dt: number, pouring: boolean): void {
    const [scoopStart, scoopEnd] = SCOOP_SECONDS;
    if (pouring && this.moment > scoopStart && this.moment < scoopEnd) {
      this.volume = Math.min(0.9, this.volume + dt * 3.4);
    }

    // In a space where the bowl is half a unit sphere, the liquid is a cap below a plane.
    const inverse = this.body.quaternion.clone().invert();
    const up = UP.clone().applyQuaternion(inverse);
    const scaledUp = up.clone().multiply(BOWL);
    const steepness = scaledUp.length();
    let lipHeight = Infinity;
    for (let i = 0; i < 96; i++) {
      const angle = (i / 96) * Math.PI * 2;
      const x = Math.cos(angle);
      const z = Math.sin(angle);
      const height = x * scaledUp.x + z * scaledUp.z;
      if (height >= lipHeight) continue;
      lipHeight = height;
      this.lip.set(x * BOWL.x, 0, taper(x * BOWL.x, z * BOWL.z));
    }
    const capacity = capVolume(clamp(lipHeight / steepness, -1, 0));
    // On its way in and out, the spoon carries the butter without spilling it on the counter.
    const spillRate = this.presence === 1 ? SPILL_RATE : 0;
    const surplus = Math.max(0, this.volume - capacity);
    const spilled = surplus * (1 - Math.exp(-dt * spillRate));
    this.volume -= spilled;
    const flow = dt > 0 ? clamp(spilled / dt / FULL_FLOW, 0, 1) : this.flow;
    this.streamUniforms.uFlowChange.value = dt > 0 ? (flow - this.flow) / dt : 0;
    this.flow = lerp(this.flow, flow, 1 - Math.exp(-dt * 22));

    const level = Math.min(levelOfVolume(this.volume), lipHeight / steepness + 0.05);
    this.shapeLiquid(scaledUp.divideScalar(steepness), level);
  }

  /** Lays the surface of the butter where a level plane meets the bowl. */
  private shapeLiquid(up: THREE.Vector3, level: number): void {
    const radius = Math.sqrt(Math.max(0, 1 - level * level));
    this.liquid.visible = this.volume > 0.004;
    const across = new THREE.Vector3(0, 0, 1).cross(up).normalize();
    const along = up.clone().cross(across);
    const position = this.liquid.geometry.getAttribute('position');
    const disc = this.liquid.geometry.getAttribute('uv');
    const point = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      point
        .copy(up)
        .multiplyScalar(level)
        .addScaledVector(across, disc.getX(i) * radius)
        .addScaledVector(along, disc.getY(i) * radius);
      const x = point.x * BOWL.x;
      position.setXYZ(i, x, point.y * BOWL.y, taper(x, point.z * BOWL.z));
    }
    position.needsUpdate = true;
    const normal = UP.clone().applyQuaternion(this.body.quaternion.clone().invert());
    const normals = this.liquid.geometry.getAttribute('normal');
    for (let i = 0; i < normals.count; i++) normals.setXYZ(i, normal.x, normal.y, normal.z);
    normals.needsUpdate = true;
  }

  /** Returns the flow that reaches the steak. */
  private updateStream(dt: number, landingHeight: number): number {
    const { uStart, uVelocity, uFallSeconds, uFlow, uFlowChange, uTime } = this.streamUniforms;
    uStart.value.copy(this.lip).applyMatrix4(this.body.matrixWorld);
    uVelocity.value
      .set(-1, 0, 0)
      .applyQuaternion(this.body.quaternion)
      .setY(0)
      .normalize()
      .multiplyScalar(0.8 + 0.7 * this.flow);
    const height = Math.max(0.02, uStart.value.y - landingHeight);
    const fallSeconds = Math.sqrt((2 * height) / GRAVITY);
    uFallSeconds.value = fallSeconds;
    uFlow.value = this.flow;
    uTime.value += dt;
    this.stream.visible = this.flow > 0.003;
    return clamp(this.flow - uFlowChange.value * fallSeconds, 0, 1);
  }
}

/**
 * Volume of the part of a unit sphere below a plane at the signed distance `level` from its center,
 * as a share of half the sphere.
 */
function capVolume(level: number): number {
  const depth = 1 + level;
  return (depth * depth * (3 - depth)) / 2;
}

/** Inverse of {@link capVolume}. */
function levelOfVolume(volume: number): number {
  let low = -1;
  let high = 0;
  for (let i = 0; i < 22; i++) {
    const middle = (low + high) / 2;
    if (capVolume(middle) < volume) low = middle;
    else high = middle;
  }
  return low;
}

/** Builds a surface from a grid of points. Neighboring columns close into a ring. */
function createRingGeometry(rings: readonly THREE.Vector3[][]): THREE.BufferGeometry {
  const columns = rings[0].length;
  const indices: number[] = [];
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < columns; j++) {
      const a = i * columns + j;
      const b = i * columns + ((j + 1) % columns);
      indices.push(a, b, a + columns, b, b + columns, a + columns);
    }
  }
  const geometry = new THREE.BufferGeometry().setFromPoints(rings.flat());
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Bowl of the spoon: the inside, a rounded rim, and the outside. */
function createBowl(): THREE.BufferGeometry {
  const columns = 96;
  const ring = (depth: number, outward: number, lift = 0): THREE.Vector3[] =>
    Array.from({ length: columns }, (_, j) => {
      const angle = (j / columns) * Math.PI * 2;
      const wide = Math.sin(depth);
      const x = (BOWL.x + outward) * wide * Math.cos(angle);
      const z = (BOWL.z + outward) * wide * Math.sin(angle);
      return new THREE.Vector3(x, lift - (BOWL.y + outward) * Math.cos(depth), taper(x, z));
    });
  const steps = 26;
  const rings: THREE.Vector3[][] = [];
  for (let i = 0; i <= steps; i++) rings.push(ring(Math.max(0.002, i / steps) * (Math.PI / 2), 0));
  for (let i = 1; i < 6; i++) {
    const turn = (i / 6) * Math.PI;
    rings.push(
      ring(
        Math.PI / 2,
        ((1 - Math.cos(turn)) / 2) * STEEL_THICKNESS,
        Math.sin(turn) * STEEL_THICKNESS * 0.5,
      ),
    );
  }
  for (let i = steps; i >= 0; i--) {
    rings.push(ring(Math.max(0.002, i / steps) * (Math.PI / 2), STEEL_THICKNESS));
  }
  return createRingGeometry(rings);
}

/** Flat bar that is narrow at the neck and widens toward the end. */
function createHandle(): THREE.BufferGeometry {
  const rings = 72;
  const columns = 20;
  const power = (value: number, exponent: number): number =>
    Math.sign(value) * Math.abs(value) ** exponent;
  return createRingGeometry(
    Array.from({ length: rings + 1 }, (_, i) => {
      const u = i / rings;
      const end = Math.sqrt(Math.max(0, 1 - Math.max(0, (u - 0.965) / 0.035) ** 2));
      const x = BOWL.x * 0.93 + u * HANDLE_LENGTH;
      const height = 0.006 + 0.17 * Math.sin((Math.min(1, u * 2.2) * Math.PI) / 2) + 0.02 * u;
      const halfWidth =
        (0.04 + 0.055 * u ** 1.4 + 0.05 * Math.max(0, 1 - u * 10) ** 2) * Math.max(0.02, end);
      const halfHeight = (0.017 + 0.012 * Math.max(0, 1 - u * 6)) * Math.max(0.05, end);
      return Array.from({ length: columns }, (__, j) => {
        const angle = (j / columns) * Math.PI * 2;
        return new THREE.Vector3(
          x,
          height + halfHeight * power(Math.sin(angle), 0.75),
          -halfWidth * power(Math.cos(angle), 0.6),
        );
      });
    }),
  );
}

/** Disc whose points the spoon moves on every frame. `uv` holds their place on a unit disc. */
function createLiquid(): THREE.BufferGeometry {
  const geometry = new THREE.CircleGeometry(1, 64);
  const position = geometry.getAttribute('position');
  const disc = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) disc.set([position.getX(i), position.getY(i)], i * 2);
  geometry.setAttribute('uv', new THREE.BufferAttribute(disc, 2));
  return geometry;
}

/** Melted butter. It is cloudy, so light from every side makes it glow a little. */
function createButterMaterial(opacity: number): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0.4, 0.18, 0.016),
    emissive: new THREE.Color(0.2, 0.083, 0.006),
    specularIntensity: 0,
    transparent: true,
    opacity,
    clearcoat: 0.75,
    clearcoatRoughness: 0.06,
    side: THREE.DoubleSide,
  });
}

/** Butter in the bowl: pale gold where it is shallow, amber where it is deep. */
const LIQUID_COLOR = /* glsl */ `
float shallow = dot(vDisc, vDisc);
vec2 swirl = vDisc * 2.4 + 0.5 * vec2(n2(vDisc * 3.0), n2(vDisc * 3.0 + 7.0));
float milk = smoothstep(0.45, 0.8, f2(swirl)) * 0.5;
float bubbles = smoothstep(0.16, 0.10, abs(cellular(vDisc * vec2(15.0, 11.0)).x - 0.24)) *
  smoothstep(0.62, 0.98, shallow + 0.35 * (n2(vDisc * 4.0) - 0.5));
vec3 deepColor = vec3(0.24, 0.088, 0.006), shallowColor = vec3(0.42, 0.215, 0.030);
diffuseColor.rgb = mix(deepColor, shallowColor, clamp(shallow * shallow + milk, 0.0, 1.0));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.42, 0.14), bubbles * 0.7);
diffuseColor.a = mix(0.94, 0.55, shallow * shallow * shallow);
totalEmissiveRadiance = diffuseColor.rgb * 0.16;
`;

/** Moves a unit tube onto the path of the falling butter. */
const STREAM_VERTEX = /* glsl */ `
#include <beginnormal_vertex>
float fallen = uv.y * uFallSeconds;
vec3 drop = vec3(0.0, -${(GRAVITY / 2).toFixed(2)} * fallen * fallen, 0.0);
vec3 center = uStart + uVelocity * fallen + drop;
vec3 along = normalize(uVelocity * 0.6 - vec3(0.0, ${GRAVITY.toFixed(1)} * fallen + 0.5, 0.0));
vec3 across = normalize(cross(uVelocity, vec3(0.0, 1.0, 0.0)));
vec3 outward = cross(across, along);
float flow = max(0.0, uFlow - uFlowChange * fallen);
// The butter leaves the lip as a sheet, gathers, and thins out as it speeds up.
float speed = length(uVelocity) + ${GRAVITY.toFixed(1)} * fallen;
float thickness = 0.060 * sqrt(flow / (0.55 + 0.16 * speed));
float sheet = exp(-uv.y * 7.0);
float ripple = 1.0 + 0.16 * uv.y * sin(uv.y * 21.0 - uTime * 47.0) +
  0.08 * sin(uv.y * 9.0 - uTime * 31.0);
float splash = smoothstep(0.93, 1.0, uv.y);
float wide = thickness * ripple * (1.0 + 0.9 * sheet) + 0.016 * splash * sqrt(flow);
float deep = thickness * ripple * (1.0 - 0.35 * sheet) + 0.016 * splash * sqrt(flow);
center += across * 0.012 * uv.y * sin(uv.y * 5.0 - uTime * 11.0);
vec2 turn = vec2(cos(uv.x * 6.2831853), sin(uv.x * 6.2831853));
objectNormal = normalize(across * turn.x / max(wide, 1e-4) + outward * turn.y / max(deep, 1e-4));
`;

function createStream(uniforms: Record<string, THREE.IUniform>): THREE.Mesh {
  const material = createButterMaterial(0.8);
  material.customProgramCacheKey = () => 'butter-stream';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = replaceChunks(shader.vertexShader, {
      common: /* glsl */ `#include <common>
        uniform vec3 uStart, uVelocity;
        uniform float uFallSeconds, uFlow, uFlowChange, uTime;`,
      beginnormal_vertex: STREAM_VERTEX,
      begin_vertex: 'vec3 transformed = center + across * turn.x * wide + outward * turn.y * deep;',
    });
  };
  const stream = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 16, 48), material);
  stream.frustumCulled = false;
  stream.renderOrder = 3;
  return stream;
}
