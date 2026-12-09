import { API_URL } from './config.js';
import { demoCall } from './demo.js';

export const DEMO = !API_URL;
const TOKEN_KEY = 'tsp_token';

export const getToken = () => localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
export const setToken = (t, remember) => {
  clearToken();
  (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, t);
};
export const clearToken = () => {
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
};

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
