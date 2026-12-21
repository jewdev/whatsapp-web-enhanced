// The saved messages, in a panel over the chat list.

import type { Saved } from '../../shared/saved';
import { savedList, SHOW_LABELS, type Show } from '../../shared/saved-view';
import { addStyle, glass, HEAD_BTN_CSS, headerButton, inHeader, onDom } from '../dom';
import { allSaved, getFile, onSavedChange } from '../store';
import { lookup, type Feature } from '../wa';

/** The saved-messages panel, in WhatsApp's colors; cards come from shared/saved-view (`sv-` classes). */
const PANEL_CSS = `.wwe-panel{position:fixed;z-index:9999;display:flex;flex-direction:column;border-radius:0 20px 20px 0;font-size:14px;line-height:1.45}
.wwe-panel header{display:flex;align-items:center;padding:16px;font-size:16px}
.wwe-panel header b{flex:1;font-weight:650}
.wwe-panel-x{border:0;background:none;color:inherit;font-size:16px;cursor:pointer;opacity:.7;padding:4px 8px;border-radius:50%}
.wwe-panel-x:hover{background:var(--g-fill);opacity:1}
.wwe-panel-tools{display:flex;gap:8px;padding:0 16px 10px}
.wwe-panel input{flex:1;min-width:0;width:auto;border-radius:999px;padding-inline:14px}
.wwe-panel select{flex:none;width:auto;border-radius:999px}
.wwe-panel-list{flex:1;overflow:auto;padding:0 16px 16px}
.wwe-panel-empty{color:var(--g-muted);text-align:center;padding:24px 8px}
.wwe-panel .sv-chat h2{font-size:13px;font-weight:600;margin:12px 0 6px;color:var(--g-muted)}
.wwe-panel .sv-msg{background:var(--g-fill);border:1px solid var(--g-line);border-radius:16px;padding:8px 12px;margin-bottom:8px}
.wwe-panel .sv-meta{display:flex;gap:6px;flex-wrap:wrap;font-size:12px;color:var(--g-muted);margin-bottom:4px}
.wwe-panel .sv-tag{padding:0 8px;border-radius:999px;background:var(--g-fill)}
.wwe-panel .sv-deleted{color:var(--g-bad)}
.wwe-panel .sv-text{white-space:pre-wrap;overflow-wrap:anywhere}
.wwe-panel .sv-media{display:block;max-width:100%;max-height:260px;border-radius:12px;margin:6px 0}
.wwe-panel audio.sv-media{width:100%}
.wwe-panel .sv-link{font-size:12px;color:var(--g-accent)}
.wwe-panel .sv-edits{margin:4px 0 0;padding-left:18px;color:var(--g-muted);font-size:13px}
.wwe-panel .sv-open{display:block;margin-top:6px;padding:4px 12px;border:0;border-radius:999px;background:var(--g-accent);color:var(--g-accent-ink);font-weight:600;font-size:12.5px;line-height:1.4;font-family:inherit;cursor:pointer}`;


export const SAVED_PANEL: Feature = {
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
        panel.className = glass('wwe-panel');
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
  };
