import type * as THREE from 'three';
import { SizzlePlayer } from '../audio/sizzle-player.ts';
import type { KitchenAssets } from '../rendering/kitchen-set.ts';
import { SCENE_UNITS_PER_METER } from '../rendering/layout.ts';
import { createButterPiece, createKnife } from '../rendering/props.ts';
import { createSpatter } from '../rendering/spatter.ts';
import { Spoon } from '../rendering/spoon.ts';
import { createStage, type Stage } from '../rendering/stage.ts';
import { SteakModel } from '../rendering/steak-model.ts';
import { createSteam } from '../rendering/steam.ts';
import { Kitchen } from '../simulation/kitchen.ts';
import { clamp } from '../simulation/math.ts';
import { describeCut } from './result.ts';
import { createGameState, createSteakState, type GameState, type Phase } from './state.ts';

const PREHEATED_PAN_CELSIUS = 215;
/** Upward pointer speed in pixels per millisecond that counts as a fling. */
const FLING_SPEED = 0.55;

/**
 * One kitchen with its scene, its state, and everything the player can do. The interface calls the
 * actions; `GameClock` moves the animations and the simulation forward.
 */
export class Game {
  readonly state: GameState = createGameState();
  readonly audio = new SizzlePlayer();
  readonly stage: Stage;
  readonly kitchen: Kitchen;
  readonly steakModel: SteakModel;
  readonly steam = createSteam();
  readonly spatter = createSpatter();
  readonly butterPiece = createButterPiece();
  readonly spoon = new Spoon();
  readonly knife: THREE.Group = createKnife();
  /** Called after an action changes what the buttons should show. */
  onChange: () => void = () => undefined;

  private readonly reducedMotionQuery = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(canvas: HTMLCanvasElement, assets: KitchenAssets) {
    this.stage = createStage(canvas, assets);
    this.kitchen = new Kitchen(this.steakOptions());
    this.steakModel = new SteakModel(this.kitchen.steak, this.kitchen.surfaces, assets.textures);
    this.stage.scene.add(this.steakModel);
    this.stage.pan.group.add(this.spatter.points, this.butterPiece);
    this.stage.scene.add(this.steam.mesh, this.spoon.group, this.knife);

    const { steak } = this.kitchen;
    const { uShape, uSize } = this.stage.fatFilm.uniforms;
    uShape.value = this.steakModel.shapeTexture;
    uSize.value.set(steak.lengthMeters, steak.widthMeters).multiplyScalar(SCENE_UNITS_PER_METER);
  }

  /** Whether the player asked the system for less motion. */
  get reducedMotion(): boolean {
    return this.reducedMotionQuery.matches;
  }

  setPhase(phase: Phase): void {
    this.state.phase = phase;
    this.onChange();
  }

  /** Puts a new steak on the board, with the chosen thickness and temperature. */
  startSteak(): void {
    this.kitchen.startSteak(this.steakOptions());
    this.kitchen.pan.reset(PREHEATED_PAN_CELSIUS);
    this.steakModel.load(this.kitchen.steak, this.kitchen.surfaces);
    Object.assign(this.state, createSteakState());
    this.butterPiece.visible = false;
    this.stage.fatFilm.uniforms.uResidue.value = 0;
    this.onChange();
  }

  setThickness(meters: number): void {
    this.state.thicknessMeters = meters;
    this.steakModel.setThickness(meters);
  }

  setStartCelsius(celsius: number): void {
    this.state.startCelsius = celsius;
    this.startSteak();
  }

  setHeat(level: number): void {
    this.state.heatLevel = clamp(level, 0, 1);
    this.kitchen.heatLevel = this.state.heatLevel;
    this.onChange();
  }

  putInPan(): void {
    if (this.state.phase !== 'preparing' || this.state.flight) return;
    this.state.flight = { progress: 0, toPan: true };
    this.setPhase('cooking');
  }

  takeOffPan(): void {
    if (this.state.phase !== 'cooking' || this.state.flight || this.state.flip) return;
    this.release();
    this.state.insideView = false;
    this.kitchen.setLifted(true);
    this.state.flight = { progress: 0, toPan: false };
    this.setPhase('resting');
  }

  /** Whether the steak lies in the pan or is held above it, and nothing else moves it. */
  get steakIsFree(): boolean {
    const { flight, flip } = this.state;
    return !flight && !flip;
  }

  /** Flips the steak. A faster fling makes the flip shorter. */
  flip(flingSpeed = 4): void {
    if (this.state.phase !== 'cooking' || !this.steakIsFree) return;
    if (this.kitchen.location !== 'pan') return;
    if (!this.kitchen.lifted) this.kitchen.setLifted(true);
    this.state.flip = {
      progress: 0,
      startTilt: this.state.tilt,
      durationSeconds: this.reducedMotion ? 0.25 : clamp(0.78 - flingSpeed * 0.03, 0.46, 0.72),
    };
  }

  /** Tilts the steak up from the pan. `tilt` is in radians. */
  liftTo(tilt: number): void {
    if (!this.kitchen.lifted) this.kitchen.setLifted(true);
    this.state.targetTilt = clamp(tilt, 0, 1.45);
  }

  /** Starts the cut at `x` scene units from the center of the steak. */
  slice(x: number): void {
    if (this.state.phase !== 'resting' || this.state.flight || this.state.cutProgress) return;
    this.state.cutX = clamp(x, -0.62, 0.62);
    this.state.cutProgress = 1e-4;
    this.onChange();
  }

  /** Moves the cut of an already sliced steak. */
  moveCut(distance: number): void {
    this.state.cutX = clamp(this.state.cutX + distance, -0.66, 0.66);
  }

  updateResult(): void {
    this.state.result = describeCut(this.kitchen.steak, this.state.cutX / SCENE_UNITS_PER_METER);
  }

  addButter(): void {
    if (this.kitchen.location !== 'pan') return;
    this.kitchen.addButter();
    this.state.butterDrop = 1;
    this.butterPiece.visible = true;
    this.onChange();
  }

  setPouring(pouring: boolean): void {
    this.state.pouring = pouring;
    if (pouring) this.state.hasPoured = true;
  }

  /**
   * Lets go of whatever the player holds. A lifted steak flips if it was tilted far enough or
   * flung upward, and otherwise falls back.
   *
   * @param upwardSpeed - Pointer speed at the end of the drag, in pixels per millisecond.
   */
  release(upwardSpeed = 0): void {
    const { state } = this;
    const { grab } = state;
    if (!grab) return;
    state.grab = null;
    this.stage.renderer.domElement.className = '';
    if (grab === 'steak' && this.kitchen.lifted && this.steakIsFree) {
      if (state.tilt > 0.62 || (upwardSpeed > FLING_SPEED && state.tilt > 0.08)) {
        this.flip(upwardSpeed * 6);
      } else {
        state.targetTilt = 0;
      }
    }
    if (grab === 'section' && state.phase === 'cut') this.updateResult();
  }

  private steakOptions() {
    return {
      thicknessMeters: this.state.thicknessMeters,
      initialCelsius: this.state.startCelsius,
      heatLevel: this.state.heatLevel,
    };
  }
}
