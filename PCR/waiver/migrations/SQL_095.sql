-- =====================================================================
--  SQL_095 (v132): NRM contracts · returning customers · access to the Tools Box
--
--  Run after SQL_094, in Supabase -> SQL Editor. It can be run again.
--  Adds new tables and functions. No customer, rental, vehicle, payment,
--  cash or payroll record is changed or deleted.
--
--  1. Access: every section of the Tools Box is an area of its own in
--     Users & Access (tb.*). Existing users keep the tools they have now.
--  2. NRM contracts (schema nrm): drivers, signatures, contracts, the
--     contract number. Works like the separate NRM tool did; the vehicles
--     are READ from the Vehicles Center, nothing is written there.
--  3. Bringing over the contracts of the separate NRM tool (administrator).
--  4. Returning customers: the expected return date, entered when a rental
--     is closed, and the list for the report.
--
--  The drivers' details and signatures are personal and are NOT in this file:
--  they are in "NRM_drivers.sql" (run it once after this file; do not put it
--  on the web server or on GitHub).
-- =====================================================================
begin;

-- =====================================================================
-- 1. Access to the sections of the Tools Box
-- =====================================================================
do $$ declare f text; begin
  f := pg_get_functiondef('dw.perm_catalog()'::regprocedure);
  if position('"tb.nrm"' in f) = 0 then
    f := replace(f, '"web.reports":      ["view"]', '"web.reports":      ["view"],
    "tb.nrm":           ["view","add","edit"],
    "tb.returning":     ["view","edit","export"],
    "tb.quote":         ["view"],
    "tb.parking":       ["view"],
    "tb.link":          ["view"],
    "tb.pdf":           ["view"]');
    if position('"tb.nrm"' in f) = 0 then raise exception 'The permission list has another form than expected.'; end if;
    execute f;
  end if;
end $$;

-- what a user has as long as an administrator did not choose something else: the tools of today, NRM contracts,
-- and the returning customers for whoever sees the rentals
create or replace function tb.start_perms(p jsonb) returns jsonb language sql immutable set search_path to 'tb', 'public' as $$
  select '{"tb.nrm":["view","add","edit"],"tb.quote":["view"],"tb.parking":["view"],"tb.link":["view"],"tb.pdf":["view"]}'::jsonb
      || case when coalesce(p -> 'ra.agreements', '[]'::jsonb) ? 'edit' then '{"tb.returning":["view","edit","export"]}'::jsonb
              when coalesce(p -> 'ra.agreements', '[]'::jsonb) ? 'view' then '{"tb.returning":["view","export"]}'::jsonb else '{}'::jsonb end $$;

do $$ declare f text; begin
  f := pg_get_functiondef('dw.effective_perms(dw.app_users)'::regprocedure);
  if position('tb.start_perms' in f) = 0 then
    f := replace(f, 'else dw.legacy_perms(u) || tr.legacy(u) || ra.legacy(u) end', 'else dw.legacy_perms(u) || tr.legacy(u) || ra.legacy(u) || tb.start_perms(ra.legacy(u)) end');
    if position('tb.start_perms' in f) = 0 then raise exception 'dw.effective_perms has another form than expected.'; end if;
    execute f;
  end if;
end $$;

create table if not exists tb.settings (key text primary key, value jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now(), updated_by text);
alter table tb.settings enable row level security;
revoke all on tb.settings from public, anon, authenticated;

-- users with their own list: the tools are added ONCE (never again, so a tool that is taken away stays away)
do $$ begin
  if not exists (select 1 from tb.settings where key = 'access_added') then
    update dw.app_users set perms = tb.start_perms(perms) || perms where perms is not null and jsonb_typeof(perms) = 'object' and role <> 'admin';
    insert into tb.settings(key, value) values ('access_added', jsonb_build_object('at', now()));
  end if;
end $$;

create or replace function tb.need_tool(p_token uuid, p_tool text, p_action text default 'view') returns dw.app_users
language plpgsql security definer set search_path to 'tb', 'dw', 'cc', 'public' as $$
declare u dw.app_users; begin
  u := cc.auth(p_token);
  if not dw.can(u, p_tool, p_action) then
    raise exception 'You do not have permission for this (Tools Box: % · %). Ask an administrator (Users & Access).',
      case p_tool when 'tb.nrm' then 'NRM Contracts' when 'tb.returning' then 'Returning Customers' when 'tb.quote' then 'Quotation' when 'tb.parking' then 'Parking Messages' else p_tool end, p_action using errcode = '42501';
  end if;
  return u;
end $$;

-- the database checks the two existing tools with records too, not only the menu
do $$ declare f text; n text; begin
  f := pg_get_functiondef('tb.need(uuid)'::regprocedure);
  if position('need_tool' in f) = 0 then
    n := replace(f, 'u := cc.auth(p_token);', 'u := tb.need_tool(p_token, ''tb.parking'');');
    if n = f then raise exception 'tb.need has another form than expected.'; end if; execute n;
  end if;
  f := pg_get_functiondef('public.ra_quote_list(uuid, text)'::regprocedure);
  if position('need_tool' in f) = 0 then
    n := replace(f, 'perform ra.need(p_token, ''ra.reservations'', ''view'');', 'perform tb.need_tool(p_token, ''tb.quote''); perform ra.need(p_token, ''ra.reservations'', ''view'');');
    if n = f then raise exception 'ra_quote_list has another form than expected.'; end if; execute n;
  end if;
  f := pg_get_functiondef('public.ra_quote_save(uuid, bigint, jsonb)'::regprocedure);
  if position('need_tool' in f) = 0 then
    n := replace(f, 'u := ra.need(p_token, ''ra.reservations''', 'perform tb.need_tool(p_token, ''tb.quote''); u := ra.need(p_token, ''ra.reservations''');
    if n = f then raise exception 'ra_quote_save has another form than expected.'; end if; execute n;
  end if;
  f := pg_get_functiondef('public.ra_quote_delete(uuid, bigint)'::regprocedure);
  if position('need_tool' in f) = 0 then
    n := replace(f, 'u := ra.need(p_token, ''ra.reservations''', 'perform tb.need_tool(p_token, ''tb.quote''); u := ra.need(p_token, ''ra.reservations''');
    if n = f then raise exception 'ra_quote_delete has another form than expected.'; end if; execute n;
  end if;
end $$;

-- =====================================================================
-- 2. NRM contracts
-- =====================================================================
create schema if not exists nrm;
revoke all on schema nrm from public;

create table if not exists nrm.drivers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  name_key text generated always as (lower(btrim(name))) stored,
  dob text, gender text, nationality text, residence text, mobile text, email text,
  eid text, eid_issue text, eid_expiry text, license text, lic_issue text, lic_expiry text, lic_place text, address text,
  created_at timestamptz not null default now(), created_by text, updated_at timestamptz not null default now(), updated_by text);
create unique index if not exists drivers_name_uq on nrm.drivers (name_key);

-- a signature picture is never changed: a new one gets a new line, so saved contracts keep the one they were made with
create table if not exists nrm.sign_images (id text primary key, image text not null check (image ~ '^data:image/(png|jpeg);base64,' and length(image) <= 700000), created_at timestamptz not null default now(), created_by text);
create table if not exists nrm.signatures (name_key text primary key, image_id text not null references nrm.sign_images(id), updated_at timestamptz not null default now(), updated_by text);

create table if not exists nrm.contracts (
  id uuid primary key default gen_random_uuid(),
  contract_no bigint not null unique check (contract_no >= 0),
  contract_snapshot jsonb not null,
  customer_name text not null default '', vehicle_label text not null default '', contract_datetime text,
  sign_id text references nrm.sign_images(id),
  source text not null default 'prs',                        -- 'old' = brought over from the separate NRM tool
  created_at timestamptz not null default now(), created_by text, updated_at timestamptz not null default now(), updated_by text);
create index if not exists contracts_updated_idx on nrm.contracts (updated_at desc);
-- what was in a contract before it was saved again
create table if not exists nrm.contract_versions (
  id bigint generated by default as identity primary key, contract_id uuid not null references nrm.contracts(id), contract_no bigint not null,
  contract_snapshot jsonb not null, sign_id text, saved_at timestamptz not null, saved_by text, replaced_at timestamptz not null default now(), replaced_by text);
create index if not exists contract_versions_idx on nrm.contract_versions (contract_id);

create table if not exists nrm.contract_counter (
  id boolean primary key default true check (id), last_saved_number bigint not null default 5846 check (last_saved_number >= 0),
  has_saved boolean not null default false, updated_at timestamptz not null default now(), updated_by text);
insert into nrm.contract_counter(id) values (true) on conflict (id) do nothing;
create table if not exists nrm.settings (key text primary key, value jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now(), updated_by text);

do $$ declare t text; begin
  foreach t in array array['drivers', 'sign_images', 'signatures', 'contracts', 'contract_versions', 'contract_counter', 'settings'] loop
    execute format('alter table nrm.%I enable row level security', t);
    execute format('revoke all on nrm.%I from public, anon, authenticated', t);
  end loop;
end $$;

create or replace function nrm.driver_json(r nrm.drivers) returns jsonb language sql stable set search_path to 'nrm', 'public' as $$
  select jsonb_build_object('id', r.id, 'name', r.name, 'dob', r.dob, 'gender', r.gender, 'nationality', r.nationality, 'residence', r.residence, 'mobile', r.mobile, 'email', r.email,
    'eid', r.eid, 'eidIssue', r.eid_issue, 'eidExpiry', r.eid_expiry, 'license', r.license, 'licIssue', r.lic_issue, 'licExpiry', r.lic_expiry, 'licPlace', r.lic_place, 'address', r.address,
    'sign', (select s.image_id from nrm.signatures s where s.name_key = r.name_key), 'updated_at', r.updated_at, 'updated_by', r.updated_by) $$;

create or replace function nrm.sign_put(p_name text, p_image text, p_user text) returns text language plpgsql set search_path to 'nrm', 'public' as $$
declare k text := md5(p_image); begin
  if p_image !~ '^data:image/(png|jpeg);base64,[A-Za-z0-9+/=]+$' then raise exception 'The signature must be a PNG or JPG picture.'; end if;
  if length(p_image) > 700000 then raise exception 'The signature picture is too large (500 KB or less).'; end if;
  insert into nrm.sign_images(id, image, created_by) values (k, p_image, p_user) on conflict (id) do nothing;
  insert into nrm.signatures(name_key, image_id, updated_by) values (lower(btrim(p_name)), k, p_user)
    on conflict (name_key) do update set image_id = excluded.image_id, updated_at = now(), updated_by = excluded.updated_by;
  return k;
end $$;

-- the vehicles for the contract: read from the Vehicles Center, every vehicle in any status. Weekly and monthly rates are per day,
-- as in the NRM tool (vc.pack gives the price of 7 / 30 days whichever way it was typed)
create or replace function nrm.vehicles_json() returns jsonb language sql stable security definer set search_path to 'nrm', 'vc', 'public' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'reg', v.reg, 'car_display', v.car, 'type_name', v.body_type, 'color', v.color, 'location', 'Dubai', 'chassis_no', v.chassis_no, 'salik_tag', v.salik_tag_id,
      'mileage', v.odometer, 'fuel_level', '', 'year', v.model_year::text, 'daily_rate', v.rate_daily, 'weekly_rate', round(v.wk / 7, 2), 'monthly_rate', round(v.mo / 30, 2), 'gone', v.gone) order by v.gone, v.reg, v.id), '[]'::jsonb)
  from (select x.id, upper(regexp_replace(coalesce(x.plate_code, '') || coalesce(x.plate_no, ''), '\s+', '', 'g')) reg, btrim(concat_ws(' ', nullif(x.make, ''), nullif(x.model, ''))) car, x.body_type, x.color, x.chassis_no, x.salik_tag_id,
      x.odometer, x.model_year, x.rate_daily, vc.pack('week', x.rate_weekly, x.rate_daily, x.rate_monthly) wk, vc.pack('month', x.rate_monthly, x.rate_daily, x.rate_weekly) mo,
      x.status in ('sold', 'inactive', 'total_loss') gone from vc.vehicles x) v where v.reg <> '' $$;

create or replace function public.nrm_start(p_token uuid) returns jsonb language plpgsql security definer set search_path to 'nrm', 'tb', 'dw', 'public' as $$
declare u dw.app_users; c nrm.contract_counter; begin
  u := tb.need_tool(p_token, 'tb.nrm');
  select * into c from nrm.contract_counter where id;
  return jsonb_build_object('drivers', (select coalesce(jsonb_agg(nrm.driver_json(d) order by d.name), '[]'::jsonb) from nrm.drivers d), 'vehicles', nrm.vehicles_json(),
    'contract_no', coalesce(c.last_saved_number, 5846), 'has_saved', coalesce(c.has_saved, false), 'contracts', (select count(*) from nrm.contracts),
    'old', case when exists (select 1 from nrm.settings where key = 'old_done') then 'done' when exists (select 1 from nrm.settings where key = 'old') then 'open' else 'none' end);
end $$;

create or replace function public.nrm_contract_no(p_token uuid) returns jsonb language plpgsql security definer set search_path to 'nrm', 'tb', 'dw', 'public' as $$
declare c nrm.contract_counter; begin
  perform tb.need_tool(p_token, 'tb.nrm');
  select * into c from nrm.contract_counter where id;
  return jsonb_build_object('contract_no', coalesce(c.last_saved_number, 5846), 'has_saved', coalesce(c.has_saved, false));
end $$;

-- save a driver: by id, or by the name (as in the NRM tool). p_driver.signature = a new signature picture (optional)
create or replace function public.nrm_driver_save(p_token uuid, p_driver jsonb) returns jsonb language plpgsql security definer set search_path to 'nrm', 'tb', 'dw', 'public' as $$
declare u dw.app_users; d jsonb := coalesce(p_driver, '{}'::jsonb); r nrm.drivers; o nrm.drivers; nm text := btrim(regexp_replace(coalesce(p_driver ->> 'name', ''), '\s+', ' ', 'g')); g text; begin
  u := tb.need_tool(p_token, 'tb.nrm', 'edit');
  if nm = '' then raise exception 'Driver name is required.'; end if;
  if nullif(d ->> 'id', '') is not null then select * into o from nrm.drivers where id = (d ->> 'id')::uuid for update; end if;
  if o.id is null then select * into o from nrm.drivers where name_key = lower(nm) for update; end if;
  if o.id is not null and o.name_key <> lower(nm) and exists (select 1 from nrm.drivers x where x.name_key = lower(nm) and x.id <> o.id) then raise exception 'There is already a driver with the name %.', nm; end if;
  if o.id is null then
    insert into nrm.drivers(name, created_by) values (nm, u.username) returning * into r;
  else
    select s.image_id into g from nrm.signatures s where s.name_key = o.name_key;
    update nrm.drivers set name = nm where id = o.id returning * into r;
    if r.name_key <> o.name_key and g is not null then   -- the signature goes with the driver; saved contracts still find it under the old name
      insert into nrm.signatures(name_key, image_id, updated_by) values (r.name_key, g, u.username) on conflict (name_key) do nothing;
    end if;
  end if;
  update nrm.drivers set dob = nullif(d ->> 'dob', ''), gender = nullif(d ->> 'gender', ''), nationality = nullif(d ->> 'nationality', ''), residence = nullif(d ->> 'residence', ''), mobile = nullif(d ->> 'mobile', ''),
      email = nullif(d ->> 'email', ''), eid = nullif(d ->> 'eid', ''), eid_issue = nullif(d ->> 'eidIssue', ''), eid_expiry = nullif(d ->> 'eidExpiry', ''), license = nullif(d ->> 'license', ''),
      lic_issue = nullif(d ->> 'licIssue', ''), lic_expiry = nullif(d ->> 'licExpiry', ''), lic_place = nullif(d ->> 'licPlace', ''), address = nullif(d ->> 'address', ''), updated_at = now(), updated_by = u.username
    where id = r.id returning * into r;
  if nullif(d ->> 'signature', '') is not null then perform nrm.sign_put(r.name, d ->> 'signature', u.username); end if;
  return nrm.driver_json(r);
end $$;

-- the signature: of a saved contract (the one it was made with) or by the driver's name
create or replace function public.nrm_signature(p_token uuid, p_name text, p_contract uuid default null) returns jsonb language plpgsql security definer set search_path to 'nrm', 'tb', 'dw', 'public' as $$
declare k text; begin
  perform tb.need_tool(p_token, 'tb.nrm');
  if p_contract is not null then select sign_id into k from nrm.contracts where id = p_contract; end if;
  if k is null then select image_id into k from nrm.signatures where name_key = lower(btrim(coalesce(p_name, ''))); end if;
  return (select jsonb_build_object('id', i.id, 'image', i.image) from nrm.sign_images i where i.id = k);
end $$;

-- save the contract and the number in one step. The same number again = the contract is updated (what was in it is kept in contract_versions).
-- p_mine = the contract this form saved before; another saved contract with the same number is only replaced after a clear yes (p_replace)
create or replace function public.nrm_save(p_token uuid, p_contract_no bigint, p_snapshot jsonb, p_mine uuid default null, p_replace boolean default false) returns jsonb
language plpgsql security definer set search_path to 'nrm', 'tb', 'dw', 'public' as $$
declare u dw.app_users; c nrm.contracts; v_id uuid; nm text; vh text; dt text; sg text; begin
  u := tb.need_tool(p_token, 'tb.nrm', 'add');
  if p_contract_no is null or p_contract_no < 0 then raise exception 'Enter a valid whole contract number.'; end if;
  if p_snapshot is null or jsonb_typeof(p_snapshot) <> 'object' or coalesce(jsonb_typeof(p_snapshot -> 'fields'), '') <> 'object' then raise exception 'The contract form data is missing or invalid.'; end if;
  if length(p_snapshot::text) > 200000 then raise exception 'The contract is too long.'; end if;
  perform 1 from nrm.contract_counter where id for update;   -- one save at a time: two people never get the same number unnoticed
  select * into c from nrm.contracts where contract_no = p_contract_no for update;
  if c.id is not null and c.id is distinct from p_mine then
    if not coalesce(p_replace, false) then
      return jsonb_build_object('ok', false, 'exists', true, 'id', c.id, 'contract_no', c.contract_no, 'customer_name', c.customer_name, 'vehicle_label', c.vehicle_label, 'contract_datetime', c.contract_datetime,
        'saved_by', coalesce(c.updated_by, c.created_by), 'saved_at', c.updated_at, 'free_no', (select max(contract_no) + 1 from nrm.contracts));
    end if;
    if not dw.can(u, 'tb.nrm', 'edit') then raise exception 'You do not have permission to replace a saved contract. Use another number.' using errcode = '42501'; end if;
  end if;
  nm := coalesce(btrim(p_snapshot #>> '{fields,name}'), '');
  vh := btrim(concat_ws(' · ', nullif(btrim(p_snapshot #>> '{fields,plate}'), ''), nullif(btrim(p_snapshot #>> '{fields,car}'), '')));
  dt := nullif(btrim(p_snapshot #>> '{fields,outdt}'), '');
  select image_id into sg from nrm.signatures where name_key = lower(nm);
  if c.id is null then
    insert into nrm.contracts(contract_no, contract_snapshot, customer_name, vehicle_label, contract_datetime, sign_id, created_by, updated_by) values (p_contract_no, p_snapshot, nm, vh, dt, sg, u.username, u.username) returning id into v_id;
  else
    v_id := c.id;
    if c.contract_snapshot is distinct from p_snapshot then
      insert into nrm.contract_versions(contract_id, contract_no, contract_snapshot, sign_id, saved_at, saved_by, replaced_by) values (c.id, c.contract_no, c.contract_snapshot, c.sign_id, c.updated_at, coalesce(c.updated_by, c.created_by), u.username);
    end if;
    update nrm.contracts set contract_snapshot = p_snapshot, customer_name = nm, vehicle_label = vh, contract_datetime = dt, sign_id = sg, updated_at = now(), updated_by = u.username where id = c.id;
  end if;
  update nrm.contract_counter set last_saved_number = p_contract_no, has_saved = true, updated_at = now(), updated_by = u.username where id;
  return jsonb_build_object('ok', true, 'id', v_id, 'contract_no', p_contract_no, 'updated', c.id is not null);
end $$;

create or replace function public.nrm_list(p_token uuid) returns jsonb language plpgsql security definer set search_path to 'nrm', 'tb', 'dw', 'public' as $$ begin
  perform tb.need_tool(p_token, 'tb.nrm');
  return (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'contract_no', c.contract_no, 'customer_name', c.customer_name, 'vehicle_label', c.vehicle_label, 'contract_datetime', c.contract_datetime,
      'return_datetime', c.contract_snapshot #>> '{fields,retdt}', 'days', c.contract_snapshot #>> '{fields,days}', 'total', c.contract_snapshot #>> '{fields,total}',
      'saved_by', coalesce(c.updated_by, c.created_by), 'source', c.source, 'created_at', c.created_at, 'updated_at', c.updated_at) order by c.contract_no desc), '[]'::jsonb) from nrm.contracts c);
end $$;

create or replace function public.nrm_get(p_token uuid, p_id uuid) returns jsonb language plpgsql security definer set search_path to 'nrm', 'tb', 'dw', 'public' as $$
declare c nrm.contracts; begin
  perform tb.need_tool(p_token, 'tb.nrm');
  select * into c from nrm.contracts where id = p_id;
  if c.id is null then raise exception 'Saved contract not found.'; end if;
  return jsonb_build_object('id', c.id, 'contract_no', c.contract_no, 'snapshot', c.contract_snapshot, 'created_at', c.created_at, 'updated_at', c.updated_at, 'saved_by', coalesce(c.updated_by, c.created_by), 'source', c.source,
    'sign', (select i.image from nrm.sign_images i where i.id = coalesce(c.sign_id, (select s.image_id from nrm.signatures s where s.name_key = lower(btrim(c.customer_name))))));
end $$;

-- =====================================================================
-- 3. The records of the separate NRM tool (administrator only). Its address is kept in nrm.settings ('old'), its access key is
--    typed by the administrator, used in the browser and never stored.
-- =====================================================================
create or replace function public.nrm_old_info(p_token uuid) returns jsonb language plpgsql security definer set search_path to 'nrm', 'dw', 'public' as $$ begin
  perform dw.require_admin(p_token);
  return (select value from nrm.settings where key = 'old');
end $$;

create or replace function public.nrm_old_bring(p_token uuid, p_data jsonb) returns jsonb language plpgsql security definer set search_path to 'nrm', 'dw', 'public' as $$
declare u dw.app_users; d jsonb := coalesce(p_data, '{}'::jsonb); x jsonb; c nrm.contracts; r nrm.drivers; n_new int := 0; n_upd int := 0; n_same int := 0; kept bigint[] := '{}'; dn int := 0; own boolean; k bigint; begin
  u := dw.require_admin(p_token);
  perform 1 from nrm.contract_counter where id for update;
  for x in select value from jsonb_array_elements(case when jsonb_typeof(d -> 'contracts') = 'array' then d -> 'contracts' else '[]'::jsonb end) loop
    if (x ->> 'contract_no') !~ '^\d{1,15}$' or coalesce(jsonb_typeof(x #> '{snapshot,fields}'), '') <> 'object' then raise exception 'Contract % could not be read.', coalesce(x ->> 'contract_no', '?'); end if;
    select * into c from nrm.contracts where contract_no = (x ->> 'contract_no')::bigint for update;
    if c.id is null then
      insert into nrm.contracts(contract_no, contract_snapshot, customer_name, vehicle_label, contract_datetime, sign_id, source, created_at, updated_at)
      values ((x ->> 'contract_no')::bigint, x -> 'snapshot', coalesce(btrim(x #>> '{snapshot,fields,name}'), ''), btrim(concat_ws(' · ', nullif(btrim(x #>> '{snapshot,fields,plate}'), ''), nullif(btrim(x #>> '{snapshot,fields,car}'), ''))),
        nullif(btrim(x #>> '{snapshot,fields,outdt}'), ''), (select s.image_id from nrm.signatures s where s.name_key = lower(btrim(x #>> '{snapshot,fields,name}'))), 'old',
        coalesce((x ->> 'created_at')::timestamptz, now()), coalesce((x ->> 'updated_at')::timestamptz, now()));
      n_new := n_new + 1;
    elsif c.contract_snapshot = x -> 'snapshot' then n_same := n_same + 1;
    elsif c.source = 'old' and c.updated_by is null then     -- changed in the old tool after the first time, never touched in PRS
      insert into nrm.contract_versions(contract_id, contract_no, contract_snapshot, sign_id, saved_at, saved_by, replaced_by) values (c.id, c.contract_no, c.contract_snapshot, c.sign_id, c.updated_at, 'old NRM tool', u.username);
      update nrm.contracts set contract_snapshot = x -> 'snapshot', customer_name = coalesce(btrim(x #>> '{snapshot,fields,name}'), ''),
        vehicle_label = btrim(concat_ws(' · ', nullif(btrim(x #>> '{snapshot,fields,plate}'), ''), nullif(btrim(x #>> '{snapshot,fields,car}'), ''))), contract_datetime = nullif(btrim(x #>> '{snapshot,fields,outdt}'), ''),
        updated_at = coalesce((x ->> 'updated_at')::timestamptz, now()) where id = c.id;
      n_upd := n_upd + 1;
    else kept := kept || c.contract_no; end if;              -- the contract made in PRS stays as it is
  end loop;
  for x in select value from jsonb_array_elements(case when jsonb_typeof(d -> 'drivers') = 'array' then d -> 'drivers' else '[]'::jsonb end) loop
    if btrim(coalesce(x ->> 'name', '')) = '' then continue; end if;
    select * into r from nrm.drivers where name_key = lower(btrim(x ->> 'name')) for update;
    if r.id is not null and r.updated_by is not null then continue; end if;   -- already changed in PRS: PRS is right
    if r.id is null then insert into nrm.drivers(name) values (btrim(x ->> 'name')) returning * into r; end if;
    update nrm.drivers set dob = nullif(x ->> 'dob', ''), gender = nullif(x ->> 'gender', ''), nationality = nullif(x ->> 'nationality', ''), residence = nullif(x ->> 'residence', ''), mobile = nullif(x ->> 'mobile', ''),
      email = nullif(x ->> 'email', ''), eid = nullif(x ->> 'eid', ''), eid_issue = nullif(x ->> 'eidIssue', ''), eid_expiry = nullif(x ->> 'eidExpiry', ''), license = nullif(x ->> 'license', ''),
      lic_issue = nullif(x ->> 'licIssue', ''), lic_expiry = nullif(x ->> 'licExpiry', ''), lic_place = nullif(x ->> 'licPlace', ''), address = nullif(x ->> 'address', ''), updated_at = now() where id = r.id;
    dn := dn + 1;
  end loop;
  -- the number goes on from the old tool; once PRS has saved contracts of its own it never goes back
  own := exists (select 1 from nrm.contracts where source = 'prs' or updated_by is not null);
  k := (d ->> 'last_no')::bigint;
  if k is not null and coalesce((d ->> 'has_saved')::boolean, false) then
    update nrm.contract_counter set last_saved_number = case when own and has_saved then greatest(last_saved_number, k) else k end, has_saved = true, updated_at = now(), updated_by = u.username where id;
  end if;
  if coalesce((d ->> 'last')::boolean, true) then
    insert into nrm.settings(key, value, updated_by) values ('old_done', jsonb_build_object('at', now(), 'by', u.username, 'contracts', (select count(*) from nrm.contracts where source = 'old')), u.username)
      on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = excluded.updated_by;
  end if;
  return jsonb_build_object('new', n_new, 'updated', n_upd, 'same', n_same, 'kept', to_jsonb(kept), 'drivers', dn) || (select jsonb_build_object('contract_no', last_saved_number, 'has_saved', has_saved) from nrm.contract_counter where id);
end $$;

-- "there is nothing to bring over": the note disappears (it can still be done later)
create or replace function public.nrm_old_skip(p_token uuid) returns jsonb language plpgsql security definer set search_path to 'nrm', 'dw', 'public' as $$
declare u dw.app_users; begin
  u := dw.require_admin(p_token);
  insert into nrm.settings(key, value, updated_by) values ('old_done', jsonb_build_object('at', now(), 'by', u.username, 'skipped', true), u.username) on conflict (key) do nothing;
  return jsonb_build_object('ok', true);
end $$;

-- =====================================================================
-- 4. Returning customers
-- =====================================================================
create table if not exists ra.returning_customers (
  agreement_id bigint primary key references ra.agreements(id),
  expected_on date not null, note text not null default '',
  created_at timestamptz not null default now(), created_by text, updated_at timestamptz not null default now(), updated_by text,
  removed_at timestamptz, removed_by text);
alter table ra.returning_customers enable row level security;
revoke all on ra.returning_customers from public, anon, authenticated;
create index if not exists returning_expected_idx on ra.returning_customers (expected_on) where removed_at is null;

create or replace function ra.returning_put(p_user text, p_id bigint, p_on date, p_note text) returns void language plpgsql set search_path to 'ra', 'public' as $$
declare o ra.returning_customers; begin
  select * into o from ra.returning_customers where agreement_id = p_id for update;
  if p_on is null then raise exception 'Enter the date the customer is expected back.'; end if;
  if p_on is distinct from o.expected_on or o.removed_at is not null or o.agreement_id is null then
    if p_on <= (now() at time zone 'Asia/Dubai')::date then raise exception 'The expected return date must be in the future.'; end if;
    if p_on > (now() at time zone 'Asia/Dubai')::date + 1096 then raise exception 'The expected return date is more than 3 years away. Check the year.'; end if;
  end if;
  insert into ra.returning_customers(agreement_id, expected_on, note, created_by, updated_by) values (p_id, p_on, left(btrim(coalesce(p_note, '')), 300), p_user, p_user)
    on conflict (agreement_id) do update set expected_on = excluded.expected_on, note = excluded.note, updated_at = now(), updated_by = excluded.updated_by, removed_at = null, removed_by = null;
  perform ra.log('agreement', p_id, 'returning', 'Customer expected back on ' || to_char(p_on, 'DD/MM/YYYY') || case when o.agreement_id is not null and o.removed_at is null and o.expected_on <> p_on then ' (before: ' || to_char(o.expected_on, 'DD/MM/YYYY') || ')' else '' end, null);
end $$;

-- the switch on the closing panel: saved in the same step as the closing
do $$ declare f text; n text; begin
  f := pg_get_functiondef('public.ra_agreement_close(uuid, bigint, jsonb)'::regprocedure);
  if position('returning_put' in f) = 0 then
    n := replace(f, 'select * into a from ra.agreements where id = a.id;
  return ra.agreement_json(a)', 'if nullif(d->>''returning_on'', '''') is not null then perform ra.returning_put(u.username, a.id, (d->>''returning_on'')::date, d->>''returning_note''); end if;   -- v132
  select * into a from ra.agreements where id = a.id;
  return ra.agreement_json(a)');
    if n = f then raise exception 'ra_agreement_close has another form than expected.'; end if; execute n;
  end if;
  f := pg_get_functiondef('public.ra_get(uuid, text, bigint)'::regprocedure);
  if position('returning_customers' in f) = 0 then
    n := replace(f, '''segments'', ra.segments(a),', '''segments'', ra.segments(a), ''returning'', (select jsonb_build_object(''expected_on'', w.expected_on, ''note'', w.note, ''by'', coalesce(w.updated_by, w.created_by)) from ra.returning_customers w where w.agreement_id = a.id and w.removed_at is null),');
    if n = f then raise exception 'ra_get has another form than expected.'; end if; execute n;
  end if;
end $$;

-- change the date or the note later (from the contract or from the report); p_on null = take the customer off the list
create or replace function public.ra_returning_save(p_token uuid, p_id bigint, p_on date, p_note text default '') returns jsonb language plpgsql security definer set search_path to 'ra', 'tb', 'dw', 'cc', 'public' as $$
declare u dw.app_users; a ra.agreements; begin
  u := cc.auth(p_token);
  if not (dw.can(u, 'ra.agreements', 'edit') or dw.can(u, 'tb.returning', 'edit')) then raise exception 'You do not have permission for this. Ask an administrator (Users & Access).' using errcode = '42501'; end if;
  select * into a from ra.agreements where id = p_id;
  if a.id is null then raise exception 'Contract not found.'; end if;
  if a.status <> 'closed' then raise exception 'The rental is not closed yet: enter the date when it is closed.'; end if;
  if p_on is null then
    update ra.returning_customers set removed_at = now(), removed_by = u.username, updated_at = now(), updated_by = u.username where agreement_id = p_id and removed_at is null;
    if found then perform ra.log('agreement', p_id, 'returning', 'Taken off the list of returning customers', null); end if;
    return jsonb_build_object('removed', true);
  end if;
  perform ra.returning_put(u.username, p_id, p_on, p_note);
  return jsonb_build_object('expected_on', p_on);
end $$;

-- the report. "back" = the first rental or reservation of the same customer that starts after this rental was closed
create or replace function public.ra_returning_list(p_token uuid) returns jsonb language plpgsql security definer set search_path to 'ra', 'tb', 'dw', 'public' as $$ begin
  perform tb.need_tool(p_token, 'tb.returning');
  return (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'agreement_no', a.agreement_no, 'customer_id', a.customer_id, 'customer', a.customer ->> 'name', 'mobile', a.customer ->> 'mobile', 'email', a.customer ->> 'email',
      'open_at', a.open_at, 'closed_on', a.returned_at, 'plate', a.vehicle ->> 'plate', 'car', btrim(concat_ws(' ', a.vehicle ->> 'make', a.vehicle ->> 'model', a.vehicle ->> 'model_year')), 'rate', a.rate, 'rate_basis', a.rate_basis,
      'expected_on', w.expected_on, 'note', w.note, 'by', coalesce(w.updated_by, w.created_by), 'at', w.updated_at, 'back', b.j) order by w.expected_on, a.id), '[]'::jsonb)
    from ra.returning_customers w join ra.agreements a on a.id = w.agreement_id
    left join lateral (select q.j from (
        select n.open_at, jsonb_build_object('kind', 'agreement', 'id', n.id, 'no', n.agreement_no, 'at', n.open_at) j from ra.agreements n where n.customer_id = a.customer_id and n.id <> a.id and n.status <> 'cancelled' and n.open_at >= a.returned_at
        union all select r.open_at, jsonb_build_object('kind', 'reservation', 'id', r.id, 'no', r.res_no, 'at', r.open_at) from ra.reservations r where r.customer_id = a.customer_id and r.status in ('pending', 'confirmed') and r.open_at >= a.returned_at) q order by q.open_at limit 1) b on true
    where w.removed_at is null and a.status = 'closed');
end $$;

-- =====================================================================
-- Rights
-- =====================================================================
do $$ declare r record; begin
  for r in select p.oid::regprocedure sig from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('nrm_start', 'nrm_contract_no', 'nrm_driver_save', 'nrm_signature', 'nrm_save', 'nrm_list', 'nrm_get', 'nrm_old_info', 'nrm_old_bring', 'nrm_old_skip', 'ra_returning_save', 'ra_returning_list') loop
    execute format('revoke all on function %s from public', r.sig); execute format('grant execute on function %s to anon, authenticated', r.sig);
  end loop;
  for r in select p.oid::regprocedure sig from pg_proc p where p.pronamespace = 'nrm'::regnamespace or (p.pronamespace = 'tb'::regnamespace and p.proname in ('start_perms', 'need_tool')) or (p.pronamespace = 'ra'::regnamespace and p.proname = 'returning_put') loop
    execute format('revoke all on function %s from public', r.sig);
  end loop;
end $$;

-- "Space in the database" (Users & Access) shows the new section too
do $$ declare f text; n text; begin
  f := pg_get_functiondef('public.prs_space(uuid)'::regprocedure);
  if position('''nrm''' in f) = 0 then n := replace(f, '''ap'', ''tb'')', '''ap'', ''tb'', ''nrm'')'); if n <> f then execute n; end if; end if;
end $$;

commit;
notify pgrst, 'reload schema';
