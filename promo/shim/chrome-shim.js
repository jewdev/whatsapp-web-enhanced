// Minimal chrome.* stand-in so the built extension pages (dist/: settings page, popup, saved messages)
// run inside the promo composition without being installed. Only the APIs those pages call exist here.
// The embedding scene seeds storage through `window.parent.PROMO_SYNC[frameName]` (settings, ui) and
// `window.parent.PROMO_LOCAL[frameName]` (health, saved messages under wwe.m.<id>, updates).
(() => {
  const fromParent = (key) => {
    try {
      return window.parent?.[key]?.[window.name];
    } catch {
      return undefined;
    }
  };
  const sync = structuredClone(fromParent('PROMO_SYNC') ?? {});
  sync.ui = { theme: 'dark', glass: 'frosted', animations: true, updates: false, ...sync.ui };
  const local = structuredClone(fromParent('PROMO_LOCAL') ?? {});
  // The pages cache the look in localStorage before storage answers; start every frame from the seed.
  try {
    localStorage.removeItem('wwe-ui');
  } catch {
    /* no storage */
  }

  // The built manifest from dist/, read once, synchronously, like chrome.runtime.getManifest().
  const manifest = (() => {
    try {
      const xhr = new XMLHttpRequest();
      xhr.open('GET', '/manifest.json', false);
      xhr.send();
      return JSON.parse(xhr.responseText);
    } catch {
      return { version: '0.0.0' };
    }
  })();

  const listeners = new Set();
  const area = (store, name) => ({
    async get(key) {
      if (key == null) return structuredClone(store);
      const keys = Array.isArray(key) ? key : [key];
      return Object.fromEntries(keys.filter((k) => k in store).map((k) => [k, structuredClone(store[k])]));
    },
    async getKeys() {
      return Object.keys(store);
    },
    async set(obj) {
      const changes = {};
      for (const [k, v] of Object.entries(obj)) {
        changes[k] = { oldValue: store[k], newValue: v };
        store[k] = structuredClone(v);
      }
      listeners.forEach((fn) => fn(changes, name));
      // the page script reports a feature as working once it is switched on
      if (name === 'sync' && obj.settings && local.health) {
        const health = Object.fromEntries(Object.keys(local.health).map((k) => [k, obj.settings[k] ? 'on' : 'off']));
        const change = { health: { oldValue: local.health, newValue: health } };
        local.health = health;
        listeners.forEach((fn) => fn(change, 'local'));
      }
    },
    async remove(keys) {
      for (const k of [].concat(keys)) delete store[k];
    },
  });

  window.chrome = {
    storage: {
      sync: area(sync, 'sync'),
      local: area(local, 'local'),
      onChanged: { addListener: (fn) => listeners.add(fn), removeListener: (fn) => listeners.delete(fn) },
    },
    tabs: {
      query: async () => [{ id: 1, windowId: 1, active: true, url: 'https://web.whatsapp.com/' }],
      create: async () => ({ id: 2 }),
    },
    runtime: {
      id: 'promo',
      openOptionsPage: () => {},
      getURL: (p) => p,
      getManifest: () => structuredClone(manifest),
      reload: () => {},
    },
  };

  // Deterministic rendering: the scene drives every change frame by frame, so no CSS motion of its own.
  // Switches follow a --p (0..1) progress variable the scene sets, so a flip animates on the video's clock.
  const css = `
    *, *::before, *::after { transition: none !important; animation: none !important; }
    html { scroll-behavior: auto !important; }
    ::-webkit-scrollbar { width: 0 !important; height: 0 !important; }
    .switch[style*="--p"] .switch__track { background: color-mix(in srgb, var(--accent) calc(var(--p) * 100%), var(--switch-off)) !important; }
    .switch[style*="--p"] .switch__track::after {
      transform: translateX(calc(var(--p) * 20px)) scaleX(calc(1 + var(--press, 0) * 0.24)) !important;
      transform-origin: calc(var(--p) * 100%) center !important;
    }
    #saved.saved, .save-toast { opacity: 0 !important; }
  `;
  const style = document.createElement('style');
  style.textContent = css;
  document.addEventListener('DOMContentLoaded', () => document.head.append(style));
})();
