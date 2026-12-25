/* Triplem VIP Inventory 2.0 - Phase 5: receipts and documents.
 *
 * Thermal receipts (58 or 80 mm, set in Settings) and A4 documents: tax invoice,
 * quotation, proforma, credit note, purchase order, goods received / supplier bill,
 * debit note, payment receipt and customer / supplier statement.
 *
 * Printing: the Windows app prints through its own print window (the same path as
 * Inventory V1 receipts); browsers print from a hidden frame, which also offers
 * "Save as PDF". Works with any installed printer driver; no printer model is assumed.
 * Text is Unicode and every free-text field is marked dir="auto", so Arabic names
 * print right-to-left on their own line.
 */
(function () {
  "use strict";
  const I = () => window.TriplemInv2;
  const Shell = () => window.TriplemInventoryV2Shell;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const T = (s, tag = "span") => `<${tag} dir="auto">${esc(s)}</${tag}>`;

  const METHOD = { cash: "Cash", card: "Card", bank: "Bank transfer", cheque: "Cheque", wallet: "Wallet", other: "Other" };
  const KIND = {
    sale: "Invoice", tax_invoice: "Tax invoice", quotation: "Quotation", proforma: "Proforma invoice", return: "Credit note",
    order: "Purchase order", purchase: "Goods received / supplier bill", purchase_return: "Debit note", receipt: "Payment receipt", payment: "Payment voucher"
  };

  function business() {
    const s = I().settings() || {}, ctx = Shell()?.context() || {};
    return { name: s.business_name || ctx.business_name || "", phone: s.business_phone || "", address: s.business_address || "", trn: s.tax_number || "",
      footer: s.receipt_footer || "Thank you for your business.", terms: s.invoice_terms || "", width: s.receipt_width === "58" ? 58 : 80, currency: s.currency || I().currency() };
  }
  const money = v => I().money(v);
  const num = v => Number(v || 0);
  const qty = v => I().qty(v);
  const dt = v => { try { return new Date(v).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }); } catch (_) { return String(v || ""); } };
  const d = v => { try { return v ? new Date(String(v).length <= 10 ? `${v}T00:00:00` : v).toLocaleDateString(undefined, { dateStyle: "medium" }) : ""; } catch (_) { return String(v || ""); } };

  // ---- thermal receipt -------------------------------------------------------------------
  // The same page is printed by the browser, drawn for a thermal printer and saved as PDF.
  const AR = { "TAX INVOICE": "فاتورة ضريبية", RECEIPT: "إيصال", "CREDIT NOTE": "إشعار دائن", QUOTATION: "عرض سعر", PROFORMA: "فاتورة أولية", "PROVISIONAL RECEIPT": "إيصال مؤقت", "PAYMENT RECEIPT": "سند قبض", Subtotal: "المجموع قبل الضريبة", Discount: "الخصم", Tax: "ضريبة القيمة المضافة", VAT: "ضريبة القيمة المضافة", Total: "الإجمالي", Credit: "الإجمالي", Change: "الباقي", "Balance due": "المبلغ المستحق", Customer: "العميل", TRN: "الرقم الضريبي" };
  const cfg = (sec, k, dflt) => I().config(sec, k, dflt);
  const logo = () => cfg("receipt", "show_logo", true) === false ? "" : (I().config("logo", undefined, "") || window.TriplemInv2Printer?.logo?.() || "");
  function receiptHtml(s, o = {}) {
    const b = business(), w = Number(o.width) || b.width, body = w === 58 ? 48 : 72;
    const isReturn = s.doc_type === "return", payment = s.doc_type === "payment", ar = cfg("receipt", "language", "en") === "en_ar";
    const fs = (w === 58 ? 10.5 : 12) * (Number(o.font) || 1), mg = o.margin == null ? (w === 58 ? 2 : 3) : Number(o.margin);
    const title = s.provisional ? "PROVISIONAL RECEIPT" : payment ? "PAYMENT RECEIPT" : isReturn ? "CREDIT NOTE" : s.doc_type === "quotation" ? "QUOTATION" : s.doc_type === "proforma" ? "PROFORMA" : (num(s.tax_total) > 0 && b.trn ? "TAX INVOICE" : "RECEIPT");
    const L = k => `<span>${esc(k)}${ar && AR[k] ? ` <span dir="rtl">${AR[k]}</span>` : ""}</span>`;
    const row = (l, r, cls = "") => `<div class="row ${cls}">${l.startsWith("<") ? l : `<span>${l}</span>`}<span>${r}</span></div>`;
    const lines = (s.lines || []).map(l => `
      <div class="ln">${T(l.description, "div")}
        <div class="row"><span>${qty(l.qty)}${l.unit_label ? " " + esc(l.unit_label) : ""} × ${esc(money(l.unit_price))}${num(l.discount) ? ` <i>−${esc(money(l.discount))}</i>` : ""}</span><b>${esc(money(l.line_total))}</b></div>
        ${(l.serials || []).length ? `<div class="sm">IMEI/SN: ${l.serials.map(esc).join(", ")}</div>` : ""}</div>`).join("");
    // Cash is shown as it was handed over; the change follows on its own line.
    let extra = isReturn ? 0 : num(s.change_given); const pays = (s.payments || []).filter(p => isReturn ? p.direction === "out" : p.direction === "in").map(p => { if (p.method !== "cash" || !extra) return p; const x = { ...p, amount: num(p.amount) + extra }; extra = 0; return x; });
    const taxes = cfg("receipt", "tax_table", true) !== false && (s.taxes || []).filter(t => num(t.tax)).length > 1 ? s.taxes : null;
    const code = s.doc_no && cfg("receipt", "show_barcode", true) !== false && !o.plain ? window.TriplemInv2Labels?.barcodeSvg?.(s.doc_no, body - 8, 9, { text: false }) || "" : "";
    const qrc = cfg("receipt", "show_qr", false) && s.doc_no && !o.plain ? I().qrSvg([b.name, b.trn && `TRN ${b.trn}`, s.doc_no, s.completed_at || s.created_at || "", `${b.currency} ${num(s.total).toFixed(2)}`, `VAT ${num(s.tax_total).toFixed(2)}`].filter(Boolean).join("\n"), 110) : "";
    const pic = logo(), head = cfg("receipt", "header", "");
    return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(s.doc_no || "Receipt")}</title><style>
      @page{size:${w}mm 297mm;margin:0}
      *{box-sizing:border-box}
      body{margin:0;padding:${mg}mm;width:${w}mm;font:${fs}px/1.36 "Segoe UI",Tahoma,Arial,sans-serif;color:#000;background:#fff}
      .c{text-align:center}.h{font-size:1.3em;font-weight:700}.sm{font-size:.86em}
      .hr{border-top:1px dashed #000;margin:2mm 0}
      .row{display:flex;justify-content:space-between;gap:2mm}.row>span:last-child{text-align:right}.wrap{flex-wrap:wrap}.wrap>span{white-space:nowrap}
      .ln{margin:0 0 1.4mm}.ln i{font-style:normal}
      .tot{font-size:1.25em;font-weight:700}
      .doc{max-width:${body}mm;margin:0 auto}
      .logo{display:block;margin:0 auto 1.5mm;max-width:${w === 58 ? 30 : 42}mm;max-height:18mm;object-fit:contain}
      .mark{border:2px solid #000;font-weight:700;padding:.6mm 3mm;display:inline-block;margin:1mm 0;letter-spacing:.08em}
      .code svg{display:block;margin:1.5mm auto 0;max-width:${body - 4}mm}
    </style></head><body data-receipt="${w}"><div class="doc">
      <div class="c">${pic ? `<img class="logo" src="${esc(pic)}" alt="">` : ""}${b.name ? `<div class="h">${T(b.name)}</div>` : ""}${b.address ? T(b.address, "div") : ""}${b.phone ? `<div>Tel ${esc(b.phone)}</div>` : ""}${b.trn ? `<div>TRN ${esc(b.trn)}</div>` : ""}${head ? T(head, "div") : ""}
        <div class="hr"></div><div><b>${title}${ar && AR[title] ? ` <span dir="rtl">${AR[title]}</span>` : ""}</b></div>${s.voided_at ? `<div class="mark">VOIDED</div>` : o.copy ? `<div class="mark">COPY</div>` : ""}</div>
      ${row(esc(s.doc_no || (s.status === "held" ? "Held" : "")), esc(dt(s.completed_at || s.created_at)), "wrap")}
      ${s.location?.name || s.cashier ? `<div class="sm">${T(s.location?.name || "")}${s.cashier && cfg("receipt", "show_cashier", true) !== false ? ` · ${T(s.cashier)}` : ""}</div>` : ""}
      ${s.customer ? `<div class="sm">${L("Customer")}: ${T(s.customer.name)}${s.customer.phone ? ` · ${esc(s.customer.phone)}` : ""}${s.customer.tax_number ? `<div>TRN ${esc(s.customer.tax_number)}</div>` : ""}</div>` : ""}
      ${s.source?.doc_no || s.source_no ? `<div class="sm">${isReturn ? "Original sale" : payment ? "For" : "From"}: ${esc(s.source?.doc_no || s.source_no)}</div>` : ""}
      ${s.provisional ? `<div class="sm"><b>Made offline.</b> The final invoice number is given when this till is back online.</div>` : s.offline_no ? `<div class="sm">Offline no.: ${esc(s.offline_no)}</div>` : ""}
      ${lines ? `<div class="hr"></div>${lines}` : ""}<div class="hr"></div>
      ${payment ? "" : row(L("Subtotal"), esc(money(s.subtotal)))}
      ${num(s.discount_total) ? row(L("Discount"), `−${esc(money(s.discount_total))}`) : ""}
      ${taxes ? taxes.map(t => row(`<span>VAT ${num(t.rate)}%</span>`, esc(money(t.tax)))).join("") : num(s.tax_total) ? row(L(b.trn ? "VAT" : "Tax"), esc(money(s.tax_total))) : ""}
      ${row(L(isReturn ? "Credit" : "Total"), esc(money(s.total)), "tot")}
      ${(s.credits || []).map(c => row(`<span>${c.kind === "credit_note" ? "Credit note" : "Account credit"} ${esc(c.doc_no || "")}</span>`, `−${esc(money(c.amount))}`)).join("")}
      ${pays.map(p => row(`${isReturn ? "Refund " : ""}${esc(METHOD[p.method] || p.method)}${p.reference ? ` <span class="sm">${esc(p.reference)}</span>` : ""}`, esc(money(p.amount)))).join("")}
      ${num(s.change_given) ? row(L("Change"), esc(money(s.change_given))) : ""}
      ${!isReturn && num(s.due) > 0 ? row(L("Balance due"), esc(money(s.due)), "tot") : ""}
      ${s.reason ? `<div class="sm">Reason: ${T(s.reason)}</div>` : ""}${s.notes && !payment ? `<div class="sm">${T(s.notes)}</div>` : ""}
      <div class="hr"></div><div class="c sm">${T(b.footer, "div")}</div>${code || qrc ? `<div class="c code">${code}${code ? `<div class="sm">${esc(s.doc_no)}</div>` : ""}${qrc}</div>` : ""}
    </div></body></html>`;
  }

  // ---- A4 documents ---------------------------------------------------------------------
  const STYLE = { classic: "", modern: `.top{border:0;background:var(--c);color:#fff;border-radius:10px;padding:16px 18px}.biz b,.biz div,.ttl h1,.ttl div{color:#fff}th{background:var(--c);color:#fff}`, compact: `body{font-size:10.5px}td{padding:4px 6px}th{padding:5px 6px}.meta{gap:10px;margin-bottom:10px}.top{margin-bottom:10px;padding-bottom:8px}` };
  function a4Shell(title, inner) {
    const c = /^#[0-9a-f]{6}$/i.test(cfg("invoice", "color", "")) ? cfg("invoice", "color") : "#1d4ed8";
    return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
      @page{size:A4;margin:14mm}
      :root{--c:${c}}
      *{box-sizing:border-box}
      body{margin:0;font:12px/1.45 "Segoe UI",Tahoma,Arial,sans-serif;color:#111827;background:#fff}
      .top{display:flex;justify-content:space-between;align-items:flex-start;gap:20px;border-bottom:2px solid ${c};padding-bottom:12px;margin-bottom:16px}
      .biz b{font-size:18px;display:block;color:#0f172a}.biz div{color:#475569}
      .ttl{text-align:right}.ttl h1{margin:0;font-size:22px;color:${c};letter-spacing:.02em;text-transform:uppercase}
      .ttl div{color:#475569}
      .meta{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:16px}
      .box{border:1px solid #e2e8f0;border-radius:8px;padding:10px 12px}
      .box h3{margin:0 0 4px;font-size:10px;text-transform:uppercase;letter-spacing:.06em;color:#64748b}
      table{width:100%;border-collapse:collapse}
      th{background:#f1f5f9;color:#334155;font-weight:600;text-align:left;padding:7px 8px;font-size:11px}
      td{padding:7px 8px;border-bottom:1px solid #e2e8f0;vertical-align:top}
      .n{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
      .sm{color:#64748b;font-size:10.5px}
      .tots{margin-left:auto;margin-top:12px;width:300px}
      .tots div{display:flex;justify-content:space-between;padding:4px 0}
      .tots .g{border-top:2px solid #0f172a;font-weight:700;font-size:14px;margin-top:4px;padding-top:7px}
      .foot{margin-top:24px;color:#475569;font-size:11px;white-space:pre-wrap}
      .logo{display:block;max-width:170px;max-height:64px;object-fit:contain;margin-bottom:6px}
      tr,.box,.tots div,.sign{break-inside:avoid}thead{display:table-header-group}
      .mark{display:inline-block;border:2px solid #b91c1c;color:#b91c1c;font-weight:700;padding:2px 10px;border-radius:6px;letter-spacing:.08em;margin-top:6px}
      .two{display:flex;justify-content:space-between;gap:24px;align-items:flex-start}.two>.l{flex:1;margin-top:14px;color:#475569;font-size:11px}
      .sign{display:flex;justify-content:space-between;gap:40px;margin-top:46px;color:#475569;font-size:11px}.sign div{flex:1;border-top:1px solid #94a3b8;padding-top:5px}
      .stamp{display:inline-block;padding:3px 8px;border-radius:6px;border:1px solid #cbd5e1;font-size:10px;font-weight:600;color:#334155}
      ${(STYLE[cfg("invoice", "template", "classic")] || "").replaceAll("var(--c)", c)}
    </style></head><body>${inner}</body></html>`;
  }

  function header(title, sub) {
    const b = business();
    const pic = cfg("invoice", "show_logo", true) === false ? "" : logo();
    return `<div class="top"><div class="biz">${pic ? `<img class="logo" src="${esc(pic)}" alt="">` : ""}<b dir="auto">${esc(b.name)}</b>${b.address ? T(b.address, "div") : ""}${b.phone ? `<div>Tel ${esc(b.phone)}</div>` : ""}${b.trn ? `<div>TRN ${esc(b.trn)}</div>` : ""}</div>
      <div class="ttl"><h1>${esc(title)}</h1>${sub}</div></div>`;
  }
  const party = (label, p) => p ? `<div class="box"><h3>${esc(label)}</h3><b dir="auto">${esc(p.name)}</b>${p.address ? T(p.address, "div") : ""}${p.phone ? `<div>${esc(p.phone)}</div>` : ""}${p.email ? `<div>${esc(p.email)}</div>` : ""}${p.tax_number ? `<div>TRN ${esc(p.tax_number)}</div>` : ""}</div>` : `<div class="box"><h3>${esc(label)}</h3><b>Walk-in customer</b></div>`;

  const STATE = { paid: "Paid", unpaid: "Unpaid", partially_paid: "Part paid", overdue: "Overdue", refunded: "Refunded", partially_refunded: "Partly refunded", voided: "Voided", draft: "Draft", cancelled: "Cancelled" };
  function documentHtml(doc, kind, o = {}) {
    const b = business();
    const isPurchase = ["order", "purchase", "purchase_return"].includes(kind);
    const taxInvoice = kind === "sale" && num(doc.tax_total) > 0 && b.trn;
    const ar = cfg("invoice", "language", "en") === "en_ar";
    const title = doc.provisional ? "Provisional invoice" : doc.status === "held" ? "Draft invoice" : taxInvoice ? KIND.tax_invoice : KIND[kind] || "Document";
    const sub = `${ar && taxInvoice ? `<div dir="rtl" style="font-size:16px;font-weight:700">فاتورة ضريبية</div>` : ""}<div><b>${esc(doc.doc_no || "")}</b></div><div>Date: ${esc(d(doc.doc_date))}</div>
      ${doc.due_date && (kind === "sale" || kind === "purchase") ? `<div>Due: ${esc(d(doc.due_date))}</div>` : ""}
      ${doc.valid_until && (kind === "quotation" || kind === "proforma") ? `<div>Valid until: ${esc(d(doc.valid_until))}</div>` : ""}
      ${doc.expected_date && kind === "order" ? `<div>Expected: ${esc(d(doc.expected_date))}</div>` : ""}
      ${doc.customer_ref ? `<div>Your ref: ${esc(doc.customer_ref)}</div>` : ""}
      ${doc.supplier_ref ? `<div>Supplier ref: ${esc(doc.supplier_ref)}</div>` : ""}
      ${doc.source?.doc_no ? `<div>Ref: ${esc(doc.source.doc_no)}</div>` : ""}
      ${doc.offline_no && doc.offline_no !== doc.doc_no ? `<div>Offline no.: ${esc(doc.offline_no)}</div>` : ""}
      ${doc.provisional ? `<div><b>Made offline — final number given when synced</b></div>` : ""}${doc.voided_at ? `<div class="mark">VOIDED</div>` : o.copy ? `<div class="mark">COPY</div>` : ""}`;
    const priceLabel = isPurchase ? "Unit cost" : "Unit price";
    const rows = (doc.lines || []).map((l, i) => `<tr><td>${i + 1}</td><td>${T(l.description)}${l.sku ? `<div class="sm">${esc(l.sku)}</div>` : ""}${(l.serials || []).length ? `<div class="sm">IMEI/SN: ${l.serials.map(esc).join(", ")}</div>` : ""}${l.batch_no ? `<div class="sm">Batch ${esc(l.batch_no)}${l.expiry_date ? ` · exp ${esc(d(l.expiry_date))}` : ""}</div>` : ""}</td>
      <td class="n">${qty(l.qty)}${l.unit_label ? ` ${esc(l.unit_label)}` : ""}</td><td class="n">${esc(money(isPurchase ? l.unit_cost : l.unit_price))}</td><td class="n">${num(l.discount) ? esc(money(l.discount)) : "—"}</td>
      <td class="n">${num(l.tax_rate) ? `${num(l.tax_rate)}%` : "—"}</td><td class="n">${esc(money(l.tax_amount))}</td><td class="n">${esc(money(l.line_total))}</td></tr>`).join("");
    const pays = (doc.payments || []);
    const due = num(doc.due);
    const inner = `${header(title, sub)}
      <div class="meta">${isPurchase ? party("Supplier", doc.supplier) : party(kind === "return" ? "Customer" : "Bill to", doc.customer)}
        <div class="box"><h3>Details</h3>${doc.location?.name ? `<div>Location: ${T(doc.location.name)}</div>` : ""}${doc.cashier ? `<div>Prepared by: ${T(doc.cashier)}</div>` : ""}
          ${doc.reason ? `<div>Reason: ${T(doc.reason)}</div>` : ""}${doc.notes ? `<div>Notes: ${T(doc.notes)}</div>` : ""}
          ${kind === "sale" ? `<div><span class="stamp">${esc(STATE[doc.state] || (due > 0 ? (num(doc.paid_total) > 0 ? "Part paid" : "Unpaid") : "Paid"))}</span></div>` : ""}</div></div>
      <table><thead><tr><th>#</th><th>Description</th><th class="n">Qty</th><th class="n">${priceLabel}</th><th class="n">Discount</th><th class="n">Tax %</th><th class="n">Tax</th><th class="n">Amount</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="two"><div class="l">${bankHtml(kind)}${cfg("invoice", "show_qr", false) && doc.doc_no ? `<div style="margin-top:8px">${I().qrSvg([b.name, b.trn && `TRN ${b.trn}`, doc.doc_no, doc.doc_date, `${b.currency} ${num(doc.total).toFixed(2)}`, `VAT ${num(doc.tax_total).toFixed(2)}`].filter(Boolean).join("\n"), 96)}</div>` : ""}</div>
      <div class="tots"><div><span>Subtotal (excl. tax)</span><span class="n">${esc(money(doc.subtotal))}</span></div>
        ${num(doc.discount_total) ? `<div><span>Discounts included</span><span class="n">${esc(money(doc.discount_total))}</span></div>` : ""}
        ${(doc.taxes || []).length ? doc.taxes.map(t => `<div><span>${b.trn ? "VAT" : "Tax"} ${num(t.rate)}% of ${esc(money(t.net))}</span><span class="n">${esc(money(t.tax))}</span></div>`).join("") : `<div><span>${b.trn ? "VAT" : "Tax"}</span><span class="n">${esc(money(doc.tax_total))}</span></div>`}
        <div class="g"><span>Total ${esc(b.currency)}</span><span class="n">${esc(money(doc.total))}</span></div>
        ${(doc.credits || []).map(c => `<div><span>${c.kind === "credit_note" ? "Credit note" : "Paid in advance"} ${esc(c.doc_no || "")}</span><span class="n">−${esc(money(c.amount))}</span></div>`).join("")}
        ${pays.map(p => `<div><span>${p.direction === (isPurchase ? "out" : "in") ? "Paid" : "Refunded"} · ${esc(METHOD[p.method] || p.method)} ${esc(p.doc_no || "")}</span><span class="n">${esc(money(p.amount))}</span></div>`).join("")}
        ${(kind === "sale" || kind === "purchase") ? `<div class="g"><span>Balance due</span><span class="n">${esc(money(due))}</span></div>` : ""}</div></div>
      ${b.terms && !isPurchase ? `<div class="foot">${T(b.terms)}</div>` : ""}
      ${cfg("invoice", "signature", false) ? `<div class="sign"><div>Received by</div><div>For ${esc(b.name)}</div></div>` : ""}`;
    return a4Shell(`${title} ${doc.doc_no || ""}`, inner);
  }

  function bankHtml(kind) {
    const k = I().config("bank") || {}; if (kind !== "sale" && kind !== "proforma" && kind !== "quotation") return "";
    const rows = [["Bank", k.bank], ["Account name", k.name], ["IBAN", k.iban], ["Account number", k.account], ["SWIFT", k.swift]].filter(x => x[1]);
    return rows.length ? `<b>Payment details</b>${rows.map(([l, v]) => `<div>${l}: ${esc(v)}</div>`).join("")}` : "";
  }

  function paymentHtml(p) {
    const inner = `${header(p.direction === "in" ? KIND.receipt : KIND.payment, `<div><b>${esc(p.doc_no)}</b></div><div>Date: ${esc(d(p.payment_date))}</div>`)}
      <div class="meta">${party(p.party === "supplier" ? "Paid to" : "Received from", p.party_obj || (p.party_name ? { name: p.party_name } : null))}
        <div class="box"><h3>Payment</h3><div>Method: ${esc(METHOD[p.method] || p.method)}</div>${p.reference ? `<div>Reference: ${esc(p.reference)}</div>` : ""}${p.source_no ? `<div>For: ${esc(p.source_no)}</div>` : ""}</div></div>
      <div class="tots"><div class="g"><span>Amount ${esc(business().currency)}</span><span class="n">${esc(money(p.amount))}</span></div></div>`;
    return a4Shell(`${p.doc_no}`, inner);
  }

  function statementHtml(p) {
    let bal = num(p.opening_balance);
    const rows = (p.statement || []).slice().reverse().reverse();
    const ordered = rows.slice().sort((a, b) => String(a.d).localeCompare(String(b.d)) || String(a.created_at).localeCompare(String(b.created_at)));
    const body = ordered.map(r => { bal += p.kind === "customer" ? num(r.debit) - num(r.credit) : num(r.credit) - num(r.debit);
      return `<tr><td>${esc(d(r.d))}</td><td>${esc(r.kind)}</td><td>${esc(r.doc_no)}</td><td class="n">${num(r.debit) ? esc(money(r.debit)) : ""}</td><td class="n">${num(r.credit) ? esc(money(r.credit)) : ""}</td><td class="n">${esc(money(bal))}</td></tr>`; }).join("");
    const inner = `${header("Statement of account", `<div>Date: ${esc(d(I().today()))}</div>`)}
      <div class="meta">${party(p.kind === "customer" ? "Customer" : "Supplier", p)}<div class="box"><h3>Balance</h3><b style="font-size:18px">${esc(money(p.balance))}</b>
        <div class="sm">${p.kind === "customer" ? (num(p.balance) >= 0 ? "Owed to us" : "Credit in the customer's favour") : (num(p.balance) >= 0 ? "Owed to the supplier" : "Credit in our favour")}</div></div></div>
      <table><thead><tr><th>Date</th><th>Type</th><th>Number</th><th class="n">Debit</th><th class="n">Credit</th><th class="n">Balance</th></tr></thead><tbody>
        <tr><td></td><td>Opening balance</td><td></td><td></td><td></td><td class="n">${esc(money(p.opening_balance))}</td></tr>${body}</tbody></table>`;
    return a4Shell(`Statement ${p.name}`, inner);
  }

  // ---- print -----------------------------------------------------------------------------
  // A receipt gets a page exactly as long as its content; otherwise the printer feeds a whole A4 length of paper.
  function fitReceipt(html, doc) {
    const w = Number(doc.body?.dataset.receipt || 0); if (!w) return html;
    const mm = Math.max(40, Math.ceil(doc.body.scrollHeight * 25.4 / 96) + 4); return html.replace(/@page\{size:[^;]+;/, `@page{size:${w}mm ${mm}mm;`);
  }
  function frameWith(id, html, width) {
    return new Promise(resolve => {
      document.getElementById(id)?.remove(); const frame = document.createElement("iframe"); frame.id = id; frame.title = "Print"; frame.setAttribute("aria-hidden", "true"); frame.tabIndex = -1;
      Object.assign(frame.style, { position: "fixed", left: "-10000px", top: "0", width: width || "210mm", height: "10mm", border: "0", opacity: "0", pointerEvents: "none" }); document.body.appendChild(frame);
      const doc = frame.contentDocument; doc.open(); doc.write(html); doc.close();
      const imgs = [...doc.images].filter(x => !x.complete); let left = imgs.length; const go = () => requestAnimationFrame(() => setTimeout(() => resolve(frame), 30));
      if (!left) go(); else { imgs.forEach(x => { x.onload = x.onerror = () => { if (--left === 0) go(); }; }); setTimeout(go, 1500); }
    });
  }
  /** Opens the print window of the browser or of the Windows app. Resolves when the window was opened. */
  async function print(html) {
    window.__inv2LastPrint = html; // kept for support and for automated checks
    let frame = await frameWith("inv2PrintFrame", html);
    const fitted = fitReceipt(html, frame.contentDocument);
    try { if (window.TriplemDesktop?.printHtml?.(fitted)) { frame.remove(); return true; } } catch (_) {}
    if (fitted !== html) frame = await frameWith("inv2PrintFrame", fitted);
    try { frame.contentWindow.focus(); frame.contentWindow.print(); return true; } catch (e) { throw new Error("Printing is not available in this browser."); }
  }

  async function printSale(id, mode = "receipt", o = {}) {
    const s = typeof id === "object" ? id : await window.TriplemInv2Sales.getDoc(id);
    return window.TriplemInv2Printer.printDoc(s, { kind: mode, ...o });
  }
  async function printPurchase(id) {
    const x = typeof id === "object" ? id : await I().rpc("app_inv2_purchase_get", { p_id: id });
    return print(documentHtml(x, x.doc_type === "return" ? "purchase_return" : x.doc_type));
  }

  window.TriplemInv2Print = { receiptHtml, documentHtml, paymentHtml, statementHtml, print, printSale, printPurchase, METHOD, a4Shell, header, business, frameWith, fitReceipt, STATE };
})();
