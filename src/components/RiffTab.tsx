import { useState, type ReactNode } from "react";
import type { useProgressionPlayer } from "@/hooks/useProgressionPlayer";
import { useTiltStep } from "@/hooks/useTiltStep";
import type { GuitarPick, GuitarRiff } from "@/lib/progressions/songPath";
import styles from "./ProgressionGenerator.module.css";

interface Props {
  riff: GuitarRiff;
  player: ReturnType<typeof useProgressionPlayer>;
  bpm: number;
  transport: (onPlay: () => void, label: string) => ReactNode;
}

const strings = [4, 5, 6];
const counts = ["1", "e", "&", "a", "2", "e", "&", "a", "3", "e", "&", "a", "4", "e", "&", "a"];

function position(pick: GuitarPick) {
  return `String ${pick.string} · ${pick.fret ? "fret " + pick.fret : "open"}`;
}

export default function RiffTab({ riff, player, bpm, transport }: Props) {
  const [soloBar, setSoloBar] = useState<number | null>(null);
  const [selected, setSelected] = useState(0);
  const picks = soloBar === null ? riff.bars.flat() : riff.bars[soloBar];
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
      player.playRiff(picks, bpm);
    }
  }

  return <section id="play-along" className={styles.riff} aria-label="Guitar intro tab">
    <h2>{riff.tuning} <small>low to high</small></h2>
    <div className={styles.modes} role="group" aria-label="Loop length">
      <button type="button" aria-pressed={soloBar === null} onClick={() => chooseBar(null)}>All bars</button>
      {riff.bars.map((_, i) => <button key={i} type="button" aria-pressed={soloBar === i}
        onClick={() => chooseBar(i)}>Bar {i + 1}</button>)}
    </div>
    <div className={styles.pickCue}>
      <strong>{position(picks[current])}</strong>
      <span>Next · {position(picks[(current + 1) % picks.length])}</span>
    </div>
    <p className={styles.barLabel}>Bar {bar + 1} of {riff.bars.length} · Pick {current - offset + 1} of {counts.length}</p>
    <div className={styles.tab}>
      {[0, 8].map(start => <div key={start} className={styles.halfBar}>
        <div aria-hidden="true"><span />{strings.map(s => <b key={s}>{s} {s === 5 ? "G" : "C"}</b>)}</div>
        {riff.bars[bar].slice(start, start + 8).map((pick, i) => {
          const index = start + i;
          return <button type="button" key={index} aria-current={current === offset + index}
            aria-label={`Pick ${index + 1}, ${position(pick)}`} disabled={busy}
            onClick={() => { setSelected(offset + index); player.preview([pick.midi], "guitar"); }}>
            <span>{counts[index]}</span>
            {strings.map(s => <span key={s}>{s === pick.string && <b>{pick.fret}</b>}</span>)}
          </button>;
        })}
      </div>)}
    </div>
    <p className={styles.help}>Read left to right. A 0 means open. Tap a column while stopped to hear that pick.</p>
    {transport(toggle, "Play riff")}
  </section>;
}
