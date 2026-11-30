-- =====================================================================
--  Deposit Waiver Control Center — migration 002
--  Run AFTER SQL_001.sql and credentials.sql (Supabase → SQL Editor).
--  Safe to re-run.
--
--  What's new
--   1. Incremental (merge) sync: new rows are inserted, changed rows are
--      updated, rows missing from a new file are left untouched. Every
--      changed field is written to dw.change_log (old → new value).
--      Any number of reports (1–5) can be synced at once.
--   2. Customer remarks (timestamped, categorised, unlimited per contract).
--   3. Payment-link batch tracking (when a contract was put in a CSV batch).
--   4. Claim window default = 60 days after contract close.
--   5. Defaults for the payment-link batch CSV.
--   6. Company name used in messages/PDFs = 'Premium Car Rentals'
--      (Caryaati is the rental software; changed only if still 'Caryaati').
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Schema additions
-- ---------------------------------------------------------------------
alter table dw.cases add column if not exists last_remark          text;
alter table dw.cases add column if not exists last_remark_category text;
alter table dw.cases add column if not exists last_remark_at       timestamptz;
alter table dw.cases add column if not exists last_remark_by       text;
alter table dw.cases add column if not exists remark_count         int not null default 0;
alter table dw.cases add column if not exists link_batch_at        timestamptz;
alter table dw.cases add column if not exists link_batch_amount    numeric(14,2);

create table if not exists dw.change_log (
  id           bigint generated always as identity primary key,
  batch_id     bigint not null references dw.import_batches(id) on delete cascade,
  tbl          text not null,
  row_key      text not null,
  contract_no  bigint,
  field        text not null,
  old_value    jsonb,
  new_value    jsonb,
  created_at   timestamptz not null default now()
);
create index if not exists change_log_batch_idx    on dw.change_log(batch_id, tbl);
create index if not exists change_log_contract_idx on dw.change_log(contract_no, created_at desc);
alter table dw.change_log enable row level security;
revoke all on dw.change_log from public;

-- ---------------------------------------------------------------------
-- 2. Settings: 60-day claim window + payment-link batch defaults
--    (existing values you already saved are kept)
-- ---------------------------------------------------------------------
update dw.settings
   set value = jsonb_build_object(
         'link_order_name',   'Outstanding Balance',
         'link_message',      'Please pay the amount.',
         'link_expiry_days',  5,
         'link_expiry_time',  '15:00:00',
         'link_language',     'en',
         'link_invoice_type', 'Once',
         'expiring_soon_days', 10
       ) || value,
       updated_at = now()
 where key = 'general';

update dw.settings
   set value = jsonb_set(value, '{claim_deadline_days}', '60'::jsonb), updated_at = now()
 where key = 'general' and coalesce((value->>'claim_deadline_days')::int, 30) = 30;

update dw.settings
   set value = jsonb_set(value, '{company_name}', '"Premium Car Rentals"'::jsonb), updated_at = now()
 where key = 'general' and coalesce(value->>'company_name', 'Caryaati') in ('Caryaati', '');

-- ---------------------------------------------------------------------
-- 3. Generic merge of one staged table (internal)
-- ---------------------------------------------------------------------
create or replace function dw.merge_table(p_batch bigint, p_tbl text, p_key text)
returns jsonb
language plpgsql security definer
set search_path = dw, public, extensions
as $$
declare
  cols     text;
  upd      text;
  n_src    int;
  n_ins    int;
  n_upd    int;
  n_fields int;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position),
         -- never overwrite a stored value with an empty one from a new file
         string_agg(format('%1$I = coalesce(excluded.%1$I, t.%1$I)', column_name), ', ' order by ordinal_position)
    into cols, upd
    from information_schema.columns
   where table_schema = 'dw' and table_name = p_tbl
     and column_name not in ('batch_id', 'synced_at', p_key);

  drop table if exists _src;
  execute format(
    'create temp table _src as
       select distinct on (x.%1$I) x.*
         from dw.import_chunks c, jsonb_populate_recordset(null::dw.%2$I, c.rows) x
        where c.batch_id = $1 and c.tbl = $2 and x.%1$I is not null
        order by x.%1$I, c.id desc', p_key, p_tbl)
  using p_batch, p_tbl;
  get diagnostics n_src = row_count;

  -- field-level change log (only fields that carry a value in the new file)
  execute format(
    'insert into dw.change_log(batch_id, tbl, row_key, contract_no, field, old_value, new_value)
     select $1, $2, s.%1$I::text, (to_jsonb(s) ->> ''contract_no'')::bigint, n.key, to_jsonb(t) -> n.key, n.value
       from _src s
       join dw.%2$I t on t.%1$I = s.%1$I
       cross join lateral jsonb_each(to_jsonb(s) - ''batch_id'' - ''synced_at'') n
      where n.value <> ''null''::jsonb
        and (to_jsonb(t) -> n.key) is distinct from n.value', p_key, p_tbl)
  using p_batch, p_tbl;
  get diagnostics n_fields = row_count;

  select count(distinct row_key) into n_upd from dw.change_log where batch_id = p_batch and tbl = p_tbl;

  execute format('select count(*) from _src s where not exists (select 1 from dw.%2$I t where t.%1$I = s.%1$I)', p_key, p_tbl)
     into n_ins;

  -- insert new rows
  execute format(
    'insert into dw.%2$I (%1$I, %3$s, batch_id, synced_at)
     select s.%1$I, %4$s, $1, now() from _src s
      where not exists (select 1 from dw.%2$I t where t.%1$I = s.%1$I)',
    p_key, p_tbl, cols, (select string_agg('s.' || x, ', ') from unnest(string_to_array(cols, ', ')) x))
  using p_batch;

  -- update only rows that actually changed
  execute format(
    'insert into dw.%2$I as t (%1$I, %3$s, batch_id, synced_at)
     select s.%1$I, %4$s, $1, now() from _src s
      where s.%1$I::text in (select row_key from dw.change_log where batch_id = $1 and tbl = $2)
     on conflict (%1$I) do update set %5$s, batch_id = excluded.batch_id, synced_at = excluded.synced_at',
    p_key, p_tbl, cols, (select string_agg('s.' || x, ', ') from unnest(string_to_array(cols, ', ')) x), upd)
  using p_batch, p_tbl;

  drop table if exists _src;
  return jsonb_build_object('received', n_src, 'inserted', n_ins, 'updated', n_upd,
                            'unchanged', n_src - n_ins - n_upd, 'fields_changed', n_fields);
end $$;
revoke all on function dw.merge_table(bigint, text, text) from public;

-- ---------------------------------------------------------------------
-- 4. Public API
-- ---------------------------------------------------------------------

-- Merge whatever reports were uploaded in this batch (1–5 of them)
create or replace function public.dw_sync_merge(p_token uuid, p_batch bigint)
returns jsonb language plpgsql security definer set search_path = dw, public, extensions as $$
declare u dw.app_users; r jsonb := '{}'::jsonb; t text; k text;
begin
  u := dw.auth(p_token, 'manager');
  perform 1 from dw.import_batches where id = p_batch and status = 'running' for update;
  if not found then raise exception 'Import batch % is not running', p_batch; end if;
  if not exists (select 1 from dw.import_chunks where batch_id = p_batch) then
    raise exception 'Nothing was uploaded in batch %', p_batch;
  end if;

  foreach t in array array['waivers','contracts','payments','bookings','claims'] loop
    if exists (select 1 from dw.import_chunks where batch_id = p_batch and tbl = t) then
      k := case t when 'waivers' then 'contract_no' when 'contracts' then 'contract_no' else 'row_key' end;
      r := r || jsonb_build_object(t, dw.merge_table(p_batch, t, k));
    end if;
  end loop;

  delete from dw.import_chunks where batch_id = p_batch;
  update dw.import_batches
     set status = 'completed', completed_at = now(),
         summary = summary || jsonb_build_object('merge', r, 'mode', 'merge')
   where id = p_batch;
  insert into dw.activity(action, username, details)
  values ('sync', u.username, jsonb_build_object('batch', p_batch, 'mode', 'merge', 'merge', r));
  return r;
end $$;

-- Field-level changes, by batch and/or contract
create or replace function public.dw_get_changes(p_token uuid, p_batch bigint default null, p_contract bigint default null, p_limit int default 2000)
returns jsonb language plpgsql security definer set search_path = dw, public, extensions as $$
declare u dw.app_users;
begin
  u := dw.auth(p_token);
  return coalesce((
    select jsonb_agg(to_jsonb(c) order by c.id desc) from (
      select * from dw.change_log
       where (p_batch is null or batch_id = p_batch)
         and (p_contract is null or contract_no = p_contract)
       order by id desc
       limit greatest(1, least(p_limit, 20000))
    ) c), '[]');
end $$;

-- Remarks
create or replace function public.dw_add_remark(p_token uuid, p_contract bigint, p_text text, p_category text default null)
returns jsonb language plpgsql security definer set search_path = dw, public, extensions as $$
declare u dw.app_users; k dw.cases;
begin
  u := dw.auth(p_token);
  if coalesce(trim(p_text), '') = '' and coalesce(trim(p_category), '') = '' then
    raise exception 'Write a remark first';
  end if;
  insert into dw.cases(contract_no, updated_by) values (p_contract, u.username) on conflict (contract_no) do nothing;
  update dw.cases set
    last_remark          = nullif(trim(p_text), ''),
    last_remark_category = nullif(trim(p_category), ''),
    last_remark_at       = now(),
    last_remark_by       = u.username,
    remark_count         = remark_count + 1,
    updated_by           = u.username,
    updated_at           = now()
  where contract_no = p_contract
  returning * into k;
  insert into dw.activity(contract_no, action, username, details)
  values (p_contract, 'remark', u.username, jsonb_build_object('text', nullif(trim(p_text), ''), 'category', nullif(trim(p_category), '')));
  return to_jsonb(k);
end $$;

-- Payment-link batch CSV generated for these contracts
create or replace function public.dw_mark_link_batch(p_token uuid, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = dw, public, extensions as $$
-- p_items: [{"contract_no": 19254, "amount": 406.1}, ...]
declare u dw.app_users; n int;
begin
  u := dw.auth(p_token);
  insert into dw.cases(contract_no, updated_by)
  select (x->>'contract_no')::bigint, u.username from jsonb_array_elements(p_items) x
  on conflict (contract_no) do nothing;
  update dw.cases c set link_batch_at = now(), link_batch_amount = (x->>'amount')::numeric,
         updated_by = u.username, updated_at = now()
    from jsonb_array_elements(p_items) x
   where c.contract_no = (x->>'contract_no')::bigint;
  get diagnostics n = row_count;
  insert into dw.activity(contract_no, action, username, details)
  select (x->>'contract_no')::bigint, 'link_batch', u.username, jsonb_build_object('amount', x->'amount', 'order_id', x->'order_id')
    from jsonb_array_elements(p_items) x;
  return (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from dw.cases c
           where c.contract_no in (select (x->>'contract_no')::bigint from jsonb_array_elements(p_items) x));
end $$;

-- ---------------------------------------------------------------------
-- 5. Grants
-- ---------------------------------------------------------------------
revoke execute on function public.dw_sync_merge(uuid,bigint)               from public;
revoke execute on function public.dw_get_changes(uuid,bigint,bigint,int)   from public;
revoke execute on function public.dw_add_remark(uuid,bigint,text,text)     from public;
revoke execute on function public.dw_mark_link_batch(uuid,jsonb)           from public;
do $$
declare r text;
begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant execute on function public.dw_sync_merge(uuid,bigint) to %I', r);
      execute format('grant execute on function public.dw_get_changes(uuid,bigint,bigint,int) to %I', r);
      execute format('grant execute on function public.dw_add_remark(uuid,bigint,text,text) to %I', r);
      execute format('grant execute on function public.dw_mark_link_batch(uuid,jsonb) to %I', r);
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
