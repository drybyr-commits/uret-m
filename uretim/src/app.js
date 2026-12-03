/* BOCCHI | Kütahya Üretim Yönetim ve Karar Destek Sistemi — uygulama */
(function () {
  'use strict';
  const { F, KOD, norm, low, isNum } = BP;
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const N = (v, d = 0) => isNum(v) ? v.toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—';
  const P = (v, d = 1) => isNum(v) ? (v * 100).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d }) + ' %' : '—';
  const sum = (a, f) => a.reduce((s, x) => { const v = f(x); return isNum(v) ? s + v : s; }, 0);
  const SC = { mevcut: 'Mevcut verimlilik', iyilestirme: 'Mantıklı iyileşme (Aralık hedef tablosu)', hedef: 'Olması gereken (hedef plan)' };
  const SCK = { mevcut: 'Mevcut', iyilestirme: 'Mantıklı iyileşme', hedef: 'Olması gereken' };
  const KAT = window.KATALOG || { urunler: {} };
  const BUILD = window.BUILD_INFO || {};

  // ---------- veritabanı (IndexedDB, sunucusuz) ----------
  const IDB = {
    open() { return new Promise((res, rej) => { const r = indexedDB.open('bocchi-kutahya', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); },
    async get(k) { try { const d = await this.open(); return await new Promise(res => { const t = d.transaction('kv').objectStore('kv').get(k); t.onsuccess = () => res(t.result); t.onerror = () => res(null); }); } catch (e) { return null; } },
    async set(k, v) { try { const d = await this.open(); return await new Promise(res => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => res(true); t.onerror = () => res(false); }); } catch (e) { return false; } }
  };
  let DB = null;
  const seed = () => JSON.parse(JSON.stringify(window.SEED_DB));
  async function loadDB() {
    const s = await IDB.get('db');
    if (s && s.kitaplar) {
      DB = s;
      // gömülü sürümde yeni bir kitap varsa ve yerelde yoksa ekle (yerel veri kaybolmaz)
      const sd = window.SEED_DB;
      for (const k in (sd.kitaplar || {})) if (!DB.kitaplar[k]) { DB.kitaplar[k] = sd.kitaplar[k]; DB.kayit.push({ zaman: BUILD.zaman, islem: 'gömülü kitap eklendi', donem: k }); }
      DB.hedefler = Object.assign({}, sd.hedefler, DB.hedefler || {});
    } else DB = seed();
  }
  const save = () => IDB.set('db', DB);
  const K = () => DB.kitaplar[DB.aktifKitap];

  // ---------- durum / filtreler ----------
  const ST = { mod: 'ozet', sc: 'mevcut', tezgah: '', grup: '', q: '', tarih1: '', tarih2: '', musteri: '', proses: '' };
  let charts = [];
  const killCharts = () => { charts.forEach(c => c.destroy()); charts = []; };

  // ---------- ürün modeli (ürün kodu = ana referans) ----------
  let URUN = [], UMAP = {};
  function buildUrun() {
    const k = K(); URUN = BP.urunler(k); UMAP = {};
    URUN.forEach(u => {
      UMAP[u.kod] = u;
      u.tezgahlar = [...new Set((u.satirlar.mevcut || u.satirlar.hedef || []).map(o => F(o, 'Tezgah')))];
      u.kat = KAT.urunler[u.kod] || { durum: 'bulunamadi' };
      const s = u.siparis || {};
      u.ihtiyac = F(s, 'Sipariş ihtiyacı');
      u.durumTxt = norm(F(s, 'Durum'));
      u.risk = riskOf(u);
    });
  }
  function riskOf(u) {
    const d = low(u.durumTxt);
    if (d.includes('ek göz')) return { c: 'r', t: 'Kırmızı', a: 'Hedef planda da ay içinde bitmiyor — ek göz gerekli' };
    if (d.includes('hedefte biter')) return { c: 'y', t: 'Sarı', a: 'Mevcut verimlilikle ay içinde bitmiyor; hedef verimlilikte bitiyor' };
    if (d.includes('ay içinde biter')) return { c: 'g', t: 'Yeşil', a: 'Mevcut verimlilikle ay içinde karşılanıyor' };
    if (d.includes('sipariş yok')) return { c: 'b', t: 'Stoğa', a: 'Sipariş yok, göz bağlı — stoğa çalışan kalıp' };
    return { c: 'x', t: 'Veri yok', a: 'Sipariş/kapasite durumu yok' };
  }
  // senaryoya göre ürün metrikleri (birden fazla tezgah satırı toplanır, oranlar brüt ağırlıklı)
  function um(u, sc) {
    const rows = u.satirlar[sc] || []; if (!rows.length) return null;
    const S = c => sum(rows, o => F(o, c));
    const brut = S('BRÜT DÖKÜM'), kal = S('KALİTE (depo)'), p1 = S('1. PİŞİRİME GİREN'), alan = S('Fırın alanı (m²)');
    const w = c => { let a = 0, b = 0; rows.forEach(o => { const v = F(o, c), x = F(o, 'BRÜT DÖKÜM'); if (isNum(v) && isNum(x)) { a += v * x; b += x; } }); return b ? a / b : (rows[0] ? F(rows[0], c) : null); };
    return { brut, kal, p1, alan, aktifKalip: rows.some(o => isNum(F(o, 'Aktif kalıp'))) ? S('Aktif kalıp') : S('Bağlı göz'), brutGun: S('Brüt / gün'), depoGun: S('Günlük depo'),
      ymFire: w('YARI MAMUL FİRESİ %'), p1Kal: w('1. pişirim kalite %'), firinV: p1 ? kal / p1 : w('FIRIN VERİMLİLİĞİ %'), topV: brut ? kal / brut : null,
      birimAlan: F(rows[0], 'Birim alan'), makine: w('Makine firesi %'), regal: w('Regal firesi %'), kurutma: w('Kurutma firesi %'), sirlama: w('Sırlama firesi %'),
      dokumGunu: F(rows[0], 'DÖKÜM GÜNÜ'), kaynak: F(rows[0], 'ORANLARIN KAYNAĞI') || F(rows[0], 'Yarı mamul oranı ve döküm hızı kaynağı') || F(rows[0], 'Yarı mamul esası') || F(rows[0], 'HEDEF PLANIN DAYANAĞI') || F(rows[0], 'Tablodaki'), rows };
  }
  function filtUrun() {
    const q = low(ST.q);
    return URUN.filter(u => (!ST.tezgah || u.tezgahlar.includes(ST.tezgah)) && (!ST.grup || u.grup === ST.grup) && (!q || u.kod.includes(q) || low(u.ad).includes(q) || low(u.kat.siteAdi || '').includes(q)));
  }
  const filtered = () => !!(ST.tezgah || ST.grup || ST.q);

  // ---------- grafik yardımcıları (dataviz paleti, tek eksen) ----------
  const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const PAL = () => ['--s1', '--s2', '--s3', '--s4', '--s5', '--s6', '--s7', '--s8'].map(css);
  function chart(id, cfg) {
    const el = document.getElementById(id); if (!el || !window.Chart) return;
    Chart.defaults.color = css('--ink2'); Chart.defaults.font.family = 'system-ui,-apple-system,"Segoe UI",sans-serif'; Chart.defaults.font.size = 11.5;
    Chart.defaults.borderColor = css('--grid');
    cfg.options = Object.assign({ responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true } }, tooltip: { backgroundColor: css('--card'), titleColor: css('--ink'), bodyColor: css('--ink'), borderColor: css('--line2'), borderWidth: 1, padding: 10 } },
      scales: cfg.type === 'doughnut' ? undefined : { x: { grid: { display: false }, border: { color: css('--axis') } }, y: { grid: { color: css('--grid') }, border: { display: false }, beginAtZero: true } } }, cfg.options || {});
    (cfg.data.datasets || []).forEach(d => { if (cfg.type === 'bar' || d.type === 'bar') { d.borderRadius = d.borderRadius ?? 4; d.borderSkipped = 'start'; d.maxBarThickness = d.maxBarThickness || 38; } if (d.type === 'line' || cfg.type === 'line') { d.borderWidth = 2; d.pointRadius = d.pointRadius ?? 3; d.tension = .25; } });
    const c = new Chart(el, cfg); charts.push(c); return c;
  }
  const ttN = (d = 0) => ({ callbacks: { label: c => `${c.dataset.label}: ${N(c.parsed.y ?? c.parsed.x ?? c.parsed, d)}` } });
  const ttP = () => ({ callbacks: { label: c => `${c.dataset.label}: ${P(c.parsed.y ?? c.parsed.x)}` } });

  // ---------- tablo bileşeni (sıralama, arama, Excel, detaya inme) ----------
  const TBL = {};
  function table(id, cols, rows, opt = {}) {
    TBL[id] = { cols, rows, opt, sort: opt.sort || null, dir: -1, q: '' };
    return `<div class="tbar noprint"><input placeholder="Tabloda ara…" oninput="APP.tq('${id}',this.value)"><span class="muted" id="${id}_n"></span><span style="margin-left:auto"></span>
      <button class="btn sm" onclick="APP.xls('${id}')">⬇ Excel</button></div><div class="tw" id="${id}"></div>`;
  }
  function drawTable(id) {
    const T = TBL[id]; const el = document.getElementById(id); if (!el) return;
    let rows = T.rows.slice();
    if (T.q) { const q = low(T.q); rows = rows.filter(r => T.cols.some(c => low(cellTxt(c, r)).includes(q))); }
    if (T.sort != null) { const c = T.cols[T.sort]; rows.sort((a, b) => { const x = c.v(a), y = c.v(b); if (isNum(x) && isNum(y)) return (x - y) * T.dir; return String(x ?? '').localeCompare(String(y ?? ''), 'tr') * T.dir; }); }
    const h = '<tr>' + T.cols.map((c, i) => `<th class="${c.n ? 'n' : ''}" onclick="APP.ts('${id}',${i})" title="${esc(c.t || c.h)}">${esc(c.h)}${T.sort === i ? (T.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('') + '</tr>';
    const b = rows.map(r => `<tr class="${T.opt.click ? 'click' : ''} ${r._tot ? 'tot' : ''}" ${T.opt.click && T.opt.click(r) ? `onclick="APP.detay('${T.opt.click(r)}')"` : ''}>` + T.cols.map(c => { const v = c.v(r); return `<td class="${c.n ? 'n' : ''}${typeof v === 'string' && v.length > 60 ? ' long' : ''}">${c.f ? c.f(r) : esc(v ?? '—')}</td>`; }).join('') + '</tr>').join('');
    const tot = T.opt.total ? `<tr class="tot">${T.cols.map((c, i) => `<td class="${c.n ? 'n' : ''}">${i === 0 ? 'TOPLAM' : (c.sum ? N(sum(rows, c.v), c.d || 0) : '')}</td>`).join('')}</tr>` : '';
    el.innerHTML = `<table><thead>${h}</thead><tbody>${b || `<tr><td colspan="${T.cols.length}" class="muted">Kayıt yok</td></tr>`}${tot}</tbody></table>`;
    const n = document.getElementById(id + '_n'); if (n) n.textContent = rows.length + ' satır';
    T.view = rows;
  }
  function cellTxt(c, r) { const v = c.v(r); return v == null ? '' : String(v); }
  function xls(id) {
    const T = TBL[id]; const rows = (T.view || T.rows).map(r => { const o = {}; T.cols.forEach(c => { const v = c.v(r); o[c.h] = v == null ? '' : v; }); return o; });
    const ws = XLSX.utils.json_to_sheet(rows); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, (T.opt.sheet || 'Veri').slice(0, 30));
    XLSX.writeFile(wb, `BOCCHI_Kutahya_${T.opt.sheet || id}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  }
  const codeLink = kod => `<a class="code" onclick="event.stopPropagation();APP.detay('${kod}')">${kod}</a>`;
  const ragHtml = r => `<span class="rag ${r.c}" title="${esc(r.a)}">${esc(r.t)}</span>`;
  const katBadge = d => ({ dogrulandi: '<span class="rag g">Doğrulandı</span>', baglanti: '<span class="rag y">Yalnız bağlantı</span>', kontrol: '<span class="rag y">Kontrol gerekli</span>', bulunamadi: '<span class="rag x">Sitede yok</span>' }[d] || '');
  const kpi = (l, v, s, o = {}) => `<div class="kpi ${o.miss ? 'miss' : ''} ${o.go ? 'click' : ''}" ${o.go ? `onclick="APP.go('${o.go}')"` : ''}>${o.tag ? `<span class="tag">${o.tag}</span>` : ''}<div class="l">${l}</div><div class="v">${v}</div><div class="s">${s || ''}</div></div>`;
  const miss = (l, tip) => kpi(l, 'Veri bekleniyor', `Şablon: <b>${tip}</b> — Veri Yönetimi'nden yükleyin`, { miss: true, go: 'veri' });
  const est = '<span class="pill est" title="Kitapta hesaplanmış plan/senaryo değeri">Plan / tahmin</span>', act = '<span class="pill act" title="Kayıtlardan gelen gerçekleşen değer">Gerçek (Kasım 01–24)</span>';
  const emptyBox = (baslik, tip, ek) => `<div class="empty"><b>${baslik}: veri bekleniyor.</b> Bu bölüm için projede kaynak dosya bulunmadı; rakam üretilmedi. ${ek || ''}<br>Yüklemek için <a href="#" onclick="APP.go('veri');return false">Veri Yönetimi</a> → şablon sayfası <b>${tip}</b>.</div>`;
  const kf = n => { const x = (K().kasimFiili || []).find(o => low(o.kalem).startsWith(low(n))); return x ? x.deger : null; };
  const par = n => { const x = (K().parametreler || []).find(o => low(o.ad).startsWith(low(n))); return x ? x.deger : null; };
  const islem = t => (DB.islem && DB.islem[t]) || [];
  const inDate = d => (!ST.tarih1 || (d && d >= ST.tarih1)) && (!ST.tarih2 || (d && d <= ST.tarih2));

  // ---------- MODÜLLER ----------
  const MODS = [
    ['Yönetim', [['ozet', '◆', 'Yönetici Özeti'], ['katalog', '▦', 'Ürün Kataloğu'], ['uretim', '↗', 'Üretim Takibi'], ['kalip', '⚙', 'Kalıp ve Makine'], ['kapasite', '♟', 'Kapasite ve Personel'], ['kalite', '✓', 'Kalite ve Fire'], ['firin', '♨', 'Fırın Yönetimi'], ['stok', '▤', 'Stok ve Sipariş'], ['maliyet', '₺', 'Malzeme ve Maliyet'], ['sevk', '⛟', 'Sevkiyat Yönetimi'], ['aksiyon', '⚑', 'Riskler ve Aksiyonlar']]],
    ['Veri', [['veri', '⇪', 'Veri Yönetimi'], ['dogrulama', '☑', 'Veri Doğrulama'], ['eksik', '⚠', 'Eksik Veri Listesi'], ['varsayim', '§', 'Varsayımlar ve Kaynaklar'], ['kilavuz', '?', 'Kullanım Kılavuzu']]]
  ];
  const R = {};

  // 1) YÖNETİCİ ÖZETİ
  R.ozet = () => {
    const k = K(), sc = ST.sc, us = filtUrun(), f = filtered();
    const m = us.map(u => um(u, sc)).filter(Boolean);
    const brut = sum(m, x => x.brut), kal = sum(m, x => x.kal), p1 = sum(m, x => x.p1);
    const ihtiyac = sum(us, u => u.ihtiyac);
    const tk = k.tezgahKapasite, tkT = tk && tk.toplam;
    const makKap = tkT ? F(tkT, 'TEZGAH · MAKİNE KAPASİTESİ | Makine kapasitesi') : null;
    const fab = k.darbogaz ? k.darbogaz.kayitlar.find(o => low(F(o, 'Kalem')).startsWith('fabrikadan geçebilen')) : null;
    const fabV = fab ? F(fab, { mevcut: 'Mevcut', iyilestirme: 'Mantıklı', hedef: 'Olması' }[sc]) : null;
    const darb = k.darbogaz ? k.darbogaz.kayitlar.find(o => low(F(o, 'Kalem')).startsWith('darboğaz')) : null;
    const hedef = DB.hedefler.netDepoAy, uh = DB.hedefler.uretimAy;
    const bit = k.bitmeyenKod || {};
    const red = us.filter(u => u.risk.c === 'r').length, yel = us.filter(u => u.risk.c === 'y').length, grn = us.filter(u => u.risk.c === 'g').length, blu = us.filter(u => u.risk.c === 'b').length;
    const stok = islem('STOK'), sip = islem('SIPARIS'), sev = islem('SEVKIYAT');
    let h = `<div class="note">Senaryo: <b>${SC[sc]}</b> · Kitap: <b>${esc(k.donem || DB.aktifKitap)}</b>${f ? ' · <b>Filtre uygulanıyor</b> (tezgah/grup/arama) — fabrika düzeyi göstergeler filtresiz kalır' : ''}. ${est} değerler kitabın senaryo hesaplarıdır; ${act} değerler Kasım kayıtlarıdır.</div>`;
    h += `<div class="kpis">
      ${kpi('Hedef — mevcut duruma göre', N(hedef) + ' <small>adet/ay</small>', `Net depo · Aralık hedef tablosu (kullanıcı kararı)${uh ? `<br>İyileştirilmiş hedef: <b>${N(uh)}</b> ${DB.hedefler.uretimNot ? '<span class="pill">' + esc(DB.hedefler.uretimNot) + '</span>' : ''}` : ''}`, { go: 'uretim' })}
      ${kpi('Kalite / ay — tezgah kapasitesine göre', N(kal) + ' <small>adet</small>', `${SCK[sc]} · hedefin ${P(hedef ? kal / hedef : null, 0)}'i ${est}`, { go: 'uretim' })}
      ${kpi('Fabrikadan geçebilen kalite', fabV != null && !f ? N(fabV) + ' <small>adet/ay</small>' : '—', `Fırın + sırlama sınırıyla · darboğaz: <b>${esc(darb ? F(darb, { mevcut: 'Mevcut', iyilestirme: 'Mantıklı', hedef: 'Olması' }[sc]) : '—')}</b>${fabV != null ? `<br>Hedefe göre: <b>${N(fabV - hedef)}</b>` : ''}`, { go: 'firin', tag: fabV != null && fabV < hedef ? '<span class="rag r">Hedef altı</span>' : '<span class="rag g">Hedef üstü</span>' })}
      ${kpi('Brüt döküm / ay', N(brut), `${SCK[sc]}${makKap && !f ? ` · makine kapasitesi ${N(makKap)} → kullanım <b>${P(brut / makKap, 0)}</b>` : ''}`, { go: 'kapasite' })}
      ${kpi('Fırın verimliliği', P(p1 ? kal / p1 : null), '1. pişirim brüt esası: kalite ÷ 1. pişirime giren', { go: 'kalite' })}
      ${kpi('Toplam verimlilik', P(brut ? kal / brut : null), 'Döküm → depo (kalite ÷ brüt döküm)', { go: 'kalite' })}
      ${kpi('Sipariş ihtiyacı (net)', N(ihtiyac) + ' <small>adet</small>', `${us.filter(u => u.ihtiyac > 0).length} kod · kod bazında tekil · 23.11.2026 listesi`, { go: 'stok' })}
      ${kpi('Ay içinde bitmeyen kod', !f ? N(bit[sc]) : N(red + yel), `Siparişli ${N(bit.toplam)} koddan · ${SCK[sc]}`, { go: 'stok', tag: `<span class="rag r">${red}</span>` })}
      ${stok.length ? kpi('Serbest stok', N(sum(stok, o => o['Serbest Stok'])), 'Son sayım', { go: 'stok' }) : miss('Stok (yarı mamul / mamul)', 'STOK')}
      ${sip.length ? kpi('Açık sipariş', N(sum(sip, o => o['Açık Adet'])), sip.length + ' satır', { go: 'stok' }) : ''}
      ${sev.length ? kpi('Sevkiyat', N(sum(sev, o => o['Adet'])), sev.length + ' irsaliye satırı', { go: 'sevk' }) : miss('Sevkiyat', 'SEVKIYAT')}
    </div>`;
    h += `<div class="sec">Kasım 01–24 fiili (gerçek)</div><div class="kpis">
      ${kpi('Brüt döküm', N(kf('Brüt döküm')), '23 kayıt günü · 12 tezgah ' + act)}
      ${kpi('Net döküm (yarı mamul çıkışı)', N(kf('Net döküm')), 'Yarı mamul verimliliği ' + P(kf('Net döküm') / kf('Brüt döküm')))}
      ${kpi('1. pişirime giren', N(kf('1. pişirime giren')), 'Fire Takip · 22 kayıt günü')}
      ${kpi('Kalite (depo)', N(kf('KALİTE toplam')), 'Kalite 3.542 + taşlama 3.363')}
      ${kpi('Fırın verimliliği', P(kf('KALİTE toplam') / kf('1. pişirime giren')), '1. pişirim brüt esası')}
      ${kpi('Fırın doluluğu', P(k.firinDoluluk ? F(k.firinDoluluk.kayitlar.find(o => low(F(o, 'Dönem')).startsWith('kasım 01')), 'Doluluk') : null), 'Kasım 01–24, 30 gün tabanı', { go: 'firin' })}
    </div>`;
    h += `<div class="grid g2">
      <div class="card"><h3>Senaryolara göre aylık kalite ve Aralık hedefi</h3><p class="sub">Tezgah kapasitesine göre kalite ile fırın + sırlama darboğazından geçebilen kalite. Kesikli çizgi: ${N(hedef)} adet hedef.</p><div class="chart"><canvas id="c_sc"></canvas></div></div>
      <div class="card"><h3>100 brüt dökümden kaçı depoya giriyor?</h3><p class="sub">Verim zinciri: yarı mamulde, fırında kaybedilen ve depoya giren pay.</p><div class="chart"><canvas id="c_100"></canvas></div></div>
      <div class="card"><h3>Sipariş karşılama riski (ürün kodu)</h3><p class="sub">Sipariş ihtiyacı ↔ bağlı göz kapasitesi. Tıklayınca Stok ve Sipariş modülü açılır.</p><div class="chart short"><canvas id="c_risk"></canvas></div>
        <div class="legend"><span>${ragHtml({ c: 'r', t: 'Kırmızı ' + red, a: '' })}</span><span>${ragHtml({ c: 'y', t: 'Sarı ' + yel, a: '' })}</span><span>${ragHtml({ c: 'g', t: 'Yeşil ' + grn, a: '' })}</span><span>${ragHtml({ c: 'b', t: 'Stoğa çalışan ' + blu, a: '' })}</span></div></div>
      <div class="card"><h3>Öncelikli aksiyonlar</h3><p class="sub">Kitabın Aksiyon Planı sayfasından — öneri; karar yönetimde.</p>
        ${(k.aksiyonlar ? k.aksiyonlar.kayitlar.slice(0, 6) : []).map(a => `<div style="padding:7px 0;border-bottom:1px solid var(--line)"><b class="gold">${esc(F(a, '#'))}.</b> ${esc(F(a, 'Aksiyon'))}<div class="muted" style="font-size:11.5px">${esc(F(a, 'Makine / bölüm') || '')} · iyileşme etkisi: ${esc(isNum(F(a, 'Fabrika kalitesine etkisi: iyileşme')) ? N(F(a, 'Fabrika kalitesine etkisi: iyileşme')) + ' adet/ay' : F(a, 'Fabrika kalitesine etkisi: iyileşme') || '—')}</div></div>`).join('')}
        <button class="btn sm" style="margin-top:10px" onclick="APP.go('aksiyon')">Tüm riskler ve aksiyonlar →</button></div>
    </div>`;
    h += `<div class="sec">Yönetim için okuma notları (kaynak kitaptan)</div><div class="grid g2">${[...(k.siparisNotlar || []), ...(k.firinNotlar || []).slice(0, 2), ...(k.aksiyonNotlar || [])].slice(0, 6).map(t => `<div class="note">${esc(t)}</div>`).join('')}</div>`;
    setTimeout(() => {
      const scs = ['mevcut', 'iyilestirme', 'hedef'];
      const tezK = scs.map(s => k.hesap[s] && F(k.hesap[s].toplam, 'KALİTE (depo)'));
      const fabK = scs.map(s => fab ? F(fab, { mevcut: 'Mevcut', iyilestirme: 'Mantıklı', hedef: 'Olması' }[s]) : null);
      const kas = fab ? F(fab, 'Kasım fiili') : null;
      chart('c_sc', { type: 'bar', data: { labels: ['Kasım fiili (30 güne)', 'Mevcut', 'Mantıklı iyileşme', 'Olması gereken'], datasets: [
        { label: 'Tezgah kapasitesine göre', data: [null, ...tezK], backgroundColor: PAL()[0] },
        { label: 'Fabrikadan geçebilen (darboğaz sonrası)', data: [kas, ...fabK], backgroundColor: PAL()[2] },
        { type: 'line', label: 'Aralık hedefi', data: [hedef, hedef, hedef, hedef], borderColor: css('--gold'), borderDash: [6, 4], pointRadius: 0, fill: false }] }, options: { plugins: { tooltip: ttN() } } });
      const yd = k.yuzDokum ? k.yuzDokum.kayitlar : [];
      const g = (lab, col) => { const r = yd.find(o => low(F(o, '100 brüt')).startsWith(low(lab))); return r ? F(r, col) : null; };
      const cols = ['Kasım fiili', 'Mevcut', 'Mantıklı iyileşme', 'Olması gereken'];
      chart('c_100', { type: 'bar', data: { labels: cols, datasets: [
        { label: 'Yarı mamulde kayıp', data: cols.map(c => g('Yarı mamulde', c)), backgroundColor: PAL()[7] },
        { label: 'Fırında kayıp', data: cols.map(c => g('Fırında kaybedilen', c)), backgroundColor: PAL()[3] },
        { label: 'Depoya giren', data: cols.map(c => g('DEPOYA GİREN', c)), backgroundColor: PAL()[5] }] },
        options: { indexAxis: 'y', scales: { x: { stacked: true, max: 100, grid: { color: css('--grid') } }, y: { stacked: true, grid: { display: false } } }, plugins: { tooltip: ttN(1) } } });
      chart('c_risk', { type: 'bar', data: { labels: ['Kırmızı', 'Sarı', 'Yeşil', 'Stoğa çalışan'], datasets: [{ label: 'Kod sayısı', data: [red, yel, grn, blu], backgroundColor: [css('--crit'), css('--warn'), css('--ok'), css('--info')] }] },
        options: { indexAxis: 'y', plugins: { legend: { display: false } }, onClick: () => APP.go('stok') } });
    });
    return h;
  };

  // 2) ÜRÜN KATALOĞU
  let catView = 'kart', catFiltre = '';
  R.katalog = () => {
    const us = filtUrun().filter(u => !catFiltre || u.kat.durum === catFiltre);
    const c = d => URUN.filter(u => u.kat.durum === d).length;
    let h = `<div class="note">Ürün görselleri ve teknik bilgiler yalnızca <b>resmi BOCCHI sitelerinden</b> (bocchiusa.com, bocchibagno.com) alındı; kaynak bağlantısı her üründe var. Emin olunmayan ürün eşleştirilmedi. Görseller internet bağlantısıyla yüklenir.</div>
      <div class="tbar"><div class="tabs" style="margin:0">
      <button class="${catView === 'kart' ? 'on' : ''}" onclick="APP.catv('kart')">Kartlar</button><button class="${catView === 'tablo' ? 'on' : ''}" onclick="APP.catv('tablo')">Eşleştirme tablosu</button></div>
      <select onchange="APP.catf(this.value)" style="padding:6px;border-radius:8px;background:var(--card);border:1px solid var(--line2)">
        <option value="">Tüm eşleşmeler (${URUN.length})</option>
        <option value="dogrulandi" ${catFiltre === 'dogrulandi' ? 'selected' : ''}>Doğrulandı (${c('dogrulandi')})</option>
        <option value="baglanti" ${catFiltre === 'baglanti' ? 'selected' : ''}>Yalnız bağlantı (${c('baglanti')})</option>
        <option value="kontrol" ${catFiltre === 'kontrol' ? 'selected' : ''}>Kontrol gerekli (${c('kontrol')})</option>
        <option value="bulunamadi" ${catFiltre === 'bulunamadi' ? 'selected' : ''}>Sitede yok (${c('bulunamadi')})</option></select></div>`;
    if (catView === 'kart') {
      h += `<div class="cat">${us.map(u => { const m = um(u, ST.sc) || {}; const a = u.kat; return `<div class="pc" onclick="APP.detay('${u.kod}')">
        <div class="im">${a.gorsel ? `<img loading="lazy" src="${esc(a.gorsel)}" alt="${esc(u.kod)}" onerror="this.outerHTML='<div class=ph>Görsel yüklenemedi<br>(bağlantı yok)</div>'">` : `<div class="ph">${a.durum === 'bulunamadi' ? 'Resmi sitede bulunamadı' : 'Görsel doğrulanamadı'}<br>Görsel üretilmedi</div>`}<span class="st">${katBadge(a.durum)}</span></div>
        <div class="bd"><div class="c">${u.kod} ${ragHtml(u.risk)}</div><div class="n">${esc(u.ad)}</div>
        <div class="m"><span>${esc(u.grup)}</span><span>${esc(u.tezgahlar.join(', '))}</span></div>
        <div class="m"><span>${a.uzunlukMm ? `${N(a.uzunlukMm)}×${N(a.genislikMm)}×${a.yukseklikMm ? N(a.yukseklikMm) : '—'} mm` : 'Ölçü: —'}</span><span>Göz: ${N(m.aktifKalip, 1)}</span></div>
        <div class="m"><span>Sipariş: <b>${N(u.ihtiyac)}</b></span><span>Kalite/ay: ${N(m.kal)}</span></div></div></div>`; }).join('')}</div>`;
    } else {
      h += table('t_esl', [
        { h: 'Üretim kodu', v: u => u.kod, f: u => codeLink(u.kod) }, { h: 'Üretim adı', v: u => u.ad }, { h: 'Grup', v: u => u.grup },
        { h: 'Eşleşme', v: u => ({ dogrulandi: 'Doğrulandı', baglanti: 'Yalnız bağlantı', kontrol: 'Kontrol gerekli', bulunamadi: 'Sitede yok' }[u.kat.durum]), f: u => katBadge(u.kat.durum) },
        { h: 'Site kodu', v: u => u.kat.siteKodu || '' }, { h: 'Site adı', v: u => u.kat.siteAdi || '' },
        { h: 'Not', v: u => u.kat.kontrolNotu || u.kat.eslesmeNotu || '' },
        { h: 'Kaynak', v: u => (u.kat.kaynaklar || []).map(x => x.url).join(' '), f: u => (u.kat.kaynaklar || []).map(x => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.site)}</a>`).join('<br>') || '—' }
      ], us, { click: u => u.kod, sheet: 'Kod_Eslestirme' });
      setTimeout(() => drawTable('t_esl'));
    }
    return h;
  };

  // 3) ÜRETİM TAKİBİ
  R.uretim = () => {
    const k = K(), hedef = DB.hedefler.netDepoAy;
    const tz = k.tezgahEsas ? k.tezgahEsas.kayitlar : [];
    const tk = k.tezgahKapasite ? k.tezgahKapasite.kayitlar : [];
    const gu = islem('GUNLUK_URETIM').filter(o => inDate(o['Tarih']) && (!ST.tezgah || o['Tezgah'] === ST.tezgah) && (!ST.q || String(o['Ürün Kodu']).includes(ST.q)));
    let h = `<div class="kpis">
      ${kpi('Hedef — mevcut duruma göre', N(hedef), 'Net depo · kullanıcı kararı (03.12.2026)')}
      ${kpi('İyileştirilmiş hedef', N(DB.hedefler.uretimAy), 'Kullanıcı kararı (03.12.2026)')}
      ${['mevcut', 'iyilestirme', 'hedef'].map(s => { const v = k.hesap[s] && F(k.hesap[s].toplam, 'KALİTE (depo)'); return kpi(SCK[s] + ' — kalite/ay', N(v), `Hedefe göre <b>${N(v - hedef)}</b> (${P(v / hedef, 0)}) ${est}`, { tag: v >= hedef ? '<span class="rag g">≥ hedef</span>' : '<span class="rag r">&lt; hedef</span>' }); }).join('')}
      ${kpi('Kasım fiili kalite (24 gün)', N(kf('KALİTE toplam')), '30 güne oranlı ' + N(kf('KALİTE toplam') / 24 * 30) + ' ' + act)}
    </div>`;
    h += `<div class="sec">Günlük · haftalık · aylık · yıllık plan-fiili</div>`;
    if (gu.length) {
      h += `<div class="card"><div class="hd"><div><h3>Plan ↔ gerçekleşen</h3><p class="sub">Kaynak: Günlük Üretim şablonu (${gu.length} kayıt). Aşama ve dönem seçin.</p></div>
        <select id="gu_per" onchange="APP.render()">${['Gün', 'Hafta', 'Ay', 'Yıl'].map(x => `<option ${ST.per === x ? 'selected' : ''}>${x}</option>`).join('')}</select>
        <select id="gu_as" onchange="APP.render()"><option value="">Tüm aşamalar</option>${[...new Set(gu.map(o => o['Aşama']))].map(x => `<option ${ST.asama === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
        <div class="chart"><canvas id="c_gu"></canvas></div></div>`;
      setTimeout(() => {
        ST.per = ($('#gu_per') || {}).value || ST.per || 'Gün'; ST.asama = ($('#gu_as') || {}).value || '';
        const key = d => { if (!d) return '—'; if (ST.per === 'Yıl') return d.slice(0, 4); if (ST.per === 'Ay') return d.slice(0, 7); if (ST.per === 'Hafta') { const t = new Date(d); const o = new Date(t.getFullYear(), 0, 1); return t.getFullYear() + '-H' + String(Math.ceil(((t - o) / 864e5 + o.getDay() + 1) / 7)).padStart(2, '0'); } return d; };
        const g = {}; gu.filter(o => !ST.asama || o['Aşama'] === ST.asama).forEach(o => { const kk = key(o['Tarih']); g[kk] = g[kk] || { p: 0, a: 0 }; if (isNum(o['Plan Adet'])) g[kk].p += o['Plan Adet']; if (isNum(o['Gerçekleşen Adet'])) g[kk].a += o['Gerçekleşen Adet']; });
        const ks = Object.keys(g).sort();
        chart('c_gu', { type: 'bar', data: { labels: ks, datasets: [{ label: 'Plan', data: ks.map(x => g[x].p), backgroundColor: PAL()[0] }, { label: 'Gerçekleşen', data: ks.map(x => g[x].a), backgroundColor: PAL()[2] }] }, options: { plugins: { tooltip: ttN() } } });
      });
      h += `<div class="card" style="margin-top:16px">${table('t_gu', BP.SABLONLAR.GUNLUK_URETIM.kolonlar.map(c => ({ h: c, v: o => o[c], n: /Adet/.test(c), f: c === 'Ürün Kodu' ? (o => codeLink(o[c])) : null })), gu, { sheet: 'Gunluk_Uretim', click: o => o['Ürün Kodu'] })}</div>`;
      setTimeout(() => drawTable('t_gu'));
    } else h += emptyBox('Günlük / haftalık / aylık / yıllık gerçekleşme', 'GUNLUK_URETIM', 'Şu an elde yalnızca Kasım 01–24 toplamları ve tezgah bazında 3 haftalık döküm hızları var (aşağıda).');
    h += `<div class="sec">Tezgah bazında: Kasım haftalık döküm hızı ve hedef cycle</div><div class="grid g2">
      <div class="card"><h3>Döküm hızı (göz başı brüt / vardiya)</h3><p class="sub">Kasım 1.–3. hafta fiili ${act} ve hedef cycle (çizgi). Boş hafta: tezgah o hafta dökmedi.</p><div class="chart"><canvas id="c_hiz"></canvas></div></div>
      <div class="card"><h3>Aylık brüt döküm — senaryolar ve makine kapasitesi</h3><p class="sub">Makine kapasitesi = bağlı göz × hedef cycle × 3 vardiya × 27 iş günü.</p><div class="chart"><canvas id="c_tzb"></canvas></div></div></div>`;
    h += `<div class="card" style="margin-top:16px"><h3>Tezgah plan-fiili tablosu</h3><p class="sub">Kitap: Tezgah Kapasitesi + Esaslar.</p>${table('t_tz', [
      { h: 'Tezgah', v: o => F(o, 'Tezgah') }, { h: 'Ürün grubu', v: o => F(o, 'Ürün grubu') }, { h: 'Bağlı göz', v: o => F(o, 'Bağlı göz'), n: 1, sum: 1 },
      { h: 'Hedef cycle', v: o => F(o, 'Hedef cycle'), n: 1 }, { h: 'Makine kap. brüt/ay', v: o => F(o, 'Makine kapasitesi'), n: 1, sum: 1, f: o => N(F(o, 'Makine kapasitesi')) },
      { h: 'Kasım hızı', v: o => F(o, 'MEVCUT | Döküm hızı'), n: 1, f: o => N(F(o, 'MEVCUT | Döküm hızı'), 2) },
      { h: 'Hız ÷ hedef', v: o => F(o, 'MEVCUT | Tezgah verimliliği'), n: 1, f: o => { const v = F(o, 'MEVCUT | Tezgah verimliliği'); return `<span class="rag ${v >= .9 ? 'g' : v >= .7 ? 'y' : 'r'}">${P(v, 0)}</span>`; } },
      { h: 'Mevcut brüt/ay', v: o => F(o, 'MEVCUT | Brüt / ay'), n: 1, sum: 1, f: o => N(F(o, 'MEVCUT | Brüt / ay')) },
      { h: 'Mevcut kalite/ay', v: o => F(o, 'MEVCUT | KALİTE'), n: 1, sum: 1, f: o => N(F(o, 'MEVCUT | KALİTE')) },
      { h: 'İyileşme kalite/ay', v: o => F(o, 'MANTIKLI İYİLEŞME — ARALIK HEDEF TABLOSU (62 kalıp · 26 gün) | KALİTE'), n: 1, sum: 1, f: o => N(F(o, 'MANTIKLI İYİLEŞME — ARALIK HEDEF TABLOSU (62 kalıp · 26 gün) | KALİTE')) },
      { h: 'Hedef kalite/ay', v: o => F(o, 'OLMASI GEREKEN — HEDEF PLAN | KALİTE'), n: 1, sum: 1, f: o => N(F(o, 'OLMASI GEREKEN — HEDEF PLAN | KALİTE')) },
      { h: 'Not', v: o => F(o, 'OLMASI GEREKEN — HEDEF PLAN | Not') }
    ], tk.filter(o => !ST.tezgah || F(o, 'Tezgah') === ST.tezgah), { total: 1, sheet: 'Tezgah_Plan_Fiili' })}</div>`;
    if (k.hedefTablo) h += `<div class="card" style="margin-top:16px"><h3>Aralık üretim hedefleri tablosu (sizin tablonuz)</h3><p class="sub">Net depo toplamı ${N(F(k.hedefTablo.toplam, 'NET DEPO (adet / ay)'))} adet/ay — panelin hedef değeri.</p>${table('t_ht', k.hedefTablo.baslik.filter(b => b !== '_satir').slice(0, 14).map(b => ({ h: b, v: o => o[b], n: 1, f: o => isNum(o[b]) ? (o[b] < 1 && o[b] > 0 ? P(o[b], 0) : N(o[b], o[b] < 20 ? 1 : 0)) : esc(o[b] ?? '—') })), k.hedefTablo.kayitlar, { sheet: 'Aralik_Hedef' })}</div>`;
    setTimeout(() => {
      drawTable('t_tz'); if (k.hedefTablo) drawTable('t_ht');
      const tzf = tz.filter(o => !ST.tezgah || F(o, 'Tezgah') === ST.tezgah);
      chart('c_hiz', { type: 'bar', data: { labels: tzf.map(o => F(o, 'Tezgah')), datasets: [
        { label: '1. hafta', data: tzf.map(o => F(o, '1. hafta')), backgroundColor: PAL()[0] }, { label: '2. hafta', data: tzf.map(o => F(o, '2. hafta')), backgroundColor: PAL()[1] },
        { label: '3. hafta', data: tzf.map(o => F(o, '3. hafta')), backgroundColor: PAL()[2] },
        { type: 'line', label: 'Hedef cycle', data: tzf.map(o => F(o, 'Hedef cycle')), borderColor: css('--gold'), borderDash: [5, 4], showLine: false, pointStyle: 'line', pointRadius: 14, pointBorderWidth: 3 }] }, options: { plugins: { tooltip: ttN(2) } } });
      const tkf = tk.filter(o => !ST.tezgah || F(o, 'Tezgah') === ST.tezgah);
      chart('c_tzb', { type: 'bar', data: { labels: tkf.map(o => F(o, 'Tezgah')), datasets: [
        { label: 'Mevcut', data: tkf.map(o => F(o, 'MEVCUT | Brüt / ay')), backgroundColor: PAL()[0] },
        { label: 'Mantıklı iyileşme', data: tkf.map(o => F(o, 'MANTIKLI İYİLEŞME — ARALIK HEDEF TABLOSU (62 kalıp · 26 gün) | Brüt / ay')), backgroundColor: PAL()[1] },
        { label: 'Makine kapasitesi (= hedef)', data: tkf.map(o => F(o, 'Makine kapasitesi')), backgroundColor: PAL()[2] }] }, options: { plugins: { tooltip: ttN() } } });
    });
    return h;
  };

  // 4) KALIP VE MAKİNE
  R.kalip = () => {
    const k = K(), sc = ST.sc, us = filtUrun();
    const kal = islem('KALIP').filter(o => (!ST.tezgah || o['Tezgah'] === ST.tezgah) && (!ST.q || String(o['Ürün Kodu']).includes(ST.q)));
    const esl = k.tezgahEsleme ? k.tezgahEsleme.kayitlar : [];
    const stoga = us.filter(u => u.risk.c === 'b'), ekgoz = us.filter(u => F(u.siparis, 'Ek göz') > 0);
    let h = `<div class="kpis">
      ${kpi('Bağlı göz (Aralık kalıp planı)', N(k.tezgahEsas ? F(k.tezgahEsas.toplam, 'Bağlı göz') : null), '10 tezgah')}
      ${kpi('Aralık tablosuna göre aktif kalıp', N(k.tezgahEsleme ? F(k.tezgahEsleme.toplam, 'Tabloya göre aktif kalıp') : null), 'Klozet 1 tabloda yok → 0')}
      ${kpi('Ek göz ihtiyacı (hedef planda)', N(k.siparisKod ? F(k.siparisKod.toplam, 'Ek göz') : null), ekgoz.length + ' kod · ay içinde bitirmek için', { tag: '<span class="rag r">Kırmızı</span>' })}
      ${kpi('Stoğa çalışan kalıp', N(stoga.length) + ' <small>kod</small>', stoga.map(u => u.kod).join(', ') || '—', { tag: '<span class="rag b">Sipariş yok</span>' })}
      ${kal.length ? kpi('Kalıp envanteri', N(kal.length), 'kayıt') : miss('Kalıp ömrü / döküm sayısı', 'KALIP')}
    </div>`;
    h += `<div class="grid g2"><div class="card"><h3>Tezgah – kalıp eşlemesi</h3><p class="sub">Bağlı göz, Aralık tablosuna göre aktif kalıp oranı ve etkin döküm hızı.</p>${table('t_esl2', [
      { h: 'Tezgah', v: o => F(o, 'Tezgah') }, { h: 'Tablodaki satır', v: o => F(o, 'Tablodaki satır') }, { h: 'Bağlı göz', v: o => F(o, 'Bağlı göz'), n: 1, sum: 1 },
      { h: 'Aktif oran', v: o => F(o, 'Aktif kalıp oranı'), n: 1, f: o => P(F(o, 'Aktif kalıp oranı'), 0) }, { h: 'Aktif kalıp', v: o => F(o, 'Tabloya göre aktif kalıp'), n: 1, f: o => N(F(o, 'Tabloya göre aktif kalıp'), 1), sum: 1, d: 1 },
      { h: 'Vardiya', v: o => F(o, 'Vardiya'), n: 1 }, { h: 'Etkin hız', v: o => F(o, 'Etkin döküm hızı'), n: 1, f: o => N(F(o, 'Etkin döküm hızı'), 1) },
      { h: 'Kasım hızı', v: o => F(o, 'Kasım fiili döküm hızı'), n: 1, f: o => N(F(o, 'Kasım fiili döküm hızı'), 2) }, { h: 'Not', v: o => F(o, 'Not') }
    ], esl.filter(o => !ST.tezgah || F(o, 'Tezgah') === ST.tezgah), { total: 1, sheet: 'Tezgah_Kalip' })}</div>
    <div class="card"><h3>Göz başına kalite kapasitesi ve sipariş</h3><p class="sub">Ürün bazında bağlı göz (${SCK[sc]}), aylık kalite ve göz kaç günde boşalır (hedef planda).</p><div class="chart tall"><canvas id="c_goz"></canvas></div></div></div>`;
    h += `<div class="card" style="margin-top:16px"><h3>Ürün – kalıp – makine performansı</h3><p class="sub">Satıra tıklayınca ürün detayı açılır. Kalıp ömrü ve döküm sayısı için KALIP şablonu gerekir.</p>${table('t_kp', [
      { h: 'Kod', v: u => u.kod, f: u => codeLink(u.kod) }, { h: 'Ürün', v: u => u.ad }, { h: 'Tezgah', v: u => u.tezgahlar.join(', ') },
      { h: 'Aktif kalıp', v: u => (um(u, sc) || {}).aktifKalip, n: 1, f: u => N((um(u, sc) || {}).aktifKalip, 2) },
      { h: 'Brüt / gün', v: u => (um(u, sc) || {}).brutGun, n: 1, f: u => N((um(u, sc) || {}).brutGun, 1) },
      { h: 'Kalite / ay', v: u => (um(u, sc) || {}).kal, n: 1, f: u => N((um(u, sc) || {}).kal) },
      { h: 'Sipariş', v: u => u.ihtiyac, n: 1, f: u => N(u.ihtiyac) },
      { h: 'Kaç aylık iş (mevcut)', v: u => F(u.siparis, 'Kaç aylık iş — mevcut'), n: 1, f: u => N(F(u.siparis, 'Kaç aylık iş — mevcut'), 2) },
      { h: 'Ek göz', v: u => F(u.siparis, 'Ek göz'), n: 1 }, { h: 'Göz boşalır (gün)', v: u => F(u.siparis, 'Olması gerekende göz'), n: 1, f: u => isNum(F(u.siparis, 'Olması gerekende göz')) ? N(F(u.siparis, 'Olması gerekende göz'), 1) : esc(F(u.siparis, 'Olması gerekende göz') || '—') },
      { h: 'Kalıp ömrü', v: u => { const r = kal.filter(o => o['Ürün Kodu'] === u.kod); return r.length ? r.length + ' kalıp' : 'veri yok'; } },
      { h: 'Durum', v: u => u.risk.t, f: u => ragHtml(u.risk) }
    ], us, { click: u => u.kod, sheet: 'Kalip_Performans' })}</div>`;
    if (kal.length) {
      h += `<div class="card" style="margin-top:16px"><h3>Kalıp ömrü ve değişim ihtiyacı</h3>${table('t_kal', [
        ...BP.SABLONLAR.KALIP.kolonlar.map(c => ({ h: c, v: o => o[c], n: /Göz|Döküm|Ömrü/.test(c), f: c === 'Ürün Kodu' ? (o => codeLink(o[c])) : null })),
        { h: 'Kalan ömür', v: o => isNum(o['Tasarım Ömrü (döküm)']) && isNum(o['Toplam Döküm']) ? o['Tasarım Ömrü (döküm)'] - o['Toplam Döküm'] : null, n: 1 },
        { h: 'Kullanım', v: o => isNum(o['Tasarım Ömrü (döküm)']) && isNum(o['Toplam Döküm']) ? o['Toplam Döküm'] / o['Tasarım Ömrü (döküm)'] : null, n: 1, f: o => { const v = isNum(o['Tasarım Ömrü (döküm)']) && isNum(o['Toplam Döküm']) ? o['Toplam Döküm'] / o['Tasarım Ömrü (döküm)'] : null; return v == null ? '—' : `<span class="rag ${v >= .9 ? 'r' : v >= .75 ? 'y' : 'g'}">${P(v, 0)}</span>`; } }
      ], kal, { sheet: 'Kalip_Omru', click: o => o['Ürün Kodu'] })}</div>`;
    } else h += `<div style="margin-top:16px">${emptyBox('Kalıp kronolojisi, döküm sayıları ve kalan ömür', 'KALIP', 'Kalan ömür = tasarım ömrü − toplam döküm; %75 sarı, %90 kırmızı uyarı verir.')}</div>`;
    setTimeout(() => {
      drawTable('t_esl2'); drawTable('t_kp'); if (kal.length) drawTable('t_kal');
      const top = us.filter(u => u.ihtiyac > 0).sort((a, b) => b.ihtiyac - a.ihtiyac).slice(0, 15);
      chart('c_goz', { type: 'bar', data: { labels: top.map(u => u.kod), datasets: [
        { label: 'Sipariş ihtiyacı', data: top.map(u => u.ihtiyac), backgroundColor: PAL()[1] },
        { label: `Aylık kalite (${SCK[sc]})`, data: top.map(u => (um(u, sc) || {}).kal), backgroundColor: PAL()[0] }] }, options: { indexAxis: 'y', plugins: { tooltip: ttN() }, onClick: (e, el) => el[0] && APP.detay(top[el[0].index].kod) } });
    });
    return h;
  };

  // 5) KAPASİTE VE PERSONEL
  R.kapasite = () => {
    const k = K(); const iy = k.istasyonYuk ? k.istasyonYuk.kayitlar.filter(o => !low(F(o, 'İstasyon')).startsWith('darboğaz')) : [];
    const per = islem('PERSONEL');
    let h = `<div class="kpis">
      ${kpi('Makine kapasitesi (teorik)', N(k.tezgahKapasite ? F(k.tezgahKapasite.toplam, 'TEZGAH · MAKİNE KAPASİTESİ | Makine kapasitesi') : null) + ' <small>brüt/ay</small>', '80 göz × hedef cycle × 3 vardiya × 27 gün')}
      ${kpi('Gerçekleşen tempo (Kasım)', N(kf('Pazar dışı günlerde brüt döküm') / 20 * 27), 'Pazar dışı 20 gün ortalaması × 27 iş günü ' + act)}
      ${kpi('Mevcut verimlilikle', N(k.tezgahKapasite ? F(k.tezgahKapasite.toplam, 'MEVCUT | Brüt / ay') : null), 'Kullanım ' + P(k.tezgahKapasite ? F(k.tezgahKapasite.toplam, 'MEVCUT | Tezgah verimliliği') : null, 0))}
      ${kpi('Darboğaz makine', esc(k.darbogaz ? F(k.darbogaz.kayitlar.find(o => low(F(o, 'Kalem')).startsWith('darboğaz')), 'Mevcut') : '—'), 'Fırın ve sırlama katsayılarının küçüğü')}
      ${per.length ? kpi('Mevcut personel', N(sum(per.filter(o => o['Dönem'] === per.map(x => x['Dönem']).sort().pop()), o => o['Mevcut Kişi'])), 'Son dönem') : miss('Personel (mevcut / hedef)', 'PERSONEL')}
    </div>
    <div class="grid g2"><div class="card"><h3>İstasyon yükü ÷ kapasite</h3><p class="sub">1’in üzeri: istasyon dökümün tamamını taşıyamaz. Kapasite dayanakları Varsayımlar’da; kurutma ve sırlama Ekim verisi (teyit gerekli).</p><div class="chart"><canvas id="c_ist"></canvas></div></div>
    <div class="card"><h3>Fabrika planı — darboğaza göre günlük gerekenler</h3>${table('t_fp', (k.fabrikaPlani ? k.fabrikaPlani.baslik : []).filter(b => b !== '_satir').map(b => ({ h: b, v: o => o[b], n: !/Kalem|Birim|Not/.test(b), f: o => isNum(o[b]) ? (o[b] < 1.5 && /oran|doluluk/i.test(F(o, 'Kalem') || '') ? P(o[b], 0) : N(o[b], o[b] < 10 ? 2 : 0)) : esc(o[b] ?? '—') })), k.fabrikaPlani ? k.fabrikaPlani.kayitlar : [], { sheet: 'Fabrika_Plani' })}</div></div>`;
    h += `<div class="card" style="margin-top:16px"><h3>Hedef planın tamamı için gereken kapasite</h3>${table('t_ig', (k.istasyonGereken ? k.istasyonGereken.baslik : []).filter(b => b !== '_satir').map(b => ({ h: b, v: o => o[b], n: !/İstasyon|Birim|Not/.test(b), f: o => isNum(o[b]) ? N(o[b], o[b] < 10 ? 2 : 0) : esc(o[b] ?? '—') })), k.istasyonGereken ? k.istasyonGereken.kayitlar : [], { sheet: 'Gereken_Kapasite' })}</div>`;
    h += `<div class="sec">Personel ve kişi başına üretim</div>`;
    if (per.length) {
      const pr = per.slice().sort((a, b) => String(a['Dönem']).localeCompare(b['Dönem']));
      h += `<div class="card">${table('t_per', [...BP.SABLONLAR.PERSONEL.kolonlar.map(c => ({ h: c, v: o => o[c], n: /Kişi/.test(c), sum: /Kişi/.test(c) })),
        { h: 'Açık / fazla', v: o => isNum(o['Hedef Kişi']) && isNum(o['Mevcut Kişi']) ? o['Mevcut Kişi'] - o['Hedef Kişi'] : null, n: 1 }], pr, { total: 1, sheet: 'Personel' })}
        <div class="note">Kişi başına üretim = aylık kalite ÷ toplam mevcut kişi. Kasım fiili kalite (30 güne oranlı) ${N(kf('KALİTE toplam') / 24 * 30)} ÷ son dönem ${N(sum(pr.filter(o => o['Dönem'] === pr[pr.length - 1]['Dönem']), o => o['Mevcut Kişi']))} kişi = <b>${N(kf('KALİTE toplam') / 24 * 30 / sum(pr.filter(o => o['Dönem'] === pr[pr.length - 1]['Dönem']), o => o['Mevcut Kişi']), 1)}</b> adet/kişi/ay.</div></div>`;
      setTimeout(() => drawTable('t_per'));
    } else h += emptyBox('Mevcut / hedef personel ve kişi başına üretim', 'PERSONEL', 'Kişi başına üretim, personel verisi gelince Kasım kalitesi ve senaryolarla otomatik hesaplanır.');
    setTimeout(() => {
      drawTable('t_fp'); drawTable('t_ig');
      chart('c_ist', { type: 'bar', data: { labels: iy.map(o => F(o, 'İstasyon')), datasets: [
        { label: 'Mevcut', data: iy.map(o => F(o, 'kat')), backgroundColor: PAL()[0] }, { label: 'Mantıklı iyileşme', data: iy.map(o => F(o, 'kat #2')), backgroundColor: PAL()[1] },
        { label: 'Hedef plan', data: iy.map(o => F(o, 'kat #3')), backgroundColor: PAL()[2] }] }, options: { plugins: { tooltip: ttN(2) } } });
    });
    return h;
  };

  // 6) KALİTE VE FİRE
  R.kalite = () => {
    const k = K(), sc = ST.sc, us = filtUrun();
    const kfx = islem('KALITE_FIRE').filter(o => inDate(o['Tarih']) && (!ST.proses || o['Proses'] === ST.proses) && (!ST.q || String(o['Ürün Kodu']).includes(ST.q)));
    const fireler = [['Makine firesi', kf('Makine firesi'), 'Yarı mamul'], ['Regal firesi', kf('Regal firesi'), 'Yarı mamul'], ['Kurutma firesi', kf('Kurutma firesi'), 'Yarı mamul'], ['Sırlama firesi + kalite ayrım', kf('Sırlama firesi'), 'Yarı mamul'], ['1. pişirim ıskarta', kf('1. pişirim ıskarta'), 'Fırın'], ['2. pişirim ıskarta', kf('2. pişirim ıskarta'), 'Fırın'], ['2. pişirim tamir (bekleyen)', kf('2. pişirim tamir'), 'Fırın']].filter(x => isNum(x[1])).sort((a, b) => b[1] - a[1]);
    const ft = sum(fireler, x => x[1]); let cum = 0; fireler.forEach(x => { cum += x[1]; x[3] = cum / ft; });
    const net = kf('Net döküm'), p1 = kf('1. pişirime giren');
    let h = `<div class="kpis">
      ${kpi('Yarı mamul firesi (Kasım)', P(1 - net / kf('Brüt döküm')), N(kf('Brüt döküm') - net) + ' adet ' + act)}
      ${kpi('1. pişirim kalite oranı', P(kf('1. pişirim kalite') / p1), N(kf('1. pişirim kalite')) + ' / ' + N(p1))}
      ${kpi('Fırın verimliliği (1. pişirim brüt esası)', P(kf('KALİTE toplam') / p1), 'Kalite (1.+2. pişirim) ÷ 1. pişirime giren')}
      ${kpi('Gizli fire adayı — süreç içi fark', N(net - p1), 'Net döküm − 1. pişirime giren (sayım yok; fırın önü stok veya kayıt dışı kayıp ayrılamıyor)', { tag: '<span class="rag y">Teyit</span>' })}
      ${kpi('Tamir farkı', N(kf('1. pişirim tamir') - kf('2. pişirime giren')), 'Tamire ayrılan − 2. pişirime giren', { tag: '<span class="rag y">Teyit</span>' })}
    </div>
    <div class="grid g2"><div class="card"><h3>Proses bazlı fire — Pareto (Kasım 01–24)</h3><p class="sub">Adet; sıralı. Kümülatif pay tabloda ve ipucunda. ${act}</p><div class="chart"><canvas id="c_par"></canvas></div>
      <table style="margin-top:8px"><tr><th>Proses</th><th class="n">Adet</th><th class="n">Kümülatif</th></tr>${fireler.map(x => `<tr><td>${x[0]} <span class="muted">(${x[2]})</span></td><td class="n">${N(x[1])}</td><td class="n">${P(x[3], 0)}</td></tr>`).join('')}</table></div>
    <div class="card"><h3>Tezgah bazında yarı mamul firesi</h3><p class="sub">Kasım ayı ve en iyi tam hafta (karışım sabit). Hedef tablo değeri: Aralık tablosunda fırın öncesi fire.</p><div class="chart"><canvas id="c_ymf"></canvas></div></div>
    <div class="card"><h3>Ürün grubu — 1. pişirim kalite oranı (dönemsel)</h3><p class="sub">Kasım 1.–3. hafta ve ay ortalaması.</p><div class="chart"><canvas id="c_gk"></canvas></div></div>
    <div class="card"><h3>Ürün grubu verimlilikleri — senaryolar</h3><p class="sub">Fırın verimliliği = kalite ÷ 1. pişirime giren.</p><div class="chart"><canvas id="c_gv"></canvas></div></div></div>`;
    h += `<div class="card" style="margin-top:16px"><h3>Verim zinciri</h3>${table('t_vz', (k.verimZinciri ? k.verimZinciri.baslik : []).filter(b => b !== '_satir').map(b => ({ h: b, v: o => o[b], n: !/Adım|tanımı/.test(b), f: o => isNum(o[b]) ? (/^oran/.test(b) ? P(o[b]) : N(o[b])) : esc(o[b] ?? '—') })), k.verimZinciri ? [...k.verimZinciri.kayitlar, ...(k.verimZinciri.toplam ? [k.verimZinciri.toplam] : [])] : [], { sheet: 'Verim_Zinciri' })}</div>`;
    h += `<div class="card" style="margin-top:16px"><h3>Ürün bazlı kalite — ${SCK[sc]} ile hedef karşılaştırması</h3><p class="sub">Renk: hedefe göre (yeşil ≥ hedef, sarı hedefin %80'i, kırmızı altı). Kod bazlı Kasım oranı 50 adetten azsa grup ortalaması kullanılmıştır (Kaynak sütunu).</p>${table('t_uk', [
      { h: 'Kod', v: u => u.kod, f: u => codeLink(u.kod) }, { h: 'Ürün', v: u => u.ad }, { h: 'Grup', v: u => u.grup },
      { h: 'YM firesi', v: u => (um(u, sc) || {}).ymFire, n: 1, f: u => P((um(u, sc) || {}).ymFire) },
      { h: 'YM hedef', v: u => (um(u, 'hedef') || {}).ymFire, n: 1, f: u => P((um(u, 'hedef') || {}).ymFire) },
      { h: '1. pişirim kalite', v: u => (um(u, sc) || {}).p1Kal, n: 1, f: u => P((um(u, sc) || {}).p1Kal) },
      { h: 'Fırın verim.', v: u => (um(u, sc) || {}).firinV, n: 1, f: u => { const a = (um(u, sc) || {}).firinV, b = (um(u, 'hedef') || {}).firinV; return `<span class="rag ${a >= b ? 'g' : a >= .8 * b ? 'y' : 'r'}">${P(a)}</span>`; } },
      { h: 'Fırın hedef', v: u => (um(u, 'hedef') || {}).firinV, n: 1, f: u => P((um(u, 'hedef') || {}).firinV) },
      { h: 'Toplam verim.', v: u => (um(u, sc) || {}).topV, n: 1, f: u => P((um(u, sc) || {}).topV) },
      { h: 'Oran kaynağı', v: u => (um(u, sc) || {}).kaynak }
    ], us, { click: u => u.kod, sheet: 'Urun_Kalite' })}</div>`;
    h += `<div class="sec">Hata bazında kalite kayıtları ve gizli fire</div>`;
    if (kfx.length) {
      const g = {}; kfx.forEach(o => { const kk = o['Hata Tipi'] || '—'; g[kk] = (g[kk] || 0) + (isNum(o['Adet']) ? o['Adet'] : 0); });
      const ks = Object.keys(g).sort((a, b) => g[b] - g[a]);
      h += `<div class="grid g2"><div class="card"><h3>Hata tipi Pareto</h3><div class="chart"><canvas id="c_hp"></canvas></div></div><div class="card"><h3>Gizli fire</h3><p class="sub">Gizli Fire = E işaretli kayıtlar.</p>${kpi('Gizli fire (adet)', N(sum(kfx.filter(o => /^e/i.test(o['Gizli Fire (E/H)'] || '')), o => o['Adet'])), 'Seçili dönem')}</div></div>
        <div class="card" style="margin-top:16px">${table('t_kfx', BP.SABLONLAR.KALITE_FIRE.kolonlar.map(c => ({ h: c, v: o => o[c], n: c === 'Adet', f: c === 'Ürün Kodu' ? (o => codeLink(o[c])) : null })), kfx, { sheet: 'Kalite_Fire', click: o => o['Ürün Kodu'] })}</div>`;
      setTimeout(() => { drawTable('t_kfx'); chart('c_hp', { type: 'bar', data: { labels: ks, datasets: [{ label: 'Adet', data: ks.map(x => g[x]), backgroundColor: PAL()[7] }] }, options: { plugins: { legend: { display: false } } } }); });
    } else h += emptyBox('Hata tipi bazında kalite ve gizli fire kayıtları', 'KALITE_FIRE', 'Kitapta hata sınıfı kaydı var ama kök neden kaydı yok (Varsayımlar). Gizli fire şu an yalnızca yukarıdaki iki fark kalemiyle izlenebiliyor.');
    setTimeout(() => {
      drawTable('t_vz'); drawTable('t_uk');
      chart('c_par', { type: 'bar', data: { labels: fireler.map(x => x[0]), datasets: [{ label: 'Fire adedi', data: fireler.map(x => x[1]), backgroundColor: fireler.map(x => x[2] === 'Fırın' ? PAL()[3] : PAL()[7]) }] },
        options: { indexAxis: 'y', plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => `${N(c.parsed.x)} adet · kümülatif ${P(fireler[c.dataIndex][3], 0)}` } } } } });
      const ym = (k.ymFire ? k.ymFire.kayitlar : []).filter(o => !ST.tezgah || F(o, 'Tezgah') === ST.tezgah);
      chart('c_ymf', { type: 'bar', data: { labels: ym.map(o => F(o, 'Tezgah')), datasets: [{ label: 'Kasım ayı', data: ym.map(o => F(o, 'Yarı mamul firesi')), backgroundColor: PAL()[7] }, { label: 'En iyi tam hafta', data: ym.map(o => isNum(F(o, 'En iyi tam hafta')) ? F(o, 'En iyi tam hafta') : null), backgroundColor: PAL()[0] }] },
        options: { plugins: { tooltip: ttP() }, scales: { y: { ticks: { callback: v => P(v, 0) } } } } });
      const gk = k.grupKalite ? k.grupKalite.kayitlar : [];
      chart('c_gk', { type: 'bar', data: { labels: gk.map(o => F(o, 'Ürün grubu')), datasets: [['1. hafta', 0], ['2. hafta', 1], ['3. hafta', 2], ['1. pişirim kalite % (ay)', 4]].map(([c, i]) => ({ label: c.replace(' % (ay)', ' — ay').replace('1. pişirim kalite', 'Kasım'), data: gk.map(o => F(o, c)), backgroundColor: PAL()[i] })) },
        options: { plugins: { tooltip: ttP() }, scales: { y: { ticks: { callback: v => P(v, 0) } } } } });
      const gv = k.grupVerim2 ? k.grupVerim2.kayitlar : [];
      chart('c_gv', { type: 'bar', data: { labels: gv.map(o => F(o, 'Ürün grubu')), datasets: ['Kasım fiili', 'Mevcut', 'Mantıklı iyileşme', 'Olması gereken'].map((c, i) => ({ label: c, data: gv.map(o => F(o, 'FIRIN VERİMLİLİĞİ (kalite ÷ 1. pişirime giren) · ' + c)), backgroundColor: PAL()[i] })) },
        options: { plugins: { tooltip: ttP() }, scales: { y: { ticks: { callback: v => P(v, 0) } } } } });
    });
    return h;
  };

  // 7) FIRIN YÖNETİMİ
  R.firin = () => {
    const k = K(), sc = ST.sc; const fd = k.firinDoluluk ? k.firinDoluluk.kayitlar : [];
    const fg = (k.firinGrup || {})[sc] || {}; const fk = (k.firinGrup || {}).kasim || {};
    const fl = islem('FIRIN_GUNLUK').filter(o => inDate(o['Tarih']));
    const db = k.darbogaz ? k.darbogaz.kayitlar : [];
    const dv = (lab, col) => { const r = db.find(o => low(F(o, 'Kalem')).startsWith(low(lab))); return r ? F(r, col) : null; };
    const colS = { mevcut: 'Mevcut', iyilestirme: 'Mantıklı', hedef: 'Olması' }[sc];
    let h = `<div class="kpis">
      ${kpi('Fırın kapasitesi', N(par('Fırın kapasitesi')) + ' <small>m²/ay</small>', '30 gün tabanı · kapasite dosyası (teyit gerekli)', { tag: '<span class="rag y">Teyit</span>' })}
      ${kpi('Kasım doluluk', P(F(fd.find(o => low(F(o, 'Dönem')).startsWith('kasım 01')) || {}, 'Doluluk')), 'Pazar dışı günlerde ' + P(F(fd.find(o => low(F(o, 'Dönem')).startsWith('pazar dışı')) || {}, 'Doluluk')) + ' ' + act)}
      ${kpi('Kasım m² / gün', N(F(fd.find(o => low(F(o, 'Dönem')).startsWith('kasım 01')) || {}, 'm² / gün'), 1), N(kf('Fırın alanı')) + ' m² · ' + N(kf('Şarj sayısı')) + ' şarj')}
      ${kpi('Ortalama şarj alanı', N(par('Kasım ortalama şarj'), 1) + ' <small>m²</small>', 'Kasım: alan ÷ şarj numarası')}
      ${kpi('Alan ihtiyacı ÷ kullanılabilir', N(dv('Fırın: ihtiyaç', colS), 2), SCK[sc] + ' · 1’in üzeri darboğaz', { tag: dv('Fırın: ihtiyaç', colS) > 1 ? '<span class="rag r">Darboğaz</span>' : '<span class="rag g">Yeterli</span>' })}
      ${kpi('Gereken ek fırın alanı', N(dv('Esasın dökümünün tamamı için gereken ek', colS)) + ' <small>m²/ay</small>', SCK[sc])}
    </div>
    <div class="grid g2"><div class="card"><h3>Haftalık fırın doluluğu (Kasım)</h3><p class="sub">Günlük alan ÷ günlük kapasite (aylık ÷ 30). Kesikli: hedef doluluk %${N(par('Olması gereken fırın doluluğu') * 100)}.</p><div class="chart"><canvas id="c_fd"></canvas></div></div>
    <div class="card"><h3>Ürün grubu fırın yükü ve kalite ÷ m² — ${SCK[sc]}</h3><p class="sub">Fırın alanını en verimsiz kullanan grup darboğazda en çok kaliteyi kaybettirir.</p><div class="chart"><canvas id="c_fg"></canvas></div></div></div>
    <div class="card" style="margin-top:16px"><h3>Fırın ve sırlama kapasitesi, darboğaz ve fabrika kapasitesi</h3>${table('t_db', (k.darbogaz ? k.darbogaz.baslik : []).filter(b => b !== '_satir').map(b => ({ h: b, v: o => o[b], n: !/Kalem|Açıklama/.test(b), f: o => isNum(o[b]) ? (Math.abs(o[b]) <= 2.5 && !/şarj|m²|adet/i.test(F(o, 'Kalem')) ? N(o[b], 3) : N(o[b])) : esc(o[b] ?? '—') })), db, { sheet: 'Firin_Darbogaz' })}</div>
    <div class="card" style="margin-top:16px"><h3>Fırın kapasitesi değeri farklıysa — duyarlılık</h3><p class="sub">Kapasite değeri teyit edilene kadar karar bu tabloya göre okunmalı.</p>${table('t_fdu', (k.firinDuyarlilik ? k.firinDuyarlilik.baslik : []).filter(b => b !== '_satir').map(b => ({ h: b, v: o => o[b], n: !/değer|darboğazı|Not/.test(b), f: o => isNum(o[b]) ? (o[b] < 2 ? P(o[b], 1) : N(o[b])) : esc(o[b] ?? '—') })), k.firinDuyarlilik ? k.firinDuyarlilik.kayitlar : [], { sheet: 'Firin_Duyarlilik' })}</div>`;
    h += `<div class="sec">Şarj kayıtları</div>`;
    if (fl.length) {
      const g = {}; fl.forEach(o => { g[o['Tarih']] = (g[o['Tarih']] || 0) + (isNum(o['Alan (m²)']) ? o['Alan (m²)'] : 0); }); const ks = Object.keys(g).sort(); const cap = par('Fırın kapasitesi') / 30;
      h += `<div class="card"><h3>Günlük fırın alanı ve doluluk</h3><div class="chart"><canvas id="c_fl"></canvas></div></div><div class="card" style="margin-top:16px">${table('t_fl', BP.SABLONLAR.FIRIN_GUNLUK.kolonlar.map(c => ({ h: c, v: o => o[c], n: /Alan|Adet/.test(c) })), fl, { sheet: 'Firin_Sarj' })}</div>`;
      setTimeout(() => { drawTable('t_fl'); chart('c_fl', { type: 'bar', data: { labels: ks, datasets: [{ label: 'Doluluk', data: ks.map(x => g[x] / cap), backgroundColor: PAL()[0] }] }, options: { plugins: { tooltip: ttP() }, scales: { y: { ticks: { callback: v => P(v, 0) } } } } }); });
    } else h += emptyBox('Günlük şarj kayıtları (Aralık ve sonrası)', 'FIRIN_GUNLUK', 'Kasım değerleri kitapta toplam olarak var ve yukarıda kullanıldı.');
    setTimeout(() => {
      drawTable('t_db'); drawTable('t_fdu');
      const hf = fd.filter(o => /hafta/i.test(F(o, 'Dönem')));
      const tgt = par('Olması gereken fırın doluluğu');
      chart('c_fd', { type: 'bar', data: { labels: hf.map(o => F(o, 'Dönem')), datasets: [{ label: 'Doluluk', data: hf.map(o => F(o, 'Doluluk')), backgroundColor: PAL()[0] }, { type: 'line', label: 'Hedef doluluk', data: hf.map(() => tgt), borderColor: css('--gold'), borderDash: [6, 4], pointRadius: 0 }] },
        options: { plugins: { tooltip: ttP() }, scales: { y: { max: 1.1, ticks: { callback: v => P(v, 0) } } } } });
      const rows = (fg.kayitlar || []);
      chart('c_fg', { type: 'bar', data: { labels: rows.map(o => F(o, 'Ürün grubu')), datasets: [{ label: 'Kalite ÷ m²', data: rows.map(o => F(o, 'Kalite ÷ m²')), backgroundColor: PAL()[2] }] }, options: { plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => `Kalite ÷ m²: ${N(c.parsed.y, 2)} · fırın alanı ${N(F(rows[c.dataIndex], 'Fırın alanı'))} m²` } } } } });
    });
    return h;
  };

  // 8) STOK VE SİPARİŞ
  R.stok = () => {
    const k = K(), us = filtUrun();
    const sip = islem('SIPARIS').filter(o => (!ST.musteri || o['Müşteri'] === ST.musteri) && (!ST.q || String(o['Ürün Kodu']).includes(ST.q)) && inDate(o['Termin'] || o['Sipariş Tarihi']));
    const stok = islem('STOK').filter(o => !ST.q || String(o['Ürün Kodu']).includes(ST.q));
    const sg = k.siparisGrup ? k.siparisGrup.kayitlar.filter(o => !ST.grup || F(o, 'Ürün grubu') === ST.grup) : [];
    const stoga = us.filter(u => u.risk.c === 'b');
    let h = `<div class="kpis">
      ${kpi('Sipariş ihtiyacı (kalıba bağlı)', N(sum(us, u => u.ihtiyac)), '23.11.2026 sipariş eksikleri · termin yok')}
      ${kpi('Kalıba bağlı olmayan açık', '6.935 <small>adet</small>', '65 kod — hesap dışı (Varsayımlar, Sipariş satırı)', { tag: '<span class="rag y">Kapsam dışı</span>' })}
      ${kpi('Kapasite fazlası (hedef plan)', N(sum(sg, o => F(o, 'Kapasite fazlası'))), 'Olması gereken kapasite − ihtiyaç · fazla üretim riski')}
      ${kpi('Stoğa çalışan kalıp', N(stoga.length), stoga.map(u => u.kod + ' ' + u.ad.slice(0, 18)).join(' · ') || '—')}
      ${stok.length ? kpi('Serbest stok', N(sum(stok, o => o['Serbest Stok'])), 'Son sayım ' + esc(stok.map(o => o['Sayım Tarihi']).sort().pop())) : miss('Serbest / siparişe ayrılan stok', 'STOK')}
      ${sip.length ? kpi('Açık sipariş (şablon)', N(sum(sip, o => o['Açık Adet'])), sip.length + ' satır · gecikmiş ' + sip.filter(o => o['Termin'] && o['Termin'] < new Date().toISOString().slice(0, 10) && o['Açık Adet'] > 0).length) : miss('Müşteri / termin bazlı sipariş', 'SIPARIS')}
    </div>
    <div class="grid g2"><div class="card"><h3>Ürün grubu: sipariş ihtiyacı ve aylık kapasite</h3><p class="sub">Lavabo gözleri siparişin katlarını üretebiliyor (fazla üretim / stoğa çalışma riski); asma klozet ve evye kısıtlı.</p><div class="chart"><canvas id="c_sg"></canvas></div></div>
    <div class="card"><h3>Değerlendirme (kitaptan)</h3>${sg.map(o => `<div style="padding:7px 0;border-bottom:1px solid var(--line)"><b>${esc(F(o, 'Ürün grubu'))}</b> — kaç aylık iş: mevcut ${N(F(o, 'Kaç aylık iş — mevcut'), 2)}, hedef ${N(F(o, 'Kaç aylık iş — olması'), 2)}<div class="muted" style="font-size:12px">${esc(F(o, 'Değerlendirme'))}</div></div>`).join('')}</div></div>
    <div class="card" style="margin-top:16px"><h3>Kod bazında sipariş – kapasite – durum</h3><p class="sub">Kırmızı: hedefte de bitmez (ek göz) · Sarı: mevcutla bitmez, hedefte biter · Yeşil: ay içinde biter · Mavi: sipariş yok (stoğa).</p>${table('t_sk', [
      { h: 'Kod', v: u => u.kod, f: u => codeLink(u.kod) }, { h: 'Ürün', v: u => u.ad }, { h: 'Grup', v: u => u.grup }, { h: 'Tezgah', v: u => u.tezgahlar.join(', ') },
      { h: 'Bağlı göz', v: u => F(u.siparis, 'Bağlı göz'), n: 1, sum: 1 }, { h: 'Sipariş', v: u => u.ihtiyac, n: 1, sum: 1, f: u => N(u.ihtiyac) },
      { h: 'Kap. mevcut/ay', v: u => F(u.siparis, 'Aylık kapasite — mevcut'), n: 1, sum: 1, f: u => N(F(u.siparis, 'Aylık kapasite — mevcut')) },
      { h: 'Kap. hedef/ay', v: u => F(u.siparis, 'Aylık kapasite — olması'), n: 1, sum: 1, f: u => N(F(u.siparis, 'Aylık kapasite — olması')) },
      { h: 'Ay (mevcut)', v: u => F(u.siparis, 'Kaç aylık iş — mevcut'), n: 1, f: u => isNum(F(u.siparis, 'Kaç aylık iş — mevcut')) ? N(F(u.siparis, 'Kaç aylık iş — mevcut'), 2) : esc(F(u.siparis, 'Kaç aylık iş — mevcut')) },
      { h: 'Ay (hedef)', v: u => F(u.siparis, 'Kaç aylık iş — olması'), n: 1, f: u => N(F(u.siparis, 'Kaç aylık iş — olması'), 2) },
      { h: 'Ek göz', v: u => F(u.siparis, 'Ek göz'), n: 1, sum: 1 },
      { h: 'Stok', v: u => { const r = stok.filter(o => o['Ürün Kodu'] === u.kod); return r.length ? sum(r, o => o['Adet']) : null; }, n: 1, f: u => { const r = stok.filter(o => o['Ürün Kodu'] === u.kod); return r.length ? N(sum(r, o => o['Adet'])) : '<span class="muted">veri yok</span>'; } },
      { h: 'Durum', v: u => u.risk.t, f: u => ragHtml(u.risk) }
    ], us, { click: u => u.kod, total: 1, sheet: 'Siparis_Kapasite' })}</div>`;
    h += `<div class="sec">Müşteri · termin · stok (şablon verileri)</div>`;
    if (sip.length) {
      const snaps = (DB.anlik && DB.anlik.SIPARIS) || [];
      h += `<div class="card">${snaps.length ? `<div class="note">Son haftalık görüntü: <b>${esc(snaps[snaps.length - 1].dosya)}</b> (${esc(snaps[snaps.length - 1].tarih)}) — yeni ${snaps[snaps.length - 1].ozet.eklenen}, değişen ${snaps[snaps.length - 1].ozet.guncellenen}, kapanan/görünmeyen ${snaps[snaps.length - 1].ozet.kapanan}.</div>` : ''}
      ${table('t_sip', [...BP.SABLONLAR.SIPARIS.kolonlar.map(c => ({ h: c, v: o => o[c], n: /Adet|Edilen/.test(c), sum: /Adet|Edilen/.test(c), f: c === 'Ürün Kodu' ? (o => codeLink(o[c])) : null })),
        { h: 'Termin durumu', v: o => termin(o).t, f: o => ragHtml(termin(o)) }], sip, { click: o => o['Ürün Kodu'], total: 1, sheet: 'Siparisler' })}</div>`;
      setTimeout(() => drawTable('t_sip'));
    } else h += emptyBox('Müşteri ve termin bazlı açık siparişler', 'SIPARIS', 'Kitaptaki sipariş listesinde termin tarihi yok; termin riski bu yüzden hesaplanamıyor.');
    if (stok.length) { h += `<div class="card" style="margin-top:16px"><h3>Yarı mamul ve mamul stok</h3>${table('t_stk', BP.SABLONLAR.STOK.kolonlar.map(c => ({ h: c, v: o => o[c], n: /Adet|Ayrılan|Serbest/.test(c), sum: /Adet|Ayrılan|Serbest/.test(c), f: c === 'Ürün Kodu' ? (o => codeLink(o[c])) : null })), stok, { click: o => o['Ürün Kodu'], total: 1, sheet: 'Stok' })}</div>`; setTimeout(() => drawTable('t_stk')); }
    else h += `<div style="margin-top:12px">${emptyBox('Yarı mamul / mamul / serbest stok', 'STOK', 'Not: Kitapta "süreç içi stok" sayımı da yok (net döküm − 1. pişirime giren = 4.302 hesap farkı).')}</div>`;
    setTimeout(() => {
      drawTable('t_sk');
      chart('c_sg', { type: 'bar', data: { labels: sg.map(o => F(o, 'Ürün grubu')), datasets: [
        { label: 'Sipariş ihtiyacı', data: sg.map(o => F(o, 'Sipariş ihtiyacı')), backgroundColor: PAL()[1] },
        { label: 'Kapasite — mevcut', data: sg.map(o => F(o, 'Aylık kapasite — mevcut')), backgroundColor: PAL()[0] },
        { label: 'Kalite — Aralık tablosu', data: sg.map(o => F(o, 'Aylık kalite — Aralık')), backgroundColor: PAL()[3] },
        { label: 'Kapasite — olması gereken', data: sg.map(o => F(o, 'Aylık kapasite — olması')), backgroundColor: PAL()[2] }] }, options: { plugins: { tooltip: ttN() } } });
    });
    return h;
  };
  function termin(o) {
    const t = o['Termin'], bugun = new Date().toISOString().slice(0, 10);
    if (!t) return { c: 'x', t: 'Termin yok', a: '' };
    if (!(o['Açık Adet'] > 0)) return { c: 'g', t: 'Kapandı', a: '' };
    if (t < bugun) return { c: 'r', t: 'Gecikti', a: 'Termin geçmiş, açık miktar var' };
    const g = (new Date(t) - new Date(bugun)) / 864e5; if (g <= 14) return { c: 'y', t: 'Yaklaşıyor', a: g + ' gün' };
    return { c: 'g', t: 'Süre var', a: g + ' gün' };
  }

  // 9) MALZEME VE MALİYET
  R.maliyet = () => {
    const us = filtUrun(), mz = islem('MALZEME'), ml = islem('MALIYET'), sc = ST.sc;
    let h = `<div class="kpis">
      ${mz.length ? kpi('Reçete satırı', N(mz.length), new Set(mz.map(o => o['Ürün Kodu'])).size + ' ürün') : miss('Malzeme / ambalaj reçetesi', 'MALZEME')}
      ${ml.length ? kpi('Maliyet kaydı', N(ml.length), new Set(ml.map(o => o['Ürün Kodu'])).size + ' ürün') : miss('Ürün maliyetleri', 'MALIYET')}
      ${kpi('Sipariş için fırın alanı ihtiyacı', N(sum(us, u => F((u.satirlar.mevcut || [])[0], 'Sipariş planı — fırın alanı'))) + ' <small>m²</small>', 'Mevcut verimlilikle siparişlerin fırın alanı (kaynak tüketimi, kitaptan)')}
      ${kpi('Birim fırın alanı kapsaması', us.filter(u => isNum((um(u, sc) || {}).birimAlan)).length + ' / ' + us.length, 'm²/adet · 1660 varsayım, 1418 teyit')}
    </div>`;
    if (mz.length) {
      const rows = mz.filter(o => !ST.q || String(o['Ürün Kodu']).includes(ST.q)).map(o => { const u = UMAP[o['Ürün Kodu']]; const ih = u ? u.ihtiyac : null; const need = isNum(ih) && isNum(o['Ürün Başına Miktar']) ? ih * o['Ürün Başına Miktar'] : null; return { ...o, _ihtiyac: need, _eksik: isNum(need) && isNum(o['Mevcut Stok']) ? Math.max(0, need - o['Mevcut Stok']) : null }; });
      h += `<div class="card"><h3>Malzeme ihtiyaç planı (sipariş ihtiyacına göre)</h3><p class="sub">İhtiyaç = ürün sipariş ihtiyacı × ürün başına miktar · Eksik = ihtiyaç − mevcut stok.</p>${table('t_mz', [...BP.SABLONLAR.MALZEME.kolonlar.map(c => ({ h: c, v: o => o[c], n: /Miktar|Stok/.test(c), f: c === 'Ürün Kodu' ? (o => codeLink(o[c])) : null })),
        { h: 'İhtiyaç', v: o => o._ihtiyac, n: 1, sum: 1, d: 1 }, { h: 'Eksik', v: o => o._eksik, n: 1, sum: 1, f: o => o._eksik > 0 ? `<span class="rag r">${N(o._eksik, 1)}</span>` : N(o._eksik, 1) }], rows, { click: o => o['Ürün Kodu'], sheet: 'Malzeme_Ihtiyac' })}</div>`;
      setTimeout(() => drawTable('t_mz'));
    } else h += emptyBox('Malzeme ihtiyaçları, ambalaj reçeteleri ve eksikler', 'MALZEME');
    h += '<div style="height:16px"></div>';
    if (ml.length) {
      const last = {}; ml.forEach(o => { const kk = o['Ürün Kodu'] + '|' + o['Maliyet Kalemi']; if (!last[kk] || String(o['Geçerlilik Tarihi']) > String(last[kk]['Geçerlilik Tarihi'])) last[kk] = o; });
      const byU = {}; Object.values(last).forEach(o => { byU[o['Ürün Kodu']] = byU[o['Ürün Kodu']] || { kod: o['Ürün Kodu'], pb: o['Para Birimi'], top: 0, kal: {} }; byU[o['Ürün Kodu']].top += isNum(o['Birim Maliyet']) ? o['Birim Maliyet'] : 0; byU[o['Ürün Kodu']].kal[o['Maliyet Kalemi']] = o['Birim Maliyet']; });
      const rows = Object.values(byU).map(r => { const u = UMAP[r.kod]; const m = u ? um(u, sc) : null; return { ...r, ad: u ? u.ad : '', brutMal: m && m.topV ? r.top / m.topV : null }; });
      h += `<div class="card"><h3>Ürün maliyetleri (son geçerli)</h3><p class="sub">Fire düzeltilmiş maliyet = birim maliyet ÷ toplam verimlilik (${SCK[sc]}) — kaliteye ulaşan her ürün için dökülmesi gereken ortalama brüt payı. Tahmini.</p>${table('t_ml', [
        { h: 'Kod', v: r => r.kod, f: r => codeLink(r.kod) }, { h: 'Ürün', v: r => r.ad }, { h: 'Birim maliyet', v: r => r.top, n: 1, f: r => N(r.top, 2) + ' ' + esc(r.pb || '') },
        { h: 'Fire düzeltilmiş (tahmini)', v: r => r.brutMal, n: 1, f: r => N(r.brutMal, 2) }, { h: 'Kalemler', v: r => Object.entries(r.kal).map(([a, b]) => a + ': ' + N(b, 2)).join(' · ') }], rows, { click: r => r.kod, sheet: 'Maliyet' })}</div>`;
      setTimeout(() => drawTable('t_ml'));
    } else h += emptyBox('Ürün maliyetleri', 'MALIYET', 'Kitapta fiyat / kârlılık verisi yok; karşılaştırmalar adet bazındadır (Varsayımlar). Maliyet uydurulmadı.');
    return h;
  };

  // 10) SEVKİYAT
  R.sevk = () => {
    const sv = islem('SEVKIYAT').filter(o => inDate(o['Sevk Tarihi']) && (!ST.musteri || o['Müşteri'] === ST.musteri) && (!ST.q || String(o['Ürün Kodu']).includes(ST.q)));
    if (!sv.length) return `<div class="kpis">${miss('Sevkiyat', 'SEVKIYAT')}</div>${emptyBox('Müşteri, ülke, ürün, termin ve sevkiyat performansı', 'SEVKIYAT', 'Depodaki şifreli <a href="../sevk/" target="_blank">Sevkiyat Paneli</a> verisi bu panele bağlanmadı: kaynak Excel ya da şifre paylaşılırsa aynı şablonla içeri alınır.')}`;
    const zam = sv.filter(o => o['Termin']); const ok = zam.filter(o => o['Sevk Tarihi'] <= o['Termin']).length;
    const by = f => { const g = {}; sv.forEach(o => { const kk = f(o) || '—'; g[kk] = (g[kk] || 0) + (isNum(o['Adet']) ? o['Adet'] : 0); }); return Object.entries(g).sort((a, b) => b[1] - a[1]); };
    const mus = by(o => o['Müşteri']).slice(0, 12), ulk = by(o => o['Ülke']).slice(0, 12), ay = by(o => (o['Sevk Tarihi'] || '').slice(0, 7)).sort((a, b) => a[0].localeCompare(b[0]));
    setTimeout(() => {
      drawTable('t_sv');
      chart('c_sm', { type: 'bar', data: { labels: mus.map(x => x[0]), datasets: [{ label: 'Adet', data: mus.map(x => x[1]), backgroundColor: PAL()[0] }] }, options: { indexAxis: 'y', plugins: { legend: { display: false } } } });
      chart('c_su', { type: 'bar', data: { labels: ulk.map(x => x[0]), datasets: [{ label: 'Adet', data: ulk.map(x => x[1]), backgroundColor: PAL()[2] }] }, options: { indexAxis: 'y', plugins: { legend: { display: false } } } });
      chart('c_sa', { type: 'line', data: { labels: ay.map(x => x[0]), datasets: [{ label: 'Aylık sevk', data: ay.map(x => x[1]), borderColor: PAL()[0], backgroundColor: PAL()[0] }] } });
    });
    return `<div class="kpis">${kpi('Sevk edilen', N(sum(sv, o => o['Adet'])), sv.length + ' satır')}${kpi('Müşteri', N(new Set(sv.map(o => o['Müşteri'])).size), '')}${kpi('Ülke', N(new Set(sv.map(o => o['Ülke'])).size), '')}${kpi('Zamanında sevk', zam.length ? P(ok / zam.length, 0) : '—', zam.length + ' terminli satır')}</div>
      <div class="grid g3"><div class="card"><h3>Müşteri</h3><div class="chart"><canvas id="c_sm"></canvas></div></div><div class="card"><h3>Ülke</h3><div class="chart"><canvas id="c_su"></canvas></div></div><div class="card"><h3>Aylık</h3><div class="chart"><canvas id="c_sa"></canvas></div></div></div>
      <div class="card" style="margin-top:16px">${table('t_sv', BP.SABLONLAR.SEVKIYAT.kolonlar.map(c => ({ h: c, v: o => o[c], n: c === 'Adet', sum: c === 'Adet', f: c === 'Ürün Kodu' ? (o => codeLink(o[c])) : null })), sv, { click: o => o['Ürün Kodu'], total: 1, sheet: 'Sevkiyat' })}</div>`;
  };

  // 11) RİSKLER VE AKSİYONLAR
  R.aksiyon = () => {
    const k = K(), us = filtUrun();
    const kh = k.kayipHaritasi ? k.kayipHaritasi.kayitlar : [];
    const rk = us.map(u => ({ u, r: riskler(u) })).filter(x => x.r.length).sort((a, b) => b.r.filter(z => z.c === 'r').length - a.r.filter(z => z.c === 'r').length || (b.u.ihtiyac || 0) - (a.u.ihtiyac || 0));
    setTimeout(() => {
      drawTable('t_ak'); drawTable('t_rk');
      const cols = ['Mevcut', 'Mantıklı iyileşme', 'Olması gereken'];
      chart('c_kh', { type: 'bar', data: { labels: kh.map(o => norm(F(o, 'Adım')).slice(0, 46)), datasets: cols.map((c, i) => ({ label: c, data: kh.map(o => F(o, c)), backgroundColor: PAL()[i] })) }, options: { indexAxis: 'y', plugins: { tooltip: ttN() } } });
      const kb = k.kazancKoprusu ? k.kazancKoprusu.kayitlar : [];
      chart('c_kb', { type: 'bar', data: { labels: kb.map(o => norm(F(o, 'Adım')).slice(0, 40)), datasets: [{ label: 'Fabrika kalitesi (adet/ay)', data: kb.map(o => F(o, 'Fabrika kalite')), backgroundColor: kb.map((o, i) => i === 0 ? PAL()[0] : (F(o, 'Kazanç') < 0 ? css('--crit') : PAL()[2])) },
        { type: 'line', label: 'Aralık hedefi', data: kb.map(() => DB.hedefler.netDepoAy), borderColor: css('--gold'), borderDash: [6, 4], pointRadius: 0 }] }, options: { plugins: { tooltip: { callbacks: { label: c => c.datasetIndex ? 'Hedef ' + N(c.parsed.y) : `${N(c.parsed.y)} adet/ay · kazanç ${N(F(kb[c.dataIndex], 'Kazanç'))}` } } } } });
    });
    return `<div class="grid g2"><div class="card"><h3>Kayıp haritası — makine kapasitesinden kaliteye</h3><p class="sub">Adet / ay. Kapasitenin nerede kaybedildiği.</p><div class="chart tall"><canvas id="c_kh"></canvas></div></div>
      <div class="card"><h3>Kazanç köprüsü — fabrika kalitesi</h3><p class="sub">Fırın ve sırlama sınırıyla. Kırmızı: kaliteyi düşüren adım.</p><div class="chart tall"><canvas id="c_kb"></canvas></div></div></div>
      <div class="card" style="margin-top:16px"><h3>Aksiyon planı (kitaptan — öneri, karar yönetimde)</h3>${table('t_ak', (k.aksiyonlar ? k.aksiyonlar.baslik : []).filter(b => b !== '_satir').map(b => ({ h: b, v: o => o[b], n: /^#$/.test(b), f: o => isNum(o[b]) ? (o[b] < 1.5 && o[b] > 0 ? P(o[b], 1) : N(o[b])) : esc(o[b] ?? '—') })), k.aksiyonlar ? k.aksiyonlar.kayitlar : [], { sheet: 'Aksiyonlar' })}</div>
      <div class="card" style="margin-top:16px"><h3>Ürün bazında riskler</h3><p class="sub">Her risk kaynağıyla birlikte; satıra tıklayınca ürün detayı.</p>${table('t_rk', [
        { h: 'Kod', v: x => x.u.kod, f: x => codeLink(x.u.kod) }, { h: 'Ürün', v: x => x.u.ad }, { h: 'Sipariş', v: x => x.u.ihtiyac, n: 1, f: x => N(x.u.ihtiyac) },
        { h: 'Seviye', v: x => x.r.some(z => z.c === 'r') ? 'Kırmızı' : x.r.some(z => z.c === 'y') ? 'Sarı' : 'Bilgi', f: x => ragHtml(x.r.some(z => z.c === 'r') ? { c: 'r', t: 'Kırmızı', a: '' } : x.r.some(z => z.c === 'y') ? { c: 'y', t: 'Sarı', a: '' } : { c: 'b', t: 'Bilgi', a: '' }) },
        { h: 'Riskler', v: x => x.r.map(z => z.t).join(' · '), f: x => x.r.map(z => `<div><span class="rag ${z.c}" style="margin-right:4px"></span>${esc(z.t)}</div>`).join('') }
      ], rk, { click: x => x.u.kod, sheet: 'Urun_Riskleri' })}</div>`;
  };
  function riskler(u) {
    const k = K(), r = [], m = um(u, 'mevcut') || {}, t = um(u, 'hedef') || {};
    if (u.risk.c === 'r') r.push({ c: 'r', t: `Sipariş (${N(u.ihtiyac)}) hedef verimlilikte de ay içinde bitmiyor — ${N(F(u.siparis, 'Ek göz'))} ek göz gerekli`, src: 'Sipariş ve Kapasite' });
    if (u.risk.c === 'y') r.push({ c: 'y', t: `Mevcut verimlilikle sipariş ${N(F(u.siparis, 'Kaç aylık iş — mevcut'), 1)} ayda biter; hedef verimlilik gerekli`, src: 'Sipariş ve Kapasite' });
    if (u.risk.c === 'b') r.push({ c: 'b', t: 'Sipariş yok, göz bağlı — stoğa çalışan kalıp; göz siparişli koda aktarılabilir', src: 'Sipariş ve Kapasite' });
    if (isNum(m.firinV) && isNum(t.firinV) && m.firinV < .8 * t.firinV) r.push({ c: m.firinV < .6 * t.firinV ? 'r' : 'y', t: `Fırın verimliliği ${P(m.firinV)} — hedef ${P(t.firinV)}`, src: 'Hesap (mevcut / hedef)' });
    if (isNum(m.ymFire) && isNum(t.ymFire) && m.ymFire > t.ymFire * 1.5 && m.ymFire > .15) r.push({ c: m.ymFire > .3 ? 'r' : 'y', t: `Yarı mamul firesi ${P(m.ymFire)} — hedef ${P(t.ymFire)}`, src: 'Hesap (mevcut / hedef)' });
    (u.tezgahlar || []).forEach(tz => { const o = k.tezgahKapasite && k.tezgahKapasite.kayitlar.find(x => F(x, 'Tezgah') === tz); const v = o && F(o, 'MEVCUT | Tezgah verimliliği'); if (isNum(v) && v < .7) r.push({ c: 'y', t: `${tz} döküm hızı hedef cycle'ın ${P(v, 0)}'i`, src: 'Tezgah Kapasitesi' }); });
    if (['1689', '1690', '1660', '1702', '1703', '1694'].includes(u.kod)) r.push({ c: 'y', t: 'Kod HEDEFLER listesinde yok — hedef oranlar grup ortalaması / planlama dosyası (varsayım)', src: 'Veri ve Varsayımlar' });
    if (u.kod === '1416') r.push({ c: 'r', t: '1. pişirim kalite oranı haftalık %26,3 → %18,9 → %11,3 düşüyor; nedeni kayıtlardan doğrulanamadı', src: 'Veri ve Varsayımlar' });
    if (['1660', '1418'].includes(u.kod)) r.push({ c: 'y', t: 'Birim fırın alanı teyit gerekli (1660 varsayım, 1418 liste/föy farkı)', src: 'Veri ve Varsayımlar' });
    if (u.kat.durum === 'bulunamadi') r.push({ c: 'x', t: 'Resmi sitede ürün doğrulanamadı (teknik bilgi yok)', src: 'Katalog' });
    if (u.kat.durum === 'kontrol') r.push({ c: 'y', t: 'Site eşleşmesi kontrol gerekli: ' + (u.kat.kontrolNotu || ''), src: 'Katalog' });
    return r;
  }
  function aksiyonlarFor(u) {
    const k = K(); const a = k.aksiyonlar ? k.aksiyonlar.kayitlar : [];
    const keys = [u.kod, ...u.tezgahlar, u.grup === 'ASMA KLOZET' ? 'klozet' : u.grup === 'EVYE' ? 'evye' : u.grup].map(low);
    return a.filter(o => { const t = low([F(o, 'Aksiyon'), F(o, 'Makine / bölüm'), F(o, 'Dayanak')].join(' ')); return keys.some(x => x && t.includes(x)); });
  }

  // 12) VERİ YÖNETİMİ
  R.veri = () => {
    const kit = Object.keys(DB.kitaplar || {});
    const say = t => islem(t).length;
    return `<div class="grid g2"><div class="card"><h3>Excel yükle</h3><p class="sub">Birden fazla dosya seçebilirsiniz. Tanıma: <b>Makine Kapasitesi ve Verimlilik kitabı</b> (sayfa adlarıyla) ve <b>şablon sayfaları</b> (sayfa adı veya başlıklarla). Mevcut veriler silinmez: aynı anahtar güncellenir, yeni kayıt eklenir, her işlem değişiklik kaydına yazılır.</p>
        <div class="drop" id="drop" onclick="document.getElementById('fin').click()">⇪ Excel dosyalarını buraya sürükleyin ya da tıklayın<br><small>.xlsx · .xlsm · .xls · .csv — dosyalar bu bilgisayarda işlenir, hiçbir yere gönderilmez</small></div>
        <input type="file" id="fin" multiple accept=".xlsx,.xlsm,.xls,.csv" style="display:none" onchange="APP.files(this.files)">
        <div class="log" id="ulog" style="margin-top:10px">${esc((DB._sonLog || 'Henüz yükleme yapılmadı.'))}</div></div>
      <div class="card"><h3>Şablonlar ve yedek</h3><p class="sub">Şablon dosyası her veri türü için ayrı sayfa ve açıklama içerir. Doldurup aynen yükleyin.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn gold" onclick="APP.sablon()">⬇ Veri şablonlarını indir (.xlsx)</button><button class="btn" onclick="APP.exportAll()">⬇ Tüm veriyi Excel'e aktar</button>
        <button class="btn" onclick="APP.backup()">⬇ Veritabanı yedeği (.json)</button><button class="btn" onclick="document.getElementById('jin').click()">⇪ Yedekten geri yükle</button>
        <input type="file" id="jin" accept=".json" style="display:none" onchange="APP.restore(this.files[0])"><button class="btn" onclick="APP.reset()">↺ Gömülü veriye dön</button></div>
        <table style="margin-top:12px"><tr><th>Veri türü (şablon sayfası)</th><th class="n">Kayıt</th></tr>${Object.keys(BP.SABLONLAR).map(t => `<tr><td>${esc(BP.SABLONLAR[t].ad)} <span class="muted">(${t})</span></td><td class="n">${say(t) ? N(say(t)) : '<span class="muted">veri yok</span>'}</td></tr>`).join('')}</table></div></div>
      <div class="grid g2" style="margin-top:16px"><div class="card"><h3>Hedefler</h3><p class="sub">Panelin plan-fiili göstergeleri bu değerlere göre hesaplanır.</p>
        <div class="filters"><label>Hedef — mevcut duruma göre (adet/ay)<input type="number" id="h_nd" value="${DB.hedefler.netDepoAy ?? ''}"></label><label>İyileştirilmiş hedef (adet/ay)<input type="number" id="h_ur" value="${DB.hedefler.uretimAy ?? ''}"></label><label>İyileştirilmiş hedef notu<input id="h_un" value="${esc(DB.hedefler.uretimNot || '')}"></label><button class="btn gold" style="align-self:flex-end" onclick="APP.hedefKaydet()">Kaydet</button></div></div>
      <div class="card"><h3>Dönem kitapları</h3><p class="sub">Her ay yeni kitap yüklendiğinde ayrı dönem olarak saklanır; aynı dönem tekrar gelirse güncellenir.</p>
        ${kit.map(x => `<div style="display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--line)"><b>${esc(x)}</b><span class="muted" style="font-size:12px">${esc(DB.kitaplar[x].dosya)}</span><span style="margin-left:auto"></span>${x === DB.aktifKitap ? '<span class="rag g">Aktif</span>' : `<button class="btn sm" onclick="APP.aktif('${esc(x)}')">Aktif yap</button>`}</div>`).join('')}</div></div>
      <div class="card" style="margin-top:16px"><h3>Değişiklik kaydı</h3>${table('t_log', [{ h: 'Zaman', v: o => o.zaman }, { h: 'İşlem', v: o => o.islem }, { h: 'Tür', v: o => o.tip ? (BP.SABLONLAR[o.tip] ? BP.SABLONLAR[o.tip].ad : o.tip) : '' }, { h: 'Dosya', v: o => o.dosya || '' }, { h: 'Eklenen', v: o => o.eklenen, n: 1 }, { h: 'Güncellenen', v: o => o.guncellenen, n: 1 }, { h: 'Aynı', v: o => o.ayni, n: 1 }, { h: 'Dosya içi mükerrer', v: o => o.mukerrerDosyaIci, n: 1 }, { h: 'Kapanan', v: o => o.kapanan, n: 1 }], (DB.kayit || []).slice().reverse(), { sheet: 'Degisiklik_Kaydi' })}</div>`;
  };

  // 13) VERİ DOĞRULAMA
  R.dogrulama = () => {
    const d = BP.dogrula(DB, KAT);
    const c = s => d.filter(x => x.durum === s).length;
    setTimeout(() => drawTable('t_dg'));
    return `<div class="kpis">${kpi('Kontrol', N(d.length), 'Reader ' + d.filter(x => x.asama === 'Reader').length + ' · Approver ' + d.filter(x => x.asama === 'Approver').length)}${kpi('Geçti', N(c('OK')), '', { tag: '<span class="rag g">OK</span>' })}${kpi('Hata', N(c('HATA')), '', { tag: '<span class="rag r">HATA</span>' })}${kpi('Uyarı', N(c('UYARI')), '', { tag: '<span class="rag y">UYARI</span>' })}${kpi('Bilgi / eksik', N(c('BİLGİ') + c('EKSİK')), '')}</div>
      <div class="note"><b>Reader</b> (1. aşama): her kaydı okur — ürün kodu formatı, mükerrer satır, boş hücre (sıfır kabul edilmez), sayfa-senaryo uyumu. <b>Approver</b> (2. aşama): toplamları ve sayfalar arası tutarlılığı bağımsız yeniden hesaplar; verimlilikte 1. pişirim brüt esasını kontrol eder. Kontroller her açılışta ve her yüklemede yeniden çalışır.</div>
      <div class="card">${table('t_dg', [{ h: 'Aşama', v: x => x.asama }, { h: 'Kontrol', v: x => x.kontrol }, { h: 'Beklenen', v: x => x.beklenen, n: 1, f: x => isNum(x.beklenen) ? N(x.beklenen, Number.isInteger(x.beklenen) ? 0 : Math.abs(x.beklenen) < 2 ? 4 : 0) : esc(x.beklenen ?? '—') }, { h: 'Bulunan', v: x => x.bulunan, n: 1, f: x => isNum(x.bulunan) ? N(x.bulunan, Number.isInteger(x.bulunan) ? 0 : Math.abs(x.bulunan) < 2 ? 4 : 0) : esc(x.bulunan ?? '—') },
        { h: 'Durum', v: x => x.durum, f: x => `<span class="rag ${{ OK: 'g', HATA: 'r', UYARI: 'y', 'BİLGİ': 'b', 'EKSİK': 'x' }[x.durum]}">${x.durum}</span>` }, { h: 'Açıklama', v: x => x.aciklama }], d, { sheet: 'Dogrulama' })}</div>`;
  };

  // 14) EKSİK VERİ
  R.eksik = () => {
    const k = K(); const rows = [];
    Object.keys(BP.SABLONLAR).forEach(t => { if (!islem(t).length) rows.push({ tur: 'Veri seti', konu: BP.SABLONLAR[t].ad, detay: 'Projede kaynak dosya yok — şablon ' + t, etki: modEtki[t] || '' }); });
    URUN.forEach(u => { const a = u.kat; if (a.durum === 'bulunamadi') rows.push({ tur: 'Web / katalog', konu: u.kod + ' ' + u.ad, detay: 'Resmi BOCCHI sitelerinde model kodu bulunamadı (özel/OEM ürün olabilir). Görsel, ölçü, teknik çizim yok.', etki: 'Ürün kataloğu, ürün detay', kod: u.kod });
      else if (a.durum === 'baglanti') rows.push({ tur: 'Web / katalog', konu: u.kod + ' ' + u.ad, detay: 'Avrupa/Türkiye sayfası bulundu ama otomatik okunamadı: görsel, ölçü ve teknik çizim doğrulanamadı. Bağlantı: ' + (a.kaynaklar[0] || {}).url, etki: 'Ürün detay', kod: u.kod });
      else if (a.durum === 'kontrol') rows.push({ tur: 'Web / katalog', konu: u.kod + ' ' + u.ad, detay: a.kontrolNotu, etki: 'Eşleştirme teyidi', kod: u.kod });
      else if (!a.pdfTeknik && !a.teknikResimGorsel) rows.push({ tur: 'Web / katalog', konu: u.kod + ' ' + u.ad, detay: 'Ürün doğrulandı; sitede teknik çizim PDF/görseli yok (yalnız teknik föy).', etki: 'Teknik çizim', kod: u.kod }); });
    (k.varsayimlar || []).filter(v => /teyit/i.test(v.kural + ' ' + v.kaynak)).forEach(v => rows.push({ tur: 'Teyit gereken (kitap)', konu: v.konu, detay: (v.kaynak || v.kural).slice(0, 400), etki: 'Hesap dayanağı' }));
    rows.push({ tur: 'Veri alanı', konu: 'Sipariş terminleri', detay: '23.11.2026 sipariş eksikleri listesinde termin tarihi yok.', etki: 'Termin riski hesaplanamıyor' });
    rows.push({ tur: 'Veri alanı', konu: 'Duruş nedenleri / kök neden', detay: 'Duruş nedeni kaydı yok; hata sınıfı var, kök neden yok.', etki: 'Döküm hızı ve fire nedenleri' });
    rows.push({ tur: 'Veri alanı', konu: 'Süreç içi stok sayımı', detay: 'Net döküm − 1. pişirime giren = 4.302 adet ayrıştırılamıyor.', etki: 'Gizli fire, stok' });
    setTimeout(() => drawTable('t_ek'));
    return `<div class="note">Bu liste otomatik oluşur: veri geldikçe satırlar kendiliğinden kalkar. Eksik veriler sıfır kabul edilmedi; ilgili göstergeler "veri bekleniyor" olarak işaretlendi.</div><div class="card">${table('t_ek', [{ h: 'Tür', v: x => x.tur }, { h: 'Konu', v: x => x.konu, f: x => x.kod ? `${codeLink(x.kod)} ${esc(x.konu.slice(5))}` : esc(x.konu) }, { h: 'Ayrıntı', v: x => x.detay }, { h: 'Etkilenen', v: x => x.etki }], rows, { sheet: 'Eksik_Veri' })}</div>`;
  };
  const modEtki = { GUNLUK_URETIM: 'Üretim Takibi (günlük/haftalık/aylık/yıllık)', SIPARIS: 'Stok ve Sipariş, termin riski', STOK: 'Stok, serbest stok, ürün detay', SEVKIYAT: 'Sevkiyat Yönetimi', KALIP: 'Kalıp ömrü, değişim ihtiyacı', PERSONEL: 'Kapasite ve Personel', FIRIN_GUNLUK: 'Fırın günlük doluluk', KALITE_FIRE: 'Hata Pareto, gizli fire', MALIYET: 'Maliyet', MALZEME: 'Malzeme ihtiyacı, ambalaj' };

  // 15) VARSAYIMLAR
  R.varsayim = () => {
    const k = K(); setTimeout(() => { drawTable('t_vs'); drawTable('t_pr'); drawTable('t_kf'); drawTable('t_ky'); });
    return `<div class="card"><h3>Kaynaklar, hesap kuralları, varsayımlar ve teyit gerekenler</h3><p class="sub">Kitabın "Veri ve Varsayımlar" sayfası — panel bu kuralları değiştirmeden kullanır.</p>${table('t_vs', [{ h: 'Bölüm', v: o => o.bolum }, { h: 'Konu', v: o => o.konu }, { h: 'Kullanılan değer / kural', v: o => o.kural }, { h: 'Kaynak · not', v: o => o.kaynak }], k.varsayimlar || [], { sheet: 'Varsayimlar' })}</div>
      <div class="grid g2" style="margin-top:16px"><div class="card"><h3>Genel parametreler (Esaslar)</h3>${table('t_pr', [{ h: 'Parametre', v: o => o.ad }, { h: 'Değer', v: o => o.deger, n: 1, f: o => N(o.deger, isNum(o.deger) && o.deger < 2 ? 2 : 1) }, { h: 'Kaynak', v: o => o.kaynak }], k.parametreler || [], { sheet: 'Parametreler' })}</div>
      <div class="card"><h3>Kasım fiili (01–24.11.2026)</h3>${table('t_kf', [{ h: 'Kalem', v: o => o.kalem }, { h: 'Değer', v: o => o.deger, n: 1, f: o => N(o.deger) }, { h: 'Kaynak', v: o => o.kaynak }], k.kasimFiili || [], { sheet: 'Kasim_Fiili' })}</div></div>
      <div class="card" style="margin-top:16px"><h3>Yüklenen kaynak dosyalar</h3>${table('t_ky', [{ h: 'Dosya', v: o => o.dosya }, { h: 'Zaman', v: o => o.zaman }, { h: 'Sayfa', v: o => o.sayfalar, n: 1 }, { h: 'Tanınan', v: o => (o.tanınan || []).join(', ') }], DB.kaynaklar || [], { sheet: 'Kaynaklar' })}
      <p class="sub" style="margin-top:8px">Katalog yöntemi: ${esc(KAT.yontem || '')} (${esc(KAT.olusturma || '')})</p></div>`;
  };

  // 16) KILAVUZ
  R.kilavuz = () => window.KILAVUZ_HTML || '<div class="empty">Kılavuz yüklenemedi.</div>';

  // ---------- ÜRÜN DETAY EKRANI ----------
  function detay(kod) {
    const u = UMAP[kod];
    if (!u) { alertBox('Ürün kodu bulunamadı: ' + kod); return; }
    const a = u.kat, k = K();
    const ms = ['mevcut', 'iyilestirme', 'hedef'].map(s => [s, um(u, s)]);
    const rk = riskler(u), ak = aksiyonlarFor(u);
    const stok = islem('STOK').filter(o => o['Ürün Kodu'] === kod), sip = islem('SIPARIS').filter(o => o['Ürün Kodu'] === kod), sev = islem('SEVKIYAT').filter(o => o['Ürün Kodu'] === kod), ml = islem('MALIYET').filter(o => o['Ürün Kodu'] === kod), kal = islem('KALIP').filter(o => o['Ürün Kodu'] === kod), gu = islem('GUNLUK_URETIM').filter(o => o['Ürün Kodu'] === kod);
    const tzRows = u.tezgahlar.map(t => k.tezgahKapasite && k.tezgahKapasite.kayitlar.find(o => F(o, 'Tezgah') === t)).filter(Boolean);
    const imgs = [a.gorsel, ...(a.galeri || [])].filter(Boolean);
    const dimTxt = o => o ? `U ${esc(o.length || '—')} · G ${esc(o.width || '—')} · Y ${esc(o.height || '—')}` : '—';
    const mrow = (l, f, d) => `<tr><td>${l}</td>${ms.map(([s, m]) => `<td class="n">${m ? f(m) : '—'}</td>`).join('')}</tr>`;
    const box = $('#mbox');
    box.innerHTML = `<div class="mhd"><div class="c">${kod}</div><div class="n">${esc(u.ad)}<small>${esc(u.grup)} · Tezgah: ${esc(u.tezgahlar.join(', '))} · ${a.siteAdi ? 'Sitede: ' + esc(a.siteAdi) : 'Sitede bulunamadı'}</small></div><span style="margin-left:auto"></span>${ragHtml(u.risk)} ${katBadge(a.durum)}
      <button class="btn sm noprint" onclick="window.print()">⎙ Yazdır</button><button class="btn sm noprint" onclick="APP.close()">✕</button></div>
      <div class="mbd"><div class="grid g2">
      <div><div class="tabs noprint"><button class="on" id="tb_f" onclick="APP.mtab('f')">Ürün fotoğrafı</button><button id="tb_t" onclick="APP.mtab('t')">Teknik çizim</button></div>
        <div class="media" id="m_f">${imgs.length ? `<img id="m_img" src="${esc(imgs[0])}" onclick="APP.zoom(this.src)" onerror="this.outerHTML='<div class=ph>Görsel yüklenemedi (internet bağlantısı gerekli)</div>'">` : `<div class="ph">${a.durum === 'bulunamadi' ? 'Bu kod resmi BOCCHI sitelerinde bulunamadı.<br>Kaynaksız görsel üretilmedi.' : 'Ürün sayfası bulundu ancak görsel otomatik doğrulanamadı.<br>Kaynak bağlantısından bakılabilir.'}</div>`}</div>
        <div class="media" id="m_t" style="display:none">${a.teknikResimGorsel ? `<img src="${esc(a.teknikResimGorsel)}" onclick="APP.zoom(this.src)">` : a.pdfTeknik ? `<iframe src="${esc(a.pdfTeknik)}" title="Teknik çizim"></iframe>` : `<div class="ph">Resmi teknik çizim bulunamadı.${a.pdfSpec ? '<br>Teknik föy (ölçülü) PDF’i aşağıda.' : ''}</div>`}</div>
        ${imgs.length > 1 ? `<div class="thumbs noprint">${imgs.map((s, i) => `<img src="${esc(s)}" class="${i ? '' : 'on'}" onclick="APP.thumb(this)" onerror="this.remove()">`).join('')}</div>` : ''}
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px" class="noprint">
          ${a.teknikResimGorsel ? `<a class="btn sm" href="${esc(a.teknikResimGorsel)}" target="_blank" download>⬇ ${esc(a.teknikResimTuru || 'Teknik resim')}</a>` : ''}
          ${a.pdfTeknik ? `<a class="btn sm" href="${esc(a.pdfTeknik)}" target="_blank" download>⬇ Teknik çizim PDF</a>` : ''}
          ${a.pdfSpec ? `<a class="btn sm" href="${esc(a.pdfSpec)}" target="_blank">⬇ Teknik föy PDF</a>` : ''}
          ${a.pdfMontaj ? `<a class="btn sm" href="${esc(a.pdfMontaj)}" target="_blank">⬇ Montaj kılavuzu</a>` : ''}
          ${a.cad ? `<a class="btn sm" href="${esc(a.cad)}" target="_blank">⬇ CAD (DWG)</a>` : ''}
          ${(a.kaynaklar || []).map(x => { const c = (x.url.match(/(\d{4}-\d{3}-\d{4})/) || [])[1]; return `<a class="btn sm" href="${esc(x.url)}" target="_blank" rel="noopener" title="${esc(x.baslik || '')}">↗ ${esc(x.site)}${c ? ' · ' + c : ''}</a>`; }).join('')}</div>
        <div class="card" style="margin-top:12px"><h3>Teknik özellikler</h3><div class="kv">
          <div>Üretim kodu / adı</div><div>${kod} · ${esc(u.ad)}</div><div>Site kodu / adı</div><div>${esc(a.siteKodu || '—')} · ${esc(a.siteAdi || '—')}</div>
          <div>Ürün grubu · kategori</div><div>${esc(u.grup)}${a.kategori ? ' · ' + esc(a.kategori) : ''}</div>
          <div>Dış ölçü</div><div>${dimTxt(a.olcuDis)}</div><div>İç ölçü</div><div>${dimTxt(a.olcuIc)}</div>
          <div>Ağırlık</div><div>${esc(a.agirlik || '—')}</div><div>Montaj tipi</div><div>${esc(a.montaj || '—')}</div>
          <div>Göz · batarya · dolap</div><div>${esc([a.gozSayisi, a.batarya, a.dolap].filter(Boolean).join(' · ') || '—')}</div>
          <div>Renk seçenekleri</div><div>${(a.renkler || []).map(r => `<span class="pill">${esc(r)}</span>`).join('') || '—'}${a.renkKodlari ? `<div class="muted" style="font-size:11px;margin-top:4px">Varyant kodları: ${esc(a.renkKodlari.join(', '))}</div>` : ''}</div>
          <div>Özellikler</div><div>${(a.ozellikler || []).map(x => '• ' + esc(x)).join('<br>') || '—'}</div>
          <div>Eşleştirme notu</div><div>${esc(a.kontrolNotu || a.eslesmeNotu || (a.durum === 'dogrulandi' ? 'Model kodu ve ölçü/ad uyumlu.' : '—'))}</div>
          <div>Kaynak</div><div>${a.detayKaynak ? `<a href="${esc(a.detayKaynak)}" target="_blank">${esc(a.detayKaynak.replace(/^https?:\/\//, '').slice(0, 60))}…</a>` : '—'}</div></div></div>
      </div>
      <div>
        <div class="kpis" style="grid-template-columns:repeat(3,1fr)">
          ${kpi('Sipariş ihtiyacı', N(u.ihtiyac), '23.11.2026 · net')}
          ${kpi('Aktif kalıp (göz)', N((ms[0][1] || {}).aktifKalip, 2), 'Mevcut · tablo: ' + N((ms[1][1] || {}).aktifKalip, 2))}
          ${kpi('Üretim ihtiyacı (brüt)', isNum(u.ihtiyac) && (ms[0][1] || {}).topV ? N(u.ihtiyac / ms[0][1].topV) : '—', 'Sipariş ÷ mevcut toplam verimlilik ' + est)}
          ${kpi('Günlük brüt döküm', N((ms[0][1] || {}).brutGun, 1), 'Mevcut · günlük depo ' + N((ms[0][1] || {}).depoGun, 1))}
          ${kpi('Aylık kalite', N((ms[0][1] || {}).kal), 'Mevcut · hedef ' + N((ms[2][1] || {}).kal))}
          ${kpi('Kaç aylık iş', N(F(u.siparis, 'Kaç aylık iş — mevcut'), 2), 'Mevcut · hedef ' + N(F(u.siparis, 'Kaç aylık iş — olması'), 2))}
        </div>
        <div class="card"><h3>Üretim, kalite ve fire — senaryolar</h3><table><tr><th></th><th class="n">Mevcut</th><th class="n">Mantıklı iyileşme</th><th class="n">Olması gereken</th></tr>
          ${mrow('Aktif kalıp', m => N(m.aktifKalip, 2))}${mrow('Brüt döküm / gün', m => N(m.brutGun, 1))}${mrow('Brüt döküm / ay', m => N(m.brut))}
          ${mrow('Yarı mamul firesi', m => P(m.ymFire))}${mrow('1. pişirime giren / ay', m => N(m.p1))}${mrow('1. pişirim kalite oranı', m => P(m.p1Kal))}
          ${mrow('Fırın verimliliği (1. piş. brüt)', m => P(m.firinV))}${mrow('Toplam verimlilik', m => P(m.topV))}${mrow('Kalite (depo) / ay', m => N(m.kal))}
          ${mrow('Birim fırın alanı (m²)', m => N(m.birimAlan, 3))}${mrow('Fırın alanı / ay (m²)', m => N(m.alan))}</table>
          <p class="sub" style="margin-top:6px">Oran kaynağı (mevcut): ${esc((ms[0][1] || {}).kaynak || '—')}</p></div>
        <div class="card" style="margin-top:12px"><h3>Makine ve kalıp performansı</h3>${tzRows.map(o => `<div class="kv"><div>Tezgah</div><div><b>${esc(F(o, 'Tezgah'))}</b> · ${N(F(o, 'Bağlı göz'))} göz · hedef cycle ${N(F(o, 'Hedef cycle'))}</div><div>Kasım döküm hızı</div><div>${N(F(o, 'MEVCUT | Döküm hızı'), 2)} (hedefin ${P(F(o, 'MEVCUT | Tezgah verimliliği'), 0)}'i)</div><div>Tezgah notu</div><div>${esc(F(o, 'OLMASI GEREKEN — HEDEF PLAN | Not') || '—')}</div></div>`).join('')}
          <div class="kv"><div>Kalıp ömrü / döküm sayısı</div><div>${kal.length ? kal.map(o => `${esc(o['Kalıp No'])}: ${N(o['Toplam Döküm'])} / ${N(o['Tasarım Ömrü (döküm)'])}`).join('<br>') : '<span class="muted">veri yok (KALIP şablonu)</span>'}</div>
          <div>Ek göz (hedef planda)</div><div>${N(F(u.siparis, 'Ek göz'))}</div><div>Göz boşalır (gün, hedef)</div><div>${esc(isNum(F(u.siparis, 'Olması gerekende göz')) ? N(F(u.siparis, 'Olması gerekende göz'), 1) : F(u.siparis, 'Olması gerekende göz') || '—')}</div></div></div>
        <div class="card" style="margin-top:12px"><h3>Stok · sipariş · sevkiyat · maliyet</h3><div class="kv">
          <div>Yarı mamul stok</div><div>${stok.length ? N(sum(stok.filter(o => /yarı/i.test(o['Stok Tipi'])), o => o['Adet'])) : '<span class="muted">veri yok</span>'}</div>
          <div>Mamul stok</div><div>${stok.length ? N(sum(stok.filter(o => /^mamul/i.test(o['Stok Tipi'])), o => o['Adet'])) : '<span class="muted">veri yok</span>'}</div>
          <div>Serbest stok</div><div>${stok.length ? N(sum(stok, o => o['Serbest Stok'])) : '<span class="muted">veri yok</span>'}</div>
          <div>Açık siparişler</div><div>${sip.length ? sip.map(o => `${esc(o['Müşteri'] || '')} ${esc(o['Sipariş No'])}: ${N(o['Açık Adet'])} · termin ${esc(o['Termin'] || '—')}`).join('<br>') : `<span class="muted">müşteri/termin verisi yok</span> · kitap: ${N(u.ihtiyac)} adet`}</div>
          <div>Sevkiyat geçmişi</div><div>${sev.length ? N(sum(sev, o => o['Adet'])) + ' adet · ' + sev.length + ' satır · son ' + esc(sev.map(o => o['Sevk Tarihi']).sort().pop()) : '<span class="muted">veri yok</span>'}</div>
          <div>Günlük üretim kayıtları</div><div>${gu.length ? gu.length + ' kayıt · gerçekleşen ' + N(sum(gu, o => o['Gerçekleşen Adet'])) : '<span class="muted">veri yok</span>'}</div>
          <div>Maliyet</div><div>${ml.length ? ml.map(o => `${esc(o['Maliyet Kalemi'])}: ${N(o['Birim Maliyet'], 2)} ${esc(o['Para Birimi'] || '')}`).join('<br>') : '<span class="muted">veri yok (maliyet uydurulmadı)</span>'}</div></div></div>
        <div class="card" style="margin-top:12px"><h3>Riskler ve alınması gereken aksiyonlar</h3>
          ${rk.length ? rk.map(z => `<div style="padding:5px 0;border-bottom:1px solid var(--line)"><span class="rag ${z.c}">${{ r: 'Kırmızı', y: 'Sarı', g: 'Yeşil', b: 'Bilgi', x: 'Veri' }[z.c]}</span> ${esc(z.t)} <span class="muted" style="font-size:11px">· ${esc(z.src)}</span></div>`).join('') : '<div class="muted">Belirgin risk yok.</div>'}
          ${ak.length ? `<div style="margin-top:10px" class="muted">İlgili aksiyonlar (Aksiyon Planı):</div>${ak.map(o => `<div style="padding:5px 0"><b class="gold">${esc(F(o, '#'))}.</b> ${esc(F(o, 'Aksiyon'))}</div>`).join('')}` : ''}</div>
      </div></div></div>`;
    $('#modal').classList.add('on'); document.body.style.overflow = 'hidden';
    history.replaceState(null, '', '#urun=' + kod);
  }
  function alertBox(t) { const d = document.createElement('div'); d.className = 'note crit'; d.style.cssText = 'position:fixed;bottom:20px;right:20px;z-index:300;max-width:360px;background:var(--card)'; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 3500); }

  // ---------- Excel işlemleri ----------
  async function files(fl) {
    const log = [];
    for (const f of fl) {
      try {
        const buf = await f.arrayBuffer();
        const wb = XLSX.read(buf, { type: 'array', cellDates: false });
        const r = BP.ingest(XLSX, DB, wb, f.name);
        log.push('■ ' + f.name);
        r.forEach(x => log.push(`  → ${x.tip}${x.sayfa ? ' [' + x.sayfa + ']' : ''}: ${x.durum || ''}${x.eklenen != null ? `eklenen ${x.eklenen}, güncellenen ${x.guncellenen}, aynı ${x.ayni}, dosya içi mükerrer ${x.mukerrerDosyaIci}${x.kapanan ? ', kapanan/görünmeyen ' + x.kapanan : ''}` : ''}`));
        r.forEach(x => (x.uyarilar || []).forEach(u => log.push('    ! ' + u)));
        r.forEach(x => (x.hatalar || []).slice(0, 10).forEach(u => log.push('    ✗ ' + u)));
      } catch (e) { log.push('✗ ' + f.name + ': okunamadı (' + e.message + ')'); }
    }
    const d = BP.dogrula(DB, KAT); const hata = d.filter(x => x.durum === 'HATA').length;
    log.push(`Doğrulama: ${d.length} kontrol, ${hata} hata, ${d.filter(x => x.durum === 'UYARI').length} uyarı.`);
    DB._sonLog = log.join('\n'); await save(); buildUrun(); fillFilters(); render();
  }
  function sablon() {
    const wb = XLSX.utils.book_new();
    const ac = [['BOCCHI | Kütahya Üretim Yönetim ve Karar Destek Sistemi — Veri Şablonları'], [''], ['Sayfa', 'Veri türü', 'Anahtar (mükerrer kontrolü)', 'Açıklama', 'Yükleme davranışı']];
    Object.entries(BP.SABLONLAR).forEach(([k, d]) => ac.push([k, d.ad, d.anahtar.join(' + '), d.aciklama, d.anlik ? 'Anlık görüntü: her yükleme tarihli saklanır, son yükleme güncel kabul edilir; yeni/değişen/kapanan satırlar raporlanır.' : 'Birikimli: aynı anahtar güncellenir, yeni kayıt eklenir, eski kayıt silinmez.']));
    ac.push([''], ['Kurallar: Ürün Kodu 4 haneli model kodudur (ör. 1416). Tarihler GG.AA.YYYY veya Excel tarihi. Boş hücre sıfır kabul edilmez. Sayfa adını değiştirmeyin; başlık satırı 1. satırda kalmalıdır.']);
    const w0 = XLSX.utils.aoa_to_sheet(ac); w0['!cols'] = [{ wch: 16 }, { wch: 32 }, { wch: 40 }, { wch: 80 }, { wch: 60 }]; XLSX.utils.book_append_sheet(wb, w0, 'ACIKLAMA');
    Object.entries(BP.SABLONLAR).forEach(([k, d]) => { const ws = XLSX.utils.aoa_to_sheet([d.kolonlar]); ws['!cols'] = d.kolonlar.map(c => ({ wch: Math.max(12, c.length + 2) })); XLSX.utils.book_append_sheet(wb, ws, k); });
    XLSX.writeFile(wb, 'BOCCHI_Kutahya_Veri_Sablonlari.xlsx');
  }
  function exportAll() {
    const wb = XLSX.utils.book_new(); const k = K(); const sc = ST.sc;
    const ur = URUN.map(u => { const m = um(u, 'mevcut') || {}, i = um(u, 'iyilestirme') || {}, h = um(u, 'hedef') || {}; return { 'Ürün Kodu': u.kod, 'Ürün': u.ad, 'Grup': u.grup, 'Tezgah': u.tezgahlar.join(', '), 'Sipariş ihtiyacı': u.ihtiyac, 'Durum': u.durumTxt, 'Risk': u.risk.t,
      'Aktif kalıp (mevcut)': m.aktifKalip, 'Brüt/ay mevcut': m.brut, 'Kalite/ay mevcut': m.kal, 'Kalite/ay iyileşme': i.kal, 'Kalite/ay hedef': h.kal, 'YM firesi mevcut': m.ymFire, 'Fırın verimliliği mevcut': m.firinV, 'Fırın verimliliği hedef': h.firinV,
      'Site eşleşmesi': u.kat.durum, 'Site kodu': u.kat.siteKodu || '', 'Site adı': u.kat.siteAdi || '', 'Ölçü (U×G×Y mm)': u.kat.uzunlukMm ? `${u.kat.uzunlukMm}×${u.kat.genislikMm}×${u.kat.yukseklikMm || ''}` : '', 'Kaynak': (u.kat.kaynaklar || []).map(x => x.url).join(' ') }; });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(ur), 'Urunler');
    const tk = k.tezgahKapasite ? k.tezgahKapasite.kayitlar.map(o => { const c = { ...o }; delete c._satir; return c; }) : []; if (tk.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tk), 'Tezgah_Kapasite');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(BP.dogrula(DB, KAT)), 'Dogrulama');
    Object.keys(DB.islem || {}).forEach(t => { if (islem(t).length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(islem(t).map(o => { const c = { ...o }; delete c._satir; return c; })), t.slice(0, 30)); });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(DB.kayit || []), 'Degisiklik_Kaydi');
    XLSX.writeFile(wb, `BOCCHI_Kutahya_Panel_Verisi_${new Date().toISOString().slice(0, 10)}.xlsx`);
  }
  function download(name, text, type) { const b = new Blob([text], { type }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }

  // ---------- kabuk ----------
  function nav() {
    $('#nav').innerHTML = MODS.map(([g, items], gi) => `<div class="navgrp" onclick="this.classList.toggle('closed');this.nextElementSibling.classList.toggle('closed')">${g}</div><div class="nav">${items.map(([id, ic, ad]) => {
      const badge = id === 'eksik' ? `<em>${Object.keys(BP.SABLONLAR).filter(t => !islem(t).length).length}</em>` : id === 'dogrulama' ? (BP.dogrula(DB, KAT).some(x => x.durum === 'HATA') ? '<em>!</em>' : '') : '';
      return `<a href="#${id}" class="${ST.mod === id ? 'on' : ''}" onclick="APP.go('${id}');return false"><i>${ic}</i>${ad}${badge}</a>`; }).join('')}</div>`).join('');
  }
  function fillFilters() {
    const k = K(); const tz = k.tezgahEsas ? k.tezgahEsas.kayitlar.map(o => F(o, 'Tezgah')) : [];
    $('#f_tz').innerHTML = '<option value="">Tümü</option>' + tz.map(t => `<option ${ST.tezgah === t ? 'selected' : ''}>${esc(t)}</option>`).join('');
    const gr = [...new Set(URUN.map(u => u.grup))];
    $('#f_gr').innerHTML = '<option value="">Tümü</option>' + gr.map(t => `<option ${ST.grup === t ? 'selected' : ''}>${esc(t)}</option>`).join('');
    const mu = [...new Set([...islem('SIPARIS'), ...islem('SEVKIYAT')].map(o => o['Müşteri']).filter(Boolean))].sort();
    $('#f_mu').innerHTML = `<option value="">${mu.length ? 'Tümü' : 'veri yok'}</option>` + mu.map(t => `<option ${ST.musteri === t ? 'selected' : ''}>${esc(t)}</option>`).join('');
    const pr = [...new Set(islem('KALITE_FIRE').map(o => o['Proses']).filter(Boolean))];
    $('#f_pr').innerHTML = `<option value="">${pr.length ? 'Tümü' : 'veri yok'}</option>` + pr.map(t => `<option ${ST.proses === t ? 'selected' : ''}>${esc(t)}</option>`).join('');
    $('#f_sc').value = ST.sc;
  }
  function render() {
    killCharts();
    const all = MODS.flatMap(x => x[1]); const m = all.find(x => x[0] === ST.mod) || all[0];
    $('#ptitle').innerHTML = `${m[2]}<small>BOCCHI | KÜTAHYA ÜRETİM YÖNETİM VE KARAR DESTEK SİSTEMİ · ${esc(K().donem || '')} · son güncelleme ${esc((DB.kayit || []).slice(-1)[0] ? DB.kayit.slice(-1)[0].zaman : BUILD.zaman)}</small>`;
    $('#printhdr').innerHTML = `<h2>BOCCHI | Kütahya Üretim Yönetim ve Karar Destek Sistemi — ${m[2]}</h2><p>Senaryo: ${SC[ST.sc]} · Kitap: ${esc(K().donem || '')} · Yazdırma: ${new Date().toLocaleString('tr-TR')}${filtered() ? ' · Filtre: ' + esc([ST.tezgah, ST.grup, ST.q].filter(Boolean).join(', ')) : ''}</p>`;
    $('#content').innerHTML = R[m[0]]();
    nav();
    if (ST.mod === 'veri') bindDrop();
    $('#side').classList.remove('on');
  }
  function bindDrop() {
    const d = $('#drop'); if (!d) return;
    ['dragenter', 'dragover'].forEach(e => d.addEventListener(e, ev => { ev.preventDefault(); d.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(e => d.addEventListener(e, ev => { ev.preventDefault(); d.classList.remove('over'); }));
    d.addEventListener('drop', ev => files(ev.dataTransfer.files));
  }
  function suggest(q) {
    const s = $('#sugg'); q = low(q);
    if (!q) { s.style.display = 'none'; return; }
    const r = URUN.filter(u => u.kod.includes(q) || low(u.ad).includes(q) || low(u.kat.siteAdi || '').includes(q)).slice(0, 12);
    s.innerHTML = r.map(u => `<div onclick="APP.detay('${u.kod}');document.getElementById('sugg').style.display='none'"><b>${u.kod}</b> ${esc(u.ad)} <span class="muted">· ${esc(u.grup)}</span></div>`).join('') + `<div onclick="APP.applyQ()" class="muted">Tüm modüllerde "${esc(q)}" ile filtrele ↵</div>`;
    s.style.display = 'block';
  }

  let ZS = 1, ZW = 900;
  window.APP = {
    go(m) { ST.mod = m; history.replaceState(null, '', '#' + m); render(); window.scrollTo(0, 0); },
    render, detay, files, sablon, exportAll,
    close() { $('#modal').classList.remove('on'); document.body.style.overflow = ''; history.replaceState(null, '', '#' + ST.mod); },
    mtab(t) { ['f', 't'].forEach(x => { $('#m_' + x).style.display = x === t ? 'flex' : 'none'; $('#tb_' + x).classList.toggle('on', x === t); }); },
    thumb(el) { $('#m_img') && ($('#m_img').src = el.src); document.querySelectorAll('.thumbs img').forEach(i => i.classList.remove('on')); el.classList.add('on'); APP.mtab('f'); },
    zoom(src) { const i = $('#zoomimg'); i.src = src; ZS = 1; i.style.width = ''; i.onload = () => { ZW = Math.min(i.naturalWidth || 900, window.innerWidth * 0.94); i.style.width = ZW + 'px'; }; $('#zdl').href = src; $('#zdl').setAttribute('download', src.split('/').pop().split('?')[0] || 'teknik_cizim'); $('#zoom').classList.add('on'); },
    zstep(f) { const i = $('#zoomimg'); ZS = f ? Math.max(0.3, Math.min(8, ZS * f)) : (i.naturalWidth / ZW || 1); i.style.width = (ZW * ZS) + 'px'; },
    zclose() { $('#zoom').classList.remove('on'); },
    tq(id, v) { TBL[id].q = v; drawTable(id); }, ts(id, i) { const T = TBL[id]; if (T.sort === i) T.dir *= -1; else { T.sort = i; T.dir = -1; } drawTable(id); }, xls,
    catv(v) { catView = v; render(); }, catf(v) { catFiltre = v; render(); },
    applyQ() { ST.q = $('#q').value.trim(); $('#sugg').style.display = 'none'; $('#chipq').textContent = ST.q ? 'Arama: ' + ST.q + ' ✕' : ''; render(); },
    clearQ() { ST.q = ''; $('#q').value = ''; $('#chipq').textContent = ''; render(); },
    hedefKaydet() { DB.hedefler.netDepoAy = Number($('#h_nd').value) || null; DB.hedefler.uretimAy = Number($('#h_ur').value) || null; DB.hedefler.uretimNot = $('#h_un').value; DB.kayit.push({ zaman: new Date().toISOString().slice(0, 16).replace('T', ' '), islem: 'hedefler güncellendi', dosya: `net depo ${DB.hedefler.netDepoAy}, üretim ${DB.hedefler.uretimAy}` }); save(); render(); },
    aktif(x) { DB.aktifKitap = x; save(); buildUrun(); fillFilters(); render(); },
    backup() { download(`BOCCHI_Kutahya_yedek_${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(DB), 'application/json'); },
    async restore(f) { if (!f) return; try { const d = JSON.parse(await f.text()); if (!d.kitaplar) throw new Error('geçersiz yedek'); DB = d; await save(); buildUrun(); fillFilters(); render(); } catch (e) { alertBox('Yedek yüklenemedi: ' + e.message); } },
    async reset() { if (!confirm('Yüklediğiniz tüm veriler silinip gömülü veriye dönülecek. Önce yedek almanız önerilir. Devam edilsin mi?')) return; DB = seed(); await save(); buildUrun(); fillFilters(); render(); },
    theme() { const r = document.documentElement; r.dataset.theme = r.dataset.theme === 'light' ? '' : 'light'; localStorage.setItem('bk_theme', r.dataset.theme); render(); }
  };

  async function init() {
    await loadDB(); buildUrun();
    if (localStorage.getItem('bk_theme') === 'light') document.documentElement.dataset.theme = 'light';
    $('#f_sc').onchange = e => { ST.sc = e.target.value; render(); };
    $('#f_tz').onchange = e => { ST.tezgah = e.target.value; render(); };
    $('#f_gr').onchange = e => { ST.grup = e.target.value; render(); };
    $('#f_mu').onchange = e => { ST.musteri = e.target.value; render(); };
    $('#f_pr').onchange = e => { ST.proses = e.target.value; render(); };
    $('#f_t1').onchange = e => { ST.tarih1 = e.target.value; render(); };
    $('#f_t2').onchange = e => { ST.tarih2 = e.target.value; render(); };
    $('#q').oninput = e => suggest(e.target.value);
    $('#q').onkeydown = e => { if (e.key === 'Enter') { const v = e.target.value.trim(); if (UMAP[v]) { APP.detay(v); $('#sugg').style.display = 'none'; } else APP.applyQ(); } if (e.key === 'Escape') $('#sugg').style.display = 'none'; };
    document.addEventListener('click', e => { if (!e.target.closest('.search')) $('#sugg').style.display = 'none'; });
    $('#modal').onclick = e => { if (e.target.id === 'modal') APP.close(); };
    $('#zoom').onclick = e => { if (e.target.id === 'zoom') APP.zclose(); };
    $('#zoom').addEventListener('wheel', e => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); APP.zstep(e.deltaY < 0 ? 1.15 : 0.87); } }, { passive: false });
    $('#zoomimg').ondblclick = e => APP.zstep(ZS >= 2 ? 1 / ZS : 2);
    if ($('#buildinfo')) $('#buildinfo').textContent = 'Sürüm: ' + (BUILD.zaman || '');
    document.addEventListener('keydown', e => { if (e.key === 'Escape') { $('#zoom').classList.remove('on'); APP.close(); } });
    let prevTheme = null;
    window.addEventListener('beforeprint', () => { prevTheme = document.documentElement.dataset.theme; document.documentElement.dataset.theme = 'light'; if (!$('#modal').classList.contains('on')) render(); });
    window.addEventListener('afterprint', () => { document.documentElement.dataset.theme = prevTheme || ''; if (!$('#modal').classList.contains('on')) render(); });
    fillFilters();
    const h = location.hash.slice(1);
    if (h.startsWith('urun=')) { render(); detay(h.slice(5)); } else { if (h && MODS.flatMap(x => x[1]).some(x => x[0] === h)) ST.mod = h; render(); }
    if (!(await IDB.get('db'))) save();
  }
  document.addEventListener('DOMContentLoaded', init);
})();
