// Isolated-world bridge: takes the page script's private port, sends it the settings and the saved
// messages, stores the feature health and the messages it saves, and keeps both sides in step.

import { FILE_PREFIX, fromBase64, MAX_FILE, mergeSaved, SAVED_PREFIX, toBase64, type Saved, type StoredFile } from '../shared/saved';
import { quickReplies } from '../shared/logic';
import { DEFAULTS, HANDSHAKE, mergeSettings, RETRY, type FeatureKey, type FromPage, type ToPage } from '../shared/settings';
import { mergeUi } from '../shared/theme';

const SAVE_DELAY = 500;
let port: MessagePort | undefined;
const post = (m: ToPage, transfer: Transferable[] = []) => port?.postMessage(m, transfer);

async function pushSettings() {
  const { settings } = await chrome.storage.sync.get('settings');
  post({ type: 'settings', settings: mergeSettings(settings) });
}

async function toggle(key: FeatureKey) {
  const settings = mergeSettings((await chrome.storage.sync.get('settings')).settings);
  await chrome.storage.sync.set({ settings: { ...settings, [key]: !settings[key] } });
}

async function pushAll() {
  const all = await chrome.storage.local.get(null);
  post({ type: 'saved', all: true, entries: Object.keys(all).filter((k) => k.startsWith(SAVED_PREFIX)).map((k) => all[k] as Saved) });
  post({ type: 'watch', ids: (all.watch as string[] | undefined) ?? [] });
  post({ type: 'quick', items: quickReplies(all.quick) });
}

// Saves arrive in bursts (a chat loading its edits); merge them into storage once per burst.
const pending = new Map<string, Saved>();
let timer: ReturnType<typeof setTimeout> | undefined;
let writing = Promise.resolve();
function queueSave(entry: Saved) {
  if (!entry?.id) return;
  pending.set(entry.id, mergeSaved(pending.get(entry.id), entry));
  // One write at a time: two overlapping read-merge-writes would drop each other's edits.
  timer ??= setTimeout(() => (writing = writing.then(flush, flush)), SAVE_DELAY);
}
async function flush() {
  timer = undefined;
  const batch = [...pending.values()];
  pending.clear();
  const keys = batch.map((e) => SAVED_PREFIX + e.id);
  const stored = await chrome.storage.local.get(keys);
  await chrome.storage.local.set(Object.fromEntries(batch.map((e, i) => [keys[i], mergeSaved(stored[keys[i]] as Saved | undefined, e)])));
}

async function keepFile(id: string, mime: string, data: ArrayBuffer) {
  if (!id || typeof mime !== 'string' || !(data instanceof ArrayBuffer) || data.byteLength > MAX_FILE) return;
  const file: StoredFile = { mime, data: toBase64(new Uint8Array(data)) };
  await chrome.storage.local.set({ [FILE_PREFIX + id]: file });
  queueSave({ id, file: { mime, size: data.byteLength } });
}

async function sendFile(id: string, req: number) {
  const f = (await chrome.storage.local.get(FILE_PREFIX + id))[FILE_PREFIX + id] as StoredFile | undefined;
  if (!f) return post({ type: 'file', req });
  const data = fromBase64(f.data).buffer;
  post({ type: 'file', req, mime: f.mime, data }, [data]);
}

window.addEventListener(
  'message',
  (e) => {
    if (e.source !== window || e.data?.type !== HANDSHAKE || !e.ports[0]) return;
    e.stopImmediatePropagation(); // the page never sees the port
    port?.close();
    port = e.ports[0];
    port.onmessage = (m: MessageEvent<FromPage>) => {
      const d = m.data;
      if (d?.type === 'health') void chrome.storage.local.set({ health: d.health });
      else if (d?.type === 'save') queueSave(d.entry);
      else if (d?.type === 'file') void keepFile(d.id, d.mime, d.data).catch((e) => console.warn('[WWE] could not keep file', e));
      else if (d?.type === 'file?') void sendFile(d.id, d.req);
      else if (d?.type === 'watch' && Array.isArray(d.ids)) void chrome.storage.local.set({ watch: d.ids });
      else if (d?.type === 'quick') void chrome.storage.local.set({ quick: quickReplies(d.items) });
      else if (d?.type === 'toggle' && d.key in DEFAULTS) void toggle(d.key);
    };
    void pushSettings();
    void pushAll();
  },
  true,
);

setTimeout(() => port || window.postMessage({ type: RETRY }, location.origin), 1000);

// The glass (Frosted, Liquid or Clear) and theme (System, Light or Dark) picked in settings, for the
// panels drawn on the page: the page shares this DOM, so attributes on <html> are enough (dom.ts reads
// them). Panels already open switch light or dark at once.
const setGlass = (stored: unknown) => {
  const ui = mergeUi(stored);
  const root = document.documentElement;
  root.dataset.wweGlass = ui.glass;
  root.dataset.wweTheme = ui.theme;
  const dark = ui.theme === 'system' ? !!document.body?.classList.contains('dark') || matchMedia('(prefers-color-scheme: dark)').matches : ui.theme === 'dark';
  document.querySelectorAll('.wwe-glass').forEach((e) => e.classList.toggle('wwe-dark', dark));
};
void chrome.storage.sync.get('ui').then((r) => setGlass(r.ui));

// Other tabs, and the saved-messages page (clear), change storage too.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && changes.settings) void pushSettings();
  if (area === 'sync' && changes.ui) setGlass(changes.ui.newValue);
  if (area !== 'local') return;
  const entries: Saved[] = [];
  const removed: string[] = [];
  for (const [k, c] of Object.entries(changes)) {
    if (!k.startsWith(SAVED_PREFIX)) continue;
    if (c.newValue) entries.push(c.newValue as Saved);
    else removed.push(k.slice(SAVED_PREFIX.length));
  }
  if (entries.length || removed.length) post({ type: 'saved', entries, removed });
  if (changes.watch) post({ type: 'watch', ids: (changes.watch.newValue as string[] | undefined) ?? [] });
  if (changes.quick) post({ type: 'quick', items: quickReplies(changes.quick.newValue) });
});
