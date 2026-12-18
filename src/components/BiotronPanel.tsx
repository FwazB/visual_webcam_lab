"use client";

import { useEffect, useRef, useState } from "react";
import { useBiotronPreview } from "@/hooks/useBiotronPreview";
import { midiToName } from "@/lib/instrument/pitch";
import { BiotronSession } from "@/lib/studio/biotronSession";
import type { BiotronVoice } from "@/lib/studio/biotron";
import type { StudioEngine } from "@/lib/studio/engine";
import type { MidiInputState } from "@/lib/studio/midiInput";

interface Props {
  ensureEngine: () => Promise<StudioEngine>;
  recording: boolean;
  input: MidiInputState;
  onChange: (state: MidiInputState) => void;
}

const emptySignal = { note: "—", intensity: null as number | null, bend: "—" };
const control = "rounded border border-emerald-100/20 bg-black/40 px-2 py-1.5 text-white max-w-full disabled:opacity-50";
const button = "rounded bg-white/10 hover:bg-white/20 text-white px-3 py-2 disabled:opacity-50";
const field = "flex items-center gap-2 text-emerald-100/75 min-w-0";

export default function BiotronPanel({ ensureEngine, recording, input, onChange }: Props) {
  const session = useRef<BiotronSession | null>(null);
  const [signal, setSignal] = useState(emptySignal);
  const [voice, setVoice] = useState<BiotronVoice>("bloom");
  const [level, setLevel] = useState(70);
  const preview = useBiotronPreview(ensureEngine);

  useEffect(() => {
    let current = emptySignal;
    let timer = 0;
    const connection = new BiotronSession(ensureEngine, onChange, event => {
      if (!event || event.type === "panic") current = emptySignal;
      else if (event.type === "on") current = { ...current, note: `${midiToName(event.note)} · ch ${event.channel}` };
      else if (event.type === "intensity") current = { ...current, intensity: event.value };
      else if (event.type === "bend") current = { ...current, bend: `${Math.round(event.value / 8192 * 200)}¢` };
      // Audio follows every MIDI event. Only the readout is rate limited.
      if (!timer) timer = window.setTimeout(() => { timer = 0; setSignal(current); }, 70);
    });
    session.current = connection;
    return () => {
      session.current = null;
      connection.dispose();
      window.clearTimeout(timer);
    };
  }, [ensureEngine, onChange]);

  const ready = input.status === "ready";
  const canConnect = input.status === "idle" || input.status === "error";
  const status = {
    idle: "Connect with a USB data cable, then allow MIDI access. No microphone needed.",
    requesting: "Allow MIDI in the browser prompt.",
    opening: "Opening MIDI and audio…",
    select: input.ports.length ? "Select the Biotron input." : "Waiting for USB MIDI. Check the data cable and port.",
    error: input.error,
    ready: recording ? "Recording synth audio" : "Listening for notes · Touch a leaf or shade the light sensor.",
  }[input.status];

  return (
    <section aria-label="Biotron instrument" data-midi-controls className="shrink-0 border-b border-emerald-100/15 bg-[#09251e] px-4 py-3 text-xs">
      <div className="flex flex-wrap items-center gap-3">
        {canConnect ? (
          <button className="rounded bg-emerald-300 px-3 py-2 font-semibold text-emerald-950 hover:bg-emerald-200"
            onClick={() => session.current?.connect()}>Connect Biotron</button>
        ) : (
          <button className={button} disabled={recording && ready}
            onClick={() => session.current?.disconnect()}>{ready ? "Disconnect" : "Cancel"}</button>
        )}
        {input.ports.length > 0 && (
          <label className={field}>Port
            <select className={`${control} w-48 min-w-0`} value={input.selectedId ?? ""} disabled={recording && ready}
              onChange={e => session.current?.select(e.target.value)}>
              <option value="" disabled>Choose MIDI input</option>
              {input.ports.map(port => <option key={port.id} value={port.id}>{port.name}</option>)}
            </select>
          </label>
        )}
        <label className={field}>Channel
          <select className={control} defaultValue="0" onChange={e => session.current?.setChannel(Number(e.target.value))}>
            <option value="0">All channels</option>
            {Array.from({ length: 16 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
          </select>
        </label>
        <label className={field}>Voice
          <select className={control} value={voice} onChange={e => {
            const next = e.target.value as BiotronVoice;
            setVoice(next);
            session.current?.setVoice(next);
          }}>
            <option value="bloom">Bloom</option>
            <option value="pluck">Pluck</option>
            <option value="glass">Glass</option>
          </select>
        </label>
        <label className={field}>Level
          <input type="range" min={0} max={100} value={level} className="w-24 accent-emerald-300"
            onChange={e => {
              setLevel(Number(e.target.value));
              session.current?.setLevel(Number(e.target.value) / 100);
            }} />
          <span className="w-9 tabular-nums">{level}%</span>
        </label>
        <button className={button} disabled={recording || level === 0} onClick={() => void preview.play(voice, level / 100)}>Test sound</button>
        <button className={button} onClick={() => { preview.stop(); session.current?.panic(); }}>All notes off</button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-emerald-100/80">
        <span role="status" className={input.error || (recording && !ready) ? "text-amber-200" : ""}>
          {recording && !ready ? "MIDI lost. Stop to keep this take or reconnect. " : ""}{status}
        </span>
        {preview.error && <span role="alert" className="text-amber-200">{preview.error}</span>}
        <span className="font-mono">Last note {signal.note}</span>
        <span className="flex items-center gap-2 font-mono">
          CC90 <meter aria-label="Plant intensity" className="w-20" min={0} max={127} value={signal.intensity ?? 0} />
          {signal.intensity ?? "—"}
        </span>
        <span className="font-mono">Bend {signal.bend}</span>
      </div>
    </section>
  );
}
