import { useEffect, useMemo, useState } from 'react';
import { call, setToken, SessionExpired } from './api.js';
import { BrandLogos, SectionTitle, Icon, initials, timeAgo, Loader, Spin } from './ui.jsx';
import { FeaturedNews } from './Home.jsx';
import { parseOdooExport } from './odooImport.js';
import Report from './Report.jsx';
import FilterLeads from './FilterLeads.jsx';
import LeadsIntake from './LeadsIntake.jsx';
import MyDay from './MyDay.jsx';
import Callbacks from './Callbacks.jsx';
import { ToolsMenu, ToolPage } from './Tools.jsx';
import NewsPage from './News.jsx';

const ODOO_ORIGIN = 'https://g.karofi.com';
const PANCAKE_ORIGIN = 'https://pancake.ph';
// Bookmark that runs on Odoo and sends Telesales orders here (loads public/odoo-send.js from this site)
const bookmarkletHref = () => {
  const src = new URL('odoo-send.js', window.location.href.split('#')[0]).href;
  return "javascript:(()=>{const s=document.createElement('script');s.src='" + src + "?'+Date.now();document.body.appendChild(s)})()";
};

const iconFor = (name) => ({ Agents: 'users', News: 'news', Sales: 'cart' }[name] || 'table');

export const peso = (v) => '₱' + Number(v || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const monthLabel = (ym) => { const [y, m] = String(ym).split('-'); return new Date(+y, +m - 1, 1).toLocaleString('en-US', { month: 'short', year: 'numeric' }); };
const lastMonths = (n) => Array.from({ length: n }, (_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); });

function SalesSummary({ rows, isAdmin }) {
  const months = lastMonths(3);
  const agents = [...new Set(rows.map((r) => r.Agent))].sort();
  const cell = (a, m) => rows.filter((r) => (!a || r.Agent === a) && r.Month === m);
  const sum = (list) => list.reduce((t, r) => t + Number(r.Total || 0), 0);
  return (
    <div className="card pad sales-summary">
      <SectionTitle>Sales Orders by month</SectionTitle>
      <div className="table-wrap">
        <table>
          <thead><tr><th>{isAdmin ? 'Agent' : ''}</th>{months.map((m) => <th key={m} className="num">{monthLabel(m)}</th>)}</tr></thead>
          <tbody>
            {(isAdmin ? agents : [null]).map((a) => (
              <tr key={a || 'me'}>
                <td>{a || 'My sales'}</td>
                {months.map((m) => { const l = cell(a, m); return <td key={m} className="num"><b>{peso(sum(l))}</b><small>{l.length} order{l.length === 1 ? '' : 's'}</small></td>; })}
              </tr>
            ))}
            {isAdmin && agents.length > 1 && (
              <tr className="total-row"><td>Total</td>{months.map((m) => { const l = cell(null, m); return <td key={m} className="num"><b>{peso(sum(l))}</b><small>{l.length} orders</small></td>; })}</tr>
            )}
            {rows.length === 0 && <tr><td colSpan={4} className="empty">No sales orders synced yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function useHashPage() {
  const read = () => decodeURIComponent(window.location.hash.replace(/^#\/?/, '')) || 'dashboard';
  const [page, setPage] = useState(read);
  useEffect(() => {
    const h = () => setPage(read());
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);
  return [page, (p) => { window.location.hash = '/' + p; }];
}

export default function Portal({ schema, onLogout, onExpired, refreshSchema }) {
  const [page, go] = useHashPage();
  const [menuOpen, setMenuOpen] = useState(false);
  const [pinned, setPinned] = useState(() => { try { return localStorage.getItem('tsp.sidebar') === 'open'; } catch { return false; } });
  const togglePin = () => setPinned((v) => { try { localStorage.setItem('tsp.sidebar', v ? 'mini' : 'open'); } catch { /* ignore */ } return !v; });
  const [toolsOpen, setToolsOpen] = useState(false);
  const { user, tables } = schema;
  const table = tables.find((t) => t.name === page);

  // wraps API calls so an expired session sends the user back to the homepage
  const api = async (action, payload) => {
    try { return await call(action, payload); } catch (e) {
      if (e instanceof SessionExpired) onExpired(e.message);
      throw e;
    }
  };

  const nav = (p) => { go(p); setMenuOpen(false); };

  // Receive Telesales orders sent by the "Send to Telesales Portal" bookmark on Odoo
  const [odooImport, setOdooImport] = useState(null);
  const [callsImport, setCallsImport] = useState(null);
  const [callsMsg, setCallsMsg] = useState(null);
  const [reportKey, setReportKey] = useState(0);
  useEffect(() => {
    if (user.role !== 'admin') return;
    const onMsg = (e) => {
      if (!e.data) return;
      if (e.origin === ODOO_ORIGIN && e.data.type === 'tsp-odoo-import' && Array.isArray(e.data.rows)) {
        try { e.source.postMessage({ type: 'tsp-received' }, ODOO_ORIGIN); } catch { /* window closed */ }
        setOdooImport({ ...e.data, at: Date.now() });
        go('Sales');
      }
      if (e.origin === PANCAKE_ORIGIN && e.data.type === 'tsp-calls-import' && Array.isArray(e.data.calls)) {
        try { e.source.postMessage({ type: 'tsp-received' }, PANCAKE_ORIGIN); } catch { /* window closed */ }
        setCallsMsg(null);
        setCallsImport(e.data);
        go('report');
      }
    };
    window.addEventListener('message', onMsg);
    if (window.opener) {
      [ODOO_ORIGIN, PANCAKE_ORIGIN].forEach((o) => { try { window.opener.postMessage({ type: 'tsp-ready' }, o); } catch { /* other site */ } });
    }
    return () => window.removeEventListener('message', onMsg);
  }, []);
  const saveCalls = async () => {
    try {
      const r = await api('importCalls', { calls: callsImport.calls });
      setCallsImport(null);
      setCallsMsg({ text: 'Saved ' + r.count + ' agent-days of calls.' + (r.unmatched && r.unmatched.length ? ' Not matched to an agent: ' + r.unmatched.join(', ') + ' (set their Pancake Name on the Agents page).' : '') });
      setReportKey((k) => k + 1);
    } catch (err) { setCallsMsg({ err: true, text: err.message }); }
  };

  const visibleTables = tables.filter((t) => !t.hidden);
  const navTables = {
    team: visibleTables.filter((t) => t.name === 'News'),
    admin: visibleTables.filter((t) => t.name !== 'News'),
  };
  const tableButton = (t) => (
    <button key={t.name} className={page === t.name ? 'active' : ''} onClick={() => nav(t.name)}>
      <Icon name={iconFor(t.name)} /><span className="lbl">{t.ownerField && user.role !== 'admin' ? 'My ' + t.label : t.label}</span>
    </button>
  );

  return (
    <div className={'portal' + (pinned ? '' : ' side-mini')}>
      <aside className={'sidebar' + (menuOpen ? ' open' : '') + (pinned ? '' : ' mini')}>
        <div className="brand-mini" aria-hidden="true"><b>K</b><i /><b>L</b></div>
        <BrandLogos compact />
        <button className="side-toggle" onClick={togglePin} title={pinned ? 'Collapse menu to icons' : 'Keep menu open'} aria-label={pinned ? 'Collapse menu to icons' : 'Keep menu open'}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">{pinned ? <path d="M15.4 7.4 14 6l-6 6 6 6 1.4-1.4L10.8 12z" /> : <path d="M8.6 16.6 10 18l6-6-6-6-1.4 1.4 4.6 4.6z" />}</svg>
        </button>
        <nav>
          <div className="nav-group first">My work</div>
          <button className={page === 'dashboard' || !page ? 'active' : ''} onClick={() => nav('dashboard')}><Icon name="home" /><span className="lbl">My Day</span></button>
          <button className={page === 'callbacks' ? 'active' : ''} onClick={() => nav('callbacks')}><Icon name="phone" /><span className="lbl">Callbacks</span></button>
          <button className={page === 'filterleads' ? 'active' : ''} onClick={() => nav('filterleads')}><Icon name="users" /><span className="lbl">Filter Leads</span></button>
          <div className="nav-group">Reports</div>
          {tables.some((t) => t.name === 'Sales') && (
            <button className={page === 'report' ? 'active' : ''} onClick={() => nav('report')}><Icon name="chart" /><span className="lbl">Sales Report</span></button>
          )}
          <button className={page === 'leadsintake' ? 'active' : ''} onClick={() => nav('leadsintake')}><Icon name="chart" /><span className="lbl">Leads Intake</span></button>
          <div className="nav-group">Tools</div>
          <button className={toolsOpen || String(page).startsWith('tools-') ? 'active' : ''} onClick={() => { setToolsOpen(true); setMenuOpen(false); }}><Icon name="grid" /><span className="lbl">Telesales Tools</span></button>
          {navTables.team.length > 0 && <div className="nav-group">Team</div>}
          {navTables.team.map(tableButton)}
          {navTables.admin.length > 0 && <div className="nav-group">Admin</div>}
          {navTables.admin.map(tableButton)}
          <div className="nav-group">Account</div>
          <button className={page === 'pin' ? 'active' : ''} onClick={() => nav('pin')}><Icon name="key" /><span className="lbl">Change PIN</span></button>
        </nav>
        <div className="me">
          <span className="avatar">{initials(user.name)}</span>
          <div className="me-text"><b>{user.name}</b><small>{user.role === 'admin' ? 'Administrator' : 'Telesales Agent'}</small></div>
          <button className="icon-btn" title="Log out" onClick={onLogout}><Icon name="out" /></button>
        </div>
      </aside>
      {menuOpen && <div className="scrim" onClick={() => setMenuOpen(false)} />}
      <main className="content">
        <button className="menu-btn" onClick={() => setMenuOpen(true)}><Icon name="menu" /></button>
        {callsImport && (
          <div className="card pad import-preview">
            <p><b>Calls from Pancake:</b> {callsImport.calls.length} agent-days ({new Set(callsImport.calls.map((c) => c.name)).size} people), {callsImport.from} to {callsImport.to}, {callsImport.calls.reduce((t, c) => t + c.outbound, 0).toLocaleString()} outbound calls.</p>
            <p className="muted">Saving replaces the calls currently in the portal.</p>
            <div className="btn-row"><button className="btn-ghost" onClick={() => setCallsImport(null)}>Cancel</button><button className="btn-red small" onClick={saveCalls}>Save calls</button></div>
          </div>
        )}
        {callsMsg && <div className={callsMsg.err ? 'error' : 'success'}>{callsMsg.text}</div>}
        <div className="page-anim" key={page || 'dashboard'}>
        {String(page).startsWith('tools-') ? <ToolPage tool={String(page).slice(6)} api={api} go={go} user={user} />
          : page === 'pin' ? <ChangePin api={api} />
          : page === 'News' ? <NewsPage api={api} user={user} />
          : page === 'report' ? <Report key={reportKey} schema={schema} api={api} go={go} />
          : page === 'filterleads' ? <FilterLeads schema={schema} api={api} />
          : page === 'leadsintake' ? <LeadsIntake schema={schema} api={api} />
          : page === 'callbacks' ? <Callbacks schema={schema} api={api} />
          : table ? <TablePage key={table.name} table={table} schema={schema} api={api} refreshSchema={refreshSchema} odooImport={table.name === 'Sales' ? odooImport : null} />
          : <MyDay schema={schema} api={api} go={go} />}
        </div>
      </main>
      {toolsOpen && <ToolsMenu onClose={() => setToolsOpen(false)} onPick={(id) => { setToolsOpen(false); nav('tools-' + id); }} />}
    </div>
  );
}

/* ---------------- Dashboard ---------------- */

function Dashboard({ schema, api, go }) {
  const { user, tables } = schema;
  const [data, setData] = useState({});

  useEffect(() => {
    tables.forEach((t) => api('list', { table: t.name }).then((rows) => setData((d) => ({ ...d, [t.name]: rows }))).catch(() => {}));
  }, []);

  const news = (data.News || []).slice().sort((a, b) => String(b.Date).localeCompare(String(a.Date)));
  const statTables = tables.filter((t) => t.name !== 'News' && t.name !== 'Sales' && !t.hidden && t.name !== 'Targets' && t.name !== 'AgentTargets');
  const sales = data.Sales;
  const thisMonth = lastMonths(1)[0];

  return (
    <>
      <SectionTitle size="xl">Welcome, {user.name.split(' ')[0]}</SectionTitle>
      <div className="stats">
        {statTables.map((t) => (
          <button key={t.name} className="card stat" onClick={() => go(t.name)}>
            <small>{t.ownerField && user.role !== 'admin' ? 'My ' + t.label : t.label}</small>
            <b>{data[t.name] ? data[t.name].length : '–'}</b>
          </button>
        ))}
        {sales && (
          <button className="card stat green" onClick={() => go('Sales')}>
            <small>{user.role === 'admin' ? 'Team sales' : 'My sales'} this month</small>
            <b className="money">{peso(sales.filter((r) => r.Month === thisMonth).reduce((t, r) => t + Number(r.Total || 0), 0))}</b>
          </button>
        )}
        {statTables.flatMap((t) => {
          const due = t.columns.find((c) => /follow/i.test(c.key) && c.type === 'date');
          if (!due || !data[t.name]) return [];
          const today = new Date().toISOString().slice(0, 10);
          const n = data[t.name].filter((r) => r[due.key] && r[due.key] <= today).length;
          return [<button key={t.name + 'due'} className="card stat hot" onClick={() => go(t.name)}><small>Follow-ups due</small><b>{n}</b></button>];
        })}
      </div>
      {sales && <SalesSummary rows={sales} isAdmin={user.role === 'admin'} />}
      <div className="dash-grid">
        {statTables.map((t) => {
          const status = t.columns.find((c) => c.key === 'Status' && c.options);
          const rows = data[t.name];
          if (!status || !rows || t.name === 'Agents') return null;
          const max = Math.max(1, ...status.options.map((o) => rows.filter((r) => r.Status === o).length));
          return (
            <div key={t.name} className="card pad">
              <SectionTitle>{t.label} by status</SectionTitle>
              <div className="bars">
                {status.options.map((o) => {
                  const n = rows.filter((r) => r.Status === o).length;
                  return (
                    <div key={o} className="bar-row">
                      <span>{o}</span>
                      <div className="bar"><i style={{ width: (n / max) * 100 + '%' }} /></div>
                      <b>{n}</b>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
        {data.News && (
          <div>
            <SectionTitle right={<button className="link-more" onClick={() => go('News')}>All news <Icon name="arrow" /></button>}>Latest News</SectionTitle>
            <FeaturedNews item={news[0]} />
          </div>
        )}
      </div>
    </>
  );
}

/* ---------------- Table page ---------------- */

function TablePage({ table, schema, api, refreshSchema, odooImport }) {
  const { user } = schema;
  const isAdmin = user.role === 'admin';
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState({});
  const [editing, setEditing] = useState(null); // {} for new, row for edit

  const load = () => api('list', { table: table.name }).then(setRows).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState(null);
  const visibleCols = table.columns.filter((c) => !['secret', 'id'].includes(c.type) && !(c.type === 'textarea' && table.canWrite) && !(c.type === 'agent' && !isAdmin));
  const filterCols = table.columns.filter((c) => c.type === 'select' || c.filter || (c.type === 'agent' && isAdmin));
  const optionsFor = (c) => c.type === 'agent' ? schema.agents : c.options || [...new Set((rows || []).map((r) => r[c.key]).filter(Boolean))].sort().reverse();

  const sync = async () => {
    setSyncing(true); setSyncMsg(null);
    try { const r = await api('syncOdoo'); setSyncMsg({ text: 'Synced ' + r.count + ' sales orders since ' + r.from + '.' }); await load(); refreshSchema(); }
    catch (e) { setSyncMsg({ err: true, text: e.message }); }
    setSyncing(false);
  };
  const [preview, setPreview] = useState(null); // parsed Odoo export waiting for confirmation
  useEffect(() => { if (odooImport) { setSyncMsg(null); setPreview(odooImport); } }, [odooImport]);
  const bmRef = (el) => { if (el) el.setAttribute('href', bookmarkletHref()); };
  const pickFile = async (e) => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    setSyncMsg(null); setPreview(null); setSyncing(true);
    try { const p = await parseOdooExport(file); setPreview({ ...p, fileName: file.name }); }
    catch (err) { setSyncMsg({ err: true, text: err.message }); }
    setSyncing(false);
  };
  const saveImport = async () => {
    setSyncing(true);
    try {
      const r = await api('importSales', { rows: preview.rows, fileName: preview.fileName, lines: preview.lines || [], rejected: preview.rejected || [] });
      setSyncMsg({ text: 'Saved ' + r.count + ' Telesales sales orders' + (r.lines ? ', ' + r.lines + ' product lines' : '') + (r.rejected ? ' and ' + r.rejected + ' rejected quotations' : '') + '. See them in Sales Report.' }); setPreview(null); await load(); refreshSchema();
    } catch (err) { setSyncMsg({ err: true, text: err.message }); }
    setSyncing(false);
  };
  const fmt = (c, v) => c.format === 'peso' ? peso(v) : c.type === 'updated' ? <span className="muted">{timeAgo(v)}</span> : v;

  const shown = useMemo(() => {
    if (!rows) return [];
    const term = q.trim().toLowerCase();
    const list = rows
      .filter((r) => Object.entries(filters).every(([k, v]) => !v || r[k] === v))
      .filter((r) => !term || Object.values(r).some((v) => String(v).toLowerCase().includes(term)));
    return table.name === 'Sales' ? list : list.reverse();
  }, [rows, q, filters]);

  const saved = () => { setEditing(null); load(); if (table.name === 'Agents') refreshSchema(); };

  return (
    <>
      <SectionTitle size="xl" right={table.canWrite ? (
        <button className="btn-red small" onClick={() => setEditing({})}><Icon name="plus" size={18} />Add {table.label.replace(/s$/, '')}</button>
      ) : table.name === 'Sales' && isAdmin ? (
        <div className="btn-row">
          <label className={'btn-red small' + (syncing ? ' disabled' : '')}>
            {syncing ? <Spin /> : <Icon name="plus" size={18} />}{syncing ? <><Spin />Working…</> : 'Upload Odoo export'}
            <input type="file" accept=".xlsx,.xls,.csv" hidden disabled={syncing} onChange={pickFile} />
          </label>
          {schema.odoo?.apiConfigured && (
            <button className="btn-ghost" onClick={sync} disabled={syncing}>{syncing ? <Spin /> : <Icon name="sync" size={18} />} {syncing ? <><Spin />Syncing…</> : 'Sync from Odoo'}</button>
          )}
        </div>
      ) : null}>{table.ownerField && !isAdmin ? 'My ' + table.label : table.label}</SectionTitle>

      {table.name === 'Sales' && (
        <p className="sync-note">
          Telesales channel orders from Odoo, by the day they were created. Last updated: <b>{schema.odoo?.lastSync || 'never'}</b>
          {isAdmin && schema.odoo?.lastError && <span className="sync-err"> · Last error: {schema.odoo.lastError}</span>}
        </p>
      )}
      {syncMsg && <div className={syncMsg.err ? 'error' : 'success'}>{syncMsg.text}</div>}
      {preview && (
        <div className="card pad import-preview">
          <p>
            <b>{preview.fileName}</b>: {preview.inFile} orders in the file. <b>{preview.rows.length}</b> are Telesales
            orders (Waiting Release / Sales Order) since {preview.from}, worth <b>{peso(preview.rows.reduce((t, r) => t + r.total, 0))}</b>.
          </p>
          {preview.warnings.map((w) => <p key={w} className="sync-err">⚠ {w}</p>)}
          {preview.lines ? <p className="muted">Also {preview.lines.length} product lines and {(preview.rejected || []).length} rejected quotations for the Sales Report.</p>
            : <p className="sync-err">⚠ An Excel file has no product lines or rejected quotations, so the Sales Report's Products tab will be empty. Use the Send to Telesales Portal button for full data.</p>}
          <p className="muted">Saving replaces all sales orders currently in the portal.</p>
          <div className="btn-row">
            <button className="btn-ghost" onClick={() => setPreview(null)}>Cancel</button>
            <button className="btn-red small" onClick={saveImport} disabled={syncing || !preview.rows.length}>{syncing ? <><Spin />Saving…</> : 'Save to portal'}</button>
          </div>
        </div>
      )}
      {table.name === 'Sales' && isAdmin && (
        <details className="howto" open={!schema.odoo?.lastSync}>
          <summary>Get orders straight from Odoo (one click, no API key)</summary>
          <ol>
            <li>Drag this button to your browser's bookmarks bar (press <b>Ctrl+Shift+B</b> if the bar is hidden):{' '}
              <a ref={bmRef} className="bookmarklet" onClick={(e) => { e.preventDefault(); alert('Drag this button to your bookmarks bar, then click it while you are on Odoo.'); }}>Send to Telesales Portal</a></li>
            <li>Open Odoo (g.karofi.com) and make sure you are logged in.</li>
            <li>Click <b>Send to Telesales Portal</b> in your bookmarks bar. It reads the <b>PHI Telesales</b> orders (Waiting Release + Sales Order, this month and the last 3 months), their products and rejected quotations with your Odoo login and opens this page.</li>
            <li>Check the numbers and click <b>Save to portal</b>.</li>
          </ol>
        </details>
      )}
      {table.name === 'Sales' && isAdmin && (
        <details className="howto">
          <summary>Or upload an Excel export from Odoo</summary>
          <ol>
            <li>In Odoo, open <b>Sales → Orders</b> and switch to the <b>list</b> view.</li>
            <li>Filter to the last 3 months (optional: the portal filters Telesales, status and dates for you).</li>
            <li>Tick the checkbox at the top of the list to select all, then click <b>Select all</b> if Odoo offers it.</li>
            <li>Click <b>⚙ Actions → Export</b>. Add these fields: <b>Order Reference, Order Date, Customer, Salesperson, Sales Team, Channel, Status, Untaxed Amount, Total</b>, and optionally <b>Order Lines / Product</b> and <b>Order Lines / Quantity</b>.</li>
            <li>Save it as a template (e.g. "Telesales portal") so next time you just pick it, then click <b>Export</b> (Excel).</li>
            <li>Back here, click <b>Upload Odoo export</b> and pick the downloaded file.</li>
          </ol>
        </details>
      )}
      <div className="toolbar">
        <div className="input-icon dark"><Icon name="search" /><input placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        {filterCols.map((c) => (
          <select key={c.key} value={filters[c.key] || ''} onChange={(e) => setFilters({ ...filters, [c.key]: e.target.value })}>
            <option value="">All {c.label}</option>
            {optionsFor(c).map((o) => <option key={o}>{o}</option>)}
          </select>
        ))}
        <span className="count">{rows ? shown.length + ' of ' + rows.length : ''}
          {rows && table.columns.some((c) => c.key === 'Total' && c.format === 'peso') && <> · <b>{peso(shown.reduce((t, r) => t + Number(r.Total || 0), 0))}</b></>}
        </span>
      </div>

      {error && <div className="error">{error}</div>}
      <div className="card table-wrap">
        {rows === null && !error ? <Loader label="Loading" /> : (
          <table>
            <thead><tr>{visibleCols.map((c) => <th key={c.key} className={c.format === 'peso' ? 'num' : ''}>{c.label}</th>)}</tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.ID} onClick={() => table.canWrite && setEditing(r)} className={table.canWrite ? 'clickable' : ''}>
                  {visibleCols.map((c) => (
                    <td key={c.key} className={c.format === 'peso' ? 'num' : c.type === 'textarea' ? 'wrap' : ''} title={c.type === 'textarea' ? r[c.key] : undefined}>
                      {c.key === 'Status' ? <span className={'pill s-' + String(r[c.key]).toLowerCase().replace(/\s+/g, '-')}>{r[c.key]}</span>
                        : fmt(c, r[c.key])}
                    </td>
                  ))}
                </tr>
              ))}
              {shown.length === 0 && <tr><td colSpan={visibleCols.length} className="empty">No records found.</td></tr>}
            </tbody>
          </table>
        )}
      </div>

      {editing && <RecordModal table={table} schema={schema} api={api} row={editing} onClose={() => setEditing(null)} onSaved={saved} />}
    </>
  );
}

function RecordModal({ table, schema, api, row, onClose, onSaved }) {
  const isNew = !row.ID;
  const isAdmin = schema.user.role === 'admin';
  const [form, setForm] = useState(() => {
    const f = { ...row };
    if (isNew) table.columns.forEach((c) => {
      if (c.type === 'select' && c.required && !f[c.key]) f[c.key] = c.options[0];
      if (c.type === 'agent' && !isAdmin) f[c.key] = schema.user.name;
    });
    return f;
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const payload = {};
      table.columns.forEach((c) => { if (form[c.key] !== undefined) payload[c.key] = form[c.key]; });
      if (isNew) await api('create', { table: table.name, row: payload });
      else await api('update', { table: table.name, id: row.ID, row: payload });
      onSaved();
    } catch (err) { setError(err.message); setBusy(false); }
  };

  const remove = async () => {
    if (!window.confirm('Delete this record? This cannot be undone.')) return;
    setBusy(true);
    try { await api('remove', { table: table.name, id: row.ID }); onSaved(); }
    catch (err) { setError(err.message); setBusy(false); }
  };

  const field = (c) => {
    const v = form[c.key] ?? '';
    const common = { value: v, onChange: (e) => set(c.key, e.target.value), required: c.required && c.type !== 'secret' };
    if (c.type === 'textarea') return <textarea rows={4} {...common} />;
    if (c.type === 'select') return <select {...common}>{!c.required && <option value="" />}{c.options.map((o) => <option key={o}>{o}</option>)}</select>;
    if (c.type === 'agent') return (
      <select {...common} disabled={!isAdmin}>
        <option value="" />
        {[...new Set([...schema.agents, v].filter(Boolean))].map((o) => <option key={o}>{o}</option>)}
      </select>
    );
    if (c.type === 'secret') return <input type="password" inputMode="numeric" placeholder={isNew ? '4–8 digits' : 'Leave blank to keep current PIN'} value={v} onChange={(e) => set(c.key, e.target.value)} required={isNew} />;
    return <input type={c.type === 'date' ? 'date' : c.type === 'number' ? 'number' : 'text'} {...common} />;
  };

  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="card modal" onSubmit={save}>
        <div className="modal-head">
          <SectionTitle>{isNew ? 'New' : 'Edit'} {table.label.replace(/s$/, '')}</SectionTitle>
          <button type="button" className="icon-btn" onClick={onClose}><Icon name="close" /></button>
        </div>
        <div className="form-grid">
          {table.columns.filter((c) => !['id', 'updated'].includes(c.type)).map((c) => (
            <div key={c.key} className={c.type === 'textarea' ? 'full' : ''}>
              <label>{c.label}{c.required && <em> *</em>}</label>
              {field(c)}
            </div>
          ))}
        </div>
        {error && <div className="error">{error}</div>}
        <div className="modal-actions">
          {!isNew && isAdmin && <button type="button" className="btn-ghost danger" onClick={remove} disabled={busy}>Delete</button>}
          <span style={{ flex: 1 }} />
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-red small" disabled={busy}>{busy ? <><Spin />Saving…</> : 'Save'}</button>
        </div>
      </form>
    </div>
  );
}

/* ---------------- Change PIN ---------------- */

function ChangePin({ api }) {
  const [f, setF] = useState({ oldPin: '', newPin: '', confirm: '' });
  const [msg, setMsg] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    if (f.newPin !== f.confirm) return setMsg({ err: true, text: 'New PINs do not match' });
    try { const r = await api('changePin', { oldPin: f.oldPin, newPin: f.newPin }); if (r && r.token) setToken(r.token); setMsg({ text: 'PIN updated. Other devices were logged out.' }); setF({ oldPin: '', newPin: '', confirm: '' }); }
    catch (err) { setMsg({ err: true, text: err.message }); }
  };
  const inp = (k, label) => (
    <><label>{label}</label>
      <div className="input-icon"><Icon name="lock" /><input type="password" inputMode="numeric" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} required /></div></>
  );
  return (
    <>
      <SectionTitle size="xl">Change PIN</SectionTitle>
      <form className="card login-panel narrow" onSubmit={submit}>
        {inp('oldPin', 'Current PIN')}{inp('newPin', 'New PIN (4–8 digits)')}{inp('confirm', 'Confirm new PIN')}
        {msg && <div className={msg.err ? 'error' : 'success'}>{msg.text}</div>}
        <button className="btn-red">UPDATE PIN</button>
      </form>
    </>
  );
}
