// Pure helpers, kept free of WhatsApp internals so they can be unit tested.

export type Device = 'iPhone' | 'Android' | 'Web';

/**
 * Guess the sender's client from the message ID it generated (checked on live data, Dec 2026):
 * iPhone IDs are 20 chars starting "3A", Web/Desktop ones start "3EB0", Android ones are 32 hex chars.
 */
export function deviceFromMsgId(id: string | undefined): Device | null {
  if (!id) return null;
  if (id.startsWith('3EB0')) return 'Web';
  if (id.startsWith('3A') && id.length <= 22) return 'iPhone';
  if (id.length >= 32) return 'Android';
  return null;
}

/** A row's `data-id` is the bare message ID, or "fromMe_chat@server_id[_participant@server]". */
export function msgIdFromDataId(dataId: string | undefined): string | undefined {
  return dataId?.split('_').find((p) => p && !p.includes('@') && p !== 'true' && p !== 'false');
}

export type MentionGroup = 'admins';

/** Which member lists a message body asks to mention. */
export function mentionGroups(body: unknown): MentionGroup[] {
  if (typeof body !== 'string') return [];
  const out: MentionGroup[] = [];
  if (/(^|\s)@admins\b/i.test(body)) out.push('admins');
  return out;
}

/** Turn a list of member entries (Wid objects or "123@c.us" strings) into unique serialized IDs. */
export function serializedIds(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const ids = list.map((p) => (typeof p === 'string' ? p : (p as { _serialized?: unknown })?._serialized)).filter((s): s is string => typeof s === 'string');
  return [...new Set(ids)];
}

/** Serialized keys of messages *we* sent to `chat`, in WhatsApp's "fromMe_remote_id" form. */
export function ownMsgKeys(chat: string, ids: readonly string[]): string[] {
  return ids.map((id) => `true_${chat}_${id}`);
}

export const REVOKE_SUBTYPES = ['sender_revoke', 'admin_revoke'];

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

/** The note above an edited message: every earlier text, oldest first (the bubble shows the latest). */
export function editHistory(versions: readonly string[]): string {
  return versions.map((v, i) => (i === 0 ? `✏️ Original: ${v}` : `✏️ Edit ${i}: ${v}`)).join('\n');
}

/** One message as a line of an exported chat: "[date, time] Sender: text". Media without a caption shows its type. */
export function chatLine(m: { t?: number; sender?: string; type?: string; text?: string }, locale?: string): string {
  const when = m.t ? new Date(m.t * 1000).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'medium' }) : '?';
  const media = m.type && m.type !== 'chat' ? `<${m.type}>` : '';
  const text = [media, m.text ?? ''].filter(Boolean).join(' ');
  return `[${when}] ${m.sender ?? '?'}: ${text}`;
}

/** A safe file name for an exported chat. */
export function exportName(title: string, at = new Date(), ext = 'txt'): string {
  const name = title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim().slice(0, 80) || 'chat';
  return `WhatsApp chat - ${name} - ${at.toISOString().slice(0, 10)}.${ext}`;
}

/** Digits of a phone number typed with country code ("+1 (555) 010-0199", "00972 50..."), or null if it can't be one. */
export function phoneDigits(input: string): string | null {
  const s = input.trim().replace(/[\s().-]/g, '');
  const digits = s.replace(/^(\+|00)/, '');
  return /^[1-9]\d{6,14}$/.test(digits) ? digits : null;
}

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
  'video/mp4': 'mp4', 'video/3gpp': '3gp', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/aac': 'aac', 'audio/amr': 'amr',
  'application/pdf': 'pdf',
};
/** File extension for a MIME type ("audio/ogg; codecs=opus" -> "ogg"). */
export function extFor(mime: string | undefined, fallback = 'bin'): string {
  const base = (mime ?? '').split(';')[0].trim().toLowerCase();
  return EXT[base] ?? (/^[a-z]+\/([a-z0-9]{2,5})$/.exec(base)?.[1] || fallback);
}

/** File name for a message's media: its time, type and a counter, e.g. "2026-12-19 14-32-05 ptt 3.ogg". Documents keep their own name. */
export function mediaName(m: { t?: number; type?: string; mimetype?: string; filename?: string }, n: number): string {
  const when = m.t ? new Date(m.t * 1000).toISOString().slice(0, 19).replace('T', ' ').replace(/:/g, '-') : 'unknown';
  const own = m.filename?.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim().slice(0, 80);
  return own ? `${when} ${n} ${own}` : `${when} ${m.type ?? 'media'} ${n}.${extFor(m.mimetype)}`;
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of data) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * A ZIP of `files`, stored without compression (photos, voice and video are compressed already).
 * shortcut: no ZIP64, so the whole archive must stay under 4 GB; fine for one chat's loaded media.
 */
export function zip(files: { name: string; data: Uint8Array }[]): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const crc = crc32(f.data);
    const head = new DataView(new ArrayBuffer(30));
    head.setUint32(0, 0x04034b50, true);
    head.setUint16(4, 20, true);
    head.setUint16(6, 0x0800, true); // UTF-8 names
    head.setUint32(14, crc, true);
    head.setUint32(18, f.data.length, true);
    head.setUint32(22, f.data.length, true);
    head.setUint16(26, name.length, true);
    const dir = new DataView(new ArrayBuffer(46));
    dir.setUint32(0, 0x02014b50, true);
    dir.setUint16(4, 20, true);
    dir.setUint16(6, 20, true);
    dir.setUint16(8, 0x0800, true);
    dir.setUint32(16, crc, true);
    dir.setUint32(20, f.data.length, true);
    dir.setUint32(24, f.data.length, true);
    dir.setUint16(28, name.length, true);
    dir.setUint32(42, offset, true);
    parts.push(new Uint8Array(head.buffer), name, f.data);
    central.push(new Uint8Array(dir.buffer), name);
    offset += 30 + name.length + f.data.length;
  }
  const size = central.reduce((n, p) => n + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of all) out.set(p, at), (at += p.length);
  return out;
}
