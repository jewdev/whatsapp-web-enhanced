// The page script's own bits of WhatsApp Web's UI: watching the page, notes on message bubbles,
// header buttons, popovers. Selectors were checked against live WhatsApp Web in Dec 2026.

import { msgIdFromDataId } from '../shared/logic';
import type { Undo } from './wa';

/** Run `fn` now and after any page change, at most once per frame. Returns the undo. */
export function onDom(fn: () => void, attributes?: string[]): Undo {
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

/**
 * Call `visit(row, messageId)` for every message row in the open chat, now and whenever the chat
 * changes (batched per frame). The undo stops watching and removes elements matching `added`.
 */
export function watchRows(visit: (row: HTMLElement, id: string) => void, added: string): Undo {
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

/** Where a bubble's content starts: notes and our buttons go first in it. */
export function bubbleBox(row: HTMLElement): Element | null | undefined {
  return (
    row.querySelector('.copyable-text') ??
    row.querySelector('[data-pre-plain-text]')?.parentElement ??
    [...row.querySelectorAll('div')].find((el) => getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)')?.firstElementChild // media, deleted
  );
}

/** A small italic line at the top of a message bubble. */
export function addNote(row: HTMLElement, cls: string, text: string) {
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

/** Put `btn` just before the element `before` matches (the open chat's Search by default). False (and `btn` removed) when there is none. */
export function inHeader(btn: HTMLElement, before = '#main header button[aria-label="Search"], #main header [data-icon="search"]'): boolean {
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
export function headerButton(cls: string, svg: string): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `wwe-head-btn ${cls}`;
  btn.innerHTML = svg;
  return btn;
}
// Matches WhatsApp's own header buttons: full color, 24px icons (checked live, Dec 2026).
export const HEAD_BTN_CSS = `.wwe-head-btn{width:40px;height:40px;border:0;border-radius:50%;background:none;color:inherit;cursor:pointer;display:flex;align-items:center;justify-content:center}
.wwe-head-btn:hover{background:rgba(127,127,127,.15)}
.wwe-head-btn svg{width:24px;height:24px}
.wwe-head-btn svg[stroke]{stroke-width:2}`;


/** Add a <style> to the page, return the undo. */
export function addStyle(css: string): Undo {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);
  return () => style.remove();
}


/** Light or dark for the extension's panels: the theme picked in settings (data-wwe-theme, set by the
 * content script), or with System, WhatsApp's own. */
export const isDark = () => {
  const theme = document.documentElement.dataset.wweTheme;
  if (theme === 'light' || theme === 'dark') return theme === 'dark';
  return document.body.classList.contains('dark') || matchMedia('(prefers-color-scheme: dark)').matches;
};

/**
 * The extension's glass (Glassgram's Frosted, src/shared/glass.css) for panels drawn inside WhatsApp:
 * see-through, blurred, with a bright rim. Colors come as --g-* variables for the panel's contents.
 * Liquid and Clear follow the glass picked in settings (data-wwe-glass, set by the content script), with
 * Glassgram's values for panels (--glass-strong): clearer, less blur, brighter rims.
 */
const GLASS_CSS = `.wwe-glass{--g-bg:rgb(255 255 255/.66);--g-fill:rgb(118 118 128/.14);--g-hover:rgb(118 118 128/.22);--g-line:rgb(15 20 36/.09);--g-ink:#0f1424;--g-muted:#5f667d;--g-accent:#4b48e0;--g-accent-ink:#fff;--g-bad:#c4362a;--g-rim:rgb(255 255 255/.9);--g-rim-low:rgb(255 255 255/.25);background:var(--g-bg);color:var(--g-ink);-webkit-backdrop-filter:blur(24px) saturate(175%);backdrop-filter:blur(24px) saturate(175%);box-shadow:inset 0 1px 0 var(--g-rim-low),0 24px 48px -28px rgb(40 48 100/.45),0 2px 6px -2px rgb(40 48 100/.14);font-family:-apple-system,BlinkMacSystemFont,'Segoe UI Variable Text','Segoe UI',Roboto,Helvetica,Arial,sans-serif;box-sizing:border-box}
.wwe-glass.wwe-dark{--g-bg:rgb(30 33 46/.72);--g-fill:rgb(255 255 255/.1);--g-hover:rgb(255 255 255/.14);--g-line:rgb(255 255 255/.08);--g-ink:#f2f4fa;--g-muted:#a3a9ba;--g-accent:#7b7bff;--g-accent-ink:#0b0d18;--g-bad:#ff8a7a;--g-rim:rgb(255 255 255/.32);--g-rim-low:rgb(255 255 255/.06);-webkit-backdrop-filter:blur(24px) saturate(120%);backdrop-filter:blur(24px) saturate(120%);box-shadow:inset 0 1px 0 var(--g-rim-low),0 30px 60px -30px rgb(0 0 0/.75),0 2px 8px -2px rgb(0 0 0/.35)}
.wwe-glass::before{content:'';position:absolute;inset:0;padding:1px;border-radius:inherit;background:linear-gradient(155deg,var(--g-rim) 0%,var(--g-rim-low) 28%,transparent 55%,var(--g-rim-low) 85%,var(--g-rim) 100%);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0);pointer-events:none}
.wwe-glass ::selection{background:color-mix(in srgb,var(--g-accent) 22%,transparent)}
.wwe-g-item{display:block;width:100%;padding:9px 12px;border:0;border-radius:10px;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer}
.wwe-g-item:hover,.wwe-g-item[aria-selected=true]{background:var(--g-fill)}
.wwe-g-btn{padding:6px 14px;border:0;border-radius:999px;background:var(--g-fill);color:inherit;font-weight:600;font-size:13px;line-height:1.4;font-family:inherit;cursor:pointer}
.wwe-g-btn:hover{background:var(--g-hover)}
.wwe-g-btn.wwe-g-accent{background:var(--g-accent);color:var(--g-accent-ink)}
.wwe-glass input,.wwe-glass textarea,.wwe-glass select{font:inherit;padding:6px 10px;border:1px solid var(--g-line);border-radius:10px;background:var(--g-fill);color:inherit;outline:none}
.wwe-glass input:focus,.wwe-glass textarea:focus,.wwe-glass select:focus{border-color:var(--g-accent)}
[data-wwe-glass=liquid] .wwe-glass{--g-bg:rgb(255 255 255/.56);--g-rim:rgb(255 255 255/.98);--g-rim-low:rgb(255 255 255/.42);-webkit-backdrop-filter:blur(4px) saturate(160%);backdrop-filter:blur(4px) saturate(160%)}
[data-wwe-glass=liquid] .wwe-glass.wwe-dark{--g-bg:rgb(36 40 56/.62);--g-rim:rgb(255 255 255/.5);--g-rim-low:rgb(255 255 255/.12)}
[data-wwe-glass=clear] .wwe-glass{--g-bg:rgb(255 255 255/.46);--g-rim:rgb(255 255 255/.95);--g-rim-low:rgb(255 255 255/.36);-webkit-backdrop-filter:none;backdrop-filter:none}
[data-wwe-glass=clear] .wwe-glass.wwe-dark{--g-bg:rgb(44 48 66/.5);--g-rim:rgb(255 255 255/.42);--g-rim-low:rgb(255 255 255/.1)}
@media (prefers-reduced-transparency:reduce),(prefers-contrast:more){.wwe-glass,[data-wwe-glass] .wwe-glass{--g-bg:rgb(255 255 255/.97);-webkit-backdrop-filter:none;backdrop-filter:none}.wwe-glass.wwe-dark,[data-wwe-glass] .wwe-glass.wwe-dark{--g-bg:rgb(30 33 46/.97)}}`;

/** Class names for a glass panel, light or dark like WhatsApp; puts the glass style on the page once. */
export function glass(cls = '') {
  if (!document.getElementById('wwe-glass')) document.head.append(Object.assign(document.createElement('style'), { id: 'wwe-glass', textContent: GLASS_CSS }));
  return `${cls} wwe-glass${isDark() ? ' wwe-dark' : ''}`.trim();
}

/** A small menu or panel under `anchor`; closes on Escape or a click outside. Returns the close function. */
export function popover(anchor: HTMLElement, content: HTMLElement): () => void {
  document.querySelector('.wwe-pop')?.dispatchEvent(new Event('wwe-close'));
  const pop = document.createElement('div');
  pop.className = glass('wwe-pop');
  pop.style.cssText = 'position:fixed;z-index:10000;min-width:220px;padding:6px;border-radius:16px;font-size:14px';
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
/** Class for a row of a popover menu. */
export const POP_ITEM = 'wwe-g-item';

/** The big photo or video of WhatsApp's media or status viewer: a decrypted blob: URL, outside the chat. */
export function viewerMedia(): HTMLImageElement | HTMLVideoElement | null {
  return (
    [...document.querySelectorAll<HTMLImageElement | HTMLVideoElement>('video, img')].find(
      (el) => (el.currentSrc || el.src || '').startsWith('blob:') && !el.closest('#main, #pane-side, #side') && el.getBoundingClientRect().height > innerHeight * 0.4,
    ) ?? null
  );
}

/** The open chat's message box. */
export const composer = () => document.querySelector<HTMLElement>('#main footer [contenteditable="true"]');

/**
 * Replace what is typed in the message box with `text`. WhatsApp's editor (Lexical) ignores
 * execCommand here, but takes a paste over a selection of its text, line breaks included (Dec 2026).
 */
export function fillComposer(box: HTMLElement, text: string) {
  box.focus();
  const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
  const first = walk.nextNode();
  let last = first;
  while (walk.nextNode()) last = walk.currentNode;
  const range = document.createRange();
  if (first && last) range.setStart(first, 0), range.setEnd(last, last.textContent?.length ?? 0);
  else range.selectNodeContents(box);
  getSelection()?.removeAllRanges();
  getSelection()?.addRange(range);
  const data = new DataTransfer();
  data.setData('text/plain', text);
  box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
}
