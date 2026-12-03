/* BOCCHI | Kütahya Üretim Yönetim ve Karar Destek Sistemi
 * Veri altyapısı: Excel okuyucu (Reader), birleştirici ve doğrulayıcı (Approver).
 * Hem tarayıcıda (window.BP) hem Node'da (module.exports) çalışır. Sunucu gerekmez.
 * Kural: boş hücre sıfır kabul edilmez (null kalır); kaynak kitaptaki hesaplanmış değerler korunur.
 */
(function (root) {
  'use strict';

  // ---------- yardımcılar ----------
  const norm = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  const low = s => norm(s).toLocaleLowerCase('tr-TR');
  const isNum = v => typeof v === 'number' && isFinite(v);
  const isBlankRow = r => !r || r.every(v => v == null || norm(v) === '');
  const nn = r => (r || []).filter(v => v != null && norm(v) !== '').length;

  function sheetRows(XLSX, ws) {
    return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true });
  }

  // Başlık satırını bul: ilk hücre (A) `a` ile başlıyor ve ikinci tanımlayıcı başka bir hücrede varsa
  function findHeader(rows, a, b, from) {
    for (let i = from || 0; i < rows.length; i++) {
      const r = rows[i] || [];
      if (!low(r[0]).startsWith(low(a))) continue;
      if (!b) return i;
      if (r.some((v, j) => j > 0 && low(v).startsWith(low(b)))) return i;
    }
    return -1;
  }

  // Genel tablo okuyucu. Kayıtlar başlık metniyle anahtarlanır; TOPLAM satırı ayrı döner.
  function readTable(rows, a, b, opt) {
    opt = opt || {};
    const h = findHeader(rows, a, b, opt.from);
    if (h < 0) return null;
    const hdr = rows[h].map(norm);
    let grp = null;
    if (opt.groupRow) { // üst satırdaki grup başlıklarını ileri doldur
      grp = []; let cur = '';
      const g = rows[h - 1] || [];
      for (let j = 0; j < hdr.length; j++) { if (norm(g[j])) cur = norm(g[j]); grp[j] = cur; }
    }
    const keys = []; const seen = {};
    hdr.forEach((t, j) => {
      if (!t && !(opt.sub && norm((rows[h + 1] || [])[j]))) { keys[j] = null; return; }
      let k = t;
      if (opt.sub) { const s = norm((rows[h + 1] || [])[j]); if (s) k = (t ? t + ' · ' : (keys._last || '') + ' · ') + s; }
      if (t) keys._last = t;
      if (grp && grp[j]) k = grp[j] + ' | ' + k;
      if (seen[k]) k = k + ' #' + (++seen[k]); else seen[k] = 1;
      keys[j] = k;
    });
    const out = []; let total = null; let i = h + 1 + (opt.sub ? 1 : 0);
    for (; i < rows.length; i++) {
      const r = rows[i];
      if (isBlankRow(r)) { if (opt.allowGap && out.length === 0) continue; break; }
      const first = norm(r[0]);
      if (/^okuma/i.test(first) || /^\d\)\s/.test(first)) break;
      if (opt.sections && nn(r) <= 1 && first && !isNum(r[0])) { opt._bolum = first; continue; }
      if (nn(r) <= 1 && !isNum(r[0]) && out.length) break;
      const o = {};
      keys.forEach((k, j) => { if (k) o[k] = r[j] == null || norm(r[j]) === '' ? null : r[j]; });
      o._satir = i + 1; if (opt._bolum) o._bolum = opt._bolum;
      if (/^toplam/i.test(first)) { total = o; break; }
      out.push(o);
    }
    return { baslik: keys.filter(Boolean), kayitlar: out, toplam: total, basSatir: h + 1, bitis: i + 1 };
  }

  // Alan erişimi: başlık metninin başlangıcıyla eşleştir (sütun adları uzun ve açıklamalı)
  function F(o, prefix) {
    if (!o) return null;
    if (prefix in o) return o[prefix];
    const p = low(prefix);
    for (const k in o) if (low(k).startsWith(p)) return o[k];
    for (const k in o) { const seg = low(k).split(' | ').pop(); if (seg.startsWith(p)) return o[k]; }
    for (const k in o) if (low(k).includes(p)) return o[k];
    return null;
  }

  function notes(rows) { // "Okuma:" satırları ve sayfa açıklaması
    const r = [];
    rows.forEach((row, i) => { const t = norm(row && row[0]); if (/^okuma/i.test(t) || /^takvim notu/i.test(t)) r.push(t); });
    return r;
  }

  // ---------- 1) Makine kapasitesi ve verimlilik kitabı ----------
  function isKapasiteKitabi(wb) {
    const n = wb.SheetNames.map(low);
    return n.includes('esaslar') && n.some(s => s.startsWith('verim zinciri')) && n.some(s => s.startsWith('tezgah kapasitesi'));
  }

  function parseKapasiteKitabi(XLSX, wb, dosya) {
    const S = {}; wb.SheetNames.forEach(n => { S[low(n)] = sheetRows(XLSX, wb.Sheets[n]); S[low(n)]._ad = n; });
    const get = p => { for (const k in S) if (k.startsWith(low(p))) return S[k]; return null; };
    const R = { tip: 'kapasite_kitabi', dosya: dosya, sayfalar: wb.SheetNames.slice(), uyarilar: [] };

    const es = get('esaslar');
    if (es) {
      R.baslik = norm(es[0] && es[0][0]);
      const p = readTable(es, 'Parametre', 'Değer');
      R.parametreler = p ? p.kayitlar.map(o => ({ ad: norm(F(o, 'Parametre')), deger: F(o, 'Değer'), kaynak: norm(F(o, 'Kaynak')) })) : [];
      R.tezgahEsas = readTable(es, 'Tezgah', 'Bağlı göz');
      R.hedefTabloEsas = readTable(es, 'Tezgah (tablodaki', 'Ürün');
      R.tezgahEsleme = readTable(es, 'Tezgah', 'Tablodaki satır');
      R.ymFire = readTable(es, 'Tezgah', 'Kasım brüt döküm');
      R.grupKalite = readTable(es, 'Ürün grubu', 'Kasım 1. pişirim brüt');
      R.firinDoluluk = readTable(es, 'Dönem', 'Gün');
      const kf = readTable(es, 'Kalem', 'Değer');
      R.kasimFiili = kf ? kf.kayitlar.map(o => ({ kalem: norm(F(o, 'Kalem')), deger: F(o, 'Değer'), kaynak: norm(F(o, 'Kaynak')) })) : [];
    }

    // Hesap sayfaları: senaryo, sayfa adından değil A1 başlığından tanınır (sayfa adları senaryoyla uyuşmayabilir)
    R.hesap = {};
    wb.SheetNames.filter(n => low(n).startsWith('hesap')).forEach(n => {
      const rows = S[low(n)]; const t = low(rows[0] && rows[0][0]);
      let sc = null;
      if (t.includes('mevcut verimlilik')) sc = 'mevcut';
      else if (t.includes('mantıklı iyileşme')) sc = 'iyilestirme';
      else if (t.includes('olması gereken')) sc = 'hedef';
      if (!sc) { R.uyarilar.push('Hesap sayfası senaryosu tanınamadı: ' + n); return; }
      const tb = readTable(rows, 'Tezgah', 'Kod', { groupRow: false });
      if (!tb) return;
      tb.sayfa = n; tb.aciklama = norm(rows[1] && rows[1][0]); tb.notlar = notes(rows);
      const beklenen = { mevcut: 'iyileştirme', iyilestirme: 'mevcut', hedef: 'hedef' };
      if (sc === 'mevcut' && !low(n).includes('mevcut')) R.uyarilar.push(`"${n}" sayfasının başlığı MEVCUT VERİMLİLİK senaryosunu gösteriyor; senaryo başlığa göre okundu.`);
      if (sc === 'iyilestirme' && !low(n).includes('iyileş')) R.uyarilar.push(`"${n}" sayfasının başlığı MANTIKLI İYİLEŞME senaryosunu gösteriyor; senaryo başlığa göre okundu.`);
      R.hesap[sc] = tb;
    });

    const tk = get('tezgah kapasitesi');
    if (tk) { R.tezgahKapasite = readTable(tk, 'Tezgah', 'Ürün grubu', { groupRow: true }); R.tezgahKapasite.notlar = notes(tk); }

    const fs = get('fırın ve sırlama');
    if (fs) {
      R.firinGrup = {};
      const labels = [['kasim', 'KASIM FİİLİ'], ['mevcut', 'MEVCUT'], ['iyilestirme', 'MANTIKLI'], ['hedef', 'OLMASI GEREKEN']];
      let from = 0;
      labels.forEach(([k]) => { const t = readTable(fs, 'Ürün grubu', '1. pişirime giren', { from }); if (t) { R.firinGrup[k] = t; from = t.bitis; } });
      R.darbogaz = readTable(fs, 'Kalem', 'Kasım fiili', { sections: true });
      R.firinDuyarlilik = readTable(fs, 'Fırın kapasitesi için değer', 'Kapasite');
      R.firinNotlar = notes(fs);
    }

    const sk = get('sipariş ve kapasite');
    if (sk) {
      R.siparisGrup = readTable(sk, 'Ürün grubu', 'Bağlı göz');
      R.siparisKod = readTable(sk, 'Kod', 'Ürün');
      R.siparisNotlar = notes(sk);
      const r72 = sk.find(r => low(r && r[0]).startsWith('sipariş ay içinde bitmeyen'));
      if (r72) R.bitmeyenKod = { toplam: r72[5], mevcut: r72[9], iyilestirme: r72[10], hedef: r72[11] };
    }

    const ak = get('aksiyon');
    if (ak) {
      R.kayipHaritasi = readTable(ak, 'Adım', 'Mevcut');
      R.kazancKoprusu = readTable(ak, 'Adım', 'Fabrika kalite');
      R.kopruTumDokum = readTable(ak, 'Adım', 'Kalite (adet');
      R.aksiyonlar = readTable(ak, '#', 'Aksiyon');
      R.aksiyonNotlar = notes(ak);
    }

    const vz = get('verim zinciri');
    if (vz) {
      R.verimZinciri = readTable(vz, 'Adım', 'Kasım fiili');
      R.yuzDokum = readTable(vz, '100 brüt dökümden', 'Kasım fiili');
      R.grupVerim1 = readTable(vz, 'Ürün grubu', 'YARI MAMUL', { sub: true });
      R.grupVerim2 = readTable(vz, 'Ürün grubu', 'FIRIN VERİMLİLİĞİ', { sub: true });
      R.verimNotlar = notes(vz);
    }

    const ist = get('istasyon');
    if (ist) {
      R.istasyonYuk = readTable(ist, 'İstasyon', 'Birim');
      R.fabrikaPlani = readTable(ist, 'Kalem', 'Birim');
      R.istasyonGereken = readTable(ist, 'İstasyon', 'Bugünkü kapasite');
      R.istasyonNotlar = notes(ist);
    }

    const aht = get('aralık hedef');
    if (aht) { R.hedefTablo = readTable(aht, 'Tezgah', 'Kalıp sayısı'); R.hedefSenaryo = readTable(aht, 'Fırın alanı senaryosu', 'Fırın alanı'); }

    const hp = get('hedef plan');
    if (hp) { R.hedefPlan = readTable(hp, 'Tezgah', 'Ürün grubu'); R.hedefPlanGrup = readTable(hp, 'Ürün grubu', 'Bağlı göz'); }

    const vv = get('veri ve varsayım');
    if (vv) {
      R.varsayimlar = [];
      let bolum = '';
      for (let i = 4; i < vv.length; i++) {
        const r = vv[i] || []; if (isBlankRow(r)) continue;
        if (nn(r) === 1 && norm(r[0])) { bolum = norm(r[0]); continue; }
        R.varsayimlar.push({ bolum, konu: norm(r[0]), kural: norm(r[1]), kaynak: norm(r[2]) });
      }
    }
    // dönem: dosya adından veya başlıktan
    const m = (dosya + ' ' + (R.baslik || '')).toLocaleUpperCase('tr-TR').match(/(OCAK|ŞUBAT|MART|NİSAN|MAYIS|HAZİRAN|TEMMUZ|AĞUSTOS|EYLÜL|EKİM|KASIM|ARALIK)[ _-]*(20\d\d)/);
    R.donem = m ? (m[1][0] + m[1].slice(1).toLocaleLowerCase('tr-TR') + ' ' + m[2]) : null;
    return R;
  }

  // ---------- 2) Şablon tabanlı işlem verileri ----------
  // anahtar: mükerrer kontrolü; anlik=true ise her yükleme bir anlık görüntüdür (önceki silinmez, tarihli saklanır)
  const SABLONLAR = {
    GUNLUK_URETIM: { ad: 'Günlük Üretim (plan-fiili)', anahtar: ['Tarih', 'Vardiya', 'Tezgah', 'Ürün Kodu', 'Aşama'],
      kolonlar: ['Tarih', 'Vardiya', 'Tezgah', 'Ürün Kodu', 'Aşama', 'Plan Adet', 'Gerçekleşen Adet', 'Fire Adet', 'Fire Nedeni', 'Not'],
      aciklama: 'Aşama: Döküm / Kurutma / Sırlama / 1. Pişirim / 2. Pişirim / Kalite (depo). Aynı tarih-vardiya-tezgah-kod-aşama tekrar gelirse güncellenir.' },
    SIPARIS: { ad: 'Siparişler ve Terminler', anahtar: ['Sipariş No', 'Satır No', 'Ürün Kodu'], anlik: true,
      kolonlar: ['Sipariş No', 'Satır No', 'Müşteri', 'Ülke', 'Ürün Kodu', 'Renk', 'Sipariş Adet', 'Sevk Edilen', 'Açık Adet', 'Sipariş Tarihi', 'Termin'],
      aciklama: 'Haftalık tam liste (anlık görüntü). Açık Adet boşsa Sipariş − Sevk hesaplanır, kaynak değer varsa aynen korunur.' },
    STOK: { ad: 'Yarı Mamul ve Mamul Stok', anahtar: ['Sayım Tarihi', 'Ürün Kodu', 'Stok Tipi', 'Depo / Aşama'], anlik: true,
      kolonlar: ['Sayım Tarihi', 'Ürün Kodu', 'Stok Tipi', 'Depo / Aşama', 'Adet', 'Siparişe Ayrılan', 'Serbest Stok'],
      aciklama: 'Stok Tipi: Yarı Mamul / Mamul. Serbest Stok boşsa Adet − Siparişe Ayrılan hesaplanır (ayrılan doğrulanmışsa).' },
    SEVKIYAT: { ad: 'Sevkiyatlar', anahtar: ['İrsaliye No', 'Ürün Kodu', 'Sipariş No'],
      kolonlar: ['Sevk Tarihi', 'İrsaliye No', 'Müşteri', 'Ülke', 'Ürün Kodu', 'Adet', 'Sipariş No', 'Termin'],
      aciklama: 'Termin doluysa zamanında sevk oranı hesaplanır.' },
    KALIP: { ad: 'Aktif Kalıp Envanteri ve Ömür', anahtar: ['Kalıp No'],
      kolonlar: ['Kalıp No', 'Ürün Kodu', 'Tezgah', 'Göz Sayısı', 'Devreye Giriş', 'Toplam Döküm', 'Tasarım Ömrü (döküm)', 'Durum', 'Not'],
      aciklama: 'Kalan ömür = Tasarım Ömrü − Toplam Döküm. Durum: Aktif / Yedek / Hurda / Bakımda.' },
    PERSONEL: { ad: 'Personel', anahtar: ['Dönem', 'Bölüm', 'Vardiya'],
      kolonlar: ['Dönem', 'Bölüm', 'Vardiya', 'Mevcut Kişi', 'Hedef Kişi', 'Not'],
      aciklama: 'Dönem: YYYY-AA. Bölüm: Döküm / Kurutma / Sırlama / Fırın / Kalite / Paketleme / Bakım.' },
    FIRIN_GUNLUK: { ad: 'Fırın Şarj Kayıtları', anahtar: ['Tarih', 'Fırın', 'Şarj No'],
      kolonlar: ['Tarih', 'Fırın', 'Şarj No', 'Alan (m²)', 'Adet', 'Pişirim (1/2/3)'],
      aciklama: 'Doluluk = günlük alan ÷ (aylık kapasite ÷ 30).' },
    KALITE_FIRE: { ad: 'Kalite ve Fire (hata bazında)', anahtar: ['Tarih', 'Ürün Kodu', 'Proses', 'Hata Tipi'],
      kolonlar: ['Tarih', 'Ürün Kodu', 'Tezgah', 'Proses', 'Hata Tipi', 'Adet', 'Gizli Fire (E/H)'],
      aciklama: 'Proses: Makine / Regal / Kurutma / Sırlama / 1. Pişirim / 2. Pişirim. Gizli fire: kayda geçmeyen, sayımla bulunan kayıp.' },
    MALIYET: { ad: 'Ürün Maliyetleri', anahtar: ['Ürün Kodu', 'Maliyet Kalemi', 'Geçerlilik Tarihi'],
      kolonlar: ['Ürün Kodu', 'Maliyet Kalemi', 'Birim Maliyet', 'Para Birimi', 'Geçerlilik Tarihi', 'Kaynak'],
      aciklama: 'Kalem: Hammadde / Sır / Enerji / İşçilik / Ambalaj / Genel Üretim.' },
    MALZEME: { ad: 'Malzeme ve Ambalaj Reçeteleri', anahtar: ['Ürün Kodu', 'Malzeme Kodu'],
      kolonlar: ['Ürün Kodu', 'Malzeme Kodu', 'Malzeme Adı', 'Tip', 'Birim', 'Ürün Başına Miktar', 'Mevcut Stok'],
      aciklama: 'Tip: Hammadde / Sır / Ambalaj. İhtiyaç = sipariş açığı × ürün başına miktar.' }
  };

  function excelDate(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    if (isNum(v) && v > 20000 && v < 80000) { const d = new Date(Math.round((v - 25569) * 864e5)); return d.toISOString().slice(0, 10); }
    const s = norm(v); let m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
    if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return m[0];
    return s;
  }
  const KOD = v => { if (v == null) return null; const s = norm(v).replace(/\.0+$/, ''); const m = s.match(/^(\d{4})/); return m ? m[1] : s; };

  function detectSablon(ws, name, XLSX) {
    const rows = sheetRows(XLSX, ws);
    const up = norm(name).toUpperCase().replace(/İ/g, 'I');
    for (const k in SABLONLAR) if (up === k || up.startsWith(k)) return { tip: k, rows };
    // başlıklara göre tanı
    for (let i = 0; i < Math.min(rows.length, 6); i++) {
      const h = (rows[i] || []).map(low);
      for (const k in SABLONLAR) {
        const need = SABLONLAR[k].anahtar.map(low);
        if (need.every(n => h.includes(n))) return { tip: k, rows, hdr: i };
      }
    }
    return null;
  }

  function parseSablon(tip, rows, hdrIdx) {
    const def = SABLONLAR[tip];
    let h = hdrIdx;
    if (h == null) h = rows.findIndex(r => (r || []).map(low).includes(low(def.anahtar[0])));
    if (h < 0) return { kayitlar: [], hatalar: ['Başlık satırı bulunamadı'] };
    const hdr = rows[h].map(norm); const out = []; const hatalar = [];
    for (let i = h + 1; i < rows.length; i++) {
      const r = rows[i]; if (isBlankRow(r)) continue;
      const o = {};
      def.kolonlar.forEach(c => { const j = hdr.findIndex(x => low(x) === low(c)); o[c] = j >= 0 && r[j] != null && norm(r[j]) !== '' ? r[j] : null; });
      for (const k in o) {
        if (/tarih|termin|giriş/i.test(k)) o[k] = excelDate(o[k]);
        if (k === 'Ürün Kodu') o[k] = KOD(o[k]);
      }
      // türetilmiş alanlar (kaynak değer varsa korunur, türetilen ayrıca işaretlenir)
      if (tip === 'SIPARIS' && o['Açık Adet'] == null && isNum(o['Sipariş Adet']) && isNum(o['Sevk Edilen'])) { o['Açık Adet'] = o['Sipariş Adet'] - o['Sevk Edilen']; o._turetilen = 'Açık Adet'; }
      if (tip === 'STOK' && o['Serbest Stok'] == null && isNum(o['Adet']) && isNum(o['Siparişe Ayrılan'])) { o['Serbest Stok'] = o['Adet'] - o['Siparişe Ayrılan']; o._turetilen = 'Serbest Stok'; }
      const eksik = def.anahtar.filter(k => o[k] == null);
      if (eksik.length) { hatalar.push(`Satır ${i + 1}: anahtar alan boş (${eksik.join(', ')})`); continue; }
      o._satir = i + 1; out.push(o);
    }
    return { kayitlar: out, hatalar };
  }

  const anahtar = (tip, o) => SABLONLAR[tip].anahtar.map(k => norm(o[k])).join('|');

  // Birleştirme: mevcut veri kaybolmaz. Aynı anahtar → güncelle (değişiklik kaydı), yeni → ekle.
  function merge(db, tip, kayitlar, dosya, tarih) {
    db.islem = db.islem || {}; db.anlik = db.anlik || {}; db.kayit = db.kayit || [];
    const def = SABLONLAR[tip];
    const ozet = { tip, dosya, eklenen: 0, guncellenen: 0, ayni: 0, mukerrerDosyaIci: 0, kapanan: 0 };
    // dosya içi mükerrer
    const dosyaIci = {}; const temiz = [];
    kayitlar.forEach(o => { const k = anahtar(tip, o); if (dosyaIci[k]) ozet.mukerrerDosyaIci++; else { dosyaIci[k] = 1; temiz.push(o); } });
    if (def.anlik) {
      const onceki = (db.islem[tip] || []);
      const eski = {}; onceki.forEach(o => eski[anahtar(tip, o)] = o);
      temiz.forEach(o => { const k = anahtar(tip, o); if (!eski[k]) ozet.eklenen++; else if (JSON.stringify(strip(eski[k])) !== JSON.stringify(strip(o))) ozet.guncellenen++; else ozet.ayni++; });
      onceki.forEach(o => { if (!dosyaIci[anahtar(tip, o)]) ozet.kapanan++; });
      db.anlik[tip] = db.anlik[tip] || [];
      db.anlik[tip].push({ tarih, dosya, satir: temiz.length, ozet: { ...ozet } });
      db.anlikVeri = db.anlikVeri || {}; db.anlikVeri[tip] = db.anlikVeri[tip] || {};
      db.anlikVeri[tip][tarih + ' · ' + dosya] = temiz;
      db.islem[tip] = temiz;
    } else {
      const cur = db.islem[tip] || []; const idx = {}; cur.forEach((o, i) => idx[anahtar(tip, o)] = i);
      temiz.forEach(o => { const k = anahtar(tip, o); if (idx[k] == null) { cur.push(o); ozet.eklenen++; } else if (JSON.stringify(strip(cur[idx[k]])) !== JSON.stringify(strip(o))) { cur[idx[k]] = o; ozet.guncellenen++; } else ozet.ayni++; });
      db.islem[tip] = cur;
    }
    db.kayit.push({ zaman: tarih, islem: 'yükleme', ...ozet });
    return ozet;
  }
  function strip(o) { const c = { ...o }; delete c._satir; return c; }

  // Bir çalışma kitabını tanı ve veritabanına işle
  function ingest(XLSX, db, wb, dosya, zaman) {
    zaman = zaman || new Date().toISOString().slice(0, 16).replace('T', ' ');
    const sonuc = [];
    if (isKapasiteKitabi(wb)) {
      const k = parseKapasiteKitabi(XLSX, wb, dosya);
      db.kitaplar = db.kitaplar || {};
      const anahtarD = k.donem || dosya;
      const vardi = !!db.kitaplar[anahtarD];
      db.kitaplar[anahtarD] = k; db.aktifKitap = anahtarD;
      db.kayit = db.kayit || [];
      db.kayit.push({ zaman, islem: vardi ? 'kitap güncellendi' : 'kitap eklendi', tip: 'kapasite_kitabi', dosya, donem: anahtarD });
      sonuc.push({ tip: 'Makine Kapasitesi ve Verimlilik Kitabı', donem: anahtarD, durum: vardi ? 'aynı dönem güncellendi (önceki sürümün yerine geçti)' : 'yeni dönem eklendi', uyarilar: k.uyarilar });
    }
    wb.SheetNames.forEach(n => {
      const d = detectSablon(wb.Sheets[n], n, XLSX); if (!d) return;
      const p = parseSablon(d.tip, d.rows, d.hdr);
      const oz = merge(db, d.tip, p.kayitlar, dosya, zaman);
      sonuc.push({ tip: SABLONLAR[d.tip].ad, sayfa: n, ...oz, hatalar: p.hatalar });
    });
    db.kaynaklar = db.kaynaklar || [];
    db.kaynaklar.push({ dosya, zaman, sayfalar: wb.SheetNames.length, tanınan: sonuc.map(s => s.tip) });
    if (!sonuc.length) sonuc.push({ tip: 'Tanınmadı', durum: 'Sayfa adı veya başlıklar şablonlarla eşleşmedi. Şablon dosyasını kullanın.' });
    return sonuc;
  }

  // ---------- 3) Ürün tablosu (tüm modülleri bağlayan ana referans: ürün kodu) ----------
  function urunler(k) {
    if (!k || !k.hesap) return [];
    const map = {};
    const ek = (sc, o) => {
      const kod = KOD(F(o, 'Kod')); if (!kod) return;
      const u = map[kod] || (map[kod] = { kod, ad: norm(F(o, 'Ürün')), grup: norm(F(o, 'Ürün grubu')), satirlar: {} });
      (u.satirlar[sc] = u.satirlar[sc] || []).push(o);
    };
    for (const sc in k.hesap) k.hesap[sc].kayitlar.forEach(o => ek(sc, o));
    (k.siparisKod ? k.siparisKod.kayitlar : []).forEach(o => { const kod = KOD(F(o, 'Kod')); if (map[kod]) map[kod].siparis = o; });
    return Object.values(map);
  }

  // ---------- 4) Approver: iki aşamalı doğrulama ----------
  function dogrula(db, katalog) {
    const k = db.kitaplar && db.kitaplar[db.aktifKitap];
    const R = []; // {asama, kontrol, beklenen, bulunan, durum, aciklama}
    const add = (asama, kontrol, beklenen, bulunan, tol, aciklama) => {
      let durum = 'OK';
      if (beklenen == null || bulunan == null) durum = 'EKSİK';
      else if (isNum(beklenen) && isNum(bulunan)) { if (Math.abs(beklenen - bulunan) > (tol == null ? 0.5 : tol)) durum = 'HATA'; }
      else if (beklenen !== bulunan) durum = 'HATA';
      R.push({ asama, kontrol, beklenen, bulunan, durum, aciklama: aciklama || '' });
    };
    if (!k) { R.push({ asama: 'Reader', kontrol: 'Kapasite kitabı', durum: 'EKSİK', aciklama: 'Yüklü kitap yok' }); return R; }
    const kf = n => { const x = (k.kasimFiili || []).find(o => low(o.kalem).startsWith(low(n))); return x ? x.deger : null; };
    // Reader: kayıt düzeyi
    ['mevcut', 'iyilestirme', 'hedef'].forEach(sc => {
      const t = k.hesap[sc]; if (!t) { add('Reader', 'Hesap sayfası: ' + sc, 'var', null); return; }
      const kodlar = t.kayitlar.map(o => KOD(F(o, 'Kod')));
      const bad = kodlar.filter(c => !/^\d{4}$/.test(c || ''));
      add('Reader', `${t.sayfa}: ürün kodu formatı (4 hane)`, 0, bad.length, 0, bad.length ? 'Geçersiz: ' + bad.join(', ') : `${kodlar.length} satır`);
      const ikili = {}; t.kayitlar.forEach(o => { const key = F(o, 'Tezgah') + '|' + KOD(F(o, 'Kod')); ikili[key] = (ikili[key] || 0) + 1; });
      const muk = Object.keys(ikili).filter(x => ikili[x] > 1);
      add('Reader', `${t.sayfa}: mükerrer tezgah × kod satırı`, 0, muk.length, 0, muk.join(', '));
      const cokTezgah = {}; kodlar.forEach(c => cokTezgah[c] = (cokTezgah[c] || 0) + 1);
      const ct = Object.keys(cokTezgah).filter(c => cokTezgah[c] > 1);
      if (ct.length) R.push({ asama: 'Reader', kontrol: `${t.sayfa}: birden fazla tezgahta dökülen kod`, beklenen: '—', bulunan: ct.join(', '), durum: 'BİLGİ', aciklama: 'Sipariş ihtiyacı kod başına bir kez sayılmalı; panel toplamları kod bazında tekilleştirir.' });
      let bos = 0; t.kayitlar.forEach(o => { for (const c in o) if (c !== '_satir' && o[c] == null) bos++; });
      R.push({ asama: 'Reader', kontrol: `${t.sayfa}: boş hücre`, beklenen: '—', bulunan: bos, durum: 'BİLGİ', aciklama: 'Boş hücreler sıfır kabul edilmedi, "veri yok" olarak tutuldu.' });
    });
    (k.uyarilar || []).forEach(u => R.push({ asama: 'Reader', kontrol: 'Sayfa adı / senaryo', beklenen: '—', bulunan: '—', durum: 'UYARI', aciklama: u }));

    // Approver: toplam ve çapraz kontroller
    const sumU = (sc, col, tekil) => { const t = k.hesap[sc]; if (!t) return null; const seen = {}; let s = 0; t.kayitlar.forEach(o => { const c = KOD(F(o, 'Kod')); if (tekil && seen[c]) return; seen[c] = 1; const v = F(o, col); if (isNum(v)) s += v; }); return s; };
    ['mevcut', 'iyilestirme', 'hedef'].forEach(sc => {
      const t = k.hesap[sc]; if (!t || !t.toplam) return;
      add('Approver', `${t.sayfa}: Σ brüt döküm = TOPLAM`, F(t.toplam, 'BRÜT DÖKÜM'), sumU(sc, 'BRÜT DÖKÜM'), 1);
      add('Approver', `${t.sayfa}: Σ kalite (depo) = TOPLAM`, F(t.toplam, 'KALİTE (depo)'), sumU(sc, 'KALİTE (depo)'), 1);
      const ham = sumU(sc, 'Sipariş ihtiyacı', false), tek = sumU(sc, 'Sipariş ihtiyacı', true);
      add('Approver', `${t.sayfa}: Σ sipariş ihtiyacı (kod bazında tekil) = TOPLAM`, F(t.toplam, 'Sipariş ihtiyacı'), tek, 0.5,
        ham !== tek ? `Satırlar ham toplandığında ${fmt(ham)} çıkıyor (çift sayım ${fmt(ham - tek)}). Tekil toplam kullanıldı.` : '');
    });
    const sk = k.siparisKod;
    if (sk) {
      let s = 0; sk.kayitlar.forEach(o => { const v = F(o, 'Sipariş ihtiyacı'); if (isNum(v)) s += v; });
      add('Approver', 'Sipariş ve Kapasite: Σ kod sipariş = Hesap TOPLAM', k.hesap.mevcut && F(k.hesap.mevcut.toplam, 'Sipariş ihtiyacı'), s);
      add('Approver', 'Sipariş ve Kapasite: ürün kodu sayısı = Hesap kod sayısı', urunler(k).length, sk.kayitlar.length, 0);
    }
    if (k.tezgahKapasite && k.tezgahKapasite.toplam) {
      add('Approver', 'Tezgah Kapasitesi MEVCUT kalite = Hesap (mevcut) TOPLAM', F(k.hesap.mevcut && k.hesap.mevcut.toplam, 'KALİTE (depo)'), F(k.tezgahKapasite.toplam, 'MEVCUT | KALİTE'), 1);
      add('Approver', 'Tezgah Kapasitesi hedef brüt = makine kapasitesi', F(k.tezgahKapasite.toplam, 'TEZGAH · MAKİNE KAPASİTESİ | Makine kapasitesi'), F(k.tezgahKapasite.toplam, 'OLMASI GEREKEN — HEDEF PLAN | Brüt / ay'), 1);
    }
    const kal = kf('KALİTE toplam'), p1 = kf('1. pişirime giren'), brut = kf('Brüt döküm');
    if (k.firinGrup && k.firinGrup.kasim) add('Approver', 'Kasım kalite: Esaslar = Fırın sayfası toplamı', kal, F(k.firinGrup.kasim.toplam, 'KALİTE'), 0.5);
    if (k.verimZinciri) {
      const vz = n => { const x = k.verimZinciri.kayitlar.find(o => low(F(o, 'Adım')).startsWith(low(n))); return x ? F(x, 'Kasım fiili (adet)') : null; };
      add('Approver', 'Kasım brüt döküm: Esaslar = Verim Zinciri', brut, vz('Brüt döküm'), 0.5);
      add('Approver', 'Kasım 1. pişirime giren: Esaslar = Verim Zinciri', p1, vz('1. pişirime giren'), 0.5);
    }
    if (k.ymFire) {
      let s = 0; const not = [];
      k.ymFire.kayitlar.forEach(o => { let v = F(o, 'Kasım brüt döküm'); const n = norm(F(o, 'Not')); const m = n.match(/Kasım’?'?da\s+([\d.]+)\s+adet\s+—\s+fire oranı ve brüt/i);
        if (m) { not.push(`${F(o, 'Tezgah')} satırındaki ${fmt(v)} oran tabanıdır (fiili ${m[1]} adet)`); v = Number(m[1].replace('.', '')); } if (isNum(v)) s += v; });
      R.push({ asama: 'Approver', kontrol: 'Σ planlı tezgah Kasım brüt döküm ↔ toplam brüt döküm', beklenen: brut, bulunan: s, durum: 'BİLGİ',
        aciklama: (not.join('; ') + (not.length ? '. ' : '') + `Fark ${fmt(brut - s)} adet, Aralık planında olmayan tezgahlardan (kaynak: Esaslar notu "12 tezgah, Klozet 3 ve Klozet 5 dahil").`) });
    }
    if (isNum(kal) && isNum(p1)) {
      const fv = kal / p1; const kitap = k.firinGrup && k.firinGrup.kasim ? F(k.firinGrup.kasim.toplam, 'FIRIN VERİMLİLİĞİ') : null;
      add('Approver', 'Fırın verimliliği = kalite ÷ 1. pişirime giren (1. pişirim brüt esası)', kitap, Math.round(fv * 10000) / 10000, 0.001, `${fmt(kal)} ÷ ${fmt(p1)} = ${(fv * 100).toFixed(1)} %`);
    }
    const ht = k.hedefTablo && k.hedefTablo.toplam ? F(k.hedefTablo.toplam, 'NET DEPO (adet / ay)') : null;
    if (ht != null) add('Approver', 'Aralık hedef tablosu net depo = Hesap (iyileştirme) kalite', ht, F(k.hesap.iyilestirme && k.hesap.iyilestirme.toplam, 'KALİTE (depo)'), 1);
    // katalog eşleşmesi
    if (katalog) {
      const kods = urunler(k).map(u => u.kod);
      const yok = kods.filter(c => !katalog.urunler[c] || katalog.urunler[c].durum === 'bulunamadi');
      R.push({ asama: 'Approver', kontrol: 'Ürün kodu ↔ BOCCHI resmi site eşleşmesi', beklenen: kods.length, bulunan: kods.length - yok.length, durum: yok.length ? 'UYARI' : 'OK', aciklama: yok.length + ' kod sitede doğrulanamadı (Eksik Veri listesinde).' });
    }
    // işlem verileri
    for (const t in (db.islem || {})) {
      const rows = db.islem[t]; const seen = {}; let d = 0; rows.forEach(o => { const a = anahtar(t, o); if (seen[a]) d++; seen[a] = 1; });
      add('Reader', `${SABLONLAR[t].ad}: mükerrer anahtar`, 0, d, 0, rows.length + ' kayıt');
      if (k) { const set = new Set(urunler(k).map(u => u.kod)); const yab = rows.filter(o => o['Ürün Kodu'] && !set.has(o['Ürün Kodu'])).length; if ('Ürün Kodu' in (rows[0] || {})) R.push({ asama: 'Approver', kontrol: `${SABLONLAR[t].ad}: üretim listesinde olmayan kod`, beklenen: 0, bulunan: yab, durum: yab ? 'UYARI' : 'OK', aciklama: 'Üretim kod listesi dışındaki kodlar ayrıca gösterilir, silinmez.' }); }
    }
    return R;
  }
  function fmt(v) { return isNum(v) ? v.toLocaleString('tr-TR', { maximumFractionDigits: 0 }) : '—'; }

  const API = { readTable, F, KOD, norm, low, isNum, sheetRows, isKapasiteKitabi, parseKapasiteKitabi, SABLONLAR, detectSablon, parseSablon, merge, ingest, urunler, dogrula, excelDate };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.BP = API;
})(typeof window !== 'undefined' ? window : globalThis);
