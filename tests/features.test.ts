import { describe, expect, it, vi } from 'vitest';
import { FEATURES as HOOKS } from '../src/inject/features';
import { connectStore, getFile, getSaved, putFile, receiveStore } from '../src/inject/store';
import { DEVICES, deviceFromMsgId, type Device } from '../src/shared/logic';
import type { Mods } from '../src/inject/wa';
import { DEFAULTS, type FeatureKey } from '../src/shared/settings';

// The hooks touch a few browser globals; Node has none, so give them inert stand-ins.
const mem = new Map<string, string>();
Object.assign(globalThis, {
  MutationObserver: class { observe() {} disconnect() {} },
  requestAnimationFrame: () => 0,
  document: { querySelectorAll: () => [], documentElement: {} },
  localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v), removeItem: (k: string) => mem.delete(k) },
});

const enable = (key: FeatureKey, mods: Mods, settings = () => DEFAULTS) => HOOKS.find((h) => h.key === key)!.enable(mods, settings);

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
    const undo = enable('keepDeleted', { WAWebMessageProcessRenderable: mod, WAWebDBProcessRevokeMsgs: db, WAWebRevokeMsgAction: action, WAWebCollections: { Msg, Chat: { get: () => ({ formattedTitle: 'Rom' }) } } });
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
    const undo = enable('keepEdited', { WAWebDBProcessEditProtocolMsgs: edits, WAWebCollections: { Msg } });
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
    const undo = enable('noReadReceipts', { WAWebSendReadReceiptJob: job });
    await job.markChatRead('chat');
    job.markStatusRead('status'); // not part of this feature
    expect(sent).toBe(1);
    undo();
    expect(job.markChatRead).toBe(orig);
  });

  it('spoofDevice gives new messages IDs of the picked device, follows a new pick and restores the original', async () => {
    const orig = async () => '3EB0C0FFEE1234567890AB';
    const mod: Record<string, any> = { getMsgKeyNewSHA256Id: orig };
    const settings = { ...DEFAULTS, spoofDevice: 'iPhone' as Device };
    const undo = enable('spoofDevice', { WAWebMsgKeyNewId: mod }, () => settings);
    expect(await mod.getMsgKeyNewSHA256Id()).toBe('3AC0FFEE1234567890AB');
    settings.spoofDevice = 'Android';
    expect(await mod.getMsgKeyNewSHA256Id()).toMatch(/^ACC0FFEE1234567890AB[0-9A-F]{12}$/);
    for (const d of DEVICES) {
      settings.spoofDevice = d;
      expect(deviceFromMsgId(await mod.getMsgKeyNewSHA256Id())).toBe(d);
    }
    undo();
    expect(mod.getMsgKeyNewSHA256Id).toBe(orig);
  });

  it('noForwardLabel removes the marks from sent content, not from quotes, AI replies or reports', () => {
    const marks = { isForwarded: true, forwardingScore: 6 };
    let richReply = true;
    const build = () => ({
      extendedTextMessage: { text: 'hi', contextInfo: { ...marks, expiration: 60, quotedMessage: { imageMessage: { contextInfo: { ...marks } } } } },
      documentWithCaptionMessage: { message: { documentMessage: { mediaKey: new Uint8Array(4), contextInfo: { ...marks } } } },
      ...(richReply && { richResponseMessage: { contextInfo: { ...marks } } }),
      conversation: null,
    });
    const mod: Record<string, any> = { createMsgProtobuf: build };
    const stored: unknown[] = [];
    const undo = enable('noForwardLabel', { WAWebE2EProtoGenerator: mod, WAWebDBUpdateMessageTable: { updateMessageTable: async (id: any, v: unknown) => stored.push([id.id, v]) } });
    const msg = (id: string, extra = {}): Record<string, any> => ({ id: { id, fromMe: true }, ...marks, ...extra, set(v: object) { Object.assign(this, v); } });
    const out = mod.createMsgProtobuf({}, {});
    expect(out.extendedTextMessage).toEqual({ text: 'hi', contextInfo: { expiration: 60, quotedMessage: { imageMessage: { contextInfo: marks } } } });
    expect(out.documentWithCaptionMessage.message.documentMessage).toEqual({ mediaKey: new Uint8Array(4), contextInfo: {} });
    expect(out.richResponseMessage.contextInfo).toEqual(marks);
    expect(mod.createMsgProtobuf({}, {}, 'report')).toEqual(build());
    // Our own copy loses the label too, on screen and in the database, except where WhatsApp needs the flag.
    const plain = { isForwarded: false, forwardingScore: 0 };
    const [own, ai, buttons, theirs, reported] = [msg('OWN'), msg('AI'), msg('BTN', { dynamicReplyButtons: [{}] }), msg('IN', { id: { id: 'IN', fromMe: false } }), msg('REP')];
    mod.createMsgProtobuf(ai, {});
    mod.createMsgProtobuf(reported, {}, 'report');
    richReply = false;
    [own, buttons, theirs].forEach((x) => mod.createMsgProtobuf(x, {}));
    expect(own).toMatchObject(plain);
    for (const x of [ai, buttons, theirs, reported]) expect(x).toMatchObject(marks);
    expect(stored).toEqual([['OWN', plain]]);
    undo();
    expect(mod.createMsgProtobuf).toBe(build);
  });

  it('hdPhotos sends chat photos at HD size, whatever theirs is, and leaves profile pictures alone', () => {
    const orig = (_: unknown, size: unknown) => size;
    const mod: Record<string, any> = { processRawImage: orig };
    const props: Record<string, number> = { web_image_max_edge: 1600, original_quality_image_min_edge: 2560 };
    const undo = enable('hdPhotos', { WAWebMediaDataUtils: mod, WAWebABProps: { getABPropConfigValue: (k: string) => props[k] } });
    expect(mod.processRawImage('f', { maxDimension: 1600, transparency: true })).toEqual({ maxDimension: 2560, minDimension: 2560, transparency: true });
    expect(mod.processRawImage('f', { maxDimension: 4096 })).toEqual({ maxDimension: 4096, minDimension: 4096 });
    expect(mod.processRawImage('f', { maxDimension: 640, minDimension: 192 })).toEqual({ maxDimension: 640, minDimension: 192 });
    undo();
    expect(mod.processRawImage).toBe(orig);
  });

  it('chatTheme draws chats in the picked theme, redraws the open chat and restores the original', () => {
    vi.useFakeTimers();
    const orig = (theme: unknown) => theme;
    const mod: Record<string, any> = { useResolvedChatTheme: orig };
    const redraws: unknown[] = [];
    const settings = { ...DEFAULTS, chatTheme: 'Royal-Blue' as const };
    const undo = enable('chatTheme', { useWAWebResolvedChatTheme: mod, WAWebChatThemeEvents: { triggerWallpaperPreview: (p: any) => redraws.push(p.hex) } }, () => settings);
    const drawn = mod.useResolvedChatTheme({ isChatThemeEnabled: false, isDarkTheme: true, storedChatThemeId: null, storedColorSchemeId: 'Pink' });
    expect(drawn).toEqual({ isChatThemeEnabled: true, isDarkTheme: true, storedChatThemeId: 'Royal-Blue', storedColorSchemeId: null });
    vi.runAllTimers();
    undo();
    vi.runAllTimers();
    expect(redraws).toEqual(['', null, '', null]);
    expect(mod.useResolvedChatTheme).toBe(orig);
    vi.useRealTimers();
  });

  it('limit overrides restore the old value', () => {
    const mod = { MULTICAST_LIMIT_GLOBAL: 5 };
    const undo = enable('unlimitedForward', { WAWebServerPropConstants: mod });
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
    const undo = enable('keepViewOnce', {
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
    const undo = enable('pinMore', { WAWebChatPinBridge: bridge, WAWebPinChatLimits: { MAX_PINNED_CHATS_PREMIUM: 20 } });
    expect(bridge.getPinLimit({ isNewsletter: () => false })).toBe(20);
    expect(bridge.getPinLimit({ isNewsletter: () => true })).toBe(2);
    undo();
    expect(bridge.getPinLimit({ isNewsletter: () => false })).toBe(3);
  });
});

describe('kept media files', () => {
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
