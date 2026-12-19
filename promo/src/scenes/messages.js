// Messages group: deleted, edited, view-once, device and exact time. Each runs in the recreated chat UI.
import { SCENES, DE, ED, VO, DT } from '../timeline.js';
import { h, clamp, ease, prog, lerp, style, pointIn } from '../lib.js';
import { caption, browserWindow, cursor, ic } from '../kit.js';
import { waApp, bubble, note, ICON } from '../wa.js';
import { sunset } from '../art.js';

/** The chat window every scene in this file uses, plus centered captions at the top. */
export function chatStage(appOpts, titles) {
  const root = h('div');
  const caps = titles.map((title) => {
    const c = caption({ title, x: 0, y: 58, width: 1920, size: 64 });
    c.el.style.textAlign = 'center';
    return c;
  });
  const win = browserWindow({ w: 1500, h: 860 });
  style(win.el, { left: '210px', top: '190px' });
  const app = waApp(appOpts);
  win.view.append(app.el);
  root.append(...caps.map((c) => c.el), win.el);
  return { root, caps, win, app };
}

/** A message arriving at t0: hidden before, then a springy pop. */
export function popIn(el, t, t0) {
  el.style.display = t < t0 ? 'none' : '';
  const p = prog(t, t0, t0 + 0.4, ease.outBack);
  style(el, { opacity: String(clamp(p * 2)), transform: `scale(${lerp(0.82, 1, p)})` });
}

/** A note appearing at t0 at the top of a bubble. */
function noteIn(n, t, t0) {
  n.style.display = t < t0 ? 'none' : '';
  const p = prog(t, t0, t0 + 0.4, ease.outQuart);
  style(n, { opacity: String(p), transform: `translateY(${(1 - p) * 6}px)` });
}

/** A soft teal ring around a bubble, to point at it. */
function ring(el, a) {
  el.style.boxShadow = a > 0.01 ? `0 0 0 ${2 + a * 2}px rgb(45 212 191 / ${a * 0.8}), 0 0 ${30 * a}px rgb(45 212 191 / ${a * 0.4})` : '';
}

export function deleted() {
  const [start, end] = SCENES.deleted;
  const s = chatStage({ active: 'noa' }, ['When someone *deletes a message…', '…it *stays. With a note.']);
  const a = bubble('Free tonight? 🎬', { time: '14:28' });
  const b = bubble('Yes! Which movie?', { me: true, time: '14:29' });
  const c = bubble('Honestly I only said yes to Dan because I feel bad 😬', { time: '14:32' });
  const n = note('🚫 Deleted for everyone');
  c.el.prepend(n);
  s.app.msgs.append(a.el, b.el, c.el);
  return {
    root: s.root,
    update(t) {
      s.caps[0].update(t, start + 0.15, DE.revoke - 0.4);
      s.caps[1].update(t, DE.revoke + 0.05);
      popIn(c.el, t, DE.msg);
      noteIn(n, t, DE.note);
      // the moment WhatsApp would blank it: a flash, then the note
      const flash = Math.max(0, 1 - Math.abs(t - DE.revoke - 0.1) / 0.2);
      c.el.style.filter = flash ? `brightness(${1 + flash * 0.6})` : '';
      ring(c.el, prog(t, DE.stay, DE.stay + 0.5) * (1 - prog(t, end - 0.8, end)));
    },
  };
}

export function edited() {
  const [start, end] = SCENES.edited;
  const s = chatStage({ active: 'dan' }, ['Edits don’t erase *the original.', 'Every version, *on the message.']);
  const a = bubble('Still on for tomorrow?', { me: true, time: '13:51' });
  const c = bubble('Dinner at 8?', { time: '13:52' });
  const edited = h('span', { class: 'wa-b__edited' }, 'Edited');
  c.meta.prepend(edited);
  c.body.style.paddingRight = '106px';
  const n = note('✏️ Original: Dinner at 8?');
  c.el.prepend(n);
  s.app.msgs.append(a.el, c.el);
  return {
    root: s.root,
    update(t) {
      s.caps[0].update(t, start + 0.15, ED.note - 0.2);
      s.caps[1].update(t, ED.note + 0.25);
      popIn(c.el, t, ED.msg);
      const isEdited = t >= ED.edit;
      c.body.textContent = isEdited ? 'Dinner at 9, running late' : 'Dinner at 8?';
      edited.style.display = isEdited ? '' : 'none';
      const flash = Math.max(0, 1 - Math.abs(t - ED.edit - 0.05) / 0.2);
      c.el.style.filter = flash ? `brightness(${1 + flash * 0.5})` : '';
      noteIn(n, t, ED.note);
      ring(c.el, prog(t, ED.note + 0.3, ED.note + 0.8) * (1 - prog(t, end - 0.8, end)));
    },
  };
}

export function viewOnce() {
  const [start, end] = SCENES.viewOnce;
  const s = chatStage({ active: 'lena' }, ['View once, *on your computer.', 'Your phone *resends it here.']);
  const a = bubble('Look what I saw from the hill', { time: '18:40' });
  // Web shows only a placeholder for view-once media: open it on your phone
  const ph = h('div', { class: 'wa-b' });
  const phText = h('div', { class: 'wa-vo', html: `${ic(ICON.once, 22)}<span>View once photo. For added privacy, open it on your phone.</span>` });
  ph.append(phText, h('span', { class: 'wa-b__meta' }, '18:41'));
  const photo = h('div', { class: 'wa-b' });
  const n = note('👁 View once, opened here by WhatsApp-Web-Enhanced');
  photo.append(n, h('div', { class: 'wa-b__photo', html: sunset(5) }), h('span', { class: 'wa-b__meta', style: { color: '#fff' } }, '18:41'));
  s.app.msgs.append(a.el, ph, photo);
  return {
    root: s.root,
    update(t) {
      s.caps[0].update(t, start + 0.15, VO.ask - 0.45);
      s.caps[1].update(t, VO.ask);
      popIn(ph, t, VO.placeholder);
      if (t >= VO.photo) ph.style.display = 'none';
      // while the phone answers, the placeholder pulses
      const pulse = t >= VO.ask && t < VO.photo ? 0.5 + 0.5 * Math.cos((t - VO.ask) * 7) : 1;
      phText.style.opacity = String(lerp(0.45, 1, pulse));
      popIn(photo, t, VO.photo);
      noteIn(n, t, VO.note);
      ring(photo, prog(t, VO.note + 0.3, VO.note + 0.8) * (1 - prog(t, end - 0.8, end)));
    },
  };
}

const deviceIcon = (kind) => h('span', { class: `wwe-device ${kind === 'me' ? 'is-me' : 'is-them'}`, html: ic(kind === 'pc' ? ICON.laptop : ICON.phone, 15) });

export function details() {
  const [start] = SCENES.details;
  const s = chatStage({ active: 'trip', status: 'Daniel, Noa, Sam, You' }, ['Which device. The time, *to the second.', 'Point at yours: *delivered and read.']);
  const rows = [
    [bubble('Who has the Airbnb link?', { who: 'dan', time: '14:20' }), 'phone', 'Dec 19, 2026, 2:20:07 PM'],
    [bubble('Sending it now', { who: 'noa', time: '14:21' }), 'pc', 'Dec 19, 2026, 2:21:33 PM'],
    [bubble('Flights are booked ✈️', { who: 'sam', time: '14:22' }), 'phone', 'Dec 19, 2026, 2:22:02 PM'],
    [bubble('Amazing, see you all Friday', { me: true, time: '14:22' }), 'me', 'Dec 19, 2026, 2:22:41 PM'],
  ];
  const notes = rows.map(([b, kind, when], i) => {
    const d = deviceIcon(kind);
    const n = note(when, 'wwe-time');
    n.style.fontStyle = 'normal';
    b.el.prepend(n);
    b.el.append(d);
    s.app.msgs.append(b.el);
    return { b, d, n, i };
  });
  const mine = notes[3];
  const cur = cursor(s.root);
  return {
    root: s.root,
    update(t) {
      s.caps[0].update(t, start + 0.15, DT.hover - 0.4);
      s.caps[1].update(t, DT.hover);
      for (const { d, n, i } of notes) {
        const at = DT.devices[Math.min(i, DT.devices.length - 1)] + (i === 3 ? 0.3 : 0);
        const p = prog(t, at, at + 0.35, ease.outBack);
        style(d, { opacity: String(clamp(p)), transform: `translateY(-50%) scale(${lerp(0.4, 1, p)})` });
        noteIn(n, t, at + 0.1);
      }
      mine.n.textContent = t >= DT.receipts ? 'Dec 19, 2026, 2:22:41 PM\nDelivered by 3, last 2:22:43 PM · Read by 3, last 2:23:10 PM' : 'Dec 19, 2026, 2:22:41 PM';
      ring(mine.b.el, prog(t, DT.receipts, DT.receipts + 0.4) * 0.8);
      const pt = () => pointIn(mine.b.el, s.root, 0.55, 0.7);
      cur.update(t, { path: [[DT.hover - 0.9, { x: 1500, y: 1000 }], [DT.hover, pt], [SCENES.details[1] + 1, pt]], show: [DT.hover - 0.9, SCENES.details[1] + 1] });
    },
  };
}
