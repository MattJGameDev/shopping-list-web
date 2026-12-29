import { html, useEffect, useLayoutEffect, useRef, useState } from './vendor/preact-htm.js';
import { SECTIONS } from './foods.js';
import { breakdown, parseEntry, parseQuantity, sectionIndex, showQuantity } from './core.js';
import { count, Dialog, Empty, Icon, IconButton, LinkButton } from './ui.js';

export function ListScreen({ store, sync, say, lookUp, tip, onSharing }) {
  const { items, shopping, byAdded } = store.state;
  const [editing, setEditing] = useState(null);
  const [finishing, setFinishing] = useState(false);
  const [added, setAdded] = useState(null);
  const [adding, setAdding] = useState(false); // the add box is open, mid-shop
  const ticked = items.filter(item => item.ticked).length;

  useEffect(() => {
    if (added) document.getElementById(`item-${added.id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [added]);

  // Sorted by order added, it's one group with no heading.
  const groups = byAdded ? [{ id: 'all', items: [...items].sort((a, b) => a.id - b.id) }] : SECTIONS
    .map((section, i) => ({
      ...section,
      items: items.filter(item => sectionIndex(item.section) === i)
        .sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id),
    }))
    .filter(section => section.items.length);

  const remove = item => {
    store.deleteItem(item.id);
    say(`${item.name} removed`, () => store.restoreItem(item));
  };

  return html`
    <div class="screen">
      ${shopping ? html`
        <header class="title-bar shopping-bar">
          <${IconButton} name="back" label="Back to editing the list"
            onClick=${() => { setAdding(false); store.setShopping(false); }} />
          <span class="grow soft">${ticked} of ${items.length}</span>
          <${IconButton} name="sort" label=${byAdded ? 'Sort by department' : 'Sort by order added'}
            onClick=${() => store.setByAdded(!byAdded)} />
          <${IconButton} name=${adding ? 'close' : 'add'} label=${adding ? 'Close the add box' : 'Add something'}
            onClick=${() => setAdding(!adding)} />
          <button type="button" class="button main" onClick=${() => setFinishing(true)}>Finish</button>
        </header>` : html`
        <header class="top">
          <div class="top-row">
            <h1 class="grow">Shopping list</h1>
            ${sync.available && html`<${IconButton} name="people" label="Share this list" onClick=${onSharing} />`}
          </div>
          <p class="soft">${items.length ? count(items.length, 'item') : 'Nothing on it yet'}
            ${sync.status && ` · ${['ok', 'checking'].includes(sync.status) ? 'Shared' : sync.status === 'waiting' ? 'Shared, waiting for signal' : 'Sharing has a problem'}`}</p>
          ${items.length > 0 && html`
            <div class="row" style=${{ marginTop: '10px' }}>
              <button type="button" class="chip" aria-pressed=${!byAdded} onClick=${() => store.setByAdded(false)}>By department</button>
              <button type="button" class="chip" aria-pressed=${byAdded} onClick=${() => store.setByAdded(true)}>Order added</button>
            </div>`}
        </header>
        ${tip}`}
      ${!items.length ? html`
        <${Empty} title="Your list is empty">
          ${shopping ? 'Tap + to add something, or Finish to end the shop.'
            : 'Type an item below, like “milk” or “500g beef mince”, or add one of your recipes.'}
        <//>` : html`
        <div class="scroll" key=${shopping ? 'shop' : 'edit'}>
          ${groups.map(section => html`
            <section key=${section.id}>
              ${section.label && html`<div class="section">
                <span class="dot" style=${{ background: section.color }}></span>
                <h2 class="grow">${section.label}</h2>
                ${shopping && html`<span class="soft small">
                  ${section.items.filter(item => item.ticked).length}/${section.items.length}</span>`}
              </div>`}
              ${section.items.map(item => html`
                <${ItemRow} key=${item.id} item=${item} shopping=${shopping} onToggle=${() => store.toggle(item.id)}
                  onEdit=${() => setEditing(item)} onRemove=${() => remove(item)} />`)}
            </section>`)}
        </div>`}
      ${(!shopping || adding) && html`<div class="bottom">
        <${AddBox} key=${shopping} focus=${shopping} onAdd=${text => {
          const { name, quantity } = parseEntry(text);
          setAdded({ id: store.add(name, quantity) });
          lookUp();
        }} />
        ${items.length > 0 && !shopping && html`
          <button type="button" class="button main" onClick=${() => { setAdding(false); store.setShopping(true); }}>
            Save list and start shopping
          </button>`}
      </div>`}
    </div>
    ${editing && html`<${EditItem} item=${editing} onClose=${() => setEditing(null)} onSave=${changes => {
      store.edit(editing.id, changes, editing);
      setEditing(null);
      lookUp();
    }} />`}
    ${finishing && html`<${Finish} shared=${store.state.sync} unticked=${items.length - ticked} onClose=${() => setFinishing(false)}
      onFinish=${keep => { setFinishing(false); setAdding(false); store.finishShop(keep); }} />`}`;
}

function ItemRow({ item, shopping, onToggle, onEdit, onRemove }) {
  const words = html`
    <span class="grow wrap"><span class=${item.ticked ? 'ticked' : ''}>${item.name}</span>
      ${breakdown(item.parts) && html`<span class="parts">${breakdown(item.parts)}</span>`}</span>
    <span class=${`soft ${item.ticked ? 'ticked' : ''}`}>${showQuantity(item.quantity)}</span>`;
  return html`
    <div class=${`card item ${shopping ? 'big' : ''}`} id=${`item-${item.id}`}>
      ${shopping ? html`
        <label class="item-main"><input type="checkbox" checked=${item.ticked} onChange=${onToggle} />${words}</label>` : html`
        <button type="button" class="item-main" onClick=${onEdit}>${words}</button>
        <${IconButton} name="close" label=${`Remove ${item.name}`} onClick=${onRemove} />`}
    </div>`;
}

function AddBox({ onAdd, focus }) {
  const [text, setText] = useState('');
  const box = useRef();
  useLayoutEffect(() => { if (focus) box.current.focus(); }, []);
  const submit = event => {
    event.preventDefault();
    if (!text.trim()) return;
    onAdd(text);
    setText('');
    box.current.focus(); // keeps the keyboard up, ready for the next item
  };
  return html`
    <form class="row" onSubmit=${submit}>
      <input type="text" ref=${box} value=${text} onInput=${e => setText(e.target.value)} placeholder="Add an item"
        aria-label="Add an item" enterkeyhint="done" autocomplete="off" maxlength="200" />
      <button class="button main" aria-label="Add to list" disabled=${!text.trim()} style=${{ borderRadius: '12px', padding: '0 14px' }}
        onPointerDown=${e => e.preventDefault()}>
        <${Icon} name="add" />
      </button>
    </form>`;
}

function EditItem({ item, onClose, onSave }) {
  const [name, setName] = useState(item.name);
  const [quantity, setQuantity] = useState(showQuantity(item.quantity));
  const [section, setSection] = useState(SECTIONS[sectionIndex(item.section)].id);
  return html`
    <${Dialog} title="Edit item" onClose=${onClose} buttons=${html`
      <${LinkButton} onClick=${onClose}>Cancel<//>
      <${LinkButton} disabled=${!name.trim()}
        onClick=${() => onSave({ name, quantity: parseQuantity(quantity), section })}>Save<//>`}>
      <label class="field"><span>Item</span>
        <input type="text" value=${name} onInput=${e => setName(e.target.value)} maxlength="200" /></label>
      <label class="field"><span>Amount (optional)</span>
        <input type="text" value=${quantity} onInput=${e => setQuantity(e.target.value)} maxlength="100" /></label>
      <label class="field"><span>Section</span>
        <select value=${section} onChange=${e => setSection(e.target.value)}>
          ${SECTIONS.map(s => html`<option value=${s.id} selected=${s.id === section}>${s.label}</option>`)}
        </select></label>
      ${section !== item.section && html`<p class="small soft">It'll go here next time too.</p>`}
    <//>`;
}

function Finish({ shared, unticked, onClose, onFinish }) {
  const things = count(unticked, 'item');
  return html`
    <${Dialog} title="Finish shop?" stack onClose=${onClose} buttons=${html`
      ${unticked ? html`
        <${LinkButton} onClick=${() => onFinish(true)}>Keep ${things}<//>
        <${LinkButton} onClick=${() => onFinish(false)}>Clear everything<//>` : html`
        <${LinkButton} onClick=${() => onFinish(false)}>Finish shop<//>`}
      <${LinkButton} onClick=${onClose}>Not yet<//>`}>
      <p>${unticked ? `You didn't tick ${things}. Keep ${unticked === 1 ? 'it' : 'them'} for your next list?`
        : "Everything's ticked off. This clears the list, ready for the next one."}</p>
      ${shared && html`<p class="small soft">You're sharing this list, so it'll be finished on every phone.</p>`}
    <//>`;
}
