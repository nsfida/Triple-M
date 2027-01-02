-- =====================================================================
-- PRS · SQL_105 (v143) · The words of five Google reviews, copied from the screenshots of the owner (31 Dec 2026)
-- Run once in Supabase → SQL Editor, after SQL_104. It can be run again without harm.
-- Only reviews that are still empty are filled in. A review that somebody filled in or changed in PRS is left alone. Nothing is deleted.
-- Names, stars and words are exactly those on Google, also the spelling.
-- Google shows only "a month ago", "a year ago" and so on: the dates below are the middle of that time, not the exact day.
-- =====================================================================
begin;

with n (url, author, ago, body) as (values
  ('https://share.google/Ts9vV6BshuFkzarn3', 'Irina Zlobina', date '2026-11-16',
$t$I've been renting a car here for 1.5 years and never once regretted it! Fast, flawless service: you book, you get the keys, you drive. No queues, no hassle. My friends tried to find a better option — they couldn't. Highly recommend!$t$),
  ('https://share.google/df0KchnV84R9095VS', 'Ibraheem Satmah', date '2026-11-16',
$t$I believe they deserve a big bravo for the excellent work and fast response i asked to have the car delivered asap and they did the maximum and had an issue with the car engine when they send me a replacement as soon as they could
Then they return back my car fixed perfectly no any additional charges has been applied

No hidden charges at all everything was explained
Retuned the car to there office on JLT and fast process$t$),
  ('https://share.google/SMCTTiUveNM15dkxy', 'Shoby Jalili', date '2026-02-15',
$t$We have been renting from Premium Rentals since over 4 to 5 years and have always been very happy with the service. Everyone from Mr Shahzad, Mr Zafar and Mr Muhammad Nadeem  have been fantastic to understand and help at anytime. The cars are clean, work great and they are available always Incase of any concerns. Highly recommended! 👍$t$),
  ('https://share.google/38timJiJHZUZx06yj', 'Titch Robinson', date '2025-07-01',
$t$I have been renting with PCR since July 2024 and am so impressed with their quick service when anything goes wrong.  A flat battery was replaced within 30 minutes of logging the issue, A windscreen wiper needed replacing done within 40 minutes of logging the issue.  On Saturday afternoon I informed that the headlights were not working, I was not using the car on Sunday and this afternoon at my convenience they sent Mahmoud who is a "mobile service repair shop" and in 5 minutes he had everything working perfectly. So polite and helpful. I cannot recommend PCR highly enough$t$),
  ('https://share.google/JwRYZkNo9fxzul3eu', 'Hamad Abu Ulbeh', date '2024-07-01',
$t$I had a great experience with this PCR car rental agency! The staff was super friendly and helpful. The car I rented was clean and ran perfectly. The whole process was easy, from booking to returning the car. Prices were good too! I would definitely recommend them to anyone looking to rent a car. I’ll be using them again for sure!$t$))
update web.reviews r set author = n.author, rating = 5, reviewed_on = n.ago, body = replace(n.body, E'\r', ''), lang = 'en', is_on = true, off_reason = '',
    confirmed_by = 'Screenshots of the owner', confirmed_at = now(), updated_by = 'SQL_105', updated_at = now()
  from n where r.url = n.url and r.source = 'manual' and r.removed_at is null and r.author = '' and r.body = '';

commit;

select 'SQL_105 is done: ' || jsonb_array_length(web.review_public() -> 'list') || ' Google reviews are on the website' as result;
