import { html, useRef, useState } from './vendor/preact-htm.js';
import { byDate, daysLeft, daysText, groupByRecipe, showDay, stems, urgency } from './core.js';
import { Scanner } from './scanner.js';
import { count, Empty, Icon, IconButton, LinkButton } from './ui.js';

const newDraft = () => ({ name: '', product: '', expires: '', recipeIds: [] });

export function ExpiryScreen({ store, lookup, say, today, onOpenRecipe }) {
  const { pantry, recipes } = store.state;
  const [byRecipe, setByRecipe] = useState(false);
  const [draft, setDraft] = useState(null);
  const [scanning, setScanning] = useState(false);
  const scans = useRef(0);

  const scanned = async barcode => {
    setScanning(false);
    const scan = ++scans.current;
    setDraft({ ...newDraft(), barcode, scan, lookingUp: true });
    const found = await store.identify(barcode, lookup);
    setDraft(now => {
      // It may have been closed, or something else scanned, while this was being looked up.
      if (now?.scan !== scan) return now;
      const next = { ...now, lookingUp: false, product: found.product, offline: found.offline, unknown: !found.name };
      if (now.name.trim() || !found.name) return next;
      return { ...next, name: found.name, recipeIds: now.recipesChosen ? now.recipeIds : store.recipesFor(found.name) };
    });
  };
  const save = scanNext => {
    const { id, name, product, expires, recipeIds, barcode } = draft;
    store.savePantry({ id, name, product, expires, recipeIds }, barcode);
    setDraft(null);
    setScanning(scanNext);
  };
  const used = item => {
    store.deletePantry(item.id);
    say(`${item.name} used up`, () => store.restorePantry(item));
  };
  const row = (item, showRecipes) => html`
    <${PantryRow} key=${item.id} item=${item} today=${today} onUsed=${() => used(item)}
      onEdit=${() => setDraft({ ...item, recipesChosen: true })}
      recipes=${showRecipes ? recipes.filter(r => item.recipeIds.includes(r.id)).map(r => r.name).join(', ') : ''} />`;

  return html`
    ${draft ? html`<${Form} store=${store} draft=${draft} today=${today} onChange=${setDraft}
        onClose=${() => setDraft(null)} onSave=${save} />` : html`
      <div class="screen">
        <header class="top">
          <h1>Expiry dates</h1>
          ${pantry.length > 0 && html`
            <div class="row" style=${{ marginTop: '10px' }}>
              <button type="button" class="chip" aria-pressed=${!byRecipe} onClick=${() => setByRecipe(false)}>By date</button>
              <button type="button" class="chip" aria-pressed=${byRecipe} onClick=${() => setByRecipe(true)}>By recipe</button>
            </div>`}
        </header>
        ${!pantry.length ? html`
          <${Empty} title="Nothing here yet">
            Scan your shopping as you unpack it, and you'll see what needs using up first.<//>` : html`
          <div class="scroll">
            ${byRecipe ? groupByRecipe(pantry, recipes, today).map((group, i) => html`
              <section key=${group.recipe?.id ?? 'none'}>
                <${GroupHeader} group=${group} first=${i === 0} onOpen=${onOpenRecipe} />
                ${group.items.map(item => row(item, false))}
              </section>`) : [...pantry].sort(byDate).map(item => row(item, true))}
          </div>`}
        <div class="bottom"><div class="row">
          <button type="button" class="button outline" onClick=${() => setDraft(newDraft())}>Add by hand</button>
          <button type="button" class="button main grow" onClick=${() => setScanning(true)}><${Icon} name="barcode" />Scan item</button>
        </div></div>
      </div>`}
    ${scanning && html`<${Scanner} onBarcode=${scanned} onClose=${() => setScanning(false)} />`}`;
}

function GroupHeader({ group, first, onOpen }) {
  const { recipe, items } = group;
  if (!recipe) return html`<div class="section"><h2>Not for a recipe</h2></div>`;
  const soon = group.red + group.orange;
  return html`
    <div class="section">
      <div class="grow">
        ${first && soon > 0 && html`<p class="first">Cook this first</p>`}
        <h2 class="wrap">${recipe.name}</h2>
        <p class="soft small">${count(items.length, 'item')}${soon ? `, ${soon} to use soon` : ''}</p>
      </div>
      <${LinkButton} onClick=${() => onOpen(recipe.id)}>View recipe<//>
    </div>`;
}

function PantryRow({ item, today, recipes, onEdit, onUsed }) {
  const days = daysLeft(item.expires, today);
  return html`
    <div class="card item pantry">
      <button type="button" class="item-main" onClick=${onEdit}>
        <span class=${`badge ${urgency(days)}`}>
          ${days > 0 ? html`<b>${days}</b><small>${days === 1 ? 'day' : 'days'}</small>` : days === 0 ? 'Today' : 'Expired'}
        </span>
        <span class="grow wrap">${item.name}
          <span class="soft small" style=${{ display: 'block' }}>${daysText(days, showDay(item.expires, today))}</span>
          ${recipes && html`<span class="soft small" style=${{ display: 'block' }}>For ${recipes}</span>`}
        </span>
      </button>
      <${IconButton} name="check" label=${`Used up ${item.name}`} onClick=${onUsed} />
    </div>`;
}

function Form({ store, draft, today, onChange, onClose, onSave }) {
  const { recipes } = store.state;
  const bought = store.recent();
  // Kept in the order they were first shown, so chips don't move when tapped.
  const [recipeOrder] = useState(() => {
    const recent = new Set([...bought.flatMap(item => item.recipeIds), ...draft.recipeIds]);
    return [...recipes].sort((a, b) => recent.has(b.id) - recent.has(a.id) || a.name.localeCompare(b.name));
  });
  const words = new Set(stems(draft.product));
  const score = item => stems(item.name).filter(word => words.has(word)).length;
  const likely = [...bought].sort((a, b) => score(b) - score(a));

  const rename = name => onChange({
    ...draft, name, recipeIds: draft.recipesChosen ? draft.recipeIds : store.recipesFor(name),
  });
  const toggleRecipe = id => onChange({
    ...draft, recipesChosen: true,
    recipeIds: draft.recipeIds.includes(id) ? draft.recipeIds.filter(other => other !== id) : [...draft.recipeIds, id],
  });
  const note = draft.lookingUp ? 'Looking up the barcode…'
    : draft.product ? `Scanned: ${draft.product}`
    : draft.offline ? "Couldn't look that up just now. Type what it is and it'll be remembered."
    : draft.unknown ? "That barcode isn't in the food database. Type what it is and it'll be remembered." : null;
  const ready = draft.name.trim() && /^\d{4}-\d\d-\d\d$/.test(draft.expires);

  return html`
    <div class="screen">
      <header class="title-bar">
        <${IconButton} name="close" label="Close without saving" onClick=${onClose} />
        <h2 class="grow">${draft.id ? 'Edit item' : 'Add item'}</h2>
      </header>
      <div class="scroll form">
        ${note && html`<p class="small soft wrap" role="status">${note}</p>`}
        <label class="field"><span>What is it?</span>
          <input type="text" value=${draft.name} onInput=${e => rename(e.target.value)} autocomplete="off" maxlength="200" /></label>
        ${!draft.id && likely.length > 0 && html`
          <div><p class="small soft">From your last shop</p><div class="chips">
            ${likely.map(item => html`
              <button type="button" key=${item.key} class="chip" aria-pressed=${draft.name === item.name}
                onClick=${() => rename(item.name)}>${item.name}</button>`)}
          </div></div>`}
        <label class="field"><span>Expiration date${ready ? ` (${showDay(draft.expires, today)})` : ''}</span>
          <input type="date" value=${draft.expires} onInput=${e => onChange({ ...draft, expires: e.target.value })} /></label>
        ${recipeOrder.length > 0 && html`
          <div><p class="small soft">For a recipe (optional)</p><div class="chips">
            ${recipeOrder.map(recipe => html`
              <button type="button" key=${recipe.id} class="chip" aria-pressed=${draft.recipeIds.includes(recipe.id)}
                onClick=${() => toggleRecipe(recipe.id)}>${recipe.name}</button>`)}
          </div></div>`}
      </div>
      <div class="bottom"><div class="row">
        ${draft.id ? html`<button type="button" class="button main grow" disabled=${!ready} onClick=${() => onSave(false)}>Save</button>` : html`
          <button type="button" class="button outline" disabled=${!ready} onClick=${() => onSave(false)}>Save</button>
          <button type="button" class="button main grow" disabled=${!ready} onClick=${() => onSave(true)}>Save and scan next</button>`}
      </div></div>
    </div>`;
}
