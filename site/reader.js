// Turns the words found in a photo of a recipe into ingredients or steps. Mirrors the Android app's RecipeReader.kt.
// Avoids lookbehind, (?<=x) and (?<!x), which stops the whole app opening on iPhones before iOS 16.4.
import { parseEntry, parseQuantity, showQuantity, stems, tidyName } from './core.js';

const UNIT = 'g|kg|ml|cl|l|oz|lb|tsps?|tbsps?|teaspoons?|tablespoons?|cups?|litres?|pints?|grams?';
const NUMBER = String.raw`(?:\d+\s\d/\d|\d+/\d+|\d+[.,]\d+|\d+\s?[¼½¾⅓⅔]|\d+|[¼½¾⅓⅔])`;
const PACK = 'tins?|cans?|packs?|packets?|jars?|bags?|pouch(?:es)?|bottles?|cartons?|tubs?|blocks?';
// Other things amounts are counted in, which the shopping list keeps as they're written.
const PORTION = 'sachets?|knobs?|stalks?|cubes?|drops?|dash(?:es)?|splash(?:es)?|squeezes?|drizzles?|sheets?|strips?|nests?|' +
  'balls?|wedges?|scoops?|punnets?|sprigs?|slices?|rashers?|sticks?|pieces?|cloves?|handfuls?|pinch(?:es)?|bunch(?:es)?|heads?';
const WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const re = (parts, ...values) => new RegExp(String.raw(parts, ...values));
const rei = (parts, ...values) => new RegExp(String.raw(parts, ...values), 'i');

const STARTS_WITH_AMOUNT = re`^(?:${NUMBER})(?:\D.*)?$`;
const PREPARATION = rei`^(?:(?:very|finely|thinly|roughly|coarsely|freshly|lightly|well|ready|pre)[\s-])*(?:chopped|sliced|diced|cooked|peeled|crushed|grated|minced|drained|rinsed|beaten|softened|melted|cut|halved|quartered|trimmed|deseeded|seeded|cubed|shredded|torn|zested|juiced|squeezed|mashed|toasted|washed|defrosted|thawed|boned|skinned|picked|separated|sifted|whisked|warmed|chilled|bashed|stoned|pitted|cored|bruised|ground|at room|to taste|to serve|to garnish|for frying|for greasing|for dusting|leaves picked|juice of|zest of|plus)\b.*$`;
const HEADING = rei`^(?:[ft]or the\b.*|for (?:serving|garnish)\b.*|to\s?(?:serve|garnish|finish|decorate)\W*|ingredients\W*|you will need\W*|.*:)$`;
const NOT_FOOD = rei`^(?:(?:cooking|preparation|prep|total|cook|ready in)\b.*\b(?:time|mins?|minutes|hours?)\b.*|calories\b.*|serves\b.*|makes\b.*|nutrition\b.*|\W*not included\b.*|\W*store in\b.*|\W+|\d+)$`;
const UNFINISHED = rei`(?:[,(&–-]|\b(?:into|to|and|or|with|of|in|the|a|an|for|from|plus|finely|thinly|roughly|freshly))$`;
const CARRIES_ON = /^(?:from|the|and|or|to|for|into|in|with|of|plus|at|on|as|then|such|about|if|until)\b/;

const lower = c => /^\p{Ll}/u.test(c);
const upper = c => /^\p{Lu}/u.test(c);
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const sortedBy = (list, by) => [...list].sort((a, b) => by(a) - by(b));
const nearest = (list, by) => list.reduce((best, item) => (best === undefined || by(item) < by(best) ? item : best), undefined);
const capital = text => text.charAt(0).toUpperCase() + text.slice(1);
const count = (text, c) => text.split(c).length - 1;

/** Words the text reader saw as being on one line, from left to right: { text, left, top, right, bottom }. */
export function line(words) {
  const middle = word => (word.top + word.bottom) / 2;
  return {
    words,
    text: words.map(word => word.text).join(' '),
    left: words[0].left, right: words.at(-1).right,
    top: Math.min(...words.map(word => word.top)), bottom: Math.max(...words.map(word => word.bottom)),
    height: median(words.map(word => word.bottom - word.top)),
    // Pages curve, so how far down a line is depends on which end you look at.
    startsAt: middle(words[0]), endsAt: middle(words.at(-1)),
  };
}

/** Pasted text, set out as if it had been read from a photo. */
export const linesOf = text => text.split(/\r?\n/).flatMap((row, i) => {
  let left = 0;
  const words = row.split(/\s+/).filter(Boolean).map(word => {
    const placed = { text: word, left, top: i * 28, right: left + word.length * 10, bottom: i * 28 + 20 };
    left = placed.right + 6;
    return placed;
  });
  return words.length ? [line(words)] : [];
});

// ---- Ingredients

/**
 * Ingredients as they're written, such as "2 onions, chopped". There's a list for each of portions ("2P", "3P"),
 * or just one list, and no portions, when the recipe gives only one.
 */
export function ingredientsIn(lines) {
  const tidy = lines.map(withoutSpecks).filter(Boolean);
  if (!tidy.length) return { portions: [], lists: [[]] };
  return table(tidy) ?? { portions: [], lists: [columns(tidy).flatMap(listed)] };
}

/** An ordinary list, one under another, where long ones run onto the next line. */
function listed(rows) {
  const entries = [];
  for (const row of rows) {
    const text = fixStart(row.text);
    if (!text || NOT_FOOD.test(text)) continue;
    const last = entries.at(-1);
    const carriesOn = last && !last.heading && (
      count(last.text, '(') > count(last.text, ')') ? true
        : STARTS_WITH_AMOUNT.test(text) ? false
        : UNFINISHED.test(last.text) ? true
        : !lower(text) ? text[0] === '('
        : CARRIES_ON.test(text) || row.left - last.left > row.height * 0.4 || (last.text.includes(',') && PREPARATION.test(text)));
    if (carriesOn) last.text += (last.text.endsWith('-') ? '' : ' ') + text;
    else entries.push({ text, left: row.left, heading: HEADING.test(text) && !STARTS_WITH_AMOUNT.test(text) });
  }
  // A long heading's second line looks like an ingredient ("For the quick-pickled / cucumbers"). It's only taken
  // as one if it isn't listed anywhere else.
  const measured = entries.filter(entry => STARTS_WITH_AMOUNT.test(entry.text)).map(entry => stems(entry.text));
  return entries.filter((entry, i) => {
    const underHeading = i > 0 && entries[i - 1].heading && lower(entry.text);
    return !entry.heading && !(underHeading && measured.some(words => stems(entry.text).every(word => words.includes(word))));
  }).map(entry => entry.text);
}

/** Names down the left and amounts to the right, perhaps for several numbers of people. */
function table(lines) {
  const slopes = lines.filter(l => l.words.length > 2).map(l => (l.endsAt - l.startsAt) / (l.right - l.left));
  const slope = slopes.length ? median(slopes) : 0;
  const level = l => (l.startsAt + l.endsAt) / 2 - slope * (l.left + l.right) / 2;
  const centre = l => (l.left + l.right) / 2;
  const apart = (a, b) => Math.abs(level(a) - level(b));
  const size = median(lines.map(l => l.height));
  const cells = lines.flatMap(l => split(l, size * 0.9)).flatMap(splitAmounts);

  const isHeader = cell => /^\d\s?(?:P|people|persons?|servings?)$/i.test(cell.text);
  const headers = cells.filter(isHeader);
  const amounts = cells.filter(cell => !isHeader(cell) && isAmount(cell.text));
  const names = cells.filter(cell => !isHeader(cell) && !isAmount(cell.text));
  // Amounts only count if there's a name to the left of them, on about the same line.
  const beside = amounts.filter(a => names.some(name => name.right <= a.left && apart(name, a) < size * 1.5));
  if (beside.length < 3 || beside.length < Math.floor(names.length / 4)) return null;

  let portions = [];
  for (const cell of sortedBy(beside, centre)) {
    const last = portions.at(-1);
    if (last && centre(cell) - median(last.map(centre)) < size * 2) last.push(cell); else portions.push([cell]);
  }
  const most = Math.max(...portions.map(column => column.length));
  portions = portions.filter(column => column.length >= most / 2);

  // Names can wrap, with the amount level with the middle, so each goes with its nearest amount.
  const anchors = sortedBy(portions.find(column => column.length === most), level);
  const named = new Map();
  for (const name of sortedBy(names.filter(n => !NOT_FOOD.test(n.text) && !HEADING.test(n.text)), level)) {
    const anchor = nearest(anchors, a => apart(a, name));
    // One too far from any has had its amount missed, so it's listed without.
    const row = apart(anchor, name) < size * 1.45 ? anchor : name;
    named.set(row, [...(named.get(row) ?? []), name]);
  }
  const lists = portions.map(column => [...named].map(([row, parts]) => {
    const amount = anchors.includes(row) ? nearest(column, a => apart(a, row)) : null;
    const text = amount && apart(amount, row) < size * 0.7 ? fixStart(amount.text) : '';
    const name = cleanName(parts.map(part => part.text).join(' '));
    return name && `${showQuantity(parseQuantity(text)).replace(/(\d)([a-z]{4,})/, '$1 $2')} ${name}`.trim();
  }).filter(Boolean));
  const labels = portions.map((column, i) => {
    const middle = median(column.map(centre));
    const header = nearest(headers, h => Math.abs(centre(h) - middle));
    return header && Math.abs(centre(header) - middle) < size * 2 ? header.text.replace(/\s/g, '').toUpperCase() : `Column ${i + 1}`;
  });
  return { portions: lists.length > 1 ? labels : [], lists };
}

const AMOUNT = re`^(?:${NUMBER})\s?(?:[a-zA-Z]{1,8})?$`;
const isAmount = text => AMOUNT.test(text);

/** Splits "20g 30g 40g" or "Risotto Rice 175g 260g", where the reader saw no gap. */
function splitAmounts(cell) {
  const { words } = cell;
  const pieces = [];
  let end = words.length;
  while (end > 0) {
    // Takes "1 bunch" as one.
    const two = end > 1 && /^\d+$/.test(words[end - 2].text) && /^[a-zA-Z]{2,8}$/.test(words[end - 1].text);
    const length = isAmount(words[end - 1].text) ? 1 : two && (end > 2 || pieces.length) ? 2 : 0;
    if (!length) break;
    pieces.unshift(line(words.slice(end - length, end)));
    end -= length;
  }
  if (!pieces.length) return [cell];
  return end ? [line(words.slice(0, end)), ...pieces] : pieces;
}

/** Reads checked text, with an ingredient on each line. */
export const ingredientsFrom = text => text.split('\n').filter(row => row.trim()).map(ingredient).filter(found => found.name);

const TIDY = [
  [rei`^(?:about|approx\.?|approximately|around|roughly)\s(?=\d)`, ''],
  [/^an?\s(?=\d)/i, ''],
  [/^half an?\s/i, '½ '],
  [rei`^(${WORDS.join('|')})\s`, (_, word) => `${WORDS.indexOf(word.toLowerCase()) + 1} `],
  // "200gflour", "2egg whites"
  [re`^(\d{2,}(?:g|ml)|\d+kg|${NUMBER}(?:tbsp|tsp))(?=[a-z]{3})(?!rams?\b|reen|rape|arlic|inger)`, '$1 '],
  [re`^(\d+)(?=[a-z]{3})(?!(?:${UNIT}|${PACK}|${PORTION}|millilit\w+|kilo\w*|pounds?|ounces?)\b)`, '$1 '],
  // "2 level tbsp"
  [rei`^(${NUMBER})\slevel\s`, '$1 '],
  // "2 (400g) tins", "2 400g tins" and "2 tins (400g)"
  [rei`^(\d+)\s\(?(${NUMBER}\s?(?:${UNIT}))\)?\s(?=(?:${PACK})\s)`, '$1 x $2 '],
  [rei`^(\d+)\s(${PACK})\s\((?:about\s)?(${NUMBER}\s?(?:${UNIT}))\s?(?:each)?\)`, '$1 x $3 $2'],
  // "Plain flour: 200g", "Eggs, 2"
  [rei`^([^\d(]+?)\s?[-–:,(]\s?(${NUMBER}(?:\s?(?:${UNIT}|${PACK}))?)\)?$`, '$2 $1'],
];

// The first of these to match gives the amount and then the name. They're kept as they're written.
const WRITTEN = [
  // "2 x 120g chicken breasts", "1 x 200g can pineapple", "400g tin of tomatoes"
  String.raw`\d+\s?[x×]\s?${NUMBER}\s?-?\s?(?:${UNIT})(?:\s(?:${PACK}))?|${NUMBER}\s?(?:${UNIT})\s(?:${PACK})`,
  // "2-3 cloves", "1 tbsp plus 1 tsp"
  String.raw`${NUMBER}\s?(?:-|–|to)\s?${NUMBER}(?:\s?(?:${UNIT}|${PACK}|${PORTION}))?`,
  String.raw`${NUMBER}\s?(?:${UNIT})\s(?:plus|and|\+)\s${NUMBER}\s?(?:${UNIT})`,
  // "1 heaped tsp", "a large handful", "2 nests", "a few"
  String.raw`${NUMBER}\s(?:heaped|rounded|scant|generous|good|large|small|big|fat)\s(?:${UNIT}|${PACK}|${PORTION})`,
  String.raw`(?:an?\s)?(?:(?:small|large|good|big|generous)\s)?(?:${PORTION}|few)`,
  String.raw`${NUMBER}\s(?:sachets?|knobs?|stalks?|cubes?|drops?|dash(?:es)?|splash(?:es)?|squeezes?|sheets?|strips?|nests?|balls?|wedges?|scoops?|punnets?|blocks?|pouch(?:es)?)`,
  // "2cm piece of ginger", "a thumb-sized piece of ginger"
  String.raw`(?:\d+\s?[x×]\s?)?${NUMBER}\s?-?cm\s(?:piece|knob|chunk|stick)s?`,
  String.raw`(?:(?:an?|1)\s)?thumb(?:-?\s?sized?)?(?:\s(?:piece|knob))?`,
  // "juice of 1 lemon"
  String.raw`(?:(?:finely\s)?grated\s)?(?:juice|zest)(?:\s(?:and|&)\s(?:juice|zest))?\sof\s(?:${NUMBER}|an?)`,
].map(amount => rei`^(${amount})\s+(?:of\s)?(.+)$`);

/** Splits "2 tablespoons cornflour" or "½ onion, chopped" into { name, amount, preparation }. */
export function ingredient(written) {
  let text = fixStart(written)
    .replace(re`^(${NUMBER})\s?-\s?(${UNIT})\b`, '$1$2') // 200-g
    // Only the first of "200g/7oz" and "200g (7oz)".
    .replace(re`^(${NUMBER}\s?(?:${UNIT}))\s?(?:/\s?${NUMBER}\s?(?:fl )?(?:${UNIT})|\(\s?${NUMBER}\s?(?:fl )?(?:${UNIT})\s?\))`, '$1');
  let preparation = '';
  for (const comma of text.matchAll(/,\s*/g)) {
    const rest = text.slice(comma.index + comma[0].length);
    if (!PREPARATION.test(rest)) continue;
    preparation = rest.trim().replace(/\.+$/, '');
    text = text.slice(0, comma.index);
    break;
  }
  for (const [from, to] of TIDY) text = text.replace(from, to);
  for (const pattern of WRITTEN) {
    const match = pattern.exec(text);
    if (!match) continue;
    const amount = match[1]
      .replace(/(\d)\s?[x×]\s?(?=[\d½¼¾])/gi, '$1 x ')
      .replace(new RegExp(String.raw`(\d)\s?-?\s?(${UNIT})\b`, 'g'), '$1$2')
      .replace(/(\d)(tsps?|tbsps?|teaspoons?|tablespoons?|cups?|litres?|pints?)\b/g, '$1 $2');
    return { name: cleanName(match[2]), amount: amount.toLowerCase(), preparation };
  }
  const { name, quantity } = parseEntry(text);
  return { name: cleanName(name), amount: showQuantity(quantity), preparation };
}

const cleanName = name => tidyName(name
  .replace(/[*™®†‡]+["'“”]?/g, ' ')
  .replace(/(?:\s*\d{1,2}[)}\]])+\s*$/, '') // allergy numbers: "Cheese 7) 8)"
  .replace(/\s+/g, ' ').trim().replace(/^[,.;•]+|[,.;•]+$/g, ''));

/** What's left out of the names, as something to do before starting. Empty if there's nothing. */
export function preparation(ingredients) {
  const jobs = ingredients.filter(i => i.preparation)
    .map(i => `${i.name.charAt(0).toLowerCase()}${i.name.slice(1)}, ${i.preparation}`).join('; ');
  return jobs && `Prepare the ingredients: ${jobs}.`;
}

// ---- Steps

export function stepsIn(lines) {
  const all = columns(lines.map(withoutSpecks).filter(Boolean));
  const numbers = numbering(all.flat());
  const steps = [];
  for (const rows of all) {
    const gaps = rows.slice(1).map((row, i) => row.startsAt - rows[i].startsAt).sort((a, b) => a - b);
    const usual = gaps[Math.floor((gaps.length - 1) / 2)] ?? 0;
    const edge = Math.max(...rows.map(row => row.right));
    const width = edge - Math.min(...rows.map(row => row.left));

    const paragraphs = [];
    rows.forEach((row, i) => {
      const before = rows[i - 1];
      const starts = !before ? true
        : numbers.size ? numbers.has(row)
        : row.startsAt - before.startsAt > usual * 1.3 ? true
        // A title, such as "Get Prepped".
        : i === 1 && before.words.length <= 4 && !ends(before.text) && before.right < edge - width * 0.3 && upper(row.text) ? true
        // A short line ending in a full stop is the end of a paragraph, even with no gap after it.
        : ends(before.text) && edge - before.right > width * 0.25 && !lower(row.text);
      const text = numbers.has(row) ? row.text.replace(NUMBERED, '') : row.text;
      if (starts) paragraphs.push([text]); else paragraphs.at(-1).push(text);
    });

    // With numbered steps, anything before the first number belongs to the step before.
    if (numbers.size && steps.length && !numbers.has(rows[0])) {
      const rest = join(paragraphs.shift());
      if (/\p{L}/u.test(rest)) steps.push(`${steps.pop()} ${rest}`);
    }
    let title = '';
    paragraphs.map(join)
      .filter(text => /\p{L}/u.test(text) && !/^(?:method|directions|instructions|steps|preparation)\W*$/i.test(text))
      .forEach((text, i) => {
        const words = text.split(' ').length;
        const addOn = (!numbers.size && words <= 2 && ends(text)) || // "Enjoy!"
          (i === 0 && lower(text) && steps.length && !ends(steps.at(-1))); // carries on from the last column
        // "Get Prepped" on a line of its own goes with what's under it.
        if (words <= 5 && !ends(text) && upper(text) && i < paragraphs.length - 1) title = `${text}: `;
        else if (addOn && steps.length) steps.push(`${steps.pop()} ${text}`);
        else { steps.push(title + capital(text)); title = ''; }
      });
  }
  return steps;
}

/** Reads checked text, with a blank line between steps. */
export const stepsFrom = text => text.split(/\n\s*\n/).map(step => step.replace(/\s+/g, ' ').trim()).filter(Boolean);

const NUMBERED = /^(?:(?:step\s)?(\d{1,2}|[Il|])\s?[.,):]\s*|(\d{1,2})\s+(?=[A-Z]))/i;

/** The lines that start a numbered step. They have to count up, so "2 tablespoons" isn't taken for one. */
function numbering(rows) {
  const found = [];
  let last = 0;
  rows.forEach((row, i) => {
    const match = NUMBERED.exec(row.text);
    const capitalNext = match && upper(row.text.slice(match[0].length));
    if (!match || (match[2] && !capitalNext)) return;
    const number = Number(match[1] ?? match[2]) || 1;
    // One may have been missed, or the photo may start part-way through.
    if (!found.length || (number > last && number <= last + 2)) { found.push(row); last = number; }
    // "9. Combine" after step 4 is a misread 5.
    else if (match[1] && capitalNext && ends(rows[i - 1].text)) { found.push(row); last++; }
  });
  return new Set(found.length >= 2 ? found : []);
}

const ends = text => /[.!?)]["”’']*\s*$/.test(text);

function join(rows) {
  const measure = String.raw`(?=\s?(?:${UNIT}|cm|mins?|minutes?|hours?)\b)`;
  return rows.reduce((all, next) => (all.endsWith('-') && lower(next) ? all + next : `${all} ${next}`))
    .replace(new RegExp(String.raw`(^|[^\w'’])[Il|]${measure}`, 'g'), '$11')
    .replace(new RegExp(String.raw`(^|\W)(\d?)\s?(?:[YV¥][2z:]|%[:;]?)${measure}`, 'g'), '$1$2½')
    .replace(/(\d)\s?[º*"]\s?([CF])\b/g, '$1°$2')
    // This reader often takes "t" for "f". None of these are words.
    .replace(/\bfo\b/g, 'to').replace(/\bfhe\b/g, 'the').replace(/\bfoss\b/g, 'toss').replace(/\binfo (?=an?\b|the\b)/g, 'into ')
    .replace(/\s+([,.;:!?])(?=\s|$)/g, '$1').replace(/\s+/g, ' ').trim();
}

// ---- Both

/** Puts right what small print at the start of a line is most often misread as. */
const fixStart = text => text
  .replace(/\s+/g, ' ').trim()
  .replace(/^[•·▪●○◦*~_—–‘’'"“”-]+\s*/, '')
  .replace(/^((?:\d+\s?)?[½¼¾]?\d*?)\s?[tT1liI][bhoO]s[pg]\b/, (_, number) => `${number.trim() || 1} tbsp`)
  .replace(/^Z(?=\s[a-z])/, '2')
  .replace(/^([¹1])\s?[/⁄]\s?([₂2])(?=\D)/, '½')
  .replace(re`^(\d+)\s?[%*]\s(?=\d+\s?-?\s?(?:${UNIT})\b)`, '$1 x ')
  .replace(/^[Il|]\s(?=\d\d(?:g|ml)\b)/, '1') // 1 50g
  .replace(re`^[Il|!](?=\d|[oO]+\s?(?:g|ml)\b|\s?(?:${UNIT}|${PACK})\b|\s+[A-Za-z(½¼¾]|\s?[x×]\s?\d)|^i(?=\s(?:${UNIT})\b)`, '1')
  .replace(/^(\d?)\s?(?:[YV¥y][2zZa₂:]|\/2)[:;]?(?=\s)/, '$1½')
  .replace(/^%[:;]?(?=\s)/, '½')
  .replace(re`^(\d)\s?%[:;]?(?=\s(?:${UNIT}|t[ho]sp)\b)`, '$1½')
  .replace(/^(\d?½|\d) t[ho]sp\b/, '$1 tbsp')
  .replace(/^[YV¥][4₄](?=\s)/, '¼')
  .replace(/^S(?=[\doO]{2}\s?(?:g|ml)\b)/, '5')
  .replace(/^\d+[oO]+\d*(?=(?:g|ml)\b)/, number => number.replace(/[oO]/g, '0')); // 2OOg

/** Drops marks that aren't words, such as bits of a drawing or a dotted line. */
function withoutSpecks({ words }) {
  const real = words.filter(word => /[\p{L}\p{N}½¼¾⅓⅔%&(¥]/u.test(word.text));
  return real.length ? line(real) : null;
}

function split({ words }, gap) {
  const pieces = [[words[0]]];
  for (let i = 1; i < words.length; i++) {
    if (words[i].left - words[i - 1].right > gap) pieces.push([words[i]]); else pieces.at(-1).push(words[i]);
  }
  return pieces.map(line);
}

/** Joins up lines the reader saw in pieces, then puts them in reading order, a column at a time. */
function columns(lines) {
  if (!lines.length) return [];
  const size = median(lines.map(l => l.height));
  const rows = [];
  for (const piece of sortedBy(lines, l => l.left)) {
    const off = row => Math.abs(row.endsAt - piece.startsAt);
    const start = nearest(rows.filter(row => {
      const gap = piece.left - row.right;
      const number = /^\d{1,2}[.)]*$/.test(row.text);
      return gap > -size / 2 && gap < size * (number ? 4 : 1.2) && off(row) < size * 0.65;
    }), off);
    if (start) rows[rows.indexOf(start)] = line([...start.words, ...piece.words]); else rows.push(piece);
  }
  return divide(rows, size);
}

function divide(rows, size) {
  // Across the page first, where there's a big gap such as a row of pictures.
  const across = cut(sortedBy(rows, l => l.top), l => l.top, l => l.bottom, size * 3);
  if (across) return across.flatMap(part => divide(part, size));
  const down = cut(sortedBy(rows, l => l.left), l => l.left, l => l.right, size * 0.8);
  if (down?.every(part => part.length > 1)) return down.flatMap(part => divide(part, size));
  return [sortedBy(rows, l => l.startsAt)];
}

/** Cuts in two at the first clear gap. */
function cut(rows, start, end, gap) {
  let reached = end(rows[0]);
  for (let i = 1; i < rows.length; i++) {
    if (start(rows[i]) - reached > gap) return [rows.slice(0, i), rows.slice(i)];
    reached = Math.max(reached, end(rows[i]));
  }
  return null;
}
