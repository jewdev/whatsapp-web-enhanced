// A recreated WhatsApp Web screen (dark theme) for the scenes: fictional people, no logos. The extension's
// own marks (notes, device icons, header buttons) copy what src/inject/features/ and src/inject/dom.ts draws on the real page.
import { h, frag } from './lib.js';
import { ic } from './kit.js';
import { AVATAR } from './art.js';

export const PEOPLE = {
  noa: { name: 'Noa Bergman', color: AVATAR[0] },
  dan: { name: 'Daniel Ortiz', color: AVATAR[5] },
  trip: { name: 'Lisbon trip ✈️', color: AVATAR[3] },
  mom: { name: 'Mom', color: AVATAR[2] },
  books: { name: 'Book club', color: AVATAR[4] },
  lena: { name: 'Lena Park', color: AVATAR[1] },
  sam: { name: 'Sam Weiss', color: AVATAR[6] },
  work: { name: 'Design team', color: AVATAR[7] },
};

const CHATS = [
  ['noa', 'Can you grab the tickets?', '14:32', 2],
  ['trip', 'Daniel: who has the Airbnb link?', '14:20'],
  ['dan', 'Dinner at 9 then', '13:58'],
  ['mom', '📷 Photo', '12:41'],
  ['books', 'Lena: chapter 12 is wild', '11:05', 5],
  ['lena', 'haha yes', 'Yesterday'],
  ['sam', 'Voice message', 'Yesterday'],
  ['work', 'Sam: shipped 🎉', 'Monday'],
];

export const ICON = {
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  dots: '<circle cx="12" cy="5.5" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="18.5" r="1.3" fill="currentColor"/>',
  newChat: '<path d="M4.5 18.5 5.6 15A7.5 7.5 0 1 1 9 18.4Z"/><path d="M12 8.5v6M9 11.5h6"/>',
  chats: '<path d="M4.5 18.5 5.6 15A7.5 7.5 0 1 1 9 18.4Z"/>',
  status: '<circle cx="12" cy="12" r="8" stroke-dasharray="4 2.2"/><circle cx="12" cy="12" r="4"/>',
  people: '<circle cx="9" cy="9" r="3.2"/><path d="M3.5 19c.6-3 2.8-4.6 5.5-4.6s4.9 1.6 5.5 4.6"/><path d="M15.5 6.2a3 3 0 0 1 0 5.6M17.5 14.6c1.6.6 2.6 2 3 4.4"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  smile: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0"/><circle cx="9.3" cy="10" r="1" fill="currentColor"/><circle cx="14.7" cy="10" r="1" fill="currentColor"/>',
  mic: '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5"/>',
  pin: '<path d="M9 4h6l-1 6 3 3H7l3-3Z"/><path d="M12 13v7"/>',
  ban: '<circle cx="12" cy="12" r="8"/><path d="m6.3 6.3 11.4 11.4"/>',
  phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
  laptop: '<rect x="4" y="5" width="16" height="10.5" rx="1.5"/><path d="M2.5 19h19"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15Z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  bellOn: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15Z" fill="currentColor"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  download: '<path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 19h14"/>',
  once: '<circle cx="12" cy="12" r="8.5" stroke-dasharray="3 2"/><path d="M11 9l1.5-1v8"/>',
};
const TICKS = '<svg viewBox="0 0 18 11" width="16" height="11"><path d="M1 6l3 3 6.5-7.5M7 9l1 1 7-8.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';

export const avatar = (who, sm = false) => {
  const p = PEOPLE[who];
  return h('span', { class: `wa-av${sm ? ' wa-av--sm' : ''}`, style: { background: p.color } }, p.name.replace(/[^\p{L}]/gu, '').slice(0, 1));
};

/** The whole app: rail, chat list, open chat. Returns handles the scenes animate. */
export function waApp({ active = 'noa', status = 'online', pins = [] } = {}) {
  const rail = frag(`<div class="wa-rail">
    <i class="is-on">${ic(ICON.chats, 22)}</i><i>${ic(ICON.status, 22)}</i><i>${ic(ICON.people, 22)}</i>
    <i style="margin-top:auto">${ic(ICON.gear, 22)}</i></div>`);
  const rows = {};
  const list = h('div', {});
  for (const [key, last, time, unread] of CHATS) {
    const pinned = pins.includes(key);
    const row = frag(`<div class="wa-row${key === active ? ' is-active' : ''}"><div class="wa-row__text">
      <div class="wa-row__top"><span class="wa-row__name"></span><span class="wa-row__time${unread ? ' is-unread' : ''}">${time}</span></div>
      <div class="wa-row__bot"><span class="wa-row__last"></span>${pinned ? `<span class="wa-row__pin">${ic(ICON.pin, 16)}</span>` : ''}${unread ? `<span class="wa-row__badge">${unread}</span>` : ''}</div>
    </div></div>`);
    const av = avatar(key);
    row.prepend(av);
    row.querySelector('.wa-row__name').textContent = PEOPLE[key].name;
    row.querySelector('.wa-row__last').textContent = last;
    rows[key] = { row, av };
  }
  // pinned chats first, like the real list
  const order = [...pins, ...CHATS.map((c) => c[0]).filter((k) => !pins.includes(k))];
  list.append(...order.map((k) => rows[k].row));
  const side = h(
    'div',
    { class: 'wa-side' },
    frag(`<div class="wa-side__head">Chats<span>${ic(ICON.newChat, 22)}${ic(ICON.dots, 22)}</span></div>`),
    frag(`<div class="wa-search">${ic(ICON.search, 18)}<span>Search or start a new chat</span></div>`),
    frag('<div class="wa-filters"><span class="is-on">All</span><span>Unread</span><span>Favorites</span><span>Groups</span></div>'),
    list,
  );

  const headBtns = h('div', { class: 'wa-head__btns' }, h('i', { html: ic(ICON.search, 20) }), h('i', { html: ic(ICON.dots, 20) }));
  const statusEl = h('span', {}, status);
  const head = h('div', { class: 'wa-head' }, avatar(active, true), h('div', { class: 'wa-head__who' }, h('b', {}, PEOPLE[active].name), statusEl), headBtns);
  const msgs = h('div', { class: 'wa-msgs' }, h('div', { class: 'wa-day' }, 'Today'));
  const foot = frag(`<div class="wa-foot">${ic(ICON.plus, 24)}<div class="wa-foot__box">${ic(ICON.smile, 22)}<span style="margin-left:12px">Type a message</span></div>${ic(ICON.mic, 24)}</div>`);
  const main = h('div', { class: 'wa-main' }, head, msgs, foot);
  const el = h('div', { class: 'wa' }, rail, side, main);
  return { el, side, main, head, headBtns, statusEl, msgs, rows, foot };
}

/** One bubble. `opts.who` sets the sender line (groups); `me` puts it on the right with ticks. */
export function bubble(text, { me = false, time = '14:32', who, grey = false, edited = false } = {}) {
  const el = h('div', { class: `wa-b${me ? ' is-me' : ''}` });
  if (who) el.append(h('div', { class: 'wa-b__who', style: { color: PEOPLE[who].color.replace('#', '#') } }, PEOPLE[who].name));
  const body = h('div', { class: 'wa-b__text' }, text);
  const meta = h('span', { class: 'wa-b__meta' });
  if (edited) meta.append(h('span', { class: 'wa-b__edited' }, 'Edited'));
  meta.append(time);
  if (me) meta.append(h('span', { class: `ticks${grey ? ' is-grey' : ''}`, html: TICKS }));
  el.append(body, meta);
  return { el, body, meta };
}

/** The extension's note at the top of a bubble (addNote in src/inject/features/ and src/inject/dom.ts). */
export function note(text, cls = '') {
  return h('div', { class: `wwe-note ${cls}`, dir: 'auto' }, text);
}
