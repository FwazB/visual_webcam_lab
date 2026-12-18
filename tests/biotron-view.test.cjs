/* eslint-disable @typescript-eslint/no-require-imports -- Render the real views without a browser or USB permissions. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

function view(path, overrides = {}) {
  const fileName = require.resolve("../src/" + path + ".tsx");
  const { outputText } = ts.transpileModule(fs.readFileSync(fileName, "utf8"), {
    fileName, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  const loaded = { exports: {} };
  new Function("require", "module", "exports", outputText)(
    name => overrides[name] ?? require(name), loaded, loaded.exports,
  );
  return loaded.exports;
}

test("the things I’m making section has a single illustrated Biotron link beside the other cards", () => {
  const font = () => ({});
  const Home = view("app/page", {
    "next/font/google": { Anton: font, Caveat: font, Instrument_Serif: font },
    "@/components/home/home.module.css": { default: {} },
    "@/components/home/Reveal": view("components/home/Reveal"),
    "@/components/home/doodles": view("components/home/doodles"),
    "@/components/home/LiveStamp": { default: () => null },
    "@/components/home/StringsHero": { default: () => null },
  }).default;
  const html = renderToStaticMarkup(React.createElement(Home));
  const grid = html.match(/<section[^>]*aria-labelledby="things-title"[^>]*>([\s\S]*?)<\/section>/)?.[1] ?? "";
  assert.match(grid, /Chord progressions/);
  assert.match(grid, /Projection mapping/);
  const cards = [...grid.matchAll(/<a [^>]*href="\/biotron"[^>]*>([\s\S]*?)<\/a>/g)];
  assert.equal(cards.length, 1);
  assert.match(cards[0][1], /halftone-plant/);
  assert.match(cards[0][1], /<h3[^>]*>Biotron<\/h3>/);
});

test("the Biotron guide uses Studio as its only playing destination", () => {
  const overrides = { "./guide.module.css": { default: {} }, "next/font/google": { Anton: () => ({}) } };
  overrides["./Wiring"] = view("app/biotron/Wiring");
  overrides["./VoiceCheck"] = view("app/biotron/VoiceCheck", overrides);
  const Guide = view("app/biotron/page", overrides).default;
  const html = renderToStaticMarkup(React.createElement(Guide));
  const links = [...html.matchAll(/href="([^"]+)"/g)].map(match => match[1]);
  assert.ok(links.includes("/studio?input=biotron"));
  for (const link of links) {
    if (link.startsWith("#")) assert.ok(html.includes('id="' + link.slice(1) + '"'));
    else if (!link.startsWith("/")) assert.equal(new URL(link).hostname, "help.playtronica.com");
  }
  for (const voice of ["Bloom", "Pluck", "Glass"]) assert.ok(html.includes("Play " + voice + " test note"));
  for (const term of ["USB-C", "CC90", "Connect Biotron", "Export WAV", "Troubleshoot"]) assert.ok(html.includes(term));
});

test("the deep link selects Biotron and all channels while ordinary Studio opens on audio", () => {
  const overrides = {
    "@/components/BiotronPanel": view("components/BiotronPanel"),
    "@/components/AudioDevicePicker": view("components/AudioDevicePicker"),
  };
  const studio = search => renderToStaticMarkup(React.createElement(view("components/Studio", {
    ...overrides, "next/navigation": { useSearchParams: () => new URLSearchParams(search) },
  }).default));
  const midi = studio("?input=biotron");
  assert.match(midi, /aria-pressed="true"[^>]*>Biotron MIDI/);
  assert.match(midi, /<option value="0" selected="">All channels/);
  assert.match(midi, /Connect Biotron/);
  assert.match(midi, /<button disabled=""[^>]*title="Connect Biotron before recording"/);
  assert.match(midi, /Test sound/);
  assert.doesNotMatch(midi, />Connect input<|latency ms/);
  const audio = studio("");
  assert.match(audio, /aria-pressed="true"[^>]*>Audio input/);
  assert.match(audio, />Connect input</);
  assert.doesNotMatch(audio, /Connect Biotron/);
});
