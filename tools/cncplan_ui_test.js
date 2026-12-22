// Browser test: a metal traveler makes CNC demand, not CNC travelers, and Joseph sets the quantity (Ben, Dec 22). Made-up parts only. Run: node tools/cncplan_ui_test.js
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path'), http = require('http');
const root = path.join(__dirname, '..'); const fake = fs.readFileSync(path.join(__dirname, 'fakesb.js'), 'utf8');
const day = (n) => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const M = (pn, mat, ops) => ({ f: pn + ' TRV MASTER', pn, wpn: '', name: 'HOUSING ' + pn, kind: 'TRV MASTER', mat, ops, pg: 1, fa: false });
const FILES = { 'data/base.json': { ROUTINGS: [] },
  'data/routings.json': [M('9009001', 'BIG PORT (9001001), SMALL PORT (9001002), BOUGHT NUT (9001003)', [['010', 'USE (2) PIECES (9001002).', 'SHEAR'], ['020', 'WELD', 'WELD']])],
  'data/cnc_routings.json': [['9001001', 'Big port'], ['9001002', 'Small port']].map((x) => ({ fl: 'cnc', f: 'CNC ' + x[0], pn: x[0], name: x[1], pdf: 'x.pdf', ops: [['010', 'RUN', 'CNC']] })) };
const op = (n, st, station, q) => ({ n, st, station, seg: [], who: [], good: null, last: '', pend: null, qtyIn: q, scrap: 0, setup: null, short: 0, checks: [], paused: null });
const job = (so, pn, rid, qty, floor, ops, x) => ({ col: 'jobs', id: 'so-' + so, data: Object.assign({ id: 'so-' + so, so, pn, rid, qty, floor, ops, name: pn, st: 'open', ts: Date.now(), due: day(60), log: [], pri: 50, rel: { at: Date.now() - 864e5, by: 'paul' }, lots: [], flags: [], holds: [], needs: [] }, x) });
const DOCS = [
  job('8101', '9009001', 'M:9009001 TRV MASTER', 10, 'metal', [op('010', 'ready', 'metal', 10), op('020', 'pending', 'weld', 0)]),
  job('701', '9001001', 'M:CNC 9001001', 10, 'cnc', [op('010', 'ready', 'cnc', 10)], { parent: 'so-8101', subOf: '8101' }),
  { col: 'logs', id: 'metal', data: { rows: [{ t: '8100', pn: '9009001', d: 'H', q: '40', i: day(-60), u: day(-1), s: 'C' }, { t: '8099', pn: '9009001', d: 'H', q: '400', i: day(-200), u: day(-100), s: 'C' }] } },
  { col: 'logs', id: 'filter', data: { rows: [] } }, { col: 'logs', id: 'final', data: { rows: [] } },
  { col: 'logs', id: 'cnc', data: { rows: ['9001001', '9001002', '9001003'].map((pn, k) => ({ t: String(690 + k), pn, d: pn, q: '5', i: day(-90), s: 'C' })) } }];
const cnt = (item_id, n) => ({ item_id, txn_type: 'adjust', quantity: n, created_by: 'count:joseph', created_at: new Date(Date.now() - 36e5).toISOString(), notes: 'Shelf count — counted ' + n + ' (book was 0)' });
const TABLES = { inv_transactions: [cnt('9001001', 500), cnt('9001002', 5), cnt('9001003', 90)], inv_purchase_history: [{ item_id: '9001003', vendor_name: 'NUT CO' }],
  oem_demand: [{ advisor_week: 1, advisor_date: day(-3), customer: 'X', oem_part_number: 'OEM9', walker_part_number: '9009001', week_label: 'next_week', week_date: day(5), quantity: 30 }] };
const srv = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]).replace(/^\/+/, '') || 'index.html', k = Object.keys(FILES).find((x) => u.endsWith(x)); if (k) { r.writeHead(200, { 'content-type': 'application/json' }); return r.end(JSON.stringify(FILES[k])); }
  const f = path.join(root, u); fs.readFile(fs.existsSync(f) && fs.statSync(f).isFile() ? f : path.join(root, 'index.html'), (e, d) => { r.writeHead(200, { 'content-type': /\.js$/.test(f) ? 'application/javascript' : 'text/html' }); r.end(d); }); }).listen(0);
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('FAIL', m); } else console.log('ok  ', m); };
(async () => { const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const c = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p = await c.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept()); p.setDefaultTimeout(8000);
  await c.addInitScript((s) => { window.__SEED = s.DOCS; window.__TABLES = s.TABLES; window.__FILES = s.FILES; sessionStorage.setItem('wt-resume', JSON.stringify({ id: 'ben', at: Date.now(), view: 'home' })); }, { DOCS, TABLES, FILES });
  await c.route(/lib\/supabase-2/, (r) => r.fulfill({ contentType: 'application/javascript', body: fake })); await c.route(/^https?:\/\/(?!localhost)/, (r) => r.fulfill({ body: '' }));
  await p.goto('http://localhost:' + srv.address().port + '/index.html');
  const press = async (v) => { await p.evaluate((v) => { const x = document.createElement('button'); Object.assign(x.dataset, v); document.body.appendChild(x); x.click(); x.remove(); }, v); await p.waitForTimeout(500); };
  const col = (n) => p.evaluate((n) => window.__DB.docs.filter((d) => d.col === n).map((d) => d.data), n), text = () => p.evaluate(() => document.querySelector('#main').innerText);
  await p.waitForFunction(() => window.__DB && window.__DB.docs.some((d) => d.col === 'partreq'), null, { timeout: 90000 }).catch(() => ok(false, 'the agent never asked for parts')); await p.waitForTimeout(500);
  let R = await col('partreq'); const q = (so, pn) => (R.find((x) => x.so === so && x.pn === pn) || {});
  ok(q('8101', '9001001').qty === 10 && q('8101', '9001002').qty === 20, 'demand follows the parts list (1 and 2 each)');
  // Paul issues a metal traveler
  const before = (await col('jobs')).length; await press({ nav: 'manage', mtab: 'release' }); await press({ a: 'issueFrom', rid: 'M:9009001 TRV MASTER' });
  ok(/From CNC/.test(await text()) && !(await p.locator('#rel-comps').count()), 'release screen says the parts go to Joseph, no box to issue CNC travelers');
  await p.fill('#rel-so', '8200'); await p.fill('#rel-qty', '15'); await press({ a: 'release' }); await p.waitForTimeout(800);
  const shut = () => p.evaluate(() => { const x = document.querySelector('#modal [data-close]'); if (x) x.click(); }); await shut();
  const J = await col('jobs'); R = await col('partreq');
  ok(J.length === before + 1 && J.some((j) => j.so === '8200'), 'one traveler made, no CNC travelers (' + (J.length - before) + ')'); ok(q('8200', '9001002').qty === 30 && q('8200', '9001001').qty === 15, 'and the demand is there at once');
  // plan
  await press({ nav: 'cncreq' }); await p.waitForTimeout(800); let t = await text();
  ok(/What to build in CNC/.test(t) && /9001002/.test(t), 'plan is the first tab and lists the short part'); ok(/1 small CNC traveler/.test(t), 'covered traveler is pointed out');
  const sug = Number(await p.inputValue('#cpq-9001002')); ok(sug >= 50, 'suggested quantity ' + sug);
  // pull list
  await press({ a: 'cncTab', v: 'pull' }); t = await text(); ok(/Tally by day/i.test(t) && /#8200/.test(t) && /#8101/.test(t), 'pull list has both travelers'); ok(/9001003/.test(t), 'a bought part Joseph keeps is on the pull list');
  ok(/short \d+/i.test(t) && /on the shelf/i.test(t), 'short and on-the-shelf marks');
  await press({ a: 'cncTab', v: 'plan' }); t = await text(); ok(!/9001003/.test(t), 'a bought part is not on the build list');
  // labels
  await press({ a: 'cncTab', v: 'pull' }); const nLab = await p.locator('[data-a="cpLabels"]').count(); ok(nLab > 0, 'bag label buttons'); await p.locator('[data-a="cpLabels"]').first().click(); await p.waitForTimeout(800);
  ok(await p.evaluate(() => window.__DB.docs.some((d) => d.col === 'printq') || !!document.querySelector('#modal, iframe')), 'labels go to the printer');
  await shut();
  // close the covered one from the shelf
  await press({ a: 'cncTab', v: 'plan' }); await press({ a: 'cpF', v: 'all' }); await p.locator('[data-a="cpShelf"][data-k="9001001"]').click(); await p.waitForTimeout(600);
  ok((await col('jobs')).find((j) => j.so === '701').st === 'complete', 'covered CNC traveler closed from the shelf'); R = await col('partreq'); ok(q('8101', '9001001').st === 'open', 'the metal traveler still shows its parts on the pull list');
  // Joseph's quantity
  await press({ nav: 'cncreq' }); await press({ a: 'cpF', v: 'act' }); await p.fill('#cpq-9001002', '333'); await p.locator('[data-a="cpMake"][data-k="9001002"]').click(); await p.waitForTimeout(600);
  ok((await p.inputValue('#rel-qty')) === '333', 'his quantity carries to the CNC traveler'); const n0 = (await col('jobs')).length; await press({ a: 'release' }); await p.waitForTimeout(600);
  const made = (await col('jobs')).filter((j) => j.pn === '9001002'); ok((await col('jobs')).length === n0 + 1 && made.length === 1 && made[0].qty === 333, 'one CNC traveler for 333');
  errs.forEach((e) => ok(false, 'page error: ' + e)); await b.close(); srv.close(); console.log(bad ? bad + ' FAILED' : 'ALL GOOD'); process.exit(bad ? 1 : 0); })();
