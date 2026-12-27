/* GHONEIM METAL — اختبارات شاشة البلاستيك (من غير متصفح).
   الشاشة بتترسم في node بأدوات وهمية، وبنشوف إنها مابتوقعش ومابتطلّعش «undefined».
   تشغيل: node tests/plastics-screen.test.js */
var GM = require('../logic.js');
var PL = require('../plastics.js');
/* في المتصفح الملفين في نفس النطاق العام؛ في node بنحطها على global */
global.GM_PLASTICS = PL;
var SCREEN = require('../plastics-screen.js');

var pass = 0, fail = 0, failures = [];
function test(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; failures.push({ name: name, msg: e.message }); console.log('  FAIL ' + name + '\n       ' + e.message); }
}
function ok(c, what) { if (!c) throw new Error(what || 'المتوقع صح'); }
function eq(a, b, what) { if (String(a) !== String(b)) throw new Error((what || 'مش متساوي') + ': ' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b)); }
function has(html, txt, what) {
  if (String(html).indexOf(txt) < 0) throw new Error((what || ('مفروض يبان «' + txt + '»')) + ' — مش موجود في الشاشة');
}
function clean(html) {
  if (String(html).indexOf('undefined') >= 0) throw new Error('الشاشة فيها «undefined»');
  if (String(html).indexOf('NaN') >= 0) throw new Error('الشاشة فيها «NaN»');
  if (String(html).indexOf('[object Object]') >= 0) throw new Error('الشاشة فيها «[object Object]»');
}

global.location = { hash: '#/plastics' };
/* مودال الشركاء بيستخدم document مباشرة — في node بنحط أبسط بديل */
global.document = { getElementById: function () { return { onclick: null }; }, querySelectorAll: function () { return []; } };

function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function pageHead(t, sub, actions) { return '<div class="page-head"><h1>' + t + '</h1>' + (sub ? '<p>' + sub + '</p>' : '') + '<div class="qa">' + (actions || '') + '</div></div>'; }
function cardTable(head, rows, empty) { return '<div class="card">' + (rows.length ? '<table><tbody>' + rows.join('') + '</tbody></table>' : '<p class="empty">' + empty + '</p>') + '</div>'; }

function mkDeps(book, cos, active) {
  var calls = [];
  return {
    calls: calls,
    db: function () { return book; },
    esc: esc, save: function () { calls.push('save'); }, render: function () { calls.push('render'); },
    toast: function (m, bad) { calls.push('toast:' + (bad ? 'bad:' : '') + m); },
    formModal: function (t, f, s, cb) { calls.push('form:' + t); if (cb) cb({}); },
    confirmBox: function (t, m, ok2, cb) { calls.push('confirm:' + t); if (cb) cb(); },
    openModal: function (t, body) { calls.push('modal:' + t); this.lastBody = body || ''; },
    closeModal: function () { calls.push('close'); },
    pageHead: pageHead, cardTable: cardTable,
    isOwner: function () { return true; }, hidePrices: function () { return false; },
    exportWorkbook: function () { calls.push('export'); },
    GM: GM,
    cos: function () { return cos || []; },
    coActive: function () { return active; },
    coName: function () { return 'غنيم بلاستيك'; },
    coSwitch: function (id) { calls.push('switch:' + id); },
    coAdd: function (n, k) { calls.push('coAdd:' + n + ':' + k); },
    readBook: function () { return book; },
    whName: function (id) { var w = (book.whs || []).filter(function (x) { return x.id === id; })[0]; return w ? (w.party || w.name) : ''; }
  };
}

function book(prod) {
  var b = GM.emptyDB('2026-12-01');
  b.meta.company = 'غنيم بلاستيك';
  b.items.push({ id: 'raw', name: 'بولي امايد', unit: 'كجم' });
  b.items.push({ id: 'valve', name: 'مفتاح بوتاجاز بلاستيك', unit: 'قطعة' });
  b.whs.push({ id: 'inj', name: 'عند الراجل', kind: 'other', party: 'ورشة الحقن' });
  b.moves.push({ id: 'm1', date: '2026-12-02', itemId: 'raw', whId: 'w1', qty: 100, cost: 120, kind: 'grn' });
  b.moves.push({ id: 'm2', date: '2026-12-03', itemId: 'raw', whId: 'w1', qty: -80, cost: 120, kind: 'transfer-out' });
  b.moves.push({ id: 'm3', date: '2026-12-03', itemId: 'raw', whId: 'inj', qty: 80, cost: 120, kind: 'transfer-in' });
  if (prod) PL.saveProduct(b, { name: 'مفتاح بوتاجاز', valveItemId: 'valve', rawItemId: 'raw', ownWhId: 'w1' });
  return b;
}

console.log('\n— الشاشة —');
test('من غير شركة بلاستيك: بتعرض زرار الإنشاء', function () {
  var s = SCREEN.create(mkDeps(book(), [], ''));
  var h = s.screen();
  has(h, 'اعمل شركة البلاستيك'); clean(h);
});
test('شركة موجودة ومش مفتوحة: بتطلب فتحها', function () {
  var cos = [{ id: 'co1', name: 'غنيم ميتل' }, { id: 'co2', name: 'غنيم بلاستيك', kind: 'plastics' }];
  var s = SCREEN.create(mkDeps(book(), cos, 'co1'));
  var h = s.screen();
  has(h, 'افتح شركة'); clean(h);
});
test('الشركة مفتوحة ومفيش منتج: بتعرض الناقص', function () {
  var cos = [{ id: 'co2', name: 'غنيم بلاستيك', kind: 'plastics' }];
  var s = SCREEN.create(mkDeps(book(), cos, 'co2'));
  var h = s.screen();
  has(h, 'ناقص'); has(h, 'المنتج'); has(h, 'الأسطمبة'); clean(h);
});
test('لوحة البلاستيك بعد الإعداد: الأرقام بتطلع', function () {
  var b = book(true);
  PL.saveMould(b, { name: 'أسطمبة المفتاح', cost: 45000 });
  PL.savePartners(b, [{ name: 'محمد', share: 34 }, { name: 'رضا', share: 33 }, { name: 'شيرين', share: 33 }]);
  PL.addRun(b, { date: '2026-12-05', productId: PL.product(b).id, injectorWhId: 'inj', kgIssued: 20, qtyProduced: 1000, wastageKg: 1, runCost: 300 });
  var cos = [{ id: 'co2', name: 'غنيم بلاستيك', kind: 'plastics' }];
  var s = SCREEN.create(mkDeps(b, cos, 'co2'));
  var h = s.screen();
  has(h, 'مفتاح جاهز في مخزني'); has(h, 'تكلفة المفتاح'); has(h, 'المخزون بالتفصيل');
  has(h, 'ورشة الحقن'); has(h, 'الشيت والإكسل'); clean(h);
});
test('تاب التشغيلات: التشغيلة بتبان بسطرها', function () {
  var b = book(true);
  PL.addRun(b, { date: '2026-12-05', productId: PL.product(b).id, injectorWhId: 'inj', kgIssued: 20, qtyProduced: 1000, wastageKg: 1, runCost: 300 });
  location.hash = '#/plastics/runs';
  var s = SCREEN.create(mkDeps(b, [{ id: 'co2', name: 'غنيم بلاستيك', kind: 'plastics' }], 'co2'));
  var h = s.screen();
  has(h, 'PL-00001'); has(h, 'المتوسطات'); has(h, 'عكس'); clean(h);
  location.hash = '#/plastics';
});
test('تاب الأسطمبة: الصيانة والتشغيل بيتعرضوا', function () {
  var b = book(true);
  var m = PL.saveMould(b, { name: 'أسطمبة المفتاح', cost: 45000 });
  PL.addMouldCost(b, { mouldId: m.id, type: 'maintenance', amount: 1500, date: '2026-12-06', docNo: 'EX-1' });
  location.hash = '#/plastics/mould';
  var s = SCREEN.create(mkDeps(b, [{ id: 'co2', name: 'غنيم بلاستيك', kind: 'plastics' }], 'co2'));
  var h = s.screen();
  has(h, 'أسطمبة المفتاح'); has(h, 'صيانة'); has(h, 'EX-1'); clean(h);
  location.hash = '#/plastics';
});
test('تاب الشركاء: الأنصبة والتوزيعات', function () {
  var b = book(true);
  PL.savePartners(b, [{ name: 'محمد', share: 34 }, { name: 'رضا', share: 33 }, { name: 'شيرين', share: 33 }]);
  PL.distribute(b, { amount: 1000, date: '2026-12-20' });
  location.hash = '#/plastics/partners';
  var s = SCREEN.create(mkDeps(b, [{ id: 'co2', name: 'غنيم بلاستيك', kind: 'plastics' }], 'co2'));
  var h = s.screen();
  has(h, 'حقوق الشركاء'); has(h, 'PLD-00001'); has(h, 'محمد'); has(h, 'الباقي'); clean(h);
  location.hash = '#/plastics';
});
test('التاب اللي مش معروف بيرجع للوحة', function () {
  var b = book(true);
  location.hash = '#/plastics/whatever';
  var s = SCREEN.create(mkDeps(b, [{ id: 'co2', name: 'غنيم بلاستيك', kind: 'plastics' }], 'co2'));
  has(s.screen(), 'لوحة البلاستيك');
  location.hash = '#/plastics';
});

console.log('\n— الأفعال —');
test('أي فعل مش بتاع البلاستيك بيترجع للبرنامج', function () {
  var s = SCREEN.create(mkDeps(book(), [], ''));
  eq(s.act({ dataset: { act: 'newAsset' } }), false);
  eq(s.act({ dataset: {} }), false);
});
test('زرار إنشاء الشركة بيعمل شركة نوعها بلاستيك', function () {
  var d = mkDeps(book(), [], '');
  var s = SCREEN.create(d);
  d.formModal = function (t, f, l, cb) { cb({ name: 'غنيم بلاستيك' }); };
  s.act({ dataset: { act: 'plMakeCo' } });
  eq(d.calls.join(','), 'coAdd:غنيم بلاستيك:plastics');
});
test('زرار الفتح بينقل على شركة البلاستيك', function () {
  var d = mkDeps(book(), [{ id: 'co2', name: 'غنيم بلاستيك', kind: 'plastics' }], 'co1');
  var s = SCREEN.create(d);
  s.act({ dataset: { act: 'plOpenCo' } });
  eq(d.calls.join(','), 'switch:co2');
});
test('فعل بلاستيك والشركة مش مفتوحة بيترفض برسالة', function () {
  var d = mkDeps(book(), [{ id: 'co2', name: 'غنيم بلاستيك', kind: 'plastics' }], 'co1');
  var s = SCREEN.create(d);
  s.act({ dataset: { act: 'plNewRun' } });
  ok(d.calls.join(',').indexOf('bad:افتح شركة البلاستيك') >= 0, 'لازم يطلب فتح الشركة');
});
test('عمل الصنفين بيعملهم مرة واحدة من غير تكرار', function () {
  var b = book();
  var d = mkDeps(b, [{ id: 'co2', name: 'غنيم بلاستيك', kind: 'plastics' }], 'co2');
  var s = SCREEN.create(d);
  s.act({ dataset: { act: 'plMakeItems' } });
  s.act({ dataset: { act: 'plMakeItems' } });
  eq(b.items.filter(function (i) { return i.name === 'بولي امايد'; }).length, 1);
  eq(b.items.filter(function (i) { return i.name === 'مفتاح بوتاجاز بلاستيك'; }).length, 1);
});
test('حفظ تشغيلة من الفورم بيسجل التشغيلة ويحفظ', function () {
  var b = book(true);
  var d = mkDeps(b, [{ id: 'co2', name: 'غنيم بلاستيك', kind: 'plastics' }], 'co2');
  var s = SCREEN.create(d);
  d.formModal = function (t, f, l, cb) {
    cb({ date: '2026-12-05', injectorWhId: 'inj', kgIssued: 20, qtyProduced: 1000, wastageKg: 1, runCost: 300 });
  };
  s.act({ dataset: { act: 'plNewRun' } });
  eq(PL.runs(b).length, 1);
  ok(d.calls.indexOf('save') >= 0, 'لازم يحفظ');
});
test('تشغيلة بأرقام غلط: الشاشة بترفض برسالة والفورم مابيتقفلش', function () {
  var b = book(true);
  var d = mkDeps(b, [{ id: 'co2', name: 'غنيم بلاستيك', kind: 'plastics' }], 'co2');
  var s = SCREEN.create(d);
  d.formModal = function (t, f, l, cb) { cb({ date: '2026-12-05', injectorWhId: 'inj', kgIssued: 500, qtyProduced: 0 }); };
  s.act({ dataset: { act: 'plNewRun' } });
  eq(PL.runs(b).length, 0);
  ok(d.calls.join(',').indexOf('bad:') >= 0, 'لازم رسالة خطأ');
  ok(d.calls.indexOf('save') < 0, 'مفيش حفظ على الفشل');
});

test('التلاتة بالتساوي: 33.34/33.33/33.33 ومجموعهم 100 بالظبط', function () {
  var b = book(true);
  var d = mkDeps(b, [{ id: 'co2', name: 'غنيم بلاستيك', kind: 'plastics' }], 'co2');
  var s = SCREEN.create(d);
  s.act({ dataset: { act: 'plPartnersEqual' } });
  var ps = PL.partners(b);
  eq(ps.length, 3);
  eq(ps[0].name, 'غنيم'); eq(ps[1].name, 'رضا'); eq(ps[2].name, 'شيرين');
  eq(PL.sharesTotal(b), 100, 'المجموع 100%');
});
test('فورم الشركاء بيفتح مليان بالتلاتة لو لسه مفيش شركاء', function () {
  var b = book(true);
  var d = mkDeps(b, [{ id: 'co2', name: 'غنيم بلاستيك', kind: 'plastics' }], 'co2');
  var s = SCREEN.create(d);
  s.act({ dataset: { act: 'plPartners' } });
  has(d.lastBody, 'غنيم'); has(d.lastBody, 'رضا'); has(d.lastBody, 'شيرين');
  has(d.lastBody, '33.34');
});
test('مخزن المحقن بيتعمل باسم افتراضي واسم الراجل يتساب فاضي', function () {
  var b = book(true);
  var d = mkDeps(b, [{ id: 'co2', name: 'غنيم بلاستيك', kind: 'plastics' }], 'co2');
  var s = SCREEN.create(d);
  d.formModal = function (t, f, l, cb) { cb({ name: 'المحقن', party: '' }); };
  s.act({ dataset: { act: 'plNewInjector' } });
  var w = b.whs.filter(function (x) { return x.kind === 'other' && x.name === 'المحقن'; })[0];
  ok(w, 'لازم المخزن يتعمل');
  eq(w.party, '', 'اسم الراجل فاضي');
  eq(PL.otherWhs(b).filter(function (x) { return x.name === 'المحقن'; }).length, 1, 'المحقن اتضاف مرة واحدة');
  clean(s.screen());
});

console.log('\n' + pass + ' عدّت، ' + fail + ' فشلت');
if (fail) { failures.forEach(function (f) { console.log(' - ' + f.name + ': ' + f.msg); }); process.exit(1); }
