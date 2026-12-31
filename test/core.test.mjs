import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  breakdown, classify, combine, daysLeft, generalName, groupByRecipe, nameFromProduct, nameKey, parseEntry, parseQuantity,
  recipeFromLink, recipeToLink, sectionFromSearch, showDay, showQuantity, urgency,
} from '../site/core.js';
import { createStore } from '../site/store.js';
import {
  ingredient, ingredientsFrom, ingredientsIn, line, linesOf, preparation, stepsFrom, stepsIn,
} from '../site/reader.js';
import { findCode, keysFor, lock, newCode, unlock } from '../site/sync.js';
import { ENTRIES, QUANTITIES, SECTION_NAMES } from './expected.mjs';
import { INGREDIENTS, STEPS, TABLE, WRITTEN } from './recipes.mjs';

const site = new URL('../site/', import.meta.url);
const q = parseQuantity;
const memory = () => {
  const map = new Map();
  return { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
};

test('quantities read and print back', () => {
  for (const [typed, shown] of QUANTITIES) assert.equal(showQuantity(q(typed)), shown, typed);
});

test('matching units add up', () => {
  const sum = (a, b) => { const total = combine(q(a), q(b)); return total && showQuantity(total); };
  for (const [a, b, total] of [
    ['200g', '300g', '500g'], ['600g', '600g', '1.2kg'], ['1kg', '250g', '1.25kg'], ['2 tsp', '1 tsp', '1 tbsp'],
    ['1 tin', '2 cans', '3 tins'], ['2', '3', '5'], ['', '', ''], ['a pinch', 'A pinch', 'a pinch'],
    ['200g', '2 tins', null], ['200g', '', null], ['2', '300ml', null], ['2 x 400g tins', '2 x 400g tins', null],
  ]) assert.equal(sum(a, b), total, `${a} + ${b}`);
});

test('typed entries split into name and quantity', () => {
  for (const [typed, name, quantity] of ENTRIES) {
    const entry = parseEntry(typed);
    assert.deepEqual([entry.name, showQuantity(entry.quantity)], [name, quantity], typed);
  }
});

test('plurals are the same item', () => {
  for (const [a, b] of [['onion', 'Onions'], ['tomato', 'tomatoes'], ['berry', 'berries'], ['loaf', 'loaves'], ['Pie', 'pies']]) {
    assert.equal(nameKey(a), nameKey(b));
  }
  assert.notEqual(nameKey('red onion'), nameKey('onion'));
  assert.notEqual(nameKey('🍕'), nameKey('🍔'));
});

test('items land in the section you would find them', () => {
  for (const [section, names] of Object.entries(SECTION_NAMES)) {
    for (const name of names.split(', ')) assert.equal(classify(name), section, name);
  }
  assert.equal(classify('flibbertigibbet'), null);
});

test('products get an everyday name', () => {
  assert.equal(generalName('Heinz Baked Beans in Tomato Sauce'), 'Baked Beans');
  assert.equal(generalName('Tesco Semi Skimmed Milk 2L'), 'Semi Skimmed Milk');
  assert.equal(generalName('Zingwotsit'), null);
  assert.equal(nameFromProduct({ product: { product_name: 'Beanz', product_name_en: null, generic_name_en: 'Baked beans' } }), 'Baked beans');
  assert.equal(nameFromProduct({ status: 0 }), null);
});

test('food database replies vote for a section', () => {
  assert.equal(sectionFromSearch({ products: [
    { categories_tags: ['en:snacks', 'en:crisps'] }, { categories_tags: ['en:snacks'] }, { categories_tags: ['en:dairies'] }, {},
  ] }), 'SNACKS');
  assert.equal(sectionFromSearch({ products: [] }), null);
});

test('dates count down correctly, even over a clock change', () => {
  assert.equal(daysLeft('2027-03-29', '2027-03-27'), 2);
  assert.equal(daysLeft('2026-12-30', '2027-01-01'), -2);
  assert.deepEqual([-1, 0, 2, 3, 5, 6].map(urgency), ['red', 'red', 'red', 'orange', 'orange', 'green']);
  assert.equal(showDay('2026-12-30', '2026-12-30'), 'Wed 30 Dec');
  assert.equal(showDay('2027-01-01', '2026-12-30'), 'Fri 1 Jan 2027');
});

test('the recipe to cook first comes first', () => {
  const today = '2026-12-10';
  const recipe = (id, ...days) => days.map((d, i) => ({ id: id * 10 + i, name: `n${i}`, recipeIds: [id], expires: `2026-12-${String(10 + d).padStart(2, '0')}` }));
  const pantry = [...recipe(1, -3, -2), ...recipe(2, 9), ...recipe(3, 1), ...recipe(4, 0, 4), ...recipe(5, 1, 2, 20)];
  const recipes = [1, 2, 3, 4, 5, 6].map(id => ({ id, name: `r${id}` }));
  assert.deepEqual(groupByRecipe(pantry, recipes, today).map(g => g.recipe?.id), [5, 4, 3, 2, 1]);
  const loose = { id: 99, name: 'x', recipeIds: [77], expires: today };
  assert.equal(groupByRecipe([loose], recipes, today)[0].recipe, null);
});

test('recipes survive being shared, and bad links are refused', () => {
  const recipe = {
    name: 'Jalapeño chilli 🌶', steps: ['Brown it', 'Simmer <b>gently</b>'],
    ingredients: [{ name: 'Beef mince', quantity: q('500g'), staple: false }, { name: 'Salt', quantity: q('a pinch'), staple: true }],
  };
  const link = recipeToLink(recipe, 'https://example.com/app/');
  assert.deepEqual(recipeFromLink(`Try this! ${link} it's good`), {
    name: recipe.name, steps: recipe.steps,
    ingredients: [{ name: 'Beef mince', quantity: '500g', staple: false }, { name: 'Salt', quantity: 'a pinch', staple: true }],
  });
  const fake = data => `#recipe=${btoa(JSON.stringify(data))}`.replace(/=+$/, '');
  for (const bad of ['', 'hello', '#recipe=!!!', '#recipe=abcd', fake(null), fake({ v: 1 }), fake({ v: 1, n: 'x', i: [] }),
    fake({ v: 1, n: {}, i: [['a', 'b', 0]] }), fake({ v: 1, n: 'x', i: 'nope' })]) assert.equal(recipeFromLink(bad), null, bad);
});

test('the list: adding up, finishing, remembering sections', async () => {
  const storage = memory();
  const store = createStore(storage);
  const add = text => { const { name, quantity } = parseEntry(text); return store.add(name, quantity); };
  const lines = () => store.state.items.map(i => `${i.name} ${showQuantity(i.quantity)}`.trim());
  add('200g beef mince'); add('300g Beef Mince'); add('onion'); add('onions'); add('constructor');
  assert.deepEqual(lines(), ['Beef mince 500g', 'Onion', 'Constructor']);
  store.toggle(store.state.items[0].id);
  add('100g beef mince');
  assert.equal(lines().length, 4);
  const onion = store.state.items[1];
  store.edit(onion.id, { name: 'onion', quantity: onion.quantity, section: 'FROZEN' });
  store.finishShop(true);
  assert.deepEqual(lines(), ['Onion', 'Constructor', 'Beef mince 100g']);
  store.finishShop(false);
  add('onions');
  assert.equal(store.state.items[0].section, 'FROZEN');
  assert.deepEqual(createStore(storage).state, store.state, 'comes back after a restart');

  add('zingwotsit');
  const zing = () => store.state.items.find(i => i.name === 'Zingwotsit').section;
  await store.sortUnknown({ section: async () => { throw new Error('offline'); } });
  assert.equal(zing(), 'OTHER');
  await store.sortUnknown({ section: async () => 'SNACKS' });
  assert.equal(zing(), 'SNACKS');
});

test('scans are matched to the shop and its recipes', async () => {
  const store = createStore(memory());
  const mince = amount => [{ name: 'beef mince', quantity: amount, staple: false }];
  const chilli = store.saveRecipe({ name: 'chilli', ingredients: mince('500g'), steps: ['Cook', ' '] });
  const burgers = store.saveRecipe({ name: 'burgers', ingredients: mince('400g'), steps: [] });
  assert.deepEqual(store.state.recipes[0].steps, ['Cook']);
  for (const recipe of store.state.recipes) store.addIngredients(recipe.id, recipe.ingredients);
  store.add('chicken', q(''));
  store.state.items.forEach(item => store.toggle(item.id));
  store.finishShop(false);

  const products = { 1: 'Tesco Lean Beef Steak Mince 500g', 2: 'Cream of Chicken Soup' };
  const lookup = { product: async code => products[code] ?? null };
  assert.equal((await store.identify('1', lookup)).name, 'Beef mince');
  assert.deepEqual(store.recipesFor('Beef mince'), [chilli, burgers]);
  assert.equal((await store.identify('2', lookup)).name, 'Soup');
  assert.equal((await store.identify('3', lookup)).name, '');
  assert.equal((await store.identify('3', { product: async () => { throw new Error(); } })).offline, true);
  store.savePantry({ name: 'fancy soup', product: '', expires: '2027-01-02', recipeIds: [] }, '3');
  assert.equal((await store.identify('3', lookup)).name, 'Fancy soup');
});

test('a failed save changes nothing', () => {
  const store = createStore({ getItem: () => null, setItem: () => { throw new Error('full'); } });
  assert.throws(() => store.add('milk', q('')));
  assert.equal(store.state.items.length, 0);
});

test('every file of the app is saved for use offline', () => {
  const files = readdirSync(site, { recursive: true, withFileTypes: true })
    .filter(file => file.isFile()).map(file => path.relative(fileURLToPath(site), path.join(file.parentPath, file.name)))
    .filter(file => !/^(index\.html|sw\.js)$|LICENSE$|^vendor\/tesseract\//.test(file));
  const sw = readFileSync(new URL('sw.js', site), 'utf8');
  const saved = [...sw.match(/SHELL = \[(.*?)\]/s)[1].matchAll(/'([^']+)'/g)].map(m => m[1]).filter(file => file !== './');
  assert.deepEqual(saved.sort(), files.sort());
});

test('added-together amounts can be told apart', () => {
  const store = createStore(memory());
  const add = text => { const { name, quantity } = parseEntry(text); return store.add(name, quantity); };
  const parts = () => store.state.items.map(item => breakdown(item.parts));
  const id = add('100g beef'); assert.deepEqual(parts(), ['']);
  add('400g beef'); assert.deepEqual(parts(), ['1x100g  1x400g']);
  add('100g beef'); add('1kg beef'); assert.deepEqual(parts(), ['2x100g  1x400g  1x1kg']);
  const { section } = store.state.items[0];
  store.edit(id, { name: 'Beef joint', quantity: parseQuantity('1.6kg'), section });
  assert.deepEqual(parts(), ['2x100g  1x400g  1x1kg'], 'renaming keeps them');
  store.edit(id, { name: 'Beef', quantity: parseQuantity('2kg'), section });
  assert.deepEqual(parts(), [''], 'a new total clears them');
  store.finishShop(false);
  for (const text of ['2 eggs', '3 eggs', 'milk', 'milk']) add(text);
  assert.deepEqual(parts(), ['2 + 3', '']);
});

test('sorting is remembered, and lists saved by the first version still open', () => {
  const storage = memory();
  const milk = { id: 1, name: 'Milk', key: 'milk', quantity: { amount: 2, unit: 'pint' }, section: 'DAIRY', ticked: false, recipeIds: [] };
  storage.setItem('shopping-list', JSON.stringify({ version: 1, nextId: 2, shopping: true, items: [milk], recipes: [], bought: [], pantry: [], learned: {}, barcodes: {} }));
  const store = createStore(storage);
  assert.equal(store.state.byAdded, false);
  assert.equal(breakdown(store.state.items[0].parts), '');
  store.add('milk', parseQuantity('1 pint'));
  assert.equal(breakdown(store.state.items[0].parts), '2 pints + 1 pint');
  store.setByAdded(true); store.finishShop(true);
  assert.equal(createStore(storage).state.byAdded, true);
});

/** Phones sharing through a pretend service that keeps things in order, as the real one does. */
function sharing(names) {
  const server = { version: 0, data: null };
  const phones = Object.fromEntries(names.map((name, i) => {
    const storage = memory();
    const store = createStore(storage);
    return [name, { storage, store }];
  }));
  const [first, ...others] = Object.values(phones);
  /** loseReply: it arrives, but the phone never hears that it did. */
  const sync = ({ store }, { loseReply = false } = {}) => {
    if (server.version !== store.state.sync.version) store.receive(JSON.parse(server.data), server.version);
    const { pending, seq, version } = store.state.sync;
    if (version && !pending.length) return;
    server.data = JSON.stringify(store.sharedCopy());
    server.version++;
    if (!loseReply) store.sent(seq, server.version);
  };
  return {
    ...phones, sync,
    begin() {
      first.store.startSharing('code'); sync(first);
      for (const phone of others) { phone.store.joinSharing('code', JSON.parse(server.data), server.version); sync(phone); }
      this.settle();
    },
    settle() { for (let i = 0; i < 2; i++) Object.values(phones).forEach(phone => sync(phone)); },
  };
}
const put = (phone, text) => { const { name, quantity } = parseEntry(text); return phone.store.add(name, quantity); };
const lines = phone => phone.store.state.items.map(i => `${i.ticked ? '✓' : ''}${i.name} ${showQuantity(i.quantity)}`.trim()).sort();
const common = phone => { const { sync, shopping, byAdded, seen, ...rest } = phone.store.state; return rest; };

test('joining brings both lists together without losing anything', () => {
  const s = sharing(['ann', 'bob']);
  const chilli = { name: 'Chilli', ingredients: [{ name: 'beef', quantity: '500g', staple: false }], steps: ['Cook'] };
  put(s.ann, '2 milk'); s.ann.store.saveRecipe(chilli);
  put(s.bob, '3 milk'); put(s.bob, 'eggs'); s.bob.store.toggle(put(s.bob, 'bread'));
  s.bob.store.saveRecipe(chilli); const curry = s.bob.store.saveRecipe({ ...chilli, name: 'Curry' });
  s.bob.store.addIngredients(curry, [{ name: 'rice', quantity: q('') }]);
  s.bob.store.savePantry({ name: 'Ham', product: '', expires: '2027-01-02', recipeIds: [curry] });
  s.begin();
  assert.deepEqual(lines(s.ann), ['Eggs', 'Milk 5', 'Rice', '✓Bread']);
  assert.deepEqual(common(s.ann), common(s.bob));
  const { recipes, items, pantry } = s.ann.store.state;
  assert.deepEqual(recipes.map(r => r.name), ['Chilli', 'Curry']);
  assert.deepEqual(items.find(i => i.name === 'Rice').recipeIds, [recipes[1].id]);
  assert.deepEqual(pantry[0].recipeIds, [recipes[1].id]);
  // Stopping and joining again doesn't double things up.
  const before = lines(s.bob);
  s.bob.store.stopSharing();
  const copy = JSON.parse(JSON.stringify(common(s.ann)));
  s.bob.store.joinSharing('code', { ...copy, seen: {} }, 99);
  assert.deepEqual(lines(s.bob), before);
  assert.equal(s.bob.store.state.recipes.length, 2);
  assert.equal(s.bob.store.state.pantry.length, 1);
});

test('changes made at the same time are all kept', () => {
  const s = sharing(['ann', 'bob']);
  const ham = put(s.ann, 'ham'); const mince = put(s.ann, '100g mince');
  s.begin();
  const { ann, bob } = s;
  // Both add milk with no signal, and Bob ticks his.
  put(ann, 'milk'); const milk = put(bob, 'milk'); bob.store.toggle(milk);
  put(ann, '100g mince'); put(bob, '400g mince');
  // Ann moves the ham while Bob, already editing it, changes how much.
  const was = bob.store.state.items.find(i => i.id === ham);
  ann.store.edit(ham, { name: 'Ham', quantity: q(''), section: 'CHILLED' });
  s.sync(ann); s.sync(bob);
  bob.store.edit(ham, { name: 'Ham', quantity: q('2 packs'), section: was.section }, was);
  s.settle();
  assert.deepEqual(lines(ann), ['Ham 2 packs', 'Mince 600g', '✓Milk']);
  assert.equal(breakdown(ann.store.state.items.find(i => i.id === mince).parts), '2x100g  1x400g');
  assert.equal(ann.store.state.items.find(i => i.id === ham).section, 'CHILLED');
  // Bob's old id for the milk still works after it was joined up with Ann's.
  bob.store.toggle(milk); s.settle();
  assert.ok(lines(ann).includes('Milk'));
  assert.deepEqual(common(ann), common(bob));
});

test('finishing a shop keeps what the other person has just added', () => {
  const s = sharing(['ann', 'bob']);
  const milk = put(s.ann, 'milk'); put(s.ann, 'ham');
  s.begin();
  s.ann.store.setShopping(true); s.ann.store.toggle(milk);
  assert.equal(s.bob.store.state.shopping, false);
  put(s.bob, 'eggs'); s.sync(s.bob);
  s.ann.store.finishShop(false); s.settle();
  assert.deepEqual(lines(s.ann), ['Eggs']);
  assert.deepEqual(s.bob.store.recent().map(i => i.name), ['Milk']);
});

test('nothing is lost or doubled, whatever order things happen in', () => {
  let seed = 7;
  const random = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
  for (let round = 0; round < 60; round++) {
    const s = sharing(['ann', 'bob', 'cat']);
    s.begin();
    const phones = [s.ann, s.bob, s.cat];
    const added = {};
    for (let step = 0; step < 40; step++) {
      const phone = phones[random(3)];
      const { items } = phone.store.state;
      const item = items[random(items.length || 1)];
      const action = random(8);
      if (action < 3) {
        const [name, grams] = [['beef', 'rice', 'flour'][random(3)], 1 + random(9)];
        put(phone, `${grams}g ${name}`);
        added[name] = (added[name] ?? 0) + grams;
      } else if (action === 3 && item) phone.store.toggle(item.id);
      else if (action < 7) s.sync(phone, { loseReply: random(3) === 0 });
      else { phone.store = createStore(phone.storage); } // closed and opened again
    }
    s.settle();
    const total = {};
    for (const { name, quantity } of s.ann.store.state.items) total[name.toLowerCase()] = (total[name.toLowerCase()] ?? 0) + quantity.amount;
    assert.deepEqual(total, added, `round ${round}`);
    assert.deepEqual(common(s.ann), common(s.bob));
    assert.deepEqual(common(s.bob), common(s.cat));
    assert.ok(phones.every(phone => !phone.store.state.sync.pending.length));
  }
});

test('invites', async () => {
  const code = newCode();
  assert.match(code, /^([0-9A-Z]{5}-){4}[0-9A-Z]{5}$/);
  assert.notEqual(code, newCode());
  assert.equal(findCode(`Share my shopping list: paste this in.\n\n${code.toLowerCase()} thanks!`), code);
  assert.equal(findCode('ABCDE-FGH1J–KMNPQ-RSTVW-XYZ0O'), 'ABCDE-FGH1J-KMNPQ-RSTVW-XYZ00');
  for (const text of ['', 'hello', code.slice(0, -1)]) assert.equal(findCode(text), null, text);
  const [mine, same, other] = await Promise.all([keysFor(code), keysFor(code), keysFor(newCode())]);
  assert.equal(mine.id, same.id);
  assert.match(mine.id, /^[0-9a-f]{64}$/);
  const lump = await lock(mine.key, { secret: 'ham' });
  assert.ok(!Buffer.from(lump).includes('ham'));
  assert.deepEqual(await unlock(same.key, lump), { secret: 'ham' });
  await assert.rejects(unlock(other.key, lump));
});

/** Sets words out as they were on a page. */
const page = (size, lines) => lines.map(text => {
  const [x, y, ...words] = text.split(' ');
  let left = Number(x);
  return line(words.flatMap(word => {
    if (word.startsWith('@')) { left = Number(word.slice(1)); return []; }
    const placed = { text: word, left, top: y - size / 2, right: left + word.length * size * 0.45, bottom: Number(y) + size / 2 };
    left = placed.right + size * 0.3;
    return [placed];
  }));
});

test('ways of writing an ingredient, the same as on Android', () => {
  assert.ok(WRITTEN.length > 40);
  for (const [written, amount, name, preparation = ''] of WRITTEN) assert.deepEqual(ingredient(written), { amount, name, preparation }, written);
  // What this app's own reader makes of them.
  for (const [written, amount, name] of [
    ['¥2 red pepper', '½', 'Red pepper'], ['¥: red pepper', '½', 'Red pepper'], ['11bsp groundnut oil', '1 tbsp', 'Groundnut oil'],
    ['1Tosp rice wine vinegar', '1 tbsp', 'Rice wine vinegar'], ['3 tosp runny honey', '3 tbsp', 'Runny honey'],
    ['1% tosp light soy sauce', '1½ tbsp', 'Light soy sauce'], ['1% 200-g can pineapple chunks', '1 x 200g can', 'Pineapple chunks'],
    ['Z spring onions', '2', 'Spring onions'], ['I 50g egg noodles', '150g', 'Egg noodles'], ['1½ tbsp honey', '1½ tbsp', 'Honey'], ['10 tbsp water', '10 tbsp', 'Water'],
  ]) assert.deepEqual(ingredient(written), { amount, name, preparation: '' }, written);
});

test('ingredients and steps are found on a page', () => {
  const shown = i => [i.amount, i.name, i.preparation].filter(Boolean).join(' | ');
  for (const { size, page: lines, expected } of INGREDIENTS) {
    const { portions, lists } = ingredientsIn(page(size, lines));
    assert.deepEqual(portions, []);
    assert.deepEqual(ingredientsFrom(lists[0].join('\n')).map(shown), expected);
  }
  for (const { size, page: lines, expected } of STEPS) {
    const steps = stepsIn(page(size, lines));
    assert.deepEqual(steps, expected);
    assert.deepEqual(stepsFrom(steps.join('\n\n')), expected);
  }
  assert.deepEqual(ingredientsIn([]).lists, [[]]);
  assert.deepEqual(ingredientsIn(page(20, ['10 10 ....', '10 40 136'])).lists, [[]]);
  assert.deepEqual(stepsIn(page(20, ['10 10 —'])), []);
});

test('a table for different numbers of people', () => {
  const { portions, lists } = ingredientsIn(page(TABLE.size, TABLE.page));
  assert.deepEqual(portions, TABLE.portions);
  const read = lists.map(list => list.map(ingredient));
  for (const list of read) assert.deepEqual(list.map(i => i.name), TABLE.names);
  assert.deepEqual(read[0].map(i => i.amount), TABLE.first);
  assert.deepEqual(read[2].map(i => i.amount), TABLE.last);
});

test('pasted text is tidied the same way', () => {
  assert.deepEqual(ingredientsIn(linesOf('For the chicken\n2 chicken breasts, chopped into\nbite-sized chunks\nI onion\n\nTo serve\n200g rice')).lists[0],
    ['2 chicken breasts, chopped into bite-sized chunks', '1 onion', '200g rice']);
  assert.deepEqual(stepsIn(linesOf('1. Heat the oven\nto 190°C.\n2. Coat the chicken.')), ['Heat the oven to 190°C.', 'Coat the chicken.']);
  assert.equal(preparation([{ name: 'Onion', preparation: 'chopped' }, { name: 'Rice', preparation: '' }]), 'Prepare the ingredients: onion, chopped.');
});

test('nothing stops the app opening on older iPhones', () => {
  for (const file of readdirSync(site).filter(name => name.endsWith('.js'))) {
    assert.doesNotMatch(readFileSync(new URL(file, site), 'utf8').replace(/^\s*\/\/.*$/gm, ''), /\(\?<[=!]/, file);
  }
});
