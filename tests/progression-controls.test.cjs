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
  overrides["./RiffTab"] = component("RiffTab", overrides);
  overrides["./SongPicker"] = component("SongPicker", { ...overrides, "./SongPicker.module.css": { default: {} } });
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

function mount(player, props, pitch = { status: "idle" }) {
  const controls = new Map();
  const tiles = [];
  const capture = render => (type, p, key) => {
    if (type === "button") {
      controls.set(Array.isArray(p.children) ? p.children.at(-1) : p.children, p);
      if (p["aria-label"]?.startsWith("Pick ")) controls.set(p["aria-label"], p);
      if (p.children?.[0] === "Bar ") controls.set(p.children.join(""), p);
      if (p["aria-label"]?.startsWith("Chord ")) tiles.push(p);
    }
    if (type === "input" && p["aria-label"]) controls.set(p["aria-label"], p);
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
  overrides["./RiffTab"] = component("RiffTab", overrides);
  overrides["./SongPicker"] = component("SongPicker", { ...overrides, "./SongPicker.module.css": { default: {} } });
  const Generator = component("ProgressionGenerator", overrides).default;
  function draw() {
    cursor = 0;
    controls.clear();
    tiles.length = 0;
    return renderToStaticMarkup(React.createElement(Generator, props));
  }
  return { html: draw(), draw, controls, tiles };
}

test("song picker combines artist, title and level without changing the lesson while browsing", t => {
  const player = { playing: false, starting: false, stop: t.mock.fn() };
  const { controls, draw, html } = mount(player, { initialSongId: "hold-the-line" });
  const rows = markup => [...markup.matchAll(/<button[^>]*value="([^"]+)" aria-current=/g)].map(match => match[1]);
  assert.match(html, /value="hold-the-line" aria-current="true"/);
  assert.ok(rows(html).includes("isometric-air"));
  controls.get("Search by song or artist").onChange({ target: { value: " DRIFTING. line " } });
  assert.deepEqual(rows(draw()), ["hold-the-line"]);
  controls.get("Easy").onClick();
  assert.match(draw(), /No songs match/);
  controls.get("Show all songs").onClick();
  assert.deepEqual(rows(draw()), rows(html));
  controls.get("Advanced").onClick();
  assert.ok(rows(draw()).includes("creep"));
  assert.ok(!rows(draw()).includes("hold-the-line"));
  controls.get("Search by song or artist").onChange({ target: { value: "I've been" } });
  assert.deepEqual(rows(draw()), ["since-ive-been-loving-you"]);
  assert.equal(player.stop.mock.callCount(), 0);
});

test("Aerials previews the displayed Drop C picks, isolates a bar and switches to standard backing", t => {
  const player = { playing: false, starting: false, preview: t.mock.fn(), playRiff: t.mock.fn(),
    stopLoop: t.mock.fn(), stop: t.mock.fn() };
  const { controls, html, draw, tiles } = mount(player, { initialSongId: "aerials" });
  assert.match(html, /Drop C · C G C F A D/);
  assert.doesNotMatch(html, /Hear chord|barre shapes/);
  assert.equal(controls.get("Tempo").value, 40);
  controls.get("Pick 1, String 6 · fret 3").onClick();
  controls.get("Pick 2, String 5 · open").onClick();
  assert.deepEqual(player.preview.mock.calls.map(call => call.arguments), [[[39], "guitar"], [[43], "guitar"]]);
  controls.get("Play riff").onClick();
  const [picks, bpm] = player.playRiff.mock.calls[0].arguments;
  assert.equal(picks.length, 64);
  assert.equal(bpm, 40);
  player.playing = true;
  player.activeIndex = 48;
  assert.match(draw().replace(/<[^>]+>/g, ""), /Bar 4 of 4 · Pick 1 of 16/);
  controls.get("Bar 2").onClick();
  assert.equal(player.stopLoop.mock.callCount(), 1);
  player.playing = false;
  assert.match(draw().replace(/<[^>]+>/g, ""), /Bar 2 of 4 · Pick 1 of 16/);
  controls.get("Play riff").onClick();
  assert.deepEqual(player.playRiff.mock.calls.at(-1).arguments[0], picks.slice(16, 32));
  controls.get("Backing chords").onClick();
  const backing = draw();
  assert.match(backing, /standard tuning/);
  assert.match(backing, /2D play along/);
  assert.doesNotMatch(backing, /Play riff/);
  assert.equal(tiles.length, 5);
});

test("We Appreciate Power uses the three shown strings and keeps the third out of the guitar and bass", t => {
  const player = { playing: false, starting: false, preview: t.mock.fn(), play: t.mock.fn(), configureBand: t.mock.fn() };
  const initialSongId = "we-appreciate-power";
  const { controls, html, draw, tiles } = mount(player, { initialSongId });
  assert.match(html, /Low E 3 to 1. A 5 to 3. D 5 to 3/);
  assert.doesNotMatch(html, /barre shapes/);
  assert.equal(controls.has("Shapes"), false);
  assert.equal(controls.get("Feel").value, "rock");
  controls.get("Play along").onClick();
  const [notes, instrument, bpm, start, beats, options] = player.play.mock.calls[0].arguments;
  assert.deepEqual(notes, [[43, 50, 55], [41, 48, 53], [50, 57, 62]]);
  assert.deepEqual([instrument, bpm, start, beats, options.roots], ["guitar", 60, 0, [4, 4, 8], [7, 5, 2]]);
  assert.equal(options.style, "rock");
  tiles[2].onClick();
  assert.deepEqual(player.preview.mock.calls[0].arguments, [notes[2], "guitar"]);
  assert.match(draw(), /Low E mute to 3. A 5 to 5. D 7 to 5. G 7 to mute/);
  controls.get("Feel").onChange({ target: { value: "metal" } });
  draw();
  assert.equal(controls.get("Feel").value, "metal");
  const bass = mount(player, { initialSongId, initialInstrument: "bass" });
  assert.match(bass.html, /G · D/);
  bass.controls.get("Play loop").onClick();
  assert.deepEqual(player.play.mock.calls.at(-1).arguments[0], [[31, 38], [29, 36], [38, 45]]);
});

test("Watson opens on keyboard tab, isolates the upper line and switches to backing chords", t => {
  const player = { playing: false, starting: false, preview: t.mock.fn(), playRiff: t.mock.fn(),
    stop: t.mock.fn(), stopLoop: t.mock.fn() };
  const { controls, draw, tiles, html } = mount(player, { initialSongId: "watson" });
  assert.match(html, /Standard · E A D G B e/);
  assert.match(html, /Keyboard tab/);
  assert.doesNotMatch(html, /Intro tab|four notes per click/);
  controls.get("Pick 1, String 5 · open + String 1 · fret 9").onClick();
  assert.deepEqual(player.preview.mock.calls[0].arguments, [[45, 73], "guitar"]);
  controls.get("Play riff").onClick();
  const [all, bpm, division] = player.playRiff.mock.calls[0].arguments;
  assert.deepEqual([all.length, bpm, division], [32, 68, 2]);
  player.playing = true;
  player.activeIndex = 8;
  assert.match(draw().replace(/<[^>]+>/g, ""), /Bar 2 of 4 · Pick 1 of 8/);
  controls.get("Include thumb bass").onChange({ target: { checked: false } });
  assert.equal(player.stopLoop.mock.callCount(), 1);
  player.playing = false;
  draw();
  controls.get("Bar 2").onClick();
  draw();
  controls.get("Pick 1, String 2 · fret 7").onClick();
  assert.deepEqual(player.preview.mock.calls.at(-1).arguments, [[66], "guitar"]);
  controls.get("Play riff").onClick();
  const [upper] = player.playRiff.mock.calls.at(-1).arguments;
  assert.deepEqual(upper.map(note => note.midi), all.slice(8, 16).map(note => note.midi));
  assert.ok(upper.every(note => !note.bass));
  controls.get("Backing chords").onClick();
  assert.match(draw(), /2D play along/);
  assert.equal(controls.get("Feel").value, "ambient");
  assert.equal(tiles.length, 4);
});

test("the Zeppelin practice page sends exactly the displayed smooth shapes to the 12/8 band", t => {
  const player = { playing: false, starting: false, metronome: false, play: t.mock.fn(),
    stopLoop: t.mock.fn(), configureBand: t.mock.fn() };
  const pitch = { status: "idle", start: t.mock.fn() };
  const { html: initial, draw: render, controls } = mount(player, { initialSongId: "since-ive-been-loving-you" }, pitch);
  function choose(name, value) { controls.get(name).onChange({ target: { value } }); return render(); }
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
