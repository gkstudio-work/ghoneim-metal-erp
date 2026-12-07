/* Transport tests against a mock PostgREST — proves the requests the app would send are
   well formed (paths, upsert conflict target, company_id stamped, bearer token, deletes),
   and that a 4xx from the server leaves the queue intact instead of dropping data. */
var GM_SYNC = require('../sync.js');
var pass = 0, fail = 0;
function ok(name, got, want) {
  var good = (typeof want === 'function') ? want(got) : JSON.stringify(got) === JSON.stringify(want);
  console.log((good ? 'PASS ' : 'FAIL ') + name + (good ? '' : '  got=' + JSON.stringify(got) + ' want=' + String(want)));
  good ? pass++ : fail++;
}

var calls = [];
var status = 201;
global.fetch = function (url, opt) {
  calls.push({ url: url, method: (opt || {}).method || 'GET', headers: (opt || {}).headers || {}, body: (opt || {}).body });
  var body = status === 201 ? (opt && opt.method === 'POST' && url.indexOf('/rest/v1/') > 0 ? '' : '[]') : '{"message":"boom"}';
  return Promise.resolve({ ok: status < 400, status: status, text: function () { return Promise.resolve(body); } });
};

(async function () {
  var url = 'https://example.supabase.co';
  var key = 'anon-key';
  var t = GM_SYNC.postgrest(url, key, { token: 'device-token' });

  var r1 = await t.push('co-1', [
    { table: 'documents', id: 'd1', op: 'upsert', row: { id: 'd1', kind: 'sale', no: 'SO-1', doc_date: '2026-01-03', status: 'open' } },
    { table: 'documents', id: 'd2', op: 'upsert', row: { id: 'd2', kind: 'invoice', no: 'INV-1', doc_date: '2026-01-03', status: 'posted' } },
    { table: 'items', id: 'i9', op: 'delete' }
  ]);
  ok('push reports ok', r1.ok, true);
  var post = calls.filter(function (c) { return c.method === 'POST'; })[0];
  ok('upsert goes to the right table with the conflict target', post.url.indexOf('/rest/v1/documents?on_conflict=company_id,id') > 0, true);
  ok('merge-duplicates is requested', /resolution=merge-duplicates/.test(post.headers.Prefer || ''), true);
  ok('the device token is the bearer, not the anon key', post.headers.Authorization, 'Bearer device-token');
  var rows = JSON.parse(post.body);
  ok('every row is stamped with the company', rows.every(function (x) { return x.company_id === 'co-1'; }), true);
  ok('both documents are in one request', rows.length, 2);
  var del = calls.filter(function (c) { return c.method === 'DELETE'; })[0];
  ok('delete targets the row by company and id', del.url.indexOf('/rest/v1/items?company_id=eq.co-1&id=in.(i9)') > 0, true);

  calls.length = 0;
  var r2 = await t.pull('co-1', 42);
  ok('pull reports ok', r2.ok, true);
  ok('pull asks only for rows newer than the last rev', calls.filter(function (c) { return c.url.indexOf('gm_slices') < 0; }).every(function (c) { return c.url.indexOf('rev=gt.42') > 0; }), true);
  ok('gm_slices is read whole every pull (old rows carry rev 1)', calls.filter(function (c) { return c.url.indexOf('gm_slices') > 0; }).every(function (c) { return c.url.indexOf('rev=gt') < 0; }), true);
  ok('pull reads every synced table', calls.length >= 10, true);

  /* a 4xx must not lose the queue */
  status = 400;
  var bad = GM_SYNC.create({
    storage: { _s: {}, getItem: function (k) { return this._s[k] || null; }, setItem: function (k, v) { this._s[k] = v; }, removeItem: function (k) { delete this._s[k]; } },
    transport: GM_SYNC.postgrest(url, key, { token: 'device-token' }), companyId: 'co-1'
  });
  bad.enqueue([{ table: 'items', id: 'i1', op: 'upsert', row: { id: 'i1', name: 'x' } }]);
  var r3 = await bad.push();
  /* الفشل بقى لكل جدول لوحده: الرفع بيرجع ok مع قايمة failed، والطابور بيفضل للجداول اللي فشلت */
  ok('a rejected table is named in failed', Object.keys(r3.failed || {}), ['items']);
  ok('a rejected push keeps its rows in the queue', bad.pending(), 1);

  /* رقم مستند متكرر: القاعدة بترفض بـ409 (مفتاح فريد company_id,no)،
     والمزامنة بتاخد رقم جديد من البرنامج وتعيد مرة واحدة بدل ما تضيع المستند */
  var attempts = [];
  global.fetch = function (url, opt) {
    var b = (opt || {}).body || '';
    attempts.push({ url: url, body: b, method: (opt || {}).method });
    var isDoc = url.indexOf('/documents') > 0;
    if (isDoc && b.indexOf('"SO-1"') >= 0) {
      return Promise.resolve({ ok: false, status: 409, text: function () { return Promise.resolve('{"code":"23505","message":"duplicate key value violates unique constraint"}'); } });
    }
    return Promise.resolve({ ok: true, status: 201, text: function () { return Promise.resolve(''); } });
  };
  var t2 = GM_SYNC.postgrest(url, key, { token: 'device-token' });
  var hookCalls = 0;
  var r2 = await t2.push('co-1', [
    { table: 'documents', id: 'd1', op: 'upsert', row: { id: 'd1', kind: 'sale', no: 'SO-1', doc_date: '2026-01-03', status: 'open' } }
  ], { onDupNo: function (row) { hookCalls++; return Promise.resolve('SO-00042'); } });
  ok('duplicate document number is retried, not dropped', r2.ok, true);
  ok('a fresh number was requested once', hookCalls, 1);
  ok('the retry carried the new number', attempts.some(function (a) { return a.body.indexOf('SO-00042') >= 0; }), true);

  /* ترتيب الرفع: المستند قبل سطوره، والصنف والطرف قبل المستند */
  var order = [];
  global.fetch = function (url, opt) {
    if ((opt || {}).method === 'POST') {
      var m = url.match(/rest\/v1\/([a-z_]+)/);
      if (m) order.push(m[1]);
    }
    return Promise.resolve({ ok: true, status: 201, text: function () { return Promise.resolve(''); } });
  };
  var t3 = GM_SYNC.postgrest(url, key, { token: 'device-token' });
  await t3.push('co-1', [
    { table: 'stock_moves', id: 'm1', op: 'upsert', row: { id: 'm1', document_id: 'd1' } },
    { table: 'document_lines', id: 'l1', op: 'upsert', row: { id: 'l1', document_id: 'd1' } },
    { table: 'documents', id: 'd1', op: 'upsert', row: { id: 'd1', no: 'SO-1' } },
    { table: 'items', id: 'i1', op: 'upsert', row: { id: 'i1', name: 'x' } },
    { table: 'partners', id: 'p1', op: 'upsert', row: { id: 'p1', name: 'y' } }
  ]);
  ok('items and partners go before the document', order.indexOf('items') < order.indexOf('documents') && order.indexOf('partners') < order.indexOf('documents'), true);
  ok('the document goes before its lines', order.indexOf('documents') < order.indexOf('document_lines'), true);
  ok('stock moves go after the document and its lines', order.indexOf('stock_moves') > order.indexOf('document_lines'), true);

  /* gm_slices: مفتاح مركّب (company_id, slice, id) */
  calls.length = 0;
  global.fetch = function (url, opt) {
    calls.push({ url: url, method: (opt || {}).method || 'GET', headers: (opt || {}).headers || {}, body: (opt || {}).body });
    return Promise.resolve({ ok: true, status: 201, text: function () { return Promise.resolve(''); } });
  };
  var t4 = GM_SYNC.postgrest(url, key, { token: 'device-token' });
  await t4.push('co-1', [{ table: 'gm_slices', id: 'cheques|ch1', op: 'upsert', row: { slice: 'cheques', id: 'ch1', data: { id: 'ch1', no: 'CH-1' } } }]);
  var sp = calls.filter(function (c) { return c.method === 'POST'; })[0];
  ok('gm_slices upserts on its composite key', sp.url.indexOf('gm_slices?on_conflict=company_id,slice,id') > 0, true);
  ok('the slice row carries its slice and company', JSON.parse(sp.body)[0].slice, 'cheques');

  calls.length = 0;
  await t4.push('co-1', [{ table: 'gm_slices', id: 'cheques|ch1', op: 'delete' }]);
  var sd = calls.filter(function (c) { return c.method === 'DELETE'; })[0];
  ok('deleting a slice row targets slice and id', sd.url.indexOf('slice=eq.cheques') > 0 && sd.url.indexOf('id=eq.ch1') > 0, true);

  console.log('---');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
