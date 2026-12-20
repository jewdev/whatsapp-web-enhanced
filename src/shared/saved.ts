// What the extension keeps of a message, and how it is stored: one chrome.storage.local key per
// message (SAVED_PREFIX), and one per kept media file (FILE_PREFIX).

/**
 * A message kept for good in the extension's own storage (one key per message, like Glassgram):
 * it outlives WhatsApp's copy, which a logout, relink or history resync can replace or wipe.
 */
export interface Saved {
  id: string;
  /** WhatsApp's full message key ("false_chat@c.us_ID"), to open the chat at the message. */
  key?: string;
  chat?: string;
  chatName?: string;
  sender?: string;
  /** Sent time, seconds. */
  t?: number;
  type?: string;
  /** Latest known text (caption for media). */
  text?: string;
  /** Small base64 JPEG preview of media. */
  thumb?: string;
  status?: boolean;
  /** Earlier texts, oldest first. */
  edits?: { text: string; at: number }[];
  deleted?: { by: 'sender' | 'admin'; at: number };
  /** A view-once photo, video or voice message the extension had the phone resend. */
  viewOnce?: boolean;
  /** The media file itself is kept under FILE_PREFIX + id. */
  file?: { mime: string; size: number };
}

export const SAVED_PREFIX = 'wwe.m.';
/** A kept media file: `{ mime, data }`, data in base64 (chrome.storage holds JSON only). */
export const FILE_PREFIX = 'wwe.f.';
export interface StoredFile {
  mime: string;
  data: string;
}
/** Larger files are not kept: one storage write must stay well under Chrome's message size limit. */
export const MAX_FILE = 32 * 1024 * 1024;

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}
/** Fold `next` into `prev`: new non-empty fields win, edits add up (repeats skipped), the first delete stays. */
export function mergeSaved(prev: Saved | undefined, next: Saved): Saved {
  const out: Saved = { ...prev, id: next.id };
  for (const [k, v] of Object.entries(next) as [keyof Saved, unknown][]) {
    if (k !== 'edits' && k !== 'deleted' && v !== undefined && v !== '') (out as unknown as Record<string, unknown>)[k] = v;
  }
  const edits = [...(prev?.edits ?? [])];
  for (const e of next.edits ?? []) {
    if (e?.text && !edits.some((x) => x.text === e.text && x.at === e.at) && edits[edits.length - 1]?.text !== e.text) edits.push(e);
  }
  if (edits.length) out.edits = edits;
  const deleted = prev?.deleted ?? next.deleted;
  if (deleted) out.deleted = deleted;
  return out;
}

/** Every key in chrome.storage.local (extension pages and the content script only). */
export async function storedKeys(): Promise<string[]> {
  return (await chrome.storage.local.getKeys?.()) ?? Object.keys(await chrome.storage.local.get(null));
}
