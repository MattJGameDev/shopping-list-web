// An iPhone-sized browser with the app in it, and a pretend camera pointed at a barcode.
import assert from 'node:assert/strict';
import { createReadStream, existsSync, mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeBarcodeVideo } from './barcode-video.mjs';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const site = fileURLToPath(new URL('../site/', import.meta.url));
const temp = mkdtempSync(path.join(tmpdir(), 'shopping-'));
const shots = process.argv[2];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json' };

// Served from a folder, as it is on GitHub Pages.
const server = createServer((request, response) => {
  const name = new URL(request.url, 'http://x').pathname.replace(/^\/app\//, '') || 'index.html';
  const file = path.join(site, name);
  if (!request.url.startsWith('/app/') || !existsSync(file)) return response.writeHead(404).end();
  response.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'text/plain' });
  if (name === 'config.js') return response.end(`export const SERVICE = '${sharing.service}';`);
  createReadStream(file).pipe(response);
}).listen(0);
/** Set this before opening the app to turn sharing on. */
export const sharing = { service: '' };
export const url = `http://localhost:${server.address().port}/app/`;

const video = path.join(temp, 'barcode.y4m');
writeBarcodeVideo(video, '5000157024671');
export const browser = await chromium.launch({
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${video}`],
});
export const errors = [];
export async function phone(options = {}) {
  const context = await browser.newContext({ ...devices['iPhone 14'], permissions: ['clipboard-read', 'clipboard-write', 'camera'], ...options });
  await context.route('https://world.openfoodfacts.org/**', route => route.fulfill({
    json: route.request().url().includes('/product/')
      ? { product: { product_name: 'Beanz', generic_name_en: 'Baked beans in tomato sauce' } }
      : { products: [{ categories_tags: ['en:snacks'] }] },
  }));
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', error => errors.push(String(error)));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  return { context, page };
}

export const see = (text, on) => on.getByText(text, { exact: true }).first().waitFor();
export const tap = (name, on) => on.getByRole('button', { name, exact: true }).click();
export const shot = async (name, on) => { if (shots) { await on.waitForTimeout(150); await on.screenshot({ path: path.join(shots, `${name}.png`) }); } };
export const tabsAtBottom = async on => {
  const { y, height } = await on.locator('.tabs').boundingBox();
  assert.equal(Math.round(y + height), await on.evaluate(() => innerHeight), 'tabs are at the bottom');
};
export const add = async (text, on) => { await on.getByLabel('Add an item').fill(text); await on.keyboard.press('Enter'); };

/** Fails if anything went wrong in the background, then closes everything. */
export async function finish() {
  assert.deepEqual(errors.filter(e => !/ERR_INTERNET_DISCONNECTED|Failed to load resource|Estimating resolution/.test(e)), []);
  await browser.close();
  server.close();
  console.log('All good');
}
