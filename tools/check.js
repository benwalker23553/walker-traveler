// Smoke test before every push (Dec 7, after an update froze the tablets): the app must start, draw the main screens,
// not throw, and not hammer the server in a loop when the network is down. Run: node tools/check.js
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path'), http = require('http');
const root = path.join(__dirname, '..'); const fake = fs.readFileSync(path.join(__dirname, 'fakesb.js'), 'utf8');
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/^\/+/, '') || 'index.html'); fs.readFile(fs.existsSync(f) && fs.statSync(f).isFile() ? f : path.join(root, 'index.html'), (e, d) => { r.writeHead(200, { 'content-type': /\.js$/.test(f) ? 'application/javascript' : /\.json$/.test(f) ? 'application/json' : 'text/html' }); r.end(d); }); }).listen(0);
const URL = 'http://localhost:' + srv.address().port + '/index.html';
let bad = 0; const fail = (m) => { bad++; console.log('FAIL', m); };
(async () => { const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  for (const mode of ['online', 'offline']) for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    const c = await b.newContext({ viewport: vp }); const p = await c.newPage(); const errs = [];
    p.on('pageerror', (e) => { errs.push(e.message.slice(0, 160)); if (process.env.STACK) console.log(e.stack.split('\n').slice(0,5).join(' // ')); });
    await c.addInitScript((m) => { if (m === 'offline') window.__FAIL = 1; sessionStorage.setItem('wt-resume', JSON.stringify({ id: 'ben', at: Date.now(), view: 'home' })); }, mode);
    await c.route(/lib\/supabase-2/, (r) => r.fulfill({ contentType: 'application/javascript', body: fake }));
    await c.route(/^https?:\/\/(?!localhost)/, (r) => r.fulfill({ body: '' }));
    await p.goto(URL); await p.waitForTimeout(3000);
    const tag = mode + ' ' + vp.width + 'px';
    if (!(await p.evaluate(() => window.__wtStarted))) fail(tag + ': app did not start');
    for (const v of ['home', 'list', 'dock', 'chg', 'xpq', 'sales', 'board', 'floor', 'pm', 'xl', 'usage', 'bins', 'icount']) { await p.evaluate((v) => { const x = document.createElement('button'); x.dataset.nav = v; x.id = 'zz'; document.body.appendChild(x); x.click(); x.remove(); }, v); await p.waitForTimeout(250); if (!(await p.locator('#main .wrap').count())) fail(tag + ': screen ' + v + ' blank'); }
    const n0 = await p.evaluate(() => window.__RPCN || 0); await p.waitForTimeout(4000); const n1 = await p.evaluate(() => window.__RPCN || 0);
    if (n1 - n0 > 40) fail(tag + ': ' + (n1 - n0) + ' server calls in 4 s (loop?)');
    const own = await p.evaluate(() => { const m = new RegExp('const APP_' + 'BUILD = .(\\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d).;').exec(document.documentElement.innerHTML); return m && m[1]; });
    if (!own) fail(tag + ': freeze guard cannot read the app version');
    errs.filter((e) => !/Failed to fetch|NetworkError|offline/.test(e)).forEach((e) => fail(tag + ': ' + e));
    console.log(tag, 'ok', own); await c.close(); }
  await b.close(); srv.close(); console.log(bad ? bad + ' problem(s) — do NOT push' : 'ALL GOOD'); process.exit(bad ? 1 : 0); })();
