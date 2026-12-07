/* اختبارات المدقق: دفتر سليم لازم يعدّي، وكل ثابت لازم يمسك الغلط لما نكسره. */
const path = require('path');
const GM = require(path.join(__dirname, '..', 'logic.js'));
const AUDIT = require(path.join(__dirname, '..', 'audit.js'));

let pass = 0, fail = 0;
function ok(cond, label, extra) {
  if (cond) { pass++; console.log('  ✓ ' + label); }
  else { fail++; console.log('  ✗ ' + label + (extra ? '  → ' + extra : '')); }
}
function check(r, id) { return r.checks.filter(c => c.id === id)[0] || { ok: null }; }

function cleanBook() {
  const db = GM.emptyDB('2026-01-01');
  db.items = [{ id: 'i1', code: 'A', name: 'حديد', unit: 'طن', price: 1500, buy: 1000, cost: 0, types: [], units: [] }];
  db.partners = [{ id: 's1', kind: 'supplier', name: 'مورد' }, { id: 'c1', kind: 'customer', name: 'عميل' }];
  db.settings = { defaultPayMode: 'credit', autoAccount: 'a1' };
  const po = GM.createPO(db, { partnerId: 's1', lines: [{ itemId: 'i1', qty: 10, price: 1000 }] });
  GM.receivePO(db, po.id, {});
  const so = GM.createSO(db, { partnerId: 'c1', lines: [{ itemId: 'i1', qty: 4, price: 1500 }] });
  GM.deliverSO(db, so.id, [{ soLineId: so.lines[0].id, qty: 4 }]);
  GM.invoiceSO(db, so.id, [{ soLineId: so.lines[0].id, qty: 4 }]);
  GM.addExpense(db, { amount: 300, accountId: 'a1', note: 'كهربا' });
  return db;
}

console.log('0) التكلفة على سطر أمر البيع مش على الفاتورة (الحالة اللي كانت بتطلع فرق كاذب)');
{
  const db = cleanBook();
  const inv = db.docs.filter(d => d.kind === 'invoice')[0];
  const so = db.docs.filter(d => d.kind === 'sale')[0];
  inv.lines.forEach(l => { delete l.cost; });
  ok(so.lines[0].cost > 0, 'تكلفة سطر أمر البيع موجودة', String(so.lines[0].cost));
  const r = AUDIT.run(db);
  const p2 = check(r, 'profit');
  ok(p2.ok === true, 'المدقق مابيبلّغش فرق كاذب لما التكلفة على أمر البيع', JSON.stringify(p2.bad || []));
  ok(r.failed === 0, 'الدفتر كله بيعدّي', String(r.failed));
  const pf = GM.profitFor(db);
  ok(Math.abs(pf.cogs - 4000) < 0.01, 'التكلفة اللي الشاشة بتحسبها = ٤ × ١٠٠٠', String(pf.cogs));
}

console.log('0ب) مرتجع عميل مايعملش فرق كاذب');
{
  const db = cleanBook();
  GM.createReturn(db, { partnerId: 'c1', dir: 'in', lines: [{ itemId: 'i1', qty: 1, price: 1500 }] });
  const r = AUDIT.run(db);
  const p3 = check(r, 'profit');
  ok(p3.ok === true, 'المرتجع داخل في الحساب بنفس القاعدة', JSON.stringify(p3.bad || []));
}

console.log('1) دفتر سليم');
{
  const db = cleanBook();
  const r = AUDIT.run(db);
  ok(r.total === 7, 'المدقق بيفحص 7 ثوابت (زاد بند التحصيل التلقائي للفاتورة النقدية)');
  r.checks.forEach(c => ok(c.ok, 'الثابت سليم: ' + c.title, c.detail));
  ok(r.failed === 0, 'مفيش أي فرق في دفتر سليم');
  ok(GM.physical(db, 'i1') === 6, 'الرصيد 6 بعد البيع (اختبار الكتاب نفسه)');
}

console.log('2) حركة مخزون ناقصة');
{
  const db = cleanBook();
  db.moves.pop();
  const r = AUDIT.run(db);
  ok(check(r, 'moves').ok === false, 'المدقق لقط المستند اللي حركته ناقصة');
  ok(JSON.stringify(check(r, 'moves').bad).includes('DN-'), 'المسؤول عنه مذكور بالرقم', JSON.stringify(check(r, 'moves').bad));
}

console.log('2ب) أمر تشغيل مفتوح = مفيش فرق، وبعد الإنهاء من غير حركة = فرق');
{
  const db = cleanBook();
  const pr = GM.createPR(db, { itemId: 'i1', qty: 5, stages: [{ pieces: 5, rate: 6 }], materials: 10 });
  const openRun = AUDIT.run(db);
  ok(check(openRun, 'moves').ok === true, 'أمر تشغيل مفتوح مابيطلعش فرق', JSON.stringify(check(openRun, 'moves').bad));

  GM.finishPR(db, pr.id);                                /* اتقفل: المفروض بقى له حركة */
  db.moves = db.moves.filter(m => m.docId !== pr.id);    /* نشيل حركته زي لو ضاعت */
  const doneRun = AUDIT.run(db);
  ok(check(doneRun, 'moves').ok === false, 'أمر تشغيل مقفول من غير حركة بيطلع فرق');
  ok(JSON.stringify(check(doneRun, 'moves').bad).includes('PR-'), 'رقم الأمر مذكور', JSON.stringify(check(doneRun, 'moves').bad));

  /* والإصلاح القديم: أمر مقفول حركته موجودة لكن الكمية غلط */
  const db2 = cleanBook();
  const pr2 = GM.createPR(db2, { itemId: 'i1', qty: 4, stages: [{ pieces: 4, rate: 5 }], materials: 0 });
  GM.finishPR(db2, pr2.id);
  db2.moves.filter(m => m.docId === pr2.id).forEach(m => { m.qty = m.qty - 1; });
  const r2 = AUDIT.run(db2);
  ok(check(r2, 'moves').ok === false, 'أمر مقفول بكمية حركة غلط بيطلع فرق');
}

console.log('3) رصيد صنف مش مطابق للوطات');
{
  const db = cleanBook();
  const orig = GM.physical;
  GM.physical = () => 999;
  const r = AUDIT.run(db);
  GM.physical = orig;
  ok(check(r, 'stock').ok === false, 'المدقق لقط فرق الرصيد عن اللوطات');
}

console.log('4) رصيد طرف غلط');
{
  const db = cleanBook();
  const orig = GM.partnerBalance;
  GM.partnerBalance = () => 999;
  const r = AUDIT.run(db);
  GM.partnerBalance = orig;
  ok(check(r, 'partners').ok === false, 'المدقق لقط فرق رصيد الطرف');
}

console.log('5) رصيد خزنة غلط');
{
  const db = cleanBook();
  const orig = GM.accountBalance;
  GM.accountBalance = () => 12345;
  const r = AUDIT.run(db);
  GM.accountBalance = orig;
  ok(check(r, 'accounts').ok === false, 'المدقق لقط فرق رصيد الخزنة');
}

console.log('6) ربح غلط');
{
  const db = cleanBook();
  const orig = GM.profitFor;
  GM.profitFor = () => ({ revenue: 6000, cogs: 4000, expenses: 300, profit: 5000 });
  const r = AUDIT.run(db);
  GM.profitFor = orig;
  ok(check(r, 'profit').ok === false, 'المدقق لقط فرق الربح');
}

console.log('7) رقم مستند مكرر + رابط مقطوع');
{
  const db = cleanBook();
  db.docs[1].no = db.docs[0].no;
  db.docs[2].lines[0].itemId = 'ghost';
  const r = AUDIT.run(db);
  ok(check(r, 'links').ok === false, 'المدقق لقط التكرار والرابط المقطوع');
  const d = JSON.stringify(check(r, 'links').bad);
  ok(d.includes('مكرر') && d.includes('مش موجود'), 'السببين مذكورين', d);
}

console.log('\n' + pass + '/' + (pass + fail) + ' اختبار ناجح');
process.exit(fail ? 1 : 0);
