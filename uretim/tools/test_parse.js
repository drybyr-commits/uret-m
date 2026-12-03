const XLSX = require('../vendor/xlsx.full.min.js');
const BP = require('../src/parser.js');
const f = process.argv[2];
const wb = XLSX.read(require('fs').readFileSync(f));
const db = {};
const r = BP.ingest(XLSX, db, wb, require('path').basename(f), '2026-12-03 19:00');
console.log(JSON.stringify(r,null,1));
const k = db.kitaplar[db.aktifKitap];
for (const key of Object.keys(k)) { const v=k[key]; if (v && v.kayitlar) console.log(key, v.kayitlar.length, 'toplam:', !!v.toplam, 'baslik0:', v.baslik.slice(0,3).join(' / ')); }
console.log('hesap', Object.keys(k.hesap).map(s=>s+':'+k.hesap[s].kayitlar.length));
console.log('params', k.parametreler.length, 'kasim', k.kasimFiili.length, 'vars', k.varsayimlar.length, 'donem', k.donem, k.bitmeyenKod);
console.log('urun', BP.urunler(k).length);
const kat = require('../data/katalog.json');
const d = BP.dogrula(db, kat);
d.forEach(x=>console.log(x.durum.padEnd(6), x.asama.padEnd(9), x.kontrol, '|', x.beklenen, '|', x.bulunan, '|', x.aciklama));
console.log(Object.keys(k.tezgahKapasite.kayitlar[0]).slice(0,25));
console.log(k.grupVerim1 && Object.keys(k.grupVerim1.kayitlar[0]));
