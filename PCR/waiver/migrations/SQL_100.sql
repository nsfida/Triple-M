-- =====================================================================
-- SQL_100 — PRS v137 · Replacement cars · Website booking: charges, times, documents, save for later
-- Run after SQL_099. It can be run again. It deletes no record of PRS and changes no price, reservation, rental, customer or vehicle.
--
-- 1. Replacement cars (Tools Box): a reservation can be marked as "replacement car", with the car (a model, or one certain car) the
--    customer is waiting for. The list shows which contracts drive a replacement car and whether the wanted car is available now;
--    the notifications of PRS tell it. When the rental is exchanged to the wanted car, the entry is done by itself.
-- 2. Website: collection charges (Dubai 75, Dubai airport 110, Sharjah 150, other emirates 200, + VAT; Website → Prices), full insurance on
--    request while it has no price, return up to 2 hours later without an extra day, valid documents of the customer are used and only
--    confirmed, bookings can be saved for 14 days (then they are removed by themselves), bookings for the same day (1 hour ahead).
-- =====================================================================

begin;

/* changes one place of an existing function: from its present definition, only when the place is there, once */
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_mark text default null) returns void language plpgsql as $$
declare f text := replace(pg_get_functiondef(p_fn), E'\r', ''); begin
  if position(coalesce(p_mark, p_to) in f) > 0 then return; end if;
  if position(p_from in f) = 0 then raise exception 'SQL_100: % has another form than expected near "%". Nothing was changed. Please send this message.', p_fn, left(p_from, 80); end if;
  execute replace(f, p_from, p_to); end $$;

-- =====================================================================
-- 1. Replacement cars
-- =====================================================================
create table if not exists ra.replacements (
  id bigint generated always as identity primary key,
  reservation_id bigint references ra.reservations(id), agreement_id bigint references ra.agreements(id), customer_id bigint,
  want_vehicle_id bigint, want_make text not null default '', want_model text not null default '', want_year int, want_label text not null default '',
  status text not null default 'waiting' check (status in ('waiting', 'done', 'ended', 'cancelled')),
  given_vehicle_id bigint, given jsonb not null default '{}'::jsonb,
  note text not null default '', follow_on date,
  done_how text, done_at timestamptz, done_by text, done_vehicle jsonb,
  created_at timestamptz not null default now(), created_by text, updated_at timestamptz not null default now(), updated_by text);
create index if not exists ra_repl_wait on ra.replacements (status) where status = 'waiting';
create index if not exists ra_repl_res on ra.replacements (reservation_id); create index if not exists ra_repl_agr on ra.replacements (agreement_id);
alter table ra.replacements enable row level security; revoke all on ra.replacements from public, anon, authenticated;

-- access: a section of the Tools Box of its own; whoever works with rentals gets it once, an administrator can change it
select pg_temp.patch('dw.perm_catalog()', '"tb.quote":         ["view"]', '"tb.replacement":   ["view","edit"],
    "tb.quote":         ["view"]', '"tb.replacement"');
create or replace function tb.start_perms(p jsonb) returns jsonb language sql immutable set search_path to 'tb', 'public' as $$
  select '{"tb.nrm":["view","add","edit"],"tb.quote":["view"],"tb.parking":["view"],"tb.link":["view"],"tb.pdf":["view"]}'::jsonb
      || case when coalesce(p -> 'ra.agreements', '[]'::jsonb) ? 'edit' then '{"tb.returning":["view","edit","export"],"tb.replacement":["view","edit"]}'::jsonb
              when coalesce(p -> 'ra.agreements', '[]'::jsonb) ? 'view' then '{"tb.returning":["view","export"],"tb.replacement":["view"]}'::jsonb else '{}'::jsonb end $$;
do $$ begin
  if not exists (select 1 from tb.settings where key = 'replacement_added') then
    update dw.app_users set perms = perms || jsonb_build_object('tb.replacement', case when perms -> 'ra.agreements' ? 'edit' then '["view","edit"]'::jsonb else '["view"]'::jsonb end)
     where perms is not null and jsonb_typeof(perms) = 'object' and role <> 'admin' and not perms ? 'tb.replacement' and coalesce(perms -> 'ra.agreements', '[]'::jsonb) ? 'view';
    insert into tb.settings(key, value) values ('replacement_added', jsonb_build_object('at', now()));
  end if; end $$;
select pg_temp.patch('tb.need_tool(uuid,text,text)', 'when ''tb.quote'' then ''Quotation''', 'when ''tb.replacement'' then ''Replacement Cars'' when ''tb.quote'' then ''Quotation''', 'Replacement Cars');

create or replace function ra.car_name(v jsonb) returns text language sql immutable as $$ select btrim(concat_ws(' ', v ->> 'make', v ->> 'model', v ->> 'model_year')) $$;
/* is this car what the customer is waiting for? */
create or replace function ra.repl_match(r ra.replacements, v vc.vehicles) returns boolean language sql stable security definer set search_path to 'ra', 'web', 'vc' as $$
  select case when r.want_vehicle_id is not null then v.id = r.want_vehicle_id else web.mkey(v.make, v.model) = web.mkey(r.want_make, r.want_model) and (r.want_year is null or v.model_year = r.want_year) end $$;
/* the wanted cars that can be handed over now: available, with a Salik tag, not at a workshop, not booked until the end of this contract */
create or replace function ra.repl_free(r ra.replacements) returns jsonb language sql stable security definer set search_path to 'ra', 'vc', 'web', 'public' as $$
  with p as (select (now() at time zone 'Asia/Dubai')::timestamp n, greatest(coalesce((select close_at from ra.agreements where id = r.agreement_id), (select close_at from ra.reservations where id = r.reservation_id)), (now() at time zone 'Asia/Dubai')::timestamp + interval '1 day') t)
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'plate', btrim(concat_ws(' ', x.plate_code, x.plate_no)), 'name', btrim(concat_ws(' ', x.make, x.model, x.model_year)), 'color', x.color, 'since', x.status_since) order by x.status_since, x.id), '[]'::jsonb)
    from (select v.* from vc.vehicles v, p where v.status = 'available' and nullif(btrim(v.salik_tag_id), '') is not null and ra.repl_match(r, v) and vc.wo_hold(v.id) is null
      and not exists (select 1 from jsonb_array_elements(ra.conflicts(v.id, p.n, p.t, r.reservation_id, r.agreement_id)) c where (c ->> 'block')::boolean) order by v.status_since, v.id limit 12) x $$;

create or replace function ra.repl_json(r ra.replacements) returns jsonb language sql stable security definer set search_path to 'ra', 'cu', 'vc', 'public' as $$
  select jsonb_build_object('id', r.id, 'status', r.status, 'want', jsonb_build_object('label', r.want_label, 'make', r.want_make, 'model', r.want_model, 'year', r.want_year, 'vehicle_id', r.want_vehicle_id,
      'plate', (select btrim(concat_ws(' ', plate_code, plate_no)) from vc.vehicles where id = r.want_vehicle_id), 'state', (select status from vc.vehicles where id = r.want_vehicle_id)),
    'kind', case when a.id is not null then 'agreement' else 'reservation' end, 'ref_id', coalesce(a.id, s.id), 'no', coalesce(a.agreement_no, s.contract_no, s.res_no), 'ref_status', coalesce(a.status, s.status), 'open_at', coalesce(a.open_at, s.open_at), 'close_at', coalesce(a.close_at, s.close_at),
    'customer', jsonb_build_object('id', r.customer_id, 'name', coalesce(a.customer, s.customer) ->> 'name', 'mobile', coalesce(a.customer, s.customer) ->> 'mobile', 'whatsapp', coalesce(a.customer, s.customer) ->> 'whatsapp', 'email', coalesce(a.customer, s.customer) ->> 'email'),
    'car', jsonb_build_object('id', coalesce(a.vehicle_id, s.vehicle_id), 'plate', coalesce(a.vehicle, s.vehicle) ->> 'plate', 'name', ra.car_name(coalesce(a.vehicle, s.vehicle))), 'given', r.given,
    'free', case when r.status = 'waiting' then ra.repl_free(r) else '[]'::jsonb end, 'note', r.note, 'follow_on', r.follow_on, 'created_at', r.created_at, 'created_by', r.created_by,
    'done', case when r.status <> 'waiting' then jsonb_build_object('how', r.done_how, 'at', r.done_at, 'by', r.done_by, 'car', r.done_vehicle) end,
    'msgs', (select count(*) from ra.messages m where m.template like 'repl_%' and (m.agreement_id = r.agreement_id or m.reservation_id = r.reservation_id) and m.created_at >= r.created_at - interval '1 minute'),
    'last', (select jsonb_build_object('at', m.created_at, 'channel', m.channel, 'template', m.template, 'by', m.created_by) from ra.messages m where m.template like 'repl_%' and (m.agreement_id = r.agreement_id or m.reservation_id = r.reservation_id) and m.created_at >= r.created_at - interval '1 minute' order by m.id desc limit 1))
    from (select 1) z left join ra.agreements a on a.id = r.agreement_id left join ra.reservations s on s.id = r.reservation_id $$;

create or replace function public.ra_repl_list(p_token uuid) returns jsonb language plpgsql security definer set search_path to 'ra', 'tb', 'dw', 'public' as $$ begin
  perform tb.need_tool(p_token, 'tb.replacement');
  return coalesce((select jsonb_agg(ra.repl_json(x) order by (x.status = 'waiting') desc, coalesce(x.done_at, x.created_at) desc) from (select * from ra.replacements where status <> 'cancelled' order by (status = 'waiting') desc, id desc limit 600) y join ra.replacements x on x.id = y.id), '[]'::jsonb); end $$;

/* the entry of one reservation / rental (for the forms) */
create or replace function public.ra_repl_get(p_token uuid, p_kind text, p_id bigint) returns jsonb language plpgsql security definer set search_path to 'ra', 'dw', 'public' as $$
declare r ra.replacements; begin
  perform ra.need(p_token, case when p_kind = 'agreement' then 'ra.agreements' else 'ra.reservations' end, 'view');
  select * into r from ra.replacements w where w.status in ('waiting', 'done') and case when p_kind = 'agreement' then w.agreement_id = p_id else w.reservation_id = p_id end order by (w.status = 'waiting') desc, w.id desc limit 1;
  return case when r.id is null then null else ra.repl_json(r) end; end $$;

/* what can be wanted: models (any year or one year) with the number of cars free now, and single cars by plate */
create or replace function public.ra_repl_find(p_token uuid, p_q text) returns jsonb language plpgsql security definer set search_path to 'ra', 'vc', 'web', 'dw', 'public' as $$
declare q text := lower(btrim(regexp_replace(coalesce(p_q, ''), '\s+', ' ', 'g'))); k text := regexp_replace(lower(coalesce(p_q, '')), '[^a-z0-9]', '', 'g'); begin
  perform ra.need(p_token, 'ra.reservations', 'view'); if length(k) < 2 then return '{"models":[],"cars":[]}'::jsonb; end if;
  return jsonb_build_object('models', coalesce((select jsonb_agg(m) from (
      select jsonb_build_object('make', min(v.make), 'model', min(v.model), 'year', case when grouping(v.model_year) = 1 then null else v.model_year end, 'label', btrim(concat_ws(' ', min(v.make), min(v.model), case when grouping(v.model_year) = 0 then v.model_year end)), 'total', count(*), 'free', count(*) filter (where v.status = 'available')) m
        from vc.vehicles v where v.status not in ('sold', 'stolen', 'total_loss', 'inactive') and btrim(coalesce(v.model, '')) <> ''
         and not exists (select 1 from unnest(string_to_array(q, ' ')) w where position(w in lower(concat_ws(' ', v.make, v.model, v.model_year))) = 0 and position(regexp_replace(w, '[^a-z0-9]', '', 'g') in regexp_replace(lower(concat(v.make, v.model, v.model_year)), '[^a-z0-9]', '', 'g')) = 0)
       group by grouping sets ((web.mkey(v.make, v.model)), (web.mkey(v.make, v.model), v.model_year)) having grouping(v.model_year) = 0 and v.model_year is not null or grouping(v.model_year) = 1
       order by web.mkey(min(v.make), min(v.model)), grouping(v.model_year) desc, v.model_year desc limit 24) y), '[]'::jsonb),
    'cars', coalesce((select jsonb_agg(c) from (select jsonb_build_object('id', v.id, 'plate', btrim(concat_ws(' ', v.plate_code, v.plate_no)), 'label', btrim(concat_ws(' ', v.make, v.model, v.model_year)), 'status', v.status) c from vc.vehicles v
       where v.status not in ('sold', 'stolen', 'total_loss', 'inactive') and k ~ '\d' and regexp_replace(lower(concat(v.plate_code, v.plate_no)), '[^a-z0-9]', '', 'g') like '%' || k || '%' order by length(v.plate_no), v.plate_no limit 8) z), '[]'::jsonb)); end $$;

/* sets, changes or takes away the entry of a reservation or an open rental */
create or replace function public.ra_repl_set(p_token uuid, p_kind text, p_id bigint, p_data jsonb) returns jsonb language plpgsql security definer set search_path to 'ra', 'vc', 'tb', 'dw', 'public' as $$
declare u dw.app_users; d jsonb := coalesce(p_data, '{}'); s ra.reservations; a ra.agreements; r ra.replacements; v vc.vehicles; lb text; begin
  if p_kind = 'agreement' then u := ra.need(p_token, 'ra.agreements', 'edit'); select * into a from ra.agreements where id = p_id; if a.id is null then raise exception 'Rental not found.'; end if; select * into s from ra.reservations where id = a.reservation_id;
  else begin u := ra.need(p_token, 'ra.reservations', 'edit'); exception when others then u := ra.need(p_token, 'ra.reservations', 'add'); end; select * into s from ra.reservations where id = p_id; if s.id is null then raise exception 'Reservation not found.'; end if; select * into a from ra.agreements where id = s.agreement_id; end if;
  select * into r from ra.replacements w where w.status = 'waiting' and (w.reservation_id = s.id or w.agreement_id = a.id) order by id desc limit 1 for update;
  if not coalesce((d ->> 'on')::boolean, true) then
    if r.id is not null then update ra.replacements set status = 'cancelled', done_how = 'off', done_at = now(), done_by = u.username, updated_at = now(), updated_by = u.username where id = r.id;
      perform ra.log(p_kind, p_id, 'replacement', 'No longer a replacement car (waiting for ' || r.want_label || ')', null); end if; return null; end if;
  if nullif(d ->> 'vehicle_id', '') is not null then select * into v from vc.vehicles where id = (d ->> 'vehicle_id')::bigint; if v.id is null then raise exception 'The car was not found in the Vehicles Center.'; end if;
    if v.id = coalesce(a.vehicle_id, s.vehicle_id) then raise exception 'This is the car the customer gets now. Choose the car it replaces.'; end if;
    lb := btrim(concat_ws(' ', v.make, v.model, v.model_year)); d := d || jsonb_build_object('make', v.make, 'model', v.model, 'year', v.model_year);
  else lb := btrim(concat_ws(' ', d ->> 'make', d ->> 'model', d ->> 'year')); if btrim(coalesce(d ->> 'model', '')) = '' then raise exception 'Choose the car that this car replaces.'; end if; end if;
  if r.id is null then
    insert into ra.replacements (reservation_id, agreement_id, customer_id, want_vehicle_id, want_make, want_model, want_year, want_label, given_vehicle_id, given, note, created_by, updated_by)
    values (s.id, a.id, coalesce(a.customer_id, s.customer_id), v.id, coalesce(d ->> 'make', ''), d ->> 'model', nullif(d ->> 'year', '')::int, lb, coalesce(a.vehicle_id, s.vehicle_id), jsonb_build_object('plate', coalesce(a.vehicle, s.vehicle) ->> 'plate', 'name', ra.car_name(coalesce(a.vehicle, s.vehicle))), left(coalesce(d ->> 'note', ''), 500), u.username, u.username) returning * into r;
    perform ra.log(p_kind, p_id, 'replacement', format('Replacement car %s, the customer waits for %s', r.given ->> 'plate', lb), null);
  else
    if (r.want_label, r.want_vehicle_id) is distinct from (lb, v.id) then perform ra.log(p_kind, p_id, 'replacement', format('Waiting for %s (before: %s)', lb, r.want_label), null); end if;
    update ra.replacements set want_vehicle_id = v.id, want_make = coalesce(d ->> 'make', ''), want_model = d ->> 'model', want_year = nullif(d ->> 'year', '')::int, want_label = lb, note = case when d ? 'note' then left(coalesce(d ->> 'note', ''), 500) else note end, customer_id = coalesce(a.customer_id, s.customer_id),
      given_vehicle_id = case when a.id is null then s.vehicle_id else given_vehicle_id end, given = case when a.id is null then jsonb_build_object('plate', s.vehicle ->> 'plate', 'name', ra.car_name(s.vehicle)) else given end, updated_at = now(), updated_by = u.username where id = r.id returning * into r;
  end if;
  return ra.repl_json(r); end $$;

/* done by hand, back to the waiting list, note and follow-up date */
create or replace function public.ra_repl_do(p_token uuid, p_id bigint, p_do text, p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path to 'ra', 'tb', 'dw', 'public' as $$
declare u dw.app_users := tb.need_tool(p_token, 'tb.replacement', 'edit'); r ra.replacements; d jsonb := coalesce(p_data, '{}'); k text; begin
  select * into r from ra.replacements where id = p_id for update; if r.id is null then raise exception 'This entry was not found.'; end if; k := case when r.agreement_id is not null then 'agreement' else 'reservation' end;
  if p_do = 'done' then
    if r.status = 'waiting' then update ra.replacements set status = 'done', done_how = 'manual', done_at = now(), done_by = u.username, done_vehicle = (select jsonb_build_object('plate', a.vehicle ->> 'plate', 'name', ra.car_name(a.vehicle)) from ra.agreements a where a.id = r.agreement_id), follow_on = null, updated_at = now(), updated_by = u.username where id = r.id returning * into r;
      perform ra.log(k, coalesce(r.agreement_id, r.reservation_id), 'replacement', 'Replacement car marked as done (' || r.want_label || ')', null); end if;
  elsif p_do = 'reopen' then
    if r.status in ('done', 'ended') then if r.agreement_id is not null and (select status from ra.agreements where id = r.agreement_id) <> 'open' then raise exception 'The rental is closed. It can not go back to the waiting list.'; end if;
      if exists (select 1 from ra.replacements w where w.status = 'waiting' and w.id <> r.id and (w.agreement_id = r.agreement_id or w.reservation_id = r.reservation_id)) then raise exception 'This contract is already on the waiting list.'; end if;
      update ra.replacements set status = 'waiting', done_how = null, done_at = null, done_by = null, done_vehicle = null, updated_at = now(), updated_by = u.username where id = r.id returning * into r; end if;
  elsif p_do = 'save' then update ra.replacements set note = case when d ? 'note' then left(coalesce(d ->> 'note', ''), 500) else note end, follow_on = case when d ? 'follow_on' then nullif(d ->> 'follow_on', '')::date else follow_on end, updated_at = now(), updated_by = u.username where id = r.id returning * into r;
  else raise exception 'Unknown action.'; end if;
  return ra.repl_json(r); end $$;

/* open rentals and reservations that can be put on the list by hand */
create or replace function public.ra_repl_contracts(p_token uuid, p_q text) returns jsonb language plpgsql security definer set search_path to 'ra', 'tb', 'dw', 'public' as $$
declare q text := '%' || lower(btrim(coalesce(p_q, ''))) || '%'; k text := '%' || regexp_replace(lower(coalesce(p_q, '')), '[^a-z0-9]', '', 'g') || '%'; begin
  perform tb.need_tool(p_token, 'tb.replacement', 'edit'); if length(btrim(coalesce(p_q, ''))) < 2 then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(x) from (select jsonb_build_object('kind', 'agreement', 'id', a.id, 'no', a.agreement_no, 'customer', a.customer ->> 'name', 'plate', a.vehicle ->> 'plate', 'car', ra.car_name(a.vehicle), 'close_at', a.close_at,
      'on', exists (select 1 from ra.replacements w where w.agreement_id = a.id and w.status = 'waiting')) x from ra.agreements a
     where a.status = 'open' and (lower(a.customer ->> 'name') like q or lower(a.agreement_no) like q or regexp_replace(lower(a.vehicle ->> 'plate'), '[^a-z0-9]', '', 'g') like k) order by a.id desc limit 12) z), '[]'::jsonb); end $$;

/* the entry follows its reservation and rental */
create or replace function ra.repl_on_reservation() returns trigger language plpgsql security definer set search_path to 'ra', 'public' as $$ begin
  if new.agreement_id is distinct from old.agreement_id then
    if new.agreement_id is not null then update ra.replacements set agreement_id = new.agreement_id, updated_at = now() where reservation_id = new.id and status = 'waiting';
    else update ra.replacements set agreement_id = null, status = 'waiting', done_how = null, done_at = null, done_by = null, done_vehicle = null, updated_at = now() where reservation_id = new.id and agreement_id = old.agreement_id and (status = 'waiting' or status = 'ended'); end if; end if;
  if new.status in ('cancelled', 'no_show') and old.status is distinct from new.status then update ra.replacements set status = 'cancelled', done_how = 'cancelled', done_at = now(), done_by = new.updated_by, updated_at = now() where reservation_id = new.id and status = 'waiting'; end if;
  if new.customer_id is distinct from old.customer_id then update ra.replacements set customer_id = new.customer_id where reservation_id = new.id and status = 'waiting'; end if;
  return null; end $$;
drop trigger if exists zz_repl on ra.reservations; create trigger zz_repl after update on ra.reservations for each row execute function ra.repl_on_reservation();
create or replace function ra.repl_on_agreement() returns trigger language plpgsql security definer set search_path to 'ra', 'vc', 'public' as $$
declare r ra.replacements; v vc.vehicles; begin
  if new.vehicle_id is distinct from old.vehicle_id then
    select * into v from vc.vehicles where id = new.vehicle_id;
    for r in select * from ra.replacements where agreement_id = new.id and status = 'waiting' loop
      if ra.repl_match(r, v) then update ra.replacements set status = 'done', done_how = 'exchange', done_at = now(), done_by = new.updated_by, done_vehicle = jsonb_build_object('plate', new.vehicle ->> 'plate', 'name', ra.car_name(new.vehicle)), follow_on = null, updated_at = now() where id = r.id;
        perform ra.log('agreement', new.id, 'replacement', format('The customer has the %s now (%s): replacement car done', r.want_label, new.vehicle ->> 'plate'), null); end if; end loop; end if;
  if new.status in ('closed', 'cancelled') and old.status = 'open' then update ra.replacements set status = 'ended', done_how = new.status, done_at = now(), done_by = new.updated_by, follow_on = null, updated_at = now() where agreement_id = new.id and status = 'waiting'; end if;
  return null; end $$;
drop trigger if exists zz_repl on ra.agreements; create trigger zz_repl after update of vehicle_id, status on ra.agreements for each row execute function ra.repl_on_agreement();

/* notifications: the wanted car is available; a follow-up is due */
create or replace function ra.repl_items(u dw.app_users) returns jsonb language plpgsql stable security definer set search_path to 'ra', 'dw', 'public' as $$
declare r ra.replacements; f jsonb; o jsonb := '[]'; who text; begin
  if not dw.can(u, 'tb.replacement', 'view') then return o; end if;
  for r in select * from ra.replacements where status = 'waiting' order by id desc limit 80 loop
    f := ra.repl_free(r) -> 0; select concat_ws(' · ', coalesce(a.customer, s.customer) ->> 'name', coalesce(a.agreement_no, s.contract_no, s.res_no)) into who from (select 1) z left join ra.agreements a on a.id = r.agreement_id left join ra.reservations s on s.id = r.reservation_id;
    if f is not null then o := o || jsonb_build_object('key', 'repl:' || r.id || ':' || (f ->> 'id'), 'kind', 'repl', 'cat', 'rentals', 'act', true, 'module', 'Replacement Cars', 'at', greatest((f ->> 'since')::timestamptz, r.created_at), 'title', 'Replacement car available: ' || r.want_label, 'detail', concat_ws(' · ', who, f ->> 'plate'), 'url', 'tools/#/replacement/' || r.id); end if;
    if r.follow_on <= (now() at time zone 'Asia/Dubai')::date then o := o || jsonb_build_object('key', 'replf:' || r.id || ':' || r.follow_on, 'kind', 'repl', 'cat', 'rentals', 'act', true, 'module', 'Replacement Cars', 'at', r.follow_on::timestamp at time zone 'Asia/Dubai', 'title', 'Follow up: replacement car', 'detail', concat_ws(' · ', who, 'waits for ' || r.want_label), 'url', 'tools/#/replacement/' || r.id); end if;
  end loop; return o; end $$;
select pg_temp.patch('public.dw_notifications(uuid,timestamptz)', 'items := items || web.hub_items(u);', 'items := items || ra.repl_items(u); items := items || web.hub_items(u);', 'ra.repl_items(u)');
select pg_temp.patch('public.dw_notifications(uuid,timestamptz)', '''view'') then array[''pick''] end', '''view'') then array[''pick''] end || case when dw.can(u, ''tb.replacement'', ''view'') then array[''repl'', ''replf''] end', 'array[''repl''');

-- =====================================================================
-- 2. Website
-- =====================================================================
-- settings: only what is still missing is added; a price that was set stays
update web.settings set value = value || '{"collection_rules": {"on": true, "vat": true, "dubai": 75, "airport": 110, "sharjah": 150, "other": 200}}'::jsonb where key = 'pricing' and not value ? 'collection_rules';
update web.settings set draft = draft || '{"collection_rules": {"on": true, "vat": true, "dubai": 75, "airport": 110, "sharjah": 150, "other": 200}}'::jsonb where key = 'pricing' and draft is not null and jsonb_typeof(draft) = 'object' and not draft ? 'collection_rules';
update web.settings set value = value || '{"grace": 2, "keep_days": 14}'::jsonb where key = 'booking' and not value ? 'grace';
update web.settings set draft = draft || '{"grace": 2, "keep_days": 14}'::jsonb where key = 'booking' and draft is not null and jsonb_typeof(draft) = 'object' and not draft ? 'grace';
update web.settings set value = jsonb_set(value, '{notice}', '1') where key = 'hours' and value ->> 'notice' = '4' and not exists (select 1 from web.settings where key = 'sql_100');   -- bookings for today
update web.settings set draft = jsonb_set(draft, '{notice}', '1') where key = 'hours' and draft ->> 'notice' = '4' and not exists (select 1 from web.settings where key = 'sql_100');
insert into web.settings (key, value) values ('sql_100', jsonb_build_object('at', now())) on conflict do nothing;

alter table web.bookings add column if not exists saved_at timestamptz; alter table web.bookings add column if not exists saved_until timestamptz;
create index if not exists web_book_saved on web.bookings (saved_until) where status = 'draft' and saved_until is not null;

/* where the car is collected, as one word for the price: office · collection (place not known yet) · collection:dubai · collection:airport … */
create or replace function web.coll_key(c jsonb) returns text language sql immutable as $$
  select case when c ->> 'type' = 'office' then 'office' when nullif(c ->> 'emirate', '') is null then 'collection'
    when c ->> 'emirate' = 'dubai' and (c ->> 'airport' = 'true' or c ->> 'address' ~* '\mairport\M(?!\s*(road|rd|street|st)\M)|\mterminal\s*[123]\M|(?<!شارع ال)(?<!طريق ال)مطار') then 'collection:airport' else 'collection:' || (c ->> 'emirate') end $$;
create or replace function web.collection_fee(p text) returns jsonb language plpgsql stable security definer set search_path to 'web' as $$
declare r jsonb := web.cfg('pricing') -> 'collection_rules'; k text := split_part(p, ':', 2); fee numeric; begin
  if split_part(coalesce(p, ''), ':', 1) <> 'collection' or r is null or not coalesce((r ->> 'on')::boolean, false) then return null; end if;
  if k = '' then return jsonb_build_object('ask', true); end if;
  fee := greatest(coalesce((r ->> case k when 'dubai' then 'dubai' when 'airport' then 'airport' when 'sharjah' then 'sharjah' else 'other' end)::numeric, 0), 0);
  return jsonb_build_object('fee', fee, 'emirate', case k when 'airport' then 'dubai' else k end, 'airport', k = 'airport', 'vat', coalesce((r ->> 'vat')::boolean, true)); end $$;
/* full insurance without a price: the customer can ask for it, the team agrees the price. Switched off completely with "hide" */
create or replace function web.cdw_ask() returns jsonb language sql stable security definer set search_path to 'web' as $$ select case when web.cfg('pricing') -> 'cdw' ->> 'hide' = 'true' then null else '{"ask": true}'::jsonb end $$;

select pg_temp.patch('web.quote(web.groups,timestamp,timestamp,text,text,text,bigint,text[],text,boolean)', 'dv jsonb; cd jsonb;', 'dv jsonb; cd jsonb; cv jsonb; hrs numeric; gr numeric := coalesce((web.cfg(''booking'') ->> ''grace'')::numeric, 2); late numeric := 0;', 'cv jsonb;');
select pg_temp.patch('web.quote(web.groups,timestamp,timestamp,text,text,text,bigint,text[],text,boolean)', '  days := (ra.calc(p_from, p_to, ''day'', 1) ->> ''days'')::int;', '  -- brought back a little later than the delivery time: no extra day
  hrs := extract(epoch from (p_to - p_from)) / 3600; late := mod(hrs, 24); if hrs > 24 and late > 0 and late <= gr then p_to := p_from + make_interval(days => floor(hrs / 24)::int); end if;
  days := (ra.calc(p_from, p_to, ''day'', 1) ->> ''days'')::int;', 'no extra day');
select pg_temp.patch('web.quote(web.groups,timestamp,timestamp,text,text,text,bigint,text[],text,boolean)', 'cd := web.cdw_fee(g, days); if cd is not null then cd := cd || jsonb_build_object(''on'', coalesce(p_cdw, false)); if p_cdw then', 'cd := coalesce(web.cdw_fee(g, days), web.cdw_ask()); if cd is not null then cd := cd || jsonb_build_object(''on'', coalesce(p_cdw, false)); if p_cdw and not cd ? ''ask'' then', 'web.cdw_ask()');
select pg_temp.patch('web.quote(web.groups,timestamp,timestamp,text,text,text,bigint,text[],text,boolean)', '  if p_collection = ''collection'' and coalesce((c ->> ''collection'')::numeric, 0) > 0 then', '  cv := web.collection_fee(p_collection); if cv ? ''fee'' then lines := lines || jsonb_strip_nulls(jsonb_build_object(''k'', ''collection'', ''amount'', cv -> ''fee'', ''emirate'', cv -> ''emirate'', ''airport'', cv -> ''airport'', ''vat'', cv -> ''vat'')); end if;
  if cv is null and p_collection like ''collection%'' and coalesce((c ->> ''collection'')::numeric, 0) > 0 then', 'web.collection_fee(p_collection)');
select pg_temp.patch('web.quote(web.groups,timestamp,timestamp,text,text,text,bigint,text[],text,boolean)', '''delivery'', dv, ''cdw'', cd,', '''delivery'', dv, ''collection'', cv, ''cdw'', cd, ''charge_to'', p_to, ''late'', round(late, 2), ''grace'', gr,', '''charge_to''');

select pg_temp.patch('public.web_quote(jsonb)', 'case when d -> ''collection'' ->> ''type'' = ''office'' then ''office'' else ''collection'' end', 'web.coll_key(coalesce(d -> ''collection'', ''{}''::jsonb))', 'web.coll_key(');
select pg_temp.patch('web.requote(web.bookings,ra.reservations,timestamp,timestamp,jsonb)', 'b.collection ->> ''type''', 'case when b.submitted_at < (select (value ->> ''at'')::timestamptz from web.settings where key = ''sql_100'') then ''office'' else web.coll_key(b.collection) end', 'sql_100');   -- booked before this update: the collection stays free

-- the draft: a saved booking is opened by its number; the address of the customer; the airport; the collection charge
select pg_temp.patch('public.web_draft(text,jsonb)', 'select * into b from web.bookings where account_id = a.id and status = ''draft'' order by id desc limit 1 for update;', 'select * into b from web.bookings where account_id = a.id and status = ''draft'' and case when d ->> ''booking'' ~ ''^\d{1,15}$'' then id = (d ->> ''booking'')::bigint and (saved_until is null or saved_until > now()) else saved_until is null end order by id desc limit 1 for update;', 'd ->> ''booking''');
select pg_temp.patch('public.web_draft(text,jsonb)', 'cl := pl - ''note'' || ''{"type":"collection","same":false}'';', 'cl := pl - ''note'' || ''{"type":"collection","same":false}'' || case when cl ->> ''airport'' = ''true'' and pl ->> ''emirate'' = ''dubai'' then ''{"airport":true}''::jsonb else ''{}''::jsonb end;', '"airport":true');
select pg_temp.patch('public.web_draft(text,jsonb)', 'dl ->> ''type'', cl ->> ''type'', a.id, svc,', 'dl ->> ''type'', web.coll_key(cl), a.id, svc,', 'web.coll_key(cl)');
select pg_temp.patch('public.web_draft(text,jsonb)', '  -- documents: a request of the Customers Base holds the files;', '  if length(btrim(coalesce(a.address ->> ''line'', ''''))) < 4 and b.delivery ->> ''type'' = ''delivery'' then      -- no address in the profile yet: this one is kept
    update web.accounts set address = jsonb_build_object(''line'', left(concat_ws('', '', b.delivery ->> ''address'', case when cardinality(web.emirates_in(b.delivery ->> ''address'')) = 0 then web.emirate_name(b.delivery ->> ''emirate'') end), 250)), updated_at = now() where id = a.id returning * into a;
    update cu.customers set address = a.address ->> ''line'', updated_at = now(), updated_by = ''website'' where id = a.customer_id and btrim(coalesce(address, '''')) = ''''; end if;
  -- documents: a request of the Customers Base holds the files;', 'no address in the profile yet');

-- sending: the same charge; the paid period in PRS ends at the delivery time (a return up to 2 hours later is noted)
select pg_temp.patch('public.web_book(text,bigint,jsonb)', 'b.collection ->> ''type'', a.id,', 'web.coll_key(b.collection), a.id,', 'web.coll_key(b.collection)');
select pg_temp.patch('public.web_book(text,bigint,jsonb)', '''[]'', b.start_at, b.end_at, q ->> ''basis''', '''[]'', b.start_at, coalesce((q ->> ''charge_to'')::timestamp, b.end_at), q ->> ''basis''', '''charge_to''');
select pg_temp.patch('public.web_book(text,bigint,jsonb)', 'case when b.cdw then ''CDW (Full Insurance) chosen by the customer'' end,', 'case when b.cdw and q -> ''cdw'' ? ''ask'' then ''CDW (Full Insurance) requested by the customer: agree the price and add it under Extra charges'' when b.cdw then ''CDW (Full Insurance) chosen by the customer'' end, case when (q ->> ''charge_to'')::timestamp <> b.end_at then ''Return agreed at '' || to_char(b.end_at, ''DD/MM/YYYY HH24:MI'') || '' (no extra day)'' end,', 'agree the price and add it');
select pg_temp.patch('public.web_book(text,bigint,jsonb)', 'then ''Collection: '' || (b.collection ->> ''address'')', 'then ''Collection ('' || coalesce(case when q -> ''collection'' ->> ''airport'' = ''true'' then ''Dubai airport'' else web.emirate_name(b.collection ->> ''emirate'') end, ''emirate not given'') || ''): '' || (b.collection ->> ''address'')', '''Collection ('' ||');
select pg_temp.patch('public.web_book(text,bigint,jsonb)', 'submitted_at = now(), hold_until = null,', 'submitted_at = now(), hold_until = null, saved_at = null, saved_until = null,', 'saved_until = null,');

-- documents: a customer who rented from us before has documents we checked at the handover
create or replace function web.known(c cu.customers) returns boolean language sql stable security definer set search_path to 'web', 'cu', 'ra' as $$
  select c.source is distinct from 'website' or exists (select 1 from web.accounts a where a.customer_id = c.id and a.link = 'linked') or exists (select 1 from ra.agreements g where g.customer_id = c.id and g.status in ('open', 'closed')) $$;
/* the valid documents of a customer, without their numbers */
create or replace function web.on_file(p_customer bigint) returns jsonb language sql stable security definer set search_path to 'web' as $$
  select coalesce(jsonb_object_agg(k, jsonb_build_object('no', web.mask(x -> 'details' ->> 'no'), 'expiry', x -> 'details' ->> 'expiry')) filter (where x is not null), '{}'::jsonb) from (select k, web.stored_doc(p_customer, k) x from unnest(array['eid', 'dl', 'passport', 'home', 'idp']) k) z $$;
select pg_temp.patch('web.draft_json(web.bookings)', '''known_class'', c.category,', '''known_class'', c.category, ''on_file'', web.on_file(a.customer_id), ''profile'', web.profile_json(a), ''saved_until'', b.saved_until,', '''on_file''');

-- saved for later
create or replace function web.drop_draft(p_id bigint) returns void language plpgsql security definer set search_path to 'web', 'cu', 'public' as $$
declare rq bigint[]; begin
  if not exists (select 1 from web.bookings where id = p_id and status = 'draft' and reservation_id is null for update) then return; end if;
  rq := array(select distinct d.request_id from web.booking_docs d join cu.doc_requests r on r.id = d.request_id where d.booking_id = p_id and not d.reused and r.status = 'open' and r.created_by = 'website' and not exists (select 1 from web.booking_docs z where z.request_id = d.request_id and z.booking_id is distinct from p_id));
  delete from web.booking_docs where booking_id = p_id and status in ('draft', 'replaced');
  if exists (select 1 from web.booking_docs where booking_id = p_id) then return; end if;
  delete from cu.doc_uploads where request_id = any (rq); delete from cu.doc_requests where id = any (rq) and status = 'open'; delete from web.bookings where id = p_id and status = 'draft' and reservation_id is null; end $$;
create or replace function web.later_json(a web.accounts) returns jsonb language sql stable security definer set search_path to 'web' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'slug', g.slug, 'name', g.name, 'name_ar', g.name_ar, 'from', b.start_at, 'to', b.end_at, 'total', b.quote -> 'total', 'payable', b.quote -> 'payable', 'days', b.quote -> 'days', 'until', b.saved_until, 'at', b.saved_at, 'past', b.start_at <= web.now_dxb(),
    'delivery', b.delivery, 'collection', b.collection, 'cdw', b.cdw, 'no_deposit', b.no_deposit, 'promo', b.promo, 'on', g.status = 'published') order by b.saved_at desc), '[]'::jsonb) from web.bookings b join web.groups g on g.id = b.group_id where b.account_id = a.id and b.status = 'draft' and b.saved_until > now() $$;
create or replace function public.web_later(p_s text, p_booking bigint, p_do text) returns jsonb language plpgsql security definer set search_path to 'web', 'public' as $$
declare a web.accounts := web.need(p_s); b web.bookings; n int := coalesce((web.cfg('booking') ->> 'keep_days')::int, 14); begin
  select * into b from web.bookings where id = p_booking and account_id = a.id and status = 'draft' for update; if b.id is null then return web.fail('gone', 'This booking was not found. Please start again.'); end if;
  if p_do = 'delete' then perform web.drop_draft(b.id);
  else if b.saved_until is null and (select count(*) from web.bookings w where w.account_id = a.id and w.status = 'draft' and w.saved_until > now()) >= 10 then return web.fail('many', 'You have saved ten bookings already. Please delete one first.'); end if;
    update web.bookings set saved_at = now(), saved_until = now() + make_interval(days => n), hold_until = null, updated_at = now() where id = b.id; end if;
  return jsonb_build_object('ok', true, 'days', n, 'later', web.later_json(a)); end $$;
/* what the booking panel needs to know about a customer who is logged in */
create or replace function public.web_me(p_s text) returns jsonb language plpgsql security definer set search_path to 'web', 'public' as $$
declare a web.accounts := web.need(p_s); begin return jsonb_build_object('ok', true, 'profile', web.profile_json(a), 'on_file', web.on_file(a.customer_id), 'later', web.later_json(a)); end $$;
select pg_temp.patch('public.web_account(text)', 'b.status = ''draft'' and b.start_at > web.now_dxb()', 'b.status = ''draft'' and b.saved_until is null and b.start_at > web.now_dxb()', 'b.saved_until is null');
select pg_temp.patch('public.web_account(text)', '''documents'', web.my_docs(a),', '''documents'', web.my_docs(a), ''later'', web.later_json(a),', '''later'', web.later_json(a)');
select pg_temp.patch('web.tick()', '  delete from cu.doc_uploads f using web.booking_docs d where f.request_id = d.request_id and d.booking_id is null', '  perform web.drop_draft(x.id) from (select id from web.bookings where status = ''draft'' and saved_until < now() order by id limit 50) x;   -- saved for later, 14 days are over
  delete from cu.doc_uploads f using web.booking_docs d where f.request_id = d.request_id and d.booking_id is null', 'web.drop_draft(x.id)');
select pg_temp.patch('web.booking_json(web.bookings)', '''to'', r.close_at,', '''to'', case when (b.quote ->> ''charge_to'')::timestamp = r.close_at and b.end_at between r.close_at and r.close_at + interval ''6 hours'' then b.end_at else r.close_at end,', '''charge_to''');
select pg_temp.patch('public.wcc_setting(uuid,text,jsonb,boolean,text)', 'then raise exception ''A delivery charge can not be below zero.''; end if;', 'then raise exception ''A delivery charge can not be below zero.''; end if;
    if exists (select 1 from jsonb_each_text(coalesce(p_value -> ''collection_rules'', ''{}''::jsonb)) x where x.key in (''dubai'', ''airport'', ''sharjah'', ''other'') and x.value ~ ''^-'') then raise exception ''A collection charge can not be below zero.''; end if;', 'A collection charge can not');
-- what the website may know about the prices
select pg_temp.patch('web.bundle(boolean)', '''delivery_rules'', c -> ''delivery_rules'', ''cdw'', case when coalesce((c -> ''cdw'' ->> ''on'')::boolean, false) then c -> ''cdw'' end,', '''delivery_rules'', c -> ''delivery_rules'', ''collection_rules'', c -> ''collection_rules'', ''cdw'', case when coalesce((c -> ''cdw'' ->> ''on'')::boolean, false) then c -> ''cdw'' when c -> ''cdw'' ->> ''hide'' = ''true'' then null else jsonb_build_object(''ask'', true, ''excess'', 0, ''text'', c -> ''cdw'' -> ''text'', ''text_ar'', c -> ''cdw'' -> ''text_ar'', ''not'', c -> ''cdw'' -> ''not'', ''not_ar'', c -> ''cdw'' -> ''not_ar'') end,', '''collection_rules''');
select pg_temp.patch('web.bundle(boolean)', '''hold'', c -> ''hold'',', '''hold'', c -> ''hold'', ''grace'', coalesce(c -> ''grace'', ''2''::jsonb), ''keep_days'', coalesce(c -> ''keep_days'', ''14''::jsonb),', '''grace''');

-- ---------- rights ----------
do $$ declare f text; begin
  foreach f in array array['ra.car_name(jsonb)', 'ra.repl_match(ra.replacements,vc.vehicles)', 'ra.repl_free(ra.replacements)', 'ra.repl_json(ra.replacements)', 'ra.repl_on_reservation()', 'ra.repl_on_agreement()', 'ra.repl_items(dw.app_users)', 'web.coll_key(jsonb)', 'web.collection_fee(text)', 'web.cdw_ask()', 'web.on_file(bigint)', 'web.drop_draft(bigint)', 'web.later_json(web.accounts)'] loop execute 'revoke all on function ' || f || ' from public, anon, authenticated'; end loop;
  foreach f in array array['public.ra_repl_list(uuid)', 'public.ra_repl_get(uuid,text,bigint)', 'public.ra_repl_find(uuid,text)', 'public.ra_repl_set(uuid,text,bigint,jsonb)', 'public.ra_repl_do(uuid,bigint,text,jsonb)', 'public.ra_repl_contracts(uuid,text)', 'public.web_later(text,bigint,text)', 'public.web_me(text)'] loop execute 'revoke all on function ' || f || ' from public'; execute 'grant execute on function ' || f || ' to anon, authenticated'; end loop; end $$;
notify pgrst, 'reload schema';
commit;
