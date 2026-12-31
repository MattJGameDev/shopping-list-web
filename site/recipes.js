import { html, useEffect, useLayoutEffect, useRef, useState } from './vendor/preact-htm.js';
import { recipeFromLink, recipeToLink, showQuantity } from './core.js';
import { ingredientsFrom, preparation, stepsFrom } from './reader.js';
import { Check, Scan } from './scan.js';
import { count, Dialog, Empty, Icon, IconButton, LinkButton } from './ui.js';

// A half-written recipe is kept, because iPhones often close web apps that are in the background.
const DRAFT = 'shopping-list-recipe-draft';
const read = () => { try { return JSON.parse(localStorage.getItem(DRAFT)); } catch { return null; } };
const keep = draft => { try { localStorage.setItem(DRAFT, JSON.stringify(draft)); } catch { /* full: it's only a spare copy */ } };
const forget = () => localStorage.removeItem(DRAFT);
export const hasDraft = () => read() != null;
/** After joining a shared list, recipes have new ids, so a change to an old one is kept as a new recipe. */
export const detachDraft = () => { const draft = read(); if (draft?.id) keep({ ...draft, id: undefined }); };

const blank = () => ({ name: '', quantity: '', staple: false });
const draftOf = recipe => ({
  id: recipe?.id, name: recipe?.name ?? '', steps: recipe?.steps ?? [],
  ingredients: recipe?.ingredients.map(i => ({ ...i, quantity: showQuantity(i.quantity) })) ?? [blank()],
});

export function RecipesScreen({ store, say, lookUp, openId, setOpenId }) {
  const [editor, setEditor] = useState(() => (hasDraft() ? { draft: read() } : null));
  const [pasting, setPasting] = useState(false);
  const recipes = [...store.state.recipes].sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id);
  const open = recipes.find(recipe => recipe.id === openId);

  if (editor) {
    return html`<${Editor} ...${editor}
      onClose=${() => { forget(); setEditor(null); }}
      onSave=${draft => {
        const id = store.saveRecipe(draft);
        forget();
        setEditor(null);
        setOpenId(id);
      }} />`;
  }
  if (open) {
    return html`<${Card} key=${open.id} recipe=${open} say=${say} onBack=${() => setOpenId(null)}
      onEdit=${atSteps => setEditor({ draft: draftOf(open), atSteps })}
      onDelete=${() => { setOpenId(null); store.deleteRecipe(open.id); }}
      onAdd=${ingredients => {
        store.addIngredients(open.id, ingredients);
        say(`${count(ingredients.length, 'ingredient')} for ${open.name} added to your list`);
        lookUp();
      }} />`;
  }
  return html`
    <div class="screen">
      <header class="top"><h1>Recipes</h1></header>
      ${recipes.length ? html`
        <div class="scroll">
          ${recipes.map(recipe => {
            const staples = recipe.ingredients.filter(i => i.staple).length;
            return html`
              <button type="button" key=${recipe.id} class="card recipe" onClick=${() => setOpenId(recipe.id)}>
                <b class="wrap">${recipe.name}</b>
                <span class="soft small">${count(recipe.ingredients.length - staples, 'ingredient')}
                  ${staples ? ` + ${count(staples, 'staple')}` : ''}</span>
              </button>`;
          })}
        </div>` : html`
        <${Empty} title="No recipes yet">Save a recipe once, then add all its ingredients to your list in one go.<//>`}
      <div class="bottom"><div class="row">
        <button type="button" class="button outline" onClick=${() => setPasting(true)}>Add shared</button>
        <button type="button" class="button main grow" onClick=${() => { setOpenId(null); setEditor({ draft: draftOf(null) }); }}>
          <${Icon} name="add" />New recipe</button>
      </div></div>
    </div>
    ${pasting && html`<${Paste} onClose=${() => setPasting(false)} onAdd=${recipe => {
      setPasting(false);
      setOpenId(store.saveRecipe(recipe));
      say(`${recipe.name} added to your recipes`);
    }} />`}`;
}

function Paste({ onClose, onAdd }) {
  const [text, setText] = useState('');
  const recipe = recipeFromLink(text);
  const paste = async () => {
    try { setText(await navigator.clipboard.readText()); } catch { /* not allowed: they can still paste by hand */ }
  };
  return html`
    <${Dialog} title="Add a shared recipe" onClose=${onClose} buttons=${html`
      <${LinkButton} onClick=${onClose}>Cancel<//>
      <${LinkButton} disabled=${!recipe} onClick=${() => onAdd(recipe)}>Add recipe<//>`}>
      <p class="small">Copy the recipe link you were sent, then paste it here.</p>
      <button type="button" class="button outline" onClick=${paste}>Paste</button>
      <textarea rows="3" aria-label="Recipe link" placeholder="Or paste the link here" value=${text}
        onInput=${e => setText(e.target.value)}></textarea>
      ${text.trim() && html`<p>${recipe ? html`Found <b>${recipe.name}</b>, ${count(recipe.ingredients.length, 'ingredient')}.`
        : "That doesn't look like a whole recipe link. Try copying it again."}</p>`}
    <//>`;
}

export const Contents = ({ ingredients, steps }) => {
  const group = (title, list) => list.length > 0 && html`
    <h2 class="group-title">${title}</h2>
    ${list.map(i => html`<div class="line"><span class="grow wrap">${i.name}</span>
      <span class="soft">${typeof i.quantity === 'string' ? i.quantity : showQuantity(i.quantity)}</span></div>`)}`;
  return html`
    ${group('Ingredients', ingredients.filter(i => !i.staple))}
    ${group('Cupboard staples', ingredients.filter(i => i.staple))}
    ${steps.length > 0 && html`
      <h2 class="group-title">Steps</h2>
      <ol class="steps">${steps.map((step, i) => html`
        <li class="line"><b>${i + 1}.</b><span class="grow wrap">${step}</span></li>`)}</ol>`}`;
};

async function share(recipe, say) {
  const url = recipeToLink(recipe, location.origin + location.pathname);
  if (navigator.share) {
    try {
      await navigator.share({ title: recipe.name, text: `${recipe.name} recipe`, url });
      return;
    } catch (error) {
      if (error.name === 'AbortError') return; // they changed their mind
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    say('Recipe link copied, ready to paste into a message');
  } catch {
    say("Couldn't share the recipe from here");
  }
}

function Card({ recipe, say, onBack, onEdit, onDelete, onAdd }) {
  const [choosing, setChoosing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const staples = recipe.ingredients.filter(i => i.staple);
  const others = recipe.ingredients.filter(i => !i.staple);
  return html`
    <div class="screen">
      <header class="title-bar">
        <${IconButton} name="back" label="Back" onClick=${onBack} />
        <span class="grow"></span>
        <${IconButton} name="share" label="Share recipe" onClick=${() => share(recipe, say)} />
        <${IconButton} name="edit" label="Edit recipe" onClick=${() => onEdit(false)} />
        <${IconButton} name="delete" label="Delete recipe" onClick=${() => setDeleting(true)} />
      </header>
      <div class="scroll" style=${{ padding: '4px 20px 20px' }}>
        <h1 class="wrap">${recipe.name}</h1>
        <${Contents} ...${recipe} />
        <${LinkButton} icon="add" onClick=${() => onEdit(true)}>
          ${recipe.steps.length ? 'Add or change steps' : 'Add cooking steps'}<//>
      </div>
      <div class="bottom">
        <button type="button" class="button main" onClick=${() => (staples.length ? setChoosing(true) : onAdd(others))}>
          Add to shopping list</button>
      </div>
    </div>
    ${choosing && html`<${Staples} staples=${staples} always=${others.length} onClose=${() => setChoosing(false)}
      onAdd=${needed => { setChoosing(false); onAdd([...others, ...needed]); }} />`}
    ${deleting && html`
      <${Dialog} title=${`Delete ${recipe.name}?`} onClose=${() => setDeleting(false)} buttons=${html`
        <${LinkButton} onClick=${() => setDeleting(false)}>Cancel<//>
        <${LinkButton} onClick=${onDelete}>Delete<//>`}>
        <p>Anything already on your shopping list stays there.</p>
      <//>`}`;
}

/** Shows the marked ingredients, all unticked, so any that have run out can be added too. */
function Staples({ staples, always, onClose, onAdd }) {
  const [ticked, setTicked] = useState([]);
  const total = always + ticked.length;
  return html`
    <${Dialog} title="Need any of these?" onClose=${onClose} buttons=${html`
      <${LinkButton} onClick=${onClose}>Cancel<//>
      <${LinkButton} disabled=${!total} onClick=${() => onAdd(ticked)}>Add ${count(total, 'item')}<//>`}>
      <p class="small soft">Tick any cupboard staples you've run out of.</p>
      <div>${staples.map(staple => html`
        <label class="check">
          <input type="checkbox" checked=${ticked.includes(staple)} onChange=${() =>
            setTicked(ticked.includes(staple) ? ticked.filter(s => s !== staple) : [...ticked, staple])} />
          <span class="grow wrap">${staple.name}</span><span class="soft">${showQuantity(staple.quantity)}</span>
        </label>`)}</div>
    <//>`;
}

function Editor({ draft: start, atSteps, onClose, onSave }) {
  const [draft, setDraft] = useState(() => (atSteps && !start.steps.length ? { ...start, steps: [''] } : start));
  const first = useRef(draft);
  const [discarding, setDiscarding] = useState(false);
  const steps = useRef();
  const scroll = useRef();
  const { ingredients } = draft;

  const update = changes => {
    const next = { ...draft, ...changes };
    keep(next);
    setDraft(next);
  };
  const replace = (list, index, value) => list.map((entry, i) => (i === index ? value : entry));
  const without = (list, index) => list.filter((_, i) => i !== index);

  useEffect(() => { if (atSteps) steps.current.scrollIntoView(); }, []);

  // Goes to a box that has just been added. iPhones only open the keyboard if this happens straight after the tap,
  // which useEffect is too late for.
  const [focus, setFocus] = useState(null);
  useLayoutEffect(() => { if (focus) scroll.current.querySelector(focus.at)?.focus(); }, [focus]);

  // Rows are one line each until they're tapped, so a long recipe is easy to look over.
  const [open, setOpen] = useState(() => new Set(ingredients.length === 1 && !ingredients[0].name ? ['i0'] : []));
  const opened = key => setOpen(new Set([...open, key]));
  /** Keeps the right rows open when one goes, or two swap. */
  const reopen = (kind, to) => setOpen(new Set([...open].map(key => {
    if (key[0] !== kind) return key;
    const next = to(Number(key.slice(1)));
    return next == null ? null : kind + next;
  }).filter(Boolean)));
  const gone = index => i => (i === index ? null : i > index ? i - 1 : i);

  const [scanning, setScanning] = useState(null); // 'ingredients' or 'steps'
  const [photo, setPhoto] = useState(null);
  const [readFrom, setReadFrom] = useState(null);
  const { checking } = draft; // what was read, kept with the draft while it's put right
  const addChecked = text => {
    const written = draft.steps.filter(step => step.trim());
    if (checking.what === 'ingredients') {
      const found = ingredientsFrom(text);
      // What's to be chopped and so on isn't on the shopping list, so it's kept as a step.
      const jobs = preparation(found);
      update({
        checking: undefined, steps: jobs ? [jobs, ...written] : written,
        ingredients: [...ingredients.filter(i => i.name.trim() || i.quantity.trim()),
          ...found.map(({ name, amount }) => ({ name, quantity: amount, staple: false }))],
      });
      scroll.current.scrollTop = 0;
    } else {
      update({ checking: undefined, steps: [...written, ...stepsFrom(text)] });
      requestAnimationFrame(() => steps.current?.scrollIntoView());
    }
    setOpen(new Set());
    setScanning(null);
  };

  const ready = draft.name.trim() && ingredients.some(i => i.name.trim());
  // hasDraft() covers one restored after the app was closed, which has no earlier version to compare with.
  const close = () => (draft !== first.current || hasDraft() ? setDiscarding(true) : onClose());

  return html`
    <div class="screen">
      <header class="title-bar">
        <${IconButton} name="close" label="Close without saving" onClick=${close} />
        <h2 class="grow">${draft.id ? 'Edit recipe' : 'New recipe'}</h2>
        <button type="button" class="button main" style=${{ minHeight: '42px' }} disabled=${!ready} onClick=${() => onSave(draft)}>Save</button>
      </header>
      <div class="scroll" ref=${scroll}>
        <label class="field"><span>Recipe name</span>
          <input type="text" value=${draft.name} onInput=${e => update({ name: e.target.value })} maxlength="200" /></label>
        <p class="small soft" style=${{ padding: '12px 2px' }}>
          Mark anything you usually have in, like salt or oil, as a cupboard staple.
          It's left off your list unless you ask for it.</p>
        ${ingredients.some((row, i) => row.name.trim() && !open.has(`i${i}`)) && html`
          <p class="line-head small soft"><span class="grow">Tap one to change it</span><span>Staple</span></p>`}
        ${ingredients.map((row, i) => {
          const set = changes => update({ ingredients: replace(ingredients, i, { ...row, ...changes }) });
          if (row.name.trim() && !open.has(`i${i}`)) {
            return html`
              <div class="card line-card">
                <button type="button" class="open" onClick=${() => opened(`i${i}`)}>
                  <span class="grow wrap">${row.name}</span><span class="soft">${row.quantity}</span></button>
                <input type="checkbox" aria-label=${`${row.name} is a cupboard staple`} checked=${row.staple}
                  onChange=${e => set({ staple: e.target.checked })} />
              </div>`;
          }
          return html`
            <div class="edit-card" data-row=${`i${i}`}>
              <div class="fields">
                <label class="field"><span>Ingredient</span>
                  <input type="text" class="ingredient" value=${row.name}
                    onInput=${e => { set({ name: e.target.value }); opened(`i${i}`); }} maxlength="200" /></label>
                <label class="field"><span>Amount</span>
                  <input type="text" value=${row.quantity} onInput=${e => set({ quantity: e.target.value })} maxlength="100" /></label>
              </div>
              <div class="row" style=${{ marginTop: '4px' }}>
                <label class="check"><input type="checkbox" checked=${row.staple} onChange=${e => set({ staple: e.target.checked })} />
                  Cupboard staple</label>
                <${IconButton} name="delete" label=${`Remove ${row.name || 'ingredient'}`}
                  onClick=${() => { update({ ingredients: without(ingredients, i) }); reopen('i', gone(i)); }} />
              </div>
            </div>`;
        })}
        <${LinkButton} icon="add" onClick=${() => {
          update({ ingredients: [...ingredients, blank()] });
          opened(`i${ingredients.length}`);
          setFocus({ at: `[data-row=i${ingredients.length}] .ingredient` });
        }}>Add ingredient<//>
        <${LinkButton} icon="camera" onClick=${() => setScanning('ingredients')}>Scan ingredients<//>
        <h2 class="group-title" ref=${steps}>Steps</h2>
        ${draft.steps.map((step, i) => step.trim() && !open.has(`s${i}`) ? html`
          <div class="card line-card step"><button type="button" class="open" onClick=${() => opened(`s${i}`)}>
            <b>${i + 1}</b><span class="grow wrap">${step}</span></button></div>` : html`
          <div class="edit-card row">
            <label class="field grow"><span>Step ${i + 1}</span>
              <textarea rows="3" class=${`step-${i}`} value=${step} maxlength="5000"
                onInput=${e => { update({ steps: replace(draft.steps, i, e.target.value) }); opened(`s${i}`); }}></textarea></label>
            <div>
              ${i > 0 && html`<${IconButton} name="up" label=${`Move step ${i + 1} up`} onClick=${() => {
                const moved = without(draft.steps, i);
                moved.splice(i - 1, 0, step);
                update({ steps: moved });
                reopen('s', n => (n === i ? i - 1 : n === i - 1 ? i : n));
              }} />`}
              <${IconButton} name="delete" label=${`Remove step ${i + 1}`} onClick=${() => {
                update({ steps: without(draft.steps, i) });
                reopen('s', gone(i));
              }} />
            </div>
          </div>`)}
        <${LinkButton} icon="add" onClick=${() => {
          update({ steps: [...draft.steps, ''] });
          opened(`s${draft.steps.length}`);
          setFocus({ at: `.step-${draft.steps.length}` });
        }}>Add step<//>
        <${LinkButton} icon="camera" onClick=${() => setScanning('steps')}>Scan steps<//>
      </div>
    </div>
    ${scanning && !checking && html`<${Scan} what=${scanning} photo=${photo} onPhoto=${setPhoto} onClose=${() => setScanning(null)}
      onType=${() => { setReadFrom(null); update({ checking: { what: scanning, text: '' } }); }}
      onRead=${(text, part) => { setReadFrom(part); update({ checking: { what: scanning, text } }); }} />`}
    ${checking && html`<${Check} ...${checking} photo=${readFrom} onDone=${addChecked}
      onText=${text => update({ checking: { ...checking, text } })}
      onBack=${() => { setScanning(checking.what); update({ checking: undefined }); }} />`}
    ${discarding && html`
      <${Dialog} title="Discard changes?" onClose=${() => setDiscarding(false)} buttons=${html`
        <${LinkButton} onClick=${() => setDiscarding(false)}>Keep editing<//>
        <${LinkButton} onClick=${onClose}>Discard<//>`}>
        <p>What you've typed won't be saved.</p>
      <//>`}`;
}

/**
 * What someone sees when they open a recipe link. On an iPhone, links open in Safari, which can't
 * reach the recipes saved in the Home Screen app, so there it offers to copy the link across.
 */
export function SharedRecipe({ recipe, link, copyAcross, say, onAdd, onClose }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      say('Copied. Now open Shopping List from your Home Screen');
    } catch {
      say("Couldn't copy it. Copy the link from the message instead");
    }
  };
  return html`
    <div class="screen">
      <header class="title-bar">
        <${IconButton} name="close" label="Close" onClick=${onClose} />
        <h2 class="grow">Shared recipe</h2>
      </header>
      <div class="scroll" style=${{ padding: '4px 20px 20px' }}>
        <h1 class="wrap">${recipe.name}</h1>
        <${Contents} ...${recipe} />
      </div>
      <div class="bottom">
        ${copyAcross ? html`
          <p class="small">Got Shopping List on your Home Screen? Copy this recipe, open the app, then go to
            <b> Recipes</b> and tap <b>Add shared</b>.</p>
          <button type="button" class="button main" onClick=${copy}>Copy recipe</button>
          <button type="button" class="button outline" onClick=${onAdd}>Add it here in Safari instead</button>` : html`
          <button type="button" class="button main" onClick=${onAdd}>Add to my recipes</button>`}
      </div>
    </div>`;
}
