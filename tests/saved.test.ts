import { describe, expect, it } from 'vitest';
import { fromBase64, mergeSaved, toBase64 } from '../src/shared/saved';
import { groupSaved } from '../src/shared/saved-view';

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

describe('kept media files', () => {
  it('base64 round-trips binary data of any size', () => {
    const bytes = Uint8Array.from({ length: 100_000 }, (_, i) => (i * 31) % 256);
    expect(fromBase64(toBase64(bytes))).toEqual(bytes);
    expect(toBase64(new Uint8Array())).toBe('');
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
