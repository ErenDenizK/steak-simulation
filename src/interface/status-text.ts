import type { Game } from '../game/game.ts';
import { requireElement, setText } from './dom.ts';

/** Pan temperature below which meat releases juice instead of browning, °C. */
const TOO_COLD_TO_BROWN_CELSIUS = 135;

interface StatusText {
  title: string;
  detail: string;
  hint: string;
}

/** Returns a function that updates the title, the detail line, and the hint. */
export function createStatusText(game: Game): () => void {
  const title = requireElement('title', HTMLElement);
  const detail = requireElement('detail', HTMLSpanElement);
  const hint = requireElement('hint', HTMLParagraphElement);
  return () => {
    const text = describe(game);
    setText(title, text.title);
    setText(detail, text.detail);
    setText(hint, text.hint);
  };
}

function describe(game: Game): StatusText {
  const { state } = game;
  switch (state.phase) {
    case 'preparing':
      return {
        title: 'Strip steak',
        detail: 'Choose the thickness, then put it in the pan.',
        hint: '',
      };
    case 'cooking':
      return describeCooking(game);
    case 'resting':
      return describeResting(game);
    case 'cut':
      return {
        title: state.result.doneness,
        detail: state.result.summary,
        hint: 'Drag left or right to move the cut.',
      };
  }
}

function describeCooking(game: Game): StatusText {
  const { state, kitchen } = game;
  const panCelsius = kitchen.pan.meanCelsius(0.06);
  let detail = `Pan ${Math.round(panCelsius)}°`;
  if (state.insideView) {
    detail += `, steak center ${Math.round(kitchen.steak.centerCelsius())}°`;
  }
  return {
    title: formatTime(kitchen.secondsInPan),
    detail,
    hint: chooseCookingHint(game, panCelsius),
  };
}

/** Picks the most urgent advice. */
function chooseCookingHint({ state, kitchen }: Game, panCelsius: number): string {
  const { butter, flipCount, secondsInPan } = kitchen;
  const underside = kitchen.surfaces[kitchen.lowerFace];
  if (kitchen.lifted && state.grab) return 'Let go to flip it. Pull down to put it back.';
  if (butter && butter.browning > 1.1) {
    return 'The butter is burning. Lower the heat or add fresh butter.';
  }
  if (meanCharring(underside.points, underside.charring) > 0.28) {
    return 'The underside is starting to burn.';
  }
  if (panCelsius < TOO_COLD_TO_BROWN_CELSIUS && secondsInPan > 20) {
    return 'The pan is not hot enough to brown the steak, so it is losing its juice.';
  }
  if (underside.meanBrowning() > 1.5) {
    return flipCount
      ? 'This side has browned too.'
      : 'The underside has browned. Fling the steak upward to flip it.';
  }
  if (flipCount && !butter) return 'This is the moment for butter.';
  if (butter && butter.meltedFraction > 0.8 && !state.hasPoured) {
    return 'Hold the Baste button to pour the foaming butter over the top.';
  }
  if (!flipCount && secondsInPan > 6) {
    return 'Fling the steak upward to flip it. Set the heat with the knob.';
  }
  return '';
}

/** Averages the charring over every seventh point, with each point capped at 1. */
function meanCharring(points: Int32Array, charring: Float32Array): number {
  const stride = 7;
  let sum = 0;
  for (let i = 0; i < points.length; i += stride) sum += Math.min(1, charring[points[i]]);
  return sum / (points.length / stride);
}

function describeResting({ state, kitchen }: Game): StatusText {
  const seconds = kitchen.secondsResting;
  const center = kitchen.steak.centerCelsius();
  let hint = '';
  if (seconds >= 1) {
    hint =
      center > state.earlierCenterCelsius + 0.002
        ? 'It is off the heat, but the center is still warming.'
        : 'The center has stopped warming. Swipe across the steak to cut it.';
  }
  if (seconds - state.earlierCenterSeconds > 4 || seconds < state.earlierCenterSeconds) {
    state.earlierCenterCelsius = center;
    state.earlierCenterSeconds = seconds;
  }
  return {
    title: formatTime(seconds),
    detail: `Resting, steak center ${Math.round(center)}°`,
    hint,
  };
}

function formatTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}
