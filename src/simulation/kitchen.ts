import { SOURCED, TUNED } from './constants.ts';
import { Pan } from './pan.ts';
import { Steak, type SteakOptions } from './steak.ts';
import { arrheniusRate, SurfaceMap } from './surface-map.ts';

const FIRST_BUTTER_KG = 0.035;
const EXTRA_BUTTER_KG = 0.02;
const BUTTER_CELSIUS = 12;
/** Share of water in butter. */
export const BUTTER_WATER_FRACTION = 0.16;
/** Heat that melts butter, J/kg. */
const BUTTER_MELTING_HEAT = 80000;
/** Radius in which butter and juice exchange heat with the pan, in meters. */
const PAN_FLOOR_RADIUS_METERS = 0.1;
const PAN_MEAN_RADIUS_METERS = 0.09;
/** Coefficient from the resting steak to the board, W/m²K. */
const BOARD_COEFFICIENT = 14;
/** A face in the air changes slowly, so its browning is updated at this interval. */
const IDLE_FACE_SECONDS = 0.9;
const MAX_STEP_SECONDS = 0.25;
const MAX_STEPS_PER_ADVANCE = 40;

/** Settings for a new kitchen and its first steak. */
export interface KitchenOptions extends SteakOptions {
  /** Burner setting from 0 to 1. */
  heatLevel?: number;
}

/** All the butter in the pan, treated as one well-mixed amount. */
export interface Butter {
  massKg: number;
  celsius: number;
  waterKg: number;
  /** Accumulated browning without a unit. The game calls it burning above 1.1. */
  browning: number;
  /** From 0 (solid) to 1 (liquid). */
  meltedFraction: number;
}

/** Pan, steak, butter, and juice together. The game advances this model and draws its state. */
export class Kitchen {
  readonly pan = new Pan();
  /** Burner setting from 0 to 1. */
  heatLevel: number;

  steak!: Steak;
  /** Browning of the two faces: the one that first lay on the board, then the other. */
  surfaces!: readonly [SurfaceMap, SurfaceMap];
  location: 'board' | 'pan' | 'resting' = 'board';
  /** True while the steak is held above the pan. */
  lifted = false;
  butter: Butter | null = null;
  secondsInPan = 0;
  secondsResting = 0;
  flipCount = 0;
  /** Steam from the steak, juice, and butter during the last step, in kg/s. */
  steamRate = 0;
  /** Butter stream from the spoon: strength from 0 to 1, and where it lands, in meters. */
  basting = { strength: 0, x: 0, y: 0 };

  private juiceKg = 0;
  private pendingSeconds = 0;
  private lowerFaceIdleSeconds = 0;
  private upperFaceIdleSeconds = 0;

  constructor(options: KitchenOptions = {}) {
    this.heatLevel = options.heatLevel ?? 0.55;
    this.startSteak(options);
  }

  /** Puts a new raw steak on the board and clears the butter. The pan keeps its temperature. */
  startSteak(options: SteakOptions = {}): void {
    this.steak = new Steak(options);
    this.surfaces = [new SurfaceMap(this.steak, 0), new SurfaceMap(this.steak, 1)];
    this.location = 'board';
    this.lifted = false;
    this.butter = null;
    this.secondsInPan = 0;
    this.secondsResting = 0;
    this.flipCount = 0;
    this.steamRate = 0;
    this.basting = { strength: 0, x: 0, y: 0 };
    this.juiceKg = 0;
    this.pendingSeconds = 0;
  }

  /** Index into {@link surfaces} of the face that points down. */
  get lowerFace(): 0 | 1 {
    return this.steak.flipped ? 1 : 0;
  }

  /** Lays the steak in the pan. */
  putInPan(): void {
    this.location = 'pan';
    this.steak.placeOn(this.pan);
  }

  /** Turns the steak over. */
  flip(): void {
    this.steak.flipped = !this.steak.flipped;
    this.flipCount++;
    if (this.location === 'pan') this.steak.placeOn(this.pan);
  }

  /** Holds the steak above the pan, or lays it back down. */
  setLifted(lifted: boolean): void {
    this.lifted = lifted;
    if (this.location !== 'pan') return;
    if (lifted) this.steak.liftFrom(this.pan);
    else this.steak.placeOn(this.pan);
  }

  /** Moves the steak from the pan to the board to rest. */
  moveToRest(): void {
    this.steak.liftFrom(this.pan);
    this.location = 'resting';
    this.basting.strength = 0;
    this.lifted = false;
  }

  /** Adds a cold piece of butter to the pan. */
  addButter(): void {
    const { butter } = this;
    if (!butter) {
      this.butter = {
        massKg: FIRST_BUTTER_KG,
        celsius: BUTTER_CELSIUS,
        waterKg: FIRST_BUTTER_KG * BUTTER_WATER_FRACTION,
        browning: 0,
        meltedFraction: 0,
      };
      return;
    }
    const oldCapacity = butter.massKg * TUNED.fatSpecificHeat;
    const newCapacity = EXTRA_BUTTER_KG * TUNED.fatSpecificHeat;
    butter.celsius =
      (butter.celsius * oldCapacity + BUTTER_CELSIUS * newCapacity) / (oldCapacity + newCapacity);
    butter.massKg += EXTRA_BUTTER_KG;
    butter.waterKg += EXTRA_BUTTER_KG * BUTTER_WATER_FRACTION;
    butter.meltedFraction *= 0.5;
    butter.browning *= 0.65;
  }

  /** Advances by any duration in stable steps, and carries the remainder over. */
  advance(seconds: number): void {
    this.pendingSeconds += seconds;
    const dt = Math.min(this.steak.maxStepSeconds, MAX_STEP_SECONDS);
    let steps = 0;
    while (this.pendingSeconds >= dt && steps < MAX_STEPS_PER_ADVANCE) {
      this.step(dt);
      this.pendingSeconds -= dt;
      steps++;
    }
    // A slow computer falls behind. Drop the backlog instead of freezing.
    if (steps === MAX_STEPS_PER_ADVANCE) this.pendingSeconds = 0;
  }

  /** Advances everything by `dt` seconds. */
  step(dt: number): void {
    const { pan, steak } = this;
    const onPan = this.location === 'pan' && !this.lifted;
    const bastingCelsius = this.butter?.celsius;
    const bastingBefore = steak.totals.bastingJoules;
    let steamRate = 0;

    this.updateBastingCoverage(dt);
    if (this.location === 'pan') {
      steak.step(dt, { pan: onPan ? pan : undefined, bastingCelsius });
    } else if (this.location === 'resting') {
      steak.step(dt, { board: { coefficient: BOARD_COEFFICIENT, celsius: TUNED.airCelsius } });
    }
    if (this.location !== 'board') this.updateSurfaces(dt, onPan, bastingCelsius);
    if (onPan) steamRate += steak.evaporationRate;

    const juice = steak.collectJuice();
    if (this.location === 'pan') {
      this.juiceKg += juice;
      this.secondsInPan += dt;
    } else if (this.location === 'resting') {
      this.secondsResting += dt;
    }
    steamRate += this.boilJuice(dt);
    steamRate += this.stepButter(dt, steak.totals.bastingJoules - bastingBefore);
    pan.step(dt, TUNED.peakBurnerWatts * this.heatLevel);
    this.steamRate = steamRate;
  }

  /** Spreads butter where the spoon pours, and lets it run off everywhere else. */
  private updateBastingCoverage(dt: number): void {
    const { steak, basting, butter } = this;
    const coverage = steak.bastingCoverage;
    const pouring =
      basting.strength > 0 && butter && butter.meltedFraction > 0.3 && this.location === 'pan';
    if (pouring) {
      for (const column of steak.columns) {
        const distanceSquared =
          (steak.columnX(column) - basting.x) ** 2 + (steak.columnY(column) - basting.y) ** 2;
        const target = Math.exp(-distanceSquared / 0.00075) * basting.strength;
        coverage[column] += (target - coverage[column]) * Math.min(1, dt * 1.6);
      }
    } else {
      for (const column of steak.columns) coverage[column] *= Math.exp(-dt * 0.35);
    }
  }

  private updateSurfaces(dt: number, onPan: boolean, bastingCelsius: number | undefined): void {
    const lower = this.surfaces[this.lowerFace];
    const upper = this.surfaces[1 - this.lowerFace];
    if (onPan) lower.step(dt, this.pan);
    else this.lowerFaceIdleSeconds += dt;

    this.upperFaceIdleSeconds += dt;
    if (this.upperFaceIdleSeconds > IDLE_FACE_SECONDS || this.basting.strength > 0) {
      const celsius = this.location === 'pan' ? bastingCelsius : undefined;
      upper.step(this.upperFaceIdleSeconds, undefined, celsius);
      this.upperFaceIdleSeconds = 0;
    }
    if (this.lowerFaceIdleSeconds > IDLE_FACE_SECONDS) {
      lower.step(this.lowerFaceIdleSeconds);
      this.lowerFaceIdleSeconds = 0;
    }
  }

  /** Boils off juice that collected in the pan. Returns the steam in kg/s. */
  private boilJuice(dt: number): number {
    if (this.juiceKg <= 1e-7) return 0;
    const panCelsius = this.pan.meanCelsius(PAN_MEAN_RADIUS_METERS);
    // 1500 W/m²K over the puddle, which covers at most 0.02 m².
    const puddleArea = Math.min(0.02, this.juiceKg / 0.25);
    const boiledKg = Math.min(
      this.juiceKg,
      ((Math.max(0, panCelsius - 100) * 1500 * puddleArea) / SOURCED.vaporizationHeat) * dt,
    );
    this.juiceKg -= boiledKg;
    this.drawFromPan(boiledKg * SOURCED.vaporizationHeat);
    return boiledKg / dt;
  }

  /** Heats, melts, foams, and browns the butter. Returns the steam in kg/s. */
  private stepButter(dt: number, joulesToSteak: number): number {
    const { butter } = this;
    if (!butter) return 0;
    const panCelsius = this.pan.meanCelsius(PAN_MEAN_RADIUS_METERS);
    const fromPan = (panCelsius - butter.celsius) * 11 * dt;
    this.drawFromPan(fromPan);
    const capacity = butter.massKg * TUNED.fatSpecificHeat;
    let celsius = butter.celsius + (fromPan - joulesToSteak) / capacity;
    let steamRate = 0;

    if (butter.meltedFraction < 1) {
      const melted = Math.min(
        1 - butter.meltedFraction,
        (Math.max(0, celsius - 32) * capacity) / (butter.massKg * BUTTER_MELTING_HEAT),
      );
      butter.meltedFraction += melted;
      celsius -= (melted * butter.massKg * BUTTER_MELTING_HEAT) / capacity;
    }
    if (celsius > 102 && butter.waterKg > 0) {
      // Only a small part of the extra heat reaches the water, so the butter keeps foaming.
      const boiledKg = Math.min(
        butter.waterKg,
        (((celsius - 102) * capacity) / SOURCED.vaporizationHeat) * 0.022,
      );
      butter.waterKg -= boiledKg;
      celsius -= (boiledKg * SOURCED.vaporizationHeat) / capacity;
      steamRate = boiledKg / dt;
    }
    butter.celsius = celsius;
    butter.browning += arrheniusRate(celsius, dt * 0.24, 90000, 423.15) / 60;
    return steamRate;
  }

  /** Takes heat evenly from the floor of the pan. */
  private drawFromPan(joules: number): void {
    const cells = this.pan.cellsWithin(PAN_FLOOR_RADIUS_METERS);
    for (const cell of cells) this.pan.pendingJoules[cell] -= joules / cells.length;
  }
}
