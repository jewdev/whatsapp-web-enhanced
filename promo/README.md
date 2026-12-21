# WhatsApp Web Enhanced promo video

Source for `docs/whatsapp-web-enhanced-promo.mp4` (and `.webm`): an 87.5 second, 1920×1080 product video.

Every frame is rendered from HTML in headless Chromium, then encoded with FFmpeg. The soundtrack and
sound effects are synthesized in code, so no stock footage, music, or samples are involved. The pipeline
is the one from [Glassgram](https://github.com/jewdev/glassgram)'s promo.

## Render

Needs Node.js 20+, FFmpeg on `PATH`, and the Playwright Chromium build.

```sh
cd promo
npm install
npx playwright install chromium   # first time only
npm run render                    # → ../docs/whatsapp-web-enhanced-promo.mp4, .webm and -poster.jpg
```

The render builds the extension first (`npm run build` in the repo root) if `dist/` is missing.
A full render takes a few minutes. Useful flags:

| Command | What it does |
| :--- | :--- |
| `node render.mjs --stills 21,45.5,64.4` | PNG stills into `out/stills/` for quick review |
| `node render.mjs --from 17 --to 24.5 --out out/deleted.mp4` | Render one slice |
| `node render.mjs --no-webm` | Skip the VP9 encode |
| `node render.mjs --reencode` | Re-encode from the frames already in `out/segments` (no re-render) |
| `node render.mjs --mp4-mb 9.3` | Size budget for the MP4. GitHub only plays files under ~10 MB in its file viewer |
| `node render.mjs --build` | Rebuild the extension before rendering |
| `npm run preview` | Serve the composition at `http://127.0.0.1:5178/promo/index.html` (`?t=12` to jump, `?play` to play, arrow keys step frames) |
| `npm run audio` | Write only the soundtrack to `out/audio.wav` |
| `node social.mjs` | Render the repository's social preview (`social.html`) to `../docs/social-preview.png` |

## What's real and what's recreated

- **Real:** the settings page, the toolbar popup and the Saved messages page are the built extension
  pages from `dist/`, running in iframes. A small `chrome.*` stand-in (`shim/chrome-shim.js`) replaces
  the extension APIs, and the scenes flip the real switches, pick the real glass looks and type into the
  real search boxes. The notes the extension adds to messages (deleted, edited, view-once, exact time,
  receipts), its device icons and header buttons copy the text and placement in
  `src/inject/features/ and src/inject/dom.ts`. The manifest snippet is read from `manifest.config.ts`.
- **Recreated:** WhatsApp Web itself, as a static dark-mode screen (`src/wa.js`) with fictional people
  and generated artwork (`src/art.js`). Automating the live site isn't reliable or appropriate for a
  promo, and nobody's real chats belong in it. No WhatsApp logo is drawn.

## Layout

| Path | Purpose |
| :--- | :--- |
| `index.html` | The 1920×1080 stage |
| `src/timeline.js` | Scene timings, interaction beats and sound cues, shared by picture and sound |
| `src/main.js` | Boots the scenes and exposes `window.seek(t)` to the renderer |
| `src/lib.js`, `src/kit.js` | Easing, keyframes, captions, cursor, browser window, helpers that drive the real pages |
| `src/wa.js` | The recreated chat screen |
| `src/scenes/` | One function per scene; each returns `{ root, update(t) }`, a pure function of time |
| `audio/make-audio.mjs` | The synthesized soundtrack |
| `render.mjs`, `serve.mjs` | Renderer and local server |
