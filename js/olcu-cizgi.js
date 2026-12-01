// Olcu gosterimi:
// (1) model-viewer hotspot'lari + SVG cizgiler (resmi "dimensions" ornegi temel alinarak)
// (2) AR icin modelin icine ince 3D cizgi + metin geometri (Quick Look hotspot gostermez)
import * as THREE from 'three';

const PAY = 0.05; // cizgiler urunun 5 cm disinda

const cm = (m) => {
  const v = Math.round(m * 1000) / 10;
  return (Number.isInteger(v) ? v : v.toFixed(1)) + ' cm';
};

/** model-viewer'a G/Y/D hotspot ve cizgilerini ekle. Doner: { guncelle(), goster(bool) } */
export function hotspotOlcu(mv, yerlesim = 'zemin') {
  mv.querySelectorAll('.olcu-nokta, .olcu-etiket, .olcu-svg').forEach((e) => e.remove());
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.classList.add('olcu-svg');
  const cizgiler = ['g', 'y', 'd'].map(() => {
    const l = document.createElementNS(ns, 'line'); svg.appendChild(l); return l;
  });
  mv.appendChild(svg);
  const nokta = (ad) => {
    const b = document.createElement('button');
    b.slot = `hotspot-${ad}`; b.className = 'olcu-nokta'; b.tabIndex = -1;
    mv.appendChild(b); return b;
  };
  const etiket = (ad) => {
    const b = document.createElement('div');
    b.slot = `hotspot-${ad}`; b.className = 'olcu-etiket';
    mv.appendChild(b); return b;
  };
  const adlar = ['g0', 'g1', 'y0', 'y1', 'd0', 'd1'];
  const noktalar = Object.fromEntries(adlar.map((a) => [a, nokta(a)]));
  const etiketler = { g: etiket('ge'), y: etiket('ye'), d: etiket('de') };
  const ayarla = (el, p, n) => {
    el.dataset.position = `${p.x}m ${p.y}m ${p.z}m`;
    if (n) el.dataset.normal = `${n.x}m ${n.y}m ${n.z}m`;
    mv.updateHotspot({ name: el.slot, position: el.dataset.position, ...(n ? { normal: el.dataset.normal } : {}) });
  };
  const yerlestir = () => {
    const c = mv.getBoundingBoxCenter(); const s = mv.getDimensions();
    const x0 = c.x - s.x / 2, x1 = c.x + s.x / 2, y0 = c.y - s.y / 2, y1 = c.y + s.y / 2, z0 = c.z - s.z / 2, z1 = c.z + s.z / 2;
    const v = (x, y, z) => ({ x, y, z });
    // Genislik: on ust kenarin ustunde; Yukseklik: on sol dikey kenarin solunda; Derinlik: ust sol kenar
    const P = {
      g0: v(x0, y1 + PAY, z1), g1: v(x1, y1 + PAY, z1),
      y0: v(x0 - PAY, y0, z1), y1: v(x0 - PAY, y1, z1),
      d0: v(x1 + PAY, y1 + PAY, z0), d1: v(x1 + PAY, y1 + PAY, z1),
    };
    for (const a of adlar) ayarla(noktalar[a], P[a]);
    const orta = (a, b) => v((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    ayarla(etiketler.g, orta(P.g0, P.g1), v(0, 1, 0));
    ayarla(etiketler.y, orta(P.y0, P.y1), v(-1, 0, 0));
    ayarla(etiketler.d, orta(P.d0, P.d1), v(1, 0, 0));
    etiketler.g.textContent = 'G ' + cm(s.x);
    etiketler.y.textContent = 'Y ' + cm(s.y);
    etiketler.d.textContent = 'D ' + cm(s.z);
    if (yerlesim === 'duvar' && s.z < 0.06) etiketler.d.textContent = 'D ' + cm(s.z);
  };
  const ciz = () => {
    const r = mv.getBoundingClientRect();
    const ciftler = [['g0', 'g1'], ['y0', 'y1'], ['d0', 'd1']];
    ciftler.forEach(([a, b], i) => {
      const h0 = mv.queryHotspot('hotspot-' + a), h1 = mv.queryHotspot('hotspot-' + b);
      if (!h0 || !h1) return;
      const l = cizgiler[i];
      l.setAttribute('x1', h0.canvasPosition.x); l.setAttribute('y1', h0.canvasPosition.y);
      l.setAttribute('x2', h1.canvasPosition.x); l.setAttribute('y2', h1.canvasPosition.y);
    });
    svg.setAttribute('viewBox', `0 0 ${r.width} ${r.height}`);
  };
  const yuklenince = () => { yerlestir(); requestAnimationFrame(ciz); };
  mv.addEventListener('load', yuklenince);
  mv.addEventListener('camera-change', ciz);
  if (mv.loaded) yuklenince();
  return {
    guncelle: yuklenince,
    goster: (acik) => mv.classList.toggle('olcu-gizli', !acik),
  };
}

function metinDokusu(metin) {
  const c = document.createElement('canvas');
  const x = c.getContext('2d');
  const yazi = 'bold 96px -apple-system, Helvetica, Arial, sans-serif';
  x.font = yazi;
  const w = Math.ceil(x.measureText(metin).width) + 48;
  c.width = w; c.height = 140;
  x.font = yazi;
  x.fillStyle = '#ffffff'; x.strokeStyle = '#0f766e'; x.lineWidth = 8;
  const r = 28;
  x.beginPath(); x.roundRect(4, 4, w - 8, 132, r); x.fill(); x.stroke();
  x.fillStyle = '#0f3d38'; x.textBaseline = 'middle'; x.textAlign = 'center';
  x.fillText(metin, w / 2, 72);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return { t, oran: w / 140 };
}

/** AR icin 3D olcu cizgileri (ince kutular) ve metin panolari. boyut: metre (Vector3), kutu: Box3 */
export function olcuGeometrisi(kutu, yerlesim = 'zemin') {
  const grup = new THREE.Group(); grup.name = 'olcuCizgileri';
  // USDZ (Quick Look) yalnizca MeshStandardMaterial destekler: isiktan bagimsiz gorunsun diye emissive
  const mat = new THREE.MeshStandardMaterial({ color: 0x0f766e, emissive: 0x0f766e, emissiveIntensity: 1, roughness: 1, metalness: 0 });
  const kalin = 0.004;
  const s = kutu.getSize(new THREE.Vector3());
  const { min, max } = kutu;
  const cubuk = (a, b) => {
    const u = new THREE.Vector3().subVectors(b, a);
    const boy = u.length();
    const m = new THREE.Mesh(new THREE.BoxGeometry(kalin, boy, kalin), mat);
    m.position.copy(a).addScaledVector(u, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), u.normalize());
    grup.add(m);
    // uc isaretleri
    for (const p of [a, b]) {
      const uc = new THREE.Mesh(new THREE.BoxGeometry(kalin * 3, kalin * 3, kalin * 3), mat);
      uc.position.copy(p); grup.add(uc);
    }
  };
  const etiket = (metin, konum, normalY = 0) => {
    const { t, oran } = metinDokusu(metin);
    const h = Math.min(0.06, Math.max(0.03, Math.max(s.x, s.y) * 0.05));
    const m = new THREE.Mesh(new THREE.PlaneGeometry(h * oran, h),
      new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 1, roughness: 1, metalness: 0, transparent: true }));
    m.position.copy(konum);
    m.rotation.y = normalY;
    grup.add(m);
  };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const zOn = max.z + 0.002;
  // Genislik: ustte
  cubuk(V(min.x, max.y + PAY, zOn), V(max.x, max.y + PAY, zOn));
  etiket('G ' + cm(s.x), V((min.x + max.x) / 2, max.y + PAY + 0.04, zOn));
  // Yukseklik: solda
  cubuk(V(min.x - PAY, min.y, zOn), V(min.x - PAY, max.y, zOn));
  etiket('Y ' + cm(s.y), V(min.x - PAY - 0.02, (min.y + max.y) / 2, zOn + 0.001));
  grup.children[grup.children.length - 1].rotation.z = Math.PI / 2;
  // Derinlik: sag ustte, onden arkaya
  cubuk(V(max.x + PAY, max.y + PAY, min.z), V(max.x + PAY, max.y + PAY, max.z));
  etiket('D ' + cm(s.z), V(max.x + PAY, max.y + PAY + 0.04, (min.z + max.z) / 2 + (yerlesim === 'duvar' ? 0.03 : 0)), yerlesim === 'duvar' ? 0 : Math.PI / 2);
  return grup;
}
