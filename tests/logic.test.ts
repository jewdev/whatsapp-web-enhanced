import { describe, expect, it } from 'vitest';
import { deviceFromMsgId, editHistory, fillReply, mentionGroups, msgIdFromDataId, ownMsgKeys, phoneDigits, quickMatches, quickReplies, serializedIds } from '../src/shared/logic';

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

describe('quick replies', () => {
  it('keeps well-formed replies, normalising shortcuts', () => {
    expect(quickReplies([{ shortcut: '/Hi There', text: 'Hello!' }, { shortcut: 'x', text: '  ' }, { shortcut: '', text: 'a' }, null, 'junk'])).toEqual([{ shortcut: 'hithere', text: 'Hello!' }]);
    expect(quickReplies({})).toEqual([]);
  });
  it('offers matches only when the whole message is a slash word, exact first', () => {
    const items = [{ shortcut: 'addr2', text: 'b' }, { shortcut: 'addr', text: 'a' }, { shortcut: 'bye', text: 'c' }];
    expect(quickMatches(items, '/addr')?.map((q) => q.shortcut)).toEqual(['addr', 'addr2']);
    expect(quickMatches(items, '/')?.length).toBe(3);
    expect(quickMatches(items, '/ADD\n')?.length).toBe(2);
    expect(quickMatches(items, '/zzz')).toEqual([]);
    expect(quickMatches(items, 'hi /addr')).toBeNull();
    expect(quickMatches(items, '/addr more')).toBeNull();
  });
});

describe('fillReply', () => {
  const at = new Date(2026, 11, 21, 9, 5);
  it('fills the first name, date and time, any case', () => {
    expect(fillReply('Hi {name}!', 'Dana Levi', at)).toBe('Hi Dana!');
    expect(fillReply('{NAME} {Date} {time}', 'Dana', at)).toBe(`Dana ${at.toLocaleDateString()} ${at.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`);
  });
  it('keeps {name} when there is no name, and leaves other braces alone', () => {
    expect(fillReply('Hi {name}', undefined, at)).toBe('Hi {name}');
    expect(fillReply('Hi {name}', '  ', at)).toBe('Hi {name}');
    expect(fillReply('{other} {name', 'Dana', at)).toBe('{other} {name');
  });
});
