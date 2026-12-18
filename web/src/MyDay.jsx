// My Day: each agent's home page. Their calls, sales and targets, today's news, and a to-do list
// that mixes automatic items (callbacks, quotations, new leads, call target) with their own tasks.
// Agents choose which automatic items show (Customize), add their own tasks, tick them off and delete them.
import { useEffect, useMemo, useState } from 'react';
import { SectionTitle, Icon, Loader, Spin } from './ui.jsx';
import { NewsBanner, NewsReader } from './News.jsx';
import { weeksOfMonth, todayStr, addDays, parse, samePerson, peso, num } from './Report.jsx';

export const AUTO = [
  ['callbacks', 'Callbacks due today', 'From your Callback Queue, including overdue ones'],
  ['filter', 'Filter Leads callbacks to schedule', 'Leads marked Callback in the FILTER LEADS sheet'],
  ['quotes', 'Quotations to follow up', 'Open Odoo quotations from the last 14 days'],
  ['fb', 'New Facebook leads', 'Leads assigned to you in Leads Center yesterday'],
  ['calls', 'Call target', 'How many calls are left to reach today\'s target'],
];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const nowHM = () => { const d = new Date(Date.now() + 8 * 3600e3); return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0'); };
const greet = () => { const h = new Date(Date.now() + 8 * 3600e3).getUTCHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
const shortDate = (d) => { const [, m, day] = parse(d); return MONTHS[m - 1] + ' ' + day; };
export const dueLabel = (due, today) => {
  if (!due) return '';
  const d = String(due).slice(0, 10), t = String(due).slice(11, 16);
  const day = d === today ? 'Today' : d === addDays(today, 1) ? 'Tomorrow' : d < today ? shortDate(d) + ' (overdue)' : shortDate(d);
  return day + (t ? ' ' + t : '');
};

function Stat({ label, value, of, pct, sub, color, loading }) {
  if (loading) {
    return (
      <div className="card md-stat is-loading" aria-busy="true">
        <small>{label}</small>
        <span className="sk-line big" />
        <span className="sk-line" />
      </div>
    );
  }
  return (
    <div className="card md-stat">
      <small>{label}</small>
      <b>{value}{of != null && <span> / {of}</span>}</b>
      {pct != null ? <div className="md-bar"><i style={{ width: Math.min(100, pct) + '%', background: color }} /></div> : null}
      {sub && <span className="muted small">{sub}</span>}
    </div>
  );
}

export default function MyDay({ schema, api, go }) {
  const { user } = schema;
  const isAdmin = user.role === 'admin';
  const today = todayStr();
  const [who, setWho] = useState(isAdmin ? '' : user.name);
  const [extra, setExtra] = useState(null);
  const [report, setReport] = useState(null);
  const [todos, setTodos] = useState([]);
  const [cbs, setCbs] = useState([]);
  const [prefs, setPrefs] = useState([]);
  const [quotes, setQuotes] = useState([]);
  const [news, setNews] = useState(null);
  const [ownLoaded, setOwnLoaded] = useState(false);
  const [openNews, setOpenNews] = useState(null);
  const [error, setError] = useState('');
  const [newTask, setNewTask] = useState('');
  const [newDue, setNewDue] = useState('');
  const [custom, setCustom] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadOwn = () => Promise.all([
    api('list', { table: 'Todos' }).then(setTodos),
    api('list', { table: 'Callbacks' }).then(setCbs),
    api('list', { table: 'Prefs' }).then(setPrefs),
  ]).catch((e) => setError(e.message)).finally(() => setOwnLoaded(true));
  useEffect(() => {
    loadOwn();
    api('reportData').then(setReport).catch(() => setReport({}));
    api('list', { table: 'Quotes' }).then(setQuotes).catch(() => {});
    api('publicNews').then(setNews).catch(() => setNews([]));
  }, []);
  useEffect(() => {
    setExtra(null);
    api('myDay', isAdmin ? { agent: who } : {}).then((x) => { setExtra(x); if (isAdmin && !who && x.agents && x.agents[0]) setWho(x.agents[0]); }).catch((e) => setError(e.message));
  }, [who]);

  const agent = who || (extra && extra.agent) || user.name;
  const isMine = (n) => n === agent || samePerson(n, agent);
  const mine = (rows) => rows.filter((r) => r.Agent === agent);

  // preferences: hidden automatic sections
  const hidePref = mine(prefs).find((p) => p.Key === 'myday.hide');
  const hidden = new Set(String(hidePref ? hidePref.Value : '').split(',').filter(Boolean));
  const toggleAuto = async (k) => {
    const next = new Set(hidden); next.has(k) ? next.delete(k) : next.add(k);
    const Value = [...next].join(',');
    setBusy(true);
    try {
      if (hidePref) await api('update', { table: 'Prefs', id: hidePref.ID, row: { Value } });
      else await api('create', { table: 'Prefs', row: { Key: 'myday.hide', Value, Agent: agent } });
      await api('list', { table: 'Prefs' }).then(setPrefs);
    } catch (e) { setError(e.message); }
    setBusy(false);
  };

  // stats from Odoo sales, Pancake calls and Agent Targets
  const stats = useMemo(() => {
    if (!report) return null;
    const month = today.slice(0, 7);
    const weeks = weeksOfMonth(month);
    const wi = Math.max(0, weeks.findIndex((w) => today >= w.start && today <= w.end));
    const w = weeks[wi];
    const sales = (report.Sales || []).filter((r) => r['Order Date'] >= w.start && r['Order Date'] <= today);
    const byAgent = {};
    sales.forEach((r) => { byAgent[r.Agent] = (byAgent[r.Agent] || 0) + num(r.Total); });
    const myRev = Object.entries(byAgent).filter(([a]) => isMine(a)).reduce((t, [, v]) => t + v, 0);
    const myUnits = sales.filter((r) => isMine(r.Agent)).length;
    const ranked = Object.entries(byAgent).sort((a, b) => b[1] - a[1]);
    const rank = ranked.findIndex(([a]) => isMine(a)) + 1;
    const t = (report.AgentTargets || []).find((x) => String(x.Month).slice(0, 7) === month && isMine(x.Agent));
    const wRev = t ? num(t['Week ' + (wi + 1)]) : 0;
    const mRev = t ? num(t['Monthly Revenue']) : 0;
    const wUnits = t && mRev ? Math.round((num(t['Monthly Units']) * wRev) / mRev) : 0;
    const perDay = t && t['Calls per Day'] !== '' && t['Calls per Day'] != null ? num(t['Calls per Day']) : 50;
    const calls = (report.Calls || []).filter((c) => isMine(c.Agent));
    const lastDay = calls.reduce((m, c) => (c.Date > m ? c.Date : m), '');
    const dayCalls = calls.filter((c) => c.Date === lastDay).reduce((s, c) => s + num(c.Outbound), 0);
    return { week: wi + 1, myRev, myUnits, rank, of: ranked.length, wRev, wUnits, perDay, lastDay, dayCalls,
      mySales: sales.filter((r) => isMine(r.Agent)).sort((a, b) => String(b['Order Date']).localeCompare(String(a['Order Date']))).slice(0, 6) };
  }, [report, agent]);

  // automatic to-do items
  const auto = [];
  if (!hidden.has('callbacks')) mine(cbs).filter((c) => c.Status !== 'Done' && String(c.Due).slice(0, 10) <= today)
    .sort((a, b) => String(a.Due).localeCompare(String(b.Due)))
    .forEach((c) => auto.push({ key: 'cb' + c.ID, tag: 'CALLBACK', title: 'Call back ' + c.Customer, sub: [c.Phone, dueLabel(c.Due, today), c.Note].filter(Boolean).join(' · '), late: String(c.Due) < today + ' ' + nowHM(), go: 'callbacks' }));
  if (!hidden.has('filter') && extra && extra.filterCallbacks.length) {
    const scheduled = new Set(mine(cbs).filter((c) => c.Source === 'Filter Leads').map((c) => String(c.Ref)));
    const n = extra.filterCallbacks.filter((f) => !scheduled.has(String(f.row))).length;
    if (n) auto.push({ key: 'filter', tag: 'FILTER LEADS', title: n + ' Filter Leads callback' + (n > 1 ? 's' : '') + ' with no time set', sub: 'Open the Callback Queue to schedule them', go: 'callbacks' });
  }
  if (!hidden.has('quotes')) {
    const followed = new Set(mine(cbs).filter((c) => c.Source === 'Odoo quotation').map((c) => String(c.Ref)));
    quotes.filter((q) => isMine(q.Agent) && q.Date >= addDays(today, -14) && !followed.has(String(q['Order No']))).slice(0, 5)
      .forEach((q) => auto.push({ key: 'q' + q.ID, tag: 'QUOTE', title: 'Follow up quotation ' + q['Order No'], sub: [q.Customer, q.Status + ' ' + shortDate(q.Date), peso(q.Total)].join(' · '), go: 'callbacks' }));
  }
  if (!hidden.has('fb') && extra && extra.fbYesterday) auto.push({ key: 'fb', tag: 'NEW LEADS', title: extra.fbYesterday + ' new Facebook lead' + (extra.fbYesterday > 1 ? 's' : '') + ' assigned yesterday', sub: 'From Leads Intake · ' + extra.fbWeek + ' this week', go: 'leadsintake' });
  if (!hidden.has('calls') && stats && stats.lastDay === today && stats.dayCalls < stats.perDay) auto.push({ key: 'calls', tag: 'CALLS', title: 'Make ' + (stats.perDay - stats.dayCalls) + ' more calls', sub: 'Daily target is ' + stats.perDay });

  const myTodos = mine(todos).sort((a, b) => (a.Done === 'yes') - (b.Done === 'yes') || String(a.Due || '9').localeCompare(String(b.Due || '9')));
  const addTask = async (e) => {
    e.preventDefault();
    if (!newTask.trim()) return;
    setBusy(true);
    try {
      await api('create', { table: 'Todos', row: { Title: newTask.trim(), Due: newDue ? newDue.replace('T', ' ') : '', Done: '', Agent: agent } });
      setNewTask(''); setNewDue('');
      await api('list', { table: 'Todos' }).then(setTodos);
    } catch (err) { setError(err.message); }
    setBusy(false);
  };
  const toggleTodo = async (t) => {
    setTodos((xs) => xs.map((x) => (x.ID === t.ID ? { ...x, Done: t.Done === 'yes' ? '' : 'yes' } : x)));
    try { await api('update', { table: 'Todos', id: t.ID, row: { Done: t.Done === 'yes' ? '' : 'yes' } }); } catch (err) { setError(err.message); }
  };
  const delTodo = async (t) => {
    setTodos((xs) => xs.filter((x) => x.ID !== t.ID));
    try { await api('remove', { table: 'Todos', id: t.ID }); } catch (err) { setError(err.message); loadOwn(); }
  };
  const clearDone = async () => {
    const done = myTodos.filter((t) => t.Done === 'yes');
    setTodos((xs) => xs.filter((x) => !done.some((d) => d.ID === x.ID)));
    for (const t of done) { try { await api('remove', { table: 'Todos', id: t.ID }); } catch (err) { setError(err.message); } }
  };

  const [y, m, d] = parse(today);
  const dow = DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  const left = auto.length + myTodos.filter((t) => t.Done !== 'yes').length;
  const latestNews = (news || []).slice().sort((a, b) => String(b.Date).localeCompare(String(a.Date))).slice(0, 2);

  return (
    <div className="myday">
      <div className="md-head">
        <div>
          <div className="md-date">{dow.toUpperCase()}, {MONTHS[m - 1].toUpperCase()} {d}</div>
          <SectionTitle size="xl">{agent === user.name ? greet() + ', ' + user.name.split(' ')[0] : 'My Day · ' + agent}</SectionTitle>
        </div>
        <div className="md-head-right">
          {isAdmin && extra && extra.agents && (
            <label className="md-who">View as
              <select value={who} onChange={(e) => setWho(e.target.value)}>{extra.agents.map((a) => <option key={a}>{a}</option>)}</select>
            </label>
          )}
          {stats && stats.wRev > 0 && <div className="md-pill">Week {stats.week} target: <b>{peso(stats.wRev)}</b></div>}
        </div>
      </div>
      {error && <div className="error">{error}</div>}

      <div className="md-stats">
        <Stat loading={!stats} label={stats && stats.lastDay && stats.lastDay !== today ? 'Calls on ' + shortDate(stats.lastDay) : 'Calls today'} value={stats ? stats.dayCalls : '–'} of={stats ? stats.perDay : null} pct={stats ? (stats.dayCalls / stats.perDay) * 100 : 0} color="var(--red)" sub={stats && !stats.lastDay ? 'Calls not loaded from Pancake yet' : null} />
        <Stat loading={!stats} label="Sales this week" value={stats ? peso(stats.myRev) : '–'} pct={stats && stats.wRev ? (stats.myRev / stats.wRev) * 100 : null} color="var(--aqua)" sub={stats && stats.wRev ? Math.round((stats.myRev / stats.wRev) * 100) + '% of ' + peso(stats.wRev) : 'No weekly target set'} />
        <Stat loading={!stats} label="Units this week" value={stats ? stats.myUnits : '–'} of={stats && stats.wUnits ? stats.wUnits : null} sub={stats && stats.wUnits ? (stats.myUnits >= stats.wUnits ? 'Target reached' : stats.wUnits - stats.myUnits + ' more to hit target') : null} />
        <Stat loading={!stats} label="Team rank this week" value={stats && stats.rank ? '#' + stats.rank : '–'} sub={stats && stats.rank ? 'of ' + stats.of + ' agents with sales' : 'No sales yet this week'} />
      </div>

      <div className="md-grid">
        <div className="card pad md-todo">
          <div className="md-todo-head">
            <h3>To do today</h3>
            <span className="muted small">{ownLoaded && extra ? left + ' left' : ''}</span>
            <button className="btn-ghost small" onClick={() => setCustom(!custom)}><Icon name="gear" size={16} />Customize</button>
          </div>
          {custom && (
            <div className="md-custom">
              <p className="muted small">Choose which automatic items show on your list. Your own tasks always show.</p>
              {AUTO.map(([k, l, s]) => (
                <label key={k} className="md-check"><input type="checkbox" checked={!hidden.has(k)} disabled={busy} onChange={() => toggleAuto(k)} /><span><b>{l}</b><small className="muted">{s}</small></span></label>
              ))}
            </div>
          )}
          <form className="md-add" onSubmit={addTask}>
            <input aria-label="New task" placeholder="Add a task, e.g. Send quotation to Mr. Cruz" value={newTask} onChange={(e) => setNewTask(e.target.value)} />
            <input aria-label="Due date and time (optional)" type="datetime-local" value={newDue} onChange={(e) => setNewDue(e.target.value)} />
            <button className="btn-red small" disabled={busy || !newTask.trim()}>{busy ? <Spin /> : <Icon name="plus" size={16} />}Add</button>
          </form>
          {!ownLoaded || !extra ? <Loader small label="Loading your tasks" /> : <ul className="md-list">
            {auto.map((a) => (
              <li key={a.key} className={'md-item auto' + (a.late ? ' late' : '')}>
                <span className="md-dot" aria-hidden="true" />
                <div className="md-text"><b>{a.title}</b><small>{a.sub}</small></div>
                <span className="md-tag">{a.tag}</span>
                {a.go && <button className="btn-ghost small" onClick={() => go(a.go)}>Open</button>}
              </li>
            ))}
            {myTodos.map((t) => (
              <li key={t.ID} className={'md-item' + (t.Done === 'yes' ? ' done' : '') + (t.Done !== 'yes' && t.Due && t.Due < today + ' ' + nowHM() ? ' late' : '')}>
                <button className="md-box" aria-label={(t.Done === 'yes' ? 'Mark not done: ' : 'Mark done: ') + t.Title} onClick={() => toggleTodo(t)}>{t.Done === 'yes' && <Icon name="check" size={16} />}</button>
                <div className="md-text"><b>{t.Title}</b>{t.Due && <small>{dueLabel(t.Due, today)}</small>}</div>
                <span className="md-tag mine">MY TASK</span>
                <button className="md-del" aria-label={'Delete task: ' + t.Title} onClick={() => delTodo(t)}><Icon name="trash" size={16} /></button>
              </li>
            ))}
            {!auto.length && !myTodos.length && <li className="empty">Nothing to do yet. Add a task above.</li>}
          </ul>}
          {myTodos.some((t) => t.Done === 'yes') && <button className="btn-ghost small md-clear" onClick={clearDone}>Clear finished tasks</button>}
        </div>

        <div className="md-side">
          <div className="card pad">
            <h3>Latest news</h3>
            {latestNews.map((n) => (
              <button key={n.ID} className="md-news" onClick={() => setOpenNews(n)}>
                <NewsBanner item={n} />
                <b>{n.Title}</b><p>{n.Body}</p>
                <small className="muted">{n.Author ? 'Posted by ' + n.Author + ' · ' : ''}{n.Date} · <span className="md-read">Read more →</span></small>
              </button>
            ))}
            {openNews && <NewsReader item={openNews} list={(news || []).slice().sort((a, b) => String(b.Date).localeCompare(String(a.Date)))} onClose={() => setOpenNews(null)} onPick={setOpenNews} />}
            {news === null && <Loader small label="Loading news" />}
            {news !== null && !latestNews.length && <p className="muted">No news yet.</p>}
          </div>
          <div className="card pad">
            <h3>{agent === user.name ? 'My' : agent.split(' ')[0] + "'s"} sales this week</h3>
            {stats && stats.mySales.map((s) => (
              <div key={s['Order No']} className="md-sale"><span>{s['Order No']} · {s.Customer}</span><b>{peso(s.Total)}</b></div>
            ))}
            {!stats && <Loader small label="Loading sales" />}
            {stats && !stats.mySales.length && <p className="muted">No sales yet this week.</p>}
            <button className="btn-ghost small" onClick={() => go('report')}>Open Sales Report</button>
          </div>
        </div>
      </div>
    </div>
  );
}
