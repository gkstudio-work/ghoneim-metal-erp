/* حراسة البناء المنشور: الاختبارات التانية بتقرا الملفات المصدرية، واللي بيوصل للمستخدم
   هو index.html المبني. الاختبار ده بيتأكد إن الملف المبني فيه نفس الكود الحالي،
   وإن بصمة البناء اللي في الصفحة = بصمة المحتوى = اللي في version.json. */
var fs = require('fs');
var path = require('path');
var crypto = require('crypto');
var pass = 0, fail = 0;
function ok(name, got, want) {
  var good = (typeof want === 'function') ? want(got) : JSON.stringify(got) === JSON.stringify(want);
  console.log((good ? 'PASS ' : 'FAIL ') + name + (good ? '' : '  got=' + JSON.stringify(got) + ' want=' + String(want)));
  good ? pass++ : fail++;
}
var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));

/* نفس قاعدة bundle.py: البصمة = الصفحة كلها ما عدا سطر الختم */
var STAMP = /window\.GM_BUILD='[^']*';window\.GM_BUILD_FP='[^']*';window\.GM_BUILD_GIT='[^']*';window\.GM_BUILD_AT='[^']*';/;
var fp = crypto.createHash('sha256').update(html.replace(STAMP, '')).digest('hex').slice(0, 12);
var stampFp = (html.match(/window\.GM_BUILD_FP='([^']*)'/) || [])[1];

ok('the built page carries a fingerprint', !!stampFp, true);
ok('the page fingerprint matches its own content', stampFp, fp);
ok('version.json points at the same build', ver.fp, fp);

/* الملف المبني لازم يحتوي الكود الحالي للموديولات — مش نسخة قديمة */
function srcHas(file, needle) {
  var s = fs.readFileSync(path.join(root, file), 'utf8');
  return s.indexOf(needle) >= 0 && html.indexOf(needle) >= 0;
}
ok('the built page has the current conflict snapshot code', srcHas('sync.js', 'var before = { status: dd.status'), true);
ok('the built page has the conflicts screen', srcHas('app.js', 'data-conf-keep'), true);
ok('the built page has the account gate rule', srcHas('app.js', 'function localHasData()'), true);

/* أي موديول اتغيّر بعد البناء بيبان هنا: نص المصدر لازم يطابق الموجود في الصفحة */
var MODULES = ['sync.js', 'team.js', 'team-screen.js', 'logic.js', 'audit.js', 'inbox.js'];
var stale = MODULES.filter(function (f) {
  var s = fs.readFileSync(path.join(root, f), 'utf8').replace(/\s+$/, '');
  return html.indexOf(s) < 0;
});
ok('every module in the built page matches its source (bundle is fresh)', stale, []);

console.log('---');
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
