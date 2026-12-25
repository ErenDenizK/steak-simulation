import { GameClock } from './game/advance.ts';
import { Game } from './game/game.ts';
import { connectControls } from './interface/controls.ts';
import { requireElement } from './interface/dom.ts';
import { Overlay } from './interface/overlay.ts';
import { PointerInput } from './interface/pointer-input.ts';
import { createStatusText } from './interface/status-text.ts';
import { CameraRig } from './rendering/camera-rig.ts';
import { loadKitchenAssets } from './rendering/kitchen-set.ts';

/** Longest step per frame in seconds. A slower frame rate slows the game down. */
const MAX_FRAME_SECONDS = 0.05;
const STATUS_INTERVAL_SECONDS = 0.12;

const game = new Game(requireElement('scene', HTMLCanvasElement), await loadKitchenAssets());
const { state, kitchen, stage } = game;
const { renderer, scene, camera } = stage;
const clock = new GameClock(game);
const cameraRig = new CameraRig(stage);
const overlay = new Overlay(game);
const updateStatusText = createStatusText(game);
let secondsSinceStatus = 0;

function resize(): void {
  const width = innerWidth;
  const height = innerHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  // Shift the view up to leave room for the buttons.
  const shift = width < height ? height * 0.1 : height * 0.035;
  camera.setViewOffset(width, height, 0, shift, width, height);
  camera.updateProjectionMatrix();
  game.spatter.uniforms.uPixelRatio.value = renderer.getPixelRatio();
  cameraRig.jumpToShot();
}

function updateCamera(dt: number): void {
  const shot = state.phase === 'cooking' && state.insideView ? 'inside' : state.phase;
  cameraRig.update(dt, shot, state.cameraYaw, state.cameraPitch, game.reducedMotion);
}

/** Advances everything by `dt` seconds without drawing. */
function advance(dt: number): void {
  clock.advance(dt);
  updateCamera(dt);
  overlay.updateTemperatureLabels();
  secondsSinceStatus += dt;
  if (secondsSinceStatus > STATUS_INTERVAL_SECONDS) {
    secondsSinceStatus = 0;
    state.massFraction = kitchen.steak.massKg() / kitchen.steak.initialMassKg;
    updateStatusText();
  }
  overlay.updateHeatName();
}

/** Draws every hidden part once, so that no shader compiles in the middle of the game. */
function warmUp(): void {
  const parts = [
    game.steam.mesh,
    game.spatter.points,
    game.butterPiece,
    game.spoon.group,
    game.knife,
    ...game.steakModel.hiddenParts,
    stage.pan.cutFaces,
  ];
  const visibility = parts.map((part) => part.visible);
  for (const part of parts) part.visible = true;
  updateCamera(0);
  camera.position.set(-2, 10, 11);
  camera.lookAt(-2, 0, 0);
  stage.lens.render(scene, camera, cameraRig.focusDistance);
  parts.forEach((part, i) => {
    part.visible = visibility[i];
  });
  cameraRig.jumpToShot();
}

let previousFrameMs = 0;
function drawFrame(nowMs: number): void {
  requestAnimationFrame(drawFrame);
  advance(Math.min(MAX_FRAME_SECONDS, (nowMs - previousFrameMs) / 1000));
  previousFrameMs = nowMs;
  stage.lens.render(scene, camera, cameraRig.focusDistance);
}

connectControls(game);
new PointerInput(game);
addEventListener('resize', resize);
resize();
game.setPhase('preparing');
warmUp();
previousFrameMs = performance.now();
requestAnimationFrame(drawFrame);

if (import.meta.env.DEV) {
  // Lets the browser console and scripted checks drive the game without waiting for frames.
  const { audio } = game;
  const draw = (): void => {
    stage.lens.render(scene, camera, cameraRig.focusDistance);
  };
  const steakSimulation = { game, state, kitchen, stage, audio, camera, advance, draw };
  Object.assign(window, { steakSimulation });
}
