-- =====================================================================
-- PRS · SQL_106 (v144) · Rentals and reservations follow the Customers Base
-- Run once in Supabase → SQL Editor, after SQL_105. It can be run again without harm.
--
-- Before: a rental kept the copy of the customer made when it was finalised, so a later correction in the Customers Base
--   (for example the date of birth) did not show on the rental.
-- Now: every change of a customer, an additional driver or a company is also made, at once, on
--     · the OPEN rentals and
--     · the pending / confirmed reservations of that customer.
--   It is written in the History of the rental (which field, before and after).
-- Not touched: closed and cancelled rentals, and the earlier versions of a rental (History): they show what was signed.
-- The copy as it was before each change is kept in ra.customer_sync. Nothing is deleted, no dates, prices or invoices change.
-- =====================================================================
begin;

-- the copy before and after each change (private: no access from the browser)
create table if not exists ra.customer_sync (
  id bigint generated always as identity primary key, kind text not null, ref_id bigint not null, part text not null, part_id bigint not null,
  before jsonb not null, changes jsonb not null, changed_by text, created_at timestamptz not null default now());
create index if not exists customer_sync_ref_idx on ra.customer_sync (kind, ref_id);
alter table ra.customer_sync enable row level security;
revoke all on ra.customer_sync from public;
do $$ begin if exists (select 1 from pg_roles where rolname = 'anon') then revoke all on ra.customer_sync from anon, authenticated; end if; end $$;

-- the saved copy with the details of today. p_live = the row of cu.customers / cu.companies, p_keys = the details a rental shows
create or replace function ra.party_live(p_old jsonb, p_live jsonb, p_keys text[]) returns jsonb language sql immutable set search_path to 'pg_catalog' as $$
  select p_old
    || coalesce((select jsonb_object_agg(k, p_live -> k) from jsonb_object_keys(p_live) k
         where (k = any (p_keys) or p_old ? k) and k not in ('id', 'mobile', 'whatsapp')), '{}'::jsonb)
    || case when nullif(p_live ->> 'mobile_no', '') is not null then jsonb_build_object('mobile', coalesce(p_live ->> 'mobile_cc', '') || (p_live ->> 'mobile_no')) else '{}'::jsonb end
    || case when not p_live ? 'whatsapp_no' then '{}'::jsonb
            when coalesce((p_live ->> 'whatsapp_same')::boolean, true) and nullif(p_live ->> 'mobile_no', '') is not null then jsonb_build_object('whatsapp', coalesce(p_live ->> 'mobile_cc', '') || (p_live ->> 'mobile_no'))
            when nullif(p_live ->> 'whatsapp_no', '') is not null then jsonb_build_object('whatsapp', coalesce(p_live ->> 'whatsapp_cc', '') || (p_live ->> 'whatsapp_no')) else '{}'::jsonb end $$;

-- what is different, as {"dob": ["1997-07-08", "1977-07-08"]}; empty and missing are the same; PRS's own working fields do not count
create or replace function ra.party_diff(p_old jsonb, p_new jsonb) returns jsonb language sql immutable set search_path to 'pg_catalog' as $$
  select coalesce(jsonb_object_agg(k, jsonb_build_array(p_old -> k, p_new -> k)), '{}'::jsonb) from jsonb_object_keys(p_new) k
   where coalesce(p_old ->> k, '') <> coalesce(p_new ->> k, '')
     and k not in ('search', 'mobile_cc', 'mobile_no', 'mobile_raw', 'whatsapp_cc', 'whatsapp_no', 'whatsapp_same', 'mobile_key', 'eid_key', 'passport_key', 'created_at', 'created_by', 'updated_at', 'updated_by',
       'notes', 'source', 'import_file', 'missing', 'complete', 'category_verified', 'archived', 'archived_at', 'archived_by', 'licence_check') $$;

-- the customer / driver / company with this number on all open rentals and reservations; gives back how many were changed
create or replace function ra.party_sync(p_part text, p_id bigint, p_by text, p_note text) returns int language plpgsql security definer set search_path to 'ra', 'cu', 'public' as $fn$
declare
  live jsonb; keys text[]; n int := 0; tb text; kd text; st text; x record; w jsonb; df jsonb; list jsonb; d jsonb; i int; label text;
begin
  if p_part = 'company' then
    select to_jsonb(c) into live from cu.companies c where c.id = p_id;
    keys := array['name', 'trn', 'trade_licence', 'address', 'email']; label := 'Company';
  else
    select to_jsonb(c) into live from cu.customers c where c.id = p_id;
    keys := array['name', 'email', 'dob', 'gender', 'nationality', 'residence_country', 'address', 'category', 'eid_no', 'eid_issue', 'eid_expiry', 'dl_no', 'dl_issue', 'dl_expiry', 'dl_country',
      'passport_no', 'passport_issue', 'passport_expiry', 'passport_country', 'idl_no', 'idl_issue', 'idl_expiry', 'idl_country']; label := case p_part when 'driver' then 'Additional driver' else 'Customer' end;
  end if;
  if live is null then return 0; end if;
  foreach tb in array array['agreements', 'reservations'] loop
    kd := case tb when 'agreements' then 'agreement' else 'reservation' end;
    st := case tb when 'agreements' then 'status = ''open''' else 'status in (''pending'', ''confirmed'')' end;
    if p_part = 'driver' then
      -- the list of additional drivers, when it is saved on the rental itself
      if not exists (select 1 from information_schema.columns where table_schema = 'ra' and table_name = tb and column_name = 'drivers' and data_type = 'jsonb') then continue; end if;
      for x in execute format('select id, drivers j from ra.%I where %s and jsonb_typeof(drivers) = ''array'' and drivers @> $1 for update', tb, st) using jsonb_build_array(jsonb_build_object('id', p_id)) loop
        list := '[]'::jsonb; df := '{}'::jsonb;
        for i in 0 .. jsonb_array_length(x.j) - 1 loop
          d := x.j -> i;
          if jsonb_typeof(d) = 'object' and d ->> 'id' = p_id::text then w := ra.party_live(d, live, keys); df := df || ra.party_diff(d, w); d := w; end if;
          list := list || jsonb_build_array(d);
        end loop;
        if df = '{}'::jsonb then continue; end if;
        execute format('update ra.%I set drivers = $1 where id = $2', tb) using list, x.id;
        insert into ra.customer_sync (kind, ref_id, part, part_id, before, changes, changed_by) values (kd, x.id, p_part, p_id, x.j, df, p_by);
        begin perform ra.log(kd, x.id, 'customer_details', label || ' ' || coalesce(live ->> 'name', '') || ': ' || p_note, df); exception when others then raise warning 'PRS history: %', sqlerrm; end;
        n := n + 1;
      end loop;
    else
      for x in execute format('select id, %1$I j from ra.%2$I where %3$s and %4$s for update', p_part, tb, st,
          case p_part when 'company' then 'jsonb_typeof(company) = ''object'' and company ->> ''id'' = $1::text' else 'customer_id = $1 and jsonb_typeof(customer) = ''object''' end) using p_id loop
        w := ra.party_live(x.j, live, keys); df := ra.party_diff(x.j, w);
        if df = '{}'::jsonb then continue; end if;
        execute format('update ra.%I set %I = $1 where id = $2', tb, p_part) using w, x.id;
        insert into ra.customer_sync (kind, ref_id, part, part_id, before, changes, changed_by) values (kd, x.id, p_part, p_id, x.j, df, p_by);
        begin perform ra.log(kd, x.id, 'customer_details', label || ': ' || p_note, df); exception when others then raise warning 'PRS history: %', sqlerrm; end;
        n := n + 1;
      end loop;
    end if;
  end loop;
  return n;
end $fn$;
revoke all on function ra.party_live(jsonb, jsonb, text[]), ra.party_diff(jsonb, jsonb), ra.party_sync(text, bigint, text, text) from public;

-- from now on by itself: whoever or whatever changes the customer (form, import, website profile, document upload)
create or replace function ra.party_follow() returns trigger language plpgsql security definer set search_path to 'ra', 'cu', 'public' as $fn$
declare nt text; begin
  if ra.party_diff(to_jsonb(old), to_jsonb(new)) = '{}'::jsonb
     and (to_jsonb(old) ->> 'mobile_no', to_jsonb(old) ->> 'mobile_cc') is not distinct from (to_jsonb(new) ->> 'mobile_no', to_jsonb(new) ->> 'mobile_cc')
     and (to_jsonb(old) ->> 'whatsapp_no', to_jsonb(old) ->> 'whatsapp_cc', to_jsonb(old) ->> 'whatsapp_same') is not distinct from (to_jsonb(new) ->> 'whatsapp_no', to_jsonb(new) ->> 'whatsapp_cc', to_jsonb(new) ->> 'whatsapp_same')
  then return null; end if;
  nt := 'details changed in the Customers Base' || coalesce(' by ' || nullif(new.updated_by, ''), '');
  begin   -- a problem here never stops the customer from being saved
    if tg_table_name = 'companies' then perform ra.party_sync('company', new.id, new.updated_by, nt);
    else perform ra.party_sync('customer', new.id, new.updated_by, nt); perform ra.party_sync('driver', new.id, new.updated_by, nt); end if;
  exception when others then raise warning 'PRS rentals do not follow customer %: %', new.id, sqlerrm; end;
  return null;
end $fn$;
revoke all on function ra.party_follow() from public;
drop trigger if exists customers_follow on cu.customers;
create trigger customers_follow after update on cu.customers for each row execute function ra.party_follow();
drop trigger if exists companies_follow on cu.companies;
create trigger companies_follow after update on cu.companies for each row execute function ra.party_follow();

-- now: all open rentals and reservations once (this also repairs the rentals whose customer was corrected before today)
create temp table sql106_done on commit drop as
with p as (select customer_id id, customer, company from ra.agreements where status = 'open' union all select customer_id, customer, company from ra.reservations where status in ('pending', 'confirmed')),
  c as (select distinct id from p where id is not null), m as (select distinct (company ->> 'id')::bigint id from p where jsonb_typeof(company) = 'object' and company ->> 'id' ~ '^\d+$')
select ra.party_sync('customer', c.id, 'SQL_106', 'brought up to date with the Customers Base') n from c
union all select ra.party_sync('company', m.id, 'SQL_106', 'brought up to date with the Customers Base') from m;
do $$ declare t text; r record; begin
  foreach t in array array['agreements', 'reservations'] loop
    if exists (select 1 from information_schema.columns where table_schema = 'ra' and table_name = t and column_name = 'drivers' and data_type = 'jsonb') then
      for r in execute format('select distinct (d ->> ''id'')::bigint id from ra.%I a, jsonb_array_elements(case when jsonb_typeof(a.drivers) = ''array'' then a.drivers else ''[]''::jsonb end) d where a.status in (''open'', ''pending'', ''confirmed'') and d ->> ''id'' ~ ''^\d+$''', t) loop
        insert into sql106_done select ra.party_sync('driver', r.id, 'SQL_106', 'brought up to date with the Customers Base');
      end loop;
    end if;
  end loop; end $$;

notify pgrst, 'reload schema';
commit;

select 'SQL_106 is done: rentals and reservations follow the Customers Base. Brought up to date: '
  || (select count(distinct ref_id) from ra.customer_sync where changed_by = 'SQL_106' and kind = 'agreement') || ' open rentals, '
  || (select count(distinct ref_id) from ra.customer_sync where changed_by = 'SQL_106' and kind = 'reservation') || ' reservations' as result;
