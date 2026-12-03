# BOCCHI | Kütahya Üretim Yönetim ve Karar Destek Sistemi

Tek dosya, sunucusuz üretim paneli. Veriler tarayıcıda (IndexedDB) saklanır; yerel Excel yüklemeyle güncellenir.

## Derleme

```
node tools/build.js <KUTAHYA_MAKINE_KAPASITESI_VERIMLILIK_*.xlsx>
```

Çıktı: `dist/index.html` (kütüphaneler, kitap verisi, BOCCHI katalog eşleşmesi ve kılavuz gömülü) ve `dist/BOCCHI_Kutahya_Veri_Sablonlari.xlsx`.

`dist/` ve Excel dosyaları gerçek üretim verisi içerdiği için depoya konmaz (depo herkese açık).

## Klasörler

- `src/parser.js`: Excel okuyucu (kapasite kitabı + veri şablonları), birleştirme, iki aşamalı doğrulama. Tarayıcı ve Node ortak.
- `src/app.js`, `src/app.css`, `src/index.html`: arayüz.
- `data/katalog.json`: ürün kodu ↔ BOCCHI resmi site eşleşmesi (`tools/build_katalog.py` ile üretildi).
- `data/hedefler.ornek.json`: hedef dosyası örneği. Gerçek hedefler `data/hedefler.local.json` içinde tutulur (depoya konmaz).
- `docs/KULLANIM_KILAVUZU.md`: kullanım kılavuzu (panele de gömülür).
- `vendor/`: SheetJS 0.18.5, Chart.js, marked (yalnız derleme).
- `tools/test_parse.js`: okuyucu ve doğrulama testi.
