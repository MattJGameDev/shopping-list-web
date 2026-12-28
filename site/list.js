import { html, useEffect, useRef, useState } from './vendor/preact-htm.js';
import { SECTIONS } from './foods.js';
import { parseEntry, parseQuantity, sectionIndex, showQuantity } from './core.js';
import { count, Dialog, Empty, Icon, IconButton, LinkButton } from './ui.js';

export function ListScreen({ store, say, lookUp, tip }) {
  const { items, shopping } = store.state;
  const [editing, setEditing] = useState(null);
  const [finishing, setFinishing] = useState(false);
  const [added, setAdded] = useState(null);
  const ticked = items.filter(item => item.ticked).length;

  useEffect(() => {
    if (added) document.getElementById(`item-${added.id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [added]);

  const sections = SECTIONS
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
      <header class="top">
        <div class="top-row">
          <h1 class="grow">${shopping ? 'Shopping' : 'Shopping list'}</h1>
          ${shopping && html`<${LinkButton} onClick=${() => store.setShopping(false)}>Edit list<//>`}
        </div>
        <p class="soft">${!items.length ? 'Nothing on it yet'
          : shopping ? `${ticked} of ${items.length} in the trolley` : count(items.length, 'item')}</p>
        ${shopping && items.length > 0 && html`
          <div class="progress"><div style=${{ width: `${ticked / items.length * 100}%` }}></div></div>`}
      </header>
      ${tip}
      ${!items.length ? html`
        <${Empty} title="Your list is empty">
          Type an item below, like “milk” or “500g beef mince”, or add one of your recipes.
        <//>` : html`
        <div class="scroll">
          ${sections.map(section => html`
            <section key=${section.id}>
              <div class="section">
                <span class="dot" style=${{ background: section.color }}></span>
                <h2 class="grow">${section.label}</h2>
                ${shopping && html`<span class="soft small">
                  ${section.items.filter(item => item.ticked).length}/${section.items.length}</span>`}
              </div>
              ${section.items.map(item => html`
                <${ItemRow} key=${item.id} item=${item} shopping=${shopping} onToggle=${() => store.toggle(item.id)}
                  onEdit=${() => setEditing(item)} onRemove=${() => remove(item)} />`)}
            </section>`)}
        </div>`}
      <div class="bottom">
        <${AddBox} onAdd=${text => {
          const { name, quantity } = parseEntry(text);
          setAdded({ id: store.add(name, quantity) });
          lookUp();
        }} />
        ${items.length > 0 && html`
          <button type="button" class="button main" onClick=${() => (shopping ? setFinishing(true) : store.setShopping(true))}>
            ${shopping ? 'Finish shop' : 'Save list and start shopping'}
          </button>`}
      </div>
    </div>
    ${editing && html`<${EditItem} item=${editing} onClose=${() => setEditing(null)} onSave=${changes => {
      store.edit(editing.id, changes);
      setEditing(null);
      lookUp();
    }} />`}
    ${finishing && html`<${Finish} unticked=${items.length - ticked} onClose=${() => setFinishing(false)}
      onFinish=${keep => { setFinishing(false); store.finishShop(keep); }} />`}`;
}

function ItemRow({ item, shopping, onToggle, onEdit, onRemove }) {
  const words = html`
    <span class=${`grow wrap ${item.ticked ? 'ticked' : ''}`}>${item.name}</span>
    <span class=${`soft ${item.ticked ? 'ticked' : ''}`}>${showQuantity(item.quantity)}</span>`;
  return html`
    <div class="card item" id=${`item-${item.id}`}>
      ${shopping ? html`
        <label class="item-main"><input type="checkbox" checked=${item.ticked} onChange=${onToggle} />${words}</label>` : html`
        <button type="button" class="item-main" onClick=${onEdit}>${words}</button>
        <${IconButton} name="close" label=${`Remove ${item.name}`} onClick=${onRemove} />`}
    </div>`;
}

function AddBox({ onAdd }) {
  const [text, setText] = useState('');
  const box = useRef();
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

function Finish({ unticked, onClose, onFinish }) {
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
    <//>`;
}
