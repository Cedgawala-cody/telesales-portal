// Sales Report: Overview, Teams, Targets, Agents, Products, Trends.
// Same rules as the Karofi Retail Sales Dashboard: revenue is each order's total after
// discounts (VAT included); only Waiting Release + Sales Order count; Overview totals also
// include Rejected quotations; orders are placed on the day they were created (PH time).
import { useEffect, useMemo, useState } from 'react';
import { SectionTitle, Icon, Loader } from './ui.jsx';

/* ---------------- helpers ---------------- */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n) => String(n).padStart(2, '0');
const num = (v) => Number(v) || 0;
const peso = (v) => '₱' + Math.round(num(v)).toLocaleString('en-PH');
const qty = (v) => Math.round(num(v) * 100) / 100;
const short = (v) => (v >= 1e6 ? '₱' + (v / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : v >= 1e3 ? '₱' + Math.round(v / 1e3) + 'K' : '₱' + Math.round(v));
const parse = (s) => String(s).split('-').map(Number);
const ymOf = (s) => String(s).slice(0, 7);
const dim = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const todayStr = () => { const d = new Date(Date.now() + 8 * 3600e3); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); };
const shiftMonth = (ym, n) => { const [y, m] = parse(ym); const t = y * 12 + (m - 1) + n; return Math.floor(t / 12) + '-' + pad((t % 12) + 1); };
const monthEnd = (ym) => { const [y, m] = parse(ym); return ym + '-' + pad(dim(y, m)); };
const shiftDate = (d, n) => { const [, , day] = parse(d); const ym = shiftMonth(ymOf(d), n); const [y2, m2] = parse(ym); return ym + '-' + pad(Math.min(day, dim(y2, m2))); };
const addDays = (d, n) => { const [y, m, day] = parse(d); const t = new Date(Date.UTC(y, m - 1, day + n)); return t.getUTCFullYear() + '-' + pad(t.getUTCMonth() + 1) + '-' + pad(t.getUTCDate()); };
const daysBetween = (a, b) => { const [y1, m1, d1] = parse(a), [y2, m2, d2] = parse(b); return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 864e5); };
const monthsBetween = (a, b) => { const out = []; for (let c = a; c <= b; c = shiftMonth(c, 1)) out.push(c); return out; };
const monthLabel = (ym) => { const [y, m] = parse(ym); return MONTHS[m - 1] + ' ' + y; };
const dayLabel = (d) => { const [, m, day] = parse(d); return day + ' ' + MONTHS[m - 1]; };
const rangeLabel = (a, b) => {
  const [ya, ma, da] = parse(a), [yb, mb, db] = parse(b);
  if (a === b) return da + ' ' + MONTHS[ma - 1] + ' ' + ya;
  if (ya === yb && ma === mb) return da + '–' + db + ' ' + MONTHS[mb - 1] + ' ' + yb;
  return da + ' ' + MONTHS[ma - 1] + (ya !== yb ? ' ' + ya : '') + ' – ' + db + ' ' + MONTHS[mb - 1] + ' ' + yb;
};
const inRange = (d, a, b) => d >= a && d <= b;
const sum = (list, f) => list.reduce((t, x) => t + f(x), 0);
const groupBy = (list, key) => list.reduce((m, x) => { const k = key(x) || '(none)'; (m[k] = m[k] || []).push(x); return m; }, {});
const STATUS_COLOR = { 'Sales Order': 'var(--red)', 'Waiting Release': 'var(--aqua)', Rejected: '#e5484d' };

function makePeriod(kind, fromM, toM) {
  const today = todayStr(); const cur = ymOf(today);
  let start, end;
  if (kind === 'this') { start = cur + '-01'; end = today; }
  else if (kind === 'last') { const lm = shiftMonth(cur, -1); start = lm + '-01'; end = monthEnd(lm); }
  else { start = fromM + '-01'; end = toM >= cur ? today : monthEnd(toM); }
  const months = monthsBetween(ymOf(start), ymOf(end));
  const n = months.length;
  const cStart = shiftDate(start, -n);
  let cEnd = shiftDate(end, -n);
  if (end === monthEnd(ymOf(end))) cEnd = monthEnd(ymOf(cEnd));
  return { start, end, cStart, cEnd, months, today };
}

/** Weeks of a month: W1 starts on the 1st, weeks run Mon–Sun and stop at month end; a 1–2 day stub joins its neighbour. */
function weeksOfMonth(ym) {
  const [y, m] = parse(ym); const n = dim(y, m); const segs = []; let s = 1;
  for (let d = 1; d <= n; d++) { if (new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 0 || d === n) { segs.push([s, d]); s = d + 1; } }
  if (segs.length > 1 && segs[0][1] - segs[0][0] < 2) { segs[1][0] = segs[0][0]; segs.shift(); }
  const L = segs.length;
  if (L > 1 && segs[L - 1][1] - segs[L - 1][0] < 2) { segs[L - 2][1] = segs[L - 1][1]; segs.pop(); }
  return segs.map(([a, b], i) => ({ label: 'W' + (i + 1) + ' ' + MONTHS[m - 1], start: ym + '-' + pad(a), end: ym + '-' + pad(b) }));
}

function Delta({ cur, prev, label }) {
  if (!prev) return <span className="delta muted">{label ? 'nothing to compare' : '—'}</span>;
  const c = ((cur - prev) / prev) * 100;
  return <span className={'delta ' + (c >= 0 ? 'up' : 'down')}>{c >= 0 ? '▲' : '▼'} {Math.abs(c).toFixed(1)}%{label ? ' ' + label : ''}</span>;
}

function ShareBar({ value, color }) {
  return <div className="share-bar"><i style={{ width: Math.max(0, Math.min(100, value)) + '%', background: color }} /></div>;
}

/* ---------------- bar chart (SVG) with a hover card ----------------
   A bar can carry `breakdown`: { title, rows: [{ name, value, sub }] } — shown when hovering it,
   e.g. which agents made up that day's revenue. */
function BarChart({ bars, series, fmt = short, height = 260, rowFmt = peso }) {
  const [hover, setHover] = useState(null);
  const W = 1000, H = height, padL = 64, padB = 34, padT = 12;
  const totals = bars.map((b) => sum(series, (s) => num(b.values[s.key])));
  const max = Math.max(1, ...totals);
  const step = Math.pow(10, Math.floor(Math.log10(max)));
  const nice = [1, 2, 2.5, 5, 10].map((k) => k * step).find((v) => v * 4 >= max) || step * 10;
  const top = nice * 4;
  const plotW = W - padL - 10, plotH = H - padB - padT;
  const bw = plotW / Math.max(1, bars.length);
  const every = Math.ceil(bars.length / 16);
  const hb = hover != null ? bars[hover] : null;
  const hx = hover != null ? ((padL + hover * bw + bw / 2) / W) * 100 : 0;
  return (
    <div className="bar-wrap" onMouseLeave={() => setHover(null)}>
      <svg viewBox={"0 0 " + W + " " + H} className="bar-chart" role="img">
        {[0, 1, 2, 3, 4].map((i) => {
          const y = padT + plotH - (plotH * i) / 4;
          return (<g key={i}><line x1={padL} x2={W - 10} y1={y} y2={y} className="grid" /><text x={padL - 8} y={y + 4} textAnchor="end" className="axis">{fmt((top * i) / 4)}</text></g>);
        })}
        {bars.map((b, i) => {
          let y = padT + plotH; const x = padL + i * bw + bw * 0.18; const w = bw * 0.64;
          return (
            <g key={i} opacity={b.faded ? 0.55 : 1} className={'bar-col' + (hover === i ? ' on' : '')}
              onMouseEnter={() => setHover(i)} onClick={() => setHover(hover === i ? null : i)}>
              <rect x={padL + i * bw} y={padT} width={bw} height={plotH} className="bar-hit" />
              {series.map((s) => {
                const h = (num(b.values[s.key]) / top) * plotH; y -= h;
                return h > 0 ? <rect key={s.key} x={x} y={y} width={w} height={h} fill={s.color} rx="2" /> : null;
              })}
              {i % every === 0 && <text x={x + w / 2} y={H - 12} textAnchor="middle" className="axis">{b.label}</text>}
            </g>
          );
        })}
      </svg>
      {hb && (
        <div className={'bar-tip' + (hx > 62 ? ' left' : '')} style={{ left: hx + '%' }}>
          <b className="bt-title">{hb.title || hb.label}</b>
          <div className="bt-series">
            {series.map((s) => (
              <span key={s.key}><i style={{ background: s.color }} />{series.length > 1 ? s.name : 'Total'} <b>{rowFmt(num(hb.values[s.key]))}</b></span>
            ))}
          </div>
          {hb.breakdown && hb.breakdown.rows.length > 0 && (
            <>
              <div className="bt-head">{hb.breakdown.title}</div>
              <ul className="bt-rows">
                {hb.breakdown.rows.slice(0, 10).map((r) => (
                  <li key={r.name}><span className="bt-name">{r.name}</span><b>{rowFmt(r.value)}</b>{r.sub && <small>{r.sub}</small>}</li>
                ))}
                {hb.breakdown.rows.length > 10 && <li className="bt-more">+ {hb.breakdown.rows.length - 10} more</li>}
              </ul>
            </>
          )}
          {hb.breakdown && !hb.breakdown.rows.length && <div className="bt-head">No orders</div>}
        </div>
      )}
    </div>
  );
}

/* ---------------- main page ---------------- */
export default function Report({ schema, api, go }) {
  const { user } = schema;
  const isAdmin = user.role === 'admin';
  const [raw, setRaw] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('overview');
  const [kind, setKind] = useState('this');
  const today = todayStr();
  const [fromM, setFromM] = useState(ymOf(today));
  const [toM, setToM] = useState(ymOf(today));
  const [who, setWho] = useState(''); // '' = whole team, otherwise one agent's name

  // the whole team's data, for admins and agents alike
  const [synced, setSynced] = useState(schema.odoo?.lastSync || '');
  useEffect(() => { api('reportData').then(setRaw).catch((e) => setError(e.message)); }, []);
  // Odoo is checked every 5 minutes on the server; this page reloads itself when new sales were pulled
  useEffect(() => {
    let last = schema.odoo?.lastSync || '', lastCalls = schema.odoo?.callsLastSync || '';
    const t = setInterval(() => {
      if (document.hidden) return;
      api('syncStatus').then((s) => {
        if (s.lastSync !== last || s.callsLastSync !== lastCalls) {
          last = s.lastSync; lastCalls = s.callsLastSync; setSynced(s.lastSync);
          api('reportData').then(setRaw).catch(() => {});
        }
      }).catch(() => {});
    }, 60000);
    return () => clearInterval(t);
  }, []);

  const data = useMemo(() => {
    if (!raw) return null;
    const sales = (raw.Sales || []).map((r) => ({ no: r['Order No'], date: r['Order Date'], customer: r.Customer, agent: r.Agent, team: r['Sales Team'] || '(no team)', status: r['Order Status'], total: num(r.Total) }));
    const lines = (raw.Lines || []).map((r) => ({ no: r['Order No'], date: r['Order Date'], agent: r.Agent, team: r['Sales Team'] || '(no team)', product: r.Product, category: r.Category || '(no category)', qty: num(r.Quantity), revenue: num(r.Revenue) }));
    const rejected = (raw.Rejected || []).map((r) => ({ no: r['Order No'], date: r['Order Date'], customer: r.Customer, agent: r.Agent, team: r['Sales Team'] || '(no team)', status: 'Rejected', total: num(r.Total) }));
    const targets = (raw.Targets || []).map((r) => ({ month: String(r.Month).slice(0, 7), team: r['Sales Team'], target: num(r.Target) }));
    const calls = (raw.Calls || []).map((r) => ({ date: r.Date, agent: r.Agent, outbound: num(r.Outbound), answered: num(r.Answered), inbound: num(r.Inbound), talk: num(r['Talk Minutes']) }));
    const agentTargets = (raw.AgentTargets || []).map((r) => ({
      month: String(r.Month).slice(0, 7), agent: r.Agent, campaign: r.Campaign || '',
      rev: num(r['Monthly Revenue']), units: num(r['Monthly Units']), perDay: r['Calls per Day'] === '' || r['Calls per Day'] == null ? 50 : num(r['Calls per Day']),
      weeks: [1, 2, 3, 4, 5, 6].map((i) => num(r['Week ' + i])),
    }));
    const months = [...new Set(sales.map((s) => ymOf(s.date)).filter(Boolean))].sort();
    return { sales, lines, rejected, targets, calls, agentTargets, months };
  }, [raw]);

  const agentNames = useMemo(() => (data ? [...new Set([...data.sales.map((s) => s.agent), ...data.calls.map((c) => c.agent), ...data.agentTargets.map((t) => t.agent)].filter(Boolean))].sort() : []), [data]);
  // the same report for one agent only: keep that agent's orders, lines and rejected quotations
  const view = useMemo(() => {
    if (!data || !who) return data;
    const mine = (x) => x.agent === who;
    return { ...data, sales: data.sales.filter(mine), lines: data.lines.filter(mine), rejected: data.rejected.filter(mine), calls: data.calls.filter(mine), agentTargets: data.agentTargets.filter(mine), agent: who };
  }, [data, who]);

  const P = useMemo(() => makePeriod(kind, fromM, toM <= fromM ? fromM : toM), [kind, fromM, toM]);

  if (error) return <><SectionTitle size="xl">Sales Report</SectionTitle><div className="error">{error}</div></>;
  if (!data) return <><SectionTitle size="xl">Sales Report</SectionTitle><div className="card pad"><Loader label="Loading sales" /></div></>;

  const monthOpts = data.months.length ? monthsBetween(data.months[0], ymOf(today)) : [ymOf(today)];
  const tabs = [['overview', 'Overview'], ['scorecard', 'Weekly Scorecard'], ['calls', 'Calls'], ['teams', 'Teams'], ['targets', 'Targets'], ['agents', 'Agents'], ['products', 'Products'], ['trends', 'Trends']];
  const ctx = { data: view, P, isAdmin, go, today, monthOpts, schema };
  const scope = who ? who : 'Telesales';

  return (
    <div className="report">
      <SectionTitle size="xl" right={<button className="btn-ghost no-print" onClick={() => window.print()}>Print / PDF</button>}>Sales Report</SectionTitle>
      <div className="report-bar no-print">
        <label>Period
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="this">This month so far</option>
            <option value="last">Last month</option>
            <option value="months">Choose months…</option>
          </select>
        </label>
        {kind === 'months' && (<>
          <label>From <select value={fromM} onChange={(e) => setFromM(e.target.value)}>{monthOpts.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select></label>
          <label>to <select value={toM < fromM ? fromM : toM} onChange={(e) => setToM(e.target.value)}>{monthOpts.filter((m) => m >= fromM).map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select></label>
        </>)}
        <label>View
          <select value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">Whole team</option>
            {agentNames.map((a) => <option key={a} value={a}>{a}{a === user.name ? ' (you)' : ''}</option>)}
          </select>
        </label>
        <span className="muted small">Odoo data updated: <b>{synced || 'never'}</b>{schema.odoo?.apiConfigured ? ' · refreshes by itself when new sales come in' : ''}</span>
      </div>
      <nav className="report-tabs no-print">
        {tabs.map(([k, l]) => <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </nav>
      {!['trends', 'scorecard', 'calls'].includes(tab) && <p className="period-line">{scope} · {rangeLabel(P.start, P.end)}, compared with {rangeLabel(P.cStart, P.cEnd)}</p>}
      {tab === 'overview' && <Overview {...ctx} />}
      {tab === 'teams' && <Teams {...ctx} />}
      {tab === 'targets' && <Targets {...ctx} />}
      {tab === 'agents' && <Agents {...ctx} />}
      {tab === 'products' && <Products {...ctx} />}
      {tab === 'trends' && <Trends {...ctx} />}
      {tab === 'scorecard' && <Scorecard {...ctx} />}
      {tab === 'calls' && <Calls {...ctx} />}
      <p className="report-foot">
        Revenue is each order's total after discounts, VAT included. Only orders in Waiting Release or Sales Order are counted;
        the Overview totals also include Rejected quotations (a "rejected" note in their Odoo log). Orders are placed on the day
        they were created in Philippine time, and only Telesales channel orders (Odoo Sales Region "PHI Telesales") are included.
        {isAdmin ? ' Data comes from Odoo when you click "Send to Telesales Portal".' : ''}
      </p>
    </div>
  );
}

/* ---------------- Overview ---------------- */
function Overview({ data, P }) {
  const S = data.sales.filter((s) => inRange(s.date, P.start, P.end));
  const R = data.rejected.filter((s) => inRange(s.date, P.start, P.end));
  const pS = data.sales.filter((s) => inRange(s.date, P.cStart, P.cEnd));
  const pR = data.rejected.filter((s) => inRange(s.date, P.cStart, P.cEnd));
  const all = [...S, ...R], pAll = [...pS, ...pR];
  const rev = sum(all, (x) => x.total), pRev = sum(pAll, (x) => x.total);
  const avg = all.length ? rev / all.length : 0, pAvg = pAll.length ? pRev / pAll.length : 0;
  const cmp = rangeLabel(P.cStart, P.cEnd);

  const byStatus = ['Sales Order', 'Waiting Release', 'Rejected'].map((st) => { const l = all.filter((x) => x.status === st); return { st, n: l.length, v: sum(l, (x) => x.total) }; }).filter((x) => x.n);

  // revenue by day (by month when the period is long)
  const days = daysBetween(P.start, P.end) + 1;
  const buckets = days > 62
    ? P.months.map((m) => ({ label: MONTHS[parse(m)[1] - 1], title: monthLabel(m), start: m + '-01', end: monthEnd(m) }))
    : Array.from({ length: days }, (_, i) => { const d = addDays(P.start, i); return { label: d === P.start || parse(d)[2] === 1 ? dayLabel(d) : String(parse(d)[2]), title: dayLabel(d), start: d, end: d }; });
  const bars = buckets.map((b) => {
    const l = all.filter((x) => inRange(x.date, b.start, b.end));
    const rows = Object.entries(groupBy(l, (x) => x.agent)).map(([name, ol]) => {
      const ok = ol.filter((x) => x.status !== 'Rejected'), rej = ol.filter((x) => x.status === 'Rejected');
      const bits = [ok.length + ' order' + (ok.length === 1 ? '' : 's')];
      ['Sales Order', 'Waiting Release'].forEach((st) => { const n = ok.filter((x) => x.status === st).length; if (n && n !== ok.length) bits.push(n + ' ' + st); });
      if (rej.length) bits.push(rej.length + ' rejected (' + short(sum(rej, (x) => x.total)) + ')');
      return { name, value: sum(ok, (x) => x.total), sub: bits.join(' · ') };
    }).sort((x, y) => y.value - x.value);
    return { label: b.label, title: b.title, n: l.length, breakdown: { title: 'By agent', rows }, values: Object.fromEntries(['Sales Order', 'Waiting Release', 'Rejected'].map((st) => [st, sum(l.filter((x) => x.status === st), (x) => x.total)])) };
  });
  const best = bars.reduce((b, x) => (sum(Object.values(x.values), Number) > sum(Object.values(b?.values || {}), Number) ? x : b), null);
  const bestTotal = best ? sum(Object.values(best.values), Number) : 0;

  const agents = Object.entries(groupBy(S, (x) => x.agent)).map(([a, l]) => ({ a, n: l.length, v: sum(l, (x) => x.total) })).sort((x, y) => y.v - x.v);
  const sTotal = sum(S, (x) => x.total);
  const latest = all.slice().sort((a, b) => (b.date + b.no).localeCompare(a.date + a.no)).slice(0, 10);

  return (
    <>
      <div className="card pad kpis">
        <div className="kpi big"><small>Revenue</small><b>{peso(rev)}</b><Delta cur={rev} prev={pRev} label={'vs ' + cmp + (pRev ? ' (' + peso(pRev) + ')' : '')} /></div>
        <div className="kpi"><small>Orders</small><b>{all.length}</b><Delta cur={all.length} prev={pAll.length} label={pAll.length ? 'from ' + pAll.length : ''} /></div>
        <div className="kpi"><small>Average order</small><b>{peso(avg)}</b><Delta cur={avg} prev={pAvg} label={pAvg ? 'from ' + peso(pAvg) : ''} /></div>
      </div>

      {rev > 0 && (
        <div className="card pad status-split">
          <div className="split-bar">{byStatus.map((x) => <i key={x.st} style={{ width: (x.v / rev) * 100 + '%', background: STATUS_COLOR[x.st] }} />)}</div>
          <div className="legend">{byStatus.map((x) => (
            <span key={x.st}><i style={{ background: STATUS_COLOR[x.st] }} />{x.st} <b>{peso(x.v)}</b> from {x.n} order{x.n === 1 ? '' : 's'}, {Math.round((x.v / rev) * 100)}% of revenue</span>
          ))}</div>
        </div>
      )}

      <div className="card pad">
        <SectionTitle right={best && bestTotal > 0 && <span className="muted small">Highest: {best.title}, {peso(bestTotal)} from {best.n} order{best.n === 1 ? '' : 's'}</span>}>Revenue by {days > 62 ? 'month' : 'day'}</SectionTitle>
        <BarChart bars={bars} series={['Sales Order', 'Waiting Release', 'Rejected'].map((k) => ({ key: k, name: k, color: STATUS_COLOR[k] }))} />
      </div>

      <div className="two-col">
        <div>
          <SectionTitle>Top agents</SectionTitle>
          <div className="card table-wrap">
            <table>
              <thead><tr><th>Agent</th><th className="num">Orders</th><th className="num">Revenue</th><th className="num">Share</th><th /></tr></thead>
              <tbody>
                {agents.map((x) => (
                  <tr key={x.a}><td>{x.a}</td><td className="num">{x.n}</td><td className="num">{peso(x.v)}</td><td className="num">{sTotal ? Math.round((x.v / sTotal) * 100) : 0}%</td><td className="bar-cell"><ShareBar value={agents[0].v ? (x.v / agents[0].v) * 100 : 0} /></td></tr>
                ))}
                {!agents.length && <tr><td colSpan={5} className="empty">No sales in this period.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
        <div>
          <SectionTitle>Latest orders</SectionTitle>
          <div className="card table-wrap">
            <table>
              <thead><tr><th>Customer</th><th>Date</th><th>Status</th><th>Agent</th><th className="num">Revenue</th></tr></thead>
              <tbody>
                {latest.map((x) => (
                  <tr key={x.no}><td title={x.no}>{x.customer}</td><td>{dayLabel(x.date)}</td><td><span className="dot" style={{ background: STATUS_COLOR[x.status] }} />{x.status}</td><td>{x.agent}</td><td className="num">{peso(x.total)}</td></tr>
                ))}
                {!latest.length && <tr><td colSpan={5} className="empty">No orders in this period.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <SectionTitle>Rejected orders</SectionTitle>
      <div className="card table-wrap">
        {R.length ? (
          <table>
            <thead><tr><th>Order</th><th>Date</th><th>Customer</th><th>Agent</th><th className="num">Total</th></tr></thead>
            <tbody>{R.map((x) => <tr key={x.no}><td>{x.no}</td><td>{dayLabel(x.date)}</td><td>{x.customer}</td><td>{x.agent}</td><td className="num">{peso(x.total)}</td></tr>)}</tbody>
          </table>
        ) : <div className="empty">No rejected quotations in this period.</div>}
      </div>
    </>
  );
}

/* ---------------- Teams ---------------- */
function Teams({ data, P }) {
  const S = data.sales.filter((s) => inRange(s.date, P.start, P.end));
  const pS = data.sales.filter((s) => inRange(s.date, P.cStart, P.cEnd));
  const pBy = groupBy(pS, (x) => x.team);
  const rows = Object.entries(groupBy(S, (x) => x.team)).map(([t, l]) => ({ t, n: l.length, v: sum(l, (x) => x.total), p: sum(pBy[t] || [], (x) => x.total), agents: new Set(l.map((x) => x.agent)).size })).sort((a, b) => b.v - a.v);
  const tot = sum(rows, (r) => r.v), totP = sum(pS, (x) => x.total);
  return (
    <>
      <SectionTitle>Revenue by sales team</SectionTitle>
      <div className="card table-wrap">
        <table>
          <thead><tr><th>Sales team</th><th className="num">Agents</th><th className="num">Orders</th><th className="num">Revenue</th><th className="num">Share</th><th className="num">vs {rangeLabel(P.cStart, P.cEnd)}</th></tr></thead>
          <tbody>
            {rows.map((r) => <tr key={r.t}><td>{r.t}</td><td className="num">{r.agents}</td><td className="num">{r.n}</td><td className="num">{peso(r.v)}</td><td className="num">{tot ? Math.round((r.v / tot) * 100) : 0}%</td><td className="num"><Delta cur={r.v} prev={r.p} /></td></tr>)}
            {!rows.length && <tr><td colSpan={6} className="empty">No sales in this period.</td></tr>}
            {rows.length > 0 && <tr className="total-row"><td>Grand total (Telesales)</td><td className="num">{new Set(S.map((x) => x.agent)).size}</td><td className="num">{S.length}</td><td className="num">{peso(tot)}</td><td className="num">100%</td><td className="num"><Delta cur={tot} prev={totP} /></td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

/* ---------------- Targets ---------------- */
function Targets({ data, P, go, isAdmin }) {
  if (data.agent) return <div className="card pad empty-targets">Targets are set for the whole sales team, not per agent. Switch <b>View</b> to <b>Whole team</b> to see sales against target.</div>;
  const months = P.months;
  const T = data.targets.filter((t) => months.includes(t.month));
  const S = data.sales.filter((s) => inRange(s.date, P.start, P.end));
  const byTeamT = groupBy(T, (t) => t.team), byTeamS = groupBy(S, (x) => x.team);
  const teams = [...new Set([...Object.keys(byTeamT), ...Object.keys(byTeamS)])];
  const rows = teams.map((t) => ({ t, target: sum(byTeamT[t] || [], (x) => x.target), sales: sum(byTeamS[t] || [], (x) => x.total) })).sort((a, b) => b.target - a.target || b.sales - a.sales);
  const target = sum(rows, (r) => r.target), sales = sum(rows, (r) => r.sales);
  const [, , endDay] = parse(P.end); const [ey, em] = parse(P.end);
  const pct = (a, b) => (b ? ((a / b) * 100).toFixed(1) + '%' : '—');
  return (
    <>
      <div className="card pad kpis four">
        <div className="kpi"><small>Target</small><b>{peso(target)}</b></div>
        <div className="kpi"><small>Sales so far</small><b>{peso(sales)}</b></div>
        <div className="kpi"><small>Of target</small><b>{pct(sales, target)}</b></div>
        <div className="kpi"><small>Still to go</small><b>{peso(Math.max(0, target - sales))}</b></div>
      </div>
      <SectionTitle>Sales against target, {months.length === 1 ? monthLabel(months[0]) : monthLabel(months[0]) + ' – ' + monthLabel(months[months.length - 1])}</SectionTitle>
      <p className="muted small">Targets are monthly; choosing several months adds their targets together. Sales are counted from {rangeLabel(P.start, P.end)}{months.length === 1 ? ', day ' + endDay + ' of ' + dim(ey, em) : ''}.</p>
      {!T.length && (
        <div className="card pad empty-targets">No targets set for {months.map(monthLabel).join(', ')} yet.{isAdmin ? <button className="btn-ghost" onClick={() => go('Targets')}>Add targets</button> : ' Your admin can add them.'}</div>
      )}
      <div className="card table-wrap">
        <table>
          <thead><tr><th>Sales team</th><th className="num">Target</th><th className="num">Sales</th><th className="num">Of target</th><th /><th className="num">Still to go</th></tr></thead>
          <tbody>
            {rows.map((r) => <tr key={r.t}><td>{r.t}</td><td className="num">{r.target ? peso(r.target) : '—'}</td><td className="num">{peso(r.sales)}</td><td className="num">{pct(r.sales, r.target)}</td><td className="bar-cell"><ShareBar value={r.target ? (r.sales / r.target) * 100 : 0} /></td><td className="num">{r.target ? peso(Math.max(0, r.target - r.sales)) : '—'}</td></tr>)}
            {rows.length > 0 && <tr className="total-row"><td>Grand total (Telesales)</td><td className="num">{peso(target)}</td><td className="num">{peso(sales)}</td><td className="num">{pct(sales, target)}</td><td className="bar-cell"><ShareBar value={target ? (sales / target) * 100 : 0} color="#fff" /></td><td className="num">{peso(Math.max(0, target - sales))}</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

/* ---------------- Agents ---------------- */
function Agents({ data, P, isAdmin, monthOpts }) {
  const S = data.sales.filter((s) => inRange(s.date, P.start, P.end));
  const pBy = groupBy(data.sales.filter((s) => inRange(s.date, P.cStart, P.cEnd)), (x) => x.agent);
  const tot = sum(S, (x) => x.total);
  const rows = Object.entries(groupBy(S, (x) => x.agent)).map(([a, l]) => {
    const teams = groupBy(l, (x) => x.team);
    const team = Object.entries(teams).sort((x, y) => sum(y[1], (o) => o.total) - sum(x[1], (o) => o.total))[0][0];
    return { a, team, n: l.length, v: sum(l, (x) => x.total), p: sum(pBy[a] || [], (x) => x.total) };
  }).sort((x, y) => y.v - x.v);

  const last = monthOpts[monthOpts.length - 1];
  const [mFrom, setMFrom] = useState(monthOpts[Math.max(0, monthOpts.length - 3)]);
  const [mTo, setMTo] = useState(last);
  const ms = monthsBetween(mFrom, mTo < mFrom ? mFrom : mTo);
  const byMonth = ms.map((m) => { const l = data.sales.filter((s) => ymOf(s.date) === m); const g = groupBy(l, (x) => x.agent); const ranked = Object.entries(g).map(([a, o]) => [a, sum(o, (x) => x.total)]).sort((x, y) => y[1] - x[1]); return { m, ranked, map: Object.fromEntries(ranked.map(([a, v], i) => [a, { v, rank: i + 1 }])) }; });
  const names = [...new Set(byMonth.flatMap((b) => b.ranked.map(([a]) => a)))].sort((a, b) => sum(byMonth, (m) => m.map[b]?.v || 0) - sum(byMonth, (m) => m.map[a]?.v || 0));

  return (
    <>
      <SectionTitle>Revenue by agent</SectionTitle>
      <p className="muted small">An agent is the Salesperson on the Odoo order.</p>
      <div className="card table-wrap">
        <table>
          <thead><tr><th /><th>Agent</th><th>Sales team</th><th className="num">Orders</th><th className="num">Revenue</th><th className="num">Average order</th><th className="num">Share</th><th className="num">vs {rangeLabel(P.cStart, P.cEnd)}</th></tr></thead>
          <tbody>
            {rows.map((r, i) => <tr key={r.a}><td className="muted">{i + 1}</td><td>{r.a}</td><td>{r.team}</td><td className="num">{r.n}</td><td className="num">{peso(r.v)}</td><td className="num">{peso(r.v / r.n)}</td><td className="num">{tot ? Math.round((r.v / tot) * 100) : 0}%</td><td className="num"><Delta cur={r.v} prev={r.p} /></td></tr>)}
            {!rows.length && <tr><td colSpan={8} className="empty">No sales in this period.</td></tr>}
          </tbody>
        </table>
      </div>

      <SectionTitle>Agent ranking by month</SectionTitle>
      <div className="report-bar">
        <label>Months <select value={mFrom} onChange={(e) => setMFrom(e.target.value)}>{monthOpts.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select></label>
        <label>to <select value={mTo < mFrom ? mFrom : mTo} onChange={(e) => setMTo(e.target.value)}>{monthOpts.filter((m) => m >= mFrom).map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select></label>
      </div>
      <div className="card table-wrap">
        <table>
          <thead><tr><th>Agent</th>{ms.map((m) => <th key={m} className="num">{monthLabel(m)}</th>)}<th className="num">Total</th></tr></thead>
          <tbody>
            {names.map((a) => (
              <tr key={a}><td>{a}</td>
                {byMonth.map((b) => <td key={b.m} className="num">{b.map[a] ? <>{peso(b.map[a].v)} <span className="rank">#{b.map[a].rank}</span></> : <span className="muted">—</span>}</td>)}
                <td className="num"><b>{peso(sum(byMonth, (b) => b.map[a]?.v || 0))}</b></td></tr>
            ))}
            {!names.length && <tr><td colSpan={ms.length + 2} className="empty">No sales in these months.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

/* ---------------- Products ---------------- */
const productGroup = (cat) => (/^machine/i.test(cat) ? 'Karofi units' : /^filter/i.test(cat) ? 'Karofi filters' : /spare/i.test(cat) ? 'Spare parts' : 'Other');
function Products({ data, P }) {
  const L = data.lines.filter((l) => inRange(l.date, P.start, P.end));
  if (!data.lines.length) return <div className="card pad empty">Product details come from Odoo. Click <b>Send to Telesales Portal</b> on Odoo to load them.</div>;
  const tot = sum(L, (l) => l.revenue);
  const cats = Object.entries(groupBy(L, (l) => l.category)).map(([c, l]) => ({ c, q: sum(l, (x) => x.qty), v: sum(l, (x) => x.revenue) })).sort((a, b) => b.v - a.v);
  const prods = Object.entries(groupBy(L, (l) => l.product)).map(([p, l]) => ({ p, c: l[0].category, q: sum(l, (x) => x.qty), v: sum(l, (x) => x.revenue) }));
  const groups = ['Karofi units', 'Karofi filters', 'Spare parts', 'Other'].map((g) => { const list = prods.filter((x) => productGroup(x.c) === g).sort((a, b) => b.v - a.v); return { g, list, q: sum(list, (x) => x.q), v: sum(list, (x) => x.v) }; }).filter((g) => g.list.length);
  return (
    <>
      <SectionTitle>Revenue by category</SectionTitle>
      <p className="muted small">{prods.length} products sold, {peso(tot)} in all. Each product line is counted after its discount, VAT included.</p>
      <div className="card table-wrap">
        <table>
          <thead><tr><th>Category</th><th className="num">Quantity</th><th className="num">Revenue</th><th className="num">Share</th><th /></tr></thead>
          <tbody>
            {cats.map((x) => <tr key={x.c}><td>{x.c}</td><td className="num">{qty(x.q)}</td><td className="num">{peso(x.v)}</td><td className="num">{tot ? Math.round((x.v / tot) * 100) : 0}%</td><td className="bar-cell"><ShareBar value={cats[0].v ? (x.v / cats[0].v) * 100 : 0} /></td></tr>)}
            {!cats.length && <tr><td colSpan={5} className="empty">No products sold in this period.</td></tr>}
          </tbody>
        </table>
      </div>
      <SectionTitle>Revenue by product</SectionTitle>
      <div className="card table-wrap">
        <table>
          <thead><tr><th /><th>Product</th><th>Category</th><th className="num">Quantity</th><th className="num">Revenue</th><th className="num">Share</th><th /></tr></thead>
          <tbody>
            {groups.map((g) => [
              <tr key={g.g} className="group-row"><td /><td>{g.g} ({g.list.length} product{g.list.length === 1 ? '' : 's'})</td><td /><td className="num">{qty(g.q)}</td><td className="num">{peso(g.v)}</td><td className="num">{tot ? Math.round((g.v / tot) * 100) : 0}%</td><td /></tr>,
              ...g.list.map((x, i) => <tr key={g.g + x.p}><td className="muted">{i + 1}</td><td className="wrap-name">{x.p}</td><td>{x.c}</td><td className="num">{qty(x.q)}</td><td className="num">{peso(x.v)}</td><td className="num">{tot ? Math.round((x.v / tot) * 100) : 0}%</td><td className="bar-cell"><ShareBar value={g.list[0].v ? (x.v / g.list[0].v) * 100 : 0} /></td></tr>),
            ])}
          </tbody>
        </table>
      </div>
    </>
  );
}

/* ---------------- Trends ---------------- */
function Trends({ data, today, monthOpts }) {
  const [mFrom, setMFrom] = useState(monthOpts[Math.max(0, monthOpts.length - 3)]);
  const [mTo, setMTo] = useState(monthOpts[monthOpts.length - 1]);
  const [mode, setMode] = useState('week');
  const [measure, setMeasure] = useState('sales');
  const [by, setBy] = useState('agents');
  const ms = monthsBetween(mFrom, mTo < mFrom ? mFrom : mTo);
  const buckets = (mode === 'week' ? ms.flatMap(weeksOfMonth) : ms.map((m) => ({ label: monthLabel(m), start: m + '-01', end: monthEnd(m) })))
    .filter((b) => b.start <= today); // no future weeks/months
  const units = measure === 'units';
  if (units && !data.lines.length) return <div className="card pad empty">Units come from Odoo product lines. Click <b>Send to Telesales Portal</b> on Odoo to load them.</div>;

  // items carry: date, value, and the grouping key
  const items = by === 'products' || units
    ? data.lines.map((l) => ({ date: l.date, v: units ? l.qty : l.revenue, key: by === 'teams' ? l.team : by === 'agents' ? l.agent : l.category }))
    : data.sales.map((s) => ({ date: s.date, v: s.total, key: by === 'teams' ? s.team : s.agent }));
  const fmt = units ? (v) => qty(v).toLocaleString() : peso;
  const val = (list, b, end) => sum(list.filter((x) => inRange(x.date, b.start, end || b.end)), (x) => x.v);

  const byTitle = { teams: 'By sales team', agents: 'By agent', products: 'By product category' }[by];
  const bars = buckets.map((b) => {
    const inB = items.filter((x) => inRange(x.date, b.start, b.end));
    const rows = Object.entries(groupBy(inB, (x) => x.key)).map(([name, l]) => ({ name, value: sum(l, (x) => x.v), sub: !units && by !== 'products' ? l.length + ' order' + (l.length === 1 ? '' : 's') : '' }))
      .filter((r) => r.value).sort((x, y) => y.value - x.value);
    return { label: b.label, title: rangeLabel(b.start, b.end), faded: b.start <= today && b.end > today, values: { t: val(items, b) }, breakdown: { title: byTitle, rows } };
  });
  const keys = Object.entries(groupBy(items.filter((x) => x.date >= buckets[0]?.start && x.date <= buckets[buckets.length - 1]?.end), (x) => x.key))
    .map(([k, l]) => ({ k, total: sum(l, (x) => x.v), cells: buckets.map((b) => val(l, b)) })).sort((a, b) => b.total - a.total);

  // the running bucket is compared with the same number of days of the bucket before
  const ri = buckets.findIndex((b) => today >= b.start && today <= b.end);
  let note = null;
  if (ri > 0) {
    const b = buckets[ri], pb = buckets[ri - 1];
    const n = daysBetween(b.start, today);
    const cur = val(items, b, today), prev = val(items, pb, addDays(pb.start, n) > pb.end ? pb.end : addDays(pb.start, n));
    note = <span className="muted small">{rangeLabel(b.start, today)} so far: <b>{fmt(cur)}</b>, <Delta cur={cur} prev={prev} /> on the same days of the {mode === 'week' ? 'week' : 'month'} before</span>;
  }
  const label = { teams: 'sales team', agents: 'agent', products: 'product category' }[by];

  return (
    <>
      <SectionTitle>{mode === 'week' ? 'Week on week' : 'Month on month'}, {units ? 'units' : 'sales'} by {label}</SectionTitle>
      {mode === 'week' && <p className="muted small">Each month has its own weeks: W1 starts on the 1st, weeks run Monday to Sunday and stop at the month end, and a 1–2 day stub joins the week next to it. The latest week is still running, so it is compared with the same days of the week before.</p>}
      <div className="report-bar">
        <label>Months <select value={mFrom} onChange={(e) => setMFrom(e.target.value)}>{monthOpts.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select></label>
        <label>to <select value={mTo < mFrom ? mFrom : mTo} onChange={(e) => setMTo(e.target.value)}>{monthOpts.filter((m) => m >= mFrom).map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select></label>
        <div className="seg">{[['week', 'Week on week'], ['month', 'Month on month']].map(([k, l]) => <button key={k} className={mode === k ? 'on' : ''} onClick={() => setMode(k)}>{l}</button>)}</div>
        <div className="seg">{[['sales', 'Sales'], ['units', 'Units']].map(([k, l]) => <button key={k} className={measure === k ? 'on' : ''} onClick={() => setMeasure(k)}>{l}</button>)}</div>
        <div className="seg">{[['agents', 'Agents'], ['teams', 'Sales teams'], ['products', 'Products']].map(([k, l]) => <button key={k} className={by === k ? 'on' : ''} onClick={() => setBy(k)}>{l}</button>)}</div>
      </div>
      <div className="card pad">
        <SectionTitle right={note}>Total {units ? 'units' : 'sales'} by {mode === 'week' ? 'week' : 'month'}</SectionTitle>
        <BarChart bars={bars} series={[{ key: 't', name: 'Total', color: 'var(--red)' }]} fmt={units ? (v) => String(Math.round(v)) : short} rowFmt={units ? (v) => qty(v).toLocaleString() + ' units' : peso} />
      </div>
      <div className="card table-wrap">
        <table className="trend-table">
          <thead><tr><th>{label[0].toUpperCase() + label.slice(1)}</th>{buckets.map((b) => <th key={b.label} className="num" title={rangeLabel(b.start, b.end)}>{b.label}</th>)}<th className="num">Total</th></tr></thead>
          <tbody>
            {keys.map((r) => (
              <tr key={r.k}><td>{r.k}</td>{r.cells.map((c, i) => {
                const p = i > 0 ? r.cells[i - 1] : 0; const up = i > 0 && p && c > p, down = i > 0 && p && c < p;
                return <td key={i} className={'num' + (up ? ' up' : down ? ' down' : '')}>{c ? fmt(c) : <span className="muted">—</span>}</td>;
              })}<td className="num"><b>{fmt(r.total)}</b></td></tr>
            ))}
            {keys.length > 0 && <tr className="total-row"><td>Total</td>{buckets.map((b, i) => <td key={i} className="num">{fmt(val(items, b))}</td>)}<td className="num">{fmt(sum(keys, (r) => r.total))}</td></tr>}
            {!keys.length && <tr><td colSpan={buckets.length + 2} className="empty">No data in these months.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

/* ---------------- Weekly Scorecard: Revenue, Units, Calls vs weekly targets per agent ---------------- */
// Revenue = Waiting Release + Sales Order totals; Units = number of those orders; Calls = outbound calls in Pancake.
const scoreColor = (actual, target) => {
  if (!target) return undefined;
  const r = actual / target;
  return r >= 1 ? 'rgba(63, 191, 110, .55)' : r >= 0.75 ? 'rgba(160, 200, 80, .45)' : r >= 0.5 ? 'rgba(230, 190, 60, .45)' : r >= 0.25 ? 'rgba(240, 140, 60, .45)' : 'rgba(229, 72, 77, .5)';
};

function ScoreTable({ title, sub, rows, fmt, total, camp }) {
  return (
    <div className="card table-wrap score">
      <table>
        <thead>
          <tr><th rowSpan={2} className="score-name">Salesperson</th>{camp && <th rowSpan={2} className="score-name">Campaign</th>}<th colSpan={3} className="score-title">{title}</th></tr>
          <tr><th className="num">Target</th><th className="num">Actual</th><th className="num">Variance</th></tr>
          <tr className="score-sub"><th colSpan={camp ? 2 : 1} /><th colSpan={3}>{sub}</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.agent}><td>{r.agent}</td>{camp && <td className="muted">{r.campaign}</td>}<td className="num">{r.t ? fmt(r.t) : '—'}</td>
              <td className="num score-actual" style={{ background: scoreColor(r.a, r.t) }}>{r.a ? fmt(r.a) : ''}</td>
              <td className={'num ' + (r.a - r.t < 0 ? 'neg' : 'pos')}>{r.t || r.a ? (r.a - r.t < 0 ? '- ' : '') + fmt(Math.abs(r.a - r.t)) : ''}</td></tr>
          ))}
          {!rows.length && <tr><td colSpan={camp ? 5 : 4} className="empty">No agents yet.</td></tr>}
          {rows.length > 0 && (
            <tr className="total-row"><td colSpan={camp ? 2 : 1}>Grand Total</td><td className="num">{fmt(total.t)}</td><td className="num">{fmt(total.a)}</td><td className="num">{(total.a - total.t < 0 ? '- ' : '') + fmt(Math.abs(total.a - total.t))}</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

// Same person under two spellings, e.g. "Vanessa Mareon Mejica" (Odoo) and "Vanessa Mejica" (targets)
const samePerson = (a, b) => {
  const w = (n) => String(n || '').toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
  const x = w(a), y = w(b);
  if (!x.length || !y.length) return false;
  if (x.join(' ') === y.join(' ')) return true;
  const [s1, l1] = x.length <= y.length ? [x, y] : [y, x];
  if (s1.length >= 2 && s1.every((t) => l1.includes(t))) return true;
  return x[x.length - 1] === y[y.length - 1] && x[0].slice(0, 3) === y[0].slice(0, 3);
};

function Scorecard({ data, today, monthOpts, isAdmin, go }) {
  const [month, setMonth] = useState(ymOf(today));
  const weeks = weeksOfMonth(month);
  const curIdx = weeks.findIndex((w) => today >= w.start && today <= w.end);
  const [wk, setWk] = useState(curIdx >= 0 ? String(curIdx) : 'all');
  const w = wk === 'all' || !weeks[+wk] ? null : weeks[+wk];
  const start = w ? w.start : month + '-01', end = w ? w.end : monthEnd(month);
  const wIdx = w ? +wk : -1;
  // working days (Mon-Sat) in the period, for the calls target
  let workDays = 0;
  for (let d = start; d <= end; d = addDays(d, 1)) { const [yy, mm, dd] = parse(d); if (new Date(Date.UTC(yy, mm - 1, dd)).getUTCDay() !== 0) workDays++; }
  const label = w ? 'Week ' + (+wk + 1) + ' (' + rangeLabel(w.start, w.end).replace(/ \d{4}$/, '') + ')' : monthLabel(month);

  const T = data.agentTargets.filter((t) => t.month === month);
  // put sales and calls under the agent's name in Agent Targets when it is the same person
  const canon = {};
  const nameOf = (n) => {
    if (!(n in canon)) canon[n] = T.some((t) => t.agent === n) ? n : (T.find((t) => samePerson(t.agent, n)) || { agent: n }).agent;
    return canon[n];
  };
  const S = data.sales.filter((s) => inRange(s.date, start, end)).map((s) => ({ ...s, agent: nameOf(s.agent) }));
  const C = data.calls.filter((c) => inRange(c.date, start, end)).map((c) => ({ ...c, agent: nameOf(c.agent) }));
  const tBy = Object.fromEntries(T.map((t) => [t.agent, t]));
  const sBy = groupBy(S, (x) => x.agent), cBy = groupBy(C, (x) => x.agent);
  const agents = [...new Set([...T.map((t) => t.agent), ...Object.keys(sBy), ...Object.keys(cBy)])]
    .sort((a, b) => (tBy[b] ? 1 : 0) - (tBy[a] ? 1 : 0) || sum(sBy[b] || [], (x) => x.total) - sum(sBy[a] || [], (x) => x.total));
  // Targets for the chosen week or the whole month
  const target = (t, key) => {
    if (!t) return 0;
    if (key === 'calls') return t.perDay * workDays;
    const wRev = wIdx < 0 ? t.rev : t.weeks[wIdx] || 0;
    if (key === 'rev') return wRev;
    if (wIdx < 0) return t.units;
    return t.rev ? Math.round((t.units * wRev) / t.rev) : 0; // units follow the week's share of revenue
  };
  const build = (key, actual) => {
    const rows = agents.map((a) => ({ agent: a, campaign: tBy[a] ? tBy[a].campaign : '', t: target(tBy[a], key), a: actual(a) }));
    return { rows, total: { t: sum(rows, (r) => r.t), a: sum(rows, (r) => r.a) } };
  };
  const rev = build('rev', (a) => sum(sBy[a] || [], (x) => x.total));
  const units = build('units', (a) => (sBy[a] || []).length);
  const calls = build('calls', (a) => sum(cBy[a] || [], (x) => x.outbound));
  const aspRows = agents.map((a, i) => ({ agent: a, campaign: rev.rows[i].campaign, t: units.rows[i].t ? rev.rows[i].t / units.rows[i].t : 0, a: units.rows[i].a ? rev.rows[i].a / units.rows[i].a : 0 }));
  const asp = { rows: aspRows, total: { t: units.total.t ? rev.total.t / units.total.t : 0, a: units.total.a ? rev.total.a / units.total.a : 0 } };
  const pesoC = (v) => '₱' + Math.round(num(v)).toLocaleString('en-PH');
  const int = (v) => Math.round(num(v)).toLocaleString();

  return (
    <>
      <div className="report-bar">
        <label>Month <select value={month} onChange={(e) => { setMonth(e.target.value); setWk('all'); }}>{monthOpts.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select></label>
        <div className="seg">
          {weeks.map((x, i) => <button key={i} className={wk === String(i) ? 'on' : ''} onClick={() => setWk(String(i))} title={rangeLabel(x.start, x.end)}>W{i + 1}</button>)}
          <button className={wk === 'all' ? 'on' : ''} onClick={() => setWk('all')}>Whole month</button>
        </div>
      </div>
      <p className="muted small">Targets come from the Agent Targets page. Revenue counts Waiting Release + Sales Order orders (units and filters) by the day they were created. Units is the number of those orders; a week's units target follows that week's share of the monthly revenue. Calls are outbound calls in Pancake, with a target of {tBy[agents[0]] ? tBy[agents[0]].perDay : 50} a day for {workDays} working days (Mon–Sat){w ? '' : ' this month'}. ASP = revenue ÷ units.</p>
      {!T.length && (
        <div className="card pad empty-targets">No weekly targets for {monthLabel(month)} yet.{isAdmin ? <button className="btn-ghost" onClick={() => go('AgentTargets')}>Add agent targets</button> : ' Your admin can add them.'}</div>
      )}
      {!data.calls.length && <div className="card pad empty-targets">No calls loaded yet. {isAdmin ? 'Use the Send Pancake calls button on the Calls tab.' : 'Your admin can load them from Pancake.'}</div>}
      <div className="score-grid">
        <ScoreTable title="REVENUE" sub={label} rows={rev.rows} total={rev.total} fmt={pesoC} camp />
        <ScoreTable title="UNITS" sub={label} rows={units.rows} total={units.total} fmt={int} />
        <ScoreTable title="CALLS" sub={label} rows={calls.rows} total={calls.total} fmt={int} />
        <ScoreTable title="ASP (AVERAGE SALE PER UNIT)" sub={label} rows={asp.rows} total={asp.total} fmt={pesoC} />
      </div>
    </>
  );
}

/* ---------------- Calls: Today, Yesterday, This week, Last week, This month, Last month ---------------- */
const pancakeBookmark = () => {
  const src = new URL('pancake-send.js', window.location.href.split('#')[0]).href;
  return "javascript:(()=>{const s=document.createElement('script');s.src='" + src + "?'+Date.now();document.body.appendChild(s)})()";
};
function Calls({ data, today, isAdmin, schema }) {
  const [y, m, d] = parse(today);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const weekStart = addDays(today, -((dow + 6) % 7)); // Monday
  const cur = ymOf(today), last = shiftMonth(cur, -1);
  const periods = [
    ['Today', today, today], ['Yesterday', addDays(today, -1), addDays(today, -1)],
    ['This week', weekStart, today], ['Last week', addDays(weekStart, -7), addDays(weekStart, -1)],
    ['This month', cur + '-01', today], ['Last month', last + '-01', monthEnd(last)],
  ];
  const by = groupBy(data.calls, (c) => c.agent);
  const agents = Object.keys(by).sort((a, b) => sum(by[b].filter((c) => inRange(c.date, cur + '-01', today)), (c) => c.outbound) - sum(by[a].filter((c) => inRange(c.date, cur + '-01', today)), (c) => c.outbound));
  const cell = (list, [, a, b]) => { const l = list.filter((c) => inRange(c.date, a, b)); return { o: sum(l, (c) => c.outbound), ans: sum(l, (c) => c.answered), t: sum(l, (c) => c.talk) }; };
  const bmRef = (el) => { if (el) el.setAttribute('href', pancakeBookmark()); };
  return (
    <>
      <SectionTitle>Calls per agent</SectionTitle>
      <p className="muted small">Outbound calls from the Pancake call center, with answered calls and talk time below. Weeks run Monday to Sunday. Calls updated: <b>{schema.odoo?.callsLastSync || 'never'}</b></p>
      <div className="card table-wrap">
        <table className="calls-table">
          <thead><tr><th>Agent</th>{periods.map(([l, a, b]) => <th key={l} className="num" title={rangeLabel(a, b)}>{l}<small>{rangeLabel(a, b).replace(/ \d{4}$/, '')}</small></th>)}</tr></thead>
          <tbody>
            {agents.map((ag) => (
              <tr key={ag}><td>{ag}</td>{periods.map((p) => { const c = cell(by[ag], p); return <td key={p[0]} className="num">{c.o ? <><b>{c.o.toLocaleString()}</b><small>{c.ans} answered · {c.t} min</small></> : <span className="muted">—</span>}</td>; })}</tr>
            ))}
            {agents.length > 0 && <tr className="total-row"><td>Total</td>{periods.map((p) => { const c = cell(data.calls, p); return <td key={p[0]} className="num"><b>{c.o.toLocaleString()}</b><small>{c.ans} answered</small></td>; })}</tr>}
            {!agents.length && <tr><td colSpan={7} className="empty">No calls loaded yet.</td></tr>}
          </tbody>
        </table>
      </div>
      {isAdmin && (
        <details className="howto" open={!data.calls.length}>
          <summary>Load calls from Pancake (one click)</summary>
          <ol>
            <li>Drag this button to your bookmarks bar: <a ref={bmRef} className="bookmarklet" onClick={(e) => { e.preventDefault(); alert('Drag this button to your bookmarks bar, then click it while you are on Pancake.'); }}>Send Pancake calls</a></li>
            <li>Open Pancake (pancake.ph) while logged in, then click <b>Send Pancake calls</b>. It reads each agent's calls per day for this month and the last 3 months.</li>
            <li>This portal opens; click <b>Save calls</b>. If an agent's name in Pancake is different, fill in their <b>Pancake Name</b> on the Agents page.</li>
          </ol>
        </details>
      )}
    </>
  );
}

export { weeksOfMonth, todayStr, addDays, parse, samePerson, peso, num, monthLabel, pad };
