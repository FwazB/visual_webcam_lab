"use client";

import { useEffect, useRef, useState } from "react";
import { BiotronSynth, type BiotronVoice } from "@/lib/studio/biotron";
import type { StudioEngine } from "@/lib/studio/engine";

// A short audio check independent of MIDI, the input meter and the recorded take.
// The guide owns its context. In Studio we borrow the transport's context.
export function useBiotronPreview(ensureEngine?: () => Promise<StudioEngine>) {
  const context = useRef<AudioContext | null>(null);
  const generation = useRef(0);
  const release = useRef<(() => void) | null>(null);
  const [error, setError] = useState<string | null>(null);

  function stop() {
    generation.current++;
    release.current?.();
    release.current = null;
  }

  useEffect(() => () => {
    stop();
    void context.current?.close().catch(() => {});
    context.current = null;
  }, []);

  async function play(voice: BiotronVoice, level = 0.7) {
    stop();
    const request = generation.current;
    setError(null);
    try {
      const ctx = ensureEngine ? (await ensureEngine()).ctx : (context.current ??= new AudioContext());
      if (request !== generation.current) return;
      await ctx.resume();
      if (request !== generation.current) return;
      const synth = new BiotronSynth(ctx, ctx.destination);
      synth.setVoice(voice);
      synth.setLevel(level);
      const note = { channel: 1, note: 64, velocity: 100 };
      synth.handle({ ...note, type: "on" });
      const off = window.setTimeout(() => synth.handle({ ...note, type: "off" }), 690);
      const end = window.setTimeout(() => synth.dispose(), 2600);
      release.current = () => {
        window.clearTimeout(off);
        window.clearTimeout(end);
        synth.dispose();
      };
    } catch {
      if (request === generation.current) setError("Couldn’t play the test note. Check browser audio and try again.");
    }
  }

  return { play, stop, error };
}
