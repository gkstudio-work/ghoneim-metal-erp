/* GHONEIM METAL — core logic (no DOM). Everything derives from moves + docs. */
var GM = (function () {
  function uid(p) { return (p || 'x') + Math.random().toString(36).slice(2, 9); }
  function today() { return new Date().toISOString().slice(0, 10); }
  function fmt(n) {
    if (n === null || n === undefined || isNaN(n)) n = 0;
    var neg = n < 0, a = Math.abs(Number(n));
    var s = (Math.round(a * 100) / 100).toFixed(2).split('.');
    var ip = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + (s[1] === '00' ? ip : ip + '.' + s[1]);
  }
  function money(n) { return fmt(n) + ' ج.م'; }

  function emptyDB(startDate) {
    var d = {
      v: 1,
      meta: { company: 'GHONEIM METAL', startDate: startDate || today() },
      items: [], whs: [{ id: 'w1', name: 'المخزن الرئيسي' }],
      partners: [], accounts: [{ id: 'a1', name: 'الخزنة', kind: 'cash', opening: 0 }],
      docs: [], moves: [], audit: [], users: [], stages: [], assets: [],
      roles: { admin: 'مدير', accountant: 'محاسب', store: 'مخزن', sales: 'مبيعات', dataentry: 'داتا إنتري', viewer: 'قراءة فقط' },
      seq: { PO: 0, GRN: 0, SO: 0, DN: 0, INV: 0, RC: 0, PY: 0, EX: 0, RET: 0, TR: 0, ST: 0, DM: 0, QT: 0, PR: 0, PD: 0, AC: 0 }
    };
    return d;
  }
  /* ترقيم الفواتير: البادئة ورقم البداية بييجوا من إعدادات الشركة لو موجودين */
  function nextNo(db, key) {
    var st = (db.settings || {});
    db.seq[key] = (db.seq[key] || 0) + 1;
    if (key === 'INV' && String(st.invPrefix || '').trim()) {
      var start = Number(st.invStart) || 1;
      return String(st.invPrefix).trim() + '-' + String(start - 1 + db.seq[key]).padStart(5, '0');
    }
    return key + '-' + String(db.seq[key]).padStart(5, '0');
  }

  var ACTOR = '—';
  function setActor(name) { ACTOR = name || '—'; }
  function log(db, action, detail) {
    db.audit.unshift({ ts: new Date().toISOString(), user: ACTOR, action: action, detail: detail || '' });
    if (db.audit.length > 500) db.audit.length = 500;
  }

  /* ---------- derived stock ---------- */
  function physical(db, itemId, whId) {
    return db.moves.reduce(function (s, m) {
      if (m.itemId !== itemId) return s;
      if (whId && m.whId !== whId) return s;
      return s + m.qty;
    }, 0);
  }
  /* الرصيد الباقي بلوطاته: كل صادر بياخد من أقدم وارد (FIFO)، فقيمة المخزون = تكلفة اللي فاضل بس.
     اللوطات بتتحسب لكل مخزن لوحده: اللي في مخزن بيتكلّف بلوطاته هو، مش بمتوسط الشركة كلها. */
  function whLots(db, itemId, whId) {
    var L = [], key = whId || '';
    (db.moves || []).forEach(function (m) {
      if (m.itemId !== itemId) return;
      if ((m.whId || '') !== key) return;
      if (m.qty > 0) { L.push({ qty: m.qty, cost: Number(m.cost) || 0, id: m.id }); return; }
      var need = -m.qty;
      /* عكس مستند: بنلغي اللوط اللي المستند ده عمله هو بالظبط، مش بنصرف من الأقدم. */
      if (m.ofMoveId) {
        var own = null;
        for (var j = 0; j < L.length; j++) { if (L[j].id === m.ofMoveId) { own = L[j]; break; } }
        if (own) {
          var takeOwn = Math.min(own.qty, need);
          own.qty -= takeOwn; need -= takeOwn;
          if (own.qty <= 1e-9) L = L.filter(function (l) { return l !== own; });
        }
      }
      while (need > 1e-9 && L.length) {
        var f = L[0], take = Math.min(f.qty, need);
        f.qty -= take; need -= take;
        if (f.qty <= 1e-9) L.shift();
      }
      if (need > 1e-9) L.push({ qty: -need, cost: Number(m.cost) || 0 });
    });
    return L;
  }
  /* كل لوطات الصنف على كل مخازنه — القيمة والمتوسط بيتحسبوا من دي */
  function lots(db, itemId) {
    var ids = [], seen = {}, out = [];
    (db.moves || []).forEach(function (m) {
      if (m.itemId !== itemId) return;
      var k = m.whId || '';
      if (seen[k]) return;
      seen[k] = 1; ids.push(k);
    });
    ids.forEach(function (id) { whLots(db, itemId, id).forEach(function (l) { out.push({ qty: l.qty, cost: l.cost }); }); });
    return out;
  }
  function whValueFor(db, itemId, whId) {
    return whLots(db, itemId, whId).reduce(function (s, l) { return s + l.qty * l.cost; }, 0);
  }
  function whValue(db, whId) {
    return (db.items || []).reduce(function (s, i) { return s + whValueFor(db, i.id, whId); }, 0);
  }
  function stockValueFor(db, itemId) {
    return lots(db, itemId).reduce(function (s, l) { return s + l.qty * l.cost; }, 0);
  }
  function avgCost(db, itemId) {
    var L = lots(db, itemId);
    var q = L.reduce(function (s, l) { return s + l.qty; }, 0);
    if (q > 1e-9) return L.reduce(function (s, l) { return s + l.qty * l.cost; }, 0) / q;
    var it = db.items.find(function (i) { return i.id === itemId; });
    return it ? (it.cost || 0) : 0;
  }
  /* متوسط تكلفة اللي في مخزن معيّن — لو مفيش رصيد فيه بيرجع لمتوسط الشركة */
  function avgCostIn(db, itemId, whId) {
    var L = whLots(db, itemId, whId);
    var q = L.reduce(function (s, l) { return s + l.qty; }, 0);
    if (q > 1e-9) return L.reduce(function (s, l) { return s + l.qty * l.cost; }, 0) / q;
    return avgCost(db, itemId);
  }
  function openSales(db) {
    return db.docs.filter(function (d) { return d.kind === 'sale' && !d.reversed && (d.status === 'open' || d.status === 'partial' || d.status === 'delivered'); });
  }
  function reserved(db, itemId, exceptDocId) {
    var r = 0;
    openSales(db).forEach(function (d) {
      if (exceptDocId && d.id === exceptDocId) return;
      d.lines.forEach(function (l) {
        var left = Math.max(0, l.qty - (l.delivered || 0));
        if (left <= 0) return;
        expandQty(db, l.itemId, left * lineFactor(db, l)).forEach(function (e) { if (e.itemId === itemId) r += e.qty; });
      });
    });
    return r;
  }
  /* الحجز ممنوع يخلّي المتاح بالسالب: لو الأوامر المفتوحة بتحجز أكتر من الموجود،
     المتاح بيقف عند صفر — والباقي طلب مستني توريد. */
  function available(db, itemId) { return Math.max(0, physical(db, itemId) - reserved(db, itemId)); }
  /* what this document can still take from stock: its own reservation is not held against it */
  function availableFor(db, itemId, docId) { return Math.max(0, physical(db, itemId) - reserved(db, itemId, docId)); }
  function stockValue(db) {
    return db.items.reduce(function (s, it) { return s + stockValueFor(db, it.id); }, 0);
  }

  function qtyName(db, itemId) { var it = db.items.find(function (x) { return x.id === itemId; }); return (it && it.name) ? it.name : ('صنف ' + (itemId || '؟')); }

  /* ---------- derived money ---------- */
  function accountBalance(db, accId) {
    var acc = db.accounts.find(function (a) { return a.id === accId; });
    var b = acc ? (acc.opening || 0) : 0;
    db.docs.forEach(function (d) {
      if (d.reversed) return;
      (d.pay || []).forEach(function (p) { if (p.accountId === accId) b += p.amount; });
    });
    return b;
  }
  /* ---------- رصيد افتتاحي ---------- */
  function openingFor(db, accId) {
    var found = null;
    db.docs.forEach(function (d) {
      if (found || d.reversed || d.kind !== 'opening') return;
      if ((d.pay || []).some(function (p) { return p.accountId === accId; })) found = d;
    });
    return found;
  }
  function addOpening(db, data) {
    var acc = db.accounts.find(function (a) { return a.id === data.accountId; });
    if (!acc) return { error: 'الحساب مش موجود' };
    var amt = Number(data.amount) || 0;
    if (!(amt > 0)) return { error: 'اكتب مبلغ أكبر من صفر' };
    var ex = openingFor(db, acc.id);
    if (ex) return { error: 'فيه رصيد افتتاحي مسجل على ' + acc.name + ' (' + ex.no + ') — اعكسه الأول لو عايز تغيّره' };
    var d = { id: uid('d'), kind: 'opening', no: nextNo(db, 'OB'), date: data.date || today(),
      pay: [{ accountId: acc.id, amount: amt }], note: data.note || '', status: 'posted' };
    db.docs.push(d);
    log(db, 'رصيد افتتاحي', d.no + ' — ' + acc.name + ' ' + amt);
    return { ok: d };
  }
  /* حركات حساب واحد بترتيب التاريخ + الرصيد الجاري */
  function accountLedger(db, accId) {
    var rows = [];
    db.docs.forEach(function (d) {
      if (d.reversed) return;
      (d.pay || []).forEach(function (p) {
        if (p.accountId !== accId) return;
        rows.push({ date: d.date, no: d.no, kind: d.kind, label: d.note || '', amount: p.amount, docId: d.id });
      });
    });
    rows.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.no < b.no ? -1 : 1); });
    var run = 0;
    rows.forEach(function (r) { run += r.amount; r.balance = run; });
    return rows;
  }
  function partnerBalance(db, partnerId) {
    var b = 0;
    db.docs.forEach(function (d) {
      if (d.reversed) return;
      if (d.partnerId !== partnerId) return;
      if (d.kind === 'grn') b -= docTotal(d);
      if (d.kind === 'invoice') b += docTotal(d);
      if (d.kind === 'receipt') b -= docTotal(d);
      if (d.kind === 'payment') b += docTotal(d);
      if (d.kind === 'ret') b += (d.dir === 'out' ? docTotal(d) : -docTotal(d));
    });
    return b; // positive = they owe us ; negative = we owe them
  }
  /* ---------- الضريبة: نسبة الشركة اللي هو بيكتبها، ومفيش نسبة افتراضية ---------- */
  function taxRate(db) {
    var v = (db && db.settings ? db.settings.taxRate : null);
    if (v === '' || v == null) return null;
    var n = Number(v);
    return isFinite(n) && n >= 0 ? n : null;
  }
  function taxInfo(db) {
    var st = (db && db.settings) || {};
    return { rate: taxRate(db), regNo: String(st.taxRegNo || '').trim(), missing: (taxRate(db) == null ? 'نسبة الضريبة مش متسجلة' : '') };
  }
  /* الصنف بيتحسب عليه ضريبة لو عليه علامة «يظهر في فاتورة الضريبة» والنسبة متسجلة */
  function lineTaxRate(db, itemId) {
    var it = (db.items || []).find(function (i) { return i.id === itemId; }) || {};
    var r = taxRate(db);
    return (it.tax && r != null) ? r : 0;
  }
  function netTotal(d) {
    return (d.lines || []).reduce(function (s, l) { return s + ((Number(l.qty) || 0) * (Number(l.price) || 0)); }, 0) + (Number(d.extra) || 0);
  }
  function docTotal(d) {
    return netTotal(d) + (Number(d.taxAmt) || 0);
  }
  /* المبلغ المتحصّل فعلاً على مستند: التحصيلات/الدفعات غير المعكوسة اللي مرجعها رقمه */
  function collectedFor(db, d) {
    if (!d) return 0;
    var kind = (d.kind === 'payment' || d.kind === 'purchase' || d.kind === 'grn') ? 'payment' : 'receipt';
    return db.docs.reduce(function (s, x) {
      if (x.reversed || x.kind !== kind || x.ref !== d.no) return s;
      return s + docTotal(x);
    }, 0);
  }
  function kpis(db, from, to) {
    var inRange = function (d) { return !from || (d.date >= from && d.date <= to); };
    var sales = 0, coll = 0, exp = 0, pay = 0;
    db.docs.forEach(function (d) {
      if (d.reversed || !inRange(d)) return;
      if (d.kind === 'invoice') sales += docTotal(d);
      if (d.kind === 'receipt') coll += docTotal(d);
      if (d.kind === 'payment') pay += docTotal(d);
      if (d.kind === 'expense') exp += docTotal(d);
    });
    var custDue = 0, suppDue = 0, custCredit = 0, suppCredit = 0;
    db.partners.forEach(function (p) {
      var b = partnerBalance(db, p.id);
      if (p.kind === 'customer' && b > 0) custDue += b;
      if (p.kind === 'supplier' && b < 0) suppDue += -b;
      /* الدائن: عميل دفع أكتر من مديونيته (إحنا مديونين له)، أو مورد له رصيد عندنا (لينا) */
      if (p.kind === 'customer' && b < 0) custCredit += -b;
      if (p.kind === 'supplier' && b > 0) suppCredit += b;
    });
    var cash = 0, bank = 0;
    db.accounts.forEach(function (a) {
      var b = accountBalance(db, a.id);
      if (a.kind === 'cash') cash += b; else bank += b;
    });
    return {
      stock: stockValue(db), sales: sales, collections: coll, expenses: exp, payments: pay,
      custDue: custDue, suppDue: suppDue, custCredit: custCredit, suppCredit: suppCredit, cash: cash, bank: bank,
      openSO: openSales(db).length,
      openPO: db.docs.filter(function (d) { return d.kind === 'purchase' && !d.reversed && (d.status === 'open' || d.status === 'partial'); }).length,
      lowStock: db.items.filter(function (i) { var lv0 = Number(i.min) || 0; return lv0 > 0 && available(db, i.id) <= lv0; }).length
    };
  }

  /* ربح الشركة حتى الآن: المبيعات المفوترة − تكلفة البضاعة المبيعة − المصروفات.
     التكلفة بتتاخد من نفس بند أمر البيع اللي اتسلم (cost اللي اتسجل وقت التسليم)، مش تقدير. */
  function coProfit(db) { return profitFor(db, null, null); }
  /* نفس حساب الربح بس بفترة: من/إلى (شاملين). تقرير اليوم بيستخدم الدالة دي نفسها
     عشان رقم الربح في التقرير يطابق شاشة الأرباح بالجنيه. */
  /* تكلفة سطر فاتورة — القاعدة الواحدة اللي كل شاشة وكل مدقق لازم يمشي عليها:
     تكلفة السطر نفسه ← تكلفة سطر أمر البيع اللي الفاتورة جاية منه ← متوسط التكلفة × معامل الوحدة. */
  function lineCost(db, d, l) {
    if (!l) return 0;
    if (l.cost != null && l.cost !== '') return Number(l.cost) || 0;
    var so = (d && d.ref) ? (db.docs || []).filter(function (x) { return x.kind === 'sale' && x.no === d.ref; })[0] : null;
    var sl = so ? (so.lines || []).filter(function (x) { return x.id === l.soLineId; })[0] : null;
    if (sl && sl.cost != null && sl.cost !== '') return Number(sl.cost) || 0;
    return avgCost(db, l.itemId) * lineFactor(db, l);
  }
  function profitFor(db, from, to) {
    var rev = 0, cogs = 0, exp = 0, other = 0;   /* other = إيراد مش من الفواتير (حصة شريك مثلًا) */
    (db.docs || []).forEach(function (d) {
      if (d.reversed) return;
      if (from && String(d.date || '') < String(from)) return;
      if (to && String(d.date || '') > String(to)) return;
      if (d.kind === 'expense') { exp += docTotal(d); return; }
      /* مرتجع العميل بيقلّل الإيراد وتكلفة البضاعة المبيعة مع بعض، بالتكلفة اللي رجعت بيها. */
      if (d.kind === 'ret' && d.dir === 'in') {
        (d.lines || []).forEach(function (l) {
          var q = Number(l.qty) || 0;
          rev -= q * (Number(l.price) || 0);
          cogs -= q * (Number(l.retCost != null ? l.retCost : avgCost(db, l.itemId)) || 0);
        });
        return;
      }
      /* إيراد للشركة (زي حصة الشركة من صفقة شريك): بيدخل الإيراد والربح زي الفاتورة */
      if (d.kind === 'income') { other += docTotal(d); rev += docTotal(d); return; }
      if (d.kind !== 'invoice') return;
      (d.lines || []).forEach(function (l) {
        var q = Number(l.qty) || 0;
        rev += q * (Number(l.price) || 0);
        cogs += q * (Number(lineCost(db, d, l)) || 0);
      });
      rev += Number(d.extra) || 0;
    });
    return { revenue: r2(rev), invoices: r2(rev - other), otherIncome: r2(other), cogs: r2(cogs), expenses: r2(exp), profit: r2(rev - cogs - exp) };
  }

  /* ---------- تتبع مصدر كل رقم (قراءة بس، مابيعدّلش حاجة) ----------
     الأربعة اللي الكابتن بيسأل عنهم: رصيد حساب، رصيد طرف، قيمة مخزون صنف، الربح.
     كل شجرة بترجّع نفس الرقم اللي الشاشة بتعرضه + المستندات والحركات اللي كوّنته. */
  function trace(db, what, id) {
    var out = { what: what, id: id || '', title: '', total: 0, groups: [], note: '' };
    function row(no, date, label, amount, docId) {
      return { no: no || '', date: date || '', label: label || '', amount: r2(amount), docId: docId || '' };
    }
    function sum(rows) { return r2((rows || []).reduce(function (s, x) { return s + (Number(x.amount) || 0); }, 0)); }
    if (what === 'account') {
      var a = id ? (db.accounts || []).filter(function (x) { return x.id === id; })[0] : null;
      if (id && !a) return { error: 'الحساب مش موجود' };
      if (!a) {
        /* كل الخزائن والبنوك — الرقم اللي على لوحة التحكم */
        out.title = 'أرصدة الخزائن والبنوك';
        var tot = 0;
        (db.accounts || []).forEach(function (acc) {
          var b = r2(accountBalance(db, acc.id));
          tot += b;
          var one = trace(db, 'account', acc.id), rowsA = [];
          (one.groups || []).forEach(function (g) {
            (g.rows || []).forEach(function (r) { rowsA.push({ no: r.no, date: r.date, label: r.label, amount: r.amount, docId: r.docId }); });
          });
          out.groups.push({ label: acc.name + (acc.kind === 'bank' ? ' (بنك)' : ' (خزنة)'), subtotal: b, rows: rowsA });
        });
        out.total = r2(tot);
        out.screen = r2((db.accounts || []).reduce(function (s2, acc) { return s2 + accountBalance(db, acc.id); }, 0));
        out.note = 'كل حساب لوحده: الافتتاحي + اللي دخل − اللي خرج.';
        return out;
      }
      out.title = 'رصيد ' + a.name;
      var opening = Number(a.opening) || 0, ins = [], outs = [];
      (db.docs || []).forEach(function (d) {
        if (d.reversed) return;
        (d.pay || []).forEach(function (p) {
          if (p.accountId !== id) return;
          var amt = Number(p.amount) || 0;
          (amt >= 0 ? ins : outs).push(row(d.no, d.date, kindAr(d.kind) + (d.ref ? ' — ' + d.ref : ''), amt, d.id));
        });
      });
      out.groups.push({ label: 'الرصيد الافتتاحي', subtotal: r2(opening), rows: opening ? [row('', '', 'افتتاحي', opening)] : [] });
      out.groups.push({ label: 'داخل (تحصيل / إيراد / تحويل داخل)', subtotal: sum(ins), rows: ins });
      out.groups.push({ label: 'خارج (دفعات / مصروفات / تحويل خارج)', subtotal: sum(outs), rows: outs });
      out.total = r2(opening + sum(ins) + sum(outs));
      out.screen = r2(accountBalance(db, id));
      return out;
    }
    if (what === 'partner') {
      var p = (db.partners || []).filter(function (x) { return x.id === id; })[0];
      if (!p) return { error: 'الطرف مش موجود' };
      out.title = 'رصيد ' + p.name + (p.kind === 'supplier' ? ' (مورد)' : ' (عميل)');
      var g = { invoice: [], grn: [], receipt: [], payment: [], retIn: [], retOut: [] };
      (db.docs || []).forEach(function (d) {
        if (d.reversed || d.partnerId !== id) return;
        var lineSum = (d.lines || []).reduce(function (t, l) { return t + (Number(l.qty) || 0) * (Number(l.price) || 0); }, 0) + (Number(d.extra) || 0) + (Number(d.taxAmt) || 0);
        var paySum = (d.pay || []).reduce(function (t, x) { return t + (Number(x.amount) || 0); }, 0);
        if (d.kind === 'invoice') g.invoice.push(row(d.no, d.date, 'فاتورة بيع', lineSum, d.id));
        else if (d.kind === 'grn') g.grn.push(row(d.no, d.date, 'استلام بضاعة', -lineSum, d.id));
        else if (d.kind === 'receipt') g.receipt.push(row(d.no, d.date, 'تحصيل' + (d.ref ? ' — ' + d.ref : ''), -paySum, d.id));
        else if (d.kind === 'payment') g.payment.push(row(d.no, d.date, 'دفعة له' + (d.ref ? ' — ' + d.ref : ''), -paySum, d.id));
        else if (d.kind === 'ret') (d.dir === 'out' ? g.retOut : g.retIn).push(row(d.no, d.date, d.dir === 'out' ? 'مرتجع مشتريات' : 'مرتجع للعميل (رصيد داين له)', d.dir === 'out' ? lineSum : -lineSum, d.id));
      });
      out.groups.push({ label: 'فواتير بيع (عليه لنا)', subtotal: sum(g.invoice), rows: g.invoice });
      out.groups.push({ label: 'استلام بضاعة (علينا له)', subtotal: sum(g.grn), rows: g.grn });
      out.groups.push({ label: 'تحصيلات دفعها', subtotal: sum(g.receipt), rows: g.receipt });
      out.groups.push({ label: 'دفعات دفعناها له', subtotal: sum(g.payment), rows: g.payment });
      out.groups.push({ label: 'مرتجعات للعميل (رصيد داين له)', subtotal: sum(g.retIn), rows: g.retIn });
      out.groups.push({ label: 'مرتجع مشتريات', subtotal: sum(g.retOut), rows: g.retOut });
      out.total = r2(sum(g.invoice) + sum(g.grn) + sum(g.receipt) + sum(g.payment) + sum(g.retIn) + sum(g.retOut));
      out.screen = r2(partnerBalance(db, id));
      out.note = 'الموجب = عليه لنا، السالب = ليه عندنا.';
      return out;
    }
    if (what === 'stock') {
      var it = id ? (db.items || []).filter(function (x) { return x.id === id; })[0] : null;
      if (id && !it) return { error: 'الصنف مش موجود' };
      if (!it) {
        /* كل المخزون — نفس رقم «تقييم المخزون» على لوحة التحكم */
        out.title = 'قيمة المخزون (FIFO)';
        var rowsAll = (db.items || []).map(function (x) {
          return row('', '', x.name || '', stockValueFor(db, x.id), '');
        }).filter(function (r) { return Math.abs(r.amount) > 0.004; });
        rowsAll.sort(function (x, y) { return Math.abs(y.amount) - Math.abs(x.amount); });
        out.groups.push({ label: 'الأصناف اللي ليها رصيد — كل صنف بلوطاته الباقية', subtotal: sum(rowsAll), rows: rowsAll });
        out.total = r2(stockValue(db));
        out.screen = r2(stockValue(db));
        out.note = 'الصنف اللي مفيش منه رصيد مش ظاهر هنا لأنه صفر. القيمة من اللوطات الباقية بتكلفتها.';
        return out;
      }
      out.title = 'قيمة مخزون ' + it.name;
      var inR = [], outR = [];
      (db.moves || []).forEach(function (m) {
        if (m.itemId !== id) return;
        var q = Number(m.qty) || 0;
        (q >= 0 ? inR : outR).push(row(m.docNo || '', m.date || '', kindAr(m.kind) + ' — ' + fmt(q) + ' × ' + fmt(m.cost), q * (Number(m.cost) || 0), m.docId));
      });
      var lrows = lots(db, id).map(function (l) { return row('', l.date || '', 'لوط باقي ' + fmt(l.qty) + ' × ' + fmt(l.cost), (Number(l.qty) || 0) * (Number(l.cost) || 0), ''); });
      out.groups.push({ label: 'داخل المخزن', subtotal: sum(inR), rows: inR });
      out.groups.push({ label: 'خارج المخزن', subtotal: sum(outR), rows: outR });
      out.groups.push({ label: 'اللوطات الباقية (FIFO) — هي القيمة', subtotal: sum(lrows), rows: lrows });
      out.total = r2(stockValueFor(db, id));
      out.screen = r2(stockValueFor(db, id));
      out.note = 'القيمة بتتحسب من اللوطات الباقية بتكلفتها، مش من آخر سعر شراء.';
      return out;
    }
    if (what === 'profit') {
      out.title = 'الربح';
      var sales = [], cogsR = [], expR = [], otherR = [], retR = [];
      (db.docs || []).forEach(function (d) {
        if (d.reversed) return;
        if (d.kind === 'expense') { expR.push(row(d.no, d.date, 'مصروف' + (d.catName ? ' — ' + d.catName : ''), -docTotal(d), d.id)); return; }
        if (d.kind === 'ret' && d.dir === 'in') {
          var rv = 0, cg = 0;
          (d.lines || []).forEach(function (l) {
            var q = Number(l.qty) || 0;
            rv -= q * (Number(l.price) || 0);
            cg -= q * (Number(l.retCost != null ? l.retCost : avgCost(db, l.itemId)) || 0);
          });
          retR.push(row(d.no, d.date, 'مرتجع عميل (بيقلّل الإيراد والتكلفة)', rv - cg, d.id));
          sales.push(row(d.no, d.date, 'مرتجع — إيراد سالب', rv, d.id));
          cogsR.push(row(d.no, d.date, 'مرتجع — تكلفة سالبة', -cg, d.id));
          return;
        }
        if (d.kind === 'income') { otherR.push(row(d.no, d.date, 'إيراد مش من فاتورة', docTotal(d), d.id)); return; }
        if (d.kind !== 'invoice') return;
        var r2v = 0, c2 = 0;
        (d.lines || []).forEach(function (l) {
          var q = Number(l.qty) || 0;
          r2v += q * (Number(l.price) || 0);
          c2 += q * (Number(lineCost(db, d, l)) || 0);
        });
        r2v += Number(d.extra) || 0;
        sales.push(row(d.no, d.date, 'فاتورة بيع', r2v, d.id));
        cogsR.push(row(d.no, d.date, 'تكلفة البضاعة المبيعة', -c2, d.id));
      });
      out.groups.push({ label: 'إيراد (فواتير + إيراد مش من فاتورة + مرتجعات)', subtotal: r2(sum(sales) + sum(otherR)), rows: sales.concat(otherR) });
      out.groups.push({ label: 'تكلفة البضاعة المبيعة (FIFO)', subtotal: sum(cogsR), rows: cogsR });
      out.groups.push({ label: 'مصروفات', subtotal: sum(expR), rows: expR });
      var pf = profitFor(db, null, null);
      out.total = r2(pf.profit);
      out.screen = r2(coProfit(db).profit);
      out.note = 'الإيراد − التكلفة − المصروفات = الربح. الأرقام دي نفس اللي في شاشة الأرباح.';
      return out;
    }
    if (what === 'avgcost') {
      var ia = (db.items || []).filter(function (x) { return x.id === id; })[0];
      if (!ia) return { error: 'الصنف مش موجود' };
      out.title = 'متوسط تكلفة ' + ia.name;
      out.kind = 'avg';
      var L = lots(db, id);
      var qSum = L.reduce(function (s, l) { return s + (Number(l.qty) || 0); }, 0);
      var valSum = L.reduce(function (s, l) { return s + (Number(l.qty) || 0) * (Number(l.cost) || 0); }, 0);
      var lr = L.map(function (l) {
        return row('', '', 'لوط باقي ' + fmt(l.qty) + ' × ' + fmt(l.cost), (Number(l.qty) || 0) * (Number(l.cost) || 0), '');
      });
      out.groups.push({ label: 'اللوطات الباقية — الرصيد ' + fmt(qSum), subtotal: r2(valSum), rows: lr });
      var zero = L.filter(function (l) { return !(Number(l.cost) > 0) && Math.abs(Number(l.qty) || 0) > 1e-9; });
      if (zero.length) {
        out.groups.push({ label: 'لوطات بتكلفة صفر — بتنزّل المتوسط، محتاجة تصحيح',
          subtotal: 0,
          rows: zero.map(function (l) { return row('', '', 'لوط ' + fmt(l.qty) + ' بتكلفة ' + fmt(l.cost), 0, ''); }) });
      }
      out.total = r2(avgCost(db, id));
      out.screen = r2(avgCost(db, id));
      out.note = 'المتوسط = قيمة اللوطات الباقية (' + fmt(valSum) + ') ÷ الكمية الباقية (' + fmt(qSum) + '). لو فيه لوط بتكلفة صفر، المتوسط بيطلع أقل من الحقيقة.';
      return out;
    }
    if (what === 'whvalue') {
      var w = (db.whs || []).filter(function (x) { return x.id === id; })[0];
      if (!w) return { error: 'المخزن مش موجود' };
      out.title = 'قيمة مخزون ' + w.name;
      var wr = [];
      (db.items || []).forEach(function (it2) {
        var L2 = whLots(db, it2.id, id);
        var q2 = L2.reduce(function (s, l) { return s + (Number(l.qty) || 0); }, 0);
        var v2 = L2.reduce(function (s, l) { return s + (Number(l.qty) || 0) * (Number(l.cost) || 0); }, 0);
        if (Math.abs(q2) < 1e-9 && Math.abs(v2) < 1e-9) return;
        wr.push(row('', '', it2.name + ' — ' + fmt(q2) + ' × متوسط ' + fmt(q2 ? v2 / q2 : 0), v2, ''));
      });
      wr.sort(function (a, b) { return Math.abs(b.amount) - Math.abs(a.amount); });
      out.groups.push({ label: 'أصناف المخزن — كل صنف بلوطاته في المخزن ده', subtotal: sum(wr), rows: wr });
      out.total = r2(whValue(db, id));
      out.screen = r2(whValue(db, id));
      out.note = 'القيمة من لوطات المخزن ده بس، بتكلفتها — مفيش متوسط شركة داخل فيها.';
      return out;
    }
    return { error: 'نوع التتبع مش معروف' };
  }

  /* ---------- payment mode & automatic cash posting ---------- */
  /* defaultPayMode: 'cash' = الفاتورة بتحصّل نفسها على الخزنة | 'credit' = آجل، التحصيل بإيدك
     autoAccount: الحساب اللي بيتحرك تلقائياً (خزنة أو بنك) */
  function settingsOf(db) {
    if (!db.settings) db.settings = {};
    if (!db.settings.defaultPayMode) db.settings.defaultPayMode = 'cash';
    if (!db.settings.autoAccount || !(db.accounts || []).some(function (a) { return a.id === db.settings.autoAccount; })) {
      db.settings.autoAccount = ((db.accounts || [])[0] || {}).id || '';
    }
    return db.settings;
  }
  function autoDocFor(db, sourceId) {
    return db.docs.find(function (d) { return d.auto && d.sourceId === sourceId; }) || null;
  }
  /* creates the real financial document for a cash invoice / cash goods receipt.
     credit documents create nothing: the owner records payments himself. */
  function autoSettle(db, src) {
    var st = settingsOf(db);
    if (!src || src.payMode !== 'cash') return null;
    if (autoDocFor(db, src.id)) return null;               // no double posting
    var amt = docTotal(src);
    if (!(amt > 0)) return null;
    if (!st.autoAccount) return { error: 'مفيش خزنة أو بنك متحدد للتحصيل التلقائي — حدده من الإعدادات أو سجّل الحركة بإيدك.' };
    /* التحصيل التلقائي بيتحصّل الكاش الفعلي بس. الموجب في رصيد الطرف = عليه لنا،
       والسالب = ليه عندنا. لو العميل عنده رصيد داين (مرتجع مثلاً) جزء من الفاتورة
       بيتغطى بالرصيد — مايتحصّلش كاش تاني، وإلا الخزنة تزيد بكاش ماوصلش. */
    /* المستند نقدي = الكاش اتقبض فعلاً وقت البيع/الاستلام، فبيتحصّل بكامل قيمته.
       رصيد داين قديم (مرتجع مثلاً) التزام مستقل علينا ومش سبب يمنع تحصيل كاش
       اتقبض — بس بنكتبه على المستند عشان المالك يشوفه. عشان كده التحصيل التلقائي
       بيدخل بـ advance=true: حارس الزيادة بيتطبق على الإدخال اليدوي بس. */
    var b = partnerBalance(db, src.partnerId);           /* بعد ترحيل المستند */
    var isInv = src.kind === 'invoice';
    var who = isInv ? 'العميل' : 'المورد';
    /* الرصيد اللي كان قبل المستند ده — هو اللي بيوريك إن فيه رصيد داين قديم */
    var before = isInv ? (b - amt) : (b + amt);
    var data = { partnerId: src.partnerId, amount: amt, accountId: st.autoAccount, date: src.date, ref: src.no, auto: true, sourceId: src.id, advance: true };
    var doc = isInv ? addReceipt(db, data) : addPayment(db, data);
    if (!doc || doc.error) return { error: (doc && doc.error) || 'تعذر إنشاء مستند التحصيل التلقائي' };
    var credit = isInv ? (before < -0.005 ? -before : 0) : (before > 0.005 ? before : 0);
    if (credit > 0.005) {
      return { ok: doc, note: 'اتحصّل ' + fmt(amt) + ' كاش بالكامل. ' + who + ' ليه رصيد داين ' + fmt(credit) + ' قبل المستند ده — لسه مستحق له ومحتاج تسوية (رد نقدي أو خصم من فاتورة جاية).' };
    }
    return { ok: doc };
  }

  /* ---------- documents ---------- */
  function addMove(db, m) { db.moves.push(Object.assign({ id: uid('m'), date: today() }, m)); }

  /* every document line gets its own id so two lines of the same item stay separate */
  /* ---------- الوحدات: المخزون بيتحسب بالوحدة الأساسية بس ----------
     الصنف ليه وحدة أساسية (it.unit) والمخزون والتكلفة كلهم بيها.
     وحدات تانية (it.units) ليها معامل: الواحدة منها = كام من الأساسية.
     سطر المستند بيشيل unitName + factor، فالكمية والسعر بالسطر بيدخلوا المخزن × المعامل. */
  function unitsOf(it) {
    var base = ((it && it.unit) || '').trim(), out = [];
    if (base) out.push({ name: base, per: 1, use: 'both', base: true });
    ((it && it.units) || []).forEach(function (u) {
      if (!u || !String(u.name || '').trim()) return;
      var per = Number(u.per) || 0;
      if (!(per > 0)) return;
      var nm = String(u.name).trim();
      if (base && nm === base) return;
      out.push({ name: nm, per: per, use: (u.use === 'buy' || u.use === 'sell') ? u.use : 'both' });
    });
    return out;
  }
  function factorFor(it, unitName) {
    var nm = String(unitName || '').trim();
    var hit = unitsOf(it).filter(function (u) { return u.name === nm; })[0];
    return hit ? (Number(hit.per) || 1) : 1;
  }
  /* المعامل المخزّن على السطر هو المرجع، ولو مش موجود بنجيبه من الصنف */
  function lineFactor(db, l) {
    var f = Number(l && l.factor);
    if (f > 0) return f;
    var it = (db && db.items || []).find(function (i) { return i.id === (l && l.itemId); });
    return factorFor(it, l && l.unitName);
  }
  function baseQty(db, l) { return (Number(l && l.qty) || 0) * lineFactor(db, l); }
  function lineUnit(db, l) {
    if (l && l.unitName) return l.unitName;
    var it = (db && db.items || []).find(function (i) { return i.id === (l && l.itemId); });
    return (it && it.unit) || '';
  }
  /* الوحدة اللي بتتفتح بيها السطر: الشراء بوحدة الشراء، البيع بوحدة البيع */
  function defaultUnit(db, itemId, kind) {
    var it = (db && db.items || []).find(function (i) { return i.id === itemId; }) || {};
    var want = kind === 'purchase' ? 'buy' : 'sell';
    var list = unitsOf(it);
    var hit = list.filter(function (u) { return u.use === want; })[0] || list.filter(function (u) { return u.use === 'both' && !u.base; })[0] || list[0];
    return hit ? { name: hit.name, per: Number(hit.per) || 1 } : { name: '', per: 1 };
  }
  /* فحص السطور قبل أي حفظ: مفيش كمية سالبة، ومفيش سعر وحدة سالب، ومفيش سعر صفر في مستند بيع.
     الهدف إن غلطة كيبورد (١٠٠- بدل ١٠٠) ماتتحولش لبيع بخسارة أو لفاتورة مرحّلة بالسالب. */
  var SELL_KINDS = { sale: 1, quotation: 1, invoice: 1, delivery: 1 };
  function checkLines(lines, kind) {
    var bad = [];
    (lines || []).forEach(function (l, i) {
      var q = Number(l.qty) || 0, p = Number(l.price) || 0;
      var nm = (l && typeof l.itemName === 'string' && l.itemName) ? l.itemName : ('السطر ' + (i + 1));
      if (q < 0) bad.push('الكمية في ' + nm + ' بالسالب (' + fmt(q) + ')');
      if (p < 0) bad.push('سعر الوحدة في ' + nm + ' بالسالب (' + fmt(p) + ')');
      else if (p === 0 && q > 0 && SELL_KINDS[kind]) bad.push('سعر الوحدة في ' + nm + ' صفر — اكتب السعر');
    });
    return bad.length ? bad.join(' — ') : '';
  }
  function normLines(lines) {
    return (lines || []).map(function (l) {
      var f = Number(l.factor);
      return {
        id: l.id || uid('l'), itemId: l.itemId, qty: Number(l.qty) || 0,
        pieces: Number(l.pieces) || 0, type: l.type || '', price: Number(l.price) || 0,
        unitName: l.unitName || '', factor: f > 0 ? f : 1
      };
    });
  }
  /* price of one piece: the product's price for that type wins, else the product's main price */
  /* الأنواع/المقاسات: أسماء وأسعار يكتبها هو على كل صنف — مفيش نوع ثابت في البرنامج */
  function typesOf(it) {
    return ((it && it.types) || []).filter(function (t) { return t && t.name; });
  }
  function partnerPrice(it, kind, partnerId) {
    if (!partnerId || !it) return 0;
    var list = kind === 'purchase' ? (it.vendors || []) : (it.customers || []);
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].partnerId === partnerId && Number(list[i].price)) return Number(list[i].price);
    }
    return 0;
  }
  function priceFor(db, itemId, type, kind, partnerId) {
    var it = db.items.find(function (i) { return i.id === itemId; }) || {};
    if (kind !== 'purchase' && it.isSet && it.priceMode === 'components' && (it.recipe || []).length) {
      return it.recipe.reduce(function (s, r) { return s + (Number(r.qty) || 0) * priceFor(db, r.itemId, r.type || type, 'sale'); }, 0);
    }
    var pp = partnerPrice(it, kind, partnerId);
    if (pp) return pp;
    if (kind === 'purchase') return Number(it.buy || it.cost || 0);
    var ts = typesOf(it);
    for (var i = 0; i < ts.length; i++) if (ts[i].name === type && Number(ts[i].price)) return Number(ts[i].price);
    return Number(it.price || 0);
  }

  /* ---------- الأطقم: المخزون بالقطع، والطقم بيتفكّ لقطع عند التسليم والمرتجع ---------- */
  function isSet(it) { return !!(it && it.isSet && (it.recipe || []).length); }
  function expandQty(db, itemId, qty, depth) {
    var it = db.items.find(function (x) { return x.id === itemId; });
    depth = depth || 0;
    if (!isSet(it) || depth > 3) return [{ itemId: itemId, qty: qty }];
    var out = [];
    it.recipe.forEach(function (r) {
      if (!(Number(r.qty) > 0)) return;
      expandQty(db, r.itemId, qty * Number(r.qty), depth + 1).forEach(function (e) { out.push(e); });
    });
    return out;
  }
  function componentNeed(db, lines) {
    var need = {};
    (lines || []).forEach(function (l) {
      expandQty(db, l.itemId, baseQty(db, l)).forEach(function (e) { need[e.itemId] = (need[e.itemId] || 0) + e.qty; });
    });
    return need;
  }
  function shortOf(db, need, whId) {
    for (var k in need) {
      var ph = physical(db, k, whId);
      if (ph + 1e-9 < need[k]) { var it = db.items.find(function (x) { return x.id === k; }); return { itemId: k, name: it ? it.name : k, have: ph, need: need[k] }; }
    }
    return null;
  }
  function setPhysical(db, itemId) {
    var it = db.items.find(function (x) { return x.id === itemId; });
    if (!isSet(it)) return physical(db, itemId);
    var best = Infinity;
    it.recipe.forEach(function (r) {
      if (!(Number(r.qty) > 0)) return;
      best = Math.min(best, physical(db, r.itemId) / Number(r.qty));
    });
    return best === Infinity ? 0 : Math.max(0, Math.floor(best * 1000) / 1000);
  }
  function setReserved(db, itemId) {
    var it = db.items.find(function (x) { return x.id === itemId; });
    if (!isSet(it)) return reserved(db, itemId);
    var best = Infinity;
    it.recipe.forEach(function (r) {
      if (!(Number(r.qty) > 0)) return;
      best = Math.min(best, reserved(db, r.itemId) / Number(r.qty));
    });
    return best === Infinity ? 0 : Math.max(0, Math.floor(best * 1000) / 1000);
  }
  function setAvailable(db, itemId) {
    var it = db.items.find(function (x) { return x.id === itemId; });
    if (!isSet(it)) return available(db, itemId);
    return Math.max(0, Math.floor((setPhysical(db, itemId) - setReserved(db, itemId)) * 1000) / 1000);
  }
  function setWhole(db, itemId) { return Math.floor(setPhysical(db, itemId) + 1e-9); }
  function setWholeAvailable(db, itemId) { return Math.max(0, Math.floor(setAvailable(db, itemId) + 1e-9)); }
  function setLeftover(db, itemId) {
    var it = db.items.find(function (x) { return x.id === itemId; });
    if (!isSet(it)) return [];
    var whole = setWhole(db, itemId), out = [];
    it.recipe.forEach(function (r) {
      var ci = db.items.find(function (y) { return y.id === r.itemId; });
      var left = physical(db, r.itemId) - whole * Number(r.qty);
      if (left > 1e-9) out.push({ name: ci ? ci.name : r.itemId, qty: left });
    });
    return out;
  }
  function setRecipeBuy(db, itemId) {
    var it = db.items.find(function (x) { return x.id === itemId; });
    if (!isSet(it)) return 0;
    return it.recipe.reduce(function (s, r) { return s + (Number(r.qty) || 0) * priceFor(db, r.itemId, r.type || '', 'purchase'); }, 0);
  }
  function setCost(db, itemId) {
    var it = db.items.find(function (x) { return x.id === itemId; });
    if (!isSet(it)) return avgCost(db, itemId);
    return it.recipe.reduce(function (s, r) { return s + (Number(r.qty) || 0) * avgCost(db, r.itemId); }, 0);
  }
  /* قيمة سطر الصنف في شاشة الأصناف والتصدير.
     الطقم مابيتحركش لوحده في المخزون: الشراء والتسليم والتالف بيتفكّوا لمكوّناته،
     فمكوّناته محسوبة في سطورها. عشان كده قيمة سطر الطقم صفر — لو اتضربت الكمية
     في التكلفة كمان، العمود بيتضاعف والمجموع يطلع أكبر من قيمة المخزون الحقيقية. */
  function rowValue(db, itemId, opts) {
    var it = db.items.find(function (x) { return x.id === itemId; });
    if (!it) return { qty: 0, unitCost: 0, value: 0, inComponents: false };
    var s = isSet(it);
    var rawSets = !!(opts && opts.rawSets);
    var qty = s ? (rawSets ? setPhysical(db, itemId) : setWhole(db, itemId)) : physical(db, itemId);
    var unitCost = s ? setCost(db, itemId) : avgCost(db, itemId);
    return { qty: qty, unitCost: unitCost, value: s ? 0 : qty * unitCost, inComponents: s };
  }
  function createPO(db, data) {
    var badLines = checkLines(data.lines, 'purchase'); if (badLines) return { error: 'مش هينفع نحفظ: ' + badLines };
    var d = { id: uid('d'), kind: 'purchase', no: nextNo(db, 'PO'), date: data.date || today(), partnerId: data.partnerId, lines: normLines(data.lines), note: data.note || '', status: 'open', payMode: data.payMode || settingsOf(db).defaultPayMode };
    db.docs.push(d); log(db, 'إنشاء أمر شراء', d.no); return d;
  }
  function poRemaining(l) { return Math.max(0, (Number(l.qty) || 0) - (Number(l.received) || 0)); }
  function receivePO(db, poId, qtys) {
    var po = db.docs.find(function (x) { return x.id === poId; });
    if (!po || po.reversed) return { error: 'أمر الشراء غير صالح' };
    if (po.status === 'received') return { error: 'اتستلم بالكامل' };
    var lines = [], badPo = [];
    po.lines.forEach(function (l) {
      var rem = poRemaining(l);
      if (rem <= 0) return;
      var q = (qtys && qtys[l.id] != null) ? Number(qtys[l.id]) : rem;
      if (!(q > 0)) return;
      if (q > rem + 1e-9) { badPo.push(qtyName(db, l.itemId) + ': المطلوب ' + fmt(q) + ' والمتبقي ' + fmt(rem)); return; }
      lines.push({ id: uid('l'), poLineId: l.id, itemId: l.itemId, qty: q, price: l.price, type: l.type || '', pieces: l.pieces || 0, unitName: l.unitName || '', factor: lineFactor(db, l) });
    });
    if (badPo.length) return { error: 'كمية أكبر من المتبقي في أمر الشراء — ' + badPo.join('، ') };
    if (!lines.length) return { error: 'مفيش كمية للاستلام' };
    var grn = { id: uid('d'), kind: 'grn', no: nextNo(db, 'GRN'), date: today(), partnerId: po.partnerId, lines: lines, ref: po.no, status: 'posted', payMode: po.payMode || settingsOf(db).defaultPayMode };
    db.docs.push(grn);
    grn.lines.forEach(function (l) {
      var pl = po.lines.find(function (x) { return x.id === l.poLineId; });
      if (pl) pl.received = (Number(pl.received) || 0) + l.qty;
      var fIn = lineFactor(db, l);
      addMove(db, { itemId: l.itemId, whId: 'w1', qty: l.qty * fIn, cost: (Number(l.price) || 0) / fIn, kind: 'in', docId: grn.id, docNo: grn.no });
      var it = db.items.find(function (i) { return i.id === l.itemId; });
      if (it) it.cost = avgCost(db, it.id);
    });
    po.status = po.lines.every(function (l) { return poRemaining(l) <= 0; }) ? 'received' : 'partial';
    po.receivedBy = grn.no;
    log(db, 'استلام أمر شراء', po.no + ' → ' + grn.no + ' (' + docTotal(grn) + ')');
    var st1 = autoSettle(db, grn) || {};
    grn.autoPayId = (st1.ok && st1.ok.id) || '';
    if (st1.error) { grn.settleError = st1.error; log(db, 'دفعة تلقائية مرفوضة', grn.no + ' — ' + st1.error); }
    if (st1.note) grn.settleNote = st1.note;
    /* استلام بتكلفة صفر: بنقولها للكاشير في نفس اللحظة — مفيش تصحيح تلقائي لأي رقم */
    grn.zeroCost = lines.filter(function (l) { return !(Number(l.price) > 0); })
      .map(function (l) { return qtyName(db, l.itemId); });
    return grn;
  }
  /* الحجز ممنوع يخلّي «المتاح» بالسالب: أمر البيع بيحجز كمية، فلو الكمية أكبر من
     المتاح وقت الحجز، بنرفض برسالة بتقول المتاح كام. */
  function reserveGuard(db, lines) {
    var short = [];
    (lines || []).forEach(function (l) {
      var need = Number(l.qty) || 0;
      if (need <= 0) return;
      var it = db.items.find(function (x) { return x.id === l.itemId; }) || null;
      var av = (it && isSet(it)) ? setAvailable(db, l.itemId) : available(db, l.itemId);
      if (need > av + 1e-9) short.push((it ? it.name : l.itemId) + ' — المتاح ' + fmt(av) + '، المطلوب ' + fmt(need));
    });
    return short.length ? ('المتاح أقل من المطلوب: ' + short.join(' · ') + '. سجّل شراء واستلام الأول، أو قلّل الكمية.') : '';
  }
  function createSO(db, data) {
    var badLines = checkLines(data.lines, 'sale'); if (badLines) return { error: 'مش هينفع نحفظ: ' + badLines };
    var d = { id: uid('d'), kind: 'sale', no: nextNo(db, 'SO'), date: data.date || today(), partnerId: data.partnerId, lines: normLines(data.lines), note: data.note || '', status: 'open', payMode: data.payMode || settingsOf(db).defaultPayMode };
    db.docs.push(d); log(db, 'إنشاء أمر بيع', d.no); return d;
  }
  function recomputeSO(so) {
    var anyDel = so.lines.some(function (l) { return (Number(l.delivered) || 0) > 0; });
    var anyInv = so.lines.some(function (l) { return (Number(l.invoiced) || 0) > 0; });
    var allDel = so.lines.every(function (l) { return soRemaining(l) <= 0; });
    var allInv = so.lines.every(function (l) { return soToInvoice(l) <= 0 && (Number(l.invoiced) || 0) > 0; });
    so.status = allInv ? 'invoiced' : (allDel ? 'delivered' : ((anyDel || anyInv) ? 'partial' : 'open'));
    return so.status;
  }
  function soRemaining(l) { return Math.max(0, (Number(l.qty) || 0) - (Number(l.delivered) || 0)); }
  function deliverSO(db, soId, qtys) {
    var so = db.docs.find(function (x) { return x.id === soId; });
    if (!so || so.reversed) return { error: 'الأمر غير صالح' };
    var need = [], badDn = [];
    so.lines.forEach(function (l) {
      var rem = soRemaining(l);
      if (rem <= 0) return;
      var q = (qtys && qtys[l.id] != null) ? Number(qtys[l.id]) : rem;
      if (!(q > 0)) return;
      if (q > rem + 1e-9) { badDn.push(qtyName(db, l.itemId) + ': المطلوب ' + fmt(q) + ' والمتبقي ' + fmt(rem)); return; }
      need.push({ line: l, qty: q });
    });
    if (badDn.length) return { error: 'كمية أكبر من المتبقي في أمر البيع — ' + badDn.join('، ') };
    if (!need.length) return { error: 'تم تسليم الأمر بالكامل' };
    var perItem = {};
    need.forEach(function (n) { expandQty(db, n.line.itemId, n.qty * lineFactor(db, n.line)).forEach(function (e) { perItem[e.itemId] = (perItem[e.itemId] || 0) + e.qty; }); });
    /* ممنوع تسليم أكتر من اللي في المخزن نفسه — حتى لو الإجمالي على الشركة يكفي */
    var dnWh = so.whId && (db.whs || []).some(function (w) { return w.id === so.whId; }) ? so.whId : 'w1';
    var dnWhName = ((db.whs || []).filter(function (w) { return w.id === dnWh; })[0] || {}).name || 'المخزن';
    for (var wk in perItem) {
      var there = physical(db, wk, dnWh);
      if (there < perItem[wk] - 1e-9) {
        var wit = db.items.find(function (x) { return x.id === wk; });
        var elseWhere = physical(db, wk) - there;
        return { error: 'مش هيينفع تسلم من ' + dnWhName + ': ' + (wit ? wit.name : wk) + ' فيه ' + fmt(there) + ' بس، والمطلوب ' + fmt(perItem[wk]) +
          (elseWhere > 1e-9 ? ' — والباقي (' + fmt(elseWhere) + ') في مخزن تاني، لازم تحوّله للمخزن الأول' : '') };
      }
    }
    for (var k in perItem) {
      var freeK = availableFor(db, k, so.id);
      if (freeK < perItem[k]) {
        var it = db.items.find(function (x) { return x.id === k; });
        var onHand = physical(db, k);
        var held = Math.max(0, onHand - freeK);
        return { error: 'الكمية غير متاحة: ' + (it ? it.name : k) + ' — على المخزن ' + fmt(onHand) + '، محجوز لأوامر بيع تانية ' + fmt(held) + '، المتاح فعلاً ' + fmt(Math.max(0, freeK)) + '، المطلوب ' + fmt(perItem[k]) };
      }
    }
    var dn = { id: uid('d'), kind: 'delivery', no: nextNo(db, 'DN'), date: today(), partnerId: so.partnerId, ref: so.no, whId: dnWh, lines: need.map(function (n) { return { id: uid('l'), soLineId: n.line.id, itemId: n.line.itemId, qty: n.qty, price: n.line.price, type: n.line.type || '', pieces: n.line.pieces || 0, unitName: n.line.unitName || '', factor: lineFactor(db, n.line) }; }), status: 'posted' };
    db.docs.push(dn);
    dn.lines.forEach(function (l) {
      var fOut = lineFactor(db, l);
      /* التكلفة بتتاخد من لوطات المخزن اللي البضاعة طالعة منه فعلاً (FIFO)، مش من متوسط الشركة */
      var cogsTotal = 0;
      expandQty(db, l.itemId, l.qty * fOut).forEach(function (e) {
        var fpD = fifoPortions(db, e.itemId, e.qty, dnWh);
        cogsTotal += Number(fpD.total) || 0;
        addMove(db, { itemId: e.itemId, whId: dnWh, qty: -e.qty, cost: e.qty > 0 ? (fpD.total / e.qty) : 0, kind: 'out', docId: dn.id, docNo: dn.no });
      });
      /* التكلفة بتتخزن لكل وحدة من وحدة السطر، عشان qty × cost يفضل صح في الربح */
      var c = (Number(l.qty) || 0) > 0 ? (cogsTotal / Number(l.qty)) : 0;
      var sl = so.lines.find(function (x) { return x.id === l.soLineId; }) || so.lines.find(function (x) { return x.itemId === l.itemId && (x.delivered || 0) < x.qty; });
      if (sl) {
        sl.delivered = (sl.delivered || 0) + l.qty;
        sl.costTotal = (Number(sl.costTotal) || 0) + cogsTotal;
        sl.cost = sl.delivered > 0 ? (sl.costTotal / sl.delivered) : 0;
        /* كل تسليم بيسجّل شريحته هو (كمية + تكلفة الوحدة) على بند أمر البيع،
           عشان الفاتورة تاخد تكلفة اللي اتسلّم فعلاً بالترتيب، مش متوسط مختلط. */
        sl.delivs = sl.delivs || [];
        sl.delivs.push({ dnId: dn.id, qty: Number(l.qty) || 0, cost: c });
      }
    });
    so.status = so.lines.every(function (l) { return soRemaining(l) <= 0; }) ? 'delivered' : 'partial';
    log(db, 'تسليم أمر بيع', so.no + ' → ' + dn.no);
    return { ok: dn };
  }
  function soToInvoice(l) { return Math.max(0, (Number(l.delivered) || 0) - (Number(l.invoiced) || 0)); }
  function invoiceSO(db, soId, qtys, opts) {
    var so = db.docs.find(function (x) { return x.id === soId; });
    if (!so || so.reversed) return { error: 'الأمر غير موجود' };
    var badSo = checkLines(so.lines, 'invoice'); if (badSo) return { error: 'مش هينفع نعمل فاتورة: ' + badSo };
    var lines = [], badInv = [];
    so.lines.forEach(function (l) {
      var rem = soToInvoice(l);
      if (rem <= 0) return;
      var q = (qtys && qtys[l.id] != null) ? Number(qtys[l.id]) : rem;
      if (!(q > 0)) return;
      if (q > rem + 1e-9) { badInv.push(qtyName(db, l.itemId) + ': المطلوب ' + fmt(q) + ' والمسلَّم غير المفوتر ' + fmt(rem)); return; }
      var tr = lineTaxRate(db, l.itemId), netL = q * (Number(l.price) || 0);
      /* تكلفة الفاتورة = تكلفة الشرائح المسلَّمة اللي لسه مافوتورتش، بالترتيب (FIFO على التسليمات).
         لو مفيش شرائح (مستندات قديمة) بنرجع لمتوسط بند أمر البيع. */
      var qLeft = q, costSum = 0, took = [];
      (l.delivs || []).forEach(function (dv) {
        if (qLeft <= 1e-9) return;
        var take = Math.min(Number(dv.qty) || 0, qLeft);
        if (take <= 0) return;
        costSum += take * (Number(dv.cost) || 0);
        dv.qty = r2((Number(dv.qty) || 0) - take);
        dv.invoiced = r2((Number(dv.invoiced) || 0) + take);
        /* بنسجّل كل شريحة اتاخدت بكميتها وتكلفتها — عكس الفاتورة بيرجّعها بالظبط */
        took.push({ dnId: dv.dnId, qty: take, cost: Number(dv.cost) || 0 });
        qLeft = r2(qLeft - take);
      });
      var lineCost = (l.delivs && l.delivs.length) ? (q > 0 ? (costSum / q) : 0)
        : (l.cost != null ? Number(l.cost) : avgCost(db, l.itemId) * lineFactor(db, l));
      lines.push({ id: uid('l'), soLineId: l.id, itemId: l.itemId, qty: q, price: l.price, type: l.type || '', pieces: l.pieces || 0, unitName: l.unitName || '', factor: lineFactor(db, l), taxRate: tr, taxAmt: Math.round(netL * tr) / 100, cost: lineCost, took: took });
    });
    if (badInv.length) return { error: 'كمية أكبر من المسلَّم — ' + badInv.join('، ') };
    /* تكلفة صفر + سعر بيع = ربح ١٠٠٪. ممنوع تعدّي من غير تأكيد صريح من اللي بيبيع. */
    var zeroCost = lines.filter(function (l) { return !(Number(l.cost) > 0) && (Number(l.price) || 0) > 0; })
      .map(function (l) { return qtyName(db, l.itemId) + ' — ' + fmt(l.qty) + ' × ' + fmt(l.price) + ' ج.م'; });
    if (zeroCost.length && !(opts && opts.allowZeroCost)) return { needZeroCostOk: zeroCost };
    if (!lines.length) {
      if (so.lines.some(function (l) { return soToInvoice(l) > 0; })) return { error: 'مفيش كمية محددة للفاتورة' };
      if (so.lines.some(function (l) { return (Number(l.delivered) || 0) > 0; })) return { error: 'الأمر مفوتر بالكامل' };
      return { error: 'لازم تسليم أول' };
    }
    var inv = { id: uid('d'), kind: 'invoice', no: nextNo(db, 'INV'), date: today(), partnerId: so.partnerId, ref: so.no, status: 'posted', payMode: so.payMode || settingsOf(db).defaultPayMode, lines: lines };
    /* خصم أمر البيع بيمشي مع الفاتورة، بنسبة الجزء المفوتر من قيمة الأمر.
       من غيره الفاتورة بتطلع بالسعر قبل الخصم وأمر البيع بالصافي. */
    var soExtra = Number(so.extra) || 0;
    if (soExtra) {
      var soGrossAll = (so.lines || []).reduce(function (t, l) { return t + (Number(l.qty) || 0) * (Number(l.price) || 0); }, 0);
      var invGross = lines.reduce(function (t, l) { return t + (Number(l.qty) || 0) * (Number(l.price) || 0); }, 0);
      inv.extra = soGrossAll > 0 ? r2(soExtra * (invGross / soGrossAll)) : 0;
    }
    inv.netAmt = lines.reduce(function (t, l) { return t + (Number(l.qty) || 0) * (Number(l.price) || 0); }, 0) + (Number(inv.extra) || 0);
    inv.taxAmt = lines.reduce(function (t, l) { return t + (Number(l.taxAmt) || 0); }, 0);
    /* فاتورة بإجمالي صفر أو بالسالب ممنوعة قبل الترحيل. */
    if (docTotal(inv) <= 0) return { error: 'إجمالي الفاتورة ' + fmt(docTotal(inv)) + ' — لازم يكون أكبر من صفر. راجع السعر والخصم.' };
    inv.taxRegNo = taxInfo(db).regNo;
    inv.taxRates = lines.map(function (l) { return Number(l.taxRate) || 0; }).filter(function (v, i, a) { return a.indexOf(v) === i; });
    db.docs.push(inv);
    lines.forEach(function (l) { var sl = so.lines.find(function (x) { return x.id === l.soLineId; }); if (sl) sl.invoiced = (Number(sl.invoiced) || 0) + l.qty; });
    so.status = so.lines.every(function (l) { return soRemaining(l) <= 0 && soToInvoice(l) <= 0; }) ? 'invoiced' : 'partial';
    log(db, 'إصدار فاتورة', so.no + ' → ' + inv.no + ' (' + docTotal(inv) + ')');
    var st2 = autoSettle(db, inv) || {};
    inv.autoPayId = (st2.ok && st2.ok.id) || '';
    if (st2.error) { inv.settleError = st2.error; log(db, 'تحصيل تلقائي مرفوض', inv.no + ' — ' + st2.error); }
    if (st2.note) inv.settleNote = st2.note;
    return { ok: inv };
  }
  /* تحصيل أكبر من المديونية بيحوّل العميل لرصيد داين ليه عندنا. ممنوع يعدّي
     إلا لو المستخدم اختار صريح «دفعة مقدمة». */
  function overpayGuard(db, partnerId, amount, advance, kind) {
    var amt = Number(amount) || 0;
    if (advance) return '';
    var b = partnerBalance(db, partnerId);
    var due = kind === 'receipt' ? (b > 0 ? b : 0) : (b < 0 ? -b : 0);
    if (amt > due + 0.005) {
      return 'المبلغ ' + fmt(amt) + ' أكبر من ' + (kind === 'receipt' ? 'مديونية العميل' : 'المستحق للمورد') + ' ' + fmt(due) +
        '. لو ده دفعة مقدمة اختار «دفعة مقدمة» في نوع الحركة.';
    }
    return '';
  }
  function addReceipt(db, data) {
    var opErr = overpayGuard(db, data.partnerId, data.amount, data.advance, 'receipt');
    if (opErr) return { error: opErr };
    var d = { id: uid('d'), kind: 'receipt', no: nextNo(db, 'RC'), date: data.date || today(), partnerId: data.partnerId, ref: data.ref || '', status: 'posted',
      lines: [{ id: uid('l'), qty: 1, price: Number(data.amount) || 0 }], pay: [{ accountId: data.accountId, amount: Number(data.amount) || 0 }] };
    if (data.auto) { d.auto = true; d.sourceId = data.sourceId || ''; }
    db.docs.push(d); log(db, data.auto ? 'تحصيل تلقائي' : 'تحصيل', d.no + ' ' + money(docTotal(d)) + (data.ref ? ' — ' + data.ref : '')); return d;
  }
  function addPayment(db, data) {
    var opErr2 = overpayGuard(db, data.partnerId, data.amount, data.advance, 'payment');
    if (opErr2) return { error: opErr2 };
    var d = { id: uid('d'), kind: 'payment', no: nextNo(db, 'PY'), date: data.date || today(), partnerId: data.partnerId, ref: data.ref || '', status: 'posted',
      lines: [{ id: uid('l'), qty: 1, price: Number(data.amount) || 0 }], pay: [{ accountId: data.accountId, amount: -(Number(data.amount) || 0) }] };
    if (data.auto) { d.auto = true; d.sourceId = data.sourceId || ''; }
    db.docs.push(d); log(db, data.auto ? 'دفعة تلقائية' : 'دفعة لمورد', d.no + ' ' + money(docTotal(d)) + (data.ref ? ' — ' + data.ref : '')); return d;
  }
  /* أقسام المصروفات: هو اللي بيكتبها. مفيش قسم ثابت في الكود. */
  var EXP_DEFAULT_CATS = [{ id: 'ec_admin', name: 'مصاريف إدارية' }, { id: 'ec_gen', name: 'مصاريف عمومية وتشغيل' }];
  function ensureExpCats(db) {
    if (!(db.expCats instanceof Array) || !db.expCats.length) db.expCats = EXP_DEFAULT_CATS.map(function (c) { return { id: c.id, name: c.name }; });
    return db.expCats;
  }
  function expCat(db, id) { return (ensureExpCats(db) || []).filter(function (c) { return c.id === id; })[0] || null; }
  function expCatName(db, d) {
    if (!d) return 'بدون قسم';
    var c = d.cat ? expCat(db, d.cat) : null;
    return c ? c.name : (d.catName || 'بدون قسم');
  }
  /* مجموع المصروفات لكل قسم في فترة — الأقسام اللي مالهاش مصروف بتظهر بصفر */
  function expenseSummary(db, from, to) {
    var cats = ensureExpCats(db).map(function (c) { return { id: c.id, name: c.name, total: 0, count: 0 }; });
    var gone = [];      /* أقسام اتشالت من القايمة ولسه ليها مصروفات — بتفضل باسمها */
    var none = { id: '', name: 'بدون قسم', total: 0, count: 0 };
    var total = 0, count = 0;
    (db.docs || []).forEach(function (d) {
      if (d.kind !== 'expense' || d.reversed) return;
      if (from && d.date < from) return;
      if (to && d.date > to) return;
      var amt = docTotal(d);
      var row = null;
      if (d.cat) row = cats.filter(function (c) { return c.id === d.cat; })[0] || null;
      if (!row && (d.cat || d.catName)) {
        var nm = d.catName || 'قسم محذوف';
        var key = d.cat || ('name:' + nm);
        row = gone.filter(function (g) { return g.id === key; })[0] || null;
        if (!row) { row = { id: key, name: nm, total: 0, count: 0, gone: true }; gone.push(row); }
      }
      if (!row) row = none;
      row.total = r2(row.total + amt); row.count++;
      total = r2(total + amt); count++;
    });
    var rows = cats.concat(gone).concat(none.count ? [none] : []);
    return { rows: rows, total: total, count: count, from: from || '', to: to || '' };
  }

  function addExpense(db, data) {
    ensureExpCats(db);
    var d = { id: uid('d'), kind: 'expense', no: nextNo(db, 'EX'), date: data.date || today(), note: data.note || '', status: 'posted',
      cat: data.cat || '', catName: data.cat ? ((expCat(db, data.cat) || {}).name || '') : '',
      lines: [{ qty: 1, price: Number(data.amount) || 0 }], pay: [{ accountId: data.accountId, amount: -(Number(data.amount) || 0) }] };
    db.docs.push(d); log(db, 'مصروف', d.no + ' ' + money(docTotal(d)) + (d.catName ? ' — ' + d.catName : '')); return d;
  }

  /* reversal: opposite entries, never deletion */
  /* عكس فاتورة مبيع لازم يرجّع شرائح التسليم اللي الفاتورة استهلكتها.
     من غير كده أمر البيع بيرجع «مسلَّم مش مفوتر» والشرائح فاضلة مستهلكة،
     فأي إعادة إصدار بتطلع بتكلفة صفر وربح وهمي. */
  function returnInvoiceSlices(sl, invLine) {
    var left = Number(invLine.qty) || 0;
    if (!(left > 0)) return 0;
    var delivs = (sl && sl.delivs) || [];
    if (!delivs.length) return 0;
    var start = left;
    /* فواتير جديدة: بنرجّع نفس الشرائح اللي اتاخدت بالظبط */
    (invLine.took || []).forEach(function (t) {
      if (left <= 1e-9) return;
      var take = Math.min(Number(t.qty) || 0, left);
      if (take <= 0) return;
      var dv = delivs.filter(function (x) { return x.dnId === t.dnId && Math.abs((Number(x.cost) || 0) - (Number(t.cost) || 0)) < 1e-9; })[0]
        || delivs.filter(function (x) { return x.dnId === t.dnId; })[0];
      if (!dv) return;
      dv.qty = r2((Number(dv.qty) || 0) + take);
      dv.invoiced = Math.max(0, r2((Number(dv.invoiced) || 0) - take));
      left = r2(left - take);
    });
    /* فواتير قديمة من غير took: بنرجّع من آخر شرائح اتفوترت (LIFO) لحد ما الكمية ترجع */
    for (var i = delivs.length - 1; i >= 0 && left > 1e-9; i--) {
      var dv2 = delivs[i];
      var back = Math.min(Number(dv2.invoiced) || 0, left);
      if (back <= 0) continue;
      dv2.qty = r2((Number(dv2.qty) || 0) + back);
      dv2.invoiced = Math.max(0, r2((Number(dv2.invoiced) || 0) - back));
      left = r2(left - back);
    }
    return r2(start - left);
  }
  function reverseDoc(db, docId, reason) {
    var d = db.docs.find(function (x) { return x.id === docId; });
    if (!d) return { error: 'المستند غير موجود' };
    if (d.reversed) return { error: 'معكوس بالفعل' };
    if (d.kind === 'purchase' && d.status === 'received') return { error: 'اعكس إذن الاستلام بدل أمر الشراء' };
    /* مينفعش نعكس إذن استلام البضاعة اللي اتصرفت — ده بيخلّي المخزن بالسالب */
    if (d.kind === 'grn') {
      var shortG = null, consumer = null;
      db.moves.filter(function (m) { return m.docId === d.id && (Number(m.qty) || 0) > 0; }).forEach(function (m) {
        if (shortG) return;
        var onHand = physical(db, m.itemId, m.whId);
        if (onHand < (Number(m.qty) || 0) - 1e-9) {
          shortG = m;
          consumer = db.moves.filter(function (x) {
            return (Number(x.qty) || 0) < 0 && x.itemId === m.itemId && x.docId !== d.id &&
              !((db.docs.find(function (y) { return y.id === x.docId; }) || {}).reversed);
          }).slice(-1)[0] || null;
        }
      });
      if (shortG) {
        var itG = db.items.find(function (x) { return x.id === shortG.itemId; }) || {};
        return { error: 'مينفعش نعكس ' + d.no + ': بضاعة ' + (itG.name || '') + ' اتصرفت من المخزن (المتبقي ' + fmt(physical(db, shortG.itemId, shortG.whId)) +
          ' من ' + fmt(shortG.qty) + ')' + (consumer ? ' — آخر مستند صرف: ' + consumer.docNo : '') + '. اعكس مستند الصرف الأول.' };
      }
    }
    /* التحويل بين الشركتين طرفين في دفترين — مينفعش يتعكس طرف لوحده */
    if ((d.kind === 'cxout' || d.kind === 'cxin') && d.pairId) {
      return { error: 'التحويل ' + d.no + ' مربوط بشركة تانية (مستند ' + (d.pairNo || d.pairId) + ') — لازم يتعكس من الشركة التانية الأول، وبعدين من هنا' };
    }
    /* تسليم اتعملت عليه فاتورة: مانعكسوش ونسيب الفاتورة معلقة على بضاعة رجعت */
    if (d.kind === 'delivery' && d.ref) {
      var invs = db.docs.filter(function (x) { return x.kind === 'invoice' && !x.reversed && x.ref === d.ref; });
      if (invs.length) return { error: 'اتعملت فاتورة (' + invs.map(function (x) { return x.no; }).join('، ') + ') على أمر البيع ده — اعكس الفاتورة الأول وبعدين التسليم' };
    }
    if (d.kind === 'invoice' && d.ref) {
      var del = db.docs.filter(function (x) { return x.kind === 'delivery' && !x.reversed && x.ref === d.ref; });
      if (!del.length) { /* عادي: فاتورة من غير تسليم (فاتورة مباشرة) */ }
    }
    /* فاتورة عليها تحصيلات/دفعات مسجلة بالإيد: مانعكسش الفاتورة ونسيب التحصيل معلق برصيد وهمي */
    var linked = db.docs.filter(function (x) { return !x.reversed && !x.auto && x.ref === d.no && (x.kind === 'receipt' || x.kind === 'payment'); });
    if (linked.length) return { error: 'عليها مستندات مالية مسجلة (' + linked.map(function (x) { return x.no; }).join('، ') + ') — اعكسها الأول وبعدين اعكس ' + d.no };
    d.reversed = true; d.reversedAt = new Date().toISOString(); d.reason = reason || '';
    // stock: undo every move of this doc
    db.moves.filter(function (m) { return m.docId === d.id; }).forEach(function (m) {
      addMove(db, { itemId: m.itemId, whId: m.whId, qty: -m.qty, cost: m.cost, kind: 'reversal', docId: d.id, docNo: 'عكس ' + d.no, ofMoveId: m.id });
    });
    // if reversing a delivery, release the SO quantities
    if (d.kind === 'delivery' && d.ref) {
      var so = db.docs.find(function (x) { return x.no === d.ref; });
      if (so) { d.lines.forEach(function (l) { var sl = so.lines.find(function (x) { return x.id === l.soLineId; }) || so.lines.find(function (x) { return x.itemId === l.itemId && (x.delivered || 0) > 0; }); if (sl) sl.delivered = Math.max(0, (sl.delivered || 0) - l.qty); }); recomputeSO(so); }
    }
    // المستند المالي التلقائي بتاعه بيتعكس معاه، عشان مايفضلش رصيد وهمي
    db.docs.forEach(function (x) {
      if (x.auto && x.sourceId === d.id && !x.reversed) {
        x.reversed = true; x.reversedAt = new Date().toISOString(); x.reason = 'عكس تلقائي مع ' + d.no;
        log(db, 'عكس تلقائي', x.no + ' مع ' + d.no);
      }
    });
    if (d.kind === 'invoice' && d.ref) {
      var so0 = db.docs.find(function (x) { return x.no === d.ref; });
      if (so0) {
        d.lines.forEach(function (l) {
          var sl = so0.lines.find(function (x) { return x.id === l.soLineId; });
          if (sl) {
            sl.invoiced = Math.max(0, (Number(sl.invoiced) || 0) - l.qty);
            /* رجّع الشرائح كمان — وإلا إعادة الإصدار بتطلع بتكلفة صفر */
            returnInvoiceSlices(sl, l);
          }
        });
        recomputeSO(so0);
      }
    }
    if (d.kind === 'grn' && d.ref) {
      var po0 = db.docs.find(function (x) { return x.no === d.ref; });
      if (po0) {
        d.lines.forEach(function (l) {
          var pl = po0.lines.find(function (x) { return x.id === l.poLineId; }) || po0.lines.find(function (x) { return x.itemId === l.itemId && (Number(x.received) || 0) > 0; });
          if (pl) pl.received = Math.max(0, (Number(pl.received) || 0) - l.qty);
        });
        po0.status = po0.lines.every(function (l) { return poRemaining(l) <= 0; }) ? 'received' : ((po0.lines.some(function (l) { return (Number(l.received) || 0) > 0; })) ? 'partial' : 'open');
      }
    }
    if (d.kind === 'production') d.status = 'open';
    if (d.kind === 'grn' && d.ref) {
      var po = db.docs.find(function (x) { return x.no === d.ref; });
      if (po) po.status = 'open';
    }
    log(db, 'عكس مستند', d.no + (reason ? ' — ' + reason : ''));
    return { ok: d };
  }

  /* ---------- production / piece-rate ---------- */
  function createPR(db, data) {
    /* الخامات اللي الأمر بياكلها: صنف + كمية. لو موجودة، بتتصرف من المخزن وقت الإنهاء
       بتكلفتها الحقيقية (FIFO) — مش رقم مواد مكتوب بالإيد. */
    var mats = [];
    (data.mats || []).forEach(function (m) {
      var it = db.items.find(function (x) { return x.id === (m && m.itemId); });
      var q = Number(m && m.qty) || 0;
      if (!it || !(q > 0) || it.id === data.itemId) return;
      var ex = mats.filter(function (x) { return x.itemId === it.id; })[0];
      if (ex) ex.qty += q; else mats.push({ itemId: it.id, qty: q });
    });
    var d = { id: uid('d'), kind: 'production', no: nextNo(db, 'PR'), date: data.date || today(),
      itemId: data.itemId, qty: Number(data.qty) || 0, stages: data.stages || [], note: data.note || '', status: 'open',
      mats: mats,
      /* مواد الأمر بتتخزن مع الأمر نفسه، عشان تكلفة الوحدة تبقى (مواد + عمالة) ÷ الكمية */
      materials: Math.max(0, Number(data.materials) || 0) };
    db.docs.push(d); log(db, 'أمر تشغيل', d.no); return d;
  }
  function labourTotal(d) { return (d.stages || []).reduce(function (s, x) { return s + (Number(x.pieces) || 0) * (Number(x.rate) || 0); }, 0); }
  /* تكلفة الأمر كلها: مواد + عمالة */
  function prTotal(d) { return r2(labourTotal(d) + (Number(d.materials) || 0)); }
  /* خامات أمر تشغيل مفتوح: تتحدد قبل الإنهاء. مفيش رقم مواد مكتوب بالإيد —
     تكلفة المواد بتيجي من لوطات المخزن وقت الإنهاء بس (FIFO). */
  function addPRMats(db, id, list) {
    var d = (db.docs || []).filter(function (x) { return x.id === id && x.kind === 'production'; })[0];
    if (!d) return { error: 'أمر التشغيل غير موجود' };
    if (d.status === 'done') return { error: 'الأمر مقفول — اعكسه واعمله من جديد لو الخامات غلط' };
    var mats = [];
    (list || []).forEach(function (m) {
      var it = db.items.find(function (x) { return x.id === (m && m.itemId); });
      var q = Number(m && m.qty) || 0;
      if (!it || !(q > 0) || it.id === d.itemId) return;
      var ex = mats.filter(function (x) { return x.itemId === it.id; })[0];
      if (ex) ex.qty += q; else mats.push({ itemId: it.id, qty: q });
    });
    var txt = function (arr) { return arr.length ? arr.map(function (m) { return fmt(m.qty) + ' ' + qtyName(db, m.itemId); }).join(' · ') : 'مفيش'; };
    var before = txt(d.mats || []);
    d.mats = mats;
    log(db, 'خامات أمر تشغيل', d.no + ': ' + before + ' → ' + txt(mats));
    return { ok: d };
  }
  /* تكلفة خامات الأمر من لوطات المخزن دلوقتي — نفس حساب الإنهاء بالظبط.
     بتستخدم للعرض على الأمر المفتوح (متوقعة)، والإنهاء بيثبتها على المستند. */
  function prMatsCost(db, d) {
    var total = 0;
    ((d && d.mats) || []).forEach(function (m) {
      var q = Number(m && m.qty) || 0;
      if (!m || !m.itemId || q <= 0) return;
      total += Number(fifoPortions(db, m.itemId, q, 'w1').total) || 0;
    });
    return r2(total);
  }
  function finishPR(db, id, opts) {
    var d = db.docs.find(function (x) { return x.id === id; });
    if (!d || d.kind !== 'production') return { error: 'أمر التشغيل غير موجود' };
    if (d.status === 'done') return { error: 'الأمر مقفول بالفعل' };
    if (!(d.qty > 0)) return { error: 'الكمية لازم أكبر من صفر' };
    /* أمر تشغيل من غير خامات ولا أجور: المنتج بيدخل المخزن بتكلفة صفر، وأي بيع ليه
       بيطلع ربح ١٠٠٪. بنوقف ونطلب تأكيد صريح — مفيش تصحيح تلقائي لأي رقم. */
    var anyMat = ((d.mats || []).some(function (m) { return m && m.itemId && Number(m.qty) > 0; }));
    var anyLabour = (Number(labourTotal(d)) || 0) > 0;
    if (!anyMat && !anyLabour && !(opts && opts.allowNoMats)) return { needNoMatsOk: true };
    /* الخامات المستهلكة: بتتصرف من المخزن الرئيسي قبل ما المنتج يدخل — لو مش كفاية مابنعملش حاجة */
    var mats = (d.mats || []).filter(function (m) { return m.itemId && Number(m.qty) > 0; });
    var shortMats = [];
    mats.forEach(function (m) {
      var have = physical(db, m.itemId, 'w1');
      if (have + 1e-9 < Number(m.qty)) shortMats.push(qtyName(db, m.itemId) + ': عندنا ' + fmt(have) + ' والمطلوب ' + fmt(m.qty));
    });
    if (shortMats.length) return { error: 'الخامات مش كفاية في المخزن — ' + shortMats.join('، ') + '. سجّل شراء واستلام الأول، أو قلّل الكمية.' };
    var matsCost = 0;
    mats.forEach(function (m) {
      var q = Number(m.qty);
      var fp = fifoPortions(db, m.itemId, q, 'w1');
      matsCost += Number(fp.total) || 0;
      addMove(db, { itemId: m.itemId, whId: 'w1', qty: -q, cost: q > 0 ? (Number(fp.total) || 0) / q : 0, kind: 'production', docId: d.id, docNo: d.no });
    });
    /* تكلفة المواد بقت من اللوطات الحقيقية لو الأمر بيسجل خاماته */
    if (mats.length) d.materials = r2(matsCost);
    var lt = prTotal(d);
    var unit = lt / d.qty;
    addMove(db, { itemId: d.itemId, whId: 'w1', qty: d.qty, cost: unit, kind: 'production', docId: d.id, docNo: d.no });
    var it = db.items.find(function (i) { return i.id === d.itemId; });
    if (it) it.cost = avgCost(db, it.id);
    d.status = 'done'; d.unitCost = unit; d.finishedAt = new Date().toISOString();
    log(db, 'إنهاء أمر تشغيل', d.no + ' — ' + fmt(d.qty) + ' × ' + fmt(unit));
    return { ok: d };
  }

  /* ---------- تقرير آخر اليوم ---------- */
  var KIND_AR = { invoice: 'فاتورة', receipt: 'تحصيل', payment: 'دفعة لمورد', expense: 'مصروف', grn: 'استلام بضاعة',
    purchase: 'أمر شراء', sale: 'أمر بيع', delivery: 'تسليم', ret: 'مرتجع', return: 'مرتجع', transfer: 'تحويل بين مخازن',
    production: 'أمر تشغيل', plastics: 'تشغيلة بلاستيك', opening: 'رصيد افتتاحي', stocktake: 'جرد', cxout: 'نقل خارج', cxin: 'نقل داخل',
    /* أنواع الحركة اللي كانت بتطلع إنجليزي على جدول الأرصدة والحركات */
    in: 'إدخال مخزن', out: 'إخراج مخزن', adjust: 'تسوية مخزون', waste: 'هالك', consume: 'استهلاك',
    damage: 'تالف', otherstock: 'مخزون آخر', reversal: 'عكس حركة', income: 'إيراد', cheque: 'شيك',
    asset: 'أصل', salary: 'راتب', acctransfer: 'تحويل بين الحسابات', purchase_return: 'مرتجع مشتريات', sale_return: 'مرتجع مبيعات',
    'transfer-in': 'تحويل داخل', 'transfer-out': 'تحويل خارج',
    'return-in': 'مرتجع داخل', 'return-out': 'مرتجع خارج',
    'sale-return': 'مرتجع مبيعات', 'purchase-return': 'مرتجع مشتريات' };
  function kindAr(k) { return KIND_AR[k] || 'حركة مخزون'; }
  /* كل رقم هنا بيتحسب من نفس الدوال اللي التقارير وشاشة الأرباح بتقرأ منها */
  function dayReport(db, date) {
    var d = date || today();
    var sales = 0, purchases = 0, expenses = 0, collections = 0, payments = 0;
    var moves = [];
    (db.docs || []).forEach(function (x) {
      if (x.reversed) return;
      if (String(x.date || '') !== String(d)) return;
      var tot = docTotal(x);
      if (x.kind === 'invoice') sales += tot;
      if (x.kind === 'grn') purchases += tot;
      if (x.kind === 'expense') expenses += tot;
      if (x.kind === 'receipt') collections += tot;
      if (x.kind === 'payment') payments += tot;
      moves.push({ no: x.no, kind: x.kind, kindAr: kindAr(x.kind) + (x.auto ? ' تلقائي' : ''), total: r2(tot),
        partner: ((db.partners || []).filter(function (pp) { return pp.id === x.partnerId; })[0] || {}).name || '',
        note: x.note || '' });
    });
    var p = profitFor(db, d, d);
    var k = kpis(db, d, d);
    return { date: d, company: (db.meta && db.meta.company) || '',
      sales: r2(sales), purchases: r2(purchases), expenses: r2(expenses),
      collections: r2(collections), payments: r2(payments),
      profit: p.profit, revenue: p.revenue, cogs: p.cogs,
      stock: r2(k.stock), cash: r2(k.cash), bank: r2(k.bank),
      custDue: r2(k.custDue), suppDue: r2(k.suppDue), lowStock: k.lowStock || 0,
      moves: moves, moveCount: moves.length };
  }
  function dayReportText(db, date, mode) {
    var r = dayReport(db, date);
    var top = r.moves.slice().sort(function (a, b) { return Math.abs(b.total) - Math.abs(a.total); }).slice(0, 6);
    var big = top[0];
    var NL = '\n';
    if (mode === 'short') {
      return 'ملخص اليوم — ' + r.date + (r.company ? ' — ' + r.company : '') + NL +
        'مبيعات ' + money(r.sales) + ' · تحصيل ' + money(r.collections) + ' · مصاريف ' + money(r.expenses) + ' · ربح ' + money(r.profit) + NL +
        'كاش ' + money(r.cash) + ' + بنك ' + money(r.bank) + ' · مخزون ' + money(r.stock) + NL +
        (big ? 'أهم حركة: ' + big.kindAr + ' ' + big.no + ' — ' + money(big.total) : 'مفيش حركات النهارده');
    }
    var out = 'تقرير آخر اليوم — ' + r.date + (r.company ? NL + r.company : '') + NL + NL;
    out += 'المبيعات (فواتير): ' + money(r.sales) + NL;
    out += 'المشتريات (بضاعة مستلمة): ' + money(r.purchases) + NL;
    out += 'المصروفات: ' + money(r.expenses) + NL;
    out += 'التحصيلات من العملاء: ' + money(r.collections) + NL;
    out += 'الدفعات للموردين: ' + money(r.payments) + NL;
    out += 'صافي ربح اليوم: ' + money(r.profit) + NL + NL;
    out += 'الكاش: ' + money(r.cash) + ' · البنك: ' + money(r.bank) + NL;
    out += 'تقييم المخزون: ' + money(r.stock) + NL;
    out += 'مستحق على العملاء: ' + money(r.custDue) + ' · مستحق للموردين: ' + money(r.suppDue) + NL;
    if (r.lowStock) out += 'أصناف تحت الحد: ' + r.lowStock + NL;
    out += NL + 'حركات اليوم (' + r.moveCount + '):' + NL;
    if (!r.moveCount) out += 'مفيش حركات مسجلة النهارده.' + NL;
    else top.forEach(function (m) {
      out += '• ' + m.kindAr + ' ' + m.no + (m.partner ? ' — ' + m.partner : '') + ' — ' + money(m.total) + (m.note ? ' — ' + m.note : '') + NL;
    });
    if (r.moveCount > top.length) out += '...وفيه ' + (r.moveCount - top.length) + ' حركة كمان.' + NL;
    return out;
  }

  /* ---------- inventory operations ---------- */
  function createTransfer(db, data) {
    if (data.fromWh === data.toWh) return { error: 'المخزن نفسه' };
    var shortT = shortOf(db, componentNeed(db, data.lines), data.fromWh);
    if (shortT) return { error: 'الرصيد غير كافي: ' + shortT.name + ' — على المخزن ' + fmt(shortT.have) + '، المطلوب ' + fmt(shortT.need) };
    var d = { id: uid('d'), kind: 'transfer', no: nextNo(db, 'TR'), date: data.date || today(), fromWh: data.fromWh, toWh: data.toWh, lines: normLines(data.lines), status: 'posted', totalCost: 0 };
    db.docs.push(d);
    /* التحويل مابيغيّرش قيمة المخزون: البضاعة بتطلع بتكلفة لوطاتها اللي طالعة فعلاً،
       وبتنزل بنفس اللوطات دي بالظبط. لو رجعت تاني، بترجع بنفس قيمتها.
       والتكلفة دي بتتسجل على المستند نفسه عشان تبان في التفاصيل والطباعة. */
    d.lines.forEach(function (l) {
      var lineCost = 0;
      expandQty(db, l.itemId, baseQty(db, l)).forEach(function (e) {
        var fp = fifoPortions(db, e.itemId, e.qty, d.fromWh);
        var unit = e.qty > 0 ? (fp.total / e.qty) : 0;
        lineCost += Number(fp.total) || 0;
        addMove(db, { itemId: e.itemId, whId: d.fromWh, qty: -e.qty, cost: unit, kind: 'transfer-out', docId: d.id, docNo: d.no });
        fp.portions.forEach(function (pt) {
          addMove(db, { itemId: e.itemId, whId: d.toWh, qty: pt.qty, cost: pt.cost, kind: 'transfer-in', docId: d.id, docNo: d.no });
        });
      });
      l.cost = r2(lineCost);
      l.unitCost = (Number(l.qty) || 0) > 0 ? r2(lineCost / Number(l.qty)) : 0;
      d.totalCost = r2((Number(d.totalCost) || 0) + lineCost);
    });
    log(db, 'تحويل مخزون', d.no + ' — قيمة ' + money(d.totalCost)); return { ok: d };
  }
  /* ---------- نقل بضاعة بين شركتين بتكلفتها ----------
     البضاعة بتطلع من شركة بتكلفتها الفعلية من لوطات المخزون (FIFO)، وبتدخل الشركة التانية
     بنفس التكلفة بالظبط. مفيش ربح ولا خسارة، ومجموع قيمة المخزون للشركتين بيفضل زي ما هو. */
  function fifoPortions(db, itemId, qty, whId) {
    var L = whId ? whLots(db, itemId, whId) : lots(db, itemId), need = qty, out = [], total = 0;
    for (var i = 0; i < L.length && need > 1e-9; i++) {
      var take = Math.min(need, L[i].qty);
      if (take > 1e-9) { out.push({ qty: take, cost: Number(L[i].cost) || 0 }); total += take * (Number(L[i].cost) || 0); need -= take; }
    }
    return { portions: out, total: r2(total), short: r2(need) };
  }
  function crossTransfer(srcDb, dstDb, data) {
    var qty = Number(data.qty) || 0;
    if (!(qty > 0)) return { error: 'الكمية لازم أكبر من صفر' };
    var srcItem = (srcDb.items || []).filter(function (i) { return i.id === data.itemId; })[0];
    if (!srcItem) return { error: 'الصنف مش موجود في الشركة اللي بيطلع منها' };
    var have = physical(srcDb, srcItem.id);
    /* التحقق من المتاح مش من الفعلي: الكمية المحجوزة لأوامر بيع مفتوحة مش بتاعتنا ننقلها */
    var held = reserved(srcDb, srcItem.id);
    var free = Math.max(0, have - held);
    if (free < qty - 1e-9) {
      return { error: 'الكمية غير متاحة للنقل: ' + srcItem.name + ' — على المخزن ' + fmt(have) + '، محجوز لأوامر بيع ' + fmt(held) +
        '، المتاح ' + fmt(free) + '، المطلوب ' + fmt(qty) };
    }
    var srcWh = data.fromWh || ((srcDb.whs || [])[0] || {}).id;
    var fp = fifoPortions(srcDb, srcItem.id, qty, srcWh);
    if (fp.short > 1e-9) {
      var whNm = ((srcDb.whs || []).filter(function (w) { return w.id === srcWh; })[0] || {}).name || 'المخزن';
      var elseWhere = (srcDb.whs || []).filter(function (w) { return w.id !== srcWh; })
        .map(function (w) { return w.name + ': ' + fmt(physical(srcDb, srcItem.id, w.id)); }).join('، ');
      return { error: 'لوطات المخزون مش مكفية في ' + whNm + ' — المطلوب ' + fmt(qty) + ' والموجود فيه ' + fmt(physical(srcDb, srcItem.id, srcWh)) +
        (elseWhere ? ' — والباقي في ' + elseWhere : '') };
    }
    var totalCost = fp.total;
    var unitCost = qty > 0 ? r2(totalCost / qty) : 0;
    var date = data.date || today();
    var ref = uid('cx');
    var dstItem = (dstDb.items || []).filter(function (i) { return i.name === srcItem.name; })[0];
    var createdItem = false;
    if (!dstItem) {
      dstItem = { id: uid('i'), code: '', name: srcItem.name, unit: srcItem.unit || '', buy: 0, price: 0, min: 0, cost: 0,
        cat: srcItem.cat || 'product', types: [], units: [], costRows: [] };
      dstDb.items = dstDb.items || []; dstDb.items.push(dstItem); createdItem = true;
    }
    var outNo = nextNo(srcDb, 'CX');
    var dOut = { id: uid('d'), kind: 'cxout', no: outNo, date: date, toCo: data.toId || '', ref: ref,
      itemId: srcItem.id, itemName: srcItem.name, qty: qty, unitCost: unitCost, total: totalCost,
      note: data.note || '', status: 'posted', pairId: '', pairNo: '', lines: [{ itemId: srcItem.id, qty: qty, price: unitCost }] };
    srcDb.docs.push(dOut);
    addMove(srcDb, { itemId: srcItem.id, whId: srcWh, qty: -qty, cost: unitCost, kind: 'cx-out', docId: dOut.id, docNo: outNo });
    var inNo = nextNo(dstDb, 'CX');
    var dIn = { id: uid('d'), kind: 'cxin', no: inNo, date: date, fromCo: data.fromId || '', ref: ref,
      itemId: dstItem.id, itemName: dstItem.name, qty: qty, unitCost: unitCost, total: totalCost,
      note: data.note || '', status: 'posted', pairId: dOut.id, pairNo: outNo, lines: [{ itemId: dstItem.id, qty: qty, price: unitCost }] };
    dstDb.docs.push(dIn);
    dOut.pairId = dIn.id; dOut.pairNo = inNo;
    var dstWh = data.toWh || ((dstDb.whs || [])[0] || {}).id;
    /* بنسجل الداخل بلوطاته هو، فقيمته في الشركة التانية = نفس قيمة اللي طلع بالظبط */
    fp.portions.forEach(function (pt) {
      addMove(dstDb, { itemId: dstItem.id, whId: dstWh, qty: pt.qty, cost: pt.cost, kind: 'cx-in', docId: dIn.id, docNo: inNo });
    });
    log(srcDb, 'نقل بين الشركات (خارج)', outNo + ' — ' + srcItem.name + ' ' + fmt(qty) + ' — ' + money(totalCost));
    log(dstDb, 'نقل بين الشركات (داخل)', inNo + ' — ' + dstItem.name + ' ' + fmt(qty) + ' — ' + money(totalCost));
    return { ok: { out: dOut, in: dIn, unitCost: unitCost, totalCost: totalCost, createdItem: createdItem,
      srcValueAfter: stockValue(srcDb), dstValueAfter: stockValue(dstDb), dstItemId: dstItem.id } };
  }

  function createStocktake(db, data) {
    var linesIn = (data && data.lines) || [];
    if (!linesIn.length) return { error: 'مفيش أصناف اتعدّت' };
    /* تحقق قبل أي كتابة: العد الفعلي رقم ومش سالب — أي سطر غلط بيلغي المستند كله */
    for (var i = 0; i < linesIn.length; i++) {
      var l0 = linesIn[i];
      if (l0.counted === '' || l0.counted == null || !isFinite(Number(l0.counted))) return { error: 'العد الفعلي لازم يكون رقم' };
      if (Number(l0.counted) < 0) return { error: 'العد الفعلي مينفعش يكون سالب' };
    }
    var d = { id: uid('d'), kind: 'stocktake', no: nextNo(db, 'ST'), date: data.date || today(), whId: data.whId, lines: [], status: 'posted' };
    linesIn.forEach(function (l) {
      if (isSet(db.items.find(function (x) { return x.id === l.itemId; }))) return; // الطقم بيتجرد بقطعه
      var cur = physical(db, l.itemId, d.whId);
      var diff = (Number(l.counted) || 0) - cur;
      d.lines.push({ itemId: l.itemId, counted: Number(l.counted) || 0, before: cur, diff: diff });
      if (diff !== 0) addMove(db, { itemId: l.itemId, whId: d.whId, qty: diff, cost: avgCostIn(db, l.itemId, d.whId), kind: 'stocktake', docId: d.id, docNo: d.no });
    });
    /* مفيش فرق = مفيش مستند: ترحيل نفس الأرقام تاني مايعملش مستند فاضي */
    if (!d.lines.some(function (x) { return x.diff !== 0; })) return { error: 'مفيش أي فرق في الأصناف دي — مفيش حاجة تترحّل' };
    db.docs.push(d); log(db, 'جرد', d.no); return { ok: d };
  }
  function createDamage(db, data) {
    var shortD = shortOf(db, componentNeed(db, data.lines), data.whId);
    if (shortD) return { error: 'الرصيد غير كافي للتالف: ' + shortD.name + ' — على المخزن ' + fmt(shortD.have) + '، المطلوب ' + fmt(shortD.need) };
    var d = { id: uid('d'), kind: 'damage', no: nextNo(db, 'DM'), date: data.date || today(), whId: data.whId, lines: normLines(data.lines), reason: data.reason || '', status: 'posted' };
    db.docs.push(d);
    d.lines.forEach(function (l) { expandQty(db, l.itemId, baseQty(db, l)).forEach(function (e) { addMove(db, { itemId: e.itemId, whId: d.whId, qty: -e.qty, cost: avgCostIn(db, e.itemId, d.whId), kind: 'damage', docId: d.id, docNo: d.no }); }); });
    log(db, 'تالف', d.no); return { ok: d };
  }

  /* ---------- quotations & returns ---------- */
  function createQuotation(db, data) {
    var badLines = checkLines(data.lines, 'quotation'); if (badLines) return { error: 'مش هينفع نحفظ: ' + badLines };
    var d = { id: uid('d'), kind: 'quotation', no: nextNo(db, 'QT'), date: data.date || today(), partnerId: data.partnerId, lines: normLines(data.lines), status: 'open' };
    db.docs.push(d); log(db, 'عرض سعر', d.no); return d;
  }
  function quoteToSale(db, id) {
    var q = db.docs.find(function (x) { return x.id === id; });
    if (!q) return { error: 'العرض غير موجود' };
    if (q.convertedTo) return { error: 'اتحول بالفعل: ' + q.convertedTo };
    var so = createSO(db, { partnerId: q.partnerId, date: today(), lines: q.lines.map(function (l) { return { itemId: l.itemId, qty: l.qty, price: l.price, type: l.type || '', pieces: l.pieces || 0, unitName: l.unitName || '', factor: lineFactor(db, l) }; }) });
    q.convertedTo = so.no; q.status = 'closed';
    log(db, 'تحويل عرض سعر', q.no + ' → ' + so.no);
    return { ok: so };
  }
  /* تكلفة البيع الأصلية للصنف مع الطرف ده: من آخر فاتورة/تسليم مش معكوس.
     لو مفيش أصل، بنرجع لمتوسط المخزن (احتياطي). */
  function saleCostOf(db, itemId, partnerId) {
    var inv = (db.docs || []).filter(function (d) { return d.kind === 'invoice' && !d.reversed && d.partnerId === partnerId; }).slice(-1)[0];
    if (inv) {
      var ln = (inv.lines || []).filter(function (l) { return l.itemId === itemId && l.cost != null; }).slice(-1)[0];
      if (ln) return Number(ln.cost) || 0;
    }
    var so = (db.docs || []).filter(function (d) { return d.kind === 'sale' && d.partnerId === partnerId; }).slice(-1)[0];
    if (so) {
      var sl = (so.lines || []).filter(function (l) { return l.itemId === itemId && l.cost != null; }).slice(-1)[0];
      if (sl) return Number(sl.cost) || 0;
    }
    return avgCost(db, itemId);
  }
  function createReturn(db, data) {
    var badLines = checkLines(data.lines, 'return'); if (badLines) return { error: 'مش هينفع نحفظ: ' + badLines };
    var dir = data.dir === 'in' ? 'in' : 'out';
    if (dir === 'out') {
      var bad = (data.lines || []).find(function (l) { return physical(db, l.itemId, 'w1') < baseQty(db, l); });
      if (bad) return { error: 'الرصيد غير كافي للمرتجع' };
    }
    var d = { id: uid('d'), kind: 'ret', no: nextNo(db, 'RET'), date: data.date || today(), partnerId: data.partnerId, dir: dir, lines: normLines(data.lines), status: 'posted' };
    if (dir === 'in') {
      d.lines.forEach(function (l) { var tr = lineTaxRate(db, l.itemId); l.taxRate = tr; l.taxAmt = Math.round(l.qty * l.price * tr) / 100; });
      d.netAmt = d.lines.reduce(function (t, l) { return t + l.qty * l.price; }, 0);
      d.taxAmt = d.lines.reduce(function (t, l) { return t + (Number(l.taxAmt) || 0); }, 0);
      d.taxRegNo = taxInfo(db).regNo;
    }
    db.docs.push(d);
    d.lines.forEach(function (l) {
      /* المرتجع بيرجع بالتكلفة اللي البضاعة اتباعت بيها فعلاً (من بند الفاتورة/أمر البيع)،
         مش بمتوسط المخزن الحالي. المتوسط بيفضل احتياطي بس لو مفيش أصل نرجع له. */
      var backCost = saleCostOf(db, l.itemId, d.partnerId);
      l.retCost = dir === 'in' ? backCost : avgCost(db, l.itemId);
      expandQty(db, l.itemId, baseQty(db, l)).forEach(function (e) {
        addMove(db, { itemId: e.itemId, whId: 'w1', qty: dir === 'in' ? e.qty : -e.qty, cost: dir === 'in' ? backCost : avgCost(db, e.itemId), kind: 'return-' + dir, docId: d.id, docNo: d.no });
      });
    });
    log(db, dir === 'in' ? 'مرتجع عميل' : 'مرتجع لمورد', d.no); return { ok: d };
  }

  /* ---------- مراجعة الأرصدة: كل رقم في اللوحة لازم يتربط بمستنداته وحركاته ---------- */
  function reconcile(db) {
    var checks = [], accRows = [], partRows = [], stockRows = [];
    db.accounts.forEach(function (a) {
      var ins = 0, outs = 0, list = [];
      db.docs.forEach(function (d) {
        if (d.reversed) return;
        (d.pay || []).forEach(function (p) {
          if (p.accountId !== a.id) return;
          if (p.amount >= 0) ins += p.amount; else outs += -p.amount;
          list.push({ no: d.no, kind: d.kind, amount: p.amount, date: d.date });
        });
      });
      var opening = Number(a.opening) || 0;
      var calc = opening + ins - outs;
      var bal = accountBalance(db, a.id);
      accRows.push({ name: a.name, opening: opening, ins: ins, outs: outs, calc: calc, balance: bal, ok: Math.abs(calc - bal) < 0.005, docs: list });
    });
    db.partners.forEach(function (p) {
      var bal = partnerBalance(db, p.id);
      var docs = db.docs.filter(function (d) { return !d.reversed && d.partnerId === p.id; });
      /* حساب مستقل: الفواتير من سطورها، والتحصيلات من مبالغ الدفع مش من إجمالي المستند */
      var exp = 0;
      docs.forEach(function (d) {
        var lineSum = (d.lines || []).reduce(function (t, l) { return t + (Number(l.qty) || 0) * (Number(l.price) || 0); }, 0) + (Number(d.extra) || 0) + (Number(d.taxAmt) || 0);
        var paySum = (d.pay || []).reduce(function (t, x) { return t + (Number(x.amount) || 0); }, 0);
        if (d.kind === 'invoice') exp += lineSum;
        else if (d.kind === 'grn') exp -= lineSum;
        else if (d.kind === 'receipt') exp -= paySum;
        else if (d.kind === 'payment') exp -= paySum;
        else if (d.kind === 'ret') exp += (d.dir === 'out' ? lineSum : -lineSum);
      });
      partRows.push({ name: p.name, kind: p.kind, balance: bal, expect: exp, docs: docs.length, ok: Math.abs(exp - bal) < 0.5 });
    });
    db.items.forEach(function (it) {
      var mv = db.moves.filter(function (m) { return m.itemId === it.id; }).reduce(function (s, m) { return s + m.qty; }, 0);
      var ph = physical(db, it.id);
      var lq = lots(db, it.id).reduce(function (s, l) { return s + l.qty; }, 0);
      stockRows.push({ name: it.name, moves: mv, physical: ph, lotsQty: lq, value: stockValueFor(db, it.id), ok: Math.abs(mv - ph) < 1e-9 && Math.abs(lq - ph) < 1e-6 });
    });
    var badAcc = accRows.filter(function (r) { return !r.ok; }).length;
    var badPart = partRows.filter(function (r) { return !r.ok; }).length;
    var badStock = stockRows.filter(function (r) { return !r.ok; }).length;
    var orphan = db.docs.filter(function (d) { return d.auto && d.sourceId && !db.docs.some(function (x) { return x.id === d.sourceId; }); }).length;
    var danglingAuto = db.docs.filter(function (d) { return !d.reversed && d.auto && d.sourceId && db.docs.some(function (x) { return x.id === d.sourceId && x.reversed; }); }).length;
    checks.push({ label: 'أرصدة الخزائن والبنوك مطابقة لمستنداتها', ok: badAcc === 0, detail: badAcc ? badAcc + ' حساب مش مطابق' : 'كله مطابق' });
    checks.push({ label: 'أرصدة العملاء والموردين مطابقة لمستنداتهم', ok: badPart === 0, detail: badPart ? badPart + ' طرف مش مطابق' : 'كله مطابق' });
    checks.push({ label: 'أرصدة المخزون مطابقة للحركات', ok: badStock === 0, detail: badStock ? badStock + ' صنف مش مطابق' : 'كله مطابق' });
    checks.push({ label: 'مفيش مستند مالي تلقائي معلق من غير مستنده', ok: danglingAuto === 0, detail: danglingAuto ? danglingAuto + ' مستند معلق' : 'مفيش' });
    checks.push({ label: 'مفيش مستند مالي تلقائي بلا مصدر', ok: orphan === 0, detail: orphan ? orphan + ' مستند' : 'مفيش' });
    return { accounts: accRows, partners: partRows, stock: stockRows, checks: checks, ok: checks.every(function (c) { return c.ok; }) };
  }

  /* ---------- حاسبة الشريك السريع (منفصلة تماماً عن حسابات الشركة) ---------- */
  function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
  function pcBasisName(b) { return b === 'revenue' ? 'قيمة البيع' : (b === 'capital' ? 'رأس المال' : 'الربح الإجمالي'); }
  function partnerDeal(db, input) {
    var i = input || {};
    var capital = Math.max(0, Number(i.capital) || 0);
    var buyPer = Math.max(0, Number(i.buyPer) || 0);
    var allInPer = Math.max(0, Number(i.allInPer != null ? i.allInPer : i.labourPer) || 0);
    var sellPer = Math.max(0, Number(i.sellPer) || 0);
    var capLabour = i.capitalCoversLabour === true;
    var perUnit = r2(buyPer + (capLabour ? allInPer : 0));
    var units = perUnit > 0 ? Math.floor(capital / perUnit + 1e-9) : 0;
    var purchase = r2(units * buyPer);
    var allIn = r2(units * allInPer);
    var used = r2(purchase + (capLabour ? allIn : 0));
    var leftover = r2(capital - used);
    var revenue = r2(units * sellPer);
    var gross = r2(revenue - purchase - allIn);
    var unitProfit = r2(sellPer - buyPer - allInPer);
    var partnerTotal = r2(capital + gross);
    var returnPct = capital > 0 ? r2(gross / capital * 100) : 0;
    var steps = [];
    steps.push({ label: 'المبلغ اللي داخل معاك', formula: 'رأس مال الشريك', value: capital });
    steps.push({ label: 'سعر شراء الوحدة', formula: 'من التطبيق أو بإيدك', value: buyPer });
    steps.push({ label: 'التكليف الكلي للوحدة (كل حاجة غير الشراء)', formula: 'بيغطي العمالة وأي مصروف تاني', value: allInPer });
    steps.push({ label: 'سعر البيع للوحدة', formula: 'نفس سعر بيعك', value: sellPer });
    steps.push({ label: 'ربح الوحدة قبل أي نسبة', formula: fmt(sellPer) + ' − ' + fmt(buyPer) + ' − ' + fmt(allInPer), value: unitProfit });
    steps.push({ label: 'عدد الوحدات اللي المبلغ يشتريها', formula: fmt(capital) + ' ÷ ' + fmt(perUnit) + ' للوحدة (بناخد الصحيح)', value: units });
    steps.push({ label: 'تكلفة الشراء', formula: fmt(units) + ' × ' + fmt(buyPer), value: purchase });
    steps.push({ label: 'التكليف الكلي', formula: fmt(units) + ' × ' + fmt(allInPer), value: allIn });
    steps.push({ label: capLabour ? 'فلوس فاضلة من المبلغ (مش هتشتغل)' : 'فلوس فاضلة من المبلغ (التكليف مدفوع من بره)', formula: fmt(capital) + ' − ' + fmt(used), value: leftover });
    steps.push({ label: 'قيمة البيع (الإيراد)', formula: fmt(units) + ' × ' + fmt(sellPer), value: revenue, kind: 'total' });
    steps.push({ label: 'ربح الشريك', formula: fmt(revenue) + ' − ' + fmt(purchase) + ' − ' + fmt(allIn), value: gross, kind: 'total' });
    steps.push({ label: 'اللي يرجعله قبل أي نسبة (رأس المال + الربح)', formula: fmt(capital) + ' + ' + fmt(gross), value: partnerTotal, kind: 'total' });
    steps.push({ label: 'ربحه كنسبة من رأس المال', formula: fmt(gross) + ' ÷ ' + fmt(capital) + ' × 100', value: returnPct, text: fmt(returnPct) + '%' });
    return { capital: capital, buyPer: buyPer, allInPer: allInPer, sellPer: sellPer, capitalCoversLabour: capLabour,
      perUnit: perUnit, units: units, purchase: purchase, allIn: allIn, used: used, leftover: leftover,
      revenue: revenue, gross: gross, unitProfit: unitProfit, partnerTotal: partnerTotal, returnPct: returnPct, steps: steps };
  }
  /* نصيب الشريك — القاعدة اللي الكابتن قالها بنفسه (فويس نوت 10:07 م):
     الشريك 50% / غنيم شخصي 25% / غنيم ميتال 25%.
     والخسارة (فويس نوت 10:24 م): «مفيش خسارة على الشريك» — الخسارة 100% على الكابتن.
     كل النسب قابلة للتعديل، والافتراضي هو قاعدة الكابتن. */
  function partnerSplit(db, input) {
    var i = input || {};
    var d = partnerDeal(db, i);
    var sharePct = (i.sharePct == null || i.sharePct === '') ? 50 : (Number(i.sharePct) || 0);
    var lossPct = (i.lossPct == null || i.lossPct === '') ? 0 : (Number(i.lossPct) || 0);
    var captainPct = (i.captainPct == null || i.captainPct === '') ? 25 : (Number(i.captainPct) || 0);
    var companyPct = (i.companyPct == null || i.companyPct === '') ? 25 : (Number(i.companyPct) || 0);
    var profit = d.gross;
    var partnerShare = 0, captainShare = 0, companyAmt = 0, partnerLoss = 0, captainLoss = 0;
    if (profit >= 0) {
      partnerShare = r2(profit * sharePct / 100);
      captainShare = r2(profit * captainPct / 100);
      /* ممنوع أي رقم سالب: لو النسب زادت عن 100% بنقص من نصيب الكابتن الأول،
         ولو الشريك لوحده فوق 100% بنحدّه بالربح كله. فرق التقريب على الشركة. */
      if (partnerShare > profit) partnerShare = r2(profit);
      if (captainShare < 0) captainShare = 0;
      if (r2(partnerShare + captainShare) > profit) captainShare = r2(Math.max(0, profit - partnerShare));
      companyAmt = r2(profit - partnerShare - captainShare);
      if (companyAmt < 0) companyAmt = 0;
    } else {
      partnerLoss = r2(Math.abs(profit) * lossPct / 100);
      captainLoss = r2(profit + partnerLoss);   /* الباقي كله على الكابتن */
      captainShare = captainLoss;
      companyAmt = 0;
    }
    var partnerTake = r2(d.capital + (profit >= 0 ? partnerShare : -partnerLoss));
    var returnPct = d.capital > 0 ? r2((partnerTake - d.capital) / d.capital * 100) : 0;
    var steps = d.steps.slice(0, Math.max(0, d.steps.length - 2));
    steps.push({ label: profit >= 0 ? 'نصيب الشريك من الربح ' + fmt(sharePct) + '%' : 'نصيب الشريك من الخسارة ' + fmt(lossPct) + '%',
      formula: profit >= 0 ? fmt(profit) + ' × ' + fmt(sharePct) + '%' : fmt(Math.abs(profit)) + ' × ' + fmt(lossPct) + '%',
      value: profit >= 0 ? partnerShare : -partnerLoss });
    steps.push({ label: 'اللي يرجعله', formula: profit >= 0 ? fmt(d.capital) + ' + ' + fmt(partnerShare) : fmt(d.capital) + ' − ' + fmt(partnerLoss), value: partnerTake, kind: 'total' });
    steps.push({ label: 'على رأس ماله', formula: fmt(partnerTake - d.capital) + ' ÷ ' + fmt(d.capital) + ' × 100', value: returnPct, text: fmt(returnPct) + '%' });
    steps.push({ label: profit >= 0 ? 'نصيب غنيم الشخصي ' + fmt(captainPct) + '%' : 'الخسارة على غنيم ' + fmt(lossPct === 0 ? 100 : r2(100 - lossPct)) + '%',
      formula: profit >= 0 ? fmt(profit) + ' × ' + fmt(captainPct) + '%' : 'الباقي من الخسارة بعد نصيب الشريك', value: captainShare });
    steps.push({ label: 'نصيب شركة غنيم ميتال ' + fmt(companyPct) + '%', formula: profit >= 0 ? 'الربح − الشريك − غنيم (وفرق التقريب)' : 'صفر وقت الخسارة', value: companyAmt, kind: 'total' });
    return { deal: d, sharePct: sharePct, lossPct: lossPct, captainPct: captainPct, companyPct: companyPct, profit: profit,
      partnerShare: partnerShare, partnerLoss: partnerLoss, partnerTake: partnerTake, returnPct: returnPct,
      captainShare: captainShare, captainLoss: captainLoss, companyAmt: companyAmt, steps: steps };
  }
  /* حصة غنيم ميتل من الشريك: نصيب الشركة من نفس الصفقة، شاشة لوحدها */
  function companyShare(db, input) {
    var i = input || {};
    var d = partnerDeal(db, i);
    var basis = i.basis || 'profit';
    /* النسبة الافتراضية = نصيب الشركة الفعلي من تقسيم الحاسبة (الباقي بعد الشريك وغنيم)،
       مش 25% ثابتة. النسبة الثابتة كانت بتخلي شاشة «حصة غنيم» تعطي رقم مختلف عن الحاسبة. */
    var pct;
    if (i.pct == null || i.pct === '') {
      var sp0 = (i.sharePct == null || i.sharePct === '') ? 50 : (Number(i.sharePct) || 0);
      var cp0 = (i.captainPct == null || i.captainPct === '') ? 25 : (Number(i.captainPct) || 0);
      pct = Math.max(0, Math.min(100, r2(100 - sp0 - cp0)));
    } else pct = Number(i.pct) || 0;
    var autoBase = basis === 'revenue' ? d.revenue : (basis === 'capital' ? d.capital : d.gross);
    var manual = (i.base == null || i.base === '') ? null : Math.max(0, Number(i.base) || 0);
    var base = manual == null ? autoBase : manual;
    var raw = r2(base * pct / 100);
    var amount = raw > 0 ? raw : 0;
    var steps = [];
    steps.push({ label: 'الأساس: ' + (basis === 'revenue' ? 'قيمة البيع' : (basis === 'capital' ? 'رأس المال' : 'ربح الصفقة')), formula: manual == null ? 'بيجي من حاسبة الشريك' : 'إنت كتبته بإيدك', value: base });
    steps.push({ label: 'نسبة غنيم ميتل', formula: 'نسبة من الأساس', value: pct, text: fmt(pct) + '%' });
    steps.push({ label: 'حصة غنيم ميتل', formula: fmt(base) + ' × ' + fmt(pct) + '%', value: amount, kind: 'total' });
    return { deal: d, basis: basis, basisName: basis === 'revenue' ? 'قيمة البيع' : (basis === 'capital' ? 'رأس المال' : 'ربح الصفقة'),
      pct: pct, base: base, autoBase: autoBase, manual: manual, amount: amount, loss: d.gross < 0, steps: steps };
  }

  /* ---------- حسابي الشخصي (المالك): فلوسي أنا — بره حسابات الشركة والخزنة خالص ----------
     مابيلمسش docs ولا accounts ولا moves: مفيش مستند، مفيش خزنة، مفيش تقرير شركة.
     عشان كده أي حد يفتح الخزنة أو الملخص المالي مش هيشوفه. */
  function ownerAcc(db) {
    if (!db.ownerAcc || typeof db.ownerAcc !== 'object' || db.ownerAcc instanceof Array) db.ownerAcc = { name: 'حسابي الشخصي', entries: [] };
    if (!(db.ownerAcc.entries instanceof Array)) db.ownerAcc.entries = [];
    return db.ownerAcc;
  }
  function ownerBalances(acc) {
    var b = { totalIn: 0, totalOut: 0, balance: 0 };
    ((acc && acc.entries) || []).forEach(function (e) {
      var a = r2(Number(e.amount) || 0);
      if (a >= 0) b.totalIn = r2(b.totalIn + a); else b.totalOut = r2(b.totalOut - a);
      b.balance = r2(b.balance + a);
    });
    return b;
  }
  function ownerEntryAdd(acc, e) {
    var b = ownerBalances(acc);
    var amt = r2(Number(e.amount) || 0);
    var entry = { id: uid('oa'), ts: new Date().toISOString(), date: e.date || today(), type: e.type,
      label: e.label || '', amount: amt, balanceAfter: r2(b.balance + amt),
      pct: (e.pct == null || e.pct === '') ? null : Number(e.pct),
      base: (e.base == null || e.base === '') ? null : r2(Number(e.base) || 0),
      dealNo: e.dealNo || '', note: e.note || '', reversed: false };
    acc.entries.push(entry);
    return entry;
  }
  /* نصيبي الشخصي من صفقة الشريك = ربح الصفقة × نسبة غنيم الشخصي (من حاسبة الشريك) */
  function ownerShare(db, input) {
    var sp = partnerSplit(db, input);
    var amount = sp.profit > 0 ? r2(sp.captainShare) : 0;
    return { amount: amount, pct: sp.captainPct, base: r2(sp.profit), profit: r2(sp.profit), loss: sp.profit < 0 };
  }
  function ownerShareToday(db) {
    var d0 = today();
    return (ownerAcc(db).entries || []).filter(function (e) { return e.type === 'deal-share' && e.date === d0 && !e.reversed; })[0] || null;
  }
  function recordOwnerShare(db, input) {
    var acc = ownerAcc(db);
    var sh = ownerShare(db, input);
    if (!(sh.amount > 0)) return { error: sh.loss ? 'الصفقة خسرانة — مفيش نصيب شخصي يتسجل' : 'مفيش نصيب شخصي يتسجل — راجع أرقام حاسبة الشريك' };
    var prev = ownerShareToday(db);
    if (prev) return { error: 'نصيبك الشخصي مسجل النهارده (' + money(prev.amount) + ') — اعكسه الأول لو عايز تسجله تاني' };
    var e = ownerEntryAdd(acc, { date: today(), type: 'deal-share', label: 'نصيبي من صفقة شريك', amount: sh.amount,
      pct: sh.pct, base: sh.base, dealNo: (input && input.dealNo) || '', note: fmt(sh.base) + ' × ' + fmt(sh.pct) + '%' });
    log(db, 'نصيبي الشخصي', money(sh.amount));
    return { ok: e, share: sh };
  }
  function reverseOwnerEntry(db, entryId, reason) {
    var acc = ownerAcc(db);
    var e = (acc.entries || []).find(function (x) { return x.id === entryId; });
    if (!e) return { error: 'الحركة مش موجودة' };
    if (e.reversed) return { error: 'معكوسة بالفعل' };
    e.reversed = true; e.reversedAt = new Date().toISOString();
    var rev = ownerEntryAdd(acc, { date: today(), type: 'reversal', label: 'عكس: ' + e.label, amount: -e.amount,
      dealNo: e.dealNo, note: reason || ('عكس حركة ' + e.date) });
    log(db, 'عكس نصيبي الشخصي', money(e.amount));
    return { ok: rev };
  }

  /* ---------- حساب الشريك: رأس المال والربح المستحق والمسحوب — بره حسابات الشركة ---------- */
  function accBalances(acc) {
    var b = { capital: 0, profit: 0, withdrawn: 0 };
    (acc.entries || []).forEach(function (e) {
      b.capital = r2(b.capital + (Number(e.capitalDelta) || 0));
      b.profit = r2(b.profit + (Number(e.profitDelta) || 0));
      b.withdrawn = r2(b.withdrawn + (Number(e.withdrawnDelta) || 0));
    });
    b.remaining = r2(b.capital + b.profit);
    return b;
  }
  function accAddEntry(acc, e) {
    var b = accBalances(acc);
    var capD = r2(Number(e.capitalDelta) || 0), proD = r2(Number(e.profitDelta) || 0), wdD = r2(Number(e.withdrawnDelta) || 0);
    var entry = { id: uid('pe'), ts: new Date().toISOString(), date: e.date || today(), type: e.type,
      label: e.label || '', amount: r2(Number(e.amount) || 0),
      capitalDelta: capD, profitDelta: proD, withdrawnDelta: wdD,
      capitalAfter: r2(b.capital + capD), profitAfter: r2(b.profit + proD), withdrawnAfter: r2(b.withdrawn + wdD),
      dealId: e.dealId || '', dealNo: e.dealNo || '', note: e.note || '', reversed: false };
    acc.entries = acc.entries || [];
    acc.entries.push(entry);
    return entry;
  }
  function partnerAccCreate(db, data) {
    db.partnerAccs = db.partnerAccs || [];
    var acc = { id: uid('pa'), name: (data.name || 'شريك').trim(), phone: data.phone || '', note: data.note || '',
      status: 'open', createdAt: new Date().toISOString(), entries: [], deals: [] };
    db.partnerAccs.push(acc);
    var cap = Number(data.capital) || 0;
    if (cap > 0) accAddEntry(acc, { date: data.date, type: 'capital-in', label: 'رأس مال داخل', amount: cap, capitalDelta: cap, note: data.note || 'رأس المال' });
    log(db, 'حساب شريك', acc.name + (cap ? ' — ' + money(cap) : ''));
    return acc;
  }
  function partnerAcc(db, accId) { return (db.partnerAccs || []).find(function (a) { return a.id === accId; }) || null; }
  function recordPartnerDeal(db, accId, input) {
    var acc = partnerAcc(db, accId);
    if (!acc) return { error: 'حساب الشريك مش موجود' };
    var b = accBalances(acc);
    if (!(b.capital > 0)) return { error: 'مفيش رأس مال في الحساب — لازم يكون فيه فلوس شغالة الأول' };
    var i = input || {};
    var sp = partnerSplit(db, { capital: b.capital, buyPer: i.buyPer, allInPer: i.allInPer, sellPer: i.sellPer,
      capitalCoversLabour: i.capitalCoversLabour === true, sharePct: i.sharePct, lossPct: i.lossPct });
    if (!(sp.deal.units > 0)) return { error: 'المبلغ مش كافي يشتري ولا وحدة' };
    var no = 'PD-' + String((acc.deals || []).length + 1).padStart(5, '0');
    var deal = { id: uid('pd'), no: no, date: i.date || today(), accId: acc.id,
      capital: sp.deal.capital, buyPer: sp.deal.buyPer, allInPer: sp.deal.allInPer, sellPer: sp.deal.sellPer,
      capitalCoversLabour: sp.deal.capitalCoversLabour, sharePct: sp.sharePct, lossPct: sp.lossPct,
      units: sp.deal.units, purchase: sp.deal.purchase, allIn: sp.deal.allIn, leftover: sp.deal.leftover,
      revenue: sp.deal.revenue, profit: sp.profit, partnerShare: sp.partnerShare, partnerLoss: sp.partnerLoss };
    acc.deals = acc.deals || [];
    acc.deals.push(deal);
    accAddEntry(acc, { date: deal.date, type: 'deal', label: 'ربح صفقة ' + no, amount: sp.partnerShare,
      profitDelta: sp.partnerShare, dealId: deal.id, dealNo: no, note: sp.deal.units + ' وحدة × ' + fmt(sp.deal.sellPer) });
    log(db, 'صفقة شريك', no + ' — نصيبه ' + money(sp.partnerShare));
    return { ok: deal, entry: acc.entries[acc.entries.length - 1] };
  }
  function partnerWithdraw(db, accId, kind, data) {
    var acc = partnerAcc(db, accId);
    if (!acc) return { error: 'حساب الشريك مش موجود' };
    var b = accBalances(acc);
    var d = (data && data.date) || today();
    if (kind === 'profit') {
      if (!(b.profit > 0)) return { error: 'مفيش ربح مستحق يتسحب' };
      var e1 = accAddEntry(acc, { date: d, type: 'withdraw-profit', label: 'سحب الأرباح', amount: b.profit,
        profitDelta: -b.profit, withdrawnDelta: b.profit, note: (data && data.note) || 'سحب الربح ورأس المال فاضل' });
      log(db, 'سحب ربح شريك', acc.name + ' — ' + money(b.profit));
      return { ok: e1 };
    }
    if (kind === 'all') {
      if (!(b.remaining > 0)) return { error: 'مفيش حاجة تتسحب' };
      var e2 = accAddEntry(acc, { date: d, type: 'withdraw-all', label: 'سحب كل حاجة', amount: b.remaining,
        capitalDelta: -b.capital, profitDelta: -b.profit, withdrawnDelta: b.remaining, note: (data && data.note) || 'رأس المال + الربح — الصفقة اتقفلت' });
      if (!(b.capital - b.capital > 0)) acc.status = 'closed';
      log(db, 'سحب كل حاجة', acc.name + ' — ' + money(b.remaining));
      return { ok: e2 };
    }
    return { error: 'نوع سحب غير معروف' };
  }
  function reverseAccEntry(db, accId, entryId, reason) {
    var acc = partnerAcc(db, accId);
    if (!acc) return { error: 'حساب الشريك مش موجود' };
    var e = (acc.entries || []).find(function (x) { return x.id === entryId; });
    if (!e) return { error: 'الحركة مش موجودة' };
    if (e.reversed) return { error: 'معكوسة بالفعل' };
    e.reversed = true; e.reversedAt = new Date().toISOString();
    var rev = accAddEntry(acc, { date: today(), type: 'reversal', label: 'عكس: ' + e.label, amount: -e.amount,
      capitalDelta: -e.capitalDelta, profitDelta: -e.profitDelta, withdrawnDelta: -e.withdrawnDelta,
      dealId: e.dealId, dealNo: e.dealNo, note: reason || ('عكس حركة ' + e.date) });
    if (acc.status === 'closed' && accBalances(acc).remaining > 0) acc.status = 'open';
    log(db, 'عكس حركة شريك', acc.name + ' — ' + e.label);
    return { ok: rev };
  }

  /* إيراد للشركة: مستند عادي زي أي حركة مالية، بيتعكس ولا بيتمسح */
  function addIncome(db, data) {
    var amt = Number(data.amount) || 0;
    var d = { id: uid('d'), kind: 'income', no: nextNo(db, 'IN'), date: data.date || today(), note: data.note || '',
      source: data.source || '', ref: data.ref || '', status: 'posted',
      lines: [{ qty: 1, price: amt }], pay: [{ accountId: data.accountId, amount: amt }] };
    /* مصدر التوريد بالتفصيل: مين جابه ومن أنهي صفقة وبنسبة كام — بيتحفظ على المستند نفسه */
    if (data.src && typeof data.src === 'object') d.src = data.src;
    db.docs.push(d); log(db, 'إيراد', d.no + ' ' + money(amt));
    return d;
  }
  function incomeDoc(db, ref, date) {
    return db.docs.filter(function (d) { return d.kind === 'income' && !d.reversed && d.ref === ref && d.date === date; })[0] || null;
  }
  function incomeExists(db, ref, amount, date) {
    var d = incomeDoc(db, ref, date);
    if (!d) return false;
    return amount == null ? true : docTotal(d) === r2(amount);
  }

  /* الأسعار اللي كتبها البرنامج تلقائيًا (مُقدّرة) — محتاجة تأكيد المالك.
     البند في المدقق بيفضل أحمر لحد ما المالك يأكدها بنفسه. */
  function estPrices(db) {
    var out = [];
    (db.docs || []).forEach(function (d) {
      if (!d || d.reversed) return;
      (d.lines || []).forEach(function (l) {
        if (l && l.priceEst) out.push({ kind: 'سعر مُقدّر', docId: d.id, no: d.no, amt: Number(l.price) || 0, filled: l.priceFilled || '' });
      });
    });
    (db.moves || []).forEach(function (m) {
      if (m && m.costEst) out.push({ kind: 'تكلفة مُقدّرة', docId: m.docId || '', no: m.docNo || '', amt: Number(m.cost) || 0, filled: m.costFilled || '' });
    });
    return out;
  }
  /* سطور بسعر صفر في مستند بيع نهائي — بتتحصّل من العميل، فممنوع تتسعّر تلقائيًا.
     دي «محتاج تصحيح»: المالك هو اللي يكتب السعر الحقيقي. */
  var SALE_KINDS = { invoice: 1, sale: 1, ret: 1 };
  function zeroSaleLines(db) {
    var out = [];
    (db.docs || []).forEach(function (d) {
      if (!d || d.reversed || !SALE_KINDS[d.kind]) return;
      (d.lines || []).forEach(function (l, i) {
        if (!l || !l.itemId) return;
        if (Number(l.price) > 0) return;
        if (!(Number(l.qty) > 0 || Number(l.pieces) > 0)) return;
        var it = (db.items || []).filter(function (x) { return x && x.id === l.itemId; })[0] || {};
        out.push({ docId: d.id, no: d.no, kind: d.kind, line: i, item: it.name || l.itemId, qty: Number(l.qty) || 0 });
      });
    });
    return out;
  }
  function needsCorrection(d) { return !!(d && !d.reversed && SALE_KINDS[d.kind] && (d.lines || []).some(function (l) { return l && l.itemId && !(Number(l.price) > 0) && (Number(l.qty) > 0 || Number(l.pieces) > 0); })); }

  return { estPrices: estPrices, zeroSaleLines: zeroSaleLines, needsCorrection: needsCorrection, setWhole: setWhole, setWholeAvailable: setWholeAvailable, setLeftover: setLeftover, setRecipeBuy: setRecipeBuy, componentNeed: componentNeed, setPhysical: setPhysical, setReserved: setReserved, isSet: isSet, expandQty: expandQty, setAvailable: setAvailable, setCost: setCost, rowValue: rowValue, reconcile: reconcile, trace: trace, setActor: setActor, actorName: function () { return ACTOR; }, stockValueFor: stockValueFor, lots: lots,

    uid: uid, today: today, fmt: fmt, money: money, emptyDB: emptyDB, nextNo: nextNo, log: log,
    physical: physical, reserved: reserved, available: available, availableFor: availableFor, priceFor: priceFor, typesOf: typesOf, partnerPrice: partnerPrice, normLines: normLines, taxRate: taxRate, taxInfo: taxInfo, lineTaxRate: lineTaxRate, netTotal: netTotal, unitsOf: unitsOf, factorFor: factorFor, lineFactor: lineFactor, baseQty: baseQty, lineUnit: lineUnit, defaultUnit: defaultUnit, avgCost: avgCost, stockValue: stockValue, fifoPortions: fifoPortions,
    checkLines: checkLines, overpayGuard: overpayGuard, reserveGuard: reserveGuard, accountBalance: accountBalance, partnerBalance: partnerBalance, docTotal: docTotal, kpis: kpis, coProfit: coProfit, profitFor: profitFor, lineCost: lineCost, dayReport: dayReport, dayReportText: dayReportText, kindAr: kindAr,
    addOpening: addOpening, openingFor: openingFor, accountLedger: accountLedger,
    poRemaining: poRemaining, soRemaining: soRemaining, soToInvoice: soToInvoice,
    createPO: createPO, receivePO: receivePO, createSO: createSO, deliverSO: deliverSO, invoiceSO: invoiceSO,
    crossTransfer: crossTransfer, fifoPortions: fifoPortions, addReceipt: addReceipt, addPayment: addPayment, addExpense: addExpense, ensureExpCats: ensureExpCats, expCat: expCat, expCatName: expCatName, expenseSummary: expenseSummary, reverseDoc: reverseDoc, addMove: addMove,
    createPR: createPR, finishPR: finishPR, labourTotal: labourTotal, prTotal: prTotal, addPRMats: addPRMats, prMatsCost: prMatsCost,
    createTransfer: createTransfer, createStocktake: createStocktake, createDamage: createDamage,
    createQuotation: createQuotation, quoteToSale: quoteToSale, createReturn: createReturn,
    partnerDeal: partnerDeal, partnerSplit: partnerSplit, accBalances: accBalances, partnerAccCreate: partnerAccCreate, partnerAcc: partnerAcc, recordPartnerDeal: recordPartnerDeal, partnerWithdraw: partnerWithdraw, reverseAccEntry: reverseAccEntry, companyShare: companyShare, addIncome: addIncome, incomeExists: incomeExists, incomeDoc: incomeDoc, pcBasisName: pcBasisName,
    ownerAcc: ownerAcc, ownerBalances: ownerBalances, ownerShare: ownerShare, ownerShareToday: ownerShareToday, recordOwnerShare: recordOwnerShare, reverseOwnerEntry: reverseOwnerEntry,
    whLots: whLots, whValueFor: whValueFor, whValue: whValue, avgCostIn: avgCostIn,
    settingsOf: settingsOf, autoSettle: autoSettle, autoDocFor: autoDocFor, collectedFor: collectedFor
  };
})();
if (typeof module !== 'undefined') module.exports = GM;
