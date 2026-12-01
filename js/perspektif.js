// 4 kose perspektif duzeltme: otomatik kose bulma, elle duzeltme, homografi ile duz on yuz.

export function resimYukle(blob) {
  return new Promise((coz, red) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); coz(img); };
    img.onerror = () => { URL.revokeObjectURL(url); red(new Error('Resim açılamadı')); };
    img.src = url;
  });
}

/** Cercevenin dort kosesini otomatik bul (normalize 0-1). Sira: solUst, sagUst, sagAlt, solAlt */
export function koseleriBul(img) {
  const O = 256;
  const olcek = O / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height);
  const w = Math.max(8, Math.round((img.naturalWidth || img.width) * olcek));
  const h = Math.max(8, Math.round((img.naturalHeight || img.height) * olcek));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data;
  // Arka plan rengi: kenar pikselleri medyani
  const kenar = [];
  for (let i = 0; i < w; i++) { kenar.push(i, i + (h - 1) * w); }
  for (let j = 0; j < h; j++) { kenar.push(j * w, j * w + w - 1); }
  const kanal = (k) => kenar.map((p) => d[p * 4 + k]).sort((a, b) => a - b)[kenar.length >> 1];
  const bg = [kanal(0), kanal(1), kanal(2)];
  // Kenar pikselleri arasi sapma -> esik
  let sapma = 0;
  for (const p of kenar) sapma += Math.hypot(d[p * 4] - bg[0], d[p * 4 + 1] - bg[1], d[p * 4 + 2] - bg[2]);
  sapma /= kenar.length;
  const esik = Math.max(28, sapma * 2.2);
  const maske = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) {
    maske[p] = Math.hypot(d[p * 4] - bg[0], d[p * 4 + 1] - bg[1], d[p * 4 + 2] - bg[2]) > esik ? 1 : 0;
  }
  // En buyuk bagli bilesen
  const etiket = new Int32Array(w * h);
  let enBuyuk = 0, enEtiket = 0, sayac = 0;
  const yigin = [];
  for (let p = 0; p < w * h; p++) {
    if (!maske[p] || etiket[p]) continue;
    sayac++;
    let boyut = 0;
    yigin.push(p); etiket[p] = sayac;
    while (yigin.length) {
      const q = yigin.pop(); boyut++;
      const qx = q % w, qy = (q / w) | 0;
      const komsu = [qx > 0 ? q - 1 : -1, qx < w - 1 ? q + 1 : -1, qy > 0 ? q - w : -1, qy < h - 1 ? q + w : -1];
      for (const n of komsu) if (n >= 0 && maske[n] && !etiket[n]) { etiket[n] = sayac; yigin.push(n); }
    }
    if (boyut > enBuyuk) { enBuyuk = boyut; enEtiket = sayac; }
  }
  if (enBuyuk < w * h * 0.03) return varsayilanKoseler();
  // Uc noktalar: x+y min (solUst), x-y max (sagUst), x+y max (sagAlt), y-x max (solAlt)
  const en = { su: [Infinity, 0, 0], sau: [-Infinity, 0, 0], saa: [-Infinity, 0, 0], sa: [-Infinity, 0, 0] };
  for (let p = 0; p < w * h; p++) {
    if (etiket[p] !== enEtiket) continue;
    const px = p % w, py = (p / w) | 0;
    if (px + py < en.su[0]) en.su = [px + py, px, py];
    if (px - py > en.sau[0]) en.sau = [px - py, px, py];
    if (px + py > en.saa[0]) en.saa = [px + py, px, py];
    if (py - px > en.sa[0]) en.sa = [py - px, px, py];
  }
  const n = (v) => [(v[1] + 0.5) / w, (v[2] + 0.5) / h];
  return [n(en.su), n(en.sau), n(en.saa), n(en.sa)];
}

export const varsayilanKoseler = () => [[0.08, 0.08], [0.92, 0.08], [0.92, 0.92], [0.08, 0.92]];

// 8x8 dogrusal sistem ile homografi: hedef (u,v) -> kaynak (x,y)
function homografi(hedef, kaynak) {
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [u, v] = hedef[i], [x, y] = kaynak[i];
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]); b.push(x);
    A.push([0, 0, 0, u, v, 1, -u * y, -v * y]); b.push(y);
  }
  // Gauss eliminasyonu
  for (let i = 0; i < 8; i++) {
    let m = i;
    for (let r = i + 1; r < 8; r++) if (Math.abs(A[r][i]) > Math.abs(A[m][i])) m = r;
    [A[i], A[m]] = [A[m], A[i]]; [b[i], b[m]] = [b[m], b[i]];
    for (let r = i + 1; r < 8; r++) {
      const f = A[r][i] / A[i][i];
      for (let k = i; k < 8; k++) A[r][k] -= f * A[i][k];
      b[r] -= f * b[i];
    }
  }
  const h = new Array(8);
  for (let i = 7; i >= 0; i--) {
    let s = b[i];
    for (let k = i + 1; k < 8; k++) s -= A[i][k] * h[k];
    h[i] = s / A[i][i];
  }
  return [...h, 1];
}

/** Kenar uzunluklarindan tahmini en/boy orani */
export function tahminiOran(koseler, iw, ih) {
  const p = koseler.map(([x, y]) => [x * iw, y * ih]);
  const u = (a, b) => Math.hypot(p[a][0] - p[b][0], p[a][1] - p[b][1]);
  const gen = (u(0, 1) + u(3, 2)) / 2, yuk = (u(0, 3) + u(1, 2)) / 2;
  return yuk ? gen / yuk : 1;
}

/**
 * Perspektifi duzelt. oran = genislik / yukseklik (olcu biliniyorsa ondan).
 * @returns {Promise<Blob>} JPEG
 */
export async function duzelt(img, koseler, oran, enUzun = 2048) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  if (!oran) oran = tahminiOran(koseler, iw, ih);
  const ow = oran >= 1 ? enUzun : Math.round(enUzun * oran);
  const oh = oran >= 1 ? Math.round(enUzun / oran) : enUzun;
  const kaynak = koseler.map(([x, y]) => [x * iw, y * ih]);
  const H = homografi([[0, 0], [ow, 0], [ow, oh], [0, oh]], kaynak);
  const kc = document.createElement('canvas'); kc.width = iw; kc.height = ih;
  const kx = kc.getContext('2d', { willReadFrequently: true });
  kx.drawImage(img, 0, 0);
  const kd = kx.getImageData(0, 0, iw, ih).data;
  const hc = document.createElement('canvas'); hc.width = ow; hc.height = oh;
  const hx = hc.getContext('2d');
  const cikti = hx.createImageData(ow, oh);
  const od = cikti.data;
  for (let v = 0; v < oh; v++) {
    for (let u = 0; u < ow; u++) {
      const z = H[6] * u + H[7] * v + 1;
      const x = (H[0] * u + H[1] * v + H[2]) / z;
      const y = (H[3] * u + H[4] * v + H[5]) / z;
      const x0 = Math.max(0, Math.min(iw - 2, Math.floor(x))), y0 = Math.max(0, Math.min(ih - 2, Math.floor(y)));
      const fx = Math.min(1, Math.max(0, x - x0)), fy = Math.min(1, Math.max(0, y - y0));
      const i00 = (y0 * iw + x0) * 4, i10 = i00 + 4, i01 = i00 + iw * 4, i11 = i01 + 4;
      const o = (v * ow + u) * 4;
      for (let k = 0; k < 3; k++) {
        od[o + k] = (kd[i00 + k] * (1 - fx) + kd[i10 + k] * fx) * (1 - fy) + (kd[i01 + k] * (1 - fx) + kd[i11 + k] * fx) * fy;
      }
      od[o + 3] = 255;
    }
  }
  hx.putImageData(cikti, 0, 0);
  return new Promise((coz) => hc.toBlob(coz, 'image/jpeg', 0.9));
}

/** Fotograf uzerinde 4 kose tutamaci. degisince(koseler) */
export function koseDuzenleyici(kap, img, koseler, degisince) {
  kap.innerHTML = '';
  kap.classList.add('foto-kutu');
  const resim = document.createElement('img');
  resim.src = img.src; resim.alt = 'Fotoğraf';
  kap.appendChild(resim);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 1000 1000');
  svg.setAttribute('preserveAspectRatio', 'none');
  const poly = document.createElementNS(ns, 'polygon');
  poly.setAttribute('fill', 'rgba(45,212,191,.18)'); poly.setAttribute('stroke', '#14b8a6'); poly.setAttribute('stroke-width', '4');
  poly.setAttribute('vector-effect', 'non-scaling-stroke');
  svg.appendChild(poly);
  const tutamac = koseler.map(() => {
    const c = document.createElementNS(ns, 'ellipse');
    c.setAttribute('fill', '#fff'); c.setAttribute('stroke', '#0f766e'); c.setAttribute('stroke-width', '3');
    c.setAttribute('vector-effect', 'non-scaling-stroke');
    svg.appendChild(c);
    return c;
  });
  kap.appendChild(svg);
  const ciz = () => {
    poly.setAttribute('points', koseler.map(([x, y]) => `${x * 1000},${y * 1000}`).join(' '));
    const r = kap.getBoundingClientRect();
    const rx = 22 / Math.max(1, r.width) * 1000, ry = 22 / Math.max(1, r.height) * 1000;
    tutamac.forEach((c, i) => {
      c.setAttribute('cx', koseler[i][0] * 1000); c.setAttribute('cy', koseler[i][1] * 1000);
      c.setAttribute('rx', rx); c.setAttribute('ry', ry);
    });
  };
  let aktif = -1;
  const konum = (e) => {
    const r = kap.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))];
  };
  svg.addEventListener('pointerdown', (e) => {
    const [px, py] = konum(e);
    const r = kap.getBoundingClientRect();
    let en = -1, enMesafe = Infinity;
    koseler.forEach(([x, y], i) => {
      const m = Math.hypot((x - px) * r.width, (y - py) * r.height);
      if (m < enMesafe) { enMesafe = m; en = i; }
    });
    if (enMesafe < 60) { aktif = en; svg.setPointerCapture(e.pointerId); e.preventDefault(); }
  });
  svg.addEventListener('pointermove', (e) => {
    if (aktif < 0) return;
    koseler[aktif] = konum(e); ciz();
  });
  const birak = () => { if (aktif >= 0) { aktif = -1; degisince?.(koseler); } };
  svg.addEventListener('pointerup', birak);
  svg.addEventListener('pointercancel', birak);
  if (resim.complete) ciz(); else resim.onload = ciz;
  new ResizeObserver(ciz).observe(kap);
  return { ciz };
}
