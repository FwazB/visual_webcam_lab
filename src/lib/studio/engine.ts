// Studio audio engine: plays clips on a shared timeline, clicks a metronome
// (with count-in), records the input sample-accurately through the recorder
// worklet, and renders an offline mixdown.

import { anySolo, effectiveGain, projectEnd, type Project } from "./project";

export type TransportMode = "stopped" | "playing" | "recording";

export interface RecordedTake {
  channels: Float32Array[];
  sampleRate: number;
  /** Timeline time of the first sample after latency compensation (may be < 0). */
  start: number;
}

export interface PlayOptions {
  bpm: number;
  beatsPerBar: number;
  metronome: boolean;
}

export interface InputLevel {
  peaks: number[];
  rms: number[];
}

const RECORDER_URL = "/worklets/recorder-processor.js";
/** Delay between a transport command and the first scheduled sound (s). */
const START_DELAY = 0.08;
/** How far ahead the metronome is scheduled (s). */
const LOOKAHEAD = 0.15;
const LEVEL_MAX_AGE_MS = 500;

export class StudioEngine {
  readonly ctx: AudioContext;
  mode: TransportMode = "stopped";
  private master: GainNode;
  private playbackPanner: StereoPannerNode | null = null;
  private clickOut: GainNode;
  private recorder: AudioWorkletNode;
  private trackGains = new Map<string, GainNode>();
  private sources = new Map<AudioBufferSourceNode, string>();
  private input: AudioNode | null = null;
  private stream: MediaStream | null = null;
  private inputGeneration = 0;
  private inputLevel: (InputLevel & { receivedAt: number; frame: number }) | null = null;
  private anchorCtx = 0;
  private anchorTimeline = 0;
  private stoppedAt = 0;
  private opts: PlayOptions = { bpm: 96, beatsPerBar: 4, metronome: true };
  private clickTimer: number | null = null;
  private nextBeat = 0;
  /** Clicks sound before this timeline time even with the metronome off. */
  private countInEnd = -Infinity;
  private take: { chunks: Float32Array[][]; start: number; from: number } | null = null;
  private onStopped: (() => void) | null = null;
  private closed = false;

  private constructor(ctx: AudioContext, recorder: AudioWorkletNode) {
    this.ctx = ctx;
    this.recorder = recorder;
    this.master = ctx.createGain();
    this.master.connect(ctx.destination);
    this.clickOut = ctx.createGain();
    this.clickOut.gain.value = 0.5;
    this.clickOut.connect(ctx.destination);
    recorder.port.onmessage = (e: MessageEvent<{ type: string; channels?: Float32Array[]; generation?: number; peaks?: number[]; rms?: number[]; frame?: number }>) => {
      if (this.closed) return;
      if (e.data.type === "data" && e.data.channels) this.take?.chunks.push(e.data.channels);
      else if (e.data.type === "stopped") this.onStopped?.();
      else if (e.data.type === "level" && e.data.generation === this.inputGeneration) {
        const { peaks, rms, frame } = e.data;
        if (peaks && rms && peaks.length > 0 && peaks.length <= 32 && peaks.length === rms.length
          && [...peaks, ...rms].every((value) => Number.isFinite(value) && value >= 0)
          && Number.isFinite(frame)) {
          this.inputLevel = { peaks: [...peaks], rms: [...rms], frame: frame!, receivedAt: performance.now() };
        } else this.inputLevel = null;
      }
    };
  }

  static async create(): Promise<StudioEngine> {
    const ctx = new AudioContext({ latencyHint: "interactive" });
    try {
      // Request activation in the caller's gesture before loading the worklet.
      // Autoplay may leave this promise pending; creation must still finish.
      void ctx.resume().catch(() => {});
      await ctx.audioWorklet.addModule(RECORDER_URL);
      const recorder = new AudioWorkletNode(ctx, "recorder-processor", {
        numberOfInputs: 1,
        numberOfOutputs: 0,
        channelCountMode: "max",
      });
      return new StudioEngine(ctx, recorder);
    } catch (err) {
      ctx.close().catch(() => {});
      throw err;
    }
  }

  get hasInput(): boolean {
    return !this.closed && this.input !== null && (!this.stream || this.stream.getAudioTracks()[0]?.readyState === "live");
  }

  get hasInstrument(): boolean {
    return this.hasInput && !this.stream;
  }

  get inputMuted(): boolean {
    const track = this.stream?.getAudioTracks()[0];
    return this.hasInput && !!track && (track.muted || !track.enabled);
  }

  getInputLevel(): InputLevel | null {
    const level = this.inputLevel;
    if (!this.hasInput || this.inputMuted || this.ctx.state !== "running" || !level
      || performance.now() - level.receivedAt > LEVEL_MAX_AGE_MS
      || this.ctx.currentTime - level.frame / this.ctx.sampleRate > LEVEL_MAX_AGE_MS / 1000) return null;
    return { peaks: [...level.peaks], rms: [...level.rms] };
  }

  /** Invoke directly from a user gesture, before any unrelated awaits. */
  async resume(): Promise<void> {
    if (this.closed || this.ctx.state === "closed") throw new Error("Studio is no longer open.");
    await this.ctx.resume();
    if (this.closed || this.ctx.state !== "running") throw new Error("Studio audio is paused. Resume audio to continue.");
  }

  /** Timeline position now (s); negative during a count-in from 0. */
  position(): number {
    return this.mode === "stopped" ? this.stoppedAt : this.anchorTimeline + (this.ctx.currentTime - this.anchorCtx);
  }

  seek(t: number): void {
    if (this.mode === "stopped") this.stoppedAt = Math.max(0, t);
  }

  attachInput(stream: MediaStream): void {
    if (this.closed || this.ctx.state === "closed") {
      stream.getTracks().forEach((track) => track.stop());
      throw new Error("Studio is no longer open.");
    }
    this.detachInput();
    let input: MediaStreamAudioSourceNode | null = null;
    try {
      if (stream.getAudioTracks()[0]?.readyState !== "live") throw new Error("The audio input disconnected. Connect it again.");
      input = this.ctx.createMediaStreamSource(stream);
      input.connect(this.recorder);
      this.stream = stream;
      this.input = input;
    } catch (error) {
      try { input?.disconnect(); } catch { /* The failed graph may already be disconnected. */ }
      stream.getTracks().forEach((track) => track.stop());
      throw error;
    }
  }

  /** Only synthesized audio gets live monitoring. Click and playback stay out of the take. */
  attachInstrument(): GainNode {
    if (this.closed || this.ctx.state === "closed") throw new Error("Studio is no longer open.");
    this.detachInput();
    const bus = this.ctx.createGain();
    bus.connect(this.recorder);
    bus.connect(this.ctx.destination);
    this.input = bus;
    return bus;
  }

  detachInput(): void {
    const input = this.input;
    const stream = this.stream;
    this.input = null;
    this.stream = null;
    this.inputLevel = null;
    this.inputGeneration++;
    if (!this.closed) this.recorder.port.postMessage({ type: "reset-meter", generation: this.inputGeneration });
    try { input?.disconnect(); } catch { /* Release capture even if the graph is already closed. */ }
    stream?.getTracks().forEach((track) => track.stop());
  }

  /** Pan the live mix of clips. The click, recording input and offline export have separate paths. */
  setPlaybackPan(amount: number): void {
    if (this.closed || this.ctx.state === "closed") return;
    const pan = Number.isFinite(amount) ? Math.max(-1, Math.min(1, amount)) : 0;
    if (pan === 0) {
      if (this.playbackPanner) {
        this.master.disconnect(this.playbackPanner);
        this.playbackPanner.disconnect();
        this.playbackPanner = null;
        this.master.connect(this.ctx.destination);
      }
      return;
    }
    if (!this.playbackPanner) {
      this.playbackPanner = this.ctx.createStereoPanner();
      this.playbackPanner.connect(this.ctx.destination);
      this.master.disconnect(this.ctx.destination);
      this.master.connect(this.playbackPanner);
    }
    this.playbackPanner.pan.setTargetAtTime(pan, this.ctx.currentTime, 0.03);
  }

  /** Output latency plus the input latency the browser reports (s). */
  estimatedLatency(): number {
    const settings = this.stream?.getAudioTracks()[0]?.getSettings() as (MediaTrackSettings & { latency?: number }) | undefined;
    return (this.ctx.baseLatency || 0) + (this.ctx.outputLatency || 0) + (settings?.latency ?? 0);
  }

  /** Apply live gains and release audio belonging to tracks that were removed. */
  syncTracks(project: Project): void {
    if (this.closed) return;
    const ids = new Set(project.tracks.map(track => track.id));
    for (const [source, trackId] of this.sources) if (!ids.has(trackId)) this.stopSource(source);
    for (const [trackId, gain] of this.trackGains) {
      if (ids.has(trackId)) continue;
      gain.disconnect();
      this.trackGains.delete(trackId);
    }
    const solo = anySolo(project);
    for (const track of project.tracks) this.setTrackGain(track.id, effectiveGain(track, solo));
  }

  private setTrackGain(trackId: string, gain: number): void {
    const node = this.trackGains.get(trackId);
    if (node) {
      node.gain.setTargetAtTime(gain, this.ctx.currentTime, 0.01);
      return;
    }
    const created = this.ctx.createGain();
    created.gain.value = gain;
    created.connect(this.master);
    this.trackGains.set(trackId, created);
  }

  /** Start playback at timeline `from`, after `preroll` seconds of count-in. */
  play(from: number, project: Project, buffers: Map<string, AudioBuffer>, opts: PlayOptions, preroll = 0): number {
    if (this.closed || this.ctx.state === "closed") throw new Error("Studio is no longer open.");
    if (this.ctx.state !== "running") throw new Error("Studio audio is paused. Resume audio to continue.");
    this.halt();
    this.opts = opts;
    this.countInEnd = -Infinity;
    const startCtx = this.ctx.currentTime + START_DELAY;
    this.anchorCtx = startCtx;
    this.anchorTimeline = from - preroll;
    this.syncTracks(project);
    for (const clip of project.clips) {
      const buffer = buffers.get(clip.bufferId);
      const out = this.trackGains.get(clip.trackId);
      if (!buffer || !out || clip.start + clip.duration <= from) continue;
      const late = Math.max(0, from - clip.start);
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(out);
      this.sources.set(source, clip.trackId);
      source.onended = () => {
        if (!this.sources.delete(source)) return;
        source.onended = null;
        source.disconnect();
      };
      source.start(startCtx + preroll + Math.max(0, clip.start - from), clip.offset + late, clip.duration - late);
    }
    this.nextBeat = Math.ceil(this.anchorTimeline / (60 / opts.bpm) - 1e-9);
    this.scheduleClicks();
    this.clickTimer = window.setInterval(() => this.scheduleClicks(), 25);
    this.mode = "playing";
    return startCtx;
  }

  /**
   * Record from timeline `from`. With count-in, one bar of clicks plays first.
   * `latency` (s) shifts the take earlier so it lines up with what was heard.
   */
  record(from: number, project: Project, buffers: Map<string, AudioBuffer>, opts: PlayOptions, latency: number, countIn: boolean): void {
    if (!this.hasInput) throw new Error("Connect an input before recording.");
    const preroll = countIn ? (opts.beatsPerBar * 60) / opts.bpm : 0;
    const startCtx = this.play(from, project, buffers, opts, preroll);
    this.countInEnd = from;
    this.take = { chunks: [], start: from - latency, from };
    this.recorder.port.postMessage({ type: "start", frame: Math.round((startCtx + preroll) * this.ctx.sampleRate) });
    this.mode = "recording";
  }

  /** Stop the transport; resolves with the take when recording. */
  async stop(): Promise<RecordedTake | null> {
    const wasRecording = this.mode === "recording";
    const at = this.position();
    const take = this.take;
    this.halt();
    this.stoppedAt = Math.max(0, take ? Math.max(take.from, at) : at);
    if (!wasRecording || !take) return null;
    await new Promise<void>((resolve) => {
      // A suspended or closed context never answers; do not hang the UI.
      const timeout = window.setTimeout(resolve, 1000);
      this.onStopped = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      this.recorder.port.postMessage({ type: "stop" });
    });
    this.onStopped = null;
    this.take = null;
    if (take.chunks.length === 0) return null;
    const channelCount = Math.max(...take.chunks.map((c) => c.length));
    const frames = take.chunks.reduce((n, c) => n + c[0].length, 0);
    const channels = Array.from({ length: channelCount }, (_, ch) => {
      const out = new Float32Array(frames);
      let pos = 0;
      for (const chunk of take.chunks) {
        out.set(chunk[ch] ?? chunk[0], pos);
        pos += chunk[0].length;
      }
      return out;
    });
    return { channels, sampleRate: this.ctx.sampleRate, start: take.start };
  }

  async decode(data: ArrayBuffer): Promise<AudioBuffer> {
    return this.ctx.decodeAudioData(data);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    try {
      this.halt();
      for (const gain of this.trackGains.values()) gain.disconnect();
      this.trackGains.clear();
      this.playbackPanner?.disconnect();
      this.playbackPanner = null;
    } finally {
      this.detachInput();
      this.onStopped?.();
      this.onStopped = null;
      this.take = null;
      this.recorder.port.onmessage = null;
      this.recorder.port.close();
      try { this.recorder.disconnect(); }
      finally { this.ctx.close().catch(() => {}); }
    }
  }

  private stopSource(source: AudioBufferSourceNode): void {
    if (!this.sources.delete(source)) return;
    source.onended = null;
    try { source.stop(); } catch { /* Already stopped. */ }
    source.disconnect();
  }

  private halt(): void {
    for (const source of this.sources.keys()) this.stopSource(source);
    if (this.clickTimer !== null) window.clearInterval(this.clickTimer);
    this.clickTimer = null;
    this.mode = "stopped";
  }

  private scheduleClicks(): void {
    const spb = 60 / this.opts.bpm;
    const now = this.ctx.currentTime;
    const bpb = this.opts.beatsPerBar;
    for (;;) {
      const t = this.nextBeat * spb;
      const at = this.anchorCtx + (t - this.anchorTimeline);
      if (at > now + LOOKAHEAD) break;
      if (at >= now - 0.01 && (this.opts.metronome || t < this.countInEnd - 1e-6)) {
        this.click(at, ((this.nextBeat % bpb) + bpb) % bpb === 0);
      }
      this.nextBeat++;
    }
  }

  private click(at: number, accent: boolean): void {
    const osc = this.ctx.createOscillator();
    osc.frequency.value = accent ? 1600 : 1000;
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(accent ? 0.9 : 0.5, at + 0.002);
    env.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
    osc.connect(env).connect(this.clickOut);
    osc.start(at);
    osc.stop(at + 0.06);
  }
}

/** Render every audible clip to a stereo buffer (null for an empty project). */
export async function renderMix(project: Project, buffers: Map<string, AudioBuffer>, sampleRate: number): Promise<AudioBuffer | null> {
  const end = projectEnd(project);
  if (end <= 0) return null;
  const offline = new OfflineAudioContext(2, Math.ceil(end * sampleRate), sampleRate);
  const solo = anySolo(project);
  const outs = new Map<string, GainNode>();
  for (const track of project.tracks) {
    const gain = offline.createGain();
    gain.gain.value = effectiveGain(track, solo);
    gain.connect(offline.destination);
    outs.set(track.id, gain);
  }
  for (const clip of project.clips) {
    const buffer = buffers.get(clip.bufferId);
    const out = outs.get(clip.trackId);
    if (!buffer || !out) continue;
    const source = offline.createBufferSource();
    source.buffer = buffer;
    source.connect(out);
    source.start(clip.start, clip.offset, clip.duration);
  }
  return offline.startRendering();
}
