/* مصروف مدفوع جزئيًا: البرنامج مابيعرضش «متبقي» للمصروفات أصلًا، وإجمالي المصروف
   هو المبلغ مرة واحدة — مش بيتضاعف لما دفعة تتسجل. */
var GM = require('../logic.js');
var pass = 0, fail = 0;
function ok(name, cond, extra) { if (cond) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name + (extra ? '  ' + extra : '')); } }

function book() {
  var db = GM.emptyDB('2026-01-01');
  db.accounts = [{ id: 'a1', name: 'الخزنة', kind: 'cash', opening: 1000 }];
  db.items = [{ id: 'i1', name: 'صنف', unit: 'قطعة', price: 10, cost: 0, cat: 'product', types: [] }];
  db.partners = [{ id: 's1', kind: 'supplier', name: 'مورد' }];
  db.whs = [{ id: 'w1', name: 'المخزن الرئيسي' }];
  return db;
}

var db = book();
var ex = GM.addExpense(db, { amount: 400, accountId: 'a1', date: '2026-01-05', note: 'صيانة' });
ok('المصروف اتسجل بـ400', GM.docTotal(ex) === 400, String(GM.docTotal(ex)));

/* مورد عليه 400 من أمر شراء، وبعدها دفعنا له 400 */
var po = GM.createPO(db, { date: '2026-01-03', partnerId: 's1', lines: [{ itemId: 'i1', qty: 4, price: 100 }] });
GM.receivePO(db, po.id, {});
/* الاستلام بيسدد تلقائيًا، فمفيش مستحق تاني — والدفعة الزيادة مرفوضة */
var pay = GM.addPayment(db, { partnerId: 's1', amount: 400, accountId: 'a1', ref: ex.no, date: '2026-01-06' });
ok('الدفعة الزيادة مرفوضة (مفيش مستحق تاني)', !!(pay && pay.error), pay && !pay.error ? 'اتقبلت' : '');

var sm = GM.expenseSummary(db, '2026-01-01', '2026-01-31');
ok('إجمالي المصروفات فضل 400 مش 800', sm.total === 400, String(sm.total));
ok('عدد المصروفات 1', sm.count === 1, String(sm.count));

var k = GM.kpis(db, '2026-01-01', '2026-01-31');
ok('مؤشر المصروفات في اللوحة 400', Math.abs(k.expenses - 400) < 1e-9, String(k.expenses));

var cash = GM.accountBalance(db, 'a1');
ok('الخزنة: 1000 - 400 (مصروف) - 400 (دفعة للمورد) = 200', Math.abs(cash - 200) < 1e-9, String(cash));

/* مفيش أي دالة في البرنامج بتحسب «متبقي» للمصروف */
var src = require('fs').readFileSync(require('path').join(__dirname, '..', 'logic.js'), 'utf8');
ok('البرنامج مابيحسبش متبقي للمصروف', !/expense[\s\S]{0,80}remaining/i.test(src));

console.log('---');
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
