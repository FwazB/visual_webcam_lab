import type { SongLesson, SongStep } from "../progressions/songPath";

/** A pulse is one metronome click. 96 ticks divides evenly into halves and thirds. */
export const TICKS_PER_PULSE = 96;

const METERS = {
  "4/4": { signature: "4/4", pulseUnit: "quarter", pulsesPerBar: 4, subdivisionsPerPulse: 2 },
  "12/8": { signature: "12/8", pulseUnit: "dotted-quarter", pulsesPerBar: 4, subdivisionsPerPulse: 3 },
} as const;

export interface ChordSpan {
  readonly startTick: number;
  readonly durationTicks: number;
  readonly chord: Readonly<Omit<SongStep, "beats">>;
}

export interface Score {
  readonly meter: (typeof METERS)[keyof typeof METERS];
  readonly totalTicks: number;
  readonly spans: readonly ChordSpan[];
}

/** Preserve authored entries even when a chord repeats, crosses a bar, or shares one. */
export function scoreFromLesson(lesson: Pick<SongLesson, "chart" | "meter">): Score {
  if (!lesson.chart.length) throw new RangeError("A score needs at least one chord.");
  let totalTicks = 0;
  const spans = lesson.chart.map(({ beats, ...chord }) => {
    const durationTicks = beats * TICKS_PER_PULSE;
    const startTick = totalTicks;
    totalTicks += durationTicks;
    if (durationTicks <= 0 || !Number.isSafeInteger(durationTicks) || !Number.isSafeInteger(totalTicks)) {
      throw new RangeError("Chord durations must span a positive whole number of ticks within the score range.");
    }
    return { startTick, durationTicks, chord };
  });
  return { meter: METERS[lesson.meter ?? "4/4"], totalTicks, spans };
}

/** Zero-based position in a repeating score. Negative ticks wrap to earlier passes. */
export function positionAtTick(score: Score, absoluteTick: number) {
  const tick = Math.floor(absoluteTick);
  if (!Number.isSafeInteger(tick)) throw new RangeError("Score position must be within the safe tick range.");
  const loopIndex = Math.floor(tick / score.totalTicks);
  const remainder = tick % score.totalTicks;
  const tickInLoop = remainder < 0 ? remainder + score.totalTicks : Math.abs(remainder);
  const pulse = Math.floor(tickInLoop / TICKS_PER_PULSE);
  const spanIndex = score.spans.findLastIndex(span => span.startTick <= tickInLoop);
  return {
    loopIndex,
    tickInLoop,
    spanIndex,
    barIndex: Math.floor(pulse / score.meter.pulsesPerBar),
    pulseInBar: pulse % score.meter.pulsesPerBar,
  };
}
