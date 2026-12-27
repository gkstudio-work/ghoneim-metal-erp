/* GHONEIM METAL — مفيش وركفلو في المستودع ده يبعت إيميل فشل لصاحب الشغل
   إيميل فشل كل شوية بيعلّمه يتجاهل التنبيهات، والتنبيه الحقيقي مكانه التطبيق نفسه.
   القاعدة: أي عطل بيتسجل تحذير + ملخص مهمة، والـ run بيفضل ناجح.
   الاختبار بيقرا ملفات الوركفلو نفسها.
   تشغيل: node tests/workflows-no-fail-email.test.js */
var fs = require('fs');
var path = require('path');

var pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + e.message); }
}
function ok(c, what) { if (!c) throw new Error(what || 'المتوقع صح'); }

var DIR = path.join(__dirname, '..', '.github', 'workflows');
var files = fs.readdirSync(DIR).filter(function (f) { return /\.ya?ml$/.test(f); });
ok(files.length > 0, 'مفيش ملفات وركفلو');

function read(f) { return fs.readFileSync(path.join(DIR, f), 'utf8'); }
/* كل بلوكات run: | في الملف */
function runBlocks(txt) {
  var lines = txt.split('\n'), out = [], cur = null, indent = 0;
  lines.forEach(function (l) {
    var m = /^(\s+)run: \|\s*$/.exec(l);
    if (m) { cur = []; indent = m[1].length; out.push(cur); return; }
    if (cur) {
      if (l.trim() === '') { cur.push(''); return; }
      var ind = l.match(/^\s*/)[0].length;
      if (ind > indent) { cur.push(l); return; }
      cur = null;
    }
  });
  return out.map(function (b) { return b.join('\n'); });
}

files.forEach(function (f) {
  var txt = read(f);
  var blocks = runBlocks(txt);

  test(f + ': مفيش أي exit 1/2 جوه أي خطوة (يعني مفيش فشل بيتبعت بالإيميل)', function () {
    blocks.forEach(function (b, i) {
      ok(!/\bexit\s+[1-9]\b/.test(b), 'البلوك رقم ' + (i + 1) + ' فيه exit بكود فشل');
    });
  });

  test(f + ': التشخيص بيتسجل في ملخص المهمة', function () {
    ok(txt.indexOf('GITHUB_STEP_SUMMARY') >= 0, 'مفيش ملخص مهمة — التشخيص هيضيع');
  });

  test(f + ': فيه تحذير/ملاحظة واضحة بدل الفشل', function () {
    ok(/::(warning|notice)\b/.test(txt), 'مفيش ::warning ولا ::notice');
  });
});

test('keepalive: 401 من PostgREST مقبول (الطلب وصل واترفض بالصلاحيات = نشاط)', function () {
  ok(/200\|401/.test(read('supabase-keepalive.yml')), '401 لازم يتحسب نجاح للفحص');
});

test('keepalive: بيسجّل كود كل فحص في ملخص المهمة', function () {
  var t = read('supabase-keepalive.yml');
  ok(t.indexOf('steps.auth.outputs.code') >= 0 && t.indexOf('steps.rest.outputs.code') >= 0, 'الأكواد مش مسجلة');
});

test('نسخة الدفتر: الرفع مستحيل يحصل لو التنزيل فشل', function () {
  var t = read('ledger-backup.yml');
  ok(/steps\.dump\.outputs\.ready == 'yes'/.test(t), 'شرط الرفع مش مربوط بجاهزية الملف');
  ok(/ready=no/.test(t), 'مفيش مسار بيعلّم إن الملف مش جاهز');
});

test('نسخة الدفتر: مفيش رفع للنسخة على جيتهاب', function () {
  var t = read('ledger-backup.yml');
  ok(t.indexOf('upload-artifact') < 0, 'ممنوع upload-artifact');
  ok(t.indexOf('create-release') < 0, 'ممنوع release');
});

console.log('\n' + pass + ' عدّت، ' + fail + ' فشلت');
if (fail) process.exit(1);
