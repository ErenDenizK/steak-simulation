import * as THREE from 'three';
import type { Game } from '../game/game.ts';
import type { GrabTarget } from '../game/state.ts';
import { clamp } from '../simulation/math.ts';

/** Distances in pixels before a drag counts. */
const LIFT_PIXELS = 8;
const PLACE_PIXELS = 70;
const SWIPE_PIXELS = 60;
const KNOB_PIXELS = 3;

interface Drag {
  target: GrabTarget;
  pointerId: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  timeMs: number;
  /** Angle of the pointer around the heat knob, in radians. */
  knobAngle: number;
  /** Smoothed upward speed in pixels per millisecond. */
  upwardSpeed: number;
  /** Where a knife swipe last touched the steak, and whether it has left it again. */
  touchedX: number | null;
  passedSteak: boolean;
}

/** Turns drags on the canvas into game actions. */
export class PointerInput {
  private readonly game: Game;
  private readonly canvas: HTMLCanvasElement;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private drag: Drag | null = null;

  constructor(game: Game) {
    this.game = game;
    this.canvas = game.stage.renderer.domElement;
    this.canvas.addEventListener('pointerdown', (event) => {
      this.start(event);
    });
    this.canvas.addEventListener('pointermove', (event) => {
      this.move(event);
    });
    this.canvas.addEventListener('pointerup', () => {
      game.release(this.drag?.upwardSpeed);
    });
    this.canvas.addEventListener('pointercancel', () => {
      this.cancel();
    });
    this.canvas.addEventListener(
      'wheel',
      (event) => {
        if (game.state.phase !== 'cooking' || !this.hit(event, game.stage.knob.hitArea)) return;
        game.setHeat(game.state.heatLevel - event.deltaY * 0.0006);
        event.preventDefault();
      },
      { passive: false },
    );
  }

  private start(event: PointerEvent): void {
    const { game } = this;
    void game.audio.start();
    if (game.state.grab) return;
    const target = this.findTarget(event);
    this.canvas.setPointerCapture(event.pointerId);
    this.canvas.className = 'grabbing';
    game.state.grab = target;
    this.drag = {
      target,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      timeMs: event.timeStamp,
      knobAngle: target === 'knob' ? this.knobAngle(event) : 0,
      upwardSpeed: 0,
      touchedX: null,
      passedSteak: false,
    };
  }

  private move(event: PointerEvent): void {
    const { state } = this.game;
    const { drag } = this;
    if (!state.grab || !drag) {
      if (event.pointerType === 'mouse') {
        this.canvas.className = this.findTarget(event) === 'camera' ? '' : 'grabbable';
      }
      return;
    }
    if (event.pointerId !== drag.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    const elapsedMs = Math.max(1, event.timeStamp - drag.timeMs);
    drag.x = event.clientX;
    drag.y = event.clientY;
    drag.timeMs = event.timeStamp;

    switch (drag.target) {
      case 'knob':
        this.turnKnob(event, drag);
        break;
      case 'steak':
        this.liftSteak(event, drag, -dy / elapsedMs);
        break;
      case 'placing':
        if (event.clientX - drag.startX > PLACE_PIXELS) this.game.putInPan();
        break;
      case 'knife':
        this.swipe(event, drag);
        break;
      case 'section':
        if (state.phase === 'cut') this.game.moveCut((dx / innerWidth) * 1.9);
        break;
      case 'camera':
        state.cameraYaw = clamp(state.cameraYaw - dx * 0.004, -0.75, 0.75);
        state.cameraPitch = clamp(state.cameraPitch + dy * 0.003, -0.28, 0.42);
        break;
    }
  }

  private cancel(): void {
    const { state } = this.game;
    if (state.grab === 'steak') {
      state.targetTilt = 0;
      state.grab = null;
    } else {
      this.game.release();
    }
  }

  private turnKnob(event: PointerEvent, drag: Drag): void {
    const angle = this.knobAngle(event);
    let turn = angle - drag.knobAngle;
    if (turn > Math.PI) turn -= 2 * Math.PI;
    if (turn < -Math.PI) turn += 2 * Math.PI;
    drag.knobAngle = angle;
    if (this.dragDistance(event, drag) <= KNOB_PIXELS) return;
    // Near the center of the knob the angle jumps. Ignore such steps.
    const step = Math.abs(turn) < 1.2 ? turn / 4.4 : 0;
    this.game.setHeat(this.game.state.heatLevel + step);
  }

  private liftSteak(event: PointerEvent, drag: Drag, upwardSpeed: number): void {
    const { game } = this;
    if (!game.steakIsFree) return;
    const raised = drag.startY - event.clientY;
    drag.upwardSpeed = 0.7 * drag.upwardSpeed + 0.3 * upwardSpeed;
    if (raised > LIFT_PIXELS || game.kitchen.lifted) {
      game.liftTo((raised - LIFT_PIXELS) / (innerHeight * 0.22));
    }
  }

  /** Cuts where the swipe crossed the steak, once it has left the steak or is long enough. */
  private swipe(event: PointerEvent, drag: Drag): void {
    const distance = this.dragDistance(event, drag);
    if (distance <= SWIPE_PIXELS) return;
    const { steakModel } = this.game;
    const touched = this.hit(event, steakModel.hitBox);
    if (touched) drag.touchedX = touched.point.x;
    else if (drag.touchedX !== null) drag.passedSteak = true;
    if (drag.touchedX === null) return;
    if (drag.passedSteak || distance > innerHeight * 0.24) {
      this.game.slice((drag.touchedX - steakModel.position.x) / steakModel.scale.x);
    }
  }

  private findTarget(event: PointerEvent): GrabTarget {
    const { state, stage, steakModel } = this.game;
    const { phase } = state;
    if (phase === 'cooking' && this.hit(event, stage.knob.hitArea)) return 'knob';
    if (phase === 'cut') return 'section';
    const onSteak = this.hit(event, steakModel.hitBox) !== undefined;
    if (phase === 'resting') return onSteak || this.hit(event, stage.board) ? 'knife' : 'camera';
    if (!onSteak) return 'camera';
    return phase === 'cooking' ? 'steak' : 'placing';
  }

  private hit(event: MouseEvent, object: THREE.Object3D): THREE.Intersection | undefined {
    this.pointer.copy(this.toScreen(event));
    this.raycaster.setFromCamera(this.pointer, this.game.stage.camera);
    return this.raycaster.intersectObject(object).at(0);
  }

  private knobAngle(event: MouseEvent): number {
    const { camera, knob } = this.game.stage;
    const center = knob.group.position.clone().project(camera);
    const { x, y } = this.toScreen(event);
    return Math.atan2((x - center.x) * camera.aspect, y - center.y);
  }

  /** Converts the pointer to screen coordinates from -1 to 1, with y pointing up. */
  private toScreen(event: MouseEvent): THREE.Vector2 {
    return new THREE.Vector2(
      (event.clientX / innerWidth) * 2 - 1,
      1 - (event.clientY / innerHeight) * 2,
    );
  }

  private dragDistance(event: MouseEvent, drag: Drag): number {
    return Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY);
  }
}
