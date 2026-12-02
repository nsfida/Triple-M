/* Triplem VIP · Marketing > Find new: map area and reliable discovery (2026-12-01)
 *
 * TriplemMarketingArea - the map in the side panel. Street map (OpenStreetMap) or satellite (Esri
 * World Imagery, with the Main Admin's own ArcGIS key). Search a place, then choose the area:
 *   - Pin & radius: tap the map, adjust the radius (0.5-30 km); the pin can be dragged
 *   - Rectangle: tap two corners
 *   - Draw shape: tap the corners of any shape, then Finish (or tap the first corner again)
 * The area chosen here is exactly what is searched.
 *
 * TriplemMarketingDiscovery - searches an area cell by cell. The area is split into small cells
 * (each one quick for the map servers); two cells are searched at a time; a cell that fails is
 * retried with growing pauses; a cell with too many businesses is split into four; duplicates are
 * removed; results appear as they arrive; Cancel stops at once and keeps what was found; an
 * interrupted search is saved on this device and can be resumed.
 */
(function initTriplemMarketingMap(global){
  "use strict";

  const LEAFLET_JS = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js";
  const LEAFLET_CSS = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css";
  const OSM_TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
  const ESRI_TILES = "https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
  const OSM_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors';
  const ESRI_ATTR = 'Powered by <a href="https://www.esri.com" target="_blank" rel="noopener noreferrer">Esri</a> | Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community';
  const MAX_R = 30000, MIN_R = 500, MAX_DEG = 2, MAX_PTS = 60;

  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const round = (v, n = 5) => Number(Number(v).toFixed(n));

  // ---- geometry (also used by the tests) ---------------------------------------------------------
  const KM_LAT = 111.32;
  const kmLon = lat => 111.32 * Math.max(Math.cos(lat * Math.PI / 180), 0.05);
  function bboxOf(a){
    if (!a) return null;
    if (a.type === "circle") { const dLat = a.r / 1000 / KM_LAT, dLon = a.r / 1000 / kmLon(a.lat); return { s: a.lat - dLat, n: a.lat + dLat, w: a.lon - dLon, e: a.lon + dLon }; }
    if (a.type === "rect") return { s: a.s, w: a.w, n: a.n, e: a.e };
    const la = a.pts.map(p => p[0]), lo = a.pts.map(p => p[1]);
    return { s: Math.min(...la), n: Math.max(...la), w: Math.min(...lo), e: Math.max(...lo) };
  }
  function metres(lat1, lon1, lat2, lon2){
    const R = 6371000, t = Math.PI / 180, dLat = (lat2 - lat1) * t, dLon = (lon2 - lon1) * t;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * t) * Math.cos(lat2 * t) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function inside(lat, lon, a){
    if (a.type === "circle") return metres(lat, lon, a.lat, a.lon) <= a.r;
    if (a.type === "rect") return lat >= a.s && lat <= a.n && lon >= a.w && lon <= a.e;
    let c = false;
    for (let i = 0, j = a.pts.length - 1; i < a.pts.length; j = i++) {
      const [yi, xi] = a.pts[i], [yj, xj] = a.pts[j];
      if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  }
  function areaKm2(a){
    if (!a) return 0;
    if (a.type === "circle") return Math.PI * (a.r / 1000) ** 2;
    if (a.type === "rect") return (a.n - a.s) * KM_LAT * (a.e - a.w) * kmLon((a.s + a.n) / 2);
    const lat0 = a.pts.reduce((s, p) => s + p[0], 0) / a.pts.length;
    let s = 0;
    for (let i = 0, j = a.pts.length - 1; i < a.pts.length; j = i++) {
      const xi = a.pts[i][1] * kmLon(lat0), yi = a.pts[i][0] * KM_LAT, xj = a.pts[j][1] * kmLon(lat0), yj = a.pts[j][0] * KM_LAT;
      s += xj * yi - xi * yj;
    }
    return Math.abs(s / 2);
  }
  function validArea(a){
    if (!a) return "Choose an area on the map first.";
    const b = bboxOf(a);
    if (a.type === "circle" && (a.r < MIN_R || a.r > MAX_R)) return "The radius must be between 0.5 and 30 km.";
    if (a.type === "poly" && (a.pts.length < 3 || a.pts.length > MAX_PTS)) return "A shape needs 3 to 60 corners.";
    if (b.n - b.s > MAX_DEG || b.e - b.w > MAX_DEG) return "The area is too large. Choose up to about 200 km across.";
    if (areaKm2(a) < 0.05) return "The area is too small.";
    return "";
  }
  function cellTouches(c, a){
    const pts = [];
    for (const fy of [0, 0.5, 1]) for (const fx of [0, 0.5, 1]) pts.push([c.s + (c.n - c.s) * fy, c.w + (c.e - c.w) * fx]);
    if (pts.some(([y, x]) => inside(y, x, a))) return true;
    const probes = a.type === "circle" ? [[a.lat, a.lon]] : a.type === "rect" ? [[a.s, a.w], [a.n, a.e], [(a.s + a.n) / 2, (a.w + a.e) / 2]] : a.pts;
    return probes.some(([y, x]) => y >= c.s && y <= c.n && x >= c.w && x <= c.e);
  }
  // Cells of 1.5-8 km, about 36 at most; smaller areas get smaller cells.
  function planCells(a){
    const b = bboxOf(a); if (!b) return [];
    let side = Math.min(Math.max(Math.sqrt(areaKm2(a) / 30), 1.5), 8);
    let cells = [];
    for (let tries = 0; tries < 6; tries++) {
      const dLat = side / KM_LAT, dLon = side / kmLon((b.s + b.n) / 2);
      const rows = Math.max(1, Math.ceil((b.n - b.s) / dLat)), cols = Math.max(1, Math.ceil((b.e - b.w) / dLon));
      cells = [];
      for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
        const c = { s: round(b.s + r * dLat), w: round(b.w + q * dLon), n: round(Math.min(b.n, b.s + (r + 1) * dLat)), e: round(Math.min(b.e, b.w + (q + 1) * dLon)) };
        if (c.n - c.s < 1e-5 || c.e - c.w < 1e-5) continue;
        if (cellTouches(c, a)) cells.push({ id: `${r}-${q}`, ...c, depth: 0, status: "pending", tries: 0, found: 0 });
      }
      if (cells.length <= 48) break;
      side *= 1.3;
    }
    return cells;
  }
  function splitCell(c){
    const mLat = round((c.s + c.n) / 2), mLon = round((c.w + c.e) / 2);
    return [[c.s, c.w, mLat, mLon], [c.s, mLon, mLat, c.e], [mLat, c.w, c.n, mLon], [mLat, mLon, c.n, c.e]]
      .map(([s, w, n, e], i) => ({ id: `${c.id}.${i}`, s, w, n, e, depth: c.depth + 1, status: "pending", tries: 0, found: 0 }));
  }
  function shapeForServer(a){
    if (a.type === "circle") return { type: "circle", lat: round(a.lat), lon: round(a.lon), r: Math.round(a.r) };
    if (a.type === "rect") return { type: "rect", s: round(a.s), w: round(a.w), n: round(a.n), e: round(a.e) };
    return { type: "poly", pts: a.pts.map(p => [round(p[0]), round(p[1])]) };
  }
  function describe(a){
    if (!a) return "";
    const km2 = areaKm2(a);
    const size = km2 >= 100 ? `${Math.round(km2).toLocaleString()} km²` : `${km2.toFixed(1)} km²`;
    if (a.type === "circle") return `${(a.r / 1000).toFixed(a.r < 10000 ? 1 : 0)} km around ${a.label || "the pin"} · ${size}`;
    if (a.type === "rect") return `Rectangle${a.label ? ` near ${a.label}` : ""} · ${size}`;
    return `Shape with ${a.pts.length} corners${a.label ? ` near ${a.label}` : ""} · ${size}`;
  }

  // ---- Leaflet ------------------------------------------------------------------------------------------
  let leafletP = null;
  function leaflet(){
    if (global.L?.map) return Promise.resolve(global.L);
    if (leafletP) return leafletP;
    leafletP = new Promise((resolve, reject) => {
      if (!document.querySelector(`link[href="${LEAFLET_CSS}"]`)) { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = LEAFLET_CSS; l.crossOrigin = "anonymous"; document.head.appendChild(l); }
      const s = document.createElement("script"); s.src = LEAFLET_JS; s.async = true; s.crossOrigin = "anonymous";
      s.onload = () => global.L?.map ? resolve(global.L) : reject(new Error("The map could not be loaded."));
      s.onerror = () => { leafletP = null; reject(new Error("The map could not be loaded. Check the internet connection.")); };
      document.head.appendChild(s);
    });
    return leafletP;
  }

  // ---- the map widget ---------------------------------------------------------------------------------
  function createArea({ onChange = () => {}, getKey = () => "", initial = null } = {}){
    const S = { mode: initial?.type === "rect" ? "rect" : initial?.type === "poly" ? "poly" : "circle", area: initial || null, radius: initial?.type === "circle" ? initial.r : 3000,
      layer: "street", map: null, L: null, base: null, shape: null, pin: null, draft: [], draftLayer: null, rectA: null, cellsLayer: null, dotsLayer: null, label: initial?.label || "", err: "", busy: false };
    const el = document.createElement("div");
    el.className = "tm-mkmap";
    el.innerHTML = `
      <div class="tm-mkmap-bar">
        <form class="tm-mkmap-search" data-mkmap-search role="search">
          <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
          <input type="search" data-mkmap-q placeholder="Search a place, area or address…" aria-label="Search a place" autocomplete="off" maxlength="120">
          <button type="submit" class="tm-mkmap-btn">Go</button>
        </form>
        <div class="tm-mkmap-seg" role="group" aria-label="Map">
          <button type="button" data-mkmap-layer="street" aria-pressed="true">Map</button>
          <button type="button" data-mkmap-layer="sat" aria-pressed="false">Satellite</button>
        </div>
      </div>
      <div class="tm-mkmap-bar">
        <div class="tm-mkmap-seg" role="group" aria-label="Area">
          <button type="button" data-mkmap-mode="circle"><i class="fa-solid fa-location-dot" aria-hidden="true"></i> Pin &amp; radius</button>
          <button type="button" data-mkmap-mode="rect"><i class="fa-regular fa-square" aria-hidden="true"></i> Rectangle</button>
          <button type="button" data-mkmap-mode="poly"><i class="fa-solid fa-draw-polygon" aria-hidden="true"></i> Draw shape</button>
        </div>
        <span class="tm-mkmap-tools">
          <button type="button" class="tm-mkmap-btn hide" data-mkmap-undo><i class="fa-solid fa-rotate-left" aria-hidden="true"></i> Undo corner</button>
          <button type="button" class="tm-mkmap-btn is-primary hide" data-mkmap-finish><i class="fa-solid fa-check" aria-hidden="true"></i> Finish shape</button>
          <button type="button" class="tm-mkmap-btn" data-mkmap-clear><i class="fa-solid fa-eraser" aria-hidden="true"></i> Clear</button>
        </span>
      </div>
      <label class="tm-mkmap-radius hide"><span>Radius</span><input type="range" data-mkmap-r min="${MIN_R}" max="${MAX_R}" step="500" value="${S.radius}" aria-label="Radius"><b data-mkmap-rv></b></label>
      <div class="tm-mkmap-map" data-mkmap-map role="application" aria-label="Map: choose the search area"><div class="tm-mkmap-loading"><i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> Loading the map…</div></div>
      <p class="tm-mkmap-info" data-mkmap-info aria-live="polite"></p>`;
    const $ = s => el.querySelector(s);
    // the panel's own handlers must not see map typing / clicks as panel actions
    ["keydown", "input", "change"].forEach(t => el.addEventListener(t, e => { if (e.target.closest("[data-mkmap-q],[data-mkmap-r]")) e.stopPropagation(); }));
    el.addEventListener("submit", e => { e.preventDefault(); e.stopPropagation(); search(); });

    function info(){
      const hint = S.mode === "circle" ? "Tap the map to place the pin, then set the radius." : S.mode === "rect" ? (S.rectA ? "Now tap the opposite corner." : "Tap one corner of the rectangle, then the opposite corner.")
        : S.draft.length ? `${S.draft.length} corner${S.draft.length === 1 ? "" : "s"} - keep tapping, then Finish (or tap the first corner).` : "Tap the corners of the area one by one.";
      $("[data-mkmap-info]").innerHTML = S.err ? `<span class="is-bad"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i> ${esc(S.err)}</span>`
        : S.area && !S.draft.length && !S.rectA ? `<i class="fa-solid fa-vector-square" aria-hidden="true"></i> <b>${esc(describe(S.area))}</b> · ${esc(hint)}` : esc(hint);
      el.querySelectorAll("[data-mkmap-mode]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.mkmapMode === S.mode)));
      el.querySelectorAll("[data-mkmap-layer]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.mkmapLayer === S.layer)));
      $(".tm-mkmap-radius").classList.toggle("hide", S.mode !== "circle");
      $("[data-mkmap-rv]").textContent = `${(S.radius / 1000).toFixed(S.radius < 10000 ? 1 : 0)} km`;
      $("[data-mkmap-undo]").classList.toggle("hide", !(S.mode === "poly" && S.draft.length));
      $("[data-mkmap-finish]").classList.toggle("hide", !(S.mode === "poly" && S.draft.length >= 3));
      const sat = el.querySelector('[data-mkmap-layer="sat"]');
      sat.title = getKey() ? "" : "Add your ArcGIS key in Marketing > Settings > Map to see satellite images";
    }
    function set(area, { quiet = false } = {}){
      S.area = area; S.err = area ? validArea(area) : "";
      draw();
      info();
      if (!quiet) onChange(S.err ? null : S.area);
    }
    function clearLayers(){ ["shape", "pin", "draftLayer"].forEach(k => { if (S[k]) { S.map.removeLayer(S[k]); S[k] = null; } }); }
    function draw(){
      if (!S.map) return; const L = S.L;
      clearLayers();
      const style = { color: "#0e5a56", weight: 2, fillColor: "#14b8a6", fillOpacity: .12 };
      const a = S.area;
      if (a?.type === "circle") {
        S.shape = L.circle([a.lat, a.lon], { radius: a.r, ...style, interactive: false }).addTo(S.map);
        S.pin = L.marker([a.lat, a.lon], { draggable: true, keyboard: true, title: "Search centre (drag to move)", icon: L.divIcon({ className: "tm-mkmap-pin", html: '<i class="fa-solid fa-location-dot"></i>', iconSize: [28, 28], iconAnchor: [14, 26] }) }).addTo(S.map);
        S.pin.on("dragend", () => { const p = S.pin.getLatLng(); set({ ...S.area, lat: p.lat, lon: p.lng }); });
      } else if (a?.type === "rect") {
        S.shape = L.rectangle([[a.s, a.w], [a.n, a.e]], { ...style, interactive: false }).addTo(S.map);
      } else if (a?.type === "poly") {
        S.shape = L.polygon(a.pts, { ...style, interactive: false }).addTo(S.map);
      }
      if (S.draft.length) {
        S.draftLayer = L.layerGroup([L.polyline(S.draft, { color: "#0e5a56", weight: 2, dashArray: "5 5" }),
          ...S.draft.map((p, i) => L.circleMarker(p, { radius: i === 0 ? 7 : 5, color: "#0e5a56", weight: 2, fillColor: i === 0 ? "#fbbf24" : "#fff", fillOpacity: 1 })
            .on("click", ev => { L.DomEvent.stop(ev); if (i === 0 && S.draft.length >= 3) finish(); }))]).addTo(S.map);
      }
    }
    function finish(){
      if (S.draft.length < 3) return;
      const pts = S.draft.slice(0, MAX_PTS); S.draft = [];
      if (S.map) S.map.doubleClickZoom.enable();
      set({ type: "poly", pts, label: S.label });
    }
    function onMapClick(ev){
      const { lat, lng } = ev.latlng; S.err = "";
      if (S.mode === "circle") { set({ type: "circle", lat, lon: lng, r: S.radius, label: S.label }); return; }
      if (S.mode === "rect") {
        if (!S.rectA) { S.rectA = [lat, lng]; S.area = null; draw(); S.draftLayer = S.L.circleMarker(S.rectA, { radius: 6, color: "#0e5a56", weight: 2, fillColor: "#fbbf24", fillOpacity: 1 }).addTo(S.map); info(); return; }
        const [a1, o1] = S.rectA; S.rectA = null;
        set({ type: "rect", s: Math.min(a1, lat), n: Math.max(a1, lat), w: Math.min(o1, lng), e: Math.max(o1, lng), label: S.label });
        return;
      }
      if (S.draft.length >= MAX_PTS) return;
      if (!S.draft.length) { S.area = null; S.map.doubleClickZoom.disable(); }
      S.draft.push([lat, lng]); draw(); info();
    }
    async function search(){
      const q = String($("[data-mkmap-q]").value || "").trim(); if (!q || S.busy) return;
      S.busy = true; S.err = ""; info();
      try {
        const u = new URL("https://nominatim.openstreetmap.org/search");
        u.searchParams.set("q", q); u.searchParams.set("format", "jsonv2"); u.searchParams.set("limit", "1"); u.searchParams.set("accept-language", "en");
        const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 10000);
        const r = await fetch(u.href, { headers: { Accept: "application/json" }, signal: ctl.signal }).finally(() => clearTimeout(t));
        const list = r.ok ? await r.json() : [];
        const hit = list?.[0];
        if (!hit) { S.err = `“${q}” was not found. Try another spelling or add the country.`; info(); return; }
        S.label = String(hit.name || hit.display_name || q).split(",")[0].slice(0, 80);
        const bb = (hit.boundingbox || []).map(Number);
        if (S.map) {
          if (bb.length === 4 && bb.every(Number.isFinite)) S.map.fitBounds([[bb[0], bb[2]], [bb[1], bb[3]]], { maxZoom: 14 });
          else S.map.setView([Number(hit.lat), Number(hit.lon)], 13);
        }
        if (S.mode === "circle") set({ type: "circle", lat: Number(hit.lat), lon: Number(hit.lon), r: S.radius, label: S.label });
        else info();
      } catch (_) { S.err = "The place search did not answer. Move the map yourself, or try again."; info(); }
      finally { S.busy = false; }
    }
    function setLayer(which){
      if (which === "sat" && !getKey()) { S.err = "Satellite needs your ArcGIS key: Marketing > Settings > Map."; info(); return; }
      S.layer = which; S.err = "";
      if (S.map) {
        if (S.base) S.map.removeLayer(S.base);
        S.base = which === "sat"
          ? S.L.tileLayer(`${ESRI_TILES}?token=${encodeURIComponent(getKey())}`, { maxZoom: 19, attribution: ESRI_ATTR })
          : S.L.tileLayer(OSM_TILES, { maxZoom: 19, attribution: OSM_ATTR });
        S.base.addTo(S.map);
      }
      info();
    }
    el.addEventListener("click", e => {
      const m = e.target.closest("[data-mkmap-mode]");
      if (m) { S.mode = m.dataset.mkmapMode; S.draft = []; S.rectA = null; S.err = ""; if (S.map) { S.map.doubleClickZoom.enable(); draw(); } info(); return; }
      const ly = e.target.closest("[data-mkmap-layer]"); if (ly) { setLayer(ly.dataset.mkmapLayer); return; }
      if (e.target.closest("[data-mkmap-clear]")) { S.draft = []; S.rectA = null; if (S.map) S.map.doubleClickZoom.enable(); set(null); return; }
      if (e.target.closest("[data-mkmap-undo]")) { S.draft.pop(); draw(); info(); return; }
      if (e.target.closest("[data-mkmap-finish]")) { finish(); return; }
    });
    $("[data-mkmap-r]").addEventListener("input", e => {
      S.radius = Number(e.target.value) || 3000;
      if (S.area?.type === "circle") set({ ...S.area, r: S.radius }); else info();
    });

    async function init(center){
      if (S.map || S.loading) return;
      S.loading = true;
      try {
        const L = S.L = await leaflet();
        const host = $("[data-mkmap-map]"); host.innerHTML = "";
        S.map = L.map(host, { zoomControl: true, attributionControl: true, worldCopyJump: true }).setView(center || [25.2048, 55.2708], center ? 12 : 11);
        setLayer("street");
        S.map.on("click", onMapClick);
        S.map.on("dblclick", ev => { if (S.mode === "poly" && S.draft.length >= 3) { L.DomEvent.stop(ev); finish(); } });
        S.cellsLayer = L.layerGroup().addTo(S.map); S.dotsLayer = L.layerGroup().addTo(S.map);
        if (S.lastCells) showCells(S.lastCells);
        if (S.lastItems) showResults(S.lastItems);
        if (S.area) { draw(); try { S.map.fitBounds(S.shape.getBounds(), { maxZoom: 14 }); } catch (_) {} }
      } catch (e) { $("[data-mkmap-map]").innerHTML = `<div class="tm-mkmap-loading is-bad">${esc(e.message || "The map could not be loaded.")}</div>`; }
      finally { S.loading = false; info(); }
    }
    function attach(slot, center){
      if (!slot) return;
      if (el.parentNode !== slot) slot.appendChild(el);
      info();
      if (!S.map) init(center); else requestAnimationFrame(() => S.map.invalidateSize());
    }
    const COLORS = { pending: "#94a3b8", running: "#2563eb", waiting: "#f59e0b", done: "#16a34a", failed: "#dc2626", split: "#64748b" };
    function showCells(cells){
      S.lastCells = cells;
      if (!S.map || !S.cellsLayer) return;
      S.cellsLayer.clearLayers();
      (cells || []).filter(c => c.status !== "split").forEach(c => S.L.rectangle([[c.s, c.w], [c.n, c.e]], { color: COLORS[c.status] || "#94a3b8", weight: 1, fillOpacity: c.status === "running" ? .18 : .06, interactive: false }).addTo(S.cellsLayer));
    }
    function showResults(items){
      S.lastItems = items;
      if (!S.map || !S.dotsLayer) return;
      S.dotsLayer.clearLayers();
      (items || []).slice(0, 1500).forEach(r => {
        if (!Number.isFinite(Number(r.lat)) || !Number.isFinite(Number(r.lon))) return;
        S.L.circleMarker([Number(r.lat), Number(r.lon)], { radius: 4, weight: 1, color: "#fff", fillColor: r.in_list ? "#94a3b8" : "#0e5a56", fillOpacity: .95 })
          .bindTooltip(esc(r.name || ""), { direction: "top" }).addTo(S.dotsLayer);
      });
    }
    return { el, attach, get value(){ return S.err ? null : S.area; }, set, showCells, showResults, refreshLayer: () => { if (S.layer === "sat" && !getKey()) setLayer("street"); info(); },
      center: () => S.map ? [S.map.getCenter().lat, S.map.getCenter().lng] : null };
  }

  // ---- discovery runner -----------------------------------------------------------------------------------
  const STORE = "tmMkDiscovery:v1";
  const sleep = (ms, signal) => new Promise(res => { const t = setTimeout(res, ms); signal?.addEventListener("abort", () => { clearTimeout(t); res(); }, { once: true }); });
  function retryable(err){
    const code = String(err?.code || ""), st = Number(err?.status || 0), msg = String(err?.message || "");
    return /^(osm_busy|osm_unreachable|timeout|network)$/.test(code) || st === 429 || st >= 500 || /Failed to fetch|NetworkError|timed out|timeout/i.test(msg);
  }
  function newJob(params){
    return { v: 1, id: `job-${Date.now().toString(36)}`, params, cells: planCells(params.area), items: [], refs: [], stats: { duplicates: 0, retries: 0, skipped: 0, browser: false }, status: "ready", startedAt: Date.now(), note: "" };
  }
  function counts(job){
    const c = { total: 0, done: 0, failed: 0, running: 0, waiting: 0, pending: 0 };
    job.cells.forEach(x => { if (x.status === "split") return; c.total++; c[x.status] = (c[x.status] || 0) + 1; });
    return c;
  }
  function save(job, owner){
    try {
      const slim = { ...job, items: job.items.slice(0, 1500), cells: job.cells.map(c => ({ ...c, status: c.status === "running" || c.status === "waiting" ? "pending" : c.status })) };
      localStorage.setItem(`${STORE}:${owner || "x"}`, JSON.stringify(slim));
    } catch (_) { /* storage full or blocked: resume is not available */ }
  }
  function load(owner){
    try {
      const j = JSON.parse(localStorage.getItem(`${STORE}:${owner || "x"}`) || "null");
      if (!j || j.v !== 1 || !Array.isArray(j.cells) || !j.params?.area) return null;
      j.cells.forEach(c => { if (c.status === "running" || c.status === "waiting") c.status = "pending"; });
      return j;
    } catch (_) { return null; }
  }
  function forget(owner){ try { localStorage.removeItem(`${STORE}:${owner || "x"}`); } catch (_) {} }

  // run(job, { call(body, { signal }), onUpdate(job), owner, concurrency }) -> controller { cancel(), done }
  // compat(base, signal): used when the server's marketing-finder function is older than this app
  // (it answers "Unsupported action" to "cell"): the same cell is searched with the older plan +
  // enrich requests, the map servers being asked from this computer.
  function run(job, { call, onUpdate = () => {}, owner = "", concurrency = 2, browserFetch = null, compat = null } = {}){
    const ctl = new AbortController();
    const refs = new Set(job.refs || job.items.map(r => r.source_ref));
    let unreachable = 0, saveT = 0;
    const hardErrors = new Map();   // the same permanent error on several areas stops the search
    const p = job.params;
    job.status = "running"; job.note = job.stats.compat ? job.note : ""; job.fatal = "";
    const update = () => { onUpdate(job); clearTimeout(saveT); saveT = setTimeout(() => save(job, owner), 600); };
    const limitReached = () => p.limit > 0 && job.items.filter(r => !r.in_list).length >= p.limit;
    async function fetchCell(c){
      const base = { action: "cell", category: p.category, keyword: p.keyword || "", must: p.must || "", skip_known: !!p.skip, cell: { s: c.s, w: c.w, n: c.n, e: c.e },
        shape: shapeForServer(p.area), cap: 200, place: p.area.label || "Map area" };
      if (job.stats.compat && compat) return compat(base, ctl.signal);
      if (!job.stats.browser) return call(base, { signal: ctl.signal });
      // the map servers refuse the server's shared cloud address: this computer asks them instead
      const plan = await call({ ...base, plan_only: true }, { signal: ctl.signal });
      const elements = await browserFetch(plan, ctl.signal);
      return call({ ...base, elements }, { signal: ctl.signal });
    }
    async function worker(){
      while (!ctl.signal.aborted) {
        if (limitReached()) return;
        const c = job.cells.find(x => x.status === "pending"); if (!c) return;
        c.status = "running"; update();
        try {
          const d = await fetchCell(c);
          if (ctl.signal.aborted) { c.status = "pending"; return; }
          let fresh = 0;
          for (const r of d.items || []) {
            if (refs.has(r.source_ref)) { job.stats.duplicates++; continue; }
            refs.add(r.source_ref); job.items.push(r); fresh++;
          }
          job.stats.skipped += Number(d.skipped || 0);
          job.refs = [...refs];
          c.found = fresh; c.status = "done"; c.err = "";
          if (d.truncated && c.depth < 3 && (c.n - c.s) > 0.004) { c.status = "split"; job.cells.push(...splitCell(c)); }
          if (d.template && !job.template) job.template = d.template;
          if (d.attribution) job.attribution = d.attribution;
          unreachable = 0;
        } catch (err) {
          if (ctl.signal.aborted) { c.status = "pending"; return; }
          const msg = String(err?.message || err);
          if (Number(err?.status) === 400 && /unsupported action/i.test(msg) && compat && !c.compatTried) {
            // (two areas can get this answer at the same time: each is searched again the older way)
            c.compatTried = true;
            if (!job.stats.compat) { job.stats.compat = true; job.note = "The marketing-finder function on the server is an older version. Searching with the older requests from this computer; deploy the function to search from the server."; }
            c.status = "pending"; update(); continue;
          }
          if (err?.code === "osm_unreachable" && ++unreachable >= 2 && browserFetch && !job.stats.browser) { job.stats.browser = true; job.note = "The map servers refused the server's address; searching from this computer."; }
          if (retryable(err) && c.tries < 4) {
            c.tries++; job.stats.retries++; c.status = "waiting"; c.err = String(err?.message || err); update();
            await sleep(Math.min(1500 * 2 ** (c.tries - 1), 12000) + Math.random() * 700, ctl.signal);
            if (c.status === "waiting") c.status = "pending";
          } else {
            c.status = "failed"; c.err = msg; job.lastError = msg;
            const n = (hardErrors.get(msg) || 0) + 1; hardErrors.set(msg, n);
            if (!retryable(err) && n >= 3 && !job.cells.some(x => x.status === "done")) { job.fatal = msg; ctl.abort(); }
          }
        }
        update();
      }
    }
    const done = Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, 3)) }, worker)).then(() => {
      const k = counts(job);
      job.status = job.fatal ? "error" : ctl.signal.aborted ? "cancelled" : k.pending || k.waiting ? (limitReached() ? "limit" : "cancelled") : k.failed ? "partial" : "done";
      job.finishedAt = Date.now();
      if (job.status === "done") forget(owner); else save(job, owner);
      onUpdate(job);
      return job;
    });
    return { cancel: () => ctl.abort(), done, get running(){ return !ctl.signal.aborted; } };
  }
  function retryFailed(job){ job.cells.forEach(c => { if (c.status === "failed") { c.status = "pending"; c.tries = 0; } }); return job; }

  global.TriplemMarketingArea = Object.freeze({ create: createArea, leaflet, describe });
  global.TriplemMarketingDiscovery = Object.freeze({ newJob, run, counts, load, save, forget, retryFailed, planCells, validArea,
    _test: { bboxOf, inside, areaKm2, cellTouches, splitCell, shapeForServer, retryable, metres } });
})(window);
