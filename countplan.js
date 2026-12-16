// Daily cycle counts (Ben, Dec 16): every day each person gets a few items to count, picked from the parts THEY use.
// Pure functions (no screen code) so the same day plan comes out on every tablet, and node can test it.
//   Due:      never counted first, then parts running low, then the oldest count. Low parts are re-counted every 7 days, others every 30.
//   Who:      people who worked a traveler that makes or uses the part (most use first); if none of them has room, people of that sheet's areas.
//   How many: up to `cap` items per person per day (default 3). Whatever does not fit waits for tomorrow.
// The plan only looks at counts made BEFORE today, so counting an item does not reshuffle anyone else's list during the day.
(function (root) {
  const key = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const DAY = 864e5;
  const isRoll = (it) => /^roll/i.test(String(it.u || '')) || /(SCREEN|GAUZE|GUAZE).*X\s*\d/i.test(String(it.d || ''));
  // counts: [{ k, at }] (any order). Returns { k: latest at } using only counts before `before`.
  function lastCounts(counts, before) { const L = {}; (counts || []).forEach((c) => { if (!c || !c.k || !(c.at < before)) return; if (!L[c.k] || c.at > L[c.k]) L[c.k] = c.at; }); return L; }
  function dueList(items, last, dayStart) {
    return items.filter((it) => { const t = last[key(it.pn)]; return !t || dayStart - t >= (it.low ? 7 : 30) * DAY - 36e5; })
      .sort((a, b) => { const ta = last[key(a.pn)] || 0, tb = last[key(b.pn)] || 0; return (ta ? 1 : 0) - (tb ? 1 : 0) || (b.low ? 1 : 0) - (a.low ? 1 : 0) || ta - tb || String(a.pn).localeCompare(String(b.pn)); });
  }
  // o: { items, counts, dayStart, users: { itemKey: { personId: uses } }, groupPeople: { sheet: [personIds] }, active: [personIds], cap }
  // Returns { by: { personId: [item...] }, who: { itemKey: personId }, waiting: [item...], noOne: [item...] }
  function planDay(o) {
    const cap = o.cap || 3, act = new Set(o.active || []), last = lastCounts(o.counts, o.dayStart), load = {}, by = {}, who = {}, waiting = [], noOne = [];
    dueList(o.items || [], last, o.dayStart).forEach((it) => {
      const k = key(it.pn), U = (o.users || {})[k] || {};
      const C0 = Object.keys(U).filter((p) => act.has(p)).sort((a, b) => U[b] - U[a] || a.localeCompare(b));
      const C = C0.concat(((o.groupPeople || {})[it.s] || []).filter((p) => act.has(p) && C0.indexOf(p) < 0).slice().sort());
      if (!C.length) { noOne.push(it); return; }
      const free = C.filter((p) => (load[p] || 0) < cap);
      if (!free.length) { waiting.push(it); return; }
      // least loaded first; ties keep the usage order
      // people who use the part first; among them the least loaded. Area people only when no user has room.
      const fu = free.filter((x) => C0.indexOf(x) >= 0), pool = fu.length ? fu : free;
      const p = pool.reduce((best, x) => ((load[x] || 0) < (load[best] || 0) ? x : best), pool[0]);
      load[p] = (load[p] || 0) + 1; (by[p] = by[p] || []).push(it); who[k] = p;
    });
    return { by, who, waiting, noOne };
  }
  // Total for one count: rolls = full rolls + the part roll as a fraction (0.5 = half a roll)
  function total(full, part) { const f = Number(full) || 0, p = Number(part) || 0; return Math.round((f + p) * 1000) / 1000; }
  root.WTC = { key, isRoll, lastCounts, dueList, planDay, total, DAY };
  if (typeof module !== 'undefined') module.exports = root.WTC;
})(typeof window !== 'undefined' ? window : globalThis);
