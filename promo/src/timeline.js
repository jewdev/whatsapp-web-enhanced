// Single source of timing for the video and its sound. Pure data: imported by the scenes (browser)
// and by audio/make-audio.mjs (Node). Times are in seconds. Music runs at 120 BPM (one bar = 2 s).
// The audio script expects the drop at 6 s (hero), and reads `settings`, `local`, `saved`, `cta` and CT.

export const FPS = 30;
export const BPM = 120;

export const SCENES = {
  problem: [0, 5.5],
  hero: [5.5, 11],
  glass: [11, 17],
  deleted: [17, 24.5],
  edited: [24.5, 30.5],
  viewOnce: [30.5, 37.5],
  details: [37.5, 43.5],
  privacy: [43.5, 50.5],
  chats: [50.5, 57],
  replies: [57, 63.5],
  saved: [63.5, 69],
  settings: [69, 76],
  local: [76, 80.5],
  cta: [80.5, 87.5],
};

export const DURATION = SCENES.cta[1];

/** How long scenes overlap at a cut. */
export const XFADE = 0.5;

const at = (scene, dt) => SCENES[scene][0] + dt;
const all = (scene, dts) => dts.map((dt) => at(scene, dt));

// Interaction beats per scene (absolute seconds). Scenes read these, and so does the sound design.
export const GL = { looks: all('glass', [1.6, 3.1, 4.6]) };
export const DE = { msg: at('deleted', 0.9), revoke: at('deleted', 2.6), note: at('deleted', 2.9), stay: at('deleted', 3.6) };
export const ED = { msg: at('edited', 0.7), edit: at('edited', 2.2), note: at('edited', 2.5) };
export const VO = { placeholder: at('viewOnce', 0.6), ask: at('viewOnce', 2.0), photo: at('viewOnce', 3.3), note: at('viewOnce', 3.6) };
export const DT = { devices: all('details', [1.0, 1.3, 1.6]), hover: at('details', 3.0), receipts: at('details', 3.6) };
export const PV = { blur: at('privacy', 1.0), hover: at('privacy', 2.2), unhover: at('privacy', 3.3), toggles: all('privacy', [4.2, 4.7, 5.2, 5.7]) };
export const CH = { bell: at('chats', 1.0), online: at('chats', 2.2), exportClick: at('chats', 3.6), file: at('chats', 4.0) };
export const RP = { slash: at('replies', 1.0), pick: at('replies', 2.6), send: at('replies', 4.3) };
export const SV = { search: at('saved', 2.4) };
export const SE = { toggle: at('settings', 1.8), find: at('settings', 3.0), popup: at('settings', 4.6), popupClose: at('settings', 6.4) };
export const LO = { lines: all('local', [1.1, 1.7, 2.3]) };
export const CT = { line: at('cta', 0.4), brand: at('cta', 2.7) };

/** Sound effects, in time order. `v` is relative loudness. */
export const CUES = [
  { t: SCENES.hero[0] - 0.05, sfx: 'whoosh', v: 0.9 },
  { t: 6.0, sfx: 'impact', v: 1 },
  ...GL.looks.flatMap((t) => [{ t, sfx: 'click', v: 0.7 }, { t: t + 0.06, sfx: 'shimmer', v: 0.35 }]),
  { t: DE.msg, sfx: 'pop', v: 0.45 },
  { t: DE.revoke, sfx: 'swish', v: 0.45 },
  { t: DE.note, sfx: 'shimmer', v: 0.45 },
  { t: ED.msg, sfx: 'pop', v: 0.45 },
  { t: ED.edit, sfx: 'swish', v: 0.4 },
  { t: ED.note, sfx: 'shimmer', v: 0.45 },
  { t: VO.placeholder, sfx: 'pop', v: 0.45 },
  { t: VO.ask, sfx: 'tick', v: 0.4 },
  { t: VO.photo, sfx: 'success', v: 0.6 },
  ...DT.devices.map((t) => ({ t, sfx: 'tick', v: 0.35 })),
  { t: DT.receipts, sfx: 'pop', v: 0.4 },
  { t: PV.blur, sfx: 'swish', v: 0.45 },
  { t: PV.hover, sfx: 'tick', v: 0.35 },
  ...PV.toggles.flatMap((t) => [{ t, sfx: 'click', v: 0.55 }, { t: t + 0.08, sfx: 'toggle', v: 0.6 }]),
  { t: CH.bell, sfx: 'click', v: 0.75 },
  { t: CH.online, sfx: 'success', v: 0.55 },
  { t: CH.exportClick, sfx: 'click', v: 0.8 },
  { t: CH.file, sfx: 'pop', v: 0.45 },
  { t: RP.slash, sfx: 'tick', v: 0.4 },
  { t: RP.slash + 0.06, sfx: 'shimmer', v: 0.35 },
  { t: RP.pick, sfx: 'click', v: 0.7 },
  { t: RP.send, sfx: 'pop', v: 0.45 },
  ...[0, 1, 2, 3, 4].map((i) => ({ t: SV.search + i * 0.08, sfx: 'tick', v: 0.22 })),
  { t: SE.toggle, sfx: 'click', v: 0.55 },
  { t: SE.toggle + 0.08, sfx: 'toggle', v: 0.6 },
  ...[0, 1, 2, 3].map((i) => ({ t: SE.find + i * 0.08, sfx: 'tick', v: 0.22 })),
  { t: SE.popup, sfx: 'swish', v: 0.5 },
  ...LO.lines.map((t) => ({ t, sfx: 'tick', v: 0.4 })),
  { t: SCENES.cta[0] - 0.1, sfx: 'whoosh', v: 0.7 },
  { t: CT.brand, sfx: 'impact', v: 0.85 },
  // transitions between feature scenes
  ...['glass', 'deleted', 'edited', 'viewOnce', 'details', 'privacy', 'chats', 'replies', 'saved', 'settings', 'local'].map((k) => ({ t: SCENES[k][0] - 0.12, sfx: 'swish', v: 0.32 })),
].sort((a, b) => a.t - b.t);
