// Everything that doesn't need a browser. Mirrors the Android app's core package.
import { FOODS, SECTIONS, TAG_RULES } from './foods.js';

// ---- Names ----

const IRREGULAR = { leaves: 'leaf', loaves: 'loaf', halves: 'half', knives: 'knife' };

/** Trims a word so singular and plural match ("berries"/"berry"). Only ever compared, never shown. */
function stem(word) {
  let w = Object.hasOwn(IRREGULAR, word) ? IRREGULAR[word] : word;
  if (w.length > 2 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
  if (w.length > 2 && w.endsWith('e')) w = w.slice(0, -1);
  if (w.length > 2 && w.endsWith('y')) w = w.slice(0, -1) + 'i';
  return w;
}

export const stems = text =>
  text.toLowerCase().replace(/['’]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(stem);

/** Two names with the same key are the same thing to buy. */
export const nameKey = name => stems(name).join(' ') || name.trim().toLowerCase();

export function tidyName(name) {
  const clean = name.trim().replace(/\s+/g, ' ');
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

// ---- Quantities: { amount: number|null, unit: string } ----
// { amount: 500, unit: 'g' } is measured, { amount: 2, unit: '' } a count, { amount: null, unit: 'a splash' } free text.

export const NO_QUANTITY = Object.freeze({ amount: null, unit: '' });

const METRIC = new Set(['g', 'kg', 'ml', 'l']);
const ABBREVIATED = new Set(['tsp', 'tbsp', 'oz', 'lb']);
const PLURALS = { loaf: 'loaves', bunch: 'bunches', box: 'boxes', pinch: 'pinches' };
const BASE = {
  g: ['g', 1], kg: ['g', 1000], ml: ['ml', 1], l: ['ml', 1000], tsp: ['tsp', 1], tbsp: ['tsp', 3],
};
const UNITS = new Map();
for (const line of `
  g gram grams | kg kgs kilo kilos kilogram kilograms | ml mls millilitre millilitres | l litre litres liter liters |
  tsp tsps teaspoon teaspoons | tbsp tbsps tablespoon tablespoons | oz ounce ounces | lb lbs pound pounds |
  tin tins can cans | pack packs packet packets | cup cups | pint pints | jar jars | bag bags | bottle bottles |
  carton cartons | tub tubs | clove cloves | slice slices | handful handfuls | stick sticks | sprig sprigs |
  head heads | piece pieces | rasher rashers | loaf loaves | bunch bunches | box boxes | pinch pinches
`.split('|')) {
  const [unit, ...others] = line.trim().split(/\s+/);
  for (const spelling of [unit, ...others]) UNITS.set(spelling, unit);
}

const VULGAR = { '¼': 0.25, '½': 0.5, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 };
const NUMBER = String.raw`(?:\d+\s+\d+/\d+|\d+/\d+|\d+[.,]\d+|\d+\s?[¼½¾⅓⅔]|\d+|[¼½¾⅓⅔])`;
const QUANTITY = new RegExp(String.raw`^[x×]?\s*(${NUMBER})\s*[x×]?\s*([a-zA-Z]*)\.?$`);
const LEADING = new RegExp(String.raw`^(${NUMBER})(\s*[x×]\s+|\s*[a-zA-Z]+\.?\s+|\s+)(.*\S)$`);
const LEADING_ONE_WORD = new RegExp(String.raw`^(${NUMBER})\s+([^\d\s]\S*)$`);
const TRAILING_COUNT = new RegExp(String.raw`^(.*\S)\s+[x×]\s?(${NUMBER})$`, 'i');
const TRAILING_UNIT = new RegExp(String.raw`^(.*\S)\s+(${NUMBER})\s*([a-zA-Z]+)$`);

function number(text) {
  const last = text.at(-1);
  let value;
  if (last in VULGAR) {
    value = Number(text.slice(0, -1).trim() || 0) + VULGAR[last];
  } else if (text.includes('/')) {
    const parts = text.split(/\s+/);
    const [top, bottom] = parts.at(-1).split('/').map(Number);
    value = top / bottom + (parts.length > 1 ? Number(parts[0]) : 0);
  } else {
    value = Number(text.replace(',', '.'));
  }
  return Number.isFinite(value) && value > 0 ? value : null;
}

function showNumber(value, fractions) {
  const whole = Math.floor(value + 0.005);
  if (Math.abs(value - whole) < 0.005) return String(whole);
  if (fractions) {
    const part = Object.keys(VULGAR).find(v => Math.abs(value - Math.floor(value) - VULGAR[v]) < 0.005);
    if (part) return (value >= 1 ? Math.floor(value) : '') + part;
  }
  return String(Number(value.toFixed(2)));
}

/** Reads an amount box: "500g", "1 1/2 tsp", "2 tins", "3", or any other words as they are. */
export function parseQuantity(text) {
  const clean = text.trim();
  if (!clean) return NO_QUANTITY;
  const freeText = { amount: null, unit: clean };
  const match = QUANTITY.exec(clean);
  const amount = match && number(match[1]);
  if (!amount) return freeText;
  if (!match[2]) return { amount, unit: '' };
  const unit = UNITS.get(match[2].toLowerCase());
  return unit ? { amount, unit } : freeText;
}

export function showQuantity({ amount, unit }) {
  if (amount == null) return unit;
  const shown = showNumber(amount, !METRIC.has(unit));
  if (!unit) return shown;
  if (METRIC.has(unit)) return shown + unit;
  if (ABBREVIATED.has(unit) || amount <= 1) return `${shown} ${unit}`;
  return `${shown} ${PLURALS[unit] ?? unit + 's'}`;
}

/** The two added together, or null if they can't sensibly share a line. */
export function combine(a, b) {
  const empty = q => q.amount == null && !q.unit;
  if (empty(a) && empty(b)) return a;
  if (a.amount == null && b.amount == null) {
    return a.unit.toLowerCase() === b.unit.toLowerCase() && !/\d/.test(a.unit) ? a : null;
  }
  if (a.amount == null || b.amount == null) return null;
  const [base, factor] = BASE[a.unit] ?? [];
  if (a.unit === b.unit && !base) return { amount: a.amount + b.amount, unit: a.unit };
  const [otherBase, otherFactor] = BASE[b.unit] ?? [];
  if (!base || base !== otherBase) return null;
  const total = a.amount * factor + b.amount * otherFactor;
  if (base === 'g' && total >= 1000) return { amount: total / 1000, unit: 'kg' };
  if (base === 'ml' && total >= 1000) return { amount: total / 1000, unit: 'l' };
  if (base === 'tsp' && total >= 3 && Math.abs(total / 3 - Math.round(total / 3)) < 0.001) {
    return { amount: total / 3, unit: 'tbsp' };
  }
  return { amount: total, unit: base };
}

const WEIGHED = new Set(['g', 'kg', 'ml', 'l', 'oz', 'lb']);

/**
 * The separate amounts behind a total: "1x100g 1x400g" for weights and volumes, "2 + 3" for anything
 * counted. Empty unless there's more than one.
 */
export function breakdown(parts = []) {
  if (parts.length < 2) return '';
  const shown = parts.map(showQuantity);
  if (!parts.every(part => WEIGHED.has(part.unit))) return shown.join(' + ');
  const times = new Map();
  for (const amount of shown) times.set(amount, (times.get(amount) ?? 0) + 1);
  return [...times].map(([amount, n]) => `${n}x${amount}`).join('  ');
}

/** Splits what was typed into the add box: "500g beef mince", "2 milk", "eggs x6", "bread". */
export function parseEntry(text) {
  const clean = text.trim().replace(/\s+/g, ' ');
  const entry = (name, amount = null, unit = '') => ({ name, quantity: { amount, unit } });
  if (clean.toLowerCase().startsWith('5 spice')) return entry(clean);

  let match = LEADING.exec(clean);
  let amount = match && number(match[1]);
  if (amount) {
    const [, , middle, rest] = match;
    const word = middle.trim().replace(/\.$/, '').toLowerCase();
    if (!word || word === 'x' || word === '×') return entry(rest, amount);
    if (UNITS.has(word)) return entry(rest.replace(/^of /, ''), amount, UNITS.get(word));
    // "2 large onions": a count, and the word belongs to the name.
    if (middle[0] === ' ') return entry(`${middle.trim()} ${rest}`, amount);
  }
  match = LEADING_ONE_WORD.exec(clean);
  amount = match && number(match[1]);
  if (amount) return entry(match[2], amount);

  match = TRAILING_COUNT.exec(clean);
  amount = match && number(match[2]);
  if (amount) return entry(match[1], amount);

  match = TRAILING_UNIT.exec(clean);
  amount = match && number(match[2]);
  const unit = match && UNITS.get(match[3].toLowerCase());
  if (amount && unit) return entry(match[1], amount, unit);
  return entry(clean);
}

// ---- Sections ----

const PHRASES = new Map();
for (const [section, foods] of Object.entries(FOODS)) {
  for (const phrase of foods.split(',')) {
    const key = stems(phrase).join(' ');
    if (!PHRASES.has(key)) PHRASES.set(key, section);
  }
}
const LONGEST = Math.max(...[...PHRASES.keys()].map(key => key.split(' ').length));

// "Pepper" is the seasoning, "peppers" are the vegetable, and both have the same stem.
const isSeasoningPepper = text =>
  /\bpepper\s*$/i.test(text) && !/\b(red|green|yellow|orange|bell|sweet|pointed|romano|stuffed|dr)\s+pepper\s*$/i.test(text);

/**
 * The last thing named is usually the thing itself ("chicken SOUP", "milk CHOCOLATE"), so the match
 * that ends latest wins, and the longest of those ("peanut butter" over "butter"). [start, end) or null.
 */
function bestRange(words) {
  for (let end = words.length; end > 0; end--) {
    for (let length = Math.min(LONGEST, end); length > 0; length--) {
      if (PHRASES.has(words.slice(end - length, end).join(' '))) return [end - length, end];
    }
  }
  return null;
}

// "tuna in brine", "pasta with cheese": what it is comes before what it's in.
const mainPart = name => name.split(/\s(?:with|in)\s/i)[0];

/** A section id, or null when the name isn't recognised. */
export function classify(name) {
  const main = mainPart(name.replace(/\(.*?\)/g, ' '));
  const words = stems(main);
  const pepper = isSeasoningPepper(main);
  const exact = PHRASES.get(words.join(' '));
  if (exact && !pepper) return exact;
  if (words.includes('frozen')) return 'FROZEN';
  if (words.includes('tinned') || words.includes('canned')) return 'TINS';
  const range = bestRange(words);
  const match = pepper ? 'BAKING' : range && PHRASES.get(words.slice(...range).join(' '));
  if (words.includes('tin') && match !== 'HOUSEHOLD') return 'TINS';
  // "dried mint" is a jar of herbs; "dried pasta" is still pasta.
  if (match === 'PRODUCE' && (words.includes('dried') || words.includes('ground'))) return 'BAKING';
  return match;
}

/** The everyday name inside a product's name: "Heinz Baked Beans in Tomato Sauce" is "Baked Beans". */
export function generalName(product) {
  const words = mainPart(product).split(/[^\p{L}\p{N}'’]+/u).filter(word => stems(word).length === 1);
  const range = bestRange(words.map(word => stems(word)[0]));
  return range && words.slice(...range).join(' ');
}

/**
 * The bought item a product is, if every word of it is in the product's name: "Tesco Lean Beef Steak
 * Mince" is "Beef mince". The most specific one wins.
 */
export function bestMatch(product, bought) {
  const words = new Set(stems(product));
  const section = classify(product);
  let best = null;
  for (const item of bought) {
    const wanted = stems(item.name);
    // "Chicken Soup" isn't the chicken: both have to be sold in the same section.
    const itemSection = classify(item.name);
    const sameSection = !section || !itemSection || section === itemSection;
    if (!wanted.length || !sameSection || !wanted.every(word => words.has(word))) continue;
    if (!best || wanted.length > stems(best.name).length) best = item;
  }
  return best;
}

/** Each product Open Food Facts found votes for a section, and the most popular wins. */
export function sectionFromSearch(reply) {
  const votes = new Map();
  for (const product of reply.products ?? []) {
    const tags = new Set(product?.categories_tags ?? []);
    const section = TAG_RULES.find(([, wanted]) => wanted.some(tag => tags.has(`en:${tag}`)))?.[0];
    if (section) votes.set(section, (votes.get(section) ?? 0) + 1);
  }
  return [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** Prefers a name that says what it is: "Baked beans in tomato sauce" over "Beanz". */
export function nameFromProduct(reply) {
  const product = reply.product ?? {};
  const names = [product.product_name_en, product.product_name, product.generic_name_en]
    .map(name => (typeof name === 'string' ? name.trim() : '')).filter(Boolean);
  return names.find(name => generalName(name)) ?? names[0] ?? null;
}

export const sectionIndex = id => {
  const index = SECTIONS.findIndex(section => section.id === id);
  return index < 0 ? SECTIONS.length - 1 : index;
};

// ---- Dates, as "2026-12-31" text so time zones can't shift them ----

export function toDay(date) {
  const two = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

const asUtc = day => Date.parse(`${day}T00:00:00Z`);
export const daysLeft = (expires, today) => Math.round((asUtc(expires) - asUtc(today)) / 86_400_000);
export const urgency = days => (days <= 2 ? 'red' : days <= 5 ? 'orange' : 'green');

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function showDay(day, today) {
  const date = new Date(asUtc(day));
  const year = day.slice(0, 4) === today.slice(0, 4) ? '' : ` ${date.getUTCFullYear()}`;
  return `${WEEKDAYS[date.getUTCDay()]} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}${year}`;
}

export function daysText(days, date) {
  if (days === -1) return `Expired yesterday, ${date}`;
  return days < 0 ? `Expired ${-days} days ago, ${date}` : date;
}

export const byDate = (a, b) => a.expires.localeCompare(b.expires) || a.name.localeCompare(b.name);

/**
 * Recipes with something at home, the one to cook first at the top: most things about to go off, then
 * most going off fairly soon, then the earliest date. Food past its date doesn't count. Then the rest.
 */
export function groupByRecipe(pantry, recipes, today) {
  const items = [...pantry].sort(byDate);
  const groups = recipes
    .map(recipe => {
      const mine = items.filter(item => item.recipeIds.includes(recipe.id));
      const ahead = mine.map(item => daysLeft(item.expires, today)).filter(days => days >= 0);
      const count = colour => ahead.filter(days => urgency(days) === colour).length;
      return { recipe, items: mine, red: count('red'), orange: count('orange'), first: Math.min(...ahead) };
    })
    .filter(group => group.items.length)
    .sort((a, b) => b.red - a.red || b.orange - a.orange || (a.first === b.first ? 0 : a.first - b.first));
  const rest = items.filter(item => !groups.some(group => group.items.includes(item)));
  return rest.length ? [...groups, { recipe: null, items: rest, red: 0, orange: 0 }] : groups;
}

// ---- Sharing a recipe as a link. It's all in the part after "#", which is never sent to a server. ----

export function recipeToLink(recipe, page) {
  const data = {
    v: 1, n: recipe.name,
    i: recipe.ingredients.map(i => [i.name, showQuantity(i.quantity), i.staple ? 1 : 0]),
    s: recipe.steps,
  };
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `${page}#recipe=${btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}

/** Finds a shared recipe in any text, such as a whole pasted message. Null if there isn't a good one. */
export function recipeFromLink(text) {
  const code = /#recipe=([A-Za-z0-9_-]+)/.exec(text)?.[1];
  if (!code || code.length > 100_000) return null;
  try {
    const binary = atob(code.replace(/-/g, '+').replace(/_/g, '/'));
    const data = JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, c => c.charCodeAt(0))));
    const words = (value, most) => (typeof value === 'string' ? value.trim().slice(0, most) : '');
    const ingredients = data.i
      .map(([name, amount, staple]) => ({ name: words(name, 200), quantity: words(amount, 100), staple: staple === 1 }))
      .filter(i => i.name);
    const steps = (data.s ?? []).map(step => words(step, 5000)).filter(Boolean);
    const name = words(data.n, 200);
    return data.v === 1 && name && ingredients.length ? { name, ingredients, steps } : null;
  } catch {
    return null;
  }
}
