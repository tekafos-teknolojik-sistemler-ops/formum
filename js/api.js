// Veri katmanı: Supabase ayarlıysa onu, değilse tarayıcıda çalışan demo modunu kullanır.
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const DEMO = !(SUPABASE_URL && SUPABASE_KEY);

const META_COLS = 'id, form_id, contact_id, is_read, created_at';

// ---------------------------------------------------------------------
//  SUPABASE
// ---------------------------------------------------------------------
let sbPromise = null;
function sb() {
  if (!sbPromise) {
    sbPromise = import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm')
      .then(({ createClient }) => createClient(SUPABASE_URL, SUPABASE_KEY));
  }
  return sbPromise;
}
function ok({ data, error }) {
  if (error) throw new Error(error.message);
  return data;
}

const supa = {
  async getUser() {
    const c = await sb();
    const { data } = await c.auth.getSession();
    return data.session?.user ?? null;
  },
  async signIn(email, password) {
    const c = await sb();
    ok(await c.auth.signInWithPassword({ email, password }));
  },
  async signOut() {
    const c = await sb();
    await c.auth.signOut();
  },
  // Hazır formun hesaba bir kez eklendiğini hatırlar (silinirse geri gelmez)
  async isSeeded(user) { return !!user?.user_metadata?.formum_seeded; },
  async markSeeded() {
    const c = await sb();
    await c.auth.updateUser({ data: { formum_seeded: true } });
  },

  async listForms() {
    const c = await sb();
    return ok(await c.from('forms').select('*').order('created_at', { ascending: false }));
  },
  async getForm(id) {
    const c = await sb();
    return ok(await c.from('forms').select('*').eq('id', id).maybeSingle());
  },
  async saveForm(form) {
    const c = await sb();
    const row = { title: form.title, description: form.description, sections: form.sections };
    if (form.id) {
      row.updated_at = new Date().toISOString();
      return ok(await c.from('forms').update(row).eq('id', form.id).select().single());
    }
    return ok(await c.from('forms').insert(row).select().single());
  },
  async deleteForm(id) {
    const c = await sb();
    ok(await c.from('forms').delete().eq('id', id));
  },

  async listContacts(formId) {
    const c = await sb();
    let q = c.from('contacts').select('*').order('created_at', { ascending: false });
    if (formId) q = q.eq('form_id', formId);
    return ok(await q);
  },
  async getContact(id) {
    const c = await sb();
    return ok(await c.from('contacts').select('*').eq('id', id).maybeSingle());
  },
  async createContact(formId, name) {
    const c = await sb();
    return ok(await c.from('contacts').insert({ form_id: formId, name }).select().single());
  },
  async deleteContact(id) {
    const c = await sb();
    ok(await c.from('contacts').delete().eq('id', id));
  },

  async listResponseMeta({ formId, contactId } = {}) {
    const c = await sb();
    let q = c.from('responses').select(META_COLS).order('created_at', { ascending: false });
    if (formId) q = q.eq('form_id', formId);
    if (contactId) q = q.eq('contact_id', contactId);
    return ok(await q);
  },
  async listResponses({ formId }) {
    const c = await sb();
    return ok(await c.from('responses').select('*').eq('form_id', formId).order('created_at', { ascending: false }));
  },
  async getResponse(id) {
    const c = await sb();
    return ok(await c.from('responses').select('*').eq('id', id).maybeSingle());
  },
  async updateResponse(id, patch) {
    const c = await sb();
    ok(await c.from('responses').update(patch).eq('id', id));
  },
  async deleteResponse(id) {
    const c = await sb();
    ok(await c.from('responses').delete().eq('id', id));
  },

  // Hocanın kullandığı (giriş gerektirmeyen) çağrılar
  async getPublicForm(token) {
    const c = await sb();
    return ok(await c.rpc('get_public_form', { p_token: token }));
  },
  async submitResponse(token, answers) {
    const c = await sb();
    return ok(await c.rpc('submit_response', { p_token: token, p_answers: answers }));
  },

  async onNewResponse(cb) {
    const c = await sb();
    c.channel('yeni-yanitlar')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'responses' }, (p) => cb(p.new))
      .subscribe();
  },
};

// ---------------------------------------------------------------------
//  DEMO (localStorage) – Supabase kurulmadan denemek için
// ---------------------------------------------------------------------
const KEY = 'formum_demo_v1';
const load = () => {
  try { return JSON.parse(localStorage.getItem(KEY)) || { forms: [], contacts: [], responses: [] }; }
  catch { return { forms: [], contacts: [], responses: [] }; }
};
const save = (db) => localStorage.setItem(KEY, JSON.stringify(db));
const now = () => new Date().toISOString();
const uuid = () => crypto.randomUUID();
const newest = (a, b) => b.created_at.localeCompare(a.created_at);
const copy = (x) => (x == null ? null : structuredClone(x));
const meta = ({ id, form_id, contact_id, is_read, created_at }) => ({ id, form_id, contact_id, is_read, created_at });

const demo = {
  async getUser() { return { email: 'demo' }; },
  async signIn() {},
  async signOut() {},
  async isSeeded() { return localStorage.getItem(`${KEY}_seeded`) === '1'; },
  async markSeeded() { localStorage.setItem(`${KEY}_seeded`, '1'); },

  async listForms() { return load().forms.sort(newest); },
  async getForm(id) { return copy(load().forms.find((f) => f.id === id)); },
  async saveForm(form) {
    const db = load();
    let f = db.forms.find((x) => x.id === form.id);
    const fields = { title: form.title, description: form.description, sections: copy(form.sections) };
    if (f) Object.assign(f, fields, { updated_at: now() });
    else db.forms.push((f = { id: uuid(), ...fields, created_at: now(), updated_at: now() }));
    save(db);
    return copy(f);
  },
  async deleteForm(id) {
    const db = load();
    db.forms = db.forms.filter((f) => f.id !== id);
    db.contacts = db.contacts.filter((c) => c.form_id !== id);
    db.responses = db.responses.filter((r) => r.form_id !== id);
    save(db);
  },

  async listContacts(formId) {
    return load().contacts.filter((c) => !formId || c.form_id === formId).sort(newest);
  },
  async getContact(id) { return copy(load().contacts.find((c) => c.id === id)); },
  async createContact(formId, name) {
    const db = load();
    const c = { id: uuid(), form_id: formId, name, token: uuid().replaceAll('-', ''), created_at: now() };
    db.contacts.push(c);
    save(db);
    return c;
  },
  async deleteContact(id) {
    const db = load();
    db.contacts = db.contacts.filter((c) => c.id !== id);
    db.responses = db.responses.filter((r) => r.contact_id !== id);
    save(db);
  },

  async listResponseMeta({ formId, contactId } = {}) {
    return load().responses
      .filter((r) => (!formId || r.form_id === formId) && (!contactId || r.contact_id === contactId))
      .sort(newest).map(meta);
  },
  async listResponses({ formId }) {
    return load().responses.filter((r) => r.form_id === formId).sort(newest);
  },
  async getResponse(id) { return copy(load().responses.find((r) => r.id === id)); },
  async updateResponse(id, patch) {
    const db = load();
    const r = db.responses.find((x) => x.id === id);
    if (r) Object.assign(r, copy(patch));
    save(db);
  },
  async deleteResponse(id) {
    const db = load();
    db.responses = db.responses.filter((r) => r.id !== id);
    save(db);
  },

  async getPublicForm(token) {
    const db = load();
    const c = db.contacts.find((x) => x.token === token);
    const f = c && db.forms.find((x) => x.id === c.form_id);
    if (!f) return null;
    return { contact_name: c.name, title: f.title, description: f.description, sections: f.sections.filter((s) => !s.internal) };
  },
  async submitResponse(token, answers) {
    const db = load();
    const c = db.contacts.find((x) => x.token === token);
    const f = c && db.forms.find((x) => x.id === c.form_id);
    if (!f) throw new Error('Bu bağlantı artık geçerli değil');
    const r = {
      id: uuid(), form_id: f.id, contact_id: c.id, form_title: f.title, sections: copy(f.sections),
      answers: copy(answers), internal: {}, is_read: false, created_at: now(),
    };
    db.responses.push(r);
    save(db);
    return r.id;
  },

  // Aynı tarayıcıdaki başka sekmede form gönderilince haber verir
  async onNewResponse(cb) {
    let known = new Set(load().responses.map((r) => r.id));
    window.addEventListener('storage', (e) => {
      if (e.key !== KEY) return;
      const all = load().responses;
      all.filter((r) => !known.has(r.id)).forEach(cb);
      known = new Set(all.map((r) => r.id));
    });
  },
};

export const api = DEMO ? demo : supa;
