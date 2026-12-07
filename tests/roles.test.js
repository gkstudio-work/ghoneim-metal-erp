/* اختبارات وحدة الصلاحيات (roles.js) — من غير أي مكتبة خارجية.
   التشغيل: node tests/roles.test.js
   الاختبارات دي بتحدد السلوك المتوقع بالحرف لكل دور وكل مستند وكل حركة، وكمان الإلغاءات
   اللي الكابتن بيعملها لمستخدم بعينه، مش بتقرأ القواعد من الملف نفسه عشان لو حد غيّر
   صلاحية بالغلط الاختبار يمسكها. */
var R = require('../roles.js');

var passed = 0, failed = 0, lines = [];
function test(name, fn) {
  try { fn(); passed++; lines.push('✓ ' + name); }
  catch (e) { failed++; lines.push('✗ ' + name + '\n     ' + (e && e.message)); }
}
function eq(actual, expected, label) {
  if (actual !== expected) throw new Error((label || 'قيمة') + ': متوقع ' + JSON.stringify(expected) + ' وطلع ' + JSON.stringify(actual));
}
function ok(cond, label) { if (!cond) throw new Error(label || 'الشرط مش متحقق'); }
function same(a, b, label) {
  var x = JSON.stringify(a), y = JSON.stringify(b);
  if (x !== y) throw new Error((label || 'قائمة') + ': متوقع ' + y + ' وطلع ' + x);
}
function throws(fn, label) {
  try { fn(); } catch (e) { return e; }
  throw new Error((label || 'المفروض يرمي خطأ') + ': مامشيش خطأ');
}

/* ---------- المتوقع، مكتوب بإيدينا ---------- */
var ALL = ['view', 'add', 'edit', 'delete', 'approve'];
var ENTITY_KEYS = ['invoice', 'salesOrder', 'purchaseOrder', 'grn', 'delivery', 'return', 'expense',
  'cheque', 'partnerShare', 'collection', 'supplierPayment', 'item', 'partner', 'user'];

/* الموظف: مستندات يومية بس */
var EMPLOYEE_ALLOWED = {
  salesOrder: ['view', 'add'],
  grn: ['view', 'add'],
  delivery: ['view', 'add'],
  partner: ['view']
};

function expectedFor(role, entity) {
  if (role === 'admin' || role === 'accountant') return ALL;
  if (role === 'viewer') return entity === 'user' ? [] : ['view'];
  if (role === 'employee') return EMPLOYEE_ALLOWED[entity] || [];
}

/* ---------- 1) الأدوار والحركات والمستندات ---------- */
test('الأدوار أربعة: مدير ومحاسب وموظف وقراءة فقط', function () {
  same(Object.keys(R.roleNames).sort(), ['accountant', 'admin', 'employee', 'viewer'], 'أسماء الأدوار');
  eq(R.roleNames.admin, 'مدير', 'اسم المدير');
  eq(R.roleNames.accountant, 'محاسب', 'اسم المحاسب');
  eq(R.roleNames.employee, 'موظف', 'اسم الموظف');
  eq(R.roleNames.viewer, 'قراءة فقط', 'اسم قراءة فقط');
  eq(R.ROLE.ADMIN, 'admin', 'مفتاح المدير');
  eq(R.ROLE.ACCOUNTANT, 'accountant', 'مفتاح المحاسب');
  eq(R.ROLE.EMPLOYEE, 'employee', 'مفتاح الموظف');
  eq(R.ROLE.VIEWER, 'viewer', 'مفتاح قراءة فقط');
});

test('الحركات خمسة: يشوف ويضيف ويعدّل ويمسح ويعتمد', function () {
  same(R.actions, ALL, 'الحركات');
  eq(R.actionsAr.delete, 'يمسح', 'ترجمة المسح');
  eq(R.actionsAr.approve, 'يعتمد', 'ترجمة الاعتماد');
});

test('قائمة المستندات فيها كل الأنواع المطلوبة', function () {
  same(R.entityKeys.slice().sort(), ENTITY_KEYS.slice().sort(), 'المستندات');
  eq(R.entityOf('invoice').ar, 'فاتورة بيع', 'اسم الفاتورة');
  eq(R.entityOf('partner').ar, 'عميل أو مورد', 'اسم الطرف');
  eq(R.entityOf('partnerShare').ar, 'حصة شريك', 'اسم حصة الشريك');
});

/* ---------- 2) المدير ---------- */
test('المدير مسموح له كل حركة على كل مستند', function () {
  ENTITY_KEYS.forEach(function (e) {
    ALL.forEach(function (a) { eq(R.can('admin', a, e), true, 'المدير ' + a + ' ' + e); });
  });
});

test('المدير بيشوف كل حقل في كل مستند', function () {
  ENTITY_KEYS.forEach(function (e) {
    same(R.visibleFields('admin', e), R.entityOf(e).fields, 'حقول المدير في ' + e);
  });
});

/* ---------- 3) المحاسب زي المالك ---------- */
test('المحاسب زي المالك في كل حاجة ما عدا المسح', function () {
  ENTITY_KEYS.forEach(function (e) {
    ALL.forEach(function (a) {
      var want = (a === 'delete') ? false : true;   /* قرار الكابتن: المالك ناقص المسح */
      eq(R.can('accountant', a, e), want, 'المحاسب ' + a + ' ' + e);
    });
  });
  same(R.actionsFor('accountant', 'invoice'), ALL.filter(function (a) { return a !== 'delete'; }), 'المحاسب والفاتورة');
});

test('المحاسب بيعمل فواتير وأوامر شراء وأوامر بيع ويعتمد، ومايمسحش', function () {
  ['invoice', 'purchaseOrder', 'salesOrder', 'grn', 'delivery', 'collection', 'supplierPayment'].forEach(function (e) {
    ['add', 'edit', 'approve'].forEach(function (a) {
      eq(R.can('accountant', a, e), true, 'المحاسب ' + a + ' ' + e);
    });
    eq(R.can('accountant', 'delete', e), false, 'المحاسب مايمسحش ' + e);
  });
});

test('المحاسب بيشوف الأرباح والتكاليف وحصة الشريك', function () {
  eq(R.isFieldVisible('accountant', 'invoice', 'cost'), true, 'التكلفة في الفاتورة');
  eq(R.isFieldVisible('accountant', 'invoice', 'profit'), true, 'الربح في الفاتورة');
  eq(R.isFieldVisible('accountant', 'invoice', 'margin'), true, 'الهامش في الفاتورة');
  same(R.hiddenFields('accountant', 'invoice'), [], 'المخفي عن المحاسب');
  same(R.visibleFields('accountant', 'partnerShare'), R.entityOf('partnerShare').fields, 'حقول حصة الشريك');
  eq(R.can('accountant', 'view', 'partnerShare'), true, 'المحاسب يشوف حصة الشريك');
});

/* ---------- 4) الموظف ---------- */
test('الموظف: نفس المتوقع بالحرف في كل مستند وكل حركة', function () {
  ENTITY_KEYS.forEach(function (e) {
    ALL.forEach(function (a) {
      eq(R.can('employee', a, e), expectedFor('employee', e).indexOf(a) >= 0, 'الموظف ' + a + ' ' + e);
    });
  });
});

test('الموظف بيضيف ويشوف المستندات اليومية بس', function () {
  ['salesOrder', 'grn', 'delivery'].forEach(function (e) {
    eq(R.can('employee', 'view', e), true, 'عرض ' + e);
    eq(R.can('employee', 'add', e), true, 'إضافة ' + e);
    eq(R.can('employee', 'edit', e), false, 'تعديل ' + e);
    eq(R.can('employee', 'delete', e), false, 'مسح ' + e);
    eq(R.can('employee', 'approve', e), false, 'اعتماد ' + e);
  });
});

test('الموظف ممنوع من كل المستندات المالية والبيانات الأساسية', function () {
  ['invoice', 'purchaseOrder', 'return', 'expense', 'cheque', 'partnerShare', 'collection',
    'supplierPayment', 'item', 'user'].forEach(function (e) {
      ALL.forEach(function (a) { eq(R.can('employee', a, e), false, 'الموظف ' + a + ' ' + e); });
    });
});

test('الموظف مابيشوفش تكلفة ولا ربح ولا أي حقل خزنة', function () {
  eq(R.isFieldVisible('employee', 'delivery', 'cost'), false, 'التكلفة في التسليم');
  eq(R.isFieldVisible('employee', 'delivery', 'profit'), false, 'الربح في التسليم');
  eq(R.isFieldVisible('employee', 'delivery', 'total'), true, 'الإجمالي في التسليم');
  same(R.hiddenFields('employee', 'delivery'), ['cost', 'profit'], 'المخفي للموظف في التسليم');
  R.entitiesFor('employee', 'view').forEach(function (e) {
    var vis = R.visibleFields('employee', e);
    ['cash', 'bank', 'cashbox', 'accountBalance', 'opening', 'balance', 'accountId'].forEach(function (f) {
      eq(vis.indexOf(f), -1, 'حقل ' + f + ' ظاهر للموظف في ' + e);
    });
  });
});

/* ---------- 4-ب) قراءة فقط ---------- */
test('قراءة فقط: بيشوف كل المستندات وكل الحركات ممنوعة', function () {
  ENTITY_KEYS.forEach(function (e) {
    ALL.forEach(function (a) {
      eq(R.can('viewer', a, e), expectedFor('viewer', e).indexOf(a) >= 0, 'قراءة فقط ' + a + ' ' + e);
    });
  });
  eq(R.entitiesFor('viewer', 'view').length, ENTITY_KEYS.length - 1, 'بيشوف كل المستندات ما عدا المستخدمين');
  same(R.entitiesFor('viewer', 'add'), [], 'مافيش إضافة');
  same(R.entitiesFor('viewer', 'edit'), [], 'مافيش تعديل');
  same(R.entitiesFor('viewer', 'delete'), [], 'مافيش مسح');
  same(R.entitiesFor('viewer', 'approve'), [], 'مافيش اعتماد');
});

test('قراءة فقط: مابيشوفش المستخدمين ولا بيعدّل صلاحيات حد', function () {
  eq(R.can('viewer', 'view', 'user'), false, 'المستخدمين');
  ALL.forEach(function (a) { eq(R.can('viewer', a, 'user'), false, 'المستخدمين ' + a); });
  same(R.visibleFields('viewer', 'user'), [], 'شاشة المستخدمين');
});

test('قراءة فقط: بيشوف الأرباح والتكاليف وكل الأرقام', function () {
  eq(R.isFieldVisible('viewer', 'invoice', 'cost'), true, 'التكلفة');
  eq(R.isFieldVisible('viewer', 'invoice', 'profit'), true, 'الربح');
  eq(R.isFieldVisible('viewer', 'invoice', 'margin'), true, 'الهامش');
  same(R.hiddenFields('viewer', 'invoice'), [], 'المخفي عن قراءة فقط');
  same(R.visibleFields('viewer', 'partnerShare'), R.entityOf('partnerShare').fields, 'حقول حصة الشريك');
  eq(R.can('viewer', 'view', 'partnerShare'), true, 'حصة الشريك');
});

test('قراءة فقط مايقدرش يفتح لنفسه صلاحية بالإلغاءات', function () {
  eq(R.can('viewer', 'delete', 'invoice', { invoice: { delete: true } }), false, 'مسح بـtrue');
  eq(R.can('viewer', 'view', 'user', { user: { view: true } }), false, 'المستخدمين بـtrue');
});

/* ---------- 5) الإلغاءات (overrides) ---------- */
test('إلغاء حركة لمستخدم بيلغيها له بس، ومابيأثرش على باقي الحركات والمستندات', function () {
  var ov = { invoice: { approve: false } };
  eq(R.can('accountant', 'approve', 'invoice', ov), false, 'الاعتماد ملغي');
  eq(R.can('accountant', 'edit', 'invoice', ov), true, 'التعديل شغال');
  eq(R.can('accountant', 'view', 'invoice', ov), true, 'العرض شغال');
  eq(R.can('accountant', 'approve', 'expense', ov), true, 'الاعتماد في المصروف شغال');
});

test('الإلغاء بيتقدم على الدور، للمدير كمان', function () {
  var ov = { invoice: { approve: false } };
  eq(R.can('admin', 'approve', 'invoice', ov), false, 'اعتماد المدير ملغي');
  eq(R.can('admin', 'approve', 'expense', ov), true, 'اعتماد المدير في المصروف شغال');
});

test('إلغاء كل الحركات على مستند: {entity: {"*": false}}', function () {
  var ov = { expense: { '*': false } };
  ALL.forEach(function (a) { eq(R.can('accountant', a, 'expense', ov), false, 'المصروف ' + a); });
  eq(R.can('accountant', 'add', 'invoice', ov), true, 'الفاتورة زي ما هي');
});

test('إلغاء حركة على كل المستندات: {"*": {action: false}}', function () {
  var ov = { '*': { delete: false } };
  ENTITY_KEYS.forEach(function (e) { eq(R.can('accountant', 'delete', e, ov), false, 'المسح ملغي في ' + e); });
  eq(R.can('accountant', 'add', 'invoice', ov), true, 'الإضافة شغالة');
  eq(R.can('accountant', 'edit', 'expense', ov), true, 'التعديل شغال');
});

test('إلغاء صلاحية واحدة مايقفلش الشاشة كلها', function () {
  var ov = { invoice: { delete: false } };
  eq(R.can('accountant', 'view', 'invoice', ov), true, 'لسه بيشوف الفاتورة');
  same(R.visibleFields('accountant', 'invoice', ov), R.entityOf('invoice').fields, 'الحقول زي ما هي');
  same(R.actionsFor('accountant', 'invoice', ov), ['view', 'add', 'edit', 'approve'], 'الحركات الباقية');
});

test('إلغاء العرض بيخلي الشاشة فاضية للمستخدم ده', function () {
  var ov = { invoice: { view: false } };
  same(R.visibleFields('accountant', 'invoice', ov), [], 'حقول الفاتورة');
  eq(R.can('accountant', 'view', 'invoice', ov), false, 'العرض');
  eq(R.can('accountant', 'add', 'invoice', ov), true, 'الإضافة لسه شغالة');
  same(R.entitiesFor('accountant', 'view', ov).indexOf('invoice'), -1, 'الفاتورة مش في القايمة');
  eq(R.entitiesFor('accountant', 'view', ov).length, ENTITY_KEYS.length - 1, 'باقي المستندات');
});

test('الإلغاء مايزودش صلاحية: true مش بيدّي حاجة', function () {
  eq(R.can('employee', 'add', 'invoice', { invoice: { add: true } }), false, 'الموظف يضيف فاتورة بـtrue');
  eq(R.can('employee', 'delete', 'delivery', { '*': { '*': true } }), false, 'الموظف يمسح تسليم بـtrue');
});

test('أي شكل غلط للإلغاء بيتجاهل من غير ما يقع', function () {
  [null, undefined, 'x', 5, [], {}, { invoice: null }, { invoice: 'no' }, { invoice: { approve: 'no' } },
    { invoice: { approve: 0 } }, { invoice: { approve: null } }].forEach(function (ov) {
    eq(R.can('accountant', 'approve', 'invoice', ov), true, 'شكل ' + JSON.stringify(ov));
  });
});

test('canFor بتفصل بين المستخدمين: إلغاء واحد مايأثرش على التاني', function () {
  var map = { u1: { invoice: { approve: false } }, u2: {} };
  eq(R.canFor({ id: 'u1', role: 'accountant' }, 'approve', 'invoice', map), false, 'u1 ملغي');
  eq(R.canFor({ id: 'u2', role: 'accountant' }, 'approve', 'invoice', map), true, 'u2 عادي');
  eq(R.canFor({ id: 'u1', role: 'viewer' }, 'approve', 'invoice', map), false, 'قراءة فقط برضه ممنوع');
  eq(R.canFor({ id: 'u1', role: 'accountant' }, 'approve', 'expense', map), true, 'u1 في المصروف');
  eq(R.canFor({ id: 'u3', role: 'accountant' }, 'approve', 'invoice', map), true, 'مستخدم مالوش إلغاء');
  eq(R.canFor({ userId: 'u1', role: 'accountant' }, 'approve', 'invoice', map), false, 'userId بدل id');
  eq(R.canFor({ id: 'u1', role: 'employee' }, 'add', 'invoice', map), false, 'الموظف زي ما هو');
  eq(R.canFor(null, 'approve', 'invoice', map), false, 'من غير مستخدم');
  eq(R.canFor({ id: 'u1', role: 'accountant' }, 'approve', 'invoice', null), true, 'من غير خريطة إلغاءات');
});

test('assertCan بتحترم الإلغاء ورسالتها بتقول إن الصلاحية ملغية', function () {
  var e = throws(function () { R.assertCan('accountant', 'delete', 'invoice', { invoice: { delete: false } }); }, 'مسح ملغي');
  ok(/ملغية/.test(e.message), 'الرسالة فيها كلمة ملغية: ' + e.message);
  ok(/محاسب/.test(e.message) && /فاتورة بيع/.test(e.message), 'الرسالة فيها الدور والمستند: ' + e.message);
  eq(R.assertCan('accountant', 'edit', 'invoice', { invoice: { delete: false } }), true, 'التعديل مسموح');
});

test('الإلغاء مابيعدلش الكائن اللي جاي من بره', function () {
  var ov = { invoice: { delete: false } };
  var before = JSON.stringify(ov);
  R.can('accountant', 'delete', 'invoice', ov);
  R.visibleFields('accountant', 'invoice', ov);
  R.actionsFor('accountant', 'invoice', ov);
  eq(JSON.stringify(ov), before, 'الكائن زي ما هو');
});

/* ---------- 6) الرفض الآمن ---------- */
test('أي دور قديم أو مش معروف بيترفض في كل حاجة', function () {
  ['store', 'sales', 'dataentry', 'partner', 'owner', 'root', '', null, undefined, 0, 'Admin', 'ADMIN'].forEach(function (r) {
    ENTITY_KEYS.forEach(function (e) {
      ALL.forEach(function (a) { eq(R.can(r, a, e), false, 'دور ' + r + ' ' + a + ' ' + e); });
    });
  });
});

test('دور مش معروف مايتفتحش بالإلغاءات', function () {
  eq(R.can('store', 'view', 'invoice', { invoice: { view: true } }), false, 'store بـtrue');
  eq(R.can('store', 'view', 'invoice', {}), false, 'store بخريطة فاضية');
});

test('مستند مش معروف أو حركة مش معروفة بترجع false', function () {
  eq(R.can('admin', 'view', 'payroll'), false, 'مستند مش معروف');
  eq(R.can('admin', 'view', ''), false, 'مستند فاضي');
  eq(R.can('admin', 'print', 'invoice'), false, 'حركة مش معروفة');
  eq(R.can('admin', 'View', 'invoice'), false, 'حركة بحرف كبير');
  eq(R.can('admin', null, 'invoice'), false, 'حركة null');
});

/* ---------- 7) assertCan ---------- */
test('assertCan بيرجع true للمسموح', function () {
  eq(R.assertCan('admin', 'delete', 'invoice'), true, 'المدير يمسح');
  eq(R.assertCan('accountant', 'add', 'invoice'), true, 'المحاسب يضيف');
  eq(R.assertCan('employee', 'add', 'grn'), true, 'الموظف يضيف استلام');
});

test('assertCan بيرمي خطأ عربي مفهوم للممنوع', function () {
  var e1 = throws(function () { R.assertCan('employee', 'view', 'invoice'); }, 'الموظف يشوف فاتورة');
  ok(/ممنوع/.test(e1.message), 'الرسالة فيها كلمة ممنوع: ' + e1.message);
  ok(/موظف/.test(e1.message), 'الرسالة فيها اسم الدور: ' + e1.message);
  ok(/فاتورة بيع/.test(e1.message), 'الرسالة فيها اسم المستند: ' + e1.message);

  var e2 = throws(function () { R.assertCan('employee', 'delete', 'delivery'); }, 'الموظف يمسح تسليم');
  ok(/موظف/.test(e2.message) && /تسليم/.test(e2.message) && /يمسح/.test(e2.message), 'رسالة المسح: ' + e2.message);
});

test('assertCan بيرمي رسالة واضحة لو الدور أو الحركة أو المستند مش معروف', function () {
  var a = throws(function () { R.assertCan('store', 'view', 'invoice'); }, 'دور مش معروف');
  ok(/مش معروف/.test(a.message), 'رسالة الدور: ' + a.message);
  var b = throws(function () { R.assertCan('admin', 'print', 'invoice'); }, 'حركة مش معروفة');
  ok(/مش معروفة/.test(b.message), 'رسالة الحركة: ' + b.message);
  var c = throws(function () { R.assertCan('admin', 'view', 'payroll'); }, 'مستند مش معروف');
  ok(/مش معروف/.test(c.message), 'رسالة المستند: ' + c.message);
});

/* ---------- 8) visibleFields ---------- */
test('visibleFields بترجع [] للمستند الممنوع أو المجهول', function () {
  same(R.visibleFields('employee', 'invoice'), [], 'الموظف والفاتورة');
  same(R.visibleFields('viewer', 'user'), [], 'قراءة فقط والمستخدمين');
  same(R.visibleFields('admin', 'payroll'), [], 'مستند مش معروف');
  same(R.visibleFields('store', 'invoice'), [], 'دور مش معروف');
});

test('visibleFields بترجع نسخة جديدة كل مرة، التعديل عليها مايأثرش', function () {
  var a = R.visibleFields('admin', 'invoice');
  a.push('hacked');
  a.length = 1;
  same(R.visibleFields('admin', 'invoice'), R.entityOf('invoice').fields, 'بعد التعديل');
  var b = R.policyFor('docs_invoice', 'view');
  b.push('employee');
  same(R.policyFor('docs_invoice', 'view'), ['admin', 'accountant', 'viewer'], 'سياسة الفاتورة بعد التعديل');
});

/* ---------- 9) جدول سياسات قاعدة البيانات ---------- */
test('جدول السياسات فيه صف لكل جدول وكل حركة', function () {
  eq(R.RLS_POLICIES.length, ENTITY_KEYS.length * ALL.length, 'عدد الصفوف');
  var tables = {};
  R.RLS_POLICIES.forEach(function (p) { tables[p.table] = (tables[p.table] || 0) + 1; });
  eq(Object.keys(tables).length, ENTITY_KEYS.length, 'عدد الجداول');
  Object.keys(tables).forEach(function (t) { eq(tables[t], ALL.length, 'صفوف الجدول ' + t); });
});

test('كل صف في جدول السياسات شكله {table, action, roles} بس', function () {
  R.RLS_POLICIES.forEach(function (p) {
    same(Object.keys(p).sort(), ['action', 'roles', 'table'], 'مفاتيح الصف');
    ok(typeof p.table === 'string' && p.table.length > 0, 'اسم الجدول');
    ok(ALL.indexOf(p.action) >= 0, 'الحركة: ' + p.action);
    ok(Array.isArray(p.roles) && p.roles.length > 0, 'الأدوار مش فاضية: ' + p.table + ' ' + p.action);
    p.roles.forEach(function (r) { ok(R.roleNames[r], 'دور معروف: ' + r); });
  });
});

test('جدول السياسات مطابق للمصفوفة بالحرف', function () {
  R.RLS_POLICIES.forEach(function (p) {
    var entity = null;
    ENTITY_KEYS.forEach(function (e) { if (R.tableOf(e) === p.table) entity = e; });
    ok(entity, 'الجدول ' + p.table + ' مالوش مستند');
    Object.keys(R.roleNames).forEach(function (r) {
      eq(p.roles.indexOf(r) >= 0, R.can(r, p.action, entity), 'سياسة ' + p.table + ' ' + p.action + ' للدور ' + r);
    });
  });
});

test('المحاسب في السياسات زي المدير، ما عدا المسح', function () {
  R.RLS_POLICIES.forEach(function (p) {
    if (p.action === 'delete') { eq(p.roles.indexOf('accountant') >= 0, false, 'صف مسح ' + p.table); return; }
    eq(p.roles.indexOf('accountant') >= 0, p.roles.indexOf('admin') >= 0, 'صف ' + p.table + ' ' + p.action);
  });
});

test('الجدول بيغطي الصلاحيات اللي فعلاً محتاجة تنفيذ', function () {
  same(R.policyFor('docs_invoice', 'view'), ['admin', 'accountant', 'viewer'], 'عرض الفواتير');
  same(R.policyFor('docs_invoice', 'delete'), ['admin'], 'مسح الفواتير للمالك بس');
  same(R.policyFor('docs_invoice', 'approve'), ['admin', 'accountant'], 'اعتماد الفواتير');
  same(R.policyFor('docs_sale', 'add'), ['admin', 'accountant', 'employee'], 'إضافة أمر بيع');
  same(R.policyFor('users', 'view'), ['admin', 'accountant'], 'عرض المستخدمين');
  same(R.policyFor('partner_deals', 'view'), ['admin', 'accountant', 'viewer'], 'عرض حصة الشريك');
  same(R.policyFor('docs_invoice', 'print'), [], 'حركة مش موجودة');
  same(R.policyFor('payroll', 'view'), [], 'جدول مش موجود');
});

test('قراءة فقط في السياسات: عرض في كل الجداول ما عدا المستخدمين', function () {
  ENTITY_KEYS.forEach(function (e) {
    var roles = R.policyFor(R.tableOf(e), 'view');
    eq(roles.indexOf('viewer') >= 0, e !== 'user', 'عرض ' + e);
  });
  ALL.forEach(function (a) {
    if (a === 'view') return;
    R.RLS_POLICIES.filter(function (p) { return p.action === a; }).forEach(function (p) {
      eq(p.roles.indexOf('viewer'), -1, 'قراءة فقط في ' + p.table + ' ' + p.action);
    });
  });
});

test('كل مستند عنده اسم جدول، والأسماء مش مكررة', function () {
  var seen = {};
  ENTITY_KEYS.forEach(function (e) {
    var t = R.tableOf(e);
    ok(t, 'جدول المستند ' + e);
    eq(seen[t], undefined, 'الجدول ' + t + ' مكرر');
    seen[t] = 1;
  });
  eq(R.tableOf('payroll'), null, 'مستند مش معروف');
});

test('في اقتراح لجدول إلغاءات المستخدمين للفريق اللي بينفذ', function () {
  ok(R.SUGGESTED_OVERRIDE_TABLE && R.SUGGESTED_OVERRIDE_TABLE.name, 'اسم الجدول');
  same(R.SUGGESTED_OVERRIDE_TABLE.columns, ['user_id', 'entity', 'action', 'allowed'], 'أعمدة الاقتراح');
});

test('جدول تحويل الأدوار القديمة كل قيمه أدوار معروفة ومش بتفتح صلاحيات', function () {
  var m = R.SUGGESTED_LEGACY_MAP;
  same(Object.keys(m).sort(), ['accountant', 'admin', 'dataentry', 'partner', 'sales', 'store', 'viewer'], 'الأدوار القديمة');
  Object.keys(m).forEach(function (old) {
    ok(R.roleNames[m[old]], 'الدور الجديد للدور ' + old);
    if (old !== 'admin' && old !== 'accountant') {
      ok(m[old] !== 'admin' && m[old] !== 'accountant', 'الدور القديم ' + old + ' بيتحول لدور كامل الصلاحيات');
    }
  });
  eq(m.viewer, 'viewer', 'قراءة فقط يفضل قراءة فقط');
  eq(m.partner, 'viewer', 'الشريك بيتحول لقراءة فقط');
  eq(m.store, 'employee', 'المخزن بيتحول لموظف');
});

/* ---------- 10) استعلامات مساعدة ---------- */
test('actionsFor بترجع الحركات المسموحة للدور على المستند', function () {
  same(R.actionsFor('employee', 'delivery'), ['view', 'add'], 'الموظف والتسليم');
  same(R.actionsFor('accountant', 'invoice'), ALL.filter(function (a) { return a !== 'delete'; }), 'المحاسب والفاتورة');
  same(R.actionsFor('employee', 'user'), [], 'الموظف والمستخدمين');
  same(R.actionsFor('admin', 'cheque'), ALL, 'المدير والشيك');
});

test('entitiesFor بترجع المستندات المسموحة للحركة', function () {
  same(R.entitiesFor('employee', 'add'), ['salesOrder', 'grn', 'delivery'], 'الموظف بيضيف');
  same(R.entitiesFor('employee', 'delete'), [], 'الموظف بيمسح');
  same(R.entitiesFor('viewer', 'approve'), [], 'قراءة فقط بيعتمد');
  eq(R.entitiesFor('admin', 'delete').length, ENTITY_KEYS.length, 'المدير بيمسح كل حاجة');
  eq(R.entitiesFor('accountant', 'approve').length, ENTITY_KEYS.length, 'المحاسب بيعتمد كل حاجة');
  eq(R.entitiesFor('employee', 'view').length, 4, 'الموظف بيشوف أربع مستندات (تلات يومية + قايمة الأطراف)');
});

/* ---------- 11) نقاء الوحدة ---------- */
test('الوحدة مستقلة: مفيش require ولا اتصال بقاعدة بيانات ولا localStorage', function () {
  var src = require('fs').readFileSync(require('path').join(__dirname, '..', 'roles.js'), 'utf8');
  var body = src.replace(/^\/\*[\s\S]*?\*\//, '');
  eq(/require\s*\(/.test(body), false, 'في require');
  eq(/localStorage|sessionStorage|indexedDB/.test(body), false, 'في تخزين محلي');
  eq(/fetch\s*\(|XMLHttpRequest|supabase/i.test(body), false, 'في اتصال شبكة');
  eq(/document\.|window\./.test(body.replace(/typeof window/g, '')), false, 'في لمس للشاشة');
});

test('المصفوفة مقفولة، مفيش حد يقدر يعدلها من بره', function () {
  eq(Object.isFrozen(R.matrix), true, 'المصفوفة متجمدة');
  eq(Object.isFrozen(R.matrix.employee.invoice), true, 'صف المستند متجمد');
  eq(Object.isFrozen(R.RLS_POLICIES), true, 'جدول السياسات متجمد');
  eq(Object.isFrozen(R.RLS_POLICIES[0].roles), true, 'أدوار الصف متجمدة');
});

test('entityOf بترجع نسخة، والتعديل عليها مايأثرش على الوحدة', function () {
  var e = R.entityOf('invoice');
  e.fields.push('hacked');
  eq(R.entityOf('invoice').fields.indexOf('hacked'), -1, 'بعد التعديل');
  eq(R.entityOf('payroll'), null, 'مستند مش معروف');
});

/* ---------- النتيجة ---------- */
lines.forEach(function (l) { console.log(l); });
console.log('\n' + passed + ' نجح، ' + failed + ' فشل — من إجمالي ' + (passed + failed) + ' اختبار');
if (failed) process.exit(1);
