// Shared scene parts: captions, cursor, the browser window frame, and helpers to drive the real
// extension pages (dist/, embedded in iframes with shim/chrome-shim.js).
import { h, clamp, ease, prog, kf, lerp, vis, style, frag } from './lib.js';

/** Eyebrow icons, same strokes as the settings page's group icons (src/options/options.ts). */
const EYEBROW = {
  messages: '<path d="M4.5 18.5 5.6 15A7.5 7.5 0 1 1 9 18.4Z"/>',
  chats: '<path d="M4 6.5h16M4 12h16M4 17.5h10"/>',
  privacy: '<path d="M12 3.5 5 6v5.5c0 4.2 3 7.6 7 9 4-1.4 7-4.8 7-9V6Z"/>',
  saved: '<path d="M6 3.5h12v17l-6-4-6 4Z"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  glass: '<path d="M12 3.5c3.2 3.9 5.5 7.2 5.5 10a5.5 5.5 0 0 1-11 0c0-2.8 2.3-6.1 5.5-10Z"/>',
};
export const sectionIcon = (name, size = 18) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${EYEBROW[name]}</svg>`;

export const ic = (paths, size = 18, extra = '') =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" ${extra}>${paths}</svg>`;

const EXT_ICON = '/repo/docs/icon.svg';

/** A Chromium window (tabs, address bar, the extension's icon among the toolbar buttons). */
export function browserWindow({ w, h: height, url = 'web.whatsapp.com', title = 'WhatsApp', favicon = 'wa' }) {
  const [host, ...rest] = url.split('/');
  const fav = favicon === 'ext' ? `<img src="${EXT_ICON}" width="16" height="16" style="border-radius:4px">` : '<span class="win__fav"></span>';
  const close = '<path d="M17 7 7 17M7 7l10 10"/>';
  const el = frag(`
    <div class="win" style="width:${w}px;height:${height}px">
      <div class="win__tabs">
        <div class="win__tab">${fav}<span>${title}</span>${ic(close, 14)}</div>
        <div class="win__plus">${ic('<path d="M12 6v12M6 12h12"/>', 16)}</div>
        <div class="win__ctrls"><span>${ic('<path d="M5 12h14"/>', 16)}</span><span>${ic('<rect x="6" y="6" width="12" height="12" rx="1"/>', 14)}</span><span>${ic(close, 16)}</span></div>
      </div>
      <div class="win__bar">
        <span class="win__nav">${ic('<path d="M19 12H5M11 6l-6 6 6 6"/>', 18)}</span>
        <span class="win__nav win__nav--dim">${ic('<path d="M5 12h14M13 6l6 6-6 6"/>', 18)}</span>
        <span class="win__nav">${ic('<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>', 17)}</span>
        <div class="win__omni">${ic('<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>', 15)}<span class="win__url"><b>${host}</b>${rest.length ? '/' + rest.join('/') : ''}</span></div>
        <div class="win__ext">
          <span class="win__icon"><img src="${EXT_ICON}" width="20" height="20"></span>
          <span class="win__dl" hidden>${ic('<path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 19h14"/>', 18)}<i class="win__dlring"></i></span>
          <span>${ic('<path d="M10 3h4v3a2 2 0 1 0 4 0V3h3v7h-3a2 2 0 1 0 0 4h3v7h-7v-3a2 2 0 1 0-4 0v3H3v-7h3a2 2 0 1 0 0-4H3V3h7Z"/>', 17)}</span>
          <span class="win__me"></span>
        </div>
      </div>
      <div class="win__view"></div>
    </div>`);
  return { el, view: el.querySelector('.win__view'), dl: el.querySelector('.win__dl'), icon: el.querySelector('.win__icon') };
}

// ---------------- the real extension pages ----------------
export function extFrame(name, src, w, height) {
  const iframe = h('iframe', { class: 'frame', name, src, width: String(w), height: String(height), style: { width: `${w}px`, height: `${height}px` } });
  const ready = new Promise((ok) => iframe.addEventListener('load', () => setTimeout(ok, 400)));
  return { iframe, ready, doc: () => iframe.contentDocument };
}

/** Width of the real toolbar popup (body width in src/popup/popup.css). */
export const POPUP_W = 440;

/** Flip a real switch on the video's clock: the knob animates via --p, the checkbox changes at the midpoint. */
export function driveSwitch(doc, id, t, t0, from = false) {
  const input = doc?.getElementById(id);
  if (!input) return null;
  const sw = input.parentElement;
  const p = prog(t, t0, t0 + 0.28, ease.out);
  const v = from ? 1 - p : p;
  sw.style.setProperty('--p', String(v));
  sw.style.setProperty('--press', String(clamp(1 - Math.abs(t - t0 - 0.05) / 0.14)));
  const want = from ? p < 0.5 : p >= 0.5;
  if (input.checked !== want) {
    input.checked = want;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  return sw;
}

/** Type `text` into a real input on the video's clock: one more letter every `step` seconds from t0. */
export function typeInto(input, text, t, t0, step = 0.08) {
  if (!input) return;
  const v = t < t0 ? '' : text.slice(0, Math.min(text.length, Math.floor((t - t0) / step) + 1));
  if (input.value !== v) {
    input.value = v;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

export function scrollTo(doc, y) {
  const se = doc?.scrollingElement;
  if (se && Math.abs(se.scrollTop - y) > 0.5) se.scrollTop = y;
}

// ---------------- caption ----------------
/** Eyebrow + headline + subline. Words rise in one after another. */
export function caption({ eyebrow, icon, title, sub, x = 140, y = 360, width = 600, size }) {
  const words = (Array.isArray(title) ? title : [title]).map((line) => line);
  const titleEl = h('h2', { class: 'cap__title' });
  if (size) titleEl.style.fontSize = `${size}px`;
  const wordEls = [];
  words.forEach((line, li) => {
    if (li) titleEl.append(h('br'));
    for (const [i, w] of line.split(' ').entries()) {
      const accent = w.startsWith('*');
      const el = h('span', { class: `w${accent ? ' accent' : ''}` }, (i ? ' ' : '') + w.replace(/^\*/, ''));
      wordEls.push(el);
      titleEl.append(el);
    }
  });
  const eb = eyebrow ? h('div', { class: 'cap__eyebrow' }, h('i', { html: sectionIcon(icon, 18) }), eyebrow) : null;
  const subEl = sub ? h('p', { class: 'cap__sub', html: sub }) : null;
  const el = h('div', { class: 'cap', style: { left: `${x}px`, top: `${y}px`, width: `${width}px` } }, eb, titleEl, subEl);
  return {
    el,
    sub: subEl,
    /** t0: when the caption starts entering; t1: when it starts leaving (or Infinity). */
    update(t, t0, t1 = Infinity) {
      const out = prog(t, t1, t1 + 0.45, ease.in);
      const rise = (p) => `translateY(${lerp(34, 0, p) - out * 20}px)`;
      if (eb) {
        const p = prog(t, t0, t0 + 0.6, ease.outQuart);
        style(eb, { opacity: String(p * (1 - out)), transform: rise(p) });
      }
      wordEls.forEach((w, i) => {
        const p = prog(t, t0 + 0.12 + i * 0.07, t0 + 0.82 + i * 0.07, ease.outQuart);
        style(w, { opacity: String(p * (1 - out)), transform: rise(p), filter: `blur(${(1 - p) * 10 + out * 6}px)` });
      });
      if (subEl) {
        const p = prog(t, t0 + 0.5 + wordEls.length * 0.07, t0 + 1.2 + wordEls.length * 0.07, ease.outQuart);
        style(subEl, { opacity: String(p * (1 - out)), transform: rise(p) });
      }
    },
  };
}

/** Pills that pop in one by one. */
export function chips(labels) {
  const items = labels.map((l) => h('span', { class: 'chip', html: l }));
  const el = h('div', { class: 'chips' }, ...items);
  return {
    el,
    update(t, t0, step = 0.12, t1 = Infinity) {
      const out = prog(t, t1, t1 + 0.4, ease.in);
      items.forEach((c, i) => {
        const p = prog(t, t0 + i * step, t0 + i * step + 0.45, ease.outBack);
        style(c, { opacity: String(clamp(p) * (1 - out)), transform: `translateY(${(1 - p) * 16}px) scale(${lerp(0.85, 1, p)})` });
      });
    },
  };
}

// ---------------- cursor ----------------
const ARROW = `<svg width="28" height="28" viewBox="0 0 28 28"><path d="M5 3.5v18.2l4.6-4.4 3 6.7 3.4-1.5-3-6.6h6.4Z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>`;
const HAND = `<svg width="28" height="28" viewBox="0 0 28 28" style="left:-8px;top:-2px"><path d="M10.5 13V5.2a1.8 1.8 0 0 1 3.6 0V12m0-1.3a1.8 1.8 0 0 1 3.6 0V13m0-1a1.8 1.8 0 0 1 3.6 0v1.4m0-.2a1.7 1.7 0 0 1 3.3.4v4.6c0 4.4-3 7.3-7.2 7.3h-1.7c-2.6 0-4.3-1.1-5.8-3.3L4.6 17a1.8 1.8 0 0 1 2.8-2.2l3.1 3.1Z" fill="#fff" stroke="#111" stroke-width="1.3" stroke-linejoin="round"/></svg>`;
const GRAB = `<svg width="28" height="28" viewBox="0 0 28 28" style="left:-10px;top:-8px"><path d="M8 13.5v-2a1.7 1.7 0 0 1 3.4 0v1m0-2.2a1.7 1.7 0 0 1 3.4 0v1.7m0-1.2a1.7 1.7 0 0 1 3.4 0v1.6m0-.6a1.7 1.7 0 0 1 3.4 0v4.6c0 4.2-2.8 7-6.8 7h-1.6c-2.4 0-4-1-5.4-3L5 17.4a1.7 1.7 0 0 1 2.6-2.1L8 15.8Z" fill="#fff" stroke="#111" stroke-width="1.3" stroke-linejoin="round"/></svg>`;

/**
 * Cursor following a path of [t, point] keys; a point is {x, y} or a function returning one (resolved each frame,
 * so it can track live layout). `clicks` are times of mouse presses; `shapes` are [t, 'arrow'|'hand'|'grab'] keys.
 */
export function cursor(parent) {
  const svgWrap = h('div', { html: ARROW });
  const ring = h('div', { class: 'cursor__ring' });
  const el = h('div', { class: 'cursor' }, ring, svgWrap);
  parent.append(el);
  let shape = 'arrow';
  return {
    el,
    update(t, { path, clicks = [], shapes = [], show = [0, Infinity] }) {
      const resolve = (p) => (typeof p === 'function' ? p() : p);
      let pos;
      if (t <= path[0][0]) pos = resolve(path[0][1]);
      else if (t >= path[path.length - 1][0]) pos = resolve(path[path.length - 1][1]);
      else {
        for (let i = 1; i < path.length; i++) {
          if (t <= path[i][0]) {
            const a = resolve(path[i - 1][1]);
            const b = resolve(path[i][1]);
            const e = path[i][2] ?? ease.inOutQuint;
            const p = e(clamp((t - path[i - 1][0]) / (path[i][0] - path[i - 1][0])));
            // a slight arc makes hand motion feel human
            const arc = Math.sin(p * Math.PI) * Math.min(40, Math.hypot(b.x - a.x, b.y - a.y) * 0.08);
            pos = { x: lerp(a.x, b.x, p) + arc * 0.3, y: lerp(a.y, b.y, p) - arc };
            break;
          }
        }
      }
      let s = 'arrow';
      for (const [ts, name] of shapes) if (t >= ts) s = name;
      if (s !== shape) {
        shape = s;
        svgWrap.innerHTML = s === 'hand' ? HAND : s === 'grab' ? GRAB : ARROW;
      }
      let press = 0;
      let ringP = -1;
      for (const c of clicks) {
        press = Math.max(press, 1 - Math.abs(t - c) / 0.09);
        if (t >= c && t < c + 0.45) ringP = (t - c) / 0.45;
      }
      const o = Math.min(prog(t, show[0], show[0] + 0.25), 1 - prog(t, show[1] - 0.25, show[1]));
      vis(el, o);
      el.style.transform = `translate(${pos.x - 5}px, ${pos.y - 4}px) scale(${1 - 0.14 * clamp(press)})`;
      style(ring, { opacity: ringP < 0 ? '0' : String((1 - ringP) * 0.8), transform: `scale(${0.4 + ringP * 0.9})` });
      return pos;
    },
  };
}

export { kf, lerp, vis };
