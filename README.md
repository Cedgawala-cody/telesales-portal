# Telesales Portal

React website (free on GitHub Pages) + Google Sheet database (via Google Apps Script).

- **Homepage:** Latest News + Login
- **Admin:** manages Agents (accounts & PINs), posts News, sees all Leads
- **Agent:** sees and updates only their own leads, reads News, changes own PIN

```
apps-script/Code.gs   ← the database API (paste into Google Apps Script)
web/                  ← the React site
.github/workflows/    ← auto-publishes the site to GitHub Pages
```

## Try it first (demo mode)
With `web/src/config.js` left empty, the site runs with sample data saved only in your browser.
```
cd web
npm install
npm run dev
```
Open the link it shows. Logins: `admin / 1234`, `agent / 1111`.

## Step 1 — Google Sheet database
1. Create a new Google Sheet (e.g. "Telesales Portal DB").
2. **Extensions → Apps Script**. Delete the sample code, paste all of `apps-script/Code.gs`, save.
3. Pick `setup` in the function dropdown → **Run** → allow permissions.
   This creates the **Agents**, **News** and **Leads** tabs and the first admin: `admin / 1234`.
4. **Deploy → New deployment** → type **Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
5. Copy the **Web app URL** (ends with `/exec`).

## Step 2 — Connect the site
Open `web/src/config.js` and paste the URL:
```js
export const API_URL = 'https://script.google.com/macros/s/XXXX/exec';
```

## Step 3 — Host it free on GitHub Pages
1. Create a GitHub account and a new repository (e.g. `telesales-portal`).
2. Upload everything in this folder (keep the folder structure, including `.github`).
3. Repo **Settings → Pages → Source: GitHub Actions**.
4. Go to the **Actions** tab and wait for the green check. Your site is at
   `https://<your-username>.github.io/telesales-portal/`

Every time you change a file on GitHub, the site rebuilds automatically.

> Netlify/Vercel also work: build command `npm run build`, base directory `web`, publish directory `web/dist`.

## First login
1. Log in as `admin / 1234` → **Change PIN** right away.
2. **Agents → Add Agent** for each telesales agent (name, username, PIN, role = agent).
3. Post announcements in **News** — the newest one is the big card on the homepage.

## Adding data later (no React changes needed)
Everything the site shows comes from the `TABLES` block at the top of `Code.gs`.

- **New column:** add a line, e.g. `{ key: 'Email', type: 'text' }`
- **New table:** copy the `Leads` block, rename it. Add `ownerField: 'Agent'` with an
  `agent` column if each agent should see only their own rows; `adminOnly: true` to hide it from agents.
- Column types: `text, textarea, number, date, select (with options), agent, secret, updated`

Then in Apps Script: **Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy**
(the URL stays the same). New tabs/columns appear in the Sheet automatically.

## Notes
- Data lives in your Google Sheet; you can still view/filter it there. Avoid renaming header cells.
- PINs are stored hashed; nobody (including admins) can read them, only reset them.
- 5 wrong PINs locks that username for 10 minutes. Sessions last 6 hours.
- Free Apps Script limits are plenty for a telesales team (thousands of requests/day).
  Each action takes ~1–2 seconds because Apps Script is not a full database.

## Logos & colors
The Karofi and Livotec logos are in `web/public/logos/` (`karofi.png`, `livotec.png`).
To swap one, replace the file with a new PNG of the same name.
Brand colors are set at the top of `web/src/styles.css` (Karofi blue `#00A3E0`, Livotec teal `#00B8A9`).
