// node tools/repeat_test.js — repeat CNC work orders fill from the last run (Ben, Dec 17)
const R = require('../repeat.js'); let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('FAIL', m); } };
const rt = (id, pn, at, ops, o) => Object.assign({ id, wo: true, master: false, floor: 'cnc', pn, name: pn + ' part', material: 'P.O. 1', at, by: 'joseph', dwgRev: '—', customer: 'N/A', ops: ops.map((t, k) => ({ n: String((k + 1) * 10).padStart(3, '0'), station: k === ops.length - 1 ? 'wash' : 'cnc', text: t })) }, o || {});
const RT = [
  rt('WO:1323', '3000574', 100, ['Set up jaws', 'Run program 6.5 PL', 'Give to racing']),
  rt('WO:1326', '3000574', 200, ['Setup jaws on ST30', 'Run program 6.5 PL', 'Give to racing']),
  rt('CWO:1294', '1005407', 300, ['SETUP: PULL THE PRINT', 'RUN 100 PCS OF 1005407 — NIPPLE', 'WASH']),
  rt('CWO:1295', '1005407', 400, ['SETUP: PULL THE PRINT', 'RUN 50 PCS OF 1005407', 'WASH'], { edited: true }),
  rt('WO:1400', 'X', 500, ['a', 'b'], { lines: [{ pn: '3000000', name: '7.5 PL', qty: 4 }, { pn: '3000021', name: '4.75 PL', qty: 2 }] }),
  { id: 'M:CNC 1004928', master: true, series: 'cnc', pn: '1004928', ops: [{ n: '010', station: 'cnc', text: 'x' }] },
];
const JOBS = [{ id: 'so-1326', rid: 'WO:1326', qty: 6, ts: 250, notes: [{ photo: 'photos/wo/1326-1.jpg', text: 'Drawing / part photo (this work order was written from it)' }, { photo: 'photos/x.jpg', text: 'scrap pic' }] },
  { id: 'so-1323', rid: 'WO:1323', qty: 6, ts: 110, notes: [] }];
let L = R.lastRun('3000-574', RT, JOBS); ok(L && L.no === '1326', 'newest run wins'); ok(L.runs === 2, 'two runs'); ok(L.photos.length === 1 && L.photos[0] === 'photos/wo/1326-1.jpg', 'drawing photo carried, not other photos');
let F = R.formFrom(L, '3000574'); ok(F.steps.length === 3 && F.steps[0].text === 'Setup jaws on ST30', 'steps copied'); ok(F.mat === 'P.O. 1' && F.floor === 'cnc', 'material + floor');
L = R.lastRun('1005407', RT, JOBS); ok(L && L.no === '1295', 'edited CNC-log WO counts, generic template does not');
F = R.formFrom(L, '1005407'); ok(F.steps[1].text === 'RUN 1005407', 'old quantity removed: ' + F.steps[1].text);
L = R.lastRun('3000021', RT, JOBS); F = R.formFrom(L, '3000021'); ok(L && F.pn === '3000021' && F.name === '4.75 PL', 'part on a multi-part work order');
ok(R.lastRun('1004928', RT, JOBS) === null, 'master CNC traveler is not an app run');
ok(R.lastRun('', RT, JOBS) === null && R.lastRun('9999999', RT, JOBS) === null, 'no match');
const LOG = [{ t: '1216', pn: '3000000', d: 'Toyota 7.5 PL', i: '2026-01-05' }, { t: '1220', pn: '3000000', d: 'Toyota 7.5 PL', i: '2026-01-20' }, { t: '1236', pn: '1002173', d: 'Hose stop', i: '2026-03-01' }, { t: '1278', pn: 'FX1002', d: 'mold', i: '2026-05-01' }, { t: '1240', pn: 'N\\A', d: 'pin' }];
const RL = R.repeatList(LOG, RT, JOBS, { '1002173': { rev: 'A' } });
const g = (k) => RL.find((x) => x.k === k);
ok(g('3000000') && g('3000000').n === 3 && g('3000000').steps, '3000000: 2 log runs + app WO, steps on file');
ok(g('1002173') && !g('1002173').steps && g('1002173').print, '1002173: print, no steps yet');
ok(!g('FX1002') && !g('NA'), 'molds and N/A left out');
ok(RL[0].steps, 'parts with steps first');
console.log(RL.slice(0, 5).map((x) => x.pn + ':' + x.n + (x.steps ? ':steps' : '')).join(' '));
console.log(bad ? bad + ' FAILED' : 'all passed'); process.exit(bad ? 1 : 0);
