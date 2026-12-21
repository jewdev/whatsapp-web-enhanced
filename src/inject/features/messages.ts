// Features for messages: keep what others delete, edit or send once, and show more about each one.

import { deviceFromMsgId, editHistory, REVOKE_SUBTYPES, type Device } from '../../shared/logic';
import { mediaEl } from '../../shared/saved-view';
import { addNote, onDom, viewerMedia, watchRows } from '../dom';
import { keepFile } from '../media';
import { getFile, getSaved, putSaved } from '../store';
import { isStatus, keyString, lookup, modelFor, now, patch, snapshot, STATUS_CHAT, type Feature, type Mod } from '../wa';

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

/** Make `msg` render as a text message quoting the message `key` points at. */
function quoteAs(msg: Mod, key: Mod, body: string) {
  msg.type = 'chat';
  msg.body = body;
  msg.quotedStanzaID = key.id;
  msg.quotedParticipant = key.participant || msg.from;
  msg.quotedMsg = { type: 'chat' };
}

const RENDER = 'WAWebMessageProcessRenderable';

export const MESSAGE_FEATURES: Feature[] = [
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
    // A Save button over the big photo or video of the status viewer. Only while the Status tab is
    // open: chat media has WhatsApp's own download button. The shown media is a decrypted blob: URL,
    // so a plain download link saves it.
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
        const statusTab = document.querySelector('button[data-navbar-item][aria-label="Status"][aria-pressed="true"]');
        media = statusTab && viewerMedia();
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
        addNote(row, 'wwe-vo-note', '👁 View once, opened here by WhatsApp Web Enhanced');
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
];
