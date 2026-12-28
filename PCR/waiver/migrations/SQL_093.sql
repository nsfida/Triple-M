-- =====================================================================
--  SQL_093 (v129): Salik trips page by page
--
--  Run after SQL_092, in Supabase -> SQL Editor. It can be run again.
--  Adds one index and new functions. No record is changed or deleted.
--
--  Why: the Salik page asked for ALL trips at once (50,000 trips = about
--  70 MB). The database stops every question after 3 seconds, so the page
--  did not open. Now only the page on the screen is read; the figures
--  (counts, AED) are still added up over ALL trips by the database.
--
--  1. index for the list (newest first) and for the figures
--  2. tr_salik_page     one page of trips + the figures of all of them
--  3. tr_invoice_page   one page of fine / Salik invoices (without lines)
--  4. tr_process        can bill in steps (p_limit), so a big import does
--                       not run into the 3 seconds either
--  5. tr_salik_space    how much space the trips use in the database
-- =====================================================================
begin;

-- ---------- 1. index ----------
-- the list is read in this order; status, service and total are inside it, so the figures do not touch the trips themselves
create index if not exists salik_page_idx on tr.salik (trip_at desc nulls last, id desc) include (status, service, total);
create index if not exists tr_invoices_page_idx on tr.invoices (kind, created_at desc, id desc);

-- ---------- 2. one page of trips ----------
create or replace function public.tr_salik_page(p_token uuid, p_scope text default 'open', p_stage text default 'all', p_service text default 'all', p_q text default '',
  p_from date default null, p_to date default null, p_sort text default 'trip_at', p_dir text default 'desc', p_limit int default 50, p_offset int default 0, p_figures boolean default true)
returns jsonb language plpgsql security definer set search_path = tr, dw, public, extensions as $$
declare
  u dw.app_users; sts text[]; base text; flt text; hay text; ord text; skey text; dir text := case when p_dir = 'asc' then 'asc' else 'desc' end;
  lim int := least(greatest(coalesce(p_limit, 50), 0), 2000); off int := greatest(coalesce(p_offset, 0), 0);
  terms text[]; f timestamp := p_from; t timestamp := p_to + 1; fig jsonb; n bigint; amt numeric; rows jsonb; res jsonb; c_edit boolean; c_exp boolean;
begin
  u := tr.need(p_token, 'tr.salik', 'view');
  c_edit := dw.can(u, 'tr.salik', 'edit'); c_exp := dw.can(u, 'tr.salik', 'export');
  if lim > 250 and not (c_edit or c_exp) then raise exception 'You do not have permission to export the trips.' using errcode = '42501'; end if;
  sts := case when p_scope = 'all' then array['review', 'assigned', 'invoiced', 'emailed', 'paid', 'waived', 'cancelled'] else array['review', 'assigned', 'invoiced', 'emailed'] end;
  base := 's.status = any($1) and ($2::timestamp is null or s.trip_at >= $2) and ($3::timestamp is null or s.trip_at < $3)';

  -- the words of the search field: every word must be somewhere in the trip
  terms := array(select lower(w) from regexp_split_to_table(trim(coalesce(p_q, '')), '\s+') w where w <> '' limit 8);
  flt := base
    || case when coalesce(p_stage, 'all') <> 'all' then ' and s.status = $4' else '' end
    || case p_service when 'parking' then ' and s.service = ''parking''' when 'darb' then ' and s.service = ''darb''' when 'toll' then ' and s.service not in (''parking'', ''darb'')' else '' end;
  if cardinality(terms) > 0 then
    hay := 'lower(concat_ws('' '', s.txn_id, s.gate, s.direction, s.plate_code, s.plate_no, s.plate_key, s.tag_no, s.vehicle, s.customer_name, s.company_name, s.contract_no, s.agreement_no,
      s.invoice_no, s.caryaati_invoice_no, s.amount, s.total, s.status, case s.service when ''parking'' then ''parking'' when ''darb'' then ''darb'' else ''salik toll'' end'
      || case when p_q ~ '[/:-]' then ', to_char(s.trip_at, ''DD/MM/YYYY HH24:MI YYYY-MM-DD'')' else '' end || '))';
    -- offset 0: the text of a trip is put together once, for all words
    flt := flt || ' and (select ' || (select string_agg(format('strpos(h.x, $5[%s]) > 0', i), ' and ') from generate_subscripts(terms, 1) i) || ' from (select ' || hay || ' x offset 0) h)';
  end if;

  -- the order: only columns of the list
  skey := case p_sort when 'gate' then 'lower(s.gate)' when 'plate_key' then 's.plate_key' when 'customer_name' then 'nullif(lower(s.customer_name), '''')'
    when 'amount' then 's.amount' when 'total' then 's.total' when 'txn_id' then 's.txn_id' when 'status' then 'array_position(array[''review'',''assigned'',''invoiced'',''emailed'',''paid'',''waived'',''cancelled''], s.status)' else null end;
  ord := case when skey is not null then skey || ' ' || dir || ' nulls last, s.trip_at desc nulls last, s.id desc'
              when dir = 'desc' then 's.trip_at desc nulls last, s.id desc' else 's.trip_at asc nulls first, s.id asc' end;

  if coalesce(p_figures, true) then
    -- figures of every trip of the period, not only of this page
    execute 'select coalesce(jsonb_agg(jsonb_build_object(''status'', x.status, ''service'', x.service, ''n'', x.n, ''total'', x.total)), ''[]''::jsonb)
               from (select s.status, s.service, count(*) n, coalesce(sum(s.total), 0) total from tr.salik s where ' || base || ' group by 1, 2) x' into fig using sts, f, t;
    if cardinality(terms) = 0 then
      select coalesce(sum((x->>'n')::bigint), 0), coalesce(sum((x->>'total')::numeric), 0) into n, amt from jsonb_array_elements(fig) x
       where (coalesce(p_stage, 'all') = 'all' or x->>'status' = p_stage)
         and (coalesce(p_service, 'all') = 'all' or case p_service when 'toll' then x->>'service' not in ('parking', 'darb') else x->>'service' = p_service end);
    else
      execute 'select count(*), coalesce(sum(s.total), 0) from tr.salik s where ' || flt into n, amt using sts, f, t, p_stage, terms;
    end if;
  end if;

  -- the trips of this page: first their numbers, then only these trips are read
  if lim > 0 then
    execute 'select coalesce(jsonb_agg(jsonb_build_object(''id'', s.id, ''txn_id'', s.txn_id, ''trip_at'', s.trip_at, ''service'', s.service, ''gate'', s.gate, ''direction'', s.direction,
               ''plate_code'', s.plate_code, ''plate_no'', s.plate_no, ''plate_key'', s.plate_key, ''plate_emirate'', s.plate_emirate, ''vehicle'', s.vehicle, ''amount'', s.amount, ''total'', s.total,
               ''status'', s.status, ''customer_name'', s.customer_name, ''company_name'', s.company_name, ''contract_no'', s.contract_no, ''agreement_id'', s.agreement_id, ''agreement_no'', s.agreement_no,
               ''match_kind'', s.match_kind, ''match_note'', case when s.customer_name = '''' then s.match_note else '''' end, ''invoice_id'', s.invoice_id, ''invoice_no'', s.invoice_no, ''emailed_at'', s.emailed_at)
               order by p.k), ''[]''::jsonb)
               from (select q.id, row_number() over () k from (select s.id from tr.salik s where ' || flt || ' order by ' || ord || ' limit $6 offset $7) q) p join tr.salik s on s.id = p.id'
      into rows using sts, f, t, p_stage, terms, lim, off;
  end if;

  res := jsonb_build_object('rows', coalesce(rows, '[]'::jsonb), 'offset', off, 'limit', lim);
  if coalesce(p_figures, true) then
    res := res || jsonb_build_object('count', n, 'sum', amt, 'figures', fig,
      'can', jsonb_build_object('edit', c_edit, 'import', dw.can(u, 'tr.salik', 'import'), 'export', c_exp, 'settings', dw.can(u, 'tr.settings', 'edit')),
      'imports', (select coalesce(jsonb_agg(to_jsonb(i) order by i.at desc), '[]'::jsonb) from (select * from tr.imports where kind = 'salik' order by at desc limit 30) i),
      'settings', coalesce((select value from cc.app_settings where key = 'traffic'), '{}'::jsonb),
      'contracts_synced', (select max(synced_at) from dw.contracts));
  end if;
  return res;
end $$;

-- ---------- 3. one page of invoices (the lines are read when an invoice is opened, printed or e-mailed) ----------
create or replace function public.tr_invoice_page(p_token uuid, p_kind text, p_q text default '', p_sort text default 'created_at', p_dir text default 'desc', p_limit int default 50, p_offset int default 0)
returns jsonb language plpgsql security definer set search_path = tr, dw, public, extensions as $$
declare u dw.app_users; area text := case p_kind when 'fines' then 'tr.fines' else 'tr.salik' end; terms text[]; flt text; ord text; dir text := case when p_dir = 'asc' then 'asc' else 'desc' end;
        lim int := least(greatest(coalesce(p_limit, 50), 1), 2000); off int := greatest(coalesce(p_offset, 0), 0); n bigint; rows jsonb;
begin
  if p_kind not in ('fines', 'salik') then raise exception 'Unknown list.'; end if;
  u := tr.need(p_token, area, 'view');
  if lim > 250 and not (dw.can(u, area, 'edit') or dw.can(u, area, 'export')) then raise exception 'You do not have permission to export the invoices.' using errcode = '42501'; end if;
  terms := array(select lower(w) from regexp_split_to_table(trim(coalesce(p_q, '')), '\s+') w where w <> '' limit 8);
  flt := 'i.kind = $1' || case when cardinality(terms) > 0 then ' and (select bool_and(strpos(lower(concat_ws('' '', i.invoice_no, i.customer_name, i.company_name, i.contract_no, i.agreement_no, i.vehicle, i.email,
           i.total, i.status, to_char(i.invoice_date, ''DD/MM/YYYY YYYY-MM-DD''))), w) > 0) from unnest($2::text[]) w)' else '' end;
  ord := case p_sort when 'invoice_no' then 'i.invoice_no' when 'customer_name' then 'lower(i.customer_name)' when 'vehicle' then 'i.vehicle' when 'lines' then 'cardinality(i.item_ids)' when 'total' then 'i.total'
           when 'email' then 'lower(i.email)' when 'status' then 'i.status' else 'i.created_at' end || ' ' || dir || ', i.id ' || dir;
  execute 'select count(*) from tr.invoices i where ' || flt into n using p_kind, terms;
  execute 'select coalesce(jsonb_agg((to_jsonb(i) - ''lines'' - ''item_ids'') || jsonb_build_object(''n_lines'', cardinality(i.item_ids)) order by p.k), ''[]''::jsonb)
             from (select q.id, row_number() over () k from (select i.id from tr.invoices i where ' || flt || ' order by ' || ord || ' limit $3 offset $4) q) p join tr.invoices i on i.id = p.id'
    into rows using p_kind, terms, lim, off;
  return jsonb_build_object('rows', rows, 'count', n);
end $$;

-- ---------- 4. billing in steps ----------
-- p_limit = at most so many rentals in one call (the page calls again). Without it: as before (the robot, an older page).
do $do$
declare d text;
begin
  d := pg_get_functiondef('tr.auto_bill(text, text, bigint)'::regprocedure);
  if d not like '%tr.bill_limit%' then
    if strpos(d, $a$case when p_kind = 'fines' and p_agreement is null then 'limit 25' else '' end$a$) = 0 then raise exception 'SQL_093: tr.auto_bill is not as expected.'; end if;
    execute replace(d, $a$case when p_kind = 'fines' and p_agreement is null then 'limit 25' else '' end$a$,
      $a$case when p_kind = 'fines' and p_agreement is null then 'limit 25'
                        when p_agreement is null and coalesce(current_setting('tr.bill_limit', true), '') ~ '^[1-9][0-9]*$' then 'limit ' || current_setting('tr.bill_limit', true) else '' end$a$);
  end if;
  if to_regprocedure('public.tr_process(uuid, text, bigint, integer)') is null then
    d := pg_get_functiondef('public.tr_process(uuid, text, bigint)'::regprocedure);
    if strpos(d, 'p_import bigint DEFAULT NULL::bigint)') = 0 or strpos(d, 'billed := tr.auto_bill(p_kind, u.username, null);') = 0 then raise exception 'SQL_093: tr_process is not as expected.'; end if;
    d := replace(d, 'p_import bigint DEFAULT NULL::bigint)', 'p_import bigint DEFAULT NULL::bigint, p_limit integer DEFAULT NULL::integer)');
    d := replace(d, 'billed := tr.auto_bill(p_kind, u.username, null);',
      E'perform set_config(''tr.bill_limit'', coalesce(least(greatest(p_limit, 1), 100)::text, ''''), true);   -- SQL_093\n  billed := tr.auto_bill(p_kind, u.username, null);\n  perform set_config(''tr.bill_limit'', '''', true);');
    drop function public.tr_process(uuid, text, bigint);   -- replaced by the same function with one more, optional, value
    execute d;
  end if;
end $do$;

-- ---------- 5. space of the trips ----------
create or replace function public.tr_salik_space(p_token uuid)
returns jsonb language plpgsql security definer set search_path = tr, dw, public, extensions as $$
begin
  perform tr.need(p_token, 'tr.salik', 'view');
  return jsonb_build_object('trips', (select count(*) from tr.salik), 'bytes', pg_total_relation_size('tr.salik'), 'history', pg_total_relation_size('tr.events') + pg_total_relation_size('tr.invoices'), 'db', pg_database_size(current_database()),
    'first', (select min(trip_at) from tr.salik), 'last_30', (select count(*) from tr.salik where trip_at > (now() at time zone 'Asia/Dubai') - interval '30 days'));
end $$;

do $$ declare f text; begin
  foreach f in array array['public.tr_salik_page(uuid, text, text, text, text, date, date, text, text, integer, integer, boolean)', 'public.tr_invoice_page(uuid, text, text, text, text, integer, integer)',
                           'public.tr_process(uuid, text, bigint, integer)', 'public.tr_salik_space(uuid)'] loop
    execute format('revoke all on function %s from public', f); execute format('grant execute on function %s to anon, authenticated', f);
  end loop;
end $$;
commit;

analyze tr.salik;
notify pgrst, 'reload schema';

select count(*) as trips, pg_size_pretty(pg_total_relation_size('tr.salik')) as space_of_the_trips, pg_size_pretty(pg_database_size(current_database())) as whole_database from tr.salik;
