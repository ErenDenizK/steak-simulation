import * as THREE from 'three';

/**
 * Direction to the sun and the panes that shape its light. `tools/kitchen/build.py` bakes the light
 * that bounces off the kitchen with the same numbers, so change them together.
 */
const SUN_DIRECTION = new THREE.Vector3(-6, 4.9, -2.2).normalize();
const SUN_TARGET = new THREE.Vector3(0, 0.55, 0);
const PANE = 1.95;
const BAR = 0.1;
const COLUMNS = 3;
const ROWS = 4;
const WINDOW_MIDDLE = new THREE.Vector2(-0.2, -1.325);
const WINDOW_DISTANCE = 7.5;
/** Half of the angle that the sun covers, in radians, made wider to look soft. */
const SUN_RADIUS = 0.008;

const SIDE = new THREE.Vector3(0, 1, 0).cross(SUN_DIRECTION).normalize();
const UP = SUN_DIRECTION.clone().cross(SIDE);

const glsl = (value: number): string => value.toFixed(5);
const vector = ({ x, y, z }: THREE.Vector3): string => `vec3(${glsl(x)}, ${glsl(y)}, ${glsl(z)})`;

/** GLSL for the share of the sun that comes through the window at a point in the world. */
export const WINDOW_LIGHT = /* glsl */ `
float paneLight(float position, float count, float blur) {
  const float pitch = ${glsl(PANE + BAR)};
  float fromEdge = position + 0.5 * count * pitch;
  float toBar = abs(fromEdge - pitch * floor(fromEdge / pitch + 0.5));
  float inside = step(0.0, fromEdge) * step(fromEdge, count * pitch);
  return inside * smoothstep(${glsl(BAR / 2)} - blur, ${glsl(BAR / 2)} + blur, toBar);
}

float windowLight(vec3 world) {
  vec3 p = world - ${vector(SUN_TARGET)};
  float blur = ${glsl(SUN_RADIUS)} * (${glsl(WINDOW_DISTANCE)} - dot(p, ${vector(SUN_DIRECTION)}));
  return paneLight(dot(p, ${vector(SIDE)}) - ${glsl(WINDOW_MIDDLE.x)}, ${glsl(COLUMNS)}, blur) *
    paneLight(dot(p, ${vector(UP)}) - ${glsl(WINDOW_MIDDLE.y)}, ${glsl(ROWS)}, blur);
}
`;

/** The sun. It never moves; its shadow map covers the pan and the cutting board. */
export function createSun(): THREE.DirectionalLight {
  const sun = new THREE.DirectionalLight(new THREE.Color(1, 0.83, 0.62), 17);
  sun.target.position.copy(SUN_TARGET);
  sun.position.copy(SUN_DIRECTION).multiplyScalar(9).add(SUN_TARGET);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, {
    left: -3.4,
    right: 3,
    bottom: -3.7,
    top: 2.9,
    near: 2,
    far: 16,
  });
  sun.shadow.radius = 3;
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.008;
  return sun;
}
