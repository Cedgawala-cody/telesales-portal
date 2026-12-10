// "Send to Telesales Portal" — runs on g.karofi.com when the bookmark is clicked.
// Uses your logged-in Odoo session (no API key, no password) to read Telesales
// sales orders (this month + the last 3 months, so the report can compare),
// their product lines and rejected quotations, then hands them to the portal.
// Orders are dated by when they were created (Philippine time), like the Karofi Retail dashboard.
(async () => {
  const PORTAL_ORIGIN = 'https://cedgawala-cody.github.io';
  const PORTAL_URL = PORTAL_ORIGIN + '/telesales-portal/#/Sales';
  const REGION = 'PHI Telesales';                 // Odoo "Sales Region" for the Telesales channel
  const STATUSES = ['waiting_release', 'sale'];   // Waiting Release + Sales Order

  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;z-index:99999;top:16px;right:16px;max-width:360px;padding:14px 16px;border-radius:10px;' +
    'background:#06263a;color:#fff;font:14px/1.45 system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.4);border:1px solid #00a3e0';
  const say = (html) => { box.innerHTML = '<b style="color:#00b8a9">Telesales Portal</b><br>' + html; };
  document.body.appendChild(box);
  const done = (ms) => setTimeout(() => box.remove(), ms);

  if (!/(^|\.)karofi\.com$/.test(location.hostname)) { say('Open Odoo (g.karofi.com) first, then click the bookmark again.'); return done(6000); }

  const rpc = async (model, method, args, kwargs) => {
    const r = await fetch('/web/dataset/call_kw/' + model + '/' + method, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
      body: JSON.stringify({ jsonrpc: '2.0', method: 'call', params: { model, method, args, kwargs: kwargs || {} } }),
    });
    const j = await r.json();
    if (j.error) throw new Error((j.error.data && j.error.data.message) || j.error.message || 'Odoo error');
    return j.result;
  };
  const pad = (n) => String(n).padStart(2, '0');
  const manila = (utc) => new Date(new Date(utc.replace(' ', 'T') + 'Z').getTime() + 8 * 3600e3); // Odoo stores UTC
  const ymd = (d) => d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  const cleanName = (s) => String(s || '').replace(/\s*\(.*\)\s*$/, '').trim(); // "Bryan Lontoc (email)" → "Bryan Lontoc"

  // Window opens now (inside the click) so pop-up blockers allow it
  const win = window.open(PORTAL_URL, 'telesales-portal');
  try {
    say('Reading Telesales orders from Odoo…');
    const now = new Date(Date.now() + 8 * 3600e3);
    const y = now.getUTCFullYear(), m = now.getUTCMonth();
    const startManila = new Date(Date.UTC(y, m - 3, 1));
    const startUtc = new Date(startManila.getTime() - 8 * 3600e3).toISOString().replace('T', ' ').slice(0, 19);

    const statusSel = (await rpc('sale.order', 'fields_get', [['sale_order_status']], { attributes: ['selection'] })).sale_order_status;
    const statusLabel = Object.fromEntries((statusSel && statusSel.selection) || []);

    const orders = await rpc('sale.order', 'search_read', [[
      ['create_date', '>=', startUtc], ['sale_order_status', 'in', STATUSES], ['crm_team_region_id.name', '=', REGION],
    ]], {
      fields: ['name', 'create_date', 'partner_id', 'amount_untaxed', 'amount_total', 'user_id', 'team_id', 'sale_order_status', 'crm_team_region_id'],
      order: 'create_date desc', limit: 20000,
    });

    say('Found ' + orders.length + ' orders. Reading products…');
    const products = {};
    const lineRows = [];
    const byId = Object.fromEntries(orders.map((o) => [o.id, o]));
    const ids = orders.map((o) => o.id);
    const allLines = [];
    for (let i = 0; i < ids.length; i += 300) {
      allLines.push(...await rpc('sale.order.line', 'search_read', [[['order_id', 'in', ids.slice(i, i + 300)], ['display_type', '=', false]]],
        { fields: ['order_id', 'product_id', 'product_uom_qty', 'price_total'] }));
    }
    const pids = [...new Set(allLines.map((l) => l.product_id && l.product_id[0]).filter(Boolean))];
    const categ = {};
    for (let i = 0; i < pids.length; i += 500) {
      (await rpc('product.product', 'read', [pids.slice(i, i + 500), ['categ_id']])).forEach((p) => { categ[p.id] = p.categ_id ? p.categ_id[1] : ''; });
    }
    allLines.forEach((l) => {
      if (!l.product_id) return;
      const o = byId[l.order_id[0]];
      (products[o.id] = products[o.id] || []).push(Number(l.product_uom_qty) + ' × ' + l.product_id[1]);
      lineRows.push({ orderNo: o.name, date: ymd(manila(o.create_date)), salesperson: o.user_id ? cleanName(o.user_id[1]) : '',
        team: o.team_id ? o.team_id[1] : '', product: l.product_id[1], category: categ[l.product_id[0]] || '',
        qty: Number(l.product_uom_qty) || 0, revenue: l.price_total || 0 });
    });

    // Rejected quotations: still a quotation, with a "rejected" note in the Odoo log
    say('Checking rejected quotations…');
    const msgs = await rpc('mail.message', 'search_read', [[['model', '=', 'sale.order'], ['body', 'ilike', 'rejected'], ['date', '>=', startUtc]]], { fields: ['res_id'], limit: 20000 });
    const rejIds = [...new Set(msgs.map((x) => x.res_id))];
    const rejected = rejIds.length ? (await rpc('sale.order', 'search_read', [[['id', 'in', rejIds], ['sale_order_status', 'in', ['draft', 'sent']],
      ['crm_team_region_id.name', '=', REGION], ['create_date', '>=', startUtc]]], { fields: ['name', 'create_date', 'partner_id', 'user_id', 'team_id', 'amount_total'] }))
      .map((o) => ({ orderNo: o.name, date: ymd(manila(o.create_date)), customer: o.partner_id ? o.partner_id[1] : '',
        salesperson: o.user_id ? cleanName(o.user_id[1]) : '', team: o.team_id ? o.team_id[1] : '', total: o.amount_total || 0 })) : [];

    const rows = orders.map((o) => ({
      orderNo: o.name, date: ymd(manila(o.create_date)), customer: o.partner_id ? o.partner_id[1] : '',
      products: (products[o.id] || []).join('\n'), salesperson: o.user_id ? cleanName(o.user_id[1]) : '',
      team: o.team_id ? o.team_id[1] : '', channel: o.crm_team_region_id ? o.crm_team_region_id[1] : REGION,
      status: statusLabel[o.sale_order_status] || o.sale_order_status, untaxed: o.amount_untaxed || 0, total: o.amount_total || 0,
    }));
    const payload = { type: 'tsp-odoo-import', rows, lines: lineRows, rejected, inFile: rows.length, from: ymd(startManila), warnings: [], fileName: 'Odoo (live, ' + new Date().toLocaleString() + ')' };

    if (!win) { say('Your browser blocked the portal window. Allow pop-ups for g.karofi.com, then click the bookmark again.'); return done(10000); }
    say(rows.length + ' Telesales orders ready. Log in to the portal as admin if asked, then click <b>Save to portal</b>.');

    // Hand the data over once the portal says it is ready (it re-announces after login)
    let delivered = false;
    const onMsg = (e) => {
      if (e.origin !== PORTAL_ORIGIN || !e.data) return;
      if (e.data.type === 'tsp-ready') win.postMessage(payload, PORTAL_ORIGIN);
      if (e.data.type === 'tsp-received') { delivered = true; window.removeEventListener('message', onMsg); say('Sent ✓ — finish in the portal tab.'); done(5000); }
    };
    window.addEventListener('message', onMsg);
    setTimeout(() => { if (!delivered) { window.removeEventListener('message', onMsg); say('The portal did not respond. Log in to the portal as admin, then click the bookmark again.'); done(10000); } }, 5 * 60e3);
  } catch (err) {
    say('Could not read from Odoo: ' + err.message + '<br>Make sure you are logged in to Odoo.');
    if (win) win.close();
    done(12000);
  }
})();
