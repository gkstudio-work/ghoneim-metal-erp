/* GHONEIM METAL — بوابة النسخة الأسبوعية
   لو الأسرار التلاتة مش متظبطة، المهمة لازم تقف بهدوء: تخرج بنجاح، تكتب ملاحظة،
   وتقول ناقص إيه — من غير علامة حمراء ولا إيميل فشل. ولما الأسرار تبقى موجودة،
   الخطوات التانية هي اللي بتشتغل زي ما هي.
   الاختبار بياخد السكربت من ملف الوركفلو نفسه (مش نسخة منه) وينفذه.
   تشغيل: node tests/ledger-backup-gate.test.js */
var fs = require('fs');
var os = require('os');
var path = require('path');
var cp = require('child_process');

var pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + e.message); }
}
function ok(c, what) { if (!c) throw new Error(what || 'المتوقع صح'); }

var WF = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'ledger-backup.yml'), 'utf8');
var lines = WF.split('\n');

/* نقطع خطوة البوابة من الملف: من سطر اسمها لحد أول خطوة بعدها */
function stepBlock(name) {
  var start = lines.findIndex(function (l) { return l.indexOf('- name: ' + name) >= 0; });
  if (start < 0) throw new Error('الخطوة مش موجودة: ' + name);
  var end = lines.length;
  for (var i = start + 1; i < lines.length; i++) if (/^      - name: /.test(lines[i])) { end = i; break; }
  return lines.slice(start, end);
}
function scriptOf(block) {
  var i = block.findIndex(function (l) { return /^\s+run: \|\s*$/.test(l); });
  if (i < 0) throw new Error('مفيش run في الخطوة');
  var body = [];
  for (var j = i + 1; j < block.length; j++) {
    var l = block[j];
    if (l.trim() === '') { body.push(''); continue; }
    if (!/^\s{10,}/.test(l)) break;
    body.push(l.replace(/^\s{10}/, ''));
  }
  return body.join('\n');
}

var gateBlock = stepBlock('التأكد إن كل الأسرار موجودة (وإلا نقف بهدوء)');
var gateScript = scriptOf(gateBlock);

function runGate(env) {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-'));
  var outFile = path.join(dir, 'out.txt'), sumFile = path.join(dir, 'summary.md'), sh = path.join(dir, 'gate.sh');
  fs.writeFileSync(sh, gateScript);
  var res = cp.spawnSync('bash', [sh], {
    env: Object.assign({ PATH: process.env.PATH, GITHUB_OUTPUT: outFile, GITHUB_STEP_SUMMARY: sumFile }, env),
    encoding: 'utf8'
  });
  return {
    code: res.status,
    stdout: (res.stdout || '') + (res.stderr || ''),
    output: fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8') : '',
    summary: fs.existsSync(sumFile) ? fs.readFileSync(sumFile, 'utf8') : ''
  };
}

test('البوابة مش بتفشل المهمة (مفيش exit 1 جواها)', function () {
  ok(gateScript.indexOf('exit 1') < 0, 'لسه فيها exit 1 — يعني لسه هتطلع علامة حمراء');
  ok(gateScript.indexOf('exit 0') >= 0, 'لازم تخرج بنجاح لما الإعداد ناقص');
});

test('كل الأسرار موجودة: البوابة بتفتح والخطوات التانية بتشتغل', function () {
  var r = runGate({ SERVICE_ROLE: 'sr', RCLONE_CONF: 'conf', BACKUP_DIR: 'gdrive-private:X' });
  ok(r.code === 0, 'كود الخروج ' + r.code);
  ok(/gate=open/.test(r.output), 'المفروض gate=open — الطلعة: ' + JSON.stringify(r.output));
  ok(r.stdout.indexOf('::notice') < 0, 'مفيش داعي لملاحظة تعطيل لما كل حاجة موجودة');
});

test('سر واحد ناقص: بتقف بهدوء وبتقول الناقص', function () {
  var r = runGate({ SERVICE_ROLE: 'sr', RCLONE_CONF: '', BACKUP_DIR: 'gdrive-private:X' });
  ok(r.code === 0, 'كود الخروج لازم 0 عشان ماتطلعش علامة حمراء — طلع ' + r.code);
  ok(/gate=closed/.test(r.output), 'المفروض gate=closed');
  ok(r.stdout.indexOf('::notice') >= 0, 'لازم ملاحظة واضحة في السجل');
  ok(r.stdout.indexOf('RCLONE_CONF') >= 0, 'الملاحظة لازم تقول السر الناقص');
  ok(r.stdout.indexOf('SUPABASE_SERVICE_ROLE_KEY') < 0, 'مالازمش تعلّم على سر موجود');
});

test('التلاتة ناقصين: بتقف بهدوء وبسمّيهم كلهم', function () {
  var r = runGate({ SERVICE_ROLE: '', RCLONE_CONF: '', BACKUP_DIR: '' });
  ok(r.code === 0, 'كود الخروج ' + r.code);
  ok(/gate=closed/.test(r.output), 'gate=closed');
  ['SUPABASE_SERVICE_ROLE_KEY', 'RCLONE_CONF', 'GM_BACKUP_DIR'].forEach(function (k) {
    ok(r.stdout.indexOf(k) >= 0, 'ناقص ذكره: ' + k);
  });
  ok(r.summary.indexOf('الأسرار الناقصة') >= 0, 'ملخص المهمة لازم يوضّح السبب');
  ok(r.summary.indexOf('مفيش أي بيانات') >= 0, 'ملخص المهمة لازم يطمّن إن مفيش بيانات اتلمست');
});

test('الخطوات التانية كلها مربوطة بالبوابة (مفيش خطوة بتشتغل لوحدها)', function () {
  var blocks = [];
  for (var i = 0; i < lines.length; i++) if (/^      - name: /.test(lines[i])) blocks.push(i);
  blocks.forEach(function (start) {
    var block = lines.slice(start, start + 6).join('\n');
    var name = lines[start].replace(/^      - name: /, '');
    if (name.indexOf('التأكد إن كل الأسرار') >= 0) return;
    if (name.indexOf('مسح الملف المؤقت') >= 0) return;   /* التنظيف لازم يشتغل دايمًا */
    ok(/if: steps\.gate\.outputs\.gate == 'open'/.test(block), 'الخطوة «' + name + '» مش مربوطة بالبوابة');
  });
});

test('مفيش تعبير GitHub في env بتاع الوركفلو (ده اللي كان بيخلي الملف غير صالح)', function () {
  /* الخطأ اللي حصل فعلًا: TMP_DUMP: ${{ runner.temp }}/ledger.json على مستوى الوركفلو.
     سياق runner مش متاح هناك، فجيتهاب بيرفض الملف كله («Invalid workflow file»)
     والمهمة بتفشل قبل ما تعمل أي job — يعني مفيش خطوة واحدة بتشتغل. */
  var start = lines.findIndex(function (l) { return /^env:\s*$/.test(l); });
  ok(start >= 0, 'مفيش بلوك env على مستوى الوركفلو');
  for (var i = start + 1; i < lines.length; i++) {
    if (/^\S/.test(lines[i])) break;                       /* خلص البلوك */
    if (/^\s*#/.test(lines[i])) continue;                    /* الكومنت مابيكسرش الملف */
    ok(lines[i].indexOf('${{') < 0, 'تعبير في env بتاع الوركفلو: ' + lines[i].trim());
  }
  ok(WF.indexOf('runner.temp') < 0, 'runner.temp مش متاح على مستوى الوركفلو — استخدم RUNNER_TEMP جوه الخطوات');
});

test('الملف المؤقت بيتحدد من RUNNER_TEMP جوه الخطوات', function () {
  var dl = scriptOf(stepBlock('تنزيل الجداول لملف مؤقت على الجهاز المؤقت'));
  ok(dl.indexOf('RUNNER_TEMP') >= 0, 'خطوة التنزيل لازم تحدد الملف المؤقت من RUNNER_TEMP');
  var up = scriptOf(stepBlock('الرفع للوجهة الخاصة'));
  ok(up.indexOf('RUNNER_TEMP') >= 0, 'خطوة الرفع لازم تقرا من نفس المكان');
  var cl = scriptOf(stepBlock('مسح الملف المؤقت دايمًا'));
  ok(cl.indexOf('RUNNER_TEMP') >= 0, 'التنظيف لازم يمسح نفس الملف');
});

test('مفيش أي رفع للنسخة على جيتهاب (artifacts/releases)', function () {
  ok(WF.indexOf('upload-artifact') < 0, 'ممنوع upload-artifact — النسخة بتروح لوجهة خاصة بس');
  ok(WF.indexOf('create-release') < 0, 'ممنوع release');
});

console.log('\n' + pass + ' عدّت، ' + fail + ' فشلت');
if (fail) process.exit(1);
