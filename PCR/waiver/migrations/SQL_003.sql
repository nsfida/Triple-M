-- =====================================================================
--  Deposit Waiver Control Center — migration 003
--  Run AFTER SQL_001, credentials and SQL_002 (Supabase → SQL Editor).
--  Safe to re-run. Does not change any earlier file.
--
--  What's new
--   1. Cardoo 15-day invoices (PO_xxxxx PDF) and their booking lines
--      (booking_details_PO_xxxxx.xlsx). Import any PO, old or new, any
--      order; re-importing the same PO updates it without duplicates.
--   2. Cardoo settlement ledger: payments we make to Cardoo, invoice
--      amounts offset against approved claims, and claim payouts Cardoo
--      sends to us — so the running balance with Cardoo is always known.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------
create table if not exists dw.cardoo_invoices (
  po_no             text primary key,              -- e.g. PO_27480
  issue_date        date,
  period_from       date,
  period_to         date,
  qty               int,
  total_aed         numeric(14,2),
  total_usd         numeric(14,2),
  subtotal_usd      numeric(14,2),
  vat_usd           numeric(14,2),
  balance_due_usd   numeric(14,2),
  currency          text default 'USD',
  agreement_no      text,
  payment_terms_days int default 3,
  lines_count       int,
  lines_total_aed   numeric(14,2),
  lines_total_usd   numeric(14,2),
  has_pdf           boolean not null default false,
  has_lines         boolean not null default false,
  pdf_file          text,
  lines_file        text,
  raw_text          text,
  notes             text,
  disputed          boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  updated_by        text
);

create table if not exists dw.cardoo_invoice_lines (
  row_key          text primary key,               -- po_no|deposit_free_id
  po_no            text not null references dw.cardoo_invoices(po_no) on delete cascade,
  contract_no      bigint not null,
  contract_raw     text,
  booking_no       text,
  booking_type     text,
  cancelled        boolean not null default false,
  start_at         timestamp,
  end_at           timestamp,
  close_at         timestamp,
  deposit          numeric(14,2),
  price_aed        numeric(14,4),
  price_currency   text,
  invoice_price    numeric(14,6),
  invoice_currency text,
  comment          text,
  booked_at        timestamp,
  deposit_free_id  text,
  user_label       text,
  partner          text
);
create index if not exists cardoo_lines_po_idx       on dw.cardoo_invoice_lines(po_no);
create index if not exists cardoo_lines_contract_idx on dw.cardoo_invoice_lines(contract_no);

create table if not exists dw.cardoo_settlements (
  id          bigint generated always as identity primary key,
  kind        text not null check (kind in ('payment','offset','claim_payout','adjustment')),
  po_no       text references dw.cardoo_invoices(po_no) on delete set null,
  entry_date  date not null default current_date,
  amount_aed  numeric(14,2),
  amount_usd  numeric(14,2),
  fx          numeric(12,6),
  reference   text,
  claim_keys  jsonb not null default '[]'::jsonb,   -- claim row_keys covered (offset / claim_payout)
  note        text,
  created_by  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists cardoo_settlements_po_idx on dw.cardoo_settlements(po_no);

alter table dw.cardoo_invoices       enable row level security;
alter table dw.cardoo_invoice_lines  enable row level security;
alter table dw.cardoo_settlements    enable row level security;
revoke all on dw.cardoo_invoices, dw.cardoo_invoice_lines, dw.cardoo_settlements from public;

-- ---------------------------------------------------------------------
-- 2. API
-- ---------------------------------------------------------------------

-- Import one PO: header (from the PDF and/or the Excel) + optional lines.
-- Header fields are merged (an Excel-only import never wipes PDF data and
-- vice versa). When lines are supplied they replace that PO's lines.
create or replace function public.dw_import_po(p_token uuid, p_invoice jsonb, p_lines jsonb default null)
returns jsonb language plpgsql security definer set search_path = dw, public, extensions as $$
declare u dw.app_users; v_po text; existed boolean; n_lines int := null;
        i dw.cardoo_invoices;
begin
  u := dw.auth(p_token, 'manager');
  v_po := upper(trim(p_invoice->>'po_no'));
  if coalesce(v_po, '') = '' then raise exception 'PO number is missing'; end if;
  i := jsonb_populate_record(null::dw.cardoo_invoices, p_invoice);
  existed := exists (select 1 from dw.cardoo_invoices where po_no = v_po);

  insert into dw.cardoo_invoices as t (po_no, issue_date, period_from, period_to, qty, total_aed, total_usd, subtotal_usd, vat_usd,
         balance_due_usd, currency, agreement_no, payment_terms_days, has_pdf, has_lines, pdf_file, lines_file, raw_text, updated_by)
  values (v_po, i.issue_date, i.period_from, i.period_to, i.qty, i.total_aed, i.total_usd, i.subtotal_usd, i.vat_usd,
         i.balance_due_usd, coalesce(i.currency, 'USD'), i.agreement_no, coalesce(i.payment_terms_days, 3),
         coalesce(i.has_pdf, false), false, i.pdf_file, i.lines_file, i.raw_text, u.username)
  on conflict (po_no) do update set
    issue_date      = coalesce(excluded.issue_date, t.issue_date),
    period_from     = coalesce(excluded.period_from, t.period_from),
    period_to       = coalesce(excluded.period_to, t.period_to),
    qty             = coalesce(excluded.qty, t.qty),
    total_aed       = coalesce(excluded.total_aed, t.total_aed),
    total_usd       = coalesce(excluded.total_usd, t.total_usd),
    subtotal_usd    = coalesce(excluded.subtotal_usd, t.subtotal_usd),
    vat_usd         = coalesce(excluded.vat_usd, t.vat_usd),
    balance_due_usd = coalesce(excluded.balance_due_usd, t.balance_due_usd),
    agreement_no    = coalesce(excluded.agreement_no, t.agreement_no),
    has_pdf         = t.has_pdf or excluded.has_pdf,
    pdf_file        = coalesce(excluded.pdf_file, t.pdf_file),
    lines_file      = coalesce(excluded.lines_file, t.lines_file),
    raw_text        = coalesce(excluded.raw_text, t.raw_text),
    updated_by      = u.username,
    updated_at      = now();

  if p_lines is not null and jsonb_typeof(p_lines) = 'array' then
    delete from dw.cardoo_invoice_lines where po_no = v_po;
    insert into dw.cardoo_invoice_lines (row_key, po_no, contract_no, contract_raw, booking_no, booking_type, cancelled, start_at, end_at,
           close_at, deposit, price_aed, price_currency, invoice_price, invoice_currency, comment, booked_at, deposit_free_id, user_label, partner)
    select distinct on (x.row_key) x.row_key, v_po, x.contract_no, x.contract_raw, x.booking_no, x.booking_type, coalesce(x.cancelled, false),
           x.start_at, x.end_at, x.close_at, x.deposit, x.price_aed, x.price_currency, x.invoice_price, x.invoice_currency, x.comment,
           x.booked_at, x.deposit_free_id, x.user_label, x.partner
      from jsonb_populate_recordset(null::dw.cardoo_invoice_lines, p_lines) x
     where x.row_key is not null and x.contract_no is not null
     order by x.row_key;
    get diagnostics n_lines = row_count;
    update dw.cardoo_invoices set
      has_lines = n_lines > 0,
      lines_file = coalesce(p_invoice->>'lines_file', lines_file),
      lines_count = n_lines,
      lines_total_aed = (select round(sum(price_aed), 2) from dw.cardoo_invoice_lines where po_no = v_po),
      lines_total_usd = (select round(sum(invoice_price), 2) from dw.cardoo_invoice_lines where po_no = v_po)
    where po_no = v_po;
  end if;

  insert into dw.activity(action, username, details)
  values ('po_import', u.username, jsonb_build_object('po_no', v_po, 'new', not existed, 'lines', n_lines,
          'pdf', coalesce((p_invoice->>'has_pdf')::boolean, false)));
  return jsonb_build_object('po_no', v_po, 'new', not existed, 'lines', n_lines);
end $$;

-- Everything Cardoo-account related in one call
create or replace function public.dw_get_cardoo(p_token uuid)
returns jsonb language plpgsql security definer set search_path = dw, public, extensions as $$
declare u dw.app_users;
begin
  u := dw.auth(p_token);
  return jsonb_build_object(
    'invoices',    coalesce((select jsonb_agg(to_jsonb(i) - 'raw_text' order by i.period_from desc nulls last, i.po_no desc) from dw.cardoo_invoices i), '[]'),
    'lines',       coalesce((select jsonb_agg(to_jsonb(l)) from dw.cardoo_invoice_lines l), '[]'),
    'settlements', coalesce((select jsonb_agg(to_jsonb(s) order by s.entry_date desc, s.id desc) from dw.cardoo_settlements s), '[]')
  );
end $$;

-- Add or edit a settlement entry (payment / offset / claim payout / adjustment)
create or replace function public.dw_save_settlement(p_token uuid, p_entry jsonb)
returns jsonb language plpgsql security definer set search_path = dw, public, extensions as $$
declare u dw.app_users; e dw.cardoo_settlements; v_id bigint;
begin
  u := dw.auth(p_token, 'manager');
  e := jsonb_populate_record(null::dw.cardoo_settlements, p_entry - 'id' - 'created_at' - 'updated_at' - 'created_by');
  if e.kind is null then raise exception 'Settlement type is required'; end if;
  if coalesce(e.amount_aed, 0) = 0 and coalesce(e.amount_usd, 0) = 0 then raise exception 'Enter an amount'; end if;
  if nullif(p_entry->>'id', '') is null then
    insert into dw.cardoo_settlements(kind, po_no, entry_date, amount_aed, amount_usd, fx, reference, claim_keys, note, created_by)
    values (e.kind, nullif(e.po_no, ''), coalesce(e.entry_date, current_date), e.amount_aed, e.amount_usd, e.fx, e.reference,
            coalesce(p_entry->'claim_keys', '[]'::jsonb), e.note, u.username)
    returning id into v_id;
  else
    v_id := (p_entry->>'id')::bigint;
    update dw.cardoo_settlements set kind = e.kind, po_no = nullif(e.po_no, ''), entry_date = coalesce(e.entry_date, entry_date),
           amount_aed = e.amount_aed, amount_usd = e.amount_usd, fx = e.fx, reference = e.reference,
           claim_keys = coalesce(p_entry->'claim_keys', claim_keys), note = e.note, updated_at = now()
     where id = v_id;
    if not found then raise exception 'Settlement % not found', v_id; end if;
  end if;
  insert into dw.activity(action, username, details)
  values ('cardoo_settlement', u.username, jsonb_build_object('id', v_id, 'kind', e.kind, 'po_no', e.po_no, 'amount_aed', e.amount_aed, 'amount_usd', e.amount_usd));
  return (select to_jsonb(s) from dw.cardoo_settlements s where s.id = v_id);
end $$;

create or replace function public.dw_delete_settlement(p_token uuid, p_id bigint)
returns void language plpgsql security definer set search_path = dw, public, extensions as $$
declare u dw.app_users;
begin
  u := dw.auth(p_token, 'manager');
  delete from dw.cardoo_settlements where id = p_id;
  insert into dw.activity(action, username, details) values ('cardoo_settlement_deleted', u.username, jsonb_build_object('id', p_id));
end $$;

-- Invoice notes / dispute flag
create or replace function public.dw_update_invoice(p_token uuid, p_po text, p_patch jsonb)
returns jsonb language plpgsql security definer set search_path = dw, public, extensions as $$
declare u dw.app_users;
begin
  u := dw.auth(p_token, 'manager');
  update dw.cardoo_invoices set
    notes    = case when p_patch ? 'notes' then nullif(p_patch->>'notes', '') else notes end,
    disputed = case when p_patch ? 'disputed' then coalesce((p_patch->>'disputed')::boolean, false) else disputed end,
    payment_terms_days = case when p_patch ? 'payment_terms_days' then coalesce((p_patch->>'payment_terms_days')::int, 3) else payment_terms_days end,
    updated_by = u.username, updated_at = now()
  where po_no = upper(p_po);
  return (select to_jsonb(i) - 'raw_text' from dw.cardoo_invoices i where po_no = upper(p_po));
end $$;

-- ---------------------------------------------------------------------
-- 3. Grants
-- ---------------------------------------------------------------------
revoke execute on function public.dw_import_po(uuid,jsonb,jsonb)        from public;
revoke execute on function public.dw_get_cardoo(uuid)                   from public;
revoke execute on function public.dw_save_settlement(uuid,jsonb)        from public;
revoke execute on function public.dw_delete_settlement(uuid,bigint)     from public;
revoke execute on function public.dw_update_invoice(uuid,text,jsonb)    from public;
do $$
declare r text;
begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant execute on function public.dw_import_po(uuid,jsonb,jsonb) to %I', r);
      execute format('grant execute on function public.dw_get_cardoo(uuid) to %I', r);
      execute format('grant execute on function public.dw_save_settlement(uuid,jsonb) to %I', r);
      execute format('grant execute on function public.dw_delete_settlement(uuid,bigint) to %I', r);
      execute format('grant execute on function public.dw_update_invoice(uuid,text,jsonb) to %I', r);
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
