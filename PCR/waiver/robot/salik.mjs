// PRS · Salik website robot (v70)
// Started by the Run button (Salik Trips) through the Edge Function "prs-salik" → GitHub Actions
// (.github/workflows/salik-robot.yml). It signs in to customers.salik.ae with the saved Salik login,
//   1. Toll trips: Transactions → Toll Trips → period → Filter → "Download report as Excel" → the same reading
//      as the Excel import → sent to PRS (known transaction IDs are not added again).
//   2. Parking:   Transactions → Non-Toll Transactions → period → Filter → every row (all pages) is read from
//      the page (Salik has no Excel there): date, duration, plate, location, zone, amount, time in / out,
//      tag, transaction ID → sent to PRS as parking "PK-<transaction ID>".
// PRS then puts each one on the rental of that car at that moment and bills it to that rental account.
// Nothing about trips, customers or the login is printed in the GitHub log. When something goes wrong the
// robot sends a picture of the screen and the page to PRS (Salik Trips → Run → the run → Files) for checking.
import { chromium } from 'playwright';
import * as XLSX from 'xlsx';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const API = process.env.PRS_API, KEY = process.env.PRS_ROBOT_KEY, RUN = Number(process.env.RUN_ID);
const SALIK = (process.env.SALIK_BASE || 'https://customers.salik.ae').replace(/\/$/, '');
const HEADLESS = process.env.HEADFUL ? false : true;
const say = m => console.log(`[salik robot] ${m}`);
if (!API || !KEY || !RUN) { console.error('PRS_API, PRS_ROBOT_KEY and RUN_ID are needed.'); process.exit(2); }
// the robot key is only ever sent to the project's own Edge Function
if (!process.env.ALLOW_ANY_API && !/^https:\/\/[a-z0-9-]+\.supabase\.co\/functions\/v1\/prs-salik$/.test(API)) { console.error('PRS_API must be https://<project>.supabase.co/functions/v1/prs-salik'); process.exit(2); }

async function call(action, body = {}) {
  let last;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json', 'x-robot-key': KEY }, body: JSON.stringify({ action, run: RUN, ...body }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) { const e = new Error(j.error || `PRS answered ${r.status}`); e.final = r.status < 500; throw e; }
      return j;
    } catch (e) { last = e; if (e.final) break; await new Promise(r => setTimeout(r, 1500 * (i + 1))); }
  }
  throw last;
}
const log = (msg, progress) => call('log', { msg, progress }).catch(() => null);

/* ------------------------------------------------------------------ reading the toll trips Excel (same as the import) */
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const norm = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const str = v => v == null ? '' : typeof v === 'number' ? (Number.isInteger(v) ? v.toFixed(0) : String(v)) : String(v).replace(/ /g, ' ').trim();
const num = v => { const n = Number(String(v ?? '').replace(/[,\s]/g, '')); return Number.isFinite(n) ? n : 0; };
const p2 = n => String(n).padStart(2, '0');
function parseDateCell(v) {
  const r = { d: null, m: null, y: null, hh: null, mm: null, ss: 0 };
  if (typeof v === 'number') { const p = XLSX.SSF.parse_date_code(v); if (p) Object.assign(r, { d: p.d, m: p.m, y: p.y, hh: p.H, mm: p.M, ss: p.S }); return r; }
  const s = str(v);
  let m = /(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/.exec(s);
  if (m) { r.d = +m[1]; r.m = +m[2]; r.y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; }
  else if ((m = /(\d{1,2})[\s\-]([A-Za-z]{3})[A-Za-z]*[\s\-,]+(\d{4})/.exec(s))) { r.d = +m[1]; r.m = MON.indexOf(m[2].toLowerCase()) + 1 || null; r.y = +m[3]; }
  else if ((m = /(\d{4})-(\d{2})-(\d{2})/.exec(s))) { r.y = +m[1]; r.m = +m[2]; r.d = +m[3]; }
  const t = /(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?/.exec(s.replace(/^\d{4}-\d{2}-\d{2}/, ''));
  if (t) { let h = +t[1]; const ap = (t[4] || '').toLowerCase(); if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0; r.hh = h; r.mm = +t[2]; r.ss = +(t[3] || 0); }
  return r;
}
function timeFromCell(v) {
  if (typeof v === 'number' && v < 1) { const t = Math.round(v * 86400); return { hh: Math.floor(t / 3600) % 24, mm: Math.floor(t / 60) % 60, ss: t % 60 }; }
  const r = parseDateCell(v); return { hh: r.hh, mm: r.mm, ss: r.ss };
}
function isoOf(dv, tv) {
  const d = parseDateCell(dv);
  if (!d.y || !d.m || !d.d) return null;
  let { hh, mm, ss } = d;
  if (tv !== undefined && tv !== '') { const t = timeFromCell(tv); if (t.hh != null) ({ hh, mm, ss } = t); }
  if (hh == null) return null;
  return `${d.y}-${p2(d.m)}-${p2(d.d)}T${p2(hh)}:${p2(mm)}:${p2(ss || 0)}`;
}
const findCol = (hdr, names) => { for (const n of names) { const i = hdr.indexOf(n); if (i >= 0) return i; } return -1; };
export function parseTrips(wb) {
  const out = [], info = { sheets: [], account: '', period: '', declaredCount: null, declaredAmount: null };
  for (const name of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: '' });
    rows.slice(0, 12).forEach(r => r.forEach(c => { const s = str(c); if (/Account No/i.test(s)) info.account = s.replace(/.*Account No:?\s*/i, ''); if (/Trip\(s\) From/i.test(s)) info.period = s.replace(/Trip\(s\)\s*/i, ''); }));
    const h = rows.findIndex(r => r.some(c => norm(c) === 'transactionid'));
    if (h < 0) continue;
    const hdr = rows[h].map(norm);
    const c = { id: findCol(hdr, ['transactionid']), date: findCol(hdr, ['tripdate']), time: findCol(hdr, ['triptime']), post: findCol(hdr, ['transactionpostdate']),
      gate: findCol(hdr, ['tollgate']), dir: findCol(hdr, ['direction']), tag: findCol(hdr, ['tagnumber']), emirate: findCol(hdr, ['emirate']), cat: findCol(hdr, ['category']),
      code: findCol(hdr, ['code']), plate: findCol(hdr, ['number', 'platenumber']), amount: findCol(hdr, ['amountaed', 'amount']), vat: findCol(hdr, ['5vatamountaed', 'vatamountaed', 'vat']) };
    if (c.amount < 0 || c.date < 0) continue;
    let n = 0;
    for (let i = h + 1; i < rows.length; i++) {
      const r = rows[i]; const id = str(r[c.id]);
      if (!id || !/\d/.test(id)) {
        const t = r.map(str); const ti = t.findIndex(x => /TotalTrips/i.test(x)); if (ti >= 0) info.declaredCount = num(t[ti + 1]);
        const ai = t.findIndex(x => /Total Amount/i.test(x)); if (ai >= 0) info.declaredAmount = num(t[ai + 1]);
        continue;
      }
      const iso = isoOf(r[c.date], c.time >= 0 ? r[c.time] : '');
      const post = parseDateCell(r[c.post]);
      out.push({ txn_id: id, trip_at: iso, post_date: post.y ? `${post.y}-${p2(post.m)}-${p2(post.d)}` : null, gate: str(r[c.gate]), direction: c.dir >= 0 ? str(r[c.dir]) : '',
        tag_no: c.tag >= 0 ? str(r[c.tag]) : '', plate_no: str(r[c.plate]), plate_code: c.code >= 0 ? str(r[c.code]) : '', plate_category: c.cat >= 0 ? str(r[c.cat]) : '',
        plate_emirate: c.emirate >= 0 ? str(r[c.emirate]) : '', amount: num(r[c.amount]), report_vat: c.vat >= 0 ? num(r[c.vat]) : 0 });
      n += 1;
    }
    info.sheets.push(`${name}: ${n}`);
  }
  return { list: out, info };
}

/* ------------------------------------------------------------------ parking rows → PRS rows */
// "I 29226" → code I, number 29226 · "AA 74771" → AA, 74771 · "29226" → '', 29226
export function splitPlate(s) {
  const t = String(s || '').replace(/\s+/g, ' ').trim(); const m = /^(.*?)[\s-]*(\d+)$/.exec(t);
  return m ? { plate_code: m[1].trim(), plate_no: m[2] } : { plate_code: '', plate_no: t };
}
export function toParkingRow(x) {
  const d = parseDateCell(x.date);
  const tIn = parseDateCell(x.time_in), tOut = parseDateCell(x.time_out);
  if (!d.y) return null;
  const at = (t, plus) => { if (t.hh == null) return null; const dt = new Date(Date.UTC(d.y, d.m - 1, d.d + (plus || 0), t.hh, t.mm, t.ss || 0)); return dt.toISOString().slice(0, 19); };
  const parkIn = at(tIn) || (d.hh != null ? at(d) : null);
  let parkOut = at(tOut);
  if (parkIn && parkOut && parkOut < parkIn) parkOut = at(tOut, 1);       // left after midnight
  const id = String(x.txn || '').replace(/\s+/g, '');
  const plate = splitPlate(x.plate);
  const amount = x.deducted !== '' && x.deducted != null && Number.isFinite(num(x.deducted)) && num(x.deducted) > 0 ? num(x.deducted) : num(x.amount);
  const ref = /\d/.test(id) ? id : `${x.tag || plate.plate_code + plate.plate_no}-${(parkIn || '').replace(/\D/g, '').slice(0, 12)}`;
  if (!/\d/.test(ref)) return null;
  return { txn_id: 'PK-' + ref, trip_at: parkIn || `${d.y}-${p2(d.m)}-${p2(d.d)}T00:00:00`, park_in: parkIn, park_out: parkOut, location: x.location || '', zone: x.zone || '',
    duration: x.duration || '', plate_no: plate.plate_no, plate_code: plate.plate_code, tag_no: x.tag || '', amount, service: x.service || 'Parking' };
}

/* ------------------------------------------------------------------ in the browser: read the Non-Toll list */
// Runs inside the page. Finds the rows by their date cell ("08 Dec 2026"), maps the columns by the header
// (Date · Duration · Plate · Location · Zone · Amount · Pending amount) and reads the details of each row
// (Service · Time in · Time out · Tag number · Transaction ID · Deducted amount), opened or hidden.
function readNonTollPage() {
  const DATE = /^\d{1,2} [A-Za-z]{3,9},? \d{4}$/;
  const clean = s => String(s || '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
  const visible = el => !!(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length));
  const LABELS = { 'service': 'service', 'time in': 'time_in', 'time out': 'time_out', 'tag number': 'tag', 'tag no': 'tag', 'transaction id': 'txn', 'transaction no': 'txn', 'deducted amount': 'deducted', 'plate': null, 'download invoice': null };
  const tokens = root => { const out = []; const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => (n.parentElement && /^(SCRIPT|STYLE|NOSCRIPT)$/.test(n.parentElement.tagName)) ? 2 : 1 }); let n; while ((n = w.nextNode())) { const t = clean(n.nodeValue); if (t) out.push(t); } return out; };
  // deepest elements whose text is a date
  const dates = [...document.querySelectorAll('body *')].filter(el => DATE.test(clean(el.textContent)) && ![...el.children].some(c => DATE.test(clean(c.textContent))));
  const rowOf = cell => { let e = cell; while (e && e.parentElement && e.parentElement !== document.body) { if (e.children.length >= 6 && [...e.children].filter(c => clean(c.textContent)).length >= 5) return e; e = e.parentElement; } return null; };
  const rows = []; const seen = new Set();
  dates.forEach(c => { const r = rowOf(c); if (r && !seen.has(r) && visible(r)) { seen.add(r); rows.push({ r, c }); } });
  if (!rows.length) return { rows: [], note: 'no rows with a date were found', header: null };
  // the header: a row-like element with Location + Zone + Plate
  let cols = null, headerText = null;
  const hdrs = [...document.querySelectorAll('body *')].filter(e => e.children.length >= 5 && visible(e)).filter(e => { const t = [...e.children].map(c => clean(c.textContent).toLowerCase()); return t.some(x => x === 'location') && t.some(x => x === 'zone') && t.some(x => x === 'plate'); });
  const hdr = hdrs.sort((a, b) => a.children.length - b.children.length)[0];
  if (hdr) {
    const t = [...hdr.children].map(c => clean(c.textContent).toLowerCase()); headerText = t.join(' | ');
    const at = re => t.findIndex(x => re.test(x));
    cols = { date: at(/^date/), duration: at(/^duration/), plate: at(/^plate/), location: at(/^location/), zone: at(/^zone/), amount: at(/^amount/), pending: at(/^pending/) };
  }
  const allDateRows = new Set(rows.map(x => x.r));
  const out = rows.map(({ r, c }) => {
    const cells = [...r.children].map(x => clean(x.textContent));
    const di = cells.findIndex(x => DATE.test(x));
    const off = cols && cols.date >= 0 ? di - cols.date : 0;
    const get = (k, dflt) => { const i = cols && cols[k] >= 0 ? cols[k] + off : dflt + di; return i >= 0 && i < cells.length ? cells[i] : ''; };
    const rec = { date: cells[di], duration: get('duration', 1), plate: get('plate', 2), location: get('location', 3), zone: get('zone', 4), amount: get('amount', 5), pending: get('pending', 6) };
    // the details: inside the row's own wrapper, or in the elements after the row (until the next row)
    let scope = [];
    if (r.parentElement && [...allDateRows].filter(x => r.parentElement.contains(x)).length === 1 && r.parentElement !== document.body) scope = [...r.parentElement.children].filter(x => x !== r);
    else { let s = r.nextElementSibling; while (s && !allDateRows.has(s) && ![...allDateRows].some(x => s.contains(x))) { scope.push(s); s = s.nextElementSibling; } }
    const tk = [].concat(...scope.map(tokens)).concat(tokens(r).slice(cells.filter(Boolean).length));
    const isL = t => Object.prototype.hasOwnProperty.call(LABELS, t.toLowerCase().replace(/[:.]$/, ''));
    for (let i = 0; i < tk.length; i++) {
      if (!isL(tk[i])) continue;
      // labels in a row followed by their values in the same order, or label · value pairs
      let j = i; while (j < tk.length && isL(tk[j])) j++;
      const labs = tk.slice(i, j);
      if (labs.length > 1) { labs.forEach((l, k) => { const key = LABELS[l.toLowerCase().replace(/[:.]$/, '')]; const v = tk[j + k]; if (key && v != null && !isL(v) && rec[key] == null) rec[key] = v; }); i = j + labs.length - 1; }
      else { const key = LABELS[labs[0].toLowerCase().replace(/[:.]$/, '')]; const v = tk[i + 1]; if (key && v != null && !isL(v) && rec[key] == null) rec[key] = v; i += 1; }
    }
    return rec;
  });
  return { rows: out, note: '', header: headerText };
}
// open every row (the + at the end) so the details are on the page
function openAllRows() {
  const DATE = /^\d{1,2} [A-Za-z]{3,9},? \d{4}$/; const clean = s => String(s || '').replace(/\s+/g, ' ').trim(); let n = 0;
  const cells = [...document.querySelectorAll('body *')].filter(el => DATE.test(clean(el.textContent)) && ![...el.children].some(c => DATE.test(clean(c.textContent))));
  cells.forEach(c => {
    let r = c; while (r && r.parentElement && !(r.children.length >= 6)) r = r.parentElement;
    if (!r || !(r.offsetWidth || r.offsetHeight)) return;
    const t = r.querySelector('[aria-expanded="false"]') || [...r.querySelectorAll('*')].reverse().find(e => /^[+＋]$/.test(clean(e.textContent)) || /(^|[\s_-])(plus|expand|toggle|accordion)/i.test(String(e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className)));
    if (t) { try { t.click(); n++; } catch (e) { /* */ } }
  });
  return n;
}

/* ------------------------------------------------------------------ browser helpers */
async function shot(page, which, why) {
  try {
    const png = await page.screenshot({ fullPage: true, timeout: 15000 });
    await call('diag', { which: which + '-screen', mime: 'image/png', name: `${which} screen.png`, b64: png.toString('base64') });
    const html = await page.content();
    await call('diag', { which: which + '-page', mime: 'text/html', name: `${which} page.html`, b64: Buffer.from(`<!-- ${why || ''} · ${page.url()} -->\n` + html).toString('base64') });
  } catch (e) { say('diagnostic not saved: ' + e.message); }
}
async function settle(page, ms = 1200) { try { await page.waitForLoadState('networkidle', { timeout: 15000 }); } catch (e) { /* busy page */ } await page.waitForTimeout(ms); }
// the period dropdown: the visible <select> with "24 hours / 7 days / 1 month …"; picks the shortest period that covers the days asked
async function choosePeriod(page, days) {
  const sels = page.locator('select:visible');
  const n = await sels.count();
  for (let i = 0; i < n; i++) {
    const s = sels.nth(i);
    const opts = await s.locator('option').evaluateAll(os => os.map(o => ({ v: o.value, t: (o.textContent || '').trim() })));
    const span = t => { const m = /(\d+)\s*(hour|hr|day|week|month|year)/i.exec(t); if (!m) return /today/i.test(t) ? 1 : /yesterday/i.test(t) ? 2 : null; const k = m[2].toLowerCase(); const v = +m[1];
      return k.startsWith('h') ? v / 24 : k.startsWith('d') ? v : k.startsWith('w') ? v * 7 : k.startsWith('m') ? v * 30 : v * 365; };
    const withSpan = opts.map(o => ({ ...o, d: span(o.t) })).filter(o => o.d != null);
    if (withSpan.length < 2) continue;
    const fit = withSpan.filter(o => o.d >= days - 0.01).sort((a, b) => a.d - b.d)[0] || withSpan.sort((a, b) => b.d - a.d)[0];
    await s.selectOption(fit.v);
    return fit.t;
  }
  return null;
}
async function clickFilter(page) {
  const b = page.locator('button:visible, a:visible, [role=button]:visible').filter({ hasText: /^\s*filter\s*$/i }).first();
  if (await b.count()) { await b.click(); return true; }
  const i = page.locator('input[type=submit]:visible[value="Filter" i], input[type=button]:visible[value="Filter" i]').first();
  if (await i.count()) { await i.click(); return true; }
  return false;
}
async function openTab(page, re) {
  const t = page.locator('a:visible, button:visible, li:visible, [role=tab]:visible').filter({ hasText: re }).first();
  if (await t.count()) { await t.click(); await settle(page, 800); return true; }
  return false;
}

/* ------------------------------------------------------------------ the run */
async function login(page, job) {
  await log('Opening the Salik website', 'Signing in to Salik');
  await page.goto(`${SALIK}/en/account/Dashboard`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await settle(page, 800);
  const pw = page.locator('input[type="password"]:visible').first();
  if (!(await pw.count())) {
    const sign = page.locator('a:visible, button:visible').filter({ hasText: /^\s*sign in\s*$/i }).first();
    if (await sign.count()) { await sign.click(); await settle(page, 800); }
  }
  if (await page.locator('input[type="password"]:visible').count()) {
    const form = page.locator('form').filter({ has: page.locator('input[type="password"]') }).first();
    const scope = (await form.count()) ? form : page;
    const user = scope.locator('input:visible:not([type=password]):not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=button])').first();
    await user.fill(job.username);
    await page.locator('input[type="password"]:visible').first().fill(job.password);
    const btn = scope.getByRole('button', { name: /sign in with salik|sign in|log ?in/i }).first();
    if (await btn.count()) await btn.click(); else await page.keyboard.press('Enter');
    // signed in (back on customers.salik.ae) — or Salik shows a message (wrong password, OTP …)
    const okUrl = u => /\/account\//i.test(String(u)) && !/\/login/i.test(String(u));
    const errBox = page.locator('[role=alert]:visible, .validation-summary-errors:visible, .field-validation-error:visible, .alert-danger:visible, .error:visible, .text-danger:visible, [class*="error"]:visible').first();
    let ok = false;
    for (let i = 0; i < 90 && !ok; i++) {
      await page.waitForTimeout(500);
      if (okUrl(page.url()) && !(await page.locator('input[type="password"]:visible').count())) { ok = true; break; }
      const txt = await page.locator('body').innerText().catch(() => '');
      if (/\b(otp|verification code|one.time password)\b/i.test(txt) && !(await page.locator('input[type="password"]:visible').count())) throw new Error('Salik asks for a verification code (OTP). The robot cannot continue — use the Excel import, or ask Salik to turn off OTP for this login.');
      const bad = txt.split('\n').find(l => /\b(invalid|incorrect|wrong|locked|not valid|failed)\b/i.test(l) && l.length < 200);
      if (i > 3 && bad && (await page.locator('input[type="password"]:visible').count())) throw new Error(`Salik did not accept the login: “${bad.trim()}”. Check the Salik username and password (Run → Salik login).`);
      if (i > 3 && (await errBox.count())) {
        const m = (await errBox.innerText().catch(() => '')).trim().split('\n')[0].slice(0, 160);
        if (m) throw new Error(`Salik did not accept the login: “${m}”. Check the Salik username and password (Run → Salik login).`);
      }
    }
    if (!ok) {
      const line = ((await page.locator('body').innerText().catch(() => '')).split('\n').find(l => /(invalid|incorrect|wrong|locked|not valid|failed)/i.test(l)) || '').trim().slice(0, 160);
      throw new Error('Salik did not accept the login' + (line ? `: “${line}”` : '') + '. Check the Salik username and password (Run → Salik login).');
    }
  }
  await settle(page, 800);
  if (await page.locator('input[type="password"]:visible').count()) throw new Error('Still on the Salik sign-in page after signing in. Check the Salik username and password.');
  await log('Signed in to Salik');
}

async function trips(page, job) {
  await log('Opening Toll Trips', 'Reading toll trips');
  await page.goto(`${SALIK}/en/account/trips`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await settle(page);
  await openTab(page, /^\s*toll trips\s*$/i);
  const per = await choosePeriod(page, job.days);
  if (!per) await log('The period list was not found — using what Salik shows');
  else await log(`Period: ${per}`);
  await clickFilter(page); await settle(page, 1500);
  const link = page.locator('a:visible, button:visible').filter({ hasText: /^\s*excel\s*$/i }).first();
  if (!(await link.count())) throw new Error('The “Download report as Excel” link was not found on Toll Trips.');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'salik-'));
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 180000 }), link.click()]);
  const file = path.join(dir, dl.suggestedFilename() || 'trips.xls');
  await dl.saveAs(file);
  const wb = XLSX.read(fs.readFileSync(file), { type: 'buffer', cellDates: false });
  const { list, info } = parseTrips(wb);
  await log(`Toll trips report: ${list.length} trip(s)${info.declaredCount != null ? ` (the report says ${info.declaredCount})` : ''}`);
  if (!list.length) await shot(page, 'trips', 'the Excel file had no trips');
  let n = { new: 0, known: 0 };
  for (let i = 0; i < list.length; i += 500) {
    const r = await call('trips', { rows: list.slice(i, i + 500), info: i ? {} : { file: dl.suggestedFilename(), period: info.period || per || '', account: info.account || '', declared: info.declaredCount } });
    n.new += r.new; n.known += r.known;
    await log(null, `Toll trips saved ${Math.min(i + 500, list.length)} / ${list.length}`);
  }
  await log(`Toll trips: ${n.new} new, ${n.known} already in PRS`);
  fs.rmSync(dir, { recursive: true, force: true });
}

async function parking(page, job) {
  await log('Opening Non-Toll Transactions (parking)', 'Reading parking');
  await page.goto(`${SALIK}/en/account/trips#parking`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await settle(page);
  await openTab(page, /non.?toll transactions/i);
  const per = await choosePeriod(page, job.days);
  if (per) await log(`Period: ${per}`);
  await clickFilter(page); await settle(page, 1500);
  const all = new Map(); let pages = 0, others = 0, bad = 0, firstKey = '';
  for (;;) {
    pages += 1;
    const opened = await page.evaluate(openAllRows).catch(() => 0);
    if (opened) await settle(page, 800);
    const res = await page.evaluate(readNonTollPage);
    if (pages === 1 && !res.rows.length) {
      const txt = (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
      if (/no (record|transaction|data)|unpaid transactions:\s*0\b.*(no|empty)/i.test(txt) || !/\b\d{1,2} [A-Z][a-z]{2} \d{4}\b/.test(txt)) { await log('No non-toll transactions in this period'); break; }
      await shot(page, 'parking', res.note); throw new Error('The parking rows could not be read from the page (layout changed?). A picture of the page was saved with this run.');
    }
    for (const x of res.rows) {
      if (x.service && !/park/i.test(x.service)) { others += 1; continue; }
      const row = toParkingRow(x);
      if (!row) { bad += 1; continue; }
      all.set(row.txn_id, row);
    }
    const key = res.rows.map(r => r.txn || r.date + r.plate).join('|');
    if (pages > 1 && key === firstKey) break;
    firstKey = key;
    await log(null, `Parking: page ${pages} · ${all.size} read`);
    // the next page / "load more"
    const next = page.locator('a:visible, button:visible, li:visible > a, [role=button]:visible').filter({ hasText: /^\s*(next|›|»|>|next ›|load more|show more|view more)\s*$/i })
      .or(page.locator('[aria-label*="next" i]:visible')).first();
    if (!(await next.count()) || pages >= 300) break;
    const dis = await next.evaluate(e => e.disabled || e.getAttribute('aria-disabled') === 'true' || /disabled/.test(e.className + ' ' + (e.parentElement ? e.parentElement.className : '')));
    if (dis) break;
    await next.click(); await settle(page, 1200);
  }
  if (bad) await shot(page, 'parking', `${bad} row(s) without a date / transaction ID`);
  const rows = [...all.values()];
  await log(`Parking: ${rows.length} read from ${pages} page(s)${others ? ` · ${others} other non-toll transaction(s) left out` : ''}${bad ? ` · ${bad} row(s) could not be read` : ''}`);
  let n = { new: 0, known: 0 };
  for (let i = 0; i < rows.length; i += 500) { const r = await call('parking', { rows: rows.slice(i, i + 500), info: i ? {} : { period: per || '', pages } }); n.new += r.new; n.known += r.known; }
  await log(`Parking: ${n.new} new, ${n.known} already in PRS`);
}

async function main() {
  let browser, page;
  try {
    const job = await call('job');
    if (process.env.GITHUB_ACTIONS) { console.log(`::add-mask::${job.password}`); console.log(`::add-mask::${job.username}`); }
    say(`run ${RUN}: ${job.parts.join(' + ')}, last ${job.days} day(s)`);
    browser = await chromium.launch({ headless: HEADLESS });
    const ctx = await browser.newContext({ acceptDownloads: true, locale: 'en-US', timezoneId: 'Asia/Dubai', viewport: { width: 1440, height: 1000 },
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' });
    page = await ctx.newPage();
    page.setDefaultTimeout(30000);
    await login(page, job);
    if (job.parts.includes('trips')) await trips(page, job);
    if (job.parts.includes('parking')) await parking(page, job);
    await call('done', { msg: 'Finished — billed to the rental accounts' });
    say('done');
  } catch (e) {
    say('stopped: ' + (e.message || e));
    if (page) await shot(page, 'error', e.message);
    await call('fail', { error: String(e.message || e) }).catch(() => null);
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close().catch(() => null);
  }
}
if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) main();
