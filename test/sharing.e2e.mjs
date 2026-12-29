// Two people sharing a list, through the real service running on this computer. Needs Playwright, and the
// shopping-list-sync repository next to this one:
//   node test/sharing.e2e.mjs [folder for screenshots]
import assert from 'node:assert/strict';
import { startService } from '../../shopping-list-sync/test/local.mjs';
import { add, finish, phone, see, sharing, shot, tabsAtBottom, tap, url } from './phone.mjs';

const service = await startService(8795, new URL(url).origin);
sharing.service = service.url;
try {
  const ann = await phone();
  const bob = await phone();
  const sent = [];
  for (const { context, page } of [ann, bob]) {
    page.on('request', r => { if (r.url().startsWith(service.url)) sent.push(r.url() + (r.postDataBuffer()?.toString('latin1') ?? '')); });
    await page.goto(url);
    await tap('Close this tip', page);
  }
  const [a, b] = [ann.page, bob.page];
  const gone = (text, on) => on.getByText(text, { exact: true }).waitFor({ state: 'detached' });

  // Ann shares, and Bob joins from the message she sends
  await add('2 milk', a); await add('ham', a); await add('eggs', b);
  assert.equal(sent.length, 0, 'nothing is sent before sharing');
  await tap('Share this list', a); await shot('s1-start', a);
  await tap('Share my list', a); await see('Everything is up to date.', a); await shot('s2-sharing', a);
  await a.evaluate(() => { navigator.share = undefined; });
  await tap('Send invite', a); await see('Invite copied, ready to paste into a message', a);
  const invite = await a.evaluate(() => navigator.clipboard.readText());
  await tap('Done', a); await see('2 items · Shared', a);
  await tap('Share this list', b); await tap('Join a list', b);
  await b.getByLabel('Invite code').fill('ABCDE-FGH1J-KMNPQ-RSTVW-XYZ00'); await tap('Join', b);
  await b.getByRole('alert').getByText("There's no shared list with that code").waitFor();
  await b.getByLabel('Invite code').fill(invite); await shot('s3-join', b); await tap('Join', b);
  await see('3 items · Shared', b); await see('Milk', b); await see('Eggs', a);

  // Changes appear by themselves, quickly
  const start = Date.now();
  await add('bread', a); await see('Bread', b);
  console.log(`A change took ${Date.now() - start}ms to appear`);
  await add('500g beef mince', b); await see('500g', a); await add('100g beef mince', a); await see('600g', b);

  // Ann shops while Bob adds something from home
  await tap('Save list and start shopping', a); await a.getByLabel('Milk').check();
  await b.locator('.ticked', { hasText: 'Milk' }).waitFor();
  await see('Shopping list', b); // his screen isn't taken over
  await add('tea', b); await see('Tea', a); await shot('s4-shopping', a); await shot('s4-home', b);

  // Both lose signal and carry on, even closing the app
  await ann.context.setOffline(true); await bob.context.setOffline(true);
  await a.getByLabel('Ham').check(); await tap('Add something', a); await add('jam', a); await tap('Close the add box', a);
  await add('jam', b); await add('rice', b);
  await b.reload(); await see('Rice', b); await b.getByText('waiting for signal').waitFor(); await shot('s5-offline', b);
  await ann.context.setOffline(false); await bob.context.setOffline(false);
  await see('Rice', a); await b.locator('.ticked', { hasText: 'Ham' }).waitFor();
  assert.equal(await a.getByText('Jam', { exact: true }).count(), 1);
  assert.equal(await b.getByText('Jam', { exact: true }).count(), 1);

  await tap('Finish', a); await a.getByText("it'll be finished on every phone").waitFor(); await shot('s6-finish', a);
  await a.getByRole('button', { name: /^Keep/ }).click(); await gone('Milk', b); await tabsAtBottom(a);

  // Recipes and expiry dates
  await tap('Recipes', a); await tap('New recipe', a);
  await a.getByLabel('Recipe name').fill('Omelette'); await a.getByLabel('Ingredient').first().fill('eggs'); await tap('Save', a);
  await tap('Recipes', b); await see('Omelette', b);
  await tap('Expiry', b); await tap('Add by hand', b); await b.getByLabel('What is it?').fill('Cream');
  await b.getByLabel('Expiration date').fill('2030-01-01'); await tap('Save', b);
  await tap('Expiry', a); await a.getByRole('button', { name: 'Used up Cream' }).waitFor();
  await tap('Used up Cream', a); await see('Nothing here yet', b);

  // Nothing readable was sent
  assert.ok(sent.length > 10);
  const code = invite.match(/(?:\w{5}-){4}\w{5}/)[0];
  for (const text of ['Milk', 'milk', 'Omelette', 'Cream', code]) assert.ok(!sent.some(r => r.includes(text)), `${text} stays private`);

  // Bob stops, then joins again: nothing is doubled
  await tap('List', a); await tap('List', b);
  const list = page => page.locator('.item').allInnerTexts();
  const before = await list(a);
  await tap('Share this list', b); await tap('Stop sharing on this phone', b); await tap('Stop sharing', b);
  await see('Sharing stopped. This phone still has everything', b); assert.deepEqual(await list(b), before);
  await add('cheese', b); await b.waitForTimeout(500); assert.deepEqual(await list(a), before);
  await tap('Share this list', b); await tap('Join a list', b); await b.getByLabel('Invite code').fill(invite); await tap('Join', b);
  await see('Cheese', a); assert.equal((await list(b)).length, before.length + 1); assert.deepEqual(await list(a), await list(b));

  // Ann ends it for everyone
  await tap('Share this list', a); await tap('End sharing for everyone', a); await shot('s7-end', a); await tap('End for everyone', a);
  await see('Sharing was ended. This phone still has everything', b);
  assert.deepEqual(await list(a), await list(b));
  await a.reload(); await see('Cheese', a);
} finally {
  service.stop();
}
await finish();
