/* GHONEIM METAL — التقارير التحليلية (ملف مستقل)
   أعمار الديون • حد الائتمان • الكاش المتاح فعليًا • الهامش المتوقع قبل البيع.

   القواعد اللي الملف ده ماشي عليها:
   - كل الدوال نقية (pure): بتاخد db وبترجّع نتيجة، ومابتلمسش db ولا أي مستند ولا بتحفظ حاجة.
   - مفيش حالة داخلية: مفيش عدّاد ولا كاش ولا تاريخ بيتسجل لوحده — التاريخ بييجي من opts.asOf
     وإلا بياخد تاريخ النهاردة (زي GM.today).
   - الأرقام كلها من مستندات db.docs بنفس معادلة logic.js (GM.docTotal) عشان التقارير
     ماتختلفش مع الشاشات: مجموع أعمار ديون أي طرف لازم يساوي GM.partnerBalance بتاعه.
   - مفيش تعديل على index.html ولا app.js ولا logic.js.

   التوقيعات:
     ANALYTICS.agingReport(db, {asOf, termsDays})                  تقرير العملاء والموردين
     ANALYTICS.agingFor(db, partnerId, {asOf, termsDays})           طرف واحد
     ANALYTICS.creditCheck(db, partnerId, amount, limit, opts)      هل البيع مسموح
     ANALYTICS.availableCash(db, {asOf, horizonDays, cheques})      الكاش المتاح بعد الالتزامات
     ANALYTICS.marginPreview(db, itemId, qty, price, {whId, unitName})  الهامش قبل البيع
*/
var ANALYTICS = (function () {
  var GM = (typeof require === 'function' && typeof module !== 'undefined') ? require('./logic.js')
    : (typeof window !== 'undefined' ? window.GM : null);

  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }

  /* ---------- تواريخ: الحساب كله بالأيام بس (YYYY-MM-DD) من غير توقيت ولا ساعة ---------- */
  function dayOf(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''));
    if (!m) return null;
    return Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000);
  }
  /* الفرق بين تاريخين بالأيام: موجب = a بعد b */
  function dayDiff(a, b) {
    var x = dayOf(a), y = dayOf(b);
    if (x == null || y == null) return null;
    return x - y;
  }
  function addDays(s, n) {
    var d = dayOf(s);
    if (d == null) return s;
    return new Date((d + Math.round(num(n))) * 86400000).toISOString().slice(0, 10);
  }
  function todayStr() { return new Date().toISOString().slice(0, 10); }

  /* ---------- أعمار الديون ----------
     الأقسام بتتحسب على «كام يوم فات من تاريخ الاستحقاق»:
       current  = لسه مااستحقش (الاستحقاق بعد asOf)
       b0_30    = مستحق من 0 لـ 30 يوم
       b31_60 / b61_90 / b90plus = اللي بعدهم
     تاريخ الاستحقاق = d.dueDate لو المستند فيه تاريخ استحقاق، وإلا تاريخ المستند + مدة السداد
     (termsDays: من الطرف نفسه partner.termsDays / partner.creditDays، وإلا من opts.termsDays، وإلا صفر). */
  var BUCKETS = ['current', 'b0_30', 'b31_60', 'b61_90', 'b90plus'];
  function bucketOf(daysLate) {
    var d = num(daysLate);
    if (d < 0) return 'current';
    if (d <= 30) return 'b0_30';
    if (d <= 60) return 'b31_60';
    if (d <= 90) return 'b61_90';
    return 'b90plus';
  }

  /* المستند المعكوس بس هو اللي بيتشال — نفس قاعدة logic.js (partnerBalance).
     البرنامج مابيستخدمش حالة «ملغي»؛ أي حالة تانية مالهاش تأثير على الرصيد فمالهاش تأثير هنا. */
  function isDead(d) { return !d || !!d.reversed; }
  function docAmount(d) { return r2(GM.docTotal(d)); }

  /* مساهمة المستند في رصيد الطرف — نفس معادلة partnerBalance في logic.js حرفيًا.
     موجب = بيزوّد اللي على الطرف (فلوسه في ذمته)، سالب = بينقصه. */
  function contribution(d) {
    var t = docAmount(d);
    if (d.kind === 'grn') return -t;                                  /* استلام من مورد = علينا */
    if (d.kind === 'invoice') return t;                               /* فاتورة بيع = على العميل */
    if (d.kind === 'receipt') return -t;                              /* تحصيل من عميل */
    if (d.kind === 'payment') return t;                               /* دفعة لمورد */
    if (d.kind === 'ret') return d.dir === 'out' ? t : -t;            /* مرتجع لمورد / مرتجع عميل */
    return 0;
  }
  /* اتجاه الحساب: العميل إحنا بنطالبه، المورد إحنا اللي بنطالبه بالعكس */
  function orientationOf(p) { return (p && p.kind === 'supplier') ? 'supplier' : 'customer'; }

  /* بنفصل مستندات الطرف لمستحقات (charges) وتسديدات (credits) بالاتجاه الصح */
  function openItemsFor(db, partner) {
    var side = orientationOf(partner), charges = [], credits = [];
    (db.docs || []).forEach(function (d) {
      if (isDead(d)) return;
      if (d.partnerId !== partner.id) return;
      var c = contribution(d);
      if (!c) return;
      var owed = side === 'supplier' ? -c : c;   /* موجب = مستحق على الطرف */
      if (owed > 0) {
        charges.push({ docId: d.id, no: d.no || '', kind: d.kind, date: d.date || '',
          dueDate: d.dueDate || '', amount: r2(owed), paid: 0, remaining: 0, daysLate: 0, bucket: 'current' });
      } else if (owed < 0) {
        credits.push({ docId: d.id, no: d.no || '', date: d.date || '', ref: d.ref || '', amount: r2(-owed) });
      }
    });
    return { charges: charges, credits: credits };
  }

  function byDate(a, b) {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (a.no !== b.no) return a.no < b.no ? -1 : 1;
    return 0;
  }

  /* السداد FIFO: الأقدم بيتسدد الأول.
     لو التحصيل/الدفعة مكتوب عليها رقم مستند (ref = رقم الفاتورة أو الاستلام) بتتحسب على
     المستند ده الأول، والباقي بيكمّل على الأقدم. أي زيادة بتفضل دفعة مقدمة (advance). */
  function allocate(charges, credits) {
    charges.sort(byDate);
    charges.forEach(function (c) { c.remaining = c.amount; c.paid = 0; });
    credits.sort(byDate);
    var advance = 0;
    credits.forEach(function (cr) {
      var left = cr.amount, i, j;
      if (cr.ref) {
        for (i = 0; i < charges.length; i++) {
          if (charges[i].no !== cr.ref || charges[i].remaining <= 1e-9) continue;
          var t1 = Math.min(charges[i].remaining, left);
          charges[i].remaining = r2(charges[i].remaining - t1);
          charges[i].paid = r2(charges[i].paid + t1);
          left = r2(left - t1);
          break;
        }
      }
      for (j = 0; j < charges.length && left > 1e-9; j++) {
        if (charges[j].remaining <= 1e-9) continue;
        var t2 = Math.min(charges[j].remaining, left);
        charges[j].remaining = r2(charges[j].remaining - t2);
        charges[j].paid = r2(charges[j].paid + t2);
        left = r2(left - t2);
      }
      if (left > 1e-9) advance = r2(advance + left);
    });
    return advance;
  }

  function termsFor(partner, opts) {
    var v = null;
    if (partner) {
      if (partner.termsDays != null && partner.termsDays !== '') v = partner.termsDays;
      else if (partner.creditDays != null && partner.creditDays !== '') v = partner.creditDays;
    }
    if (v == null) v = (opts && opts.termsDays != null) ? opts.termsDays : 0;
    v = num(v);
    return v > 0 ? Math.round(v) : 0;
  }

  function emptyRow(p, asOf, terms) {
    return {
      id: p.id, name: p.name || '', kind: p.kind || '', side: orientationOf(p),
      asOf: asOf, termsDays: terms,
      total: 0, current: 0, b0_30: 0, b31_60: 0, b61_90: 0, b90plus: 0, overdue: 0,
      advance: 0, oldestDueDate: '', maxDaysLate: 0, items: []
    };
  }

  /* أعمار ديون طرف واحد */
  function agingFor(db, partnerId, opts) {
    var o = opts || {};
    var asOf = o.asOf || todayStr();
    var p = (db.partners || []).filter(function (x) { return x.id === partnerId; })[0];
    if (!p) return { error: 'الطرف مش موجود', partnerId: partnerId, asOf: asOf };
    var terms = termsFor(p, o);
    var got = openItemsFor(db, p);
    var row = emptyRow(p, asOf, terms);
    row.advance = allocate(got.charges, got.credits);
    got.charges.forEach(function (c) {
      if (c.remaining <= 0.004) return;                  /* اتسدد بالكامل — مش مديونية */
      if (!c.dueDate) c.dueDate = c.date ? addDays(c.date, terms) : asOf;
      c.daysLate = num(dayDiff(asOf, c.dueDate));
      c.bucket = bucketOf(c.daysLate);
      row[c.bucket] = r2(row[c.bucket] + c.remaining);
      row.total = r2(row.total + c.remaining);
      if (c.daysLate > row.maxDaysLate) { row.maxDaysLate = c.daysLate; row.oldestDueDate = c.dueDate; }
      row.items.push({ no: c.no, kind: c.kind, docId: c.docId, date: c.date, dueDate: c.dueDate,
        amount: c.amount, paid: c.paid, remaining: c.remaining, daysLate: c.daysLate, bucket: c.bucket });
    });
    row.overdue = r2(row.total - row.current);
    row.items.sort(byDate);
    return row;
  }

  function emptyTotals() {
    return { count: 0, total: 0, current: 0, b0_30: 0, b31_60: 0, b61_90: 0, b90plus: 0, overdue: 0, advance: 0 };
  }
  function addToTotals(t, row) {
    t.count += 1;
    t.total = r2(t.total + row.total);
    t.current = r2(t.current + row.current);
    t.b0_30 = r2(t.b0_30 + row.b0_30);
    t.b31_60 = r2(t.b31_60 + row.b31_60);
    t.b61_90 = r2(t.b61_90 + row.b61_90);
    t.b90plus = r2(t.b90plus + row.b90plus);
    t.overdue = r2(t.overdue + row.overdue);
    t.advance = r2(t.advance + row.advance);
  }

  /* التقرير الكامل: العملاء والموردين منفصلين، والطرف اللي مالهوش أي حركة مابيظهرش */
  function agingReport(db, opts) {
    var o = opts || {};
    var asOf = o.asOf || todayStr();
    var customers = [], suppliers = [], tc = emptyTotals(), ts = emptyTotals();
    (db.partners || []).forEach(function (p) {
      var row = agingFor(db, p.id, { asOf: asOf, termsDays: o.termsDays });
      if (row.error) return;
      if (!row.items.length && !(row.advance > 0)) return;
      if (row.side === 'supplier') { suppliers.push(row); addToTotals(ts, row); }
      else { customers.push(row); addToTotals(tc, row); }
    });
    customers.sort(function (a, b) { return b.total - a.total || b.overdue - a.overdue; });
    suppliers.sort(function (a, b) { return b.total - a.total || b.overdue - a.overdue; });
    return { asOf: asOf, customers: customers, suppliers: suppliers, totals: { customers: tc, suppliers: ts } };
  }

  /* ---------- حد الائتمان ----------
     المستخدم من الحد = اللي على العميل فعلاً (المستحق المفتوح). لو عنده دفعة مقدمة بيقل،
     ومابيبقاش سالب. البيع مسموح لو الطلب في حدود المتبقي، و(اختياري) لو ماعليهوش متأخرات
     أقدم من overdueBlockDays. */
  function creditCheck(db, partnerId, amount, limit, opts) {
    var o = opts || {};
    var asOf = o.asOf || todayStr();
    var row = agingFor(db, partnerId, { asOf: asOf, termsDays: o.termsDays });
    if (row.error) return { allowed: false, error: row.error, partnerId: partnerId, asOf: asOf };
    var lim = num((limit && typeof limit === 'object') ? limit.limit : limit);
    var amt = r2(num(amount));
    var used = r2(Math.max(0, row.total - row.advance));
    var available = r2(lim - used);
    var exceeded = amt > available + 1e-9;
    var blockDays = (o.overdueBlockDays != null) ? num(o.overdueBlockDays) : null;
    var blockedByOverdue = blockDays != null && row.overdue > 0 && row.maxDaysLate > blockDays;
    var allowed = !exceeded && !blockedByOverdue;
    var reason = '';
    if (blockedByOverdue) {
      reason = 'عليه متأخرات ' + r2(row.overdue) + ' ج.م، أقدمها ' + row.maxDaysLate + ' يوم — البيع موقوف لحد ما يسدد';
    } else if (exceeded) {
      reason = 'الطلب ' + amt + ' ج.م والمتبقي من الحد ' + Math.max(0, available) + ' ج.م — زيادة ' + r2(amt - available) + ' ج.م';
    }
    return {
      allowed: allowed, partnerId: partnerId, partnerName: row.name,
      limit: lim, used: used, available: available, amount: amt, after: r2(used + amt),
      exceeded: exceeded, overBy: exceeded ? r2(amt - available) : 0,
      overdue: row.overdue, maxDaysLate: row.maxDaysLate,
      blockedByOverdue: !!blockedByOverdue, advance: row.advance, reason: reason
    };
  }

  /* ---------- الكاش المتاح فعليًا ----------
     أرصدة الخزن والبنوك، ناقص الالتزامات القريبة: الشيكات الصادرة المستحقة خلال المدة
     (شيك مدفوع أو ملغي مابيتحسبش)، ومستحقات الموردين اللي استحقت أو هتستحق خلال المدة.

     شكل الشيك اللي الدالة بتستناه (نفس الشكل اللي وحدة الشيكات بتطلّعه):
       {
         dueDate: 'YYYY-MM-DD',        تاريخ استحقاق الشيك (لو مفيش، بياخد date)
         direction: 'out' | 'in',      out = شيك صادر مننا (التزام علينا) | in = شيك مستلم من عميل
         amount: 12000,                قيمة الشيك
         status: 'open' | 'paid' | 'cancelled'
       }
     الشيك الصادر بحالة open هو اللي بيتحسب التزام. الشيك المستلم (direction 'in') مش التزام،
     فمابيتخصمش من الكاش (بيترجع في cheques.received كعدد وقيمة لو حبيت تعرضه).
     الشيك اللي مكتوب عليه status مختلف عن open (paid / cancelled) مابيتحسبش.
     لو direction مش مكتوب، بيتعامل على إنه صادر ('out') — الشيكات اللي في opts.cheques المفروض كلها صادرة.
     لو الشيكات مش متسجلة في db.cheques، بتمررها في opts.cheques بنفس الشكل. */
  function chequeList(db, opts) {
    var src = (opts && opts.cheques) ? opts.cheques : (db.cheques || []);
    return (src || []).filter(function (c) {
      if (!c) return false;
      var st = String(c.status || 'open').toLowerCase();
      return !(st === 'paid' || st === 'cancelled' || st === 'void' || st === 'reversed');
    }).map(function (c) {
      return {
        no: c.no || '', date: c.dueDate || c.date || '', amount: r2(num(c.amount)),
        status: String(c.status || 'open').toLowerCase(),
        direction: (String(c.direction || 'out').toLowerCase() === 'in') ? 'in' : 'out'
      };
    });
  }

  function availableCash(db, opts) {
    var o = opts || {};
    var asOf = o.asOf || todayStr();
    var horizon = (o.horizonDays != null) ? num(o.horizonDays) : 30;
    var accounts = [], cash = 0, bank = 0;
    (db.accounts || []).forEach(function (a) {
      var b = r2(GM.accountBalance(db, a.id));
      var kind = a.kind === 'bank' ? 'bank' : 'cash';
      if (kind === 'cash') cash = r2(cash + b); else bank = r2(bank + b);
      accounts.push({ id: a.id, name: a.name || '', kind: kind, balance: b });
    });
    var total = r2(cash + bank);

    var all = chequeList(db, o);
    var cheques = all.filter(function (c) {
      if (c.direction !== 'out') return false;          /* المستلم مش التزام علينا */
      if (!c.date) return false;
      return dayDiff(c.date, asOf) <= horizon;          /* مستحقة خلال المدة أو فاتت ولسه ماتدفعتش */
    });
    var received = all.filter(function (c) { return c.direction === 'in' && c.date && dayDiff(c.date, asOf) <= horizon; });
    var chequeTotal = 0, receivedTotal = 0;
    cheques.forEach(function (c) { chequeTotal = r2(chequeTotal + c.amount); });
    received.forEach(function (c) { receivedTotal = r2(receivedTotal + c.amount); });

    var rep = agingReport(db, { asOf: asOf, termsDays: o.termsDays });
    var supplierDue = 0, supplierAll = 0, items = [];
    rep.suppliers.forEach(function (row) {
      row.items.forEach(function (it) {
        supplierAll = r2(supplierAll + it.remaining);
        if (dayDiff(it.dueDate, asOf) <= horizon) {
          supplierDue = r2(supplierDue + it.remaining);
          items.push({ partnerId: row.id, partnerName: row.name, no: it.no, dueDate: it.dueDate, amount: it.remaining });
        }
      });
    });

    var commitments = r2(chequeTotal + supplierDue);
    return {
      asOf: asOf, horizonDays: horizon,
      cash: cash, bank: bank, total: total, accounts: accounts,
      cheques: { count: cheques.length, total: chequeTotal, items: cheques,
        received: { count: received.length, total: receivedTotal, items: received } },
      suppliers: { due: supplierDue, all: supplierAll, items: items },
      commitments: commitments,
      available: r2(total - commitments)
    };
  }

  /* ---------- الهامش المتوقع قبل البيع ----------
     التكلفة FIFO من لوطات المخزن نفسه (زي whLots في logic.js): الكمية بتتاكل من أقدم لوط.
     لو الرصيد مكفّيش، الباقي بيتكلف بآخر تكلفة معروفة وبيتعلّم (insufficient + shortQty). */
  function marginPreview(db, itemId, qty, price, opts) {
    var o = opts || {};
    var it = (db.items || []).filter(function (x) { return x.id === itemId; })[0] || null;
    if (!it) return { error: 'الصنف مش موجود', itemId: itemId };
    var whId = o.whId;
    if (whId == null) whId = ((db.whs || [])[0] || {}).id || 'w1';
    var factor = o.unitName ? (num(GM.factorFor(it, o.unitName)) || 1) : 1;
    var q = num(qty), baseQty = r2(q * factor), p = num(price);
    var L = (GM.whLots(db, itemId, whId) || []).map(function (l) { return { qty: num(l.qty), cost: num(l.cost) }; });
    var need = baseQty, cost = 0, covered = 0, shortQty = 0, i;
    for (i = 0; i < L.length && need > 1e-9; i++) {
      if (L[i].qty <= 1e-9) continue;
      var take = Math.min(L[i].qty, need);
      cost += take * L[i].cost;
      covered += take;
      need -= take;
    }
    if (need > 1e-9) {
      var lastCost = L.length ? L[L.length - 1].cost : num(it.cost);
      cost += need * lastCost;
      shortQty = need;
    }
    cost = r2(cost);
    /* السعر بالوحدة اللي بتتباع (قطعة أو طقم)، فالإيراد = الكمية × السعر مش الكمية الأساسية × السعر */
    var revenue = r2(q * p);
    var margin = r2(revenue - cost);
    var unitCost = baseQty > 1e-9 ? r2(cost / baseQty) : 0;      /* تكلفة الوحدة الأساسية */
    var costPerSaleUnit = q > 1e-9 ? r2(cost / q) : 0;            /* تكلفة الوحدة المسعّرة */
    var stock = 0;
    L.forEach(function (l) { stock = r2(stock + l.qty); });
    return {
      itemId: itemId, itemName: it.name || '', whId: whId,
      unitName: o.unitName || '', qty: q, factor: factor, baseQty: baseQty,
      price: p, revenue: revenue, cost: cost, unitCost: unitCost, costPerSaleUnit: costPerSaleUnit,
      margin: margin, marginPct: revenue > 1e-9 ? r2(margin / revenue * 100) : 0,
      breakEvenPrice: costPerSaleUnit,
      stockQty: stock, covered: r2(covered), shortQty: r2(shortQty),
      insufficient: shortQty > 1e-9
    };
  }

  return {
    agingReport: agingReport, agingFor: agingFor, creditCheck: creditCheck,
    availableCash: availableCash, marginPreview: marginPreview,
    bucketOf: bucketOf, dayDiff: dayDiff, addDays: addDays, termsFor: termsFor,
    contribution: contribution, BUCKETS: BUCKETS
  };
})();
if (typeof module !== 'undefined') module.exports = ANALYTICS;
