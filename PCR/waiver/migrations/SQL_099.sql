-- =====================================================================
-- SQL_099 — PRS v136 · Website: one listing for each model year
-- Run after SQL_098. It can be run again. It deletes no record and changes no price, reservation, customer or vehicle.
--
-- Until now cars of the same make and model shared one listing ("Kia Pegas 2022–2025"). Now every model year is a listing of its own
-- ("Kia Pegas 2022", "Kia Pegas 2025"): own photo, own daily / weekly / monthly rate (from the cars of that year in the Vehicles Center),
-- own availability, own booking. Cars share a listing only when make, model, model year and the rental specifications
-- (transmission, fuel, seats — when they are entered in the Vehicles Center) are the same.
--  · Existing listings are divided once: the listing keeps the model year of most of its cars; the other years get a copy
--    (texts, seats, settings). The state before is kept under Website → Cars → History.
--  · Offers and price rules made for a model count for all its model years. Bookings point to the model year of the reserved car.
--  · A new car joins its listing by itself. A new model year of a model that is on the website gets its listing by itself, with a notification.
-- =====================================================================

begin;

-- ---------- small helpers ----------
create or replace function web.base_name(p text) returns text language sql immutable as $$ select btrim(regexp_replace(btrim(coalesce(p, '')), '\s+20\d\d$', '')) $$;
create or replace function web.spec_differs(a text, b text) returns boolean language sql immutable as $$
  select coalesce(left(replace(lower(btrim(a)), 'gasoline', 'petrol'), 4) <> left(replace(lower(btrim(b)), 'gasoline', 'petrol'), 4) and btrim(a) <> '' and btrim(b) <> '', false) $$;
/* can this car share the listing with the cars that are in it? A specification that is not entered never separates cars. */
create or replace function web.same_spec(p_group bigint, p_vehicle bigint) returns boolean language sql stable security definer set search_path to 'web', 'vc' as $$
  select not exists (select 1 from web.group_vehicles gv join vc.vehicles o on o.id = gv.vehicle_id join vc.vehicles v on v.id = p_vehicle
    where gv.group_id = p_group and o.id <> v.id and (web.spec_differs(o.transmission, v.transmission) or web.spec_differs(o.fuel_type, v.fuel_type) or coalesce(o.seats <> v.seats, false))) $$;
create or replace function web.free_slug(p text, p_id bigint default null) returns text language plpgsql stable security definer set search_path to 'web' as $$
declare s text := web.slugify(p); i int := 1; begin while exists (select 1 from web.groups where slug = s || case when i > 1 then '-' || i else '' end and id is distinct from p_id) loop i := i + 1; end loop; return s || case when i > 1 then '-' || i else '' end; end $$;

/* a listing for another model year (or specification) with the texts and settings of an existing one */
create or replace function web.copy_listing(p_from bigint, p_name text, p_name_ar text, p_year int, p_user text) returns bigint language plpgsql security definer set search_path to 'web', 'public' as $$
declare n bigint; begin
  insert into web.groups (slug, keys, year_min, year_max, make, name, name_ar, body, category, transmission, fuel, seats, doors, luggage, description, description_ar, features, features_ar, faqs, status, featured, sort, bookable, display, min_days, max_days, blocks, seo, gallery, created_by)
    select web.free_slug(p_name), g.keys, p_year, p_year, g.make, p_name, nullif(p_name_ar, ''), g.body, g.category, g.transmission, g.fuel, g.seats, g.doors, g.luggage, g.description, g.description_ar, g.features, g.features_ar, g.faqs, g.status, false, g.sort, g.bookable, g.display, g.min_days, g.max_days, g.blocks, '{}'::jsonb, '{}'::jsonb, p_user
      from web.groups g where g.id = p_from returning id into n;
  update web.promos set group_ids = group_ids || n where p_from = any (group_ids) and not n = any (group_ids);          -- an offer for the model counts for every model year
  update web.price_rules set group_ids = group_ids || n where p_from = any (group_ids) and not n = any (group_ids);
  return n; end $$;

-- ---------- every car finds the listing of its make, model, model year and specification ----------
create or replace function web.match_vehicle(p_vehicle bigint) returns bigint language plpgsql security definer set search_path to 'web', 'vc', 'public' as $$
declare v vc.vehicles; g bigint; kk text; rf record; src web.groups; nm text; na text; add_ text := ''; o record; cur web.group_vehicles; begin
  select * into v from vc.vehicles where id = p_vehicle; if v.id is null then return null; end if;
  select * into cur from web.group_vehicles where vehicle_id = v.id;
  -- a car put into a listing by hand stays there, as long as the model year is the same
  if cur.manual and not exists (select 1 from web.groups w where w.id = cur.group_id and w.year_min is not null and v.model_year is not null and w.year_min <> v.model_year) then return cur.group_id; end if;
  if v.status in ('sold', 'stolen', 'total_loss') or btrim(coalesce(v.make, '')) = '' or btrim(coalesce(v.model, '')) = '' then delete from web.group_vehicles where vehicle_id = v.id and not manual; return null; end if;
  kk := web.mkey(v.make, v.model);
  select w.id into g from web.groups w where kk = any (w.keys) and w.status <> 'archived' and w.year_min is not distinct from v.model_year and w.year_max is not distinct from v.model_year and web.same_spec(w.id, v.id)
    order by (w.id = cur.group_id) desc nulls last, (select count(*) from web.group_vehicles x where x.group_id = w.id) desc, w.id limit 1;
  if g is null then
    -- the nearest listing of the same model gives the texts; the same model year first
    select w.* into src from web.groups w where kk = any (w.keys) and w.status <> 'archived' order by (w.year_min is not distinct from v.model_year) desc, (w.status = 'published') desc, abs(coalesce(w.year_min, 0) - coalesce(v.model_year, 0)), w.id limit 1;
    select * into rf from web.ref() r where r.k = kk;
    nm := coalesce(web.base_name(src.name), rf.name, initcap(lower(btrim(v.make))) || ' ' || initcap(lower(btrim(v.model)))); na := coalesce(nullif(web.base_name(src.name_ar), ''), rf.name_ar);
    if src.id is not null and src.year_min is not distinct from v.model_year then       -- same model year, other specification: it is part of the name
      select x.transmission t, x.fuel_type f, x.seats s into o from web.group_vehicles gv join vc.vehicles x on x.id = gv.vehicle_id where gv.group_id = src.id and x.id <> v.id and (web.spec_differs(x.transmission, v.transmission) or web.spec_differs(x.fuel_type, v.fuel_type) or coalesce(x.seats <> v.seats, false)) limit 1;
      add_ := concat(case when web.spec_differs(o.t, v.transmission) then ' ' || initcap(lower(btrim(v.transmission))) end, case when web.spec_differs(o.f, v.fuel_type) then ' ' || initcap(lower(btrim(v.fuel_type))) end, case when o.s <> v.seats then ' ' || v.seats || ' seats' end);
      nm := regexp_replace(nm, '\s+20\d\d\s.*$', '');
    end if;
    nm := nm || add_ || coalesce(' ' || v.model_year, ''); na := na || add_ || coalesce(' ' || v.model_year, '');
    if src.id is not null then
      g := web.copy_listing(src.id, nm, na, v.model_year, 'automatic');
      update web.groups set transmission = coalesce(nullif(initcap(lower(btrim(v.transmission))), ''), transmission), fuel = coalesce(nullif(initcap(lower(btrim(v.fuel_type))), ''), fuel), seats = coalesce(v.seats, seats), status = case when v.model_year is null then 'draft' else status end, keys = case when kk = any (keys) then keys else keys || kk end where id = g;
      perform web.staff_event('model:' || g, 'model', 'New listing: ' || nm, jsonb_build_object('text', case when src.status = 'published' and v.model_year is not null then 'A new model year of a model that is on the website. It is published with the rates of the Vehicles Center. Check the photo and the text.' else 'A draft listing was prepared. Check it, then publish it.' end), null, null, 'website/#/cars/' || g);
    else
      insert into web.groups (slug, keys, year_min, year_max, make, name, name_ar, body, category, seats, doors, luggage, created_by)
      values (web.free_slug(nm), array[kk], v.model_year, v.model_year, coalesce(rf.make, initcap(lower(btrim(v.make)))), nm, na, coalesce(rf.body, 'sedan'), coalesce(rf.category, 'economy'), coalesce(v.seats, rf.seats), rf.doors, rf.luggage, 'automatic') returning id into g;
      perform web.staff_event('model:' || g, 'model', 'New model in the fleet: ' || nm, jsonb_build_object('text', 'A draft listing was prepared. Add the price and photos, then publish it.'), null, null, 'website/#/cars/' || g);
    end if;
  end if;
  insert into web.group_vehicles (vehicle_id, group_id) values (v.id, g) on conflict (vehicle_id) do update set group_id = excluded.group_id, manual = false, at = now() where web.group_vehicles.group_id <> excluded.group_id;
  return g;
end $$;
drop trigger if exists web_vehicle on vc.vehicles;
create trigger web_vehicle after insert or update of make, model, model_year, status, transmission, fuel_type, seats on vc.vehicles for each row execute function web.on_vehicle();

-- ---------- divide the listings that hold several model years ----------
create or replace function web.split_years() returns int language plpgsql security definer set search_path to 'web', 'vc', 'ra', 'public' as $$
declare g web.groups; y record; top int; n int := 0; k bigint; nm text; na text; ys int; begin
  for g in select * from web.groups where status <> 'archived' order by id loop
    select count(distinct v.model_year) into ys from web.group_vehicles gv join vc.vehicles v on v.id = gv.vehicle_id where gv.group_id = g.id and v.model_year is not null;
    if ys = 0 or (ys = 1 and g.year_min is not null and g.year_min = g.year_max and exists (select 1 from web.group_vehicles gv join vc.vehicles v on v.id = gv.vehicle_id where gv.group_id = g.id and v.model_year = g.year_min)) then continue; end if;
    select v.model_year into top from web.group_vehicles gv join vc.vehicles v on v.id = gv.vehicle_id where gv.group_id = g.id and v.model_year is not null group by 1 order by (v.model_year = g.year_min and g.year_min = g.year_max) desc nulls last, count(*) desc, 1 desc limit 1;
    nm := web.base_name(g.name); na := nullif(web.base_name(g.name_ar), '');
    insert into web.versions (kind, ref, value, username) values ('car', g.id::text, to_jsonb(g), 'SQL_099');
    update web.groups set name = nm || ' ' || top, name_ar = na || ' ' || top, slug = web.free_slug(web.base_name(replace(g.slug, '-', ' ')) || ' ' || top, g.id), year_min = top, year_max = top, updated_at = now(), updated_by = 'SQL_099' where id = g.id;
    for y in select v.model_year yr from web.group_vehicles gv join vc.vehicles v on v.id = gv.vehicle_id where gv.group_id = g.id and v.model_year is not null and v.model_year <> top group by 1 order by 1 desc loop
      select id into k from web.groups where status <> 'archived' and id <> g.id and year_min = y.yr and year_max = y.yr and web.base_name(name) = nm and keys && g.keys limit 1;
      if k is null then k := web.copy_listing(g.id, nm || ' ' || y.yr, na || ' ' || y.yr, y.yr, 'SQL_099'); end if;
      update web.group_vehicles gv set group_id = k, at = now() from vc.vehicles v where v.id = gv.vehicle_id and gv.group_id = g.id and v.model_year = y.yr;
      n := n + 1;
    end loop;
  end loop;
  -- cars without a model year or with another specification
  perform web.match_vehicle(id) from vc.vehicles;
  -- a photo of one car goes with this car; a booking belongs to the model year of its reserved car
  update web.media m set group_id = gv.group_id from web.group_vehicles gv, web.groups a, web.groups b where m.vehicle_id = gv.vehicle_id and a.id = m.group_id and b.id = gv.group_id and a.id <> b.id and a.keys && b.keys;
  update web.bookings w set group_id = gv.group_id from ra.reservations r, web.group_vehicles gv, web.groups a, web.groups b where r.id = w.reservation_id and gv.vehicle_id = r.vehicle_id and a.id = w.group_id and b.id = gv.group_id and a.id <> b.id and a.keys && b.keys;
  return n; end $$;

-- ---------- the public content: newest model year first; the year also when no car of it is free or in the fleet ----------
do $go$
declare f text; n text;
begin
  f := replace(pg_get_functiondef('web.bundle(boolean)'::regprocedure), E'\r', '');
  if position('web.base_name' in f) = 0 then n := replace(f, 'order by g.featured desc, g.sort, g.name)', 'order by g.featured desc, g.sort, web.base_name(g.name), g.year_max desc nulls last, g.name)'); if n = f then raise exception 'web.bundle has another form than expected.'; end if; execute n; end if;
  f := replace(pg_get_functiondef('web.group_json(web.groups, text)'::regprocedure), E'\r', '');
  if position('g.year_max' in f) = 0 then n := replace(replace(f, '''years'', (select case', '''years'', coalesce((select case'), 'v.status not in (''sold'', ''inactive'')) q), ''year'', (select max(v.model_year)', 'v.status not in (''sold'', ''inactive'')) q), g.year_max::text), ''year'', coalesce(g.year_max, (select max(v.model_year)');
    n := replace(n, 'where gv.group_id = g.id and v.status not in (''sold'', ''inactive'')),', 'where gv.group_id = g.id and v.status not in (''sold'', ''inactive''))),'); if n = f or position('g.year_max::text' in n) = 0 then raise exception 'web.group_json has another form than expected.'; end if; execute n; end if;
  -- staff can not put different model years together again
  f := replace(pg_get_functiondef('public.wcc_car_do(uuid, bigint, text, jsonb)'::regprocedure), E'\r', '');
  if position('model year' in f) = 0 then
    n := replace(f, 'then raise exception ''Choose the listing to join.''; end if;', 'then raise exception ''Choose the listing to join.''; end if; if t.year_min is distinct from g.year_min then raise exception ''These are different model years. Every model year has its own listing.''; end if;');
    n := replace(n, 'elsif p_action = ''add'' then insert', 'elsif p_action = ''add'' then if g.year_min is not null and exists (select 1 from vc.vehicles v where v.id = any (ids) and v.model_year is distinct from g.year_min) then raise exception ''This listing is for the model year %. Cars of another model year have their own listing.'', g.year_min; end if; insert');
    n := replace(n, 'insert into web.groups (slug, make, name, name_ar, body, category, transmission, fuel, seats, doors, luggage, description, description_ar, created_by) values (web.slugify(p_data ->> ''name''), g.make,', 'insert into web.groups (year_min, year_max, slug, make, name, name_ar, body, category, transmission, fuel, seats, doors, luggage, description, description_ar, created_by) values (g.year_min, g.year_max, web.free_slug(p_data ->> ''name''), g.make,');
    if length(n) < length(f) + 300 then raise exception 'wcc_car_do has another form than expected.'; end if; execute n; end if;
end $go$;

do $go$ begin
  if not exists (select 1 from web.settings where key = 'by_year') then perform web.split_years(); insert into web.settings (key, value) values ('by_year', jsonb_build_object('at', now())); end if;
end $go$;

revoke all on function web.base_name(text), web.spec_differs(text, text), web.same_spec(bigint, bigint), web.free_slug(text, bigint), web.copy_listing(bigint, text, text, int, text), web.match_vehicle(bigint), web.split_years() from public;
notify pgrst, 'reload schema';
commit;
