/* الشرائح (جرد/شيكات/أصول/مراحل) في مسار gm_slices:
   1) بتتحول لصفوف gm_slices  2) فشل شريحة مايوقفش الباقي ولا يضيّع الطابور  3) بتنزل على جهاز تاني
   Run: node tests/slices.test.js */
var SYNC = require('../sync.js');
var pass = 0, fail = 0;
function ok(c, n, x) { if (c) pass++; else { fail++; console.log('FAIL ' + n + (x === undefined ? '' : '  ' + JSON.stringify(x))); } }
function store() {
  var m = {};
  return { getItem: function (k) { return m[k] === undefined ? null : m[k]; }, setItem: function (k, v) { m[k] = String(v); }, removeItem: function (k) { delete m[k]; }, _m: m };
}
function book() {
  return { whs: [{ id: 'w1', name: 'مخزن' }], accounts: [{ id: 'a1', name: 'خزنة', kind: 'cash', opening: 0 }], items: [], partners: [],
    docs: [], moves: [], expCats: [], partnerAccs: [],
    stocktakes: [{ id: 'st1', no: 'ST-00001', whId: 'w1', status: 'open', lines: [] }],
    cheques: [{ id: 'ch1', no: 'CHQ-00001', dir: 'in', partnerId: 'c1', amount: 5000, number: '123', dueDate: '2026-12-20' }],
    assets: [{ id: 'as1', name: 'مقص حديد', cost: 12000, date: '2026-12-01' }],
    stages: [{ id: 'sg1', name: 'قص', rate: 3 }] };
}
/* 1) التحويل لصفوف gm_slices */
(function () {
  var s = SYNC.create({ storage: store(), transport: null, companyId: 'co1' });
  var rows = s.rowsOf(book()).gm_slices || {};
  var keys = Object.keys(rows).map(function (k) { return rows[k].slice; });
  ['stocktakes', 'assets', 'stages'].forEach(function (sl) { ok(keys.indexOf(sl) >= 0, 'الشريحة ' + sl + ' بتطلع صف gm_slices', keys); });
  ok(keys.indexOf('cheques') < 0 && keys.indexOf('fastPartners') < 0 && keys.indexOf('fastMoves') < 0,
    'الشرائح الميتة (شيكات/شركاء سريع) مابتترفعش', keys);
  ok(rows['stocktakes|st1'] && rows['stocktakes|st1'].data.no === 'ST-00001', 'بيانات الجرد كاملة في الصف');
})();

/* 2) فشل شريحة واحدة مايوقفش الباقي ولا يضيّعها */
(function () {
  var st = store();
  var sent = [];
  var transport = {
    push: function (cid, q) {
      sent.push(q.map(function (c) { return c.id; }));
      return Promise.resolve({ ok: true, rev: 1, failed: { 'gm_slices:cheques': 'supabase 404: table missing' } });
    },
    pull: function () { return Promise.resolve({ ok: true, rows: [], rev: 1 }); }
  };
  var s = SYNC.create({ storage: st, transport: transport, companyId: 'co1' });
  s.capture(book());
  return s.push().then(function (r) {
    ok(r.ok === true, 'الدفع رجع ok رغم فشل شريحة', r);
    var q = s.queue();
    var ids = q.map(function (c) { return c.id; });
    ok(ids.indexOf('cheques|ch1') >= 0, 'الشريحة اللي فشلت فضلت في الطابور', ids);
    ok(ids.indexOf('stocktakes|st1') < 0, 'الجرد اللي نجح خرج من الطابور', ids);
    ok(ids.indexOf('assets|as1') < 0 && ids.indexOf('stages|sg1') < 0, 'الأصول والمراحل خرجوا من الطابور', ids);
  });
})();

/* 3) التنزيل على جهاز تاني */
(function () {
  var s = SYNC.create({ storage: store(), transport: null, companyId: 'co1' });
  var db2 = { whs: [], accounts: [], items: [], partners: [], docs: [], moves: [], expCats: [], partnerAccs: [],
    stocktakes: [], assets: [], stages: [] };
  var rows = [];
  [['stocktakes', 'st1', book().stocktakes[0]],
    ['assets', 'as1', book().assets[0]], ['stages', 'sg1', book().stages[0]]].forEach(function (x) {
    rows.push({ table: 'gm_slices', row: { slice: x[0], id: x[1], data: x[2] } });
  });
  var n = s.applyRows(db2, rows, {});
  ok(n === 3, 'تلات شرائح اتطبقت على الجهاز التاني', n);
  ok(db2.stocktakes[0] && db2.stocktakes[0].no === 'ST-00001', 'الجرد وصل', db2.stocktakes);
  ok(db2.assets[0] && db2.stages[0], 'الأصول والمراحل وصلوا');
  /* شريحة مش في القايمة مابتتطبقش */
  var n2 = s.applyRows(db2, [{ table: 'gm_slices', row: { slice: 'settings', id: 'x', data: { id: 'x' } } }], {});
  ok(n2 === 0 && !db2.settings, 'شريحة غريبة مابتتطبقش');
})();

/* 4) السحب: جدول واقع مايوقفش الباقي */
(function () {
  var calls = 0;
  var transport = {
    push: function () { return Promise.resolve({ ok: true }); },
    pull: function () {
      calls++;
      return Promise.resolve({ ok: true, rev: 2, failed: { gm_slices: 'supabase 404: table missing' },
        rows: [{ table: 'items', row: { id: 'i1', name: 'لوح', unit: 'قطعة', price: 50 } }] });
    }
  };
  var s = SYNC.create({ storage: store(), transport: transport, companyId: 'co1' });
  var db2 = { whs: [], accounts: [], items: [], partners: [], docs: [], moves: [], expCats: [], partnerAccs: [], stocktakes: [], assets: [], stages: [] };
  return s.pull(db2).then(function (r) {
    ok(r.ok === true && calls === 1, 'السحب رجع ok رغم فشل جدول', r);
    ok(r.applied === 1 && db2.items.length === 1, 'الصفوف اللي نزلت اتطبقت', db2.items.length);
    ok(r.failed && r.failed.gm_slices, 'الجدول الفاشل متسجل باسمه', r.failed);
  });
})();

console.log((fail ? '✗ ' : '✓ ') + pass + ' نجح، ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
