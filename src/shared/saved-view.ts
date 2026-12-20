// The list of saved messages, shared by the Saved messages page and the panel on WhatsApp Web.
// Cards use `sv-` classes; each place brings its own CSS for them.

import { mediaName, type Saved } from './logic';

export type Show = 'all' | 'deleted' | 'edited' | 'viewOnce';
export const SHOW_LABELS: Record<Show, string> = { all: 'All', deleted: 'Deleted', edited: 'Edited', viewOnce: 'View once' };

/** Messages matching `term` and `show`, newest first, grouped by chat name. */
export function groupSaved(all: readonly Saved[], term: string, show: Show): [string, Saved[]][] {
  const q = term.trim().toLowerCase();
  const items = all
    .filter((m) => show === 'all' || (show === 'deleted' ? m.deleted : show === 'viewOnce' ? m.viewOnce : m.edits?.length))
    .filter((m) => !q || [m.text, m.sender, m.chatName, ...(m.edits ?? []).map((e) => e.text)].some((s) => s?.toLowerCase().includes(q)))
    .sort((a, b) => (b.deleted?.at ?? b.t ?? 0) - (a.deleted?.at ?? a.t ?? 0));
  const chats = new Map<string, Saved[]>();
  for (const m of items) {
    const name = m.status ? 'Statuses' : m.chatName || m.chat?.split('@')[0] || 'Unknown chat';
    chats.set(name, [...(chats.get(name) ?? []), m]);
  }
  return [...chats];
}

export const when = (t?: number) => (t ? new Date(t * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '');

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

/** An <img>, <video> or <audio> for a media file, by its MIME type. Its blob: URL lives as long as the page. */
export function mediaEl(blob: Blob, cls = 'sv-media'): HTMLElement {
  const url = URL.createObjectURL(blob);
  const kind = blob.type.split('/')[0];
  if (kind === 'image') return Object.assign(el('img', cls), { src: url, alt: '' });
  const player = el(kind === 'video' ? 'video' : 'audio', cls);
  player.src = url;
  player.controls = true;
  player.preload = 'metadata';
  return player;
}

export interface CardOptions {
  /** The kept file of a message, when it has one. */
  file?: (m: Saved) => Promise<Blob | undefined>;
  /** Show an "Open in chat" button that calls this. */
  open?: (m: Saved) => void;
}

// Files load when their card scrolls into view, so a long list reads only what is shown.
const seen = new WeakMap<Element, () => void>();
const io = typeof IntersectionObserver === 'undefined' ? undefined : new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    io!.unobserve(e.target);
    seen.get(e.target)?.();
  }
});

export function savedCard(m: Saved, opts: CardOptions = {}): HTMLElement {
  const box = el('article', 'sv-msg');
  const meta = el('div', 'sv-meta');
  meta.append(el('span', '', m.sender ?? 'Unknown sender'), el('span', '', when(m.t)));
  if (m.status) meta.append(el('span', 'sv-tag', 'Status'));
  if (m.deleted) meta.append(el('span', 'sv-tag sv-deleted', `${m.deleted.by === 'admin' ? 'Deleted by an admin' : 'Deleted'}${m.deleted.at ? ` ${when(m.deleted.at)}` : ''}`));
  if (m.edits?.length) meta.append(el('span', 'sv-tag', m.edits.length > 1 ? `Edited ${m.edits.length} times` : 'Edited'));
  if (m.viewOnce) meta.append(el('span', 'sv-tag', 'View once'));
  box.append(meta);

  if (m.file && opts.file) {
    const slot = el('div', 'sv-file');
    seen.set(slot, () =>
      void opts.file!(m).then((blob) => {
        if (!blob) return;
        const media = mediaEl(blob);
        const save = el('a', 'sv-link', 'Download');
        save.href = (media as HTMLImageElement | HTMLMediaElement).src;
        save.download = mediaName({ ...m, mimetype: m.file!.mime }, 1);
        slot.append(media, save);
      }),
    );
    io?.observe(slot);
    box.append(slot);
  } else if (m.thumb) {
    box.append(Object.assign(el('img', 'sv-media'), { src: `data:image/jpeg;base64,${m.thumb}`, alt: 'Preview' }));
  }

  const text = m.text ?? (m.type && m.type !== 'chat' && !m.file ? `(${m.type})` : '');
  if (text) {
    const t = el('div', 'sv-text', text);
    t.dir = 'auto';
    box.append(t);
  }
  if (m.edits?.length) {
    const ol = el('ol', 'sv-edits');
    for (const e of m.edits) ol.append(Object.assign(el('li', '', `${e.text}${e.at ? ` (${when(e.at)})` : ''}`), { dir: 'auto' }));
    box.append(el('div', 'sv-meta', 'Before:'), ol);
  }
  if (opts.open && m.chat && !m.status) {
    const b = el('button', 'sv-open', 'Open in chat');
    b.type = 'button';
    b.addEventListener('click', () => opts.open!(m));
    box.append(b);
  }
  return box;
}

/** The whole list: a section per chat. */
export function savedList(all: readonly Saved[], term: string, show: Show, opts?: CardOptions): HTMLElement[] {
  return groupSaved(all, term, show).map(([name, msgs]) => {
    const sec = el('section', 'sv-chat');
    sec.append(el('h2', '', `${name} · ${msgs.length}`), ...msgs.map((m) => savedCard(m, opts)));
    return sec;
  });
}
