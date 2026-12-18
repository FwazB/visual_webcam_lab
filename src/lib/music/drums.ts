export type Drum = "kick" | "snare" | "hat";

const TAU = 2 * Math.PI;

/** A repeatable strand of band-limited noise for the drum head, wires or metal. */
function noiseBand(sampleRate: number, low: number, high: number) {
  const lowMix = 1 - Math.exp(-TAU * low / sampleRate);
  const highMix = 1 - Math.exp(-TAU * high / sampleRate);
  let seed = 0x37bc41d9;
  let bass = 0, treble = 0;
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const white = seed / 0x80000000 - 1;
    bass += lowMix * (white - bass);
    treble += highMix * (white - bass - treble);
    return treble;
  };
}

function kick(out: Float32Array, rate: number, soft: boolean) {
  const beater = noiseBand(rate, 550, soft ? 1300 : 2600);
  let phase = 0, drop = soft ? 56 : 84, body = soft ? 0.48 : 0.64, strike = soft ? 0.10 : 0.21;
  const sweep = Math.exp(-1 / (rate * 0.026));
  const decay = Math.exp(-1 / (rate * 0.073));
  const strikeDecay = Math.exp(-1 / (rate * 0.010));
  for (let i = 0; i < out.length; i++) {
    // Upper head modes keep the thump audible through small speakers.
    out[i] = body * (Math.sin(phase) + 0.23 * Math.sin(phase * 2.04) + 0.11 * Math.sin(phase * 3.12))
      + strike * beater();
    phase += TAU * (54 + drop) / rate;
    drop *= sweep;
    body *= decay;
    strike *= strikeDecay;
  }
}

function snare(out: Float32Array, rate: number, soft: boolean) {
  const wires = noiseBand(rate, soft ? 440 : 850, soft ? 4100 : 8200);
  let head = soft ? 0.17 : 0.31, rattle = soft ? 0.28 : 0.57;
  const headDecay = Math.exp(-1 / (rate * 0.035));
  const wireDecay = Math.exp(-1 / (rate * (soft ? 0.061 : 0.043)));
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    out[i] = head * (Math.sin(TAU * 183 * t) + 0.44 * Math.sin(TAU * 327 * t)) + rattle * wires();
    head *= headDecay;
    rattle *= wireDecay;
  }
}

function hat(out: Float32Array, rate: number, soft: boolean) {
  const hiss = noiseBand(rate, soft ? 2400 : 3600, soft ? 6800 : 11000);
  let wash = soft ? 0.17 : 0.29, metal = soft ? 0.021 : 0.042;
  const washDecay = Math.exp(-1 / (rate * (soft ? 0.021 : 0.030)));
  const metalDecay = Math.exp(-1 / (rate * 0.013));
  const partial = Math.min(soft ? 2850 : 3550, rate * 0.20);
  for (let i = 0; i < out.length; i++) {
    const p = TAU * partial * i / rate;
    out[i] = wash * hiss() + metal * (Math.sin(p) + 0.68 * Math.sin(1.47 * p) + 0.44 * Math.sin(2.13 * p));
    wash *= washDecay;
    metal *= metalDecay;
  }
}

/** Render a mono one-shot at the playback context's sample rate. */
export function renderDrum(drum: Drum, sampleRate: number, soft = false): Float32Array<ArrayBuffer> {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) throw new RangeError("Expected a positive sample rate");
  const duration = { kick: 0.51, snare: 0.38, hat: 0.21 }[drum];
  const out = new Float32Array(Math.ceil(duration * sampleRate));
  const render = { kick, snare, hat }[drum];
  render(out, sampleRate, soft);

  // Remove subsonic bias and taper both edges, including a gentler soft attack.
  const bassMix = 1 - Math.exp(-TAU * 18 / sampleRate);
  const attack = Math.max(1, sampleRate * (soft ? 0.0035 : 0.0012));
  const release = Math.max(1, sampleRate * 0.009);
  let bass = 0;
  for (let i = 0; i < out.length; i++) {
    const sample = out[i] * Math.min(1, i / attack);
    bass += bassMix * (sample - bass);
    out[i] = (sample - bass) * Math.min(1, (out.length - 1 - i) / release);
  }
  return out;
}
