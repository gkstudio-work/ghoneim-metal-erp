/* GHONEIM METAL — وحدة عروض الأسعار (no DOM، ومن غير أي أثر على الدفتر اللي بيدخل).
   كل دالة بتاخد الدفتر وبترجّع نتيجة جديدة: {ok: ...} أو {error: ...}.
   الدفتر الأصلي مابيتلمسش خالص — اللي بيتغيّر بيبقى في نسخة جديدة بترجع في .book

   الفكرة الأساسية: عرض السعر مش بضاعة ومش فلوس. هو «وعد سعر» للعميل لمدة أيام.
   مابيحركش مخزن ولا رصيد ولا ضريبة مسجلة — بيتحوّل لأمر بيع (SO) لما العميل يقبل،
   وساعتها بس بيدخل الدورة الطبيعية في logic.js: أمر بيع → تسليم → فاتورة → تحصيل.
   التحويل ممكن كامل أو جزئي؛ واللي اتحوّل بيتسجل على البند (converted) فمينفعش يتحوّل مرتين.
   الإلغاء مابيمسحش العرض، بيسجّل حالة بس. */

var QUOTES = (function () {
  var GMlib = (typeof module !== 'undefined' && module.exports) ? require('./logic.js')
    : (typeof GM !== 'undefined' ? GM : null);

  var STATUS = { draft: 'draft', sent: 'sent', accepted: 'accepted', rejected: 'rejected', expired: 'expired', converted: 'converted', cancelled: 'cancelled' };
  var STATUS_AR = { draft: 'مسودة', sent: 'مرسل', accepted: 'مقبول', rejected: 'مرفوض', expired: 'منتهي', converted: 'محوّل', cancelled: 'ملغي' };
  /* حالات مقفولة: مفيش انتقال منها */
  var FINAL = ['rejected', 'converted', 'cancelled'];
  var DEFAULT_VALID_DAYS = 30;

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
    d.setUTCDate(d.getUTCDate() + Number(n || 0));
    return d.toISOString().slice(0, 10);
  }
  function daysBetween(a, b) {
    return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
  }
  function currencyOf(book) {
    var c = (book && book.meta && book.meta.currency) || 'EGP';
    return String(c || 'EGP').toUpperCase().trim();
  }
  function partnerOf(book, id) {
    return ((book && book.partners) || []).filter(function (p) { return p.id === id; })[0] || null;
  }
  function itemOf(book, id) {
    return ((book && book.items) || []).filter(function (i) { return i.id === id; })[0] || null;
  }
  /* ---------- التخزين: عرض السعر مستند في db.docs بـ kind='quotation' ----------
     ليه مستندات مش مصفوفة لوحدها: المزامنة (sync.js) بتزامن جدول documents بس،
     والشاشات (كل المستندات، الطباعة، تصدير Excel، الصلاحيات) كلها ماشية على db.docs.
     الطبقة دي بتحوّل بين شكل المستند المخزّن وشكل العرض اللي الدوال بتشتغل عليه،
     فالـAPI بره مايتغيّرش، والداتا بتفضل في نفس الجداول اللي بتتزامن. */
  function isQuoteDoc(d) { return !!d && d.kind === 'quotation'; }
  function quoteDocs(book) { return ((book && book.docs) || []).filter(isQuoteDoc); }
  function docOf(book, id) { return quoteDocs(book).filter(function (d) { return d.id === id; })[0] || null; }
  function docByNo(book, no) { return quoteDocs(book).filter(function (d) { return d.no === no; })[0] || null; }
  function label(s) { return STATUS_AR[s] || s || '؟'; }

  /* حالة المستند المخزّن → حالة العرض. العروض القديمة (logic.js) كانت open / closed */
  function statusIn(s) {
    if (s === 'open') return STATUS.draft;
    if (s === 'closed') return STATUS.converted;
    return STATUS[s] ? s : STATUS.draft;
  }
  /* التحويلات: التفاصيل في conversions، وأرقام أوامر البيع في convertedTo كنص
     (شاشات المستندات القديمة بتقرا convertedTo كنص، فبنخليه نص) */
  function conversionsOf(d) {
    if (d.conversions instanceof Array && d.conversions.length) return d.conversions.map(clone);
    var s = String(d.convertedTo == null ? '' : d.convertedTo).trim();
    if (!s) return [];
    return s.split(/[،,]/).map(function (x) { return x.trim(); }).filter(Boolean).map(function (no) {
      return { soId: '', soNo: no, date: d.date || '', amount: 0, lines: [] };
    });
  }
  /* مستند مخزّن → عرض بالشكل اللي الدوال بتشتغل عليه */
  function fromDoc(book, d) {
    if (!d) return null;
    var q = clone(d);
    q.status = statusIn(d.status);
    q.validDays = (d.validDays == null || d.validDays === '') ? null : num(d.validDays);
    q.expiryDate = d.expiryDate || '';
    q.currency = d.currency || currencyOf(book);
    q.note = d.note || '';
    q.terms = d.terms || '';
    q.convertedTo = conversionsOf(d);
    q.lines = (d.lines || []).map(function (l) {
      var conv = (l.converted == null) ? (q.status === STATUS.converted ? num(l.qty) : 0) : num(l.converted);
      return {
        id: l.id || GMlib.uid('l'), itemId: l.itemId,
        itemName: l.itemName || (itemOf(book, l.itemId) || {}).name || '',
        type: l.type || '', unitName: l.unitName || '', factor: num(l.factor) || 1,
        qty: num(l.qty), price: num(l.price),
        discountType: l.discountType === 'amount' ? 'amount' : 'percent', discount: num(l.discount),
        taxRate: l.taxRate == null ? null : num(l.taxRate),
        note: l.note || '', converted: conv
      };
    });
    return q;
  }
  function quoteOf(book, id) { return fromDoc(book, docOf(book, id)); }
  function quoteByNoObj(book, no) { return fromDoc(book, docByNo(book, no)); }
  /* صافي البنود — سقف خصم المستند. الخصم أكبر من الصافي بيعمل إجمالي سالب */
  function netOfLines(book, lines) {
    return r2((lines || []).reduce(function (s, l) {
      var m = lineMath(book || {}, l);
      return s + (num(l.qty) > 0 ? m.net : 0);
    }, 0));
  }
  function capDocDiscount(book, lines, v) {
    var dd = Math.max(0, num(v));
    var cap = netOfLines(book, lines);
    return r2(cap > 0 ? Math.min(dd, cap) : 0);
  }

  /* إجماليات العرض — مصدر الحساب الوحيد */
  function computeTotals(book, q) {
    var t = { subtotal: 0, discount: 0, net: 0, tax: 0, total: 0, convertedTotal: 0, remainingTotal: 0, docDiscount: 0 };
    (q.lines || []).forEach(function (l) {
      var m = lineMath(book || {}, l);
      t.subtotal = r2(t.subtotal + m.gross);
      t.discount = r2(t.discount + m.discountAmt);
      t.net = r2(t.net + m.net);
      t.tax = r2(t.tax + m.taxAmt);
      t.total = r2(t.total + m.total);
      /* المتبقي والمحوّل بالصافي بعد خصم البند — عشان مجموع التحويلات يساوي صافي العرض */
      var mLine = lineMath(book, l);
      var qtyLine = num(l.qty);
      var netUnit = qtyLine > 0 ? (mLine.net / qtyLine) : num(l.price);
      t.convertedTotal = r2(t.convertedTotal + num(l.converted) * netUnit);
      t.remainingTotal = r2(t.remainingTotal + remainingOf(q, l) * netUnit);
    });
    /* خصم على مستوى المستند: بيتشال من صافي العرض، وبيتوزع على التحويلات
       بنسبة قيمة الجزء المحوّل — عشان مجموع أوامر البيع يساوي صافي العرض. */
    var dd = num(q.docDiscount);
    if (dd > 0) {
      var netBase = r2(t.net);
      var share = netBase > 0 ? (t.convertedTotal / netBase) : 0;
      var ddUsed = r2(dd * share);
      t.docDiscount = r2(dd);
      t.net = r2(netBase - dd);
      t.total = r2(t.total - dd);
      t.convertedTotal = r2(t.convertedTotal - ddUsed);
      t.remainingTotal = r2(t.net - t.convertedTotal);
    }
    return t;
  }
  /* عرض → حقول المستند المخزّن. extra = سالب الخصم عشان GM.docTotal
     (اللي الطباعة والتصدير والشاشات بتستخدمها) تطلع نفس إجمالي العرض بالظبط. */
  function toDocFields(book, q, d) {
    var t = computeTotals(book, q);
    var gross = r2((q.lines || []).reduce(function (s, l) { return s + num(l.qty) * num(l.price); }, 0));
    /* كل حقول العرض بتتنقل للمستند زي ما هي (تواريخ الإرسال والقبول والرفض والملاحظات...)،
       وبعدها الحقول المحسوبة بتتكتب بالقيم المضبوطة */
    var src = clone(q) || {};
    Object.keys(src).forEach(function (k) { if (k !== 'lines') d[k] = src[k]; });
    d.id = q.id; d.kind = 'quotation'; d.no = q.no;
    d.date = q.date; d.partnerId = q.partnerId;
    d.partnerName = q.partnerName || (partnerOf(book, q.partnerId) || {}).name || '';
    d.validDays = q.validDays == null ? null : q.validDays;
    d.expiryDate = q.expiryDate || '';
    d.currency = q.currency || currencyOf(book);
    d.note = q.note || ''; d.terms = q.terms || '';
    d.status = q.status;
    d.conversions = (q.convertedTo || []).map(clone);
    d.convertedTo = d.conversions.map(function (c) { return c.soNo; }).filter(Boolean).join('، ');
    d.lines = (q.lines || []).map(function (l) {
      var m = lineMath(book, l);
      return {
        id: l.id, itemId: l.itemId, itemName: l.itemName || '', type: l.type || '',
        unitName: l.unitName || '', factor: num(l.factor) || 1,
        qty: num(l.qty), price: num(l.price),
        discountType: m.discountType, discount: m.discount, discountAmt: m.discountAmt,
        net: m.net, taxRate: m.taxRate, taxAmt: m.taxAmt, total: m.total,
        note: l.note || '', converted: num(l.converted)
      };
    });
    d.extra = r2(t.net - gross);
    d.netAmt = t.net;
    d.taxAmt = t.tax;
    d.createdAt = q.createdAt || nowISO();
    d.updatedAt = q.updatedAt || nowISO();
    d.history = q.history || [];
    return d;
  }
  function applyQuote(nb, q) {
    var d = docOf(nb, q.id);
    if (!d) return null;
    toDocFields(nb, q, d);
    return fromDoc(nb, d);
  }
  function newDoc(nb, q) {
    var d = toDocFields(nb, q, {});
    nb.docs.push(d);
    return fromDoc(nb, d);
  }

  /* نسخة جديدة من الدفتر — الدفتر اللي بيدخل مابيتغيّرش */
  function bookWithQuotes(book) {
    var nb = clone(book) || GMlib.emptyDB();
    if (!(nb.docs instanceof Array)) nb.docs = [];
    if (!nb.seq) nb.seq = {};
    if (!(nb.seq.QT >= 0)) nb.seq.QT = 0;
    return nb;
  }
  function emptyBook(startDate) {
    var nb = GMlib.emptyDB(startDate);
    nb.seq.QT = 0;
    if (!nb.meta.currency) nb.meta.currency = 'EGP';
    return nb;
  }
  /* نفس ترقيم البرنامج: seq.QT + خمس أرقام → QT-00001 */
  function takeNo(nb) { return GMlib.nextNo(nb, 'QT'); }
  function pushHistory(q, action, note) {
    q.history = q.history || [];
    q.history.push({ at: nowISO(), action: action, status: q.status, note: note || '' });
  }

  /* ---------- حساب البنود ---------- */
  /* نسبة الضريبة: نسبة الشركة من الإعدادات، والصنف لازم يكون عليه علامة الضريبة */
  function rateOf(book, itemId) {
    var it = itemOf(book, itemId);
    var r = GMlib.taxRate ? GMlib.taxRate(book) : null;
    if (r == null) return 0;
    return (it && it.tax) ? r : 0;
  }
  /* حساب بند واحد من أرقامه — المصدر الوحيد للحساب، التخزين مجرد صورة للعرض */
  function lineMath(book, l) {
    var qty = num(l.qty), price = num(l.price);
    var gross = r2(qty * price);
    var dt = l.discountType === 'amount' ? 'amount' : 'percent';
    var dv = num(l.discount);
    var disc = dt === 'amount' ? r2(Math.min(Math.max(dv, 0), gross)) : r2(gross * Math.min(Math.max(dv, 0), 100) / 100);
    var net = r2(gross - disc);
    var rate = (l.taxRate == null ? rateOf(book, l.itemId) : num(l.taxRate));
    var tax = r2(net * rate / 100);
    return { qty: qty, price: price, gross: gross, discountType: dt, discount: dv, discountAmt: disc, net: net, taxRate: rate, taxAmt: tax, total: r2(net + tax) };
  }
  function normLine(book, raw, idx) {
    var l = raw || {};
    var itemId = String(l.itemId == null ? '' : l.itemId).trim();
    if (!itemId) return { error: 'البند رقم ' + (idx + 1) + ': اختار الصنف' };
    var it = itemOf(book, itemId);
    if (!it) return { error: 'البند رقم ' + (idx + 1) + ': الصنف مش موجود في البرنامج' };
    var qty = num(l.qty);
    if (!(qty > 0)) return { error: 'البند رقم ' + (idx + 1) + ': الكمية لازم أكبر من صفر' };
    var price = num(l.price);
    if (price < 0) return { error: 'البند رقم ' + (idx + 1) + ': السعر ميكونش سالب' };
    var dt = l.discountType === 'amount' ? 'amount' : 'percent';
    var dv = num(l.discount);
    if (dv < 0) return { error: 'البند رقم ' + (idx + 1) + ': الخصم ميكونش سالب' };
    if (dt === 'percent' && dv > 100) return { error: 'البند رقم ' + (idx + 1) + ': نسبة الخصم أكبر من 100%' };
    if (dt === 'amount' && dv > r2(qty * price)) return { error: 'البند رقم ' + (idx + 1) + ': الخصم أكبر من قيمة البند' };
    var factor = num(l.factor);
    var line = {
      id: l.id || GMlib.uid('l'), itemId: itemId, itemName: it.name || '',
      type: String(l.type || ''), unitName: String(l.unitName || ''),
      factor: factor > 0 ? factor : 1,
      qty: qty, price: price, discountType: dt, discount: dv,
      note: String(l.note || ''), converted: 0
    };
    var m = lineMath(book, line);
    line.gross = m.gross; line.discountAmt = m.discountAmt; line.net = m.net;
    line.taxRate = m.taxRate; line.taxAmt = m.taxAmt; line.total = m.total;
    return { line: line };
  }
  function normLines(book, lines) {
    if (!(lines instanceof Array) || !lines.length) return { error: 'لازم بند واحد على الأقل في عرض السعر' };
    var out = [], seen = {};
    for (var i = 0; i < lines.length; i++) {
      var res = normLine(book, lines[i], i);
      if (res.error) return { error: res.error };
      var key = res.line.itemId + '|' + res.line.type;
      if (seen[key]) return { error: 'البند رقم ' + (i + 1) + ': الصنف ده متكرر بنفس النوع — اجمع الكمية في بند واحد' };
      seen[key] = true;
      out.push(res.line);
    }
    return { lines: out };
  }
  function validDaysOf(book, v) {
    if (v === '' || v == null) {
      var st = (book && book.settings) || {};
      var d = Number(st.quoteValidDays);
      return isFinite(d) && d >= 0 ? d : DEFAULT_VALID_DAYS;
    }
    var n = Number(v);
    if (!isFinite(n) || n < 0 || Math.floor(n) !== n) return null;
    return n;
  }

  /* ---------- إنشاء عرض سعر ---------- */
  function createQuote(book, data) {
    if (!book || !(book.partners instanceof Array)) return { error: 'الدفتر غير صالح' };
    var i = data || {};
    var p = partnerOf(book, i.partnerId);
    if (!p) return { error: 'الطرف مش موجود — اختار العميل الأول' };
    if (p.kind && p.kind !== 'customer') return { error: p.name + ' مسجل مورد — عرض السعر للعملاء بس' };
    var date = i.date || todayStr();
    if (!isDate(date)) return { error: 'تاريخ العرض لازم يكون بصيغة YYYY-MM-DD' };
    var vd = validDaysOf(book, i.validDays);
    if (vd === null) return { error: 'الصلاحية لازم تكون عدد أيام صحيح (صفر أو أكتر)' };
    var nl = normLines(book, i.lines);
    if (nl.error) return { error: nl.error };

    var nb = bookWithQuotes(book);
    var q = {
      id: GMlib.uid('q'), no: takeNo(nb), kind: 'quotation',
      partnerId: p.id, partnerName: p.name,
      date: date, validDays: vd, expiryDate: addDays(date, vd),
      currency: String(i.currency || currencyOf(book)).toUpperCase().trim(),
      lines: nl.lines, note: String(i.note || ''), terms: String(i.terms || ''),
      docDiscount: capDocDiscount(book, nl.lines, i.docDiscount),
      status: STATUS.draft, convertedTo: [],
      createdAt: nowISO(), updatedAt: nowISO(), history: []
    };
    pushHistory(q, 'create', 'مسودة عرض سعر — صالحة ' + vd + ' يوم لحد ' + q.expiryDate);
    var out = newDoc(nb, q);
    GMlib.log(nb, 'عرض سعر جديد', q.no + ' — ' + p.name + ' — ' + GMlib.money(quoteTotals(nb, q.id).total));
    return { ok: out, book: nb };
  }

  /* ---------- تعديل: مسودة بس ---------- */
  function updateQuote(book, id, data) {
    var nb = bookWithQuotes(book);
    var q = quoteOf(nb, id);
    if (!q) return { error: 'عرض السعر مش موجود' };
    if (q.status === STATUS.cancelled) return { error: 'العرض ملغي (' + q.no + ') — ميتعدلش' };
    if (q.status === STATUS.converted) return { error: 'العرض اتحول لأمر بيع (' + q.no + ') — ميتعدلش' };
    if (q.status === STATUS.accepted) return { error: 'العرض مقبول (' + q.no + ') — المقبول ميتعدلش، اعمل عرض جديد' };
    if (q.status === STATUS.rejected) return { error: 'العرض مرفوض (' + q.no + ') — ميتعدلش' };
    if (q.status !== STATUS.draft) return { error: 'تعديل عرض السعر للمسودة بس — العرض حالته ' + label(q.status) };

    var i = data || {};
    var date = i.date == null ? q.date : i.date;
    if (!isDate(date)) return { error: 'تاريخ العرض لازم يكون بصيغة YYYY-MM-DD' };
    var vd = q.validDays;
    if (i.validDays != null) {
      vd = validDaysOf(nb, i.validDays);
      if (vd === null) return { error: 'الصلاحية لازم تكون عدد أيام صحيح (صفر أو أكتر)' };
    }
    if (i.partnerId != null && i.partnerId !== q.partnerId) {
      var p = partnerOf(nb, i.partnerId);
      if (!p) return { error: 'الطرف مش موجود — اختار العميل الأول' };
      if (p.kind && p.kind !== 'customer') return { error: p.name + ' مسجل مورد — عرض السعر للعملاء بس' };
      q.partnerId = p.id; q.partnerName = p.name;
    }
    if (i.lines != null) {
      var nl = normLines(nb, i.lines);
      if (nl.error) return { error: nl.error };
      q.lines = nl.lines;
    }
    q.date = date; q.validDays = (vd == null ? null : vd);
    q.expiryDate = (vd == null ? '' : addDays(date, vd));
    if (i.note != null) q.note = String(i.note || '');
    if (i.terms != null) q.terms = String(i.terms || '');
    if (i.docDiscount != null) q.docDiscount = capDocDiscount(nb, i.lines || q.lines, i.docDiscount);
    if (i.currency != null) q.currency = String(i.currency || currencyOf(nb)).toUpperCase().trim();
    q.updatedAt = nowISO();
    pushHistory(q, 'update', q.expiryDate ? ('اتعدل — صالح لحد ' + q.expiryDate) : 'اتعدل — من غير تاريخ انتهاء');
    GMlib.log(nb, 'تعديل عرض سعر', q.no + ' — ' + GMlib.money(quoteTotals(nb, q.id).total));
    return { ok: applyQuote(nb, q), book: nb };
  }

  /* ---------- الإرسال للعميل ---------- */
  function sendQuote(book, id, data) {
    var d = data || {};
    var nb = bookWithQuotes(book);
    var q = quoteOf(nb, id);
    if (!q) return { error: 'عرض السعر مش موجود' };
    if (q.status === STATUS.sent) return { error: 'العرض مرسل بالفعل (' + q.no + ')' };
    if (q.status === STATUS.accepted) return { error: 'العرض مقبول بالفعل (' + q.no + ')' };
    if (q.status === STATUS.converted) return { error: 'العرض اتحول لأمر بيع (' + q.no + ')' };
    if (q.status === STATUS.rejected) return { error: 'العرض مرفوض — اعمل عرض جديد' };
    if (q.status === STATUS.cancelled) return { error: 'العرض ملغي — ميبعتش' };
    if (q.status !== STATUS.draft) return { error: 'العرض حالته ' + label(q.status) + ' — ميبعتش' };
    var asOf = isDate(d.asOf) ? d.asOf : todayStr();
    if (isExpired(q, asOf)) return { error: 'العرض ' + q.no + ' انتهت صلاحيته (' + q.expiryDate + ') — عدّل الصلاحية الأول' };
    q.status = STATUS.sent;
    q.sentAt = nowISO();
    q.sentDate = asOf;
    q.sentTo = String(d.to || (partnerOf(nb, q.partnerId) || {}).name || '');
    q.updatedAt = nowISO();
    pushHistory(q, 'send', 'اتبعت للعميل' + (q.sentTo ? ' — ' + q.sentTo : ''));
    GMlib.log(nb, 'إرسال عرض سعر', q.no + ' — ' + q.partnerName);
    return { ok: applyQuote(nb, q), book: nb };
  }

  /* ---------- القبول ---------- */
  function acceptQuote(book, id, data) {
    var d = data || {};
    var nb = bookWithQuotes(book);
    var q = quoteOf(nb, id);
    if (!q) return { error: 'عرض السعر مش موجود' };
    if (q.status === STATUS.accepted) return { error: 'العرض مقبول بالفعل (' + q.no + ')' };
    if (q.status === STATUS.converted) return { error: 'العرض اتحول لأمر بيع (' + q.no + ') — خلص' };
    if (q.status === STATUS.rejected) return { error: 'العرض مرفوض — ميتقبلش' };
    if (q.status === STATUS.cancelled) return { error: 'العرض ملغي — ميتقبلش' };
    if (q.status === STATUS.draft) return { error: 'العرض لسه مسودة — ابعته للعميل الأول' };
    if (q.status !== STATUS.sent) return { error: 'العرض حالته ' + label(q.status) + ' — ميتقبلش' };
    var asOf = isDate(d.asOf) ? d.asOf : todayStr();
    var late = !!(q.expiryDate && asOf > q.expiryDate);
    if (late && !d.allowExpired) {
      return { error: 'العرض ' + q.no + ' انتهت صلاحيته في ' + q.expiryDate + ' — جدد الصلاحية أو اقبله بـ allowExpired' };
    }
    q.status = STATUS.accepted;
    q.acceptedAt = nowISO();
    q.acceptedDate = asOf;
    if (late) q.expiryOverride = true;
    q.updatedAt = nowISO();
    pushHistory(q, 'accept', 'العميل قبل العرض' + (late ? ' — بعد انتهاء الصلاحية (سماح)' : ''));
    GMlib.log(nb, 'قبول عرض سعر', q.no + ' — ' + q.partnerName);
    return { ok: applyQuote(nb, q), book: nb };
  }

  /* ---------- الرفض ---------- */
  function rejectQuote(book, id, data) {
    var d = data || {};
    var nb = bookWithQuotes(book);
    var q = quoteOf(nb, id);
    if (!q) return { error: 'عرض السعر مش موجود' };
    if (q.status === STATUS.rejected) return { error: 'العرض مرفوض بالفعل (' + q.no + ')' };
    if (q.status === STATUS.converted) return { error: 'العرض اتحول لأمر بيع (' + q.no + ') — ميتوقفش' };
    if (q.status === STATUS.cancelled) return { error: 'العرض ملغي — ميتوقفش' };
    if (q.status === STATUS.accepted) return { error: 'العرض مقبول — لو العميل رجع فيه الغيه مش ترفضه' };
    if (q.status !== STATUS.sent && q.status !== STATUS.draft) {
      return { error: 'العرض حالته ' + label(q.status) + ' — ميتوقفش' };
    }
    q.status = STATUS.rejected;
    q.rejectedAt = nowISO();
    q.rejectReason = String(d.reason || '').trim();
    q.updatedAt = nowISO();
    pushHistory(q, 'reject', 'العميل رفض' + (q.rejectReason ? ' — ' + q.rejectReason : ''));
    GMlib.log(nb, 'رفض عرض سعر', q.no + ' — ' + q.partnerName + (q.rejectReason ? ' — ' + q.rejectReason : ''));
    return { ok: applyQuote(nb, q), book: nb };
  }

  /* ---------- الصلاحية ---------- */
  function isExpired(q, asOf) {
    if (!q) return false;
    /* الصلاحية بتحكم المسودة والمرسل بس: المقبول خلص قراره، والقفول مابيتفتحش */
    if (q.status !== STATUS.draft && q.status !== STATUS.sent) return false;
    if (!q.expiryDate) return false;          /* عرض قديم من غير صلاحية: مابينتهيش */
    var d = isDate(asOf) ? asOf : todayStr();
    return d > q.expiryDate;
  }
  /* الحالة الفعلية: المسودة/المرسل بيبقوا «منتهي» لوحدهم لما الصلاحية تعدّي */
  function effectiveStatus(q, asOf) {
    if (!q) return '';
    if (FINAL.indexOf(q.status) >= 0) return q.status;
    if (isExpired(q, asOf)) return STATUS.expired;
    return q.status;
  }
  function remainingOf(q, line) {
    if (!line) return 0;
    return Math.max(0, r2(num(line.qty) - num(line.converted)));
  }
  function quoteRemaining(q) {
    return ((q && q.lines) || []).reduce(function (s, l) { return r2(s + remainingOf(q, l)); }, 0);
  }

  /* ---------- التحويل لأمر بيع (كامل أو جزئي) ---------- */
  function convertToSO(book, id, data) {
    var d = data || {};
    var nb = bookWithQuotes(book);
    var q = quoteOf(nb, id);
    if (!q) return { error: 'عرض السعر مش موجود' };
    if (q.status === STATUS.cancelled) return { error: 'العرض ملغي (' + q.no + ') — ميتحولش' };
    if (q.status === STATUS.rejected) return { error: 'العرض مرفوض (' + q.no + ') — ميتحولش' };
    if (q.status === STATUS.converted) return { error: 'العرض اتحول لأمر بيع بالكامل (' + q.no + ') — مفيش حاجة تتحول تاني' };
    if (q.status === STATUS.draft) return { error: 'العرض لسه مسودة — ابعته للعميل الأول' };
    if (q.status === STATUS.sent) return { error: 'العرض لسه مرسل — لازم يتقبل الأول' };
    if (q.status !== STATUS.accepted && q.status !== STATUS.expired) {
      return { error: 'العرض حالته ' + label(q.status) + ' — ميتحولش' };
    }
    var asOf = isDate(d.date) ? d.date : todayStr();
    if (q.expiryDate && asOf > q.expiryDate && !d.allowExpired) {
      return { error: 'العرض ' + q.no + ' انتهت صلاحيته في ' + q.expiryDate + ' — جدد الصلاحية أو حوّله بـ allowExpired' };
    }
    var p = partnerOf(nb, q.partnerId);
    if (!p) return { error: 'العميل ' + (q.partnerName || '') + ' مش موجود في الدفتر' };
    if (p.kind && p.kind !== 'customer') return { error: p.name + ' مسجل مورد — أمر البيع للعملاء بس' };
    if (quoteRemaining(q) <= 0) return { error: 'مفيش كمية متبقية في العرض ' + q.no + ' — اتحول بالكامل' };

    var picks = [];
    if (d.lines == null) {
      q.lines.forEach(function (l) {
        var rem = remainingOf(q, l);
        if (rem > 0) picks.push({ line: l, qty: rem });
      });
    } else {
      if (!(d.lines instanceof Array) || !d.lines.length) return { error: 'لازم تحدد بند واحد على الأقل للتحويل' };
      for (var i = 0; i < d.lines.length; i++) {
        var raw = d.lines[i] || {};
        var line = q.lines.filter(function (l) {
          return (raw.lineId && l.id === raw.lineId) || (!raw.lineId && raw.itemId && l.itemId === raw.itemId && (raw.type == null || (l.type || '') === raw.type));
        })[0];
        if (!line) return { error: 'بند التحويل رقم ' + (i + 1) + ': مش موجود في العرض' };
        if (picks.some(function (x) { return x.line.id === line.id; })) return { error: 'البند ' + (line.itemName || line.itemId) + ' مكرر في طلب التحويل' };
        var qty = num(raw.qty);
        if (!(qty > 0)) return { error: 'البند ' + (line.itemName || line.itemId) + ': الكمية لازم أكبر من صفر' };
        var rem2 = remainingOf(q, line);
        if (qty > rem2 + 1e-9) {
          return { error: 'البند ' + (line.itemName || line.itemId) + ': الكمية المطلوبة ' + GMlib.fmt(qty) + ' أكبر من المتبقي في العرض ' + GMlib.fmt(rem2) };
        }
        picks.push({ line: line, qty: r2(qty) });
      }
    }
    if (!picks.length) return { error: 'مفيش كمية محددة للتحويل' };
    var missing = picks.filter(function (x) { return !itemOf(nb, x.line.itemId); });
    if (missing.length) return { error: 'الصنف ' + (missing[0].line.itemName || missing[0].line.itemId) + ' مش موجود في البرنامج' };

    var soLines = picks.map(function (x) {
      return {
        itemId: x.line.itemId, qty: x.qty, price: x.line.price, type: x.line.type || '',
        pieces: 0, unitName: x.line.unitName || '', factor: x.line.factor || 1
      };
    });
    var so = GMlib.createSO(nb, { partnerId: q.partnerId, date: asOf, lines: soLines, note: d.note || ('من عرض سعر ' + q.no) });
    so.ref = q.no; so.quoteId = q.id; so.quoteNo = q.no;
    /* الخصم لازم يمشي مع أمر البيع، وإلا الإجمالي بيرجع للسعر قبل الخصم.
       GMlib.createSO مابيقراش extra خالص، فبنحطه على المستند بعد الإنشاء.
       التحويل الجزئي: نصيب البند من الخصم بنسبة الكمية المحوّلة (من غير ما نلمس الأسعار). */
    var soGross = r2(picks.reduce(function (s, x) { return s + x.qty * num(x.line.price); }, 0));
    var soDiscount = r2(picks.reduce(function (s, x) {
      var m = lineMath(nb, x.line);
      var lineQty = num(x.line.qty);
      var share = lineQty > 0 ? (x.qty / lineQty) : 0;
      return s + r2(m.discountAmt * share);
    }, 0));
    /* نصيب أمر البيع من خصم المستند بنفس نسبة قيمة الجزء المحوّل */
    var ddAll = num(q.docDiscount);
    if (ddAll > 0) {
      var qNetAll = r2((q.lines || []).reduce(function (s2, l) { var mm = lineMath(nb, l); return s2 + (num(l.qty) > 0 ? mm.net : 0); }, 0));
      var qNetPart = r2(picks.reduce(function (s2, x) { var mm = lineMath(nb, x.line); return s2 + (num(x.line.qty) > 0 ? mm.net * (x.qty / num(x.line.qty)) : 0); }, 0));
      soDiscount = r2(soDiscount + (qNetAll > 0 ? ddAll * (qNetPart / qNetAll) : 0));
    }
    so.extra = r2(-soDiscount);
    so.netAmt = r2(GMlib.netTotal(so));
    var amount = r2(soGross - soDiscount);
    so.quoteAmount = amount;

    picks.forEach(function (x) { x.line.converted = r2(num(x.line.converted) + x.qty); });
    q.convertedTo = q.convertedTo || [];
    q.convertedTo.push({
      soId: so.id, soNo: so.no, date: asOf, amount: amount,
      lines: picks.map(function (x) { return { lineId: x.line.id, itemId: x.line.itemId, qty: x.qty, price: num(x.line.price) }; })
    });
    var full = quoteRemaining(q) <= 0;
    q.status = full ? STATUS.converted : STATUS.accepted;
    if (q.expiryDate && asOf > q.expiryDate) q.expiryOverride = true;
    q.updatedAt = nowISO();
    pushHistory(q, 'convert', 'أمر بيع ' + so.no + ' — ' + GMlib.money(amount) + (full ? ' (تحويل كامل)' : ' (تحويل جزئي، المتبقي ' + GMlib.fmt(quoteRemaining(q)) + ')'));
    GMlib.log(nb, 'تحويل عرض سعر', q.no + ' → ' + so.no + ' — ' + GMlib.money(amount));
    return { ok: applyQuote(nb, q), so: so, book: nb };
  }

  /* ---------- الإلغاء: بيسجّل حالة، مابيمسحش ---------- */
  function cancelQuote(book, id, data) {
    var d = data || {};
    var nb = bookWithQuotes(book);
    var q = quoteOf(nb, id);
    if (!q) return { error: 'عرض السعر مش موجود' };
    if (q.status === STATUS.cancelled) return { error: 'العرض ملغي بالفعل (' + q.no + ')' };
    if (q.status === STATUS.converted) return { error: 'العرض اتحول لأمر بيع (' + q.no + ') — اعكس أمر البيع الأول' };
    if ((q.convertedTo || []).length && quoteRemaining(q) <= 0) {
      return { error: 'العرض اتحول بالكامل (' + (q.convertedTo || []).map(function (c) { return c.soNo; }).join('، ') + ') — اعكس أمر البيع الأول' };
    }
    var reason = String(d.reason || '').trim();
    q.status = STATUS.cancelled;
    q.cancelledAt = nowISO();
    q.cancelledDate = isDate(d.date) ? d.date : todayStr();
    q.cancelReason = reason;
    q.updatedAt = nowISO();
    var hadSo = (q.convertedTo || []).map(function (c) { return c.soNo; }).join('، ');
    pushHistory(q, 'cancel', 'ملغي' + (reason ? ' — ' + reason : '') + (hadSo ? ' — أوامر البيع القائمة: ' + hadSo : ''));
    GMlib.log(nb, 'إلغاء عرض سعر', q.no + ' — ' + q.partnerName + (reason ? ' — ' + reason : ''));
    return { ok: applyQuote(nb, q), book: nb };
  }

  /* ---------- الإجماليات ---------- */
  function quoteTotals(book, idOrQuote) {
    var q = (idOrQuote && typeof idOrQuote === 'object') ? (isQuoteDoc(idOrQuote) ? fromDoc(book, idOrQuote) : idOrQuote)
      : quoteOf(book, idOrQuote);
    if (!q) return { error: 'عرض السعر مش موجود' };
    var t = computeTotals(book || {}, q);
    var rate = GMlib.taxRate ? GMlib.taxRate(book || {}) : null;
    return {
      id: q.id, no: q.no, status: q.status, effectiveStatus: effectiveStatus(q),
      currency: q.currency || currencyOf(book), lineCount: (q.lines || []).length,
      subtotal: t.subtotal, discount: t.discount, net: t.net,
      taxRate: rate, tax: t.tax, total: t.total,
      convertedTotal: t.convertedTotal, remainingTotal: t.remainingTotal
    };
  }

  /* ---------- القراءة ---------- */
  function quoteById(book, id) { return quoteOf(book, id); }
  function quoteByNo(book, no) { return quoteByNoObj(book, no); }

  function listQuotes(book, filter) {
    var f = filter || {};
    var asOf = isDate(f.asOf) ? f.asOf : todayStr();
    var out = quoteDocs(book).map(function (d) { return fromDoc(book, d); }).filter(function (q) {
      if (f.status && q.status !== f.status) return false;
      if (f.effectiveStatus && effectiveStatus(q, asOf) !== f.effectiveStatus) return false;
      if (f.partnerId && q.partnerId !== f.partnerId) return false;
      if (f.from && q.date < f.from) return false;
      if (f.to && q.date > f.to) return false;
      if (f.expiredOnly && effectiveStatus(q, asOf) !== STATUS.expired) return false;
      if (f.openOnly && FINAL.indexOf(effectiveStatus(q, asOf)) >= 0) return false;
      if (f.q) {
        var s = String(f.q).toLowerCase();
        var hay = (q.no + ' ' + q.partnerName + ' ' + (q.note || '') + ' ' + q.status).toLowerCase();
        if (hay.indexOf(s) < 0) return false;
      }
      return true;
    });
    out.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return a.no < b.no ? 1 : a.no > b.no ? -1 : 0;
    });
    return out.map(function (q) { q.effectiveStatus = effectiveStatus(q, asOf); return q; });
  }

  /* ---------- المنتهي: قراءة + تعليم ---------- */
  function expiredQuotes(book, asOf) {
    var d0 = isDate(asOf) ? asOf : todayStr();
    var rows = quoteDocs(book).map(function (d) { return fromDoc(book, d); })
      .filter(function (q) { return effectiveStatus(q, d0) === STATUS.expired; });
    rows.sort(function (a, b) { return a.expiryDate < b.expiryDate ? -1 : a.expiryDate > b.expiryDate ? 1 : (a.no < b.no ? -1 : 1); });
    var totals = {}, count = 0, lines = 0;
    rows.forEach(function (q) {
      var t = quoteTotals(book, q);
      if (t.error) return;
      count++;
      lines += t.lineCount;
      totals[t.currency] = r2((totals[t.currency] || 0) + t.total);
    });
    return { asOf: d0, count: count, lineCount: lines, totals: totals, rows: rows };
  }
  /* تعليم الحالة «منتهي» على الدفتر — المسودة والمرسل بس، والمستند مابيتحذفش */
  function markExpired(book, asOf) {
    var d0 = isDate(asOf) ? asOf : todayStr();
    var nb = bookWithQuotes(book);
    var changed = [];
    quoteDocs(nb).forEach(function (doc) {
      var q = fromDoc(nb, doc);
      if (q.status !== STATUS.draft && q.status !== STATUS.sent) return;
      if (!q.expiryDate || d0 <= q.expiryDate) return;
      q.status = STATUS.expired;
      q.expiredAt = nowISO();
      q.updatedAt = nowISO();
      pushHistory(q, 'expire', 'انتهت الصلاحية (' + q.expiryDate + ')');
      applyQuote(nb, q);
      changed.push(q.no);
    });
    if (changed.length) GMlib.log(nb, 'انتهاء عروض أسعار', changed.join('، '));
    return { ok: { asOf: d0, changed: changed, count: changed.length }, book: nb };
  }

  /* ---------- مراجعة: كل تحويل له أمر بيع قائم، ومفيش تحويل زيادة ---------- */
  function reconcileQuotes(book) {
    var checks = [];
    var all = quoteDocs(book).map(function (d) { return fromDoc(book, d); });
    var docs = (book && book.docs) || [];

    var overConverted = all.filter(function (q) {
      return (q.lines || []).some(function (l) { return num(l.converted) > num(l.qty) + 1e-9; });
    });
    checks.push({ label: 'مفيش بند اتحول منه أكتر من كميته', ok: overConverted.length === 0,
      detail: overConverted.length ? overConverted.map(function (q) { return q.no; }).join('، ') : 'كله مطابق' });

    var orphan = [];
    all.forEach(function (q) {
      (q.convertedTo || []).forEach(function (c) {
        var so = docs.filter(function (x) {
          if (c.soId && x.id === c.soId) return true;
          return !c.soId && !!c.soNo && x.no === c.soNo;
        })[0];
        if (!so || so.reversed) orphan.push(q.no + ' → ' + c.soNo);
      });
    });
    checks.push({ label: 'كل تحويل له أمر بيع قائم', ok: orphan.length === 0,
      detail: orphan.length ? orphan.join('، ') : 'كله مطابق' });

    var dupSo = [], seen = {};
    all.forEach(function (q) {
      (q.convertedTo || []).forEach(function (c) {
        var key = c.soId || c.soNo;
        if (seen[key]) dupSo.push(c.soNo);
        seen[key] = true;
      });
    });
    checks.push({ label: 'مفيش أمر بيع متسجل على عرضين', ok: dupSo.length === 0,
      detail: dupSo.length ? dupSo.join('، ') : 'مفيش' });

    var badStatus = all.filter(function (q) {
      if (q.status === STATUS.converted) return quoteRemaining(q) > 0;
      if (quoteRemaining(q) <= 0 && (q.convertedTo || []).length) return q.status !== STATUS.converted;
      return false;
    });
    checks.push({ label: 'حالة العرض مطابقة للكميات المحوّلة', ok: badStatus.length === 0,
      detail: badStatus.length ? badStatus.map(function (q) { return q.no; }).join('، ') : 'كله مطابق' });

    return { checks: checks, ok: checks.every(function (c) { return c.ok; }) };
  }

  return {
    STATUS: STATUS, STATUS_AR: STATUS_AR, FINAL: FINAL, DEFAULT_VALID_DAYS: DEFAULT_VALID_DAYS,
    emptyBook: emptyBook, bookWithQuotes: bookWithQuotes, quoteDocs: quoteDocs, isQuoteDoc: isQuoteDoc,
    createQuote: createQuote, updateQuote: updateQuote, sendQuote: sendQuote,
    acceptQuote: acceptQuote, rejectQuote: rejectQuote, convertToSO: convertToSO,
    cancelQuote: cancelQuote, listQuotes: listQuotes, quoteTotals: quoteTotals,
    expiredQuotes: expiredQuotes, markExpired: markExpired,
    quoteById: quoteById, quoteByNo: quoteByNo,
    isExpired: isExpired, effectiveStatus: effectiveStatus, remainingOf: remainingOf, quoteRemaining: quoteRemaining,
    lineMath: lineMath, reconcileQuotes: reconcileQuotes,
    addDays: addDays, daysBetween: daysBetween, isDate: isDate, r2: r2
  };
})();
if (typeof module !== 'undefined') module.exports = QUOTES;
