/* GHONEIM METAL — اختبار «الطرف اليتيم».
   الاسم الجديد اللي بيتكتب في خانة الطرف (تحصيل/دفع + باني أمر البيع/الشراء)
   ممنوع يتعمل إلا جوّه الحفظ: إلغاء أو فشل = صفر أطراف جديدة، ونجاح = طرف واحد بس.
   التشغيل: node tests/partnerorphan.test.js
   الاختبار بياخد الكود من app.js نفسه (مش نسخة منه) عشان لو الإصلاح رجع يرجع أحمر. */
var fs = require('fs');
var path = require('path');
var GM = require('../logic.js');

/* بيقبل مسار نسخة تانية من app.js (زي اللي على اللايف) عشان المدقق يقدر يفحصها:
     node tests/partnerorphan.test.js                      → ../app.js
     node tests/partnerorphan.test.js /tmp/live-app.js      → أي نسخة */
var APP = process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, '..', 'app.js');
var SRC = fs.readFileSync(APP, 'utf8');
console.log('الكود تحت الاختبار: ' + APP);

var pass = 0, fail = 0, failures = [];
function test(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; failures.push({ name: name, msg: e && e.message }); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); }
}
function eq(a, b, what) { if (a !== b) throw new Error((what || 'مش متساوي') + ': ' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b)); }
function near(a, b, what) { if (Math.abs(Number(a) - Number(b)) > 0.005) throw new Error((what || 'رقم') + ': ' + a + ' ≠ ' + b); }
function ok(c, what) { if (!c) throw new Error(what || 'الشرط مش متحقق'); }

/* ---------- استخراج كود حقيقي من app.js ---------- */
/* بيرجع نص الكود من أول marker لحد آخر قوس متوازن معاه (مع تخطي النصوص والتعليقات) */
function blockFrom(src, marker) {
  var i = src.indexOf(marker);
  if (i < 0) throw new Error('مش لاقي «' + marker + '» في app.js — يمكن الإصلاح اتشال أو اتغير اسمه');
  var j = src.indexOf('{', i);
  if (j < 0) throw new Error('مفيش بلوك بعد «' + marker + '»');
  var depth = 0, state = 0;   /* 0=عادي 1=' 2=" 3=` 4=// 5=/* */
  for (var k = j; k < src.length; k++) {
    var c = src[k], n = src[k + 1];
    if (state === 0) {
      if (c === "'") state = 1;
      else if (c === '"') state = 2;
      else if (c === '`') state = 3;
      else if (c === '/' && n === '/') { state = 4; k++; }
      else if (c === '/' && n === '*') { state = 5; k++; }
      else if (c === '{') depth++;
      else if (c === '}') { depth--; if (depth === 0) return src.slice(i, k + 1); }
    } else if (state === 1) { if (c === '\\') k++; else if (c === "'") state = 0; }
    else if (state === 2) { if (c === '\\') k++; else if (c === '"') state = 0; }
    else if (state === 3) { if (c === '\\') k++; else if (c === '`') state = 0; }
    else if (state === 4) { if (c === '\n') state = 0; }
    else if (state === 5) { if (c === '*' && n === '/') { state = 0; k++; } }
  }
  throw new Error('قوس البلوك مش مقفول بعد «' + marker + '»');
}
function fnFrom(name) { return blockFrom(SRC, 'function ' + name + '('); }

var EXTRACT_ERR = null;
try {
  var SRC_NORMAR = fnFrom('normAr');
var SRC_LEV = fnFrom('lev');
var SRC_NEAR = fnFrom('nearName');
var SRC_LOCK = fnFrom('lockNow');
var SRC_PFT = fnFrom('partnerFromTyped');
var SRC_PEND = fnFrom('partnerPending');
var SRC_PT = blockFrom(SRC, "var pT = $('#dPartnerT');");
var SRC_PS = blockFrom(SRC, "var ps = $('#dPartner');");
  var SRC_SAVE = blockFrom(SRC, "$('#dSave').onclick = function () {");
} catch (eX) {
  EXTRACT_ERR = eX;
}
if (EXTRACT_ERR) {
  console.log('  FAIL الكود ده لسه فيه الغلطة الأصلية: ' + EXTRACT_ERR.message);
  console.log('\nالنتيجة: 0 ناجح، 1 فاشل');
  process.exit(1);
}

/* الدوال المساعدة الحقيقية (normAr / lev / nearName / lockNow) */
var H = new Function('GM',
  'var LOCKS = {};\n' + SRC_NORMAR + '\n' + SRC_LEV + '\n' + SRC_NEAR + '\n' + SRC_LOCK +
  '\nreturn { normAr: normAr, nearName: nearName, lockNow: lockNow };')(GM);

/* ---------- دفتر اختبار ---------- */
function book() {
  var db = GM.emptyDB('2026-12-01');
  db.settings = db.settings || {};
  db.accounts = [{ id: 'a1', name: 'الخزنة', kind: 'cash', opening: 0 }];
  db.whs = [{ id: 'w1', name: 'المخزن الرئيسي' }];
  db.items = [{ id: 'i1', code: 'A1', name: 'حامل جانبي', unit: 'قطعة', buy: 60, price: 100, min: 0, cost: 60, cat: 'product', types: [], units: [], costRows: [] }];
  db.partners = [
    { id: 'c1', kind: 'customer', name: 'شركة النور', phone: '' },
    { id: 's1', kind: 'supplier', name: 'مورد الحديد', phone: '' }
  ];
  var po = GM.createPO(db, { partnerId: 's1', date: '2026-12-01', lines: [{ itemId: 'i1', qty: 100, price: 60 }] });
  if (po && po.error) throw new Error('تجهيز المخزون فشل: ' + po.error);
  var rc = GM.receivePO(db, po.id, { date: '2026-12-01' });
  if (rc && rc.error) throw new Error('استلام تجهيز المخزون فشل: ' + rc.error);
  return db;
}
function partners(db, kind) { return db.partners.filter(function (p) { return p.kind === kind; }); }
function docs(db) { return db.docs.filter(function (d) { return d.kind !== 'purchase' || true; }); }

/* ================= الجزء الأول: التحصيل / الدفع ================= */
/* بيشغّل partnerFromTyped + partnerPending من app.js نفسه */
function payKit(db) {
  var st = { newok: '', saved: 0 };
  var api = new Function('GM', 'db', 'nearOkSet', 'nearOkName', 'save', 'isOwner', 'normAr', 'nearName',
    SRC_PFT + '\n' + SRC_PEND +
    '\nreturn { fromTyped: partnerFromTyped, pending: partnerPending };')(
      GM, db,
      function (n) { st.newok = String(n || ''); },
      function () { return st.newok; },
      function () { st.saved++; },
      function () { return true; },
      H.normAr, H.nearName);
  api.st = st;
  return api;
}

console.log('\n— التحصيل/الدفع: الطرف بيتعمل جوّه الحفظ بس —');

test('١) تحصيل باسم جديد + المستند فشل → صفر أطراف جديدة وصفر مستندات', function () {
  var db = book(), kit = payKit(db);
  var before = partners(db, 'customer').length, docsBefore = db.docs.length;
  var typed = kit.fromTyped('عميل جديد تمامًا', 'customer');
  eq(typed.create, 'عميل جديد تمامًا', 'الدالة قالت: جديد (من غير ما تعمله)');
  eq(partners(db, 'customer').length, before, 'مفيش طرف اتعمل وقت الكتابة');
  var pend = kit.pending(typed, 'customer', 'التحصيل');
  eq(partners(db, 'customer').length, before + 1, 'الطرف المؤقت اتعمل وقت التسجيل');
  var res = GM.addReceipt(db, { partnerId: pend.id, amount: 500, accountId: 'a1', date: '2026-12-02' });
  ok(res && res.error, 'المستند المفروض يفشل (مبلغ أكبر من مديونية عميل جديد)');
  pend.done(res);
  eq(partners(db, 'customer').length, before, 'الطرف اتشال بعد فشل المستند');
  eq(db.docs.length, docsBefore, 'مفيش مستند اتسجل');
});

test('٢) تحصيل باسم جديد + حفظ ناجح → طرف واحد بس والمبلغ عليه', function () {
  var db = book(), kit = payKit(db);
  var before = partners(db, 'customer').length;
  var pend = kit.pending(kit.fromTyped('عميل جديد تمامًا', 'customer'), 'customer', 'التحصيل');
  var res = GM.addReceipt(db, { partnerId: pend.id, amount: 500, accountId: 'a1', date: '2026-12-02', advance: '1' });
  ok(res && !res.error, 'التحصيل نجح: ' + (res && res.error));
  pend.done(res);
  eq(partners(db, 'customer').length, before + 1, 'طرف جديد واحد بس');
  eq(res.partnerId, pend.id, 'المستند على الطرف الجديد');
  near(Math.abs(GM.partnerBalance(db, pend.id)), 500, 'رصيد الطرف الجديد');
  eq(db.partners.filter(function (p) { return p.name === 'عميل جديد تمامًا'; }).length, 1, 'الاسم متكررش');
});

test('٣) دفع لمورد جديد + فشل → صفر موردين، ونجاح → مورد واحد والمبلغ عليه', function () {
  var db = book(), kit = payKit(db);
  var before = partners(db, 'supplier').length;
  var pend = kit.pending(kit.fromTyped('مورد جديد', 'supplier'), 'supplier', 'الدفع');
  var bad = GM.addPayment(db, { partnerId: pend.id, amount: 300, accountId: 'ghost', date: '2026-12-02' });
  ok(bad && bad.error, 'الدفع المفروض يفشل (حساب مش موجود)');
  pend.done(bad);
  eq(partners(db, 'supplier').length, before, 'المورد اتشال بعد الفشل');

  var pend2 = kit.pending(kit.fromTyped('مورد جديد', 'supplier'), 'supplier', 'الدفع');
  var good = GM.addPayment(db, { partnerId: pend2.id, amount: 300, accountId: 'a1', date: '2026-12-02', advance: '1' });
  ok(good && !good.error, 'الدفع نجح: ' + (good && good.error));
  pend2.done(good);
  eq(partners(db, 'supplier').length, before + 1, 'مورد جديد واحد بس');
  near(Math.abs(GM.partnerBalance(db, pend2.id)), 300, 'رصيد المورد الجديد');
});

test('٤) اسم قريب → سؤال بس، مفيش طرف، والقديم ما اتلمسش', function () {
  var db = book(), kit = payKit(db);
  var before = partners(db, 'customer').length;
  var oldBal = GM.partnerBalance(db, 'c1');
  var typed = kit.fromTyped('النور', 'customer');
  ok(typed.near, 'المفروض يسأل: «شركة النور» قريب من «النور»');
  eq(typed.near.id, 'c1', 'الطرف القريب');
  eq(partners(db, 'customer').length, before, 'السؤال عمره ما بيعمل طرف');
  var pend = kit.pending(typed, 'customer', 'التحصيل');
  eq(pend.id, '', 'مفيش طرف مؤقت في حالة السؤال');
  pend.done({ ok: {} });
  eq(partners(db, 'customer').length, before, 'لسه مفيش طرف');
  near(GM.partnerBalance(db, 'c1'), oldBal, 'رصيد القديم زي ما هو');
});

test('٥) اسم قريب + «لأ، اعمل جديد» → طرف واحد على الحفظ، والقديم ما اتلمسش', function () {
  var db = book(), kit = payKit(db);
  var before = partners(db, 'customer').length, oldBal = GM.partnerBalance(db, 'c1');
  kit.st.newok = 'النور';            /* الكاشير دُس «لأ، اعمل جديد» */
  var typed = kit.fromTyped('النور', 'customer');
  eq(typed.create, 'النور', 'بعد التأكيد بقى جديد');
  var pend = kit.pending(typed, 'customer', 'التحصيل');
  var res = GM.addReceipt(db, { partnerId: pend.id, amount: 900, accountId: 'a1', date: '2026-12-02', advance: '1' });
  ok(res && !res.error, 'التحصيل نجح: ' + (res && res.error));
  pend.done(res);
  eq(partners(db, 'customer').length, before + 1, 'طرف واحد جديد');
  near(Math.abs(GM.partnerBalance(db, pend.id)), 900, 'الفلوس على الجديد');
  near(GM.partnerBalance(db, 'c1'), oldBal, 'القديم ما اتلمسش');
});

test('٦) دوسة حفظ مرتين → طرف واحد مش اتنين', function () {
  var db = book(), kit = payKit(db);
  var before = partners(db, 'customer').length;
  var pend = kit.pending(kit.fromTyped('عميل مكرر', 'customer'), 'customer', 'التحصيل');
  var res = GM.addReceipt(db, { partnerId: pend.id, amount: 100, accountId: 'a1', date: '2026-12-02', advance: '1' });
  pend.done(res); pend.done(res);
  eq(partners(db, 'customer').length, before + 1, 'طرف واحد بس بعد الدوسة التانية');
});

/* ================= الجزء التاني: باني أمر البيع/الشراء ================= */
function el(tag) {
  this.tag = tag; this.value = ''; this.children = []; this.options = []; this.dataset = {};
  this.style = {}; this.textContent = ''; this.innerHTML = ''; this.parentNode = null;
}
el.prototype.appendChild = function (c) { c.parentNode = this; this.children.push(c); this.options.push(c); return c; };
el.prototype.removeChild = function (c) {
  var i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1);
  var j = this.options.indexOf(c); if (j >= 0) this.options.splice(j, 1);
  c.parentNode = null; return c;
};
el.prototype.querySelector = function (sel) {
  var m = /^option\[value="(.*)"\]$/.exec(sel);
  if (!m) return null;
  for (var i = 0; i < this.options.length; i++) if (String(this.options[i].value) === m[1]) return this.options[i];
  return null;
};
el.prototype.getAttribute = function (k) { return this.dataset[k] == null ? null : this.dataset[k]; };
el.prototype.setAttribute = function (k, v) { this.dataset[k] = v; };

function builderKit(db, o) {
  o = o || {};
  var cache = {}, NO = { '#dPay': 1, '#dDisc': 1, '#frm': 1, '#dAdd': 1 };
  var st = { pendP: null, toasts: [], saves: 0, closes: 0, went: '', hidePrices: !!o.hidePrices, disc: o.disc || 0 };
  var $ = function (sel) {
    if (NO[sel]) return null;
    if (!cache[sel]) cache[sel] = new el(sel);
    return cache[sel];
  };
  var fakeDoc = { createElement: function (t) { return new el(t); } };
  var api = new Function('GM', 'db', '$', 'document', 'lines', 'partnerKind', 'kind', 'dir', 'existing',
    'discNow', 'toast', 'save', 'closeModal', 'render', 'go', 'hidePrices', 'isOwner', 'draw', 'esc',
    'normAr', 'nearName', 'lockNow', 'st',
    'var pendP = null;\n' + SRC_PT + '\n' + SRC_PS + '\n' + SRC_SAVE +
    '\nreturn { pT: pT, sel: ps, pend: function () { return pendP; }, setPend: function (v) { pendP = v; } };')(
      GM, db, $, fakeDoc,
      o.lines || [{ id: '', itemId: 'i1', qty: 2, price: 100, factor: 1, unitName: 'قطعة', pieces: 0, type: '', manual: true }],
      o.partnerKind || 'customer', o.kind || 'sale', o.dir || 'out', o.existing || null,
      function () { return st.disc; },
      function (m) { st.toasts.push(String(m)); },
      function () { st.saves++; },
      function () { st.closes++; },
      function () { },
      function (h) { st.went = String(h); },
      function () { return st.hidePrices; },
      function () { return true; },
      function () { },
      function (s) { return String(s == null ? '' : s); },
      H.normAr, H.nearName, new Function('var LOCKS = {};\n' + SRC_LOCK + '\nreturn lockNow;')(), st);
  api.$ = $; api.st = st; api.clickSave = function () { api.$('#dSave').onclick(); };
  return api;
}

console.log('\n— باني أمر البيع/الشراء: نفس القاعدة —');

test('٧) كتابة اسم جديد → بيتسجل مبدئيًا، وصفر أطراف جديدة (يعني الإلغاء نضيف)', function () {
  var db = book(), k = builderKit(db);
  var before = partners(db, 'customer').length;
  k.pT.value = 'عميل من الباني';
  k.pT.onchange();
  ok(k.pend(), 'الاسم اتسجل مبدئيًا');
  eq(k.pend().name, 'عميل من الباني', 'الاسم المتسجل');
  eq(partners(db, 'customer').length, before, 'مفيش طرف اتعمل وقت الكتابة/الخروج من الخانة');
  eq(k.sel.value, '__new__', 'الخانة على وضع «جديد»');
  ok(String(k.sel.querySelector('option[value="__new__"]').textContent).indexOf('هيتضاف عند الحفظ') > 0, 'الخانة بتقول إنه هيتضاف عند الحفظ');
});

test('٨) كتب اسم جديد وبعدين اختار طرف موجود → مفيش طرف زيادة', function () {
  var db = book(), k = builderKit(db);
  var before = partners(db, 'customer').length;
  k.pT.value = 'عميل من الباني';
  k.pT.onchange();
  ok(k.pend(), 'اتسجل مبدئيًا');
  k.pT.value = 'شركة النور';       /* اختار اسم موجود من القايمة */
  k.pT.onchange();
  eq(k.pend(), null, 'الاسم المتسجل اتشال');
  k.sel.value = 'c1'; k.sel.onchange();
  eq(k.pend(), null, 'لسه متشال بعد اختيار الطرف');
  eq(partners(db, 'customer').length, before, 'مفيش طرف زيادة');
});

test('٩) اسم قريب + «لأ، اعمل جديد» + إلغاء → مفيش طرف', function () {
  var db = book(), k = builderKit(db);
  var before = partners(db, 'customer').length;
  k.pT.value = 'النور';
  k.pT.onchange();
  ok(k.$('#pMakeNew').onclick, 'ظهر سؤال الاسم القريب');
  eq(k.pend(), null, 'السؤال عمره ما بيعمل طرف');
  eq(partners(db, 'customer').length, before, 'مفيش طرف قبل التأكيد');
  k.$('#pMakeNew').onclick();
  ok(k.pend(), 'بعد «اعمل جديد» بقى متسجل');
  eq(k.pend().name, 'النور', 'الاسم المتسجل');
  eq(partners(db, 'customer').length, before, 'وبرضه مفيش طرف قبل الحفظ (ده الإلغاء)');
});

test('١٠) اسم جديد + حفظ ناجح → طرف واحد بس وأمر البيع عليه', function () {
  var db = book(), k = builderKit(db);
  var before = partners(db, 'customer').length, docsBefore = db.docs.length;
  k.pT.value = 'عميل من الباني';
  k.pT.onchange();
  k.$('#dDate').value = '2026-12-02';
  k.clickSave();
  eq(partners(db, 'customer').length, before + 1, 'طرف واحد بس');
  eq(db.docs.length, docsBefore + 1, 'مستند واحد');
  var so = db.docs[db.docs.length - 1];
  var np = db.partners[db.partners.length - 1];
  eq(so.partnerId, np.id, 'المستند على الطرف الجديد');
  near(so.netAmt, 200, 'قيمة المستند');
  eq(k.st.saves, 1, 'الدفتر اتحفظ');
});

test('١١) اسم جديد + حفظ فاشل (إجمالي صفر بعد الخصم) → صفر أطراف وصفر مستندات', function () {
  var db = book(), k = builderKit(db, { disc: 200 });
  var before = partners(db, 'customer').length, docsBefore = db.docs.length;
  k.pT.value = 'عميل من الباني';
  k.pT.onchange();
  k.$('#dDate').value = '2026-12-02';
  k.clickSave();
  eq(partners(db, 'customer').length, before, 'الطرف اتشال بعد فشل المستند');
  eq(db.docs.length, docsBefore, 'مفيش مستند اتسجل');
  eq(k.st.saves, 0, 'الدفتر ماتحفظش');
  ok(k.st.toasts.length > 0, 'فيه رسالة للمستخدم');
});

test('١٢) اسم جديد + سطر كميته صفر → رسالة وبس: مفيش طرف ومفيش مستند', function () {
  var db = book();
  var k = builderKit(db, { lines: [{ id: '', itemId: 'i1', qty: 0, price: 100, factor: 1, unitName: 'قطعة', pieces: 0, type: '' }] });
  var before = partners(db, 'customer').length, docsBefore = db.docs.length;
  k.pT.value = 'عميل من الباني';
  k.pT.onchange();
  k.clickSave();
  eq(partners(db, 'customer').length, before, 'مفيش طرف');
  eq(db.docs.length, docsBefore, 'مفيش مستند');
});

test('١٣) اسم قريب + «اعمل جديد» + حفظ → الجديد عليه الفلوس والقديم ما اتلمسش', function () {
  var db = book(), k = builderKit(db);
  var before = partners(db, 'customer').length, oldBal = GM.partnerBalance(db, 'c1');
  k.pT.value = 'النور';
  k.pT.onchange();
  k.$('#pMakeNew').onclick();
  k.$('#dDate').value = '2026-12-02';
  k.clickSave();
  eq(partners(db, 'customer').length, before + 1, 'طرف جديد واحد');
  var np = db.partners[db.partners.length - 1];
  eq(np.name, 'النور', 'اسم الجديد');
  var so = db.docs[db.docs.length - 1];
  eq(so.partnerId, np.id, 'المستند على الجديد');
  near(so.netAmt, 200, 'قيمة أمر البيع على الجديد');
  eq(db.docs.filter(function (d) { return d.partnerId === np.id; }).length, 1, 'مستند واحد على الجديد');
  near(GM.partnerBalance(db, 'c1'), oldBal, 'القديم ما اتلمسش');
});

test('١٤) دوسة حفظ مرتين ورا بعض → طرف واحد ومستند واحد', function () {
  var db = book(), k = builderKit(db);
  var before = partners(db, 'customer').length, docsBefore = db.docs.length;
  k.pT.value = 'عميل من الباني';
  k.pT.onchange();
  k.$('#dDate').value = '2026-12-02';
  k.clickSave();
  k.clickSave();     /* الدوسة التانية بتمنعها lockNow */
  eq(partners(db, 'customer').length, before + 1, 'طرف واحد بس');
  eq(db.docs.length, docsBefore + 1, 'مستند واحد بس');
});

test('١٥) أمر شراء بمورد جديد → المورد بيتعمل مع الحفظ والشراء عليه', function () {
  var db = book();
  var k = builderKit(db, { partnerKind: 'supplier', kind: 'purchase', dir: 'in' });
  var before = partners(db, 'supplier').length, docsBefore = db.docs.length;
  k.pT.value = 'مورد من الباني';
  k.pT.onchange();
  eq(partners(db, 'supplier').length, before, 'مفيش مورد وقت الكتابة');
  k.$('#dDate').value = '2026-12-02';
  k.clickSave();
  eq(partners(db, 'supplier').length, before + 1, 'مورد واحد جديد');
  var po = db.docs[db.docs.length - 1];
  eq(po.partnerId, db.partners[db.partners.length - 1].id, 'الشراء على المورد الجديد');
  eq(db.docs.length, docsBefore + 1, 'مستند شراء واحد');
});

test('١٦) حرس ضد الرجوع: نقطة إنشاء الطرف واحدة في كل مسار', function () {
  var SRC_BUILDER = fnFrom('docBuilder');
  var pushesIn = function (src) { var n = 0, re = /db\.partners\.push\(/g; while (re.exec(src)) n++; return n; };
  eq(pushesIn(SRC_BUILDER), 1, 'باني المستندات لازم يعمل الطرف في مكان واحد بس');
  eq(pushesIn(SRC_SAVE), 1, 'والمكان ده هو دالة الحفظ نفسها');
  eq(pushesIn(SRC_PT), 0, 'خانة اسم الطرف عمرها ما تعمل طرف');
  eq(pushesIn(SRC_PS), 0, 'اختيار الطرف من القايمة عمره ما يعمل طرف');
  eq(pushesIn(SRC_PFT), 0, 'قراءة الاسم في التحصيل/الدفع عمرها ما تعمل طرف');
  eq(pushesIn(SRC_PEND), 1, 'التحصيل/الدفع بيعمل الطرف في مكان واحد بس (partnerPending)');
});

console.log('\nالنتيجة: ' + pass + ' ناجح، ' + fail + ' فاشل');
if (fail) { failures.forEach(function (f) { console.log('  - ' + f.name + ': ' + f.msg); }); process.exit(1); }
