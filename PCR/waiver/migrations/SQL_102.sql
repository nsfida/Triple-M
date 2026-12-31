-- =====================================================================
-- PRS · SQL_102 (v139) · Delivery and return on Sundays, Google reviews also on car and local pages
-- Run once in Supabase → SQL Editor, after SQL_101. It can be run again without harm.
-- Additive: two settings, three functions extended, a few sentences about delivery times. Nothing is deleted.
-- A setting or a text that you changed yourself is left alone.
-- =====================================================================
begin;

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_mark text) returns void language plpgsql as $$
declare f text := replace(pg_get_functiondef(p_fn), E'\r', ''); begin
  if position(p_mark in f) > 0 then return; end if;
  if position(p_from in f) = 0 then raise exception 'SQL_102: % has another form than expected. Nothing was changed. Please send this message.', p_fn; end if;
  execute replace(f, p_from, p_to); end $$;

-- 1. The office may be closed on a weekday while cars are still delivered and returned (hours.closed_days). Holidays entered as "Closed" stay closed.
select pg_temp.patch('web.slot_error(timestamp without time zone, boolean)',
  $a$(extract(isodow from p_at)::int::text) ->> 1; end if;$a$,
  $b$(extract(isodow from p_at)::int::text) ->> 1;
    if o is null and coalesce((h #>> '{closed_days,on}')::boolean, false) then o := h #>> '{closed_days,from}'; c := h #>> '{closed_days,to}'; end if; end if;$b$, 'closed_days');
select pg_temp.patch('public.wcc_setting(uuid, text, jsonb, boolean, text)',
  $a$  if not p_publish then update web.settings set draft$a$,
  $b$  if p_key = 'hours' and coalesce((p_value #>> '{closed_days,on}')::boolean, false) and coalesce((p_value #>> '{closed_days,to}')::time <= (p_value #>> '{closed_days,from}')::time, true) then raise exception 'Delivery on days when the office is closed: enter from and until, the end after the start.'; end if;
  if not p_publish then update web.settings set draft$b$, 'closed_days');
update web.settings set value = value || '{"closed_days": {"on": true, "from": "09:00", "to": "19:00"}}'::jsonb,
  draft = case when draft is null then null else draft || '{"closed_days": {"on": true, "from": "09:00", "to": "19:00"}}'::jsonb end, updated_by = 'SQL_102', updated_at = now()
  where key = 'hours' and not value ? 'closed_days';

-- 2. A chosen review whose words are not entered yet can be shown as a direct link to Google (no name, no stars, no words are shown for it).
--    Off at first: PRS → Website → Google Reviews → "Show a direct Google link …". Complete reviews are always shown as full cards with their own link.
select pg_temp.patch('web.review_public()',
  $a$      'list', coalesce(($a$,
  $b$      'waiting', case when coalesce((v ->> 'links')::boolean, false) then coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'url', r.url) order by r.sort, r.id)
        from web.reviews r where r.removed_at is null and r.source = 'manual' and r.url <> '' and web.review_ready(r) <> ''), '[]'::jsonb) else '[]'::jsonb end,
      'list', coalesce(($b$, '''waiting''');
update web.settings set value = value || '{"links": false}'::jsonb, updated_by = 'SQL_102', updated_at = now() where key = 'reviews' and not value ? 'links';
update web.settings set value = jsonb_set(value, '{show,pages}', 'true'), updated_by = 'SQL_102', updated_at = now() where key = 'reviews' and value ? 'show' and not (value -> 'show') ? 'pages';

-- 3. Sentences that said "Monday to Saturday" about delivery. The opening hours of the office are not touched.
create or replace function pg_temp.txt(p_slug text, p_from text, p_to text) returns void language sql as $$
  update web.pages set body = replace(body, p_from, p_to), body_ar = replace(body_ar, p_from, p_to), faqs = replace(faqs::text, p_from, p_to)::jsonb, updated_by = 'SQL_102', updated_at = now()
   where slug = p_slug and (position(p_from in body) > 0 or position(p_from in body_ar) > 0 or position(p_from in faqs::text) > 0) $$;
select pg_temp.txt('how-it-works', 'Pick a delivery time from Monday to Saturday, 9:00 AM to 7:00 PM, and an address', 'Pick a delivery time on any day of the week, 9:00 AM to 7:00 PM, and an address');
select pg_temp.txt('how-it-works', 'حدد وقت التسليم من الاثنين إلى السبت بين 9 صباحاً و7 مساءً', 'حدد وقت التسليم في أي يوم من أيام الأسبوع بين 9 صباحاً و7 مساءً');
select pg_temp.txt('car-rental-dubai-marina', '| When | Monday to Saturday, 9:00 AM to 7:00 PM | The same hours |', '| When | Every day, 9:00 AM to 7:00 PM, booked in advance | The same hours |');
select pg_temp.txt('car-rental-dubai-marina', '| الوقت | من الاثنين إلى السبت، 9 صباحاً حتى 7 مساءً | الأوقات نفسها |', '| الوقت | كل يوم، 9 صباحاً حتى 7 مساءً، بحجز مسبق | الأوقات نفسها |');
select pg_temp.txt('car-rental-dubai-airport', 'We hand over cars from Monday to Saturday between 9:00 AM and 7:00 PM. If you land at night or on a Sunday, take a taxi or the metro to your hotel and have the car brought there the next working day.', 'We hand over cars every day, Sundays included, between 9:00 AM and 7:00 PM. If you land at night, take a taxi or the metro to your hotel and have the car brought there the next day.');
select pg_temp.txt('car-rental-dubai-airport', 'نسلم السيارات من الاثنين إلى السبت بين 9 صباحاً و7 مساءً. إن وصلت ليلاً أو يوم الأحد فاستقل سيارة أجرة أو المترو إلى فندقك، ونوصل السيارة إليك في يوم العمل التالي.', 'نسلم السيارات كل يوم، بما في ذلك الأحد، بين 9 صباحاً و7 مساءً. إن وصلت ليلاً فاستقل سيارة أجرة أو المترو إلى فندقك، ونوصل السيارة إليك في اليوم التالي.');
select pg_temp.txt('car-rental-dubai-airport', 'No. Hand-overs are from Monday to Saturday, 9:00 AM to 7:00 PM. For a late flight we bring the car to your hotel or home on the next working day.', 'No. Hand-overs are every day, 9:00 AM to 7:00 PM. For a late flight we bring the car to your hotel or home on the next day.');
select pg_temp.txt('car-rental-dubai-airport', 'لا. التسليم من الاثنين إلى السبت بين 9 صباحاً و7 مساءً. وللرحلات المتأخرة نوصل السيارة إلى فندقك أو منزلك في يوم العمل التالي.', 'لا. التسليم كل يوم بين 9 صباحاً و7 مساءً. وللرحلات المتأخرة نوصل السيارة إلى فندقك أو منزلك في اليوم التالي.');
select pg_temp.txt('car-rental-delivery-dubai', 'home, hotel or office, from Monday to Saturday between 9:00 AM and 7:00 PM.', 'home, hotel or office, every day of the week between 9:00 AM and 7:00 PM.');
select pg_temp.txt('car-rental-delivery-dubai', 'أو مكتبك من الاثنين إلى السبت بين 9 صباحاً و7 مساءً.', 'أو مكتبك كل يوم من أيام الأسبوع بين 9 صباحاً و7 مساءً.');
select pg_temp.txt('car-rental-dubai-tourists', '(/car-rental-dubai-airport/), Monday to Saturday between 9:00 AM and 7:00 PM.', '(/car-rental-dubai-airport/), every day between 9:00 AM and 7:00 PM.');
select pg_temp.txt('car-rental-dubai-tourists', '(/car-rental-dubai-airport/) من الاثنين إلى السبت بين 9 صباحاً و7 مساءً.', '(/car-rental-dubai-airport/) كل يوم بين 9 صباحاً و7 مساءً.');
select pg_temp.txt(s, 'We are open Monday to Saturday, 9:00 AM to 7:00 PM, and closed on Sunday. The website takes bookings at any time.', 'We are open Monday to Saturday, 9:00 AM to 7:00 PM, and closed on Sunday. Booked cars are delivered and returned on Sundays too. The website takes bookings at any time.') from unnest(array['car-rental-jlt', 'faq']) s;
select pg_temp.txt(s, 'والأحد عطلة. ويستقبل الموقع الحجوزات في أي وقت.', 'والأحد عطلة المكتب، أما تسليم السيارات المحجوزة وإعادتها فمتاح يوم الأحد أيضاً. ويستقبل الموقع الحجوزات في أي وقت.') from unnest(array['car-rental-jlt', 'faq']) s;

insert into web.settings (key, value, updated_by) select 'sql_102', jsonb_build_object('at', now()), 'SQL_102' where not exists (select 1 from web.settings where key = 'sql_102');
commit;
notify pgrst, 'reload schema';
select 'SQL_102 is done' as result;
