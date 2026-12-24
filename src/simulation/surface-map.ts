import { GAS_CONSTANT, SOURCED, toKelvin, TUNED } from './constants.ts';
import { smoothstep } from './math.ts';
import type { Pan } from './pan.ts';
import { contactFactor, edgeDistance, type Face } from './steak-shape.ts';
import type { Steak } from './steak.ts';

const POINTS_X = 176;
const POINTS_Y = 104;

/** Rate of an Arrhenius reaction that runs at `referenceRate` at `referenceKelvin`, in 1/s. */
export function arrheniusRate(
  celsius: number,
  referenceRate: number,
  activationEnergy: number,
  referenceKelvin: number,
): number {
  return (
    referenceRate *
    Math.exp((-activationEnergy / GAS_CONSTANT) * (1 / toKelvin(celsius) - 1 / referenceKelvin))
  );
}

function browningRate(celsius: number): number {
  const { browningActivationEnergy } = SOURCED;
  return arrheniusRate(celsius, TUNED.browningRateAt150Celsius, browningActivationEnergy, 423.15);
}

/** Tuned: burning takes about 260 seconds at 230 °C and speeds up steeply above that. */
function charringRate(celsius: number): number {
  return arrheniusRate(celsius, 1 / 260, 150000, 503.15);
}

/**
 * Browning of one face at a resolution of about 1 mm, finer than the heat grid. The map reads the
 * heat model but does not feed back into it.
 */
export class SurfaceMap {
  readonly pointsX = POINTS_X;
  readonly pointsY = POINTS_Y;
  /** Accumulated browning and charring per point, without a unit. */
  readonly browning = new Float32Array(POINTS_X * POINTS_Y);
  readonly charring = new Float32Array(POINTS_X * POINTS_Y);
  /** How dry the surface is, from 0 to 1. */
  readonly dryness = new Float32Array(POINTS_X * POINTS_Y);
  /** How much butter film the basting left, from 0 to 1. */
  readonly fatCoating = new Float32Array(POINTS_X * POINTS_Y);
  /** Indexes of the points on the steak. */
  readonly points: Int32Array;
  /** For each heat column, the closest column inside the outline. */
  readonly nearestColumn: Int32Array;

  private readonly steak: Steak;
  private readonly layer: number;
  private readonly contact = new Float32Array(POINTS_X * POINTS_Y);
  /** Bilinear interpolation from the heat grid: lower-left column and the two weights. */
  private readonly baseColumn = new Int32Array(POINTS_X * POINTS_Y);
  private readonly weightX = new Float32Array(POINTS_X * POINTS_Y);
  private readonly weightY = new Float32Array(POINTS_X * POINTS_Y);
  /** Surface values per heat column, refreshed on every step. */
  private readonly columnCelsius: Float32Array;
  private readonly columnMoisture: Float32Array;
  private readonly columnPanCelsius: Float32Array;

  constructor(steak: Steak, face: Face) {
    this.steak = steak;
    this.layer = face ? steak.layers - 1 : 0;
    this.columnCelsius = new Float32Array(steak.columnCount);
    this.columnMoisture = new Float32Array(steak.columnCount);
    this.columnPanCelsius = new Float32Array(steak.columnCount);

    const points: number[] = [];
    for (let j = 0; j < POINTS_Y; j++) {
      for (let i = 0; i < POINTS_X; i++) {
        const point = j * POINTS_X + i;
        const x = ((i + 0.5) / POINTS_X - 0.5) * steak.lengthMeters;
        const y = ((j + 0.5) / POINTS_Y - 0.5) * steak.widthMeters;
        if (edgeDistance(x, y) < -0.002) continue;
        this.contact[point] = contactFactor(x, y, face);
        points.push(point);
        const gridX = Math.min(
          steak.columnsX - 1.001,
          Math.max(0, (x + steak.lengthMeters / 2) / steak.cellLengthMeters - 0.5),
        );
        const gridY = Math.min(
          steak.columnsY - 1.001,
          Math.max(0, (y + steak.widthMeters / 2) / steak.cellWidthMeters - 0.5),
        );
        this.baseColumn[point] = Math.floor(gridY) * steak.columnsX + Math.floor(gridX);
        this.weightX[point] = gridX - Math.floor(gridX);
        this.weightY[point] = gridY - Math.floor(gridY);
      }
    }
    this.points = Int32Array.from(points);
    this.nearestColumn = findNearestColumns(steak);
  }

  /**
   * Advances browning by `dt` seconds.
   *
   * @param pan - The pan, only while this face lies on it.
   * @param bastingCelsius - Temperature of the butter, only while this face can be basted.
   */
  step(dt: number, pan?: Pan, bastingCelsius?: number): void {
    const { steak } = this;
    this.readColumns(pan);
    const halfLayer = steak.layerThicknessMeters[this.layer] / 2;
    const dryConductance = TUNED.dryConductivity / halfLayer;

    for (const point of this.points) {
      const moisture = this.interpolate(this.columnMoisture, point);
      let celsius = this.interpolate(this.columnCelsius, point);
      const dryness = 1 - smoothstep(0.05, 0.45, moisture);

      if (pan) {
        const toPan = steak.panContactCoefficient * this.contact[point] + TUNED.steamGapCoefficient;
        const toMeat =
          (TUNED.dryConductivity +
            (SOURCED.alongFiberConductivity - TUNED.dryConductivity) * moisture) /
          halfLayer;
        const surface =
          (toPan * this.interpolate(this.columnPanCelsius, point) + toMeat * celsius) /
          (toPan + toMeat);
        // A wet surface stays at the boiling point.
        celsius = Math.min(surface, 100) * (1 - dryness) + surface * dryness;
      } else if (bastingCelsius !== undefined) {
        const coverage = steak.bastingCoverage[this.nearestColumn[this.baseColumn[point]]];
        if (coverage > 0.01) {
          this.fatCoating[point] = Math.min(1, this.fatCoating[point] + coverage * dt * 0.1);
          celsius +=
            (((bastingCelsius - celsius) * coverage * TUNED.bastingCoefficient) /
              (TUNED.bastingCoefficient + dryConductance)) *
            dryness;
        }
      }

      this.dryness[point] = dryness;
      if (celsius > 60) {
        this.browning[point] += dt * browningRate(celsius) * (0.02 + 0.98 * dryness);
        if (celsius > 170) this.charring[point] += dt * charringRate(celsius) * dryness;
      }
    }
  }

  /** Browning averaged over the face. */
  meanBrowning(): number {
    let sum = 0;
    for (const point of this.points) sum += this.browning[point];
    return sum / this.points.length;
  }

  /** Copies the surface layer into one value per column, extended past the outline. */
  private readColumns(pan?: Pan): void {
    const { steak } = this;
    const offset = this.layer * steak.columnCount;
    for (let column = 0; column < steak.columnCount; column++) {
      const source = this.nearestColumn[column];
      this.columnCelsius[column] = steak.temperature[offset + source];
      this.columnMoisture[column] = steak.water[offset + source] / steak.initialWater[source];
      if (pan) this.columnPanCelsius[column] = pan.temperature[steak.panCells[source]];
    }
  }

  private interpolate(values: Float32Array, point: number): number {
    const base = this.baseColumn[point];
    const above = base + this.steak.columnsX;
    const x = this.weightX[point];
    const y = this.weightY[point];
    return (
      (values[base] * (1 - x) + values[base + 1] * x) * (1 - y) +
      (values[above] * (1 - x) + values[above + 1] * x) * y
    );
  }
}

function findNearestColumns(steak: Steak): Int32Array {
  const nearest = new Int32Array(steak.columnCount);
  for (let column = 0; column < steak.columnCount; column++) {
    if (steak.inside[column]) {
      nearest[column] = column;
      continue;
    }
    const i = column % steak.columnsX;
    const j = Math.floor(column / steak.columnsX);
    let shortest = Infinity;
    for (const candidate of steak.columns) {
      const candidateI = candidate % steak.columnsX;
      const candidateJ = Math.floor(candidate / steak.columnsX);
      const distance = (candidateI - i) ** 2 + (candidateJ - j) ** 2;
      if (distance < shortest) {
        shortest = distance;
        nearest[column] = candidate;
      }
    }
  }
  return nearest;
}
