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
.wwe-qr-bar{display:flex;gap:8px;justify-content:flex-end;padding:4px 0 2px}
.wwe-qr-bar .wwe-qr-q{margin-right:auto;width:32px;padding:0}
.wwe-qr-bar .wwe-qr-q[aria-expanded=true]{background:var(--g-accent);color:var(--g-accent-ink)}
.wwe-qr-help{margin:0 0 8px;padding:10px 12px;border-radius:12px;background:var(--g-fill);font-size:13.5px}
.wwe-qr-help[hidden]{display:none}
.wwe-qr-help-row{display:grid;grid-template-columns:70px 1fr auto;gap:10px;align-items:baseline;padding:3px 0}
.wwe-qr-help code,.wwe-qr-help-ex code{font:12.5px ui-monospace,Consolas,monospace;color:var(--g-accent)}
.wwe-qr-help-row span{color:var(--g-muted)}
.wwe-qr-help-ex{margin-top:8px;padding-top:8px;border-top:1px solid var(--g-line);line-height:1.5}
.wwe-qr-help-ex b{font-weight:600}
.wwe-qr-help-note{margin-top:6px;color:var(--g-muted);font-size:12.5px}`;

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

    // While open, watch the message box itself: deleting its last character fires no input event
    // (Lexical handles it in keydown), only a change to the box (Dec 2026).
    let watcher: MutationObserver | undefined;
    const close = () => {
      watcher?.disconnect();
      watcher = undefined;
      pop?.remove();
      pop = undefined;
      managing = false;
    };
    // Show the list while the box holds "/word"; otherwise close, the editor included.
    const check = (box: HTMLElement) => {
      const items = quickMatches(getQuick(), box.innerText);
      if (!items) close();
      else if (!managing) list(box, items);
    };
    const open = (box: HTMLElement, wide = false) => {
      if (!watcher) {
        watcher = new MutationObserver(() => check(box));
        watcher.observe(box, { subtree: true, childList: true, characterData: true });
      }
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
      // "?": the placeholders, each with what it becomes now, in this chat.
      const sample = contactName() ?? 'Dana';
      const help = el('div', 'wwe-qr-help');
      help.hidden = true;
      help.id = 'wwe-qr-help';
      for (const [code, what] of [['{name}', "The contact's first name"], ['{date}', "Today's date"], ['{time}', 'The time now']]) {
        const r = el('div', 'wwe-qr-help-row');
        r.append(el('code', '', code), el('span', '', what), el('b', '', fillReply(code, sample)));
        help.append(r);
      }
      const example = 'Hi {name}, see you {date} at {time}';
      const ex = el('div', 'wwe-qr-help-ex');
      ex.append(el('code', '', example), el('br'), '→ ', el('b', '', fillReply(example, sample)));
      help.append(ex, el('div', 'wwe-qr-help-note', 'In a group, or for a contact with no name, {name} stays as written.'));
      const q = Object.assign(el('button', 'wwe-g-btn wwe-qr-q', '?'), { type: 'button', title: 'Placeholders', ariaLabel: 'Placeholders' });
      q.setAttribute('aria-expanded', 'false');
      q.setAttribute('aria-controls', help.id);
      q.addEventListener('click', () => {
        help.hidden = !help.hidden;
        q.setAttribute('aria-expanded', String(!help.hidden));
      });
      const bar = el('div', 'wwe-qr-bar');
      bar.append(q, add, done);
      p.replaceChildren(rows, help, bar);
      if (!getQuick().length) row({ shortcut: '', text: '' }).focus();
    };

    // Opening, after `beforeinput`: Lexical inserts the first character of an empty box itself, with no
    // `input` event.
    const onInput = (e: Event) => {
      const box = composer();
      if (box?.contains(e.target as Node)) setTimeout(() => check(box));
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
