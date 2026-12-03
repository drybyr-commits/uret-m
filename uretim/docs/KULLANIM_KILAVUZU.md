# BOCCHI | Kütahya Üretim Yönetim ve Karar Destek Sistemi: Kullanım Kılavuzu

## 1. Panel nedir, nasıl açılır?

- Panel tek bir dosyadır: `index.html`. Çift tıklayıp Chrome, Edge, Safari veya Firefox'ta açmanız yeterli.
- Kurulum ve sunucu gerekmez. İnternet yalnız BOCCHI sitelerindeki ürün görsellerini ve PDF'leri göstermek için gerekir. Tablolar, grafikler ve hesaplar internetsiz de çalışır.
- Yüklediğiniz veriler yalnız kendi tarayıcınızda (IndexedDB) saklanır. Dışarıya hiçbir veri gönderilmez.
- Aynı bilgisayarda aynı tarayıcıyla açtığınız sürece veriler kalır. Başka bilgisayara taşımak için **Veri Yönetimi → Yedek al (JSON)** kullanın.

## 2. Ekran düzeni

- **Sol menü:** modüller. Grup başlığına tıklayınca menü açılır ya da kapanır. Mobilde ☰ ile açılır.
- **Üst arama:** ürün kodu veya adı yazın. Öneriden bir kod seçerseniz ürün detay ekranı açılır. Enter'a basarsanız tüm modüller o metinle filtrelenir. Filtreyi kaldırmak için "Arama: … ✕" etiketine tıklayın.
- **Filtreler:**
  - Senaryo: Mevcut / Mantıklı iyileşme / Olması gereken.
  - Makine (tezgah), ürün grubu, müşteri, proses, tarih aralığı.
  - Müşteri, proses ve tarih filtreleri ilgili Excel yüklendiğinde dolar. Veri yoksa "veri yok" yazar.
- **KPI kartları:** tıklanabilir kartlar ilgili modüle götürür.
- **Tablolar:**
  - Başlığa tıklayınca sıralanır.
  - Arama kutusuyla süzülür.
  - "Excel" düğmesiyle o tablo indirilir.
  - Ürün koduna tıklayınca ürün detayı açılır.
- **⬇ Excel (üst):** panelin tüm verisini (ürünler, tezgah kapasitesi, doğrulama, yüklenen tablolar, değişiklik kaydı) tek dosyada indirir.
- **🖨 Rapor:** açık modülü yönetici raporu olarak yazdırır veya PDF'e kaydeder. Yazdırırken tema otomatik açık renge geçer.
- **◐:** açık / koyu tema.

## 3. Renkler (RAG)

| Renk | Anlamı |
|---|---|
| Yeşil | Mevcut verimlilikle sipariş ay içinde karşılanıyor |
| Sarı | Mevcut verimlilikle bitmiyor, hedef verimlilikte bitiyor |
| Kırmızı | Hedef planda da bitmiyor: ek göz / kalıp gerekli |
| Mavi (Stoğa) | Sipariş yok, göz bağlı: stoğa çalışan kalıp |
| Gri | Veri yok |

Durum renkleri her zaman yazılı etiketle birlikte gösterilir; yalnız renge bakmanız gerekmez.

## 4. Modüller

- **Yönetici Özeti:** aylık net depo hedefi, senaryo kalitesi, fabrika darboğazı, sipariş karşılama, riskli kodlar, Kasım fiili.
- **Ürün Kataloğu:** kitaptaki tüm ürün kodları. Her kartta BOCCHI resmi sitesindeki görsel, site kodu ve eşleşme durumu görünür. Filtreler: Doğrulandı / Kontrol gerekli / Yalnız bağlantı / Bulunamadı.
- **Ürün detayı (ürün kodu ana referans):**
  - Fotoğraf ve teknik çizim ayrı sekmelerdedir.
  - Görsele tıklayınca büyütülür. ＋/－ ya da Ctrl+tekerlek ile yakınlaştırılır, çift tıklama 2×'e geçer, "⬇ İndir" ile kaydedilir.
  - Ölçüler, renkler, montaj tipi, PDF'ler ve kaynak bağlantısı listelenir.
  - Kodun üç senaryodaki üretim, fire, fırın verimi, sipariş ve risk bilgisi de buradadır.
- **Üretim Takibi:**
  - Aylık plan: kitaptaki senaryo hesapları ve Aralık hedef tablosu.
  - Günlük / haftalık / aylık / yıllık plan-fiili: "Günlük Üretim" şablonu yüklendikçe dolar.
- **Kalıp ve Makine:** tezgah kapasitesi, göz/kalıp sayıları, makine kullanımı. Kalıp ömrü için "Kalıp" şablonu kullanılır.
- **Kapasite ve Personel:** istasyon yükleri, istasyon dengesi, fabrika planı. Personel için "Personel" şablonu kullanılır.
- **Kalite ve Fire:**
  - Verim zinciri, YM firesi, grup verimleri, kayıp haritası, Pareto.
  - **Gizli fire:** net döküm ile 1. pişirime giren arasındaki fark ve tamir farkı. Bunlar kitaptan hesaplanan *tahmini* değerlerdir.
- **Fırın Yönetimi:**
  - Doluluk, m² kapasitesi, senaryolara göre fırın grubu, duyarlılık.
  - **Fırın verimliliği = Kalite ÷ 1. pişirime giren** (1. pişirim brüt esası).
- **Stok ve Sipariş:** kod bazında tekil sipariş ihtiyacı, bitmeyen kodlar. Stok için "Stok" şablonu kullanılır.
- **Malzeme ve Maliyet / Sevkiyat:** ilgili şablon yüklenene kadar "veri bekleniyor" gösterir. Sıfır gösterilmez.
- **Riskler ve Aksiyonlar:** kitaptaki aksiyon planı ve koddan türetilen riskler.
- **Veri Yönetimi:** Excel yükleme, şablon indirme, yedek, hedefler.
- **Veri Doğrulama:** Okuyucu ve Onaylayıcı kontrolleri.
- **Eksik Veri Listesi:** yüklenmemiş veri türleri ve sitede doğrulanamayan ürünler.
- **Varsayımlar ve Kaynaklar:** kitaptaki varsayımlar ve tüm kaynak bağlantıları.

## 5. Veri güncelleme (veri kaybı olmadan)

1. **Veri Yönetimi**'ne girin.
2. İlgili şablonu indirin (Günlük Üretim, Sipariş, Stok, Sevkiyat, Kalıp, Personel, Fırın Günlük, Kalite/Fire, Maliyet, Malzeme). Sütun başlıklarını değiştirmeyin.
3. Doldurduğunuz Excel'i kutuya sürükleyin ya da "Excel seç" ile seçin. Birden çok dosya aynı anda yüklenebilir.
4. Panel dosyanın türünü başlıklardan tanır:
   - **Geçmişli veriler** (günlük üretim, sevkiyat, fırın günlük, kalite/fire, kalıp, personel, maliyet, malzeme) anahtar alanlara göre birleştirilir. Aynı gün + kod + tezgah tekrar yüklenirse eski satırın yerini alır, diğer satırlar korunur.
   - **Anlık veriler** (sipariş, stok) yeni dosya geldiğinde son durumla değiştirilir. Eski yükleme değişiklik kaydında kalır.
   - **Kapasite / verimlilik kitabı** (bu ayki gibi) ay adıyla ayrı kitap olarak saklanır. Veri Yönetimi'nden aktif kitap seçilir, önceki aylar silinmez.
5. Her yükleme sonrası **Veri Doğrulama** sayfasına bakın.

Yedek: düzenli olarak **Yedek al (JSON)** yapın. Başka bilgisayarda **Yedeği geri yükle** ile aynı duruma dönersiniz.

## 6. İki aşamalı doğrulama

- **Okuyucu (Reader):** kod biçimi (4 hane), tekrarlı satır, boş zorunlu hücre, birden çok tezgahta üretilen kod (ör. 1416), sayfa adı ile içerik uyuşmazlığı.
- **Onaylayıcı (Approver):**
  - Satır toplamları = TOPLAM satırı.
  - Sipariş ihtiyacı kod bazında tekil toplanır (birden çok tezgahta üretilen kod ham toplamda çift sayılır).
  - Sayfalar arası tutarlılık.
  - Fırın verimliliği = kalite ÷ 1. pişirime giren, kitaptaki değerle karşılaştırılır.
  - Hedef tablo net depo toplamı = panelin hedef değeri.
  - Katalog eşleşmesi.
- Durumlar: **TAMAM**, **UYARI** (bakılmalı), **HATA** (veri düzeltilmeden karar verilmemeli), **BİLGİ**.

## 7. Veri kuralları

- Eksik veri **sıfır kabul edilmez**: "—" veya "veri bekleniyor" gösterilir.
- **Tahmini** değerler "tahmini", **gerçekleşen** değerler "fiili" etiketiyle ayrılır.
- Rakam, görsel veya teknik çizim uydurulmaz. BOCCHI resmi sitelerinde doğrulanamayan ürünlerde görsel boş kalır ve ürün Eksik Veri Listesi'ne düşer.
- Kitaptaki tuzaklar:
  - "Hesap Mevcut" sayfası aslında MANTIKLI İYİLEŞME, "Hesap İyileştirme." sayfası MEVCUT senaryosudur. Panel senaryoyu sayfa adından değil, A1 başlığından okur.
  - Esaslar'daki DDM-3 "Kasım brüt döküm" değeri oran tabanıdır (diğer DDM tezgahlarının toplamı), fiili döküm değildir.

## 8. Hedefler

- **Mevcut duruma göre hedef** (net depo, Aralık hedef tablosu) ve **iyileştirilmiş hedef** panelde ayrı tutulur. Gömülü değerler kullanıcı kararıdır; kaynağı ve notu Yönetici Özeti kartında görünür.
- Kitapta bilgi amaçlı geçen başka hedef rakamları panel hedefi sayılmaz.
- Hedefleri **Veri Yönetimi → Hedefler** bölümünden değiştirebilirsiniz. Her değişiklik kayda geçer.

## 9. Ürün görsel kaynakları

- Kaynaklar: bocchiusa.com (ABD) ve bocchibagno.com (AB/TR). Panelin ürün kodu, site kodunun ilk 4 hanesidir (ör. 1138 → 1138-001-0120).
- Eşleşme durumları:
  - **Doğrulandı:** kod ve ürün adı resmi sitede eşleşti.
  - **Kontrol gerekli:** kod eşleşti ama ad farklı. Gözle teyit edin.
  - **Yalnız bağlantı:** ürün yalnız AB sitesinde bulundu. Görsel ve ölçü otomatik alınamadı, bağlantıdan bakılır.
  - **Bulunamadı:** resmi sitede yok. Eksik listesindedir.
- Görseller BOCCHI sunucusundan canlı yüklenir. İnternet yoksa görsel alanında uyarı çıkar.

## 10. Sık sorulanlar

- **Verilerim kayboldu mu?** Tarayıcı geçmişi / site verisi temizlenirse IndexedDB silinir. Yedekten geri yükleyin.
- **Yeni sürüm panel dosyası geldiğinde?** Yeni `index.html`'i aynı tarayıcıda açın. Yerel verileriniz korunur. Yeni dosyada olup sizde olmayan kitaplar eklenir.
- **Gömülü veriye dönmek:** Veri Yönetimi → Sıfırla. Önce yedek alın.
