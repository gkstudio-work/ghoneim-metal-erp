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
  /* السحب بقى بيسأل الأول عن أعلى rev على السيرفر (علشان العلامة لو أعلى منه ترجع من الأول).
     السؤال ده مش قراءة بيانات، فبيتستثنى من شرط «اللي بعد ٤٢». */
  var probe = calls.filter(function (c) { return c.url.indexOf('select=rev') > 0; });
  ok('pull checks the highest rev on the server first', probe.length, 1);
  ok('pull asks only for rows newer than the last rev', calls.filter(function (c) { return c.url.indexOf('gm_slices') < 0 && c.url.indexOf('select=rev') < 0; }).every(function (c) { return c.url.indexOf('rev=gt.42') > 0; }), true);
  ok('gm_slices is read whole every pull (old rows carry rev 1)', calls.filter(function (c) { return c.url.indexOf('gm_slices') > 0; }).every(function (c) { return c.url.indexOf('rev=gt') < 0; }), true);
  ok('pull reads every synced table', calls.length >= 10, true);


  /* علامة أعلى من اللي على السيرفر = مستحيل تكون صح → نسحب من الأول.
     قبل كده الجهاز كان بيسأل «هات اللي بعد ٣٠٠٠» والسيرفر أقصى حاجة عنده ٢٠١٧، فبيفضل فاضي. */
  calls.length = 0;
  var realFetch = global.fetch;
  global.fetch = function (url, opt) {
    calls.push({ url: url, method: (opt || {}).method || 'GET', headers: (opt || {}).headers || {}, body: (opt || {}).body });
    var body = '[]';
    if (url.indexOf('select=rev') > 0) body = '[{"rev":2017}]';
    return Promise.resolve({ ok: true, status: 200, text: function () { return Promise.resolve(body); } });
  };
  var t2 = GM_SYNC.postgrest(url, key, { token: 'device-token' });
  var r3 = await t2.pull('co-1', 3000);
  ok('a marker above the server max pulls from the beginning', r3.ok, true);
  var dataReads = calls.filter(function (c) { return c.url.indexOf('select=rev') < 0 && c.url.indexOf('gm_slices') < 0; });
  ok('nothing asks for rows newer than a rev the server never reached', dataReads.every(function (c) { return c.url.indexOf('rev=gt.3000') < 0; }), true);
  global.fetch = realFetch;


  /* سجل النشاط: الرفعة الكاملة بترفع نفس المستندات بنفس القيم — المفروض تتسجل مرة واحدة بس */
  var memA = {};
  var storeA = { getItem: function (k) { return memA[k] == null ? null : memA[k]; }, setItem: function (k, v) { memA[k] = String(v); }, removeItem: function (k) { delete memA[k]; } };
  var logsA = 0;
  var realFA = global.fetch;
  global.fetch = function (url) {
    if (String(url).indexOf('audit_log') > 0) logsA++;
    return Promise.resolve({ ok: true, status: 201, text: function () { return Promise.resolve(''); } });
  };
  var t3 = GM_SYNC.postgrest(url, key, { token: 'tok', userId: 'u1', storage: storeA });
  var sameDoc = [{ table: 'documents', id: 'd1', op: 'upsert', row: { id: 'd1', kind: 'sale', no: 'SO-1', doc_date: '2026-01-03', status: 'open' } }];
  await t3.push('co-1', sameDoc);
  ok('the first push records the document once', logsA, 1);
  await t3.push('co-1', sameDoc);
  ok('pushing the same document again does not duplicate the log', logsA, 1);
  await t3.push('co-1', [{ table: 'documents', id: 'd1', op: 'upsert', row: { id: 'd1', kind: 'sale', no: 'SO-1', doc_date: '2026-01-03', status: 'posted' } }]);
  ok('a real change to the document is logged', logsA, 2);
  global.fetch = realFA;


  /* تتبّع المصدر: كل مستند بيطلع للسيرفر ومعاه اسم اللي عدّله ووقت التعديل */
  var sentDoc = null;
  var realF2 = global.fetch;
  global.fetch = function (url, opt) {
    if (String(url).indexOf('/rest/v1/documents') > 0 && ((opt || {}).method || '') === 'POST') {
      try { sentDoc = JSON.parse((opt || {}).body || '[]')[0]; } catch (e) { sentDoc = null; }
    }
    return Promise.resolve({ ok: true, status: 201, text: function () { return Promise.resolve(''); } });
  };
  var tWho = GM_SYNC.postgrest(url, key, { token: 'tok', userId: 'u1', actor: 'منى' });
  await tWho.push('co-1', [{ table: 'documents', id: 'd9', op: 'upsert', row: { id: 'd9', kind: 'invoice', no: 'INV-9', doc_date: '2026-01-04', status: 'posted' } }]);
  ok('the document carries who changed it', (sentDoc && sentDoc.updated_by), 'منى');
  ok('the document carries when it changed', !!(sentDoc && sentDoc.updated_at), true);
  global.fetch = realF2;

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
  /* العقد بقى: خطأ ثابت (400 / نوع بيانات) بيتشال من الطابور ويتحول لصف «محتاج تصحيح»،
     عشان مايفضلش يعيد للأبد. والصف مايضيعش — بيتسجل في stuckList. */
  ok('a permanently rejected row leaves the retry queue', bad.pending(), 0);
  ok('the rejected row is kept for fixing', (bad.stuckList() || []).length, 1);
  ok('the rejected row names its table', ((bad.stuckList() || [])[0] || {}).table, 'items');
  /* أما جدول مش موجود (404) فالصف بيفضل مستني — زي الشرائح اللي جدولها ممكن يتعمل بعدين */
  status = 404;
  var miss = GM_SYNC.create({
    storage: { _s: {}, getItem: function (k) { return this._s[k] || null; }, setItem: function (k, v) { this._s[k] = v; }, removeItem: function (k) { delete this._s[k]; } },
    transport: GM_SYNC.postgrest(url, key, { token: 'device-token' }), companyId: 'co-1'
  });
  miss.enqueue([{ table: 'items', id: 'i1', op: 'upsert', row: { id: 'i1', name: 'x' } }]);
  await miss.push();
  ok('a missing table keeps its rows in the queue', miss.pending(), 1);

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

  /* ---- «محتاج تصحيح»: تفاصيل الصف + «حاول تاني» + رجوع تلقائي مرة واحدة ---- */
  var mem = function () { return { _s: {}, getItem: function (k) { return this._s[k] || null; }, setItem: function (k, v) { this._s[k] = v; }, removeItem: function (k) { delete this._s[k]; } }; };
  var serve = function (failTable, code) {
    global.fetch = function (url, opt) {
      var hit = failTable && url.indexOf('/rest/v1/' + failTable) > 0;
      return Promise.resolve(hit
        ? { ok: false, status: 400, text: function () { return Promise.resolve('{"code":"' + (code || '22P02') + '","message":"invalid input syntax"}'); } }
        : { ok: true, status: 201, text: function () { return Promise.resolve((opt && opt.method === 'POST') ? '' : '[]'); } });
    };
  };

  serve(null, null);
  var s1 = GM_SYNC.create({ storage: mem(), transport: GM_SYNC.postgrest(url, key, { token: 'device-token' }), companyId: 'co-1' });
  serve('documents', '23505');
  s1.enqueue([{ table: 'documents', id: 'd9', op: 'upsert', row: { id: 'd9', no: 'INV-9' } }]);
  await s1.push();
  var sk1 = s1.stuckList()[0] || {};
  ok('the rejected row keeps what it was doing', sk1.op, 'upsert');
  ok('the rejected row keeps the server reason', /23505/.test(String(sk1.error)), true);
  ok('the rejected row says when it was rejected', !!sk1.at, true);
  ok('the first rejection is still open for one automatic retry', Number(sk1.tries) || 0, 0);

  /* «حاول تاني»: الصف بيرجع للطابور والقايمة تتفضى */
  ok('retry returns how many rows went back', s1.stuckRetry('documents', 'd9'), 1);
  ok('retry clears the row from the fix list', s1.stuckList().length, 0);
  ok('retry puts the row back in the queue', s1.pending(), 1);

  /* صف واقف + رفعة ناجحة = فرصة تلقائية واحدة بعدها، وبعدها مابيعيدش لوحده */
  serve('items', '23502');
  var s2 = GM_SYNC.create({ storage: mem(), transport: GM_SYNC.postgrest(url, key, { token: 'device-token' }), companyId: 'co-1' });
  s2.stuckMark('items', 'i8', 'supabase 400 not-null violation', 0, { id: 'i8', name: 'x' });
  ok('a stuck row is listed', s2.stuckList().length, 1);
  await s2.push();
  ok('no automatic retry before any successful push', s2.pending(), 0);
  s2.enqueue([{ table: 'partners', id: 'p1', op: 'upsert', row: { id: 'p1', name: 'x' } }]);
  await s2.push();
  ok('the successful push does not carry the stuck row yet', s2.pending(), 0);
  ok('the stuck row is still listed', s2.stuckList().length, 1);
  await s2.push();
  ok('the next push carries the stuck row once', s2.pending(), 0);
  ok('the row is marked as retried once', Number((s2.stuckList()[0] || {}).tries), 1);
  await s2.push();
  ok('a row that keeps failing is not retried forever', s2.pending(), 0);

  /* نفس الصف لو المشكلة اتصلحت: الرفعة التلقائية بتنجح وبيتشال من القايمة */
  serve(null, null);
  var s3 = GM_SYNC.create({ storage: mem(), transport: GM_SYNC.postgrest(url, key, { token: 'device-token' }), companyId: 'co-1' });
  s3.stuckMark('items', 'i9', 'supabase 400 invalid input', 0, { id: 'i9', name: 'x' });
  s3.enqueue([{ table: 'partners', id: 'p1', op: 'upsert', row: { id: 'p1', name: 'x' } }]);
  await s3.push();
  await s3.push();
  ok('a stuck row that goes through leaves the fix list', s3.stuckList().length, 0);
  ok('and the queue is empty again', s3.pending(), 0);

  /* الصف بيتعاد بأحدث نسخة من الدفتر، مش بنسخة وقت الرفض */
  var sentBodies = [];
  global.fetch = function (url, opt) {
    sentBodies.push(String((opt || {}).body || ''));
    return Promise.resolve({ ok: true, status: 201, text: function () { return Promise.resolve((opt && opt.method === 'POST') ? '' : '[]'); } });
  };
  var s4 = GM_SYNC.create({ storage: mem(), transport: GM_SYNC.postgrest(url, key, { token: 'device-token' }), companyId: 'co-1',
    rowOf: function (t, id) { return (t === 'items' && id === 'i5') ? { id: 'i5', name: 'الاسم الجديد' } : null; } });
  s4.stuckMark('items', 'i5', 'supabase 400 invalid input', 0, { id: 'i5', name: 'الاسم القديم' });
  s4.enqueue([{ table: 'partners', id: 'p1', op: 'upsert', row: { id: 'p1', name: 'x' } }]);
  await s4.push();
  await s4.push();
  ok('the retry carries the current row, not the stale snapshot',
    sentBodies.some(function (b) { return b.indexOf('الاسم الجديد') >= 0 && b.indexOf('الاسم القديم') < 0; }), true);

  console.log('---');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
