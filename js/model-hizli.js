// Hizli mod ve duvar urunleri: fotograf + olcu ile kutu / pano / ayakli kutu / cerceve.
import * as THREE from 'three';
import { resimYukle } from './perspektif.js';
import { kenarSeritleri } from './arkaplan.js';

export const SEKILLER = {
  kutu: 'Kutu',
  pano: 'Pano (2 cm)',
  ayakli: 'Ayaklı kutu',
  cerceve: 'Çerçeve (duvar)',
};
export const MALZEMELER = { mat: 0.9, yari: 0.5, parlak: 0.15 };

async function doku(blob) {
  const img = await resimYukle(blob);
  const t = new THREE.Texture(img);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = true;
  t.needsUpdate = true;
  return t;
}
function canvasDoku(c) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * @param {Blob} onFoto duz on yuz fotografi (kirpilmis / perspektifi duzeltilmis)
 * @param {{sekil, genislikCm, yukseklikCm, derinlikCm, yanRenk, kenarUzat, malzeme, ayakCm}} a
 * @returns {Promise<THREE.Group>} zemin: taban y=0 orijin taban ortasi, on +Z; cerceve: arka yuz z=0
 */
export async function hizliModel(onFoto, a) {
  const sekil = a.sekil || 'kutu';
  const W = a.genislikCm / 100, H = a.yukseklikCm / 100;
  let D = (a.derinlikCm || (sekil === 'pano' ? 2 : sekil === 'cerceve' ? 3 : 40)) / 100;
  if (sekil === 'pano') D = (a.derinlikCm || 2) / 100;
  const rough = MALZEMELER[a.malzeme] ?? MALZEMELER.mat;
  const yan = new THREE.Color(a.yanRenk || '#8a8a8a');
  const on = await doku(onFoto);
  const onMat = new THREE.MeshStandardMaterial({ map: on, roughness: rough, metalness: 0 });
  const yanMat = () => new THREE.MeshStandardMaterial({ color: yan, roughness: rough, metalness: 0 });
  let seritler = null;
  if (a.kenarUzat) seritler = await kenarSeritleri(onFoto);
  const yanMatDoku = (c) => (c ? new THREE.MeshStandardMaterial({ map: canvasDoku(c), roughness: rough, metalness: 0 }) : yanMat());
  // BoxGeometry yuz sirasi: +X, -X, +Y, -Y, +Z(on), -Z(arka)
  const malzemeler = [
    yanMatDoku(seritler?.sag), yanMatDoku(seritler?.sol), yanMatDoku(seritler?.ust), yanMatDoku(seritler?.alt), onMat, yanMat(),
  ];
  const grup = new THREE.Group(); grup.name = 'urun';
  const ayakH = sekil === 'ayakli' ? Math.min(H * 0.6, (a.ayakCm ?? 10) / 100) : 0;
  const govdeH = H - ayakH;
  const govde = new THREE.Mesh(new THREE.BoxGeometry(W, govdeH, D), malzemeler);
  govde.name = 'govde';
  if (sekil === 'cerceve') {
    govde.position.set(0, 0, D / 2); // arka yuz z=0, orijin arka yuz ortasi
  } else {
    govde.position.set(0, ayakH + govdeH / 2, 0);
  }
  grup.add(govde);
  if (ayakH > 0) {
    const r = Math.min(0.025, W * 0.04, D * 0.08);
    const ayakMat = new THREE.MeshStandardMaterial({ color: yan.clone().multiplyScalar(0.6), roughness: 0.6 });
    const ic = Math.max(r, Math.min(0.05, W * 0.06));
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const ayak = new THREE.Mesh(new THREE.CylinderGeometry(r, r, ayakH, 16), ayakMat);
      ayak.position.set(x * (W / 2 - ic), ayakH / 2, z * (D / 2 - ic));
      grup.add(ayak);
    }
  }
  return grup;
}
