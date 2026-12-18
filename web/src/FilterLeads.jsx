// Filter Leads: the "Sales & Call Activity Dashboard" of the FILTER LEADS Google Sheet (Data tab).
// Same rules as that dashboard:
// - Called = the lead has a call status other than "Less than 6 Months"
// - Status tiles use each lead's latest call status (Call #6 back to Call #1)
// - Complete = Less than 6 Months, Purchased, Already Purchased, For Service, Wrong Number
// - In progress = Uncontacted, Callback, Not Needed, Taking Care
// - Remaining uncontacted = Uncontacted + not called yet
// - Expected revenue = sum of the TOTAL column
import { useEffect, useMemo, useState } from 'react';
import { SectionTitle, Icon, Loader, Spin } from './ui.jsx';

const num = (v) => Number(String(v || '').replace(/[₱,\s]/g, '')) || 0;
const pesoC = (v) => '₱' + num(v).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const int = (v) => Math.round(v).toLocaleString();
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0) + '%';

const STATUSES = [
  ['purchased', 'Purchased', '#3fbf6e', 'cart'],
  ['alreadypurchased', 'Already Purchased', '#2bb5a6', 'cart'],
  ['callback', 'Callback', '#f0a640', 'sync'],
  ['forservice', 'For Service', '#5aa8ff', 'key'],
  ['takingcare', 'Taking Care', '#9b8cff', 'user'],
  ['notneeded', 'Not Needed', '#8a9bb3', 'close'],
  ['lessthan6months', 'Less than 6 Months', '#c08cff', 'calendar'],
  ['uncontacted', 'Uncontacted', '#ff9f6b', 'users'],
  ['wrongnumber', 'Wrong Number', '#ff6b7a', 'close'],
];
const LABEL = Object.fromEntries(STATUSES.map(([k, l]) => [k, l]));
const COLOR = Object.fromEntries(STATUSES.map(([k, , c]) => [k, c]));
const COMPLETE = ['lessthan6months', 'purchased', 'alreadypurchased', 'forservice', 'wrongnumber'];
const IN_PROGRESS = ['uncontacted', 'callback', 'notneeded', 'takingcare'];
const key = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const label = (k) => LABEL[k] || (k === 'none' ? 'Not called yet' : k);

function StatusChip({ k, text }) {
  return <span className="fl-chip" style={{ '--c': COLOR[k] || '#6b7f9c' }}>{text || label(k)}</span>;
}

function Bar({ value, max, color }) {
  return <div className="share-bar"><i style={{ width: (max ? Math.min(100, (value / max) * 100) : 0) + '%', background: color || 'var(--aqua)' }} /></div>;
}

export default function FilterLeads({ schema, api }) {
  const { user } = schema;
  const isAdmin = user.role === 'admin';
  const [raw, setRaw] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [who, setWho] = useState('');
  const [q, setQ] = useState('');
  const [st, setSt] = useState('');
  const [limit, setLimit] = useState(100);

  const load = () => {
    setLoading(true); setError('');
    api('filterLeads').then(setRaw).catch((e) => setError(e.message)).finally(() => setLoading(false));
  };
  useEffect(load, []);

  const leads = useMemo(() => {
    if (!raw) return [];
    return raw.rows.map(([rep, so, age, name, phone, c, total, remarks, installed, times, maintained, mine, row]) => {
      const calls = [];
      for (let i = 0; i < c.length; i += 2) calls.push({ s: c[i], d: c[i + 1] });
      const done = calls.filter((x) => x.s);
      const last = done.length ? key(done[done.length - 1].s) : 'none';
      return { rep, so, age, name, phone, calls, total: num(total), remarks, installed, times, maintained, mine: !!mine, row, last, attempts: done.length, called: done.some((x) => key(x.s) !== 'lessthan6months') };
    });
  }, [raw]);

  const agents = useMemo(() => {
    const m = {};
    leads.forEach((l) => {
      const a = (m[l.rep] = m[l.rep] || { name: l.rep, assigned: 0, called: 0, attempts: 0, complete: 0, progress: 0, none: 0, revenue: 0, st: {}, perCall: [0, 0, 0, 0, 0, 0], mine: false });
      a.assigned++; a.attempts += l.attempts; a.revenue += l.total; if (l.called) a.called++;
      if (COMPLETE.includes(l.last)) a.complete++; else if (IN_PROGRESS.includes(l.last)) a.progress++; else if (l.last === 'none') a.none++;
      a.st[l.last] = (a.st[l.last] || 0) + 1;
      l.calls.forEach((x, i) => { if (x.s && i < 6) a.perCall[i]++; });
      if (l.mine && !isAdmin) a.mine = true;
    });
    return Object.values(m).filter((a) => a.name).sort((a, b) => b.assigned - a.assigned);
  }, [leads, isAdmin]);

  if (error) return <><SectionTitle size="xl">Filter Leads</SectionTitle><div className="error">{error}</div></>;
  if (!raw) return <><SectionTitle size="xl">Filter Leads</SectionTitle><div className="card pad"><Loader label="Reading the FILTER LEADS sheet" /></div></>;

  const view = who ? leads.filter((l) => l.rep === who) : leads;
  const T = {
    total: view.length,
    called: view.filter((l) => l.called).length,
    attempts: view.reduce((t, l) => t + l.attempts, 0),
    revenue: view.reduce((t, l) => t + l.total, 0),
    st: view.reduce((m, l) => { m[l.last] = (m[l.last] || 0) + 1; return m; }, {}),
    perCall: [0, 1, 2, 3, 4, 5].map((i) => view.filter((l) => l.calls[i] && l.calls[i].s).length),
  };
  const remaining = (T.st.uncontacted || 0) + (T.st.none || 0);
  const maxAssigned = Math.max(1, ...agents.map((a) => a.assigned));
  const myRep = agents.find((a) => a.mine);

  // leads list: one agent's leads (agents only see names and numbers of their own)
  const listRep = who || (!isAdmin && myRep ? myRep.name : '');
  const canSeeList = listRep && (isAdmin || (myRep && myRep.name === listRep));
  const ql = q.trim().toLowerCase();
  const list = canSeeList ? leads.filter((l) => l.rep === listRep && (!st || l.last === st) && (!ql || (l.name + ' ' + l.phone + ' ' + l.remarks).toLowerCase().includes(ql))) : [];

  const pick = (name) => { setWho(name === who ? '' : name); setLimit(100); setSt(''); setQ(''); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const agentBtn = (a) => <button className="fl-agent" onClick={() => pick(a.name)}><Icon name="user" size={16} />{a.name}{a.mine ? ' (you)' : ''}</button>;

  return (
    <div className="report filter-leads">
      <SectionTitle size="xl" right={<span className="no-print fl-top-btns">
        {raw.sheetUrl && <a className="btn-ghost" href={raw.sheetUrl} target="_blank" rel="noreferrer">Open sheet</a>}
        <button className="btn-ghost" onClick={load} disabled={loading}>{loading ? <><Spin />Refreshing…</> : 'Refresh'}</button>
      </span>}>Filter Leads</SectionTitle>
      <div className="report-bar no-print">
        <label>View
          <select value={who} onChange={(e) => pick(e.target.value)}>
            <option value="">Whole team</option>
            {agents.map((a) => <option key={a.name} value={a.name}>{a.name}{a.mine ? ' (you)' : ''}</option>)}
          </select>
        </label>
        <span className="muted small">{int(leads.length)} contacts · {agents.length} agents · read from the FILTER LEADS sheet at {raw.readAt}</span>
      </div>

      <div className="card pad fl-hero">
        <div className="fl-hero-top">
          <span className="fl-ico"><Icon name="users" size={26} /></span>
          <div>
            <small>CALLED BY {who ? who.toUpperCase() : 'AGENTS'}</small>
            <div><b className="fl-big">{int(T.called)}</b> <span className="muted">contacts called ({int(T.attempts)} total call attempts)</span></div>
          </div>
        </div>
        <div className="kpis four fl-kpis">
          <div className="kpi"><small>Contacted rate</small><b className="fl-purple">{pct(T.called, T.total)}</b></div>
          <div className="kpi"><small>Remaining uncontacted</small><b>{int(remaining)}</b></div>
          <div className="kpi"><small>Expected revenue</small><b className="fl-green">{pesoC(T.revenue)}</b></div>
          <div className="kpi"><small>Contacts</small><b>{int(T.total)}</b></div>
        </div>
      </div>

      <div className="fl-calls">
        {T.perCall.map((n, i) => <div key={i} className="card fl-call"><span><Icon name="sync" size={16} />CALL #{i + 1}</span><b>{int(n)}</b></div>)}
      </div>

      <div className="fl-tiles">
        {STATUSES.map(([k, l, c, ic]) => {
          const n = k === 'uncontacted' ? remaining : T.st[k] || 0;
          return (
            <button key={k} className={'card fl-tile' + (st === k ? ' on' : '')} style={{ '--c': c }} onClick={() => canSeeList || isAdmin ? setSt(st === k ? '' : k) : null}>
              <span className="fl-tile-ico"><Icon name={ic} size={18} /></span>
              <b>{int(n)}</b><small>{l}{k === 'uncontacted' && T.st.none ? ' (incl. ' + int(T.st.none) + ' not called yet)' : ''}</small>
            </button>
          );
        })}
      </div>

      {canSeeList && (
        <>
          <SectionTitle right={<span className="muted small">{int(list.length)} leads{st ? ' · ' + label(st) : ''}</span>}>{listRep}'s leads</SectionTitle>
          <div className="report-bar no-print">
            <input className="fl-search" placeholder="Search name, number or remarks" value={q} onChange={(e) => { setQ(e.target.value); setLimit(100); }} />
            <select value={st} onChange={(e) => { setSt(e.target.value); setLimit(100); }}>
              <option value="">All statuses</option>
              {[...STATUSES.map(([k]) => k), 'none'].map((k) => <option key={k} value={k}>{label(k)}</option>)}
            </select>
            {who && <button className="btn-ghost" onClick={() => pick('')}>Back to whole team</button>}
          </div>
          <div className="card table-wrap">
            <table className="fl-list">
              <thead><tr><th>Row</th><th>Customer</th><th>Contact</th><th>SO / Installed</th><th>Latest status</th><th>Calls</th><th className="num">Total</th><th>Last maintained</th><th>Remarks</th></tr></thead>
              <tbody>
                {list.slice(0, limit).map((l) => (
                  <tr key={l.row}>
                    <td className="muted">{l.row}</td>
                    <td><b>{l.name}</b><small className="muted block">{l.age}</small></td>
                    <td className="nowrap">{l.phone}</td>
                    <td className="nowrap">{String(l.so).slice(0, 10)}{l.installed && <small className="muted block">Installed {l.installed}</small>}</td>
                    <td><StatusChip k={l.last} /></td>
                    <td className="fl-history">{l.calls.filter((x) => x.s).map((x, i) => <span key={i} title={x.d}>#{i + 1} {x.s}{x.d ? ' · ' + String(x.d).slice(0, 10) : ''}</span>)}</td>
                    <td className="num">{l.total ? pesoC(l.total) : ''}</td>
                    <td className="nowrap">{l.maintained}{l.times && l.times !== '0' ? <small className="muted block">{l.times}× maintained</small> : null}</td>
                    <td className="fl-remarks">{l.remarks}</td>
                  </tr>
                ))}
                {!list.length && <tr><td colSpan={9} className="empty">No leads match.</td></tr>}
              </tbody>
            </table>
          </div>
          {list.length > limit && <button className="btn-ghost fl-more" onClick={() => setLimit(limit + 200)}>Show more ({int(list.length - limit)} left)</button>}
        </>
      )}

      <SectionTitle right={<span className="muted small">Click an agent to see their leads</span>}>Agent call activity & status breakdown</SectionTitle>
      <div className="card table-wrap">
        <table className="fl-break">
          <thead><tr>
            <th>Sales rep</th><th className="num">Assigned</th><th className="num">Called</th><th className="num">Complete</th><th className="num">In progress</th><th className="num">Not called yet</th>
            {STATUSES.map(([k, l]) => <th key={k} className="num">{l}</th>)}<th className="num">Expected revenue</th>
          </tr></thead>
          <tbody>
            {agents.map((a) => (
              <tr key={a.name} className={who === a.name ? 'sel' : ''}>
                <td>{agentBtn(a)}</td><td className="num">{int(a.assigned)}</td><td className="num fl-purple">{int(a.called)}</td>
                <td className="num fl-green">{int(a.complete)}</td><td className="num fl-orange">{int(a.progress)}</td><td className="num">{int(a.none)}</td>
                {STATUSES.map(([k]) => <td key={k} className="num">{int(a.st[k] || 0)}</td>)}<td className="num">{a.revenue ? pesoC(a.revenue) : '—'}</td>
              </tr>
            ))}
            <tr className="total-row">
              <td>Total</td><td className="num">{int(leads.length)}</td><td className="num">{int(agents.reduce((t, a) => t + a.called, 0))}</td>
              <td className="num">{int(agents.reduce((t, a) => t + a.complete, 0))}</td><td className="num">{int(agents.reduce((t, a) => t + a.progress, 0))}</td><td className="num">{int(agents.reduce((t, a) => t + a.none, 0))}</td>
              {STATUSES.map(([k]) => <td key={k} className="num">{int(agents.reduce((t, a) => t + (a.st[k] || 0), 0))}</td>)}<td className="num">{pesoC(agents.reduce((t, a) => t + a.revenue, 0))}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="fl-two">
        <div>
          <SectionTitle>Call attempts per agent</SectionTitle>
          <div className="card table-wrap">
            <table>
              <thead><tr><th>Sales rep</th>{[1, 2, 3, 4, 5, 6].map((i) => <th key={i} className="num">Call #{i}</th>)}</tr></thead>
              <tbody>
                {[...agents].sort((a, b) => b.attempts - a.attempts).map((a) => <tr key={a.name}><td>{agentBtn(a)}</td>{a.perCall.map((n, i) => <td key={i} className="num">{int(n)}</td>)}</tr>)}
              </tbody>
            </table>
          </div>
        </div>
        <div>
          <SectionTitle>Customers called per agent</SectionTitle>
          <div className="card pad fl-bars">
            {[...agents].sort((a, b) => b.called - a.called).map((a) => (
              <div key={a.name} className="fl-bar-row">
                <div className="fl-bar-head">{agentBtn(a)}<span className="muted small">{int(a.called)} / {int(a.assigned)} contacts called · <b>{int(a.attempts)} attempts</b></span></div>
                <Bar value={a.called} max={a.assigned} color="linear-gradient(90deg, var(--red), var(--aqua))" />
              </div>
            ))}
          </div>
        </div>
      </div>
      <p className="muted small fl-foot">
        Called = has a call status other than "Less than 6 Months". The status tiles use each lead's latest call. Complete = Less than 6 Months, Purchased, Already Purchased, For Service or Wrong Number; In progress = Uncontacted, Callback, Not Needed or Taking Care. Expected revenue is the sum of the TOTAL column. {isAdmin ? 'Admins see every lead.' : 'You can see the names and numbers of your own leads; other agents appear as totals only.'}
      </p>
    </div>
  );
}
