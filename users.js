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
      rec = { id: newId || ('u' + Date.now()), name: nm, phone: ph, owner: false, co: {} };
      list.push(rec); created = true;
    }
    rec.name = nm;
    rec.phone = ph;
    if (f.pin) rec.pin = String(f.pin);   /* بيتشال بعد ما يتحول hash */
    if (!rec.co || typeof rec.co !== 'object') rec.co = {};
    var co = f.co || {};
    Object.keys(co).forEach(function (cid) {
      if (co[cid]) rec.co[cid] = co[cid]; else delete rec.co[cid];
    });
    return { list: list, rec: rec, created: created };
  }
  /* ---------- الرقم السري ----------
     بيتخزن hash (SHA-256 + salt) مش نص صريح. مفيش رجوع للنص الصريح:
     لو المتصفح ماعندهوش crypto.subtle (زي ملف مفتوح من file://) الرقم مابيتسجلش
     ولا بيتغير، والبرنامج بيطلب يتفتح من اللينك (https). */
  function newSalt() { return Math.random().toString(36).slice(2) + Date.now().toString(36); }
  function pinHash(pin, salt) {
    var str = String(salt) + '|' + String(pin);
    try {
      if (typeof crypto === 'undefined' || !crypto.subtle || !crypto.subtle.digest) return Promise.resolve('');
      var enc = new TextEncoder().encode(str);
      return crypto.subtle.digest('SHA-256', enc).then(function (h) {
        return Array.prototype.map.call(new Uint8Array(h), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
      }).catch(function () { return ''; });
    } catch (e) { return Promise.resolve(''); }
  }
  /* مفيش رجوع للنص الصريح: لو التشفير مش متاح، الرقم مابيتسجلش خالص.
     البرنامج لازم يتفتح من اللينك (https) أو localhost. */
  function cryptoOk() {
    try { return !!(typeof crypto !== 'undefined' && crypto.subtle && crypto.subtle.digest && typeof TextEncoder !== 'undefined'); }
    catch (e) { return false; }
  }
  var NO_CRYPTO_MSG = 'مش هينفع نحفظ رقم سري هنا: البرنامج مفتوح بطريقة مابتسمحش بالتشفير. افتح البرنامج من اللينك (https) عشان الأرقام تتسجل بأمان.';
  function setPin(rec, pin) {
    if (!rec) return Promise.resolve(false);
    if (!cryptoOk()) return Promise.resolve(false);
    var salt = newSalt();
    return pinHash(pin, salt).then(function (h) {
      if (!h) return false;
      rec.pinHash = h; rec.pinSalt = salt; delete rec.pin; return true;
    });
  }
  function checkPin(rec, pin) {
    if (!rec) return Promise.resolve(false);
    if (rec.pinHash && rec.pinSalt) return pinHash(pin, rec.pinSalt).then(function (h) { return !!h && h === rec.pinHash; });
    return Promise.resolve(String(rec.pin) === String(pin));
  }
  function needsHash(rec) { return !!(rec && rec.pin && !rec.pinHash); }
  return { findById: findById, phoneTaken: phoneTaken, applyEdit: applyEdit,
    setPin: setPin, checkPin: checkPin, needsHash: needsHash, pinHash: pinHash,
    cryptoOk: cryptoOk, NO_CRYPTO_MSG: NO_CRYPTO_MSG };
})();
if (typeof module !== 'undefined') module.exports = USERS;
