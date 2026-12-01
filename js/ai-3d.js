// Adim D: image-to-3D, ucretsiz Hugging Face ZeroGPU Space'leri (@gradio/client, tarayicidan).
// Arka plan kaldirma Space'in kendi adiminda yapilir (Adim C, zemin turu).

export const SERVISLER = {
  'hunyuan3d-2': { ad: 'Hunyuan3D-2 (dokulu)', space: 'tencent/Hunyuan3D-2', gpuSn: 90, tahminiSn: 120 },
  'trellis-2': { ad: 'TRELLIS.2 (en iyi kalite)', space: 'microsoft/TRELLIS.2', gpuSn: 240, tahminiSn: 200 },
  'sf3d': { ad: 'Stable Fast 3D (en hızlı)', space: 'stabilityai/stable-fast-3d', gpuSn: 60, tahminiSn: 40 },
};

let gradioSoz = null;
const gradio = () => (gradioSoz ||= import('@gradio/client'));

export class Uretim3DHatasi extends Error {
  constructor(mesaj, tur) { super(mesaj); this.tur = tur; }
}

function hatayiCevir(e) {
  const m = String(e?.message || e || '');
  if (/quota|runs limit/i.test(m)) {
    const sure = (m.match(/Try again in ([0-9:]+)/i) || [])[1];
    return new Uretim3DHatasi('Günlük ücretsiz GPU kotası doldu' + (sure ? ` (yaklaşık ${sure} sonra yenilenir)` : '') +
      '. Ayarlar ekranındaki Hugging Face token\'ı ekli değilse ekle; kota 24 saatte yenilenir.', 'kota');
  }
  if (/larger than the maximum allowed/i.test(m)) return new Uretim3DHatasi('Bu Space ücretsiz hesapta izin verilenden uzun GPU süresi istiyor. Ayarlardan başka bir 3D model seç.', 'kota');
  if (/metadata could not be loaded|sleeping|paused|building/i.test(m)) return new Uretim3DHatasi('3D Space şu an erişilemiyor (uyuyor, kapalı ya da yeniden başlıyor). Biraz sonra tekrar dene ya da başka bir model seç.', 'erisim');
  if (/zaman asimi|zaman aşımı|timeout/i.test(m)) return new Uretim3DHatasi('3D üretim zaman aşımına uğradı.', 'zaman');
  if (/abort/i.test(m)) return new Uretim3DHatasi('3D üretim iptal edildi.', 'iptal');
  return new Uretim3DHatasi('3D üretim başarısız: ' + m, 'bilinmiyor');
}

function dosyaUrl(d) {
  if (!d) return null;
  if (Array.isArray(d)) { for (const x of d) { const u = dosyaUrl(x); if (u) return u; } return null; }
  if (typeof d === 'string') return /^https?:/.test(d) ? d : null;
  if (d.url) return d.url;
  if (d.value) return dosyaUrl(d.value);
  return null;
}

async function izle(is, ilerleme, etiket) {
  let son = null;
  for await (const m of is) {
    if (m.type === 'status') {
      if (m.stage === 'error') throw new Error(m.message || 'Space hata döndü');
      const durum = m.queue && m.position != null && m.position > 0 ? 'kuyruk' : (m.stage === 'pending' ? 'isleniyor' : m.stage);
      ilerleme?.({ durum, sira: m.position, eta: m.eta, etiket, adim: m.progress_data?.[0] });
    } else if (m.type === 'data') { son = m.data; }
  }
  return son;
}

async function indir(url, token) {
  let r = await fetch(url).catch(() => null);
  if ((!r || !r.ok) && token) r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!r) throw new Error('GLB indirilemedi');
  if (!r.ok) throw new Error('GLB indirilemedi: HTTP ' + r.status);
  const b = await r.blob();
  return new Blob([b], { type: 'model/gltf-binary' });
}

/**
 * Fotograftan GLB uretir.
 * @returns {Promise<Blob>} GLB
 */
export async function uret3D(foto, { servis = 'hunyuan3d-2', token, ilerleme, sinyal, zamanAsimiSn = 600 } = {}) {
  if (globalThis.__arTest?.uret3D) return globalThis.__arTest.uret3D(foto, { servis, ilerleme });
  const tanim = SERVISLER[servis];
  if (!tanim) throw new Uretim3DHatasi('Bilinmeyen 3D servisi', 'bilinmiyor');
  const baslangic = Date.now();
  let zamanlayici;
  const zamanAsimi = new Promise((_, red) => {
    zamanlayici = setTimeout(() => red(new Error('zaman asimi')), zamanAsimiSn * 1000);
  });
  const iptal = new Promise((_, red) => sinyal?.addEventListener('abort', () => red(new Error('abort')), { once: true }));
  const sure = setInterval(() => ilerleme?.({ gecenSn: Math.round((Date.now() - baslangic) / 1000), tahminiSn: tanim.tahminiSn }), 1000);
  try {
    return await Promise.race([calistir(tanim, servis, foto, token, ilerleme), zamanAsimi, iptal]);
  } catch (e) {
    throw e instanceof Uretim3DHatasi ? e : hatayiCevir(e);
  } finally {
    clearTimeout(zamanlayici); clearInterval(sure);
  }
}

async function calistir(tanim, servis, foto, token, ilerleme) {
  const { Client, handle_file } = await gradio();
  ilerleme?.({ durum: 'baglaniyor', etiket: tanim.ad });
  const c = await Client.connect(tanim.space, token ? { token } : {});
  const dosya = handle_file(foto);
  if (servis === 'hunyuan3d-2') {
    const veri = await izle(c.submit('/generation_all', {
      caption: '', image: dosya, mv_image_front: null, mv_image_back: null, mv_image_left: null, mv_image_right: null,
      steps: 30, guidance_scale: 5, seed: 1234, octree_resolution: 256, check_box_rembg: true, num_chunks: 8000, randomize_seed: true,
    }), ilerleme, 'Şekil ve doku üretiliyor');
    // [beyaz mesh, dokulu mesh, html, istatistik, seed]
    const url = dosyaUrl(veri?.[1]) || dosyaUrl(veri?.[0]);
    if (!url) throw new Error('Space GLB döndürmedi');
    return indir(url, token);
  }
  if (servis === 'trellis-2') {
    await c.predict('/start_session', {});
    ilerleme?.({ durum: 'isleniyor', etiket: 'Arka plan kaldırılıyor' });
    const on = await c.predict('/preprocess_image', { input: dosya });
    await izle(c.submit('/image_to_3d', { image: on.data[0], seed: 0, resolution: '1024' }), ilerleme, 'Şekil ve doku üretiliyor');
    const veri = await izle(c.submit('/extract_glb', { decimation_target: 300000, texture_size: 2048 }), ilerleme, 'GLB çıkarılıyor');
    const url = dosyaUrl(veri?.[1]) || dosyaUrl(veri?.[0]);
    if (!url) throw new Error('Space GLB döndürmedi');
    return indir(url, token);
  }
  if (servis === 'sf3d') {
    const veri = await izle(c.submit('/run_button', {
      input_image: dosya, foreground_ratio: 0.85, remesh_option: 'None', vertex_count: -1, texture_size: 1024,
    }), ilerleme, 'Model üretiliyor');
    const url = dosyaUrl(veri?.[1]) || dosyaUrl(veri);
    if (!url) throw new Error('Space GLB döndürmedi');
    return indir(url, token);
  }
  throw new Error('Desteklenmeyen servis');
}

// Ayarlar > Test et: token gecerli mi
export async function hfTokenTest(token) {
  const r = await fetch('https://huggingface.co/api/whoami-v2', { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error('Token geçersiz (HTTP ' + r.status + ')');
  const j = await r.json();
  return { kullanici: j.name, tur: j.isPro ? 'PRO' : 'ücretsiz' };
}

export async function spaceDurumu(servis) {
  const s = SERVISLER[servis];
  const r = await fetch(`https://huggingface.co/api/spaces/${s.space}`);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  return j.runtime?.stage || 'bilinmiyor';
}
