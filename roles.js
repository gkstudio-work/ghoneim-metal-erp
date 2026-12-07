/* GHONEIM METAL — وحدة الصلاحيات (ملف مستقل)
   الأدوار، والقدرات، وحقول الشاشة، وجدول سياسات قاعدة البيانات.

   القواعد اللي الملف ده ماشي عليها:
   - دوال نقية (pure) بالكامل: مفيش اتصال بقاعدة بيانات، مفيش localStorage، مفيش قراءة من db،
     ومفيش حالة داخلية بتتغير. نفس المدخلات بتدي نفس النتيجة دايمًا.
   - الملف مستقل: مابيستوردش logic.js ولا app.js ولا أي حاجة تانية.
   - مفيش أي تعديل على index.html ولا app.js ولا logic.js.
   - كل حاجة مش معروفة بتترفض (fail closed): دور مش معروف، أو مستند مش معروف، أو حركة مش معروفة،
     النتيجة false. مفيش «مسموح افتراضي» ولا استنتاج من اسم الدور.
   - المصفوفة نفسها هي المصدر الوحيد: جدول الـRLS بيتولّد منها، فمستحيل يختلفوا.

   الاستخدام:
     ROLES.can('accountant', 'add', 'invoice')          true
     ROLES.can('employee', 'view', 'invoice')           false
     ROLES.assertCan('employee', 'delete', 'invoice')   بيرمي خطأ بالعربي
     ROLES.visibleFields('accountant', 'invoice')       كل الحقول ما عدا cost و profit و margin
     ROLES.RLS_POLICIES                                 [{table, action, roles}, ...]

   ملاحظة مهمة للفريق اللي هينفذ الـRLS:
   - الشكل الحالي لقاعدة البيانات في setup/supabase.sql هو جدول واحد gm_state فيه كل الحالة في عمود
     JSONB. يعني مفيش جدول لكل مستند، والـRLS على مستوى الصف مش هيقدر يخفي حقول (cost / profit)
     جوه نفس الصف. الجدول تحت هو العقد المطلوب: يا إما الشغل يتقسم لجدول لكل مستند، يا إما
     الحقول المخفية تتشال من الـAPI قبل ما تنزل للعميل. الاتنين ينفعوا، بس لازم واحد منهم يحصل،
     لأن منع الحقول في الشاشة لوحده مش أمان.
   - أسامي الحركات هنا هي نفس أسامي الصلاحيات في المصفوفة، ومقابلها في SQL:
     view = SELECT، add = INSERT، edit = UPDATE، delete = DELETE، approve = عملية اعتماد في الـAPI.
*/
var ROLES = (function () {
  'use strict';

  /* ---------- الأدوار ---------- */
  var ROLE = { ADMIN: 'admin', ACCOUNTANT: 'accountant', EMPLOYEE: 'employee' };
  var ROLE_NAMES = { admin: 'مدير', accountant: 'محاسب', employee: 'موظف' };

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

  /* ---------- قواعد الصلاحيات (المصدر) ----------
     لكل دور: المستند ← الحركات المسموحة. اللي مش مكتوب = ممنوع.
     '*' يعني كل المستندات. */
  var RULES = {
    /* المدير (الكابتن): كل حاجة، وكل المستندات. */
    admin: { '*': ['view', 'add', 'edit', 'delete', 'approve'] },

    /* المحاسب: يشوف ويضيف ويعدّل المستندات المالية.
       ممنوع عليه: المسح، الاعتماد، المستخدمين، حصة الشريك، وتكاليف وأرباح أي مستند
       (الإخفاء ده في HIDDEN_FIELDS تحت). المستندات التشغيلية والبيانات الأساسية يشوفها بس. */
    accountant: {
      invoice: ['view', 'add', 'edit'],
      collection: ['view', 'add', 'edit'],
      supplierPayment: ['view', 'add', 'edit'],
      expense: ['view', 'add', 'edit'],
      cheque: ['view', 'add', 'edit'],
      return: ['view', 'add', 'edit'],
      salesOrder: ['view'],
      purchaseOrder: ['view'],
      grn: ['view'],
      delivery: ['view'],
      item: ['view'],
      partner: ['view', 'add', 'edit']
    },

    /* الموظف: يشوف ويضيف المستندات اليومية بس (بيع، استلام، تسليم). مفيش تعديل ولا مسح
       ولا اعتماد، ومفيش أي مستند مالي. */
    employee: {
      salesOrder: ['view', 'add'],
      grn: ['view', 'add'],
      delivery: ['view', 'add']
    }
  };

  /* ---------- الحقول المخفية لكل دور ----------
     الحقول دي بتتشال من الشاشة ومن الطباعة ومن أي تصدير قبل ما تظهر.
     المحاسب: تكلفة الشراء والربح والهامش (أي رقم مبني عليهم).
     الموظف: نفس الحاجة، وزود الخزنة والبنك والأرصدة الافتتاحية. */
  var HIDDEN_FIELDS = {
    admin: [],
    accountant: ['cost', 'profit', 'margin'],
    employee: ['cost', 'profit', 'margin', 'cash', 'bank', 'cashbox', 'accountBalance', 'opening']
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

  /* ---------- can ----------
     true لو الدور مسموح له يعمل الحركة على المستند. أي مدخل مش معروف = false. */
  function can(role, action, entity) {
    var r = MATRIX[role];
    if (!r) return false;
    var e = r[entity];
    if (!e) return false;
    if (ACTIONS.indexOf(action) < 0) return false;
    return e[action] === true;
  }

  /* ---------- سبب الرفض بالعربي ---------- */
  function refusal(role, action, entity) {
    if (!ROLE_NAMES[role]) {
      return 'الدور «' + String(role) + '» مش معروف. الأدوار الموجودة: مدير (admin)، محاسب (accountant)، موظف (employee).';
    }
    if (ACTIONS.indexOf(action) < 0) {
      return 'الحركة «' + String(action) + '» مش معروفة. الحركات: view (يشوف)، add (يضيف)، edit (يعدّل)، delete (يمسح)، approve (يعتمد).';
    }
    if (!entityOf(entity)) {
      return 'نوع المستند «' + String(entity) + '» مش معروف للصلاحيات.';
    }
    return 'ممنوع: ' + ROLE_NAMES[role] + ' مش مسموح له ' + ACTION_AR[action] + ' ' + entityName(entity) + ' (' + entity + ').';
  }

  /* ---------- assertCan ----------
     بيرجع true لو مسموح، وبيرمي Error برسالة عربية مفهومة لو ممنوع. */
  function assertCan(role, action, entity) {
    if (can(role, action, entity)) return true;
    throw new Error(refusal(role, action, entity));
  }

  /* ---------- visibleFields ----------
     الحقول اللي تظهر للدور في المستند ده. المستند الممنوع أو المجهول بيرجع []. */
  function visibleFields(role, entity) {
    var e = entityOf(entity);
    if (!e || !MATRIX[role]) return [];
    if (!can(role, 'view', entity)) return [];
    var hidden = HIDDEN_FIELDS[role] || [];
    return e.fields.filter(function (f) { return hidden.indexOf(f) < 0; });
  }
  function hiddenFields(role, entity) {
    var all = (entityOf(entity) || { fields: [] }).fields;
    var vis = visibleFields(role, entity);
    return all.filter(function (f) { return vis.indexOf(f) < 0; });
  }
  function isFieldVisible(role, entity, field) {
    return visibleFields(role, entity).indexOf(field) >= 0;
  }

  /* ---------- استعلامات مساعدة للشاشات ---------- */
  function actionsFor(role, entity) {
    return ACTIONS.filter(function (a) { return can(role, a, entity); });
  }
  function entitiesFor(role, action) {
    return ENTITIES.filter(function (e) { return can(role, action, e.key); })
      .map(function (e) { return e.key; });
  }
  function entities() { return JSON.parse(JSON.stringify(ENTITIES)); }

  /* ---------- جدول سياسات قاعدة البيانات ----------
     {table, action, roles} لكل جدول وحركة. بيتولّد من MATRIX، فمستحيل يختلف معاها. */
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
    assertCan: assertCan,
    refusal: refusal,
    visibleFields: visibleFields,
    isFieldVisible: isFieldVisible,
    actionsFor: actionsFor,
    entitiesFor: entitiesFor,
    RLS_POLICIES: RLS_POLICIES,
    policyFor: policyFor
  };
})();
if (typeof module !== 'undefined') module.exports = ROLES;
