/* GHONEIM METAL — طبقة القرار بين مصفوفة الصلاحيات (roles.js) والواجهة.
   كل زرار وكل حقل في البرنامج بيسأل الملف ده وقت التشغيل، والملف بيسأل ROLES.can()
   في نفس اللحظة. يعني تغيير سطر واحد في مصفوفة roles.js بيغيّر البرنامج كله
   من غير ما يتلمس أي كود في الواجهة.
   مفيش أي دور مكتوب هنا بالصلاحيات — بس تحويل أدوار البرنامج (٧) للـ٣ أدوار الرسمية. */
var PERM = (function () {
  var ROLES_ = (typeof module !== 'undefined' && module.exports) ? require('./roles.js')
    : (typeof ROLES !== 'undefined' ? ROLES : null);

  /* أدوار البرنامج القديمة → الأدوار الرسمية.
     قاعدة الأمان: أي دور مش في الجدول بيتحوّل لأقل صلاحية ممكنة، مش لأقرب دور.
     «قراءة فقط» و«شريك» مش بيتحوّلوا لمحاسب — لأن المحاسب ممكن يكون بصلاحيات كاملة. */
  var MAP = {
    admin: 'admin',
    accountant: 'accountant',
    store: 'employee',
    sales: 'employee',
    dataentry: 'employee'
  };
  /* مستندات البرنامج (d.kind) → مفتاح المستند في المصفوفة */
  var KIND = {
    invoice: 'invoice', sale: 'salesOrder', quotation: 'salesOrder', purchase: 'purchaseOrder',
    grn: 'grn', delivery: 'delivery', ret: 'return', return: 'return', expense: 'expense',
    income: 'partnerShare', receipt: 'collection', payment: 'supplierPayment', cheque: 'cheque'
  };

  function canon(roleKey) {
    if (MAP[roleKey]) return MAP[roleKey];
    /* لو المصفوفة بقى فيها دور قراءة فقط رسمي، «قراءة فقط» و«شريك» يروحوا له.
       غير كده: أقل صلاحية (موظف) — مفيش ترقية تلقائية لأي دور تاني. */
    if (roleKey === 'viewer' || roleKey === 'partner') {
      if (ROLES_ && ROLES_.ROLE && ROLES_.ROLE.VIEWER) return ROLES_.ROLE.VIEWER;
      return 'employee';
    }
    return 'employee';
  }
  function can(roleKey, action, entity) {
    if (!ROLES_) return true;
    return ROLES_.can(canon(roleKey), action, entity);
  }
  function fieldVisible(roleKey, entity, field) {
    if (!ROLES_) return true;
    return ROLES_.isFieldVisible(canon(roleKey), entity, field);
  }
  function profitVisible(roleKey) { return fieldVisible(roleKey, 'invoice', 'profit'); }
  function entityOfKind(kind) { return KIND[kind] || null; }
  function canOnDoc(roleKey, action, kind) {
    var e = entityOfKind(kind);
    if (!e) return can(roleKey, action, 'invoice');   /* مستند مش في المصفوفة: نفس حكم الفاتورة */
    return can(roleKey, action, e);
  }
  function actionsOnDoc(roleKey, kind) {
    var e = entityOfKind(kind);
    return ROLES_ && e ? ROLES_.actionsFor(canon(roleKey), e) : ['view', 'add', 'edit', 'delete', 'approve'];
  }
  /* الشاشات اللي بتعرض أرباح أو تكاليف */
  var PROFIT_SCREENS = ['#/finance', '#/truecost', '#/ghoneimShare', '#/partnerCalc', '#/partnerAcc', '#/insights', '#/prodreports'];
  function screenAllowed(roleKey, hash) {
    if (PROFIT_SCREENS.indexOf(hash) < 0) return true;
    return profitVisible(roleKey);
  }

  return { canon: canon, can: can, fieldVisible: fieldVisible, profitVisible: profitVisible,
    entityOfKind: entityOfKind, canOnDoc: canOnDoc, actionsOnDoc: actionsOnDoc,
    screenAllowed: screenAllowed, PROFIT_SCREENS: PROFIT_SCREENS, ROLE_MAP: MAP, KIND: KIND };
})();
if (typeof module !== 'undefined') module.exports = PERM;
