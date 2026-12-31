// Reads recipes from photos. Safari can't read words in pictures itself, so this uses Tesseract, which is part of
// the app: photos never leave the phone. It's large, so it's only fetched the first time it's needed (see sw.js).
import { html, useEffect, useLayoutEffect, useRef, useState } from './vendor/preact-htm.js';
import { ingredientsIn, line, linesOf, stepsIn } from './reader.js';
import { Dialog, IconButton, LinkButton } from './ui.js';

const file = name => new URL(`./vendor/tesseract/${name}`, import.meta.url).href;

function canvasOf(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

/** Opens a photo the right way up, no bigger than iPhones allow a canvas to be. */
async function openPhoto(blob) {
  const image = new Image();
  image.src = URL.createObjectURL(blob);
  try {
    await image.decode();
    const scale = Math.min(1, 3600 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = canvasOf(image.naturalWidth * scale, image.naturalHeight * scale);
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(image.src);
  }
}

function turned(photo) {
  const canvas = canvasOf(photo.height, photo.width);
  const context = canvas.getContext('2d');
  context.translate(canvas.width, 0);
  context.rotate(Math.PI / 2);
  context.drawImage(photo, 0, 0);
  return canvas;
}

function partOf(photo, { left, top, right, bottom }) {
  const canvas = canvasOf((right - left) * photo.width, (bottom - top) * photo.height);
  canvas.getContext('2d').drawImage(photo, -left * photo.width, -top * photo.height);
  return canvas;
}

/** Makes the page white and the print black, however unevenly it was lit. This matters more than anything else. */
function cleaned(part) {
  const scale = Math.min(1.6, 2400 / Math.max(part.width, part.height));
  const canvas = canvasOf(part.width * scale, part.height * scale);
  const { width, height } = canvas;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.imageSmoothingQuality = 'high';
  context.drawImage(part, 0, 0, width, height);
  const picture = context.getImageData(0, 0, width, height);
  const { data } = picture;
  const grey = new Uint8Array(width * height);
  for (let i = 0; i < grey.length; i++) grey[i] = data[i * 4] * 0.3 + data[i * 4 + 1] * 0.59 + data[i * 4 + 2] * 0.11;

  // How bright the paper is in each small square, ignoring the print on it, then smoothed out.
  const cell = 12;
  const across = Math.ceil(width / cell);
  const down = Math.ceil(height / cell);
  let paper = new Float32Array(across * down);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = Math.floor(y / cell) * across + Math.floor(x / cell);
      if (grey[y * width + x] > paper[at]) paper[at] = grey[y * width + x];
    }
  }
  const around = combine => {
    const next = new Float32Array(paper.length);
    for (let y = 0; y < down; y++) {
      for (let x = 0; x < across; x++) {
        const near = [];
        for (let v = Math.max(0, y - 1); v <= Math.min(down - 1, y + 1); v++) {
          for (let u = Math.max(0, x - 1); u <= Math.min(across - 1, x + 1); u++) near.push(paper[v * across + u]);
        }
        next[y * across + x] = combine(near);
      }
    }
    paper = next;
  };
  const mean = near => near.reduce((a, b) => a + b, 0) / near.length;
  around(near => Math.max(...near));
  around(mean);
  around(mean);

  for (let y = 0; y < height; y++) {
    const v = Math.min(down - 1, Math.max(0, y / cell - 0.5));
    const v0 = Math.floor(v);
    const v1 = Math.min(down - 1, v0 + 1);
    for (let x = 0; x < width; x++) {
      const u = Math.min(across - 1, Math.max(0, x / cell - 0.5));
      const u0 = Math.floor(u);
      const u1 = Math.min(across - 1, u0 + 1);
      const upper = paper[v0 * across + u0] * (1 - u + u0) + paper[v0 * across + u1] * (u - u0);
      const under = paper[v1 * across + u0] * (1 - u + u0) + paper[v1 * across + u1] * (u - u0);
      const white = Math.max(1, upper * (1 - v + v0) + under * (v - v0));
      const i = y * width + x;
      const shade = Math.max(0, Math.min(1, (grey[i] / white - 0.35) / 0.55)) * 255;
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = shade;
      data[i * 4 + 3] = 255;
    }
  }
  context.putImageData(picture, 0, 0);
  return canvas;
}

/** The lines of words in part of a photo. Put away afterwards, because it takes a lot of memory. */
async function readWords(part, what, onProgress) {
  const { default: tesseract } = await import('./vendor/tesseract/tesseract.esm.min.js');
  let fail;
  const failed = new Promise((_, reject) => { fail = reject; });
  failed.catch(() => {});
  const starting = tesseract.createWorker('eng', tesseract.OEM.LSTM_ONLY, {
    workerPath: file('worker.min.js'), corePath: file('tesseract-core-simd-lstm.wasm.js'), langPath: file('').replace(/\/$/, ''),
    workerBlobURL: false, cacheMethod: 'none', errorHandler: fail,
    logger: ({ status, progress }) => { if (status === 'recognizing text') onProgress(progress); },
  });
  const worker = await Promise.race([starting, failed]);
  try {
    await worker.setParameters({ tessedit_pageseg_mode: what === 'steps' ? tesseract.PSM.AUTO : tesseract.PSM.SINGLE_BLOCK });
    const { data } = await Promise.race([worker.recognize(cleaned(part), {}, { blocks: true, text: false }), failed]);
    return (data.blocks ?? []).flatMap(block => block.paragraphs).flatMap(paragraph => paragraph.lines).flatMap(({ words }) => {
      // Lines that make no sense are bits of pictures. In the others, a doubtful word is kept, because one that's
      // garbled gets noticed when it's checked, but one that's missing might not.
      const real = words.filter(word => word.text.trim());
      const sure = real.filter(word => word.confidence > 50).reduce((sum, word) => sum + word.text.length, 0);
      if (sure < real.reduce((sum, word) => sum + word.text.length, 0) * 0.4) return [];
      return [line(real.map(({ text, bbox }) => ({ text, left: bbox.x0, top: bbox.y0, right: bbox.x1, bottom: bbox.y1 })))];
    });
  } finally {
    worker.terminate();
  }
}

const textOf = (what, found) => found.join(what === 'steps' ? '\n\n' : '\n');

/**
 * Takes or chooses a photo, has the part with `what` on it marked out, and reads the words there. `photo` is kept
 * between scans, so the steps can come from the same one as the ingredients.
 */
export function Scan({ what, photo, onPhoto, onClose, onRead, onType }) {
  const [choosing, setChoosing] = useState(true);
  const [area, setArea] = useState({ left: 0.05, top: 0.05, right: 0.95, bottom: 0.95 });
  const [busy, setBusy] = useState(null);
  const [problem, setProblem] = useState(null);
  const [portions, setPortions] = useState(null);
  const picker = useRef();
  const open = useRef(true);
  useEffect(() => () => { open.current = false; }, []);

  const choose = async event => {
    const [chosen] = event.target.files;
    event.target.value = ''; // so the same one can be chosen again
    if (!chosen) return;
    setProblem(null);
    setBusy('Opening…');
    try {
      const opened = await openPhoto(chosen);
      if (!open.current) return;
      onPhoto(opened);
      setArea({ left: 0.05, top: 0.05, right: 0.95, bottom: 0.95 });
      setChoosing(false);
    } catch {
      setProblem("That photo couldn't be opened. Try another.");
    }
    setBusy(null);
  };

  const read = async () => {
    setProblem(null);
    setBusy('Getting ready…');
    const part = partOf(photo, area);
    let lines;
    try {
      lines = await readWords(part, what, progress => { if (open.current) setBusy(`Reading… ${Math.round(progress * 100)}%`); });
    } catch {
      if (!open.current) return;
      setBusy(null);
      setProblem(navigator.onLine ? "The reader couldn't be started. Try again, or paste the words in instead."
        : 'The first scan needs a signal, to fetch the part of the app that reads photos.');
      return;
    }
    if (!open.current) return;
    setBusy(null);
    if (!lines.length) return setProblem("Couldn't find any words there. Try a closer or sharper photo.");
    const { portions: labels, lists } = what === 'steps' ? { portions: [], lists: [stepsIn(lines)] } : ingredientsIn(lines);
    if (!lists[0].length) return setProblem(`Couldn't find any ${what} there. Check the box is round them and the photo is the right way up.`);
    if (labels.length) setPortions({ labels, lists, part }); else onRead(textOf(what, lists[0]), part);
  };

  return html`
    <div class="cover" role="dialog" aria-label=${`Scan ${what}`}>
      <header class="title-bar">
        <${IconButton} name="close" label="Close without scanning" onClick=${onClose} />
        <h2 class="grow">Scan ${what}</h2>
        ${!choosing && !busy && html`<${IconButton} name="turn" label="Turn the photo" onClick=${() => {
          onPhoto(turned(photo));
          setArea({ left: 0.05, top: 0.05, right: 0.95, bottom: 0.95 });
        }} />`}
      </header>
      <input type="file" accept="image/*" hidden ref=${picker} onChange=${choose} aria-label="Photo of the recipe" />
      ${choosing ? html`
        <div class="choices">
          <p>Hold the page as flat as you can, in good light, and fill the photo with the ${what}.</p>
          ${photo && html`<button type="button" class="button main" onClick=${() => setChoosing(false)}>Use the same photo</button>`}
          <button type="button" class=${`button ${photo ? 'outline' : 'main'}`} disabled=${busy} onClick=${() => picker.current.click()}>
            ${busy ?? 'Take or choose a photo'}</button>
          <button type="button" class="button outline" onClick=${onType}>Paste or type it instead</button>
          ${problem && html`<p class="problem" role="alert">${problem}</p>`}
        </div>` : html`
        <p class=${`small ${problem ? 'problem' : 'soft'}`} role="status" style=${{ padding: '4px 20px 10px' }}>
          ${problem ?? `Drag the corners so the box has just the ${what} in it.`}</p>
        <${Marker} photo=${photo} area=${area} onChange=${busy ? null : setArea} />
        <div class="cover-buttons row">
          <button type="button" class="button outline" disabled=${busy} onClick=${() => { setProblem(null); setChoosing(true); }}>Other photo</button>
          <button type="button" class="button main grow" disabled=${busy} onClick=${read}>${busy ?? `Read the ${what}`}</button>
        </div>`}
      ${portions && html`
        <${Dialog} title="Which amounts?" stack onClose=${() => setPortions(null)} buttons=${html`
          ${portions.labels.map((label, i) => html`
            <${LinkButton} onClick=${() => onRead(textOf(what, portions.lists[i]), portions.part)}>
              ${label.replace(/^(\d)P$/, '$1 people')}<//>`)}
          <${LinkButton} onClick=${() => setPortions(null)}>Cancel<//>`}>
          <p>The recipe gives amounts for different numbers of people.</p>
        <//>`}
    </div>`;
}

/** The photo, with a box on it. Dragging near an edge or corner moves that; dragging inside moves the box. */
function Marker({ photo, area, onChange }) {
  const space = useRef();
  const picture = useRef();
  const drag = useRef(null);
  const [size, setSize] = useState(null);

  useLayoutEffect(() => {
    picture.current.prepend(photo);
    const fit = () => {
      const { clientWidth, clientHeight } = space.current;
      const scale = Math.min(clientWidth / photo.width, clientHeight / photo.height);
      setSize({ width: photo.width * scale, height: photo.height * scale });
    };
    fit();
    addEventListener('resize', fit);
    return () => { removeEventListener('resize', fit); photo.remove(); };
  }, [photo]);

  const start = event => {
    if (!onChange || drag.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const box = picture.current.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    // The nearer edge of each pair, if it's in reach.
    const off = { left: Math.abs(x - area.left * box.width), right: Math.abs(x - area.right * box.width),
      top: Math.abs(y - area.top * box.height), bottom: Math.abs(y - area.bottom * box.height) };
    const edges = [off.left <= off.right ? 'left' : 'right', off.top <= off.bottom ? 'top' : 'bottom'].filter(edge => off[edge] < 36);
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, area, edges };
  };
  const move = event => {
    const from = drag.current;
    if (from?.id !== event.pointerId || !onChange) return;
    const by = { x: (event.clientX - from.x) / size.width, y: (event.clientY - from.y) / size.height };
    const within = (value, least, most) => Math.min(most, Math.max(least, value));
    const next = { ...from.area };
    if (from.edges.length) {
      for (const edge of from.edges) {
        const change = edge === 'left' || edge === 'right' ? by.x : by.y;
        if (edge === 'left') next.left = within(next.left + change, 0, next.right - 0.05);
        if (edge === 'right') next.right = within(next.right + change, next.left + 0.05, 1);
        if (edge === 'top') next.top = within(next.top + change, 0, next.bottom - 0.05);
        if (edge === 'bottom') next.bottom = within(next.bottom + change, next.top + 0.05, 1);
      }
    } else {
      const x = within(by.x, -next.left, 1 - next.right);
      const y = within(by.y, -next.top, 1 - next.bottom);
      next.left += x; next.right += x; next.top += y; next.bottom += y;
    }
    onChange(next);
  };
  const stop = event => { if (drag.current?.id === event.pointerId) drag.current = null; };

  const percent = value => `${value * 100}%`;
  return html`
    <div class="marker" ref=${space} onPointerDown=${start} onPointerMove=${move} onPointerUp=${stop} onPointerCancel=${stop}>
      <div class="picture" ref=${picture} style=${size && { width: `${size.width}px`, height: `${size.height}px` }}>
        <div class="box" style=${{ left: percent(area.left), top: percent(area.top), width: percent(area.right - area.left), height: percent(area.bottom - area.top) }}>
          <i></i><i></i><i></i><i></i>
        </div>
      </div>
    </div>`;
}

/** What was read, as plain text to put right, with the part of the photo it came from above to compare with. */
export function Check({ what, photo, text, onText, onBack, onDone }) {
  const [showPhoto, setShowPhoto] = useState(true);
  const [leaving, setLeaving] = useState(false);
  const first = useRef(text);
  const typing = !first.current; // started empty, to paste or type into

  const paste = event => {
    if (text.trim()) return;
    const lines = linesOf(event.clipboardData?.getData('text/plain') ?? '');
    const found = what === 'steps' ? stepsIn(lines) : ingredientsIn(lines).lists[0];
    if (!found.length) return;
    event.preventDefault();
    onText(textOf(what, found));
  };
  return html`
    <div class="cover" role="dialog" aria-label=${`Check ${what}`}>
      <header class="title-bar">
        <${IconButton} name="back" label="Back to the photo" onClick=${() => (text !== first.current ? setLeaving(true) : onBack())} />
        <h2 class="grow">${typing ? 'Paste' : 'Check'} ${what}</h2>
        <button type="button" class="button main" style=${{ minHeight: '42px' }} disabled=${!text.trim()} onClick=${() => onDone(text)}>Done</button>
      </header>
      ${photo && showPhoto && html`<${ZoomPhoto} photo=${photo} />`}
      <div class="hint row">
        <p class="small soft grow">${what === 'steps' ? 'Leave a blank line between steps.' : 'One ingredient on each line, with the amount first.'}
          ${typing && ' On most iPhones, you can hold your finger on the words in a photo to copy them, then paste them here.'}</p>
        ${photo && html`<${LinkButton} onClick=${() => setShowPhoto(!showPhoto)}>${showPhoto ? 'Hide' : 'Show'} photo<//>`}
      </div>
      <textarea aria-label=${`The ${what}, as text`} value=${text} onInput=${e => onText(e.target.value)} onPaste=${paste}
        placeholder=${what === 'steps' ? 'Heat the oven to 190°C.' : '2 tbsp olive oil'}></textarea>
      ${leaving && html`
        <${Dialog} title="Go back?" onClose=${() => setLeaving(false)} buttons=${html`
          <${LinkButton} onClick=${() => setLeaving(false)}>Keep editing<//>
          <${LinkButton} onClick=${onBack}>Go back<//>`}>
          <p>The changes you've made to this text will be lost.</p>
        <//>`}
    </div>`;
}

/** Starts as wide as the space. Drag to move it and pinch to zoom. */
function ZoomPhoto({ photo }) {
  const space = useRef();
  useLayoutEffect(() => {
    const box = space.current;
    box.append(photo);
    let pinch = null;
    let zoom = 1;
    const apart = ([a, b]) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    const middle = ([a, b]) => {
      const { left, top } = box.getBoundingClientRect();
      return { x: (a.clientX + b.clientX) / 2 - left, y: (a.clientY + b.clientY) / 2 - top };
    };
    const down = event => {
      if (event.touches.length !== 2) return;
      const at = middle(event.touches);
      pinch = { apart: apart(event.touches), zoom, x: (box.scrollLeft + at.x) / zoom, y: (box.scrollTop + at.y) / zoom };
    };
    const move = event => {
      if (!pinch || event.touches.length !== 2) return;
      event.preventDefault(); // or the whole page zooms
      zoom = Math.min(6, Math.max(1, pinch.zoom * apart(event.touches) / pinch.apart));
      photo.style.width = `${zoom * 100}%`;
      // What's under the fingers stays there.
      const at = middle(event.touches);
      box.scrollLeft = pinch.x * zoom - at.x;
      box.scrollTop = pinch.y * zoom - at.y;
    };
    const up = event => { if (event.touches.length < 2) pinch = null; };
    box.addEventListener('touchstart', down, { passive: true });
    box.addEventListener('touchmove', move, { passive: false });
    box.addEventListener('touchend', up);
    box.addEventListener('touchcancel', up);
    return () => photo.remove();
  }, [photo]);
  return html`<div class="zoom" ref=${space} role="img" aria-label="The part of the photo that was read"></div>`;
}
