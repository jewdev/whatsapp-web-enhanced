// The features, each a patch on WhatsApp Web's own internal modules (reached through its global
// `require`). A feature names the modules it needs; if one is missing after a WhatsApp update,
// only that feature is disabled and the popup says so. Each `enable` returns its own undo.
//
// Module and export names were checked against live WhatsApp Web in Dec 2026.

import { chatLine, deviceFromMsgId, editHistory, exportName, mentionGroups, msgIdFromDataId, ownMsgKeys, REVOKE_SUBTYPES, serializedIds, type Device, type Saved } from '../shared/logic';
import { getMedia, getSaved, getWatched, keepMedia, putSaved, setWatched } from './store';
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

const keyString = (k: Mod) => String(k?._serialized ?? k);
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
async function lookup(Msg: Mod, key: Mod): Promise<Mod | undefined> {
  const str = keyString(key);
  const hit = Msg.get(key) ?? Msg.get(str) ?? Msg.getModelsArray().find((x: Mod) => x.id?.id === key?.id);
  if (hit) return hit;
  try {
    return (await Msg.getMessagesById([str]))?.messages?.[0];
  } catch {
    return undefined;
  }
}

const isStatus = (msg: Mod) => [msg?.id?.remote, msg?.from, msg?.protocolMessageKey?.remote].some((x) => x && keyString(x) === STATUS_CHAT);

/** A small italic line at the top of a message bubble. */
function addNote(row: HTMLElement, cls: string, text: string) {
  const box =
    row.querySelector('.copyable-text') ??
    row.querySelector('[data-pre-plain-text]')?.parentElement ??
    [...row.querySelectorAll('div')].find((el) => getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)')?.firstElementChild; // media, deleted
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

/** Put `btn` in the open chat's header, just before Search. False (and `btn` removed) when there is no such header. */
function inHeader(btn: HTMLElement): boolean {
  const search = document.querySelector('#main header button[aria-label="Search"], #main header [data-icon="search"]');
  if (!search) return btn.remove(), false;
  let slot = search as Element;
  while (slot.parentElement && slot.parentElement.children.length === 1 && slot.parentElement.tagName !== 'HEADER') slot = slot.parentElement;
  if (btn.nextElementSibling !== slot) slot.before(btn);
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
        void lookup(Msg, key).then((orig) =>
          putSaved({
            ...snapshot(orig, Chat),
            id: key.id,
            ...(keyString(key.remote) === STATUS_CHAT && { status: true }),
            deleted: { by: subtype === 'admin_revoke' ? 'admin' : 'sender', at: at || now() },
          }),
        );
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
          if (note && gone && saved.thumb) {
            const img = document.createElement('img');
            img.src = `data:image/jpeg;base64,${saved.thumb}`;
            img.alt = 'Deleted media preview';
            img.style.cssText = 'display:block;max-width:100%;border-radius:6px;margin-top:4px';
            note.append(img);
          }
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
    // A copy of each view-once photo or video you open. WhatsApp opens them through
    // Cmd.mediaViewerModal({ msg }) (checked live, Dec 2026); we only note which message that was and
    // call it unchanged. When the viewer shows its decrypted blob:, the bytes are copied into the
    // extension's storage. Nothing about the message itself is changed: an earlier version that
    // made WhatsApp treat view-once as ordinary media (patching getIsViewOnce) logged users out.
    key: 'keepViewOnce',
    needs: { WAWebCmd: 'Cmd', WAWebMsgGetters: 'getIsViewOnce', WAWebCollections: 'Msg' },
    enable: (m) => {
      const { Cmd } = m.WAWebCmd;
      const { Chat } = m.WAWebCollections;
      const MAX_BYTES = 64 * 1024 * 1024;
      let opened: { msg: Mod; at: number } | undefined;
      const kept = new Set<string>();
      const isViewOnce = (msg: Mod) => {
        try {
          return !!m.WAWebMsgGetters.getIsViewOnce(msg);
        } catch {
          return !!(msg?.isViewOnce ?? msg?.attributes?.isViewOnce);
        }
      };
      // Own property over the prototype method: deleting it is the undo.
      const orig = Cmd.mediaViewerModal;
      Cmd.mediaViewerModal = function (this: unknown, ...args: any[]) {
        try {
          const msg = args[0]?.msg;
          if (msg?.id?.id && !msg.id.fromMe && isViewOnce(msg)) opened = { msg, at: Date.now() };
        } catch (e) {
          console.warn('[WWE]', e);
        }
        return orig.apply(this, args);
      };
      const capture = (msg: Mod, media: HTMLImageElement | HTMLVideoElement) => {
        const id: string = msg.id.id;
        kept.add(id);
        void fetch(media.currentSrc || media.src)
          .then((r) => r.blob())
          .then(async (blob) => {
            if (blob.size > MAX_BYTES) return console.warn('[WWE] view-once media too big to keep', blob.size);
            const mime = blob.type || (media instanceof HTMLVideoElement ? 'video/mp4' : 'image/jpeg');
            keepMedia({ ...snapshot(msg, Chat), id, type: msg.type, viewOnce: true }, mime, await blob.arrayBuffer());
          })
          .catch((e) => {
            kept.delete(id);
            console.warn('[WWE] could not keep view-once media', e);
          });
      };
      const stopViewer = onDom(() => {
        if (!opened || Date.now() - opened.at > 30_000 || kept.has(opened.msg.id.id)) return;
        const media = viewerMedia();
        if (media) capture(opened.msg, media);
      }, ['src']);

      // "Open kept copy" on the bubble, and an overlay to show it.
      const unstyle = addStyle(`.wwe-vo-open{font:inherit;font-style:normal;padding:0;border:0;background:none;color:#53bdeb;cursor:pointer;text-decoration:underline}
.wwe-vo{position:fixed;inset:0;z-index:10001;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:rgba(0,0,0,.85)}
.wwe-vo img,.wwe-vo video{max-width:92vw;max-height:80vh;border-radius:8px}
.wwe-vo div{display:flex;gap:8px}.wwe-vo a,.wwe-vo button{padding:8px 16px;border:0;border-radius:16px;background:rgba(255,255,255,.15);color:#fff;font:600 14px system-ui,sans-serif;text-decoration:none;cursor:pointer}`);
      const show = async (id: string) => {
        const url = await getMedia(id);
        const box = document.createElement('div');
        box.className = 'wwe-vo';
        box.setAttribute('role', 'dialog');
        box.ariaLabel = 'Kept view-once media';
        const close = () => (box.remove(), document.removeEventListener('keydown', onKey, true));
        const onKey = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), close());
        if (!url) box.append(Object.assign(document.createElement('p'), { textContent: 'The kept copy is gone (cleared from Saved messages).', style: 'color:#fff' }));
        else {
          const video = url.startsWith('data:video');
          const media = Object.assign(document.createElement(video ? 'video' : 'img'), { src: url }) as HTMLImageElement | HTMLVideoElement;
          if (media instanceof HTMLVideoElement) media.controls = true;
          else media.alt = 'View-once photo';
          const bar = document.createElement('div');
          bar.append(Object.assign(document.createElement('a'), { href: url, download: `whatsapp-view-once-${id}.${video ? 'mp4' : 'jpg'}`, textContent: '⬇ Download' }));
          box.append(media, bar);
        }
        const btn = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Close' });
        btn.addEventListener('click', close);
        (box.lastElementChild?.tagName === 'DIV' ? box.lastElementChild : box).append(btn);
        box.addEventListener('click', (e) => e.target === box && close());
        document.addEventListener('keydown', onKey, true);
        document.body.append(box);
        btn.focus();
      };
      const unwatch = watchRows((row, id) => {
        if (!getSaved(id)?.viewOnce || row.querySelector('.wwe-vo-note')) return;
        const note = addNote(row, 'wwe-vo-note', '👁 View once, copy kept. ');
        if (!note) return;
        const open = Object.assign(document.createElement('button'), { type: 'button', className: 'wwe-vo-open', textContent: 'Open copy' });
        open.addEventListener('click', (e) => {
          e.stopPropagation();
          void show(id);
        });
        note.append(open);
      }, '.wwe-vo-note');
      return () => {
        delete Cmd.mediaViewerModal;
        if (Cmd.mediaViewerModal !== orig) Cmd.mediaViewerModal = orig; // it was an own property after all
        stopViewer();
        unwatch();
        unstyle();
        document.querySelectorAll('.wwe-vo').forEach((el) => el.remove());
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
      btn.title = btn.ariaLabel = 'Export loaded messages as text';
      btn.addEventListener('click', () => {
        const chat = Chat.getActive();
        if (!chat) return;
        const title = chat.formattedTitle || keyString(chat.id).split('@')[0];
        const lines = ((chat.msgs?.getModelsArray?.() ?? []) as Mod[])
          .filter((x) => x?.t && !x.isNotification && x.type !== 'e2e_notification' && x.type !== 'notification_template')
          .sort((a, b) => a.t - b.t)
          .map((x) => {
            const shot = snapshot(x);
            return chatLine({ ...shot, text: shot.text ?? (x.type === 'revoked' ? '🚫 Deleted' : undefined) });
          });
        const url = URL.createObjectURL(new Blob([`${title}\n${lines.length} messages\n\n${lines.join('\n')}\n`], { type: 'text/plain;charset=utf-8' }));
        const a = Object.assign(document.createElement('a'), { href: url, download: exportName(title) });
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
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

