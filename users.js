/* المستخدمون: تعديل سجل جوه نفس المصفوفة اللي الشاشة شغالة عليها.
   الغلطة اللي كانت بتضيّع التعديل بصمت: الشاشة كانت بتقرا القايمة من localStorage تاني
   وقت الحفظ، فالتعديل بيتكتب على مصفوفة واللي بيتحفظ مصفوفة تانية. هنا مفيش قراءة خالص. */
var USERS = (function () {
  function findById(list, id) {
    if (!(list instanceof Array) || !id) return null;
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].id === id) return list[i];
    return null;
  }
  function phoneTaken(list, uid, phone) {
    if (!phone || !(list instanceof Array)) return false;
    for (var i = 0; i < list.length; i++) {
      var u = list[i];
      if (!u || u.id === uid) continue;
      if (String(u.phone || '') === String(phone)) return true;
    }
    return false;
  }
  /* بيعدّل السجل جوه نفس المصفوفة اللي جت. بيرجع {list, rec, created} أو {error} */
  function applyEdit(list, uid, fields, newId) {
    if (!(list instanceof Array)) return { error: 'قايمة المستخدمين مش موجودة' };
    var f = fields || {};
    var nm = String(f.name == null ? '' : f.name).trim();
    if (!nm) return { error: 'الاسم مطلوب' };
    var ph = String(f.phone == null ? '' : f.phone).trim();
    if (phoneTaken(list, uid, ph)) return { error: 'الرقم ده مستخدم بالفعل' };
    var rec = findById(list, uid), created = false;
    if (!rec) {
      rec = { id: newId || ('u' + Date.now()), name: nm, phone: ph, pin: String(f.pin || '') || '0000', owner: false, co: {} };
      list.push(rec); created = true;
    }
    rec.name = nm;
    rec.phone = ph;
    if (f.pin) rec.pin = String(f.pin);
    if (!rec.co || typeof rec.co !== 'object') rec.co = {};
    var co = f.co || {};
    Object.keys(co).forEach(function (cid) {
      if (co[cid]) rec.co[cid] = co[cid]; else delete rec.co[cid];
    });
    return { list: list, rec: rec, created: created };
  }
  return { findById: findById, phoneTaken: phoneTaken, applyEdit: applyEdit };
})();
if (typeof module !== 'undefined') module.exports = USERS;
