/* Sync layer tests — no network, fake transport, memory storage.
   Proves: offline keeps the queue, online drains it, a reload keeps it, a pull merges,
   and a posted document is never overwritten by the server. */
var GM_SYNC = require('../sync.js');
var GM = require('../logic.js');
var pass = 0, fail = 0;
function ok(name, got, want) {
  var good = (typeof want === 'function') ? want(got) : JSON.stringify(got) === JSON.stringify(want);
  console.log((good ? 'PASS ' : 'FAIL ') + name + (good ? '' : '  got=' + JSON.stringify(got) + ' want=' + String(want)));
  good ? pass++ : fail++;
}
function mem() {
  var s = {};
  return { getItem: function (k) { return k in s ? s[k] : null; }, setItem: function (k, v) { s[k] = String(v); }, removeItem: function (k) { delete s[k]; }, _dump: function () { return s; } };
}
function book() {
  var db = GM.emptyDB('2026-01-01');
  db.items.push({ id: 'i1', name: 'صنف', unit: 'قطعة', price: 10, min: 0, cost: 0, cat: 'product', types: [] });
  db.partners.push({ id: 's1', kind: 'supplier', name: 'مورد' });
  db.partners.push({ id: 'c1', kind: 'customer', name: 'عميل' });
  db.settings = { defaultPayMode: 'credit', autoAccount: 'a1' };
  var po = GM.createPO(db, { date: '2026-01-02', partnerId: 's1', lines: [{ itemId: 'i1', qty: 10, price: 5 }] });
  GM.receivePO(db, po.id, {});
  return db;
}
var offline = { push: function () { return Promise.reject(new Error('offline')); }, pull: function () { return Promise.reject(new Error('offline')); } };
var online = function (sink) {
  return {
    push: function (co, q) { sink.pushed = sink.pushed.concat(q); return Promise.resolve({ ok: true, rev: 7 }); },
    pull: function () { return Promise.resolve({ ok: true, rows: sink.pullRows || [], rev: 7 }); }
  };
};

(async function () {
  /* 1 — baseline capture, then a change lands in the queue */
  var st = mem();
  var db = book();
  var s = GM_SYNC.create({ storage: st, transport: offline, companyId: 'co1' });
  ok('first capture records the book as the baseline', s.capture(db) > 0, true);
  ok('queue holds every row of a fresh book', s.pending(), function (v) { return v > 5; });

  /* 2 — offline: the push fails, nothing is lost, the queue stays */
  var r1 = await s.push();
  ok('offline push reports offline', r1.ok, false);
  ok('offline push keeps the queue', s.pending() > 0, true);
  ok('book still intact after a failed push', db.docs.length, 2);

  /* 3 — a reload keeps the queue (same storage, new instance) */
  var s2 = GM_SYNC.create({ storage: st, transport: offline, companyId: 'co1' });
  ok('queue survives a reload', s2.pending(), s.pending());

  /* 4 — back online: the queue drains and rev advances */
  var sink = { pushed: [], pullRows: [] };
  s2.setTransport(online(sink));
  var r2 = await s2.push();
  ok('online push succeeds', r2.ok, true);
  ok('queue is empty after a successful push', s2.pending(), 0);
  ok('rev advanced to the server rev', s2.lastRev(), 7);
  ok('rows actually reached the transport', sink.pushed.length > 0, true);

  /* 5 — a new document after a sync pushes only the new rows */
  var before = sink.pushed.length;
  var so = GM.createSO(db, { date: '2026-01-03', partnerId: 'c1', lines: [{ itemId: 'i1', qty: 2, price: 9 }] });
  s2.capture(db);
  await s2.push();
  var added = sink.pushed.slice(before);
  ok('only the new document and its line were pushed', added.filter(function (c) { return c.table === 'documents'; }).length, 1);
  ok('the new document is the sale', added.filter(function (c) { return c.table === 'documents'; })[0].row.kind, 'sale');

  /* 6 — pull adds a document we do not have, and never overwrites a posted one */
  var s3 = GM_SYNC.create({ storage: mem(), transport: online({ pushed: [], pullRows: [
    { table: 'documents', row: { id: 'dX', kind: 'invoice', no: 'INV-999', doc_date: '2026-01-04', status: 'posted' } },
    { table: 'documents', row: { id: so.id, kind: 'sale', no: 'HACKED', doc_date: '2026-01-03', status: 'posted' } },
    { table: 'items', row: { id: 'i1', name: 'اسم متغيّر', unit: 'قطعة', price: 11, buy: 0, min_qty: 0, cost: 0, cat: 'product', types: [], units: [], taxable: false } }
  ] }), companyId: 'co1' });
  var pullBook = db;   // نفس الكتاب اللي فيه أمر البيع، عشان نتأكد إن السيرفر مبيغيّرش مستند مرحّل
  var pr = await s3.pull(pullBook);
  ok('pull applied the new rows', pr.ok, true);
  ok('the unknown document was added', pullBook.docs.some(function (d) { return d.id === 'dX'; }), true);
  ok('the existing posted document was NOT overwritten', pullBook.docs.filter(function (d) { return d.id === so.id; })[0].no, 'SO-00001');
  ok('master data is updated from the server', pullBook.items[0].price, 11);

  console.log('---');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
