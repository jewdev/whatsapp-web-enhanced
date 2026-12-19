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

/** Message ID -> the texts it had before each edit, oldest first. */
/**
 * A message kept for good in the extension's own storage (one key per message, like Glassgram):
 * it outlives WhatsApp's copy, which a logout, relink or history resync can replace or wipe.
 */
export interface Saved {
  id: string;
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
  /** A view-once photo or video; the media itself is stored under MEDIA_PREFIX + id. */
  viewOnce?: boolean;
}

export const SAVED_PREFIX = 'wwe.m.';
/** Kept view-once media, as a data: URL, one key per message. */
export const MEDIA_PREFIX = 'wwe.vo.';

/** ArrayBuffer -> data: URL, in chunks (one String.fromCharCode call per byte overflows the stack). */
export function dataUrl(data: ArrayBuffer, mime: string): string {
  const bytes = new Uint8Array(data);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${mime || 'application/octet-stream'};base64,${btoa(bin)}`;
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
export function exportName(title: string, at = new Date()): string {
  const name = title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim().slice(0, 80) || 'chat';
  return `WhatsApp chat - ${name} - ${at.toISOString().slice(0, 10)}.txt`;
}
