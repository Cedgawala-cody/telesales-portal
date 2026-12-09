import { useEffect, useState } from 'react';
import { call, getToken, clearToken, SessionExpired } from './api.js';
import Home from './Home.jsx';
import Portal from './Portal.jsx';

export default function App() {
  const [schema, setSchema] = useState(null);
  const [booting, setBooting] = useState(!!getToken());
  const [notice, setNotice] = useState('');

  const loadSchema = async () => {
    try {
      setSchema(await call('schema'));
    } catch (e) {
      clearToken();
      setSchema(null);
      if (e instanceof SessionExpired) setNotice(e.message);
    } finally {
      setBooting(false);
    }
  };

  useEffect(() => { if (getToken()) loadSchema(); }, []);

  const logout = async () => {
    try { await call('logout'); } catch { /* ignore */ }
    clearToken();
    setSchema(null);
    window.location.hash = '';
  };

  const onExpired = (msg) => { clearToken(); setSchema(null); setNotice(msg); };

  if (booting) return <div className="boot"><div className="spinner" /></div>;
  if (!schema) return <Home onLogin={() => { setNotice(''); setBooting(true); loadSchema(); }} notice={notice} />;
  return <Portal schema={schema} onLogout={logout} onExpired={onExpired} refreshSchema={loadSchema} />;
}
