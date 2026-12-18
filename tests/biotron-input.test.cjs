/* eslint-disable @typescript-eslint/no-require-imports -- Exercise Web MIDI with synthetic input ports in Node. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { getEventListeners } = require("node:events");
const { MidiInput } = require("../src/lib/studio/midiInput");

function mockGlobal(t, key, value) {
  const original = Object.getOwnPropertyDescriptor(globalThis, key);
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, key, original);
    else delete globalThis[key];
  });
}

function setup(t) {
  const access = new EventTarget();
  access.inputs = new Map();
  const changed = () => access.dispatchEvent(new Event("statechange"));
  function add(id, name) {
    const port = Object.assign(new EventTarget(), {
      id, name, state: "connected", connection: "closed", opens: 0,
      async open() {
        this.opens++;
        await this.wait;
        this.connection = this.state === "connected" ? "open" : "pending";
        changed();
        return this;
      },
      async close() {
        this.connection = "closed";
        changed();
        return this;
      },
      send(data) { this.dispatchEvent(Object.assign(new Event("midimessage"), { data })); },
      unplug() {
        this.state = "disconnected";
        access.inputs.delete(this.id);
        changed();
      },
    });
    access.inputs.set(id, port);
    changed();
    return port;
  }
  const states = [], messages = [], requests = [];
  let silences = 0;
  const input = new MidiInput(state => states.push(state), data => messages.push(data), () => silences++);
  const browser = {
    async requestMIDIAccess(options) {
      requests.push(options);
      await this.wait;
      return access;
    },
  };
  mockGlobal(t, "navigator", browser);
  return {
    input, add, access, browser, states, messages, requests,
    get state() { return states.at(-1); },
    get silences() { return silences; },
  };
}

const flush = () => new Promise(setImmediate);
const note = new Uint8Array([0x90, 60, 100]);

test("MIDI permission is lazy and only the first Biotron input is opened", async t => {
  const run = setup(t);
  const other = run.add("x", "Keyboard");
  const board = run.add("a", "Playtronica BIOTRON");
  const second = run.add("b", "Biotron 2");
  assert.deepEqual(run.requests, []);
  await run.input.connect();
  assert.deepEqual(run.requests, [{ sysex: false }]);
  assert.deepEqual(run.states.map(s => s.status), ["requesting", "opening", "ready"]);
  assert.equal(run.state.selectedId, "a");
  assert.equal(run.state.ports.length, 3);
  assert.deepEqual([other.opens, board.opens, second.opens], [0, 1, 0]);
  other.send(note);
  second.send(note);
  board.send(null);
  board.send(note);
  assert.deepEqual(run.messages, [note]);
  assert.equal(run.states.length, 3, "MIDI traffic leaves connection state alone");

  await run.input.select("b");
  assert.equal(run.silences, 1);
  assert.equal(board.connection, "closed");
  assert.equal(run.state.selectedId, "b");
  board.send(note);
  second.send(note);
  assert.deepEqual(run.messages, [note, note]);
  run.input.disconnect();
  assert.deepEqual(run.state, { ports: [], selectedId: null, status: "idle", error: null });
  assert.equal(run.silences, 2);
  assert.equal(getEventListeners(second, "midimessage").length, 0);
  assert.equal(getEventListeners(run.access, "statechange").length, 0);
  await run.input.connect();
  assert.equal(run.state.selectedId, "a");
  const count = run.states.length;
  run.input.dispose();
  await run.input.connect();
  board.send(note);
  assert.equal(run.messages.length, 2);
  assert.equal(run.states.length, count);
  assert.equal(run.silences, 3);
  assert.equal(board.connection, "closed");
});

test("hotplug waits for a named Biotron or manual selection and restores only the chosen input", async t => {
  const run = setup(t);
  await run.input.connect();
  assert.equal(run.state.status, "select");
  assert.deepEqual(run.state.ports, []);
  const manual = run.add("1", "MIDIIN2");
  run.add("2", "Biotronic");
  run.add("3", null);
  assert.equal(run.state.selectedId, null);
  assert.deepEqual(run.state.ports.map(p => p.name), ["MIDIIN2", "Biotronic", "MIDI input 3"]);
  const board = run.add("4", "Biotron");
  await flush();
  assert.equal(run.state.selectedId, "4");
  await run.input.select("1");
  const updates = run.states.length;
  manual.unplug();
  assert.equal(run.states.length, updates + 1, "ignore the port's close event on unplug");
  assert.equal(run.state.selectedId, null);
  assert.equal(run.state.status, "select");
  assert.equal(run.silences, 2);
  assert.equal(board.opens, 1);
  manual.send(note);
  const returned = run.add("1", "MIDIIN2");
  await flush();
  assert.equal(run.state.status, "ready");
  assert.equal(run.state.selectedId, "1");
  returned.send(note);
  assert.deepEqual(run.messages, [note]);
  await returned.close();
  assert.equal(run.state.status, "error");
  assert.equal(run.silences, 3);
  assert.equal(getEventListeners(returned, "midimessage").length, 0);
});

test("busy inputs stay selectable without a statechange retry loop", async t => {
  const run = setup(t);
  const board = run.add("a", "Biotron");
  board.wait = Promise.reject(new DOMException("busy", "NotAllowedError"));
  await run.input.connect();
  assert.equal(run.state.status, "error");
  assert.equal(run.state.selectedId, null);
  assert.match(run.state.error, /other MIDI apps/);
  run.add("b", "MIDIIN2");
  assert.equal(board.opens, 1);
  assert.equal(run.state.ports.length, 2);
  await run.input.select("b");
  assert.equal(run.state.status, "ready");
  assert.equal(run.state.error, null);
});

test("late permission grants and denials are ignored across disconnect and disposal", async t => {
  const run = setup(t);
  const board = run.add("a", "Biotron");
  const grant = Promise.withResolvers();
  run.browser.wait = grant.promise;
  const first = run.input.connect();
  run.input.disconnect();
  const deny = Promise.withResolvers();
  run.browser.wait = deny.promise;
  const second = run.input.connect();
  grant.resolve();
  await first;
  assert.equal(board.opens, 0);
  assert.equal(run.state.status, "requesting");
  run.input.dispose();
  const count = run.states.length;
  deny.reject(new DOMException("blocked", "SecurityError"));
  await second;
  assert.equal(run.states.length, count);
  assert.equal(getEventListeners(run.access, "statechange").length, 0);
});

test("a late open cannot take over a newer selection or stay open after disposal", async t => {
  const run = setup(t);
  const a = run.add("a", "Biotron");
  const b = run.add("b", "MIDIIN2");
  const first = Promise.withResolvers();
  a.wait = first.promise;
  const opening = run.input.connect();
  await flush();
  assert.equal(run.state.status, "opening");
  await run.input.select("b");
  first.resolve();
  await opening;
  assert.equal(run.state.selectedId, "b");
  assert.equal(a.connection, "closed");
  a.send(note);
  b.send(note);
  assert.deepEqual(run.messages, [note]);
  const last = Promise.withResolvers();
  a.wait = last.promise;
  const pending = run.input.select("a");
  run.input.dispose();
  const count = run.states.length;
  last.resolve();
  await pending;
  assert.equal(a.connection, "closed");
  assert.equal(run.states.length, count);
  assert.equal(getEventListeners(a, "midimessage").length, 0);
});

test("insecure pages, missing Web MIDI and denied access have separate recovery advice", async t => {
  const run = setup(t);
  mockGlobal(t, "isSecureContext", false);
  await run.input.connect();
  assert.match(run.state.error, /HTTPS/);
  assert.deepEqual(run.requests, []);
  globalThis.isSecureContext = true;
  run.browser.wait = Promise.reject(new DOMException("blocked", "SecurityError"));
  await run.input.connect();
  assert.match(run.state.error, /site settings/);
  delete run.browser.requestMIDIAccess;
  await run.input.connect();
  assert.match(run.state.error, /Web MIDI is unavailable/);
});
