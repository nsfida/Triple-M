-- =====================================================================
-- PRS · SQL_101 (v138) · Google Reviews, search engine texts, guides and local pages
-- Run once in Supabase → SQL Editor, after SQL_100. It can be run again without harm.
-- Additive: one new table, one new setting, new functions, new pages. Nothing is deleted. Existing pages are only
-- extended when their text is still exactly the delivered one; a text that you changed yourself is left alone (only the rental terms get
-- the new paragraph about Full Insurance in any case).
-- =====================================================================
begin;

/* changes one place of an existing function: from its present definition, only when the place is there, once */
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_mark text default null) returns void language plpgsql as $$
declare f text := replace(pg_get_functiondef(p_fn), E'\r', ''); begin
  if position(coalesce(p_mark, p_to) in f) > 0 then return; end if;
  if position(p_from in f) = 0 then raise exception 'SQL_101: % has another form than expected near "%". Nothing was changed. Please send this message.', p_fn, left(p_from, 80); end if;
  execute replace(f, p_from, p_to); end $$;

-- =====================================================================
-- 1. Google Reviews: reviews chosen for the website
-- =====================================================================
create table if not exists web.reviews (
  id bigint generated always as identity primary key,
  source text not null default 'manual' check (source in ('manual', 'google')),   -- typed from Google, or read from the Business Profile
  gbp_id text unique,                                                             -- review id of the Business Profile API
  url text not null default '',                                                   -- the original review on Google
  author text not null default '', author_url text not null default '', photo text not null default '',
  rating smallint check (rating between 1 and 5), body text not null default '', lang text not null default 'en',
  tr text not null default '',                                                    -- our own translation, always shown as a translation
  reviewed_on date,
  is_on boolean not null default false, sort int not null default 100, off_reason text not null default '',
  confirmed_by text, confirmed_at timestamptz, synced_at timestamptz, removed_at timestamptz,
  created_by text, created_at timestamptz not null default now(), updated_by text, updated_at timestamptz not null default now()
);
create unique index if not exists reviews_url on web.reviews (url) where url <> '' and removed_at is null;
create index if not exists reviews_shown on web.reviews (sort, id) where is_on and removed_at is null;
alter table web.reviews enable row level security;
revoke all on web.reviews from public, anon, authenticated;
drop trigger if exists web_touch on web.reviews;
create trigger web_touch after insert or update or delete on web.reviews for each statement execute function web.touch();

/* calls to Google are counted for each month, so that they can never leave the free amount */
create table if not exists web.review_calls (month date not null, kind text not null, n int not null default 0, primary key (month, kind));
alter table web.review_calls enable row level security;
revoke all on web.review_calls from public, anon, authenticated;

/* the setting. The rating and the number are those of Google; they are never worked out from the chosen reviews. */
insert into web.settings (key, value, updated_by)
select 'reviews', jsonb_build_object('on', true, 'rating', 3.9, 'count', 504, 'as_of', '2026-12-30', 'auto', false, 'live', false, 'live_max', 900,
  'profile', 'https://www.google.com/maps?cid=4551151269120036691', 'read', 'https://www.google.com/maps?cid=4551151269120036691', 'write', 'https://g.page/r/CVPP91r37yg_EAE/review', 'place_id', '',
  'show', jsonb_build_object('hero', true, 'car', true, 'book', true, 'about', true, 'footer', true),
  'title', 'What our customers say', 'title_ar', 'ماذا يقول عملاؤنا',
  'text', 'A selection of reviews that customers wrote about us on Google.', 'text_ar', 'مجموعة مختارة من تقييمات عملائنا على Google.'), 'SQL_101'
where not exists (select 1 from web.settings where key = 'reviews');

/* the eight reviews chosen by the owner: only their addresses. Google does not let programs read them, so name, words, stars and date
   are entered from the opened review in PRS → Website → Google Reviews. Until then they are switched off and nobody sees them. */
insert into web.reviews (url, sort, off_reason, created_by)
select x.u, x.n * 10, 'Not filled in yet', 'SQL_101' from (values
  (1, 'https://share.google/Ts9vV6BshuFkzarn3'), (2, 'https://share.google/df0KchnV84R9095VS'), (3, 'https://share.google/SMCTTiUveNM15dkxy'), (4, 'https://share.google/38timJiJHZUZx06yj'),
  (5, 'https://share.google/JwRYZkNo9fxzul3eu'), (6, 'https://share.google/YL8B9WUol0LM6q3VL'), (7, 'https://share.google/ec7HJiw0SnE5hNEQS'), (8, 'https://share.google/kO1Xu3z3UztbtSpbw')) x(n, u)
where not exists (select 1 from web.reviews r where r.url = x.u);

/* access: administrators have it; anybody else only when an administrator gives it in Users & Access */
do $$ declare f text := replace(pg_get_functiondef('dw.perm_catalog()'::regprocedure), E'\r', ''); begin
  if position('"web.reviews"' in f) = 0 then
    if position('"web.publish":      ["edit"]' in f) = 0 then raise exception 'SQL_101: the permission list has another form than expected.'; end if;
    execute replace(f, '"web.publish":      ["edit"]', '"web.reviews":      ["view","edit"],
    "web.publish":      ["edit"]'); end if; end $$;
do $$ begin perform pg_temp.patch('web.key_area(text)', 'when k = ''seo'' then ''web.seo''', 'when k = ''seo'' then ''web.seo'' when k = ''reviews'' then ''web.reviews''', '''web.reviews'''); end $$;

create or replace function web.review_ready(r web.reviews) returns text language sql immutable set search_path to 'web' as $$
  select case when r.url = '' then 'The Google link is missing' when btrim(r.author) = '' then 'The name is missing' when r.rating is null then 'The stars are missing'
    when r.reviewed_on is null then 'The date is missing' when btrim(r.body) = '' then 'The words are missing' when r.source = 'manual' and r.confirmed_at is null then 'Not confirmed yet' else '' end $$;

/* what Google counts: from the Business Profile while the automatic update runs and is fresh, otherwise what an administrator read on Google */
create or replace function web.review_total() returns jsonb language sql stable security definer set search_path to 'web' as $$
  select case when coalesce((v ->> 'auto')::boolean, false) and v -> 'g' ->> 'at' is not null and (v -> 'g' ->> 'at')::timestamptz > now() - interval '29 days'
    then jsonb_build_object('rating', v -> 'g' -> 'rating', 'count', v -> 'g' -> 'count', 'as_of', ((v -> 'g' ->> 'at')::timestamptz at time zone 'Asia/Dubai')::date, 'src', 'google')
    else jsonb_build_object('rating', v -> 'rating', 'count', v -> 'count', 'as_of', v -> 'as_of', 'src', 'manual') end from (select value v from web.settings where key = 'reviews') s $$;

create or replace function web.review_public() returns jsonb language sql stable security definer set search_path to 'web' as $$
  select case when not coalesce((v ->> 'on')::boolean, false) or coalesce((t ->> 'rating')::numeric, 0) = 0 then null else
    t || jsonb_build_object('live', coalesce((v ->> 'live')::boolean, false), 'profile', v -> 'profile', 'read', v -> 'read', 'write', v -> 'write', 'show', v -> 'show', 'title', v -> 'title', 'title_ar', v -> 'title_ar', 'text', v -> 'text', 'text_ar', v -> 'text_ar',
      'list', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'url', r.url, 'name', r.author, 'by', r.author_url, 'photo', r.photo, 'rating', r.rating, 'date', r.reviewed_on, 'text', r.body, 'lang', r.lang, 'tr', r.tr) order by r.sort, r.id)
        from web.reviews r where r.is_on and r.removed_at is null and web.review_ready(r) = '' and (r.source = 'manual' or r.synced_at > now() - interval '29 days')), '[]'::jsonb)) end
  from (select value v, web.review_total() t from web.settings where key = 'reviews') s $$;
do $$ begin perform pg_temp.patch('web.bundle(boolean)', '''chat'', coalesce((web.cfg(''chat'')', '''reviews'', web.review_public(),
    ''chat'', coalesce((web.cfg(''chat'')', 'web.review_public()'); end $$;

/* ---------- management in PRS ---------- */
create or replace function web.google_link(u text) returns boolean language sql immutable as $$
  select u ~ '^https://(share\.google/[A-Za-z0-9_-]+|maps\.app\.goo\.gl/[A-Za-z0-9_?=&%./-]+|goo\.gl/maps/[A-Za-z0-9_-]+|g\.page/[^\s"<>]+|g\.co/kgs/[A-Za-z0-9_-]+|(www\.|maps\.|search\.)?google\.[a-z.]{2,7}/[^\s"<>]+)$' and length(u) <= 1500 $$;

create or replace function public.wcc_reviews(p_token uuid) returns jsonb language plpgsql security definer set search_path to 'web', 'dw', 'public' as $$
begin perform web.staff(p_token, 'web.reviews', 'view');
  return jsonb_build_object('set', (select value from web.settings where key = 'reviews'), 'total', web.review_total(),
    'list', coalesce((select jsonb_agg(to_jsonb(r) || jsonb_build_object('missing', web.review_ready(r)) order by r.removed_at nulls first, r.sort, r.id) from web.reviews r), '[]'::jsonb),
    'calls', coalesce((select jsonb_object_agg(kind, n) from web.review_calls where month = date_trunc('month', web.now_dxb())::date), '{}'::jsonb)); end $$;

create or replace function public.wcc_review_save(p_token uuid, p_id bigint, p_data jsonb) returns jsonb language plpgsql security definer set search_path to 'web', 'dw', 'public' as $$
declare u dw.app_users; o web.reviews; n web.reviews; k text; begin
  u := web.staff(p_token, 'web.reviews', 'edit');
  if p_id is not null then select * into o from web.reviews where id = p_id for update; if o.id is null then raise exception 'This review does not exist any more.'; end if; end if;
  n := o; n.source := coalesce(o.source, 'manual'); n.url := btrim(coalesce(p_data ->> 'url', o.url, '')); n.lang := coalesce(nullif(p_data ->> 'lang', ''), o.lang, 'en'); n.tr := left(btrim(coalesce(p_data ->> 'tr', o.tr, '')), 4000);
  n.author_url := btrim(coalesce(p_data ->> 'author_url', o.author_url, '')); n.photo := coalesce(p_data ->> 'photo', o.photo, '');
  if n.source = 'manual' then
    n.author := left(btrim(coalesce(p_data ->> 'author', o.author, '')), 120); n.body := left(btrim(coalesce(p_data ->> 'body', o.body, '')), 6000);
    n.rating := case when p_data ? 'rating' then nullif(p_data ->> 'rating', '')::smallint else o.rating end; n.reviewed_on := case when p_data ? 'reviewed_on' then nullif(p_data ->> 'reviewed_on', '')::date else o.reviewed_on end;
  elsif (p_data ? 'body' and p_data ->> 'body' is distinct from o.body) or (p_data ? 'rating' and p_data ->> 'rating' is distinct from o.rating::text) or (p_data ? 'author' and p_data ->> 'author' is distinct from o.author) then
    raise exception 'This review comes from Google automatically. Its name, stars and words can not be changed.'; end if;
  if not web.google_link(n.url) then raise exception 'Enter the Google link of the review (Google Maps → review → Share).'; end if;
  if n.author_url <> '' and not web.google_link(n.author_url) then raise exception 'The link of the customer must be a Google address.'; end if;
  if n.rating is not null and n.rating not between 1 and 5 then raise exception 'Stars: 1 to 5.'; end if;
  if n.reviewed_on > web.now_dxb()::date then raise exception 'The date of the review is in the future.'; end if;
  if n.photo <> '' and not (n.photo ~ '^data:image/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$' and length(n.photo) < 60000) and n.photo !~ '^https://lh[0-9]\.googleusercontent\.com/[^\s"<>]+$' then raise exception 'The photo could not be used. Choose a JPG, PNG or WebP picture.'; end if;
  if exists (select 1 from web.reviews r where r.url = n.url and r.removed_at is null and r.id is distinct from p_id) then raise exception 'This review is already in the list.'; end if;
  /* words, stars, name and date count as copied from Google only when somebody says so, again after every change of them */
  if n.source = 'manual' and (n.author, n.body, n.rating, n.reviewed_on, n.url) is distinct from (coalesce(o.author, ''), coalesce(o.body, ''), o.rating, o.reviewed_on, coalesce(o.url, '')) then n.confirmed_at := null; n.confirmed_by := null; end if;
  if n.source = 'manual' and coalesce((p_data ->> 'exact')::boolean, false) then n.confirmed_at := now(); n.confirmed_by := u.username; end if;
  k := web.review_ready(n); n.is_on := coalesce((p_data ->> 'is_on')::boolean, o.is_on, false);
  if n.is_on and k <> '' then if coalesce((p_data ->> 'is_on')::boolean, false) then raise exception '%', case when k = 'Not confirmed yet' then 'Tick “copied exactly from Google” before you show this review.' else k || '. Fill it in before you show this review.' end; end if; n.is_on := false; end if;
  n.off_reason := case when n.is_on then '' else k end;
  if p_id is null then insert into web.reviews (source, url, author, author_url, photo, rating, body, lang, tr, reviewed_on, is_on, off_reason, confirmed_by, confirmed_at, sort, created_by, updated_by)
      values ('manual', n.url, n.author, n.author_url, n.photo, n.rating, n.body, n.lang, n.tr, n.reviewed_on, n.is_on, n.off_reason, n.confirmed_by, n.confirmed_at, coalesce((select max(sort) from web.reviews), 0) + 10, u.username, u.username) returning * into n;
  else update web.reviews set url = n.url, author = n.author, author_url = n.author_url, photo = n.photo, rating = n.rating, body = n.body, lang = n.lang, tr = n.tr, reviewed_on = n.reviewed_on, is_on = n.is_on, off_reason = n.off_reason,
      confirmed_by = n.confirmed_by, confirmed_at = n.confirmed_at, updated_by = u.username, updated_at = now() where id = p_id returning * into n; end if;
  perform web.note(u.username, case when p_id is null then 'review added' else 'review changed' end, 'Google review ' || n.id, case when o.id is null then null else jsonb_build_object('name', o.author, 'stars', o.rating, 'date', o.reviewed_on, 'words', left(o.body, 200), 'shown', o.is_on) end, jsonb_build_object('name', n.author, 'stars', n.rating, 'date', n.reviewed_on, 'words', left(n.body, 200), 'shown', n.is_on));
  return to_jsonb(n) || jsonb_build_object('missing', k); end $$;

create or replace function public.wcc_review_do(p_token uuid, p_do text, p_ids bigint[]) returns jsonb language plpgsql security definer set search_path to 'web', 'dw', 'public' as $$
declare u dw.app_users; r web.reviews; begin
  u := web.staff(p_token, 'web.reviews', 'edit');
  if p_do = 'order' then update web.reviews w set sort = x.n * 10 from unnest(p_ids) with ordinality x(id, n) where w.id = x.id and w.sort is distinct from x.n * 10; perform web.note(u.username, 'reviews sorted', 'Google reviews'); return jsonb_build_object('ok', true); end if;
  select * into r from web.reviews where id = p_ids[1] for update; if r.id is null then raise exception 'This review does not exist any more.'; end if;
  if p_do = 'show' then if r.removed_at is not null then raise exception 'Bring the review back first.'; end if; if web.review_ready(r) <> '' then raise exception '%. Fill it in before you show this review.', web.review_ready(r); end if; update web.reviews set is_on = true, off_reason = '', updated_by = u.username, updated_at = now() where id = r.id;
  elsif p_do = 'hide' then update web.reviews set is_on = false, off_reason = 'Switched off', updated_by = u.username, updated_at = now() where id = r.id;
  elsif p_do = 'remove' then update web.reviews set is_on = false, removed_at = now(), updated_by = u.username, updated_at = now() where id = r.id;
  elsif p_do = 'back' then if exists (select 1 from web.reviews z where z.url = r.url and z.removed_at is null) then raise exception 'This review is already in the list.'; end if; update web.reviews set removed_at = null, updated_by = u.username, updated_at = now() where id = r.id;
  else raise exception 'Unknown action.'; end if;
  perform web.note(u.username, 'review ' || case p_do when 'show' then 'shown' when 'hide' then 'hidden' when 'remove' then 'removed from the list' else 'brought back' end, 'Google review ' || r.id || ' · ' || r.author); return jsonb_build_object('ok', true); end $$;

/* the rules of the setting: a rating is only what Google shows, with the day on which it was read */
do $$ begin perform pg_temp.patch('public.wcc_setting(uuid,text,jsonb,boolean,text)', 'if p_key = ''hours'' then', 'if p_key = ''reviews'' then p_value := web.review_set(o.value, p_value); end if;
  if p_key = ''hours'' then', 'web.review_set('); end $$;
create or replace function web.review_set(o jsonb, n jsonb) returns jsonb language plpgsql security definer set search_path to 'web' as $$
declare k text; v numeric; begin
  n := (n - 'g' - 'sure') || case when o ? 'g' then jsonb_build_object('g', o -> 'g') else '{}'::jsonb end || jsonb_build_object('sure', coalesce((n ->> 'sure')::boolean, false));
  foreach k in array array['profile', 'read', 'write'] loop if not web.google_link(coalesce(n ->> k, '')) then raise exception 'The % link must be a Google address.', case k when 'profile' then 'Business Profile' when 'read' then '“Read all reviews”' else '“Write a review”' end; end if; end loop;
  if n ->> 'rating' !~ '^[1-5](\.[0-9])?$' or (n ->> 'rating')::numeric > 5 then raise exception 'The rating is the number on Google, from 1.0 to 5.0.'; end if;
  if n ->> 'count' !~ '^[0-9]{1,7}$' then raise exception 'Enter the number of Google reviews.'; end if;
  if (n ->> 'as_of')::date > web.now_dxb()::date then raise exception 'The day on which you read the rating is in the future.'; end if;
  if (n -> 'rating', n -> 'count') is distinct from (o -> 'rating', o -> 'count') and not (n ->> 'sure')::boolean then raise exception 'Tick “I read this on our Google profile” when you change the rating or the number of reviews.'; end if;
  if n ->> 'place_id' <> '' and n ->> 'place_id' !~ '^[A-Za-z0-9_-]{20,255}$' then raise exception 'This is not a Google place ID.'; end if;
  if coalesce((n ->> 'live')::boolean, false) and coalesce(n ->> 'place_id', '') = '' then raise exception 'Enter the place ID before you switch on the rating straight from Google.'; end if;
  return (n - 'sure') || jsonb_build_object('live_max', least(greatest(coalesce((n ->> 'live_max')::int, 900), 0), 100000)); end $$;

/* ---------- for the Edge Function pcr-reviews only (secret key of the project) ---------- */
create or replace function public.web_reviews_may(p_token uuid) returns jsonb language plpgsql security definer set search_path to 'web', 'dw', 'public' as $$ declare u dw.app_users; begin u := web.staff(p_token, 'web.reviews', 'edit'); return jsonb_build_object('user', u.username); end $$;
create or replace function public.web_reviews_cfg() returns jsonb language sql security definer set search_path to 'web' as $$
  select jsonb_build_object('auto', coalesce((value ->> 'auto')::boolean, false), 'live', coalesce((value ->> 'live')::boolean, false), 'place_id', value ->> 'place_id', 'g', value -> 'g') from web.settings where key = 'reviews' $$;
/* one more call to the Places service, or false when the amount of this month is used up */
create or replace function public.web_reviews_call(p_ip text) returns boolean language plpgsql security definer set search_path to 'web' as $$
declare m int; begin
  if not web.allow('rvw:' || left(coalesce(p_ip, ''), 60), 6, 60) then return false; end if;
  select coalesce((value ->> 'live_max')::int, 900) into m from web.settings where key = 'reviews' and (value ->> 'live')::boolean; if m is null then return false; end if;
  insert into web.review_calls as c (month, kind, n) values (date_trunc('month', web.now_dxb())::date, 'places', 1) on conflict (month, kind) do update set n = c.n + 1 where c.n < m; return found; end $$;
/* what the Business Profile says: rating, number, and the present words of the reviews that were chosen there */
create or replace function public.web_reviews_store(p_data jsonb) returns jsonb language plpgsql security definer set search_path to 'web' as $$
declare v jsonb; x jsonb; c int := 0; g int := 0; begin
  if coalesce((p_data ->> 'ok')::boolean, false) then
    v := jsonb_build_object('rating', round((p_data ->> 'rating')::numeric, 1), 'count', (p_data ->> 'count')::int, 'at', now(), 'try', now());
    if (v ->> 'rating')::numeric not between 1 and 5 or (v ->> 'count')::int < 0 then raise exception 'Unexpected answer from Google.'; end if;
    for x in select * from jsonb_array_elements(coalesce(p_data -> 'reviews', '[]'::jsonb)) loop
      update web.reviews set author = left(x ->> 'name', 120), photo = case when x ->> 'photo' ~ '^https://lh[0-9]\.googleusercontent\.com/[^\s"<>]+$' then x ->> 'photo' else '' end, rating = (x ->> 'rating')::smallint, body = left(coalesce(x ->> 'text', ''), 6000), reviewed_on = (x ->> 'date')::date, synced_at = now()
       where gbp_id = x ->> 'id' and source = 'google'; if found then c := c + 1; end if; end loop;
    if coalesce((p_data ->> 'all')::boolean, false) then update web.reviews set is_on = false, off_reason = 'Not on Google any more' where source = 'google' and removed_at is null and is_on and not exists (select 1 from jsonb_array_elements(p_data -> 'reviews') y where y ->> 'id' = gbp_id); get diagnostics g = row_count; end if;
  else v := coalesce((select value -> 'g' from web.settings where key = 'reviews'), '{}'::jsonb) || jsonb_build_object('try', now(), 'error', left(p_data ->> 'error', 300)); end if;
  update web.settings set value = value || jsonb_build_object('g', v), updated_at = updated_at where key = 'reviews';
  /* Google lets us keep its texts for 30 days only: older copies are emptied; they come back with the next update */
  update web.reviews set body = '', author = '', photo = '', is_on = false, off_reason = 'Older than 30 days, wait for the next update' where source = 'google' and synced_at < now() - interval '30 days' and body <> '';
  return jsonb_build_object('ok', true, 'updated', c, 'gone', g); end $$;
/* a review chosen from the Business Profile */
create or replace function public.web_reviews_pick(p_user text, p_data jsonb) returns jsonb language plpgsql security definer set search_path to 'web' as $$
declare i bigint; begin
  insert into web.reviews (source, gbp_id, url, author, photo, rating, body, lang, reviewed_on, synced_at, sort, created_by, updated_by)
    values ('google', p_data ->> 'id', coalesce(nullif(p_data ->> 'url', ''), (select value ->> 'read' from web.settings where key = 'reviews') || '#' || md5(p_data ->> 'id')), left(p_data ->> 'name', 120), case when p_data ->> 'photo' ~ '^https://lh[0-9]\.googleusercontent\.com/' then p_data ->> 'photo' else '' end, (p_data ->> 'rating')::smallint, left(coalesce(p_data ->> 'text', ''), 6000), coalesce(p_data ->> 'lang', 'en'), (p_data ->> 'date')::date, now(), coalesce((select max(sort) from web.reviews), 0) + 10, p_user, p_user)
    on conflict (gbp_id) do update set removed_at = null, synced_at = now(), author = excluded.author, photo = excluded.photo, rating = excluded.rating, body = excluded.body, reviewed_on = excluded.reviewed_on, updated_by = p_user, updated_at = now() returning id into i;
  perform web.note(p_user, 'review chosen', 'Google review ' || i || ' · ' || (p_data ->> 'name')); return jsonb_build_object('ok', true, 'id', i); end $$;

do $$ declare r record; begin
  for r in select p.oid::regprocedure sig, p.proname n from pg_proc p join pg_namespace s on s.oid = p.pronamespace where (s.nspname = 'public' and p.proname in ('wcc_reviews', 'wcc_review_save', 'wcc_review_do', 'web_reviews_may', 'web_reviews_cfg', 'web_reviews_call', 'web_reviews_store', 'web_reviews_pick')) or (s.nspname = 'web' and p.proname in ('review_ready', 'review_total', 'review_public', 'review_set', 'google_link')) loop
    execute format('revoke all on function %s from public, anon, authenticated', r.sig);
    if r.n like 'wcc\_%' then execute format('grant execute on function %s to anon, authenticated', r.sig); elsif r.n like 'web\_reviews%' then execute format('grant execute on function %s to service_role', r.sig); end if;
  end loop; end $$;

-- ---------- counters: Google, directions, comparison, offers, length of a rental (still no personal data) ----------
do $$ begin perform pg_temp.patch('public.web_track(jsonb,text,text)', '''unavailable'', ''whatsapp'', ''call'')', '''unavailable'', ''whatsapp'', ''call'', ''directions'', ''review_read'', ''review_write'', ''review_open'', ''duration'', ''compare'', ''offer'')', '''review_write'''); end $$;

-- ---------- the section on the homepage: after the car types, before payment and deposit ----------
do $$ declare c text; s jsonb; i int; n jsonb := '{"id": "reviews", "type": "reviews", "on": true}'; begin
  foreach c in array array['value', 'draft'] loop
    execute format('select %I -> ''sections'' from web.settings where key = ''home''', c) into s; if s is null or jsonb_typeof(s) <> 'array' or exists (select 1 from jsonb_array_elements(s) x where x ->> 'type' = 'reviews') then continue; end if;
    select coalesce((select o from jsonb_array_elements(s) with ordinality x(v, o) where v ->> 'type' = 'categories'), (select o from jsonb_array_elements(s) with ordinality x(v, o) where v ->> 'type' = 'featured'), 1) into i;
    s := jsonb_insert(s, array[(i - 1)::text], n, true); execute format('update web.settings set %I = jsonb_set(%I, ''{sections}'', $1) where key = ''home''', c, c) using s;
  end loop; end $$;

-- =====================================================================
-- 2. Full Insurance (CDW): AED 300 + VAT for every 30 days of the whole rental; child seats: AED 40 + VAT for each seat, the same way
--    1 day or 30 days: the same price. An extension inside the paid 30 days costs nothing more; a rental that goes beyond them
--    gets the next AED 300 by itself. The other way (price per day, week, month) stays available in PRS.
-- =====================================================================
do $$ declare v jsonb; begin
  select value into v from web.settings where key = 'pricing' for update;
  if v is not null and not coalesce(v -> 'cdw', '{}'::jsonb) ? 'mode' then
    insert into web.versions (kind, ref, value, username) values ('setting', 'pricing', v, 'SQL_101');
    update web.settings set value = jsonb_set(v, '{cdw}', coalesce(v -> 'cdw', '{}'::jsonb) || '{"mode": "block", "fee": 300, "days": 30, "on": true, "hide": false}'::jsonb), updated_by = 'SQL_101', updated_at = now() where key = 'pricing';
    perform web.note('SQL_101', 'setting changed', 'pricing', jsonb_build_object('cdw', v -> 'cdw'), '{"cdw": "Full Insurance: AED 300 + VAT for every 30 days"}'::jsonb);
  end if; end $$;

/* the rule, or null when CDW is priced in another way or switched off */
create or replace function web.cdw_rule() returns jsonb language sql stable security definer set search_path to 'web' as $$
  select case when c ->> 'mode' = 'block' and coalesce((c ->> 'on')::boolean, false) and coalesce((c ->> 'fee')::numeric, 0) > 0 then jsonb_build_object('fee', (c ->> 'fee')::numeric, 'days', greatest(coalesce((c ->> 'days')::int, 30), 1)) end from (select web.cfg('pricing') -> 'cdw' c) x $$;
do $$ begin perform pg_temp.patch('web.cdw_fee(web.groups,integer)', 'o := c -> ''cats'' -> g.category;',
  'if web.cdw_rule() is not null then r := (web.cdw_rule() ->> ''fee'')::numeric; d := (web.cdw_rule() ->> ''days'')::numeric; w := greatest(ceil(p_days / d), 1); return jsonb_build_object(''fee'', r * w, ''rate'', r, ''basis'', ''block'', ''per'', d, ''blocks'', w, ''excess'', coalesce((c ->> ''excess'')::numeric, 0)); end if;
  o := c -> ''cats'' -> g.category;', 'web.cdw_rule()'); end $$;
/* the quote also says until when the paid insurance reaches */
do $$ begin perform pg_temp.patch('web.quote(web.groups,timestamp,timestamp,text,text,text,bigint,text[],text,boolean)', 'if cd is not null then cd := cd || jsonb_build_object(''on'', coalesce(p_cdw, false));',
  'if cd is not null then cd := cd || jsonb_build_object(''on'', coalesce(p_cdw, false)); if cd ->> ''basis'' = ''block'' then cd := cd || jsonb_build_object(''until'', p_from + make_interval(days => (cd ->> ''per'')::int * (cd ->> ''blocks'')::int)); end if;', '''until'', p_from'); end $$;
do $$ begin perform pg_temp.patch('web.quote(web.groups,timestamp,timestamp,text,text,text,bigint,text[],text,boolean)', '''basis'', cd -> ''basis'', ''days'', days); end if; end if;',
  '''basis'', cd -> ''basis'', ''days'', days, ''per'', cd -> ''per'', ''until'', cd -> ''until''); end if; end if;', '''per'', cd -> ''per'''); end $$;
/* a booking that was sent while CDW was "on request": its price was agreed with the customer. A change of dates does not add a second one. */
do $$ begin perform pg_temp.patch('web.requote(web.bookings,ra.reservations,timestamp,timestamp,jsonb)', 'p_delivery ->> ''emirate'', b.cdw), b.no_deposit);',
  'p_delivery ->> ''emirate'', b.cdw and not coalesce(b.quote -> ''cdw'' ? ''ask'', false)), b.no_deposit);
  if b.cdw and b.quote -> ''cdw'' ? ''ask'' then q := q || jsonb_build_object(''cdw'', b.quote -> ''cdw''); end if;', 'b.quote -> ''cdw'' ? ''ask'''); end $$;
/* the note of the reservation in PRS */
do $$ begin perform pg_temp.patch('public.web_book(text,bigint,jsonb)', 'when b.cdw then ''CDW (Full Insurance) chosen by the customer'' end',
  'when b.cdw then ''CDW (Full Insurance) chosen by the customer'' || case when q -> ''cdw'' ->> ''basis'' = ''block'' then '' - AED '' || trim_scale((q -> ''cdw'' ->> ''rate'')::numeric) || ''+VAT per '' || (q -> ''cdw'' ->> ''per'') || '' days, paid until '' || to_char((q -> ''cdw'' ->> ''until'')::timestamp, ''DD/MM/YYYY HH24:MI'') else '''' end end', '''+VAT per '''); end $$;

/* the setting: a price is needed before it is switched on */
do $$ begin perform pg_temp.patch('public.wcc_setting(uuid,text,jsonb,boolean,text)', 'if coalesce((p_value -> ''cdw'' ->> ''on'')::boolean, false) and coalesce((p_value -> ''cdw'' ->> ''day'')::numeric, 0) <= 0 then',
  'if p_value -> ''cdw'' ->> ''mode'' = ''block'' then if coalesce((p_value -> ''cdw'' ->> ''on'')::boolean, false) and (coalesce((p_value -> ''cdw'' ->> ''fee'')::numeric, 0) <= 0 or coalesce((p_value -> ''cdw'' ->> ''days'')::int, 0) < 1) then raise exception ''Enter the CDW price and the number of days that it covers.''; end if;
    elsif coalesce((p_value -> ''cdw'' ->> ''on'')::boolean, false) and coalesce((p_value -> ''cdw'' ->> ''day'')::numeric, 0) <= 0 then', '->> ''mode'' = ''block'' then if'); end $$;

/* ---------- child seats: one or two, AED 40 + VAT for each seat and every 30 days, the same way of counting as Full Insurance ----------
   A seat travels with the booking as "seat:<age>" among its services (seat:0 = under 1 year, seat:? = age not chosen yet). */
do $$ declare v jsonb; begin
  select value into v from web.settings where key = 'pricing' for update;
  if v is not null and not v ? 'seats' then update web.settings set value = v || '{"seats": {"on": true, "fee": 40, "days": 30, "max": 2}}'::jsonb, updated_by = 'SQL_101', updated_at = now() where key = 'pricing'; perform web.note('SQL_101', 'setting changed', 'pricing', null, '{"seats": "Child seats: AED 40 + VAT for each seat and every 30 days, at most 2"}'::jsonb); end if; end $$;
create or replace function web.seat_rule() returns jsonb language sql stable security definer set search_path to 'web' as $$
  select case when coalesce((c ->> 'on')::boolean, false) and coalesce((c ->> 'fee')::numeric, 0) > 0 then jsonb_build_object('fee', (c ->> 'fee')::numeric, 'days', greatest(coalesce((c ->> 'days')::int, 30), 1), 'max', greatest(coalesce((c ->> 'max')::int, 2), 1)) end from (select web.cfg('pricing') -> 'seats' c) x $$;
create or replace function web.seat_info(p_services text[], p_from timestamp, p_days int) returns jsonb language plpgsql stable security definer set search_path to 'web' as $$
declare k jsonb := web.seat_rule(); a text[]; b int; n int; begin
  if k is null then return null; end if; b := greatest(ceil(p_days::numeric / (k ->> 'days')::int), 1);
  a := array(select substring(s from 6) from unnest(coalesce(p_services, '{}')) with ordinality x(s, o) where s ~ '^seat:([0-9]|1[0-2]|\?)$' order by o limit (k ->> 'max')::int); n := cardinality(a);
  return jsonb_build_object('rate', k -> 'fee', 'per', k -> 'days', 'max', k -> 'max', 'n', n, 'ages', to_jsonb(a), 'blocks', b, 'one', (k ->> 'fee')::numeric * b, 'fee', (k ->> 'fee')::numeric * b * n, 'until', p_from + make_interval(days => (k ->> 'days')::int * b)); end $$;
create or replace function web.seat_lines(s jsonb) returns jsonb language sql immutable set search_path to 'web' as $$
  select case when coalesce((s ->> 'n')::int, 0) = 0 then '[]'::jsonb else jsonb_build_array(jsonb_build_object('k', 'seat', 'label', 'Child seat' || case when (s ->> 'n')::int > 1 then ' × ' || (s ->> 'n') else '' end, 'label_ar', 'مقعد أطفال' || case when (s ->> 'n')::int > 1 then ' × ' || (s ->> 'n') else '' end, 'amount', s -> 'fee', 'n', s -> 'n', 'until', s -> 'until')) end $$;
create or replace function web.seat_note(s jsonb) returns text language sql immutable set search_path to 'web' as $$
  select case when coalesce((s ->> 'n')::int, 0) = 0 then null else 'Child seat' || case when (s ->> 'n')::int > 1 then 's: 2' else ': 1' end || ' (' || (select string_agg(case a when '0' then 'under 1 year' when '1' then '1 year' when '?' then 'age not given' else a || ' years' end, ', ') from jsonb_array_elements_text(s -> 'ages') a) || ') - AED ' || trim_scale((s ->> 'rate')::numeric) || '+VAT per seat per ' || (s ->> 'per') || ' days, paid until ' || to_char((s ->> 'until')::timestamp, 'DD/MM/YYYY HH24:MI') end $$;
do $$ begin perform pg_temp.patch('web.quote(web.groups,timestamp,timestamp,text,text,text,bigint,text[],text,boolean)', 'then days else 1 end, 2)); end loop;', 'then days else 1 end, 2)); end loop;
  lines := lines || web.seat_lines(web.seat_info(p_services, p_from, days));', 'web.seat_lines('); end $$;
do $$ begin perform pg_temp.patch('web.quote(web.groups,timestamp,timestamp,text,text,text,bigint,text[],text,boolean)', '''cdw'', cd, ''charge_to''', '''cdw'', cd, ''seats'', web.seat_info(p_services, p_from, days), ''charge_to'''); end $$;
do $$ begin perform pg_temp.patch('web.bundle(boolean)', '''refund_days'', c -> ''refund_days'',', '''refund_days'', c -> ''refund_days'', ''seats'', web.seat_rule(),'); end $$;
do $$ begin perform pg_temp.patch('public.web_book(text,bigint,jsonb)', 'perform pg_advisory_xact_lock(7260, g.id::int);', 'if web.seat_rule() is not null and coalesce(b.quote -> ''services'', ''[]''::jsonb) ? ''seat:?'' then return web.fail(''seat'', ''Choose the age of the child for each child seat.''); end if;
  perform pg_advisory_xact_lock(7260, g.id::int);', '''seat:?'''); end $$;
do $$ begin perform pg_temp.patch('public.web_book(text,bigint,jsonb)', 'case when b.cdw and q -> ''cdw'' ? ''ask'' then', 'web.seat_note(q -> ''seats''), case when b.cdw and q -> ''cdw'' ? ''ask'' then', 'web.seat_note('); end $$;
do $$ begin perform pg_temp.patch('public.wcc_setting(uuid,text,jsonb,boolean,text)', 'if p_value -> ''cdw'' ->> ''mode'' = ''block'' then if', 'if coalesce((p_value -> ''seats'' ->> ''on'')::boolean, false) and (coalesce((p_value -> ''seats'' ->> ''fee'')::numeric, 0) <= 0 or coalesce((p_value -> ''seats'' ->> ''days'')::int, 0) < 1) then raise exception ''Enter the price of a child seat and the number of days that it covers.''; end if;
    if p_value -> ''cdw'' ->> ''mode'' = ''block'' then if', '''seats'' ->> ''on'''); end $$;

do $$ begin perform pg_temp.patch('web.later_json(web.accounts)', '''cdw'', b.cdw,', '''cdw'', b.cdw, ''seats'', b.quote -> ''seats'' -> ''ages'','); end $$;

/* ---------- extensions in PRS ---------- */
/* until when the insurance (cdw) or the child seats (seat) of an agreement are paid. Only for amounts that follow the rule (also of an earlier price);
   anything else is an own agreement with the customer and is charged again as before. An invoice inside a paid time makes it longer; later ones start their own days. */
create or replace function ra.cover(p_agr bigint, p_kind text) returns jsonb language plpgsql stable security definer set search_path to 'ra', 'web', 'public' as $$
declare k jsonb := case p_kind when 'seat' then web.seat_rule() else web.cdw_rule() end; re text := case p_kind when 'seat' then '(child|baby)\s*seat|booster' else '(^|[^a-z])s?cdw([^a-z]|$)|full\s*insurance|collision\s*damage' end; fees numeric[]; r record; un timestamp; f numeric; n int; d int; m int := 1; lb text; begin
  if k is null then return null; end if; d := (k ->> 'days')::int;
  select array_agg(x order by x desc) into fees from (select (k ->> 'fee')::numeric x union select (value -> case p_kind when 'seat' then 'seats' else 'cdw' end ->> 'fee')::numeric from web.versions where kind = 'setting' and ref = 'pricing' and jsonb_typeof(value -> case p_kind when 'seat' then 'seats' else 'cdw' end -> 'fee') = 'number' and (p_kind = 'seat' or value -> 'cdw' ->> 'mode' = 'block')) z where x > 0;
  for r in select coalesce(i.period_from, a.open_at) s, sum((l ->> 'amount')::numeric) amt, sum(coalesce(substring(l ->> 'label' from '[x×]\s*(\d)')::int, 1))::int seats, max(l ->> 'label') lab from ra.invoices i join ra.agreements a on a.id = i.agreement_id cross join lateral jsonb_array_elements(i.lines) l
     where i.agreement_id = p_agr and i.status = 'issued' and i.kind in ('rental', 'renewal', 'adjustment') and l ->> 'label' ~* re and l ->> 'amount' is not null group by i.id, 1 order by 1, i.id loop
    if r.amt <= 0 then continue; end if; m := case when p_kind = 'seat' then greatest(r.seats, 1) else 1 end; lb := r.lab; f := null; foreach f in array fees loop exit when mod(r.amt, f * m) = 0; f := null; end loop; if f is null then return null; end if;
    n := (r.amt / (f * m))::int; un := case when un is null or r.s > un then r.s else un end + make_interval(days => d * n); end loop;
  if un is null then return null; end if; return jsonb_build_object('until', un, 'unit', (k ->> 'fee')::numeric * m, 'days', d, 'label', case when p_kind = 'seat' then case when m > 1 then 'Child seat × ' || m else 'Child seat' end end); end $$;
create or replace function ra.cover_n(c jsonb, p_to timestamp) returns int language sql immutable set search_path to 'ra' as $$ select case when c is null then null when p_to is null then 1 else greatest(ceil((extract(epoch from (p_to - (c ->> 'until')::timestamp)) / 3600 - 2) / (24 * (c ->> 'days')::int)), 0)::int end $$;
create or replace function ra.cover_line(x jsonb, c jsonb, n int) returns jsonb language sql stable set search_path to 'ra' as $$
  select x || jsonb_build_object('amount', (c ->> 'unit')::numeric * n, 'cover', c, 'detail', case when n = 0 then 'Covered until ' || to_char((c ->> 'until')::timestamp, 'DD/MM/YYYY HH24:MI') else 'Next ' || ((c ->> 'days')::int * n) || ' days, until ' || to_char((c ->> 'until')::timestamp + make_interval(days => (c ->> 'days')::int * n), 'DD/MM/YYYY HH24:MI') end) $$;
/* what an extension until p_to adds: 0 inside the paid time (2 hours of tolerance, like the rent), otherwise the price of each further started period */
create or replace function ra.renewal_extras(p_agr bigint, p_to timestamp) returns jsonb language sql stable security definer set search_path to 'ra', 'public' as $$
  with c as (select ra.cover(p_agr, 'cdw') c, ra.cover(p_agr, 'seat') s)
  select coalesce((select jsonb_agg(case when x ->> 'carry' = 'cdw' and c.c is not null then ra.cover_line(x, c.c, ra.cover_n(c.c, p_to)) else x end order by o) from jsonb_array_elements(ra.renewal_extras(p_agr)) with ordinality y(x, o)), '[]'::jsonb)
    || case when c.s is null then '[]'::jsonb else jsonb_build_array(ra.cover_line(jsonb_build_object('label', c.s ->> 'label', 'vat', true, 'carry', 'seat'), c.s, ra.cover_n(c.s, p_to))) end from c $$;
do $$ begin perform pg_temp.patch('public.ra_renewal_create(uuid,bigint,jsonb)', 'else ra.renewal_extras(a.id) end;', 'else ra.renewal_extras(a.id, toat) end;', 'ra.renewal_extras(a.id, toat)'); end $$;
do $$ begin perform pg_temp.patch('public.ra_renewal_extras(uuid,bigint)', 'return ra.renewal_extras(p_id);', 'return ra.renewal_extras(p_id, null);'); end $$;
create or replace function public.ra_cdw_rule(p_token uuid) returns jsonb language plpgsql security definer set search_path to 'ra', 'web', 'dw', 'public' as $$ begin perform ra.need(p_token, 'ra.agreements', 'view'); return coalesce(web.cdw_rule(), '{}'::jsonb) || jsonb_build_object('seat', web.seat_rule()); end $$;
do $$ declare r record; begin
  for r in select p.oid::regprocedure sig, p.proname n from pg_proc p join pg_namespace s on s.oid = p.pronamespace where (s.nspname = 'web' and p.proname in ('cdw_rule', 'seat_rule', 'seat_info', 'seat_lines', 'seat_note')) or (s.nspname = 'ra' and p.proname in ('cover', 'cover_n', 'cover_line', 'renewal_extras')) or (s.nspname = 'public' and p.proname = 'ra_cdw_rule') loop
    execute format('revoke all on function %s from public, anon, authenticated', r.sig); if r.n = 'ra_cdw_rule' then execute format('grant execute on function %s to anon, authenticated', r.sig); end if; end loop; end $$;
/* the words that customers read: only while they are the delivered ones */
update web.pages set body = replace(body, 'Collision Damage Waiver (CDW) can be bought for an extra fee and needs a valid police report.', 'Full Insurance (CDW) can be added when you book and needs a valid police report.') || E'\n\n## Full Insurance (CDW)\n\n{{cdw}}\n\n## Child seats\n\n{{seats}}', updated_at = now(), updated_by = 'SQL_101'
 where slug = 'rental-terms' and position('{{cdw}}' in body) = 0;

-- =====================================================================
-- 3. Guides, local pages and landing pages, English and Arabic
--    {{prices}}, {{deposit}}, {{delivery}}, {{cdw}}, {{hours}} and {{documents}} are filled by the website with the present numbers of PRS.
--    A page whose address exists already is not touched.
-- =====================================================================
insert into web.pages (slug, kind, title, title_ar, body, body_ar, seo, faqs, status, sort, updated_by)
select 'car-rental-no-deposit-dubai', 'landing', $p$Rent a car in Dubai without a deposit$p$, $p$استأجر سيارة في دبي بدون تأمين$p$, $p$Yes, you can rent a car from us in Dubai without a security deposit. While you book, choose “No deposit”. You then pay a fee that depends on the number of days, and nothing is blocked or held.

## What it costs

{{deposit}}

After 30 days the pattern starts again: a rental of 35 days costs the fee for 30 days plus the fee for 5 days.

## Deposit or no deposit?

| | Refundable deposit | No deposit |
|---|---|---|
| What you pay at delivery | The full deposit, by card | A fee for your rental period |
| Do you get it back? | Yes, 30 days after the car is returned | No, the fee is not refundable |
| Good for | A long rental when you can wait for the money | A short rental, or when you want to keep the money free |
| Salik, fines, damage | Charged as set out in the rental terms | Charged as set out in the rental terms |

The no-deposit fee is not an insurance. Toll trips, parking, traffic fines, fuel and damage are charged in both cases as described in the [rental terms](/rental-terms/).

## How to book it
Choose a car and your dates, then pick “No deposit” in the last step. You see the rent, the fee and the VAT separately before you send the booking. You pay by card when the car arrives; there is no online payment.$p$, $p$نعم، يمكنك استئجار سيارة منا في دبي دون دفع مبلغ تأمين. اختر «بدون تأمين» أثناء الحجز، فتدفع رسوماً تعتمد على عدد الأيام ولا يُحجز أي مبلغ.

## كم التكلفة؟

{{deposit}}

بعد 30 يوماً يتكرر الحساب نفسه: إيجار 35 يوماً يساوي رسوم 30 يوماً زائد رسوم 5 أيام.

## بتأمين أم بدون تأمين؟

| | تأمين مسترد | بدون تأمين |
|---|---|---|
| ما تدفعه عند التسليم | مبلغ التأمين كاملاً بالبطاقة | رسوماً حسب مدة الإيجار |
| هل يُعاد إليك؟ | نعم، بعد 30 يوماً من إرجاع السيارة | لا، الرسوم غير مستردة |
| مناسب لـ | الإيجار الطويل إن كنت تستطيع الانتظار | الإيجار القصير أو لمن يفضل عدم تجميد المبلغ |
| سالك والمخالفات والأضرار | وفق شروط التأجير | وفق شروط التأجير |

رسوم «بدون تأمين» ليست تأميناً على السيارة. تُحتسب رحلات سالك والمواقف والمخالفات والوقود والأضرار في الحالتين وفق [شروط التأجير](/rental-terms/).

## كيف تحجز؟
اختر السيارة والتواريخ ثم «بدون تأمين» في الخطوة الأخيرة. ترى الإيجار والرسوم والضريبة كلاً على حدة قبل الإرسال، وتدفع بالبطاقة عند وصول السيارة.$p$, $j${"title":"Car Rental Dubai Without Deposit","title_ar":"تأجير سيارات في دبي بدون تأمين","description":"Rent a car in Dubai with no deposit: pay a small fee instead, from 1 day to several months. See the exact fee for your rental period before you book.","description_ar":"استأجر سيارة في دبي بدون مبلغ تأمين مقابل رسوم بسيطة، من يوم واحد إلى عدة أشهر. ترى الرسوم الدقيقة قبل الحجز."}$j$::jsonb, $j$[{"q":"Is the no-deposit fee refundable?","a":"No. It is paid instead of the deposit and stays with us. If you want your money back after the rental, choose the refundable deposit.","q_ar":"هل رسوم «بدون تأمين» مستردة؟","a_ar":"لا. تُدفع بدلاً من التأمين ولا تُعاد. إن أردت استعادة المبلغ بعد الإيجار فاختر التأمين المسترد."},{"q":"Can tourists rent without a deposit too?","a":"Yes. The choice is open to tourists and UAE residents, for daily, weekly and monthly rentals.","q_ar":"هل يمكن للسياح الاستئجار بدون تأمين؟","a_ar":"نعم. الخيار متاح للسياح والمقيمين في الإيجار اليومي والأسبوعي والشهري."},{"q":"Can I book without paying online?","a":"Yes. We never ask for card details on this website. You pay by card on our card terminal when the car is delivered.","q_ar":"هل يمكنني الحجز دون الدفع عبر الإنترنت؟","a_ar":"نعم. لا نطلب بيانات البطاقة على هذا الموقع إطلاقاً، بل تدفع بالبطاقة على جهاز الدفع عند تسليم السيارة."}]$j$::jsonb, 'published', 51, 'SQL_101'
where not exists (select 1 from web.pages where slug = 'car-rental-no-deposit-dubai');
insert into web.pages (slug, kind, title, title_ar, body, body_ar, seo, faqs, status, sort, updated_by)
select 'rent-a-car-pay-on-delivery-dubai', 'landing', $p$Rent a car in Dubai and pay on delivery$p$, $p$استأجر سيارة في دبي وادفع عند التسليم$p$, $p$You can book a car with Premium Car Rentals without entering a card number. This website has no online payment at all. Our representative brings the car and a card terminal, and you pay by debit or credit card when you receive the keys.

## How it works
- **Book online.** Choose the car, the model year, your dates and the address.
- **We check and confirm.** A person on our team looks at your documents and confirms the booking.
- **We bring the car.** You check it together with our representative.
- **You pay by card.** Rent, VAT and either the refundable deposit or the no-deposit fee.

## What you pay when
| Moment | What you pay |
|---|---|
| When you book | Nothing |
| When the car is delivered | Rent, VAT, delivery if it is charged, and the deposit or the no-deposit fee |
| After the rental | Salik trips, parking, fines or extra kilometres, if there were any |

## Pick up at our office instead
You can also collect the car in [Jumeirah Lake Towers](/car-rental-jlt/) and pay by card at the counter. Payment is by card only.$p$, $p$يمكنك حجز سيارة لدى بريميوم كار رنتلز دون إدخال رقم بطاقة، فلا يوجد دفع إلكتروني في هذا الموقع. يحضر مندوبنا السيارة وجهاز الدفع، وتدفع ببطاقة الخصم أو الائتمان عند استلام المفاتيح.

## كيف يتم ذلك؟
- **احجز عبر الموقع.** اختر السيارة وسنة الصنع والتواريخ والعنوان.
- **نراجع ونؤكد.** يراجع أحد أفراد فريقنا مستنداتك ويؤكد الحجز.
- **نحضر السيارة.** تفحصها مع مندوبنا.
- **تدفع بالبطاقة.** الإيجار والضريبة والتأمين المسترد أو رسوم «بدون تأمين».

## متى تدفع وماذا؟
| الوقت | ما تدفعه |
|---|---|
| عند الحجز | لا شيء |
| عند تسليم السيارة | الإيجار والضريبة والتوصيل إن وُجد، والتأمين أو رسوم «بدون تأمين» |
| بعد الإيجار | رحلات سالك والمواقف والمخالفات والكيلومترات الإضافية إن وُجدت |

## أو استلم من مكتبنا
يمكنك استلام السيارة من [أبراج بحيرات جميرا](/car-rental-jlt/) والدفع بالبطاقة في المكتب. الدفع بالبطاقة فقط.$p$, $j${"title":"Rent a Car Dubai, Pay on Delivery","title_ar":"استئجار سيارة في دبي والدفع عند التسليم","description":"Book a rental car in Dubai without online payment. We bring the car and a card terminal, and you pay by debit or credit card when you get the keys.","description_ar":"احجز سيارة في دبي دون أي دفع إلكتروني. نحضر السيارة وجهاز الدفع إليك، وتدفع ببطاقة الخصم أو الائتمان عند استلام المفاتيح."}$j$::jsonb, $j$[{"q":"Can I book without paying online?","a":"Yes. We never ask for card details on this website. You pay by card on our card terminal when the car is delivered.","q_ar":"هل يمكنني الحجز دون الدفع عبر الإنترنت؟","a_ar":"نعم. لا نطلب بيانات البطاقة على هذا الموقع إطلاقاً، بل تدفع بالبطاقة على جهاز الدفع عند تسليم السيارة."},{"q":"Which cards can I use?","a":"A debit or credit card on our terminal at delivery. Payment is by card only.","q_ar":"ما البطاقات المقبولة؟","a_ar":"بطاقة خصم أو ائتمان على جهاز الدفع عند التسليم. الدفع بالبطاقة فقط."},{"q":"Is my booking confirmed at once?","a":"You send a request and we keep a car for you. The booking is confirmed when our team has checked your documents; you follow this in your account.","q_ar":"هل يتأكد الحجز فوراً؟","a_ar":"ترسل طلباً ونحتفظ لك بسيارة، ويتأكد الحجز بعد مراجعة مستنداتك، وتتابع ذلك من حسابك."}]$j$::jsonb, 'published', 52, 'SQL_101'
where not exists (select 1 from web.pages where slug = 'rent-a-car-pay-on-delivery-dubai');
insert into web.pages (slug, kind, title, title_ar, body, body_ar, seo, faqs, status, sort, updated_by)
select 'economy-car-rental-dubai', 'landing', $p$Economy car rental in Dubai$p$, $p$تأجير سيارات اقتصادية في دبي$p$, $p$An economy car is the lowest-priced way to rent in Dubai: easy to park, light on fuel and large enough for daily trips. This table shows what we have and what it costs today.

{{prices:economy}}

## How to pay less for the same car
- **Look at the older model year.** The same car from an earlier year often has a lower price. Each year is listed separately.
- **Compare six days with seven.** From seven days the weekly price applies, and delivery is free.
- **Take a month if you need three weeks or more.** The monthly price is the lowest per day.
- **Count the kilometres.** 200 km a day are included. A trip to Abu Dhabi and back is roughly 280 km.

## Who an economy car suits
One or two people, commuters, students and visitors who stay in the city. With three adults and suitcases, look at a sedan or an [SUV](/suv-rental-dubai/) instead.$p$, $p$السيارة الاقتصادية هي أقل خيارات الاستئجار سعراً في دبي: سهلة الركن وموفرة للوقود وتكفي للتنقل اليومي. يوضح الجدول ما لدينا وأسعاره اليوم.

{{prices:economy}}

## كيف تدفع أقل للسيارة نفسها؟
- **انظر إلى سنة صنع أقدم.** غالباً ما يكون سعرها أقل، ولكل سنة صفحتها.
- **قارن ستة أيام بسبعة.** يبدأ السعر الأسبوعي من سبعة أيام ويصبح التوصيل مجانياً.
- **اختر الشهر إن احتجت ثلاثة أسابيع أو أكثر.** السعر الشهري هو الأقل لليوم.
- **احسب الكيلومترات.** يشمل الإيجار 200 كم في اليوم. والرحلة إلى أبوظبي والعودة نحو 280 كم.

## لمن تناسب؟
لشخص أو شخصين وللموظفين والطلاب والزوار داخل المدينة. ومع ثلاثة بالغين وحقائب اختر سيدان أو [دفع رباعي](/suv-rental-dubai/).$p$, $j${"title":"Cheap & Economy Car Rental Dubai","title_ar":"تأجير سيارات اقتصادية ورخيصة في دبي","description":"Affordable small cars to rent in Dubai by the day, week or month. Compare current prices of every model year and pay by card when the car arrives.","description_ar":"سيارات صغيرة بأسعار مناسبة للإيجار في دبي باليوم أو الأسبوع أو الشهر. قارن أسعار كل سنة صنع وادفع بالبطاقة عند الاستلام."}$j$::jsonb, $j$[{"q":"Can I choose the model year?","a":"Yes. Every model year is listed on its own page with its own photo, price and availability, for example 2023, 2024 and 2025 of the same car. You book the year that you chose; the colour and the exact car are assigned by us.","q_ar":"هل يمكنني اختيار سنة الصنع؟","a_ar":"نعم. لكل سنة صنع صفحتها وصورتها وسعرها وتوفرها، مثل 2023 و2024 و2025 للسيارة نفسها. تحجز السنة التي اخترتها، ونحدد نحن اللون والسيارة نفسها."},{"q":"How many kilometres are included?","a":"200 km per day, or 4,500 km per 30 days on monthly rentals. Extra kilometres are AED 0.50 each plus VAT.","q_ar":"كم كيلومتراً يشمل الإيجار؟","a_ar":"200 كم في اليوم أو 4,500 كم لكل 30 يوماً في الإيجار الشهري. والكيلومتر الإضافي 0.50 درهم زائد الضريبة."},{"q":"Can I book without paying online?","a":"Yes. We never ask for card details on this website. You pay by card on our card terminal when the car is delivered.","q_ar":"هل يمكنني الحجز دون الدفع عبر الإنترنت؟","a_ar":"نعم. لا نطلب بيانات البطاقة على هذا الموقع إطلاقاً، بل تدفع بالبطاقة على جهاز الدفع عند تسليم السيارة."}]$j$::jsonb, 'published', 53, 'SQL_101'
where not exists (select 1 from web.pages where slug = 'economy-car-rental-dubai');
insert into web.pages (slug, kind, title, title_ar, body, body_ar, seo, faqs, status, sort, updated_by)
select 'suv-rental-dubai', 'landing', $p$SUV rental in Dubai$p$, $p$تأجير سيارات دفع رباعي في دبي$p$, $p$An SUV gives you a higher seat, a wider boot and more room for five people. These are our SUVs with their present prices, lowest monthly price first.

{{prices:suv}}

## Compact or mid-size?
| | Compact SUV | Mid-size SUV |
|---|---|---|
| Examples in our fleet | Nissan Kicks, Toyota Raize, Hyundai Creta, MG ZS | Hyundai Tucson, Kia Sportage, Mazda CX-5, Renault Koleos |
| Best for | City parking, two to four people | Families, longer trips, more luggage |

For six or seven people see [seven-seaters](/7-seater-car-rental-dubai/).

## Before you leave the road
Our SUVs are for normal roads. Driving on sand or off-road can cause damage that the insurance does not cover. Ask us first if your plan includes a desert camp, and use a tour vehicle for the dunes.$p$, $p$تمنحك سيارة الدفع الرباعي مقعداً أعلى وصندوقاً أوسع ومساحة أكبر لخمسة أشخاص. هذه سياراتنا بأسعارها الحالية، والأقل شهرياً أولاً.

{{prices:suv}}

## مدمجة أم متوسطة؟
| | دفع رباعي مدمجة | دفع رباعي متوسطة |
|---|---|---|
| أمثلة من أسطولنا | نيسان كيكس، تويوتا رايز، هيونداي كريتا، إم جي ZS | هيونداي توسان، كيا سبورتاج، مازدا CX-5، رينو كوليوس |
| الأنسب لـ | مواقف المدينة ومن شخصين إلى أربعة | العائلات والرحلات الطويلة والأمتعة |

لستة أو سبعة أشخاص شاهد [سيارات السبعة مقاعد](/7-seater-car-rental-dubai/).

## قبل الخروج عن الطريق
سياراتنا مخصصة للطرق العادية. قد تسبب القيادة على الرمال أضراراً لا يغطيها التأمين. اسألنا أولاً إن كانت خطتك تشمل مخيماً صحراوياً.$p$, $j${"title":"SUV Rental Dubai","title_ar":"تأجير سيارات دفع رباعي في دبي","description":"Rent an SUV in Dubai by the day, week or month. Compare compact and mid-size SUVs by model year, seats and current price, with delivery to your door.","description_ar":"استأجر سيارة دفع رباعي في دبي باليوم أو الأسبوع أو الشهر. قارن الموديلات حسب سنة الصنع والمقاعد والسعر الحالي مع التوصيل إليك."}$j$::jsonb, $j$[{"q":"Can I choose the model year?","a":"Yes. Every model year is listed on its own page with its own photo, price and availability, for example 2023, 2024 and 2025 of the same car. You book the year that you chose; the colour and the exact car are assigned by us.","q_ar":"هل يمكنني اختيار سنة الصنع؟","a_ar":"نعم. لكل سنة صنع صفحتها وصورتها وسعرها وتوفرها، مثل 2023 و2024 و2025 للسيارة نفسها. تحجز السنة التي اخترتها، ونحدد نحن اللون والسيارة نفسها."},{"q":"Can I take the SUV into the desert?","a":"No. The cars are for normal roads. For dunes, book a desert tour with its own vehicles.","q_ar":"هل يمكنني القيادة في الصحراء؟","a_ar":"لا. السيارات للطرق العادية. للكثبان الرملية احجز جولة صحراوية بمركباتها."},{"q":"How many kilometres are included?","a":"200 km per day, or 4,500 km per 30 days on monthly rentals. Extra kilometres are AED 0.50 each plus VAT.","q_ar":"كم كيلومتراً يشمل الإيجار؟","a_ar":"200 كم في اليوم أو 4,500 كم لكل 30 يوماً في الإيجار الشهري. والكيلومتر الإضافي 0.50 درهم زائد الضريبة."}]$j$::jsonb, 'published', 54, 'SQL_101'
where not exists (select 1 from web.pages where slug = 'suv-rental-dubai');
insert into web.pages (slug, kind, title, title_ar, body, body_ar, seo, faqs, status, sort, updated_by)
select '7-seater-car-rental-dubai', 'landing', $p$Seven-seater car rental in Dubai$p$, $p$تأجير سيارات 7 مقاعد في دبي$p$, $p$A seven-seater keeps a family or a group in one car. These are the seven-seat cars in our fleet with their present prices.

{{prices:seven}}

## Seven people or seven people with luggage?
With the third row in use, the boot is small in every car of this size. Plan it like this:
- **Up to five people with suitcases:** fold the third row and use the full boot.
- **Six or seven people without much luggage:** use all three rows.
- **Seven people arriving from the airport with suitcases:** plan a second car or a taxi for the bags.

## Children
From 1 January 2027 federal rules ask for a child seat, fitted in the rear, for children aged four and under. The front seat is for children older than ten or at least 145 cm tall. You can add one or two child seats while you book.

{{seats}}$p$, $p$تجمع سيارة السبعة مقاعد العائلة أو المجموعة في سيارة واحدة. هذه سياراتنا بسبعة مقاعد بأسعارها الحالية.

{{prices:seven}}

## سبعة أشخاص أم سبعة مع أمتعة؟
عند استخدام الصف الثالث يصبح الصندوق صغيراً في كل السيارات من هذا الحجم، لذلك:
- **حتى خمسة أشخاص مع حقائب:** اطوِ الصف الثالث واستخدم الصندوق كاملاً.
- **ستة أو سبعة أشخاص بأمتعة قليلة:** استخدم الصفوف الثلاثة.
- **سبعة أشخاص من المطار مع حقائب:** خطط لسيارة ثانية أو سيارة أجرة للحقائب.

## الأطفال
ابتداءً من 1 يناير 2027 تشترط القواعد الاتحادية مقعد أطفال في الخلف لمن هم في الرابعة أو أقل. والمقعد الأمامي لمن تجاوز العاشرة أو بلغ طوله 145 سم على الأقل. يمكنك إضافة مقعد أو مقعدين للأطفال أثناء الحجز.

{{seats}}$p$, $j${"title":"7-Seater Car Rental Dubai","title_ar":"تأجير سيارات 7 مقاعد في دبي","description":"Rent a seven-seater in Dubai for a family or group. See which seven-seat cars we have, what they cost per day, week and month, and how much luggage fits.","description_ar":"استأجر سيارة بسبعة مقاعد في دبي للعائلة أو المجموعة. شاهد السيارات المتوفرة وأسعارها لليوم والأسبوع والشهر ومساحة الأمتعة."}$j$::jsonb, $j$[{"q":"Can I choose the model year?","a":"Yes. Every model year is listed on its own page with its own photo, price and availability, for example 2023, 2024 and 2025 of the same car. You book the year that you chose; the colour and the exact car are assigned by us.","q_ar":"هل يمكنني اختيار سنة الصنع؟","a_ar":"نعم. لكل سنة صنع صفحتها وصورتها وسعرها وتوفرها، مثل 2023 و2024 و2025 للسيارة نفسها. تحجز السنة التي اخترتها، ونحدد نحن اللون والسيارة نفسها."},{"q":"How early should I book a seven-seater?","a":"As early as you can: we have fewer seven-seaters than smaller cars. The page of each car shows whether it is free on your dates.","q_ar":"متى أحجز سيارة بسبعة مقاعد؟","a_ar":"في أقرب وقت، فعددها أقل من السيارات الأصغر. تعرض صفحة كل سيارة توفرها في تواريخك."},{"q":"Can I book without paying online?","a":"Yes. We never ask for card details on this website. You pay by card on our card terminal when the car is delivered.","q_ar":"هل يمكنني الحجز دون الدفع عبر الإنترنت؟","a_ar":"نعم. لا نطلب بيانات البطاقة على هذا الموقع إطلاقاً، بل تدفع بالبطاقة على جهاز الدفع عند تسليم السيارة."}]$j$::jsonb, 'published', 55, 'SQL_101'
where not exists (select 1 from web.pages where slug = '7-seater-car-rental-dubai');
insert into web.pages (slug, kind, title, title_ar, body, body_ar, seo, faqs, status, sort, updated_by)
select 'car-rental-dubai-marina', 'landing', $p$Car rental in Dubai Marina and JBR$p$, $p$تأجير سيارات في دبي مارينا وJBR$p$, $p$Our office is in Jumeirah Lake Towers, directly across Sheikh Zayed Road from Dubai Marina. If you stay in the Marina or at Jumeirah Beach Residence, you can collect the car from us or have it brought to your tower or hotel.

## Collect it or have it delivered
| | Collect in JLT | Delivery to the Marina or JBR |
|---|---|---|
| Where | Ground floor, Jumeirah Business Centre 1, Cluster G | The entrance or the visitor parking of your building |
| When | Monday to Saturday, 9:00 AM to 7:00 PM | The same hours |
| Cost | No delivery charge | See the table; free from 7 days |

The tram and the metro footbridges connect the two sides, so the office is easy to reach without a car.

{{delivery}}

## Good to know about the Marina
- Towers have limited visitor parking. Ask your reception where the car can be handed over, and write it in the address field.
- Street parking in the Marina and JBR is paid. The [parking and Salik guide](/blog/salik-and-parking-rental-car-dubai/) explains how to pay.
- In the evening and at weekends the roads around The Walk are slow. A morning delivery is easier.$p$, $p$يقع مكتبنا في أبراج بحيرات جميرا مباشرة مقابل دبي مارينا على الجانب الآخر من شارع الشيخ زايد. إن كنت تقيم في المارينا أو جي بي آر، يمكنك استلام السيارة من المكتب أو نوصلها إلى برجك أو فندقك.

## استلام أم توصيل؟
| | الاستلام من JLT | التوصيل إلى المارينا أو JBR |
|---|---|---|
| المكان | الطابق الأرضي، مركز جميرا للأعمال 1، المجمع G | مدخل المبنى أو مواقف الزوار |
| الوقت | من الاثنين إلى السبت، 9 صباحاً حتى 7 مساءً | الأوقات نفسها |
| التكلفة | دون رسوم توصيل | انظر الجدول، ومجاني من 7 أيام |

يربط الترام وجسور المشاة عند المترو بين الجانبين، فيسهل الوصول إلى المكتب دون سيارة.

{{delivery}}

## معلومات عن المارينا
- مواقف الزوار في الأبراج محدودة. اسأل الاستقبال أين يمكن تسليم السيارة واكتب ذلك في خانة العنوان.
- مواقف الشوارع مدفوعة. يشرح [دليل المواقف وسالك](/blog/salik-and-parking-rental-car-dubai/) طريقة الدفع.
- تزدحم الطرق مساءً وفي عطلة نهاية الأسبوع، والتسليم صباحاً أسهل.$p$, $j${"title":"Car Rental Dubai Marina & JBR","title_ar":"تأجير سيارات في دبي مارينا وجي بي آر","description":"Rent a car near Dubai Marina and JBR. Our office is across Sheikh Zayed Road in JLT: collect it there or have it brought to your tower or hotel.","description_ar":"استأجر سيارة قرب دبي مارينا وجي بي آر. مكتبنا مقابل المارينا في أبراج بحيرات جميرا: استلمها منه أو نوصلها إلى برجك أو فندقك."}$j$::jsonb, $j$[{"q":"Where can I rent a car near Dubai Marina?","a":"Premium Car Rentals is in Jumeirah Lake Towers, Cluster G, across Sheikh Zayed Road from Dubai Marina. You can collect the car there or have it delivered to the Marina or JBR.","q_ar":"أين أستأجر سيارة قرب دبي مارينا؟","a_ar":"يقع مكتب بريميوم كار رنتلز في أبراج بحيرات جميرا، المجمع G، مقابل دبي مارينا. يمكنك الاستلام منه أو طلب التوصيل إلى المارينا أو جي بي آر."},{"q":"Can I book without paying online?","a":"Yes. We never ask for card details on this website. You pay by card on our card terminal when the car is delivered.","q_ar":"هل يمكنني الحجز دون الدفع عبر الإنترنت؟","a_ar":"نعم. لا نطلب بيانات البطاقة على هذا الموقع إطلاقاً، بل تدفع بالبطاقة على جهاز الدفع عند تسليم السيارة."},{"q":"How many kilometres are included?","a":"200 km per day, or 4,500 km per 30 days on monthly rentals. Extra kilometres are AED 0.50 each plus VAT.","q_ar":"كم كيلومتراً يشمل الإيجار؟","a_ar":"200 كم في اليوم أو 4,500 كم لكل 30 يوماً في الإيجار الشهري. والكيلومتر الإضافي 0.50 درهم زائد الضريبة."}]$j$::jsonb, 'published', 96, 'SQL_101'
where not exists (select 1 from web.pages where slug = 'car-rental-dubai-marina');
insert into web.pages (slug, kind, title, title_ar, body, body_ar, seo, faqs, status, sort, updated_by)
select 'car-rental-dubai-airport', 'landing', $p$Car rental with delivery to Dubai airport$p$, $p$تأجير سيارات مع التوصيل إلى مطار دبي$p$, $p$We do not have a counter at the airport. We bring the car to you at Dubai International Airport, and a representative meets you with the car and a card terminal.

## Check your arrival time first
We hand over cars from Monday to Saturday between 9:00 AM and 7:00 PM. If you land at night or on a Sunday, take a taxi or the metro to your hotel and have the car brought there the next working day. You also start the rental rested.

## What it costs

{{delivery}}

## Prepare it before you fly
- Create your account and upload your passport and license. Our team checks them before you land.
- Write your flight number and terminal in the message field.
- Keep your phone reachable by WhatsApp after landing, so that our representative can find you.
- Have your debit or credit card with you: payment is by card at the hand-over.

## Giving it back
We can collect the car at the airport too. Plan it within our working hours and leave time for the check of the car before you go to the terminal.$p$, $p$ليس لدينا مكتب داخل المطار، بل نحضر السيارة إليك في مطار دبي الدولي، ويلتقيك مندوبنا بالسيارة وجهاز الدفع.

## تحقق من وقت وصولك أولاً
نسلم السيارات من الاثنين إلى السبت بين 9 صباحاً و7 مساءً. إن وصلت ليلاً أو يوم الأحد فاستقل سيارة أجرة أو المترو إلى فندقك، ونوصل السيارة إليك في يوم العمل التالي.

## كم التكلفة؟

{{delivery}}

## جهّز هذا قبل السفر
- أنشئ حسابك وارفع جواز السفر والرخصة ليراجعها فريقنا قبل وصولك.
- اكتب رقم الرحلة والمبنى في خانة الرسالة.
- أبقِ هاتفك متاحاً على واتساب بعد الهبوط ليجدك مندوبنا.
- احمل بطاقة الخصم أو الائتمان، فالدفع بالبطاقة عند التسليم.

## إرجاع السيارة
يمكننا أيضاً استلام السيارة في المطار خلال ساعات العمل. اترك وقتاً لفحص السيارة قبل التوجه إلى المبنى.$p$, $j${"title":"Car Rental Dubai Airport Delivery","title_ar":"تأجير سيارات مع التوصيل إلى مطار دبي","description":"Have your rental car brought to Dubai airport during our working hours. See the charge, what to prepare before you fly and how the hand-over works.","description_ar":"نوصل سيارتك المستأجرة إلى مطار دبي خلال ساعات العمل. اطلع على الرسوم وما تجهزه قبل السفر وطريقة التسليم."}$j$::jsonb, $j$[{"q":"Can I pick up a car at Dubai airport at night?","a":"No. Hand-overs are from Monday to Saturday, 9:00 AM to 7:00 PM. For a late flight we bring the car to your hotel or home on the next working day.","q_ar":"هل يمكنني استلام السيارة في المطار ليلاً؟","a_ar":"لا. التسليم من الاثنين إلى السبت بين 9 صباحاً و7 مساءً. وللرحلات المتأخرة نوصل السيارة إلى فندقك أو منزلك في يوم العمل التالي."},{"q":"Can I book without paying online?","a":"Yes. We never ask for card details on this website. You pay by card on our card terminal when the car is delivered.","q_ar":"هل يمكنني الحجز دون الدفع عبر الإنترنت؟","a_ar":"نعم. لا نطلب بيانات البطاقة على هذا الموقع إطلاقاً، بل تدفع بالبطاقة على جهاز الدفع عند تسليم السيارة."}]$j$::jsonb, 'published', 97, 'SQL_101'
where not exists (select 1 from web.pages where slug = 'car-rental-dubai-airport');
insert into web.pages (slug, kind, title, title_ar, body, body_ar, seo, faqs, status, sort, updated_by)
select 'car-rental-delivery-dubai', 'landing', $p$Car rental with delivery in Dubai$p$, $p$تأجير سيارات مع التوصيل في دبي$p$, $p$We bring the car to your home, hotel or office, from Monday to Saturday between 9:00 AM and 7:00 PM. You check the car, pay by card and drive.

## Charges

{{delivery}}

Collecting the car yourself at our office in [Jumeirah Lake Towers](/car-rental-jlt/) costs nothing, and so does returning it there.

## Areas in Dubai and where we usually meet
### Jumeirah Lake Towers, Dubai Marina, JBR
Our own neighbourhood. See [JLT](/car-rental-jlt/) and [Dubai Marina and JBR](/car-rental-dubai-marina/).
### Business Bay and Downtown Dubai
Most towers have a drop-off lane at the lobby. Dubai Mall and the area around Burj Khalifa are slow in the evening, so choose the morning if you can.
### Palm Jumeirah
Tell us the name of the building or the hotel. Residential towers need your name at the gate.
### Al Barsha, Barsha Heights and Media City
Easy to reach from our office. Hotels in Barsha Heights share narrow access roads; the hotel entrance works best.
### Deira, Bur Dubai and the airport
We meet you at your hotel or at the [airport](/car-rental-dubai-airport/).

If your area is not named here, enter the address while you book. You see the charge before you send the booking.

## For a quick hand-over
- Enter the building name and mark the place on the map.
- Have your license, your ID or passport and your card ready.
- Plan about 20 minutes: you walk around the car together and sign the agreement.$p$, $p$نوصل السيارة إلى منزلك أو فندقك أو مكتبك من الاثنين إلى السبت بين 9 صباحاً و7 مساءً. تفحص السيارة وتدفع بالبطاقة وتنطلق.

## الرسوم

{{delivery}}

الاستلام من مكتبنا في [أبراج بحيرات جميرا](/car-rental-jlt/) والإرجاع إليه مجانيان.

## مناطق دبي ومكان اللقاء
### أبراج بحيرات جميرا ودبي مارينا وJBR
هي منطقتنا. انظر [JLT](/car-rental-jlt/) و[دبي مارينا وJBR](/car-rental-dubai-marina/).
### الخليج التجاري ووسط مدينة دبي
في معظم الأبراج مسار توقف أمام الردهة. تزدحم منطقة دبي مول وبرج خليفة مساءً، فاختر الصباح إن أمكن.
### نخلة جميرا
اكتب اسم المبنى أو الفندق، فالأبراج السكنية تطلب اسمك عند البوابة.
### البرشاء وبرشاء هايتس ومدينة دبي للإعلام
قريبة من مكتبنا، ومدخل الفندق هو أنسب مكان للقاء.
### ديرة وبر دبي والمطار
نلتقيك في فندقك أو في [المطار](/car-rental-dubai-airport/).

إن لم تجد منطقتك هنا فأدخل العنوان أثناء الحجز، وسترى الرسوم قبل الإرسال.

## لتسليم سريع
- اكتب اسم المبنى وحدد المكان على الخريطة.
- جهّز الرخصة والهوية أو الجواز والبطاقة.
- خصص نحو 20 دقيقة لفحص السيارة وتوقيع العقد.$p$, $j${"title":"Car Rental Dubai With Delivery","title_ar":"تأجير سيارات في دبي مع خدمة التوصيل","description":"Your rental car brought to your home, hotel or office in Dubai and the other emirates. Charges, hours, areas and tips for a quick hand-over.","description_ar":"نوصل سيارتك المستأجرة إلى المنزل أو الفندق أو المكتب في دبي وباقي الإمارات. الرسوم والأوقات والمناطق ونصائح لتسليم سريع."}$j$::jsonb, $j$[{"q":"Is delivery free?","a":"Yes, for rentals of 7 days or more, in every emirate. For a shorter rental the charge depends on the emirate and is shown before you send the booking.","q_ar":"هل التوصيل مجاني؟","a_ar":"نعم للإيجار لمدة 7 أيام أو أكثر في كل الإمارات. وللمدة الأقصر تعتمد الرسوم على الإمارة وتظهر قبل إرسال الحجز."},{"q":"Do you also collect the car at the end?","a":"Yes. Collection from your address has its own charge, shown in the table. You can also return the car to our office in JLT at no cost.","q_ar":"هل تستلمون السيارة في النهاية؟","a_ar":"نعم، وللاستلام من عنوانك رسوم خاصة مبينة في الجدول، أو أعد السيارة إلى مكتبنا مجاناً."}]$j$::jsonb, 'published', 98, 'SQL_101'
where not exists (select 1 from web.pages where slug = 'car-rental-delivery-dubai');
insert into web.pages (slug, kind, title, title_ar, body, body_ar, seo, faqs, status, sort, updated_by)
select 'how-to-rent-a-car-in-dubai', 'blog', $p$How to rent a car in Dubai, step by step$p$, $p$كيف تستأجر سيارة في دبي خطوة بخطوة$p$, $p$To rent a car in Dubai you need an accepted driving license, an identity document and a bank card. With us you must be at least 22 years old. The rest takes a few minutes.

## 1. Check your license first
UAE residents drive with a UAE license. Visitors use the license of their home country if the UAE recognises it, or an International Driving Permit together with it. The [license guide](/blog/driving-license-rent-car-dubai/) explains how to find out.

## 2. Decide how long you need the car
| Rental | Price that applies | Kilometres included |
|---|---|---|
| 1 to 6 days | Daily | 200 km per day |
| 7 to 29 days | Weekly | 200 km per day |
| 30 days or more | Monthly | 4,500 km per 30 days |

## 3. Compare the total, not the daily price
Ask every company for the same list: rent, 5% VAT, delivery, deposit or no-deposit fee, kilometres, toll charge per trip and the insurance excess. A low daily price with 100 km and a high excess can be the more expensive offer.

## 4. Send your documents
{{documents}}

## 5. Look at the car before you sign
- Walk around it and take photos or a video of every side, the wheels and the glass.
- Note the kilometres and the fuel level in the agreement.
- Try the lights, the air conditioning and the phone connection.

## 6. Return it
Bring it back with the same amount of fuel and on time. With us a delay of up to two hours is free; after that one more day is charged. Toll trips and fines arrive with a delay, so the final amount can follow a few days later.$p$, $p$لاستئجار سيارة في دبي تحتاج إلى رخصة قيادة مقبولة ومستند هوية وبطاقة مصرفية. ولدينا يجب ألا يقل عمرك عن 22 عاماً. أما الباقي فلا يستغرق سوى دقائق.

## 1. تحقق من رخصتك أولاً
يقود المقيمون برخصة إماراتية. ويستخدم الزوار رخصة بلدهم إن كانت الإمارات تعترف بها، أو رخصة القيادة الدولية معها. يشرح [دليل الرخص](/blog/driving-license-rent-car-dubai/) كيف تعرف ذلك.

## 2. حدد المدة
| المدة | السعر المطبق | الكيلومترات المشمولة |
|---|---|---|
| من 1 إلى 6 أيام | يومي | 200 كم في اليوم |
| من 7 إلى 29 يوماً | أسبوعي | 200 كم في اليوم |
| 30 يوماً أو أكثر | شهري | 4,500 كم لكل 30 يوماً |

## 3. قارن الإجمالي لا السعر اليومي
اطلب من كل شركة القائمة نفسها: الإيجار وضريبة 5% والتوصيل والتأمين أو رسوم «بدون تأمين» والكيلومترات ورسوم كل رحلة سالك وقيمة التحمل. قد يكون السعر اليومي المنخفض مع 100 كم وتحمل مرتفع هو الأغلى.

## 4. أرسل مستنداتك
{{documents}}

## 5. افحص السيارة قبل التوقيع
- دُر حولها وصوّر كل الجوانب والعجلات والزجاج.
- سجّل قراءة العداد ومستوى الوقود في العقد.
- جرّب الأضواء والتكييف وتوصيل الهاتف.

## 6. أعد السيارة
أعدها في الموعد وبمستوى الوقود نفسه. لدينا التأخير حتى ساعتين مجاني، وبعدها يُحتسب يوم إضافي. تصل رحلات سالك والمخالفات متأخرة، لذلك قد يأتي المبلغ النهائي بعد أيام.$p$, $j${"title":"How to Rent a Car in Dubai","title_ar":"كيف تستأجر سيارة في دبي؟ خطوة بخطوة","description":"What you need, what it costs and what to check: a short guide to renting a car in Dubai, from the documents to the return of the car.","description_ar":"ما تحتاجه وكم يكلف وما الذي تفحصه: دليل قصير لاستئجار سيارة في دبي من المستندات حتى إرجاع السيارة."}$j$::jsonb, $j$[]$j$::jsonb, 'published', 291, 'SQL_101'
where not exists (select 1 from web.pages where slug = 'how-to-rent-a-car-in-dubai');
insert into web.pages (slug, kind, title, title_ar, body, body_ar, seo, faqs, status, sort, updated_by)
select 'driving-license-rent-car-dubai', 'blog', $p$Which driving license do I need to rent a car in Dubai?$p$, $p$أي رخصة قيادة أحتاج لاستئجار سيارة في دبي؟$p$, $p$It depends on two things: whether you are a visitor or a resident, and which country issued your license.

| You are | What you need |
|---|---|
| Visitor with a license from a GCC country or another country on the list of Dubai's Roads and Transport Authority (RTA) | Your home license |
| Visitor with a license from any other country | Your home license and an International Driving Permit issued outside the UAE |
| UAE resident | A UAE driving license |

## How to check your country
The RTA keeps the list, and it changes. Look it up at [rta.ae](https://www.rta.ae) shortly before you travel, or send us a photo of your license with your booking. We check it for every rental and tell you if something is missing.

## The International Driving Permit
- Get it before you fly, from the motoring association or the authority of the country that issued your license.
- A permit is a translation of your license. Always carry both.
- A permit issued in the UAE is meant for trips abroad. It does not help visitors here.

## When you become a resident
With a residence visa you need a UAE license, even when your home license is still valid. Holders of licenses from many countries can exchange them; the RTA explains who can and what to bring.

## Age
The minimum age depends on the company. With us it is 22 years.

This page is general information, not legal advice. The rules of the authorities apply.$p$, $p$يعتمد ذلك على أمرين: هل أنت زائر أم مقيم، وأي دولة أصدرت رخصتك.

| أنت | ما تحتاجه |
|---|---|
| زائر برخصة من دول مجلس التعاون أو دولة أخرى على قائمة هيئة الطرق والمواصلات في دبي (RTA) | رخصة بلدك |
| زائر برخصة من أي دولة أخرى | رخصة بلدك مع رخصة قيادة دولية صادرة خارج الإمارات |
| مقيم في الإمارات | رخصة قيادة إماراتية |

## كيف تتحقق من بلدك؟
تحتفظ هيئة الطرق والمواصلات بالقائمة وهي تتغير. راجعها على [rta.ae](https://www.rta.ae) قبل سفرك بقليل، أو أرسل صورة رخصتك مع الحجز. نتحقق منها في كل إيجار ونخبرك إن نقص شيء.

## رخصة القيادة الدولية
- احصل عليها قبل السفر من نادي السيارات أو الجهة المختصة في بلد إصدار رخصتك.
- هي ترجمة لرخصتك، فاحمل الاثنتين دائماً.
- الرخصة الدولية الصادرة في الإمارات مخصصة للسفر إلى الخارج ولا تفيد الزوار هنا.

## عندما تصبح مقيماً
مع تأشيرة الإقامة تحتاج إلى رخصة إماراتية حتى لو كانت رخصة بلدك سارية. ويمكن لحاملي رخص دول كثيرة استبدالها، وتوضح الهيئة من يحق له ذلك وما المطلوب.

## العمر
يختلف الحد الأدنى من شركة إلى أخرى، ولدينا 22 عاماً.

هذه معلومات عامة وليست استشارة قانونية، وتسري قواعد الجهات المختصة.$p$, $j${"title":"Driving License to Rent a Car in Dubai","title_ar":"رخصة القيادة المطلوبة لاستئجار سيارة في دبي","description":"Home license, International Driving Permit or UAE license: which one visitors and residents need to rent and drive a car in Dubai, and where to check.","description_ar":"رخصة بلدك أو الرخصة الدولية أو الإماراتية: أي رخصة يحتاجها الزوار والمقيمون لاستئجار سيارة وقيادتها في دبي وأين تتحقق."}$j$::jsonb, $j$[]$j$::jsonb, 'published', 292, 'SQL_101'
where not exists (select 1 from web.pages where slug = 'driving-license-rent-car-dubai');
insert into web.pages (slug, kind, title, title_ar, body, body_ar, seo, faqs, status, sort, updated_by)
select 'renting-car-uae-resident-guide', 'blog', $p$Renting a car as a UAE resident: documents, months and costs$p$, $p$استئجار سيارة للمقيم في الإمارات: المستندات والمدة والتكاليف$p$, $p$As a resident you need your Emirates ID, your UAE driving license and a debit or credit card. A foreign license is not enough once you have a residence visa.

## Why many residents rent by the month
- **One amount.** Registration, basic insurance and service of the car are our job.
- **No long commitment.** You extend month by month in your account.
- **You can change.** A small car this month, a seven-seater when the family visits.

## Renting or owning: what to compare
| Cost | Monthly rental | Your own car |
|---|---|---|
| Purchase or loan | None | Yes |
| Registration and basic insurance | Included | Every year |
| Service and wear | Included | Yours |
| Resale risk | None | Yours |
| Salik, parking, fuel, fines | Yours | Yours |

If you need a car for a few months, while you wait for your own or for a project, renting is usually simpler. For many years of daily use, do the sums with your real kilometres.

## What to watch in a monthly contract
- 4,500 km per 30 days are included. More than about 150 km a day costs extra.
- Ending the contract early has a fee, which is stated in the [rental terms](/rental-terms/).
- Traffic fines are registered to the car and passed on to you, sometimes weeks later.

## New in Dubai?
Until your UAE license is issued you can not rent as a resident. Start the exchange early; the [license guide](/blog/driving-license-rent-car-dubai/) has the first steps. Present prices are on the page for [monthly rentals](/monthly-car-rental-dubai/).$p$, $p$يحتاج المقيم إلى الهوية الإماراتية ورخصة القيادة الإماراتية وبطاقة خصم أو ائتمان. ولا تكفي الرخصة الأجنبية بعد الحصول على تأشيرة الإقامة.

## لماذا يستأجر كثير من المقيمين شهرياً؟
- **مبلغ واحد.** التسجيل والتأمين الأساسي والصيانة علينا.
- **دون التزام طويل.** تمدد شهراً بعد شهر من حسابك.
- **يمكنك التغيير.** سيارة صغيرة هذا الشهر وسبعة مقاعد عندما تزورك العائلة.

## الإيجار أم التملك؟
| التكلفة | إيجار شهري | سيارتك الخاصة |
|---|---|---|
| الشراء أو القرض | لا يوجد | نعم |
| التسجيل والتأمين الأساسي | مشمول | كل عام |
| الصيانة والاستهلاك | مشمول | عليك |
| خسارة إعادة البيع | لا يوجد | عليك |
| سالك والمواقف والوقود والمخالفات | عليك | عليك |

إن احتجت السيارة لبضعة أشهر فالإيجار أسهل غالباً، أما للاستخدام اليومي لسنوات فاحسب التكلفة بكيلومتراتك الفعلية.

## انتبه في العقد الشهري إلى
- يشمل 4,500 كم لكل 30 يوماً، وما يزيد عن نحو 150 كم يومياً له تكلفة إضافية.
- لإنهاء العقد مبكراً رسوم مذكورة في [شروط التأجير](/rental-terms/).
- تُسجل المخالفات على السيارة وتُحوّل إليك، أحياناً بعد أسابيع.

## جديد في دبي؟
لا يمكنك الاستئجار كمقيم قبل صدور رخصتك الإماراتية، فابدأ الاستبدال مبكراً. في [دليل الرخص](/blog/driving-license-rent-car-dubai/) أولى الخطوات، والأسعار الحالية في صفحة [الإيجار الشهري](/monthly-car-rental-dubai/).$p$, $j${"title":"UAE Resident Guide to Renting a Car","title_ar":"دليل المقيم في الإمارات لاستئجار سيارة","description":"Emirates ID, UAE license and a card: how residents rent by the month in Dubai, what is included, and when renting is simpler than owning a car.","description_ar":"الهوية والرخصة الإماراتية وبطاقة: كيف يستأجر المقيمون شهرياً في دبي وماذا يشمل السعر ومتى يكون الإيجار أسهل من التملك."}$j$::jsonb, $j$[]$j$::jsonb, 'published', 293, 'SQL_101'
where not exists (select 1 from web.pages where slug = 'renting-car-uae-resident-guide');
insert into web.pages (slug, kind, title, title_ar, body, body_ar, seo, faqs, status, sort, updated_by)
select 'refundable-deposit-car-rental-dubai', 'blog', $p$Security deposits for rental cars in Dubai: how they work$p$, $p$مبلغ التأمين عند استئجار سيارة في دبي: كيف يعمل؟$p$, $p$A security deposit is money that you leave with the rental company and get back after the rental. It is there because toll trips and traffic fines reach the company days or weeks after they happen.

## What it is for
- Salik trips and parking that were not paid yet
- Traffic fines from your rental period
- Extra kilometres or missing fuel
- Damage that you are responsible for under the agreement

## When you get it back
With us the deposit is refunded 30 days after the car is returned, as stated in our [rental terms](/rental-terms/). Amounts that are still open, such as a fine, are shown to you.

## How to get it back without questions
- Take photos of the car, the kilometres and the fuel level when you receive it and when you return it.
- Keep the agreement and the receipt. Both are in your account.
- Tell us at once if your bank details or your phone number change.

## The other way: no deposit
Instead of the deposit you can pay a fee that depends on the number of days. You do not get it back, but nothing is held.

{{deposit}}

Which one is cheaper for you? The deposit costs nothing in the end if you can wait. The fee costs a fixed amount and leaves your money free. The page [car rental without a deposit](/car-rental-no-deposit-dubai/) compares both.$p$, $p$مبلغ التأمين هو مبلغ تتركه لدى شركة التأجير وتستعيده بعد الإيجار. والسبب أن رحلات سالك والمخالفات تصل إلى الشركة بعد أيام أو أسابيع من وقوعها.

## ماذا يغطي؟
- رحلات سالك والمواقف غير المدفوعة
- المخالفات المرورية خلال فترة الإيجار
- الكيلومترات الإضافية أو نقص الوقود
- الأضرار التي تتحملها وفق العقد

## متى تستعيده؟
لدينا يُعاد التأمين بعد 30 يوماً من إرجاع السيارة كما ورد في [شروط التأجير](/rental-terms/). وتظهر لك أي مبالغ معلقة مثل المخالفات.

## كيف تستعيده بسهولة؟
- صوّر السيارة والعداد ومستوى الوقود عند الاستلام وعند الإرجاع.
- احتفظ بالعقد والإيصال، وكلاهما في حسابك.
- أخبرنا فوراً إن تغيرت بياناتك المصرفية أو رقم هاتفك.

## البديل: بدون تأمين
بدلاً من التأمين يمكنك دفع رسوم تعتمد على عدد الأيام. لا تُعاد إليك، لكن لا يُحتجز أي مبلغ.

{{deposit}}

أيهما أوفر؟ التأمين لا يكلفك شيئاً في النهاية إن كنت تستطيع الانتظار، والرسوم مبلغ ثابت يبقي مالك متاحاً. تقارن صفحة [التأجير بدون تأمين](/car-rental-no-deposit-dubai/) بينهما.$p$, $j${"title":"Car Rental Deposit in Dubai Explained","title_ar":"شرح مبلغ التأمين في تأجير السيارات بدبي","description":"Why rental companies in Dubai take a deposit, what it covers, when you get it back and what you can do instead of paying one.","description_ar":"لماذا تطلب شركات التأجير في دبي مبلغ تأمين وماذا يغطي ومتى تستعيده وما البديل عن دفعه."}$j$::jsonb, $j$[]$j$::jsonb, 'published', 294, 'SQL_101'
where not exists (select 1 from web.pages where slug = 'refundable-deposit-car-rental-dubai');
insert into web.pages (slug, kind, title, title_ar, body, body_ar, seo, faqs, status, sort, updated_by)
select 'economy-car-or-suv-dubai', 'blog', $p$Economy car or SUV: which one for Dubai?$p$, $p$سيارة اقتصادية أم دفع رباعي: أيهما أنسب لدبي؟$p$, $p$For one or two people in the city, a small car is enough. Choose an SUV when you carry children, suitcases or more than three adults, or drive between the emirates often.

## Side by side
| | Economy | Sedan | SUV | Seven-seater |
|---|---|---|---|---|
| Comfortable for | 2 adults | 4 people | 5 people | 5 with luggage, 7 without |
| Parking in the city | Very easy | Easy | Needs more care | Needs a large space |
| Fuel use | Lowest | Low | Higher | Highest |
| Long motorway trips | Fine | Quiet | Comfortable | Comfortable |

## What each type costs with us today

{{prices}}

## Three questions that decide
- **How many people sit in the car most of the time?** Not on the one trip with friends.
- **How many large suitcases come from the airport?** Two fit into a small car, four do not.
- **Where do you park?** Some older towers have narrow ramps and low ceilings.

## You do not need an SUV for the roads
All main roads in the UAE are paved, including the way to Hatta and Jebel Jais. The dunes are for tour vehicles with trained drivers, not for a rental car.$p$, $p$لشخص أو شخصين داخل المدينة تكفي سيارة صغيرة. واختر الدفع الرباعي مع الأطفال أو الحقائب أو أكثر من ثلاثة بالغين أو عند التنقل المتكرر بين الإمارات.

## مقارنة
| | اقتصادية | سيدان | دفع رباعي | 7 مقاعد |
|---|---|---|---|---|
| مريحة لـ | بالغين اثنين | 4 أشخاص | 5 أشخاص | 5 مع أمتعة أو 7 دونها |
| الركن في المدينة | سهل جداً | سهل | يحتاج انتباهاً | يحتاج موقفاً واسعاً |
| استهلاك الوقود | الأقل | منخفض | أعلى | الأعلى |
| الطرق السريعة | جيدة | هادئة | مريحة | مريحة |

## أسعار كل نوع لدينا اليوم

{{prices}}

## ثلاثة أسئلة تحسم القرار
- **كم شخصاً يركب السيارة في معظم الأوقات؟**
- **كم حقيبة كبيرة من المطار؟** تتسع السيارة الصغيرة لحقيبتين لا لأربع.
- **أين ستركن؟** في بعض الأبراج القديمة منحدرات ضيقة وأسقف منخفضة.

## لا تحتاج إلى دفع رباعي بسبب الطرق
الطرق الرئيسية في الإمارات معبدة، ومنها الطريق إلى حتا وجبل جيس. أما الكثبان فلمركبات الجولات مع سائقين مدربين.$p$, $j${"title":"Economy Car or SUV in Dubai?","title_ar":"سيارة اقتصادية أم دفع رباعي في دبي؟","description":"Space, parking, fuel and price compared: when a small car is enough in Dubai and when an SUV or a seven-seater is worth the difference.","description_ar":"مقارنة المساحة والركن والوقود والسعر: متى تكفيك سيارة صغيرة في دبي ومتى تستحق سيارة الدفع الرباعي الفرق."}$j$::jsonb, $j$[]$j$::jsonb, 'published', 295, 'SQL_101'
where not exists (select 1 from web.pages where slug = 'economy-car-or-suv-dubai');
insert into web.pages (slug, kind, title, title_ar, body, body_ar, seo, faqs, status, sort, updated_by)
select 'family-car-rental-dubai', 'blog', $p$Choosing a rental car for a family in Dubai$p$, $p$كيف تختار سيارة عائلية للإيجار في دبي$p$, $p$For two adults and two children a compact or mid-size SUV is the easy choice. From five people, or with a pram and suitcases, take a seven-seater and use the third row only when you need it.

## Start with the seats, then the boot
| Family | Car type | Why |
|---|---|---|
| 2 adults, 1 child | Sedan or compact SUV | A child seat and two suitcases fit |
| 2 adults, 2 children | Mid-size SUV | Two child seats and a pram fit |
| 2 adults, 3 children | Seven-seater | Three child seats rarely fit side by side |
| With grandparents | Seven-seater, plus a second car for airport luggage | The boot is small when seven people sit in the car |

## Child seat rules
From 1 January 2027 new federal traffic rules apply in the UAE. According to the published rules:
- Children aged four and under need a suitable child seat, fitted in the rear.
- The front passenger seat is for children who are older than ten or at least 145 cm tall.

Everybody in the car wears a seat belt. Check the present rules with the police or the RTA before you travel.

You can add one or two child seats while you book: choose the number and the age of each child. You can also bring your own.

{{seats}}

## Small things that help
- Dark parking levels stay cooler than street parking.
- Book the delivery to your hotel for the morning after you land. Fitting child seats takes time.
- Present prices are on the pages for [SUVs](/suv-rental-dubai/) and [seven-seaters](/7-seater-car-rental-dubai/).$p$, $p$لوالدين وطفلين تكفي سيارة دفع رباعي مدمجة أو متوسطة. ومن خمسة أشخاص أو مع عربة أطفال وحقائب اختر سبعة مقاعد واستخدم الصف الثالث عند الحاجة فقط.

## ابدأ بالمقاعد ثم الصندوق
| العائلة | نوع السيارة | السبب |
|---|---|---|
| بالغان وطفل | سيدان أو دفع رباعي مدمجة | تتسع لمقعد أطفال وحقيبتين |
| بالغان وطفلان | دفع رباعي متوسطة | تتسع لمقعدي أطفال وعربة |
| بالغان وثلاثة أطفال | سبعة مقاعد | نادراً ما تتسع ثلاثة مقاعد أطفال جنباً إلى جنب |
| مع الأجداد | سبعة مقاعد وسيارة ثانية لحقائب المطار | الصندوق صغير عند ركوب سبعة أشخاص |

## قواعد مقاعد الأطفال
تسري في الإمارات من 1 يناير 2027 قواعد مرور اتحادية جديدة. ووفق ما نُشر:
- يحتاج الأطفال في الرابعة أو أقل إلى مقعد أطفال مناسب مثبت في الخلف.
- المقعد الأمامي لمن تجاوز العاشرة أو بلغ طوله 145 سم على الأقل.

وعلى كل من في السيارة ربط حزام الأمان. تحقق من القواعد الحالية لدى الشرطة أو هيئة الطرق والمواصلات قبل السفر.

يمكنك إضافة مقعد أو مقعدين أثناء الحجز: اختر العدد وعمر كل طفل، أو أحضر مقعدك.

{{seats}}

## نصائح صغيرة
- المواقف المغلقة أبرد من مواقف الشارع.
- اطلب التوصيل إلى الفندق صباح اليوم التالي لوصولك، فتثبيت المقاعد يحتاج وقتاً.
- الأسعار الحالية في صفحات [الدفع الرباعي](/suv-rental-dubai/) و[السبعة مقاعد](/7-seater-car-rental-dubai/).$p$, $j${"title":"Best Rental Car for a Family in Dubai","title_ar":"أفضل سيارة عائلية للإيجار في دبي","description":"Seats, luggage and child seats: how to choose a family rental car in Dubai, with the child seat rules that apply in the UAE from January 2027.","description_ar":"المقاعد والأمتعة ومقاعد الأطفال: كيف تختار سيارة عائلية في دبي مع قواعد مقاعد الأطفال السارية في الإمارات من يناير 2027."}$j$::jsonb, $j$[]$j$::jsonb, 'published', 296, 'SQL_101'
where not exists (select 1 from web.pages where slug = 'family-car-rental-dubai');
insert into web.pages (slug, kind, title, title_ar, body, body_ar, seo, faqs, status, sort, updated_by)
select 'rental-car-insurance-dubai', 'blog', $p$Rental car insurance in Dubai: excess, CDW and police report$p$, $p$تأمين السيارات المستأجرة في دبي: التحمل وCDW وتقرير الشرطة$p$, $p$Our cars have standard insurance. If the car is damaged, you pay up to the excess that is stated in your agreement. Collision Damage Waiver (CDW) is an option that removes this excess for accident damage.

## The words in the agreement
| Word | Meaning |
|---|---|
| Standard insurance | The insurance that every rental car has |
| Excess | The part of a damage that you pay yourself |
| CDW, also “Full Insurance” | An extra that you buy so that you do not pay the excess after an accident |
| Police report | The document of the police about the accident; needed for every damage |

## What CDW does not cover
- Damage without a police report
- A lost or damaged key
- Traffic fines, Salik and fuel
- Use against the rental terms, for example driving off-road

## What it costs with us

{{cdw}}

You switch it on in the last step of the booking and see the amount at once.

## After an accident
- Make sure that everybody is safe. Call 999 when somebody is hurt or the road is blocked.
- Do not leave the place without a report. Small accidents without injuries can be reported in Dubai with the app of the Dubai Police.
- Take photos of the cars and the place, not of people.
- Call us before the car is moved to a garage. Repairs without a report are not allowed.

## Before you sign, anywhere
Ask three questions: How high is the excess? What does CDW cost for the whole period? Are tyres, glass and the underbody covered? The answers belong in the agreement. This page is general information; your agreement decides.$p$, $p$سياراتنا مؤمنة تأميناً أساسياً. إن تضررت السيارة تدفع حتى قيمة التحمل المذكورة في عقدك. وخيار CDW (الإعفاء من أضرار التصادم) يلغي هذا التحمل لأضرار الحوادث.

## المصطلحات في العقد
| المصطلح | المعنى |
|---|---|
| التأمين الأساسي | التأمين الموجود لكل سيارة مستأجرة |
| قيمة التحمل | الجزء الذي تدفعه بنفسك من الضرر |
| CDW أو «التأمين الشامل» | خيار إضافي يعفيك من قيمة التحمل بعد الحادث |
| تقرير الشرطة | مستند الشرطة عن الحادث، ويلزم لكل ضرر |

## ما لا يغطيه CDW
- الأضرار دون تقرير شرطة
- فقدان المفتاح أو تلفه
- المخالفات وسالك والوقود
- الاستخدام المخالف لشروط الإيجار مثل القيادة خارج الطرق

## كم يكلف لدينا؟

{{cdw}}

تفعّله في الخطوة الأخيرة من الحجز ويظهر المبلغ فوراً.

## بعد الحادث
- تأكد من سلامة الجميع، واتصل بالرقم 999 عند وجود إصابات أو إغلاق الطريق.
- لا تغادر المكان دون تقرير. يمكن الإبلاغ عن الحوادث البسيطة دون إصابات في دبي عبر تطبيق شرطة دبي.
- صوّر السيارات والمكان لا الأشخاص.
- اتصل بنا قبل نقل السيارة إلى ورشة، فالإصلاح دون تقرير غير مسموح.

## قبل التوقيع لدى أي شركة
اسأل: كم قيمة التحمل؟ كم يكلف CDW للمدة كلها؟ هل تشمل التغطية الإطارات والزجاج وأسفل السيارة؟ يجب أن تكون الإجابات في العقد. هذه معلومات عامة، والعقد هو المرجع.$p$, $j${"title":"Rental Car Insurance Dubai: CDW & Excess","title_ar":"تأمين السيارة المستأجرة في دبي وCDW","description":"What standard insurance means for a rental car in Dubai, what the excess is, what CDW changes, and why you need a police report for every damage.","description_ar":"ما معنى التأمين الأساسي للسيارة المستأجرة في دبي وما قيمة التحمل وماذا يغير CDW ولماذا يلزم تقرير شرطة لكل ضرر."}$j$::jsonb, $j$[]$j$::jsonb, 'published', 297, 'SQL_101'
where not exists (select 1 from web.pages where slug = 'rental-car-insurance-dubai');

-- additions at the end of delivered pages, and longer descriptions for search results: only where the text was never changed
update web.pages set body = body || E'\n\n' || $p$## Daily prices today

{{prices}}

## Delivery for a short rental

{{delivery}}$p$, body_ar = case when md5(replace(body_ar, E'\r', '')) = '925d4afa3658cbb6c73c1c91208a5a4a' then body_ar || E'\n\n' || $p$## الأسعار اليومية الآن

{{prices}}

## التوصيل للإيجار القصير

{{delivery}}$p$ else body_ar end, updated_at = now(), updated_by = 'SQL_101' where slug = 'daily-car-rental-dubai' and md5(replace(body, E'\r', '')) = 'c9fcfcc719e69e1106f9bd8695dd12b7';
update web.pages set body = body || E'\n\n' || $p$## Weekly prices today

{{prices}}

Delivery is free from seven days, in every emirate. If your plan is close to a month, compare it with the [monthly price](/monthly-car-rental-dubai/).$p$, body_ar = case when md5(replace(body_ar, E'\r', '')) = '3401cd49764f2c822a08d44552025569' then body_ar || E'\n\n' || $p$## الأسعار الأسبوعية الآن

{{prices}}

التوصيل مجاني من سبعة أيام في كل الإمارات. إن اقتربت مدتك من شهر فقارنها [بالسعر الشهري](/monthly-car-rental-dubai/).$p$ else body_ar end, updated_at = now(), updated_by = 'SQL_101' where slug = 'weekly-car-rental-dubai' and md5(replace(body, E'\r', '')) = 'dfccee28a919b57dbec9364b7eaf80cb';
update web.pages set body = body || E'\n\n' || $p$## Monthly prices today

{{prices}}

## Without a deposit
You can take a monthly rental [without a deposit](/car-rental-no-deposit-dubai/) for a fee.

{{deposit}}$p$, body_ar = case when md5(replace(body_ar, E'\r', '')) = '1f612f6d20589716bf299208a81da161' then body_ar || E'\n\n' || $p$## الأسعار الشهرية الآن

{{prices}}

## بدون تأمين
يمكنك الاستئجار شهرياً [بدون تأمين](/car-rental-no-deposit-dubai/) مقابل رسوم.

{{deposit}}$p$ else body_ar end, updated_at = now(), updated_by = 'SQL_101' where slug = 'monthly-car-rental-dubai' and md5(replace(body, E'\r', '')) = '2ef314db2f4b9c16582c1260d9cb1405';
update web.pages set body = body || E'\n\n' || $p$## Documents

{{documents}}

The [license guide](/blog/driving-license-rent-car-dubai/) explains who needs an International Driving Permit.

## Where we meet you
At your hotel, at our office in JLT or at [Dubai airport](/car-rental-dubai-airport/), Monday to Saturday between 9:00 AM and 7:00 PM.$p$, body_ar = case when md5(replace(body_ar, E'\r', '')) = '2369fa828f125d1397a370b568144938' then body_ar || E'\n\n' || $p$## المستندات

{{documents}}

يشرح [دليل الرخص](/blog/driving-license-rent-car-dubai/) من يحتاج إلى الرخصة الدولية.

## أين نلتقيك؟
في فندقك أو مكتبنا في JLT أو [مطار دبي](/car-rental-dubai-airport/) من الاثنين إلى السبت بين 9 صباحاً و7 مساءً.$p$ else body_ar end, updated_at = now(), updated_by = 'SQL_101' where slug = 'car-rental-dubai-tourists' and md5(replace(body, E'\r', '')) = 'c4a429ab77a895a492b4e613c8fae300';
update web.pages set body = body || E'\n\n' || $p$## What a month costs today

{{prices}}$p$, body_ar = case when md5(replace(body_ar, E'\r', '')) = 'bcab293d16b5256fa82e7a5b04134139' then body_ar || E'\n\n' || $p$## تكلفة الشهر اليوم

{{prices}}$p$ else body_ar end, updated_at = now(), updated_by = 'SQL_101' where slug = 'car-rental-uae-residents' and md5(replace(body, E'\r', '')) = '7e613af10dec5a79c91522f434274634';
update web.pages set body = body || E'\n\n' || $p$## How to find us
- **Metro:** DMCC station on the Red Line is the nearest. Cluster G is a short walk through the park side of JLT.
- **By car:** enter JLT from Sheikh Zayed Road and follow the signs to Cluster G. Visitor parking is under the towers.
- **On foot from Dubai Marina:** use the footbridge at the metro station.

{{hours}}

## Prices today

{{prices}}

## Delivery inside JLT and nearby
Write the cluster and the tower name in the address field. We meet you at the lobby. See also [Dubai Marina and JBR](/car-rental-dubai-marina/) and all [delivery areas](/car-rental-delivery-dubai/).$p$, body_ar = case when md5(replace(body_ar, E'\r', '')) = '144e1ec4dc25e83cf25edf31873b2c46' then body_ar || E'\n\n' || $p$## كيف تصل إلينا
- **المترو:** محطة DMCC على الخط الأحمر هي الأقرب، والمجمع G على مسافة مشي قصيرة.
- **بالسيارة:** ادخل أبراج بحيرات جميرا من شارع الشيخ زايد واتبع لوحات المجمع G. مواقف الزوار أسفل الأبراج.
- **سيراً من دبي مارينا:** استخدم جسر المشاة عند محطة المترو.

{{hours}}

## الأسعار اليوم

{{prices}}

## التوصيل داخل JLT وحولها
اكتب المجمع واسم البرج في خانة العنوان ونلتقيك في الردهة. انظر أيضاً [دبي مارينا وJBR](/car-rental-dubai-marina/) وكل [مناطق التوصيل](/car-rental-delivery-dubai/).$p$ else body_ar end, updated_at = now(), updated_by = 'SQL_101' where slug = 'car-rental-jlt' and md5(replace(body, E'\r', '')) = '7ce9fb09289b62399c244635803a9063';
update web.pages set body = body || E'\n\n' || $p$## Facts about us
| | |
|---|---|
| Registered name | Premium Car Rentals DMCC |
| Office | Ground Floor, Jumeirah Business Centre 1, Cluster G, JLT, Dubai |
| Rentals | Daily, weekly and monthly |
| Payment | By debit or credit card when the car is delivered |
| Deposit | Refundable, or no deposit for a fee |
| Youngest driver | 22 years |

{{hours}}$p$, body_ar = case when md5(replace(body_ar, E'\r', '')) = 'f3c8046c05f9db6398a722f074821fd4' then body_ar || E'\n\n' || $p$## معلومات عنا
| | |
|---|---|
| الاسم المسجل | Premium Car Rentals DMCC |
| المكتب | الطابق الأرضي، مركز جميرا للأعمال 1، المجمع G، أبراج بحيرات جميرا، دبي |
| الإيجار | يومي وأسبوعي وشهري |
| الدفع | ببطاقة الخصم أو الائتمان عند تسليم السيارة |
| التأمين | مسترد، أو بدون تأمين مقابل رسوم |
| أصغر سائق | 22 عاماً |

{{hours}}$p$ else body_ar end, updated_at = now(), updated_by = 'SQL_101' where slug = 'about-us' and md5(replace(body, E'\r', '')) = '9486ecb3f2c345181068dc34196e2c7e';
update web.pages set seo = seo || jsonb_build_object('description_ar', $p$بريميوم كار رنتلز شركة تأجير سيارات في أبراج بحيرات جميرا بدبي: إيجار يومي وأسبوعي وشهري، حجز عبر الإنترنت والدفع بالبطاقة عند التسليم.$p$::text), updated_at = now(), updated_by = 'SQL_101' where slug = 'about-us' and coalesce(seo ->> 'description_ar', '') = $p$تأجير سيارات يومي وأسبوعي وشهري من أبراج بحيرات جميرا في دبي.$p$;
update web.pages set seo = seo || jsonb_build_object('description', $p$Premium Car Rentals DMCC rents cars by the day, week and month from its office in Jumeirah Lake Towers, Dubai. Book online, pay by card on delivery.$p$::text), updated_at = now(), updated_by = 'SQL_101' where slug = 'about-us' and coalesce(seo ->> 'description', '') = $p$Premium Car Rentals DMCC rents cars by the day, week and month from Jumeirah Lake Towers, Dubai.$p$;
update web.pages set seo = seo || jsonb_build_object('description_ar', $p$احجز سيارة في دبي بخمس خطوات دون دفع إلكتروني: اختر السيارة، أنشئ حسابك، أضف مستنداتك، راجع السعر، وادفع بالبطاقة عند التسليم.$p$::text), updated_at = now(), updated_by = 'SQL_101' where slug = 'how-it-works' and coalesce(seo ->> 'description_ar', '') = $p$احجز سيارة في دبي بخمس خطوات دون دفع إلكتروني.$p$;
update web.pages set seo = seo || jsonb_build_object('description_ar', $p$ما يحتاجه السياح والمقيمون لاستئجار سيارة في دبي: جواز السفر أو الهوية الإماراتية ورخصة القيادة والحد الأدنى للعمر وبطاقة الدفع.$p$::text), updated_at = now(), updated_by = 'SQL_101' where slug = 'rental-requirements' and coalesce(seo ->> 'description_ar', '') = $p$ما يحتاجه السياح والمقيمون لاستئجار سيارة في دبي.$p$;
update web.pages set seo = seo || jsonb_build_object('description_ar', $p$استأجر سيارة باليوم في دبي مع 200 كم يومياً وخدمة التوصيل. احجز عبر الإنترنت وادفع بالبطاقة عند وصول السيارة.$p$::text), updated_at = now(), updated_by = 'SQL_101' where slug = 'daily-car-rental-dubai' and coalesce(seo ->> 'description_ar', '') = $p$استأجر سيارة باليوم في دبي مع 200 كم يومياً وخدمة التوصيل.$p$;
update web.pages set seo = seo || jsonb_build_object('description_ar', $p$تأجير سيارات أسبوعي في دبي ابتداءً من سبعة أيام مع توصيل مجاني والدفع بالبطاقة عند وصول السيارة.$p$::text), updated_at = now(), updated_by = 'SQL_101' where slug = 'weekly-car-rental-dubai' and coalesce(seo ->> 'description_ar', '') = $p$تأجير أسبوعي في دبي ابتداءً من سبعة أيام مع التوصيل.$p$;
update web.pages set seo = seo || jsonb_build_object('description', $p$Weekly car rental in Dubai from seven days, with free delivery and payment by card when the car arrives. See the weekly prices of every car type.$p$::text), updated_at = now(), updated_by = 'SQL_101' where slug = 'weekly-car-rental-dubai' and coalesce(seo ->> 'description', '') = $p$Weekly car rental in Dubai from seven days, with delivery and payment by card when the car arrives.$p$;
update web.pages set seo = seo || jsonb_build_object('description_ar', $p$تأجير سيارات شهري في دبي مع 4,500 كم لكل 30 يوماً وتوصيل مجاني إلى المنزل أو المكتب والدفع بالبطاقة عند التسليم.$p$::text), updated_at = now(), updated_by = 'SQL_101' where slug = 'monthly-car-rental-dubai' and coalesce(seo ->> 'description_ar', '') = $p$تأجير شهري في دبي مع 4,500 كم لكل 30 يوماً وخدمة التوصيل.$p$;
update web.pages set seo = seo || jsonb_build_object('description_ar', $p$استأجر سيارة في دبي كسائح: جواز السفر ورخصة بلدك أو الرخصة الدولية، والتوصيل داخل الإمارات دون أي دفع إلكتروني.$p$::text), updated_at = now(), updated_by = 'SQL_101' where slug = 'car-rental-dubai-tourists' and coalesce(seo ->> 'description_ar', '') = $p$استأجر سيارة في دبي كسائح: جواز السفر ورخصة القيادة، دون دفع إلكتروني.$p$;
update web.pages set seo = seo || jsonb_build_object('description_ar', $p$استأجر سيارة بالهوية الإماراتية ورخصة القيادة الإماراتية: إيجار شهري مرن وتوصيل والدفع بالبطاقة عند الاستلام.$p$::text), updated_at = now(), updated_by = 'SQL_101' where slug = 'car-rental-uae-residents' and coalesce(seo ->> 'description_ar', '') = $p$استأجر سيارة بالهوية الإماراتية ورخصة القيادة الإماراتية.$p$;
update web.pages set seo = seo || jsonb_build_object('description_ar', $p$تأجير سيارات في أبراج بحيرات جميرا، المجمع G، قرب محطة مترو DMCC: استلم من مكتبنا أو نوصل السيارة إلى برجك.$p$::text), updated_at = now(), updated_by = 'SQL_101' where slug = 'car-rental-jlt' and coalesce(seo ->> 'description_ar', '') = $p$تأجير سيارات في أبراج بحيرات جميرا مع الاستلام من المكتب أو التوصيل.$p$;
update web.pages set seo = seo || jsonb_build_object('description', $p$Car rental in Jumeirah Lake Towers, Cluster G, near DMCC metro station. Collect from our JLT office or have the car brought to your tower.$p$::text), updated_at = now(), updated_by = 'SQL_101' where slug = 'car-rental-jlt' and coalesce(seo ->> 'description', '') = $p$Car rental in Jumeirah Lake Towers, Cluster G. Collect from our JLT office or have the car delivered in JLT, Dubai Marina and JBR.$p$;
update web.pages set seo = seo || jsonb_build_object('description_ar', $p$إجابات عن استئجار سيارة في دبي: المستندات والتأمين والكيلومترات وسالك والتوصيل والدفع بالبطاقة عند التسليم.$p$::text), updated_at = now(), updated_by = 'SQL_101' where slug = 'faq' and coalesce(seo ->> 'description_ar', '') = $p$المستندات والتأمين والكيلومترات وسالك والدفع بالبطاقة عند التسليم.$p$;
update web.pages set title_ar = $p$سالك والمواقف مع سيارة مستأجرة في دبي$p$, body_ar = $p$أمران يفاجئان السائقين الجدد في دبي: بوابات رسوم بلا حواجز، ومواقف مدفوعة في معظم الشوارع.

## بوابات سالك
لا يوجد كشك ولا تدفع شيئاً عند البوابة. تحمل السيارة بطاقة تسجل كل رحلة تلقائياً. عند الاستئجار منا تُطابق الرحلات مع عقدك وتُضاف إلى حسابك. توضح [شروط التأجير](/rental-terms/) رسوم كل رحلة.

## مواقف الشوارع
تبين اللوحات رقم المنطقة والساعات المدفوعة. يمكنك الدفع عبر الجهاز أو تطبيقات هيئة الطرق والمواصلات برقم لوحة السيارة. تأكد من كتابة اللوحة ورمزها بشكل صحيح، فاللوحة الخاطئة تعد غير مدفوعة.

## إن حصلت على مخالفة
تُسجل المخالفات على السيارة وتصلنا متأخرة، أحياناً بعد إرجاعها. نخبرك عند وصولها ونحتسبها وفق الشروط. يرجى عدم دفع مخالفات سياراتنا بنفسك دون التحدث معنا.$p$, seo = seo || $j${"title_ar":"سالك والمواقف مع سيارة مستأجرة في دبي","description_ar":"كيف تعمل بوابات سالك ومواقف الشوارع والمخالفات المرورية عند استئجار سيارة في دبي، وكيف تُضاف إلى حسابك."}$j$::jsonb, updated_at = now(), updated_by = 'SQL_101' where slug = 'salik-and-parking-rental-car-dubai' and body_ar = '';
update web.pages set title_ar = $p$يومي أم أسبوعي أم شهري: أي إيجار يناسبك؟$p$, body_ar = $p$ينخفض السعر اليومي كلما طالت المدة. هذه هي النقاط التي يتغير عندها.

## من 1 إلى 6 أيام: السعر اليومي
الأنسب عندما تعرف أن السيارة ستعود خلال الأسبوع، مع 200 كم لكل يوم.

## من 7 إلى 29 يوماً: السعر الأسبوعي
يُطبق السعر الأسبوعي من اليوم السابع. إن احتجت السيارة ستة أيام فقارنها بسبعة، فقد تكون التكلفة متقاربة.

## 30 يوماً أو أكثر: السعر الشهري
أقل سعر لليوم، مع 4,500 كم لكل 30 يوماً. إن كنت تقود أكثر من نحو 150 كم يومياً فأخبرنا قبل البدء.

## لست متأكداً من مدة إقامتك؟
ابدأ بالمدة الأقصر واطلب التمديد من حسابك. لإنهاء عقد أطول مبكراً رسوم مذكورة في [شروط التأجير](/rental-terms/).$p$, seo = seo || $j${"title_ar":"إيجار يومي أم أسبوعي أم شهري في دبي؟","description_ar":"متى يُطبق السعر اليومي أو الأسبوعي أو الشهري وكم كيلومتراً يشمل وكيف تختار مدة الإيجار المناسبة لك في دبي."}$j$::jsonb, updated_at = now(), updated_by = 'SQL_101' where slug = 'daily-weekly-or-monthly-car-rental' and body_ar = '';

-- links in the footer: added once at the end of the present columns
do $$ declare v jsonb; c jsonb; k jsonb; i int; x jsonb := '{"Rentals":[["economy-car-rental-dubai/","Economy cars","سيارات اقتصادية"],["suv-rental-dubai/","SUVs","دفع رباعي"],["7-seater-car-rental-dubai/","7 seats","7 مقاعد"]],"Good to know":[["car-rental-no-deposit-dubai/","Without a deposit","بدون تأمين"],["car-rental-delivery-dubai/","Delivery","التوصيل"]],"Company":[["car-rental-dubai-marina/","Dubai Marina and JBR","دبي مارينا وJBR"],["car-rental-dubai-airport/","Dubai airport","مطار دبي"]]}'::jsonb; begin
  if exists (select 1 from web.settings where key = 'sql_101') then return; end if;
  select value into v from web.settings where key = 'footer' for update; if v is null then return; end if; insert into web.versions (kind, ref, value, username) values ('setting', 'footer', v, 'SQL_101');
  for i in 0 .. jsonb_array_length(coalesce(v -> 'cols', '[]'::jsonb)) - 1 loop c := v -> 'cols' -> i;
    for k in select * from jsonb_array_elements(coalesce(x -> (c ->> 'title'), '[]'::jsonb)) loop if position(k ->> 0 in v::text) = 0 then v := jsonb_insert(v, array['cols', i::text, 'links', '-1'], k, true); end if; end loop; end loop;
  update web.settings set value = v, updated_by = 'SQL_101', updated_at = now() where key = 'footer'; end $$;
insert into web.settings (key, value, updated_by) select 'sql_101', jsonb_build_object('at', now()), 'SQL_101' where not exists (select 1 from web.settings where key = 'sql_101');

commit;
notify pgrst, 'reload schema';
select 'SQL_101 is done: ' || (select count(*) from web.pages where status = 'published') || ' pages, ' || (select count(*) from web.reviews where removed_at is null) || ' Google reviews in the list (' || (select count(*) from web.reviews where is_on) || ' shown), Full Insurance AED ' || coalesce(web.cdw_rule() ->> 'fee', '-') || ' + VAT for ' || coalesce(web.cdw_rule() ->> 'days', '-') || ' days.' as result;
