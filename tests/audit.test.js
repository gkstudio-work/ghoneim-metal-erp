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
  const EXPECTED = ['moves', 'stock', 'partners', 'accounts', 'profit', 'links', 'cashauto', 'zeroprice', 'saleprice', 'priceest', 'invslices', 'prmats'];
  ok(r.checks.map(c => c.id).join(',') === EXPECTED.join(','),
    'المدقق بيفحص الـ12 بند دي بالظبط وبنفس الترتيب (لو بند اتشال أو اتضاف الاختبار بيفشل)',
    r.checks.map(c => c.id).join(','));
  ok(r.total === EXPECTED.length, 'عدد البنود = ' + EXPECTED.length, String(r.total));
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

console.log('8) فاتورة نقدية من غير تحصيل تلقائي');
{
  const db = cleanBook();
  const inv = db.docs.filter(d => d.kind === 'invoice')[0];
  inv.payMode = 'cash';
  db.docs = db.docs.filter(d => d.sourceId !== inv.id);
  const c = check(AUDIT.run(db), 'cashauto');
  ok(c.ok === false, 'المدقق لقط الفاتورة النقدية اللي مفيش لها تحصيل تلقائي');
  ok(JSON.stringify(c.bad).includes(inv.no), 'رقم الفاتورة مذكور', JSON.stringify(c.bad));

  /* التحصيل موجود بس معكوس = نفس الحكم، والسبب مختلف */
  const db2 = cleanBook();
  const inv2 = db2.docs.filter(d => d.kind === 'invoice')[0];
  inv2.payMode = 'cash';
  db2.docs.push({ id: 'autoX', kind: 'receipt', no: 'RC-9', date: inv2.date, partnerId: inv2.partnerId,
    sourceId: inv2.id, auto: true, reversed: true, lines: [], pay: [] });
  const c2 = check(AUDIT.run(db2), 'cashauto');
  ok(c2.ok === false, 'التحصيل التلقائي المعكوس بيلقطه كمان');
  ok(JSON.stringify(c2.bad).includes('اتعكست'), 'والسبب مكتوب: التحصيل التلقائي اتعكس', JSON.stringify(c2.bad));
}

console.log('9) مستند شراء دخل الدفتر بسعر صفر');
{
  const db = cleanBook();
  const po = GM.createPO(db, { partnerId: 's1', lines: [{ itemId: 'i1', qty: 1, price: 0 }] });
  GM.receivePO(db, po.id, {});
  const c = check(AUDIT.run(db), 'zeroprice');
  ok(c.ok === false, 'المدقق لقط سطر دخل بسعر صفر');
  ok(JSON.stringify(c.bad).includes('حديد'), 'الصنف مذكور', JSON.stringify(c.bad));
}

console.log('10) مستند بيع بسعر صفر');
{
  const db = cleanBook();
  /* البرنامج نفسه بيرفض يبيع بسعر صفر — البند ده شبكة أمان لو السعر وصل صفر بأي طريق تاني */
  const guard = GM.createSO(db, { partnerId: 'c1', lines: [{ itemId: 'i1', qty: 2, price: 0 }] });
  ok(!!guard.error, 'أمر البيع بسعر صفر مرفوض من الأصل', JSON.stringify(guard));
  const inv = db.docs.filter(d => d.kind === 'invoice')[0];
  inv.lines[0].price = 0;
  const c = check(AUDIT.run(db), 'saleprice');
  ok(c.ok === false, 'المدقق لقط سطر بيع سعره صفر (بيتحصّل من العميل ومحدش يخترعه)');
  ok(JSON.stringify(c.bad).includes('حديد'), 'الصنف مذكور', JSON.stringify(c.bad));
}

console.log('11) سعر كتبه البرنامج ومحتاج تأكيد المالك');
{
  const db = cleanBook();
  const inv = db.docs.filter(d => d.kind === 'invoice')[0];
  inv.lines[0].priceEst = true;
  const c = check(AUDIT.run(db), 'priceest');
  ok(c.ok === false, 'البند أحمر لحد ما المالك يأكد');
  ok(JSON.stringify(c.bad).includes(inv.no), 'المستند مذكور', JSON.stringify(c.bad));
  db.meta = db.meta || {}; db.meta.priceAckCount = 1;
  ok(check(AUDIT.run(db), 'priceest').ok === true, 'لما المالك يأكد البند يعدّي');
}

console.log('12) شغل موظف بره دفتر الشركة');
{
  const db = cleanBook();
  const c = check(AUDIT.run(db, { np: [{ who: 'موظف المخزن', docs: 2, moves: 0 }] }), 'npbooks');
  ok(c.ok === false, 'المدقق لقط نسخة موظف فيها شغل بره الدفتر');
  ok(JSON.stringify(c.bad).includes('موظف المخزن'), 'الموظف مذكور', JSON.stringify(c.bad));
  ok(check(AUDIT.run(db, { np: [{ who: 'موظف', docs: 0, moves: 0 }] }), 'npbooks').ok === true, 'نسخة فاضية مابتتحسبش');
}

console.log('13) العكس اللي مابيرجّعش شرائح التسليم — المدقق لازم يمسكه');
{
  const db = cleanBook();
  const so = db.docs.filter(d => d.kind === 'sale')[0];
  /* محاكاة الباج اللي المحاسب بلّغ عنه: العكس نقّص «مفوتر» على سطر أمر البيع بس،
     والشرائح فضلت مستهلكة — فإعادة الإصدار بتطلع بتكلفة صفر. */
  so.lines[0].invoiced = 0;
  const r = AUDIT.run(db);
  const c = check(r, 'invslices');
  ok(c.ok === false, 'المدقق لقط شرائح مستهلكة والسطر مش مفوتر', JSON.stringify(c.bad || []));
  ok(r.failed > 0, 'الدفتر مابقاش «سليم» — المدقق مابقاش يعدّي دفتر بايظ');
}

console.log('\n' + pass + '/' + (pass + fail) + ' اختبار ناجح');
process.exit(fail ? 1 : 0);
