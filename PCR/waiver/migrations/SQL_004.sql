-- =====================================================================
--  Deposit Waiver Control Center — migration 004
--  Run AFTER SQL_001, credentials, SQL_002 and SQL_003. Safe to re-run.
--  Does not change earlier files or any data already stored.
--
--  What's new
--   1. Cardoo balance statement ("Balance_from_…xlsx"): every invoice,
--      invoice payment, offset, bank fee, excess, card charge, excess
--      payment, excess paid by customer and over-deposit compensation.
--      Import the latest statement any time: all rows inside the file's
--      period are refreshed, rows outside it are kept.
--   2. Partial claim allocations on manual settlements: each claim can be
--      settled in several parts (claim_allocs = [{"key": …, "aed": …}]).
-- =====================================================================

create table if not exists dw.cardoo_statement_imports (
  id           bigint generated always as identity primary key,
  file_name    text,
  period_from  date not null,
  period_to    date not null,
  rows_in_file int,
  inserted     int,
  unchanged    int,
  removed      int,
  totals       jsonb not null default '{}'::jsonb,
  balances     jsonb not null default '[]'::jsonb,   -- monthly brought / carried forward as printed
  imported_by  text,
  imported_at  timestamptz not null default now()
);

create table if not exists dw.cardoo_statement (
  row_key      text primary key,        -- date|type|description|amount|#n
  entry_date   date not null,
  type         text not null,           -- Invoice, Invoice payment, Excess, Card charge, …
  description  text,
  amount_aed   numeric(14,2) not null,
  currency     text default 'AED',
  side         text not null,           -- invoice | excess | other
  po_no        text,
  usd_amount   numeric(14,2),
  contract_no  bigint,
  claim_key    text,                    -- matches dw.claims.row_key ("18920|18920: 16.10.26")
  seq          int,
  import_id    bigint references dw.cardoo_statement_imports(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index if not exists cardoo_statement_date_idx on dw.cardoo_statement(entry_date);
create index if not exists cardoo_statement_po_idx   on dw.cardoo_statement(po_no);
create index if not exists cardoo_statement_claim_idx on dw.cardoo_statement(claim_key);

alter table dw.cardoo_settlements add column if not exists claim_allocs jsonb not null default '[]'::jsonb;

alter table dw.cardoo_statement_imports enable row level security;
alter table dw.cardoo_statement         enable row level security;
revoke all on dw.cardoo_statement_imports, dw.cardoo_statement from public;

-- ---------------------------------------------------------------------
-- Import a statement: refresh the rows inside the file's period
-- ---------------------------------------------------------------------
create or replace function public.dw_import_statement(p_token uuid, p_meta jsonb, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = dw, public, extensions as $$
declare u dw.app_users; v_from date; v_to date; v_id bigint; n_ins int; n_same int; n_rem int; n_file int;
begin
  u := dw.auth(p_token, 'manager');
  v_from := (p_meta->>'period_from')::date;
  v_to   := (p_meta->>'period_to')::date;
  if v_from is null or v_to is null or v_to < v_from then raise exception 'Statement period is missing or invalid'; end if;
  if jsonb_typeof(p_rows) <> 'array' then raise exception 'Rows must be an array'; end if;

  drop table if exists _st;
  create temp table _st as
    select distinct on (x.row_key) x.* from jsonb_populate_recordset(null::dw.cardoo_statement, p_rows) x
     where x.row_key is not null and x.entry_date is not null order by x.row_key;
  select count(*) into n_file from _st;
  select count(*) into n_same from _st s join dw.cardoo_statement t using (row_key);
  select count(*) into n_rem from dw.cardoo_statement t
   where t.entry_date between v_from and v_to and not exists (select 1 from _st s where s.row_key = t.row_key);

  insert into dw.cardoo_statement_imports(file_name, period_from, period_to, rows_in_file, totals, balances, imported_by)
  values (p_meta->>'file_name', v_from, v_to, n_file, coalesce(p_meta->'totals', '{}'), coalesce(p_meta->'balances', '[]'), u.username)
  returning id into v_id;

  delete from dw.cardoo_statement where entry_date between v_from and v_to;
  delete from dw.cardoo_statement t using _st s where t.row_key = s.row_key;   -- same key outside the period (should not happen)
  insert into dw.cardoo_statement(row_key, entry_date, type, description, amount_aed, currency, side, po_no, usd_amount, contract_no, claim_key, seq, import_id)
  select row_key, entry_date, type, description, amount_aed, coalesce(currency, 'AED'), coalesce(side, 'other'), po_no, usd_amount, contract_no, claim_key, seq, v_id from _st;
  n_ins := n_file - n_same;
  update dw.cardoo_statement_imports set inserted = n_ins, unchanged = n_same, removed = n_rem where id = v_id;
  drop table if exists _st;

  insert into dw.activity(action, username, details)
  values ('statement_import', u.username, jsonb_build_object('id', v_id, 'from', v_from, 'to', v_to, 'rows', n_file, 'new', n_ins, 'removed', n_rem));
  return jsonb_build_object('id', v_id, 'rows', n_file, 'inserted', n_ins, 'unchanged', n_same, 'removed', n_rem);
end $$;

-- ---------------------------------------------------------------------
-- Cardoo data in one call (now includes the statement)
-- ---------------------------------------------------------------------
create or replace function public.dw_get_cardoo(p_token uuid)
returns jsonb language plpgsql security definer set search_path = dw, public, extensions as $$
declare u dw.app_users;
begin
  u := dw.auth(p_token);
  return jsonb_build_object(
    'invoices',    coalesce((select jsonb_agg(to_jsonb(i) - 'raw_text' order by i.period_from desc nulls last, i.po_no desc) from dw.cardoo_invoices i), '[]'),
    'lines',       coalesce((select jsonb_agg(to_jsonb(l)) from dw.cardoo_invoice_lines l), '[]'),
    'settlements', coalesce((select jsonb_agg(to_jsonb(s) order by s.entry_date desc, s.id desc) from dw.cardoo_settlements s), '[]'),
    'statement',   coalesce((select jsonb_agg(to_jsonb(t) - 'created_at' order by t.entry_date, t.seq) from dw.cardoo_statement t), '[]'),
    'statement_imports', coalesce((select jsonb_agg(to_jsonb(m) order by m.id desc) from dw.cardoo_statement_imports m), '[]')
  );
end $$;

-- ---------------------------------------------------------------------
-- Settlements with partial claim allocations
-- ---------------------------------------------------------------------
create or replace function public.dw_save_settlement(p_token uuid, p_entry jsonb)
returns jsonb language plpgsql security definer set search_path = dw, public, extensions as $$
declare u dw.app_users; e dw.cardoo_settlements; v_id bigint;
begin
  u := dw.auth(p_token, 'manager');
  e := jsonb_populate_record(null::dw.cardoo_settlements, p_entry - 'id' - 'created_at' - 'updated_at' - 'created_by');
  if e.kind is null then raise exception 'Settlement type is required'; end if;
  if coalesce(e.amount_aed, 0) = 0 and coalesce(e.amount_usd, 0) = 0 then raise exception 'Enter an amount'; end if;
  if nullif(p_entry->>'id', '') is null then
    insert into dw.cardoo_settlements(kind, po_no, entry_date, amount_aed, amount_usd, fx, reference, claim_keys, claim_allocs, note, created_by)
    values (e.kind, nullif(e.po_no, ''), coalesce(e.entry_date, current_date), e.amount_aed, e.amount_usd, e.fx, e.reference,
            coalesce(p_entry->'claim_keys', '[]'::jsonb), coalesce(p_entry->'claim_allocs', '[]'::jsonb), e.note, u.username)
    returning id into v_id;
  else
    v_id := (p_entry->>'id')::bigint;
    update dw.cardoo_settlements set kind = e.kind, po_no = nullif(e.po_no, ''), entry_date = coalesce(e.entry_date, entry_date),
           amount_aed = e.amount_aed, amount_usd = e.amount_usd, fx = e.fx, reference = e.reference,
           claim_keys = coalesce(p_entry->'claim_keys', claim_keys), claim_allocs = coalesce(p_entry->'claim_allocs', claim_allocs),
           note = e.note, updated_at = now()
     where id = v_id;
    if not found then raise exception 'Settlement % not found', v_id; end if;
  end if;
  insert into dw.activity(action, username, details)
  values ('cardoo_settlement', u.username, jsonb_build_object('id', v_id, 'kind', e.kind, 'po_no', e.po_no, 'amount_aed', e.amount_aed, 'amount_usd', e.amount_usd));
  return (select to_jsonb(s) from dw.cardoo_settlements s where s.id = v_id);
end $$;

revoke execute on function public.dw_import_statement(uuid,jsonb,jsonb) from public;
do $$
declare r text;
begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant execute on function public.dw_import_statement(uuid,jsonb,jsonb) to %I', r);
      execute format('grant execute on function public.dw_get_cardoo(uuid) to %I', r);
      execute format('grant execute on function public.dw_save_settlement(uuid,jsonb) to %I', r);
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
