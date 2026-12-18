import { GUITAR_STANDARD, midiAt } from "../instrument/profile";
import type { Chord } from "../progressions/music";

export type Grip = "original" | "easy" | "smooth" | "higher";

interface Shape {
  frets: number[];
  fingers: (number | null)[];
}

// Closed triads on G, B, e. Each row starts on the root, third, or fifth.
// Offsets are relative to the G-string fret, in low-to-high string order.
const MAJOR = [
  { bass: 0, offsets: [0, 0, -2], fingers: [3, 4, 1] },
  { bass: 4, offsets: [0, -1, -1], fingers: [3, 1, 2] },
  { bass: 7, offsets: [0, 1, 0], fingers: [1, 3, 2] },
];
const MINOR = [
  { bass: 0, offsets: [0, -1, -2], fingers: [3, 2, 1] },
  { bass: 3, offsets: [0, 0, 0], fingers: [1, 1, 1] },
  { bass: 7, offsets: [0, 1, -1], fingers: [3, 4, 1] },
];

function candidates(chord: Chord, grip: Grip): Shape[] {
  if (chord.strings.length !== GUITAR_STANDARD.stringCount) return [];
  const pitches = chord.strings.flatMap(s => s.midi === null ? [] : [s.midi % 12]);
  const tones = new Set(pitches);
  const root = pitches[0];
  const minor = tones.has((root + 3) % 12);
  if (tones.size !== 3 || !tones.has((root + 7) % 12) || (!minor && !tones.has((root + 4) % 12))) return [];
  const shapes: Shape[] = [];
  for (const form of minor ? MINOR : MAJOR) {
    const lowest = (root + form.bass - (GUITAR_STANDARD.tuning[3] % 12) + 12) % 12;
    for (let g = lowest; g <= GUITAR_STANDARD.fretCount; g += 12) {
      const frets = form.offsets.map(offset => g + offset);
      const bottom = Math.min(...frets), top = Math.max(...frets);
      if (bottom < 0 || top > GUITAR_STANDARD.fretCount) continue;
      if (grip === "higher" && (bottom < 7 || top > 15)) continue;
      let fingers: (number | null)[] = form.fingers;
      if (bottom === 0) {
        // Open strings free up fingers. Start with index on the lowest stopped fret.
        const stopped = [0, 1, 2].filter(s => frets[s] > 0).sort((a, b) => frets[a] - frets[b]);
        fingers = frets.map((fret, s) => fret === 0 ? null : stopped.indexOf(s) + 1);
      }
      shapes.push({ frets, fingers });
    }
  }
  if (grip === "higher") {
    // Keep the hand around the octave markers when the chord fits there.
    const upperPosition = shapes.filter(shape => Math.max(...shape.frets) <= 12);
    if (upperPosition.length) return upperPosition;
  }
  return shapes;
}

function easyCost(shape: Shape) {
  const fingers = shape.fingers.filter(f => f !== null);
  const different = new Set(fingers).size;
  const barre = different < fingers.length;
  return Math.max(...shape.frets) + different * 1.5 + (barre ? 4 : 0);
}

function movement(from: Shape, to: Shape) {
  return from.frets.reduce((sum, fret, string) => sum + Math.abs(fret - to.frets[string]), 0);
}

interface Path {
  shapes: Shape[];
  travel: number;
  register: number;
}

function better(path: Path, best?: Path) {
  return !best || path.travel < best.travel || (path.travel === best.travel && path.register < best.register);
}

// The starting grip is also a destination when the loop repeats. Try each
// opening, keeping the lowest-cost path to each of the next chord's inversions.
function smoothLoop(options: Shape[][], position: number): Shape[] {
  const registerCost = (shape: Shape) => Math.abs(shape.frets[0] - position);
  let bestLoop: Path | undefined;
  for (const start of options[0]) {
    let paths: Path[] = [{ shapes: [start], travel: 0, register: registerCost(start) }];
    for (const choices of options.slice(1)) {
      paths = choices.map(shape => {
        let best: Path | undefined;
        for (const path of paths) {
          const travel = path.travel + movement(path.shapes[path.shapes.length - 1], shape);
          const register = path.register + registerCost(shape);
          const next = { shapes: [...path.shapes, shape], travel, register };
          if (better(next, best)) best = next;
        }
        return best!;
      });
    }
    for (const path of paths) {
      const loop = { ...path, travel: path.travel + movement(path.shapes[path.shapes.length - 1], start) };
      if (better(loop, bestLoop)) bestLoop = loop;
    }
  }
  return bestLoop!.shapes;
}

function withShape(chord: Chord, shape: Shape): Chord {
  const strings = GUITAR_STANDARD.tuning.map((_, s) => {
    if (s < 3) return { fret: null, finger: null, midi: null };
    const fret = shape.frets[s - 3];
    return { fret, finger: shape.fingers[s - 3], midi: midiAt(GUITAR_STANDARD, s, fret) };
  });
  const result: Chord = { name: chord.name, numeral: chord.numeral, notes: chord.notes, strings };
  const fret = shape.frets[0];
  if (fret > 0 && shape.frets.every(f => f === fret)) result.barre = { from: 3, to: 5, fret, finger: 1 };
  return result;
}

export function voiceLoop(chords: readonly Chord[], grip: Grip): Chord[] {
  if (grip === "original" || !chords.length) return [...chords];
  const options = chords.map(chord => candidates(chord, grip));
  if (options.some(choices => !choices.length)) return [...chords];
  const shapes = grip === "easy"
    ? options.map(choices => choices.reduce((best, shape) => easyCost(shape) < easyCost(best) ? shape : best))
    : smoothLoop(options, grip === "higher" ? 9 : 5);
  return chords.map((chord, i) => withShape(chord, shapes[i]));
}
