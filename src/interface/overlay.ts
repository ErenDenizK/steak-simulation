import * as THREE from 'three';
import type { Game } from '../game/game.ts';
import { PAN_HEIGHT, SCENE_UNITS_PER_METER } from '../rendering/layout.ts';
import { lerp } from '../simulation/math.ts';
import type { Steak } from '../simulation/steak.ts';
import { requireElement } from './dom.ts';

const LABELED_CELSIUS = [100, 70, 60, 50, 40];
/** Position of the labels along the steak, in scene units. */
const LABEL_X = 0.6;
const LABEL_HEIGHT_PIXELS = 16;
const LABEL_WIDTH_PIXELS = 42;

/** Text that follows the scene: temperature labels on the cut face and the name of the heat. */
export class Overlay {
  private readonly game: Game;
  private readonly heat = requireElement('heat', HTMLLabelElement);
  private readonly labels: readonly { celsius: number; element: HTMLSpanElement }[];
  private readonly projected = new THREE.Vector3();

  constructor(game: Game) {
    this.game = game;
    const container = requireElement('temperature-labels', HTMLDivElement);
    this.labels = LABELED_CELSIUS.map((celsius) => {
      const element = document.createElement('span');
      element.textContent = `${celsius}°`;
      container.append(element);
      return { celsius, element };
    });
  }

  updateTemperatureLabels(): void {
    const { state, kitchen, stage } = this.game;
    const visible = state.insideOpenness > 0.97 && state.insideView && !kitchen.lifted;
    const placed: { y: number; column: number }[] = [];
    for (const { celsius, element } of this.labels) {
      const height = visible ? findIsothermHeight(kitchen.steak, celsius) : null;
      if (height === null) {
        element.style.opacity = '0';
        continue;
      }
      const { x, y } = this.toPixels(
        LABEL_X + 0.02,
        PAN_HEIGHT + height * SCENE_UNITS_PER_METER,
        0,
        stage.camera,
      );
      // Labels that would overlap move to the next column on the left.
      let column = 0;
      while (
        placed.some(
          (label) => label.column === column && Math.abs(label.y - y) < LABEL_HEIGHT_PIXELS,
        )
      ) {
        column++;
      }
      placed.push({ y, column });
      const left = x - column * LABEL_WIDTH_PIXELS;
      element.style.opacity = '1';
      element.style.transform = `translate(${left}px,${y}px) translateY(-50%)`;
    }
  }

  updateHeatName(): void {
    const { state, stage } = this.game;
    const { camera, knob } = stage;
    const narrow = camera.aspect < 1;
    const { x, y } = knob.group.position;
    // In front of the knob, the name would leave the picture.
    const z = knob.group.position.z - 0.74;
    const position = this.toPixels(x, y + 0.1, z, camera);
    this.heat.style.transform = `translate(${position.x}px,${position.y}px) translate(-50%,-50%)`;

    const offScreen = Math.abs(this.projected.x) > 0.95 || narrow;
    const hidden = state.phase !== 'cooking' || (state.insideOpenness > 0.3 && offScreen);
    this.heat.style.opacity = hidden ? '0' : '1';
  }

  /** Converts a point in the scene to pixels on the page. */
  private toPixels(
    x: number,
    y: number,
    z: number,
    camera: THREE.Camera,
  ): { x: number; y: number } {
    this.projected.set(x, y, z).project(camera);
    return {
      x: ((this.projected.x + 1) / 2) * innerWidth,
      y: ((1 - this.projected.y) / 2) * innerHeight,
    };
  }
}

/** Lowest height in meters above the pan at which the steak is at `celsius`, if any. */
function findIsothermHeight(steak: Steak, celsius: number): number | null {
  const { flipped, layers, columnCount, columnsX, temperature, layerCenterMeters } = steak;
  const i = Math.round(
    (LABEL_X / SCENE_UNITS_PER_METER + steak.lengthMeters / 2) / steak.cellLengthMeters - 0.5,
  );
  const column = Math.floor(steak.columnsY / 2) * columnsX + i;
  for (let n = 0; n < layers - 1; n++) {
    const layer = flipped ? layers - 1 - n : n;
    const next = flipped ? layer - 1 : layer + 1;
    const own = temperature[layer * columnCount + column];
    const other = temperature[next * columnCount + column];
    if ((own - celsius) * (other - celsius) > 0 || own === other) continue;
    const t = (celsius - own) / (other - own);
    const height = lerp(layerCenterMeters[layer], layerCenterMeters[next], t);
    return flipped ? steak.thicknessMeters - height : height;
  }
  return null;
}
