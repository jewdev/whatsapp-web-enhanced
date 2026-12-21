// Privacy blur (with the real popup's privacy switches) and the chat tools: online alerts, export, pins.
import { SCENES, PV, CH, RP } from '../timeline.js';
import { h, clamp, ease, prog, lerp, style, pointIn } from '../lib.js';
import { ic, cursor, extFrame, driveSwitch, scrollTo, POPUP_W } from '../kit.js';
import { bubble, ICON, PEOPLE } from '../wa.js';
import { chatStage, popIn } from './messages.js';

const POP_H = 600;

/** The toolbar popup, anchored under the extension's icon like Chromium's extension popups. */
export function popupFrame(name) {
  const fr = extFrame(name, '/src/popup/index.html', POPUP_W, POP_H);
  fr.iframe.style.position = 'static';
  const wrap = h('div', { class: 'abs', style: { left: `${1696 - POPUP_W}px`, top: '268px', width: `${POPUP_W}px`, height: `${POP_H}px`, borderRadius: '12px', overflow: 'hidden', background: '#080a12', boxShadow: '0 30px 70px -10px rgb(0 0 0 / 0.75), 0 0 0 1px rgb(255 255 255 / 0.1)' } }, fr.iframe);
  return {
    ...fr,
    wrap,
    /** Open between t0 and t1 (exclusive), with Chromium's small drop-in. */
    show(t, t0, t1) {
      const p = Math.min(prog(t, t0, t0 + 0.3, ease.outQuart), 1 - prog(t, t1, t1 + 0.2));
      style(wrap, { opacity: String(p), transform: `translateY(${(1 - p) * -10}px) scale(${lerp(0.96, 1, p)})`, transformOrigin: '90% 0', visibility: p ? 'visible' : 'hidden' });
      const doc = fr.doc();
      if (doc) doc.documentElement.style.background = '#080a12';
      return doc;
    },
  };
}

// what the privacyBlur feature blurs (src/inject/features/ and src/inject/dom.ts), in the recreated screen
const BLUR = '.wa-row, .wa-head__who, .wa-head .wa-av, .wa-b, .wa-foot__box';

export function privacy() {
  const [start, end] = SCENES.privacy;
  const s = chatStage({ active: 'noa' }, ['Nobody reads *over your shoulder.', 'Your privacy, *your switches.']);
  s.app.msgs.append(bubble('The surprise party is Saturday 🤫', { time: '14:30' }).el, bubble('I’ll bring the cake', { me: true, time: '14:31' }).el, bubble('Don’t tell Dan!', { time: '14:32' }).el);
  const blurred = [...s.app.el.querySelectorAll(BLUR)];
  const target = s.app.rows.trip.row;
  const key = h('div', { class: 'abs', style: { left: '714px', width: '996px', top: '600px', display: 'flex', justifyContent: 'center' } }, h('span', { class: 'keycap', html: '<kbd>Alt</kbd>+<kbd>B</kbd><span style="margin-left:8px;color:var(--ink-2);font-weight:500">turns it on and off</span>' }));
  const pop = popupFrame('privacy');
  const cur = cursor(s.root);
  s.root.append(key, pop.wrap, cur.el);
  s.root.insertBefore(key, cur.el);
  const keys = ['hiddenReadTicks', 'noReadReceipts', 'noStatusSeen', 'hideTyping'];
  return {
    root: s.root,
    ready: pop.ready,
    update(t) {
      s.caps[0].update(t, start + 0.15, PV.toggles[0] - 0.9);
      s.caps[1].update(t, PV.toggles[0] - 0.5);
      const b = prog(t, PV.blur, PV.blur + 0.4) * 7;
      const reveal = Math.min(prog(t, PV.hover, PV.hover + 0.25), 1 - prog(t, PV.unhover, PV.unhover + 0.25));
      for (const el of blurred) {
        const r = el === target ? reveal : 0;
        el.style.filter = b * (1 - r) > 0.05 ? `blur(${b * (1 - r)}px)` : '';
      }
      const kp = Math.min(prog(t, PV.blur, PV.blur + 0.4, ease.outBack), 1 - prog(t, PV.toggles[0] - 1, PV.toggles[0] - 0.6));
      style(key, { opacity: String(clamp(kp)), transform: `translateY(${(1 - kp) * 20}px)` });
      const pt = () => pointIn(target, s.root, 0.5, 0.5);
      // then the popup: the cursor flips four privacy switches
      const popAt = PV.toggles[0] - 0.7;
      const doc = pop.show(t, popAt, end + 1);
      const sw = (k) => () => pointIn(doc?.getElementById(`f-${k}`)?.parentElement ?? pop.wrap, s.root, 0.5, 0.5);
      if (doc) {
        const row = doc.getElementById(`f-${keys[0]}`)?.closest('.row');
        const se = doc.scrollingElement;
        if (row) scrollTo(doc, Math.max(0, row.getBoundingClientRect().top + se.scrollTop - 150));
        keys.forEach((k, i) => driveSwitch(doc, `f-${k}`, t, PV.toggles[i]));
      }
      cur.update(t, {
        path: [[PV.hover - 0.6, { x: 1200, y: 1000 }], [PV.hover, pt], [PV.unhover, pt], [PV.unhover + 0.4, { x: 1100, y: 900 }], ...keys.flatMap((k, i) => [[PV.toggles[i] - 0.15, sw(k)], [PV.toggles[i] + 0.2, sw(k)]]), [end + 1, sw(keys[3])]],
        clicks: PV.toggles,
        shapes: [[0, 'arrow'], [PV.toggles[0] - 0.3, 'hand']],
        show: [PV.hover - 0.6, end + 1],
      });
    },
  };
}

export function chats() {
  const [start, end] = SCENES.chats;
  const pins = ['noa', 'trip', 'dan', 'mom', 'books'];
  const s = chatStage({ active: 'noa', status: 'last seen today at 13:05', pins }, ['Know when they’re *online.', 'Export a chat *as text.', 'Pin up to *20 chats.']);
  s.app.msgs.append(bubble('Call me when you’re free', { me: true, time: '13:04' }).el);
  // the extension's two header buttons, before search (headerButton in src/inject/features/ and src/inject/dom.ts)
  const bell = h('i', { class: 'wwe-head-btn', html: ic(ICON.bell, 20) });
  const exp = h('i', { class: 'wwe-head-btn', html: ic(ICON.download, 20) });
  s.app.headBtns.prepend(bell, exp);
  const dot = h('span', { class: 'wwe-online' });
  s.app.rows.noa.av.append(dot);
  const toast = h('div', { class: 'abs', style: { right: '24px', top: '120px', width: '360px', padding: '14px 16px', borderRadius: '12px', background: '#2b2c31', boxShadow: '0 16px 40px rgb(0 0 0 / 0.55), 0 0 0 1px rgb(255 255 255 / 0.08)', font: '14px/1.35 "Segoe UI", sans-serif', color: '#e8e8ea', zIndex: '40' } });
  toast.innerHTML = `<div style="display:flex;gap:12px;align-items:center"><img src="/repo/docs/icon.svg" width="34" height="34" style="border-radius:8px"><div><b style="font-weight:600">${PEOPLE.noa.name} is online</b><div style="color:#a7a9b1;margin-top:2px">web.whatsapp.com</div></div></div>`;
  s.win.view.append(toast);
  const dlb = h('div', { class: 'dlb' },
    h('div', { class: 'dlb__title' }, 'Recent download history'),
    h('div', { class: 'dlb__row' }, h('span', { class: 'dlb__file' }, 'TXT'), h('div', {}, h('div', { class: 'dlb__name' }, `WhatsApp chat - ${PEOPLE.noa.name} - 2026-12-19.txt`), h('div', { class: 'dlb__meta' }, '214 messages • 18 KB • Done'))));
  s.win.view.append(dlb);
  const pinIcons = [...s.app.side.querySelectorAll('.wa-row__pin')];
  const cur = cursor(s.root);
  return {
    root: s.root,
    update(t) {
      s.caps[0].update(t, start + 0.15, CH.exportClick - 0.6);
      s.caps[1].update(t, CH.exportClick - 0.2, CH.file + 1.0);
      s.caps[2].update(t, CH.file + 1.4);
      const on = t >= CH.bell;
      bell.innerHTML = ic(on ? ICON.bellOn : ICON.bell, 20);
      bell.classList.toggle('is-on', on);
      s.app.statusEl.textContent = t >= CH.online ? 'online' : 'last seen today at 13:05';
      const dp = prog(t, CH.online, CH.online + 0.35, ease.outBack);
      style(dot, { opacity: String(clamp(dp)), transform: `scale(${dp})` });
      const tp = Math.min(prog(t, CH.online + 0.1, CH.online + 0.45, ease.outQuart), 1 - prog(t, CH.exportClick - 0.5, CH.exportClick - 0.2));
      style(toast, { opacity: String(tp), transform: `translateX(${(1 - tp) * 30}px)` });
      const bp = Math.min(prog(t, CH.file, CH.file + 0.3, ease.outQuart), 1 - prog(t, CH.file + 1.3, CH.file + 1.6));
      style(dlb, { opacity: String(bp), transform: `translateY(${(1 - bp) * -8}px)` });
      // pins: glow the pin icons in turn
      pinIcons.forEach((p, i) => {
        const g = prog(t, CH.file + 1.6 + i * 0.12, CH.file + 1.9 + i * 0.12);
        p.style.color = g ? `color-mix(in srgb, #2dd4bf ${g * 100}%, #8696a0)` : '';
      });
      const at = (el) => () => pointIn(el, s.root, 0.5, 0.5);
      cur.update(t, {
        path: [[start + 0.2, { x: 1500, y: 900 }], [CH.bell - 0.1, at(bell)], [CH.exportClick - 0.6, at(bell)], [CH.exportClick - 0.1, at(exp)], [CH.file + 1.2, at(exp)], [CH.file + 1.7, at(pinIcons[0])], [end + 1, at(pinIcons[2])]],
        clicks: [CH.bell, CH.exportClick],
        shapes: [[0, 'hand']],
        show: [start + 0.2, end + 1],
      });
    },
  };
}

// Quick replies: "/" in the message box opens the extension's glass list (src/inject/features/quick-replies.ts).
const REPLIES = [
  ['omw', 'On my way {name}, there by {time} 🚗'],
  ['thx', 'Thanks {name}, you’re the best!'],
  ['call', 'Can’t talk now, I’ll call you back'],
];

export function replies() {
  const [start, end] = SCENES.replies;
  const s = chatStage({ active: 'noa' }, ['Type */ for *quick replies.', 'It fills in *{name} and *{time}.']);
  s.app.msgs.append(bubble('Are you close? We’re at the entrance', { time: '14:31' }).el);
  const sent = bubble('On my way Noa, there by 14:40 🚗', { me: true, time: '14:32' });
  s.app.msgs.append(sent.el);
  const box = s.app.foot.querySelector('.wa-foot__box span');
  const list = h('div', { class: 'wwe-qr wwe-glass wwe-dark abs', role: 'listbox' }, h('div', { class: 'wwe-qr-title' }, 'Quick replies'));
  const items = REPLIES.map(([k, text]) => {
    const b = h('div', { class: 'wwe-qr-item wwe-g-item' }, h('b', {}, `/${k}`), h('span', {}, text));
    list.append(b);
    return b;
  });
  list.append(h('div', { class: 'wwe-qr-item wwe-g-item wwe-qr-manage' }, '✎ Manage quick replies'));
  s.app.main.append(list);
  const cur = cursor(s.root);
  return {
    root: s.root,
    update(t) {
      s.caps[0].update(t, start + 0.15, RP.pick - 0.2);
      s.caps[1].update(t, RP.pick + 0.1);
      const text = t >= RP.send ? '' : t >= RP.pick ? sent.body.textContent : t >= RP.slash ? '/' : '';
      box.textContent = text || 'Type a message';
      box.style.color = text ? '#e9edef' : '';
      const lp = Math.min(prog(t, RP.slash + 0.05, RP.slash + 0.35, ease.outQuart), 1 - prog(t, RP.pick, RP.pick + 0.15));
      style(list, { opacity: String(lp), transform: `translateY(${(1 - lp) * 8}px)`, visibility: lp ? 'visible' : 'hidden' });
      items.forEach((b, i) => b.setAttribute('aria-selected', String(i === 0)));
      popIn(sent.el, t, RP.send);
      const at = (el, x = 0.3) => () => pointIn(el, s.root, x, 0.5);
      cur.update(t, {
        path: [[start + 0.4, { x: 1300, y: 980 }], [RP.slash + 0.4, { x: 1150, y: 960 }], [RP.pick - 0.15, at(items[0])], [RP.pick + 0.6, at(items[0])], [end + 1, { x: 1350, y: 1000 }]],
        clicks: [RP.pick],
        shapes: [[0, 'arrow'], [RP.slash + 0.5, 'hand']],
        show: [start + 0.4, end + 1],
      });
    },
  };
}
