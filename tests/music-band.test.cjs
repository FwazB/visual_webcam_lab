/* eslint-disable @typescript-eslint/no-require-imports -- Exercise the player scheduler without audio hardware. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Band, passage } = require("../src/lib/music/band");
const { arrange } = require("../src/lib/music/arrange");
const { FEELS } = require("../src/lib/music/feels");
const { attacks } = require("../src/lib/music/sound");
const { TICKS_PER_PULSE: P } = require("../src/lib/music/score");
const { SONGS } = require("../src/lib/progressions/songPath");
const { getSongChord } = require("../src/lib/progressions/music");
const { voiceLoop } = require("../src/lib/music/voicings");

const song = SONGS.find(s => s.id === "since-ive-been-loving-you");
const notes = voiceLoop(song.chart.map(step => getSongChord(step, "guitar", song.level)), "smooth")
  .map(chord => chord.strings.flatMap(s => s.midi === null ? [] : [s.midi]));
const beats = song.chart.map(step => step.beats);
const options = { style: "blues", length: "all", mix: { guide: "alternate", drums: true, bass: true },
  meter: song.meter, countIn: true, roots: song.chart.map(step => step.root) };

test("overlapping 100 ms windows deliver every attack exactly once across 100 alternating blues passes", () => {
  const chords = passage(notes, beats, 0, options);
  const band = new Band(chords, options);
  assert.equal(band.pulses, 48);
  const chart = arrange(chords, "blues", song.meter);
  const solo = chart.filter(e => e.part !== "guitar");
  const seconds = 60 / song.practiceBpm;
  let pass = 0, index = 0;
  for (let frame = 0; ; frame++) {
    const at = frame * 0.04 / seconds;
    const end = Math.min(at + 0.1 / seconds, 4800 - 0.001);
    band.schedule(at - 0.01 / seconds, end, (event, position) => {
      const expected = pass % 2 ? solo : chart;
      assert.deepEqual(event, expected[index]);
      assert.equal(position, (pass * 48 * P + event.tick) / P);
      if (++index === expected.length) { pass++; index = 0; }
    });
    if (end === 4800 - 0.001) break;
  }
  assert.deepEqual([pass, index], [100, 0]);
});

test("one- and two-chord drills keep the written roots, duration and next downbeat across the seam", () => {
  const start = notes.length - 1;
  const pair = passage(notes, beats, start, { ...options, length: "pair" });
  assert.deepEqual(pair.map(ch => ch.notes), [notes.at(-1), notes[0]]);
  assert.deepEqual(pair.map(ch => ch.beats), [2, 4]);
  assert.deepEqual(pair.map(ch => ch.root), [options.roots.at(-1), 0]);
  const one = passage(notes, beats, start, { ...options, length: "one" });
  assert.deepEqual(one, [pair[0]]);
  const band = new Band(one, options);
  band.setStyle("ambient", 1.9);
  const attacks = [];
  band.schedule(1.9, 2.1, (e, pulse, style) => attacks.push([pulse, e.part, style]));
  assert.deepEqual(attacks, [[2, "bass", "ambient"], [2, "drums", "ambient"]]);
  assert.equal(band.cue(2).style, "ambient");
  band.schedule(200.01, 200.03, () => assert.fail("a stalled tab must not replay missed attacks"));
  assert.throws(() => new Band([], options), RangeError);
});

test("mixer edits reuse the pending arrangement until the player changes or cancels it", t => {
  const band = new Band(passage(notes, beats, 0, options), options);
  const write = t.mock.method(require("../src/lib/music/arrange"), "arrange");
  band.setStyle("disco", 1);
  for (const pulse of [1.5, 2, 2.5, 3]) {
    band.mix = { ...band.mix, drums: !band.mix.drums };
    band.setStyle("disco", pulse);
  }
  assert.equal(write.mock.callCount(), 1);
  assert.equal(band.cue(4).style, "disco");
  band.setStyle("folk", 5);
  band.setStyle("disco", 6);
  assert.equal(band.cue(8).style, "disco");
  assert.equal(write.mock.callCount(), 2);
});

test("all feels switch on the next bar and keep the one-beat blues turnaround and guide handoff", () => {
  const chords = passage(notes, beats, 0, options);
  for (const style of Object.keys(FEELS)) {
    const band = new Band(chords, { ...options, style: style === "blues" ? "rock" : "blues" });
    band.setStyle(style, 39.93);
    assert.notEqual(band.cue(39.95).style, style);
    const roots = [];
    const guide = [];
    band.schedule(39.96, 48.1, (e, pulse, feel) => {
      assert.equal(feel, style);
      if (![40, 41, 42, 43, 44, 46, 48].includes(pulse)) return;
      if (e.part === "bass") roots.push(e.midi % 12);
      if (e.part === "guitar") guide.push(pulse);
    });
    assert.deepEqual(roots, [...options.roots.slice(-6), options.roots[0]], style);
    assert.deepEqual(guide, [40, 41, 42, 43, 44, 46], style);
    assert.equal(band.cue(48).style, style);
    assert.equal(band.cue(48).guide, false);
  }
});

test("upstrokes reverse string order and ambient reflections finish before the handoff", () => {
  const event = { part: "guitar", notes: notes[0], direction: "up", articulation: "open", velocity: 0.6 };
  const up = attacks(event, "blues", 0.1);
  assert.deepEqual(up.map(hit => hit.sample.midi), [...notes[0]].reverse());
  assert.ok(up[0].delay === 0 && up[1].delay > 0 && up[2].delay > up[1].delay);
  const echoes = attacks({ ...event, notes: [60] }, "ambient", 0.6);
  assert.equal(echoes.length, 3);
  assert.ok(echoes[2].level < echoes[1].level && echoes[1].level < echoes[0].level);
  for (const hit of echoes) assert.ok(Math.abs(hit.delay + hit.duration - 0.6) < 1e-9);
});
