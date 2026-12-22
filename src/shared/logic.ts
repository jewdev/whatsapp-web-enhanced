// Pure helpers, kept free of WhatsApp internals so they can be unit tested.

export const DEVICES = ['iPhone', 'Android', 'Web'] as const;
export type Device = (typeof DEVICES)[number];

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

/**
 * A new WhatsApp Web message ID ("3EB0" + 18 hex digits) in the form `device` makes, read back by
 * deviceFromMsgId. Keeps WhatsApp's random digits, so IDs stay unique.
 */
export function msgIdForDevice(id: string, device: Device): string {
  if (device === 'Web' || !id.startsWith('3EB0')) return id;
  const random = id.slice(4);
  if (device === 'iPhone') return `3A${random}`;
  const more = crypto.getRandomValues(new Uint8Array(6));
  return `AC${random}${[...more].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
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

/**
 * Removes the "Forwarded" marks from an outgoing message's content, also inside wrappers such as a
 * document with a caption. A quoted message, and an AI reply (which WhatsApp always marks), stay as they are.
 */
export function dropForwardLabel(content: unknown): void {
  if (!content || typeof content !== 'object' || ArrayBuffer.isView(content)) return;
  for (const [key, value] of Object.entries(content)) {
    if (key === 'contextInfo' && value) {
      delete value.isForwarded;
      delete value.forwardingScore;
      delete value.forwardReachScore;
    } else if (key !== 'richResponseMessage') dropForwardLabel(value);
  }
}

export const REVOKE_SUBTYPES = ['sender_revoke', 'admin_revoke'];

/** The note above an edited message: every earlier text, oldest first (the bubble shows the latest). */
export function editHistory(versions: readonly string[]): string {
  return versions.map((v, i) => (i === 0 ? `✏️ Original: ${v}` : `✏️ Edit ${i}: ${v}`)).join('\n');
}

/** A saved reply: typing "/shortcut" as the whole message offers `text`. */
export interface QuickReply {
  shortcut: string;
  text: string;
}

/** Quick replies from storage or the page: well-formed ones only, shortcuts lowercase without spaces or "/". */
export function quickReplies(raw: unknown): QuickReply[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((q) => ({ shortcut: String(q?.shortcut ?? '').replace(/^\/+|\s+/g, '').toLowerCase().slice(0, 40), text: String(q?.text ?? '').slice(0, 4000) }))
    .filter((q) => q.shortcut && q.text.trim());
}

/** The replies to offer for what is typed: null unless the whole message is "/" plus a word. Exact match first. */
export function quickMatches(items: readonly QuickReply[], typed: string): QuickReply[] | null {
  const m = /^\/(\S*)$/.exec(typed.trim());
  if (!m) return null;
  const q = m[1].toLowerCase();
  return items.filter((i) => i.shortcut.startsWith(q)).sort((a, b) => Number(b.shortcut === q) - Number(a.shortcut === q));
}

/** Digits of a phone number typed with country code ("+1 (555) 010-0199", "00972 50..."), or null if it can't be one. */
export function phoneDigits(input: string): string | null {
  const s = input.trim().replace(/[\s().-]/g, '');
  const digits = s.replace(/^(\+|00)/, '');
  return /^[1-9]\d{6,14}$/.test(digits) ? digits : null;
}

/**
 * Fills {name} (the contact's first name), {date} and {time} in a quick reply. Without a name (a group,
 * or a number with no name) {name} stays as typed, so it shows in the message box before sending.
 */
export function fillReply(text: string, name: string | undefined, at = new Date()): string {
  const first = name?.trim().split(/\s+/)[0];
  return text.replace(/\{(name|date|time)\}/gi, (all, k: string) => {
    const key = k.toLowerCase();
    if (key === 'name') return first || all;
    return key === 'date' ? at.toLocaleDateString() : at.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  });
}
