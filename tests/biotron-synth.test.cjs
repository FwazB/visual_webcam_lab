/* eslint-disable @typescript-eslint/no-require-imports -- Exercise the instrument with Web Audio test doubles. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { BiotronSynth, parseBiotronMessage: parse } = require("../src/lib/studio/biotron");

test("Biotron reads one-based USB MIDI channels, note releases, CC90 and signed pitch bend", () => {
  assert.deepEqual(parse(Uint8Array.of(0x90, 69, 96)), { type: "on", channel: 1, note: 69, velocity: 96 });
  assert.deepEqual(parse([0x9f, 0, 0]), { type: "off", channel: 16, note: 0, velocity: 0 });
  assert.deepEqual(parse([0x81, 127, 65]), { type: "off", channel: 2, note: 127, velocity: 65 });
  assert.deepEqual(parse([0xb3, 90, 127]), { type: "intensity", channel: 4, value: 127 });
  for (const [lsb, msb, value] of [[0, 0, -8192], [0, 64, 0], [3, 64, 3], [127, 127, 8191]]) {
    assert.deepEqual(parse([0xe7, lsb, msb]), { type: "bend", channel: 8, value });
  }
  for (const cc of [120, 123]) assert.deepEqual(parse([0xbe, cc, 0]), { type: "panic", channel: 15 });
});

test("unrelated controls, clock, SysEx and malformed packets produce no event", () => {
  for (const data of [
    [], [0xf8], [0x90, 40], [0x90, 40, 17, 17], [0xf0, 0x7e, 0xf7], [0xb0, 7, 64], [0xa0, 60, 20],
    [0x190, 60, 127], [0x90, -1, 27], [0x90, 128, 80], [0xb0, 90, NaN], [0x90, 60, 0.5], [0x90, 60, 128],
  ]) assert.equal(parse(data), null);
});

function instrument() {
  const oscs = [], filters = [], gains = [];
  const param = () => ({
    value: 0, targets: [], ramps: [],
    setValueAtTime(value) { this.value = value; },
    setTargetAtTime(...args) { this.targets.push(args); },
    linearRampToValueAtTime(...args) { this.ramps.push(args); },
  });
  const node = () => ({
    connect(target) { this.output = target; return target; },
    disconnect() { this.output = null; },
  });
  const ctx = {
    state: "running", currentTime: 1, sampleRate: 48000,
    createPeriodicWave(real, imaginary) { return { real, imaginary }; },
    createGain() {
      const gain = { ...node(), gain: param() };
      gains.push(gain);
      return gain;
    },
    createBiquadFilter() {
      const filter = { ...node(), Q: param(), frequency: param(), detune: param() };
      filters.push(filter);
      return filter;
    },
    createOscillator() {
      const osc = {
        ...node(), frequency: param(), detune: param(), setPeriodicWave(wave) { this.wave = wave; },
        start(at) { this.startAt = at; }, stop(at = ctx.currentTime) { this.stopAt = at; },
      };
      oscs.push(osc);
      return osc;
    },
  };
  const input = node();
  const synth = new BiotronSynth(ctx, input);
  return { ctx, input, synth, oscs, filters, gains, midi: (...bytes) => synth.handle(parse(bytes)) };
}

test("a short tap still sounds, releases, and disconnects from the supplied Studio bus", () => {
  const { ctx, input, oscs, filters, gains, synth, midi } = instrument();
  midi(0x90, 69, 127);
  const [osc] = oscs, [master, env] = gains;
  assert.equal(osc.frequency.value, 440);
  assert.equal(osc.output, filters[0]);
  assert.equal(filters[0].output, env);
  assert.equal(env.output, master);
  assert.equal(master.output, input);
  assert.equal(master.gain.value, 0.7);
  synth.setLevel(2);
  synth.setLevel(NaN);
  synth.setLevel(-0.5);
  assert.deepEqual(master.gain.targets.map(t => t[0]), [1, 0]);
  const [peak, attackEnd] = env.gain.ramps[0];
  assert.ok(peak > 0 && peak < 1 / 8);
  const timeout = osc.stopAt;
  midi(0x90, 69, 0);
  assert.ok(osc.startAt === ctx.currentTime && osc.stopAt > attackEnd && osc.stopAt < timeout);
  assert.equal(env.gain.targets.at(-1)[0], 0);
  assert.ok(env.gain.targets.at(-1)[1] >= attackEnd);
  osc.onended();
  assert.ok([osc, filters[0], env].every(node => node.output === null));
  assert.equal(master.output, input);
});

test("CC90 and ±2-semitone bend affect new and sounding notes only on their channel", () => {
  const { oscs, filters, midi } = instrument();
  midi(0xb0, 90, 0);
  midi(0xe0, 0, 0);
  midi(0x90, 60, 90);
  midi(0x91, 60, 90);
  assert.equal(oscs[0].detune.value, -200);
  assert.equal(oscs[1].detune.value, 0);
  assert.ok(filters[0].frequency.value < filters[1].frequency.value);
  midi(0xb0, 90, 127);
  midi(0xe0, 127, 127);
  assert.ok(filters[0].frequency.targets[0][0] > filters[1].frequency.value);
  assert.equal(oscs[0].detune.targets[0][0], 200);
  assert.deepEqual(oscs[1].detune.targets, []);
  assert.deepEqual(filters[1].frequency.targets, []);
  midi(0xb0, 120, 0);
  assert.equal(oscs[0].output, null);
  assert.ok(oscs[1].output);
  midi(0x90, 60, 90);
  assert.equal(oscs[2].detune.value, 0);
  assert.equal(filters[2].frequency.value, filters[1].frequency.value);
});

test("retrigger, voice switch, bounded release tails and panic leave no hanging notes", () => {
  const { oscs, gains, ctx, midi, synth } = instrument();
  midi(0x90, 60, 127);
  const timeout = oscs[0].stopAt;
  assert.ok(Number.isFinite(timeout));
  ctx.currentTime += 0.1;
  synth.setVoice("pluck");
  midi(0x90, 60, 32);
  assert.ok(oscs[0].stopAt < timeout && oscs[0].stopAt > ctx.currentTime);
  assert.ok(gains[2].gain.ramps[0][0] < gains[1].gain.ramps[0][0]);
  synth.setVoice("glass");
  midi(0x90, 62, 64);
  assert.equal(new Set(oscs.map(osc => osc.wave)).size, 3);
  const lateEnd = oscs[0].onended;
  for (let i = 0; i < 100; i++) {
    midi(0x90, i, 110);
    midi(0x80, i, 0);
  }
  lateEnd();
  assert.equal(oscs.filter(osc => osc.output).length, 8);
  synth.panic();
  assert.ok(oscs.every(osc => osc.output === null && osc.onended === null));
  ctx.state = "suspended";
  midi(0x90, 69, 127);
  assert.equal(oscs.length, 103);
  ctx.state = "running";
  midi(0x90, 69, 127);
  assert.ok(oscs.at(-1).output);
  synth.dispose();
  synth.dispose();
  midi(0x90, 69, 127);
  assert.equal(oscs.length, 104);
  assert.ok([...oscs, ...gains].every(node => node.output === null));
  assert.equal(ctx.state, "running");
});
