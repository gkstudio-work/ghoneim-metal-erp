/* GHONEIM METAL — وحدة «التنبيهات» (ملف مستقل: من غير DOM، ومن غير localStorage،
   ومابيلمسش الدفتر اللي بيدخل خالص — قراءة بس).

   الفكرة: الكابتن بيفتح البرنامج الصبح ومش عارف يبدأ منين. الدالة الوحيدة هنا
   بتلف على الدفتر كله مرة واحدة وترجّع قايمة تنبيهات مرتبة بالأهمية:
     danger = حاجة محتاجة تصرف النهاردة (صنف خلص، خزنة سالبة، متأخرات، فرق في المدقق)
     warn   = حاجة هتقلب مشكلة لو سبتها (صنف تحت الحد، مورد مستحق، شيك صادر، مستند واقف)
     info   = معلومة محتاجة متابعة (مورد هيستحق قريب)

   التوقيع:
     ALERTS.computeAlerts(book, opts) → [{ id, level, title, detail, refType, refId, amount }]
     opts: { today, overdueDays, dueSoonDays, staleDays }
       today       تاريخ «النهاردة» بصيغة YYYY-MM-DD (افتراضي: تاريخ الجهاز)
       overdueDays متأخرات العميل اللي أقدم من كذا يوم تبقى تنبيه (افتراضي 30)
       dueSoonDays المورد المستحق خلال كذا يوم يبقى تنبيه (افتراضي 7)
       staleDays   صفقة أو مستند مفتوح من أكتر من كذا يوم يبقى تنبيه (افتراضي 14)

   قواعد ثابتة:
   - كل دالة نقية: مفيش أي تعديل على الدفتر ولا حفظ ولا حالة داخلية.
   - الأرقام كلها من نفس دوال logic.js (GM.docTotal / GM.partnerBalance / GM.accountBalance)
     عشان التنبيه مايقولش رقم غير اللي في الشاشات.
   - استحقاق مستندات الطرف = d.dueDate، وإلا تاريخ المستند + مدة سداد الطرف
     (partner.termsDays أو partner.creditDays)، ونفس توزيع السداد أول بأول بتاع aging.js:
     التحصيل/الدفعة اللي عليها رقم مستند بتتحسب على المستند ده الأول، والباقي على الأقدم.
     (المنطق ده مكتوب هنا بنفسه عشان الملف يشتغل لوحده من غير ما يعتمد على ترتيب التحميل.)
   - «خلص من المخزن» = رصيد فعلي صفر أو أقل، والصنف ده اتحرك قبل كده أو ليه حد طلب.
     صنف جديد ماتحركش خالص ومش متسجل له حد مش تنبيه — ده صنف لسه مااتعاملش.
   - amount مبلغ بالجنيه، وتنبيهات المخزون مالهاش مبلغ فـ amount = 0 (الكميات في detail).
   - لو audit.js محمّل بيتشغّل تلقائياً؛ لأي سبب عايز تقفله: opts.audit = false.
   - لو الدفتر فاضي أو مش صالح بترجّع قايمة فاضية، مش خطأ. */
var ALERTS = (function () {
  'use strict';

  var GMlib = (typeof module !== 'undefined' && module.exports) ? require('./logic.js')
    : (typeof GM !== 'undefined' ? GM : null);
  /* المدقق بيتقرا وقت الاستدعاء مش وقت التحميل — عشان ترتيب الموديولات مايكسرهوش */
  function auditLib() {
    if (typeof module !== 'undefined' && module.exports) {
      try { return require('./audit.js'); } catch (e) { return null; }
    }
    return (typeof GM_AUDIT !== 'undefined' && GM_AUDIT) ? GM_AUDIT : null;
  }

  var DEFAULTS = { overdueDays: 30, dueSoonDays: 7, staleDays: 14, chequeDays: 7 };

  /* ترتيب المستويات: الأصغر أول */
  var LEVEL_RANK = { danger: 0, warn: 1, info: 2 };

  /* شرائط داخل المستوى الواحد: الرقم الأكبر بيطلع الأول */
  var BAND = {
    danger: { outOfStock: 500, negativeAccount: 400, audit: 300, customerOverdue: 200, chequeOverdue: 100 },
    warn: { belowMin: 500, supplierOverdue: 400, chequeSoon: 300, staleDeal: 200, staleDoc: 100 },
    info: { supplierSoon: 500 }
  };

  var DOC_OPEN_KINDS = ['purchase', 'sale', 'production'];
  var DOC_OPEN_STATUS = ['open', 'partial', 'draft'];

  /* ---------- أدوات صغيرة (نفس أسلوب cheques.js) ---------- */
  function num(n) { var v = Number(n); return isFinite(v) ? v : 0; }
  function r2(n) { return Math.round(num(n) * 100) / 100; }
  function str(s) { return String(s == null ? '' : s).trim(); }
  function todayStr() { return new Date().toISOString().slice(0, 10); }
  function isDate(s) {
    return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z'));
  }
  function addDays(s, n) {
    var d = new Date(s + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + num(n));
    return d.toISOString().slice(0, 10);
  }
  /* عدد الأيام من a لـ b: موجب = b بعد a */
  function daysBetween(a, b) {
    return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
  }
  function money(n) { return GMlib.money(n); }
  function fmt(n) { return GMlib.fmt(n); }
  function pick(v, dflt) {
    if (v == null || v === '') return dflt;
    var n = Number(v);
    return isFinite(n) && n >= 0 ? n : dflt;
  }
  function kindAr(k) { return GMlib.kindAr ? GMlib.kindAr(k) : k; }
  function arr(v) { return v instanceof Array ? v : []; }

  /* ---------- مستحقات طرف واحد (نفس قاعدة aging.js) ---------- */
  /* مساهمة المستند في رصيد الطرف: موجب = على الطرف، سالب = ليه */
  function contribution(d) {
    var t = r2(GMlib.docTotal(d));
    if (d.kind === 'grn') return -t;
    if (d.kind === 'invoice') return t;
    if (d.kind === 'receipt') return -t;
    if (d.kind === 'payment') return t;
    if (d.kind === 'ret') return d.dir === 'out' ? t : -t;
    return 0;
  }
  function byDate(a, b) {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (a.no !== b.no) return a.no < b.no ? -1 : 1;
    return 0;
  }
  /* السداد أول بأول: الأقدم بيتسدد الأول، والتحصيل اللي عليه رقم مستند بيخصه الأول */
  function allocate(charges, credits) {
    charges.sort(byDate);
    charges.forEach(function (c) { c.remaining = c.amount; });
    credits.sort(byDate);
    credits.forEach(function (cr) {
      var left = cr.amount, i, j;
      if (cr.ref) {
        for (i = 0; i < charges.length; i++) {
          if (charges[i].no !== cr.ref || charges[i].remaining <= 1e-9) continue;
          var t1 = Math.min(charges[i].remaining, left);
          charges[i].remaining = r2(charges[i].remaining - t1);
          left = r2(left - t1);
          break;
        }
      }
      for (j = 0; j < charges.length && left > 1e-9; j++) {
        if (charges[j].remaining <= 1e-9) continue;
        var t2 = Math.min(charges[j].remaining, left);
        charges[j].remaining = r2(charges[j].remaining - t2);
        left = r2(left - t2);
      }
    });
    return charges;
  }
  function termsFor(p) {
    var v = (p && p.termsDays != null && p.termsDays !== '') ? p.termsDays
      : ((p && p.creditDays != null && p.creditDays !== '') ? p.creditDays : 0);
    v = num(v);
    return v > 0 ? Math.round(v) : 0;
  }
  /* مستحقات الطرف المفتوحة، ومعاها تاريخ الاستحقاق وكام يوم فات */
  function openItemsFor(book, p, today) {
    var side = (p && p.kind === 'supplier') ? 'supplier' : 'customer';
    var terms = termsFor(p);
    var charges = [], credits = [];
    arr(book.docs).forEach(function (d) {
      if (!d || d.reversed) return;
      if (d.partnerId !== p.id) return;
      var c = contribution(d);
      if (!c) return;
      var owed = side === 'supplier' ? -c : c;
      if (owed > 0) {
        charges.push({ docId: d.id, no: str(d.no), kind: d.kind, date: str(d.date),
          dueDate: str(d.dueDate), amount: r2(owed), remaining: 0, daysLate: 0 });
      } else if (owed < 0) {
        credits.push({ docId: d.id, no: str(d.no), date: str(d.date), ref: str(d.ref), amount: r2(-owed) });
      }
    });
    allocate(charges, credits);
    return charges.filter(function (c) {
      if (c.remaining <= 0.004) return false;
      if (!isDate(c.dueDate)) c.dueDate = isDate(c.date) ? addDays(c.date, terms) : today;
      c.daysLate = daysBetween(c.dueDate, today);        /* موجب = فات استحقاقه */
      return true;
    });
  }

  /* ---------- الدالة الوحيدة ---------- */
  function computeAlerts(book, opts) {
    if (!book || !GMlib) return [];
    var o = opts || {};
    var today = isDate(o.today) ? o.today : todayStr();
    var overdueDays = pick(o.overdueDays, DEFAULTS.overdueDays);
    var dueSoonDays = pick(o.dueSoonDays, DEFAULTS.dueSoonDays);
    var staleDays = pick(o.staleDays, DEFAULTS.staleDays);
    var chequeDays = pick(o.chequeDays, DEFAULTS.chequeDays);

    var rows = [];
    /* rows بتشيل مستوى + شرايط + إلحاح داخلي للترتيب، والتنبيه نفسه في .alert */
    function add(level, band, urgency, alert) {
      rows.push({ rank: LEVEL_RANK[level], band: num(band), urgency: num(urgency), amount: num(alert.amount), alert: alert });
    }

    /* 1) المخزون: خلص أو تحت الحد */
    arr(book.items).forEach(function (it) {
      if (!it || !it.id) return;
      var min = num(it.min);
      /* الطقم: الفيزيكي بيتحسب من مكوناته (setWholeAvailable)، مش صفر */
      var isSet = GMlib.isSet && GMlib.isSet(it);
      var phys = isSet && GMlib.setWholeAvailable ? r2(GMlib.setWholeAvailable(book, it.id)) : r2(GMlib.physical(book, it.id));
      var avail = r2(GMlib.available(book, it.id));
      var moved = arr(book.moves).some(function (m) { return m && m.itemId === it.id; });
      var name = str(it.name) || ('صنف ' + it.id);
      if (phys <= 0) {
        if (!moved && !(min > 0)) return;                 /* صنف لسه مااتعاملش — مش «خلص» */
        add('danger', BAND.danger.outOfStock, Math.min(999, Math.abs(phys) * 10 + 1), {
          id: 'item:' + it.id, level: 'danger', title: 'الصنف خلص من المخزن',
          detail: name + ' — على المخزن ' + fmt(phys) + '، المتاح ' + fmt(avail) +
            (min > 0 ? '، وحد الطلب ' + fmt(min) : ''),
          refType: 'item', refId: it.id, amount: 0
        });
        return;
      }
      if (min > 0 && avail <= min) {
        add('warn', BAND.warn.belowMin, Math.min(999, Math.round(((min - avail) / min) * 100)), {
          id: 'item:' + it.id, level: 'warn', title: 'الصنف تحت حد الطلب',
          detail: name + ' — المتاح ' + fmt(avail) + ' وحد الطلب ' + fmt(min) + '، اطلب ' + fmt(min - avail),
          refType: 'item', refId: it.id, amount: 0
        });
      }
    });

    /* 2) الأطراف: متأخرات عميل ومستحق مورد */
    arr(book.partners).forEach(function (p) {
      if (!p || !p.id) return;
      var items = openItemsFor(book, p, today);
      var name = str(p.name) || ('طرف ' + p.id);

      if (p.kind !== 'supplier') {
        var late = items.filter(function (c) { return c.daysLate > overdueDays; });
        if (!late.length) return;
        var sum = 0, maxLate = 0, oldest = '';
        late.forEach(function (c) {
          sum = r2(sum + c.remaining);
          if (c.daysLate > maxLate) maxLate = c.daysLate;
          if (!oldest || c.dueDate < oldest) oldest = c.dueDate;
        });
        add('danger', BAND.danger.customerOverdue, Math.min(999, maxLate), {
          id: 'customer:' + p.id, level: 'danger', title: 'متأخرات على عميل',
          detail: name + ' — ' + money(sum) + ' متأخر أقدمها ' + maxLate + ' يوم (استحقاق ' + oldest + ')' +
            ' — ' + late.length + ' مستند',
          refType: 'partner', refId: p.id, amount: sum
        });
        return;
      }

      var soon = items.filter(function (c) { return c.daysLate >= -dueSoonDays; });
      if (!soon.length) return;
      var s2 = 0, maxLate2 = -99999, oldest2 = '', overdue = false;
      soon.forEach(function (c) {
        s2 = r2(s2 + c.remaining);
        if (c.daysLate > maxLate2) maxLate2 = c.daysLate;
        if (!oldest2 || c.dueDate < oldest2) oldest2 = c.dueDate;
        if (c.daysLate > 0) overdue = true;
      });
      var when = maxLate2 > 0 ? ('فات استحقاقه ' + maxLate2 + ' يوم (استحقاق ' + oldest2 + ')')
        : (maxLate2 === 0 ? 'استحقاقه النهاردة (' + oldest2 + ')'
          : 'استحقاقه بعد ' + (-maxLate2) + ' يوم (' + oldest2 + ')');
      add(overdue ? 'warn' : 'info', overdue ? BAND.warn.supplierOverdue : BAND.info.supplierSoon,
        Math.min(999, Math.abs(maxLate2)), {
          id: 'supplier:' + p.id, level: overdue ? 'warn' : 'info',
          title: overdue ? 'مستحق لمورد فات استحقاقه' : ('مستحق لمورد خلال ' + dueSoonDays + ' يوم'),
          detail: name + ' — ' + money(s2) + ' ' + when + ' — ' + soon.length + ' مستند',
          refType: 'partner', refId: p.id, amount: s2
        });
    });

    /* 3) الخزائن: رصيد سالب */
    arr(book.accounts).forEach(function (a) {
      if (!a || !a.id) return;
      var bal = r2(GMlib.accountBalance(book, a.id));
      if (bal >= -0.004) return;
      add('danger', BAND.danger.negativeAccount, Math.min(999, Math.round(Math.abs(bal))), {
        id: 'account:' + a.id, level: 'danger', title: 'خزنة رصيدها سالب',
        detail: (str(a.name) || ('حساب ' + a.id)) + ' — الرصيد ' + money(bal) + '، لازم يتغطى أو يتظبط',
        refType: 'account', refId: a.id, amount: bal
      });
    });

    /* 4) الشيكات الصادرة (لو الدفتر فيه شيكات) */
    arr(book.cheques).forEach(function (c) {
      if (!c || c.dir !== 'out') return;
      if (c.status !== 'wallet' && c.status !== 'deposited') return;   /* المحصل والمرتجع والملغي مش مستحقين */
      if (!isDate(c.dueDate)) return;
      var left = daysBetween(today, c.dueDate);                        /* موجب = لسه */
      if (left > chequeDays) return;
      var overdueC = left < 0;
      var amount = r2(c.amount);
      var cur = str(c.currency);
      var baseCur = str((book.meta && book.meta.currency) || 'EGP').toUpperCase();
      add(overdueC ? 'danger' : 'warn', overdueC ? BAND.danger.chequeOverdue : BAND.warn.chequeSoon,
        Math.min(999, Math.abs(left)), {
          id: 'cheque:' + c.id, level: overdueC ? 'danger' : 'warn',
          title: overdueC ? 'شيك صادر فات استحقاقه' : 'شيك صادر مستحق قريب',
          detail: str(c.no) + ' — ' + str(c.bank) + ' رقم ' + str(c.number) +
            (c.partnerName ? ' — ' + str(c.partnerName) : '') + ' — ' + money(amount) +
            (cur && cur.toUpperCase() !== baseCur ? ' ' + cur : '') + ' — ' +
            (overdueC ? ('فات استحقاقه ' + (-left) + ' يوم') : (left === 0 ? 'استحقاقه النهاردة' : ('باقي ' + left + ' يوم'))) +
            ' (' + c.dueDate + ')',
          refType: 'cheque', refId: c.id, amount: amount
        });
    });

    /* 5) صفقات الشريك السريع المفتوحة القديمة */
    arr(book.fastDeals).forEach(function (d) {
      if (!d || d.status !== 'open' || !isDate(d.date)) return;
      var age = daysBetween(d.date, today);
      if (age <= staleDays) return;
      add('warn', BAND.warn.staleDeal, Math.min(999, age), {
        id: 'deal:' + d.id, level: 'warn', title: 'صفقة شريك سريع مفتوحة بقالها كتير',
        detail: str(d.no) + (d.partnerName ? ' — ' + str(d.partnerName) : '') + ' — رأس المال ' +
          money(d.capital) + ' — مفتوحة من ' + age + ' يوم (' + d.date + ')',
        refType: 'deal', refId: d.id, amount: r2(d.capital)
      });
    });

    /* 6) مستندات واقفة من غير ترحيل */
    arr(book.docs).forEach(function (d) {
      if (!d || d.reversed) return;
      if (DOC_OPEN_KINDS.indexOf(d.kind) < 0) return;
      if (DOC_OPEN_STATUS.indexOf(str(d.status)) < 0) return;
      if (!isDate(d.date)) return;
      var age2 = daysBetween(d.date, today);
      if (age2 <= staleDays) return;
      var pn = '';
      if (d.partnerId) {
        var pp = arr(book.partners).filter(function (x) { return x && x.id === d.partnerId; })[0];
        pn = pp ? str(pp.name) : '';
      }
      add('info', BAND.warn.staleDoc, Math.min(999, age2), {
        id: 'doc:' + d.id, level: 'info', title: 'مستند مفتوح من غير ترحيل',
        detail: kindAr(d.kind) + ' ' + str(d.no) + (pn ? ' — ' + pn : '') + ' — ' + money(GMlib.docTotal(d)) +
          ' — مفتوح من ' + age2 + ' يوم (' + d.date + ')',
        refType: 'doc', refId: d.id, amount: r2(GMlib.docTotal(d))
      });
    });

    /* 7) المدقق الداخلي: أي فرق بيتحول تنبيه danger
       استثناء واحد معروف: أمر التشغيل اللي لسه مفتوح مالوش حركة مخزون لحد ما يتقفل،
       ومدقق audit.js بيحسبه «مستند مفيهوش حركة». ده مش فرق في الدفتر، فالتنبيه بيتشال
       لو كل الملاحظات في الفحص ده أوامر تشغيل مفتوحة. أول ما الأمر يتقفل (أو يكون فيه
       فرق تاني) التنبيه بيرجع عادي. */
    if (auditLib() && o.audit !== false) {
      var rep = null;
      try { rep = auditLib().run(book); } catch (e) { rep = null; }
      if (rep && rep.checks instanceof Array) {
        var openPR = {};
        arr(book.docs).forEach(function (d) {
          if (d && d.kind === 'production' && !d.reversed && str(d.status) !== 'done' && str(d.no)) openPR[str(d.no)] = 1;
        });
        rep.checks.forEach(function (c) {
          if (!c || c.ok) return;
          if (c.id === 'moves' && c.bad instanceof Array && c.bad.length) {
            var real = c.bad.filter(function (b) { return !(b && b.doc && openPR[str(b.doc)]); });
            if (!real.length) return;
          }
          add('danger', BAND.danger.audit, 0, {
            id: 'audit:' + c.id, level: 'danger', title: 'فرق في المدقق: ' + str(c.title),
            detail: str(c.detail) || 'المدقق لقى فرق في الدفتر',
            refType: 'audit', refId: c.id, amount: 0
          });
        });
      }
    }

    rows.sort(function (a, b) {
      if (a.rank !== b.rank) return a.rank - b.rank;
      if (a.band !== b.band) return b.band - a.band;
      if (a.urgency !== b.urgency) return b.urgency - a.urgency;
      var aa = Math.abs(a.amount), bb = Math.abs(b.amount);
      if (aa !== bb) return bb - aa;
      return a.alert.id < b.alert.id ? -1 : (a.alert.id > b.alert.id ? 1 : 0);
    });

    return rows.map(function (r) {
      var a = r.alert;
      return {
        id: a.id, level: a.level, title: a.title, detail: a.detail,
        refType: a.refType, refId: a.refId, amount: a.amount
      };
    });
  }

  return {
    computeAlerts: computeAlerts,
    DEFAULTS: DEFAULTS,
    LEVEL_RANK: LEVEL_RANK,
    addDays: addDays, daysBetween: daysBetween, isDate: isDate
  };
})();
if (typeof module !== 'undefined') module.exports = ALERTS;
