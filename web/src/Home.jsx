import { useEffect, useState } from 'react';
import { call, setToken, DEMO } from './api.js';
import { APP_NAME } from './config.js';
import { LogoPill, SectionTitle, Icon, timeAgo, initials, Loader, Spin } from './ui.jsx';
import { NewsBanner, NewsReader } from './News.jsx';
export { NewsBanner };

export function FeaturedNews({ item, onOpen }) {
  if (!item) return <div className="card empty-news">No announcements yet.</div>;
  return (
    <article className={'card featured' + (onOpen ? ' clickable' : '')} onClick={onOpen ? () => onOpen(item) : undefined}>
      <span className="badge-latest">LATEST</span>
      <NewsBanner item={item} big />
      <div className="featured-body">
        <h3>{item.Title}</h3>
        <p className="excerpt">{item.Body}</p>
        <div className="meta">
          <span className="author"><span className="avatar">{initials(item.Author)}</span>{item.Author || 'Admin'}</span>
          <span className="when"><Icon name="calendar" size={18} />{timeAgo(item.Date)}</span>
        </div>
      </div>
    </article>
  );
}

function LoginPanel({ onLogin, notice }) {
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState(notice || '');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const res = await call('login', { username, pin, remember });
      setToken(res.token);
      onLogin();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <aside className="card login-panel">
      <SectionTitle>Login</SectionTitle>
      <form onSubmit={submit}>
        <label>Username</label>
        <div className="input-icon">
          <Icon name="user" />
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
        </div>
        <label>PIN</label>
        <div className="input-icon">
          <Icon name="lock" />
          <input type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} autoComplete="current-password" required />
        </div>
        <p className="forgot">Forgot your PIN? Ask your admin to reset it.</p>
        <label className="check">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          Keep me logged in for 30 days
        </label>
        {error && <div className="error">{error}</div>}
        <button className="btn-red" disabled={busy}>{busy ? <><Spin />LOGGING IN…</> : 'LOGIN'}</button>
      </form>
      {DEMO && (
        <div className="demo-note">
          <div className="divider"><span>DEMO MODE</span></div>
          <p>Admin: <b>admin</b> / <b>1234</b> · Agent: <b>agent</b> / <b>1111</b></p>
        </div>
      )}
    </aside>
  );
}

export default function Home({ onLogin, notice }) {
  const [news, setNews] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const [open, setOpen] = useState(null);

  useEffect(() => {
    call('publicNews').then(setNews).catch(() => setNews([]));
  }, []);

  const [latest, ...older] = news || [];

  return (
    <div className="home">
      <header className="topbar">
        <div className="topbar-title">{APP_NAME}</div>
        <div className="top-center">
          <div className="top-tab" />
          <LogoPill />
        </div>
      </header>
      <main className="home-grid">
        <section>
          <SectionTitle size="xl" right={older.length > 0 && (
            <button className="link-more" onClick={() => setShowAll((s) => !s)}>
              {showAll ? 'Show less' : 'View all news'} <Icon name="arrow" />
            </button>
          )}>Latest News</SectionTitle>
          {news === null ? <div className="card"><Loader label="Loading news" /></div> : <FeaturedNews item={latest} onOpen={setOpen} />}
          {showAll && (
            <div className="news-list">
              {older.map((n) => (
                <article key={n.ID} className="card news-item clickable" onClick={() => setOpen(n)}>
                  <NewsBanner item={n} />
                  <div>
                    <h4>{n.Title}</h4>
                    <p>{n.Body}</p>
                    <span className="when small"><Icon name="calendar" size={16} />{timeAgo(n.Date)} · {n.Author}</span>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
        <LoginPanel onLogin={onLogin} notice={notice} />
      </main>
      {open && <NewsReader item={open} list={news} onClose={() => setOpen(null)} onPick={setOpen} />}
    </div>
  );
}
