import * as THREE from 'three';

/** One meter is ten scene units. Every size in `rendering/` without a unit is in scene units. */
export const SCENE_UNITS_PER_METER = 10;
/** Height of the cooking surface above the counter, in scene units. */
export const PAN_HEIGHT = 0.52;
/** Position and thickness of the cutting board, in scene units. */
export const BOARD_POSITION = new THREE.Vector3(-4.1, 0, 0.15);
export const BOARD_HEIGHT = 0.24;
