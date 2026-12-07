/* اختبارات صندوق أوامر واتساب: الرسالة الكاملة، الناقصة، الصنف المش موجود،
   رقم مش متسجل، وإرجاع حركة اتسجلت. كل التسجيل بكود البرنامج نفسه. */
const GM = require('../logic.js');
const INBOX = require('../inbox.js');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok  ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  → ' + JSON.stringify(extra) : '')); }
}
function fresh() {
  const db = GM.emptyDB('2026-01-01');
  db.items = [
    { id: 'i1', code: 'H12', name: 'حديد 12', unit: 'طن', price: 1500, buy: 1000, cost: 0, types: [], units: [] },
    { id: 'i2', code: 'H16', name: 'حديد 16', unit: 'طن', price: 1600, buy: 1100, cost: 0, types: [], units: [] }
  ];
  db.partners = [
    { id: 's1', kind: 'supplier', name: 'مورد اختبار' },
    { id: 'c1', kind: 'customer', name: 'عميل اختبار' }
  ];
  return db;
}

console.log('1) رسالة كاملة — شراء 5 طن');
{
  const db = fresh();
  const r = INBOX.apply(db, { kind: 'purchase', item: 'حديد 12', qty: 5, price: 1000, partner: 'مورد اختبار' });
  ok('اتسجلت', r.ok === true, r);
  ok('عملت مستندين (أمر شراء + استلام)', (r.made || []).length === 2, r.made);
  ok('المخزون بقى 5', GM.physical(db, 'i1') === 5, GM.physical(db, 'i1'));
  ok('تكلفة المخزون 5000', GM.stockValue(db) === 5000, GM.stockValue(db));
  /* سالب = إحنا اللي علينا للطرف (المورد) */
  ok('علينا 5000 للمورد (آجل، مش مدفوع)', GM.partnerBalance(db, 's1') === -5000, GM.partnerBalance(db, 's1'));
  ok('الخزنة ماتلمستش (مفيش دفع افتراضي)', GM.accountBalance(db, 'a1') === 0, GM.accountBalance(db, 'a1'));
  ok('الدفتر متوازن: قيمة المخزون = اللي علينا', GM.stockValue(db) === -GM.partnerBalance(db, 's1'));
  const db2 = fresh();
  INBOX.apply(db2, { kind: 'purchase', item: 'حديد 12', qty: 5, price: 1000, partner: 'مورد اختبار', paid: true });
  ok('لما الرسالة تقول مدفوع: الخزنة -5000', GM.accountBalance(db2, 'a1') === -5000, GM.accountBalance(db2, 'a1'));
  ok('ولما تدفع: رصيد المورد صفر', GM.partnerBalance(db2, 's1') === 0, GM.partnerBalance(db2, 's1'));
}

console.log('2) رسالة ناقصة — مفيش سعر');
{
  const db = fresh();
  const v = INBOX.validate(db, { kind: 'purchase', item: 'حديد 12', qty: 5, partner: 'مورد اختبار' });
  ok('مرفوضة', v.ok === false, v);
  ok('اللي ناقص هو السعر بس', v.missing.length === 1 && v.missing[0] === 'price', v.missing);
  ok('في سؤال واحد عن السعر', /السعر/.test(v.question || ''), v.question);
  ok('مفيش أي مستند اتكتب', db.docs.length === 0, db.docs.length);
}

console.log('3) صنف مش موجود');
{
  const db = fresh();
  const v = INBOX.validate(db, { kind: 'sale', item: 'حديد 20', qty: 2, price: 1700, partner: 'عميل اختبار' });
  ok('مرفوضة', v.ok === false, v);
  ok('السبب: الصنف', v.missing.indexOf('item') >= 0, v.missing);
  ok('السؤال فيه اقتراحات من الموجود', /حديد/.test(v.question || ''), v.question);
  const ap = INBOX.apply(db, { kind: 'sale', item: 'حديد 20', qty: 2, price: 1700, partner: 'عميل اختبار' });
  ok('التسجيل اترفض ومفيش مستند', ap.ok === false && db.docs.length === 0);
}

console.log('4) رقم مُرسل مش متسجل');
{
  const senders = [{ phone: '+201000000001', company_id: 'co-A' }, { phone: '201000000002', company_id: 'co-B' }];
  const bad = INBOX.resolveCompany(senders, '+201099999999');
  ok('رقم غريب مرفوض', bad.ok === false && /مش متسجل/.test(bad.error), bad);
  const good = INBOX.resolveCompany(senders, '+20 100 000 0001');
  ok('رقم متسجل بمسافات اتقرا صح', good.ok === true && good.companyId === 'co-A', good);
  const good2 = INBOX.resolveCompany(senders, '00201000000002');
  ok('رقم من غير + اتقرا صح', good2.ok === true && good2.companyId === 'co-B', good2);
}

console.log('5) إرجاع حركة اتسجلت');
{
  const db = fresh();
  const r = INBOX.apply(db, { kind: 'purchase', item: 'حديد 12', qty: 5, price: 1000, partner: 'مورد اختبار' });
  const before = GM.stockValue(db);
  const rev = INBOX.reverse(db, r.reverseId, 'غلطة إدخال');
  ok('الإرجاع نجح', rev.ok === true, rev);
  ok('المخزون رجع صفر', GM.physical(db, 'i1') === 0, GM.physical(db, 'i1'));
  ok('قيمة المخزون رجعت صفر', GM.stockValue(db) === 0, GM.stockValue(db));
  ok('المستند الأصلي موجود ومعلّم كمعكوس (مفيش مسح)', db.docs.some(d => d.id === r.reverseId && d.reversed === true));
  ok('في حركة مخزون عكس اتضافت', (db.moves || []).filter(m => m.qty < 0).length >= 1, (db.moves || []).map(m => m.qty));
}

console.log('6) بيع بأكتر من الموجود');
{
  const db = fresh();
  const r = INBOX.apply(db, { kind: 'sale', item: 'حديد 12', qty: 3, price: 1500, partner: 'عميل اختبار' });
  ok('مرفوض لأن مفيش مخزون', r.ok === false, r);
  ok('الرسالة بتوضح إن المخزن فاضي', /فيه 0|غير كافي/.test(r.error || ''), r.error);
}

console.log('7) تحصيل ومصروف');
{
  const db = fresh();
  const rc = INBOX.apply(db, { kind: 'collect', amount: 500, partner: 'عميل اختبار' });
  ok('التحصيل اتسجل على الخزنة الافتراضية', rc.ok === true && rc.made.length === 1, rc);
  ok('رصيد الخزنة 500', GM.accountBalance(db, 'a1') === 500, GM.accountBalance(db, 'a1'));
  const ex = INBOX.apply(db, { kind: 'expense', amount: 200 });
  ok('مصروف من غير بند مرفوض', ex.ok === false && ex.missing.indexOf('cat') >= 0, ex);
}

console.log('8) الوصف اللي بيتعرض على الشاشة');
{
  const db = fresh();
  const d = INBOX.describe(db, { kind: 'purchase', item: 'حديد 16', qty: 2, price: 1100, partner: 'مورد اختبار' });
  ok('الوصف فيه الصنف والكمية والسعر والطرف', /حديد 16/.test(d.text) && /2/.test(d.text) && /1,100|1100/.test(d.text) && /مورد اختبار/.test(d.text), d.text);
  const d2 = INBOX.describe(db, { kind: 'purchase', item: 'حديد 16', qty: 2 });
  ok('الوصف الناقص بيقول ناقص إيه', d2.ok === false && /ناقص/.test(d2.text), d2);
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
