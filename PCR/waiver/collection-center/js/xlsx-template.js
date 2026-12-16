/*
 * Collection Center · fill the bank's own Excel file (v33)
 *
 * The bank's "PREFORMATTED EXCEL – Refund" workbook is protected and carefully formatted
 * (sheet protection, input prompts on every column, data validation, hidden sheets, logo,
 * printer settings…). Libraries that rebuild a workbook lose part of that. So the original
 * file (assets/bank-refund-template.xlsx) is opened as the zip it is, ONLY the cells A–H of
 * the Sales_Refund_Request rows are rewritten in its XML (same styles), the new texts go into
 * its shared-strings table, and every other part of the file is copied byte for byte.
 * No library needed: the browser's own (de)compression streams read and write the zip.
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(bytes) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i += 1) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}
async function pipe(bytes, stream) {
  const out = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}
const inflate = bytes => pipe(bytes, new DecompressionStream('deflate-raw'));
const deflate = bytes => pipe(bytes, new CompressionStream('deflate-raw'));
const enc = new TextEncoder();
const dec = new TextDecoder('utf-8');

/** zip → [{ name, method, crc, csize, usize, time, date, raw (compressed bytes) }] in file order */
export function readZip(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i -= 1) if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('This is not an Excel (.xlsx) file.');
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const entries = [];
  for (let i = 0; i < count; i += 1) {
    if (view.getUint32(p, true) !== 0x02014b50) throw new Error('The Excel file is damaged.');
    const method = view.getUint16(p + 10, true), time = view.getUint16(p + 12, true), date = view.getUint16(p + 14, true);
    const crc = view.getUint32(p + 16, true), csize = view.getUint32(p + 20, true), usize = view.getUint32(p + 24, true);
    const nlen = view.getUint16(p + 28, true), xlen = view.getUint16(p + 30, true), clen = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nlen));
    const lnlen = view.getUint16(local + 26, true), lxlen = view.getUint16(local + 28, true);
    const start = local + 30 + lnlen + lxlen;
    entries.push({ name, method, crc, csize, usize, time, date, raw: bytes.subarray(start, start + csize) });
    p += 46 + nlen + xlen + clen;
  }
  return entries;
}
export async function entryText(entry) {
  const data = entry.method === 0 ? entry.raw : await inflate(entry.raw);
  return dec.decode(data);
}
/** replace an entry's content (deflated again) */
export async function setEntryText(entry, text) {
  const data = enc.encode(text);
  entry.raw = await deflate(data);
  entry.method = 8; entry.crc = crc32(data); entry.csize = entry.raw.length; entry.usize = data.length;
}
export function writeZip(entries) {
  const parts = [], central = [];
  let offset = 0;
  entries.forEach(e => {
    const name = enc.encode(e.name);
    const local = new Uint8Array(30 + name.length), lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0, true); lv.setUint16(8, e.method, true);
    lv.setUint16(10, e.time, true); lv.setUint16(12, e.date, true); lv.setUint32(14, e.crc, true); lv.setUint32(18, e.csize, true);
    lv.setUint32(22, e.usize, true); lv.setUint16(26, name.length, true); lv.setUint16(28, 0, true); local.set(name, 30);
    const cen = new Uint8Array(46 + name.length), cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0, true); cv.setUint16(10, e.method, true);
    cv.setUint16(12, e.time, true); cv.setUint16(14, e.date, true); cv.setUint32(16, e.crc, true); cv.setUint32(20, e.csize, true);
    cv.setUint32(24, e.usize, true); cv.setUint16(28, name.length, true); cv.setUint32(42, offset, true); cen.set(name, 46);
    parts.push(local, e.raw); central.push(cen);
    offset += local.length + e.raw.length;
  });
  const size = central.reduce((s, c) => s + c.length, 0);
  const end = new Uint8Array(22), ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, entries.length, true); ev.setUint16(10, entries.length, true);
  ev.setUint32(12, size, true); ev.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

const xmlEsc = value => String(value ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
const excelSerial = iso => { const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number); return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000; };
const colOf = ref => /^[A-Z]+/.exec(ref)[0];

/**
 * Fill the Sales_Refund_Request sheet.
 * rows: [{ date: 'yyyy-mm-dd', merchantId, card, auth, original (AED), claim (AED), type: 'Refund' }]
 * returns a Blob of the bank's workbook with those rows (max. 625).
 */
// One "Sales_Refund_Request" sheet filled in place: only the data cells of the rows used are written, with the
// template's own cell styles; every other part of the workbook (other sheets, protection, validations, widths,
// hyperlinks, fonts, colours) is copied byte for byte. spec.cols: [[column, 'n' | 's', item => value]];
// spec.style(col, filled): the cell style; spec.clearEmpty: rewrite the unused form rows (the bank template).
async function fillSalesRefundSheet(templateBuffer, rows, spec) {
  const entries = readZip(templateBuffer);
  const find = name => entries.find(e => e.name === name);
  const wbXml = await entryText(find('xl/workbook.xml'));
  const relsXml = await entryText(find('xl/_rels/workbook.xml.rels'));
  const sheet = /<sheet [^>]*name="Sales_Refund_Request"[^>]*r:id="([^"]+)"/.exec(wbXml);
  if (!sheet) throw new Error(`The ${spec.label} template has no Sales_Refund_Request sheet.`);
  const target = new RegExp(`<Relationship [^>]*Id="${sheet[1]}"[^>]*Target="([^"]+)"`).exec(relsXml) || new RegExp(`<Relationship [^>]*Target="([^"]+)"[^>]*Id="${sheet[1]}"`).exec(relsXml);
  const sheetName = 'xl/' + target[1].replace(/^\/?xl\//, '');
  const sheetEntry = find(sheetName), sstEntry = find('xl/sharedStrings.xml');
  let xml = await entryText(sheetEntry);
  let sst = await entryText(sstEntry);
  const strings = [...sst.matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => m[1].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"'));
  const added = [];
  let written = 0;
  const strIndex = text => {
    let i = strings.indexOf(text);
    if (i < 0) { i = strings.length; strings.push(text); added.push(text); }
    written += 1;
    return i;
  };
  const maxRow = Number((/sqref="C2:C(\d+)"/.exec(xml) || [])[1] || 626);
  if (rows.length > maxRow - 1) throw new Error(`The ${spec.label} form takes ${maxRow - 1} refunds at most — make two files.`);
  const letters = spec.cols.map(([col]) => col).join('');
  const styleOf = spec.styleFrom(xml);
  const cell = (col, r, kind, value, filled) => {
    const st = styleOf(col, filled, value);
    const s = st ? ` s="${st}"` : '';
    if (value == null || value === '') return `<c r="${col}${r}"${s}/>`;
    if (kind === 'n') return `<c r="${col}${r}"${s}><v>${value}</v></c>`;
    return `<c r="${col}${r}"${s} t="s"><v>${strIndex(String(value))}</v></c>`;
  };
  const sd0 = xml.indexOf('<sheetData'), sd1 = xml.indexOf('</sheetData>');
  let data = xml.slice(sd0, sd1);
  data = data.replace(/<row r="(\d+)"([^>]*?)(\/>|>([\s\S]*?)<\/row>)/g, (whole, rText, attrs, close, inner) => {
    const r = Number(rText);
    if (r < 2 || r > maxRow) return whole;
    const item = rows[r - 2];
    if (!item && !spec.clearEmpty) return whole;
    const cells = {};
    const others = [];
    (inner || '').replace(/<c r="([A-Z]+)\d+"[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g, (c, col) => { if (letters.includes(col) && col.length === 1) cells[col] = c; else others.push(c); return c; });
    const fresh = item ? spec.cols.map(([col, kind, get]) => cell(col, r, kind, get(item, r), true))
      : spec.cols.map(([col]) => (cells[col] ? cell(col, r, 's', '', false) : ''));
    const all = [...fresh.filter(Boolean), ...others].sort((a, b) => {
      const ca = colOf(/r="([A-Z]+)/.exec(a)[1]), cb = colOf(/r="([A-Z]+)/.exec(b)[1]);
      return ca.length - cb.length || (ca < cb ? -1 : ca > cb ? 1 : 0);
    });
    return `<row r="${r}"${attrs}>${all.join('')}</row>`;
  });
  xml = xml.slice(0, sd0) + data + xml.slice(sd1);
  if (added.length || spec.exactCount) {
    const total = spec.exactCount ? (Number((/count="(\d+)"/.exec(sst) || [])[1]) || 0) + written : (Number((/count="(\d+)"/.exec(sst) || [])[1]) || 0) + added.length + rows.length * 4;
    if (added.length) sst = sst.replace(/<\/sst>\s*$/, `${added.map(t => `<si><t xml:space="preserve">${xmlEsc(t)}</t></si>`).join('')}</sst>`);
    sst = sst.replace(/count="\d+"/, `count="${total}"`).replace(/uniqueCount="\d+"/, `uniqueCount="${strings.length}"`);
  }
  await setEntryText(sheetEntry, xml);
  await setEntryText(sstEntry, sst);
  return writeZip(entries);
}

const amountText = value => (value != null && value !== '' ? Number(value).toFixed(2).replace(/\.?0+$/, '') : '');

// Bank (card machine / POS) refund form: A–H, the styles of the template's row 6.
export async function fillBankRefundWorkbook(templateBuffer, rows) {
  return fillSalesRefundSheet(templateBuffer, rows, {
    label: 'bank', clearEmpty: true,
    styleFrom: xml => {
      const styles = {};
      const sample = /<row r="6"[^>]*>([\s\S]*?)<\/row>/.exec(xml);
      (sample ? sample[1] : '').replace(/<c r="([A-Z]+)6" s="(\d+)"/g, (m, col, st) => { styles[col] = st; return m; });
      return col => styles[col];
    },
    cols: [['A', 'n', (item, r) => r - 1], ['B', 's', item => item.type || 'Refund'], ['C', 'n', item => (item.date ? excelSerial(item.date) : '')],
      ['D', 's', item => item.merchantId || ''], ['E', 's', item => item.card || ''], ['F', 's', item => item.auth || ''],
      ['G', 'n', item => amountText(item.original)], ['H', 'n', item => amountText(item.claim)]]
  });
}

// v93 — Payment-link refunds: the provider's own form (MAGNATI_LINK …xlsx, sample rows removed). A–I like the
// provider's filled rows: S. No., "Refund", date (dd/mm/yyyy), Merchant ID as a number (9 digits), card
// 6 + X + 4 digits, auth code as text (keeps a leading 0), original and claim amounts, Virtual MID (if any).
export const LINK_REFUND_STYLES = { filled: { A: 13, B: 13, C: 12, D: 27, E: 14, F: 15, G: 16, H: 17, I: 11 }, empty: { A: 13, B: 13, C: 12, D: 11, E: 14, F: 15, G: 16, H: 17, I: 24 } };
export async function fillLinkRefundWorkbook(templateBuffer, rows) {
  return fillSalesRefundSheet(templateBuffer, rows, {
    label: 'payment-link refund', clearEmpty: false, exactCount: true,
    styleFrom: () => (col, filled, value) => String((filled && value !== '' && value != null ? LINK_REFUND_STYLES.filled : LINK_REFUND_STYLES.empty)[col]),
    cols: [['A', 'n', (item, r) => r - 1], ['B', 's', () => 'Refund'], ['C', 'n', item => (item.date ? excelSerial(item.date) : '')],
      ['D', 'n', item => (/^\d{9}$/.test(String(item.merchantId || '')) ? Number(item.merchantId) : '')], ['E', 's', item => item.card || ''],
      ['F', 's', item => item.auth || ''], ['G', 'n', item => amountText(item.original)], ['H', 'n', item => amountText(item.claim)],
      ['I', 's', item => item.vmid || '']]
  });
}

// v95: a plain ZIP of files (stored, not compressed — e.g. JPG pages of a PDF, Tools Box → PDF Tools).
// files: [{ name, bytes: Uint8Array }] → Blob (application/zip)
export function zipStore(files) {
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const blob = writeZip(files.map(f => ({ name: f.name, method: 0, time, date, crc: crc32(f.bytes), csize: f.bytes.length, usize: f.bytes.length, raw: f.bytes })));
  return new Blob([blob], { type: 'application/zip' });
}
