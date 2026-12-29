// Uses the app like a person would, in an iPhone-sized browser. Needs Playwright with Chromium:
//   node test/app.e2e.mjs [folder for screenshots]
import assert from 'node:assert/strict';
import { createReadStream, existsSync, mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { toDay } from '../site/core.js';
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
  createReadStream(file).pipe(response);
}).listen(0);
const url = `http://localhost:${server.address().port}/app/`;

const video = path.join(temp, 'barcode.y4m');
writeBarcodeVideo(video, '5000157024671');
const browser = await chromium.launch({
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${video}`],
});
const errors = [];
async function phone(options = {}) {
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

const { context, page } = await phone();
const see = (text, on = page) => on.getByText(text, { exact: true }).first().waitFor();
const tap = (name, on = page) => on.getByRole('button', { name, exact: true }).click();
const shot = async (name, on = page) => { if (shots) { await on.waitForTimeout(150); await on.screenshot({ path: path.join(shots, `${name}.png`) }); } };
const tabsAtBottom = async (on = page) => {
  const { y, height } = await on.locator('.tabs').boundingBox();
  assert.equal(Math.round(y + height), await on.evaluate(() => innerHeight), 'tabs are at the bottom');
};
const add = async text => { await page.getByLabel('Add an item').fill(text); await page.keyboard.press('Enter'); };

await page.goto(url);
await see('Your list is empty');
await shot('1-empty');
await tap('Close this tip');

// The list
for (const text of ['chicken', 'ham', '500g beef mince', '2 milk', 'bread', 'onions', 'twiglets']) await add(text);
await see('Meat & Poultry'); await see('500g'); await see('Snacks & Sweets');
await shot('2-list');
await tap('Remove Ham'); await tap('Undo'); await see('Ham');
await page.getByRole('button', { name: 'Ham', exact: true }).click();
await page.getByLabel('Section').selectOption('CHILLED');
await page.getByLabel('Amount (optional)').fill('2 packs');
await shot('3-edit');
await tap('Save'); await see('Chilled'); await see('2 packs');
await tap('Save list and start shopping');
assert.equal(await page.locator('.scroll').evaluate(list => list.scrollTop), 0, 'a shop starts at the top');
await page.getByLabel('Chicken').check(); await page.getByLabel('Bread').check();
await see('2 of 7');
// Nothing but the list and one slim bar
for (const hidden of ['Recipes', 'Expiry']) assert.equal(await page.getByRole('button', { name: hidden, exact: true }).count(), 0);
assert.equal(await page.getByLabel('Add an item').count(), 0);
await shot('4-shopping');
await tap('Sort by order added');
assert.equal(await page.getByText('Bakery', { exact: true }).count(), 0);
assert.deepEqual(await page.locator('.item .grow > span:first-child').allInnerTexts(), ['Chicken', 'Ham', 'Beef mince', 'Milk', 'Bread', 'Onions', 'Twiglets']);
await tap('Add something');
assert.ok(await page.getByLabel('Add an item').evaluate(box => box === document.activeElement), 'ready to type');
await add('100g beef mince'); await see('600g'); await page.getByText('1x500g 1x100g').waitFor();
await shot('4b-adding');
await tap('Close the add box');
await tap('Back to editing the list'); await see('Order added'); await tabsAtBottom(); await shot('4c-order-added');
await tap('By department'); await see('Bakery');
await tap('Save list and start shopping');
await tap('Finish'); await tap('Keep 5 items'); await see('5 items'); await tabsAtBottom();

// A recipe, half-written when the iPhone closes the app
await tap('Recipes'); await tap('New recipe');
await page.getByLabel('Recipe name').fill('beans on toast');
const ingredient = async (i, name, amount) => {
  await page.getByLabel('Ingredient').nth(i).fill(name); await page.getByLabel('Amount').nth(i).fill(amount);
};
await ingredient(0, 'baked beans', '1 tin');
await tap('Add ingredient'); await ingredient(1, 'butter', ''); await page.getByLabel('Cupboard staple').nth(1).check();
await tap('Add step'); await page.keyboard.type('Warm the beans.');
await tap('Add step'); await page.keyboard.type('Butter the toast.');
await tap('Move step 2 up');
await shot('5-editor');
await page.reload();
assert.equal(await page.getByLabel('Recipe name').inputValue(), 'beans on toast', 'draft comes back');
await tap('Save');
await see('Butter the toast.');
assert.equal(await page.locator('.steps li').first().innerText(), '1.\nButter the toast.');
await shot('6-recipe');
await tap('Add to shopping list'); await see('Need any of these?'); await shot('7-staples'); await tap('Add 1 item');
await see('1 ingredient for Beans on toast added to your list');

// Sharing: opened by someone else in Safari, copied into their Home Screen app
await page.evaluate(() => { navigator.share = undefined; });
await tap('Share recipe'); await see('Recipe link copied, ready to paste into a message');
const link = await page.evaluate(() => navigator.clipboard.readText());
const friend = await phone();
await friend.page.goto(link);
await see('Beans on toast', friend.page); await see('Copy recipe', friend.page);
await shot('8-shared', friend.page);
assert.equal(new URL(friend.page.url()).hash, '');
await tap('Close', friend.page);
await tap('Recipes', friend.page); await tap('Add shared', friend.page);
await friend.page.getByLabel('Recipe link').fill(`Try this: ${link}`);
await shot('9-paste', friend.page);
await tap('Add recipe', friend.page); await see('Butter the toast.', friend.page);
// A nasty one is shown as plain words, not run.
const nasty = Buffer.from(JSON.stringify({ v: 1, n: '<img src=x onerror=alert(1)>', i: [['x', '', 0]], s: [] })).toString('base64url');
await friend.page.goto(`${url}#recipe=${nasty}`); await see('<img src=x onerror=alert(1)>', friend.page);
assert.equal(await friend.page.locator('img').count(), 0);
await friend.context.close();

// Buy the beans, then scan them with the camera
await tap('List'); await tap('Save list and start shopping'); await page.getByLabel('Baked beans').check();
await tap('Back to editing the list'); await tap('Expiry'); await see('Nothing here yet');
await tap('Scan item');
if (shots) { await page.locator('.scanner video').waitFor(); await shot('10-scanner'); }
await see('Scanned: Baked beans in tomato sauce');
assert.equal(await page.getByLabel('What is it?').inputValue(), 'Baked beans');
assert.equal(await page.getByRole('button', { name: 'Beans on toast' }).getAttribute('aria-pressed'), 'true');
assert.ok(await page.getByRole('button', { name: 'Save', exact: true }).isDisabled(), 'needs a date first');
const inDays = days => { const date = new Date(); date.setDate(date.getDate() + days); return toDay(date); };
await page.getByLabel('Expiration date').fill(inDays(2));
await shot('11-date');
await tap('Save');
await see('For Beans on toast');
for (const [name, days] of [['Eggs', 12], ['Milk', 0], ['Yoghurt', 4], ['Ham', -2]]) {
  await tap('Add by hand'); await page.getByLabel('What is it?').fill(name);
  await page.getByLabel('Expiration date').fill(inDays(days)); await tap('Save');
}
const names = async () => (await page.locator('.pantry .grow').allInnerTexts()).map(text => text.split('\n')[0]);
assert.deepEqual(await names(), ['Ham', 'Milk', 'Baked beans', 'Yoghurt', 'Eggs']);
assert.deepEqual(await page.locator('.badge').evaluateAll(all => all.map(b => b.className.split(' ')[1])), ['red', 'red', 'red', 'orange', 'green']);
await shot('12-dates');
await tap('By recipe'); await see('Cook this first'); await see('Not for a recipe'); await shot('13-by-recipe');
await tap('Used up Ham'); await see('Ham used up');
await tap('View recipe'); await see('Butter the toast.');

// No signal: it still opens, with everything in it
await page.evaluate(async () => { await navigator.serviceWorker.ready; });
await page.evaluate(async () => { await (await caches.open('norwich-2')).put('x', new Response('theirs')); localStorage.setItem('norwich', '{}'); });
await context.setOffline(true);
await page.reload();
await see('Shopping list'); await tap('Expiry'); await page.getByRole('button', { name: 'Used up Eggs' }).waitFor();
await tap('Scan item'); await see('Scanned: Baked beans in tomato sauce'); // remembered, camera reader and all
assert.ok(await page.evaluate(() => caches.has('norwich-2')), "leaves the Norwich app's files alone");
await context.setOffline(false);

// Every way of ending a shop, and closing a shared recipe, puts the tabs back at the bottom
const ending = await phone();
await ending.page.goto(url); await tap('Close this tip', ending.page);
for (const [ticked, button] of [[true, 'Finish shop'], [false, 'Clear everything'], [false, 'Keep 1 item']]) {
  await ending.page.getByLabel('Add an item').fill('milk'); await ending.page.keyboard.press('Enter');
  await tap('Save list and start shopping', ending.page);
  if (ticked) await ending.page.getByLabel('Milk').check();
  await tap('Finish', ending.page); await tap(button, ending.page);
  await see('Shopping list', ending.page); await tabsAtBottom(ending.page);
}
await ending.page.goto(link); await tap('Close', ending.page); await tabsAtBottom(ending.page);
await ending.page.goto(link); await tap('Add it here in Safari instead', ending.page);
await see('Butter the toast.', ending.page); await tabsAtBottom(ending.page);
await ending.context.close();

// Camera refused; dark mode
const refused = await phone({ permissions: [], colorScheme: 'dark' });
await refused.page.addInitScript(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('no', 'NotAllowedError'); }; });
await refused.page.goto(url); await tap('Expiry', refused.page); await tap('Scan item', refused.page);
await refused.page.getByText('needs to use the camera').waitFor(); await tap('Close', refused.page);
await tap('List', refused.page); await shot('14-dark', refused.page);

// Nothing sticks out sideways on the smallest iPhone
const small = await phone({ ...devices['iPhone SE'] });
await small.page.goto(url);
for (const tab of ['List', 'Recipes', 'Expiry']) {
  await tap(tab, small.page);
  assert.ok(await small.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${tab} fits`);
}

assert.deepEqual(errors.filter(e => !/ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(e)), []);
console.log('All good');
await browser.close();
server.close();
