/* المدقق: عكس تحصيل فاتورة نقدية بإيد لازم يخلي البند السادس أحمر ويسمّي الفاتورة.
   Run: node tests/audit-cash.test.js */
var GM = require('../logic.js'), A = require('../audit.js');
var pass = 0, fail = 0;
function ok(c, n, x) { if (c) pass++; else { fail++; console.log('FAIL ' + n + '  ' + (x === undefined ? '' : JSON.stringify(x))); } }
var db = GM.emptyDB('2026-12-01');
db.items.push({ id: 'i1', code: 'X', name: 'لوح', unit: 'قطعة', price: 50, min: 0, cost: 0, cat: 'product', types: [], units: [] });
db.partners.push({ id: 'c1', kind: 'customer', name: 'عميل' });
db.partners.push({ id: 's1', kind: 'supplier', name: 'مورد' });
db.accounts[0].opening = 100000;
db.settings = { defaultPayMode: 'cash', autoAccount: db.accounts[0].id };
var po = GM.createPO(db, { date: '2026-12-05', partnerId: 's1', lines: [{ itemId: 'i1', qty: 100, price: 20, factor: 1 }] });
GM.receivePO(db, po.id, {});
var so = GM.createSO(db, { date: '2026-12-07', partnerId: 'c1', lines: [{ itemId: 'i1', qty: 12, price: 50, factor: 1 }] });
GM.deliverSO(db, so.id);
var inv = GM.invoiceSO(db, so.id).ok;
var before = A.run(db);
ok(before.failed === 0, 'قبل العكس: الفحص أخضر', before.failed);
var rc = db.docs.filter(function (d) { return d.auto && d.sourceId === inv.id; })[0];
ok(!!rc, 'فيه تحصيل تلقائي للفاتورة');
var rev = GM.reverseDoc(db, rc.id);
ok(rev && !rev.error, 'عكس التحصيل نجح', rev && rev.error);
var after = A.run(db);
var c = after.checks.filter(function (x) { return (x.key || x.id) === 'cashauto'; })[0];
ok(after.failed >= 1, 'بعد العكس: الفحص أحمر', after.failed);
ok(c && !c.ok, 'البند السادس بقى أحمر');
var bad = (c && (c.items || c.bad)) || [];
ok(bad.some(function (b) { return b.doc === inv.no; }), 'البند السادس سمّى الفاتورة', bad);
ok(bad.some(function (b) { return /اتعكست/.test(String(b.note || '')); }), 'الملاحظة بتقول إن التحصيل اتعكس', bad);
console.log((fail ? '✗ ' : '✓ ') + pass + ' نجح، ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
