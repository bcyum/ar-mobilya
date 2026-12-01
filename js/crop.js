// Fotograf hazirlama (EXIF yonu, 2048 px, JPEG 0.9) ve kirpma.
import { resimYukle } from './perspektif.js';

// EXIF Orientation etiketini oku (JPEG)
async function exifYonu(blob) {
  try {
    const b = new DataView(await blob.slice(0, 128 * 1024).arrayBuffer());
    if (b.getUint16(0) !== 0xffd8) return 1;
    let o = 2;
    while (o < b.byteLength - 4) {
      const isaret = b.getUint16(o); const boy = b.getUint16(o + 2);
      if (isaret === 0xffe1 && b.getUint32(o + 4) === 0x45786966) {
        const t = o + 10; const kucuk = b.getUint16(t) === 0x4949;
        const ifd = t + b.getUint32(t + 4, kucuk);
        const n = b.getUint16(ifd, kucuk);
        for (let i = 0; i < n; i++) {
          const e = ifd + 2 + i * 12;
          if (b.getUint16(e, kucuk) === 0x0112) return b.getUint16(e + 8, kucuk);
        }
        return 1;
      }
      if ((isaret & 0xff00) !== 0xff00) break;
      o += 2 + boy;
    }
  } catch { /* yok */ }
  return 1;
}

// Tarayici <img> cizerken EXIF yonunu kendisi uyguluyor mu?
let otomatikYonSoz = null;
function tarayiciYonuUyguluyor() {
  if (!otomatikYonSoz) {
    otomatikYonSoz = Promise.resolve(typeof CSS !== 'undefined' && CSS.supports?.('image-orientation', 'from-image')
      && getComputedStyle(document.documentElement).imageOrientation !== 'none');
  }
  return otomatikYonSoz;
}

export async function fotoHazirla(dosya, enUzun = 2048) {
  const img = await resimYukle(dosya);
  let w = img.naturalWidth, h = img.naturalHeight;
  let yon = 1;
  if (!(await tarayiciYonuUyguluyor())) yon = await exifYonu(dosya);
  const yanYatik = yon >= 5 && yon <= 8;
  const kw = yanYatik ? h : w, kh = yanYatik ? w : h;
  const s = Math.min(1, enUzun / Math.max(kw, kh));
  const cw = Math.round(kw * s), ch = Math.round(kh * s);
  const c = document.createElement('canvas'); c.width = cw; c.height = ch;
  const x = c.getContext('2d');
  x.save();
  const dw = Math.round(w * s), dh = Math.round(h * s);
  switch (yon) {
    case 2: x.transform(-1, 0, 0, 1, cw, 0); break;
    case 3: x.transform(-1, 0, 0, -1, cw, ch); break;
    case 4: x.transform(1, 0, 0, -1, 0, ch); break;
    case 5: x.transform(0, 1, 1, 0, 0, 0); break;
    case 6: x.transform(0, 1, -1, 0, cw, 0); break;
    case 7: x.transform(0, -1, -1, 0, cw, ch); break;
    case 8: x.transform(0, -1, 1, 0, 0, ch); break;
    default: break;
  }
  x.drawImage(img, 0, 0, dw, dh);
  x.restore();
  return new Promise((coz) => c.toBlob(coz, 'image/jpeg', 0.9));
}

export async function kucukResim(blob, boyut = 256) {
  const img = await resimYukle(blob);
  const s = boyut / Math.min(img.naturalWidth, img.naturalHeight);
  const c = document.createElement('canvas'); c.width = boyut; c.height = boyut;
  const x = c.getContext('2d');
  const w = img.naturalWidth * s, h = img.naturalHeight * s;
  x.drawImage(img, (boyut - w) / 2, (boyut - h) / 2, w, h);
  return new Promise((coz) => c.toBlob(coz, 'image/jpeg', 0.8));
}

/** kutu: [x0,y0,x1,y1] normalize 0-1 */
export async function kirp(blob, kutu, pay = 0) {
  const img = await resimYukle(blob);
  const iw = img.naturalWidth, ih = img.naturalHeight;
  let [x0, y0, x1, y1] = kutu;
  const pw = (x1 - x0) * pay, ph = (y1 - y0) * pay;
  x0 = Math.max(0, x0 - pw); y0 = Math.max(0, y0 - ph); x1 = Math.min(1, x1 + pw); y1 = Math.min(1, y1 + ph);
  const w = Math.max(1, Math.round((x1 - x0) * iw)), h = Math.max(1, Math.round((y1 - y0) * ih));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').drawImage(img, x0 * iw, y0 * ih, w, h, 0, 0, w, h);
  return new Promise((coz) => c.toBlob(coz, 'image/jpeg', 0.9));
}

/** Basit kirpma arayuzu: surukleyerek dikdortgen sec. Doner: { kutu() } */
export function kirpmaArayuzu(kap, img) {
  kap.innerHTML = '';
  kap.classList.add('foto-kutu');
  const resim = document.createElement('img'); resim.src = img.src; resim.alt = 'Fotoğraf';
  kap.appendChild(resim);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 1000 1000'); svg.setAttribute('preserveAspectRatio', 'none');
  const r = document.createElementNS(ns, 'rect');
  r.setAttribute('fill', 'rgba(45,212,191,.15)'); r.setAttribute('stroke', '#14b8a6'); r.setAttribute('stroke-width', '3');
  r.setAttribute('vector-effect', 'non-scaling-stroke');
  svg.appendChild(r); kap.appendChild(svg);
  let k = [0, 0, 1, 1], bas = null;
  const ciz = () => { r.setAttribute('x', k[0] * 1000); r.setAttribute('y', k[1] * 1000); r.setAttribute('width', (k[2] - k[0]) * 1000); r.setAttribute('height', (k[3] - k[1]) * 1000); };
  const konum = (e) => { const b = kap.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)), Math.min(1, Math.max(0, (e.clientY - b.top) / b.height))]; };
  svg.addEventListener('pointerdown', (e) => { bas = konum(e); svg.setPointerCapture(e.pointerId); e.preventDefault(); });
  svg.addEventListener('pointermove', (e) => {
    if (!bas) return; const p = konum(e);
    k = [Math.min(bas[0], p[0]), Math.min(bas[1], p[1]), Math.max(bas[0], p[0]), Math.max(bas[1], p[1])]; ciz();
  });
  svg.addEventListener('pointerup', () => { bas = null; if (k[2] - k[0] < 0.05 || k[3] - k[1] < 0.05) { k = [0, 0, 1, 1]; ciz(); } });
  ciz();
  return { kutu: () => k.slice(), sifirla: () => { k = [0, 0, 1, 1]; ciz(); } };
}
