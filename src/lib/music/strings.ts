import { midiToHz } from "../instrument/pitch";

export type StringArticulation = "open" | "palm" | "dead";
export type PickTone = "soft" | "bright";

const SETTINGS = {
  open: { seconds: 2.85, decay60: 3.65, cutoff: 10800, peak: 0.74 },
  palm: { seconds: 0.55, decay60: 0.71, cutoff: 3750, peak: 0.67 },
  dead: { seconds: 0.16, decay60: 0.09, cutoff: 1950, peak: 0.50 },
} as const;

/** Deterministic dry mono pluck. The caller can reuse a buffer across velocities and strums. */
export function renderString(
  midi: number,
  sampleRate: number,
  articulation: StringArticulation,
  pick: PickTone = "soft",
): Float32Array<ArrayBuffer> {
  const hz = midiToHz(midi);
  if (!Number.isFinite(midi) || midi < 0 || midi > 127 || !Number.isInteger(sampleRate)
      || sampleRate < 8000 || sampleRate > 384000 || hz >= sampleRate / 2) {
    throw new RangeError("The note must be a MIDI pitch representable at this sample rate.");
  }
  const settings = SETTINGS[articulation];
  const bright = pick === "bright";
  const dead = articulation === "dead";
  const samples = new Float32Array(Math.round(sampleRate * settings.seconds));
  const omega = 2 * Math.PI * hz / sampleRate;

  // The one-pole loss filter adds a frequency-dependent phase delay. Remove its
  // delay at the fundamental, then realize the remaining fraction with an all-pass.
  const pole = Math.exp(-2 * Math.PI * settings.cutoff / sampleRate);
  const lossDelay = Math.atan2(pole * Math.sin(omega), 1 - pole * Math.cos(omega)) / omega;
  const delay = sampleRate / hz - lossDelay;
  const length = Math.floor(delay);
  const fraction = delay - length;
  const tangent = Math.tan(omega * 0.5);
  const partial = Math.tan(omega * fraction * 0.5);
  const allPass = (tangent - partial) / (tangent + partial);
  const loopGain = Math.pow(0.001, 1 / (hz * settings.decay60));

  // A displaced string forms a triangle, whose peak sets the pick-position
  // harmonic notches. A little band-limited roughness gives the release a bite.
  const line = new Float32Array(length);
  const pickPosition = bright ? 0.115 : 0.205;
  const roughness = dead ? 1.1 : bright ? 0.30 : 0.17;
  const pickPole = Math.exp(-2 * Math.PI * (bright ? 6100 : 3000) / sampleRate);
  let seed = (Math.round(midi * 100) + (bright ? 2317 : 7207)) >>> 0;
  function noise() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  }
  let filteredNoise = 0;
  let mean = 0;
  for (let i = 0; i < length; i++) {
    const phase = i / length;
    const triangle = phase < pickPosition ? phase / pickPosition : (1 - phase) / (1 - pickPosition);
    filteredNoise = pickPole * filteredNoise + (1 - pickPole) * noise();
    const value = (triangle * 2 - 1) * (dead ? 0.06 : 1) + roughness * filteredNoise;
    line[i] = value;
    mean += value;
  }
  mean /= length;
  for (let i = 0; i < length; i++) line[i] -= mean;

  // A broad, lightly coupled body resonance adds warmth to the direct string.
  const bodyOmega = 2 * Math.PI * (midi < 40 ? 120 : 205) / sampleRate;
  const alpha = Math.sin(bodyOmega) / (2 * 1.15);
  const b0 = alpha / (1 + alpha);
  const a1 = 2 * Math.cos(bodyOmega) / (1 + alpha);
  const a2 = (alpha - 1) / (1 + alpha);
  let input1 = 0, input2 = 0, body1 = 0, body2 = 0;
  let previousFiltered = line[length - 1], previousDelayed = previousFiltered;
  const attackSamples = Math.max(2, Math.round(sampleRate * (dead ? 0.0007 : 0.0018)));
  const fadeSamples = Math.round(sampleRate * (dead ? 0.012 : 0.03));
  const scrapeSamples = Math.round(sampleRate * (dead ? 0.038 : 0.012));
  const scrapeDecay = Math.exp(-6 / scrapeSamples);
  let scrapeLevel = dead ? 0.76 : bright ? 0.15 : 0.07;
  let index = 0, peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const string = line[index];
    const filtered = (1 - pole) * string + pole * previousFiltered;
    const delayed = previousFiltered + allPass * (filtered - previousDelayed);
    previousFiltered = filtered;
    previousDelayed = delayed;
    line[index] = delayed * loopGain;
    if (++index === length) index = 0;

    let input = string;
    if (i < scrapeSamples) {
      filteredNoise = pickPole * filteredNoise + (1 - pickPole) * noise();
      input += filteredNoise * scrapeLevel;
      scrapeLevel *= scrapeDecay;
    }
    const body = b0 * (input - input2) + a1 * body1 + a2 * body2;
    input2 = input1;
    input1 = input;
    body2 = body1;
    body1 = body;
    let value = input + 0.45 * body;
    if (i < attackSamples) value *= i / attackSamples;
    if (i >= samples.length - fadeSamples) value *= (samples.length - 1 - i) / fadeSamples;
    samples[i] = value;
    peak = Math.max(peak, Math.abs(value));
  }

  const gain = settings.peak / Math.max(peak, 1e-6);
  for (let i = 0; i < samples.length; i++) samples[i] *= gain;
  return samples;
}
