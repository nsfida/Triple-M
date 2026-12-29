/*
 * Collection Center ↔ database.
 *
 * The Collection Center code was written for the Supabase table client
 * (supabase.from('table').select()…) with row-level security and an
 * "access" Edge Function. In this project every database call goes through
 * token-checked functions instead (migrations/SQL_006.sql), and the user
 * signs in once on the home page (same login as the Deposit Waiver
 * Control Center).
 *
 * This file offers the same small API the Collection Center uses:
 *   backend.from(table).select/insert/update/upsert/delete + eq/in/gte/lte/order/range/single/maybeSingle
 *   backend.rpc(name, args)
 *   backend.access(action, payload)   (replaces the "access" Edge Function)
 */

const DEFAULTS = {
  SUPABASE_URL: 'https://vvkyhhnoezbafqsjdejp.supabase.co',
  SUPABASE_KEY: 'sb_publishable_4RJUhEn8zbr9g82ZStqY-Q_7jKEO0sD'
};
const CONFIG = Object.assign({}, DEFAULTS, window.DW_CONFIG || {});
export const STORE_KEY = 'dw_session';
export const LOGIN_URL = '../';

export function loadSession() {
  try { return JSON.parse(sessionStorage.getItem(STORE_KEY) || localStorage.getItem(STORE_KEY) || 'null'); } catch (_) { return null; }
}
export function clearSession() {
  try { localStorage.removeItem(STORE_KEY); sessionStorage.removeItem(STORE_KEY); } catch (_) { /* storage blocked */ }
  try { window.PCR.Cache.clear(); } catch (_) { /* no kept lists */ }
}

let client = null;
function api() {
  if (client) return client;
  if (!window.supabase?.createClient) throw new Error('The database library failed to load. Check your internet connection and refresh.');
  client = window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

function token() { return loadSession()?.token || null; }

let expiredHandler = () => { clearSession(); window.location.replace(`${LOGIN_URL}?expired=1&next=${encodeURIComponent('collection-center/' + location.hash)}`); };
export function onSessionExpired(handler) { expiredHandler = handler; }

function normaliseError(error) {
  if (!error) return null;
  const message = error.message || String(error);
  if (/SESSION_EXPIRED/.test(message)) {
    setTimeout(() => expiredHandler(), 0);
    return { message: 'Your session has expired. Please sign in again.', code: '28000' };
  }
  if (/Could not find the function|schema cache/i.test(message)) {
    return { message: 'The Collection Center tables are not set up yet: run migrations/SQL_006.sql in Supabase, then refresh.', code: error.code || 'PGRST202' };
  }
  if (/Failed to fetch|NetworkError|Load failed/i.test(message)) return { message: 'Cannot reach the database. Check your connection.', code: 'NETWORK' };
  return { message, code: error.code, details: error.details, hint: error.hint };
}

async function call(fn, params) {
  // v125: lists are asked for through PCR.Sync, which receives only the rows this browser does not have yet
  const sync = window.PCR && window.PCR.Sync;
  if (sync && sync.wants(fn, params)) {
    const raw = async (f, p) => { const r = await api().rpc(f, p); if (r.error) throw Object.assign(new Error(r.error.message || String(r.error)), { src: r.error }); return r.data; };
    try { return { data: await sync.call(fn, params || {}, token(), raw), error: null }; }
    catch (e) { return { data: null, error: normaliseError(e.src || e) }; }
  }
  const { data, error } = await api().rpc(fn, Object.assign({ p_token: token() }, params || {}));
  return { data, error: normaliseError(error) };
}

const parseColumns = cols => {
  const list = String(cols ?? '*').split(',').map(c => c.trim()).filter(Boolean);
  return !list.length || list.includes('*') ? ['*'] : list;
};

class Query {
  constructor(table) {
    this.req = { table, op: 'select', filters: [], order: [] };
    this.mode = null; // 'single' | 'maybe'
  }
  select(columns = '*', options = {}) {
    if (this.req.op === 'select') {
      this.req.columns = parseColumns(columns);
      if (options.count) this.req.count = true;
    } else {
      this.req.returning = true;
      this.req.columns = parseColumns(columns);
    }
    return this;
  }
  insert(values) { this.req.op = 'insert'; this.req.values = values; return this; }
  update(values) { this.req.op = 'update'; this.req.values = values; return this; }
  upsert(values, options = {}) { this.req.op = 'upsert'; this.req.values = values; this.req.on_conflict = options.onConflict || ''; return this; }
  delete() { this.req.op = 'delete'; return this; }
  filter(col, op, val) { this.req.filters.push({ col, op, val }); return this; }
  eq(col, val) { return this.filter(col, 'eq', val); }
  neq(col, val) { return this.filter(col, 'neq', val); }
  gt(col, val) { return this.filter(col, 'gt', val); }
  gte(col, val) { return this.filter(col, 'gte', val); }
  lt(col, val) { return this.filter(col, 'lt', val); }
  lte(col, val) { return this.filter(col, 'lte', val); }
  in(col, values) { return this.filter(col, 'in', Array.from(values || [])); }
  is(col, val) { return this.filter(col, 'is', val); }
  order(col, options = {}) { this.req.order.push({ col, asc: options.ascending !== false }); return this; }
  range(from, to) { this.req.range = [from, to]; return this; }
  limit(n) { this.req.range = [0, Math.max(0, n - 1)]; return this; }
  single() { this.mode = 'single'; return this; }
  maybeSingle() { this.mode = 'maybe'; return this; }

  async run() {
    const { data, error } = await call('cc_query', { p_req: this.req });
    if (error) return { data: null, error, count: null };
    let rows = data?.data ?? null;
    const count = data?.count ?? null;
    if (this.mode && Array.isArray(rows)) {
      if (rows.length > 1) return { data: null, count, error: { message: 'More than one row was returned.', code: 'PGRST116' } };
      if (!rows.length) {
        if (this.mode === 'single') return { data: null, count, error: { message: 'The row was not found.', code: 'PGRST116' } };
        return { data: null, count, error: null };
      }
      rows = rows[0];
    }
    return { data: rows, count, error: null };
  }
  then(resolve, reject) { return this.run().then(resolve, reject); }
}

// RPC names used by the Collection Center → token-checked functions in SQL_006.
const RPC = {
  get_cash_vault_summary: 'cc_get_cash_vault_summary',
  last_cash_day: 'cc_last_cash_day',
  get_person_balances_as_of: 'cc_get_person_balances_as_of',
  add_staff_transaction: 'cc_add_staff_transaction',
  update_staff_transaction: 'cc_update_staff_transaction',
  delete_staff_transaction: 'cc_delete_staff_transaction',
  restore_staff: 'cc_restore_staff',
  log_restore: 'cc_log_restore'
};

async function rpc(name, args) {
  const fn = RPC[name];
  if (!fn) return { data: null, error: { message: `Unknown function ${name}` } };
  return call(fn, args);
}

const unwrap = result => {
  if (result.error) throw new Error(result.error.message);
  return result.data;
};

// Replaces the "access" Edge Function actions used by the account panel.
async function access(action, payload = {}) {
  switch (action) {
    case 'me': return unwrap(await call('cc_me'));
    case 'update_profile': {
      const params = { p_name: 'name' in payload ? payload.name : null, p_set_avatar: 'avatar' in payload, p_avatar: 'avatar' in payload ? payload.avatar : null };
      return unwrap(await call('cc_update_profile', params));
    }
    case 'change_key':
      unwrap(await call('dw_change_password', { p_old: payload.current_key, p_new: payload.new_key }));
      return { success: true };
    case 'list_keys': return unwrap(await call('cc_list_users'));
    case 'create_alternate':
      return unwrap(await call('cc_create_user', { p_username: payload.username, p_name: payload.name, p_password: payload.key, p_permissions: payload.permissions, p_dw_role: payload.dw_role || 'none' }));
    case 'update_alternate': {
      const patch = {};
      ['name', 'permissions', 'is_active', 'dw_role', 'vc_access'].forEach(k => { if (k in payload) patch[k] = payload[k]; });
      if (payload.new_key) patch.new_password = payload.new_key;
      return unwrap(await call('cc_update_user', { p_id: Number(payload.key_id), p_patch: patch }));
    }
    case 'remove_alternate':
    case 'delete_alternate':
      return unwrap(await call('cc_delete_user', { p_id: Number(payload.key_id) }));
    default: throw new Error(`Unknown access action ${action}`);
  }
}

export async function signOut() {
  const t = token();
  clearSession();
  if (t) { try { await api().rpc('dw_logout', { p_token: t }); } catch (_) { /* already gone */ } }
  window.location.replace(LOGIN_URL);
}

export function hasSession() { return Boolean(token()); }

/** v33: any token-checked RPC (the session token is added) — returns the data or throws */
export async function callApi(fn, params) {
  const sync = window.PCR && window.PCR.Sync;
  const { data, error } = sync && sync.wants(fn, params)
    ? await sync.call(fn, params || {}, token(), async (f, p) => { const r = await api().rpc(f, p); if (r.error) throw r.error; return r.data; }).then(d => ({ data: d, error: null }), e => ({ data: null, error: e }))
    : await api().rpc(fn, Object.assign({ p_token: token() }, params || {}));
  if (error) {
    const message = error.message || String(error);
    if (/SESSION_EXPIRED/.test(message)) { setTimeout(() => expiredHandler(), 0); throw new Error('Your session has expired. Please sign in again.'); }
    if (/Could not find the function|schema cache|does not exist/i.test(message)) { const e = new Error('MISSING_FUNCTION'); e.missing = true; throw e; }
    throw new Error(message);
  }
  return data;
}

export const backend = {
  from: table => new Query(table),
  rpc,
  access
};
