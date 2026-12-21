# Development

Requires Node.js 20 or later. See the [README](../README.md#install) for loading `dist/` in the browser.

```sh
npm run dev       # dev build with hot reload (load dist/ the same way)
npm run build     # typecheck and production build into dist/
npm test          # unit tests
npm run icons     # redraw public/icons/*.png
```

Releases are built by `.github/workflows/release.yml` when you push a tag matching the `package.json`
version (e.g. `git tag v0.2.0 && git push origin v0.2.0`). It attaches `whatsapp-web-enhanced.zip`, the
asset the settings page's update card links (`ZIP_NAME` in `src/shared/updates.ts`). Release notes are
GitHub's generated notes; the update card shows them to users, so write PR titles for them.

## How it works

WhatsApp Web runs on Meta's module system, which exposes a global `require`. The page script
(`src/inject/main-world.ts`, MAIN world, `document_start`) waits for it. It then resolves each
feature's internal modules on their own and patches only the ones the settings ask for.
Turning a feature off puts the original function back.

If WhatsApp renames a module, only the features that need it stop, and the settings page marks them
broken. The fix is usually a new name in the feature's `needs`, in `src/inject/features/`. To find it, run
`require('<name>')` in the DevTools console on web.whatsapp.com.

Settings travel from the content script to the page over a private `MessagePort`. The page can't
read or fake them through `window.postMessage`.

| Path | Role |
| --- | --- |
| `src/shared/settings.ts` | Feature list, groups and defaults (the popup and settings page are generated from it) |
| `src/shared/logic.ts` | Pure message helpers (device from message ID, mentions, phone numbers), unit tested |
| `src/shared/saved.ts` | The saved-message record and its storage format (one key per message, one per kept file) |
| `src/shared/export.ts` | Chat export lines, media file names and the ZIP writer |
| `src/shared/dom.ts` | `el` and `download`, used by every page and the page script |
| `src/inject/features/` | One patch per feature, by settings group, each returns its undo |
| `src/inject/wa.ts` | The `Feature` shape and helpers for WhatsApp's modules and message models |
| `src/inject/dom.ts` | Watching WhatsApp Web's page: bubble notes, header buttons, popovers |
| `src/inject/media.ts` | Fetching and decrypting message media, and keeping it for good |
| `src/inject/main-world.ts` | Module loading, toggling, health reports, the Alt+B shortcut |
| `src/inject/store.ts` | The page's copy of saved messages, kept files, watched contacts and quick replies |
| `src/content/index.ts` | Bridge between `chrome.storage` and the page |
| `src/popup/` | Popup |
| `src/options/` | Settings page |
| `src/saved/` | Saved messages page |
| `src/shared/saved-view.ts` | Saved message cards and filters, shared by that page and the panel on WhatsApp Web |
| `src/shared/theme.ts`, `glass.css`, `lens.ts` | Theme and glass of the extension's pages, from Glassgram |
| `src/shared/updates.ts` | Update check against GitHub releases |
| `promo/` | The promo video, rendered from HTML scenes (see [promo/README.md](../promo/README.md)) |

## Adding a feature

1. Add a default to `DEFAULTS` and an entry to `FEATURES` in `src/shared/settings.ts`, with its group.
2. Add a hook with the same key to its group's file in `src/inject/features/`: the modules it `needs`,
   and an `enable` that patches them and returns the undo.
3. Add a test that the hook calls through to the original and that the undo restores it
   (`tests/features.test.ts`), and a row in the README.

Patch as little of WhatsApp's own handling as you can. A wrong answer from a function WhatsApp uses
for storage or sync can make it reset the session, which logs the user out (an early "keep view-once"
that patched `getIsViewOnce` did that).
