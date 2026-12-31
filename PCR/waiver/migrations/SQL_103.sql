-- =====================================================================
-- PRS · SQL_103 (v140) · 1. One day free rental in the New Year e-mail: personal links, requests, confirmation
--                        2. Rental list: import of the Caryaati report "Rental Contracts", to choose customers by their rental
-- Run once in Supabase → SQL Editor, after SQL_102. It can be run again without harm.
-- Additive: two new tables (cu.gifts, cu.ext_details), new functions, one line added to the notifications. Nothing is deleted or changed.
--   PRS:    cu_gift_link, cu_gifts, cu_gift_count, cu_gift_decide      (sign-in needed, right "Customers")
--           cu_rent_import (right to import), cu_rent_list
--   Public: pub_gift_get, pub_gift_redeem                              (only with the 256-bit key of the e-mail)
-- The key itself is never stored, only its hash. The page gets the first name and the gift, nothing else about the customer.
-- =====================================================================
begin;

create table if not exists cu.gifts (
  id bigint generated always as identity primary key,
  campaign text not null, kind text not null default 'free_day', days int not null default 1 check (days between 1 and 30),
  customer_id bigint not null references cu.customers(id),
  key_hashes text[] not null default '{}',                                  -- a repeated e-mail gets its own link; the earlier one keeps working
  status text not null default 'sent' check (status in ('sent', 'requested', 'confirmed', 'declined')),
  expires_on date not null, sent_n int not null default 1, created_by text, created_at timestamptz not null default now(), sent_at timestamptz not null default now(),
  opened_at timestamptz, requested_at timestamptz, request jsonb not null default '{}'::jsonb,
  contract_no text not null default '', vehicle text not null default '', rent_from timestamp, rent_to timestamp, new_to timestamp,
  decided_by text, decided_at timestamptz, note text not null default '',
  unique (campaign, customer_id));
create index if not exists cu_gifts_status_idx on cu.gifts (status, requested_at desc);
create index if not exists cu_gifts_keys_idx on cu.gifts using gin (key_hashes);
alter table cu.gifts enable row level security;
revoke all on cu.gifts from public, anon, authenticated;

create or replace function public.cu_gift_link(p_token uuid, p_customer bigint, p_campaign text, p_until date, p_days int default 1) returns jsonb
language plpgsql security definer set search_path = cu, dw, public, extensions as $$
declare u dw.app_users; c cu.customers; g cu.gifts; k text; d date := (now() at time zone 'Asia/Dubai')::date; begin
  u := cu.auth(p_token, 'cu.customers', 'edit');
  select * into c from cu.customers where id = p_customer and not archived; if c.id is null then raise exception 'Customer not found.'; end if;
  if coalesce(p_campaign, '') !~ '^[a-z0-9:_-]{3,60}$' then raise exception 'Unknown campaign.'; end if;
  if p_until is null or p_until < d or p_until > d + 366 then raise exception 'Choose until when the free day can be redeemed (today or later, at most one year).'; end if;
  k := rtrim(translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'), '=');
  select * into g from cu.gifts where campaign = p_campaign and customer_id = c.id for update;
  if g.id is not null and g.status <> 'sent' then raise exception '% has already used this free day (%).', c.name, case g.status when 'requested' then 'the request waits for you in Customers Base, Free days' else g.status end; end if;
  if g.id is null then
    insert into cu.gifts (campaign, customer_id, key_hashes, expires_on, days, created_by) values (p_campaign, c.id, array[encode(extensions.digest(k, 'sha256'), 'hex')], p_until, greatest(1, least(coalesce(p_days, 1), 30)), u.username) returning * into g;
  else
    update cu.gifts set key_hashes = (array[encode(extensions.digest(k, 'sha256'), 'hex')] || key_hashes)[1:10], expires_on = p_until, sent_n = sent_n + 1, sent_at = now(), created_by = u.username where id = g.id returning * into g;
  end if;
  perform cu.log(u.username, 'customer', c.id, c.id, null, 'gift_link', format('Free rental day offered (%s), to redeem until %s', p_campaign, to_char(p_until, 'DD-Mon-YYYY')), jsonb_build_object('gift_id', g.id));
  return jsonb_build_object('id', g.id, 'key', k, 'expires_on', g.expires_on, 'days', g.days); end $$;

create or replace function cu.gift_by_key(p_key text) returns cu.gifts language sql stable security definer set search_path = cu, public, extensions as $$
  select g from cu.gifts g where length(coalesce(p_key, '')) between 40 and 64 and g.key_hashes @> array[encode(extensions.digest(p_key, 'sha256'), 'hex')] limit 1 $$;
revoke all on function cu.gift_by_key(text) from public, anon, authenticated;

create or replace function public.pub_gift_get(p_key text) returns jsonb language plpgsql security definer set search_path = cu, public, extensions as $$
declare g cu.gifts; nm text; begin
  g := cu.gift_by_key(p_key); if g.id is null then return jsonb_build_object('ok', false, 'reason', 'invalid'); end if;
  select initcap(lower(split_part(btrim(name), ' ', 1))) into nm from cu.customers where id = g.customer_id;
  if g.status <> 'sent' then return jsonb_build_object('ok', false, 'reason', case when g.status = 'declined' then 'closed' else g.status end, 'first_name', nm); end if;
  if g.expires_on < (now() at time zone 'Asia/Dubai')::date then return jsonb_build_object('ok', false, 'reason', 'expired', 'first_name', nm); end if;
  if g.opened_at is null then update cu.gifts set opened_at = now() where id = g.id; end if;
  return jsonb_build_object('ok', true, 'first_name', nm, 'days', g.days, 'expires_on', g.expires_on); end $$;

create or replace function public.pub_gift_redeem(p_key text, p_data jsonb) returns jsonb language plpgsql security definer set search_path = cu, public, extensions as $$
declare g cu.gifts; d jsonb; m text := regexp_replace(coalesce(p_data ->> 'mobile', ''), '[^0-9+]', '', 'g'); begin
  g := cu.gift_by_key(p_key); if g.id is null then raise exception 'This link is not valid. Please use the button in our e-mail.'; end if;
  select * into g from cu.gifts where id = g.id for update;
  if g.status in ('requested', 'confirmed') then return jsonb_build_object('ok', true, 'again', true); end if;
  if g.status <> 'sent' then raise exception 'This gift is closed. Please contact Premium Car Rentals.'; end if;
  if g.expires_on < (now() at time zone 'Asia/Dubai')::date then raise exception 'This gift could be redeemed until %.', to_char(g.expires_on, 'FMDD Month YYYY'); end if;
  if length(regexp_replace(m, '\D', '', 'g')) not between 8 and 15 then raise exception 'Enter your mobile number with the country code.'; end if;
  d := jsonb_build_object('mobile', left(m, 20), 'plate', left(btrim(coalesce(p_data ->> 'plate', '')), 40), 'note', left(btrim(coalesce(p_data ->> 'note', '')), 500));
  update cu.gifts set status = 'requested', requested_at = now(), request = d where id = g.id;
  perform cu.log('customer (link)', 'customer', g.customer_id, g.customer_id, null, 'gift_requested', 'Free rental day requested by the customer: waiting for confirmation', jsonb_build_object('gift_id', g.id));
  return jsonb_build_object('ok', true); end $$;

create or replace function public.cu_gifts(p_token uuid, p_status text default 'requested', p_id bigint default null) returns jsonb language plpgsql security definer set search_path = cu, dw, public, extensions as $$
begin
  perform cu.auth(p_token, 'cu.customers', 'view');
  return coalesce((select jsonb_agg(x order by o desc) from (select coalesce(g.requested_at, g.sent_at) o, to_jsonb(g) - 'key_hashes' || jsonb_build_object('customer', c.name, 'email', c.email, 'c_mobile', coalesce(c.mobile_cc, '') || coalesce(c.mobile_no, ''), 'expired', g.status = 'sent' and g.expires_on < (now() at time zone 'Asia/Dubai')::date,
      'open', coalesce((select jsonb_agg(y order by (y ->> 'open')::boolean desc, y ->> 'to' desc) from (select jsonb_build_object('no', e.contract_no, 'vehicle', concat_ws(' · ', nullif(e.vehicle, ''), case when position(lower(coalesce(e.plate, '')) in lower(coalesce(e.vehicle, ''))) = 0 then e.plate end), 'from', e.pickup_at, 'to', e.dropoff_at, 'open', e.status = 'Open') y
          from cu.ext_contracts e where e.customer_id = g.customer_id order by (e.status = 'Open') desc, e.dropoff_at desc nulls last limit 5) z), '[]'::jsonb)) x
    from cu.gifts g join cu.customers c on c.id = g.customer_id
   where (p_id is not null and g.id = p_id) or (p_id is null and (p_status = 'all' or g.status = p_status)) order by coalesce(g.requested_at, g.sent_at) desc limit 500) q), '[]'::jsonb); end $$;

create or replace function public.cu_gift_count(p_token uuid) returns jsonb language plpgsql security definer set search_path = cu, dw, public, extensions as $$
begin perform cu.auth(p_token, 'cu.customers', 'view'); return (select jsonb_build_object('requested', count(*) filter (where status = 'requested'), 'confirmed', count(*) filter (where status = 'confirmed'), 'declined', count(*) filter (where status = 'declined'), 'sent', count(*) filter (where status = 'sent'), 'latest', max(requested_at) filter (where status = 'requested')) from cu.gifts); end $$;

create or replace function public.cu_gift_decide(p_token uuid, p_id bigint, p_do text, p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path = cu, dw, public, extensions as $$
declare u dw.app_users; g cu.gifts; f timestamp; t timestamp; n timestamp; begin
  u := cu.auth(p_token, 'cu.customers', 'edit'); select * into g from cu.gifts where id = p_id for update; if g.id is null then raise exception 'This free day was not found.'; end if;
  if p_do = 'confirm' then
    if g.status = 'declined' then raise exception 'This request was declined.'; end if;
    begin f := nullif(p_data ->> 'from', '')::timestamp; t := nullif(p_data ->> 'to', '')::timestamp; n := nullif(p_data ->> 'new_to', '')::timestamp; exception when others then raise exception 'One of the dates is not right.'; end;
    if t is null or n is null then raise exception 'Enter the present and the new return date.'; end if;
    if t <= f then raise exception 'The rental must end after it starts.'; end if;
    if n <= t then raise exception 'The new return date must be after the present one.'; end if;
    if n > t + make_interval(days => g.days + 1) then raise exception 'The gift is % day(s). The new return date is later than that.', g.days; end if;
    update cu.gifts set status = 'confirmed', contract_no = left(btrim(coalesce(p_data ->> 'contract', '')), 40), vehicle = left(btrim(coalesce(p_data ->> 'vehicle', '')), 120), rent_from = f, rent_to = t, new_to = n,
      note = left(btrim(coalesce(p_data ->> 'note', '')), 500), decided_by = u.username, decided_at = now(), requested_at = coalesce(requested_at, now()) where id = g.id returning * into g;
    perform cu.log(u.username, 'customer', g.customer_id, g.customer_id, null, 'gift_confirmed', format('Free rental day confirmed: return %s instead of %s%s', to_char(n, 'DD-Mon-YYYY HH24:MI'), to_char(t, 'DD-Mon-YYYY HH24:MI'), case when g.contract_no <> '' then ' · contract ' || g.contract_no else '' end), jsonb_build_object('gift_id', g.id));
  elsif p_do = 'decline' then
    if g.status = 'confirmed' then raise exception 'This free day is already confirmed.'; end if; if btrim(coalesce(p_data ->> 'note', '')) = '' then raise exception 'Enter the reason. Only your team sees it.'; end if;
    update cu.gifts set status = 'declined', note = left(btrim(p_data ->> 'note'), 500), decided_by = u.username, decided_at = now() where id = g.id returning * into g;
    perform cu.log(u.username, 'customer', g.customer_id, g.customer_id, null, 'gift_declined', 'Free rental day declined: ' || g.note, jsonb_build_object('gift_id', g.id));
  else raise exception 'Unknown action.'; end if;
  return to_jsonb(g) - 'key_hashes'; end $$;

-- notifications: a request stays until it is confirmed or declined
create or replace function cu.gift_items(u dw.app_users) returns jsonb language plpgsql stable security definer set search_path = cu, dw, public as $$
begin
  if not dw.can(u, 'cu.customers', 'view') then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(x) from (select jsonb_build_object('key', 'gift:' || g.id, 'kind', 'gift', 'cat', 'customers', 'act', true, 'module', 'Customers Base', 'at', g.requested_at, 'title', 'Free rental day requested',
      'detail', concat_ws(' · ', c.name, nullif(g.request ->> 'mobile', ''), nullif(g.request ->> 'plate', '')), 'url', 'customers/#/free-days/' || g.id) x
    from cu.gifts g join cu.customers c on c.id = g.customer_id where g.status = 'requested' order by g.requested_at desc limit 60) q), '[]'::jsonb); end $$;
revoke all on function cu.gift_items(dw.app_users) from public, anon, authenticated;
do $do$ declare f text := replace(pg_get_functiondef('public.dw_notifications(uuid, timestamptz)'::regprocedure), E'\r', ''); a text := 'items := items || ra.repl_items(u);'; begin
  if position('cu.gift_items' in f) > 0 then return; end if;
  if position(a in f) = 0 then raise exception 'SQL_103: the notifications have another form than expected. Nothing was changed. Please send this message.'; end if;
  execute replace(f, a, a || ' items := items || cu.gift_items(u);'); end $do$;


-- =====================================================================
-- 2 · Rental list: the Caryaati report "Rental Contracts" (All Contracts), to choose customers by their present rental
--     The contracts stay in cu.ext_contracts (rental check). This report has more columns: they go into cu.ext_details.
--     The column "Remarks" is never sent to PRS: people have typed payment card numbers into it.
--   cu_rent_import: contracts are updated by number. An older report never replaces a newer one, a closed contract never opens again,
--                   e-mail, name, mobile and a customer linked by hand are never changed.
-- =====================================================================
create table if not exists cu.ext_details (
  contract_no bigint primary key, caryaati_id bigint, customer_type text, residency text, nationality text, company_name text,
  first_vehicle text, first_plate text, exchanged boolean not null default false,                       -- the car at the start; the present one is in cu.ext_contracts
  daily_rate numeric(12,2), deposit numeric(12,2), waiver boolean, contract_value numeric(14,2), paid numeric(14,2), balance numeric(14,2),
  planned_return timestamp, closed_at timestamp, as_of date not null, import_id bigint, updated_at timestamptz not null default now());
create index if not exists ext_details_import_idx on cu.ext_details (import_id);
alter table cu.ext_details enable row level security;
revoke all on cu.ext_details from public, anon, authenticated;

create or replace function public.cu_rent_import(p_token uuid, p_import bigint, p_file text, p_as_of date, p_rows jsonb, p_finish boolean default false) returns jsonb
language plpgsql security definer set search_path = cu, dw, public, extensions as $$
declare u dw.app_users; imp bigint := p_import; x jsonb; e cu.ext_contracts; m record; no bigint; m9 text; st text; ret timestamp; pick timestamp; cid bigint; kd text; veh text; pl text; cur date;
  n int := 0; nw int := 0; ch int := 0; op int := 0; mt int := 0; old int := 0; d date := least(coalesce(p_as_of, (now() at time zone 'Asia/Dubai')::date), (now() at time zone 'Asia/Dubai')::date); begin
  u := cu.auth(p_token, 'cu.customers', 'import');
  if imp is null then insert into cu.ext_imports (source, file, created_by) values ('caryaati-list', left(p_file, 200), u.username) returning id into imp;
  elsif not exists (select 1 from cu.ext_imports where id = imp and source = 'caryaati-list' and finished_at is null) then raise exception 'This import is closed. Please choose the file again.'; end if;
  for x in select v from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) v loop
    if coalesce(x ->> 'no', '') !~ '^\d{1,15}$' then continue; end if; no := (x ->> 'no')::bigint; n := n + 1;
    select as_of into cur from cu.ext_details where contract_no = no; if cur > d then old := old + 1; continue; end if;
    st := case when x ->> 'status' ilike 'open%' then 'Open' when x ->> 'status' ilike 'clos%' then 'Closed' when x ->> 'status' ilike 'cancel%' then 'Cancelled' else left(x ->> 'status', 40) end;
    pick := nullif(x ->> 'from', '')::timestamp; ret := coalesce(case when st <> 'Open' then nullif(x ->> 'closed', '')::timestamp end, nullif(x ->> 'to', '')::timestamp);
    pl := regexp_replace(coalesce(x ->> 'plate', ''), '\s', '', 'g'); veh := btrim(coalesce(x ->> 'vehicle', '') || ' ' || pl);
    m9 := right(regexp_replace(coalesce(x ->> 'mobile', ''), '\D', '', 'g'), 9); if length(m9) < 9 then m9 := null; end if;
    cid := null; kd := null; if coalesce(x ->> 'cid', '') ~ '^\d{1,15}$' then select c.id into cid from cu.customers c where c.caryaati_id = (x ->> 'cid')::bigint and not c.archived and c.driver_of is null; if cid is not null then kd := 'Caryaati ID'; end if; end if;
    select * into e from cu.ext_contracts where source = 'caryaati' and contract_no = no for update;
    if e.contract_no is null then
      if cid is null then select * into m from cu.ext_match(x ->> 'name', null, m9); cid := m.cid; kd := m.kind; end if;
      insert into cu.ext_contracts (contract_no, customer_name, mobile, mobile9, vehicle, plate, pickup_at, dropoff_at, days, status, rental_type, company_name, customer_id, match_kind, import_id)
      values (no, x ->> 'name', x ->> 'mobile', m9, veh, pl, pick, ret, nullif(x ->> 'days', '')::int, st, x ->> 'type', nullif(x ->> 'company', ''), cid, kd, imp); nw := nw + 1;
    else
      if e.status = 'Closed' and st = 'Open' then st := 'Closed'; ret := e.dropoff_at; end if;                                  -- the other report was newer
      if e.customer_id is not null then cid := e.customer_id; kd := e.match_kind; end if;
      if (e.vehicle, e.plate, e.pickup_at, e.dropoff_at, e.days, e.status, e.rental_type, e.customer_id) is distinct from (coalesce(nullif(veh, ''), e.vehicle), coalesce(nullif(pl, ''), e.plate), coalesce(pick, e.pickup_at), coalesce(ret, e.dropoff_at), coalesce(nullif(x ->> 'days', '')::int, e.days), st, coalesce(nullif(x ->> 'type', ''), e.rental_type), cid) then
        update cu.ext_contracts set vehicle = coalesce(nullif(veh, ''), vehicle), plate = coalesce(nullif(pl, ''), plate), pickup_at = coalesce(pick, pickup_at), dropoff_at = coalesce(ret, dropoff_at), days = coalesce(nullif(x ->> 'days', '')::int, days), status = st,
          rental_type = coalesce(nullif(x ->> 'type', ''), rental_type), customer_id = cid, match_kind = kd, import_id = imp, updated_at = now() where source = 'caryaati' and contract_no = no; ch := ch + 1; end if;
    end if;
    insert into cu.ext_details as t (contract_no, caryaati_id, customer_type, residency, nationality, company_name, first_vehicle, first_plate, exchanged, daily_rate, deposit, waiver, contract_value, paid, balance, planned_return, closed_at, as_of, import_id)
    values (no, case when x ->> 'cid' ~ '^\d{1,15}$' then (x ->> 'cid')::bigint end, x ->> 'ctype', x ->> 'res', x ->> 'nat', nullif(x ->> 'company', ''), x ->> 'vehicle1', regexp_replace(coalesce(x ->> 'plate1', ''), '\s', '', 'g'), coalesce((x ->> 'exchanged')::boolean, false),
      nullif(x ->> 'rate', '')::numeric, nullif(x ->> 'deposit', '')::numeric, x ->> 'waiver' ilike 'y%', nullif(x ->> 'value', '')::numeric, nullif(x ->> 'paid', '')::numeric, nullif(x ->> 'balance', '')::numeric, nullif(x ->> 'to', '')::timestamp, nullif(x ->> 'closed', '')::timestamp, d, imp)
    on conflict (contract_no) do update set caryaati_id = excluded.caryaati_id, customer_type = excluded.customer_type, residency = excluded.residency, nationality = excluded.nationality, company_name = excluded.company_name, first_vehicle = excluded.first_vehicle, first_plate = excluded.first_plate,
      exchanged = excluded.exchanged, daily_rate = excluded.daily_rate, deposit = excluded.deposit, waiver = excluded.waiver, contract_value = excluded.contract_value, paid = excluded.paid, balance = excluded.balance, planned_return = excluded.planned_return, closed_at = excluded.closed_at, as_of = excluded.as_of, import_id = excluded.import_id, updated_at = now();
    if st = 'Open' then op := op + 1; if cid is not null then mt := mt + 1; end if; end if;
  end loop;
  update cu.ext_imports set rows = rows + n, open_rows = open_rows + op, matched = matched + mt, finished_at = case when p_finish then now() end where id = imp;
  if p_finish then perform cu.log(u.username, 'import', imp, null, null, 'caryaati_contracts', format('Caryaati rental list imported: %s (data of %s)', coalesce(p_file, ''), to_char(d, 'DD-Mon-YYYY')), null); end if;
  return jsonb_build_object('import_id', imp, 'rows', n, 'new', nw, 'changed', ch, 'older', old); end $$;

-- the list: every contract of the last report, and what is still open from earlier reports
create or replace function public.cu_rent_list(p_token uuid) returns jsonb language plpgsql security definer set search_path = cu, dw, public, extensions as $$
declare last bigint; begin
  perform cu.auth(p_token, 'cu.customers', 'view'); select max(id) into last from cu.ext_imports where source = 'caryaati-list' and finished_at is not null;
  return jsonb_build_object('import', (select to_jsonb(i) || jsonb_build_object('as_of', (select max(as_of) from cu.ext_details where import_id = i.id)) from cu.ext_imports i where i.id = last),
    'check', (select max(created_at) from cu.ext_imports where source = 'caryaati'),
    'rows', coalesce((with l as (select e.*, d.caryaati_id, d.customer_type, d.residency, d.nationality, d.company_name dcomp, d.first_vehicle, d.first_plate, d.exchanged, d.daily_rate, d.deposit, d.waiver, d.contract_value, d.paid, d.balance dbal, d.import_id dimp,
          coalesce(e.customer_id, (select c.id from cu.customers c where c.caryaati_id = d.caryaati_id and not c.archived and c.driver_of is null)) cid
        from cu.ext_contracts e left join cu.ext_details d on d.contract_no = e.contract_no where e.source = 'caryaati' and (d.import_id = last or e.status = 'Open')),
      h as (select e.customer_id, count(*) n, sum(greatest(0, extract(epoch from (coalesce(e.dropoff_at, e.pickup_at) - e.pickup_at)) / 86400))::int days, min(e.pickup_at) first_at from cu.ext_contracts e where e.status in ('Open', 'Closed') and e.customer_id in (select l.cid from l) group by 1),
      g as (select distinct on (customer_id) customer_id, status, sent_at from cu.gifts order by customer_id, id desc),
      s as (select distinct on (customer_id) customer_id, created_at, template from cu.messages where customer_id in (select l.cid from l) order by customer_id, id desc)
      select jsonb_agg(jsonb_build_object('no', l.contract_no, 'name', l.customer_name, 'mobile', l.mobile, 'email', l.email, 'cid', l.cid, 'match', l.match_kind, 'vehicle', l.vehicle, 'plate', l.plate, 'from', l.pickup_at, 'to', l.dropoff_at, 'days', l.days, 'status', l.status, 'type', l.rental_type,
          'company', coalesce(l.dcomp, l.company_name), 'ctype', l.customer_type, 'res', l.residency, 'nat', l.nationality, 'old_car', case when l.exchanged and l.first_plate is distinct from l.plate then concat_ws(' · ', nullif(l.first_vehicle, ''), nullif(l.first_plate, '')) end,
          'rate', l.daily_rate, 'deposit', l.deposit, 'waiver', l.waiver, 'value', l.contract_value, 'paid', l.paid, 'balance', l.dbal, 'cur', last is null or l.dimp is not distinct from last,
          'n', h.n, 'total', h.days, 'first', h.first_at, 'gift', g.status, 'gift_at', g.sent_at, 'msg_at', s.created_at, 'msg', s.template) order by l.dropoff_at, l.contract_no)
        from l left join h on h.customer_id = l.cid left join g on g.customer_id = l.cid left join s on s.customer_id = l.cid), '[]'::jsonb)); end $$;

do $$ declare f text; begin foreach f in array array['public.cu_gift_link(uuid, bigint, text, date, int)', 'public.pub_gift_get(text)', 'public.pub_gift_redeem(text, jsonb)', 'public.cu_gifts(uuid, text, bigint)', 'public.cu_gift_count(uuid)', 'public.cu_gift_decide(uuid, bigint, text, jsonb)',
  'public.cu_rent_import(uuid, bigint, text, date, jsonb, boolean)', 'public.cu_rent_list(uuid)'] loop
  execute format('revoke all on function %s from public', f); execute format('grant execute on function %s to anon, authenticated', f); end loop; end $$;
commit;
notify pgrst, 'reload schema';
select 'SQL_103 is done' as result;
