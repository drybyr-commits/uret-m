# BOCCHI resmi site eşleştirmesinden katalog.json üretir (bir defalık / güncellenebilir)
import json, sys, re
C = '/tmp/claude-0/cat/'
search = json.load(open(C+'search_all.json'))
det = {}
for f in ['detail_A.json','detail_BC.json']:
    for d in json.load(open(C+f)):
        det[d['code'][:4]] = d
prod = json.load(open(sys.argv[1]))  # [{kod, ad, grup}]
RENK = {"White":"Beyaz","Matte White":"Mat Beyaz","Black":"Siyah","Matte Black":"Mat Siyah","Matte Gray":"Mat Gri",
        "Matte Dark Gray":"Mat Koyu Gri","Biscuit":"Bisküvi","Matte Brown":"Mat Kahve","Sapphire Blue":"Safir Mavi","Orange":"Turuncu"}
# Kod eşleşmesi doğru fakat üretim adı ile site adı farklı olanlar: görsel gösterilir, "kontrol gerekli" işaretlenir
KONTROL = {
 "1006":"Üretim adı 'Teormina Tezgah Altı Lavabo', sitede 'Scala Arch Undercounter Washbasin'. Tip (tezgah altı) uyumlu, ad farklı.",
 "1171":"Üretim adı 'Tornado Flashing Asma Klozet', sitede 'Speciale Jet Flush Wall Mounted Toilet'. Tip uyumlu, ad farklı.",
 "1215":"Üretim adı 'As Loft 50 cm Tezgah Üstü', sitede 'Milano Bowl Washbasin'. Tip uyumlu, ad farklı.",
 "1675":"Üretim adı 'Turboflush Softclose Wall Hang', sitede 'Speciale Swirl Jet Flush Rimless'. Tip uyumlu, ad farklı.",
}
NOT = {
 "1376":"Üretimde 'Veneto Project 60 cm', sitede 'Milano 24 / Milano Countertop' (605 mm). Ölçü uyumlu.",
 "1393":"Üretimde 'Veneto Project 120 cm çift göz', sitede 'Milano 48D' (1204 mm). Ölçü uyumlu.",
 "1378":"Üretimde 'Veneto Project 100 cm', sitede 'Milano Countertop/Wall Mounted'. Ayrıntılar okunamadı.",
 "1419":"Üretimde 'Pliger 37x23 armatür sağda', sitede 'Milano 15 (Rt.)' 374,65 × 226,6 mm. Ölçü uyumlu.",
 "1418":"Üretimde 'Pliger 37x23 armatür solda', sitede 'Milano 15 (Lft.)'. Ölçü uyumlu.",
 "1392":"Üretimde 'Köşe Lavabo', sitede 'Milano Corner'.",
 "1384":"Üretimde '56x45 Drop In', sitede 'Parma 20' 560 × 450 mm. Ölçü uyumlu.",
 "1416":"ABD sitesinde adı 'Vettore', Avrupa sitesinde 'V-Tondo'. Aynı model kodu.",
 "1114":"ABD bağlantısı ürün sayfasını açmadı; yalnız Avrupa sayfası var.",
}
def mm(s):
    if not s: return None
    m = re.search(r'\(?([\d.,]+)\s*mm', s)
    return float(m.group(1).replace(',','.')) if m else None
out = {}
for p in prod:
    k = str(p['kod']); s = search.get(k, {}); d = det.get(k)
    e = {"kod":k, "uretimAdi":p['ad'], "grup":p['grup'], "kaynaklar":[]}
    for key,lab in [('us','BOCCHI ABD'),('eu','BOCCHI Avrupa (EN)'),('eu2','BOCCHI Avrupa (EN)'),('tr','BOCCHI Türkiye (TR)'),('us2','BOCCHI ABD')]:
        if key in s and s[key][0] not in [x['url'] for x in e['kaynaklar']]:
            e['kaynaklar'].append({"site":lab,"url":s[key][0],"baslik":s[key][1]})
    if d and d.get('code'):
        e.update({
          "siteKodu": d['code'], "siteAdi": d['name'], "kategori": d.get('category_breadcrumb'),
          "olcuDis": d.get('dim_outside'), "olcuIc": d.get('dim_inside'),
          "uzunlukMm": mm((d.get('dim_outside') or {}).get('length')), "genislikMm": mm((d.get('dim_outside') or {}).get('width')),
          "yukseklikMm": mm((d.get('dim_outside') or {}).get('height')),
          "agirlik": d.get('weight'), "gozSayisi": d.get('bowls'), "batarya": d.get('faucet_holes'), "dolap": d.get('fits_cabinet'),
          "renkler": [RENK.get(c,c) for c in (d.get('colors') or [])], "renkKodlari": [d['code']]+(d.get('sibling_codes') or []),
          "montaj": d.get('mounting'), "ozellikler": d.get('features'),
          "gorsel": d.get('img_main'), "galeri": d.get('img_gallery') or [],
          "teknikResimGorsel": d.get('drawing_img') or d.get('template_img'), "teknikResimTuru": ("Montaj şablonu (resmi)" if d.get('template_img') else None),
          "pdfTeknik": d.get('pdf_drawing'), "pdfSpec": d.get('pdf_spec'), "pdfMontaj": d.get('pdf_install'), "cad": d.get('cad_drawing'),
          "detayKaynak": d['url']})
        e['durum'] = 'kontrol' if k in KONTROL else 'dogrulandi'
    elif e['kaynaklar']:
        e['durum'] = 'kontrol' if k in KONTROL else 'baglanti'
        e['siteAdi'] = e['kaynaklar'][0]['baslik']
    else:
        e['durum'] = 'bulunamadi'
    if k in KONTROL: e['kontrolNotu'] = KONTROL[k]
    if k in NOT: e['eslesmeNotu'] = NOT[k]
    pdfs = s.get('pdf') or []
    if pdfs and not e.get('pdfSpec'): e['pdfSpec'] = pdfs[0]
    out[k] = e
json.dump({"olusturma":"2026-12-03","yontem":"Resmi BOCCHI siteleri (bocchiusa.com, bocchibagno.com) üzerinde model kodu ile arama; ürün sayfası okunabilen kodlarda ölçü/görsel/PDF doğrudan sayfadan alındı. Avrupa/Türkiye sitesi otomatik okumaya kapalı olduğundan yalnız bağlantı eklendi.","urunler":out}, open(sys.argv[2],'w'), ensure_ascii=False, indent=1)
from collections import Counter
print(Counter(v['durum'] for v in out.values()))
