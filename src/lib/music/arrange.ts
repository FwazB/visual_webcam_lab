import { TICKS_PER_PULSE } from "./score";

export type BandStyle = "blues" | "neo-soul" | "ambient" | "funk";

type Articulation = "open" | "palm" | "dead";
type Drum = "kick" | "snare" | "hat";
type TimedEvent = { tick: number; duration: number; velocity: number };
export type BandEvent = TimedEvent & (
  | { part: "guitar"; notes: number[]; direction: "up" | "down"; articulation: Articulation }
  | { part: "bass"; midi: number }
  | { part: "drums"; drum: Drum }
);

type Chord = { notes: readonly number[]; root: number; beats: number };
const P = TICKS_PER_PULSE;

/** One pass through the supplied harmony. The drums keep bar time across chord boundaries. */
export function arrange(chords: readonly Chord[], style: BandStyle, meter: "4/4" | "12/8"): BandEvent[] {
  const events: BandEvent[] = [];
  const triplets = meter === "12/8" || style === "blues";
  const offbeat = triplets ? 2 * P / 3 : P / 2;
  const early = triplets ? P / 3 : P / 4;
  const late = triplets ? offbeat : 3 * P / 4;
  let start = 0;
  for (const chord of chords) {
    const end = start + chord.beats * P;
    if (!Number.isSafeInteger(chord.beats) || chord.beats < 1 || !Number.isSafeInteger(end)
      || !Number.isInteger(chord.root) || chord.root < 0 || chord.root > 11
      || chord.notes.some(note => !Number.isInteger(note) || note < 0 || note > 127)) {
      throw new RangeError("A band chord needs whole pulses, a pitch-class root and valid MIDI notes.");
    }
    const notes = [...chord.notes].sort((a, b) => a - b);
    const top = notes.slice(-3);
    const bassRoot = 28 + (chord.root - 4 + 12) % 12; // E1 through D♯2.
    const bassFifth = notes.some(note => note % 12 === (chord.root + 7) % 12) ? bassRoot + 7 : bassRoot;

    for (let tick = start; tick < end; tick += P) {
      const pulse = tick / P;
      const beat = pulse % 4; // Zero-based in the drum pattern.
      const downbeat = beat === 0;
      const backbeat = beat === 1 || beat === 3;
      const change = tick === start;

      function timing(offset: number, length: number, velocity: number): TimedEvent {
        return { tick: tick + offset, duration: Math.min(length, end - tick - offset), velocity };
      }
      function guitar(offset: number, length: number, velocity: number, pitches: number[],
        articulation: Articulation = "open", direction: "up" | "down" = "down") {
        if (pitches.length) events.push({ ...timing(offset, length, velocity),
          part: "guitar", notes: [...pitches], direction, articulation });
      }
      function bass(offset: number, length: number, velocity: number, midi: number) {
        events.push({ ...timing(offset, length, velocity), part: "bass", midi });
      }
      function drum(offset: number, drum: Drum, velocity: number) {
        events.push({ ...timing(offset, drum === "kick" ? P / 3 : P / 6, velocity), part: "drums", drum });
      }

      switch (style) {
        case "blues":
          if (change || downbeat) guitar(0, P, 0.82, notes);
          else if (beat === 2) guitar(0, offbeat, 0.66, notes, "palm");
          if (backbeat) guitar(offbeat, P / 3, 0.53, top, "open", "up");
          if (change || downbeat) bass(0, P, 0.84, bassRoot);
          else if (beat === 2) bass(0, offbeat, 0.72, bassFifth);
          drum(0, backbeat ? "snare" : "kick", downbeat ? 0.86 : 0.72);
          drum(0, "hat", 0.47);
          drum(offbeat, "hat", 0.31);
          break;
        case "neo-soul":
          if (change || downbeat) guitar(0, P, 0.72, notes);
          if (beat === 1) guitar(offbeat, P, 0.67, top, "open", "up");
          if (beat === 3) guitar(late, P / 4, 0.52, top, "palm", "up");
          if (change || downbeat) bass(0, P, 0.87, bassRoot);
          else if (beat === 2) bass(offbeat, P, 0.72, bassFifth);
          if (downbeat) drum(0, "kick", 0.85);
          if (beat === 2) drum(offbeat, "kick", 0.64);
          if (backbeat) drum(0, "snare", 0.75);
          drum(offbeat, "hat", backbeat ? 0.34 : 0.5);
          break;
        case "ambient":
          // Pick a low note, then answer in a higher register as the harmony sustains.
          if (change || downbeat) {
            guitar(0, 2 * P, 0.64, notes.slice(0, 1));
            bass(0, 3 * P, 0.59, bassRoot);
          } else if (beat === 2) {
            const index = Math.floor(pulse / 4) % 2 === 0 ? notes.length - 1 : Math.floor(notes.length / 2);
            guitar(offbeat, 2 * P, 0.52, notes.slice(index, index + 1), "open", "up");
          }
          if (downbeat) drum(0, "kick", 0.54);
          if (beat === 2) drum(0, "snare", 0.39);
          if (beat === 3) drum(offbeat, "hat", 0.28);
          break;
        case "funk":
          if (change || downbeat || beat === 2) guitar(0, P / 4, 0.8, notes, "palm");
          if (beat === 1) guitar(early, P / 8, 0.39, top, "dead");
          if (backbeat) guitar(late, P / 6, 0.68, top, "palm", "up");
          if (change || downbeat) bass(0, P / 2, 0.91, bassRoot);
          else if (beat === 2) bass(0, P / 2, 0.77, bassFifth);
          if (!backbeat) drum(0, "kick", downbeat ? 0.92 : 0.8);
          if (beat === 3) drum(late, "kick", 0.6);
          if (backbeat) drum(0, "snare", 0.85);
          drum(0, "hat", 0.57);
          drum(offbeat, "hat", 0.39);
          break;
      }
    }
    start = end;
  }
  events.sort((a, b) => a.tick - b.tick);
  // Release a held voicing before the next stroke, including a mid-bar change
  // followed immediately by a syncopated pickup. The kit voices ring independently.
  const previous: Partial<Record<"bass" | "guitar", BandEvent>> = {};
  for (const event of events) {
    if (event.part === "drums") continue;
    const last = previous[event.part];
    if (last) last.duration = Math.min(last.duration, event.tick - last.tick);
    previous[event.part] = event;
  }
  return events;
}
