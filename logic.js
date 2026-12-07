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
  function nextNo(db, key) { db.seq[key] = (db.seq[key] || 0) + 1; return key + '-' + String(db.seq[key]).padStart(5, '0'); }

  function log(db, action, detail) {
    db.audit.unshift({ ts: new Date().toISOString(), user: 'admin', action: action, detail: detail || '' });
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
  function avgCost(db, itemId) {
    var ins = db.moves.filter(function (m) { return m.itemId === itemId && m.qty > 0; });
    var q = 0, v = 0;
    ins.forEach(function (m) { q += m.qty; v += m.qty * m.cost; });
    if (q > 0) return v / q;
    var it = db.items.find(function (i) { return i.id === itemId; });
    return it ? (it.cost || 0) : 0;
  }
  function openSales(db) {
    return db.docs.filter(function (d) { return d.kind === 'sale' && !d.reversed && (d.status === 'open' || d.status === 'delivered'); });
  }
  function reserved(db, itemId, exceptDocId) {
    var r = 0;
    openSales(db).forEach(function (d) {
      if (exceptDocId && d.id === exceptDocId) return;
      d.lines.forEach(function (l) { if (l.itemId === itemId) r += Math.max(0, l.qty - (l.delivered || 0)); });
    });
    return r;
  }
  function available(db, itemId) { return physical(db, itemId) - reserved(db, itemId); }
  /* what this document can still take from stock: its own reservation is not held against it */
  function availableFor(db, itemId, docId) { return physical(db, itemId) - reserved(db, itemId, docId); }
  function stockValue(db) {
    return db.items.reduce(function (s, it) { return s + physical(db, it.id) * avgCost(db, it.id); }, 0);
  }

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
    });
    return b; // positive = they owe us ; negative = we owe them
  }
  function docTotal(d) {
    return (d.lines || []).reduce(function (s, l) { return s + (l.qty * l.price); }, 0) + (d.extra || 0);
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
    var custDue = 0, suppDue = 0;
    db.partners.forEach(function (p) {
      var b = partnerBalance(db, p.id);
      if (p.kind === 'customer' && b > 0) custDue += b;
      if (p.kind === 'supplier' && b < 0) suppDue += -b;
    });
    var cash = 0, bank = 0;
    db.accounts.forEach(function (a) {
      var b = accountBalance(db, a.id);
      if (a.kind === 'cash') cash += b; else bank += b;
    });
    return {
      stock: stockValue(db), sales: sales, collections: coll, expenses: exp, payments: pay,
      custDue: custDue, suppDue: suppDue, cash: cash, bank: bank,
      openSO: openSales(db).length,
      openPO: db.docs.filter(function (d) { return d.kind === 'purchase' && !d.reversed && d.status === 'open'; }).length,
      lowStock: db.items.filter(function (i) { return available(db, i.id) <= (i.min || 0) && physical(db, i.id) > 0; }).length
    };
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
    if (!st.autoAccount) return null;
    if (autoDocFor(db, src.id)) return null;               // no double posting
    var amt = docTotal(src);
    if (!(amt > 0)) return null;
    var data = { partnerId: src.partnerId, amount: amt, accountId: st.autoAccount, date: src.date, ref: src.no, auto: true, sourceId: src.id };
    if (src.kind === 'invoice') return addReceipt(db, data);
    if (src.kind === 'grn') return addPayment(db, data);
    return null;
  }

  /* ---------- documents ---------- */
  function addMove(db, m) { db.moves.push(Object.assign({ id: uid('m'), date: today() }, m)); }

  /* every document line gets its own id so two lines of the same item stay separate */
  function normLines(lines) {
    return (lines || []).map(function (l) {
      return {
        id: l.id || uid('l'), itemId: l.itemId, qty: Number(l.qty) || 0,
        pieces: Number(l.pieces) || 0, type: l.type || '', price: Number(l.price) || 0
      };
    });
  }
  /* price of one piece: the product's price for that type wins, else the product's main price */
  function priceFor(db, itemId, type, kind) {
    var it = db.items.find(function (i) { return i.id === itemId; }) || {};
    if (kind === 'purchase') {
      if (type === 'وسط' && Number(it.buyMid)) return Number(it.buyMid);
      if (type === 'جانبي' && Number(it.buySide)) return Number(it.buySide);
      return Number(it.buy || it.cost || 0);
    }
    if (type === 'وسط' && Number(it.priceMid)) return Number(it.priceMid);
    if (type === 'جانبي' && Number(it.priceSide)) return Number(it.priceSide);
    return Number(it.price || 0);
  }

  function createPO(db, data) {
    var d = { id: uid('d'), kind: 'purchase', no: nextNo(db, 'PO'), date: data.date || today(), partnerId: data.partnerId, lines: normLines(data.lines), note: data.note || '', status: 'open', payMode: data.payMode || settingsOf(db).defaultPayMode };
    db.docs.push(d); log(db, 'إنشاء أمر شراء', d.no); return d;
  }
  function receivePO(db, poId) {
    var po = db.docs.find(function (x) { return x.id === poId; });
    if (!po || po.status !== 'open') return null;
    var grn = { id: uid('d'), kind: 'grn', no: nextNo(db, 'GRN'), date: today(), partnerId: po.partnerId, lines: po.lines.map(function (l) { return { id: uid('l'), itemId: l.itemId, qty: l.qty, price: l.price, type: l.type || '', pieces: l.pieces || 0 }; }), ref: po.no, status: 'posted', payMode: po.payMode || settingsOf(db).defaultPayMode };
    db.docs.push(grn);
    grn.lines.forEach(function (l) {
      addMove(db, { itemId: l.itemId, whId: 'w1', qty: l.qty, cost: l.price, kind: 'in', docId: grn.id, docNo: grn.no });
      var it = db.items.find(function (i) { return i.id === l.itemId; });
      if (it) it.cost = avgCost(db, it.id);
    });
    po.status = 'received'; po.receivedBy = grn.no;
    log(db, 'استلام أمر شراء', po.no + ' → ' + grn.no);
    grn.autoPayId = (autoSettle(db, grn) || {}).id || '';
    return grn;
  }
  function createSO(db, data) {
    var d = { id: uid('d'), kind: 'sale', no: nextNo(db, 'SO'), date: data.date || today(), partnerId: data.partnerId, lines: normLines(data.lines), note: data.note || '', status: 'open', payMode: data.payMode || settingsOf(db).defaultPayMode };
    db.docs.push(d); log(db, 'إنشاء أمر بيع', d.no); return d;
  }
  function deliverSO(db, soId) {
    var so = db.docs.find(function (x) { return x.id === soId; });
    if (!so || so.reversed) return { error: 'الأمر غير صالح' };
    var need = so.lines.filter(function (l) { return (l.delivered || 0) < l.qty; });
    if (!need.length) return { error: 'تم تسليم الأمر بالكامل' };
    for (var i = 0; i < need.length; i++) {
      var l = need[i];
      var want = l.qty - (l.delivered || 0);
      if (availableFor(db, l.itemId, so.id) < want) {
        var it = db.items.find(function (x) { return x.id === l.itemId; });
        return { error: 'الكمية غير متاحة: ' + (it ? it.name : l.itemId) + ' — المتاح ' + fmt(availableFor(db, l.itemId, so.id)) };
      }
    }
    var dn = { id: uid('d'), kind: 'delivery', no: nextNo(db, 'DN'), date: today(), partnerId: so.partnerId, ref: so.no, lines: need.map(function (l) { return { id: uid('l'), soLineId: l.id, itemId: l.itemId, qty: l.qty - (l.delivered || 0), price: l.price, type: l.type || '', pieces: l.pieces || 0 }; }), status: 'posted' };
    db.docs.push(dn);
    dn.lines.forEach(function (l) {
      var c = avgCost(db, l.itemId);
      addMove(db, { itemId: l.itemId, whId: 'w1', qty: -l.qty, cost: c, kind: 'out', docId: dn.id, docNo: dn.no });
      var sl = so.lines.find(function (x) { return x.id === l.soLineId; }) || so.lines.find(function (x) { return x.itemId === l.itemId && (x.delivered || 0) < x.qty; });
      if (sl) { sl.delivered = (sl.delivered || 0) + l.qty; sl.cost = c; }
    });
    if (so.lines.every(function (l) { return (l.delivered || 0) >= l.qty; })) so.status = 'delivered';
    log(db, 'تسليم أمر بيع', so.no + ' → ' + dn.no);
    return { ok: dn };
  }
  function invoiceSO(db, soId) {
    var so = db.docs.find(function (x) { return x.id === soId; });
    if (!so) return { error: 'الأمر غير موجود' };
    var dl = so.lines.filter(function (l) { return (l.delivered || 0) > 0; });
    if (!dl.length) return { error: 'لازم تسليم أول' };
    var already = db.docs.filter(function (d) { return d.kind === 'invoice' && d.ref === so.no && !d.reversed; });
    if (already.length) return { error: 'الأمر مفوتر بالفعل: ' + already[0].no };
    var inv = { id: uid('d'), kind: 'invoice', no: nextNo(db, 'INV'), date: today(), partnerId: so.partnerId, ref: so.no, status: 'posted', payMode: so.payMode || settingsOf(db).defaultPayMode,
      lines: dl.map(function (l) { return { id: uid('l'), soLineId: l.id, itemId: l.itemId, qty: l.delivered, price: l.price, type: l.type || '', pieces: l.pieces || 0 }; }) };
    db.docs.push(inv);
    if (so.lines.every(function (l) { return (l.delivered || 0) >= l.qty; })) so.status = 'invoiced';
    log(db, 'إصدار فاتورة', so.no + ' → ' + inv.no);
    inv.autoPayId = (autoSettle(db, inv) || {}).id || '';
    return { ok: inv };
  }
  function addReceipt(db, data) {
    var d = { id: uid('d'), kind: 'receipt', no: nextNo(db, 'RC'), date: data.date || today(), partnerId: data.partnerId, ref: data.ref || '', status: 'posted',
      lines: [{ id: uid('l'), qty: 1, price: Number(data.amount) || 0 }], pay: [{ accountId: data.accountId, amount: Number(data.amount) || 0 }] };
    if (data.auto) { d.auto = true; d.sourceId = data.sourceId || ''; }
    db.docs.push(d); log(db, data.auto ? 'تحصيل تلقائي' : 'تحصيل', d.no + ' ' + money(docTotal(d)) + (data.ref ? ' — ' + data.ref : '')); return d;
  }
  function addPayment(db, data) {
    var d = { id: uid('d'), kind: 'payment', no: nextNo(db, 'PY'), date: data.date || today(), partnerId: data.partnerId, ref: data.ref || '', status: 'posted',
      lines: [{ id: uid('l'), qty: 1, price: Number(data.amount) || 0 }], pay: [{ accountId: data.accountId, amount: -(Number(data.amount) || 0) }] };
    if (data.auto) { d.auto = true; d.sourceId = data.sourceId || ''; }
    db.docs.push(d); log(db, data.auto ? 'دفعة تلقائية' : 'دفعة لمورد', d.no + ' ' + money(docTotal(d)) + (data.ref ? ' — ' + data.ref : '')); return d;
  }
  function addExpense(db, data) {
    var d = { id: uid('d'), kind: 'expense', no: nextNo(db, 'EX'), date: data.date || today(), note: data.note || '', status: 'posted',
      lines: [{ qty: 1, price: Number(data.amount) || 0 }], pay: [{ accountId: data.accountId, amount: -(Number(data.amount) || 0) }] };
    db.docs.push(d); log(db, 'مصروف', d.no + ' ' + money(docTotal(d))); return d;
  }

  /* reversal: opposite entries, never deletion */
  function reverseDoc(db, docId, reason) {
    var d = db.docs.find(function (x) { return x.id === docId; });
    if (!d) return { error: 'المستند غير موجود' };
    if (d.reversed) return { error: 'معكوس بالفعل' };
    if (d.kind === 'purchase' && d.status === 'received') return { error: 'اعكس إذن الاستلام بدل أمر الشراء' };
    /* فاتورة عليها تحصيلات/دفعات مسجلة بالإيد: مانعكسش الفاتورة ونسيب التحصيل معلق برصيد وهمي */
    var linked = db.docs.filter(function (x) { return !x.reversed && !x.auto && x.ref === d.no && (x.kind === 'receipt' || x.kind === 'payment'); });
    if (linked.length) return { error: 'عليها مستندات مالية مسجلة (' + linked.map(function (x) { return x.no; }).join('، ') + ') — اعكسها الأول وبعدين اعكس ' + d.no };
    d.reversed = true; d.reversedAt = new Date().toISOString(); d.reason = reason || '';
    // stock: undo every move of this doc
    db.moves.filter(function (m) { return m.docId === d.id; }).forEach(function (m) {
      addMove(db, { itemId: m.itemId, whId: m.whId, qty: -m.qty, cost: m.cost, kind: 'reversal', docId: d.id, docNo: 'عكس ' + d.no });
    });
    // if reversing a delivery, release the SO quantities
    if (d.kind === 'delivery' && d.ref) {
      var so = db.docs.find(function (x) { return x.no === d.ref; });
      if (so) { d.lines.forEach(function (l) { var sl = so.lines.find(function (x) { return x.id === l.soLineId; }) || so.lines.find(function (x) { return x.itemId === l.itemId && (x.delivered || 0) > 0; }); if (sl) sl.delivered = Math.max(0, (sl.delivered || 0) - l.qty); }); so.status = 'open'; }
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
      if (so0) so0.status = so0.lines.every(function (l) { return (l.delivered || 0) >= l.qty; }) ? 'delivered' : 'open';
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
    var d = { id: uid('d'), kind: 'production', no: nextNo(db, 'PR'), date: data.date || today(),
      itemId: data.itemId, qty: Number(data.qty) || 0, stages: data.stages || [], note: data.note || '', status: 'open' };
    db.docs.push(d); log(db, 'أمر تشغيل', d.no); return d;
  }
  function labourTotal(d) { return (d.stages || []).reduce(function (s, x) { return s + (Number(x.pieces) || 0) * (Number(x.rate) || 0); }, 0); }
  function finishPR(db, id) {
    var d = db.docs.find(function (x) { return x.id === id; });
    if (!d || d.kind !== 'production') return { error: 'أمر التشغيل غير موجود' };
    if (d.status === 'done') return { error: 'الأمر مقفول بالفعل' };
    if (!(d.qty > 0)) return { error: 'الكمية لازم أكبر من صفر' };
    var lt = labourTotal(d);
    var unit = (lt + (Number(d.materials) || 0)) / d.qty;
    addMove(db, { itemId: d.itemId, whId: 'w1', qty: d.qty, cost: unit, kind: 'production', docId: d.id, docNo: d.no });
    var it = db.items.find(function (i) { return i.id === d.itemId; });
    if (it) it.cost = avgCost(db, it.id);
    d.status = 'done'; d.unitCost = unit; d.finishedAt = new Date().toISOString();
    log(db, 'إنهاء أمر تشغيل', d.no + ' — ' + fmt(d.qty) + ' × ' + fmt(unit));
    return { ok: d };
  }

  /* ---------- inventory operations ---------- */
  function createTransfer(db, data) {
    if (data.fromWh === data.toWh) return { error: 'المخزن نفسه' };
    var bad = (data.lines || []).find(function (l) { return physical(db, l.itemId, data.fromWh) < l.qty; });
    if (bad) { var it = db.items.find(function (i) { return i.id === bad.itemId; }); return { error: 'الرصيد غير كافي: ' + (it ? it.name : '') }; }
    var d = { id: uid('d'), kind: 'transfer', no: nextNo(db, 'TR'), date: data.date || today(), fromWh: data.fromWh, toWh: data.toWh, lines: normLines(data.lines), status: 'posted' };
    db.docs.push(d);
    d.lines.forEach(function (l) {
      var c = avgCost(db, l.itemId);
      addMove(db, { itemId: l.itemId, whId: d.fromWh, qty: -l.qty, cost: c, kind: 'transfer-out', docId: d.id, docNo: d.no });
      addMove(db, { itemId: l.itemId, whId: d.toWh, qty: l.qty, cost: c, kind: 'transfer-in', docId: d.id, docNo: d.no });
    });
    log(db, 'تحويل مخزون', d.no); return { ok: d };
  }
  function createStocktake(db, data) {
    var d = { id: uid('d'), kind: 'stocktake', no: nextNo(db, 'ST'), date: data.date || today(), whId: data.whId, lines: [], status: 'posted' };
    (data.lines || []).forEach(function (l) {
      var cur = physical(db, l.itemId, d.whId);
      var diff = (Number(l.counted) || 0) - cur;
      d.lines.push({ itemId: l.itemId, counted: Number(l.counted) || 0, before: cur, diff: diff });
      if (diff !== 0) addMove(db, { itemId: l.itemId, whId: d.whId, qty: diff, cost: avgCost(db, l.itemId), kind: 'stocktake', docId: d.id, docNo: d.no });
    });
    db.docs.push(d); log(db, 'جرد', d.no); return { ok: d };
  }
  function createDamage(db, data) {
    var bad = (data.lines || []).find(function (l) { return physical(db, l.itemId, data.whId) < l.qty; });
    if (bad) return { error: 'الرصيد غير كافي للتالف' };
    var d = { id: uid('d'), kind: 'damage', no: nextNo(db, 'DM'), date: data.date || today(), whId: data.whId, lines: normLines(data.lines), reason: data.reason || '', status: 'posted' };
    db.docs.push(d);
    d.lines.forEach(function (l) { addMove(db, { itemId: l.itemId, whId: d.whId, qty: -l.qty, cost: avgCost(db, l.itemId), kind: 'damage', docId: d.id, docNo: d.no }); });
    log(db, 'تالف', d.no); return { ok: d };
  }

  /* ---------- quotations & returns ---------- */
  function createQuotation(db, data) {
    var d = { id: uid('d'), kind: 'quotation', no: nextNo(db, 'QT'), date: data.date || today(), partnerId: data.partnerId, lines: normLines(data.lines), status: 'open' };
    db.docs.push(d); log(db, 'عرض سعر', d.no); return d;
  }
  function quoteToSale(db, id) {
    var q = db.docs.find(function (x) { return x.id === id; });
    if (!q) return { error: 'العرض غير موجود' };
    if (q.convertedTo) return { error: 'اتحول بالفعل: ' + q.convertedTo };
    var so = createSO(db, { partnerId: q.partnerId, date: today(), lines: q.lines.map(function (l) { return { itemId: l.itemId, qty: l.qty, price: l.price, type: l.type || '', pieces: l.pieces || 0 }; }) });
    q.convertedTo = so.no; q.status = 'closed';
    log(db, 'تحويل عرض سعر', q.no + ' → ' + so.no);
    return { ok: so };
  }
  function createReturn(db, data) {
    var dir = data.dir === 'in' ? 'in' : 'out';
    if (dir === 'out') {
      var bad = (data.lines || []).find(function (l) { return physical(db, l.itemId, 'w1') < l.qty; });
      if (bad) return { error: 'الرصيد غير كافي للمرتجع' };
    }
    var d = { id: uid('d'), kind: 'ret', no: nextNo(db, 'RET'), date: data.date || today(), partnerId: data.partnerId, dir: dir, lines: normLines(data.lines), status: 'posted' };
    db.docs.push(d);
    d.lines.forEach(function (l) {
      addMove(db, { itemId: l.itemId, whId: 'w1', qty: dir === 'in' ? l.qty : -l.qty, cost: avgCost(db, l.itemId), kind: 'return-' + dir, docId: d.id, docNo: d.no });
    });
    log(db, dir === 'in' ? 'مرتجع عميل' : 'مرتجع لمورد', d.no); return { ok: d };
  }

  return {
    uid: uid, today: today, fmt: fmt, money: money, emptyDB: emptyDB, nextNo: nextNo, log: log,
    physical: physical, reserved: reserved, available: available, availableFor: availableFor, priceFor: priceFor, normLines: normLines, avgCost: avgCost, stockValue: stockValue,
    accountBalance: accountBalance, partnerBalance: partnerBalance, docTotal: docTotal, kpis: kpis,
    addOpening: addOpening, openingFor: openingFor, accountLedger: accountLedger,
    createPO: createPO, receivePO: receivePO, createSO: createSO, deliverSO: deliverSO, invoiceSO: invoiceSO,
    addReceipt: addReceipt, addPayment: addPayment, addExpense: addExpense, reverseDoc: reverseDoc, addMove: addMove,
    createPR: createPR, finishPR: finishPR, labourTotal: labourTotal,
    createTransfer: createTransfer, createStocktake: createStocktake, createDamage: createDamage,
    createQuotation: createQuotation, quoteToSale: quoteToSale, createReturn: createReturn,
    settingsOf: settingsOf, autoSettle: autoSettle, autoDocFor: autoDocFor, collectedFor: collectedFor
  };
})();
if (typeof module !== 'undefined') module.exports = GM;
