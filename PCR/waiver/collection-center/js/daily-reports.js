/*
 * Daily collection reports → Received entries + reconciliation.
 *
 * Three reports for the same day:
 *   1. Caryaati "receipts" report (rental software, .xlsx/.xls/.csv): every posting line
 *      with voucher, customer, contract, description (which contains the payment method:
 *      "Payment:cc,visa,<name>,7090****", "Payment:bank Transfer:123456", "Payment:cash")
 *      and amount.  → Received entries are made from this report only.
 *   2. Payment-link report (.xls text / .xlsx/.csv): one row per link payment with the
 *      contract number in Order Id ("CN# 18843", "Cno19622"), card last digits, amount,
 *      commission, VAT and net.  → identifies which Caryaati card payments were links.
 *   3. Bank POS report (Network International "Merchant Transaction Report" PDF): every
 *      card-machine transaction with card first-6/last-4, amount, fees and net, plus the
 *      day's grand totals.  → verifies the remaining card payments.
 *
 * Cash postings are not imported (cash is entered manually when it is received) but are
 * reported so they can be compared with the cash already in the Received sheet.
 *
 * Pure module (no DOM): runs in the browser and in Node for testing.
 */

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
export const toCents = value => {
  if (value === null || value === undefined || value === '') return 0;
  if (typeof value === 'number') return Math.round(value * 100);
  let text = String(value).trim().replace(/,/g, '').replace(/\s/g, '');
  let negative = false;
  if (/^\(.*\)$/.test(text)) { negative = true; text = text.slice(1, -1); }
  const number = Number(text);
  if (!Number.isFinite(number)) return NaN;
  return (negative ? -1 : 1) * Math.round(number * 100);
};

const norm = text => String(text ?? '').toLowerCase().replace(/[^a-z0-9#]+/g, '');

// Unwraps Excel text formulas some exports use: =CONCATENATE("CN# 18843", " ") → CN# 18843
export function cleanCell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return value;
  let text = String(value);
  const formula = /^\s*=\s*CONCATENATE\s*\((.*)\)\s*$/i.exec(text);
  if (formula) {
    const parts = [...formula[1].matchAll(/"((?:[^"]|"")*)"/g)].map(match => match[1].replace(/""/g, '"'));
    text = parts.join('');
  } else if (/^\s*=\s*"(.*)"\s*$/.test(text)) {
    text = text.replace(/^\s*=\s*"(.*)"\s*$/, '$1');
  } else if (/^\s*=/.test(text)) {
    return ''; // other formulas (e.g. =SUBTOTAL) carry no value in a text export
  }
  return text.replace(/ /g, ' ').trim();
}

const pad = number => String(number).padStart(2, '0');

// dd/mm/yyyy, dd-mm-yyyy, yyyy-mm-dd, Excel serial numbers and Date objects → yyyy-mm-dd
export function toIsoDate(value, fallbackYear) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  }
  if (typeof value === 'number' && value > 20000 && value < 80000) {
    const date = new Date(Date.UTC(1899, 11, 30) + Math.round(value) * 86400000);
    return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
  }
  const text = String(value ?? '').trim();
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text);
  if (match) return `${match[1]}-${pad(match[2])}-${pad(match[3])}`;
  match = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?/.exec(text);
  if (match) {
    let year = match[3] ? Number(match[3]) : fallbackYear;
    if (!year) return '';
    if (year < 100) year += 2000;
    const day = Number(match[1]);
    const month = Number(match[2]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return '';
    return `${year}-${pad(month)}-${pad(day)}`;
  }
  return '';
}

function mostCommon(values) {
  const counts = new Map();
  values.filter(Boolean).forEach(value => counts.set(value, (counts.get(value) || 0) + 1));
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
}

function findHeader(rows, required) {
  for (let index = 0; index < Math.min(rows.length, 40); index += 1) {
    const cells = rows[index].map(cell => norm(cleanCell(cell)));
    if (required.every(name => cells.includes(norm(name)))) return { index, cells };
  }
  return null;
}

const columnIndex = (header, ...names) => {
  for (const name of names) {
    const index = header.cells.indexOf(norm(name));
    if (index >= 0) return index;
  }
  return -1;
};

// ---------------------------------------------------------------------------
// Text spreadsheets (.xls files that are really tab-separated text, .csv)
// ---------------------------------------------------------------------------
export function parseDelimitedText(text) {
  const lines = String(text).replace(/^﻿/, '').split(/\r?\n/);
  const sample = lines.slice(0, 5).join('\n');
  const delimiter = (sample.match(/\t/g) || []).length >= (sample.match(/,/g) || []).length ? '\t' : ',';
  return lines.filter(line => line.trim() !== '').map(line => delimiter === '\t' ? line.split('\t') : splitCsvLine(line));
}

function splitCsvLine(line) {
  const out = [];
  let current = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (quoted) {
      if (char === '"' && line[i + 1] === '"') { current += '"'; i += 1; }
      else if (char === '"') quoted = false;
      else current += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') { out.push(current); current = ''; }
    else current += char;
  }
  out.push(current);
  return out;
}

// ---------------------------------------------------------------------------
// 1. Caryaati report
// ---------------------------------------------------------------------------
export function isCaryaatiRows(rows) {
  return Boolean(findHeader(rows, ['Voucher No.', 'Contract#', 'Description', 'Net Amount']));
}

// Which Received column a Caryaati posting line belongs to.
const RECEIVED_RULES = [
  { field: 'vat', test: text => /^\s*vat\b/i.test(text) || /\bvat\s+against\b/i.test(text) },
  { field: 'salik', test: text => /^\s*salik\b/i.test(text) },
  // Security / fine deposits (not "Deposit Waiver", which is a charge) → Fine Deposit.
  { field: 'fine_deposit', test: text => /fine\s+deposit|deposit\s+(?:against|for)\s+fine/i.test(text) || (/\bdeposit\b/i.test(text) && !/w(?:ai|ie|ia)ver/i.test(text)) },
  { field: 'fines', test: text => /^\s*fines?\b|\bfine\s+against\b|^\s*fine\s+no/i.test(text) },
  { field: 'waiver', test: text => /deposit\s+w(?:ai|ie|ia)ver|\bwaiver\b/i.test(text) },
  { field: 'rent', test: text => /^\s*rent\b/i.test(text) },
  { field: 'add_dri', test: text => /add\.?\s*driver|additional\s+driver/i.test(text) },
  { field: 'low_fuel', test: text => /\bfuel\b/i.test(text) },
  { field: 'pickup_delivery', test: text => /deliver|pick[\s-]*up|drop[\s-]*off|collection\s+charge/i.test(text) },
  { field: 'cdw', test: text => /\bcdw\b|collision\s+damage/i.test(text) },
  { field: 'ins_exc', test: text => /insurance\s+excess|\bins\.?\s*exc/i.test(text) },
  { field: 'damage', test: text => /damage/i.test(text) },
  { field: 'tyre', test: text => /\btyres?\b|\btires?\b/i.test(text) },
  { field: 'ex_km', test: text => /(?:extra|excess|ex)\.?\s*k\.?m/i.test(text) },
  { field: 'freeze_amount', test: text => /freez/i.test(text) },
  { field: 'sold_cars', test: text => /sold\s+car|sale\s+of\s+(?:car|vehicle)/i.test(text) },
  { field: 'withdraw', test: text => /withdraw/i.test(text) }
];

export const RECEIVED_COLUMN_LABELS = {
  rent: 'Rent', salik: 'Salik', fines: 'Fines', vat: 'VAT', cdw: 'CDW', add_dri: 'ADD DRI', low_fuel: 'Low Fuel',
  fine_deposit: 'Fine Deposit', waiver: 'Waiver', withdraw: 'Withdraw', sold_cars: 'Sold Cars', pickup_delivery: 'P.UP / DEL',
  ins_exc: 'INS EXC.', freeze_amount: 'FREEZE', tyre: 'TYRE', damage: 'DAMAGE', ex_km: 'EX KM', others: 'OTHERS'
};

export function receivedColumnFor(description) {
  const rule = RECEIVED_RULES.find(item => item.test(description));
  return rule ? rule.field : 'others';
}

// "Payment:cc,visa,ahmad Anwar Faour,7090****"  → card, visa, last4 7090
// "Payment:bank Transfer:123456"                → bank transfer, ref 123456
// "Payment:cash"                                → cash
// "Payment:cc,master,wadis Henriquez,2529,19-10-2026" → card, Mastercard, last4 2529 (deposit lines)
export function parsePayment(description) {
  const match = /payment\s*:\s*(.+)$/i.exec(String(description ?? ''));
  if (!match) return null;
  const text = match[1].trim();
  if (/^cash\b/i.test(text)) return { method: 'cash' };
  const transfer = /^bank\s*transfer\s*:?\s*([A-Za-z0-9/-]*)/i.exec(text);
  if (transfer) return { method: 'bank', ref: transfer[1] || '' };
  if (/^(?:cc|card|credit|debit|visa|master|amex)\b/i.test(text)) {
    const parts = text.split(',').map(part => part.trim());
    const brandText = (parts[1] || parts[0] || '').toLowerCase();
    const brand = /master/.test(brandText) ? 'Mastercard' : /visa/.test(brandText) ? 'Visa' : /amex|american/.test(brandText) ? 'Amex' : '';
    // "…,7090****" (rent / VAT lines) or "…,2529,19-10-2026" (deposit lines: plain 4 digits after the name)
    const last4 = /(\d{4})\s*\*{2,}/.exec(text)?.[1] || /\*{2,}\s*(\d{4})/.exec(text)?.[1]
      || parts.slice(3).find(part => /^\d{4}$/.test(part)) || '';
    return { method: 'card', brand, last4, holder: parts[2] || '' };
  }
  if (/link/i.test(text)) return { method: 'card', viaLink: true, brand: '', last4: '' };
  if (/cheque|check/i.test(text)) return { method: 'bank', ref: 'cheque' };
  return { method: 'other', raw: text };
}

// What identifies one payment inside a customer's postings: the method, payment link or card machine, the card digits
// (card) or the transfer reference (bank). Digits / reference missing on a line → the voucher's only one (if any).
export function paymentIdentity(payment, soleLast4 = '', soleRef = '') {
  if (!payment) return 'unknown';
  if (payment.method === 'card') return `card${payment.viaLink ? ':link' : ''}:${payment.last4 || soleLast4 || ''}`;
  if (payment.method === 'bank') return `bank:${String(payment.ref || soleRef || '').toUpperCase()}`;
  return payment.method;
}

export function parseCaryaati(rows, fileName = '') {
  const header = findHeader(rows, ['Voucher No.', 'Contract#', 'Description', 'Net Amount']);
  if (!header) throw new Error('This is not a Caryaati receipts report (Voucher No. / Contract# / Description / Net Amount columns not found).');
  const col = {
    account: columnIndex(header, 'Account'),
    date: columnIndex(header, 'Voucher Date', 'Date'),
    voucher: columnIndex(header, 'Voucher No.', 'Voucher No'),
    customer: columnIndex(header, 'Customer'),
    contract: columnIndex(header, 'Contract#', 'Contract'),
    vehicle: columnIndex(header, 'Vehicle'),
    description: columnIndex(header, 'Description'),
    amount: columnIndex(header, 'Net Amount', 'Amount')
  };
  const lines = [];
  const problems = [];
  rows.slice(header.index + 1).forEach((row, offset) => {
    const voucher = String(cleanCell(row[col.voucher]) || '').trim();
    const description = String(cleanCell(row[col.description]) || '').replace(/\s+/g, ' ').trim();
    const rawAmount = cleanCell(row[col.amount]);
    if (!voucher && !description) return;
    if (!voucher || /^total/i.test(voucher)) return; // total / footer rows
    const cents = toCents(rawAmount);
    if (!Number.isFinite(cents)) { problems.push(`Row ${header.index + offset + 2}: amount “${rawAmount}” could not be read.`); return; }
    lines.push({
      row: header.index + offset + 2,
      account: String(cleanCell(row[col.account]) || '').trim(),
      date: toIsoDate(cleanCell(row[col.date])),
      voucher,
      customer: String(cleanCell(row[col.customer]) || '').replace(/\s+/g, ' ').trim(),
      contract: String(cleanCell(row[col.contract]) || '').trim(),
      vehicle: String(cleanCell(row[col.vehicle]) || '').trim(),
      description,
      cents,
      payment: parsePayment(description),
      field: receivedColumnFor(description)
    });
  });
  if (!lines.length) throw new Error('The Caryaati report has no posting lines.');

  // Vouchers: every line of a voucher shares one payment (some lines omit the text).
  const vouchers = new Map();
  lines.forEach(line => {
    let voucher = vouchers.get(line.voucher);
    if (!voucher) {
      voucher = { voucher: line.voucher, date: line.date, customer: line.customer, contract: line.contract, vehicle: line.vehicle, account: line.account, lines: [], cents: 0, columns: {}, payments: [] };
      vouchers.set(line.voucher, voucher);
    }
    voucher.lines.push(line);
    voucher.cents += line.cents;
    voucher.columns[line.field] = (voucher.columns[line.field] || 0) + line.cents;
    if (line.payment) voucher.payments.push(line.payment);
  });
  // A voucher that mixes payment methods or cards (e.g. rent in cash + deposit by card, or rent on one card and the
  // deposit on another) is split per payment: method + payment link + card digits (+ transfer reference). Cash stays
  // out of the matching (entered by hand in Received); each card part is matched with the bank on its own amount.
  // A card line without digits belongs to the voucher's card when the voucher has only one card.
  [...vouchers.values()].forEach(voucher => {
    const digits = [...new Set(voucher.payments.filter(item => item.method === 'card' && item.last4).map(item => item.last4))];
    const refs = [...new Set(voucher.payments.filter(item => item.method === 'bank' && item.ref).map(item => item.ref))];
    const idOf = payment => paymentIdentity(payment, digits.length === 1 ? digits[0] : '', refs.length === 1 ? refs[0] : '');
    const ids = [...new Set(voucher.payments.map(idOf))];
    if (ids.length < 2) return;
    vouchers.delete(voucher.voucher);
    let current = voucher.lines.find(line => line.payment)?.payment || null;
    const parts = new Map();
    voucher.lines.forEach(line => {
      if (line.payment) current = line.payment;
      const key = current ? idOf(current) : 'unknown';
      let part = parts.get(key);
      if (!part) { part = Object.assign({}, voucher, { lines: [], cents: 0, columns: {}, payments: [], splitFrom: voucher.voucher }); parts.set(key, part); }
      part.lines.push(line); part.cents += line.cents; part.columns[line.field] = (part.columns[line.field] || 0) + line.cents;
      if (line.payment) part.payments.push(line.payment);
    });
    const list = [...parts.entries()];
    list.forEach(([key, part], index) => { part.part = `${index + 1}/${list.length}`; vouchers.set(index ? `${voucher.voucher}#${key}` : voucher.voucher, part); });
  });
  vouchers.forEach(voucher => {
    const payment = voucher.payments.find(item => item.last4) || voucher.payments[0] || null;
    if (payment) {
      voucher.method = payment.method;
      Object.assign(voucher, { brand: payment.brand || '', last4: payment.last4 || '', ref: payment.ref || '', viaLink: Boolean(payment.viaLink) });
    } else if (/cash/i.test(voucher.account)) {
      voucher.method = 'cash';
    } else {
      voucher.method = 'unknown';
    }
    const methods = new Set(voucher.payments.map(item => item.method));
    if (methods.size > 1) voucher.mixed = true;
  });

  const date = mostCommon(lines.map(line => line.date));
  return { kind: 'caryaati', fileName, date, dates: [...new Set(lines.map(line => line.date))].sort(), lines, vouchers: [...vouchers.values()], problems };
}

// ---------------------------------------------------------------------------
// 2. Payment-link report
// ---------------------------------------------------------------------------
export function isLinkReportRows(rows) {
  return Boolean(findHeader(rows, ['Order Id', 'Txn Amount']) || findHeader(rows, ['Order Id', 'Card No']));
}

/* v120: the day in an ARN (acquirer reference number, 23 digits): digits 8–11 are the last digit of the year and the day of the
   year the bank processed the line — 74093596355… = 2026, day 355 = 21/12/2026. '' when it is not a real ARN. */
export function arnDate(arn, today = new Date()) {
  const match = /^\d{7}(\d)(\d{3})\d{12}$/.exec(String(arn ?? '').trim());
  if (!match) return '';
  const day = Number(match[2]), limit = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) + 86400000;
  if (day < 1 || day > 366) return '';
  let year = Math.floor(today.getFullYear() / 10) * 10 + Number(match[1]);
  if (Date.UTC(year, 0, day) > limit) year -= 10;
  const date = new Date(Date.UTC(year, 0, day));
  return date.getUTCFullYear() === year && limit - date.getTime() < 1100 * 86400000 ? date.toISOString().slice(0, 10) : '';
}

export function contractFromReference(text) {
  const value = String(text ?? '');
  const match = /(?:c\s*\.?\s*n\s*\.?\s*o?|contract|cont)\s*(?:no\.?|number)?\s*[#:.\-]?\s*(\d{3,8})/i.exec(value)
    || /^\s*#?\s*(\d{4,8})\s*$/.exec(value);
  return match ? match[1] : '';
}

export function parseLinkReport(rows, fileName = '') {
  const header = findHeader(rows, ['Order Id', 'Txn Amount']) || findHeader(rows, ['Order Id', 'Card No']);
  if (!header) throw new Error('This is not a payment-link report (Order Id / Txn Amount columns not found).');
  const col = {
    date: columnIndex(header, 'Txn Date', 'Transaction Date', 'Date'),
    rrn: columnIndex(header, 'Voucher Nbr / RRN', 'RRN', 'Voucher Nbr'),
    cardType: columnIndex(header, 'Card Type'),
    cardNo: columnIndex(header, 'Card No', 'Card Number'),
    auth: columnIndex(header, 'Auth Id', 'Auth Code'),
    currency: columnIndex(header, 'Txn Ccy', 'Currency'),
    amount: columnIndex(header, 'Txn Amount', 'Amount'),
    bill: columnIndex(header, 'Bill Amount'),
    commission: columnIndex(header, 'Comm Amount', 'Commission'),
    vat: columnIndex(header, 'VAT Amount', 'VAT'),
    net: columnIndex(header, 'Net Amount', 'Net'),
    order: columnIndex(header, 'Order Id'),
    orderRef: columnIndex(header, 'Order Reference'),
    arn: columnIndex(header, 'ARN')
  };
  const txns = [];
  const refunds = [];
  const problems = [];
  rows.slice(header.index + 1).forEach((row, offset) => {
    const date = toIsoDate(cleanCell(row[col.date]));
    const amountRaw = cleanCell(row[col.amount]);
    if (!date || amountRaw === '') return; // total / blank rows
    const cents = toCents(amountRaw);
    if (!Number.isFinite(cents)) { problems.push(`Row ${header.index + offset + 2}: amount could not be read.`); return; }
    const cardNo = String(cleanCell(row[col.cardNo]) || '');
    const order = String(cleanCell(row[col.order]) || '');
    const orderRef = col.orderRef >= 0 ? String(cleanCell(row[col.orderRef]) || '') : '';
    // v102: a REFUND row — "Voucher Nbr / RRN" is 0 and the Bill / Net Amount is negative (Txn Amount stays positive).
    // Its date is the date of the ORIGINAL payment (as in the bank POS report). Refunds are listed apart: they are not
    // payments of the day, never matched to Caryaati receipts, and they move the deposit refund to "Refunded".
    const rrnRaw = String(cleanCell(row[col.rrn]) || '').trim();
    const billCents = col.bill >= 0 ? toCents(cleanCell(row[col.bill])) : NaN;
    const netRaw = col.net >= 0 ? toCents(cleanCell(row[col.net])) : NaN;
    if (rrnRaw === '0' || (Number.isFinite(billCents) && billCents < 0) || (Number.isFinite(netRaw) && netRaw < 0 && cents > 0)) {
      refunds.push({
        source: 'link', refund: true, refundKind: 'refund', type: 'Payment-link refund',
        row: header.index + offset + 2, date, originalDate: date,
        cardType: String(cleanCell(row[col.cardType]) || ''), cardNo, last4: /(\d{4})\s*$/.exec(cardNo)?.[1] || '',
        auth: String(cleanCell(row[col.auth]) || ''), arn: String(cleanCell(row[col.arn]) || ''),
        cents: -Math.abs(cents), netCents: Number.isFinite(netRaw) ? -Math.abs(netRaw) : -Math.abs(cents), order, orderRef,
        // v105: what the provider really takes from us = the Net Amount (the refund less the commission + VAT given back),
        // signed like the bank POS refunds: cents / netCents / feeCents negative
        commissionCents: col.commission >= 0 ? Math.abs(toCents(cleanCell(row[col.commission])) || 0) : 0,
        vatCents: col.vat >= 0 ? Math.abs(toCents(cleanCell(row[col.vat])) || 0) : 0,
        feeCents: Number.isFinite(netRaw) ? -Math.abs(cents) + Math.abs(netRaw) : 0
      });
      return;
    }
    txns.push({
      source: 'link',
      row: header.index + offset + 2,
      date,
      rrn: String(cleanCell(row[col.rrn]) || ''),
      cardType: String(cleanCell(row[col.cardType]) || ''),
      cardNo,
      last4: /(\d{4})\s*$/.exec(cardNo)?.[1] || '',
      auth: String(cleanCell(row[col.auth]) || ''),
      cents,
      commissionCents: col.commission >= 0 ? Math.abs(toCents(cleanCell(row[col.commission])) || 0) : 0,
      vatCents: col.vat >= 0 ? Math.abs(toCents(cleanCell(row[col.vat])) || 0) : 0,
      netCents: col.net >= 0 ? toCents(cleanCell(row[col.net])) || 0 : cents,
      order,
      orderRef,
      contract: contractFromReference(order) || contractFromReference(orderRef),
      arn: String(cleanCell(row[col.arn]) || '')
    });
  });
  if (!txns.length && !refunds.length) throw new Error('The payment-link report has no payments.');
  // v120: only refunds, no payment — the report has NO day of its own (its dates are the original payments). The import takes
  // the day from the other reports or the ARN, or asks (receipt-import.js); arnDay is what the ARNs say, '' when they differ.
  if (!txns.length) {
    const days = [...new Set(refunds.map(item => arnDate(item.arn)))];
    return { kind: 'link', fileName, date: '', dates: [], refundOnly: true, arnDay: days.length === 1 && days[0] >= refunds.map(item => item.originalDate).sort().pop() ? days[0] : '', txns, refunds, problems };
  }
  const dates = txns.map(txn => txn.date);
  return { kind: 'link', fileName, date: mostCommon(dates), dates: [...new Set(dates)].sort(), txns, refunds, problems };
}

// ---------------------------------------------------------------------------
// 3. Bank POS report (Network International PDF)
// ---------------------------------------------------------------------------
async function pdfLines(pdf) {
  const pages = [];
  for (let number = 1; number <= pdf.numPages; number += 1) {
    const page = await pdf.getPage(number);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const items = content.items
      .filter(item => String(item.str).trim())
      .map(item => ({ str: String(item.str).trim(), x: item.transform[4], y: viewport.height - item.transform[5] }));
    items.sort((a, b) => a.y - b.y || a.x - b.x);
    const lines = [];
    items.forEach(item => {
      const line = lines.find(existing => Math.abs(existing.y - item.y) <= 3);
      if (line) line.items.push(item); else lines.push({ y: item.y, items: [item] });
    });
    lines.forEach(line => { line.items.sort((a, b) => a.x - b.x); line.text = line.items.map(item => item.str).join(' ').replace(/\s+/g, ' '); });
    pages.push(lines.map(line => line.text));
    page.cleanup?.();
  }
  return pages.flat();
}

export function isBankPosText(lines) {
  const text = lines.slice(0, 60).join('\n');
  return /MERCHANT TRANSACTION REPORT/i.test(text) && /(TRXN|TRAN)\s*(TYPE|AMT)|GRAND TOTAL/i.test(lines.join('\n'));
}

const NUM = '-?[\\d,]+\\.\\d{2}';
const BANK_ROW = new RegExp(`^(\\d{2}/\\d{2}(?:/\\d{2,4})?)\\s+(\\S+)\\s+(\\d{4,6}X+\\d{4})\\s+([A-Z_]+)\\s+(\\S+)\\s+(\\S+)\\s+(${NUM})\\s+(${NUM})\\s+(${NUM})\\s+(${NUM})\\s+(${NUM})\\s*(.*)$`);

// v106: extra charges of the bank on the report (no card): FRAUD_SHIELD, SLICE_FEE, VAT_SLICE_FEE, … The date may sit
// on the line before ("14/11 * *") when the type is wrapped onto the next line.
// v127: any name of a charge is accepted (letters, digits, spaces, - / & .), also with a terminal instead of the first *.
const BANK_FEE_ROW = new RegExp(`^(?:(\\d{2}/\\d{2}(?:/\\d{2,4})?)\\s+\\S+\\s+\\*\\s+)?([A-Z][A-Z0-9_&/.\\- ]{2,}?)\\s+(\\*|\\d{6,}\\S*)\\s+(\\S+)\\s+(${NUM})\\s+(${NUM})\\s+(${NUM})\\s+(${NUM})\\s+(${NUM})\\s*\\*?\\s*$`);
const BANK_FEE_DATE = /^(\d{2}\/\d{2}(?:\/\d{2,4})?)\s+\*\s+\*\s*$/;
export function bankChargeLabel(type) {
  const t = String(type || '').toUpperCase().replace(/[\s_]+/g, '_').replace(/_+$/, ''), vat = /^VAT_/.test(t), base = t.replace(/^VAT_(ON_)?/, '');
  const name = base.toLowerCase().split('_').filter(Boolean).join(' ').replace(/\b(vis|bnpl|pos|msf|dcc|pwcb|mdr|pci|cbk)\b/g, x => x.toUpperCase()).replace(/^./, c => c.toUpperCase());
  return vat ? `VAT on ${name.toLowerCase()}` : name;
}

/* v127: the amounts in the summary at the end of the report ("LOAN INSTALLMENT RECOVERY: -500.00"). Everything that is not a
   sale, commission, VAT on commission or the net is a possible other deduction (−) or credit (+). */
const SUMMARY_OWN = /TOTAL (VALUE )?OF (POS TRANSACTIONS|COMMISSION|VAT)\b|NET PAYABLE|SUSPENDED/i;
function bankSummaryItems(lines) {
  const out = [], at = lines.findIndex(line => /GRAND TOTAL/i.test(line)); if (at < 0) return out;
  lines.slice(at).forEach(line => {
    const m = new RegExp(`^([A-Z][A-Z0-9 _()&/.\\-]{3,}?)\\s*:?\\s+(${NUM})$`).exec(line.trim()); if (!m || SUMMARY_OWN.test(m[1])) return;
    const cents = toCents(m[2]); if (!cents) return;
    const type = m[1].trim().replace(/^GRAND TOTAL (VALUE )?OF\s+|^VALUE OF\s+/i, '').replace(/\s+TRANSACTIONS$/i, '').replace(/^VAT ON\s+/i, 'VAT_').replace(/[\s_]+/g, '_').toUpperCase();
    out.push({ type, label: bankChargeLabel(type), cents: -cents });   // + = deducted, − = given
  });
  return out;
}
/* the items that together are exactly the missing amount (a report can print one amount under two headings) */
function pickItems(items, gap) {
  const total = items.reduce((sum, item) => sum + item.cents, 0); if (total === gap) return items; if (items.length > 14) return null;
  let best = null; for (let mask = 1; mask < (1 << items.length); mask += 1) { const set = items.filter((_, i) => mask & (1 << i)); if (set.reduce((sum, item) => sum + item.cents, 0) === gap && (!best || set.length < best.length)) best = set; } return best;
}

export function parseBankPosLines(lines, fileName = '') {
  if (!isBankPosText(lines)) throw new Error('This is not a bank POS merchant transaction report.');
  const all = lines.join('\n');
  const from = /FROM\s+(\d{1,2}\/\d{1,2}\/\d{4})/i.exec(all)?.[1] || '';
  const to = /TO\s+(\d{1,2}\/\d{1,2}\/\d{4})/i.exec(all)?.[1] || from;
  const fromIso = toIsoDate(from);
  const year = Number(fromIso.slice(0, 4)) || undefined;
  const grab = regex => { const match = regex.exec(all); return match ? toCents(match[1]) : null; };
  const txns = [], charges = [];
  let feeDate = '';
  lines.forEach(line => {
    const fd = BANK_FEE_DATE.exec(line.trim());
    if (fd) { feeDate = fd[1]; return; }
    const fm = !BANK_ROW.test(line.trim()) && BANK_FEE_ROW.exec(line.trim());
    if (fm && !/^(SALES|REFUND|REVERSAL|SALE)$/.test(fm[2])) {
      const [, dText, type, ref, auth, amount, msf, fee, vat, net] = fm;
      const total = Math.abs(toCents(net));
      if (total) charges.push({ date: toIsoDate(dText || feeDate, year), type, label: bankChargeLabel(type), ref: ref === '*' ? '' : ref, auth: auth === '*' ? '' : auth,
        cents: Math.abs(toCents(amount)) + Math.abs(toCents(msf)) + Math.abs(toCents(fee)), vatCents: Math.abs(toCents(vat)), totalCents: total, credit: toCents(net) > 0 });
      feeDate = '';
      return;
    }
    const match = BANK_ROW.exec(line.trim());
    if (!match) return;
    const [, dateText, terminal, card, type, arn, auth, amount, msf, fee, vat, net, desc] = match;
    // Refund lines carry the ORIGINAL transaction date (dd/mm, no year): a date after the
    // report date belongs to the previous year.
    // v127: a card line that is no sale, refund or reversal (chargeback, adjustment, fee…) is a deduction, never a refund to a customer
    if (toCents(amount) < 0 && !/SALE|PURCH|REFUND|REV|VOID|CREDIT|RETURN|PWCB|CASH/.test(type)) {
      charges.push({ date: toIsoDate(dateText, year), type, label: `${bankChargeLabel(type)} · card ****${card.slice(-4)}`, ref: arn, auth, cents: Math.abs(toCents(amount)), vatCents: Math.abs(toCents(vat)), totalCents: Math.abs(toCents(net)), credit: toCents(net) > 0, onCard: true });
      return;
    }
    let date = toIsoDate(dateText, year);
    if (date && fromIso && date > toIsoDate(to || from) && !/\/\d{2,4}$/.test(dateText.slice(3))) date = toIsoDate(dateText, (year || 0) - 1);
    txns.push({
      source: 'pos',
      date,
      terminal,
      cardNo: card,
      bin: /^(\d{4,6})/.exec(card)?.[1] || '',
      last4: /(\d{4})$/.exec(card)?.[1] || '',
      type,
      arn,
      auth,
      cents: toCents(amount),
      commissionCents: Math.abs(toCents(msf)) + Math.abs(toCents(fee)),
      vatCents: Math.abs(toCents(vat)),
      netCents: toCents(net),
      feeCents: toCents(amount) - toCents(net), // signed: a refund gives the fee back (negative)
      desc: desc.trim()
    });
  });
  if (!txns.length) throw new Error('No transactions were found in the bank POS report.');
  const totals = {
    count: grab(/GRAND TOTAL OF POS TRANSACTIONS\s*:?\s*(\d+)/i) != null ? Number(/GRAND TOTAL OF POS TRANSACTIONS\s*:?\s*(\d+)/i.exec(all)[1]) : null,
    grossCents: grab(new RegExp(`GRAND TOTAL VALUE OF POS TRANSACTIONS\\s*:?\\s*(${NUM})`, 'i')),
    commissionCents: grab(new RegExp(`GRAND TOTAL VALUE OF COMMISSION\\s*:?\\s*(${NUM})`, 'i')),
    vatCents: grab(new RegExp(`GRAND TOTAL VALUE OF VAT\\s*:?\\s*(${NUM})`, 'i')),
    netCents: grab(new RegExp(`NET PAYABLE\\s*/?\\s*RECEIVABLE\\s*:?\\s*(${NUM})`, 'i'))
  };
  const sumCents = txns.reduce((sum, txn) => sum + txn.cents, 0);
  const problems = [];
  if (totals.grossCents != null && totals.grossCents !== sumCents && totals.grossCents !== sumCents - charges.filter(c => c.onCard).reduce((sum, c) => sum + (c.credit ? -c.cents : c.cents), 0)) {
    problems.push(`Transactions add up to ${(sumCents / 100).toFixed(2)} but the report total is ${(totals.grossCents / 100).toFixed(2)}.`);
  }
  const onCard = charges.filter(c => c.onCard);
  if (totals.count != null && totals.count !== txns.length && totals.count !== txns.length + onCard.length) problems.push(`The report lists ${totals.count} transactions but ${txns.length} were read.`);

  // A sale and its reversal (same card, reference and amount) cancel each other out.
  txns.forEach(txn => { txn.voided = false; });
  txns.filter(txn => /REV|VOID|REFUND/i.test(txn.type) || txn.cents < 0).forEach(reversal => {
    const sale = txns.find(txn => !txn.voided && txn !== reversal && txn.cents === -reversal.cents && txn.cardNo === reversal.cardNo && (txn.arn === reversal.arn || txn.auth === reversal.auth));
    if (sale) { sale.voided = true; reversal.voided = true; sale.pair = reversal; reversal.pair = sale; }
  });
  // Refunds / reversals of earlier sales: money paid back to customers' cards.
  txns.forEach(txn => {
    txn.refund = !txn.voided && txn.cents < 0;
    if (txn.refund) txn.refundKind = /REV/i.test(txn.type) ? 'reversal' : 'refund';
  });
  const merchantNo = /Merchant No\s*:?\s*(\d+)/i.exec(all)?.[1] || '';
  const header = {
    merchantName: /Address\s*:?\s*([^\n]+)/i.exec(all)?.[1]?.trim() || '',
    chainId: /Chain ID\s*:?\s*(\d+)/i.exec(all)?.[1] || ''
  };
  // v106: what the bank deducted besides the sales charges. Lines first; anything the totals show on top (a deduction
  // printed only in the summary) is kept as "Other bank deduction" so the figures always add up to NET PAYABLE.
  const signed = c => (c.credit ? -c.totalCents : c.totalCents);
  const txnNet = txns.reduce((sum, txn) => sum + txn.netCents, 0);
  let extraCents = charges.reduce((sum, c) => sum + signed(c), 0);
  if (totals.netCents != null) {
    let gap = txnNet - extraCents - totals.netCents;
    if (Math.abs(gap) >= 1) {
      // v127: named after the summary line of the report; what its lines already gave is left out
      const seen = new Map(); charges.forEach(c => { const k = c.type.replace(/[\s_]+/g, '_'); seen.set(k, (seen.get(k) || 0) + signed(c)); });
      const open = bankSummaryItems(lines).map(item => ({ ...item, cents: item.cents - (seen.get(item.type) || 0) })).filter(item => item.cents), set = pickItems(open, gap);
      (set || []).forEach(item => { charges.push({ date: fromIso, type: item.type, label: item.label, ref: '', auth: '', cents: Math.abs(item.cents), vatCents: 0, totalCents: Math.abs(item.cents), credit: item.cents < 0, summary: true }); extraCents += item.cents; });
      if (set) gap = 0;
    }
    if (Math.abs(gap) >= 1) {
      charges.push({ date: fromIso, type: 'OTHER', label: gap > 0 ? 'Other deduction (not named in the report)' : 'Other credit (not named in the report)', ref: '', auth: '', cents: gap, vatCents: 0, totalCents: Math.abs(gap), credit: gap < 0, fromTotals: true });
      extraCents += gap;
    }
  }
  totals.extraCents = extraCents;
  return { kind: 'bank', fileName, date: fromIso, dateTo: toIsoDate(to), merchantNo, header, txns, totals, sumCents, charges, extraCents, refunds: txns.filter(txn => txn.refund), problems };
}

export async function parseBankPosPdf(pdf, fileName = '') {
  return parseBankPosLines(await pdfLines(pdf), fileName);
}

export async function isBankPosPdf(pdf) {
  const page = await pdf.getPage(1);
  const content = await page.getTextContent();
  const text = content.items.map(item => item.str).join(' ');
  return /MERCHANT TRANSACTION REPORT/i.test(text);
}

// Card scheme from the first digit(s) of a masked card number.
export function cardBrand(cardNo) {
  const digits = String(cardNo || '').replace(/\D/g, '');
  if (/^4/.test(digits)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'Mastercard';
  if (/^3[47]/.test(digits)) return 'American Express';
  if (/^(6011|65|64[4-9])/.test(digits)) return 'Discover';
  if (/^(30|36|38)/.test(digits)) return 'Diners Club';
  if (/^35/.test(digits)) return 'JCB';
  if (/^62/.test(digits)) return 'UnionPay';
  return 'Card';
}

// ---------------------------------------------------------------------------
// Reconciliation
// ---------------------------------------------------------------------------

// Subset of vouchers whose sum is within `tolerance` cents of `target`, closest first
// (used only after an exact match failed: fils differences between systems).
function findNearSubset(vouchers, target, tolerance) {
  if (!tolerance) return null;
  const list = vouchers.slice(0, 16);
  let best = null;
  let bestGap = tolerance + 1;
  const search = (index, sum, chosen) => {
    if (chosen.length) {
      const gap = Math.abs(sum - target);
      if (gap < bestGap) { bestGap = gap; best = chosen.slice(); }
    }
    if (index >= list.length || bestGap === 0) return;
    chosen.push(list[index]);
    search(index + 1, sum + list[index].cents, chosen);
    chosen.pop();
    search(index + 1, sum, chosen);
  };
  search(0, 0, []);
  return best && bestGap <= tolerance ? best : null;
}

// Subset of vouchers whose totals add up exactly to `target` (small sets, exact search).
function findSubset(vouchers, target) {
  const total = vouchers.reduce((sum, voucher) => sum + voucher.cents, 0);
  if (total === target) return vouchers.slice();
  const list = vouchers.slice(0, 18);
  const n = list.length;
  let best = null;
  const search = (index, sum, chosen) => {
    if (best) return;
    if (sum === target && chosen.length) { best = chosen.slice(); return; }
    if (index >= n) return;
    chosen.push(list[index]);
    search(index + 1, sum + list[index].cents, chosen);
    chosen.pop();
    search(index + 1, sum, chosen);
  };
  if (n <= 18) search(0, 0, []);
  return best;
}

const sumCents = list => list.reduce((sum, item) => sum + (item.cents || 0), 0);

function groupBy(list, keyOf) {
  const map = new Map();
  list.forEach(item => {
    const key = keyOf(item);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item);
  });
  return map;
}

function makeEntry(channel, vouchers, extra = {}) {
  const first = vouchers[0];
  const columns = {};
  vouchers.forEach(voucher => Object.entries(voucher.columns).forEach(([field, cents]) => { columns[field] = (columns[field] || 0) + cents; }));
  const names = vouchers.map(voucher => voucher.customer).filter(Boolean);
  const name = names.sort((a, b) => a.length - b.length)[0] || first.customer || '';
  const last4 = vouchers.find(voucher => voucher.last4)?.last4 || '';
  const brand = vouchers.find(voucher => voucher.brand)?.brand || '';
  const ref = vouchers.find(voucher => voucher.ref)?.ref || '';
  const lines = vouchers.flatMap(voucher => voucher.lines);
  return {
    key: `${channel}:${vouchers.map(voucher => voucher.voucher).join('+')}`,
    channel,
    date: first.date,
    name,
    contract: first.contract,
    vehicle: first.vehicle,
    vouchers: vouchers.map(voucher => voucher.voucher),
    // a voucher split over two payments (two cards / methods): which part this row holds, e.g. {"RCV-1": "2/2"}
    parts: Object.fromEntries(vouchers.filter(voucher => voucher.part).map(voucher => [voucher.voucher, voucher.part])),
    last4,
    brand,
    ref,
    columns,
    cents: sumCents(vouchers),
    others: lines.filter(line => line.field === 'others').map(line => line.description),
    notes: [],
    ...extra
  };
}

const STATUS_RANK = { unmatched: 3, unknown: 3, unverified: 2, matched: 1 };
const customerKey = name => String(name || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

// The card / transfer a row stands for: the card digits of the matched bank / link transaction (the real card), else
// Caryaati's digits; for a transfer its reference. '' = not known (joins the customer's only known card / reference).
export function entryIdentity(entry) {
  if (entry.channel === 'bank') return String(entry.ref || '').toUpperCase();
  const matched = (entry.matches?.length ? entry.matches : entry.match ? [entry.match] : []).map(match => String(match?.last4 || '')).find(Boolean);
  return matched || entry.last4 || '';
}

// One Received row per customer, day, payment channel AND card (or transfer reference). Rent, VAT, deposit… paid
// with the same card through the same channel are combined in the matching columns of one row; a second card, a
// payment link next to a card-machine payment, or a second transfer get their own row. Never merged by name alone.
export function mergeByCustomer(entries) {
  const buckets = new Map();
  const out = [];
  const order = [];
  entries.forEach(entry => {
    if (entry.channel === 'unknown' || entry.twin) { order.push(entry); return; }   // v106: a suspected double posting stays its own row
    const key = `${entry.date}|${entry.channel}|${customerKey(entry.name) || entry.contract}`;
    if (!buckets.has(key)) { buckets.set(key, []); order.push(key); }
    buckets.get(key).push(entry);
  });
  order.forEach(item => {
    if (typeof item !== 'string') { out.push(item); return; }
    const list = buckets.get(item);
    const known = [...new Set(list.map(entryIdentity).filter(Boolean))];
    const groups = new Map();
    list.forEach(entry => {
      // no digits / reference: part of the customer's only known card (or transfer); with several, kept on its own
      const id = entryIdentity(entry) || (known.length === 1 ? known[0] : '');
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(entry);
    });
    groups.forEach(group => {
      group.forEach(entry => { entry.matches = entry.matches?.length ? entry.matches.slice() : entry.match ? [entry.match] : []; });
      out.push(group.reduce(mergeInto));
    });
  });
  return out;
}

function mergeInto(into, entry) {
  into.vouchers = [...into.vouchers, ...entry.vouchers.filter(voucher => !into.vouchers.includes(voucher))];
  Object.entries(entry.parts || {}).forEach(([voucher, part]) => { into.parts = into.parts || {}; into.parts[voucher] = into.parts[voucher] ? `${into.parts[voucher]}+${part}` : part; });
  Object.entries(entry.columns).forEach(([field, cents]) => { into.columns[field] = (into.columns[field] || 0) + cents; });
  into.cents += entry.cents;
  into.others = [...into.others, ...entry.others];
  into.notes = [...into.notes, ...entry.notes];
  into.matches.push(...(entry.matches?.length ? entry.matches : entry.match ? [entry.match] : []));
  if (!into.match && entry.match) into.match = entry.match;
  if ((STATUS_RANK[entry.status] || 0) > (STATUS_RANK[into.status] || 0)) into.status = entry.status;
  into.split = into.split || entry.split;
  if (entry.smallDiff) into.smallDiff = (into.smallDiff || 0) + entry.smallDiff;
  into.contracts = [...new Set([...(into.contracts || [into.contract]), entry.contract].filter(Boolean))];
  into.cards = [...new Set([...(into.cards || [into.last4]), entry.last4].filter(Boolean))];
  into.refs = [...new Set([...(into.refs || [into.ref]), entry.ref].filter(Boolean))];
  if (!into.last4 && entry.last4) into.last4 = entry.last4;
  if (!into.ref && entry.ref) into.ref = entry.ref;
  into.matchedBy = into.matchedBy || entry.matchedBy;
  into.key = `${into.key}|${entry.key}`;
  into.merged = (into.merged || 1) + 1;
  return into;
}

/**
 * @param {{caryaati?, link?, bank?}} reports parsed reports (any may be missing)
 * @returns reconciliation result: entries to add, matches, exceptions and totals
 */
// leftover: how a Caryaati card posting that is NOT found in the added report(s) is entered when a report is missing —
//   'link' or 'card'. Default: bank report only → 'link' (not a card-machine sale, so it was a payment link);
//   link report only → 'link' (no bank report = no card-machine sales, e.g. Sunday); no report → 'card'.
//   With both reports such a posting stays 'card' and is flagged red (not found in either report).
export function defaultLeftover({ link = null, bank = null } = {}) { return (bank && !link) || (link && !bank) ? 'link' : 'card'; }
export function reconcile({ caryaati = null, link = null, bank = null, tolerance = 100, leftover = null }) {
  const leftoverAs = (link && bank) ? 'card' : (leftover || defaultLeftover({ link, bank }));
  const result = {
    date: caryaati?.date || link?.date || bank?.date || '',
    entries: [],
    exceptions: [],
    cash: { cents: 0, vouchers: [] },
    link: { report: Boolean(link), matched: [], unmatched: [] },
    pos: { report: Boolean(bank), matched: [], unmatched: [], voided: [] },
    warnings: [],
    blockers: [],   // v108: reports of different days — nothing may be added or saved
    refunds: bank ? bank.refunds || bank.txns.filter(txn => txn.refund) : [],
    // v105: refunds of the payment-link report (the provider takes their NET out of the link payout)
    linkRefunds: link ? link.refunds || [] : []
  };
  const refundTotals = {
    refunds: result.refunds.reduce((sum, txn) => sum - txn.cents, 0),
    refundsFeesReturned: result.refunds.reduce((sum, txn) => sum - txn.feeCents, 0),
    refundsNet: result.refunds.reduce((sum, txn) => sum - txn.netCents, 0),
    refundsCount: result.refunds.length,
    linkRefunds: result.linkRefunds.reduce((sum, txn) => sum - txn.cents, 0),
    linkRefundsNet: result.linkRefunds.reduce((sum, txn) => sum + Math.abs(Number(txn.netCents) || 0), 0),
    linkRefundsCount: result.linkRefunds.length
  };
  if (!caryaati) { result.totals = refundTotals; return result; }

  const vouchers = caryaati.vouchers;
  const card = vouchers.filter(voucher => voucher.method === 'card');
  const used = new Set();
  const free = list => list.filter(voucher => !used.has(voucher));
  const aed = cents => `AED ${(cents / 100).toFixed(2)}`;
  // Matched with a few fils difference: flagged yellow, not as an error.
  const noteSmallDiff = (entry, txn, source) => {
    const diff = entry.cents - txn.cents;
    if (!diff) return;
    entry.smallDiff = diff;
    entry.notes.push(`Small difference ${diff > 0 ? '+' : '−'}${(Math.abs(diff) / 100).toFixed(2)}: Caryaati ${aed(entry.cents)}, ${source === 'pos' ? 'bank' : 'link report'} ${aed(txn.cents)}.`);
    result.exceptions.push({
      key: `small:${source}:${txn.auth || txn.rrn || ''}:${txn.cents}`,
      kind: 'small-diff', severity: 'small', cents: diff,
      title: `Small difference ${diff > 0 ? '+' : '−'}${(Math.abs(diff) / 100).toFixed(2)} · ${entry.name}`,
      detail: `CN ${entry.contract} · ****${txn.last4 || entry.last4 || '----'} · Caryaati ${aed(entry.cents)} vs ${source === 'pos' ? 'bank POS' : 'payment link'} ${aed(txn.cents)}`
    });
  };

  // Cash: reported only (entered manually in Received).
  const cashVouchers = vouchers.filter(voucher => voucher.method === 'cash');
  result.cash = { cents: sumCents(cashVouchers), vouchers: cashVouchers, customers: new Set(cashVouchers.map(voucher => voucher.contract || voucher.customer)).size };

  // 1) Payment links: contract number in the order id, then card digits, then amount.
  const pendingLinks = [];
  if (link) {
    const order = link.txns.slice().sort((a, b) => b.cents - a.cents);
    order.forEach(txn => {
      let chosen = null;
      const byContract = txn.contract ? free(card).filter(voucher => voucher.contract === txn.contract) : [];
      const sameCard = byContract.filter(voucher => !txn.last4 || !voucher.last4 || voucher.last4 === txn.last4);
      chosen = findSubset(sameCard, txn.cents) || findSubset(byContract, txn.cents);
      if (!chosen && txn.last4) {
        const byCard = free(card).filter(voucher => voucher.last4 === txn.last4);
        for (const group of groupBy(byCard, voucher => voucher.contract).values()) {
          chosen = findSubset(group, txn.cents);
          if (chosen) break;
        }
      }
      // Fils difference between Caryaati and the link report (same contract only).
      if (!chosen && byContract.length) chosen = findNearSubset(byContract, txn.cents, tolerance);
      if (chosen) {
        chosen.forEach(voucher => used.add(voucher));
        const how = [txn.contract && chosen[0].contract === txn.contract ? 'contract' : '', txn.last4 && chosen.some(voucher => voucher.last4 === txn.last4) ? 'card digits' : '', 'amount'].filter(Boolean);
        const entry = makeEntry('link', chosen, { status: 'matched', match: txn, matchedBy: how });
        noteSmallDiff(entry, txn, 'link');
        if (txn.date && entry.date && txn.date !== entry.date) entry.notes.push(`Link paid on ${txn.date.split('-').reverse().join('/')}, posted in Caryaati on ${entry.date.split('-').reverse().join('/')}.`);
        if (txn.last4 && entry.last4 && txn.last4 !== entry.last4) entry.notes.push(`Card digits differ: link ****${txn.last4}, Caryaati ****${entry.last4}.`);
        result.entries.push(entry);
        result.link.matched.push({ txn, entry });
      } else {
        pendingLinks.push(txn); // retried after the card-machine matching (split postings)
      }
    });
  }

  // v105: one Caryaati posting paid with SEVERAL payment-link payments of the same card (e.g. 730 + 270 = 1,000 for a
  // deposit). The card digits decide which customer: a posting with the same digits first; a posting without digits
  // only when it is the only one that fits.
  const takeLinks = (txns, chosen, how, note) => {
    chosen.forEach(voucher => used.add(voucher));
    const entry = makeEntry('link', chosen, { status: 'matched', match: txns[0], matches: txns.slice(), matchedBy: how });
    if (!entry.last4 && txns[0].last4) { entry.last4 = txns[0].last4; entry.notes.push(`Caryaati has no card digits — card ****${txns[0].last4} from the link report.`); }
    if (note) entry.notes.push(note);
    if (txns.length === 1) noteSmallDiff(entry, txns[0], 'link');
    result.entries.push(entry);
    txns.forEach(txn => { const i = pendingLinks.indexOf(txn); if (i >= 0) pendingLinks.splice(i, 1); });
    result.link.matched.push({ txn: txns[0], txns: txns.slice(), entries: 1 });
  };
  const linkSplits = noDigits => {
    [...groupBy(pendingLinks.filter(txn => txn.last4), txn => txn.last4).values()].filter(list => list.length > 1).forEach(list => {
      const last4 = list[0].last4;
      const pool = free(card).filter(voucher => (noDigits ? !voucher.last4 : voucher.last4 === last4));
      const fits = [];
      for (const group of groupBy(pool, voucher => voucher.contract).values()) {
        const left = list.filter(txn => pendingLinks.includes(txn));
        const pays = left.length > 1 ? findSubset(left, sumCents(group)) : null;
        if (pays && pays.length > 1) fits.push([group, pays]);
      }
      // with digits: the first fitting contract of that card; without digits: only when exactly one contract fits
      const pick = noDigits ? (fits.length === 1 ? fits[0] : null) : fits[0];
      if (pick) takeLinks(pick[1], pick[0], ['card digits', 'several payments', 'amount'], `Paid with ${pick[1].length} payment-link payments of card ****${last4}: ${pick[1].map(t => (t.cents / 100).toFixed(2)).join(' + ')}.`);
    });
  };
  if (link) linkSplits(false);

  // 2) Bank POS (card machine): card digits + amount, per contract first.
  if (bank) {
    const live = bank.txns.filter(txn => !txn.voided);
    result.pos.voided = bank.txns.filter(txn => txn.voided && txn.cents > 0);
    live.slice().sort((a, b) => b.cents - a.cents).forEach(txn => {
      if (txn.cents <= 0) return; // refunds / reversals of earlier days: see result.refunds
      let chosen = null;
      const pool = free(card).filter(voucher => voucher.last4 === txn.last4 && !voucher.viaLink);
      const groups = [...groupBy(pool, voucher => voucher.contract).values()].sort((a, b) => Math.abs(sumCents(a) - txn.cents) - Math.abs(sumCents(b) - txn.cents));
      for (const group of groups) { chosen = findSubset(group, txn.cents); if (chosen) break; }
      if (!chosen) chosen = findSubset(pool, txn.cents);
      // Fils difference: same card digits, per contract, within the tolerance.
      if (!chosen) for (const group of groups) { chosen = findNearSubset(group, txn.cents, tolerance); if (chosen) break; }
      if (chosen) {
        chosen.forEach(voucher => used.add(voucher));
        const entry = makeEntry('card', chosen, { status: 'matched', match: txn, matchedBy: ['card digits', 'amount'] });
        noteSmallDiff(entry, txn, 'pos');
        result.entries.push(entry);
        result.pos.matched.push({ txn });
      } else {
        result.pos.unmatched.push(txn);
        const near = free(card).filter(voucher => voucher.last4 === txn.last4);
        result.exceptions.push({ key: `pos:${txn.auth}:${txn.cents}:${txn.last4}`, kind: 'pos-unmatched', severity: 'error', txn, cents: txn.cents, title: `Bank POS payment not found in Caryaati`, detail: `AED ${(txn.cents / 100).toFixed(2)} · card ${txn.bin}…${txn.last4} · auth ${txn.auth}${near.length ? ` · Caryaati has ****${txn.last4} for AED ${(sumCents(near) / 100).toFixed(2)}` : ''}` });
      }
    });
  }

  // 2a) Bank POS sales still unmatched after card digits + amount:
  //   - one Caryaati posting paid with SEVERAL swipes of the same card (e.g. 1,000.00 + 669.40 = 1,669.40);
  //   - Caryaati posting WITHOUT card digits (****----) or with MISTYPED digits: matched by amount when exactly one
  //     posting (per contract) fits and no other bank sale / link payment has the same amount. The card digits
  //     are then taken from the bank report, so the Received row gets the card, the auth code and the ARN.
  if (bank && result.pos.unmatched.length) {
    const takePos = (txns, chosen, how, note) => {
      chosen.forEach(voucher => used.add(voucher));
      const entry = makeEntry('card', chosen, { status: 'matched', match: txns[0], matches: txns.slice(), matchedBy: how });
      if (!entry.last4 || entry.last4 !== txns[0].last4) { if (entry.last4) entry.notes.push(`Card digits differ: Caryaati ****${entry.last4}, bank ****${txns[0].last4} — the bank digits are used.`); entry.last4 = txns[0].last4; entry.cards = [txns[0].last4]; }
      if (note) entry.notes.push(note);
      if (txns.length === 1) noteSmallDiff(entry, txns[0], 'pos');
      result.entries.push(entry);
      txns.forEach(txn => {
        result.pos.matched.push({ txn });
        result.pos.unmatched = result.pos.unmatched.filter(t => t !== txn);
        result.exceptions = result.exceptions.filter(x => !(x.kind === 'pos-unmatched' && x.txn === txn));
      });
    };
    // several swipes of one card for one posting
    [...groupBy(result.pos.unmatched.slice(), txn => txn.last4).values()].filter(list => list.length > 1).forEach(list => {
      const pool = free(card).filter(voucher => !voucher.viaLink && (!voucher.last4 || voucher.last4 === list[0].last4));
      for (const group of groupBy(pool, voucher => voucher.contract).values()) {
        const swipes = findSubset(list.filter(txn => result.pos.unmatched.includes(txn)), sumCents(group));
        if (swipes && swipes.length > 1) {
          takePos(swipes, group, ['card digits', 'several swipes', 'amount'], `Paid with ${swipes.length} swipes of card ****${list[0].last4}: ${swipes.map(t => (t.cents / 100).toFixed(2)).join(' + ')}.`);
          break;
        }
      }
    });
    // no / mistyped card digits in Caryaati: amount only, unique
    const sameAmount = cents => result.pos.unmatched.filter(t => t.cents === cents).length + pendingLinks.filter(t => t.cents === cents).length;
    result.pos.unmatched.slice().sort((a, b) => b.cents - a.cents).forEach(txn => {
      if (sameAmount(txn.cents) > 1) return;
      const fits = pool => [...groupBy(pool, voucher => voucher.contract).values()].map(group => findSubset(group, txn.cents)).filter(Boolean);
      const noDigits = fits(free(card).filter(voucher => !voucher.viaLink && !voucher.last4));
      if (noDigits.length === 1) return takePos([txn], noDigits[0], ['amount', 'card digits from the bank'], `Caryaati has no card digits — matched by amount; card ****${txn.last4} from the bank report.`);
      if (noDigits.length) return;
      const otherDigits = fits(free(card).filter(voucher => !voucher.viaLink && voucher.last4 && voucher.last4 !== txn.last4));
      if (otherDigits.length === 1) takePos([txn], otherDigits[0], ['amount', 'card digits differ'], 'Matched by amount: please check the card digits in Caryaati.');
    });
  }

  // v105: link payments of one card for a posting WITHOUT card digits (only when exactly one posting fits)
  if (link) linkSplits(true);

  // v105: one posting paid with the SAME card partly by payment link and partly on the card machine (e.g. 730 by link +
  // 270 swiped): the posting is split into a link row and a card row (amounts per column in proportion), like a voucher
  // paid with two cards. Same card digits only.
  if (link && bank && pendingLinks.length && result.pos.unmatched.length) {
    const cut = (voucher, cents, n, of) => {
      const keys = Object.keys(voucher.columns), ratio = cents / voucher.cents; let acc = 0;
      const columns = {}; keys.forEach((k, i) => { const c = i === keys.length - 1 ? cents - acc : Math.round(voucher.columns[k] * ratio); columns[k] = c; acc += c; });
      return Object.assign({}, voucher, { cents, columns, part: `${n}/${of}`, splitFrom: voucher.voucher, lines: voucher.lines });
    };
    [...new Set(pendingLinks.map(txn => txn.last4).filter(Boolean))].forEach(last4 => {
      const links = pendingLinks.filter(txn => txn.last4 === last4), swipes = result.pos.unmatched.filter(txn => txn.last4 === last4);
      if (!links.length || !swipes.length) return;
      for (const voucher of free(card).filter(v => v.last4 === last4 && !v.part)) {
        const pays = findSubset([...links, ...swipes], voucher.cents);
        if (!pays) continue;
        const lp = pays.filter(t => t.source === 'link'), cp = pays.filter(t => t.source !== 'link');
        if (!lp.length || !cp.length) continue;
        const linkCents = sumCents(lp), a = cut(voucher, linkCents, 1, 2), b = cut(voucher, voucher.cents - linkCents, 2, 2);
        used.add(voucher);
        const note = `One posting paid with card ****${last4}: ${lp.map(t => (t.cents / 100).toFixed(2)).join(' + ')} by payment link and ${cp.map(t => (t.cents / 100).toFixed(2)).join(' + ')} on the card machine.`;
        const le = makeEntry('link', [a], { status: 'matched', match: lp[0], matches: lp, matchedBy: ['card digits', 'link + card machine', 'amount'], split: true });
        const ce = makeEntry('card', [b], { status: 'matched', match: cp[0], matches: cp, matchedBy: ['card digits', 'link + card machine', 'amount'], split: true });
        le.notes.push(note); ce.notes.push(note);
        result.entries.push(le, ce);
        lp.forEach(txn => { pendingLinks.splice(pendingLinks.indexOf(txn), 1); }); result.link.matched.push({ txn: lp[0], txns: lp, entries: 1 });
        cp.forEach(txn => { result.pos.matched.push({ txn }); result.pos.unmatched = result.pos.unmatched.filter(t => t !== txn); result.exceptions = result.exceptions.filter(x => !(x.kind === 'pos-unmatched' && x.txn === txn)); });
        break;
      }
    });
  }

  // 2b) Payment links still unmatched: one link payment may have been posted in Caryaati over
  //     several contracts (or under a different contract / card). Search the card postings
  //     left after the card-machine matching: first those related by contract, card digits or
  //     customer, then (amount only) any leftover card posting.
  pendingLinks.slice().forEach(txn => {
    // v105: card digits first — a posting with OTHER card digits is only used when no posting with the same digits or
    // without digits fits (and then flagged)
    const all = free(card);
    const fitsCard = voucher => !txn.last4 || !voucher.last4 || voucher.last4 === txn.last4;
    const pool = all.some(fitsCard) ? all.filter(fitsCard) : all;
    const norm = text => String(text || '').toUpperCase().replace(/[^A-Z]/g, '');
    const contractVouchers = txn.contract ? vouchers.filter(voucher => voucher.contract === txn.contract) : [];
    const customers = new Set(contractVouchers.map(voucher => norm(voucher.customer)).filter(Boolean));
    const related = pool.filter(voucher => (txn.contract && voucher.contract === txn.contract)
      || (txn.last4 && voucher.last4 === txn.last4)
      || customers.has(norm(voucher.customer)));
    let chosen = related.length ? findSubset(related, txn.cents) : null;
    let how = chosen ? ['related contract / card / customer', 'amount'] : null;
    if (!chosen) {   // one posting (or one contract's postings) with exactly this amount, nothing else the same
      const sameDigits = pool.filter(voucher => voucher.cents === txn.cents && txn.last4 && voucher.last4 === txn.last4);
      const singles = sameDigits.length ? sameDigits : pool.filter(voucher => voucher.cents === txn.cents);
      const sameLink = pendingLinks.filter(other => other.cents === txn.cents).length;
      if (singles.length === 1 && sameLink === 1) { chosen = singles; how = ['amount only']; }
    }
    if (!chosen && pool.length && pool.length <= 18) {
      chosen = findSubset(pool, txn.cents);
      how = chosen ? ['amount only'] : null;
    }
    if (!chosen) {
      result.link.unmatched.push(txn);
      result.exceptions.push({ key: `link:${txn.rrn || txn.order}:${txn.cents}`, kind: 'link-unmatched', severity: 'error', txn, cents: txn.cents, title: `Payment link ${txn.order || txn.rrn} not found in Caryaati`, detail: `AED ${(txn.cents / 100).toFixed(2)} · card ****${txn.last4 || '----'} · ${txn.date}${txn.contract ? ` · contract ${txn.contract}` : ''}` });
      return;
    }
    chosen.forEach(voucher => used.add(voucher));
    const groups = [...groupBy(chosen, voucher => voucher.contract || voucher.customer).values()];
    const label = txn.order || txn.rrn;
    const parts = groups.map(group => `${group[0].contract || group[0].customer} (${(sumCents(group) / 100).toFixed(2)})`);
    groups.forEach(group => {
      const entry = makeEntry('link', group, { status: 'matched', match: txn, matchedBy: how, split: groups.length > 1 });
      if (!entry.last4 && txn.last4) { entry.last4 = txn.last4; entry.notes.push(`Caryaati has no card digits — card ****${txn.last4} from the link report.`); }
      entry.notes.push(groups.length > 1
        ? `Part of one payment-link payment ${label} of AED ${(txn.cents / 100).toFixed(2)}, posted over ${groups.length} contracts: ${parts.join(', ')}.`
        : `Payment link ${label} (contract ${txn.contract || '—'}) was posted in Caryaati under contract ${entry.contract}.`);
      if (how[0] === 'amount only') entry.notes.push('Matched by amount only: please check.');
      result.entries.push(entry);
    });
    result.link.matched.push({ txn, entries: groups.length });
    result.exceptions.push({
      key: `linksplit:${txn.rrn || txn.order}:${txn.cents}`,
      kind: groups.length > 1 ? 'link-split' : 'link-other-contract',
      severity: how[0] === 'amount only' ? 'warn' : 'info',
      txn,
      cents: txn.cents,
      title: groups.length > 1
        ? `Payment link ${label} was posted over ${groups.length} contracts`
        : `Payment link ${label} was posted under another contract`,
      detail: `AED ${(txn.cents / 100).toFixed(2)} · card ****${txn.last4 || '----'}${txn.contract ? ` · link contract ${txn.contract}` : ''} · Caryaati: ${parts.join(', ')}${how[0] === 'amount only' ? ' · matched by amount only' : ''}`
    });
  });

  // 3) Card postings not found in either report (still entered, flagged).
  const leftoverCard = free(card);
  groupBy(leftoverCard, voucher => `${voucher.contract}|${voucher.last4}`).forEach(group => {
    const viaLink = group.some(voucher => voucher.viaLink);
    const asLink = viaLink || (!(link && bank) && leftoverAs === 'link');
    const entry = makeEntry(asLink ? 'link' : 'card', group, { status: (link || bank) ? 'unmatched' : 'unverified' });
    entry.leftover = true;   // not matched with any report: the channel can be switched in the review
    // v106: the same customer, card and amount already matched to the ONE bank / link payment → most likely posted
    // twice in Caryaati (e.g. on an old contract and on the current one): a red check, not a quiet "payment link"
    const twin = entry.last4 && (link || bank) ? result.entries.find(other => other !== entry && other.status === 'matched' && other.last4 === entry.last4
      && other.cents === entry.cents && String(other.name || '').toUpperCase() === String(entry.name || '').toUpperCase()) : null;
    if (twin) {
      entry.notes.push(`Possibly posted twice in Caryaati: the ${bank ? 'bank' : 'link'} report has one payment of AED ${(entry.cents / 100).toFixed(2)} from card ****${entry.last4}, already matched to CN ${twin.contract} (${(twin.vouchers || []).join(', ')}).`);
      result.exceptions.push({ key: `car2:${entry.vouchers.join('+')}`, kind: 'caryaati-twice', severity: 'error', entry, cents: entry.cents,
        title: 'Posted twice in Caryaati? Only one payment in the report',
        detail: `${entry.name} · AED ${(entry.cents / 100).toFixed(2)} · card ****${entry.last4} · CN ${entry.contract} (${entry.vouchers.join(', ')}) and CN ${twin.contract} (${(twin.vouchers || []).join(', ')}) — the report has one payment` });
    }
    if (twin) {
      entry.status = 'unmatched'; entry.channel = twin.channel; entry.twin = true;   // shown in red, same channel as its twin
    } else if (asLink && !viaLink && !(link && bank)) {
      entry.status = 'unverified';
      entry.notes.push(bank
        ? 'Not in the bank POS report (so not a card-machine sale) and no payment-link report was added → entered as Payment link.'
        : link ? 'Not in the payment-link report; no bank POS report was added (no card-machine sales) → entered as Payment link. Please check it.'
          : 'No payment-link or bank POS report was added → entered as Payment link (as chosen).');
      if (link || bank) result.exceptions.push({ key: `car:${entry.vouchers.join('+')}`, kind: 'caryaati-as-link', severity: 'warn', entry, cents: entry.cents, title: `Entered as Payment link: ${link ? 'not in the link report' : 'not in the bank report'}`, detail: `${entry.name} · CN ${entry.contract} · ****${entry.last4 || '----'} · AED ${(entry.cents / 100).toFixed(2)}` });
    } else if (!asLink && !link && !bank) {
      entry.notes.push('No payment-link or bank POS report was added → entered as Card machine (as chosen).');
    } else if (link && !bank) {
      // No bank POS report (e.g. Sunday: no card-machine sales, only payment links). A card posting that is not in the
      // link report may be a card-machine sale: flagged amber, not red; the bank report can be imported later and
      // completes the Received row (auth / ARN / card digits).
      entry.status = 'unverified';
      entry.notes.push('Not in the payment-link report. No bank POS report was added — if this was a card-machine sale, import that day\'s bank report later to complete it.');
      result.exceptions.push({ key: `car:${entry.vouchers.join('+')}`, kind: 'caryaati-unchecked', severity: 'warn', entry, cents: entry.cents, title: 'Card payment not in the link report (no bank report added)', detail: `${entry.name} · CN ${entry.contract} · ****${entry.last4 || '----'} · AED ${(entry.cents / 100).toFixed(2)}` });
    } else if (link || bank) {
      entry.notes.push(`Not found in the ${[link ? 'payment-link' : '', bank ? 'bank POS' : ''].filter(Boolean).join(' or ')} report.`);
      result.exceptions.push({ key: `car:${entry.vouchers.join('+')}`, kind: 'caryaati-unmatched', severity: 'error', entry, cents: entry.cents, title: `Caryaati card payment not found in ${bank && link ? 'bank or link report' : bank ? 'bank report' : 'link report'}`, detail: `${entry.name} · CN ${entry.contract} · ****${entry.last4 || '----'} · AED ${(entry.cents / 100).toFixed(2)}` });
    }
    group.forEach(voucher => used.add(voucher));
    result.entries.push(entry);
  });

  // 4) Bank transfers: entered, not verifiable with these reports.
  const transfers = vouchers.filter(voucher => voucher.method === 'bank');
  groupBy(transfers, voucher => `${voucher.contract}|${voucher.ref}`).forEach(group => {
    result.entries.push(makeEntry('bank', group, { status: 'unverified' }));
  });

  // 5) Anything else (unknown / other payment text) → shown, not added by default.
  vouchers.filter(voucher => voucher.method === 'unknown' || voucher.method === 'other').forEach(voucher => {
    const entry = makeEntry('unknown', [voucher], { status: 'unknown' });
    entry.notes.push('Payment method could not be read from Caryaati.');
    result.entries.push(entry);
    result.exceptions.push({ key: `unknown:${voucher.voucher}`, kind: 'unknown-method', severity: 'warn', entry, cents: entry.cents, title: `Payment method unknown for ${voucher.voucher}`, detail: `${voucher.customer} · AED ${(voucher.cents / 100).toFixed(2)}` });
  });

  // One Received row per customer, per day, payment channel and card / transfer: deposit, rent, VAT… paid with the
  // same card through the same channel are combined into the matching columns of one row.
  // v106: one payment posted in Caryaati over SEVERAL contracts / customers (e.g. one swipe for three contracts) is one
  // Received row per contract — each with its own name and amount, all pointing to the same payment.
  result.entries = result.entries.flatMap(entry => {
    if (entry.vouchers.length < 2) return [entry];
    const vs = entry.vouchers.flatMap(no => vouchers.filter(v => v.voucher === no && (!entry.parts[no] || v.part === entry.parts[no]))).filter((v, i, all) => all.indexOf(v) === i);
    if (vs.length !== entry.vouchers.length) return [entry];
    const by = new Map(); vs.forEach(v => { const k = v.contract || customerKey(v.customer); if (!by.has(k)) by.set(k, []); by.get(k).push(v); });
    if (by.size < 2) return [entry];
    const keep = Object.fromEntries(Object.entries(entry).filter(([k]) => !['key', 'name', 'contract', 'vehicle', 'vouchers', 'parts', 'columns', 'cents', 'others', 'notes', 'date', 'brand', 'ref'].includes(k)));
    const note = `One payment of AED ${(entry.cents / 100).toFixed(2)} posted in Caryaati over ${by.size} contracts (${[...by.values()].map(g => g[0].contract || g[0].customer).join(', ')}).`;
    return [...by.values()].map(group => { const e = makeEntry(entry.channel, group, Object.assign({}, keep, { split: true }));
      if (!e.last4 && entry.last4) e.last4 = entry.last4; e.notes = entry.notes.concat([note]); return e; });
  });
  result.entries = mergeByCustomer(result.entries);

  // Sort entries like the Caryaati report (by first voucher).
  const order = new Map(vouchers.map((voucher, index) => [voucher.voucher, index]));
  result.entries.sort((a, b) => order.get(a.vouchers[0]) - order.get(b.vouchers[0]));

  // Totals and comparisons.
  const byChannel = channel => result.entries.filter(entry => entry.channel === channel).reduce((sum, entry) => sum + entry.cents, 0);
  const linkTotal = link ? link.txns.reduce((sum, txn) => sum + txn.cents, 0) : null;
  // Card-machine SALES are compared with Caryaati; refunds in the same report are listed apart.
  const posSales = bank ? bank.txns.filter(txn => !txn.voided && txn.cents > 0) : [];
  const posTotal = bank ? posSales.reduce((sum, txn) => sum + txn.cents, 0) : null;
  const posSalesNet = bank ? posSales.reduce((sum, txn) => sum + txn.netCents, 0) : null;
  result.totals = {
    caryaati: sumCents(vouchers),
    cash: result.cash.cents,
    card: sumCents(card),
    link: byChannel('link'),
    pos: byChannel('card'),
    bank: byChannel('bank'),
    unknown: byChannel('unknown'),
    nonCash: sumCents(vouchers) - result.cash.cents,
    linkReport: linkTotal,
    // Fees shown as gross − net so the figures on screen always add up.
    linkFees: link ? linkTotal - link.txns.reduce((sum, txn) => sum + txn.netCents, 0) : null,
    linkNet: link ? link.txns.reduce((sum, txn) => sum + txn.netCents, 0) : null,
    posReport: posTotal,
    posFees: bank ? posTotal - posSalesNet : null,             // charges on the day's sales
    posSalesNet,
    posGrand: bank ? (bank.totals.grossCents ?? bank.sumCents) : null, // report grand total (sales − refunds)
    posNet: bank ? (bank.totals.netCents ?? bank.txns.reduce((sum, txn) => sum + txn.netCents, 0) - (bank.extraCents || 0)) : null, // net payable
    // v106: other charges the bank deducted (fraud shield, slice fee + VAT…), already inside posNet
    posExtra: bank ? (bank.extraCents || 0) : null,
    posExtraLines: bank && bank.charges && bank.charges.length ? bank.charges.map(c => ({ date: c.date, type: c.type, label: c.label, ref: c.ref, auth: c.auth, cents: c.credit ? -c.totalCents : c.totalCents, vat: c.vatCents })) : [],
    ...refundTotals
  };
  result.totals.linkDiff = linkTotal == null ? null : result.totals.link - linkTotal;
  result.totals.posDiff = posTotal == null ? null : result.totals.pos - posTotal;
  result.totals.cardDiff = (linkTotal == null || posTotal == null) ? null : result.totals.card - linkTotal - posTotal;
  result.totals.smallDiff = result.exceptions.filter(item => item.severity === 'small').reduce((sum, item) => sum + item.cents, 0);
  result.totals.tolerance = tolerance;

  // Report dates should agree.
  const iso = value => value ? value.split('-').reverse().join('/') : '';
  if (link && caryaati.date && link.dates.some(date => date !== caryaati.date)) {
    const other = link.txns.filter(txn => txn.date !== caryaati.date);
    result.warnings.push(`${other.length} payment-link payment${other.length === 1 ? ' is' : 's are'} dated ${[...new Set(other.map(txn => iso(txn.date)))].join(', ')} (Caryaati report: ${iso(caryaati.date)}).`);
  }
  if (bank && caryaati.date && bank.date && bank.date !== caryaati.date) result.warnings.push(`The bank report is for ${iso(bank.date)} but the Caryaati report is for ${iso(caryaati.date)}.`);
  // v108: a report of another day is not processed (it would add / change the wrong entries and the saved day)
  if (caryaati && caryaati.date) {
    if (bank && bank.date && !(caryaati.date >= bank.date && caryaati.date <= (bank.dateTo || bank.date)))
      result.blockers.push(`The bank POS report is from ${iso(bank.date)}${bank.dateTo && bank.dateTo !== bank.date ? ` – ${iso(bank.dateTo)}` : ''}, the Caryaati report from ${iso(caryaati.date)}. Remove it and add the bank report of ${iso(caryaati.date)}.`);
    // the link report lists the payments of the day before as well (paid at night, posted next morning): its
    // payments must be of the Caryaati day or the day before; a report with none of those is of another day
    const prev = (() => { const d = new Date(`${caryaati.date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); })();
    const linkDays = link ? [...new Set(link.txns.filter(txn => !txn.refund && txn.date).map(txn => txn.date))].sort() : [];
    if (link && linkDays.length && !linkDays.some(day => day === caryaati.date || day === prev))
      result.blockers.push(`The payment-link report has payments of ${linkDays.map(iso).join(', ')}, the Caryaati report is for ${iso(caryaati.date)}. Remove it and add the payment-link report of ${iso(caryaati.date)}.`);
  }
  if (caryaati.dates.length > 1) result.warnings.push(`The Caryaati report contains several dates: ${caryaati.dates.map(iso).join(', ')}.`);
  if (!link && !bank) result.warnings.push(`No payment-link or bank POS report: card payments are entered as ${leftoverAs === 'link' ? 'Payment link' : 'Card machine'} without verification.`);
  else if (!link) result.warnings.push('No payment-link report: card payments that are not in the bank POS report are entered as Payment link.');
  else if (!bank) result.warnings.push('No bank POS report: card payments that are not in the payment-link report are entered as Payment link (no card-machine sales).');
  result.leftoverAs = leftoverAs;
  if (result.refunds.length) result.warnings.push(`The bank report also contains ${result.refunds.length} card refund${result.refunds.length === 1 ? '' : 's'} / reversal${result.refunds.length === 1 ? '' : 's'} of earlier payments (AED ${(refundTotals.refunds / 100).toFixed(2)}): see Refunds.`);
  return result;
}
