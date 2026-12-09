// Reads an Excel/CSV file exported from Odoo Sales and keeps only
// Telesales-channel orders with status "Waiting Release" or "Sales Order"
// from this month and the last 2 months. No Odoo login or API key needed.

const XLSX_URL = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/+esm';

const CHANNEL = 'telesales';
const STATUSES = ['waiting release', 'sales order'];

// Odoo column labels we recognise (lower-case). First match wins.
const COLS = {
  orderNo: ['order reference', 'order ref', 'order no', 'order number', 'number', 'reference', 'name'],
  date: ['order date', 'date order', 'date', 'creation date', 'created on'],
  customer: ['customer', 'partner', 'customer name'],
  salesperson: ['salesperson', 'sales person', 'salesman', 'user'],
  team: ['sales team', 'team'],
  channel: ['channel', 'sales channel', 'order channel', 'sale channel'],
  status: ['order status', 'status'],
  untaxed: ['untaxed amount', 'untaxed', 'amount untaxed'],
  total: ['total', 'amount total', 'total amount'],
  product: ['order lines/product', 'order lines / product', 'product'],
  qty: ['order lines/quantity', 'order lines / quantity', 'quantity'],
};

const norm = (v) => String(v ?? '').trim().toLowerCase();
const num = (v) => (typeof v === 'number' ? v : Number(String(v ?? '').replace(/[^0-9.-]/g, '')) || 0);
const pad = (n) => String(n).padStart(2, '0');

function toDate(v) {
  if (v instanceof Date && !isNaN(v)) return v.getFullYear() + '-' + pad(v.getMonth() + 1) + '-' + pad(v.getDate());
  const s = String(v ?? '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return m[1] + '-' + pad(m[2]) + '-' + pad(m[3]);
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); // MM/DD/YYYY
  if (m) return m[3] + '-' + pad(m[1]) + '-' + pad(m[2]);
  return '';
}

export function windowStart() {
  const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 2);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-01';
}

export async function parseOdooExport(file) {
  const XLSX = await import(/* @vite-ignore */ XLSX_URL);
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const grid = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
  if (grid.length < 2) throw new Error('The file is empty.');

  const header = grid[0].map(norm);
  const idx = {};
  for (const [key, names] of Object.entries(COLS)) {
    idx[key] = names.map((n) => header.indexOf(n)).find((i) => i >= 0) ?? -1;
  }
  if (idx.orderNo < 0) throw new Error('Could not find the "Order Reference" column. Include it in the Odoo export.');
  if (idx.date < 0) throw new Error('Could not find the "Order Date" column. Include it in the Odoo export.');
  if (idx.channel < 0 && idx.team < 0) throw new Error('Could not find a "Channel" or "Sales Team" column, so Telesales orders cannot be picked out. Include Channel in the Odoo export.');

  const get = (row, key) => (idx[key] >= 0 ? row[idx[key]] : '');
  const orders = [];
  let cur = null;
  for (const row of grid.slice(1)) {
    const no = String(get(row, 'orderNo')).trim();
    if (no) {
      cur = {
        orderNo: no, date: toDate(get(row, 'date')), customer: String(get(row, 'customer')),
        salesperson: String(get(row, 'salesperson')), team: String(get(row, 'team')),
        channel: String(get(row, 'channel')), status: String(get(row, 'status')),
        untaxed: num(get(row, 'untaxed')), total: num(get(row, 'total')), lines: [],
      };
      orders.push(cur);
    }
    // product lines (Odoo puts extra lines of the same order on rows with an empty Order Reference)
    const prod = String(get(row, 'product')).trim();
    if (cur && prod) cur.lines.push((get(row, 'qty') !== '' ? num(get(row, 'qty')) + ' × ' : '') + prod);
  }

  const start = windowStart();
  const warnings = [];
  if (idx.channel < 0) warnings.push('No "Channel" column, so Telesales orders were picked by Sales Team instead.');
  if (idx.status < 0) warnings.push('No "Status" column, so all statuses were kept.');
  if (idx.total < 0) warnings.push('No "Total" column, so amounts will show ₱0.');

  const kept = orders.filter((o) => {
    const ch = idx.channel >= 0 ? norm(o.channel) : norm(o.team);
    if (!ch.includes(CHANNEL)) return false;
    if (idx.status >= 0 && !STATUSES.includes(norm(o.status))) return false;
    return o.date && o.date >= start;
  });

  return {
    inFile: orders.length,
    from: start,
    warnings,
    rows: kept.map((o) => ({
      orderNo: o.orderNo, date: o.date, customer: o.customer, products: o.lines.join('\n'),
      salesperson: o.salesperson, team: o.team, channel: o.channel || o.team, status: o.status,
      untaxed: o.untaxed, total: o.total,
    })),
  };
}
