// Browser test: repeat CNC work order fills from the last run (Ben, Dec 17). Run: node tools/repeat_ui_test.js
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path'), http = require('http');
const root = path.join(__dirname, '..'); const fake = fs.readFileSync(path.join(__dirname, 'fakesb.js'), 'utf8');
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/^\/+/, '') || 'index.html'); fs.readFile(fs.existsSync(f) && fs.statSync(f).isFile() ? f : path.join(root, 'index.html'), (e, d) => { r.writeHead(200, { 'content-type': /\.js$/.test(f) ? 'application/javascript' : 'text/html' }); r.end(d); }); }).listen(0);
const URL = 'http://localhost:' + srv.address().port + '/index.html';
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('FAIL', m); } else console.log('ok  ', m); };
const RT = { id: 'WO:1326', wo: true, master: false, floor: 'cnc', pn: '3000574', wpn: '3000574', name: 'Toyota 2.5 / 6.5 PL', kind: 'WORK ORDER', form: 'Work order', travRev: 'WO', dwgRev: '—', customer: 'N/A', material: 'P.O. 39303', at: Date.parse('2026-11-19'), by: 'ben', docs: [], extra: [],
  ops: [{ n: '005', station: 'cnc', mach: ['CNC'], setup: true, text: 'Setup jaws on ST30 lathe to hold material' }, { n: '010', station: 'cnc', mach: ['CNC'], text: 'Run program labeled 6.5 PL' }, { n: '020', station: 'pack', mach: ['Packing'], text: 'Give parts to racing division in shipping' }] };
const SEED = [{ col: 'routings', id: 'WO-1326', data: RT },
  { col: 'routings', id: 'WO-1330', data: Object.assign({}, RT, { id: 'WO:1330', pn: '3000574', name: 'Toyota 2.5 / 3" part length', at: Date.parse('2026-12-03'), ops: [{ n: '010', station: 'cnc', mach: ['CNC'], text: 'Short stack program' }] }) },
  { col: 'logs', id: 'cnc', data: { rows: [{ t: '1323', pn: '3000574', d: 'Toyota 2.5 / 6.5 PL', q: '6', i: '2026-11-18', s: 'C' }, { t: '1326', pn: '3000574', d: 'Toyota 2.5 / 6.5 PL', q: '6', i: '2026-11-19', s: 'C' }, { t: '1340', pn: '3000574', d: 'Toyota 2.5 / 6.5 PL', q: '8', i: '2026-12-17', u: '2026-12-30', s: 'O' }, { t: '1299', pn: '1002173', d: 'Hose Stop', q: '500', i: '2026-09-01', s: 'C' }, { t: '1279', pn: '1002173', d: 'Hose Stop', q: '500', i: '2026-06-01', s: 'C' }] } }];
(async () => { const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const c = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p = await c.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message + ' @ ' + (e.stack||'').split('\n').slice(1,4).join(' | ')));
  await c.addInitScript((seed) => { window.__SEED = seed; sessionStorage.setItem('wt-resume', JSON.stringify({ id: 'ben', at: Date.now(), view: 'home' })); }, SEED);
  await c.route(/lib\/supabase-2/, (r) => r.fulfill({ contentType: 'application/javascript', body: fake })); await c.route(/^https?:\/\/(?!localhost)/, (r) => r.fulfill({ body: '' }));
  await p.goto(URL); await p.waitForTimeout(3000);
  const click = (sel) => p.evaluate((s) => { const x = document.querySelector(s); if (x) x.click(); return !!x; }, sel);
  await p.evaluate(() => { const x = document.createElement('button'); x.dataset.nav = 'manage'; x.dataset.mtab = 'wo'; document.body.appendChild(x); x.click(); x.remove(); }); await p.waitForTimeout(500);
  ok(await p.locator('text=Run a CNC part again').count() > 0, 'run-again panel on the work order tab');
  ok(await p.locator('[data-a="woAgain"][data-pn="3000574"]').count() > 0, '3000574 chip (steps on file)');
  ok(await p.locator('[data-a="woAgain"][data-pn="1002173"]').count() > 0, '1002173 chip (paper only, run twice)');
  await click('[data-a="woAgain"][data-pn="3000574"]'); await p.waitForTimeout(400);
  ok(await p.locator('text=Filled in from the last run — WO 1326').count() > 0, 'chip picks last run of the same stack length (6.5 PL = WO 1326, not newer 3in WO 1330)');
  ok(await p.locator('[data-a="woFrom"][data-rid="WO:1330"]').count() > 0, 'other length offered'); await click('[data-a="woFrom"][data-rid="WO:1330"]'); await p.waitForTimeout(300);
  ok(await p.locator('text=Filled in from the last run — WO 1330').count() > 0, 'switch to WO 1330 works');
  await click('[data-a="woFrom"][data-rid="WO:1326"]'); await p.waitForTimeout(300);
  const steps = await p.$$eval('.wo-tx', (L) => L.map((x) => x.value)); ok(steps.length === 3 && steps[1] === 'Run program labeled 6.5 PL', 'steps copied: ' + JSON.stringify(steps));
  ok((await p.inputValue('#wo-mat')) === 'P.O. 39303' && (await p.inputValue('#wo-floor')) === 'cnc', 'material + CNC floor');
  const so = await p.inputValue('#wo-so'); ok(so === '1341', 'next CNC number ' + so);
  await p.fill('#wo-qty', '8'); await click('[data-a="woIssue"]'); await p.waitForTimeout(800);
  const saved = await p.evaluate(() => window.__DB.docs.filter((d) => d.col === 'routings' && d.id === 'WO-1341').map((d) => d.data)[0] || null);
  ok(saved && saved.from === 'WO:1326' && saved.ops.length === 3 && saved.ops[0].setup, 'new WO saved with steps, from last run, one setup step');
  const job = await p.evaluate(() => (window.__DB.docs.find((d) => d.col === 'jobs' && d.id === 'so-1341') || {}).data || null);
  ok(job && job.qty === 8 && job.pn === '3000574', 'traveler issued, qty 8');
  // typing a part number in a blank form fills it too
  await p.evaluate(() => { const x = document.createElement('button'); x.dataset.nav = 'manage'; x.dataset.mtab = 'wo'; document.body.appendChild(x); x.click(); x.remove(); }); await p.waitForTimeout(300);
  await click('[data-a="woStart"]'); await p.waitForTimeout(300); await p.fill('#wo-pn', '3000574'); await p.dispatchEvent('#wo-pn', 'change'); await p.waitForTimeout(400);
  ok(await p.locator('text=Filled in from the last run').count() > 0, 'typing the part number fills from last run');
  await click('[data-a="woCancel"]');
  // paper CNC log row #1340 -> work order from the last run, not the generic template
  await p.evaluate(() => { const x = document.createElement('button'); x.dataset.paper = '1340'; x.dataset.floor = 'cnc'; document.body.appendChild(x); x.click(); x.remove(); }); await p.waitForTimeout(600);
  const mt = await p.evaluate(() => (document.querySelector('#modal') || document.body).innerText);
  ok(/Run program labeled 6\.5 PL/.test(mt) && !/COLD SAW/.test(mt) && !/Short stack/.test(mt), 'paper log stack uses last run of the SAME length');
  errs.forEach((e) => ok(false, 'page error: ' + e));
  await b.close(); srv.close(); console.log(bad ? bad + ' FAILED' : 'ALL GOOD'); process.exit(bad ? 1 : 0); })();
