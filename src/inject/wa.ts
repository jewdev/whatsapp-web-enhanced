// Helpers for WhatsApp Web's internal modules and message models (reached through its global
// `require`). Module and export names were checked against live WhatsApp Web in Dec 2026.

import type { Saved } from '../shared/saved';
import type { FeatureKey, Settings } from '../shared/settings';

/* eslint-disable @typescript-eslint/no-explicit-any -- WhatsApp's internals are untyped */
export type Mod = Record<string, any>;
export type Mods = Record<string, Mod>;
type Fn = (...args: any[]) => any;
export type Undo = () => void;

/**
 * One feature: the modules it needs (if one is missing after a WhatsApp update, only this feature
 * is disabled and the popup says so) and an `enable` that patches them and returns its own undo.
 */
export interface Feature {
  key: FeatureKey;
  /** Module name -> export that must exist on it. */
  needs: Record<string, string>;
  /** `settings` gives the current settings, for a feature with more than on and off. */
  enable(m: Mods, settings: () => Settings): Undo;
}

/** Replace `obj[key]`, return the undo. Wrappers catch their own errors and always call `orig`. */
export function patch(obj: Mod, key: string, wrap: (orig: Fn) => Fn): Undo {
  const orig: Fn = obj[key];
  obj[key] = wrap(orig);
  return () => {
    obj[key] = orig;
  };
}

/** Turn functions into no-ops that resolve, return the undo. Missing ones are skipped. */
export function block(obj: Mod, keys: string[]): Undo {
  const undos = keys.filter((k) => typeof obj[k] === 'function').map((k) => patch(obj, k, () => () => Promise.resolve()));
  return () => undos.forEach((u) => u());
}

/** Set a constant, return the undo. */
export function override(obj: Mod, key: string, value: unknown): Undo {
  const orig = obj[key];
  obj[key] = value;
  return () => {
    obj[key] = orig;
  };
}

export const keyString = (k: Mod | string) => String(typeof k === 'string' ? k : (k?._serialized ?? k));
export const STATUS_CHAT = 'status@broadcast';
export const now = () => Math.floor(Date.now() / 1000);

/** The open chat's message models by message ID, rebuilt at most every 250ms. */
let models: { at: number; map: Map<string, Mod> } | undefined;
export function modelFor(Chat: Mod, id: string): Mod | undefined {
  const now = Date.now();
  if (!models || now - models.at > 250) {
    const map = new Map<string, Mod>();
    for (const m of Chat?.getActive?.()?.msgs?.getModelsArray?.() ?? []) map.set(m.id?.id, m);
    models = { at: now, map };
  }
  return models.map.get(id);
}

/** What to keep of a message: model, or the plain record the database hands over. */
export function snapshot(msg: Mod | undefined, Chat?: Mod): Partial<Saved> {
  const a = msg?.attributes ?? msg;
  if (!a?.id) return {};
  const chat = keyString(a.id.remote ?? a.from);
  const media = !!a.type && a.type !== 'chat';
  const body = typeof a.body === 'string' ? a.body : undefined;
  let sender: string | undefined;
  try {
    sender = a.id.fromMe ? 'You' : msg?.senderObj?.formattedName || a.notifyName || keyString(a.author ?? a.from);
  } catch {
    sender = a.notifyName;
  }
  return {
    key: typeof a.id === 'string' ? a.id : a.id._serialized,
    chat,
    chatName: Chat?.get?.(chat)?.formattedTitle,
    sender,
    t: a.t,
    type: a.type,
    text: media ? a.caption || undefined : body,
    thumb: media && body && body.length < 200_000 && body.startsWith('/9j/') ? body : undefined, // a base64 JPEG preview
    status: chat === STATUS_CHAT || undefined,
  };
}

/** A message by key: from memory, else from WhatsApp's database (needs the key as a string). */
export async function lookup(Msg: Mod, key: Mod | string): Promise<Mod | undefined> {
  const str = keyString(key);
  const hit = Msg.get(key) ?? Msg.get(str) ?? Msg.getModelsArray().find((x: Mod) => typeof key !== 'string' && x.id?.id === key?.id);
  if (hit) return hit;
  try {
    return (await Msg.getMessagesById([str]))?.messages?.[0];
  } catch {
    return undefined;
  }
}

export const isStatus = (msg: Mod) => [msg?.id?.remote, msg?.from, msg?.protocolMessageKey?.remote].some((x) => x && keyString(x) === STATUS_CHAT);
