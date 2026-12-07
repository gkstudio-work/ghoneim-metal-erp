var C = require('../cloudbackup.js');
var fails = 0, total = 0;
function ok(c, m) { total++; if (!c) { fails++; console.log('✗ ' + m); } }
function near(a, b, m) { ok(Math.abs(Number(a) - Number(b)) < 0.005, m + ' (' + a + ' ≠ ' + b + ')'); }

var json = 'X'.repeat(25) + 'مرحبا';
var rows = C.rowsFor('co-uuid', '2026-12-07T10:00:00.000Z', json, { partSize: 10, meta: { docs: 12, hashShort: 'abc123' } });
ok(rows.length === 3, 'تلات أجزاء لمقاس ١٠ على ٣٠ حرف — طلع ' + rows.length);
ok(rows[0].slice === 'gm_backup', 'اسم الشريحة');
ok(rows[0].id === '2026-12-07#1', 'هوية الجزء الأول: ' + rows[0].id);
ok(rows[2].id === '2026-12-07#3', 'هوية الجزء التالت: ' + rows[2].id);
ok(rows[0].company_id === 'co-uuid', 'معرّف الشركة على الصف');
ok(rows[0].data.parts === 3, 'عدد الأجزاء في كل صف');

var back = C.assemble(rows.slice().reverse());
ok(!back.error, 'التجميع نجح ولو الأجزاء جت مقلوبة: ' + (back.error || ''));
ok(back.ok.json === json, 'النص رجع زي ما هو بالحرف');
ok(back.ok.docs === 12, 'عدد المستندات محفوظ');
ok(back.ok.parts === 3, 'عدد الأجزاء');

var missing = C.assemble(rows.slice(0, 2));
ok(!!missing.error && /ناقصة/.test(missing.error), 'نسخة ناقصة اترفضت: ' + (missing.error || ''));

var empty = C.assemble([]);
ok(!!empty.error, 'مفيش صفوف = رسالة واضحة');

var err = C.assemble({ __error: 'JWT expired' });
ok(!!err.error && /JWT/.test(err.error), 'خطأ الشبكة بيوصل للرسالة');

var ds = C.days(rows.concat(C.rowsFor('co-uuid', '2026-12-08T09:00:00.000Z', 'yy', { partSize: 10 })));
ok(ds.length === 2, 'يومين في القايمة');
ok(ds[0].day === '2026-12-08', 'الأحدث الأول');
ok(ds[0].complete === true, 'اليوم المكتمل معروف');
ok(ds[1].parts === 3 && ds[1].have === 3, 'أجزاء اليوم الأول');

ok(C.cutoffDay('2026-12-07T10:00:00.000Z', 30) === '2026-11-07', 'حد الحذف ٣٠ يوم');
ok(C.dayOf('2026-12-07T23:30:00.000Z') === '2026-12-07', 'يوم النسخة من التاريخ');
ok(C.chunk('', 10).length === 1, 'نص فاضي = جزء واحد');

console.log((fails ? '✗ ' : '') + (total - fails) + ' نجح، ' + fails + ' فشل، الإجمالي ' + total);
process.exit(fails ? 1 : 0);
