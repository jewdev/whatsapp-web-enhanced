import { followGlass } from '../shared/lens';
import { SAVED_PREFIX } from '../shared/logic';
import { initTheme } from '../shared/theme';
import { FEATURES, HEALTH_TEXT, mergeSettings, type FeatureInfo, type Health, type HealthReport, type Settings } from '../shared/settings';


let settings: Settings;
followGlass();
initTheme();

function row(f: FeatureInfo, health: Health | undefined): HTMLDivElement {
  const div = document.createElement('div');
  div.className = 'row';
  const id = `f-${f.key}`;
  // Same switch markup as Glassgram (shared/glass.css): hidden input over a track.
  div.innerHTML = `
    <div class="row__text">
      <label class="row__label" for="${id}"></label>
      <p class="row__desc"></p>
      <span class="row__status"><span class="dot"></span><span class="status-text"></span></span>
    </div>
    <span class="switch"><input type="checkbox" role="switch" id="${id}" /><span class="switch__track"></span></span>`;
  div.querySelector('.row__label')!.textContent = f.label;
  div.querySelector('.row__desc')!.textContent = f.hint;
  const status = div.querySelector<HTMLElement>('.row__status')!;
  status.hidden = !health;
  if (health) {
    status.dataset.health = health;
    status.querySelector('.status-text')!.textContent = HEALTH_TEXT[health];
  }
  const input = div.querySelector<HTMLInputElement>('input')!;
  input.checked = settings[f.key];
  input.addEventListener('change', () => {
    settings = { ...settings, [f.key]: input.checked };
    updateCount();
    void chrome.storage.sync.set({ settings });
  });
  return div;
}

const everyday = FEATURES.filter((f) => !f.risky);
function updateCount() {
  document.getElementById('count')!.textContent = `${everyday.filter((f) => settings[f.key]).length} of ${everyday.length} on`;
}

function render(health: HealthReport) {
  document.getElementById('note')!.hidden = Object.keys(health).length > 0;
  document.getElementById('features')!.replaceChildren(...everyday.map((f) => row(f, health[f.key])));
  document.getElementById('risky')!.replaceChildren(...FEATURES.filter((f) => f.risky).map((f) => row(f, health[f.key])));
  updateCount();
}

const [{ settings: stored }, { health }] = await Promise.all([chrome.storage.sync.get('settings'), chrome.storage.local.get('health')]);
settings = mergeSettings(stored);
render((health as HealthReport) ?? {});

// Header pill: is the open tab WhatsApp Web? The host permission lets the popup read that tab's URL.
const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
const onWa = !!tab?.url?.startsWith('https://web.whatsapp.com/');
document.getElementById('status')!.classList.toggle('is-active', onWa);
document.getElementById('status-text')!.textContent = onWa ? 'Active' : 'Not on WhatsApp Web';

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.health) render((changes.health.newValue as HealthReport) ?? {});
});

// Link to the page listing everything kept, with a count.
document.getElementById('saved')!.addEventListener('click', () => {
  void chrome.tabs.create({ url: chrome.runtime.getURL('src/saved/index.html') });
});
const keys = await (chrome.storage.local.getKeys?.() ?? chrome.storage.local.get(null).then(Object.keys));
document.getElementById('saved-text')!.textContent = `Saved messages (${keys.filter((k) => k.startsWith(SAVED_PREFIX)).length})`;

document.getElementById('settings')!.addEventListener('click', () => void chrome.runtime.openOptionsPage());
