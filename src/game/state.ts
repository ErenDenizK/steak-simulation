/** Stages of a round, in the order in which they follow each other. */
export type Phase = 'preparing' | 'cooking' | 'resting' | 'cut';

/** What a drag on the canvas does, decided by where it starts. */
export type GrabTarget = 'knob' | 'steak' | 'knife' | 'placing' | 'section' | 'camera';

/** Outcome of the round, shown after the cut. */
export interface Result {
  doneness: string;
  summary: string;
}

/**
 * State of the round and of the running animations. Anything physical lives in `Kitchen`. Lengths
 * are in scene units and angles in radians, unless the name says otherwise.
 */
export interface GameState {
  phase: Phase;
  /** Simulated seconds per real second. */
  timeSpeed: number;
  /** Burner setting from 0 to 1. */
  heatLevel: number;
  thicknessMeters: number;
  startCelsius: number;

  /** What the player is dragging, if anything. */
  grab: GrabTarget | null;
  cameraYaw: number;
  cameraPitch: number;

  /** Flight between board and pan: progress from 0 to 1, and direction. */
  flight: { progress: number; toPan: boolean } | null;
  /** Position of the steak, from 0 (board) to 1 (pan), and its height above the straight path. */
  panPosition: number;
  flightHeight: number;

  /** Flip in the air, started from the tilt that the player gave the steak. */
  flip: { progress: number; startTilt: number; durationSeconds: number } | null;
  /** Current tilt of the lifted steak, the tilt that the player pulls it to, and its height. */
  tilt: number;
  targetTilt: number;
  liftHeight: number;
  /** Burst of steam and spatter after the steak lands. Fades from 1 to 0. */
  landing: number;

  /** Whether the look-inside view is on, and how far it has opened, from 0 to 1. */
  insideView: boolean;
  insideOpenness: number;

  /** Position of the cut along the steak. */
  cutX: number;
  /** Progress of the cutting animation. 0 while the knife is away. */
  cutProgress: number;

  /** Height factor of the butter piece that falls into the pan. */
  butterDrop: number;
  /** Whether the player pours with the spoon, and whether they ever have. */
  pouring: boolean;
  hasPoured: boolean;
  /** How far the spoon has come in, from 0 to 1. */
  spoonPosition: number;
  /** Smoothed steam, relative to a strong sizzle, and butter foam from 0 to 1. */
  sizzle: number;
  foam: number;

  /** Share of the initial weight that is left. Sampled now and then for the visible shrinkage. */
  massFraction: number;
  /** Center temperature a few seconds ago while resting, and when it was sampled. */
  earlierCenterCelsius: number;
  earlierCenterSeconds: number;
  result: Result;
}

/** State before the first steak is cooked. */
export function createGameState(): GameState {
  return {
    phase: 'preparing',
    timeSpeed: 8,
    heatLevel: 0.45,
    thicknessMeters: 0.03,
    startCelsius: 4,
    grab: null,
    ...createSteakState(),
    targetTilt: 0,
    flightHeight: 0,
    landing: 0,
    butterDrop: 0,
    pouring: false,
    hasPoured: false,
    spoonPosition: 0,
    sizzle: 0,
    foam: 0,
    earlierCenterCelsius: 0,
    earlierCenterSeconds: 0,
    result: { doneness: '', summary: '' },
  };
}

/** The part of the state that starts over with every steak. */
export function createSteakState() {
  return {
    flight: null,
    panPosition: 0,
    flip: null,
    tilt: 0,
    liftHeight: 0,
    insideView: false,
    insideOpenness: 0,
    cutX: 0,
    cutProgress: 0,
    cameraYaw: 0,
    cameraPitch: 0,
    massFraction: 1,
  } satisfies Partial<GameState>;
}
