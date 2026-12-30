/* السجل بلغة الكابتن: مفيش JSON خام، مفيش أسماء جداول داخلية، ومفيش شرطة مكان الاسم.
   بنقرا الدوال من نص الكود اللي في الصفحة المبنية ونشغّلها. */
var fs = require('fs'), path = require('path'), vm = require('vm');
var pass = 0, fail = 0;
function ok(name, got, want) {
  var good = (typeof want === 'function') ? want(got) : JSON.stringify(got) === JSON.stringify(want);
  console.log((good ? 'PASS ' : 'FAIL ') + name + (good ? '' : '  got=' + JSON.stringify(got) + ' want=' + String(want)));
  good ? pass++ : fail++;
}
var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
var BLOCK = fs.readFileSync(path.join(__dirname, 'audit-block.txt'), 'utf8');
if (html.indexOf(BLOCK) < 0) throw new Error('the audit text block is not in the built page — run bundle.py');
var box = { GM: { fmt: function (n) { return String(Math.round(Number(n) * 100) / 100); } }, console: console };
vm.createContext(box);
vm.runInContext(BLOCK + '\n;this.__out = { auditDetailAr: auditDetailAr, logDocAr: logDocAr, logConflictAr: logConflictAr };', box);
var F = box.__out;

var legacyConflict = '{"id":"i1","label":"منتج تجريبي ١","old":{"price":250},"new":{"price":300}}';
var s1 = F.auditDetailAr('تعارض مزامنة: items', legacyConflict);
ok('an old conflict row becomes an Arabic sentence', /منتج تجريبي/.test(s1), true);
ok('and it shows the real change', /سعر البيع من 250 لـ300/.test(s1), true);
ok('and it has no raw JSON', s1.indexOf('{') < 0 && s1.indexOf('"') < 0, true);
ok('and no internal table name', s1.indexOf('items') < 0, true);

var docRow = F.auditDetailAr('حفظ مستند', '— expense EX-00002 — 75');
ok('an unknown name is said out loud, not a dash', /مستخدم غير معروف/.test(docRow), true);
ok('the document sentence names the kind in Arabic', /مصروف/.test(docRow), true);
ok('and carries the amount', /75/.test(docRow), true);

var docRow2 = F.auditDetailAr('حفظ مستند', 'منى المحاسبة — expense EX-00003 — 60');
ok('a known name leads the sentence', /^منى المحاسبة سجل مصروف EX-00003/.test(docRow2), true);

ok('a plain Arabic detail stays as it is', F.auditDetailAr('تسجيل', 'مصروف بند الصيانة'), 'مصروف بند الصيانة');

/* الجهاز داخل بحساب معروف: الاسم يظهر بدل «غير معروف» */
box.localStorage = { getItem: function (k) { return k === 'gm_acc_name' ? '"أحمد المصري"' : null; } };
var withAcc = F.auditDetailAr('حفظ مستند', '— expense EX-00009 — 40');
ok('a device with a known account puts the name on the line', /أحمد المصري/.test(withAcc), true);
ok('and does not say unknown when it knows', /غير معروف/.test(withAcc), false);

/* أسهم وأكواد بقت جمل عربي كاملة */
var inv = F.auditDetailAr('إصدار فاتورة', 'SO-00001 → INV-00001 (15000)');
ok('invoice line is a sentence', /اتعملت منه فاتورة/.test(inv), true);
ok('and keeps both numbers', /SO-00001/.test(inv) && /INV-00001/.test(inv), true);
ok('and the amount', /15000/.test(inv), true);
ok('no arrow left on screen', inv.indexOf('→') < 0, true);

var pr = F.auditDetailAr('إنهاء أمر تشغيل', 'PR-00001 — 10 × 750');
ok('production order closing reads as a sentence', /PR-00001 اتقفل: 10 قطعة × 750/.test(pr), true);

var doc2 = F.auditDetailAr('حفظ مستند', 'PR PR-00001 — 750');
ok('a document line without a name keeps the amount', /750/.test(doc2), true);
ok('and names the kind in Arabic', /أمر تشغيل/.test(doc2), true);

var sync = F.auditDetailAr('فشل مزامنة', 'gm_slices:rolesCfg — supabase 403: {"code":"42501","message":"new row violates row-level security policy"}');
ok('a sync failure is one Arabic sentence', /السيرفر رفض الحفظ/.test(sync), true);
ok('with no server JSON', sync.indexOf('{') < 0 && sync.indexOf('42501') < 0, true);
ok('and no internal table name', sync.indexOf('gm_slices') < 0 && sync.indexOf('rolesCfg') < 0, true);
ok('and it names the slice in Arabic', /إعدادات الأدوار/.test(sync), true);

console.log('---');
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
