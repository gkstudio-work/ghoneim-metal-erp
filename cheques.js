/* GHONEIM METAL — وحدة الشيكات (no DOM، ومن غير أي أثر على الدفتر اللي بيدخل).
   كل دالة بتاخد الدفتر وبترجّع نتيجة جديدة: {ok: ...} أو {error: ...}.
   الدفتر الأصلي مابيتلمسش خالص — اللي بيتغيّر بيبقى في نسخة جديدة بترجع في .book

   الفكرة الأساسية: الشيك مش فلوس. الشيك بيفضل «ورقة» في المحفظة،
   ورصيد الخزنة/البنك مابيتغيّرش غير لما الشيك يتحصل فعلاً.
   عند التحصيل بيتسجل مستند مالي حقيقي في نفس دفتر logic.js:
     شيك وارد من عميل  → مستند تحصيل (receipt) بيزوّد الحساب وبيقلل رصيد العميل
     شيك صادر لمورد    → مستند دفعة (payment) بيقلل الحساب وبيقلل اللي علينا للمورد
   والمرتجع بيعكس المستند ده، فالرصيدين بيرجعوا زي ما كانوا بالظبط.
   الإلغاء مابيمسحش الشيك، بيسجّل حالة بس. */
var CHEQUE = (function () {
  var GMlib = (typeof module !== 'undefined' && module.exports) ? require('./logic.js')
    : (typeof GM !== 'undefined' ? GM : null);

  var STATUS = { wallet: 'wallet', deposited: 'deposited', collected: 'collected', returned: 'returned', cancelled: 'cancelled' };
  var STATUS_AR = { wallet: 'في المحفظة', deposited: 'مودع برسم التحصيل', collected: 'محصل', returned: 'مرتجع', cancelled: 'ملغي' };
  var DIR_AR = { in: 'وارد من عميل', out: 'صادر لمورد' };
  var BUCKETS = [
    { key: 'overdue', label: 'استحقاقه فات' },
    { key: 'due7', label: 'هيستحق خلال 7 يوم' },
    { key: 'due30', label: 'هيستحق خلال 30 يوم' },
    { key: 'later', label: 'بعد 30 يوم' }
  ];

  function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
  function num(n) { var v = Number(n); return isFinite(v) ? v : 0; }
  function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
  function nowISO() { return new Date().toISOString(); }
  function todayStr() { return new Date().toISOString().slice(0, 10); }
  function isDate(s) {
    return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z'));
  }
  function addDays(s, n) {
    var d = new Date(s + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  /* عدد الأيام من a لـ b: موجب = b بعد a */
  function daysBetween(a, b) {
    return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
  }
  function currencyOf(book, acc) {
    var c = acc && acc.currency ? acc.currency : ((book && book.meta && book.meta.currency) || 'EGP');
    return String(c || 'EGP').toUpperCase().trim();
  }
  function partnerName(book, id) {
    var p = ((book && book.partners) || []).filter(function (x) { return x.id === id; })[0];
    return p ? p.name : '';
  }
  function accountOf(book, id) {
    return ((book && book.accounts) || []).filter(function (a) { return a.id === id; })[0] || null;
  }
  function findCheque(book, id) {
    return ((book && book.cheques) || []).filter(function (c) { return c.id === id; })[0] || null;
  }

  /* نسخة جديدة من الدفتر فيها مكان الشيكات — الدفتر اللي بيدخل مابيتغيّرش */
  function bookWithCheques(book) {
    var nb = clone(book) || GMlib.emptyDB();
    if (!(nb.cheques instanceof Array)) nb.cheques = [];
    if (!nb.seq) nb.seq = {};
    if (!(nb.seq.CHQ >= 0)) nb.seq.CHQ = 0;
    return nb;
  }
  function emptyBook(startDate) {
    var nb = GMlib.emptyDB(startDate);
    nb.cheques = [];
    nb.seq.CHQ = 0;
    if (!nb.meta.currency) nb.meta.currency = 'EGP';
    return nb;
  }
  /* ترقيم الشيكات — على النسخة الجديدة، مش على الدفتر الأصلي */
  function takeNo(nb, key) {
    nb.seq[key] = (nb.seq[key] || 0) + 1;
    return key + '-' + String(nb.seq[key]).padStart(5, '0');
  }
  function pushHistory(c, action, note) {
    c.history = c.history || [];
    c.history.push({ at: nowISO(), action: action, status: c.status, note: note || '' });
  }

  /* ---------- إضافة شيك ---------- */
  function addCheque(book, data) {
    if (!book || !(book.partners instanceof Array)) return { error: 'الدفتر غير صالح' };
    var i = data || {};
    var dir = i.dir === 'out' ? 'out' : (i.dir === 'in' ? 'in' : '');
    if (!dir) return { error: 'حدد نوع الشيك: وارد من عميل ولا صادر لمورد' };
    var p = book.partners.filter(function (x) { return x.id === i.partnerId; })[0];
    if (!p) return { error: 'الطرف مش موجود — اختار العميل أو المورد الأول' };
    var wantKind = dir === 'in' ? 'customer' : 'supplier';
    if (p.kind && p.kind !== wantKind) {
      return { error: (dir === 'in' ? 'الشيك الوارد لازم يكون من عميل، و' : 'الشيك الصادر لازم يكون لمورد، و') + p.name +
        ' مسجل ' + (p.kind === 'customer' ? 'عميل' : 'مورد') };
    }
    var amount = r2(i.amount);
    if (!(amount > 0)) return { error: 'مبلغ الشيك لازم أكبر من صفر' };
    var number = String(i.number == null ? '' : i.number).trim();
    if (!number) return { error: 'رقم الشيك مطلوب' };
    var bank = String(i.bank == null ? '' : i.bank).trim();
    if (!bank) return { error: 'اسم البنك مطلوب' };
    var issueDate = i.issueDate || i.date || todayStr();
    if (!isDate(issueDate)) return { error: 'تاريخ الشيك لازم يكون بصيغة YYYY-MM-DD' };
    var dueDate = i.dueDate || issueDate;
    if (!isDate(dueDate)) return { error: 'تاريخ الاستحقاق لازم يكون بصيغة YYYY-MM-DD' };
    if (dueDate < issueDate) return { error: 'تاريخ الاستحقاق قبل تاريخ الشيك — راجع التواريخ' };
    var cur = String(i.currency || currencyOf(book, null)).toUpperCase().trim();
    var rate = (i.fxRate == null || i.fxRate === '') ? 1 : num(i.fxRate);
    if (!(rate > 0)) return { error: 'سعر التحويل لازم أكبر من صفر' };
    /* نفس الشيك ماتتسجلش مرتين: نفس البنك ونفس الرقم على نفس الطرف */
    var dup = (book.cheques || []).filter(function (c) {
      return c.bank === bank && c.number === number && c.partnerId === p.id && c.status !== STATUS.cancelled;
    })[0];
    if (dup) return { error: 'الشيك ده مسجل قبل كده (' + dup.no + ') — نفس البنك ونفس الرقم على ' + p.name };

    var nb = bookWithCheques(book);
    var acc = i.accountId ? accountOf(nb, i.accountId) : null;
    if (i.accountId && !acc) return { error: 'الحساب مش موجود' };
    var c = {
      id: GMlib.uid('q'), no: takeNo(nb, 'CHQ'), dir: dir,
      partnerId: p.id, partnerName: p.name,
      number: number, bank: bank, branch: String(i.branch || '').trim(),
      currency: cur, amount: amount, fxRate: rate,
      issueDate: issueDate, dueDate: dueDate,
      status: STATUS.wallet, accountId: acc ? acc.id : '',
      ref: String(i.ref || '').trim(), note: String(i.note || '').trim(),
      createdAt: nowISO(), history: []
    };
    pushHistory(c, 'add', 'اتسجل في المحفظة — ' + c.currency + ' ' + GMlib.fmt(amount));
    nb.cheques.push(c);
    GMlib.log(nb, 'شيك جديد', c.no + ' — ' + DIR_AR[dir] + ' — ' + p.name + ' — ' + GMlib.money(amount));
    return { ok: c, book: nb };
  }

  /* ---------- إيداع برسم التحصيل (لسه مفيش فلوس في الحساب) ---------- */
  function depositCheque(book, id, data) {
    var d = data || {};
    var nb = bookWithCheques(book);
    var c = findCheque(nb, id);
    if (!c) return { error: 'الشيك مش موجود' };
    if (c.status === STATUS.deposited) return { error: 'الشيك مودع بالفعل (' + c.no + ')' };
    if (c.status === STATUS.collected) return { error: 'الشيك اتحصل خلاص (' + c.no + ')' };
    if (c.status === STATUS.cancelled) return { error: 'الشيك ملغي — ميتودعش' };
    if (c.status !== STATUS.wallet && c.status !== STATUS.returned) {
      return { error: 'الشيك في حالة ' + STATUS_AR[c.status] + ' — ميتودعش' };
    }
    if (d.accountId) {
      var acc = accountOf(nb, d.accountId);
      if (!acc) return { error: 'الحساب مش موجود' };
      c.accountId = acc.id;
    }
    var date = d.date || todayStr();
    if (!isDate(date)) return { error: 'تاريخ الإيداع لازم يكون بصيغة YYYY-MM-DD' };
    c.status = STATUS.deposited;
    c.depositDate = date;
    pushHistory(c, 'deposit', 'مودع برسم التحصيل' + (d.accountId ? ' — ' + accountOf(nb, d.accountId).name : ''));
    GMlib.log(nb, 'إيداع شيك', c.no + ' — ' + c.bank + ' — ' + GMlib.money(c.amount));
    return { ok: c, book: nb };
  }

  /* ---------- التحصيل: هنا بس الفلوس بتتحرك ---------- */
  function collectCheque(book, id, data) {
    var d = data || {};
    var nb = bookWithCheques(book);
    var c = findCheque(nb, id);
    if (!c) return { error: 'الشيك مش موجود' };
    if (c.status === STATUS.collected) return { error: 'الشيك متحصل بالفعل (' + c.no + ')' };
    if (c.status === STATUS.cancelled) return { error: 'الشيك ملغي — ميتحصلش' };
    if (c.status === STATUS.returned) return { error: 'الشيك رجع — لازم يتودع تاني قبل التحصيل' };
    if (c.status !== STATUS.wallet && c.status !== STATUS.deposited) {
      return { error: 'الشيك في حالة ' + STATUS_AR[c.status] + ' — ميتحصلش' };
    }
    if (!d.accountId) return { error: 'اختار الخزنة أو البنك اللي الفلوس داخلة عليه' };
    var acc = accountOf(nb, d.accountId);
    if (!acc) return { error: 'الحساب مش موجود' };
    var date = d.date || todayStr();
    if (!isDate(date)) return { error: 'تاريخ التحصيل لازم يكون بصيغة YYYY-MM-DD' };
    var accCur = currencyOf(nb, acc);
    var rate = c.currency === accCur ? 1 : num(d.fxRate);
    if (!(rate > 0)) {
      return { error: 'الشيك بـ' + c.currency + ' والحساب بـ' + accCur + ' — اكتب سعر التحويل (الشيك بكام من عملة الحساب)' };
    }
    var post = r2(c.amount * rate);
    if (!(post > 0)) return { error: 'المبلغ بعد التحويل صفر — راجع سعر التحويل' };

    var isIn = c.dir === 'in';
    var doc = {
      id: GMlib.uid('d'), kind: isIn ? 'receipt' : 'payment',
      no: takeNo(nb, isIn ? 'RC' : 'PY'), date: date,
      partnerId: c.partnerId, ref: c.no, status: 'posted',
      lines: [{ id: GMlib.uid('l'), qty: 1, price: post }],
      pay: [{ accountId: acc.id, amount: isIn ? post : -post }],
      chequeId: c.id, chequeNo: c.number, chequeBank: c.bank,
      currency: c.currency, origAmount: c.amount, fxRate: rate,
      note: 'شيك ' + c.number + ' — ' + c.bank
    };
    nb.docs.push(doc);
    c.status = STATUS.collected;
    c.collectedDate = date;
    c.accountId = acc.id;
    c.postedAmount = post;
    c.fxRate = rate;
    c.docId = doc.id;
    c.docNo = doc.no;
    pushHistory(c, 'collect', doc.no + ' — ' + acc.name + ' ' + GMlib.money(post));
    GMlib.log(nb, 'تحصيل شيك', c.no + ' → ' + doc.no + ' — ' + GMlib.money(post));
    return { ok: c, doc: doc, book: nb };
  }

  /* ---------- المرتجع: بيرجّع رصيد الطرف زي ما كان ---------- */
  function returnCheque(book, id, data) {
    var d = data || {};
    var nb = bookWithCheques(book);
    var c = findCheque(nb, id);
    if (!c) return { error: 'الشيك مش موجود' };
    if (c.status === STATUS.returned) return { error: 'الشيك مسجل مرتجع بالفعل (' + c.no + ')' };
    if (c.status === STATUS.cancelled) return { error: 'الشيك ملغي — ميتسجلش مرتجع' };
    if (c.status !== STATUS.deposited && c.status !== STATUS.collected) {
      return { error: 'الشيك لسه في المحفظة — مفيش تحصيل يترجع' };
    }
    var date = d.date || todayStr();
    if (!isDate(date)) return { error: 'تاريخ الرجوع لازم يكون بصيغة YYYY-MM-DD' };
    var reason = String(d.reason || '').trim();
    var reversedDoc = null;
    if (c.docId) {
      var doc = nb.docs.filter(function (x) { return x.id === c.docId; })[0];
      if (doc && !doc.reversed) {
        doc.reversed = true;
        doc.reversedAt = nowISO();
        doc.reason = 'شيك مرتجع — ' + c.no + (reason ? ' — ' + reason : '');
        reversedDoc = doc;
      }
    }
    c.status = STATUS.returned;
    c.returnedDate = date;
    c.returnReason = reason;
    pushHistory(c, 'return', 'مرتجع' + (reason ? ' — ' + reason : '') + (reversedDoc ? ' — عكس ' + reversedDoc.no : ' — مفيش تحصيل يتعكس'));
    GMlib.log(nb, 'شيك مرتجع', c.no + ' — ' + c.partnerName + ' — ' + GMlib.money(c.amount) + (reversedDoc ? ' (عكس ' + reversedDoc.no + ')' : ''));
    return { ok: c, reversed: reversedDoc, book: nb };
  }

  /* ---------- الإلغاء: بيسجّل حالة، مابيمسحش الشيك ---------- */
  function cancelCheque(book, id, data) {
    var d = data || {};
    var nb = bookWithCheques(book);
    var c = findCheque(nb, id);
    if (!c) return { error: 'الشيك مش موجود' };
    if (c.status === STATUS.cancelled) return { error: 'الشيك ملغي بالفعل (' + c.no + ')' };
    if (c.status === STATUS.collected) return { error: 'الشيك اتحصل — اعمل مرتجع الأول وبعدين الغيه' };
    var date = d.date || todayStr();
    if (!isDate(date)) return { error: 'تاريخ الإلغاء لازم يكون بصيغة YYYY-MM-DD' };
    var reason = String(d.reason || '').trim();
    c.status = STATUS.cancelled;
    c.cancelledDate = date;
    c.cancelReason = reason;
    pushHistory(c, 'cancel', 'ملغي' + (reason ? ' — ' + reason : ''));
    GMlib.log(nb, 'إلغاء شيك', c.no + ' — ' + c.partnerName + (reason ? ' — ' + reason : ''));
    return { ok: c, book: nb };
  }

  /* ---------- قراءة ---------- */
  function chequeById(book, id) { var c = findCheque(book, id); return c ? clone(c) : null; }

  function isOpen(c) { return c && (c.status === STATUS.wallet || c.status === STATUS.deposited); }

  function listCheques(book, filter) {
    var f = filter || {};
    var out = ((book && book.cheques) || []).filter(function (c) {
      if (f.dir && c.dir !== f.dir) return false;
      if (f.status && c.status !== f.status) return false;
      if (f.partnerId && c.partnerId !== f.partnerId) return false;
      if (f.bank && c.bank !== f.bank) return false;
      if (f.currency && c.currency !== String(f.currency).toUpperCase()) return false;
      if (f.from && c.dueDate < f.from) return false;
      if (f.to && c.dueDate > f.to) return false;
      if (f.openOnly && !isOpen(c)) return false;
      return true;
    });
    out.sort(function (a, b) {
      if (a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
      return a.no < b.no ? -1 : a.no > b.no ? 1 : 0;
    });
    return out.map(clone);
  }

  function sumByCurrency(rows) {
    var t = {};
    rows.forEach(function (r) { t[r.currency] = r2((t[r.currency] || 0) + num(r.amount)); });
    return t;
  }

  /* ---------- أعمار الشيكات ---------- */
  function chequeAging(book, asOf, opts) {
    var o = opts || {};
    var d0 = isDate(asOf) ? asOf : todayStr();
    var rows = [];
    ((book && book.cheques) || []).forEach(function (c) {
      if (!isOpen(c)) return;                          // المحصل والمرتجع والملغي مش مستحقين
      if (o.dir && c.dir !== o.dir) return;
      if (o.partnerId && c.partnerId !== o.partnerId) return;
      if (o.currency && c.currency !== String(o.currency).toUpperCase()) return;
      var days = daysBetween(d0, c.dueDate);            // موجب = لسه هيستحق
      var key = days < 0 ? 'overdue' : (days <= 7 ? 'due7' : (days <= 30 ? 'due30' : 'later'));
      rows.push({
        id: c.id, no: c.no, dir: c.dir, partnerId: c.partnerId, partnerName: c.partnerName,
        bank: c.bank, number: c.number, currency: c.currency, amount: c.amount,
        dueDate: c.dueDate, status: c.status, days: days, bucket: key
      });
    });
    rows.sort(function (a, b) {
      if (a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
      return a.no < b.no ? -1 : a.no > b.no ? 1 : 0;
    });
    var buckets = {};
    BUCKETS.forEach(function (b) {
      var inB = rows.filter(function (r) { return r.bucket === b.key; });
      buckets[b.key] = { key: b.key, label: b.label, count: inB.length, amounts: sumByCurrency(inB), rows: inB };
    });
    return {
      asOf: d0, rows: rows, buckets: buckets,
      order: BUCKETS.map(function (b) { return b.key; }),
      totals: sumByCurrency(rows), count: rows.length
    };
  }

  /* ---------- شيكات طرف واحد + التراكمي ---------- */
  function partnerCheques(book, partnerId, opts) {
    var o = opts || {};
    var all = ((book && book.cheques) || []).filter(function (c) { return c.partnerId === partnerId; });
    if (o.dir) all = all.filter(function (c) { return c.dir === o.dir; });
    all.sort(function (a, b) {
      if (a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
      return a.no < b.no ? -1 : a.no > b.no ? 1 : 0;
    });
    var run = {}, runOpen = {};
    var rows = all.map(function (c) {
      run[c.currency] = r2((run[c.currency] || 0) + num(c.amount));
      var r = {
        id: c.id, no: c.no, dir: c.dir, bank: c.bank, number: c.number,
        currency: c.currency, amount: c.amount, dueDate: c.dueDate, status: c.status,
        cum: run[c.currency]
      };
      if (isOpen(c)) {
        runOpen[c.currency] = r2((runOpen[c.currency] || 0) + num(c.amount));
        r.cumOpen = runOpen[c.currency];
      } else {
        r.cumOpen = runOpen[c.currency] || 0;
      }
      return r;
    });
    var byStatus = {};
    Object.keys(STATUS).forEach(function (s) {
      var inS = all.filter(function (c) { return c.status === s; });
      byStatus[s] = { count: inS.length, amounts: sumByCurrency(inS) };
    });
    return {
      partnerId: partnerId, partnerName: partnerName(book, partnerId),
      rows: rows, count: rows.length,
      totals: sumByCurrency(all),
      openTotals: sumByCurrency(all.filter(isOpen)),
      byStatus: byStatus
    };
  }

  /* ---------- الأثر على الأرصدة ---------- */
  /* الفرق اللي الشيك عمله فعلاً: صفر لغاية التحصيل، وسالب/موجب بعد التحصيل، وصفر تاني بعد المرتجع */
  function chequeEffect(book, id) {
    var c = findCheque(book, id);
    if (!c) return { error: 'الشيك مش موجود' };
    var live = c.docId ? ((book.docs || []).filter(function (d) { return d.id === c.docId; })[0] || null) : null;
    var posted = live && !live.reversed ? r2(GMlib.docTotal(live)) : 0;
    var isIn = c.dir === 'in';
    return {
      id: c.id, no: c.no, status: c.status, currency: c.currency, amount: c.amount,
      postedAmount: posted, docId: c.docId || '', docNo: c.docNo || '',
      accountDelta: isIn ? posted : -posted,
      partnerDelta: isIn ? -posted : posted
    };
  }

  /* رصيد الحساب المسجّل + الشيكات اللي لسه في الطريق (مش داخلة في الرصيد) */
  function accountChequeImpact(book, accId) {
    var acc = accountOf(book, accId);
    if (!acc) return { error: 'الحساب مش موجود' };
    var posted = GMlib.accountBalance(book, accId);
    var pendingIn = 0, pendingOut = 0, count = 0;
    ((book && book.cheques) || []).forEach(function (c) {
      if (!isOpen(c) || c.accountId !== acc.id) return;
      count++;
      if (c.dir === 'in') pendingIn = r2(pendingIn + num(c.amount)); else pendingOut = r2(pendingOut + num(c.amount));
    });
    return {
      accountId: acc.id, name: acc.name, currency: currencyOf(book, acc),
      posted: r2(posted), pendingIn: pendingIn, pendingOut: pendingOut,
      expected: r2(posted + pendingIn - pendingOut), pendingCount: count
    };
  }

  /* ملخّص بالحالة والاتجاه */
  function chequesSummary(book) {
    var all = (book && book.cheques) || [];
    var byStatus = {}, byDir = {};
    Object.keys(STATUS).forEach(function (s) {
      var rows = all.filter(function (c) { return c.status === s; });
      byStatus[s] = { key: s, label: STATUS_AR[s], count: rows.length, amounts: sumByCurrency(rows) };
    });
    ['in', 'out'].forEach(function (dir) {
      var rows = all.filter(function (c) { return c.dir === dir; });
      byDir[dir] = {
        key: dir, label: DIR_AR[dir], count: rows.length, amounts: sumByCurrency(rows),
        openAmounts: sumByCurrency(rows.filter(isOpen))
      };
    });
    return {
      count: all.length, byStatus: byStatus, byDir: byDir,
      openTotals: sumByCurrency(all.filter(isOpen)),
      collectedTotals: sumByCurrency(all.filter(function (c) { return c.status === STATUS.collected; })),
      returnedTotals: sumByCurrency(all.filter(function (c) { return c.status === STATUS.returned; }))
    };
  }


  /* ---------- توافق مع وحدة aging.js ----------
     aging.js بتاخد الشيكات بشكل: { dueDate, direction: 'out'|'in', amount, status: 'open'|'paid'|'cancelled' }
     الدالة دي بتطلّع نفس الشكل بالظبط، من غير أي تحويل برّه.
     خريطة الحالات: في المحفظة / مودع برسم التحصيل → open | محصل → paid | مرتجع أو ملغي → cancelled
     (المرتجع مش مفتوح: الشيك رجع ومش هيتدفع، فمينفعش يتخصم من الكاش المتاح.)
     العملات: aging.js بتحسب بعملة واحدة، فافتراضياً بنطلّع شيكات عملة الدفتر بس.
     عايز العملات التانية كمان: { includeForeign: true } وبتبقى محوّلة بسعر التحويل المسجل على الشيك. */
  function toAgingCheques(book, opts) {
    var o = opts || {};
    var baseCur = String(o.currency || currencyOf(book, null)).toUpperCase();
    var out = [];
    ((book && book.cheques) || []).forEach(function (c) {
      if (!o.includeForeign && c.currency !== baseCur) return;
      if (o.dir && c.dir !== o.dir) return;
      var amount = c.currency === baseCur ? r2(c.amount) : r2(c.amount * (num(c.fxRate) || 1));
      out.push({
        dueDate: c.dueDate,
        direction: c.dir,
        amount: amount,
        status: c.status === STATUS.collected ? 'paid'
          : ((c.status === STATUS.wallet || c.status === STATUS.deposited) ? 'open' : 'cancelled')
      });
    });
    out.sort(function (a, b) { return a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0; });
    return out;
  }

  /* ---------- مراجعة: كل شيك محصل له مستنده، وكل مستند شيك له شيك ---------- */
  function reconcileCheques(book) {
    var checks = [];
    var all = (book && book.cheques) || [];
    var docs = (book && book.docs) || [];
    var liveOf = function (c) { return c.docId ? (docs.filter(function (d) { return d.id === c.docId; })[0] || null) : null; };

    var collectedNoDoc = all.filter(function (c) { return c.status === STATUS.collected && !(liveOf(c) && !liveOf(c).reversed); });
    checks.push({ label: 'كل شيك محصل له مستند مالي قائم', ok: collectedNoDoc.length === 0,
      detail: collectedNoDoc.length ? collectedNoDoc.map(function (c) { return c.no; }).join('، ') : 'كله مطابق' });

    var openWithDoc = all.filter(function (c) { return c.status !== STATUS.collected && liveOf(c) && !liveOf(c).reversed; });
    checks.push({ label: 'مفيش شيك غير محصل عليه مستند مالي قائم', ok: openWithDoc.length === 0,
      detail: openWithDoc.length ? openWithDoc.map(function (c) { return c.no; }).join('، ') : 'مفيش' });

    var orphanDocs = docs.filter(function (d) { return d.chequeId && !findCheque(book, d.chequeId); });
    checks.push({ label: 'مفيش مستند شيك بلا شيك', ok: orphanDocs.length === 0,
      detail: orphanDocs.length ? orphanDocs.map(function (d) { return d.no; }).join('، ') : 'مفيش' });

    var amountBad = all.filter(function (c) {
      if (c.status !== STATUS.collected) return false;
      var doc = liveOf(c);
      if (!doc || doc.reversed) return false;
      return Math.abs(GMlib.docTotal(doc) - r2(c.postedAmount)) > 0.005;
    });
    checks.push({ label: 'مبلغ كل شيك محصل مطابق لمستنده', ok: amountBad.length === 0,
      detail: amountBad.length ? amountBad.map(function (c) { return c.no; }).join('، ') : 'كله مطابق' });

    return { checks: checks, ok: checks.every(function (c) { return c.ok; }) };
  }

  return {
    STATUS: STATUS, STATUS_AR: STATUS_AR, DIR_AR: DIR_AR, BUCKETS: BUCKETS,
    emptyBook: emptyBook, bookWithCheques: bookWithCheques,
    addCheque: addCheque, depositCheque: depositCheque, collectCheque: collectCheque,
    returnCheque: returnCheque, cancelCheque: cancelCheque,
    chequeById: chequeById, listCheques: listCheques, isOpen: isOpen,
    chequeAging: chequeAging, partnerCheques: partnerCheques,
    chequeEffect: chequeEffect, accountChequeImpact: accountChequeImpact,
    chequesSummary: chequesSummary, reconcileCheques: reconcileCheques,
    toAgingCheques: toAgingCheques,
    addDays: addDays, daysBetween: daysBetween, isDate: isDate, r2: r2
  };
})();
if (typeof module !== 'undefined') module.exports = CHEQUE;
