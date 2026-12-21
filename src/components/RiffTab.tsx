import { useState, type ReactNode } from "react";
import type { useProgressionPlayer } from "@/hooks/useProgressionPlayer";
import { useTiltStep } from "@/hooks/useTiltStep";
import { pickedNotes, type GuitarPick, type GuitarRiff } from "@/lib/progressions/songPath";
import styles from "./ProgressionGenerator.module.css";

interface Props {
  riff: GuitarRiff;
  player: ReturnType<typeof useProgressionPlayer>;
  bpm: number;
  transport: (onPlay: () => void, label: string) => ReactNode;
}

function position(pick: GuitarPick) {
  return pickedNotes(pick).map(note => `String ${note.string} · ${note.fret ? "fret " + note.fret : "open"}`).join(" + ");
}

export default function RiffTab({ riff, player, bpm, transport }: Props) {
  const [soloBar, setSoloBar] = useState<number | null>(null);
  const [selected, setSelected] = useState(0);
  const [withBass, setWithBass] = useState(true);
  const all = riff.bars.flat();
  const hasBass = all.some(pick => pick.bass);
  const strings = [...new Set(all.flatMap(pickedNotes).map(note => note.string))].sort((a, b) => a - b);
  const part = soloBar === null ? all : riff.bars[soloBar];
  const picks = withBass ? part : part.map(({ string, fret, midi }) => ({ string, fret, midi }));
  const counts = ["1", "2", "3", "4"].flatMap(n => riff.picksPerBeat === 2 ? [n, "&"] : [n, "e", "&", "a"]);
  const current = player.playing ? player.activeIndex ?? 0 : selected;
  const bar = soloBar ?? Math.floor(current / counts.length);
  const offset = soloBar === null ? bar * counts.length : 0;
  const busy = player.playing || player.starting;

  useTiltStep(direction => {
    if (!busy) setSelected(i => (i + direction + picks.length) % picks.length);
  });

  function chooseBar(index: number | null) {
    if (index === soloBar) return;
    player.stopLoop();
    setSoloBar(index);
    setSelected(0);
  }

  function toggle() {
    if (busy) {
      setSelected(current);
      player.stopLoop();
    } else {
      setSelected(0);
      player.playRiff(picks, bpm, riff.picksPerBeat);
    }
  }

  return <section id="play-along" className={styles.riff} aria-label={`Guitar ${riff.label.toLowerCase()}`}>
    <h2>{riff.tuning} · {riff.stringLabels.join(" ")} <small>low to high</small></h2>
    <div className={styles.modes} role="group" aria-label="Loop length">
      <button type="button" aria-pressed={soloBar === null} onClick={() => chooseBar(null)}>All bars</button>
      {riff.bars.map((_, i) => <button key={i} type="button" aria-pressed={soloBar === i}
        onClick={() => chooseBar(i)}>Bar {i + 1}</button>)}
    </div>
    {hasBass && <label className={styles.metronome}>
      <input type="checkbox" aria-label="Include thumb bass" checked={withBass} onChange={event => {
        player.stopLoop();
        setWithBass(event.target.checked);
        setSelected(0);
      }} />Include thumb bass
    </label>}
    <div className={styles.pickCue} data-paired={hasBass}>
      <strong>{position(picks[current])}</strong>
      <span>Next · {position(picks[(current + 1) % picks.length])}</span>
    </div>
    <p className={styles.barLabel}>Bar {bar + 1} of {riff.bars.length} · Pick {current - offset + 1} of {counts.length}</p>
    <div className={styles.tab} data-density={riff.picksPerBeat} style={{ "--rows": strings.length + 1 } as React.CSSProperties}>
      {(riff.picksPerBeat === 2 ? [0] : [0, 8]).map(start => <div key={start} className={styles.halfBar}>
        <div aria-hidden="true"><span />{strings.map(s => <b key={s}>{s} {riff.stringLabels[riff.stringLabels.length - s]}</b>)}</div>
        {picks.slice(offset + start, offset + start + 8).map((pick, i) => {
          const index = start + i;
          const notes = pickedNotes(pick);
          return <button type="button" key={index} aria-current={current === offset + index}
            aria-label={`Pick ${index + 1}, ${position(pick)}`} disabled={busy}
            onClick={() => { setSelected(offset + index); player.preview(notes.map(note => note.midi), "guitar"); }}>
            <span>{counts[index]}</span>
            {strings.map(s => {
              const note = notes.find(n => n.string === s);
              return <span key={s}>{note && <b>{note.fret}</b>}</span>;
            })}
          </button>;
        })}
      </div>)}
    </div>
    {riff.barTips && <p className={styles.practiceCue}>{riff.barTips[bar]}</p>}
    <p className={styles.help}>{hasBass ? "Play stacked numbers together." : "Read left to right."} A 0 means open. Tap a column while stopped to hear it.</p>
    {transport(toggle, "Play riff")}
  </section>;
}
