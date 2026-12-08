/* GHONEIM METAL — وحدة الصلاحيات (ملف مستقل)
   الأدوار، والقدرات، وحقول الشاشة، وجدول سياسات قاعدة البيانات.

   القواعد اللي الملف ده ماشي عليها:
   - دوال نقية (pure) بالكامل: مفيش اتصال بقاعدة بيانات، مفيش localStorage، مفيش قراءة من db،
     ومفيش حالة داخلية بتتغير. نفس المدخلات بتدي نفس النتيجة دايمًا.
   - الملف مستقل: مابيستوردش logic.js ولا app.js ولا أي حاجة تانية.
   - مفيش أي تعديل على index.html ولا app.js ولا logic.js.
   - المسموح افتراضيًا: المدير والمحاسب لهم كل الصلاحيات على كل المستندات، ومفيش استثناءات
     إلا اللي الكابتن يلغيها لمستخدم بعينه (الـoverrides). الإلغاء بس هو اللي بيشيل صلاحية،
     ومفيش إلغاء بيزوّد صلاحية لحد.
   - قراءة فقط (viewer): بيشوف كل المستندات وكل الأرقام، ومن غير إضافة ولا تعديل ولا مسح
     ولا اعتماد، ومابيشوفش المستخدمين. الدور ده موجود عشان أي حد قديم دوره «قراءة فقط»
     أو «شريك» مايتحولش بالغلط لدور كامل الصلاحيات.
   - الموظف هو الوحيد المحدود: مستندات يومية بس (أمر بيع، استلام بضاعة، تسليم)، من غير أي
     فلوس ولا أرباح ولا تكاليف.
   - كل حاجة مش معروفة بتترفض (fail closed): دور مش معروف، أو مستند مش معروف، أو حركة مش معروفة،
     النتيجة false. مفيش «مسموح افتراضي» لدور مش من الأربعة.
   - المصفوفة نفسها هي المصدر الوحيد: جدول الـRLS بيتولّد منها، فمستحيل يختلفوا.

   الاستخدام:
     ROLES.can('accountant', 'add', 'invoice')                     true
     ROLES.can('employee', 'view', 'invoice')                      false
     ROLES.can('accountant', 'delete', 'invoice', ov)              false لو الكابتن لغي المسح للمستخدم ده
     ROLES.canFor({id: 'u7', role: 'accountant'}, 'add', 'invoice', overridesByUser)
     ROLES.assertCan('employee', 'delete', 'invoice')              بيرمي خطأ بالعربي
     ROLES.visibleFields('employee', 'delivery')                   من غير cost و profit
     ROLES.RLS_POLICIES                                            [{table, action, roles}, ...]

   شكل الـoverrides:
     لكل مستخدم على حدة: { 'u7': { invoice: { delete: false }, expense: { '*': false } } }
     أو للمستخدم الواحد بس: { invoice: { delete: false } }
     - {entity: {action: false}} بيلغي حركة واحدة.
     - {entity: {'*': false}} بيلغي كل الحركات على المستند.
     - {'*': {action: false}} بيلغي الحركة دي على كل المستندات.
     - أي قيمة غير false بتتجاهل (true مش بيدّي صلاحية زيادة، عشان مايتفتحش باب escalation).
     - مفيش إلغاء لحقول معينة، الحقول بتتحدد بالدور.

   ملاحظة مهمة للفريق اللي هينفذ الـRLS:
   - الشكل الحالي لقاعدة البيانات في setup/supabase.sql هو جدول واحد gm_state فيه كل الحالة في عمود
     JSONB. يعني مفيش جدول لكل مستند، والـRLS على مستوى الصف مش هيقدر يخفي حقول (cost / profit)
     جوه نفس الصف. الجدول تحت هو العقد المطلوب: يا إما الشغل يتقسم لجدول لكل مستند، يا إما
     الحقول المخفية تتشال من الـAPI قبل ما تنزل للعميل. الاتنين ينفعوا، بس لازم واحد منهم يحصل،
     لأن منع الحقول في الشاشة لوحده مش أمان.
   - RLS_POLICIES هي صلاحيات الدور الافتراضية. إلغاء الكابتن لمستخدم بعينه مش بيتكتب في السياسات،
     لأنه خاص بشخص مش بدور: لازم يتحقق في الـAPI من جدول إلغاءات للمستخدمين (اقتراح شكله في
     SUGGESTED_OVERRIDE_TABLE تحت)، وإلا الإلغاء يبقى شكلي.
   - أسامي الحركات هنا هي نفس أسامي الصلاحيات في المصفوفة، ومقابلها في SQL:
     view = SELECT، add = INSERT، edit = UPDATE، delete = DELETE، approve = عملية اعتماد في الـAPI.
*/
var ROLES = (function () {
  'use strict';

  /* ---------- الأدوار ---------- */
  var ROLE = { ADMIN: 'admin', ACCOUNTANT: 'accountant', EMPLOYEE: 'employee', STORE: 'store', VIEWER: 'viewer' };
  var ROLE_NAMES = { admin: 'مدير', accountant: 'محاسب', employee: 'موظف', store: 'أمين مخزن', viewer: 'قراءة فقط' };

  /* ---------- الحركات ---------- */
  var ACTIONS = ['view', 'add', 'edit', 'delete', 'approve'];
  var ACTION_AR = { view: 'يشوف', add: 'يضيف', edit: 'يعدّل', delete: 'يمسح', approve: 'يعتمد' };
  var ACTION_SQL = { view: 'SELECT', add: 'INSERT', edit: 'UPDATE', delete: 'DELETE', approve: 'APPROVE' };

  /* ---------- المستندات ----------
     key    = الاسم اللي الكود بينادي بيه
     ar     = الاسم اللي المستخدم بيشوفه
     table  = الجدول في قاعدة البيانات (أو المجموعة المنطقية لو الحالة كلها في gm_state)
     kind   = قيمة d.kind في المستند جوه db.docs (زي logic.js)
     group  = مالية / تشغيلية / بيانات أساسية / نظام
     fields = كل الحقول اللي الشاشة بتعرضها للمستند ده، قبل أي إخفاء
     extra  = مستند زيادة على القائمة اللي اتطلبت (تحصيل ودفعة مورد)، موجود عشان
              المحاسب مايتقفلش عليه الشغل اليومي. لو مش عايزه، امسح السطرين دول بس.
  */
  var ENTITIES = [
    { key: 'invoice', ar: 'فاتورة بيع', table: 'docs_invoice', kind: 'invoice', group: 'financial',
      fields: ['no', 'date', 'partnerId', 'partnerName', 'ref', 'status', 'itemId', 'itemName', 'qty',
        'unit', 'price', 'discount', 'extra', 'tax', 'total', 'cost', 'profit', 'margin', 'note'] },

    { key: 'salesOrder', ar: 'أمر بيع', table: 'docs_sale', kind: 'sale', group: 'operational',
      fields: ['no', 'date', 'partnerId', 'partnerName', 'status', 'itemId', 'itemName', 'qty', 'unit',
        'price', 'total', 'cost', 'profit', 'note'] },

    { key: 'purchaseOrder', ar: 'أمر شراء', table: 'docs_purchase', kind: 'purchase', group: 'operational',
      fields: ['no', 'date', 'partnerId', 'partnerName', 'status', 'itemId', 'itemName', 'qty', 'unit',
        'price', 'total', 'cost', 'note'] },

    { key: 'grn', ar: 'استلام بضاعة', table: 'docs_grn', kind: 'grn', group: 'operational',
      fields: ['no', 'date', 'partnerId', 'partnerName', 'ref', 'status', 'itemId', 'itemName', 'qty',
        'unit', 'price', 'total', 'cost', 'note'] },

    { key: 'delivery', ar: 'تسليم', table: 'docs_delivery', kind: 'delivery', group: 'operational',
      fields: ['no', 'date', 'partnerId', 'partnerName', 'ref', 'status', 'itemId', 'itemName', 'qty',
        'unit', 'price', 'total', 'cost', 'profit', 'note'] },

    { key: 'return', ar: 'مرتجع', table: 'docs_ret', kind: 'ret', group: 'financial',
      fields: ['no', 'date', 'partnerId', 'partnerName', 'dir', 'ref', 'status', 'itemId', 'itemName',
        'qty', 'unit', 'price', 'total', 'cost', 'note'] },

    { key: 'expense', ar: 'مصروف', table: 'docs_expense', kind: 'expense', group: 'financial',
      fields: ['no', 'date', 'category', 'accountId', 'amount', 'method', 'note'] },

    { key: 'cheque', ar: 'شيك', table: 'cheques', kind: null, group: 'financial',
      fields: ['no', 'date', 'dueDate', 'direction', 'amount', 'bank', 'status', 'note'] },

    { key: 'damage', ar: 'تالف', table: 'docs_damage', kind: 'damage', group: 'operational',
      fields: ['date', 'whId', 'reason', 'note'] },

    { key: 'production', ar: 'أمر تشغيل', table: 'docs_production', kind: 'production', group: 'operational',
      fields: ['date', 'itemId', 'qty', 'status', 'note'] },

    { key: 'transfer', ar: 'تحويل مخزون', table: 'docs_transfer', kind: 'transfer', group: 'operational',
      fields: ['date', 'fromWh', 'toWh', 'note'] },

    { key: 'asset', ar: 'أصل', table: 'assets', kind: null, group: 'financial',
      fields: ['name', 'cost', 'date', 'note'] },

    { key: 'partnerShare', ar: 'حصة شريك', table: 'partner_deals', kind: null, group: 'financial',
      fields: ['capital', 'buyPer', 'allInPer', 'sellPer', 'sharePct', 'lossPct', 'units', 'purchase',
        'revenue', 'gross', 'partnerTotal', 'returnPct'] },

    { key: 'collection', ar: 'تحصيل', table: 'docs_receipt', kind: 'receipt', group: 'financial', extra: true,
      fields: ['no', 'date', 'partnerId', 'partnerName', 'accountId', 'amount', 'method', 'ref', 'note'] },

    { key: 'supplierPayment', ar: 'دفعة لمورد', table: 'docs_payment', kind: 'payment', group: 'financial', extra: true,
      fields: ['no', 'date', 'partnerId', 'partnerName', 'accountId', 'amount', 'method', 'ref', 'note'] },

    { key: 'item', ar: 'صنف', table: 'items', kind: null, group: 'master',
      fields: ['code', 'name', 'unit', 'units', 'price', 'cost', 'min', 'category', 'note'] },

    { key: 'partner', ar: 'عميل أو مورد', table: 'partners', kind: null, group: 'master',
      fields: ['name', 'kind', 'phone', 'address', 'termsDays', 'creditLimit', 'balance', 'note'] },

    /* كلمة السر (pin) مش ضمن الحقول لأي دور، حتى المدير: بتتغير ومابتتعرضش. */
    { key: 'user', ar: 'مستخدم', table: 'users', kind: null, group: 'system',
      fields: ['name', 'phone', 'role', 'owner', 'createdAt'] }
  ];

  /* ---------- الصلاحيات الافتراضية (المصدر) ----------
     لكل دور: المستند ← الحركات المسموحة. اللي مش مكتوب = ممنوع.
     '*' يعني كل المستندات.
     الكابتن قال إن المحاسب زي المالك: بياخد أوامره وينفذها، وبيعمل الفواتير والأوامر،
     وبيشوف الأرباح والتكاليف. فاللي بيقلل صلاحيات حد هو الإلغاء لمستخدم بعينه (overrides)،
     مش قايمة أقل في الدور نفسه. */
  var ALL_ACTIONS = ['view', 'add', 'edit', 'delete', 'approve'];
  var RULES = {
    admin: { '*': ALL_ACTIONS },
    /* المحاسب = المالك في كل حاجة على المستندات (عرض/إضافة/تعديل/اعتماد/مسح/عكس) —
       ده قرار الكابتن بنفسه. الحاجة الوحيدة المالك بس هي مسح كل بيانات الشركة
       والاسترجاع وكود الاسترجاع والمزامنة، ودي حراس على العمليات نفسها في app.js. */
    accountant: { '*': ALL_ACTIONS },

    /* أمين المخزن: بيشوف المخزون والمنتجات والحركات والتالف والتحويلات —
       ده شغله اليومي. مابيلمسش مبيعات ولا مشتريات ولا أي مستند مالي. */
    store: {
      item: ['view'],
      damage: ['view', 'add'],
      transfer: ['view'],
      production: ['view'],
      grn: ['view'],
      delivery: ['view'],
      /* الأطراف للعرض بس: أمين المخزن بيستلم من موردين ومحتاج يعرف اسم المورد،
         بس مايضيفش ومايعدّلش — ده للمالك والمحاسب. */
      partner: ['view']
    },

    /* الموظف: يشوف ويضيف المستندات اليومية بس (بيع، استلام، تسليم).
       مفيش تعديل ولا مسح ولا اعتماد، ومفيش أي مستند مالي. */
    employee: {
      salesOrder: ['view', 'add'],
      /* الاستلام بيتعمل من أمر الشراء، والمشتريات مقفولة على الموظف — فالصلاحية دي
         ملهاش مسار، وشيلناها بدل ما تبقى وعد في المصفوفة مش موجود في البرنامج. */
      grn: ['view'],
      delivery: ['view', 'add'],
      /* الموظف بيشوف قايمة العملاء والموردين (محتاج يعرف يختار العميل)،
         بس مابيضيفش ولا بيعدّل طرف — ده للمالك والمحاسب بس. */
      partner: ['view']
    },

    /* قراءة فقط: يشوف كل المستندات وكل الأرقام، ومابيضيف ولا يعدّل ولا يمسح ولا يعتمد.
       ومابيشوفش المستخدمين ولا بيعدّل صلاحيات حد. */
    viewer: { '*': ['view'], user: [] }
  };

  /* ---------- الحقول المخفية لكل دور ----------
     الحقول دي بتتشال من الشاشة ومن الطباعة ومن أي تصدير قبل ما تظهر.
     المدير والمحاسب وقراءة فقط بيشوفوا كل حاجة. الموظف بس هو اللي بيتشال منه التكلفة والربح
     والهامش وأي حقل خزنة أو بنك أو رصيد. «قراءة فقط» معناها يشوف كل حاجة، مش يشوف من غير أرقام. */
  var HIDDEN_FIELDS = {
    admin: [],
    accountant: [],
    viewer: [],
    employee: ['cost', 'profit', 'margin', 'cash', 'bank', 'cashbox', 'accountBalance', 'opening', 'balance']
  };

  /* ---------- أدوات داخلية ---------- */
  function deepFreeze(o) {
    if (o && typeof o === 'object' && !Object.isFrozen(o)) {
      Object.freeze(o);
      Object.keys(o).forEach(function (k) { deepFreeze(o[k]); });
    }
    return o;
  }
  function entityOf(key) {
    for (var i = 0; i < ENTITIES.length; i++) { if (ENTITIES[i].key === key) return ENTITIES[i]; }
    return null;
  }
  function roleName(role) { return ROLE_NAMES[role] || String(role); }
  function entityName(entity) { var e = entityOf(entity); return e ? e.ar : String(entity); }

  /* ---------- توسيع القواعد لمصفوفة كاملة ---------- */
  function expand() {
    var m = {};
    Object.keys(ROLE_NAMES).forEach(function (r) {
      m[r] = {};
      ENTITIES.forEach(function (e) {
        m[r][e.key] = {};
        ACTIONS.forEach(function (a) { m[r][e.key][a] = false; });
      });
    });
    Object.keys(RULES).forEach(function (r) {
      var spec = RULES[r] || {};
      Object.keys(spec).forEach(function (ek) {
        var keys = (ek === '*') ? ENTITIES.map(function (e) { return e.key; }) : [ek];
        keys.forEach(function (key) {
          if (!m[r][key]) return;              /* مستند مش في القائمة، بيتجاهل */
          var allowed = spec[ek] || [];
          ACTIONS.forEach(function (a) { m[r][key][a] = allowed.indexOf(a) >= 0; });
        });
      });
    });
    return deepFreeze(m);
  }

  var MATRIX = expand();

  /* ---------- الإلغاءات ----------
     {entity: {action: false}} أو {entity: {'*': false}} أو {'*': {action: false}}.
     القيمة لازم تكون false بالظبط، أي حاجة تانية بتتجاهل. */
  function revoked(overrides, entity, action) {
    if (!overrides || typeof overrides !== 'object') return false;
    var rows = [overrides[entity], overrides['*']];
    for (var i = 0; i < rows.length; i++) {
      var o = rows[i];
      if (!o || typeof o !== 'object') continue;
      if (o[action] === false) return true;
      if (o['*'] === false) return true;
    }
    return false;
  }

  /* ---------- can ----------
     true لو الدور مسموح له يعمل الحركة على المستند، وبعد كده الـoverrides ممكن تلغيها.
     أي مدخل مش معروف = false. */
  function can(role, action, entity, overrides) {
    var r = MATRIX[role];
    if (!r) return false;
    var e = r[entity];
    if (!e) return false;
    if (ACTIONS.indexOf(action) < 0) return false;
    if (e[action] !== true) return false;
    if (revoked(overrides, entity, action)) return false;
    return true;
  }

  /* ---------- canFor ----------
     نفس can، بس بتاخد المستخدم {id, role} وخريطة الإلغاءات لكل المستخدمين
     بالشكل {userId: {entity: {action: false}}}. */
  function canFor(user, action, entity, overridesByUser) {
    if (!user || typeof user !== 'object') return false;
    var id = user.id != null ? user.id : user.userId;
    var ov = (overridesByUser && id != null && typeof overridesByUser === 'object')
      ? overridesByUser[id] : null;
    return can(user.role, action, entity, ov);
  }

  /* ---------- سبب الرفض بالعربي ---------- */
  function refusal(role, action, entity, overrides) {
    if (!ROLE_NAMES[role]) {
      return 'الدور «' + String(role) + '» مش معروف. الأدوار الموجودة: مدير (admin)، محاسب (accountant)، موظف (employee)، قراءة فقط (viewer).';
    }
    if (ACTIONS.indexOf(action) < 0) {
      return 'الحركة «' + String(action) + '» مش معروفة. الحركات: view (يشوف)، add (يضيف)، edit (يعدّل)، delete (يمسح)، approve (يعتمد).';
    }
    if (!entityOf(entity)) {
      return 'نوع المستند «' + String(entity) + '» مش معروف للصلاحيات.';
    }
    if (revoked(overrides, entity, action)) {
      return 'ممنوع: الصلاحية دي ملغية للمستخدم ده. ' + ROLE_NAMES[role] + ' مش مسموح له ' + ACTION_AR[action] + ' ' + entityName(entity) + ' (' + entity + ').';
    }
    return 'ممنوع: ' + ROLE_NAMES[role] + ' مش مسموح له ' + ACTION_AR[action] + ' ' + entityName(entity) + ' (' + entity + ').';
  }

  /* ---------- assertCan ----------
     بيرجع true لو مسموح، وبيرمي Error برسالة عربية مفهومة لو ممنوع. */
  function assertCan(role, action, entity, overrides) {
    if (can(role, action, entity, overrides)) return true;
    throw new Error(refusal(role, action, entity, overrides));
  }

  /* ---------- visibleFields ----------
     الحقول اللي تظهر للدور في المستند ده. المستند الممنوع أو المجهول بيرجع []. */
  function visibleFields(role, entity, overrides) {
    var e = entityOf(entity);
    if (!e || !MATRIX[role]) return [];
    if (!can(role, 'view', entity, overrides)) return [];
    var hidden = HIDDEN_FIELDS[role] || [];
    return e.fields.filter(function (f) { return hidden.indexOf(f) < 0; });
  }
  function hiddenFields(role, entity, overrides) {
    var all = (entityOf(entity) || { fields: [] }).fields;
    var vis = visibleFields(role, entity, overrides);
    return all.filter(function (f) { return vis.indexOf(f) < 0; });
  }
  function isFieldVisible(role, entity, field, overrides) {
    return visibleFields(role, entity, overrides).indexOf(field) >= 0;
  }

  /* ---------- استعلامات مساعدة للشاشات ---------- */
  function actionsFor(role, entity, overrides) {
    return ACTIONS.filter(function (a) { return can(role, a, entity, overrides); });
  }
  function entitiesFor(role, action, overrides) {
    return ENTITIES.filter(function (e) { return can(role, action, e.key, overrides); })
      .map(function (e) { return e.key; });
  }
  function entities() { return JSON.parse(JSON.stringify(ENTITIES)); }

  /* ---------- جدول سياسات قاعدة البيانات ----------
     {table, action, roles} لكل جدول وحركة. بيتولّد من MATRIX، فمستحيل يختلف معاها.
     ده صلاحيات الدور الافتراضية، من غير إلغاءات المستخدمين. */
  function buildPolicies() {
    var out = [];
    ENTITIES.forEach(function (e) {
      ACTIONS.forEach(function (a) {
        var roles = Object.keys(ROLE_NAMES).filter(function (r) { return MATRIX[r][e.key][a] === true; });
        if (roles.length) out.push({ table: e.table, action: a, roles: roles });
      });
    });
    return deepFreeze(out);
  }
  var RLS_POLICIES = buildPolicies();

  function policyFor(table, action) {
    for (var i = 0; i < RLS_POLICIES.length; i++) {
      if (RLS_POLICIES[i].table === table && RLS_POLICIES[i].action === action) {
        return RLS_POLICIES[i].roles.slice();
      }
    }
    return [];
  }
  function tableOf(entity) { var e = entityOf(entity); return e ? e.table : null; }

  /* ---------- اقتراح لتنفيذ إلغاءات المستخدمين ----------
     مش متنفذ هنا (الوحدة مابتلمسش قاعدة بيانات). ده الشكل اللي الـAPI يقدر يقرأ منه
     قبل ما يسمح بحركة: صف لكل إلغاء، وغياب الصف = مسموح. */
  var SUGGESTED_OVERRIDE_TABLE = {
    name: 'user_permissions',
    columns: ['user_id', 'entity', 'action', 'allowed'],
    note: 'صف واحد لكل إلغاء (allowed = false). مفيش صف = الدور على أصله. الـAPI بيقرأ الجدول ده قبل كل حركة.'
  };

  /* ---------- اقتراح تحويل الأدوار القديمة ----------
     التطبيق الحالي فيه أدوار قديمة (store, sales, dataentry, viewer, partner, accountant, admin).
     الوحدة دي مابتقبلش غير الأربعة اللي فوق، فالدور القديم لازم يتحول قبل ما المستخدم يدخل.
     الجدول ده اقتراح للبنّاء، مش متنفذ هنا، ومابيأثرش على can: أي دور مش من الأربعة بيترفض.
     أهم نقطة: viewer القديم و partner القديم مينفعش يتحولوا لمحاسب، لأن المحاسب بقى زي المالك. */
  var SUGGESTED_LEGACY_MAP = {
    admin: 'admin',
    accountant: 'accountant',
    store: 'store',
    sales: 'employee',
    dataentry: 'employee',
    viewer: 'viewer',
    partner: 'viewer'
  };

  return {
    ROLE: ROLE,
    roleNames: ROLE_NAMES,
    actions: ACTIONS,
    actionsAr: ACTION_AR,
    actionsSql: ACTION_SQL,
    entities: entities,
    entityKeys: ENTITIES.map(function (e) { return e.key; }),
    entityOf: function (key) { var e = entityOf(key); return e ? JSON.parse(JSON.stringify(e)) : null; },
    tableOf: tableOf,
    matrix: MATRIX,
    hiddenFields: hiddenFields,
    can: can,
    canFor: canFor,
    assertCan: assertCan,
    refusal: refusal,
    visibleFields: visibleFields,
    isFieldVisible: isFieldVisible,
    actionsFor: actionsFor,
    entitiesFor: entitiesFor,
    RLS_POLICIES: RLS_POLICIES,
    policyFor: policyFor,
    SUGGESTED_OVERRIDE_TABLE: SUGGESTED_OVERRIDE_TABLE,
    SUGGESTED_LEGACY_MAP: SUGGESTED_LEGACY_MAP
  };
})();
if (typeof module !== 'undefined') module.exports = ROLES;
