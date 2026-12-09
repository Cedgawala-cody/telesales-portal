// Small shared pieces: icons, headings, helpers.
import { useState } from 'react';
import { APP_NAME } from './config.js';

// Logos live in web/public/logos/ — replace karofi.png and livotec.png with your files.
const logo = (f) => import.meta.env.BASE_URL + 'logos/' + f;
function Logo({ file, alt }) {
  const [ok, setOk] = useState(true);
  return ok
    ? <img className="brand-logo" src={logo(file)} alt={alt} onError={() => setOk(false)} />
    : <span className="brand-logo-text">{alt}</span>;
}
export const LogoPill = () => (
  <div className="logo-pill">
    <Logo file="karofi.png" alt="Karofi" />
    <i className="logo-sep" />
    <Logo file="livotec.png" alt="Livotec" />
  </div>
);

export const BrandLogos = ({ compact }) => (
  <div className={'brand' + (compact ? ' compact' : '')} title={APP_NAME}>
    <div className="logo-pill">
      <Logo file="karofi.png" alt="Karofi" />
      <i className="logo-sep" />
      <Logo file="livotec.png" alt="Livotec" />
    </div>
    <span className="brand-name"><span>{APP_NAME}</span></span>
  </div>
);
export const Chevron = () => (
  <svg className="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.6 3.5 7 5.1l6.9 6.9L7 18.9l1.6 1.6L17 12z" /></svg>
);

export const SectionTitle = ({ children, right, size }) => (
  <div className={'section-title ' + (size || '')}>
    <h2><Chevron />{children}</h2>
    {right}
  </div>
);

const paths = {
  user: 'M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Zm0 2c-4.4 0-8 2.2-8 5v2h16v-2c0-2.8-3.6-5-8-5Z',
  lock: 'M17 9h-1V7a4 4 0 0 0-8 0v2H7a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2Zm-5 8a2 2 0 1 1 0-4 2 2 0 0 1 0 4Zm2-8h-4V7a2 2 0 1 1 4 0Z',
  calendar: 'M7 2h2v2h6V2h2v2h3v18H4V4h3V2Zm11 8H6v10h12V10ZM8 12h2v2H8v-2Zm4 0h2v2h-2v-2Zm4 0h2v2h-2v-2Zm-8 4h2v2H8v-2Zm4 0h2v2h-2v-2Z',
  arrow: 'M13.2 5.3 11.8 6.7 16.1 11H4v2h12.1l-4.3 4.3 1.4 1.4L20 12z',
  home: 'M12 3 2 11h3v10h6v-6h2v6h6V11h3z',
  table: 'M3 4h18v16H3V4Zm2 4v4h6V8H5Zm8 0v4h6V8h-6Zm-8 6v4h6v-4H5Zm8 0v4h6v-4h-6Z',
  news: 'M4 4h13v14a2 2 0 0 0 2 2H6a2 2 0 0 1-2-2V4Zm15 4h2v10a2 2 0 0 1-4 0V8h2ZM7 7v4h7V7H7Zm0 6v2h7v-2H7Z',
  users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm8 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM9 13c-4 0-7 2-7 4.5V20h14v-2.5C16 15 13 13 9 13Zm8 0c-.6 0-1.2.1-1.7.2A5.4 5.4 0 0 1 18 17.5V20h4v-2.5c0-2.5-2.2-4.5-5-4.5Z',
  key: 'M7 14a3 3 0 1 1 0-6 3 3 0 0 1 0 6Zm5.6-4A6 6 0 1 0 12.6 14H16v3h3v-3h2v-4h-8.4Z',
  out: 'M10 17l1.4-1.4L8.8 13H20v-2H8.8l2.6-2.6L10 7l-5 5 5 5ZM4 3h8v2H4v14h8v2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z',
  plus: 'M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z',
  search: 'M10 3a7 7 0 0 1 5.6 11.2l4.6 4.6-1.4 1.4-4.6-4.6A7 7 0 1 1 10 3Zm0 2a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z',
  menu: 'M3 6h18v2H3V6Zm0 5h18v2H3v-2Zm0 5h18v2H3v-2Z',
  cart: 'M7 18a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm10 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM1 2v2h2l3.6 7.6-1.4 2.4c-.1.3-.2.6-.2 1 0 1.1.9 2 2 2h12v-2H7.4a.25.25 0 0 1-.25-.25l.03-.12.9-1.63h7.45c.75 0 1.41-.41 1.75-1.03l3.58-6.49A1 1 0 0 0 20 4H5.2l-.9-2H1Z',
  sync: 'M12 4V1L8 5l4 4V6a6 6 0 0 1 5.7 7.9l1.5 1.5A8 8 0 0 0 12 4Zm0 14a6 6 0 0 1-5.7-7.9L4.8 8.6A8 8 0 0 0 12 20v3l4-4-4-4v3Z',
  close: 'M6.4 5 5 6.4 10.6 12 5 17.6 6.4 19l5.6-5.6 5.6 5.6 1.4-1.4-5.6-5.6L19 6.4 17.6 5 12 10.6z',
};
export const Icon = ({ name, size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={paths[name]} /></svg>
);

export function timeAgo(dateStr) {
  if (!dateStr) return '';
  const d = new Date(String(dateStr).replace(' ', 'T'));
  if (isNaN(d)) return dateStr;
  const days = Math.floor((Date.now() - d.getTime()) / 86400000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return days + ' days ago';
  if (days < 30) { const w = Math.floor(days / 7); return w + (w === 1 ? ' week ago' : ' weeks ago'); }
  if (days < 365) { const m = Math.floor(days / 30); return m + (m === 1 ? ' month ago' : ' months ago'); }
  return d.toLocaleDateString();
}

export const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0].toUpperCase()).join('');
// Small shared pieces: icons, headings, helpers.
import { useState } from 'react';
import { APP_NAME } from './config.js';

// Logos live in web/public/logos/ — replace karofi.png and livotec.png with your files.
const logo = (f) => import.meta.env.BASE_URL + 'logos/' + f;
function Logo({ file, alt }) {
  const [ok, setOk] = useState(true);
  return ok
    ? <img className="brand-logo" src={logo(file)} alt={alt} onError={() => setOk(false)} />
    : <span className="brand-logo-text">{alt}</span>;
}
export const LogoPill = () => (
  <div className="logo-pill">
    <Logo file="karofi.png" alt="Karofi" />
    <i className="logo-sep" />
    <Logo file="livotec.png" alt="Livotec" />
  </div>
);

export const BrandLogos = ({ compact }) => (
  <div className={'brand' + (compact ? ' compact' : '')} title={APP_NAME}>
    <div className="logo-pill">
      <Logo file="karofi.png" alt="Karofi" />
      <i className="logo-sep" />
      <Logo file="livotec.png" alt="Livotec" />
    </div>
    <span className="brand-name"><span>{APP_NAME}</span></span>
  </div>
);
export const Chevron = () => (
  <svg className="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.6 3.5 7 5.1l6.9 6.9L7 18.9l1.6 1.6L17 12z" /></svg>
);

export const SectionTitle = ({ children, right, size }) => (
  <div className={'section-title ' + (size || '')}>
    <h2><Chevron />{children}</h2>
    {right}
  </div>
);

const paths = {
  user: 'M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Zm0 2c-4.4 0-8 2.2-8 5v2h16v-2c0-2.8-3.6-5-8-5Z',
  lock: 'M17 9h-1V7a4 4 0 0 0-8 0v2H7a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2Zm-5 8a2 2 0 1 1 0-4 2 2 0 0 1 0 4Zm2-8h-4V7a2 2 0 1 1 4 0Z',
  calendar: 'M7 2h2v2h6V2h2v2h3v18H4V4h3V2Zm11 8H6v10h12V10ZM8 12h2v2H8v-2Zm4 0h2v2h-2v-2Zm4 0h2v2h-2v-2Zm-8 4h2v2H8v-2Zm4 0h2v2h-2v-2Z',
  arrow: 'M13.2 5.3 11.8 6.7 16.1 11H4v2h12.1l-4.3 4.3 1.4 1.4L20 12z',
  home: 'M12 3 2 11h3v10h6v-6h2v6h6V11h3z',
  table: 'M3 4h18v16H3V4Zm2 4v4h6V8H5Zm8 0v4h6V8h-6Zm-8 6v4h6v-4H5Zm8 0v4h6v-4h-6Z',
  news: 'M4 4h13v14a2 2 0 0 0 2 2H6a2 2 0 0 1-2-2V4Zm15 4h2v10a2 2 0 0 1-4 0V8h2ZM7 7v4h7V7H7Zm0 6v2h7v-2H7Z',
  users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm8 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM9 13c-4 0-7 2-7 4.5V20h14v-2.5C16 15 13 13 9 13Zm8 0c-.6 0-1.2.1-1.7.2A5.4 5.4 0 0 1 18 17.5V20h4v-2.5c0-2.5-2.2-4.5-5-4.5Z',
  key: 'M7 14a3 3 0 1 1 0-6 3 3 0 0 1 0 6Zm5.6-4A6 6 0 1 0 12.6 14H16v3h3v-3h2v-4h-8.4Z',
  out: 'M10 17l1.4-1.4L8.8 13H20v-2H8.8l2.6-2.6L10 7l-5 5 5 5ZM4 3h8v2H4v14h8v2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z',
  plus: 'M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z',
  search: 'M10 3a7 7 0 0 1 5.6 11.2l4.6 4.6-1.4 1.4-4.6-4.6A7 7 0 1 1 10 3Zm0 2a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z',
  menu: 'M3 6h18v2H3V6Zm0 5h18v2H3v-2Zm0 5h18v2H3v-2Z',
  close: 'M6.4 5 5 6.4 10.6 12 5 17.6 6.4 19l5.6-5.6 5.6 5.6 1.4-1.4-5.6-5.6L19 6.4 17.6 5 12 10.6z',
};
export const Icon = ({ name, size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={paths[name]} /></svg>
);

export function timeAgo(dateStr) {
  if (!dateStr) return '';
  const d = new Date(String(dateStr).replace(' ', 'T'));
  if (isNaN(d)) return dateStr;
  const days = Math.floor((Date.now() - d.getTime()) / 86400000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return days + ' days ago';
  if (days < 30) { const w = Math.floor(days / 7); return w + (w === 1 ? ' week ago' : ' weeks ago'); }
  if (days < 365) { const m = Math.floor(days / 30); return m + (m === 1 ? ' month ago' : ' months ago'); }
  return d.toLocaleDateString();
}

export const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0].toUpperCase()).join('');
