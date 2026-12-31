import { html, render, useEffect, useRef, useState } from './vendor/preact-htm.js';
import { recipeFromLink, toDay } from './core.js';
import { ExpiryScreen } from './expiry.js';
import { ListScreen } from './list.js';
import { hasDraft, RecipesScreen, SharedRecipe } from './recipes.js';
import { Sharing } from './sharing.js';
import { createStore, openFoodFacts } from './store.js';
import { createSync } from './sync.js';
import { Icon, IconButton } from './ui.js';

const TIP_CLOSED = 'shopping-list-tip-closed';
const store = createStore(localStorage);
let sharingEnded = () => {};
const sync = createSync(store, { onEnded: () => sharingEnded() });

const isIPhone = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); // iPads say they're Macs
const onHomeScreen = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

let sorting = false;
async function lookUp() {
  if (sorting) return;
  sorting = true;
  try { await store.sortUnknown(openFoodFacts); } finally { sorting = false; }
}

const TABS = [['cart', 'List'], ['recipes', 'Recipes'], ['expiry', 'Expiry']];

function App() {
  const [, redraw] = useState(0);
  const [tab, setTab] = useState(() => (hasDraft() ? 1 : 0));
  const [openId, setOpenId] = useState(null);
  const [today, setToday] = useState(() => toDay(new Date()));
  const [toast, setToast] = useState(null);
  const [shared, setShared] = useState(null);
  const [sharing, setSharing] = useState(false);
  const [tipClosed, setTipClosed] = useState(() => localStorage.getItem(TIP_CLOSED) != null);
  const timer = useRef();

  const say = (text, undo) => {
    clearTimeout(timer.current);
    setToast({ text, undo });
    if (!undo) timer.current = setTimeout(() => setToast(null), 5000);
  };

  // Undo waits for a tap anywhere else. Scrolling doesn't count. (Clicks can't be used: iPhones only send them for
  // buttons and links.)
  useEffect(() => {
    if (!toast?.undo) return;
    let from = null;
    const down = event => { from = event.target.closest?.('.toast') ? null : event; };
    const up = event => {
      if (from && Math.hypot(event.clientX - from.clientX, event.clientY - from.clientY) < 10) setToast(null);
      from = null;
    };
    const cancel = () => { from = null; };
    addEventListener('pointerdown', down, true);
    addEventListener('pointerup', up, true);
    addEventListener('pointercancel', cancel, true);
    return () => {
      removeEventListener('pointerdown', down, true);
      removeEventListener('pointerup', up, true);
      removeEventListener('pointercancel', cancel, true);
    };
  }, [toast]);

  useEffect(() => {
    const unsubscribe = store.subscribe(() => redraw(n => n + 1));
    const unwatch = sync.subscribe(() => redraw(n => n + 1));
    const stopSync = sync.start();
    sharingEnded = () => say('Sharing was ended. This phone still has everything');
    const openLink = () => {
      if (!location.hash.startsWith('#recipe=')) return;
      const recipe = recipeFromLink(location.hash);
      if (recipe) setShared({ recipe, link: location.href });
      else say("That recipe link is incomplete. Ask for it to be sent again.");
      history.replaceState(null, '', location.pathname);
    };
    const back = () => {
      if (document.hidden) return;
      setToday(toDay(new Date()));
      lookUp();
    };
    const elsewhere = event => { if (event.key === 'shopping-list') store.reload(); };
    const failed = event => {
      if (/quota|storage/i.test(String(event.error?.name))) say("There's no room left to save that on this phone.");
    };
    openLink();
    lookUp();
    addEventListener('hashchange', openLink);
    document.addEventListener('visibilitychange', back);
    addEventListener('storage', elsewhere);
    addEventListener('error', failed);
    return () => {
      unsubscribe();
      unwatch();
      stopSync();
      removeEventListener('hashchange', openLink);
      document.removeEventListener('visibilitychange', back);
      removeEventListener('storage', elsewhere);
      removeEventListener('error', failed);
    };
  }, []);

  // While shopping, the list has the whole screen to itself.
  const fullScreen = tab === 0 && !shared && store.state.shopping;

  const tip = isIPhone && !onHomeScreen && !tipClosed && html`
    <div class="tip">
      <p class="small grow"><b>Add this to your Home Screen first.</b> Tap Safari's Share button, then
        “Add to Home Screen”. The Home Screen app keeps its own list, separate from this page.</p>
      <${IconButton} name="close" label="Close this tip" onClick=${() => {
        localStorage.setItem(TIP_CLOSED, '1');
        setTipClosed(true);
      }} />
    </div>`;

  // Screens open and close boxes of their own beside themselves. <main> stays put around all that, so the tabs
  // always have a fixed place to go back to after a shop.
  return html`
    <main>${shared ? html`
      <${SharedRecipe} ...${shared} copyAcross=${isIPhone && !onHomeScreen} say=${say} onClose=${() => setShared(null)}
        onAdd=${() => {
          const id = store.saveRecipe(shared.recipe);
          setShared(null);
          setOpenId(id);
          setTab(1);
          say(`${shared.recipe.name} added to your recipes`);
        }} />`
    : tab === 0 ? html`<${ListScreen} store=${store} sync=${sync} onSharing=${() => setSharing(true)} say=${say} lookUp=${lookUp} tip=${tip} />`
    : tab === 1 ? html`<${RecipesScreen} store=${store} say=${say} lookUp=${lookUp} openId=${openId} setOpenId=${setOpenId} />`
    : html`<${ExpiryScreen} store=${store} lookup=${openFoodFacts} say=${say} today=${today}
        onOpenRecipe=${id => { setOpenId(id); setTab(1); }} />`}
    ${sharing && html`<${Sharing} store=${store} sync=${sync} say=${say} onClose=${() => setSharing(false)} />`}</main>
    ${toast && html`
      <div class=${`toast ${fullScreen ? 'low' : ''}`} role="status"><span class="grow wrap">${toast.text}</span>
        ${toast.undo && html`<button type="button" onClick=${() => { toast.undo(); setToast(null); }}>Undo</button>`}</div>`}
    ${!shared && !fullScreen && html`
      <nav class="tabs">${TABS.map(([icon, label], i) => html`
        <button type="button" aria-current=${tab === i ? 'page' : undefined} onClick=${() => { setTab(i); setToast(null); }}>
          <${Icon} name=${icon} />${label}</button>`)}</nav>`}`;
}

/** iPhones slide the keyboard over the page without telling it, so the app shrinks itself to fit above. */
function keepAboveKeyboard() {
  const view = window.visualViewport;
  if (!view) return;
  const fit = () => {
    if (view.scale > 1.01) return; // zoomed in, not typing
    const typing = window.innerHeight - view.height > 120;
    document.documentElement.classList.toggle('typing', typing);
    document.documentElement.style.setProperty('--height', typing ? `${view.height}px` : '100dvh');
    if (typing) window.scrollTo(0, 0);
  };
  view.addEventListener('resize', fit);
  view.addEventListener('scroll', fit);
}

keepAboveKeyboard();
render(html`<${App} />`, document.getElementById('app'));
navigator.storage?.persist?.().catch(() => {}); // asks the browser not to clear the lists to save space
navigator.serviceWorker?.register('sw.js').catch(() => {});
