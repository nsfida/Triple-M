-- =====================================================================
--  Deposit Waiver Control Center — Supabase migration 001
--  Run in: Supabase Dashboard → SQL Editor (as the default `postgres` role)
--  Safe to re-run: every object is created with IF NOT EXISTS / OR REPLACE.
--
--  Security model
--  ---------------
--  * All tables live in the private schema `dw`, which is NOT exposed by
--    the Supabase REST API. RLS is enabled on every table with no policies,
--    so the publishable (anon) key can never read or write them directly.
--  * The browser only calls the SECURITY DEFINER functions in `public`
--    (prefixed dw_). Each call carries a session token issued by dw_login,
--    which is validated server-side before anything is read or written.
--  * Passwords are stored as bcrypt hashes (pgcrypto). Five failed logins
--    lock an account for 15 minutes.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

create schema if not exists dw;
revoke all on schema dw from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on schema dw from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on schema dw from authenticated';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 1. Users & sessions
-- ---------------------------------------------------------------------
create table if not exists dw.app_users (
  id              bigint generated always as identity primary key,
  username        text not null unique,
  password_hash   text not null,
  full_name       text not null default '',
  role            text not null default 'agent' check (role in ('admin','manager','agent')),
  is_active       boolean not null default true,
  failed_attempts int not null default 0,
  locked_until    timestamptz,
  last_login_at   timestamptz,
  created_at      timestamptz not null default now()
);

create table if not exists dw.app_sessions (
  token       uuid primary key default gen_random_uuid(),
  user_id     bigint not null references dw.app_users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '12 hours',
  user_agent  text
);
create index if not exists app_sessions_user_idx on dw.app_sessions(user_id);

-- ---------------------------------------------------------------------
-- 2. Import batches (one row per "Sync to database")
-- ---------------------------------------------------------------------
create table if not exists dw.import_batches (
  id            bigint generated always as identity primary key,
  status        text not null default 'running' check (status in ('running','completed','failed')),
  files         jsonb not null default '[]'::jsonb,   -- [{type,fileName,rows,...}]
  summary       jsonb not null default '{}'::jsonb,   -- counts, data-quality issues
  started_by    bigint references dw.app_users(id),
  started_at    timestamptz not null default now(),
  completed_at  timestamptz
);

create table if not exists dw.import_chunks (
  id        bigint generated always as identity primary key,
  batch_id  bigint not null references dw.import_batches(id) on delete cascade,
  tbl       text not null,
  rows      jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists import_chunks_batch_idx on dw.import_chunks(batch_id, tbl);

-- ---------------------------------------------------------------------
-- 3. Normalised report snapshots (replaced on every sync)
-- ---------------------------------------------------------------------

-- (i) Caryaati Deposit Waivers Report — tags already stripped by the app
create table if not exists dw.waivers (
  contract_no      bigint primary key,
  customer_name    text not null,
  raw_customer     text,
  raw_contract     text,
  source_tag       text,
  vehicle          text,
  plate            text,
  open_date        date,
  close_date       date,
  status           text not null check (status in ('Open','Closed')),
  waiver_amount    numeric(14,2) not null default 0,
  ledger_balance   numeric(14,2) not null default 0,
  batch_id         bigint not null,
  synced_at        timestamptz not null default now()
);

-- (ii) Caryaati Rental Contracts Report — only contracts linked to a waiver / booking / claim
create table if not exists dw.contracts (
  contract_no      bigint primary key,
  customer_name    text not null,
  email            text,
  mobile_raw       text,
  mobile           text,          -- digits only, international format (e.g. 971501234567)
  mobile_valid     boolean not null default false,
  vehicle          text,
  plate            text,
  model_year       int,
  pickup_at        timestamp,
  dropoff_at       timestamp,
  km_out           text,
  days             int,
  deposit          numeric(14,2) default 0,
  rent             numeric(14,2) default 0,
  salik            numeric(14,2) default 0,
  fine             numeric(14,2) default 0,
  other_charges    numeric(14,2) default 0,
  vat              numeric(14,2) default 0,
  total_amount     numeric(14,2) default 0,
  paid_amount      numeric(14,2) default 0,
  vat_paid         numeric(14,2) default 0,
  balance          numeric(14,2) default 0,
  status           text,
  contract_type    text,
  rental_type      text,
  source           text,
  company_name     text,
  batch_id         bigint not null,
  synced_at        timestamptz not null default now()
);

-- (iii) Caryaati Rental Payment Report — rent receipts for linked contracts
create table if not exists dw.payments (
  row_key          text primary key,
  invoice_no       text not null,
  contract_no      bigint not null,
  invoice_date     date,
  rental_type      text,
  debtor_name      text,
  invoice_amount   numeric(14,2) default 0,
  vat              numeric(14,2) default 0,
  net_amount       numeric(14,2) default 0,
  batch_id         bigint not null,
  synced_at        timestamptz not null default now()
);
create index if not exists payments_contract_idx on dw.payments(contract_no);

-- (iv) Cardoo Booking Report
create table if not exists dw.bookings (
  row_key          text primary key,        -- Cardoo "Deposit free id"
  contract_no      bigint not null,
  contract_raw     text,
  contract_variant text,                    -- e.g. 'long' for "18483-long"
  booking_no       text,
  booking_type     text,
  cancelled        boolean not null default false,
  start_at         timestamp,
  end_at           timestamp,
  close_at         timestamp,
  deposit_covered  numeric(14,2) default 0,
  total_price      numeric(14,2),
  monthly_price    numeric(14,2),
  currency         text,
  comment          text,
  booked_at        timestamp,
  user_label       text,
  partner          text,
  batch_id         bigint not null,
  synced_at        timestamptz not null default now()
);
create index if not exists bookings_contract_idx on dw.bookings(contract_no);

-- (v) Cardoo Excess Report (claims already submitted)
create table if not exists dw.claims (
  row_key          text primary key,        -- contract_raw|title
  contract_no      bigint not null,
  contract_raw     text,
  title            text,
  claim_date       date,
  currency         text,
  deposit_amount   numeric(14,2) default 0,
  excess_sum       numeric(14,2) default 0,
  status           text,
  approved_amount  numeric(14,2),
  last_comment     text,
  partner          text,
  batch_id         bigint not null,
  synced_at        timestamptz not null default now()
);
create index if not exists claims_contract_idx on dw.claims(contract_no);

-- ---------------------------------------------------------------------
-- 4. Work data entered in the app (never overwritten by a sync)
-- ---------------------------------------------------------------------
create table if not exists dw.cases (
  contract_no        bigint primary key,
  phone_override     text,
  payment_link       text,
  notes              text,
  promise_date       date,
  claim_submitted_at date,
  claim_amount       numeric(14,2),
  paid_marked_at     date,
  on_hold            boolean not null default false,
  assigned_to        text,
  contact_count      int not null default 0,
  first_contact_at   timestamptz,
  last_contact_at    timestamptz,
  last_template      text,
  updated_by         text,
  updated_at         timestamptz not null default now()
);

create table if not exists dw.activity (
  id           bigint generated always as identity primary key,
  contract_no  bigint,
  action       text not null,
  details      jsonb not null default '{}'::jsonb,
  username     text,
  created_at   timestamptz not null default now()
);
create index if not exists activity_contract_idx on dw.activity(contract_no, created_at desc);
create index if not exists activity_created_idx on dw.activity(created_at desc);

create table if not exists dw.settings (
  key         text primary key,
  value       jsonb not null,
  updated_by  text,
  updated_at  timestamptz not null default now()
);

-- RLS on, no policies → no direct API access at all
alter table dw.app_users      enable row level security;
alter table dw.app_sessions   enable row level security;
alter table dw.import_batches enable row level security;
alter table dw.import_chunks  enable row level security;
alter table dw.waivers        enable row level security;
alter table dw.contracts      enable row level security;
alter table dw.payments       enable row level security;
alter table dw.bookings       enable row level security;
alter table dw.claims         enable row level security;
alter table dw.cases          enable row level security;
alter table dw.activity       enable row level security;
alter table dw.settings       enable row level security;

-- ---------------------------------------------------------------------
-- 5. Default settings (only inserted if missing)
-- ---------------------------------------------------------------------
insert into dw.settings(key, value) values
('general', jsonb_build_object(
   'company_name',        'Caryaati',
   'company_phone',       '',
   'currency',            'AED',
   'min_outstanding',     5,
   'claim_after_days',    3,
   'claim_after_reminders', 2,
   'claim_deadline_days', 30,
   'default_country_code','971',
   'tags', jsonb_build_array('Walk-in','Caryaati-Web','Caryaati-App','Vendor-Web','Vendor-App','Mobile-App','Website','Corporate','Referral','Broker')
)),
('templates', jsonb_build_array(
  jsonb_build_object('id','reminder1','name','1 · Friendly reminder','body',
E'Dear {name},\n\nGreetings from {company}.\n\nOur records show an outstanding balance of *{currency} {amount}* on your closed rental agreement *#{contract}* ({vehicle}, {open_date} – {close_date}).\n\nYou can settle it securely using this link:\n{payment_link}\n\nIf you have already paid, please share the receipt and kindly ignore this message.\n\nThank you,\n{company}'),
  jsonb_build_object('id','reminder2','name','2 · Second reminder','body',
E'Dear {name},\n\nThis is a follow-up regarding the unpaid balance of *{currency} {amount}* on rental agreement *#{contract}* ({vehicle}), closed on {close_date}.\n\nPlease complete the payment today using the secure link below:\n{payment_link}\n\nFor any questions about the charges, just reply to this message and our team will help.\n\nRegards,\n{company}'),
  jsonb_build_object('id','final','name','3 · Final notice','body',
E'Dear {name},\n\n*Final notice* — rental agreement *#{contract}* still has an outstanding balance of *{currency} {amount}*.\n\nAs this rental was issued under our deposit-free (deposit waiver) program, if the balance is not settled within 48 hours the amount will be forwarded to our deposit-protection partner for recovery.\n\nPay now: {payment_link}\n\n{company}')
))
on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- 6. Internal helpers (schema dw → not callable through the API)
-- ---------------------------------------------------------------------
create or replace function dw.auth(p_token uuid, p_min_role text default 'agent')
returns dw.app_users
language plpgsql security definer
set search_path = dw, public, extensions
as $$
declare
  u dw.app_users;
  rank_need int := case p_min_role when 'admin' then 3 when 'manager' then 2 else 1 end;
  rank_have int;
begin
  select u2.* into u
  from dw.app_sessions s join dw.app_users u2 on u2.id = s.user_id
  where s.token = p_token and s.expires_at > now() and u2.is_active;
  if not found then
    raise exception 'SESSION_EXPIRED' using errcode = '28000';
  end if;
  rank_have := case u.role when 'admin' then 3 when 'manager' then 2 else 1 end;
  if rank_have < rank_need then
    raise exception 'Your role (%) is not allowed to do this.', u.role using errcode = '42501';
  end if;
  -- sliding expiry
  update dw.app_sessions set expires_at = now() + interval '12 hours'
   where token = p_token and expires_at < now() + interval '11 hours';
  return u;
end $$;

create or replace function dw.user_json(u dw.app_users)
returns jsonb language sql immutable as $$
  select jsonb_build_object('username', u.username, 'full_name', u.full_name, 'role', u.role)
$$;

-- ---------------------------------------------------------------------
-- 7. Public API (called from the browser with supabase.rpc)
-- ---------------------------------------------------------------------

-- Login -------------------------------------------------------------
create or replace function public.dw_login(p_username text, p_password text, p_user_agent text default null)
returns jsonb
language plpgsql security definer
set search_path = dw, public, extensions
as $$
-- NOTE: failures are RETURNED as {"error": ...} instead of raised, so the
-- failed-attempt counter is committed (a raised error would roll it back).
declare
  u dw.app_users;
  t uuid;
  fails int;
begin
  select * into u from dw.app_users where lower(username) = lower(trim(coalesce(p_username,'')));
  if not found then
    perform pg_sleep(0.4);
    return jsonb_build_object('error', 'Invalid user ID or password');
  end if;
  if not u.is_active then
    return jsonb_build_object('error', 'This account is disabled. Contact your administrator.');
  end if;
  if u.locked_until is not null and u.locked_until > now() then
    return jsonb_build_object('error', 'Too many failed attempts. Account locked until '
      || to_char(u.locked_until at time zone 'Asia/Dubai', 'HH24:MI') || ' (Dubai time).');
  end if;
  if u.password_hash <> extensions.crypt(coalesce(p_password,''), u.password_hash) then
    fails := case when u.locked_until is not null then 1 else u.failed_attempts + 1 end;
    update dw.app_users
       set failed_attempts = fails,
           locked_until = case when fails >= 5 then now() + interval '15 minutes' else null end
     where id = u.id;
    perform pg_sleep(0.4);
    if fails >= 5 then
      return jsonb_build_object('error', 'Too many failed attempts. Account locked for 15 minutes.');
    end if;
    return jsonb_build_object('error', 'Invalid user ID or password', 'attempts_left', 5 - fails);
  end if;

  update dw.app_users set failed_attempts = 0, locked_until = null, last_login_at = now() where id = u.id;
  delete from dw.app_sessions where expires_at < now();
  insert into dw.app_sessions(user_id, user_agent) values (u.id, left(p_user_agent, 300)) returning token into t;
  insert into dw.activity(action, username, details) values ('login', u.username, '{}'::jsonb);
  return jsonb_build_object('token', t, 'user', dw.user_json(u));
end $$;

create or replace function public.dw_session(p_token uuid)
returns jsonb language plpgsql security definer set search_path = dw, public, extensions as $$
declare u dw.app_users;
begin
  u := dw.auth(p_token);
  return jsonb_build_object('user', dw.user_json(u));
end $$;

create or replace function public.dw_logout(p_token uuid)
returns void language sql security definer set search_path = dw, public, extensions as $$
  delete from dw.app_sessions where token = p_token;
$$;

create or replace function public.dw_change_password(p_token uuid, p_old text, p_new text)
returns void language plpgsql security definer set search_path = dw, public, extensions as $$
declare u dw.app_users;
begin
  u := dw.auth(p_token);
  if u.password_hash <> extensions.crypt(p_old, u.password_hash) then
    raise exception 'Current password is incorrect';
  end if;
  if length(coalesce(p_new,'')) < 8 then
    raise exception 'New password must be at least 8 characters';
  end if;
  update dw.app_users set password_hash = extensions.crypt(p_new, extensions.gen_salt('bf', 10)) where id = u.id;
  delete from dw.app_sessions where user_id = u.id and token <> p_token;
end $$;

-- Load everything the dashboard needs in one round-trip --------------
create or replace function public.dw_get_dataset(p_token uuid)
returns jsonb language plpgsql security definer set search_path = dw, public, extensions as $$
declare u dw.app_users;
begin
  u := dw.auth(p_token);
  return jsonb_build_object(
    'user',      dw.user_json(u),
    'waivers',   coalesce((select jsonb_agg(to_jsonb(w) - 'batch_id' - 'synced_at') from dw.waivers w), '[]'),
    'contracts', coalesce((select jsonb_agg(to_jsonb(c) - 'batch_id' - 'synced_at') from dw.contracts c), '[]'),
    'payments',  coalesce((select jsonb_agg(to_jsonb(p) - 'batch_id' - 'synced_at') from dw.payments p), '[]'),
    'bookings',  coalesce((select jsonb_agg(to_jsonb(b) - 'batch_id' - 'synced_at') from dw.bookings b), '[]'),
    'claims',    coalesce((select jsonb_agg(to_jsonb(x) - 'batch_id' - 'synced_at') from dw.claims x), '[]'),
    'cases',     coalesce((select jsonb_agg(to_jsonb(k)) from dw.cases k), '[]'),
    'settings',  coalesce((select jsonb_object_agg(key, value) from dw.settings), '{}'),
    'last_batch',(select to_jsonb(b) - 'started_by' from dw.import_batches b where status = 'completed' order by id desc limit 1)
  );
end $$;

-- Sync: begin → rows (chunked into staging) → finish (atomic swap) ----
create or replace function public.dw_sync_begin(p_token uuid, p_files jsonb, p_summary jsonb)
returns bigint language plpgsql security definer set search_path = dw, public, extensions as $$
declare u dw.app_users; b bigint;
begin
  u := dw.auth(p_token, 'manager');
  -- clean up abandoned batches
  update dw.import_batches set status = 'failed', completed_at = now()
   where status = 'running' and started_at < now() - interval '30 minutes';
  delete from dw.import_chunks c using dw.import_batches b where b.id = c.batch_id and b.status <> 'running';
  insert into dw.import_batches(files, summary, started_by) values (coalesce(p_files,'[]'), coalesce(p_summary,'{}'), u.id)
  returning id into b;
  return b;
end $$;

create or replace function public.dw_sync_rows(p_token uuid, p_batch bigint, p_table text, p_rows jsonb)
returns int language plpgsql security definer set search_path = dw, public, extensions as $$
declare u dw.app_users;
begin
  u := dw.auth(p_token, 'manager');
  if p_table not in ('waivers','contracts','payments','bookings','claims') then
    raise exception 'Unknown table %', p_table;
  end if;
  if jsonb_typeof(p_rows) <> 'array' then raise exception 'Rows must be a JSON array'; end if;
  if not exists (select 1 from dw.import_batches where id = p_batch and status = 'running') then
    raise exception 'Import batch % is not running', p_batch;
  end if;
  insert into dw.import_chunks(batch_id, tbl, rows) values (p_batch, p_table, p_rows);
  return jsonb_array_length(p_rows);
end $$;

-- Finish: replace all five snapshots inside ONE transaction
create or replace function public.dw_sync_finish(p_token uuid, p_batch bigint)
returns jsonb language plpgsql security definer set search_path = dw, public, extensions as $$
declare u dw.app_users; r jsonb; missing text;
begin
  u := dw.auth(p_token, 'manager');
  perform 1 from dw.import_batches where id = p_batch and status = 'running' for update;
  if not found then raise exception 'Import batch % is not running', p_batch; end if;

  select string_agg(t, ', ') into missing
  from unnest(array['waivers','contracts','payments','bookings','claims']) t
  where not exists (select 1 from dw.import_chunks c where c.batch_id = p_batch and c.tbl = t);
  if missing is not null then raise exception 'Upload incomplete, missing: %', missing; end if;

  delete from dw.waivers where true;  -- explicit WHERE keeps Supabase pg-safeupdate happy
  insert into dw.waivers(contract_no, customer_name, raw_customer, raw_contract, source_tag, vehicle, plate,
                         open_date, close_date, status, waiver_amount, ledger_balance, batch_id)
  select distinct on (x.contract_no)
         x.contract_no, x.customer_name, x.raw_customer, x.raw_contract, x.source_tag, x.vehicle, x.plate,
         x.open_date, x.close_date, x.status, coalesce(x.waiver_amount,0), coalesce(x.ledger_balance,0), p_batch
  from dw.import_chunks c, jsonb_populate_recordset(null::dw.waivers, c.rows) x
  where c.batch_id = p_batch and c.tbl = 'waivers'
  order by x.contract_no;

  delete from dw.contracts where true;  -- explicit WHERE keeps Supabase pg-safeupdate happy
  insert into dw.contracts(contract_no, customer_name, email, mobile_raw, mobile, mobile_valid, vehicle, plate, model_year,
                           pickup_at, dropoff_at, km_out, days, deposit, rent, salik, fine, other_charges, vat,
                           total_amount, paid_amount, vat_paid, balance, status, contract_type, rental_type, source,
                           company_name, batch_id)
  select distinct on (x.contract_no)
         x.contract_no, x.customer_name, x.email, x.mobile_raw, x.mobile, coalesce(x.mobile_valid,false), x.vehicle, x.plate,
         x.model_year, x.pickup_at, x.dropoff_at, x.km_out, x.days, x.deposit, x.rent, x.salik, x.fine, x.other_charges,
         x.vat, x.total_amount, x.paid_amount, x.vat_paid, x.balance, x.status, x.contract_type, x.rental_type, x.source,
         x.company_name, p_batch
  from dw.import_chunks c, jsonb_populate_recordset(null::dw.contracts, c.rows) x
  where c.batch_id = p_batch and c.tbl = 'contracts'
  order by x.contract_no;

  delete from dw.payments where true;  -- explicit WHERE keeps Supabase pg-safeupdate happy
  insert into dw.payments(row_key, invoice_no, contract_no, invoice_date, rental_type, debtor_name,
                          invoice_amount, vat, net_amount, batch_id)
  select distinct on (x.row_key)
         x.row_key, x.invoice_no, x.contract_no, x.invoice_date, x.rental_type, x.debtor_name,
         x.invoice_amount, x.vat, x.net_amount, p_batch
  from dw.import_chunks c, jsonb_populate_recordset(null::dw.payments, c.rows) x
  where c.batch_id = p_batch and c.tbl = 'payments'
  order by x.row_key;

  delete from dw.bookings where true;  -- explicit WHERE keeps Supabase pg-safeupdate happy
  insert into dw.bookings(row_key, contract_no, contract_raw, contract_variant, booking_no, booking_type, cancelled,
                          start_at, end_at, close_at, deposit_covered, total_price, monthly_price, currency, comment,
                          booked_at, user_label, partner, batch_id)
  select distinct on (x.row_key)
         x.row_key, x.contract_no, x.contract_raw, x.contract_variant, x.booking_no, x.booking_type, coalesce(x.cancelled,false),
         x.start_at, x.end_at, x.close_at, x.deposit_covered, x.total_price, x.monthly_price, x.currency, x.comment,
         x.booked_at, x.user_label, x.partner, p_batch
  from dw.import_chunks c, jsonb_populate_recordset(null::dw.bookings, c.rows) x
  where c.batch_id = p_batch and c.tbl = 'bookings'
  order by x.row_key;

  delete from dw.claims where true;  -- explicit WHERE keeps Supabase pg-safeupdate happy
  insert into dw.claims(row_key, contract_no, contract_raw, title, claim_date, currency, deposit_amount, excess_sum,
                        status, approved_amount, last_comment, partner, batch_id)
  select distinct on (x.row_key)
         x.row_key, x.contract_no, x.contract_raw, x.title, x.claim_date, x.currency, x.deposit_amount, x.excess_sum,
         x.status, x.approved_amount, x.last_comment, x.partner, p_batch
  from dw.import_chunks c, jsonb_populate_recordset(null::dw.claims, c.rows) x
  where c.batch_id = p_batch and c.tbl = 'claims'
  order by x.row_key;

  delete from dw.import_chunks where batch_id = p_batch;

  r := jsonb_build_object(
    'waivers',   (select count(*) from dw.waivers),
    'contracts', (select count(*) from dw.contracts),
    'payments',  (select count(*) from dw.payments),
    'bookings',  (select count(*) from dw.bookings),
    'claims',    (select count(*) from dw.claims));
  update dw.import_batches set status = 'completed', completed_at = now(),
         summary = summary || jsonb_build_object('stored', r)
   where id = p_batch;
  insert into dw.activity(action, username, details) values ('sync', u.username, jsonb_build_object('batch', p_batch, 'stored', r));
  return r;
end $$;

create or replace function public.dw_sync_abort(p_token uuid, p_batch bigint)
returns void language plpgsql security definer set search_path = dw, public, extensions as $$
declare u dw.app_users;
begin
  u := dw.auth(p_token, 'manager');
  update dw.import_batches set status = 'failed', completed_at = now() where id = p_batch and status = 'running';
  delete from dw.import_chunks where batch_id = p_batch;
end $$;

create or replace function public.dw_list_batches(p_token uuid, p_limit int default 20)
returns jsonb language plpgsql security definer set search_path = dw, public, extensions as $$
declare u dw.app_users;
begin
  u := dw.auth(p_token);
  return coalesce((
    select jsonb_agg(x order by (x->>'id')::bigint desc) from (
      select to_jsonb(b) - 'started_by' || jsonb_build_object('started_by_name', au.username) as x
      from dw.import_batches b left join dw.app_users au on au.id = b.started_by
      order by b.id desc limit greatest(1, least(p_limit, 200))
    ) q), '[]');
end $$;

-- Case work ----------------------------------------------------------
create or replace function public.dw_save_case(p_token uuid, p_contract bigint, p_patch jsonb)
returns jsonb language plpgsql security definer set search_path = dw, public, extensions as $$
declare u dw.app_users; k dw.cases;
begin
  u := dw.auth(p_token);
  insert into dw.cases(contract_no, updated_by) values (p_contract, u.username) on conflict (contract_no) do nothing;
  update dw.cases c set
    phone_override     = case when p_patch ? 'phone_override'     then nullif(p_patch->>'phone_override','')            else c.phone_override end,
    payment_link       = case when p_patch ? 'payment_link'       then nullif(trim(p_patch->>'payment_link'),'')        else c.payment_link end,
    notes              = case when p_patch ? 'notes'              then nullif(p_patch->>'notes','')                     else c.notes end,
    promise_date       = case when p_patch ? 'promise_date'       then nullif(p_patch->>'promise_date','')::date        else c.promise_date end,
    claim_submitted_at = case when p_patch ? 'claim_submitted_at' then nullif(p_patch->>'claim_submitted_at','')::date  else c.claim_submitted_at end,
    claim_amount       = case when p_patch ? 'claim_amount'       then nullif(p_patch->>'claim_amount','')::numeric     else c.claim_amount end,
    paid_marked_at     = case when p_patch ? 'paid_marked_at'     then nullif(p_patch->>'paid_marked_at','')::date      else c.paid_marked_at end,
    on_hold            = case when p_patch ? 'on_hold'            then coalesce((p_patch->>'on_hold')::boolean,false)   else c.on_hold end,
    assigned_to        = case when p_patch ? 'assigned_to'        then nullif(p_patch->>'assigned_to','')               else c.assigned_to end,
    updated_by = u.username,
    updated_at = now()
  where c.contract_no = p_contract
  returning * into k;

  insert into dw.activity(contract_no, action, username, details)
  values (p_contract, 'case_update', u.username, p_patch);
  return to_jsonb(k);
end $$;

create or replace function public.dw_log_activity(p_token uuid, p_contract bigint, p_action text, p_details jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = dw, public, extensions as $$
declare u dw.app_users; k dw.cases;
begin
  u := dw.auth(p_token);
  insert into dw.activity(contract_no, action, username, details)
  values (p_contract, p_action, u.username, coalesce(p_details,'{}'::jsonb));

  if p_contract is not null and p_action in ('whatsapp','call','email','sms') then
    insert into dw.cases(contract_no, updated_by) values (p_contract, u.username) on conflict (contract_no) do nothing;
    update dw.cases set
      contact_count    = contact_count + 1,
      first_contact_at = coalesce(first_contact_at, now()),
      last_contact_at  = now(),
      last_template    = coalesce(p_details->>'template', last_template),
      updated_by       = u.username,
      updated_at       = now()
    where contract_no = p_contract
    returning * into k;
    return to_jsonb(k);
  end if;
  return (select to_jsonb(c) from dw.cases c where c.contract_no = p_contract);
end $$;

create or replace function public.dw_get_activity(p_token uuid, p_contract bigint default null, p_limit int default 300)
returns jsonb language plpgsql security definer set search_path = dw, public, extensions as $$
declare u dw.app_users;
begin
  u := dw.auth(p_token);
  return coalesce((
    select jsonb_agg(to_jsonb(a) order by a.created_at desc) from (
      select * from dw.activity
      where (p_contract is null or contract_no = p_contract)
      order by created_at desc
      limit greatest(1, least(p_limit, 2000))
    ) a), '[]');
end $$;

-- Settings -------------------------------------------------------------
create or replace function public.dw_save_setting(p_token uuid, p_key text, p_value jsonb)
returns jsonb language plpgsql security definer set search_path = dw, public, extensions as $$
declare u dw.app_users;
begin
  u := dw.auth(p_token, 'manager');
  if p_key not in ('general','templates') then raise exception 'Unknown setting %', p_key; end if;
  insert into dw.settings(key, value, updated_by, updated_at) values (p_key, p_value, u.username, now())
  on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
  insert into dw.activity(action, username, details) values ('settings', u.username, jsonb_build_object('key', p_key));
  return p_value;
end $$;

-- ---------------------------------------------------------------------
-- 8. Grants: the API roles may only EXECUTE the public dw_* functions
-- ---------------------------------------------------------------------
revoke all on all tables    in schema dw from public;
revoke all on all functions in schema dw from public;
revoke execute on function public.dw_login(text,text,text)                    from public;
revoke execute on function public.dw_session(uuid)                            from public;
revoke execute on function public.dw_logout(uuid)                             from public;
revoke execute on function public.dw_change_password(uuid,text,text)         from public;
revoke execute on function public.dw_get_dataset(uuid)                        from public;
revoke execute on function public.dw_sync_begin(uuid,jsonb,jsonb)            from public;
revoke execute on function public.dw_sync_rows(uuid,bigint,text,jsonb)       from public;
revoke execute on function public.dw_sync_finish(uuid,bigint)                from public;
revoke execute on function public.dw_sync_abort(uuid,bigint)                 from public;
revoke execute on function public.dw_list_batches(uuid,int)                  from public;
revoke execute on function public.dw_save_case(uuid,bigint,jsonb)            from public;
revoke execute on function public.dw_log_activity(uuid,bigint,text,jsonb)    from public;
revoke execute on function public.dw_get_activity(uuid,bigint,int)           from public;
revoke execute on function public.dw_save_setting(uuid,text,jsonb)           from public;

do $$
declare r text;
begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant execute on function public.dw_login(text,text,text) to %I', r);
      execute format('grant execute on function public.dw_session(uuid) to %I', r);
      execute format('grant execute on function public.dw_logout(uuid) to %I', r);
      execute format('grant execute on function public.dw_change_password(uuid,text,text) to %I', r);
      execute format('grant execute on function public.dw_get_dataset(uuid) to %I', r);
      execute format('grant execute on function public.dw_sync_begin(uuid,jsonb,jsonb) to %I', r);
      execute format('grant execute on function public.dw_sync_rows(uuid,bigint,text,jsonb) to %I', r);
      execute format('grant execute on function public.dw_sync_finish(uuid,bigint) to %I', r);
      execute format('grant execute on function public.dw_sync_abort(uuid,bigint) to %I', r);
      execute format('grant execute on function public.dw_list_batches(uuid,int) to %I', r);
      execute format('grant execute on function public.dw_save_case(uuid,bigint,jsonb) to %I', r);
      execute format('grant execute on function public.dw_log_activity(uuid,bigint,text,jsonb) to %I', r);
      execute format('grant execute on function public.dw_get_activity(uuid,bigint,int) to %I', r);
      execute format('grant execute on function public.dw_save_setting(uuid,text,jsonb) to %I', r);
    end if;
  end loop;
end $$;

-- Ask PostgREST to pick up the new functions immediately
notify pgrst, 'reload schema';
