import { midiToHz } from "@/lib/instrument/pitch";

export type BiotronEvent =
  | { type: "on" | "off"; channel: number; note: number; velocity: number }
  | { type: "intensity"; channel: number; value: number }
  | { type: "bend"; channel: number; value: number }
  | { type: "panic"; channel: number };

/** Web MIDI supplies one complete message. Keep channel numbers one-based throughout Studio. */
export function parseBiotronMessage(data: ArrayLike<number>): BiotronEvent | null {
  if (data.length !== 3) return null;
  const status = data[0], a = data[1], b = data[2];
  if (!Number.isInteger(status) || status < 0x80 || status >= 0xf0 ||
    !Number.isInteger(a) || a < 0 || a > 127 || !Number.isInteger(b) || b < 0 || b > 127) return null;
  const channel = (status & 0x0f) + 1;
  switch (status & 0xf0) {
    case 0x80:
    case 0x90:
      return { type: status >= 0x90 && b > 0 ? "on" : "off", channel, note: a, velocity: b };
    case 0xb0:
      if (a === 90) return { type: "intensity", channel, value: b };
      if (a === 120 || a === 123) return { type: "panic", channel };
      return null;
    case 0xe0:
      return { type: "bend", channel, value: (b << 7) + a - 8192 };
    default:
      return null;
  }
}

// Harmonic amplitudes start at DC. Contour offsets the filter in cents at
// attack, then settles toward the cutoff controlled by the plant's CC90.
const PATCHES = {
  bloom: {
    harmonics: [0, 1, 0.46, 0.24, 0.16, 0.09, 0.06, 0.04],
    contour: -1200, attack: 0.055, decay: 0.4, sustain: 0.78, release: 0.18,
  },
  pluck: {
    harmonics: [0, 1, 0.62, 0.19, -0.12, -0.24, -0.17, 0.03, 0.1, 0.11],
    contour: 1200, attack: 0.003, decay: 0.23, sustain: 0, release: 0.055,
  },
  glass: {
    harmonics: [0, 1, 0.04, 0.38, 0, 0.23, 0, 0.02, 0.13, 0, 0, 0.08],
    contour: 650, attack: 0.009, decay: 0.68, sustain: 0, release: 0.23,
  },
};
export type BiotronVoice = keyof typeof PATCHES;

interface Note {
  channel: number;
  note: number;
  osc: OscillatorNode;
  filter: BiquadFilterNode;
  env: GainNode;
  attackEnd: number;
  end: number;
  release: number;
  held: boolean;
}

const MAX_NOTES = 8; // Includes release tails, each peaking at 0.11 before master gain.

/** A local instrument. Studio owns the context and routes its output to monitoring and recording. */
export class BiotronSynth {
  private readonly output: GainNode;
  private readonly notes = new Set<Note>();
  private readonly waves = new Map<BiotronVoice, PeriodicWave>();
  private readonly bends = new Map<number, number>();
  private readonly intensities = new Map<number, number>();
  private voice: BiotronVoice = "bloom";
  private disposed = false;

  constructor(private readonly ctx: AudioContext, destination: AudioNode) {
    this.output = ctx.createGain();
    this.output.gain.value = 0.7;
    this.output.connect(destination);
  }

  setVoice(voice: BiotronVoice): void {
    this.voice = voice;
  }

  setLevel(level: number): void {
    if (this.disposed || !Number.isFinite(level)) return;
    this.output.gain.setTargetAtTime(Math.min(1, Math.max(0, level)), this.ctx.currentTime, 0.012);
  }

  handle(event: BiotronEvent): void {
    if (this.disposed || this.ctx.state === "closed") return;
    const { channel } = event;
    const now = this.ctx.currentTime;
    if (event.type === "panic") {
      this.panic(channel);
      return;
    }
    if (event.type === "intensity") this.intensities.set(channel, event.value);
    if (event.type === "bend") this.bends.set(channel, 200 * event.value / (event.value < 0 ? 8192 : 8191));

    for (const n of this.notes) {
      if (n.channel !== channel) continue;
      if (event.type === "intensity") {
        n.filter.frequency.setTargetAtTime(this.cutoff(channel, n.note), now, 0.025);
      } else if (event.type === "bend") {
        n.osc.detune.setTargetAtTime(this.bends.get(channel)!, now, 0.012);
      } else if (n.held && n.note === event.note) {
        // A retrigger also releases the previous note. Preserve the attack
        // for short on/off pairs delivered within one audio render block.
        n.held = false;
        const at = Math.max(now, n.attackEnd + 0.001);
        const release = event.type === "on" ? 0.01 : n.release;
        n.env.gain.setTargetAtTime(0, at, release);
        n.osc.stop(Math.min(n.end, at + 8 * release));
      }
    }
    if (event.type === "on" && event.velocity > 0 && this.ctx.state === "running") {
      this.start(channel, event.note, event.velocity, now);
    }
  }

  private cutoff(channel: number, note: number): number {
    const intensity = this.intensities.get(channel) ?? 64;
    return Math.min(this.ctx.sampleRate * 0.45, midiToHz(note) * 1.4 * 2 ** (intensity / 40));
  }

  private start(channel: number, note: number, velocity: number, now: number): void {
    if (this.notes.size >= MAX_NOTES) {
      const oldest = [...this.notes];
      this.stop(oldest.find(n => !n.held) ?? oldest[0]);
    }
    const patch = PATCHES[this.voice];
    let wave = this.waves.get(this.voice);
    if (!wave) {
      wave = this.ctx.createPeriodicWave(new Float32Array(patch.harmonics.length), Float32Array.from(patch.harmonics));
      this.waves.set(this.voice, wave);
    }
    const osc = this.ctx.createOscillator();
    osc.setPeriodicWave(wave);
    osc.frequency.value = midiToHz(note);
    osc.detune.value = this.bends.get(channel) ?? 0;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = -3;
    filter.frequency.value = this.cutoff(channel, note);
    filter.detune.setValueAtTime(patch.contour, now);
    filter.detune.setTargetAtTime(0, now, patch.decay);

    const env = this.ctx.createGain();
    const attackEnd = now + patch.attack;
    const peak = 0.11 * Math.sqrt(velocity / 127);
    env.gain.setValueAtTime(0, now);
    env.gain.linearRampToValueAtTime(peak, attackEnd);
    env.gain.setTargetAtTime(peak * patch.sustain, attackEnd, patch.decay);
    // Give even a lost note-off a finite lifetime on the audio clock.
    const end = now + (patch.sustain ? 20 : patch.decay * 9);
    if (patch.sustain) env.gain.setTargetAtTime(0, end - 1, 0.12);
    osc.connect(filter);
    filter.connect(env);
    env.connect(this.output);
    const n = { channel, note, osc, filter, env, attackEnd, end, release: patch.release, held: true };
    this.notes.add(n);
    osc.onended = () => this.disconnect(n);
    osc.start(now);
    osc.stop(end);
  }

  private disconnect(n: Note): void {
    if (!this.notes.delete(n)) return;
    n.osc.onended = null;
    n.osc.disconnect();
    n.filter.disconnect();
    n.env.disconnect();
  }

  private stop(n: Note): void {
    n.osc.stop();
    this.disconnect(n);
  }

  panic(channel?: number): void {
    for (const n of this.notes) if (channel === undefined || n.channel === channel) this.stop(n);
    if (channel === undefined) {
      this.bends.clear();
      this.intensities.clear();
    } else {
      this.bends.delete(channel);
      this.intensities.delete(channel);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.panic();
    this.output.disconnect();
    this.waves.clear();
  }
}
