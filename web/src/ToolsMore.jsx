import { useEffect, useMemo, useRef, useState } from 'react';
import { promoForQuote } from './Promos.jsx';
import { Loader, Spin } from './ui.jsx';

/* ---------------- Quotation Maker + Customer Information Form ----------------
   Their page code and data (prices, photos, blank forms) live in the portal backend
   (QuotePage.html / CifPage.html + data files). The page runs in a same-site frame so its
   styles stay separate from the portal's, and Print only prints the quotation. */
const pageCache = {};
export const clearToolCache = (name) => { delete pageCache[name]; };
const safeJson = (o) => JSON.stringify(o).replace(/</g, '\\u003c');
const FRAME_CSS = `
html[data-theme=dark]{--bg:transparent;--card:#0b1424;--line:#1c2f4d;--raised:#111a2b;--field:#08111f;--hover:#16233a;
  --brand:#0096D7;--brand-2:#2aa7e1;--brand-soft:#0f2236;--ink:#e6eaf0;--muted:#8fa3bf;--sub:#c4ccd7}
html,body{background:transparent!important}
body{font-family:Inter,system-ui,sans-serif}
.wrap{max-width:none!important;padding:0 0 30px!important;margin:0!important}
.pagehead{display:none!important}
.card{border-radius:16px}
/* Karofi / Livotec brand picker */
.q-brands{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-bottom:14px}
.q-brand{position:relative;display:flex;align-items:center;gap:14px;min-width:0;padding:14px 52px 14px 16px;border-radius:16px;border:1.5px solid #1c2f4d;background:#0b1424;color:#c4ccd7;
  font:inherit;font-size:18px;font-weight:800;text-align:left;cursor:pointer;overflow:hidden;transition:transform .18s cubic-bezier(.22,.8,.24,1),border-color .2s,background .2s,box-shadow .2s}
.q-brand:hover{transform:translateY(-2px);border-color:#2a4b78;box-shadow:0 10px 24px rgba(0,0,0,.35)}
.q-brand:active{transform:scale(.98)}
.q-brand i{flex:none;width:40px!important;height:40px!important;border-radius:12px!important;display:grid;place-items:center;box-shadow:inset 0 0 0 2px rgba(255,255,255,.12)}
.q-brand i::after{content:'';width:12px;height:12px;border-radius:50%;background:rgba(255,255,255,.9)}
.q-brand span{display:flex;flex-direction:column;gap:2px;line-height:1.2;min-width:0;flex:1}
.q-brand small{display:block;font-weight:500;font-size:12.5px;color:#8fa3bf;letter-spacing:0}
.q-brand::after{content:'';flex:none;position:absolute;right:16px;top:50%;width:20px;height:20px;margin-top:-10px;border-radius:50%;border:2px solid #2a3f60;transition:all .2s}
.q-brand.on{color:#fff}
.q-brand.on small{color:#b9cbe0}
.q-brand.on::after{border-color:currentColor;background:radial-gradient(circle,#fff 0 4px,transparent 5px)}
.q-brand[data-b="karofi"].on{border-color:#0096D7;background:linear-gradient(135deg,#0c3352,#0b1424 75%);box-shadow:0 0 0 3px rgba(0,150,215,.18)}
.q-brand[data-b="karofi"].on::after{background:radial-gradient(circle,#fff 0 4px,#0096D7 5px);border-color:#0096D7}
.q-brand[data-b="livotec"].on{border-color:#14b8a6;background:linear-gradient(135deg,#0b3a3a,#0b1424 75%);box-shadow:0 0 0 3px rgba(20,184,166,.18)}
.q-brand[data-b="livotec"].on::after{background:radial-gradient(circle,#fff 0 4px,#14b8a6 5px);border-color:#14b8a6}
@media (max-width:640px){.q-brands{grid-template-columns:1fr}}
@media (max-width:520px){.q-brand{padding-right:44px}.q-brand i{width:34px!important;height:34px!important}}
@media print{.wrap{padding:0!important}#view-quote .q-brands{display:none!important}}
`;

function buildDoc(r) {
  const html = r.html.replace(/(<section class="view" id="view-(?:quote|cif)")\s+hidden>/, '$1>');
  const data = '<script>window.APP_VERSION="portal";window.QDATA=' + safeJson(r.qdata) + ';'
    + (r.qimg ? 'window.QIMG=' + safeJson(r.qimg) + ';' : '')
    + (r.cifimg ? 'window.CIFIMG=' + safeJson(r.cifimg) + ';' : '')
    + (promoForQuote(r.promo) ? 'window.PROMO_LIVE=' + safeJson(promoForQuote(r.promo)) + ';' : '')
    + 'window.TT_ROUTES=function(o,d){return parent.__ttRoutes(o,d)};<\/script>';
  return '<!doctype html><html lang="en" data-theme="dark"><head><meta charset="utf-8">'
    + '<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">'
    + '<style>' + r.css + '</style><style>' + FRAME_CSS + '</style></head><body>'
    + '<div class="wrap">' + data + html + '</div>'
    + '<div class="toast" id="toast"></div><textarea class="copybox" id="copybox" aria-hidden="true"></textarea></body></html>';
}

export function LegacyTool({ name, api }) {
  const [doc, setDoc] = useState(null);
  const [error, setError] = useState('');
  const frame = useRef(null);

  useEffect(() => {
    window.__ttRoutes = (origin, destination) => api('toolRoutes', { origin, destination })
      .then((r) => ({ ok: true, routes: r.routes }))
      .catch((e) => ({ ok: false, error: e.message }));
    let alive = true;
    setDoc(null); setError('');
    (pageCache[name] ? Promise.resolve(pageCache[name]) : api('toolPage', { name }).then((r) => (pageCache[name] = r)))
      .then((r) => { if (alive) setDoc(buildDoc(r)); })
      .catch((e) => { if (alive) setError(e.message); });
    return () => { alive = false; };
  }, [name]); // eslint-disable-line react-hooks/exhaustive-deps

  // Grow the frame to fit its page so there is a single scrollbar
  useEffect(() => {
    if (!doc) return undefined;
    const f = frame.current;
    let ro = null;
    const fit = () => {
      try {
        const b = f.contentDocument && f.contentDocument.body;
        if (b) f.style.height = Math.max(600, b.scrollHeight + 10) + 'px';
      } catch { /* ignore */ }
    };
    const onLoad = () => {
      fit();
      try { ro = new ResizeObserver(fit); ro.observe(f.contentDocument.body); } catch { /* ignore */ }
    };
    f.addEventListener('load', onLoad);
    const t = setInterval(fit, 1500);
    return () => { f.removeEventListener('load', onLoad); clearInterval(t); if (ro) ro.disconnect(); };
  }, [doc]);

  if (error) return <div className="error">{error}</div>;
  if (!doc) return <Loader label={'Loading ' + (name === 'quote' ? 'Quotation Maker' : 'Customer Information Form') + ' (a few seconds the first time)'} />;
  return <iframe ref={frame} className="tt-legacy" title={name} srcDoc={doc} allow="clipboard-write" />;
}

/* ---------------- shared helpers ---------------- */
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall back */ }
  try {
    const t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.appendChild(t); t.select(); const ok = document.execCommand('copy'); t.remove(); return ok;
  } catch { return false; }
}
function useToast() {
  const [msg, setMsg] = useState('');
  useEffect(() => { if (!msg) return undefined; const t = setTimeout(() => setMsg(''), 2600); return () => clearTimeout(t); }, [msg]);
  return [msg, setMsg];
}
const BRANDS = ['Karofi', 'Livotec', 'General'];
const norm = (s) => String(s || '').toLowerCase();

/* ---------------- Spiels ---------------- */
export function Spiels({ api, user }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [brand, setBrand] = useState('All');
  const [tag, setTag] = useState('');
  const [onlyTop, setOnlyTop] = useState(false);
  const [open, setOpen] = useState({});
  const [edit, setEdit] = useState(null);
  const [toast, setToast] = useToast();

  const load = () => api('spiels').then((r) => setItems(r.items)).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const inBrand = useMemo(() => (items || []).filter((s) => brand === 'All' || s.brand === brand), [items, brand]);
  const tags = useMemo(() => {
    const c = {};
    inBrand.forEach((s) => (s.tags || []).forEach((t) => { c[t] = (c[t] || 0) + 1; }));
    return Object.entries(c).sort((a, b) => b[1] - a[1]);
  }, [inBrand]);
  const shown = useMemo(() => {
    const words = norm(q).split(/\s+/).filter(Boolean);
    return inBrand
      .filter((s) => !tag || (s.tags || []).includes(tag))
      .filter((s) => !onlyTop || s.mostUsed)
      .filter((s) => { const hay = norm(s.title + ' ' + s.body + ' ' + (s.tags || []).join(' ')); return words.every((w) => hay.includes(w)); })
      .sort((a, b) => (b.mostUsed ? 1 : 0) - (a.mostUsed ? 1 : 0) || String(a.title).localeCompare(String(b.title)));
  }, [inBrand, tag, onlyTop, q]);

  const copy = async (s) => setToast((await copyText(s.body)) ? 'Copied “' + s.title + '”. Paste it in the chat.' : 'Could not copy');
  const remove = async (s) => {
    if (!window.confirm('Delete the spiel “' + s.title + '” for everyone?')) return;
    try { await api('spielDelete', { id: s.id }); setItems((l) => l.filter((x) => x.id !== s.id)); setToast('Spiel deleted'); }
    catch (e) { setToast(e.message); }
  };
  const save = async (form) => {
    const spiel = { ...form, tags: String(form.tagsText || '').split(',').map((t) => t.trim()).filter(Boolean) };
    delete spiel.tagsText;
    const r = await api('spielSave', { spiel });
    setItems((l) => [r.item, ...(l || []).filter((x) => x.id !== r.item.id)]);
    setEdit(null); setToast('Spiel saved for the whole team');
  };

  if (error) return <div className="error">{error}</div>;
  return (
    <div className="tt-col">
      <div className="tt-row">
        <label className="tt-field grow">SEARCH<input value={q} placeholder="Search by title, words in the reply, or tag…" onChange={(e) => setQ(e.target.value)} autoFocus /></label>
        <button className="tt-btn" style={{ alignSelf: 'flex-end', background: '#ec4899' }} onClick={() => setEdit({ title: '', brand: brand === 'All' ? 'Karofi' : brand, tagsText: tag, body: '', mostUsed: false, note: '' })}>+ Add spiel</button>
      </div>
      <div className="tt-row">
        {['All', ...BRANDS].map((b) => <button key={b} className={'tt-chip' + (brand === b ? ' on' : '')} style={brand === b ? { background: '#ec4899' } : null} onClick={() => { setBrand(b); setTag(''); }}>{b}</button>)}
        <span className="tt-divider" />
        <button className={'tt-chip' + (onlyTop ? ' on' : '')} style={onlyTop ? { background: '#f59e0b' } : null} onClick={() => setOnlyTop(!onlyTop)}>★ Most used</button>
      </div>
      <div className="tt-row tt-tags">
        <button className={'tt-tag' + (!tag ? ' on' : '')} onClick={() => setTag('')}>All tags <small>{inBrand.length}</small></button>
        {tags.map(([t, n]) => <button key={t} className={'tt-tag' + (tag === t ? ' on' : '')} onClick={() => setTag(tag === t ? '' : t)}>{t} <small>{n}</small></button>)}
      </div>
      {!items && <Loader label="Loading spiels" />}
      {items && <div className="muted small">{shown.length} of {items.length} spiels</div>}
      <div className="tt-spiels">
        {shown.map((s) => {
          const long = s.body.length > 360;
          return (
            <div key={s.id} className="tt-spiel">
              <div className="tt-spiel-h">
                <b>{s.mostUsed && <span className="star" title="Most used">★</span>}{s.title}</b>
                <span className={'tt-brand ' + norm(s.brand)}>{s.brand}</span>
              </div>
              <div className={'tt-spiel-b' + (long && !open[s.id] ? ' clamp' : '')}>{s.body}</div>
              {long && <button className="tt-more" onClick={() => setOpen((o) => ({ ...o, [s.id]: !o[s.id] }))}>{open[s.id] ? 'Show less' : 'Show all'}</button>}
              {s.note && <div className="tt-note">⚠ {s.note}</div>}
              <div className="tt-spiel-f">
                <div className="tt-row">{(s.tags || []).map((t) => <button key={t} className="tt-hash" onClick={() => setTag(t)}>#{t}</button>)}</div>
                <div className="tt-row" style={{ marginLeft: 'auto' }}>
                  <button className="tt-btn small" onClick={() => copy(s)}>Copy</button>
                  <button className="tt-btn ghost small" onClick={() => setEdit({ ...s, tagsText: (s.tags || []).join(', ') })}>Edit</button>
                  <button className="tt-btn ghost small danger" onClick={() => remove(s)}>Delete</button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {items && !shown.length && <div className="muted">No spiels match. Try other words, or clear the tag filter.</div>}
      {edit && <SpielDialog value={edit} onClose={() => setEdit(null)} onSave={save} />}
      {toast && <div className="tt-toast">{toast}</div>}
    </div>
  );
}

function SpielDialog({ value, onClose, onSave }) {
  const [f, setF] = useState(value);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const submit = async () => { setBusy(true); setErr(''); try { await onSave(f); } catch (e) { setErr(e.message); setBusy(false); } };
  return (
    <div className="tt-overlay center" onClick={onClose}>
      <div className="tt-dialog" onClick={(e) => e.stopPropagation()}>
        <h2>{value.id ? 'Edit spiel' : 'New spiel'}</h2>
        <div className="tt-row">
          <label className="tt-field grow">TITLE<input value={f.title} onChange={set('title')} autoFocus /></label>
          <label className="tt-field">BRAND<select value={f.brand} onChange={set('brand')}>{BRANDS.map((b) => <option key={b}>{b}</option>)}</select></label>
        </div>
        <label className="tt-field">TAGS (comma separated)<input value={f.tagsText} onChange={set('tagsText')} placeholder="Greeting, Pricing" /></label>
        <label className="tt-field">SPIEL<textarea rows={10} value={f.body} onChange={set('body')} /></label>
        <label className="tt-field">NOTE FOR THE TEAM (optional)<input value={f.note || ''} onChange={set('note')} /></label>
        <label className="tt-check"><input type="checkbox" checked={!!f.mostUsed} onChange={set('mostUsed')} />Most used</label>
        {err && <div className="error">{err}</div>}
        <div className="tt-row" style={{ justifyContent: 'flex-end' }}>
          <button className="tt-btn ghost" onClick={onClose}>Cancel</button>
          <button className="tt-btn" onClick={submit} disabled={busy}>{busy ? <><Spin />Saving…</> : 'Save for everyone'}</button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Images ---------------- */
function b64ToBlob(b64, mime) {
  const bin = atob(b64), arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}
function loadImage(url) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
}
async function toPng(blob) {
  if (blob.type === 'image/png') return blob;
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImage(url);
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    return await new Promise((r) => c.toBlob(r, 'image/png'));
  } finally { URL.revokeObjectURL(url); }
}

export function Images({ api }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [brand, setBrand] = useState('All');
  const [tag, setTag] = useState('');
  const [busy, setBusy] = useState('');
  const [edit, setEdit] = useState(null);
  const [toast, setToast] = useToast();
  const fileRef = useRef(null);
  const full = useRef({});

  useEffect(() => { api('images').then((r) => setItems(r.items)).catch((e) => setError(e.message)); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const inBrand = useMemo(() => (items || []).filter((s) => brand === 'All' || s.brand === brand), [items, brand]);
  const tags = useMemo(() => {
    const c = {};
    inBrand.forEach((s) => (s.tags || []).forEach((t) => { c[t] = (c[t] || 0) + 1; }));
    return Object.entries(c).sort((a, b) => b[1] - a[1]);
  }, [inBrand]);
  const shown = useMemo(() => {
    const words = norm(q).split(/\s+/).filter(Boolean);
    return inBrand.filter((s) => !tag || (s.tags || []).includes(tag))
      .filter((s) => { const hay = norm(s.title + ' ' + (s.tags || []).join(' ') + ' ' + (s.keywords || '')); return words.every((w) => hay.includes(w)); })
      .sort((a, b) => (b.updated || 0) - (a.updated || 0));
  }, [inBrand, tag, q]);

  const getBlob = async (it) => {
    if (!full.current[it.id]) {
      const r = await api('imageData', { id: it.id });
      full.current[it.id] = b64ToBlob(r.data, r.mime);
    }
    return full.current[it.id];
  };
  const copy = async (it) => {
    setBusy(it.id);
    try {
      const png = await toPng(await getBlob(it));
      await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': png })]);
      setToast('Image copied. Paste it in the chat (Ctrl+V).');
    } catch (e) { setToast('Could not copy the image here. Use Download instead.'); }
    setBusy('');
  };
  const download = async (it) => {
    setBusy(it.id);
    try {
      const blob = await getBlob(it);
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
      a.download = it.title.replace(/[\\/:*?"<>|]+/g, ' ') + '.' + (blob.type.split('/')[1] === 'jpeg' ? 'jpg' : blob.type.split('/')[1]);
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } catch (e) { setToast(e.message); }
    setBusy('');
  };
  const remove = async (it) => {
    if (!window.confirm('Delete “' + it.title + '” for everyone? The file goes to the Drive trash.')) return;
    try { await api('imageDelete', { id: it.id }); setItems((l) => l.filter((x) => x.id !== it.id)); setToast('Image deleted'); }
    catch (e) { setToast(e.message); }
  };

  const upload = async (files) => {
    for (const file of [...files]) {
      if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) { setToast(file.name + ' is not a PNG, JPEG, WebP or GIF'); continue; }
      if (file.size > 8 * 1024 * 1024) { setToast(file.name + ' is over 8 MB'); continue; }
      setBusy('upload');
      try {
        const buf = await file.arrayBuffer();
        const hashBuf = await crypto.subtle.digest('SHA-256', buf);
        const hash = [...new Uint8Array(hashBuf)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 40);
        const url = URL.createObjectURL(file);
        const img = await loadImage(url);
        const s = Math.min(1, 360 / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        const thumb = c.toDataURL('image/jpeg', 0.72);
        URL.revokeObjectURL(url);
        let bin = ''; const bytes = new Uint8Array(buf);
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        const title = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
        const r = await api('imageAdd', { meta: { title, brand: brand === 'All' ? 'Karofi' : brand, tags: tag ? [tag] : [], mime: file.type, w: img.naturalWidth, h: img.naturalHeight, hash, thumb }, base64: btoa(bin) });
        if (r.duplicate) setToast('Already in the library as “' + r.item.title + '”');
        else { setItems((l) => [r.item, ...(l || [])]); setEdit(r.item); }
      } catch (e) { setToast(e.message); }
    }
    setBusy('');
  };
  const saveMeta = async (f) => {
    const r = await api('imageUpdate', { id: f.id, meta: { title: f.title, brand: f.brand, keywords: f.keywords, tags: String(f.tagsText || '').split(',').map((t) => t.trim()).filter(Boolean) } });
    setItems((l) => l.map((x) => (x.id === r.item.id ? r.item : x)));
    setEdit(null); setToast('Saved');
  };

  if (error) return <div className="error">{error}</div>;
  return (
    <div className="tt-col">
      <div className="tt-row">
        <label className="tt-field grow">SEARCH<input value={q} placeholder="Search images by title, tag or keyword…" onChange={(e) => setQ(e.target.value)} autoFocus /></label>
        <button className="tt-btn" style={{ alignSelf: 'flex-end', background: '#06b6d4' }} onClick={() => fileRef.current.click()} disabled={busy === 'upload'}>{busy === 'upload' ? <><Spin />Uploading…</> : '+ Upload images'}</button>
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden onChange={(e) => { upload(e.target.files); e.target.value = ''; }} />
      </div>
      <div className="tt-row">
        {['All', ...BRANDS].map((b) => <button key={b} className={'tt-chip' + (brand === b ? ' on' : '')} style={brand === b ? { background: '#06b6d4' } : null} onClick={() => { setBrand(b); setTag(''); }}>{b}</button>)}
      </div>
      <div className="tt-row tt-tags">
        <button className={'tt-tag' + (!tag ? ' on' : '')} onClick={() => setTag('')}>All tags <small>{inBrand.length}</small></button>
        {tags.map(([t, n]) => <button key={t} className={'tt-tag' + (tag === t ? ' on' : '')} onClick={() => setTag(tag === t ? '' : t)}>{t} <small>{n}</small></button>)}
      </div>
      {!items && <Loader label="Loading images" />}
      <div className="tt-images">
        {shown.map((it) => (
          <div key={it.id} className="tt-img">
            <div className="pic">{it.thumb ? <img src={it.thumb} alt={it.title} loading="lazy" /> : <span className="muted small">No preview</span>}</div>
            <div className="meta">
              <b title={it.title}>{it.title}</b>
              <small>{it.brand}{(it.tags || []).length ? ' · #' + it.tags.join(' #') : ''}</small>
            </div>
            <div className="tt-row acts">
              <button className="tt-btn small" onClick={() => copy(it)} disabled={busy === it.id}>{busy === it.id ? <Spin /> : 'Copy'}</button>
              <button className="tt-btn ghost small" onClick={() => download(it)} disabled={busy === it.id}>Download</button>
              <button className="tt-btn ghost small" onClick={() => setEdit(it)}>Edit</button>
              <button className="tt-btn ghost small danger" onClick={() => remove(it)} title="Delete">✕</button>
            </div>
          </div>
        ))}
      </div>
      {items && !shown.length && <div className="muted">No images match.</div>}
      {edit && <ImageDialog value={edit} onClose={() => setEdit(null)} onSave={saveMeta} />}
      {toast && <div className="tt-toast">{toast}</div>}
    </div>
  );
}

function ImageDialog({ value, onClose, onSave }) {
  const [f, setF] = useState({ ...value, tagsText: (value.tags || []).join(', '), keywords: value.keywords || '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async () => { setBusy(true); setErr(''); try { await onSave(f); } catch (e) { setErr(e.message); setBusy(false); } };
  return (
    <div className="tt-overlay center" onClick={onClose}>
      <div className="tt-dialog" onClick={(e) => e.stopPropagation()}>
        <h2>Image details</h2>
        {value.thumb && <img className="tt-dlg-img" src={value.thumb} alt="" />}
        <div className="tt-row">
          <label className="tt-field grow">TITLE<input value={f.title} onChange={set('title')} autoFocus /></label>
          <label className="tt-field">BRAND<select value={f.brand} onChange={set('brand')}>{BRANDS.map((b) => <option key={b}>{b}</option>)}</select></label>
        </div>
        <label className="tt-field">TAGS (comma separated)<input value={f.tagsText} onChange={set('tagsText')} placeholder="Promo, Price card" /></label>
        <label className="tt-field">KEYWORDS (helps search)<input value={f.keywords} onChange={set('keywords')} /></label>
        {err && <div className="error">{err}</div>}
        <div className="tt-row" style={{ justifyContent: 'flex-end' }}>
          <button className="tt-btn ghost" onClick={onClose}>Close</button>
          <button className="tt-btn" onClick={submit} disabled={busy}>{busy ? <><Spin />Saving…</> : 'Save'}</button>
        </div>
      </div>
    </div>
  );
}
