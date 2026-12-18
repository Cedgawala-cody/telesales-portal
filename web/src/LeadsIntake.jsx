// Leads Intake: daily Facebook / Instagram leads from Meta Leads Center
// (Business Suite → Leads Center → Download leads → upload the CSV here, once per Page).
import { useEffect, useMemo, useState } from 'react';
import { SectionTitle, Icon, Loader, Spin } from './ui.jsx';

const pad = (n) => String(n).padStart(2, '0');
const int = (v) => Math.round(v || 0).toLocaleString();
const manilaToday = () => { const d = new Date(Date.now() + 8 * 3600e3); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); };
const addDays = (s, n) => { const [y, m, d] = s.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1, d + n)); return t.getUTCFullYear() + '-' + pad(t.getUTCMonth() + 1) + '-' + pad(t.getUTCDate()); };
const monthEnd = (ym) => { const [y, m] = ym.split('-').map(Number); return ym + '-' + pad(new Date(Date.UTC(y, m, 0)).getUTCDate()); };
const shiftMonth = (ym, n) => { const [y, m] = ym.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1 + n, 1)); return t.getUTCFullYear() + '-' + pad(t.getUTCMonth() + 1); };
const monthLabel = (ym) => new Date(ym + '-01T00:00:00Z').toLocaleDateString('en-PH', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayLabel = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
const short = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-PH', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/* ---------- Leads Center CSV ---------- */
function parseCsv(text) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows.filter((r) => r.some((x) => x !== ''));
}
// "12/15/2026 11:28pm" → "2026-12-15 23:28"
function toCreated(s) {
  const m = String(s || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})\s*([ap]m)?/i);
  if (!m) return '';
  let h = Number(m[4]);
  if (m[6]) { const pm = m[6].toLowerCase() === 'pm'; if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12; }
  return m[3] + '-' + pad(m[1]) + '-' + pad(m[2]) + ' ' + pad(h) + ':' + m[5];
}
export function readLeadsCsv(text) {
  const rows = parseCsv(text.replace(/^﻿/, ''));
  if (!rows.length) throw new Error('The file is empty');
  const H = rows[0].map((h) => h.trim().toLowerCase());
  const col = (n) => H.indexOf(n);
  const need = ['created', 'name', 'stage'];
  const missing = need.filter((n) => col(n) < 0);
  if (missing.length) throw new Error('This does not look like a Leads Center CSV (missing ' + missing.join(', ') + '). Download it from Business Suite → Leads Center → Download leads.');
  const g = (r, n) => (col(n) >= 0 ? (r[col(n)] || '').trim() : '');
  const out = []; let bad = 0;
  rows.slice(1).forEach((r) => {
    const created = toCreated(g(r, 'created'));
    if (!created) { bad++; return; }
    out.push({ created, name: g(r, 'name'), phone: g(r, 'phone') || g(r, 'secondary phone number') || g(r, 'whatsapp number'), email: g(r, 'email'),
      source: g(r, 'source'), channel: g(r, 'channel') || (g(r, 'form') ? 'Form' : ''), stage: g(r, 'stage'), owner: g(r, 'owner'), labels: g(r, 'labels') });
  });
  return { rows: out, bad };
}

function DayBars({ days, max }) {
  const W = 900, Hh = 190, n = days.length, bw = W / Math.max(n, 1);
  return (
    <svg viewBox={`0 -18 ${W} ${Hh + 46}`} className="li-chart" preserveAspectRatio="none">
      {days.map((d, i) => {
        const h = max ? (d.total / max) * Hh : 0, hp = max ? (d.paid / max) * Hh : 0;
        return (
          <g key={d.date}>
            <title>{dayLabel(d.date)}: {d.total} leads ({d.messenger} Messenger, {d.instagram} Instagram)</title>
            <rect x={i * bw + bw * 0.15} y={Hh - h} width={bw * 0.7} height={h} rx="3" fill="rgba(0,184,169,.35)" />
            <rect x={i * bw + bw * 0.15} y={Hh - hp} width={bw * 0.7} height={hp} rx="3" fill="var(--red)" opacity=".85" />
            {d.total > 0 && n <= 31 && <text x={i * bw + bw / 2} y={Hh - h - 5} textAnchor="middle" className="li-bar-num">{d.total}</text>}
            {(n <= 16 || i % 2 === 0) && <text x={i * bw + bw / 2} y={Hh + 18} textAnchor="middle" className="li-bar-lbl">{Number(d.date.slice(8))}</text>}
          </g>
        );
      })}
    </svg>
  );
}

export default function LeadsIntake({ schema, api }) {
  const isAdmin = schema.user.role === 'admin';
  const [raw, setRaw] = useState(null);
  const [error, setError] = useState('');
  // Leads Center only has a full count up to yesterday, so yesterday is the latest day shown
  const today = addDays(manilaToday(), -1);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [page, setPage] = useState('');
  const [q, setQ] = useState('');
  const [stage, setStage] = useState('');
  const [day, setDay] = useState('');
  const [limit, setLimit] = useState(100);
  // upload
  const [upPage, setUpPage] = useState('Karofi');
  const [pending, setPending] = useState(null);
  const [upMsg, setUpMsg] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = () => api('leadsIntake').then(setRaw).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  const leads = useMemo(() => (raw ? raw.rows.map(([pg, created, name, phone, email, source, channel, st, owner, labels, mine]) =>
    ({ page: pg, created, date: String(created).slice(0, 10), name, phone, email, source, channel, stage: st, owner, labels, mine: !!mine })) : []), [raw]);

  const pickFile = async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    setUpMsg(null);
    try {
      const { rows, bad } = readLeadsCsv(await f.text());
      const dates = rows.map((r) => r.created.slice(0, 10)).sort();
      setPending({ rows, bad, fileName: f.name, first: dates[0], last: dates[dates.length - 1] });
    } catch (err) { setUpMsg({ err: true, text: err.message }); }
  };
  const save = async () => {
    setSaving(true);
    try {
      const r = await api('importFbLeads', { page: upPage, rows: pending.rows, fileName: pending.fileName });
      setUpMsg({ text: 'Saved ' + int(r.count) + ' ' + upPage + ' leads since ' + r.from + '.' });
      setPending(null); await load();
    } catch (err) { setUpMsg({ err: true, text: err.message }); }
    setSaving(false);
  };

  if (error) return <><SectionTitle size="xl">Leads Intake</SectionTitle><div className="error">{error}</div></>;
  if (!raw) return <><SectionTitle size="xl">Leads Intake</SectionTitle><div className="card pad"><Loader label="Loading leads" /></div></>;

  const L = page ? leads.filter((l) => l.page === page) : leads;
  const count = (a, b) => L.filter((l) => l.date >= a && l.date <= b).length;
  const [y, m, d] = today.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const wk = addDays(today, -((dow + 6) % 7));
  const cur = today.slice(0, 7), prev = shiftMonth(cur, -1);
  const prevSameDay = prev + '-' + pad(Math.min(d, Number(monthEnd(prev).slice(8))));
  const tiles = [
    ['Yesterday · ' + short(today), count(today, today), count(addDays(today, -7), addDays(today, -7)), 'vs same day last week'],
    ['Day before · ' + short(addDays(today, -1)), count(addDays(today, -1), addDays(today, -1)), count(addDays(today, -8), addDays(today, -8)), 'vs same day last week'],
    ['This week to yesterday', count(wk, today), count(addDays(wk, -7), addDays(today, -7)), 'vs same days last week'],
    ['Last week', count(addDays(wk, -7), addDays(wk, -1)), count(addDays(wk, -14), addDays(wk, -8)), 'vs the week before'],
    ['This month to yesterday', count(cur + '-01', today), count(prev + '-01', prevSameDay), 'vs same days last month'],
    ['Last month', count(prev + '-01', monthEnd(prev)), count(shiftMonth(cur, -2) + '-01', monthEnd(shiftMonth(cur, -2))), 'vs the month before'],
  ];

  // daily table for the chosen month
  const mEnd = month === cur ? today : monthEnd(month);
  const days = [];
  for (let x = month + '-01'; x <= mEnd; x = addDays(x, 1)) {
    const l = L.filter((r) => r.date === x);
    days.push({ date: x, total: l.length, messenger: l.filter((r) => r.channel === 'Messenger').length, instagram: l.filter((r) => r.channel === 'Instagram').length,
      paid: l.filter((r) => r.source === 'Paid').length, organic: l.filter((r) => r.source && r.source !== 'Paid').length,
      qualified: l.filter((r) => r.stage === 'Qualified').length, converted: l.filter((r) => r.stage === 'Converted').length,
      assigned: l.filter((r) => r.owner && r.owner !== 'Unassigned').length, phone: l.filter((r) => r.phone).length });
  }
  const mL = L.filter((r) => r.date >= month + '-01' && r.date <= mEnd);
  const maxDay = Math.max(1, ...days.map((x) => x.total));
  const sum = (k) => days.reduce((t, x) => t + x[k], 0);
  const owners = Object.entries(mL.reduce((o, r) => { const k = r.owner || 'Unassigned'; const a = (o[k] = o[k] || { n: 0, q: 0, c: 0, mine: false }); a.n++; if (r.stage === 'Qualified') a.q++; if (r.stage === 'Converted') a.c++; if (r.mine) a.mine = true; return o; }, {}))
    .sort((a, b) => (a[0] === 'Unassigned') - (b[0] === 'Unassigned') || b[1].n - a[1].n);
  const months = [...new Set([cur, ...leads.map((l) => l.date.slice(0, 7))])].sort().reverse();

  const ql = q.trim().toLowerCase();
  const visible = mL.filter((r) => (isAdmin || r.mine) && (!day || r.date === day) && (!stage || r.stage === stage) &&
    (!ql || (r.name + ' ' + r.phone + ' ' + r.owner + ' ' + r.labels).toLowerCase().includes(ql)));

  return (
    <div className="report leads-intake">
      <SectionTitle size="xl" right={<span className="muted small">
        {['Karofi', 'Livotec'].map((p) => <span key={p} className="li-sync">{p}: <b>{raw.sync[p] || 'not uploaded yet'}</b></span>)}
      </span>}>Leads Intake</SectionTitle>

      {isAdmin && (
        <div className="card pad li-upload no-print">
          <div className="li-upload-row">
            <div>
              <b>Update from Meta Leads Center</b>
              <p className="muted small">In Business Suite open <b>Leads Center</b> for the Page, click <b>Download leads</b> (the ⤓ button), then upload the CSV here.</p>
            </div>
            <label>Page <select value={upPage} onChange={(e) => setUpPage(e.target.value)}><option>Karofi</option><option>Livotec</option></select></label>
            <label className="btn-red small li-file"><Icon name="plus" size={16} />Upload leads.csv<input type="file" accept=".csv,text/csv" onChange={pickFile} hidden /></label>
          </div>
          {pending && (
            <div className="import-preview">
              <p><b>{int(pending.rows.length)}</b> leads in {pending.fileName} ({pending.first} to {pending.last}){pending.bad ? ', ' + pending.bad + ' rows skipped (no date)' : ''}. Leads from this month and the last 3 months are kept, and they replace the <b>{upPage}</b> Page's leads in the portal.</p>
              <div className="btn-row"><button className="btn-ghost" onClick={() => setPending(null)}>Cancel</button><button className="btn-red small" onClick={save} disabled={saving}>{saving ? <><Spin />Saving…</> : 'Save ' + upPage + ' leads'}</button></div>
            </div>
          )}
          {upMsg && <div className={upMsg.err ? 'error' : 'success'}>{upMsg.text}</div>}
        </div>
      )}

      <div className="report-bar no-print">
        <label>Page <select value={page} onChange={(e) => setPage(e.target.value)}><option value="">All Pages</option><option>Karofi</option><option>Livotec</option></select></label>
        <label>Month <select value={month} onChange={(e) => { setMonth(e.target.value); setDay(''); setLimit(100); }}>{months.map((x) => <option key={x} value={x}>{monthLabel(x)}</option>)}</select></label>
      </div>

      <div className="li-tiles">
        {tiles.map(([l, n, p, vs]) => (
          <div key={l} className="card li-tile">
            <small>{l}</small><b>{int(n)}</b>
            <span className={n >= p ? 'pos' : 'neg'}>{p ? (n >= p ? '▲ ' : '▼ ') + Math.abs(Math.round(((n - p) / p) * 100)) + '%' : '—'} <i className="muted">{vs} ({int(p)})</i></span>
          </div>
        ))}
      </div>

      <SectionTitle right={<span className="muted small"><i className="li-key paid" /> Paid <i className="li-key all" /> All leads</span>}>Daily intake · {monthLabel(month)}</SectionTitle>
      <div className="card pad"><DayBars days={days} max={maxDay} /></div>

      <div className="li-two">
        <div>
          <SectionTitle right={<span className="muted small">Click a day to see its leads</span>}>Leads per day</SectionTitle>
          <div className="card table-wrap">
            <table className="li-days">
              <thead><tr><th>Date</th><th className="num">Leads</th><th className="num">Messenger</th><th className="num">Instagram</th><th className="num">Paid</th><th className="num">Organic</th><th className="num">Assigned</th><th className="num">Qualified</th><th className="num">Converted</th><th className="num">With phone</th></tr></thead>
              <tbody>
                {[...days].reverse().map((x) => (
                  <tr key={x.date} className={(day === x.date ? 'sel ' : '') + (x.date === today ? 'today' : '')} onClick={() => { setDay(day === x.date ? '' : x.date); setLimit(100); }}>
                    <td>{dayLabel(x.date)}{x.date === today ? ' (yesterday)' : ''}</td><td className="num"><b>{int(x.total)}</b></td><td className="num">{int(x.messenger)}</td><td className="num">{int(x.instagram)}</td>
                    <td className="num">{int(x.paid)}</td><td className="num">{int(x.organic)}</td><td className="num">{int(x.assigned)}</td><td className="num">{int(x.qualified)}</td><td className="num">{int(x.converted)}</td><td className="num">{int(x.phone)}</td>
                  </tr>
                ))}
                <tr className="total-row"><td>Total</td><td className="num">{int(sum('total'))}</td><td className="num">{int(sum('messenger'))}</td><td className="num">{int(sum('instagram'))}</td><td className="num">{int(sum('paid'))}</td><td className="num">{int(sum('organic'))}</td><td className="num">{int(sum('assigned'))}</td><td className="num">{int(sum('qualified'))}</td><td className="num">{int(sum('converted'))}</td><td className="num">{int(sum('phone'))}</td></tr>
              </tbody>
            </table>
          </div>
        </div>
        <div>
          <SectionTitle>Assigned to · {monthLabel(month)}</SectionTitle>
          <div className="card table-wrap">
            <table>
              <thead><tr><th>Owner</th><th className="num">Leads</th><th className="num">Qualified</th><th className="num">Converted</th></tr></thead>
              <tbody>
                {owners.map(([o, a]) => <tr key={o}><td>{o}{a.mine ? ' (you)' : ''}</td><td className="num">{int(a.n)}</td><td className="num">{int(a.q)}</td><td className="num">{int(a.c)}</td></tr>)}
                {!owners.length && <tr><td colSpan={4} className="empty">No leads this month.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <SectionTitle right={<span className="muted small">{int(visible.length)} leads{day ? ' on ' + dayLabel(day) : ' in ' + monthLabel(month)}</span>}>{isAdmin ? 'Leads' : 'Your leads'}</SectionTitle>
      <div className="report-bar no-print">
        <input className="fl-search" placeholder="Search name, phone, owner or label" value={q} onChange={(e) => { setQ(e.target.value); setLimit(100); }} />
        <select value={stage} onChange={(e) => { setStage(e.target.value); setLimit(100); }}><option value="">All stages</option><option>Intake</option><option>Qualified</option><option>Converted</option></select>
        {day && <button className="btn-ghost" onClick={() => setDay('')}>Show whole month</button>}
      </div>
      <div className="card table-wrap">
        <table className="li-list">
          <thead><tr><th>Created</th><th>Name</th><th>Phone</th><th>Page</th><th>Channel</th><th>Source</th><th>Stage</th><th>Owner</th><th>Labels</th></tr></thead>
          <tbody>
            {visible.slice(0, limit).map((r, i) => (
              <tr key={r.created + r.name + i}>
                <td className="nowrap">{short(r.date)} {r.created.slice(11)}</td><td><b>{r.name}</b>{r.email && <small className="muted block">{r.email}</small>}</td><td className="nowrap">{r.phone}</td>
                <td>{r.page}</td><td>{r.channel}</td><td>{r.source}</td><td><span className={'li-stage ' + String(r.stage).toLowerCase()}>{r.stage}</span></td><td>{r.owner}</td><td className="li-labels">{r.labels}</td>
              </tr>
            ))}
            {!visible.length && <tr><td colSpan={9} className="empty">{isAdmin ? 'No leads match.' : 'No leads assigned to you here. Leads appear once they are assigned to you in Leads Center.'}</td></tr>}
          </tbody>
        </table>
      </div>
      {visible.length > limit && <button className="btn-ghost fl-more" onClick={() => setLimit(limit + 200)}>Show more ({int(visible.length - limit)} left)</button>}
      <p className="muted small fl-foot">Leads are dated by when they came in (Philippine time). Counts run up to yesterday, the latest full day in Leads Center. The portal keeps this month and the last 3 months. {isAdmin ? '' : 'You see the totals for everyone, and the names and numbers of leads assigned to you.'}</p>
    </div>
  );
}
