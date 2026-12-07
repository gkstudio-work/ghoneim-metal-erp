/* تعديل مستخدم موجود لازم يوصل للتخزين. الغلطة الأصلية: الشاشة كانت بتقرا
   القايمة من localStorage تاني وقت الحفظ، فالتعديل بيتكتب على مصفوفة واللي
   بيتحفظ مصفوفة تانية — توست «اتحفظ» والموبايل والدور زي ما هما. */
var USERS = require('../users.js');
var pass = 0, fail = 0;
function ok(c, label) { if (c) { pass++; console.log('  ✓ ' + label); } else { fail++; console.log('  ✗ ' + label); } }

/* localStorage مزيّف: كل قراءة بترجّع نسخة جديدة — نفس سلوك المتصفح */
function fakeStore(arr) {
  var raw = JSON.stringify(arr);
  return {
    getItem: function () { return raw; },
    setItem: function (k, v) { raw = v; },
    dump: function () { return JSON.parse(raw); }
  };
}
var st = fakeStore([
  { id: 'u1', name: 'محمود', phone: '0100', pin: '1111', owner: true, co: {} },
  { id: 'u2', name: 'سعيد', phone: '0101', pin: '2222', owner: false, co: { co1: 'store' } }
]);

/* الشاشة: بتقرا القايمة مرة واحدة، بتعدّل عنصر جواها، وبتتحفظ هي نفسها */
var all = JSON.parse(st.getItem());
var target = all.filter(function (x) { return x.id === 'u2'; })[0];
var res = USERS.applyEdit(all, 'u2', { name: 'سعيد محمد', phone: '0102', pin: '9999', co: { co1: 'accountant' } });
st.setItem('gm_users', JSON.stringify(res.list));

var back = st.dump();
var saved = back.filter(function (x) { return x.id === 'u2'; })[0];
ok(!!res && !res.error, 'التعديل اتنفذ');
ok(saved.name === 'سعيد محمد', 'الاسم اتعدل في التخزين');
ok(saved.phone === '0102', 'الموبايل اتعدل في التخزين');
ok(saved.pin === '9999', 'الرقم السري اتعدل في التخزين');
ok(saved.co.co1 === 'accountant', 'الدور في الشركة اتعدل في التخزين');
ok(res.list === all, 'الحفظ على نفس المصفوفة اللي الشاشة شغالة عليها');
ok(JSON.stringify(saved) === JSON.stringify(target), 'السجل المحفوظ هو نفسه اللي اتعدل في الشاشة (مفيش نسخة تانية)');
ok(back.length === 2, 'مفيش مستخدم زيادة اتضاف بالغلط');

/* القراءة التانية من التخزين لازم تلاقي التعديل — ده اللي كان بيضيع */
var reread = st.dump().filter(function (x) { return x.id === 'u2'; })[0];
ok(reread.name === 'سعيد محمد', 'القراءة الجديدة من التخزين فيها التعديل');

/* مستخدم جديد */
var add = USERS.applyEdit(all, null, { name: 'كريم', phone: '0103', pin: '', co: {} }, 'u3');
ok(!add.error && add.created === true, 'مستخدم جديد بيتضاف');
ok(add.rec.pin == null && add.rec.pinHash == null, 'المستخدم الجديد مابيتكتبش برقم سري صريح', add.rec.pin);
ok(USERS.needsHash({ pin: '0000' }) === true, 'السجل القديم بالنص الصريح محتاج ترحيل لـ hash');
ok(all.length === 3, 'القايمة نفسها فيها المستخدم الجديد');

/* منع تكرار الموبايل */
var dup = USERS.applyEdit(all, null, { name: 'مكرر', phone: '0102' }, 'u4');
ok(!!dup.error, 'رقم مستخدم بالفعل بيترفض');
ok(all.length === 3, 'المرفوض مبيتضافش');

/* تعديل نفس المستخدم بنفس رقمه مسموح */
var same = USERS.applyEdit(all, 'u2', { name: 'سعيد محمد', phone: '0102' });
ok(!same.error, 'تعديل مستخدم بنفس رقمه مسموح');

/* اسم فاضي */
ok(!!USERS.applyEdit(all, 'u2', { name: '  ', phone: '0102' }).error, 'اسم فاضي بيترفض');
console.log('---');
console.log(pass + '/' + (pass + fail) + ' اختبار ناجح');
if (fail) process.exit(1);
