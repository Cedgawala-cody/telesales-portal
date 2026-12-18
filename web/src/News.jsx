import { useEffect, useRef, useState } from 'react';
import { call } from './api.js';
import { Icon, initials, timeAgo, Loader, Spin } from './ui.jsx';

/* ---------------- pictures ----------------
   "drive:ID" pictures are uploaded through the portal and kept private in Drive; the backend
   hands them out only for news posts and promos. Plain https links are shown as they are. */
const imgCache = {};
export function resolveImage(ref) {
  ref = String(ref || '').trim();
  if (!ref) return Promise.resolve('');
  if (!ref.startsWith('drive:')) return Promise.resolve(ref);
  if (!imgCache[ref]) {
    imgCache[ref] = call('publicImage', { ref }).then((r) => r.url).catch((e) => { delete imgCache[ref]; throw e; });
  }
  return imgCache[ref];
}
export function useImage(ref) {
  const [url, setUrl] = useState(() => (ref && !String(ref).startsWith('drive:') ? ref : ''));
  const [state, setState] = useState(ref ? 'loading' : 'none');
  useEffect(() => {
    let alive = true;
    if (!ref) { setUrl(''); setState('none'); return undefined; }
    setState('loading');
    resolveImage(ref).then((u) => { if (alive) { setUrl(u); setState(u ? 'ok' : 'none'); } }).catch(() => { if (alive) setState('error'); });
    return () => { alive = false; };
  }, [ref]);
  return [url, state];
}
export function Picture({ src, alt = '', className = '', fallback = null }) {
  const [url, state] = useImage(src);
  if (state === 'none' || state === 'error') return fallback;
  if (!url) return <div className={'pic-loading ' + className} />;
  return <img className={className} src={url} alt={alt} loading="lazy" />;
}

/* Resize before uploading so pictures load fast for everyone (max 1600 px, JPEG) */
export async function prepareUpload(file, max = 1600) {
  if (!/^image\//.test(file.type)) throw new Error(file.name + ' is not a picture');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Could not read ' + file.name)); i.src = url; });
    const keepPng = file.type === 'image/png' && file.size < 600 * 1024;
    const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
    const g = c.getContext('2d');
    if (!keepPng) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
    g.drawImage(img, 0, 0, c.width, c.height);
    const mime = keepPng ? 'image/png' : 'image/jpeg';
    const dataUrl = c.toDataURL(mime, 0.84);
    return { mime, base64: dataUrl.split(',')[1], preview: dataUrl, name: file.name.replace(/\.[^.]+$/, '') };
  } finally { URL.revokeObjectURL(url); }
}
export async function uploadPicture(api, file) {
  const p = await prepareUpload(file);
  const r = await api('uploadImage', { base64: p.base64, mime: p.mime, name: p.name });
  imgCache[r.ref] = Promise.resolve(p.preview);
  return r.ref;
}

/* ---------------- banner used on cards ---------------- */
export function NewsBanner({ item, big }) {
  const fallback = (
    <div className="banner-fallback">
      <span>{item.Title}</span>
    </div>
  );
  return (
    <div className={'news-banner' + (big ? ' big' : '')}>
      <Picture src={item['Image URL']} fallback={fallback} />
    </div>
  );
}

/* ---------------- full-screen reader ---------------- */
export function NewsReader({ item, list, onClose, onPick, onEdit }) {
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const others = (list || []).filter((n) => n.ID !== item.ID).slice(0, 4);
  return (
    <div className="tt-overlay nr-overlay" onClick={onClose}>
      <div className="tt-panel nr-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={item.Title}>
        <button className="tt-close nr-close" onClick={onClose} aria-label="Close">✕</button>
        <div className={'nr-hero' + (item['Image URL'] ? '' : ' plain')}>
          {item['Image URL']
            ? <Picture src={item['Image URL']} alt={item.Title} fallback={<NewsBanner item={{ ...item, 'Image URL': '' }} />} />
            : <NewsBanner item={item} />}
        </div>
        <div className="nr-body">
          <span className="nr-kicker">NEWS</span>
          <h2>{item.Title}</h2>
          <div className="meta">
            <span className="author"><span className="avatar">{initials(item.Author)}</span>{item.Author || 'Admin'}</span>
            <span className="when"><Icon name="calendar" size={18} />{item.Date}{item.Date ? ' · ' + timeAgo(item.Date) : ''}</span>
            {onEdit && <button className="tt-btn ghost small" style={{ marginLeft: 'auto' }} onClick={() => onEdit(item)}>Edit</button>}
          </div>
          <div className="nr-text">{item.Body}</div>
        </div>
        {others.length > 0 && (
          <div className="nr-more">
            <h4>More news</h4>
            <div className="nr-more-grid">
              {others.map((n) => (
                <button key={n.ID} className="nr-mini" onClick={() => onPick(n)}>
                  <NewsBanner item={n} />
                  <b>{n.Title}</b>
                  <small>{n.Date}</small>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------- News page ---------------- */
const byDate = (a, b) => String(b.Date).localeCompare(String(a.Date)) || String(b['Updated At'] || '').localeCompare(String(a['Updated At'] || ''));

export default function NewsPage({ api, user }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null);
  const [edit, setEdit] = useState(null);
  const isAdmin = user.role === 'admin';
  const load = () => api('list', { table: 'News' }).then((r) => setRows(r.slice().sort(byDate))).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = (rows || []).filter((n) => { const h = (n.Title + ' ' + n.Body + ' ' + n.Author).toLowerCase(); return words.every((w) => h.includes(w)); });
  const [first, ...rest] = shown;

  return (
    <div className="np">
      <div className="np-head">
        <h1><span className="chev-accent">›</span> News</h1>
        <div className="np-tools">
          <div className="input-icon np-search"><Icon name="search" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search news…" /></div>
          {isAdmin && <button className="tt-btn" onClick={() => setEdit({ Date: new Date().toISOString().slice(0, 10), Title: '', Body: '', 'Image URL': '' })}>+ Post news</button>}
        </div>
      </div>
      {error && <div className="error">{error}</div>}
      {!rows && !error && <Loader label="Loading news" />}
      {rows && !shown.length && <div className="muted">{rows.length ? 'No news matches your search.' : 'No news yet.'}</div>}
      {first && (
        <button className="card np-feature" onClick={() => setOpen(first)}>
          <NewsBanner item={first} big />
          <div className="np-fbody">
            <span className="badge-latest">LATEST</span>
            <h2>{first.Title}</h2>
            <p>{first.Body}</p>
            <span className="np-meta">{first.Author || 'Admin'} · {first.Date} · <b>Read more →</b></span>
          </div>
        </button>
      )}
      {rest.length > 0 && (
        <div className="np-grid">
          {rest.map((n) => (
            <button key={n.ID} className="card np-card" onClick={() => setOpen(n)}>
              <NewsBanner item={n} />
              <div className="np-cbody">
                <b>{n.Title}</b>
                <p>{n.Body}</p>
                <small>{n.Author || 'Admin'} · {n.Date}</small>
              </div>
            </button>
          ))}
        </div>
      )}
      {open && <NewsReader item={open} list={rows} onClose={() => setOpen(null)} onPick={setOpen} onEdit={isAdmin ? (n) => { setOpen(null); setEdit(n); } : null} />}
      {edit && <NewsEditor api={api} value={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
    </div>
  );
}

function NewsEditor({ api, value, onClose, onSaved }) {
  const [f, setF] = useState(value);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const fileRef = useRef(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const pick = async (file) => {
    if (!file) return;
    setBusy('upload'); setErr('');
    try { const ref = await uploadPicture(api, file); setF((x) => ({ ...x, 'Image URL': ref })); }
    catch (e) { setErr(e.message); }
    setBusy('');
  };
  const save = async () => {
    if (!f.Title.trim() || !f.Body.trim()) { setErr('Add a title and the full news text.'); return; }
    setBusy('save'); setErr('');
    const row = { Date: f.Date, Title: f.Title, Body: f.Body, 'Image URL': f['Image URL'] || '' };
    try {
      if (value.ID) await api('update', { table: 'News', id: value.ID, row });
      else await api('create', { table: 'News', row });
      onSaved();
    } catch (e) { setErr(e.message); setBusy(''); }
  };
  const remove = async () => {
    if (!window.confirm('Delete “' + value.Title + '”?')) return;
    setBusy('save');
    try { await api('remove', { table: 'News', id: value.ID }); onSaved(); } catch (e) { setErr(e.message); setBusy(''); }
  };
  return (
    <div className="tt-overlay center" onClick={onClose}>
      <div className="tt-dialog wide" onClick={(e) => e.stopPropagation()}>
        <h2>{value.ID ? 'Edit news' : 'Post news'}</h2>
        <div
          className={'np-drop' + (f['Image URL'] ? ' has' : '')}
          onClick={() => fileRef.current.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files[0]); }}
        >
          {f['Image URL']
            ? <Picture src={f['Image URL']} fallback={<span className="muted">Picture link could not be shown</span>} />
            : <span><Icon name="image" /> {busy === 'upload' ? <><Spin />Uploading…</> : 'Click or drop a picture here (optional)'}</span>}
          {busy === 'upload' && f['Image URL'] && <span className="np-up"><Spin />Uploading…</span>}
        </div>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { pick(e.target.files[0]); e.target.value = ''; }} />
        {f['Image URL'] && <div className="tt-row"><button className="tt-btn ghost small" onClick={() => fileRef.current.click()}>Change picture</button><button className="tt-btn ghost small danger" onClick={() => setF({ ...f, 'Image URL': '' })}>Remove picture</button></div>}
        <div className="tt-row">
          <label className="tt-field grow">TITLE<input value={f.Title} onChange={set('Title')} autoFocus /></label>
          <label className="tt-field">DATE<input type="date" value={f.Date || ''} onChange={set('Date')} /></label>
        </div>
        <label className="tt-field">FULL NEWS<textarea rows={9} value={f.Body} onChange={set('Body')} /></label>
        {err && <div className="error">{err}</div>}
        <div className="tt-row" style={{ justifyContent: 'flex-end' }}>
          {value.ID && <button className="tt-btn ghost danger" style={{ marginRight: 'auto' }} onClick={remove} disabled={!!busy}>Delete</button>}
          <button className="tt-btn ghost" onClick={onClose}>Cancel</button>
          <button className="tt-btn" onClick={save} disabled={!!busy}>{busy === 'save' ? <><Spin />Saving…</> : value.ID ? 'Save changes' : 'Post'}</button>
        </div>
      </div>
    </div>
  );
}
