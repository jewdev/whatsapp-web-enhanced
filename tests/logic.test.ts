import { describe, expect, it, vi } from 'vitest';
import { chatLine, crc32, extFor, fromBase64, mediaName, toBase64, phoneDigits, zip, deviceFromMsgId, editHistory, exportName, mergeSaved, mentionGroups, msgIdFromDataId, ownMsgKeys, serializedIds } from '../src/shared/logic';
import { connectStore, getFile, getSaved, putFile, receiveStore } from '../src/inject/store';
import { groupSaved } from '../src/shared/saved-view';
import { DEFAULTS, FEATURES, GROUPS, mergeSettings } from '../src/shared/settings';
import { mergeUi, UI_DEFAULTS } from '../src/shared/theme';
import { availableUpdate, compareVersions, parseReleases } from '../src/shared/updates';
import { FEATURES as HOOKS } from '../src/inject/features';

describe('deviceFromMsgId', () => {
  it('reads the ID shapes seen on live WhatsApp Web', () => {
    expect(deviceFromMsgId('3EB0C0FFEE1234567890AB')).toBe('Web');
    expect(deviceFromMsgId('3A05D2E4F6A8B0C2D4E6')).toBe('iPhone');
    expect(deviceFromMsgId('AC27' + 'F'.repeat(28))).toBe('Android');
    expect(deviceFromMsgId('004D' + '0'.repeat(28))).toBe('Android');
  });
  it('gives up on unknown shapes', () => {
    expect(deviceFromMsgId(undefined)).toBeNull();
    expect(deviceFromMsgId('ABCDEF')).toBeNull();
  });
});

it('msgIdFromDataId handles bare and full keys', () => {
  expect(msgIdFromDataId('3EB0ABC')).toBe('3EB0ABC');
  expect(msgIdFromDataId('true_972500000000@c.us_3EB0ABC')).toBe('3EB0ABC');
  expect(msgIdFromDataId('false_120363000@g.us_3A11_123456@lid')).toBe('3A11');
  expect(msgIdFromDataId(undefined)).toBeUndefined();
});

describe('mergeSaved', () => {
  it('adds edits, skips repeats, keeps the first delete and fills fields', () => {
    let r = mergeSaved(undefined, { id: 'A', text: 'two', edits: [{ text: 'one', at: 1 }] });
    r = mergeSaved(r, { id: 'A', edits: [{ text: 'one', at: 1 }] });
    r = mergeSaved(r, { id: 'A', text: 'three', edits: [{ text: 'two', at: 2 }], chatName: '' });
    r = mergeSaved(r, { id: 'A', deleted: { by: 'sender', at: 5 } });
    r = mergeSaved(r, { id: 'A', deleted: { by: 'admin', at: 9 }, sender: 'Rom' });
    expect(r).toEqual({ id: 'A', text: 'three', sender: 'Rom', edits: [{ text: 'one', at: 1 }, { text: 'two', at: 2 }], deleted: { by: 'sender', at: 5 } });
  });
});

it('editHistory lists every earlier text', () => {
  expect(editHistory(['a'])).toBe('✏️ Original: a');
  expect(editHistory(['a', 'b', 'c'])).toBe('✏️ Original: a\n✏️ Edit 1: b\n✏️ Edit 2: c');
});

describe('mentionGroups', () => {
  it('finds @admins as a word', () => {
    expect(mentionGroups('@admins look')).toEqual(['admins']);
    expect(mentionGroups('hey @Admins')).toEqual(['admins']);
  });
  it('ignores look-alikes, @everyone (WhatsApp has @all) and non-text', () => {
    expect(mentionGroups('mail me@admins.com')).toEqual([]);
    expect(mentionGroups('@adminsx')).toEqual([]);
    expect(mentionGroups('hi @everyone')).toEqual([]);
    expect(mentionGroups(undefined)).toEqual([]);
  });
});

it('serializedIds accepts Wids and strings, dedupes', () => {
  expect(serializedIds([{ _serialized: '1@c.us' }, '2@c.us', '1@c.us', null, 5])).toEqual(['1@c.us', '2@c.us']);
  expect(serializedIds(undefined)).toEqual([]);
});

it('ownMsgKeys builds fromMe keys', () => {
  expect(ownMsgKeys('9@c.us', ['A', 'B'])).toEqual(['true_9@c.us_A', 'true_9@c.us_B']);
});

describe('settings', () => {
  it('merges stored values over defaults and drops junk', () => {
    expect(mergeSettings({ keepDeleted: false, bogus: true, keepEdited: 'yes' })).toEqual({ ...DEFAULTS, keepDeleted: false });
    expect(mergeSettings(undefined)).toEqual(DEFAULTS);
  });
  it('risky features are off by default', () => {
    for (const f of FEATURES.filter((f) => f.risky)) expect(DEFAULTS[f.key]).toBe(false);
  });
  it('every setting has exactly one hook and one popup entry', () => {
    const keys = Object.keys(DEFAULTS).sort();
    expect(HOOKS.map((h) => h.key).sort()).toEqual(keys);
    expect(FEATURES.map((f) => f.key).sort()).toEqual(keys);
  });
});

// The hooks touch a few browser globals; Node has none, so give them inert stand-ins.
const mem = new Map<string, string>();
Object.assign(globalThis, {
  MutationObserver: class { observe() {} disconnect() {} },
  requestAnimationFrame: () => 0,
  document: { querySelectorAll: () => [], documentElement: {} },
  localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v), removeItem: (k: string) => mem.delete(k) },
});

const sent: any[] = [];
connectStore((m) => sent.push(m));
receiveStore({ type: 'saved', all: true, entries: [] });
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('hooks restore originals', () => {
  it('keepDeleted rewrites revokes, drops status deletes, saves the original and undoes cleanly', async () => {
    const calls: unknown[][] = [];
    const orig = (msgs: unknown[]) => calls.push(msgs);
    const mod: Record<string, any> = { processRenderableMessages: orig };
    const db: Record<string, any> = { processRevokeMsgsAndGetCleanupEligibleKeys: (items: unknown[]) => items };
    const action: Record<string, any> = { revoke: () => 'revoked' };
    const stored = { id: { id: 'ORIG', remote: '9@c.us', fromMe: false }, type: 'chat', body: 'hello', t: 7, notifyName: 'Rom' };
    const Msg = { get: () => undefined, getModelsArray: () => [stored], getMessagesById: async () => ({ messages: [] }) };
    const undo = HOOKS.find((h) => h.key === 'keepDeleted')!.enable({ WAWebMessageProcessRenderable: mod, WAWebDBProcessRevokeMsgs: db, WAWebRevokeMsgAction: action, WAWebCollections: { Msg, Chat: { get: () => ({ formattedTitle: 'Rom' }) } } });
    const msg: Record<string, any> = { subtype: 'sender_revoke', from: 'x', protocolMessageKey: { id: 'ORIG' } };
    const status: Record<string, any> = { subtype: 'sender_revoke', from: 'status@broadcast', protocolMessageKey: { id: 'ST' } };
    mod.processRenderableMessages([msg, status]);
    expect(msg).toMatchObject({ type: 'chat', quotedStanzaID: 'ORIG', quotedParticipant: 'x' });
    expect(msg.subtype).toBeUndefined();
    expect(calls).toEqual([[msg]]);
    // A delete from another device is dropped; one made on this tab (revoke ran first) passes.
    const key = (id: string) => ({ id, _serialized: `true_x_${id}` });
    action.revoke({}, { msgKey: key('LOCAL') });
    const kept = db.processRevokeMsgsAndGetCleanupEligibleKeys([
      { subtype: 'sender_revoke', revokeMsgKey: key('LOCAL') },
      { subtype: 'admin_revoke', revokeMsgKey: key('OTHER') },
      { subtype: 'something_else' },
    ]);
    expect(kept.map((r: any) => r.revokeMsgKey?.id ?? r.subtype)).toEqual(['LOCAL', 'something_else']);
    await flush();
    expect(getSaved('ORIG')).toMatchObject({ text: 'hello', sender: 'Rom', chat: '9@c.us', chatName: 'Rom', t: 7, deleted: { by: 'sender' } });
    expect(getSaved('OTHER')?.deleted?.by).toBe('admin');
    expect(getSaved('LOCAL')).toBeUndefined();
    expect(sent.some((m) => m.type === 'save' && m.entry.id === 'ORIG')).toBe(true);
    undo();
    expect(mod.processRenderableMessages).toBe(orig);
  });
  it('keepEdited saves the text an edit replaces, from both edit paths and from the database', async () => {
    const original = { id: { id: 'M1' }, body: 'before' };
    const order: string[] = [];
    const edits: Record<string, any> = {
      processEditProtocolMsgs: (x: unknown) => (order.push('applied'), x),
      updateMessageEditsLocally: (x: unknown) => x,
    };
    const Msg = { get: () => undefined, getModelsArray: () => [original], getMessagesById: async () => (order.push('read'), { messages: [{ id: { id: 'M4' }, body: 'on disk' }] }) };
    const undo = HOOKS.find((h) => h.key === 'keepEdited')!.enable({ WAWebDBProcessEditProtocolMsgs: edits, WAWebCollections: { Msg } });
    edits.processEditProtocolMsgs([{ protocolMessageKey: { id: 'M1' }, body: 'after', t: 3 }]);
    edits.updateMessageEditsLocally([{ parentMsg: { id: { id: 'M2' }, body: 'old' }, protocolMsg: { body: 'new' } }]);
    edits.updateMessageEditsLocally([{ parentMsg: { id: { id: 'M3' }, body: 'same' }, protocolMsg: { body: 'same' } }]);
    await edits.processEditProtocolMsgs([{ protocolMessageKey: { id: 'M4' }, body: 'edited' }]);
    expect(getSaved('M1')).toMatchObject({ text: 'after', edits: [{ text: 'before', at: 3 }] });
    expect(getSaved('M2')?.edits?.map((e) => e.text)).toEqual(['old']);
    expect(getSaved('M3')).toBeUndefined();
    expect(getSaved('M4')?.edits?.map((e) => e.text)).toEqual(['on disk']);
    expect(order).toEqual(['applied', 'read', 'applied']); // the database is read before the edit overwrites it
    undo();
  });

  it('privacy blocks swallow the call and restore it', async () => {
    let sent = 0;
    const orig = () => ++sent;
    const job: Record<string, any> = { markChatRead: orig, markEditedMsgsRead: orig, markStatusRead: orig };
    const undo = HOOKS.find((h) => h.key === 'noReadReceipts')!.enable({ WAWebSendReadReceiptJob: job });
    await job.markChatRead('chat');
    job.markStatusRead('status'); // not part of this feature
    expect(sent).toBe(1);
    undo();
    expect(job.markChatRead).toBe(orig);
  });

  it('limit overrides restore the old value', () => {
    const mod = { MULTICAST_LIMIT_GLOBAL: 5 };
    const undo = HOOKS.find((h) => h.key === 'unlimitedForward')!.enable({ WAWebServerPropConstants: mod });
    expect(mod.MULTICAST_LIMIT_GLOBAL).toBe(Infinity);
    undo();
    expect(mod.MULTICAST_LIMIT_GLOBAL).toBe(5);
  });

  it('keepViewOnce asks the phone to resend view-once placeholders once connected, retries the unanswered, and stops on undo', async () => {
    vi.useFakeTimers();
    const requests: any[] = [];
    const handlers = new Set<any>();
    const msg = (id: string, extra: any = {}) => ({ id: { id, fromMe: false }, t: Math.floor(Date.now() / 1000), type: 'ciphertext', subtype: 'view_once_unavailable_fanout', ...extra });
    const live = new Map<string, any>();
    const Msg = { getModelsArray: () => [msg('A'), msg('B', { subtype: 'fanout' }), msg('C', { id: { id: 'C', fromMe: true } }), msg('OLD', { t: 1 })], get: (k: any) => live.get(k.id), on: (_: string, f: any) => handlers.add(f), off: (_: string, f: any) => handlers.delete(f) };
    const Socket = { state: 'OPENING' };
    const undo = HOOKS.find((h) => h.key === 'keepViewOnce')!.enable({
      WAWebSendNonMessageDataRequest: { sendPeerDataOperationRequest: (type: any, arg: any) => requests.push([type, arg.msgKeys.map((k: any) => k.id)]) },
      'WAWebProtobufsE2E.pb': { Message$PeerDataOperationRequestType: { PLACEHOLDER_MESSAGE_RESEND: 7 } },
      WAWebCollections: { Msg, Chat: { getActive: () => undefined } },
      WAWebSocketModel: { Socket },
    });
    handlers.forEach((f) => f(msg('D')));
    handlers.forEach((f) => f(msg('A'))); // already asked
    vi.advanceTimersByTime(5000);
    expect(requests).toEqual([]); // not connected yet
    Socket.state = 'CONNECTED';
    vi.advanceTimersByTime(2000);
    expect(requests).toEqual([[7, ['A', 'D']]]);
    live.set('A', msg('A', { type: 'ptt', subtype: undefined })); // answered
    live.set('D', msg('D')); // still waiting
    vi.advanceTimersByTime(25_000);
    expect(requests).toEqual([[7, ['A', 'D']], [7, ['D']]]);
    vi.advanceTimersByTime(200_000);
    expect(requests.length).toBe(4); // gives up after 4 tries
    undo();
    expect(handlers.size).toBe(0);
    vi.useRealTimers();
  });

  it('pinMore raises the chat pin limit, not the channel one', () => {
    const bridge: Record<string, any> = { getPinLimit: (c: any) => (c.isNewsletter() ? 2 : 3) };
    const undo = HOOKS.find((h) => h.key === 'pinMore')!.enable({ WAWebChatPinBridge: bridge, WAWebPinChatLimits: { MAX_PINNED_CHATS_PREMIUM: 20 } });
    expect(bridge.getPinLimit({ isNewsletter: () => false })).toBe(20);
    expect(bridge.getPinLimit({ isNewsletter: () => true })).toBe(2);
    undo();
    expect(bridge.getPinLimit({ isNewsletter: () => false })).toBe(3);
  });
});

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

describe('ui and updates', () => {
  it('mergeUi keeps known values only', () => {
    expect(mergeUi({ theme: 'dark', glass: 'neon', animations: 'yes', extra: 1 })).toEqual({ ...UI_DEFAULTS, theme: 'dark' });
    expect(mergeUi(null)).toEqual(UI_DEFAULTS);
  });
  it('finds the newest published release, honours skip', () => {
    const releases = parseReleases([
      { tag_name: 'v0.2.0', html_url: 'u2', draft: false, prerelease: false, assets: [{ name: 'whatsapp-web-enhanced.zip', browser_download_url: 'z2' }] },
      { tag_name: 'v0.3.0-beta', html_url: 'u3', draft: false, prerelease: true },
      { tag_name: 'v0.10.0', html_url: 'u10', draft: false, prerelease: false },
      { tag_name: 'v9.0.0', html_url: 'd', draft: true, prerelease: false },
    ]);
    expect(releases.map((r) => r.version)).toEqual(['0.10.0', '0.2.0']);
    expect(releases[1].zipUrl).toBe('z2');
    expect(availableUpdate({ releases }, '0.1.0')?.version).toBe('0.10.0');
    expect(availableUpdate({ releases, skipped: '0.10.0' }, '0.1.0')).toBeUndefined();
    expect(availableUpdate({ releases }, '0.10.0')).toBeUndefined();
    expect(compareVersions('1.2', '1.2.0')).toBe(0);
  });
  it('every feature sits in a known group, risky ones in "Use with care"', () => {
    for (const f of FEATURES) {
      expect(GROUPS.some((g) => g.key === f.group)).toBe(true);
      expect(f.group === 'risky').toBe(!!f.risky);
    }
  });
});


describe('message a number', () => {
  it('takes numbers with country code in common formats', () => {
    expect(phoneDigits('+1 (555) 010-0199')).toBe('15550100199');
    expect(phoneDigits('00972 50-123-4567')).toBe('972501234567');
    expect(phoneDigits('972501234567')).toBe('972501234567');
  });
  it('refuses what cannot be a number', () => {
    for (const bad of ['', 'hello', '12345', '0501234567', '+1234567890123456', '12a4567890']) expect(phoneDigits(bad)).toBeNull();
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

describe('kept media files', () => {
  it('base64 round-trips binary data of any size', () => {
    const bytes = Uint8Array.from({ length: 100_000 }, (_, i) => (i * 31) % 256);
    expect(fromBase64(toBase64(bytes))).toEqual(bytes);
    expect(toBase64(new Uint8Array())).toBe('');
  });

  it('putFile marks the message and hands the bytes to the content script; getFile resolves its answer', async () => {
    const bytes = new Uint8Array([1, 2, 3]);
    putFile('F1', 'audio/ogg', bytes);
    expect(getSaved('F1')?.file).toEqual({ mime: 'audio/ogg', size: 3 });
    const out = sent.find((m) => m.type === 'file' && m.id === 'F1');
    expect(out).toMatchObject({ mime: 'audio/ogg' });
    expect(new Uint8Array(out.data)).toEqual(new Uint8Array([1, 2, 3]));
    const wait = getFile('F1');
    const ask = sent.find((m) => m.type === 'file?' && m.id === 'F1');
    receiveStore({ type: 'file', req: ask.req, mime: 'audio/ogg', data: new Uint8Array([9]).buffer });
    const blob = await wait;
    expect(blob?.type).toBe('audio/ogg');
    expect(new Uint8Array(await blob!.arrayBuffer())).toEqual(new Uint8Array([9]));
    const none = getFile('NOPE');
    receiveStore({ type: 'file', req: sent.find((m) => m.type === 'file?' && m.id === 'NOPE').req });
    expect(await none).toBeUndefined();
  });
});

it('groupSaved filters, searches edits too, sorts newest first and groups by chat', () => {
  const all = [
    { id: '1', chatName: 'Rom', t: 1, text: 'old', deleted: { by: 'sender' as const, at: 10 } },
    { id: '2', chatName: 'Rom', t: 5, text: 'new', edits: [{ text: 'secret', at: 4 }] },
    { id: '3', chat: '972500000000@c.us', t: 3, viewOnce: true },
    { id: '4', status: true, t: 2, text: 'story' },
  ];
  expect(groupSaved(all, '', 'all').map(([n, ms]) => [n, ms.map((m) => m.id)])).toEqual([
    ['Rom', ['1', '2']],
    ['972500000000', ['3']],
    ['Statuses', ['4']],
  ]);
  expect(groupSaved(all, 'SECRET', 'all').flatMap(([, ms]) => ms.map((m) => m.id))).toEqual(['2']);
  expect(groupSaved(all, '', 'deleted').flatMap(([, ms]) => ms.map((m) => m.id))).toEqual(['1']);
  expect(groupSaved(all, '', 'viewOnce').flatMap(([, ms]) => ms.map((m) => m.id))).toEqual(['3']);
  expect(groupSaved(all, '', 'edited').flatMap(([, ms]) => ms.map((m) => m.id))).toEqual(['2']);
});
