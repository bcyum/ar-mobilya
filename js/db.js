// IndexedDB "ar-mobilya": urunler ve duvarDuzenleri store'lari.
const DB_ADI = 'ar-mobilya';
const SURUM = 1;
let dbSoz = null;

function ac() {
  if (dbSoz) return dbSoz;
  dbSoz = new Promise((coz, red) => {
    const istek = indexedDB.open(DB_ADI, SURUM);
    istek.onupgradeneeded = () => {
      const db = istek.result;
      if (!db.objectStoreNames.contains('urunler')) db.createObjectStore('urunler', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('duvarDuzenleri')) db.createObjectStore('duvarDuzenleri', { keyPath: 'id' });
    };
    istek.onsuccess = () => coz(istek.result);
    istek.onerror = () => red(istek.error);
  });
  return dbSoz;
}

async function islem(store, mod, fn) {
  const db = await ac();
  return new Promise((coz, red) => {
    const tx = db.transaction(store, mod);
    const s = tx.objectStore(store);
    let sonuc;
    const r = fn(s);
    if (r) r.onsuccess = () => { sonuc = r.result; };
    tx.oncomplete = () => coz(sonuc);
    tx.onerror = () => red(tx.error);
    tx.onabort = () => red(tx.error);
  });
}

export function yeniId() {
  return (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
}

export const tumu = (store) => islem(store, 'readonly', (s) => s.getAll())
  .then((l) => (l || []).sort((a, b) => (a.olusturma || 0) - (b.olusturma || 0)));
export const getir = (store, id) => islem(store, 'readonly', (s) => s.get(id));
export const sil = (store, id) => islem(store, 'readwrite', (s) => s.delete(id));
export async function kaydet(store, kayit) {
  const simdi = Date.now();
  if (!kayit.id) kayit.id = yeniId();
  if (!kayit.olusturma) kayit.olusturma = simdi;
  kayit.guncelleme = simdi;
  await islem(store, 'readwrite', (s) => s.put(kayit));
  return kayit;
}
export async function kopyala(store, id) {
  const k = await getir(store, id);
  if (!k) return null;
  const yeni = { ...k, id: yeniId(), ad: k.ad + ' (kopya)', olusturma: 0 };
  return kaydet(store, yeni);
}

// ---- Disa / ice aktar (bloblar base64) ----
function blobB64(blob) {
  return new Promise((coz, red) => {
    const r = new FileReader();
    r.onload = () => coz(r.result); // data:...;base64,...
    r.onerror = () => red(r.error);
    r.readAsDataURL(blob);
  });
}
async function b64Blob(dataUrl) {
  const [bas, veri] = dataUrl.split(',');
  const tur = (bas.match(/data:([^;]*)/) || [])[1] || 'application/octet-stream';
  const ikili = atob(veri);
  const dizi = new Uint8Array(ikili.length);
  for (let i = 0; i < ikili.length; i++) dizi[i] = ikili.charCodeAt(i);
  return new Blob([dizi], { type: tur });
}
async function kodla(deger) {
  if (deger instanceof Blob) return { __blob: await blobB64(deger) };
  if (Array.isArray(deger)) return Promise.all(deger.map(kodla));
  if (deger && typeof deger === 'object') {
    const o = {};
    for (const [k, v] of Object.entries(deger)) o[k] = await kodla(v);
    return o;
  }
  return deger;
}
async function coz(deger) {
  if (deger && typeof deger === 'object' && typeof deger.__blob === 'string') return b64Blob(deger.__blob);
  if (Array.isArray(deger)) return Promise.all(deger.map(coz));
  if (deger && typeof deger === 'object') {
    const o = {};
    for (const [k, v] of Object.entries(deger)) o[k] = await coz(v);
    return o;
  }
  return deger;
}
export async function disaAktar() {
  const veri = {
    uygulama: 'ar-mobilya', surum: 1, tarih: new Date().toISOString(),
    urunler: await kodla(await tumu('urunler')),
    duvarDuzenleri: await kodla(await tumu('duvarDuzenleri')),
  };
  return new Blob([JSON.stringify(veri)], { type: 'application/json' });
}
export async function iceAktar(metin) {
  const veri = JSON.parse(metin);
  if (veri.uygulama !== 'ar-mobilya') throw new Error('Bu dosya AR Önizleme yedeği değil.');
  let n = 0;
  for (const store of ['urunler', 'duvarDuzenleri']) {
    for (const k of veri[store] || []) {
      const kayit = await coz(k);
      await islem(store, 'readwrite', (s) => s.put(kayit));
      n++;
    }
  }
  return n;
}
