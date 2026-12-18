import type { Metadata, Viewport } from "next";
import { Anton } from "next/font/google";
import Link from "next/link";
import VoiceCheck from "./VoiceCheck";
import Wiring from "./Wiring";
import styles from "./guide.module.css";

const display = Anton({ weight: "400", subsets: ["latin"] });
const studio = "/studio?input=biotron";
const chapters = [
  ["setup", "Wire the plant"],
  ["sound", "Get sound"],
  ["play", "Play both sensors"],
  ["controls", "Tune the response"],
  ["record", "Record a duet"],
  ["help", "Troubleshoot"],
];

export const metadata: Metadata = {
  title: "Biotron guide | body.synth",
  description: "Connect your Playtronica Biotron, play a plant and light through the Body Synth instruments, and record a layered WAV in Studio.",
};

export const viewport: Viewport = { maximumScale: 5, userScalable: true, themeColor: "#e6f5da" };

export default function BiotronGuide() {
  return (
    <div className={styles.page}>
      <div className={styles.inner}>
        <header className={styles.header}>
          <Link className={styles.brand} href="/">body.synth</Link>
          <nav aria-label="Main navigation">
            <Link href="/pocket-operators">Pocket Operators</Link>
            <Link href={studio}>Studio</Link>
          </nav>
        </header>
        <main>
          <section className={styles.hero} aria-labelledby="guide-title">
            <div>
              <h1 id="guide-title" className={display.className}>Biotron</h1>
              <p>Touch a leaf. Cast a shadow. Record a duet with your houseplant.</p>
              <Link className={styles.cta} href={studio}>Open Biotron in Studio</Link>
              <a className={styles.start} href="#setup">Start with the wiring ↓</a>
            </div>
            <Wiring />
          </section>

          <div className={styles.guide}>
            <nav className={styles.index} aria-label="Biotron guide sections">
              {chapters.map(([id, name]) => <a key={id} href={`#${id}`}>{name}</a>)}
            </nav>
            <article className={styles.chapters}>
              <section id="setup">
                <h2>Wire the plant</h2>
                <p>Gather a Playtronica Biotron, two contact leads with clips or patches, a plant with two accessible leaves, and a USB-C data cable. The bare board comes without leads or a cable.</p>
                <ol>
                  <li><strong>Start unplugged.</strong> Orient the board with USB on the left. Attach one lead to each of the two contact pins. Leave the boot pads, chips and underside alone.</li>
                  <li><strong>Choose two leaves.</strong> Attach the free ends to separate leaves or branches on the same plant. Keep the contacts apart. Try patches if a clip slips on a waxy leaf.</li>
                  <li><strong>Connect USB to your computer.</strong> Let the board calibrate without touching the plant or moving the leads. Keep the light steady during startup.</li>
                </ol>
                <p className={styles.tip}>Both contacts complete the sensing path. A single clip won’t give you a plant signal.</p>
              </section>

              <section id="sound">
                <h2>Get sound in Studio</h2>
                <p>Biotron sends playing instructions over USB MIDI. Body Synth turns them into sound on your computer. Use a desktop browser with Web MIDI, such as Chrome or Edge, over HTTPS or localhost.</p>
                <ol>
                  <li>Close other music apps and device settings that might have the port open. <Link href={studio}>Open Studio with Biotron MIDI selected</Link>. From a regular Studio session, choose <strong>Biotron MIDI</strong> beside Audio input.</li>
                  <li>Start at a low listening volume. Press <strong>Test sound</strong>. You should hear a single E through your computer’s audio output. This checks the synth independently of USB.</li>
                  <li>Press <strong>Connect Biotron</strong> and allow MIDI access. Studio picks the first input named Biotron. Check <strong>Port</strong> if you have several. Leave <strong>All channels</strong> selected.</li>
                  <li>Touch a leaf gently. Watch <strong>Last note</strong> for the pitch and channel, then check the audio meter. Try shading the light sensor with your hand.</li>
                </ol>
                <VoiceCheck />
              </section>

              <section id="play">
                <h2>Play both sensors</h2>
                <h3>Plant · listen for a change in tone</h3>
                <p>Choose Bloom. Listen hands-off for a few seconds, then touch a third leaf and let go. Repeat slowly. Watch the <strong>CC90</strong> meter as you play. Values from 0 to 127 open up the synth filter on that channel. Higher values give notes a brighter edge.</p>
                <p>CC90 can move between notes. You need a note to hear the effect. Contact area, moisture and electrical noise all influence the reading, so use it as a musical control.</p>
                <h3>Light · play the space above the board</h3>
                <p>Keep the leaves still. Pass your palm slowly over the sensor beside the center chip, then lift it away. Listen for a second line. In light pitch-bend mode, try this over a held plant note and watch <strong>Bend</strong>. Studio bends up to two semitones in either direction on the receiving channel.</p>
                <h3>Separate the parts</h3>
                <p>Compare the channel shown beside the last note during each gesture. If the channels differ, select one in <strong>Channel</strong> to isolate it. Plant and light assignments can change with the device settings. If both share a channel, use separate passes and mute one sensor on the board if configured.</p>
                <p className={styles.tip}>Biotron 2 and MIDIIN2 can be USB port names on Windows. Each port can carry several channels. Picking the second port won’t isolate the light sensor.</p>
              </section>

              <section id="controls">
                <h2>Tune the response</h2>
                <dl>
                  <dt>Fingerprint button</dt>
                  <dd>Steps through presets stored on the board. Save any edits first. Try the same touch after each change to hear how the sequence moves.</dd>
                  <dt>Mute button</dt>
                  <dd>Silences or restores the parts assigned to it. Check the button mode if one part keeps playing.</dd>
                  <dt>Voice and Level in Studio</dt>
                  <dd>Voice changes the next note. Level sets the synth volume going into a take. Use the track slider later to balance the recording.</dd>
                  <dt>Settings on the device</dt>
                  <dd>For a different scale, home note, sensitivity, note length or light mode, disconnect in Studio first. Use Biotron Settings to send and save the change, close it, then reconnect here. Change one thing per listen. Studio only receives MIDI and leaves presets and clock alone.</dd>
                </dl>
              </section>

              <section id="record">
                <h2>Record a duet</h2>
                <p>Try eight bars at 96 bpm. Leave the click and count-in on. Studio records the sound of the synth as an audio clip, so choose the voice before each pass.</p>
                <ol>
                  <li><strong>Lay down the plant part.</strong> Choose Bloom and the plant channel if it has its own. Press <strong>● Rec</strong> or <kbd>R</kbd>. Wait four clicks. Leave the first two bars alone, touch a leaf for two bars, then repeat. Press <strong>Stop</strong> as bar nine starts.</li>
                  <li><strong>Add the light.</strong> Use ⏮ to return to the beginning. Choose <strong>+ track</strong> to arm a fresh lane. Pick Glass and the light channel for separate light notes. Shade the sensor on beats two and four. In bend mode, use All channels and bend a second plant performance instead.</li>
                  <li><strong>Listen back.</strong> Stop, disconnect the live input, rewind and press Play. Use <strong>M</strong> to mute or <strong>S</strong> to solo a track. Trim the clip edges and adjust each track’s volume. To add guitar, choose Audio input and record on a new track.</li>
                  <li><strong>Keep a copy.</strong> Choose <strong>Export WAV</strong> for the audible mix. Studio autosaves in this browser when storage is available. Reopen the project here to edit clips. Individual MIDI notes aren’t saved.</li>
                </ol>
                <p className={styles.tip}>Recording over an armed track replaces overlapping audio. Use + track for layers, or Undo to restore the previous take.</p>
                <Link className={styles.cta} href={studio}>Record in Studio</Link>
              </section>

              <section id="help">
                <h2>Troubleshoot</h2>
                <details>
                  <summary>The LEDs are on but there’s no port</summary>
                  <p>A charging cable can light the board. Try a known data cable directly into the computer. Check MIDI Studio in Audio MIDI Setup on macOS or Device Manager on Windows. Close other MIDI apps, reconnect once and recheck Port.</p>
                </details>
                <details>
                  <summary>MIDI is blocked or unavailable</summary>
                  <p>Check the site’s MIDI permission, allow access and reload. Try a desktop Web MIDI browser on a secure connection. Mobile Safari can read this guide but can’t connect to the board here. Microphone permission is unnecessary for Biotron.</p>
                </details>
                <details>
                  <summary>Test sound works but the plant is silent</summary>
                  <p>Return to All channels. Try the other Biotron input if present. Check mute and both leads. After saving any preset changes, tap the fingerprint button and look for a burst of notes. If only CC90 moves, check that note output is enabled on the device.</p>
                </details>
                <details>
                  <summary>Notes appear but nothing is audible</summary>
                  <p>Choose Enable audio if shown. Raise Level gradually, check the tab isn’t muted and confirm the computer’s output device. Test sound uses the same speakers. For recorded clips, check track volume, mute and solo.</p>
                </details>
                <details>
                  <summary>A note sticks or the signal jumps around</summary>
                  <p>Use All notes off to stop current sounds. Disconnect to stop new notes. Reseat the leads on separate leaves, move power supplies away and restart with the plant still. If the board stays missing, photograph the setup and contact support before attempting recovery.</p>
                </details>
                <details>
                  <summary>The USB cable came out during a take</summary>
                  <p>Press Stop to keep what you played. The gap records as silence. Reconnect, check the port and wait for a note before starting the next take.</p>
                </details>
              </section>
            </article>
          </div>
        </main>
        <footer className={styles.footer}>
          <span>Hardware references from Playtronica</span>
          <a href="https://help.playtronica.com/devices/biotron/">Board and setup</a>
          <a href="https://help.playtronica.com/software/biotron-midi-cc/">MIDI messages</a>
          <a href="#guide-title">Back to top ↑</a>
        </footer>
      </div>
    </div>
  );
}
