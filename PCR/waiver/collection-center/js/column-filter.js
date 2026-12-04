/*
 * Collection Center · Excel-style column filters (v30)
 *
 * openFilterMenu()     the drop-down of one column: sort, search, (Select all), a tick per value,
 *                      (Blanks), OK / Cancel — like the AutoFilter of Excel.
 * attachTableFilters() adds a filter button to every header cell of a plain HTML table
 *                      (Reports) and hides the rows that do not match. The state lives in a Map
 *                      the caller keeps, so a re-rendered table keeps its filters.
 * The sheets (Expenses / Received) use openFilterMenu() directly on their data (app.js).
 */

export const FILTER_SVG = '<svg viewBox="0 0 24 24" width="11" height="11" aria-hidden="true"><path d="M7 10l5 5 5-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
export const FILTER_ON_SVG = '<svg viewBox="0 0 24 24" width="11" height="11" aria-hidden="true"><path d="M4 5h16l-6 8v5l-4 2v-7z" fill="currentColor"/></svg>';
export const BLANK = '\u0000blank';

const esc = value => String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const MAX_SHOWN = 400;

let openMenu = null;
export function closeFilterMenu() {
  if (!openMenu) return;
  const { el, anchor, onDoc, onKey } = openMenu;
  el.remove();
  anchor?.classList.remove('cf-open');
  document.removeEventListener('mousedown', onDoc, true);
  document.removeEventListener('keydown', onKey, true);
  window.removeEventListener('resize', closeFilterMenu);
  openMenu = null;
}

const numberOf = text => {
  const raw = String(text).replace(/[,\s]/g, '').replace(/−/g, '-').replace(/%$/, '');
  return /^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(raw) ? Number(raw) : null;
};

/**
 * values: [{ value, label?, count, sort? }] — value BLANK = empty cells.
 * selected: Set of allowed values, or null (no filter).
 * onApply(Set|null) · onSort('asc'|'desc') (optional) · title: column name.
 */
export function openFilterMenu({ anchor, title, values, selected, onApply, onSort = null }) {
  closeFilterMenu();
  const numeric = values.length > 0 && values.every(item => item.value === BLANK || item.sort != null || numberOf(item.value) != null);
  const list = values.slice().sort((a, b) => {
    if (a.value === BLANK) return 1;
    if (b.value === BLANK) return -1;
    if (a.sort != null && b.sort != null) return a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : 0;
    if (numeric) return numberOf(a.value) - numberOf(b.value);
    return String(a.label ?? a.value).localeCompare(String(b.label ?? b.value), undefined, { numeric: true, sensitivity: 'base' });
  });
  const checked = new Set(selected ? list.filter(item => selected.has(item.value)).map(item => item.value) : list.map(item => item.value));
  const el = document.createElement('div');
  el.className = 'cf-menu';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', `Filter ${title}`);
  el.innerHTML = `
    <div class="cf-title">${esc(title)}</div>
    ${onSort ? `<button type="button" class="cf-act" data-sort="asc"><span class="cf-az">A↓Z</span>Sort ${numeric ? 'smallest to largest' : 'A to Z'}</button>
    <button type="button" class="cf-act" data-sort="desc"><span class="cf-az">Z↓A</span>Sort ${numeric ? 'largest to smallest' : 'Z to A'}</button>` : ''}
    <button type="button" class="cf-act" data-clear ${selected ? '' : 'disabled'}><span class="cf-az">✕</span>Clear filter from “${esc(title)}”</button>
    <div class="cf-sep"></div>
    <label class="cf-search"><svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M20 20l-4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><input type="search" placeholder="Search" autocomplete="off" spellcheck="false"></label>
    <div class="cf-list" role="listbox"></div>
    <div class="cf-note"></div>
    <div class="cf-foot"><button type="button" class="cf-ok">OK</button><button type="button" class="cf-cancel">Cancel</button></div>`;
  document.body.appendChild(el);
  const input = el.querySelector('.cf-search input');
  const box = el.querySelector('.cf-list');
  const note = el.querySelector('.cf-note');
  let shown = list;
  const labelOf = item => (item.value === BLANK ? '(Blanks)' : (item.label ?? item.value));
  const paint = () => {
    const q = input.value.trim().toLowerCase();
    shown = q ? list.filter(item => String(labelOf(item)).toLowerCase().includes(q)) : list;
    const allOn = shown.length > 0 && shown.every(item => checked.has(item.value));
    const someOn = shown.some(item => checked.has(item.value));
    box.innerHTML = `<label class="cf-item cf-all"><input type="checkbox" data-all ${allOn ? 'checked' : ''}><span>${q ? '(Select all search results)' : '(Select all)'}</span></label>`
      + shown.slice(0, MAX_SHOWN).map((item, index) => `<label class="cf-item"><input type="checkbox" data-i="${index}" ${checked.has(item.value) ? 'checked' : ''}><span>${esc(labelOf(item))}</span>${item.count > 1 ? `<em>${item.count}</em>` : ''}</label>`).join('')
      + (shown.length ? '' : '<div class="cf-none">No match</div>');
    const allBox = box.querySelector('[data-all]');
    if (allBox) allBox.indeterminate = !allOn && someOn;
    note.textContent = shown.length > MAX_SHOWN ? `Showing ${MAX_SHOWN} of ${shown.length} — type to narrow the list.` : '';
    el.querySelector('.cf-ok').disabled = !(q ? shown.some(item => checked.has(item.value)) : checked.size);
  };
  box.addEventListener('change', event => {
    const target = event.target;
    if (target.matches('[data-all]')) shown.forEach(item => (target.checked ? checked.add(item.value) : checked.delete(item.value)));
    else if (target.dataset.i != null) { const item = shown[Number(target.dataset.i)]; if (target.checked) checked.add(item.value); else checked.delete(item.value); }
    paint();
  });
  input.addEventListener('input', paint);
  const apply = () => {
    const q = input.value.trim();
    // like Excel: with a search, OK keeps only the ticked search results
    const keep = q ? shown.filter(item => checked.has(item.value)).map(item => item.value) : [...checked];
    const all = !q && keep.length === list.length;
    closeFilterMenu();
    onApply(all ? null : new Set(keep));
  };
  el.querySelector('.cf-ok').addEventListener('click', apply);
  el.querySelector('.cf-cancel').addEventListener('click', closeFilterMenu);
  el.querySelector('[data-clear]').addEventListener('click', () => { closeFilterMenu(); onApply(null); });
  el.querySelectorAll('[data-sort]').forEach(button => button.addEventListener('click', () => { const dir = button.dataset.sort; closeFilterMenu(); onSort(dir); }));
  input.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); apply(); } });
  paint();
  // place under the header cell, inside the window
  const rect = anchor.getBoundingClientRect();
  const width = el.offsetWidth;
  const height = el.offsetHeight;
  let left = Math.min(window.innerWidth - width - 8, Math.max(8, rect.left));
  let top = rect.bottom + 4;
  if (top + height > window.innerHeight - 8) top = Math.max(8, rect.top - height - 4);
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;
  anchor.classList.add('cf-open');
  const onDoc = event => { if (!el.contains(event.target) && !anchor.contains(event.target)) closeFilterMenu(); };
  const onKey = event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeFilterMenu(); anchor.focus?.(); } };
  document.addEventListener('mousedown', onDoc, true);
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', closeFilterMenu);
  openMenu = { el, anchor, onDoc, onKey };
  setTimeout(() => input.focus(), 0);
}

/** Header cell button markup (used by the sheets and the report tables) */
export function filterButton(active, label) {
  return `<button type="button" class="cf-btn ${active ? 'on' : ''}" data-cf tabindex="-1" title="${active ? 'Filtered — click to change' : 'Filter'}${label ? ` ${esc(label)}` : ''}" aria-label="Filter ${esc(label || '')}">${active ? FILTER_ON_SVG : FILTER_SVG}</button>`;
}

/**
 * Plain HTML tables (Reports). state: Map(colIndex → Set) kept by the caller.
 * options.text(td) — value of a cell (default: its text); options.skip(colIndex) — no filter;
 * options.onChange(visibleRows) — after filtering (e.g. recompute the totals row).
 */
export function attachTableFilters(table, state, options = {}) {
  if (!table || !table.tHead || !table.tBodies[0]) return { apply() {} };
  const header = table.tHead.rows[table.tHead.rows.length - 1];
  const text = options.text || (td => (td.dataset.fv != null ? td.dataset.fv : td.textContent.replace(/\s+/g, ' ').trim()));
  const dataRows = () => [...table.tBodies[0].rows].filter(tr => tr.cells.length === header.cells.length && !tr.querySelector('td[colspan]') && !tr.classList.contains('rp-total') && !tr.classList.contains('cf-keep'));
  const valueOf = (tr, col) => { const v = text(tr.cells[col], col); return v === '' ? BLANK : v; };
  const passes = (tr, except = -1) => [...state.entries()].every(([col, set]) => col === except || set.has(valueOf(tr, col)));
  const paintHead = () => [...header.cells].forEach((th, col) => {
    const button = th.querySelector('[data-cf]');
    if (!button) return;
    const on = state.has(col);
    button.classList.toggle('on', on);
    button.innerHTML = on ? FILTER_ON_SVG : FILTER_SVG;
    th.classList.toggle('cf-active', on);
  });
  const apply = () => {
    let shown = 0;
    const rows = dataRows();
    rows.forEach(tr => { const ok = passes(tr); tr.hidden = !ok; if (ok) shown += 1; });
    paintHead();
    table.classList.toggle('cf-filtered', state.size > 0);
    options.onChange?.(rows.filter(tr => !tr.hidden), rows.length, shown);
  };
  [...header.cells].forEach((th, col) => {
    if (options.skip?.(col) || th.querySelector('[data-cf]')) return;
    th.classList.add('cf-th');
    th.insertAdjacentHTML('beforeend', filterButton(state.has(col), th.textContent.trim()));
  });
  header.addEventListener('click', event => {
    const th = event.target.closest('th.cf-th');
    if (!th) return;
    event.preventDefault();
    event.stopPropagation();
    const col = th.cellIndex;
    const counts = new Map();
    dataRows().filter(tr => passes(tr, col)).forEach(tr => { const v = valueOf(tr, col); counts.set(v, (counts.get(v) || 0) + 1); });
    openFilterMenu({
      anchor: th,
      title: th.textContent.trim() || `Column ${col + 1}`,
      values: [...counts.entries()].map(([value, count]) => ({ value, count, sort: options.sortKey ? options.sortKey(value, col) : null })),
      selected: state.get(col) || null,
      onApply: set => { if (set) state.set(col, set); else state.delete(col); apply(); }
    });
  });
  apply();
  return { apply, clear() { state.clear(); apply(); } };
}
