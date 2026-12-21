import { defineConfig } from 'vitest/config';
import { crx } from '@crxjs/vite-plugin';
import manifest from './manifest.config.ts';

// `vite build --mode firefox` builds the Firefox version into dist-firefox/.
export default defineConfig(({ mode }) => ({
  plugins: [
    crx({
      manifest,
      browser: mode === 'firefox' ? 'firefox' : 'chrome',
      // Self-contained IIFEs: no loader that import()s chunks, so no web_accessible_resources the page could probe.
      contentScripts: { standaloneFiles: ['src/inject/main-world.ts', 'src/content/index.ts'] },
    }),
  ],
  build: { outDir: mode === 'firefox' ? 'dist-firefox' : 'dist', target: mode === 'firefox' ? 'firefox140' : 'chrome120', rollupOptions: { input: { saved: 'src/saved/index.html' } } },
  server: { port: 5174, strictPort: true, hmr: { port: 5174 } },
  test: { include: ['tests/**/*.test.ts'] },
}));
