<p align="center">
  <img src="docs/icon.svg" width="128" alt="WhatsApp Web Enhanced">
</p>

<h1 align="center">WhatsApp Web Enhanced</h1>

<p align="center">
  <b>Keep what others delete. See more of every message.</b><br>
  Deleted, edited and view-once messages stay, plus privacy controls and chat tools for WhatsApp Web.
</p>

<p align="center">
  <img alt="Manifest V3" src="https://img.shields.io/badge/Manifest-V3-4c8bf5?style=flat-square">
  <img alt="Chromium browsers" src="https://img.shields.io/badge/Brave%20%C2%B7%20Chrome%20%C2%B7%20Edge-111%2B-2ea44f?style=flat-square">
  <a href="LICENSE"><img alt="GPL-3.0 license" src="https://img.shields.io/badge/license-GPL--3.0-blue?style=flat-square"></a>
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#what-you-get">What you get</a> ·
  <a href="#privacy">Privacy</a> ·
  <a href="#disclaimer">Disclaimer</a>
</p>

<p align="center">
  <sub>An unofficial project. Not affiliated with, endorsed by, or sponsored by WhatsApp or Meta.</sub>
</p>

---

## See it in action

<!-- markdownlint-disable-next-line MD034 -- GitHub embeds the video only from a bare URL -->
https://github.com/user-attachments/assets/56b25d0e-bee5-4b8a-bdb0-b2e4e5e9c379

<sub>The chats in the video are a recreation with fictional people. The extension's pages are real. Source in [promo/](promo/).</sub>

## Install

The extension isn't in a web store. Install it from the [latest release](../../releases/latest).

**Firefox** 140 or later: click **whatsapp-web-enhanced-firefox.xpi** in the release and allow the
install. Mozilla signs it, and Firefox keeps it up to date.

**Chrome, Edge or Brave** 111 or later: you load it by hand, which takes about a minute.

1. Download **whatsapp-web-enhanced.zip** from the [latest release](../../releases/latest) and unzip it.
   On Windows, right-click it and pick **Extract All**.
2. In your browser, open `chrome://extensions` (or `brave://extensions`, `edge://extensions`).
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and pick the unzipped folder, the one that contains `manifest.json`.
5. Reload WhatsApp Web.

> [!IMPORTANT]
> Keep the unzipped folder where it is, and leave **Developer mode** on. The browser reads the
> extension from that folder, so moving or deleting it disables the extension. With Developer mode off,
> Chrome turns the extension off the next time it reloads, for example after an update.

**To update**, wait for the **NEW** badge on the extension's icon, or press **Check now** in the **Upkeep**
card of the settings page. The settings page shows what changed. Press **Update now**. The first time,
it asks for the folder you picked with **Load unpacked**, because browsers don't tell extensions where
they live. **Show me where it is** opens the page that lists the path, and picking the folder around it
(like Downloads) works too. It refuses any folder without its own `manifest.json`. After that, it
downloads the release, checks it carries the signature the release build makes, writes it into that
folder and reloads itself. If writing fails, it puts the old files back. A release that asks for new
permissions or sites is never installed in one click: the page lists what it wants and leaves the update
to you, with **Update by hand instead** (download the ZIP, unzip it over the folder, press **Reload
extension**). Brave ships with one-click updates off; the settings page says how to turn them on.

On Firefox the add-on updates itself within a day, or press **Update now** on the settings page.

<details>
<summary>🛠️ Build from source</summary>

You need [Node.js](https://nodejs.org) 20+ and [Git](https://git-scm.com/downloads).

```sh
git clone <this repository>
cd whatsapp-web-enhanced
npm install
npm run build
```

Then load the `dist` folder with **Load unpacked** as above. To update, pull, rebuild, and press reload
on the extension's card.

</details>

## What you get

Every feature has a switch in the popup and on the settings page, and shows whether it works:
**Working**, **Off**, or **Broken by a WhatsApp update**. Changes apply right away, no reload needed.

### 💬 Messages

| Feature | Default |
| --- | --- |
| **Keep deleted messages**: messages and statuses deleted for everyone stay, with a note. Includes admin deletes and your own deletes from other devices | On |
| **Keep edited messages**: every earlier text shows on the message | On |
| **Keep view-once media**: view-once photos, videos and voice messages open on WhatsApp Web like normal ones. The extension asks your phone to resend them, as WhatsApp Web already does for "Waiting for this message". Last 14 days, phone online | Off |
| **Saved for good**: deleted, edited and view-once messages are copied into the extension's storage, photos, videos and voice messages included, kept through logouts and relinks until you clear them. Browse, search and export them from **Saved messages** | On |
| **Sender device**: an iPhone, Android or computer icon beside each message | On |
| **Exact time**: date and time to the second on each message; hover your own message for delivered and read times | On |
| **Save statuses**: a Save button on photos and videos in the status viewer | On |

### 🗂️ Chats

| Feature | Default |
| --- | --- |
| **Online alerts**: a bell in one-to-one chats; get notified when that person comes online, with a green dot in the chat list | Off |
| **`@admins`** in groups mentions every admin (for everyone, use WhatsApp's own `@all`) | On |
| **Pin up to 20 chats** instead of 3 | Off |
| **Export chat**: a header button saves the loaded messages as a text file, or as a ZIP with their photos, videos, voice messages and documents | On |
| **Message a number**: type a phone number above the chat list and its chat opens, without saving the contact | On |
| **Saved messages panel**: a button above the chat list shows your saved messages on WhatsApp Web, media included. Open one to jump to it in its chat | On |
| **Quick replies**: type `/` in a chat to pick one of your saved replies, or to add and edit them. Picking one fills in the message; you still press Enter to send. `{name}`, `{date}` and `{time}` become the contact's first name, today's date and the time | On |
| **Send photos in HD**: every photo you attach is sent in HD, 2560 pixels on its long side. Smaller ones are enlarged, which adds no detail | Off |
| **Chat theme**: color your chats with one of WhatsApp's 22 own themes, not released on WhatsApp Web yet. Only you see it | Default (no change) |

### 🔒 Privacy

| Feature | Default |
| --- | --- |
| **Privacy blur**: names, photos, previews and messages stay blurred until you point at them. **Alt+B** turns it on and off | Off |
| **Blue ticks with receipts off**: see when people read your messages after you turn off read receipts | On |
| **Read without blue ticks**: open chats without telling the sender | Off |
| **View statuses unseen** | Off |
| **Hide typing and recording** | Off |
| **Hide online** | Off |
| **Appear as**: pick iPhone, Android or Web as the device your new messages seem sent from, for extensions that show the sender's device | Web (no change) |

### ⚠️ Use with care

| Feature | Default |
| --- | --- |
| **Forward to any number of chats** | Off |
| **Forward without the label**: messages you forward reach others without "Forwarded" | Off |
| **Delete for everyone anytime** | Off |

> [!WARNING]
> These two lift limits WhatsApp uses against spam. Heavy use can get your account flagged or banned.

### ✨ Settings page

Group cards (Messages, Chats, Privacy, Use with care), search (press `/`), three glass looks (Frosted,
Liquid with refracting edges, or Clear) in system, light or dark theme, export, import and reset of your
settings, and an update check against GitHub releases. Open it from the gear in the popup, or from
**Extension options**.

## Privacy

Everything runs in your browser: no server, no analytics. The extension talks to WhatsApp only through
WhatsApp Web itself, in your logged-in tab. The one exception is the update check: twice a day it asks
GitHub's public API for this repository's releases, sending nothing about you. Turn off **Check
automatically** in the **Upkeep** card to stop it.

Settings sync through `chrome.storage.sync`. Saved messages stay in this browser's extension storage.

<details>
<summary>Permissions it asks for</summary>

| Permission | Why |
| :--- | :--- |
| `storage`, `unlimitedStorage` | Your settings, and saved messages without a size cap |
| `alarms` | Checking for updates twice a day |
| `downloads` | Saving a release ZIP when you update by hand (Chrome, Edge and Brave) |
| `web.whatsapp.com` | Working on WhatsApp Web |
| `api.github.com` | Reading this repository's releases for the update check (Chrome, Edge and Brave; Firefox reads them without a permission) |
| `github.com`, `release-assets.githubusercontent.com`, `objects.githubusercontent.com` | Downloading a release when you press **Update now** (Chrome, Edge and Brave) |

</details>

## How it works

WhatsApp Web runs on Meta's module system, which exposes a global `require`. The page script
(`src/inject/main-world.ts`, MAIN world, `document_start`) waits for it. It then resolves each
feature's internal modules on their own and patches only the ones the settings ask for.
Turning a feature off puts the original function back.

If WhatsApp renames a module, only the features that need it stop, and the settings page marks them
broken. See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Limitations

- Patches WhatsApp Web's internal modules, which can change with any WhatsApp update.
- Deleted and edited messages are only caught while WhatsApp Web is open in this browser.
- View-once media needs your phone online, and works for messages from the last 14 days.
- Saved media is fetched from WhatsApp's media servers when the message is deleted or opened, so media already gone from them, or larger than 32 MB, keeps only its preview.
- Media downloads and ZIP exports fetch from WhatsApp's media servers, which delete old files. Those are left out and listed in the export's `chat.txt`.

## Disclaimer

WhatsApp Web Enhanced is an independent, unofficial project, not affiliated with, endorsed by, or
sponsored by WhatsApp or Meta Platforms, Inc. "WhatsApp" is a trademark of WhatsApp LLC. Using it may
go against WhatsApp's Terms of Service; you use it at your own risk.

## License

[GNU GPL v3.0](LICENSE). Written from scratch. The feature set follows
[WhatsApp-Web-Plus](https://github.com/Schwartzblat/WhatsApp-Web-Plus), whose code is CC BY-NC-ND and was
not copied. The look of the extension's pages comes from [Glassgram](https://github.com/jewdev/glassgram).
