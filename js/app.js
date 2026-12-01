// AR Onizleme - ana uygulama (ekranlar ve akislar)
import * as db from './db.js';
import { analizEt, sonIsle, modelleriListele, yuvarla, enYakinStandart } from './ai-analiz.js';
import { uret3D, SERVISLER, hfTokenTest, spaceDurumu } from './ai-3d.js';
import { fotoHazirla, kucukResim, kirp, kirpmaArayuzu } from './crop.js';
import { resimYukle, koseleriBul, koseDuzenleyici, duzelt, tahminiOran, varsayilanKoseler } from './perspektif.js';
import { kenarRengi } from './arkaplan.js';
import { glbNormalize, glbYukle, glbDisaAktar, otomatikYHizasi, normalizeEt } from './olcek.js';
import { hotspotOlcu } from './olcu-cizgi.js';
import { hizliModel, SEKILLER } from './model-hizli.js';
import { SABLONLAR, sablonUygula, ortala, disOlcu, araliklar, duzenEditoru, duzenResmi, duzenBirlestir } from './duvar-duzeni.js';
import { arDosyalari, arAyarla, cihaz, qrSvg, usdzUret } from './ar.js';

const ana = document.getElementById('ana');
const $ = (s, k = ana) => k.querySelector(s);
const $$ = (s, k = ana) => [...k.querySelectorAll(s)];
const kacis = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cmYaz = (v) => (v == null || v === '' ? '' : String(Math.round(v * 10) / 10));
const tarihYaz = (t) => new Date(t).toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' });

// ---------------- Ayarlar (sadece bu cihazda, localStorage) ----------------
const AYAR_ANAHTARI = 'ar-mobilya-ayarlar';
const VARSAYILAN_AYAR = {
  geminiAnahtar: '', geminiModel: 'gemini-flash-latest', hfToken: '', servis3d: 'hunyuan3d-2',
  uretimBeklemeden: true, oranKoru: false, arOlcuCizgi: false, oranKilidi: true,
};
function ayarlar() {
  try { return { ...VARSAYILAN_AYAR, ...JSON.parse(localStorage.getItem(AYAR_ANAHTARI) || '{}') }; } catch { return { ...VARSAYILAN_AYAR }; }
}
function ayarKaydet(degisiklik) {
  const a = { ...ayarlar(), ...degisiklik };
  try { localStorage.setItem(AYAR_ANAHTARI, JSON.stringify(a)); } catch { /* yok */ }
  return a;
}
function sayacArtir(tur) {
  const ay = new Date().toISOString().slice(0, 7);
  let s; try { s = JSON.parse(localStorage.getItem('ar-mobilya-sayac') || '{}'); } catch { s = {}; }
  if (s.ay !== ay) s = { ay, analiz: 0, uretim: 0, gpuSn: 0 };
  s[tur] = (s[tur] || 0) + 1;
  if (tur === 'uretim') s.gpuSn = (s.gpuSn || 0) + (SERVISLER[ayarlar().servis3d]?.gpuSn || 0);
  try { localStorage.setItem('ar-mobilya-sayac', JSON.stringify(s)); } catch { /* yok */ }
}
function sayac() {
  const ay = new Date().toISOString().slice(0, 7);
  try { const s = JSON.parse(localStorage.getItem('ar-mobilya-sayac') || '{}'); return s.ay === ay ? s : { ay, analiz: 0, uretim: 0, gpuSn: 0 }; } catch { return { ay, analiz: 0, uretim: 0, gpuSn: 0 }; }
}

// ---------------- Blob URL yonetimi ----------------
let ekranUrlleri = [];
function url(blob) { const u = URL.createObjectURL(blob); ekranUrlleri.push(u); return u; }
// Ekrandan cikinca URL'ler biraz gecikmeyle birakilir: model-viewer gibi bilesenlerin devam eden yuklemeleri hata vermesin
function urlleriTemizle() {
  const eski = ekranUrlleri; ekranUrlleri = [];
  setTimeout(() => eski.forEach((u) => URL.revokeObjectURL(u)), 20000);
}

// ---------------- Genel arayuz ----------------
const baslikEl = document.getElementById('baslik');
const geriBtn = document.getElementById('geriBtn');
let geriFn = null;
function ekran(baslik, html, geri = null) {
  urlleriTemizle();
  baslikEl.textContent = baslik;
  geriFn = geri;
  geriBtn.classList.toggle('gizli', !geri);
  ana.innerHTML = html;
  window.scrollTo(0, 0);
}
geriBtn.addEventListener('click', () => geriFn?.());
document.getElementById('ayarlarBtn').addEventListener('click', () => ayarlarEkrani());

export function modal(baslik, icerikHtml, butonlar) {
  const m = document.getElementById('modal');
  document.getElementById('modalBaslik').textContent = baslik;
  document.getElementById('modalIcerik').innerHTML = icerikHtml;
  const bk = document.getElementById('modalButonlar');
  bk.innerHTML = '';
  return new Promise((coz) => {
    for (const b of butonlar) {
      const e = document.createElement('button');
      e.textContent = b.metin;
      if (b.tur) e.className = b.tur;
      e.addEventListener('click', () => { m.classList.add('gizli'); coz(b.deger); });
      bk.appendChild(e);
    }
    m.classList.remove('gizli');
  });
}
let bildirimZaman;
function bildir(metin, sure = 2600) {
  const b = document.getElementById('bildirim');
  b.textContent = metin; b.classList.remove('gizli');
  clearTimeout(bildirimZaman);
  bildirimZaman = setTimeout(() => b.classList.add('gizli'), sure);
}
const cevrimdisi = document.getElementById('cevrimdisi');
const agDurumu = () => cevrimdisi.classList.toggle('gizli', navigator.onLine);
window.addEventListener('online', agDurumu); window.addEventListener('offline', agDurumu); agDurumu();

// ---------------- Ana ekran ----------------
let aktifSekme = 'urunler';
async function anaEkran(sekme = aktifSekme) {
  aktifSekme = sekme;
  ekran('AR Önizleme', `
    <div class="sekmeler" role="tablist">
      <button id="sekmeUrun" class="${sekme === 'urunler' ? 'secili' : ''}">Mobilyalar</button>
      <button id="sekmeDuzen" class="${sekme === 'duzenler' ? 'secili' : ''}">Duvar Düzenleri</button>
    </div>
    <div id="liste" class="kartlar"></div>
    <button class="yeni-btn birincil" id="yeniBtn">+ Yeni</button>`);
  $('#sekmeUrun').onclick = () => anaEkran('urunler');
  $('#sekmeDuzen').onclick = () => anaEkran('duzenler');
  $('#yeniBtn').onclick = () => (sekme === 'urunler' ? yeniUrun() : yeniDuzen());
  const liste = $('#liste');
  if (sekme === 'urunler') {
    const urunler = await db.tumu('urunler');
    if (!urunler.length) {
      liste.innerHTML = `<div class="bos"><p><b>Henüz ürün yok.</b></p><p>Bir mobilya ya da çerçeve fotoğrafı yükle, gerçek boyutunda odanda gör.</p><button class="birincil" id="bosYeni">+ Yeni ürün</button></div>`;
      $('#bosYeni').onclick = () => yeniUrun();
      return;
    }
    for (const u of urunler) {
      const k = document.createElement('div');
      k.className = 'kart urun-kart';
      k.dataset.id = u.id;
      k.innerHTML = `
        ${u.kucukResim ? `<img alt="" src="${url(u.kucukResim)}">` : '<div class="resimsiz"></div>'}
        <div><h3>${kacis(u.ad)}</h3>
          <div class="bilgi">${cmYaz(u.genislikCm)} x ${cmYaz(u.yukseklikCm)} x ${cmYaz(u.derinlikCm)} cm</div>
          <div class="bilgi">${u.yerlesim === 'duvar' ? 'Duvar' : 'Zemin'} · ${u.mod === 'ai' ? 'AI' : 'Hızlı'} · ${tarihYaz(u.olusturma)}</div></div>
        <div class="kart-butonlar">
          <button data-is="ac" class="birincil">Aç</button><button data-is="duzenle">Düzenle</button>
          <button data-is="kopyala">Kopyala</button><button data-is="sil" class="tehlike">Sil</button>
        </div>`;
      liste.appendChild(k);
    }
    liste.onclick = async (e) => {
      const b = e.target.closest('button[data-is]'); if (!b) return;
      const id = b.closest('.kart').dataset.id;
      const is = b.dataset.is;
      if (is === 'ac') urunAc(id);
      if (is === 'duzenle') urunDuzenle(id);
      if (is === 'kopyala') { await db.kopyala('urunler', id); bildir('Kopyalandı'); anaEkran(); }
      if (is === 'sil') {
        const u = await db.getir('urunler', id);
        const ok = await modal('Ürünü sil', `<p><b>${kacis(u?.ad)}</b> silinsin mi? Bu işlem geri alınamaz.</p>`,
          [{ metin: 'Vazgeç', deger: false }, { metin: 'Sil', deger: true, tur: 'birincil' }]);
        if (ok) { await db.sil('urunler', id); bildir('Silindi'); anaEkran(); }
      }
    };
  } else {
    const duzenler = await db.tumu('duvarDuzenleri');
    if (!duzenler.length) {
      liste.innerHTML = `<div class="bos"><p><b>Henüz duvar düzeni yok.</b></p><p>Kayıtlı çerçeve, ayna ve tablolardan bir galeri duvarı oluştur.</p><button class="birincil" id="bosYeni">+ Yeni Duvar Düzeni</button></div>`;
      $('#bosYeni').onclick = () => yeniDuzen();
      return;
    }
    const kb = document.createElement('div');
    kb.className = 'alt-butonlar';
    kb.innerHTML = '<button id="karsilastirBtn">Seçilenleri karşılaştır</button>';
    liste.appendChild(kb);
    for (const d of duzenler) {
      const ol = disOlcu((d.ogeler || []).map((o) => ({ ...o, w: o.w || 0, h: o.h || 0 })));
      const k = document.createElement('div');
      k.className = 'kart urun-kart'; k.dataset.id = d.id;
      k.innerHTML = `
        ${d.kucukResim ? `<img alt="" src="${url(d.kucukResim)}">` : '<div class="resimsiz"></div>'}
        <div><h3>${kacis(d.ad)}</h3>
          <div class="bilgi">${(d.ogeler || []).length} öğe · ${cmYaz(ol.g)} x ${cmYaz(ol.y)} cm</div>
          <div class="bilgi">Duvar düzeni · ${tarihYaz(d.olusturma)}</div>
          <label class="kucuk satir" style="flex-wrap:nowrap"><input type="checkbox" class="kars" style="flex:0 0 22px"> <span>Karşılaştır</span></label></div>
        <div class="kart-butonlar">
          <button data-is="ac" class="birincil">Aç</button><button data-is="duzenle">Düzenle</button>
          <button data-is="kopyala">Kopyala</button><button data-is="sil" class="tehlike">Sil</button>
        </div>`;
      liste.appendChild(k);
    }
    $('#karsilastirBtn').onclick = () => {
      const ids = $$('.kars').filter((c) => c.checked).map((c) => c.closest('.kart').dataset.id);
      if (ids.length < 2 || ids.length > 3) { bildir('Karşılaştırmak için 2 ya da 3 düzen seç'); return; }
      duzenKarsilastir(ids);
    };
    liste.onclick = async (e) => {
      const b = e.target.closest('button[data-is]'); if (!b) return;
      const id = b.closest('.kart').dataset.id;
      const is = b.dataset.is;
      if (is === 'ac') duzenAc(id);
      if (is === 'duzenle') duzenEkrani(await db.getir('duvarDuzenleri', id));
      if (is === 'kopyala') { await db.kopyala('duvarDuzenleri', id); bildir('Kopyalandı'); anaEkran('duzenler'); }
      if (is === 'sil') {
        const d = await db.getir('duvarDuzenleri', id);
        const ok = await modal('Düzeni sil', `<p><b>${kacis(d?.ad)}</b> silinsin mi? Bu işlem geri alınamaz.</p>`,
          [{ metin: 'Vazgeç', deger: false }, { metin: 'Sil', deger: true, tur: 'birincil' }]);
        if (ok) { await db.sil('duvarDuzenleri', id); bildir('Silindi'); anaEkran('duzenler'); }
      }
    };
  }
}

// ---------------- Yeni urun: Adim 1 ----------------
let taslak = null;
function yeniTaslak() {
  return {
    ad: '', yerlesim: 'zemin', yerlesimElle: false, mod: 'ai', foto: null, girilen: {},
    analiz: null, analizSoz: null, analizHata: null,
    glbHam: null, uretimSoz: null, uretimHata: null, uretimDurum: null, uretimIptal: null,
    koseler: null, fotoIslenmis: null, olcu: null, kaynak: {}, hizli: null,
    donusum: { rotY: 0, egimX: 0, egimZ: 0 }, oranKoru: ayarlar().oranKoru,
  };
}

function yeniUrun() {
  taslak = yeniTaslak();
  adim1();
}

function olcuAlanlari(degerler = {}, onEk = 'g') {
  return `<div class="uc-olcu">
    ${['genislik', 'yukseklik', 'derinlik'].map((k) => `
      <label class="alan" data-alan="${k}"><span>${{ genislik: 'Genişlik', yukseklik: 'Yükseklik', derinlik: 'Derinlik' }[k]} (cm)</span>
      <input id="${onEk}-${k}" inputmode="decimal" type="text" placeholder="${k === 'derinlik' && degerler.__duvar ? '3' : 'boş'}" value="${cmYaz(degerler[k])}"></label>`).join('')}
  </div>`;
}
function olcuOku(onEk = 'g') {
  const o = {};
  for (const k of ['genislik', 'yukseklik', 'derinlik']) {
    const v = $(`#${onEk}-${k}`)?.value.trim().replace(',', '.');
    if (v) {
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0.5 || n > 500) return { hata: `${k}: 0.5 ile 500 cm arasında olmalı` };
      o[k] = n;
    }
  }
  return o;
}

function adim1() {
  const t = taslak;
  ekran('Yeni ürün', `
    <div class="alan"><span>Fotoğraf</span>
      <input type="file" id="foto" accept="image/*">
      <div class="kucuk">Kamera, galeri, mağaza görseli ya da ürün sayfası ekran görüntüsü olabilir.</div>
    </div>
    <div id="onizleme" class="foto-kutu ${t.foto ? '' : 'gizli'}"><img id="fotoImg" alt=""></div>
    <div class="alan" style="margin-top:12px"><span>Yerleşim türü <span id="yerlesimAi" class="kucuk"></span></span>
      <div class="secenekler">
        <button id="yZemin" data-y="zemin">Zemin (mobilya)</button>
        <button id="yDuvar" data-y="duvar">Duvar (çerçeve, tablo, ayna...)</button>
      </div></div>
    <div id="ipucu" class="ipucu"></div>
    <div class="alan"><span>Ölçü (isteğe bağlı) — girdiğin ölçü her zaman AI tahmininin önüne geçer</span>
      <div id="olcuKap"></div></div>
    <div class="alan"><span>Ad (isteğe bağlı)</span><input id="ad" type="text" placeholder="örn. Salon TV ünitesi" value="${kacis(t.ad)}"></div>
    <div class="alan"><span>Mod</span>
      <div class="secenekler">
        <button id="mAi" data-m="ai">AI ile 3D (önerilen)</button>
        <button id="mHizli" data-m="hizli">Hızlı model</button>
      </div></div>
    <div id="adim1Hata"></div>
    <div class="alt-butonlar"><button class="birincil" id="devam" ${t.foto ? '' : 'disabled'}>Devam</button></div>`, () => anaEkran());

  const olcuCiz = () => { $('#olcuKap').innerHTML = olcuAlanlari({ ...t.girilen, __duvar: t.yerlesim === 'duvar' }); };
  const guncelle = () => {
    $$('[data-y]').forEach((b) => b.classList.toggle('secili', b.dataset.y === t.yerlesim));
    $$('[data-m]').forEach((b) => b.classList.toggle('secili', b.dataset.m === t.mod));
    $('#ipucu').textContent = t.yerlesim === 'duvar'
      ? 'Çekim ipucu: Tam karşıdan çek, dört köşesi görünsün.'
      : 'Çekim ipucu: 3/4 açıdan çek, önü ve bir yanı görünsün, ürün kesilmesin.';
    const d = $('#g-derinlik'); if (d) d.placeholder = t.yerlesim === 'duvar' ? '3' : 'boş';
  };
  olcuCiz(); guncelle();
  if (t.foto) $('#fotoImg').src = url(t.foto);
  $$('[data-y]').forEach((b) => b.onclick = () => { t.yerlesim = b.dataset.y; t.yerlesimElle = true; guncelle(); });
  $$('[data-m]').forEach((b) => b.onclick = () => { t.mod = b.dataset.m; guncelle(); });
  const yerlesimTahmini = () => {
    if (!t.analiz) return;
    $('#yerlesimAi').textContent = `(AI tahmini: ${t.analiz.yerlesim === 'duvar' ? 'duvar' : 'zemin'}${t.analiz.urunTuru ? ', ' + t.analiz.urunTuru : ''})`;
    if (!t.yerlesimElle) { t.yerlesim = t.analiz.yerlesim; guncelle(); }
  };
  $('#foto').onchange = async (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    try {
      t.foto = await fotoHazirla(f);
      t.analiz = null; t.analizHata = null; t.glbHam = null;
      $('#onizleme').classList.remove('gizli');
      $('#fotoImg').src = url(t.foto);
      $('#devam').disabled = false;
      // AI on secim: analiz hemen baslar (yerlesim tahmini icin)
      if (ayarlar().geminiAnahtar || globalThis.__arTest?.analiz) analizBaslat(yerlesimTahmini);
    } catch (err) { $('#adim1Hata').innerHTML = `<div class="hata">${kacis(err.message)}</div>`; }
  };
  if (t.analiz) yerlesimTahmini();
  $('#devam').onclick = () => {
    const o = olcuOku('g');
    if (o.hata) { $('#adim1Hata').innerHTML = `<div class="hata">${kacis(o.hata)}</div>`; return; }
    t.girilen = o;
    t.ad = $('#ad').value.trim();
    if (t.mod === 'ai') aiBaslat();
    else hizliEkran();
  };
}

function analizBaslat(bitince, girilen = {}) {
  const t = taslak;
  const a = ayarlar();
  const foto = t.foto;
  t.analizHata = null;
  t.analizGirilen = JSON.stringify(girilen);
  t.analizSoz = analizEt(foto, girilen, { anahtar: a.geminiAnahtar, model: a.geminiModel, yerlesimIpucu: t.yerlesimElle ? t.yerlesim : '' })
    .then((r) => { if (taslak === t && t.foto === foto) { t.analiz = r; sayacArtir('analiz'); bitince?.(r); } return r; })
    .catch((e) => { if (taslak === t) t.analizHata = e; throw e; });
  t.analizSoz.catch(() => {});
  return t.analizSoz;
}

function uretimBaslat() {
  const t = taslak;
  if (t.yerlesim !== 'zemin' || t.uretimSoz) return;
  const a = ayarlar();
  const iptal = new AbortController();
  t.uretimIptal = iptal; t.uretimHata = null; t.glbHam = null;
  t.uretimDurum = { durum: 'baslatiliyor', gecenSn: 0, tahminiSn: SERVISLER[a.servis3d]?.tahminiSn };
  t.uretimSoz = uret3D(t.foto, {
    servis: a.servis3d, token: a.hfToken, sinyal: iptal.signal,
    ilerleme: (d) => { t.uretimDurum = { ...t.uretimDurum, ...d }; uretimGoster(); },
  }).then((glb) => {
    if (taslak !== t) return;
    t.glbHam = glb; t.servis = a.servis3d; t.uretimDurum = { ...t.uretimDurum, durum: 'hazir' };
    sayacArtir('uretim'); uretimGoster(); t.uretimBitti?.();
  }).catch((e) => {
    if (taslak !== t) return;
    t.uretimHata = e; t.uretimDurum = { ...t.uretimDurum, durum: 'hata' }; uretimGoster(); t.uretimBitti?.();
  });
}
function uretimIptalEt() {
  const t = taslak;
  t?.uretimIptal?.abort();
  if (t) { t.uretimSoz = null; t.uretimIptal = null; }
}

function uretimGoster() {
  const kap = document.getElementById('uretimDurumu');
  const t = taslak;
  if (!kap || !t) return;
  const d = t.uretimDurum;
  if (!d) { kap.innerHTML = ''; return; }
  const metin = {
    baslatiliyor: 'Başlatılıyor', baglaniyor: 'Space\'e bağlanılıyor', kuyruk: `Kuyrukta${d.sira != null ? ' (sıra ' + d.sira + ')' : ''}`,
    isleniyor: 'İşleniyor', hazir: '3D model hazır', hata: '3D üretim başarısız', complete: 'Tamamlanıyor', generating: 'Üretiliyor',
  }[d.durum] || d.durum;
  const tahmini = d.tahminiSn || 120;
  const yuzde = d.durum === 'hazir' ? 100 : Math.min(95, Math.round(((d.gecenSn || 0) / tahmini) * 100));
  const kalan = Math.max(0, tahmini - (d.gecenSn || 0));
  kap.innerHTML = `
    <div class="kucuk" style="margin-bottom:4px">3D üretim: <b>${kacis(metin)}</b>${d.etiket && d.durum !== 'hazir' && d.durum !== 'hata' ? ' · ' + kacis(d.etiket) : ''}
    ${d.durum !== 'hazir' && d.durum !== 'hata' ? ` · %${yuzde} · ${d.gecenSn || 0} sn geçti${kalan ? ', tahmini ' + kalan + ' sn kaldı' : ', biraz daha sürebilir'}` : ''}</div>
    <div class="ilerleme ${d.durum === 'kuyruk' || d.durum === 'baglaniyor' ? 'belirsiz' : ''}"><div style="width:${yuzde}%"></div></div>
    ${t.uretimHata ? `<div class="hata">${kacis(t.uretimHata.message)}</div>
      <div class="alt-butonlar"><button id="tekrarDene">Tekrar dene</button><button id="hizliyaGec">Hızlı moda geç</button></div>` : ''}`;
  const td = document.getElementById('tekrarDene');
  if (td) td.onclick = () => { t.uretimSoz = null; uretimBaslat(); uretimGoster(); };
  const hg = document.getElementById('hizliyaGec');
  if (hg) hg.onclick = () => { t.mod = 'hizli'; hizliEkran(); };
}

// ---------------- AI akisi ----------------
function aiBaslat() {
  const t = taslak;
  const a = ayarlar();
  if (!a.geminiAnahtar && !globalThis.__arTest?.analiz) {
    modal('Gemini anahtarı yok', '<p>AI ölçü tahmini için Ayarlar ekranından ücretsiz Gemini API anahtarını ekle. Ya da Hızlı mod ile devam et.</p>',
      [{ metin: 'Ayarlar', deger: 'ayar' }, { metin: 'Hızlı mod', deger: 'hizli', tur: 'birincil' }])
      .then((s) => { if (s === 'ayar') ayarlarEkrani(); else { t.mod = 'hizli'; hizliEkran(); } });
    return;
  }
  // Girilen olcu varsa analiz bu olculerle (yeniden) yapilir: sadece bos alanlar tahmin edilir
  if (!t.analizSoz || (Object.keys(t.girilen).length && t.analizGirilen !== JSON.stringify(t.girilen))) analizBaslat(null, t.girilen);
  if (t.yerlesim === 'zemin' && a.uretimBeklemeden) uretimBaslat();
  olcuOnayEkrani({ sonra: 'ai' });
}

function noktaCizimi(analiz, olcu) {
  const n = analiz?.noktalar;
  const kutu = analiz?.kutu;
  const ok = (p) => Array.isArray(p) && p.length === 2 && p.every((v) => Number.isFinite(Number(v)));
  let G, Y, D;
  if (n && ok(n.onAltSol) && ok(n.onAltSag) && ok(n.onUstSol)) {
    G = [n.onAltSol, n.onAltSag]; Y = [n.onAltSol, n.onUstSol];
    if (ok(n.arkaAltSag)) D = [n.onAltSag, n.arkaAltSag];
  } else if (Array.isArray(kutu) && kutu.length === 4) {
    G = [[kutu[0], kutu[3]], [kutu[2], kutu[3]]]; Y = [[kutu[0], kutu[3]], [kutu[0], kutu[1]]];
  } else return '';
  const cizgi = (p, renk) => {
    if (!p) return '';
    const [a, b] = p;
    return `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${renk}" stroke-width="5" vector-effect="non-scaling-stroke" marker-start="url(#ok)" marker-end="url(#ok)"/>`;
  };
  // Etiketler HTML olarak (SVG preserveAspectRatio=none yaziyi bozmasin)
  const etiket = (p, ad, deger) => {
    if (!p) return '';
    const [a, b] = p;
    const mx = (Number(a[0]) + Number(b[0])) / 20, my = (Number(a[1]) + Number(b[1])) / 20;
    return `<span class="olcu-etiket foto-etiket" style="left:${mx}%;top:${my}%">${ad} ${cmYaz(deger)} cm</span>`;
  };
  return `<svg viewBox="0 0 1000 1000" preserveAspectRatio="none">
    <defs><marker id="ok" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#f59e0b"/></marker></defs>
    ${cizgi(G, '#f59e0b')}${cizgi(Y, '#f59e0b')}${cizgi(D, '#f59e0b')}</svg>
    ${etiket(G, 'G', olcu.genislik)}${etiket(Y, 'Y', olcu.yukseklik)}${etiket(D, 'D', olcu.derinlik)}`;
}

/** Adim B: Olcu onay ekrani. sonra: 'ai' | 'hizli' */
async function olcuOnayEkrani({ sonra }) {
  const t = taslak;
  ekran('Ölçü onayı', `
    <div id="cokluUrun"></div>
    <div class="foto-kutu" id="olcuFoto"><img id="olcuImg" alt=""><div id="olcuCizim"></div></div>
    <div id="analizDurum" class="kucuk" style="margin:8px 0">Ölçü ve ürün analizi yapılıyor...</div>
    <div id="olcuForm" class="gizli">
      <div id="aciklama" class="kucuk"></div>
      <div id="uyarilar"></div>
      <div id="olcuKap"></div>
      <label class="satir kucuk" style="flex-wrap:nowrap"><input type="checkbox" id="oranKilidi" style="flex:0 0 22px"> <span>Oran kilidi (bir ölçüyü değiştirince diğerleri fotoğraftaki orana göre güncellenir)</span></label>
      <div id="dayanak" class="ipucu"></div>
      <div id="standart"></div>
    </div>
    <div id="uretimDurumu" style="margin-top:12px"></div>
    <div class="alt-butonlar"><button class="birincil" id="onayla" disabled>Onayla</button></div>`,
  () => { uretimIptalEt(); adim1(); });
  $('#olcuImg').src = url(t.foto);
  uretimGoster();
  let analiz;
  try {
    analiz = await t.analizSoz;
  } catch (e) {
    if (taslak !== t) return;
    $('#analizDurum').innerHTML = `<div class="hata">Ölçü analizi başarısız: ${kacis(e.message)}</div>
      <div class="alt-butonlar"><button id="analizTekrar">Tekrar dene</button><button id="elleGir">Ölçüyü elle gir</button></div>`;
    $('#analizTekrar').onclick = () => { analizBaslat(null, t.girilen); olcuOnayEkrani({ sonra }); };
    $('#elleGir').onclick = () => { t.analiz = sonIsle({ yerlesim: t.yerlesim }, t.girilen); formuGoster(t.analiz); };
    return;
  }
  if (taslak !== t) return;
  // AI analizinin uzerine kullanicinin girdigi olculer (her zaman onde)
  const sonuc = sonIsle(analiz, t.girilen);
  if (!t.yerlesimElle) t.yerlesim = sonuc.yerlesim;
  if (sonuc.urunler.length > 1 && !t.urunSecildi) { cokluUrunSecimi(sonuc, sonra); return; }
  formuGoster(sonuc);

  function formuGoster(s) {
    $('#analizDurum').textContent = '';
    $('#olcuForm').classList.remove('gizli');
    $('#onayla').disabled = false;
    const olcu = { ...s.olcu };
    if (t.yerlesim === 'duvar' && !olcu.derinlik) olcu.derinlik = 3;
    $('#aciklama').innerHTML = s.urunTuru || s.aciklama ? `<b>${kacis(s.urunTuru || '')}</b> ${kacis(s.aciklama || '')}` : '';
    $('#uyarilar').innerHTML = s.uyari ? `<div class="uyari">${kacis(s.uyari)}</div>` : '';
    $('#dayanak').innerHTML = `<b>Dayanak:</b> ${kacis(s.olcuDayanagi || '—')}${s.fotoIcindekiYazi ? `<br><b>Fotoğraftaki yazı:</b> ${kacis(s.fotoIcindekiYazi)}` : ''}
      <br><span class="kucuk">Kaynak: G ${kaynakAdi(s.kaynak.genislik)}, Y ${kaynakAdi(s.kaynak.yukseklik)}, D ${kaynakAdi(s.kaynak.derinlik)}</span>`;
    $('#olcuKap').innerHTML = olcuAlanlari(olcu, 'o');
    for (const k of ['genislik', 'yukseklik', 'derinlik']) {
      if (s.guven[k] === 'dusuk' && s.kaynak[k] !== 'elle') $(`[data-alan="${k}"]`).classList.add('dusuk-guven');
    }
    $('#oranKilidi').checked = ayarlar().oranKilidi;
    $('#oranKilidi').onchange = (e) => ayarKaydet({ oranKilidi: e.target.checked });
    // Fotograftaki oran (AI'in gorunur orani), yoksa ilk olculerden
    const oran = {
      gy: s.oran.gy || (olcu.genislik && olcu.yukseklik ? olcu.genislik / olcu.yukseklik : 0),
      dg: s.oran.dg || (olcu.genislik && olcu.derinlik ? olcu.derinlik / olcu.genislik : 0),
    };
    const cizimiYenile = () => {
      const o = olcuOku('o');
      if (!o.hata) $('#olcuCizim').innerHTML = noktaCizimi(s, { ...olcu, ...o });
    };
    cizimiYenile();
    for (const k of ['genislik', 'yukseklik', 'derinlik']) {
      $(`#o-${k}`).addEventListener('input', () => {
        $(`[data-alan="${k}"]`).classList.remove('dusuk-guven');
        s.kaynak[k] = 'elle';
        if ($('#oranKilidi').checked) {
          const v = Number($(`#o-${k}`).value.replace(',', '.'));
          if (v > 0) {
            let g = k === 'genislik' ? v : k === 'yukseklik' ? v * oran.gy : (oran.dg ? v / oran.dg : 0);
            if (g > 0) {
              if (k !== 'genislik') $('#o-genislik').value = cmYaz(yuvarla(g));
              if (k !== 'yukseklik' && oran.gy) $('#o-yukseklik').value = cmYaz(yuvarla(g / oran.gy));
              if (k !== 'derinlik' && oran.dg && t.yerlesim !== 'duvar') $('#o-derinlik').value = cmYaz(yuvarla(g * oran.dg));
            }
          }
        }
        cizimiYenile();
      });
    }
    const standartGoster = () => {
      const o = olcuOku('o');
      const st = t.yerlesim === 'duvar' && o.genislik && o.yukseklik ? enYakinStandart(o.genislik, o.yukseklik) : null;
      $('#standart').innerHTML = st && (st.genislik !== o.genislik || st.yukseklik !== o.yukseklik)
        ? `<div class="uyari">Standart boya yakın: <b>${st.genislik} x ${st.yukseklik} cm</b> <button id="standartUygula">Uygula</button></div>` : '';
      const b = $('#standartUygula');
      if (b) b.onclick = () => { $('#o-genislik').value = st.genislik; $('#o-yukseklik').value = st.yukseklik; cizimiYenile(); standartGoster(); };
    };
    standartGoster();
    $('#olcuKap').addEventListener('change', standartGoster);
    $('#onayla').onclick = async () => {
      const o = olcuOku('o');
      if (o.hata) { bildir(o.hata); return; }
      if (!o.genislik || !o.yukseklik || (!o.derinlik && t.yerlesim !== 'duvar')) { bildir('Üç ölçü de dolu olmalı'); return; }
      if (t.yerlesim === 'duvar' && !o.derinlik) o.derinlik = 3;
      t.olcu = { genislik: o.genislik, yukseklik: o.yukseklik, derinlik: o.derinlik };
      t.kaynak = { ...s.kaynak };
      t.analiz = s;
      if (!t.ad) t.ad = s.urunTuru ? s.urunTuru.charAt(0).toUpperCase() + s.urunTuru.slice(1) : 'Ürün';
      if (sonra === 'hizli') { t.hizliOlcuGeri?.(); return; }
      if (t.yerlesim === 'duvar') { uretimIptalEt(); duvarKoseEkrani(); return; }
      if (!t.uretimSoz) uretimBaslat();
      modelBekle();
    };
  }
}

const kaynakAdi = (k) => ({ elle: 'elle', ai: 'AI', etiket: 'etiket/yazı' }[k] || '—');

function cokluUrunSecimi(sonuc, sonra) {
  const t = taslak;
  $('#analizDurum').textContent = '';
  $('#cokluUrun').innerHTML = '<div class="uyari">Fotoğrafta birden fazla ürün var. İstediğin ürünün üstüne dokun.</div>';
  const kutular = sonuc.urunler.map((u, i) => {
    const [x0, y0, x1, y1] = u.kutu;
    return `<rect data-i="${i}" x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="rgba(45,212,191,.2)" stroke="#14b8a6" stroke-width="4" vector-effect="non-scaling-stroke" style="cursor:pointer"/>
      <text x="${x0 + 10}" y="${y0 + 40}" font-size="34" fill="#fff" stroke="#000" stroke-width="1">${kacis(u.ad || 'Ürün ' + (i + 1))}</text>`;
  }).join('');
  $('#olcuCizim').innerHTML = `<svg viewBox="0 0 1000 1000" preserveAspectRatio="none">${kutular}</svg>`;
  $('#olcuCizim svg').addEventListener('click', async (e) => {
    const r = e.target.closest('rect'); if (!r) return;
    const u = sonuc.urunler[Number(r.dataset.i)];
    const k = u.kutu.map((v) => v / 1000);
    uretimIptalEt();
    t.foto = await kirp(t.foto, k, 0.06);
    t.urunSecildi = true;
    if (u.ad && !t.ad) t.ad = u.ad;
    analizBaslat(null, t.girilen);
    if (sonra === 'ai' && t.yerlesim === 'zemin' && ayarlar().uretimBeklemeden) uretimBaslat();
    olcuOnayEkrani({ sonra });
  });
}

async function modelBekle() {
  const t = taslak;
  ekran('3D model', `
    <div class="yanyana"><img id="bekleFoto" alt=""><div>
      <p>Onaylı ölçü: <b>${cmYaz(t.olcu.genislik)} x ${cmYaz(t.olcu.yukseklik)} x ${cmYaz(t.olcu.derinlik)} cm</b></p>
      <div id="uretimDurumu"></div></div></div>`, () => olcuOnayEkrani({ sonra: 'ai' }));
  $('#bekleFoto').src = url(t.foto);
  uretimGoster();
  const devam = async () => {
    if (taslak !== t) return;
    if (t.glbHam) {
      try { await onizlemeHazirla(); } catch (e) { $('#uretimDurumu').innerHTML += `<div class="hata">Model işlenemedi: ${kacis(e.message)}</div>`; }
    }
  };
  if (t.glbHam) return devam();
  t.uretimBitti = devam;
}

// ---------------- Duvar: 4 kose perspektif ----------------
async function duvarKoseEkrani(geri = () => olcuOnayEkrani({ sonra: 'ai' })) {
  const t = taslak;
  ekran('Köşe düzeltme', `
    <p class="kucuk">Çerçevenin dört köşesi otomatik bulundu. Gerekirse köşeleri sürükleyerek düzelt.</p>
    <div id="koseKap"></div>
    <div class="alt-butonlar"><button id="koseSifirla">Otomatik bul</button><button id="koseTam">Tüm fotoğraf</button>
    <button class="birincil" id="koseTamam">Düzelt ve devam et</button></div>`, geri);
  const img = await resimYukle(t.foto);
  img.src = url(t.foto);
  await new Promise((c) => (img.complete ? c() : (img.onload = c)));
  if (!t.koseler) t.koseler = koseleriBul(img);
  let duz = koseDuzenleyici($('#koseKap'), img, t.koseler, (k) => { t.koseler = k; });
  $('#koseSifirla').onclick = () => { t.koseler = koseleriBul(img); duz = koseDuzenleyici($('#koseKap'), img, t.koseler, (k) => { t.koseler = k; }); };
  $('#koseTam').onclick = () => { t.koseler = [[0, 0], [1, 0], [1, 1], [0, 1]]; duz = koseDuzenleyici($('#koseKap'), img, t.koseler, (k) => { t.koseler = k; }); };
  $('#koseTamam').onclick = async () => {
    $('#koseTamam').disabled = true;
    const oran = t.olcu?.genislik && t.olcu?.yukseklik ? t.olcu.genislik / t.olcu.yukseklik : tahminiOran(t.koseler, img.naturalWidth, img.naturalHeight);
    t.fotoIslenmis = await duzelt(img, t.koseler, oran);
    if (t.mod === 'hizli') { t.hizliKoseGeri?.(); return; }
    const renk = await kenarRengi(t.fotoIslenmis);
    t.hizli = { sekil: 'cerceve', yanRenk: renk, kenarUzat: true, malzeme: 'yari' };
    await onizlemeHazirla();
  };
}

// ---------------- Hizli mod ----------------
function hizliEkran() {
  const t = taslak;
  uretimIptalEt();
  t.mod = 'hizli';
  if (!t.hizli) t.hizli = { sekil: t.yerlesim === 'duvar' ? 'cerceve' : 'kutu', yanRenk: '#8a8a8a', kenarUzat: false, malzeme: 'mat', ayakCm: 10, perspektif: t.yerlesim === 'duvar' };
  const h = t.hizli;
  const olcu = t.olcu || { ...t.girilen };
  ekran('Hızlı model', `
    <div class="alan"><span>Kırpma: ürünün çevresini sürükleyerek seç (seçmezsen tüm fotoğraf)</span><div id="kirpKap"></div></div>
    <label class="satir kucuk" style="flex-wrap:nowrap"><input type="checkbox" id="perspektifAc" style="flex:0 0 22px" ${h.perspektif ? 'checked' : ''}> <span>4 köşe perspektif düzeltme (sonraki adımda)</span></label>
    <div class="alan" style="margin-top:12px"><span>Ölçü (cm)</span><div id="olcuKap"></div>
      <button id="aiTahmin" style="width:100%">AI ile ölçü tahmin et</button></div>
    <div class="alan"><span>Şekil</span><div class="secenekler">
      ${Object.entries(SEKILLER).map(([k, v]) => `<button data-sekil="${k}">${v}</button>`).join('')}</div></div>
    <div class="alan" id="ayakAlan"><span>Ayak yüksekliği (cm)</span><input id="ayakCm" inputmode="decimal" value="${cmYaz(h.ayakCm)}"></div>
    <div class="satir">
      <label class="alan"><span>Yan yüz rengi</span><input type="color" id="yanRenk" value="${h.yanRenk}"></label>
      <label class="alan satir kucuk" style="flex-wrap:nowrap"><input type="checkbox" id="kenarUzat" style="flex:0 0 22px" ${h.kenarUzat ? 'checked' : ''}> <span>Yanlara kenarı uzat</span></label>
    </div>
    <div class="alan"><span>Malzeme</span><div class="secenekler">
      <button data-mal="mat">Mat</button><button data-mal="yari">Yarı parlak</button><button data-mal="parlak">Parlak</button></div></div>
    <div id="hizliHata"></div>
    <div class="alt-butonlar"><button class="birincil" id="olustur">Model oluştur</button></div>`, () => adim1());
  $('#olcuKap').innerHTML = olcuAlanlari({ ...olcu, __duvar: t.yerlesim === 'duvar' }, 'h');
  let kirpma;
  resimYukle(t.foto).then((img) => { img.src = url(t.foto); kirpma = kirpmaArayuzu($('#kirpKap'), img); });
  const guncelle = () => {
    $$('[data-sekil]').forEach((b) => b.classList.toggle('secili', b.dataset.sekil === h.sekil));
    $$('[data-mal]').forEach((b) => b.classList.toggle('secili', b.dataset.mal === h.malzeme));
    $('#ayakAlan').classList.toggle('gizli', h.sekil !== 'ayakli');
  };
  guncelle();
  const formuOku = () => {
    h.perspektif = $('#perspektifAc').checked;
    h.yanRenk = $('#yanRenk').value; h.kenarUzat = $('#kenarUzat').checked;
    h.ayakCm = Number(($('#ayakCm').value || '10').replace(',', '.')) || 10;
    h.kirpKutu = kirpma?.kutu();
  };
  $$('[data-sekil]').forEach((b) => b.onclick = () => {
    h.sekil = b.dataset.sekil;
    if (h.sekil === 'cerceve') { t.yerlesim = 'duvar'; const d = $('#h-derinlik'); if (d && !d.value) d.value = '3'; }
    else t.yerlesim = 'zemin';
    if (h.sekil === 'pano') { const d = $('#h-derinlik'); if (d) d.value = '2'; }
    guncelle();
  });
  $$('[data-mal]').forEach((b) => b.onclick = () => { h.malzeme = b.dataset.mal; guncelle(); });
  $('#aiTahmin').onclick = () => {
    const o = olcuOku('h'); if (!o.hata) t.girilen = o;
    formuOku();
    if (!ayarlar().geminiAnahtar && !globalThis.__arTest?.analiz) { bildir('Önce Ayarlar\'dan Gemini anahtarı ekle'); return; }
    if (!t.analizSoz || (Object.keys(t.girilen).length && t.analizGirilen !== JSON.stringify(t.girilen))) analizBaslat(null, t.girilen);
    t.hizliOlcuGeri = () => hizliEkran();
    olcuOnayEkrani({ sonra: 'hizli' });
  };
  $('#olustur').onclick = async () => {
    formuOku();
    const o = olcuOku('h');
    if (o.hata) { $('#hizliHata').innerHTML = `<div class="hata">${kacis(o.hata)}</div>`; return; }
    if (h.sekil === 'cerceve' && !o.derinlik) o.derinlik = 3;
    if (h.sekil === 'pano' && !o.derinlik) o.derinlik = 2;
    if (!o.genislik || !o.yukseklik || !o.derinlik) { $('#hizliHata').innerHTML = '<div class="hata">Genişlik, yükseklik ve derinlik gerekli (ya da "AI ile ölçü tahmin et").</div>'; return; }
    t.olcu = o;
    for (const k of ['genislik', 'yukseklik', 'derinlik']) if (!t.kaynak[k] || t.girilen[k] === o[k]) t.kaynak[k] = t.kaynak[k] === 'ai' && t.analiz?.olcu?.[k] === o[k] ? 'ai' : 'elle';
    if (!t.ad) t.ad = h.sekil === 'cerceve' ? 'Çerçeve' : 'Ürün';
    $('#olustur').disabled = true;
    try {
      let kaynakFoto = t.foto;
      const k = h.kirpKutu;
      if (k && (k[0] > 0.001 || k[1] > 0.001 || k[2] < 0.999 || k[3] < 0.999)) kaynakFoto = await kirp(t.foto, k);
      if (h.perspektif) {
        const asil = t.foto;
        t.foto = kaynakFoto; t.koseler = null;
        t.hizliKoseGeri = async () => { t.foto = asil; await hizliOlustur(); };
        duvarKoseEkrani(() => { t.foto = asil; hizliEkran(); });
        return;
      }
      t.fotoIslenmis = kaynakFoto;
      await hizliOlustur();
    } catch (e) {
      $('#hizliHata').innerHTML = `<div class="hata">${kacis(e.message)}</div>`;
      $('#olustur').disabled = false;
    }
  };
}
async function hizliOlustur() {
  await onizlemeHazirla();
}

// ---------------- Model olusturma / normalize ----------------
async function modelOlustur(k) {
  // k: taslak ya da kayit benzeri {mod, yerlesim, olcu, glbHam, fotoIslenmis, hizli, donusum, oranKoru}
  const olcuCm = k.olcu;
  if (k.glbHam && k.yerlesim === 'zemin' && k.mod === 'ai') {
    const n = await glbNormalize(k.glbHam, { olcuCm, yerlesim: 'zemin', oranKoru: k.oranKoru, donusum: k.donusum });
    return { glb: n.blob, oranFarklari: n.oranFarklari, sade: n.sade };
  }
  const grup = await hizliModel(k.fotoIslenmis || k.foto, {
    sekil: k.hizli?.sekil || (k.yerlesim === 'duvar' ? 'cerceve' : 'kutu'),
    genislikCm: olcuCm.genislik, yukseklikCm: olcuCm.yukseklik, derinlikCm: olcuCm.derinlik,
    yanRenk: k.hizli?.yanRenk, kenarUzat: k.hizli?.kenarUzat, malzeme: k.hizli?.malzeme, ayakCm: k.hizli?.ayakCm,
  });
  if (k.yerlesim === 'zemin' && (k.donusum?.rotY || k.donusum?.egimX || k.donusum?.egimZ)) {
    const n = normalizeEt(grup, { olcuCm, yerlesim: 'zemin', donusum: k.donusum });
    return { glb: await glbDisaAktar(n.kok), oranFarklari: [] };
  }
  return { glb: await glbDisaAktar(grup), oranFarklari: [] };
}

async function onizlemeHazirla(kayitId = null) {
  const t = taslak;
  ekran('Önizleme', '<p>Model hazırlanıyor...</p><div class="ilerleme belirsiz"><div></div></div>');
  let sonuc = await modelOlustur(t);
  if (sonuc.oranFarklari?.length && !t.oranSoruldu) {
    t.oranSoruldu = true;
    const secim = await modal('Oran farkı',
      `${sonuc.oranFarklari.map((f) => `<p>${kacis(f.metin)}</p>`).join('')}<p><b>Esnetilsin mi?</b> Esnetirsen üç ölçü birebir tutar ama şekil bozulabilir. Oranı korursan genişliğe göre tek ölçek kullanılır.</p>`,
      [{ metin: 'Oranı koru', deger: 'koru' }, { metin: 'Esnet', deger: 'esnet', tur: 'birincil' }]);
    if (secim === 'koru') { t.oranKoru = true; sonuc = await modelOlustur(t); }
    else t.oranKoru = false;
  }
  t.glbNormalize = sonuc.glb;
  t.kayitId = kayitId ?? t.kayitId ?? null;
  onizlemeEkrani();
}

// ---------------- Adim F: Onizleme ----------------
function onizlemeEkrani() {
  const t = taslak;
  const zemin = t.yerlesim === 'zemin';
  const aiZemin = t.mod === 'ai' && zemin && t.glbHam;
  ekran(t.ad || 'Önizleme', `
    <div class="yanyana">
      <img id="karsiFoto" alt="Fotoğraf">
      <div><model-viewer id="mv" camera-controls max-camera-orbit="auto auto 100m" shadow-intensity="1" exposure="1" environment-image="neutral" interaction-prompt="none"
        camera-orbit="${zemin ? '30deg 70deg auto' : '0deg 85deg auto'}" ${t.yerlesim === 'duvar' ? '' : ''}></model-viewer></div>
    </div>
    <div id="boyutKontrol"></div>
    <div class="arac-cubugu">
      <label class="satir kucuk" style="flex-wrap:nowrap"><input type="checkbox" id="olcuAc" checked style="flex:0 0 22px"> <span>Ölçü çizgileri</span></label>
      ${aiZemin ? '<label class="satir kucuk" style="flex-wrap:nowrap"><input type="checkbox" id="oranKoru" style="flex:0 0 22px"> <span>Oran koru (genişliğe göre)</span></label>' : ''}
    </div>
    ${zemin ? `<details><summary>Hizalama</summary>
      <div class="arac-cubugu"><button id="rotSol">↺ 90°</button><button id="rotSag">↻ 90°</button>${aiZemin ? '<button id="otoHiza">Otomatik düzelt</button>' : ''}</div>
      <label class="alan"><span>Eğim (ileri/geri): <b id="egimXD">${t.donusum.egimX}</b>°</span><input type="range" id="egimX" min="-15" max="15" step="0.5" value="${t.donusum.egimX}"></label>
      <label class="alan"><span>Eğim (sağ/sol): <b id="egimZD">${t.donusum.egimZ}</b>°</span><input type="range" id="egimZ" min="-15" max="15" step="0.5" value="${t.donusum.egimZ}"></label>
      <div class="kucuk">Dönüş: ${t.donusum.rotY}° · Ürünün ön yüzü kameraya (+Z) bakmalı.</div>
    </details>` : ''}
    <div class="alt-butonlar">
      <button id="yenidenUret">Yeniden üret</button>
      <button id="kaydet" class="birincil">Kaydet</button>
      <button id="odamda">Odamda Gör</button>
    </div>`, () => anaEkran());
  $('#karsiFoto').src = url(t.fotoIslenmis || t.foto);
  const mv = $('#mv');
  mv.src = url(t.glbNormalize);
  const olcu = hotspotOlcu(mv, t.yerlesim);
  $('#olcuAc').onchange = (e) => olcu.goster(e.target.checked);
  mv.addEventListener('load', () => {
    const yorunge = mv.getCameraOrbit();
    mv.cameraOrbit = `${yorunge.theta}rad ${yorunge.phi}rad ${yorunge.radius * 1.3}m`;
    mv.jumpCameraToGoal();
    const d = mv.getDimensions();
    const fark = [Math.abs(d.x * 100 - t.olcu.genislik), Math.abs(d.y * 100 - t.olcu.yukseklik), Math.abs(d.z * 100 - t.olcu.derinlik)];
    const tamam = fark.every((f) => f <= 1);
    $('#boyutKontrol').innerHTML = `<div class="${tamam ? 'kucuk' : 'hata'}" id="boyutMetin">Ölçülen: ${(d.x).toFixed(3)} x ${(d.y).toFixed(3)} x ${(d.z).toFixed(3)} m
      · Onaylı: ${cmYaz(t.olcu.genislik)} x ${cmYaz(t.olcu.yukseklik)} x ${cmYaz(t.olcu.derinlik)} cm ${tamam ? '✓' : '— 1 cm\'den fazla fark var!' + (t.oranKoru ? ' (Oran koru açık)' : '')}</div>`;
  }, { once: true });
  const yeniden = async () => { await onizlemeHazirla(); };
  if ($('#oranKoru')) {
    $('#oranKoru').checked = !!t.oranKoru;
    $('#oranKoru').onchange = (e) => { t.oranKoru = e.target.checked; t.oranSoruldu = true; yeniden(); };
  }
  if (zemin) {
    $('#rotSol').onclick = () => { t.donusum.rotY = (t.donusum.rotY + 270) % 360; t.oranSoruldu = false; yeniden(); };
    $('#rotSag').onclick = () => { t.donusum.rotY = (t.donusum.rotY + 90) % 360; t.oranSoruldu = false; yeniden(); };
    const egim = (ad) => {
      const el = $('#' + ad);
      el.oninput = () => { $(`#${ad}D`).textContent = el.value; };
      el.onchange = () => { t.donusum[ad] = Number(el.value); yeniden(); };
    };
    egim('egimX'); egim('egimZ');
    if ($('#otoHiza')) {
      $('#otoHiza').onclick = async () => {
        const s = await glbYukle(t.glbHam);
        s.rotation.y = THREEdeg(t.donusum.rotY);
        const a = otomatikYHizasi(s);
        t.donusum.rotY = Math.round((t.donusum.rotY + a + 360) % 360 * 2) / 2;
        bildir(`Y ekseninde ${a.toFixed(1)}° düzeltildi`);
        yeniden();
      };
    }
  }
  $('#yenidenUret').onclick = async () => {
    if (t.mod === 'ai' && zemin) {
      const ok = await modal('Yeniden üret', '<p>3D model yeniden üretilsin mi? Ücretsiz günlük GPU kotandan düşer.</p>',
        [{ metin: 'Vazgeç', deger: false }, { metin: 'Üret', deger: true, tur: 'birincil' }]);
      if (!ok) return;
      t.uretimSoz = null; t.glbHam = null; t.oranSoruldu = false;
      uretimBaslat(); modelBekle();
    } else if (t.mod === 'ai') duvarKoseEkrani(() => onizlemeEkrani());
    else hizliEkran();
  };
  $('#kaydet').onclick = async () => {
    const kayit = await taslakKaydet();
    bildir('Kaydedildi');
    t.kayitId = kayit.id;
  };
  $('#odamda').onclick = async () => {
    arEkrani({ glb: t.glbNormalize, yerlesim: t.yerlesim, ad: t.ad, geri: () => onizlemeEkrani() });
  };
}
const THREEdeg = (d) => (d * Math.PI) / 180;

async function taslakKaydet() {
  const t = taslak;
  const eski = t.kayitId ? await db.getir('urunler', t.kayitId) : null;
  const kucuk = await kucukResim(t.fotoIslenmis || t.foto);
  const kayit = {
    ...(eski || {}),
    id: t.kayitId || undefined,
    ad: t.ad || 'Ürün', yerlesim: t.yerlesim, mod: t.mod,
    genislikCm: t.olcu.genislik, yukseklikCm: t.olcu.yukseklik, derinlikCm: t.olcu.derinlik,
    olcuKaynagi: t.kaynak, aiAnaliz: t.analiz ? stripAnaliz(t.analiz) : null,
    fotoOrijinal: t.fotoOrijinal || t.foto, fotoIslenmis: t.fotoIslenmis || null,
    glbHam: t.glbHam || null, glbNormalize: t.glbNormalize,
    donusum: t.donusum, oranKoru: !!t.oranKoru, hizli: t.hizli || null, koseler: t.koseler || null,
    kucukResim: kucuk, servis: t.glbHam ? (t.servis || ayarlar().servis3d) : null,
  };
  if (!kayit.id) delete kayit.id;
  return db.kaydet('urunler', kayit);
}
function stripAnaliz(a) { const { urunler, ...geri } = a; return JSON.parse(JSON.stringify({ ...geri, urunler })); }

function kayittanTaslak(u) {
  const t = yeniTaslak();
  Object.assign(t, {
    kayitId: u.id, ad: u.ad, yerlesim: u.yerlesim, yerlesimElle: true, mod: u.mod,
    foto: u.fotoOrijinal, fotoOrijinal: u.fotoOrijinal, fotoIslenmis: u.fotoIslenmis, glbHam: u.glbHam, glbNormalize: u.glbNormalize,
    olcu: { genislik: u.genislikCm, yukseklik: u.yukseklikCm, derinlik: u.derinlikCm },
    kaynak: u.olcuKaynagi || {}, analiz: u.aiAnaliz, donusum: u.donusum || { rotY: 0, egimX: 0, egimZ: 0 },
    oranKoru: !!u.oranKoru, hizli: u.hizli, koseler: u.koseler, servis: u.servis, oranSoruldu: true,
  });
  if (t.glbHam) t.uretimSoz = Promise.resolve();
  return t;
}

async function urunAc(id) {
  const u = await db.getir('urunler', id);
  if (!u) return anaEkran();
  taslak = kayittanTaslak(u);
  onizlemeEkrani();
}

async function urunDuzenle(id) {
  const u = await db.getir('urunler', id);
  if (!u) return anaEkran();
  taslak = kayittanTaslak(u);
  const t = taslak;
  ekran('Düzenle', `
    <div class="alan"><span>Ad</span><input id="dAd" value="${kacis(u.ad)}"></div>
    <div class="alan"><span>Ölçü (cm)</span><div id="olcuKap"></div></div>
    <div class="alt-butonlar">
      ${u.mod === 'hizli' ? '<button id="hizliAyar">Hızlı model ayarları</button>' : ''}
      ${u.yerlesim === 'duvar' && u.mod === 'ai' ? '<button id="koseAyar">Köşeleri düzelt</button>' : ''}
      <button class="birincil" id="uygula">Uygula ve önizle</button></div>`, () => anaEkran());
  $('#olcuKap').innerHTML = olcuAlanlari(t.olcu, 'd');
  const oku = () => {
    const o = olcuOku('d');
    if (o.hata || !o.genislik || !o.yukseklik || !o.derinlik) { bildir(o.hata || 'Üç ölçü de dolu olmalı'); return false; }
    for (const k of ['genislik', 'yukseklik', 'derinlik']) if (o[k] !== t.olcu[k]) t.kaynak[k] = 'elle';
    t.olcu = o; t.ad = $('#dAd').value.trim() || t.ad; return true;
  };
  $('#uygula').onclick = async () => { if (oku()) { t.oranSoruldu = false; await onizlemeHazirla(u.id); } };
  if ($('#hizliAyar')) $('#hizliAyar').onclick = () => { if (oku()) hizliEkran(); };
  if ($('#koseAyar')) $('#koseAyar').onclick = () => { if (oku()) { t.foto = u.fotoOrijinal; duvarKoseEkrani(() => urunDuzenle(id)); } };
}

// ---------------- Odamda Gor ----------------
async function arEkrani({ glb, yerlesim, ad, geri }) {
  const c = cihaz();
  const a = ayarlar();
  ekran('Odamda Gör', `
    <label class="satir kucuk" style="flex-wrap:nowrap;margin-bottom:8px"><input type="checkbox" id="arOlcu" style="flex:0 0 22px" ${a.arOlcuCizgi ? 'checked' : ''}> <span>AR'da ölçü çizgilerini göster</span></label>
    <div id="arDurum" class="kucuk">AR dosyaları hazırlanıyor...</div>
    <model-viewer id="arMv" camera-controls shadow-intensity="1" environment-image="neutral">
      <button slot="ar-button" class="birincil" style="position:absolute;bottom:12px;left:50%;transform:translateX(-50%)">Odamda Gör</button>
    </model-viewer>
    <div id="arBilgi"></div>`, geri);
  const hazirla = async () => {
    const olcuCizgi = $('#arOlcu').checked;
    ayarKaydet({ arOlcuCizgi: olcuCizgi });
    $('#arDurum').textContent = 'AR dosyaları hazırlanıyor...';
    const d = await arDosyalari(glb, { yerlesim, olcuCizgi });
    const mv = $('#arMv');
    if (!mv) return;
    arAyarla(mv, { glbUrl: url(d.glb), usdzUrl: url(d.usdz), yerlesim });
    window.__arSon = d; // test icin
    $('#arDurum').textContent = `${yerlesim === 'duvar' ? 'Duvara yapışık' : 'Zemine oturur'} · ölçek sabit (1:1)`;
    setTimeout(() => {
      const bilgi = $('#arBilgi'); if (!bilgi) return;
      if (!c.mobil) {
        qrSvg(location.href.split('#')[0]).then((src) => {
          bilgi.innerHTML = `<div class="ipucu">AR için telefonla aç: bu QR kod uygulamayı açar. Ürünler bu cihazın tarayıcısında saklandığından,
            telefonda görmek için Ayarlar &gt; Dışa aktar ile yedeği telefona aktar.</div><div class="qr"><img alt="QR kod" src="${src}"></div>`;
        });
      } else if (!mv.canActivateAR) {
        bilgi.innerHTML = `<div class="uyari">Bu tarayıcıda AR desteklenmiyor. iPhone'da <b>Safari'de açın</b>.</div>`;
      }
    }, 800);
  };
  $('#arOlcu').onchange = hazirla;
  await hazirla();
}

// ---------------- Duvar Duzeni ----------------
async function duvarUrunleri() {
  return (await db.tumu('urunler')).filter((u) => u.yerlesim === 'duvar');
}
async function yeniDuzen() {
  const urunler = await duvarUrunleri();
  if (!urunler.length) {
    await modal('Duvar ürünü yok', '<p>Önce en az bir duvar ürünü (çerçeve, tablo, ayna...) kaydet.</p>', [{ metin: 'Tamam', deger: true, tur: 'birincil' }]);
    return;
  }
  duzenEkrani({ ad: 'Duvar düzeni', ogeler: [], aralikCm: 5, referans: null });
}

async function duzenEkrani(duzen) {
  const urunler = await duvarUrunleri();
  const harita = new Map(urunler.map((u) => [u.id, u]));
  const resimler = new Map();
  ekran(duzen.ad || 'Duvar düzeni', `
    <div class="alan"><span>Ad</span><input id="dzAd" value="${kacis(duzen.ad)}"></div>
    <details id="ekleDet" ${duzen.ogeler.length ? '' : 'open'}><summary>Çerçeve ekle</summary><div class="secim-listesi" id="urunSec"></div></details>
    <div class="arac-cubugu" id="sablonlar">${Object.entries(SABLONLAR).map(([k, v]) => `<button data-sablon="${k}">${v}</button>`).join('')}</div>
    <div class="satir">
      <label class="alan"><span>Aralık (cm)</span><input id="aralik" inputmode="decimal" value="${duzen.aralikCm ?? 5}"></label>
      <label class="alan"><span>Referans G (cm)</span><input id="refG" inputmode="decimal" placeholder="koltuk" value="${duzen.referans?.gCm ?? ''}"></label>
      <label class="alan"><span>Referans Y (cm)</span><input id="refY" inputmode="decimal" placeholder="yükseklik" value="${duzen.referans?.yCm ?? ''}"></label>
    </div>
    <div class="arac-cubugu"><button id="ortala">Tümünü ortala</button><button id="yukari">Düzen ↑ 5 cm</button><button id="asagi">Düzen ↓ 5 cm</button></div>
    <div id="duzenKap"></div>
    <div id="toplam" class="kucuk" style="margin-top:6px"></div>
    <div id="seciliBilgi" class="ipucu"></div>
    <div class="arac-cubugu"><button id="seciliSil" class="tehlike">Seçiliyi kaldır</button><button id="seciliKopya">Seçiliyi çoğalt</button></div>
    <div class="alt-butonlar"><button id="dzKaydet" class="birincil">Kaydet</button><button id="dzAr">Odamda Gör</button></div>`,
  () => anaEkran('duzenler'));
  // Gecersiz/silinmis urunleri ayikla, olculeri guncelle
  const ogeler = (duzen.ogeler || []).filter((o) => harita.has(o.urunId)).map((o) => {
    const u = harita.get(o.urunId); return { ...o, w: u.genislikCm, h: u.yukseklikCm };
  });
  for (const u of urunler) {
    const f = u.fotoIslenmis || u.kucukResim;
    if (f) resimler.set(u.id, url(f));
  }
  const durum = { ogeler, aralikCm: Number(duzen.aralikCm ?? 5), referans: duzen.referans || null, resimler };
  const sec = $('#urunSec');
  sec.innerHTML = urunler.map((u) => `<div class="kart"><img alt="" src="${resimler.get(u.id) || ''}"><div><b>${kacis(u.ad)}</b></div>
    <div>${cmYaz(u.genislikCm)} x ${cmYaz(u.yukseklikCm)} cm</div><button data-ekle="${u.id}" style="width:100%">Ekle</button></div>`).join('');
  let editor;
  const bilgi = (i) => {
    const d = disOlcu(durum.ogeler);
    $('#toplam').innerHTML = durum.ogeler.length ? `Toplam dış ölçü: <b>${cmYaz(d.g)} x ${cmYaz(d.y)} cm</b> · ${durum.ogeler.length} öğe` +
      (durum.referans?.yCm ? ` · Referansa mesafe: ${cmYaz(d.y0)} cm · Referans genişliğine oran: ${durum.referans.gCm ? Math.round((d.g / durum.referans.gCm) * 100) : '-'}%` : '') : 'Henüz öğe yok.';
    const o = durum.ogeler[i];
    if (!o) { $('#seciliBilgi').textContent = 'Bir çerçeve seçmek için üstüne dokun, sürükleyerek taşı.'; return; }
    const ar = araliklar(durum.ogeler, i);
    const u = harita.get(o.urunId);
    const f = (v) => (v == null ? '—' : cmYaz(v) + ' cm');
    $('#seciliBilgi').innerHTML = `<b>${kacis(u?.ad)}</b> (${cmYaz(o.w)} x ${cmYaz(o.h)} cm)<br>
      Konum (merkez): x ${cmYaz(o.xCm)} cm, y ${cmYaz(o.yCm)} cm · Sol kenar ${cmYaz(o.xCm - o.w / 2 - d.x0)} cm, alt kenar ${cmYaz(o.yCm - o.h / 2 - d.y0)} cm (düzene göre)<br>
      Aralıklar: sol ${f(ar.sol)}, sağ ${f(ar.sag)}, üst ${f(ar.ust)}, alt ${f(ar.alt)}`;
  };
  editor = duzenEditoru($('#duzenKap'), durum, bilgi);
  bilgi(editor.secili());
  const yenile = () => { editor.yenile(); bilgi(editor.secili()); };
  sec.onclick = (e) => {
    const b = e.target.closest('[data-ekle]'); if (!b) return;
    const u = harita.get(b.dataset.ekle);
    const d = disOlcu(durum.ogeler);
    durum.ogeler.push({ urunId: u.id, w: u.genislikCm, h: u.yukseklikCm,
      xCm: durum.ogeler.length ? Math.round(d.x1 + durum.aralikCm + u.genislikCm / 2) : 0,
      yCm: durum.ogeler.length ? Math.round((d.y0 + d.y1) / 2) : Math.round(u.yukseklikCm / 2) });
    editor.sec(durum.ogeler.length - 1); yenile();
  };
  $('#sablonlar').onclick = (e) => {
    const b = e.target.closest('[data-sablon]'); if (!b) return;
    sablonUygula(durum.ogeler, b.dataset.sablon, durum.aralikCm); yenile();
  };
  $('#aralik').onchange = () => { const v = Number($('#aralik').value.replace(',', '.')); if (v >= 0 && v <= 200) durum.aralikCm = v; };
  const refOku = () => {
    const g = Number($('#refG').value.replace(',', '.')), y = Number($('#refY').value.replace(',', '.'));
    durum.referans = g > 0 && y > 0 ? { gCm: g, yCm: y } : null; yenile();
  };
  $('#refG').onchange = refOku; $('#refY').onchange = refOku;
  $('#ortala').onclick = () => { ortala(durum.ogeler); yenile(); };
  $('#yukari').onclick = () => { durum.ogeler.forEach((o) => { o.yCm += 5; }); yenile(); };
  $('#asagi').onclick = () => { durum.ogeler.forEach((o) => { o.yCm -= 5; }); yenile(); };
  $('#seciliSil').onclick = () => { const i = editor.secili(); if (i >= 0) { durum.ogeler.splice(i, 1); editor.sec(Math.min(i, durum.ogeler.length - 1)); yenile(); } };
  $('#seciliKopya').onclick = () => {
    const i = editor.secili(); if (i < 0) return;
    const o = durum.ogeler[i]; const d = disOlcu(durum.ogeler);
    durum.ogeler.push({ ...o, xCm: Math.round(d.x1 + durum.aralikCm + o.w / 2) }); editor.sec(durum.ogeler.length - 1); yenile();
  };
  const birlestir = async () => duzenBirlestir(durum.ogeler, async (id) => harita.get(id).glbNormalize);
  $('#dzKaydet').onclick = async () => {
    if (!durum.ogeler.length) { bildir('Önce çerçeve ekle'); return; }
    $('#dzKaydet').disabled = true;
    try {
      const { blob, boyut } = await birlestir();
      const kayit = await db.kaydet('duvarDuzenleri', {
        ...(duzen.id ? duzen : {}), ad: $('#dzAd').value.trim() || 'Duvar düzeni',
        ogeler: durum.ogeler.map(({ urunId, xCm, yCm, w, h }) => ({ urunId, xCm, yCm, w, h })),
        aralikCm: durum.aralikCm, referans: durum.referans, glb: blob, kucukResim: await duzenResmi(durum),
        boyutCm: { g: Math.round(boyut.x * 1000) / 10, y: Math.round(boyut.y * 1000) / 10, d: Math.round(boyut.z * 1000) / 10 },
      });
      duzen.id = kayit.id; duzen.olusturma = kayit.olusturma;
      window.__duzenSon = kayit;
      bildir(`Kaydedildi · tek GLB ${cmYaz(boyut.x * 100)} x ${cmYaz(boyut.y * 100)} cm`);
    } catch (e) { bildir('Kaydedilemedi: ' + e.message, 5000); }
    $('#dzKaydet').disabled = false;
  };
  $('#dzAr').onclick = async () => {
    if (!durum.ogeler.length) { bildir('Önce çerçeve ekle'); return; }
    const { blob } = await birlestir();
    const kopya = { ...duzen, ogeler: durum.ogeler, aralikCm: durum.aralikCm, referans: durum.referans };
    arEkrani({ glb: blob, yerlesim: 'duvar', ad: duzen.ad, geri: () => duzenEkrani(kopya) });
  };
}

async function duzenAc(id) {
  const d = await db.getir('duvarDuzenleri', id);
  if (!d) return anaEkran('duzenler');
  arEkrani({ glb: d.glb, yerlesim: 'duvar', ad: d.ad, geri: () => anaEkran('duzenler') });
}

async function duzenKarsilastir(ids) {
  const duzenler = (await Promise.all(ids.map((i) => db.getir('duvarDuzenleri', i)))).filter(Boolean);
  ekran('Karşılaştır', `<div class="karsilastir">${duzenler.map((d) => `
    <div class="kart"><b>${kacis(d.ad)}</b>
      ${d.kucukResim ? `<img alt="" src="${url(d.kucukResim)}">` : ''}
      <div class="kucuk">${d.ogeler.length} öğe · ${d.boyutCm ? `${cmYaz(d.boyutCm.g)} x ${cmYaz(d.boyutCm.y)} cm` : ''} · aralık ${cmYaz(d.aralikCm)} cm
      ${d.referans ? ` · referans ${d.referans.gCm} x ${d.referans.yCm} cm` : ''}</div>
      <div class="alt-butonlar"><button data-ac="${d.id}">Odamda Gör</button></div></div>`).join('')}</div>`, () => anaEkran('duzenler'));
  ana.onclick = (e) => { const b = e.target.closest('[data-ac]'); if (b) { ana.onclick = null; duzenAc(b.dataset.ac); } };
}

// ---------------- Ayarlar ----------------
function ayarlarEkrani() {
  const a = ayarlar();
  const s = sayac();
  ekran('Ayarlar', `
    <div class="uyari">Anahtarlar yalnızca bu cihazın tarayıcısında (localStorage) saklanır; koda, repoya ya da yedek dosyasına yazılmaz.</div>
    <h3>Ölçü analizi: Google Gemini (ücretsiz katman)</h3>
    <label class="alan"><span>Gemini API anahtarı (aistudio.google.com → Get API key)</span><input id="gemAnahtar" type="password" autocomplete="off" value="${kacis(a.geminiAnahtar)}"></label>
    <label class="alan"><span>Model</span><input id="gemModel" list="gemModeller" value="${kacis(a.geminiModel)}"><datalist id="gemModeller"></datalist></label>
    <div class="alt-butonlar"><button id="gemTest">Test et</button></div><div id="gemSonuc" class="kucuk"></div>
    <hr>
    <h3>3D üretim: Hugging Face Space (ücretsiz ZeroGPU)</h3>
    <label class="alan"><span>Hugging Face token (huggingface.co/settings/tokens, "Read" yeterli)</span><input id="hfToken" type="password" autocomplete="off" value="${kacis(a.hfToken)}"></label>
    <label class="alan"><span>3D model</span><select id="servis">${Object.entries(SERVISLER).map(([k, v]) => `<option value="${k}" ${k === a.servis3d ? 'selected' : ''}>${v.ad} · ~${v.gpuSn} sn GPU</option>`).join('')}</select></label>
    <div class="alt-butonlar"><button id="hfTest">Test et</button></div><div id="hfSonuc" class="kucuk"></div>
    <label class="satir" style="flex-wrap:nowrap;margin-top:10px"><input type="checkbox" id="beklemeden" style="flex:0 0 22px" ${a.uretimBeklemeden ? 'checked' : ''}> <span>3D üretimini ölçü onayını beklemeden başlat</span></label>
    <div class="kucuk">Kapalıysa üretim ölçü onayından sonra başlar; vazgeçersen kota harcanmaz.</div>
    <hr>
    <h3>Maliyet</h3>
    <div class="kucuk">Üretim başına tahmini maliyet: <b>0 TL</b> (ücretsiz). 3D üretim, Hugging Face ücretsiz hesabın günlük ~5 dk GPU kotasından
      ~${SERVISLER[a.servis3d].gpuSn} sn düşer (günde yaklaşık ${Math.max(1, Math.floor(300 / SERVISLER[a.servis3d].gpuSn))} model). Gemini ücretsiz katmanının günlük istek sınırı vardır.
      Kalan kota bu servisler tarafından API ile bildirilmiyor; dolduğunda hata mesajında görünür.</div>
    <p>Bu ay (${s.ay}): <b>${s.analiz || 0}</b> ölçü analizi, <b>${s.uretim || 0}</b> 3D üretim (~${Math.round((s.gpuSn || 0) / 60)} dk GPU).</p>
    <hr>
    <h3>Yedek</h3>
    <div class="alt-butonlar"><button id="disa">Dışa aktar (.json)</button><button id="ice">İçe aktar</button></div>
    <input type="file" id="iceDosya" accept="application/json,.json" class="gizli">
    <hr>
    <div class="kucuk">Çevrimdışı iken Hızlı mod ve kayıtlı modeller çalışır; AI modu çalışmaz.</div>`, () => anaEkran());
  const kaydet = () => ayarKaydet({
    geminiAnahtar: $('#gemAnahtar').value.trim(), geminiModel: $('#gemModel').value.trim() || 'gemini-flash-latest',
    hfToken: $('#hfToken').value.trim(), servis3d: $('#servis').value, uretimBeklemeden: $('#beklemeden').checked,
  });
  $$('input, select', ana).forEach((e) => e.addEventListener('change', kaydet));
  $('#gemTest').onclick = async () => {
    kaydet(); $('#gemSonuc').textContent = 'Deneniyor...';
    try {
      const m = await modelleriListele($('#gemAnahtar').value.trim());
      $('#gemModeller').innerHTML = m.map((x) => `<option value="${kacis(x)}">`).join('');
      const var_ = m.includes($('#gemModel').value.trim()) || $('#gemModel').value.trim().endsWith('-latest');
      $('#gemSonuc').innerHTML = `✓ Anahtar geçerli. ${m.length} model erişilebilir.${var_ ? '' : ' <b>Seçili model listede yok</b>; listeden bir "flash" modeli seç.'}`;
    } catch (e) { $('#gemSonuc').innerHTML = `<span class="hata">${kacis(e.message)}</span>`; }
  };
  $('#hfTest').onclick = async () => {
    kaydet(); $('#hfSonuc').textContent = 'Deneniyor...';
    const parca = [];
    try {
      if ($('#hfToken').value.trim()) { const r = await hfTokenTest($('#hfToken').value.trim()); parca.push(`✓ Token geçerli (${kacis(r.kullanici)}, ${r.tur} hesap)`); }
      else parca.push('Token yok: girişsiz kota çok düşük, token eklemen önerilir.');
      const d = await spaceDurumu($('#servis').value);
      parca.push(`Space durumu: ${d === 'RUNNING' ? '✓ çalışıyor' : kacis(d)}`);
      $('#hfSonuc').innerHTML = parca.join('<br>');
    } catch (e) { $('#hfSonuc').innerHTML = parca.join('<br>') + `<br><span class="hata">${kacis(e.message)}</span>`; }
  };
  $('#disa').onclick = async () => {
    const b = await db.disaAktar();
    const a2 = document.createElement('a');
    const u = URL.createObjectURL(b);
    a2.href = u; a2.download = `ar-mobilya-yedek-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a2); a2.click(); a2.remove();
    setTimeout(() => URL.revokeObjectURL(u), 5000);
  };
  $('#ice').onclick = () => $('#iceDosya').click();
  $('#iceDosya').onchange = async (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    try { const n = await db.iceAktar(await f.text()); bildir(`${n} kayıt içe aktarıldı`); }
    catch (err) { bildir('İçe aktarılamadı: ' + err.message, 5000); }
  };
}

// ---------------- Baslat ----------------
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
// Test kancalari (yalnizca otomatik testlerde kullanilir)
window.__ar = { db, taslak: () => taslak, anaEkran, ayarKaydet, onizlemeHazirla, usdzUret };
anaEkran();
