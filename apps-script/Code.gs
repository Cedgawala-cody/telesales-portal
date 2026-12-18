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
const SESSION_SECONDS = 6 * 60 * 60; // cache lifetime for old-style logins (new logins are signed tokens, see issueToken_)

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
      { key: 'Facebook Name', type: 'text', label: 'Facebook Name' },      // only if their name as lead Owner in Meta Leads Center differs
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
    hidden: true,       // removed from the menu (leads now come from Filter Leads and Leads Intake)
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
    hidden: true,       // not in the menu: Odoo syncs it every 5 minutes; used by the Sales Report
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
  // ---- My Day + Callback Queue (each agent's own rows; agents can delete their own) ----
  Todos: {
    label: 'To-dos', hidden: true, ownerField: 'Agent', ownerDelete: true,
    columns: [
      { key: 'ID', type: 'id' }, { key: 'Agent', type: 'agent' }, { key: 'Title', type: 'text', required: true },
      { key: 'Due', type: 'text' }, { key: 'Done', type: 'text' }, { key: 'Updated At', type: 'updated' }
    ]
  },
  Callbacks: {
    label: 'Callbacks', hidden: true, ownerField: 'Agent', ownerDelete: true,
    columns: [
      { key: 'ID', type: 'id' }, { key: 'Agent', type: 'agent' }, { key: 'Customer', type: 'text', required: true },
      { key: 'Phone', type: 'text' }, { key: 'Source', type: 'text' }, { key: 'Ref', type: 'text' },
      { key: 'Due', type: 'text' }, { key: 'Note', type: 'textarea' },
      { key: 'Status', type: 'select', options: ['Open', 'Done'] }, { key: 'Result', type: 'text' }, { key: 'Updated At', type: 'updated' }
    ]
  },
  Prefs: {
    label: 'Settings', hidden: true, ownerField: 'Agent', ownerDelete: true,
    columns: [{ key: 'ID', type: 'id' }, { key: 'Agent', type: 'agent' }, { key: 'Key', type: 'text', required: true }, { key: 'Value', type: 'textarea' }]
  },
  // Open quotations (Quotation / Quotation Sent) from Odoo, for follow-ups
  Quotes: {
    label: 'Open Quotations', hidden: true, readOnly: true, ownerField: 'Agent',
    columns: [
      { key: 'ID', type: 'id' }, { key: 'Order No', type: 'text' }, { key: 'Odoo ID', type: 'text' }, { key: 'Date', type: 'date' },
      { key: 'Customer', type: 'text' }, { key: 'Phone', type: 'text' }, { key: 'Agent', type: 'agent' },
      { key: 'Products', type: 'textarea' }, { key: 'Total', type: 'number' }, { key: 'Status', type: 'text' }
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
  if (req.action === 'login') return login_(p.username, p.pin, p.remember);
  if (req.action === 'publicNews') return publicNews_();
  if (req.action === 'publicImage') return publicImage_(p.ref);
  const user = session_(req.token);
  switch (req.action) {
    case 'me': return user;
    case 'logout': logout_(req.token); return true;
    case 'schema': return schema_(user);
    case 'list': return list_(user, p.table);
    case 'create': return withLock_(() => create_(user, p.table, p.row));
    case 'update': return withLock_(() => update_(user, p.table, p.id, p.row));
    case 'remove': return withLock_(() => remove_(user, p.table, p.id));
    case 'changePin': return withLock_(() => changePin_(user, p.oldPin, p.newPin, req.token));
    case 'syncOdoo':
      if (user.role !== 'admin') throw new Error('Admins only');
      return syncOdooSales();
    case 'reportData': return reportData_();
    case 'filterLeads': return filterLeads_(user);
    case 'leadsIntake': return leadsIntake_(user);
    case 'myDay': return myDay_(user, p.agent);
    case 'callbackResult': return withLock_(() => callbackResult_(user, p));
    case 'toolRoutes': return toolRoutes_(p.origin, p.destination);
    case 'toolStores': return toolStores_(p.location, p.perBrand);
    case 'toolPage': return toolPage_(p.name);
    case 'promo': return promoGet_();
    case 'promoSave':
      if (user.role !== 'admin') throw new Error('Only admins can update promotions');
      return withLock_(() => promoSave_(user, p.promo));
    case 'uploadImage':
      if (user.role !== 'admin') throw new Error('Admins only');
      return uploadImage_(p.base64, p.mime, p.name);
    case 'spiels': return toolSpiels_();
    case 'spielSave': return withLock_(() => toolSpielSave_(user, p.spiel));
    case 'spielDelete': return withLock_(() => toolSpielDelete_(p.id));
    case 'images': return toolImages_();
    case 'imageData': return toolImageData_(p.id);
    case 'imageAdd': return withLock_(() => toolImageAdd_(user, p.meta, p.base64));
    case 'imageUpdate': return withLock_(() => toolImageUpdate_(p.id, p.meta));
    case 'imageDelete': return withLock_(() => toolImageDelete_(p.id));
    case 'importFbLeads':
      if (user.role !== 'admin') throw new Error('Admins only');
      return importFbLeads_(p.page, p.rows, p.fileName);
    case 'syncStatus': {
      const sp = PropertiesService.getScriptProperties();
      return { lastSync: sp.getProperty('ODOO_LAST_SYNC') || '', callsLastSync: sp.getProperty('CALLS_LAST_SYNC') || '' };
    }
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

function login_(username, pin, remember) {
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
  return issueToken_(row, remember !== false);
}

/* Logins are signed tokens, so they can last 30 days ("Keep me logged in") instead of the
   6-hour cache limit. A token stops working when it expires, after logout, or when the PIN changes. */
const KEEP_LOGIN_DAYS = 30;
const SHORT_LOGIN_HOURS = 12;

function tokenSecret_() {
  const sp = PropertiesService.getScriptProperties();
  let k = sp.getProperty('SESSION_SECRET');
  if (!k) { k = Utilities.getUuid() + Utilities.getUuid(); sp.setProperty('SESSION_SECRET', k); }
  return k;
}
function b64url_(bytesOrString) {
  return Utilities.base64EncodeWebSafe(bytesOrString).replace(/=+$/, '');
}
function signToken_(body) {
  return b64url_(Utilities.computeHmacSha256Signature(body, tokenSecret_()));
}
function userOf_(row) {
  return { id: row.ID, name: row.Name, username: row.Username, role: row.Role };
}
function issueToken_(row, keep) {
  const exp = Math.floor(Date.now() / 1000) + (keep ? KEEP_LOGIN_DAYS * 86400 : SHORT_LOGIN_HOURS * 3600);
  const body = b64url_(JSON.stringify({ u: row.ID, e: exp, p: String(row.PinHash).slice(0, 10), k: keep ? 1 : 0 }));
  const token = body + '.' + signToken_(body);
  const user = userOf_(row);
  CacheService.getScriptCache().put('s_' + token, JSON.stringify(user), 3600);
  return { token: token, user: user, expires: exp };
}

function session_(token) {
  if (!token) throw new Error('SESSION_EXPIRED');
  const cache = CacheService.getScriptCache();
  const hit = cache.get('s_' + token);
  if (hit) return JSON.parse(hit);
  const parts = String(token).split('.');
  if (parts.length !== 2 || signToken_(parts[0]) !== parts[1]) throw new Error('SESSION_EXPIRED');
  let t;
  try { t = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString()); } catch (x) { throw new Error('SESSION_EXPIRED'); }
  const now = Math.floor(Date.now() / 1000);
  if (!t.e || t.e < now || revoked_()[parts[1]]) throw new Error('SESSION_EXPIRED');
  const row = readRows_('Agents').find(r => r.ID === t.u);
  if (!row || row.Status !== 'Active' || String(row.PinHash).slice(0, 10) !== t.p) throw new Error('SESSION_EXPIRED');
  const user = userOf_(row);
  cache.put('s_' + token, JSON.stringify(user), Math.max(60, Math.min(3600, t.e - now)));
  return user;
}

function revoked_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('REVOKED_LOGINS') || '{}'); } catch (x) { return {}; }
}
function logout_(token) {
  CacheService.getScriptCache().remove('s_' + token);
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return;
  let exp = 0;
  try { exp = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString()).e; } catch (x) { return; }
  const now = Math.floor(Date.now() / 1000);
  const list = revoked_();
  Object.keys(list).forEach(k => { if (list[k] < now) delete list[k]; });
  list[parts[1]] = exp;
  PropertiesService.getScriptProperties().setProperty('REVOKED_LOGINS', JSON.stringify(list));
}

function changePin_(user, oldPin, newPin, token) {
  if (!/^\d{4,8}$/.test(String(newPin || ''))) throw new Error('PIN must be 4–8 digits');
  const sh = ensureSheet_('Agents');
  const { headers, rows } = rawRows_(sh);
  const i = rows.findIndex(r => r[headers.indexOf('ID')] === user.id);
  if (i < 0) throw new Error('Account not found');
  if (rows[i][headers.indexOf('PinHash')] !== hashPin_(oldPin)) throw new Error('Current PIN is wrong');
  const newHash = hashPin_(newPin);
  sh.getRange(i + 2, headers.indexOf('PinHash') + 1).setValue(newHash);
  // A new PIN logs out every other device; this device gets a fresh login.
  CacheService.getScriptCache().remove('s_' + token);
  let keep = true;
  try { keep = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(String(token).split('.')[0])).getDataAsString()).k !== 0; } catch (x) {}
  return issueToken_({ ID: user.id, Name: user.name, Username: user.username, Role: user.role, PinHash: newHash }, keep);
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
  const tDel = table_(user, name, true);
  if (user.role !== 'admin' && !tDel.ownerDelete) throw new Error('Only admins can delete');
  if (name === 'Agents' && id === user.id) throw new Error("You can't delete your own account");
  const sh = ensureSheet_(name);
  const { headers, rows } = rawRows_(sh);
  const idx = rows.findIndex(r => String(r[headers.indexOf('ID')]) === String(id));
  if (idx < 0) throw new Error('Record not found');
  if (user.role !== 'admin' && String(rows[idx][headers.indexOf(tDel.ownerField)]) !== user.name) throw new Error('Not your record');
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
 * Pulls Telesales orders for this month + the last 3 months from Odoo into
 * the Sales, Lines and Rejected tabs, matched to agents by Salesperson.
 *
 * One-time setup (Apps Script → ⚙ Project Settings → Script Properties):
 *   ODOO_LOGIN    your Odoo login email
 *   ODOO_API_KEY  your Odoo API key
 *   (optional) ODOO_URL       default https://g.karofi.com
 *   (optional) ODOO_DB        only if the sync asks for it
 * Then run `testOdoo`, then `installAutoOdooSync` (checks Odoo every 5 minutes).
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

/* Auto-sync: same rules as the "Send to Telesales Portal" bookmark, so the report numbers match it.
 * Telesales = Sales Region "PHI Telesales"; Waiting Release + Sales Order; dated by creation (Manila);
 * this month + the last 3 months; product lines with category; rejected quotations. */
const ODOO_REGION = 'PHI Telesales';
const ODOO_STATUS_KEYS = ['waiting_release', 'sale'];

function odooWindowStart_() {
  const now = new Date();
  const y = Number(Utilities.formatDate(now, TZ, 'yyyy')), m = Number(Utilities.formatDate(now, TZ, 'MM'));
  const startManila = new Date(Date.UTC(y, m - 1 - 3, 1));
  return {
    utc: Utilities.formatDate(new Date(startManila.getTime() - 8 * 3600 * 1000), 'UTC', 'yyyy-MM-dd HH:mm:ss'),
    day: Utilities.formatDate(startManila, 'UTC', 'yyyy-MM-dd')
  };
}
const odooDay_ = utc => Utilities.formatDate(new Date(String(utc).replace(' ', 'T') + 'Z'), TZ, 'yyyy-MM-dd');
const odooName_ = s => String(s || '').replace(/\s*\(.*\)\s*$/, '').trim();

/** Small fingerprint of the Telesales orders in Odoo; it changes whenever an order is added or edited. */
function odooSignature_(a, start) {
  const dom = [['create_date', '>=', start.utc], ['crm_team_region_id.name', '=', ODOO_REGION]];
  const count = odooKw_(a, 'sale.order', 'search_count', [dom]);
  const last = odooKw_(a, 'sale.order', 'search_read', [dom], { fields: ['write_date'], order: 'write_date desc', limit: 1 });
  return count + '|' + (last.length ? last[0].write_date : '');
}

function syncOdooSales() {
  const props = PropertiesService.getScriptProperties();
  try {
    const a = odooAuth_();
    const start = odooWindowStart_();
    const sel = odooKw_(a, 'sale.order', 'fields_get', [['sale_order_status']], { attributes: ['selection'] }).sale_order_status;
    const statusLabel = {};
    ((sel && sel.selection) || []).forEach(x => { statusLabel[x[0]] = x[1]; });

    const orders = odooKw_(a, 'sale.order', 'search_read', [[
      ['create_date', '>=', start.utc], ['sale_order_status', 'in', ODOO_STATUS_KEYS], ['crm_team_region_id.name', '=', ODOO_REGION]
    ]], {
      fields: ['name', 'create_date', 'partner_id', 'amount_untaxed', 'amount_total', 'user_id', 'team_id', 'sale_order_status', 'crm_team_region_id'],
      order: 'create_date desc', limit: 20000
    });
    const byId = {};
    orders.forEach(o => { byId[o.id] = o; });
    const ids = orders.map(o => o.id);
    let lines = [];
    for (let i = 0; i < ids.length; i += 300) {
      lines = lines.concat(odooKw_(a, 'sale.order.line', 'search_read', [[['order_id', 'in', ids.slice(i, i + 300)], ['display_type', '=', false]]],
        { fields: ['order_id', 'product_id', 'product_uom_qty', 'price_total'] }));
    }
    const pids = Object.keys(lines.reduce((m, l) => { if (l.product_id) m[l.product_id[0]] = 1; return m; }, {})).map(Number);
    const categ = {};
    for (let i = 0; i < pids.length; i += 500) {
      odooKw_(a, 'product.product', 'read', [pids.slice(i, i + 500), ['categ_id']]).forEach(p => { categ[p.id] = p.categ_id ? p.categ_id[1] : ''; });
    }
    const products = {}, lineRows = [];
    lines.forEach(l => {
      if (!l.product_id) return;
      const o = byId[l.order_id[0]];
      (products[o.id] = products[o.id] || []).push(Number(l.product_uom_qty) + ' × ' + l.product_id[1]);
      lineRows.push({ orderNo: o.name, date: odooDay_(o.create_date), salesperson: o.user_id ? odooName_(o.user_id[1]) : '',
        team: o.team_id ? o.team_id[1] : '', product: l.product_id[1], category: categ[l.product_id[0]] || '',
        qty: Number(l.product_uom_qty) || 0, revenue: l.price_total || 0 });
    });

    // rejected quotations: still a quotation, with a "rejected" note in the Odoo log
    const msgs = odooKw_(a, 'mail.message', 'search_read', [[['model', '=', 'sale.order'], ['body', 'ilike', 'rejected'], ['date', '>=', start.utc]]], { fields: ['res_id'], limit: 20000 });
    const rejIds = Object.keys(msgs.reduce((m, x) => { m[x.res_id] = 1; return m; }, {})).map(Number);
    const rejected = rejIds.length ? odooKw_(a, 'sale.order', 'search_read', [[['id', 'in', rejIds], ['sale_order_status', 'in', ['draft', 'sent']],
      ['crm_team_region_id.name', '=', ODOO_REGION], ['create_date', '>=', start.utc]]], { fields: ['name', 'create_date', 'partner_id', 'user_id', 'team_id', 'amount_total'] })
      .map(o => ({ orderNo: o.name, date: odooDay_(o.create_date), customer: o.partner_id ? o.partner_id[1] : '',
        salesperson: o.user_id ? odooName_(o.user_id[1]) : '', team: o.team_id ? o.team_id[1] : '', total: o.amount_total || 0 })) : [];

    const rows = orders.map(o => ({
      orderNo: o.name, date: odooDay_(o.create_date), customer: o.partner_id ? o.partner_id[1] : '',
      products: (products[o.id] || []).join('\n'), salesperson: o.user_id ? odooName_(o.user_id[1]) : '',
      team: o.team_id ? o.team_id[1] : '', channel: o.crm_team_region_id ? o.crm_team_region_id[1] : ODOO_REGION,
      status: statusLabel[o.sale_order_status] || o.sale_order_status, untaxed: o.amount_untaxed || 0, total: o.amount_total || 0
    }));
    syncOdooQuotes_(a);
    const r = importSales_(rows, 'Odoo auto-sync', lineRows, rejected);
    props.setProperty('ODOO_SIG', odooSignature_(a, start));
    return { count: r.count, lines: r.lines, rejected: r.rejected, from: start.day, lastSync: r.lastSync };
  } catch (err) {
    props.setProperty('ODOO_LAST_ERROR', now_() + ' — ' + err.message);
    throw err;
  }
}

/** Runs every 5 minutes: asks Odoo whether any Telesales order was added or changed, and syncs only then. */
function checkOdooForNewSales() {
  const props = PropertiesService.getScriptProperties();
  try {
    const a = odooAuth_();
    const sig = odooSignature_(a, odooWindowStart_());
    if (sig === props.getProperty('ODOO_SIG')) return 'no change';
    syncOdooSales();
    return 'synced';
  } catch (err) {
    props.setProperty('ODOO_LAST_ERROR', now_() + ' — ' + err.message);
    return 'error: ' + err.message;
  }
}

/** Run once from the editor to check the connection. Results appear in the Execution log. */
function testOdoo() {
  const a = odooAuth_();
  Logger.log('Connected to Odoo database "' + a.db + '" as user #' + a.uid);
  const r = syncOdooSales();
  Logger.log('Synced ' + r.count + ' Telesales orders, ' + r.lines + ' product lines, ' + r.rejected + ' rejected quotations since ' + r.from);
}

/** Run once: checks Odoo every 5 minutes and refreshes the portal when a Telesales order is added or changed. */
function installAutoOdooSync() {
  ScriptApp.getProjectTriggers()
    .filter(t => ['syncOdooSales', 'checkOdooForNewSales'].indexOf(t.getHandlerFunction()) >= 0)
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('checkOdooForNewSales').timeBased().everyMinutes(5).create();
  Logger.log('Auto-sync installed: Odoo is checked every 5 minutes.');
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

/* =====================================================================
 * TELESALES TOOLS — Surcharge Calculator + Nearest Store Finder
 * (moved from the old "Telesales Tools" Apps Script app)
 * ===================================================================== */
// Store list for the Nearest Store finder. q = what Google Maps searches to pin the store.
// To add a store, copy a line and edit it, then save and deploy a new version.
var TOOL_STORES = [
  // ---------------- KAROFI ----------------
  { brand: 'Karofi', name: 'Greenhills Mall', type: 'Kiosk', address: 'Lower Ground, Greenhills Shopping Center, Ortigas Ave., San Juan, 1503, Metro Manila', q: 'Greenhills Shopping Center, Ortigas Ave, San Juan, Metro Manila' },
  { brand: 'Karofi', name: 'Lucky Chinatown Mall', type: 'Kiosk', address: 'Lower Ground, Lucky Chinatown Mall, Reina Regente St, Binondo, Manila, 1006 Metro Manila', q: 'Lucky Chinatown Mall, Reina Regente St, Binondo, Manila' },
  { brand: 'Karofi', name: 'Eastwood Mall', type: 'Inline', address: 'Basement 1, Eastwood Mall, Eastwood City, Bagumbayan, Quezon City', q: 'Eastwood Mall, Eastwood City, Bagumbayan, Quezon City' },
  { brand: 'Karofi', name: 'SM City Fairview', type: 'Inline', address: 'Lower Ground, SM City Fairview, 2 Quirino Hwy, Novaliches, Quezon City, Metro Manila', q: 'SM City Fairview, Quirino Highway, Novaliches, Quezon City' },
  { brand: 'Karofi', name: 'SM City Grand Central', type: 'Kiosk', address: '4th Level, SM City Grand Central, Rizal Ave. Extension Cor. Bustamente St. Caloocan City', q: 'SM City Grand Central, Rizal Avenue Extension, Caloocan City' },
  { brand: 'Karofi', name: 'Festival Mall', type: 'Kiosk', address: 'Upper Ground Floor, East Wing of Festival Mall, Filinvest City, Alabang Muntinlupa City', q: 'Festival Mall, Filinvest City, Alabang, Muntinlupa City' },
  { brand: 'Karofi', name: 'Estancia Mall', type: 'Kiosk', address: 'Third Level, Estancia East Wing, Capitol Commons, 1605 Meralco Ave, Ortigas Center, Pasig, 1605 Metro Manila', q: 'Estancia Mall, Capitol Commons, Meralco Ave, Pasig' },
  { brand: 'Karofi', name: 'Ayala Malls Cloverleaf', type: 'Kiosk', address: 'Level 3, CK3-8, A. Bonifacio Ave, Quezon City, 1115 Metro Manila', q: 'Ayala Malls Cloverleaf, A. Bonifacio Ave, Balintawak, Quezon City' },
  { brand: 'Karofi', name: 'Ayala Malls Fairview Terraces', type: 'Kiosk', address: 'Lower Ground Floor, Barangay corner, Quirino Highway, Maligaya St, Novaliches, Quezon City, 1118 Metro Manila', q: 'Ayala Malls Fairview Terraces, Quirino Highway, Novaliches, Quezon City' },
  { brand: 'Karofi', name: 'Vista Mall Taguig', type: 'Kiosk', address: 'Lower Ground, Vista Mall Taguig, 1637 Camella Taguig Rd, Taguig, 1637 Metro Manila', q: 'Vista Mall Taguig, Taguig City' },
  { brand: 'Karofi', name: 'SM City North Edsa', type: 'Inline', address: 'Lower Ground Floor, iZone Building, North Avenue, corner Epifanio de los Santos Ave, Quezon City, 1100 Metro Manila', q: 'SM City North EDSA, North Avenue, Quezon City' },
  { brand: 'Karofi', name: 'SM BF Parañaque', type: 'Kiosk', address: 'Level 3, Dr. A. Santos Avenue (Sucat Road) corner President Avenue, BF Homes, Parañaque City, Metro Manila', q: 'SM City BF Parañaque, Dr. A. Santos Avenue, Parañaque' },
  { brand: 'Karofi', name: 'SM Araneta Cubao', type: 'Kiosk', address: 'SM Araneta City, Gen Aguinaldo Ave Cor P. Tuazon Blvd Socorro Cubao Quezon City Metro Manila 1109', q: 'SM City Araneta, Cubao, Quezon City' },
  { brand: 'Karofi', name: 'SM Sucat', type: 'Kiosk', address: '2nd Floor Bldg A SM City Sucat, Dr. Santos A. Avenue, San Dionisio, Parañaque City, Metro Manila', q: 'SM City Sucat, Dr. A. Santos Avenue, San Dionisio, Parañaque' },
  { brand: 'Karofi', name: 'SM Manila', type: 'Inline', address: 'Level 3, Natividad Almeda-Lopez corner A. Villegas and San Marcelino Streets, SM City Manila, NCR', q: 'SM City Manila, San Marcelino St, Ermita, Manila' },
  { brand: 'Karofi', name: 'SM Megamall', type: 'Kiosk', address: 'Level 2, Bridgeway, EDSA corner Doña Julia Vargas, Ortigas Center, Mandaluyong City, Metro Manila', q: 'SM Megamall, EDSA, Ortigas Center, Mandaluyong' },
  { brand: 'Karofi', name: 'Robinsons Place Manila', type: 'Kiosk', address: 'Level 2, Padre Faura Wing, Pedro Gil corner Adriatico Street, Ermita, Manila', q: 'Robinsons Place Manila, Pedro Gil St, Ermita, Manila' },
  { brand: 'Karofi', name: 'Ayala Malls TriNoma', type: 'Kiosk', address: 'Level 1, 1CK-041, EDSA, cor North Ave, Quezon City, Metro Manila', q: 'TriNoma Mall, EDSA corner North Avenue, Quezon City' },
  { brand: 'Karofi', name: 'Uptown Mall', type: 'Kiosk', address: 'Basement 1, One Uptown Residence, Bonifacio Global City, Taguig, Metro Manila', q: 'Uptown Mall, Bonifacio Global City, Taguig' },
  { brand: 'Karofi', name: 'SM Center Muntinlupa', type: 'Kiosk', address: 'Lower Ground, SM Center Muntinlupa, National Rd., Brgy. Tunasan, Muntinlupa City 1770', q: 'SM Center Muntinlupa, National Road, Tunasan, Muntinlupa' },
  { brand: 'Karofi', name: 'Ayala Malls Manila Bay', type: '', address: 'Diosdado Macapagal Blvd. corner Aseana Ave, Aseana City, Tambo, Parañaque, 1701 Metro Manila', q: 'Ayala Malls Manila Bay, Aseana City, Parañaque' },
  { brand: 'Karofi', name: 'SM City Valenzuela', type: 'Kiosk', address: 'LGF MacArthur Highway, Barangay Karuhatan, Valenzuela City, Metro Manila', q: 'SM City Valenzuela, MacArthur Highway, Karuhatan, Valenzuela' },
  { brand: 'Karofi', name: 'SM Sangandaan', type: 'Kiosk', address: 'LGF Marcelo H. Del Pilar St. corner Samson Road, Brgy. 003, Sangandaan, Caloocan City, 1408 Metro Manila', q: 'SM City Sangandaan, Samson Road, Caloocan City' },
  { brand: 'Karofi', name: 'Farmers Mall', type: 'Kiosk', address: 'Upper Ground Floor, New Farmers Plaza, Araneta Center, Cubao, Quezon City, 1109 Metro Manila', q: 'Farmers Plaza, Araneta City, Cubao, Quezon City' },
  { brand: 'Karofi', name: 'SM Bicutan', type: 'Kiosk', address: 'Building A, Lower Ground Floor, SM Bicutan, 1700 Doña Soledad Ave, Parañaque, 1709 Metro Manila', q: 'SM City Bicutan, Doña Soledad Avenue, Parañaque' },
  { brand: 'Karofi', name: 'SM Southmall', type: 'Inline', address: 'Alabang - Zapote Road, Almanza Uno, Las Piñas City, 1750 Metro Manila', q: 'SM Southmall, Alabang-Zapote Road, Las Piñas' },
  { brand: 'Karofi', name: 'Ayala Malls Feliz', type: 'Kiosk', address: '3rd Flr. Ayala Malls Feliz, Amang Rodriguez corner J.P. Rizal St., Brgy. Dela Paz, Pasig City', q: 'Ayala Malls Feliz, Marcos Highway, Dela Paz, Pasig' },
  { brand: 'Karofi', name: 'San Lorenzo Place Mall', type: 'Inline', address: 'Second Floor, Chino Roces Ave, Makati City, Metro Manila', q: 'San Lorenzo Place, Chino Roces Avenue, Makati' },
  { brand: 'Karofi', name: 'Forbes Town Mall', type: 'Kiosk', address: 'Second Floor, Bellagio 2, 2-3 Forbestown Rd, Makati City, Metro Manila', q: 'Bellagio 2, Forbestown Road, Bonifacio Global City, Taguig' },
  { brand: 'Karofi', name: 'Fishermall Quezon Ave', type: 'Kiosk', address: 'Second Floor, Quezon Avenue, Corner Roosevelt Avenue, Quezon City', q: 'Fisher Mall, Quezon Avenue corner Roosevelt Avenue, Quezon City' },
  { brand: 'Karofi', name: 'Ayala Park Triangle', type: 'Kiosk', address: 'Fourth floor, 32nd Street corner 11th Avenue, Bonifacio Global City (BGC), Taguig City, Metro Manila', q: 'Park Triangle, 32nd Street corner 11th Avenue, Bonifacio Global City, Taguig' },
  { brand: 'Karofi', name: 'SM Marikina', type: 'Inline', address: 'Ground Floor, 1801 Marikina-Infanta Highway (Marcos Highway), Barangay Calumpang, Marikina City', q: 'SM City Marikina, Marcos Highway, Calumpang, Marikina' },
  { brand: 'Karofi', name: 'Ayala Malls The 30th', type: 'Inline', address: 'Lower Ground Floor, 30 Meralco Avenue, Barangay Ugong, Pasig City', q: 'Ayala Malls The 30th, Meralco Avenue, Pasig' },
  { brand: 'Karofi', name: 'Greenhouse at Village Square Alabang', type: 'Kiosk', address: 'Ground floor, Don Mariano Lim Compound, Concha Cruz Dr, Las Piñas', q: 'Village Square, Concha Cruz Drive, Almanza, Las Piñas' },

  // ---------------- LIVOTEC ----------------
  { brand: 'Livotec', name: 'Ayala Malls The 30th', type: 'Kiosk', address: 'Lower Ground, 30 Meralco Avenue, Ortigas Center, Pasig City', q: 'Ayala Malls The 30th, Meralco Avenue, Pasig' },
  { brand: 'Livotec', name: 'Ali Mall', type: 'Kiosk', address: 'Ground Floor, P. Tuazon Blvd, Quezon City', q: 'Ali Mall, P. Tuazon Boulevard, Cubao, Quezon City' },
  { brand: 'Livotec', name: 'Farmers Plaza', type: 'Kiosk', address: 'Level 2, Araneta City, Socorro, Cubao, Quezon City', q: 'Farmers Plaza, Araneta City, Cubao, Quezon City' },
  { brand: 'Livotec', name: 'Vista Mall Las Piñas', type: 'Kiosk', address: 'Ground Floor, Alabang Zapote Road, Pamplona Dos, Las Piñas', q: 'Vista Mall Las Piñas, Alabang-Zapote Road, Pamplona Dos, Las Piñas' },
  { brand: 'Livotec', name: 'Wilcon City Center', type: 'Kiosk', address: 'Ground Floor, 121 Visayas Ave, Project 6, Quezon City', q: 'Wilcon City Center, 121 Visayas Avenue, Project 6, Quezon City' },
  { brand: 'Livotec', name: 'Fisher Mall Malabon', type: 'Kiosk', address: '2nd Mezzanine Floor, C-4 Road cor. Dagat-Dagatan Ave, Longos, Malabon', q: 'Fisher Mall Malabon, C-4 Road, Longos, Malabon' },
  { brand: 'Livotec', name: 'Sta. Lucia East Mall', type: 'Kiosk', address: '3rd Floor, Marcos Highway cor. Imelda Ave, San Isidro, Cainta, Rizal', q: 'Sta. Lucia East Grand Mall, Marcos Highway, Cainta, Rizal' },

  // ---------------- WILCON ----------------
  { brand: 'Wilcon', name: 'Wilcon Commonwealth', type: '', address: '16 Commonwealth Ave, 1121 Quezon City', q: 'Wilcon Depot Commonwealth, 16 Commonwealth Avenue, Quezon City' },
  { brand: 'Wilcon', name: 'Wilcon Balintawak', type: '', address: '1274 EDSA Balintawak, Quezon City', q: 'Wilcon Depot Balintawak, 1274 EDSA, Quezon City' },
  { brand: 'Wilcon', name: 'Wilcon Quezon Ave', type: '', address: '24 Quezon Ave, 1113 Quezon City', q: 'Wilcon Depot Quezon Avenue, 24 Quezon Avenue, Quezon City' },
  { brand: 'Wilcon', name: 'Wilcon Libis', type: '', address: '90 E. Rodriguez Jr. Ave, Ugong Norte, Quezon City', q: 'Wilcon Depot, 90 E. Rodriguez Jr. Avenue, Ugong Norte, Quezon City' },
  { brand: 'Wilcon', name: 'Wilcon Marcos Highway', type: '', address: 'Marcos Hi-way, Brgy. Mayamot, Antipolo City', q: 'Wilcon Depot Marcos Highway, Mayamot, Antipolo' },
  { brand: 'Wilcon', name: 'Wilcon San Isidro', type: '', address: 'Lot 2-A Brgy. San Isidro, Antipolo City, Rizal', q: 'Wilcon Depot San Isidro, Antipolo, Rizal' },
  { brand: 'Wilcon', name: 'Wilcon IT Hub Makati', type: '', address: 'Chino Roces Avenue, Brgy. Bangkal, Makati City', q: 'Wilcon IT Hub, Chino Roces Avenue, Bangkal, Makati' },
  { brand: 'Wilcon', name: 'Wilcon Filinvest', type: '', address: 'B29 Alabang Zapote Rd. cor. Bridgeway Ave., Filinvest Corporate City, Muntinlupa City', q: 'Wilcon Depot Filinvest, Bridgeway Avenue, Filinvest City, Muntinlupa' },
  { brand: 'Wilcon', name: 'Wilcon Alabang (Las Piñas)', type: '', address: '8003 Real St., Alabang Zapote Road, Almanza Uno, Las Piñas', q: 'Wilcon Depot Alabang, Real Street, Alabang-Zapote Road, Las Piñas' }
];
var TOOL_BRANDS = ['Karofi', 'Livotec', 'Wilcon'];

function toolCacheKey_(prefix, text) {
  return prefix + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, String(text).toLowerCase()));
}

/** Surcharge: every driving route Google suggests between two places. */
function toolRoutes_(origin, destination) {
  origin = String(origin || '').trim();
  destination = String(destination || '').trim();
  if (!origin || !destination) throw new Error('Enter both locations.');
  const cache = CacheService.getScriptCache();
  const key = toolCacheKey_('tr_', origin + '|' + destination);
  const hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  const dir = Maps.newDirectionFinder().setOrigin(origin).setDestination(destination)
    .setMode(Maps.DirectionFinder.Mode.DRIVING).setAlternatives(true).setRegion('ph').setLanguage('en').getDirections();
  if (dir.status !== 'OK' || !dir.routes || !dir.routes.length) {
    throw new Error({ NOT_FOUND: 'Google Maps couldn’t find one of the locations. Try adding the barangay or city.',
      ZERO_RESULTS: 'Google Maps found no driving route between these places.' }[dir.status] || ('Google Maps returned: ' + dir.status));
  }
  const leg0 = dir.routes[0].legs[0];
  const out = {
    from: leg0.start_address, to: leg0.end_address,
    routes: dir.routes.map(r => ({ km: r.legs[0].distance.value / 1000, sec: r.legs[0].duration.value, via: r.summary || '' }))
      .sort((a, b) => a.km - b.km)
  };
  cache.put(key, JSON.stringify(out), 21600);
  return out;
}

/** Store pins: looked up on Google Maps once, then kept in Script Properties. */
function toolPinKey_(s) { return 'tpin_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, s.brand + '|' + s.q)); }
function toolPins_() {
  const props = PropertiesService.getScriptProperties();
  const all = props.getProperties();
  const pins = {}, save = {};
  let geo = null;
  TOOL_STORES.forEach(s => {
    const k = toolPinKey_(s);
    if (all[k]) { pins[k] = JSON.parse(all[k]); return; }
    geo = geo || Maps.newGeocoder().setRegion('ph').setLanguage('en');
    try {
      const g = geo.geocode(s.q);
      if (g.status === 'OK' && g.results.length) {
        const r = g.results[0];
        pins[k] = { lat: r.geometry.location.lat, lng: r.geometry.location.lng, addr: r.formatted_address };
        save[k] = JSON.stringify(pins[k]);
      }
    } catch (e) { /* retried next time */ }
  });
  if (Object.keys(save).length) props.setProperties(save);
  return pins;
}
function toolKm_(a, b) {
  const R = 6371, t = Math.PI / 180, dLat = (b.lat - a.lat) * t, dLng = (b.lng - a.lng) * t;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
function toolDrive_(origin, s) {
  const cache = CacheService.getScriptCache();
  const key = toolCacheKey_('td_', origin.lat.toFixed(4) + ',' + origin.lng.toFixed(4) + '|' + s.lat + ',' + s.lng);
  const hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  try {
    const dir = Maps.newDirectionFinder().setOrigin(origin.lat, origin.lng).setDestination(s.lat, s.lng)
      .setMode(Maps.DirectionFinder.Mode.DRIVING).setAlternatives(true).setRegion('ph').getDirections();
    if (dir.status !== 'OK' || !dir.routes.length) return null;
    let best = null;
    dir.routes.forEach(r => { const l = r.legs[0]; if (!best || l.distance.value < best.m) best = { m: l.distance.value, sec: l.duration.value }; });
    const res = { km: best.m / 1000, sec: best.sec };
    cache.put(key, JSON.stringify(res), 21600);
    return res;
  } catch (e) { return null; }
}

/** Store Finder: nearest stores of each brand by real driving distance. */
function toolStores_(location, perBrand) {
  location = String(location || '').trim();
  if (!location) throw new Error('Enter the customer’s location.');
  const show = Math.min(5, Math.max(1, Number(perBrand) || 3));
  const cache = CacheService.getScriptCache();
  const key = toolCacheKey_('tn_' + show + '_', location);
  const hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  const geo = Maps.newGeocoder().setRegion('ph').setLanguage('en');
  let origin, label;
  const m = location.match(/^\s*(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*$/);
  if (m) {
    origin = { lat: +m[1], lng: +m[2] };
    const rev = geo.reverseGeocode(origin.lat, origin.lng);
    label = rev.results && rev.results.length ? rev.results[0].formatted_address : location;
  } else {
    const g = geo.geocode(location);
    if (g.status !== 'OK' || !g.results.length) throw new Error('Google Maps couldn’t find “' + location + '”. Try adding the barangay or city.');
    origin = { lat: g.results[0].geometry.location.lat, lng: g.results[0].geometry.location.lng };
    label = g.results[0].formatted_address;
  }
  const pins = toolPins_();
  const out = { customer: { text: location, address: label, lat: origin.lat, lng: origin.lng }, brands: {}, unpinned: [] };
  TOOL_BRANDS.forEach(brand => {
    let list = [];
    TOOL_STORES.forEach(s => {
      if (s.brand !== brand) return;
      const p = pins[toolPinKey_(s)];
      if (!p) { out.unpinned.push(s.brand + ' ' + s.name); return; }
      list.push({ brand: s.brand, name: s.name, type: s.type, address: s.address, q: s.q, lat: p.lat, lng: p.lng, straightKm: toolKm_(origin, p) });
    });
    list.sort((a, b) => a.straightKm - b.straightKm);
    list = list.slice(0, show + 1);
    list.forEach(s => { const d = toolDrive_(origin, s); s.km = d ? d.km : null; s.sec = d ? d.sec : null; });
    list.sort((a, b) => (a.km == null ? a.straightKm * 1.5 : a.km) - (b.km == null ? b.straightKm * 1.5 : b.km));
    out.brands[brand] = list.slice(0, show);
  });
  cache.put(key, JSON.stringify(out), 21600);
  return out;
}

/* =====================================================================
 * TELESALES TOOLS — Quotation Maker, Customer Information Form, Spiels, Images
 * Quote/CIF pages + data live in this project: QuotePage.html, CifPage.html, ToolBase.html,
 * ToolQuoteData.gs, ToolQuoteImages*.gs, ToolCifImages.gs (copied from the old Telesales Tools app).
 * Spiels are kept in Script Properties; images are files in a Drive folder with one index file.
 * ===================================================================== */
function toolPage_(name) {
  if (name !== 'quote' && name !== 'cif') throw new Error('Unknown tool');
  const imgs = {};
  if (name === 'quote') {
    [typeof QIMG_LOGOS !== 'undefined' ? QIMG_LOGOS : null, typeof QIMG_KAROFI !== 'undefined' ? QIMG_KAROFI : null,
     typeof QIMG_LIVOTEC !== 'undefined' ? QIMG_LIVOTEC : null].forEach(p => { if (p) Object.keys(p).forEach(k => imgs[k] = p[k]); });
    imgs.__missing = [];
  }
  return {
    css: HtmlService.createHtmlOutputFromFile('ToolBase').getContent(),
    html: HtmlService.createHtmlOutputFromFile(name === 'quote' ? 'QuotePage' : 'CifPage').getContent(),
    qdata: QUOTE_DATA,
    promo: name === 'quote' ? promoRead_() : null,
    qimg: name === 'quote' ? imgs : null,
    cifimg: name === 'cif' && typeof CIF_IMAGES !== 'undefined' ? CIF_IMAGES : null
  };
}

/* ---------------- Spiels ---------------- */
const SPIEL_PREFIX = 'spiel_';
function toolSpiels_() {
  const all = PropertiesService.getScriptProperties().getProperties(), out = [];
  Object.keys(all).forEach(k => { if (k.indexOf(SPIEL_PREFIX) === 0) { try { out.push(JSON.parse(all[k])); } catch (e) {} } });
  return { items: out, ver: Number(all.spiels_ver || 0) };
}
function toolSpielBump_() {
  const p = PropertiesService.getScriptProperties();
  const v = Number(p.getProperty('spiels_ver') || 0) + 1;
  p.setProperty('spiels_ver', String(v));
  return v;
}
function toolSpielSave_(user, s) {
  if (!s || typeof s !== 'object') throw new Error('Nothing to save.');
  const title = String(s.title || '').trim(), body = String(s.body || '').replace(/\r/g, '').trim();
  if (!title) throw new Error('Please add a title.');
  if (!body) throw new Error('Please add the spiel text.');
  const clean = {
    id: s.id ? String(s.id).replace(/[^a-z0-9\-]/gi, '').slice(0, 60) : Utilities.getUuid().slice(0, 8),
    title: title.slice(0, 120),
    brand: ['Karofi', 'Livotec', 'General'].indexOf(s.brand) >= 0 ? s.brand : 'Karofi',
    tags: (Array.isArray(s.tags) ? s.tags : []).map(t => String(t).trim().slice(0, 40)).filter((t, i, a) => t && a.indexOf(t) === i).slice(0, 12),
    mostUsed: !!s.mostUsed, body: body, updated: Date.now(), by: user.name
  };
  if (s.note && String(s.note).trim()) clean.note = String(s.note).trim().slice(0, 500);
  const json = JSON.stringify(clean);
  if (Utilities.newBlob(json).getBytes().length > 8800) throw new Error('This spiel is too long to save (about 8,000 characters max).');
  PropertiesService.getScriptProperties().setProperty(SPIEL_PREFIX + clean.id, json);
  return { item: clean, ver: toolSpielBump_() };
}
function toolSpielDelete_(id) {
  id = String(id || '').replace(/[^a-z0-9\-]/gi, '');
  if (!id) throw new Error('Missing spiel');
  PropertiesService.getScriptProperties().deleteProperty(SPIEL_PREFIX + id);
  return { ver: toolSpielBump_() };
}

/* ---------------- Images ---------------- */
const IMG_INDEX_NAME = '_portal_images_index.json';
const IMG_MAX_BYTES = 8 * 1024 * 1024;
function toolImgFolder_() {
  const p = PropertiesService.getScriptProperties();
  const id = p.getProperty('tool_images_folder');
  if (id) { try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  const it = DriveApp.getFoldersByName('Telesales Tools – Images');
  const folder = it.hasNext() ? it.next() : DriveApp.createFolder('Telesales Tools – Images');
  p.setProperty('tool_images_folder', folder.getId());
  return folder;
}
function toolImgIndexFile_() {
  const p = PropertiesService.getScriptProperties();
  const id = p.getProperty('tool_images_index');
  if (id) { try { const f = DriveApp.getFileById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  const folder = toolImgFolder_();
  const it = folder.getFilesByName(IMG_INDEX_NAME);
  const file = it.hasNext() ? it.next() : folder.createFile(IMG_INDEX_NAME, JSON.stringify({ items: [] }), 'application/json');
  p.setProperty('tool_images_index', file.getId());
  return file;
}
function toolImgRead_() {
  try { const o = JSON.parse(toolImgIndexFile_().getBlob().getDataAsString()); return o && Array.isArray(o.items) ? o : { items: [] }; }
  catch (e) { return { items: [] }; }
}
function toolImgWrite_(idx) {
  toolImgIndexFile_().setContent(JSON.stringify(idx));
  const p = PropertiesService.getScriptProperties();
  const v = Number(p.getProperty('images_ver') || 0) + 1;
  p.setProperty('images_ver', String(v));
  return v;
}
function toolImgMeta_(m) {
  m = m || {};
  return {
    title: String(m.title || '').trim().slice(0, 140) || 'Untitled image',
    brand: ['Karofi', 'Livotec', 'General'].indexOf(m.brand) >= 0 ? m.brand : 'Karofi',
    tags: (Array.isArray(m.tags) ? m.tags : []).map(t => String(t).trim().replace(/^#/, '').slice(0, 40)).filter((t, i, a) => t && a.indexOf(t) === i).slice(0, 12),
    keywords: String(m.keywords || '').trim().slice(0, 600)
  };
}
function toolImages_() { return { items: toolImgRead_().items }; }
function toolImageData_(id) {
  const it = toolImgRead_().items.find(x => x.id === id);
  if (!it) throw new Error('This image was deleted by someone else.');
  const blob = DriveApp.getFileById(it.fileId).getBlob();
  return { mime: it.mime || blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) };
}
function toolImageAdd_(user, meta, base64) {
  if (!base64) throw new Error('No image data received.');
  const mime = /^image\/(png|jpeg|webp|gif)$/.test(meta && meta.mime) ? meta.mime : 'image/jpeg';
  const bytes = Utilities.base64Decode(base64);
  if (bytes.length > IMG_MAX_BYTES) throw new Error('Image is too large (8 MB max).');
  let thumb = String((meta && meta.thumb) || '');
  if (thumb.length > 60000 || thumb.indexOf('data:image/') !== 0) thumb = '';
  const idx = toolImgRead_();
  const hash = String((meta && meta.hash) || '').slice(0, 80);
  if (hash) { const dup = idx.items.find(x => x.hash === hash); if (dup) return { duplicate: true, item: dup }; }
  const m = toolImgMeta_(meta);
  const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' }[mime];
  const file = toolImgFolder_().createFile(Utilities.newBlob(bytes, mime, m.title.replace(/[\\\/:*?"<>|]+/g, ' ').slice(0, 80) + '.' + ext));
  const now = Date.now();
  const item = { id: Utilities.getUuid().slice(0, 12), fileId: file.getId(), mime: mime, title: m.title, brand: m.brand, tags: m.tags,
    keywords: m.keywords, w: Number(meta.w) || 0, h: Number(meta.h) || 0, bytes: bytes.length, hash: hash, thumb: thumb, added: now, updated: now, by: user.name };
  idx.items.push(item);
  return { item: item, ver: toolImgWrite_(idx) };
}
function toolImageUpdate_(id, meta) {
  const idx = toolImgRead_();
  const it = idx.items.find(x => x.id === id);
  if (!it) throw new Error('This image was deleted by someone else.');
  const m = toolImgMeta_(meta);
  it.title = m.title; it.brand = m.brand; it.tags = m.tags; it.keywords = m.keywords; it.updated = Date.now();
  return { item: it, ver: toolImgWrite_(idx) };
}
function toolImageDelete_(id) {
  const idx = toolImgRead_();
  const it = idx.items.find(x => x.id === id);
  if (!it) return { ver: 0 };
  idx.items = idx.items.filter(x => x.id !== id);
  try { DriveApp.getFileById(it.fileId).setTrashed(true); } catch (e) {}
  return { item: it, ver: toolImgWrite_(idx) };
}

/** One-time: run from the editor to bring in the spiels and image list exported from the old Telesales Tools app. */
function toolImport() {
  const it = DriveApp.getFilesByName('telesales_portal_import.json');
  if (!it.hasNext()) throw new Error('Export file not found');
  const data = JSON.parse(it.next().getBlob().getDataAsString());
  const props = PropertiesService.getScriptProperties();
  const batch = {};
  (data.spiels || []).forEach(s => { if (s && s.id) batch[SPIEL_PREFIX + String(s.id).replace(/[^a-z0-9\-]/gi, '')] = JSON.stringify(s); });
  props.setProperties(batch);
  toolSpielBump_();
  if (data.folderId) props.setProperty('tool_images_folder', data.folderId);
  props.deleteProperty('tool_images_index');
  const idx = toolImgRead_();
  const have = {}; idx.items.forEach(x => have[x.id] = 1);
  (data.images || []).forEach(x => { if (x && x.id && !have[x.id]) idx.items.push(x); });
  toolImgWrite_(idx);
  Logger.log('Imported ' + Object.keys(batch).length + ' spiels and ' + idx.items.length + ' images (folder ' + toolImgFolder_().getName() + ')');
}


/* ---------------- News & promo pictures ----------------
   Uploaded pictures stay private in Drive. The website shows them through publicImage,
   which only hands out files that a news post or the current promo actually uses. */
const PUB_IMG_MAX = 6 * 1024 * 1024;
function pubImgFolder_() {
  const p = PropertiesService.getScriptProperties();
  const id = p.getProperty('pub_images_folder');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const folder = DriveApp.createFolder('Telesales Portal – News & Promo pictures');
  p.setProperty('pub_images_folder', folder.getId());
  return folder;
}
function uploadImage_(base64, mime, name) {
  if (!base64) throw new Error('No picture received.');
  mime = /^image\/(png|jpeg|webp|gif)$/.test(mime) ? mime : 'image/jpeg';
  const bytes = Utilities.base64Decode(base64);
  if (bytes.length > PUB_IMG_MAX) throw new Error('Picture is too large (6 MB max).');
  const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' }[mime];
  const file = pubImgFolder_().createFile(Utilities.newBlob(bytes, mime, String(name || 'picture').replace(/[\\\/:*?"<>|]+/g, ' ').slice(0, 80) + '.' + ext));
  return { ref: 'drive:' + file.getId() };
}
function usedImageRefs_() {
  const refs = {};
  readRows_('News').forEach(r => { const v = String(r['Image URL'] || ''); if (v.indexOf('drive:') === 0) refs[v] = 1; });
  const pr = promoRead_();
  if (pr) ['karofi', 'livotec'].forEach(b => { ((pr.banner && pr.banner[b] && pr.banner[b].images) || []).forEach(v => { if (String(v).indexOf('drive:') === 0) refs[v] = 1; }); });
  return refs;
}
function publicImage_(ref) {
  ref = String(ref || '');
  if (ref.indexOf('drive:') !== 0 || !usedImageRefs_()[ref]) throw new Error('Picture not found');
  const cache = CacheService.getScriptCache(), key = 'pimg_' + ref.slice(6);
  const n = Number(cache.get(key + '_n') || 0);
  if (n) {
    const parts = cache.getAll(Array.from({ length: n }, (_, i) => key + '_' + i));
    const joined = Array.from({ length: n }, (_, i) => parts[key + '_' + i]).join('');
    if (joined && Object.keys(parts).length === n) return { url: joined };
  }
  const blob = DriveApp.getFileById(ref.slice(6)).getBlob();
  const url = 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes());
  const size = 90000, chunks = {};
  for (let i = 0; i * size < url.length; i++) chunks[key + '_' + i] = url.slice(i * size, (i + 1) * size);
  const count = Object.keys(chunks).length;
  if (count <= 60) { try { cache.putAll(chunks, 21600); cache.put(key + '_n', String(count), 21600); } catch (e) {} }
  return { url: url };
}

/* ---------------- Monthly promotions (Karofi + Livotec) ----------------
   One promo is live at a time. Discounts are fractions (0.2 = 20%) per product, for a
   normal day and a double day; the Quotation Maker applies them automatically. */
function promoRead_() {
  const p = PropertiesService.getScriptProperties();
  const keys = Number(p.getProperty('promo_n') || 0);
  if (!keys) return null;
  let s = '';
  for (let i = 0; i < keys; i++) s += p.getProperty('promo_' + i) || '';
  try { return JSON.parse(s); } catch (e) { return null; }
}
function promoProducts_() {
  const out = {};
  ['karofi', 'livotec'].forEach(b => { out[b] = ((QUOTE_DATA[b] && QUOTE_DATA[b].units) || []).map(u => ({ name: u.name, price: u.price })); });
  return out;
}
function promoGet_() {
  let promo = promoRead_();
  if (!promo && QUOTE_DATA.promo) {
    const P = QUOTE_DATA.promo;  // first time: start from the promo in QuoteData.gs
    promo = { month: P.month || '', doubleLabel: P.doubleLabel || 'Double Day', validUntil: '', banner: { karofi: { title: '', details: '', images: [] }, livotec: { title: '', details: '', images: [] } },
      products: { karofi: P.karofi || {}, livotec: P.livotec || {} }, seeded: true };
  }
  return { promo: promo, products: promoProducts_() };
}
function promoClean_(x) {
  x = x || {};
  const num = v => (v === '' || v == null || isNaN(Number(v)) ? null : Math.max(0, Math.min(1, Math.round(Number(v) * 1000) / 1000)));
  const txt = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  const out = { month: txt(x.month, 40), doubleLabel: txt(x.doubleLabel, 60) || 'Double Day', validUntil: txt(x.validUntil, 10), banner: {}, products: {} };
  if (!out.month) throw new Error('Pick the promo month.');
  ['karofi', 'livotec'].forEach(b => {
    const bn = (x.banner && x.banner[b]) || {};
    out.banner[b] = { title: txt(bn.title, 140), details: txt(bn.details, 4000),
      images: (Array.isArray(bn.images) ? bn.images : []).map(String).filter(v => /^drive:[\w-]+$|^https:\/\//.test(v)).slice(0, 6) };
    const src = (x.products && x.products[b]) || {}, dst = {};
    Object.keys(src).slice(0, 80).forEach(name => {
      const r = src[name] || {}, o = { normal: num(r.normal), double: num(r.double) };
      ['cc', 'hc', 'gwp', 'note'].forEach(k => { const v = txt(r[k], 200); if (v) o[k] = v; });
      if (o.normal != null || o.double != null || o.cc || o.hc || o.gwp || o.note) dst[txt(name, 120)] = o;
    });
    out.products[b] = dst;
  });
  return out;
}
function promoSave_(user, promo) {
  const clean = promoClean_(promo);
  clean.updated = new Date().toISOString(); clean.by = user.name;
  const s = JSON.stringify(clean), size = 8000, p = PropertiesService.getScriptProperties(), old = Number(p.getProperty('promo_n') || 0);
  const parts = {};
  for (let i = 0; i * size < s.length; i++) parts['promo_' + i] = s.slice(i * size, (i + 1) * size);
  const n = Object.keys(parts).length;
  parts.promo_n = String(n);
  p.setProperties(parts);
  for (let i = n; i < old; i++) p.deleteProperty('promo_' + i);
  return { promo: clean };
}

/* Callback Queue → FILTER LEADS: logging a result on a callback that came from
   FILTER LEADS also writes it into that customer's next empty CALL # column.
   The DATE column beside it stamps the time by itself (its own formula). */
const FILTER_RESULT_NAMES = {
  'purchased': 'Purchased', 'already purchased': 'Already Purchased', 'uncontacted': 'Uncontacted',
  'not needed': 'Not needed', 'wrong number': 'Wrong Number', 'callback again': 'Callback',
  'for service': 'For Service', 'taking care': 'Taking care'
};

function callbackResult_(user, p) {
  const cb = readRows_('Callbacks').find(r => String(r.ID) === String(p.id));
  if (!cb) throw new Error('Callback not found');
  if (user.role !== 'admin' && cb.Agent !== user.name) throw new Error('Not your record');
  const again = p.result === 'Callback again';
  const row = again
    ? { Status: 'Open', Result: 'Callback again', Due: p.due || cb.Due, Note: p.note != null ? p.note : cb.Note }
    : { Status: 'Done', Result: p.result, Note: p.note != null ? p.note : cb.Note };
  let sheet = '';
  if (cb.Source === 'Filter Leads') {
    try { sheet = writeFilterResult_(cb, p.result); } catch (e) { sheet = 'Not written to FILTER LEADS: ' + e.message; }
  }
  const saved = update_(user, 'Callbacks', cb.ID, row);
  return { row: saved, sheet: sheet };
}

function writeFilterResult_(cb, result) {
  const label = FILTER_RESULT_NAMES[String(result).toLowerCase()];
  if (!label) return '';
  const sh = SpreadsheetApp.openById(FILTER_LEADS_ID).getSheetByName('Data');
  const v = sh.getDataRange().getDisplayValues();
  const H = v[0].map(h => String(h).trim().toUpperCase());
  const ci = (n, f) => { const i = H.indexOf(n); return i >= 0 ? i : f; };
  const cRep = ci('SALES REPAGE', 1), cName = ci('CUSTOMER NAME', 4), cPhone = ci('CONTACT NUMBER', 5);
  const callCols = []; H.forEach((h, i) => { if (/^CALL #\d/.test(h)) callCols.push(i); });
  const digits = x => String(x || '').replace(/\D/g, '').slice(-10);
  const norm = x => String(x || '').toLowerCase().replace(/[^a-z]/g, '');
  const same = r => r > 0 && r < v.length &&
    ((digits(cb.Phone) && digits(v[r][cPhone]) === digits(cb.Phone)) || (norm(cb.Customer) && norm(v[r][cName]) === norm(cb.Customer)));
  // The row saved with the callback, or (if rows moved) the same customer found by phone or name
  let r = Number(cb.Ref) - 1;
  if (!same(r)) {
    r = -1;
    for (let i = 1; i < v.length; i++) if (same(i) && samePerson_(v[i][cRep], cb.Agent)) { r = i; break; }
    if (r < 0) for (let i = 1; i < v.length; i++) if (same(i)) { r = i; break; }
  }
  if (r < 0) throw new Error('customer not found in the sheet');
  if (!samePerson_(v[r][cRep], cb.Agent)) throw new Error('this lead belongs to ' + v[r][cRep]);
  const col = callCols.find(i => !String(v[r][i] || '').trim());
  if (col == null) throw new Error('all ' + callCols.length + ' call columns are already used');
  const cell = sh.getRange(r + 1, col + 1);
  // Use the exact wording of that column's dropdown (e.g. "Not Needed" vs "Not needed")
  let value = label;
  const dv = cell.getDataValidation();
  if (dv && dv.getCriteriaType() === SpreadsheetApp.DataValidationCriteria.VALUE_IN_LIST) {
    const hit = dv.getCriteriaValues()[0].find(o => String(o).toLowerCase() === label.toLowerCase());
    if (hit) value = hit;
  }
  cell.setValue(value);
  return 'Saved "' + value + '" in ' + H[col] + ' (row ' + (r + 1) + ')';
}

/* =====================================================================
 * LEADS INTAKE (Meta Leads Center CSV: Business Suite → Leads Center → Download leads)
 * One upload per Facebook Page (Karofi / Livotec). Leads from this month and the
 * last 3 months are kept; an upload replaces that Page's leads.
 * Everyone sees the daily totals; agents see names and numbers of leads they own.
 * ===================================================================== */
const FB_LEADS_SHEET = 'FB Leads';
const FB_LEADS_COLS = ['ID', 'Page', 'Created', 'Date', 'Month', 'Name', 'Phone', 'Email', 'Source', 'Channel', 'Stage', 'Owner', 'Labels'];

function fbLeadsSheet_() {
  const ss = ss_();
  let sh = ss.getSheetByName(FB_LEADS_SHEET);
  if (!sh) {
    sh = ss.insertSheet(FB_LEADS_SHEET);
    sh.getRange(1, 1, 1, FB_LEADS_COLS.length).setValues([FB_LEADS_COLS]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.getRange('A:Z').setNumberFormat('@');
  }
  return sh;
}

function importFbLeads_(page, rows, fileName) {
  page = String(page || '').trim();
  if (['Karofi', 'Livotec'].indexOf(page) < 0) throw new Error('Choose the Page: Karofi or Livotec');
  if (!Array.isArray(rows)) throw new Error('No leads received');
  if (rows.length > 60000) throw new Error('Too many leads in one upload (max 60,000)');
  const now = new Date();
  const y = Number(Utilities.formatDate(now, TZ, 'yyyy')), m = Number(Utilities.formatDate(now, TZ, 'MM'));
  const from = Utilities.formatDate(new Date(Date.UTC(y, m - 1 - 3, 1)), 'UTC', 'yyyy-MM-dd');
  const seen = {};
  const fresh = [];
  rows.forEach(r => {
    const created = String(r.created || '').slice(0, 16);
    const date = created.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < from) return;
    const id = page.charAt(0) + '-' + created + '-' + String(r.name || '').slice(0, 40);
    if (seen[id]) return;
    seen[id] = true;
    fresh.push([id, page, created, date, date.slice(0, 7), String(r.name || ''), String(r.phone || ''), String(r.email || ''),
      String(r.source || ''), String(r.channel || ''), String(r.stage || ''), String(r.owner || ''), String(r.labels || '').slice(0, 300)]);
  });
  fresh.sort((a, b) => String(b[2]).localeCompare(String(a[2])));
  withLock_(() => {
    const sh = fbLeadsSheet_();
    const last = sh.getLastRow();
    const keep = last > 1 ? sh.getRange(2, 1, last - 1, FB_LEADS_COLS.length).getValues()
      .filter(x => x[1] && x[1] !== page && String(x[3]) >= from) : [];
    const all = keep.concat(fresh);
    if (last > 1) sh.getRange(2, 1, last - 1, FB_LEADS_COLS.length).clearContent();
    if (all.length) sh.getRange(2, 1, all.length, FB_LEADS_COLS.length).setValues(all);
  });
  const stamp = now_();
  PropertiesService.getScriptProperties().setProperty('FBLEADS_SYNC_' + page.toUpperCase(),
    stamp + (fileName ? ' (' + String(fileName).slice(0, 60) + ')' : ''));
  return { count: fresh.length, from: from, lastSync: stamp };
}

function leadsIntake_(user) {
  const isAdmin = user.role === 'admin';
  const sh = fbLeadsSheet_();
  const last = sh.getLastRow();
  const v = last > 1 ? sh.getRange(2, 1, last - 1, FB_LEADS_COLS.length).getDisplayValues() : [];
  const me = readRows_('Agents').find(a => a.ID === user.id) || {};
  const names = [user.name, me['Odoo Name'], me['Facebook Name']].filter(Boolean);
  const mine = {};
  const isMine = owner => {
    if (!(owner in mine)) mine[owner] = !!owner && names.some(n => samePerson_(n, owner) ||
      String(n).trim().toLowerCase() === String(owner).trim().toLowerCase());
    return mine[owner];
  };
  const rows = v.map(x => {
    const show = isAdmin || isMine(x[11]);
    // [page, created, name, phone, email, source, channel, stage, owner, labels, mine]
    return [x[1], x[2], show ? x[5] : '', show ? x[6] : '', show ? x[7] : '', x[8], x[9], x[10], x[11], show ? x[12] : '', show && !isAdmin ? 1 : 0];
  });
  const sp = PropertiesService.getScriptProperties();
  return { rows: rows, sync: { Karofi: sp.getProperty('FBLEADS_SYNC_KAROFI') || '', Livotec: sp.getProperty('FBLEADS_SYNC_LIVOTEC') || '' } };
}

/* =====================================================================
 * OPEN QUOTATIONS (for My Day and the Callback Queue): Telesales quotations
 * still in Quotation / Quotation Sent, created in the last 45 days.
 * ===================================================================== */
function syncOdooQuotes_(a) {
  const since = Utilities.formatDate(new Date(Date.now() - 45 * 86400000), 'UTC', 'yyyy-MM-dd HH:mm:ss');
  const qs = odooKw_(a, 'sale.order', 'search_read', [[
    ['create_date', '>=', since], ['sale_order_status', 'in', ['draft', 'sent']], ['crm_team_region_id.name', '=', ODOO_REGION]
  ]], { fields: ['name', 'create_date', 'partner_id', 'user_id', 'amount_total', 'sale_order_status', 'order_line'], order: 'create_date desc', limit: 3000 });
  const pids = Object.keys(qs.reduce((m, q) => { if (q.partner_id) m[q.partner_id[0]] = 1; return m; }, {})).map(Number);
  const phone = {};
  for (let i = 0; i < pids.length; i += 300) {
    let res;
    try { res = odooKw_(a, 'res.partner', 'read', [pids.slice(i, i + 300), ['phone', 'mobile']]); }
    catch (e) { res = odooKw_(a, 'res.partner', 'read', [pids.slice(i, i + 300), ['phone']]); }
    res.forEach(p => { phone[p.id] = p.phone || p.mobile || ''; });
  }
  const lineIds = [].concat.apply([], qs.map(q => q.order_line || []));
  const prod = {};
  for (let i = 0; i < lineIds.length; i += 500) {
    odooKw_(a, 'sale.order.line', 'read', [lineIds.slice(i, i + 500), ['order_id', 'product_id', 'product_uom_qty']]).forEach(l => {
      if (l.product_id) (prod[l.order_id[0]] = prod[l.order_id[0]] || []).push(Number(l.product_uom_qty) + ' × ' + l.product_id[1]);
    });
  }
  const byOdooName = {};
  readRows_('Agents').forEach(r => { byOdooName[String(r['Odoo Name'] || r.Name).trim().toLowerCase()] = r.Name; });
  const agentOf = n => { const sp = odooName_(n); return byOdooName[sp.toLowerCase()] || sp; };
  const out = qs.map(q => ({
    ID: 'Q' + q.id, 'Order No': q.name, 'Odoo ID': String(q.id), Date: odooDay_(q.create_date),
    Customer: q.partner_id ? q.partner_id[1] : '', Phone: q.partner_id ? String(phone[q.partner_id[0]] || '') : '',
    Agent: q.user_id ? agentOf(q.user_id[1]) : '', Products: (prod[q.id] || []).join('\n'),
    Total: String(q.amount_total || 0), Status: q.sale_order_status === 'sent' ? 'Quotation Sent' : 'Quotation'
  }));
  withLock_(() => writeAll_('Quotes', out));
  return out.length;
}

/* =====================================================================
 * MY DAY: extra items for one agent's home page that live outside the
 * portal's own tables: Filter Leads callbacks and new Facebook leads.
 * Agents get their own; admins may pass any agent's name.
 * ===================================================================== */
function myDay_(user, agentName) {
  const isAdmin = user.role === 'admin';
  const agents = readRows_('Agents');
  const who = isAdmin && agentName ? String(agentName) : user.name;
  const rec = agents.find(a => a.Name === who) || (isAdmin ? {} : agents.find(a => a.ID === user.id) || {});
  const names = [who, rec['Odoo Name'], rec['Facebook Name']].filter(Boolean);
  const isHim = n => !!n && names.some(x => samePerson_(x, n) || String(x).trim().toLowerCase() === String(n).trim().toLowerCase());
  const out = { agent: who, agents: isAdmin ? agents.filter(a => a.Role === 'agent' && a.Status !== 'Inactive').map(a => a.Name) : [],
    filterCallbacks: [], filterNotCalled: 0, fbYesterday: 0, fbWeek: 0, fbLeads: [] };
  // FILTER LEADS: leads whose latest call status is Callback
  try {
    const v = SpreadsheetApp.openById(FILTER_LEADS_ID).getSheetByName('Data').getDataRange().getDisplayValues();
    const H = v[0].map(h => String(h).trim().toUpperCase());
    const ci = (n, f) => { const i = H.indexOf(n); return i >= 0 ? i : f; };
    const cRep = ci('SALES REPAGE', 1), cName = ci('CUSTOMER NAME', 4), cPhone = ci('CONTACT NUMBER', 5);
    const callCols = []; H.forEach((h, i) => { if (/^CALL #\d/.test(h)) callCols.push(i); });
    const cache = {};
    for (let r = 1; r < v.length; r++) {
      const rep = String(v[r][cRep] || '').trim();
      if (!rep) continue;
      if (!(rep in cache)) cache[rep] = isHim(rep);
      if (!cache[rep]) continue;
      let last = '', lastDate = '';
      callCols.forEach(i => { if (String(v[r][i] || '').trim()) { last = String(v[r][i]).trim(); lastDate = String(v[r][i - 1] || '').slice(0, 10); } });
      if (!last) { out.filterNotCalled++; continue; }
      if (last.toLowerCase().replace(/\s/g, '') === 'callback') {
        out.filterCallbacks.push({ row: r + 1, name: v[r][cName], phone: v[r][cPhone], lastDate: lastDate, calls: callCols.filter(i => String(v[r][i] || '').trim()).length });
      }
    }
  } catch (e) { out.filterError = e.message; }
  // Leads Intake: leads assigned to this agent
  try {
    const sh = ss_().getSheetByName(FB_LEADS_SHEET);
    if (sh && sh.getLastRow() > 1) {
      const v = sh.getRange(2, 1, sh.getLastRow() - 1, FB_LEADS_COLS.length).getDisplayValues();
      const now = new Date();
      const day = n => Utilities.formatDate(new Date(now.getTime() - n * 86400000), TZ, 'yyyy-MM-dd');
      const y = day(1), wk = day(7);
      v.forEach(x => {
        if (!isHim(x[11])) return;
        if (x[3] === y) out.fbYesterday++;
        if (x[3] >= wk) { out.fbWeek++; if (x[10] === 'Intake' && out.fbLeads.length < 50) out.fbLeads.push({ created: x[2], name: x[5], phone: x[6], page: x[1], channel: x[9] }); }
      });
    }
  } catch (e) { out.fbError = e.message; }
  return out;
}
