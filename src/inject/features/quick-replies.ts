// Quick replies: typing "/" as the whole message lists your saved replies above the message box.
// Picking one fills the box; you send it yourself. "Manage" in the list edits them.

import { el } from '../../shared/dom';
import { fillReply, quickMatches, quickReplies, type QuickReply } from '../../shared/logic';
import { addStyle, composer, fillComposer, glass } from '../dom';
import { getQuick, setQuick } from '../store';
import type { Feature } from '../wa';

// A compact list (like a menu) above the left of the message box; the editor gets more room.
const CSS = `.wwe-qr{position:fixed;z-index:10000;max-height:min(360px,50vh);overflow:auto;padding:6px;border-radius:18px;font-size:14.5px;line-height:1.35}
.wwe-qr-title{padding:6px 12px 4px;font-size:12px;font-weight:600;color:var(--g-muted)}
.wwe-qr .wwe-qr-item{display:flex;align-items:baseline;gap:10px;padding:10px 12px}
.wwe-qr .wwe-qr-item b{flex:none;font-weight:650}
.wwe-qr .wwe-qr-item span{flex:1;min-width:0;color:var(--g-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wwe-qr .wwe-qr-manage{margin-top:4px;border-top:1px solid var(--g-line);border-radius:0 0 12px 12px;color:var(--g-muted);font-size:13.5px}
.wwe-qr-empty{padding:8px 12px;color:var(--g-muted)}
.wwe-qr-row{display:grid;grid-template-columns:110px 1fr auto;align-items:start;gap:8px;margin-bottom:8px}
.wwe-qr input,.wwe-qr textarea{box-sizing:border-box;min-width:0;height:34px;line-height:20px}
.wwe-qr textarea{height:auto;min-height:34px;max-height:180px;field-sizing:content;resize:none}
.wwe-qr-row .wwe-g-btn{align-self:stretch;height:auto;width:34px;padding:0}
.wwe-qr-bar{display:flex;gap:8px;justify-content:flex-end;padding:4px 0 2px}`;

export const QUICK_REPLIES: Feature = {
  key: 'quickReplies',
  needs: { WAWebCollections: 'Chat' },
  enable: (m) => {
    const { Chat } = m.WAWebCollections;
    // The open chat's contact name for {name}: the name you saved, else the one they set. None for groups.
    const contactName = (): string | undefined => {
      const chat = Chat.getActive();
      if (!chat || chat.id?.server === 'g.us') return undefined;
      return chat.contact?.name || chat.contact?.pushname || chat.contact?.verifiedName || undefined;
    };
    const unstyle = addStyle(CSS);
    let pop: HTMLElement | undefined;
    let shown: QuickReply[] = [];
    let active = 0;
    let managing = false;

    const close = () => {
      pop?.remove();
      pop = undefined;
      managing = false;
    };
    const open = (box: HTMLElement, wide = false) => {
      pop ??= document.body.appendChild(el('div', glass('wwe-qr')));
      pop.setAttribute('role', 'listbox');
      pop.ariaLabel = 'Quick replies';
      const r = box.closest('footer')?.getBoundingClientRect() ?? box.getBoundingClientRect();
      const width = Math.min(r.width - 16, wide ? 620 : 420);
      Object.assign(pop.style, { left: `${r.left + 8}px`, width: `${width}px`, bottom: `${innerHeight - r.top + 6}px` });
      return pop;
    };
    const pick = (q: QuickReply) => {
      const box = composer();
      close();
      if (box) fillComposer(box, fillReply(q.text, contactName()));
    };

    const list = (box: HTMLElement, items: QuickReply[]) => {
      const p = open(box);
      shown = items;
      active = Math.min(active, Math.max(0, items.length - 1));
      const title = el('div', 'wwe-qr-title', 'Quick replies');
      title.ariaHidden = 'true'; // the list itself is labelled
      p.replaceChildren(
        title,
        ...items.map((q, i) => {
          const b = el('button', 'wwe-qr-item wwe-g-item');
          b.type = 'button';
          b.setAttribute('role', 'option');
          b.setAttribute('aria-selected', String(i === active));
          b.append(el('b', '', `/${q.shortcut}`), el('span', '', q.text.replace(/\s+/g, ' ')));
          b.addEventListener('mousedown', (e) => e.preventDefault()); // keep focus in the message box
          b.addEventListener('click', () => pick(q));
          return b;
        }),
      );
      if (!items.length) p.append(el('div', 'wwe-qr-empty', getQuick().length ? 'No reply with that shortcut.' : 'No quick replies yet.'));
      const manage = el('button', 'wwe-qr-item wwe-g-item wwe-qr-manage', '✎ Manage quick replies');
      manage.type = 'button';
      manage.addEventListener('click', () => edit(box));
      p.append(manage);
    };

    const edit = (box: HTMLElement) => {
      const p = open(box, true);
      managing = true;
      p.removeAttribute('role');
      const rows = el('div');
      const row = (q: QuickReply) => {
        const r = el('div', 'wwe-qr-row');
        const short = Object.assign(el('input'), { value: q.shortcut, placeholder: 'shortcut', ariaLabel: 'Shortcut' });
        const text = Object.assign(el('textarea'), { value: q.text, rows: 1, placeholder: 'Reply text: {name}, {date} and {time} fill in', ariaLabel: 'Reply text' });
        const del = Object.assign(el('button', 'wwe-g-btn', '✕'), { type: 'button', title: 'Delete', ariaLabel: 'Delete' });
        del.addEventListener('click', () => r.remove());
        r.append(short, text, del);
        rows.append(r);
        return short;
      };
      getQuick().forEach(row);
      const add = Object.assign(el('button', 'wwe-g-btn', '+ Add'), { type: 'button' });
      add.addEventListener('click', () => row({ shortcut: '', text: '' }).focus());
      const done = Object.assign(el('button', 'wwe-g-btn wwe-g-accent', 'Save'), { type: 'button' });
      done.addEventListener('click', () => {
        setQuick(quickReplies([...rows.children].map((r) => ({ shortcut: r.querySelector('input')!.value, text: r.querySelector('textarea')!.value }))));
        close();
        box.focus();
      });
      const bar = el('div', 'wwe-qr-bar');
      bar.append(add, done);
      p.replaceChildren(rows, bar);
      if (!getQuick().length) row({ shortcut: '', text: '' }).focus();
    };

    // After `beforeinput`: Lexical inserts the first character of an empty box itself, with no `input` event.
    const onInput = (e: Event) => {
      const box = composer();
      if (managing || !box?.contains(e.target as Node)) return;
      setTimeout(() => {
        const items = quickMatches(getQuick(), box.innerText);
        if (items) list(box, items);
        else close();
      });
    };
    // Capture: before WhatsApp's own Enter (send) and arrow handling.
    const onKey = (e: KeyboardEvent) => {
      if (!pop) return;
      if (e.key === 'Escape') return void (e.stopPropagation(), e.preventDefault(), close());
      if (managing || !composer()?.contains(e.target as Node)) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!shown.length) return;
        e.preventDefault();
        e.stopPropagation();
        active = (active + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length;
        list(composer()!, shown);
      } else if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey && shown[active]) {
        e.preventDefault();
        e.stopPropagation();
        pick(shown[active]);
      }
    };
    const onDown = (e: Event) => pop && !pop.contains(e.target as Node) && !composer()?.contains(e.target as Node) && close();
    addEventListener('beforeinput', onInput, true);
    addEventListener('keydown', onKey, true);
    addEventListener('pointerdown', onDown, true);
    return () => {
      removeEventListener('beforeinput', onInput, true);
      removeEventListener('keydown', onKey, true);
      removeEventListener('pointerdown', onDown, true);
      close();
      unstyle();
    };
  },
};
