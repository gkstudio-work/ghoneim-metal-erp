/* إصلاح خرائط الشاشات المحفوظة (db.rolesCfg / gm_roles).
   الدور كان بيتقفل من شاشات المستندات لأن الخريطة المحفوظة ناقصة مفاتيح: الشاشة
   اللي مش موجودة في الخريطة بتتقرا صفر. هنا بنضيف الشاشات اللي الدور مستحقها
   افتراضيًا بمستوى الدور نفسه — واللي اتحدد صراحةً مبيتلمسش. */
var ROLEFIX = (function () {
  function roleLevelsOf(c) {
    if (!c) return {};
    if (c.levels && typeof c.levels === 'object' && Object.keys(c.levels).length) return c.levels;
    if (c.screens === '*') return {};
    var m = {};
    (c.screens || []).forEach(function (h) { m[h] = c.readOnly ? 1 : 2; });
    return m;
  }
  /* المستوى الغالب للدور في الشاشات اللي اتحددت — عشان الشاشات الجديدة تاخد نفس مستواه */
  function typicalLevel(c) {
    var m = roleLevelsOf(c), counts = {}, best = 0, bestN = -1;
    Object.keys(m).forEach(function (h) {
      var v = Number(m[h]) || 0;
      if (v <= 0) return;
      counts[v] = (counts[v] || 0) + 1;
    });
    Object.keys(counts).forEach(function (v) {
      var n = counts[v];
      if (n > bestN || (n === bestN && Number(v) > best)) { bestN = n; best = Number(v); }
    });
    return best;
  }
  function reconcile(cfg, routes, defaults) {
    var changed = [];
    if (!cfg || typeof cfg !== 'object' || !(routes instanceof Array)) return changed;
    Object.keys(cfg).forEach(function (k) {
      var c = cfg[k];
      if (!c || typeof c !== 'object') return;
      var lv = typicalLevel(c);
      if (!lv) return;
      if (!c.levels || typeof c.levels !== 'object' || !Object.keys(c.levels).length) {
        var conv = roleLevelsOf(c);
        if (!Object.keys(conv).length) return;
        c.levels = conv;
        changed.push(k);
      }
      var dflt = (defaults && defaults[k] && defaults[k].levels) || {};
      routes.forEach(function (h) {
        if (Object.prototype.hasOwnProperty.call(c.levels, h)) return;
        var d = Number(dflt[h] || 0);
        if (d <= 0) return;                     /* الدور مش مستحق الشاشة دي افتراضيًا */
        c.levels[h] = Math.min(lv, d);          /* بمستواه هو، ومش أعلى من الافتراضي */
        changed.push(k + ':' + h);
      });
    });
    return changed;
  }
  return { reconcile: reconcile, typicalLevel: typicalLevel, roleLevelsOf: roleLevelsOf };
})();
if (typeof module !== 'undefined') module.exports = ROLEFIX;
