// Odamda Gor (AR): model-viewer ayarlari, USDZ (duvar icin dikey duzlem sabitleme), QR kod.
import * as THREE from 'three';
import { USDZExporter } from 'three/addons/exporters/USDZExporter.js';
import { glbYukle, glbDisaAktar, kutuHesapla } from './olcek.js';
import { olcuGeometrisi } from './olcu-cizgi.js';

export function cihaz() {
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /Android/.test(ua);
  const mobil = ios || android;
  const safari = ios && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|GSA\//.test(ua);
  return { ios, android, mobil, safari };
}

/**
 * AR icin GLB (istege bagli olcu cizgileri) ve USDZ uret.
 * @returns {Promise<{glb:Blob, usdz:Blob}>}
 */
export async function arDosyalari(glbBlob, { yerlesim = 'zemin', olcuCizgi = false } = {}) {
  const sahne = await glbYukle(glbBlob);
  if (olcuCizgi) sahne.add(olcuGeometrisi(kutuHesapla(sahne), yerlesim));
  const glb = olcuCizgi ? await glbDisaAktar(sahne) : glbBlob;
  const usdz = await usdzUret(sahne, yerlesim);
  return { glb, usdz };
}

export async function usdzUret(sahne, yerlesim = 'zemin') {
  // USDZ yalnizca MeshStandardMaterial destekler; digerlerini (orn. unlit) donustur
  sahne.traverse((o) => {
    if (!o.isMesh) return;
    const donustur = (m) => {
      if (m.isMeshStandardMaterial) return m;
      const y = new THREE.MeshStandardMaterial({ color: m.color, map: m.map || null, transparent: m.transparent, opacity: m.opacity, side: m.side, roughness: 1, metalness: 0 });
      if (m.isMeshBasicMaterial) { y.emissive = m.color ? m.color.clone() : new THREE.Color(1, 1, 1); y.emissiveMap = m.map || null; }
      return y;
    };
    o.material = Array.isArray(o.material) ? o.material.map(donustur) : donustur(o.material);
  });
  const ab = await new USDZExporter().parseAsync(sahne, {
    maxTextureSize: 2048,
    includeAnchoringProperties: true,
    ar: {
      anchoring: { type: 'plane' },
      planeAnchoring: { alignment: yerlesim === 'duvar' ? 'vertical' : 'horizontal' },
    },
  });
  return new Blob([ab], { type: 'model/vnd.usdz+zip' });
}

/** model-viewer elementini AR icin ayarla */
export function arAyarla(mv, { glbUrl, usdzUrl, yerlesim }) {
  mv.setAttribute('src', glbUrl);
  if (usdzUrl) mv.setAttribute('ios-src', usdzUrl);
  mv.setAttribute('ar', '');
  mv.setAttribute('ar-modes', 'webxr scene-viewer quick-look');
  mv.setAttribute('ar-scale', 'fixed'); // olcek sabit, kullanici buyutup kucultemez
  mv.setAttribute('ar-placement', yerlesim === 'duvar' ? 'wall' : 'floor');
  mv.setAttribute('camera-controls', '');
  mv.setAttribute('shadow-intensity', '1');
}

export async function qrSvg(metin) {
  const mod = await import('qrcode-generator');
  const qrcode = mod.default || mod;
  const qr = qrcode(0, 'M');
  qr.addData(metin);
  qr.make();
  return qr.createDataURL(6, 2);
}
