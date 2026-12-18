// Canvas drawing of the fretboard diagram: strings, frets, inlays, lesson
// targets and a fading ring on the last played note.

import type { InstrumentProfile } from "@/lib/instrument/profile";
import { noteAt } from "@/lib/instrument/positions";

export const DIAGRAM_FRETS = 15;

export interface DiagramTarget {
  string: number;
  fret: number;
  label: string;
  color: string;
}

export interface PlayedPulse {
  string: number;
  fret: number;
  ok: boolean;
  /** performance.now() when the note was played. */
  at: number;
}

const PULSE_MS = 600;

function guitarFretWindow(width: number, fretLimit: number, targets: DiagramTarget[]) {
  let low = fretLimit, high = 0;
  for (const { fret } of targets) {
    if (fret < 1 || fret > fretLimit) continue;
    low = Math.min(low, fret);
    high = Math.max(high, fret);
  }
  // Open strings have a separate column. Keep all fretted targets in view,
  // with about 48 CSS pixels per fret for a finger/role and a pitch label.
  const capacity = Math.max(1, Math.min(DIAGRAM_FRETS, Math.floor(width / 48)));
  const count = Math.min(fretLimit, Math.max(capacity, high - low + 1));
  const first = Math.max(1, high - count + 1);
  return { first, count };
}

export function drawFretboard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  profile: InstrumentProfile,
  targets: DiagramTarget[],
  pulse: PlayedPulse | null,
): void {
  ctx.clearRect(0, 0, w, h);
  const guitar = profile.id === "guitar-standard";
  const padL = guitar ? 60 : 40;
  const padR = 16;
  const padT = 24;
  const padB = guitar ? 30 : 22;
  const boardW = w - padL - padR;
  const boardH = h - padT - padB;
  if (boardW <= 0 || boardH <= 0) return;
  const { first, count } = guitar ? guitarFretWindow(boardW, profile.fretCount, targets) : { first: 1, count: DIAGRAM_FRETS };
  const last = first + count - 1;
  const visible = (fret: number) => fret === 0 || (fret >= first && fret <= last);
  const fretW = boardW / count;
  const stringH = boardH / Math.max(1, profile.stringCount - 1);
  const radius = guitar ? Math.min(11, stringH * 0.4, fretW * 0.35) : 13;
  const glowRadius = guitar ? Math.min(18, stringH / 2, fretW / 2) : 22;
  // Lowest string on top, as the player sees the neck when looking down.
  const yOf = (s: number) => padT + s * stringH;
  const openX = guitar ? 32 : padL;
  const xOf = (fret: number) => fret === 0 ? openX : padL + (fret - first + 0.5) * fretW;

  ctx.fillStyle = "#1c1410";
  ctx.fillRect(padL, padT, boardW, boardH);

  ctx.fillStyle = "rgba(255, 255, 255, 0.2)";
  for (const f of profile.inlayFrets) {
    if (!visible(f)) continue;
    const ys = f === 12 ? [padT + boardH / 3, padT + (2 * boardH) / 3] : [padT + boardH / 2];
    for (const y of ys) {
      ctx.beginPath();
      ctx.arc(xOf(f), y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  for (let f = 0; f <= count; f++) {
    const x = padL + f * fretW;
    const nut = f === 0 && first === 1;
    ctx.lineWidth = nut ? 3 : 1;
    ctx.strokeStyle = nut ? "rgba(255, 255, 255, 0.9)" : "rgba(200, 200, 200, 0.35)";
    ctx.beginPath();
    ctx.moveTo(x, padT);
    ctx.lineTo(x, padT + boardH);
    ctx.stroke();
  }

  ctx.font = "bold 13px monospace";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (let s = 0; s < profile.stringCount; s++) {
    const y = yOf(s);
    ctx.lineWidth = Math.max(0.6, 2 - s * 0.25);
    ctx.strokeStyle = "rgba(220, 200, 160, 0.7)";
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(padL + boardW, y);
    ctx.stroke();
    ctx.fillStyle = "rgba(220, 220, 220, 0.85)";
    ctx.fillText(profile.stringLabels[s] ?? String(s), guitar ? 15 : padL - 8, y);
  }

  ctx.fillStyle = "rgba(170, 170, 170, 0.7)";
  ctx.font = guitar ? "12px monospace" : "10px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  const numberY = padT + boardH + (guitar ? 17 : 4);
  if (guitar) ctx.fillText("0", openX, numberY);
  for (let f = first; f <= last; f++) ctx.fillText(String(f), xOf(f), numberY);

  const age = pulse ? performance.now() - pulse.at : Infinity;
  if (pulse && age < PULSE_MS && visible(pulse.fret)) {
    const a = 1 - age / PULSE_MS;
    ctx.strokeStyle = (pulse.ok ? "rgba(102,255,153," : "rgba(255,255,255,") + a + ")";
    ctx.lineWidth = 3;
    ctx.beginPath();
    const pulseRadius = guitar ? radius + 2 + (1 - a) * 4 : 18 + (1 - a) * 10;
    ctx.arc(xOf(pulse.fret), yOf(pulse.string), pulseRadius, 0, Math.PI * 2);
    ctx.stroke();
  }

  for (const t of targets) {
    if (!visible(t.fret)) continue;
    const x = xOf(t.fret);
    const y = yOf(t.string);
    const glow = ctx.createRadialGradient(x, y, 4, x, y, glowRadius);
    glow.addColorStop(0, t.color + "aa");
    glow.addColorStop(1, t.color + "00");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, glowRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = t.color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = t.color;
    ctx.font = "bold 11px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(t.label, x, y);
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.font = guitar ? "11px monospace" : "9px monospace";
    if (guitar) {
      ctx.textAlign = "left";
      ctx.textBaseline = "bottom";
    }
    ctx.fillText(noteAt(profile, t.string, t.fret), guitar ? x + radius + 3 : x, guitar ? y - 2 : y - 20);
  }
}
