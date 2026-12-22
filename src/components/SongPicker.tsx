import { useRef, useState, type KeyboardEvent } from "react";
import { LEVELS, SONGS, type LevelId } from "@/lib/progressions/songPath";
import styles from "./SongPicker.module.css";

function searchable(text: string) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/['’]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

const tracks = SONGS.map((song, index) => ({
  ...song, index, label: LEVELS.find(level => level.id === song.level)!.label,
  search: searchable(song.title + " " + song.artist),
}));

function RecordIcon() {
  return <svg className={styles.record} viewBox="0 0 80 80" aria-hidden="true">
    <circle cx="40" cy="40" r="39" fill="currentColor" />
    <path fill="var(--sheet)" opacity=".18" d="M40 40 7 19A39 39 0 0 1 26 3ZM40 40l33 21a39 39 0 0 1-19 16Z" />
    {[34, 31, 26, 22, 19].map(r =>
      <circle key={r} cx="40" cy="40" r={r} fill="none" stroke="var(--sheet)" strokeOpacity=".32" strokeWidth=".8" />)}
    <circle cx="40" cy="40" r="15" fill="var(--pink)" />
    <circle cx="40" cy="40" r="3.5" fill="var(--sheet)" stroke="currentColor" strokeWidth="1.5" />
  </svg>;
}

export default function SongPicker({ index, onChoose }: { index: number; onChoose: (index: number) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [level, setLevel] = useState<LevelId | "all">("all");
  const current = tracks[index];
  const words = searchable(query).split(" ");
  const matches = tracks.filter(track => (level === "all" || track.level === level)
    && words.every(word => track.search.includes(word)));

  function open() {
    dialog.current?.showModal();
    if (window.matchMedia("(pointer: fine)").matches) search.current?.focus();
    results.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
  }

  function choose(next: number) {
    dialog.current?.close();
    onChoose(next);
  }

  function clear() {
    setQuery("");
    setLevel("all");
  }

  function navigate(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return;
    const field = event.target === search.current;
    if (field && event.key === "Enter" && matches.length) {
      event.preventDefault();
      choose(matches[0].index);
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const rows = results.current?.querySelectorAll("button");
    if (!rows?.length) return;
    event.preventDefault();
    const position = Array.from(rows).findIndex(row => row === event.target);
    if (event.key === "ArrowDown") rows[Math.min(position + 1, rows.length - 1)].focus();
    else if (position <= 0) search.current?.focus();
    else rows[position - 1].focus();
  }

  return <>
    <div className={styles.picker}>
      <div className={styles.track} aria-live="polite" aria-atomic="true">
        <RecordIcon />
        <div>
          <span className={styles.level}>{current.label}</span>
          <h2>{current.title}</h2>
          <p>{current.artist}</p>
        </div>
      </div>
      <div className={styles.actions}>
        <button type="button" className={styles.browse} aria-haspopup="dialog" onClick={open}>
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d="M1 4h10M1 9h8M1 14h6M14 14V3l5 1.5" /><ellipse cx="11.5" cy="14.5" rx="2.5" ry="2" fill="currentColor" />
          </svg>
          Choose a song
        </button>
        <div className={styles.steps} role="group" aria-label={`Song ${index + 1} of ${tracks.length}`}>
          <button type="button" aria-label="Previous song" onClick={() => onChoose((index + tracks.length - 1) % tracks.length)}>
            <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true"><path d="M3 3h2v12H3zm12 0v12L6 9z" /></svg>
          </button>
          <span aria-hidden="true">{index + 1} / {tracks.length}</span>
          <button type="button" aria-label={index === tracks.length - 1 ? "Back to first song" : "Next song"}
            onClick={() => onChoose((index + 1) % tracks.length)}>
            <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true"><path d="M13 3h2v12h-2zM3 3v12l9-6z" /></svg>
          </button>
        </div>
      </div>
    </div>
    <dialog ref={dialog} className={styles.dialog} aria-labelledby="song-picker-title"
      onClose={clear} onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
      <div className={styles.library}>
        <div className={styles.heading}>
          <h2 id="song-picker-title">Choose a song</h2>
          <button type="button" aria-label="Close song picker" onClick={() => dialog.current?.close()}>
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" stroke="currentColor" strokeWidth="2">
              <path d="M3 3l14 14M3 17 17 3" />
            </svg>
          </button>
        </div>
        <label className={styles.search}>
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
            <circle cx="8" cy="8" r="6" /><path d="m12.5 12.5 5.5 5.5" />
          </svg>
          <input ref={search} type="search" aria-label="Search by song or artist" placeholder="Search by song or artist"
            autoComplete="off" value={query} onChange={event => setQuery(event.target.value)} onKeyDown={navigate} />
        </label>
        <div className={styles.filters} role="group" aria-label="Difficulty">
          <button type="button" aria-pressed={level === "all"} onClick={() => setLevel("all")}>All</button>
          {LEVELS.map(item => <button key={item.id} type="button" aria-pressed={level === item.id}
            onClick={() => setLevel(item.id)}>{item.label}</button>)}
        </div>
        <div className={styles.results} ref={results} key={level + ":" + query} onKeyDown={navigate}>
          {matches.map(track => <button type="button" value={track.id} key={track.id} aria-current={track.index === index}
            onClick={() => choose(track.index)}>
            <span className={styles.number} aria-hidden="true">{String(track.index + 1).padStart(2, "0")}</span>
            <span><strong>{track.title}</strong><span className={styles.artist}>{track.artist}</span></span>
            <span className={styles.level}>{track.label}</span>
          </button>)}
          {!matches.length && <div className={styles.empty}>
            <p role="status">No songs match this search.</p>
            <button type="button" onClick={() => { clear(); search.current?.focus(); }}>Show all songs</button>
          </div>}
        </div>
      </div>
    </dialog>
  </>;
}
