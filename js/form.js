// Hocanın açtığı form sayfası (form.html?k=PROFIL_LINKI)
import { api, DEMO } from './api.js';
import { esc, renderSectionCard, collectAnswers, validateAnswers, wireInputs } from './fields.js';

const app = document.getElementById('app');
const token = new URLSearchParams(location.search).get('k');
const draftKey = `formum_taslak_${token}`;

function message(title, text, extra = '') {
  app.innerHTML = `<div class="card msg"><h1>${esc(title)}</h1><p>${esc(text)}</p>${extra}</div>`;
}

function success() {
  window.scrollTo(0, 0);
  message('Teşekkürler!', 'Formunuz başarıyla iletildi.',
    '<button class="btn" id="again">Yeni bir form daha doldur</button>');
  document.getElementById('again').onclick = () => location.reload();
}

async function start() {
  if (!token) return message('Bağlantı eksik', 'Bu sayfayı size gönderilen linkten açmalısınız.');

  let data;
  try { data = await api.getPublicForm(token); }
  catch (e) { return message('Form yüklenemedi', `İnternet bağlantınızı kontrol edip sayfayı yenileyin. (${e.message})`); }
  if (!data) return message('Bağlantı geçersiz', 'Bu link artık geçerli değil. Lütfen formu size gönderen kişiyle iletişime geçin.');

  document.title = data.title;
  let draft = {};
  try { draft = JSON.parse(localStorage.getItem(draftKey)) || {}; } catch { /* taslak yok */ }

  app.innerHTML = `
    ${DEMO ? '<div class="demo-banner">Demo modu: bu form sadece bu tarayıcıda çalışır.</div>' : ''}
    <header class="pub-head">
      <h1>${esc(data.title)}</h1>
      ${data.contact_name ? `<p class="hello">Sayın ${esc(data.contact_name)},</p>` : ''}
      ${data.description ? `<p>${esc(data.description)}</p>` : ''}
      <p class="small dim">Yıldızlı (<span class="req">*</span>) alanlar zorunludur. Yazdıklarınız bu cihazda otomatik saklanır; sayfayı kapatsanız da kaybolmaz.</p>
    </header>
    <form id="pub-form" novalidate>
      ${data.sections.map((s, i) => renderSectionCard(s, i + 1, draft)).join('')}
      <div class="submit-bar">
        <span id="draft-state" class="small muted"></span>
        <button class="btn primary big" type="submit">Formu gönder</button>
      </div>
    </form>`;

  const form = document.getElementById('pub-form');
  const state = document.getElementById('draft-state');
  const btn = form.querySelector('button[type=submit]');
  wireInputs(form);

  let timer;
  form.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      localStorage.setItem(draftKey, JSON.stringify(collectAnswers(form, data.sections)));
      state.textContent = 'Taslak kaydedildi';
    }, 400);
  });

  form.onsubmit = async (e) => {
    e.preventDefault();
    const answers = collectAnswers(form, data.sections);
    const bad = validateAnswers(form, data.sections, answers);
    if (bad) {
      bad.scrollIntoView({ behavior: 'smooth', block: 'center' });
      state.textContent = 'Lütfen kırmızı alanları doldurun';
      return;
    }
    if (!Object.keys(answers).length) {
      state.textContent = 'Form boş görünüyor';
      return;
    }
    btn.disabled = true;
    btn.textContent = 'Gönderiliyor…';
    try {
      await api.submitResponse(token, answers);
      clearTimeout(timer);
      localStorage.removeItem(draftKey);
      success();
    } catch (err) {
      btn.disabled = false;
      btn.textContent = 'Formu gönder';
      alert(`Gönderilemedi: ${err.message}\n\nİnternet bağlantınızı kontrol edip tekrar deneyin. Yazdıklarınız kaybolmadı.`);
    }
  };
}

start();
