import { arrange, type BandEvent, type BandStyle } from "./arrange";
import { TICKS_PER_PULSE } from "./score";

export interface BandMix {
  guide: "always" | "alternate" | "off";
  bass: boolean;
  drums: boolean;
}

export interface BandOptions {
  style: BandStyle;
  mix: BandMix;
  meter: "4/4" | "12/8";
  roots: number[];
  countIn: boolean;
  length: "all" | "pair" | "one";
}

export interface BandCue {
  pass: number;
  pulse: number;
  count: number;
  guide: boolean;
  style: BandStyle;
}

export type BandChord = { notes: number[]; beats: number; root: number };

export function guidePlays(guide: BandMix["guide"], pass: number) {
  return guide === "always" || (guide === "alternate" && pass % 2 === 0);
}

// A selected chord is the downbeat of the passage. A two-change drill may
// cross the loop seam. Never infer a root from a newly inverted guitar shape.
export function passage(notes: number[][], beats: number[] | undefined, start: number, options: BandOptions) {
  const size = options.length === "one" ? 1 : options.length === "pair" ? Math.min(2, notes.length) : notes.length;
  return Array.from({ length: size }, (_, i) => {
    const index = (start + i) % notes.length;
    return { notes: notes[index], root: options.roots[index], beats: beats?.[index] ?? 4 };
  });
}

const EPS = 1e-7;
type Arrangement = { style: BandStyle; events: BandEvent[] };

/** One repeating musical phrase. All positions are relative to its first downbeat. */
export class Band {
  readonly pulses: number;
  private current: Arrangement;
  private change: { pulse: number; arrangement: Arrangement } | null = null;
  private through = -Infinity;
  mix: BandMix;

  constructor(readonly chords: BandChord[], private readonly options: BandOptions) {
    if (!chords.length) throw new RangeError("Choose at least one chord for the band.");
    this.pulses = chords.reduce((sum, chord) => sum + chord.beats, 0);
    this.mix = options.mix;
    this.current = this.write(options.style);
  }

  private write(style: BandStyle): Arrangement {
    return { style, events: arrange(this.chords, style, this.options.meter) };
  }

  /** Rewind the short lookahead only after its pending Web Audio nodes were cancelled. */
  invalidate(pulse: number) {
    this.through = pulse * TICKS_PER_PULSE;
  }

  setStyle(style: BandStyle, pulse: number) {
    this.advance(pulse);
    if (style === this.current.style) { this.change = null; return; }
    // Mixer toggles resend the selected feel while it waits for the next bar.
    if (style === this.change?.arrangement.style) return;
    const local = pulse % this.pulses;
    // A partial final bar in a custom loop is followed by a fresh downbeat.
    const next = pulse < 0 ? 0 : pulse - local + Math.min(this.pulses, 4 * (Math.floor(local / 4) + 1));
    this.change = { pulse: next, arrangement: this.write(style) };
  }

  private advance(pulse: number) {
    if (this.change && pulse >= this.change.pulse) {
      this.current = this.change.arrangement;
      this.change = null;
    }
  }

  cue(pulse: number): BandCue {
    this.advance(pulse);
    const at = Math.floor(Math.max(0, pulse) + 1e-9);
    const pass = Math.floor(at / this.pulses);
    return {
      pass, pulse: at % this.pulses, count: this.options.countIn && pulse < -1e-9
        ? Math.max(1, Math.min(4, 5 - Math.ceil(-pulse - 1e-9))) : 0,
      guide: guidePlays(this.mix.guide, pass),
      style: this.current.style,
    };
  }

  /** Schedule a bounded window. A stalled tab skips old events, including whole missed loops. */
  schedule(now: number, ahead: number, play: (event: BandEvent, pulse: number, style: BandStyle) => void) {
    const end = ahead * TICKS_PER_PULSE;
    if (end < 0 || end <= this.through) return;
    const from = Math.max(0, now * TICKS_PER_PULSE);
    const length = this.pulses * TICKS_PER_PULSE;
    const firstPass = Math.floor(from / length);
    for (let pass = firstPass; pass * length <= end + EPS; pass++) {
      const base = pass * length;
      const boundary = this.change ? this.change.pulse * TICKS_PER_PULSE : Infinity;
      const visit = (arrangement: Arrangement, start: number, stop: number) => {
        for (const event of arrangement.events) {
          const tick = base + event.tick;
          if (tick > end + EPS || tick >= stop) break;
          if (tick < start || tick < from - EPS || tick <= this.through + EPS) continue;
          if (event.part === "guitar" ? !guidePlays(this.mix.guide, pass) : !this.mix[event.part]) continue;
          play(event, tick / TICKS_PER_PULSE, arrangement.style);
        }
      };
      visit(this.current, 0, boundary);
      if (this.change) visit(this.change.arrangement, boundary, Infinity);
    }
    this.through = end;
  }
}
