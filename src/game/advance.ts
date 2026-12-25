import * as THREE from 'three';
import {
  BOARD_HEIGHT,
  BOARD_POSITION,
  PAN_HEIGHT,
  SCENE_UNITS_PER_METER,
} from '../rendering/layout.ts';
import { KNOB_RANGE_RADIANS } from '../rendering/heat-knob.ts';
import { FLAME_LIGHT } from '../rendering/shaders/lighting.ts';
import { CUT_PLANE_OFF } from '../rendering/stage.ts';
import { BUTTER_WATER_FRACTION } from '../simulation/kitchen.ts';
import { clamp, ease, lerp } from '../simulation/math.ts';
import type { Game } from './game.ts';

/** Steam that counts as a strong sizzle, in g/s. */
const STRONG_STEAM_GRAMS_PER_SECOND = 0.11;
/** Butter that covers the pan completely, in kg. */
const FULL_BUTTER_KG = 0.035;
const TEXTURE_UPDATE_SECONDS = 0.055;

/** Runs the game clock: animations, simulation, and everything on stage that follows them. */
export class GameClock {
  /** Time that drives the visual effects, in seconds. */
  private effectSeconds = 0;
  private secondsSinceTextureUpdate = 0;
  /** Which texture is next: a face (0 or 1) or the volume (2). */
  private nextTexture = 0;
  private readonly pourTarget = new THREE.Vector3();
  private readonly game: Game;

  constructor(game: Game) {
    this.game = game;
  }

  /** Advances by `dt` real seconds. */
  advance(dt: number): void {
    const { game } = this;
    this.effectSeconds += dt * (game.reducedMotion ? 0.35 : 1);
    advanceFlight(game, dt);
    advanceFlip(game, dt);
    game.state.landing = Math.max(0, game.state.landing - dt * 1.6);

    // Real time while the steak is in the air, so that the hand and the heat stay in step.
    const steakIsMoving = !game.steakIsFree || game.kitchen.lifted;
    this.simulate(dt, steakIsMoving);
    this.updateTextures(dt);
    placeSteak(game);
    advanceInsideView(game, dt);
    advanceCut(game, dt);

    const steamGrams = game.state.phase === 'cooking' ? game.kitchen.steamRate * 1000 : 0;
    this.updatePan(dt, steamGrams);
    this.updateSteam();
    this.updateSpoon(dt, steakIsMoving);
    this.updateStove();
    updateAudio(game, steamGrams);
  }

  private simulate(dt: number, steakIsMoving: boolean): void {
    const { state, kitchen } = this.game;
    const { basting, steak } = kitchen;
    basting.strength = state.spoonPosition > 0.6 && state.pouring ? 1 : 0;
    basting.x = 0.04 * Math.sin(this.effectSeconds * 1.5);
    basting.y = 0.012 * Math.sin(this.effectSeconds * 1.1) * (steak.flipped ? 1 : -1);

    const paused =
      state.phase === 'preparing' ||
      state.phase === 'cut' ||
      state.cutProgress > 0 ||
      state.flight?.toPan;
    if (!paused) kitchen.advance(dt * (steakIsMoving ? 1 : state.timeSpeed));
  }

  /** Uploads one texture at a time, to spread the cost over several frames. */
  private updateTextures(dt: number): void {
    const { state, steakModel } = this.game;
    this.secondsSinceTextureUpdate += dt;
    if (this.secondsSinceTextureUpdate <= TEXTURE_UPDATE_SECONDS) return;
    this.secondsSinceTextureUpdate = 0;
    this.nextTexture = (this.nextTexture + 1) % 3;
    if (state.phase === 'preparing' || state.phase === 'cut') return;
    if (this.nextTexture === 2) steakModel.textures.updateVolume();
    else steakModel.textures.updateFace(this.nextTexture === 0 ? 0 : 1);
  }

  /** Fat, foam, and the piece of butter. */
  private updatePan(dt: number, steamGrams: number): void {
    const { state, kitchen, stage, butterPiece } = this.game;
    const { uniforms } = stage.fatFilm;
    const { butter, steak } = kitchen;
    const follow = (current: number, goal: number, rate: number): number =>
      lerp(current, goal, 1 - Math.exp(-dt * rate));
    const lyingInPan = kitchen.location === 'pan' && !kitchen.lifted;

    const sizzle = clamp(steamGrams / STRONG_STEAM_GRAMS_PER_SECOND, 0, 1.3);
    state.sizzle = follow(state.sizzle, sizzle, 7);
    uniforms.uTime.value = this.effectSeconds;
    uniforms.uSteam.value = state.sizzle * (kitchen.lifted ? 0.25 : 1) + state.landing * 0.4;
    uniforms.uSteakPresent.value = follow(uniforms.uSteakPresent.value, lyingInPan ? 1 : 0, 14);
    uniforms.uSteakSide.value = steak.flipped ? -1 : 1;
    if (kitchen.location === 'pan') {
      uniforms.uResidue.value = Math.min(0.9, kitchen.secondsInPan / 260);
    }

    const spread = butter
      ? clamp(butter.meltedFraction * (butter.massKg / FULL_BUTTER_KG), 0, 1)
      : 0;
    uniforms.uButter.value = follow(uniforms.uButter.value, spread, 5);
    state.foam =
      butter && butter.celsius > 90
        ? clamp((butter.waterKg / (butter.massKg * BUTTER_WATER_FRACTION)) * 1.5 + 0.1, 0.12, 1)
        : 0;
    uniforms.uFoam.value = follow(uniforms.uFoam.value, state.foam, 3);
    uniforms.uBrowning.value = butter?.browning ?? 0;

    if (!butterPiece.visible) return;
    state.butterDrop = Math.max(0, state.butterDrop - dt * 3.2);
    const solid = 1 - (butter?.meltedFraction ?? 1);
    // The piece flattens and spreads as it melts.
    const width = 0.75 + 0.4 * solid + 0.25 * (1 - solid);
    butterPiece.scale.set(width, Math.max(0.02, solid), width);
    butterPiece.position.set(0.62, 0.1 * solid + state.butterDrop * state.butterDrop * 1.1, -0.8);
    butterPiece.rotation.y = 0.4 + (1 - solid) * 0.3;
    if (solid < 0.04) butterPiece.visible = false;
  }

  private updateSteam(): void {
    const { game } = this;
    const { state, kitchen, steam, spatter } = game;
    const strength = game.reducedMotion ? 0.45 : 1;

    const amount = state.sizzle * 0.75 + state.landing * 0.5 + (state.pouring ? 0.25 : 0);
    steam.uniforms.uTime.value = this.effectSeconds;
    steam.uniforms.uAmount.value =
      clamp(amount * strength, 0, 1.15) * (1 - 0.45 * state.insideOpenness);
    steam.uniforms.uOrigin.value.set(0, PAN_HEIGHT, 0);
    steam.mesh.visible = steam.uniforms.uAmount.value > 0.01;

    spatter.uniforms.uTime.value = this.effectSeconds;
    spatter.uniforms.uAmount.value =
      state.sizzle > 0.15 ? state.sizzle * 0.42 * strength + state.landing * 0.4 : 0;
    spatter.points.visible =
      state.phase === 'cooking' && state.insideOpenness < 0.5 && kitchen.location === 'pan';
  }

  private updateSpoon(dt: number, steakIsMoving: boolean): void {
    const { state, kitchen, spoon, steakModel } = this.game;
    const { butter, basting } = kitchen;
    const canPour =
      state.pouring &&
      state.phase === 'cooking' &&
      !steakIsMoving &&
      butter &&
      butter.meltedFraction > 0.3;
    state.spoonPosition += clamp((canPour ? 1 : 0) - state.spoonPosition, -dt * 4, dt * 4);
    const steakTop = PAN_HEIGHT + state.thicknessMeters * SCENE_UNITS_PER_METER;
    const side = kitchen.steak.flipped ? 1 : -1;
    this.pourTarget.set(
      basting.x * SCENE_UNITS_PER_METER,
      steakTop,
      basting.y * side * SCENE_UNITS_PER_METER,
    );
    const { landing } = spoon.update(dt, Boolean(canPour), this.pourTarget, PAN_HEIGHT);
    steakModel.pour(dt, landing, this.pourTarget, kitchen.steak.flipped);
  }

  private updateStove(): void {
    const { state, stage } = this.game;
    const { flames, knob, camera } = stage;
    knob.group.visible = camera.aspect >= 1 || state.insideOpenness < 0.4;
    knob.dial.rotation.y = -lerp(-KNOB_RANGE_RADIANS, KNOB_RANGE_RADIANS, state.heatLevel);
    flames.uniforms.uTime.value = this.effectSeconds;
    flames.uniforms.uStrength.value = lerp(0.25, 1, state.heatLevel);
    flames.mesh.visible = state.heatLevel > 0.02;
    const flicker =
      1 + 0.05 * Math.sin(this.effectSeconds * 17) * Math.sin(this.effectSeconds * 7.1);
    FLAME_LIGHT.value = flames.mesh.visible ? lerp(0.25, 1, state.heatLevel) * flicker : 0;
  }
}

/** Moves the steak between the board and the pan. */
function advanceFlight(game: Game, dt: number): void {
  const { state, kitchen } = game;
  const { flight } = state;
  if (!flight) return;
  flight.progress = Math.min(1, flight.progress + dt / (game.reducedMotion ? 0.3 : 0.85));
  state.panPosition = flight.toPan ? ease(flight.progress) : 1 - ease(flight.progress);
  state.flightHeight = Math.sin(Math.PI * flight.progress) * 1.15;
  if (flight.progress < 1) return;

  state.flight = null;
  state.flightHeight = 0;
  if (flight.toPan) {
    kitchen.putInPan();
    state.landing = 1;
  } else {
    kitchen.moveToRest();
    state.earlierCenterCelsius = -1;
    state.earlierCenterSeconds = 0;
  }
}

/** Turns the steak over, or lets it follow the hand while it is lifted. */
function advanceFlip(game: Game, dt: number): void {
  const { state, kitchen } = game;
  const { flip } = state;
  if (flip) {
    flip.progress = Math.min(1, flip.progress + dt / flip.durationSeconds);
    const t = flip.progress;
    const turned = t < 0.5 ? 0.5 * Math.pow(2 * t, 1.5) : 1 - 0.5 * Math.pow(2 - 2 * t, 1.35);
    state.tilt = lerp(flip.startTilt, Math.PI, turned);
    state.liftHeight = lerp(Math.sin(flip.startTilt) * 0.55, 0, t) + Math.sin(Math.PI * t) * 0.95;
    if (t < 1) return;
    state.flip = null;
    state.tilt = 0;
    state.targetTilt = 0;
    state.liftHeight = 0;
    kitchen.flip();
    kitchen.setLifted(false);
    state.landing = 1;
  } else if (kitchen.lifted && kitchen.location === 'pan' && !state.flight) {
    const rate = state.grab ? 26 : 16;
    state.tilt += (state.targetTilt - state.tilt) * (1 - Math.exp(-dt * rate));
    state.liftHeight = Math.sin(state.tilt) * 0.55 + Math.min(0.05, state.tilt);
    if (!state.grab && state.tilt < 0.015) {
      state.tilt = 0;
      state.liftHeight = 0;
      kitchen.setLifted(false);
      state.landing = 0.5;
    }
  }
}

function placeSteak(game: Game): void {
  const { state, kitchen, steakModel } = game;
  const { flight, panPosition } = state;
  const restingHeight =
    lerp(BOARD_HEIGHT, PAN_HEIGHT, panPosition) +
    (state.thicknessMeters * SCENE_UNITS_PER_METER) / 2 -
    0.012;
  steakModel.position.set(
    lerp(BOARD_POSITION.x, 0, panPosition),
    restingHeight + state.flightHeight + state.liftHeight,
    lerp(BOARD_POSITION.z, 0, panPosition),
  );
  // The model does not shrink. This visible shrinkage follows the water loss.
  const shrinkage = 1 - 0.045 * clamp((1 - state.massFraction) / 0.15, 0, 1);
  steakModel.scale.set(shrinkage, 1, shrinkage);

  let sway = 0;
  if (flight && !game.reducedMotion) {
    sway = Math.sin(Math.PI * flight.progress) * -0.16 * (flight.toPan ? 1 : -1);
  }
  steakModel.setRotation((kitchen.steak.flipped ? Math.PI : 0) - state.tilt, sway);
  steakModel.fitHitBox(state.thicknessMeters);
  steakModel.setGround(lerp(BOARD_HEIGHT, PAN_HEIGHT, panPosition));
}

/** Opens or closes the pan and the steak through the middle. */
function advanceInsideView(game: Game, dt: number): void {
  const { state, kitchen, stage, steakModel } = game;
  const wanted =
    state.insideView && state.phase === 'cooking' && !kitchen.lifted && !state.flight ? 1 : 0;
  const change = wanted - state.insideOpenness;
  state.insideOpenness += game.reducedMotion ? change : clamp(change, -dt * 2.6, dt * 1.5);
  if (state.phase === 'cut' || state.cutProgress) return;

  const { main } = steakModel;
  if (state.insideOpenness > 0.001) {
    const position = lerp(1.55, 0, ease(state.insideOpenness));
    const side = kitchen.steak.flipped ? -1 : 1;
    stage.cutPlane.constant = position + 0.0005;
    main.cut('z', side, position * side);
    main.cutFace.visible = position < 0.62;
    main.setHeatView(clamp((state.insideOpenness - 0.75) * 4, 0, 1));
  } else {
    stage.cutPlane.constant = CUT_PLANE_OFF;
    main.clearCut();
  }
  stage.pan.cutFaces.visible = state.insideOpenness > 0.985;
}

/** Moves the knife through the steak and opens the halves. */
function advanceCut(game: Game, dt: number): void {
  const { state, steakModel, knife } = game;
  if (!state.cutProgress) {
    if (state.phase === 'cut') steakModel.openHalves(state.cutX, 1);
    return;
  }

  state.cutProgress = Math.min(1, state.cutProgress + dt / (game.reducedMotion ? 0.4 : 1.35));
  const progress = state.cutProgress;
  const sawing = clamp(progress / 0.55, 0, 1);
  const steakTop = BOARD_HEIGHT + state.thicknessMeters * SCENE_UNITS_PER_METER;
  const retreat = progress > 0.55 ? (progress - 0.55) * 6 : 0;
  knife.visible = progress < 0.72;
  knife.rotation.set(0, Math.PI / 2, 0);
  knife.position.set(
    steakModel.position.x + state.cutX,
    lerp(steakTop + 0.75, BOARD_HEIGHT + 0.15, ease(sawing)) + retreat,
    steakModel.position.z + 0.25 * Math.sin(sawing * Math.PI * 3) + 0.1,
  );
  if (progress >= 0.5) {
    if (state.phase !== 'cut') {
      steakModel.textures.update();
      game.updateResult();
      game.setPhase('cut');
    }
    steakModel.openHalves(state.cutX, ease(clamp((progress - 0.55) / 0.45, 0, 1)));
  }
  if (progress >= 1) {
    state.cutProgress = 0;
    knife.visible = false;
  }
}

function updateAudio(game: Game, steamGrams: number): void {
  const { state, kitchen, audio } = game;
  if (state.phase !== 'cooking') {
    audio.update(0, 0);
    return;
  }
  const fromPan = kitchen.location === 'pan' ? steamGrams + state.landing * 0.05 : 0;
  audio.update(fromPan + (kitchen.basting.strength ? 0.03 : 0), state.foam * 0.7);
}
