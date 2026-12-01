// Kabul testleri (Playwright). Gemini ve HF Space sahte (mock) servislerle degistirilir.
// Calistirma: python3 -m http.server 8080 (repo kokunde), sonra: node test/kabul.cjs
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const ADRES = process.env.ADRES || 'http://localhost:8080/';
const sonuclar = [];
const kontrol = (ad, kosul, detay = '') => { sonuclar.push({ ad, ok: !!kosul, detay }); console.log((kosul ? 'GECTI ' : 'KALDI ') + ad + (detay ? ' — ' + detay : '')); };

(async () => {
  const b = await chromium.launch({ proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined });
  const ctx = await b.newContext({ viewport: { width: 360, height: 740 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const hatalar = [];
  p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') hatalar.push(m.type() + ': ' + m.text()); });
  p.on('requestfailed', (r) => console.log('ISTEK HATASI', r.url().slice(0, 80), r.failure()?.errorText, '| ekran:', 'x'));
  p.on('pageerror', (e) => { hatalar.push('pageerror: ' + e.message); console.log('SAYFA HATASI', e.message); });
  await p.addInitScript(() => {
    window.__analizCagrilari = [];
    window.__mockAnaliz = null;
    window.__mockBoyut = [1.0, 0.28, 0.22];
    window.__mockGecikme = 2500;
    window.__arTest = {
      analiz: async (foto, girilen) => {
        window.__analizCagrilari.push(JSON.parse(JSON.stringify(girilen)));
        await new Promise((r) => setTimeout(r, 300));
        return JSON.parse(JSON.stringify(window.__mockAnaliz));
      },
      uret3D: async (foto, { ilerleme }) => {
        const THREE = await import('three');
        const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
        const t0 = Date.now();
        while (Date.now() - t0 < window.__mockGecikme) {
          ilerleme?.({ durum: 'isleniyor', gecenSn: Math.round((Date.now() - t0) / 1000), tahminiSn: 3 });
          await new Promise((r) => setTimeout(r, 250));
        }
        const [x, y, z] = window.__mockBoyut;
        const m = new THREE.Mesh(new THREE.BoxGeometry(x, y, z), new THREE.MeshStandardMaterial({ color: 0x885533 }));
        m.position.set(0.3, 0.1, -0.2); // ortalanmamis ham model
        const ab = await new GLTFExporter().parseAsync(m, { binary: true });
        return new Blob([ab], { type: 'model/gltf-binary' });
      },
    };
  });
  await p.goto(ADRES, { waitUntil: 'networkidle' });
  await p.evaluate(() => window.__ar.ayarKaydet({ geminiAnahtar: 'TEST-YOK', uretimBeklemeden: true, arOlcuCizgi: false }));
  const tasma = async (ad) => {
    const w = await p.evaluate(() => document.documentElement.scrollWidth);
    if (w > 360) kontrol('360 px tasma yok: ' + ad, false, 'scrollWidth=' + w);
    return w <= 360;
  };
  const tasmalar = [];
  const ekranTasma = async (ad) => tasmalar.push([ad, await tasma(ad)]);
  await ekranTasma('ana ekran (bos)');

  // ---------- 1-5: AI zemin akisi ----------
  await p.evaluate(() => { window.__mockAnaliz = {
    yerlesim: 'zemin', urunTuru: 'tv unitesi', aciklama: 'Ceviz renk, iki kapakli',
    tahminiOlcuCm: { genislik: 150, yukseklik: 45, derinlik: 35 },
    alanGuveni: { genislik: 'orta', yukseklik: 'yuksek', derinlik: 'dusuk' },
    olcuDayanagi: 'Kapak kulbu ve priz yuksekligine gore', fotoIcindekiYazi: '',
    gorunurOran: { 'genislik/yukseklik': 3.6, 'derinlik/genislik': 0.2222 }, uyari: '',
    kutu: [130, 370, 850, 800], noktalar: { onAltSol: [133, 757], onAltSag: [689, 800], onUstSol: [133, 428], arkaAltSag: [844, 743] }, urunler: [],
  }; });
  await p.click('#yeniBtn');
  await p.setInputFiles('#foto', path.join(__dirname, 'mobilya.jpg'));
  await p.waitForFunction(() => !document.querySelector('#devam').disabled);
  await p.waitForFunction(() => document.querySelector('#yerlesimAi')?.textContent.includes('zemin'));
  kontrol('AI yerlesim on secimi', await p.evaluate(() => document.querySelector('#yZemin').classList.contains('secili')));
  await ekranTasma('adim 1');
  await p.fill('#g-genislik', '180');
  await p.click('#devam');
  await p.waitForSelector('#olcuForm:not(.gizli)', { timeout: 10000 });
  const durum1 = await p.evaluate(() => window.__ar.taslak().uretimDurum?.durum);
  kontrol('1. Olcu tahmini 3D uretimden once ekranda, 3D arka planda devam ediyor', durum1 && durum1 !== 'hazir', '3D durumu: ' + durum1);
  await p.screenshot({ path: path.join(__dirname, 'sonuc/olcu-onay.png') });
  await ekranTasma('olcu onay');
  const alanlar = await p.evaluate(() => ({ g: document.querySelector('#o-genislik').value, y: document.querySelector('#o-yukseklik').value, d: document.querySelector('#o-derinlik').value }));
  const cagri = await p.evaluate(() => window.__analizCagrilari.at(-1));
  kontrol('2. Girilen olcu AI tahmininin onune geciyor, bos alanlar tahmin ediliyor',
    alanlar.g === '180' && alanlar.y === '50' && alanlar.d === '40' && cagri.genislik === 180 && !cagri.yukseklik,
    `alanlar ${JSON.stringify(alanlar)}, AI'a giden: ${JSON.stringify(cagri)}`);
  kontrol('Dusuk guvenli alan sari isaretli', await p.evaluate(() => document.querySelector('[data-alan="derinlik"]').classList.contains('dusuk-guven')));
  kontrol('Fotograf uzerinde G/Y/D ok cizgileri', await p.evaluate(() => document.querySelectorAll('#olcuCizim line').length === 3));
  // oran kilidi
  await p.check('#oranKilidi');
  await p.fill('#o-genislik', '90');
  await p.dispatchEvent('#o-genislik', 'input');
  const kilit = await p.evaluate(() => [document.querySelector('#o-yukseklik').value, document.querySelector('#o-derinlik').value]);
  kontrol('Oran kilidi', kilit[0] === '25' && kilit[1] === '20', JSON.stringify(kilit));
  await p.uncheck('#oranKilidi');
  await p.fill('#o-genislik', '180'); await p.fill('#o-yukseklik', '50'); await p.fill('#o-derinlik', '40');
  await p.click('#onayla');
  await p.waitForFunction(() => document.querySelector('#boyutMetin'), null, { timeout: 30000 });
  const boyut = await p.evaluate(() => { const d = document.querySelector('#mv').getDimensions(); return [d.x, d.y, d.z]; });
  kontrol('3. 180x50x40 -> getDimensions ~1.80 x 0.50 x 0.40 m',
    Math.abs(boyut[0] - 1.8) < 0.01 && Math.abs(boyut[1] - 0.5) < 0.01 && Math.abs(boyut[2] - 0.4) < 0.01, boyut.map((v) => v.toFixed(4)).join(' x '));
  kontrol('getDimensions onayli olcuyle 1 cm icinde (yesil)', await p.evaluate(() => !document.querySelector('#boyutMetin').classList.contains('hata')));
  // zemin: taban y=0, orijin taban ortasi
  const merkez = await p.evaluate(() => { const c = document.querySelector('#mv').getBoundingBoxCenter(); const d = document.querySelector('#mv').getDimensions(); return [c.x, c.y - d.y / 2, c.z]; });
  kontrol('Zemin: taban y=0, orijin taban ortasinda', merkez.every((v) => Math.abs(v) < 0.001), merkez.map((v) => v.toFixed(4)).join(', '));
  await p.waitForTimeout(800);
  const etiketler = await p.evaluate(() => [...document.querySelectorAll('#mv .olcu-etiket')].map((e) => e.textContent));
  kontrol('5. Onizlemede olcu cizgileri ve cm etiketleri dogru',
    etiketler.includes('G 180 cm') && etiketler.includes('Y 50 cm') && etiketler.includes('D 40 cm') && await p.evaluate(() => document.querySelectorAll('#mv .olcu-svg line').length === 3),
    etiketler.join(' | '));
  await p.screenshot({ path: path.join(__dirname, 'sonuc/onizleme.png') });
  await ekranTasma('onizleme');
  // 90 derece dondurme: genislik yine 180 kalmali (olcu eksenlere atanir)
  await p.click('details summary');
  await p.click('#rotSag');
  // 90 derece donunce modelin orani onayli olcuden farkli -> oran uyarisi beklenir
  await p.waitForFunction(() => document.querySelector('#boyutMetin') || !document.querySelector('#modal').classList.contains('gizli'), null, { timeout: 20000 });
  if (await p.isVisible('#modal')) await p.click('#modalButonlar button:has-text("Esnet")');
  await p.waitForFunction(() => document.querySelector('#boyutMetin'), null, { timeout: 20000 });
  kontrol('90 derece dondurme sonrasi olcu korunuyor', await p.evaluate(() => { const d = document.querySelector('#mv').getDimensions(); return Math.abs(d.x - 1.8) < 0.01 && Math.abs(d.z - 0.4) < 0.01; }));
  await p.click('#kaydet');
  await p.waitForTimeout(500);
  // AR ekrani: USDZ + olcu cizgisi geometri
  await p.click('#odamda');
  await p.waitForFunction(() => window.__arSon, null, { timeout: 20000 });
  const arAttr = await p.evaluate(() => { const m = document.querySelector('#arMv'); return { pl: m.getAttribute('ar-placement'), sc: m.getAttribute('ar-scale'), modes: m.getAttribute('ar-modes'), ios: !!m.getAttribute('ios-src') }; });
  kontrol('AR zemin ayarlari (floor, fixed, webxr scene-viewer quick-look, ios-src)', arAttr.pl === 'floor' && arAttr.sc === 'fixed' && arAttr.modes === 'webxr scene-viewer quick-look' && arAttr.ios, JSON.stringify(arAttr));
  await p.evaluate(() => { window.__arSon = null; });
  await p.check('#arOlcu');
  await p.waitForFunction(() => window.__arSon, null, { timeout: 20000 });
  const arCizgi = await p.evaluate(async () => {
    const { glbYukle, kutuHesapla } = await import('./js/olcek.js');
    const s = await glbYukle(window.__arSon.glb);
    const ad = !!s.getObjectByName('olcuCizgileri');
    const usdz = new TextDecoder().decode(new Uint8Array(await window.__arSon.usdz.arrayBuffer()));
    return { ad, boyut: kutuHesapla(s).getSize(new (await import('three')).Vector3()).toArray(), yatay: usdz.includes('alignment = "horizontal"') };
  });
  kontrol('AR olcu cizgileri modele geometri olarak ekleniyor (urunun disinda)', arCizgi.ad && arCizgi.boyut[0] > 1.8 && arCizgi.boyut[1] > 0.5, JSON.stringify(arCizgi));
  kontrol('Zemin USDZ: yatay duzlem sabitleme', arCizgi.yatay);
  await ekranTasma('odamda gor');

  // ---------- 4: Oran farki uyarisi ----------
  await p.evaluate(() => { window.__ar.anaEkran('urunler'); window.__mockBoyut = [1.0, 0.6, 0.22]; window.__mockGecikme = 300; });
  await p.click('#yeniBtn');
  await p.setInputFiles('#foto', path.join(__dirname, 'mobilya.jpg'));
  await p.waitForFunction(() => !document.querySelector('#devam').disabled);
  await p.fill('#g-genislik', '180'); await p.fill('#g-yukseklik', '50'); await p.fill('#g-derinlik', '40');
  await p.click('#devam');
  await p.waitForSelector('#olcuForm:not(.gizli)');
  await p.click('#onayla');
  await p.waitForSelector('#modal:not(.gizli)', { timeout: 20000 });
  const modalMetin = await p.textContent('#modalIcerik');
  kontrol('4. Oran farki %15\'i asinca uyari cikiyor', /1\.8 m genişlikte 1\.08 m yükseklik çıkıyor, sen 50 cm dedin/.test(modalMetin), modalMetin.slice(0, 120));
  await p.click('#modalButonlar button:has-text("Esnet")');
  await p.waitForFunction(() => document.querySelector('#boyutMetin'), null, { timeout: 20000 });
  kontrol('Esnet secilince uc olcu birebir', await p.evaluate(() => { const d = document.querySelector('#mv').getDimensions(); return Math.abs(d.y - 0.5) < 0.01; }));

  // ---------- 6: Duvar urunu, perspektif ----------
  await p.evaluate(() => { window.__ar.anaEkran('urunler'); window.__mockAnaliz = {
    yerlesim: 'duvar', urunTuru: 'cerceve', aciklama: 'Siyah ahsap cerceve, beyaz paspartu',
    tahminiOlcuCm: { genislik: 31, yukseklik: 41, derinlik: 3 }, alanGuveni: { genislik: 'orta', yukseklik: 'orta', derinlik: 'dusuk' },
    olcuDayanagi: 'Standart 30x40 cerceve', gorunurOran: { 'genislik/yukseklik': 0.8, 'derinlik/genislik': 0.1 }, urunler: [],
    kutu: [195, 146, 781, 854] }; });
  await p.click('#yeniBtn');
  await p.setInputFiles('#foto', path.join(__dirname, 'cerceve.jpg'));
  await p.waitForFunction(() => document.querySelector('#yerlesimAi')?.textContent.includes('duvar'));
  kontrol('Duvar turu AI on secimi', await p.evaluate(() => document.querySelector('#yDuvar').classList.contains('secili')));
  await p.click('#devam');
  await p.waitForSelector('#olcuForm:not(.gizli)');
  kontrol('Cercevede en yakin standart boy onerisi', (await p.textContent('#standart')).includes('30 x 40'));
  await p.click('#standartUygula');
  await p.click('#onayla');
  await p.waitForSelector('#koseKap svg', { timeout: 10000 });
  const koseler = await p.evaluate(() => window.__ar.taslak().koseler);
  const gercek = [[150 / 768, 120 / 820], [600 / 768, 160 / 820], [590 / 768, 700 / 820], [160 / 768, 660 / 820]];
  const enFark = Math.max(...koseler.map((k, i) => Math.hypot(k[0] - gercek[i][0], k[1] - gercek[i][1])));
  kontrol('6a. Otomatik 4 kose bulma', enFark < 0.02, 'en buyuk sapma ' + (enFark * 100).toFixed(2) + '%');
  await p.screenshot({ path: path.join(__dirname, 'sonuc/kose.png') });
  await ekranTasma('kose duzeltme');
  await p.click('#koseTamam');
  await p.waitForFunction(() => document.querySelector('#boyutMetin'), null, { timeout: 30000 });
  const duvar = await p.evaluate(async () => {
    const t = window.__ar.taslak();
    const { glbYukle, kutuHesapla } = await import('./js/olcek.js');
    const k = kutuHesapla(await glbYukle(t.glbNormalize));
    // duzeltilmis on yuz: merkez mavi, kenar koyu mu?
    const img = await new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = URL.createObjectURL(t.fotoIslenmis); });
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0);
    const px = (u, v) => [...x.getImageData(Math.round(u * img.width), Math.round(v * img.height), 1, 1).data.slice(0, 3)];
    return { min: k.min.toArray(), max: k.max.toArray(), oran: img.width / img.height, merkez: px(0.5, 0.5), kenar: px(0.02, 0.5), kose: px(0.01, 0.01) };
  });
  kontrol('6b. Perspektif duzeltme: duz on yuz (oran 30/40, kenar cerceve rengi, orta resim)',
    Math.abs(duvar.oran - 0.75) < 0.01 && duvar.kenar[0] < 70 && duvar.merkez[2] > 130 && duvar.kose[0] < 80, JSON.stringify({ oran: duvar.oran, merkez: duvar.merkez, kenar: duvar.kenar, kose: duvar.kose }));
  kontrol('6c. Duvar: arka yuz z=0, orijin arka yuz ortasi', Math.abs(duvar.min[2]) < 1e-6 && Math.abs(duvar.max[2] - 0.03) < 1e-4 && Math.abs(duvar.min[0] + duvar.max[0]) < 1e-6 && Math.abs(duvar.min[1] + duvar.max[1]) < 1e-6, JSON.stringify(duvar.min) + ' ' + JSON.stringify(duvar.max));
  const dDim = await p.evaluate(() => { const d = document.querySelector('#mv').getDimensions(); return [d.x, d.y, d.z]; });
  kontrol('Duvar getDimensions 0.30 x 0.40 x 0.03', Math.abs(dDim[0] - 0.3) < 0.005 && Math.abs(dDim[1] - 0.4) < 0.005 && Math.abs(dDim[2] - 0.03) < 0.005, dDim.join(' x '));
  await p.screenshot({ path: path.join(__dirname, 'sonuc/duvar-onizleme.png') });
  await p.click('#kaydet'); await p.waitForTimeout(400);
  await p.evaluate(() => { window.__arSon = null; });
  await p.click('#odamda');
  await p.waitForFunction(() => window.__arSon, null, { timeout: 20000 });
  const dAr = await p.evaluate(async () => {
    const m = document.querySelector('#arMv');
    const usdz = new TextDecoder().decode(new Uint8Array(await window.__arSon.usdz.arrayBuffer()));
    return { pl: m.getAttribute('ar-placement'), dikey: usdz.includes('preliminary:planeAnchoring:alignment = "vertical"'), plane: usdz.includes('preliminary:anchoring:type = "plane"') };
  });
  kontrol('Duvar AR: ar-placement=wall, USDZ dikey duzlem sabitleme', dAr.pl === 'wall' && dAr.dikey && dAr.plane, JSON.stringify(dAr));

  // ---------- Hizli mod: 2 cerceve daha (30x40) ----------
  for (let i = 0; i < 2; i++) {
    await p.evaluate(() => window.__ar.anaEkran('urunler'));
    await p.click('#yeniBtn');
    await p.setInputFiles('#foto', path.join(__dirname, 'cerceve.jpg'));
    await p.waitForFunction(() => !document.querySelector('#devam').disabled);
    await p.click('#yDuvar');
    await p.click('#mHizli');
    await p.fill('#ad', 'Hizli cerceve ' + (i + 1));
    await p.click('#devam');
    await p.waitForSelector('#olustur');
    await p.fill('#h-genislik', '30'); await p.fill('#h-yukseklik', '40');
    await p.uncheck('#perspektifAc');
    await ekranTasma('hizli mod');
    await p.click('#olustur');
    await p.waitForFunction(() => document.querySelector('#boyutMetin'), null, { timeout: 20000 });
    await p.click('#kaydet'); await p.waitForTimeout(400);
  }
  kontrol('Hizli mod cerceve olusturuldu (derinlik varsayilan 3 cm)', await p.evaluate(() => Math.abs(document.querySelector('#mv').getDimensions().z - 0.03) < 0.001));

  // ---------- 7: Duvar duzeni ----------
  await p.evaluate(() => window.__ar.anaEkran('duzenler'));
  await p.click('#bosYeni');
  await p.waitForSelector('#urunSec [data-ekle]');
  const ekleBtn = await p.$$('#urunSec [data-ekle]');
  for (const e of ekleBtn.slice(0, 3)) await e.click();
  await p.fill('#aralik', '5'); await p.dispatchEvent('#aralik', 'change');
  await p.click('[data-sablon="yatay"]');
  await p.fill('#refG', '200'); await p.dispatchEvent('#refG', 'change');
  await p.fill('#refY', '80'); await p.dispatchEvent('#refY', 'change');
  await p.click('#ortala');
  const toplam = await p.textContent('#toplam');
  kontrol('Duzen dis olcusu ekranda (3x30 + 2x5 = 100 cm)', toplam.includes('100 x 40 cm'), toplam);
  const secili = await p.textContent('#seciliBilgi');
  kontrol('Secili cercevenin konum ve araliklari ekranda', /Aralıklar: sol/.test(secili) && /5 cm/.test(secili), secili.replace(/\s+/g, ' ').slice(0, 160));
  await p.screenshot({ path: path.join(__dirname, 'sonuc/duvar-duzeni.png') });
  await ekranTasma('duvar duzeni');
  await p.click('#dzKaydet');
  await p.waitForFunction(() => window.__duzenSon, null, { timeout: 30000 });
  const dz = await p.evaluate(async () => {
    const { glbYukle, kutuHesapla } = await import('./js/olcek.js');
    const s = await glbYukle(window.__duzenSon.glb);
    const k = kutuHesapla(s);
    let mesh = 0; s.traverse((o) => { if (/^govde/.test(o.name)) mesh++; });
    return { min: k.min.toArray(), max: k.max.toArray(), mesh, boyutCm: window.__duzenSon.boyutCm };
  });
  kontrol('7. 3 cerceve 5 cm aralikla -> tek GLB, toplam genislik 100 cm, arka yuz z=0',
    Math.abs(dz.max[0] - dz.min[0] - 1.0) < 1e-4 && Math.abs(dz.max[1] - dz.min[1] - 0.4) < 1e-4 && Math.abs(dz.min[2]) < 1e-6 && dz.mesh === 3, JSON.stringify(dz));
  await p.click('#dzAr');
  await p.waitForFunction(() => document.querySelector('#arMv')?.getAttribute('ar-placement') === 'wall', null, { timeout: 20000 });
  kontrol('Duvar duzeni AR: wall yerlesimi', true);
  // alternatif duzen + karsilastirma
  await p.evaluate(() => window.__ar.anaEkran('duzenler'));
  await p.click('[data-is="kopyala"]');
  await p.waitForFunction(() => document.querySelectorAll('.kars').length === 2);
  const kars = await p.$$('.kars');
  await kars[0].check(); await kars[1].check();
  await p.click('#karsilastirBtn');
  await p.waitForSelector('.karsilastir', { timeout: 5000 }).catch(async () => { console.log('KARS bildirim:', await p.textContent('#bildirim')); });
  kontrol('Alternatif duzenleri yan yana karsilastirma', await p.evaluate(() => document.querySelectorAll('.karsilastir .kart').length === 2));
  await ekranTasma('karsilastir');

  // ---------- 8: Kaydet / yenile / duzenle / kopyala / sil / disa-ice aktar ----------
  await p.reload({ waitUntil: 'networkidle' });
  const sayi1 = await p.evaluate(async () => (await window.__ar.db.tumu('urunler')).length);
  kontrol('8a. Kayit yenilemeden sonra duruyor', sayi1 === 4, 'urun sayisi ' + sayi1);
  const ilk = await p.$('.urun-kart');
  await (await ilk.$('[data-is="duzenle"]')).click();
  await p.fill('#d-genislik', '170');
  await p.click('#uygula');
  await p.waitForFunction(() => document.querySelector('#boyutMetin') || !document.querySelector('#modal').classList.contains('gizli'), null, { timeout: 20000 });
  if (await p.isVisible('#modal')) await p.click('#modalButonlar button:has-text("Esnet")');
  await p.waitForFunction(() => document.querySelector('#boyutMetin'), null, { timeout: 20000 });
  await p.click('#kaydet'); await p.waitForTimeout(500);
  const duzenli = await p.evaluate(async () => (await window.__ar.db.tumu('urunler'))[0]);
  kontrol('8b. Duzenle (olcu 170 cm, kaynak elle)', duzenli.genislikCm === 170 && duzenli.olcuKaynagi.genislik === 'elle');
  await p.evaluate(() => window.__ar.anaEkran('urunler'));
  await (await (await p.$('.urun-kart')).$('[data-is="kopyala"]')).click();
  await p.waitForTimeout(500);
  const sayi2 = await p.evaluate(async () => (await window.__ar.db.tumu('urunler')).length);
  kontrol('8c. Kopyala', sayi2 === 5);
  await (await (await p.$$('.urun-kart')).at(-1).$('[data-is="sil"]')).click();
  await p.waitForSelector('#modal:not(.gizli)', { timeout: 5000 }).catch(() => {});
  kontrol('Silme onayi sayfa icinde (confirm yok)', await p.isVisible('#modal'));
  await p.click('#modalButonlar button:has-text("Sil")');
  await p.waitForTimeout(500);
  const sayi3 = await p.evaluate(async () => (await window.__ar.db.tumu('urunler')).length);
  kontrol('8d. Sil', sayi3 === 4);
  await p.click('#ayarlarBtn');
  await ekranTasma('ayarlar');
  const [indirme] = await Promise.all([p.waitForEvent('download'), p.click('#disa')]);
  const yedekYol = path.join(__dirname, 'sonuc/yedek.json');
  await indirme.saveAs(yedekYol);
  const yedek = fs.readFileSync(yedekYol, 'utf8');
  kontrol('Yedekte API anahtari yok', !yedek.includes('TEST-YOK'));
  await p.evaluate(async () => { for (const s of ['urunler', 'duvarDuzenleri']) for (const k of await window.__ar.db.tumu(s)) await window.__ar.db.sil(s, k.id); });
  await p.setInputFiles('#iceDosya', yedekYol);
  await p.waitForTimeout(1500);
  const geri = await p.evaluate(async () => {
    const u = await window.__ar.db.tumu('urunler');
    const d = await window.__ar.db.tumu('duvarDuzenleri');
    return { u: u.length, d: d.length, blob: u[0].glbNormalize instanceof Blob && u[0].glbNormalize.size > 100 };
  });
  kontrol('8e. Disa / ice aktar (bloblar dahil)', geri.u === 4 && geri.d === 2 && geri.blob, JSON.stringify(geri));
  await p.evaluate(() => window.__ar.anaEkran('urunler'));
  await p.waitForTimeout(300);
  await p.screenshot({ path: path.join(__dirname, 'sonuc/liste.png') });
  await ekranTasma('ana ekran (dolu)');

  // ---------- 10: konsol, tasma ----------
  const tumTasma = tasmalar.every(([, ok]) => ok);
  kontrol('10a. 360 px tum ekranlarda tasma yok', tumTasma, tasmalar.filter(([, ok]) => !ok).map(([a]) => a).join(', '));
  // Headless Chromium'un yazilim GPU'su (SwiftShader) surucu mesajlari uygulamadan degil, test ortamindan gelir
  const gercekHata = hatalar.filter((h) => !/GL Driver Message/.test(h));
  kontrol('10b. Konsolda hata/uyari yok', gercekHata.length === 0, gercekHata.join(' | ').slice(0, 500));
  await b.close();
  const kalan = sonuclar.filter((s) => !s.ok);
  console.log(`\n${sonuclar.length - kalan.length}/${sonuclar.length} kontrol gecti`);
  fs.writeFileSync(path.join(__dirname, 'sonuc/rapor.json'), JSON.stringify(sonuclar, null, 2));
  process.exit(kalan.length ? 1 : 0);
})().catch((e) => { console.error('TEST HATASI', e); process.exit(2); });
