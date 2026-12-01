-- =====================================================================
-- Louder Growth System — database schema, permissions and login by code
-- Run once in the Supabase SQL editor. Safe to re-run.
-- Replace the placeholder email at the bottom with the system manager's email.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- helper: normalise Israeli phone numbers ----------
create or replace function public.norm_phone(p text) returns text
language sql immutable as $$
  select case when d like '972%' then '0' || substr(d, 4) else d end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) x
$$;

-- ---------- data tables (each row = id + JSON document) ----------
create table if not exists public.biz (
  id text primary key, data jsonb not null default '{}', updated_at timestamptz not null default now(),
  biz_id text generated always as (id) stored);
create table if not exists public.biz_codes (
  id text primary key, data jsonb not null default '{}', updated_at timestamptz not null default now(),
  biz_id text generated always as (id) stored,
  code text generated always as (upper(data->>'code')) stored unique);
create table if not exists public.people (
  id text primary key, data jsonb not null default '{}', updated_at timestamptz not null default now(),
  biz_id text generated always as (data->>'bizId') stored,
  role text generated always as (data->>'role') stored,
  active boolean generated always as (coalesce((data->>'active')::boolean, true)) stored);
create table if not exists public.codes (
  id text primary key, data jsonb not null default '{}', updated_at timestamptz not null default now(),
  biz_id text generated always as (data->>'bizId') stored,
  code text generated always as (upper(data->>'code')) stored);
create unique index if not exists codes_biz_code on public.codes (biz_id, code);
create table if not exists public.leads (
  id text primary key, data jsonb not null default '{}', updated_at timestamptz not null default now(),
  biz_id text generated always as (data->>'bizId') stored,
  owner_id text generated always as (data->>'ownerId') stored,
  phone_norm text generated always as (public.norm_phone(data->>'phone')) stored,
  email_norm text generated always as (lower(nullif(data->>'email', ''))) stored);
create index if not exists leads_biz on public.leads (biz_id);
create table if not exists public.services (
  id text primary key, data jsonb not null default '{}', updated_at timestamptz not null default now(),
  biz_id text generated always as (data->>'bizId') stored);
create table if not exists public.objections (
  id text primary key, data jsonb not null default '{}', updated_at timestamptz not null default now(),
  biz_id text generated always as (data->>'bizId') stored,
  status text generated always as (data->>'status') stored,
  proposed_by text generated always as (data->>'proposedBy') stored);
create table if not exists public.forms (
  id text primary key, data jsonb not null default '{}', updated_at timestamptz not null default now(),
  biz_id text generated always as (data->>'bizId') stored);
create table if not exists public.responses (
  id text primary key, data jsonb not null default '{}', updated_at timestamptz not null default now(),
  biz_id text generated always as (data->>'bizId') stored,
  assignee_id text generated always as (data->>'assigneeId') stored,
  status text generated always as (data->>'status') stored);
create table if not exists public.goals (
  id text primary key, data jsonb not null default '{}', updated_at timestamptz not null default now(),
  biz_id text generated always as (data->>'bizId') stored,
  scope text generated always as (data->>'scope') stored,
  rep_id text generated always as (data->>'repId') stored);
create table if not exists public.cycles (
  id text primary key, data jsonb not null default '{}', updated_at timestamptz not null default now(),
  biz_id text generated always as (data->>'bizId') stored);
create table if not exists public.obs (
  id text primary key, data jsonb not null default '{}', updated_at timestamptz not null default now(),
  biz_id text generated always as (data->>'bizId') stored,
  rep_id text generated always as (data->>'repId') stored);
create table if not exists public.notes (
  id text primary key, data jsonb not null default '{}', updated_at timestamptz not null default now(),
  biz_id text generated always as (data->>'bizId') stored);

-- ---------- identity tables ----------
create table if not exists public.admin_emails (email text primary key);
create table if not exists public.sessions (
  uid uuid primary key, person_id text not null, created_at timestamptz not null default now());
create table if not exists public.login_log (
  id bigserial primary key, uid uuid, person_id text, biz_id text, ok boolean not null, at timestamptz not null default now());
create index if not exists login_log_uid_at on public.login_log (uid, at);
create index if not exists login_log_person on public.login_log (person_id, at desc);

-- ---------- who is calling ----------
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((auth.jwt()->>'is_anonymous')::boolean, false) = false
     and exists (select 1 from admin_emails a where lower(a.email) = lower(auth.jwt()->>'email'))
$$;
create or replace function public.my_pid() returns text
language sql stable security definer set search_path = public as $$
  select p.id from sessions s join people p on p.id = s.person_id
  where s.uid = auth.uid() and p.active limit 1
$$;
create or replace function public.my_biz() returns text
language sql stable security definer set search_path = public as $$
  select p.biz_id from sessions s join people p on p.id = s.person_id
  where s.uid = auth.uid() and p.active limit 1
$$;
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select p.role from sessions s join people p on p.id = s.person_id
  where s.uid = auth.uid() and p.active limit 1
$$;
create or replace function public.in_biz(b text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or (b is not null and b = public.my_biz())
$$;
create or replace function public.is_mgr(b text) returns boolean
language sql stable security definer set search_path = public as $$
  select b is not null and b = public.my_biz() and public.my_role() = 'manager'
$$;
create or replace function public.person_role(pid text) returns text
language sql stable security definer set search_path = public as $$
  select role from people where id = pid
$$;

-- ---------- login with business code + personal code ----------
create or replace function public.login(p_biz_code text, p_code text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_biz text; v_person people%rowtype; v_fails int;
begin
  if v_uid is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  select count(*) into v_fails from login_log where uid = v_uid and not ok and at > now() - interval '15 minutes';
  if v_fails >= 8 then raise exception 'too_many_attempts' using errcode = '54000'; end if;
  select biz_id into v_biz from biz_codes where code = upper(trim(p_biz_code));
  if v_biz is not null then
    select p.* into v_person from codes c join people p on p.id = c.id
    where c.biz_id = v_biz and c.code = upper(trim(p_code)) and p.active and p.biz_id = v_biz;
  end if;
  if v_person.id is null then
    insert into login_log(uid, person_id, biz_id, ok) values (v_uid, null, v_biz, false);
    return jsonb_build_object('ok', false);
  end if;
  insert into sessions(uid, person_id) values (v_uid, v_person.id)
    on conflict (uid) do update set person_id = excluded.person_id, created_at = now();
  insert into login_log(uid, person_id, biz_id, ok) values (v_uid, v_person.id, v_biz, true);
  return jsonb_build_object('ok', true, 'personId', v_person.id, 'bizId', v_biz, 'role', v_person.role);
end $$;
create or replace function public.logout() returns void
language sql volatile security definer set search_path = public as $$
  delete from sessions where uid = auth.uid()
$$;
create or replace function public.whoami() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('admin', public.is_admin(), 'personId', public.my_pid(), 'bizId', public.my_biz(), 'role', public.my_role())
$$;
-- duplicate check across the whole business, without exposing leads the caller cannot open
create or replace function public.find_dupes(p_biz text, p_phone text, p_email text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'name', l.data->>'name', 'stage', l.data->>'stage', 'ownerId', l.owner_id,
    'match', case when public.norm_phone(p_phone) <> '' and l.phone_norm = public.norm_phone(p_phone) then 'phone' else 'email' end)), '[]'::jsonb)
  from leads l
  where public.in_biz(p_biz) and l.biz_id = p_biz
    and ((public.norm_phone(p_phone) <> '' and l.phone_norm = public.norm_phone(p_phone))
      or (coalesce(p_email, '') <> '' and l.email_norm = lower(p_email)))
$$;
-- last successful login per person (admin and business manager)
create or replace function public.last_logins(p_biz text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(person_id, last_at), '{}'::jsonb) from (
    select person_id, max(at) as last_at from login_log
    where ok and biz_id = p_biz and (public.is_admin() or public.is_mgr(p_biz)) group by person_id) x
$$;

-- ---------- triggers ----------
create or replace function public.touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

-- business: a manager may only change diagnostic materials
create or replace function public.biz_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    new.data := old.data || jsonb_build_object('materials', coalesce(new.data->'materials', old.data->'materials'));
  end if;
  return new;
end $$;
-- people: nobody but the admin changes business or role; only managers (or admin) change a rep's active flag
create or replace function public.people_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    new.data := jsonb_set(new.data, '{bizId}', old.data->'bizId');
    new.data := jsonb_set(new.data, '{role}', old.data->'role');
    if not (public.is_mgr(old.biz_id) and old.role = 'rep') then
      new.data := case when old.data ? 'active' then jsonb_set(new.data, '{active}', old.data->'active') else new.data - 'active' end;
    end if;
  end if;
  return new;
end $$;
-- codes: always belong to the person's business; changing or deleting a code signs that person out everywhere
create or replace function public.codes_fix() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.data := jsonb_set(new.data, '{bizId}', to_jsonb((select biz_id from people where id = new.id)));
  new.data := jsonb_set(new.data, '{code}', to_jsonb(upper(trim(new.data->>'code'))));
  return new;
end $$;
create or replace function public.codes_revoke() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' or old.code is distinct from new.code then delete from sessions where person_id = old.id; end if;
  return coalesce(new, old);
end $$;
-- people deactivated: sign out
create or replace function public.people_revoke() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not new.active then delete from sessions where person_id = new.id; end if;
  return new;
end $$;
-- leads: a rep cannot hand a lead to someone else or move it to another business
create or replace function public.leads_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    new.data := jsonb_set(new.data, '{bizId}', old.data->'bizId');
    if public.my_role() = 'rep' then new.data := jsonb_set(new.data, '{ownerId}', old.data->'ownerId'); end if;
  end if;
  return new;
end $$;
-- questionnaire answers: frozen after submission
create or replace function public.responses_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    if old.status = 'submitted' then raise exception 'already_submitted' using errcode = '42501'; end if;
    new.data := jsonb_set(jsonb_set(jsonb_set(new.data, '{bizId}', old.data->'bizId'), '{assigneeId}', old.data->'assigneeId'), '{formId}', old.data->'formId');
  end if;
  return new;
end $$;

do $$ declare t text; begin
  foreach t in array array['biz','biz_codes','people','codes','leads','services','objections','forms','responses','goals','cycles','obs','notes'] loop
    execute format('drop trigger if exists touch on public.%I', t);
    execute format('create trigger touch before update on public.%I for each row execute function public.touch()', t);
  end loop;
end $$;
drop trigger if exists guard on public.biz;        create trigger guard before update on public.biz for each row execute function public.biz_guard();
drop trigger if exists guard on public.people;     create trigger guard before update on public.people for each row execute function public.people_guard();
drop trigger if exists revoke on public.people;    create trigger revoke after update on public.people for each row execute function public.people_revoke();
drop trigger if exists fix on public.codes;        create trigger fix before insert or update on public.codes for each row execute function public.codes_fix();
drop trigger if exists revoke on public.codes;     create trigger revoke after update or delete on public.codes for each row execute function public.codes_revoke();
drop trigger if exists guard on public.leads;      create trigger guard before update on public.leads for each row execute function public.leads_guard();
drop trigger if exists guard on public.responses;  create trigger guard before update on public.responses for each row execute function public.responses_guard();

-- ---------- row level security ----------
do $$ declare t text; begin
  foreach t in array array['biz','biz_codes','people','codes','leads','services','objections','forms','responses','goals','cycles','obs','notes','admin_emails','sessions','login_log'] loop
    execute format('alter table public.%I enable row level security', t);

    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
revoke all on public.admin_emails, public.sessions, public.login_log from authenticated;
grant select on public.login_log to authenticated;

create or replace function public.drop_policies(t text) returns void language plpgsql as $$
declare p record; begin
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
    execute format('drop policy %I on public.%I', p.policyname, t);
  end loop;
end $$;
select public.drop_policies(t) from unnest(array['biz','biz_codes','people','codes','leads','services','objections','forms','responses','goals','cycles','obs','notes','login_log']) t;

-- business
create policy sel on public.biz for select to authenticated using (public.in_biz(id));
create policy ins on public.biz for insert to authenticated with check (public.is_admin());
create policy upd on public.biz for update to authenticated using (public.is_admin() or public.is_mgr(id)) with check (public.is_admin() or public.is_mgr(id));
create policy del on public.biz for delete to authenticated using (public.is_admin());
create policy sel on public.biz_codes for select to authenticated using (public.in_biz(id));
create policy wr on public.biz_codes for all to authenticated using (public.is_admin()) with check (public.is_admin());
-- people
create policy sel on public.people for select to authenticated using (public.in_biz(biz_id));
create policy ins on public.people for insert to authenticated with check (public.is_admin() or (public.is_mgr(biz_id) and role = 'rep'));
create policy upd on public.people for update to authenticated
  using (public.is_admin() or (public.is_mgr(biz_id) and role = 'rep') or id = public.my_pid())
  with check (public.is_admin() or public.in_biz(biz_id));
create policy del on public.people for delete to authenticated using (public.is_admin());
-- access codes (never readable by reps)
create policy sel on public.codes for select to authenticated using (public.is_admin() or (public.is_mgr(biz_id) and public.person_role(id) = 'rep'));
create policy ins on public.codes for insert to authenticated with check (public.is_admin() or (public.is_mgr(biz_id) and public.person_role(id) = 'rep'));
create policy upd on public.codes for update to authenticated using (public.is_admin() or (public.is_mgr(biz_id) and public.person_role(id) = 'rep')) with check (public.is_admin() or public.is_mgr(biz_id));
create policy del on public.codes for delete to authenticated using (public.is_admin() or (public.is_mgr(biz_id) and public.person_role(id) = 'rep'));
-- leads: admin all, manager whole business, rep only own
create policy sel on public.leads for select to authenticated using (public.is_admin() or public.is_mgr(biz_id) or (biz_id = public.my_biz() and owner_id = public.my_pid()));
create policy ins on public.leads for insert to authenticated with check (public.is_admin() or public.is_mgr(biz_id) or (biz_id = public.my_biz() and owner_id = public.my_pid()));
create policy upd on public.leads for update to authenticated
  using (public.is_admin() or public.is_mgr(biz_id) or (biz_id = public.my_biz() and owner_id = public.my_pid()))
  with check (public.is_admin() or public.is_mgr(biz_id) or (biz_id = public.my_biz() and owner_id = public.my_pid()));
create policy del on public.leads for delete to authenticated using (public.is_admin() or public.is_mgr(biz_id));
-- services
create policy sel on public.services for select to authenticated using (public.in_biz(biz_id));
create policy wr on public.services for all to authenticated using (public.is_admin() or public.is_mgr(biz_id)) with check (public.is_admin() or public.is_mgr(biz_id));
-- objections: published answers for everyone in the business; field suggestions go to Ron
create policy sel on public.objections for select to authenticated using (public.is_admin() or (biz_id = public.my_biz() and (status = 'published' or proposed_by = public.my_pid() or public.my_role() = 'manager')));
create policy ins on public.objections for insert to authenticated with check (public.is_admin() or (biz_id = public.my_biz() and status = 'proposed' and proposed_by = public.my_pid()));
create policy upd on public.objections for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy del on public.objections for delete to authenticated using (public.is_admin());
-- questionnaire templates
create policy sel on public.forms for select to authenticated using (public.in_biz(biz_id));
create policy wr on public.forms for all to authenticated using (public.is_admin()) with check (public.is_admin());
-- questionnaire answers
create policy sel on public.responses for select to authenticated using (public.is_admin() or public.is_mgr(biz_id) or (biz_id = public.my_biz() and assignee_id = public.my_pid()));
create policy ins on public.responses for insert to authenticated with check (public.is_admin() or public.is_mgr(biz_id));
create policy upd on public.responses for update to authenticated
  using (public.is_admin() or public.is_mgr(biz_id) or (biz_id = public.my_biz() and assignee_id = public.my_pid()))
  with check (public.in_biz(biz_id));
create policy del on public.responses for delete to authenticated using (public.is_admin());
-- monthly goals: only Ron writes
create policy sel on public.goals for select to authenticated using (public.is_admin() or public.is_mgr(biz_id) or (biz_id = public.my_biz() and scope = 'rep' and rep_id = public.my_pid()));
create policy wr on public.goals for all to authenticated using (public.is_admin()) with check (public.is_admin());
-- improvement cycles
create policy sel on public.cycles for select to authenticated using (public.in_biz(biz_id));
create policy wr on public.cycles for all to authenticated using (public.is_admin()) with check (public.is_admin());
-- field observations
create policy sel on public.obs for select to authenticated using (public.is_admin() or public.is_mgr(biz_id) or (biz_id = public.my_biz() and rep_id = public.my_pid()));
create policy wr on public.obs for all to authenticated using (public.is_admin() or public.is_mgr(biz_id)) with check (public.is_admin() or public.is_mgr(biz_id));
-- private coaching notes: Ron only
create policy wr on public.notes for all to authenticated using (public.is_admin()) with check (public.is_admin());
-- login log: Ron only
create policy sel on public.login_log for select to authenticated using (public.is_admin());

-- ---------- functions callable by signed-in users ----------
revoke all on function public.login(text, text), public.logout(), public.whoami(), public.find_dupes(text, text, text), public.last_logins(text) from public, anon;
grant execute on function public.login(text, text), public.logout(), public.whoami(), public.find_dupes(text, text, text), public.last_logins(text) to authenticated;

-- ---------- files: private bucket, access follows the record the file belongs to ----------
-- path: <bizId>/<kind>/<recordId>/<file>   kind = lead | resp | mat | svc | obs
create or replace function public.can_see_file(p_name text, p_owner uuid) returns boolean
language plpgsql stable set search_path = public as $$
declare parts text[] := string_to_array(p_name, '/'); b text := parts[1]; k text := parts[2]; r text := parts[3];
begin
  if public.is_admin() then return true; end if;
  if not public.in_biz(b) then return false; end if;
  if p_owner = auth.uid() then return true; end if;
  return case k
    when 'lead' then exists (select 1 from leads where id = r and biz_id = b)
    when 'resp' then exists (select 1 from responses where id = r and biz_id = b)
    when 'svc'  then exists (select 1 from services where id = r and biz_id = b)
    when 'mat'  then exists (select 1 from biz where id = r and id = b)
    when 'obs'  then exists (select 1 from obs where id = r and biz_id = b)
    else false end;
end $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('files', 'files', false, 52428800, array[
  'application/pdf','image/png','image/jpeg','image/gif','image/webp','image/heic',
  'application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv','text/plain','audio/mpeg','audio/mp4','audio/x-m4a','audio/m4a','audio/wav','audio/x-wav','audio/ogg','audio/aac','audio/webm',
  'video/mp4','video/quicktime','video/webm'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists lgs_files_select on storage.objects;
drop policy if exists lgs_files_insert on storage.objects;
drop policy if exists lgs_files_delete on storage.objects;
create policy lgs_files_select on storage.objects for select to authenticated
  using (bucket_id = 'files' and public.can_see_file(name, owner));
create policy lgs_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'files' and public.in_biz(split_part(name, '/', 1)) and split_part(name, '/', 2) in ('lead','resp','mat','svc','obs'));
create policy lgs_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'files' and (public.is_admin() or owner = auth.uid()));

-- ---------- live updates ----------
do $$ declare t text; begin
  foreach t in array array['biz','biz_codes','people','codes','leads','services','objections','forms','responses','goals','cycles','obs','notes'] loop
    begin execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null; end;
  end loop;
end $$;

-- ---------- the system manager ----------
insert into public.admin_emails(email) values (lower('ADMIN_EMAIL_HERE')) on conflict do nothing;
