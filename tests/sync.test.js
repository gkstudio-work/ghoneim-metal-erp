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

  /* 7 — السطور والمدفوعات وحسابات الشركاء وتصنيفات المصاريف بتتطبق (كانت بتترفع ومابتتطبقش) */
  var book2 = GM.emptyDB('2026-01-01');
  var s4 = GM_SYNC.create({ storage: mem(), transport: online({ pushed: [], pullRows: [
    { table: 'expense_categories', row: { id: 'cat1', name: 'نقل' } },
    { table: 'partner_accounts', row: { id: 'pa1', name: 'شريك', status: 'open', entries: [{ id: 'e1', amount: 100 }], deals: [] } },
    { table: 'documents', row: { id: 'd1', kind: 'invoice', no: 'INV-7', doc_date: '2026-02-01', status: 'posted',
        partner_id: 'c1', net_amt: 600, total_cost: 400, tax_amt: 0, reversed: false } },
    { table: 'document_lines', row: { id: 'l1', document_id: 'd1', item_id: 'i1', qty: 4, price: 150, cost: 100, factor: 1, tax_rate: 0, tax_amt: 0, delivs: [] } },
    { table: 'doc_payments', row: { id: 'd1:0', document_id: 'd1', account_id: 'a1', amount: -600 } },
    { table: 'stock_moves', row: { id: 'm1', move_date: '2026-02-01', item_id: 'i1', wh_id: 'w1', qty: 4, cost: 100, kind: 'delivery', document_id: 'd1' } }
  ] }), companyId: 'co1' });
  var pr2 = await s4.pull(book2);
  ok('pull applied the rows a second device needs', pr2.ok, true);
  ok('expense categories arrive', (book2.expCats || []).length, 1);
  ok('partner accounts arrive with their entries', ((book2.partnerAccs || [])[0] || {}).entries.length, 1);
  var inv = book2.docs.filter(function (d) { return d.id === 'd1'; })[0];
  ok('the document keeps its partner and money', { p: inv.partnerId, net: inv.netAmt, cost: inv.totalCost }, { p: 'c1', net: 600, cost: 400 });
  ok('the invoice line arrives on the document', inv.lines.length, 1);
  ok('the line keeps its cost (not zero)', inv.lines[0].cost, 100);
  ok('docTotal on the new device equals the server figure', GM.docTotal(inv), 600);
  ok('the payment arrives on the document', inv.pay, [{ accountId: 'a1', amount: -600 }]);
  ok('the stock move arrives', book2.moves.length, 1);

  /* 8 — مستند موجود: حالة العكس بتتستقبل، والرقم والسطور ماب تتلمسش */
  var s5 = GM_SYNC.create({ storage: mem(), transport: online({ pushed: [], pullRows: [
    { table: 'documents', row: { id: 'd1', kind: 'invoice', no: 'HACKED', doc_date: '2026-02-01', status: 'reversed',
        reversed: true, reversed_at: '2026-02-05', reason: 'غلط', net_amt: 1 } }
  ] }), companyId: 'co1' });
  await s5.pull(book2);
  var inv2 = book2.docs.filter(function (d) { return d.id === 'd1'; })[0];
  ok('a reversal from the other device is applied', { s: inv2.status, r: inv2.reversed, why: inv2.reason }, { s: 'reversed', r: true, why: 'غلط' });
  ok('the document number is never overwritten by the server', inv2.no, 'INV-7');
  ok('the amount is never overwritten by the server', inv2.netAmt, 600);
  ok('the lines survive an update from the server', inv2.lines.length, 1);

  /* 9 — فصل الفشل: الجدول اللي فشل بيفضل في الطابور، والباقي بيتفضّى */
  var st2 = mem();
  var half = {
    push: function (co, q) {
      var failed = {};
      q.forEach(function (c) { if (c.table === 'document_lines') failed.document_lines = 'boom'; });
      return Promise.resolve({ ok: true, failed: failed, rev: 9 });
    },
    pull: function () { return Promise.resolve({ ok: true, rows: [], rev: 9 }); }
  };
  var s6 = GM_SYNC.create({ storage: st2, transport: half, companyId: 'co1' });
  s6.enqueue([
    { table: 'documents', id: 'd9', op: 'upsert', row: { id: 'd9', kind: 'sale', no: 'SO-9' } },
    { table: 'document_lines', id: 'l9', op: 'upsert', row: { id: 'l9', document_id: 'd9' } }
  ]);
  var r6 = await s6.push();
  ok('the failed table is reported by name', Object.keys(r6.failed || {}), ['document_lines']);
  ok('only the failed rows stay queued', s6.queue().map(function (c) { return c.table; }), ['document_lines']);

  /* 10 — gm_slices: كل شريحة جديدة بتتزامن من غير كود، والقايمة صريحة */
  var book3 = GM.emptyDB('2026-01-01');
  book3.cheques = [{ id: 'ch1', no: 'CH-1', amount: 500 }];
  book3.stocktakes = [{ id: 'st1', no: 'ST-1', lines: [] }];
  book3.fastPartners = [{ id: 'fp1', name: 'شريك سريع' }];
  book3.stages = [{ id: 'sg1', name: 'قص' }];
  book3.assets = [{ id: 'as1', name: 'ماكينة' }];
  book3.settings = { invPrefix: 'INV' };
  book3.users = [{ id: 'u1', name: 'مستخدم', pass: 'x' }];
  var rows = GM_SYNC.create({ storage: mem(), companyId: 'co1' }).rowsOf(book3);
  var sliceRows = Object.keys(rows.gm_slices || {}).map(function (k) { return rows.gm_slices[k]; });
  ok('every extra slice travels through gm_slices', sliceRows.map(function (r) { return r.slice; }).sort(),
    ['assets', 'cheques', 'fastPartners', 'stages', 'stocktakes']);
  ok('settings and users never leave the device', sliceRows.filter(function (r) { return r.slice === 'settings' || r.slice === 'users'; }).length, 0);
  ok('no settings or users table is pushed', Object.keys(rows).filter(function (t) { return t === 'settings' || t === 'users'; }), []);

  var book4 = GM.emptyDB('2026-01-01');
  var s7 = GM_SYNC.create({ storage: mem(), transport: online({ pushed: [], pullRows: sliceRows.map(function (r) { return { table: 'gm_slices', row: r }; }).concat([
    { table: 'gm_slices', row: { slice: 'users', id: 'u9', data: { id: 'u9', name: 'دخيل', pass: 'x' } } }
  ]) }), companyId: 'co1' });
  await s7.pull(book4);
  ok('a cheque from the other device arrives', (book4.cheques || []).length, 1);
  ok('a stocktake arrives', (book4.stocktakes || []).length, 1);
  ok('a fast partner arrives', (book4.fastPartners || []).length, 1);
  ok('an unknown slice is ignored', (book4.users || []).length, 0);

  /* 11 — backfill: شيكات وجرد اتسجلوا قبل ما gm_slices تتوجد لازم يترفعوا في أول مزامنة */
  var st3 = mem();
  var sink3 = { pushed: [], pullRows: [] };
  var s8 = GM_SYNC.create({ storage: st3, transport: online(sink3), companyId: 'co1' });
  var oldBook = GM.emptyDB('2026-01-01');
  oldBook.items.push({ id: 'i1', name: 'صنف', unit: 'قطعة', price: 10, min: 0, cost: 0, cat: 'product', types: [] });
  s8.capture(oldBook);
  await s8.push();
  ok('the first sync drained its queue', s8.pending(), 0);
  /* دلوقتي المستخدم بيسجل شيك وجرد على الجهاز — من غير ما يعمل أي حاجة */
  oldBook.cheques = [{ id: 'chOld', no: 'CH-9', amount: 700 }];
  oldBook.stocktakes = [{ id: 'stOld', no: 'ST-9', lines: [] }];
  s8.capture(oldBook);
  var queued = s8.queue().filter(function (c) { return c.table === 'gm_slices'; });
  ok('a cheque recorded before the feature is queued by itself', queued.length, 2);
  ok('and it carries the right slices', queued.map(function (c) { return c.row.slice; }).sort(), ['cheques', 'stocktakes']);
  sink3.pushed.length = 0;
  await s8.push();
  ok('the backfill actually reaches the server', sink3.pushed.filter(function (c) { return c.table === 'gm_slices'; }).length, 2);

  console.log('---');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
