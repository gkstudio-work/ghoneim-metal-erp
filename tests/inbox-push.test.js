/* أوامر الإنبوكس بتعمل مستندات على الجهاز — هل بتوصل السيرفر فعلًا؟
   ده اللي كان بيمنع تشغيل التنفيذ التلقائي: المستندات كانت بتتعمل محليًا والسيرفر يفضل ناقصها.
   الاختبار بيقرا الكود من الصفحة المبنية (نفس اللي بيوصل للمستخدم) وبيجرّب سيرفر وهمي وجهازين. */
var fs = require('fs');
var path = require('path');
var vm = require('vm');
var pass = 0, fail = 0;
function ok(name, got, want) {
  var good = (typeof want === 'function') ? want(got) : JSON.stringify(got) === JSON.stringify(want);
  console.log((good ? 'PASS ' : 'FAIL ') + name + (good ? '' : '  got=' + JSON.stringify(got) + ' want=' + String(want)));
  good ? pass++ : fail++;
}
var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
function runBuilt(code, name, seed) {
  var box = { window: {}, document: { addEventListener: function () { }, createElement: function () { return { style: {} }; }, querySelector: function () { return null; } },
    localStorage: { getItem: function () { return null; }, setItem: function () { }, removeItem: function () { } }, console: console, setTimeout: setTimeout, Promise: Promise };
  box.window = box; box.globalThis = box;
  if (seed) Object.keys(seed).forEach(function (k) { box[k] = seed[k]; });
  vm.createContext(box);
  vm.runInContext(code + '\n;this.__out = ' + name + ';', box);
  return box.__out;
}
/* بناخد نص الموديول من ملف المصدر ونتأكد إنه موجود بالحرف في الصفحة المبنية،
   وبعدها نجرّبه — يعني الاختبار بيحرس الملف اللي بيوصل للمستخدم فعلًا. */
function builtModule(file, name, seed) {
  var src = fs.readFileSync(path.join(__dirname, '..', file), 'utf8').replace(/\s+$/, '');
  if (html.indexOf(src) < 0) throw new Error('module not in the built page: ' + file);
  return runBuilt(src, name, seed);
}
var GM = builtModule('logic.js', 'GM');
var GM_SYNC = builtModule('sync.js', 'GM_SYNC');
var GM_INBOX = builtModule('inbox.js', 'GM_INBOX', { GM: GM });

function mem() {
  var s = {};
  return { getItem: function (k) { return k in s ? s[k] : null; }, setItem: function (k, v) { s[k] = String(v); }, removeItem: function (k) { delete s[k]; } };
}
/* سيرفر وهمي: بيحتفظ بالصفوف وبيرجّعها للسحب زي PostgREST */
function server() {
  var tables = {}, rev = 0;
  return {
    tables: tables,
    push: function (co, changes) {
      changes.forEach(function (c) {
        if (c.op === 'delete') { if (tables[c.table]) delete tables[c.table][c.id]; return; }
        tables[c.table] = tables[c.table] || {};
        rev++;
        tables[c.table][c.id] = Object.assign({}, c.row, { rev: rev });
      });
      return Promise.resolve({ ok: true });
    },
    pull: function () {
      var rows = [];
      Object.keys(tables).forEach(function (t) {
        Object.keys(tables[t]).forEach(function (id) { rows.push({ table: t, row: tables[t][id] }); });
      });
      return Promise.resolve({ ok: true, rows: rows, rev: rev });
    },
    count: function (t) { return Object.keys(tables[t] || {}).length; }
  };
}
function book() {
  var db = GM.emptyDB('2026-01-01');
  db.items.push({ id: 'i1', name: 'أسورة', unit: 'قطعة', price: 100, min: 0, cost: 50, cat: 'product', types: [] });
  db.partners.push({ id: 's1', kind: 'supplier', name: 'مسبك الربح' });
  db.accounts.push({ id: 'a1', name: 'الخزنة', kind: 'cash', opening: 5000 });
  db.settings = { defaultPayMode: 'credit', autoAccount: 'a1' };
  return db;
}

(async function () {
var db = book();
var srv = server();
var devA = GM_SYNC.create({ storage: mem(), transport: srv, companyId: 'co-1' });

/* أول مزامنة: الكتاب كله بيطلع، وبعدها الجهاز عنده «آخر صورة» متزامنة */
devA.pushAll(db);
await devA.push();
ok('the first sync sends the whole book', srv.count('items') >= 1, true);
var docsBefore = srv.count('documents');

/* أمر إنبوكس بيتنفّذ محليًا — نفس اللي بيحصل في inboxAuto */
var r = GM_INBOX.apply(db, { kind: 'purchase', date: '2026-01-05', partner: 'مسبك الربح', item: 'أسورة', qty: 10, price: 50, wh: 'المخزن الرئيسي' }, { from: '01000000001', at: '2026-01-05T10:00:00Z', id: 'cmd1', raw: '' });
ok('the inbox command makes a document locally', !!(r && r.ok), true);
var localDocs = db.docs.length;
ok('the local book has the new documents', localDocs > 0, true);

/* الفخ اللي كان بيخلي المستندات ماتوصلش: السحب بيكتب «آخر صورة» للدفتر كله بعد ما يطبّق
   صفوف السيرفر — فالمستندات اللي لسه ماترفعتش بتتحسب «متزامنة»، والفرق بعدها بيلاقي
   مفيش حاجة جديدة فمابيرفعش حاجة، والسيرفر يفضل ناقص. */
var dbB0 = book();
var devB0 = GM_SYNC.create({ storage: mem(), transport: srv, companyId: 'co-1' });
dbB0.items.push({ id: 'i2', name: 'صنف تاني', unit: 'قطعة', price: 10, min: 0, cost: 5, cat: 'product', types: [] });
devB0.pushAll(dbB0);
await devB0.push();
var beforeTrap = srv.count('documents');
var pulled = await devA.pull(db);
ok('a pull from the other device applies its row', pulled.applied > 0, true);
await devA.push();
ok('the diff alone misses documents already counted in the snapshot', srv.count('documents'), beforeTrap);

/* المسار اللي اتصلّح: pushAll + push بعد أمر الإنبوكس */
devA.pushAll(db);
await devA.push();
ok('the new documents reach the server', srv.count('documents') > docsBefore, true);
ok('every local document is on the server', srv.count('documents') >= localDocs, true);

/* جهاز تاني بيسحب من نفس السيرفر لازم يشوف المستندات */
var dbB = book();
var devB = GM_SYNC.create({ storage: mem(), transport: srv, companyId: 'co-1' });
var pr = await devB.pull(dbB);
ok('a second device pulls the new documents', (dbB.docs || []).length >= localDocs, true);
ok('the second device got the document number', (dbB.docs || []).some(function (d) { return d.kind === 'purchase'; }), true);

/* ولا صف بيتكرر لما الكتاب يترفع تاني */
var before = srv.count('documents');
devA.pushAll(db);
await devA.push();
ok('a full re-push does not duplicate rows', srv.count('documents'), before);

console.log('---');
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
})();
