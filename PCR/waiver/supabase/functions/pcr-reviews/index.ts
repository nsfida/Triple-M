// PRS · pcr-reviews — Google rating, number of reviews and chosen reviews (optional; the website works without it).
// Deploy: Supabase → Edge Functions → new function "pcr-reviews" → paste this file → turn OFF "Verify JWT with legacy secret"
//         (it checks its callers itself). Guide: website/docs/GOOGLE_REVIEWS_SETUP.md
// Secrets (Edge Functions → Secrets). They stay on the server; PRS only learns whether they exist.
//   Business Profile (automatic update, our own reviews):  GBP_CLIENT_ID · GBP_CLIENT_SECRET · GBP_REFRESH_TOKEN
//                                                         GBP_LOCATION = accounts/123/locations/456
//   daily run without a person:                            REVIEWS_SYNC_KEY = any long random text (header x-sync-key)
//   Places service (rating straight from Google):          GOOGLE_PLACES_KEY
// Actions (POST JSON)
//   PRS (session token, right "Google Reviews"): setup · sync · list · pick
//   schedule (header x-sync-key):                auto
//   website, without sign-in:                    live → only rating and number, nothing is stored (rule of Google Places)
const VERSION = "v138";
const env = (n: string) => ((globalThis as any).Deno ? (globalThis as any).Deno.env.get(n) : (globalThis as any).process.env[n]) || "";
const BASE = () => env("SUPABASE_URL").replace(/\/$/, "");
function secretKey() { try { const k = JSON.parse(env("SUPABASE_SECRET_KEYS") || "{}"); if (k.default) return k.default; const v = Object.values(k)[0]; if (v) return String(v); } catch (_) { /* not set */ } return env("SUPABASE_SERVICE_ROLE_KEY"); }
const isJwt = (k: string) => /^eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(k);
const auth = (): Record<string, string> => { const k = secretKey(); return isJwt(k) ? { apikey: k, authorization: "Bearer " + k } : { apikey: k }; };
const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "content-type, apikey, authorization, x-client-info, x-sync-key" };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, "content-type": "application/json", "cache-control": "no-store" } });
class Say extends Error { code: number; constructor(m: string, c = 400) { super(m); this.code = c; } }
async function rpc(fn: string, args: Record<string, unknown>) {
  const r = await fetch(`${BASE()}/rest/v1/rpc/${fn}`, { method: "POST", headers: { ...auth(), "content-type": "application/json" }, body: JSON.stringify(args) }), t = await r.text();
  if (!r.ok) { let m = t; try { m = JSON.parse(t).message || t; } catch (_) { /* text */ } if (/SESSION_EXPIRED/.test(m)) throw new Say("Your session has expired. Sign in again.", 401); throw new Say(String(m).slice(0, 300), /permission/i.test(m) ? 403 : 400); }
  return t ? JSON.parse(t) : null;
}
const call = async (u: string, o: RequestInit = {}) => { const c = new AbortController(), t = setTimeout(() => c.abort(), 9000); try { return await fetch(u, { ...o, signal: c.signal }); } catch (_) { throw new Say("Google did not answer. Try again later.", 502); } finally { clearTimeout(t); } };

// ---------------------------------------------------------------- Business Profile
const NEED = ["GBP_CLIENT_ID", "GBP_CLIENT_SECRET", "GBP_REFRESH_TOKEN", "GBP_LOCATION"];
const setup = () => ({ ok: true, version: VERSION, gbp: NEED.every(k => !!env(k)), missing: NEED.filter(k => !env(k)), places: !!env("GOOGLE_PLACES_KEY"), schedule: env("REVIEWS_SYNC_KEY").length >= 16 });
async function access() {
  const r = await call("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: env("GBP_CLIENT_ID"), client_secret: env("GBP_CLIENT_SECRET"), refresh_token: env("GBP_REFRESH_TOKEN"), grant_type: "refresh_token" }).toString() });
  const j = await r.json().catch(() => ({})); if (!r.ok || !j.access_token) throw new Say(j.error === "invalid_grant" ? "Google does not accept the refresh token any more. Make a new one (guide, step 4)." : "Google refused the sign-in data (client ID, secret or refresh token)."); return j.access_token as string;
}
const N: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };
/* Google adds its own translation to some reviews: "(Translated by Google) … (Original) …". Only the customer's own words are kept. */
const own = (t: string) => { const s = String(t || ""), o = s.indexOf("(Original)"); if (o >= 0) return s.slice(o + 10).trim(); const k = s.indexOf("(Translated by Google)"); return (k > 0 ? s.slice(0, k) : s).trim(); };
const tidy = (r: any) => ({ id: String(r.reviewId || String(r.name || "").split("/").pop()), name: r.reviewer?.isAnonymous ? "A Google user" : String(r.reviewer?.displayName || "A Google user"), photo: r.reviewer?.isAnonymous ? "" : String(r.reviewer?.profilePhotoUrl || "").replace(/^\/\//, "https://"), rating: N[r.starRating] || null, text: own(r.comment), date: String(r.createTime || "").slice(0, 10), lang: /[\u0600-\u06ff]/.test(own(r.comment)) ? "ar" : "en" });
async function read(max: number) {
  const miss = NEED.filter(k => !env(k)); if (miss.length) throw new Say(`Not connected yet. Missing in Supabase → Edge Functions → Secrets: ${miss.join(", ")}`);
  const loc = env("GBP_LOCATION").replace(/^\/|\/$/g, ""); if (!/^accounts\/\d+\/locations\/\d+$/.test(loc)) throw new Say("GBP_LOCATION must look like accounts/123/locations/456.");
  const tk = await access(), out: any[] = []; let next = "", rating = 0, count = 0;
  for (let i = 0; i < Math.ceil(max / 50); i++) {
    const r = await call(`https://mybusiness.googleapis.com/v4/${loc}/reviews?pageSize=50&orderBy=${encodeURIComponent("updateTime desc")}${next ? "&pageToken=" + encodeURIComponent(next) : ""}`, { headers: { authorization: "Bearer " + tk } }), j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Say(r.status === 403 ? "Google has not opened the Business Profile service for this project yet, or this account does not manage the profile (guide, steps 1 to 3)." : r.status === 429 ? "Google allows no more calls right now. Try again later." : `Google answered with an error (${r.status}).`, 502);
    rating = +j.averageRating || rating; count = +j.totalReviewCount || count; out.push(...(j.reviews || []).map(tidy)); next = j.nextPageToken || ""; if (!next) break;
  }
  if (!rating || !count) throw new Say("Google sent no rating.", 502); return { rating: Math.round(rating * 10) / 10, count, reviews: out, all: !next };
}
async function sync() { try { const d = await read(1500); const r = await rpc("web_reviews_store", { p_data: { ok: true, ...d } }); return { ok: true, rating: d.rating, count: d.count, ...r }; } catch (e) { const m = e instanceof Say ? e.message : "The update did not work."; await rpc("web_reviews_store", { p_data: { ok: false, error: m } }).catch(() => null); throw e; } }

// ---------------------------------------------------------------- Places: rating and number for one visitor, never stored
async function live(req: Request) {
  const key = env("GOOGLE_PLACES_KEY"), c = await rpc("web_reviews_cfg", {}); if (!key || !c?.live || !c.place_id) return { ok: false };
  if (!(await rpc("web_reviews_call", { p_ip: (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() }))) return { ok: false };
  const r = await call(`https://places.googleapis.com/v1/places/${encodeURIComponent(c.place_id)}`, { headers: { "x-goog-api-key": key, "x-goog-fieldmask": "rating,userRatingCount" } }); if (!r.ok) return { ok: false };
  const j = await r.json(); return j.rating && j.userRatingCount ? { ok: true, rating: Math.round(j.rating * 10) / 10, count: j.userRatingCount } : { ok: false };
}
const same = (a: string, b: string) => { if (!a || a.length < 16 || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

export async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS }); if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
  const b: any = await req.json().catch(() => ({}));
  try {
    if (b.action === "live") return json(await live(req).catch(() => ({ ok: false })));
    if (b.action === "auto") { if (!same(env("REVIEWS_SYNC_KEY"), req.headers.get("x-sync-key") || "")) throw new Say("Not allowed.", 403); const c = await rpc("web_reviews_cfg", {}); if (!c?.auto) return json({ ok: true, skipped: "The automatic update is switched off in PRS." }); return json(await sync()); }
    if (!/^[0-9a-f-]{36}$/i.test(String(b.token || ""))) throw new Say("Sign in to PRS first.", 401); const u = await rpc("web_reviews_may", { p_token: b.token });
    if (b.action === "setup") return json(setup());
    if (b.action === "sync") return json(await sync());
    if (b.action === "list") { const d = await read(200); return json({ ok: true, rating: d.rating, count: d.count, reviews: d.reviews.filter((r: any) => r.text) }); }
    if (b.action === "pick") { const d = await read(1500), r = d.reviews.find((x: any) => x.id === String(b.id)); if (!r) throw new Say("This review is not on the profile any more."); return json(await rpc("web_reviews_pick", { p_user: u.user, p_data: r })); }
    throw new Say("Unknown action.");
  } catch (e) { return json({ ok: false, error: e instanceof Say ? e.message : "Something went wrong." }, e instanceof Say ? e.code : 500); }
}
if ((globalThis as any).Deno?.serve) (globalThis as any).Deno.serve(handle);
