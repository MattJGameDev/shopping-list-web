// Pieces used by every screen.
import { html, useEffect, useRef } from './vendor/preact-htm.js';

const PATHS = {
  cart: 'M7 18a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm10 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM1 2v2h2l3.6 7.6-1.4 2.4C4.5 15.4 5.500 17 7 17h12v-2H7.400l1.100-2h7.500c.7 0 1.400-.4 1.700-1L21.300 5.500A1 1 0 0 0 20.400 4H5.200l-.9-2z',
  recipes: 'M18 2H6a2 2 0 0 0-2 2v16c0 1.100.9 2 2 2h12a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2zM9 4h2v5l-1-.75L9 9zm9 16H6V4h1v9l3-2.250L13 13V4h5z',
  expiry: 'M19 4h-1V2h-2v2H8V2H6v2H5a2 2 0 0 0-2 2v14c0 1.100.9 2 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm0 16H5V9h14zm-8-9h2v4h-2zm0 5.500h2v2h-2z',
  barcode: 'M2 5h2v14H2zm3.500 0h1v14h-1zM8 5h3v14H8zm4.500 0h1v14h-1zM15 5h2v14h-2zm3.500 0h1v14h-1zM21 5h1.500v14H21z',
  add: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6z',
  close: 'M19 6.410 17.590 5 12 10.590 6.410 5 5 6.410 10.590 12 5 17.590 6.410 19 12 13.410 17.590 19 19 17.590 13.410 12z',
  check: 'M9 16.170 4.830 12l-1.420 1.410L9 19 21 7l-1.410-1.410z',
  back: 'M20 11H7.830l5.590-5.590L12 4l-8 8 8 8 1.410-1.410L7.830 13H20z',
  edit: 'M3 17.250V21h3.750L17.810 9.940l-3.750-3.750zM20.710 7.040a1 1 0 0 0 0-1.410l-2.340-2.340a1 1 0 0 0-1.410 0l-1.830 1.830 3.750 3.750z',
  delete: 'M6 19c0 1.100.9 2 2 2h8a2 2 0 0 0 2-2V7H6zM19 4h-3.500l-1-1h-5l-1 1H5v2h14z',
  turn: 'M15.550 5.550 11 1v3.070C7.060 4.560 4 7.920 4 12s3.050 7.440 7 7.930v-2.020c-2.840-.480-5-2.940-5-5.910s2.160-5.430 5-5.910V10zM19.930 11a7.900 7.900 0 0 0-1.620-3.890l-1.420 1.420c.540.750.880 1.600 1.020 2.470zM13 17.900v2.020a7.920 7.920 0 0 0 3.900-1.610l-1.440-1.440c-.750.540-1.590.890-2.460 1.030zm3.890-2.420 1.420 1.410A7.900 7.900 0 0 0 19.930 13h-2.020a5.900 5.900 0 0 1-1.020 2.480z',
  camera: 'M12 8.800a3.200 3.200 0 1 0 0 6.400 3.200 3.200 0 0 0 0-6.400zM9 2 7.170 4H4a2 2 0 0 0-2 2v12c0 1.100.9 2 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-3.170L15 2zm3 15a5 5 0 1 1 0-10 5 5 0 0 1 0 10z',
  up: 'M7.410 15.410 12 10.830l4.590 4.580L18 14l-6-6-6 6z',
  sort: 'M16 17.010V10h-2v7.010h-3L15 21l4-3.990h-3zM9 3 5 6.990h3V14h2V6.990h3z',
  people: 'M16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm-8 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm0 2c-2.330 0-7 1.170-7 3.500V19h14v-2.500C15 14.170 10.330 13 8 13zm8 0c-.290 0-.620.020-.970.050 1.160.840 1.970 1.970 1.970 3.450V19h6v-2.500c0-2.330-4.670-3.500-7-3.500z',
  share: 'M12 2 7.500 6.500l1.400 1.400L11 5.800V15h2V5.800l2.100 2.100 1.400-1.400zM5 10v10c0 1.100.9 2 2 2h10a2 2 0 0 0 2-2V10h-4v2h2v8H7v-8h2v-2z',
};
export const Icon = ({ name }) => html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d=${PATHS[name]} /></svg>`;

export const IconButton = ({ name, label, onClick }) =>
  html`<button type="button" class="icon" aria-label=${label} onClick=${onClick}><${Icon} name=${name} /></button>`;

export const Empty = ({ title, children }) =>
  html`<div class="empty"><h2>${title}</h2><p class="soft">${children}</p></div>`;

export function Dialog({ title, onClose, buttons, stack, children }) {
  const ref = useRef();
  useEffect(() => { ref.current.showModal(); }, []);
  const outside = event => { if (event.target === ref.current) onClose(); };
  return html`
    <dialog ref=${ref} aria-label=${title} onClick=${outside} onCancel=${e => { e.preventDefault(); onClose(); }}>
      <h2>${title}</h2>
      <div class="dialog-body">${children}</div>
      <div class=${`dialog-buttons ${stack ? 'stack' : ''}`}>${buttons}</div>
    </dialog>`;
}

export const LinkButton = ({ onClick, disabled, icon, children }) => html`
  <button type="button" class="link" disabled=${disabled} onClick=${onClick}>
    ${icon && html`<${Icon} name=${icon} />`}<span>${children}</span>
  </button>`;

export const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
