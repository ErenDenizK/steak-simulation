import { radiationCoefficient, saturatedVaporDensity, SOURCED, TUNED } from './constants.ts';
import type { Pan } from './pan.ts';
import {
  contactFactor,
  edgeDistance,
  fatFraction,
  HALF_LENGTH_METERS,
  HALF_WIDTH_METERS,
} from './steak-shape.ts';

const BOILING_CELSIUS = 100;
/** Peak temperature above which meat counts as part of the gray band, °C. */
export const GRAY_BAND_CELSIUS = 68;

/** Settings for a new steak. The defaults are those of the game; the tests use the others. */
export interface SteakOptions {
  thicknessMeters?: number;
  initialCelsius?: number;
  /** One column of cells without side faces, to compare with solutions for a flat slab. */
  slab?: boolean;
  evaporation?: boolean;
  /** Whether warm protein releases juice. Follows `evaporation` when omitted. */
  seepage?: boolean;
  /** Fixed conductivity (W/mK) and volumetric heat capacity (J/m³K) in place of the meat's own. */
  constantProperties?: { conductivity: number; volumetricHeatCapacity: number };
  /** Coefficient to the pan or plate at full contact, W/m²K. */
  panContactCoefficient?: number;
  /** Fixed coefficient to the air, W/m²K. Turns off evaporation from the surface. */
  airCoefficient?: number;
  columnsX?: number;
  columnsY?: number;
  layers?: number;
  /** Thickness of the outermost layers. The layers grow toward the middle. */
  firstLayerMeters?: number;
  /** Gives every layer the same thickness. */
  uniformLayers?: boolean;
}

/** What the steak touches during one step. Air surrounds every face that nothing else covers. */
export interface SteakSurroundings {
  /** Pan under the lower face. Call {@link Steak.placeOn} first. */
  pan?: Pan;
  /** Fixed temperature of a hot plate under the lower face, in place of a pan. */
  plateCelsius?: number;
  /** Board under the lower face, in place of a pan. */
  board?: { coefficient: number; celsius: number };
  /** Temperature of the butter that bastes the upper face. */
  bastingCelsius?: number;
  airCelsius?: number;
}

/** Running totals since the steak was made. Heat into the steak is positive. */
export interface SteakTotals {
  panJoules: number;
  bastingJoules: number;
  airJoules: number;
  /** Heat that left with evaporated and seeped water. */
  waterJoules: number;
  evaporatedKg: number;
  seepedKg: number;
}

/**
 * Three-dimensional model of heat and water in the steak.
 *
 * Cells are stored layer by layer: cell `layer * columnCount + column`. Layer 0 is the face that
 * first lies on the board.
 */
export class Steak {
  readonly thicknessMeters: number;
  readonly columnsX: number;
  readonly columnsY: number;
  readonly layers: number;
  readonly columnCount: number;
  readonly cellCount: number;
  /** Size of the grid, which is slightly larger than the steak. */
  readonly lengthMeters: number;
  readonly widthMeters: number;
  readonly cellLengthMeters: number;
  readonly cellWidthMeters: number;
  /** How strongly the layers thin out toward the faces. 0 means evenly. */
  readonly layerGrading: number;
  readonly layerThicknessMeters: Float64Array;
  /** Height of the middle of each layer above layer 0's face. */
  readonly layerCenterMeters: Float64Array;

  /** Current and highest temperature of each cell in °C. */
  readonly temperature: Float64Array;
  readonly peakTemperature: Float64Array;
  /** Water in each cell, and the initial water of each column, in kg/m³. */
  readonly water: Float64Array;
  readonly initialWater: Float64Array;
  /** 1 for columns inside the outline, otherwise 0. */
  readonly inside: Uint8Array;
  /** Indexes of the columns inside the outline. */
  readonly columns: number[] = [];
  /** Share of the upper face that butter covers, per column. The kitchen sets it. */
  readonly bastingCoverage: Float64Array;
  /** Pan cell under each column, set by {@link placeOn}. */
  panCells = new Int32Array(0);

  readonly panContactCoefficient: number;
  readonly initialMassKg: number;
  /** Longest stable time step in seconds. */
  readonly maxStepSeconds: number;
  /** True when the face that first lay on the board points up. */
  flipped = false;
  readonly totals: SteakTotals = {
    panJoules: 0,
    bastingJoules: 0,
    airJoules: 0,
    waterJoules: 0,
    evaporatedKg: 0,
    seepedKg: 0,
  };
  /** Evaporation during the last step in kg/s. */
  evaporationRate = 0;

  private readonly slab: boolean;
  private readonly evaporation: boolean;
  private readonly seepage: boolean;
  private readonly constantProperties: SteakOptions['constantProperties'];
  private readonly airCoefficient: number | undefined;
  private readonly fat: Float64Array;
  private readonly contact: readonly [Float64Array, Float64Array];
  private readonly pendingJoules: Float64Array;
  private readonly conductivity: Float64Array;
  /** Volumetric heat capacity in J/m³K. */
  private readonly heatCapacity: Float64Array;
  private uncollectedJuiceKg = 0;

  constructor(options: SteakOptions = {}) {
    this.thicknessMeters = options.thicknessMeters ?? 0.03;
    this.slab = options.slab ?? false;
    this.evaporation = options.evaporation ?? true;
    this.seepage = options.seepage ?? this.evaporation;
    this.constantProperties = options.constantProperties;
    this.airCoefficient = options.airCoefficient;
    this.panContactCoefficient = options.panContactCoefficient ?? SOURCED.panContactCoefficient;

    this.columnsX = this.slab ? 1 : (options.columnsX ?? 58);
    this.columnsY = this.slab ? 1 : (options.columnsY ?? 34);
    this.layers = options.layers ?? 26;
    this.columnCount = this.columnsX * this.columnsY;
    this.cellCount = this.columnCount * this.layers;
    this.lengthMeters = this.slab ? 0.01 : 2 * HALF_LENGTH_METERS * 1.12;
    this.widthMeters = this.slab ? 0.01 : 2 * HALF_WIDTH_METERS * 1.14;
    this.cellLengthMeters = this.lengthMeters / this.columnsX;
    this.cellWidthMeters = this.widthMeters / this.columnsY;

    this.layerGrading = options.uniformLayers
      ? 0
      : this.findLayerGrading(options.firstLayerMeters ?? 0.0004);
    this.layerThicknessMeters = new Float64Array(this.layers);
    this.layerCenterMeters = new Float64Array(this.layers);
    for (let layer = 0; layer < this.layers; layer++) {
      const lower = this.layerBoundary(layer / this.layers, this.layerGrading);
      const upper = this.layerBoundary((layer + 1) / this.layers, this.layerGrading);
      this.layerThicknessMeters[layer] = upper - lower;
      this.layerCenterMeters[layer] = (lower + upper) / 2;
    }

    const initialCelsius = options.initialCelsius ?? 5;
    this.temperature = new Float64Array(this.cellCount).fill(initialCelsius);
    this.peakTemperature = new Float64Array(this.cellCount).fill(initialCelsius);
    this.water = new Float64Array(this.cellCount);
    this.initialWater = new Float64Array(this.columnCount);
    this.pendingJoules = new Float64Array(this.cellCount);
    this.conductivity = new Float64Array(this.cellCount);
    this.heatCapacity = new Float64Array(this.cellCount);
    this.inside = new Uint8Array(this.columnCount);
    this.fat = new Float64Array(this.columnCount);
    this.contact = [new Float64Array(this.columnCount), new Float64Array(this.columnCount)];
    this.bastingCoverage = new Float64Array(this.columnCount);
    this.fillColumns();

    this.updateProperties();
    this.initialMassKg = this.massKg();
    this.maxStepSeconds = this.findMaxStep();
  }

  /** Heat stored relative to 0 °C, in J. */
  energyJoules(): number {
    const cellArea = this.cellLengthMeters * this.cellWidthMeters;
    let sum = 0;
    for (const column of this.columns) {
      for (let layer = 0; layer < this.layers; layer++) {
        const cell = layer * this.columnCount + column;
        sum +=
          this.temperature[cell] *
          this.heatCapacity[cell] *
          this.layerThicknessMeters[layer] *
          cellArea;
      }
    }
    return sum;
  }

  /** Mass of the steak with the water it still holds. */
  massKg(): number {
    const cellArea = this.cellLengthMeters * this.cellWidthMeters;
    let sum = 0;
    for (const column of this.columns) {
      const solids =
        TUNED.proteinDensity * (1 - this.fat[column]) + TUNED.fatDensity * this.fat[column];
      for (let layer = 0; layer < this.layers; layer++) {
        const density = solids + this.water[layer * this.columnCount + column];
        sum += density * this.layerThicknessMeters[layer] * cellArea;
      }
    }
    return sum;
  }

  /**
   * Advances the steak by `dt` seconds. Heat drawn from a pan is written to the pan's
   * `pendingJoules`, so step the pan afterwards.
   */
  step(dt: number, surroundings: SteakSurroundings = {}): void {
    this.updateProperties();
    this.pendingJoules.fill(0);
    this.conductInside(dt);
    const surfaceVaporKg = this.exchangeAtFaces(dt, surroundings);
    this.settle(dt, surfaceVaporKg);
  }

  /** Lays the steak on the pan, centered, and records which pan cell is under each column. */
  placeOn(pan: Pan): void {
    this.panCells = new Int32Array(this.columnCount);
    pan.covered.fill(0);
    const share = (this.cellLengthMeters * this.cellWidthMeters) / pan.cellMeters ** 2;
    for (const column of this.columns) {
      const x = this.columnX(column);
      const y = this.columnY(column);
      const cell = pan.cellAt(x, this.flipped ? -y : y);
      this.panCells[column] = cell;
      pan.covered[cell] = Math.min(1, pan.covered[cell] + share);
    }
  }

  /** Lifts the steak, so that the pan loses heat over its whole surface again. */
  liftFrom(pan: Pan): void {
    pan.covered.fill(0);
  }

  /** Returns the juice that seeped out since the last call, in kg. */
  collectJuice(): number {
    const juice = this.uncollectedJuiceKg;
    this.uncollectedJuiceKg = 0;
    return juice;
  }

  /** Position of a column's center in meters from the center of the steak. */
  columnX(column: number): number {
    return ((column % this.columnsX) + 0.5) * this.cellLengthMeters - this.lengthMeters / 2;
  }

  columnY(column: number): number {
    const row = Math.floor(column / this.columnsX);
    return (row + 0.5) * this.cellWidthMeters - this.widthMeters / 2;
  }

  /**
   * Averages `values` per layer over a small circle.
   *
   * @param values - One value per cell, such as {@link peakTemperature}.
   * @param radiusMeters - Radius of the circle.
   * @param centerX - Position of the circle along the steak, in meters.
   */
  profile(values: Float64Array, radiusMeters = 0.012, centerX = 0): Float64Array {
    const means = new Float64Array(this.layers);
    let count = 0;
    for (const column of this.columns) {
      // The circle sits 6 mm off center, toward the fat cap.
      const distance = Math.hypot(this.columnX(column) - centerX, this.columnY(column) + 0.006);
      if (!this.slab && distance > radiusMeters) continue;
      count++;
      for (let layer = 0; layer < this.layers; layer++) {
        means[layer] += values[layer * this.columnCount + column];
      }
    }
    for (let layer = 0; layer < this.layers; layer++) means[layer] /= count;
    return means;
  }

  /** Current temperature at the center of the steak in °C. */
  centerCelsius(): number {
    const profile = this.profile(this.temperature);
    const heights = this.layerCenterMeters;
    const middle = this.thicknessMeters / 2;
    let layer = 0;
    while (layer < heights.length - 2 && heights[layer + 1] < middle) layer++;
    const t = Math.min(
      1,
      Math.max(0, (middle - heights[layer]) / (heights[layer + 1] - heights[layer])),
    );
    return profile[layer] + (profile[layer + 1] - profile[layer]) * t;
  }

  /** Thickness of the gray band in meters: both sides together, crust included. */
  grayBandMeters(): number {
    const peaks = this.profile(this.peakTemperature);
    let thickness = 0;
    for (let layer = 0; layer < this.layers; layer++) {
      if (peaks[layer] > GRAY_BAND_CELSIUS) thickness += this.layerThicknessMeters[layer];
    }
    return thickness;
  }

  /** Height of a layer boundary, for `u` from 0 to 1 through the thickness. */
  private layerBoundary(u: number, grading: number): number {
    if (grading < 1e-3) return u * this.thicknessMeters;
    return this.thicknessMeters * 0.5 * (1 + Math.tanh(grading * (2 * u - 1)) / Math.tanh(grading));
  }

  /** Finds by bisection the grading that gives the first layer the requested thickness. */
  private findLayerGrading(firstLayerMeters: number): number {
    let low = 0.001;
    let high = 6;
    for (let i = 0; i < 60; i++) {
      const middle = (low + high) / 2;
      if (this.layerBoundary(1 / this.layers, middle) > firstLayerMeters) low = middle;
      else high = middle;
    }
    return (low + high) / 2;
  }

  /** Samples the shape on 3 × 3 points per column and sets up fat, contact, and water. */
  private fillColumns(): void {
    for (let j = 0; j < this.columnsY; j++) {
      for (let i = 0; i < this.columnsX; i++) {
        const column = j * this.columnsX + i;
        if (this.slab) {
          this.inside[column] = 1;
          this.contact[0][column] = 1;
          this.contact[1][column] = 1;
        } else {
          let contactBottom = 0;
          let contactTop = 0;
          let fat = 0;
          let pointsInside = 0;
          for (let a = 0; a < 3; a++) {
            for (let b = 0; b < 3; b++) {
              const x = (i + (a + 0.5) / 3) * this.cellLengthMeters - this.lengthMeters / 2;
              const y = (j + (b + 0.5) / 3) * this.cellWidthMeters - this.widthMeters / 2;
              if (edgeDistance(x, y) > 0) pointsInside++;
              contactBottom += contactFactor(x, y, 0);
              contactTop += contactFactor(x, y, 1);
              fat += fatFraction(x, y);
            }
          }
          this.inside[column] = pointsInside >= 5 ? 1 : 0;
          this.contact[0][column] = contactBottom / 9;
          this.contact[1][column] = contactTop / 9;
          this.fat[column] = this.inside[column] ? fat / 9 : 0;
        }
        this.initialWater[column] =
          TUNED.waterDensity * (1 - this.fat[column]) + TUNED.fatWaterDensity * this.fat[column];
        for (let layer = 0; layer < this.layers; layer++) {
          this.water[layer * this.columnCount + column] = this.initialWater[column];
        }
        if (this.inside[column]) this.columns.push(column);
      }
    }
  }

  /** Volumetric heat capacity of a column without its water, in J/m³K. */
  private dryHeatCapacity(column: number): number {
    const fat = this.fat[column];
    return (
      TUNED.proteinDensity * SOURCED.proteinSpecificHeat * (1 - fat) +
      TUNED.fatDensity * TUNED.fatSpecificHeat * fat
    );
  }

  /** Updates conductivity and heat capacity, which fall as a cell dries. */
  private updateProperties(): void {
    const { conductivity, heatCapacity, water, initialWater } = this;
    if (this.constantProperties) {
      conductivity.fill(this.constantProperties.conductivity);
      heatCapacity.fill(this.constantProperties.volumetricHeatCapacity);
      return;
    }
    for (const column of this.columns) {
      const fat = this.fat[column];
      const moistConductivity =
        SOURCED.alongFiberConductivity * (1 - fat) + TUNED.fatConductivity * fat;
      const dryCapacity = this.dryHeatCapacity(column);
      for (let layer = 0; layer < this.layers; layer++) {
        const cell = layer * this.columnCount + column;
        const moisture = water[cell] / initialWater[column];
        conductivity[cell] =
          TUNED.dryConductivity + (moistConductivity - TUNED.dryConductivity) * moisture;
        heatCapacity[cell] = dryCapacity + water[cell] * SOURCED.waterSpecificHeat;
      }
    }
  }

  /** Estimates the longest stable explicit time step from the thinnest layers. */
  private findMaxStep(): number {
    const capacity = this.constantProperties?.volumetricHeatCapacity ?? 2.0e6;
    const conductivity = this.constantProperties?.conductivity ?? 0.5;
    const thickness = this.layerThicknessMeters;
    const last = this.layers - 1;
    let shortest = 1e9;
    for (let layer = 0; layer <= last; layer++) {
      const own = thickness[layer];
      const toLower = layer ? (own + thickness[layer - 1]) / 2 : 1e9;
      const toUpper = layer < last ? (own + thickness[layer + 1]) / 2 : 1e9;
      const surface =
        layer === 0 || layer === last
          ? 1 / (1 / (this.panContactCoefficient * 1.4) + own / 2 / conductivity)
          : 0;
      const exchange =
        (conductivity / toLower + conductivity / toUpper + surface) / own +
        (2 * conductivity) / this.cellLengthMeters ** 2 +
        (2 * conductivity) / this.cellWidthMeters ** 2;
      shortest = Math.min(shortest, capacity / exchange);
    }
    return shortest * 0.8;
  }

  private conductInside(dt: number): void {
    const { temperature, pendingJoules, conductivity, inside, columnCount, columnsX, layers } =
      this;
    const dx = this.cellLengthMeters;
    const dy = this.cellWidthMeters;
    const dz = this.layerThicknessMeters;
    const cellArea = dx * dy;
    // `conductivity` holds the value along the fibers, which run through the thickness.
    const acrossRatio = this.constantProperties
      ? 1
      : SOURCED.acrossFiberConductivity / SOURCED.alongFiberConductivity;

    for (const column of this.columns) {
      const hasRight = (column % columnsX) + 1 < columnsX && inside[column + 1];
      const hasBelow = column + columnsX < columnCount && inside[column + columnsX];
      for (let layer = 0, cell = column; layer < layers; layer++, cell += columnCount) {
        if (layer + 1 < layers) {
          const above = cell + columnCount;
          const flow =
            (dt * cellArea * (temperature[cell] - temperature[above])) /
            (dz[layer] / 2 / conductivity[cell] + dz[layer + 1] / 2 / conductivity[above]);
          pendingJoules[cell] -= flow;
          pendingJoules[above] += flow;
        }
        if (hasRight) {
          const right = cell + 1;
          const flow =
            (((dt * acrossRatio * dy * dz[layer]) / dx) *
              (temperature[cell] - temperature[right]) *
              2 *
              conductivity[cell] *
              conductivity[right]) /
            (conductivity[cell] + conductivity[right]);
          pendingJoules[cell] -= flow;
          pendingJoules[right] += flow;
        }
        if (hasBelow) {
          const below = cell + columnsX;
          const flow =
            (((dt * acrossRatio * dx * dz[layer]) / dy) *
              (temperature[cell] - temperature[below]) *
              2 *
              conductivity[cell] *
              conductivity[below]) /
            (conductivity[cell] + conductivity[below]);
          pendingJoules[cell] -= flow;
          pendingJoules[below] += flow;
        }
      }
    }
  }

  /** Exchanges heat at every outer face. Returns the water that evaporated there, in kg. */
  private exchangeAtFaces(dt: number, surroundings: SteakSurroundings): number {
    const { temperature, pendingJoules, conductivity, columnCount, layers, totals } = this;
    const { pan, plateCelsius, board, bastingCelsius } = surroundings;
    const dz = this.layerThicknessMeters;
    const cellArea = this.cellLengthMeters * this.cellWidthMeters;
    const airCelsius = surroundings.airCelsius ?? TUNED.airCelsius;
    const bottomLayer = this.flipped ? layers - 1 : 0;
    const topLayer = layers - 1 - bottomLayer;
    const contact = this.contact[this.flipped ? 1 : 0];
    let vaporKg = 0;

    for (const column of this.columns) {
      const bottom = bottomLayer * columnCount + column;
      const top = topLayer * columnCount + column;

      const hotCelsius = pan ? pan.temperature[this.panCells[column]] : plateCelsius;
      if (hotCelsius !== undefined) {
        const coefficient =
          this.panContactCoefficient * contact[column] +
          (this.slab ? 0 : TUNED.steamGapCoefficient);
        const flow =
          (dt * cellArea * (hotCelsius - temperature[bottom])) /
          (1 / coefficient + dz[bottomLayer] / 2 / conductivity[bottom]);
        pendingJoules[bottom] += flow;
        totals.panJoules += flow;
        if (pan) pan.pendingJoules[this.panCells[column]] -= flow;
      } else if (board) {
        const flow =
          (dt * cellArea * (board.celsius - temperature[bottom])) /
          (1 / board.coefficient + dz[bottomLayer] / 2 / conductivity[bottom]);
        pendingJoules[bottom] += flow;
        totals.airJoules += flow;
      } else {
        vaporKg += this.exchangeWithAir(dt, column, bottomLayer, cellArea, airCelsius);
      }

      const coverage = this.bastingCoverage[column];
      if (coverage > 0.001 && bastingCelsius !== undefined) {
        const flow =
          (coverage * dt * cellArea * (bastingCelsius - temperature[top])) /
          (1 / TUNED.bastingCoefficient + dz[topLayer] / 2 / conductivity[top]);
        pendingJoules[top] += flow;
        totals.bastingJoules += flow;
      }
      const bareArea = cellArea * (1 - Math.min(1, coverage));
      vaporKg += this.exchangeWithAir(dt, column, topLayer, bareArea, airCelsius);

      // Tuned: the air beside a steak in the pan is at 55 °C.
      if (!this.slab) this.exchangeAtSides(dt, column, pan ? 55 : airCelsius);
    }
    return vaporKg;
  }

  /**
   * Cools one outer cell by convection, radiation, and evaporation. Returns the water that
   * evaporated, in kg.
   */
  private exchangeWithAir(
    dt: number,
    column: number,
    layer: number,
    area: number,
    airCelsius: number,
  ): number {
    const { temperature, pendingJoules, conductivity, water, totals } = this;
    const cell = layer * this.columnCount + column;
    const thickness = this.layerThicknessMeters[layer];
    const coefficient =
      this.airCoefficient ??
      TUNED.airConvection +
        TUNED.meatEmissivity * radiationCoefficient(temperature[cell], airCelsius);
    const surfaceCelsius =
      temperature[cell] +
      ((airCelsius - temperature[cell]) * coefficient) /
        (coefficient + (2 * conductivity[cell]) / thickness);
    const lost = coefficient * area * (surfaceCelsius - airCelsius) * dt;
    pendingJoules[cell] -= lost;
    totals.airJoules -= lost;
    if (!this.evaporation || this.airCoefficient !== undefined) return 0;

    // Mass transfer follows heat transfer (Lewis relation), with an air density of 1.15 kg/m³, a
    // specific heat of 1006 J/kgK, and a factor of 1.1.
    const transferCoefficient = (TUNED.airConvection / (1.15 * 1006)) * 1.1;
    const initialWater = this.initialWater[column];
    const moisture = water[cell] / initialWater;
    const volume = this.cellLengthMeters * this.cellWidthMeters * thickness;
    const drive = Math.max(
      0,
      saturatedVaporDensity(surfaceCelsius) * Math.min(1, moisture * 1.3) - TUNED.airVaporDensity,
    );
    const available =
      Math.max(0, water[cell] - TUNED.residualWaterFraction * initialWater) * volume * 0.5;
    const vaporKg = Math.min(transferCoefficient * drive * area * dt, available);
    const joules =
      vaporKg * (SOURCED.waterSpecificHeat * temperature[cell] + SOURCED.vaporizationHeat);
    water[cell] -= vaporKg / volume;
    pendingJoules[cell] -= joules;
    totals.waterJoules -= joules;
    return vaporKg;
  }

  private exchangeAtSides(dt: number, column: number, airCelsius: number): void {
    const { temperature, pendingJoules, inside, columnCount, columnsX, totals } = this;
    const dx = this.cellLengthMeters;
    const dy = this.cellWidthMeters;
    const i = column % columnsX;
    let exposedWidth = 0;
    if (i === 0 || !inside[column - 1]) exposedWidth += dy;
    if (i === columnsX - 1 || !inside[column + 1]) exposedWidth += dy;
    if (column < columnsX || !inside[column - columnsX]) exposedWidth += dx;
    if (column + columnsX >= columnCount || !inside[column + columnsX]) exposedWidth += dx;
    if (!exposedWidth) return;

    // Tuned: 20 W/m²K over 80 percent of the stepped grid outline.
    for (let layer = 0, cell = column; layer < this.layers; layer++, cell += columnCount) {
      const lost =
        20 *
        exposedWidth *
        0.8 *
        this.layerThicknessMeters[layer] *
        (temperature[cell] - airCelsius) *
        dt;
      pendingJoules[cell] -= lost;
      totals.airJoules -= lost;
    }
  }

  /**
   * Turns the collected heat into temperature. A cell with water stays at 100 °C or below: the
   * extra heat evaporates the water instead. Warm protein also releases juice.
   */
  private settle(dt: number, surfaceVaporKg: number): void {
    const { temperature, peakTemperature, pendingJoules, heatCapacity, water, totals } = this;
    const cellArea = this.cellLengthMeters * this.cellWidthMeters;
    const waterHeat = SOURCED.waterSpecificHeat;
    let vaporKg = surfaceVaporKg;
    let juiceKg = 0;

    for (const column of this.columns) {
      const initialWater = this.initialWater[column];
      const residualWater = initialWater * TUNED.residualWaterFraction;
      const dryCapacity = this.dryHeatCapacity(column);
      for (let layer = 0, cell = column; layer < this.layers; layer++, cell += this.columnCount) {
        const volume = cellArea * this.layerThicknessMeters[layer];
        let energy = temperature[cell] * heatCapacity[cell] + pendingJoules[cell] / volume;
        if (this.constantProperties) {
          temperature[cell] = energy / this.constantProperties.volumetricHeatCapacity;
        } else {
          let capacity = dryCapacity + water[cell] * waterHeat;
          let celsius = energy / capacity;
          if (this.evaporation && celsius > BOILING_CELSIUS && water[cell] > residualWater) {
            const boiled = Math.min(
              water[cell] - residualWater,
              (energy - BOILING_CELSIUS * capacity) / SOURCED.vaporizationHeat,
            );
            const joules = boiled * (BOILING_CELSIUS * waterHeat + SOURCED.vaporizationHeat);
            energy -= joules;
            water[cell] -= boiled;
            vaporKg += boiled * volume;
            totals.waterJoules -= joules * volume;
            capacity = dryCapacity + water[cell] * waterHeat;
            celsius = energy / capacity;
          }
          if (this.seepage && celsius > 45) {
            // Denatured protein holds up to 40 percent less water, half of that by 63 °C.
            const held = initialWater * (1 - 0.4 / (1 + Math.exp(-(celsius - 63) / 5.5)));
            if (water[cell] > held) {
              const released = ((water[cell] - held) * dt) / TUNED.seepageSeconds;
              water[cell] -= released;
              juiceKg += released * volume;
              totals.waterJoules -= released * volume * waterHeat * celsius;
            }
          }
          temperature[cell] = celsius;
          heatCapacity[cell] = dryCapacity + water[cell] * waterHeat;
        }
        if (temperature[cell] > peakTemperature[cell]) peakTemperature[cell] = temperature[cell];
      }
    }
    totals.evaporatedKg += vaporKg;
    totals.seepedKg += juiceKg;
    this.uncollectedJuiceKg += juiceKg;
    this.evaporationRate = vaporKg / dt;
  }
}
