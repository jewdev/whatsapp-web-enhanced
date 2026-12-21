// The extension's own pages, built (dist/) and running in iframes with shim/chrome-shim.js:
// the settings page (glass looks, switches, search), the popup, and Saved messages.
import { SCENES, GL, SV, SE } from '../timeline.js';
import { h, ease, kf, style, pointIn } from '../lib.js';
import { caption, browserWindow, cursor, extFrame, driveSwitch, typeInto, scrollTo } from '../kit.js';
import { popupFrame } from './tools.js';

// Every feature reports Working, as on a WhatsApp Web tab where the modules all loaded.
const KEYS = ['keepDeleted', 'keepEdited', 'keepViewOnce', 'senderDevice', 'exactTime', 'saveStatus', 'onlineAlerts', 'mentionAll', 'pinMore', 'exportChat', 'privacyBlur', 'hiddenReadTicks', 'noReadReceipts', 'noStatusSeen', 'hideTyping', 'hideOnline', 'unlimitedForward', 'revokeAnytime'];
const ON = ['keepDeleted', 'keepEdited', 'keepViewOnce', 'senderDevice', 'exactTime', 'saveStatus', 'onlineAlerts', 'mentionAll', 'exportChat', 'privacyBlur'];
const settings = Object.fromEntries(KEYS.map((k) => [k, ON.includes(k)]));
const health = Object.fromEntries(KEYS.map((k) => [k, ON.includes(k) ? 'on' : 'off']));

// Saved messages: fictional chats, the same people as the chat scenes.
const T0 = Date.UTC(2026, 11, 19, 12, 0) / 1000;
const saved = [
  { id: 'A1', chatName: 'Noa Bergman', sender: 'Noa Bergman', t: T0 + 9120, text: 'Honestly I only said yes to Dan because I feel bad 😬', deleted: { by: 'sender', at: T0 + 9180 } },
  { id: 'A2', chatName: 'Noa Bergman', sender: 'Noa Bergman', t: T0 + 7200, text: 'Can you grab the tickets? Row 7 if they still have it', edits: [{ text: 'Can you grab the tickets?', at: T0 + 7260 }] },
  { id: 'A3', chatName: 'Daniel Ortiz', sender: 'Daniel Ortiz', t: T0 + 6720, text: 'Dinner at 9, running late', edits: [{ text: 'Dinner at 8?', at: T0 + 6780 }] },
  { id: 'A4', chatName: 'Lena Park', sender: 'Lena Park', t: T0 + 24060, type: 'image', viewOnce: true, text: '' },
  { id: 'A5', chatName: 'Lisbon trip ✈️', sender: 'Sam Weiss', t: T0 + 8400, text: 'ok who forgot to book the airport transfer', deleted: { by: 'sender', at: T0 + 8460 } },
  { id: 'A6', chatName: 'Book club', sender: 'Lena Park', t: T0 - 3600, text: 'Spoiler: the narrator was the brother the whole time', deleted: { by: 'admin', at: T0 - 3500 } },
  { id: 'A7', chatName: 'Design team', sender: 'Sam Weiss', t: T0 - 90000, text: 'Shipping Friday, final answer', edits: [{ text: 'Shipping Thursday', at: T0 - 89000 }, { text: 'Shipping Thursday?', at: T0 - 89500 }] },
];
const local = { health, ...Object.fromEntries(saved.map((m) => [`wwe.m.${m.id}`, m])) };
const sync = { settings, ui: { theme: 'dark', glass: 'frosted', animations: true, updates: false } };
window.PROMO_SYNC = { glass: sync, settings: sync, popup: sync, privacy: sync, saved: sync };
window.PROMO_LOCAL = { glass: local, settings: local, popup: local, privacy: local, saved: local };

const URL_BASE = 'chrome-extension://whatsapp-web-enhanced';
function pageWindow(name, page, title) {
  const win = browserWindow({ w: 1500, h: 860, url: `${URL_BASE}/src/${page}/index.html`, title, favicon: 'ext' });
  style(win.el, { left: '210px', top: '190px' });
  const fr = extFrame(name, `/src/${page}/index.html`, 1500, 860 - 84);
  win.view.append(fr.iframe);
  return { win, fr };
}
const centered = (title) => {
  const c = caption({ title, x: 0, y: 58, width: 1920, size: 64 });
  c.el.style.textAlign = 'center';
  return c;
};
const LOOK_NAMES = ['Liquid', 'Clear', 'Frosted'];

export function glass() {
  const [start, end] = SCENES.glass;
  const root = h('div');
  const caps = ['A settings page *made of glass.', '*Liquid bends the light at its edges.', '*Clear has no blur at all.', '*Frosted, the default.'].map(centered);
  const { win, fr } = pageWindow('glass', 'options', 'Settings · WhatsApp Web Enhanced');
  const cur = cursor(root);
  root.append(...caps.map((c) => c.el), win.el, cur.el);
  const lookAt = (t) => {
    let name = 'Frosted';
    GL.looks.forEach((c, i) => t >= c && (name = LOOK_NAMES[i]));
    return name;
  };
  return {
    root,
    ready: fr.ready,
    update(t) {
      const at = [start + 0.15, ...GL.looks];
      caps.forEach((c, i) => c.update(t, at[i], at[i + 1] === undefined ? Infinity : at[i + 1] - 0.45));
      const doc = fr.doc();
      const opts = [...(doc?.querySelectorAll('#glass .segmented__opt') ?? [])];
      const btn = (n) => opts.find((b) => b.title === n);
      const want = btn(lookAt(t));
      if (want && want.getAttribute('aria-checked') !== 'true') want.click();
      const next = GL.looks.findIndex((c) => t < c + 0.3);
      const target = btn(LOOK_NAMES[next < 0 ? 2 : next]) ?? want;
      const pt = () => pointIn(target ?? win.view, root, 0.5, 0.6);
      cur.update(t, {
        path: [[start + 0.4, { x: 1500, y: 980 }], ...GL.looks.flatMap((c) => [[c - 0.15, pt], [c + 0.3, pt]]), [end + 0.5, pt]],
        clicks: GL.looks,
        shapes: [[0, 'hand']],
        show: [start + 0.4, end + 1],
      });
      const z = kf(t, [[start, 1], [end + 0.5, 1.06, ease.linear]]);
      style(win.el, { transformOrigin: '72% 100%', transform: `scale(${z})` });
    },
  };
}

export function savedScene() {
  const [start, end] = SCENES.saved;
  const root = h('div');
  const caps = ['Kept *for good.', 'Search *everything they took back.'].map(centered);
  const { win, fr } = pageWindow('saved', 'saved', 'Saved messages · WhatsApp Web Enhanced');
  const cur = cursor(root);
  root.append(...caps.map((c) => c.el), win.el, cur.el);
  return {
    root,
    ready: fr.ready,
    update(t) {
      caps[0].update(t, start + 0.15, SV.search - 0.6);
      caps[1].update(t, SV.search - 0.2);
      const doc = fr.doc();
      const q = doc?.getElementById('q');
      typeInto(q, 'tickets', t, SV.search, 0.08);
      const pt = () => pointIn(q ?? win.view, root, 0.3, 0.5);
      cur.update(t, { path: [[start + 0.6, { x: 1400, y: 950 }], [SV.search - 0.25, pt], [end + 1, pt]], clicks: [SV.search - 0.2], shapes: [[0, 'arrow']], show: [start + 0.6, end + 1] });
      const z = kf(t, [[start, 1], [end + 0.5, 1.04, ease.linear]]);
      style(win.el, { transformOrigin: '50% 0', transform: `scale(${z})` });
    },
  };
}

export function settingsScene() {
  const [start, end] = SCENES.settings;
  const root = h('div');
  const caps = ['Every feature has a *switch.', 'Find any setting *in a keystroke.', 'Or flip them *from the toolbar.'].map(centered);
  const { win, fr } = pageWindow('settings', 'options', 'Settings · WhatsApp Web Enhanced');
  const pop = popupFrame('popup');
  const cur = cursor(root);
  root.append(...caps.map((c) => c.el), win.el, pop.wrap, cur.el);
  return {
    root,
    ready: Promise.all([fr.ready, pop.ready]),
    update(t) {
      caps[0].update(t, start + 0.15, SE.find - 0.5);
      caps[1].update(t, SE.find - 0.1, SE.popup - 0.5);
      caps[2].update(t, SE.popup - 0.1);
      const doc = fr.doc();
      // open the Chats group and flip "Pin up to 20 chats"
      const chatsCard = doc?.querySelector('#nav [data-target="chats"]');
      if (chatsCard && t >= SE.toggle - 0.9 && !chatsCard.dataset.promoClicked) {
        chatsCard.click();
        chatsCard.dataset.promoClicked = '1';
      }
      if (t < SE.find) driveSwitch(doc, 'f-pinMore', t, SE.toggle);
      const search = doc?.getElementById('search');
      typeInto(search, 'blur', t, SE.find + 0.1, 0.09);
      // bring the Pin row into view for the flip, then back up to the search box
      scrollTo(doc, kf(t, [[SE.toggle - 0.6, 0], [SE.toggle - 0.2, 220, ease.inOut], [SE.find - 0.4, 220], [SE.find, 0, ease.inOut]]));
      pop.show(t, SE.popup, SE.popupClose);
      const sw = () => pointIn(doc?.getElementById('f-pinMore')?.parentElement ?? win.view, root, 0.5, 0.5);
      const sp = () => pointIn(search ?? win.view, root, 0.3, 0.5);
      const icon = () => pointIn(win.icon, root, 0.5, 0.5);
      cur.update(t, {
        path: [[start + 0.3, { x: 1500, y: 980 }], [SE.toggle - 0.95, () => pointIn(chatsCard ?? win.view, root, 0.5, 0.5)], [SE.toggle - 0.5, () => pointIn(chatsCard ?? win.view, root, 0.5, 0.5)], [SE.toggle - 0.1, sw], [SE.find - 0.4, sw], [SE.find, sp], [SE.popup - 0.5, sp], [SE.popup - 0.05, icon], [end + 1, { x: 1300, y: 700 }]],
        clicks: [SE.toggle - 0.9, SE.toggle, SE.find, SE.popup - 0.05],
        shapes: [[0, 'hand']],
        show: [start + 0.3, end + 1],
      });
    },
  };
}
