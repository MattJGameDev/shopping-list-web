// Uses the app like a person would, in an iPhone-sized browser. Needs Playwright with Chromium:
//   node test/app.e2e.mjs [folder for screenshots]
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { toDay } from '../site/core.js';
import * as phones from './phone.mjs';

const { devices } = createRequire(import.meta.url)('playwright');
const { finish, phone, url } = phones;
const { context, page } = await phone();
const see = (text, on = page) => phones.see(text, on);
const tap = (name, on = page) => phones.tap(name, on);
const shot = (name, on = page) => phones.shot(name, on);
const tabsAtBottom = (on = page) => phones.tabsAtBottom(on);
const add = text => phones.add(text, page);
const shots = process.argv[2];

await page.goto(url);
await see('Your list is empty');
await shot('1-empty');
await tap('Close this tip');

// The list
for (const text of ['chicken', 'ham', '500g beef mince', '2 milk', 'bread', 'onions', 'twiglets']) await add(text);
await see('Meat & Poultry'); await see('500g'); await see('Snacks & Sweets');
await shot('2-list');
await tap('Remove Ham'); await tap('Undo'); await see('Ham');
// Undo waits until the screen is tapped somewhere else, and the tap still does what it was for
const undo = page.getByRole('button', { name: 'Undo' });
await add('jam'); await add('bananas');
await tap('Remove Jam'); await page.waitForTimeout(5600); assert.ok(await undo.isVisible(), 'undo waits'); await shot('2b-undo');
await tap('Undo'); await see('Jam'); assert.equal(await undo.count(), 0);
await tap('Remove Jam'); await see('Jam removed'); await tap('Remove Bananas'); await see('Bananas removed');
await page.getByText('Shopping list', { exact: true }).click(); await undo.waitFor({ state: 'detached' });
await page.getByRole('button', { name: 'Ham', exact: true }).click();
await page.getByLabel('Section').selectOption('CHILLED');
await page.getByLabel('Amount (optional)').fill('2 packs');
await shot('3-edit');
await tap('Save'); await see('Chilled'); await see('2 packs');
await tap('Start shop');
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
await tap('Start shop');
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

// Changing it later: one line each until they're tapped
await tap('Recipes'); await tap('Edit recipe'); await see('Tap one to change it');
assert.equal(await page.getByLabel('Ingredient').count(), 0);
await page.getByRole('button', { name: /^Butter/ }).first().click();
assert.equal(await page.getByLabel('Ingredient').inputValue(), 'Butter');
await tap('Close without saving');

// A recipe from a photo
const drawn = async (lines, on) => Buffer.from((await on.evaluate(rows => {
  const canvas = Object.assign(document.createElement('canvas'), { width: 1200, height: 1600 });
  const context = canvas.getContext('2d');
  const light = context.createLinearGradient(0, 0, 1200, 1600); // unevenly lit, as they are
  light.addColorStop(0, '#f4efe6'); light.addColorStop(1, '#8d877d');
  context.fillStyle = light; context.fillRect(0, 0, 1200, 1600);
  context.fillStyle = '#2b2825'; context.font = '38px sans-serif';
  rows.forEach(([text, x, y]) => context.fillText(text, x, y));
  return canvas.toDataURL('image/jpeg', 0.9);
}, lines)).split(',')[1], 'base64');
const LIST = ['For the stew', '500g beef mince', '2 tbsp runny honey', '1 onion, finely chopped', '1 x 400g tin of tomatoes', '250ml beef stock'];
const METHOD = ['1. Fry the onion in the oil.', '2. Add the mince and cook', 'for 10 minutes.', '3. Add everything else and simmer.'];
const buffer = await drawn([...LIST.map((text, i) => [text, 120, 200 + i * 62]), ...METHOD.map((text, i) => [text, 120, 900 + i * 62])], page);
const box = async (from, to) => {
  const { x, y, width, height } = await page.locator('.picture').boundingBox();
  await page.mouse.move(x + from[0] * width, y + from[1] * height); await page.mouse.down();
  await page.mouse.move(x + to[0] * width, y + to[1] * height, { steps: 4 }); await page.mouse.up();
};
if (await page.getByRole('button', { name: 'Back', exact: true }).count()) await tap('Back');
await tap('New recipe'); await page.getByLabel('Recipe name').fill('Quick stew');
await tap('Scan ingredients'); await see('Paste or type it instead'); await shot('5b-scan');
await page.getByLabel('Photo of the recipe').setInputFiles({ name: 'page.jpg', mimeType: 'image/jpeg', buffer });
await page.locator('.box').waitFor();
for (let i = 0; i < 4; i++) await tap('Turn the photo');
await box([0.95, 0.95], [0.95, 0.5]); await shot('5c-mark');
await tap('Read the ingredients');
const text = page.getByLabel('The ingredients, as text'); await text.waitFor({ timeout: 30000 });
assert.equal(await text.inputValue(), LIST.slice(1).join('\n'));
await text.fill((await text.inputValue()).replace('250ml beef stock', '300ml beef stock'));
await shot('5d-check');
await tap('Back to the photo'); await tap('Keep editing');
// The app is closed part-way through checking
await page.reload(); assert.match(await text.inputValue(), /300ml/);
await tap('Done'); await see('Tomatoes'); await see('1 x 400g tin'); await see('300ml');
await see('Prepare the ingredients: onion, finely chopped.');
await page.getByLabel('Runny honey is a cupboard staple').check(); await shot('5e-lines');
await tap('Scan steps');
await page.getByLabel('Photo of the recipe').setInputFiles({ name: 'page.jpg', mimeType: 'image/jpeg', buffer });
await page.locator('.box').waitFor(); await box([0.05, 0.05], [0.05, 0.52]);
await tap('Read the steps');
const method = page.getByLabel('The steps, as text'); await method.waitFor({ timeout: 30000 });
assert.equal(await method.inputValue(), 'Fry the onion in the oil.\n\nAdd the mince and cook for 10 minutes.\n\nAdd everything else and simmer.');
await tap('Done'); await see('Add the mince and cook for 10 minutes.');
await tap('Scan steps'); await tap('Use the same photo'); await tap('Close without scanning');
// Pasted in instead
await tap('Scan ingredients'); await tap('Paste or type it instead');
await page.evaluate(() => navigator.clipboard.writeText('To serve\nIx 200g pack of rice\n1 lemon, cut into\nwedges'));
await text.focus(); await page.keyboard.press('Control+V');
assert.equal(await text.inputValue(), '1x 200g pack of rice\n1 lemon, cut into wedges'); await shot('5f-paste');
await tap('Done'); await see('Rice'); await tap('Save'); await see('Cupboard staples'); await see('1 x 200g pack');
await tap('Delete recipe'); await tap('Delete'); await page.getByRole('button', { name: /^Beans on toast/ }).click();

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
await tap('List'); await tap('Start shop'); await page.getByLabel('Baked beans').check();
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
// and it still reads recipes, having fetched that part earlier
await tap('Recipes');
if (await page.getByRole('button', { name: 'Back', exact: true }).count()) await tap('Back');
await tap('New recipe'); await tap('Scan ingredients');
await page.getByLabel('Photo of the recipe').setInputFiles({ name: 'page.jpg', mimeType: 'image/jpeg', buffer });
await page.locator('.box').waitFor(); await box([0.95, 0.95], [0.95, 0.5]); await tap('Read the ingredients');
await text.waitFor({ timeout: 30000 }); assert.match(await text.inputValue(), /500g beef mince/);
await context.setOffline(false);

// Every way of ending a shop, and closing a shared recipe, puts the tabs back at the bottom
const ending = await phone();
await ending.page.goto(url); await tap('Close this tip', ending.page);
for (const [ticked, button] of [[true, 'Finish shop'], [false, 'Clear everything'], [false, 'Keep 1 item']]) {
  await ending.page.getByLabel('Add an item').fill('milk'); await ending.page.keyboard.press('Enter');
  await tap('Start shop', ending.page);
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

await finish();
