// Background, as in Glassgram's: checks GitHub Releases twice a day, puts NEW on the toolbar icon while
// an update waits, and remembers an update that just happened for the "What's new" card. Firefox runs
// it as an event page, Chrome as a service worker.

import { mergeUi } from '../shared/theme';
import { availableUpdate, compareVersions, loadUpdateState, onUpdateStateChanged, parseReleases, patchUpdateState, RELEASES_API, type UpdateState } from '../shared/updates';

const UPDATE_ALARM = 'update-check';
const CHECK_EVERY_MIN = 12 * 60;
const CURRENT_VERSION = chrome.runtime.getManifest().version;
const NAME = 'WhatsApp Web Enhanced';

async function checkForUpdates(): Promise<UpdateState> {
  try {
    const res = await fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
    if (!res.ok) {
      throw new Error(res.status === 403 || res.status === 429 ? 'GitHub is limiting update checks. Try again in an hour.' : `GitHub answered with an error (${res.status}).`);
    }
    return await patchUpdateState({ releases: parseReleases(await res.json()), checkedAt: Date.now(), error: undefined });
  } catch (e) {
    const error = e instanceof TypeError ? "Couldn't reach GitHub. Check your connection." : (e as Error).message;
    return await patchUpdateState({ checkedAt: Date.now(), error });
  }
}

function syncBadge(state: UpdateState) {
  const update = availableUpdate(state, CURRENT_VERSION);
  chrome.action.setBadgeText({ text: update ? 'NEW' : '' });
  chrome.action.setTitle({ title: update ? `${NAME}: v${update.version} is available` : NAME });
  if (update) {
    chrome.action.setBadgeBackgroundColor({ color: '#4b48e0' });
    chrome.action.setBadgeTextColor?.({ color: '#ffffff' });
  }
}

/** The alarm follows "Check for updates automatically" (ui.updates in sync storage). */
async function syncUpdateAlarm() {
  const { ui } = await chrome.storage.sync.get('ui');
  if (!mergeUi(ui).updates) {
    await chrome.alarms.clear(UPDATE_ALARM);
    return;
  }
  // A short first delay so a fresh install or re-enable checks soon, then twice a day.
  if (!(await chrome.alarms.get(UPDATE_ALARM))) chrome.alarms.create(UPDATE_ALARM, { delayInMinutes: 1, periodInMinutes: CHECK_EVERY_MIN });
}

chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === UPDATE_ALARM) checkForUpdates();
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && changes.ui) syncUpdateAlarm();
});
onUpdateStateChanged(syncBadge);
loadUpdateState().then(syncBadge);
syncUpdateAlarm().catch((e) => console.warn('[WWE] update alarm', e));

// "Check now" on the settings page.
chrome.runtime.onMessage.addListener((msg: { type?: string }, _sender, reply) => {
  if (msg?.type !== 'checkUpdates') return false;
  checkForUpdates().then(reply);
  return true;
});

chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === 'install') chrome.runtime.openOptionsPage();
  // A real version change (not a reload of the same build): remember it for the "What's new" card.
  if (details.reason === 'update' && details.previousVersion && details.previousVersion !== CURRENT_VERSION) {
    await patchUpdateState({ updatedFrom: details.previousVersion, skipped: undefined });
    checkForUpdates(); // fetch notes for the version just installed
  }
  if (details.reason === 'update') await confirmOneClickInstall();
});

/** After "Update now" reloads the extension: reopen settings on the result, or say why it didn't take. */
async function confirmOneClickInstall() {
  const { installing } = await loadUpdateState();
  if (!installing) return;
  const ok = compareVersions(CURRENT_VERSION, installing) >= 0;
  await patchUpdateState({
    installing: undefined,
    installError: ok ? undefined : `${NAME} reloaded but is still on ${CURRENT_VERSION}. The folder you picked may not be the one it's loaded from. Use another folder and try again.`,
  });
  chrome.runtime.openOptionsPage();
}
