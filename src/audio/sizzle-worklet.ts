// Sizzle: every bursting bubble is its own pulse. The number of pulses per second follows the
// evaporation rate. This file runs in the audio thread.

// TypeScript's DOM library does not describe the audio thread.
declare const sampleRate: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, processor: typeof AudioWorkletProcessor): void;

/** Two-pole resonator that turns noise into a pitch at `frequency`. */
class Resonator {
  private previous = 0;
  private beforePrevious = 0;
  private readonly feedback: number;
  private readonly decay: number;
  private readonly radius: number;

  constructor(frequency: number, radius: number) {
    const angle = (2 * Math.PI * frequency) / sampleRate;
    this.radius = radius;
    this.feedback = 2 * radius * Math.cos(angle);
    this.decay = radius * radius;
  }

  process(input: number): number {
    const output =
      input * (1 - this.radius) + this.feedback * this.previous - this.decay * this.beforePrevious;
    this.beforePrevious = this.previous;
    this.previous = output;
    return output;
  }
}

class SizzleProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    const range = { defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' };
    return [
      { name: 'steam', ...range },
      { name: 'foam', ...range },
    ];
  }

  /** Loudness of the small bubbles, single pops, and butter foam. It decays between pulses. */
  private hiss = 0;
  private pop = 0;
  private foam = 0;
  private foamSmoothed = 0;
  private readonly lowHiss = new Resonator(5200, 0.72);
  private readonly highHiss = new Resonator(8600, 0.55);
  private readonly popTone = new Resonator(2300, 0.93);

  process(
    _inputs: Float32Array[][],
    outputs: Float32Array[][],
    parameters: Record<string, Float32Array>,
  ): boolean {
    const channels = outputs[0];
    const steam = parameters.steam[0];
    const foam = parameters.foam[0];
    // Chance of a new pulse in each sample.
    const hissChance = steam > 0.002 ? (90 + 5200 * steam * steam + 500 * steam) / sampleRate : 0;
    const popChance = steam > 0.01 ? (0.4 + 26 * steam) / sampleRate : 0;
    const foamChance = (420 * foam) / sampleRate;

    for (let i = 0; i < channels[0].length; i++) {
      if (Math.random() < hissChance) this.hiss += Math.pow(Math.random(), 3) * 0.9;
      if (Math.random() < popChance) this.pop += 0.5 + Math.random();
      if (Math.random() < foamChance) this.foam += Math.random() * 0.5;
      const noise = Math.random() * 2 - 1;
      this.hiss *= 0.965;
      this.pop *= 0.988;
      this.foam *= 0.99;
      const hiss =
        this.lowHiss.process(noise * this.hiss) + 0.8 * this.highHiss.process(noise * this.hiss);
      const pop = this.popTone.process(noise * this.pop) * 2.2;
      this.foamSmoothed += 0.22 * (noise * this.foam * 0.1 - this.foamSmoothed);
      const sample = Math.tanh((hiss * 0.3 + pop * 0.42 + this.foamSmoothed) * 1.1);
      for (const channel of channels) channel[i] = sample;
    }
    return true;
  }
}

registerProcessor('sizzle', SizzleProcessor);
