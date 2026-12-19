# WhatsApp-Web-Enhanced

Tweaks for WhatsApp Web, in the spirit of [Glassgram](https://github.com/jewdev/glassgram).

<sub>An unofficial project. Not affiliated with, endorsed by, or sponsored by WhatsApp or Meta.</sub>

## What you get

| Feature | Default |
| --- | --- |
| Keep deleted messages and statuses: they stay, with a note. Includes admin deletes and your own deletes from other devices | On |
| Keep edited messages: every earlier text shows on the message | On |
| Saved for good: deleted and edited messages are copied into the extension's storage, kept through logouts and relinks until you clear them. Browse, search and export them from **Saved messages** in the popup | On |
| Keep view-once media: view-once photos and videos open on WhatsApp Web like normal ones. The extension asks your phone to resend them, as WhatsApp Web already does for "Waiting for this message". Last 14 days, phone online | Off |
| Sender device: an iPhone, Android or computer icon beside each message | On |
| Exact time: date and time to the second on each message; hover your own message for delivered and read times | On |
| Save statuses: a Save button on photos and videos in the status viewer | On |
| Online alerts: a bell in one-to-one chats; get notified when that person comes online, with a green dot in the chat list | Off |
| `@admins` in groups (for everyone, use WhatsApp's own `@all`) | On |
| Pin up to 20 chats instead of 3 | Off |
| Export chat: a header button saves the loaded messages as a text file | On |
| Privacy blur: names, photos, previews and messages stay blurred until you point at them. **Alt+B** on WhatsApp Web turns it on and off | Off |
| Blue ticks with your read receipts off | On |
| Read without blue ticks: open chats without telling the sender | Off |
| View statuses unseen | Off |
| Hide typing and recording | Off |
| Hide online | Off |
| Forward to any number of chats (ban risk) | Off |
| Delete for everyone anytime (ban risk) | Off |

Turn features on and off from the popup, or from the **Settings** page (the gear in the popup, or
**Extension options**). Changes apply right away. Each feature shows its state: **Working**, **Off**, or
**Broken by a WhatsApp update**.

The Settings page groups the features (Messages, Chats, Privacy, Use with care), has search (press `/`),
theme (System, Light, Dark) and glass (Frosted, Liquid, Clear) for the extension's own pages, export,
import and reset of your settings, and an update check against GitHub releases.

> [!WARNING]
> The last two features lift limits WhatsApp uses against spam. Heavy use can get your account flagged or banned.

## Install

1. `npm install` then `npm run build`.
2. Open `chrome://extensions` (or `brave://`, `edge://`) and turn on **Developer mode**.
3. Click **Load unpacked** and pick the `dist` folder.
4. Reload WhatsApp Web.

Needs Chrome 111 or later.

## How it works

WhatsApp Web runs on Meta's module system, which exposes a global `require`. The page script
(`src/inject/main-world.ts`, MAIN world, `document_start`) waits for it. It then resolves each
feature's internal modules on their own and patches only the ones the settings ask for.
Turning a feature off puts the original function back.

If WhatsApp renames a module, only the features that need it stop, and the popup marks them broken.
The fix is usually a new name in `needs` in `src/inject/features.ts`. To find it, run
`require('<name>')` in the DevTools console on web.whatsapp.com.

Settings travel from the content script to the page over a private `MessagePort`. The page can't
read or fake them through `window.postMessage`.

| Path | Role |
| --- | --- |
| `src/shared/settings.ts` | Feature list and defaults (the popup is generated from it) |
| `src/shared/logic.ts` | Pure helpers (device from message ID, mention parsing), unit tested |
| `src/inject/features.ts` | One patch per feature, each returns its undo |
| `src/inject/main-world.ts` | Module loading, toggling, health reports |
| `src/content/index.ts` | Bridge between `chrome.storage` and the page |
| `src/popup/` | Popup |
| `src/options/` | Settings page |
| `src/shared/theme.ts`, `glass.css`, `lens.ts` | Theme and glass of the extension's pages, from Glassgram |
| `src/shared/updates.ts` | Update check against GitHub releases (finds none until the repo is published) |

## Develop

```sh
npm test          # unit tests
npm run build     # typecheck + build to dist/
npm run icons     # redraw public/icons/*.png
```

## License

GPL-3.0. Written from scratch. The feature set follows
[WhatsApp-Web-Plus](https://github.com/Schwartzblat/WhatsApp-Web-Plus), whose code is CC BY-NC-ND and was not copied.
