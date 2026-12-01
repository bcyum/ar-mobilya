// Adim C: Arka plan.
// - Zemin turu: arka plan kaldirma secilen Hugging Face Space'in kendi adiminda yapilir
//   (Hunyuan3D-2: check_box_rembg, TRELLIS.2: preprocess_image, SF3D: dahili rembg).
//   Bu sayede cihaza ~100 MB'lik model indirilmez.
// - Duvar turu: arka plan kaldirilmaz; perspektif.js ile 4 kose duzeltme yapilir.
// Bu modul ayrica duz on yuz fotografindan kenar rengini ve kenar seritlerini cikarir.
import { resimYukle } from './perspektif.js';

export const YONTEM = 'Space arka plan kaldırması (sunucuda)';

async function pikseller(blob, enUzun = 256) {
  const img = await resimYukle(blob);
  const s = Math.min(1, enUzun / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(2, Math.round(img.naturalWidth * s)), h = Math.max(2, Math.round(img.naturalHeight * s));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0, w, h);
  return { d: x.getImageData(0, 0, w, h).data, w, h, img };
}

const hex = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

/** On yuzun dis %4'luk kenar seridinin ortalama rengi (cerceve kenari / yan yuz icin) */
export async function kenarRengi(blob, oran = 0.04) {
  const { d, w, h } = await pikseller(blob);
  const bw = Math.max(1, Math.round(w * oran)), bh = Math.max(1, Math.round(h * oran));
  let r = 0, g = 0, b = 0, n = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x >= bw && x < w - bw && y >= bh && y < h - bh) continue;
      const i = (y * w + x) * 4; r += d[i]; g += d[i + 1]; b += d[i + 2]; n++;
    }
  }
  return hex(r / n, g / n, b / n);
}

/** "Yanlara kenari uzat": on yuzun kenar piksel seritlerinden yan yuz dokulari (canvas) */
export async function kenarSeritleri(blob) {
  const img = await resimYukle(blob);
  const w = img.naturalWidth, h = img.naturalHeight;
  const serit = (sx, sy, sw, sh, dw, dh) => {
    const c = document.createElement('canvas'); c.width = dw; c.height = dh;
    c.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);
    return c;
  };
  const p = 2;
  return {
    sol: serit(0, 0, p, h, 16, Math.min(1024, h)),
    sag: serit(w - p, 0, p, h, 16, Math.min(1024, h)),
    ust: serit(0, 0, w, p, Math.min(1024, w), 16),
    alt: serit(0, h - p, w, p, Math.min(1024, w), 16),
  };
}
