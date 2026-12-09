// Hazır form şablonları. "Yeni form" ekranında listelenir.
import { newId } from './fields.js';

const T = (label, extra = {}) => ({ type: 'text', label, ...extra });
const CB = (label, options, other = false) => ({ type: 'checkbox', label, options, other });
const R = (label, options, other = false) => ({ type: 'radio', label, options, other });

// Bölüm ve alanlara sabit kimlik verir (s1, s1f1, s1f2 ...)
function build(sections) {
  return sections.map((s, i) => ({
    id: `s${i + 1}`, description: '', internal: false, notes: true, ...s,
    fields: s.fields.map((f, j) => ({ id: `s${i + 1}f${j + 1}`, required: false, options: [], other: false, ...f })),
  }));
}

function microscope() {
  return {
    title: 'Mikroskop İhtiyaç & Konfigürasyon Formu',
    description:
      'Tekafos Teknolojik Sistemler · Evident (Olympus) mikroskop çözümleri. Size uygun kutucukları işaretleyin; ' +
      'her bölümün sonuna dilediğiniz notu ekleyebilirsiniz.',
    sections: build([
      {
        title: 'Müşteri / Akademisyen Bilgileri', notes: false,
        fields: [
          T('Akademik unvan'), T('Adı Soyadı', { required: true }),
          T('Üniversite / kurum'), T('Fakülte / enstitü'),
          T('Bölüm'), T('Anabilim dalı / laboratuvar'),
          { type: 'tel', label: 'Telefon' }, { type: 'email', label: 'E-posta' },
          T('Kurum adresi / şehir'), T('Web sayfası / diğer iletişim'),
        ],
      },
      {
        title: 'Çalışma Alanı ve Uygulama',
        description: 'Çalıştığınız alanları işaretleyin (birden fazla seçebilirsiniz).',
        fields: [
          CB('Çalışma alanları', [
            'Histopatoloji / patoloji', 'Sitoloji / hematoloji', 'Mikrobiyoloji',
            'Hücre kültürü', 'IVF / embriyoloji', 'Farmakognozi / botanik',
            'Mikoloji / mantar morfolojisi', 'Parazitoloji', 'Veteriner patoloji',
            'Eğitim / rutin laboratuvar', 'Malzeme bilimi / metalografi', 'Endüstriyel kalite kontrol',
            'Canlı hücre görüntüleme', 'Floresan işaretleme',
          ], true),
        ],
      },
      {
        title: 'Numune ve Çalışma Koşulları', notes: false,
        fields: [
          T('Numune türü'), T('Preparat / lam / kap / kültür kabı'),
          T('Numune boyutu / kalınlığı'), R('Canlı numune mi?', ['Evet', 'Hayır']),
          T('Günlük numune adedi'), T('Günlük kullanım süresi'),
          T('Mevcut mikroskop / marka-model'), T('Mevcut sistemde yaşanan sorun'),
          CB('Kullanım amacı', [
            'Rutin gözlem', 'Fotoğraf / görüntü kaydı', 'Ölçüm / analiz',
            'Raporlama / arşivleme', 'Birden fazla kullanıcılı eğitim', 'İleri araştırma',
          ]),
          { type: 'textarea', label: 'Çalışmanızı ve temel ihtiyacınızı kendi ifadelerinizle anlatın' },
        ],
      },
      {
        title: 'Mikroskop Ailesi / Gövde',
        description: 'Uygulamanıza uygun mikroskop ailesini seçin.',
        fields: [
          CB('Mikroskop ailesi', [
            'CX23 – Rutin eğitim ve temel brightfield', 'CX33 – Rutin kullanım / dokümantasyon',
            'CX43 – Klinik rutin ve geniş uygulama esnekliği', 'BX43 – İleri rutin / modüler dik mikroskop',
            'BX46 – Ergonomi ve özel rutin konfigürasyon', 'BX53 – İleri araştırma / modüler sistem',
            'CKX53 – Ters mikroskop / hücre kültürü',
          ], true),
          T('Tercih edilen gövde / ürün kodu'), T('Gövde varyantı / güç beslemesi'),
          R('Kullanım tipi', ['Binoküler', 'Trinoküler']), T('Gövdeye özel gereksinim'),
        ],
      },
      {
        title: 'Optik Konfigürasyon',
        fields: [
          CB('Başlık ve oküler', [
            'Binoküler başlık', 'Trinoküler başlık', 'Eğimli / tilting başlık',
            'Ergonomik başlık', 'FN 20 oküler alanı', 'FN 22 oküler alanı',
            'WHSZ / WHN 10X oküler', 'Gözlük uyumlu oküler',
          ], true),
          CB('Objektifler – büyütme ve seri / faz tipi', [
            '1.25X / 2X', '4X', '10X', '20X', '40X', '50X', '60X', '100X Oil',
            'Plan Achromat', 'Plan Fluor / özel seri', 'Faz objektifi (PH)', 'DIC uyumlu objektif',
          ]),
          T('Objektif marka-seri / kodları'), R('Revolver', ["4'lü", "5'li", "6'lı"]),
          CB('Objektif düzeltmesi', ['Kuru', 'Yağlı', 'Su']),
          T('Boş pozisyon / genişleme ihtiyacı'),
        ],
      },
      {
        title: 'Kondansör, Aydınlatma ve Kontrast',
        fields: [
          CB('Kontrast ve aydınlatma', [
            'Brightfield (aydınlık alan)', 'Faz kontrast', 'DIC',
            'Darkfield (karanlık alan)', 'Basit polarizasyon', 'Floresan',
            'LED transmisyon aydınlatma', 'Halojen / diğer', 'Köhler aydınlatma',
            'Universal kondansör', 'Faz halkası / slider', 'Özel kondansör / aksesuar',
          ]),
          T('Kondansör / faz halkası kodu'), T('Aydınlatma / LED modülü kodu'),
          T('DIC prizma / analizör ihtiyacı'), T('Floresan kanal / boya'),
        ],
      },
      {
        title: 'Dijital Görüntüleme ve Yazılım',
        fields: [
          CB('Görüntüleme ihtiyaçları', [
            'Kamera isteniyor', 'Trinoküler kamera portu', 'C-mount adaptör',
            'Renkli kamera', 'Monokrom kamera', 'USB bağlantı',
            'HDMI / stand-alone kullanım', 'Bilgisayar bağlantısı', 'Canlı görüntü / video',
            'Ölçüm / analiz yazılımı', 'Görüntü arşivleme', 'Raporlama / dışa aktarma',
          ]),
          T('Kamera modeli / sensör tercihi'), T('Kamera adaptörü / C-mount bilgisi'),
          R('Bilgisayar', ['Dahil', 'Hariç', 'Mevcut']), R('Monitör', ['Dahil', 'Hariç', 'Mevcut']),
          T('Yazılım / lisans / modül'), T('Bağlantı / ağ / depolama gereksinimi'),
        ],
      },
      {
        title: 'Mekanik Aksesuarlar ve Özel Seçenekler',
        fields: [
          CB('Aksesuarlar', [
            'Mekanik şaryo', 'Universal tutucu', 'Kültür kabı tutucu',
            'Lam tutucu / preparat tablası', 'Isıtmalı tabla', 'Motorize tabla',
            'Dual observation ataçmanı', 'Pointer / işaretleyici', 'Toz örtüsü',
            'Titreşim önleyici masa', 'Harici güç / adaptör',
          ], true),
          T('Aksesuar ürün kodları'), T('Özel tabla / numune tutucu ölçüsü'),
          T('İstenen çalışma mesafesi / boşluk'), T('Kurulum alanı / masa ölçüsü'),
        ],
      },
      {
        title: 'Proje, Bütçe ve Satın Alma Bilgileri',
        fields: [
          T('Proje adı / numarası'), R('Bütçe para birimi', ['TL', 'EUR', 'USD']),
          CB('Fon kaynağı', ['BAP', 'TÜBİTAK', 'TÜSEB'], true),
          T('Tahmini bütçe aralığı'), T('Satın alma yöntemi'),
          { type: 'date', label: 'Hedef satın alma tarihi' }, { type: 'date', label: 'Teklif teslim tarihi' },
          T('Karar / ihale takvimi'), T('Teklifte istenen dokümanlar'),
          T('Rakip marka / mevcut teklif'),
        ],
      },
      {
        title: 'Ekstra Notlar – Serbest Görüşme Alanı', notes: false,
        fields: [
          { type: 'textarea', label: 'Özel istekler, teknik şartname maddeleri, uyumluluk teyitleri, demo / eğitim talebi ve açık sorular' },
        ],
      },
      {
        title: 'Tekafos İç Kullanım / Takip', internal: true,
        description: 'Bu bölüm hocaya gösterilmez; gelen her formda sen doldurursun.',
        fields: [
          { type: 'date', label: 'Görüşme tarihi' }, T('Tekafos temsilcisi'),
          T('Önerilen model / konfigürasyon'), T('Teknik teyit gereken konular'),
          T('İç onay / ürün uzmanı'), T('Sonraki aksiyon / sorumlu'),
          { type: 'date', label: 'Takip tarihi' }, R('Durum', ['Yeni', 'Teklifte', 'Demo', 'Takipte']),
        ],
      },
    ]),
  };
}

function blank() {
  return {
    title: 'Yeni form',
    description: '',
    sections: [{
      id: newId('s'), title: 'Kişisel bilgiler', description: '', internal: false, notes: true,
      fields: [{ id: newId('f'), type: 'text', label: 'Adı Soyadı', required: true, options: [], other: false }],
    }],
  };
}

export const TEMPLATES = [
  { name: 'Mikroskop İhtiyaç & Konfigürasyon Formu', hint: 'Hazır şablon · PDF’teki 11 bölüm (son bölüm sadece sana görünür)', build: microscope },
  { name: 'Boş form', hint: 'Sıfırdan kendi bölüm ve sorularını ekle', build: blank },
];
