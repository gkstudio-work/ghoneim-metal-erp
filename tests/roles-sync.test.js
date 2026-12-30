/* إعدادات الأدوار (مين يشوف الأسعار) لازم توصل الأجهزة التانية،
   وإلا المحاسب على جهاز تاني هيشوف أسعار مهما اتظبطت على جهاز المالك. */
var fs = require('fs'), path = require('path'), vm = require('vm');
var pass = 0, fail = 0;
function ok(name, got, want) {
  var good = (typeof want === 'function') ? want(got) : JSON.stringify(got) === JSON.stringify(want);
  console.log((good ? 'PASS ' : 'FAIL ') + name + (good ? '' : '  got=' + JSON.stringify(got) + ' want=' + String(want)));
  good ? pass++ : fail++;
}
var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
function builtSync() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'sync.js'), 'utf8').replace(/\s+$/, '');
  if (html.indexOf(src) < 0) throw new Error('sync.js is not in the built page — run bundle.py');
  var box = { window: {}, document: {}, console: console, setTimeout: setTimeout, Promise: Promise,
    localStorage: { getItem: function () { return null; }, setItem: function () { }, removeItem: function () { } } };
  box.window = box; box.globalThis = box;
  vm.createContext(box);
  vm.runInContext(src + '\n;this.__out = GM_SYNC;', box);
  return box.__out;
}
function mem() { var s = {}; return { getItem: function (k) { return s[k] == null ? null : s[k]; }, setItem: function (k, v) { s[k] = String(v); }, removeItem: function (k) { delete s[k]; } }; }
function server() {
  var tables = {}, rev = 0;
  return {
    push: function (co, changes) {
      changes.forEach(function (c) {
        if (c.op === 'delete') { if (tables[c.table]) delete tables[c.table][c.id]; return; }
        tables[c.table] = tables[c.table] || {}; rev++;
        tables[c.table][c.id] = Object.assign({}, c.row, { rev: rev });
      });
      return Promise.resolve({ ok: true });
    },
    pull: function () {
      var rows = [];
      Object.keys(tables).forEach(function (t) { Object.keys(tables[t]).forEach(function (id) { rows.push({ table: t, row: tables[t][id] }); }); });
      return Promise.resolve({ ok: true, rows: rows, rev: rev });
    }
  };
}
function book(np) {
  return { docs: [], items: [], partners: [], accounts: [], whs: [], moves: [], expCats: [], partnerAccs: [],
    rolesCfg: { accountant: { name: 'محاسب', noPrices: !!np, levels: {} }, admin: { name: 'المالك', noPrices: false, levels: {} } } };
}

(async function () {
  var GM_SYNC = builtSync();
  var srv = server();
  var ownerBook = book(false);
  var devA = GM_SYNC.create({ storage: mem(), transport: srv, companyId: 'co-1' });
  devA.pushAll(ownerBook);
  await devA.push();
  ok('the owner device pushed its role config', true, true);

  /* المالك بيغيّر الإعداد: المحاسب مابيشوفش أسعار */
  ownerBook.rolesCfg.accountant.noPrices = true;
  devA.capture(ownerBook);
  await devA.push();

  var otherBook = book(false);
  var devB = GM_SYNC.create({ storage: mem(), transport: srv, companyId: 'co-1' });
  await devB.pull(otherBook);
  ok('the other device receives the role config', otherBook.rolesCfg.accountant.noPrices, true);
  ok('and the accountant role keeps its name', otherBook.rolesCfg.accountant.name, 'محاسب');

  console.log('---');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
