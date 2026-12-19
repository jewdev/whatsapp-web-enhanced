import { describe, expect, it } from 'vitest';
import { deviceFromMsgId, editHistory, mergeSaved, mentionGroups, msgIdFromDataId, ownMsgKeys, serializedIds } from '../src/shared/logic';
import { connectStore, getSaved, receiveStore } from '../src/inject/store';
import { DEFAULTS, FEATURES, mergeSettings } from '../src/shared/settings';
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
});
