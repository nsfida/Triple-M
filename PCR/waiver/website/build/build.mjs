#!/usr/bin/env node
/* Makes the public website from the content in PRS.
   node website/build/build.mjs triplem            → website/dist/triplem
   node website/build/build.mjs pcr --out /some/folder
   Needs Node 18+, no packages. Only public content is read (web_public, web_media_file). */
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { createRequire } from 'node:module'; import { createHash } from 'node:crypto';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..'), site = path.join(root, 'site'), arg = process.argv.slice(2), opt = k => { const i = arg.indexOf('--' + k); return i < 0 ? null : arg[i + 1]; };
const env = arg[0] && !arg[0].startsWith('--') ? arg[0] : 'triplem', conf = JSON.parse(fs.readFileSync(path.join(root, 'config', env + '.json'), 'utf8')), out = path.resolve(opt('out') || path.join(root, 'dist', env));
const R = createRequire(import.meta.url)(path.join(site, 'render.js'));
// the style of the Dirham symbol stands in site.css for the first view; its source is aed.js
{ const f = path.join(site, 'site.css'), s = fs.readFileSync(f, 'utf8'), t = s.replace(/\/\*aed\*\/[\s\S]*?\/\*\/aed\*\//, () => `/*aed*/${globalThis.PCRAed.CSS}/*/aed*/`); if (t === s && !s.includes(globalThis.PCRAed.CSS)) throw new Error('site.css has no place for the style of the Dirham symbol.'); if (t !== s) fs.writeFileSync(f, t); }
const rpc = async (fn, a) => { const r = await fetch(`${conf.api}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { 'content-type': 'application/json', apikey: conf.key }, body: JSON.stringify(a || {}) }); if (!r.ok) throw new Error(`${fn}: ${r.status} ${(await r.text()).slice(0, 300)}`); return r.json(); };
const content = opt('from') ? JSON.parse(fs.readFileSync(opt('from'), 'utf8')) : await rpc('web_public'), b = content.data || content; if (!b.site || !b.groups) throw new Error('No website content was received. Run SQL_090 first.');
try { R.stock(b, JSON.parse(fs.readFileSync(path.join(site, 'cars', 'photos.json'), 'utf8'))); b.stocked = true; } catch { /* no delivered photos */ }
const cp = (a, z) => { fs.mkdirSync(z, { recursive: true }); for (const f of fs.readdirSync(a, { withFileTypes: true })) f.isDirectory() ? cp(path.join(a, f.name), path.join(z, f.name)) : fs.copyFileSync(path.join(a, f.name), path.join(z, f.name)); };
// a car or page that is not published any more also leaves the folder; the PRS folder inside it is never touched
const keepList = path.join(out, 'data', 'files.json'); let old = []; try { old = JSON.parse(fs.readFileSync(keepList, 'utf8')); } catch { /* first time */ }
cp(site, path.join(out, 'assets'));
// invoices are printed with the document of PRS itself (rentals/docs.js): one source, copied here
const prs = path.join(root, '..'), doc = { 'docs.js': 'rentals/docs.js', 'jspdf.umd.min.js': 'collection-center/js/vendor/jspdf/jspdf.umd.min.js', 'LICENSE-jspdf.txt': 'collection-center/js/vendor/jspdf/LICENSE-jspdf' }; fs.mkdirSync(path.join(out, 'assets', 'doc'), { recursive: true }); for (const [n, f] of Object.entries(doc)) fs.copyFileSync(path.join(prs, f), path.join(out, 'assets', 'doc', n));
const h = createHash('md5'); h.update(fs.readFileSync(path.join(prs, doc['docs.js']))); for (const f of ['aed.js', 'app.js', 'book.js', 'render.js', 'site.css', 'countries.js', 'pow.js', 'panels.js', 'ui.js', 'chat.js', 'place.js', 'glass.js', 'motion.js', 'reviews.js']) h.update(fs.readFileSync(path.join(site, f)));
const ids = new Set(); JSON.stringify(b, (k, v) => { if (k === 'images' && Array.isArray(v)) v.forEach(m => m.f || ids.add(m.id)); return v; }); (b.site.home.sections || []).forEach(s => s.image && ids.add(+s.image)); if (b.site.brand.logo) ids.add(+b.site.brand.logo);
const media = []; fs.mkdirSync(path.join(out, 'media'), { recursive: true });
for (const id of ids) { let ok = true; for (const [s, n] of [['s', 'small'], ['l', 'large']]) { const f = path.join(out, 'media', `${id}-${s}.webp`); if (fs.existsSync(f)) continue; try { const m = await rpc('web_media_file', { p_id: id, p_size: n }); if (m && m.b64) fs.writeFileSync(f, Buffer.from(m.b64, 'base64')); else ok = false; } catch (x) { ok = false; console.warn('photo', id, x.message); } } if (ok) media.push(id); }
const V = h.digest('hex').slice(0, 8), files = R.build(b, { origin: conf.origin, base: conf.base, prs: conf.prs, api: conf.api, key: conf.key, v: V, media, year: new Date().getFullYear() });
files['data/build.json'] = JSON.stringify({ v: V, at: new Date().toISOString() });
for (const [f, t] of Object.entries(files)) { const p = path.join(out, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); }
for (const f of old) if (!files[f] && /^[a-z0-9/._-]+$/i.test(f) && !f.includes('..')) { fs.rmSync(path.join(out, f), { force: true }); try { fs.rmdirSync(path.dirname(path.join(out, f))); } catch { /* not empty */ } }
fs.writeFileSync(keepList, JSON.stringify(Object.keys(files))); fs.writeFileSync(path.join(out, '.nojekyll'), '');
console.log(`${env}: ${Object.keys(files).length} files, ${b.groups.length} cars, ${b.pages.length} pages, ${media.length} photos, content ${b.v} → ${out}`);
