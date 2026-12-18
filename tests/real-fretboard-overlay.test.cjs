/* eslint-disable @typescript-eslint/no-require-imports -- Executes the real client component with controlled React and media primitives. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const { GUITAR_STANDARD, BASS_STANDARD } = require("../src/lib/instrument/profile");

const compile = ts.transpileModule(fs.readFileSync(require.resolve("../src/components/RealFretboardOverlay.tsx"), "utf8"), {
  fileName: "RealFretboardOverlay.tsx",
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

function descendants(node) {
  if (Array.isArray(node)) return node.flatMap(descendants);
  if (node === null || typeof node !== "object") return [];
  return [node, ...descendants(node.props?.children)];
}

function textOf(node) {
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (typeof node === "string" || typeof node === "number") return String(node);
  return node && typeof node === "object" ? textOf(node.props?.children) : "";
}

function sourceWithTrack(track = { id: "camera-1", readyState: "live", enabled: true, muted: false }) {
  return { getVideoTracks: () => [track] };
}

function setup({ cameraAvailable = true, profile = GUITAR_STANDARD, fretCount = 11 } = {}) {
  const states = [], refs = [], effects = [];
  const scheduled = new Map();
  let stateIndex = 0, refIndex = 0, effectIndex = 0;
  let pendingEffects = [], dirty = false, mounted = true;
  let now = 0, nextFrame = 1, tree;
  let tilt = null;
  const surface = { clientWidth: 1000, clientHeight: 600 };
  const markingButton = { focus() {} };
  const video = {
    videoWidth: cameraAvailable ? 2000 : 0,
    videoHeight: cameraAvailable ? 1000 : 0,
    readyState: cameraAvailable ? 2 : 0,
    paused: !cameraAvailable, ended: false, currentTime: 0,
    srcObject: cameraAvailable ? sourceWithTrack() : null,
  };
  const marks = [], lines = [], labels = [];
  let pathPoints = [], snapshotDraws = 0, seedCount = 0;
  const ctx = {
    save() {}, restore() {}, translate() {}, scale() {}, drawImage() { snapshotDraws++; },
    setTransform() {},
    clearRect() { marks.length = 0; lines.length = 0; labels.length = 0; snapshotDraws = 0; },
    measureText: (value) => ({ width: value.length * 7 }),
    beginPath() { pathPoints = []; }, closePath() {}, moveTo(x, y) { pathPoints.push({ x, y }); }, lineTo(x, y) { pathPoints.push({ x, y }); },
    stroke() { if (pathPoints.length === 2) lines.push({ points: [...pathPoints], color: this.strokeStyle }); }, fill() {},
    strokeText() {}, fillText(value) { labels.push(value); },
    arc(x, y, radius) { marks.push({ x, y, radius, color: this.fillStyle }); },
  };
  const canvas = { width: 0, height: 0, getContext: () => ctx };
  const props = {
    profile,
    videoRef: { current: video },
    handsRef: { current: [] },
    handsUpdatedAtRef: { current: -Infinity },
    targetRef: { current: null },
    pitch: {
      frameRef: { current: null },
      context: { currentTime: 0, state: "running" },
      status: "running",
      tuning: { gateDb: -60, clarityThreshold: 0.85 },
    },
    ready: cameraAvailable, trackingLoading: false, trackingError: null,
  };
  let seedPoints = null;
  let automaticPose = true;
  const neck = {
    poseRef: { current: null }, snapshotRef: { current: null }, replacementRef: { current: null },
    status: "idle", error: null, proposal: null,
    freeze() {
      this.reset();
      this.snapshotRef.current = { canvas: {}, width: 1000, height: 500, rgba: new Uint8ClampedArray(), capturedAt: now, mediaTime: video.currentTime,
        camera: { video, source: video.srcObject, track: video.srcObject?.getVideoTracks()[0] ?? null, width: video.videoWidth, height: video.videoHeight } };
      return true;
    },
    find() {
      this.freeze();
      this.proposal = { points: [{ x: .2, y: .3 }, { x: .2, y: .7 }, { x: .8, y: .3 }, { x: .8, y: .7 }], wireCount: fretCount,
        frets: Array.from({ length: fretCount }, (_, i) => ({ a: { x: .2 + .6 * i / (fretCount - 1), y: .3 }, b: { x: .2 + .6 * i / (fretCount - 1), y: .7 } })) };
      this.status = "proposal";
    },
    seed(points) { seedCount++; seedPoints = points; this.snapshotRef.current = null; this.proposal = null; this.status = "searching"; },
    reset() { this.poseRef.current = null; this.snapshotRef.current = null; this.replacementRef.current = null; seedPoints = null; this.proposal = null; this.status = "idle"; },
    pause() { this.reset(); this.status = "paused"; },
    resume() { this.reset(); this.error = null; },
  };
  const react = {
    useRef(initial) { return refs[refIndex++] ??= { current: initial }; },
    useState(initial) {
      const i = stateIndex++;
      if (!(i in states)) states[i] = initial;
      return [states[i], (next) => {
        const value = typeof next === "function" ? next(states[i]) : next;
        if (!Object.is(value, states[i])) { states[i] = value; dirty = true; }
      }];
    },
    useEffect(effect, deps) {
      const i = effectIndex++, previous = effects[i];
      if (!previous || deps.some((dep, j) => !Object.is(dep, previous.deps[j]))) {
        pendingEffects.push(() => {
          previous?.cleanup?.();
          effects[i] = { deps, cleanup: effect() };
        });
      }
    },
  };
  const jsx = (type, elementProps) => ({ type, props: elementProps });
  const loaded = { exports: {} };
  new Function("require", "module", "exports", "requestAnimationFrame", "cancelAnimationFrame", "performance", "window", compile)(
    (name) => name === "react" ? react : name === "react/jsx-runtime" ? { jsx, jsxs: jsx, Fragment: "fragment" }
      : name === "@/lib/headMotion" ? { useHeadMotion: () => tilt }
      : name === "@/hooks/useNeckTracking" ? { useNeckTracking: () => neck } : require(name),
    loaded, loaded.exports,
    (callback) => { const id = nextFrame++; scheduled.set(id, callback); return id; },
    (id) => scheduled.delete(id), { now: () => now }, { devicePixelRatio: 1 },
  );
  function render() {
    if (!mounted) return;
    stateIndex = refIndex = effectIndex = 0;
    dirty = false;
    pendingEffects = [];
    tree = loaded.exports.default(props);
    for (const element of descendants(tree)) {
      const ref = element.props?.ref;
      if (ref && typeof ref === "object") {
        ref.current = element.type === "canvas" ? canvas : element.type === "video" ? video : element.type === "button" ? markingButton : surface;
      }
    }
    pendingEffects.forEach((effect) => effect());
  }
  function flush() {
    for (let attempts = 0; dirty && attempts < 10; attempts++) render();
    assert.equal(dirty, false, "component effects settle without a render loop");
  }
  render();
  return {
    props, video, marks, lines, labels, neck,
    get snapshotDraws() { return snapshotDraws; },
    get seedCount() { return seedCount; },
    render,
    setTilt(degrees) { tilt = degrees; render(); },
    acquire() { neck.find(); render(); flush(); },
    get referencePoints() { return seedPoints; },
    trackPose(points, at) { automaticPose = false; neck.poseRef.current = points ? { points, capturedAt: at, mediaTime: video.currentTime } : null; },
    get tree() { return tree; },
    get text() { return textOf(tree); },
    readout(label) {
      const paragraph = descendants(tree).find((node) => node.type === "p" && textOf(node).startsWith(label));
      assert.ok(paragraph, `${label} readout exists`);
      return textOf(paragraph);
    },
    button(label) {
      return descendants(tree).find((node) => node.type === "button" && textOf(node) === label);
    },
    clickButton(label) {
      const button = this.button(label);
      assert.ok(button, `${label} button exists`);
      assert.ok(!button.props.disabled, `${label} is enabled`);
      button.props.onClick();
      render();
      flush();
    },
    frame(time, performanceTime = time, flushUpdates = true) {
      now = performanceTime;
      if (automaticPose && seedPoints) {
        neck.poseRef.current = { points: seedPoints, capturedAt: now, mediaTime: video.currentTime };
        neck.status = "tracking";
      }
      props.pitch.context.currentTime = performanceTime / 1000;
      const callbacks = [...scheduled.values()];
      scheduled.clear();
      callbacks.forEach((callback) => callback(time));
      if (flushUpdates) flush();
    },
    hear(midi, at) {
      props.pitch.frameRef.current = {
        t: at / 1000, hz: 440 * 2 ** ((midi - 69) / 12), midi, midiFloat: midi, cents: 0, clarity: 0.98, rms: 0.1, db: -20,
      };
    },
    cleanup() {
      mounted = false;
      effects.forEach((effect) => effect.cleanup?.());
      assert.equal(scheduled.size, 0, "unmount cancels the component's animation frame");
    },
  };
}

function showHand(run, observedAt, point = { x: 0.65, y: 0.4 }) {
  const landmarks = Array.from({ length: 21 }, () => ({ x: .95, y: .95, z: 0 }));
  landmarks[8] = { ...point, z: 0 };
  run.props.handsRef.current = [{ landmarks, label: "Left", score: .99 }];
  run.props.handsUpdatedAtRef.current = observedAt;
}
function find(run) {
  assert.equal(run.button("Find fretboard"), undefined, "the camera does not require a Find click");
  run.acquire();
  assert.equal(run.seedCount, 1, "a valid proposal seeds tracking without numeric setup or confirmation");
  assert.ok(run.button("Pause neck tracking"));
}
const stringLines = run => run.lines.filter(line => line.color === "rgba(255,255,255,0.75)");
const fingerGuides = run => run.lines.filter(line => line.color === "#67e8f9");
const fretLines = run => run.lines.filter(line => line.color === "rgba(250,204,21,0.8)");

function expandedReference(run) {
  const points = [{ x: .1, y: .3 }, { x: .1, y: .7 }, { x: .9, y: .3 }, { x: .9, y: .7 }];
  return {
    proposal: { points, wireCount: 5,
      frets: [0, .15, .4, .7, 1].map(t => ({ a: { x: .1 + .8 * t, y: .3 }, b: { x: .1 + .8 * t, y: .7 } })) },
    camera: { video: run.video, source: run.video.srcObject, track: run.video.srcObject.getVideoTracks()[0],
      width: run.video.videoWidth, height: run.video.videoHeight },
  };
}

test("a wider tracked reference adopts its observed frets before drawing the new pose without reseeding", () => {
  const run = setup();
  find(run);
  run.frame(100);
  const replacement = expandedReference(run);
  run.neck.replacementRef.current = replacement;
  run.trackPose(replacement.proposal.points, 150);
  run.frame(150);
  assert.deepEqual(fretLines(run).map(line => Math.round(line.points[0].x)), [900, 780, 580, 340, 100]);
  assert.match(run.text, /5 observed fret lines/);
  assert.equal(run.seedCount, 1, "worker already seeded the expanded reference");
  run.frame(200);
  assert.deepEqual(fretLines(run).map(line => Math.round(line.points[0].x)), [900, 780, 580, 340, 100]);
  run.cleanup();
});

test("a slow coverage refresh updates reference metadata but waits for a fresh pose to draw", () => {
  const run = setup();
  find(run);
  run.frame(100);
  const replacement = expandedReference(run);
  run.neck.replacementRef.current = replacement;
  run.trackPose(null, 150);
  run.frame(500);
  assert.equal(fretLines(run).length, 0);
  run.trackPose(replacement.proposal.points, 550);
  run.frame(550);
  assert.deepEqual(fretLines(run).map(line => Math.round(line.points[0].x)), [900, 780, 580, 340, 100]);
  run.cleanup();
});

test("a deferred React render cannot put the old fret set onto the expanded pose", () => {
  const run = setup();
  find(run);
  run.frame(100);
  const replacement = expandedReference(run);
  run.neck.replacementRef.current = replacement;
  run.trackPose(replacement.proposal.points, 150);
  run.frame(150, 150, false);
  run.frame(200);
  assert.deepEqual(fretLines(run).map(line => Math.round(line.points[0].x)), [900, 780, 580, 340, 100]);
  run.cleanup();
});

test("coverage metadata from a previous camera cannot establish a new neck reference", () => {
  const run = setup();
  find(run);
  run.frame(100);
  const replacement = expandedReference(run);
  run.video.srcObject = sourceWithTrack();
  run.neck.replacementRef.current = replacement;
  run.trackPose(replacement.proposal.points, 150);
  run.frame(150);
  assert.equal(fretLines(run).length, 0);
  assert.equal(run.seedCount, 1);
  run.cleanup();
});

test("the heard note remains independent without a decoded camera image", () => {
  const run = setup({ cameraAvailable: false });
  run.hear(45, 90);
  run.frame(100);
  assert.equal(run.readout("Heard"), "Heard · A2");
  assert.match(run.readout("Seen"), /No fresh hands visible/);
  assert.equal(run.marks.length, 0);
  run.cleanup();
});

test("fresh mirrored hand landmarks appear before finding a fretboard", () => {
  const run = setup();
  showHand(run, 100);
  run.frame(100);
  assert.equal(run.marks.length, 21);
  const index = run.marks.find(mark => mark.radius === 4 && mark.x === 350);
  assert.ok(index, "sensor-right fingertip is rendered on the mirrored display's left");
  assert.equal(index.y, 250, "the camera letterbox is respected");
  assert.equal(index.color, "#c4b5fd");
  assert.deepEqual(run.labels, [], "finger names remain in the readout instead of overlapping the camera dots");
  assert.equal(stringLines(run).length, 0);
  assert.match(run.readout("Seen"), /Hand landmarks visible/);
  assert.equal(descendants(run.tree).filter(node => node.type === "input").length, 0);
  assert.equal(run.button("Mark manually"), undefined);
  assert.doesNotMatch(run.text, /wire 0|wire 7|first wire|last wire|0–7/i);
  run.cleanup();
});

for (const profile of [GUITAR_STANDARD, BASS_STANDARD]) {
  test(`${profile.stringCount} continuous strings and every observed fret are drawn without a default fret range`, () => {
    const run = setup({ profile, fretCount: 23 });
    find(run);
    run.frame(100);
    assert.equal(stringLines(run).length, profile.stringCount);
    assert.equal(fretLines(run).length, 23);
    assert.match(run.text, /23 observed fret lines/);
    assert.ok(run.text.includes(`${profile.stringCount}-string guide`));
    run.frame(150);
    assert.equal(run.seedCount, 1, "renders do not repeatedly seed the same proposal");
    run.cleanup();
  });
}

test("only observed irregular fret segments are reprojected with the tracked neck", () => {
  const run = setup();
  const originalFind = run.neck.find;
  run.neck.find = function () {
    originalFind.call(this);
    this.proposal.frets = [0, .15, .42, 1].map(t => ({ a: { x: .2 + .6 * t, y: .3 }, b: { x: .2 + .6 * t, y: .7 } }));
    this.proposal.wireCount = 4;
  };
  find(run);
  run.frame(100);
  assert.deepEqual(fretLines(run).map(line => Math.round(line.points[0].x)), [800, 710, 548, 200]);
  const shifted = run.referencePoints.map(point => ({ x: point.x + .05, y: point.y + .05 }));
  run.trackPose(shifted, 150);
  run.frame(150);
  assert.equal(fretLines(run).length, 4, "gaps between observed wires are never filled with invented frets");
  assert.deepEqual(fretLines(run).map(line => Math.round(line.points[0].x)), [750, 660, 498, 150]);
  run.cleanup();
});

test("tilt enlarges the current guitar or bass target and releases it at center or on disconnect", () => {
  for (const profile of [GUITAR_STANDARD, BASS_STANDARD]) {
    const run = setup({ profile });
    run.props.targetRef.current = { string: 1, fret: 2, midi: profile.tuning[1] + 2 };
    run.frame(100);
    const target = () => descendants(run.tree).find(node => node.type === "p" && textOf(node).startsWith("Target ·"));
    const hint = textOf(target());
    assert.match(hint, /fret 2/);
    for (const degrees of [-25, 25, 10, 3, null]) {
      run.setTilt(degrees);
      assert.equal(textOf(target()), hint);
      const size = target().props.style?.fontSize;
      if (Math.abs(degrees) === 25) assert.equal(size, "2rem");
      else if (degrees === 10) assert.ok(parseFloat(size) > 0.75 && parseFloat(size) < 2);
      else assert.equal(size, undefined);
    }
    run.cleanup();
  }
});

test("on-neck fingertips remain observations independent of lesson targets and heard pitch", () => {
  const run = setup();
  find(run);
  showHand(run, 100);
  run.hear(45, 100);
  run.props.targetRef.current = { string: 1, fret: 2, midi: 47 };
  run.frame(100);
  assert.equal(run.readout("Seen"), "Seen · Index visible on neck");
  assert.equal(run.readout("Heard"), "Heard · A2");
  assert.equal(run.marks.filter(mark => mark.radius === 6).length, 1);
  assert.match(run.text, /string contact is not measured/);
  assert.match(run.text, /Target · B2/);
  assert.equal(run.marks.some(mark => mark.radius === 15), false, "no target ring is placed without absolute fret identity");
  run.props.targetRef.current = { string: 0, fret: 17, midi: 57 };
  run.hear(60, 150);
  showHand(run, 150);
  run.frame(150);
  assert.equal(run.readout("Seen"), "Seen · Index near A");
  assert.equal(run.readout("Heard"), "Heard · C4");
  assert.doesNotMatch(run.text, /Pitch fits|agrees|Near E fret/);
  run.props.targetRef.current = null;
  run.props.pitch.frameRef.current = null;
  showHand(run, 200);
  run.frame(200);
  assert.equal(run.readout("Seen"), "Seen · Index near A");
  run.cleanup();
});

test("a guide needs two distinct observations, follows the mirrored string and never moves the raw dot", () => {
  const run = setup();
  find(run);
  showHand(run, 100);
  run.frame(100);
  run.frame(140);
  assert.equal(fingerGuides(run).length, 0, "repainting one hand cannot establish a string");
  showHand(run, 170);
  run.frame(180);
  const [guide] = fingerGuides(run);
  assert.equal(fingerGuides(run).length, 1);
  assert.equal(Math.round((guide.points[0].x + guide.points[1].x) / 2), 350);
  assert.equal(Math.round(guide.points[0].y), 240);
  assert.equal(run.marks.find(mark => mark.radius === 6).y, 250);
  for (const time of [220, 260]) {
    showHand(run, time, { x: .65, y: .42 }); // exactly between A and D
    run.frame(time);
    assert.equal(fingerGuides(run).length, 0);
    assert.equal(run.readout("Seen"), "Seen · Index visible on neck");
  }
  for (const time of [300, 340]) {
    showHand(run, time, { x: .65, y: .46 });
    run.frame(time);
    assert.equal(fingerGuides(run).length, time === 340 ? 1 : 0);
  }
  assert.equal(run.readout("Seen"), "Seen · Index near D");
  run.cleanup();
});

for (const profile of [GUITAR_STANDARD, BASS_STANDARD]) {
  test(`${profile.stringCount} strings follow perspective and reversed rails, including the outside strings`, () => {
    const run = setup({ profile });
    find(run);
    run.frame(50);
    const top = .32, bottom = .68;
    const points = [{ x: .2, y: .74 }, { x: .2, y: .26 }, { x: .8, y: .62 }, { x: .8, y: .38 }];
    for (const time of [100, 150]) {
      run.trackPose(points, time);
      showHand(run, time, { x: .5, y: top + .001 });
      const hand = run.props.handsRef.current[0];
      hand.score = 0.01; // handedness score isn't a per-tip confidence
      hand.landmarks[4] = { x: .5, y: bottom, z: 0 };
      hand.landmarks[12] = { x: .5, y: top + (bottom - top) / (profile.stringCount - 1), z: 0 };
      hand.landmarks[16] = { x: .5, y: bottom - .001, z: 0 };
      hand.landmarks[20] = { x: .5, y: top, z: NaN };
      run.frame(time);
    }
    assert.equal(fingerGuides(run).length, 3);
    assert.equal(run.readout("Seen"), profile === GUITAR_STANDARD
      ? "Seen · Thumb on neck / Index near low E / Middle near A / Ring near high E"
      : "Seen · Thumb on neck / Index near E / Middle near A / Ring near G");
    run.cleanup();
  });
}

test("a nearly upright neck retains dots without guessing which edge is the low string", () => {
  const run = setup();
  find(run);
  run.frame(50);
  for (const time of [100, 150]) {
    run.trackPose([{ x: .4, y: .1 }, { x: .6, y: .11 }, { x: .38, y: .9 }, { x: .58, y: .91 }], time);
    showHand(run, time, { x: .43, y: .5 });
    run.frame(time);
  }
  assert.equal(fingerGuides(run).length, 0);
  assert.equal(run.readout("Seen"), "Seen · Index visible on neck");
  run.cleanup();
});

test("swapped hand order keeps each finger on its own guide and duplicate handedness suppresses estimates", () => {
  const run = setup();
  find(run);
  showHand(run, 100, { x: .3, y: .38 });
  const left = run.props.handsRef.current[0];
  showHand(run, 100, { x: .7, y: .62 });
  const right = run.props.handsRef.current[0];
  right.label = "Right";
  run.props.handsRef.current = [left, right];
  run.frame(100);
  run.props.handsRef.current = [right, left];
  run.props.handsUpdatedAtRef.current = 150;
  run.frame(150);
  assert.equal(fingerGuides(run).length, 2);
  assert.equal(run.readout("Seen"), "Seen · Index near B / Index near A");
  right.label = "Left";
  run.props.handsUpdatedAtRef.current = 200;
  run.frame(200);
  assert.equal(fingerGuides(run).length, 0);
  assert.equal(run.marks.filter(mark => mark.radius === 6).length, 2);
  run.cleanup();
});

test("string evidence resets on loss, a different hand, a reference replacement or a long observation gap", () => {
  const run = setup();
  find(run);
  const observe = (time, count, label = "Left") => {
    showHand(run, time);
    run.props.handsRef.current[0].label = label;
    run.frame(time);
    assert.equal(fingerGuides(run).length, count, `at ${time}`);
  };
  observe(100, 0);
  observe(150, 1);
  observe(200, 0, "Right");
  observe(250, 1, "Right");
  run.props.handsRef.current = [];
  run.frame(300);
  observe(350, 0, "Right");
  observe(400, 1, "Right");
  observe(700, 0, "Right");
  observe(750, 1, "Right");
  const replacement = expandedReference(run);
  run.neck.replacementRef.current = replacement;
  run.trackPose(replacement.proposal.points, 800);
  observe(800, 0, "Right");
  observe(850, 1, "Right");
  run.trackPose(null, 900);
  observe(900, 0, "Right");
  run.trackPose(replacement.proposal.points, 950);
  observe(950, 0, "Right");
  run.cleanup();
});

test("neck loss hides the grid while fresh raw hand landmarks remain visible, then reacquires", () => {
  const run = setup();
  find(run);
  const reference = run.referencePoints;
  showHand(run, 100);
  run.frame(100);
  assert.equal(run.marks.filter(mark => mark.radius === 6).length, 1);
  run.trackPose(null, 150);
  showHand(run, 150);
  run.frame(150);
  assert.equal(run.marks.length, 21);
  assert.equal(run.marks.filter(mark => mark.radius === 6).length, 0);
  assert.equal(stringLines(run).length, 0);
  assert.equal(fretLines(run).length, 0);
  assert.match(run.readout("Seen"), /Hand landmarks visible/);
  run.trackPose(reference, 200);
  showHand(run, 200);
  run.frame(200);
  assert.equal(stringLines(run).length, 6);
  assert.equal(run.marks.filter(mark => mark.radius === 6).length, 1);
  run.cleanup();
});

test("background detection never covers live video or interrupts live hand landmarks", () => {
  const run = setup();
  showHand(run, 100);
  run.frame(100);
  run.neck.find = function () { this.freeze(); this.status = "detecting"; };
  run.acquire();
  showHand(run, 150);
  run.frame(150);
  assert.equal(run.snapshotDraws, 0);
  assert.equal(run.marks.length, 21);
  assert.equal(stringLines(run).length, 0);
  run.clickButton("Pause neck tracking");
  showHand(run, 200);
  run.frame(200);
  assert.equal(run.marks.length, 21);
  assert.equal(run.snapshotDraws, 0);
  assert.ok(run.button("Resume neck tracking"));
  run.cleanup();
});

test("automatic reacquisition replaces the observed fret set without retaining the previous grid", () => {
  const run = setup({ fretCount: 11 });
  find(run);
  showHand(run, 100);
  run.frame(100);
  assert.equal(fretLines(run).length, 11);
  run.neck.freeze();
  run.neck.status = "detecting";
  run.render();
  showHand(run, 150);
  run.frame(150);
  assert.equal(fretLines(run).length, 0);
  assert.equal(run.marks.length, 21);
  assert.equal(run.snapshotDraws, 0);
  const detect = run.neck.find;
  run.neck.find = function () {
    detect.call(this);
    this.proposal.frets = this.proposal.frets.filter((_, i) => [0, 3, 7, 10].includes(i));
    this.proposal.wireCount = 4;
  };
  run.acquire();
  showHand(run, 200);
  run.frame(200);
  assert.equal(run.seedCount, 2);
  assert.equal(stringLines(run).length, 6);
  assert.equal(fretLines(run).length, 4);
  assert.equal(run.marks.length, 21);
  assert.equal(run.snapshotDraws, 0);
  run.cleanup();
});

test("a proposal arriving after a camera switch cannot seed the replacement camera", () => {
  const run = setup();
  const detect = run.neck.find;
  run.neck.find = function () { this.freeze(); this.status = "detecting"; };
  run.acquire();
  const oldSnapshot = run.neck.snapshotRef.current;
  run.video.srcObject = sourceWithTrack({ id: "replacement", readyState: "live", enabled: true, muted: false });
  detect.call(run.neck);
  run.neck.snapshotRef.current = oldSnapshot;
  run.render();
  run.frame(100);
  assert.equal(run.seedCount, 0);
  assert.equal(stringLines(run).length, 0);
  assert.match(run.text, /camera changed or stopped/i);
  assert.ok(run.button("Pause neck tracking"));
  run.cleanup();
});

test("stale or unsynchronized observations never become current on-neck placements", () => {
  const run = setup();
  find(run);
  showHand(run, 100);
  run.frame(100);
  run.hear(45, 490);
  run.frame(150, 500);
  assert.equal(run.marks.length, 0, "wall-clock age wins over an older RAF timestamp");
  assert.equal(run.readout("Heard"), "Heard · A2");
  showHand(run, 500);
  run.trackPose(run.referencePoints, 350);
  run.frame(550);
  assert.equal(run.marks.length, 21);
  assert.equal(run.marks.filter(mark => mark.radius === 6).length, 0, "fresh but misaligned camera times are raw hands only");
  run.trackPose([{ x: .5, y: .5 }, { x: .5, y: .5 }, { x: .5, y: .5 }, { x: .5, y: .5 }], 600);
  showHand(run, 600);
  run.frame(600);
  assert.equal(stringLines(run).length, 0, "invalid quadrilaterals never become a grid");
  assert.equal(run.marks.length, 21);
  run.cleanup();
});

for (const replacement of ["stream", "track", "paused", "dimensions"]) {
  test(`camera ${replacement} changes clear the grid and suppress previous-source hands`, () => {
    const run = setup();
    find(run);
    showHand(run, 100);
    run.frame(100);
    const track = { id: "camera-2", readyState: "live", enabled: true, muted: false };
    if (replacement === "stream") run.video.srcObject = sourceWithTrack(track);
    else if (replacement === "track") run.video.srcObject.getVideoTracks = () => [track];
    else if (replacement === "paused") run.video.paused = true;
    else run.video.videoWidth = 0;
    run.hear(45, 150);
    run.frame(150);
    assert.equal(run.marks.length, 0);
    assert.equal(stringLines(run).length, 0);
    assert.equal(run.readout("Heard"), "Heard · A2");
    assert.match(run.text, /Looking for|Waiting for/i);
    if (replacement === "stream" || replacement === "track") {
      showHand(run, 200);
      run.frame(200);
      assert.equal(run.marks.length, 21, "new-source landmarks can appear before another find");
      assert.equal(stringLines(run).length, 0);
    }
    run.cleanup();
  });
}

test("automatic detection has pause, resume and error retry controls without manual corner entry", () => {
  const run = setup();
  run.neck.find = function () { this.freeze(); this.error = null; this.status = "detecting"; };
  run.acquire();
  assert.match(run.text, /Looking for the fretboard automatically/);
  run.clickButton("Pause neck tracking");
  assert.ok(run.button("Resume neck tracking"));
  run.clickButton("Resume neck tracking");
  assert.ok(run.button("Pause neck tracking"));
  run.neck.status = "error";
  run.neck.error = "Tracking worker stopped.";
  run.render();
  assert.ok(!run.button("Retry neck tracking").props.disabled);
  run.clickButton("Retry neck tracking");
  assert.doesNotMatch(run.text, /Tracking worker stopped/);
  assert.ok(run.button("Pause neck tracking"));
  assert.equal(descendants(run.tree).filter(node => node.type === "input").length, 0);
  run.cleanup();
});

test("hand tracking retry is independent and appears only for a hand error", () => {
  const run = setup();
  let retries = 0;
  run.props.onRetryHandTracking = () => { retries++; };
  run.render();
  assert.equal(run.button("Retry hand tracking"), undefined);
  run.props.trackingError = "Hand model unavailable";
  run.render();
  run.clickButton("Retry hand tracking");
  assert.equal(retries, 1);
  assert.equal(run.neck.status, "idle");
  run.cleanup();
});
