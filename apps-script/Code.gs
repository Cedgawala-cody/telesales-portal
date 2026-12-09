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
      canWrite: isAdmin || !TABLES[k].adminWrite,
      columns: TABLES[k].columns.map(c => ({
        key: c.key, label: c.label || c.key, type: c.type,
        options: c.options || null, required: !!c.required
      }))
    }));
  const agents = readRows_('Agents').filter(r => r.Status === 'Active').map(r => r.Name);
  return { tables: tables, agents: isAdmin ? agents : [user.name], user: user };
}

function table_(user, name, writing) {
  const t = TABLES[name];
  if (!t) throw new Error('Unknown table');
  if (t.adminOnly && user.role !== 'admin') throw new Error('Admins only');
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
