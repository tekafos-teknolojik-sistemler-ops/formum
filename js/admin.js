// Admin paneli (index.html)
import { api, DEMO } from './api.js';
import { TEMPLATES } from './template.js';
import {
  esc, FIELD_TYPES, isChoice, newId, noteKey, answerText, answerList,
  renderFields, renderSectionCard, collectAnswers, wireInputs, fmtDate, fmtDateTime,
} from './fields.js';

const app = document.getElementById('app');
const $ = (s, r = document) => r.querySelector(s);

// ---------------------------------------------------------------------
//  Yardımcılar
// ---------------------------------------------------------------------
function toast(msg, kind = '') {
  const t = $('#toast');
  t.textContent = msg;
  t.className = `toast show ${kind}`;
  clearTimeout(t._h);
  t._h = setTimeout(() => (t.className = 'toast'), 3200);
}
const go = (h) => (location.hash = h);
const formLink = (c) => new URL(`form.html?k=${c.token}`, location.href).href;
const waLink = (c, form) => 'https://wa.me/?text=' + encodeURIComponent(
  `Merhaba ${c.name},\n"${form.title}" formunu aşağıdaki bağlantıdan doldurabilirsiniz:\n${formLink(c)}`,
);
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast('Link kopyalandı', 'ok'); }
  catch { window.prompt('Linki kopyalayın:', text); }
}
const plural = (n, w) => `${n} ${w}`;
const notFound = (what) => `<a class="back" href="#/">‹ Formlar</a><div class="empty">${what} bulunamadı. Silinmiş olabilir.</div>`;

function shareBox(c, form, fresh = false) {
  return `
    <div class="share ${fresh ? 'fresh' : ''}">
      ${fresh ? `<div class="share-title">✓ <b>${esc(c.name)}</b> için profil oluşturuldu. Şimdi linki gönder:</div>` : ''}
      <div class="link-box"><input readonly value="${esc(formLink(c))}" aria-label="Form linki"><button class="btn" data-copy="${esc(formLink(c))}">Kopyala</button></div>
      <a class="btn wa block" href="${waLink(c, form)}" target="_blank" rel="noopener">WhatsApp ile gönder</a>
    </div>`;
}

// ---------------------------------------------------------------------
//  Yönlendirme (#/ adresleri)
// ---------------------------------------------------------------------
let navId = 0;
let justCreated = null; // yeni oluşturulan profilin id'si (paylaş kutusunu göstermek için)

const routes = [
  [/^#?\/?$/, viewDashboard],
  [/^#\/new$/, viewNew],
  [/^#\/import$/, viewImport],
  [/^#\/form\/([\w-]+)$/, viewForm],
  [/^#\/edit\/([\w-]+)$/, viewEdit],
  [/^#\/contact\/([\w-]+)$/, viewContact],
  [/^#\/response\/([\w-]+)$/, viewResponse],
];

async function route() {
  const nav = ++navId;
  const paint = (html) => {
    if (nav !== navId) return false;
    app.innerHTML = html;
    return true;
  };
  app.onclick = app.oninput = app.onchange = app.onsubmit = null;
  const h = location.hash || '#/';
  for (const [re, view] of routes) {
    const m = h.match(re);
    if (!m) continue;
    try { await view(paint, ...m.slice(1)); }
    catch (e) { console.error(e); paint(`<div class="card error">Bir hata oluştu: ${esc(e.message)}</div>`); }
    return;
  }
  go('#/');
}

// Ortak tıklama işleri: kopyala butonları
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-copy]');
  if (b) { e.preventDefault(); copyText(b.dataset.copy); }
});

// ---------------------------------------------------------------------
//  Ana sayfa: formlar + son gelen yanıtlar
// ---------------------------------------------------------------------
async function viewDashboard(paint) {
  const [forms, contacts, metas] = await Promise.all([api.listForms(), api.listContacts(), api.listResponseMeta()]);
  const cName = Object.fromEntries(contacts.map((c) => [c.id, c.name]));
  const fTitle = Object.fromEntries(forms.map((f) => [f.id, f.title]));

  const formRows = forms.map((f) => {
    const cs = contacts.filter((c) => c.form_id === f.id).length;
    const rs = metas.filter((r) => r.form_id === f.id);
    const unread = rs.filter((r) => !r.is_read).length;
    return `
      <a class="row" href="#/form/${f.id}">
        <div class="row-main"><div class="row-title">${esc(f.title)}</div>
          <div class="muted small">${plural(cs, 'hoca')} · ${plural(rs.length, 'yanıt')}</div></div>
        ${unread ? `<span class="badge">${unread} yeni</span>` : ''}<span class="chev">›</span>
      </a>`;
  }).join('');

  const recent = metas.slice(0, 15).map((r) => `
    <a class="row ${r.is_read ? '' : 'unread'}" href="#/response/${r.id}">
      <div class="row-main"><div class="row-title">${esc(cName[r.contact_id] ?? '—')}</div>
        <div class="muted small">${esc(fTitle[r.form_id] ?? '')} · ${fmtDateTime(r.created_at)}</div></div>
      ${r.is_read ? '' : '<span class="badge">Yeni</span>'}<span class="chev">›</span>
    </a>`).join('');

  paint(`
    <div class="page-head"><h1>Formlarım</h1>
      <div class="actions mt0"><a class="btn" href="#/import">⤓ Dosyadan form yükle</a><a class="btn primary" href="#/new">+ Yeni form</a></div></div>
    ${forms.length ? `<div class="list">${formRows}</div>`
      : `<div class="empty">Henüz form yok.<br><a class="btn primary" href="#/new">İlk formunu oluştur</a></div>`}
    <h2>Son gelen yanıtlar</h2>
    ${metas.length ? `<div class="list">${recent}</div>` : '<div class="empty small">Henüz gelen yanıt yok. Bir forma girip hocaya link gönder.</div>'}
  `);
}

// ---------------------------------------------------------------------
//  Yeni form: şablon seç
// ---------------------------------------------------------------------
async function viewNew(paint) {
  paint(`
    <a class="back" href="#/">‹ Formlar</a>
    <h1>Yeni form</h1>
    <p class="muted">Nereden başlamak istersin? Sonra istediğin gibi düzenleyebilirsin.</p>
    <div class="list">
      <a class="row" href="#/import">
        <div class="row-main"><div class="row-title">⤓ Hazır formu dosyadan yükle</div><div class="muted small">PDF, Excel, Word ya da CSV yükle; sistem sorulara çevirsin</div></div>
        <span class="chev">›</span>
      </a>
      ${TEMPLATES.map((t, i) => `
        <button class="row" data-tpl="${i}">
          <div class="row-main"><div class="row-title">${esc(t.name)}</div><div class="muted small">${esc(t.hint)}</div></div>
          <span class="chev">›</span>
        </button>`).join('')}
    </div>`);
  app.onclick = async (e) => {
    const b = e.target.closest('[data-tpl]');
    if (!b) return;
    b.disabled = true;
    const f = await api.saveForm(TEMPLATES[+b.dataset.tpl].build());
    toast('Form oluşturuldu', 'ok');
    go(`#/form/${f.id}`);
  };
}

// ---------------------------------------------------------------------
//  Dışarıdan form yükleme (PDF / Excel / Word / CSV / metin)
// ---------------------------------------------------------------------
async function viewImport(paint) {
  const { ACCEPT } = await import('./importer.js');
  let draft = null;

  paint(`
    <a class="back" href="#/new">‹ Yeni form</a>
    <h1>Dosyadan form yükle</h1>
    <p class="muted">Elindeki hazır formu yükle. Sistem bölümleri, soruları, kutucukları ve “Diğer” seçeneklerini
      bulup siteye uygun hale getirir. Kaydetmeden önce görürsün, sonra istediğin gibi düzenleyebilirsin.</p>
    <label class="drop" id="drop">
      <input type="file" id="file" accept="${ACCEPT}" hidden>
      <span class="drop-icon">⤓</span>
      <b>Dosya seç ya da buraya sürükle</b>
      <span class="muted small">PDF · Excel (xlsx, xls, ods) · Word (docx) · CSV · TXT</span>
    </label>
    <details class="card paste">
      <summary><b>Ya da metni yapıştır</b> <span class="muted small">(Word, Google Form, e-posta…)</span></summary>
      <textarea id="paste" rows="8" placeholder="Form Başlığı&#10;&#10;1. Kişisel Bilgiler&#10;Adı Soyadı:&#10;Telefon:&#10;Bölüm: ☐ Biyoloji ☐ Kimya ☐ Diğer&#10;&#10;2. Talep&#10;Kullanım amacı? ☐ Eğitim ☐ Araştırma"></textarea>
      <div class="right"><button class="btn primary" id="paste-go">Forma çevir</button></div>
    </details>
    <div id="import-status"></div>
    <div id="import-result"></div>
  `);

  const status = $('#import-status');
  const result = $('#import-result');
  const setStatus = (html, kind = '') => (status.innerHTML = html ? `<div class="card ${kind}">${html}</div>` : '');

  const show = (form, source) => {
    draft = form;
    const pub = form.sections.filter((s) => !s.internal);
    const internal = form.sections.filter((s) => s.internal);
    const q = form.sections.flatMap((s) => s.fields).filter((f) => f.type !== 'info');
    const nChoice = q.filter((f) => isChoice(f.type)).length;
    setStatus('');
    result.innerHTML = `
      <section class="card import-sum">
        <div class="ok-text"><b>✓ ${esc(source)}</b> okundu.</div>
        <div class="stats">
          <span><b>${form.sections.length}</b> bölüm</span><span><b>${q.length}</b> soru</span><span><b>${nChoice}</b> seçimli soru</span>
        </div>
        <label class="field"><span class="lbl">Form başlığı</span><input id="imp-title" value="${esc(form.title)}" maxlength="150"></label>
        <p class="muted small">Aşağıda formun hocaya nasıl görüneceğini görüyorsun. Eksik ya da yanlış bir şey varsa
          “Oluştur” dedikten sonra açılan düzenleyicide düzeltebilirsin.</p>
        <div class="actions"><button class="btn primary" data-act="create">Formu oluştur ve düzenle</button>
          <button class="btn" data-act="reset">Başka dosya yükle</button></div>
      </section>
      <div class="preview-label">Önizleme · hocanın göreceği hali</div>
      <div class="preview">
        <header class="pub-head"><h1>${esc(form.title)}</h1>${form.description ? `<p>${esc(form.description)}</p>` : ''}</header>
        ${pub.map((s, i) => renderSectionCard(s, i + 1)).join('')}
        ${internal.map((s) => renderSectionCard(s, '•').replace('class="card sec"', 'class="card sec internal-card"')
          .replace('</h2>', ' <span class="tag">Sadece sen görürsün</span></h2>')).join('')}
      </div>`;
    wireInputs(result);
    result.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const run = async (label, fn) => {
    result.innerHTML = '';
    setStatus(`<span class="spinner"></span> ${esc(label)} okunuyor…`);
    try {
      show(await fn(), label);
    } catch (e) {
      console.error(e);
      draft = null;
      setStatus(`<b>Okunamadı:</b> ${esc(e.message)}`, 'error');
    }
  };

  const handleFile = (file) => {
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) return setStatus('<b>Dosya çok büyük.</b> En fazla 25 MB yükleyebilirsin.', 'error');
    run(file.name, async () => (await import('./importer.js')).importFile(file));
  };

  const drop = $('#drop');
  $('#file').onchange = (e) => { handleFile(e.target.files[0]); e.target.value = ''; };
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); handleFile(e.dataTransfer.files[0]); };
  $('#paste-go').onclick = () => {
    const text = $('#paste').value.trim();
    if (!text) return toast('Önce metni yapıştır', 'err');
    run('Yapıştırılan metin', async () => (await import('./importer.js')).importText(text));
  };

  app.onclick = async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'reset') {
      draft = null;
      result.innerHTML = '';
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (b.dataset.act === 'create' && draft) {
      draft.title = $('#imp-title').value.trim() || draft.title;
      b.disabled = true;
      try {
        const f = await api.saveForm(draft);
        toast('Form oluşturuldu. Kontrol edip kaydet.', 'ok');
        go(`#/edit/${f.id}`);
      } catch (err) {
        b.disabled = false;
        toast('Kaydedilemedi: ' + err.message, 'err');
      }
    }
  };
}

// ---------------------------------------------------------------------
//  Form sayfası: hocaya gönder + hoca profilleri
// ---------------------------------------------------------------------
async function viewForm(paint, id) {
  const [form, contacts, metas] = await Promise.all([api.getForm(id), api.listContacts(id), api.listResponseMeta({ formId: id })]);
  if (!form) return paint(notFound('Form'));

  const fresh = contacts.find((c) => c.id === justCreated);
  justCreated = null;

  const rows = contacts.map((c) => {
    const rs = metas.filter((r) => r.contact_id === c.id);
    const unread = rs.filter((r) => !r.is_read).length;
    return `
      <div class="row">
        <a class="row-main" href="#/contact/${c.id}">
          <div class="row-title">${esc(c.name)}</div>
          <div class="muted small">${rs.length ? `${plural(rs.length, 'form gönderdi')} · son: ${fmtDateTime(rs[0].created_at)}` : 'Henüz göndermedi'}</div>
        </a>
        ${unread ? `<span class="badge">${unread} yeni</span>` : ''}
        <div class="row-actions">
          <a class="icon-btn wa" href="${waLink(c, form)}" target="_blank" rel="noopener" title="WhatsApp ile gönder">WhatsApp</a>
          <button class="icon-btn" data-copy="${esc(formLink(c))}" title="Linki kopyala">Kopyala</button>
        </div>
      </div>`;
  }).join('');

  paint(`
    <a class="back" href="#/">‹ Formlar</a>
    <div class="page-head"><h1>${esc(form.title)}</h1></div>
    <div class="actions">
      <a class="btn" href="#/edit/${id}">Formu düzenle</a>
      <button class="btn" data-act="csv">Excel'e aktar</button>
      <button class="btn ghost-danger" data-act="del">Formu sil</button>
    </div>

    <section class="card">
      <h2 class="mt0">Formu bir hocaya gönder</h2>
      <p class="muted small">Hocanın adını yaz. Ona özel bir profil ve kalıcı bir link oluşur. Hoca bu linkten formu
        istediği kadar doldurup gönderebilir, hepsi bu profile kaydolur. Sen profili silene kadar link çalışır.</p>
      <form id="new-contact" class="inline-form">
        <input name="name" placeholder="Ör. Prof. Dr. Ayşe Yılmaz" required maxlength="120" autocomplete="off">
        <button class="btn primary">Profil oluştur</button>
      </form>
      ${fresh ? shareBox(fresh, form, true) : ''}
    </section>

    <h2>Hocalar <span class="muted">(${contacts.length})</span></h2>
    ${contacts.length ? `<div class="list">${rows}</div>` : '<div class="empty small">Henüz hoca eklenmedi.</div>'}
  `);

  $('#new-contact').onsubmit = async (e) => {
    e.preventDefault();
    const name = e.target.name.value.trim();
    if (!name) return;
    e.target.querySelector('button').disabled = true;
    const c = await api.createContact(id, name);
    justCreated = c.id;
    route();
  };

  app.onclick = async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'del') {
      if (!confirm(`"${form.title}" formu, tüm hoca profilleri ve gelen bütün yanıtlarla birlikte silinecek. Emin misin?`)) return;
      await api.deleteForm(id);
      toast('Form silindi');
      go('#/');
    }
    if (act === 'csv') exportCSV(form, contacts, await api.listResponses({ formId: id }));
  };
}

// ---------------------------------------------------------------------
//  Hoca profili: link + gönderdiği formlar
// ---------------------------------------------------------------------
async function viewContact(paint, id) {
  const c = await api.getContact(id);
  if (!c) return paint(notFound('Profil'));
  const [form, metas] = await Promise.all([api.getForm(c.form_id), api.listResponseMeta({ contactId: id })]);

  const rows = metas.map((r, i) => `
    <a class="row ${r.is_read ? '' : 'unread'}" href="#/response/${r.id}">
      <div class="row-main"><div class="row-title">Form #${metas.length - i}</div>
        <div class="muted small">${fmtDateTime(r.created_at)}</div></div>
      ${r.is_read ? '' : '<span class="badge">Yeni</span>'}<span class="chev">›</span>
    </a>`).join('');

  paint(`
    <a class="back" href="#/form/${form.id}">‹ ${esc(form.title)}</a>
    <div class="page-head"><h1>${esc(c.name)}</h1></div>
    <p class="muted small">Profil oluşturuldu: ${fmtDate(c.created_at)}</p>
    <section class="card"><h2 class="mt0">Hocanın linki</h2>${shareBox(c, form)}</section>
    <h2>Gönderilen formlar <span class="muted">(${metas.length})</span></h2>
    ${metas.length ? `<div class="list">${rows}</div>` : '<div class="empty small">Bu hoca henüz form göndermedi.</div>'}
    <div class="danger-zone">
      <button class="btn ghost-danger" data-act="del">Profili sil</button>
      <span class="muted small">Silinince link çalışmaz ve bu profile ait tüm formlar silinir.</span>
    </div>
  `);

  app.onclick = async (e) => {
    if (e.target.closest('[data-act]')?.dataset.act !== 'del') return;
    if (!confirm(`${c.name} profili ve gönderdiği ${metas.length} form silinecek. Link de çalışmayacak. Emin misin?`)) return;
    await api.deleteContact(id);
    toast('Profil silindi');
    go(`#/form/${form.id}`);
  };
}

// ---------------------------------------------------------------------
//  Gelen tek bir form
// ---------------------------------------------------------------------
async function viewResponse(paint, id) {
  const r = await api.getResponse(id);
  if (!r) return paint(notFound('Yanıt'));
  const c = await api.getContact(r.contact_id);
  if (!r.is_read) api.updateResponse(id, { is_read: true }).catch(() => {});

  const pub = r.sections.filter((s) => !s.internal);
  const internal = r.sections.filter((s) => s.internal);

  const secHTML = pub.map((s, i) => {
    const qs = s.fields.filter((f) => f.type !== 'info');
    const filled = qs.filter((f) => answerText(f, r.answers)).length;
    const note = r.answers[noteKey(s.id)];
    const items = qs.map((f) => {
      const list = answerList(f, r.answers);
      const txt = answerText(f, r.answers);
      const val = !txt ? '<span class="muted">—</span>'
        : list ? `<div class="chips">${list.map((x) => `<span class="chip">${esc(x)}</span>`).join('')}</div>`
        : esc(txt);
      return `<div class="qa ${txt ? '' : 'empty'}"><dt>${esc(f.label)}</dt><dd>${val}</dd></div>`;
    }).join('');
    return `
      <section class="card ans-sec ${filled || note ? '' : 'all-empty'}">
        <h3 class="sec-title"><span class="sec-num">${i + 1}</span><span>${esc(s.title)}</span>
          <span class="muted small count">${filled}/${qs.length}</span></h3>
        <dl>${items}</dl>
        <p class="muted small none-msg">Bu bölüm boş bırakılmış.</p>
        ${note ? `<div class="note-box"><div class="note-lbl">Hocanın notu</div><div class="pre">${esc(note)}</div></div>` : ''}
      </section>`;
  }).join('');

  const intHTML = internal.length ? `
    <form id="internal-form" class="card internal-card">
      <h2 class="mt0">İç kullanım / takip <span class="tag">Sadece sen görürsün</span></h2>
      ${internal.map((s) => `<h3>${esc(s.title)}</h3>${renderFields(s, r.internal ?? {}, 'int_', 'İç not')}`).join('')}
      <div class="right"><button class="btn primary">İç notları kaydet</button></div>
    </form>` : '';

  paint(`
    <a class="back" href="#/contact/${r.contact_id}">‹ ${esc(c?.name ?? 'Profil')}</a>
    <div class="page-head">
      <div><h1>${esc(c?.name ?? '—')}</h1><div class="muted">${esc(r.form_title)} · ${fmtDateTime(r.created_at)}</div></div>
    </div>
    <div class="actions no-print">
      <label class="toggle"><input type="checkbox" id="show-empty"> Boş alanları da göster</label>
      <button class="btn" data-act="print">Yazdır / PDF</button>
      <button class="btn ghost-danger" data-act="del">Sil</button>
    </div>
    <div id="answers" class="hide-empty">${secHTML}</div>
    ${intHTML}
  `);

  $('#show-empty').onchange = (e) => $('#answers').classList.toggle('hide-empty', !e.target.checked);
  const intForm = $('#internal-form');
  if (intForm) {
    wireInputs(intForm);
    intForm.onsubmit = async (e) => {
      e.preventDefault();
      await api.updateResponse(id, { internal: collectAnswers(intForm, internal, 'int_') });
      toast('İç notlar kaydedildi', 'ok');
    };
  }
  app.onclick = async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'print') window.print();
    if (act === 'del') {
      if (!confirm('Bu form yanıtı kalıcı olarak silinecek. Emin misin?')) return;
      await api.deleteResponse(id);
      toast('Yanıt silindi');
      go(`#/contact/${r.contact_id}`);
    }
  };
}

// ---------------------------------------------------------------------
//  Form düzenleyici
// ---------------------------------------------------------------------
async function viewEdit(paint, id) {
  const form = await api.getForm(id);
  if (!form) return paint(notFound('Form'));
  const d = structuredClone(form);
  let dirty = false;

  const typeOpts = (t) => Object.entries(FIELD_TYPES)
    .map(([k, v]) => `<option value="${k}"${k === t ? ' selected' : ''}>${v}</option>`).join('');
  const ck = (on) => (on ? ' checked' : '');

  const fieldEd = (f, si, fi) => `
    <div class="ed-field">
      <div class="ed-row">
        <input class="grow" data-s="${si}" data-f="${fi}" data-k="label" value="${esc(f.label)}" placeholder="${f.type === 'info' ? 'Bilgi yazısı' : 'Soru'}">
        <select data-s="${si}" data-f="${fi}" data-k="type">${typeOpts(f.type)}</select>
      </div>
      ${isChoice(f.type) ? `
        <textarea data-s="${si}" data-f="${fi}" data-k="options" rows="${Math.min(10, Math.max(3, f.options.length + 1))}" placeholder="Her satıra bir seçenek yaz">${esc(f.options.join('\n'))}</textarea>
        <label class="small"><input type="checkbox" data-s="${si}" data-f="${fi}" data-k="other"${ck(f.other)}> “Diğer” seçeneği ekle (hoca kendisi yazar)</label>` : ''}
      <div class="ed-row ed-foot">
        ${f.type === 'info' ? '<span></span>' : `<label class="small"><input type="checkbox" data-s="${si}" data-f="${fi}" data-k="required"${ck(f.required)}> Zorunlu</label>`}
        <div class="mini">
          <button type="button" data-act="f-up" data-s="${si}" data-f="${fi}" title="Yukarı">↑</button>
          <button type="button" data-act="f-down" data-s="${si}" data-f="${fi}" title="Aşağı">↓</button>
          <button type="button" data-act="f-del" data-s="${si}" data-f="${fi}" class="del">Sil</button>
        </div>
      </div>
    </div>`;

  const secEd = (s, si) => `
    <section class="card ed-sec ${s.internal ? 'internal-card' : ''}">
      <div class="ed-row">
        <span class="sec-num">${si + 1}</span>
        <input class="grow ed-sec-title" data-s="${si}" data-k="title" value="${esc(s.title)}" placeholder="Bölüm başlığı">
        <div class="mini">
          <button type="button" data-act="s-up" data-s="${si}" title="Yukarı">↑</button>
          <button type="button" data-act="s-down" data-s="${si}" title="Aşağı">↓</button>
          <button type="button" data-act="s-del" data-s="${si}" class="del">Sil</button>
        </div>
      </div>
      <input data-s="${si}" data-k="description" value="${esc(s.description)}" placeholder="Bölüm açıklaması (isteğe bağlı)">
      <div class="ed-flags">
        <label class="small"><input type="checkbox" data-s="${si}" data-k="notes"${ck(s.notes)}> Bölüm sonuna not alanı ekle</label>
        <label class="small"><input type="checkbox" data-s="${si}" data-k="internal"${ck(s.internal)}> Sadece ben göreyim (hocaya gösterme)</label>
      </div>
      <div class="ed-fields">${s.fields.map((f, fi) => fieldEd(f, si, fi)).join('')}</div>
      <button type="button" class="btn small" data-act="f-add" data-s="${si}">+ Soru ekle</button>
    </section>`;

  const draw = (focusSel) => {
    const y = window.scrollY;
    if (!paint(`
      <a class="back" href="#/form/${d.id}">‹ ${esc(form.title)}</a>
      <h1>Formu düzenle</h1>
      <p class="muted small">Değişiklikler daha önce gelmiş yanıtları bozmaz; her yanıt gönderildiği andaki haliyle saklanır.</p>
      <section class="card">
        <label class="field"><span class="lbl">Form başlığı</span><input data-k="title" value="${esc(d.title)}"></label>
        <label class="field"><span class="lbl">Açıklama (hoca formun en üstünde görür)</span><textarea data-k="description" rows="3">${esc(d.description)}</textarea></label>
      </section>
      ${d.sections.map(secEd).join('')}
      <button type="button" class="btn block" data-act="s-add">+ Bölüm ekle</button>
      <div class="savebar"><button type="button" class="btn" data-act="cancel">Vazgeç</button><button type="button" class="btn primary" data-act="save">Kaydet</button></div>
    `)) return;
    window.scrollTo(0, y);
    if (focusSel) $(focusSel)?.focus();
  };

  const move = (arr, i, dir) => {
    const j = i + dir;
    if (j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
  };

  draw();

  app.oninput = (e) => {
    const el = e.target;
    const k = el.dataset.k;
    if (!k) return;
    dirty = true;
    const s = el.dataset.s != null ? d.sections[+el.dataset.s] : null;
    const f = s && el.dataset.f != null ? s.fields[+el.dataset.f] : null;
    const obj = f || s || d;
    if (el.type === 'checkbox') obj[k] = el.checked;
    else if (k === 'options') obj.options = el.value.split('\n').map((x) => x.trim()).filter(Boolean);
    else obj[k] = el.value;
    if (k === 'type') {
      if (isChoice(f.type) && !f.options.length) f.options = ['Seçenek 1', 'Seçenek 2'];
      draw();
    }
    if (k === 'internal') draw();
  };

  app.onclick = async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    const si = +b.dataset.s;
    const fi = +b.dataset.f;
    const secs = d.sections;
    let focus = null;

    if (act === 'save') {
      if (!d.title.trim()) return toast('Form başlığı boş olamaz', 'err');
      const bad = secs.flatMap((s) => s.fields).find((f) => !f.label.trim());
      if (bad) return toast('Boş bırakılmış bir soru metni var', 'err');
      if (secs.flatMap((s) => s.fields).some((f) => isChoice(f.type) && !f.options.length && !f.other)) {
        return toast('Seçimli bir sorunun seçeneği yok', 'err');
      }
      b.disabled = true;
      await api.saveForm(d);
      dirty = false;
      toast('Kaydedildi', 'ok');
      return go(`#/form/${d.id}`);
    }
    if (act === 'cancel') {
      if (dirty && !confirm('Kaydedilmemiş değişiklikler silinsin mi?')) return;
      return go(`#/form/${d.id}`);
    }
    if (act === 's-add') {
      secs.push({ id: newId('s'), title: 'Yeni bölüm', description: '', internal: false, notes: true, fields: [] });
      focus = `[data-s="${secs.length - 1}"][data-k="title"]`;
    }
    if (act === 's-del') {
      if (!confirm(`"${secs[si].title}" bölümü ve içindeki sorular silinsin mi?`)) return;
      secs.splice(si, 1);
    }
    if (act === 's-up') move(secs, si, -1);
    if (act === 's-down') move(secs, si, 1);
    if (act === 'f-add') {
      secs[si].fields.push({ id: newId('f'), type: 'text', label: '', required: false, options: [], other: false });
      focus = `[data-s="${si}"][data-f="${secs[si].fields.length - 1}"][data-k="label"]`;
    }
    if (act === 'f-del') secs[si].fields.splice(fi, 1);
    if (act === 'f-up') move(secs[si].fields, fi, -1);
    if (act === 'f-down') move(secs[si].fields, fi, 1);
    dirty = true;
    draw(focus);
  };
}

// ---------------------------------------------------------------------
//  Excel (CSV) dışa aktarma
// ---------------------------------------------------------------------
function exportCSV(form, contacts, responses) {
  if (!responses.length) return toast('Bu forma henüz yanıt gelmedi', 'err');
  const cName = Object.fromEntries(contacts.map((c) => [c.id, c.name]));
  const cols = [['Hoca', (r) => cName[r.contact_id] ?? ''], ['Gönderim tarihi', (r) => fmtDateTime(r.created_at)]];
  for (const s of form.sections) {
    const src = (r) => (s.internal ? r.internal : r.answers) ?? {};
    for (const f of s.fields) {
      if (f.type !== 'info') cols.push([`${s.title} › ${f.label}`, (r) => answerText(f, src(r))]);
    }
    if (s.notes) cols.push([`${s.title} › Not`, (r) => src(r)[noteKey(s.id)] ?? '']);
  }
  const cell = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@]/.test(s)) s = "'" + s; // Excel formül enjeksiyonuna karşı
    return `"${s.replace(/"/g, '""')}"`;
  };
  const lines = [cols.map(([h]) => cell(h)).join(';'), ...responses.map((r) => cols.map(([, fn]) => cell(fn(r))).join(';'))];
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${form.title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')}-yanitlar.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------------------------------------------------------------------
//  Giriş ve başlangıç
// ---------------------------------------------------------------------
function showLogin() {
  app.innerHTML = `
    <form id="login" class="card login">
      <h1 class="mt0">Giriş</h1>
      <label class="field"><span class="lbl">E-posta</span><input type="email" name="email" required autocomplete="username"></label>
      <label class="field"><span class="lbl">Şifre</span><input type="password" name="password" required autocomplete="current-password"></label>
      <button class="btn primary block">Giriş yap</button>
      <p class="error-text" id="login-err"></p>
    </form>`;
  $('#login').onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button');
    btn.disabled = true;
    try {
      await api.signIn(e.target.email.value.trim(), e.target.password.value);
      location.reload();
    } catch (err) {
      $('#login-err').textContent = 'Giriş yapılamadı: ' + err.message;
      btn.disabled = false;
    }
  };
}

async function init() {
  if (DEMO) $('#demo-banner').hidden = false;
  let user;
  try { user = await api.getUser(); }
  catch (e) { app.innerHTML = `<div class="card error">Sunucuya bağlanılamadı: ${esc(e.message)}</div>`; return; }
  if (!user) return showLogin();

  $('#who').textContent = DEMO ? '' : user.email;
  const out = $('#logout');
  out.hidden = DEMO;
  out.onclick = async () => { await api.signOut(); location.reload(); };

  // İlk girişte mikroskop formu hazır olarak gelsin (bir kez; silinirse geri eklenmez)
  try {
    if (!(await api.isSeeded(user))) {
      if (!(await api.listForms()).length) await api.saveForm(TEMPLATES[0].build());
      await api.markSeeded();
    }
  } catch (e) { console.warn('Hazır form eklenemedi:', e); }

  window.addEventListener('hashchange', route);
  api.onNewResponse(() => {
    toast('Yeni bir form geldi!', 'ok');
    if (!/^#\/(edit|response)\//.test(location.hash)) route();
  });
  route();
}

init();
