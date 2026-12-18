import { useEffect, useMemo, useState } from 'react';
import { LegacyTool, Spiels, Images } from './ToolsMore.jsx';
import Promotions from './Promos.jsx';
import { Loader, Spin } from './ui.jsx';

/* Telesales Tools inside the portal: the card menu plus each tool's page. */

export const TOOL_LIST = [
  { id: 'surcharge', title: 'Installation Surcharge Calculator', short: 'Surcharge', color: '#12a594', icon: 'calc', action: 'Open calculator',
    text: 'Enter the installation site. It gets the shortest driving distance and computes the surcharge plus installation fee.' },
  { id: 'finder', title: 'Nearest Store Finder', short: 'Store Finder', color: '#2f6fed', icon: 'store', action: 'Find stores',
    text: 'Enter a customer’s location. It recommends the nearest Karofi, Livotec and Wilcon stores by driving distance.' },
  { id: 'quote', title: 'Quotation Maker', short: 'Quotation', color: '#8b5cf6', icon: 'doc', action: 'Make a quotation',
    text: 'Build Karofi and Livotec quotations for units, filters, or clients outside Metro Manila. Print or save as PDF.' },
  { id: 'cif', title: 'Customer Information Form', short: 'CIF', color: '#f97316', icon: 'form', action: 'Fill a form',
    text: 'Fill in the Karofi or Livotec installation, service or survey form with a location sketch. Download as JPEG or PNG.' },
  { id: 'promos', title: 'Promotions', short: 'Promos', color: '#eab308', icon: 'tag', action: 'See this month’s promo',
    text: 'This month’s Karofi and Livotec discounts, gifts and posters. Copy promo details for customers. Admins post the monthly promo.' },
  { id: 'spiels', title: 'Spiels', short: 'Spiels', color: '#ec4899', icon: 'chat', action: 'Open spiels',
    text: 'Search and copy ready-made customer replies by title, keyword or tag. Add, edit or delete spiels for the whole team.' },
  { id: 'images', title: 'Images', short: 'Images', color: '#06b6d4', icon: 'image', action: 'Open images',
    text: 'Search and copy product images, price cards and infographics in one click. Add or delete images for the whole team.' },
];

const PATHS = {
  calc: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M8 7h8M8 11h2M12 11h2M8 15h2M12 15h2M8 18h8" /></>,
  store: <><path d="M4 9l1-5h14l1 5" /><path d="M4 9a2.5 2.5 0 0 0 5 0a2.5 2.5 0 0 0 5 0a2.5 2.5 0 0 0 5 0" /><path d="M5 11v9h14v-9" /><path d="M10 20v-5h4v5" /></>,
  doc: <><path d="M14 3H6v18h12V7z" /><path d="M14 3v4h4" /><path d="M9 12h6M9 16h6" /></>,
  form: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 8h6M9 12h6M9 16h3" /><path d="M15 15l2 2 3-3" /></>,
  chat: <><path d="M4 5h16v11H9l-5 4z" /><path d="M8 9h8M8 12h5" /></>,
  image: <><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="8.5" cy="10" r="1.5" /><path d="M21 16l-5-5-8 8" /></>,
  tag: <><path d="M3 12V4h8l10 10-8 8z" /><circle cx="7.5" cy="8.5" r="1.5" /><path d="M14 11l-3 3" /></>,
};
export function ToolIcon({ tool, size = 46 }) {
  return (
    <span className="tt-icon" style={{ width: size, height: size, background: tool.color }}>
      <svg width={size / 2} height={size / 2} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{PATHS[tool.icon]}</svg>
    </span>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning!' : h < 18 ? 'Good afternoon!' : 'Good evening!';
}

/** The card panel that opens from the sidebar's Telesales Tools item. */
export function ToolsMenu({ onClose, onPick }) {
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="tt-overlay" onClick={onClose}>
      <div className="tt-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Telesales Tools">
        <div className="tt-head">
          <div>
            <h2>{greeting()}</h2>
            <p>Pick a tool to get started.</p>
          </div>
          <button className="tt-close" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="tt-grid">
          {TOOL_LIST.map((t) => (
            <button key={t.id} className={'tt-card' + (t.soon ? ' soon' : '')} onClick={() => !t.soon && onPick(t.id)} disabled={t.soon}>
              <ToolIcon tool={t} />
              <b>{t.title}</b>
              <span className="tt-text">{t.text}</span>
              <span className="tt-go">{t.soon ? 'Coming soon' : t.action + ' →'}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ---------------- shared bits ---------------- */
const peso = (n) => '₱' + Math.round(Number(n) || 0).toLocaleString('en-PH');
const fmtKm = (n) => (Math.round(n * 100) / 100).toLocaleString('en-PH', { maximumFractionDigits: 2 });
const mins = (sec) => { const m = Math.round((sec || 0) / 60); return m >= 60 ? Math.floor(m / 60) + ' hr ' + (m % 60) + ' min' : m + ' min'; };
const local = {
  get(k, d) { try { const v = localStorage.getItem('tt.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('tt.' + k, JSON.stringify(v)); } catch { /* ignore */ } },
};
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall back */ }
  try {
    const t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.appendChild(t); t.select(); const ok = document.execCommand('copy'); t.remove(); return ok;
  } catch { return false; }
}
function Toast({ msg }) { return msg ? <div className="tt-toast">{msg}</div> : null; }
function useToast() {
  const [msg, setMsg] = useState('');
  useEffect(() => { if (!msg) return undefined; const t = setTimeout(() => setMsg(''), 3000); return () => clearTimeout(t); }, [msg]);
  return [msg, setMsg];
}

function ToolHeader({ tool, go }) {
  return (
    <div className="tt-page-head">
      <div>
        <div className="tt-crumb">TELESALES TOOLS › {tool.title.toUpperCase()}</div>
        <h1>{tool.title}</h1>
      </div>
      <div className="tt-switch">
        {TOOL_LIST.filter((t) => !t.soon).map((t) => (
          <button key={t.id} className={t.id === tool.id ? 'on' : ''} onClick={() => go('tools-' + t.id)}>{t.short}</button>
        ))}
      </div>
    </div>
  );
}

/* ---------------- Surcharge Calculator ---------------- */
const RATES = { baseKm: 30, baseFee: 450, perKm: 10, install: 1500, survey: 1500 };
const DEFAULT_ORIGIN = 'Brills Marketing Corporation';

function Surcharge({ api, go }) {
  const tool = TOOL_LIST[0];
  const [origin, setOrigin] = useState(() => local.get('origin', DEFAULT_ORIGIN));
  const [dest, setDest] = useState('');
  const [routes, setRoutes] = useState(null);
  const [pick, setPick] = useState(0);
  const [km, setKm] = useState('');
  const [rounding, setRounding] = useState(() => local.get('rounding', 'exact'));
  const [survey, setSurvey] = useState(() => local.get('survey', true));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [recent, setRecent] = useState(() => local.get('recent', []));
  const [toast, setToast] = useToast();

  useEffect(() => local.set('origin', origin), [origin]);
  useEffect(() => local.set('rounding', rounding), [rounding]);
  useEffect(() => local.set('survey', survey), [survey]);

  const lookup = async () => {
    setError(''); setBusy(true); setRoutes(null);
    try {
      const r = await api('toolRoutes', { origin, destination: dest });
      setRoutes(r); setPick(0); setKm(String(Math.round(r.routes[0].km * 100) / 100));
    } catch (e) { setError(e.message); }
    setBusy(false);
  };
  const choose = (i) => { setPick(i); setKm(String(Math.round(routes.routes[i].km * 100) / 100)); };

  const q = useMemo(() => {
    const raw = parseFloat(String(km).replace(/[^\d.]/g, ''));
    if (!(raw > 0)) return null;
    const d = rounding === 'up' ? Math.ceil(raw - 1e-9) : rounding === 'nearest' ? Math.round(raw) : Math.round(raw * 100) / 100;
    const excessKm = Math.max(0, Math.round((d - RATES.baseKm) * 100) / 100);
    const excess = excessKm * RATES.perKm;
    const surcharge = RATES.baseFee + excess;
    const fee = surcharge + RATES.install;
    const less = survey ? Math.min(fee, RATES.survey) : 0;
    return { raw, d, excessKm, excess, surcharge, fee, less, total: fee - less };
  }, [km, rounding, survey]);

  const quoteText = () => {
    if (!q) return '';
    const lines = ['INSTALLATION QUOTE'];
    if (dest.trim()) lines.push('Installation address: ' + dest.trim());
    lines.push('');
    if (q.less) lines.push('Survey Fee: ' + peso(q.less) + ' (This will be deducted from the installation cost po. This is also an upfront payment po.)');
    lines.push('Installation fee: ' + peso(q.fee));
    if (q.less) lines.push('Installation fee (balance): ' + peso(q.total) + ' (Kahit after installation na po ito.)');
    return lines.join('\n');
  };
  const copyQuote = async () => {
    if (!q) return;
    setToast((await copyText(quoteText())) ? 'Quote copied. Paste it in the chat.' : 'Could not copy');
    const item = { place: dest.trim() || 'Manual distance', km: q.d, total: q.total, at: Date.now() };
    const next = [item, ...recent.filter((r) => r.place !== item.place)].slice(0, 6);
    setRecent(next); local.set('recent', next);
  };
  const mapsUrl = 'https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=' + encodeURIComponent(origin) + '&destination=' + encodeURIComponent(dest);

  return (
    <div className="tt-page">
      <ToolHeader tool={tool} go={go} />
      <p className="tt-sub">Shortest driving distance from {origin || 'the warehouse'}, computed with Google Maps.</p>
      <div className="tt-two">
        <div className="tt-card-box">
          <div className="tt-step" style={{ color: tool.color }}>1 · INSTALLATION SITE</div>
          <label className="tt-field">FROM<input value={origin} onChange={(e) => setOrigin(e.target.value)} /></label>
          <label className="tt-field">CUSTOMER ADDRESS
            <input value={dest} placeholder="House no., street, barangay, city" onChange={(e) => { setDest(e.target.value); setRoutes(null); }}
              onKeyDown={(e) => e.key === 'Enter' && dest.trim() && lookup()} />
          </label>
          <div className="tt-row">
            <button className="tt-btn" onClick={lookup} disabled={busy || !dest.trim() || !origin.trim()}>{busy ? <><Spin />Checking Google Maps…</> : 'Get driving distance'}</button>
            <a className="tt-btn ghost" href={mapsUrl} target="_blank" rel="noreferrer">Open in Google Maps</a>
          </div>
          {error && <div className="error">{error}</div>}
          {busy && <Loader small label="Getting driving routes from Google Maps" />}
          {routes && <>
            <div className="tt-step" style={{ color: tool.color }}>2 · PICK A ROUTE</div>
            {routes.routes.map((r, i) => (
              <button key={i} className={'tt-route' + (i === pick ? ' on' : '')} onClick={() => choose(i)}>
                <span className="dot" />
                <span className="grow"><b>{r.via ? 'via ' + r.via : 'Route ' + (i + 1)}</b><small>{mins(r.sec)}{i === 0 ? ' · shortest' : ''}</small></span>
                <b>{fmtKm(r.km)} km</b>
              </button>
            ))}
          </>}
          <div className="tt-step" style={{ color: tool.color }}>{routes ? '3' : '2'} · DISTANCE</div>
          <label className="tt-field">KILOMETERS (you can also type it)<input value={km} inputMode="decimal" placeholder="e.g. 39.5" onChange={(e) => setKm(e.target.value)} /></label>
          <div className="tt-row">
            {[['exact', 'Exact km'], ['up', 'Round up'], ['nearest', 'Nearest km']].map(([v, l]) => (
              <button key={v} className={'tt-chip' + (rounding === v ? ' on' : '')} style={rounding === v ? { background: tool.color } : null} onClick={() => setRounding(v)}>{l}</button>
            ))}
            <label className="tt-check"><input type="checkbox" checked={survey} onChange={(e) => setSurvey(e.target.checked)} />Deduct survey fee ({peso(RATES.survey)})</label>
          </div>
        </div>
        <div className="tt-col">
          <div className="tt-total" style={{ background: 'linear-gradient(135deg, #0f766e, ' + tool.color + ')' }}>
            <small>{q && q.less ? 'INSTALLATION FEE BALANCE' : 'INSTALLATION FEE'}</small>
            <b>{q ? peso(q.total) : '₱0'}</b>
            <span>{q ? fmtKm(q.d) + ' km' + (q.d !== q.raw ? ' (' + fmtKm(q.raw) + ' km ' + (rounding === 'up' ? 'rounded up' : 'rounded') + ')' : '') + (dest.trim() ? ' · ' + dest.trim() : '') : 'Enter or look up the distance'}</span>
          </div>
          {q && <div className="tt-card-box tt-lines">
            <div><span>First {RATES.baseKm} km</span><b>{peso(RATES.baseFee)}</b></div>
            <div><span>Extra {fmtKm(q.excessKm)} km × {peso(RATES.perKm)}</span><b>{peso(q.excess)}</b></div>
            <div><span>Installation</span><b>{peso(RATES.install)}</b></div>
            <div><span>Installation fee</span><b>{peso(q.fee)}</b></div>
            {q.less > 0 && <div><span>Less survey fee (paid upfront)</span><b>−{peso(q.less)}</b></div>}
            <div className="grand"><span>{q.less ? 'Balance after installation' : 'Total'}</span><b>{peso(q.total)}</b></div>
          </div>}
          <button className="tt-btn wide" onClick={copyQuote} disabled={!q}>Copy quote for customer</button>
          {recent.length > 0 && <div className="tt-card-box">
            <div className="tt-step muted">RECENT QUOTES</div>
            {recent.map((r, i) => <div key={i} className="tt-recent" onClick={() => { setDest(r.place === 'Manual distance' ? '' : r.place); setKm(String(r.km)); setRoutes(null); }}>{r.place} · {fmtKm(r.km)} km · <b>{peso(r.total)}</b></div>)}
          </div>}
        </div>
      </div>
      <Toast msg={toast} />
    </div>
  );
}

/* ---------------- Nearest Store Finder ---------------- */
const BRAND_COLOR = { Karofi: '#2aa7e1', Livotec: '#26c6a8', Wilcon: '#f59e0b' };

function StoreFinder({ api, go }) {
  const tool = TOOL_LIST[1];
  const [loc, setLoc] = useState('');
  const [brand, setBrand] = useState('All');
  const [res, setRes] = useState(null);
  const [sel, setSel] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useToast();

  const find = async () => {
    setError(''); setBusy(true); setRes(null); setSel(null);
    try { setRes(await api('toolStores', { location: loc, perBrand: 3 })); } catch (e) { setError(e.message); }
    setBusy(false);
  };
  const list = useMemo(() => {
    if (!res) return [];
    const all = Object.values(res.brands).flat().filter((s) => brand === 'All' || s.brand === brand);
    return all.sort((a, b) => (a.km ?? a.straightKm * 1.5) - (b.km ?? b.straightKm * 1.5));
  }, [res, brand]);
  const shown = sel || list[0];
  const storeText = (s) => [s.brand + ' — ' + s.name + (s.type ? ' (' + s.type + ')' : ''), s.address,
    'Google Maps: https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(s.q)].join('\n');
  const copyStore = async (s) => setToast((await copyText(storeText(s))) ? 'Store details copied' : 'Could not copy');
  const copyAll = async () => {
    const top = list.slice(0, 5);
    const text = 'Nearest stores to ' + res.customer.text + ':\n\n' + top.map((s, i) => (i + 1) + '. ' + storeText(s) + (s.km != null ? '\n   About ' + fmtKm(s.km) + ' km away' : '')).join('\n\n');
    setToast((await copyText(text)) ? 'List copied' : 'Could not copy');
  };
  const mapSrc = res && shown
    ? 'https://maps.google.com/maps?output=embed&saddr=' + encodeURIComponent(res.customer.lat + ',' + res.customer.lng) + '&daddr=' + encodeURIComponent(shown.lat + ',' + shown.lng)
    : null;

  return (
    <div className="tt-page">
      <ToolHeader tool={tool} go={go} />
      <p className="tt-sub">Type the customer’s location; stores are ranked by driving distance.</p>
      <div className="tt-row tt-find">
        <label className="tt-field grow">CUSTOMER LOCATION
          <input value={loc} placeholder="Street, barangay, city — or lat, lng" onChange={(e) => setLoc(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && loc.trim() && find()} />
        </label>
        <button className="tt-btn" style={{ background: tool.color }} onClick={find} disabled={busy || !loc.trim()}>{busy ? <><Spin />Checking Google Maps…</> : 'Find nearest stores'}</button>
        <div className="tt-row">
          {['All', 'Karofi', 'Livotec', 'Wilcon'].map((b) => (
            <button key={b} className={'tt-chip' + (brand === b ? ' on' : '')} style={brand === b ? { background: tool.color } : null} onClick={() => setBrand(b)}>{b}</button>
          ))}
        </div>
      </div>
      {error && <div className="error">{error}</div>}
      {busy && <Loader label="Checking driving distances to the closest stores" />}
      {res && <div className="tt-two stores">
        <div className="tt-card-box">
          <div className="tt-row"><span className="muted small">Customer: {res.customer.address}</span><button className="tt-btn ghost small" onClick={copyAll} style={{ marginLeft: 'auto' }}>Copy top {Math.min(5, list.length)}</button></div>
          {list.map((s, i) => (
            <div key={s.brand + s.name} className={'tt-store' + (shown === s ? ' on' : '')} onClick={() => setSel(s)}>
              <span className="num" style={{ background: BRAND_COLOR[s.brand] }}>{i + 1}</span>
              <span className="grow"><b>{s.name} <em style={{ color: BRAND_COLOR[s.brand] }}>{s.brand.toUpperCase()}</em></b><small>{[s.type, s.address].filter(Boolean).join(' · ')}</small></span>
              <span className="dist"><b>{s.km != null ? fmtKm(s.km) + ' km' : '~' + fmtKm(s.straightKm) + ' km'}</b><small>{s.sec ? mins(s.sec) + ' drive' : 'straight line'}</small></span>
              <button className="tt-btn ghost small" onClick={(e) => { e.stopPropagation(); copyStore(s); }}>Copy</button>
            </div>
          ))}
          {!list.length && <div className="muted">No {brand} stores found.</div>}
          {res.unpinned && res.unpinned.length > 0 && <div className="muted small">Not on the map yet: {res.unpinned.join(', ')}</div>}
        </div>
        <div className="tt-card-box tt-map">
          {mapSrc && <iframe title="Map" src={mapSrc} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />}
          {shown && <a className="tt-btn ghost small" target="_blank" rel="noreferrer"
            href={'https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=' + encodeURIComponent(res.customer.lat + ',' + res.customer.lng) + '&destination=' + encodeURIComponent(shown.q)}>Directions to {shown.name}</a>}
        </div>
      </div>}
      <Toast msg={toast} />
    </div>
  );
}

const SUBTITLE = {
  promos: 'Monthly promo for Karofi and Livotec. The Quotation Maker applies these discounts automatically.',
  quote: 'Pick a brand and products; the quotation updates as you go. Print or save it as PDF.',
  cif: 'Fill the form, sketch the location, then download it as JPEG or PNG.',
  spiels: 'Shared replies for the whole team. Click Copy, then paste it in the chat.',
  images: 'Shared image library. Copy an image and paste it straight into the chat.',
};

export function ToolPage({ tool, api, go, user }) {
  if (tool === 'finder') return <StoreFinder api={api} go={go} />;
  const t = TOOL_LIST.find((x) => x.id === tool);
  if (!t || tool === 'surcharge') return <Surcharge api={api} go={go} />;
  return (
    <div className="tt-page">
      <ToolHeader tool={t} go={go} />
      <p className="tt-sub">{SUBTITLE[tool]}</p>
      {tool === 'quote' || tool === 'cif' ? <LegacyTool key={tool} name={tool} api={api} />
        : tool === 'promos' ? <Promotions api={api} user={user} go={go} />
        : tool === 'spiels' ? <Spiels api={api} /> : <Images api={api} />}
    </div>
  );
}
