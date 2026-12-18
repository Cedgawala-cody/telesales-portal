import { useEffect, useMemo, useRef, useState } from 'react';
import { Picture, resolveImage, uploadPicture } from './News.jsx';
import { clearToolCache } from './ToolsMore.jsx';
import { FIELDS, parsePromoPaste } from './promoPaste.js';
import { Loader, Spin } from './ui.jsx';

export const BRANDS = [['karofi', 'Karofi'], ['livotec', 'Livotec']];
export const thisMonth = (offset = 0) => {
  const d = new Date(Date.now() + 8 * 3600e3);
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + offset, 1));
  return x.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
};
const peso = (v) => '₱' + Math.round(Number(v || 0)).toLocaleString('en-PH');
const pct = (v) => (v == null ? '' : Math.round(v * 1000) / 10 + '%');
const longDate = (s) => { if (!s) return ''; const d = new Date(s + 'T00:00:00'); return isNaN(d) ? s : d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }); };

/* What the Quotation Maker reads (same shape as the old app's published promos) */
export function promoForQuote(pr) {
  if (!pr || String(pr.month).toLowerCase() !== thisMonth().toLowerCase()) return null;
  const conv = (src) => {
    const o = {};
    Object.keys(src || {}).forEach((n) => {
      const p = src[n], info = [];
      if (p.cc) info.push('Card: ' + p.cc);
      if (p.hc) info.push('Home Credit: ' + p.hc);
      if (p.gwp) info.push('GWP: ' + p.gwp);
      o[n] = { vals: { normal: p.normal, double: p.double }, info, note: p.note || '' };
    });
    return o;
  };
  return {
    month: pr.month,
    options: [{ key: 'normal', label: 'Normal day' }, { key: 'double', label: pr.doubleLabel || 'Double Day' }],
    def: 'normal',
    brands: { karofi: conv(pr.products && pr.products.karofi), livotec: conv(pr.products && pr.products.livotec) },
  };
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall back */ }
  try {
    const t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.appendChild(t); t.select(); const ok = document.execCommand('copy'); t.remove(); return ok;
  } catch { return false; }
}
async function copyPicture(ref) {
  const url = await resolveImage(ref);
  const blob = await (await fetch(url)).blob();
  const img = await createImageBitmap(blob);
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  c.getContext('2d').drawImage(img, 0, 0);
  const png = await new Promise((r) => c.toBlob(r, 'image/png'));
  await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': png })]);
}

export default function Promotions({ api, user, go }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [brand, setBrand] = useState('karofi');
  const [edit, setEdit] = useState(false);
  const [zoom, setZoom] = useState(null);
  const [toast, setToast] = useState('');
  const isAdmin = user && user.role === 'admin';
  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(''), 2600); return () => clearTimeout(t); }, [toast]);
  const load = () => api('promo').then(setData).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pr = data && data.promo;
  const brandName = BRANDS.find((b) => b[0] === brand)[1];
  const rows = useMemo(() => {
    if (!data) return [];
    const prods = (pr && pr.products && pr.products[brand]) || {};
    const price = {};
    (data.products[brand] || []).forEach((p) => { price[p.name] = p.price; });
    const names = [...(data.products[brand] || []).map((p) => p.name).filter((n) => prods[n]), ...Object.keys(prods).filter((n) => !(n in price))];
    return names.map((n) => ({ name: n, price: price[n], ...prods[n] }));
  }, [data, pr, brand]);
  const banner = (pr && pr.banner && pr.banner[brand]) || {};
  const current = pr && String(pr.month).toLowerCase() === thisMonth().toLowerCase();
  const dbl = (pr && pr.doubleLabel) || 'Double Day';

  const rowText = (r) => {
    const lines = [brandName + ' ' + r.name + ' – ' + pr.month + ' promo'];
    if (r.price) lines.push('Regular price: ' + peso(r.price));
    if (r.normal != null) lines.push('Normal day: ' + (r.normal ? pct(r.normal) + ' off' + (r.price ? ' → ' + peso(r.price * (1 - r.normal)) : '') : 'no discount'));
    if (r.double != null) lines.push(dbl + ': ' + (r.double ? pct(r.double) + ' off' + (r.price ? ' → ' + peso(r.price * (1 - r.double)) : '') : 'no discount'));
    if (r.cc) lines.push('Credit card: ' + r.cc);
    if (r.hc) lines.push('Home Credit: ' + r.hc);
    if (r.gwp) lines.push('Free gift: ' + r.gwp);
    if (r.note) lines.push('Note: ' + r.note);
    if (pr.validUntil) lines.push('Valid until ' + longDate(pr.validUntil) + '.');
    return lines.join('\n');
  };
  const copy = async (text, what) => setToast((await copyText(text)) ? what + ' copied' : 'Could not copy');

  if (error) return <div className="error">{error}</div>;
  if (!data) return <Loader label="Loading promotions" />;
  return (
    <div className="tt-col">
      <div className="pr-top">
        <div className="pr-month">
          <span className="pr-kicker">PROMO OF THE MONTH</span>
          <b>{pr ? pr.month : 'No promo yet'}</b>
          {pr && pr.validUntil && <small>Valid until {longDate(pr.validUntil)}</small>}
          {pr && pr.by && <small>Updated by {pr.by}</small>}
        </div>
        <div className="tt-row" style={{ marginLeft: 'auto' }}>
          <button className="tt-btn ghost" onClick={() => go('tools-quote')}>Open Quotation Maker</button>
          {isAdmin && <button className="tt-btn" style={{ background: '#eab308', color: '#1a1300' }} onClick={() => setEdit(true)}>{current ? 'Edit promo' : 'Post ' + thisMonth() + ' promo'}</button>}
        </div>
      </div>
      {pr && !current && (
        <div className="pr-warn">This promo is for <b>{pr.month}</b>. The Quotation Maker only applies discounts from a promo for <b>{thisMonth()}</b>{isAdmin ? ', so post this month’s promo.' : '. Ask your admin to post it.'}</div>
      )}
      <div className="tt-row">
        {BRANDS.map(([k, label]) => <button key={k} className={'tt-chip' + (brand === k ? ' on' : '')} style={brand === k ? { background: k === 'karofi' ? '#0096D7' : '#14b8a6' } : null} onClick={() => setBrand(k)}>{label}</button>)}
      </div>

      {(banner.title || banner.details || (banner.images || []).length > 0) && (
        <div className={'pr-banner ' + brand}>
          <div className="pr-btext">
            {banner.title && <h2>{banner.title}</h2>}
            {banner.details && <div className="pr-details">{banner.details}</div>}
            {banner.details && <button className="tt-btn small" onClick={() => copy((banner.title ? banner.title + '\n' : '') + banner.details, 'Promo details')}>Copy details</button>}
          </div>
          {(banner.images || []).length > 0 && (
            <div className="pr-pics">
              {banner.images.map((ref) => (
                <button key={ref} className="pr-pic" onClick={() => setZoom(ref)} title="View poster">
                  <Picture src={ref} fallback={<span className="muted small">Poster unavailable</span>} />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {pr && rows.length > 0 ? (
        <div className="card pr-table-wrap">
          <table className="pr-table">
            <thead>
              <tr><th>Product</th><th>Regular</th><th>Normal day</th><th>{dbl}</th><th>Card</th><th>Home Credit</th><th>Free gift</th><th /></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.name}>
                  <td><b>{r.name}</b>{r.note && <div className="pr-note">{r.note}</div>}</td>
                  <td className="num">{r.price ? peso(r.price) : '—'}</td>
                  <td className="num">{r.normal == null ? '—' : r.normal ? <><span className="pr-off">{pct(r.normal)} off</span>{r.price ? <small>{peso(r.price * (1 - r.normal))}</small> : null}</> : 'None'}</td>
                  <td className="num">{r.double == null ? '—' : r.double ? <><span className="pr-off hot">{pct(r.double)} off</span>{r.price ? <small>{peso(r.price * (1 - r.double))}</small> : null}</> : 'None'}</td>
                  <td>{r.cc || '—'}</td>
                  <td>{r.hc || '—'}</td>
                  <td>{r.gwp || '—'}</td>
                  <td><button className="tt-btn small" onClick={() => copy(rowText(r), r.name + ' promo')}>Copy</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="muted">No {brandName} promo items posted{pr ? ' for ' + pr.month : ''}.</div>
      )}

      {zoom && (
        <div className="tt-overlay center" onClick={() => setZoom(null)}>
          <div className="pr-zoom" onClick={(e) => e.stopPropagation()}>
            <Picture src={zoom} />
            <div className="tt-row" style={{ justifyContent: 'flex-end' }}>
              <button className="tt-btn ghost" onClick={() => setZoom(null)}>Close</button>
              <button className="tt-btn" onClick={async () => { try { await copyPicture(zoom); setToast('Poster copied. Paste it in the chat.'); } catch { setToast('Could not copy the poster here.'); } }}>Copy poster</button>
            </div>
          </div>
        </div>
      )}
      {edit && <PromoEditor api={api} data={data} startBrand={brand} onClose={() => setEdit(false)} onSaved={(p) => { setData({ ...data, promo: p }); setEdit(false); clearToolCache('quote'); setToast('Promo posted. The Quotation Maker uses it now.'); }} />}
      {toast && <div className="tt-toast">{toast}</div>}
    </div>
  );
}

/* ---------------- admin editor ---------------- */
const toPctInput = (v) => (v == null ? '' : String(Math.round(v * 1000) / 10));
function PromoEditor({ api, data, startBrand, onClose, onSaved }) {
  const base = data.promo || {};
  const startNew = String(base.month || '').toLowerCase() !== thisMonth().toLowerCase();
  const [f, setF] = useState(() => {
    const products = {};
    BRANDS.forEach(([b]) => {
      const src = (base.products && base.products[b]) || {}, o = {};
      const names = [...(data.products[b] || []).map((p) => p.name), ...Object.keys(src).filter((n) => !(data.products[b] || []).some((p) => p.name === n))];
      names.forEach((n) => { const r = src[n] || {}; o[n] = { normal: toPctInput(r.normal), double: toPctInput(r.double), cc: r.cc || '', hc: r.hc || '', gwp: r.gwp || '', note: r.note || '' }; });
      products[b] = o;
    });
    const banner = {};
    BRANDS.forEach(([b]) => { const bn = (base.banner && base.banner[b]) || {}; banner[b] = { title: bn.title || '', details: bn.details || '', images: (bn.images || []).slice() }; });
    return { month: startNew ? thisMonth() : base.month, doubleLabel: base.doubleLabel || 'Double Day', validUntil: startNew ? '' : base.validUntil || '', banner, products };
  });
  const [brand, setBrand] = useState(startBrand);
  const [pasting, setPasting] = useState(false);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const fileRef = useRef(null);
  const months = [...new Set([thisMonth(-1), thisMonth(), thisMonth(1), f.month].filter(Boolean))];
  const setTop = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const setBanner = (k, v) => setF({ ...f, banner: { ...f.banner, [brand]: { ...f.banner[brand], [k]: v } } });
  const setCell = (name, k, v) => setF({ ...f, products: { ...f.products, [brand]: { ...f.products[brand], [name]: { ...f.products[brand][name], [k]: v } } } });
  const priceOf = (n) => ((data.products[brand] || []).find((p) => p.name === n) || {}).price;

  const upload = async (files) => {
    setBusy('upload'); setErr('');
    try {
      const refs = [];
      for (const file of [...files].slice(0, 6 - f.banner[brand].images.length)) refs.push(await uploadPicture(api, file));
      setF((x) => ({ ...x, banner: { ...x.banner, [brand]: { ...x.banner[brand], images: [...x.banner[brand].images, ...refs] } } }));
    } catch (e) { setErr(e.message); }
    setBusy('');
  };
  const applyPaste = ({ rows, replace, doubleLabel }) => {
    setF((x) => {
      const products = { ...x.products };
      const brands = [...new Set(rows.map((r) => r.brand))];
      brands.forEach((b) => {
        const o = { ...products[b] };
        if (replace) Object.keys(o).forEach((n) => { o[n] = { normal: '', double: '', cc: '', hc: '', gwp: '', note: '' }; });
        rows.filter((r) => r.brand === b).forEach((r) => {
          o[r.product] = { normal: r.normal == null ? '' : String(r.normal), double: r.double == null ? '' : String(r.double), cc: r.cc || '', hc: r.hc || '', gwp: r.gwp || '', note: r.note || '' };
        });
        products[b] = o;
      });
      return { ...x, products, doubleLabel: doubleLabel || x.doubleLabel };
    });
    if (rows.length && !rows.some((r) => r.brand === brand)) setBrand(rows[0].brand);
    setPasting(false);
  };
  const addProduct = () => {
    const n = window.prompt('Product name (as it appears in the Quotation Maker):');
    if (n && n.trim()) setCell(n.trim(), 'normal', '');
  };
  const clearBrand = () => {
    if (!window.confirm('Clear all ' + brand + ' discounts and gifts so you can type the new month from scratch?')) return;
    const o = {};
    Object.keys(f.products[brand]).forEach((n) => { o[n] = { normal: '', double: '', cc: '', hc: '', gwp: '', note: '' }; });
    setF({ ...f, products: { ...f.products, [brand]: o } });
  };
  const save = async () => {
    setErr('');
    const products = {};
    for (const [b] of BRANDS) {
      products[b] = {};
      for (const [n, r] of Object.entries(f.products[b])) {
        const conv = (v, label) => {
          if (String(v).trim() === '') return null;
          const x = Number(String(v).replace('%', ''));
          if (isNaN(x) || x < 0 || x > 100) throw new Error(n + ': ' + label + ' must be a % from 0 to 100');
          return x / 100;
        };
        products[b][n] = { normal: conv(r.normal, 'normal day'), double: conv(r.double, f.doubleLabel), cc: r.cc, hc: r.hc, gwp: r.gwp, note: r.note };
      }
    }
    setBusy('save');
    try {
      const r = await api('promoSave', { promo: { month: f.month, doubleLabel: f.doubleLabel, validUntil: f.validUntil, banner: f.banner, products } });
      onSaved(r.promo);
    } catch (e) { setErr(e.message); setBusy(''); }
  };
  const trySave = () => { save().catch((e) => { setErr(e.message); setBusy(''); }); };

  return (
    <div className="tt-overlay center" onClick={onClose}>
      <div className="tt-dialog xwide" onClick={(e) => e.stopPropagation()}>
        <h2>Monthly promo</h2>
        {startNew && base.month && <div className="pr-warn">Starting from the {base.month} promo. Change what’s different for {thisMonth()}, then post.</div>}
        <div className="tt-row">
          <label className="tt-field">MONTH<select value={f.month} onChange={setTop('month')}>{months.map((m) => <option key={m}>{m}</option>)}</select></label>
          <label className="tt-field grow">DOUBLE DAY NAME<input value={f.doubleLabel} onChange={setTop('doubleLabel')} placeholder="12.12 Sale" /></label>
          <label className="tt-field">VALID UNTIL<input type="date" value={f.validUntil} onChange={setTop('validUntil')} /></label>
        </div>
        <div className="tt-row">
          {BRANDS.map(([k, label]) => <button key={k} className={'tt-chip' + (brand === k ? ' on' : '')} onClick={() => setBrand(k)}>{label}</button>)}
        </div>
        <label className="tt-field">HEADLINE<input value={f.banner[brand].title} onChange={(e) => setBanner('title', e.target.value)} placeholder="e.g. Up to 25% off on 12.12" /></label>
        <label className="tt-field">PROMO DETAILS (shown to agents, they can copy it)<textarea rows={4} value={f.banner[brand].details} onChange={(e) => setBanner('details', e.target.value)} /></label>
        <div className="pr-edit-pics">
          {f.banner[brand].images.map((ref) => (
            <div key={ref} className="pr-pic small">
              <Picture src={ref} />
              <button className="pr-x" onClick={() => setBanner('images', f.banner[brand].images.filter((x) => x !== ref))} aria-label="Remove poster">✕</button>
            </div>
          ))}
          {f.banner[brand].images.length < 6 && (
            <button className="pr-add" onClick={() => fileRef.current.click()} disabled={busy === 'upload'}>{busy === 'upload' ? <><Spin />Uploading…</> : '+ Add poster'}</button>
          )}
          <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { upload(e.target.files); e.target.value = ''; }} />
        </div>
        <div className="tt-row">
          <b style={{ fontSize: 15 }}>Discounts per product</b>
          <span className="muted small">Type % off. Leave blank if the product isn’t on promo.</span>
          <span style={{ marginLeft: 'auto' }} />
          <button className="tt-btn small" style={{ background: '#16a34a' }} onClick={() => setPasting(true)}>Paste from Excel</button>
          <button className="tt-btn ghost small" onClick={addProduct}>+ Product</button>
          <button className="tt-btn ghost small" onClick={clearBrand}>Clear all</button>
        </div>
        <div className="pr-edit-wrap">
          <table className="pr-table edit">
            <thead><tr><th>Product</th><th>Normal %</th><th>{f.doubleLabel || 'Double'} %</th><th>Card</th><th>Home Credit</th><th>Free gift</th><th>Note</th></tr></thead>
            <tbody>
              {Object.entries(f.products[brand]).map(([n, r]) => (
                <tr key={n}>
                  <td><b>{n}</b>{priceOf(n) ? <small className="muted"> {peso(priceOf(n))}</small> : null}</td>
                  <td><input className="pct" inputMode="decimal" value={r.normal} onChange={(e) => setCell(n, 'normal', e.target.value)} /></td>
                  <td><input className="pct" inputMode="decimal" value={r.double} onChange={(e) => setCell(n, 'double', e.target.value)} /></td>
                  <td><input value={r.cc} onChange={(e) => setCell(n, 'cc', e.target.value)} /></td>
                  <td><input value={r.hc} onChange={(e) => setCell(n, 'hc', e.target.value)} /></td>
                  <td><input value={r.gwp} onChange={(e) => setCell(n, 'gwp', e.target.value)} /></td>
                  <td><input value={r.note} onChange={(e) => setCell(n, 'note', e.target.value)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pasting && <PasteExcel products={data.products} brand={brand} doubleLabel={f.doubleLabel} onClose={() => setPasting(false)} onApply={applyPaste} />}
        {err && <div className="error">{err}</div>}
        <div className="tt-row" style={{ justifyContent: 'flex-end' }}>
          <button className="tt-btn ghost" onClick={onClose}>Cancel</button>
          <button className="tt-btn" onClick={trySave} disabled={!!busy}>{busy === 'save' ? <><Spin />Posting…</> : 'Post promo for everyone'}</button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- paste a promo table from Excel ---------------- */
function PasteExcel({ products, brand, doubleLabel, onClose, onApply }) {
  const [text, setText] = useState('');
  const [mapOv, setMapOv] = useState(null);
  const [fix, setFix] = useState({}); // row index → "brand|product" or "skip" or "new"
  const [replace, setReplace] = useState(true);
  const parsed = useMemo(() => (text.trim() ? parsePromoPaste(text, products, brand, mapOv) : null), [text, products, brand, mapOv]);
  const choices = [];
  BRANDS.forEach(([b, label]) => (products[b] || []).forEach((p) => choices.push({ v: b + '|' + p.name, label: label + ' · ' + p.name })));
  const rowsOut = (parsed ? parsed.rows : []).map((r, i) => {
    const c = fix[i];
    if (c === 'skip') return null;
    if (c === 'new') return { ...r, product: r.src };
    if (c) { const [b, n] = c.split('|'); return { ...r, brand: b, product: n }; }
    return r.product ? r : null;
  });
  const ready = rowsOut.filter(Boolean);
  const unmatched = parsed ? parsed.rows.filter((r, i) => !r.product && !fix[i]).length : 0;
  const dh = parsed && parsed.doubleHeader;
  const newDouble = dh && !/^double/i.test(dh) && dh.replace(/\s*%|\s*\(.*\)/g, '').trim() !== doubleLabel ? dh.replace(/\s*%|\s*\(.*\)/g, '').trim() : '';
  const pctTxt = (v) => (v == null ? '—' : v + '%');

  return (
    <div className="px-panel">
      <div className="tt-row">
        <b style={{ fontSize: 16 }}>Paste promo from Excel</b>
        <span className="muted small">In Excel, select the promo table (include the header row), press Ctrl+C, then click below and press Ctrl+V.</span>
        <button className="tt-btn ghost small" style={{ marginLeft: 'auto' }} onClick={onClose}>Close</button>
      </div>
      {!parsed && (
        <textarea className="px-input" autoFocus placeholder="Click here and press Ctrl+V" value={text}
          onChange={(e) => { setText(e.target.value); setMapOv(null); setFix({}); }} />
      )}
      {parsed && (
        <>
          <div className="px-map">
            <span className="muted small">Columns found{parsed.headers.length ? '' : ' (no header row, so they were guessed in order)'}:</span>
            {parsed.map.map((m, i) => (
              <label key={i} className="px-col">
                <small title={parsed.headers[i] || ''}>{parsed.headers[i] || 'Column ' + (i + 1)}</small>
                <select value={m} onChange={(e) => { const nm = parsed.map.slice(); nm[i] = e.target.value; setMapOv(nm); }}>
                  {FIELDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </label>
            ))}
          </div>
          <div className="pr-edit-wrap" style={{ maxHeight: '34vh' }}>
            <table className="pr-table">
              <thead><tr><th>From Excel</th><th>Matches product</th><th>Normal</th><th>Double</th><th>Card</th><th>Home Credit</th><th>Free gift</th><th>Note</th></tr></thead>
              <tbody>
                {parsed.rows.map((r, i) => {
                  const cur = fix[i] || (r.product ? r.brand + '|' + r.product : '');
                  return (
                    <tr key={i} className={!cur ? 'px-miss' : fix[i] === 'skip' ? 'px-skip' : ''}>
                      <td>{r.src}</td>
                      <td>
                        <select className="px-sel" value={cur} onChange={(e) => setFix({ ...fix, [i]: e.target.value })}>
                          {!cur && <option value="">— Not found, pick one —</option>}
                          {choices.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}
                          <option value="new">Add as new product “{r.src}”</option>
                          <option value="skip">Skip this row</option>
                        </select>
                      </td>
                      <td className="num">{pctTxt(r.normal)}</td>
                      <td className="num">{pctTxt(r.double)}</td>
                      <td>{r.cc || '—'}</td><td>{r.hc || '—'}</td><td>{r.gwp || '—'}</td><td>{r.note || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!parsed.rows.length && <div className="pr-warn">No promo rows found. Check that the Product column is set correctly above.</div>}
          {unmatched > 0 && <div className="pr-warn">{unmatched} row{unmatched === 1 ? '' : 's'} didn’t match a product. Pick the right product, add it as new, or skip it.</div>}
          <label className="tt-check"><input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />Clear the old discounts first, so only what’s pasted is on promo</label>
          {newDouble && <div className="muted small">The double day will be renamed “{newDouble}” (from your Excel header).</div>}
          <div className="tt-row" style={{ justifyContent: 'flex-end' }}>
            <button className="tt-btn ghost" onClick={() => { setText(''); setMapOv(null); setFix({}); }}>Paste again</button>
            <button className="tt-btn" style={{ background: '#16a34a' }} disabled={!ready.length} onClick={() => onApply({ rows: ready, replace, doubleLabel: newDouble })}>
              Fill {ready.length} product{ready.length === 1 ? '' : 's'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
