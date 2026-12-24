import type { Game } from '../game/game.ts';
import type { Phase } from '../game/state.ts';
import { requireElement, setText } from './dom.ts';

const TIME_SPEEDS = [1, 8, 20];
/** Upper limit in percent and name of each heat setting. */
const HEAT_NAMES: readonly (readonly [number, string])[] = [
  [4, 'Heat off'],
  [22, 'Very low'],
  [38, 'Low'],
  [58, 'Medium'],
  [78, 'Medium high'],
  [101, 'High'],
];
const PRIMARY_LABELS: Record<Phase, string> = {
  preparing: 'Put in the pan',
  cooking: 'Take off the heat',
  resting: 'Cut',
  cut: 'New steak',
};

/** Connects the buttons and sliders to the game and keeps their labels up to date. */
export function connectControls(game: Game): void {
  const { state, kitchen, audio } = game;
  const setup = requireElement('setup', HTMLDivElement);
  const thickness = requireElement('thickness', HTMLInputElement);
  const thicknessValue = requireElement('thickness-value', HTMLElement);
  const startButtons = [
    ...requireElement('start-temperature', HTMLDivElement).querySelectorAll('button'),
  ];
  const butter = requireElement('add-butter', HTMLButtonElement);
  const baste = requireElement('baste', HTMLButtonElement);
  const flip = requireElement('flip', HTMLButtonElement);
  const lookInside = requireElement('look-inside', HTMLButtonElement);
  const primary = requireElement('primary-action', HTMLButtonElement);
  const speed = requireElement('speed', HTMLButtonElement);
  const sound = requireElement('sound', HTMLButtonElement);
  const heat = requireElement('heat-input', HTMLInputElement);
  const heatName = requireElement('heat-name', HTMLSpanElement);

  const showThickness = (): void => {
    const centimeters = (state.thicknessMeters * 100).toLocaleString('en-US', {
      minimumFractionDigits: 1,
    });
    setText(thicknessValue, `${centimeters} cm`);
  };

  game.onChange = () => {
    const { phase } = state;
    const cooking = phase === 'cooking';
    document.body.dataset.phase = phase;
    setup.hidden = phase !== 'preparing';
    butter.hidden = !cooking;
    butter.textContent = kitchen.butter ? 'Add more' : 'Add butter';
    baste.hidden = !cooking || !kitchen.butter;
    flip.hidden = !cooking;
    lookInside.hidden = !cooking;
    lookInside.setAttribute('aria-pressed', String(state.insideView));
    primary.textContent = PRIMARY_LABELS[phase];
    primary.disabled = phase === 'resting' && state.cutProgress > 0;
    speed.hidden = phase === 'preparing' || phase === 'cut';
    speed.textContent = `${state.timeSpeed}×`;
    speed.setAttribute('aria-label', `Time runs at ${state.timeSpeed} times normal speed`);
    showThickness();
    for (const button of startButtons) {
      const chosen = Number(button.dataset.celsius) === state.startCelsius;
      button.setAttribute('aria-checked', String(chosen));
    }
    const heatPercent = state.heatLevel * 100;
    heatName.textContent = HEAT_NAMES.find(([limit]) => heatPercent < limit)?.[1] ?? '';
    heat.value = String(heatPercent);
  };

  thickness.addEventListener('input', () => {
    game.setThickness(Number(thickness.value) / 100);
    showThickness();
  });
  thickness.addEventListener('change', () => {
    game.startSteak();
  });
  for (const button of startButtons) {
    button.addEventListener('click', () => {
      game.setStartCelsius(Number(button.dataset.celsius));
    });
  }
  heat.addEventListener('input', () => {
    game.setHeat(Number(heat.value) / 100);
  });

  const primaryActions: Record<Phase, () => void> = {
    preparing: () => {
      game.putInPan();
    },
    cooking: () => {
      game.takeOffPan();
    },
    resting: () => {
      game.slice(0);
    },
    cut: () => {
      game.startSteak();
      game.setPhase('preparing');
    },
  };
  primary.addEventListener('click', () => {
    primaryActions[state.phase]();
  });
  flip.addEventListener('click', () => {
    game.flip();
  });
  lookInside.addEventListener('click', () => {
    state.insideView = !state.insideView;
    game.onChange();
  });
  butter.addEventListener('click', () => {
    game.addButter();
  });
  connectBasteButton(game, baste);

  speed.addEventListener('click', () => {
    const next = (TIME_SPEEDS.indexOf(state.timeSpeed) + 1) % TIME_SPEEDS.length;
    state.timeSpeed = TIME_SPEEDS[next];
    game.onChange();
  });
  sound.addEventListener('click', () => {
    audio.setMuted(!audio.muted);
    sound.setAttribute('aria-pressed', String(audio.muted));
    sound.setAttribute('aria-label', audio.muted ? 'Unmute sound' : 'Mute sound');
  });
  const startAudio = (): void => {
    void audio.start();
  };
  addEventListener('click', startAudio, true);
  addEventListener('keydown', startAudio, { once: true });
}

/** Pours for as long as the button is held, with a pointer or with the keyboard. */
function connectBasteButton(game: Game, button: HTMLButtonElement): void {
  const stop = (): void => {
    game.setPouring(false);
  };
  button.addEventListener('pointerdown', (event) => {
    button.setPointerCapture(event.pointerId);
    game.setPouring(true);
  });
  button.addEventListener('pointerup', stop);
  button.addEventListener('pointercancel', stop);
  button.addEventListener('blur', stop);
  button.addEventListener('keydown', (event) => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    game.setPouring(true);
  });
  button.addEventListener('keyup', stop);
  // A long press on a touch screen would open the menu.
  button.addEventListener('contextmenu', (event) => {
    event.preventDefault();
  });
}
