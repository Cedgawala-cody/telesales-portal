/**
 * TELESALES PORTAL — Google Sheets database API
 * ------------------------------------------------
 * 1. Create a new Google Sheet → Extensions → Apps Script → paste this file.
 * 2. Run `setup` once (authorize when asked). It creates the tabs and the first admin:
 *      username: admin   PIN: 1234   ← change it right after your first login.
 * 3. Deploy → New deployment → Web app
 *      Execute as: Me      Who has access: Anyone
 *    Copy the Web app URL (ends in /exec) into web/src/config.js.
 *
 * To add data later: add a table or a column to TABLES below, then
 * Deploy → Manage deployments → Edit → Version: New version → Deploy.
 * Missing tabs/columns are created automatically. The website reads this config,
 * so no React changes are needed.
 */

const SPREADSHEET_ID = ''; // leave blank when the script is opened from the Sheet itself
const SESSION_SECONDS = 6 * 60 * 60; // 6 hours (Apps Script cache maximum)

/* Column types: id, text, textarea, number, date, select, agent, secret, updated
 *  - agent   : dropdown of active agents; agents can only see/write their own rows
 *  - secret  : stored hashed, never sent to the browser (used for PINs)
 *  - updated : filled automatically with the last-edit time
 */
const TABLES = {
  Agents: {
    label: 'Agents',
    adminOnly: true,
    columns: [
      { key: 'ID', type: 'id' },
      { key: 'Name', type: 'text', required: true },
      { key: 'Username', type: 'text', required: true },
      { key: 'Role', type: 'select', options: ['agent', 'admin'], required: true },
      { key: 'Status', type: 'select', options: ['Active', 'Inactive'], required: true },
      { key: 'Team', type: 'text' },
      { key: 'Contact', type: 'text' },
      { key: 'Odoo Name', type: 'text', label: 'Odoo Salesperson Name' }, // blank = same as Name
      { key: 'Pancake Name', type: 'text', label: 'Pancake Name' },        // only if the name in Pancake call center differs
      { key: 'PinHash', type: 'secret', label: 'PIN' },
      { key: 'Updated At', type: 'updated' }
    ]
  },
  News: {
    label: 'News',
    publicRead: true,   // shown on the homepage before login
    adminWrite: true,   // agents can read, only admins can post/edit
    columns: [
      { key: 'ID', type: 'id' },
      { key: 'Date', type: 'date' },
      { key: 'Title', type: 'text', required: true },
      { key: 'Body', type: 'textarea', required: true },
      { key: 'Image URL', type: 'text' },
      { key: 'Author', type: 'text' },
      { key: 'Updated At', type: 'updated' }
    ]
  },
  Leads: {
    label: 'Leads',
    adminOnly: false,
    ownerField: 'Agent',
    columns: [
      { key: 'ID', type: 'id' },
      { key: 'Date Added', type: 'date' },
      { key: 'Customer', type: 'text', required: true },
      { key: 'Phone', type: 'text' },
      { key: 'Address', type: 'text' },
      { key: 'Product', type: 'text' },
      { key: 'Agent', type: 'agent', required: true },
      { key: 'Status', type: 'select', options: ['New', 'Contacted', 'Callback', 'Interested', 'Not Interested', 'Sold'], required: true },
      { key: 'Follow-up Date', type: 'date' },
      { key: 'Notes', type: 'textarea' },
      { key: 'Updated At', type: 'updated' }
    ]
  },
  Sales: {
    label: 'Sales Orders',
    ownerField: 'Agent',
    readOnly: true,     // filled by the Odoo sync only
    columns: [
      { key: 'ID', type: 'id' },
      { key: 'Order No', type: 'text' },
      { key: 'Order Date', type: 'date' },
      { key: 'Month', type: 'text', filter: true },
      { key: 'Customer', type: 'text' },
      { key: 'Products', type: 'textarea' },
      { key: 'Agent', type: 'agent' },
      { key: 'Channel', type: 'text' },
      { key: 'Sales Team', type: 'text' },
      { key: 'Order Status', type: 'text', filter: true },
      { key: 'Untaxed', type: 'number', format: 'peso' },
      { key: 'Total', type: 'number', format: 'peso' },
      { key: 'Updated At', type: 'updated' }
    ]
  },
  // Product lines of the sales orders (for the Sales Report's Products and Units views)
  Lines: {
    label: 'Sales Lines',
    ownerField: 'Agent',
    readOnly: true,
    hidden: true,       // not shown in the menu; used by the Sales Report
    columns: [
      { key: 'ID', type: 'id' },
      { key: 'Order No', type: 'text' },
      { key: 'Order Date', type: 'date' },
      { key: 'Month', type: 'text' },
      { key: 'Agent', type: 'agent' },
      { key: 'Sales Team', type: 'text' },
      { key: 'Product', type: 'text' },
      { key: 'Category', type: 'text' },
      { key: 'Quantity', type: 'number' },
      { key: 'Revenue', type: 'number', format: 'peso' }
    ]
  },
  // Quotations with a "rejected" note in the Odoo log
  Rejected: {
    label: 'Rejected Quotations',
    ownerField: 'Agent',
    readOnly: true,
    hidden: true,
    columns: [
      { key: 'ID', type: 'id' },
      { key: 'Order No', type: 'text' },
      { key: 'Order Date', type: 'date' },
      { key: 'Month', type: 'text' },
      { key: 'Customer', type: 'text' },
      { key: 'Agent', type: 'agent' },
      { key: 'Sales Team', type: 'text' },
      { key: 'Total', type: 'number', format: 'peso' }
    ]
  },
  // Calls per agent per day, from the Pancake call center
  Calls: {
    label: 'Calls',
    ownerField: 'Agent',
    readOnly: true,
    hidden: true,
    columns: [
      { key: 'ID', type: 'id' },
      { key: 'Date', type: 'date' },
      { key: 'Month', type: 'text' },
      { key: 'Agent', type: 'agent' },
      { key: 'Pancake Name', type: 'text' },
      { key: 'Outbound', type: 'number' },
      { key: 'Answered', type: 'number' },
      { key: 'Inbound', type: 'number' },
      { key: 'Talk Minutes', type: 'number' }
    ]
  },
  // Targets per agent per month (used by the Sales Report's Weekly Scorecard).
  // Week 1-5 = revenue target of each week (Mon-Sun weeks; Week 1 starts on the 1st).
  // Weekly units = Monthly Units x that week's share of Monthly Revenue.
  // Calls target = Calls per Day x working days (Mon-Sat) in the period: 50/day = 300 per full week.
  AgentTargets: {
    label: 'Agent Targets',
    adminOnly: true,
    columns: [
      { key: 'ID', type: 'id' },
      { key: 'Month', type: 'text', required: true, label: 'Month (YYYY-MM)' },
      { key: 'Agent', type: 'agent', required: true },
      { key: 'Campaign', type: 'select', options: ['Karofi', 'Livotec'] },
      { key: 'Monthly Revenue', type: 'number', format: 'peso', required: true },
      { key: 'Monthly Units', type: 'number', required: true },
      { key: 'Week 1', type: 'number', format: 'peso', label: 'Week 1 Revenue' },
      { key: 'Week 2', type: 'number', format: 'peso', label: 'Week 2 Revenue' },
      { key: 'Week 3', type: 'number', format: 'peso', label: 'Week 3 Revenue' },
      { key: 'Week 4', type: 'number', format: 'peso', label: 'Week 4 Revenue' },
      { key: 'Week 5', type: 'number', format: 'peso', label: 'Week 5 Revenue' },
      { key: 'Calls per Day', type: 'number', label: 'Calls per Day (Mon-Sat)' },
      { key: 'Updated At', type: 'updated' }
    ]
  },
  // Monthly sales targets per sales team (admins edit these on the Targets page)
  Targets: {
    label: 'Targets',
    adminOnly: true,
    columns: [
      { key: 'ID', type: 'id' },
      { key: 'Month', type: 'text', required: true, label: 'Month (YYYY-MM)' },
      { key: 'Sales Team', type: 'text', required: true },
      { key: 'Target', type: 'number', format: 'peso', required: true },
      { key: 'Updated At', type: 'updated' }
    ]
  }
};

/* ------------------------------------------------------------------ */

function setup() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('PIN_SALT')) props.setProperty('PIN_SALT', Utilities.getUuid());
  Object.keys(TABLES).forEach(ensureSheet_);
  const agents = readRows_('Agents');
  if (!agents.some(r => r.Role === 'admin')) {
    appendRow_('Agents', {
      ID: newId_(), Name: 'Administrator', Username: 'admin', Role: 'admin',
      Status: 'Active', PinHash: hashPin_('1234'), 'Updated At': now_()
    });
  }
  if (!readRows_('News').length) {
    appendRow_('News', {
      ID: newId_(), Date: today_(), Title: 'Welcome to the Telesales Portal',
      Body: 'Log in with your username and PIN to see your leads. Admins can post announcements here from the News page.',
      Author: 'Administrator', 'Updated At': now_()
    });
  }
  Logger.log('Setup done. Login: admin / 1234');
}

function doGet() {
  return json_({ ok: true, data: 'Telesales API is running' });
}

function doPost(e) {
  let req;
  try { req = JSON.parse(e.postData.contents); } catch (x) { return json_({ ok: false, error: 'Bad request' }); }
  try {
    return json_({ ok: true, data: route_(req) });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function route_(req) {
  const p = req.payload || {};
  if (req.action === 'login') return login_(p.username, p.pin);
  if (req.action === 'publicNews') return publicNews_();
  const user = session_(req.token);
  switch (req.action) {
    case 'me': return user;
    case 'logout': CacheService.getScriptCache().remove('s_' + req.token); return true;
    case 'schema': return schema_(user);
    case 'list': return list_(user, p.table);
    case 'create': return withLock_(() => create_(user, p.table, p.row));
    case 'update': return withLock_(() => update_(user, p.table, p.id, p.row));
    case 'remove': return withLock_(() => remove_(user, p.table, p.id));
    case 'changePin': return withLock_(() => changePin_(user, p.oldPin, p.newPin));
    case 'syncOdoo':
      if (user.role !== 'admin') throw new Error('Admins only');
      return syncOdooSales();
    case 'reportData': return reportData_();
    case 'filterLeads': return filterLeads_(user);
    case 'importCalls':
      if (user.role !== 'admin') throw new Error('Admins only');
      return importCalls_(p.calls);
    case 'importSales':
      if (user.role !== 'admin') throw new Error('Admins only');
      return importSales_(p.rows, p.fileName, p.lines, p.rejected);
    default: throw new Error('Unknown action');
  }
}

/* ---------------- auth ---------------- */

function login_(username, pin) {
  username = String(username || '').trim().toLowerCase();
  const cache = CacheService.getScriptCache();
  const failKey = 'f_' + username;
  const fails = Number(cache.get(failKey) || 0);
  if (fails >= 5) throw new Error('Too many attempts. Try again in 10 minutes.');
  const row = readRows_('Agents').find(r => String(r.Username).toLowerCase() === username);
  if (!row || row.Status !== 'Active' || row.PinHash !== hashPin_(pin)) {
    cache.put(failKey, String(fails + 1), 600);
    throw new Error('Wrong username or PIN');
  }
  cache.remove(failKey);
  const user = { id: row.ID, name: row.Name, username: row.Username, role: row.Role };
  const token = Utilities.getUuid() + Utilities.getUuid().slice(0, 8);
  cache.put('s_' + token, JSON.stringify(user), SESSION_SECONDS);
  return { token: token, user: user };
}

function session_(token) {
  const raw = token && CacheService.getScriptCache().get('s_' + token);
  if (!raw) throw new Error('SESSION_EXPIRED');
  return JSON.parse(raw);
}

function changePin_(user, oldPin, newPin) {
  if (!/^\d{4,8}$/.test(String(newPin || ''))) throw new Error('PIN must be 4–8 digits');
  const sh = ensureSheet_('Agents');
  const { headers, rows } = rawRows_(sh);
  const i = rows.findIndex(r => r[headers.indexOf('ID')] === user.id);
  if (i < 0) throw new Error('Account not found');
  if (rows[i][headers.indexOf('PinHash')] !== hashPin_(oldPin)) throw new Error('Current PIN is wrong');
  sh.getRange(i + 2, headers.indexOf('PinHash') + 1).setValue(hashPin_(newPin));
  return true;
}

function hashPin_(pin) {
  const salt = PropertiesService.getScriptProperties().getProperty('PIN_SALT') || '';
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + ':' + String(pin || ''));
  return bytes.map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
}

/* ---------------- data ---------------- */

function schema_(user) {
  const isAdmin = user.role === 'admin';
  const tables = Object.keys(TABLES)
    .filter(k => isAdmin || !TABLES[k].adminOnly)
    .map(k => ({
      name: k,
      label: TABLES[k].label || k,
      ownerField: TABLES[k].ownerField || null,
      canWrite: !TABLES[k].readOnly && (isAdmin || !TABLES[k].adminWrite),
      hidden: !!TABLES[k].hidden,
      columns: TABLES[k].columns.map(c => ({
        key: c.key, label: c.label || c.key, type: c.type,
        options: c.options || null, required: !!c.required,
        filter: !!c.filter, format: c.format || null
      }))
    }));
  const agents = readRows_('Agents').filter(r => r.Status === 'Active').map(r => r.Name);
  const props = PropertiesService.getScriptProperties();
  return {
    tables: tables, agents: isAdmin ? agents : [user.name], user: user,
    odoo: {
      lastSync: props.getProperty('ODOO_LAST_SYNC') || '',
      lastError: isAdmin ? (props.getProperty('ODOO_LAST_ERROR') || '') : '',
      callsLastSync: props.getProperty('CALLS_LAST_SYNC') || '',
      apiConfigured: !!(props.getProperty('ODOO_LOGIN') && props.getProperty('ODOO_API_KEY'))
    }
  };
}

function table_(user, name, writing) {
  const t = TABLES[name];
  if (!t) throw new Error('Unknown table');
  if (t.adminOnly && user.role !== 'admin') throw new Error('Admins only');
  if (writing && t.readOnly) throw new Error(t.label + ' is updated from Odoo only');
  if (writing && t.adminWrite && user.role !== 'admin') throw new Error('Admins only');
  return t;
}

function publicNews_() {
  const t = TABLES.News;
  return readRows_('News')
    .map(r => publicRow_(t, r))
    .sort((a, b) => String(b.Date).localeCompare(String(a.Date)) || String(b['Updated At']).localeCompare(String(a['Updated At'])))
    .slice(0, 10);
}

function list_(user, name) {
  const t = table_(user, name);
  let rows = readRows_(name);
  if (t.ownerField && user.role !== 'admin') rows = rows.filter(r => r[t.ownerField] === user.name);
  return rows.map(r => publicRow_(t, r));
}

function create_(user, name, input) {
  const t = table_(user, name, true);
  const row = clean_(t, input || {}, user, null);
  row.ID = newId_();
  t.columns.forEach(c => {
    if (c.type === 'date' && (c.key === 'Date Added' || c.key === 'Date') && !row[c.key]) row[c.key] = today_();
    if (c.key === 'Author' && !row[c.key]) row[c.key] = user.name;
  });
  validate_(t, name, row, null);
  appendRow_(name, row);
  return publicRow_(t, row);
}

function update_(user, name, id, input) {
  const t = table_(user, name, true);
  const sh = ensureSheet_(name);
  const { headers, rows } = rawRows_(sh);
  const idx = rows.findIndex(r => String(r[headers.indexOf('ID')]) === String(id));
  if (idx < 0) throw new Error('Record not found');
  const current = toObj_(headers, rows[idx]);
  if (t.ownerField && user.role !== 'admin' && current[t.ownerField] !== user.name) throw new Error('Not your record');
  const changes = clean_(t, input || {}, user, current);
  const merged = Object.assign({}, current, changes, { ID: current.ID });
  validate_(t, name, merged, current.ID);
  sh.getRange(idx + 2, 1, 1, headers.length).setValues([headers.map(h => merged[h] == null ? '' : merged[h])]);
  return publicRow_(t, merged);
}

function remove_(user, name, id) {
  table_(user, name, true);
  if (user.role !== 'admin') throw new Error('Only admins can delete');
  if (name === 'Agents' && id === user.id) throw new Error("You can't delete your own account");
  const sh = ensureSheet_(name);
  const { headers, rows } = rawRows_(sh);
  const idx = rows.findIndex(r => String(r[headers.indexOf('ID')]) === String(id));
  if (idx < 0) throw new Error('Record not found');
  sh.deleteRow(idx + 2);
  return true;
}

/** Keeps only known, writable columns and applies owner/secret/updated rules. */
function clean_(t, input, user, current) {
  const out = {};
  t.columns.forEach(c => {
    if (c.type === 'id') return;
    if (c.type === 'updated') { out[c.key] = now_(); return; }
    let v = input[c.key];
    if (c.type === 'secret') {
      if (v != null && String(v) !== '') {
        if (!/^\d{4,8}$/.test(String(v))) throw new Error(c.label + ' must be 4–8 digits');
        out[c.key] = hashPin_(v);
      } else if (!current) {
        throw new Error((c.label || c.key) + ' is required for a new account');
      }
      return;
    }
    if (v === undefined) return;
    out[c.key] = String(v == null ? '' : v).trim();
  });
  if (t.ownerField && user.role !== 'admin') out[t.ownerField] = user.name;
  return out;
}

function validate_(t, name, row, selfId) {
  t.columns.forEach(c => {
    const v = row[c.key];
    if (c.required && (v == null || v === '')) throw new Error((c.label || c.key) + ' is required');
    if (c.type === 'select' && v && c.options.indexOf(v) < 0) throw new Error('Invalid ' + c.key);
    if (c.type === 'number' && v !== '' && v != null && isNaN(Number(v))) throw new Error(c.key + ' must be a number');
  });
  if (name === 'Agents') {
    const u = String(row.Username).toLowerCase();
    if (readRows_('Agents').some(r => r.ID !== selfId && String(r.Username).toLowerCase() === u)) {
      throw new Error('Username already taken');
    }
  }
}

function publicRow_(t, r) {
  const o = {};
  t.columns.forEach(c => { if (c.type !== 'secret') o[c.key] = r[c.key] == null ? '' : r[c.key]; });
  return o;
}

/* ---------------- sheet helpers ---------------- */

function ss_() {
  return SPREADSHEET_ID ? SpreadsheetApp.openById(SPREADSHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
}

function ensureSheet_(name) {
  const ss = ss_();
  let sh = ss.getSheetByName(name);
  const wanted = TABLES[name].columns.map(c => c.key);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, wanted.length).setValues([wanted]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.getRange('A:Z').setNumberFormat('@'); // keep phone numbers like 0917… as text
    return sh;
  }
  const headers = sh.getLastColumn() ? sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0] : [];
  const missing = wanted.filter(k => headers.indexOf(k) < 0);
  if (missing.length) {
    sh.getRange(1, headers.length + 1, 1, missing.length).setValues([missing]).setFontWeight('bold');
  }
  return sh;
}

function rawRows_(sh) {
  const lastRow = sh.getLastRow(), lastCol = sh.getLastColumn();
  const values = lastRow ? sh.getRange(1, 1, lastRow, lastCol).getValues() : [[]];
  const headers = values[0].map(String);
  const rows = values.slice(1).map(r => r.map(v => v instanceof Date
    ? Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd') : v));
  return { headers: headers, rows: rows };
}

function readRows_(name) {
  const { headers, rows } = rawRows_(ensureSheet_(name));
  return rows.filter(r => r.some(v => v !== '')).map(r => toObj_(headers, r));
}

function appendRow_(name, obj) {
  const sh = ensureSheet_(name);
  const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  sh.appendRow(headers.map(h => obj[h] == null ? '' : obj[h]));
}

function toObj_(headers, row) {
  const o = {};
  headers.forEach((h, i) => { o[h] = row[i]; });
  return o;
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function newId_() { return Utilities.getUuid().slice(0, 8).toUpperCase(); }
function today_() { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'); }
function now_() { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm'); }

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}


/* =====================================================================
 * ODOO SALES ORDER SYNC
 * ---------------------------------------------------------------------
 * Pulls sales orders for this month + the last 2 months from Odoo into
 * the "Sales" tab, matched to agents by the order's Salesperson.
 *
 * One-time setup (Apps Script → ⚙ Project Settings → Script Properties):
 *   ODOO_LOGIN    your Odoo login email
 *   ODOO_API_KEY  your Odoo API key
 *   (optional) ODOO_URL       default https://g.karofi.com
 *   (optional) ODOO_DB        only if the sync asks for it
 *   (optional) ODOO_STATUSES  default "Waiting Release,Sales Order"
 *   (optional) ODOO_CHANNEL   default "Telesales" (only orders from this channel are pulled)
 *   (optional) ODOO_CHANNEL_FIELD  Odoo field name of the channel, if auto-detect picks the wrong one
 * Then run `testOdoo`, then `installDailyOdooSync`.
 * ===================================================================== */

const TZ = 'Asia/Manila';

function odooCall_(service, method, args) {
  const p = PropertiesService.getScriptProperties();
  const base = (p.getProperty('ODOO_URL') || 'https://g.karofi.com').replace(/\/+$/, '');
  const res = UrlFetchApp.fetch(base + '/jsonrpc', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ jsonrpc: '2.0', method: 'call', params: { service: service, method: method, args: args }, id: Date.now() })
  });
  let body;
  try { body = JSON.parse(res.getContentText()); } catch (e) { throw new Error('Odoo returned HTTP ' + res.getResponseCode()); }
  if (body.error) throw new Error('Odoo: ' + ((body.error.data && body.error.data.message) || body.error.message));
  return body.result;
}

function odooAuth_() {
  const p = PropertiesService.getScriptProperties();
  const login = p.getProperty('ODOO_LOGIN'), key = p.getProperty('ODOO_API_KEY');
  if (!login || !key) throw new Error('Odoo not set up: add ODOO_LOGIN and ODOO_API_KEY in Script Properties');
  let db = p.getProperty('ODOO_DB');
  if (!db) {
    let list = [];
    try { list = odooCall_('db', 'list', []); } catch (e) { /* listing disabled */ }
    if (list.length !== 1) throw new Error('Add ODOO_DB in Script Properties' + (list.length ? ' (one of: ' + list.join(', ') + ')' : ''));
    db = list[0];
    p.setProperty('ODOO_DB', db);
  }
  const uid = odooCall_('common', 'authenticate', [db, login, key, {}]);
  if (!uid) throw new Error('Odoo login failed: check ODOO_LOGIN and ODOO_API_KEY');
  return { db: db, uid: uid, key: key };
}

function odooKw_(a, model, method, args, kwargs) {
  return odooCall_('object', 'execute_kw', [a.db, a.uid, a.key, model, method, args || [], kwargs || {}]);
}

/** Finds the "Order Status" field and builds the filter for the wanted statuses. */
function odooStatusFilter_(a) {
  const p = PropertiesService.getScriptProperties();
  const wanted = (p.getProperty('ODOO_STATUSES') || 'Waiting Release,Sales Order').split(',').map(s => s.trim()).filter(String);
  const wantedLc = wanted.map(s => s.toLowerCase());
  const fields = odooKw_(a, 'sale.order', 'fields_get', [], { attributes: ['string', 'type', 'selection'] });
  let name = p.getProperty('ODOO_STATUS_FIELD') ||
    Object.keys(fields).find(k => String(fields[k].string).toLowerCase() === 'order status') || 'state';
  const f = fields[name];
  if (!f) throw new Error('Odoo field ' + name + ' not found on sales orders');
  let labels = {}, domain;
  if (f.type === 'selection') {
    (f.selection || []).forEach(s => { labels[s[0]] = s[1]; });
    const keys = (f.selection || []).filter(s => wantedLc.indexOf(String(s[1]).toLowerCase()) >= 0).map(s => s[0]);
    if (!keys.length) throw new Error('None of "' + wanted.join(', ') + '" found in Odoo field "' + f.string +
      '". Available: ' + (f.selection || []).map(s => s[1]).join(', ') + '. Set ODOO_STATUSES to match.');
    domain = [name, 'in', keys];
  } else if (f.type === 'many2one') {
    domain = [name + '.name', 'in', wanted];
  } else {
    domain = [name, 'in', wanted];
  }
  return { field: name, type: f.type, labels: labels, domain: domain };
}

/** Finds the sales channel field ("Channel"/"Sales Channel", else Sales Team) and filters to Telesales. */
function odooChannelFilter_(a) {
  const p = PropertiesService.getScriptProperties();
  const want = (p.getProperty('ODOO_CHANNEL') || 'Telesales').trim();
  const fields = odooKw_(a, 'sale.order', 'fields_get', [], { attributes: ['string', 'type', 'selection'] });
  const lbl = k => String(fields[k].string).toLowerCase();
  let name = p.getProperty('ODOO_CHANNEL_FIELD') ||
    Object.keys(fields).find(k => ['channel', 'sales channel', 'sale channel', 'order channel'].indexOf(lbl(k)) >= 0) ||
    Object.keys(fields).find(k => /channel/.test(lbl(k)) && ['selection', 'many2one', 'char'].indexOf(fields[k].type) >= 0) ||
    'team_id';
  const f = fields[name];
  if (!f) throw new Error('Odoo channel field ' + name + ' not found on sales orders');
  let domain, labels = {};
  if (f.type === 'selection') {
    (f.selection || []).forEach(s => { labels[s[0]] = s[1]; });
    const keys = (f.selection || []).filter(s => String(s[1]).toLowerCase().indexOf(want.toLowerCase()) >= 0).map(s => s[0]);
    if (!keys.length) throw new Error('No "' + want + '" option in Odoo field "' + f.string + '". Options: ' +
      (f.selection || []).map(s => s[1]).join(', ') + '. Set ODOO_CHANNEL to match.');
    domain = [name, 'in', keys];
  } else if (f.type === 'many2one') {
    domain = [name + '.name', 'ilike', want];
  } else {
    domain = [name, 'ilike', want];
  }
  return { field: name, label: f.string, type: f.type, labels: labels, domain: domain };
}

function syncOdooSales() {
  const props = PropertiesService.getScriptProperties();
  try {
    const a = odooAuth_();
    const status = odooStatusFilter_(a);
    const channel = odooChannelFilter_(a);

    // agents and the Odoo salesperson name each one uses
    const agents = readRows_('Agents').filter(r => r.Role === 'agent' || r['Odoo Name']);
    const byOdooName = {};
    agents.forEach(r => { byOdooName[String(r['Odoo Name'] || r.Name).trim().toLowerCase()] = r.Name; });
    const odooNames = Object.keys(byOdooName);


    // first day of the month 2 months ago, Manila midnight, expressed in UTC for Odoo
    const now = new Date();
    const y = Number(Utilities.formatDate(now, TZ, 'yyyy')), m = Number(Utilities.formatDate(now, TZ, 'MM'));
    const start = new Date(Date.UTC(y, m - 1 - 2, 1) - 8 * 3600 * 1000);
    const startStr = Utilities.formatDate(start, 'UTC', 'yyyy-MM-dd HH:mm:ss');

    const orders = odooKw_(a, 'sale.order', 'search_read', [[
      ['date_order', '>=', startStr], status.domain, channel.domain
    ]], {
      fields: ['name', 'date_order', 'partner_id', 'amount_untaxed', 'amount_total', 'user_id', 'team_id', status.field, channel.field]
        .filter((v, i, arr) => arr.indexOf(v) === i),
      order: 'date_order desc', limit: 10000
    });
    // salesperson → portal agent (orders by salespeople not yet added as agents keep their Odoo name; only admins see those)
    const agentOf = o => {
      const n = o.user_id ? String(o.user_id[1]).trim() : '';
      return byOdooName[n.toLowerCase()] || n || '(no salesperson)';
    };

    // product summary per order
    const products = {};
    const ids = orders.map(o => o.id);
    for (let i = 0; i < ids.length; i += 200) {
      odooKw_(a, 'sale.order.line', 'search_read', [[['order_id', 'in', ids.slice(i, i + 200)], ['display_type', '=', false]]],
        { fields: ['order_id', 'product_id', 'product_uom_qty'] })
        .forEach(l => {
          if (!l.product_id) return;
          const k = l.order_id[0];
          (products[k] = products[k] || []).push(Number(l.product_uom_qty) + ' × ' + l.product_id[1]);
        });
    }

    const stamp = now_();
    const rows = orders.map(o => {
      const d = new Date(o.date_order.replace(' ', 'T') + 'Z');
      const st = o[status.field], ch = o[channel.field];
      return {
        ID: String(o.id),
        'Order No': o.name,
        'Order Date': Utilities.formatDate(d, TZ, 'yyyy-MM-dd'),
        Month: Utilities.formatDate(d, TZ, 'yyyy-MM'),
        Customer: o.partner_id ? o.partner_id[1] : '',
        Products: (products[o.id] || []).join('\n'),
        Agent: agentOf(o),
        Channel: Array.isArray(ch) ? ch[1] : (channel.labels[ch] || ch || ''),
        'Sales Team': o.team_id ? o.team_id[1] : '',
        'Order Status': Array.isArray(st) ? st[1] : (status.labels[st] || st || ''),
        Untaxed: String(o.amount_untaxed || 0),
        Total: String(o.amount_total || 0),
        'Updated At': stamp
      };
    });

    withLock_(() => {
      const sh = ensureSheet_('Sales');
      const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
      if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).clearContent();
      if (rows.length) sh.getRange(2, 1, rows.length, headers.length).setValues(rows.map(r => headers.map(h => r[h] == null ? '' : r[h])));
    });

    props.setProperty('ODOO_LAST_SYNC', stamp);
    props.deleteProperty('ODOO_LAST_ERROR');
    return { count: rows.length, from: Utilities.formatDate(new Date(start.getTime() + 8 * 3600 * 1000), 'UTC', 'yyyy-MM-dd'), lastSync: stamp };
  } catch (err) {
    props.setProperty('ODOO_LAST_ERROR', now_() + ' — ' + err.message);
    throw err;
  }
}

/** Run once from the editor to check the connection. Results appear in the Execution log. */
function testOdoo() {
  const a = odooAuth_();
  Logger.log('Connected to database "' + a.db + '" as user #' + a.uid);
  const s = odooStatusFilter_(a);
  Logger.log('Order status field: ' + s.field + ' (' + s.type + '), filter: ' + JSON.stringify(s.domain));
  const c = odooChannelFilter_(a);
  Logger.log('Channel field: "' + c.label + '" (' + c.field + '), filter: ' + JSON.stringify(c.domain));
  const r = syncOdooSales();
  Logger.log('Synced ' + r.count + ' sales orders since ' + r.from);
}

/** Run once: refreshes Sales from Odoo every day at about 7 AM (Manila). */
function installDailyOdooSync() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'syncOdooSales').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('syncOdooSales').timeBased().everyDays(1).atHour(7).inTimezone(TZ).create();
  Logger.log('Daily Odoo sync installed (7 AM Manila).');
}


/* =====================================================================
 * IMPORT FROM AN ODOO EXPORT FILE (no API key needed)
 * The website reads the Excel/CSV exported from Odoo, keeps only
 * Telesales-channel orders, and sends the rows here. They replace the
 * Sales tab completely.
 * ===================================================================== */
function importSales_(rows, fileName, lines, rejected) {
  if (!Array.isArray(rows)) throw new Error('No rows received');
  if (rows.length > 20000) throw new Error('Too many rows (max 20,000)');
  const byOdooName = {};
  readRows_('Agents').forEach(r => {
    if (r.Role === 'agent' || r['Odoo Name']) byOdooName[String(r['Odoo Name'] || r.Name).trim().toLowerCase()] = r.Name;
  });
  const agentOf = name => { const sp = String(name || '').trim(); return byOdooName[sp.toLowerCase()] || sp || '(no salesperson)'; };
  const stamp = now_();
  const seen = {};
  const out = [];
  rows.forEach(r => {
    const no = String(r.orderNo || '').trim();
    if (!no || seen[no]) return;
    seen[no] = true;
    const date = String(r.date || '').slice(0, 10);
    out.push({
      ID: no, 'Order No': no, 'Order Date': date, Month: date.slice(0, 7),
      Customer: String(r.customer || ''), Products: String(r.products || ''),
      Agent: agentOf(r.salesperson),
      Channel: String(r.channel || ''), 'Sales Team': String(r.team || ''),
      'Order Status': String(r.status || ''),
      Untaxed: String(Number(r.untaxed) || 0), Total: String(Number(r.total) || 0),
      'Updated At': stamp
    });
  });
  out.sort((a, b) => String(b['Order Date']).localeCompare(String(a['Order Date'])));

  // product lines and rejected quotations come only from the Odoo bookmark; an Excel upload clears them
  const lineOut = (Array.isArray(lines) ? lines : []).map((l, i) => {
    const date = String(l.date || '').slice(0, 10);
    return {
      ID: String(l.orderNo || '') + '-' + (i + 1), 'Order No': String(l.orderNo || ''), 'Order Date': date, Month: date.slice(0, 7),
      Agent: agentOf(l.salesperson), 'Sales Team': String(l.team || ''), Product: String(l.product || ''),
      Category: String(l.category || ''), Quantity: String(Number(l.qty) || 0), Revenue: String(Number(l.revenue) || 0)
    };
  });
  const rejOut = (Array.isArray(rejected) ? rejected : []).map(r => {
    const date = String(r.date || '').slice(0, 10);
    return {
      ID: String(r.orderNo || ''), 'Order No': String(r.orderNo || ''), 'Order Date': date, Month: date.slice(0, 7),
      Customer: String(r.customer || ''), Agent: agentOf(r.salesperson), 'Sales Team': String(r.team || ''),
      Total: String(Number(r.total) || 0)
    };
  });

  withLock_(() => {
    writeAll_('Sales', out);
    writeAll_('Lines', lineOut);
    writeAll_('Rejected', rejOut);
  });
  const props = PropertiesService.getScriptProperties();
  props.setProperty('ODOO_LAST_SYNC', stamp + (fileName ? ' (' + String(fileName).slice(0, 60) + ')' : ' (upload)'));
  props.deleteProperty('ODOO_LAST_ERROR');
  return { count: out.length, lines: lineOut.length, rejected: rejOut.length, lastSync: stamp };
}

/** Sales Report data for the whole Telesales team. Every logged-in user (admin or agent) can read it. */
function reportData_() {
  const out = {};
  ['Sales', 'Lines', 'Rejected', 'Targets', 'Calls', 'AgentTargets'].forEach(n => {
    const t = TABLES[n];
    out[n] = readRows_(n).map(r => publicRow_(t, r));
  });
  return out;
}

/** Replaces all data rows of a tab with the given objects (keys = header names). */
function writeAll_(name, objs) {
  const sh = ensureSheet_(name);
  const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).clearContent();
  if (objs.length) sh.getRange(2, 1, objs.length, headers.length).setValues(objs.map(r => headers.map(h => r[h] == null ? '' : r[h])));
}


/* =====================================================================
 * CALLS FROM PANCAKE (sent by the "Send Pancake calls" bookmark)
 * Pancake names are matched to agents: the agent's "Pancake Name" first,
 * otherwise same last name and first names that start alike
 * ("Bryan Christian Lontoc" = "Bryan Lontoc", "Ced Gawala" = "Cedric Gawala").
 * ===================================================================== */
function importCalls_(calls) {
  if (!Array.isArray(calls)) throw new Error('No calls received');
  const words = n => String(n || '').toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
  const agents = readRows_('Agents');
  const names = {};
  agents.forEach(a => { names[a.Name] = [a.Name, a['Odoo Name']].filter(Boolean); });
  readRows_('Sales').forEach(r => { if (r.Agent && !names[r.Agent]) names[r.Agent] = [r.Agent]; });
  const exact = {};
  agents.forEach(a => { if (a['Pancake Name']) exact[String(a['Pancake Name']).trim().toLowerCase()] = a.Name; });
  const cache = {};
  const agentFor = pn => {
    const key = String(pn || '').trim().toLowerCase();
    if (exact[key]) return exact[key];
    if (key in cache) return cache[key];
    const w = words(pn);
    let found = '';
    Object.keys(names).some(agent => names[agent].some(n => {
      const v = words(n);
      if (!w.length || !v.length) return false;
      const sameLast = w[w.length - 1] === v[v.length - 1];
      const firstAlike = w[0].indexOf(v[0]) === 0 || v[0].indexOf(w[0]) === 0;
      if (sameLast && firstAlike) { found = agent; return true; }
      return false;
    }));
    cache[key] = found || String(pn || '').trim();
    return cache[key];
  };
  const out = calls.map(c => {
    const date = String(c.date || '').slice(0, 10);
    return {
      ID: date + '-' + String(c.name || ''), Date: date, Month: date.slice(0, 7), Agent: agentFor(c.name), 'Pancake Name': String(c.name || ''),
      Outbound: String(Number(c.outbound) || 0), Answered: String(Number(c.answered) || 0),
      Inbound: String(Number(c.inbound) || 0), 'Talk Minutes': String(Number(c.talkMin) || 0)
    };
  });
  withLock_(() => writeAll_('Calls', out));
  const stamp = now_();
  PropertiesService.getScriptProperties().setProperty('CALLS_LAST_SYNC', stamp);
  const unmatched = [...new Set(out.filter(r => r.Agent === r['Pancake Name'] && !names[r.Agent]).map(r => r.Agent))];
  return { count: out.length, unmatched: unmatched, lastSync: stamp };
}

/* =====================================================================
 * FILTER LEADS DASHBOARD (reads the "FILTER LEADS" Google Sheet, Data tab)
 * Everyone sees the team totals; agents see names and numbers of their own
 * leads only, admins see every lead. Nothing in that sheet is changed.
 * ===================================================================== */
const FILTER_LEADS_ID = '1LqDJj9GXvAdxgJF78iWvnsSTotMuy-DKDUiOZ3ljRa8';

/** True when two people's names look like the same person:
 *  same last name and first names that start alike ("Vannessa"/"Vanessa"),
 *  or every word of the shorter name is in the longer one ("Princess Em"/"Em Princess Ferrer"). */
function samePerson_(a, b) {
  const w = n => String(n || '').toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
  const x = w(a), y = w(b);
  if (!x.length || !y.length) return false;
  if (x.join(' ') === y.join(' ')) return true;
  const [s1, l1] = x.length <= y.length ? [x, y] : [y, x];
  if (s1.length >= 2 && s1.every(t => l1.indexOf(t) >= 0)) return true;
  return x[x.length - 1] === y[y.length - 1] && x[0].slice(0, 3) === y[0].slice(0, 3);
}

function filterLeads_(user) {
  const sh = SpreadsheetApp.openById(FILTER_LEADS_ID).getSheetByName('Data');
  if (!sh) throw new Error('The FILTER LEADS sheet has no "Data" tab');
  const v = sh.getDataRange().getDisplayValues();
  const H = v[0].map(h => String(h).trim().toUpperCase());
  const col = (name, fallback) => { const i = H.indexOf(name); return i >= 0 ? i : fallback; };
  const c = {
    rep: col('SALES REPAGE', 1), so: col('SO / INSTALLATION DATE', 2), age: 3, name: col('CUSTOMER NAME', 4), phone: col('CONTACT NUMBER', 5),
    total: col('TOTAL', 21), remarks: col('SERVICE REMARKS', 25), installed: col('LAST INSTALLED', 26),
    times: col('TIMES MAINTAINED', 27), maintained: col('LAST MAINTAINED', 29)
  };
  const callCols = [];
  H.forEach((h, i) => { if (/^CALL #\d/.test(h)) callCols.push(i); });
  const isAdmin = user.role === 'admin';
  const me = readRows_('Agents').find(a => a.ID === user.id) || {};
  const mine = {};
  const isMine = rep => {
    if (!(rep in mine)) mine[rep] = [user.name, me['Odoo Name']].some(n => n && samePerson_(n, rep));
    return mine[rep];
  };
  const rows = [];
  for (let r = 1; r < v.length; r++) {
    const x = v[r];
    if (!x[c.rep] && !x[c.name]) continue;
    const rep = String(x[c.rep]).trim();
    const show = isAdmin || isMine(rep);
    const calls = [];
    callCols.forEach(i => { calls.push(String(x[i] || '').trim(), i > 0 ? String(x[i - 1] || '').trim() : ''); });
    rows.push([
      rep, x[c.so], x[c.age], show ? x[c.name] : '', show ? x[c.phone] : '',
      calls, x[c.total], show ? x[c.remarks] : '', x[c.installed], x[c.times], x[c.maintained], show ? 1 : 0, r + 1
    ]);
  }
  return { rows: rows, readAt: now_(), sheetUrl: isAdmin ? 'https://docs.google.com/spreadsheets/d/' + FILTER_LEADS_ID + '/edit' : '' };
}
