import { renderString } from "./strings";
import { renderDrum } from "./drums";
import type { BandEvent, BandStyle } from "./arrange";
import { FEELS } from "./feels";

type Drum = "kick" | "snare" | "hat";
type Sample =
  | { drum: Drum; soft: boolean }
  | { midi: number; articulation: "open" | "palm" | "dead"; pick: "soft" | "bright" };

export interface Attack {
  sample: Sample;
  delay: number;
  level: number;
  duration: number;
}

/** Expand one musical gesture to independently excited strings or a drum hit. */
export function attacks(event: BandEvent, style: BandStyle, seconds: number): Attack[] {
  const v = event.velocity;
  const feel = FEELS[style];
  if (event.part === "drums") {
    const gain = { kick: 0.44, snare: 0.4, hat: 0.58 }[event.drum];
    return [{ sample: { drum: event.drum, soft: feel.softKit }, delay: 0, level: gain * v, duration: seconds }];
  }
  if (event.part === "bass") {
    return [{ sample: { midi: event.midi, articulation: "open", pick: "soft" },
      delay: 0, level: 0.39 * v, duration: seconds }];
  }
  const { articulation } = event;
  const notes = event.direction === "up" ? [...event.notes].reverse() : event.notes;
  const spacing = Math.min(seconds * 0.38 / notes.length, feel.strumMs / 1000);
  const pick = feel.pick === "dynamic" ? (event.direction === "up" || v >= 0.82 ? "bright" : "soft") : feel.pick;
  const gain = (articulation === "dead" ? 0.28 : feel.gain) * v / Math.sqrt(notes.length);
  const hits: Attack[] = notes.map((midi, index) => {
    const delay = index * spacing;
    const level = gain * (1 - 0.035 * index);
    return { sample: { midi, articulation, pick }, delay, level, duration: seconds - delay };
  });
  // A pair of softer reflections leaves space around a picked ambient note.
  // Bound the echoes to that gesture so the next chord and solo pass stay clean.
  if (style === "ambient" && notes.length === 1 && seconds > 0.35) {
    const gap = Math.min(0.42, seconds / 3);
    for (const n of [1, 2]) {
      const delay = n * gap;
      hits.push({ ...hits[0], delay, duration: seconds - delay, level: hits[0].level * 0.36 ** n });
    }
  }
  return hits;
}

export function renderSample(sample: Sample, rate: number) {
  return "drum" in sample ? renderDrum(sample.drum, rate, sample.soft)
    : renderString(sample.midi, rate, sample.articulation, sample.pick);
}

// Cache the dry strings, never an entire recording. Reuse across chord changes
// without holding an AudioContext or a global audio graph open.
export class SampleBank {
  private buffers = new Map<string, AudioBuffer>();
  private frames = 0;

  get(ctx: BaseAudioContext, sample: Sample) {
    const rate = Math.min(ctx.sampleRate, 48000);
    const key = rate + "/" + ("drum" in sample ? sample.drum + "/" + sample.soft
      : sample.midi + "/" + sample.articulation + "/" + sample.pick);
    const cached = this.buffers.get(key);
    if (cached) {
      this.buffers.delete(key);
      this.buffers.set(key, cached);
      return cached;
    }
    const data = renderSample(sample, rate);
    const buffer = ctx.createBuffer(1, data.length, rate);
    buffer.copyToChannel(data, 0);
    this.frames += data.length;
    this.buffers.set(key, buffer);
    // 16 MiB of mono floats, including the various attack and mute choices.
    while (this.frames > 4 * 1024 * 1024) {
      const oldest = this.buffers.keys().next().value!;
      this.frames -= this.buffers.get(oldest)!.length;
      this.buffers.delete(oldest);
    }
    return buffer;
  }
}
