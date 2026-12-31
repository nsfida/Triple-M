#!/usr/bin/env node
/* Checks the made website the way a search engine sees it, without a browser and without the internet.
   node website/build/audit.mjs website/dist/triplem            → short report
   node website/build/audit.mjs website/dist/triplem --json out.json
   Leaves with code 1 when an error is found. Needs Node 18+, no packages. */
import fs from 'node:fs'; import path from 'node:path';
const dir = path.resolve(process.argv[2] || 'website/dist/triplem'), jf = process.argv.indexOf('--json'), site = JSON.parse(fs.readFileSync(path.join(dir, 'data', 'site.json'), 'utf8'));
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(f => f.isDirectory() ? (['assets', 'media', 'data', 'waiver'].includes(f.name) && d === dir ? [] : walk(path.join(d, f.name))) : [path.join(d, f.name)]);
const pages = walk(dir).filter(f => f.endsWith('index.html')).map(f => ({ f, p: path.relative(dir, f).replace(/index\.html$/, '').replace(/\\/g, '/'), h: fs.readFileSync(f, 'utf8') }));
const un = s => String(s || '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'), one = (h, r) => un((h.match(r) || [])[1]);
const err = [], warn = [], E = (k, p, t) => err.push([k, p, t]), W = (k, p, t) => warn.push([k, p, t]), stat = {};
const cfg = JSON.parse((pages[0].h.match(/<script type="application\/json" id="cfg">([\s\S]*?)<\/script>/) || [])[1]), O = cfg.origin, B = cfg.base, have = new Set(pages.map(x => B + x.p)), into = {}, all = [];
for (const x of pages) {
  const h = x.h, d = { path: x.p, lang: one(h, /<html lang="(\w+)"/), dir: one(h, /<html[^>]* dir="(\w+)"/), title: one(h, /<title>([\s\S]*?)<\/title>/), desc: one(h, /<meta name="description" content="([^"]*)"/), robots: one(h, /<meta name="robots" content="([^"]*)"/), canon: one(h, /<link rel="canonical" href="([^"]*)"/), alts: [...h.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map(m => [m[1], un(m[2])]), kb: Math.round(h.length / 1024) };
  const main = (h.match(/<main[\s\S]*<\/main>/) || [''])[0], hs = [...main.matchAll(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/g)].map(m => [+m[1], m[2].replace(/<[^>]+>/g, '').trim()]); d.h1 = hs.filter(z => z[0] === 1).map(z => un(z[1])); d.words = main.replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)).length;
  const priv = /^(ar\/)?(account|p)\/$/.test(x.p); d.private = priv;
  let prev = 1; hs.forEach(([n, t]) => { if (n > prev + 1) W('heading-jump', x.p, `h${prev} → h${n} “${t.slice(0, 40)}”`); prev = n; });
  const im = [...h.matchAll(/<img\b[^>]*>/g)].map(m => m[0]); d.imgs = im.length; im.forEach(t => { if (!/\balt=/.test(t)) E('img-no-alt', x.p, t.slice(0, 90)); if (!/\bwidth=/.test(t) || !/\bheight=/.test(t)) W('img-no-size', x.p, t.slice(0, 90)); });
  d.ld = []; for (const m of h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) { try { const j = JSON.parse(m[1]), g = j['@graph'] || [j]; d.ld.push(...g); } catch (e) { E('ld-json', x.p, e.message); } } d.types = d.ld.flatMap(o => [].concat(o['@type']));
  if (!priv && d.canon === O + B + x.p) {
    if (!d.title) E('no-title', x.p); if (!d.desc) E('no-description', x.p); if (d.h1.length !== 1) E('h1-count', x.p, String(d.h1.length)); if ([...d.title].length > 65) W('title-long', x.p, `${[...d.title].length} · ${d.title}`); if (d.desc && ([...d.desc].length > 165 || [...d.desc].length < 60)) W('description-length', x.p, `${[...d.desc].length}`);
    if (d.lang === 'ar' && d.desc && !/[\u0600-\u06ff]/.test(d.title + d.desc)) W('arabic-text-missing', x.p, d.title); if ((d.lang === 'ar') !== (d.dir === 'rtl')) E('dir', x.p, d.dir);
    if (!d.canon.startsWith(O + B)) E('canonical-domain', x.p, d.canon); else if (!have.has(un(d.canon).slice(O.length))) E('canonical-dead', x.p, d.canon);
    d.alts.forEach(([l, u]) => { if (!have.has(u.slice(O.length))) E('hreflang-dead', x.p, l + ' ' + u); });
    if (d.words < 120 && !/^(ar\/)?(offers|blog|contact)\/$/.test(x.p)) W('few-words', x.p, String(d.words));
    const ids = JSON.stringify(d.ld); if (/aggregateRating|"Review"/.test(ids)) E('self-serving-review-markup', x.p);
    const def = new Set([...ids.matchAll(/\{"@type":[^{}]*?"@id":"([^"]+)"/g)].map(m => m[1])); [...ids.matchAll(/\{"@id":"([^"]+)"\}/g)].forEach(m => { if (!def.has(m[1])) W('ld-id-not-defined', x.p, m[1].slice(O.length)); });
  }
  for (const m of h.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)) { const u = un(m[1]).split('#')[0].split('?')[0]; if (!u || /^(https?:|tel:|mailto:|data:|blob:)/.test(u)) continue; if (!m[2].replace(/<[^>]+>/g, '').trim() && !/aria-label=|alt="[^"]+"/.test(m[0])) W('link-no-text', x.p, u); if (u.startsWith(cfg.prs)) { E('link-to-prs', x.p, u); continue; } if (!have.has(u) && !fs.existsSync(path.join(dir, u.slice(B.length)))) E('broken-link', x.p, u); else { (into[u] = into[u] || new Set()).add(x.p); } }
  for (const m of h.matchAll(/(?:src|href)="(\/[^"]+\.(?:png|jpg|webp|avif|svg|css|js|woff2)(?:\?[^"]*)?)"/g)) { const u = un(m[1]).split('?')[0]; if (!fs.existsSync(path.join(dir, u.slice(B.length)))) E('missing-file', x.p, u); }
  all.push(d);
}
const pub = all.filter(d => !d.private && d.canon === O + B + d.path); for (const k of ['title', 'desc']) { const m = {}; pub.forEach(d => { (m[d[k]] = m[d[k]] || []).push(d.path || '/'); }); Object.entries(m).filter(([t, l]) => t && l.length > 1).forEach(([t, l]) => W('duplicate-' + k, l[0], `${l.length}× ${t.slice(0, 60)} (${l.slice(0, 3).join(', ')})`)); }
pub.forEach(d => { const me = B + d.path; d.alts.forEach(([l, u]) => { if (l === 'x-default') return; const o = pub.find(z => O + B + z.path === u); if (o && !o.alts.some(a => a[1] === O + me)) W('hreflang-not-returned', d.path, u); }); if (!(into[me] && [...into[me]].some(z => z !== d.path)) && d.path) E('orphan', d.path); });
const sm = fs.readFileSync(path.join(dir, 'sitemap.xml'), 'utf8'), locs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => un(m[1])), idx = !!(site.site.seo || {}).index; if (idx) { const s = new Set(locs); pub.forEach(d => { if (!s.has(d.canon) && !s.has('')) { if (!/sitemap-/.test(sm)) E('not-in-sitemap', d.path); } }); }
if (JSON.stringify(site).match(/"(plate|plate_no|chassis|vin|salik_tag_id)"/)) E('private-data', 'data/site.json');
const count = l => l.reduce((a, x) => (a[x[0]] = (a[x[0]] || 0) + 1, a), {}); Object.assign(stat, { origin: O, base: B, indexing: idx ? 'on' : 'off (hidden while testing)', pages: all.length, public: pub.length, avgWords: Math.round(pub.reduce((a, d) => a + d.words, 0) / pub.length), avgHtmlKB: Math.round(pub.reduce((a, d) => a + d.kb, 0) / pub.length), avgImages: +(pub.reduce((a, d) => a + d.imgs, 0) / pub.length).toFixed(1), schemaTypes: [...new Set(pub.flatMap(d => d.types))].sort(), errors: count(err), warnings: count(warn) });
console.log(JSON.stringify(stat, null, 1)); const show = (n, l) => { const s = {}; l.forEach(x => { (s[x[0]] = s[x[0]] || []).push(x); }); Object.entries(s).forEach(([k, a]) => { console.log(`${n} ${k} (${a.length})`); a.slice(0, 4).forEach(x => console.log('   ', x[1] || '/', x[2] || '')); }); }; show('ERROR', err); show('WARN', warn);
if (jf > 0) fs.writeFileSync(process.argv[jf + 1], JSON.stringify({ stat, err, warn, pages: all.map(({ ld, ...d }) => d) }, null, 1)); process.exit(err.length ? 1 : 0);
