// "Send Pancake calls" — runs on pancake.ph when the bookmark is clicked.
// Uses your logged-in Pancake session to read each agent's call statistics per day
// (this month + the last 3 months) and hands them to the Telesales Portal.
// Only call counts and talk time are read; nothing in Pancake is changed.
(async () => {
  const PORTAL_ORIGIN = 'https://cedgawala-cody.github.io';
  const PORTAL_URL = PORTAL_ORIGIN + '/telesales-portal/#/report';
  const BUSINESS_ID = 5490; // Karofi Philippines call center in Pancake

  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;z-index:99999;top:16px;right:16px;max-width:360px;padding:14px 16px;border-radius:10px;' +
    'background:#06263a;color:#fff;font:14px/1.45 system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.4);border:1px solid #00a3e0';
  const say = (html) => { box.innerHTML = '<b style="color:#00b8a9">Telesales Portal</b><br>' + html; };
  document.body.appendChild(box);
  const done = (ms) => setTimeout(() => box.remove(), ms);
  if (!/(^|\.)pancake\.ph$/.test(location.hostname)) { say('Open Pancake (pancake.ph) first, then click the bookmark again.'); return done(6000); }

  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  const manilaMidnight = (dateStr) => Math.floor(new Date(dateStr + 'T00:00:00+08:00').getTime() / 1000);

  const win = window.open(PORTAL_URL, 'telesales-portal');
  try {
    const now = new Date(Date.now() + 8 * 3600e3);
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 3, 1));
    const days = [];
    for (let d = new Date(start); ymd(d) <= ymd(now); d.setUTCDate(d.getUTCDate() + 1)) days.push(ymd(d));

    const calls = [];
    let doneCount = 0;
    const getDay = async (day) => {
      const since = manilaMidnight(day), until = since + 86399;
      const r = await fetch('/api/v1/sip_subscriptions/statistics?since=' + since + '&until=' + until + '&business_id=' + BUSINESS_ID + '&type=daily', { credentials: 'include' });
      const j = await r.json();
      if (!j.success) throw new Error('Pancake did not return call statistics (are you logged in?)');
      (j.data || []).forEach((x) => {
        const s = x.s || {};
        if (!s.outbound_count && !s.inbound_count) return;
        calls.push({ date: day, name: (x.user && x.user.name) || '', outbound: s.outbound_count || 0, answered: s.outbound_answered_count || 0,
          inbound: s.inbound_count || 0, talkMin: Math.round(((s.outbound_answered_time || 0) + (s.inbound_answered_time || 0)) / 60) });
      });
      say('Reading calls from Pancake… ' + (++doneCount) + ' of ' + days.length + ' days');
    };
    for (let i = 0; i < days.length; i += 8) await Promise.all(days.slice(i, i + 8).map(getDay));

    const payload = { type: 'tsp-calls-import', calls, from: days[0], to: days[days.length - 1] };
    if (!win) { say('Your browser blocked the portal window. Allow pop-ups for pancake.ph, then click the bookmark again.'); return done(10000); }
    say(calls.length + ' agent-days of calls ready. Log in to the portal as admin if asked, then click <b>Save calls</b>.');
    let delivered = false;
    const onMsg = (e) => {
      if (e.origin !== PORTAL_ORIGIN || !e.data) return;
      if (e.data.type === 'tsp-ready') win.postMessage(payload, PORTAL_ORIGIN);
      if (e.data.type === 'tsp-received') { delivered = true; window.removeEventListener('message', onMsg); say('Sent ✓ — finish in the portal tab.'); done(5000); }
    };
    window.addEventListener('message', onMsg);
    setTimeout(() => { if (!delivered) { window.removeEventListener('message', onMsg); say('The portal did not respond. Log in to the portal as admin, then click the bookmark again.'); done(10000); } }, 5 * 60e3);
  } catch (err) {
    say('Could not read calls from Pancake: ' + err.message);
    if (win) win.close();
    done(12000);
  }
})();
