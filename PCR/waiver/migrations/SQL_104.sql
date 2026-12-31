-- =====================================================================
-- PRS · SQL_104 · Google reviews: five instead of eight, and shown on the website as direct links to Google
-- Run once in Supabase → SQL Editor, after SQL_102. No files to upload.
-- Nothing is deleted. Reviews beyond five go to "removed" (PRS → Website → Google Reviews → Bring back).
-- Reviews that are filled in or shown already are never touched and are kept first.
-- As soon as name, stars, date and words of a review are filled in and confirmed, it is shown as a full card instead of a link.
-- =====================================================================
begin;

do $$ begin
  if position('''waiting''' in pg_get_functiondef('web.review_public()'::regprocedure)) = 0 then raise exception 'SQL_104: please run SQL_102 first. Nothing was changed.'; end if;

  with l as (select r.id, r.is_on, web.review_ready(r) = '' as ready, row_number() over (order by (r.is_on or web.review_ready(r) = '') desc, r.sort, r.id) as pos from web.reviews r where r.removed_at is null)
  update web.reviews r set removed_at = now(), updated_by = 'SQL_104', updated_at = now()
    from l where l.id = r.id and l.pos > 5 and not l.ready and not l.is_on and r.source = 'manual' and r.author = '' and r.body = '';

  update web.settings set value = value || '{"links": true}'::jsonb, draft = case when draft is null then null else draft || '{"links": true}'::jsonb end, updated_by = 'SQL_104', updated_at = now()
    where key = 'reviews' and coalesce(value ->> 'links', 'false') <> 'true';
end $$;

commit;

select 'SQL_104 is done: ' || jsonb_array_length(web.review_public() -> 'list') || ' reviews with their words and ' || jsonb_array_length(web.review_public() -> 'waiting') || ' direct Google links are on the website' as result;
