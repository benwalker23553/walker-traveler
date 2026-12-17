// Repeat CNC work orders (Ben, Dec 17): "after one run the paperwork side is automatic".
// A part that has been run once on the app has its steps, material and drawing on file. The next work order for that
// part fills itself in from the last run; the person only types quantity and due date.
// Pure functions, no screen code, so they can be tested with node (tools/repeat_test.js).
(function (root) {
  const key = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  // "3000000, 3000021" / "1006169 & 1006168" / "586-5323/1001050" -> each part number's key
  const keysOf = (pn) => { const a = String(pn || '').split(/[,/&+]| and /i).map(key).filter((k) => k.length >= 3), w = key(pn); if (w && a.indexOf(w) < 0) a.push(w); return a; };
  // App-written travelers only: work orders, CNC log work orders, floor-built travelers, machined stacks
  const isAppRt = (rt) => !!rt && !rt.master && !!rt.wo && Array.isArray(rt.ops) && rt.ops.length > 0 && /^(WO|CWO|FL|STK)[:-]/.test(String(rt.id || ''));
  // The generic template made from a paper log row is not a real "last run" (it was never written by a person)
  const isGeneric = (rt) => /^CWO[:-]/.test(String(rt.id || '')) && !rt.edited && !rt.from;
  const rtKeys = (rt) => { const out = keysOf(rt.pn); (rt.lines || []).forEach((l) => keysOf(l.pn).forEach((k) => { if (out.indexOf(k) < 0) out.push(k); })); return out; };
  const woNo = (rt) => String(rt.id || '').replace(/^(WO|CWO|FL|STK)[:-]/, '');

  // Every app traveler written for this part, newest first. jobs = all live/finished jobs (to find dates and photos).
  // match(rt) optional: e.g. machined stacks only count a run of the same length
  function runsFor(pn, routings, jobs, match) {
    const want = keysOf(pn); if (!want.length) return [];
    const J = {}; (jobs || []).forEach((j) => { if (j && j.rid) (J[j.rid] = J[j.rid] || []).push(j); });
    return (routings || []).filter((rt) => isAppRt(rt) && !isGeneric(rt) && rtKeys(rt).some((k) => want.indexOf(k) >= 0) && (!match || match(rt)))
      .map((rt) => { const js = J[rt.id] || [], at = Math.max(Number(rt.at) || 0, ...js.map((j) => Number(j.ts || (j.rel && j.rel.at) || 0) || 0));
        const photos = []; js.forEach((j) => (j.notes || []).forEach((n) => { if (n.photo && /drawing|sketch|part photo|written from/i.test(n.text || '') && photos.indexOf(n.photo) < 0) photos.push(n.photo); }));
        const qty = js.reduce((a, j) => a + (Number(j.qty) || 0), 0);
        return { rt, no: woNo(rt), at, by: rt.by || '', photos, qty, jobs: js.length }; })
      .sort((a, b) => b.at - a.at || String(b.no).localeCompare(String(a.no), undefined, { numeric: true }));
  }
  function lastRun(pn, routings, jobs, match, rid) { const R = runsFor(pn, routings, jobs, match); if (!R.length) return null; const r = (rid && R.find((x) => x.rt.id === rid)) || R[0];
    // drawing photos from any earlier run if the newest has none
    if (!r.photos.length) { const p = R.find((x) => x.photos.length); if (p) r.photos = p.photos.slice(); }
    // other versions of the same part number (different stack length, different job) to pick from
    const seen = {}, other = []; R.forEach((x) => { const k = String(x.rt.name || '').toUpperCase().replace(/\s+/g, ' ').trim(); if (x === r || seen[k] || k === String(r.rt.name || '').toUpperCase().replace(/\s+/g, ' ').trim()) return; seen[k] = 1; other.push({ rid: x.rt.id, no: x.no, name: x.rt.name, at: x.at }); });
    return Object.assign({ runs: R.length, other }, r); }

  // Steps to pre-fill: the last run's steps, with the old quantity taken out ("RUN 100 PCS OF 1005407" -> "RUN 1005407")
  function stepsFrom(rt) {
    return (rt.ops || []).filter((o) => String(o.text || '').trim()).map((o) => ({ st: o.station || 'cnc', text: String(o.text).replace(/\bRUN\s+\d[\d,]*\s+PCS\s+OF\s+/i, 'RUN ').trim(), setup: !!o.setup }));
  }
  // Everything the work order form needs from the last run (quantity and due date are left for the person)
  function formFrom(run, pn) {
    const rt = run.rt, one = !rt.lines || !rt.lines.length;
    const ln = !one ? (rt.lines.find((l) => keysOf(pn).some((k) => keysOf(l.pn).indexOf(k) >= 0)) || rt.lines[0]) : null;
    return { pn: one ? String(rt.pn || pn).trim() : String(ln.pn).trim(), name: one ? String(rt.name || '').trim() : String(ln.name || rt.name || '').trim(),
      floor: rt.floor || 'cnc', mat: String(rt.material || '').trim(), cust: rt.customer && rt.customer !== 'N/A' ? String(rt.customer) : '', dwgRev: rt.dwgRev && rt.dwgRev !== '—' ? rt.dwgRev : '',
      steps: stepsFrom(rt), from: rt.id, fromNo: run.no, fromAt: run.at, fromBy: run.by, photos: run.photos.slice(0, 6), runs: run.runs, other: run.other || [] };
  }

  // "Run again" list: every part CNC has made (paper CNC log + app work orders), newest first, with what is on file.
  // log = CNC Traveler Log rows {t, pn, d, q, i}; prints = { KEY: {rev, path} }
  function repeatList(log, routings, jobs, prints) {
    const P = {}, add = (k, pn, d, t, at) => { if (!k || /^NA$/.test(k)) return; const x = P[k] = P[k] || { k, pn, d: '', n: 0, last: '', at: 0, wos: [] };
      if (t && x.wos.indexOf(String(t)) < 0) { x.wos.push(String(t)); x.n++; } if (at >= x.at) { x.at = at; x.last = String(t || x.last); if (d) x.d = d; x.pn = pn || x.pn; } else if (!x.d && d) x.d = d; };
    (log || []).forEach((r) => { const pn = String(r.pn || '').trim(); if (!pn || /^N\/?A$/i.test(pn)) return; const at = Date.parse(r.i || '') || 0; keysOf(pn).forEach((k) => add(k, keysOf(pn).length > 1 ? k : pn, String(r.d || '').trim(), r.t, at)); });
    (routings || []).filter((rt) => isAppRt(rt) && !isGeneric(rt) && rt.floor === 'cnc').forEach((rt) => rtKeys(rt).forEach((k) => add(k, rtKeys(rt).length > 1 ? k : String(rt.pn).trim(), String(rt.name || '').trim(), woNo(rt), Number(rt.at) || 0)));
    return Object.values(P).map((x) => { const lr = lastRun(x.pn, routings, jobs);
      return Object.assign(x, { steps: !!lr, fromNo: lr ? lr.no : '', print: !!(prints && prints[x.k]), photo: !!(lr && lr.photos.length) }); })
      .filter((x) => !/^FX/.test(x.k)) // molds and fixtures are one-offs
      .sort((a, b) => (b.steps ? 1 : 0) - (a.steps ? 1 : 0) || b.n - a.n || b.at - a.at); }

  root.WTR = { key, keysOf, isAppRt, runsFor, lastRun, stepsFrom, formFrom, repeatList };
  if (typeof module !== 'undefined') module.exports = root.WTR;
})(typeof window !== 'undefined' ? window : globalThis);
