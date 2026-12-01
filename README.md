# AR Önizleme — Mobilya ve Duvar Çerçevesi

Bir ürünün fotoğrafından gerçek boyutlu (1:1) 3D model çıkarıp iPhone Safari'de AR ile odada gösteren kişisel prototip.

**Link:** https://bcyum.github.io/ar-mobilya

## Kullanım

1. **Ayarlar** → Gemini API anahtarı ve Hugging Face token gir (ikisi de ücretsiz), **Test et**.
2. **+ Yeni** → fotoğraf seç (kamera, galeri, mağaza görseli, ürün sayfası ekran görüntüsü).
   - Yerleşim türünü AI önceden seçer: *Zemin (mobilya)* / *Duvar (çerçeve, tablo, ayna...)*. Değiştirebilirsin.
   - Ölçüleri istersen kendin gir. Girdiğin ölçü her zaman AI tahmininin önüne geçer; boş alanları AI tahmin eder.
   - Mod: **AI ile 3D** (önerilen) ya da **Hızlı model**.
3. **Ölçü onayı:** Fotoğraf üzerinde G / Y / D okları ve cm etiketleri görünür. Güveni düşük alanlar sarı işaretlenir, tahminin dayanağı yazar. *Oran kilidi* açıksa tek ölçüyü değiştirince diğerleri fotoğraftaki orana göre güncellenir. Altta 3D üretim ilerlemesi görünür.
4. **Zemin:** 3D model arka planda üretilir. Ölçüyü onaylayınca model onaylı ölçüye ölçeklenir.
   **Duvar:** 4 köşe otomatik bulunur (sürükleyerek düzeltebilirsin), perspektif düzeltilir, ince kutu olarak model çıkar.
5. **Önizleme:** Dönen 3D model, fotoğrafla yan yana. Ölçü çizgileri ve cm etiketleri açılıp kapanabilir. Ölçülen boyut onaylı ölçüden 1 cm'den fazla saparsa kırmızı uyarı çıkar. Hizalama bölümünde 90° döndürme, eğim düzeltme ve otomatik düzeltme var.
6. **Odamda Gör:** iPhone'da Quick Look açılır. Ölçek sabittir. İstersen ölçü çizgileri AR'da da görünür.
7. **Duvar Düzenleri:** Kayıtlı duvar ürünlerinden galeri duvarı kur. Sürükleme, ızgaraya ve diğer çerçevelere yakalama, şablonlar, aralık ayarı, ortalama ve koltuk/konsol referans gölgesi var. Kaydedince hepsi tek GLB/USDZ olur. 2–3 alternatifi seçip yan yana karşılaştırabilirsin.
8. **Ayarlar → Dışa / İçe aktar:** Tüm ürün ve düzenler, bloblar dahil tek .json dosyaya kaydedilir. API anahtarları yedeğe yazılmaz.

## Seçilen servisler (tamamen ücretsiz)

| İş | Servis | Neden |
|---|---|---|
| Ölçü ve ürün analizi | **Google Gemini API**, ücretsiz katman (varsayılan model `gemini-flash-latest`, Ayarlar'dan değiştirilebilir) | Görsel girdi destekliyor, tarayıcıdan doğrudan çağrılabiliyor (CORS doğrulandı) |
| Zemin 3D üretimi | **Hugging Face ZeroGPU Space'leri** (`@gradio/client` ile tarayıcıdan): varsayılan **tencent/Hunyuan3D-2**; alternatif **microsoft/TRELLIS.2** ve **stabilityai/stable-fast-3d** | Ücretsiz; dokulu GLB veriyor; arka planı Space kendisi kaldırıyor |
| Duvar ürünleri | Cihazda: 4 köşe perspektif düzeltme + three.js ince kutu | Daha doğru ve ücretsiz |

Anahtarlar **yalnızca bu cihazın tarayıcısında** (localStorage) saklanır. Kodda, repoda ve yedek dosyasında yoktur.

- Gemini anahtarı: https://aistudio.google.com → *Get API key*
- Hugging Face token: https://huggingface.co/settings/tokens → *Read* yetkisi yeterli

## Maliyet

**0 TL.** Sınırlar:

| Space | İstediği GPU süresi | Ücretsiz hesapta (günlük ~5 dk ZeroGPU) |
|---|---|---|
| Hunyuan3D-2 | ~90 sn | günde yaklaşık 3 model |
| TRELLIS.2 | 120 + 120 sn | günde yaklaşık 1 model |
| Stable Fast 3D | ~60 sn | günde yaklaşık 5 model |

- Kota 24 saatte bir yenilenir. Girişsiz (tokensız) kota çok düşüktür.
- Kotanın istenen süreden mi yoksa gerçek kullanımdan mı düştüğü doğrulanmadı; günlük sayılar yaklaşık.
- Hunyuan3D-2.1, ücretsiz hesabın izin verdiğinden uzun GPU süresi (270 sn) istediği için listede yok.
- Gemini ücretsiz katmanında günlük istek sınırı var.
- Kalan kotayı iki servis de API ile bildirmiyor. Kota dolunca uygulama anlaşılır bir hata mesajı gösterir. Ayarlar ekranında bu ayın analiz ve üretim sayacı var.

## Bilinen sınırlar

- **Space'ler topluluk altyapısı:** Uyuyabilir, kapanabilir, API'leri değişebilir. Bu durumda Ayarlar'dan başka model seç.
- **Tek fotoğraftan 3D:** Görünmeyen arka ve yan yüzler tahmin edilir. Düz yüzeyler ve keskin kenarlar yumuşak çıkabilir.
- **Ürünün ön yüzü:** Modelin önü +Z yönüne bakmayabilir. Önizlemedeki 90° döndürme butonlarıyla düzelt; döndürünce oran uyarısı yeniden çıkabilir.
- **Ölçü tahmini:** AI'ın verdiği ölçüler yaklaşıktır. Gerçek ölçüyü biliyorsan gir.
- **QR kod:** Masaüstünde gösterilen QR kod uygulamayı açar. Ürünler tarayıcıya özel saklandığı için telefonda görmek için yedeği dışa aktarıp telefonda içe aktarman gerekir.
- **Çevrimdışı:** Kayıtlı modeller ve Hızlı mod çalışır, AI modu çalışmaz.
- **Model boyutu:** Doku en fazla 2048 px'e, model 300 bin üçgene indirilir. 15 MB hedefi ayrıca zorlanmıyor.
- **Arka plan kaldırma:** Cihazda değil, seçilen Space'in kendi adımında yapılır.

## iPhone test listesi

- [ ] Zemin modeli zemine oturuyor mu (havada ya da gömülü değil)?
- [ ] Duvar modeli Quick Look'ta **gerçekten duvara yapışıyor mu** (USDZ dikey düzlem sabitleme)?
- [ ] Ölçü gerçek mi? Metreyle karşılaştır: 180 cm'lik ürün AR'da 180 cm görünmeli.
- [ ] "AR'da ölçü çizgilerini göster" açıkken çizgiler ve cm yazıları Quick Look'ta görünüyor mu?
- [ ] Duvar düzeni AR'da tek parça, aralar doğru mu?
- [ ] Doku ters ya da ayna değil mi?
- [ ] Kamera / galeriden fotoğraf yönü doğru mu (EXIF)?
- [ ] Gemini ve Hugging Face "Test et" butonları çalışıyor mu? İlk gerçek 3D üretim kaç saniye sürdü?
- [ ] Ana ekrana ekleme (PWA) çalışıyor mu?

## Teknik

- Framework ve build adımı yok. ES module + importmap ile sabit CDN sürümleri:
  - three@0.183.2 (model-viewer ile aynı kopya)
  - @google/model-viewer@4.4.0
  - @gradio/client@2.8.0
  - meshoptimizer@1.3.0
  - qrcode-generator@2.0.4
- Birim metre. Zemin: taban y=0, orijin taban ortası, ön +Z. Duvar: arka yüz z=0, orijin arka yüz ortası.
- IndexedDB `ar-mobilya`, store'lar: `urunler`, `duvarDuzenleri`.

### Testler

```
python3 -m http.server 8080      # repo kökünde
node test/kabul.cjs              # Playwright; Gemini ve Space sahte servislerle değiştirilir
```
