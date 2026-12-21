// Renders social.html to ../docs/social-preview.png (2560×1280, GitHub's recommended social preview size).
import { chromium } from 'playwright';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const here = fileURLToPath(new URL('.', import.meta.url));
const browser = await chromium.launch({ args: ['--force-color-profile=srgb'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 640 }, deviceScaleFactor: 2, colorScheme: 'dark' });
await page.goto(pathToFileURL(resolve(here, 'social.html')).href);
await page.evaluate(() => document.fonts.ready);
const out = resolve(here, '../docs/social-preview.png');
await page.locator('#card').screenshot({ path: out });
await browser.close();
console.log(`Wrote ${out}`);
