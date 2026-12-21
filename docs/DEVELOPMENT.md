# Development

Requires Node.js 20 or later. See the [README](../README.md#install) for loading `dist/` in the browser.

```sh
npm run dev       # dev build with hot reload (load dist/ the same way)
npm run build     # typecheck and production build into dist/
npm run build:firefox  # the same for Firefox, into dist-firefox/
npm test          # unit tests
npm run icons     # redraw public/icons/*.png
```

## Branches and releases

As in Glassgram, work lands on `dev` and `main` only gets releases:

1. Branch off `dev` (`feat/…`, `fix/…`) and open a PR into `dev`. Its title is a Conventional Commit
   (`feat(scope): …`, `fix: …`), since the release notes come from it. Merge it with a merge commit
   once CI passes. Dependabot's version updates also target `dev`.
2. To release, on `dev`: write `release-notes/vX.Y.Z.md` if the commit subjects aren't enough, then bump
   `package.json` with `npm version X.Y.Z --no-git-tag-version` and commit it as `chore(release): vX.Y.Z`.
3. Open a PR from `dev` into `main` titled `vX.Y.Z`, with the release notes as its description. Merge it
   with a merge commit once CI passes.
4. Tag the merge commit on `main` and push the tag: `git tag vX.Y.Z && git push origin vX.Y.Z`. That
   starts the release workflow below.

Security updates from Dependabot target `main`; merge `main` back into `dev` after one lands.

Releases are built by `.github/workflows/release.yml` when you push a tag matching the `package.json`
version (e.g. `git tag v1.0.1 && git push origin v1.0.1`). It attaches `whatsapp-web-enhanced.zip` (the
asset the update card installs, `ZIP_NAME` in `src/shared/updates.ts`), its signature
`whatsapp-web-enhanced.zip.sig`, and the Firefox `.xpi` with `updates.json`.

Release notes come from the Conventional Commit subjects since the previous tag
(`scripts/release-notes.mjs`), as in Glassgram: `feat` goes under **New**, `fix` under **Fixes**, `perf`
under **Improvements**, and `!` or `BREAKING CHANGE:` under **Breaking changes**. Other types are left
out. The extension shows these notes to users in its update cards, so write subjects for them. Preview
with `git tag vX.Y.Z && node scripts/release-notes.mjs vX.Y.Z`. For a release that needs more than
commit subjects, write `release-notes/vX.Y.Z.md` (same headings and `- **Area:** text` lines) before
tagging: it replaces the generated list, and the Full Changelog link is still added.

The background (`src/background/index.ts`) checks GitHub twice a day, shows **NEW** on the icon while an
update waits, and after an update shows **What's new** on the settings page. **Update now**
(`src/options/self-update.ts`) installs the release ZIP only if GitHub lists a `sha256:` digest for it,
it carries a valid Ed25519 signature from the key in `src/shared/signing-key.ts`, its `manifest.json` sits
at the root, and that manifest's name and version match the release and ask for no new access. Keep the
workflow's `cd dist && zip -r` layout. Each update removes the old build's leftover files under `assets/`
and nothing else. CI signs the ZIP with the `RELEASE_SIGNING_KEY` repo secret (`scripts/sign.mjs`).
`node scripts/signing-key.mjs | gh secret set RELEASE_SIGNING_KEY` makes a new key pair; builds that
ship the new public key then refuse releases signed with the old one.

## Firefox

`npm run build:firefox` builds the Firefox version into `dist-firefox/`, with the same code. The
manifest gets `browser_specific_settings.gecko`: the add-on id (`whatsapp-web-enhanced@jewdev`, fixed
once Mozilla has signed it), Firefox 140 or later, `data_collection_permissions: none` (Mozilla requires
it of new add-ons), and an `update_url` that points at the latest release's `updates.json`.

The add-on isn't listed on addons.mozilla.org. Release Firefox only installs add-ons Mozilla has signed,
so the release workflow sends the build to Mozilla's **unlisted** channel: it gets signed, usually within
minutes, and is listed nowhere. The release then carries `whatsapp-web-enhanced-firefox.xpi` and
`updates.json`, and Firefox updates itself from them. The settings page hides the GitHub update check on
Firefox for that reason.

Signing needs two repository secrets, `AMO_JWT_ISSUER` and `AMO_JWT_SECRET`: an API key from
addons.mozilla.org (**Tools → Manage API Keys** in the developer hub). The build is bundled and minified,
so the workflow also uploads the source for Mozilla's reviewers to rebuild it from: Node.js 22, `npm ci`,
`npm run build:firefox`, output in `dist-firefox/`. Mozilla won't sign the same version twice.

To try a build, open `about:debugging#/runtime/this-firefox`, press **Load Temporary Add-on** and pick
`dist-firefox/manifest.json`. `npx web-ext lint --self-hosted` in `dist-firefox/` runs Mozilla's checks.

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
