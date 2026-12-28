-- =====================================================================
-- SQL_092 (v128) — correct weekly and monthly prices, delivery by emirate, CDW, booking wording,
--                  account security, customer invoices, own photo galleries
-- Run once after SQL_091. Running it again does no harm.
-- Nothing is deleted. Rates typed in the Vehicles Center, reservations, agreements and invoices are not changed.
-- =====================================================================
begin;

/* a function that exists already is changed in one place only; nothing else in it moves */
create or replace function pg_temp.patch(p_fn regprocedure, p_old text, p_new text) returns void language plpgsql as $f$
declare d text := pg_get_functiondef(p_fn); begin
  if position(p_new in d) > 0 and (p_old = '' or position(p_old in p_new) > 0 or position(p_old in d) = 0) then return; end if;
  if position(p_old in d) = 0 then raise exception 'SQL_092: % is not as expected (%). Nothing was changed.', p_fn, left(p_old, 60); end if;
  execute replace(d, p_old, p_new);
end $f$;

-- ---------------------------------------------------------------------
-- 1. ONE meaning for the weekly and the monthly rate
--    Some cars have the weekly / monthly price PER DAY in the Vehicles Center (Kaiyi: 90 a day in a weekly rental),
--    others the price of the whole week / month. PRS counted every value as a whole week, so 7 days cost one day.
--    A value up to twice the daily rate is a price per day; a higher one is the whole week / month.
--    Settings (vc.settings, key "rates") can fix it: {"week": "auto" | "total" | "day", "month": …}
-- ---------------------------------------------------------------------
insert into vc.settings (key, value) values ('rates', '{"week": "auto", "month": "auto"}') on conflict (key) do nothing;

create or replace function vc.pack(p_kind text, p_val numeric, p_day numeric, p_other numeric default null) returns numeric
language plpgsql stable security definer set search_path to 'vc' as $$
declare n int := case p_kind when 'month' then 30 else 7 end; m text; r numeric; begin   -- → the price of 7 / 30 days, before VAT
  if coalesce(p_val, 0) <= 0 then return null; end if;
  select value ->> p_kind into m from vc.settings where key = 'rates';
  if m = 'total' then return p_val; elsif m = 'day' then return round(p_val * n, 2); end if;
  if coalesce(p_day, 0) > 0 then return case when p_val <= 2 * p_day then round(p_val * n, 2) else p_val end; end if;
  if coalesce(p_other, 0) <= 0 then return null; end if;                                 -- nothing to compare with: not clear, so not offered
  if p_kind = 'month' then return case when p_val > p_other then p_val else round(p_val * n, 2) end; end if;
  r := case when p_other > p_val then p_other / 30 else p_other end;
  return case when p_val <= 2 * r then round(p_val * n, 2) else p_val end;
end $$;
revoke all on function vc.pack(text, numeric, numeric, numeric) from public;

create or replace function web.rate_cars(p_group bigint) returns table(d numeric, w numeric, m numeric, dep numeric)
language sql stable security definer set search_path to 'web', 'vc' as $$
  select nullif(v.rate_daily, 0), vc.pack('week', v.rate_weekly, v.rate_daily, v.rate_monthly), vc.pack('month', v.rate_monthly, v.rate_daily, v.rate_weekly), v.deposit_amount
    from web.group_vehicles gv join vc.vehicles v on v.id = gv.vehicle_id where gv.group_id = p_group and v.status not in ('sold', 'stolen', 'total_loss', 'inactive') $$;

/* the vehicle of a reservation or rental: week and month are now always the whole package ("rates_set": as typed) */
do $$ begin perform pg_temp.patch('ra.vehicle_snap(bigint)'::regprocedure, '''rate_weekly'', v.rate_weekly, ''rate_monthly'', v.rate_monthly,',
  '''rate_weekly'', vc.pack(''week'', v.rate_weekly, v.rate_daily, v.rate_monthly), ''rate_monthly'', vc.pack(''month'', v.rate_monthly, v.rate_daily, v.rate_weekly), ''rates_set'', jsonb_build_array(v.rate_daily, v.rate_weekly, v.rate_monthly),'); end $$;

do $$ declare f regprocedure := 'public.vc_save_settings(uuid,text,jsonb)'::regprocedure; begin
  perform pg_temp.patch(f, '''maint_messages'')', '''maint_messages'',''rates'')');
  perform pg_temp.patch(f, 'updated_by = u.username;', 'updated_by = u.username; if p_key = ''rates'' then perform nextval(''web.ver''); end if;');   -- the website shows it at once
end $$;

-- ---------------------------------------------------------------------
-- 2. Delivery by emirate, CDW, prices as configured
-- ---------------------------------------------------------------------
do $$ declare o jsonb; begin select value into o from web.settings where key = 'pricing' for update;
  if not o ? 'delivery_rules' then
    insert into web.versions (kind, ref, value, username) values ('setting', 'pricing', o, 'SQL_092');
    update web.settings set value = o || jsonb_build_object('incl', false, 'delivery', 0,
        'delivery_rules', jsonb_build_object('on', true, 'free_days', 7, 'dubai', 50, 'sharjah', 150, 'other', 200, 'vat', true),
        'cdw', jsonb_build_object('on', false, 'day', null, 'week', null, 'month', null, 'cats', '{}'::jsonb, 'excess', 0,
          'text', 'Full Insurance (Collision Damage Waiver) covers accident damage to the rental car, so you do not pay the insurance excess stated in your agreement. A valid police report is needed for every accident or damage.',
          'text_ar', 'التأمين الشامل (إعفاء أضرار التصادم) يغطي أضرار الحوادث للسيارة المستأجرة، فلا تدفع قيمة التحمل المذكورة في العقد. يلزم تقرير شرطة ساري المفعول لكل حادث أو ضرر.',
          'not', 'Not covered: damage without a police report, a lost or damaged key, traffic fines, Salik, fuel, and use against the rental terms.',
          'not_ar', 'لا يشمل: الأضرار دون تقرير شرطة، فقدان المفتاح أو تلفه، المخالفات المرورية، سالك، الوقود، والاستخدام المخالف لشروط الإيجار.')), draft = null, updated_at = now(), updated_by = 'SQL_092' where key = 'pricing';
  end if; end $$;

alter table web.bookings add column if not exists cdw boolean not null default false;
alter table web.groups add column if not exists gallery jsonb not null default '{}'::jsonb;

/* the emirate that an address names: English or Arabic; null when it names none */
create or replace function web.emirates_in(p_text text) returns text[] language sql immutable as $$
  select coalesce(array_agg(k order by k), '{}') from (values ('dubai', '\mdubai\M|\mhatta\M|دبي|حتا'), ('abu_dhabi', '\mabu\s*-?\s*dhabi\M|\mal\s*-?\s*ain\M|أبوظبي|أبو ظبي|ابوظبي|ابو ظبي|العين'), ('sharjah', '\msharjah\M|\mkhor\s*fakkan\M|\mkalba\M|الشارقة|خورفكان|كلباء'), ('ajman', '\majman\M|عجمان'),
    ('rak', '\mras\s*al\s*-?\s*kh(ai|a)mah?\M|\mrak\M|رأس الخيمة|راس الخيمة'), ('fujairah', '\m(al\s+)?fujairah\M|الفجيرة'), ('uaq', '\mumm\s*al\s*-?\s*qu?a?i?wain\M|\muaq\M|أم القيوين|ام القيوين')) e(k, re) where lower(coalesce(p_text, '')) ~ re $$;
create or replace function web.emirate_name(p_k text) returns text language sql immutable as $$
  select case p_k when 'dubai' then 'Dubai' when 'abu_dhabi' then 'Abu Dhabi' when 'sharjah' then 'Sharjah' when 'ajman' then 'Ajman' when 'rak' then 'Ras Al Khaimah' when 'fujairah' then 'Fujairah' when 'uaq' then 'Umm Al Quwain' end $$;

/* {type, address, emirate, lat, lng, map, note} → checked and cleaned, or {"ok": false, …} */
create or replace function web.place(p jsonb, p_code text) returns jsonb language plpgsql stable security definer set search_path to 'web' as $$
declare ad text := left(btrim(regexp_replace(coalesce(p ->> 'address', ''), '[[:cntrl:][:space:]<>]+', ' ', 'g')), 250); em text := nullif(p ->> 'emirate', ''); f text[] := web.emirates_in(p ->> 'address'); la numeric; ln numeric; o jsonb; begin
  if length(ad) < 5 then return web.fail(p_code, case p_code when 'address' then 'Enter the delivery address in the UAE.' else 'Enter the collection address in the UAE.' end); end if;
  if em is null and cardinality(f) = 1 then em := f[1]; end if;
  if em is null or web.emirate_name(em) is null then return web.fail(case p_code when 'address' then 'emirate' else 'emirate2' end, 'Choose the emirate of the address.'); end if;
  if cardinality(f) > 0 and not em = any (f) then return web.fail(case p_code when 'address' then 'emirate' else 'emirate2' end, format('The address is in %s. Please choose this emirate or correct the address.', web.emirate_name(f[1]))); end if;
  begin la := round((p ->> 'lat')::numeric, 6); ln := round((p ->> 'lng')::numeric, 6); exception when others then la := null; ln := null; end;
  if la is null or ln is null or la not between 22.5 and 26.6 or ln not between 51 and 56.7 then la := null; ln := null; end if;
  if em = 'dubai' and la is not null and not ((la between 24.55 and 25.45 and ln between 54.8 and 55.75) or (la between 24.7 and 24.95 and ln between 55.75 and 56.25)) then return web.fail(case p_code when 'address' then 'emirate' else 'emirate2' end, 'The place on the map is not in Dubai. Please check the emirate.'); end if;
  o := jsonb_build_object('address', ad, 'emirate', em, 'note', left(p ->> 'note', 250));
  if la is not null then o := o || jsonb_build_object('lat', la, 'lng', ln, 'map', left(p ->> 'map', 80)); end if;
  return o;
end $$;

/* the delivery charge: null = the emirate is not known yet */
create or replace function web.delivery_fee(p_emirate text, p_days int) returns jsonb language plpgsql stable security definer set search_path to 'web' as $$
declare r jsonb := web.cfg('pricing') -> 'delivery_rules'; fd int; fee numeric; begin
  if r is null or not coalesce((r ->> 'on')::boolean, false) then return null; end if;
  fd := nullif((r ->> 'free_days')::int, 0);
  if p_days >= fd then return jsonb_build_object('fee', 0, 'free', true, 'free_days', fd, 'emirate', p_emirate); end if;
  if web.emirate_name(p_emirate) is null then return jsonb_build_object('ask', true, 'free_days', fd); end if;
  fee := greatest(coalesce((r ->> case p_emirate when 'dubai' then 'dubai' when 'sharjah' then 'sharjah' else 'other' end)::numeric, 0), 0);
  return jsonb_build_object('fee', fee, 'free', fee = 0, 'free_days', fd, 'emirate', p_emirate, 'vat', coalesce((r ->> 'vat')::boolean, true));
end $$;

/* CDW: only with a price that an administrator entered; a category can have its own prices */
create or replace function web.cdw_fee(g web.groups, p_days int) returns jsonb language plpgsql stable security definer set search_path to 'web' as $$
declare c jsonb := web.cfg('pricing') -> 'cdw'; o jsonb; pr jsonb; d numeric; w numeric; m numeric; b text; r numeric; begin
  if c is null or not coalesce((c ->> 'on')::boolean, false) then return null; end if;
  o := c -> 'cats' -> g.category; pr := case when jsonb_typeof(o) = 'object' and coalesce((o ->> 'day')::numeric, (o ->> 'week')::numeric, (o ->> 'month')::numeric, 0) > 0 then o else c end;
  d := nullif((pr ->> 'day')::numeric, 0); w := nullif((pr ->> 'week')::numeric, 0); m := nullif((pr ->> 'month')::numeric, 0);
  b := case when p_days >= 30 and m is not null then 'month' when p_days >= 7 and w is not null then 'week' when d is not null then 'day' end; if b is null then return null; end if;
  r := case b when 'month' then m when 'week' then w else d end;
  return jsonb_build_object('fee', round(r * p_days / case b when 'month' then 30 when 'week' then 7 else 1 end, 2), 'rate', r, 'basis', b, 'excess', coalesce((c ->> 'excess')::numeric, 0));
end $$;

/* THE price of a rental: used by the search, the car page, the booking steps and the reservation that is made */
drop function if exists web.quote(web.groups, timestamp, timestamp, text, text, text, bigint, text[]);
create or replace function web.quote(g web.groups, p_from timestamp, p_to timestamp, p_promo text default null, p_delivery text default 'delivery', p_collection text default 'collection', p_account bigint default null, p_services text[] default '{}', p_emirate text default null, p_cdw boolean default false) returns jsonb
language plpgsql stable security definer set search_path to 'web', 'ra' as $function$
declare r jsonb := web.rates(g); c jsonb := web.cfg('pricing'); days int; basis text; rate numeric; base numeric; rent numeric; rl web.price_rules; pr web.promos; disc numeric := 0; lines jsonb := '[]'::jsonb; sub numeric; novat numeric; vat numeric; vp numeric := coalesce((c ->> 'vat')::numeric, 5); perr text; dep numeric; x jsonb; unit int; mini int; dv jsonb; cd jsonb;
begin
  if p_to <= p_from then return web.fail('dates', 'The return must be after the start.'); end if;
  days := (ra.calc(p_from, p_to, 'day', 1) ->> 'days')::int; mini := greatest(coalesce(g.min_days, 1), coalesce((c ->> 'min_days')::int, 1));
  if days < mini then return web.fail('min', format('The shortest rental for this car is %s days.', mini)); end if;
  if g.max_days is not null and days > g.max_days then return web.fail('max', format('The longest online booking for this car is %s days. Please contact us for longer rentals.', g.max_days)); end if;
  basis := case when days >= 30 and r ? 'month' then 'month' when days >= 7 and r ? 'week' then 'week' else 'day' end;
  if not r ? basis then return web.fail('price', 'The price of this car is available on request.'); end if;
  base := (r ->> basis)::numeric; rate := base; unit := case basis when 'month' then 30 when 'week' then 7 else 1 end;
  select * into rl from web.price_rules w where w.active and (w.from_date is null or w.from_date <= p_from::date) and (w.to_date is null or w.to_date >= p_from::date) and (w.min_days is null or days >= w.min_days) and (w.max_days is null or days <= w.max_days)
     and (cardinality(w.group_ids) = 0 or g.id = any (w.group_ids)) and (w.category is null or w.category = g.category) order by w.priority, w.id desc limit 1;
  if rl.id is not null then rate := coalesce(case basis when 'month' then rl.rate_monthly when 'week' then rl.rate_weekly else rl.rate_daily end, round(rate * (1 + coalesce(rl.pct, 0) / 100), 2)); end if;
  rent := (ra.calc(p_from, p_to, basis, rate) ->> 'rent')::numeric;                       -- the same calculation as a PRS reservation
  if nullif(btrim(p_promo), '') is not null then
    select * into pr from web.promos w where w.status = 'active' and upper(w.code) = upper(btrim(p_promo));
    perr := case when pr.id is null or web.now_dxb()::date not between pr.starts_at and pr.ends_at then 'This code is not valid.'
      when (cardinality(pr.group_ids) > 0 and not g.id = any (pr.group_ids)) or (pr.category is not null and pr.category <> g.category) then 'This code is not for this car.'
      when days < coalesce(pr.min_days, 0) then format('This code needs a rental of at least %s days.', pr.min_days)
      when pr.max_uses is not null and (select count(*) from web.bookings b where b.status = 'submitted' and upper(b.promo) = upper(pr.code)) >= pr.max_uses then 'This code has been used up.'
      when pr.per_account is not null and p_account is not null and (select count(*) from web.bookings b where b.status = 'submitted' and b.account_id = p_account and upper(b.promo) = upper(pr.code)) >= pr.per_account then 'You have already used this code.' end;
    if perr is not null then pr := null; end if;
  else
    select * into pr from web.promos w where w.status = 'active' and w.code is null and web.now_dxb()::date between w.starts_at and w.ends_at and days >= coalesce(w.min_days, 0) and (cardinality(w.group_ids) = 0 or g.id = any (w.group_ids)) and (w.category is null or w.category = g.category)
      and (w.max_uses is null or (select count(*) from web.bookings b where b.status = 'submitted' and b.quote -> 'promo' ->> 'id' = w.id::text) < w.max_uses)
     order by greatest(coalesce(rent * w.pct / 100, 0), coalesce(w.amount, 0)) desc limit 1;
  end if;
  if pr.id is not null then disc := least(rent, round(coalesce(rent * pr.pct / 100, 0) + coalesce(pr.amount, 0), 2)); end if;
  lines := lines || jsonb_build_object('k', 'rent', 'days', days, 'basis', basis, 'rate', rate, 'amount', rent);
  if disc > 0 then lines := lines || jsonb_build_object('k', 'discount', 'label', pr.name, 'label_ar', pr.name_ar, 'amount', -disc); end if;
  cd := web.cdw_fee(g, days); if cd is not null then cd := cd || jsonb_build_object('on', coalesce(p_cdw, false)); if p_cdw then lines := lines || jsonb_build_object('k', 'cdw', 'amount', cd -> 'fee', 'rate', cd -> 'rate', 'basis', cd -> 'basis', 'days', days); end if; end if;
  if p_delivery = 'delivery' then dv := web.delivery_fee(p_emirate, days);
    if dv ? 'fee' then lines := lines || jsonb_strip_nulls(jsonb_build_object('k', 'delivery', 'amount', dv -> 'fee', 'emirate', dv -> 'emirate', 'free', dv -> 'free', 'vat', dv -> 'vat')); end if; end if;
  if p_collection = 'collection' and coalesce((c ->> 'collection')::numeric, 0) > 0 then lines := lines || jsonb_build_object('k', 'collection', 'amount', (c ->> 'collection')::numeric); end if;
  for x in select s from jsonb_array_elements(coalesce(c -> 'services', '[]'::jsonb)) s where coalesce((s ->> 'on')::boolean, false) and s ->> 'id' = any (coalesce(p_services, '{}')) loop
    lines := lines || jsonb_build_object('k', 'service', 'id', x ->> 'id', 'label', x ->> 'name', 'label_ar', x ->> 'name_ar', 'amount', round((x ->> 'price')::numeric * case when x ->> 'per' = 'day' then days else 1 end, 2)); end loop;
  select sum((l ->> 'amount')::numeric), coalesce(sum((l ->> 'amount')::numeric) filter (where l ->> 'vat' = 'false'), 0) into sub, novat from jsonb_array_elements(lines) l; vat := round((sub - novat) * vp / 100, 2); dep := coalesce((r ->> 'deposit')::numeric, 0);
  return jsonb_build_object('ok', true, 'days', days, 'basis', basis, 'rate', rate, 'base', base, 'lines', lines, 'subtotal', sub, 'no_vat', novat, 'vat_pct', vp, 'vat', vat, 'total', sub + vat, 'deposit', dep, 'payable', sub + vat + dep, 'currency', 'AED', 'delivery', dv, 'cdw', cd,
    'promo', case when pr.id is not null then jsonb_build_object('id', pr.id, 'code', pr.code, 'name', pr.name) end, 'promo_error', perr);
end $function$;
revoke all on function web.quote(web.groups, timestamp, timestamp, text, text, text, bigint, text[], text, boolean) from public;
revoke all on function web.delivery_fee(text, int), web.cdw_fee(web.groups, int), web.place(jsonb, text), web.emirates_in(text), web.emirate_name(text) from public;

do $$ begin perform pg_temp.patch('public.wcc_setting(uuid,text,jsonb,boolean,text)'::regprocedure, 'if p_key = ''hours'' then', 'if p_key = ''pricing'' then
    if exists (select 1 from jsonb_each_text(coalesce(p_value -> ''delivery_rules'', ''{}''::jsonb)) x where x.key in (''free_days'', ''dubai'', ''sharjah'', ''other'') and x.value ~ ''^-'') then raise exception ''A delivery charge can not be below zero.''; end if;
    if coalesce((p_value -> ''delivery_rules'' ->> ''on'')::boolean, false) and (p_value -> ''delivery_rules'' ->> ''dubai'' is null or p_value -> ''delivery_rules'' ->> ''sharjah'' is null or p_value -> ''delivery_rules'' ->> ''other'' is null) then raise exception ''Enter the delivery charge for Dubai, Sharjah and the other emirates (0 = free).''; end if;
    if coalesce((p_value -> ''cdw'' ->> ''on'')::boolean, false) and coalesce((p_value -> ''cdw'' ->> ''day'')::numeric, 0) <= 0 then raise exception ''Enter the CDW price per day before you switch CDW on.''; end if; end if;
  if p_key = ''hours'' then'); end $$;
do $$ begin perform pg_temp.patch('web.opt(jsonb,boolean)'::regprocedure, 'vat := round(sub * vp / 100, 2);', 'vat := round((sub - coalesce((q ->> ''no_vat'')::numeric, 0)) * vp / 100, 2);'); end $$;

/* the price of one car while the customer chooses: nothing is saved */
create or replace function public.web_quote(p_data jsonb) returns jsonb language plpgsql security definer set search_path to 'web', 'public' as $$
declare d jsonb := coalesce(p_data, '{}'); g web.groups; f timestamp; t timestamp; e text; pl jsonb := '{}'; dt text := case when d -> 'delivery' ->> 'type' = 'pickup' then 'pickup' else 'delivery' end; em text; begin
  select * into g from web.groups where slug = d ->> 'slug' and status = 'published'; if g.id is null then return web.fail('car', 'This car is not available online.'); end if;
  begin f := (d ->> 'from')::timestamp; t := (d ->> 'to')::timestamp; exception when others then f := null; end; if f is null or t is null or t <= f or t > f + interval '400 days' then return web.fail('dates', 'Choose the start and the return.'); end if;
  em := nullif(d -> 'delivery' ->> 'emirate', ''); if web.emirate_name(em) is null then em := null; end if;
  return web.opt(web.quote(g, f, t, nullif(d ->> 'promo', ''), dt, case when d -> 'collection' ->> 'type' = 'office' then 'office' else 'collection' end, null, array(select jsonb_array_elements_text(case when jsonb_typeof(d -> 'services') = 'array' then d -> 'services' else '[]'::jsonb end)), em, d ->> 'cdw' = 'true'), d ->> 'no_deposit' = 'true');
end $$;
revoke all on function public.web_quote(jsonb) from public; grant execute on function public.web_quote(jsonb) to anon, authenticated;

/* the booking steps: the address is checked, the emirate decides the delivery charge, CDW is kept */
do $$ declare f regprocedure := 'public.web_draft(text,jsonb)'::regprocedure; begin
  perform pg_temp.patch(f, 'svc text[]; begin', 'svc text[]; pl jsonb; wd boolean; begin');
  perform pg_temp.patch(f, 'dl := dl || ''{"type":"delivery"}''; if length(btrim(coalesce(dl ->> ''address'', ''''))) < 5 then return web.fail(''address'', ''Enter the delivery address in the UAE.''); end if; end if;',
    'if not coalesce((web.cfg(''pricing'') -> ''delivery_rules'' ->> ''on'')::boolean, true) then return web.fail(''address'', ''Delivery is not available at the moment. Please choose pick-up at our office.''); end if; pl := web.place(dl, ''address''); if pl ? ''ok'' then return pl; end if; dl := pl || ''{"type":"delivery"}''; else dl := ''{"type":"pickup"}''; end if;');
  perform pg_temp.patch(f, 'cl := cl || jsonb_build_object(''same'', true, ''address'', dl ->> ''address''); elsif length(btrim(coalesce(cl ->> ''address'', ''''))) < 5 then return web.fail(''address2'', ''Enter the collection address in the UAE.''); end if; end if;',
    'cl := dl - ''note'' || ''{"type":"collection","same":true}''; else pl := web.place(cl, ''address2''); if pl ? ''ok'' then return pl; end if; cl := pl - ''note'' || ''{"type":"collection","same":false}''; end if; else cl := ''{"type":"office"}''; end if;');
  perform pg_temp.patch(f, E'\n  dl := jsonb_build_object(''type'', dl ->> ''type'', ''address'', left(dl ->> ''address'', 250), ''note'', left(dl ->> ''note'', 250)); cl := jsonb_build_object(''type'', cl ->> ''type'', ''address'', left(cl ->> ''address'', 250), ''same'', cl -> ''same'');', E'\n  wd := coalesce((d ->> ''cdw'')::boolean, b.cdw, false);');
  perform pg_temp.patch(f, 'cl ->> ''type'', a.id, svc), coalesce(', 'cl ->> ''type'', a.id, svc, dl ->> ''emirate'', wd), coalesce(');
  perform pg_temp.patch(f, 'update web.bookings set no_deposit =', 'update web.bookings set cdw = coalesce((q -> ''cdw'' ->> ''on'')::boolean, false), no_deposit =');
  perform pg_temp.patch(f, 'Online reservations are closed', 'Online bookings are closed');
  perform pg_temp.patch(f, 'You already have reservations waiting for our confirmation', 'You already have bookings waiting for our confirmation');
  perform pg_temp.patch(f, 'This car can not be reserved online for these dates.', 'This car can not be booked online for these dates.');
end $$;
do $$ declare f regprocedure := 'public.web_book(text,bigint,jsonb)'::regprocedure; begin
  perform pg_temp.patch(f, 'coalesce(b.quote -> ''services'', ''[]''::jsonb))));', 'coalesce(b.quote -> ''services'', ''[]''::jsonb))), b.delivery ->> ''emirate'', b.cdw);');
  perform pg_temp.patch(f, 'x where x ->> ''k'' <> ''rent'' loop', 'x where x ->> ''k'' <> ''rent'' and (x ->> ''amount'')::numeric <> 0 loop');
  perform pg_temp.patch(f, 'when ''delivery'' then ''Delivery'' when ''collection''', 'when ''delivery'' then ''Delivery'' when ''cdw'' then ''CDW (Full Insurance)'' when ''collection''');
  perform pg_temp.patch(f, '''amount'', (l ->> ''amount'')::numeric, ''vat'', true);', '''amount'', (l ->> ''amount'')::numeric, ''vat'', l ->> ''vat'' is distinct from ''false'');');
  perform pg_temp.patch(f, 'then ''Delivery: '' || (b.delivery ->> ''address'') else', 'then ''Delivery ('' || coalesce(web.emirate_name(b.delivery ->> ''emirate''), ''emirate not given'') || case when q -> ''delivery'' ->> ''free'' = ''true'' then '', free'' else '''' end || ''): '' || (b.delivery ->> ''address'') else');
  perform pg_temp.patch(f, 'case when b.no_deposit then ''No deposit: the customer pays the deposit waiver (not refundable)'' end,', 'case when b.no_deposit then ''No deposit: the customer pays the deposit waiver (not refundable)'' end, case when b.cdw then ''CDW (Full Insurance) chosen by the customer'' end,');
  perform pg_temp.patch(f, 'This reservation was not found. Please start again.', 'This booking was not found. Please start again.');
  perform pg_temp.patch(f, 'This car can not be reserved online any more.', 'This car can not be booked online any more.');
end $$;
do $$ begin
  perform pg_temp.patch('web.draft_json(web.bookings)'::regprocedure, '''promo'', b.promo, ''hold_until''', '''promo'', b.promo, ''cdw'', b.cdw, ''hold_until''');
  perform pg_temp.patch('public.web_request(text,bigint,text,jsonb)'::regprocedure, 'This reservation was not found.', 'This booking was not found.');
  perform pg_temp.patch('public.web_request(text,bigint,text,jsonb)'::regprocedure, 'This reservation can not be changed any more. Please contact us.', 'This booking can not be changed any more. Please contact us.');
  perform pg_temp.patch('public.web_doc_again(text,bigint,text,jsonb,boolean)'::regprocedure, 'This reservation can not be changed any more.', 'This booking can not be changed any more.');
  perform pg_temp.patch('web.bundle(boolean)'::regprocedure, '''waiver'', c -> ''waiver'',', '''waiver'', c -> ''waiver'', ''delivery_rules'', c -> ''delivery_rules'', ''cdw'', case when coalesce((c -> ''cdw'' ->> ''on'')::boolean, false) then c -> ''cdw'' end,');
  perform pg_temp.patch('web.group_json(web.groups,text)'::regprocedure, '''blocks'', g.blocks,', '''blocks'', g.blocks, ''gallery'', g.gallery,');
end $$;

/* other dates or another address after the booking: the price is worked out again by the same engine,
   unless our team agreed another rate in PRS (then only the dates / the address change, as before) */
create or replace function web.quote_extras(q jsonb) returns jsonb language sql immutable as $$
  select coalesce(jsonb_agg(jsonb_build_object('label', case l ->> 'k' when 'delivery' then 'Delivery' when 'cdw' then 'CDW (Full Insurance)' when 'collection' then 'Collection' when 'waiver' then 'Deposit waiver' when 'discount' then 'Discount — ' || coalesce(l ->> 'label', 'website offer') else l ->> 'label' end, 'amount', (l ->> 'amount')::numeric, 'vat', l ->> 'vat' is distinct from 'false') order by o), '[]'::jsonb)
    from jsonb_array_elements(coalesce(q -> 'lines', '[]'::jsonb)) with ordinality x(l, o) where l ->> 'k' <> 'rent' and (l ->> 'amount')::numeric <> 0 $$;
create or replace function web.requote(b web.bookings, r ra.reservations, p_open timestamp, p_close timestamp, p_delivery jsonb) returns jsonb language plpgsql stable security definer set search_path to 'web', 'ra' as $$
declare g web.groups; q jsonb; begin
  if r.rate is distinct from (b.quote ->> 'rate')::numeric or r.rate_basis is distinct from b.quote ->> 'basis' then return null; end if;
  select * into g from web.groups where id = b.group_id; g.min_days := null; g.max_days := null;
  q := web.opt(web.quote(g, p_open, p_close, b.promo, p_delivery ->> 'type', b.collection ->> 'type', b.account_id, array(select jsonb_array_elements_text(coalesce(b.quote -> 'services', '[]'::jsonb))), p_delivery ->> 'emirate', b.cdw), b.no_deposit);
  if not coalesce((q ->> 'ok')::boolean, false) or q ->> 'promo_error' is not null then return null; end if;
  return jsonb_build_object('quote', q || jsonb_build_object('services', b.quote -> 'services'), 'change', jsonb_build_object('rate_basis', q -> 'basis', 'rate', q -> 'rate', 'deposit', q -> 'deposit', 'extras',
    (select coalesce(jsonb_agg(x), '[]'::jsonb) from jsonb_array_elements(coalesce(r.extras, '[]'::jsonb)) x where not x ->> 'label' in (select z ->> 'label' from jsonb_array_elements(web.quote_extras(b.quote)) z)) || web.quote_extras(q)));
end $$;
revoke all on function web.quote_extras(jsonb), web.requote(web.bookings, ra.reservations, timestamp, timestamp, jsonb) from public;
do $$ declare f regprocedure := 'public.ra_web_request(uuid,bigint,boolean,text)'::regprocedure; begin
  perform pg_temp.patch(f, 'ch jsonb := ''{}''; begin', 'ch jsonb := ''{}''; nq jsonb; nd jsonb; begin');
  perform pg_temp.patch(f, 'if ch <> ''{}''::jsonb then perform public.ra_reservation_save(p_token, r.id, ch ||', 'if ch <> ''{}''::jsonb then nq := web.requote(b, r, coalesce((ch ->> ''open_at'')::timestamp, r.open_at), coalesce((ch ->> ''close_at'')::timestamp, r.close_at), b.delivery); if nq is not null then ch := ch || (nq -> ''change''); update web.bookings set quote = nq -> ''quote'' where id = b.id; end if; perform public.ra_reservation_save(p_token, r.id, ch ||');
  perform pg_temp.patch(f, 'elsif q.kind = ''location'' then update web.bookings set delivery = delivery || jsonb_build_object(''type'', ''delivery'', ''address'', q.data ->> ''address''), updated_at = now() where id = b.id; if r.status in (''pending'', ''confirmed'') then perform public.ra_reservation_save(p_token, r.id, jsonb_build_object(''notes'',',
    'elsif q.kind = ''location'' then nd := (b.delivery - array[''lat'', ''lng'', ''map'', ''emirate'']) || (q.data - ''note'') || ''{"type": "delivery"}''::jsonb; if r.status in (''pending'', ''confirmed'') then nq := web.requote(b, r, r.open_at, r.close_at, nd); end if; update web.bookings set delivery = nd, quote = coalesce(nq -> ''quote'', quote), updated_at = now() where id = b.id; if r.status in (''pending'', ''confirmed'') then perform public.ra_reservation_save(p_token, r.id, coalesce(nq -> ''change'', ''{}''::jsonb) || jsonb_build_object(''notes'',');
  perform pg_temp.patch('public.web_request(text,bigint,text,jsonb)'::regprocedure, 'q bigint; begin', 'q bigint; pl jsonb; begin');
  perform pg_temp.patch('public.web_request(text,bigint,text,jsonb)'::regprocedure, 'if length(btrim(coalesce(p_data ->> ''address'', ''''))) < 5 then return web.fail(''address'', ''Enter the new address in the UAE.''); end if; d := d || jsonb_build_object(''address'', left(p_data ->> ''address'', 250));',
    'if length(btrim(coalesce(p_data ->> ''address'', ''''))) < 5 then return web.fail(''address'', ''Enter the new address in the UAE.''); end if; pl := web.place(p_data, ''address''); if pl ? ''ok'' then return pl; end if; d := d || (pl - ''note'');');
end $$;

-- ---------------------------------------------------------------------
-- 3. "Booking" in everything that a customer reads (the database and PRS keep "reservation")
-- ---------------------------------------------------------------------
create or replace function web.book_words(p text) returns text language plpgsql immutable as $$
declare t text := p; r text[]; begin if t is null or t !~* 'reserv' then return p; end if;
  foreach r slice 1 in array array[['ights reserved', 'ights r~served'], ['Reservations', 'Bookings'], ['reservations', 'bookings'], ['Reservation', 'Booking'], ['reservation', 'booking'], ['Reserving', 'Booking'], ['reserving', 'booking'], ['Reserved', 'Booked'], ['reserved', 'booked'], ['Reserves', 'Books'], ['reserves', 'books'], ['Reserve', 'Book'], ['reserve', 'book'], ['r~served', 'reserved']] loop t := replace(t, r[1], r[2]); end loop; return t; end $$;
revoke all on function web.book_words(text) from public;
do $$ begin
  insert into web.versions (kind, ref, value, username) select 'setting', key, value, 'SQL_092' from web.settings where key in ('home', 'nav', 'footer', 'seo', 'announce', 'docs', 'booking', 'statuses') and value::text <> web.book_words(value::text);
  update web.settings set value = web.book_words(value::text)::jsonb, draft = web.book_words(draft::text)::jsonb where key in ('home', 'nav', 'footer', 'seo', 'announce', 'docs', 'booking', 'statuses') and (value::text <> web.book_words(value::text) or draft::text <> web.book_words(draft::text));
  -- prices are shown before VAT now: the two sentences that said the opposite
  update web.settings set value = replace(replace(value::text, 'Prices include 5% VAT.', 'Prices are before 5% VAT.'), 'الأسعار شاملة ضريبة القيمة المضافة 5%', 'الأسعار قبل ضريبة القيمة المضافة 5%')::jsonb where key = 'home' and value::text like any (array['%Prices include 5% VAT.%', '%الأسعار شاملة ضريبة القيمة المضافة 5%']);
  update web.pages set body = replace(body, '- Prices include 5% UAE VAT unless stated otherwise', '- Prices on the website are before 5% UAE VAT; the full total with VAT is shown before you book') where body like '%- Prices include 5% UAE VAT unless stated otherwise%';
  update web.templates set title = web.book_words(title), body = web.book_words(body) where title || body ~* 'reserv';
  update web.pages set title = web.book_words(title), body = web.book_words(body), seo = web.book_words(seo::text)::jsonb, faqs = web.book_words(faqs::text)::jsonb where concat_ws(' ', title, body, seo::text, faqs::text) ~* 'reserv';
  update web.groups set description = web.book_words(description), faqs = web.book_words(faqs::text)::jsonb, seo = web.book_words(seo::text)::jsonb where concat_ws(' ', description, faqs::text, seo::text) ~* 'reserv';
  update web.promos set text = web.book_words(text) where text ~* 'reserv';
  update web.pages set body = replace(body, E'\n\nWe never ask for card numbers on this website.', E'\n- Map: when you search for an address or move the map, the words you type or the position are sent to the OpenStreetMap address service (Photon) and map pictures are loaded from OpenStreetMap. Your name and account are not sent. If you allow it, your device shares its location with the map once.\n\nWe never ask for card numbers on this website.') where slug = 'privacy-policy' and body not like '%(Photon)%';
  update web.pages set faqs = faqs || jsonb_build_array(jsonb_build_object('q', 'How much is the delivery?', 'a', 'Delivery is free in every emirate for rentals of 7 days or more. For a shorter rental the charge depends on the emirate; you see it before you submit your booking.', 'q_ar', 'كم تبلغ رسوم التوصيل؟', 'a_ar', 'التوصيل مجاني في كل الإمارات للإيجار لمدة 7 أيام أو أكثر. للمدد الأقصر تعتمد الرسوم على الإمارة، وتظهر لك قبل إرسال الحجز.')) where slug = 'faq' and faqs::text not like '%How much is the delivery?%';
end $$;

-- ---------------------------------------------------------------------
-- 4. Account: security activity, log out from all other devices, profile corrections
-- ---------------------------------------------------------------------
create table if not exists web.security_log (id bigint generated always as identity primary key, account_id bigint not null references web.accounts(id) on delete cascade, kind text not null, ua text, detail jsonb not null default '{}'::jsonb, at timestamptz not null default now());
create index if not exists web_seclog_acc on web.security_log (account_id, id desc);
alter table web.security_log enable row level security; revoke all on web.security_log from public;
create or replace function web.sec(p_account bigint, p_kind text, p_detail jsonb default '{}'::jsonb) returns void language plpgsql security definer set search_path to 'web' as $$
declare h jsonb; begin begin h := nullif(current_setting('request.headers', true), '')::jsonb; exception when others then h := null; end;
  insert into web.security_log (account_id, kind, ua, detail) values (p_account, p_kind, left(h ->> 'user-agent', 200), coalesce(p_detail, '{}'::jsonb)); end $$;
revoke all on function web.sec(bigint, text, jsonb) from public;
insert into web.templates (kind, label, title, body, title_ar, body_ar, portal, email, sort) values ('devices', 'Logged out from other devices', 'You were logged out from your other devices', 'Hello {name}, {count} other device(s) were logged out of your account on {at}. This device stays logged in. If this was not you, change your password and call us.',
  'تم تسجيل خروجك من الأجهزة الأخرى', 'مرحباً {name}، تم تسجيل الخروج من {count} جهاز آخر بتاريخ {at}. يبقى هذا الجهاز مسجلاً. إن لم تكن أنت من فعل ذلك فغيّر كلمة المرور واتصل بنا.', true, true, 215) on conflict (kind) do nothing;

create or replace function public.web_logout_others(p_s text) returns jsonb language plpgsql security definer set search_path to 'web', 'public' as $$
declare a web.accounts := web.need(p_s); n int; begin
  if not web.allow('others:' || a.id, 10, 60) then return web.fail('wait', 'Too many attempts. Please try again later.'); end if;
  delete from web.sessions where account_id = a.id and token_hash <> web.hash(p_s) and expires_at > now(); get diagnostics n = row_count;
  if n > 0 then perform web.sec(a.id, 'others', jsonb_build_object('count', n)); perform web.say(a.id, 'devices', 'devices:' || a.id || ':' || clock_timestamp(), jsonb_build_object('count', n, 'at', to_char(web.now_dxb(), 'DD/MM/YYYY HH24:MI'))); end if;
  return jsonb_build_object('ok', true, 'count', n); end $$;
create or replace function public.web_security(p_s text) returns jsonb language plpgsql security definer set search_path to 'web', 'public' as $$
declare a web.accounts := web.need(p_s); begin
  return jsonb_build_object('ok', true, 'devices', coalesce((select jsonb_agg(jsonb_build_object('me', token_hash = web.hash(p_s), 'ua', ua, 'since', created_at, 'last', last_at) order by token_hash = web.hash(p_s) desc, last_at desc) from (select * from web.sessions where account_id = a.id and expires_at > now() order by last_at desc limit 20) s), '[]'::jsonb),
    'activity', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'ua', ua, 'count', detail -> 'count', 'at', at) order by id desc) from (select * from web.security_log where account_id = a.id order by id desc limit 12) l), '[]'::jsonb),
    'pw_min', coalesce((web.cfg('register') ->> 'pw_min')::int, 8)); end $$;
revoke all on function public.web_logout_others(text), public.web_security(text) from public; grant execute on function public.web_logout_others(text), public.web_security(text) to anon, authenticated;
do $$ begin
  perform pg_temp.patch('web.open_session(bigint,boolean)'::regprocedure, 'where id = p_account; return t;', 'where id = p_account; perform web.sec(p_account, ''login''); return t;');
  perform pg_temp.patch('public.web_password(text,text,text)'::regprocedure, 'perform web.say(a.id, ''password''', 'perform web.sec(a.id, ''password''); perform web.say(a.id, ''password''');
  perform pg_temp.patch('public.web_reset(text,text,text)'::regprocedure, 'perform web.say(a.id, ''password''', 'perform web.sec(a.id, ''reset''); perform web.say(a.id, ''password''');
  perform pg_temp.patch('public.web_password(text,text,text)'::regprocedure, 'e := web.pw_error(p_new);', 'if p_new = p_old then return web.fail(''password'', ''The new password must be different from the current one.''); end if; e := web.pw_error(p_new);');
  perform pg_temp.patch('web.profile_json(web.accounts)'::regprocedure, '''class'', c.category) from', '''class'', c.category, ''waiting'', (select q.data -> ''profile'' from web.requests q where q.account_id = a.id and q.status = ''pending'' and q.data ? ''profile'' order by q.id desc limit 1)) from');
  -- gender, date of birth and email: changed at once while nothing is verified, else our team approves the change (as for the name)
  perform pg_temp.patch('public.web_profile(text,jsonb)'::regprocedure, 'if wait <> ''{}''::jsonb then insert', 'if d ->> ''gender'' in (''male'', ''female'') and d ->> ''gender'' is distinct from lower(c.gender) then if fixed then wait := wait || jsonb_build_object(''gender'', d ->> ''gender''); else update cu.customers set gender = d ->> ''gender'', updated_at = now(), updated_by = ''website'' where id = c.id; end if; end if;
  if d ->> ''dob'' ~ ''^\d{4}-\d{2}-\d{2}$'' and (d ->> ''dob'')::date is distinct from c.dob then if (d ->> ''dob'')::date > web.now_dxb()::date - interval ''18 years'' or (d ->> ''dob'')::date < ''1915-01-01'' then return web.fail(''dob'', ''Enter your correct date of birth.''); end if; if fixed then wait := wait || jsonb_build_object(''dob'', d ->> ''dob''); else update cu.customers set dob = (d ->> ''dob'')::date, updated_at = now(), updated_by = ''website'' where id = c.id; end if; end if;
  if nullif(btrim(d ->> ''email''), '''') is not null and lower(btrim(d ->> ''email'')) <> lower(a.email) then if btrim(d ->> ''email'') !~ ''^[^@\s]+@[^@\s]+\.[^@\s]{2,}$'' then return web.fail(''email'', ''Enter a valid email address.''); end if; if exists (select 1 from web.accounts z where lower(z.email) = lower(btrim(d ->> ''email'')) and z.id <> a.id) then return web.fail(''email'', ''This email address can not be used.''); end if; wait := wait || jsonb_build_object(''email'', lower(btrim(d ->> ''email''))); end if;
  if wait <> ''{}''::jsonb then insert');
  perform pg_temp.patch('public.web_profile(text,jsonb)'::regprocedure, '''Customer asks to correct the name'', jsonb_build_object(''customer'', c.name, ''text'', wait ->> ''name'')', '''Customer asks to correct the profile'', jsonb_build_object(''customer'', c.name, ''text'', (select string_agg(k || '': '' || v, '' · '') from jsonb_each_text(wait) x(k, v)))');
  perform pg_temp.patch('public.wcc_done(uuid,text,bigint,text)'::regprocedure, 'if p_kind = ''approve'' and q.data #>> ''{profile,name}'' is not null then', 'if p_kind = ''approve'' and q.data -> ''profile'' ?| array[''gender'', ''dob'', ''email''] then
      if q.data #>> ''{profile,email}'' is not null then if exists (select 1 from web.accounts z where lower(z.email) = lower(q.data #>> ''{profile,email}'') and z.id <> a.id) then raise exception ''Another account uses this email address.''; end if; update web.accounts set email = q.data #>> ''{profile,email}'', email_verified_at = null, updated_at = now() where id = a.id; end if;
      update cu.customers set gender = coalesce(q.data #>> ''{profile,gender}'', gender), dob = coalesce((q.data #>> ''{profile,dob}'')::date, dob), email = coalesce(q.data #>> ''{profile,email}'', email), updated_at = now(), updated_by = u.username where id = a.customer_id;
      perform cu.log(u.username, ''customer'', a.customer_id, a.customer_id, null, ''updated'', ''Profile corrected at the customer''''s request (website)'', q.data); end if; if p_kind = ''approve'' and q.data #>> ''{profile,name}'' is not null then');
end $$;

-- ---------------------------------------------------------------------
-- 5. Invoices and receipts of the customer: the records of PRS, nothing calculated again
-- ---------------------------------------------------------------------
create or replace function web.inv_state(p_total numeric, p_paid numeric) returns text language sql immutable as $$ select case when p_total <= 0 then 'credit' when p_paid >= p_total - 0.005 then 'paid' when p_paid > 0.005 then 'part' else 'unpaid' end $$;
revoke all on function web.inv_state(numeric, numeric) from public;
do $$ begin
  perform pg_temp.patch('public.web_account(text)'::regprocedure, '''vat'', i.vat, ''total'', i.total) x from ra.invoices i left join', '''vat'', i.vat, ''total'', i.total, ''kind'', i.kind, ''car'', coalesce(g.vehicle, r.vehicle) ->> ''make'' || '' '' || (coalesce(g.vehicle, r.vehicle) ->> ''model''), ''ref'', coalesce(g.agreement_no, r.contract_no, r.res_no), ''paid'', pd.s, ''state'', web.inv_state(i.total, pd.s)) x from ra.invoices i left join lateral (select coalesce(sum(p.amount), 0) s from ra.payments p where p.invoice_id = i.id and p.status = ''posted'') pd on true left join');
end $$;
create or replace function public.web_invoice(p_s text, p_kind text, p_no text) returns jsonb language plpgsql security definer set search_path to 'web', 'ra', 'cu', 'public' as $$
declare a web.accounts := web.need(p_s); i ra.invoices; g ra.agreements; r ra.reservations; pd numeric; x jsonb; rc jsonb; begin
  if p_kind = 'receipt' then
    select z.id, z.agreement_id, z.reservation_id into i.id, i.agreement_id, i.reservation_id from ra.payments z where z.receipt_no = p_no and z.status = 'posted' and z.kind <> 'deposit_refund' order by z.id limit 1;
  else select * into i from ra.invoices where invoice_no = p_no and status = 'issued' and deleted_at is null; end if;
  select * into g from ra.agreements where id = i.agreement_id; if g.id is not null then select * into r from ra.reservations where agreement_id = g.id order by id limit 1; else select * into r from ra.reservations where id = i.reservation_id; end if;
  if i.id is null or coalesce(g.customer_id, r.customer_id) is distinct from a.customer_id then return web.fail('gone', 'This document was not found.'); end if;   -- only the customer's own
  x := jsonb_build_object('agreement_no', g.agreement_no, 'contract_no', r.contract_no, 'res_no', r.res_no, 'open_at', coalesce(g.open_at, r.open_at), 'close_at', coalesce(g.close_at, r.close_at), 'free_days', coalesce(to_jsonb(g) -> 'free_days', to_jsonb(r) -> 'free_days'),
    'customer', (select jsonb_build_object('name', s ->> 'name', 'mobile', s ->> 'mobile', 'email', s ->> 'email', 'address', s ->> 'address') from (select coalesce(g.customer, r.customer) s) q), 'company', (select case when s ->> 'name' is not null then jsonb_build_object('name', s ->> 'name', 'trn', s ->> 'trn', 'address', s ->> 'address', 'email', s ->> 'email') end from (select coalesce(g.company, r.company) s) q),
    'vehicle', (select jsonb_build_object('plate', s ->> 'plate', 'make', s ->> 'make', 'model', s ->> 'model', 'model_year', s ->> 'model_year') from (select coalesce(g.vehicle, r.vehicle) s) q),
    'renewals', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'invoice_id', w.invoice_id, 'status', w.status, 'from_at', w.from_at, 'to_at', w.to_at)) from ra.renewals w where w.agreement_id = g.id), '[]'::jsonb),
    'deposit', coalesce(g.deposit, r.deposit), 'deposit_held', (select coalesce(sum(case when p.kind = 'deposit_refund' then -p.amount else p.amount end), 0) from ra.payments p where p.status = 'posted' and p.kind in ('deposit', 'deposit_refund') and (p.agreement_id = g.id or p.reservation_id = r.id)),
    'invoices', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'invoice_no', v.invoice_no, 'kind', v.kind, 'status', v.status, 'lines', v.lines, 'subtotal', v.subtotal, 'vat', v.vat, 'total', v.total, 'period_from', v.period_from, 'period_to', v.period_to, 'head', v.head) order by v.id) from ra.invoices v where v.status = 'issued' and v.deleted_at is null and (v.agreement_id = g.id or v.reservation_id = r.id)), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'kind', p.kind, 'amount', p.amount, 'status', p.status, 'invoice_id', p.invoice_id, 'paid_at', p.paid_at, 'method', p.method, 'receipt_no', p.receipt_no, 'note', case when p.invoice_id is not null then p.note end) order by p.id) from ra.payments p where p.status = 'posted' and (p.agreement_id = g.id or p.reservation_id = r.id)), '[]'::jsonb));
  if p_kind = 'receipt' then
    select jsonb_build_object('receipt_no', p_no, 'paid_at', max(p.paid_at), 'method', min(p.method), 'total', sum(p.amount), 'lines', jsonb_agg(jsonb_build_object('kind', p.kind, 'amount', p.amount, 'status', p.status, 'invoice_no', coalesce(v.invoice_no, ''), 'head', v.head) order by p.id)) into rc from ra.payments p left join ra.invoices v on v.id = p.invoice_id where p.receipt_no = p_no and p.status = 'posted' and p.kind <> 'deposit_refund' and (p.agreement_id = g.id or p.reservation_id = r.id);
    return jsonb_build_object('ok', true, 'kind', 'receipt', 'receipt', rc, 'rental', x); end if;
  select coalesce(sum(p.amount), 0) into pd from ra.payments p where p.invoice_id = i.id and p.status = 'posted';
  return jsonb_build_object('ok', true, 'kind', 'invoice', 'invoice', (to_jsonb(i) - array['created_by', 'void_by', 'revised_by', 'deleted_by', 'delete_reason', 'legacy_no', 'void_reason', 'rev', 'revised_at']), 'rental', x, 'paid', pd, 'state', web.inv_state(i.total, pd));
end $$;
revoke all on function public.web_invoice(text, text, text) from public; grant execute on function public.web_invoice(text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 6. Photos: "Use custom vehicle gallery only", hidden default photos, one order for both
-- ---------------------------------------------------------------------
/* models that show their own photos already keep showing only these */
update web.groups g set gallery = '{"own": true}'::jsonb where g.gallery = '{}'::jsonb and exists (select 1 from web.media m where m.group_id = g.id and m.status = 'live');
create or replace function public.wcc_gallery(p_token uuid, p_id bigint, p_data jsonb) returns jsonb language plpgsql security definer set search_path to 'web', 'dw', 'public' as $$
declare u dw.app_users; o web.groups; n jsonb; k text; i int := 0; begin u := web.staff(p_token, 'web.photos', 'edit'); select * into o from web.groups where id = p_id for update; if o.id is null then raise exception 'Listing not found.'; end if;
  n := o.gallery || jsonb_strip_nulls(jsonb_build_object('own', case when jsonb_typeof(p_data -> 'own') = 'boolean' then p_data -> 'own' end,
    'hide', case when jsonb_typeof(p_data -> 'hide') = 'array' then (select coalesce(jsonb_agg(distinct x), '[]'::jsonb) from jsonb_array_elements_text(p_data -> 'hide') x where x ~ '^[a-z0-9-]{1,80}$') end,
    'order', case when jsonb_typeof(p_data -> 'order') = 'array' then (select coalesce(jsonb_agg(x), '[]'::jsonb) from (select x from jsonb_array_elements_text(p_data -> 'order') with ordinality z(x, ord) where x ~ '^[a-z0-9-]{1,80}$' order by ord limit 60) q) end));
  insert into web.versions (kind, ref, value, username) values ('gallery', o.id::text, o.gallery, u.username);
  update web.groups set gallery = n, updated_at = now(), updated_by = u.username where id = o.id;
  for k in select x from jsonb_array_elements_text(coalesce(p_data -> 'order', '[]'::jsonb)) x where x ~ '^m\d+$' loop i := i + 10; update web.media set sort = i, updated_at = now() where id = substr(k, 2)::bigint and group_id = o.id; end loop;
  perform web.note(u.username, 'photo gallery changed', o.name, o.gallery, n); return jsonb_build_object('ok', true, 'gallery', n); end $$;
revoke all on function public.wcc_gallery(uuid, bigint, jsonb) from public; grant execute on function public.wcc_gallery(uuid, bigint, jsonb) to anon, authenticated;
do $$ begin   -- the limit counts what is shown; several photos can be added at once
  perform pg_temp.patch('public.wcc_media_add(uuid,jsonb,text,text)'::regprocedure, '>= 12 then raise exception ''A car can have 12 photos. Remove one first.''', '>= 20 then raise exception ''A car can have 20 photos. Remove one first.''');
end $$;

commit;
notify pgrst, 'reload schema';

-- For your information only (nothing is changed): open reservations whose weekly / monthly rate looks like a price per day.
-- They keep their price until somebody corrects them in PRS (Reservations → Edit).
select r.res_no as "Reservation to check", r.customer ->> 'name' as "Customer", concat_ws(' ', r.vehicle ->> 'make', r.vehicle ->> 'model', r.vehicle ->> 'plate') as "Vehicle",
       to_char(r.open_at, 'DD/MM/YYYY') as "From", to_char(r.close_at, 'DD/MM/YYYY') as "To", r.rate_basis as "Basis", r.rate as "Rate in the reservation",
       case r.rate_basis when 'week' then vc.pack('week', v.rate_weekly, v.rate_daily, v.rate_monthly) else vc.pack('month', v.rate_monthly, v.rate_daily, v.rate_weekly) end as "Rate from now on"
  from ra.reservations r join vc.vehicles v on v.id = r.vehicle_id
 where r.status in ('pending', 'confirmed') and r.rate_basis in ('week', 'month') and r.rate = case r.rate_basis when 'week' then v.rate_weekly else v.rate_monthly end
   and r.rate <> case r.rate_basis when 'week' then vc.pack('week', v.rate_weekly, v.rate_daily, v.rate_monthly) else vc.pack('month', v.rate_monthly, v.rate_daily, v.rate_weekly) end
 order by r.id desc;
