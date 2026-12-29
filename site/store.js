// The saved data and every change that can be made to it. Kept on this phone, unless it's shared.
import {
  bestMatch, classify, combine, generalName, nameFromProduct, nameKey, parseQuantity, sectionFromSearch,
  showQuantity, tidyName,
} from './core.js';

// Other apps of ours share this web address, so the name has to be this app's own.
const KEY = 'shopping-list';

const FORMAT = 2;
const EMPTY = {
  version: FORMAT,
  // parts: the separate amounts added together, oldest first. Missing when there's just one.
  items: [],      // { id, name, key, quantity, section, ticked, recipeIds, parts? }
  recipes: [],    // { id, name, ingredients: [{ name, quantity, staple }], steps: [text] }
  bought: [],     // { name, key, recipeIds }: ticked off on the last finished shop, for matching scans
  pantry: [],     // { id, name, product, expires, recipeIds }
  learned: {},    // name key -> { section, byUser }
  barcodes: {},   // barcode -> { name, product }
};
/** These belong to one phone, even when everything else is shared. */
const OWN = {
  shopping: false,
  byAdded: false, // sorted by the order things were added, rather than by department
  // { code, device, seq, version, pending: [{ n, op, args }] } while sharing: see sync.js.
  sync: null,
};

/** Ids are made from the time, so two phones don't pick the same one, and they sort by order added. */
let lastId = 0;
const newId = () => (lastId = Math.max(lastId + 1, Date.now() * 4096 + Math.floor(Math.random() * 4096)));

// Looked up by key, so names like "constructor" have to be kept away from built-in properties.
const own = (object, key) => (Object.hasOwn(object, key) ? object[key] : undefined);

function sectionFor(s, name) {
  const learned = own(s.learned, nameKey(name));
  if (learned?.byUser) return learned.section;
  return classify(name) ?? learned?.section ?? 'OTHER';
}

const remove = (list, id) => {
  const index = list.findIndex(entry => entry.id === id);
  if (index >= 0) list.splice(index, 1);
};
const put = (list, entry) => {
  const index = list.findIndex(other => other.id === entry.id);
  if (index < 0) list.push(entry); else list[index] = entry;
};

/**
 * Every change that can be made to shared data. While sharing, each is remembered until it's been sent,
 * and made again on top of whatever others have changed since. So they have to say exactly what's meant
 * ("tick this", not "flip this"), and cope with things having been removed.
 */
const OPS = {
  /** Tops up a matching line if it's still to buy. Returns the line's id. */
  add(s, { id, name, quantity, recipeIds = [] }) {
    const key = nameKey(name);
    for (const item of s.items) {
      const total = !item.ticked && item.key === key && combine(item.quantity, quantity);
      if (!total) continue;
      // Free text like "a pinch" doesn't add up, so there's nothing to break down.
      if (total.amount != null) item.parts = [...(item.parts ?? [item.quantity]), quantity];
      item.quantity = total;
      item.recipeIds = [...new Set([...item.recipeIds, ...recipeIds])];
      return item.id;
    }
    s.items.push({ id, name: tidyName(name), key, quantity, section: sectionFor(s, name), ticked: false, recipeIds });
    return id;
  },

  /** Only what was changed is given, so it doesn't undo someone else's change to the rest. */
  edit(s, { id, name, quantity, section }) {
    const item = s.items.find(entry => entry.id === id);
    if (!item) return;
    if (name != null) {
      const key = nameKey(name);
      const moved = key !== item.key;
      Object.assign(item, { name: tidyName(name), key });
      if (moved) item.section = sectionFor(s, name);
    }
    if (section != null) {
      s.learned[item.key] = { section, byUser: true };
      s.items.filter(other => other.key === item.key).forEach(other => { other.section = section; });
    }
    if (quantity != null) {
      // The separate amounts only make sense for as long as the total is left alone.
      item.quantity = quantity;
      delete item.parts;
    }
  },

  tick(s, { id, ticked }) {
    const item = s.items.find(entry => entry.id === id);
    if (item) item.ticked = ticked;
  },
  deleteItem: (s, { id }) => remove(s.items, id),
  restoreItem: (s, { item }) => put(s.items, item),

  /** Says which lines were there, so anything someone else has just added stays for the next list. */
  finish(s, { bought, cleared }) {
    const done = s.items.filter(item => bought.includes(item.id));
    if (done.length) s.bought = done.map(({ name, key, recipeIds }) => ({ name, key, recipeIds }));
    s.items = s.items.filter(item => !bought.includes(item.id) && !cleared.includes(item.id));
  },

  saveRecipe: (s, { recipe }) => put(s.recipes, recipe),
  deleteRecipe: (s, { id }) => remove(s.recipes, id),

  savePantry(s, { item, barcode }) {
    put(s.pantry, item);
    if (barcode) s.barcodes[barcode] = { name: item.name, product: item.product };
  },
  deletePantry: (s, { id }) => remove(s.pantry, id),

  /** What a lookup said, or what someone joining already knew. Never replaces what's known. */
  learn(s, { key, section, byUser = false }) {
    if (own(s.learned, key)) return;
    s.learned[key] = { section: section ?? 'OTHER', byUser };
    if (section) s.items.filter(item => item.key === key).forEach(item => { item.section = section; });
  },
  remember(s, { bought, barcodes }) {
    s.bought.push(...bought.filter(item => !s.bought.some(other => other.key === item.key)));
    s.barcodes = { ...barcodes, ...s.barcodes };
  },
};

export function createStore(storage) {
  const read = () => {
    const text = storage.getItem(KEY);
    const { nextId, ...saved } = text ? JSON.parse(text) : {}; // the first version numbered things from 1
    return { ...structuredClone(EMPTY), ...OWN, ...saved, version: FORMAT };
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

  // Lines this phone added that turned out to belong with one someone else added: its id -> theirs.
  const moved = new Map();
  const current = id => (moved.has(id) ? current(moved.get(id)) : id);

  function record(s, op, args) {
    const result = OPS[op](s, args);
    if (s.sync) s.sync.pending.push({ n: ++s.sync.seq, op, args, ...(op === 'add' && { got: result }) });
    return result;
  }
  const run = (op, args) => change(s => record(s, op, args));

  /** Makes this phone's unsent changes again, on top of the latest shared copy. */
  function replay(s, pending) {
    const now = new Map();
    const latest = id => now.get(id) ?? id;
    for (const { op, args, got } of pending) {
      const adjusted = { ...args };
      if (['edit', 'tick', 'deleteItem'].includes(op)) adjusted.id = latest(args.id);
      if (op === 'finish') {
        adjusted.bought = args.bought.map(latest);
        adjusted.cleared = args.cleared.map(latest);
      }
      const result = OPS[op](s, adjusted);
      if (op === 'add' && got !== result) now.set(got, result);
    }
    for (const [from, to] of now) if (current(to) !== from) moved.set(from, to);
  }

  const recent = s => {
    const all = [...s.items.filter(item => item.ticked), ...s.bought];
    return all.filter((item, i) => all.findIndex(other => other.key === item.key) === i);
  };
  const find = id => state.items.find(entry => entry.id === id);

  return {
    get state() { return state; },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    /** Picks up changes made by the app open in another tab. */
    reload() { state = read(); announce(); },

    /** Adds something, topping up a matching line if it's still to buy. Returns the line's id. */
    add: (name, quantity) => run('add', { id: newId(), name, quantity }),

    addIngredients: (recipeId, ingredients) => change(s => ingredients.forEach(({ name, quantity }) =>
      record(s, 'add', { id: newId(), name, quantity, recipeIds: [recipeId] }))),

    /** Compares with how it was when they started editing, so newer changes by others aren't undone. */
    edit(id, { name, quantity, section }, was) {
      const item = find(current(id));
      if (!item) return;
      const before = was ?? item;
      const changes = { id: item.id };
      if (tidyName(name) !== before.name) changes.name = name;
      if (section !== before.section) changes.section = section;
      if (showQuantity(quantity) !== showQuantity(before.quantity)) changes.quantity = quantity;
      run('edit', changes);
    },

    toggle(id) {
      const item = find(current(id));
      if (item) run('tick', { id: item.id, ticked: !item.ticked });
    },

    deleteItem: id => run('deleteItem', { id: current(id) }),
    restoreItem: item => run('restoreItem', { item }),
    setShopping: shopping => change(s => { s.shopping = shopping; }),
    setByAdded: byAdded => change(s => { s.byAdded = byAdded; }),

    /** Ends the shop and starts the next list, with the unticked items on it if they're wanted. */
    finishShop: keepUnticked => change(s => {
      const ids = ticked => s.items.filter(item => item.ticked === ticked).map(item => item.id);
      record(s, 'finish', { bought: ids(true), cleared: keepUnticked ? [] : ids(false) });
      s.shopping = false;
    }),

    /** Ingredients come with their amounts as typed. Returns the recipe's id. */
    saveRecipe({ id = newId(), name, ingredients, steps }) {
      run('saveRecipe', { recipe: {
        id,
        name: tidyName(name),
        ingredients: ingredients.filter(i => i.name.trim()).map(i => ({
          name: tidyName(i.name), quantity: parseQuantity(i.quantity), staple: i.staple,
        })),
        steps: steps.map(step => step.trim()).filter(Boolean),
      } });
      return id;
    },
    deleteRecipe: id => run('deleteRecipe', { id }),

    /** Things probably being unpacked now: ticked off on the current list, or on the last shop. */
    recent: () => recent(state),
    recipesFor: name => recent(state).find(item => item.key === nameKey(name))?.recipeIds ?? [],

    savePantry: ({ id = newId(), name, product, expires, recipeIds }, barcode) =>
      run('savePantry', { item: { id, name: tidyName(name), product, expires, recipeIds }, barcode }),
    deletePantry: id => run('deletePantry', { id }),
    restorePantry: item => run('savePantry', { item }),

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
        // The user may have picked a section while this was in flight; theirs wins.
        if (!own(state.learned, item.key)) run('learn', { key: item.key, section });
      }
    },

    // Sharing. sync.js does the sending; this decides what the result is.

    /** The part everyone sharing sees, noting which of this phone's changes are in it. */
    sharedCopy() {
      const { shopping, byAdded, sync, ...shared } = state;
      return { ...shared, seen: { ...shared.seen, [sync.device]: sync.seq } };
    },

    startSharing: code => change(s => {
      s.sync = { code, device: crypto.randomUUID(), seq: 0, version: 0, pending: [] };
      s.seen = {};
    }),

    /** Joins a list, bringing along whatever's on this phone. */
    joinSharing: (code, shared, version) => change(s => {
      const mine = structuredClone(state);
      Object.assign(s, structuredClone(EMPTY), structuredClone(shared));
      s.sync = { code, device: crypto.randomUUID(), seq: 0, version, pending: [] };

      for (const [key, { section, byUser }] of Object.entries(mine.learned)) {
        if (byUser && !own(s.learned, key)) record(s, 'learn', { key, section, byUser });
      }
      // Someone rejoining already has copies of things that are shared, which mustn't be added twice.
      const recipeIds = new Map();
      const contents = ({ id, ...recipe }) => JSON.stringify(recipe);
      for (const recipe of mine.recipes) {
        const same = s.recipes.find(other =>
          contents(other) === contents(recipe) || (other.id === recipe.id && other.name === recipe.name));
        const id = same?.id ?? newId();
        recipeIds.set(recipe.id, id);
        if (!same) record(s, 'saveRecipe', { recipe: { ...recipe, id } });
      }
      const recipesOf = item => item.recipeIds.filter(id => recipeIds.has(id)).map(id => recipeIds.get(id));
      const already = (list, item) => list.some(other => other.id === item.id && other.name === item.name);
      const { items, pantry } = structuredClone(s);
      for (const item of mine.items.sort((a, b) => a.id - b.id)) {
        if (already(items, item)) continue;
        const about = { name: item.name, recipeIds: recipesOf(item) };
        if (item.ticked) record(s, 'restoreItem', { item: { ...item, ...about, id: newId() } });
        else for (const quantity of item.parts ?? [item.quantity]) record(s, 'add', { id: newId(), ...about, quantity });
      }
      for (const item of mine.pantry) {
        if (!already(pantry, item)) record(s, 'savePantry', { item: { ...item, id: newId(), recipeIds: recipesOf(item) } });
      }
      record(s, 'remember', {
        bought: mine.bought.map(item => ({ ...item, recipeIds: recipesOf(item) })), barcodes: mine.barcodes,
      });
    }),

    /** Takes in the latest shared copy, keeping this phone's unsent changes on top. */
    receive: (shared, version) => change(s => {
      const { sync } = s;
      const sent = shared.seen?.[sync.device] ?? 0;
      sync.pending = sync.pending.filter(({ n }) => n > sent);
      sync.version = version;
      for (const name of Object.keys(s)) if (!(name in OWN)) delete s[name];
      Object.assign(s, structuredClone(EMPTY), structuredClone(shared));
      replay(s, sync.pending);
    }),

    /** Everything up to change number n has arrived. */
    sent: (n, version) => change(s => {
      s.sync.pending = s.sync.pending.filter(change => change.n > n);
      s.sync.version = version;
    }),

    /** Goes back to being this phone's own list, keeping a copy of everything. */
    stopSharing: () => change(s => { s.sync = null; delete s.seen; }),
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
