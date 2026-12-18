"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useGuitarPitch, type GuitarPitch } from "@/hooks/useGuitarPitch";
import type { useProgressionPlayer } from "@/hooks/useProgressionPlayer";
import { GUITAR_STANDARD } from "@/lib/instrument/profile";
import { midiToName } from "@/lib/instrument/pitch";
import type { BandOptions } from "@/lib/music/band";
import type { Grip } from "@/lib/music/voicings";
import { ON_BEAT_MS } from "@/lib/progressions/player";
import type { Chord } from "@/lib/progressions/music";
import styles from "./PlayAlong.module.css";

type Player = ReturnType<typeof useProgressionPlayer>;
type Settings = Omit<BandOptions, "roots" | "meter">;
interface Props {
  player: Player;
  chords: Chord[];
  current: number;
  next: number;
  start: number;
  beats: number[] | undefined;
  meter: BandOptions["meter"];
  settings: Settings;
  onSettings: (value: Settings) => void;
  grip: Grip;
  onGrip: (value: Grip) => void;
  transport: ReactNode;
  onSimple: () => void;
}

const stringNames = ["Low E", "A", "D", "G", "B", "High E"];
const feels = { blues: "Blues", "neo-soul": "Neo-soul", funk: "Funk", ambient: "Ambient" };
const grips = { original: "Original", easy: "Easy", smooth: "Smooth", higher: "Higher" };
const backgrounds = ["bass", "drums"] as const;

function frets(chords: Chord[]) {
  return chords.flatMap(chord => chord.strings.flatMap(s => s.fret ? [s.fret] : []));
}

function slot(fret: number | null) {
  return fret === null ? "mute" : fret === 0 ? "open" : String(fret);
}

function Neck({ chords, current, next }: Pick<Props, "chords" | "current" | "next">) {
  const now = chords[current], then = chords[next];
  const change = now.strings.some(({ fret }, i) => fret !== then.strings[i].fret);
  const whole = frets(chords);
  // Hold the window still for the entire phrase wherever possible.
  const visible = Math.max(...whole) - Math.min(...whole) < 7 ? whole : frets([now, then]);
  const hi = Math.max(1, ...visible), lo = Math.min(hi, ...visible);
  const count = Math.max(6, hi - lo + 1);
  const first = Math.max(1, hi - count + 1);
  const row = [0, ...Array.from({ length: count }, (_, i) => first + i)];
  const summary = now.strings.map(({ fret }, i) =>
    stringNames[i] + " " + slot(fret) + (change ? " to " + slot(then.strings[i].fret) : "")).join(". ");
  return <>
    <div role="img" aria-label={now.name + " to " + then.name + ". " + summary} className={styles.neck}>
      <div className={styles.frets} style={{ gridTemplateColumns: `1.1rem repeat(${row.length}, minmax(0, 1fr))` }} aria-hidden="true">
        <span />
        {row.map(n => <span key={n} className={styles.number}>{n}</span>)}
        {now.strings.map(({ fret, finger }, s) => {
          const to = then.strings[s].fret;
          const hold = finger === then.strings[s].finger;
          return <div className={styles.stringRow} key={s}>
            <b>{GUITAR_STANDARD.stringLabels[s]}</b>
            {row.map(n => {
              const active = fret === n, upcoming = to === n && change;
              return <span className={styles.cell} key={n} data-open={n === 0}
                style={{ "--thickness": (2.35 - 0.27 * s) + "px" } as React.CSSProperties}>
                {(active || upcoming)
                  ? <span className={active && upcoming && hold ? styles.held : active ? styles.note : styles.target}>
                    {n === 0 ? "0" : active ? finger : then.strings[s].finger}
                  </span>
                  : n === 0 && fret === null ? "×" : null}
              </span>;
            })}
          </div>;
        })}
      </div>
    </div>
    <div className={styles.key}>
      <span><i className={styles.note} />Now</span>
      <span><i className={styles.held} />Hold</span>
      <span><i className={styles.target} />Next</span>
      <span>Dots show fingers</span>
    </div>
    <p className={styles.moves}>
      {now.strings.map(({ fret, finger }, s) => {
        const to = then.strings[s].fret;
        if (fret === null && to === null) return null;
        const stay = change && fret === to;
        const swap = stay && finger !== then.strings[s].finger;
        return <span key={s}>{stringNames[s]} <strong>{stay && !swap ? "hold " : ""}{slot(fret)}
          {swap && " · finger " + finger + " → " + then.strings[s].finger}
          {to !== fret && " → " + slot(to)}</strong></span>;
      })}
    </p>
  </>;
}

function PickFeedback({ player, chords, pitch }: Pick<Props, "player" | "chords"> & { pitch: GuitarPitch }) {
  const [feedback, setFeedback] = useState("");
  const { onNote, context } = pitch;
  const check = player.checkNote;
  // Keep listening across turns. The pitch detector can report a pick after
  // the beat display has moved on, so the player checks the onset timestamp.
  useEffect(() => {
    if (!context) return;
    let clear: number;
    const unsubscribe = onNote(note => {
      if (context.state !== "running" || note.confidence < 0.7 || note.kind !== "pluck") return;
      const result = check(note.midi, context.currentTime - note.t);
      if (!result || !chords[result.index]) return;
      const { match, offsetMs } = result;
      const timing = Math.abs(offsetMs) <= ON_BEAT_MS ? "on the beat" :
        Math.abs(offsetMs) + " ms " + (offsetMs < 0 ? "early" : "late");
      setFeedback(midiToName(note.midi) + " · " + (match ? "matches " : "outside ") + chords[result.index].name + " · " + timing);
      window.clearTimeout(clear);
      clear = window.setTimeout(() => setFeedback(""), 1600);
    });
    return () => { unsubscribe(); window.clearTimeout(clear); };
  }, [check, chords, context, onNote]);
  return feedback || (player.cue?.guide || player.cue?.count
    ? "Feedback starts on your turn." : "Pick one note on each beat.");
}

function InputCheck({ player, chords, guide }: Pick<Props, "player" | "chords"> & { guide: Settings["mix"]["guide"] }) {
  const pitch = useGuitarPitch(GUITAR_STANDARD);
  const { status, stop, context } = pitch;
  useEffect(() => {
    const hide = () => { if (document.hidden) stop(); };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", stop);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", stop);
    };
  }, [stop]);
  const active = status !== "idle" && status !== "error";
  return <div className={styles.input}>
    <button type="button" onClick={() => { if (active) stop(); else void pitch.start(); }}>
      {status === "starting" ? "Cancel connection" : active ? "Disconnect guitar" : "Connect guitar"}
    </button>
    {active && status !== "starting" && <select aria-label="Guitar input" value={pitch.selectedDeviceId ?? ""}
      onChange={e => { if (e.target.value) pitch.selectDevice(e.target.value); }}>
      <option value="">Choose input</option>
      {pitch.devices.map(device => <option key={device.deviceId} value={device.deviceId}>{device.label || device.deviceId}</option>)}
    </select>}
    {status === "suspended" && <button type="button" onClick={() => void context?.resume()}>Resume input</button>}
    <p role="status">{pitch.error || (status === "running" ? player.cue && guide !== "always"
      ? <PickFeedback player={player} chords={chords} pitch={pitch} />
      : "For single-note feedback, choose Take turns or Off and press Play along."
      : "Optional single-note feedback. Use headphones and a direct input.")}</p>
  </div>;
}

export default function PlayAlong({ player, chords, current, start, next, beats, meter, settings, onSettings,
  grip, onGrip, transport, onSimple }: Props) {
  const { cue, playing, starting } = player;
  const { mix, style, length } = settings;
  const count = Math.min(chords.length, length === "one" ? 1 : length === "pair" ? 2 : chords.length);
  const pulses = Array.from({ length: count }, (_, i) => beats?.[(start + i) % chords.length] ?? 4)
    .reduce((sum, n) => sum + n, 0);
  const pulse = cue?.pulse ?? 0;
  const bar = Math.floor(pulse / 4);
  const counting = cue && cue.count > 0;
  const beat = counting ? cue.count - 1 : pulse % 4;
  const caption = !cue ? playing ? "Simple loop" : "Play along" : counting ? "Count in" : cue.guide ? "Guide playing" : "Your turn";
  const locked = playing || starting;
  const simple = playing && !cue;
  const remaining = cue?.remaining ?? beats?.[current] ?? 4;
  return <section className={styles.deck} id="play-along" aria-label="2D play along">
    <div className={styles.strip} data-turn={cue && !counting && !cue.guide}>
      <h2 aria-live="polite">{caption}</h2>
      {!simple && <div className={styles.pulses} aria-hidden="true">
        {Array.from({ length: counting ? 4 : Math.min(4, pulses - bar * 4) }, (_, i) =>
          <span key={i} data-hit={!!cue && i === beat}>{i + 1}</span>)}
      </div>}
      <span>{meter}</span>
    </div>
    <div className={styles.body}>
      <div className={styles.head}>
        <strong>{chords[current].name}</strong>
        <div className={styles.next} data-ready={!!cue && !counting && remaining === 1}>
          <span>Next <b>{chords[next].name}</b></span>
          {!simple && <small>in {remaining} {remaining === 1 ? "beat" : "beats"}</small>}
        </div>
        {!simple && <p>{cue && !counting && "Pass " + (cue.pass + 1) + " · "}Bar {bar + 1} of {Math.ceil(pulses / 4)}</p>}
      </div>
      <Neck chords={chords} current={current} next={next} />
      {transport}
      <div className={styles.controls}>
        <label>Feel<select disabled={simple || starting} value={style} onChange={e => onSettings({ ...settings, style: e.target.value as Settings["style"] })}>
          {Object.entries(feels).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select></label>
        <label>Shapes<select disabled={locked} value={grip} onChange={e => onGrip(e.target.value as Grip)}>
          {Object.entries(grips).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select></label>
        <label>Loop<select disabled={locked} value={length === "pair" && chords.length < 2 ? "one" : length} onChange={e => onSettings({ ...settings, length: e.target.value as Settings["length"] })}>
          <option value="all">Full loop</option>
          <option value="pair" disabled={chords.length < 2}>Two chords</option>
          <option value="one">One chord</option>
        </select></label>
        <label>Guitar guide<select disabled={simple || starting} value={mix.guide} onChange={e => onSettings({ ...settings, mix: { ...mix, guide: e.target.value as typeof mix.guide } })}>
          <option value="always">Every pass</option><option value="alternate">Take turns</option><option value="off">Off</option>
        </select></label>
      </div>
      <div className={styles.parts}>
        {backgrounds.map(part => <button key={part} type="button" aria-pressed={mix[part]} disabled={simple || starting}
          onClick={() => onSettings({ ...settings, mix: { ...mix, [part]: !mix[part] } })}>
          {part === "bass" ? "Bass" : "Drums"}</button>)}
        <label><input type="checkbox" disabled={locked} checked={settings.countIn}
          onChange={e => onSettings({ ...settings, countIn: e.target.checked })} />Count in</label>
        <button type="button" className={styles.simple} onClick={onSimple} disabled={locked}>Simple loop</button>
      </div>
      <p className={styles.hint}>{cue && cue.style !== style ? feels[style] + " starts next bar."
        : simple ? "Simple loop plays the whole chart without the band."
        : !mix.bass && !mix.drums && mix.guide === "off" && !player.metronome ? "All parts are muted. Turn on a part or the metronome to hear the beat."
        : mix.guide === "alternate" ? "Listen for one pass, then play the next. Follow the beat lights."
        : mix.guide === "off" ? "Play the guitar part yourself. Tap a chord to start there."
        : "Tap a chord to start there. Choose Take turns to trade passes."}</p>
      <InputCheck player={player} chords={chords} guide={mix.guide} />
    </div>
  </section>;
}
