// Dışarıdan form içe aktarma: PDF, Excel (xlsx/xls/ods/csv), Word (docx), metin.
// Dosya tarayıcıda okunur (sunucuya gitmez), satırlara çevrilir ve bu satırlardan
// bölüm + soru yapısı tahmin edilir. Sonuç form düzenleyicide düzeltilebilir.

const BOX = '☐';
// Kutucuk / seçenek işaretlerini tek bir işarete çevirir
const BOX_RE = /[☐☑☒□■▢▣◻◼⬜⬛❏❐❑❒○◯●◉◎⚪⚫✓✔✗✘]|\[\s*[xX✓✔]?\s*\]|\(\s*[xX✓✔]?\s*\)(?=\s*\S)/g;
const BLANK_RE = /[_─━‗]{3,}|\.{4,}|…{2,}|-{5,}/;

// ---------------------------------------------------------------------
//  Kütüphaneler (sadece gerektiğinde, CDN'den)
// ---------------------------------------------------------------------
const loaded = {};
function loadScript(src, globalName) {
  if (!loaded[src]) {
    loaded[src] = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = () => res(window[globalName]);
      s.onerror = () => rej(new Error('Kütüphane indirilemedi. İnternet bağlantını kontrol et.'));
      document.head.appendChild(s);
    });
  }
  return loaded[src];
}
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/';
async function pdfjs() {
  const lib = await import(PDFJS + 'pdf.min.mjs');
  lib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs';
  return lib;
}
const xlsx = () => import('https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs');
const mammoth = () => loadScript('https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js', 'mammoth');

// ---------------------------------------------------------------------
//  Giriş noktası
// ---------------------------------------------------------------------
export const ACCEPT = '.pdf,.xlsx,.xlsm,.xls,.ods,.csv,.tsv,.docx,.txt,.md';

export async function importFile(file) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const name = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
  let doc;
  if (ext === 'pdf') doc = await readPdf(file);
  else if (['xlsx', 'xlsm', 'xls', 'ods', 'csv', 'tsv'].includes(ext)) doc = await readSheet(file);
  else if (ext === 'docx') doc = await readDocx(file);
  else if (['txt', 'md'].includes(ext)) doc = { lines: textLines(await file.text()) };
  else if (ext === 'doc') throw new Error('Eski Word (.doc) okunamıyor. Word’de açıp “Farklı kaydet → .docx” yap, sonra yükle.');
  else throw new Error('Bu dosya türü desteklenmiyor. PDF, Excel, Word (.docx), CSV ya da metin dosyası yükle.');
  const form = buildForm(doc.lines, doc.title || name);
  if (!form.sections.some((s) => s.fields.length)) {
    throw new Error(ext === 'pdf'
      ? 'Bu PDF’te okunabilir yazı bulunamadı (taranmış/fotoğraf olabilir). Word veya Excel halini yükle ya da metni yapıştır.'
      : 'Dosyada soru bulunamadı.');
  }
  return form;
}

export function importText(text, title = 'İçe aktarılan form') {
  const lines = textLines(text);
  const first = lines.find((l) => l.text.trim());
  // İlk satır kısa ve işaretsizse form başlığı say
  if (first && first.text.length <= 90 && !first.text.includes(BOX) && !/[:?]\s*$/.test(first.text) && !BLANK_RE.test(first.text)
    && !NUM_RE.test(first.text)) {
    lines.splice(lines.indexOf(first), 1);
    title = first.text.trim();
  }
  return buildForm(lines, title);
}

const textLines = (t) => t.split(/\r?\n/).map((text) => {
  const m = text.match(/^\s*#{1,4}\s+(.*)$/); // markdown başlığı
  return m ? { text: m[1], heading: true } : { text };
});

// ---------------------------------------------------------------------
//  PDF: yazıları konumlarına göre satırlara diz, kutucukları ve
//  doldurulabilir alanları (AcroForm) işarete çevir
// ---------------------------------------------------------------------
export async function readPdf(file) {
  const lib = await pdfjs();
  const pdf = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
  const pieces = []; // {page, x, y, w, h, str, bold}
  const boxes = []; // çizilmiş küçük kareler ve form alanları
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent();
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const [, , , d, x, y] = it.transform;
      const font = tc.styles[it.fontName]?.fontFamily ?? '';
      pieces.push({ page: p, x, y, w: it.width, h: Math.abs(d) || it.height, str: it.str, bold: /bold|black|heavy|semibold/i.test(it.fontName + font) });
    }
    try {
      for (const a of await page.getAnnotations()) {
        if (a.subtype !== 'Widget' || !a.rect) continue;
        const [x1, y1, x2, y2] = a.rect;
        const kind = a.checkBox || a.radioButton ? 'box' : a.fieldType === 'Tx' ? 'blank' : a.fieldType === 'Ch' ? 'choice' : null;
        if (kind) boxes.push({ page: p, x: x1, y: (y1 + y2) / 2, w: x2 - x1, h: y2 - y1, kind, label: a.alternativeText, options: a.options });
      }
    } catch { /* form alanı yok */ }
    try { boxes.push(...(await drawnBoxes(lib, page)).map((b) => ({ ...b, page: p }))); } catch { /* çizim okunamadı */ }
  }
  if (!pieces.length) return { lines: [] };

  // Kutucukları yazı parçası gibi araya ekle
  for (const b of boxes) {
    if (b.kind === 'box') pieces.push({ page: b.page, x: b.x, y: b.y - b.h / 3, w: b.w, h: b.h, str: BOX });
    else if (b.kind === 'blank') pieces.push({ page: b.page, x: b.x, y: b.y - b.h / 3, w: b.w, h: b.h, str: '_____', label: b.label });
    else if (b.kind === 'choice' && b.options?.length) {
      pieces.push({ page: b.page, x: b.x, y: b.y - b.h / 3, w: b.w, h: b.h, str: b.options.map((o) => `${BOX} ${o.displayValue ?? o.exportValue}`).join(' ') });
    }
  }

  // Gövde yazı boyutu (en sık görülen)
  const freq = {};
  for (const t of pieces) if (t.str !== BOX) freq[Math.round(t.h)] = (freq[Math.round(t.h)] || 0) + t.str.length;
  const body = +Object.entries(freq).sort((a, b) => b[1] - a[1])[0][0] || 10;

  // Satırlara grupla
  pieces.sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x);
  const rows = [];
  for (const t of pieces) {
    const r = rows[rows.length - 1];
    if (r && r.page === t.page && Math.abs(r.y - t.y) <= Math.max(2.5, Math.min(r.h, t.h) * 0.45)) r.items.push(t);
    else rows.push({ page: t.page, y: t.y, h: t.h, items: [t] });
  }
  const lines = [];
  for (const r of rows) {
    r.items.sort((a, b) => a.x - b.x);
    // Büyük yatay boşluklarda satırı böl (iki sütunlu formlar)
    let seg = [];
    const flush = () => {
      if (!seg.length) return;
      let text = '';
      let prev = null;
      for (const t of seg) {
        if (prev && t.x - (prev.x + prev.w) > Math.min(prev.h, t.h) * 0.2 && !/\s$/.test(text)) text += ' ';
        text += t.str;
        prev = t;
      }
      const words = seg.filter((t) => t.str !== BOX && t.str.trim());
      const size = Math.max(0, ...words.map((t) => t.h));
      lines.push({
        text: text.replace(/\s+/g, ' ').trim(),
        size: size / body,
        bold: words.length > 0 && words.every((t) => t.bold),
        page: r.page,
        x: seg[0].x,
      });
      seg = [];
    };
    for (const t of r.items) {
      const last = seg[seg.length - 1];
      const gap = last ? t.x - (last.x + last.w) : 0;
      if (last && gap > body * 5 && !t.str.startsWith(BOX) && last.str !== BOX) flush();
      seg.push(t);
    }
    flush();
  }

  // Her sayfada tekrarlanan üst/alt bilgileri at
  if (pdf.numPages > 1) {
    const pagesOf = {};
    for (const l of lines) (pagesOf[l.text.replace(/\d+/g, '#')] ??= new Set()).add(l.page);
    const minPages = Math.max(2, Math.ceil(pdf.numPages / 2));
    for (let i = lines.length - 1; i >= 0; i--) {
      if (pagesOf[lines[i].text.replace(/\d+/g, '#')].size >= minPages) lines.splice(i, 1);
    }
  }

  // İlk sayfadaki tek ve en büyük yazı form başlığıdır
  let title = '';
  const firstPage = lines.filter((l) => l.page === 1);
  const big = Math.max(...firstPage.map((l) => l.size));
  if (big >= 1.3 && firstPage.filter((l) => l.size === big).length <= 2 && !firstPage.some((l) => l.size === big && NUM_RE.test(l.text))) {
    const tl = firstPage.filter((l) => l.size === big);
    title = tl.map((l) => l.text).join(' ');
    for (const l of tl) lines.splice(lines.indexOf(l), 1);
  }
  for (const l of lines) l.heading = l.size >= 1.15 || (l.bold && l.text.length <= 70 && !/[:?]$/.test(l.text) && !l.text.includes(BOX));
  return { title, lines };
}

// Sayfada çizilmiş küçük kareleri (☐ gibi görünen kutucuklar) bulur
async function drawnBoxes(lib, page) {
  const ops = await page.getOperatorList();
  const { OPS } = lib;
  const out = [];
  const stack = [];
  let m = [1, 0, 0, 1, 0, 0];
  const mul = (a, b) => [
    a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
  ];
  const addRect = (x, y, w, h) => {
    const sx = Math.hypot(m[0], m[1]);
    const sy = Math.hypot(m[2], m[3]);
    const W = Math.abs(w * sx);
    const H = Math.abs(h * sy);
    if (W < 4 || W > 16 || H < 4 || H > 16 || Math.abs(W - H) > 2.5) return;
    const X = m[0] * x + m[2] * y + m[4];
    const Y = m[1] * x + m[3] * y + m[5];
    out.push({ x: Math.min(X, X + w * m[0]), y: Math.min(Y, Y + h * m[3]) + H / 2, w: W, h: H, kind: 'box' });
  };
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i];
    const args = ops.argsArray[i];
    if (fn === OPS.save) stack.push(m);
    else if (fn === OPS.restore) m = stack.pop() ?? [1, 0, 0, 1, 0, 0];
    else if (fn === OPS.transform) m = mul(m, args);
    else if (fn === OPS.constructPath) {
      const [subOps, coords] = args;
      let k = 0;
      for (const op of subOps) {
        if (op === OPS.rectangle) { addRect(coords[k], coords[k + 1], coords[k + 2], coords[k + 3]); k += 4; }
        else if (op === OPS.moveTo || op === OPS.lineTo) k += 2;
        else if (op === OPS.curveTo) k += 6;
        else if (op === OPS.curveTo2 || op === OPS.curveTo3) k += 4;
      }
    }
  }
  // Aynı kutu iki kez çizilmiş olabilir (dolgu + çerçeve)
  return out.filter((b, i) => !out.slice(0, i).some((o) => Math.abs(o.x - b.x) < 1 && Math.abs(o.y - b.y) < 1));
}

// ---------------------------------------------------------------------
//  Excel / CSV
// ---------------------------------------------------------------------
async function readSheet(file) {
  const X = await xlsx();
  const wb = X.read(await file.arrayBuffer(), { cellStyles: true, cellDates: true });
  const lines = [];
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    const rows = X.utils.sheet_to_json(ws, { header: 1, blankrows: false, defval: '', raw: false })
      .map((r) => r.map((c) => String(c ?? '').replace(/\s+/g, ' ').trim()));
    if (!rows.length) continue;

    // "Soru listesi" biçimi: başlık satırında Soru / Tip / Seçenekler sütunları
    const hi = rows.findIndex((r) => r.some((c) => /^(soru|sorular|alan|alan adı|question|label)$/i.test(c)));
    if (hi >= 0 && hi < 5) {
      lines.push(...structuredRows(rows.slice(hi), wb.SheetNames.length > 1 ? name : ''));
      continue;
    }
    if (wb.SheetNames.length > 1) lines.push({ text: name, heading: true });
    for (const cells of rows) {
      const filled = cells.filter(Boolean);
      if (!filled.length) continue;
      lines.push({ text: filled.join(filled.length > 1 ? ' ' + BOX + ' ' : ''), cells: filled });
    }
  }
  return { lines };
}

// Sütunlu soru listesi: Bölüm | Soru | Tip | Seçenekler | Zorunlu
function structuredRows(rows, sheetTitle) {
  const head = rows[0].map((c) => c.toLowerCase());
  const col = (re) => head.findIndex((h) => re.test(h));
  const cQ = col(/^(soru|sorular|alan|alan adı|question|label)$/);
  const cS = col(/bölüm|kategori|section|grup/);
  const cT = col(/tip|tür|type/);
  const cO = col(/seçenek|secenek|cevap|option|şık/);
  const cR = col(/zorunlu|required|gerekli/);
  const out = [];
  if (sheetTitle) out.push({ text: sheetTitle, heading: true });
  let sec = null;
  for (const r of rows.slice(1)) {
    const q = r[cQ];
    if (cS >= 0 && r[cS] && r[cS] !== sec) { sec = r[cS]; out.push({ text: sec, heading: true }); }
    if (!q) continue;
    const opts = cO >= 0 && r[cO] ? r[cO].split(/\s*[;,|\n]\s*/).filter(Boolean) : [];
    out.push({ field: {
      label: q,
      type: typeFromWord(cT >= 0 ? r[cT] : '', opts.length),
      options: opts,
      required: cR >= 0 && /^(evet|e|x|1|true|yes|✓|zorunlu)$/i.test(r[cR]),
    } });
  }
  return out;
}

function typeFromWord(w, nOpts) {
  w = (w || '').toLowerCase();
  if (/çoklu|çok|checkbox|kutucuk|birden/.test(w)) return 'checkbox';
  if (/tek|radio|seçim|secim/.test(w)) return 'radio';
  if (/uzun|paragraf|textarea|açıklama|not/.test(w)) return 'textarea';
  if (/tarih|date/.test(w)) return 'date';
  if (/tel/.test(w)) return 'tel';
  if (/mail|posta/.test(w)) return 'email';
  if (/bilgi|info/.test(w)) return 'info';
  return nOpts ? (nOpts <= 3 ? 'radio' : 'checkbox') : 'text';
}

// ---------------------------------------------------------------------
//  Word (.docx)
// ---------------------------------------------------------------------
async function readDocx(file) {
  const m = await mammoth();
  const { value } = await m.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
  const root = new DOMParser().parseFromString(value, 'text/html').body;
  const lines = [];
  let title = '';
  const walk = (el) => {
    for (const n of el.children) {
      const tag = n.tagName;
      const text = n.textContent.replace(/\s+/g, ' ').trim();
      if (tag === 'TABLE') {
        for (const tr of n.querySelectorAll('tr')) {
          const cells = [...tr.children].map((td) => td.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean);
          if (cells.length === 1) lines.push({ text: cells[0], heading: !!tr.querySelector('strong') && cells[0].length <= 70 });
          else if (cells.length) lines.push({ text: cells.join(' ' + BOX + ' '), cells });
        }
      } else if (tag === 'UL' || tag === 'OL') {
        for (const li of n.children) lines.push({ text: BOX + ' ' + li.textContent.replace(/\s+/g, ' ').trim(), listItem: true });
      } else if (/^H[1-6]$/.test(tag)) {
        if (tag === 'H1' && !title && !lines.length) title = text;
        else if (text) lines.push({ text, heading: true });
      } else if (text) {
        const strong = n.querySelector('strong');
        const allBold = strong && strong.textContent.trim() === text;
        lines.push({ text, heading: allBold && text.length <= 70 && !/[:?]$/.test(text) && !text.includes(BOX) });
      }
    }
  };
  walk(root);
  return { title, lines };
}

// ---------------------------------------------------------------------
//  Satırlardan form yapısı çıkarma
// ---------------------------------------------------------------------
const NUM_RE = /^\s*(\d{1,2}(\.\d{1,2})*|[IVX]{1,4}|[A-H])\s*[.)\-–]\s+/;
const OTHER_RE = /^(diğer|diger|other|başka)\b\s*[:(]?/i;
const OPEN_TEXT_RE = /^(açık|serbest)\s+(metin|uçlu|yanıt|cevap)|^metin alanı|^open (text|answer)/i;
// Türkçe karşılaştırma için: küçük harf, ı/İ/I → i
const norm = (s) => s.normalize('NFC').toLocaleLowerCase('tr').replace(/ı/g, 'i');
const INTERNAL_RE = /iç kullanim|ofis kullanim|resmi kullanim|kurum kullanim|tarafindan doldurul|internal use|office use|sadece yetkili/;

// "MÜŞTERİ BİLGİLERİ" → "Müşteri Bilgileri"
// Büyük harfe çevrilmiş metinde "I" hem ı hem i olabilir: önce belgedeki küçük
// harfli kelimelere bakılır, bulunamazsa ses uyumuna göre karar verilir.
function lowerWord(w, trUpper, vocab) {
  if (trUpper || !w.includes('I')) return w.toLocaleLowerCase('tr');
  const key = norm(w);
  if (vocab.has(key)) return vocab.get(key);
  if (key.length >= 4) for (const [k, v] of vocab) if (k.startsWith(key)) return v.slice(0, key.length);
  let out = '';
  let lastVowel = '';
  for (const ch of w) {
    const c = ch === 'I' ? (/[aıou]/.test(lastVowel) ? 'ı' : 'i') : ch.toLocaleLowerCase('tr');
    if (/[aeıioöuü]/.test(c)) lastVowel = c;
    out += c;
  }
  return out;
}
function niceCase(s, vocab = new Map()) {
  const letters = s.replace(/[^\p{L}]/gu, '');
  if (letters.length < 3 || letters !== letters.toLocaleUpperCase('tr')) return s;
  const trUpper = s.includes('İ'); // İ varsa Türkçe büyütülmüştür (I = ı)
  const small = ['ve', 'ile', 'veya', 'ya', 'da', 'de', 'için', 'or', 'and'];
  return s.split(/(\s+|[/&,()–-])/).map((w, i) => {
    if (!w || !/\p{L}/u.test(w)) return w;
    if (/\d/.test(w) || (w.length <= 3 && !/[aeıioöuüAEIİOÖUÜ]/.test(w))) return w; // CX23, DIC, TL…
    const low = lowerWord(w, trUpper, vocab);
    if (i > 0 && small.includes(low)) return low;
    return low.charAt(0).toLocaleUpperCase('tr') + low.slice(1);
  }).join('');
}
function buildVocab(lines) {
  const v = new Map();
  for (const l of lines) {
    for (const w of (l.text || l.field?.label || '').match(/\p{L}+/gu) ?? []) {
      if (w.length < 3 || w === w.toLocaleUpperCase('tr')) continue;
      const low = w.toLocaleLowerCase('tr');
      if (!v.has(norm(low))) v.set(norm(low), low);
    }
  }
  return v;
}

function guessType(label) {
  const l = norm(label);
  if (/tarih|date|doğum günü/.test(l)) return 'date';
  if (/telefon|\btel\b|gsm|cep no|phone|fax|faks/.test(l)) return 'tel';
  if (/e-?posta|e-?mail|\bmail\b/.test(l)) return 'email';
  if (/açiklama|anlatin|belirtin|görüş|öneri|yorum|detay|notlar|^not\b|not edin|yaziniz|ifadeleri|adres|şikayet|talep|istekler|gereksinim/.test(l) || label.length > 90) return 'textarea';
  return 'text';
}

// Tek seçim mi çoklu seçim mi? plain: işaretsiz (düz satır) seçenekler
function choiceType(label, opts, plain = false) {
  const l = norm(label);
  if (/birden fazla|birden çok|tümünü|hepsini|uygun olanlar|çoklu|hangileri/.test(l)) return 'checkbox';
  if (/tek seç|birini seç|yalnizca bir|hangisi|nedir|ne zaman|kaç\b|seviye|(^|\s)m[iuü](?=[\s?]|$)|m[iuü]s[iuü]n[iuü]z/.test(l)) return 'radio';
  if (opts.length === 2 && opts.some((o) => /^(evet|hayır|var|yok|yes|no)\b/i.test(o))) return 'radio';
  if (plain && /\p{L}(ler|lar)(?=[\s?,.]|$)/u.test(label)) return 'checkbox';
  return opts.length <= (plain ? 6 : 3) ? 'radio' : 'checkbox';
}
const clean = (s) => s.normalize('NFC').replace(BOX_RE, BOX).replace(/\s+/g, ' ').trim();
const stripNum = (s) => s.replace(NUM_RE, '').trim();
const stripBlank = (s) => s.replace(new RegExp(BLANK_RE.source, 'g'), ' ').replace(/\s+/g, ' ').trim();
const cleanLabel = (s) => stripBlank(stripNum(s)).replace(/\s*[:：]\s*$/, '').trim();
const isChoiceType = (t) => t === 'checkbox' || t === 'radio';

function isHeading(line, t) {
  if (t.includes(BOX) || BLANK_RE.test(t) || t.length > 80) return false;
  if (line.heading) return true;
  const letters = t.replace(/[^\p{L}]/gu, '');
  if (letters.length >= 3 && letters === letters.toLocaleUpperCase('tr') && !/[:?]$/.test(t)) return true; // TAMAMI BÜYÜK HARF
  if (/^\s*(\d{1,2}|[IVX]{1,4}|[A-H])\s*[.)]\s+\p{Lu}/u.test(t) && !/[:?.]$/.test(t) && t.length <= 60) return true; // "3. Bölüm adı"
  return false;
}

// "Ad ____ Soyad ____" gibi bir satırı boşluk çizgilerinden sonra böler
const splitAfterBlanks = (t) => t.split(new RegExp(`(?<=(?:${BLANK_RE.source}))\\s+(?=[^\\s_─━.…-])`));

export function buildForm(lines, title) {
  const vocab = buildVocab(lines);
  const sections = [];
  let sec = null;
  let last = null; // son eklenen alan
  let lastLineWasChoice = false;
  let openQ = null; // altına düz satır seçenekler gelebilecek soru ("…?")
  const newSec = (t) => {
    sec = { title: t, description: '', fields: [] };
    sections.push(sec);
    last = null;
  };
  const ensure = () => sec || newSec('Genel bilgiler');
  const add = (f) => {
    ensure();
    const label = (f.label || '').trim();
    if (!label && f.type !== 'info') return null;
    f = { type: 'text', required: false, options: [], other: false, ...f, label };
    if (!isChoiceType(f.type) && f.type !== 'info' && sec.fields.some((x) => x.label === label && x.type === f.type)) return null;
    sec.fields.push(f);
    last = f;
    return f;
  };
  const setOptions = (f, opts) => {
    for (let o of opts) {
      o = stripBlank(o).replace(/^[:\-–]\s*/, '').trim();
      if (!o) continue;
      if (OTHER_RE.test(o)) { f.other = true; continue; }
      if (!f.options.includes(o)) f.options.push(o);
    }
  };
  const newChoice = (label, opts) => {
    const f = { type: 'checkbox', label, options: [] };
    setOptions(f, opts);
    f.type = choiceType(label, f.options);
    return add(f);
  };

  // Satırları hazırlığı: boşluk çizgisinden sonra devam eden yazıyı ayrı satıra al
  const prepared = [];
  for (const line of lines) {
    if (line.field || !line.text) { prepared.push(line); continue; }
    const parts = splitAfterBlanks(clean(line.text));
    for (const p of parts) prepared.push({ ...line, text: p });
  }

  for (const line of prepared) {
    if (line.field) { // Excel soru listesinden hazır alan
      const f = add({ ...line.field, options: [] });
      if (f) setOptions(f, line.field.options);
      lastLineWasChoice = false;
      openQ = null;
      continue;
    }
    const t = clean(line.text || '');
    if (!t) { if (openQ?.options.length || openQ?.other) openQ = null; continue; }
    if (!openQ && /^[\s\d./\-–|]*$/.test(t)) continue;
    if (/^(sayfa|page)\s*\d+(\s*(\/|of)\s*\d+)?$/i.test(t)) continue;

    // Sorunun altındaki düz satırlar: seçenek ya da "Açık metin alanı"
    if (openQ && !t.includes(BOX) && !BLANK_RE.test(t) && !/[:：]$/.test(t)
      && !(NUM_RE.test(t) && (/\?$/.test(t) || isHeading(line, t))) && !(line.heading && !openQ.options.length)
      && t.length <= 160) {
      if (OPEN_TEXT_RE.test(t)) {
        openQ.type = 'textarea';
        openQ = null;
        continue;
      }
      setOptions(openQ, [t.replace(/^[-•*–]\s+/, '').replace(/(?<!\b(vb|vs|etc|vd))\.$/i, '')]);
      openQ.type = choiceType(openQ.label, openQ.options, true);
      continue;
    }
    if (openQ && !openQ.options.length && !openQ.other && openQ.type !== 'textarea' && guessType(openQ.label) === 'text' && openQ.label.length > 50) {
      openQ.type = 'textarea';
    }
    openQ = null;

    if (isHeading(line, t)) {
      newSec(niceCase(stripNum(t).replace(/\s*[:：]\s*$/, ''), vocab));
      lastLineWasChoice = false;
      continue;
    }

    if (t.includes(BOX)) {
      // "Etiket: ☐ A ☐ B" ya da "☐ A ☐ B" (önceki satırın devamı)
      let [before, ...opts] = t.split(BOX);
      before = before.trim();
      const realOpts = opts.filter((o) => stripBlank(o).replace(/[:\-–]/g, '').trim());
      // Excel/Word tablo satırı: ilk hücre etiket, kalanı boş ya da tek açıklama → metin alanı
      if (line.cells && (!realOpts.length || (opts.length === 1 && !/^(evet|hayır)$/i.test(opts[0].trim())))) {
        add({ type: guessType(before), label: cleanLabel(before) });
        lastLineWasChoice = false;
        continue;
      }
      if (before) {
        const label = cleanLabel(before);
        if (!realOpts.length && last && (last._labelOnly || (lastLineWasChoice && isChoiceType(last.type)))) {
          // "Seçenek ☐" (kutucuk sağda): yazı seçenektir
          if (!isChoiceType(last.type)) last.type = 'checkbox';
          setOptions(last, [before]);
        } else if (/[:?]$/.test(before) || !lastLineWasChoice || !last || !isChoiceType(last.type)) {
          newChoice(label, opts);
        } else {
          // Kutucuktan önce kısa yazı ("A ☐ B ☐") ve üstte seçimli soru var → hepsi seçenek
          setOptions(last, [before, ...opts]);
        }
      } else if (last && last.type !== 'info' && (lastLineWasChoice || last._labelOnly)) {
        if (!isChoiceType(last.type)) last.type = 'checkbox';
        setOptions(last, opts);
        last.type = choiceType(last.label, last.options);
      } else if (last?.type === 'info' && last.label.length <= 160) {
        // Üstteki açıklama ("… işaretleyin.") sorunun kendisidir
        last.type = 'checkbox';
        last.label = last.label.replace(/[.:]\s*$/, '');
        setOptions(last, opts);
      } else {
        newChoice(ensure().title, opts);
      }
      if (last) delete last._labelOnly;
      lastLineWasChoice = true;
      continue;
    }
    lastLineWasChoice = false;

    // "Etiket: ______" / "Etiket ......"
    if (BLANK_RE.test(t)) {
      const label = cleanLabel(t);
      if (label.length >= 2) add({ type: guessType(label), label });
      continue;
    }
    if (/[:：]$/.test(t) && t.length <= 120) {
      const label = cleanLabel(t);
      add({ type: guessType(label), label, _labelOnly: true });
      continue;
    }
    const kv = t.match(/^([^:：]{2,50})[:：]\s*(.+)$/);
    if (kv && kv[2].length <= 60 && !/https?$/i.test(kv[1])) {
      add({ type: guessType(kv[1]), label: cleanLabel(kv[1]) });
      continue;
    }
    if (/\?$/.test(t)) {
      const label = cleanLabel(t);
      openQ = add({ type: guessType(label), label, _labelOnly: true });
      continue;
    }
    // Uzun cümle: açıklama ya da bilgi yazısı
    if (t.length > 70 || /[.!]$/.test(t)) {
      if (sec && !sec.fields.length && !sec.description) sec.description = t;
      else if (!sec && t.length > 70) { ensure(); sec.description = t; }
      else if (last?.type === 'info') last.label += ' ' + t;
      else add({ type: 'info', label: t });
      continue;
    }
    // Kısa yazı: büyük ihtimalle doldurulacak alan etiketi
    add({ type: guessType(t), label: cleanLabel(t), _labelOnly: true });
  }

  // Temizle
  let out = sections
    .map((s) => ({ ...s, fields: s.fields.filter((f) => f.type === 'info' || !isChoiceType(f.type) || f.options.length || f.other) }))
    .filter((s) => s.fields.length || s.description);
  // Form açıklaması: ilk bölümde soru yoksa
  let description = '';
  if (out[0] && out[0].fields.every((f) => f.type === 'info')) {
    description = [out[0].description, ...out[0].fields.map((f) => f.label)].filter(Boolean).join(' ');
    out.shift();
  }
  for (const s of out) {
    // Sadece bilgi yazısı içeren bölüm (ör. "Ekstra notlar") → serbest yazı alanı
    if (s.fields.length && s.fields.every((f) => f.type === 'info')) {
      s.fields = [{ type: 'textarea', label: s.fields.map((f) => f.label).join(' '), options: [], other: false, required: false }];
    }
  }
  out = out.filter((s) => s.fields.length);

  return {
    title: niceCase(title || 'İçe aktarılan form', vocab).slice(0, 150),
    description,
    sections: out.map((s, i) => ({
      id: `s${i + 1}`,
      title: s.title.slice(0, 150),
      description: s.description,
      internal: INTERNAL_RE.test(norm(s.title)),
      notes: true,
      fields: s.fields.map((f, j) => ({
        id: `s${i + 1}f${j + 1}`,
        type: f.type,
        label: f.label.replace(/\s*\*\s*$/, '').slice(0, 500),
        required: !!f.required || /\*\s*$/.test(f.label),
        options: f.options,
        other: !!f.other,
      })),
    })),
  };
}
