/* GHONEIM METAL — وحدة النسخ الاحتياطي والاسترجاع (no DOM، من غير أي مكتبات).
   كل دالة بتاخد الدفتر (أو ملف نسخة) وبترجّع نتيجة: {ok: ...} أو {error: ...}.
   الدفتر اللي بيدخل مابيتلمسش خالص: التصدير بيقرا بس، والاسترجاع بيرجّع دفتر جديد.

   الفكرة:
     - النسخة ملف JSON واحد فيه: علامة البرنامج، إصدار النسخة، التاريخ، المقاس،
       عدد كل حاجة، بصمة sha256، والدفتر كامل جوه payload.
     - البصمة بتتحسب من صيغة مرتبة (canonical) للبيانات، فمابتتأثرش بترتيب المفاتيح،
       وأي تغيير في رقم أو مستند بيغيّرها.
     - الاسترجاع مابيستبدلش الدفتر غير بعد التحقق الكامل: العلامة، الإصدار، الشكل،
       عدد المستندات، والبصمة. أي ملف تالف بيترفض برسالة عربي واضحة.
     - قبل ما يستبدل، بيرجّع نسخة كاملة من الدفتر القديم (rollback) عشان يقدر يرجع. */
var BACKUP = (function () {
  var GMlib = (typeof module !== 'undefined' && module.exports) ? require('./logic.js')
    : (typeof GM !== 'undefined' ? GM : null);

  var FORMAT = 'GM_BACKUP';
  var FORMAT_VERSION = 1;
  var SUPPORTED_VERSIONS = [1];
  var HASH_ALGO = 'sha256';
  var APP = 'GHONEIM METAL';

  /* الأقسام اللي أي دفتر لازم يكون فيها */
  var REQUIRED_ARRAYS = ['docs', 'items', 'partners', 'accounts', 'moves'];
  var SECTION_AR = {
    docs: 'المستندات', items: 'الأصناف', partners: 'الطرفين', accounts: 'الحسابات',
    moves: 'حركات المخزون', cheques: 'الشيكات', audit: 'سجل التدقيق', users: 'المستخدمين',
    stages: 'مراحل التشغيل', assets: 'الأصول', whs: 'المخازن', seq: 'عدادات الترقيم'
  };
  var COUNT_KEYS = ['docs', 'items', 'partners', 'accounts', 'moves', 'cheques', 'audit', 'users', 'stages', 'assets', 'whs'];

  var TOTALS_META = [
    { key: 'sales', label: 'المبيعات', money: true },
    { key: 'purchases', label: 'المشتريات', money: true },
    { key: 'expenses', label: 'المصروفات', money: true },
    { key: 'collections', label: 'التحصيلات', money: true },
    { key: 'payments', label: 'الدفعات للموردين', money: true },
    { key: 'returns', label: 'المرتجعات', money: true },
    { key: 'cash', label: 'الخزائن والبنوك', money: true },
    { key: 'ar', label: 'مستحق على العملاء', money: true },
    { key: 'ap', label: 'مستحق للموردين', money: true },
    { key: 'stock', label: 'قيمة المخزون', money: true },
    { key: 'reversed', label: 'مستندات معكوسة', money: false }
  ];

  /* ---------- أدوات ---------- */
  function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
  function num(n) { var v = Number(n); return isFinite(v) ? v : 0; }
  function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
  function nowISO() { return new Date().toISOString(); }
  function isObj(v) { return v !== null && typeof v === 'object' && !(v instanceof Array); }
  function isArr(v) { return v instanceof Array; }
  function arr(v) { return v instanceof Array ? v : []; }
  function money(n) { return GMlib ? GMlib.money(n) : (r2(n) + ' ج.م'); }
  function fmt(n) { return GMlib ? GMlib.fmt(n) : String(r2(n)); }

  /* ---------- sha256 (تنفيذ نقي، من غير أي مكتبة) ---------- */
  var K256 = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];
  function rotr(x, n) { return ((x >>> n) | (x << (32 - n))) >>> 0; }

  /* نص → بايتات UTF-8 (عربي وأي يونيكود) */
  function utf8Bytes(str) {
    var s = String(str == null ? '' : str), out = [], i, c, c2, cp;
    for (i = 0; i < s.length; i++) {
      c = s.charCodeAt(i);
      if (c < 0x80) { out.push(c); continue; }
      if (c < 0x800) { out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f)); continue; }
      if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
        c2 = s.charCodeAt(i + 1);
        if (c2 >= 0xdc00 && c2 <= 0xdfff) {
          cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
          out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
          i++;
          continue;
        }
      }
      out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
    return out;
  }
  function byteLen(str) { return utf8Bytes(str).length; }

  function sha256Hex(str) {
    var bytes = utf8Bytes(str);
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var l = bytes.length, i, j;
    var blocks = Math.ceil((l + 9) / 64);
    var m = [], w = [];
    for (i = 0; i < blocks * 64; i++) m.push(0);
    for (i = 0; i < l; i++) m[i] = bytes[i];
    m[l] = 0x80;
    var bits = l * 8;
    var hi = Math.floor(bits / 4294967296);
    var lo = bits % 4294967296;
    m[m.length - 8] = (hi >>> 24) & 255;
    m[m.length - 7] = (hi >>> 16) & 255;
    m[m.length - 6] = (hi >>> 8) & 255;
    m[m.length - 5] = hi & 255;
    m[m.length - 4] = (lo >>> 24) & 255;
    m[m.length - 3] = (lo >>> 16) & 255;
    m[m.length - 2] = (lo >>> 8) & 255;
    m[m.length - 1] = lo & 255;

    for (var off = 0; off < m.length; off += 64) {
      w = [];
      for (i = 0; i < 16; i++) {
        w[i] = (((m[off + i * 4] << 24) | (m[off + i * 4 + 1] << 16) | (m[off + i * 4 + 2] << 8) | m[off + i * 4 + 3]) >>> 0);
      }
      for (i = 16; i < 64; i++) {
        var x = w[i - 15], y = w[i - 2];
        var s0 = (rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3)) >>> 0;
        var s1 = (rotr(y, 17) ^ rotr(y, 19) ^ (y >>> 10)) >>> 0;
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (i = 0; i < 64; i++) {
        var S1 = (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) >>> 0;
        var ch = ((e & f) ^ (~e & g)) >>> 0;
        var t1 = (h + S1 + ch + K256[i] + w[i]) >>> 0;
        var S0 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) >>> 0;
        var maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
        var t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    var hex = '';
    for (i = 0; i < 8; i++) hex += ('00000000' + H[i].toString(16)).slice(-8);
    return hex;
  }

  /* ---------- JSON مرتب: نفس البيانات = نفس النص = نفس البصمة ---------- */
  function canonical(v) {
    if (v === null || v === undefined) return 'null';
    var t = typeof v;
    if (t === 'number') return isFinite(v) ? String(v) : 'null';
    if (t === 'boolean') return v ? 'true' : 'false';
    if (t === 'string') return JSON.stringify(v);
    if (isArr(v)) {
      return '[' + v.map(function (x) { return canonical(x); }).join(',') + ']';
    }
    if (t === 'object') {
      var keys = Object.keys(v).filter(function (k) {
        var x = v[k];
        return x !== undefined && typeof x !== 'function';
      }).sort();
      return '{' + keys.map(function (k) { return JSON.stringify(k) + ':' + canonical(v[k]); }).join(',') + '}';
    }
    return 'null';
  }

  /* ---------- عدّ ---------- */
  function countsOf(book) {
    var c = {};
    COUNT_KEYS.forEach(function (k) { c[k] = isArr(book && book[k]) ? book[k].length : 0; });
    c.seq = isObj(book && book.seq) ? Object.keys(book.seq).length : 0;
    return c;
  }
  function totalsOf(book) {
    var t = { sales: 0, purchases: 0, expenses: 0, collections: 0, payments: 0, returns: 0, cash: 0, ar: 0, ap: 0, stock: 0, reversed: 0 };
    arr(book && book.docs).forEach(function (d) {
      if (!isObj(d)) return;
      if (d.reversed) { t.reversed++; return; }
      var v = 0;
      try { v = GMlib ? num(GMlib.docTotal(d)) : 0; } catch (e) { v = 0; }   /* مستند خربان ميقفش التقرير */
      if (d.kind === 'invoice') t.sales += v;
      else if (d.kind === 'grn') t.purchases += v;
      else if (d.kind === 'expense') t.expenses += v;
      else if (d.kind === 'receipt') t.collections += v;
      else if (d.kind === 'payment') t.payments += v;
      else if (d.kind === 'ret') t.returns += v;
    });
    if (GMlib) {
      try {
        arr(book && book.accounts).forEach(function (a) {
          if (a && a.id) t.cash += num(GMlib.accountBalance(book, a.id));
        });
      } catch (e) { t.cash = 0; }
      try {
        arr(book && book.partners).forEach(function (p) {
          if (!p || !p.id) return;
          var b = num(GMlib.partnerBalance(book, p.id));
          if (b > 0) t.ar += b; else t.ap += -b;
        });
      } catch (e) { t.ar = 0; t.ap = 0; }
      try { t.stock = num(GMlib.stockValue(book)); } catch (e) { t.stock = 0; }
    }
    Object.keys(t).forEach(function (k) { t[k] = r2(t[k]); });
    return t;
  }

  /* ---------- فحص الشكل ---------- */
  function shapeIssues(payload) {
    var problems = [], warnings = [];
    if (!isObj(payload)) return { problems: ['النسخة ملهاش دفتر جواها (payload ناقص)'], warnings: warnings };
    if (!isObj(payload.meta)) problems.push('النسخة ناقصة بيانات الشركة (meta)');
    REQUIRED_ARRAYS.forEach(function (k) {
      if (!isArr(payload[k])) problems.push('النسخة ناقصة قسم ' + (SECTION_AR[k] || k) + ' (' + k + ')');
    });
    if (problems.length) return { problems: problems, warnings: warnings };

    var seen = {};
    arr(payload.docs).forEach(function (d, i) {
      var at = 'المستند رقم ' + (i + 1);
      if (!isObj(d)) { problems.push(at + ' مش مستند صالح'); return; }
      if (!d.id || typeof d.id !== 'string') problems.push(at + ' مالوش معرّف (id)');
      else if (seen[d.id]) problems.push('فيه أكتر من مستند بنفس المعرّف (' + d.id + ')');
      else seen[d.id] = true;
      if (!d.kind || typeof d.kind !== 'string') problems.push(at + (d.no ? ' (' + d.no + ')' : '') + ' مالوش نوع (kind)');
      if (d.lines != null && !isArr(d.lines)) problems.push(at + (d.no ? ' (' + d.no + ')' : '') + ' بنوده مش قائمة');
    });
    [['items', 'الصنف'], ['partners', 'الطرف'], ['accounts', 'الحساب']].forEach(function (pair) {
      var key = pair[0], label = pair[1], ids = {};
      arr(payload[key]).forEach(function (x, i) {
        if (!isObj(x) || !x.id) { problems.push(label + ' رقم ' + (i + 1) + ' مالوش معرّف'); return; }
        if (ids[x.id]) warnings.push(label + ' مكرر بنفس المعرّف (' + x.id + ')');
        ids[x.id] = true;
      });
    });
    return { problems: problems, warnings: warnings };
  }

  function isSupportedVersion(v) {
    return SUPPORTED_VERSIONS.indexOf(Number(v)) >= 0;
  }

  /* البصمة بتتحسب على الحاجات اللي بتعرّف النسخة + الدفتر نفسه */
  function hashOf(env) {
    return sha256Hex(canonical({
      format: FORMAT,
      formatVersion: Number(env.formatVersion),
      hashAlgo: HASH_ALGO,
      createdAt: String(env.createdAt || ''),
      size: Number(env.size) || 0,
      payload: env.payload
    }));
  }

  /* ---------- قراءة أي مدخل: نص JSON أو كائن ---------- */
  function parseJson(text) {
    var s = String(text == null ? '' : text);
    if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
    s = s.trim();
    if (!s) return { error: 'الملف فاضي — مفيش أي بيانات جواه' };
    try { return { value: JSON.parse(s) }; }
    catch (e) { return { error: 'الملف مش JSON صالح — ممكن يكون اتقطع أو اتعدّل، أو مش ملف نسخة' }; }
  }
  function readInput(input) {
    if (typeof input === 'string') {
      var p = parseJson(input);
      if (p.error) return { error: p.error, size: byteLen(input) };
      return { value: p.value, size: byteLen(input) };
    }
    if (!isObj(input)) return { error: 'مفيش ملف نسخة يتقرا' };
    return { value: input, size: byteLen(JSON.stringify(input)) };
  }
  function shortHash(h) { return h ? String(h).slice(0, 12) : ''; }

  /* ---------- 1) التصدير ---------- */
  function exportBook(book, opts) {
    var o = opts || {};
    if (!isObj(book)) return { error: 'الدفتر غير صالح — مفيش دفتر يتصدّر' };
    var shape = shapeIssues(book);
    if (shape.problems.length) return { error: 'الدفتر غير صالح — ' + shape.problems[0] };

    var payload = clone(book);
    var env = {
      format: FORMAT,
      formatVersion: FORMAT_VERSION,
      hashAlgo: HASH_ALGO,
      createdAt: o.createdAt || nowISO(),
      label: String(o.label || 'نسخة يدوية').trim(),
      by: String(o.by || '').trim(),
      note: String(o.note || '').trim(),
      app: APP,
      /* الشركة اللي النسخة بتخصها — عشان الملف يعرّف نفسه لو اتفتح لوحده بعد سنين */
      company: (o.company && typeof o.company === 'object')
        ? { id: String(o.company.id || ''), name: String(o.company.name || ''), kind: String(o.company.kind || '') }
        : { id: '', name: String((payload.meta || {}).company || ''), kind: '' },
      appVersion: num(payload.v) || 1,
      size: byteLen(canonical(payload)),
      counts: countsOf(payload),
      hash: '',
      payload: payload
    };
    env.hash = hashOf(env);
    /* بصمة المحتوى بس: من غير وقت التصدير ولا الاسم. «نفس الدفتر = نفس البصمة» */
    env.payloadHash = shortHash(sha256Hex(canonical({ size: env.size, payload: payload })));
    return {
      ok: env,
      json: JSON.stringify(env, null, 2),
      hash: env.hash,
      payloadHash: env.payloadHash,
      hashShort: shortHash(env.hash),
      size: env.size,
      fileBytes: byteLen(JSON.stringify(env, null, 2)),
      counts: env.counts,
      createdAt: env.createdAt
    };
  }

  /* ---------- 2) تقرير «نسخة سليمة؟» — بيشتغل على أي ملف ومابيرميش غلط ---------- */
  function inspectBackup(input) {
    try { return inspectInner(input); }
    catch (e) {
      return { ok: {
        valid: false, isBackup: false, formatVersion: null, createdAt: '', label: '',
        company: '', startDate: '', hash: '', hashShort: '', size: 0,
        storedCounts: null, counts: null, docCount: 0, totals: null,
        problems: ['الملف مش سليم — فيه بيانات مش قابلة للقراءة'], warnings: [],
        checkedAt: nowISO()
      } };
    }
  }
  function inspectInner(input) {
    var problems = [], warnings = [];
    var rd = readInput(input);
    var report = {
      valid: false, isBackup: false, formatVersion: null, createdAt: '', label: '',
      company: '', startDate: '', hash: '', hashShort: '', size: rd.size || 0,
      storedCounts: null, counts: null, docCount: 0, totals: null,
      problems: problems, warnings: warnings, checkedAt: nowISO()
    };
    if (rd.error) { problems.push(rd.error); return { ok: report }; }

    var v = rd.value;
    if (!isObj(v)) { problems.push('الملف مش نسخة — لازم يكون كائن JSON فيه بيانات النسخة'); return { ok: report }; }
    /* نسخة قديمة: دفتر خام (v:1) من غير غلاف ولا بصمة — بنقبلها بالشكل والعدد */
    if (!v.format && isArr(v.docs) && isArr(v.items) && isArr(v.partners)) {
      report.isBackup = true;
      report.legacy = true;
      report.formatVersion = 1;
      report.label = 'نسخة قديمة';
      report.createdAt = String(v.at || v.exportedAt || v.date || '');
      report.counts = countsOf(v);
      report.totals = totalsOf(v);
      report.docCount = (v.docs || []).length;
      if (!(v.docs || []).length && !(v.items || []).length && !(v.partners || []).length) {
        problems.push('النسخة القديمة دي فاضية — مفيش فيها مستندات ولا أصناف ولا عملاء');
      }
      report.valid = problems.length === 0;
      return { ok: report };
    }
    if (v.format !== FORMAT) {
      problems.push('الملف مش نسخة من برنامج ' + APP + ' (العلامة ' + FORMAT + ' مش موجودة)');
      return { ok: report };
    }
    report.isBackup = true;
    report.formatVersion = v.formatVersion == null ? null : Number(v.formatVersion);
    report.createdAt = String(v.createdAt || '');
    report.label = String(v.label || '');
    report.hash = String(v.hash || '');
    report.hashShort = shortHash(report.hash);
    report.storedCounts = isObj(v.counts) ? v.counts : null;
    if (isObj(v.company)) report.company = String(v.company.name || '');

    if (!report.formatVersion) problems.push('النسخة مالهاش إصدار (formatVersion)');
    else if (!isSupportedVersion(report.formatVersion)) {
      problems.push('النسخة بإصدار ' + report.formatVersion + ' — البرنامج بيفهم إصدار ' + FORMAT_VERSION + ' بس');
    }
    if (!report.createdAt) problems.push('النسخة مالهاش تاريخ (createdAt)');
    else if (isNaN(Date.parse(report.createdAt))) problems.push('تاريخ النسخة مش صالح (' + report.createdAt + ')');
    if (v.hashAlgo && v.hashAlgo !== HASH_ALGO) problems.push('نوع البصمة مش معروف (' + v.hashAlgo + ')');
    if (!/^[0-9a-f]{64}$/i.test(report.hash)) problems.push('النسخة مالهاش بصمة صالحة (sha256)');

    var shape = shapeIssues(v.payload);
    shape.problems.forEach(function (p) { problems.push(p); });
    shape.warnings.forEach(function (w) { warnings.push(w); });

    if (isObj(v.payload)) {
      report.counts = countsOf(v.payload);
      report.docCount = report.counts.docs;
      report.totals = totalsOf(v.payload);
      report.company = (v.payload.meta && v.payload.meta.company) || '';
      report.startDate = (v.payload.meta && v.payload.meta.startDate) || '';
      if (report.storedCounts) {
        COUNT_KEYS.forEach(function (k) {
          if (report.storedCounts[k] != null && Number(report.storedCounts[k]) !== report.counts[k]) {
            problems.push('عدد ' + (SECTION_AR[k] || k) + ' في النسخة ' + report.storedCounts[k] + ' والمقصود ' + report.counts[k]);
          }
        });
      }
      if (/^[0-9a-f]{64}$/i.test(report.hash)) {
        var re = hashOf(v);
        if (re.toLowerCase() !== report.hash.toLowerCase()) problems.push('البصمة مش مطابقة — الملف اتغيّر أو تلف بعد التصدير');
      }
      var sizeNow = byteLen(canonical(v.payload));
      if (v.size != null && Number(v.size) !== sizeNow) {
        problems.push('مقاس البيانات المسجل في النسخة (' + v.size + ' بايت) مش مطابق للموجود (' + sizeNow + ' بايت)');
      }
    }
    report.valid = problems.length === 0;
    return { ok: report };
  }

  /* ---------- 3) التحقق قبل الاسترجاع: بيرفض بأول سبب واضح ---------- */
  function validateBackup(input, opts) {
    var o = opts || {};
    var rep = inspectBackup(input).ok;
    if (!rep.isBackup && !rep.problems.length) return { error: 'الملف مش نسخة من البرنامج' };
    if (rep.problems.length) return { error: rep.problems[0], problems: rep.problems.slice() };

    var v = typeof input === 'string' ? parseJson(input).value : input;
    if (rep.legacy) {
      var raw = clone(v);
      return { ok: {
        envelope: { format: 'legacy-raw', payload: raw }, payload: raw,
        counts: countsOf(raw), totals: totalsOf(raw), hash: '', hashShort: '',
        createdAt: String(v.at || v.exportedAt || v.date || ''), formatVersion: 1,
        size: 0, label: 'نسخة قديمة', legacy: true,
        warnings: ['نسخة قديمة من غير بصمة — اتراجعت بالشكل والعدد بس'], checkedAt: rep.checkedAt
      } };
    }
    var counts = countsOf(v.payload);
    if (o.expectDocs != null && Number(o.expectDocs) !== counts.docs) {
      return { error: 'عدد المستندات في النسخة ' + counts.docs + ' مش زي المتوقع (' + o.expectDocs + ')' };
    }
    return {
      ok: {
        envelope: v,
        payload: clone(v.payload),
        counts: counts,
        totals: totalsOf(v.payload),
        hash: String(v.hash),
        hashShort: shortHash(v.hash),
        createdAt: String(v.createdAt),
        formatVersion: Number(v.formatVersion),
        size: Number(v.size) || 0,
        label: String(v.label || ''),
        warnings: rep.warnings.slice(),
        checkedAt: rep.checkedAt
      }
    };
  }

  /* ---------- 4) الاسترجاع الآمن ---------- */
  function isBookish(b) {
    return isObj(b) && isArr(b.docs) && isArr(b.items) && isArr(b.partners);
  }
  function restoreBook(current, input, opts) {
    var o = opts || {};
    var v = validateBackup(input);
    if (v.error) return { error: 'النسخة مرفوضة — ' + v.error, problems: v.problems || [] };

    var next = clone(v.ok.payload);
    if (o.log !== false && GMlib) {
      GMlib.log(next, 'استرجاع نسخة', v.ok.hashShort + ' — ' + v.ok.counts.docs + ' مستند' +
        (v.ok.createdAt ? ' — نسخة ' + String(v.ok.createdAt).slice(0, 16).replace('T', ' ') : '') +
        (o.note ? ' — ' + o.note : ''));
    }

    var previous = null, rollback = null;
    if (isBookish(current)) {
      previous = clone(current);
      var ex = exportBook(previous, { label: 'نسخة الرجوع (rollback)', createdAt: nowISO(), by: o.by || '' });
      if (ex.ok) {
        rollback = { book: previous, json: ex.json, hash: ex.hash, hashShort: ex.hashShort, counts: ex.counts, createdAt: ex.createdAt, size: ex.size };
      } else {
        rollback = { book: previous, json: '', hash: '', hashShort: '', counts: countsOf(previous), createdAt: '', size: 0 };
      }
    }
    return {
      ok: next,
      book: next,
      restored: {
        at: nowISO(),
        hash: v.ok.hash,
        hashShort: v.ok.hashShort,
        createdAt: v.ok.createdAt,
        formatVersion: v.ok.formatVersion,
        counts: v.ok.counts,
        label: v.ok.label
      },
      previous: previous,
      rollback: rollback,
      warnings: v.ok.warnings
    };
  }

  /* ---------- 5) مقارنة نسختين ---------- */
  function sideOf(input) {
    if (typeof input === 'string') {
      var p = parseJson(input);
      if (p.error) return { error: p.error };
      input = p.value;
    }
    if (!isObj(input)) return { error: 'مفيش بيانات نقارنها' };
    if (input.format === FORMAT) {
      var v = validateBackup(input);
      if (v.error) return { error: v.error };
      return {
        payload: v.ok.payload, hash: v.ok.hash, createdAt: v.ok.createdAt,
        label: v.ok.label || 'نسخة', counts: v.ok.counts
      };
    }
    if (isBookish(input)) {
      return {
        payload: input, hash: sha256Hex(canonical(input)), createdAt: '',
        label: 'الدفتر الحالي', counts: countsOf(input)
      };
    }
    return { error: 'المدخل مش نسخة ولا دفتر' };
  }

  function compareBackups(a, b) {
    var A = sideOf(a), B = sideOf(b);
    if (A.error) return { error: 'النسخة الأولى: ' + A.error };
    if (B.error) return { error: 'النسخة التانية: ' + B.error };

    var ta = totalsOf(A.payload), tb = totalsOf(B.payload);
    var counts = [], totals = [], accounts = [], partners = [], anyDiff = false;

    COUNT_KEYS.forEach(function (k) {
      var before = Number(A.counts[k]) || 0, after = Number(B.counts[k]) || 0;
      if (before !== after) anyDiff = true;
      counts.push({ key: k, label: SECTION_AR[k] || k, before: before, after: after, delta: after - before });
    });
    TOTALS_META.forEach(function (m) {
      var before = r2(ta[m.key]), after = r2(tb[m.key]);
      if (Math.abs(after - before) > 0.005) anyDiff = true;
      totals.push({ key: m.key, label: m.label, money: m.money, before: before, after: after, delta: r2(after - before) });
    });

    var accIds = {}, accOrder = [];
    arr(A.payload.accounts).concat(arr(B.payload.accounts)).forEach(function (x) {
      if (x && x.id && !accIds[x.id]) { accIds[x.id] = x; accOrder.push(x.id); }
    });
    accOrder.forEach(function (id) {
      var before = GMlib ? r2(GMlib.accountBalance(A.payload, id)) : 0;
      var after = GMlib ? r2(GMlib.accountBalance(B.payload, id)) : 0;
      var acc = accIds[id] || {};
      if (Math.abs(after - before) > 0.005) anyDiff = true;
      accounts.push({ id: id, name: acc.name || id, kind: acc.kind || '', before: before, after: after, delta: r2(after - before) });
    });

    var pIds = {}, pOrder = [];
    arr(A.payload.partners).concat(arr(B.payload.partners)).forEach(function (x) {
      if (x && x.id && !pIds[x.id]) { pIds[x.id] = x; pOrder.push(x.id); }
    });
    pOrder.forEach(function (id) {
      var before = GMlib ? r2(GMlib.partnerBalance(A.payload, id)) : 0;
      var after = GMlib ? r2(GMlib.partnerBalance(B.payload, id)) : 0;
      var p = pIds[id] || {};
      if (Math.abs(after - before) > 0.005) anyDiff = true;
      partners.push({ id: id, name: p.name || id, kind: p.kind || '', before: before, after: after, delta: r2(after - before) });
    });

    var lines = [];
    counts.forEach(function (r) {
      if (!r.delta) return;
      lines.push(r.label + ': ' + fmt(r.before) + ' → ' + fmt(r.after) + ' (' + (r.delta > 0 ? '+' : '') + fmt(r.delta) + ')');
    });
    totals.forEach(function (r) {
      if (!r.delta) return;
      var f = r.money ? money : fmt;
      lines.push(r.label + ': ' + f(r.before) + ' → ' + f(r.after) + ' (' + (r.delta > 0 ? '+' : '') + f(r.delta) + ')');
    });
    accounts.forEach(function (r) {
      if (!r.delta) return;
      lines.push('رصيد ' + r.name + ': ' + money(r.before) + ' → ' + money(r.after) + ' (' + (r.delta > 0 ? '+' : '') + money(r.delta) + ')');
    });
    partners.forEach(function (r) {
      if (!r.delta) return;
      lines.push('حساب ' + r.name + ': ' + money(r.before) + ' → ' + money(r.after) + ' (' + (r.delta > 0 ? '+' : '') + money(r.delta) + ')');
    });
    if (!lines.length) lines.push('مفيش أي فرق — النسختين نفس المحتوى');

    return {
      ok: {
        same: !anyDiff,
        a: { label: A.label, createdAt: A.createdAt, hash: A.hash, hashShort: shortHash(A.hash), counts: A.counts, totals: ta },
        b: { label: B.label, createdAt: B.createdAt, hash: B.hash, hashShort: shortHash(B.hash), counts: B.counts, totals: tb },
        counts: counts, totals: totals, accounts: accounts, partners: partners,
        changed: lines, text: lines.join('\n')
      }
    };
  }

  /* ---------- 6) ملخص النسخة (أو الدفتر) ---------- */
  function stamp(iso) {
    var s = String(iso || '');
    return s.length >= 16 ? s.slice(0, 10) + ' ' + s.slice(11, 16) : s;
  }
  function kb(n) { return (Math.round((Number(n) || 0) / 102.4) / 10) + ' كيلوبايت'; }

  function backupSummary(input) {
    var rep = inspectBackup(input).ok;
    var payload = null;
    if (typeof input === 'string') {
      var p = parseJson(input);
      if (!p.error) payload = isObj(p.value) && isObj(p.value.payload) ? p.value.payload : (isBookish(p.value) ? p.value : null);
    } else if (isObj(input)) {
      payload = isObj(input.payload) ? input.payload : (isBookish(input) ? input : null);
    }
    /* دفتر من غير ملف نسخة: بنفحص شكله هو، مش علامة النسخة */
    var plainBook = !rep.isBackup && isBookish(payload);
    var plainShape = plainBook ? shapeIssues(payload) : null;
    var problems = plainBook ? plainShape.problems : rep.problems;
    var warnings = plainBook ? plainShape.warnings : rep.warnings;
    var valid = plainBook ? plainShape.problems.length === 0 : rep.valid;
    var t = payload ? totalsOf(payload) : null;
    var counts = payload ? countsOf(payload) : null;
    var company = (payload && payload.meta && payload.meta.company) || '';
    var startDate = (payload && payload.meta && payload.meta.startDate) || '';
    var lines = [];
    if (rep.isBackup) {
      lines.push((rep.legacy ? 'نسخة قديمة — ' : 'نسخة ') + (company || APP) + ' — ' + stamp(rep.createdAt));
      lines.push('إصدار النسخة ' + rep.formatVersion + ' — البصمة ' + (rep.hashShort || 'من غير بصمة'));
      if (rep.label) lines.push('الوصف: ' + rep.label);
    } else if (payload) {
      lines.push('الدفتر الحالي — ' + (company || APP));
    }
    if (counts) {
      lines.push('المستندات: ' + fmt(counts.docs) + ' — الأصناف: ' + fmt(counts.items) + ' — الطرفين: ' + fmt(counts.partners));
      if (counts.moves) lines.push('حركات المخزون: ' + fmt(counts.moves));
    }
    if (t) {
      lines.push('المبيعات: ' + money(t.sales) + ' — المشتريات: ' + money(t.purchases));
      lines.push('الخزائن والبنوك: ' + money(t.cash) + ' — مستحق على العملاء: ' + money(t.ar));
    }
    if (startDate) lines.push('بداية النظام: ' + startDate);
    if (rep.isBackup) lines.push('المقاس: ' + kb(rep.size));
    if (plainBook || rep.legacy) lines.push(valid ? 'الحالة: الدفتر سليم' : 'الحالة: فيها مشاكل — ' + (problems[0] || 'بيانات ناقصة'));
    else lines.push(valid ? 'الحالة: سليمة' : 'الحالة: فيها مشاكل — ' + (problems[0] || 'ملف غير معروف'));
    return {
      ok: {
        isBackup: rep.isBackup, legacy: !!rep.legacy, valid: valid, company: company, startDate: startDate,
        createdAt: rep.createdAt, label: rep.label, formatVersion: rep.formatVersion,
        hash: rep.hash, hashShort: rep.hashShort, size: rep.size,
        counts: counts, totals: t, docCount: counts ? counts.docs : 0,
        problems: problems, warnings: warnings, text: lines.join('\n')
      }
    };
  }

  return {
    FORMAT: FORMAT, FORMAT_VERSION: FORMAT_VERSION, SUPPORTED_VERSIONS: SUPPORTED_VERSIONS, HASH_ALGO: HASH_ALGO,
    exportBook: exportBook, inspectBackup: inspectBackup, validateBackup: validateBackup,
    restoreBook: restoreBook, compareBackups: compareBackups, backupSummary: backupSummary,
    countsOf: countsOf, totalsOf: totalsOf, hashOf: hashOf, sha256: sha256Hex,
    canonical: canonical, byteLen: byteLen, r2: r2
  };
})();
if (typeof module !== 'undefined') module.exports = BACKUP;
