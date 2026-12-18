/* eslint-disable @typescript-eslint/no-require-imports -- Render the client controls with Node's test runner. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const React = require("react");
const jsx = require("react/jsx-runtime");
const { renderToStaticMarkup } = require("react-dom/server");

function component(name, overrides) {
  const fileName = require.resolve("../src/components/" + name + ".tsx");
  const { outputText } = ts.transpileModule(fs.readFileSync(fileName, "utf8"), {
    fileName, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const loaded = { exports: {} };
  new Function("require", "module", "exports", outputText)(id => overrides[id] ?? require(id), loaded, loaded.exports);
  return loaded.exports;
}

test("chord selection, metronome and live tempo use their own player controls", t => {
  const player = { starting: true, playing: false, metronome: false, preview: t.mock.fn(), play: t.mock.fn(),
    toggleMetronome: t.mock.fn(), setTempo: t.mock.fn(), stopLoop: t.mock.fn(), stop: t.mock.fn() };
  const tiles = [];
  let tilt, metronome, tempo;
  const capture = render => (type, props, key) => {
    if (type === "button" && props["aria-label"]?.startsWith("Chord ")) tiles.push(props);
    if (type === "input" && props.type === "checkbox" && !("disabled" in props)) metronome = props;
    if (type === "input" && props["aria-label"] === "Tempo") tempo = props;
    return render(type, props, key);
  };
  const overrides = {
    "react/jsx-runtime": { ...jsx, jsx: capture(jsx.jsx), jsxs: capture(jsx.jsxs) },
    "@/hooks/useProgressionPlayer": { useProgressionPlayer: () => player },
    "@/hooks/useTiltStep": { useTiltStep: fn => { tilt = fn; } },
    "./ProgressionsInstall": { default: () => null },
    "./CustomProgressionEditor": { default: () => null },
    "./ProgressionFingering": { default: () => null },
    "./PlayAlong.module.css": { default: {} },
    "@/hooks/useGuitarPitch": { useGuitarPitch: () => ({ status: "idle" }) },
    "./SpotifyChordLookup": { default: () => null },
    "./ProgressionGenerator.module.css": { default: {} },
  };
  overrides["./PlayAlong"] = component("PlayAlong", overrides);
  const Generator = component("ProgressionGenerator", overrides).default;
  const html = renderToStaticMarkup(React.createElement(Generator, { initialInstrument: "bass" }));
  assert.doesNotMatch(html, /2D play along|Connect guitar/);
  assert.match(html, /<p role="status"[^>]*>Starting audio…<\/p>/);
  assert.equal(metronome.checked, false);
  metronome.onChange();
  assert.deepEqual(player.toggleMetronome.mock.calls[0].arguments, [60]);
  assert.equal(player.play.mock.callCount(), 0);
  tempo.onChange({ target: { value: "105" } });
  assert.deepEqual(player.setTempo.mock.calls[0].arguments, [105]);
  assert.equal(player.stopLoop.mock.callCount(), 0);
  assert.equal(tiles.length, 3);
  const selected = tiles[1]; // D on the open D string in the first guided bass exercise.
  selected.onClick();
  assert.equal(player.stop.mock.callCount(), 1, "selecting another chord cancels a pending audio start");
  player.starting = false;
  assert.deepEqual(player.preview.mock.calls[0].arguments, [[38], "bass"]);
  assert.equal(player.play.mock.callCount(), 0);
  for (const key of ["ArrowLeft", "ArrowRight", "Home", "End"]) {
    selected.onKeyDown({ key, preventDefault() {} });
  }
  tilt(1);
  assert.equal(player.preview.mock.callCount(), 1);
  assert.equal(player.play.mock.callCount(), 0);
  player.playing = true;
  selected.onClick();
  assert.deepEqual(player.play.mock.calls[0].arguments, [[[33], [38], [33]], "bass", 60, 1, [8, 4, 4]]);
  assert.equal(player.preview.mock.callCount(), 1);

  player.playing = false;
  renderToStaticMarkup(React.createElement(Generator, { initialSongId: "since-ive-been-loving-you" }));
  assert.equal(tempo.value, 42);
  assert.equal(tempo.min, 40);
  metronome.onChange();
  assert.deepEqual(player.toggleMetronome.mock.calls.at(-1).arguments, [42]);
  const free = renderToStaticMarkup(React.createElement(Generator, { initialMode: "free" }));
  assert.match(free, /2D play along/);
  const moodPicker = free.match(/<label>Mood<select[^>]*>(.*?)<\/select>/)?.[1];
  assert.equal(moodPicker?.match(/<option\b/g)?.length, 15);
  assert.match(moodPicker, /value="bright" selected="">Bright<\/option>/);
  assert.equal(tempo.min, 50);
  assert.match(renderToStaticMarkup(React.createElement(Generator, { initialMode: "custom" })), /2D play along/);
  assert.equal(tempo.min, 40);
  assert.equal(Number(tempo.max), 160);
  tempo.onChange({ target: { value: "42" } });
  assert.deepEqual(player.setTempo.mock.calls.at(-1).arguments, [42]);
});

test("the Zeppelin practice page sends exactly the displayed smooth shapes to the 12/8 band", t => {
  const player = { playing: false, starting: false, metronome: false, play: t.mock.fn(),
    stopLoop: t.mock.fn(), configureBand: t.mock.fn() };
  const pitch = { status: "idle", start: t.mock.fn() };
  const controls = new Map();
  const capture = render => (type, p, key) => {
    if (type === "button") controls.set(Array.isArray(p.children) ? p.children.at(-1) : p.children, p);
    if (type === "label" && p.children[1]?.type === "select") controls.set(p.children[0], p.children[1].props);
    return render(type, p, key);
  };
  const overrides = {
    "react/jsx-runtime": { ...jsx, jsx: capture(jsx.jsx), jsxs: capture(jsx.jsxs) },
    "@/hooks/useProgressionPlayer": { useProgressionPlayer: () => player },
    "@/hooks/useGuitarPitch": { useGuitarPitch: () => pitch },
    "@/hooks/useTiltStep": { useTiltStep() {} },
    "./ProgressionsInstall": { default: () => null },
    "./CustomProgressionEditor": { default: () => null },
    "./SpotifyChordLookup": { default: () => null },
    "./ProgressionGenerator.module.css": { default: {} },
    "./PlayAlong.module.css": { default: {} },
  };
  overrides["./PlayAlong"] = component("PlayAlong", overrides);
  overrides["./ProgressionFingering"] = component("ProgressionFingering", overrides);
  // Keep parent controls between static renders to follow real change handlers.
  let cursor;
  const state = [];
  overrides.react = { ...React, useState(initial) {
    const i = cursor++;
    if (!(i in state)) state[i] = typeof initial === "function" ? initial() : initial;
    return [state[i], value => { state[i] = typeof value === "function" ? value(state[i]) : value; }];
  } };
  const Generator = component("ProgressionGenerator", overrides).default;
  function render() {
    cursor = 0;
    controls.clear();
    return renderToStaticMarkup(React.createElement(Generator, { initialSongId: "since-ive-been-loving-you" }));
  }
  function choose(name, value) { controls.get(name).onChange({ target: { value } }); return render(); }
  const initial = render();
  const feels = initial.match(/<label>Feel<select[^>]*>(.*?)<\/select>/)?.[1];
  assert.equal(feels?.match(/<option\b/g)?.length, 15);
  assert.match(feels, /Blues.*Neo-soul.*Funk.*Ambient.*Reggae.*Bossa nova.*Metal/);
  assert.equal(pitch.start.mock.callCount(), 0);
  choose("Shapes", "smooth");
  const pair = choose("Loop", "pair");
  assert.match(pair, /Cm to Fm.*G 5 to 5. B 4 to 6. High E 3 to 4/);
  assert.match(pair, /G <strong>hold 5/);
  assert.match(pair, /Bar 1 of 2/);
  controls.get("Play along").onClick();
  const [notes, instrument, bpm, start, beats, options] = player.play.mock.calls[0].arguments;
  assert.deepEqual(notes.slice(0, 2), [[60, 63, 67], [60, 65, 68]]);
  assert.deepEqual([instrument, bpm, start, beats.slice(0, 2)], ["guitar", 42, 0, [4, 4]]);
  assert.deepEqual(options.roots.slice(0, 2), [0, 5], "inverted Fm retains F in the bass");
  assert.deepEqual(options.mix, { guide: "alternate", bass: true, drums: true });
  assert.deepEqual([options.meter, options.style, options.countIn, options.length], ["12/8", "blues", true, "pair"]);
  player.playing = true;
  player.cue = { pass: 1, pulse: 5, remaining: 3, guide: false, count: 0, style: "blues" };
  player.activeIndex = 1;
  assert.match(render(), /Your turn.*Next <b>Cm.*in 3 beats.*Pass 2 · Bar 2 of 2/);
  assert.equal(controls.get("Shapes").disabled, true);
  assert.equal(controls.get("Loop").disabled, true);
  assert.match(choose("Feel", "bossa-nova"), /Bossa nova starts next bar/);
  controls.get("Drums").onClick();
  assert.deepEqual(player.configureBand.mock.calls.at(-1).arguments, [{ ...options.mix, drums: false }, "bossa-nova"]);
  assert.equal(player.play.mock.callCount(), 1);
  controls.get("Connect guitar").onClick();
  assert.equal(pitch.start.mock.callCount(), 1);
  player.cue = undefined;
  assert.doesNotMatch(render(), /Bar 1 of 2/);
  assert.equal(controls.get("Feel").disabled, true);
  assert.equal(controls.get("Drums").disabled, true);
});
