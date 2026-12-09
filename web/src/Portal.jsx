import { useEffect, useMemo, useState } from 'react';
import { call, SessionExpired } from './api.js';
import { BrandLogos, SectionTitle, Icon, initials, timeAgo } from './ui.jsx';
import { FeaturedNews } from './Home.jsx';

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

  return (
    <div className="portal">
      <aside className={'sidebar' + (menuOpen ? ' open' : '')}>
        <BrandLogos compact />
        <nav>
          <button className={page === 'dashboard' ? 'active' : ''} onClick={() => nav('dashboard')}><Icon name="home" />Dashboard</button>
          {tables.map((t) => (
            <button key={t.name} className={page === t.name ? 'active' : ''} onClick={() => nav(t.name)}>
              <Icon name={iconFor(t.name)} />{t.ownerField && user.role !== 'admin' ? 'My ' + t.label : t.label}
            </button>
          ))}
          <button className={page === 'pin' ? 'active' : ''} onClick={() => nav('pin')}><Icon name="key" />Change PIN</button>
        </nav>
        <div className="me">
          <span className="avatar">{initials(user.name)}</span>
          <div><b>{user.name}</b><small>{user.role === 'admin' ? 'Administrator' : 'Telesales Agent'}</small></div>
          <button className="icon-btn" title="Log out" onClick={onLogout}><Icon name="out" /></button>
        </div>
      </aside>
      {menuOpen && <div className="scrim" onClick={() => setMenuOpen(false)} />}
      <main className="content">
        <button className="menu-btn" onClick={() => setMenuOpen(true)}><Icon name="menu" /></button>
        {page === 'pin' ? <ChangePin api={api} />
          : table ? <TablePage key={table.name} table={table} schema={schema} api={api} refreshSchema={refreshSchema} />
          : <Dashboard schema={schema} api={api} go={go} />}
      </main>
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
  const statTables = tables.filter((t) => t.name !== 'News' && t.name !== 'Sales');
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

function TablePage({ table, schema, api, refreshSchema }) {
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
        <button className="btn-red small" onClick={sync} disabled={syncing}><Icon name="sync" size={18} />{syncing ? 'Syncing…' : 'Sync from Odoo'}</button>
      ) : null}>{table.ownerField && !isAdmin ? 'My ' + table.label : table.label}</SectionTitle>

      {table.name === 'Sales' && (
        <p className="sync-note">
          Telesales channel orders for this month and the last 2 months, from Odoo. Last updated: <b>{schema.odoo?.lastSync || 'never'}</b>
          {isAdmin && schema.odoo?.lastError && <span className="sync-err"> · Last error: {schema.odoo.lastError}</span>}
        </p>
      )}
      {syncMsg && <div className={syncMsg.err ? 'error' : 'success'}>{syncMsg.text}</div>}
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
        {rows === null && !error ? <div className="loading">Loading…</div> : (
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
          <button className="btn-red small" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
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
    try { await api('changePin', { oldPin: f.oldPin, newPin: f.newPin }); setMsg({ text: 'PIN updated.' }); setF({ oldPin: '', newPin: '', confirm: '' }); }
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
import { useEffect, useMemo, useState } from 'react';
import { call, SessionExpired } from './api.js';
import { BrandLogos, SectionTitle, Icon, initials, timeAgo } from './ui.jsx';
import { FeaturedNews } from './Home.jsx';

const iconFor = (name) => ({ Agents: 'users', News: 'news' }[name] || 'table');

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

  return (
    <div className="portal">
      <aside className={'sidebar' + (menuOpen ? ' open' : '')}>
        <BrandLogos compact />
        <nav>
          <button className={page === 'dashboard' ? 'active' : ''} onClick={() => nav('dashboard')}><Icon name="home" />Dashboard</button>
          {tables.map((t) => (
            <button key={t.name} className={page === t.name ? 'active' : ''} onClick={() => nav(t.name)}>
              <Icon name={iconFor(t.name)} />{t.ownerField && user.role !== 'admin' ? 'My ' + t.label : t.label}
            </button>
          ))}
          <button className={page === 'pin' ? 'active' : ''} onClick={() => nav('pin')}><Icon name="key" />Change PIN</button>
        </nav>
        <div className="me">
          <span className="avatar">{initials(user.name)}</span>
          <div><b>{user.name}</b><small>{user.role === 'admin' ? 'Administrator' : 'Telesales Agent'}</small></div>
          <button className="icon-btn" title="Log out" onClick={onLogout}><Icon name="out" /></button>
        </div>
      </aside>
      {menuOpen && <div className="scrim" onClick={() => setMenuOpen(false)} />}
      <main className="content">
        <button className="menu-btn" onClick={() => setMenuOpen(true)}><Icon name="menu" /></button>
        {page === 'pin' ? <ChangePin api={api} />
          : table ? <TablePage key={table.name} table={table} schema={schema} api={api} refreshSchema={refreshSchema} />
          : <Dashboard schema={schema} api={api} go={go} />}
      </main>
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
  const statTables = tables.filter((t) => t.name !== 'News');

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
        {statTables.flatMap((t) => {
          const due = t.columns.find((c) => /follow/i.test(c.key) && c.type === 'date');
          if (!due || !data[t.name]) return [];
          const today = new Date().toISOString().slice(0, 10);
          const n = data[t.name].filter((r) => r[due.key] && r[due.key] <= today).length;
          return [<button key={t.name + 'due'} className="card stat hot" onClick={() => go(t.name)}><small>Follow-ups due</small><b>{n}</b></button>];
        })}
      </div>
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

function TablePage({ table, schema, api, refreshSchema }) {
  const { user } = schema;
  const isAdmin = user.role === 'admin';
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState({});
  const [editing, setEditing] = useState(null); // {} for new, row for edit

  const load = () => api('list', { table: table.name }).then(setRows).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  const visibleCols = table.columns.filter((c) => !['secret', 'textarea', 'id'].includes(c.type) && !(c.type === 'agent' && !isAdmin));
  const filterCols = table.columns.filter((c) => c.type === 'select' || (c.type === 'agent' && isAdmin));

  const shown = useMemo(() => {
    if (!rows) return [];
    const term = q.trim().toLowerCase();
    return rows
      .filter((r) => Object.entries(filters).every(([k, v]) => !v || r[k] === v))
      .filter((r) => !term || Object.values(r).some((v) => String(v).toLowerCase().includes(term)))
      .reverse();
  }, [rows, q, filters]);

  const saved = () => { setEditing(null); load(); if (table.name === 'Agents') refreshSchema(); };

  return (
    <>
      <SectionTitle size="xl" right={table.canWrite && (
        <button className="btn-red small" onClick={() => setEditing({})}><Icon name="plus" size={18} />Add {table.label.replace(/s$/, '')}</button>
      )}>{table.ownerField && !isAdmin ? 'My ' + table.label : table.label}</SectionTitle>

      <div className="toolbar">
        <div className="input-icon dark"><Icon name="search" /><input placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        {filterCols.map((c) => (
          <select key={c.key} value={filters[c.key] || ''} onChange={(e) => setFilters({ ...filters, [c.key]: e.target.value })}>
            <option value="">All {c.label}</option>
            {(c.type === 'agent' ? schema.agents : c.options).map((o) => <option key={o}>{o}</option>)}
          </select>
        ))}
        <span className="count">{rows ? shown.length + ' of ' + rows.length : ''}</span>
      </div>

      {error && <div className="error">{error}</div>}
      <div className="card table-wrap">
        {rows === null && !error ? <div className="loading">Loading…</div> : (
          <table>
            <thead><tr>{visibleCols.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.ID} onClick={() => table.canWrite && setEditing(r)} className={table.canWrite ? 'clickable' : ''}>
                  {visibleCols.map((c) => (
                    <td key={c.key}>
                      {c.key === 'Status' ? <span className={'pill s-' + String(r[c.key]).toLowerCase().replace(/\s+/g, '-')}>{r[c.key]}</span>
                        : c.type === 'updated' ? <span className="muted">{timeAgo(r[c.key])}</span>
                        : r[c.key]}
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
          <button className="btn-red small" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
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
    try { await api('changePin', { oldPin: f.oldPin, newPin: f.newPin }); setMsg({ text: 'PIN updated.' }); setF({ oldPin: '', newPin: '', confirm: '' }); }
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
