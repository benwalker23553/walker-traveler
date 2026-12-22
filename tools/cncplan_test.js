// Rules for the CNC build plan, pull list and forecast (Ben + Joseph, Dec 22). Made-up parts only. Run: node tools/cncplan_test.js
const C = require('../cncplan.js'); let bad = 0;
const eq = (a, b, m) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) { bad++; console.log('FAIL', m, 'got', x, 'want', y); } else console.log('ok  ', m); };
const at = (s) => new Date(s + 'T10:00:00').getTime(), TUE = at('2026-12-22'), SAT = at('2026-12-26');
// workdays: weekends and Christmas are skipped
eq(C.workday(TUE, 0), '2026-12-22', 'today is a workday'); eq(C.workday(TUE, 3), '2026-12-28', 'three workdays on skips Christmas and the weekend');
eq(C.workday(SAT, 0), '2026-12-28', 'Saturday counts as Monday'); eq(C.weekEnd(SAT), '2027-01-01', 'a weekend belongs to the coming week');
// day a traveler reaches welding
eq(C.weldDay({ steps: 0 }, TUE), '2026-12-22', 'at welding now'); eq(C.weldDay({ steps: 3 }, TUE), '2026-12-24', 'three steps left is two days');
eq(C.weldDay({ steps: 12, pri: true }, TUE), '2026-12-24', 'a priority job is at most two days out'); eq(C.weldDay({ steps: 1, past: true }, TUE), null, 'past welding has no day');
eq(C.weldDay({ due: '2027-01-20' }, TUE), '2027-01-20', 'paper goes by due date'); eq(C.weldDay({ due: '2026-12-01' }, TUE), '2026-12-22', 'a late paper traveler is today'); eq(C.weldDay({}, TUE), '', 'nothing known');
eq(['2026-12-21', '2026-12-24', '2026-12-29', '2027-01-20', ''].map((d) => C.group(d, TUE)), ['today', 'week', 'next', 'later', 'later'], 'pull list groups');
// tally
const T = C.tally([{ pn: 'AB-1', qty: 10, day: '2026-12-22', so: 1 }, { pn: 'ab1', qty: 5, day: '2026-12-24', so: 2 }, { pn: 'ZZ', qty: 7, day: '', so: 2 }], TUE);
eq([T[0].pn, T[0].today, T[0].week, T[0].total, T[0].so], ['AB-1', 10, 5, 15, ['1', '2']], 'tally adds the same part, however it is typed'); eq([T[1].later, T[1].total], [7, 7], 'no day goes to later');
// advisor: only the newest week counts, the last column is what comes after week 8, a part with no parts list is reported
const row = (o, l, d, q, a) => ({ advisor_week: a ? 50 : 51, advisor_date: a || '2026-12-15', oem_part_number: o, walker_part_number: '', week_label: l, week_date: d, quantity: q });
const A = C.advisor([row('OEM1', 'this_week', '2026-12-14', 100), row('OEM1', 'next_week', '2026-12-21', 10), row('OEM1', 'week4', '2027-01-25', 20), row('OEM1', '90_days', '2027-04-30', 90), row('OEM1', 'next_week', '2026-12-14', 999, '2026-12-08'), row('NOBOM', 'next_week', '2026-12-21', 5)], (pn) => (pn === 'OEM1' ? [{ pn: 'P1', per: 2 }] : []), TUE);
eq(A.week, 51, 'newest advisor'); eq(A.parts.P1.month, 20, 'month: next four weeks, times pieces per unit, last week left out'); eq(A.parts.P1.d90 > 60 && A.parts.P1.d90 < 240, true, '90 days takes only part of the last column: ' + A.parts.P1.d90); eq(A.miss, ['NOBOM'], 'no parts list is reported');
eq(C.advisor([], () => [], TUE), null, 'no advisor');
// plan
const P = (x) => C.plan(x, TUE);
let p = P({ onHand: 25, wo: 0, need: 10, needSoon: 0, advMonth: 150, adv90: 330, mo: 100 }); eq([p.st, p.build, p.d90], ['now', 450, 330], 'under 30 days on hand: build now, about four months');
p = P({ onHand: 8, wo: 24, need: 24, needSoon: 24, mo: 2 }); eq([p.st, p.short], ['now', 16], 'short for this week even with a CNC traveler running');
p = P({ onHand: null, need: 5 }); eq([p.st, p.build], ['count', 0], 'never counted: count it, no quantity');
p = P({ onHand: 1000, mo: 50 }); eq([p.st, p.build], ['ok', 0], 'plenty'); p = P({ onHand: 0 }); eq([p.st, p.build], ['ok', 0], 'no use, no demand');
p = P({ onHand: 200, need: 0, mo: 100 }); eq([p.st, p.start], ['plan', '2027-02-08'], 'start two weeks before it runs out, moved to the next workday'); p = P({ onHand: 100, adv90: 50, mo: 60 }); eq(p.d90, 180, 'the higher of advisor and 12-month use');
eq([0, 1, 26, 201].map(C.roundUp), [0, 25, 50, 250], 'rounding');
// covered travelers: oldest first, never promise the shelf twice, leave started and hand-made ones
eq(C.covered([{ id: 'b', qty: 30, at: 2, auto: true }, { id: 'a', qty: 30, at: 1, auto: true }, { id: 'c', qty: 5, at: 0, auto: true, started: true }, { id: 'd', qty: 5, at: 0, auto: false }], 50), ['a'], 'covered by the shelf');
// counts
const N = C.counts([{ item_id: 'P-1', notes: 'x — counted 25 (book was 0)', created_at: '2026-12-22T15:00:00Z', created_by: 'count:joseph' }, { item_id: 'P1', notes: 'counted 9 (matched the book)', created_at: '2026-12-01T15:00:00Z', created_by: 'count:joe' }, { item_id: 'Q', notes: 'received 5' }]);
eq([N.P1.count, N.P1.by, N.Q], [25, 'joseph', undefined], 'newest count wins, other notes are skipped');
console.log(bad ? bad + ' FAILED' : 'ALL GOOD'); process.exit(bad ? 1 : 0);
