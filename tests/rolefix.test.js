/* المحاسب كان بيتقفل من شاشات المستندات: الخريطة المحفوظة (rolesCfg) فيها مفاتيح
   لشاشات معينة بس، وأي شاشة مش موجودة بتتقرا صفر. الاختبار ده بيثبت إن الإصلاح
   بيفتح الشاشات اللي الدور مستحقها وبيسيب اللي اتحدد صراحةً زي ما هو. */
var ROLEFIX = require('../rolefix.js');
var pass = 0, fail = 0;
function ok(c, label) { if (c) { pass++; console.log('  ✓ ' + label); } else { fail++; console.log('  ✗ ' + label); } }

var ROUTES = ['#/', '#/sales', '#/purchases', '#/stock', '#/grn', '#/invoices', '#/deliveries',
  '#/expenses', '#/customers', '#/users', '#/roles', '#/settings', '#/truecost'];
var DEFAULTS = {
  accountant: { levels: { '#/': 3, '#/sales': 3, '#/purchases': 3, '#/stock': 3, '#/grn': 3, '#/invoices': 3, '#/deliveries': 3, '#/expenses': 3, '#/customers': 3, '#/truecost': 3 } },
  partner: { levels: { '#/': 1 } }
};

/* شركة قديمة: المحاسب عنده ٢ على خمس شاشات بس، والباقي مفقود */
var cfg = {
  accountant: { name: 'محاسب', noPrices: false, readOnly: false, levels: { '#/grn': 2, '#/invoices': 2, '#/deliveries': 2, '#/expenses': 2, '#/customers': 2 } },
  partner: { name: 'شريك', readOnly: true, screens: ['#/', '#/reports'], levels: { '#/': 1 } }
};
var changed = ROLEFIX.reconcile(cfg, ROUTES, DEFAULTS);
var acc = cfg.accountant.levels;
ok(acc['#/sales'] === 2, 'شاشة أوامر البيع اتفكت بمستوى المحاسب نفسه (٢)');
ok(acc['#/purchases'] === 2, 'شاشة أوامر الشراء اتفكت');
ok(acc['#/stock'] === 2, 'شاشة المخزون اتفكت');
ok(acc['#/'] === 2, 'الرئيسية اتفكت');
ok(acc['#/grn'] === 2, 'المستوى المحفوظ صراحةً ماتلمسش');
ok(acc['#/users'] === undefined, 'شاشة المستخدمين مش من حق المحاسب افتراضيًا — ماتفتحتش');
ok(acc['#/settings'] === undefined, 'الإعدادات ماتفتحتش');
ok(cfg.partner.levels['#/sales'] === undefined, 'الشريك مفتحش له شاشات زيادة');
ok(changed.length > 0, 'التغيير اترجع للتسجيل');

/* شركة جديدة: المحاسب ٣ */
var cfg2 = { accountant: { name: 'محاسب', levels: { '#/grn': 3, '#/invoices': 3 } } };
ROLEFIX.reconcile(cfg2, ROUTES, DEFAULTS);
ok(cfg2.accountant.levels['#/sales'] === 3, 'شركة جديدة: المحاسب ٣ على البيع');
ok(cfg2.accountant.levels['#/users'] === undefined, 'شركة جديدة: المحاسب مش على المستخدمين');

/* مفيش تكرار: تشغيل تاني مبيغيّرش حاجة */
var before = JSON.stringify(cfg2);
ok(ROLEFIX.reconcile(cfg2, ROUTES, DEFAULTS).length === 0, 'التشغيل التاني مبيغيّرش حاجة');
ok(JSON.stringify(cfg2) === before, 'الخريطة زي ما هي بعد التشغيل التاني');

/* نسخة قديمة بتخزّن screens بس (من غير levels) */
var cfg3 = { store: { name: 'مخزن', readOnly: false, screens: ['#/items', '#/stock'] } };
ROLEFIX.reconcile(cfg3, ROUTES, { store: { levels: { '#/items': 2, '#/stock': 2, '#/purchases': 2 } } });
ok(cfg3.store.levels['#/items'] === 2, 'الشكل القديم (screens) اتحوّل لمستويات');
ok(cfg3.store.levels['#/purchases'] === 2, 'الشاشة الناقصة اتضافت بنفس المستوى');

/* دور مستوياته كلها صفر: مفيش افتعال صلاحيات */
var cfg4 = { viewer: { name: 'قراءة فقط', levels: { '#/sales': 0 } } };
ROLEFIX.reconcile(cfg4, ROUTES, DEFAULTS);
ok(cfg4.viewer.levels['#/sales'] === 0, 'دور مقيّد بصفر بيفضل صفر');

/* مفيش مدخلات = مفيش كسر */
ok(ROLEFIX.reconcile(null, ROUTES, DEFAULTS).length === 0, 'مدخل فاضي مبيبوظش');
ok(ROLEFIX.reconcile({}, null, DEFAULTS).length === 0, 'مسارات ناقصة مبتوظش');
console.log('---');
console.log(pass + '/' + (pass + fail) + ' اختبار ناجح');
if (fail) process.exit(1);
