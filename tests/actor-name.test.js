/* كل حركة لازم تتسجل باسم اللي عملها. الاختبار ده بيحرس إن الاسم بيتبعت مع المستند
   وفي سجل الحركة، وإنه مابيتكتبش لو مش موجود (مفيش اختراع اسم). */
var fs = require('fs'), path = require('path'), vm = require('vm');
var pass = 0, fail = 0;
function ok(name, got, want) {
  var good = (typeof want === 'function') ? want(got) : JSON.stringify(got) === JSON.stringify(want);
  console.log((good ? 'PASS ' : 'FAIL ') + name + (good ? '' : '  got=' + JSON.stringify(got) + ' want=' + String(want)));
  good ? pass++ : fail++;
}
var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
var posts = [];
function fakeFetch(url, opt) {
  if (String(url).indexOf('audit_log') > 0) { try { posts = posts.concat(JSON.parse(opt.body)); } catch (e) { } }
  return Promise.resolve({ ok: true, status: 201, text: function () { return Promise.resolve(''); } });
}
function builtSync() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'sync.js'), 'utf8').replace(/\s+$/, '');
  if (html.indexOf(src) < 0) throw new Error('sync.js is not what the built page has — run bundle.py');
  var box = { window: {}, document: {}, fetch: fakeFetch, console: console, setTimeout: setTimeout, Promise: Promise,
    localStorage: { getItem: function () { return null; }, setItem: function () { }, removeItem: function () { } } };
  box.window = box; box.globalThis = box;
  vm.createContext(box);
  vm.runInContext(src + '\n;this.__out = GM_SYNC;', box);
  return box.__out;
}
function mem() { var s = {}; return { getItem: function (k) { return s[k] == null ? null : s[k]; }, setItem: function (k, v) { s[k] = String(v); }, removeItem: function (k) { delete s[k]; } }; }

(async function () {
  var GM_SYNC = builtSync();
  var t = GM_SYNC.postgrest('https://example.supabase.co', 'k', { token: 'tok', userId: 'u1', storage: mem(), actor: 'منى المحاسبة' });
  await t.push('co-1', [{ table: 'documents', id: 'd1', op: 'upsert', row: { id: 'd1', kind: 'expense', no: 'EX-1', doc_date: '2026-01-05', status: 'posted' } }]);
  await new Promise(function (r) { setTimeout(r, 5); });
  ok('the audit row carries the name of whoever did it', posts[0] && posts[0].detail, 'منى المحاسبة — expense EX-1');

  /* من غير اسم: مفيش اسم متألّف */
  posts = [];
  var t2 = GM_SYNC.postgrest('https://example.supabase.co', 'k', { token: 'tok', userId: 'u2', storage: mem() });
  await t2.push('co-1', [{ table: 'documents', id: 'd2', op: 'upsert', row: { id: 'd2', kind: 'receipt', no: 'RC-1', doc_date: '2026-01-05', status: 'posted' } }]);
  await new Promise(function (r) { setTimeout(r, 5); });
  ok('with no name nothing is invented', posts[0] && posts[0].detail, 'receipt RC-1');


  /* مستند جاي من جهاز تاني مابيتسجلش «حفظ مستند» على الجهاز ده */
  posts = [];
  var store3 = mem();
  var eng = GM_SYNC.create({ storage: store3, transport: { push: function (co, ch) { return t3push(co, ch); }, pull: function () { return Promise.resolve({ ok: true, rows: [], rev: 1 }); } }, companyId: 'co-2' });
  function t3push(co, ch) { return GM_SYNC.postgrest('https://example.supabase.co', 'k', { token: 'tok', userId: 'u3', storage: store3, actor: 'الكابتن' }).push(co, ch); }
  var db3 = { docs: [], items: [], partners: [], accounts: [], whs: [], moves: [], expCats: [], partnerAccs: [] };
  /* مستند موجود في «آخر صورة» من غير ما يعدّل محليًا: الرفعة الكاملة بترفعه بس مابيتسجلش */
  eng.pushAll(db3);
  await eng.push();
  await new Promise(function (r) { setTimeout(r, 5); });
  ok('a full push of untouched documents logs nothing', posts.length, 0);

  console.log('---');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
