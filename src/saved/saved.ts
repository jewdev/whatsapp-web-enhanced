// Lists the messages the extension kept (chrome.storage.local, one key per message), by chat.

import { FILE_PREFIX, fromBase64, SAVED_PREFIX, type Saved, type StoredFile } from '../shared/logic';
import { el, savedList, type Show } from '../shared/saved-view';
import { initTheme } from '../shared/theme';

initTheme(); // Theme only: this page has its own plain style, no glass.

let all: Saved[] = [];
const q = document.getElementById('q') as HTMLInputElement;
const show = document.getElementById('show') as HTMLSelectElement;
const list = document.getElementById('list')!;

async function file(m: Saved): Promise<Blob | undefined> {
  const f = (await chrome.storage.local.get(FILE_PREFIX + m.id))[FILE_PREFIX + m.id] as StoredFile | undefined;
  return f && new Blob([fromBase64(f.data)], { type: f.mime });
}

function render() {
  list.replaceChildren(...savedList(all, q.value, show.value as Show, { file }));
  document.getElementById('empty')!.hidden = all.length > 0;
}

const allKeys = async () => (await chrome.storage.local.getKeys?.()) ?? Object.keys(await chrome.storage.local.get(null));

async function load() {
  const keys = (await allKeys()).filter((k) => k.startsWith(SAVED_PREFIX));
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
  if (!all.length || !confirm(`Delete all ${all.length} saved messages and their media from this browser? This can't be undone. Export first to keep a copy of the text.`)) return;
  await chrome.storage.local.remove((await allKeys()).filter((k) => k.startsWith(SAVED_PREFIX) || k.startsWith(FILE_PREFIX)));
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && Object.keys(changes).some((k) => k.startsWith(SAVED_PREFIX))) void load();
});
void load();
