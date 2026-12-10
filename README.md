# Formum: Hocalara gönderilen form sistemi

Telefona uygun, basit bir form sistemi:

1. **Admin** panele girer ve formu hazırlar. Hazır gelen *Mikroskop İhtiyaç & Konfigürasyon Formu* istenirse olduğu gibi kullanılır, istenirse düzenlenir.
2. Formun sayfasında hocanın adını yazar ve **Profil oluştur** der. Hocaya özel, **kalıcı** bir link oluşur.
3. Linki **WhatsApp ile gönder** butonuyla (ya da kopyalayıp istediği yerden) hocaya yollar.
4. Hoca linki açar. Kayıt ya da şifre gerekmez. Kutucukları işaretler, "Diğer" yazar, bölüm sonlarına not ekler ve **Gönder** der.
5. Gönderilen form, adminin panelinde o hocanın **profiline** düşer. Hoca aynı linkten istediği kadar form gönderebilir; hepsi aynı profilde birikir. Admin profili silene kadar link çalışır.

Ekstralar: Gelen formlar canlı bildirim olarak düşer. Yeni gelenler kırmızı ile işaretlenir. Formlar Excel'e (CSV) aktarılabilir ve PDF olarak yazdırılabilir. Hocanın yazdıkları telefonunda taslak olarak saklanır. Sadece adminin gördüğü "İç kullanım / takip" bölümü vardır.

Site **GitHub Pages** üzerinde çalışır. Gelen formlar ise ücretsiz **Supabase** veritabanında saklanır, çünkü GitHub Pages tek başına veri saklayamaz.

---

## 1. Hızlı deneme (Demo modu)

`js/config.js` boş bırakılırsa site **Demo modu**nda açılır. Bu modda her şey çalışır ama veriler sadece o tarayıcıda saklanır. Gerçek kullanım için 2. adıma geç.

Bilgisayarda denemek için klasörde şunu çalıştır ve tarayıcıda `http://localhost:8000` adresini aç:

```bash
python3 -m http.server 8000
```

## 2. Supabase kurulumu (bir kere, ~5 dakika)

1. <https://supabase.com> adresinde ücretsiz hesap aç ve **New project** de. İsim ve şifre ver, bölge olarak `Frankfurt (eu-central-1)` seç.
2. Sol menüden **SQL Editor → New query** aç. `supabase/schema.sql` dosyasının tamamını yapıştır ve **Run** de.
3. **Admin kullanıcısını oluştur:** **Authentication → Users → Add user → Create new user**. E-posta ve şifre gir, **Auto Confirm User** işaretli olsun.
4. **Başkası kayıt olamasın:** **Authentication → Sign In / Providers** altında **Allow new users to sign up** seçeneğini **kapat**.
5. **Anahtarları al:** **Project Settings → API Keys** (veya **Connect** butonu). Şu ikisini kopyala:
   - **Project URL**, örneğin `https://abcdefgh.supabase.co`
   - **Publishable key** (`sb_publishable_...`), eski projelerde **anon public** key
6. `js/config.js` dosyasını aç ve bu iki değeri yaz:

   ```js
   export const SUPABASE_URL = "https://abcdefgh.supabase.co";
   export const SUPABASE_KEY = "sb_publishable_xxxxxxxx";
   ```

> ⚠️ **secret / service_role** anahtarını **asla** bu dosyaya yazma. Publishable/anon anahtarın herkese açık olması normaldir; güvenliği veritabanındaki kurallar sağlar. Hocalar sadece kendi linkindeki formu görür ve gönderebilir, kimse gelen formları okuyamaz.

## 3. GitHub Pages'te yayınlama

1. GitHub'da yeni bir repo aç, örneğin `formum`. Ücretsiz planda Pages için repo **Public** olmalı.
2. Bu klasördeki dosyaları repoya yükle. Web'den **Add file → Upload files** ile sürükle bırak yeterli. `.gitignore` sayesinde PDF'ler yüklenmez.
3. Repoda **Settings → Pages** sayfasını aç. **Source** olarak `Deploy from a branch`, **Branch** olarak `main` ve `/ (root)` seç, sonra **Save** de.
4. 1-2 dakika sonra site şu adreste açılır:
   - **Admin paneli:** `https://KULLANICI_ADIN.github.io/formum/`
   - Hocaların linkleri otomatik oluşur: `https://KULLANICI_ADIN.github.io/formum/form.html?k=...`

Admin paneli adresini telefonun ana ekranına ekleyebilirsin (Safari/Chrome → Paylaş → Ana Ekrana Ekle).

## 4. Kullanım

| Ne yapmak istiyorsun | Nerede |
|---|---|
| Formu değiştirmek (soru ekle/sil, seçenek değiştir) | Form → **Formu düzenle** |
| Elindeki hazır formu (PDF, Excel, Word, CSV) sisteme almak | Ana sayfa → **Dosyadan form yükle** (ya da metni yapıştır) |
| Hocaya form göndermek | Form → hocanın adını yaz → **Profil oluştur** → **WhatsApp ile gönder** |
| Hocanın gönderdiği formları görmek | Form → hocanın adına tıkla |
| İç not / durum (Yeni, Teklifte, Demo, Takipte) girmek | Gelen formun en altındaki **İç kullanım / takip** bölümü |
| Tüm yanıtları Excel'e almak | Form → **Excel'e aktar** |
| PDF almak | Gelen form → **Yazdır / PDF** |
| Linki iptal etmek | Hoca profili → **Profili sil** (bu profile ait formlar da silinir) |

Düzenleyicideki seçenekler:
- **Bölüm sonuna not alanı ekle:** Hoca o bölüme serbest not yazabilir.
- **Sadece ben göreyim:** Bölüm hocaya gösterilmez. Her gelen formda bu bölümü sen doldurursun.
- **"Diğer" seçeneği ekle:** Hoca listede olmayan bir şeyi kendisi yazabilir.
- Formu sonradan değiştirmek, daha önce gelen yanıtları bozmaz. Her yanıt gönderildiği andaki haliyle saklanır.

## Bilinmesi gerekenler

- **Dosyadan form yükleme** tamamen tarayıcıda çalışır, dosya hiçbir sunucuya gönderilmez. Sistem bölümleri, soruları, kutucukları ve “Diğer” seçeneklerini tahmin eder; oluşturduktan sonra düzenleyicide kontrol et. Taranmış (fotoğraf) PDF’ler okunamaz, onların Word/Excel halini yükle ya da metnini yapıştır.

- **Supabase ücretsiz planı**, projede **1 hafta hiç işlem olmazsa** projeyi uykuya alır. Panelden tek tıkla tekrar açılır, veriler silinmez. Düzenli kullanımda sorun olmaz.
- Panel ilk açıldığında Mikroskop formu otomatik eklenir. Silinirse geri gelmez; **+ Yeni form → Mikroskop İhtiyaç & Konfigürasyon Formu** ile yeniden eklenebilir.

## Dosyalar

```
index.html          Admin paneli
form.html           Hocanın açtığı form sayfası
css/style.css       Tasarım
js/config.js        Supabase ayarları  ← sadece burayı düzenle
js/api.js           Veri katmanı (Supabase + demo)
js/admin.js         Panel ekranları ve form düzenleyici
js/form.js          Hoca sayfası
js/fields.js        Ortak alan çizimi / okuma
js/template.js      Hazır form (Mikroskop formu)
js/importer.js      Dosyadan form yükleme (PDF / Excel / Word / CSV / metin)
supabase/schema.sql Veritabanı kurulumu
```
