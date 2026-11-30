-- =====================================================================
--  Deposit Waiver Control Center — migration 005
--  Run AFTER SQL_001 … SQL_004 (Supabase → SQL Editor). Safe to re-run.
--  Existing data is not touched.
--
--  What's new
--   * Caryaati Customers Report as a 6th importable report.
--     It carries the customer's mobile WITH the country code (the Rental
--     Contracts report drops it). Only customers that belong to a stored
--     contract are kept. Merge-sync like the other reports: new customers
--     are added, edited ones updated (field changes in dw.change_log).
--     Identity documents / date of birth are NOT stored.
-- =====================================================================

create table if not exists dw.customers (
  customer_id   bigint primary key,
  name          text,
  nationality   text,
  residence     text,
  email         text,
  mobile_raw    text,            -- as written in the report
  mobile        text,            -- full international digits, e.g. 971501234567
  mobile_valid  boolean,
  mobile_key    text,            -- last 7 digits, used to link to contracts
  batch_id      bigint not null,
  synced_at     timestamptz not null default now()
);
create index if not exists customers_mobile_key_idx on dw.customers(mobile_key);
alter table dw.customers enable row level security;
revoke all on dw.customers from public;

-- Accept the new table in the staging upload
create or replace function public.dw_sync_rows(p_token uuid, p_batch bigint, p_table text, p_rows jsonb)
returns int language plpgsql security definer set search_path = dw, public, extensions as $$
declare u dw.app_users;
begin
  u := dw.auth(p_token, 'manager');
  if p_table not in ('waivers','contracts','payments','bookings','claims','customers') then
    raise exception 'Unknown table %', p_table;
  end if;
  if jsonb_typeof(p_rows) <> 'array' then raise exception 'Rows must be a JSON array'; end if;
  if not exists (select 1 from dw.import_batches where id = p_batch and status = 'running') then
    raise exception 'Import batch % is not running', p_batch;
  end if;
  insert into dw.import_chunks(batch_id, tbl, rows) values (p_batch, p_table, p_rows);
  return jsonb_array_length(p_rows);
end $$;

-- Merge whatever reports were uploaded in this batch (1–6 of them)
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

  foreach t in array array['waivers','contracts','payments','bookings','claims','customers'] loop
    if exists (select 1 from dw.import_chunks where batch_id = p_batch and tbl = t) then
      k := case t when 'waivers' then 'contract_no' when 'contracts' then 'contract_no'
                  when 'customers' then 'customer_id' else 'row_key' end;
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

-- Dataset now also returns the stored customers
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
    'customers', coalesce((select jsonb_agg(to_jsonb(x) - 'batch_id' - 'synced_at') from dw.customers x), '[]'),
    'cases',     coalesce((select jsonb_agg(to_jsonb(k)) from dw.cases k), '[]'),
    'settings',  coalesce((select jsonb_object_agg(key, value) from dw.settings), '{}'),
    'last_batch',(select to_jsonb(b) - 'started_by' from dw.import_batches b where status = 'completed' order by id desc limit 1)
  );
end $$;

revoke execute on function public.dw_sync_rows(uuid,bigint,text,jsonb) from public;
revoke execute on function public.dw_sync_merge(uuid,bigint)           from public;
revoke execute on function public.dw_get_dataset(uuid)                 from public;
do $$
declare r text;
begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant execute on function public.dw_sync_rows(uuid,bigint,text,jsonb) to %I', r);
      execute format('grant execute on function public.dw_sync_merge(uuid,bigint) to %I', r);
      execute format('grant execute on function public.dw_get_dataset(uuid) to %I', r);
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
