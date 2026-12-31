/* تحذير الربح ١٠٠٪ في الفاتورة لازم يفضل مفتوح: الفورم مابيقفلش المودال قبل ما المستخدم يقرر. */
var fs = require('fs'), path = require('path');
var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
var pass = 0, fail = 0;
function ok(n, c) { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n); } }

ok('تحذير الفاتورة موجود', html.indexOf('ربح ١٠٠٪ — متأكد؟') >= 0);
ok('فيه زرار «متأكد — أصدر الفاتورة»', html.indexOf('متأكد — أصدر الفاتورة') >= 0);
/* بعد عرض التحذير لازم نرجّع false عشان الفورم مايقفلش المودال */
var i = html.indexOf('ربح ١٠٠٪ — متأكد؟');
var tail = html.slice(i, i + 1400);
ok('الفورم مابيقفلش المودال بعد التحذير', /return false;/.test(tail));
ok('مفيش إغلاق تلقائي جوه مسار التحذير', !/closeModal\(\);\s*return false;/.test(tail));

console.log('---');
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
