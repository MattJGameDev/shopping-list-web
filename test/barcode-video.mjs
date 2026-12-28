// Draws an EAN-13 barcode as a short camera recording (Y4M) for the browser's pretend camera.
import { writeFileSync } from 'node:fs';

const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
const flip = bits => [...bits].map(bit => (bit === '1' ? '0' : '1')).join('');

export function writeBarcodeVideo(file, digits, width = 1280, height = 720) {
  const code = (d, kind) => (kind === 'L' ? L[d] : kind === 'R' ? flip(L[d]) : [...flip(L[d])].reverse().join(''));
  const d = [...digits].map(Number);
  const bits = '101' + d.slice(1, 7).map((n, i) => code(n, PARITY[d[0]][i])).join('') + '01010' +
    d.slice(7).map(n => code(n, 'R')).join('') + '101';
  const luma = Buffer.alloc(width * height, 170);
  const bar = 4, left = (width - bits.length * bar) / 2;
  for (let y = 240; y < 480; y++) {
    for (let x = left - 60; x < width - left + 60; x++) {
      const bit = bits[Math.floor((x - left) / bar)];
      luma[y * width + Math.floor(x)] = bit === '1' && y > 260 && y < 460 ? 25 : 235;
    }
  }
  const frame = Buffer.concat([Buffer.from('FRAME\n'), luma, Buffer.alloc(width * height / 2, 128)]);
  writeFileSync(file, Buffer.concat([Buffer.from(`YUV4MPEG2 W${width} H${height} F10:1 Ip A1:1 C420jpeg\n`), frame, frame]));
}
