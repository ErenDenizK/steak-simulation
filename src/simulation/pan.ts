import { radiationCoefficient, TUNED } from './constants.ts';

const SIZE_METERS = 0.28;
const RADIUS_METERS = 0.132;
const THICKNESS_METERS = 0.0045;
/** Conductivity of cast iron, W/mK. */
const CONDUCTIVITY = 52;
/** Density times specific heat of cast iron, J/m³K. */
const VOLUMETRIC_HEAT_CAPACITY = 7200 * 460;
const IRON_EMISSIVITY = 0.9;

/** Cast-iron pan: a flat square grid of cells, of which those inside the rim hold heat. */
export class Pan {
  readonly cellsPerSide: number;
  readonly cellMeters: number;
  /** Temperature of each cell in °C. */
  readonly temperature: Float64Array;
  /** Heat that the next {@link step} adds to each cell, in J. The steak and butter write here. */
  readonly pendingJoules: Float64Array;
  /** 1 for cells inside the rim, otherwise 0. */
  readonly inside: Uint8Array;
  /** Share of each cell that the steak covers, from 0 to 1. */
  readonly covered: Float64Array;
  /** Total heat received from the burner and lost to the kitchen, in J. */
  burnerJoules = 0;
  lostJoules = 0;

  private readonly burnerShare: Float64Array;
  private readonly cellHeatCapacity: number;
  private readonly cellsByRadius = new Map<number, number[]>();

  constructor(initialCelsius = 215, cellsPerSide = 30) {
    const cellCount = cellsPerSide * cellsPerSide;
    this.cellsPerSide = cellsPerSide;
    this.cellMeters = SIZE_METERS / cellsPerSide;
    this.temperature = new Float64Array(cellCount).fill(initialCelsius);
    this.pendingJoules = new Float64Array(cellCount);
    this.inside = new Uint8Array(cellCount);
    this.covered = new Float64Array(cellCount);
    this.burnerShare = new Float64Array(cellCount);
    this.cellHeatCapacity =
      VOLUMETRIC_HEAT_CAPACITY * THICKNESS_METERS * this.cellMeters * this.cellMeters;

    // The flame ring sits 62 mm from the center.
    let total = 0;
    for (let j = 0; j < cellsPerSide; j++) {
      for (let i = 0; i < cellsPerSide; i++) {
        const cell = j * cellsPerSide + i;
        const x = (i + 0.5) * this.cellMeters - SIZE_METERS / 2;
        const y = (j + 0.5) * this.cellMeters - SIZE_METERS / 2;
        const radius = Math.hypot(x, y);
        if (radius < RADIUS_METERS + this.cellMeters * 0.3) {
          this.inside[cell] = 1;
          this.burnerShare[cell] = 0.35 + Math.exp(-Math.pow((radius - 0.062) / 0.034, 2));
          total += this.burnerShare[cell];
        }
      }
    }
    for (let cell = 0; cell < cellCount; cell++) this.burnerShare[cell] /= total;
  }

  /** Returns the pan to one even temperature. */
  reset(celsius: number): void {
    this.temperature.fill(celsius);
    this.pendingJoules.fill(0);
  }

  /** Index of the cell under a point, measured in meters from the center of the pan. */
  cellAt(x: number, y: number): number {
    const last = this.cellsPerSide - 1;
    const i = Math.min(last, Math.max(0, Math.floor((x + SIZE_METERS / 2) / this.cellMeters)));
    const j = Math.min(last, Math.max(0, Math.floor((y + SIZE_METERS / 2) / this.cellMeters)));
    return j * this.cellsPerSide + i;
  }

  /** Indexes of the cells inside the rim with a center within `radiusMeters` of the middle. */
  cellsWithin(radiusMeters: number): readonly number[] {
    let cells = this.cellsByRadius.get(radiusMeters);
    if (!cells) {
      const n = this.cellsPerSide;
      cells = [];
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const cell = j * n + i;
          const radius = Math.hypot(i + 0.5 - n / 2, j + 0.5 - n / 2) * this.cellMeters;
          if (this.inside[cell] && radius <= radiusMeters) cells.push(cell);
        }
      }
      this.cellsByRadius.set(radiusMeters, cells);
    }
    return cells;
  }

  /** Heat stored relative to 0 °C, in J. */
  energyJoules(): number {
    let sum = 0;
    for (let cell = 0; cell < this.temperature.length; cell++) {
      if (this.inside[cell]) sum += this.temperature[cell] * this.cellHeatCapacity;
    }
    return sum;
  }

  /** Mean temperature in °C within `radiusMeters` of the center. */
  meanCelsius(radiusMeters: number): number {
    const cells = this.cellsWithin(radiusMeters);
    let sum = 0;
    for (const cell of cells) sum += this.temperature[cell];
    return sum / cells.length;
  }

  /** Advances the pan by `dt` seconds with `watts` of burner heat. */
  step(dt: number, watts: number): void {
    const { cellsPerSide: n, temperature, pendingJoules, inside } = this;
    const conductance = CONDUCTIVITY * THICKNESS_METERS;
    const cellArea = this.cellMeters * this.cellMeters;
    const airCelsius = TUNED.airCelsius;

    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const cell = j * n + i;
        if (!inside[cell]) continue;
        const hasRight = i + 1 < n && inside[cell + 1];
        const hasBelow = j + 1 < n && inside[cell + n];
        if (hasRight) {
          const flow = conductance * (temperature[cell] - temperature[cell + 1]) * dt;
          pendingJoules[cell] -= flow;
          pendingJoules[cell + 1] += flow;
        }
        if (hasBelow) {
          const flow = conductance * (temperature[cell] - temperature[cell + n]) * dt;
          pendingJoules[cell] -= flow;
          pendingJoules[cell + n] += flow;
        }

        const neighbors =
          (i > 0 && inside[cell - 1] ? 1 : 0) +
          (hasRight ? 1 : 0) +
          (j > 0 && inside[cell - n] ? 1 : 0) +
          (hasBelow ? 1 : 0);
        // Uncovered top, part of the underside, and the side wall that rises from rim cells.
        const exposedFaces = 1 - this.covered[cell] + 0.6 + (4 - neighbors) * 2.2;
        const coefficient =
          TUNED.airConvection +
          IRON_EMISSIVITY * radiationCoefficient(temperature[cell], airCelsius);
        const lost = coefficient * cellArea * exposedFaces * (temperature[cell] - airCelsius) * dt;
        const gained = watts * this.burnerShare[cell] * dt;
        pendingJoules[cell] += gained - lost;
        this.burnerJoules += gained;
        this.lostJoules += lost;
      }
    }

    for (let cell = 0; cell < temperature.length; cell++) {
      if (!inside[cell]) continue;
      temperature[cell] += pendingJoules[cell] / this.cellHeatCapacity;
      pendingJoules[cell] = 0;
    }
  }
}
