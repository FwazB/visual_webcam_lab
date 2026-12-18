/* eslint-disable @typescript-eslint/no-require-imports -- Node loads the renderer with the repository's TypeScript test hook. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { drawFretboard } = require("../src/lib/lesson/drawFretboard");
const { KEYS, SHAPES, resolveShape } = require("../src/lib/lesson/shapes");
const { YUKON } = require("../src/lib/lesson/songs");
const { GUITAR_STANDARD, BASS_STANDARD } = require("../src/lib/instrument/profile");
const { noteAt } = require("../src/lib/instrument/positions");

const target = (string, fret, label) => ({ string, fret, label, color: "#ffcc00" });

function render(profile, width, targets, pulse) {
  const text = [], rings = [];
  const ctx = {
    clearRect() {}, fillRect() {}, moveTo() {}, lineTo() {}, fill() {},
    beginPath() { this.circle = null; },
    arc(x, y, radius) { this.circle = { x, y, radius }; },
    stroke() { if (this.circle) rings.push({ ...this.circle, color: this.strokeStyle }); },
    createRadialGradient() { return { addColorStop() {} }; },
    fillText(value, x, y) {
      const size = Number(/(\d+)px/.exec(this.font)[1]);
      // A conservative text box for the renderer's monospace fonts.
      const w = size * 0.65 * value.length;
      const left = x - (this.textAlign === "center" ? w / 2 : this.textAlign === "right" ? w : 0);
      const top = y - (this.textBaseline === "middle" ? size / 2 : this.textBaseline === "bottom" ? size : 0);
      text.push({ value, x, y, size, left, right: left + w, top, bottom: top + size, baseline: this.textBaseline });
    },
  };
  drawFretboard(ctx, width, 176, profile, targets, pulse);
  return { text, rings, numbers: text.filter(t => t.baseline === "top") };
}

function overlaps(a, b) {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

test("phone-size guitar boards fit every transposed shape and YUKON chord with legible, separate targets", () => {
  const charts = SHAPES.flatMap(shape => KEYS.map((_, pc) =>
    resolveShape(shape, pc, GUITAR_STANDARD).map(p => target(p.string, p.fret, p.role))));
  const fingers = { index: "1", middle: "2", ring: "3", pinky: "4" };
  for (const chord of Object.values(YUKON.voicings[GUITAR_STANDARD.id])) {
    charts.push(chord.notes.map(n => target(n.s, n.f, fingers[n.finger])));
  }
  for (const width of [320, 360, 390]) for (const targets of charts) {
    const { text, rings, numbers } = render(GUITAR_STANDARD, width, targets);
    assert.equal(rings.length, targets.length);
    assert.ok(numbers.every(n => n.size >= 11));
    for (const label of text) {
      assert.ok(label.left >= 0 && label.right <= width && label.top >= 0 && label.bottom <= 176);
      assert.ok(text.every(other => label === other || !overlaps(label, other)));
    }
    for (const [index, ring] of rings.entries()) {
      const t = targets[index];
      assert.equal(ring.x, numbers.find(n => n.value === String(t.fret))?.x);
      assert.equal(ring.y, text[t.string].y);
      assert.ok(text.some(label => label.x === ring.x && label.y === ring.y && label.value === t.label));
      assert.ok(text.some(label => label.value === noteAt(GUITAR_STANDARD, t.string, t.fret)
        && label.x > ring.x && label.y < ring.y && ring.y - label.y < ring.radius));
      const bounds = { left: ring.x - ring.radius, right: ring.x + ring.radius,
        top: ring.y - ring.radius, bottom: ring.y + ring.radius };
      assert.ok(text.every(label => (label.x === ring.x && label.y === ring.y) || !overlaps(label, bounds)));
    }
  }
});

test("open strings and fret 22 share a stable view even when a played note falls outside it", () => {
  const targets = [target(0, 0, "R"), target(4, 21, "3"), target(5, 22, "5")];
  const { numbers, rings } = render(GUITAR_STANDARD, 320, targets);
  assert.equal(rings.length, 3);
  for (let i = 0; i < targets.length; i++) {
    assert.equal(rings[i].x, numbers.find(n => n.value === String(targets[i].fret))?.x);
  }
  for (const fret of [1, 22]) {
    const played = render(GUITAR_STANDARD, 320, targets, { string: 5, fret, ok: true, at: performance.now() });
    assert.deepEqual(played.numbers, numbers);
    assert.equal(played.rings.length, rings.length + (fret === 22 ? 1 : 0));
  }
});

test("bass keeps its original fixed window and open-string position", () => {
  const { numbers, rings } = render(BASS_STANDARD, 320, [target(0, 0, "R"), target(1, 17, "5")]);
  assert.deepEqual(numbers.map(n => Number(n.value)), Array.from({ length: 15 }, (_, i) => i + 1));
  assert.equal(rings.length, 1);
  assert.equal(rings[0].x, 40);
});
