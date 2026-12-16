// node tools/count_test.js — daily cycle-count plan
const C = require('../countplan.js'); let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('FAIL', m); } };
const D = C.DAY, day = new Date('2026-12-16T00:00:00').getTime();
const items = [{ s: 'A', pn: 'R1', d: 'ALUMINUM SCREEN 32" X 900\'', u: 'Roll' }, { s: 'C1', pn: 'CAN1', d: 'CAN', u: 'EA', low: 1 }, { s: 'C1', pn: 'CAN2', d: 'CAN', u: 'EA' }, { s: 'B', pn: 'RES', d: 'RESIN', u: 'LBS' }, { s: 'C1', pn: 'CAN3', d: 'CAN', u: 'EA' }, { s: 'C1', pn: 'CAN4', d: 'CAN', u: 'EA' }];
const users = { CAN1: { ariel: 5, miguel: 1 }, CAN2: { ariel: 9 }, CAN3: { ariel: 2 }, CAN4: { ariel: 1, ex: 50 }, R1: { rene: 3 } };
const base = { items, users, groupPeople: { A: ['rene'], B: [], C1: ['ariel', 'miguel'] }, active: ['ariel', 'miguel', 'rene'], cap: 2, dayStart: day };
let P = C.planDay(Object.assign({ counts: [] }, base));
console.log(JSON.stringify(Object.fromEntries(Object.entries(P.by).map(([k, v]) => [k, v.map((x) => x.pn)]))), 'waiting', P.waiting.map((x) => x.pn), 'noOne', P.noOne.map((x) => x.pn));
ok(P.by.ariel[0].pn === 'CAN1', 'low first, to the main user'); ok(P.noOne.some((x) => x.pn === 'RES'), 'no-one pool'); ok(!P.by.ex, 'inactive people never assigned');
ok(Object.values(P.by).every((L) => L.length <= 2), 'cap');
// counted today: plan does not change; counted 3 days ago: not due (30 days), low not due within 7
P = C.planDay(Object.assign({ counts: [{ k: 'CAN2', at: day + 3600e3 }] }, base)); ok(P.who.CAN2 === 'ariel', 'today count keeps plan');
P = C.planDay(Object.assign({ counts: [{ k: 'CAN2', at: day - 3 * D }, { k: 'CAN1', at: day - 3 * D }] }, base)); ok(!P.who.CAN2 && !P.who.CAN1, 'recent counts not due');
P = C.planDay(Object.assign({ counts: [{ k: 'CAN1', at: day - 8 * D }, { k: 'CAN2', at: day - 8 * D }] }, base)); ok(P.who.CAN1 && !P.who.CAN2, 'low re-count after 7 days, others after 30');
ok(C.total(3, 0.5) === 3.5 && C.isRoll(items[0]) && !C.isRoll(items[1]), 'rolls');
console.log(bad ? bad + ' FAILED' : 'all passed'); process.exit(bad ? 1 : 0);
