// CNC build plan (Ben + Joseph, Dec 22). Pure functions, no screen code, so they can be tested with node.
//   * Paul's metal travelers create DEMAND for CNC parts, not CNC travelers. Joseph sets the quantity and makes the CNC traveler.
//   * Pull list: what to bag and label for welding, by day and by week.
//   * Forecast: the weekly OEM Advisor ("shipping advisor") plus 12 months of travelers issued.
(function (root) {
  const DAY = 864e5, HOLIDAYS = ['12-25', '01-01', '07-04'];
  const key = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (t) => { const d = new Date(t); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const noon = (s) => new Date(String(s).slice(0, 10) + 'T12:00:00').getTime();
  const isWork = (t) => { const d = new Date(t); return d.getDay() > 0 && d.getDay() < 6 && HOLIDAYS.indexOf(ymd(t).slice(5)) < 0; };
  // The nth workday after today (0 = today, or the next workday when the shop is closed today)
  function workday(now, n) { let t = noon(ymd(now)); while (!isWork(t)) t += DAY; for (let k = 0; k < n; k++) { t += DAY; while (!isWork(t)) t += DAY; } return ymd(t); }
  // Friday of the week a day belongs to. Weekend days belong to the coming week.
  function weekEnd(now) { let t = noon(workday(now, 0)); while (new Date(t).getDay() !== 5) t += DAY; return ymd(t); }

  // When a traveler reaches welding. steps = open steps before its first weld step (0 = at welding now). About two steps a day on the metal floor.
  // Paper travelers have no steps on the tablet, so they go by due date.
  function weldDay(x, now) {
    if (x.past) return null;
    if (x.steps != null) { let n = Math.ceil(x.steps / 2); if (x.pri) n = Math.min(n, 2); return workday(now, n); }
    if (x.pri) return workday(now, 1);
    if (!x.due) return '';
    const t = noon(x.due); return t <= noon(ymd(now)) ? workday(now, 0) : ymd(t);
  }
  // Groups for the pull list, in order.
  const G = [['today', 'Today'], ['week', 'Rest of this week'], ['next', 'Next week'], ['later', 'Later']];
  function group(day, now) { if (!day) return 'later'; const today = workday(now, 0), we = weekEnd(now), nx = ymd(noon(we) + 7 * DAY); return day <= today ? 'today' : day <= we ? 'week' : day <= nx ? 'next' : 'later'; }

  // Tally per part. rows: [{ pn, d, qty, day, so }]. Returns parts with a total per group, biggest near-term need first.
  function tally(rows, now) { const M = {};
    rows.forEach((r) => { const k = key(r.pn), g = group(r.day, now), o = M[k] = M[k] || { k, pn: r.pn, d: r.d || '', today: 0, week: 0, next: 0, later: 0, total: 0, days: {}, so: [] }, q = Number(r.qty) || 0;
      o[g] += q; o.total += q; if (r.day) o.days[r.day] = (o.days[r.day] || 0) + q; if (o.so.indexOf(String(r.so)) < 0) o.so.push(String(r.so)); });
    return Object.values(M).sort((a, b) => b.today - a.today || b.week - a.week || b.next - a.next || b.total - a.total || a.pn.localeCompare(b.pn)); }

  // OEM Advisor rows (oem_demand table) -> demand per CNC part. explode(pn) returns [{ pn, per }].
  // The last column of the advisor ("90 Days Out") is what comes AFTER week 8, not a running total: 270-7257 shows 3,072 in the eight weeks and 512 there.
  // so month = the next four weeks, d90 = the eight weeks plus the share of the last column that falls inside 90 days.
  function advisor(rows, explode, now) {
    const L = (rows || []).filter((r) => r && r.week_date && Number(r.quantity) > 0); if (!L.length) return null;
    const last = L.reduce((a, r) => (String(r.advisor_date) > a ? String(r.advisor_date) : a), ''), cur = L.filter((r) => String(r.advisor_date) === last);
    const t0 = noon(ymd(now)), weeks = cur.filter((r) => r.week_label !== '90_days').map((r) => noon(r.week_date)), w8 = Math.max.apply(null, weeks.concat([t0])) + 7 * DAY, M = {}, miss = {};
    cur.forEach((r) => { const C = (r.walker_part_number && explode(r.walker_part_number)) || [], E = C.length ? C : explode(r.oem_part_number) || [], q = Number(r.quantity), t = noon(r.week_date);
      if (!E.length) { miss[r.oem_part_number] = 1; return; }
      let m = 0, d = 0;
      if (r.week_label === '90_days') { const span = Math.max(1, (t - w8) / DAY), inside = Math.max(0, Math.min(1, (t0 + 90 * DAY - w8) / DAY / span)); d = q * inside; }
      else if (t + 6 * DAY >= t0) { d = t < t0 + 90 * DAY ? q : 0; m = t < t0 + 28 * DAY ? q : 0; }
      E.forEach((c) => { const o = M[key(c.pn)] = M[key(c.pn)] || { month: 0, d90: 0, from: {} }; o.month += m * c.per; o.d90 += d * c.per; o.from[r.oem_part_number] = (o.from[r.oem_part_number] || 0) + d * c.per; }); });
    Object.values(M).forEach((o) => { o.month = Math.round(o.month); o.d90 = Math.round(o.d90); });
    return { date: last, week: (cur[0] || {}).advisor_week, ageDays: Math.round((t0 - noon(last)) / DAY), parts: M, miss: Object.keys(miss) }; }

  const roundUp = (n) => { if (!(n > 0)) return 0; const s = n <= 200 ? 25 : 50; return Math.ceil(n / s) * s; };
  // One part. x: { onHand (null = never counted), wo (CNC travelers running), need (open demand now), needSoon (today + this week), advMonth, adv90, mo (12-month average a month) }
  // Forecast = the higher of the advisor and the 12-month average, so an aftermarket part the OEMs never list is not missed.
  // The open demand is part of the next 90 days, so it is not added on top; it only raises the target when it is bigger.
  function plan(x, now) {
    const mo = Number(x.mo) || 0, month = Math.round(Math.max(Number(x.advMonth) || 0, mo)), d90 = Math.round(Math.max(Number(x.adv90) || 0, mo * 3)), need = Number(x.need) || 0, soon = Number(x.needSoon) || 0, wo = Number(x.wo) || 0;
    const oh = x.onHand == null ? null : Math.max(0, Number(x.onHand)), target = Math.max(d90, need), have = (oh || 0) + wo;
    const perDay = d90 / 90, cover = oh == null ? null : perDay > 0 ? Math.floor(have / perDay) : null;
    const short = Math.max(0, soon - (oh || 0));
    let st = 'ok', build = 0;
    if (oh == null) st = target > 0 ? 'count' : 'ok';
    else if (need > have || short > 0) st = 'now';
    else if (target > 0 && cover != null && cover < 30) st = 'now';
    else if (target > 0 && cover != null && cover < 60) st = 'soon';
    else if (target > 0 && cover != null && cover < 90) st = 'plan';
    if (st !== 'ok' && st !== 'count') build = Math.max(25, roundUp(Math.max(target, d90 * 4 / 3) - have)); // one setup should last about four months
    // start two weeks before the shelf runs out
    const out = cover == null ? null : ymd(noon(ymd(now)) + cover * DAY), start = st === 'now' ? workday(now, 0) : cover == null ? null : workday(noon(ymd(now)) + Math.max(0, cover - 14) * DAY, 0);
    return { month, d90, need, target, have, cover, short, st, build, out, start };
  }
  const ORDER = { now: 0, soon: 1, plan: 2, count: 3, ok: 4 };
  const sortPlan = (L) => L.slice().sort((a, b) => ORDER[a.p.st] - ORDER[b.p.st] || b.p.short - a.p.short || (a.p.cover == null ? 9e9 : a.p.cover) - (b.p.cover == null ? 9e9 : b.p.cover) || b.p.d90 - a.p.d90 || String(a.pn).localeCompare(String(b.pn)));

  // A small CNC traveler that a metal traveler made by itself, not started, for a part the shelf already covers: take the parts from stock and close it.
  // Parts are handed out oldest traveler first, so the shelf is never promised twice.
  function covered(wos, onHand) { let left = Number(onHand) || 0; const out = []; wos.slice().sort((a, b) => (a.at || 0) - (b.at || 0)).forEach((w) => { if (w.started || !w.auto) return; if (w.qty <= left) { left -= w.qty; out.push(w.id); } }); return out; }

  // Last shelf count per part. rows: inv_transactions made by a count. The counted number is in the note ("… — counted 25 (book was 0)"), newest wins.
  function counts(rows) { const M = {};
    (rows || []).forEach((r) => { const m = /counted ([\d.]+) \((?:book was|matched)/i.exec(String((r && r.notes) || '')); if (!m) return; const k = key(r.item_id), at = new Date(r.created_at).getTime();
      if (!M[k] || at > M[k].at) M[k] = { pn: r.item_id, count: Number(m[1]), at, by: String(r.created_by || '').replace(/^count:/, '') }; });
    return M; }

  root.WTCNC = { key, ymd, workday, weekEnd, weldDay, group, GROUPS: G, tally, advisor, roundUp, plan, sortPlan, covered, counts };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.WTCNC;
})(typeof window !== 'undefined' ? window : globalThis);
