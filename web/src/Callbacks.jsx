// Callback Queue: everyone an agent has promised to call back, sorted by time.
// Suggestions to schedule come from Filter Leads (latest status Callback), open Odoo quotations
// and new Facebook leads; results are logged here in one click.
import { useEffect, useMemo, useState } from 'react';
import { SectionTitle, Icon, Loader, Spin } from './ui.jsx';
import { todayStr, addDays, samePerson, peso } from './Report.jsx';
import { dueLabel } from './MyDay.jsx';

const ODOO = 'https://g.karofi.com/odoo/sales/';
const RESULTS = [['Purchased', 'good'], ['Already purchased', 'good'], ['Uncontacted', ''], ['Not needed', ''], ['Wrong number', 'bad']];
// FILTER LEADS has two more call statuses
const FILTER_RESULTS = [['For service', ''], ['Taking care', '']];
// The "Odoo → Pancake Call" browser extension marks the page when it is installed; it then sends Call clicks to Pancake
const hasPancake = () => typeof document !== 'undefined' && document.documentElement.hasAttribute('data-pancake-call');
const PANCAKE_URL = 'https://crm.pancake.vn/workspace/129';

// Philippine numbers as Pancake's dialer expects them: 09XXXXXXXXX
function dialNumber(raw) {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.startsWith('63') && d.length === 12) d = d.slice(2);
  else if (d.startsWith('0') && d.length === 11) d = d.slice(1);
  return d.length === 10 ? '0' + d : String(raw || '').replace(/[^\d+]/g, '');
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall back below */ }
  try {
    const t = document.createElement('textarea');
    t.value = text; t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.appendChild(t); t.select();
    const ok = document.execCommand('copy'); t.remove(); return ok;
  } catch { return false; }
}
// Switch to the Pancake tab this portal opened before (without reloading it), or open a new one
function openPancake() {
  let w = null;
  try { w = window.open('', 'pancake-crm'); } catch { w = null; }
  if (!w) { window.open(PANCAKE_URL, '_blank'); return; }
  let blank = false;
  try { blank = w.location.href === 'about:blank'; } catch { blank = false; } // other site = Pancake already open
  if (blank) w.location.href = PANCAKE_URL;
  try { w.focus(); } catch { /* ignore */ }
}
const nowHM = () => { const d = new Date(Date.now() + 8 * 3600e3); return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0'); };
const nextHour = () => { const d = new Date(Date.now() + 8 * 3600e3 + 3600e3); return todayStr() + 'T' + String(Math.min(d.getUTCHours(), 17)).padStart(2, '0') + ':00'; };

export default function Callbacks({ schema, api }) {
  const { user } = schema;
  const isAdmin = user.role === 'admin';
  const today = todayStr();
  const now = today + ' ' + nowHM();
  const [who, setWho] = useState(isAdmin ? '' : user.name); // '' = everyone (admin)
  const [cbs, setCbs] = useState(null);
  const [quotes, setQuotes] = useState([]);
  const [extra, setExtra] = useState(null);
  const [agents, setAgents] = useState([]);
  const [tab, setTab] = useState('today');
  const [sel, setSel] = useState(null);
  const [error, setError] = useState('');
  const [sheetMsg, setSheetMsg] = useState(null);
  const [copied, setCopied] = useState('');
  useEffect(() => { if (!copied) return undefined; const t = setTimeout(() => setCopied(''), 6000); return () => clearTimeout(t); }, [copied]);
  // Call: copy the number, then switch to Pancake so the agent can paste it in the dialer
  const callViaPancake = async (phone) => {
    const n = dialNumber(phone);
    const ok = await copyText(n);
    setCopied(ok ? 'Copied ' + n + ' — paste it in the Pancake dialer (Ctrl+V)' : 'Could not copy. The number is ' + n);
    openPancake();
  };
  const [busy, setBusy] = useState(false);
  const [again, setAgain] = useState(nextHour());
  const [note, setNote] = useState('');
  const [form, setForm] = useState(null); // new or scheduled callback

  const load = () => api('list', { table: 'Callbacks' }).then(setCbs).catch((e) => setError(e.message));
  useEffect(() => {
    load();
    api('list', { table: 'Quotes' }).then(setQuotes).catch(() => {});
    if (isAdmin) api('myDay', {}).then((x) => setAgents(x.agents || [])).catch(() => {});
  }, []);
  useEffect(() => {
    setExtra(null);
    if (who) api('myDay', isAdmin ? { agent: who } : {}).then(setExtra).catch((e) => setError(e.message));
  }, [who]);

  const isMine = (n) => !who || n === who || samePerson(n, who);
  const list = (cbs || []).filter((c) => isMine(c.Agent));
  const open = list.filter((c) => c.Status !== 'Done');
  const groups = {
    today: open.filter((c) => String(c.Due).slice(0, 10) <= today),
    overdue: open.filter((c) => c.Due && String(c.Due) < now),
    upcoming: open.filter((c) => !c.Due || String(c.Due).slice(0, 10) > today),
    done: list.filter((c) => c.Status === 'Done' && String(c['Updated At']).slice(0, 10) >= addDays(today, -7)),
  };

  // suggestions not yet in the queue
  const suggestions = useMemo(() => {
    if (!who) return [];
    const have = new Set((cbs || []).filter((c) => isMine(c.Agent)).map((c) => c.Source + '|' + c.Ref));
    const out = [];
    (extra ? extra.filterCallbacks : []).forEach((f) => { if (!have.has('Filter Leads|' + f.row)) out.push({ Source: 'Filter Leads', Ref: String(f.row), Customer: f.name, Phone: f.phone, Note: 'Marked Callback in FILTER LEADS' + (f.lastDate ? ' on ' + f.lastDate : '') + ' (row ' + f.row + ')' }); });
    quotes.filter((q) => isMine(q.Agent) && q.Date >= addDays(today, -14)).forEach((q) => { if (!have.has('Odoo quotation|' + q['Order No'])) out.push({ Source: 'Odoo quotation', Ref: q['Order No'], Customer: q.Customer, Phone: q.Phone, Note: q.Status + ' ' + q.Date + ' · ' + peso(q.Total) + (q.Products ? ' · ' + String(q.Products).split('\n')[0] : '') }); });
    (extra ? extra.fbLeads : []).forEach((l) => { const ref = l.page + ' ' + l.created; if (!have.has('Facebook lead|' + ref)) out.push({ Source: 'Facebook lead', Ref: ref, Customer: l.name, Phone: l.phone, Note: l.channel + ' lead on ' + l.created }); });
    return out;
  }, [cbs, quotes, extra, who]);

  const shown = tab === 'suggest' ? [] : groups[tab].slice().sort((a, b) => (tab === 'done' ? String(b['Updated At']).localeCompare(String(a['Updated At'])) : String(a.Due || '9').localeCompare(String(b.Due || '9'))));
  const current = sel && (cbs || []).find((c) => c.ID === sel);
  const quoteOf = (c) => c && c.Source === 'Odoo quotation' && quotes.find((q) => q['Order No'] === c.Ref);

  const save = async (fn) => {
    setBusy(true); setError('');
    try { await fn(); await load(); } catch (e) { setError(e.message); }
    setBusy(false);
  };
  // Results of FILTER LEADS callbacks are also written into the sheet's next CALL # column
  const logResult = (r) => save(async () => {
    const res = await api('callbackResult', { id: current.ID, result: r, note: note || current.Note });
    setSheetMsg(res && res.sheet ? { text: current.Customer + ': ' + res.sheet, bad: /^Not written/.test(res.sheet) } : null);
    setSel(null);
  });
  const callAgain = () => save(async () => {
    const res = await api('callbackResult', { id: current.ID, result: 'Callback again', due: again.replace('T', ' '), note: note || current.Note });
    setSheetMsg(res && res.sheet ? { text: res.sheet, bad: /^Not written/.test(res.sheet) } : null);
  });
  const reopen = () => save(() => api('update', { table: 'Callbacks', id: current.ID, row: { Status: 'Open', Result: '' } }));
  const del = () => save(async () => { await api('remove', { table: 'Callbacks', id: current.ID }); setSel(null); });
  const submitForm = (e) => {
    e.preventDefault();
    save(async () => {
      const r = await api('create', { table: 'Callbacks', row: { ...form, Due: form.Due.replace('T', ' '), Status: 'Open', Agent: who || user.name } });
      setForm(null); setTab(String(form.Due).slice(0, 10) <= today ? 'today' : 'upcoming'); setSel(r.ID);
    });
  };
  const pick = (c) => { setSheetMsg(null); setCopied(''); setSel(c.ID); setNote(c.Note || ''); setAgain(nextHour()); setForm(null); };

  const tabs = [['today', 'Due today', groups.today.length], ['overdue', 'Overdue', groups.overdue.length], ['upcoming', 'Upcoming', groups.upcoming.length], ['done', 'Done (7 days)', groups.done.length]];
  if (who) tabs.push(['suggest', 'To schedule', suggestions.length]);

  return (
    <div className="cbq">
      <SectionTitle size="xl" right={<button className="btn-red small" onClick={() => { setForm({ Customer: '', Phone: '', Due: nextHour(), Note: '', Source: 'Manual', Ref: '' }); setSel(null); }}><Icon name="plus" size={16} />Add callback</button>}>Callback Queue</SectionTitle>
      <div className="report-bar">
        {isAdmin && (
          <label>Agent <select value={who} onChange={(e) => { setWho(e.target.value); setSel(null); if (!e.target.value && tab === 'suggest') setTab('today'); }}>
            <option value="">Everyone</option>{agents.map((a) => <option key={a}>{a}</option>)}
          </select></label>
        )}
        <div className="seg">{tabs.map(([k, l, n]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => { setTab(k); setSel(null); }}>{l} · {n}</button>)}</div>
      </div>
      {error && <div className="error">{error}</div>}
      {sheetMsg && <div className={sheetMsg.bad ? 'error' : 'cbq-sheetmsg'}>{sheetMsg.bad ? '' : '✓ FILTER LEADS · '}{sheetMsg.text}</div>}

      <div className="cbq-grid">
        <div className="card pad cbq-list">
          {!cbs && <Loader small label="Loading callbacks" />}
          {tab !== 'suggest' && shown.map((c) => {
            const late = c.Status !== 'Done' && c.Due && String(c.Due) < now;
            return (
              <button key={c.ID} className={'cbq-row' + (sel === c.ID ? ' on' : '') + (late ? ' late' : '')} onClick={() => pick(c)}>
                <span className="cbq-time">{c.Status === 'Done' ? c.Result || 'Done' : late ? 'Overdue' : c.Due ? dueLabel(c.Due, today).replace('Today ', '') : 'No time'}</span>
                <span className="cbq-main"><b>{c.Customer}</b>{c.Phone && <i> · {c.Phone}</i>}<small>{!who ? c.Agent + ' · ' : ''}{c.Note}</small></span>
                <span className="md-tag">{String(c.Source || 'Manual').toUpperCase()}</span>
              </button>
            );
          })}
          {tab === 'suggest' && suggestions.map((s, i) => (
            <div key={s.Source + s.Ref + i} className="cbq-row sug">
              <span className="cbq-main"><b>{s.Customer || '(no name)'}</b>{s.Phone && <i> · {s.Phone}</i>}<small>{s.Note}</small></span>
              <span className="md-tag">{s.Source.toUpperCase()}</span>
              <button className="btn-ghost small" onClick={() => { setForm({ ...s, Due: nextHour() }); setSel(null); }}>Schedule</button>
            </div>
          ))}
          {cbs && tab !== 'suggest' && !shown.length && <p className="muted">{tab === 'today' ? 'No callbacks due today.' : 'Nothing here.'}{who && suggestions.length ? ' See "To schedule" for ' + suggestions.length + ' leads waiting for a callback time.' : ''}</p>}
          {tab === 'suggest' && extra && !suggestions.length && <p className="muted">Everything is scheduled.</p>}
          {tab === 'suggest' && !extra && <Loader small label="Finding suggestions" />}
        </div>

        <div className="card pad cbq-detail">
          {form ? (
            <form onSubmit={submitForm} className="cbq-form">
              <div className="cbq-kicker">{form.Source === 'Manual' ? 'NEW CALLBACK' : 'SCHEDULE · ' + form.Source.toUpperCase()}</div>
              <label>Customer<input required value={form.Customer} onChange={(e) => setForm({ ...form, Customer: e.target.value })} /></label>
              <label>Phone<input value={form.Phone} onChange={(e) => setForm({ ...form, Phone: e.target.value })} /></label>
              <label>Call back on<input type="datetime-local" required value={form.Due} onChange={(e) => setForm({ ...form, Due: e.target.value })} /></label>
              <label>Note<textarea rows="3" value={form.Note} onChange={(e) => setForm({ ...form, Note: e.target.value })} /></label>
              <div className="btn-row"><button type="button" className="btn-ghost" onClick={() => setForm(null)}>Cancel</button><button className="btn-red small" disabled={busy}>{busy ? <><Spin />Saving…</> : 'Save callback'}</button></div>
            </form>
          ) : current ? (
            <>
              <div className="cbq-kicker">{String(current.Source || 'Manual').toUpperCase()}{!who || isAdmin ? ' · ' + current.Agent : ''}</div>
              <h2>{current.Customer}</h2>
              <div className="cbq-info">
                {current.Phone && <div>{current.Phone}</div>}
                <div>{current.Status === 'Done' ? 'Done · ' + (current.Result || '') : 'Call back ' + (dueLabel(current.Due, today) || 'any time')}</div>
                {quoteOf(current) && <div>{quoteOf(current).Products}</div>}
              </div>
              <div className="cbq-actions">
                {current.Phone && (hasPancake()
                  ? <a className="btn-red" href={'tel:' + dialNumber(current.Phone)}><Icon name="phone" size={16} />Call with Pancake</a>
                  : <button className="btn-red" onClick={() => callViaPancake(current.Phone)}><Icon name="phone" size={16} />Call in Pancake</button>)}
                {current.Phone && <button className="btn-ghost" onClick={async () => setCopied(await copyText(dialNumber(current.Phone)) ? 'Copied ' + dialNumber(current.Phone) : 'Copy failed')}>Copy number</button>}
                {quoteOf(current) && <a className="btn-ghost" href={ODOO + quoteOf(current)['Odoo ID']} target="_blank" rel="noreferrer">Open in Odoo</a>}
              </div>
              {copied && <div className="cbq-copied">{copied}</div>}
              <label className="cbq-note">Note<textarea rows="3" value={note} onChange={(e) => setNote(e.target.value)} /></label>
              {current.Status === 'Done' ? (
                <div className="btn-row"><button className="btn-ghost" onClick={reopen} disabled={busy}>Reopen</button><button className="btn-ghost" onClick={del} disabled={busy}><Icon name="trash" size={16} />Delete</button></div>
              ) : (
                <>
                  <div className="cbq-kicker">LOG THE RESULT</div>
                  <div className="cbq-results">{(current.Source === 'Filter Leads' ? RESULTS.concat(FILTER_RESULTS) : RESULTS).map(([r, k]) => <button key={r} className={'cbq-res ' + k} disabled={busy} onClick={() => logResult(r)}>{r}</button>)}</div>
                  <div className="cbq-again">
                    <label>Call back again on<input type="datetime-local" value={again} onChange={(e) => setAgain(e.target.value)} /></label>
                    <button className="btn-ghost" disabled={busy || !again} onClick={callAgain}>Set new time</button>
                  </div>
                  <button className="btn-ghost small cbq-delete" onClick={del} disabled={busy}><Icon name="trash" size={16} />Delete callback</button>
                </>
              )}
            </>
          ) : (
            <div className="cbq-empty">
              <Icon name="phone" size={28} />
              <p>Pick a callback to call the customer and log the result{who ? ', or schedule leads from "To schedule"' : ''}.</p>
              <p className="muted small">Callbacks due today also show on My Day.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
