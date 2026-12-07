/* اختبارات طبقة الصلاحيات: كل قرار بيتقرا من مصفوفة roles.js وقت التشغيل.
   لو المصفوفة اتغيرت، القرار بيتغير معاها من غير أي تعديل في الواجهة. */
const path = require('path');
const ROLES = require(path.join(__dirname, '..', 'roles.js'));
const PERM = require(path.join(__dirname, '..', 'perm.js'));

let pass = 0, fail = 0;
function ok(c, label, extra) { if (c) { pass++; console.log('  ✓ ' + label); } else { fail++; console.log('  ✗ ' + label + (extra ? '  → ' + extra : '')); } }

console.log('1) تحويل أدوار البرنامج للثلاثة');
{
  ok(PERM.canon('admin') === 'admin', 'المدير → admin');
  ok(PERM.canon('accountant') === 'accountant', 'المحاسب → accountant');
  ok(PERM.canon('store') === 'store', 'المخزن → أمين مخزن');
  ok(PERM.canon('dataentry') === 'employee', 'إدخال بيانات → employee');
  ok(PERM.canon('viewer') === 'viewer', 'قراءة فقط → viewer', PERM.canon('viewer'));
  ok(PERM.canon('partner') === 'viewer', 'الشريك → viewer', PERM.canon('partner'));
  ok(PERM.canOnDoc('viewer', 'add', 'invoice') === false, 'قراءة فقط مايعملش فاتورة');
  ok(PERM.canOnDoc('partner', 'delete', 'invoice') === false, 'الشريك مايمسحش فاتورة');
  ok(PERM.canOnDoc('viewer', 'edit', 'grn') === false, 'قراءة فقط مايعدّلش استلام');
  ok(PERM.canon('حاجة غريبة') === 'viewer', 'دور مش معروف → قراءة بس (fail closed)', PERM.canon('حاجة غريبة'));
  ok(PERM.canon('employee') === 'employee', 'الدور الرسمي «موظف» بيفضل موظف', PERM.canon('employee'));
  ok(PERM.canon('') === 'viewer' && PERM.canon(undefined) === 'viewer', 'دور فاضي/مش موجود → قراءة بس');
  ok(PERM.can('حاجة غريبة', 'add', 'salesOrder') === false, 'دور مش معروف مابيضيفش أمر بيع');
  ok(PERM.can('حاجة غريبة', 'add', 'quotation') === false, 'دور مش معروف مابيضيفش عرض سعر');
  ok(PERM.can('حاجة غريبة', 'add', 'grn') === false, 'دور مش معروف مابيضيفش استلام');
}

console.log('2) قرارات المستندات جاية من المصفوفة');
{
  ok(PERM.canOnDoc('admin', 'add', 'invoice') === ROLES.can('admin', 'add', 'invoice'), 'الفاتورة للمدير = المصفوفة');
  ok(PERM.canOnDoc('accountant', 'add', 'invoice') === ROLES.can('accountant', 'add', 'invoice'), 'الفاتورة للمحاسب = المصفوفة');
  /* قرار الكابتن: «المحاسب زي المالك» — والمسح جزء من كونه زي المالك. العكس شغال فالغلط مش مقفول.
     الاختبار ده متحدّث على القرار ده بقصد — ماترجّعوش لمنع المحاسب من المسح. */
  ok(PERM.canOnDoc('accountant', 'delete', 'invoice') === true, 'المحاسب يمسح فاتورة (المحاسب = المالك)');
  ok(PERM.canOnDoc('accountant', 'add', 'invoice') === true, 'المحاسب بيعمل فاتورة');
  ok(PERM.canOnDoc('accountant', 'approve', 'invoice') === true, 'المحاسب بيعتمد ويرحّل');
  ok(PERM.canOnDoc('accountant', 'approve', 'purchase') === true, 'المحاسب بيعتمد أمر شراء');
  ok(PERM.canOnDoc('employee', 'add', 'grn') === ROLES.can('employee', 'add', 'grn'), 'الاستلام للموظف = المصفوفة');
  ok(PERM.entityOfKind('ret') === 'return', 'المرتجع مربوط بمستند المرتجع');
  ok(PERM.entityOfKind('grn') === 'grn', 'الاستلام مربوط بالاستلام');
}

console.log('3) القرار بيتقرا من المصفوفة وقت التشغيل، مفيش نسخة محفوظة في الواجهة');
{
  /* المصفوفة نفسها متجمّدة (Object.freeze) فمينفعش تتغير وهي شغالة،
     فبنستبدل الدالة نفسها ونتأكد إن طبقة الواجهة بتتبعها فورًا */
  const before = PERM.canOnDoc('accountant', 'add', 'invoice');
  const orig = ROLES.can;
  ROLES.can = function (role, action, entity) {
    if (role === 'accountant' && action === 'add' && entity === 'invoice') return !before;
    return orig(role, action, entity);
  };
  const after = PERM.canOnDoc('accountant', 'add', 'invoice');
  ok(after === !before, 'قرار الفاتورة اتبع المصفوفة فورًا', before + ' → ' + after);
  ROLES.can = orig;
  ok(PERM.canOnDoc('accountant', 'add', 'invoice') === before, 'ورجعنا زي ما كان');
}

console.log('3ب) كل قرار = نفس قرار المصفوفة بالحرف (٣ أدوار × ٥ حركات × كل المستندات)');
{
  const roles = [ROLES.ROLE.ADMIN, ROLES.ROLE.ACCOUNTANT, ROLES.ROLE.EMPLOYEE];
  const acts = ROLES.actions;
  let diff = 0, checked = 0;
  roles.forEach(r => ROLES.entityKeys.forEach(e => acts.forEach(a => {
    checked++;
    if (ROLES.can(r, a, e) !== PERM.can(r, a, e)) diff++;
  })));
  ok(diff === 0, 'مفيش أي قرار مختلف عن المصفوفة (' + checked + ' قرار)', diff + ' مختلف');
}

console.log('3ج) viewer: قراءة بس، وبيشوف كل الأرقام');
{
  const acts = ROLES.actions;
  let writes = 0, reads = 0;
  ROLES.entityKeys.forEach(e => acts.forEach(a => {
    if (a === 'view') { if (PERM.can('viewer', a, e)) reads++; }
    else if (PERM.can('viewer', a, e)) writes++;
  }));
  ok(writes === 0, 'viewer مابيكتبش ولا حركة كتابة واحدة (' + writes + ' مسموح)', String(writes));
  ok(reads > 0, 'viewer بيشوف المستندات (' + reads + ' مستند)', String(reads));
  ok(PERM.fieldVisible('viewer', 'invoice', 'cost') === true, 'viewer بيشوف التكلفة');
  ok(PERM.fieldVisible('viewer', 'invoice', 'profit') === true, 'viewer بيشوف الربح');
  ok(PERM.screenAllowed('viewer', '#/users') === false, 'viewer مابيشوفش شاشة المستخدمين');
  ok(PERM.screenAllowed('admin', '#/users') === true, 'المدير بيشوف شاشة المستخدمين');
}

console.log('3د) ممنوع أي دور قديم غير admin/accountant يتحول لدور كامل');
{
  const full = ['admin', 'accountant'];
  const legacy = Object.keys(PERM.ROLE_MAP).filter(k => full.indexOf(k) < 0);
  const bad = legacy.filter(k => full.indexOf(PERM.canon(k)) >= 0);
  ok(bad.length === 0, 'مفيش دور قديم بيتحول لمدير أو محاسب', bad.join(','));
  ok(PERM.canon('store') === 'store' && PERM.canon('sales') === 'employee' && PERM.canon('dataentry') === 'employee', 'المخزن دور لوحده، المبيعات/الإدخال → موظف');
}

console.log('4) شاشات الأرباح');
{
  ok(PERM.screenAllowed('admin', '#/finance') === PERM.profitVisible('admin'), 'المدير: شاشة الأرباح حسب المصفوفة');
  ok(PERM.screenAllowed('accountant', '#/finance') === PERM.profitVisible('accountant'), 'المحاسب: شاشة الأرباح حسب المصفوفة');
  /* القاعدة الحالية: الشاشة بتفتح لو can('view', entity) — مش مفتوحة للكل.
     والموظف ميشوفش تكاليف جوه الشاشة اللي بتفتح له. */
  ok(PERM.screenAllowed('employee', '#/items') === ROLES.can('employee', 'view', 'item'), 'شاشة الأصناف للموظف = can(view, item)');
  ok(PERM.fieldVisible('employee', 'item', 'cost') === false, 'الموظف ميشوفش تكلفة الصنف');
  ok(PERM.screenAllowed('accountant', '#/items') === true, 'شاشة الأصناف مفتوحة للمحاسب');
}

console.log('5) الحقول المخفية');
{
  const vis = ROLES.isFieldVisible(PERM.canon('accountant'), 'invoice', 'cost');
  ok(PERM.fieldVisible('accountant', 'invoice', 'cost') === vis, 'حقل التكلفة للمحاسب = المصفوفة');
  ok(PERM.fieldVisible('admin', 'invoice', 'cost') === true, 'المدير بيشوف التكلفة');
}

console.log('\n' + pass + '/' + (pass + fail) + ' اختبار ناجح');
process.exit(fail ? 1 : 0);
