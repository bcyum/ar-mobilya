// Duvar Duzeni: birden fazla cerceveyi 2D olcekli duzende yerlestir, tek GLB/USDZ olarak birlestir.
import * as THREE from 'three';
import { glbYukle, glbDisaAktar, kutuHesapla } from './olcek.js';
import { resimYukle } from './perspektif.js';

export const SABLONLAR = {
  yatay: 'Yan yana (orta hat)',
  dikey: 'Dikey sütun',
  izgara2: '2x2 ızgara',
  izgara3: '3x3 ızgara',
  merkez: 'Merkez büyük + çevresi',
  ust: 'Üst kenar hizalı',
  alt: 'Alt kenar hizalı',
};

const YAKALAMA_CM = 2;

/** ogeler: [{urunId, xCm, yCm, w, h}] (x,y = merkez, y yukari) */
export function disOlcu(ogeler) {
  if (!ogeler.length) return { x0: 0, x1: 0, y0: 0, y1: 0, g: 0, y: 0 };
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const o of ogeler) {
    x0 = Math.min(x0, o.xCm - o.w / 2); x1 = Math.max(x1, o.xCm + o.w / 2);
    y0 = Math.min(y0, o.yCm - o.h / 2); y1 = Math.max(y1, o.yCm + o.h / 2);
  }
  return { x0, x1, y0, y1, g: x1 - x0, y: y1 - y0 };
}

const yuv = (v) => Math.round(v * 10) / 10;

/** Sablon uygula; duzenin alt kenari ve yatay merkezi korunur */
export function sablonUygula(ogeler, sablon, aralik = 5) {
  if (!ogeler.length) return ogeler;
  const once = disOlcu(ogeler);
  const ortaX = (once.x0 + once.x1) / 2, altY = once.y0;
  const sira = (hiza) => {
    let x = 0; const enH = Math.max(...ogeler.map((o) => o.h));
    for (const o of ogeler) {
      o.xCm = x + o.w / 2; x += o.w + aralik;
      o.yCm = hiza === 'ust' ? enH - o.h / 2 : hiza === 'alt' ? o.h / 2 : enH / 2;
    }
  };
  if (sablon === 'yatay') sira('orta');
  else if (sablon === 'ust') sira('ust');
  else if (sablon === 'alt') sira('alt');
  else if (sablon === 'dikey') {
    let y = 0;
    for (let i = ogeler.length - 1; i >= 0; i--) { const o = ogeler[i]; o.xCm = 0; o.yCm = y + o.h / 2; y += o.h + aralik; }
  } else if (sablon === 'izgara2' || sablon === 'izgara3') {
    const n = sablon === 'izgara2' ? 2 : 3;
    const satirSayisi = Math.ceil(ogeler.length / n);
    const sutunG = Array(n).fill(0), satirY = Array(satirSayisi).fill(0);
    ogeler.forEach((o, i) => { sutunG[i % n] = Math.max(sutunG[i % n], o.w); satirY[(i / n) | 0] = Math.max(satirY[(i / n) | 0], o.h); });
    const sutunX = []; let x = 0; for (let c = 0; c < n; c++) { sutunX.push(x + sutunG[c] / 2); x += sutunG[c] + aralik; }
    const satirMerkez = []; let y = 0;
    for (let r = satirSayisi - 1; r >= 0; r--) { satirMerkez[r] = y + satirY[r] / 2; y += satirY[r] + aralik; }
    ogeler.forEach((o, i) => { o.xCm = sutunX[i % n]; o.yCm = satirMerkez[(i / n) | 0]; });
  } else if (sablon === 'merkez') {
    const sirali = [...ogeler].sort((a, b) => b.w * b.h - a.w * a.h);
    const [m, ...digerleri] = sirali;
    m.xCm = 0; m.yCm = 0;
    const kenar = { sol: [], sag: [], ust: [], alt: [] };
    const yonler = ['sol', 'sag', 'ust', 'alt'];
    digerleri.forEach((o, i) => kenar[yonler[i % 4]].push(o));
    const yigY = (liste, x) => { // dikey yigin, merkez hizali
      const top = liste.reduce((s, o) => s + o.h, 0) + aralik * Math.max(0, liste.length - 1);
      let y = top / 2;
      for (const o of liste) { o.xCm = x(o); o.yCm = y - o.h / 2; y -= o.h + aralik; }
    };
    const yigX = (liste, y) => {
      const top = liste.reduce((s, o) => s + o.w, 0) + aralik * Math.max(0, liste.length - 1);
      let x = -top / 2;
      for (const o of liste) { o.yCm = y(o); o.xCm = x + o.w / 2; x += o.w + aralik; }
    };
    yigY(kenar.sol, (o) => -m.w / 2 - aralik - o.w / 2);
    yigY(kenar.sag, (o) => m.w / 2 + aralik + o.w / 2);
    yigX(kenar.ust, (o) => m.h / 2 + aralik + o.h / 2);
    yigX(kenar.alt, (o) => -m.h / 2 - aralik - o.h / 2);
  }
  // Konumu koru
  const sonra = disOlcu(ogeler);
  const dx = ortaX - (sonra.x0 + sonra.x1) / 2, dy = altY - sonra.y0;
  for (const o of ogeler) { o.xCm = yuv(o.xCm + dx); o.yCm = yuv(o.yCm + dy); }
  return ogeler;
}

export function ortala(ogeler) {
  const d = disOlcu(ogeler);
  const dx = -(d.x0 + d.x1) / 2;
  for (const o of ogeler) o.xCm = yuv(o.xCm + dx);
}

/** Secili oge icin komsu araliklari */
export function araliklar(ogeler, i) {
  const o = ogeler[i];
  const s = { sol: null, sag: null, ust: null, alt: null };
  const ustuste = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0) > 0.01;
  ogeler.forEach((p, j) => {
    if (j === i) return;
    const yAyni = ustuste(o.yCm - o.h / 2, o.yCm + o.h / 2, p.yCm - p.h / 2, p.yCm + p.h / 2);
    const xAyni = ustuste(o.xCm - o.w / 2, o.xCm + o.w / 2, p.xCm - p.w / 2, p.xCm + p.w / 2);
    if (yAyni) {
      const sol = (o.xCm - o.w / 2) - (p.xCm + p.w / 2);
      const sag = (p.xCm - p.w / 2) - (o.xCm + o.w / 2);
      if (sol >= -0.01 && (s.sol == null || sol < s.sol)) s.sol = sol;
      if (sag >= -0.01 && (s.sag == null || sag < s.sag)) s.sag = sag;
    }
    if (xAyni) {
      const ust = (p.yCm - p.h / 2) - (o.yCm + o.h / 2);
      const alt = (o.yCm - o.h / 2) - (p.yCm + p.h / 2);
      if (ust >= -0.01 && (s.ust == null || ust < s.ust)) s.ust = ust;
      if (alt >= -0.01 && (s.alt == null || alt < s.alt)) s.alt = alt;
    }
  });
  for (const k in s) if (s[k] != null) s[k] = yuv(Math.max(0, s[k]));
  return s;
}

/** Surukleme sirasinda izgaraya ve diger cercevelere yakalama */
function yakala(ogeler, i, x, y, aralik) {
  const o = ogeler[i];
  let bx = Math.round(x), by = Math.round(y);
  let enX = YAKALAMA_CM + 0.001, enY = YAKALAMA_CM + 0.001;
  const adayX = [], adayY = [];
  ogeler.forEach((p, j) => {
    if (j === i) return;
    const pl = p.xCm - p.w / 2, pr = p.xCm + p.w / 2, pb = p.yCm - p.h / 2, pt = p.yCm + p.h / 2;
    adayX.push(p.xCm, pl + o.w / 2, pr - o.w / 2, pr + aralik + o.w / 2, pl - aralik - o.w / 2, pr + o.w / 2, pl - o.w / 2);
    adayY.push(p.yCm, pb + o.h / 2, pt - o.h / 2, pt + aralik + o.h / 2, pb - aralik - o.h / 2, pt + o.h / 2, pb - o.h / 2);
  });
  for (const a of adayX) if (Math.abs(a - x) < enX) { enX = Math.abs(a - x); bx = a; }
  for (const a of adayY) if (Math.abs(a - y) < enY) { enY = Math.abs(a - y); by = a; }
  return [yuv(bx), yuv(by)];
}

/**
 * 2D duzen editoru.
 * @param {HTMLElement} kap
 * @param {{ogeler:Array, aralikCm:number, referans:{gCm,yCm}|null, resimler:Map<string,string>}} durum
 * @param {(secili:number)=>void} degisince
 */
export function duzenEditoru(kap, durum, degisince) {
  const ns = 'http://www.w3.org/2000/svg';
  kap.innerHTML = '';
  kap.classList.add('duzen-alani');
  const svg = document.createElementNS(ns, 'svg');
  kap.appendChild(svg);
  let secili = durum.ogeler.length ? 0 : -1;
  let gorunum = { x0: -100, y0: -50, w: 200, h: 150 };
  const el = (ad, ozellik = {}, ebeveyn = svg) => {
    const e = document.createElementNS(ns, ad);
    for (const [k, v] of Object.entries(ozellik)) e.setAttribute(k, v);
    ebeveyn.appendChild(e); return e;
  };
  const gorunumHesapla = () => {
    const d = disOlcu(durum.ogeler);
    let x0 = d.x0, x1 = d.x1, y0 = d.y0, y1 = d.y1;
    if (!durum.ogeler.length) { x0 = -50; x1 = 50; y0 = 0; y1 = 60; }
    if (durum.referans?.gCm) {
      x0 = Math.min(x0, -durum.referans.gCm / 2); x1 = Math.max(x1, durum.referans.gCm / 2);
      y0 = Math.min(y0, -durum.referans.yCm);
    }
    const pay = Math.max(20, (x1 - x0) * 0.12);
    gorunum = { x0: x0 - pay, y0: y0 - pay, w: x1 - x0 + 2 * pay, h: y1 - y0 + 2 * pay };
    gorunum.h = Math.max(gorunum.h, gorunum.w * 0.5);
  };
  // SVG koordinati: x ayni, y ters (svgY = -yCm)
  const ciz = () => {
    svg.innerHTML = '';
    const { x0, y0, w, h } = gorunum;
    const ustY = -(y0 + h);
    svg.setAttribute('viewBox', `${x0} ${ustY} ${w} ${h}`);
    // cm izgara
    const izgara = el('g', { stroke: 'currentColor', 'stroke-opacity': 0.08, 'stroke-width': 0.3 });
    const adim = w > 400 ? 20 : 10;
    for (let x = Math.ceil(x0 / adim) * adim; x <= x0 + w; x += adim) el('line', { x1: x, y1: ustY, x2: x, y2: ustY + h, 'stroke-opacity': x === 0 ? 0.25 : 0.08 }, izgara);
    for (let y = Math.ceil(y0 / adim) * adim; y <= y0 + h; y += adim) el('line', { x1: x0, y1: -y, x2: x0 + w, y2: -y, 'stroke-opacity': y === 0 ? 0.25 : 0.08 }, izgara);
    // referans golge
    if (durum.referans?.gCm && durum.referans?.yCm) {
      const r = durum.referans;
      el('rect', { x: -r.gCm / 2, y: 0, width: r.gCm, height: r.yCm, rx: 3, fill: 'currentColor', 'fill-opacity': 0.12 });
      const t = el('text', { x: 0, y: r.yCm / 2 + 2, 'text-anchor': 'middle', 'font-size': Math.max(4, w / 45), fill: 'currentColor', 'fill-opacity': 0.5 });
      t.textContent = `Referans ${r.gCm} x ${r.yCm} cm`;
    }
    durum.ogeler.forEach((o, i) => {
      const g = el('g', { class: 'duzen-oge' + (i === secili ? ' secili' : ''), 'data-i': i });
      const resim = durum.resimler?.get(o.urunId);
      if (resim) el('image', { href: resim, x: o.xCm - o.w / 2, y: -(o.yCm + o.h / 2), width: o.w, height: o.h, preserveAspectRatio: 'none' }, g);
      el('rect', { class: 'cerceve-kenar', x: o.xCm - o.w / 2, y: -(o.yCm + o.h / 2), width: o.w, height: o.h,
        fill: resim ? 'none' : 'rgba(127,127,127,.3)', stroke: i === secili ? '#14b8a6' : 'rgba(0,0,0,.4)', 'stroke-width': i === secili ? 1.2 : 0.4 }, g);
    });
    // dis olcu
    if (durum.ogeler.length) {
      const d = disOlcu(durum.ogeler);
      const fs = Math.max(4, w / 40);
      el('rect', { x: d.x0, y: -d.y1, width: d.g, height: d.y, fill: 'none', stroke: '#14b8a6', 'stroke-dasharray': '2 2', 'stroke-width': 0.4 });
      const t = el('text', { x: (d.x0 + d.x1) / 2, y: -d.y1 - fs * 0.6, 'text-anchor': 'middle', 'font-size': fs, fill: '#0f766e', 'font-weight': 600 });
      t.textContent = `${yuv(d.g)} x ${yuv(d.y)} cm`;
    }
  };
  const svgNokta = (e) => {
    const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
    const m = svg.getScreenCTM();
    const q = m ? p.matrixTransform(m.inverse()) : p;
    return [q.x, -q.y];
  };
  let surukle = null;
  svg.addEventListener('pointerdown', (e) => {
    const g = e.target.closest?.('.duzen-oge');
    if (!g) return;
    const i = Number(g.dataset.i);
    secili = i;
    const [x, y] = svgNokta(e);
    surukle = { i, dx: durum.ogeler[i].xCm - x, dy: durum.ogeler[i].yCm - y };
    svg.setPointerCapture(e.pointerId);
    e.preventDefault();
    ciz(); degisince?.(secili);
  });
  svg.addEventListener('pointermove', (e) => {
    if (!surukle) return;
    const [x, y] = svgNokta(e);
    const [sx, sy] = yakala(durum.ogeler, surukle.i, x + surukle.dx, y + surukle.dy, durum.aralikCm);
    durum.ogeler[surukle.i].xCm = sx; durum.ogeler[surukle.i].yCm = sy;
    ciz(); degisince?.(secili);
  });
  const birak = () => { if (surukle) { surukle = null; gorunumHesapla(); ciz(); degisince?.(secili); } };
  svg.addEventListener('pointerup', birak);
  svg.addEventListener('pointercancel', birak);
  gorunumHesapla(); ciz();
  return {
    yenile: () => { gorunumHesapla(); ciz(); },
    secili: () => secili,
    sec: (i) => { secili = i; ciz(); },
  };
}

/** Duzeni PNG kucuk resme cevir */
export async function duzenResmi(durum, boyut = 512) {
  const d = disOlcu(durum.ogeler);
  let x0 = d.x0, x1 = d.x1, y0 = d.y0, y1 = d.y1;
  if (durum.referans?.gCm) { x0 = Math.min(x0, -durum.referans.gCm / 2); x1 = Math.max(x1, durum.referans.gCm / 2); y0 = Math.min(y0, -durum.referans.yCm); }
  const pay = Math.max(10, (x1 - x0) * 0.08);
  x0 -= pay; x1 += pay; y0 -= pay; y1 += pay;
  const s = boyut / Math.max(x1 - x0, y1 - y0);
  const c = document.createElement('canvas');
  c.width = Math.round((x1 - x0) * s); c.height = Math.round((y1 - y0) * s);
  const x = c.getContext('2d');
  x.fillStyle = '#f1efe9'; x.fillRect(0, 0, c.width, c.height);
  const px = (v) => (v - x0) * s, py = (v) => (y1 - v) * s;
  if (durum.referans?.gCm) {
    x.fillStyle = 'rgba(0,0,0,.15)';
    x.fillRect(px(-durum.referans.gCm / 2), py(0), durum.referans.gCm * s, durum.referans.yCm * s);
  }
  for (const o of durum.ogeler) {
    const r = durum.resimler?.get(o.urunId);
    const rx = px(o.xCm - o.w / 2), ry = py(o.yCm + o.h / 2), rw = o.w * s, rh = o.h * s;
    x.fillStyle = 'rgba(0,0,0,.15)'; x.fillRect(rx + 2, ry + 3, rw, rh);
    if (r) { try { const img = await resimYukle(await (await fetch(r)).blob()); x.drawImage(img, rx, ry, rw, rh); } catch { x.fillStyle = '#999'; x.fillRect(rx, ry, rw, rh); } }
    else { x.fillStyle = '#999'; x.fillRect(rx, ry, rw, rh); }
  }
  x.fillStyle = '#0f3d38'; x.font = `${Math.round(boyut / 22)}px sans-serif`; x.textAlign = 'center';
  x.fillText(`${yuv(d.g)} x ${yuv(d.y)} cm`, c.width / 2, Math.round(boyut / 18));
  return new Promise((coz) => c.toBlob(coz, 'image/png'));
}

/**
 * Tum cerceveleri tek GLB olarak birlestir. urunGlb(urunId) -> Blob (normalize, arka yuz z=0).
 * Orijin: duzenin arka yuz ortasi (z=0 duvar).
 */
export async function duzenBirlestir(ogeler, urunGlb) {
  const kok = new THREE.Group(); kok.name = 'duvarDuzeni';
  const onbellek = new Map();
  for (const o of ogeler) {
    if (!onbellek.has(o.urunId)) onbellek.set(o.urunId, await glbYukle(await urunGlb(o.urunId)));
    const parca = onbellek.get(o.urunId).clone(true);
    const sar = new THREE.Group();
    sar.add(parca);
    sar.position.set(o.xCm / 100, o.yCm / 100, 0);
    kok.add(sar);
  }
  const kutu = kutuHesapla(kok);
  const merkez = kutu.getCenter(new THREE.Vector3());
  const tasi = new THREE.Group(); tasi.name = 'duzen';
  while (kok.children.length) tasi.add(kok.children[0]);
  tasi.position.set(-merkez.x, -merkez.y, -kutu.min.z);
  kok.add(tasi);
  const blob = await glbDisaAktar(kok);
  const son = kutuHesapla(kok).getSize(new THREE.Vector3());
  return { blob, boyut: son, sahne: kok };
}
