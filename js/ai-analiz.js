// Adim A: Olcu ve urun analizi (Google Gemini, ucretsiz katman, tarayicidan dogrudan).
const API = 'https://generativelanguage.googleapis.com/v1beta';

export const STANDART_CERCEVELER = [
  [10, 15], [13, 18], [15, 20], [18, 24], [20, 25], [21, 30], [24, 30], [30, 40], [30, 45],
  [35, 50], [40, 50], [40, 60], [50, 70], [60, 80], [60, 90], [70, 100], [50, 50], [30, 30], [40, 40],
];

function blobB64(blob) {
  return new Promise((coz, red) => {
    const r = new FileReader();
    r.onload = () => coz(String(r.result).split(',')[1]);
    r.onerror = () => red(r.error);
    r.readAsDataURL(blob);
  });
}

function istem(girilen, yerlesimIpucu) {
  const g = (k) => (girilen[k] ? `${girilen[k]} cm (KULLANICI GIRDI, AYNEN KULLAN)` : 'bos (tahmin et)');
  return `Sen bir mobilya ve dekorasyon olcu uzmanisin. Fotograftaki urunu analiz et.
Kullanicinin girdigi olculer:
- genislik: ${g('genislik')}
- yukseklik: ${g('yukseklik')}
- derinlik: ${g('derinlik')}
${yerlesimIpucu ? `Kullanici yerlesim turu olarak "${yerlesimIpucu}" secti.` : ''}
Kurallar:
1. Kullanicinin girdigi olcu varsa aynen kullan; sadece bos alanlari tahmin et. Bos alanlari, girilen olcuden fotograftaki gorunur orana gore turet.
2. Fotografta olcu yazisi (etiket, urun sayfasi, olcu tablosu) varsa once onu kullan ve fotoIcindekiYazi alanina yaz.
3. Cerceve/tablo/ayna/posterde standart boylara (13x18, 21x30, 30x40, 50x70 cm vb.) yakinsa en yakin standart boyu oner.
4. Duvar urunlerinde derinlik bilinmiyorsa 3 cm kullan.
5. Olculer urunun dis olculeridir (cm). genislik = soldan saga (on yuz), yukseklik = zeminden en ust noktaya, derinlik = onden arkaya.
6. Fotografta birden fazla ayri urun varsa "urunler" dizisinde her birini kutu ile listele; tek urunse urunler dizisini bos birak.
7. "noktalar": urunun fotograftaki koseleri, 0-1000 normalize [x,y] (sol ust 0,0).
   onAltSol, onAltSag, onUstSol: on yuzun koseleri; arkaAltSag: sag arka alt kose (gorunmuyorsa tahmin et). "kutu": [x0,y0,x1,y1] urunun cevresi.
8. aciklama kisa Turkce olsun (renk, malzeme, kapak/cekmece, ayak tipi, cerceve profili, paspartu var mi).
Sadece su JSON'u dondur:
{"yerlesim":"zemin|duvar","urunTuru":"","aciklama":"","tahminiOlcuCm":{"genislik":0,"yukseklik":0,"derinlik":0},
"alanGuveni":{"genislik":"dusuk|orta|yuksek","yukseklik":"dusuk|orta|yuksek","derinlik":"dusuk|orta|yuksek"},
"olcuDayanagi":"","fotoIcindekiYazi":"","gorunurOran":{"genislik/yukseklik":0,"derinlik/genislik":0},
"uyari":"","kutu":[0,0,1000,1000],"noktalar":{"onAltSol":[0,0],"onAltSag":[0,0],"onUstSol":[0,0],"arkaAltSag":[0,0]},
"urunler":[{"ad":"","kutu":[0,0,0,0]}]}`;
}

function jsonCikar(metin) {
  const t = String(metin || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  try { return JSON.parse(t); } catch { /* devam */ }
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
  throw new Error('AI yaniti JSON degil');
}

export async function modelleriListele(anahtar) {
  const r = await fetch(`${API}/models?pageSize=200`, { headers: { 'x-goog-api-key': anahtar } });
  if (!r.ok) throw new Error(await hataMetni(r));
  const j = await r.json();
  return (j.models || [])
    .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map((m) => m.name.replace(/^models\//, ''));
}

async function hataMetni(r) {
  let m = `HTTP ${r.status}`;
  try { const j = await r.json(); if (j.error?.message) m += ': ' + j.error.message; } catch { /* yok */ }
  if (r.status === 429) m = 'Gemini ücretsiz kotası doldu (429). Bir süre sonra tekrar dene. ' + m;
  if (r.status === 400 || r.status === 403) m = 'Gemini anahtarı veya model adı hatalı olabilir. ' + m;
  return m;
}

/**
 * @param {Blob} foto JPEG
 * @param {{genislik?:number,yukseklik?:number,derinlik?:number}} girilen
 */
export async function analizEt(foto, girilen, { anahtar, model, yerlesimIpucu, sinyal } = {}) {
  if (globalThis.__arTest?.analiz) return sonIsle(await globalThis.__arTest.analiz(foto, girilen), girilen);
  if (!anahtar) throw new Error('Gemini API anahtarı yok. Ayarlar ekranından ekle.');
  const govde = {
    contents: [{ role: 'user', parts: [
      { inline_data: { mime_type: foto.type || 'image/jpeg', data: await blobB64(foto) } },
      { text: istem(girilen, yerlesimIpucu) },
    ] }],
    generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
  };
  const r = await fetch(`${API}/models/${encodeURIComponent(model || 'gemini-flash-latest')}:generateContent`, {
    method: 'POST', signal: sinyal,
    headers: { 'content-type': 'application/json', 'x-goog-api-key': anahtar },
    body: JSON.stringify(govde),
  });
  if (!r.ok) throw new Error(await hataMetni(r));
  const j = await r.json();
  const metin = j.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  if (!metin) throw new Error('Gemini boş yanıt döndü' + (j.promptFeedback?.blockReason ? ` (${j.promptFeedback.blockReason})` : ''));
  return sonIsle(jsonCikar(metin), girilen);
}

const sayi = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };

// Kullanici girdisi her zaman AI'in onune gecer; bos alanlari oranla turet.
export function sonIsle(a, girilen = {}) {
  a = a || {};
  if (a.__ham) a = a.__ham; // tekrar islenirse ham AI yanitindan basla
  const ham = a;
  const t = a.tahminiOlcuCm || {};
  const oran = a.gorunurOran || {};
  const gy = sayi(oran['genislik/yukseklik']);
  const dg = sayi(oran['derinlik/genislik']);
  const olcu = { genislik: sayi(t.genislik), yukseklik: sayi(t.yukseklik), derinlik: sayi(t.derinlik) };
  const kaynak = {};
  const guven = { genislik: 'orta', yukseklik: 'orta', derinlik: 'orta', ...(a.alanGuveni || {}) };
  for (const k of ['genislik', 'yukseklik', 'derinlik']) {
    if (sayi(girilen[k])) { olcu[k] = sayi(girilen[k]); kaynak[k] = 'elle'; guven[k] = 'yuksek'; }
    else kaynak[k] = a.fotoIcindekiYazi ? 'etiket' : 'ai';
  }
  // Girilen olcuden oranla tureyenler
  if (kaynak.genislik === 'elle' && kaynak.yukseklik !== 'elle' && gy && !a.fotoIcindekiYazi) olcu.yukseklik = yuvarla(olcu.genislik / gy);
  if (kaynak.yukseklik === 'elle' && kaynak.genislik !== 'elle' && gy && !a.fotoIcindekiYazi) olcu.genislik = yuvarla(olcu.yukseklik * gy);
  if (kaynak.derinlik !== 'elle' && dg && (kaynak.genislik === 'elle' || kaynak.yukseklik === 'elle') && !a.fotoIcindekiYazi) {
    olcu.derinlik = yuvarla(olcu.genislik * dg);
  }
  const yerlesim = a.yerlesim === 'duvar' ? 'duvar' : 'zemin';
  if (yerlesim === 'duvar' && !olcu.derinlik) olcu.derinlik = 3;
  let standart = null;
  if (yerlesim === 'duvar' && olcu.genislik && olcu.yukseklik) standart = enYakinStandart(olcu.genislik, olcu.yukseklik);
  return {
    ...a,
    __ham: ham,
    yerlesim,
    olcu, kaynak, guven, standartOneri: standart,
    oran: { gy: gy || (olcu.yukseklik ? olcu.genislik / olcu.yukseklik : 0), dg: dg || (olcu.genislik ? olcu.derinlik / olcu.genislik : 0) },
    urunler: Array.isArray(a.urunler) ? a.urunler.filter((u) => Array.isArray(u?.kutu) && u.kutu.length === 4 && u.kutu[2] > u.kutu[0]) : [],
  };
}

export const yuvarla = (v) => Math.round(v * 2) / 2;

export function enYakinStandart(g, y) {
  let en = null, enFark = Infinity;
  for (const [a, b] of STANDART_CERCEVELER) {
    for (const [sg, sy] of [[a, b], [b, a]]) {
      const fark = Math.abs(sg - g) / sg + Math.abs(sy - y) / sy;
      if (fark < enFark) { enFark = fark; en = { genislik: sg, yukseklik: sy }; }
    }
  }
  return enFark < 0.2 ? en : null; // toplam %20 icindeyse oner
}
