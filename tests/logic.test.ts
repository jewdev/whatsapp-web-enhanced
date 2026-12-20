import { describe, expect, it } from 'vitest';
import { deviceFromMsgId, editHistory, mentionGroups, msgIdFromDataId, ownMsgKeys, phoneDigits, serializedIds } from '../src/shared/logic';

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
