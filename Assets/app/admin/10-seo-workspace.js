/* Triplem VIP · Admin > SEO & growth (2026-12-01) - Main Admin only.
 *
 *   Pages      checks every page in the live sitemap (title and description length, one H1,
 *              canonical, language versions, structured data, Microsoft Store link, words)
 *   Store      the Microsoft Store link with campaign IDs (cid) for each channel, so Partner
 *              Center shows which channel brought each install
 *   Keywords   which search terms each page is written for
 *   Library    ready-to-use ad and post drafts (Google / Microsoft Ads, Facebook, TikTok, WhatsApp).
 *              Nothing is published and no money is spent from here: copy a draft into the ad
 *              tool yourself when you decide to run it.
 * Everything here reads the public website only; it changes nothing.
 */
(function initTriplemSeoWorkspace(global){
  "use strict";

  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const STORE = "https://apps.microsoft.com/detail/9MV028GH5NPX";
  const STORE_ID = "9MV028GH5NPX";

  // ---- keyword map (each page has one main term; no two pages compete for it) ----
  const KEYWORDS = [
    ["/", "accounting software UAE", "finance software Pakistan, accounting ERP, multi-currency accounting app"],
    ["/seo/accounting-software.html", "online accounting software", "small business accounting software, cloud bookkeeping"],
    ["/seo/vat-accounting.html", "VAT accounting software", "UAE VAT records, input and output VAT, VAT return review"],
    ["/seo/inventory-management.html", "inventory management software", "stock control app, retail inventory, wholesale stock"],
    ["/seo/expense-tracking.html", "expense tracking app", "business expense tracker, petty cash, wallets"],
    ["/seo/loan-management.html", "loan and credit tracking", "customer credit (udhaar), money lent and borrowed"],
    ["/seo/installment-plans.html", "installment plan software", "instalment sales, payment plans, EMI tracking"],
    ["/seo/multi-currency-accounting.html", "multi-currency accounting", "AED PKR USD accounting, foreign currency wallets"],
    ["/seo/windows-desktop-app.html", "accounting app for Windows", "Microsoft Store accounting app, Windows 11 finance app"],
    ["/seo/excel-to-triplem-vip.html", "move from Excel to accounting software", "replace spreadsheets, import from Excel"],
    ["/regions/dubai.html", "accounting software Dubai", "Dubai VAT software, free zone accounting Dubai"],
    ["/regions/abu-dhabi.html", "accounting software Abu Dhabi", "contractor accounting Abu Dhabi, ADGM bookkeeping"],
    ["/regions/sharjah.html", "accounting software Sharjah", "inventory software Sharjah, SME accounting Sharjah"],
    ["/regions/islamabad.html", "accounting software Islamabad", "services tax records Islamabad, IT company accounting"],
    ["/regions/karachi.html", "accounting software Karachi", "inventory software Karachi, wholesale accounting Karachi"],
    ["/regions/lahore.html", "accounting software Lahore", "retail accounting Lahore, PRA records, Urdu accounting app"],
    ["/regions/peshawar.html", "accounting software Peshawar", "wholesale accounting Peshawar, credit tracking KPK"]
  ];

  // ---- ad and post drafts (limits: search headlines 30, descriptions 90 characters) ----
  const LIBRARY = {
    search: {
      label: "Google / Microsoft Ads (search)",
      note: "Responsive search ads: up to 15 headlines (30 characters) and 4 descriptions (90 characters). Send clicks to the city page or the Windows app page.",
      groups: [
        { name: "UAE · accounting", url: "/regions/dubai.html",
          headlines: ["Accounting Software in Dubai", "AED & Multi-Currency Books", "Keep 5% VAT Records Ready", "Stock, Sales and Invoices", "Give Your Accountant Access", "Web App and Windows App", "Arabic and English", "Try Triplem VIP Today"],
          descriptions: ["Wallets in AED, USD and EUR, VAT per invoice and statements ready for your accountant.", "Inventory, invoices, customer credit and team access in one private workspace."] },
        { name: "Pakistan · accounting", url: "/regions/karachi.html",
          headlines: ["Accounting Software Pakistan", "Stock, Sales and Udhaar", "PKR and USD Wallets", "Use It in Urdu or English", "Limit Staff to Their Wallets", "Web App and Windows App", "Sales Tax Records Kept Clean", "Try Triplem VIP Today"],
          descriptions: ["Track stock, credit sales and payments in PKR and USD, with Urdu and English screens.", "Give each cashier or family member only the wallets and sections they need."] },
        { name: "Windows app", url: "/seo/windows-desktop-app.html",
          headlines: ["Accounting App for Windows", "Get It on Microsoft Store", "Windows 10 and 11", "Same Data on Web and PC", "Books, Stock and Wallets"],
          descriptions: ["Install Triplem VIP from the Microsoft Store and open the same account on any PC.", "Expenses, inventory, loans and accounting in an official Windows app."] }
      ]
    },
    social: {
      label: "Facebook and Instagram posts",
      note: "Organic posts or ad text. Use a real screenshot of the app; do not promise tax filing or compliance.",
      posts: [
        "Still keeping your shop's stock and udhaar in a notebook? Triplem VIP keeps stock, credit sales and payments in one place, in Urdu or English. Try it free at triplem.vip",
        "Dubai business owners: keep AED, USD and EUR wallets side by side, with VAT recorded on every invoice. Triplem VIP on the web and on Windows. triplem.vip",
        "Your accountant needs access, but not to everything. In Triplem VIP you choose exactly which sections and wallets each team member can see. triplem.vip",
        "New: Triplem VIP is on the Microsoft Store. Install it on Windows 10 or 11 and open the same account as on the web. Search \"Triplem VIP\" in the Store."
      ]
    },
    tiktok: {
      label: "TikTok captions and video ideas",
      note: "15-30 second screen recordings with a voice-over work best. Show one task per video.",
      posts: [
        "Stock in, sale out, profit shown - 20 seconds in Triplem VIP #accounting #smallbusiness #dubai",
        "How I stopped losing track of udhaar in my shop #karachi #lahore #business",
        "One cash box, one bank, one card - three wallets, one view #finance #uae",
        "From Excel to real books in 5 minutes #excel #accounting"
      ]
    },
    whatsapp: {
      label: "WhatsApp messages (to existing contacts only)",
      note: "Send only to people who know you or asked for information. Marketing > Campaigns keeps unsubscribed numbers out.",
      posts: [
        "Assalam o Alaikum! Triplem VIP is now on the Microsoft Store for Windows. It keeps stock, sales, credit and wallets in one place. Free to try: triplem.vip",
        "Hello! You asked about accounting software for your business in the UAE. Triplem VIP keeps AED wallets, VAT records and stock together. Have a look: triplem.vip"
      ]
    }
  };

  const CHANNELS = [["website", "Website buttons"], ["facebook", "Facebook"], ["instagram", "Instagram"], ["tiktok", "TikTok"], ["whatsapp", "WhatsApp"], ["email", "Email campaigns"], ["google-ads", "Google Ads"], ["microsoft-ads", "Microsoft Ads"], ["qr-print", "Printed QR code"]];
  const storeLink = (cid, gl) => `${STORE}?hl=en-us&gl=${gl || "AE"}${cid ? `&cid=${encodeURIComponent(cid)}` : ""}`;

  // ---- page checks -----------------------------------------------------------------------------
  async function checkPage(url){
    const r = await fetch(url, { cache: "no-store", credentials: "omit" });
    const html = r.ok ? await r.text() : "";
    const doc = new DOMParser().parseFromString(html, "text/html");
    const title = doc.querySelector("title")?.textContent?.trim() || "";
    const desc = doc.querySelector('meta[name="description"]')?.getAttribute("content") || "";
    const words = (doc.body?.textContent || "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean).length;
    const ld = [...doc.querySelectorAll('script[type="application/ld+json"]')];
    let ldOk = ld.length > 0;
    ld.forEach(s => { try { JSON.parse(s.textContent); } catch (_) { ldOk = false; } });
    const issues = [];
    if (!r.ok) issues.push(`HTTP ${r.status}`);
    if (title.length < 30 || title.length > 60) issues.push(`title ${title.length} characters`);
    if (desc.length < 120 || desc.length > 160) issues.push(`description ${desc.length} characters`);
    if (doc.querySelectorAll("h1").length !== 1) issues.push(`${doc.querySelectorAll("h1").length} H1 headings`);
    if (!doc.querySelector('link[rel="canonical"]')) issues.push("no canonical link");
    if (!ldOk) issues.push("structured data missing or invalid");
    // language versions matter where a page exists in several languages (the regional pages)
    if (/^\/regions\//.test(url) && !doc.querySelector('link[rel="alternate"][hreflang]')) issues.push("no language versions");
    if (words < 300) issues.push(`only ${words} words`);
    return { url, title, desc: desc.length, words, store: html.includes(STORE_ID), issues };
  }

  async function open(){
    const DP = global.TriplemDetailPanels; if (!DP?.custom?.open) return;
    const st = { pages: null, busy: false, done: 0, total: 0, filter: "all", cid: "facebook", gl: "AE", custom: "", lib: "search" };
    const R = () => DP.custom.render({ keepScroll: true, force: true });
    async function run(){
      if (st.busy) return;
      st.busy = true; st.pages = []; st.done = 0; R();
      try {
        const xml = await (await fetch("/sitemap.xml", { cache: "no-store" })).text();
        const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => new URL(m[1]).pathname);
        st.total = urls.length;
        const queue = urls.slice();
        const worker = async () => { while (queue.length) { const u = queue.shift(); try { st.pages.push(await checkPage(u)); } catch (e) { st.pages.push({ url: u, title: "", issues: ["could not be read"], words: 0 }); } st.done++; if (st.done % 4 === 0) R(); } };
        await Promise.all([worker(), worker(), worker()]);
        st.pages.sort((a, b) => b.issues.length - a.issues.length || a.url.localeCompare(b.url));
      } catch (e) { DP.toast(`The sitemap could not be read: ${e.message || e}`, false); }
      st.busy = false; R();
    }
    const copyBtn = (text, label = "Copy") => `<button type="button" class="aum-btn" data-dp-act="seo-copy" data-text="${esc(text)}"><i class="fa-regular fa-copy" aria-hidden="true"></i> ${esc(label)}</button>`;
    function pagesHtml(){
      const p = st.pages || [];
      const bad = p.filter(x => x.issues.length);
      const shown = st.filter === "issues" ? bad : st.filter === "store" ? p.filter(x => !x.store) : p;
      return `<section class="aum-section"><h3>Page check</h3>
          <p class="aum-muted">Reads every page in the published sitemap and checks what search engines and AI assistants read first. It changes nothing on the website.</p>
          <div class="tm-seo-bar"><button type="button" class="aum-btn is-primary" data-dp-act="seo-run"${st.busy ? " disabled" : ""}><i class="fa-solid fa-magnifying-glass-chart" aria-hidden="true"></i> ${st.busy ? `Checking ${st.done} of ${st.total || "…"}` : st.pages ? "Check again" : "Check all pages"}</button>
          ${st.pages && !st.busy ? `<span class="aum-pill ${bad.length ? "is-warn" : "is-ok"}">${bad.length ? `${bad.length} page${bad.length === 1 ? "" : "s"} to improve` : "All pages pass"}</span><span class="aum-pill">${p.length} pages</span><span class="aum-pill">${p.filter(x => x.store).length} pages link to the Microsoft Store</span>` : ""}</div>
          ${st.pages && !st.busy ? `<div class="aum-seg is-wrap" role="group" aria-label="Show">${[["all", "All"], ["issues", "To improve"], ["store", "No Store link"]].map(([v, l]) => `<button type="button" class="${st.filter === v ? "is-on" : ""}" data-dp-act="seo-filter" data-v="${v}">${l}</button>`).join("")}</div>
          <ul class="tm-seo-list">${shown.map(x => `<li><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.url)}</a><small>${esc(x.title || "-")} · ${x.words} words${x.store ? " · Store link" : ""}</small>${x.issues.length ? `<span class="tm-seo-issues">${x.issues.map(i => `<em>${esc(i)}</em>`).join("")}</span>` : `<span class="tm-seo-ok"><i class="fa-solid fa-check" aria-hidden="true"></i> OK</span>`}</li>`).join("") || `<li class="aum-muted">Nothing here.</li>`}</ul>` : ""}
        </section>`;
    }
    function storeHtml(){
      const cid = st.cid === "custom" ? st.custom.trim().replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40) : st.cid;
      const link = storeLink(cid, st.gl);
      return `<section class="aum-section"><h3>Microsoft Store links with campaign IDs</h3>
          <p class="aum-muted">Use a different link in each channel. Partner Center (Apps and games > Triplem VIP > Acquisitions) then shows the page views and installs that came from each campaign ID.</p>
          <div class="tm-seo-grid">
            <label>Channel<select class="aum-input" data-seo="cid">${CHANNELS.map(([v, l]) => `<option value="${v}"${st.cid === v ? " selected" : ""}>${l}</option>`).join("")}<option value="custom"${st.cid === "custom" ? " selected" : ""}>Own campaign ID…</option></select></label>
            <label>Store region<select class="aum-input" data-seo="gl"><option value="AE"${st.gl === "AE" ? " selected" : ""}>United Arab Emirates</option><option value="PK"${st.gl === "PK" ? " selected" : ""}>Pakistan</option><option value="SA"${st.gl === "SA" ? " selected" : ""}>Saudi Arabia</option><option value="US"${st.gl === "US" ? " selected" : ""}>United States</option></select></label>
            ${st.cid === "custom" ? `<label>Campaign ID<input class="aum-input" data-seo="custom" value="${esc(st.custom)}" maxlength="40" placeholder="e.g. ramadan-2027"></label>` : ""}
          </div>
          <div class="tm-seo-link"><code>${esc(link)}</code>${copyBtn(link, "Copy link")}</div>
          <p class="aum-muted">Product ID: <b>${STORE_ID}</b> · <a href="${esc(storeLink("", st.gl))}" target="_blank" rel="noopener">Open the Store page</a></p>
        </section>`;
    }
    function keywordsHtml(){
      return `<section class="aum-section"><h3>Keyword map</h3>
          <p class="aum-muted">One main search term per page, so pages do not compete with each other. Use the same terms in ads that point to that page.</p>
          <ul class="tm-seo-list">${KEYWORDS.map(([u, main, more]) => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(u)}</a><b>${esc(main)}</b><small>${esc(more)}</small></li>`).join("")}</ul></section>`;
    }
    function libraryHtml(){
      const L = LIBRARY[st.lib];
      const tabs = Object.entries(LIBRARY).map(([k, v]) => `<button type="button" class="${st.lib === k ? "is-on" : ""}" data-dp-act="seo-lib" data-v="${k}">${esc(v.label)}</button>`).join("");
      const body = L.groups
        ? L.groups.map(g => `<div class="tm-seo-ad"><h4>${esc(g.name)} <small>→ ${esc(g.url)}</small></h4>
            <ol>${g.headlines.map(h => `<li>${esc(h)} <small>${h.length}/30</small></li>`).join("")}</ol>
            <ol>${g.descriptions.map(d => `<li>${esc(d)} <small>${d.length}/90</small></li>`).join("")}</ol>
            ${copyBtn([...g.headlines, "", ...g.descriptions].join("\n"), "Copy all")}</div>`).join("")
        : `<ul class="tm-seo-posts">${L.posts.map(p => `<li><p>${esc(p)}</p>${copyBtn(p)}</li>`).join("")}</ul>`;
      return `<div class="aum-note is-warn"><i class="fa-solid fa-hand" aria-hidden="true"></i><div>Drafts only. Nothing here is published and no money is spent. Check each text, then paste it into the ad tool yourself when you decide to run it.</div></div>
        <section class="aum-section"><div class="aum-seg is-wrap" role="tablist">${tabs}</div><p class="aum-muted">${esc(L.note)}</p>${body}</section>`;
    }
    DP.custom.open({
      icon: "admin", tab: "pages",
      tabs: [["pages", "Pages", "fa-solid fa-magnifying-glass-chart"], ["store", "Microsoft Store", "fa-brands fa-windows"], ["keywords", "Keywords", "fa-solid fa-key"], ["library", "Ads & posts", "fa-solid fa-pen-nib"]],
      head: () => ({ title: "SEO & growth", sub: "Search pages, Microsoft Store campaigns and ad drafts", avatar: '<i class="fa-solid fa-magnifying-glass-chart" aria-hidden="true"></i>', pills: [`<span class="aum-pill is-info">Main Admin</span>`] }),
      render: tab => tab === "store" ? storeHtml() : tab === "keywords" ? keywordsHtml() : tab === "library" ? libraryHtml() : pagesHtml(),
      onChange: e => { const k = e.target.dataset?.seo; if (!k) return; st[k] = e.target.value; R(); },
      onInput: e => { if (e.target.dataset?.seo === "custom") { st.custom = e.target.value; const c = document.querySelector(".tm-seo-link code"); if (c) c.textContent = storeLink(st.custom.trim().replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40), st.gl); const b = document.querySelector('.tm-seo-link [data-dp-act="seo-copy"]'); if (b && c) b.dataset.text = c.textContent; } },
      actions: {
        "seo-run": () => run(),
        "seo-filter": b => { st.filter = b.dataset.v; R(); },
        "seo-lib": b => { st.lib = b.dataset.v; R(); },
        "seo-copy": async b => { try { await navigator.clipboard.writeText(b.dataset.text || ""); DP.toast("Copied."); } catch (_) { DP.toast("Copy did not work in this browser. Select the text instead.", false); } }
      }
    });
  }

  global.TriplemSeoWorkspace = Object.freeze({ open, KEYWORDS, LIBRARY, storeLink, checkPage });
})(window);
