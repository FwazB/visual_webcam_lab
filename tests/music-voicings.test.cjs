/* eslint-disable @typescript-eslint/no-require-imports -- Node loads TypeScript through tests/register.cjs. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { voiceLoop } = require("../src/lib/music/voicings");
const { KEYS, getSongChord } = require("../src/lib/progressions/music");
const { SONGS } = require("../src/lib/progressions/songPath");
const { GUITAR_STANDARD } = require("../src/lib/instrument/profile");

const frets = chord => chord.strings.slice(3).map(string => string.fret);
const pcs = chord => new Set(chord.strings.flatMap(s => s.midi === null ? [] : [s.midi % 12]));
const triad = (root, minor) => getSongChord({
  root, quality: minor ? "minor" : "major", name: KEYS[root].label + (minor ? "m" : ""), numeral: "",
}, "guitar", "advanced");

test("all 24 guitar triads keep spelling and all tones on the actual upper strings with playable fingerings", () => {
  for (const key of KEYS) for (const minor of [false, true]) {
    const chord = triad(key.value, minor);
    for (const grip of ["easy", "smooth", "higher"]) {
      const [result] = voiceLoop([chord], grip);
      assert.equal(result.name, chord.name);
      assert.deepEqual(result.notes, chord.notes);
      assert.deepEqual(result.strings.slice(0, 3), Array(3).fill({ fret: null, finger: null, midi: null }));
      assert.deepEqual(pcs(result), pcs(chord));
      const stops = frets(result);
      assert.ok(Math.max(...stops) - Math.min(...stops) <= 2);
      assert.ok(grip !== "higher" || Math.min(...stops) >= 7);
      const byFinger = new Map();
      result.strings.slice(3).forEach(({ fret, midi, finger }, i) => {
        assert.equal(midi, GUITAR_STANDARD.tuning[i + 3] + fret);
        assert.ok(Number.isInteger(fret) && fret >= 0 && fret <= GUITAR_STANDARD.fretCount);
        if (fret === 0) { assert.equal(finger, null); return; }
        assert.ok(Number.isInteger(finger) && finger >= 1 && finger <= 4);
        const strings = byFinger.get(finger) ?? [];
        strings.push(i + 3);
        byFinger.set(finger, strings);
      });
      const held = [...byFinger.entries()].find(([, strings]) => strings.length > 1);
      if (held) {
        const [finger, strings] = held;
        assert.deepEqual(result.barre, { fret: stops[0], from: strings[0], to: strings.at(-1), finger });
        assert.ok(stops.every(f => f === result.barre.fret));
      } else assert.equal(result.barre, undefined);
    }
  }
});

test("the C-minor blues keeps a fretted C on the same finger through the F-minor change", () => {
  const song = SONGS.find(s => s.id === "since-ive-been-loving-you");
  const original = song.chart.map(step => getSongChord(step, "guitar", song.level));
  const [cm, fm] = voiceLoop(original, "smooth");
  assert.deepEqual([frets(cm), frets(fm)], [[5, 4, 3], [5, 6, 4]]);
  assert.deepEqual(cm.strings[3], fm.strings[3]);
  const [highCm, highFm] = voiceLoop(original, "higher");
  assert.deepEqual([frets(highCm), frets(highFm)], [[8, 8, 8], [10, 9, 8]]);
  assert.deepEqual(highCm.strings[5], highFm.strings[5]);
  assert.equal(voiceLoop(original, "original")[0], original[0]);
  assert.deepEqual(frets(voiceLoop([triad(0, false)], "easy")[0]), [0, 1, 0]);
  assert.deepEqual(voiceLoop([], "smooth"), []);
});

function distance(a, b) {
  return a.reduce((sum, fret, i) => sum + Math.abs(fret - b[i]), 0);
}

// Independent oracle: enumerate compact placements on the actual strings,
// then compare each complete loop including the final return to chord one.
function positions(chord) {
  const tones = pcs(chord), options = [];
  for (let g = 0; g <= 22; g++) for (let b = 0; b <= 22; b++) for (let e = 0; e <= 22; e++) {
    const f = [g, b, e];
    if (Math.max(...f) - Math.min(...f) > 2) continue;
    const notes = new Set(f.map((v, i) => (GUITAR_STANDARD.tuning[i + 3] + v) % 12));
    if (notes.size === 3 && [...tones].every(pc => notes.has(pc))) options.push(f);
  }
  return options;
}

test("smooth changes minimize total travel around the loop, including a repeated chord", () => {
  const energy = path => path.reduce((sum, shape, i) => sum + distance(shape, path[(i + 1) % path.length]), 0);
  const chords = [triad(1, false), triad(8, true), triad(8, true), triad(3, false)];
  const actual = voiceLoop(chords, "smooth").map(frets);
  let paths = [[]];
  for (const chord of chords) {
    const options = positions(chord);
    paths = paths.flatMap(path => options.map(p => [...path, p]));
  }
  assert.equal(energy(actual), Math.min(...paths.map(energy)));
  assert.deepEqual(actual[1], actual[2]);
});
