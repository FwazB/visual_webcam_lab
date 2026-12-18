/* eslint-disable @typescript-eslint/no-require-imports -- Isolated Node hook tests use the CommonJS TypeScript bootstrap. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

// Execute the production hook with persistent refs, dependency-aware effects,
// rerenders and a controlled animation clock. No camera or model is loaded.
function setup(vision, video = makeVideo()) {
  const states = [];
  const refs = [];
  const effects = [];
  const frames = new Map();
  const videoRef = { current: video };
  let stateIndex = 0;
  let refIndex = 0;
  let effectIndex = 0;
  let pendingEffects = [];
  let dirty = false;
  let mounted = true;
  let now = 0;
  let nextFrameId = 1;
  let value;
  let imports = 0;
  const react = {
    useCallback(callback) { return callback; },
    useRef(initial) {
      const i = refIndex++;
      return refs[i] ??= { current: initial };
    },
    useState(initial) {
      const i = stateIndex++;
      if (!(i in states)) states[i] = initial;
      return [states[i], (next) => {
        const updated = typeof next === "function" ? next(states[i]) : next;
        if (!Object.is(states[i], updated)) {
          states[i] = updated;
          dirty = true;
        }
      }];
    },
    useEffect(effect, deps) {
      const i = effectIndex++;
      const previous = effects[i];
      if (!previous || deps.some((dep, j) => !Object.is(dep, previous.deps[j]))) {
        pendingEffects.push(() => {
          previous?.cleanup?.();
          effects[i] = { deps, cleanup: effect() };
        });
      }
    },
  };
  const source = fs.readFileSync(require.resolve("../src/hooks/useHandTracking.ts"), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const loaded = { exports: {} };
  const requireMock = (name) => {
    if (name === "react") return react;
    if (name === "@mediapipe/tasks-vision") { imports++; return vision; }
    if (name === "@/lib/mediapipe") return require(name);
    throw new Error(`Unexpected import: ${name}`);
  };
  const requestFrame = (callback) => {
    const id = nextFrameId++;
    frames.set(id, callback);
    return id;
  };
  new Function("require", "module", "exports", "requestAnimationFrame", "cancelAnimationFrame", "performance", outputText)(
    requireMock, loaded, loaded.exports, requestFrame, (id) => frames.delete(id), { now: () => now },
  );
  function render() {
    if (!mounted) return;
    stateIndex = refIndex = effectIndex = 0;
    pendingEffects = [];
    dirty = false;
    value = loaded.exports.useHandTracking(videoRef);
    pendingEffects.forEach((effect) => effect());
  }
  render();
  return {
    states,
    videoRef,
    get imports() { return imports; },
    get value() { return value; },
    get now() { return now; },
    get pendingFrames() { return frames.size; },
    elapse(milliseconds) { now += milliseconds; },
    async flush() {
      await new Promise(setImmediate);
      if (dirty) render();
    },
    frame(time) {
      now = time;
      const callbacks = [...frames.values()];
      frames.clear();
      callbacks.forEach((callback) => callback(time));
      if (dirty) render();
    },
    cleanup() {
      if (!mounted) return;
      mounted = false;
      effects.forEach((effect) => effect.cleanup?.());
    },
  };
}

function makeVideo() {
  return { currentTime: 0, readyState: 2, paused: false, ended: false, videoWidth: 960, videoHeight: 540, srcObject: null };
}

function workingVision(detectForVideo, close = () => {}) {
  return {
    FilesetResolver: { forVisionTasks: async () => ({}) },
    HandLandmarker: { createFromOptions: async () => ({ detectForVideo, close }) },
  };
}

function handResult() {
  return {
    landmarks: [[{ x: 0.2, y: 0.3, z: -0.1 }]],
    handedness: [[{ categoryName: "Left", score: 0.94 }]],
  };
}

function assertCleared(run) {
  assert.deepEqual(run.value.handsRef.current, []);
  assert.equal(run.value.handsUpdatedAtRef.current, -Infinity);
}

test("the hand and segmentation runtime matches the locked package and page policy", async () => {
  const { MEDIAPIPE_WASM_URL } = require("../src/lib/mediapipe");
  const version = require("../package-lock.json").packages["node_modules/@mediapipe/tasks-vision"].version;
  assert.equal(require("../package.json").dependencies["@mediapipe/tasks-vision"], version);
  assert.equal(MEDIAPIPE_WASM_URL, `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${version}/wasm`);
  const policies = await require("../next.config.ts").default.headers();
  const csp = policies.find(rule => rule.source === "/(.*)").headers.find(header => header.key === "Content-Security-Policy").value;
  for (const directive of ["script-src", "connect-src"]) {
    assert.ok(csp.split("; ").find(rule => rule.startsWith(directive + " ")).split(" ").includes(MEDIAPIPE_WASM_URL + "/"));
  }
});

test("no vision bundle loads before the first camera frame or after unmount while waiting", async () => {
  for (const unmount of [true, false]) {
    const video = Object.assign(new EventTarget(), makeVideo(), { readyState: 0 });
    const run = setup(workingVision(handResult), video);
    await run.flush();
    assert.equal(run.imports, 0);
    assert.equal(run.pendingFrames, 0);
    if (unmount) run.cleanup();
    video.readyState = 2;
    video.dispatchEvent(new Event("loadeddata"));
    video.dispatchEvent(new Event("loadeddata"));
    await run.flush();
    assert.equal(run.imports, unmount ? 0 : 1);
    assert.equal(run.pendingFrames, unmount ? 0 : 1);
    run.cleanup();
  }
});

test("failed WASM loading clears the spinner and exposes a safe error", async () => {
  let creates = 0;
  const run = setup({
    FilesetResolver: { forVisionTasks: async () => { throw new Error("private URL / token"); } },
    HandLandmarker: { createFromOptions: async () => { creates++; } },
  });
  await run.flush();
  await run.flush();
  assert.equal(run.value.isLoading, false);
  assert.match(run.value.error, /Hand tracking could not start/);
  assert.doesNotMatch(run.value.error, /private|token/);
  assert.equal(creates, 0);
  assertCleared(run);
  run.cleanup();
});

test("failed GPU and CPU initialization clears loading instead of rejecting unhandled", async () => {
  const delegates = [];
  const run = setup({
    FilesetResolver: { forVisionTasks: async () => ({}) },
    HandLandmarker: { createFromOptions: async (_, options) => { delegates.push(options.baseOptions.delegate); throw new Error("Backend unavailable"); } },
  });
  await run.flush();
  await run.flush();
  assert.deepEqual(delegates, ["GPU", "CPU"]);
  assert.equal(run.value.isLoading, false);
  assert.match(run.value.error, /audio practice still works/);
  assertCleared(run);
  run.cleanup();
});

test("a detector created after unmount is closed without updating state", async () => {
  let finish;
  let closed = 0;
  const run = setup({
    FilesetResolver: { forVisionTasks: async () => ({}) },
    HandLandmarker: { createFromOptions: () => new Promise((resolve) => { finish = resolve; }) },
  });
  await run.flush();
  run.cleanup();
  finish({ close: () => { closed++; } });
  await run.flush();
  assert.equal(closed, 1);
  assert.equal(run.states[0], true);
  assert.equal(run.states[1], null);
  assertCleared(run);
});

test("normal unmount releases the detector once and clears live observations", async () => {
  let closed = 0;
  const run = setup(workingVision(handResult, () => { closed++; }), makeVideo());
  await run.flush();
  run.frame(100);
  assert.equal(run.value.handsRef.current.length, 1);
  assert.equal(run.pendingFrames, 1);
  run.cleanup();
  run.cleanup();
  assert.equal(closed, 1);
  assert.equal(run.pendingFrames, 0);
  assertCleared(run);
});

test("only newly decoded frames refresh raw hand evidence", async () => {
  const video = makeVideo();
  const result = handResult();
  const calls = [];
  const run = setup(workingVision((input, timestamp) => { calls.push({ input, timestamp }); return result; }), video);
  assertCleared(run);
  await run.flush();
  run.frame(100);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].input, video);
  assert.equal(calls[0].timestamp, 100);
  assert.equal(run.value.handsRef.current[0].landmarks, result.landmarks[0]);
  assert.deepEqual(run.value.handsRef.current[0], { landmarks: result.landmarks[0], label: "Left", score: 0.94 });
  assert.equal(run.value.handsUpdatedAtRef.current, 100);
  run.frame(150);
  assert.equal(calls.length, 1);
  assert.equal(run.value.handsUpdatedAtRef.current, 100);
  video.currentTime = 1 / 30;
  run.frame(160);
  assert.equal(calls.length, 2);
  assert.equal(run.value.handsUpdatedAtRef.current, 160);
  run.cleanup();
});

test("a stalled frame expires and only a new frame can restore evidence", async () => {
  const video = makeVideo();
  let calls = 0;
  const run = setup(workingVision(() => { calls++; return handResult(); }), video);
  await run.flush();
  run.frame(100);
  run.frame(351);
  assertCleared(run);
  assert.equal(calls, 1);
  run.frame(400);
  assertCleared(run);
  assert.equal(calls, 1);
  video.currentTime = 1 / 30;
  run.frame(420);
  assert.equal(run.value.handsRef.current.length, 1);
  assert.equal(run.value.handsUpdatedAtRef.current, 420);
  assert.equal(calls, 2);
  run.cleanup();
});

test("a ticking playback clock cannot confirm the same camera frame twice", async () => {
  const video = makeVideo();
  let present, calls = 0;
  video.requestVideoFrameCallback = callback => { present = callback; return 7; };
  video.cancelVideoFrameCallback = id => { assert.equal(id, 7); present = null; };
  const run = setup(workingVision(() => { calls++; return handResult(); }), video);
  await run.flush();
  run.frame(50);
  assert.equal(calls, 0);
  present(100, { mediaTime: 0 });
  run.frame(100);
  video.currentTime = 0.05;
  run.frame(150);
  present(200, { mediaTime: 0 });
  run.frame(200);
  assert.equal(calls, 1);
  run.frame(351);
  assertCleared(run);
  present(400, { mediaTime: 0.3 });
  run.frame(400);
  assert.equal(calls, 2);
  assert.equal(run.value.handsUpdatedAtRef.current, 400);
  run.cleanup();
  assert.equal(present, null);
});

test("slow inference retains its observation time instead of appearing newly observed at completion", async () => {
  const video = makeVideo();
  let inferenceTimestamp;
  const run = setup(workingVision((input, timestamp) => {
    inferenceTimestamp = timestamp;
    run.elapse(400);
    return handResult();
  }), video);
  await run.flush();
  run.frame(100);
  assert.equal(inferenceTimestamp, 100);
  assert.equal(run.value.handsUpdatedAtRef.current, 100);
  assert.equal(run.now - run.value.handsUpdatedAtRef.current, 400);
  run.frame(510);
  assertCleared(run);
  run.cleanup();
});

for (const [name, invalidate] of [
  ["missing", (video, ref) => { ref.current = null; }],
  ["unready", (video) => { video.readyState = 1; }],
  ["paused", (video) => { video.paused = true; }],
  ["ended", (video) => { video.ended = true; }],
  ["without decoded dimensions", (video) => { video.videoWidth = 0; }],
  ["with an ended camera track", (video) => { video.srcObject = { getVideoTracks: () => [{ readyState: "ended", enabled: true, muted: false }] }; }],
  ["with a muted camera track", (video) => { video.srcObject = { getVideoTracks: () => [{ readyState: "live", enabled: true, muted: true }] }; }],
]) {
  test(`a ${name} video immediately clears previous fingers`, async () => {
    const video = makeVideo();
    let calls = 0;
    const run = setup(workingVision(() => { calls++; return handResult(); }), video);
    await run.flush();
    run.frame(100);
    invalidate(video, run.videoRef);
    run.frame(110);
    assertCleared(run);
    assert.equal(calls, 1);
    run.cleanup();
  });
}

test("resuming a paused video does not count its old frame as new evidence", async () => {
  const video = makeVideo();
  let calls = 0;
  const run = setup(workingVision(() => { calls++; return handResult(); }), video);
  await run.flush();
  run.frame(100);
  video.paused = true;
  run.frame(110);
  video.paused = false;
  run.frame(120);
  assertCleared(run);
  assert.equal(calls, 1);
  video.currentTime = 1 / 30;
  run.frame(130);
  assert.equal(calls, 2);
  assert.equal(run.value.handsUpdatedAtRef.current, 130);
  run.cleanup();
});

test("successful empty inference removes earlier fingers but records fresh absence", async () => {
  const video = makeVideo();
  let calls = 0;
  const run = setup(workingVision(() => ++calls === 1 ? handResult() : { landmarks: [] }), video);
  await run.flush();
  run.frame(100);
  video.currentTime = 1 / 30;
  run.frame(130);
  assert.deepEqual(run.value.handsRef.current, []);
  assert.equal(run.value.handsUpdatedAtRef.current, 130);
  run.cleanup();
});

test("three misses trigger one rotated palm search without extra inference or rotating the returned landmarks", async () => {
  const video = makeVideo();
  const rotations = [];
  const found = handResult();
  const run = setup(workingVision((_, timestamp, options) => {
    rotations.push(options.rotationDegrees);
    return rotations.length === 4 ? found : { landmarks: [] };
  }), video);
  await run.flush();
  for (let i = 1; i <= 10; i++) {
    video.currentTime = i / 30;
    run.frame(i * 35);
    if (i === 4) assert.equal(run.value.handsRef.current[0].landmarks, found.landmarks[0]);
    else assert.equal(run.value.handsRef.current.length, 0);
  }
  assert.deepEqual(rotations, [0, 0, 0, 90, 0, 0, 0, 90, 0, 0]);
  run.cleanup();
});

test("runtime inference failure clears fingers, stops scheduling and preserves usable audio guidance", async () => {
  const video = makeVideo();
  let calls = 0;
  let closed = 0;
  const run = setup(workingVision(() => {
    if (++calls > 1) throw new Error("private GPU failure details");
    return handResult();
  }, () => { closed++; }), video);
  await run.flush();
  run.frame(100);
  video.currentTime = 1 / 30;
  assert.doesNotThrow(() => run.frame(130));
  assertCleared(run);
  assert.equal(run.value.isLoading, true);
  await run.flush();
  run.frame(160);
  assert.equal(run.value.isLoading, false);
  assert.match(run.value.error, /Hand tracking stopped.*audio practice still works/);
  assert.doesNotMatch(run.value.error, /private|GPU/);
  assert.equal(run.pendingFrames, 0);
  video.currentTime = 2 / 30;
  run.frame(190);
  assert.equal(calls, 3);
  run.cleanup();
  assert.equal(closed, 2);
});

test("GPU initialization failure falls back to live CPU MediaPipe hands", async () => {
  const delegates = [];
  const run = setup({
    FilesetResolver: { forVisionTasks: async () => ({}) },
    HandLandmarker: { createFromOptions: async (_, options) => {
      delegates.push(options.baseOptions.delegate);
      if (options.baseOptions.delegate === "GPU") throw new Error("GPU unavailable");
      return { detectForVideo: handResult, close() {} };
    } },
  }, makeVideo());
  await run.flush();
  await run.flush();
  run.frame(100);
  assert.deepEqual(delegates, ["GPU", "CPU"]);
  assert.equal(run.value.error, null);
  assert.equal(run.value.isLoading, false);
  assert.equal(run.value.handsRef.current.length, 1);
  run.cleanup();
});

test("lost GPU inference releases its detector and recovers once on CPU", async () => {
  let closed = 0;
  const delegates = [];
  const run = setup({
    FilesetResolver: { forVisionTasks: async () => ({}) },
    HandLandmarker: { createFromOptions: async (_, options) => {
      const delegate = options.baseOptions.delegate;
      delegates.push(delegate);
      return { detectForVideo() { if (delegate === "GPU") throw new Error("lost context"); return handResult(); }, close() { closed++; } };
    } },
  }, makeVideo());
  await run.flush();
  run.frame(100);
  assertCleared(run);
  assert.equal(closed, 1);
  await run.flush();
  run.frame(150);
  assert.deepEqual(delegates, ["GPU", "CPU"]);
  assert.equal(run.value.handsRef.current.length, 1);
  assert.equal(run.value.error, null);
  run.cleanup();
  assert.equal(closed, 2);
});

test("explicit retry recovers after both backends fail without reloading the camera", async () => {
  let available = false;
  const run = setup({
    FilesetResolver: { forVisionTasks: async () => ({}) },
    HandLandmarker: { createFromOptions: async () => {
      if (!available) throw new Error("model unavailable");
      return { detectForVideo: handResult, close() {} };
    } },
  }, makeVideo());
  await run.flush();
  await run.flush();
  assert.ok(run.value.error);
  available = true;
  const source = run.videoRef.current;
  run.value.retry();
  await run.flush();
  await run.flush();
  run.frame(100);
  assert.equal(run.videoRef.current, source);
  assert.equal(run.value.error, null);
  assert.equal(run.value.handsRef.current.length, 1);
  run.cleanup();
});

test("a CPU fallback resolving after unmount releases its model without restarting capture", async () => {
  let finish, closed = 0;
  const run = setup({
    FilesetResolver: { forVisionTasks: async () => ({}) },
    HandLandmarker: { createFromOptions: async (_, options) => {
      if (options.baseOptions.delegate === "GPU") throw new Error("GPU unavailable");
      return new Promise(resolve => { finish = resolve; });
    } },
  }, makeVideo());
  await run.flush();
  await run.flush();
  run.cleanup();
  finish({ close() { closed++; } });
  await run.flush();
  assert.equal(closed, 1);
  assertCleared(run);
  assert.equal(run.pendingFrames, 0);
});
