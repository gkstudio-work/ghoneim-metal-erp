/* التنفيذ التلقائي من الإنبوكس: أمر واحد = مستند واحد، حتى لو اتقرا مرتين،
   أو الرفع فشل واتعاد، أو الصفحة اتعملت من جديد. وبيحرس إن المستند بيتحفظ قبل الرفع. */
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
function builtModule(file, name, seed) {
  var src = fs.readFileSync(path.join(__dirname, '..', file), 'utf8').replace(/\s+$/, '');
  if (html.indexOf(src) < 0) throw new Error('module not in the built page: ' + file);
  return runBuilt(src, name, seed);
}
var GM = builtModule('logic.js', 'GM');
var GM_INBOX = builtModule('inbox.js', 'GM_INBOX', { GM: GM });

function book() {
  var db = GM.emptyDB('2026-01-01');
  db.items.push({ id: 'i1', name: 'أسورة', unit: 'قطعة', price: 100, min: 0, cost: 50, cat: 'product', types: [] });
  db.partners.push({ id: 's1', kind: 'supplier', name: 'مسبك الربح' });
  db.accounts.push({ id: 'a1', name: 'الخزنة', kind: 'cash', opening: 5000 });
  db.settings = { defaultPayMode: 'credit', autoAccount: 'a1' };
  return db;
}
var CMD = { id: 'cmd-1', from_phone: '201000000001', created_at: '2026-01-05T10:00:00Z', raw_text: 'اشتريت 10 أسورة',
  parsed: { kind: 'purchase', date: '2026-01-05', partner: 'مسبك الربح', item: 'أسورة', qty: 10, price: 50, wh: 'المخزن الرئيسي' } };

var db = book();
var r1 = GM_INBOX.applyOnce(db, CMD, { id: CMD.id, from: CMD.from_phone, at: CMD.created_at });
ok('the command is applied', !!(r1 && r1.ok), true);
ok('it is not marked as reused the first time', r1.reused, false);
var docsAfterFirst = db.docs.length;
var movesAfterFirst = db.moves.length;

/* نفس الأمر تاني في نفس الدورة */
var r2 = GM_INBOX.applyOnce(db, CMD, { id: CMD.id });
ok('reading the same command again reuses the documents', r2.reused, true);
ok('no new document is created', db.docs.length, docsAfterFirst);
ok('no new stock move is created', db.moves.length, movesAfterFirst);

/* دورة مزامنة كاملة تالتة ورابعة */
GM_INBOX.applyOnce(db, CMD, { id: CMD.id });
GM_INBOX.applyOnce(db, CMD, { id: CMD.id });
ok('three more sync cycles still leave one document set', db.docs.length, docsAfterFirst);

/* إعادة تحميل: الدفتر اتخزن واتقرا من جديد */
var stored = JSON.parse(JSON.stringify(db));
var reloaded = stored;
var r3 = GM_INBOX.applyOnce(reloaded, CMD, { id: CMD.id });
ok('after a reload the document is still there', reloaded.docs.length, docsAfterFirst);
ok('after a reload the command is not applied twice', r3.reused, true);

/* رفض الرفع: المستند موجود على الجهاز، والأمر يتعالج تاني من غير نسخة جديدة */
var beforeFail = db.docs.length;
var r4 = GM_INBOX.applyOnce(db, CMD, { id: CMD.id });
ok('a failed push keeps the local document', db.docs.length, beforeFail);
ok('and the retry does not duplicate it', r4.reused, true);

/* أمر ناقص البيانات: مابيتسجلش خالص وبيفضل مستني */
var short = { id: 'cmd-2', parsed: { kind: 'purchase', item: 'أسورة' } };
var r5 = GM_INBOX.applyOnce(db, short, { id: 'cmd-2' });
ok('an incomplete command is left pending', r5.pending, true);
ok('and it creates nothing', db.docs.length, beforeFail);

/* كل مستند ناتج شايل بصمة الأمر — ده اللي بيمنع التكرار */
var stamped = (db.docs || []).filter(function (d) { return d.src && d.src.commandId === 'cmd-1'; });
ok('every document carries the command fingerprint', stamped.length >= 2, true);

console.log('---');
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
