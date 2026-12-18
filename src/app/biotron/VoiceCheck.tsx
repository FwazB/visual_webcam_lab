"use client";

import { useBiotronPreview } from "@/hooks/useBiotronPreview";
import styles from "./guide.module.css";

const voices = [
  ["bloom", "Bloom", "A soft swell that holds under a melody."],
  ["pluck", "Pluck", "A quick attack that makes the rhythm easy to hear."],
  ["glass", "Glass", "A bright chime with a longer tail."],
] as const;

export default function VoiceCheck() {
  const preview = useBiotronPreview();
  return (
    <div className={styles.voices}>
      <h3>Hear the Studio voices</h3>
      <p>Play the same E on each synth. These samples use your browser audio, so you can listen before connecting.</p>
      {voices.map(([id, name, description]) => (
        <div key={id}>
          <button type="button" onClick={() => void preview.play(id)} aria-label={`Play ${name} test note`}>
            <span aria-hidden="true">▶</span> {name}
          </button>
          <span>{description}</span>
        </div>
      ))}
      {preview.error && <p role="alert">{preview.error}</p>}
    </div>
  );
}
