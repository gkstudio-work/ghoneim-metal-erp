/* النسخة الاحتياطية السحابية — منطق خالص (من غير DOM ولا شبكة).
   الفكرة: ملف النسخة الكامل (نفس صيغة backup.js) بيتقسم أجزاء، وكل جزء بيتخزن في
   صف جوه gm_slices بشريحة gm_backup وهوية 'YYYY-MM-DD#رقم الجزء'. كده مفيش حاجة
   جديدة في قاعدة البيانات، والمزامنة بتتجاهل الشريحة دي (مش جزء من الدفتر).
   القراءة بتجمع الأجزاء بالترتيب وبتتحقق إن العدد كامل قبل ما ترجّع أي حاجة. */
var CLOUDBK = (function () {
  var SLICE = 'gm_backup';
  var PART = 300000;          /* مقاس الجزء بالحرف — أصغر من حد الصف في السيرفر */
  var KEEP_DAYS = 30;         /* بنحتفظ بآخر ٣٠ يوم، والقديم بيتشال */
  var VERSION = 1;

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dayOf(iso) {
    var s = String(iso || '');
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    var d = new Date(iso || Date.now());
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function chunk(str, size) {
    var s = String(str == null ? '' : str), n = Number(size) > 0 ? Number(size) : PART, out = [];
    for (var i = 0; i < s.length; i += n) out.push(s.slice(i, i + n));
    return out.length ? out : [''];
  }
  function idOf(day, part) { return String(day) + '#' + String(part); }
  /* صفوف جاهزة للإدخال في gm_slices */
  function rowsFor(companyId, at, json, opts) {
    var o = opts || {};
    var size = Number(o.partSize) > 0 ? Number(o.partSize) : PART;
    var day = o.day || dayOf(at);
    var parts = chunk(json, size);
    var meta = o.meta || {};
    return parts.map(function (txt, i) {
      return {
        company_id: companyId, slice: SLICE, id: idOf(day, i + 1),
        data: { v: VERSION, at: String(at), day: day, part: i + 1, parts: parts.length,
          docs: Number(meta.docs) || 0, hashShort: String(meta.hashShort || ''), json: txt }
      };
    });
  }
  /* تجميع الأجزاء: بيرجع {ok:{json,at,day,docs,hashShort,parts}} أو {error} */
  function assemble(rows) {
    if (!rows || rows.__error) return { error: 'مش قادر أقرا النسخة من السحابة: ' + ((rows && rows.__error) || 'مفيش رد') };
    var list = (rows || []).filter(function (r) { return r && r.data && r.slice === SLICE; });
    if (!list.length) return { error: 'مفيش نسخة سحابية بالكود ده' };
    list.sort(function (a, b) { return Number(a.data.part) - Number(b.data.part); });
    var first = list[0].data, need = Number(first.parts) || 0;
    if (!need) return { error: 'النسخة السحابية مش مكتملة — ناقصها عدد الأجزاء' };
    if (list.length < need) return { error: 'النسخة السحابية ناقصة: ' + list.length + ' من ' + need + ' جزء' };
    var parts = list.slice(0, need);
    for (var i = 0; i < need; i++) {
      if (Number(parts[i].data.part) !== i + 1) return { error: 'النسخة السحابية ناقصة جزء رقم ' + (i + 1) };
    }
    return {
      ok: {
        json: parts.map(function (r) { return String(r.data.json || ''); }).join(''),
        at: String(first.at || ''), day: String(first.day || dayOf(first.at)),
        docs: Number(first.docs) || 0, hashShort: String(first.hashShort || ''),
        parts: need, bytes: parts.reduce(function (s, r) { return s + String(r.data.json || '').length; }, 0)
      }
    };
  }
  /* الأيام اللي ليها نسخة، الأحدث الأول */
  function days(rows) {
    var seen = {};
    (rows || []).forEach(function (r) {
      if (!r || !r.data || r.slice !== SLICE) return;
      var d = String(r.data.day || dayOf(r.data.at));
      if (!d) return;
      seen[d] = seen[d] || { day: d, at: String(r.data.at || ''), parts: Number(r.data.parts) || 0, docs: Number(r.data.docs) || 0, hashShort: String(r.data.hashShort || ''), have: 0 };
      seen[d].have++;
    });
    return Object.keys(seen).sort().reverse().map(function (k) {
      var x = seen[k]; x.complete = x.parts > 0 && x.have >= x.parts; return x;
    });
  }
  /* مسارات الحذف: نسخ اليوم قبل الكتابة (عشان الأجزاء القديمة ماتفضلش)، والأيام اللي عدّت ٣٠ يوم */
  function dayPattern(day) { return String(day) + '#%'; }
  function cutoffDay(now, keepDays) {
    var d = new Date(now || Date.now());
    d.setDate(d.getDate() - (Number(keepDays) > 0 ? Number(keepDays) : KEEP_DAYS));
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function label(at) {
    var s = String(at || '');
    return s.length >= 16 ? s.slice(0, 10) + ' ' + s.slice(11, 16) : s;
  }
  return { SLICE: SLICE, PART: PART, KEEP_DAYS: KEEP_DAYS, VERSION: VERSION,
    chunk: chunk, rowsFor: rowsFor, assemble: assemble, days: days, dayOf: dayOf, idOf: idOf,
    dayPattern: dayPattern, cutoffDay: cutoffDay, label: label };
})();
if (typeof module !== 'undefined') module.exports = CLOUDBK;
