/* الصلاحيات مش محمّلة (موديول ناقص من البناء): القراءة تفضل شغالة، والكتابة تتقفل.
   الاختبار ده بيحمّل perm.js لوحده من غير roles.js. */
/* بنمنع تحميل roles.js عشان نجرّب حالة الموديول الناقص من البناء */
var Module = require('module');
var origLoad = Module._load;
Module._load = function (req) {
  if (/roles\.js$/.test(String(req))) return null;
  return origLoad.apply(this, arguments);
};
var PERM = require('../perm.js');
Module._load = origLoad;
var pass = 0, fail = 0;
function ok(c, label) { if (c) { pass++; console.log('  ✓ ' + label); } else { fail++; console.log('  ✗ ' + label); } }

ok(PERM.loaded() === false, 'من غير roles.js: الصلاحيات مش محمّلة');
ok(PERM.can('admin', 'view', 'invoice') === true, 'القراءة شغالة للمدير');
ok(PERM.can('admin', 'add', 'invoice') === false, 'الإضافة مقفولة');
ok(PERM.can('admin', 'edit', 'invoice') === false, 'التعديل مقفول');
ok(PERM.can('admin', 'delete', 'invoice') === false, 'المسح مقفول');
ok(PERM.can('admin', 'approve', 'invoice') === false, 'الاعتماد مقفول (والعكس معاه)');
ok(PERM.canOnDoc('admin', 'add', 'sale') === false, 'أمر البيع مقفول');
ok(JSON.stringify(PERM.actionsOnDoc('admin', 'invoice')) === JSON.stringify(['view']), 'الحركات المتاحة = عرض بس');
ok(PERM.canOnDoc('viewer', 'view', 'invoice') === true, 'قراءة فقط يفضل يقرا');
console.log('---');
console.log(pass + '/' + (pass + fail) + ' اختبار ناجح');
process.exit(fail ? 1 : 0);
