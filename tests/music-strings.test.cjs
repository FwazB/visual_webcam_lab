/* eslint-disable @typescript-eslint/no-require-imports -- The test runner loads TypeScript through tests/register.cjs. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { midiToHz } = require("../src/lib/instrument/pitch");
const { renderString } = require("../src/lib/music/strings");

function rms(signal, rate, from, to) {
  const first = Math.round(rate * from);
  const end = Math.round(rate * to);
  let energy = 0;
  for (let i = first; i < end; i++) energy += signal[i] * signal[i];
  return Math.sqrt(energy / (end - first));
}

// Estimate the fundamental from the correlation crest near a single period,
// including the inter-sample location of that crest on higher strings.
function measuredHz(signal, rate, target) {
  const period = rate / target;
  const start = Math.round(rate * 0.07);
  const end = start + Math.round(period * 5);
  function correlation(lag) {
    let cross = 0, left = 0, right = 0;
    for (let i = start; i < end; i++) {
      const a = signal[i], b = signal[i + lag];
      cross += a * b;
      left += a * a;
      right += b * b;
    }
    return cross / Math.sqrt(left * right);
  }
  let lag = Math.floor(period * 0.94), best = -1;
  for (let k = lag; k <= Math.ceil(period * 1.06); k++) {
    const value = correlation(k);
    if (value > best) {
      best = value;
      lag = k;
    }
  }
  assert.ok(best > 0.96, `sustained string is periodic (correlation ${best})`);
  const before = correlation(lag - 1), after = correlation(lag + 1);
  const offset = (before - after) / (2 * (before - 2 * best + after));
  return rate / (lag + offset);
}

for (const rate of [44100, 48000]) {
  test(`the open and palm-muted strings stay in tune at ${rate} Hz`, () => {
    for (const midi of [28, 33, 40, 45, 55, 64, 76]) {
      const target = midiToHz(midi);
      for (const articulation of ["open", "palm"]) {
        const actual = measuredHz(renderString(midi, rate, articulation), rate, target);
        const cents = 1200 * Math.log2(actual / target);
        assert.ok(Math.abs(cents) < 4, `${articulation} MIDI ${midi}: ${cents.toFixed(2)} cents`);
      }
    }
  });

  test(`articulations have distinct decays, clean boundaries, and headroom at ${rate} Hz`, () => {
    for (const midi of [33, 45, 64]) {
      const open = renderString(midi, rate, "open");
      const palm = renderString(midi, rate, "palm");
      const dead = renderString(midi, rate, "dead");
      assert.equal(open.length, Math.round(2.85 * rate));
      assert.equal(palm.length, Math.round(0.55 * rate));
      assert.equal(dead.length, Math.round(0.16 * rate));
      for (const s of [open, palm, dead]) {
        assert.ok(s instanceof Float32Array);
        assert.equal(Math.abs(s[0]), 0);
        assert.equal(Math.abs(s[s.length - 1]), 0);
        let peak = 0;
        for (const v of s) peak = Math.max(peak, Math.abs(v));
        assert.ok(peak > 0.4 && peak < 0.75);
        assert.ok(rms(s, rate, 0.001, 0.011) > 0.055);
      }
      const ringing = rms(open, rate, 0.14, 0.23);
      assert.ok(ringing > 0.15 && ringing < 0.43);
      assert.ok(rms(palm, rate, 0.14, 0.23) < ringing * 0.55);
      assert.ok(rms(dead, rate, 0.08, 0.14) < rms(dead, rate, 0.001, 0.011) * 0.02);
      assert.ok(rms(open, rate, 2.7, 2.79) < ringing * 0.02);
    }
  });
}

test("pick position and seeded excitation produce repeatable soft and bright attacks", () => {
  const soft = renderString(45, 48000, "open");
  const bright = renderString(45, 48000, "open", "bright");
  assert.deepEqual(renderString(45, 48000, "open", "soft"), soft);
  assert.deepEqual(renderString(45, 48000, "open", "bright"), bright);
  function relativeBrightness(s) {
    let energy = 0, high = 0;
    for (let i = 1; i < 4000; i++) {
      energy += s[i] ** 2;
      high += (s[i] - s[i - 1]) ** 2;
    }
    return high / energy;
  }
  assert.ok(relativeBrightness(bright) > 1.5 * relativeBrightness(soft));
});

test("six fresh guitar strings render within a generous startup budget", t => {
  for (const rate of [44100, 48000]) {
    const start = performance.now();
    for (const midi of [40, 45, 50, 55, 59, 64]) renderString(midi, rate, "open");
    const elapsed = performance.now() - start;
    t.diagnostic(`Six open strings at ${rate} Hz took ${elapsed.toFixed(1)} ms on this host.`);
    assert.ok(elapsed < 750, `render took ${elapsed.toFixed(1)} ms`);
  }
});

test("invalid pitch and sample rate fail before allocating a delay line", () => {
  for (const [note, rate] of [[NaN, 48000], [128, 44100], [40, 0], [40, Infinity], [127, 8000]]) {
    assert.throws(() => renderString(note, rate, "open"), RangeError);
  }
});
