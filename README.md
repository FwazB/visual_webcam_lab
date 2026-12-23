# body.synth

A browser guitar and bass trainer that listens to your instrument, a small
multitrack recording studio, and TouchDesigner for visuals. Next.js app,
AudioWorklet pitch detection and recording, Tone.js click and backing, and
MediaPipe hand tracking with a real-fretboard detection and tracking preview.

Live: the body-synth project on Vercel deploys `main`.

## Current security checks — 2026-11-04

Production and development audits require zero known dependency findings. CSP
is enforced, with JavaScript evaluation restricted to the isolated OpenCV worker.
Media, storage and local bridge boundaries are covered by focused regressions;
[the current audit](docs/security-audit.md) records fixes, evidence and limits.
The [lint compatibility patch](security/lint-minimatch/README.md) remains version-
and hash-checked, with useful lint rules enabled.

Vercel deploys `main`; other branches have deployment disabled. Recorded-video
and automated checks do not establish real-guitar timing or hidden-fret accuracy.
The separate [playing-vision experiment](spikes/playing-vision/README.md) remains
a local research tool rather than a production accuracy claim.

## Routes

- `/guitar` opens a flat fretboard in Shapes. Song practice also shows the
  board. **Play along** offers a timed note highway and remains the opening
  view for `/bass`.
- `/progressions` opens the guitar and bass song library, ordered from easy to
  advanced. Pick any song to hear the changes and see each fingering. Turn on
  **Metronome** to hear the selected BPM on its own or alongside the chord loop.
  Add the page to your Home Screen to launch directly into the library. **Free generator**
  (`/progressions?mode=free`) makes four-chord loops by key and mood. **Custom loop**
  (`/progressions?mode=custom`) lets you choose chords, beat counts and tempo (40–160 BPM),
  then save the progression in this browser.
- `/studio`: multitrack recorder for the guitar: record takes over a click,
  arrange and trim them, export a WAV.
- `/for-you`: practice picks, with an optional read-only Spotify connection.
  Matches your top tracks to verified lesson guides and ranks those sections
  by instrument, chosen comfort level, and practice goal.
- `/ascii`: body-mask ASCII webcam experiment.
- `/fuzz` shows live camera trails directly in the browser. Open **TouchDesigner output** to control the separate desktop project.
- `/` has six guitar strings and a virtual low A for Pocket Operators. Select a
  string label to open its project. Move across the strings to strum (tap on
  touch screens), and tap **sound off** to hear them. The strings flash in the
  same circle-of-fifths colors as Fuzz. Cards below them open the other projects.

## Quick start

Use Node `^22.18.0 || ^24.0.0 || >=26.0.0` for the complete development
installation, including the optional TouchDesigner MCP tool. Ensure the same
supported runtime is on the launching shell's PATH; no global runtime changes
are required by the repository.

```bash
npm ci
npm run dev
```

Open <http://localhost:3000/guitar> to explore the fretboard. Choose **Connect
guitar** for pitch scoring and allow the microphone. **Start camera** adds
optional neck and hand tracking. Stopping the camera or hiding the guitar tab
releases video capture.

## Play along in Progressions

Use **Choose a song** to search by title or artist and filter by difficulty.
The previous and next buttons follow the full practice order.

For [This fffire (New Version)](/progressions?song=this-fffire), use standard
tuning at 73 BPM. Play D5 (5–7–7 on A, D and G) for two bars, then move the
same shape down to B♭5 (1–3–3) for two bars. Keep low E, B and high E quiet.

For [hold the line by drifting.](/progressions?song=hold-the-line), start at
72 BPM in standard tuning. Give F♯m, A, E and Bm one bar each. From low E to
high E, play 2–4–4–2–2–2 for F♯m and mute–2–4–4–3–2 for Bm.

Open [Aerials](/progressions?song=aerials) to practice the first four bars
on guitar. Tune to Drop C (C G C F A D, low to high). Select **Bar 1** and
press **Play riff**. Count four picks per click at 40 BPM. Choose **All bars**
to connect the phrase, or **Backing chords** for a standard-tuning accompaniment.

Open [Watson](/progressions?song=watson) for a four-bar fingerstyle version of
the keyboard part in standard tuning. Turn off **Include thumb bass** and learn
the upper line at 68 BPM. Play two columns per click. Add the thumb back on
beat one of each bar, plucking both notes together. Start with open A and
fret 9 on high E. **Backing chords** gives you A, B, E and C♯m to play along with.

For [We Appreciate Power](/progressions?song=we-appreciate-power), use standard
tuning and start at 60 BPM. Play G5 (3–5–5) and F5 (1–3–3) on low E, A and D
for a bar each. Move to A, D and G for D5 (5–7–7) and stay there for two bars.
Mute the other strings throughout.

For [Candy Shell](/progressions?song=candy-shell), start at 68 BPM in standard
tuning. Play A5 (0–2–2 on A, D and G) for two bars. Switch to F5 (1–3–3 on
low E, A and D) for one bar, then D5 (5–7–7 on A, D and G) for one bar.
Try one downstroke per click before adding the fills from the guitar tutorial.

Open [Isometric Air](/progressions?song=isometric-air) for a four-bar
fingerstyle arrangement in standard tuning. Turn off **Include thumb bass**
and hold fret 2 across G, B and high E. Start on high E fret 5 and play two
notes per click at 65 BPM. Add the thumb on beat one of each bar, alternating
open D with low E fret 2. Choose **Backing chords** to practice D and F♯m.

Open [Since I’ve Been Loving You](/progressions?song=since-ive-been-loving-you)
on guitar. Choose **Smooth**, **Two chords** and **Take turns**, then press
**Play along**. Count four clicks at 42 BPM. Each click covers three eighth
notes in 12/8. Listen to the guitar play Cm and Fm, then take its place on
the repeat. Keep your ring finger on G at fret 5. Move B from 4 to 6 and
high E from 3 to 4. Mute low E, A and D.

The flat neck shows the current fingers, shared positions in pink and the
next positions in dashed outlines. **Original** keeps the published chart
shapes. **Easy**, **Smooth** and **Higher** use three-string voicings.
Smooth minimizes fret travel around the chart, including the return to the
first chord. The bass keeps the written root even when the guitar inverts it.

In the free generator, **Mood** chooses the chord changes. Each of the 15
moods has four progressions. **Feel** changes how the band plays those chords
in song, free and custom guitar loops. Try the same loop with Folk for picked
notes, Reggae for upstrokes between beats or Disco for an octave bass line.

All 15 feels use a local plucked-string model and synthesized drums. The
band switches feels on the next bar and keeps your tempo and chord changes.
Change tempo or mute bass, drums or guide guitar during playback.
**Simple loop** plays each chord once per change across the whole chart.

**Connect guitar** is optional. Use headphones and a direct input for timing
feedback on individual picked notes during your turn. It checks the pitches
in the displayed shape. It cannot identify a full strum or verify which string
you played. Device latency can affect the estimate.

## AirPods on the website

With **Body Synth Motion** installed on your Mac, put on your motion-capable
AirPods, connect them to the Mac, and click **Start AirPods** on
the [Body Synth website](https://body-synth-beta.vercel.app/). Hold your
playing posture while the first reading sets the center. On first use, your
browser may ask to open the companion and connect to a local device. macOS
may ask for motion access. [Set up another Mac](macos/motion/README.md#install-on-another-mac)

If your AirPods are connected to your iPhone, open the AirPods options and choose **iPhone**. Enter
the phone’s Wi-Fi IPv4 address, click **Start AirPods**, then enter the displayed Mac
address in the [iPhone sender](touchdesigner/fuzz/README.md#airpods-head-tilt).
Both devices must be on the same Wi-Fi.

| Where you are | What head tilt does |
| --- | --- |
| Homepage | Strums the seven strings. Enable sound to hear them. |
| Guitar and bass | Enlarges the current target note, string and fret. |
| Chord progressions | Steps through fingerings while the loop is stopped. |
| Studio | Pans clip playback left or right while you listen. |
| ASCII camera | Makes the character grid coarser or finer around the Density setting. |
| Fuzz | Lengthens the browser camera trail toward either shoulder. Click **Start camera** to see it. |
| For You | Steps between practice cards. Press Enter to open the selected lesson. |
| Pocket Operators | Selects a session link in the directory or steps through kick, snare and hi-hat in the Rhythm guide. |

For strums and steps, tilt about 15° and return to center before the next
gesture. **Set center** recalibrates. Closing the panel leaves tracking on
while you move between instruments in the same tab. **Stop**, switching to
another tab, or closing the site releases tracking. Motion travels between
the browser and the local bridge on `127.0.0.1:9982`.

For local website development or an existing manual setup, run
`python3 scripts/head-motion.py` from the repository root. Use the printed
link or enter its code in AirPods options.

## Spark PEDAL / guitar input

1. Plug the guitar into Spark PEDAL's instrument input, then connect the
   powered pedal to the Mac with a USB-C **data** cable. Use a clean,
   low-gain preset with delay, reverb, modulation, and the pedal looper off.
2. Click **Connect guitar**. The Spark is picked automatically and its name
   shows in the green pill; otherwise choose it from the list.
3. On macOS, set the microphone mode to **Standard** (not Voice Isolation)
   in Control Center.

The detector hears one pitch at a time: **pick chord notes separately**.
Monitor through the pedal's headphones or line outputs; the browser does not
echo the guitar. The click and backing use the computer's selected output.
Details and hardware limits: [Spark PEDAL guide](docs/spark-pedal.md).

## Trainer

**Play along** opens a live note highway. Six lanes represent
standard guitar strings (four for bass); the number on each approaching note is
the fret to play, with 0 meaning open. The built-in E-minor practice run moves
one note per beat and repeats. It is a practice pattern, not a song transcription.
Connect the guitar, set the tempo, then choose **Play with guitar**. A four-beat
count-in leads into the run. Pick single notes at the hit line: accurate pitch
within 90 ms earns Perfect (100 points), within 220 ms earns Good (60 points).
Misses and wrong notes reset the streak. Timing uses detected onset timestamps,
with a short delivery allowance for the pitch processor. This is pitch/timing
scoring; the same pitch on a different string cannot be distinguished by audio.

**Preview track** shows the moving chart silently without input or scoring. MediaPipe
hands and automatic neck tracking stay independent of the game. Tempo is locked
during a run; stopping allows changes. Hiding the tab or losing/changing the input
stops scored play. A paused or stalled audio clock also stops playback; scored
runs never substitute a wall clock for audio timing. Diagnostic test signals are canceled and disabled during a
run or preview, so they cannot earn points. **Shapes** and **Song practice** retain
the existing free-practice and chord-loop tools.

The camera view shows your real instrument and live MediaPipe hand landmarks.
Fretboard detection starts automatically when the camera is ready, then follows
the detected neck as it moves. Video and fingertip dots stay live during the
search; there is no frozen setup screen. A missed detection retries after a
short cooldown. Tracking loss first searches for the same neck, then starts a
fresh detection after three seconds. **Pause neck tracking** pauses this search;
**Resume neck tracking** starts it again. There is no fixed fret range or manual
fret-number setup. The overlay draws six string guides for guitar (four for bass)
and every fret segment supported by the detection, preserving the observed
spacing. It does not add hidden frets or assign absolute fret numbers to an
unidentified stretch of neck.

The detector is custom OpenCV geometry code, separate from MediaPipe's hand
model. It uses Canny edges and Hough line segments to find string rails and
shrinking fret spacing. When strings are faint, it searches for bright fret
ridges and verifies their outline against visible outer-string evidence.
Separated visible sections can join across an occlusion when their spacing and
rails agree; missing wires are not added to the result. The yellow boundary
shows the supported section, with white string guides and observed yellow frets.
This remains an experimental detector: incomplete or cropped evidence can
require another view, and it can still miss a neck or propose the wrong region.

After detection, an OpenCV worker matches features against the original neck image
and estimates a perspective transform as the guitar moves. It searches a padded
quadrilateral aligned with the last verified neck first, then the full image
when needed, so the face and room inside a diagonal neck's bounding rectangle
do not consume its feature budget. Hand regions are
excluded from the feature search when fresh hand observations are available.
The bounded 1,800-feature ORB budget retains upper-neck matches even when the
body end has much stronger texture; inlier, reprojection and spatial-support
checks still gate every pose.
The immutable reference limits cumulative drift. While tracking, a bounded
coverage search checks every five seconds for a longer section of the same
neck, alternating a smaller image with the original tracking resolution because
fine ridges can survive differently at each scale. A candidate must preserve
the old region, agree with its direction and
width, add observed frets, and successfully seed a new tracker before the
reference is replaced. A missed coverage search retains the working reference.
The overlay adopts the new fret coordinates together with the new pose. A slow
coverage search can briefly hide the outline under the same freshness limit;
camera video and MediaPipe hands remain independent. Weak or stale matches hide
the neck grid; tracking keeps searching for the same reference and can reacquire
it without another setup. Blur, strong viewpoint changes and low-detail necks
can still lose tracking. Camera source, track or resolution changes require a
new reference. A frozen reference never substitutes for a live tracked pose.

Fresh MediaPipe hand landmarks and fingertip dots remain visible before neck
detection, during searches, and during neck tracking loss. Hand tracking tries
the CPU if GPU initialization or inference fails. If both backends fail,
**Retry hand tracking** restarts the model without restarting the camera. Fingertips projected onto a fresh neck outline are highlighted;
these are camera observations, not proof of string contact or pressure.
**Seen** and **Heard** remain separate. Lesson targets stay in the lesson display;
unknown fret identity does not produce a target ring or a guessed note position.
Stale hand/neck/audio frames expire, and an absent finger never establishes an
open string. Use single notes. Accuracy and
latency on real guitar playing still need physical validation; synthetic
geometry, actual-WASM synthetic motion tests and component tests do not establish
recognition quality. Neck and finger observations must also be close in time.

The reference image lives in page memory and disappears on reset/reload. Frames
are processed locally in a Web Worker, one at a time; camera images are not
uploaded or saved. The pinned Apache-2.0 OpenCV runtime is copied from the
lockfile dependency into same-origin `/vision/` assets by the `predev`,
`prebuild` and `pretest` scripts. No external inference service or trained neck
model is used. The generated runtime and its license are Git-ignored build
assets. Authored worker/detector/tracker code remains in source control.

Implementation references: [OpenCV feature matching and homography](https://docs.opencv.org/4.13.0/d1/de0/tutorial_py_feature_homography.html)
and the [OpenCV.js distribution](https://github.com/TechStark/opencv-js).

Lessons and songs use pitch for scoring. The flat guitar board and the
collapsible bass **Lesson map** show targets and estimated played positions.
The guitar board keeps open strings in column 0 and adjusts its numbered
fret range to the lesson. A played note in view pulses
green when it was right, white otherwise. When a pitch exists in several
places on the neck, the pulse is drawn at the matching target, or at the
position nearest the current target.

- **Shapes:** pick a key and a shape (root, root + 5th, triads, pentatonic
  box). Play the targets in order: the current one is yellow, played ones
  turn green, a wrong note flashes the light red.
- **Song:** a chord loop with click and optional backing (kick, hats, synth
  bass on the chord root). Every note is scored against the current chord:
  accuracy, streak and wrong notes. With the transport stopped, the loop's
  chords can be practised one at a time.

First chart: **YUKON** (Justin Bieber), G minor, C9sus4 → Dm7 → Gm, voiced
around the 3rd to 7th frets. Tempo defaults to 96 BPM and bars-per-chord to
1; published analyses disagree on both, so adjust them until they match the
record.

Without a guitar connected, targets still show but nothing is scored. The
camera is a mirror with fingertip dots; practice works without it.

`?debug=1` adds the audio panel: levels, clarity, detected note, gate and
clarity thresholds, a 60 Hz notch, test tones per string, a chromatic sweep
that reports octave errors, and the note log.

## Songs for you / Spotify

On `/progressions`, paste a Spotify track link to open its Body Synth lesson or
look up a published chord chart by exact track ID. This works without a Spotify
account or an audio upload. Mobile Spotify share links use a same-origin resolver.
For published charts the browser requests one compressed index shard and optionally
reads Spotify’s oEmbed title. The chord changes come from the indexed version of
[Chordonomicon](https://huggingface.co/datasets/ailsntua/Chordonomicon).
Different releases of a song can have different IDs and coverage. Section order
and chord symbols are provided without beat durations.

The chart data is licensed for **noncommercial use under CC BY-NC 4.0** by
Spyridon Kantarelis, Ioannis Liolitsas, Konstantinos Thomas, Vassilis Lyberatos,
Edmund Dervakos and Giorgos Stamou. Body Synth indexes and reformats their
annotations. The pinned release, attribution and coverage totals are recorded in
[`manifest.json`](public/chord-charts/chordonomicon/manifest.json).
[Research paper](https://doi.org/10.48550/arXiv.2410.22046) · [License](https://creativecommons.org/licenses/by-nc/4.0/).

Open `/for-you` for starter sections from 18 songs, including YUKON, Best Part,
Pink + White, Ain't No Sunshine, Stand By Me, and Feel Good Inc. Difficulty is
our estimate for the named practice section; it is not a full-song grade or
an assessment of your ability. Only YUKON has a scored chart in the trainer.
Aerials, Watson, Candy Shell, Isometric Air, hold the line, This fffire and
We Appreciate Power open in Progressions. Other cards link to their educator's guide.

To use your own Spotify favorites:

1. Create a Web API app in the [Spotify dashboard](https://developer.spotify.com/dashboard).
   Development mode requires the app owner to have Spotify Premium and allows
   up to five authorized users. Add your own Spotify account to Users and Access.
2. Register the exact callback for the site you use:
   `https://body-synth-beta.vercel.app/for-you`, or
   `http://127.0.0.1:3000/for-you` locally. Spotify does not allow `localhost`.
   The page's setup panel shows its actual callback URL. The connection's
   privacy page is `/for-you/privacy` on that same origin.
3. Paste the app's **public Client ID** into the setup panel, then Connect
   Spotify and grant top-track access. Never enter a Client Secret.
   Optionally configure `NEXT_PUBLIC_SPOTIFY_CLIENT_ID` before building to
   skip entering this public configuration on each device.

The app uses OAuth PKCE (`user-top-read` only) to fetch up to 50 top tracks
from the last four weeks. It matches title and artist to our independent
catalog, then ranks guides by the preferences you explicitly choose. Unknown
songs, covers, and different live/remix arrangements stay unassessed. No
Spotify audio, recommendation endpoint, listening profile, or AI model is used.

Tokens and tracks stay in browser memory and clear on reload or Disconnect.
A pending PKCE verifier/state is kept temporarily in session storage, expires
after ten minutes, and is consumed at callback. Only your practice preferences
and public Client ID persist locally. Disconnect also cancels in-flight
requests; revoke the saved Spotify authorization in your Spotify Apps settings
if desired. There is no background polling or playlist write access.

## Studio

`/studio` records the same USB input (the Spark is picked automatically) into
tracks on a timeline, like a small GarageBand.

- **Input:** click **Connect input**, confirm the Spark, and play a note. The
  live meter shows incoming signal before recording, including audio present
  on only one stereo channel. **Enable audio** resumes a paused browser audio
  session; muted or disconnected inputs are reported separately.
- **Record:** press **● Rec** or `R`. One bar of count-in clicks plays first
  (toggle **count-in**), then the take records onto the armed track (● on the
  track; a new "Guitar" track is created if none is armed) until you stop. A
  new take replaces what is under it on that track; undo brings it back.
  Other tracks play while you record, so you can layer parts.
- **Edit:** drag a clip to move it, including to another track; drag its
  edges to trim; `S` splits the selected clip at the playhead; `⌫` deletes it.
  Moves snap to beats (**snap**, or hold `⌥` to skip). `⌘Z` / `⇧⌘Z` undo and
  redo. Scroll sideways to move along the timeline; `⌘`-scroll or pinch zooms.
- **Mix:** per-track mute, solo and volume; **Import audio** adds a file (a
  backing track, a loop) on a new track at the playhead; **Export WAV** renders
  every audible clip to a 16-bit stereo file.
- **Latency:** takes are shifted earlier by the browser's latency estimate so
  they line up with what you heard. If takes sound late or early, set
  **latency ms** yourself; it is remembered for the selected input. Clear the
  field to use the automatic estimate for that input. Recheck calibration if
  you change the output device or audio routing; a speaker-to-microphone test
  does not measure the Spark's guitar-input path.

Takes record the pedal's processed tone (amp model and effects). Listen
through the pedal's headphones or line out; the browser does not echo the
input. The project autosaves in this browser (IndexedDB); export a WAV to keep
a copy anywhere else. Restore reads only the current project's referenced audio;
it does not delete another tab's pending takes. Unreferenced saved audio remains
until **New** or clearing site data. Use one Studio editing tab: autosave is not a
collaborative editor.

## First test with a real guitar

1. Open `/guitar?debug=1`, connect the Spark, and confirm the pill shows its
   name and the panel reports the negotiated sample rate.
2. Play open strings and a chromatic run: one note per pluck, cents near
   zero, no octave errors.
3. Shapes mode: play the targets and watch each turn green and the pulse
   land on the right string and fret.
4. Song mode → Play, play the vamp, watch accuracy and streak.
5. Check for blocked audio/camera requests or enforced CSP errors. Do not disable
   the policy to work around an integration failure.

## TouchDesigner

Two TouchDesigner projects keep local visuals and projector setup separate:

| Project | Purpose |
| --- | --- |
| [Fuzz](touchdesigner/fuzz/fuzz.toe) | Pitch-colored camera visuals, a Light Maps view, local preview, and optional trainer pairing |
| [Projection Mapping](touchdesigner/projection_mapping/projection_mapping.toe) | Projector surface alignment and display output; receives Fuzz's camera preview or light-only map |

```
browser (Vercel or localhost) ── ws://127.0.0.1:9980/body-synth ──► Fuzz
Spark pitch, chord scoring        paired JSON: chord, hit,         camera distortion,
                                  transport, visual controls       local preview

Fuzz OUT ── local Syphon image: body-synth-fuzz ──► Projection Mapping (optional)
Fuzz light_maps/OUT ── lights only: body-synth-light-map ──► the same mapper
```

To pair the trainer, open `fuzz.toe` (TouchDesigner **2025.33070 or newer**),
print the pairing code in **Dialogs → Textport and DATs**, and paste it into
the trainer's **TouchDesigner visuals** panel:

```python
print(op('/project1/fuzz').fetch('pairingCode'))
```

The trainer then sends chord changes and note hits. Fuzz also analyzes its own
audio input, so it works without the browser. If the hosted page cannot reach
the loopback bridge, use the localhost app; no browser security flags are
needed.

- For the desktop Fuzz scene, open **TouchDesigner output** on `/fuzz` and pair the project using its Fuzz code. The site-wide **AirPods** control above drives the web instruments. [TouchDesigner controller guide](touchdesigner/fuzz/README.md#website-head-tilt-controller)
- [Fuzz guide](touchdesigner/fuzz/README.md): device selection, pitch colors,
  Light Maps (build its helper with `sh touchdesigner/fuzz/lights/build_mask_helper.sh`),
  speaker monitoring, rebuilding, and safe export.
- [Projection Mapping guide](touchdesigner/projection_mapping/README.md):
  source selection, alignment, and display routing.
- [TouchDesigner MCP](docs/touchdesigner-mcp.md): authoring the networks from
  Claude Code (`.mcp.json`).
- Message types: `src/lib/touchdesigner/protocol.ts`.

## Layout

- `src/components/FretLab.tsx`: the trainer UI; `src/components/Studio.tsx`: the studio.
- `src/hooks/`: guitar pitch input, song transport, hand tracking,
  studio engine, TouchDesigner bridge, body segmentation (for `/ascii`).
- `src/lib/audio/` and `public/worklets/pitch-processor.js`: device
  selection, MPM pitch detection, onset detection, note segmentation.
- `src/lib/studio/` and `public/worklets/recorder-processor.js`: studio
  project model and edits, playback/recording engine, timeline drawing,
  WAV export, autosave.
- `src/lib/instrument/`: instrument profiles (tuning, frets, inlays), pitch
  math, fretboard positions.
- `src/lib/lesson/`: shapes, song charts, step and song scoring, beat clock,
  fretboard diagram drawing.
- `src/lib/touchdesigner/`: bridge client and protocol.
- `src/app/page.tsx`, `src/components/home/`, `src/lib/home/`: the homepage,
  its string physics and Karplus–Strong pluck sound, and the project list.
- `touchdesigner/fuzz/`: Fuzz project, builder, bridge, and Light Maps source.
- `touchdesigner/projection_mapping/`: projector project and builder.

## Verification

```bash
npm run lint
npm test
node --test spikes/playing-vision/tests/*.test.mjs
npm run test:fuzz
npm run build
npm audit
# With a local server running, or pass the production URL:
npm run smoke -- http://127.0.0.1:3000
```

Security headers, including an enforced Content-Security-Policy, are set in
`next.config.ts`. Audit scope and limits: [docs/security-audit.md](docs/security-audit.md).
