// Settings page, laid out like Glassgram's: group cards, the open group's features (with the health
// the WhatsApp Web tab reports), search, Appearance and Upkeep in the side column. Generated from
// FEATURES and GROUPS in ../shared/settings.ts.

import { SAVED_PREFIX, storedKeys } from '../shared/saved';
import { download, el, select } from '../shared/dom';
import { groupIcon } from '../shared/icons';
import { DEVICES } from '../shared/logic';
import { followGlass } from '../shared/lens';
import { DEFAULTS, FEATURES, GROUPS, HEALTH_TEXT, isOn, mergeSettings, type FeatureInfo, type GroupKey, type HealthReport, type Settings } from '../shared/settings';
import { GLASS_LABEL, GLASS_ORDER, initTheme, saveUi, THEME_LABEL, THEME_ORDER, themeIcon, mergeUi, UI_DEFAULTS, type Ui } from '../shared/theme';
import { downloadRelease, renderReleaseNotes } from '../shared/release-notes';
import { SIGNING_KEY } from '../shared/signing-key';
import { availableUpdate, between, loadUpdateState, newerThan, onUpdateStateChanged, patchUpdateState, RELEASES_URL, type Release, type UpdateState } from '../shared/updates';
import { groupFromHash, panelShown } from './groups';
import { canSelfUpdate, forgetFolder, isBrave, savedFolder, selfUpdate, showInstallFolder, UpdateError, type Step } from './self-update';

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
const icon = (g: GroupKey) => groupIcon(g);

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
  block.append(row);
  if (f.key === 'spoofDevice') {
    row.append(text, select(`f-${f.key}`, f.label, DEVICES, settings.spoofDevice, (spoofDevice) => void save({ ...settings, spoofDevice })));
    return block;
  }
  const sw = el('span', 'switch');
  const input = el('input');
  Object.assign(input, { type: 'checkbox', id: `f-${f.key}`, checked: settings[f.key] });
  input.setAttribute('role', 'switch');
  input.addEventListener('change', () => void save({ ...settings, [f.key]: input.checked }));
  sw.append(input, el('span', 'switch__track'));
  row.append(text, sw);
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
    const text = `${fs.filter((f) => isOn(settings, f.key)).length} of ${fs.length} on`;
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
  });
}

// ---------------- updates ----------------
// As in Glassgram: the background checks, this page shows the result, the notes of every version since
// the installed one, "What's new" after an update, and installs an update in one click where it can.
/** Firefox installs Mozilla-signed updates itself: no folder or ZIP steps there. */
const FIREFOX = location.protocol === 'moz-extension:';
let checking = false;
let installing = false;
let folderAsked = false;
const KEEP_OPEN = 'Keep this page open. WhatsApp Web Enhanced reloads when it is done.';
let downloadId: number | undefined;
const STEP_LABEL: Record<Step, string> = { folder: 'Waiting for folder…', download: 'Downloading…', install: 'Installing…' };

function ago(ts: number): string {
  const min = Math.round((Date.now() - ts) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
}

function renderUpdates(state: UpdateState) {
  const pending = newerThan(state.releases, VERSION);
  const update = availableUpdate(state, VERSION);

  // Sidebar status line.
  const status = $('update-status');
  status.classList.toggle('is-new', !checking && !!pending.length);
  status.classList.toggle('is-error', !checking && !pending.length && !!state.error);
  if (checking) status.textContent = 'Checking…';
  else if (pending.length) {
    const link = el('a', '', `Version ${pending[0].version} is available`);
    link.href = '#update';
    // A skipped version stays reachable from here.
    link.addEventListener('click', () => state.skipped && patchUpdateState({ skipped: undefined }));
    status.replaceChildren(link);
  } else if (state.error) status.textContent = state.error;
  else status.textContent = state.checkedAt ? `Up to date · checked ${ago(state.checkedAt)}` : 'Not checked yet';

  // "Update available" card, with the notes of every version since the installed one.
  $('update').hidden = !update;
  if (update) {
    $('update-card-title').textContent = `Version ${update.version} is available`;
    $('update-card-sub').textContent = `You have ${VERSION}.${pending.length > 1 ? ` Changes from ${pending.length} new versions below.` : ' Here is what changed.'}`;
    $('update-card-notes').replaceChildren(renderReleaseNotes(pending));
    const dl = $<HTMLButtonElement>('update-download');
    dl.onclick = async () => {
      dl.disabled = true;
      dl.textContent = 'Downloading…';
      try {
        downloadId = await downloadRelease(update);
      } catch {
        dl.disabled = false;
        dl.textContent = 'Download ZIP';
        showStatus("Couldn't start the download.", true);
      }
    };
    $('update-skip').onclick = () => patchUpdateState({ skipped: update.version });
    $('update-firefox').hidden = !FIREFOX;
    $('update-oneclick').hidden = $('update-manual').hidden = FIREFOX;
    // Opening the signed .xpi makes Firefox offer to install it; the release page if it has none.
    if (FIREFOX) $('update-xpi').onclick = () => chrome.tabs.create({ url: update.xpiUrl ?? update.url });
    else void renderOneClick(update, state);
  }

  // "What's new" card after an update was installed.
  const from = state.updatedFrom;
  $('whats-new').hidden = !from;
  if (from) {
    $('whats-new-title').textContent = `Updated to ${VERSION}`;
    $('whats-new-sub').textContent = `You were on ${from}. Here is what changed.`;
    const changed = between(state.releases, from, VERSION);
    const notes = $('whats-new-notes');
    if (changed.length) notes.replaceChildren(renderReleaseNotes(changed));
    else {
      const p = el('p', 'update-card__sub', state.error ? "Release notes couldn't load. " : 'Loading release notes…');
      if (state.error) {
        const a = el('a', '', 'See them on GitHub');
        a.href = RELEASES_URL;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        p.append(a);
      }
      notes.replaceChildren(p);
    }
  }
}

/** "Update now" when the browser can write to the extension folder; otherwise the manual steps, open. */
async function renderOneClick(update: Release, state: UpdateState) {
  const btn = $<HTMLButtonElement>('update-install');
  const pick = $<HTMLButtonElement>('update-pick');
  const note = $('update-install-note');
  const forget = $('update-forget');
  const panel = $('update-folder');
  const supported = canSelfUpdate() && !!update.zipUrl && !!update.zipSha256 && !!update.zipSigUrl && !!SIGNING_KEY;
  $<HTMLDetailsElement>('update-manual').open ||= !supported;
  $('update-download').classList.toggle('pill-btn--accent', !supported);

  if (!supported) {
    btn.hidden = forget.hidden = panel.hidden = true;
    note.hidden = false;
    note.classList.remove('is-error');
    note.textContent = !canSelfUpdate()
      ? isBrave()
        ? 'One-click updates are off in Brave. Turn on brave://flags/#file-system-access-api and restart Brave to get an Update now button here.'
        : "This browser can't update WhatsApp Web Enhanced in one click. Follow the steps below."
      : "This release can't be installed in one click. Follow the steps below.";
    return;
  }

  // No folder yet: "Update now" first explains which folder to pick, then "Choose folder" opens the picker.
  const folder = await savedFolder();
  const asking = !folder && folderAsked;
  btn.hidden = asking;
  panel.hidden = !asking;
  forget.hidden = !folder || installing;
  note.classList.toggle('is-error', !!state.installError);
  note.hidden = asking && !state.installError && !installing;
  if (state.installError) note.textContent = state.installError;
  else if (installing) note.textContent = KEEP_OPEN;
  else
    note.textContent = folder
      ? `Downloads ${update.version}, checks its signature, installs it into your WhatsApp Web Enhanced folder and reloads.`
      : 'The first time, you show WhatsApp Web Enhanced which folder it runs from.';
  btn.disabled = pick.disabled = installing;

  const run = async (b: HTMLButtonElement) => {
    const label = b.textContent;
    installing = true;
    btn.disabled = pick.disabled = true;
    forget.hidden = true;
    note.hidden = false;
    note.classList.remove('is-error');
    note.textContent = KEEP_OPEN;
    try {
      await selfUpdate(update, (s) => (b.textContent = STEP_LABEL[s]));
    } catch (e) {
      installing = false;
      b.textContent = label;
      // Rendered here too: storage doesn't fire a change when the same error repeats.
      renderUpdates(await patchUpdateState({ installError: e instanceof UpdateError ? e.message : `The update failed (${(e as Error).message}). Your current version was kept.` }));
    }
  };
  btn.onclick = async () => {
    if (folder) return run(btn);
    folderAsked = true;
    await renderOneClick(update, state);
    pick.focus();
  };
  pick.onclick = () => run(pick);
  $('update-where').onclick = () => showInstallFolder();
  forget.onclick = async () => {
    await forgetFolder().catch(() => {});
    folderAsked = true;
    renderUpdates(await patchUpdateState({ installError: undefined }));
  };
}

async function checkNow() {
  const btn = $<HTMLButtonElement>('update-check');
  checking = true;
  btn.disabled = true;
  renderUpdates(await loadUpdateState());
  try {
    await chrome.runtime.sendMessage({ type: 'checkUpdates' });
  } finally {
    checking = false;
    btn.disabled = false;
    renderUpdates(await loadUpdateState());
  }
}

$('update-check').addEventListener('click', checkNow);
$('update-reload').addEventListener('click', () => chrome.runtime.reload());
$('update-show').addEventListener('click', () => downloadId !== undefined && chrome.downloads.show(downloadId));
$('whats-new-close').addEventListener('click', () => patchUpdateState({ updatedFrom: undefined }));
chrome.downloads?.onChanged.addListener((d) => {
  if (d.id !== downloadId || !d.state) return;
  const dl = $<HTMLButtonElement>('update-download');
  const done = d.state.current === 'complete';
  dl.textContent = done ? 'Downloaded' : d.state.current === 'interrupted' ? 'Download ZIP' : dl.textContent;
  dl.disabled = d.state.current !== 'interrupted';
  $('update-show').hidden = !done;
});
onUpdateStateChanged((s) => !checking && renderUpdates(s));

// ---------------- your settings ----------------
$('export').addEventListener('click', () => {
  download(new Blob([JSON.stringify({ settings, ui }, null, 2)], { type: 'application/json' }), 'whatsapp-web-enhanced-settings.json');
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
  storedKeys(),
]);
settings = mergeSettings(sync.settings);
ui = mergeUi(sync.ui);
health = (local.health as HealthReport) ?? {};
const savedCount = keys.filter((k) => k.startsWith(SAVED_PREFIX)).length;
$('saved-count').textContent = savedCount === 1 ? '1 message kept' : `${savedCount} messages kept`;
// The popup's "Find a setting" opens this page with ?q=: start with that search.
$<HTMLInputElement>('search').value = new URLSearchParams(location.search).get('q') ?? '';
render();
renderUpdates(await loadUpdateState());
if (location.hash === '#update') $('update').scrollIntoView();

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
