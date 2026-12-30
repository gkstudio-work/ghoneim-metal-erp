/* ترتيب تسجيل التعارض: النسخة «قبل» لازم تتاخد قبل أي كتابة.
   لو اتاخدت بعد الكتابة، عمود «نسخة الجهاز ده» بيبقى هو نفسه نسخة السيرفر،
   والقرار «خد نسخة الجهاز ده» بيبقى كذبة: المستند بيفضل بحالة السيرفر. */
/* بنقرا من الملف المبني (index.html) — نفس اللي بيوصل للمستخدم — مش من المصدر،
   عشان التست يحرس البناء المنشور مش ملف في الريبو بس. */
var fs = require('fs');
var path = require('path');
var vm = require('vm');
var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
function runBuilt(code, name) {
  var box = { window: {}, document: { addEventListener: function () { }, createElement: function () { return { style: {} }; }, querySelector: function () { return null; } },
    localStorage: { getItem: function () { return null; }, setItem: function () { }, removeItem: function () { } }, console: console, setTimeout: setTimeout, Promise: Promise };
  box.window = box; box.globalThis = box;
  vm.createContext(box);
  vm.runInContext(code + '\n;this.__out = ' + name + ';', box);
  return box.__out;
}
function builtModule(startMarker, endMarker, name) {
  var start = html.indexOf(startMarker);
  if (start < 0) throw new Error('module not found in the built page: ' + startMarker);
  var rest = html.slice(start);
  var end = rest.indexOf(endMarker, startMarker.length);
  if (end < 0) throw new Error('module end not found in the built page: ' + startMarker);
  return runBuilt(rest.slice(0, end + endMarker.length), name);
}
var GM = builtModule('var GM = (function', '})();', 'GM');
var GM_SYNC = builtModule('/* GM_SYNC — طبقة المزامنة', "})(typeof window !== 'undefined' ? window : globalThis);", 'GM_SYNC');
var pass = 0, fail = 0;
function ok(name, got, want) {
  var good = (typeof want === 'function') ? want(got) : JSON.stringify(got) === JSON.stringify(want);
  console.log((good ? 'PASS ' : 'FAIL ') + name + (good ? '' : '  got=' + JSON.stringify(got) + ' want=' + String(want)));
  good ? pass++ : fail++;
}
function mem() {
  var s = {};
  return { getItem: function (k) { return k in s ? s[k] : null; }, setItem: function (k, v) { s[k] = String(v); }, removeItem: function (k) { delete s[k]; } };
}
function book() {
  var db = GM.emptyDB('2026-01-01');
  db.items.push({ id: 'i1', name: 'صنف', unit: 'قطعة', price: 10, min: 0, cost: 0, cat: 'product', types: [] });
  db.partners.push({ id: 's1', kind: 'supplier', name: 'مورد' });
  db.settings = { defaultPayMode: 'credit', autoAccount: 'a1' };
  var po = GM.createPO(db, { date: '2026-01-02', partnerId: 's1', lines: [{ itemId: 'i1', qty: 10, price: 5 }] });
  GM.receivePO(db, po.id, {});
  return db;
}
var transport = { push: function () { return Promise.resolve({ ok: true }); }, pull: function () { return Promise.resolve({ ok: true, rows: [], rev: 1 }); } };
var db = book();
var doc = db.docs.filter(function (d) { return d.kind === 'purchase'; })[0];
doc.status = 'posted';
var seen = null;
var s = GM_SYNC.create({ storage: mem(), transport: transport, companyId: 'co-1' });
s.applyRows(db, [{ table: 'documents', row: { id: doc.id, no: doc.no, doc_date: doc.date, partner_id: doc.partnerId,
  net_amt: doc.netAmt, total_cost: doc.totalCost, status: 'archived', reversed: false, reason: '',
  updated_by: 'منى', updated_at: '2026-12-30T01:00:00.000Z' } }],
  { onConflict: function (t, o, n) { seen = { t: t, old: o, new: n }; } });

ok('a document conflict is reported', !!seen, true);
ok('the local side keeps the status it had before the pull', seen && seen.old.status, 'posted');
ok('the server side shows the incoming status', seen && seen.new.status, 'archived');
ok('the conflict names who changed it on the other device', seen && seen.new.by, 'منى');
ok('the local document itself takes the server state', doc.status, 'archived');

/* «خد نسخة الجهاز ده»: القيم القديمة بترجع للدفتر فعلًا */
Object.keys(seen.old).forEach(function (k) { if (k !== 'id') doc[k] = seen.old[k]; });
ok('taking the local copy restores the old status', doc.status, 'posted');

console.log('---');
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
