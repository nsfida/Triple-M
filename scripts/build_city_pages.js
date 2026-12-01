#!/usr/bin/env node
/* Builds the city guides in regions/ (HTML + Markdown) from the data below, using the existing
 * regions/uae.html page as the visual template (same head, styles, navigation and footer).
 *
 *   node scripts/build_city_pages.js          write the pages
 *   node scripts/build_city_pages.js --check  exit 1 if a page is missing or out of date
 *
 * Each city has its own business setting, tax points, uses and questions. Tax facts were checked
 * against official and professional sources on 2026-12-01 (see REVIEWED and each page's links);
 * they must be re-checked whenever the pages are edited.
 */
"use strict";
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const REVIEWED = "2026-12-01";
const SITE = "https://triplem.vip";
const STORE_AE = "https://apps.microsoft.com/detail/9MV028GH5NPX?hl=en-us&gl=AE&ocid=pdpshare";
const STORE_PK = "https://apps.microsoft.com/detail/9MV028GH5NPX?hl=en-us&gl=PK&ocid=pdpshare";

const UAE_TAX = [
  ["VAT", "The standard VAT rate is 5%, administered by the Federal Tax Authority (FTA). Keep input and output VAT on each invoice so returns can be reviewed before filing."],
  ["Corporate tax", "For financial years starting on or after 1 June 2023, taxable income up to AED 375,000 is taxed at 0% and income above it at 9%. Qualifying free zone persons may have 0% on qualifying income."],
  ["E-invoicing", "The Ministry of Finance is introducing mandatory e-invoicing through Accredited Service Providers: a pilot from 1 July 2026, businesses with revenue of AED 50 million or more from 1 January 2027, the rest from 1 July 2027 and government entities from 1 October 2027."]
];
const UAE_LINKS = [["https://tax.gov.ae/en/", "UAE Federal Tax Authority"], ["https://mof.gov.ae/en/", "UAE Ministry of Finance"]];
const UAE_BOUNDARY = "Triplem VIP is not an Accredited Service Provider for UAE e-invoicing and does not file VAT or corporate tax returns. It keeps the records, VAT analysis and statements your accountant or service provider works from.";
const PK_TAX = (svc) => [
  ["Sales tax on goods", "The Federal Board of Revenue (FBR) charges sales tax on the supply and import of goods at a standard rate of 18%, with exemptions and reduced rates for listed items."],
  ["Sales tax on services", svc],
  ["Tier-1 retailers", "Large (Tier-1) retailers must connect every point of sale to the FBR's computerised system for real-time reporting of sales, through FBR-licensed integration."]
];
const PK_BOUNDARY = "Triplem VIP is not an FBR-licensed POS integrator and does not file sales tax or income tax returns. It keeps the sales, purchase, stock and payment records that you, your accountant or your licensed POS provider work from.";

const CITIES = [
  {
    slug: "dubai", city: "Dubai", country: "United Arab Emirates", countryPage: "uae", cc: "AE", lang: "en-AE", currency: "AED", store: STORE_AE,
    title: "Accounting Software in Dubai: VAT & AED | Triplem VIP",
    description: "Run a Dubai business on Triplem VIP: AED and multi-currency wallets, 5% VAT records, corporate tax-ready books, stock and team access, on web or Windows.",
    h1: "Accounting and finance software for businesses in Dubai",
    tagline: "For Dubai trading companies, agencies, shops and service firms that work in AED and other currencies every day and need VAT-ready, well-organised books.",
    setting: [
      ["Trading and re-export", "Many Dubai companies buy in USD, EUR or INR and sell in AED. Each wallet in Triplem VIP keeps its own currency, so purchases, landed costs and sales stay comparable without manual conversions in spreadsheets."],
      ["Mainland and free zone licences", "Mainland licences are issued by the Department of Economy and Tourism (DET); free zones such as DMCC, JAFZA, Dubai South and DIFC have their own authorities. Keep one company per account, or separate wallets per entity, so each licence has clean records."],
      ["Fast-moving retail and services", "Shops, salons, restaurants and contractors in Dubai handle many small receipts. Record spending and money received as it happens, attach receipts, and close each month with a review instead of a rebuild."]
    ],
    fits: [
      ["AED, USD, EUR and INR wallets", "Separate wallets per bank, card or cash box, each in its own currency, with transfers between them."],
      ["VAT analysis", "Input and output VAT per document in Accounting ERP, ready for review before the return."],
      ["Inventory and invoices", "Stock, purchases and sales invoices for trading and retail."],
      ["Team access", "Give an accountant or cashier exactly the sections and wallets they need, with a history of changes."]
    ],
    faq: [
      ["Does Triplem VIP work for a Dubai free zone company?", "Yes. The app keeps the records the same way for mainland and free zone companies. Whether income qualifies for the 0% free zone rate is a tax decision for you and your adviser; Triplem VIP keeps the transactions organised so that review is possible."],
      ["Can I keep AED and USD accounts side by side?", "Yes. Create a wallet for each account in its own currency. Reports show each currency clearly instead of mixing them."],
      ["Will Triplem VIP send my e-invoices to the FTA?", "No. Under the UAE e-invoicing system, invoices are exchanged through Accredited Service Providers. Triplem VIP is not one; it keeps the invoice and VAT records you or your provider use."]
    ],
    start: [["Create one wallet per account", "Add each bank account, company card and cash box as a wallet in AED, USD or EUR, with its opening balance."], ["Set VAT on documents", "In Accounting ERP, record VAT on each sales and purchase document so the quarter's figures build up as you go."], ["Invite your accountant", "Add your accountant as a team member with the Accountant template, limited to the wallets they need to see."]],
    tax: UAE_TAX, links: UAE_LINKS, boundary: UAE_BOUNDARY
  },
  {
    slug: "abu-dhabi", city: "Abu Dhabi", country: "United Arab Emirates", countryPage: "uae", cc: "AE", lang: "en-AE", currency: "AED", store: STORE_AE,
    title: "Accounting Software in Abu Dhabi | AED & VAT | Triplem VIP",
    description: "Triplem VIP for Abu Dhabi businesses: AED books, 5% VAT records, corporate tax-ready statements, project costs and supplier payments, on web and Windows.",
    h1: "Accounting and finance software for businesses in Abu Dhabi",
    tagline: "For Abu Dhabi contractors, suppliers, consultancies and family businesses that need clear project costs, supplier payments and statements in AED.",
    setting: [
      ["Contracts and suppliers", "Many Abu Dhabi firms supply larger organisations on contract terms. Track what each customer owes and what you owe each supplier, with due dates, so payment follow-ups are based on real balances."],
      ["Licensing and free zones", "Mainland licences are issued by the Abu Dhabi Department of Economic Development (ADDED); ADGM, KEZAD and Masdar City operate as free zones with their own rules. Keep each entity's records separate from the start."],
      ["Project and asset-heavy work", "Contracting, energy services and logistics companies carry vehicles, tools and equipment. Record assets and depreciation next to the day-to-day spending they support."]
    ],
    fits: [
      ["Receivables and payables", "Customer and supplier balances with due dates and payment history."],
      ["Assets and depreciation", "Vehicles, equipment and their depreciation, linked to the books."],
      ["Financial statements", "Profit and loss and balance sheet from double-entry books for corporate tax review."],
      ["Audit trail", "Every change is recorded, so an auditor or adviser can follow what happened and when."]
    ],
    faq: [
      ["Is Triplem VIP suitable for an Abu Dhabi contracting company?", "It suits small and medium contractors that need receivables, payables, assets and project spending in one place. Very large projects with complex cost accounting may also need specialised tools."],
      ["Can my accountant work in the same account?", "Yes. Add them as a team member and give them only the sections and wallets they need. You can change or remove that access at any time."],
      ["Does Triplem VIP calculate my corporate tax?", "No. It produces the statements and records your corporate tax return is based on. The return itself is prepared with your adviser and filed with the Federal Tax Authority."]
    ],
    start: [["Enter customers and suppliers", "Add the companies you invoice and the suppliers you pay, with their open balances and due dates."], ["Register vehicles and equipment", "Record your assets with purchase value and depreciation so the balance sheet reflects them."], ["Close the first month", "At month end, review receivables, payables and wallet balances, and keep the statements for your adviser."]],
    tax: UAE_TAX, links: UAE_LINKS, boundary: UAE_BOUNDARY
  },
  {
    slug: "sharjah", city: "Sharjah", country: "United Arab Emirates", countryPage: "uae", cc: "AE", lang: "en-AE", currency: "AED", store: STORE_AE,
    title: "Accounting Software in Sharjah | AED & VAT | Triplem VIP",
    description: "Triplem VIP for Sharjah businesses: stock and production records, AED wallets, 5% VAT records and corporate tax-ready books for SMEs, on web and Windows.",
    h1: "Accounting and finance software for businesses in Sharjah",
    tagline: "For Sharjah manufacturers, workshops, wholesalers and small companies that need stock, production costs and VAT records kept in one place.",
    setting: [
      ["Industrial areas and workshops", "Sharjah's industrial areas host many workshops, small factories and wholesalers. Stock moves in and out daily, so purchases, stock levels and sales need to agree with each other."],
      ["Free zones and licences", "Mainland licences are issued by the Sharjah Economic Development Department (SEDD); SAIF Zone, Hamriyah Free Zone and Sharjah Media City (Shams) license free zone companies. Keep each entity's books separate."],
      ["Cost-conscious SMEs", "Many Sharjah companies are owner-run. A clear view of cash, stock and what customers owe matters more than complex modules, and the books still need to be ready for VAT and corporate tax."]
    ],
    fits: [
      ["Inventory", "Stock, purchases and sales with quantities and values."],
      ["Expenses and wallets", "Daily spending and money received per cash box, bank or card in AED."],
      ["VAT analysis", "Input and output VAT kept per document for review."],
      ["Windows app", "Install from the Microsoft Store for a desktop app on office computers."]
    ],
    faq: [
      ["Can a small Sharjah workshop use Triplem VIP without an accountant?", "Yes for daily records: wallets, spending, stock and sales are simple to keep. For VAT returns and corporate tax, a qualified accountant should still review the figures."],
      ["Does Triplem VIP handle Arabic?", "Yes. The app has an Arabic interface, and a UAE guide is available in Arabic."],
      ["Can I move from Excel?", "Yes. The Excel guide explains how to bring existing lists of customers, stock and balances into Triplem VIP."],
      ["Can Triplem VIP track production costs in a small factory?", "Partly. Record raw material purchases, stock levels and the sale of finished goods in Inventory, and production overheads as expenses. There is no bill-of-materials or job-costing module, so detailed manufacturing cost sheets still need a separate tool."]
    ],
    start: [["Load your stock list", "Import or enter items with quantities and purchase costs, so sales show the margin from the first day."], ["Separate the cash box", "Keep the workshop's cash box as its own AED wallet and record daily takings and spending."], ["Review VAT each quarter", "Check input and output VAT per document before your accountant prepares the return."]],
    tax: UAE_TAX, links: UAE_LINKS, boundary: UAE_BOUNDARY
  },
  {
    slug: "islamabad", city: "Islamabad", country: "Pakistan", countryPage: "pakistan", cc: "PK", lang: "en-PK", currency: "PKR", store: STORE_PK,
    title: "Accounting Software in Islamabad | PKR & Tax | Triplem VIP",
    description: "Triplem VIP for Islamabad businesses: PKR and USD wallets, sales tax records, services and project accounts, team access and Urdu, on web and Windows.",
    h1: "Accounting and finance software for businesses in Islamabad",
    tagline: "For Islamabad consultancies, IT and software companies, NGOs' suppliers and service firms that bill in PKR and USD and need clean, reviewable books.",
    setting: [
      ["Services, IT and consulting", "Many Islamabad businesses sell services, often to clients abroad. Keep PKR and USD receipts in separate wallets so foreign income, conversions and local costs stay clear."],
      ["Federal capital rules", "Sales tax on services provided in the Islamabad Capital Territory is administered by the FBR, not a provincial authority. Record which services are taxable and keep invoices complete."],
      ["Projects and contracts", "Project-based firms need to see what each client has paid and still owes, and which costs belong to which contract."]
    ],
    fits: [
      ["PKR and USD wallets", "Each bank account or payment service in its own currency."],
      ["Receivables", "Client balances, payments and due dates."],
      ["Accounting ERP", "Double-entry books, journals and financial statements."],
      ["Urdu and English", "Use the app in Urdu or English; a Pakistan guide is available in Urdu."]
    ],
    faq: [
      ["Which authority collects sales tax on services in Islamabad?", "Services in the Islamabad Capital Territory fall under the FBR. Check the current rate and any reduced rate for your service on the FBR website before invoicing."],
      ["Can I record income received in USD?", "Yes. Use a USD wallet for the foreign account and record the transfer to your PKR account when the money is converted."],
      ["Does Triplem VIP file my returns with the FBR?", "No. It keeps the records your returns are prepared from; filing is done through the FBR's own systems by you or your tax adviser."]
    ],
    start: [["Separate PKR and USD", "Create a USD wallet for foreign receipts and PKR wallets for local banks, and record conversions as transfers."], ["Record each client contract", "Add each client with the agreed fee and payment dates, so receivables show what is still due."], ["Mark taxable services", "Keep a note on invoices for services taxed in the Islamabad Capital Territory, ready for your tax adviser."]],
    tax: PK_TAX("Services provided in the Islamabad Capital Territory are taxed under the Islamabad Capital Territory (Tax on Services) Ordinance, administered by the FBR, at a general rate of 15%; some services have reduced rates."),
    links: [["https://fbr.gov.pk/", "Federal Board of Revenue (FBR)"]], boundary: PK_BOUNDARY
  },
  {
    slug: "karachi", city: "Karachi", country: "Pakistan", countryPage: "pakistan", cc: "PK", lang: "en-PK", currency: "PKR", store: STORE_PK,
    title: "Accounting Software in Karachi | PKR & Stock | Triplem VIP",
    description: "Triplem VIP for Karachi traders and retailers: PKR and USD wallets, stock and sales, sales tax records, customer credit and team access, on web and Windows.",
    h1: "Accounting and finance software for businesses in Karachi",
    tagline: "For Karachi importers, wholesalers, retailers and distributors that move a lot of stock, give customers credit and pay in PKR and USD.",
    setting: [
      ["Imports and wholesale", "Karachi is Pakistan's main port city. Importers pay suppliers in USD and sell in PKR, so each purchase needs its currency, its costs and its stock movement recorded together."],
      ["Retail and credit sales", "Wholesalers and shops often sell on credit (udhaar). Customer balances, instalments and reminders must be exact, or cash flow suffers."],
      ["Sindh services and federal goods", "Goods are taxed federally by the FBR; services provided in Sindh are taxed by the Sindh Revenue Board (SRB). Businesses doing both need records that separate them."]
    ],
    fits: [
      ["Inventory and invoices", "Stock, purchases and sales with quantities and values."],
      ["Loans and installments", "Customer credit, instalment plans and what is still due."],
      ["PKR and USD wallets", "Supplier payments abroad and local sales in their own currencies."],
      ["Team access", "Cashiers and sales staff see only the wallets and sections you choose."]
    ],
    faq: [
      ["Can Triplem VIP track customer credit (udhaar)?", "Yes. Use Loans or Installments to record what each customer owes, payments received and what is still due."],
      ["Is Triplem VIP an FBR POS system?", "No. Tier-1 retailers must connect their points of sale through FBR-licensed integration. Triplem VIP keeps your sales, stock and payment records alongside that system."],
      ["Who collects sales tax on services in Karachi?", "The Sindh Revenue Board (SRB). Goods are taxed by the FBR."]
    ],
    start: [["Enter stock and suppliers", "Add your items, importers and local suppliers, with purchase costs in USD or PKR."], ["Move udhaar out of the notebook", "Record each customer's credit balance as a loan or instalment plan, then every payment as it arrives."], ["Limit counter staff", "Give cashiers the Cashier template with only the counter wallet, so they record sales without seeing the rest."]],
    tax: PK_TAX("Services provided in Sindh are taxed by the Sindh Revenue Board (SRB) under the Sindh Sales Tax on Services Act, 2011, at a standard rate of 15%; some services have reduced rates."),
    links: [["https://fbr.gov.pk/", "Federal Board of Revenue (FBR)"], ["https://www.srb.gos.pk/", "Sindh Revenue Board (SRB)"]], boundary: PK_BOUNDARY
  },
  {
    slug: "lahore", city: "Lahore", country: "Pakistan", countryPage: "pakistan", cc: "PK", lang: "en-PK", currency: "PKR", store: STORE_PK,
    title: "Accounting Software in Lahore | PKR & Stock | Triplem VIP",
    description: "Triplem VIP for Lahore businesses: stock and sales, PKR wallets, Punjab services tax records, customer credit, team access and Urdu, on web and Windows.",
    h1: "Accounting and finance software for businesses in Lahore",
    tagline: "For Lahore retailers, textile and garment businesses, restaurants and service companies that need stock, sales and payments kept straight.",
    setting: [
      ["Retail, textiles and garments", "Lahore's markets and textile businesses carry many items, sizes and suppliers. Stock levels, purchase costs and sales must stay in step to know what actually earns money."],
      ["Restaurants and services", "Restaurants and service businesses in Punjab charge provincial sales tax on services, collected by the Punjab Revenue Authority (PRA). Daily takings and expenses need clean records."],
      ["Family-run businesses", "Many Lahore businesses are family-run, with several people handling cash. Separate wallets and limited team access keep each person's responsibilities clear."]
    ],
    fits: [
      ["Inventory", "Items, stock levels, purchases and sales."],
      ["Wallets and expenses", "Daily spending and takings per cash box, bank or card."],
      ["Team access", "Give each family member or employee only the wallets and sections they need."],
      ["Urdu interface", "Use the app in Urdu or English."]
    ],
    faq: [
      ["Who collects sales tax on services in Lahore?", "The Punjab Revenue Authority (PRA). Goods are taxed by the FBR."],
      ["Can several family members use one account?", "Yes. Add them as team members. Each can be limited to certain wallets or sections, and every change is recorded."],
      ["Can I use Triplem VIP in Urdu?", "Yes. The app has an Urdu interface, and a Pakistan guide is available in Urdu."]
    ],
    start: [["Organise items and variants", "Add items with sizes or colours as separate stock lines so you know which ones actually sell."], ["Record daily takings", "Close each day by recording takings and expenses per cash box, and transfer cash to the bank as it is deposited."], ["Assign family members", "Give each family member access to the wallets and sections they handle, and check the change history."]],
    tax: PK_TAX("Services provided in Punjab are taxed by the Punjab Revenue Authority (PRA) under the Punjab Sales Tax on Services Act, 2012, at a standard rate of 16%; some services have reduced rates."),
    links: [["https://fbr.gov.pk/", "Federal Board of Revenue (FBR)"], ["https://pra.punjab.gov.pk/", "Punjab Revenue Authority (PRA)"]], boundary: PK_BOUNDARY
  },
  {
    slug: "peshawar", city: "Peshawar", country: "Pakistan", countryPage: "pakistan", cc: "PK", lang: "en-PK", currency: "PKR", store: STORE_PK,
    title: "Accounting Software in Peshawar | PKR & Trade | Triplem VIP",
    description: "Triplem VIP for Peshawar traders: PKR wallets, stock and wholesale sales, customer credit, KPRA services tax records, team access and Urdu, on web and Windows.",
    h1: "Accounting and finance software for businesses in Peshawar",
    tagline: "For Peshawar traders, wholesalers, transporters and shops that work with credit, cash and stock across Khyber Pakhtunkhwa.",
    setting: [
      ["Trade and wholesale", "Peshawar is a long-standing trading centre for Khyber Pakhtunkhwa. Wholesale businesses move stock in bulk and often trade on credit, so balances per customer and supplier must be exact."],
      ["Cash-heavy operations", "Many transactions are in cash. Separate cash boxes and bank accounts as wallets, record each receipt and payment, and reconcile regularly."],
      ["Transport and services", "Transport and other services provided in Khyber Pakhtunkhwa are taxed by the Khyber Pakhtunkhwa Revenue Authority (KPRA); goods remain with the FBR."]
    ],
    fits: [
      ["Inventory and wholesale", "Bulk purchases, stock and sales with values."],
      ["Loans", "Money given and taken on credit, with repayments and balances."],
      ["Cash wallets", "Each cash box or bank account kept separately in PKR."],
      ["Urdu interface", "Use the app in Urdu or English."]
    ],
    faq: [
      ["Who collects sales tax on services in Peshawar?", "The Khyber Pakhtunkhwa Revenue Authority (KPRA). Goods are taxed by the FBR."],
      ["Can I track goods given on credit?", "Yes. Record credit sales and payments so you can see what each customer still owes."],
      ["Does Triplem VIP work on a Windows computer in the shop?", "Yes. Install the Triplem VIP app from the Microsoft Store, or use it in any modern browser."],
      ["Can a transport business record costs per trip?", "Yes, in a simple way. Keep a wallet for the transport business, record fuel, tolls, repairs and driver payments as expenses with the trip in the note, and record the freight received. Reports then show what each period earned after costs."]
    ],
    start: [["Record opening balances", "Enter what each customer owes you and what you owe each supplier on the day you start."], ["One wallet per cash box", "Create PKR wallets for each cash box and bank account, and reconcile them weekly."], ["Track bulk stock", "Add wholesale items with unit costs so each bulk sale shows its profit."]],
    tax: PK_TAX("Services provided in Khyber Pakhtunkhwa are taxed by the Khyber Pakhtunkhwa Revenue Authority (KPRA) under the Khyber Pakhtunkhwa Sales Tax on Services Act, 2022, at a standard rate of 15%; some services have reduced rates."),
    links: [["https://fbr.gov.pk/", "Federal Board of Revenue (FBR)"], ["https://kpra.kp.gov.pk/", "Khyber Pakhtunkhwa Revenue Authority (KPRA)"]], boundary: PK_BOUNDARY
  }
];

const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const ICONS = ["fa-solid fa-route", "fa-solid fa-building", "fa-solid fa-store"];
const FIT_ICONS = ["fa-solid fa-wallet", "fa-solid fa-scale-balanced", "fa-solid fa-boxes-stacked", "fa-solid fa-users-gear"];

function jsonLd(c){
  const url = `${SITE}/regions/${c.slug}.html`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebPage", "@id": `${url}#webpage`, url, name: c.title, description: c.description, dateModified: REVIEWED, inLanguage: c.lang,
        isPartOf: { "@id": `${SITE}/#website` }, publisher: { "@id": `${SITE}/#organization` }, breadcrumb: { "@id": `${url}#breadcrumb` },
        about: [{ "@id": `${SITE}/#software` }, { "@type": "City", name: c.city, containedInPlace: { "@type": "Country", name: c.country } }] },
      { "@type": "BreadcrumbList", "@id": `${url}#breadcrumb`, itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: `${SITE}/` },
        { "@type": "ListItem", position: 2, name: "Worldwide availability", item: `${SITE}/regions/` },
        { "@type": "ListItem", position: 3, name: c.country === "Pakistan" ? "Pakistan" : "UAE", item: `${SITE}/regions/${c.countryPage}.html` },
        { "@type": "ListItem", position: 4, name: c.city, item: url }] }
    ]
  };
}

function page(c, tpl){
  const url = `${SITE}/regions/${c.slug}.html`;
  const head = tpl.slice(0, tpl.indexOf("<title>"));
  const afterLd = tpl.slice(tpl.indexOf("</script>", tpl.indexOf("application/ld+json")) + "</script>".length, tpl.indexOf("<nav "));
  const footerEtc = tpl.slice(tpl.indexOf("<footer"));
  const t = esc(c.title), d = esc(c.description);
  const metas = `<title>${t}</title>
<meta name="description" content="${d}" />
<meta content="Nadeem Shahzad Fida" name="author"/><meta content="Triplem VIP" name="publisher"/><meta content="Triplem VIP" name="application-name"/>
<meta content="#2457d6" name="theme-color"/><meta content="index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1" name="robots"/>
<link href="${url}" rel="canonical"/><link href="${url}" hreflang="${c.lang}" rel="alternate"/><link href="${url}" hreflang="x-default" rel="alternate"/><link href="${SITE}/regions/${c.slug}.md" rel="alternate" type="text/markdown"/><link href="${SITE}/regions/llms.txt" rel="describedby"/>
<link href="/Assets/logo/logo.png" rel="icon" type="image/png"/><link rel="manifest" href="/site.webmanifest" />
<link href="https://fonts.googleapis.com" rel="preconnect"/><link crossorigin="" href="https://fonts.gstatic.com" rel="preconnect"/><link crossorigin="anonymous" href="https://cdnjs.cloudflare.com" rel="preconnect"/>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&amp;family=Playfair+Display:ital,wght@0,700;0,800;1,600&amp;display=swap" rel="stylesheet"/>
<link href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css" rel="stylesheet"/>
<meta content="article" property="og:type"/><meta content="${c.lang.replace("-", "_")}" property="og:locale"/><meta content="Triplem VIP" property="og:site_name"/><meta property="og:title" content="${t}" /><meta property="og:description" content="${d}" /><meta content="${url}" property="og:url"/><meta content="${SITE}/Assets/logo/og-card.jpg" property="og:image"/><meta property="og:image:width" content="1200"/><meta property="og:image:height" content="630"/><meta property="og:image:type" content="image/jpeg"/><meta content="Triplem VIP in ${esc(c.city)}" property="og:image:alt"/>
<meta content="summary_large_image" name="twitter:card"/><meta name="twitter:title" content="${t}" /><meta name="twitter:description" content="${d}" /><meta content="${SITE}/Assets/logo/og-card.jpg" name="twitter:image"/>
<script type="application/ld+json">${JSON.stringify(jsonLd(c), null, 2)}</script>`;
  const nav = `<nav aria-label="Triplem VIP guide navigation" class="nav"><div class="nav-inner"><a aria-label="Triplem VIP home" class="nav-logo" href="/"><img alt="Triplem VIP logo" decoding="async" height="56" src="/Assets/logo/logo-seo-256.webp" width="56"/><span class="nav-logo-text">Triplem VIP</span></a><ul class="nav-links"><li><a href="#setting">${esc(c.city)}</a></li><li><a href="#tax">Tax points</a></li><li><a href="#fit">How it fits</a></li><li><a href="#windows">Windows app</a></li><li><a href="#faq">Questions</a></li></ul><button aria-controls="mobileNav" aria-expanded="false" aria-label="Open navigation" class="nav-toggle" id="navToggle" type="button"><span></span><span></span><span></span></button><a class="nav-back" href="/regions/${c.countryPage}.html"><i class="fa-solid fa-arrow-left"></i> ${c.country === "Pakistan" ? "Pakistan" : "UAE"}</a></div></nav>
<div aria-hidden="true" class="mobile-nav-panel" id="mobileNav"><a href="#setting">${esc(c.city)}</a><a href="#tax">Tax points</a><a href="#fit">How it fits</a><a href="#windows">Windows app</a><a href="#faq">Questions</a><a href="/regions/">All regions</a></div>`;
  const hero = `<header class="hero"><div class="hero-inner"><div aria-hidden="true" class="architecture-hero-mark"><div class="architecture-logo-shell"><img alt="" decoding="async" height="96" src="/Assets/logo/logo-seo-256.webp" width="96"/></div><span class="architecture-node n1"><i class="fa-solid fa-scale-balanced"></i></span><span class="architecture-node n2"><i class="fa-solid fa-book"></i></span><span class="architecture-node n3"><i class="fa-solid fa-chart-column"></i></span><span class="architecture-node n4"><i class="fa-solid fa-shield-halved"></i></span></div><div class="hero-content"><div class="hero-eyebrow"><i class="fa-solid fa-location-dot" style="font-size:.8em;color:#4ade80"></i>  Triplem VIP · ${esc(c.city)}, ${esc(c.country)}</div><h1 class="hero-name">${esc(c.h1)}</h1><p class="hero-tagline">${esc(c.tagline)}</p><div class="hero-pills"><span class="pill"><i class="fa-solid fa-coins"></i> ${c.currency} and multi-currency</span><span class="pill"><i class="fa-solid fa-book"></i> Accounting ERP</span><span class="pill"><i class="fa-brands fa-windows"></i> Web and Windows</span><span class="pill"><i class="fa-solid fa-shield-halved"></i> Private workspace</span></div><div class="hero-actions"><a class="hero-primary" href="/"><i class="fa-solid fa-user-plus"></i> Start with Triplem VIP</a><a class="hero-secondary" href="${esc(c.store)}" rel="noopener" target="_blank"><i class="fa-brands fa-windows"></i> Get it from Microsoft Store</a></div></div></div></header>`;
  const cards = (list, icons) => `<div class="erp-feature-grid">${list.map(([h, p], i) => `<article class="erp-feature-card fade-up"><i class="${icons[i % icons.length]}"></i><h3>${esc(h)}</h3><p>${esc(p)}</p></article>`).join("")}</div>`;
  const main = `<main>
<section class="section" id="setting"><div class="section-inner"><div class="section-label fade-up"><i class="fa-solid fa-location-dot"></i> ${esc(c.city)}</div><h2 class="section-title fade-up">What the books of a ${esc(c.city)} business have to handle</h2><p class="section-subtitle fade-up">The everyday finance work differs by city: the kind of trade, the licensing authority and the tax authority you deal with. This guide covers ${esc(c.city)} specifically.</p>${cards(c.setting, ICONS)}</div></section>
<section class="section section-alt" id="tax"><div class="section-inner"><div class="section-label fade-up"><i class="fa-solid fa-building-columns"></i> Tax points</div><h2 class="section-title fade-up">Tax points to keep in view in ${esc(c.city)}</h2><p class="section-subtitle fade-up">Checked on ${REVIEWED} against official and professional sources. Rates and deadlines change: confirm them with the authority or your adviser before you rely on them.</p>${cards(c.tax, ["fa-solid fa-receipt", "fa-solid fa-percent", "fa-solid fa-file-invoice"])}<div class="region-compliance-note fade-up">${esc(c.boundary)}</div><div class="seo-authority-links fade-up">${c.links.map(([u, l]) => `<a href="${esc(u)}" rel="noopener noreferrer" target="_blank"><i class="fa-solid fa-arrow-up-right-from-square"></i>${esc(l)}</a>`).join("")}</div></div></section>
<section class="section" id="fit"><div class="section-inner"><div class="section-label fade-up"><i class="fa-solid fa-puzzle-piece"></i> How it fits</div><h2 class="section-title fade-up">How Triplem VIP covers this work</h2><p class="section-subtitle fade-up">One private workspace for day-to-day finance and formal accounting, in ${c.currency} and other supported currencies (AED, SAR, PKR, USD, EUR and INR).</p>${cards(c.fits, FIT_ICONS)}</div></section>
<section class="section section-alt" id="start"><div class="section-inner"><div class="section-label fade-up"><i class="fa-solid fa-list-check"></i> First week</div><h2 class="section-title fade-up">Getting started: a first-week checklist for ${esc(c.city)}</h2>${cards(c.start, ["fa-solid fa-1", "fa-solid fa-2", "fa-solid fa-3"])}</div></section>
<section class="section" id="windows"><div class="section-inner"><div class="section-label fade-up"><i class="fa-brands fa-windows"></i> Windows app</div><h2 class="section-title fade-up">Use Triplem VIP on Windows computers in ${esc(c.city)}</h2><p class="section-subtitle fade-up">Install the official Triplem VIP app for Windows 10 and 11 from the Microsoft Store. It opens the same account, data and permissions as the website, and updates through the Store.</p><div class="seo-authority-links fade-up"><a href="${esc(c.store)}" rel="noopener" target="_blank"><i class="fa-brands fa-windows"></i>Get Triplem VIP from Microsoft Store</a><a href="/seo/windows-desktop-app.html"><i class="fa-solid fa-book-open"></i>Windows app guide</a></div></div></section>
<section class="section" id="faq"><div class="section-inner"><div class="section-label fade-up"><i class="fa-solid fa-circle-question"></i> Questions</div><h2 class="section-title fade-up">Questions from ${esc(c.city)} businesses</h2>${c.faq.map(([q, a]) => `<details class="fade-up region-faq"><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("")}</div></section>
<section class="section section-alt" id="next"><div class="section-inner"><div class="section-label fade-up"><i class="fa-solid fa-compass"></i> Continue</div><h2 class="section-title fade-up">More for businesses in ${esc(c.country)}</h2><div class="seo-authority-links fade-up"><a href="/regions/${c.countryPage}.html"><i class="fa-solid fa-earth-asia"></i>${c.country === "Pakistan" ? "Pakistan" : "UAE"} overview</a>${CITIES.filter(x => x.countryPage === c.countryPage && x.slug !== c.slug).map(x => `<a href="/regions/${x.slug}.html"><i class="fa-solid fa-location-dot"></i>${esc(x.city)}</a>`).join("")}<a href="/seo/vat-accounting.html"><i class="fa-solid fa-percent"></i>VAT accounting</a><a href="/seo/excel-to-triplem-vip.html"><i class="fa-solid fa-file-excel"></i>Move from Excel</a><a href="/seo/faq.html"><i class="fa-solid fa-circle-question"></i>FAQ</a></div></div></section>
</main>`;
  return `${head.replace(/<html[^>]*>/, `<html dir="ltr" lang="${c.lang}">`)}${metas}${afterLd}${nav}\n${tpl.slice(tpl.indexOf("</nav>") + 6, tpl.indexOf("<header")).replace(/<div aria-hidden="true" class="mobile-nav-panel"[\s\S]*?<\/div>\n?/, "")}${hero}\n${main}\n${footerEtc}`;
}

function markdown(c){
  const url = `${SITE}/regions/${c.slug}.html`;
  const sec = (title, list) => `## ${title}\n\n${list.map(([h, p]) => `### ${h}\n\n${p}\n`).join("\n")}`;
  return `# ${c.title}

> ${c.description}

Canonical page: ${url}
Last reviewed: ${REVIEWED}
Maintained by: Triplem VIP / Nadeem Shahzad Fida

## ${c.h1}

${c.tagline}

${sec(`What the books of a ${c.city} business have to handle`, c.setting)}
${sec(`Tax points to keep in view in ${c.city} (checked ${REVIEWED})`, c.tax)}
${c.boundary}

Official sources: ${c.links.map(([u, l]) => `[${l}](${u})`).join(", ")}

${sec("How Triplem VIP covers this work", c.fits)}
${sec(`Getting started: a first-week checklist for ${c.city}`, c.start)}
## Use Triplem VIP on Windows

Install the official Triplem VIP app for Windows 10 and 11 from the Microsoft Store: ${c.store}

${sec(`Questions from ${c.city} businesses`, c.faq)}
Official Triplem VIP contact channels
Email: info@triplem.vip
Facebook: https://fb.com/triplem.vip
TikTok: https://www.tiktok.com/@triplem.vip
`;
}

function build(){
  const tpl = fs.readFileSync(path.join(ROOT, "regions/uae.html"), "utf8");
  const out = [];
  for (const c of CITIES) {
    if (!Array.isArray(c.start) || c.start.length !== 3) throw new Error(`${c.slug}: three first-week steps are needed`);
    if (c.title.length < 50 || c.title.length > 60) throw new Error(`${c.slug}: title is ${c.title.length} characters (50-60)`);
    if (c.description.length < 140 || c.description.length > 160) throw new Error(`${c.slug}: description is ${c.description.length} characters (140-160)`);
    out.push([`regions/${c.slug}.html`, page(c, tpl)], [`regions/${c.slug}.md`, markdown(c)]);
  }
  return out;
}

if (require.main === module) {
  const files = build();
  const check = process.argv.includes("--check");
  let stale = 0;
  for (const [rel, body] of files) {
    const p = path.join(ROOT, rel);
    const same = fs.existsSync(p) && fs.readFileSync(p, "utf8") === body;
    if (check) { if (!same) { console.error(`out of date: ${rel}`); stale++; } }
    else if (!same) fs.writeFileSync(p, body);
  }
  if (check && stale) process.exit(1);
  console.log(`${check ? "Checked" : "Built"} ${files.length / 2} city pages.`);
}
module.exports = { CITIES, REVIEWED, build };
