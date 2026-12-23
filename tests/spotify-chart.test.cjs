/* eslint-disable @typescript-eslint/no-require-imports -- The Node test runner loads the app through the TypeScript hook. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { gunzipSync } = require("node:zlib");
const { chartShardPath, parseChart, findPublishedChart } = require("../src/lib/progressions/publishedChart");
const { SPOTIFY_SONG_IDS } = require("../src/lib/progressions/spotifyTracks");
const { SONGS } = require("../src/lib/progressions/songPath");
const { resolveSpotifyTrackId } = require("../src/lib/spotify/trackLink");

test("the shared Led Zeppelin remaster opens its curated blues lesson", async () => {
  const id = await resolveSpotifyTrackId("https://open.spotify.com/track/1SDiiE3v2z89VxC3aVRKHQ?si=share");
  assert.equal(SPOTIFY_SONG_IDS[id], "since-ive-been-loving-you");
});

test("the shared Grimes and HANA track and its practice card open the same chorus", async () => {
  const { recommendSongs } = require("../src/lib/practice/recommendations");
  const id = await resolveSpotifyTrackId("https://open.spotify.com/track/46cWr45cjDcXEQpkYp9jFT?si=87c7746ca8f94d70");
  assert.equal(SPOTIFY_SONG_IDS[id], "we-appreciate-power");
  const lesson = SONGS.find(item => item.id === SPOTIFY_SONG_IDS[id]);
  const [pick] = recommendSongs([{ id, name: "We Appreciate Power", artists: ["Grimes", "HANA"] }],
    { instrument: "guitar", level: 2, goal: "chords" });
  assert.equal(pick.arrangement.sourceUrl, "/progressions?song=" + lesson.id);
  assert.equal(lesson.listenUrl, "https://www.youtube.com/watch?v=gYG_4vJ4qNA");
});

test("Candy Shell opens the same open-A power chord loop from Spotify and guitar practice", async () => {
  const { recommendSongs } = require("../src/lib/practice/recommendations");
  const { getSongChord } = require("../src/lib/progressions/music");
  const id = await resolveSpotifyTrackId("https://open.spotify.com/track/0EdNBHHOMspnNk1esSvnCz?si=0c94456150354b27");
  assert.equal(SPOTIFY_SONG_IDS[id], "candy-shell");
  const lesson = SONGS.find(song => song.id === SPOTIFY_SONG_IDS[id]);
  const [pick] = recommendSongs([{ id, name: "Candy Shell", artists: ["Spirit Machines"] }],
    { instrument: "guitar", level: 2, goal: "groove" });
  assert.equal(pick.arrangement.sourceUrl, "/progressions?song=" + lesson.id);
  assert.equal(lesson.listenUrl, "https://www.youtube.com/watch?v=Fmsc2KLAKBk");
  const a5 = getSongChord(lesson.chart[0], "guitar", lesson.level);
  assert.deepEqual(a5.strings.map(string => string.fret), [null, 0, 2, 2, null, null]);
  assert.deepEqual(a5.notes, ["A", "E"]);
});

test("Watson matches the featured artist credit and maps each fret to the sounding string", async () => {
  const { recommendSongs } = require("../src/lib/practice/recommendations");
  const id = await resolveSpotifyTrackId("https://open.spotify.com/track/2x6cIXV8np81mpKhHXNbDS?si=391ae212fef04baf");
  assert.equal(SPOTIFY_SONG_IDS[id], "watson");
  const [pick] = recommendSongs([{ id, name: "Watson (feat. Oslo Green)", artists: ["Petite Meller", "Oslo Green"] }],
    { instrument: "guitar", level: 2, goal: "riffs" });
  assert.equal(pick.arrangement.sourceUrl, "/progressions?song=watson");
  const lesson = SONGS.find(song => song.id === "watson");
  assert.equal(lesson.listenUrl, "https://www.youtube.com/watch?v=2LDfCbKXJLE");
  checkFingerstyle(lesson);
});

test("Isometric Air links the Spotify track and practice card to a four-bar fingerstyle loop", async () => {
  const { recommendSongs } = require("../src/lib/practice/recommendations");
  const id = await resolveSpotifyTrackId("https://open.spotify.com/track/3q7CB2jKSP3dWwDdLoP6Tz?si=341f707f3549440e");
  assert.equal(SPOTIFY_SONG_IDS[id], "isometric-air");
  const lesson = SONGS.find(song => song.id === SPOTIFY_SONG_IDS[id]);
  const [pick] = recommendSongs([{ id, name: "Isometric Air", artists: ["Bryan Aspey", "Quantum Lovers"] }],
    { instrument: "guitar", level: 2, goal: "riffs" });
  assert.equal(pick.arrangement.sourceUrl, "/progressions?song=" + lesson.id);
  assert.equal(lesson.listenUrl, "https://www.youtube.com/watch?v=T-2Wc6ZHTXg");
  assert.deepEqual([lesson.practiceBpm, lesson.practiceFeel, lesson.riff.picksPerBeat], [65, "ambient", 2]);
  assert.deepEqual(lesson.riff.bars.map(bar => bar[0].bass.midi), [50, 42, 50, 42]);
  checkFingerstyle(lesson);
});

test("hold the line by drifting. opens the same rhythm part from Spotify and guitar practice", async () => {
  const { recommendSongs } = require("../src/lib/practice/recommendations");
  const id = await resolveSpotifyTrackId("https://open.spotify.com/track/3u12xyt5eUrjclYMz1icfR?si=b570ca483a604c8f");
  assert.equal(SPOTIFY_SONG_IDS[id], "hold-the-line");
  const lesson = SONGS.find(song => song.id === SPOTIFY_SONG_IDS[id]);
  const [pick] = recommendSongs([{ id, name: "hold the line", artists: ["drifting."] }],
    { instrument: "guitar", level: 2, goal: "groove" });
  assert.equal(pick.arrangement.sourceUrl, "/progressions?song=" + lesson.id);
  assert.equal(lesson.listenUrl, "https://www.youtube.com/watch?v=OGRy7J7769I");
  assert.deepEqual([lesson.artist, lesson.practiceBpm, lesson.practiceFeel], ["drifting.", 72, "indie"]);
  const [other] = recommendSongs([{ id: "other", name: "Hold the Line", artists: ["Toto"] }],
    { instrument: "guitar", level: 2, goal: "groove" });
  assert.equal(other.status, "unassessed");
});

test("This fffire matches the New Version and moves one power chord shape down four frets", async () => {
  const { recommendSongs } = require("../src/lib/practice/recommendations");
  const { getSongChord } = require("../src/lib/progressions/music");
  const id = await resolveSpotifyTrackId("https://open.spotify.com/track/46gSk82duJtX3TTA182ruG?si=23c94876af3f4d05");
  assert.equal(SPOTIFY_SONG_IDS[id], "this-fffire");
  const lesson = SONGS.find(song => song.id === SPOTIFY_SONG_IDS[id]);
  const [pick] = recommendSongs([{ id, name: "This fffire - New Version", artists: ["Franz Ferdinand"] }],
    { instrument: "guitar", level: 2, goal: "chords" });
  assert.equal(pick.arrangement.sourceUrl, "/progressions?song=" + lesson.id);
  assert.equal(lesson.listenUrl, "https://www.youtube.com/watch?v=Shr_pHoGr2M");
  const guitar = lesson.chart.map(step => getSongChord(step, "guitar", lesson.level));
  assert.deepEqual(guitar.map(chord => chord.notes), [["D", "A"], ["B♭", "F"]]);
  assert.deepEqual(guitar.map(chord => chord.strings.map(string => string.fret)),
    [[null, 5, 7, 7, null, null], [null, 1, 3, 3, null, null]]);
});

function checkFingerstyle(lesson) {
  const { bars, picksPerBeat } = lesson.riff;
  assert.equal(bars.length, lesson.chart.length);
  assert.equal(lesson.riff.barTips.length, bars.length);
  for (const [i, bar] of bars.entries()) {
    assert.equal(bar.length, lesson.chart[i].beats * picksPerBeat);
    assert.equal(bar[0].bass.midi % 12, lesson.chart[i].root);
    assert.ok(bar.slice(1).every(n => !n.bass));
    const notes = [bar[0].bass, ...bar];
    for (const n of notes) assert.equal(n.midi, [64, 59, 55, 50, 45, 40][n.string - 1] + n.fret);
    const held = notes.map(n => n.fret).filter(Boolean);
    assert.ok(Math.max(...held) - Math.min(...held) <= 3);
  }
}

test("an out-of-library track opens the same published sections with gzip or HTTP-decoded bytes", async t => {
  const id = "2ffJZ2r8HxI5DHcmf3BO6c";
  const shardPath = chartShardPath(id);
  const compressed = fs.readFileSync(path.join(__dirname, "../public", shardPath));
  assert.equal(SPOTIFY_SONG_IDS[id], undefined);
  let bytes = compressed;
  const fetchMock = t.mock.method(globalThis, "fetch", async url => {
    assert.equal(url, shardPath);
    return new Response(bytes);
  });
  const signal = new AbortController().signal;
  const result = await findPublishedChart(id, signal);
  assert.deepEqual(result[0], { name: "Intro 1", chords: ["E", "D", "A/C♯", "E", "D", "A/C♯"] });
  bytes = gunzipSync(compressed);
  assert.deepEqual(await findPublishedChart(id, signal), result);
  fetchMock.mock.mockImplementation(async () => new Response("{}"));
  assert.equal(await findPublishedChart(id, signal), null);
  fetchMock.mock.mockImplementation(async () => new Response("", { status: 503 }));
  await assert.rejects(findPublishedChart(id, signal), /unavailable/i);
  assert.throws(() => chartShardPath("../catalog"));
});

test("chart display preserves untagged material, slash bass, suspensions, and repeated sections", () => {
  assert.deepEqual(parseChart("Fsmin Gsus4 Bb7 <verse_1> Fssus4 A/Cs <verse_1> Bsus4"), [
    { name: "Progression", chords: ["F♯m", "Gsus4", "B♭7"] },
    { name: "Verse 1", chords: ["F♯sus4", "A/C♯"] },
    { name: "Verse 1", chords: ["Bsus4"] },
  ]);
  assert.deepEqual(parseChart("<intro_1>"), []);
  assert.deepEqual(new Set(Object.values(SPOTIFY_SONG_IDS)), new Set(SONGS.map(song => song.id)));
});
