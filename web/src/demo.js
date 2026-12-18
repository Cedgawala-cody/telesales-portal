// DEMO backend: mimics the Apps Script API using this browser's localStorage,
// so the site can be previewed before the Google Sheet is connected.
const KEY = 'tsp_demo_db';
const today = () => new Date().toISOString().slice(0, 10);
const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const lastFrom = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 2); return d.toISOString().slice(0, 10); };
const id = () => Math.random().toString(36).slice(2, 10).toUpperCase();

const TABLES = {
  Agents: { label: 'Agents', adminOnly: true, columns: [
    ['ID', 'id'], ['Name', 'text', 1], ['Username', 'text', 1], ['Role', 'select', 1, ['agent', 'admin']],
    ['Status', 'select', 1, ['Active', 'Inactive']], ['Team', 'text'], ['Contact', 'text'], ['Odoo Name', 'text', 0, null, 'Odoo Salesperson Name'],
    ['PinHash', 'secret', 0, null, 'PIN'], ['Updated At', 'updated']] },
  News: { label: 'News', adminWrite: true, columns: [
    ['ID', 'id'], ['Date', 'date'], ['Title', 'text', 1], ['Body', 'textarea', 1],
    ['Image URL', 'text'], ['Author', 'text'], ['Updated At', 'updated']] },
  Todos: { label: 'To-dos', ownerField: 'Agent', hidden: true, ownerDelete: true, columns: [['ID', 'id'], ['Agent', 'agent'], ['Title', 'text', 1], ['Due', 'text'], ['Done', 'text'], ['Updated At', 'updated']] },
  Callbacks: { label: 'Callbacks', ownerField: 'Agent', hidden: true, ownerDelete: true, columns: [['ID', 'id'], ['Agent', 'agent'], ['Customer', 'text', 1], ['Phone', 'text'], ['Source', 'text'], ['Ref', 'text'], ['Due', 'text'], ['Note', 'textarea'], ['Status', 'select', 0, ['Open', 'Done']], ['Result', 'text'], ['Updated At', 'updated']] },
  Prefs: { label: 'Settings', ownerField: 'Agent', hidden: true, ownerDelete: true, columns: [['ID', 'id'], ['Agent', 'agent'], ['Key', 'text', 1], ['Value', 'textarea']] },
  Quotes: { label: 'Open Quotations', ownerField: 'Agent', hidden: true, readOnly: true, columns: [['ID', 'id'], ['Order No', 'text'], ['Odoo ID', 'text'], ['Date', 'date'], ['Customer', 'text'], ['Phone', 'text'], ['Agent', 'agent'], ['Products', 'textarea'], ['Total', 'number'], ['Status', 'text']] },
  Leads: { label: 'Leads', ownerField: 'Agent', hidden: true, columns: [
    ['ID', 'id'], ['Date Added', 'date'], ['Customer', 'text', 1], ['Phone', 'text'], ['Address', 'text'],
    ['Product', 'text'], ['Agent', 'agent', 1],
    ['Status', 'select', 1, ['New', 'Contacted', 'Callback', 'Interested', 'Not Interested', 'Sold']],
    ['Follow-up Date', 'date'], ['Notes', 'textarea'], ['Updated At', 'updated']] },
  Sales: { label: 'Sales Orders', ownerField: 'Agent', readOnly: true, hidden: true, columns: [
    ['ID', 'id'], ['Order No', 'text'], ['Order Date', 'date'], ['Month', 'text', 0, null, null, { filter: true }],
    ['Customer', 'text'], ['Products', 'textarea'], ['Agent', 'agent'], ['Channel', 'text'], ['Sales Team', 'text'],
    ['Order Status', 'text', 0, null, null, { filter: true }], ['Untaxed', 'number', 0, null, null, { format: 'peso' }],
    ['Total', 'number', 0, null, null, { format: 'peso' }], ['Updated At', 'updated']] },
  Lines: { label: 'Sales Lines', ownerField: 'Agent', readOnly: true, hidden: true, columns: [
    ['ID', 'id'], ['Order No', 'text'], ['Order Date', 'date'], ['Month', 'text'], ['Agent', 'agent'], ['Sales Team', 'text'],
    ['Product', 'text'], ['Category', 'text'], ['Quantity', 'number'], ['Revenue', 'number']] },
  Rejected: { label: 'Rejected Quotations', ownerField: 'Agent', readOnly: true, hidden: true, columns: [
    ['ID', 'id'], ['Order No', 'text'], ['Order Date', 'date'], ['Month', 'text'], ['Customer', 'text'], ['Agent', 'agent'], ['Sales Team', 'text'], ['Total', 'number']] },
  Calls: { label: 'Calls', ownerField: 'Agent', readOnly: true, hidden: true, columns: [
    ['ID', 'id'], ['Date', 'date'], ['Month', 'text'], ['Agent', 'agent'], ['Pancake Name', 'text'], ['Outbound', 'number'], ['Answered', 'number'], ['Inbound', 'number'], ['Talk Minutes', 'number']] },
  AgentTargets: { label: 'Agent Targets', adminOnly: true, columns: [
    ['ID', 'id'], ['Month', 'text', 1, null, 'Month (YYYY-MM)'], ['Agent', 'agent', 1], ['Campaign', 'select', 0, ['Karofi', 'Livotec']],
    ['Monthly Revenue', 'number', 1, null, null, { format: 'peso' }], ['Monthly Units', 'number', 1],
    ['Week 1', 'number', 0, null, 'Week 1 Revenue', { format: 'peso' }], ['Week 2', 'number', 0, null, 'Week 2 Revenue', { format: 'peso' }], ['Week 3', 'number', 0, null, 'Week 3 Revenue', { format: 'peso' }],
    ['Week 4', 'number', 0, null, 'Week 4 Revenue', { format: 'peso' }], ['Week 5', 'number', 0, null, 'Week 5 Revenue', { format: 'peso' }],
    ['Calls per Day', 'number', 0, null, 'Calls per Day (Mon-Sat)'], ['Updated At', 'updated']] },
  Targets: { label: 'Targets', adminOnly: true, columns: [
    ['ID', 'id'], ['Month', 'text', 1, null, 'Month (YYYY-MM)'], ['Sales Team', 'text', 1], ['Target', 'number', 1, null, null, { format: 'peso' }], ['Updated At', 'updated']] },
};
const cols = (t) => TABLES[t].columns.map(([key, type, required, options, label, extra]) =>
  ({ key, type, required: !!required, options: options || null, label: label || key, filter: false, format: null, ...(extra || {}) }));
const ym = (d) => d.toISOString().slice(0, 7);
const PRODS = [['AquaFlow PHC11-100', 'Machine / Basic', 25191], ['Filter HP-6.2S', 'Filter', 5249], ['ThermoPure N69', 'Machine / Hot & Cold', 37493], ['PureFlow U05', 'Machine / Undersink', 18691], ['O-ring', 'Spare part', 26]];
function sampleLines(sales) {
  return sales.flatMap((s, i) => [0, 1].slice(0, 1 + (i % 2)).map((k) => { const p = PRODS[(i + k * 2) % PRODS.length]; const q = p[1] === 'Filter' ? 3 : 1;
    return { ID: s.ID + '-' + k, 'Order No': s['Order No'], 'Order Date': s['Order Date'], Month: s.Month, Agent: s.Agent, 'Sales Team': 'PHI Telesales Team', Product: p[0], Category: p[1], Quantity: String(q), Revenue: String(p[2] * q) }; }));
}
function sampleCalls() {
  const out = []; const d = new Date(); d.setDate(d.getDate() - 70);
  for (let i = 0; i <= 70; i++, d.setDate(d.getDate() + 1)) {
    if (d.getDay() === 0) continue;
    const day = d.toISOString().slice(0, 10);
    [['Demo Agent', 55], ['Second Agent', 38]].forEach(([a, base], k) => out.push({ ID: day + k, Date: day, Month: day.slice(0, 7), Agent: a, 'Pancake Name': a, Outbound: String(base + (i * 7 + k * 13) % 30), Answered: String(8 + (i * 3) % 12), Inbound: '0', 'Talk Minutes': String(20 + (i * 5) % 40) }));
  }
  return out;
}
function sampleSales() {
  const out = []; const names = ['Demo Agent', 'Second Agent']; const prods = ['Karofi Livotec 110', 'Filter set 1-2-3', 'Karofi SMAX Pro V', 'Livotec 506'];
  const today = new Date().getDate();
  for (let i = 0; i < 80; i++) {
    const back = i % 4; const day = 1 + (i * 7) % 28;
    if (back === 0 && day > today) continue;
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - back); d.setDate(day);
    const total = [19990, 2490, 24990, 22990][i % 4];
    out.push({ ID: 'S' + i, 'Order No': 'S' + String(4100 + i).padStart(5, '0'), 'Order Date': d.toISOString().slice(0, 10), Month: ym(d),
      Customer: 'Customer ' + (i + 1), Products: '1 × ' + prods[i % 4], Agent: names[i % 2 === 0 || i % 5 === 0 ? 0 : 1], Channel: 'PHI Telesales', 'Sales Team': 'PHI Telesales Team',
      'Order Status': i % 3 ? 'Sales Order' : 'Waiting Release', Untaxed: (total / 1.12).toFixed(2), Total: String(total), 'Updated At': now() });
  }
  return out;
}

function seed() {
  const sts = ['New', 'Contacted', 'Callback', 'Interested', 'Sold', 'Not Interested'];
  return {
    Agents: [
      { ID: 'A1', Name: 'Administrator', Username: 'admin', Role: 'admin', Status: 'Active', PinHash: '1234' },
      { ID: 'A2', Name: 'Demo Agent', Username: 'agent', Role: 'agent', Status: 'Active', Team: 'Filters', PinHash: '1111' },
      { ID: 'A3', Name: 'Second Agent', Username: 'agent2', Role: 'agent', Status: 'Active', Team: 'Filters', PinHash: '2222' },
    ],
    News: [
      { ID: 'N1', Date: today(), Title: 'December promo is live', Author: 'Administrator',
        Body: 'Offer the holiday filter bundle to every callback this week. Free installation within Metro Manila until Dec 31. Log every call result in your Leads page so the team dashboard stays accurate.' },
      { ID: 'N2', Date: '2026-12-01', Title: 'Welcome to the Telesales Portal', Author: 'Administrator',
        Body: 'Log in with your username and PIN to see your assigned leads.' },
    ],
    Sales: sampleSales(),
    Targets: [{ ID: 'T1', Month: new Date().toISOString().slice(0, 7), 'Sales Team': 'PHI Telesales Team', Target: '3200000' }],
    Rejected: [{ ID: 'R1', 'Order No': 'S09410', 'Order Date': new Date().toISOString().slice(0, 10), Month: new Date().toISOString().slice(0, 7), Customer: 'Rejected Customer', Agent: 'Demo Agent', 'Sales Team': 'PHI Telesales Team', Total: '18691.5' }],
    Leads: Array.from({ length: 14 }, (_, i) => ({
      ID: 'L' + i, 'Date Added': '2026-12-0' + ((i % 8) + 1), Customer: 'Sample Customer ' + (i + 1),
      Phone: '0917' + String(1000000 + i * 7919).slice(0, 7), Address: 'Quezon City', Product: i % 2 ? 'Filter set' : 'Water purifier',
      Agent: i % 3 ? 'Demo Agent' : 'Second Agent', Status: sts[i % sts.length], 'Follow-up Date': '', Notes: '',
    })),
  };
}
const load = () => { try { const db = JSON.parse(localStorage.getItem(KEY)) || seed(); if (!db.Sales) db.Sales = sampleSales(); if (!db.Lines) db.Lines = sampleLines(db.Sales); db.Rejected = db.Rejected || []; db.Targets = db.Targets || []; db.Todos = db.Todos || []; db.Prefs = db.Prefs || [];
  if (!db.Callbacks) db.Callbacks = [
    { ID: 'CB1', Agent: 'Demo Agent', Customer: 'Maria Santos', Phone: '0917 555 0142', Source: 'Manual', Ref: '', Due: today() + ' 09:30', Note: 'Callback, busy at work', Status: 'Open', Result: '' },
    { ID: 'CB2', Agent: 'Demo Agent', Customer: 'Joel Ramirez', Phone: '0917 555 0110', Source: 'Manual', Ref: '', Due: '2026-12-15 10:00', Note: 'Wanted a quotation for 2 units', Status: 'Open', Result: '' },
    { ID: 'CB3', Agent: 'Second Agent', Customer: 'Ana Dizon', Phone: '0905 555 0188', Source: 'Manual', Ref: '', Due: today() + ' 15:00', Note: 'Waiting on spouse', Status: 'Open', Result: '' }];
  if (!db.Quotes) db.Quotes = [{ ID: 'Q1', 'Order No': 'S09412', 'Odoo ID': '9412', Date: today(), Customer: 'Carlo Reyes', Phone: '0928 555 0177', Agent: 'Demo Agent', Products: '1 × Karofi undersink K9I-1', Total: '21990', Status: 'Quotation Sent' }]; if (!db.Calls) db.Calls = sampleCalls();
  if (!db.AgentTargets || (db.AgentTargets[0] && !('Monthly Revenue' in db.AgentTargets[0]))) db.AgentTargets = [['Demo Agent', 'Karofi', 550000, 20, [110000, 128300, 128300, 110000, 73300]], ['Second Agent', 'Livotec', 310000, 15, [62000, 72300, 72300, 62000, 41300]]].map(([a, c, r, u, w], i) => ({ ID: 'AT' + i, Month: new Date().toISOString().slice(0, 7), Agent: a, Campaign: c, 'Monthly Revenue': String(r), 'Monthly Units': String(u), 'Week 1': String(w[0]), 'Week 2': String(w[1]), 'Week 3': String(w[2]), 'Week 4': String(w[3]), 'Week 5': String(w[4]), 'Calls per Day': '50' }));
  return db; } catch { return seed(); } };
const save = (db) => localStorage.setItem(KEY, JSON.stringify(db));
const strip = (t, r) => { const o = {}; cols(t).forEach((c) => { if (c.type !== 'secret') o[c.key] = r[c.key] ?? ''; }); return o; };

export async function demoCall({ action, payload: p, token }) {
  await new Promise((r) => setTimeout(r, Number(localStorage.getItem('tsp_demo_delay')) || 150));
  try { return { ok: true, data: run(action, p, token) }; } catch (e) { return { ok: false, error: e.message }; }
}

function run(action, p, token) {
  const db = load();
  if (action === 'publicImage') { const u = (db.__pics || {})[p.ref]; if (!u) throw new Error('Picture not found'); return { url: u }; }
  if (action === 'publicNews') return db.News.map((r) => strip('News', r)).sort((a, b) => b.Date.localeCompare(a.Date));
  if (action === 'login') {
    const a = db.Agents.find((x) => x.Username.toLowerCase() === String(p.username).toLowerCase().trim());
    if (!a || a.Status !== 'Active' || a.PinHash !== String(p.pin)) throw new Error('Wrong username or PIN');
    const user = { id: a.ID, name: a.Name, username: a.Username, role: a.Role };
    return { token: 'demo:' + a.ID, user };
  }
  const a = token && db.Agents.find((x) => 'demo:' + x.ID === token);
  if (!a) throw new Error('SESSION_EXPIRED');
  const user = { id: a.ID, name: a.Name, username: a.Username, role: a.Role };
  const admin = user.role === 'admin';
  const tbl = (n, w) => {
    const t = TABLES[n];
    if (!t) throw new Error('Unknown table');
    if (w && t.readOnly) throw new Error(t.label + ' is updated from Odoo only');
    if ((t.adminOnly || (w && t.adminWrite)) && !admin) throw new Error('Admins only');
    return t;
  };
  switch (action) {
    case 'logout': return true;
    case 'reportData': return Object.fromEntries(['Sales', 'Lines', 'Rejected', 'Targets', 'Calls', 'AgentTargets'].map((n) => [n, (db[n] || []).map((r) => strip(n, r))]));
    case 'syncStatus': return { lastSync: localStorage.getItem('tsp_demo_sync') || '', callsLastSync: localStorage.getItem('tsp_demo_calls') || '' };
    case 'leadsIntake': return { rows: (db.FbLeads || []).map((r) => [r.page, r.created, admin ? r.name : '', admin ? r.phone : '', '', r.source, r.channel, r.stage, r.owner, '', 0]), sync: { Karofi: localStorage.getItem('tsp_demo_fb') || '', Livotec: '' } };
    case 'importFbLeads': {
      if (!admin) throw new Error('Admins only');
      db.FbLeads = (db.FbLeads || []).filter((r) => r.page !== p.page).concat(p.rows.filter((r) => r.created >= '2026-11-01').map((r) => ({ page: p.page, created: r.created, name: r.name, phone: r.phone, source: r.source, channel: r.channel, stage: r.stage, owner: r.owner })));
      save(db); localStorage.setItem('tsp_demo_fb', now());
      return { count: p.rows.length, from: '2026-09-01', lastSync: now() };
    }
    case 'uploadImage': { const ref = 'drive:demo' + Date.now(); db.__pics = { ...(db.__pics || {}), [ref]: 'data:' + p.mime + ';base64,' + p.base64 }; save(db); return { ref }; }
    case 'promo': return { promo: db.__promo || { month: 'November 2026', doubleLabel: '11.11 Sale', validUntil: '2026-11-30', banner: { karofi: { title: '11.11 Mega Sale', details: 'Up to 25% off on selected Karofi units.\nFree umbrella or tote bag with every unit.', images: [] }, livotec: { title: '', details: '', images: [] } },
      products: { karofi: { 'Thermopure N69': { normal: 0.2, double: 0.25, cc: '10% + installment', gwp: 'Umbrella/Totebag' }, 'PureEdge U98': { normal: 0, double: 0.05, note: 'No normal-day discount' } }, livotec: { 'Flextemp 10 Sense': { normal: 0.1, double: 0.15 } } }, seeded: true },
      products: { karofi: [{ name: 'Slimpure S-S038', price: 18990 }, { name: 'PureEdge U98', price: 28990 }, { name: 'Thermopure N69', price: 45990 }], livotec: [{ name: 'Flextemp 10 Sense', price: 12990 }] } };
    case 'promoSave': { if (user.role !== 'admin') throw new Error('Only admins can update promotions'); db.__promo = { ...p.promo, by: user.name, updated: new Date().toISOString() }; save(db); return { promo: db.__promo }; }
    case 'toolPage': throw new Error('The Quotation Maker and Customer Information Form load from the live backend (not in demo mode).');
    case 'spiels': return { items: db.__spiels || (db.__spiels = [
      { id: 'introlikehow', title: 'IntroLikeHow', brand: 'Karofi', tags: ['Greeting'], mostUsed: true, body: 'Hello! Thank you for reaching out to Karofi. May I know how I can assist you?' },
      { id: 'warranty', title: 'Warranty', brand: 'Karofi', tags: ['Warranty'], mostUsed: false, body: '2-year warranty for electrical parts\n1-year warranty for non-electrical parts', note: 'Wording differs from the quotation terms.' },
      { id: 'heater', title: 'Heater intro', brand: 'Livotec', tags: ['Product info'], mostUsed: false, body: 'The Livotec Flextemp keeps your shower at a steady temperature.' }]) };
    case 'spielSave': { const it = { ...p.spiel, id: p.spiel.id || 'd' + Date.now(), updated: Date.now() }; db.__spiels = [it, ...(db.__spiels || []).filter((x) => x.id !== it.id)]; return { item: it }; }
    case 'spielDelete': db.__spiels = (db.__spiels || []).filter((x) => x.id !== p.id); return { ver: 1 };
    case 'images': return { items: db.__images || (db.__images = [
      { id: 'i1', title: 'December promo card', brand: 'Karofi', tags: ['Promo'], thumb: '', updated: 2 },
      { id: 'i2', title: 'Flextemp 10 Sense', brand: 'Livotec', tags: ['Product'], thumb: '', updated: 1 }]) };
    case 'imageData': throw new Error('Images load from the live backend (not in demo mode).');
    case 'imageAdd': throw new Error('Uploading works on the live site only.');
    case 'imageUpdate': { const it = (db.__images || []).find((x) => x.id === p.id); Object.assign(it, p.meta); return { item: it }; }
    case 'imageDelete': db.__images = (db.__images || []).filter((x) => x.id !== p.id); return { ver: 1 };
    case 'toolRoutes': {
      if (!p.destination) throw new Error('Enter both locations.');
      return { from: p.origin, to: p.destination, routes: [{ km: 42.6, sec: 3480, via: 'EDSA and C-5' }, { km: 45.1, sec: 2940, via: 'Skyway Stage 3' }, { km: 47.9, sec: 4320, via: 'Commonwealth Ave' }] };
    }
    case 'toolStores': {
      const mk = (brand, name, type, address, km, min) => ({ brand, name, type, address, q: name, lat: 14.62 + km / 200, lng: 121.05, straightKm: km * 0.8, km, sec: min * 60 });
      return { customer: { text: p.location, address: p.location + ' (demo)', lat: 14.62, lng: 121.05 }, unpinned: [], brands: {
        Karofi: [mk('Karofi', 'Farmers Mall', 'Kiosk', 'Araneta City, Cubao, Quezon City', 3.4, 14), mk('Karofi', 'SM Araneta Cubao', 'Kiosk', 'Cubao, Quezon City', 3.6, 15)],
        Livotec: [mk('Livotec', 'Ali Mall', 'Kiosk', 'P. Tuazon Blvd, Quezon City', 3.1, 12)],
        Wilcon: [mk('Wilcon', 'Wilcon Quezon Ave', '', '24 Quezon Ave, Quezon City', 5.8, 21)] } };
    }
    case 'callbackResult': {
      const cur = (db.Callbacks || []).find((r) => r.ID === p.id);
      if (!cur) throw new Error('Callback not found');
      if (!admin && cur.Agent !== user.name) throw new Error('Not your record');
      Object.assign(cur, p.result === 'Callback again'
        ? { Status: 'Open', Result: 'Callback again', Due: p.due || cur.Due, Note: p.note ?? cur.Note }
        : { Status: 'Done', Result: p.result, Note: p.note ?? cur.Note }, { 'Updated At': now() });
      save(db);
      const label = { 'callback again': 'Callback', 'already purchased': 'Already Purchased', 'wrong number': 'Wrong Number' }[String(p.result).toLowerCase()] || p.result;
      return { row: cur, sheet: cur.Source === 'Filter Leads' ? 'Saved "' + label + '" in CALL #2 (row ' + cur.Ref + ') — demo, sheet not changed' : '' };
    }
    case 'myDay': {
      const who = admin && p.agent ? p.agent : (admin ? 'Demo Agent' : user.name);
      return { agent: who, agents: admin ? db.Agents.filter((a) => a.Role === 'agent').map((a) => a.Name) : [],
        filterCallbacks: who === 'Demo Agent' ? [{ row: 120, name: 'Lito Bautista', phone: '0916 555 0121', lastDate: '2026-12-14', calls: 1 }, { row: 245, name: 'Grace Mendoza', phone: '0939 555 0163', lastDate: '2026-12-15', calls: 2 }] : [],
        filterNotCalled: 12, fbYesterday: who === 'Demo Agent' ? 12 : 3, fbWeek: 40, fbLeads: [{ created: today() + ' 10:12', name: 'Paolo Cruz', phone: '', page: 'Karofi', channel: 'Messenger' }] };
    }
    case 'filterLeads': {
      const reps = ['Demo Agent', 'Second Agent', 'Third Agent'];
      const sts = ['Less than 6Months', 'Less than 6Months', 'Uncontacted', '', 'Callback', 'Already Purchased', 'Taking Care', 'Not Needed', 'For Service', 'Purchased', 'Wrong Number'];
      const rows = [];
      for (let i = 0; i < 240; i++) {
        const rep = reps[i % 3]; const s1 = sts[(i * 7) % sts.length]; const s2 = i % 9 === 0 && s1 === 'Uncontacted' ? 'Callback' : '';
        const mine = admin || rep === user.name;
        rows.push([rep, '2026-11-' + String(1 + (i % 28)).padStart(2, '0') + ' 10:00:00', i % 2 ? 'LESS THAN 6months' : 'MORE THAN 6months', mine ? 'Customer ' + (i + 1) : '', mine ? '+63 917 000 ' + String(1000 + i) : '',
          [s1, s1 ? '2026-12-0' + (1 + (i % 9)) + ' 10:00:00' : '', s2, s2 ? '2026-12-09 14:00:00' : '', '', '', '', '', '', '', '', ''],
          s1 === 'Purchased' ? '₱' + (1897 + i * 10).toLocaleString() + '.00' : '', mine && i % 13 === 0 ? 'Asked for a quotation' : '', '11 Nov 2026', '0', '', mine ? 1 : 0, i + 2]);
      }
      return { rows, readAt: now(), sheetUrl: admin ? 'https://docs.google.com/spreadsheets/' : '' };
    }
    case 'importCalls': {
      if (!admin) throw new Error('Admins only');
      db.Calls = p.calls.map((c) => ({ ID: c.date + c.name, Date: c.date, Month: c.date.slice(0, 7), Agent: c.name, 'Pancake Name': c.name, Outbound: String(c.outbound), Answered: String(c.answered), Inbound: String(c.inbound || 0), 'Talk Minutes': String(c.talkMin || 0) }));
      save(db); localStorage.setItem('tsp_demo_calls', now());
      return { count: db.Calls.length, unmatched: [], lastSync: now() };
    }
    case 'schema':
      return {
        user, agents: admin ? db.Agents.filter((x) => x.Status === 'Active').map((x) => x.Name) : [user.name],
        tables: Object.keys(TABLES).filter((k) => admin || !TABLES[k].adminOnly).map((k) => ({
          name: k, label: TABLES[k].label, ownerField: TABLES[k].ownerField || null,
          canWrite: !TABLES[k].readOnly && (admin || !TABLES[k].adminWrite), hidden: !!TABLES[k].hidden, columns: cols(k) })),
        odoo: { lastSync: localStorage.getItem('tsp_demo_sync') || '', lastError: '', callsLastSync: localStorage.getItem('tsp_demo_calls') || '' },
      };
    case 'importSales': {
      if (!admin) throw new Error('Admins only');
      const names = Object.fromEntries(db.Agents.map((x) => [String(x['Odoo Name'] || x.Name).toLowerCase(), x.Name]));
      db.Sales = p.rows.map((r) => ({ ID: r.orderNo, 'Order No': r.orderNo, 'Order Date': r.date, Month: r.date.slice(0, 7), Customer: r.customer,
        Products: r.products, Agent: names[String(r.salesperson).toLowerCase()] || r.salesperson, Channel: r.channel, 'Sales Team': r.team,
        'Order Status': r.status, Untaxed: String(r.untaxed), Total: String(r.total), 'Updated At': now() }));
      db.Lines = (p.lines || []).map((l, i) => ({ ID: l.orderNo + '-' + i, 'Order No': l.orderNo, 'Order Date': l.date, Month: l.date.slice(0, 7), Agent: names[String(l.salesperson).toLowerCase()] || l.salesperson, 'Sales Team': l.team, Product: l.product, Category: l.category, Quantity: String(l.qty), Revenue: String(l.revenue) }));
      db.Rejected = (p.rejected || []).map((r) => ({ ID: r.orderNo, 'Order No': r.orderNo, 'Order Date': r.date, Month: r.date.slice(0, 7), Customer: r.customer, Agent: names[String(r.salesperson).toLowerCase()] || r.salesperson, 'Sales Team': r.team, Total: String(r.total) }));
      save(db); localStorage.setItem('tsp_demo_sync', now() + ' (upload)');
      return { count: db.Sales.length, lines: db.Lines.length, rejected: db.Rejected.length, lastSync: now() };
    }
    case 'syncOdoo': {
      if (!admin) throw new Error('Admins only');
      db.Sales = sampleSales(); save(db); localStorage.setItem('tsp_demo_sync', now());
      return { count: db.Sales.length, from: lastFrom(), lastSync: now() };
    }
    case 'list': {
      const t = tbl(p.table);
      let rows = db[p.table];
      if (t.ownerField && !admin) rows = rows.filter((r) => r[t.ownerField] === user.name);
      return rows.map((r) => strip(p.table, r));
    }
    case 'create':
    case 'update': {
      const t = tbl(p.table, true);
      const rows = db[p.table];
      const cur = action === 'update' ? rows.find((r) => r.ID === p.id) : null;
      if (action === 'update' && !cur) throw new Error('Record not found');
      if (cur && t.ownerField && !admin && cur[t.ownerField] !== user.name) throw new Error('Not your record');
      const row = { ...(cur || {}) };
      cols(p.table).forEach((c) => {
        if (c.type === 'id') return;
        if (c.type === 'updated') { row[c.key] = now(); return; }
        const v = p.row[c.key];
        if (c.type === 'secret') {
          if (v) { if (!/^\d{4,8}$/.test(v)) throw new Error('PIN must be 4–8 digits'); row[c.key] = String(v); }
          else if (!cur) throw new Error('PIN is required for a new account');
          return;
        }
        if (v !== undefined) row[c.key] = String(v ?? '').trim();
        if (!cur && (c.key === 'Date' || c.key === 'Date Added') && !row[c.key]) row[c.key] = today();
        if (!cur && c.key === 'Author' && !row[c.key]) row[c.key] = user.name;
        if (c.required && !row[c.key]) throw new Error(c.label + ' is required');
      });
      if (t.ownerField && !admin) row[t.ownerField] = user.name;
      if (p.table === 'Agents' && rows.some((r) => r.ID !== row.ID && r.Username.toLowerCase() === row.Username.toLowerCase()))
        throw new Error('Username already taken');
      if (!cur) { row.ID = id(); rows.push(row); }
      else Object.assign(cur, row);
      save(db);
      return strip(p.table, row);
    }
    case 'remove': {
      const tD = tbl(p.table, true);
      if (!admin && !tD.ownerDelete) throw new Error('Only admins can delete');
      if (!admin && (db[p.table].find((r) => r.ID === p.id) || {}).Agent !== user.name) throw new Error('Not your record');
      if (p.table === 'Agents' && p.id === user.id) throw new Error("You can't delete your own account");
      db[p.table] = db[p.table].filter((r) => r.ID !== p.id);
      save(db);
      return true;
    }
    case 'changePin': {
      if (a.PinHash !== String(p.oldPin)) throw new Error('Current PIN is wrong');
      if (!/^\d{4,8}$/.test(p.newPin)) throw new Error('PIN must be 4–8 digits');
      a.PinHash = p.newPin; save(db); return true;
    }
    default: throw new Error('Unknown action');
  }
}
