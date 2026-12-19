// Lists the messages the extension kept (chrome.storage.local, one key per message), by chat.

import { MEDIA_PREFIX, SAVED_PREFIX, type Saved } from '../shared/logic';
import { initTheme } from '../shared/theme';

initTheme(); // Theme only: this page has its own plain style, no glass.

let all: Saved[] = [];
const q = document.getElementById('q') as HTMLInputElement;
const show = document.getElementById('show') as HTMLSelectElement;
const list = document.getElementById('list')!;

const when = (t?: number) => (t ? new Date(t * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '');
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

function card(m: Saved): HTMLElement {
  const box = el('article', 'msg');
  const meta = el('div', 'meta');
  meta.append(el('span', '', m.sender ?? 'Unknown sender'), el('span', '', when(m.t)));
  if (m.status) meta.append(el('span', 'tag', 'Status'));
  if (m.deleted) meta.append(el('span', 'tag deleted', `${m.deleted.by === 'admin' ? 'Deleted by an admin' : 'Deleted'}${m.deleted.at ? ` ${when(m.deleted.at)}` : ''}`));
  if (m.edits?.length) meta.append(el('span', 'tag', m.edits.length > 1 ? `Edited ${m.edits.length} times` : 'Edited'));
  if (m.viewOnce) meta.append(el('span', 'tag', 'View once'));
  box.append(meta);
  if (m.viewOnce) {
    // Loaded per card: kept media can be large, so the list itself never reads it.
    const slot = el('div');
    box.append(slot);
    void chrome.storage.local.get(MEDIA_PREFIX + m.id).then((r) => {
      const url = r[MEDIA_PREFIX + m.id] as string | undefined;
      if (!url) return slot.append(el('div', 'meta', 'Media not kept.'));
      const video = url.startsWith('data:video');
      const media = el(video ? 'video' : 'img', 'thumb') as HTMLImageElement | HTMLVideoElement;
      media.src = url;
      if (media instanceof HTMLVideoElement) media.controls = true;
      else media.alt = 'View-once photo';
      const a = el('a', '', 'Download');
      a.href = url;
      a.download = `whatsapp-view-once-${m.id}.${video ? 'mp4' : 'jpg'}`;
      slot.append(media, a);
    });
  }
  if (m.thumb) {
    const img = el('img', 'thumb');
    img.src = `data:image/jpeg;base64,${m.thumb}`;
    img.alt = 'Media preview';
    box.append(img);
  }
  box.append(el('div', 'text', m.text ?? (m.type && m.type !== 'chat' ? `(${m.type})` : '')));
  if (m.edits?.length) {
    const ol = el('ol', 'edits');
    for (const e of m.edits) ol.append(el('li', '', `${e.text}${e.at ? ` (${when(e.at)})` : ''}`));
    const label = el('div', 'meta', 'Before:');
    box.append(label, ol);
  }
  return box;
}

function render() {
  const term = q.value.trim().toLowerCase();
  const items = all
    .filter((m) => show.value === 'all' || (show.value === 'deleted' ? m.deleted : show.value === 'viewOnce' ? m.viewOnce : m.edits?.length))
    .filter((m) => !term || [m.text, m.sender, m.chatName, ...(m.edits ?? []).map((e) => e.text)].some((s) => s?.toLowerCase().includes(term)))
    .sort((a, b) => (b.deleted?.at ?? b.t ?? 0) - (a.deleted?.at ?? a.t ?? 0));
  const chats = new Map<string, Saved[]>();
  for (const m of items) {
    const name = m.status ? 'Statuses' : m.chatName || m.chat?.split('@')[0] || 'Unknown chat';
    chats.set(name, [...(chats.get(name) ?? []), m]);
  }
  list.replaceChildren(
    ...[...chats].map(([name, msgs]) => {
      const sec = el('section', 'chat');
      sec.append(el('h2', '', `${name} · ${msgs.length}`), ...msgs.map(card));
      return sec;
    }),
  );
  document.getElementById('empty')!.hidden = all.length > 0;
}

async function load() {
  const keys = ((await chrome.storage.local.getKeys?.()) ?? Object.keys(await chrome.storage.local.get(null))).filter((k) => k.startsWith(SAVED_PREFIX));
  const stored = await chrome.storage.local.get(keys);
  all = keys.map((k) => stored[k] as Saved).filter(Boolean);
  render();
}

q.addEventListener('input', render);
show.addEventListener('change', render);
document.getElementById('export')!.addEventListener('click', () => {
  const a = el('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(all, null, 2)], { type: 'application/json' }));
  a.download = `whatsapp-saved-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
document.getElementById('clear')!.addEventListener('click', async () => {
  if (!all.length || !confirm(`Delete all ${all.length} saved messages from this browser? This can't be undone. Export first to keep a copy.`)) return;
  await chrome.storage.local.remove(all.flatMap((m) => [SAVED_PREFIX + m.id, MEDIA_PREFIX + m.id]));
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && Object.keys(changes).some((k) => k.startsWith(SAVED_PREFIX))) void load();
});
void load();
