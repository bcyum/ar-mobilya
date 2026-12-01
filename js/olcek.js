// Adim E: GLB olcekleme, hizalama, sadelestirme ve normalize GLB disa aktarma.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export const ORAN_ESIGI = 0.15;
const UCGEN_SINIRI = 300000;

export async function glbYukle(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const gltf = await new GLTFLoader().loadAsync(url);
    return gltf.scene;
  } finally { URL.revokeObjectURL(url); }
}

export function kutuHesapla(nesne) {
  nesne.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(nesne, true);
}

export function ucgenSayisi(nesne) {
  let n = 0;
  nesne.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry;
    n += (g.index ? g.index.count : g.attributes.position.count) / 3;
  });
  return Math.round(n);
}

/** >300k ucgende meshoptimizer ile azalt */
export async function sadelestir(nesne, hedef = UCGEN_SINIRI) {
  const toplam = ucgenSayisi(nesne);
  if (toplam <= hedef) return { once: toplam, sonra: toplam };
  const { MeshoptSimplifier } = await import('meshoptimizer/simplifier');
  await MeshoptSimplifier.ready;
  const oran = hedef / toplam;
  nesne.traverse((o) => {
    if (!o.isMesh) return;
    let g = o.geometry;
    if (!g.index) g = mergeVertices(g);
    const pos = g.attributes.position;
    const konum = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) { konum[i * 3] = pos.getX(i); konum[i * 3 + 1] = pos.getY(i); konum[i * 3 + 2] = pos.getZ(i); }
    const idx = new Uint32Array(g.index.array);
    const hedefIndeks = Math.max(3, Math.floor((idx.length * oran) / 3) * 3);
    const [yeni] = MeshoptSimplifier.simplify(idx, konum, 3, hedefIndeks, 0.01, ['LockBorder']);
    g.setIndex(new THREE.BufferAttribute(yeni, 1));
    o.geometry = g;
  });
  return { once: toplam, sonra: ucgenSayisi(nesne) };
}

/**
 * Normalize et.
 * @param {THREE.Object3D} sahne ham model
 * @param {{olcuCm:{genislik,yukseklik,derinlik}, yerlesim:'zemin'|'duvar', oranKoru?:boolean,
 *          donusum?:{rotY?:number, egimX?:number, egimZ?:number}}} s
 * @returns {{kok:THREE.Group, hamBoyut:THREE.Vector3, olcek:THREE.Vector3, sonBoyut:THREE.Vector3}}
 */
export function normalizeEt(sahne, { olcuCm, yerlesim = 'zemin', oranKoru = false, donusum = {} }) {
  const don = new THREE.Group(); don.name = 'donusum';
  don.add(sahne);
  don.rotation.set(
    THREE.MathUtils.degToRad(donusum.egimX || 0),
    THREE.MathUtils.degToRad(donusum.rotY || 0),
    THREE.MathUtils.degToRad(donusum.egimZ || 0), 'YXZ');
  const olc = new THREE.Group(); olc.name = 'olcek';
  olc.add(don);
  const kok = new THREE.Group(); kok.name = 'urun';
  kok.add(olc);
  const ham = kutuHesapla(don);
  const hamBoyut = ham.getSize(new THREE.Vector3());
  const W = olcuCm.genislik / 100, H = olcuCm.yukseklik / 100, D = olcuCm.derinlik / 100;
  const s = new THREE.Vector3(1, 1, 1);
  const g = (v) => (v > 1e-9 ? v : 1e-9);
  if (oranKoru) s.setScalar(W / g(hamBoyut.x));
  else s.set(W / g(hamBoyut.x), H / g(hamBoyut.y), D / g(hamBoyut.z));
  olc.scale.copy(s);
  const merkez = ham.getCenter(new THREE.Vector3()).multiply(s);
  const min = ham.min.clone().multiply(s);
  if (yerlesim === 'duvar') olc.position.set(-merkez.x, -merkez.y, -min.z); // arka yuz z=0, orijin arka yuz ortasi
  else olc.position.set(-merkez.x, -min.y, -merkez.z); // taban y=0, orijin taban ortasi
  const son = kutuHesapla(kok).getSize(new THREE.Vector3());
  return { kok, hamBoyut, olcek: s, sonBoyut: son };
}

/** Modelin kendi orani ile onayli olcu orani %15'ten fazla farkli mi? */
export function oranKontrol(hamBoyut, olcuCm) {
  const W = olcuCm.genislik;
  const k = W / Math.max(1e-9, hamBoyut.x); // genislige gore tek olcek (cm / birim)
  const tahminiY = hamBoyut.y * k, tahminiD = hamBoyut.z * k;
  const farklar = [];
  const fark = (a, b) => Math.abs(a - b) / Math.max(1e-9, b);
  const fmt = (cm) => (cm >= 100 ? (cm / 100).toFixed(2).replace(/\.?0+$/, '') + ' m' : Math.round(cm) + ' cm');
  if (fark(tahminiY, olcuCm.yukseklik) > ORAN_ESIGI) {
    farklar.push({ eksen: 'yukseklik', model: tahminiY, onayli: olcuCm.yukseklik,
      metin: `Model ${fmt(W)} genişlikte ${fmt(tahminiY)} yükseklik çıkıyor, sen ${fmt(olcuCm.yukseklik)} dedin.` });
  }
  if (olcuCm.derinlik && fark(tahminiD, olcuCm.derinlik) > ORAN_ESIGI) {
    farklar.push({ eksen: 'derinlik', model: tahminiD, onayli: olcuCm.derinlik,
      metin: `Model ${fmt(W)} genişlikte ${fmt(tahminiD)} derinlik çıkıyor, sen ${fmt(olcuCm.derinlik)} dedin.` });
  }
  return farklar;
}

/** Egik duran kutu benzeri mobilyayi Y ekseninde hizala: taban izdusumu alanini en aza indiren aci */
export function otomatikYHizasi(sahne) {
  sahne.updateMatrixWorld(true);
  const noktalar = [];
  const v = new THREE.Vector3();
  sahne.traverse((o) => {
    if (!o.isMesh) return;
    const p = o.geometry.attributes.position;
    const adim = Math.max(1, Math.floor(p.count / 4000));
    for (let i = 0; i < p.count; i += adim) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); noktalar.push(v.x, v.z); }
  });
  let enAci = 0, enAlan = Infinity;
  for (let a = -45; a < 45; a += 0.5) {
    const r = THREE.MathUtils.degToRad(a), c = Math.cos(r), s = Math.sin(r);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < noktalar.length; i += 2) {
      const x = noktalar[i] * c - noktalar[i + 1] * s, z = noktalar[i] * s + noktalar[i + 1] * c;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    const alan = (x1 - x0) * (z1 - z0);
    if (alan < enAlan - 1e-12) { enAlan = alan; enAci = a; }
  }
  return enAci;
}

export async function glbDisaAktar(nesne, maxTextureSize = 2048) {
  const ab = await new GLTFExporter().parseAsync(nesne, { binary: true, maxTextureSize, onlyVisible: true });
  return new Blob([ab], { type: 'model/gltf-binary' });
}

/** Tam akis: ham GLB -> normalize GLB */
export async function glbNormalize(hamBlob, secenek) {
  const sahne = await glbYukle(hamBlob);
  const sade = await sadelestir(sahne);
  const n = normalizeEt(sahne, secenek);
  const blob = await glbDisaAktar(n.kok);
  return { ...n, blob, sade, oranFarklari: oranKontrol(n.hamBoyut, secenek.olcuCm) };
}
