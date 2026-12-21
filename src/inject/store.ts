// Page-side copy of what the extension keeps in chrome.storage.local, which the MAIN world cannot
// reach: saved messages, the contacts watched for online alerts and quick replies. Writes go to the content
// script over the private port (queued until it is connected); it sends back the stored state.

import type { QuickReply } from '../shared/logic';
import { mergeSaved, type Saved } from '../shared/saved';
import type { FeatureKey, FromPage, ToPage } from '../shared/settings';

const saved = new Map<string, Saved>();
let watched: string[] = [];
let quick: QuickReply[] = [];
type Send = (m: FromPage, transfer?: Transferable[]) => void;
let send: Send | undefined;
const queue: [FromPage, Transferable[]?][] = [];
let loaded = false;
const listeners = new Set<() => void>();
const fileWaits = new Map<number, (f: Blob | undefined) => void>();
let nextReq = 1;

function post(m: FromPage, transfer?: Transferable[]) {
  if (send) send(m, transfer);
  else queue.push([m, transfer]);
}

export function connectStore(fn: Send) {
  send = fn;
  queue.splice(0).forEach(([m, t]) => fn(m, t));
}

const changed = () => listeners.forEach((f) => f());
/** Call `fn` whenever saved messages change. Returns the undo. */
export function onSavedChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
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
    changed();
  } else if (m.type === 'watch') {
    watched = m.ids;
  } else if (m.type === 'quick') {
    quick = m.items;
  } else if (m.type === 'file') {
    fileWaits.get(m.req)?.(m.data && m.mime ? new Blob([m.data], { type: m.mime }) : undefined);
    fileWaits.delete(m.req);
  }
}

export const getSaved = (id: string): Saved | undefined => saved.get(id);
export const allSaved = (): Saved[] => [...saved.values()];

export function putSaved(entry: Saved) {
  saved.set(entry.id, mergeSaved(saved.get(entry.id), entry));
  post({ type: 'save', entry });
  changed();
}

/** Keep a message's media file for good. Hands `bytes` over: don't use them after. */
export function putFile(id: string, mime: string, bytes: Uint8Array<ArrayBuffer>) {
  saved.set(id, mergeSaved(saved.get(id), { id, file: { mime, size: bytes.byteLength } }));
  const data = bytes.byteLength === bytes.buffer.byteLength ? bytes.buffer : bytes.slice().buffer;
  post({ type: 'file', id, mime, data }, [data]);
  changed();
}

/** A kept media file, or undefined when there is none. */
export function getFile(id: string): Promise<Blob | undefined> {
  const req = nextReq++;
  return new Promise((resolve) => {
    fileWaits.set(req, resolve);
    post({ type: 'file?', id, req });
  });
}

/** Flip a feature's setting (its own hotkey, e.g. Alt+B for privacy blur). */
export const toggleFeature = (key: FeatureKey) => post({ type: 'toggle', key });

export const getQuick = (): readonly QuickReply[] => quick;

export function setQuick(items: QuickReply[]) {
  quick = items;
  post({ type: 'quick', items });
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
