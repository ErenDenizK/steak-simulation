import workletUrl from './sizzle-worklet.ts?worker&url';

const VOLUME = 0.8;
/** Evaporation that gives the loudest sizzle, in g/s. */
const LOUDEST_GRAMS_PER_SECOND = 0.16;

/** Plays the sizzle. Browsers allow sound only after the first gesture, so call `start` then. */
export class SizzlePlayer {
  muted = false;
  private context: AudioContext | null = null;
  private volume: GainNode | null = null;
  private sizzle: AudioWorkletNode | null = null;

  /** Starts the sound, or resumes it if the browser suspended it. */
  async start(): Promise<void> {
    if (this.context) {
      if (this.context.state === 'suspended') await this.context.resume();
      return;
    }
    const context = new AudioContext();
    this.context = context;
    this.volume = context.createGain();
    this.volume.gain.value = this.muted ? 0 : VOLUME;
    this.volume.connect(context.destination);
    try {
      await context.audioWorklet.addModule(workletUrl);
      this.sizzle = new AudioWorkletNode(context, 'sizzle');
      this.sizzle.connect(this.volume);
    } catch (error) {
      console.warn('Could not start the sound.', error);
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (!this.context) return;
    this.volume?.gain.setTargetAtTime(muted ? 0 : VOLUME, this.context.currentTime, 0.05);
  }

  /** Follows the evaporation in g/s and the butter foam from 0 to 1. */
  update(gramsPerSecond: number, foam: number): void {
    if (!this.context || !this.sizzle) return;
    const steam = Math.min(1, Math.max(0, gramsPerSecond / LOUDEST_GRAMS_PER_SECOND));
    const now = this.context.currentTime;
    this.sizzle.parameters.get('steam')?.setTargetAtTime(steam, now, 0.06);
    this.sizzle.parameters.get('foam')?.setTargetAtTime(foam, now, 0.1);
  }
}
