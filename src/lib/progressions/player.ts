import { midiToHz } from "@/lib/instrument/pitch";
import { BeatClock } from "@/lib/lesson/beatClock";
import { Band, guidePlays, passage, type BandCue, type BandMix, type BandOptions } from "@/lib/music/band";
import { attacks, SampleBank } from "@/lib/music/sound";
import type { BandEvent, BandStyle } from "@/lib/music/arrange";
import { TICKS_PER_PULSE } from "@/lib/music/score";
import type { Instrument } from "./music";
import { pickedNotes, type GuitarPick, type GuitarRiff } from "./songPath";
import { requestPlaybackSession } from "./playbackSession";

interface Playback {
  starting: boolean;
  playing: boolean;
  metronome: boolean;
  activeIndex: number | null;
  error: string | null;
  cue?: BandCue & { remaining: number };
}

export const IDLE_PLAYBACK: Playback = { starting: false, playing: false, metronome: false, activeIndex: null, error: null };
const AUDIO_ERROR = "Audio couldn’t start. Tap a playback control to try again.";
const LOOKAHEAD = 0.1;
const EPSILON = 1e-9;
export const ON_BEAT_MS = 90;

function validTempo(bpm: number) {
  return Number.isFinite(bpm) && bpm > 0 && bpm <= 1000;
}

function validPitch(note: number) {
  return Number.isInteger(note) && note >= 0 && note <= 127;
}

function pitches(notes: number[]) {
  return notes.filter(validPitch).sort((a, b) => a - b);
}

/** Slot boundaries in beats, relative to the chosen starting chord. */
function loopClock(count: number, startIndex: number, beats?: number[]) {
  let total = 0;
  const ends = Array.from({ length: count }, (_, slot) => {
    const duration = beats?.[(startIndex + slot) % count] ?? 4;
    total += Number.isInteger(duration) && duration >= 1 && duration <= 16 ? duration : 4;
    return total;
  });
  return {
    picked: false,
    slotAt(position: number) {
      const beat = Math.max(0, position) + EPSILON;
      const pass = Math.floor(beat / total);
      const withinPass = beat - pass * total;
      return pass * count + ends.findIndex(end => withinPass < end);
    },
    startOf(slot: number) {
      return Math.floor(slot / count) * total + (ends[slot % count - 1] ?? 0);
    },
    endOf(slot: number) {
      return this.startOf(slot + 1);
    },
  };
}

/** Simultaneous notes share an attack, but release each string independently. */
function pickingClock(columns: ReturnType<typeof pickedNotes>[], perBeat: number) {
  const next = new Map<number, number>();
  const lengths = new Array<number[]>(columns.length);
  for (let i = columns.length - 1; i >= 0; i--) {
    // Release the old grip at a bar change even if its strings aren't picked again.
    const barEnd = (Math.floor(i / (4 * perBeat)) + 1) * 4 * perBeat;
    lengths[i] = columns[i].map(({ string }) => {
      const end = Math.min(next.get(string) ?? columns.length, barEnd);
      next.set(string, i);
      return end - i;
    });
  }
  return {
    picked: true,
    slotAt: (position: number) => Math.floor(Math.max(0, position) * perBeat + EPSILON),
    startOf: (slot: number) => slot / perBeat,
    endOf: (slot: number, voice = 0) => (slot + lengths[slot % columns.length][voice]) / perBeat,
  };
}

interface Loop {
  chords: number[][];
  instrument: Instrument;
  startIndex: number;
  firstBeat: number;
  clock: ReturnType<typeof loopClock> | ReturnType<typeof pickingClock>;
  scheduled: number;
  wave: PeriodicWave | null;
  band?: Band;
  countIn: number;
}

interface Voice {
  gain: GainNode;
  attack: number;
  kind: "click" | "count" | "loop" | "preview" | BandEvent["part"];
  endBeat?: number;
}

/** The loop and metronome share an audio clock. Previews can ring over a solo click. */
export class ProgressionPlayer {
  private context: AudioContext | null = null;
  private generation = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private resumeTimer: ReturnType<typeof setTimeout> | null = null;
  private releaseSession: (() => void) | null = null;
  private voices = new Map<AudioScheduledSourceNode, Voice>();
  private samples = new SampleBank();
  private loop: Loop | null = null;
  private pendingPreview: { notes: number[]; instrument: Instrument } | null = null;
  private metronome = false;
  private bpm = 84;
  private clock: BeatClock | null = null;
  private lastClick = -1;
  private state = IDLE_PLAYBACK;

  constructor(
    private readonly update: (state: Playback) => void,
    private readonly createContext = () => new AudioContext({ latencyHint: "interactive" }),
  ) {}

  private publish(starting = false, activeIndex: number | null = null, error: string | null = null) {
    const playing = this.loop !== null && !starting;
    const metronome = this.metronome;
    let cue: Playback["cue"];
    if (playing && this.loop?.band && this.clock && this.context) {
      // Read the clock once for the beat, the highlighted shape and the
      // countdown. Rendering a new instrument can span a beat boundary.
      const loop = this.loop;
      const position = this.loop.band.cue(this.clock.beatsAt(this.context.currentTime) - loop.firstBeat);
      const slot = loop.clock.slotAt(position.pulse);
      activeIndex = (loop.startIndex + slot) % loop.chords.length;
      cue = { ...position, remaining: loop.clock.startOf(slot + 1) - position.pulse };
    }
    const prev = this.state.cue;
    if (this.state.playing === playing && this.state.starting === starting && this.state.activeIndex === activeIndex &&
        this.state.metronome === metronome && this.state.error === error &&
        prev?.pass === cue?.pass && prev?.pulse === cue?.pulse && prev?.count === cue?.count &&
        prev?.guide === cue?.guide && prev?.style === cue?.style && prev?.remaining === cue?.remaining) return;
    this.state = { starting, playing, activeIndex, metronome, error, ...(cue ? { cue } : {}) };
    this.update(this.state);
  }

  private clearResumeTimer() {
    if (this.resumeTimer !== null) clearTimeout(this.resumeTimer);
    this.resumeTimer = null;
  }

  private discard(shouldStop: (voice: Voice) => boolean, fadeAt?: number) {
    for (const [osc, voice] of this.voices) {
      if (!shouldStop(voice)) continue;
      if (fadeAt !== undefined && voice.attack <= fadeAt && voice.endBeat !== undefined) {
        // Live mutes need a short release to avoid cutting a bass waveform
        // mid-cycle. A subsequent tempo change must not extend this tail.
        const end = Math.min(fadeAt + 0.012, this.clock!.timeAtBeat(voice.endBeat));
        if (end > fadeAt) {
          this.release(osc, voice.gain, fadeAt, end);
          voice.endBeat = undefined;
          continue;
        }
      }
      this.voices.delete(osc);
      osc.onended = null;
      osc.disconnect();
      voice.gain.disconnect();
      try { osc.stop(); } catch { /* Graph construction may have failed before start. */ }
    }
  }

  private releaseIfIdle() {
    if (this.metronome || this.loop) return;
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.clock = null;
    if (this.pendingPreview || this.voices.size) return;
    const ctx = this.context;
    this.context = null;
    if (ctx) {
      ctx.onstatechange = null;
      if (ctx.state !== "closed") void ctx.close().catch(() => {});
    }
    this.releaseSession?.();
    this.releaseSession = null;
  }

  private reset(error: string | null) {
    this.generation++;
    this.clearResumeTimer();
    this.metronome = false;
    this.loop = null;
    this.pendingPreview = null;
    this.discard(() => true);
    this.releaseIfIdle();
    this.publish(false, null, error);
  }

  stop = () => this.reset(null);

  stopLoop = () => {
    if (!this.metronome || this.state.starting) { this.stop(); return; }
    this.loop = null;
    this.pendingPreview = null;
    this.clearPhrase();
    this.publish(this.state.starting);
  };

  private clearPhrase() {
    // A queued count-in click also belongs to a running standalone metronome.
    if (this.metronome) {
      for (const voice of this.voices.values()) if (voice.kind === "count") voice.kind = "click";
    }
    this.discard(voice => voice.kind !== "click");
  }

  playRiff = (picks: GuitarPick[], bpm: number, perBeat: GuitarRiff["picksPerBeat"] = 4) => {
    const columns = picks.map(pickedNotes);
    if (!columns.length || !validTempo(bpm) || columns.some(notes => notes.some(n => !validPitch(n.midi)))) {
      this.stop();
      return;
    }
    this.startLoop(columns.map(notes => notes.map(n => n.midi)), "guitar", bpm, 0, pickingClock(columns, perBeat));
  };

  play = (voices: number[][], instrument: Instrument, bpm: number, startIndex = 0, beats?: number[], options?: BandOptions) => {
    const chords = voices.map(pitches);
    if (!chords.length || chords.some(notes => !notes.length) || !validTempo(bpm)) { this.stop(); return; }
    const index = Number.isInteger(startIndex) && startIndex >= 0 && startIndex < chords.length ? startIndex : 0;
    const band = options && instrument === "guitar" ? new Band(passage(chords, beats, index, options), options) : undefined;
    const clock = band ? loopClock(band.chords.length, 0, band.chords.map(chord => chord.beats)) : loopClock(chords.length, index, beats);
    this.startLoop(chords, instrument, bpm, index, clock, band, band && options?.countIn ? 4 : 0);
  };

  private startLoop(chords: number[][], instrument: Instrument, bpm: number, index: number, clock: Loop["clock"], band?: Band, countIn = 0) {
    this.pendingPreview = null;
    this.loop = null;
    this.clearPhrase();
    if (!this.metronome) this.clock = null;
    this.setTempo(bpm);
    const first = this.nextBeat();
    if (!this.metronome) this.lastClick = first - 1;
    this.loop = {
      chords, instrument, startIndex: index, firstBeat: first + countIn, band, countIn,
      clock, scheduled: -1, wave: null,
    };
    void this.activate();
  }

  /** Mixer changes take effect now. Change the groove on the next downbeat. */
  configureBand = (mix: BandMix, style: BandStyle) => {
    const loop = this.loop;
    if (!loop?.band) return;
    const now = this.context?.currentTime ?? 0;
    const pulse = (this.clock?.beatsAt(now) ?? -1) - loop.firstBeat;
    const band = loop.band;
    if (mix !== band.mix) {
      band.mix = mix;
      const guide = guidePlays(mix.guide, Math.floor(Math.max(0, pulse) / band.pulses));
      this.discard(v => (v.kind === "bass" && !mix.bass) || (v.kind === "drums" && !mix.drums) ||
        (v.kind === "guitar" && !guide), now);
    }
    band.setStyle(style, pulse);
    // Keep started strums intact, replace the pending window once.
    this.discard(v => v.attack > now && (v.kind === "bass" || v.kind === "drums" || v.kind === "guitar"));
    band.invalidate(pulse);
    this.tick();
  };

  /** Project a picked note's onset into the audio clock, even if delivery was late. */
  checkNote = (midi: number, ageSeconds: number) => {
    const loop = this.loop;
    if (!this.clock || !this.context || !loop?.band || this.state.starting || this.context.state !== "running" ||
        !Number.isFinite(ageSeconds) || ageSeconds < 0 || ageSeconds > 0.5) return null;
    const at = this.context.currentTime - ageSeconds;
    const pulse = this.clock.beatsAt(at) - loop.firstBeat;
    if (pulse < 0 || guidePlays(loop.band.mix.guide, Math.floor(pulse / loop.band.pulses))) return null;
    const nearest = Math.round(pulse);
    const offsetMs = Math.round(1000 * (at - this.clock.timeAtBeat(loop.firstBeat + nearest)));
    // An anticipated change inside the timing window belongs to the target
    // chord. Keep the physical onset as the authority for whose turn it is.
    const slot = loop.clock.slotAt(Math.abs(offsetMs) <= ON_BEAT_MS ? nearest : pulse);
    const chord = loop.band.chords[slot % loop.band.chords.length];
    return { match: chord.notes.includes(midi), offsetMs, index: (loop.startIndex + slot % loop.band.chords.length) % loop.chords.length };
  };

  preview = (midis: number[], instrument: Instrument) => {
    const notes = pitches(midis);
    if (!notes.length) { this.stopLoop(); return; }
    this.loop = null;
    this.pendingPreview = { notes, instrument };
    this.clearPhrase();
    this.releaseIfIdle();
    void this.activate();
  };

  private nextBeat() {
    if (!this.clock || !this.context) return 0;
    return Math.max(0, Math.ceil(this.clock.beatsAt(this.context.currentTime) - EPSILON));
  }

  toggleMetronome = (bpm: number) => {
    if (this.metronome) {
      this.metronome = false;
      this.discard(voice => voice.kind === "click");
      if (!this.loop && !this.voices.size && !this.pendingPreview) { this.stop(); return; }
      this.releaseIfIdle();
      this.publish(this.state.starting, this.state.activeIndex);
      return;
    }
    if (!validTempo(bpm)) return;
    this.setTempo(bpm);
    this.metronome = true;
    const next = this.nextBeat() - 1;
    this.lastClick = this.loop?.countIn && next < this.loop.firstBeat - 1 ? Math.max(this.lastClick, next) : next;
    void this.activate();
  };

  setTempo = (bpm: number) => {
    if (!validTempo(bpm) || bpm === this.bpm) return;
    if (this.clock && this.context) {
      const now = this.context.currentTime;
      const beat = this.clock.beatsAt(now);
      // Reschedule future attacks at the new tempo. Preserve the current fractional beat
      // and all strings of a strum whose first note has already sounded.
      this.discard(voice => voice.kind !== "preview" && voice.attack > now);
      this.lastClick = Math.min(this.lastClick, Math.floor(beat + EPSILON));
      if (this.loop) {
        const position = beat - this.loop.firstBeat;
        this.loop.band?.invalidate(position);
        this.loop.scheduled = Math.min(this.loop.scheduled, position < -EPSILON ? -1 : this.loop.clock.slotAt(position));
      }
      // The first downbeat is scheduled just ahead of the audio hardware.
      // A tempo edit during that lead-in must leave its time unchanged.
      if (beat < 0) this.clock.start(this.clock.timeAtBeat(0), bpm, 0);
      else this.clock.setTempo(now, bpm);
      for (const [node, voice] of this.voices) {
        if (voice.endBeat === undefined) continue;
        const end = this.clock.timeAtBeat(voice.endBeat);
        if (end <= now) continue;
        this.release(node, voice.gain, now, end);
      }
    }
    this.bpm = bpm;
    this.tick();
  };

  private async activate() {
    const run = ++this.generation;
    this.clearResumeTimer();
    const fail = (message = AUDIO_ERROR) => {
      if (run === this.generation) this.reset(message);
    };
    try {
      if (!this.context) {
        this.releaseSession = requestPlaybackSession();
        this.context = this.createContext();
      }
      const ctx = this.context;
      if (ctx.state !== "running") {
        this.publish(true);
        this.resumeTimer = setTimeout(fail, 4000);
        await ctx.resume();
        if (run !== this.generation) return;
        this.clearResumeTimer();
      }
      if (ctx.state !== "running") { fail(); return; }
      ctx.onstatechange = () => {
        if (ctx.state !== "running") fail("Playback was interrupted. Tap a playback control to resume.");
      };
      if (this.pendingPreview) {
        const { notes, instrument } = this.pendingPreview;
        this.pendingPreview = null;
        if (instrument === "guitar" && typeof ctx.createBufferSource === "function") {
          this.guitarChord(ctx, notes, ctx.currentTime + 0.015, 2.45);
        } else this.strum(ctx, this.wave(ctx, instrument), instrument, notes, ctx.currentTime + 0.015, 1.8, "preview");
      }
      if (this.metronome || this.loop) {
        if (!this.clock) {
          this.clock = new BeatClock();
          this.clock.start(ctx.currentTime + (this.loop?.band ? 0.065 : 0.015), this.bpm, 0);
        }
        if (this.timer === null) this.timer = setInterval(this.tick, 40);
        this.tick();
      } else {
        this.publish();
      }
    } catch { fail(); }
  }

  private tick = () => {
    const ctx = this.context;
    const clock = this.clock;
    if (!ctx || !clock) return;
    try {
      const now = ctx.currentTime;
      const beat = clock.beatsAt(now);
      const ahead = clock.beatsAt(now + LOOKAHEAD);
      const loop = this.loop;
      if (this.metronome || (loop?.countIn && beat < loop.firstBeat)) {
        // Skip elapsed clicks after a scheduler stall instead of sounding a catch-up burst.
        const first = Math.max(0, this.lastClick + 1, Math.ceil(clock.beatsAt(now - 0.01)));
        const last = Math.min(Math.floor(ahead + EPSILON), this.metronome ? Infinity : loop!.firstBeat - 1);
        for (let i = first; i <= last; i++) {
          this.click(ctx, Math.max(now, clock.timeAtBeat(i)), !!loop?.countIn && i < loop.firstBeat);
        }
        this.lastClick = Math.max(this.lastClick, last);
      }
      if (!loop) { this.publish(); return; }
      if (loop.band) {
        const band = loop.band;
        band.schedule(clock.beatsAt(now - 0.01) - loop.firstBeat, ahead - loop.firstBeat, (event, pulse, style) => {
          const attack = loop.firstBeat + pulse;
          const endBeat = attack + event.duration / TICKS_PER_PULSE;
          const when = Math.max(now, clock.timeAtBeat(attack));
          this.sound(ctx, event, style, when, clock.timeAtBeat(endBeat) - when, endBeat);
        });
        this.publish();
        return;
      }
      const current = loop.clock.slotAt(beat - loop.firstBeat);
      if (ahead >= loop.firstBeat - EPSILON) {
        const upcoming = loop.clock.slotAt(ahead - loop.firstBeat);
        for (let slot = Math.max(current, loop.scheduled + 1); slot <= upcoming; slot++) {
          const start = clock.timeAtBeat(loop.firstBeat + loop.clock.startOf(slot));
          const when = Math.max(now, start);
          const notes = loop.chords[(loop.startIndex + slot) % loop.chords.length];
          const play = (pitches: number[], voice: number) => {
            const endBeat = loop.firstBeat + loop.clock.endOf(slot, voice);
            const end = clock.timeAtBeat(endBeat);
            const remaining = end - when;
            if (remaining <= Math.min(0.1, (end - start) / 2)) return;
            if (loop.instrument === "guitar" && typeof ctx.createBufferSource === "function") {
              this.guitarChord(ctx, pitches, when, remaining, endBeat);
            } else {
              loop.wave ??= this.wave(ctx, loop.instrument);
              this.strum(ctx, loop.wave, loop.instrument, pitches, when, remaining, "loop");
            }
          };
          if (loop.clock.picked) notes.forEach((note, i) => play([note], i));
          else play(notes, 0);
        }
        loop.scheduled = upcoming;
      }
      this.publish(false, (loop.startIndex + current) % loop.chords.length);
    } catch { this.reset(AUDIO_ERROR); }
  };

  private wave(ctx: AudioContext, instrument: Instrument) {
    // Upper bass harmonics carry low roots on small speakers while keeping the same pitch.
    const harmonics = instrument === "guitar" ? [0, 1, 0.48, 0.24, 0.12, 0.07]
      : [0, 1, 0.44, 0.30, 0.22, 0.19, 0.16, 0.10, 0.07];
    return ctx.createPeriodicWave(new Float32Array(harmonics.length), Float32Array.from(harmonics));
  }

  private connect(ctx: AudioContext, osc: AudioScheduledSourceNode, attack: number, kind: Voice["kind"], endBeat?: number) {
    const gain = ctx.createGain();
    this.voices.set(osc, { gain, attack, kind, endBeat });
    osc.connect(gain).connect(ctx.destination);
    osc.onended = () => {
      if (!this.voices.delete(osc)) return;
      osc.disconnect();
      gain.disconnect();
      this.releaseIfIdle();
    };
    return gain;
  }

  private release(node: AudioScheduledSourceNode, gain: GainNode, start: number, end: number, level = gain.gain.value) {
    const fade = Math.min(0.028, (end - start) / 3);
    gain.gain.cancelScheduledValues(start);
    gain.gain.setValueAtTime(level, end - fade);
    gain.gain.linearRampToValueAtTime(0, end);
    node.stop(end);
  }

  private guitarChord(ctx: AudioContext, notes: number[], when: number, duration: number, endBeat?: number) {
    this.sound(ctx, { part: "guitar", notes, tick: 0, duration: 0, velocity: 0.84,
      articulation: "open", direction: "down" }, "blues", when, duration, endBeat);
  }

  private sound(ctx: AudioContext, event: BandEvent, style: BandStyle, when: number, duration: number, endBeat?: number) {
    if (duration <= 0) return;
    const hits = attacks(event, style, duration);
    const buffers = hits.map(hit => this.samples.get(ctx, hit.sample));
    const attack = Math.max(ctx.currentTime, when);
    hits.forEach((hit, index) => {
      const start = attack + hit.delay;
      const end = Math.min(start + buffers[index].duration, when + duration);
      if (end <= start) return;
      const node = ctx.createBufferSource();
      node.buffer = buffers[index];
      const gain = this.connect(ctx, node, attack, endBeat === undefined ? "preview" : event.part, endBeat);
      gain.gain.value = hit.level;
      node.start(start);
      this.release(node, gain, start, end, hit.level);
    });
  }

  private click(ctx: AudioContext, when: number, count = false) {
    const osc = ctx.createOscillator();
    const gain = this.connect(ctx, osc, when, count ? "count" : "click");
    osc.frequency.value = 1200;
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(0.24, when + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.04);
    osc.start(when);
    osc.stop(when + 0.045);
  }

  private strum(ctx: AudioContext, wave: PeriodicWave, instrument: Instrument, notes: number[],
    when: number, duration: number, kind: "loop" | "preview") {
    const length = Math.min(duration, instrument === "guitar" ? 2.2 : 1.65);
    const spacing = Math.min(instrument === "guitar" ? 0.025 : 0.014, length / (notes.length + 1));
    const level = 0.36 / notes.length;
    notes.forEach((midi, index) => {
      const start = when + index * spacing;
      const end = when + length;
      const osc = ctx.createOscillator();
      const gain = this.connect(ctx, osc, when, kind);
      osc.setPeriodicWave(wave);
      osc.frequency.value = midiToHz(midi);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(level, start + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      osc.start(start);
      osc.stop(end);
    });
  }
}
