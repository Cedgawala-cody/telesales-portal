import { API_URL } from './config.js';
import { demoCall } from './demo.js';

export const DEMO = !API_URL;
const TOKEN_KEY = 'tsp_token';

// The login is kept in localStorage, which every tab of this site shares, so a new tab stays logged in.
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  del: (k) => { try { localStorage.removeItem(k); } catch { /* ignore */ } try { sessionStorage.removeItem(k); } catch { /* ignore */ } },
};
export const getToken = () => store.get(TOKEN_KEY) || (() => { try { return sessionStorage.getItem(TOKEN_KEY); } catch { return null; } })();
export const setToken = (t) => { clearToken(); store.set(TOKEN_KEY, t); };
export const clearToken = () => store.del(TOKEN_KEY);

export class SessionExpired extends Error {}

/** Calls the Apps Script API. text/plain avoids the CORS preflight Apps Script can't answer. */
export async function call(action, payload = {}) {
  const body = { action, payload, token: getToken() };
  let res;
  if (DEMO) {
    res = await demoCall(body);
  } else {
    const r = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
    });
    res = await r.json();
  }
  if (!res.ok) {
    if (res.error === 'SESSION_EXPIRED') {
      clearToken();
      throw new SessionExpired('Your session expired. Please log in again.');
    }
    throw new Error(res.error || 'Something went wrong');
  }
  return res.data;
}
