// Smoke test before every push (Dec 7, after an update froze the tablets): the app must start, draw the main screens,
// not throw, and not hammer the server in a loop when the network is down. Run: node tools/check.js
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path'), http = require('http');
const root = path.join(__dirname, '..'); const fake = fs.readFileSync(path.join(__dirname, 'fakesb.js'), 'utf8');
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/^\/+/, '') || 'index.html'); fs.readFile(fs.existsSync(f) && fs.statSync(f).isFile() ? f : path.join(root, 'index.html'), (e, d) => { r.writeHead(200, { 'content-type': /\.js$/.test(f) ? 'application/javascript' : /\.json$/.test(f) ? 'application/json' : 'text/html' }); r.end(d); }); }).listen(0);
const URL = 'http://localhost:' + srv.address().port + '/index.html';
let bad = 0; const fail = (m) => { bad++; console.log('FAIL', m); };
(async () => { const b = await chromium.launch();
  for (const mode of ['online', 'offline']) for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    const c = await b.newContext({ viewport: vp }); const p = await c.newPage(); const errs = [];
    p.on('pageerror', (e) => { errs.push(e.message.slice(0, 160)); if (process.env.STACK) console.log(e.stack.split('\n').slice(0,5).join(' // ')); });
    await c.addInitScript((m) => { if (m === 'offline') window.__FAIL = 1; sessionStorage.setItem('wt-resume', JSON.stringify({ id: 'ben', at: Date.now(), view: 'home' })); }, mode);
    await c.route(/lib\/supabase-2/, (r) => r.fulfill({ contentType: 'application/javascript', body: fake }));
    await c.route(/^https?:\/\/(?!localhost)/, (r) => r.fulfill({ body: '' }));
    await p.goto(URL); await p.waitForTimeout(3000);
    const tag = mode + ' ' + vp.width + 'px';
    if (!(await p.evaluate(() => window.__wtStarted))) fail(tag + ': app did not start');
    for (const v of ['home', 'list', 'dock', 'chg', 'xpq', 'sales', 'board', 'floor', 'pm', 'xl', 'usage', 'bins']) { await p.evaluate((v) => { const x = document.createElement('button'); x.dataset.nav = v; x.id = 'zz'; document.body.appendChild(x); x.click(); x.remove(); }, v); await p.waitForTimeout(250); if (!(await p.locator('#main .wrap').count())) fail(tag + ': screen ' + v + ' blank'); }
    const n0 = await p.evaluate(() => window.__RPCN || 0); await p.waitForTimeout(4000); const n1 = await p.evaluate(() => window.__RPCN || 0);
    if (n1 - n0 > 40) fail(tag + ': ' + (n1 - n0) + ' server calls in 4 s (loop?)');
    const own = await p.evaluate(() => { const m = new RegExp('const APP_' + 'BUILD = .(\\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d).;').exec(document.documentElement.innerHTML); return m && m[1]; });
    if (!own) fail(tag + ': freeze guard cannot read the app version');
    errs.filter((e) => !/Failed to fetch|NetworkError|offline/.test(e)).forEach((e) => fail(tag + ': ' + e));
    console.log(tag, 'ok', own); await c.close(); }
  // Balance traveler (Esteban, Dec 15): the steps before its start are 'skipped' — the start step must finish. Made with the real button, finished with the real buttons.
  { const c = await b.newContext({ viewport: { width: 1280, height: 800 } }), p = await c.newPage(), tag = 'balance traveler'; p.on('pageerror', (e) => fail(tag + ': ' + e.message.slice(0, 160)));
    await c.addInitScript(() => { sessionStorage.setItem('wt-resume', JSON.stringify({ id: 'ben', at: Date.now(), view: 'home' }));
      const at = Date.now(), ST = ['machine', 'machine', 'powder', 'pack'], N = ['010', '020', '030', '040'], op = (n, i) => ({ n, station: ST[i], st: i < 3 ? 'done' : 'ready', qtyIn: 10, good: i < 3 ? 10 : null, scrap: 0, short: 0, shortReason: '', checks: [], seg: [], who: [], last: '', setup: null, paused: null, midOk: false, midWaived: false, pend: null });
      window.__SEED = [{ col: 'routings', id: 'ZZ-BAL', data: { id: 'ZZ-BAL', pn: 'ZZBAL', name: 'TEST BRACKET', floor: 'metal', travRev: 'A', travDate: '', dwgRev: 'A', form: '', ops: N.map((n, i) => ({ n, station: ST[i], mach: ['—'], text: 'STEP ' + n })) } },
        { col: 'jobs', id: 'so-99001', data: { id: 'so-99001', so: '99001', rid: 'ZZ-BAL', pn: 'ZZBAL', name: 'TEST BRACKET', qty: 20, due: '', pri: 50, st: 'open', blocked: null, parent: '', needs: [], rel: { by: 'ben', at }, ops: N.map(op), lots: [], holds: [], flags: [], log: [{ at, by: 'ben', a: 'Released', d: '' }], ts: at } }]; });
    await c.route(/lib\/supabase-2/, (r) => r.fulfill({ contentType: 'application/javascript', body: fake })); await c.route(/^https?:\/\/(?!localhost)/, (r) => r.fulfill({ body: '' }));
    await p.goto(URL); await p.waitForTimeout(3000);
    const tap = async (d) => { await p.evaluate((d) => { const x = document.createElement('button'); Object.assign(x.dataset, d); document.body.appendChild(x); x.click(); x.remove(); }, d); await p.waitForTimeout(400); };
    const saved = () => p.evaluate(() => { const d = window.__DB.docs.find((x) => x.col === 'jobs' && x.id === 'so-99001-2'); return d ? d.data : null; });
    await tap({ a: 'balPick', job: 'so-99001' }); await p.fill('#bal-qty', '10'); await p.click('[data-a="balGo"][data-i="2"]'); await p.waitForTimeout(1500);
    const made = await saved(); if (!made || made.ops.map((o) => o.st).join() !== 'skipped,skipped,ready,pending') fail(tag + ': not made as expected ' + (made && made.ops.map((o) => o.st).join()));
    else { await tap({ open: made.id, i: 2 }); await tap({ a: 'startStep', job: made.id, i: 2 }); const done = p.locator('[data-a="faDone"][data-i="2"]').first(); if (!(await done.count())) fail(tag + ': no Done button on the running start step'); else await done.click();
      await p.waitForTimeout(1500); const st = (await saved()).ops[2].st; if (st !== 'closed' && st !== 'done') { await tap({ a: 'faDone', job: made.id, i: 2 }); fail(tag + ': start step cannot be finished (' + st + ') ' + (await p.evaluate(() => (document.querySelector('#toast') || {}).textContent || ''))); }
      // engine: what must still refuse, and what must not
      const R = await p.evaluate((made) => { const W = window.WT, fin = (sts, lots) => { const j = W.clone(made); j.lots = lots || []; sts.forEach((s, k) => Object.assign(j.ops[k], { st: s, qtyIn: s === 'skipped' ? 0 : 10, good: s === 'done' ? 10 : null }));
          try { return W.act(j, 'finish', { i: 2, good: 10, scrap: 0 }, { u: { id: 'ben', name: 'Ben', role: 'manager' }, at: Date.now() }).ops[2].st; } catch (e) { if (!e.user) throw e; return /still sending parts/.test(e.message) ? 'refused' : e.message; } };
        const lot = (from, st) => [{ id: 'C1', from, n: '0', qty: 5, to: 'powder', expect: 'powder', st }];
        return { skipped: fin(['skipped', 'skipped', 'running']), doneSkipped: fin(['done', 'skipped', 'running']), done: fin(['done', 'done', 'running'], lot(1, 'received')),
          open: ['pending', 'ready', 'running', 'fin_wait', 'closed'].map((s) => fin(['done', s, 'running'])).join(), openBeforeSkipped: fin(['running', 'skipped', 'running']),
          lotDone: fin(['done', 'done', 'running'], lot(1, 'transit')), lotSkipped: fin(['skipped', 'skipped', 'running'], lot(1, 'delivered')), lotBeforeSkipped: fin(['done', 'skipped', 'running'], lot(0, 'transit')) }; }, made);
      ['skipped', 'doneSkipped', 'done'].forEach((k) => { if (R[k] !== 'closed') fail(tag + ': finish should work after ' + k + ', got ' + R[k]); });
      ['openBeforeSkipped', 'lotDone', 'lotSkipped', 'lotBeforeSkipped'].forEach((k) => { if (R[k] !== 'refused') fail(tag + ': finish must refuse on ' + k + ', got ' + R[k]); });
      if (R.open !== 'refused,refused,refused,refused,refused') fail(tag + ': finish must refuse while the step before is open, got ' + R.open);
      console.log(tag, 'checked', JSON.stringify(R)); }
    await c.close(); }
  // ✔ Done on a ready step while the step before is still sending parts (Dec 15, esteban, so-16253): it must say so and change nothing — not start the step, not pause the other job.
  { const tag = 'done-while-inbound'; const c0 = await b.newContext(); const p0 = await c0.newPage(); await p0.route(/lib\/supabase-2/, (r) => r.fulfill({ contentType: 'application/javascript', body: fake })); await p0.route(/^https?:\/\/(?!localhost)/, (r) => r.fulfill({ body: '' })); await p0.goto(URL); await p0.waitForFunction(() => window.WT && window.__wtStarted);
    const seed = await p0.evaluate(() => { const W = window.WT, at = Date.now(), boss = { u: { id: 'ben', role: 'manager' }, at, cfg: W.DEFAULT_CFG }, other = { u: { id: 'paul', role: 'approver' }, at, cfg: W.DEFAULT_CFG }, me = { u: { id: 'jose', role: 'operator' }, at, cfg: W.DEFAULT_CFG };
      const rt = { id: 'CHK-1', pn: 'CHK-1', name: 'CHECK BRACKET', travRev: 'A', travDate: '2026-12-01', dwgRev: 'A', form: '', file: 'CHK-1', kind: '', mats: [], ops: [{ n: '120', station: 'wash', text: 'WASH', mach: [] }, { n: '130', station: 'powder', text: 'PAINT', mach: [] }, { n: '140', station: 'metal', text: 'ASSEMBLE', mach: [] }] }; W.ROUTINGS.push(rt);
      const mk = (so) => W.act(W.newJob({ rid: rt.id, so, qty: 10 }, boss), 'startStep', { i: 0 }, so === 'CHK3' ? me : other);
      const j1 = W.act(mk('CHK1'), 'move', { i: 0, qty: 6, dest: 'powder' }, other); // 6 sent ahead, op 120 still running
      const full = W.act(mk('CHK2'), 'move', { i: 0, qty: 10, dest: 'powder' }, other); full.ops[0].st = 'done'; full.ops[0].good = 10; // op 120 done, all 10 here
      return [{ col: 'routings', id: rt.id, data: rt }].concat([j1, full, mk('CHK3')].map((j) => ({ col: 'jobs', id: j.id, data: j }))); });
    await c0.close();
    const c = await b.newContext({ viewport: { width: 1280, height: 800 } }); const p = await c.newPage(); p.on('pageerror', (e) => { if (process.env.STACK) console.log(e.stack); fail(tag + ': ' + e.message.slice(0, 160)); });
    await c.addInitScript((s) => { window.__SEED = s; sessionStorage.setItem('wt-resume', JSON.stringify({ id: 'jose', at: Date.now(), view: 'home' })); }, seed);
    await c.route(/lib\/supabase-2/, (r) => r.fulfill({ contentType: 'application/javascript', body: fake })); await c.route(/^https?:\/\/(?!localhost)/, (r) => r.fulfill({ body: '' }));
    await p.goto(URL); await p.waitForTimeout(3000);
    const tap = async (so, a) => { await p.evaluate((id) => { const x = document.createElement('button'); x.dataset.open = id; x.dataset.i = 1; document.body.appendChild(x); x.click(); x.remove(); }, 'so-' + so); await p.locator('#main button[data-a="' + a + '"][data-job="so-' + so + '"][data-i="1"]').first().click({ timeout: 5000 }); const t = await p.locator('#toast').innerText(); await p.waitForTimeout(1500); return t; };
    const job = (so) => p.evaluate((id) => window.__DB.docs.find((d) => d.col === 'jobs' && d.id === id).data, 'so-' + so);
    try { const was = JSON.stringify([await job('CHK1'), await job('CHK3')]), t = await tap('CHK1', 'faDone'), j1 = await job('CHK1'), j3 = await job('CHK3');
      if (!/Op 120 is still sending parts here\. Finish and receive those first, then close this one\./.test(t)) fail(tag + ': no clear message, got "' + t + '"');
      if (j1.ops[1].st !== 'ready') fail(tag + ': refused Done still started op 130 (' + j1.ops[1].st + ')');
      if (j3.ops[0].paused) fail(tag + ': refused Done paused the other job (' + j3.ops[0].paused.reason + ')');
      if (JSON.stringify([j1, j3]) !== was) fail(tag + ': refused Done changed a saved traveler');
      await tap('CHK2', 'faDone'); if ((await job('CHK2')).ops[1].good !== 10) fail(tag + ': Done no longer finishes the step when the step before is done');
    } catch (e) { fail(tag + ': ' + e.message.split('\n')[0]); }
    try { if ((await job('CHK1')).ops[1].st === 'ready') await tap('CHK1', 'startStep'); if ((await job('CHK1')).ops[1].st !== 'running') fail(tag + ': Start no longer works on parts sent ahead'); } catch (e) { fail(tag + ': ' + e.message.split('\n')[0]); }
    console.log(tag, 'checked'); await c.close(); }
  await b.close(); srv.close(); console.log(bad ? bad + ' problem(s) — do NOT push' : 'ALL GOOD'); process.exit(bad ? 1 : 0); })();
