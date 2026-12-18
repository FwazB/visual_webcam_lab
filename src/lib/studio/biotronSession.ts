import { BiotronSynth, parseBiotronMessage, type BiotronEvent, type BiotronVoice } from "./biotron";
import type { StudioEngine } from "./engine";
import { MidiInput, type MidiInputState } from "./midiInput";

export const MIDI_IDLE: MidiInputState = { status: "idle", selectedId: null, ports: [], error: null };

/** A port and the recorder graph must both be ready before Studio can record. */
export class BiotronSession {
  private readonly midi: MidiInput;
  private port = MIDI_IDLE;
  private engine: StudioEngine | null = null;
  private synth: BiotronSynth | null = null;
  private generation = 0;
  private disposed = false;
  private channel = 0;
  private voice: BiotronVoice = "bloom";
  private level = 0.7;

  constructor(
    private ensureEngine: () => Promise<StudioEngine>,
    private onChange: (state: MidiInputState) => void,
    private onActivity: (event: BiotronEvent | null) => void,
  ) {
    this.midi = new MidiInput(
      state => { this.port = state; this.sync(); },
      data => {
        const event = parseBiotronMessage(data);
        if (!this.synth || !event || (this.channel && this.channel !== event.channel)) return;
        this.synth.handle(event);
        this.onActivity(event);
      },
      () => this.releaseSynth(),
    );
  }

  connect() {
    if (this.disposed) return;
    // Both permissions need to start in the original button gesture. Either
    // the worklet or the MIDI port can finish first.
    const generation = ++this.generation;
    const creating = this.ensureEngine();
    void this.midi.connect();
    void creating.then(engine => {
      if (generation !== this.generation) return;
      this.engine = engine;
      engine.ctx.addEventListener("statechange", this.checkAudio);
      this.sync();
    }).catch(() => {
      if (generation === this.generation) this.audioError();
    });
  }

  select(id: string) { void this.midi.select(id); }

  private checkAudio = () => {
    if (this.engine?.ctx.state === "closed") this.audioError();
    else if (this.engine?.ctx.state !== "running") this.panic();
  };

  private audioError() {
    this.disconnect();
    this.onChange({ ...MIDI_IDLE, status: "error", error: "Studio audio stopped. Connect Biotron again." });
  }

  private sync() {
    if (this.port.status === "ready" && !this.synth) {
      if (!this.engine) {
        this.onChange({ ...this.port, status: "opening" });
        return;
      }
      try {
        this.synth = new BiotronSynth(this.engine.ctx, this.engine.attachInstrument());
        this.synth.setVoice(this.voice);
        this.synth.setLevel(this.level);
      } catch {
        this.audioError();
        return;
      }
    }
    this.onChange(this.port);
  }

  setChannel(channel: number) {
    this.panic();
    this.channel = channel;
  }

  setVoice(voice: BiotronVoice) {
    this.voice = voice;
    this.synth?.setVoice(voice);
  }

  setLevel(level: number) {
    this.level = level;
    this.synth?.setLevel(level);
  }

  panic() {
    this.synth?.panic();
    this.onActivity(null);
  }

  private releaseSynth() {
    this.synth?.dispose();
    this.synth = null;
    if (this.engine?.hasInstrument) this.engine.detachInput();
    this.onActivity(null);
  }

  disconnect() {
    this.generation++;
    this.midi.disconnect();
    this.engine?.ctx.removeEventListener("statechange", this.checkAudio);
    this.engine = null;
  }

  dispose() {
    this.disposed = true;
    this.generation++;
    this.engine?.ctx.removeEventListener("statechange", this.checkAudio);
    this.midi.dispose();
    this.engine = null;
  }
}
