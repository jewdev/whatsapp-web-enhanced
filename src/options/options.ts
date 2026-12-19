// Settings page, laid out like Glassgram's: group cards, the open group's features (with the health
// the WhatsApp Web tab reports), search, Appearance and Upkeep in the side column. Generated from
// FEATURES and GROUPS in ../shared/settings.ts.

import { SAVED_PREFIX } from '../shared/logic';
import { followGlass } from '../shared/lens';
import { DEFAULTS, FEATURES, GROUPS, HEALTH_TEXT, mergeSettings, type FeatureInfo, type GroupKey, type HealthReport, type Settings } from '../shared/settings';
import { GLASS_LABEL, GLASS_ORDER, initTheme, saveUi, THEME_LABEL, THEME_ORDER, themeIcon, mergeUi, UI_DEFAULTS, type Ui } from '../shared/theme';
import { availableUpdate, CHECK_EVERY_MS, fetchReleases, RELEASES_URL, type UpdateState } from '../shared/updates';
import { groupFromHash, panelShown } from './groups';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const VERSION = chrome.runtime.getManifest().version;

let settings: Settings;
let health: HealthReport = {};
let ui: Ui = UI_DEFAULTS;

$('version').textContent = `v${VERSION}`;

// ---------------- saved status ----------------
// The header pill scrolls away on a long page; the floating toast stands in for it meanwhile.
let pillInView = true;
new IntersectionObserver(([e]) => (pillInView = e.isIntersecting)).observe($('saved'));
let statusTimer: number | undefined;
function showStatus(text: string, error = false) {
  const pill = $('saved');
  const toast = $('save-toast');
  for (const el of [pill, toast]) {
    el.querySelector('span')!.textContent = text;
    el.classList.toggle('is-error', error);
  }
  pill.classList.add('is-on');
  toast.classList.toggle('is-on', !pillInView);
  clearTimeout(statusTimer);
  statusTimer = window.setTimeout(() => {
    pill.classList.remove('is-on', 'is-error');
    pill.querySelector('span')!.textContent = 'Saved';
    toast.classList.remove('is-on');
  }, error ? 3000 : 1600);
}

async function save(next: Settings) {
  settings = next;
  refreshCounts();
  try {
    await chrome.storage.sync.set({ settings });
    showStatus('Saved');
  } catch {
    showStatus("Couldn't save. Try again.", true);
  }
}

// ---------------- rendering ----------------
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

const GROUP_ICON: Record<GroupKey, string> = {
  messages: '<path d="M4.5 18.5 5.6 15A7.5 7.5 0 1 1 9 18.4Z"/>',
  chats: '<path d="M4 6.5h16M4 12h16M4 17.5h10"/>',
  privacy: '<path d="M12 3.5 5 6v5.5c0 4.2 3 7.6 7 9 4-1.4 7-4.8 7-9V6Z"/>',
  risky: '<path d="M12 3 2.5 20h19Z"/><path d="M12 10v4M12 17h.01"/>',
};
const icon = (g: GroupKey) =>
  `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${GROUP_ICON[g]}</svg>`;

const featuresOf = (g: GroupKey) => FEATURES.filter((f) => f.group === g);

function featureRow(f: FeatureInfo): HTMLElement {
  const block = el('div', 'feature');
  block.dataset.search = `${f.label} ${f.hint}`.toLowerCase();
  const row = el('div', 'row');
  const text = el('div', 'row__text');
  const title = el('div', 'row__title');
  const label = el('label', 'row__label', f.label);
  label.htmlFor = `f-${f.key}`;
  title.append(label);
  text.append(title, el('p', 'row__desc', f.hint));
  const h = health[f.key];
  if (h) {
    const status = el('span', 'row__status');
    status.dataset.health = h;
    status.append(el('span', 'dot'), el('span', '', HEALTH_TEXT[h]));
    text.append(status);
  }
  const sw = el('span', 'switch');
  const input = el('input');
  Object.assign(input, { type: 'checkbox', id: `f-${f.key}`, checked: settings[f.key] });
  input.setAttribute('role', 'switch');
  input.addEventListener('change', () => void save({ ...settings, [f.key]: input.checked }));
  sw.append(input, el('span', 'switch__track'));
  row.append(text, sw);
  block.append(row);
  return block;
}

function panel(g: (typeof GROUPS)[number]): HTMLElement {
  const sec = el('section', `panel glass${g.key === 'risky' ? ' panel--power' : ''}`);
  sec.id = g.key;
  sec.setAttribute('aria-labelledby', `${g.key}-title`);
  const head = el('header', 'panel__head');
  const ic = el('span', 'panel__icon');
  ic.innerHTML = icon(g.key);
  const h2 = el('h2', '', g.label);
  h2.id = `${g.key}-title`;
  const count = el('span', 'count');
  count.dataset.count = g.key;
  head.append(ic, h2, count);
  const list = el('div', 'panel__list');
  list.append(...featuresOf(g.key).map(featureRow));
  sec.append(head, el('p', 'panel__intro', g.intro), list);
  return sec;
}

function card(g: (typeof GROUPS)[number]): HTMLElement {
  const a = el('a', `group-card glass${g.key === 'risky' ? ' group-card--power' : ''}`);
  a.href = `#${g.key}`;
  a.dataset.target = g.key;
  const ic = el('span', 'group-card__icon');
  ic.innerHTML = icon(g.key);
  const count = el('span', 'group-card__count');
  count.dataset.count = g.key;
  a.append(ic, el('span', 'group-card__title', g.label), el('span', 'group-card__summary', g.intro.split('. ')[0].replace(/\.$/, '') + '.'), count);
  return a;
}

const groupIds = GROUPS.map((g) => g.key as string);
let openGroup = groupFromHash(location.hash, groupIds, groupIds[0]);

function render() {
  const scrollY = window.scrollY;
  $('nav').replaceChildren(...GROUPS.map(card));
  $('sections').replaceChildren(...GROUPS.map(panel));
  $('note').hidden = Object.keys(health).length > 0;
  $<HTMLInputElement>('search').placeholder = `Search ${FEATURES.length} settings`;
  refreshCounts();
  applySearch($<HTMLInputElement>('search').value);
  window.scrollTo(0, scrollY);
}

function refreshCounts() {
  for (const g of GROUPS) {
    const fs = featuresOf(g.key);
    const text = `${fs.filter((f) => settings[f.key]).length} of ${fs.length} on`;
    document.querySelectorAll(`[data-count="${g.key}"]`).forEach((c) => (c.textContent = text));
  }
}

// ---------------- search and the open group ----------------
function applySearch(q: string) {
  const query = q.trim().toLowerCase();
  let any = false;
  document.querySelectorAll<HTMLElement>('.panel').forEach((p) => {
    let hit = false;
    p.querySelectorAll<HTMLElement>('.feature').forEach((f) => {
      f.hidden = !!query && !f.dataset.search!.includes(query);
      hit ||= !f.hidden;
    });
    p.hidden = !panelShown(p.id, openGroup, query, hit);
    any ||= hit;
  });
  document.querySelectorAll<HTMLElement>('.group-card').forEach((a) => {
    const id = a.dataset.target!;
    a.classList.toggle('is-dim', !!query && !!document.getElementById(id)?.hidden);
    if (!query && id === openGroup) a.setAttribute('aria-current', 'true');
    else a.removeAttribute('aria-current');
  });
  $('empty').hidden = any;
}

window.addEventListener('hashchange', () => {
  const id = groupFromHash(location.hash, groupIds, '');
  if (!id) return;
  openGroup = id;
  $<HTMLInputElement>('search').value = '';
  applySearch('');
  document.getElementById(id)?.scrollIntoView({ block: 'nearest' });
});
$('search').addEventListener('input', (e) => applySearch((e.target as HTMLInputElement).value));
// "/" jumps to search, as in Glassgram.
document.addEventListener('keydown', (e) => {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
  if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return;
  e.preventDefault();
  $('search').focus();
});

// ---------------- appearance ----------------
function segmented<T extends string>(id: string, order: T[], labels: Record<T, string>, current: T, pick: (choice: T) => Promise<void>) {
  const group = $(id);
  group.replaceChildren(
    ...order.map((choice) => {
      const b = el('button', 'segmented__opt');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(choice === current));
      b.tabIndex = choice === current ? 0 : -1;
      b.title = labels[choice];
      b.innerHTML = themeIcon(choice as never);
      b.append(el('span', 'segmented__label', labels[choice]));
      b.addEventListener('click', async () => {
        segmented(id, order, labels, choice, pick);
        await pick(choice);
        showStatus('Saved');
      });
      return b;
    }),
  );
  // Arrow keys move between options, as in a native radio group.
  group.onkeydown = (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const i = (order.indexOf(current) + (e.key === 'ArrowRight' ? 1 : -1) + order.length) % order.length;
    (group.children[i] as HTMLButtonElement).click();
    requestAnimationFrame(() => (group.children[i] as HTMLButtonElement).focus());
  };
}

function renderUi() {
  segmented('theme', THEME_ORDER, THEME_LABEL, ui.theme, (theme) => saveUi({ theme }));
  segmented('glass', GLASS_ORDER, GLASS_LABEL, ui.glass, (glass) => saveUi({ glass }));
  $<HTMLInputElement>('ui-animations').checked = ui.animations;
  $<HTMLInputElement>('ui-updates').checked = ui.updates;
}
for (const key of ['animations', 'updates'] as const) {
  $<HTMLInputElement>(`ui-${key}`).addEventListener('change', async (e) => {
    await saveUi({ [key]: (e.target as HTMLInputElement).checked });
    showStatus('Saved');
    if (key === 'updates' && ui.updates) void checkUpdates(false);
  });
}

// ---------------- updates ----------------
const loadUpdates = async () => ((await chrome.storage.local.get('updates')).updates as UpdateState | undefined) ?? { releases: [] };

function renderUpdates(state: UpdateState) {
  const next = availableUpdate(state, VERSION);
  const status = $('update-status');
  status.className = 'updates__status';
  if (next) {
    status.textContent = `Version ${next.version} is out.`;
    status.classList.add('is-new');
  } else if (state.error) {
    status.textContent = `Couldn't check: ${state.error}`;
    status.classList.add('is-error');
  } else if (state.checkedAt) {
    const when = new Date(state.checkedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    status.textContent = state.releases.length ? `Up to date. Checked ${when}.` : `No releases yet. Checked ${when}.`;
  } else status.textContent = `You have v${VERSION}.`;

  $('update').hidden = !next;
  if (!next) return;
  $('update-title').textContent = `Version ${next.version} is ready`;
  $('update-sub').textContent = `You have v${VERSION}.`;
  $('update-notes').textContent = next.notes.trim() || 'No notes for this release.';
  $<HTMLAnchorElement>('update-download').href = next.zipUrl ?? next.url ?? RELEASES_URL;
  $('update-skip').onclick = async () => {
    const s = { ...(await loadUpdates()), skipped: next.version };
    await chrome.storage.local.set({ updates: s });
    renderUpdates(s);
  };
}

async function checkUpdates(force: boolean) {
  const state = await loadUpdates();
  if (!force && state.checkedAt && Date.now() - state.checkedAt < CHECK_EVERY_MS) return renderUpdates(state);
  $('update-status').textContent = 'Checking…';
  let next: UpdateState;
  try {
    next = { ...state, releases: await fetchReleases(), checkedAt: Date.now(), error: undefined };
  } catch (e) {
    next = { ...state, checkedAt: Date.now(), error: e instanceof Error ? e.message : 'network error' };
  }
  await chrome.storage.local.set({ updates: next });
  renderUpdates(next);
}
$('update-check').addEventListener('click', () => void checkUpdates(true));
$('update-reload').addEventListener('click', () => chrome.runtime.reload());

// ---------------- your settings ----------------
$('export').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify({ settings, ui }, null, 2)], { type: 'application/json' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'whatsapp-web-enhanced-settings.json' });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
});
const file = $<HTMLInputElement>('import-file');
$('import').addEventListener('click', () => file.click());
file.addEventListener('change', async () => {
  const f = file.files?.[0];
  file.value = '';
  if (!f) return;
  try {
    const raw = JSON.parse(await f.text()) as { settings?: unknown; ui?: unknown };
    if (!raw || typeof raw !== 'object' || !raw.settings) throw new Error('not an export');
    // mergeSettings / saveUi keep only known keys and values.
    await save(mergeSettings(raw.settings));
    if (raw.ui && typeof raw.ui === 'object') await saveUi(raw.ui as Partial<Ui>);
    render();
  } catch {
    showStatus("That file isn't a settings export.", true);
  }
});
const dialog = $<HTMLDialogElement>('confirm');
$('reset').addEventListener('click', () => dialog.showModal());
dialog.addEventListener('close', async () => {
  if (dialog.returnValue !== 'reset') return;
  await save({ ...DEFAULTS });
  await saveUi(UI_DEFAULTS);
  render();
});

// ---------------- start ----------------
followGlass();
initTheme((next) => {
  ui = next;
  renderUi();
});
const [sync, local, keys] = await Promise.all([
  chrome.storage.sync.get(['settings', 'ui']),
  chrome.storage.local.get('health'),
  chrome.storage.local.getKeys?.() ?? chrome.storage.local.get(null).then(Object.keys),
]);
settings = mergeSettings(sync.settings);
ui = mergeUi(sync.ui);
health = (local.health as HealthReport) ?? {};
const savedCount = keys.filter((k) => k.startsWith(SAVED_PREFIX)).length;
$('saved-count').textContent = savedCount === 1 ? '1 message kept' : `${savedCount} messages kept`;
render();
if (ui.updates) void checkUpdates(false);
else renderUpdates(await loadUpdates());

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.health) {
    health = (changes.health.newValue as HealthReport) ?? {};
    render();
  }
  // Another tab, the popup, or Alt+B on WhatsApp Web.
  if (area === 'sync' && changes.settings) {
    const next = mergeSettings(changes.settings.newValue);
    if (JSON.stringify(next) === JSON.stringify(settings)) return; // our own save: keep focus where it is
    settings = next;
    render();
  }
});
