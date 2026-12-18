// Reads a promo table copied from Excel (tab-separated text) and turns it into per-product promo rows.
// Columns are recognised from the header row; products are matched to the Quotation Maker's catalogue.

export const FIELDS = [
  ['skip', 'Ignore'],
  ['product', 'Product'],
  ['price', 'Regular price'],
  ['normal', 'Normal day'],
  ['double', 'Double day'],
  ['cc', 'Card'],
  ['hc', 'Home Credit'],
  ['gwp', 'Free gift'],
  ['note', 'Note'],
];

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const clean = (s) => String(s == null ? '' : s).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();

/* Split Excel clipboard text into rows/cells; handles quoted cells with line breaks. */
export function splitTSV(text) {
  const rows = []; let row = []; let cell = ''; let q = false;
  const t = String(text || '').replace(/\r\n?/g, '\n');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c;
    } else if (c === '"' && cell === '') q = true;
    else if (c === '\t') { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map(clean)).filter((r) => r.some((c) => c));
}

function guessField(h) {
  const s = h.toLowerCase();
  if (!s) return null;
  if (/home\s*credit|\bhc\b|homecredit/.test(s)) return 'hc';
  if (/credit\s*card|\bcard\b|\bcc\b|bank|installment/.test(s)) return 'cc';
  if (/gwp|gift|freebie|free\s|premium|giveaway/.test(s)) return 'gwp';
  if (/note|remark|comment|stock/.test(s)) return 'note';
  if (/double|\d{1,2}\.\d{1,2}|mega|pay\s*day|payday|sale\s*day|weekend|special/.test(s)) return 'double';
  if (/normal|regular\s*day|daily|cash|straight|discount|% ?off|less/.test(s)) return 'normal';
  if (/srp|regular\s*price|^price|unit\s*price|retail|amount/.test(s)) return 'price';
  if (/product|model|unit|item|name|sku|description/.test(s)) return 'product';
  return null;
}

/* Find the header row (first row where 2+ cells look like known columns) and the column mapping. */
export function detectColumns(rows) {
  for (let i = 0; i < Math.min(rows.length, 8); i++) {
    const map = rows[i].map(guessField);
    const known = map.filter(Boolean).length;
    if (known >= 2) {
      const seen = new Set();
      const fixed = map.map((f) => {
        if (!f) return 'skip';
        if (f === 'normal' && seen.has('normal') && !seen.has('double')) f = 'double';
        if (seen.has(f)) return 'skip';
        seen.add(f); return f;
      });
      if (!fixed.includes('product')) { const k = fixed.indexOf('skip'); if (k >= 0) fixed[k] = 'product'; else fixed[0] = 'product'; }
      return { headerRow: i, map: fixed, headers: rows[i] };
    }
  }
  // no header: assume Product, Normal, Double, Card, Home Credit, Gift, Note
  const order = ['product', 'normal', 'double', 'cc', 'hc', 'gwp', 'note'];
  const width = Math.max(...rows.map((r) => r.length), 1);
  return { headerRow: -1, map: Array.from({ length: width }, (_, k) => order[k] || 'skip'), headers: [] };
}

/* Discount cell → percent (0–100) or null. Accepts 20%, 0.2, 20, "No discount", "-", peso amounts. */
export function parsePct(cell, price, header) {
  const s = clean(cell);
  if (!s || /^[-–—]+$/.test(s) || /^n\/?a$/i.test(s)) return null;
  if (/no\s*(discount|promo)|none|^0$|^0%$|^₱?0(\.0+)?$/i.test(s)) return 0;
  const pm = s.match(/(-?\d[\d,]*\.?\d*)\s*%/);
  if (pm) return Math.round(Math.abs(parseFloat(pm[1].replace(/,/g, ''))) * 10) / 10;
  const nm = s.match(/(-?\d[\d,]*\.?\d*)/);
  if (!nm) return null;
  const v = Math.abs(parseFloat(nm[1].replace(/,/g, '')));
  if (v <= 1) return Math.round(v * 1000) / 10;          // 0.2 → 20%
  if (v <= 100 && !/₱|php|p\s?\d/i.test(s)) return Math.round(v * 10) / 10; // 20 → 20%
  if (price) {                                           // peso value: promo price or amount off
    const isPrice = /price|srp after|net|promo\s*srp/i.test(header || '') || v > price * 0.5;
    const off = isPrice ? price - v : v;
    if (off >= 0 && off < price) return Math.round((off / price) * 1000) / 10;
  }
  return null;
}

const codes = (s) => (String(s).match(/[a-z]*\d+[a-z0-9-]*/gi) || []).map((x) => norm(x)).filter((x) => x.length >= 2);

/* Match a pasted product name to the catalogue. products = { karofi: [{name, price}], livotec: [...] } */
export function matchProduct(name, products, brandHint) {
  const n = norm(name);
  if (!n) return null;
  const all = [];
  ['karofi', 'livotec'].forEach((b) => (products[b] || []).forEach((p) => all.push({ brand: b, name: p.name, price: p.price, n: norm(p.name), codes: codes(p.name) })));
  const pref = (list) => (brandHint ? list.sort((a, b) => (b.brand === brandHint) - (a.brand === brandHint)) : list)[0] || null;
  let hit = all.filter((p) => p.n === n);
  if (hit.length) return pref(hit);
  const myCodes = codes(name);
  hit = all.filter((p) => p.codes.some((c) => myCodes.includes(c)));
  if (hit.length === 1) return hit[0];
  if (hit.length > 1) { const both = hit.filter((p) => n.includes(p.n) || p.n.includes(n)); return pref(both.length ? both : hit); }
  hit = all.filter((p) => n.includes(p.n) || p.n.includes(n));
  return hit.length ? pref(hit) : null;
}

/* Full parse: returns { map, headers, rows: [{ src, brand, product, price, normal, double, cc, hc, gwp, note }], doubleHeader } */
export function parsePromoPaste(text, products, currentBrand, mapOverride) {
  const rows = splitTSV(text);
  if (!rows.length) return { map: [], headers: [], rows: [] };
  const det = detectColumns(rows);
  const map = mapOverride && mapOverride.length ? mapOverride : det.map;
  const col = (f) => map.indexOf(f);
  const headerOf = (f) => (det.headers[col(f)] || '');
  let brand = currentBrand;
  const out = [];
  rows.forEach((r, i) => {
    if (i <= det.headerRow) return;
    const filled = r.filter(Boolean);
    const lower = filled.join(' ').toLowerCase();
    if (filled.length <= 2 && /karofi/.test(lower) && !/livotec/.test(lower)) { brand = 'karofi'; if (filled.length === 1) return; }
    if (filled.length <= 2 && /livotec/.test(lower) && !/karofi/.test(lower)) { brand = 'livotec'; if (filled.length === 1) return; }
    const get = (f) => (col(f) >= 0 ? clean(r[col(f)]) : '');
    const src = get('product');
    if (!src || guessField(src) === 'product') return;
    const m = matchProduct(src, products, brand);
    const price = m ? m.price : (parseFloat(get('price').replace(/[^\d.]/g, '')) || 0);
    const normal = parsePct(get('normal'), price, headerOf('normal'));
    const dbl = parsePct(get('double'), price, headerOf('double'));
    const row = { src, brand: m ? m.brand : brand, product: m ? m.name : '', price,
      normal, double: dbl, cc: get('cc'), hc: get('hc'), gwp: get('gwp'), note: get('note') };
    // text in a discount column that isn't a number (e.g. "No stocks") becomes the note
    ['normal', 'double'].forEach((f) => { const raw = get(f); if (raw && row[f] == null && !/^[-–—]+$/.test(raw) && !row.note) row.note = raw; });
    if (row.normal == null && row.double == null && !row.cc && !row.hc && !row.gwp && !row.note) return;
    out.push(row);
  });
  return { map, headers: det.headers, rows: out, width: Math.max(...rows.map((r) => r.length)), doubleHeader: headerOf('double') };
}
