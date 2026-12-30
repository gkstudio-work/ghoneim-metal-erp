/* السجل مايتملاش بسطور مالهاش معنى: أول مزامنة على جهاز جديد بتاخد بصمة السيرفر،
   والرفعة الكاملة اللي مالهاش تغيير مابتكتبش أي سطر في السجل. */
var GM_SYNC = require('../sync.js');
var pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name); } }

function mem() {
  var s = {};
  return { getItem: function (k) { return k in s ? s[k] : null; }, setItem: function (k, v) { s[k] = String(v); }, removeItem: function (k) { delete s[k]; } };
}

var DOC = { id: 'd1', kind: 'purchase', no: 'PO-00001', status: 'received', reversed: false, net_amt: 0, total_cost: 0, doc_date: '2026-01-02' };

function run(serverDocs, storage) {
  var auditPosts = [];
  global.fetch = function (url, opt) {
    var u = String(url);
    if ((!opt || !opt.method || opt.method === 'GET') && u.indexOf('/documents?') >= 0) {
      return Promise.resolve({ ok: true, status: 200, text: function () { return Promise.resolve(JSON.stringify(serverDocs)); }, headers: { get: function () { return ''; } } });
    }
    if (opt && opt.method === 'POST' && u.indexOf('/audit_log') >= 0) {
      auditPosts.push(JSON.parse(opt.body));
      return Promise.resolve({ ok: true, status: 201, text: function () { return Promise.resolve(''); }, headers: { get: function () { return ''; } } });
    }
    return Promise.resolve({ ok: true, status: 200, text: function () { return Promise.resolve('[]'); }, headers: { get: function () { return ''; } } });
  };
  var tr = GM_SYNC.postgrest('https://x.supabase.co', 'key', { token: 't', userId: 'u1', storage: storage, actor: 'أحمد' });
  return tr.push('co1', [{ table: 'documents', op: 'upsert', row: DOC }]).then(function () { return auditPosts; });
}

(async function () {
  var a = await run([DOC], mem());
  ok('جهاز جديد والسيرفر فيه نفس المستند: مفيش أي سطر في السجل', a.length === 0);

  var b = await run([Object.assign({}, DOC, { status: 'posted' })], mem());
  ok('المحتوى اتغير فعلًا: سطر واحد بس', b.length === 1 && b[0].length === 1);

  var st = mem();
  var c = await run([DOC], st);
  var d = await run([DOC], st);
  ok('تاني مزامنة على نفس الجهاز: مفيش سطر جديد', c.length === 0 && d.length === 0);

  console.log('---');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
