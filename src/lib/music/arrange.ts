import { TICKS_PER_PULSE } from "./score";
import type { BandStyle } from "./feels";

export type { BandStyle } from "./feels";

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
  const triplets = meter === "12/8" || style === "blues" || style === "swing";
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
    const low = notes.slice(0, 1);
    const alternateLow = notes.length > 3 ? notes.slice(1, 2) : low;
    const high = notes.slice(-1);
    const center = Math.floor(notes.length / 2);
    const middle = notes.slice(center, center + 1);
    const bassRoot = 28 + (chord.root - 4 + 12) % 12; // E1 through D♯2.
    const intervals = notes.map(note => (note - chord.root + 12) % 12);
    const bassFifth = bassRoot + (intervals.includes(7) ? 7 : 0);
    const bassThird = bassRoot + (intervals.find(n => n === 3 || n === 4) ?? 0);

    for (let tick = start; tick < end; tick += P) {
      const pulse = tick / P;
      const beat = pulse % 4; // Zero-based in the drum pattern.
      const downbeat = beat === 0;
      const backbeat = beat === 1 || beat === 3;
      const change = tick === start;
      const anchor = change || downbeat;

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
        // Keep late pickups the same length whether or not the harmony changes.
        const length = Math.min(P - offset, drum === "kick" ? P / 3 : P / 6);
        events.push({ ...timing(offset, length, velocity), part: "drums", drum });
      }

      switch (style) {
        case "blues":
          if (anchor) guitar(0, P, 0.82, notes);
          else if (beat === 2) guitar(0, offbeat, 0.66, notes, "palm");
          if (backbeat) guitar(offbeat, P / 3, 0.53, top, "open", "up");
          if (anchor) bass(0, P, 0.84, bassRoot);
          else if (beat === 2) bass(0, offbeat, 0.72, bassFifth);
          drum(0, backbeat ? "snare" : "kick", downbeat ? 0.86 : 0.72);
          drum(0, "hat", 0.47);
          drum(offbeat, "hat", 0.31);
          break;
        case "neo-soul":
          if (anchor) guitar(0, P, 0.72, notes);
          if (beat === 1) guitar(offbeat, P, 0.67, top, "open", "up");
          if (beat === 3) guitar(late, P / 4, 0.52, top, "palm", "up");
          if (anchor) bass(0, P, 0.87, bassRoot);
          else if (beat === 2) bass(offbeat, P, 0.72, bassFifth);
          if (downbeat) drum(0, "kick", 0.85);
          if (beat === 2) drum(offbeat, "kick", 0.64);
          if (backbeat) drum(0, "snare", 0.75);
          drum(offbeat, "hat", backbeat ? 0.34 : 0.5);
          break;
        case "ambient":
          // Pick a low note, then answer in a higher register as the harmony sustains.
          if (anchor) {
            guitar(0, 2 * P, 0.64, low);
            bass(0, 3 * P, 0.59, bassRoot);
          } else if (beat === 2) {
            guitar(offbeat, 2 * P, 0.52, pulse % 8 === 2 ? high : middle, "open", "up");
          }
          if (downbeat) drum(0, "kick", 0.54);
          if (beat === 2) drum(0, "snare", 0.39);
          if (beat === 3) drum(offbeat, "hat", 0.28);
          break;
        case "funk":
          if (anchor || beat === 2) guitar(0, P / 4, 0.8, notes, "palm");
          if (beat === 1) guitar(early, P / 8, 0.39, top, "dead");
          if (backbeat) guitar(late, P / 6, 0.68, top, "palm", "up");
          if (anchor) bass(0, P / 2, 0.91, bassRoot);
          else if (beat === 2) bass(0, P / 2, 0.77, bassFifth);
          if (!backbeat) drum(0, "kick", downbeat ? 0.92 : 0.8);
          if (beat === 3) drum(late, "kick", 0.6);
          if (backbeat) drum(0, "snare", 0.85);
          drum(0, "hat", 0.57);
          drum(offbeat, "hat", 0.39);
          break;
        case "rock":
          // Open eighth-note strums. Let beat four ring into the turnaround.
          guitar(0, P, anchor ? 0.88 : backbeat ? 0.79 : 0.73, notes);
          if (beat !== 3) guitar(offbeat, P / 2, 0.57, top, "open", "up");
          bass(0, P, anchor ? 0.84 : 0.69, !anchor && beat === 3 ? bassFifth : bassRoot);
          if (beat === 2) {
            bass(offbeat, P / 2, 0.72, bassRoot);
            drum(offbeat, "kick", 0.7);
          }
          drum(0, backbeat ? "snare" : "kick", 0.88);
          drum(0, "hat", 0.54);
          drum(offbeat, "hat", 0.35);
          break;
        case "indie":
          // Ring out a 3–3–2 accent pattern, then pick up the next bar.
          if (anchor || beat === 3) {
            guitar(0, P + offbeat, anchor ? 0.75 : 0.64, anchor ? notes : top);
            bass(0, P + offbeat, 0.78, anchor ? bassRoot : bassFifth);
          }
          if (beat === 1) {
            guitar(offbeat, P + offbeat, 0.7, top.slice(-2), "open", "up");
            bass(offbeat, P, 0.64, bassThird);
          }
          if (beat === 3) guitar(offbeat, P / 2, 0.52, high);
          if (downbeat || beat === 2) drum(0, "kick", 0.78);
          if (beat === 1) drum(offbeat, "kick", 0.59);
          if (backbeat) drum(0, "snare", 0.73);
          drum(offbeat, "hat", 0.49);
          break;
        case "folk": {
          // Alternating thumb with a picked treble answer on each offbeat.
          const picked = [low, middle, alternateLow, high][beat];
          guitar(0, offbeat, anchor ? 0.72 : 0.57, anchor ? low : picked);
          guitar(offbeat, P - offbeat, backbeat ? 0.62 : 0.54, beat < 2 ? high : middle);
          if (anchor || beat === 2) bass(0, 2 * P, 0.58, anchor ? bassRoot : bassFifth);
          if (downbeat) drum(0, "kick", 0.62);
          if (backbeat) drum(0, "snare", 0.43);
          drum(offbeat, "hat", 0.32);
          break;
        }
        case "country":
          // A low boom on one and three, with brushed chords on two and four.
          guitar(0, offbeat, anchor ? 0.8 : 0.67, backbeat ? top : anchor ? low : alternateLow);
          if (backbeat) guitar(offbeat, P / 3, 0.49, top, "open", "up");
          if (anchor || beat === 2) bass(0, P, 0.79, anchor ? bassRoot : bassFifth);
          if (beat === 3) bass(offbeat, P / 2, 0.56, bassFifth);
          drum(0, backbeat ? "snare" : "kick", backbeat ? 0.69 : 0.76);
          drum(offbeat, "snare", backbeat ? 0.23 : 0.34);
          drum(0, "hat", 0.39);
          break;
        case "ballad":
          if (anchor) guitar(0, 2 * P, 0.74, notes);
          else if (beat === 1 || beat === 2) guitar(0, P + offbeat, 0.55, beat === 1 ? high : middle);
          if (beat === 3) guitar(offbeat, P - offbeat, 0.48, top, "open", "up");
          if (anchor) bass(0, 2 * P, 0.68, bassRoot);
          else if (beat === 2) bass(offbeat, P, 0.52, bassThird);
          if (downbeat) drum(0, "kick", 0.72);
          if (beat === 2) drum(0, "snare", 0.58);
          if (backbeat) drum(offbeat, "hat", 0.36);
          break;
        case "reggae":
          // Keep the chord chops off the beat and drop kick and snare together on three.
          if (anchor) guitar(0, P / 4, 0.43, low, "palm");
          guitar(offbeat, P / 6, backbeat ? 0.8 : 0.67, top, "palm", "up");
          if (anchor) bass(0, P + offbeat, 0.86, bassRoot);
          if (beat === 1) bass(offbeat, P, 0.69, bassFifth);
          if (beat === 2) {
            bass(offbeat, P / 2, 0.79, bassRoot);
            drum(0, "kick", 0.93);
            drum(0, "snare", 0.69);
          }
          drum(0, "hat", 0.27);
          drum(offbeat, "hat", 0.51);
          break;
        case "bossa-nova":
          // Pinch the upper strings over a dotted root–fifth bass pattern.
          if (anchor || beat === 2) guitar(0, offbeat, 0.65, anchor ? notes : top);
          if (beat === 1 || beat === 2 || pulse % 8 === 7) guitar(offbeat, P / 2, 0.56, top);
          if (anchor || beat === 2) bass(0, P + offbeat, 0.71, anchor ? bassRoot : bassFifth);
          if (backbeat) bass(offbeat, P - offbeat, 0.55, beat === 1 || change ? bassRoot : bassFifth);
          if (!backbeat) drum(0, "kick", 0.59);
          if (backbeat) drum(offbeat, "kick", 0.43);
          if (pulse % 8 === 0 || pulse % 8 === 3 || pulse % 8 === 5) drum(0, "snare", 0.53);
          if (pulse % 8 === 1 || pulse % 8 === 6) drum(offbeat, "snare", 0.48);
          drum(0, "hat", 0.29);
          drum(offbeat, "hat", 0.38);
          break;
        case "swing":
          // Four short comping strokes over a walking triad and swung hat.
          guitar(0, P / 3, backbeat ? 0.71 : 0.57, top, "palm");
          bass(0, P, anchor ? 0.79 : 0.66, anchor ? bassRoot : backbeat ? bassThird : bassFifth);
          if (downbeat) drum(0, "kick", 0.56);
          if (backbeat) {
            drum(0, "snare", 0.49);
            drum(offbeat, "hat", 0.42);
          }
          drum(0, "hat", backbeat ? 0.61 : 0.53);
          break;
        case "disco":
          if (anchor) guitar(0, P / 4, 0.65, top, "palm");
          if (!backbeat) guitar(early, P / 8, 0.42, top, "dead");
          guitar(offbeat, P / 4, backbeat ? 0.74 : 0.63, top, "open", "up");
          bass(0, P / 2, 0.76, !anchor && beat === 2 ? bassFifth : bassRoot);
          bass(offbeat, P / 3, 0.58, bassRoot + 12);
          drum(0, "kick", 0.84);
          if (backbeat) drum(0, "snare", 0.76);
          drum(offbeat, "hat", 0.69);
          break;
        case "hip-hop":
          if (anchor) guitar(0, P + offbeat, 0.76, notes);
          if (downbeat) guitar(late, P / 6, 0.39, top, "dead");
          if (beat === 2) guitar(offbeat, P / 2, 0.64, top);
          if (beat === 3) guitar(late, P / 6, 0.52, top, "palm");
          if (anchor) bass(0, 2 * P, 0.87, bassRoot);
          if (beat === 2) bass(offbeat, P, 0.78, bassFifth);
          if (downbeat) {
            drum(0, "kick", 0.93);
            drum(late, "kick", 0.63);
          }
          if (beat === 2) drum(offbeat, "kick", 0.83);
          if (backbeat) drum(0, "snare", 0.88);
          drum(0, "hat", 0.38);
          drum(offbeat, "hat", 0.29);
          if (beat === 3) drum(early, "hat", 0.25);
          break;
        case "metal": {
          // A bass-and-guitar gallop with open accents against the backbeat.
          const bottom = notes.slice(0, 2);
          guitar(0, backbeat ? P : P / 3, backbeat ? 0.85 : 0.81, bottom, backbeat ? "open" : "palm");
          bass(0, backbeat ? P : P / 2, 0.81, bassRoot);
          drum(0, backbeat ? "snare" : "kick", 0.9);
          if (!backbeat) {
            for (const offset of [triplets ? early : offbeat, late]) {
              guitar(offset, P / 6, 0.7, bottom, "palm");
              bass(offset, P / 6, 0.61, bassRoot);
              drum(offset, "kick", 0.68);
            }
          }
          drum(0, "hat", 0.56);
          if (backbeat) drum(offbeat, "hat", 0.43);
          break;
        }
        default: {
          const unsupported: never = style;
          throw new RangeError("Unknown band feel: " + unsupported);
        }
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
