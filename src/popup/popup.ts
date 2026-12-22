// Popup, laid out like Glassgram's: status, update banner, "Find a setting", the quick switches in two
// columns (risky ones last, full width), and a dock with Saved messages, the theme and All settings.

import { select } from '../shared/dom';
import { featureIcon } from '../shared/icons';
import { DEVICES } from '../shared/logic';
import { followGlass } from '../shared/lens';
import { SAVED_PREFIX, storedKeys } from '../shared/saved';
import { FEATURES, HEALTH_TEXT, isOn, mergeSettings, type FeatureInfo, type HealthReport, type Settings } from '../shared/settings';
import { initTheme, saveUi, THEME_LABEL, THEME_ORDER, themeIcon, type ThemeChoice } from '../shared/theme';
import { renderReleaseNotes } from '../shared/release-notes';
import { availableUpdate, loadUpdateState, newerThan, onUpdateStateChanged, patchUpdateState, type UpdateState } from '../shared/updates';

const $ = (id: string) => document.getElementById(id)!;
const VERSION = chrome.runtime.getManifest().version;
let settings: Settings;

function renderThemeButton(current: ThemeChoice) {
  const btn = $('theme') as HTMLButtonElement;
  const next = THEME_ORDER[(THEME_ORDER.indexOf(current) + 1) % THEME_ORDER.length];
  btn.innerHTML = themeIcon(current, 18);
  btn.append(Object.assign(document.createElement('span'), { textContent: THEME_LABEL[current] }));
  btn.title = `Appearance: ${THEME_LABEL[current]} (click for ${THEME_LABEL[next]})`;
  btn.setAttribute('aria-label', btn.title);
  btn.onclick = () => {
    renderThemeButton(next);
    void saveUi({ theme: next });
  };
}

/** One quick switch: icon, short name, the risk if any, and a small switch. */
function quickRow(f: FeatureInfo, health: HealthReport[keyof HealthReport]): HTMLElement {
  const row = document.createElement('div');
  const broken = health === 'missing' || health === 'error';
  row.className = `quick__row${f.risky ? ' quick__row--risk' : ''}${broken ? ' is-broken' : ''}`;
  row.title = `${f.label}: ${f.hint}${health ? `\n${HEALTH_TEXT[health]}` : ''}`;
  const ic = document.createElement('span');
  ic.className = 'quick__icon';
  ic.innerHTML = featureIcon(f.key, f.group);
  const id = `quick-${f.key}`;
  const label = Object.assign(document.createElement('label'), { className: 'quick__label', htmlFor: id });
  // Risky rows span both columns: room for the full name beside the risk.
  label.textContent = f.risky ? f.label : (f.short ?? f.label);
  row.append(ic, label);
  if (f.risky) row.append(Object.assign(document.createElement('span'), { className: 'quick__risk', textContent: 'Ban risk' }));
  if (f.key === 'spoofDevice') {
    row.append(
      select(id, f.label, DEVICES, settings.spoofDevice, (spoofDevice) => {
        settings = { ...settings, spoofDevice };
        updateCount();
        void chrome.storage.sync.set({ settings });
      }),
    );
    return row;
  }
  const sw = document.createElement('span');
  sw.className = 'switch switch--sm';
  const input = Object.assign(document.createElement('input'), { type: 'checkbox', id, checked: settings[f.key] });
  input.setAttribute('role', 'switch');
  input.setAttribute('aria-label', f.label);
  input.addEventListener('change', () => {
    settings = { ...settings, [f.key]: input.checked };
    updateCount();
    void chrome.storage.sync.set({ settings });
  });
  sw.append(input, Object.assign(document.createElement('span'), { className: 'switch__track' }));
  row.append(sw);
  return row;
}

// Everyday switches first, then the risky ones.
const ordered = [...FEATURES.filter((f) => !f.risky), ...FEATURES.filter((f) => f.risky)];
function updateCount() {
  $('count').textContent = `· ${ordered.filter((f) => isOn(settings, f.key)).length} of ${ordered.length} on`;
}
function render(health: HealthReport) {
  $('note').hidden = Object.keys(health).length > 0;
  $('tiles').replaceChildren(...ordered.map((f) => quickRow(f, health[f.key])));
  updateCount();
}

/** Shows the newest release with the notes of every version since the installed one. */
function renderUpdate(state: UpdateState) {
  const next = availableUpdate(state, VERSION);
  $('update').hidden = !next;
  if (!next) return;
  $('update-title').textContent = `Version ${next.version} is available`;
  $('update-sub').textContent = `You have ${VERSION}`;
  $('update-notes').replaceChildren(renderReleaseNotes(newerThan(state.releases, VERSION)));
  $('update-get').onclick = () => {
    void chrome.tabs.create({ url: chrome.runtime.getURL('src/options/index.html#update') });
    window.close();
  };
  $('update-skip').onclick = () => patchUpdateState({ skipped: next.version });
}

initTheme((ui) => renderThemeButton(ui.theme));
followGlass();

const [{ settings: stored }, local] = await Promise.all([chrome.storage.sync.get('settings'), chrome.storage.local.get('health')]);
settings = mergeSettings(stored);
render((local.health as HealthReport) ?? {});
renderUpdate(await loadUpdateState());
onUpdateStateChanged(renderUpdate);

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.health) render((changes.health.newValue as HealthReport) ?? {});
});

// Finding a setting opens the settings page with the search filled in.
$('find-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = ($('find') as HTMLInputElement).value.trim();
  const page = chrome.runtime.getURL('src/options/index.html');
  if (q) void chrome.tabs.create({ url: `${page}?q=${encodeURIComponent(q)}` });
  else void chrome.runtime.openOptionsPage();
  window.close();
});
$('settings').addEventListener('click', () => void chrome.runtime.openOptionsPage());
$('saved').addEventListener('click', () => void chrome.tabs.create({ url: chrome.runtime.getURL('src/saved/index.html') }));

// Header pill: is the open tab WhatsApp Web? The host permission lets the popup read that tab's URL.
const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
const onWa = !!tab?.url?.startsWith('https://web.whatsapp.com/');
$('status').classList.toggle('is-active', onWa);
$('status-text').textContent = onWa ? 'Active' : 'Not on WhatsApp Web';

const keys = await storedKeys();
$('saved-text').textContent = `Saved (${keys.filter((k) => k.startsWith(SAVED_PREFIX)).length})`;
