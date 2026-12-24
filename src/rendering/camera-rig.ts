import * as THREE from 'three';
import { clamp } from '../simulation/math.ts';
import { BOARD_POSITION } from './layout.ts';
import type { Stage } from './stage.ts';

interface Shot {
  target: THREE.Vector3;
  elevationDegrees: number;
  distance: number;
  /** Half of the width that stays visible on a narrow screen, in scene units. */
  halfWidth: number;
}

const SHOTS = {
  preparing: {
    target: new THREE.Vector3(BOARD_POSITION.x, 0.36, 0.06),
    elevationDegrees: 46,
    distance: 5.7,
    halfWidth: 1.62,
  },
  cooking: {
    target: new THREE.Vector3(0.1, 0.48, 0.12),
    elevationDegrees: 50,
    distance: 7.4,
    halfWidth: 1.72,
  },
  inside: {
    target: new THREE.Vector3(0, 0.74, 0),
    elevationDegrees: 14,
    distance: 3.35,
    halfWidth: 1.12,
  },
  resting: {
    target: new THREE.Vector3(BOARD_POSITION.x, 0.3, 0.06),
    elevationDegrees: 50,
    distance: 5.9,
    halfWidth: 1.62,
  },
  cut: {
    target: new THREE.Vector3(BOARD_POSITION.x, 0.3, 0.3),
    elevationDegrees: 25,
    distance: 3.75,
    halfWidth: 1.16,
  },
} satisfies Record<string, Shot>;

/** Names of the fixed camera shots. */
export type ShotName = keyof typeof SHOTS;

/** Moves the camera between fixed shots. The lights and the heat knob follow it. */
export class CameraRig {
  private readonly stage: Stage;
  private readonly position = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private readonly goal = new THREE.Vector3();
  private jump = true;

  constructor(stage: Stage) {
    this.stage = stage;
  }

  /** Skips the camera move on the next update. */
  jumpToShot(): void {
    this.jump = true;
  }

  /** Moves toward a shot, turned by `yaw` and `pitch` radians. */
  update(dt: number, name: ShotName, yaw: number, pitch: number, reducedMotion: boolean): void {
    const { camera, sun, fillLight, knob } = this.stage;
    const shot = SHOTS[name];
    const elevation = clamp((shot.elevationDegrees * Math.PI) / 180 + pitch, 0.12, 1.35);
    const fittingDistance =
      shot.halfWidth / (Math.tan((camera.fov * Math.PI) / 360) * camera.aspect);
    const distance = Math.max(shot.distance, fittingDistance);
    this.goal
      .set(
        Math.sin(yaw) * Math.cos(elevation),
        Math.sin(elevation),
        Math.cos(yaw) * Math.cos(elevation),
      )
      .multiplyScalar(distance)
      .add(shot.target);

    const blend = this.jump || reducedMotion ? 1 : 1 - Math.exp(-dt * 4.2);
    this.jump = false;
    this.position.lerp(this.goal, blend);
    this.target.lerp(shot.target, blend);
    camera.position.copy(this.position);
    camera.lookAt(this.target);
    camera.updateMatrixWorld();

    // The shadow map covers a small area, so the lights travel with the view.
    const focusX = this.target.x;
    sun.target.position.set(focusX, 0.3, 0);
    sun.position.set(focusX - 5.2, 7.4, -4.6);
    fillLight.target.position.set(focusX, 0.3, 0);
    fillLight.position.set(focusX + 2.5, 4.2, 7.5);
    if (camera.aspect < 1) knob.group.position.set(1.0, 0, 2.02);
    else knob.group.position.set(2.25, 0, 1.0);
  }
}
