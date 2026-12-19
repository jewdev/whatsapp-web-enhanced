// Page-side copy of what the extension keeps in chrome.storage.local, which the MAIN world cannot
// reach: saved messages and the contacts watched for online alerts. Writes go to the content
// script over the private port (queued until it is connected); it sends back the stored state.

import { mergeSaved, type Saved } from '../shared/logic';
import type { FeatureKey, FromPage, ToPage } from '../shared/settings';

const saved = new Map<string, Saved>();
let watched: string[] = [];
let send: ((m: FromPage) => void) | undefined;
const queue: FromPage[] = [];
let loaded = false;

function post(m: FromPage) {
  if (send) send(m);
  else queue.push(m);
}

export function connectStore(fn: (m: FromPage) => void) {
  send = fn;
  queue.splice(0).forEach(fn);
}

/** Apply a message from the content script. */
export function receiveStore(m: ToPage) {
  if (m.type === 'saved') {
    if (m.all) saved.clear();
    for (const id of m.removed ?? []) saved.delete(id);
    for (const e of m.entries) saved.set(e.id, mergeSaved(saved.get(e.id), e));
    if (m.all && !loaded) {
      loaded = true;
      migrate();
    }
  } else if (m.type === 'watch') {
    watched = m.ids;
  } else if (m.type === 'media') {
    mediaWaits.get(m.id)?.(m.url);
    mediaWaits.delete(m.id);
  }
}

export const getSaved = (id: string): Saved | undefined => saved.get(id);

export function putSaved(entry: Saved) {
  saved.set(entry.id, mergeSaved(saved.get(entry.id), entry));
  post({ type: 'save', entry });
}

/** Flip a feature's setting (its own hotkey, e.g. Alt+B for privacy blur). */
export const toggleFeature = (key: FeatureKey) => post({ type: 'toggle', key });

const mediaWaits = new Map<string, (url: string | undefined) => void>();
/** The kept copy of a view-once message, as a data: URL. */
export function getMedia(id: string): Promise<string | undefined> {
  return new Promise((resolve) => {
    mediaWaits.get(id)?.(undefined);
    mediaWaits.set(id, resolve);
    post({ type: 'getMedia', id });
  });
}

/** Keep a view-once photo or video (the bytes move to the content script). */
export function keepMedia(entry: Saved, mime: string, data: ArrayBuffer) {
  saved.set(entry.id, mergeSaved(saved.get(entry.id), { ...entry, viewOnce: true }));
  if (send) send({ type: 'keepMedia', entry, mime, data });
}

export const getWatched = (): readonly string[] => watched;

export function setWatched(ids: string[]) {
  watched = ids;
  post({ type: 'watch', ids });
}

/** Notes from before the archive lived in the page's localStorage (0.1.0). Move them over once. */
function migrate() {
  try {
    const originals = JSON.parse(localStorage.getItem('wwe.originals') ?? '{}') as Record<string, string[]>;
    for (const [id, texts] of Object.entries(originals ?? {})) putSaved({ id, edits: texts.map((text) => ({ text, at: 0 })) });
    const deleted = JSON.parse(localStorage.getItem('wwe.deleted') ?? '{}') as Record<string, string[]>;
    for (const [id, [sub]] of Object.entries(deleted ?? {})) putSaved({ id, deleted: { by: sub === 'admin_revoke' ? 'admin' : 'sender', at: 0 } });
    localStorage.removeItem('wwe.originals');
    localStorage.removeItem('wwe.deleted');
  } catch (e) {
    console.warn('[WWE] could not move old notes', e);
  }
}
