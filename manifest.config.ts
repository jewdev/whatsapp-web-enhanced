import { defineManifest } from '@crxjs/vite-plugin';
import pkg from './package.json' with { type: 'json' };
import { REPO } from './src/shared/updates';

const WA = ['https://web.whatsapp.com/*'];

export default defineManifest(({ mode }) => ({
  manifest_version: 3,
  name: 'WhatsApp Web Enhanced',
  version: pkg.version,
  description: 'Unofficial tweaks for WhatsApp Web: keep deleted and edited messages for good, exact times, save statuses, online alerts and more. Not affiliated with WhatsApp or Meta.',
  icons: { 16: 'icons/16.png', 32: 'icons/32.png', 48: 'icons/48.png', 128: 'icons/128.png' },
  action: { default_popup: 'src/popup/index.html', default_icon: { 16: 'icons/16.png', 32: 'icons/32.png' } },
  options_ui: { page: 'src/options/index.html', open_in_tab: true },
  permissions: ['storage', 'unlimitedStorage'],
  host_permissions: WA,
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
