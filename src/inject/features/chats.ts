// Features for the chat list and the open chat.

import { download } from '../../shared/dom';
import { chatLine, exportName, mediaName, zip } from '../../shared/export';
import { mentionGroups, phoneDigits, serializedIds } from '../../shared/logic';
import { addStyle, glass, HEAD_BTN_CSS, headerButton, inHeader, onDom, POP_ITEM, popover } from '../dom';
import { hasMedia, mediaBytes } from '../media';
import { getWatched, setWatched } from '../store';
import { keyString, patch, snapshot, type Feature, type Mod } from '../wa';

/** The chat's loaded messages worth exporting, oldest first. */
const exportable = (chat: Mod) =>
  ((chat.msgs?.getModelsArray?.() ?? []) as Mod[]).filter((x) => x?.t && !x.isNotification && x.type !== 'e2e_notification' && x.type !== 'notification_template').sort((a, b) => a.t - b.t);

export const CHAT_FEATURES: Feature[] = [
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
        download(new Blob([`${title(chat)}\n${lines.length} messages\n\n${lines.join('\n')}\n`], { type: 'text/plain;charset=utf-8' }), exportName(title(chat)));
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
          download(new Blob([zip(files)], { type: 'application/zip' }), exportName(title(chat), new Date(), 'zip'));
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
          b.className = POP_ITEM;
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
.wwe-toast{position:fixed;z-index:10000;left:50%;bottom:24px;transform:translateX(-50%);padding:10px 18px;border-radius:999px;font-size:14px}`;
      document.head.append(style);
      const nameOf = (id: string) => Chat.get(id)?.formattedTitle || id.split('@')[0];
      const toast = (text: string) => {
        const el = Object.assign(document.createElement('div'), { className: glass('wwe-toast'), textContent: text });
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
    // A photo counts as HD by its size alone. Both sizes are set, so WhatsApp also enlarges small photos.
    // Smaller limits than a normal chat photo's are for other uses, such as profile pictures: leave those.
    key: 'hdPhotos',
    needs: { WAWebMediaDataUtils: 'processRawImage', WAWebABProps: 'getABPropConfigValue' },
    enable: (m) =>
      patch(m.WAWebMediaDataUtils, 'processRawImage', (orig) =>
        function (this: unknown, file: unknown, size: Mod, ...rest: any[]) {
          const prop = (name: string): number => m.WAWebABProps.getABPropConfigValue(name);
          if (size?.maxDimension >= prop('web_image_max_edge')) {
            const hd = Math.max(size.maxDimension, prop('original_quality_image_min_edge'));
            size = { ...size, maxDimension: hd, minDimension: hd };
          }
          return orig.call(this, file, size, ...rest);
        },
      ),
  },
  {
    // Hand WhatsApp the theme where it draws the chat. Its own switch (isChatThemesEnabled) would also move
    // every saved wallpaper to a new format for good, so leave that alone.
    key: 'chatTheme',
    needs: { useWAWebResolvedChatTheme: 'useResolvedChatTheme', WAWebChatThemeEvents: 'triggerWallpaperPreview' },
    enable: (m, settings) => {
      // Redraws the open chat: an empty wallpaper preview shows nothing, but it is a change.
      const redraw = () => {
        m.WAWebChatThemeEvents.triggerWallpaperPreview({ hex: '' });
        setTimeout(() => m.WAWebChatThemeEvents.triggerWallpaperPreview({ hex: null }), 100);
      };
      const undo = patch(m.useWAWebResolvedChatTheme, 'useResolvedChatTheme', (orig) =>
        function (this: unknown, theme: Mod) {
          return orig.call(this, { ...theme, isChatThemeEnabled: true, storedChatThemeId: settings().chatTheme, storedColorSchemeId: null });
        },
      );
      redraw();
      return () => {
        undo();
        redraw();
      };
    },
  },
];
