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
  ok(PERM.canon('store') === 'employee', 'المخزن → employee');
  ok(PERM.canon('dataentry') === 'employee', 'إدخال بيانات → employee');
  ok(PERM.canon('viewer') === 'employee' || PERM.canon('viewer') === 'viewer', 'قراءة فقط مابيتحولش لمحاسب', PERM.canon('viewer'));
  ok(PERM.canOnDoc('viewer', 'add', 'invoice') === false, 'قراءة فقط مايعملش فاتورة');
  ok(PERM.canOnDoc('partner', 'delete', 'invoice') === false, 'الشريك مايمسحش فاتورة');
  ok(PERM.canOnDoc('viewer', 'edit', 'grn') === false, 'قراءة فقط مايعدّلش استلام');
  ok(PERM.canon('حاجة غريبة') === 'employee', 'دور مش معروف → أقل صلاحية (fail closed)');
}

console.log('2) قرارات المستندات جاية من المصفوفة');
{
  ok(PERM.canOnDoc('admin', 'add', 'invoice') === ROLES.can('admin', 'add', 'invoice'), 'الفاتورة للمدير = المصفوفة');
  ok(PERM.canOnDoc('accountant', 'add', 'invoice') === ROLES.can('accountant', 'add', 'invoice'), 'الفاتورة للمحاسب = المصفوفة');
  ok(PERM.canOnDoc('accountant', 'delete', 'invoice') === false, 'المحاسب مابيمسحش فاتورة');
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

console.log('4) شاشات الأرباح');
{
  ok(PERM.screenAllowed('admin', '#/finance') === PERM.profitVisible('admin'), 'المدير: شاشة الأرباح حسب المصفوفة');
  ok(PERM.screenAllowed('accountant', '#/finance') === PERM.profitVisible('accountant'), 'المحاسب: شاشة الأرباح حسب المصفوفة');
  ok(PERM.screenAllowed('employee', '#/items') === true, 'شاشات مش أرباح مفتوحة للكل');
}

console.log('5) الحقول المخفية');
{
  const vis = ROLES.isFieldVisible(PERM.canon('accountant'), 'invoice', 'cost');
  ok(PERM.fieldVisible('accountant', 'invoice', 'cost') === vis, 'حقل التكلفة للمحاسب = المصفوفة');
  ok(PERM.fieldVisible('admin', 'invoice', 'cost') === true, 'المدير بيشوف التكلفة');
}

console.log('\n' + pass + '/' + (pass + fail) + ' اختبار ناجح');
process.exit(fail ? 1 : 0);
