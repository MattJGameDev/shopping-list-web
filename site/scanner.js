// Reads barcodes from the camera. Safari has no barcode reader of its own, so this uses ZXing, bundled
// with the app: pictures from the camera never leave the phone.
import { html, useEffect, useRef, useState } from './vendor/preact-htm.js';

let reader;
const loadReader = () => reader ??= import('./vendor/zxing-reader.js').then(async zxing => {
  const locateFile = file => new URL(`./vendor/${file}`, import.meta.url).href;
  await zxing.prepareZXingModule({ overrides: { locateFile }, fireImmediately: true });
  return zxing.readBarcodes;
}).catch(error => { reader = undefined; throw error; });

const OPTIONS = { formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE'], tryHarder: true, maxNumberOfSymbols: 1 };

/** The middle of the picture, where the barcode is held, at a size that's quick to read. */
function middle(video, canvas) {
  const { videoWidth: width, videoHeight: height } = video;
  const cropHeight = Math.round(height * 0.6);
  const scale = Math.min(1, 1280 / width);
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(cropHeight * scale);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(video, 0, (height - cropHeight) / 2, width, cropHeight, 0, 0, canvas.width, canvas.height);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

export function Scanner({ onBarcode, onClose }) {
  const video = useRef();
  const [problem, setProblem] = useState(null);

  useEffect(() => {
    let stream;
    let stopped = false;
    const stop = () => {
      stopped = true;
      stream?.getTracks().forEach(track => track.stop());
    };
    const hidden = () => { if (document.hidden) onClose(); };
    document.addEventListener('visibilitychange', hidden);

    (async () => {
      const reading = loadReader();
      reading.catch(() => {}); // dealt with below, once the camera is on
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
      if (stopped) return stop();
      video.current.srcObject = stream;
      await video.current.play();
      const readBarcodes = await reading;
      const canvas = document.createElement('canvas');
      let last = null;
      while (!stopped) {
        if (video.current?.videoWidth) {
          const [found] = await readBarcodes(middle(video.current, canvas), OPTIONS);
          if (stopped) return;
          // The same answer twice running rules out a misread from a blurred picture.
          if (found?.text && found.text === last) {
            stop();
            onBarcode(found.text);
            return;
          }
          if (found?.text) last = found.text;
        }
        await new Promise(done => setTimeout(done, 80));
      }
    })().catch(error => {
      if (stopped) return;
      stop();
      setProblem(error?.name === 'NotAllowedError'
        ? 'Shopping List needs to use the camera to scan. Allow it when asked, or add the item by hand.'
        : "The camera couldn't be started. You can add the item by hand instead.");
    });

    return () => { stop(); document.removeEventListener('visibilitychange', hidden); };
  }, []);

  return html`
    <div class="scanner" role="dialog" aria-label="Scan a barcode">
      <video ref=${video} playsinline muted autoplay></video>
      ${!problem && html`<div class="aim"></div>`}
      <p role="status">${problem ?? 'Hold the barcode inside the box, about a hand’s length away'}</p>
      <button type="button" class="button" onClick=${onClose}>${problem ? 'Close' : 'Cancel'}</button>
    </div>`;
}
