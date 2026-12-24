// Physical values in SI units, temperatures in °C. README.md lists the sources in full.

/** Values taken from a source. */
export const SOURCED = {
  /** Conductivity across the muscle fibers, W/mK (AlShehadeh et al., parameter table). */
  acrossFiberConductivity: 0.404,
  /**
   * Conductivity along the muscle fibers, W/mK (same table). The butcher cuts across the grain,
   * so this is the thickness direction.
   */
  alongFiberConductivity: 0.5,
  /** Specific heat of solid protein, J/kgK (same table). */
  proteinSpecificHeat: 2008,
  /** Specific heat of water, J/kgK (same table). */
  waterSpecificHeat: 4178,
  /** Heat of vaporization of water, J/kg (same table). */
  vaporizationHeat: 2.257e6,
  /** Contact coefficient from meat to pan, W/m²K (Zorrilla and Singh, cited by Thiffeault). */
  panContactCoefficient: 900,
  /** Activation energy of browning, J/mol (measured for dough, adapted to meat). */
  browningActivationEnergy: 65900,
} as const;

/** Values chosen for this simulation, not measured. */
export const TUNED = {
  /** Initial density of solids and of water in lean meat, kg/m³. */
  proteinDensity: 300,
  waterDensity: 750,
  /** Share of the initial water that never evaporates. */
  residualWaterFraction: 0.04,
  /** Conductivity of dry crust and of fat, W/mK. */
  dryConductivity: 0.24,
  fatConductivity: 0.2,
  /** Density of fat, kg/m³, its specific heat, J/kgK, and the water it holds, kg/m³. */
  fatDensity: 930,
  fatSpecificHeat: 2300,
  fatWaterDensity: 110,
  /** Convection coefficient of still air, W/m²K, and emissivity of the meat. */
  airConvection: 11,
  meatEmissivity: 0.92,
  /** Coefficient from basting butter to meat, W/m²K. */
  bastingCoefficient: 380,
  /** Coefficient of the thin steam gap where the meat does not touch the pan, W/m²K. */
  steamGapCoefficient: 25,
  /** Browning rate at 150 °C, 1/s. */
  browningRateAt150Celsius: 1 / 150,
  /** Time scale for released juice to seep out, s. */
  seepageSeconds: 800,
  /** Temperature of the kitchen air, °C, and the water vapor it holds, kg/m³. */
  airCelsius: 24,
  airVaporDensity: 0.01,
  /** Heat that reaches the pan with the burner fully open, W. */
  peakBurnerWatts: 1900,
} as const;

/** Universal gas constant, J/mol K. */
export const GAS_CONSTANT = 8.314;
/** Stefan-Boltzmann constant, W/m²K⁴. */
const STEFAN_BOLTZMANN = 5.67e-8;
const KELVIN_OFFSET = 273.15;

/** Converts °C to K. */
export function toKelvin(celsius: number): number {
  return celsius + KELVIN_OFFSET;
}

/** Density of saturated water vapor in kg/m³ (Magnus formula and the ideal gas law). */
export function saturatedVaporDensity(celsius: number): number {
  const t = Math.min(celsius, 100);
  return (610.94 * Math.exp((17.625 * t) / (t + 243.04))) / (461.5 * toKelvin(t));
}

/** Radiation between two black surfaces, written as a heat transfer coefficient in W/m²K. */
export function radiationCoefficient(surfaceCelsius: number, surroundingsCelsius: number): number {
  const a = toKelvin(surfaceCelsius);
  const b = toKelvin(surroundingsCelsius);
  return STEFAN_BOLTZMANN * (a * a + b * b) * (a + b);
}
