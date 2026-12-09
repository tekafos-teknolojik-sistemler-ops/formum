// Form alanlarını çizen, okuyan ve gösteren ortak fonksiyonlar.

export const FIELD_TYPES = {
  text: 'Kısa metin',
  textarea: 'Uzun metin / not',
  checkbox: 'Çoklu seçim (kutucuk)',
  radio: 'Tek seçim',
  date: 'Tarih',
  tel: 'Telefon',
  email: 'E-posta',
  info: 'Bilgi yazısı (soru değil)',
};

export const isChoice = (t) => t === 'checkbox' || t === 'radio';
export const otherKey = (fieldId) => `${fieldId}__other`;
export const noteKey = (sectionId) => `note__${sectionId}`;
const OTHER = '__other';

export function newId(prefix) {
  return prefix + Math.random().toString(36).slice(2, 8);
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export function fmtDate(iso) {
  if (!iso) return '';
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(iso + 'T00:00:00') : new Date(iso);
  return d.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}
export function fmtDateTime(iso) {
  return new Date(iso).toLocaleString('tr-TR', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// ---------------------------------------------------------------------
//  Çizim (doldurulabilir alanlar)
// ---------------------------------------------------------------------
function fieldHTML(f, a, p) {
  const n = p + f.id;
  const v = a[f.id];
  const req = f.required ? ' <span class="req">*</span>' : '';

  if (f.type === 'info') return `<p class="info full">${esc(f.label)}</p>`;

  if (isChoice(f.type)) {
    const sel = Array.isArray(v) ? v : v != null ? [v] : [];
    const opts = f.options.map((o) => [o, o]);
    if (f.other) opts.push([OTHER, 'Diğer']);
    const wide = f.type === 'checkbox' || opts.length > 3 || f.options.some((o) => o.length > 22);
    return `
      <fieldset class="field ${wide ? 'full' : ''}" data-field="${n}">
        <legend class="lbl">${esc(f.label)}${req}</legend>
        <div class="choices">
          ${opts.map(([val, lbl]) => `
            <label class="choice"><input type="${f.type}" name="${n}" value="${esc(val)}"${sel.includes(val) ? ' checked' : ''}><span>${esc(lbl)}</span></label>`).join('')}
        </div>
        ${f.other ? `<input type="text" class="other-input" data-other="${n}" placeholder="Diğer — lütfen yazınız" value="${esc(a[otherKey(f.id)])}"${sel.includes(OTHER) ? '' : ' hidden'}>` : ''}
      </fieldset>`;
  }

  if (f.type === 'textarea') {
    return `<label class="field full" data-field="${n}"><span class="lbl">${esc(f.label)}${req}</span><textarea name="${n}" rows="4">${esc(v)}</textarea></label>`;
  }

  const type = { email: 'email', tel: 'tel', date: 'date' }[f.type] || 'text';
  const extra = type === 'email' ? ' inputmode="email" autocapitalize="off"' : type === 'tel' ? ' inputmode="tel"' : '';
  return `<label class="field" data-field="${n}"><span class="lbl">${esc(f.label)}${req}</span><input type="${type}" name="${n}" value="${esc(v)}"${extra}></label>`;
}

export function renderFields(section, answers = {}, prefix = '', noteLabel = 'Bu bölümle ilgili notunuz') {
  return `
    <div class="grid">
      ${section.fields.map((f) => fieldHTML(f, answers, prefix)).join('')}
      ${section.notes ? `
        <label class="field full note-field"><span class="lbl">${esc(noteLabel)} <span class="muted">(isteğe bağlı)</span></span>
          <textarea name="${prefix}${noteKey(section.id)}" rows="3" placeholder="Eklemek istediğiniz her şeyi buraya yazabilirsiniz">${esc(answers[noteKey(section.id)])}</textarea>
        </label>` : ''}
    </div>`;
}

export function renderSectionCard(section, num, answers = {}, prefix = '') {
  return `
    <section class="card sec">
      <h2 class="sec-title"><span class="sec-num">${num}</span><span>${esc(section.title)}</span></h2>
      ${section.description ? `<p class="sec-desc">${esc(section.description)}</p>` : ''}
      ${renderFields(section, answers, prefix)}
    </section>`;
}

// "Diğer" seçilince yazı kutusunu aç, düzeltilen alanın kırmızısını kaldır
export function wireInputs(root) {
  root.addEventListener('change', (e) => {
    const i = e.target;
    if (!i.matches('.choice input')) return;
    const fs = i.closest('fieldset');
    const other = fs.querySelector('.other-input');
    if (!other) return;
    const on = !!fs.querySelector(`input[value="${OTHER}"]:checked`);
    other.hidden = !on;
    if (on && i.value === OTHER) other.focus();
  });
  root.addEventListener('input', (e) => e.target.closest('.invalid')?.classList.remove('invalid'));
}

// ---------------------------------------------------------------------
//  Okuma ve doğrulama
// ---------------------------------------------------------------------
export function collectAnswers(root, sections, p = '') {
  const a = {};
  for (const s of sections) {
    for (const f of s.fields) {
      const n = p + f.id;
      if (f.type === 'info') continue;
      if (f.type === 'checkbox') {
        const v = [...root.querySelectorAll(`input[name="${n}"]:checked`)].map((i) => i.value);
        if (v.length) a[f.id] = v;
      } else if (f.type === 'radio') {
        const i = root.querySelector(`input[name="${n}"]:checked`);
        if (i) a[f.id] = i.value;
      } else {
        const v = root.querySelector(`[name="${n}"]`)?.value.trim();
        if (v) a[f.id] = v;
      }
      if (f.other) {
        const picked = Array.isArray(a[f.id]) ? a[f.id].includes(OTHER) : a[f.id] === OTHER;
        const t = root.querySelector(`[data-other="${n}"]`)?.value.trim();
        if (picked && t) a[otherKey(f.id)] = t;
      }
    }
    if (s.notes) {
      const v = root.querySelector(`[name="${p}${noteKey(s.id)}"]`)?.value.trim();
      if (v) a[noteKey(s.id)] = v;
    }
  }
  return a;
}

// Zorunlu ama boş alanları işaretler; ilk hatalı alanı döndürür
export function validateAnswers(root, sections, answers, p = '') {
  let first = null;
  for (const s of sections) {
    for (const f of s.fields) {
      if (!f.required || f.type === 'info') continue;
      const el = root.querySelector(`[data-field="${p}${f.id}"]`);
      const v = answers[f.id];
      const empty = v == null || v === '' || (Array.isArray(v) && !v.length);
      el?.classList.toggle('invalid', empty);
      if (empty && !first) first = el;
    }
  }
  return first;
}

// ---------------------------------------------------------------------
//  Gösterme (yanıtı okurken)
// ---------------------------------------------------------------------
export function answerText(f, a) {
  const v = a?.[f.id];
  if (v == null || v === '' || (Array.isArray(v) && !v.length)) return '';
  const other = a[otherKey(f.id)];
  const show = (x) => (x === OTHER ? `Diğer${other ? ': ' + other : ''}` : f.type === 'date' ? fmtDate(x) : x);
  return Array.isArray(v) ? v.map(show).join(', ') : show(v);
}

export function answerList(f, a) {
  const v = a?.[f.id];
  if (!Array.isArray(v)) return null;
  const other = a[otherKey(f.id)];
  return v.map((x) => (x === OTHER ? `Diğer${other ? ': ' + other : ''}` : x));
}
