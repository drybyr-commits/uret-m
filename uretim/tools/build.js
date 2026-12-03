// Kullanım: node tools/build.js <kapasite_kitabi.xlsx> [cikti_klasoru]
// Tek dosya panel üretir: dist/index.html (kütüphaneler, veri, katalog, kılavuz gömülü)
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const XLSX = require(path.join(ROOT, 'vendor/xlsx.full.min.js'));
const { marked } = require(path.join(ROOT, 'vendor/marked.umd.js'));
const BP = require(path.join(ROOT, 'src/parser.js'));
const kaynak = process.argv[2];
if (!kaynak) { console.error('Kaynak Excel yolu gerekli'); process.exit(1); }
const out = process.argv[3] || path.join(ROOT, 'dist');
const zaman = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 16).replace('T', ' '); // TR saati

const db = { kitaplar: {}, islem: {}, kayit: [], kaynaklar: [] };
const wb = XLSX.read(fs.readFileSync(kaynak), { type: 'buffer', cellDates: false });
const sonuc = BP.ingest(XLSX, db, wb, path.basename(kaynak).replace(/-bölmelerin çözülmüş hali/i, ''), zaman);
const hf = ['data/hedefler.local.json', 'data/hedefler.ornek.json'].map(f => path.join(ROOT, f)).find(f => fs.existsSync(f));
db.hedefler = JSON.parse(fs.readFileSync(hf, 'utf8'));
const kat = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/katalog.json'), 'utf8'));

const hata = BP.dogrula(db, kat).filter(x => x.durum === 'HATA');
console.log('Yüklenen:', sonuc.map(s => s.tip + ' ' + (s.donem || '')).join(', '));
console.log('Doğrulama HATA sayısı:', hata.length); hata.forEach(h => console.log('  ', h.kontrol, h.bulunan));

const md = fs.readFileSync(path.join(ROOT, 'docs/KULLANIM_KILAVUZU.md'), 'utf8');
const kilavuz = '<div class="card kilavuz">' + marked.parse(md) + '</div>';
const js = s => s.replace(/<\/script/gi, '<\\/script');
const data = 'window.SEED_DB=' + JSON.stringify(db) + ';\nwindow.KATALOG=' + JSON.stringify(kat) +
  ';\nwindow.BUILD_INFO=' + JSON.stringify({ zaman, kaynak: path.basename(kaynak) }) + ';\nwindow.KILAVUZ_HTML=' + JSON.stringify(kilavuz) + ';';
const rd = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let html = rd('src/index.html');
const parts = { '/*CSS*/': rd('src/app.css'), '/*XLSX*/': js(rd('vendor/xlsx.full.min.js')), '/*CHART*/': js(rd('vendor/chart.umd.min.js')), '/*DATA*/': js(data), '/*PARSER*/': js(rd('src/parser.js')), '/*APP*/': js(rd('src/app.js')) };
for (const k in parts) { const i = html.indexOf(k); html = html.slice(0, i) + parts[k] + html.slice(i + k.length); }
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'index.html'), html);
console.log('Yazıldı:', path.join(out, 'index.html'), (html.length / 1024 / 1024).toFixed(2) + ' MB');

// veri şablonları (panelin içindeki "Şablon indir" ile aynı yapı)
{
  const wb2 = XLSX.utils.book_new();
  const ac = [['BOCCHI | Kütahya Üretim Yönetim ve Karar Destek Sistemi — Veri Şablonları'], [''], ['Sayfa', 'Veri türü', 'Anahtar (mükerrer kontrolü)', 'Açıklama', 'Yükleme davranışı']];
  Object.entries(BP.SABLONLAR).forEach(([k, d]) => ac.push([k, d.ad, d.anahtar.join(' + '), d.aciklama, d.anlik ? 'Anlık görüntü: son yükleme güncel kabul edilir.' : 'Birikimli: aynı anahtar güncellenir, yeni kayıt eklenir.']));
  ac.push([''], ['Kurallar: Ürün Kodu 4 haneli model kodudur (ör. 1416). Boş hücre sıfır kabul edilmez. Sayfa adını ve başlıkları değiştirmeyin.']);
  XLSX.utils.book_append_sheet(wb2, XLSX.utils.aoa_to_sheet(ac), 'ACIKLAMA');
  Object.entries(BP.SABLONLAR).forEach(([k, d]) => XLSX.utils.book_append_sheet(wb2, XLSX.utils.aoa_to_sheet([d.kolonlar]), k));
  fs.writeFileSync(path.join(out, 'BOCCHI_Kutahya_Veri_Sablonlari.xlsx'), XLSX.write(wb2, { type: 'buffer', bookType: 'xlsx' }));
}
