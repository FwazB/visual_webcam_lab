export interface MidiInputState {
  ports: { id: string; name: string }[];
  selectedId: string | null;
  status: "idle" | "requesting" | "select" | "opening" | "ready" | "error";
  error: string | null;
}

// One user-authorized input at a time. Do not listen to other MIDI devices
// (including a second Biotron port) or request system-exclusive messages.
export class MidiInput {
  private access: MIDIAccess | null = null;
  private port: MIDIInput | null = null;
  private preferredId: string | null = null;
  private generation = 0;
  private disposed = false;
  private state: MidiInputState = { ports: [], selectedId: null, status: "idle", error: null };

  constructor(
    private onChange: (state: MidiInputState) => void,
    private onMessage: (data: Uint8Array) => void,
    private onSilence: () => void,
  ) {}

  async connect(): Promise<void> {
    if (this.disposed || this.state.status === "requesting") return;
    this.reset();
    if (globalThis.isSecureContext === false) {
      this.publish("error", "Open Studio over HTTPS or on localhost to use Web MIDI.");
      return;
    }
    if (typeof navigator === "undefined" || typeof navigator.requestMIDIAccess !== "function") {
      this.publish("error", "Web MIDI is unavailable here. Try a desktop browser with Web MIDI support.");
      return;
    }
    const generation = this.generation;
    this.publish("requesting");
    let access: MIDIAccess;
    try {
      access = await navigator.requestMIDIAccess({ sysex: false });
    } catch (error) {
      if (generation !== this.generation) return;
      const denied = error instanceof Error && ["NotAllowedError", "SecurityError"].includes(error.name);
      this.publish("error", denied
        ? "MIDI access blocked. Allow MIDI in site settings, then try again."
        : "Could not start Web MIDI. Close other MIDI apps and try again.");
      return;
    }
    if (generation !== this.generation) return;
    this.access = access;
    access.addEventListener("statechange", this.refresh);
    await this.refresh();
  }

  private refresh = async () => {
    if (!this.access) return;
    const inputs = Array.from(this.access.inputs.values()).filter(input => input.state === "connected");
    // Opening and closing ports also fire statechange. Ignore these echoes
    // and changes to outputs unless the actual input list has changed.
    const ports = inputs.map((input, i) => ({ id: input.id, name: input.name?.trim() || `MIDI input ${i + 1}` }));
    const previous = this.state.ports;
    const lost = this.port && !inputs.includes(this.port);
    const closed = this.state.status === "ready" && this.port?.connection === "closed";
    if (!lost && !closed && this.state.status !== "requesting" && ports.length === previous.length
      && ports.every((port, i) => port.id === previous[i].id && port.name === previous[i].name)) return;
    this.state = { ...this.state, ports };
    if (lost) this.release();
    else if (closed) {
      this.release();
      this.publish("error", "MIDI input closed. Select the port again to reconnect.");
      return;
    }
    if (this.port) {
      this.publish(this.state.status);
      return;
    }
    // Restore only the selected port on hotplug, even if a second device
    // is already present. A busy port needs an explicit retry.
    const preferred = this.preferredId === null
      ? ports.find(port => /\bbiotron\b/i.test(port.name))
      : ports.find(port => port.id === this.preferredId);
    if (!preferred) this.publish("select");
    else if (this.state.status === "error") this.publish("error", this.state.error);
    else await this.select(preferred.id);
  };

  async select(id: string): Promise<void> {
    const port = this.access?.inputs.get(id);
    if (!port || port.state !== "connected" || port === this.port) return;
    this.release();
    this.preferredId = id;
    this.port = port;
    const generation = this.generation;
    this.publish("opening");
    try {
      await port.open();
    } catch {
      if (generation !== this.generation) return;
      this.port = null;
      this.publish("error", "Could not open this MIDI input. Close other MIDI apps or select another port.");
      return;
    }
    if (generation !== this.generation) {
      // A later selection may already own the same port.
      if (this.port !== port) void port.close().catch(() => {});
      return;
    }
    if (port.state !== "connected" || this.access?.inputs.get(id) !== port) {
      await this.refresh();
      return;
    }
    port.addEventListener("midimessage", this.receive);
    this.publish("ready");
  }

  private receive = (event: MIDIMessageEvent) => {
    if (event.data && event.currentTarget === this.port) this.onMessage(event.data);
  };

  private publish(status: MidiInputState["status"], error: string | null = null) {
    this.state = { ports: this.access ? this.state.ports : [], selectedId: this.port?.id ?? null, status, error };
    this.onChange(this.state);
  }

  private release() {
    this.generation++;
    const port = this.port;
    if (!port) return;
    this.port = null;
    port.removeEventListener("midimessage", this.receive);
    void port.close().catch(() => {});
    this.onSilence();
  }

  private reset() {
    this.access?.removeEventListener("statechange", this.refresh);
    this.access = null;
    this.preferredId = null;
    this.release();
  }

  disconnect() {
    if (this.disposed) return;
    this.reset();
    this.publish("idle");
  }

  dispose() {
    this.disposed = true;
    this.reset();
  }
}
