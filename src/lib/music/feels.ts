// The picker and the audio engine share these IDs, in display order.
// strumMs is the gap between adjacent strings on a full-length stroke.
export const FEELS = {
  blues:      { label: "Blues",      strumMs: 18, softKit: false, pick: "dynamic", gain: 0.48 },
  "neo-soul": { label: "Neo-soul",   strumMs: 12, softKit: true,  pick: "dynamic", gain: 0.48 },
  funk:       { label: "Funk",       strumMs: 7,  softKit: false, pick: "bright",  gain: 0.57 },
  ambient:    { label: "Ambient",    strumMs: 32, softKit: true,  pick: "soft",    gain: 0.48 },
  rock:       { label: "Rock",       strumMs: 10, softKit: false, pick: "bright",  gain: 0.46 },
  indie:      { label: "Indie",      strumMs: 14, softKit: false, pick: "dynamic", gain: 0.48 },
  folk:       { label: "Folk",       strumMs: 21, softKit: true,  pick: "soft",    gain: 0.49 },
  country:    { label: "Country",    strumMs: 13, softKit: false, pick: "bright",  gain: 0.50 },
  ballad:     { label: "Ballad",     strumMs: 28, softKit: true,  pick: "soft",    gain: 0.48 },
  reggae:     { label: "Reggae",     strumMs: 6,  softKit: false, pick: "bright",  gain: 0.58 },
  "bossa-nova": { label: "Bossa nova", strumMs: 4, softKit: true, pick: "soft",    gain: 0.47 },
  swing:      { label: "Swing",      strumMs: 9,  softKit: true,  pick: "dynamic", gain: 0.53 },
  disco:      { label: "Disco",      strumMs: 6,  softKit: false, pick: "bright",  gain: 0.55 },
  "hip-hop":  { label: "Hip-hop",    strumMs: 16, softKit: false, pick: "soft",    gain: 0.50 },
  metal:      { label: "Metal",      strumMs: 4,  softKit: false, pick: "bright",  gain: 0.51 },
} as const;

export type BandStyle = keyof typeof FEELS;
