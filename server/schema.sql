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
alter table public.sessions add column if not exists last_seen timestamptz not null default now();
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
-- authenticator-app step for the admin: turned off at Ron's request (2026-12-01).
-- To turn it back on: add  and coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2'  to is_admin(),
-- and make this function return true when that is missing. The app already supports the QR flow.
create or replace function public.admin_needs_mfa() returns boolean
language sql stable security definer set search_path = public as $$
  select false
$$;
create or replace function public.my_pid() returns text
language sql stable security definer set search_path = public as $$
  select p.id from sessions s join people p on p.id = s.person_id
  where s.uid = auth.uid() and p.active and s.last_seen > now() - interval '14 days' limit 1
$$;
create or replace function public.my_biz() returns text
language sql stable security definer set search_path = public as $$
  select p.biz_id from sessions s join people p on p.id = s.person_id
  where s.uid = auth.uid() and p.active and s.last_seen > now() - interval '14 days' limit 1
$$;
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select p.role from sessions s join people p on p.id = s.person_id
  where s.uid = auth.uid() and p.active and s.last_seen > now() - interval '14 days' limit 1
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
    on conflict (uid) do update set person_id = excluded.person_id, created_at = now(), last_seen = now();
  insert into login_log(uid, person_id, biz_id, ok) values (v_uid, v_person.id, v_biz, true);
  return jsonb_build_object('ok', true, 'personId', v_person.id, 'bizId', v_biz, 'role', v_person.role);
end $$;
create or replace function public.logout() returns void
language sql volatile security definer set search_path = public as $$
  delete from sessions where uid = auth.uid()
$$;
create or replace function public.whoami() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('admin', public.is_admin(), 'adminMfa', public.admin_needs_mfa(), 'personId', public.my_pid(), 'bizId', public.my_biz(), 'role', public.my_role())
$$;
-- keeps a device signed in while it is used; after 14 idle days the codes are needed again
create or replace function public.heartbeat() returns jsonb
language plpgsql volatile security definer set search_path = public as $$
begin
  update sessions set last_seen = now() where uid = auth.uid() and last_seen > now() - interval '14 days' and last_seen < now() - interval '10 minutes';
  return public.whoami();
end $$;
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
    -- managers may change only diagnostic materials and the reps' daily call mission (1–100)
    new.data := old.data || jsonb_strip_nulls(jsonb_build_object('materials', coalesce(new.data->'materials', old.data->'materials'),
      'dailyCalls', case when jsonb_typeof(new.data->'dailyCalls') = 'number' and (new.data->>'dailyCalls')::numeric between 1 and 100
                         then to_jsonb((new.data->>'dailyCalls')::int) else old.data->'dailyCalls' end));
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
create policy del on public.leads for delete to authenticated using (public.is_admin() or public.is_mgr(biz_id) or (public.my_role() = 'rep' and public.in_biz(biz_id) and owner_id = public.my_pid()));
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
-- monthly goals: Ron and the business manager write
create policy sel on public.goals for select to authenticated using (public.is_admin() or public.is_mgr(biz_id) or (biz_id = public.my_biz() and scope = 'rep' and rep_id = public.my_pid()));
create policy wr on public.goals for all to authenticated using (public.is_admin() or public.is_mgr(biz_id)) with check (public.is_admin() or public.is_mgr(biz_id));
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
revoke all on function public.login(text, text), public.logout(), public.whoami(), public.heartbeat(), public.find_dupes(text, text, text), public.last_logins(text) from public, anon;
grant execute on function public.login(text, text), public.logout(), public.whoami(), public.heartbeat(), public.find_dupes(text, text, text), public.last_logins(text) to authenticated;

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

-- =====================================================================
-- Part 2: safe parallel editing, error log, backup marker, feedback,
-- goal history, notifications (bell + phone push) with quiet hours
-- =====================================================================

-- ---------- leads: refuse stale writes (two people saving the same lead at once) ----------
create or replace function public.leads_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce((new.data->>'rev')::int, 0) <= coalesce((old.data->>'rev')::int, 0) then
    raise exception 'stale_write' using errcode = '40001';
  end if;
  if not public.is_admin() then
    new.data := jsonb_set(new.data, '{bizId}', old.data->'bizId');
    if public.my_role() = 'rep' then new.data := jsonb_set(new.data, '{ownerId}', old.data->'ownerId'); end if;
  end if;
  return new;
end $$;

-- ---------- error log (written by every signed-in device, read by Ron) ----------
create table if not exists public.client_errors (
  id bigserial primary key, at timestamptz not null default now(), uid uuid default auth.uid(),
  person_id text, msg text, stack text, url text, ua text);
create or replace function public.client_errors_fix() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.uid := auth.uid(); new.person_id := coalesce(public.my_pid(), case when public.is_admin() then 'admin' end); new.at := now();
  new.msg := left(new.msg, 500); new.stack := left(new.stack, 2000); new.url := left(new.url, 300); new.ua := left(new.ua, 300);
  if (select count(*) from client_errors where uid = auth.uid() and at > now() - interval '1 hour') >= 50 then return null; end if;
  return new;
end $$;
drop trigger if exists fix on public.client_errors;
create trigger fix before insert on public.client_errors for each row execute function public.client_errors_fix();

-- ---------- small admin settings (last backup time) ----------
create table if not exists public.admin_meta (
  id text primary key, data jsonb not null default '{}', updated_at timestamptz not null default now());

-- ---------- feedback about the system (reps and managers → Ron) ----------
create table if not exists public.feedback (
  id text primary key, data jsonb not null default '{}', updated_at timestamptz not null default now(),
  biz_id text generated always as (data->>'bizId') stored,
  by_id text generated always as (data->>'by') stored);

-- ---------- goals: keep a history of every change ----------
create or replace function public.goals_history() returns trigger language plpgsql security definer set search_path = public as $$
declare h jsonb;
begin
  h := jsonb_build_object('at', now(), 'by', coalesce(public.my_pid(), 'admin'), 'target', new.data->'target', 'metric', new.data->'metric', 'archived', coalesce(new.data->'archived', 'false'::jsonb));
  if tg_op = 'UPDATE' then
    if old.data->'target' is not distinct from new.data->'target' and old.data->'metric' is not distinct from new.data->'metric'
       and coalesce(old.data->'archived', 'false'::jsonb) = coalesce(new.data->'archived', 'false'::jsonb) then
      new.data := jsonb_set(new.data, '{history}', coalesce(old.data->'history', '[]'::jsonb)); return new;
    end if;
    new.data := jsonb_set(new.data, '{history}', coalesce(old.data->'history', '[]'::jsonb) || jsonb_build_array(h));
  else
    new.data := jsonb_set(new.data, '{history}', jsonb_build_array(h));
  end if;
  return new;
end $$;
drop trigger if exists history on public.goals;
create trigger history before insert or update on public.goals for each row execute function public.goals_history();

-- ---------- notifications ----------
create table if not exists public.notifications (
  id bigserial primary key, biz_id text, recipient text not null, kind text not null,
  title text not null, body text, link text, created_at timestamptz not null default now(),
  read_at timestamptz, push_state text not null default 'pending', dedupe text unique);
create index if not exists notifications_recipient on public.notifications (recipient, created_at desc);
create index if not exists notifications_push on public.notifications (push_state) where push_state = 'pending';
create table if not exists public.push_subs (
  endpoint text primary key, recipient text not null, p256dh text not null, auth text not null,
  ua text, created_at timestamptz not null default now());
create table if not exists public.push_config (k text primary key, v text not null);
insert into public.push_config(k, v) values ('cron_token', encode(gen_random_bytes(24), 'hex')) on conflict do nothing;
insert into public.push_config(k, v) values ('fn_url', 'https://PROJECT_REF_HERE.supabase.co/functions/v1/lgs-push') on conflict (k) do update set v = excluded.v;

-- only the read mark can be changed by the person who owns the notification
create or replace function public.notifications_guard() returns trigger language plpgsql as $$
begin
  if current_user = 'authenticated' then
    new := old; new.read_at := coalesce(old.read_at, now());
  end if;
  return new;
end $$;
drop trigger if exists guard on public.notifications;
create trigger guard before update on public.notifications for each row execute function public.notifications_guard();

-- default rules; Ron overrides them per business in biz.data.notifRules
create or replace function public.lgs_rule(p_biz text, p_key text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_build_object(
    'due', '{"on":true,"minutes":15}'::jsonb, 'overdue', '{"on":true}'::jsonb, 'assigned', '{"on":true}'::jsonb,
    'objAnswer', '{"on":true}'::jsonb, 'obsFeedback', '{"on":true}'::jsonb, 'morning', '{"on":true,"time":"08:30"}'::jsonb,
    'noResp', '{"on":true,"minutes":60}'::jsonb, 'overdueDay', '{"on":true,"hours":24}'::jsonb, 'noClose', '{"on":true,"calls":10}'::jsonb,
    'goalSteps', '{"on":true}'::jsonb, 'weekly', '{"on":true}'::jsonb, 'objNew', '{"on":true}'::jsonb, 'files', '{"on":true}'::jsonb,
    'forms', '{"on":true}'::jsonb, 'bizOverdue', '{"on":true,"count":5}'::jsonb, 'review', '{"on":true}'::jsonb,
    'goalChange', '{"on":true}'::jsonb, 'feedback', '{"on":true}'::jsonb, 'quiet', '{"on":true}'::jsonb, 'teamWin', '{"on":true}'::jsonb, 'leadDeleted', '{"on":true}'::jsonb, 'repStats', '{"on":true}'::jsonb, 'monthly', '{"on":true}'::jsonb
  )->p_key, '{}'::jsonb) || coalesce((select data->'notifRules'->p_key from biz where id = p_biz), '{}'::jsonb)
$$;
create or replace function public.rule_on(p_biz text, p_key text) returns boolean
language sql stable as $$ select coalesce((public.lgs_rule(p_biz, p_key)->>'on')::boolean, true) $$;

create or replace function public.notif_add(p_biz text, p_to text, p_kind text, p_title text, p_body text, p_link text, p_dedupe text) returns void
language sql volatile security definer set search_path = public as $$
  insert into notifications(biz_id, recipient, kind, title, body, link, dedupe)
  select p_biz, p_to, p_kind, left(p_title, 140), left(p_body, 400), p_link, p_dedupe
  where p_to is not null and (p_to = 'admin' or exists (select 1 from people where id = p_to and active))
  on conflict (dedupe) do nothing
$$;
create or replace function public.notif_mgrs(p_biz text, p_kind text, p_title text, p_body text, p_link text, p_dedupe text, p_skip text default null) returns void
language plpgsql volatile security definer set search_path = public as $$
declare m record;
begin
  for m in select id from people where biz_id = p_biz and role = 'manager' and active and id is distinct from p_skip loop
    perform public.notif_add(p_biz, m.id, p_kind, p_title, p_body, p_link, p_dedupe || ':' || m.id);
  end loop;
end $$;
create or replace function public.biz_name(p_biz text) returns text language sql stable security definer set search_path = public as $$ select coalesce(data->>'name', '') from biz where id = p_biz $$;
create or replace function public.person_name(p_id text) returns text language sql stable security definer set search_path = public as $$ select coalesce((select data->>'name' from people where id = p_id), 'רון') $$;

-- immediate delivery after a user action (the 5-minute clock is the safety net)
create or replace function public.push_kick() returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if current_setting('lgs.no_kick', true) = '1' then return; end if;
  if to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then return; end if;
  perform net.http_post(
    url := (select v from push_config where k = 'fn_url'),
    body := '{}'::jsonb, params := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-token', (select v from push_config where k = 'cron_token')),
    timeout_milliseconds := 8000);
exception when others then null;
end $$;
create or replace function public.notifications_kick() returns trigger language plpgsql security definer set search_path = public as $$
begin perform public.push_kick(); return null; end $$;
drop trigger if exists kick on public.notifications;
create trigger kick after insert on public.notifications for each statement execute function public.notifications_kick();

-- ---------- event notifications ----------
create or replace function public.ev_leads() returns trigger language plpgsql security definer set search_path = public as $$
declare actor text := public.my_pid(); n_old int; n_new int; closer text; p record;
begin
  if coalesce(new.data->>'imported', 'false') = 'true' and tg_op = 'INSERT' then return null; end if;
  if new.owner_id is not null and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id)
     and new.owner_id is distinct from actor and public.rule_on(new.biz_id, 'assigned') then
    perform public.notif_add(new.biz_id, new.owner_id, 'assigned', 'ליד חדש שויך אליך', new.data->>'name', '#lead-' || new.id, 'assigned:' || new.id || ':' || new.owner_id);
  end if;
  -- a deal was closed: cheer the whole team (no customer name, no amount)
  if public.lead_kind(new.data, (select data->'stages' from biz where id = new.biz_id)) = 'won'
     and (tg_op = 'INSERT' or public.lead_kind(old.data, (select data->'stages' from biz where id = new.biz_id)) <> 'won')
     and public.rule_on(new.biz_id, 'teamWin') then
    closer := coalesce(new.data->>'closedBy', actor, new.owner_id);
    for p in select id from people where biz_id = new.biz_id and active and id is distinct from closer loop
      perform public.notif_add(new.biz_id, p.id, 'teamWin', public.person_name(closer) || ' סגר/ה עסקה', 'עוד סגירה לצוות. כל הכבוד.', '#today', 'win:' || new.id || ':' || coalesce(new.data->>'closedAt', '') || ':' || p.id);
    end loop;
  end if;
  n_new := coalesce(jsonb_array_length(new.data->'files'), 0);
  n_old := case when tg_op = 'UPDATE' then coalesce(jsonb_array_length(old.data->'files'), 0) else 0 end;
  if n_new > n_old and not public.is_admin() and public.rule_on(new.biz_id, 'files') then
    perform public.notif_add(new.biz_id, 'admin', 'file', 'קובץ חדש ב' || public.biz_name(new.biz_id), public.person_name(actor) || ' צירף/ה קובץ לפנייה ' || coalesce(new.data->>'name', ''), '#lead-' || new.id, 'file:' || new.id || ':' || n_new);
  end if;
  return null;
end $$;
drop trigger if exists ev on public.leads;
create trigger ev after insert or update on public.leads for each row execute function public.ev_leads();

create or replace function public.ev_biz() returns trigger language plpgsql security definer set search_path = public as $$
declare a int; b int;
begin
  select coalesce(sum(jsonb_array_length(coalesce(m->'files', '[]'))), 0) into a from jsonb_array_elements(coalesce(new.data->'materials', '[]')) m;
  select coalesce(sum(jsonb_array_length(coalesce(m->'files', '[]'))), 0) into b from jsonb_array_elements(coalesce(old.data->'materials', '[]')) m;
  if a > b and not public.is_admin() and public.rule_on(new.id, 'files') then
    perform public.notif_add(new.id, 'admin', 'file', 'חומר אבחון חדש ב' || coalesce(new.data->>'name', ''), public.person_name(public.my_pid()) || ' צירף/ה חומר לבקשה שלך', '#biz', 'mat:' || new.id || ':' || a);
  end if;
  return null;
end $$;
drop trigger if exists ev on public.biz;
create trigger ev after update on public.biz for each row execute function public.ev_biz();

create or replace function public.ev_objections() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and new.status = 'proposed' and public.rule_on(new.biz_id, 'objNew') then
    perform public.notif_add(new.biz_id, 'admin', 'objNew', 'התנגדות חדשה מהשטח · ' || public.biz_name(new.biz_id), '״' || coalesce(new.data->>'says', '') || '״ — ' || public.person_name(new.proposed_by), '#objections', 'objnew:' || new.id);
  elsif tg_op = 'UPDATE' and old.status = 'proposed' and new.status = 'published' and new.proposed_by is not null and public.rule_on(new.biz_id, 'objAnswer') then
    perform public.notif_add(new.biz_id, new.proposed_by, 'objAnswer', 'פורסמה תשובה להתנגדות שהצעת', '״' || coalesce(new.data->>'says', '') || '״', '#objections', 'objans:' || new.id);
  end if;
  return null;
end $$;
drop trigger if exists ev on public.objections;
create trigger ev after insert or update on public.objections for each row execute function public.ev_objections();

create or replace function public.ev_responses() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'submitted' and old.status is distinct from 'submitted' and public.rule_on(new.biz_id, 'forms') then
    perform public.notif_add(new.biz_id, 'admin', 'form', 'שאלון הוגש · ' || public.biz_name(new.biz_id), coalesce(new.data->>'title', '') || ' — ' || public.person_name(new.assignee_id), '#forms', 'form:' || new.id);
    if public.person_role(new.assignee_id) = 'rep' then
      perform public.notif_mgrs(new.biz_id, 'form', 'שאלון הוגש', coalesce(new.data->>'title', '') || ' — ' || public.person_name(new.assignee_id), '#forms', 'form:' || new.id);
    end if;
  end if;
  return null;
end $$;
drop trigger if exists ev on public.responses;
create trigger ev after update on public.responses for each row execute function public.ev_responses();

create or replace function public.ev_obs() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.data->>'feedback', '') <> '' and (tg_op = 'INSERT' or new.data->>'feedback' is distinct from old.data->>'feedback') and public.rule_on(new.biz_id, 'obsFeedback') then
    perform public.notif_add(new.biz_id, new.rep_id, 'obsFeedback', 'קיבלת משוב חדש', new.data->>'feedback', '#feedback', 'obs:' || new.id || ':' || md5(new.data->>'feedback'));
  end if;
  return null;
end $$;
drop trigger if exists ev on public.obs;
create trigger ev after insert or update on public.obs for each row execute function public.ev_obs();

create or replace function public.ev_goals() returns trigger language plpgsql security definer set search_path = public as $$
declare who text := public.my_pid();
begin
  if who is not null and not public.is_admin() and public.rule_on(new.biz_id, 'goalChange') then
    perform public.notif_add(new.biz_id, 'admin', 'goalChange', 'יעד עודכן · ' || public.biz_name(new.biz_id),
      public.person_name(who) || ' ' || case when tg_op = 'INSERT' then 'הגדיר/ה' else 'עדכן/ה' end || ' יעד ' || case when new.scope = 'team' then 'צוות' else 'אישי ל' || public.person_name(new.rep_id) end || ': ' || coalesce(new.data->>'target', ''),
      '#goals', 'goalchg:' || new.id || ':' || md5(new.data::text));
  end if;
  return null;
end $$;
drop trigger if exists ev on public.goals;
create trigger ev after insert or update on public.goals for each row execute function public.ev_goals();

create or replace function public.ev_feedback() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.rule_on(new.biz_id, 'feedback') then
    perform public.notif_add(new.biz_id, 'admin', 'feedback', 'משוב על המערכת · ' || public.biz_name(new.biz_id), public.person_name(new.by_id) || ': ' || coalesce(new.data->>'text', ''), '#feedbackinbox', 'fb:' || new.id);
  end if;
  return null;
end $$;
drop trigger if exists ev on public.feedback;
create trigger ev after insert on public.feedback for each row execute function public.ev_feedback();

-- ---------- timed notifications, every 5 minutes ----------
create or replace function public.lead_kind(p_lead jsonb, p_stages jsonb) returns text language sql immutable as $$
  select coalesce((select s->>'kind' from jsonb_array_elements(coalesce(p_stages, '[]')) s where s->>'key' = p_lead->>'stage' limit 1),
                  case p_lead->>'stage' when 'won' then 'won' when 'lost' then 'lost' else 'open' end)
$$;
-- conversion: call updates logged and deals closed in a period (one rep, or the whole team when p_pid is null)
create or replace function public.conv_stats(p_biz text, p_pid text, p_from timestamptz, p_to timestamptz, p_stages jsonb)
returns table(calls int, closes int) language sql stable security definer set search_path = public as $$
  select (select count(*)::int from leads le, jsonb_array_elements(coalesce(le.data->'history', '[]')) h
           where le.biz_id = p_biz and h->>'type' = 'call' and (p_pid is null or h->>'by' = p_pid)
             and (h->>'t')::timestamptz >= p_from and (h->>'t')::timestamptz < p_to),
         (select count(*)::int from leads where biz_id = p_biz and public.lead_kind(data, p_stages) = 'won'
             and (p_pid is null or data->>'closedBy' = p_pid) and data->>'closedAt' is not null
             and (data->>'closedAt')::timestamptz >= p_from and (data->>'closedAt')::timestamptz < p_to)
$$;
create or replace function public.conv_txt(p_calls int, p_closes int) returns text language sql immutable as $$
  select p_calls || ' שיחות · ' || p_closes || ' סגירות' || case when p_calls > 0 then ' · ' || round(p_closes * 100.0 / p_calls) || '% המרה' else '' end
$$;
revoke all on function public.conv_stats(text, text, timestamptz, timestamptz, jsonb) from public, anon, authenticated;

create or replace function public.notif_tick() returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare b record; l record; r record; g record; c record; k jsonb;
  tz text; lnow timestamp; ltoday date; first_stage text; mins int; n int; m text; actual numeric; step int; pct numeric;
  cnt_over int; cnt_today int; cnt_new int; made int := 0; cs record; ps record; p_from timestamptz; p_to timestamptz; lines text;
begin
  perform set_config('lgs.no_kick', '1', true);
  for b in select id, data from biz where coalesce(data->>'status', 'setup') in ('setup', 'active') loop
    tz := coalesce(nullif(b.data->>'tz', ''), 'Asia/Jerusalem'); lnow := now() at time zone tz; ltoday := lnow::date;
    first_stage := coalesce(b.data->'stages'->0->>'key', 'new'); m := to_char(lnow, 'YYYY-MM');
    for l in select id, data, owner_id, (data->>'nextAt')::timestamptz as nx, (data->>'createdAt')::timestamptz as cr
             from leads where biz_id = b.id and public.lead_kind(data, b.data->'stages') = 'open' loop
      if l.nx is not null then
        mins := coalesce((public.lgs_rule(b.id, 'due')->>'minutes')::int, 15);
        if public.rule_on(b.id, 'due') and l.nx > now() and l.nx <= now() + make_interval(mins => mins) then
          perform public.notif_add(b.id, l.owner_id, 'due', 'בעוד ' || mins || ' דקות: ' || coalesce(l.data->>'nextAction', 'פולואפ'), coalesce(l.data->>'name', ''), '#lead-' || l.id, 'due:' || l.id || ':' || (l.data->>'nextAt'));
        end if;
        if public.rule_on(b.id, 'overdue') and l.nx < now() and l.nx > now() - interval '2 days' then
          perform public.notif_add(b.id, l.owner_id, 'overdue', 'פנייה באיחור: ' || coalesce(l.data->>'name', ''), coalesce(l.data->>'nextAction', ''), '#lead-' || l.id, 'overdue:' || l.id || ':' || (l.data->>'nextAt'));
        end if;
        if public.rule_on(b.id, 'overdueDay') and l.nx < now() - make_interval(hours => coalesce((public.lgs_rule(b.id, 'overdueDay')->>'hours')::int, 24)) and l.nx > now() - interval '7 days' then
          perform public.notif_mgrs(b.id, 'overdueDay', 'פנייה באיחור של יותר מיום', coalesce(l.data->>'name', '') || ' · ' || public.person_name(l.owner_id), '#lead-' || l.id, 'overdue1d:' || l.id || ':' || (l.data->>'nextAt'), l.owner_id);
        end if;
      end if;
      if public.rule_on(b.id, 'noResp') and l.data->>'stage' = first_stage and l.cr is not null
         and l.cr < now() - make_interval(mins => coalesce((public.lgs_rule(b.id, 'noResp')->>'minutes')::int, 60)) and l.cr > now() - interval '2 days'
         and not exists (select 1 from jsonb_array_elements(coalesce(l.data->'history', '[]')) h where h->>'type' = 'call') then
        perform public.notif_mgrs(b.id, 'noResp', 'ליד חדש בלי מענה', coalesce(l.data->>'name', '') || ' · ' || public.person_name(l.owner_id), '#lead-' || l.id, 'noresp:' || l.id, l.owner_id);
      end if;
    end loop;
    -- calls without a closed deal, per rep
    if public.rule_on(b.id, 'noClose') then
      for r in select p.id from people p where p.biz_id = b.id and p.role = 'rep' and p.active loop
        select max((data->>'closedAt')::timestamptz) into c from leads where biz_id = b.id and data->>'closedBy' = r.id and public.lead_kind(data, b.data->'stages') = 'won';
        select count(*) into n from leads le, jsonb_array_elements(coalesce(le.data->'history', '[]')) h
          where le.biz_id = b.id and h->>'type' = 'call' and h->>'by' = r.id and (h->>'t')::timestamptz > coalesce(c.max, '-infinity'::timestamptz)
            and coalesce(h->>'toL', '') <> '' ;
        if n >= coalesce((public.lgs_rule(b.id, 'noClose')->>'calls')::int, 10) then
          perform public.notif_mgrs(b.id, 'noClose', public.person_name(r.id) || ': ' || n || ' שיחות בלי סגירה', 'מאז העסקה האחרונה שנסגרה', '#leads', 'noclose:' || r.id || ':' || coalesce(c.max::text, 'none'));
          perform public.notif_add(b.id, 'admin', 'noClose', public.person_name(r.id) || ' (' || (b.data->>'name') || '): ' || n || ' שיחות בלי סגירה', 'מאז העסקה האחרונה שנסגרה', '#leads', 'noclose:' || r.id || ':' || coalesce(c.max::text, 'none') || ':admin');
        end if;
      end loop;
    end if;
    -- goal milestones
    if public.rule_on(b.id, 'goalSteps') then
      for g in select id, data, scope, rep_id from goals where biz_id = b.id and data->>'month' = m and coalesce((data->>'archived')::boolean, false) = false loop
        if g.data->>'source' = 'external' then actual := coalesce((g.data->>'extValue')::numeric, 0);
        else
          select case when g.data->>'metric' = 'value' then coalesce(sum((data->>'dealAmount')::numeric), 0) else count(*) end into actual
          from leads where biz_id = b.id and public.lead_kind(data, b.data->'stages') = 'won' and data->>'closedAt' is not null
            and to_char((data->>'closedAt')::timestamptz at time zone tz, 'YYYY-MM') = m and (g.scope = 'team' or data->>'closedBy' = g.rep_id);
        end if;
        pct := case when coalesce((g.data->>'target')::numeric, 0) > 0 then actual / (g.data->>'target')::numeric * 100 else 0 end;
        foreach step in array array[50, 80, 100] loop
          if pct >= step then
            if g.scope = 'team' then
              perform public.notif_mgrs(b.id, 'goal', 'הצוות הגיע ל־' || step || '% מהיעד', b.data->>'name' || ' · ' || m, '#goals', 'goal:' || g.id || ':' || step || ':' || m);
              perform public.notif_add(b.id, 'admin', 'goal', b.data->>'name' || ': הצוות הגיע ל־' || step || '% מהיעד', m, '#goals', 'goal:' || g.id || ':' || step || ':' || m || ':admin');
            else
              perform public.notif_add(b.id, g.rep_id, 'goal', 'הגעת ל־' || step || '% מהיעד האישי', m, '#goals', 'goal:' || g.id || ':' || step || ':' || m || ':rep');
              perform public.notif_mgrs(b.id, 'goal', public.person_name(g.rep_id) || ' הגיע/ה ל־' || step || '% מהיעד', m, '#goals', 'goal:' || g.id || ':' || step || ':' || m);
            end if;
          end if;
        end loop;
      end loop;
    end if;
    -- morning summary for reps (not on Saturday)
    if public.rule_on(b.id, 'morning') and extract(isodow from lnow) <> 6
       and lnow::time >= coalesce(public.lgs_rule(b.id, 'morning')->>'time', '08:30')::time
       and lnow::time < coalesce(public.lgs_rule(b.id, 'morning')->>'time', '08:30')::time + interval '2 hours' then
      for r in select p.id from people p where p.biz_id = b.id and p.active loop
        select count(*) filter (where (data->>'nextAt')::timestamptz < now()),
               count(*) filter (where ((data->>'nextAt')::timestamptz at time zone tz)::date = ltoday and (data->>'nextAt')::timestamptz >= now()),
               count(*) filter (where data->>'stage' = first_stage)
          into cnt_over, cnt_today, cnt_new
          from leads where biz_id = b.id and owner_id = r.id and public.lead_kind(data, b.data->'stages') = 'open';
        select * into cs from public.conv_stats(b.id, r.id, (ltoday - 1)::timestamp at time zone tz, ltoday::timestamp at time zone tz, b.data->'stages');
        if cnt_over + cnt_today + cnt_new > 0 or cs.calls > 0 then
          perform public.notif_add(b.id, r.id, 'morning', 'בוקר טוב! היום שלך', cnt_today || ' פעולות להיום · ' || cnt_over || ' באיחור · ' || cnt_new || ' חדשות'
            || case when cs.calls > 0 then '. אתמול: ' || public.conv_txt(cs.calls, cs.closes) else '' end, '#today', 'morning:' || r.id || ':' || ltoday);
        end if;
      end loop;
    end if;
    -- weekly summary for the business manager (Sunday morning)
    if public.rule_on(b.id, 'weekly') and extract(isodow from lnow) = 7 and lnow::time >= time '08:30' and lnow::time < time '11:00' then
      select count(*), coalesce(sum((data->>'dealAmount')::numeric), 0) into n, actual from leads
        where biz_id = b.id and public.lead_kind(data, b.data->'stages') = 'won' and (data->>'closedAt')::timestamptz > now() - interval '7 days';
      select count(*) into cnt_over from leads where biz_id = b.id and public.lead_kind(data, b.data->'stages') = 'open' and (data->>'nextAt')::timestamptz < now();
      p_from := (ltoday - 7)::timestamp at time zone tz; p_to := ltoday::timestamp at time zone tz;
      select * into cs from public.conv_stats(b.id, null, p_from, p_to, b.data->'stages');
      perform public.notif_mgrs(b.id, 'weekly', 'סיכום שבועי · ' || (b.data->>'name'), n || ' עסקאות נסגרו השבוע (₪' || to_char(actual, 'FM999,999,999') || ') · ' || cnt_over || ' פניות באיחור עכשיו'
        || case when cs.calls > 0 then '. הצוות: ' || public.conv_txt(cs.calls, cs.closes) else '' end, '#dash', 'weekly:' || b.id || ':' || ltoday);
    end if;
    -- weekly personal summary for each rep (Sunday morning, previous 7 days)
    if public.rule_on(b.id, 'repStats') and extract(isodow from lnow) = 7 and lnow::time >= time '08:30' and lnow::time < time '11:00' then
      p_from := (ltoday - 7)::timestamp at time zone tz; p_to := ltoday::timestamp at time zone tz;
      for r in select p.id from people p where p.biz_id = b.id and p.role = 'rep' and p.active loop
        select * into cs from public.conv_stats(b.id, r.id, p_from, p_to, b.data->'stages');
        if cs.calls > 0 or cs.closes > 0 then
          perform public.notif_add(b.id, r.id, 'repStats', 'הסיכום השבועי שלך', public.conv_txt(cs.calls, cs.closes), '#today', 'repweek:' || r.id || ':' || ltoday);
        end if;
      end loop;
    end if;
    -- monthly summary (1st of the month, previous calendar month): each rep, the manager and Ron
    if extract(day from lnow) = 1 and lnow::time >= time '08:30' and lnow::time < time '11:00' then
      p_to := date_trunc('month', lnow)::timestamp at time zone tz; p_from := (date_trunc('month', lnow) - interval '1 month')::timestamp at time zone tz;
      lines := '';
      for r in select p.id from people p where p.biz_id = b.id and p.role = 'rep' and p.active order by p.id loop
        select * into ps from public.conv_stats(b.id, r.id, p_from, p_to, b.data->'stages');
        if public.rule_on(b.id, 'repStats') and (ps.calls > 0 or ps.closes > 0) then
          perform public.notif_add(b.id, r.id, 'repStats', 'הסיכום החודשי שלך · ' || to_char(p_from at time zone tz, 'MM/YYYY'), public.conv_txt(ps.calls, ps.closes), '#today', 'repmonth:' || r.id || ':' || to_char(p_from at time zone tz, 'YYYY-MM'));
        end if;
        if ps.calls > 0 then lines := lines || ' · ' || public.person_name(r.id) || ' ' || round(ps.closes * 100.0 / ps.calls) || '%'; end if;
      end loop;
      if public.rule_on(b.id, 'monthly') then
        select * into cs from public.conv_stats(b.id, null, p_from, p_to, b.data->'stages');
        if cs.calls > 0 or cs.closes > 0 then
          perform public.notif_mgrs(b.id, 'monthly', 'סיכום חודשי · ' || to_char(p_from at time zone tz, 'MM/YYYY'), 'הצוות: ' || public.conv_txt(cs.calls, cs.closes) || lines, '#dash', 'month:' || b.id || ':' || to_char(p_from at time zone tz, 'YYYY-MM'));
          perform public.notif_add(b.id, 'admin', 'monthly', 'סיכום חודשי · ' || (b.data->>'name') || ' · ' || to_char(p_from at time zone tz, 'MM/YYYY'), 'הצוות: ' || public.conv_txt(cs.calls, cs.closes) || lines, '#dash', 'month:' || b.id || ':' || to_char(p_from at time zone tz, 'YYYY-MM') || ':admin');
        end if;
      end if;
    end if;
    -- review reminder for Ron, the day before a check in an improvement cycle
    if public.rule_on(b.id, 'review') then
      for c in select cy.id, cy.data, k2 from cycles cy, jsonb_array_elements(coalesce(cy.data->'checks', '[]')) k2
               where cy.biz_id = b.id and coalesce(cy.data->>'status', 'active') <> 'closed' and k2->>'date' = to_char(ltoday + 1, 'YYYY-MM-DD') and coalesce(k2->>'decision', '') = '' loop
        perform public.notif_add(b.id, 'admin', 'review', 'מחר: ' || coalesce(c.k2->>'label', 'בדיקה') || ' · ' || (b.data->>'name'), coalesce(c.data->>'title', c.data->>'finding'), '#cycle-' || c.id, 'review:' || c.id || ':' || (c.k2->>'id'));
      end loop;
    end if;
    -- business with many overdue leads (once a day, for Ron)
    if public.rule_on(b.id, 'bizOverdue') and lnow::time >= time '09:00' then
      select count(*) into n from leads where biz_id = b.id and public.lead_kind(data, b.data->'stages') = 'open' and (data->>'nextAt')::timestamptz < now();
      if n >= coalesce((public.lgs_rule(b.id, 'bizOverdue')->>'count')::int, 5) then
        perform public.notif_add(b.id, 'admin', 'bizOverdue', (b.data->>'name') || ': ' || n || ' פניות באיחור', 'כדאי לבדוק עם מנהל העסק', '#leads', 'bizover:' || b.id || ':' || ltoday);
      end if;
    end if;
  end loop;
  delete from notifications where created_at < now() - interval '60 days';
  update notifications n set push_state = 'nosub' where n.push_state = 'pending' and n.created_at < now() - interval '1 hour'
    and not exists (select 1 from push_subs s where s.recipient = n.recipient);
  update notifications set push_state = 'expired' where push_state = 'pending' and created_at < now() - interval '3 days';
  get diagnostics made = row_count;
  perform set_config('lgs.no_kick', '0', true);
  return jsonb_build_object('ok', true);
end $$;

-- quiet hours: 21:00–08:00, Friday from 15:00 until Saturday 20:00 (business time zone)
create or replace function public.in_quiet(p_biz text, p_at timestamptz) returns boolean language sql stable security definer set search_path = public as $$
  select public.rule_on(p_biz, 'quiet') and (
    (p_at at time zone coalesce((select nullif(data->>'tz', '') from biz where id = p_biz), 'Asia/Jerusalem'))::time >= time '21:00'
    or (p_at at time zone coalesce((select nullif(data->>'tz', '') from biz where id = p_biz), 'Asia/Jerusalem'))::time < time '08:00'
    or (extract(isodow from p_at at time zone coalesce((select nullif(data->>'tz', '') from biz where id = p_biz), 'Asia/Jerusalem')) = 5
        and (p_at at time zone coalesce((select nullif(data->>'tz', '') from biz where id = p_biz), 'Asia/Jerusalem'))::time >= time '15:00')
    or (extract(isodow from p_at at time zone coalesce((select nullif(data->>'tz', '') from biz where id = p_biz), 'Asia/Jerusalem')) = 6
        and (p_at at time zone coalesce((select nullif(data->>'tz', '') from biz where id = p_biz), 'Asia/Jerusalem'))::time < time '20:00'))
$$;

-- what the phone-push sender should send now (used only by the server function)
create or replace function public.push_queue(p_limit int default 200) returns table(id bigint, title text, body text, link text, endpoint text, p256dh text, auth text)
language plpgsql volatile security definer set search_path = public as $$
begin
  update notifications n set push_state = 'expired' where n.push_state = 'pending' and n.kind = 'due' and n.created_at < now() - interval '30 minutes';
  return query
    select n.id, n.title, n.body, n.link, s.endpoint, s.p256dh, s.auth
    from notifications n join push_subs s on s.recipient = n.recipient
    where n.push_state = 'pending' and not public.in_quiet(coalesce(n.biz_id, ''), now())
    order by n.id limit p_limit;
end $$;
create or replace function public.push_mark(p_ids bigint[]) returns void language sql volatile security definer set search_path = public as $$
  update notifications set push_state = 'sent' where id = any(p_ids) and push_state = 'pending'
$$;
create or replace function public.push_drop(p_endpoint text) returns void language sql volatile security definer set search_path = public as $$
  delete from push_subs where endpoint = p_endpoint
$$;
create or replace function public.push_cfg(p_k text) returns text language sql stable security definer set search_path = public as $$
  select v from push_config where k = p_k
$$;
create or replace function public.push_set(p_k text, p_v text) returns void language sql volatile security definer set search_path = public as $$
  insert into push_config(k, v) values (p_k, p_v) on conflict (k) do nothing
$$;
-- for the signed-in device: register for phone notifications, test them
create or replace function public.push_public_key() returns text language sql stable security definer set search_path = public as $$
  select v from push_config where k = 'vapid_public'
$$;
create or replace function public.save_push_sub(p_endpoint text, p_p256dh text, p_auth text, p_ua text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare who text := case when public.is_admin() then 'admin' else public.my_pid() end;
begin
  if who is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  insert into push_subs(endpoint, recipient, p256dh, auth, ua) values (p_endpoint, who, p_p256dh, p_auth, left(p_ua, 300))
    on conflict (endpoint) do update set recipient = excluded.recipient, p256dh = excluded.p256dh, auth = excluded.auth, ua = excluded.ua, created_at = now();
  return jsonb_build_object('ok', true);
end $$;
create or replace function public.notif_test() returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare who text := case when public.is_admin() then 'admin' else public.my_pid() end;
begin
  if who is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  insert into notifications(biz_id, recipient, kind, title, body, link, dedupe)
    values (case when who = 'admin' then null else public.my_biz() end, who, 'test', 'התראת בדיקה ✓', 'ההתראות בטלפון עובדות.', '#', 'test:' || who || ':' || extract(epoch from now())::bigint);
  return jsonb_build_object('ok', true, 'subs', (select count(*) from push_subs where recipient = who));
end $$;
revoke all on function public.push_queue(int), public.push_mark(bigint[]), public.push_drop(text), public.push_cfg(text), public.push_set(text, text) from public, anon, authenticated;
revoke all on function public.push_public_key(), public.save_push_sub(text, text, text, text), public.notif_test() from public, anon;
grant execute on function public.push_public_key(), public.save_push_sub(text, text, text, text), public.notif_test() to authenticated;

-- ---------- permissions for the new tables ----------
do $$ declare t text; begin
  foreach t in array array['client_errors','admin_meta','feedback','notifications','push_subs','push_config'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;
revoke all on public.push_subs, public.push_config from authenticated;
grant select, insert on public.client_errors to authenticated;
grant usage on sequence public.client_errors_id_seq to authenticated;
grant select, insert, update, delete on public.admin_meta, public.feedback to authenticated;
grant select, update on public.notifications to authenticated;
select public.drop_policies(t) from unnest(array['client_errors','admin_meta','feedback','notifications']) t;
create policy ins on public.client_errors for insert to authenticated with check (true);
create policy sel on public.client_errors for select to authenticated using (public.is_admin());
create policy wr on public.admin_meta for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy ins on public.feedback for insert to authenticated with check (biz_id = public.my_biz() and by_id = public.my_pid());
create policy sel on public.feedback for select to authenticated using (public.is_admin() or by_id = public.my_pid());
create policy sel on public.notifications for select to authenticated using ((recipient = 'admin' and public.is_admin()) or recipient = public.my_pid());
create policy upd on public.notifications for update to authenticated using ((recipient = 'admin' and public.is_admin()) or recipient = public.my_pid());

-- ---------- the 5-minute clock ----------
do $$ begin
  begin create extension if not exists pg_cron with schema pg_catalog; exception when others then raise notice 'pg_cron not available'; end;
  begin create extension if not exists pg_net with schema extensions; exception when others then raise notice 'pg_net not available'; end;
end $$;
do $$ begin
  if to_regnamespace('cron') is not null then
    perform cron.schedule('lgs-tick', '*/5 * * * *', 'select public.notif_tick(); select public.push_kick();');
  end if;
end $$;

-- ---------- starter template: feedback about the system ----------
insert into public.forms(id, data) values ('tplsys', '{"bizId":"global","title":"משוב נציג על המערכת","kind":"system","version":1,"questions":[
  {"id":"q1","label":"כמה קל לך להשתמש במערכת ביום־יום?","type":"choice","required":true,"options":["1 — קשה מאוד","2","3","4","5 — קל מאוד"]},
  {"id":"q2","label":"מה הכי עוזר לך במערכת?","type":"long","required":false},
  {"id":"q3","label":"מה מעצבן, מבלבל או לוקח יותר מדי זמן?","type":"long","required":true},
  {"id":"q4","label":"מה חסר לך?","type":"long","required":false},
  {"id":"q5","label":"צילום מסך של משהו שלא עבד (אם יש)","type":"file","required":false}]}'::jsonb)
on conflict (id) do nothing;

-- a rep deleted one of their leads: tell the manager and Ron (the lead itself is gone)
create or replace function public.ev_leads_del() returns trigger language plpgsql security definer set search_path = public as $$
declare actor text := public.my_pid();
begin
  if public.my_role() = 'rep' and public.rule_on(old.biz_id, 'leadDeleted') then
    perform public.notif_mgrs(old.biz_id, 'leadDeleted', public.person_name(actor) || ' מחק/ה פנייה', coalesce(old.data->>'name', 'פנייה') || coalesce(' · ' || nullif(old.data->>'phone', ''), ''), '#leads', 'del:' || old.id);
    perform public.notif_add(old.biz_id, 'admin', 'leadDeleted', public.person_name(actor) || ' מחק/ה פנייה · ' || public.biz_name(old.biz_id), coalesce(old.data->>'name', 'פנייה') || coalesce(' · ' || nullif(old.data->>'phone', ''), ''), '#leads', 'del:' || old.id || ':admin');
  end if;
  return old;
end $$;
drop trigger if exists ev_leads_del on public.leads;
create trigger ev_leads_del after delete on public.leads for each row execute function public.ev_leads_del();

-- ---------- live updates ----------
do $$ declare t text; begin
  foreach t in array array['biz','biz_codes','people','codes','leads','services','objections','forms','responses','goals','cycles','obs','notes','feedback','notifications'] loop
    begin execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null; end;
  end loop;
end $$;

-- ---------- the system manager ----------
insert into public.admin_emails(email) values (lower('ADMIN_EMAIL_HERE')) on conflict do nothing;

-- ---------- the notification sender (server function) may use these ----------
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.push_queue(int), public.push_mark(bigint[]), public.push_drop(text), public.push_cfg(text), public.push_set(text, text) to service_role;
  end if;
end $$;
