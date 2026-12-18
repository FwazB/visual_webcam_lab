/* eslint-disable @typescript-eslint/no-require-imports -- Node's test runner loads TypeScript via tests/register.cjs. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { arrange } = require("../src/lib/music/arrange");
const { FEELS } = require("../src/lib/music/feels");
const { attacks } = require("../src/lib/music/sound");
const { TICKS_PER_PULSE: P } = require("../src/lib/music/score");

const styles = Object.keys(FEELS);
const meters = ["4/4", "12/8"];
const chords = [
  { root: 0, notes: [48, 55, 60, 63, 67], beats: 1 },
  { root: 5, notes: [53, 60, 56, 65], beats: 2 },
  { root: 7, notes: [43, 50, 53, 59], beats: 4 },
];

test("all band parts follow the score through single-pulse changes and a seven-pulse loop", () => {
  const original = structuredClone(chords);
  const ends = [P, 3 * P, 7 * P];
  for (const meter of meters) {
    for (const style of styles) {
      const events = arrange(chords, style, meter);
      assert.deepEqual(events, arrange(chords, style, meter));
      assert.deepEqual(new Set(events.map(event => event.part)), new Set(["guitar", "bass", "drums"]));
      let previousTick = 0;
      const release = { bass: 0, guitar: 0 };
      for (const event of events) {
        assert.ok(Number.isInteger(event.tick) && event.tick >= previousTick);
        previousTick = event.tick;
        const active = ends.findIndex(end => event.tick < end);
        assert.ok(active >= 0);
        assert.ok(Number.isInteger(event.duration) && event.duration > 0);
        assert.ok(event.tick + event.duration <= ends[active]);
        assert.ok(event.velocity > 0 && event.velocity <= 1);
        const seconds = event.duration / P * 60 / 160;
        const hits = attacks(event, style, seconds);
        assert.ok(hits.length);
        for (const hit of hits) {
          assert.ok(hit.level > 0 && hit.level < 1 && hit.duration > 0);
          assert.ok(hit.delay >= 0 && hit.delay + hit.duration <= seconds + 1e-9);
        }
        if (event.part === "drums") continue;
        assert.ok(event.tick >= release[event.part]);
        release[event.part] = event.tick + event.duration;
        if (event.part === "guitar") {
          assert.ok(event.notes.length > 0);
          assert.deepEqual(event.notes, event.notes.toSorted((a, b) => a - b));
          assert.ok(event.notes.every(note => chords[active].notes.includes(note)));
        } else {
          const upper = style === "disco" ? 51 : 47; // Disco also plays the root up an octave.
          assert.ok(Number.isInteger(event.midi) && event.midi >= 28 && event.midi <= upper);
          assert.ok(chords[active].notes.some(note => note % 12 === event.midi % 12));
        }
      }
      for (const [i, start] of [0, P, 3 * P].entries()) {
        const bass = events.find(event => event.part === "bass" && event.tick === start);
        assert.equal(bass.midi % 12, chords[i].root);
        const guitar = events.find(event => event.part === "guitar" && event.tick === start);
        assert.ok(guitar);
        if (style === "blues") assert.deepEqual(guitar.notes, chords[i].notes.toSorted((a, b) => a - b));
      }
    }
  }
  assert.deepEqual(chords, original);
});

test("all 15 feels have distinct guitar, bass and drum patterns across two bars", () => {
  assert.equal(styles.length, 15);
  assert.equal(new Set(Object.values(FEELS).map(f => f.label)).size, styles.length);
  const vamp = [{ ...chords[0], beats: 8 }];
  for (const meter of meters) {
    const charts = styles.map(style => arrange(vamp, style, meter));
    const patterns = (part, describe) => new Set(charts.map(events =>
      events.filter(e => e.part === part).map(describe).join(",")));
    assert.equal(patterns("guitar", e => e.tick).size, styles.length);
    assert.equal(patterns("bass", e => [e.tick, e.midi, e.duration].join("/")).size, styles.length);
    assert.equal(patterns("drums", e => e.tick + e.drum).size, styles.length);
    const guitars = Object.fromEntries(styles.map((style, i) => [style, charts[i].filter(e => e.part === "guitar")]));
    assert.ok(guitars.blues.some(e => e.tick % P === 2 * P / 3 && e.direction === "up"));
    assert.ok(guitars["neo-soul"].some(e => e.tick % P !== 0 && e.notes.length > 1 && e.articulation === "open"));
    assert.ok(guitars.ambient.every(e => e.notes.length === 1));
    assert.ok(guitars.ambient.length < guitars.funk.length);
    assert.ok(guitars.funk.some(e => e.articulation === "dead" && e.tick % P === (meter === "12/8" ? P / 3 : P / 4)));
    assert.ok(guitars.folk.every(e => e.notes.length === 1));
    assert.ok(guitars.reggae.filter(e => e.direction === "up").every(e => e.tick % P !== 0));
    assert.equal(guitars.metal.filter(e => e.tick < P && e.articulation === "palm").length, 3);
    for (const notes of Object.values(guitars)) assert.ok(new Set(notes.map(e => e.velocity)).size > 1);
    if (meter === "12/8") {
      for (const chart of charts) assert.ok(chart.every(e => e.tick % (P / 3) === 0));
    }
  }
});

test("walking and octave bass use the written harmony under inverted shapes", () => {
  const inverted = [{ root: 0, notes: [55, 60, 63], beats: 4 }, { root: 5, notes: [57, 60, 65], beats: 4 }];
  const line = style => arrange(inverted, style, "4/4").filter(e => e.part === "bass").map(e => e.midi);
  assert.deepEqual(line("swing"), [36, 39, 43, 39, 29, 33, 36, 33]);
  assert.deepEqual(line("disco").slice(0, 4), [36, 48, 36, 48]);
});

test("drums maintain their phase when one sustained chord is split, and invalid input cannot schedule events", () => {
  const long = [{ ...chords[0], beats: 4 }];
  const split = [{ ...chords[0], beats: 1 }, { ...chords[1], beats: 3 }];
  for (const style of styles) {
    const drumHits = chart => arrange(chart, style, "4/4").filter(e => e.part === "drums");
    assert.deepEqual(drumHits(long), drumHits(split));
  }
  assert.deepEqual(arrange([], "blues", "12/8"), []);
  for (const change of [{ beats: 0 }, { beats: 0.5 }, { beats: Infinity }, { beats: 2 ** 52 },
                         { root: 12 }, { notes: [-1] }]) {
    assert.throws(() => arrange([{ ...chords[0], ...change }], "blues", "12/8"), RangeError);
  }
});
