import { describe, expect, it } from 'vitest';
import { chatLine, crc32, exportName, extFor, mediaName, zip } from '../src/shared/export';

describe('chat export', () => {
  it('formats lines with sender, media type and caption', () => {
    expect(chatLine({ t: 0, sender: 'Dana', type: 'chat', text: 'hi' })).toBe('[?] Dana: hi');
    expect(chatLine({ t: 1, sender: 'You', type: 'image', text: 'beach' }, 'en-GB')).toMatch(/^\[01\/01\/1970, \d\d:\d\d:01\] You: <image> beach$/);
    expect(chatLine({ t: 1, type: 'ptt' })).toMatch(/\] \?: <ptt>$/);
  });
  it('makes a safe file name', () => {
    expect(exportName('a/b:c*?', new Date('2026-12-19T10:00:00Z'))).toBe('WhatsApp chat - a b c - 2026-12-19.txt');
    expect(exportName('  ', new Date('2026-12-19T10:00:00Z'))).toBe('WhatsApp chat - chat - 2026-12-19.txt');
  });
});

describe('media export', () => {
  it('names files by time, type and counter, keeping document names', () => {
    expect(extFor('audio/ogg; codecs=opus')).toBe('ogg');
    expect(extFor('image/jpeg')).toBe('jpg');
    expect(extFor(undefined)).toBe('bin');
    expect(mediaName({ t: 1766154725, type: 'ptt', mimetype: 'audio/ogg; codecs=opus' }, 3)).toBe('2025-12-19 14-32-05 ptt 3.ogg');
    expect(mediaName({ t: 1766154725, type: 'document', filename: 'a/b.pdf' }, 1)).toBe('2025-12-19 14-32-05 1 a b.pdf');
  });
  it('computes CRC-32', () => {
    expect(crc32(new TextEncoder().encode('hello'))).toBe(0x3610a686);
  });
  it('writes a stored ZIP whose directory lists every file', () => {
    const files = [{ name: 'chat.txt', data: new TextEncoder().encode('hi') }, { name: 'media/ü.jpg', data: new Uint8Array([255, 216, 255]) }];
    const z = zip(files);
    const v = new DataView(z.buffer);
    expect(v.getUint32(0, true)).toBe(0x04034b50);
    const end = z.length - 22;
    expect(v.getUint32(end, true)).toBe(0x06054b50);
    expect(v.getUint16(end + 10, true)).toBe(2);
    const dirAt = v.getUint32(end + 16, true);
    expect(v.getUint32(dirAt, true)).toBe(0x02014b50);
    expect(v.getUint32(dirAt + 16, true)).toBe(crc32(files[0].data));
  });
});
