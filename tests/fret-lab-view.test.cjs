/* eslint-disable @typescript-eslint/no-require-imports -- Render the client view with the repository's Node test runner. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { GUITAR_STANDARD, BASS_STANDARD } = require("../src/lib/instrument/profile");

const fileName = require.resolve("../src/components/FretLab.tsx");
const { outputText } = ts.transpileModule(fs.readFileSync(fileName, "utf8"), {
  fileName, compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
});

function renderLab(profile, search = "") {
  const overrides = {
    "@/hooks/useHandTracking": { useHandTracking: () => {
      assert.notEqual(profile, GUITAR_STANDARD, "the flat view must not load the hand model on open");
      return {};
    } },
    "@/hooks/useGuitarPitch": { useGuitarPitch: () => ({ devices: [] }) },
    "@/hooks/useSongTransport": { useSongTransport: chart => ({ bpm: chart.bpm }) },
    "@/hooks/useTouchDesigner": { useTouchDesigner: () => ({}) },
    "@/hooks/useHighwaySession": { useHighwaySession: () => ({ gameRef: { current: null } }) },
    "@/components/RealFretboardOverlay": { default: () => React.createElement("video") },
    "@/components/NoteHighway": { default: () => React.createElement("div", { "aria-label": "Note highway" }) },
    "@/components/TouchDesignerPanel": { default: () => null },
    "@/components/PitchDebugPanel": { default: () => null },
    "@/components/AudioDevicePicker": { default: () => null },
  };
  const loaded = { exports: {} };
  new Function("require", "module", "exports", "window", outputText)(
    name => overrides[name] ?? require(name), loaded, loaded.exports, { location: { search } },
  );
  return renderToStaticMarkup(React.createElement(loaded.exports.default, { profile }));
}

test("guitar opens the flat board without camera tracking in Shapes and on the YUKON song link", () => {
  for (const [search, mode] of [["", "Shapes"], ["?song=yukon", "Song practice"]]) {
    const html = renderLab(GUITAR_STANDARD, search);
    assert.match(html, new RegExp('aria-pressed="true"[^>]*>' + mode + '</button>'));
    assert.match(html, /aria-pressed="false"[^>]*>Play along<\/button>/);
    assert.equal((html.match(/<canvas\b/g) ?? []).length, 1);
    assert.match(html, /<section aria-label="Guitar lesson map"[^>]*><h2[^>]*>[^<]+<\/h2><div[^>]*><canvas\b/);
    assert.match(html, search ? /C9sus4 → Dm7/ : /Low E fret 5/);
    assert.match(html, />Start camera<\/button>/);
    assert.doesNotMatch(html, /<video/);
    assert.doesNotMatch(html, /aria-label="Note highway"/);
  }
});

test("bass opens Play along and keeps the collapsible map in song practice", () => {
  const play = renderLab(BASS_STANDARD);
  assert.match(play, /aria-pressed="true"[^>]*>Play along<\/button>/);
  assert.match(play, /aria-label="Note highway"/);
  assert.match(play, /<video/);
  const song = renderLab(BASS_STANDARD, "?song=yukon");
  assert.match(song, /aria-pressed="true"[^>]*>Song practice<\/button>/);
  assert.match(song, /<details><summary[^>]*>Lesson map[^<]*<\/summary><div[^>]*><canvas\b/);
  assert.doesNotMatch(song, /Guitar lesson map/);
});
