/* eslint-disable @typescript-eslint/no-require-imports -- The Node test runner loads TypeScript through tests/register.cjs. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { SONGS } = require("../src/lib/progressions/songPath");
const { TICKS_PER_PULSE, scoreFromLesson, positionAtTick } = require("../src/lib/music/score");
const { BeatClock } = require("../src/lib/lesson/beatClock");

const lesson = id => SONGS.find(song => song.id === id);

test("the Zeppelin excerpt retains 14 chord changes across 12 bars of four dotted-quarter pulses", () => {
  const song = lesson("since-ive-been-loving-you");
  const score = scoreFromLesson(song);
  assert.equal(TICKS_PER_PULSE, 96);
  assert.deepEqual(score.meter, {
    signature: "12/8", pulseUnit: "dotted-quarter", pulsesPerBar: 4, subdivisionsPerPulse: 3,
  });
  assert.equal(score.totalTicks, 48 * 96);
  assert.equal(score.spans.length, 14);
  assert.deepEqual(score.spans.map(span => span.chord.name), song.chart.map(step => step.name));
  assert.deepEqual(score.spans.map(span => span.startTick / 96),
    [0, 4, 8, 16, 24, 32, 36, 38, 40, 41, 42, 43, 44, 46]);
  // The third chord continues through two bar downbeats.
  for (const barIndex of [2, 3]) {
    const pos = positionAtTick(score, barIndex * 4 * 96);
    assert.equal(pos.barIndex, barIndex);
    assert.equal(pos.pulseInBar, 0);
    assert.equal(pos.spanIndex, 2);
  }
  const eighthTicks = TICKS_PER_PULSE / score.meter.subdivisionsPerPulse;
  assert.equal(positionAtTick(score, 11 * eighthTicks).pulseInBar, 3);
  assert.equal(positionAtTick(score, 12 * eighthTicks).barIndex, 1);
});

test("About a Girl defaults to 4/4, changes on beat three and wraps in either direction", () => {
  const score = scoreFromLesson(lesson("about-a-girl"));
  assert.deepEqual(score.meter, {
    signature: "4/4", pulseUnit: "quarter", pulsesPerBar: 4, subdivisionsPerPulse: 2,
  });
  assert.equal(score.totalTicks, 384);
  assert.deepEqual(score.spans.map(span => [span.chord.name, span.startTick, span.durationTicks]),
    [["Em", 0, 192], ["G", 192, 192]]);
  assert.equal(positionAtTick(score, 191.99).spanIndex, 0);
  assert.deepEqual(positionAtTick(score, 192), {
    loopIndex: 0, tickInLoop: 192, spanIndex: 1, barIndex: 0, pulseInBar: 2,
  });
  assert.deepEqual(positionAtTick(score, 384), {
    loopIndex: 1, tickInLoop: 0, spanIndex: 0, barIndex: 0, pulseInBar: 0,
  });
  assert.deepEqual(positionAtTick(score, -1), {
    loopIndex: -1, tickInLoop: 383, spanIndex: 1, barIndex: 0, pulseInBar: 3,
  });
  assert.equal(positionAtTick(score, -384).tickInLoop, 0);
});

test("a score snapshots repeated chords and accepts fractional pulses aligned to ticks", () => {
  const step = { ...lesson("about-a-girl").chart[0], beats: 1 / 3 };
  const score = scoreFromLesson({ chart: [step, step] });
  step.name = "G";
  assert.deepEqual(score.spans.map(span => [span.chord.name, span.durationTicks]), [["Em", 32], ["Em", 32]]);
  assert.equal(positionAtTick(score, 32).spanIndex, 1);
  for (const beats of [0, -1, 1 / 5, NaN, Infinity, Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => scoreFromLesson({ chart: [{ ...step, beats }] }), RangeError);
  }
  assert.throws(() => scoreFromLesson({ chart: [] }), RangeError);
  assert.throws(() => positionAtTick(score, Infinity), RangeError);
});

test("timeAtBeat inverts the count-in and tempo history after a scheduled edit is replaced", () => {
  const clock = new BeatClock();
  assert.equal(clock.timeAtBeat(0), 0);
  clock.start(10, 60, 4);
  clock.setTempo(12, 120);
  clock.setTempo(20, 180);
  clock.setTempo(16, 90);
  for (const [seconds, beat] of [[9, -5], [10, -4], [12, -2], [13, 0], [16, 6], [20, 12]]) {
    assert.equal(clock.timeAtBeat(beat), seconds);
    assert.equal(clock.beatsAt(seconds), beat);
  }
  for (const beat of [-4.15, -1 / 3, 0.125, 7 / 3, 14.5]) {
    assert.ok(Math.abs(clock.beatsAt(clock.timeAtBeat(beat)) - beat) < 1e-10);
  }
});
