import { defineManifest } from '@crxjs/vite-plugin';
import pkg from './package.json' with { type: 'json' };
import { REPO } from './src/shared/updates';

const WA = ['https://web.whatsapp.com/*'];

// GitHub hosts the update check and the release files one-click updates download (Chrome only: Firefox
// updates itself, and a new host permission would hold its automatic update for the user's approval).
const GITHUB = ['https://api.github.com/*', 'https://github.com/*', 'https://release-assets.githubusercontent.com/*', 'https://objects.githubusercontent.com/*'];

export default defineManifest(({ mode }) => ({
  manifest_version: 3,
  name: 'WhatsApp Web Enhanced',
  version: pkg.version,
  description: 'Unofficial tweaks for WhatsApp Web: keep deleted and edited messages for good, exact times, save statuses, online alerts and more. Not affiliated with WhatsApp or Meta.',
  icons: { 16: 'icons/16.png', 32: 'icons/32.png', 48: 'icons/48.png', 128: 'icons/128.png' },
  action: { default_popup: 'src/popup/index.html', default_icon: { 16: 'icons/16.png', 32: 'icons/32.png' } },
  options_ui: { page: 'src/options/index.html', open_in_tab: true },
  // Firefox has no extension service workers: there the background runs as an event page.
  background: mode === 'firefox' ? { scripts: ['src/background/index.ts'], type: 'module' } : { service_worker: 'src/background/index.ts', type: 'module' },
  // `downloads` is Chrome only too: Firefox asks before adding it, which would hold its automatic update.
  permissions: ['storage', 'unlimitedStorage', 'alarms', ...(mode === 'firefox' ? [] : ['downloads'])],
  host_permissions: mode === 'firefox' ? WA : [...WA, ...GITHUB],
  content_scripts: [
    { matches: WA, js: ['src/inject/main-world.ts'], run_at: 'document_start', world: 'MAIN' },
    { matches: WA, js: ['src/content/index.ts'], run_at: 'document_start' },
  ],
  ...(mode === 'firefox'
    ? {
        // The id is permanent once on addons.mozilla.org. 140: first Firefox with the built-in data
        // consent that `data_collection_permissions` needs (and past 128, the first with MAIN world scripts).
        // Signed by Mozilla but not listed, so updates come from the latest release's updates.json.
        browser_specific_settings: {
          gecko: {
            id: 'whatsapp-web-enhanced@jewdev',
            strict_min_version: '140.0',
            update_url: `https://github.com/${REPO}/releases/latest/download/updates.json`,
            data_collection_permissions: { required: ['none'] },
          },
        },
      }
    : {
        // 111: first Chrome with `world: 'MAIN'` content scripts in the manifest.
        minimum_chrome_version: '111',
      }),
}));
