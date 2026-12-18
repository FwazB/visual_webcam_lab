/* eslint-disable @typescript-eslint/no-require-imports -- Node loads the synth through tests/register.cjs. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { renderDrum } = require("../src/lib/music/drums");

function levels(samples) {
  let peak = 0, sum = 0, power = 0, difference = 0;
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i];
    peak = Math.max(peak, Math.abs(x));
    sum += x;
    power += x * x;
    if (i) difference += (x - samples[i - 1]) ** 2;
  }
  return { peak, mean: sum / samples.length, rms: Math.sqrt(power / samples.length), brightness: difference / power };
}

for (const rate of [44100, 48000]) {
  test(`drum attacks, tails, headroom and soft articulation at ${rate} Hz`, () => {
    const brightness = [];
    for (const drum of ["kick", "snare", "hat"]) {
      const normal = renderDrum(drum, rate);
      const soft = renderDrum(drum, rate, true);
      assert.deepEqual(normal, renderDrum(drum, rate), drum);
      assert.deepEqual(soft, renderDrum(drum, rate, true), drum);
      for (const shot of [normal, soft]) {
        assert.ok(shot instanceof Float32Array);
        assert.ok(shot.length >= rate * 0.15 && shot.length <= rate * 0.6);
        assert.ok(shot[0] === 0 && shot.at(-1) === 0);
        const measure = levels(shot);
        assert.ok(measure.peak > 0.05 && measure.peak < 0.85, drum);
        assert.ok(Math.abs(measure.mean) < 0.00001, drum);
        assert.ok(levels(shot.subarray(-Math.round(rate * 0.01))).rms < measure.rms * 0.03, drum);
      }
      const accent = levels(normal), ghost = levels(soft);
      assert.ok(ghost.rms < accent.rms * 0.8 && ghost.brightness < accent.brightness, drum);
      brightness.push(accent.brightness);
    }
    assert.ok(brightness[0] < brightness[1] && brightness[1] < brightness[2]);
  });
}
