-- =====================================================================
--  Premium Car Rentals workspace — migration 006
--  COLLECTION CENTER (formerly "Expense Vault") inside this project.
--  Run AFTER SQL_001 … SQL_005 (Supabase → SQL Editor). Safe to re-run.
--  Existing Deposit Waiver data is not touched.
--
--  What it adds
--   * Schema "cc" with the Collection Center tables, exactly as in Expense
--     Vault migrations 001–017: expense_records, received_records,
--     cash_vault_counts, cash_people, staff_balance_transactions,
--     payment_types, collection_reports, card_refunds, settings.
--     Same columns, generated totals, checks, row order, 3-day edit window,
--     imported-row lock, payment-type protection and audit fields.
--   * One login for both modules: dw.app_users gets a profile photo,
--     Collection Center permissions (cash_vault / expenses / received:
--     none·view·edit, export, import) and a Deposit Waiver on/off switch.
--     Administrators are the "owner" (full access everywhere).
--   * Token-checked API (security definer) — the browser never touches
--     the tables directly; every call is checked against the user's
--     permissions, exactly like the old row-level-security policies.
-- =====================================================================

create schema if not exists cc;
revoke all on schema cc from public;

-- ---------------------------------------------------------------------
-- 1. Users: profile + permissions (one login for both modules)
-- ---------------------------------------------------------------------
alter table dw.app_users add column if not exists avatar_data    text;
alter table dw.app_users add column if not exists cc_permissions jsonb;
alter table dw.app_users add column if not exists dw_access      boolean not null default true;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'app_users_avatar_data_format') then
    alter table dw.app_users add constraint app_users_avatar_data_format
      check (avatar_data is null or (avatar_data like 'data:image/%' and char_length(avatar_data) <= 400000));
  end if;
end $$;

-- Existing users keep everything they had in Deposit Waiver and get no
-- Collection Center access until an administrator grants it.
update dw.app_users
   set cc_permissions = jsonb_build_object('cash_vault','none','expenses','none','received','none','export',false,'import',false)
 where cc_permissions is null and role <> 'admin';

-- ---------------------------------------------------------------------
-- 2. Helpers
-- ---------------------------------------------------------------------
create or replace function dw.user_json(u dw.app_users)
returns jsonb language sql stable as $$
  select jsonb_build_object(
    'id', u.id, 'username', u.username, 'full_name', u.full_name, 'role', u.role,
    'dw_access', u.role = 'admin' or u.dw_access,
    'avatar', u.avatar_data,
    'cc', case when u.role = 'admin'
               then jsonb_build_object('cash_vault','edit','expenses','edit','received','edit','export',true,'import',true)
               else coalesce(u.cc_permissions, '{}'::jsonb) end)
$$;

-- Session check. 'session' = any signed-in user (home page, password);
-- every other level also requires Deposit Waiver access.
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
  if p_min_role <> 'session' and u.role <> 'admin' and not u.dw_access then
    raise exception 'You do not have access to the Deposit Waiver Control Center.' using errcode = '42501';
  end if;
  rank_have := case u.role when 'admin' then 3 when 'manager' then 2 else 1 end;
  if rank_have < rank_need then
    raise exception 'Your role (%) is not allowed to do this.', u.role using errcode = '42501';
  end if;
  update dw.app_sessions set expires_at = now() + interval '12 hours'
   where token = p_token and expires_at < now() + interval '11 hours';
  return u;
end $$;

create or replace function public.dw_session(p_token uuid)
returns jsonb language plpgsql security definer set search_path = dw, public, extensions as $$
declare u dw.app_users;
begin
  u := dw.auth(p_token, 'session');
  return jsonb_build_object('user', dw.user_json(u));
end $$;

create or replace function public.dw_change_password(p_token uuid, p_old text, p_new text)
returns void language plpgsql security definer set search_path = dw, public, extensions as $$
declare u dw.app_users;
begin
  u := dw.auth(p_token, 'session');
  if u.password_hash <> extensions.crypt(coalesce(p_old,''), u.password_hash) then
    raise exception 'The current password is incorrect.';
  end if;
  if length(coalesce(p_new,'')) < 8 then
    raise exception 'The new password must be at least 8 characters.';
  end if;
  if p_new = p_old then
    raise exception 'The new password must be different from the current one.';
  end if;
  update dw.app_users set password_hash = extensions.crypt(p_new, extensions.gen_salt('bf', 10)) where id = u.id;
  delete from dw.app_sessions where user_id = u.id and token <> p_token;
end $$;

-- Collection Center session: any active user; remembers who is acting
-- (used by the audit triggers below).
create or replace function cc.auth(p_token uuid)
returns dw.app_users
language plpgsql security definer
set search_path = dw, cc, public, extensions
as $$
declare u dw.app_users;
begin
  u := dw.auth(p_token, 'session');
  perform set_config('cc.user', u.username, true);
  return u;
end $$;

create or replace function cc.level(u dw.app_users, p_section text)
returns text language sql stable as $$
  select case
    when u.role = 'admin' then 'edit'
    when (u.cc_permissions ->> p_section) in ('none','view','edit') then u.cc_permissions ->> p_section
    else 'none' end
$$;

create or replace function cc.flag(u dw.app_users, p_flag text)
returns boolean language sql stable as $$
  select u.role = 'admin' or coalesce((u.cc_permissions ->> p_flag)::boolean, false)
$$;

create or replace function cc.is_owner(u dw.app_users)
returns boolean language sql stable as $$ select u.role = 'admin' $$;

create or replace function cc.has_any(u dw.app_users)
returns boolean language sql stable as $$
  select u.role = 'admin' or cc.level(u,'cash_vault') <> 'none' or cc.level(u,'expenses') <> 'none' or cc.level(u,'received') <> 'none'
$$;

create or replace function cc.current_user_name()
returns text language sql stable as $$ select nullif(current_setting('cc.user', true), '') $$;

-- Dubai "today" minus 2 days: the first date that can still be changed.
create or replace function cc.edit_window_start()
returns date language sql stable as $$ select ((now() at time zone 'Asia/Dubai')::date - 2) $$;

-- ---------------------------------------------------------------------
-- 3. Tables (final shape of Expense Vault migrations 001–017)
-- ---------------------------------------------------------------------
create table if not exists cc.payment_types (
  name text primary key,
  counts_as_cash boolean not null default false,
  use_in_expenses boolean not null default true,
  use_in_received boolean not null default true,
  sort_order integer not null default 100,
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payment_types_name_format check (name = btrim(name) and char_length(name) between 1 and 30)
);
insert into cc.payment_types (name, counts_as_cash, use_in_expenses, use_in_received, sort_order, is_system) values
  ('Cash', true, true, true, 1, true),
  ('Bank', false, true, true, 2, true),
  ('Card', false, false, false, 3, false),
  ('Credit Card', false, false, false, 4, false),
  ('Debit Card', false, false, false, 5, false),
  ('Travel Card', false, false, false, 6, false)
on conflict (name) do nothing;

create sequence if not exists cc.expense_records_sort_seq;
create table if not exists cc.expense_records (
  id uuid primary key default gen_random_uuid(),
  entry_date date not null default current_date,
  supplier text not null default '',
  trn_number text not null default '---',
  spent_by text not null default '',
  invoice_number text not null default '',
  salik numeric(14,2) not null default 0,
  renewal numeric(14,2) not null default 0,
  new_reg numeric(14,2) not null default 0,
  rta_passing numeric(14,2) not null default 0,
  fines numeric(14,2) not null default 0,
  fuel numeric(14,2) not null default 0,
  taxi numeric(14,2) not null default 0,
  metro numeric(14,2) not null default 0,
  parking numeric(14,2) not null default 0,
  wash numeric(14,2) not null default 0,
  rental_fine_rf numeric(14,2) not null default 0,
  fd_refund numeric(14,2) not null default 0,
  lunch numeric(14,2) not null default 0,
  marketing numeric(14,2) not null default 0,
  salary numeric(14,2) not null default 0,
  servicing numeric(14,2) not null default 0,
  drawing numeric(14,2) not null default 0,
  director numeric(14,2) not null default 0,
  heyaza numeric(14,2) not null default 0,
  office_supplies numeric(14,2) not null default 0,
  misc_exp numeric(14,2) not null default 0,
  other_exp numeric(14,2) not null default 0,
  al_insaf numeric(14,2) not null default 0,
  charity numeric(14,2) not null default 0,
  vat numeric(14,2) not null default 0,
  total numeric(16,2) generated always as (
    salik + renewal + new_reg + rta_passing + fines + fuel + taxi + metro + parking + wash +
    rental_fine_rf + fd_refund + lunch + marketing + salary + servicing + drawing + director +
    heyaza + office_supplies + misc_exp + other_exp + al_insaf + charity + vat
  ) stored,
  transaction_type text not null default 'Cash' references cc.payment_types(name) on update restrict on delete restrict,
  sort_order numeric not null default nextval('cc.expense_records_sort_seq'),
  is_imported boolean not null default false,
  created_by text,
  updated_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists cc_expense_entry_date_idx on cc.expense_records (entry_date desc);
create index if not exists cc_expense_sort_idx on cc.expense_records (sort_order);
create index if not exists cc_expense_type_idx on cc.expense_records (transaction_type);

create sequence if not exists cc.received_records_sort_seq;
create table if not exists cc.received_records (
  id uuid primary key default gen_random_uuid(),
  entry_date date not null default current_date,
  name text not null default '',
  rent numeric(14,2) not null default 0,
  salik numeric(14,2) not null default 0,
  fines numeric(14,2) not null default 0,
  vat numeric(14,2) not null default 0,
  cdw numeric(14,2) not null default 0,
  add_dri numeric(14,2) not null default 0,
  low_fuel numeric(14,2) not null default 0,
  fine_deposit numeric(14,2) not null default 0,
  waiver numeric(14,2) not null default 0,
  withdraw numeric(14,2) not null default 0,
  sold_cars numeric(14,2) not null default 0,
  pickup_delivery numeric(14,2) not null default 0,
  ins_exc numeric(14,2) not null default 0,
  freeze_amount numeric(14,2) not null default 0,
  tyre numeric(14,2) not null default 0,
  damage numeric(14,2) not null default 0,
  ex_km numeric(14,2) not null default 0,
  others numeric(14,2) not null default 0,
  total numeric(16,2) generated always as (
    rent + salik + fines + vat + cdw + add_dri + low_fuel + fine_deposit +
    waiver + withdraw + sold_cars + pickup_delivery + ins_exc + freeze_amount +
    tyre + damage + ex_km + others
  ) stored,
  transaction_type text not null default 'Cash' references cc.payment_types(name) on update restrict on delete restrict,
  merchant text not null default '',
  sort_order numeric not null default nextval('cc.received_records_sort_seq'),
  is_imported boolean not null default false,
  created_by text,
  updated_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists cc_received_entry_date_idx on cc.received_records (entry_date desc);
create index if not exists cc_received_sort_idx on cc.received_records (sort_order);
create index if not exists cc_received_type_idx on cc.received_records (transaction_type);

create table if not exists cc.cash_vault_counts (
  id uuid primary key default gen_random_uuid(),
  count_date date not null default current_date,
  qty_1000 integer not null default 0 check (qty_1000 >= 0),
  qty_500 integer not null default 0 check (qty_500 >= 0),
  qty_200 integer not null default 0 check (qty_200 >= 0),
  qty_100 integer not null default 0 check (qty_100 >= 0),
  qty_50 integer not null default 0 check (qty_50 >= 0),
  qty_20 integer not null default 0 check (qty_20 >= 0),
  qty_10 integer not null default 0 check (qty_10 >= 0),
  qty_5 integer not null default 0 check (qty_5 >= 0),
  qty_1 integer not null default 0 check (qty_1 >= 0),
  qty_050 integer not null default 0 check (qty_050 >= 0),
  qty_025 integer not null default 0 check (qty_025 >= 0),
  total_cash numeric(16,2) generated always as (
      qty_1000::numeric * 1000 + qty_500::numeric * 500 + qty_200::numeric * 200
    + qty_100::numeric * 100 + qty_50::numeric * 50 + qty_20::numeric * 20
    + qty_10::numeric * 10 + qty_5::numeric * 5 + qty_1::numeric
    + qty_050::numeric * 0.50 + qty_025::numeric * 0.25
  ) stored,
  created_by text,
  updated_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cc_cash_vault_counts_one_per_date unique (count_date)
);

create table if not exists cc.cash_people (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 100),
  created_by text,
  updated_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists cc_cash_people_name_ci_unique_idx on cc.cash_people (lower(name));

create table if not exists cc.staff_balance_transactions (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references cc.cash_people(id) on delete cascade,
  txn_date date not null default current_date,
  amount numeric(16,2) not null,
  note text not null default '' check (char_length(note) <= 300),
  created_by text,
  updated_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists cc_staff_txn_person_idx on cc.staff_balance_transactions (person_id, txn_date, created_at);
create index if not exists cc_staff_txn_date_idx on cc.staff_balance_transactions (txn_date);

create table if not exists cc.collection_reports (
  report_date date primary key,
  totals jsonb not null default '{}'::jsonb,
  snapshot jsonb not null default '{}'::jsonb,
  files text[] not null default '{}',
  entries_added integer not null default 0,
  created_by text,
  updated_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists cc.card_refunds (
  id uuid primary key default gen_random_uuid(),
  refund_date date not null,
  original_date date,
  txn_type text not null default 'REFUNDS',
  card_number text not null default '',
  card_last4 text not null default '',
  card_brand text not null default '',
  arn text not null default '',
  auth_code text not null default '',
  amount numeric(14,2) not null check (amount >= 0),
  fee_returned numeric(14,2) not null default 0,
  net_amount numeric(14,2) not null default 0,
  customer_name text not null default '',
  contract_no text not null default '',
  customer_email text not null default '',
  customer_phone text not null default '',
  expense_column text not null default 'rental_fine_rf',
  expense_type text not null default '',
  expense_record_id uuid references cc.expense_records(id) on delete set null,
  merchant_no text not null default '',
  source_file text not null default '',
  notes text not null default '',
  emailed_at timestamptz,
  whatsapp_at timestamptz,
  created_by text,
  updated_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint card_refunds_text_lengths check (
    char_length(customer_name) <= 200 and char_length(customer_email) <= 200
    and char_length(customer_phone) <= 40 and char_length(notes) <= 1000)
);
create unique index if not exists cc_card_refunds_unique_line on cc.card_refunds (arn, auth_code, amount, card_last4);
create index if not exists cc_card_refunds_date_idx on cc.card_refunds (refund_date desc);

create table if not exists cc.app_settings (
  key text primary key check (char_length(key) between 1 and 60),
  value jsonb not null default '{}'::jsonb,
  updated_by text,
  updated_at timestamptz not null default now()
);
insert into cc.app_settings (key, value) values ('company', jsonb_build_object(
  'name', 'Premium Car Rentals DMCC',
  'address', 'Unit G 28, JLT, Dubai, United Arab Emirates',
  'phone', '+971 4 360 9991',
  'email', 'mo@pcr.ae',
  'whatsapp', '',
  'signature', 'Accounts Team',
  'refund_days', '5–10 working days'
)) on conflict (key) do nothing;

-- No direct access from the browser: everything goes through the API below.
do $$
declare t text;
begin
  foreach t in array array['payment_types','expense_records','received_records','cash_vault_counts','cash_people',
                           'staff_balance_transactions','collection_reports','card_refunds','app_settings'] loop
    execute format('alter table cc.%I enable row level security', t);
    execute format('revoke all on cc.%I from public', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 4. Triggers: audit fields, 3-day edit window, imported-row lock,
--    payment-type protection
-- ---------------------------------------------------------------------
create or replace function cc.audit_fields()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(cc.current_user_name(), new.created_by);
    new.created_at := now();
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  new.updated_by := coalesce(cc.current_user_name(), new.updated_by);
  new.updated_at := now();
  return new;
end $$;

create or replace function cc.settings_audit()
returns trigger language plpgsql as $$
begin
  new.updated_by := coalesce(cc.current_user_name(), new.updated_by);
  new.updated_at := now();
  return new;
end $$;

-- Same rule as Expense Vault 011/015/016: rows dated before the window can
-- only be changed while they were entered inside it; imported rows dated
-- before the window are locked at once; is_imported can never change.
create or replace function cc.enforce_edit_window()
returns trigger language plpgsql as $$
declare
  v_column text := tg_argv[0];
  v_start date := cc.edit_window_start();
  v_old jsonb;
  v_old_date date;
  v_old_created date;
  v_old_imported boolean;
begin
  if cc.current_user_name() is null then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if tg_op in ('UPDATE', 'DELETE') then
    v_old := to_jsonb(old);
    v_old_date := (v_old ->> v_column)::date;
    v_old_created := ((v_old ->> 'created_at')::timestamptz at time zone 'Asia/Dubai')::date;
    v_old_imported := coalesce((v_old ->> 'is_imported')::boolean, false);
    if v_old_date is not null and v_old_date < v_start
       and (v_old_imported or v_old_created is null or v_old_created < v_start) then
      raise exception 'Editing is not allowed for older entries. Only entries dated or entered % or later (last 3 days) can be changed or deleted.', to_char(v_start, 'DD/MM/YYYY')
        using errcode = '42501';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if tg_op = 'UPDATE' and v_old ? 'is_imported' then
    new := jsonb_populate_record(new, jsonb_build_object('is_imported', v_old_imported));
  end if;
  return new;
end $$;

create or replace function cc.protect_payment_types()
returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.is_system then
      raise exception 'Cash and Bank are built-in types and cannot be deleted. Untick them instead.' using errcode = '42501';
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' then
    if new.name <> old.name then
      raise exception 'Payment types cannot be renamed. Add a new type instead.' using errcode = '42501';
    end if;
    new.is_system := old.is_system;
    new.created_at := old.created_at;
  end if;
  if new.name = 'Cash' then new.counts_as_cash := true; end if;
  new.updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['expense_records','received_records','cash_vault_counts','cash_people',
                           'staff_balance_transactions','collection_reports','card_refunds'] loop
    execute format('drop trigger if exists cc_audit on cc.%I', t);
    execute format('create trigger cc_audit before insert or update on cc.%I for each row execute function cc.audit_fields()', t);
  end loop;
end $$;
drop trigger if exists cc_audit on cc.app_settings;
create trigger cc_audit before insert or update on cc.app_settings for each row execute function cc.settings_audit();

drop trigger if exists zz_enforce_edit_window on cc.expense_records;
create trigger zz_enforce_edit_window before insert or update or delete on cc.expense_records
for each row execute function cc.enforce_edit_window('entry_date');
drop trigger if exists zz_enforce_edit_window on cc.received_records;
create trigger zz_enforce_edit_window before insert or update or delete on cc.received_records
for each row execute function cc.enforce_edit_window('entry_date');
drop trigger if exists zz_enforce_edit_window on cc.cash_vault_counts;
create trigger zz_enforce_edit_window before insert or update or delete on cc.cash_vault_counts
for each row execute function cc.enforce_edit_window('count_date');

drop trigger if exists payment_types_protect on cc.payment_types;
create trigger payment_types_protect before insert or update or delete on cc.payment_types
for each row execute function cc.protect_payment_types();

-- ---------------------------------------------------------------------
-- 5. Generic table API (replaces the Supabase table client + RLS)
--    p_req = { table, op: select|insert|update|upsert|delete,
--              columns: ["*"] | [...], filters: [{col, op, val}],
--              order: [{col, asc}], range: [from, to], count: bool,
--              values: {} | [{}], on_conflict: "col,col", returning: bool }
-- ---------------------------------------------------------------------
create or replace function cc.coltype(p_rel regclass, p_col text)
returns text language plpgsql stable as $$
declare t text;
begin
  select format_type(a.atttypid, a.atttypmod) into t
  from pg_attribute a where a.attrelid = p_rel and a.attname = p_col and a.attnum > 0 and not a.attisdropped;
  if t is null then raise exception 'Unknown column % on %', p_col, p_rel using errcode = '42703'; end if;
  return t;
end $$;

create or replace function cc.is_generated(p_rel regclass, p_col text)
returns boolean language sql stable as $$
  select coalesce((select a.attgenerated <> '' from pg_attribute a where a.attrelid = p_rel and a.attname = p_col and a.attnum > 0), false)
$$;

-- Same access rules as the Expense Vault RLS policies (migration 014/017).
create or replace function cc.check_access(u dw.app_users, p_table text, p_op text)
returns void language plpgsql stable as $$
declare
  rd boolean; wr boolean; del boolean;
  ex text := cc.level(u,'expenses'); rc text := cc.level(u,'received'); cv text := cc.level(u,'cash_vault');
begin
  case p_table
    when 'expense_records' then rd := ex in ('view','edit'); wr := ex = 'edit'; del := wr;
    when 'received_records' then rd := rc in ('view','edit'); wr := rc = 'edit'; del := wr;
    when 'cash_vault_counts' then rd := cv in ('view','edit'); wr := cv = 'edit'; del := wr;
    when 'staff_balance_transactions', 'cash_people' then rd := cv in ('view','edit'); wr := false; del := false;
    when 'payment_types' then rd := cc.has_any(u); wr := cc.is_owner(u); del := wr;
    when 'collection_reports' then rd := rc in ('view','edit'); wr := rc = 'edit'; del := cc.is_owner(u);
    when 'card_refunds' then
      rd := ex in ('view','edit') or rc in ('view','edit');
      wr := case when p_op = 'insert' then ex = 'edit' else ex = 'edit' or rc = 'edit' end;
      del := cc.is_owner(u);
    when 'app_settings' then rd := cc.has_any(u); wr := cc.is_owner(u); del := wr;
    else raise exception 'Unknown table %', p_table using errcode = '42P01';
  end case;
  if p_op = 'select' and not rd
     or p_op in ('insert','update','upsert') and not wr
     or p_op = 'delete' and not del then
    raise exception 'permission denied for table %', p_table using errcode = '42501';
  end if;
end $$;

create or replace function public.cc_query(p_token uuid, p_req jsonb)
returns jsonb
language plpgsql security definer
set search_path = cc, dw, public, extensions
as $$
declare
  u dw.app_users;
  t text := p_req ->> 'table';
  op text := coalesce(p_req ->> 'op', 'select');
  rel regclass;
  w text := '';
  f jsonb; o jsonb; col text; typ text; k text;
  ord text := '';
  lim text := '';
  sel_cols text[];
  out_expr text;
  vals jsonb;
  cols text[] := '{}';
  collist text; setlist text;
  conflict text[];
  sql text;
  res jsonb;
  cnt bigint;
  want_ret boolean := coalesce((p_req ->> 'returning')::boolean, op = 'select');
begin
  u := cc.auth(p_token);
  if t is null or t !~ '^[a-z_]+$' then raise exception 'Invalid table'; end if;
  perform cc.check_access(u, t, op);
  rel := format('cc.%I', t)::regclass;

  -- filters
  for f in select * from jsonb_array_elements(coalesce(p_req -> 'filters', '[]'::jsonb)) loop
    col := f ->> 'col'; typ := cc.coltype(rel, col);
    w := w || case when w = '' then ' where ' else ' and ' end || case f ->> 'op'
      when 'eq'  then format('%I = %L::%s',  col, f ->> 'val', typ)
      when 'neq' then format('%I is distinct from %L::%s', col, f ->> 'val', typ)
      when 'gt'  then format('%I > %L::%s',  col, f ->> 'val', typ)
      when 'gte' then format('%I >= %L::%s', col, f ->> 'val', typ)
      when 'lt'  then format('%I < %L::%s',  col, f ->> 'val', typ)
      when 'lte' then format('%I <= %L::%s', col, f ->> 'val', typ)
      when 'in'  then format('%I in (select x::%s from jsonb_array_elements_text(%L::jsonb) x)', col, typ, f -> 'val')
      when 'is'  then format('%I is %s', col, case when f -> 'val' = 'null'::jsonb then 'null' when f -> 'val' = 'true'::jsonb then 'true' else 'false' end)
      else null end;
    if w is null then raise exception 'Unsupported filter %', f ->> 'op'; end if;
  end loop;

  -- output columns
  if p_req -> 'columns' is null or p_req -> 'columns' = '["*"]'::jsonb then
    out_expr := 'to_jsonb(r)';
  else
    select array_agg(x) into sel_cols from jsonb_array_elements_text(p_req -> 'columns') x;
    foreach col in array sel_cols loop perform cc.coltype(rel, col); end loop;
    out_expr := format('(select jsonb_object_agg(e.key, e.value) from jsonb_each(to_jsonb(r)) e where e.key = any(%L::text[]))', sel_cols);
  end if;

  if op = 'select' then
    for o in select * from jsonb_array_elements(coalesce(p_req -> 'order', '[]'::jsonb)) loop
      perform cc.coltype(rel, o ->> 'col');
      ord := ord || case when ord = '' then ' order by ' else ', ' end
          || format('%I %s', o ->> 'col', case when coalesce((o ->> 'asc')::boolean, true) then 'asc nulls last' else 'desc nulls first' end);
    end loop;
    if p_req -> 'range' is not null then
      lim := format(' limit %s offset %s', ((p_req -> 'range' ->> 1)::int - (p_req -> 'range' ->> 0)::int + 1), (p_req -> 'range' ->> 0)::int);
    end if;
    sql := format('select coalesce(jsonb_agg(%s), ''[]''::jsonb) from (select * from cc.%I%s%s%s) r', out_expr, t, w, ord, lim);
    execute sql into res;
    if coalesce((p_req ->> 'count')::boolean, false) then
      execute format('select count(*) from cc.%I%s', t, w) into cnt;
    end if;
    return jsonb_build_object('data', res, 'count', cnt);
  end if;

  if op in ('insert', 'upsert', 'update') then
    vals := p_req -> 'values';
    if vals is null then raise exception 'No values'; end if;
    if jsonb_typeof(vals) = 'object' and op <> 'update' then vals := jsonb_build_array(vals); end if;
    -- columns = union of keys; generated and audit columns are ignored
    for k in select distinct e.key from jsonb_array_elements(case when jsonb_typeof(vals) = 'array' then vals else jsonb_build_array(vals) end) v, jsonb_each(v) e loop
      if k in ('created_by','updated_by','created_at','updated_at') then continue; end if;
      perform cc.coltype(rel, k);
      if cc.is_generated(rel, k) then continue; end if;
      cols := cols || k;
    end loop;
    if array_length(cols, 1) is null then raise exception 'Nothing to save'; end if;
    select string_agg(format('%I', c), ', ') into collist from unnest(cols) c;
  end if;

  if op = 'insert' then
    sql := format('with r as (insert into cc.%I (%s) select %s from jsonb_populate_recordset(null::cc.%I, %L) returning *) select coalesce(jsonb_agg(%s), ''[]''::jsonb) from r',
                  t, collist, collist, t, vals, out_expr);
  elsif op = 'upsert' then
    select array_agg(btrim(x)) into conflict from regexp_split_to_table(coalesce(p_req ->> 'on_conflict', ''), ',') x where btrim(x) <> '';
    if conflict is null then raise exception 'on_conflict is required for upsert'; end if;
    foreach col in array conflict loop perform cc.coltype(rel, col); end loop;
    select string_agg(format('%I = excluded.%I', c, c), ', ') into setlist from unnest(cols) c where not (c = any(conflict));
    sql := format('with r as (insert into cc.%I (%s) select %s from jsonb_populate_recordset(null::cc.%I, %L) on conflict (%s) do %s returning *) select coalesce(jsonb_agg(%s), ''[]''::jsonb) from r',
                  t, collist, collist, t, vals,
                  (select string_agg(format('%I', c), ', ') from unnest(conflict) c),
                  case when setlist is null then 'nothing' else 'update set ' || setlist end, out_expr);
  elsif op = 'update' then
    if w = '' then raise exception 'Update needs a filter'; end if;
    if jsonb_typeof(vals) <> 'object' then raise exception 'Update values must be an object'; end if;
    sql := format('with r as (update cc.%I set (%s) = (select %s from jsonb_populate_record(null::cc.%I, %L))%s returning *) select coalesce(jsonb_agg(%s), ''[]''::jsonb) from r',
                  t, collist, collist, t, vals, w, out_expr);
  elsif op = 'delete' then
    if w = '' then raise exception 'Delete needs a filter'; end if;
    sql := format('with r as (delete from cc.%I%s returning *) select coalesce(jsonb_agg(%s), ''[]''::jsonb) from r', t, w, out_expr);
  else
    raise exception 'Unknown operation %', op;
  end if;

  execute sql into res;
  return jsonb_build_object('data', case when want_ret then res else null end, 'count', jsonb_array_length(res));
end $$;

-- ---------------------------------------------------------------------
-- 6. Cash Vault & Staff Balance functions (same rules as migration 013/014)
-- ---------------------------------------------------------------------
create or replace function cc.person_balances(p_as_of date)
returns table (person_id uuid, person_name text, amount numeric(16,2), effective_date date)
language sql stable as $$
  select p.id, p.name, sum(t.amount)::numeric(16,2), max(t.txn_date)
  from cc.cash_people p join cc.staff_balance_transactions t on t.person_id = p.id
  where t.txn_date <= coalesce(p_as_of, current_date)
  group by p.id, p.name
$$;

create or replace function public.cc_get_person_balances_as_of(p_token uuid, p_as_of date default null)
returns table (person_id uuid, person_name text, amount numeric(16,2), effective_date date)
language plpgsql security definer set search_path = cc, dw, public, extensions as $$
declare u dw.app_users;
begin
  u := cc.auth(p_token);
  if cc.level(u, 'cash_vault') = 'none' then
    raise exception 'You do not have access to the Cash Vault.' using errcode = '42501';
  end if;
  return query select * from cc.person_balances(coalesce(p_as_of, (now() at time zone 'Asia/Dubai')::date));
end $$;

create or replace function public.cc_get_cash_vault_summary(p_token uuid, p_as_of date default null)
returns table (received_cash numeric(16,2), expense_cash numeric(16,2), person_cash_given numeric(16,2),
               person_cash_received numeric(16,2), available_cash numeric(16,2))
language plpgsql security definer set search_path = cc, dw, public, extensions as $$
declare
  u dw.app_users;
  v_as_of date := coalesce(p_as_of, (now() at time zone 'Asia/Dubai')::date);
begin
  u := cc.auth(p_token);
  if cc.level(u, 'cash_vault') = 'none' then
    raise exception 'You do not have access to the Cash Vault.' using errcode = '42501';
  end if;
  return query
  with cash_types as (select pt.name from cc.payment_types pt where pt.counts_as_cash),
  day_balances as (select b.amount from cc.person_balances(v_as_of) b),
  totals as (
    select
      coalesce((select sum(r.total) from cc.received_records r
                where r.transaction_type in (select name from cash_types) and r.entry_date <= v_as_of), 0)::numeric(16,2) as received_value,
      coalesce((select sum(e.total) from cc.expense_records e
                where e.transaction_type in (select name from cash_types) and e.entry_date <= v_as_of), 0)::numeric(16,2) as expense_value,
      coalesce((select sum(greatest(amount, 0)) from day_balances), 0)::numeric(16,2) as positive_people_value,
      coalesce((select sum(abs(least(amount, 0))) from day_balances), 0)::numeric(16,2) as negative_people_value
  )
  select received_value, expense_value, positive_people_value, negative_people_value,
         (received_value - expense_value - positive_people_value + negative_people_value)::numeric(16,2)
  from totals;
end $$;

create or replace function public.cc_add_staff_transaction(
  p_token uuid, p_person_id uuid, p_person_name text, p_amount numeric, p_note text default '', p_txn_date date default null)
returns uuid
language plpgsql security definer set search_path = cc, dw, public, extensions as $$
declare
  u dw.app_users;
  v_person_id uuid;
  v_name text := btrim(coalesce(p_person_name, ''));
  v_note text := btrim(coalesce(p_note, ''));
  v_date date := coalesce(p_txn_date, (now() at time zone 'Asia/Dubai')::date);
  v_start date := cc.edit_window_start();
begin
  u := cc.auth(p_token);
  if cc.level(u, 'cash_vault') <> 'edit' then
    raise exception 'You do not have permission to change Staff Balance.' using errcode = '42501';
  end if;
  if v_date < v_start then
    raise exception 'Editing is not allowed for older entries. Staff balance entries can only be dated % or later (last 3 days).', to_char(v_start, 'DD/MM/YYYY')
      using errcode = '42501';
  end if;
  if v_date > (now() at time zone 'Asia/Dubai')::date then
    raise exception 'The date cannot be in the future.' using errcode = '22023';
  end if;
  if char_length(v_note) > 300 then
    raise exception 'The note must be 300 characters or fewer.' using errcode = '22023';
  end if;
  if p_amount is null or p_amount <> round(p_amount, 2) or abs(p_amount) > 99999999999999.99 then
    raise exception 'Enter a valid amount with no more than two decimal places.' using errcode = '22023';
  end if;
  if p_person_id is null then
    if char_length(v_name) not between 1 and 100 then
      raise exception 'Enter a staff name (maximum 100 characters).' using errcode = '22023';
    end if;
    select id into v_person_id from cc.cash_people where lower(name) = lower(v_name);
    if v_person_id is not null then
      if exists (select 1 from cc.staff_balance_transactions where person_id = v_person_id) then
        raise exception 'A staff member with this name already exists. Choose a different name.' using errcode = '23505';
      end if;
    else
      insert into cc.cash_people (name) values (v_name) returning id into v_person_id;
    end if;
    if v_note = '' then v_note := case when p_amount = 0 then 'Staff added' else 'Opening balance' end; end if;
  else
    if p_amount = 0 then
      raise exception 'Enter an amount other than zero (use + to add, - to subtract).' using errcode = '22023';
    end if;
    select id into v_person_id from cc.cash_people where id = p_person_id;
    if v_person_id is null then
      raise exception 'The selected staff member no longer exists. Refresh and try again.' using errcode = 'P0002';
    end if;
  end if;
  insert into cc.staff_balance_transactions (person_id, txn_date, amount, note)
  values (v_person_id, v_date, p_amount::numeric(16,2), v_note);
  return v_person_id;
end $$;

create or replace function public.cc_update_staff_transaction(
  p_token uuid, p_id uuid, p_amount numeric, p_note text default '', p_txn_date date default null)
returns uuid
language plpgsql security definer set search_path = cc, dw, public, extensions as $$
declare
  u dw.app_users;
  v_old cc.staff_balance_transactions%rowtype;
  v_start date := cc.edit_window_start();
  v_today date := (now() at time zone 'Asia/Dubai')::date;
  v_note text := btrim(coalesce(p_note, ''));
  v_date date;
begin
  u := cc.auth(p_token);
  if cc.level(u, 'cash_vault') <> 'edit' then
    raise exception 'You do not have permission to change Staff Balance.' using errcode = '42501';
  end if;
  select * into v_old from cc.staff_balance_transactions where id = p_id for update;
  if not found then
    raise exception 'This entry no longer exists. Refresh and try again.' using errcode = 'P0002';
  end if;
  v_date := coalesce(p_txn_date, v_old.txn_date);
  if v_old.txn_date < v_start then
    raise exception 'Editing is not allowed for older entries. Only entries dated % or later (last 3 days) can be changed.', to_char(v_start, 'DD/MM/YYYY')
      using errcode = '42501';
  end if;
  if v_date < v_start then
    raise exception 'Editing is not allowed for older entries. Choose a date of % or later (last 3 days).', to_char(v_start, 'DD/MM/YYYY')
      using errcode = '42501';
  end if;
  if v_date > v_today then
    raise exception 'The date cannot be in the future.' using errcode = '22023';
  end if;
  if char_length(v_note) > 300 then
    raise exception 'The note must be 300 characters or fewer.' using errcode = '22023';
  end if;
  if p_amount is null or p_amount <> round(p_amount, 2) or abs(p_amount) > 99999999999999.99 then
    raise exception 'Enter a valid amount with no more than two decimal places.' using errcode = '22023';
  end if;
  update cc.staff_balance_transactions set amount = p_amount::numeric(16,2), note = v_note, txn_date = v_date where id = p_id;
  return v_old.person_id;
end $$;

create or replace function public.cc_delete_staff_transaction(p_token uuid, p_id uuid)
returns uuid
language plpgsql security definer set search_path = cc, dw, public, extensions as $$
declare
  u dw.app_users;
  v_old cc.staff_balance_transactions%rowtype;
  v_start date := cc.edit_window_start();
begin
  u := cc.auth(p_token);
  if cc.level(u, 'cash_vault') <> 'edit' then
    raise exception 'You do not have permission to change Staff Balance.' using errcode = '42501';
  end if;
  select * into v_old from cc.staff_balance_transactions where id = p_id for update;
  if not found then
    raise exception 'This entry no longer exists. Refresh and try again.' using errcode = 'P0002';
  end if;
  if v_old.txn_date < v_start then
    raise exception 'Editing is not allowed for older entries. Only entries dated % or later (last 3 days) can be deleted.', to_char(v_start, 'DD/MM/YYYY')
      using errcode = '42501';
  end if;
  delete from cc.staff_balance_transactions where id = p_id;
  return v_old.person_id;
end $$;

-- ---------------------------------------------------------------------
-- 7. Account: profile, users & access (replaces the "access" Edge Function)
-- ---------------------------------------------------------------------
create or replace function cc.perms_json(u dw.app_users)
returns jsonb language sql stable as $$
  select jsonb_build_object('cash_vault', cc.level(u,'cash_vault'), 'expenses', cc.level(u,'expenses'),
                            'received', cc.level(u,'received'), 'export', cc.flag(u,'export'), 'import', cc.flag(u,'import'))
$$;

create or replace function cc.user_record(u dw.app_users)
returns jsonb language sql stable as $$
  select jsonb_build_object(
    'id', u.id::text,
    'username', u.username,
    'role', case when u.role = 'admin' then 'owner' else 'alternate' end,
    'dw_role', case when u.role = 'admin' then 'admin' when u.dw_access then u.role else 'none' end,
    'name', coalesce(nullif(u.full_name, ''), u.username),
    'label', u.username,
    'avatar', u.avatar_data,
    'permissions', cc.perms_json(u),
    'can_write', cc.level(u,'cash_vault') = 'edit' or cc.level(u,'expenses') = 'edit' or cc.level(u,'received') = 'edit',
    'is_active', u.is_active,
    'created_at', u.created_at,
    'last_login_at', u.last_login_at)
$$;

create or replace function cc.clean_perms(p jsonb)
returns jsonb language sql immutable as $$
  select jsonb_build_object(
    'cash_vault', case when p ->> 'cash_vault' in ('none','view','edit') then p ->> 'cash_vault' else 'none' end,
    'expenses',   case when p ->> 'expenses'   in ('none','view','edit') then p ->> 'expenses'   else 'none' end,
    'received',   case when p ->> 'received'   in ('none','view','edit') then p ->> 'received'   else 'none' end,
    'export', coalesce((p ->> 'export')::boolean, false),
    'import', coalesce((p ->> 'import')::boolean, false) and (p ->> 'expenses') = 'edit')
$$;

create or replace function public.cc_me(p_token uuid)
returns jsonb language plpgsql security definer set search_path = cc, dw, public, extensions as $$
declare u dw.app_users;
begin
  u := cc.auth(p_token);
  return cc.user_record(u);
end $$;

create or replace function public.cc_update_profile(p_token uuid, p_name text default null, p_avatar text default null, p_set_avatar boolean default false)
returns jsonb language plpgsql security definer set search_path = cc, dw, public, extensions as $$
declare u dw.app_users; v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  u := cc.auth(p_token);
  if p_name is not null then
    if v_name = '' then raise exception 'Display name is required.'; end if;
    if char_length(v_name) > 60 then raise exception 'Display name must be 60 characters or fewer.'; end if;
    update dw.app_users set full_name = v_name where id = u.id;
  end if;
  if p_set_avatar then
    if p_avatar is not null and p_avatar !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$' then
      raise exception 'The profile photo must be a JPEG, PNG or WebP image.';
    end if;
    if char_length(coalesce(p_avatar, '')) > 400000 then raise exception 'The profile photo is too large. Choose a smaller image.'; end if;
    update dw.app_users set avatar_data = p_avatar where id = u.id;
  end if;
  select * into u from dw.app_users where id = u.id;
  return jsonb_build_object('profile', cc.user_record(u));
end $$;

create or replace function public.cc_list_users(p_token uuid)
returns jsonb language plpgsql security definer set search_path = cc, dw, public, extensions as $$
declare u dw.app_users;
begin
  u := cc.auth(p_token);
  if not cc.is_owner(u) then raise exception 'Only an administrator can manage users.' using errcode = '42501'; end if;
  return jsonb_build_object('keys', coalesce((
    select jsonb_agg(cc.user_record(x) order by x.role <> 'admin', x.created_at)
    from dw.app_users x where x.id <> u.id), '[]'::jsonb));
end $$;

create or replace function public.cc_create_user(p_token uuid, p_username text, p_name text, p_password text,
                                                 p_permissions jsonb, p_dw_role text default 'none')
returns jsonb language plpgsql security definer set search_path = cc, dw, public, extensions as $$
declare
  u dw.app_users; v_id bigint;
  v_user text := lower(btrim(coalesce(p_username, '')));
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_role text := coalesce(p_dw_role, 'none');
begin
  u := cc.auth(p_token);
  if not cc.is_owner(u) then raise exception 'Only an administrator can manage users.' using errcode = '42501'; end if;
  if v_user !~ '^[a-z0-9._-]{3,40}$' then raise exception 'User ID: 3–40 letters, numbers, dots, dashes or underscores.'; end if;
  if exists (select 1 from dw.app_users where lower(username) = v_user) then raise exception 'That user ID is already in use.'; end if;
  if v_name = '' or char_length(v_name) > 60 then raise exception 'Enter a name (60 characters or fewer).'; end if;
  if length(coalesce(p_password, '')) < 8 then raise exception 'The password must be at least 8 characters.'; end if;
  if v_role not in ('none','agent','manager','admin') then raise exception 'Unknown Deposit Waiver role %', v_role; end if;
  insert into dw.app_users (username, password_hash, full_name, role, dw_access, cc_permissions)
  values (v_user, extensions.crypt(p_password, extensions.gen_salt('bf', 10)), v_name,
          case when v_role = 'none' then 'agent' else v_role end, v_role <> 'none', cc.clean_perms(coalesce(p_permissions, '{}')))
  returning id into v_id;
  insert into dw.activity(action, username, details) values ('user_created', u.username, jsonb_build_object('user', v_user, 'dw_role', v_role));
  return jsonb_build_object('success', true, 'id', v_id::text);
end $$;

create or replace function public.cc_update_user(p_token uuid, p_id bigint, p_patch jsonb)
returns jsonb language plpgsql security definer set search_path = cc, dw, public, extensions as $$
declare
  u dw.app_users; x dw.app_users; v_name text; v_role text;
begin
  u := cc.auth(p_token);
  if not cc.is_owner(u) then raise exception 'Only an administrator can manage users.' using errcode = '42501'; end if;
  select * into x from dw.app_users where id = p_id for update;
  if not found then raise exception 'User was not found.'; end if;
  if x.id = u.id then raise exception 'Use Settings → Name & photo / Password to change your own account.'; end if;
  if p_patch ? 'name' then
    v_name := btrim(regexp_replace(coalesce(p_patch ->> 'name', ''), '\s+', ' ', 'g'));
    if v_name = '' or char_length(v_name) > 60 then raise exception 'Enter a name (60 characters or fewer).'; end if;
    update dw.app_users set full_name = v_name where id = x.id;
  end if;
  if p_patch ? 'permissions' then
    update dw.app_users set cc_permissions = cc.clean_perms(p_patch -> 'permissions') where id = x.id;
  end if;
  if p_patch ? 'dw_role' then
    v_role := p_patch ->> 'dw_role';
    if v_role not in ('none','agent','manager','admin') then raise exception 'Unknown Deposit Waiver role %', v_role; end if;
    update dw.app_users set role = case when v_role = 'none' then (case when x.role = 'admin' then 'agent' else x.role end) else v_role end,
                            dw_access = v_role <> 'none' where id = x.id;
  end if;
  if p_patch ? 'is_active' then
    update dw.app_users set is_active = coalesce((p_patch ->> 'is_active')::boolean, true), failed_attempts = 0, locked_until = null where id = x.id;
    if not coalesce((p_patch ->> 'is_active')::boolean, true) then delete from dw.app_sessions where user_id = x.id; end if;
  end if;
  if coalesce(p_patch ->> 'new_password', '') <> '' then
    if length(p_patch ->> 'new_password') < 8 then raise exception 'The password must be at least 8 characters.'; end if;
    update dw.app_users set password_hash = extensions.crypt(p_patch ->> 'new_password', extensions.gen_salt('bf', 10)),
                            failed_attempts = 0, locked_until = null where id = x.id;
    delete from dw.app_sessions where user_id = x.id;
  end if;
  insert into dw.activity(action, username, details) values ('user_updated', u.username, jsonb_build_object('user', x.username, 'fields', (select jsonb_agg(k) from jsonb_object_keys(p_patch - 'new_password') k)));
  select * into x from dw.app_users where id = x.id;
  return jsonb_build_object('key', cc.user_record(x));
end $$;

create or replace function public.cc_delete_user(p_token uuid, p_id bigint)
returns jsonb language plpgsql security definer set search_path = cc, dw, public, extensions as $$
declare u dw.app_users; x dw.app_users;
begin
  u := cc.auth(p_token);
  if not cc.is_owner(u) then raise exception 'Only an administrator can manage users.' using errcode = '42501'; end if;
  select * into x from dw.app_users where id = p_id;
  if not found then raise exception 'User was not found.'; end if;
  if x.id = u.id then raise exception 'You cannot delete your own account.'; end if;
  if x.role = 'admin' and (select count(*) from dw.app_users where role = 'admin' and is_active) <= 1 then
    raise exception 'The last administrator cannot be deleted.';
  end if;
  delete from dw.app_users where id = x.id;   -- sessions go with it; entries keep the user ID text
  insert into dw.activity(action, username, details) values ('user_deleted', u.username, jsonb_build_object('user', x.username));
  return jsonb_build_object('success', true);
end $$;

-- ---------------------------------------------------------------------
-- 8. Grants
-- ---------------------------------------------------------------------
do $$
declare r text; f text;
begin
  foreach f in array array[
    'public.cc_query(uuid,jsonb)',
    'public.cc_get_person_balances_as_of(uuid,date)',
    'public.cc_get_cash_vault_summary(uuid,date)',
    'public.cc_add_staff_transaction(uuid,uuid,text,numeric,text,date)',
    'public.cc_update_staff_transaction(uuid,uuid,numeric,text,date)',
    'public.cc_delete_staff_transaction(uuid,uuid)',
    'public.cc_me(uuid)',
    'public.cc_update_profile(uuid,text,text,boolean)',
    'public.cc_list_users(uuid)',
    'public.cc_create_user(uuid,text,text,text,jsonb,text)',
    'public.cc_update_user(uuid,bigint,jsonb)',
    'public.cc_delete_user(uuid,bigint)',
    'public.dw_session(uuid)',
    'public.dw_change_password(uuid,text,text)'] loop
    execute format('revoke execute on function %s from public', f);
    foreach r in array array['anon','authenticated'] loop
      if exists (select 1 from pg_roles where rolname = r) then
        execute format('grant execute on function %s to %I', f, r);
      end if;
    end loop;
  end loop;
end $$;

notify pgrst, 'reload schema';
