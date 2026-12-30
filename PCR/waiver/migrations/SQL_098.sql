-- =====================================================================
--  SQL_098 (v135): payment page, storage and cleaning up
--
--  Run after SQL_097, in Supabase -> SQL Editor. It can be run again.
--  This file itself deletes nothing: records go only when a person deletes
--  them in PRS and confirms it.
--
--  1. Payment page of the customer: security check ("I am not a robot", the
--     same one as on the website) and the 4th way to pay, "charge the card on file"
--  2. Customer payments: delete one or many, file only or everything;
--     make stored receipts smaller
--  3. Notifications: an administrator can delete them (for everybody)
--  4. Activity logs: an administrator can clear them
-- =====================================================================
begin;

create or replace function dw.only_admin(p_token uuid) returns dw.app_users language plpgsql security definer set search_path to 'dw', 'cc', 'public', 'extensions' as $$
declare u dw.app_users; begin
  u := cc.auth(p_token);
  if u.role <> 'admin' then raise exception 'Only an administrator can do this.' using errcode = '42501'; end if;
  return u;
end $$;
do $$ declare f text; n text; begin
  f := pg_get_functiondef('dw.perm_catalog()'::regprocedure);
  if position('"ra.pay_in"' in f) = 0 then
    n := regexp_replace(f, '("ra\.payments":\s*\["view","add","edit"\],)', E'\\1\n    "ra.pay_in":        ["delete"],');
    if n = f then raise exception 'The permission list has another form than expected.'; end if; execute n;
  end if;
end $$;

-- ---------- 1. payment page ----------
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'ra.pay_submissions'::regclass and conname = 'pay_submissions_kind_check' and pg_get_constraintdef(oid) like '%card_on_file%') then
    alter table ra.pay_submissions drop constraint if exists pay_submissions_kind_check;
    alter table ra.pay_submissions add constraint pay_submissions_kind_check check (kind in ('card', 'bank_receipt', 'link_receipt', 'card_on_file'));
  end if;
end $$;
alter table ra.pay_submissions add column if not exists file_v int not null default 0;            -- a smaller copy gets its own place in the file storage
alter table ra.pay_submissions add column if not exists file_checked boolean not null default false;
alter table ra.pay_submissions add column if not exists file_deleted_at timestamptz;
alter table ra.pay_submissions add column if not exists file_deleted_by text;

-- the card PRS knows for the customer of a rental: the one saved on the payment page, else the last one that paid (last 4 digits only).
-- p_last4: only this card (the one a request was made for, even when the customer saved another card later)
create or replace function ra.card_on_file(p_agreement bigint, p_last4 text default null) returns jsonb language sql stable security definer set search_path to 'ra', 'public' as $$
  with a as (select id, customer_id from ra.agreements where id = p_agreement), g as (select x.id from ra.agreements x, a where x.id = a.id or (a.customer_id is not null and x.customer_id = a.customer_id))
  select coalesce(
    (select jsonb_build_object('id', s.id, 'brand', s.brand, 'last4', s.last4, 'exp', lpad(s.exp_month::text, 2, '0') || '/' || right(s.exp_year::text, 2), 'has_number', s.pan_enc is not null)
       from ra.pay_submissions s where s.kind = 'card' and s.status <> 'rejected' and s.agreement_id in (select id from g) and (p_last4 is null or s.last4 = p_last4) order by (s.pan_enc is not null) desc, s.created_at desc limit 1),
    (select jsonb_build_object('brand', nullif(p.card_network, ''), 'last4', p.card_last4, 'has_number', false)
       from ra.payments p where p.status = 'posted' and coalesce(p.card_last4, '') ~ '^\d{4}$' and p.agreement_id in (select id from g) and (p_last4 is null or p.card_last4 = p_last4) order by p.created_at desc limit 1)) $$;
create or replace function ra.pay_due(p_agreement bigint) returns numeric language sql stable security definer set search_path to 'ra', 'public' as $$
  select round(greatest((d ->> 'invoiced')::numeric - (d ->> 'paid')::numeric, 0) + (d ->> 'salik')::numeric + (d ->> 'fines')::numeric, 2) from (select ra.agr_due(p_agreement) d) x $$;

-- The security check of the website (web.checks). It becomes compulsory with the first new payment page that asks for it,
-- so a customer never meets a page that cannot answer while the files are being uploaded.
create or replace function public.pub_pay_check(p_key text) returns jsonb language plpgsql security definer set search_path to 'ra', 'public' as $$
declare r ra.pay_requests; begin
  r := ra.pay_req_by_key(p_key);
  if r.id is null or r.status <> 'open' then raise exception 'This link is no longer valid. Please contact Premium Car Rentals for a new one.'; end if;
  insert into ra.secrets(name, value) values ('pay_check', 'on') on conflict (name) do nothing;
  return public.web_check();
end $$;
create or replace function ra.pay_check_ok(p_check jsonb) returns void language plpgsql security definer set search_path to 'ra', 'web', 'public' as $$ begin
  if p_check is null and not exists (select 1 from ra.secrets where name = 'pay_check' and value = 'on') then return; end if;
  if not coalesce(web.check_ok(p_check, 'pay'), false) then raise exception 'SECURITY_CHECK: Please tick “I am not a robot” again. If you do not see it, refresh this page.'; end if;
end $$;
do $$ declare f text; n text; begin
  if to_regprocedure('public.pub_pay_card(text,text,text,text)') is not null then
    f := pg_get_functiondef('public.pub_pay_card(text,text,text,text)'::regprocedure);
    n := replace(replace(f, 'p_exp text)', 'p_exp text, p_check jsonb DEFAULT NULL::jsonb)'), E'begin\n  r := ra.pay_req_by_key(p_key);', E'begin\n  perform ra.pay_check_ok(p_check);\n  r := ra.pay_req_by_key(p_key);');
    if position('p_check jsonb' in n) = 0 or position('ra.pay_check_ok(p_check)' in n) = 0 then raise exception 'pub_pay_card has another form than expected.'; end if;
    drop function public.pub_pay_card(text, text, text, text); execute n;
  end if;
  if to_regprocedure('public.pub_pay_receipt(text,text,text,numeric,text,text)') is not null then
    f := pg_get_functiondef('public.pub_pay_receipt(text,text,text,numeric,text,text)'::regprocedure);
    n := replace(replace(f, 'p_note text)', 'p_note text, p_check jsonb DEFAULT NULL::jsonb)'), E'begin\n  r := ra.pay_req_by_key(p_key);', E'begin\n  perform ra.pay_check_ok(p_check);\n  r := ra.pay_req_by_key(p_key);');
    if position('p_check jsonb' in n) = 0 or position('ra.pay_check_ok(p_check)' in n) = 0 then raise exception 'pub_pay_receipt has another form than expected.'; end if;
    drop function public.pub_pay_receipt(text, text, text, numeric, text, text); execute n;
  end if;
  f := pg_get_functiondef('public.pub_pay_request(text)'::regprocedure);
  if position('card_on_file' in f) = 0 then
    n := replace(f, '''expires_at'', r.expires_at,', '''expires_at'', r.expires_at,
    ''card'', ra.card_on_file(a.id) - ''id'' - ''has_number'' - ''exp'', ''charge'', (select max(s.created_at) from ra.pay_submissions s where s.agreement_id = a.id and s.kind = ''card_on_file'' and s.status = ''new''),');
    if n = f then raise exception 'pub_pay_request has another form than expected.'; end if; execute n;
  end if;
end $$;

-- "Charge my card on file": PRS charges nothing by itself. The team gets a notification and charges the card by hand.
create or replace function public.pub_pay_charge(p_key text, p_agree boolean, p_note text, p_check jsonb default null) returns jsonb language plpgsql security definer set search_path to 'ra', 'public', 'extensions' as $$
declare r ra.pay_requests; c jsonb; amt numeric; begin
  perform ra.pay_check_ok(p_check);
  r := ra.pay_req_by_key(p_key);
  if r.id is null or r.status <> 'open' then raise exception 'This link is no longer valid. Please contact Premium Car Rentals for a new one.'; end if;
  if r.submits_n >= 20 then raise exception 'Too many submissions on this link. Please contact Premium Car Rentals.'; end if;
  if not coalesce(p_agree, false) then raise exception 'Please tick the authorisation box.'; end if;
  perform 1 from ra.pay_requests where id = r.id for update;
  if exists (select 1 from ra.pay_submissions s where s.agreement_id = r.agreement_id and s.kind = 'card_on_file' and s.status = 'new') then return jsonb_build_object('ok', true, 'already', true); end if;
  amt := ra.pay_due(r.agreement_id);
  if coalesce(amt, 0) <= 0 then raise exception 'There is nothing to pay on this contract at the moment. Thank you.'; end if;
  c := ra.card_on_file(r.agreement_id);
  insert into ra.pay_submissions(request_id, agreement_id, kind, brand, last4, amount, note) values (r.id, r.agreement_id, 'card_on_file', c ->> 'brand', c ->> 'last4', amt, left(regexp_replace(coalesce(btrim(p_note), ''), '\d{12,19}', '[number removed]', 'g'), 500));
  update ra.pay_requests set submits_n = submits_n + 1 where id = r.id;
  perform ra.log('agreement', r.agreement_id, 'card_charge_request', format('Customer asked us to charge the card on file%s with AED %s (secure page, authorised by the customer)', coalesce(' ****' || (c ->> 'last4'), ''), to_char(amt, 'FM999,999,990.00')), null);
  return jsonb_build_object('ok', true, 'amount', amt, 'last4', c ->> 'last4');
end $$;

-- ---------- 2. customer payments ----------
create or replace function ra.pay_path(p_id bigint, p_v int) returns text language sql immutable as $$ select 'ra/pay/' || p_id || case when p_v > 0 then '-' || p_v else '' end $$;
do $$ declare f text; n text; begin
  f := pg_get_functiondef('public.files_sweep_take(integer, integer)'::regprocedure);
  if position('ra.pay_path' in f) = 0 then
    n := replace(f, '''ra/pay/'' || s.id', 'ra.pay_path(s.id, s.file_v)'); if n = f then raise exception 'files_sweep_take has another form than expected.'; end if; execute n; end if;
  f := pg_get_functiondef('public.ra_pay_inbox(uuid, text, bigint)'::regprocedure);
  if position('has_file' in f) = 0 then
    n := replace(f, '''file_size'', s.file_size,', '''file_size'', s.file_size, ''has_file'', (s.file_data is not null or s.storage_path is not null), ''file_deleted_at'', s.file_deleted_at, ''file_deleted_by'', s.file_deleted_by,
             ''card_file'', case when s.kind = ''card_on_file'' then ra.card_on_file(s.agreement_id, s.last4) end,');
    if n = f then raise exception 'ra_pay_inbox has another form than expected.'; end if; execute n; end if;
  f := pg_get_functiondef('public.ra_pay_review(uuid, bigint, text, text, boolean)'::regprocedure);
  if position('card_on_file' in f) = 0 then
    n := replace(f, 'case s.kind when ''card'' then ''card ****'' || s.last4', 'case s.kind when ''card'' then ''card ****'' || s.last4 when ''card_on_file'' then ''request to charge the card on file''');
    if n = f then raise exception 'ra_pay_review has another form than expected.'; end if; execute n; end if;
  f := pg_get_functiondef('public.dw_notifications(uuid, timestamp with time zone)'::regprocedure);
  if position('card_on_file' in f) = 0 then
    n := replace(f, 'case when s.kind = ''card'' then ''Card details received'' else', 'case when s.kind = ''card'' then ''Card details received'' when s.kind = ''card_on_file'' then ''Charge the card on file'' else');
    if n = f then raise exception 'dw_notifications has another form than expected.'; end if; f := n;
    n := replace(f, 'case when s.kind = ''card'' and s.last4 is not null', 'case when s.kind in (''card'', ''card_on_file'') and s.last4 is not null');
    if n = f then raise exception 'dw_notifications has another form than expected.'; end if; execute n; end if;
end $$;

create or replace function ra.pay_in_need(p_token uuid) returns dw.app_users language plpgsql security definer set search_path to 'ra', 'dw', 'cc', 'public', 'extensions' as $$
declare u dw.app_users; begin
  u := cc.auth(p_token);
  if not dw.can(u, 'ra.pay_in', 'delete') then raise exception 'You do not have permission to delete customer payments. Ask an administrator (Users & Access).' using errcode = '42501'; end if;
  return u;
end $$;
-- p_file_only: the line stays, only the receipt goes. The payments of the rental itself are never touched.
create or replace function public.ra_pay_in_delete(p_token uuid, p_ids bigint[], p_file_only boolean default false) returns jsonb language plpgsql security definer set search_path to 'ra', 'dw', 'public', 'extensions' as $$
declare u dw.app_users; s ra.pay_submissions; n int := 0; b bigint := 0; what text; begin
  u := ra.pay_in_need(p_token);
  if coalesce(cardinality(p_ids), 0) = 0 then raise exception 'Nothing chosen.'; end if;
  if cardinality(p_ids) > 500 then raise exception 'At most 500 at once.'; end if;
  for s in select * from ra.pay_submissions where id = any(p_ids) order by id for update loop
    if p_file_only and s.file_data is null and s.storage_path is null then continue; end if;
    if s.file_data is not null then   -- the mover may be copying it right now: that copy goes too
      insert into dw.file_trash(path) values (ra.pay_path(s.id, s.file_v)) on conflict (path) do update set done_at = null, queued_at = now(); end if;
    if s.file_data is not null or s.storage_path is not null then b := b + coalesce(s.file_size, 0); end if;
    what := case s.kind when 'card' then 'Card details ****' || coalesce(s.last4, '') when 'card_on_file' then 'Request to charge the card on file' when 'bank_receipt' then 'Bank-transfer receipt' else 'Payment-link receipt' end || coalesce(' of AED ' || to_char(s.amount, 'FM999,999,990.00'), '');
    if p_file_only then
      if s.storage_path is not null then insert into dw.file_trash(path) values (s.storage_path) on conflict (path) do update set done_at = null, queued_at = now(); end if;
      update ra.pay_submissions set file_data = null, storage_path = null, stored_at = null, file_deleted_at = now(), file_deleted_by = u.username where id = s.id;
    else delete from ra.pay_submissions where id = s.id; end if;      -- the trigger queues the stored file
    perform ra.log('agreement', s.agreement_id, 'pay_in_deleted', format('%s sent by the customer %s (%s): %s', what, to_char(s.created_at at time zone 'Asia/Dubai', 'DD/MM/YYYY HH24:MI'), s.status, case when p_file_only then 'file deleted' else 'deleted' end), null);
    n := n + 1;
  end loop;
  return jsonb_build_object('n', n, 'bytes', b);
end $$;
create or replace function public.ra_pay_in_storage(p_token uuid) returns jsonb language plpgsql security definer set search_path to 'ra', 'dw', 'public', 'extensions' as $$ begin
  perform ra.need(p_token, 'ra.payments', 'view');
  return (select jsonb_build_object('files', count(*), 'bytes', coalesce(sum(file_size), 0),
      'big', coalesce(jsonb_agg(jsonb_build_object('id', id, 'mime', file_mime, 'size', file_size) order by file_size desc) filter (where file_size > 150000 and not file_checked), '[]'::jsonb))
    from ra.pay_submissions where file_data is not null or storage_path is not null);
end $$;
-- a smaller copy of the same receipt; null = it cannot be made smaller, do not try again
create or replace function public.ra_pay_in_smaller(p_token uuid, p_id bigint, p_b64 text default null) returns jsonb language plpgsql security definer set search_path to 'ra', 'dw', 'public', 'extensions' as $$
declare u dw.app_users; s ra.pay_submissions; b bytea; h text; m text; begin
  u := ra.need(p_token, 'ra.payments', 'edit');
  select * into s from ra.pay_submissions where id = p_id for update;
  if s.id is null or (s.file_data is null and s.storage_path is null) then raise exception 'No file.'; end if;
  if p_b64 is null then update ra.pay_submissions set file_checked = true where id = s.id; return jsonb_build_object('ok', true, 'size', s.file_size); end if;
  b := decode(p_b64, 'base64'); h := encode(substring(b from 1 for 12), 'hex');
  m := case when h like 'ffd8ff%' then 'image/jpeg' when h like '52494646________57454250' then 'image/webp' when h like '25504446%' then 'application/pdf' end;
  if m is null or length(b) < 800 then raise exception 'The smaller copy is not readable.'; end if;
  if (m = 'application/pdf') <> (s.file_mime = 'application/pdf') then raise exception 'The smaller copy has another type.'; end if;
  if length(b) >= s.file_size then raise exception 'The copy is not smaller.'; end if;
  insert into dw.file_trash(path) values (coalesce(s.storage_path, ra.pay_path(s.id, s.file_v))) on conflict (path) do update set done_at = null, queued_at = now();
  update ra.pay_submissions set file_data = b, file_mime = m, file_size = length(b), storage_path = null, stored_at = null, file_v = file_v + 1, file_checked = true where id = s.id;
  return jsonb_build_object('ok', true, 'size', length(b));
end $$;

-- ---------- 3. notifications ----------
-- Notifications are worked out from the records each time; only their read marks are stored. A deleted one is remembered by its key.
create table if not exists dw.notif_gone (key text primary key, at timestamptz not null default now(), by text);
alter table dw.notif_gone enable row level security; revoke all on dw.notif_gone from public, anon, authenticated;
do $$ declare f text; n text; begin
  f := pg_get_functiondef('public.dw_notifications(uuid, timestamp with time zone)'::regprocedure);
  if position('dw.notif_gone' in f) = 0 then
    n := replace(f, 'from jsonb_array_elements(items) x) y);', 'from jsonb_array_elements(items) x where not exists (select 1 from dw.notif_gone z where z.key = left(x->>''key'', 120))) y);');
    if n = f then raise exception 'dw_notifications has another form than expected.'; end if; execute n;
  end if;
end $$;
create or replace function public.dw_notif_delete(p_token uuid, p_keys jsonb) returns jsonb language plpgsql security definer set search_path to 'dw', 'public' as $$
declare u dw.app_users; n int; begin
  u := dw.only_admin(p_token);
  if jsonb_typeof(p_keys) is distinct from 'array' or jsonb_array_length(p_keys) > 1000 then raise exception 'Bad list.'; end if;
  insert into dw.notif_gone(key, by) select distinct left(k, 120), u.username from jsonb_array_elements_text(p_keys) k where btrim(k) <> '' on conflict (key) do update set at = now();
  get diagnostics n = row_count;
  delete from dw.notif_reads r where r.key in (select left(k, 120) from jsonb_array_elements_text(p_keys) k);      -- the read marks of everybody go with it
  delete from dw.notif_reads r where r.read_at < now() - interval '200 days';
  delete from dw.notif_gone g where g.at < now() - interval '400 days';
  return jsonb_build_object('ok', true, 'n', n);
end $$;

-- ---------- 4. activity logs ----------
-- What may be cleared. "keep" lines are never cleared: they are notes, or proof (who saw a card number, who cleared a log),
-- or they are shown to the customer on the website (stages of a delivery).
create or replace function dw.log_list() returns table (k text, module text, label text, tbl text, ts text, cond text, keep text) language sql immutable as $$ values
  ('signin', 'Users & Access', 'Sign-ins', 'dw.activity', 'created_at', $q$t.action = 'login'$q$, ''),
  ('system', 'Users & Access, Deposit Waiver', 'Changes of users, imports, messages, waivers', 'dw.activity', 'created_at', $q$t.action not in ('login', 'log_cleared', 'note')$q$, 'notes, the list of cleared logs'),
  ('rentals', 'Rentals & Reservations', 'History of rentals and reservations', 'ra.events', 'at', $q$t.action not in ('card_reveal', 'stage', 'pay_in_deleted')$q$, 'who saw a card number, delivery stages, deleted receipts'),
  ('vehicles', 'Vehicles Center', 'History of vehicles', 'vc.events', 'at', $q$t.kind <> 'note'$q$, 'notes'),
  ('customers', 'Customers Base', 'History of customers and companies', 'cu.events', 'at', 'true', ''),
  ('fines', 'Traffic Fines & Salik', 'History of fines, trips and invoices', 'tr.events', 'at', 'true', ''),
  ('refunds', 'Collection Center', 'History of deposit refunds', 'cc.refund_events', 'at', 'true', ''),
  ('payroll', 'Attendance & Payroll', 'Changes of attendance, leave and payroll', 'ap.audit', 'at', 'true', ''),
  ('website', 'Website', 'Change log', 'web.log', 'at', 'true', ''),
  ('websec', 'Website', 'Sign-ins of website customers', 'web.security_log', 'at', 'true', '') $$;
create or replace function public.prs_logs(p_token uuid) returns jsonb language plpgsql security definer set search_path to 'dw', 'public' as $$
declare l record; r jsonb; o jsonb := '[]'::jsonb; begin
  perform dw.only_admin(p_token);
  for l in select * from dw.log_list() loop
    if to_regclass(l.tbl) is null then continue; end if;
    execute format('select jsonb_build_object(''n'', count(*), ''n30'', count(*) filter (where t.%1$I < now() - interval ''30 days''), ''n90'', count(*) filter (where t.%1$I < now() - interval ''90 days''), ''n180'', count(*) filter (where t.%1$I < now() - interval ''180 days''),
      ''n365'', count(*) filter (where t.%1$I < now() - interval ''365 days''), ''first'', min(t.%1$I), ''bytes'', coalesce(sum(pg_column_size(t.*)), 0)) from %2$s t where %3$s', l.ts, l.tbl, l.cond) into r;
    o := o || (r || jsonb_build_object('key', l.k, 'module', l.module, 'label', l.label, 'keep', l.keep));
  end loop;
  return jsonb_build_object('logs', o, 'cleared', (select coalesce(jsonb_agg(jsonb_build_object('at', a.created_at, 'by', a.username, 'd', a.details) order by a.id desc), '[]'::jsonb) from (select * from dw.activity where action = 'log_cleared' order by id desc limit 8) a));
end $$;
-- p_days: older than that many days; 0 = everything up to now. In parts, so it never runs into the time limit: call again while "left" > 0
create or replace function public.prs_log_clear(p_token uuid, p_key text, p_days int, p_until timestamptz default null, p_done int default 0) returns jsonb language plpgsql security definer set search_path to 'dw', 'public' as $$
declare u dw.app_users; l record; n int; lft int; t timestamptz; begin
  u := dw.only_admin(p_token);
  select * into l from dw.log_list() x where x.k = p_key;
  if l.k is null or to_regclass(l.tbl) is null then raise exception 'Unknown log.'; end if;
  if p_days is null or p_days not in (0, 30, 90, 180, 365) then raise exception 'Choose the period.'; end if;
  t := least(p_until, now() - make_interval(days => p_days));      -- p_until: the moment of the first part
  execute format('delete from %2$s d where d.id in (select t.id from %2$s t where %3$s and t.%1$I <= $1 order by t.id limit 10000)', l.ts, l.tbl, l.cond) using t; get diagnostics n = row_count;
  execute format('select count(*) from (select 1 from %2$s t where %3$s and t.%1$I <= $1 limit 100000) x', l.ts, l.tbl, l.cond) into lft using t;
  if lft = 0 and n + coalesce(p_done, 0) > 0 then insert into dw.activity(contract_no, action, username, details) values (null, 'log_cleared', u.username, jsonb_build_object('log', l.module || ': ' || l.label, 'older_than_days', p_days, 'lines', n + coalesce(p_done, 0))); end if;
  return jsonb_build_object('n', n, 'left', lft, 'until', t);
end $$;

do $$ declare r record; begin
  for r in select p.oid::regprocedure sig from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('pub_pay_check', 'pub_pay_card', 'pub_pay_receipt', 'pub_pay_charge', 'ra_pay_in_delete', 'ra_pay_in_storage', 'ra_pay_in_smaller', 'dw_notif_delete', 'prs_logs', 'prs_log_clear') loop
    execute format('revoke all on function %s from public', r.sig); execute format('grant execute on function %s to anon, authenticated', r.sig); end loop;
  for r in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where (n.nspname, p.proname) in (('dw', 'only_admin'), ('dw', 'log_list'), ('ra', 'card_on_file'), ('ra', 'pay_due'), ('ra', 'pay_check_ok'), ('ra', 'pay_path'), ('ra', 'pay_in_need')) loop execute format('revoke all on function %s from public', r.sig); end loop;
end $$;

commit;
notify pgrst, 'reload schema';
