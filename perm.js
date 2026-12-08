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
    store: 'store',
    sales: 'employee',
    dataentry: 'employee',
    employee: 'employee',
    viewer: 'viewer',
    partner: 'viewer'
  };
  /* مستندات البرنامج (d.kind) → مفتاح المستند في المصفوفة */
  var KIND = {
    invoice: 'invoice', sale: 'salesOrder', quotation: 'salesOrder', purchase: 'purchaseOrder',
    grn: 'grn', delivery: 'delivery', ret: 'return', return: 'return', expense: 'expense',
    income: 'partnerShare', receipt: 'collection', payment: 'supplierPayment', cheque: 'cheque',
    /* النداءات في البرنامج بتمرر أحيانًا اسم المستند نفسه مش الـkind — لازم الاتنين يتفهموا،
       وإلا إلغاء صلاحية التحصيل/الدفعة/الصنف/الطرف/الجرد كان بيقع على «حكم الفاتورة» ومابيعملش حاجة */
    collection: 'collection', supplierPayment: 'supplierPayment', item: 'item', partner: 'partner',
    stocktake: 'item', partnerShare: 'partnerShare', salesOrder: 'salesOrder', purchaseOrder: 'purchaseOrder',
    damage: 'damage', production: 'production', prodorder: 'production', transfer: 'transfer', cxout: 'transfer', cxin: 'transfer',
    asset: 'asset', salary: 'expense', opening: 'expense',
    /* تحويل بين الحسابات كان مش موجود في الخريطة → الزر «عكس» كان بيختفي عن الكل */
    acctransfer: 'collection'
  };
  /* أسماء المستندات (قيم المصفوفة) مقبولة زي الـkind بالظبط */
  var ENTITY_NAMES = {};
  Object.keys(KIND).forEach(function (k) { ENTITY_NAMES[KIND[k]] = KIND[k]; });

  /* أي دور مش في الجدول (أو مكتوب غلط) = قراءة بس. مفيش دور مجهول بياخد صلاحية كتابة. */
  function canon(roleKey) { return MAP[roleKey] || 'viewer'; }
  function isViewer(roleKey) { return canon(roleKey) === 'viewer'; }
  function loaded() { return !!ROLES_; }
  /* overrides = إلغاءات المستخدم بعينه: {entity: {action: false}} أو {'*': {action: false}}.
     غياب الإلغاء = الدور على أصله. */
  function canFor(roleKey, action, entity, overrides) {
    /* الصلاحيات مش محمّلة: قراءة بس. الكتابة تتقفل بدل ما تتفتح بصمت. */
    if (!ROLES_) return action === 'view';
    var r = canon(roleKey);
    /* لو المصفوفة لسه مفيهاش دور viewer: قراءة بس، ومفيش أي كتابة */
    if (r === 'viewer' && !(ROLES_.ROLE && ROLES_.ROLE.VIEWER)) return action === 'view';
    return ROLES_.can(r, action, entity, overrides || null);
  }
  function can(roleKey, action, entity) { return canFor(roleKey, action, entity, null); }
  function fieldVisible(roleKey, entity, field, overrides) {
    if (!ROLES_) return true;
    var r = canon(roleKey);
    if (r === 'viewer' && !(ROLES_.ROLE && ROLES_.ROLE.VIEWER)) return true;  /* بيشوف كل الأرقام */
    if (overrides && !ROLES_.can(r, 'view', entity, overrides)) return false;
    return ROLES_.isFieldVisible(r, entity, field);
  }
  function profitVisible(roleKey, overrides) { return fieldVisible(roleKey, 'invoice', 'profit', overrides); }
  function entityOfKind(kind) { return KIND[kind] || ENTITY_NAMES[kind] || null; }
  function canOnDoc(roleKey, action, kind) { return canOnDocFor(roleKey, action, kind, null); }
  function canOnDocFor(roleKey, action, kind, overrides) {
    var e = entityOfKind(kind);
    /* مفتاح مش معروف: ممنوع. الرجوع الافتراضي لحكم الفاتورة كان بيفتح صلاحيات بالغلط */
    if (!e) return false;
    return canFor(roleKey, action, e, overrides);
  }
  function actionsOnDoc(roleKey, kind) {
    if (!ROLES_) return ['view'];   /* مش محمّلة = قراءة بس */
    var e = entityOfKind(kind) || '';
    return ROLES_.actionsFor(canon(roleKey), e);
  }
  /* الشاشات اللي بتعرض أرباح أو تكاليف */
  var PROFIT_SCREENS = ['#/finance', '#/truecost', '#/ghoneimShare', '#/partnerCalc', '#/partnerAcc', '#/ownerAcc', '#/insights', '#/prodreports', '#/reports'];
  var ADMIN_SCREENS = ['#/users', '#/roles', '#/companies', '#/settings', '#/group'];
  /* كل شاشة مربوطة بالمستند اللي بتعرضه: لو الدور مابيشوفش المستند، الشاشة مقفولة.
     ده اللي بيمنع الموظف من سعر الشراء ومتوسط التكلفة وقيمة المخزون. */
  var SCREEN_ENTITY = {
    '#/purchases': 'purchaseOrder', '#/grn': 'grn', '#/deliveries': 'delivery',
    '#/sales': 'salesOrder', '#/invoices': 'invoice', '#/returns': 'return',
    '#/quotations': 'salesOrder', '#/expenses': 'expense',
    '#/collect': 'collection', '#/pay': 'supplierPayment',
    '#/items': 'item', '#/consumables': 'item', '#/warehouses': 'item', '#/stock': 'item',
    '#/movements': 'item', '#/stocktake': 'item', '#/transfer': 'item', '#/damage': 'item', '#/otherstock': 'item',
    '#/partners': 'partner', '#/customers': 'partner', '#/suppliers': 'partner'
  };
  /* شاشات الخزنة والبنوك والحركات المالية وقايمة كل المستندات: للدور اللي بيشوف التحصيل والدفعات */
  var CASH_SCREENS = ['#/accounts', '#/finance', '#/moves', '#/acctransfer', '#/assets', '#/reconcile', '#/docs'];
  function screenAllowed(roleKey, hash, overrides) {
    var r = canon(roleKey);
    /* شاشات إدارة المستخدمين والصلاحيات: للمدير بس */
    if (ADMIN_SCREENS.indexOf(hash) >= 0) return r === 'admin';
    var ent = SCREEN_ENTITY[hash];
    if (ent && !canFor(roleKey, 'view', ent, overrides)) return false;
    if (CASH_SCREENS.indexOf(hash) >= 0 &&
      !(canFor(roleKey, 'view', 'collection', overrides) && canFor(roleKey, 'view', 'supplierPayment', overrides))) return false;
    if (PROFIT_SCREENS.indexOf(hash) < 0) return true;
    return profitVisible(roleKey, overrides);
  }

  return { canon: canon, can: can, canFor: canFor, fieldVisible: fieldVisible, profitVisible: profitVisible,
    loaded: loaded, entityOfKind: entityOfKind, canOnDoc: canOnDoc, canOnDocFor: canOnDocFor, actionsOnDoc: actionsOnDoc,
    screenAllowed: screenAllowed, isViewer: isViewer, ADMIN_SCREENS: ADMIN_SCREENS, PROFIT_SCREENS: PROFIT_SCREENS,
    SCREEN_ENTITY: SCREEN_ENTITY, CASH_SCREENS: CASH_SCREENS, ROLE_MAP: MAP, KIND: KIND };
})();
if (typeof module !== 'undefined') module.exports = PERM;
