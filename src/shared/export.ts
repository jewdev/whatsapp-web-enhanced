// Chat export: text lines, file names and the ZIP that holds the media. Pure, unit tested.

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
