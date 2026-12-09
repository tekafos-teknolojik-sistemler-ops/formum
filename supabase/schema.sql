-- =====================================================================
--  FORMUM – Supabase veritabanı şeması
--  Supabase panelinde: SQL Editor → New query → bu dosyanın tamamını
--  yapıştır → RUN. (Birden fazla kez çalıştırmak güvenlidir.)
-- =====================================================================

-- 1) TABLOLAR ----------------------------------------------------------

-- Formlar (admin oluşturur)
create table if not exists public.forms (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title       text not null,
  description text not null default '',
  sections    jsonb not null default '[]'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Hoca profilleri: her profilin kalıcı, kendine özel bir linki (token) vardır
create table if not exists public.contacts (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  form_id     uuid not null references public.forms(id) on delete cascade,
  name        text not null,
  token       text not null unique default replace(gen_random_uuid()::text, '-', ''),
  created_at  timestamptz not null default now()
);

-- Gönderilen formlar (yanıtlar). Her gönderim ilgili hoca profiline bağlanır.
create table if not exists public.responses (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users(id) on delete cascade,
  form_id     uuid not null references public.forms(id) on delete cascade,
  contact_id  uuid not null references public.contacts(id) on delete cascade,
  form_title  text not null,
  sections    jsonb not null,                    -- gönderim anındaki form yapısı
  answers     jsonb not null default '{}'::jsonb, -- hocanın yanıtları
  internal    jsonb not null default '{}'::jsonb, -- adminin iç notları (hoca görmez)
  is_read     boolean not null default false,
  created_at  timestamptz not null default now()
);

create index if not exists contacts_form_idx      on public.contacts (form_id);
create index if not exists responses_form_idx     on public.responses (form_id, created_at desc);
create index if not exists responses_contact_idx  on public.responses (contact_id, created_at desc);

-- 2) GÜVENLİK (Row Level Security) ---------------------------------------
--  Giriş yapan kullanıcı yalnızca KENDİ formlarını, profillerini ve
--  yanıtlarını görebilir. Hocalar tablolara doğrudan erişemez; sadece
--  aşağıdaki iki fonksiyonu kullanabilir.

alter table public.forms     enable row level security;
alter table public.contacts  enable row level security;
alter table public.responses enable row level security;

revoke all on public.forms, public.contacts, public.responses from anon;

-- Giriş yapan kullanıcıya (admin) tablo erişimi. Yeni Supabase projelerinde
-- bu izinler otomatik verilmediği için açıkça veriyoruz; satırları yine RLS süzer.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.forms, public.contacts to authenticated;
grant select, update, delete on public.responses to authenticated;

drop policy if exists forms_owner on public.forms;
create policy forms_owner on public.forms
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists contacts_owner on public.contacts;
create policy contacts_owner on public.contacts
  for all to authenticated
  using (owner_id = auth.uid())
  with check (
    owner_id = auth.uid()
    and exists (select 1 from public.forms f where f.id = form_id and f.owner_id = auth.uid())
  );

drop policy if exists responses_select on public.responses;
create policy responses_select on public.responses
  for select to authenticated using (owner_id = auth.uid());

drop policy if exists responses_update on public.responses;
create policy responses_update on public.responses
  for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists responses_delete on public.responses;
create policy responses_delete on public.responses
  for delete to authenticated using (owner_id = auth.uid());

-- 3) HOCANIN KULLANDIĞI FONKSİYONLAR ------------------------------------

-- Linkteki token ile formu getirir (iç kullanım bölümleri hariç)
create or replace function public.get_public_form(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v record;
begin
  select ct.name as contact_name, f.title, f.description, f.sections
    into v
    from public.contacts ct
    join public.forms f on f.id = ct.form_id
   where ct.token = p_token;

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'contact_name', v.contact_name,
    'title',        v.title,
    'description',  v.description,
    'sections', coalesce((
        select jsonb_agg(s.elem order by s.idx)
          from jsonb_array_elements(v.sections) with ordinality as s(elem, idx)
         where coalesce((s.elem ->> 'internal')::boolean, false) = false
      ), '[]'::jsonb)
  );
end;
$$;

-- Hocanın doldurduğu formu kaydeder. Aynı link ile istenildiği kadar gönderilebilir.
create or replace function public.submit_response(p_token text, p_answers jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v      record;
  new_id uuid;
begin
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' then
    raise exception 'Geçersiz yanıt';
  end if;
  if octet_length(p_answers::text) > 200000 then
    raise exception 'Yanıt çok uzun';
  end if;

  select ct.id as contact_id, ct.owner_id, f.id as form_id, f.title, f.sections
    into v
    from public.contacts ct
    join public.forms f on f.id = ct.form_id
   where ct.token = p_token;

  if not found then
    raise exception 'Bu bağlantı artık geçerli değil';
  end if;

  insert into public.responses (owner_id, form_id, contact_id, form_title, sections, answers)
  values (v.owner_id, v.form_id, v.contact_id, v.title, v.sections, p_answers)
  returning id into new_id;

  return new_id;
end;
$$;

revoke all on function public.get_public_form(text)        from public;
revoke all on function public.submit_response(text, jsonb) from public;
grant execute on function public.get_public_form(text)        to anon, authenticated;
grant execute on function public.submit_response(text, jsonb) to anon, authenticated;

-- 4) CANLI BİLDİRİM: yeni yanıt gelince panel anında güncellensin --------
do $$
begin
  alter publication supabase_realtime add table public.responses;
exception when others then
  null; -- zaten ekliyse ya da yayın yoksa sorun değil
end;
$$;
