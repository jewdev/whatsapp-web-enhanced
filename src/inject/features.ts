// The features, each a patch on WhatsApp Web's own internal modules (reached through its global
// `require`). A feature names the modules it needs; if one is missing after a WhatsApp update,
// only that feature is disabled and the popup says so. Each `enable` returns its own undo.
//
// Module and export names were checked against live WhatsApp Web in Dec 2026.

import { chatLine, deviceFromMsgId, editHistory, exportName, MAX_FILE, mediaName, mentionGroups, phoneDigits, zip, msgIdFromDataId, ownMsgKeys, REVOKE_SUBTYPES, serializedIds, type Device, type Saved } from '../shared/logic';
import { mediaEl, savedList, SHOW_LABELS, type Show } from '../shared/saved-view';
import { allSaved, getFile, getSaved, getWatched, onSavedChange, putFile, putSaved, setWatched } from './store';
import type { FeatureKey } from '../shared/settings';

/* eslint-disable @typescript-eslint/no-explicit-any -- WhatsApp's internals are untyped */
type Mod = Record<string, any>;
type Mods = Record<string, Mod>;
type Fn = (...args: any[]) => any;
export type Undo = () => void;

export interface Feature {
  key: FeatureKey;
  /** Module name -> export that must exist on it. */
  needs: Record<string, string>;
  enable(m: Mods): Undo;
}

/** Replace `obj[key]`, return the undo. Wrappers catch their own errors and always call `orig`. */
function patch(obj: Mod, key: string, wrap: (orig: Fn) => Fn): Undo {
  const orig: Fn = obj[key];
  obj[key] = wrap(orig);
  return () => {
    obj[key] = orig;
  };
}

/**
 * Call `visit(row, messageId)` for every message row in the open chat, now and whenever the chat
 * changes (batched per frame). The undo stops watching and removes elements matching `added`.
 */
function watchRows(visit: (row: HTMLElement, id: string) => void, added: string): Undo {
  const stop = onDom(() => {
    for (const row of document.querySelectorAll<HTMLElement>('#main [data-id]')) {
      const id = msgIdFromDataId(row.dataset.id);
      if (id) visit(row, id);
    }
  });
  return () => {
    stop();
    document.querySelectorAll(added).forEach((el) => el.remove());
  };
}

/** Run `fn` now and after any page change, at most once per frame. Returns the undo. */
function onDom(fn: () => void, attributes?: string[]): Undo {
  let queued = false;
  const run = () => {
    queued = false;
    try {
      fn();
    } catch (e) {
      console.warn('[WWE]', e);
    }
  };
  const observer = new MutationObserver(() => {
    if (!queued) (queued = true), requestAnimationFrame(run);
  });
  observer.observe(document.documentElement, { childList: true, subtree: true, ...(attributes && { attributes: true, attributeFilter: attributes }) });
  run();
  return () => observer.disconnect();
}

/** The open chat's message models by message ID, rebuilt at most every 250ms. */
let models: { at: number; map: Map<string, Mod> } | undefined;
function modelFor(Chat: Mod, id: string): Mod | undefined {
  const now = Date.now();
  if (!models || now - models.at > 250) {
    const map = new Map<string, Mod>();
    for (const m of Chat?.getActive?.()?.msgs?.getModelsArray?.() ?? []) map.set(m.id?.id, m);
    models = { at: now, map };
  }
  return models.map.get(id);
}

// 24x24 glyphs. Android and desktop are Material Icons (Apache-2.0).
const DEVICE_ICON: Record<Device, string> = {
  iPhone:
    'M16.4 12.6c0-2.3 1.9-3.4 2-3.5-1.1-1.6-2.8-1.8-3.4-1.8-1.4-.1-2.8.9-3.5.9s-1.9-.9-3.1-.8C6.8 7.4 5.3 8.3 4.5 9.8c-1.7 2.9-.4 7.2 1.2 9.6.8 1.2 1.7 2.4 3 2.4 1.2 0 1.6-.8 3.1-.8s1.8.8 3.1.8c1.3 0 2.1-1.2 2.9-2.3.9-1.3 1.3-2.6 1.3-2.7-.1 0-2.7-1-2.7-4.2zM14.1 5.6c.7-.8 1.1-1.9 1-3-1 0-2.1.7-2.8 1.5-.6.7-1.2 1.8-1 2.9 1.1.1 2.1-.6 2.8-1.4z',
  Android:
    'M6 18c0 .6.4 1 1 1h1v3.5a1.5 1.5 0 003 0V19h2v3.5a1.5 1.5 0 003 0V19h1c.6 0 1-.4 1-1V8H6v10zM3.5 8A1.5 1.5 0 002 9.5v7a1.5 1.5 0 003 0v-7A1.5 1.5 0 003.5 8zm17 0A1.5 1.5 0 0019 9.5v7a1.5 1.5 0 003 0v-7A1.5 1.5 0 0020.5 8zm-4.97-5.84l1.3-1.3a.5.5 0 10-.7-.7l-1.48 1.48A5.84 5.84 0 0012 1c-.96 0-1.86.23-2.66.63L7.85.15a.5.5 0 10-.7.7l1.31 1.31A5.97 5.97 0 006 7h12a5.97 5.97 0 00-2.47-4.84zM10 5H9V4h1v1zm5 0h-1V4h1v1z',
  Web: 'M21 3H3c-1.1 0-2 .9-2 2v11c0 1.1.9 2 2 2h7v2H8v2h8v-2h-2v-2h7c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 13H3V5h18v11z',
};

const REVOKE_DB = 'WAWebDBProcessRevokeMsgs';
const REVOKE_DB_FNS = ['processRevokeMsgsAndGetCleanupEligibleKeys', 'processRevokeMsgs', 'processRevokeMsgsWithOutcome'];

const keyString = (k: Mod | string) => String(typeof k === 'string' ? k : (k?._serialized ?? k));
const STATUS_CHAT = 'status@broadcast';
const now = () => Math.floor(Date.now() / 1000);

/** What to keep of a message: model, or the plain record the database hands over. */
function snapshot(msg: Mod | undefined, Chat?: Mod): Partial<Saved> {
  const a = msg?.attributes ?? msg;
  if (!a?.id) return {};
  const chat = keyString(a.id.remote ?? a.from);
  const media = !!a.type && a.type !== 'chat';
  const body = typeof a.body === 'string' ? a.body : undefined;
  let sender: string | undefined;
  try {
    sender = a.id.fromMe ? 'You' : msg?.senderObj?.formattedName || a.notifyName || keyString(a.author ?? a.from);
  } catch {
    sender = a.notifyName;
  }
  return {
    key: typeof a.id === 'string' ? a.id : a.id._serialized,
    chat,
    chatName: Chat?.get?.(chat)?.formattedTitle,
    sender,
    t: a.t,
    type: a.type,
    text: media ? a.caption || undefined : body,
    thumb: media && body && body.length < 200_000 && body.startsWith('/9j/') ? body : undefined, // a base64 JPEG preview
    status: chat === STATUS_CHAT || undefined,
  };
}

/** A message by key: from memory, else from WhatsApp's database (needs the key as a string). */
async function lookup(Msg: Mod, key: Mod | string): Promise<Mod | undefined> {
  const str = keyString(key);
  const hit = Msg.get(key) ?? Msg.get(str) ?? Msg.getModelsArray().find((x: Mod) => typeof key !== 'string' && x.id?.id === key?.id);
  if (hit) return hit;
  try {
    return (await Msg.getMessagesById([str]))?.messages?.[0];
  } catch {
    return undefined;
  }
}

const isStatus = (msg: Mod) => [msg?.id?.remote, msg?.from, msg?.protocolMessageKey?.remote].some((x) => x && keyString(x) === STATUS_CHAT);

/** Where a bubble's content starts: notes and our buttons go first in it. */
function bubbleBox(row: HTMLElement): Element | null | undefined {
  return (
    row.querySelector('.copyable-text') ??
    row.querySelector('[data-pre-plain-text]')?.parentElement ??
    [...row.querySelectorAll('div')].find((el) => getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)')?.firstElementChild // media, deleted
  );
}

/** A small italic line at the top of a message bubble. */
function addNote(row: HTMLElement, cls: string, text: string) {
  const box = bubbleBox(row);
  if (!box) return;
  const note = document.createElement('div');
  note.className = cls;
  note.dir = 'auto';
  note.textContent = text;
  note.style.cssText = 'font-size:12px;opacity:.65;font-style:italic;margin-bottom:2px;white-space:pre-wrap;overflow-wrap:anywhere';
  box.prepend(note);
  return note;
}

/** Turn functions into no-ops that resolve, return the undo. Missing ones are skipped. */
function block(obj: Mod, keys: string[]): Undo {
  const undos = keys.filter((k) => typeof obj[k] === 'function').map((k) => patch(obj, k, () => () => Promise.resolve()));
  return () => undos.forEach((u) => u());
}

/** Set a constant, return the undo. */
function override(obj: Mod, key: string, value: unknown): Undo {
  const orig = obj[key];
  obj[key] = value;
  return () => {
    obj[key] = orig;
  };
}

/** Make `msg` render as a text message quoting the message `key` points at. */
function quoteAs(msg: Mod, key: Mod, body: string) {
  msg.type = 'chat';
  msg.body = body;
  msg.quotedStanzaID = key.id;
  msg.quotedParticipant = key.participant || msg.from;
  msg.quotedMsg = { type: 'chat' };
}

const RENDER = 'WAWebMessageProcessRenderable';

/** Put `btn` just before the element `before` matches (the open chat's Search by default). False (and `btn` removed) when there is none. */
function inHeader(btn: HTMLElement, before = '#main header button[aria-label="Search"], #main header [data-icon="search"]'): boolean {
  const search = document.querySelector(before);
  if (!search) return btn.remove(), false;
  let slot = search as Element;
  while (slot.parentElement && slot.parentElement.children.length === 1 && slot.parentElement.tagName !== 'HEADER') slot = slot.parentElement;
  // Already in the run of our buttons in front of it: leave it, or two buttons swap places forever.
  let next = btn.nextElementSibling;
  while (next?.classList.contains('wwe-head-btn')) next = next.nextElementSibling;
  if (next !== slot) slot.before(btn);
  return true;
}

/** Round header button, styled like WhatsApp's own; `cls` names it for the undo. */
function headerButton(cls: string, svg: string): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `wwe-head-btn ${cls}`;
  btn.innerHTML = svg;
  return btn;
}
const HEAD_BTN_CSS = `.wwe-head-btn{width:40px;height:40px;border:0;border-radius:50%;background:none;color:inherit;opacity:.75;cursor:pointer;display:flex;align-items:center;justify-content:center}
.wwe-head-btn:hover{background:rgba(127,127,127,.15)}`;

/** The big photo or video of WhatsApp's media or status viewer: a decrypted blob: URL, outside the chat. */
function viewerMedia(): HTMLImageElement | HTMLVideoElement | null {
  return (
    [...document.querySelectorAll<HTMLImageElement | HTMLVideoElement>('video, img')].find(
      (el) => (el.currentSrc || el.src || '').startsWith('blob:') && !el.closest('#main, #pane-side, #side') && el.getBoundingClientRect().height > innerHeight * 0.4,
    ) ?? null
  );
}

// Media is stored encrypted on WhatsApp's media servers. The message carries the path and the key:
// HKDF-SHA256 turns the key into an IV, an AES key and a MAC key; the file is AES-CBC data plus a
// 10-byte HMAC (WhatsApp's media scheme, checked live Dec 2026). Old media is deleted from the
// servers (403); WhatsApp Web then has only what it cached, so it is reported as unavailable.
const MEDIA_INFO: Record<string, string> = {
  image: 'WhatsApp Image Keys', sticker: 'WhatsApp Image Keys', video: 'WhatsApp Video Keys', gif: 'WhatsApp Video Keys',
  ptt: 'WhatsApp Audio Keys', audio: 'WhatsApp Audio Keys', document: 'WhatsApp Document Keys',
};
const hasMedia = (msg: Mod) => !!(MEDIA_INFO[msg?.type] && msg.mediaKey && msg.directPath);
async function mediaBytes(msg: Mod): Promise<Uint8Array<ArrayBuffer>> {
  const res = await fetch(`https://mmg.whatsapp.net${msg.directPath}`);
  if (!res.ok) throw new Error(res.status === 403 || res.status === 404 ? 'no longer on WhatsApp\'s servers' : `HTTP ${res.status}`);
  const file = new Uint8Array(await res.arrayBuffer());
  const raw = Uint8Array.from(atob(msg.mediaKey), (c) => c.charCodeAt(0));
  const base = await crypto.subtle.importKey('raw', raw, 'HKDF', false, ['deriveBits']);
  const keys = new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: new TextEncoder().encode(MEDIA_INFO[msg.type]) }, base, 112 * 8));
  const iv = keys.slice(0, 16);
  const data = file.slice(0, -10);
  const mac = await crypto.subtle.importKey('raw', keys.slice(48, 80), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', mac, new Uint8Array([...iv, ...data])));
  if (sig.slice(0, 10).some((b, i) => b !== file[file.length - 10 + i])) throw new Error('damaged download');
  const aes = await crypto.subtle.importKey('raw', keys.slice(16, 48), 'AES-CBC', false, ['decrypt']);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-CBC', iv }, aes, data));
}

const triedFiles = new Set<string>();
/** Keep a message's media file for good, one try per page load. Best effort: old media is gone from WhatsApp's servers. */
export function keepFile(msg: Mod | undefined) {
  const id: string | undefined = msg?.id?.id;
  if (!id || !hasMedia(msg!) || getSaved(id)?.file || triedFiles.has(id) || msg!.size > MAX_FILE) return;
  triedFiles.add(id);
  void mediaBytes(msg!).then(
    (bytes) => bytes.byteLength <= MAX_FILE && putFile(id, String(msg!.mimetype || 'application/octet-stream'), bytes),
    (e: Error) => console.warn('[WWE] could not keep media of', id, e.message),
  );
}

/** Save `blob` as a download named `name`. */
function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** The chat's loaded messages worth exporting, oldest first. */
const exportable = (chat: Mod) =>
  ((chat.msgs?.getModelsArray?.() ?? []) as Mod[]).filter((x) => x?.t && !x.isNotification && x.type !== 'e2e_notification' && x.type !== 'notification_template').sort((a, b) => a.t - b.t);

/** A small menu or panel under `anchor`; closes on Escape or a click outside. Returns the close function. */
function popover(anchor: HTMLElement, content: HTMLElement): () => void {
  document.querySelector('.wwe-pop')?.dispatchEvent(new Event('wwe-close'));
  const dark = isDark();
  const pop = document.createElement('div');
  pop.className = 'wwe-pop';
  pop.style.cssText = `position:fixed;z-index:10000;min-width:220px;padding:6px;border-radius:12px;box-shadow:0 8px 28px rgba(0,0,0,.35);font:14px system-ui,sans-serif;background:${dark ? '#233138' : '#fff'};color:${dark ? '#e9edef' : '#111b21'}`;
  pop.append(content);
  document.body.append(pop);
  const r = anchor.getBoundingClientRect();
  pop.style.top = `${r.bottom + 6}px`;
  pop.style.left = `${Math.max(8, Math.min(innerWidth - pop.offsetWidth - 8, r.right - pop.offsetWidth))}px`;
  const close = () => {
    pop.remove();
    removeEventListener('pointerdown', outside, true);
    removeEventListener('keydown', esc, true);
  };
  const outside = (e: Event) => !pop.contains(e.target as Node) && !anchor.contains(e.target as Node) && close();
  const esc = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), close());
  addEventListener('pointerdown', outside, true);
  addEventListener('keydown', esc, true);
  pop.addEventListener('wwe-close', close);
  return close;
}
const isDark = () => document.body.classList.contains('dark') || matchMedia('(prefers-color-scheme: dark)').matches;

/** The saved-messages panel, in WhatsApp's colors; cards come from shared/saved-view (`sv-` classes). */
const PANEL_CSS = `.wwe-panel{--bg:#fff;--card:#f0f2f5;--line:rgba(0,0,0,.08);--text:#111b21;--muted:#667781;--bad:#d93025;position:fixed;z-index:9999;display:flex;flex-direction:column;background:var(--bg);color:var(--text);box-shadow:0 0 24px rgba(0,0,0,.25);font:14px/1.45 system-ui,sans-serif}
.wwe-panel.wwe-dark{--bg:#111b21;--card:#202c33;--line:rgba(255,255,255,.1);--text:#e9edef;--muted:#8696a0;--bad:#f15c6d}
.wwe-panel header{display:flex;align-items:center;padding:16px;font-size:16px}
.wwe-panel header b{flex:1;font-weight:600}
.wwe-panel-x{border:0;background:none;color:inherit;font-size:16px;cursor:pointer;opacity:.7;padding:4px 8px;border-radius:50%}
.wwe-panel-x:hover{background:var(--line)}
.wwe-panel-tools{display:flex;gap:8px;padding:0 16px 10px}
.wwe-panel input,.wwe-panel select{font:inherit;padding:6px 10px;border-radius:8px;border:1px solid var(--line);background:var(--card);color:inherit;outline:none}
.wwe-panel input{flex:1;min-width:0}
.wwe-panel-list{flex:1;overflow:auto;padding:0 16px 16px}
.wwe-panel-empty{color:var(--muted);text-align:center;padding:24px 8px}
.wwe-panel .sv-chat h2{font-size:13px;font-weight:600;margin:12px 0 6px;color:var(--muted)}
.wwe-panel .sv-msg{background:var(--card);border-radius:10px;padding:8px 12px;margin-bottom:8px}
.wwe-panel .sv-meta{display:flex;gap:6px;flex-wrap:wrap;font-size:12px;color:var(--muted);margin-bottom:4px}
.wwe-panel .sv-tag{padding:0 6px;border-radius:6px;background:var(--line)}
.wwe-panel .sv-deleted{color:var(--bad)}
.wwe-panel .sv-text{white-space:pre-wrap;overflow-wrap:anywhere}
.wwe-panel .sv-media{display:block;max-width:100%;max-height:260px;border-radius:8px;margin:6px 0}
.wwe-panel audio.sv-media{width:100%}
.wwe-panel .sv-link{font-size:12px;color:#00a884}
.wwe-panel .sv-edits{margin:4px 0 0;padding-left:18px;color:var(--muted);font-size:13px}
.wwe-panel .sv-open{display:block;margin-top:6px;padding:4px 12px;border:0;border-radius:14px;background:#00a884;color:#111b21;font:600 12.5px system-ui,sans-serif;cursor:pointer}`;

const POP_ITEM = 'display:block;width:100%;padding:9px 12px;border:0;border-radius:8px;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer';

/** Add a <style> to the page, return the undo. */
function addStyle(css: string): Undo {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);
  return () => style.remove();
}

export const FEATURES: Feature[] = [
  {
    // Deletes for everyone reach WhatsApp Web two ways (checked live, Dec 2026):
    // 1. Someone else's delete (or an admin's) arrives as a renderable message whose subtype says
    //    "delete message X". Turn it into an ordinary message quoting X, so X stays and a note says so.
    //    A deleted status is dropped instead, so the status simply stays.
    // 2. A delete made on another of your own devices (and some admin deletes) goes straight to the
    //    database step. Drop it there, so X is never touched (media included, survives reloads).
    //    Deletes made on this tab pass: `revoke` runs first for them.
    // Either way X is copied into the extension's storage, so it outlives WhatsApp's own copy.
    key: 'keepDeleted',
    needs: { [RENDER]: 'processRenderableMessages', [REVOKE_DB]: 'processRevokeMsgsAndGetCleanupEligibleKeys', WAWebRevokeMsgAction: 'revoke', WAWebCollections: 'Msg' },
    enable: (m) => {
      const { Msg, Chat } = m.WAWebCollections;
      const local = new Set<string>();
      const keep = (key: Mod, subtype: string, at?: number) => {
        if (!key?.id) return;
        void lookup(Msg, key).then((orig) => {
          putSaved({
            ...snapshot(orig, Chat),
            id: key.id,
            ...(keyString(key.remote) === STATUS_CHAT && { status: true }),
            deleted: { by: subtype === 'admin_revoke' ? 'admin' : 'sender', at: at || now() },
          });
          keepFile(orig);
        });
      };
      const undos = [
        patch(m[RENDER], 'processRenderableMessages', (orig) =>
          function (this: unknown, ...args: any[]) {
            const list: Mod[] = Array.isArray(args[0]) ? args[0] : [];
            const drop = new Set<Mod>();
            for (const msg of list) {
              if (!REVOKE_SUBTYPES.includes(msg?.subtype) || !msg.protocolMessageKey) continue;
              keep(msg.protocolMessageKey, msg.subtype, msg.t);
              if (isStatus(msg)) {
                drop.add(msg);
                continue;
              }
              quoteAs(msg, msg.protocolMessageKey, msg.subtype === 'admin_revoke' ? '🚫 An admin deleted this message' : '🚫 This message was deleted');
              delete msg.protocolMessageKey;
              delete msg.subtype;
            }
            if (drop.size) args[0] = list.filter((x) => !drop.has(x));
            return orig.apply(this, args);
          },
        ),
        patch(m.WAWebRevokeMsgAction, 'revoke', (orig) =>
          function (this: unknown, ...args: any[]) {
            const key = args[1]?.msgKey ?? args[0]?.id;
            if (key) local.add(keyString(key));
            return orig.apply(this, args);
          },
        ),
        ...REVOKE_DB_FNS.filter((fn) => typeof m[REVOKE_DB][fn] === 'function').map((fn) =>
          patch(m[REVOKE_DB], fn, (orig) =>
            function (this: unknown, ...args: any[]) {
              if (Array.isArray(args[0])) {
                args[0] = args[0].filter((r: Mod) => {
                  if (!REVOKE_SUBTYPES.includes(r?.subtype) || !r.revokeMsgKey) return true;
                  if (local.delete(keyString(r.revokeMsgKey))) return true; // deleted on this tab
                  keep(r.revokeMsgKey, r.subtype, r.revokeTimestamp);
                  return false;
                });
              }
              return orig.apply(this, args);
            },
          ),
        ),
        // The note. Where WhatsApp no longer has the message (it was gone before this ran, or after a
        // relink), show what it said from storage.
        watchRows((row, id) => {
          const saved = getSaved(id);
          if (!saved?.deleted || row.querySelector('.wwe-deleted')) return;
          const model = modelFor(Chat, id);
          const gone = !model || model.type === 'revoked';
          const head = saved.deleted.by === 'admin' ? '🚫 An admin deleted this for everyone' : '🚫 Deleted for everyone';
          const note = addNote(row, 'wwe-deleted', gone && saved.text ? `${head}. It said:\n${saved.text}` : head);
          if (!note || !gone) return;
          const show = (media: HTMLElement) => {
            media.style.cssText = 'display:block;max-width:100%;max-height:320px;border-radius:6px;margin-top:4px';
            note.append(media);
          };
          if (saved.file) void getFile(id).then((blob) => blob && note.isConnected && show(mediaEl(blob)));
          else if (saved.thumb) show(Object.assign(document.createElement('img'), { src: `data:image/jpeg;base64,${saved.thumb}`, alt: 'Deleted media preview' }));
        }, '.wwe-deleted'),
      ];
      return () => undos.forEach((u) => u());
    },
  },
  {
    // Edits arrive as protocol messages that overwrite the original. Let WhatsApp apply them (an
    // edit is never lost), but save the text they replace first, and show every version on the bubble.
    // (Rendering the edit as a new reply, as WhatsApp-Web-Plus did, needs stanza and writer
    // context the edit handler no longer has, Dec 2026.) An original not in memory is read from
    // WhatsApp's database before the edit is allowed to overwrite it.
    key: 'keepEdited',
    needs: { WAWebDBProcessEditProtocolMsgs: 'processEditProtocolMsgs', WAWebCollections: 'Msg' },
    enable: (m) => {
      const { Msg, Chat } = m.WAWebCollections;
      const remember = (orig: Mod | undefined, id: unknown, text: unknown, next: unknown, at: unknown) => {
        if (typeof id !== 'string' || typeof text !== 'string' || !text || text === next) return;
        putSaved({ ...snapshot(orig, Chat), id, text: typeof next === 'string' ? next : undefined, edits: [{ text, at: typeof at === 'number' ? at : now() }] });
      };
      const fromEdit = (edit: Mod, orig: Mod | undefined) => {
        const o = orig?.attributes ?? orig;
        remember(orig, edit?.protocolMessageKey?.id, o?.body ?? o?.caption, edit?.body ?? edit?.caption, edit?.t);
      };
      const undos = [
        // Edits from other people.
        patch(m.WAWebDBProcessEditProtocolMsgs, 'processEditProtocolMsgs', (orig) =>
          function (this: unknown, ...args: any[]) {
            const waits: Promise<void>[] = [];
            for (const edit of Array.isArray(args[0]) ? args[0] : []) {
              const key = edit?.protocolMessageKey;
              if (!key) continue;
              const inMemory = Msg.get(key) ?? Msg.getModelsArray().find((x: Mod) => x.id?.id === key.id);
              if (inMemory) fromEdit(edit, inMemory);
              else waits.push(Promise.race([lookup(Msg, key), new Promise<undefined>((r) => setTimeout(r, 1500))]).then((o) => fromEdit(edit, o), () => {}));
            }
            return waits.length ? Promise.all(waits).then(() => orig.apply(this, args)) : orig.apply(this, args);
          },
        ),
        // Edits from your other devices: items carry the stored message as `parentMsg` (Dec 2026).
        ...(typeof m.WAWebDBProcessEditProtocolMsgs.updateMessageEditsLocally === 'function'
          ? [
              patch(m.WAWebDBProcessEditProtocolMsgs, 'updateMessageEditsLocally', (orig) =>
                function (this: unknown, ...args: any[]) {
                  for (const item of Array.isArray(args[0]) ? args[0] : []) {
                    try {
                      const p = item?.parentMsg;
                      const q = item?.protocolMsg;
                      remember(p, p?.id?.id, p?.body ?? p?.caption, q?.body ?? q?.caption, q?.t);
                    } catch (e) {
                      console.warn('[WWE] could not save original text', e);
                    }
                  }
                  return orig.apply(this, args);
                },
              ),
            ]
          : []),
      ];
      const unwatch = watchRows((row, id) => {
        const versions = getSaved(id)?.edits?.map((e) => e.text);
        if (!versions?.length) return;
        // Redraw when another edit arrived since the note was drawn.
        const old = row.querySelector<HTMLElement>('.wwe-original');
        if (old?.dataset.count === String(versions.length)) return;
        old?.remove();
        addNote(row, 'wwe-original', editHistory(versions))?.setAttribute('data-count', String(versions.length));
      }, '.wwe-original');
      return () => {
        undos.forEach((u) => u());
        unwatch();
      };
    },
  },
  {
    // Device label in front of each message time. Done on the DOM, not by patching a component:
    // WhatsApp renders message times through several components (Dec 2026), but every message row
    // carries its ID in `data-id`, and every time sits in a leaf span (twice: a hidden spacer copy
    // reserves the width, so the label goes into both and text never runs under it).
    key: 'senderDevice',
    needs: {},
    enable: () => {
      // WhatsApp puts buttons beside the bubble, where the icon sits: Forward next to media, React on
      // hover (added to the DOM then). Push the icon past however many are there, 32px each.
      const style = document.createElement('style');
      style.textContent = `.wwe-device{position:absolute;top:50%;transform:translateY(-50%);color:#8696a0;opacity:.8;display:flex;transition:left .12s,right .12s}`;
      document.head.append(style);
      const bubbles = new WeakMap<HTMLElement, Element>();
      const place = (icon: HTMLElement) => {
        const bubble = bubbles.get(icon);
        const n = [...icon.parentElement!.querySelectorAll('[role=button],button')].filter((b) => !bubble?.contains(b)).length;
        icon.style[icon.classList.contains('wwe-mine') ? 'left' : 'right'] = `${-22 - 32 * n}px`;
      };
      const unwatch = watchRows((row, id) => {
        const device = deviceFromMsgId(id);
        const existing = row.querySelector<HTMLElement>('.wwe-device');
        if (existing) return place(existing);
        if (!device) return;
        // The bubble is the first element with a background; its parent is positioned and as wide
        // as the bubble, so the icon can hang just outside it: left of ours, right of theirs.
        const bubble = [...row.querySelectorAll('div')].find((el) => getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)');
        const host = bubble?.parentElement;
        if (!bubble || !host) return;
        const r = row.getBoundingClientRect();
        const b = bubble.getBoundingClientRect();
        const mine = b.left + b.width / 2 > r.left + r.width / 2;
        if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
        const icon = document.createElement('span');
        icon.className = `wwe-device ${mine ? 'wwe-mine' : 'wwe-theirs'}`;
        icon.title = `Sent from ${device}`;
        icon.setAttribute('role', 'img');
        icon.setAttribute('aria-label', `Sent from ${device}`);
        icon.innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="${DEVICE_ICON[device]}"/></svg>`;
        host.append(icon);
        bubbles.set(icon, bubble);
        place(icon);
      }, '.wwe-device');
      return () => {
        unwatch();
        style.remove();
      };
    },
  },
  {
    // Date and time to the second at the top of each bubble. On hover over your own message, the
    // delivered and read times from WhatsApp's message info, fetched once per message (cached 30s).
    key: 'exactTime',
    needs: { WAWebCollections: 'MsgInfo' },
    enable: (m) => {
      const { Chat, MsgInfo } = m.WAWebCollections;
      const full = (t: number) => new Date(t * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'medium' });
      const clock = (t: number) => new Date(t * 1000).toLocaleTimeString(undefined, { timeStyle: 'medium' });
      const times = (c: Mod) => ((c?.getModelsArray?.() ?? c ?? []) as Mod[]).map((x) => x.t).filter(Number.isFinite).sort((a, b) => a - b);
      const cache = new Map<string, Promise<string>>();
      const receipts = async (model: Mod) => {
        const info = await MsgInfo.find(model.id);
        const group = keyString(model.id.remote).endsWith('@g.us');
        const part = (label: string, ts: number[]) => (!ts.length ? '' : group ? `${label} by ${ts.length}, last ${clock(ts[ts.length - 1])}` : `${label} ${clock(ts[0])}`);
        return [part('Delivered', times(info?.delivery)), part('Read', times(info?.read)), part('Played', times(info?.played))].filter(Boolean).join(' · ');
      };
      const abort = new AbortController();
      const unwatch = watchRows((row, id) => {
        if (row.querySelector('.wwe-time')) return;
        const model = modelFor(Chat, id);
        if (!model?.t) return;
        const note = addNote(row, 'wwe-time', full(model.t));
        if (!note) return;
        note.style.fontStyle = 'normal';
        if (!model.id?.fromMe) return;
        // Only after resting on the message, so moving the mouse across a chat fetches nothing.
        let wait: ReturnType<typeof setTimeout> | undefined;
        row.addEventListener('mouseleave', () => clearTimeout(wait), { signal: abort.signal });
        row.addEventListener(
          'mouseenter',
          () => {
            clearTimeout(wait);
            wait = setTimeout(() => {
              let p = cache.get(id);
              if (!p) {
                cache.set(id, (p = receipts(model).catch(() => '')));
                setTimeout(() => cache.delete(id), 30_000);
              }
              void p.then((r) => r && note.isConnected && (note.textContent = `${full(model.t)}\n${r}`));
            }, 600);
          },
          { signal: abort.signal },
        );
      }, '.wwe-time');
      return () => {
        abort.abort();
        unwatch();
      };
    },
  },
  {
    // A Save button over the big photo or video of the status viewer (and of the photo viewer).
    // The shown media is a decrypted blob: URL, so a plain download link saves it.
    key: 'saveStatus',
    needs: {},
    enable: () => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wwe-save';
      btn.textContent = '⬇ Save';
      btn.title = 'Save to your computer';
      btn.style.cssText = 'position:fixed;z-index:10000;padding:6px 14px;border:0;border-radius:16px;background:rgba(0,0,0,.6);color:#fff;font:600 13px system-ui,sans-serif;cursor:pointer';
      let media: HTMLImageElement | HTMLVideoElement | null = null;
      // The viewer reacts to taps (pause, next): keep ours to the button.
      for (const t of ['pointerdown', 'mousedown', 'click']) btn.addEventListener(t, (e) => e.stopPropagation());
      btn.addEventListener('click', () => {
        if (!media) return;
        const a = document.createElement('a');
        a.href = media.currentSrc || media.src;
        a.download = `whatsapp-${new Date().toISOString().replace(/[:.]/g, '-')}.${media instanceof HTMLVideoElement ? 'mp4' : 'jpg'}`;
        a.click();
      });
      const stop = onDom(() => {
        media = viewerMedia();
        if (!media) return btn.remove();
        const r = media.getBoundingClientRect();
        btn.style.top = `${Math.max(8, r.bottom - 48)}px`;
        btn.style.left = `${Math.max(8, r.right - 96)}px`;
        if (!btn.isConnected) document.body.append(btn);
      }, ['src']);
      return () => {
        stop();
        btn.remove();
      };
    },
  },
  {
    // WhatsApp sends view-once media to your phone only; WhatsApp Web gets a placeholder
    // ("view_once_unavailable_fanout"). WhatsApp Web already asks the phone to resend placeholders it
    // can't read ("Waiting for this message") and skips just this subtype (checked live, Dec 2026).
    // Ask for these too: the phone answers with the message as an ordinary photo, video or voice message, which
    // WhatsApp Web then shows and stores like any other. Nothing about WhatsApp's own handling is
    // patched: an earlier version that patched getIsViewOnce logged users out.
    key: 'keepViewOnce',
    needs: { WAWebSendNonMessageDataRequest: 'sendPeerDataOperationRequest', 'WAWebProtobufsE2E.pb': 'Message$PeerDataOperationRequestType', WAWebCollections: 'Msg', WAWebSocketModel: 'Socket' },
    enable: (m) => {
      const { Msg, Chat } = m.WAWebCollections;
      const { Socket } = m.WAWebSocketModel;
      const RESEND = m['WAWebProtobufsE2E.pb'].Message$PeerDataOperationRequestType.PLACEHOLDER_MESSAGE_RESEND;
      const MAX_AGE = 14 * 24 * 3600; // the phone's resend window (WhatsApp's own limit, Dec 2026)
      const BATCH = 32; // keys per request, as WhatsApp sends them
      const TRIES = 4; // a request sent while still connecting, or that the phone misses, gets no answer
      const RETRY_MS = 20_000;
      const asked = new Map<string, number>(); // message ID: requests sent
      const timers = new Set<ReturnType<typeof setTimeout>>();
      const later = (fn: () => void, ms: number) => {
        const t = setTimeout(() => (timers.delete(t), fn()), ms);
        timers.add(t);
      };
      let queue: Mod[] = [];
      let queued = false;
      const flushAsks = () => {
        queued = false;
        if (Socket?.state !== 'CONNECTED') return void ((queued = true), later(flushAsks, 2000));
        const keys = queue.splice(0);
        for (let i = 0; i < keys.length; i += BATCH) {
          try {
            void Promise.resolve(m.WAWebSendNonMessageDataRequest.sendPeerDataOperationRequest(RESEND, { msgKeys: keys.slice(i, i + BATCH) })).catch((e: unknown) => console.warn('[WWE] view-once resend failed', e));
          } catch (e) {
            console.warn('[WWE] view-once resend failed', e);
          }
        }
        // Keep the ones the phone sent, ask again for the ones still waiting.
        later(() => keys.forEach((key) => {
          const msg = Msg.get(key);
          if (msg && msg.type !== 'ciphertext') opened(msg);
          else ask(msg ?? key);
        }), RETRY_MS);
      };
      const ask = (msg: Mod) => {
        const a = msg?.attributes ?? msg;
        const tries = asked.get(a?.id?.id) ?? 0;
        if (a?.subtype !== 'view_once_unavailable_fanout' || tries >= TRIES) return;
        asked.set(a.id.id, tries + 1);
        queue.push(msg.id ?? a.id);
        if (!queued) (queued = true), later(flushAsks, 1500); // placeholders arrive in bursts (a chat loading)
      };
      // The phone's answer replaces the placeholder: keep its details and file in Saved messages.
      const opened = (msg: Mod) => {
        if (!getSaved(msg.id.id)?.viewOnce) putSaved({ ...snapshot(msg, Chat), id: msg.id.id, viewOnce: true });
        keepFile(msg);
      };
      const consider = (msg: Mod) => {
        const a = msg?.attributes ?? msg;
        if (a?.subtype !== 'view_once_unavailable_fanout' || a.id?.fromMe || !a.id?.id || asked.has(a.id.id)) return;
        if (a.t && now() - a.t > MAX_AGE) return;
        ask(msg);
      };
      Msg.getModelsArray().forEach(consider);
      const onAdd = (msg: Mod) => consider(msg);
      Msg.on('add', onAdd);

      // Mark the opened ones.
      const unwatch = watchRows((row, id) => {
        const model = asked.has(id) ? modelFor(Chat, id) : undefined;
        if (model && model.type !== 'ciphertext') opened(model);
        if (!getSaved(id)?.viewOnce || row.querySelector('.wwe-vo-note')) return;
        addNote(row, 'wwe-vo-note', '👁 View once, opened here by WhatsApp-Web-Enhanced');
      }, '.wwe-vo-note');
      return () => {
        Msg.off('add', onAdd);
        timers.forEach(clearTimeout);
        timers.clear();
        queued = false;
        queue = [];
        unwatch();
      };
    },
  },
  {
    // The pin limit for chats is 3, 20 for paid and business accounts; channels keep their own (Dec 2026).
    key: 'pinMore',
    needs: { WAWebChatPinBridge: 'getPinLimit', WAWebPinChatLimits: 'MAX_PINNED_CHATS_PREMIUM' },
    enable: (m) =>
      patch(m.WAWebChatPinBridge, 'getPinLimit', (orig) =>
        function (this: unknown, ...args: any[]) {
          const limit = orig.apply(this, args);
          return args[0]?.isNewsletter?.() ? limit : Math.max(Number(limit) || 0, m.WAWebPinChatLimits.MAX_PINNED_CHATS_PREMIUM);
        },
      ),
  },
  {
    // A download button in the chat header: the messages WhatsApp has loaded for the open chat, as text.
    key: 'exportChat',
    needs: { WAWebCollections: 'Chat' },
    enable: (m) => {
      const { Chat } = m.WAWebCollections;
      const unstyle = addStyle(HEAD_BTN_CSS);
      const btn = headerButton(
        'wwe-export',
        '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/></svg>',
      );
      btn.title = btn.ariaLabel = 'Export chat';
      let busy = false;
      const title = (chat: Mod) => chat.formattedTitle || keyString(chat.id).split('@')[0];
      const textOnly = () => {
        const chat = Chat.getActive();
        if (!chat) return;
        const lines = exportable(chat).map((x) => {
          const shot = snapshot(x);
          return chatLine({ ...shot, text: shot.text ?? (x.type === 'revoked' ? '🚫 Deleted' : undefined) });
        });
        saveBlob(new Blob([`${title(chat)}\n${lines.length} messages\n\n${lines.join('\n')}\n`], { type: 'text/plain;charset=utf-8' }), exportName(title(chat)));
      };
      // The text plus each photo, video, voice message and document, downloaded and decrypted one by one.
      const withMedia = async () => {
        const chat = Chat.getActive();
        if (!chat || busy) return;
        busy = true;
        const msgs = exportable(chat);
        const media = msgs.filter(hasMedia);
        const files: { name: string; data: Uint8Array }[] = [];
        const missing: string[] = [];
        const names = new Map<Mod, string>();
        let done = 0;
        try {
          for (const x of media) {
            btn.title = `Exporting media ${++done} of ${media.length}…`;
            btn.style.opacity = '1';
            const name = `media/${mediaName(x, done)}`;
            try {
              files.push({ name, data: await mediaBytes(x) });
              names.set(x, name);
            } catch (e) {
              missing.push(`${name}: ${(e as Error).message}`);
            }
          }
          const lines = msgs.map((x) => {
            const shot = snapshot(x);
            const file = names.get(x);
            const tag = file ? ` <attached: ${file}>` : hasMedia(x) ? ' <media not available>' : '';
            return chatLine({ ...shot, text: (shot.text ?? (x.type === 'revoked' ? '🚫 Deleted' : '')) + tag });
          });
          const head = `${title(chat)}\n${lines.length} messages, ${files.length} of ${media.length} media files\n`;
          const gone = missing.length ? `\nMedia not included:\n${missing.join('\n')}\n` : '';
          files.unshift({ name: 'chat.txt', data: new TextEncoder().encode(`${head}\n${lines.join('\n')}\n${gone}`) });
          saveBlob(new Blob([zip(files)], { type: 'application/zip' }), exportName(title(chat), new Date(), 'zip'));
        } finally {
          busy = false;
          btn.title = 'Export chat';
          btn.style.opacity = '';
        }
      };
      btn.addEventListener('click', () => {
        if (busy) return;
        const menu = document.createElement('div');
        const item = (label: string, run: () => void) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = label;
          b.style.cssText = POP_ITEM;
          b.onmouseenter = () => (b.style.background = 'rgba(127,127,127,.15)');
          b.onmouseleave = () => (b.style.background = 'none');
          b.addEventListener('click', () => (close(), run()));
          menu.append(b);
        };
        item('Text only (.txt)', textOnly);
        item('With photos, videos and voice (.zip)', () => void withMedia());
        const close = popover(btn, menu);
      });
      const stop = onDom(() => inHeader(btn));
      return () => {
        stop();
        btn.remove();
        unstyle();
      };
    },
  },
  {
    // A button in the chat list header: type a phone number with country code, and its chat opens,
    // without saving the number as a contact.
    key: 'messageNumber',
    needs: { WAWebWidFactory: 'createWid', WAWebQueryExistsJob: 'queryWidExists', WAWebFindChatAction: 'findOrCreateLatestChat', WAWebCmd: 'Cmd' },
    enable: (m) => {
      const unstyle = addStyle(HEAD_BTN_CSS);
      const btn = headerButton(
        'wwe-number',
        '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h3l1.5 4-2 1.3a10 10 0 0 0 4.2 4.2L13 11.5l4 1.5v3a2 2 0 0 1-2 2A13 13 0 0 1 3 6a2 2 0 0 1 2-2Z"/><path d="M15 4h6M18 1v6"/></svg>',
      );
      btn.title = btn.ariaLabel = 'Message a number';
      const open = async (typed: string): Promise<string | null> => {
        const digits = phoneDigits(typed);
        if (!digits) return 'Type the full number with country code, like +1 555 010 0199.';
        let wid: Mod;
        try {
          wid = m.WAWebWidFactory.createWid(`${digits}@c.us`);
        } catch {
          return 'That number isn’t valid.';
        }
        const found = await m.WAWebQueryExistsJob.queryWidExists(wid);
        if (!found?.wid) return 'This number isn’t on WhatsApp.';
        const res = await m.WAWebFindChatAction.findOrCreateLatestChat(found.wid);
        await m.WAWebCmd.Cmd.openChatBottom({ chat: res?.chat ?? res });
        return null;
      };
      btn.addEventListener('click', () => {
        const form = document.createElement('form');
        form.style.cssText = 'display:flex;flex-direction:column;gap:8px;padding:8px;width:260px';
        form.innerHTML = '<b style="font-weight:600">Message a number</b><input type="tel" autocomplete="off" placeholder="+1 555 010 0199" style="padding:8px 10px;border:1px solid rgba(127,127,127,.4);border-radius:8px;background:transparent;color:inherit;font:inherit"><span class="wwe-number-err" style="font-size:12.5px;color:#f15c6d" hidden></span><button type="submit" style="padding:8px;border:0;border-radius:18px;background:#00a884;color:#111b21;font:600 14px system-ui,sans-serif;cursor:pointer">Open chat</button>';
        const input = form.querySelector('input')!;
        const err = form.querySelector<HTMLElement>('.wwe-number-err')!;
        const submit = form.querySelector('button')!;
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          submit.disabled = true;
          try {
            const problem = await open(input.value);
            if (!problem) return close();
            err.textContent = problem;
          } catch (x) {
            console.warn('[WWE] open chat failed', x);
            err.textContent = 'Couldn’t open that chat.';
          }
          err.hidden = false;
          submit.disabled = false;
        });
        const close = popover(btn, form);
        input.focus();
      });
      const stop = onDom(() => inHeader(btn, '#side header [aria-label="New chat"], header [aria-label="New chat"]'));
      return () => {
        stop();
        btn.remove();
        document.querySelector('.wwe-pop')?.dispatchEvent(new Event('wwe-close'));
        unstyle();
      };
    },
  },
  {
    // A button above the chat list opens the saved messages in a panel over it. "Open in chat" jumps
    // to the message, through WhatsApp's own search-result navigation (checked live, Dec 2026).
    key: 'savedPanel',
    needs: { WAWebCollections: 'Chat', WAWebCmd: 'Cmd', WAWebChatMessageSearch: 'getSearchContext' },
    enable: (m) => {
      const { Chat, Msg } = m.WAWebCollections;
      const unstyle = addStyle(HEAD_BTN_CSS + PANEL_CSS);
      const btn = headerButton(
        'wwe-saved-btn',
        '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true"><path d="M6 3.5h12v17l-6-4.2-6 4.2z"/></svg>',
      );
      btn.title = btn.ariaLabel = 'Saved messages';
      let close: (() => void) | undefined;

      const openAt = async (s: Saved) => {
        const chat = Chat.get(s.chat);
        if (!chat) return;
        const msg = s.key ? await lookup(Msg, s.key) : undefined;
        close?.();
        if (msg?.id) await m.WAWebCmd.Cmd.openChatAt({ chat, msgContext: m.WAWebChatMessageSearch.getSearchContext({ chat, msgKey: msg.id }) });
        else await m.WAWebCmd.Cmd.openChatBottom({ chat });
      };

      const show = () => {
        const panel = document.createElement('div');
        panel.className = `wwe-panel${isDark() ? ' wwe-dark' : ''}`;
        panel.setAttribute('role', 'dialog');
        panel.ariaLabel = 'Saved messages';
        panel.innerHTML = `<header><b>Saved messages</b><button type="button" class="wwe-panel-x" aria-label="Close">✕</button></header>
<div class="wwe-panel-tools"><input type="search" placeholder="Search" aria-label="Search saved messages"><select aria-label="Show">${Object.entries(SHOW_LABELS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
<div class="wwe-panel-list"></div>`;
        const q = panel.querySelector('input')!;
        const sel = panel.querySelector('select')!;
        const list = panel.querySelector<HTMLElement>('.wwe-panel-list')!;
        const render = () => {
          const top = list.scrollTop;
          const items = savedList(allSaved(), q.value, sel.value as Show, { file: (s) => getFile(s.id), open: (s) => void openAt(s) });
          if (items.length) list.replaceChildren(...items);
          else list.innerHTML = `<p class="wwe-panel-empty">${allSaved().length ? 'Nothing matches.' : 'Nothing saved yet. Deleted, edited and view-once messages show up here.'}</p>`;
          list.scrollTop = top;
        };
        let wait: ReturnType<typeof setTimeout> | undefined;
        const stopWatch = onSavedChange(() => (clearTimeout(wait), (wait = setTimeout(render, 300))));
        q.addEventListener('input', render);
        sel.addEventListener('change', render);
        const side = document.querySelector('#side')?.getBoundingClientRect();
        Object.assign(panel.style, side?.width ? { left: `${side.left}px`, top: `${side.top}px`, width: `${side.width}px`, height: `${side.height}px` } : { left: '0', top: '0', width: '400px', height: '100%' });
        document.body.append(panel);
        render();
        q.focus();
        const outside = (e: Event) => !panel.contains(e.target as Node) && !btn.contains(e.target as Node) && close?.();
        const esc = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), close?.());
        addEventListener('pointerdown', outside, true);
        addEventListener('keydown', esc, true);
        close = () => {
          close = undefined;
          clearTimeout(wait);
          stopWatch();
          removeEventListener('pointerdown', outside, true);
          removeEventListener('keydown', esc, true);
          panel.remove();
        };
        panel.querySelector('.wwe-panel-x')!.addEventListener('click', () => close?.());
      };
      btn.addEventListener('click', () => (close ? close() : show()));
      const stop = onDom(() => inHeader(btn, '#side header [aria-label="New chat"], header [aria-label="New chat"]'));
      return () => {
        close?.();
        stop();
        btn.remove();
        unstyle();
      };
    },
  },
  {
    // Blur what people around you could read; pointing at something shows it. Alt+B (main-world.ts) flips it.
    key: 'privacyBlur',
    needs: {},
    enable: () => {
      const blur = ['#pane-side [role=row]', '#pane-side [role=listitem]', '#main header', '#main [data-id]', '#main footer [contenteditable]'];
      return addStyle(`${blur.join(',')}{filter:blur(7px);transition:filter .15s ease}
${blur.map((s) => `${s}:hover`).join(',')},#main footer [contenteditable]:focus{filter:none}`);
    },
  },
  {
    // A bell in the header of a one-to-one chat. For watched contacts, keep a presence subscription
    // (renewed every few minutes), notify when they come online and mark them in the chat list.
    key: 'onlineAlerts',
    needs: { WAWebContactPresenceBridge: 'subscribeUserPresence', WAWebCollections: 'Presence', WAWebWidFactory: 'createWid' },
    enable: (m) => {
      const { Presence, Chat } = m.WAWebCollections;
      const createWid = m.WAWebWidFactory.createWid;
      const style = document.createElement('style');
      style.textContent = `${HEAD_BTN_CSS}
.wwe-bell[aria-pressed=true]{color:#25d366;opacity:1}
.wwe-online{position:absolute;right:0;bottom:0;width:12px;height:12px;border-radius:50%;background:#25d366;border:2px solid #fff;box-sizing:border-box}
.wwe-toast{position:fixed;z-index:10000;left:50%;bottom:24px;transform:translateX(-50%);padding:10px 16px;border-radius:10px;background:#111b21;color:#fff;font:14px system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.3)}`;
      document.head.append(style);
      const nameOf = (id: string) => Chat.get(id)?.formattedTitle || id.split('@')[0];
      const toast = (text: string) => {
        const el = Object.assign(document.createElement('div'), { className: 'wwe-toast', textContent: text });
        el.setAttribute('role', 'status');
        document.body.append(el);
        setTimeout(() => el.remove(), 5000);
      };
      const notify = (id: string) => {
        const text = `${nameOf(id)} is online`;
        if (Notification.permission === 'granted') new Notification(text, { tag: `wwe-${id}` });
        else toast(text);
      };
      const subscribe = (id: string) => {
        try {
          void Promise.resolve(m.WAWebContactPresenceBridge.subscribeUserPresence(createWid(id))).catch(() => {});
        } catch (e) {
          console.warn('[WWE] could not subscribe to', id, e);
        }
      };
      // Online state per watched contact; unknown until WhatsApp has presence data, so loading never notifies.
      const online = new Map<string, boolean>();
      const tick = () => {
        for (const id of getWatched()) {
          const p = Presence.get(id);
          if (!p?.hasData) continue;
          const now = !!p.isOnline;
          if (now && online.get(id) === false) notify(id);
          online.set(id, now);
        }
      };
      const renew = () => getWatched().forEach(subscribe);
      const timers = [setInterval(tick, 5000), setInterval(renew, 4 * 60_000)];
      renew();

      const bell = headerButton('wwe-bell', '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M12 22a2 2 0 002-2h-4a2 2 0 002 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4a1.5 1.5 0 00-3 0v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z"/></svg>');
      bell.addEventListener('click', () => {
        const id = keyString(Chat.getActive()?.id);
        const list = getWatched();
        const on = !list.includes(id);
        setWatched(on ? [...list, id] : list.filter((x) => x !== id));
        if (on) {
          if (Notification.permission === 'default') void Notification.requestPermission();
          subscribe(id);
          online.delete(id);
        }
        sync();
      });
      const sync = () => {
        // The bell, next to Search, in one-to-one chats only.
        const chat = Chat.getActive();
        const id = chat ? keyString(chat.id) : '';
        if (!/@(c\.us|lid)$/.test(id)) bell.remove();
        else if (inHeader(bell)) {
          const watching = getWatched().includes(id);
          bell.setAttribute('aria-pressed', String(watching));
          bell.title = bell.ariaLabel = watching ? `Stop online alerts for ${nameOf(id)}` : `Alert me when ${nameOf(id)} comes online`;
        }
        // Green dots in the chat list, matched by chat title.
        const names = new Set(getWatched().filter((w) => online.get(w)).map(nameOf));
        for (const row of document.querySelectorAll<HTMLElement>('#pane-side [role=row]')) {
          const want = names.has(row.querySelector('span[title]')?.getAttribute('title') ?? '');
          const dot = row.querySelector('.wwe-online');
          if (want && !dot) row.querySelector('img')?.parentElement?.append(Object.assign(document.createElement('span'), { className: 'wwe-online', title: 'Online' }));
          else if (!want && dot) dot.remove();
        }
      };
      const stopDom = onDom(sync);
      timers.push(setInterval(sync, 5000));
      return () => {
        timers.forEach(clearInterval);
        stopDom();
        bell.remove();
        style.remove();
        document.querySelectorAll('.wwe-online, .wwe-toast').forEach((el) => el.remove());
      };
    },
  },
  {
    // "@admins" in a group: add every admin to the mention list before sending. (WhatsApp has its own @all for everyone.)
    key: 'mentionAll',
    needs: { WAWebSendMsgRecordAction: 'sendMsgRecord', WAWebGroupMsgSendUtils: 'getParticipantRecord', WAWebWidFactory: 'createWid' },
    enable: (m) =>
      patch(m.WAWebSendMsgRecordAction, 'sendMsgRecord', (orig) =>
        async function (this: unknown, ...args: any[]) {
          const msg = args[0];
          const groups = mentionGroups(msg?.body);
          const chat = msg?.id?.remote;
          if (groups.length && chat?.server === 'g.us') {
            try {
              const record = await m.WAWebGroupMsgSendUtils.getParticipantRecord(chat.toString());
              const have = new Set(serializedIds(msg.mentionedJidList));
              msg.mentionedJidList ??= [];
              for (const id of groups.flatMap((g) => serializedIds(record?.[g]))) {
                if (!have.has(id)) msg.mentionedJidList.push(m.WAWebWidFactory.createWid(id));
                have.add(id);
              }
            } catch (e) {
              console.warn('[WWE] could not expand @admins, sending as typed', e);
            }
          }
          return orig.apply(this, args);
        },
      ),
  },
  {
    // With read receipts off, WhatsApp still gets the contact's "read" receipt but doesn't show
    // it. Feed it to the receipt batcher as well, so our messages turn blue.
    key: 'hiddenReadTicks',
    needs: { WAWebHandleDirectChatReceipt: 'handleChatSimpleReceipt', WAWebMessageReceiptBatcher: 'receiptBatcher', WAWebAck: 'ACK' },
    enable: (m) =>
      patch(m.WAWebHandleDirectChatReceipt, 'handleChatSimpleReceipt', (orig) =>
        function (this: unknown, ...args: any[]) {
          const r = args[0];
          const READ = m.WAWebAck.ACK.READ;
          if (r?.ack === READ && (r.from?.server === 'c.us' || r.from?.server === 'lid') && Array.isArray(r.externalIds)) {
            try {
              m.WAWebMessageReceiptBatcher.receiptBatcher.acceptOtherReceipt({
                ack: READ,
                ts: r.ts,
                receiverId: r.from,
                msgKeys: ownMsgKeys(r.from._serialized, r.externalIds),
                isSender: false,
              });
            } catch (e) {
              console.warn('[WWE] could not apply read receipt', e);
            }
          }
          return orig.apply(this, args);
        },
      ),
  },
  {
    // Read receipts for chats (and for edits) are sent by one job; skip it. Messages still show as read here.
    key: 'noReadReceipts',
    needs: { WAWebSendReadReceiptJob: 'markChatRead' },
    enable: (m) => block(m.WAWebSendReadReceiptJob, ['markChatRead', 'markEditedMsgsRead']),
  },
  {
    key: 'noStatusSeen',
    needs: { WAWebSendReadReceiptJob: 'markStatusRead' },
    enable: (m) => block(m.WAWebSendReadReceiptJob, ['markStatusRead']),
  },
  {
    key: 'hideTyping',
    needs: { WAWebChatStateBridge: 'sendChatStateComposing' },
    enable: (m) => block(m.WAWebChatStateBridge, ['sendChatStateComposing', 'sendChatStateRecording']),
  },
  {
    // Never announce "available", and go unavailable right away. Blocked at both the action and the bridge below it.
    key: 'hideOnline',
    needs: { WAWebPresenceChatAction: 'sendPresenceAvailable', WAWebContactPresenceBridge: 'setPresenceAvailable' },
    enable: (m) => {
      const undo = [block(m.WAWebPresenceChatAction, ['sendPresenceAvailable']), block(m.WAWebContactPresenceBridge, ['setPresenceAvailable'])];
      try {
        void Promise.resolve(m.WAWebPresenceChatAction.sendPresenceUnavailable?.()).catch(() => {});
      } catch (e) {
        console.warn('[WWE] could not go offline', e);
      }
      return () => undo.forEach((u) => u());
    },
  },
  {
    key: 'unlimitedForward',
    needs: { WAWebServerPropConstants: 'MULTICAST_LIMIT_GLOBAL' },
    enable: (m) => override(m.WAWebServerPropConstants, 'MULTICAST_LIMIT_GLOBAL', Infinity),
  },
  {
    key: 'revokeAnytime',
    needs: { WAWebRevokeMsgConstants: 'REVOKE_WINDOW' },
    enable: (m) => override(m.WAWebRevokeMsgConstants, 'REVOKE_WINDOW', Infinity),
  },
];

