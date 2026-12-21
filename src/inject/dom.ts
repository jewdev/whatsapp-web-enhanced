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
export const HEAD_BTN_CSS = `.wwe-head-btn{width:40px;height:40px;border:0;border-radius:50%;background:none;color:inherit;opacity:.75;cursor:pointer;display:flex;align-items:center;justify-content:center}
.wwe-head-btn:hover{background:rgba(127,127,127,.15)}`;


/** Add a <style> to the page, return the undo. */
export function addStyle(css: string): Undo {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);
  return () => style.remove();
}


export const isDark = () => document.body.classList.contains('dark') || matchMedia('(prefers-color-scheme: dark)').matches;

/** A small menu or panel under `anchor`; closes on Escape or a click outside. Returns the close function. */
export function popover(anchor: HTMLElement, content: HTMLElement): () => void {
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
export const POP_ITEM = 'display:block;width:100%;padding:9px 12px;border:0;border-radius:8px;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer';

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
