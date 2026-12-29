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
import { ENTRIES, QUANTITIES, SECTION_NAMES } from './expected.mjs';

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
  const site = new URL('../site/', import.meta.url);
  const files = readdirSync(site, { recursive: true, withFileTypes: true })
    .filter(file => file.isFile()).map(file => path.relative(fileURLToPath(site), path.join(file.parentPath, file.name)))
    .filter(file => !/^(index\.html|sw\.js)$|LICENSE$/.test(file));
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
