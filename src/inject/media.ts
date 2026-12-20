// Media files of messages: fetched from WhatsApp's media servers and decrypted here, and kept
// for good in the extension's storage when a message is deleted or a view-once one is opened.

import { MAX_FILE } from '../shared/saved';
import { getSaved, putFile } from './store';
import type { Mod } from './wa';

// Media is stored encrypted on WhatsApp's media servers. The message carries the path and the key:
// HKDF-SHA256 turns the key into an IV, an AES key and a MAC key; the file is AES-CBC data plus a
// 10-byte HMAC (WhatsApp's media scheme, checked live Dec 2026). Old media is deleted from the
// servers (403); WhatsApp Web then has only what it cached, so it is reported as unavailable.
export const MEDIA_INFO: Record<string, string> = {
  image: 'WhatsApp Image Keys', sticker: 'WhatsApp Image Keys', video: 'WhatsApp Video Keys', gif: 'WhatsApp Video Keys',
  ptt: 'WhatsApp Audio Keys', audio: 'WhatsApp Audio Keys', document: 'WhatsApp Document Keys',
};
export const hasMedia = (msg: Mod) => !!(MEDIA_INFO[msg?.type] && msg.mediaKey && msg.directPath);
export async function mediaBytes(msg: Mod): Promise<Uint8Array<ArrayBuffer>> {
  const res = await fetch(`https://mmg.whatsapp.net${msg.directPath}`);
  if (!res.ok) throw new Error(res.status === 403 || res.status === 404 ? 'no longer on WhatsApp\'s servers' : `HTTP ${res.status}`);
  const file = new Uint8Array(await res.arrayBuffer());
  const raw = Uint8Array.from(atob(msg.mediaKey), (c) => c.charCodeAt(0));
  const base = await crypto.subtle.importKey('raw', raw, 'HKDF', false, ['deriveBits']);
  const keys = new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: new TextEncoder().encode(MEDIA_INFO[msg.type]) }, base, 112 * 8));
  const iv = keys.slice(0, 16);
  const data = file.slice(0, -10);
  const mac = await crypto.subtle.importKey('raw', keys.slice(48, 80), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', mac, new Uint8Array([...iv, ...data])));
  if (sig.slice(0, 10).some((b, i) => b !== file[file.length - 10 + i])) throw new Error('damaged download');
  const aes = await crypto.subtle.importKey('raw', keys.slice(16, 48), 'AES-CBC', false, ['decrypt']);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-CBC', iv }, aes, data));
}

const triedFiles = new Set<string>();
/** Keep a message's media file for good, one try per page load. Best effort: old media is gone from WhatsApp's servers. */
export function keepFile(msg: Mod | undefined) {
  const id: string | undefined = msg?.id?.id;
  if (!id || !hasMedia(msg!) || getSaved(id)?.file || triedFiles.has(id) || msg!.size > MAX_FILE) return;
  triedFiles.add(id);
  void mediaBytes(msg!).then(
    (bytes) => bytes.byteLength <= MAX_FILE && putFile(id, String(msg!.mimetype || 'application/octet-stream'), bytes),
    (e: Error) => console.warn('[WWE] could not keep media of', id, e.message),
  );
}
