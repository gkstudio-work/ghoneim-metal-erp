/* التحقق إن الصفحة الحيّة هي نفس الكود اللي عندك — ببصمة المحتوى، مش برقم كوميت.
   الاستخدام: node scripts_verify_live.js [url]
   الافتراضي: الموقع الحيّ. بيطبع MATCH أو DIFF + البصمتين. */
var fs = require('fs'), path = require('path'), crypto = require('crypto'), cp = require('child_process');
var URL_ = process.argv[2] || 'https://gkstudio-work.github.io/ghoneim-metal-erp/';
var ROOT = path.join(__dirname, '..');
var MODULES = ['logic.js', 'fastpartner.js', 'sync.js', 'inbox.js', 'cheques.js', 'roles.js', 'aging.js', 'stocktake.js',
  'quotes.js', 'backup.js', 'cloudbackup.js', 'audit.js', 'alerts.js', 'perm.js', 'users.js', 'rolefix.js',
  'team.js', 'team-3d.js', 'team-screen.js', 'plastics.js', 'plastics-screen.js', 'app.js'];
/* نفس بصمة bundle.py بالظبط: كل صفحة index.html ما عدا سطر الختم نفسه.
   (قبل كده كانت الموديولات بس، فأي تعديل CSS خالص كان بيطلع MATCH وهو مش متنزّل.) */
var page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
var STAMP = /window\.GM_BUILD='[^']*';window\.GM_BUILD_FP='[^']*';window\.GM_BUILD_GIT='[^']*';window\.GM_BUILD_AT='[^']*';/;
var localFp = crypto.createHash('sha256').update(page.replace(STAMP, ''), 'utf8').digest('hex').slice(0, 12);
var head = '';
try { head = cp.execSync('git -C "' + ROOT + '" rev-parse --short HEAD', { encoding: 'utf8' }).trim(); } catch (e) { }
fetch(URL_).then(function (r) { return r.text(); }).then(function (html) {
  var m = html.match(/window\.GM_BUILD='([^']*)'/);
  var g = html.match(/window\.GM_BUILD_GIT='([^']*)'/);
  var at = html.match(/window\.GM_BUILD_AT='([^']*)'/);
  var live = m ? m[1] : '';
  console.log('الكود اللي عندك: ' + localFp + (head ? ' (HEAD ' + head + ')' : ''));
  console.log('الصفحة الحيّة : ' + (live || 'مفيش ختم') + (g && g[1] ? ' (كوميت ' + g[1] + ')' : '') + (at && at[1] ? ' — اتبنى ' + at[1] : ''));
  console.log(live === localFp ? 'MATCH — الموقع بيخدم نفس الكود بالظبط' : 'DIFF — الموقع مش نفس الكود (لسه بينشر، أو فيه تعديلات مش مدفوعة)');
  process.exit(live === localFp ? 0 : 1);
}).catch(function (e) { console.error('مش قادر أقرا الصفحة: ' + e.message); process.exit(2); });
