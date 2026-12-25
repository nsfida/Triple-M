/* Triplem VIP Inventory 2.0 - offline work and synchronisation (retail upgrade, 25 Dec 2026).
 *
 * Kept on this device (IndexedDB, never only in memory):
 *   catalog  products, prices, barcodes, serial numbers and stock of a location (no purchase costs)
 *   kv       customers, recent documents, counters, the device key
 *   queue    every sale, held cart, customer, payment, return, stock and register action that the server has not confirmed yet
 *   thumbs   small product pictures
 *   jobs     print history
 * Queue entries, customers and documents are encrypted with a key that cannot be read out of the browser.
 *
 * Every queued action has one client operation id. The server saves an id once, so sending it again after a dropped
 * reply never creates a second sale. Actions are sent in the order they were made; an action waits for the ones it needs
 * (a sale for the new customer it was made for). A failed connection is tried again after 5 s, 10 s, 20 s ... 5 min.
 * Something the server refuses stays here with the reason; nothing is deleted automatically.
 * One tab at a time sends (Web Locks). No polling: triggers are the "online" event, opening Inventory 2.0 and new actions.
 */
(function () {
  "use strict";
  const I = () => window.TriplemInv2;
  const Shell = () => window.TriplemInventoryV2Shell;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const DB = "triplem-inv2-store-v2", OLD_DB = "triplem-inv2-offline-v1";
  const DEV_KEY = "triplem-inv2-device-v1", SEQ_KEY = "triplem-inv2-offline-seq-v1", DONE_KEY = "triplem-inv2-synced-v1", LAST_KEY = "triplem-inv2-lastsync-v1";
  const app = () => (typeof state !== "undefined" ? state : null);
  const ownerKey = () => { const u = app()?.sessionUser; return u ? (u.team_owner_id || u.id) : ""; };
  // The person who made the sale. A colleague on the same till never sends it in their own name.
  const actorKey = () => String(app()?.sessionUser?.id || "");
  const isMine = q => !q.actor || q.actor === actorKey();
  const S = { db: null, syncing: null, timer: 0, backoff: 0, lastFail: "", cat: new Map(), saveTimer: 0, key: null, oldDone: false, nextTry: 0 };
  const KIND = { sale: "Sale", hold: "Held sale", customer: "New customer", payment: "Payment", return: "Return", register_open: "Register opened", register_move: "Cash movement", register_close: "Register closed", stock: "Stock change" };
  const RPC = {
    sale: ["app_inv2_sale_save", "p_sale"], hold: ["app_inv2_sale_save", "p_sale"], payment: ["app_inv2_payment_save", "p_pay"], return: ["app_inv2_sale_return", "p_return"],
    register_open: ["app_inv2_register_open", "p"], register_move: ["app_inv2_register_move", "p"], register_close: ["app_inv2_register_close", "p"]
  };

  // ---- storage -------------------------------------------------------------------------------
  function openDb(name, version, upgrade) {
    return new Promise(resolve => {
      let done = false; const end = v => { if (!done) { done = true; resolve(v); } };
      try {
        const req = indexedDB.open(name, version);
        req.onupgradeneeded = () => upgrade?.(req.result);
        req.onsuccess = () => { const d = req.result; d.onversionchange = () => { d.close(); if (name === DB) S.db = null; }; d.onclose = () => { if (name === DB) S.db = null; }; end(d); };
        req.onerror = () => end(null); setTimeout(() => end(null), 6000);
      } catch (_) { end(null); }
    });
  }
  async function open() {
    if (!S.db) S.db = openDb(DB, 1, d => {
      d.createObjectStore("catalog", { keyPath: "key" }); d.createObjectStore("kv", { keyPath: "k" }); d.createObjectStore("thumbs", { keyPath: "id" });
      d.createObjectStore("queue", { keyPath: "op" }).createIndex("owner", "owner"); d.createObjectStore("jobs", { keyPath: "id" });
    });
    const d = await S.db; if (!d) S.db = null; return d;
  }
  async function tx(store, mode, fn) {
    const d = await open(); if (!d) throw new Error("This browser does not let Triplem VIP store data on the device.");
    return new Promise((resolve, reject) => {
      const t = d.transaction(store, mode, mode === "readwrite" ? { durability: "strict" } : undefined); let out;
      const r = fn(t.objectStore(store)); if (r) r.onsuccess = () => { out = r.result; };
      t.oncomplete = () => resolve(out); t.onerror = () => reject(t.error); t.onabort = () => reject(t.error || new Error("Storage is full"));
    });
  }
  const put = (store, v) => tx(store, "readwrite", os => os.put(v));
  const get = (store, k) => tx(store, "readonly", os => os.get(k)).then(v => v || null).catch(() => null);
  const del = (store, k) => tx(store, "readwrite", os => os.delete(k));
  const all = store => tx(store, "readonly", os => os.getAll()).catch(() => []);

  // ---- encryption: AES-GCM, key generated on this device and not extractable -------------------------
  async function boxKey() {
    if (S.key) return S.key;
    if (!window.crypto?.subtle) return null;
    let r = await get("kv", "device-key");
    if (!r) {
      const k = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
      // two tabs may start together: the first stored key wins
      await tx("kv", "readwrite", os => { const g = os.get("device-key"); g.onsuccess = () => { if (!g.result) os.put({ k: "device-key", v: k }); }; return null; });
      r = await get("kv", "device-key");
    }
    return (S.key = r?.v || null);
  }
  async function seal(o) {
    const k = await boxKey(); if (!k) return { plain: o };
    const iv = crypto.getRandomValues(new Uint8Array(12));
    return { iv, ct: await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, new TextEncoder().encode(JSON.stringify(o))) };
  }
  async function unseal(b) {
    if (!b) return null; if (b.plain !== undefined) return b.plain;
    return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.iv }, await boxKey(), b.ct)));
  }
  const kvSet = async (k, v) => put("kv", { k, at: Date.now(), box: await seal(v) });
  async function kvGet(k) { const r = await get("kv", k); if (!r) return null; try { return { at: r.at, v: await unseal(r.box) }; } catch (_) { return null; } }

  // ---- device and numbers ----------------------------------------------------------------------
  function device() {
    let d = ""; try { d = localStorage.getItem(DEV_KEY) || ""; } catch (_) {}
    if (!/^[A-Z0-9]{6}$/.test(d)) {
      const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; d = Array.from(crypto.getRandomValues(new Uint8Array(6)), x => abc[x % abc.length]).join("");
      try { localStorage.setItem(DEV_KEY, d); } catch (_) {}
    }
    return d;
  }
  // The counter is raised inside one database transaction, so two tabs never print the same number.
  async function nextOfflineNo() {
    const dev = device(), k = `seq|${ownerKey()}|${dev}`; let floor = 0, n = 0;
    try { floor = JSON.parse(localStorage.getItem(SEQ_KEY) || "{}")[`${ownerKey()}|${dev}`] || 0; } catch (_) {}
    await tx("kv", "readwrite", os => { const g = os.get(k); g.onsuccess = () => { n = Math.max(g.result?.n || 0, floor) + 1; os.put({ k, n }); }; return null; });
    return `OFF-${dev}-${String(n).padStart(4, "0")}`;
  }

  // ---- connectivity ----------------------------------------------------------------------------
  // A workspace opened while offline stays offline until the app has re-checked the sign-in.
  const resumedOffline = () => { try { return !!app()?.offlineSync?.offlineSession; } catch (_) { return false; } };
  const online = () => navigator.onLine !== false && !resumedOffline();
  const isSignInError = e => /session expired|session is invalid|authentication required|jwt expired/i.test(String(e?.message || e || ""));
  // A request that never got an answer (as opposed to the server refusing it).
  function isNetworkError(e) {
    if (e?.network) return true;
    const m = String(e?.message || e || "");
    return !online() || e?.offline === true || /network|failed to fetch|fetch failed|load failed|connection|timed? ?out|Database request failed|NetworkError|ERR_/i.test(m);
  }
  // The server is there but busy or restarting: also worth another try.
  const isTransient = e => isNetworkError(e) || /deadlock|too many|unavailable|bad gateway|gateway|internal server error|\b50[0-4]\b|PGRST00|could not serialize/i.test(String(e?.message || e || ""));

  // ---- catalogue: one full download, afterwards only what changed ---------------------------------------
  const locOf = loc => loc || I().settings()?.default_location_id || "default";
  const catKey = loc => `${ownerKey()}|${locOf(loc)}`;
  function index(c) {
    c.byId = new Map(); c.codes = new Map(); c.sku = new Map(); c.sn = new Map((c.data.serials || []).map(([s, v]) => [s, v]));
    for (const it of c.data.items) indexItem(c, it);
    return c;
  }
  function indexItem(c, it) {
    c.byId.set(it.variant_id, it);
    it._s = [it.name, it.variant_name, it.sku, it.brand, ...(it.barcodes || []).map(b => b.code)].filter(Boolean).join(" ").toLowerCase();
    for (const b of it.barcodes || []) c.codes.set(b.code, { item: it, product_unit_id: b.product_unit_id, factor: Number(b.factor || 1), unit_label: b.unit_label });
    if (it.sku) c.sku.set(it.sku.toLowerCase(), it);
  }
  async function cat(loc) {
    const k = catKey(loc); if (S.cat.has(k)) return S.cat.get(k);
    const r = await get("catalog", k); if (!r) return null;
    const cust = await kvGet(`customers|${ownerKey()}`);
    const c = index({ key: k, at: r.at, checked: 0, data: { ...r.data, customers: cust?.v || [] } }); S.cat.set(k, c); return c;
  }
  const clean = it => { const { _s, ...x } = it; return x; };
  async function saveCat(c) { const { customers, ...rest } = c.data; await put("catalog", { key: c.key, at: c.at, data: { ...rest, items: rest.items.map(clean) } }); }
  function saveSoon(c) { clearTimeout(S.saveTimer); S.saveTimer = setTimeout(() => saveCat(c).catch(() => {}), 2500); }
  const missingFn = e => /could not find the function|PGRST202|does not exist/i.test(String(e?.message || e || ""));
  const running = new Map();
  function refreshCatalog(loc, opts = {}) {                       // several callers at once share one request
    const k = catKey(loc); if (!running.has(k)) running.set(k, refresh(loc, opts).finally(() => running.delete(k))); return running.get(k);
  }
  async function refresh(loc, { full = false } = {}) {
    const have = await cat(loc);
    if (!online() || !ownerKey()) return have?.data || null;
    const since = !full && have?.data?.generated_at && Date.now() - have.at < 7 * 864e5 && have.full && Date.now() - have.full < 864e5 ? have.data.generated_at : null;
    const id = loc || I().settings()?.default_location_id || null; let data;
    try { data = await I().rpc("app_inv2_pos_changes", { p_location_id: id, p_since: since }); }
    catch (e) { if (!missingFn(e)) return have?.data || null; try { data = await I().rpc("app_inv2_pos_catalog", { p_location_id: id }); } catch (_) { return have?.data || null; } }
    if (!data || !Array.isArray(data.items)) return have?.data || null;
    const waiting = (await queueAll()).filter(q => q.kind === "sale" || q.kind === "return");
    let c = have;
    if (data.partial && have) {
      const seen = new Set(data.items.map(x => x.variant_id)), gone = new Set(data.removed || []);
      for (const it of data.items) { const old = have.byId.get(it.variant_id); if (old) (old.barcodes || []).forEach(b => have.codes.delete(b.code)); }
      have.data.items = have.data.items.filter(x => !seen.has(x.variant_id) && !gone.has(x.variant_id)).concat(data.items).sort((a, b) => a.name.localeCompare(b.name) || String(a.variant_name).localeCompare(String(b.variant_name)));
      Object.assign(have.data, { generated_at: data.generated_at, serials: data.serials, customers: data.customers, count: data.count }); index(have);
      if (seen.size) waiting.forEach(q => applySale(have, q.payload, seen, q.kind === "return" ? -1 : 1));
      if (data.count != null && have.data.items.length !== data.count) { running.delete(catKey(loc)); return refresh(loc, { full: true }); }
    } else {
      c = index({ key: catKey(loc), full: Date.now(), data }); S.cat.set(c.key, c);
      waiting.forEach(q => applySale(c, q.payload, null, q.kind === "return" ? -1 : 1));          // sales still waiting here have already taken stock
    }
    c.at = Date.now(); c.checked = Date.now();
    try { await saveCat(c); await kvSet(`customers|${ownerKey()}`, c.data.customers || []); } catch (e) { S.storageError = String(e?.message || e); }
    window.dispatchEvent(new CustomEvent("triplem:inv2-catalog", { detail: { loc, changed: data.items.length, partial: !!data.partial } }));
    return c.data;
  }
  async function getCatalog(loc) { return (await cat(loc))?.data || null; }
  async function catalogAge(loc) { return (await cat(loc))?.at || 0; }
  function applySale(c, payload, only = null, sign = 1) {
    if (!c || !payload) return;
    for (const l of payload.lines || []) {
      const it = c.byId.get(l.variant_id); if (!it || (only && !only.has(l.variant_id))) continue;
      if (it.product_type === "stock") it.qty = Number(it.qty) - sign * Number(l.qty) * Number(l.factor || 1);
      if (sign > 0 && (l.serials || []).length) { c.data.serials = (c.data.serials || []).filter(([sn]) => !l.serials.includes(sn)); l.serials.forEach(s => c.sn.delete(s)); }
    }
  }
  // Keeps the stored figures in step after a sale made on this till.
  async function noteSale(loc, payload, sign = 1) { const c = await cat(loc); if (c) { applySale(c, payload, null, sign); saveSoon(c); } }
  function searchLocal(data, q, category, limit = 60, offset = 0) {
    if (!data) return [];
    const words = String(q || "").trim().toLowerCase().split(/\s+/).filter(Boolean), out = [], first = words[0]; let skip = offset;
    const pool = first ? [] : data.items;
    if (first) { const a = [], b = []; for (const it of data.items) { if (!it._s) it._s = [it.name, it.variant_name, it.sku].join(" ").toLowerCase(); if (words.every(w => it._s.includes(w))) (it._s.startsWith(first) ? a : b).push(it); } pool.push(...a, ...b); }
    for (const it of pool) { if (category && it.category_id !== category) continue; if (skip-- > 0) continue; out.push(it); if (out.length >= limit) break; }
    return out;
  }
  function lookupLocal(data, code) {
    const c = [...S.cat.values()].find(x => x.data === data) || (data ? index({ data }) : null), t = String(code || "").trim();
    if (!c || !t) return null;
    // A 12-digit UPC-A and the same number as a 13-digit EAN with a leading zero are one code.
    const hit = c.codes.get(t) || (/^\d{12}$/.test(t) ? c.codes.get("0" + t) : null) || (/^0\d{12}$/.test(t) ? c.codes.get(t.slice(1)) : null); if (hit) return { ...hit };
    const sku = c.sku.get(t.toLowerCase()); if (sku) return { item: sku, factor: 1 };
    const v = c.sn.get(t); if (v && c.byId.get(v)) return { item: c.byId.get(v), factor: 1, serial: t };
    return null;
  }
  const serialsFor = (data, variant) => (data?.serials || []).filter(([, v]) => v === variant).map(([s]) => s);

  // ---- pictures ----------------------------------------------------------------------------------
  const thumbUrls = new Map();
  async function thumbs(items) {
    const need = [], out = {};
    for (const it of items) { if (!it.thumb_at) continue; const m = thumbUrls.get(it.product_id); if (m && m.at === it.thumb_at) { out[it.product_id] = m.url; continue; } need.push(it); }
    const miss = [];
    for (const it of need) { const r = await get("thumbs", it.product_id); if (r && r.at === it.thumb_at) { thumbUrls.set(it.product_id, { at: r.at, url: r.url }); out[it.product_id] = r.url; } else if (!miss.some(x => x.product_id === it.product_id)) miss.push(it); }
    if (miss.length && online()) try {
      const r = await I().rpc("app_inv2_thumbs", { p_ids: miss.slice(0, 120).map(x => x.product_id) });
      for (const it of miss) if (r?.[it.product_id]) { out[it.product_id] = r[it.product_id]; thumbUrls.set(it.product_id, { at: it.thumb_at, url: r[it.product_id] }); put("thumbs", { id: it.product_id, at: it.thumb_at, url: r[it.product_id] }).catch(() => {}); }
    } catch (_) {}
    return out;
  }

  // ---- recent documents, to look up and reprint without a connection ---------------------------------------
  async function refreshDocs(loc, force = false) {
    if (!online()) return; const k = `docs|${ownerKey()}`; const have = await get("kv", k); if (!force && have && Date.now() - have.at < 3 * 36e5) return;
    try { const r = await I().rpc("app_inv2_offline_docs", { p_location_id: null, p_limit: 120 }); await kvSet(k, r); } catch (_) {}
  }
  const docs = async () => (await kvGet(`docs|${ownerKey()}`))?.v || [];
  async function keepDoc(doc) { if (!doc?.id) return; const list = (await docs()).filter(d => d.id !== doc.id); list.unshift(doc); await kvSet(`docs|${ownerKey()}`, list.slice(0, 200)).catch(() => {}); }

  // ---- queue -------------------------------------------------------------------------------------
  async function moveOldQueue() {            // sales kept by the earlier version of this page
    if (S.oldDone) return; S.oldDone = true;
    try {
      if (indexedDB.databases) { const list = await indexedDB.databases(); if (!list.some(x => x.name === OLD_DB)) return; }
      const d = await openDb(OLD_DB, 1, x => { if (!x.objectStoreNames.contains("catalog")) x.createObjectStore("catalog", { keyPath: "key" }); if (!x.objectStoreNames.contains("queue")) x.createObjectStore("queue", { keyPath: "op" }).createIndex("owner", "owner"); });
      if (!d) return;
      const rows = await new Promise(r => { const g = d.transaction("queue").objectStore("queue").getAll(); g.onsuccess = () => r(g.result || []); g.onerror = () => r([]); });
      for (const q of rows) {
        const { payload, summary, ...rest } = q;
        await tx("queue", "readwrite", os => { const g = os.get(q.op); return g; }).then(async x => { if (!x) await put("queue", { ...rest, kind: "sale", seq: Date.parse(q.created_at) || Date.now(), dep: [], box: await seal({ payload, summary }) }); });
        await new Promise(r => { const t = d.transaction("queue", "readwrite"); t.objectStore("queue").delete(q.op); t.oncomplete = r; t.onerror = r; });
      }
      d.close();
    } catch (_) { S.oldDone = false; }
  }
  async function queueAll(owner = ownerKey()) {
    await moveOldQueue();
    const rows = await tx("queue", "readonly", os => os.index("owner").getAll(owner)).catch(() => []);
    const out = [];
    for (const r of rows || []) { let b = null; try { b = await unseal(r.box); } catch (_) {} out.push({ ...r, payload: b?.payload, summary: b?.summary || {}, unreadable: !b }); }
    return out.sort((a, b) => (a.seq || 0) - (b.seq || 0) || String(a.created_at).localeCompare(String(b.created_at)));
  }
  async function saveQ(q) { const { payload, summary, unreadable, box, ...rest } = q; await put("queue", { ...rest, box: unreadable ? box : await seal({ payload, summary }) }); }
  async function queueOp({ op, kind, payload, summary = {}, dep = [], fn, args }) {
    // Limited access (trial or plan ended, grace over): the server would refuse this.
    if (window.TriplemLimitedAccess?.blocksWrites?.()) {
      window.TriplemLimitedAccess.refuseOffline();
      const e = new Error("Limited access: new entries are paused until a plan is approved."); e.isLimitedAccess = true; throw e;
    }
    const item = { op, kind, fn: fn || null, args: args || null, owner: ownerKey(), actor: actorKey(), actor_name: String(app()?.sessionUser?.display_name || app()?.sessionUser?.username || "").slice(0, 80),
      created_at: new Date().toISOString(), seq: Date.now() + performance.now() % 1, payload, summary, dep: (dep || []).filter(Boolean), status: "waiting", attempts: 0, last_error: "", sent: !!summary.sent };
    await saveQ(item);                                                  // resolves only when the entry is on the disk
    if ((await get("queue", op))?.op !== op) throw new Error("The device could not store this. Do not continue offline.");
    try { navigator.storage?.persist?.(); } catch (_) {}
    if (kind === "sale") await noteSale(payload.location_id, payload); if (kind === "return") await noteSale(payload.location_id, payload, -1);
    announce(); if (online()) schedule(800);
    return item;
  }
  const enqueue = (op, payload, summary, dep) => queueOp({ op, kind: "sale", payload, summary, dep });
  async function count() { const q = await tx("queue", "readonly", os => os.index("owner").getAll(ownerKey())).catch(() => []); return { waiting: q.filter(x => x.status === "waiting").length, error: q.filter(x => x.status === "error").length, total: q.length }; }

  function schedule(ms) { clearTimeout(S.timer); S.nextTry = Date.now() + ms; S.timer = setTimeout(() => sync(), Math.max(300, ms)); }
  function send(q) {
    if (q.kind === "customer") return I().rpc("app_inv2_customer_quick", { p_id: q.op, p: q.payload });
    if (q.fn) return I().rpc(q.fn, { p_client_op_id: q.op, ...q.args, ...(q.payload || {}) });
    const [fn, arg] = RPC[q.kind] || RPC.sale; return I().rpc(fn, { p_client_op_id: q.op, [arg]: q.payload });
  }
  // One tab sends at a time; the others see the result through the shared database.
  function locked(fn) { return navigator.locks?.request ? navigator.locks.request(`triplem-inv2-sync-${ownerKey()}`, { ifAvailable: true }, l => (l ? fn() : { sent: 0, busy: true })) : fn(); }
  function sync({ manual = false, only = null } = {}) {
    if (S.syncing) return S.syncing;
    if (!online() || !ownerKey()) return Promise.resolve({ sent: 0, network: true });
    S.syncing = locked(async () => {
      let sent = 0, failed = 0, network = false, again = true; S.lastFail = "";
      const locs = new Set();
      while (again && !network) {
        again = false; const rows = await queueAll(), open = new Set(rows.map(x => x.op)); if (rows.length) announce();
        for (const q of rows) {
          if (!isMine(q) || q.unreadable || (q.status === "error" && !manual) || (only && q.op !== only)) continue;
          if (q.dep.some(d => open.has(d))) continue;                                          // what it needs is not on the server yet
          try {
            const r = await send(q);
            await del("queue", q.op); open.delete(q.op); again = true; sent++;
            if (q.payload?.offline_no) remember(q.payload.offline_no, r);
            if (q.payload?.location_id) locs.add(q.payload.location_id);
            window.dispatchEvent(new CustomEvent("triplem:inv2-synced", { detail: { op: q.op, kind: q.kind, offline_no: q.payload?.offline_no, result: r } }));
          } catch (e) {
            q.attempts++; q.last_at = new Date().toISOString();
            // Signed out meanwhile: nothing is wrong with the entry, it waits for the next sign-in.
            if (isSignInError(e)) { q.last_error = "Sign in again to sync."; await saveQ(q); failed++; network = true; S.lastFail = q.last_error; break; }
            if (isTransient(e)) { network = true; S.lastFail = String(e?.message || e).slice(0, 200); q.last_error = ""; await saveQ(q); break; }
            q.status = "error"; q.last_error = String(e?.message || e).slice(0, 300); await saveQ(q); failed++;   // refused: kept with the reason
          }
          if (only) break;
        }
        if (only || manual) break;
      }
      if (network) { S.backoff = Math.min(S.backoff ? S.backoff * 2 : 5000, 300000); schedule(S.backoff * (0.85 + Math.random() * 0.3)); }
      else { S.backoff = 0; try { localStorage.setItem(LAST_KEY, String(Date.now())); } catch (_) {} }
      if (sent) { try { I().invalidateSummary(); } catch (_) {} for (const l of locs) refreshCatalog(l); refreshDocs(null, true); }
      return { sent, failed, network };
    }).finally(() => { S.syncing = null; announce(); });
    announce();
    return S.syncing;
  }
  async function syncAll() { let t = { sent: 0, failed: 0 }; for (let n = 0; n < 6; n++) { const r = await sync({ manual: true }); t = { ...r, sent: t.sent + r.sent }; if (!r.sent || r.network) break; } return t; }
  function remember(offlineNo, r) {
    try { const a = JSON.parse(localStorage.getItem(DONE_KEY) || "{}"); a[offlineNo] = { id: r.id, doc_no: r.doc_no, at: Date.now(), issues: r.issues || 0 }; Object.keys(a).sort((x, y) => a[y].at - a[x].at).slice(200).forEach(k => delete a[k]); localStorage.setItem(DONE_KEY, JSON.stringify(a)); } catch (_) {}
  }
  function synced(offlineNo) { try { return JSON.parse(localStorage.getItem(DONE_KEY) || "{}")[offlineNo] || null; } catch (_) { return null; } }

  // ---- status ------------------------------------------------------------------------------------
  const STATE = {
    synced: ["Online — all data synced", "fa-circle-check", "ok"], offline: ["Offline — working locally", "fa-plane-slash", "off"], syncing: ["Synchronizing…", "fa-rotate fa-spin", "busy"],
    pending: ["Pending transactions", "fa-cloud-arrow-up", "busy"], failed: ["Synchronization failed", "fa-triangle-exclamation", "bad"], action: ["Action required", "fa-hand", "bad"]
  };
  async function status() {
    const c = await count(); const k = c.error ? "action" : !online() ? "offline" : S.syncing && c.total ? "syncing" : c.total && S.lastFail ? "failed" : c.total ? "pending" : "synced";
    let last = 0; try { last = Number(localStorage.getItem(LAST_KEY) || 0); } catch (_) {}
    return { key: k, label: STATE[k][0], icon: STATE[k][1], tone: STATE[k][2], ...c, last, nextTry: S.nextTry, why: S.lastFail };
  }
  async function announce() {
    const s = await status();
    window.dispatchEvent(new CustomEvent("triplem:inv2-queue", { detail: s }));
    const pill = Shell()?.root?.()?.querySelector("[data-inv2-sync]"); if (!pill) return;
    pill.hidden = false; pill.className = `inv2-sync-pill is-${s.tone}`; pill.title = s.label;
    pill.innerHTML = `<i class="fa-solid ${s.icon}" aria-hidden="true"></i><span>${esc(s.label)}</span>${s.total ? `<b>${s.total}</b>` : ""}`;
  }

  // ---- synchronisation panel ------------------------------------------------------------------------
  async function recoveryFile(rows) {
    const data = { app: "Triplem VIP Inventory 2.0", exported_at: new Date().toISOString(), device: device(), note: "Entries this device could not send. Keep this file private.", entries: rows.map(({ box, ...q }) => q) };
    I().download(new Blob([JSON.stringify(data, null, 1)], { type: "application/json" }), `inventory-pending-${device()}-${new Date().toISOString().slice(0, 10)}.json`);
  }
  async function openCenter() {
    const rows = await queueAll(), s = await status(), c = await cat(I().location()), open = new Set(rows.map(x => x.op));
    let persisted = false, quota = null; try { persisted = await navigator.storage?.persisted?.(); quota = await navigator.storage?.estimate?.(); } catch (_) {}
    const when = t => (t ? I().dateTime(t) : "—");
    const row = q => {
      const why = q.unreadable ? ["bad", "This entry cannot be read any more (the browser data was partly cleared)."] : !isMine(q) ? ["warn", `Waiting for ${q.actor_name || "the colleague who made it"} to sign in here`] : q.status === "error" ? ["bad", `Not accepted: ${q.last_error}`]
        : q.dep.some(d => open.has(d)) ? ["", "Waits for another entry above"] : q.attempts ? ["warn", q.last_error || `Tried ${q.attempts} time${q.attempts === 1 ? "" : "s"}; waiting for the connection`] : ["", "Waiting"];
      return `<div class="inv2-sync-row ${q.status}"><span><strong>${esc(KIND[q.kind] || q.kind)}${q.payload?.offline_no ? ` · ${esc(q.payload.offline_no)}` : ""}</strong><small>${esc(when(q.created_at))}${q.summary?.customer ? ` · ${esc(q.summary.customer)}` : ""}${q.summary?.text ? ` · ${esc(q.summary.text)}` : ""}</small><small class="${why[0]}">${esc(why[1])}</small></span>
        <strong>${q.summary?.total != null ? esc(I().money(q.summary.total)) : ""}</strong><span class="inv2-row-actions">
        ${q.summary?.receipt ? `<button type="button" class="inv2-icon-btn small" data-reprint="${esc(q.op)}" title="Reprint receipt" aria-label="Reprint receipt"><i class="fa-solid fa-receipt" aria-hidden="true"></i></button>` : ""}
        ${isMine(q) && !q.unreadable ? `<button type="button" class="inv2-icon-btn small" data-one="${esc(q.op)}" title="Try now" aria-label="Try now"${online() ? "" : " disabled"}><i class="fa-solid fa-rotate" aria-hidden="true"></i></button>` : ""}
        ${q.status === "error" || q.unreadable ? `<button type="button" class="inv2-icon-btn small" data-drop="${esc(q.op)}" title="Save to a file and remove" aria-label="Save to a file and remove"><i class="fa-solid fa-box-archive" aria-hidden="true"></i></button>` : ""}</span></div>`;
    };
    return I().dialog({
      title: "Synchronization", subtitle: s.label, wide: true,
      body: `<div class="inv2-facts"><div><span>Waiting</span><strong>${s.waiting}</strong></div><div class="${s.error ? "bad" : ""}"><span>Need attention</span><strong>${s.error}</strong></div><div><span>Last complete sync</span><strong>${esc(when(s.last))}</strong></div>
          <div><span>Products on this device</span><strong>${c ? `${c.data.items.length}` : "none"}</strong><small>${c ? esc(when(c.at)) : "Open the POS once while online"}</small></div><div><span>Device</span><strong>${esc(device())}</strong><small>${persisted ? "Storage is protected" : "The browser may clear storage if the disk is full"}${quota?.usage ? ` · ${(quota.usage / 1048576).toFixed(1)} MB` : ""}</small></div></div>
        ${s.key === "failed" ? `<div class="inv2-alert inv2-alert-warn"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i><div>The server could not be reached (${esc(s.why)}). It is tried again automatically${s.nextTry > Date.now() ? ` in about ${Math.max(1, Math.round((s.nextTry - Date.now()) / 1000))} seconds` : ""}.</div></div>` : ""}
        ${rows.length ? `<div class="inv2-sync-list">${rows.map(row).join("")}</div>` : `<div class="inv2-empty inv2-empty-ok"><i class="fa-solid fa-circle-check" aria-hidden="true"></i><p>Everything is synced.</p></div>`}
        ${s.error ? `<p class="inv2-note">An entry the server did not accept stays here with the reason. Correct the reason (for example open the location again or restore the product) and press Sync now. It is never deleted automatically.</p>` : ""}`,
      onOpen(f, dd) {
        const foot = f.querySelector(".inv2-dialog-foot"), again = () => { dd.close(true); openCenter(); };
        foot.innerHTML = `${rows.length ? `<button type="button" class="inv2-btn" data-file><i class="fa-solid fa-download" aria-hidden="true"></i> Recovery file</button>` : ""}<button type="button" class="inv2-btn" data-cat${online() ? "" : " disabled"}><i class="fa-solid fa-box-open" aria-hidden="true"></i> Update products</button>
          <button type="button" class="inv2-btn primary" data-sync-now${online() && rows.length ? "" : " disabled"}><i class="fa-solid fa-rotate" aria-hidden="true"></i> Sync now</button><button type="button" class="inv2-btn" data-close-x>Close</button>`;
        foot.querySelector("[data-close-x]").addEventListener("click", () => dd.close(true));
        foot.querySelector("[data-file]")?.addEventListener("click", () => recoveryFile(rows));
        foot.querySelector("[data-cat]").addEventListener("click", async e => { e.currentTarget.disabled = true; const d = await refreshCatalog(I().location(), { full: true }); await refreshDocs(null, true); Shell().toast(d ? `${d.items.length} products are up to date on this device.` : "The products could not be loaded."); again(); });
        foot.querySelector("[data-sync-now]").addEventListener("click", async e => {
          e.currentTarget.disabled = true; const r = await syncAll();
          Shell().toast(r.busy ? "Another tab is synchronizing." : r.sent ? `${r.sent} entr${r.sent === 1 ? "y" : "ies"} synced.${r.failed ? ` ${r.failed} not accepted.` : ""}` : r.network ? "The server cannot be reached yet." : r.failed ? "The server did not accept an entry; see the reason." : "Nothing to sync."); again();
        });
        f.querySelectorAll("[data-one]").forEach(b => b.addEventListener("click", async () => { b.disabled = true; const r = await sync({ manual: true, only: b.dataset.one }); Shell().toast(r.sent ? "Synced." : r.network ? "The server cannot be reached yet." : "Not accepted; see the reason."); again(); }));
        f.querySelectorAll("[data-drop]").forEach(b => b.addEventListener("click", async () => {
          const q = rows.find(x => x.op === b.dataset.drop); if (!confirm("This entry was never saved on the server. It is written to a file on this device and then removed from the list. Continue?")) return;
          await recoveryFile([q]); await del("queue", q.op); announce(); again();
        }));
        f.querySelectorAll("[data-reprint]").forEach(b => b.addEventListener("click", () => { const q = rows.find(x => x.op === b.dataset.reprint); if (q) window.TriplemInv2Printer.printDoc(q.summary.receipt, { kind: "receipt", reprint: true }); }));
      }
    });
  }

  // ---- triggers (no polling) ---------------------------------------------------------------------
  window.addEventListener("online", () => { S.backoff = 0; schedule(1200); announce(); });
  window.addEventListener("offline", () => { clearTimeout(S.timer); announce(); });
  window.addEventListener("pagehide", () => { S.cat.forEach(c => { if (S.saveTimer) saveCat(c).catch(() => {}); }); });
  // When the app finishes reconnecting a workspace that was opened offline it schedules its own sync; ours follows.
  if (typeof window.scheduleOfflineSync === "function" && !window.scheduleOfflineSync.__inv2) {
    const core = window.scheduleOfflineSync;
    const wrapped = function () { const r = core.apply(this, arguments); if (online()) schedule(1500); return r; };
    wrapped.__inv2 = true; window.scheduleOfflineSync = wrapped;
  }
  function init() {
    const sh = Shell(); if (!sh) return;
    sh.onOpen?.(() => { announce(); schedule(1500); });
    // Entries left from the last visit are sent soon after sign-in, also when Inventory 2.0 is not opened.
    let tries = 0; const start = () => { if (ownerKey() && window.TriplemInventoryV2?.v2Enabled?.()) { count().then(c => { if (c.total) schedule(2500); }); return; } if (tries++ < 20) setTimeout(start, 3000); }; setTimeout(start, 4000);
  }

  window.TriplemInv2Offline = { device, nextOfflineNo, online, isNetworkError, isTransient, refreshCatalog, getCatalog, catalogAge, searchLocal, lookupLocal, serialsFor, thumbs, noteSale, enqueue, queueOp, queueAll, count, sync, syncAll, openCenter, synced, announce, status, docs, keepDoc, refreshDocs,
    itemById: async (loc, id) => (await cat(loc))?.byId.get(id) || null, isFresh: async (loc, ms) => { const c = await cat(loc); return !!c && Date.now() - (c.checked || 0) < ms; }, kvGet, kvSet, put, get, all, del, seal, unseal, KIND };
  if (window.TriplemInventoryV2Shell) init(); else document.addEventListener("DOMContentLoaded", init);
})();
