// Next-job queue for each work area (Ben, Dec 15). Pure functions, no screen code, so they can be tested with node.
// Order of the "Ready to work" list at an area:
//   1. On today's priority list for that area (the supervisor's order, #1 first)
//   2. ASAP / rush travelers
//   3. Travelers that feed a real customer order: latest-to-ship first (most late first), then oldest order
//   4. Stock-only travelers (no open customer order for the part or anything it goes into): by traveler due date
// Customer demand comes from the job_demand() database function (open Sage sales order lines from the last 12 months,
// matched to the part directly or through the traveler BOM, two levels down). If that has not loaded, tier 3 and 4
// fall back to the traveler due date, and the screen says so.
(function (root) {
  const key = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const keysOf = (pn) => { const a = String(pn || '').split('/').map(key).filter(Boolean), w = key(pn); if (w && a.indexOf(w) < 0) a.push(w); return a; };
  const DAY = 864e5;
  const noon = (d) => new Date(String(d).slice(0, 10) + 'T12:00:00').getTime();
  const daysFrom = (d, now) => { const t = new Date(now); t.setHours(12, 0, 0, 0); return Math.round((noon(d) - t.getTime()) / DAY); };

  // rows: [{ k, eff, dflt, so_date, so, cust, sos, lvl }] from job_demand(). Returns a lookup by part key.
  function demandIndex(rows) { const M = {}; (rows || []).forEach((r) => { if (!r || !r.k) return; const o = M[r.k]; if (!o || String(r.eff) < String(o.eff)) M[r.k] = r; }); return M; }
  // The earliest customer need for this traveler's part, or null when it is stock-only (or the demand has not loaded).
  function demandFor(job, idx) { if (!idx) return null; let best = null; keysOf(job.pn).forEach((k) => { const r = idx[k]; if (r && (!best || String(r.eff) < String(best.eff))) best = r; }); return best; }

  // A sort key for one ready traveler at one area. Lower sorts first.
  // plan: open items of today's area list, in order. idx: demandIndex() or null.
  function rankKey(job, plan, idx, now) {
    const pos = (plan || []).findIndex((x) => (x.k === 'j' && x.ref === job.id) || (x.k !== 'j' && x.k !== 't' && String(x.ref) === String(job.so)));
    const d = demandFor(job, idx), due = job.due ? String(job.due).slice(0, 10) : '9999-12-31';
    if (pos >= 0) return { tier: 0, a: pos, b: '', c: '', d, why: 'list', pos: pos + 1 };
    if (job.rush) return { tier: 1, a: 0, b: d ? String(d.eff) : due, c: d ? String(d.so_date || '') : '', d, why: 'rush' };
    if (d) return { tier: 2, a: 0, b: String(d.eff), c: String(d.so_date || ''), d, why: 'order' };
    return { tier: 3, a: 0, b: due, c: String(job.rel && job.rel.at ? job.rel.at : ''), d: null, why: idx ? 'stock' : 'due' };
  }
  function cmp(x, y) { if (!x.k || !y.k) return 0; return x.k.tier - y.k.tier || x.k.a - y.k.a || x.k.b.localeCompare(y.k.b) || x.k.c.localeCompare(y.k.c) || (Number(x.job.pri) || 99) - (Number(y.job.pri) || 99) || String(x.job.id).localeCompare(String(y.job.id)); }
  // entries: [{ job, i }] ready at this area. Returns the same entries sorted, each with .k (the reason).
  function rank(entries, plan, idx, now) { return entries.map((e) => Object.assign({}, e, { k: rankKey(e.job, plan, idx, now || Date.now()) })).sort(cmp); }

  // Plain words for why a traveler is where it is in the list.
  function reason(k, now) {
    if (!k) return { t: '', cls: '' };
    const d = k.d, when = d ? daysFrom(d.eff, now || Date.now()) : null;
    const ord = d ? (d.lvl ? 'goes into ' : '') + 'SO ' + d.so + (d.cust ? ' · ' + d.cust : '') + (d.sos > 1 ? ' +' + (d.sos - 1) + ' more' : '') : '';
    const ship = d ? (when < 0 ? 'LATE ' + (-when) + (when === -1 ? ' day' : ' days') : when === 0 ? 'ships today' : 'ship by ' + fmt(d.eff)) + (d.dflt ? ' (est., confirm)' : '') : '';
    if (k.why === 'list') return { t: '📌 #' + k.pos + ' on today\'s list' + (d ? ' · ' + ship : ''), cls: 'ok' };
    if (k.why === 'rush') return { t: '🚀 ASAP' + (d ? ' · ' + ship + ' · ' + ord : ''), cls: 'bad' };
    if (k.why === 'order') return { t: '🧾 Customer order · ' + ship + ' · ' + ord, cls: when < 0 ? 'bad' : when <= 7 ? 'warn' : 'info' };
    if (k.why === 'stock') return { t: '📦 Stock — no open customer order', cls: 'plain' };
    return { t: '', cls: '' };
  }
  function fmt(d) { const t = new Date(String(d).slice(0, 10) + 'T12:00:00'); return isNaN(t) ? String(d) : t.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); }

  root.WTQ = { key, keysOf, demandIndex, demandFor, rankKey, cmp, rank, reason, daysFrom };
  if (typeof module !== 'undefined') module.exports = root.WTQ;
})(typeof window !== 'undefined' ? window : globalThis);
