// The saved data and every change that can be made to it. Kept on this phone only.
import {
  bestMatch, classify, combine, generalName, nameFromProduct, nameKey, parseQuantity, sectionFromSearch, showQuantity,
  tidyName,
} from './core.js';

// Other apps of ours share this web address, so the name has to be this app's own.
const KEY = 'shopping-list';

const EMPTY = {
  version: 1, nextId: 1, shopping: false,
  byAdded: false, // sorted by the order things were added, rather than by department
  // parts: the separate amounts added together, oldest first. Missing when there's just one.
  items: [],      // { id, name, key, quantity, section, ticked, recipeIds, parts? }
  recipes: [],    // { id, name, ingredients: [{ name, quantity, staple }], steps: [text] }
  bought: [],     // { name, key, recipeIds }: ticked off on the last finished shop, for matching scans
  pantry: [],     // { id, name, product, expires, recipeIds }
  learned: {},    // name key -> { section, byUser }
  barcodes: {},   // barcode -> { name, product }
};

export function createStore(storage) {
  const read = () => {
    const text = storage.getItem(KEY);
    return text ? { ...structuredClone(EMPTY), ...JSON.parse(text) } : structuredClone(EMPTY);
  };
  let state = read();
  const listeners = new Set();
  const announce = () => listeners.forEach(listener => listener());

  /** Works on a copy, so if saving fails nothing is half-changed. */
  function change(edit) {
    const next = structuredClone(state);
    const result = edit(next);
    storage.setItem(KEY, JSON.stringify(next));
    state = next;
    announce();
    return result;
  }

  // Looked up by key, so names like "constructor" have to be kept away from built-in properties.
  const own = (object, key) => (Object.hasOwn(object, key) ? object[key] : undefined);

  function sectionFor(s, name) {
    const learned = own(s.learned, nameKey(name));
    if (learned?.byUser) return learned.section;
    return classify(name) ?? learned?.section ?? 'OTHER';
  }

  function add(s, name, quantity, recipeId) {
    const key = nameKey(name);
    const recipeIds = recipeId ? [recipeId] : [];
    for (const item of s.items) {
      const total = !item.ticked && item.key === key && combine(item.quantity, quantity);
      if (!total) continue;
      // Free text like "a pinch" doesn't add up, so there's nothing to break down.
      if (total.amount != null) item.parts = [...(item.parts ?? [item.quantity]), quantity];
      item.quantity = total;
      item.recipeIds = [...new Set([...item.recipeIds, ...recipeIds])];
      return item.id;
    }
    const id = s.nextId++;
    s.items.push({ id, name: tidyName(name), key, quantity, section: sectionFor(s, name), ticked: false, recipeIds });
    return id;
  }

  const recent = s => {
    const all = [...s.items.filter(item => item.ticked), ...s.bought];
    return all.filter((item, i) => all.findIndex(other => other.key === item.key) === i);
  };

  const remove = (list, id) => {
    const index = list.findIndex(entry => entry.id === id);
    if (index >= 0) list.splice(index, 1);
  };

  return {
    get state() { return state; },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    /** Picks up changes made by the app open in another tab. */
    reload() { state = read(); announce(); },

    /** Adds something, topping up a matching line if it's still to buy. Returns the line's id. */
    add: (name, quantity) => change(s => add(s, name, quantity)),

    addIngredients: (recipeId, ingredients) =>
      change(s => ingredients.forEach(i => add(s, i.name, i.quantity, recipeId))),

    edit: (id, { name, quantity, section }) => change(s => {
      const item = s.items.find(entry => entry.id === id);
      if (!item) return;
      const key = nameKey(name);
      if (section !== item.section) {
        s.learned[key] = { section, byUser: true };
        s.items.filter(other => other.key === key).forEach(other => { other.section = section; });
        item.section = section;
      } else if (key !== item.key) {
        item.section = sectionFor(s, name);
      }
      Object.assign(item, { name: tidyName(name), key });
      // The separate amounts only make sense for as long as the total is left alone.
      if (showQuantity(quantity) !== showQuantity(item.quantity)) {
        item.quantity = quantity;
        delete item.parts;
      }
    }),

    toggle: id => change(s => {
      const item = s.items.find(entry => entry.id === id);
      if (item) item.ticked = !item.ticked;
    }),

    deleteItem: id => change(s => remove(s.items, id)),
    restoreItem: item => change(s => { s.items.push(item); }),
    setShopping: shopping => change(s => { s.shopping = shopping; }),
    setByAdded: byAdded => change(s => { s.byAdded = byAdded; }),

    /** Ends the shop and starts the next list, with the unticked items on it if they're wanted. */
    finishShop: keepUnticked => change(s => {
      const ticked = s.items.filter(item => item.ticked);
      if (ticked.length) s.bought = ticked.map(({ name, key, recipeIds }) => ({ name, key, recipeIds }));
      s.items = keepUnticked ? s.items.filter(item => !item.ticked) : [];
      s.shopping = false;
    }),

    /** Ingredients come with their amounts as typed. Returns the recipe's id. */
    saveRecipe: ({ id, name, ingredients, steps }) => change(s => {
      const recipe = {
        id: id ?? s.nextId++,
        name: tidyName(name),
        ingredients: ingredients.filter(i => i.name.trim()).map(i => ({
          name: tidyName(i.name), quantity: parseQuantity(i.quantity), staple: i.staple,
        })),
        steps: steps.map(step => step.trim()).filter(Boolean),
      };
      const index = s.recipes.findIndex(other => other.id === recipe.id);
      if (index < 0) s.recipes.push(recipe); else s.recipes[index] = recipe;
      return recipe.id;
    }),
    deleteRecipe: id => change(s => remove(s.recipes, id)),

    /** Things probably being unpacked now: ticked off on the current list, or on the last shop. */
    recent: () => recent(state),
    recipesFor: name => recent(state).find(item => item.key === nameKey(name))?.recipeIds ?? [],

    savePantry: (item, barcode) => change(s => {
      const saved = { ...item, id: item.id ?? s.nextId++, name: tidyName(item.name) };
      const index = s.pantry.findIndex(other => other.id === saved.id);
      if (index < 0) s.pantry.push(saved); else s.pantry[index] = saved;
      if (barcode) s.barcodes[barcode] = { name: saved.name, product: saved.product };
    }),
    deletePantry: id => change(s => remove(s.pantry, id)),
    restorePantry: item => change(s => { s.pantry.push(item); }),

    /** Works out what was scanned. A name confirmed before beats anything looked up. */
    async identify(barcode, lookup) {
      const known = own(state.barcodes, barcode);
      if (known) return { ...known };
      let product;
      try {
        product = await lookup.product(barcode);
      } catch {
        return { name: '', product: '', offline: true };
      }
      if (!product) return { name: '', product: '' };
      const name = bestMatch(product, recent(state))?.name ?? tidyName(generalName(product) ?? product);
      return { name, product };
    },

    /** Looks up anything the app couldn't place itself. Offline, it's simply tried again later. */
    async sortUnknown(lookup) {
      const waiting = () => state.items.find(i => i.section === 'OTHER' && !own(state.learned, i.key));
      for (let item = waiting(); item; item = waiting()) {
        let section;
        try {
          section = await lookup.section(item.name);
        } catch {
          return;
        }
        change(s => {
          // The user may have picked a section while this was in flight; theirs wins.
          if (own(s.learned, item.key)) return;
          s.learned[item.key] = { section: section ?? 'OTHER', byUser: false };
          if (section) s.items.filter(i => i.key === item.key).forEach(i => { i.section = section; });
        });
      }
    },
  };
}

/** Open Food Facts (https://world.openfoodfacts.org): free, and needs no key. Often busy, so it's tried 3 times. */
const wait = ms => new Promise(done => setTimeout(done, ms));
async function get(url) {
  for (let attempt = 1; ; attempt++) {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 15_000);
    try {
      const reply = await fetch(url, { signal: stop.signal });
      if (reply.status === 404) return null;
      if (!reply.ok) throw new Error(`HTTP ${reply.status}`);
      return await reply.json();
    } catch (error) {
      if (attempt === 3) throw error;
    } finally {
      clearTimeout(timer);
    }
    await wait(2000);
  }
}

export const openFoodFacts = {
  async product(barcode) {
    const reply = await get(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json` +
      '?fields=product_name,product_name_en,generic_name_en');
    return reply && nameFromProduct(reply);
  },
  async section(name) {
    // UK products only: worldwide, "freddo" is Italian olive oil rather than chocolate.
    const reply = await get('https://world.openfoodfacts.org/cgi/search.pl?action=process&json=1&page_size=20' +
      '&fields=categories_tags&tagtype_0=countries&tag_contains_0=contains&tag_0=united-kingdom' +
      `&search_terms=${encodeURIComponent(name)}`);
    return reply && sectionFromSearch(reply);
  },
};
