// Runs in the page's MAIN world at document_start, before WhatsApp's own scripts.
//
// 1. Offers the content script a private MessagePort (one window message, before any page
//    listener exists). Settings and saved messages come in, and feature health and new saved
//    messages go out, over that port only.
// 2. Waits for WhatsApp's module system (`window.require`), resolves each feature's modules on
//    its own, and patches only what the settings ask for. A renamed module disables one feature.

import { FEATURES } from './features';
import type { Undo } from './wa';
import { connectStore, receiveStore, toggleFeature } from './store';
import { HANDSHAKE, isOn, RETRY, type FeatureKey, type FromPage, type HealthReport, type Settings, type ToPage } from '../shared/settings';

declare global {
  interface Window {
    require?: (name: string) => unknown;
  }
}

type Mods = Record<string, Record<string, unknown>>;

/** Give up on a feature's modules this long after WhatsApp's module system appears. */
const RESOLVE_TIMEOUT_MS = 60_000;
const POLL_MS = 500;

(() => {
  let port: MessagePort | undefined;
  let settings: Settings | undefined;
  let gaveUp = false;
  const resolved = new Map<FeatureKey, Mods>();
  const undo = new Map<FeatureKey, Undo>();
  /** The value each enabled feature was turned on with: a new pick from a list turns it off and on again. */
  const applied = new Map<FeatureKey, unknown>();
  const health: HealthReport = {};

  const send = (m: FromPage, transfer: Transferable[] = []) => port?.postMessage(m, transfer);

  function offer() {
    port?.close();
    const ch = new MessageChannel();
    port = ch.port1;
    port.onmessage = (e: MessageEvent<ToPage>) => {
      if (e.data?.type === 'settings') {
        settings = e.data.settings;
        apply();
      } else if (e.data) {
        receiveStore(e.data);
      }
    };
    connectStore(send);
    window.postMessage({ type: HANDSHAKE }, location.origin, [ch.port2]);
  }
  // The content script asks again if it missed the first offer (unexpected injection order).
  window.addEventListener('message', (e) => e.source === window && e.data?.type === RETRY && offer());
  offer();

  // Alt+B flips privacy blur, also while it is off. Capture phase: before WhatsApp's own shortcuts.
  window.addEventListener(
    'keydown',
    (e) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.code !== 'KeyB' || e.repeat) return;
      e.preventDefault();
      e.stopPropagation();
      toggleFeature('privacyBlur');
    },
    true,
  );

  function apply() {
    if (!settings) return;
    for (const f of FEATURES) {
      const want = isOn(settings, f.key);
      const mods = resolved.get(f.key);
      if (settings[f.key] !== applied.get(f.key)) {
        undo.get(f.key)?.();
        undo.delete(f.key);
      }
      if (!mods) {
        health[f.key] = gaveUp ? 'missing' : 'loading';
      } else if (want && !undo.has(f.key)) {
        try {
          undo.set(f.key, f.enable(mods, () => settings!));
          applied.set(f.key, settings[f.key]);
          health[f.key] = 'on';
        } catch (e) {
          console.warn('[WWE] could not enable', f.key, e);
          health[f.key] = 'error';
        }
      } else if (!want) {
        health[f.key] = 'off';
      }
    }
    send({ type: 'health', health: { ...health } });
  }

  function load(name: string): Record<string, unknown> | null {
    try {
      return (window.require!(name) as Record<string, unknown> | null) ?? null;
    } catch {
      return null; // not defined (yet), or renamed
    }
  }

  function tryResolve(needs: Record<string, string>): Mods | null {
    const mods: Mods = {};
    for (const [name, exp] of Object.entries(needs)) {
      const mod = load(name);
      if (!mod || mod[exp] === undefined) return null;
      mods[name] = mod;
    }
    return mods;
  }

  let started = 0;
  function poll() {
    if (typeof window.require !== 'function') return void setTimeout(poll, POLL_MS);
    started ||= Date.now();
    for (const f of FEATURES) {
      if (resolved.has(f.key)) continue;
      const mods = tryResolve(f.needs);
      if (mods) resolved.set(f.key, mods);
    }
    const done = resolved.size === FEATURES.length;
    if (!done && Date.now() - started > RESOLVE_TIMEOUT_MS) {
      gaveUp = true;
      console.warn('[WWE] modules not found:', FEATURES.filter((f) => !resolved.has(f.key)).map((f) => f.key));
    }
    apply();
    if (!done && !gaveUp) setTimeout(poll, POLL_MS);
  }
  // Give WhatsApp a moment to register its modules before we start requiring them.
  setTimeout(poll, 1000);
})();
