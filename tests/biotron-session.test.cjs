/* eslint-disable @typescript-eslint/no-require-imports -- Exercise the MIDI-to-synth session with synthetic hardware. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { getEventListeners } = require("node:events");
const { BiotronSession } = require("../src/lib/studio/biotronSession");

const flush = () => new Promise(setImmediate);

function setup(t) {
  const access = Object.assign(new EventTarget(), { inputs: new Map() });
  const port = Object.assign(new EventTarget(), {
    id: "board", name: "Biotron", state: "connected", async open() {}, async close() {},
  });
  const plug = connected => {
    if (connected) access.inputs.set(port.id, port);
    else access.inputs.delete(port.id);
    access.dispatchEvent(new Event("statechange"));
  };
  plug(true);
  const send = (...bytes) => port.dispatchEvent(Object.assign(new Event("midimessage"), { data: Uint8Array.from(bytes) }));
  const midi = Promise.withResolvers(), audio = Promise.withResolvers();
  const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { requestMIDIAccess: () => midi.promise } });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "navigator", original);
    else delete globalThis.navigator;
  });

  const playing = new Set(), states = [], activity = [];
  const param = () => ({ setTargetAtTime() {}, setValueAtTime() {}, linearRampToValueAtTime() {} });
  const node = () => ({ connect() {}, disconnect() {}, gain: param(), frequency: param(), detune: param(), Q: param() });
  const ctx = Object.assign(new EventTarget(), {
    state: "running", currentTime: 0, sampleRate: 48000, createGain: node, createBiquadFilter: node, createPeriodicWave() {},
    createOscillator: () => ({
      ...node(), setPeriodicWave() {}, start() { playing.add(this); },
      stop(at) { if (at === undefined) playing.delete(this); },
    }),
  });
  const engine = {
    ctx, hasInstrument: false, attachments: 0,
    attachInstrument() { this.hasInstrument = true; this.attachments++; return node(); },
    detachInput() { this.hasInstrument = false; },
  };
  const session = new BiotronSession(() => audio.promise, state => states.push(state.status), event => activity.push(event));
  t.after(() => session.dispose());
  session.connect();
  return { session, engine, states, activity, playing, send, plug, port, ctx,
    grantMidi: () => midi.resolve(access), startAudio: () => audio.resolve(engine) };
}

for (const first of ["grantMidi", "startAudio"]) {
  const last = first === "grantMidi" ? "startAudio" : "grantMidi";
  test(`Biotron waits for both resources when ${first} finishes first`, async t => {
    const run = setup(t);
    run[first]();
    await flush();
    run.send(0x90, 60, 100);
    assert.equal(run.states.includes("ready"), false);
    assert.equal(run.engine.attachments, 0);
    assert.deepEqual(run.activity, []);
    run[last]();
    await flush();
    assert.equal(run.states.at(-1), "ready");
    assert.equal(run.engine.attachments, 1);
    run.send(0x90, 60, 100);
    assert.equal(run.playing.size, 1);
  });

  for (const action of ["disconnect", "dispose"]) {
    test(`late ${last} cannot reopen a Biotron session after ${action}`, async t => {
      const run = setup(t);
      run[first]();
      await flush();
      run.session[action]();
      const count = run.states.length;
      run[last]();
      await flush();
      assert.equal(run.states.length, count);
      assert.equal(run.engine.attachments, 0);
      assert.equal(getEventListeners(run.ctx, "statechange").length, 0);
      assert.equal(getEventListeners(run.port, "midimessage").length, 0);
    });
  }
}

test("a stale connect after disposal cannot reattach Studio to the last ready port", async t => {
  const run = setup(t);
  run.grantMidi();
  run.startAudio();
  await flush();
  assert.equal(run.states.at(-1), "ready");
  run.session.dispose();
  const count = run.states.length;
  run.session.connect();
  await flush();
  assert.equal(run.engine.attachments, 1);
  assert.equal(run.engine.hasInstrument, false);
  assert.equal(run.states.length, count);
  assert.equal(getEventListeners(run.ctx, "statechange").length, 0);
});

test("a channel switch silences old notes and filters both the synth and MIDI readout", async t => {
  const run = setup(t);
  run.grantMidi();
  run.startAudio();
  await flush();
  run.send(0x90, 60, 100);
  run.send(0x9f, 60, 100);
  assert.equal(run.playing.size, 2);
  run.session.setChannel(16);
  assert.equal(run.playing.size, 0);
  run.send(0x90, 60, 100);
  run.send(0xb0, 90, 127);
  assert.equal(run.playing.size, 0);
  assert.equal(run.activity.at(-1), null);
  run.send(0xbf, 90, 67);
  assert.deepEqual(run.activity.at(-1), { type: "intensity", channel: 16, value: 67 });
  run.send(0x9f, 60, 100);
  assert.equal(run.playing.size, 1);
  run.session.panic();
  assert.equal(run.playing.size, 0);
  assert.equal(run.activity.at(-1), null);
});

test("unplug silences a held note, hotplug reattaches once and a closed context releases the port", async t => {
  const run = setup(t);
  run.grantMidi();
  run.startAudio();
  await flush();
  run.send(0x90, 60, 100);
  run.plug(false);
  assert.equal(run.playing.size, 0);
  assert.equal(run.engine.hasInstrument, false);
  assert.equal(run.states.at(-1), "select");
  run.plug(true);
  await flush();
  assert.equal(run.engine.attachments, 2);
  run.send(0x90, 60, 100);
  assert.equal(run.playing.size, 1);
  run.ctx.state = "closed";
  run.ctx.dispatchEvent(new Event("statechange"));
  assert.equal(run.states.at(-1), "error");
  assert.equal(run.playing.size, 0);
  assert.equal(run.engine.hasInstrument, false);
  assert.equal(getEventListeners(run.port, "midimessage").length, 0);
});
