/* صندوق أوامر واتساب: الأبلكيشن هو اللي بيكتب المستندات، والأمر بيوصف الحركة بس.
   مفيش تخمين: أي حقل ناقص بيوقف الحركة ويسأل سؤال واحد. مفيش صنف بيتخترع ومفيش سعر بيتخمن. */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory(require('./logic.js'));
  else root.GM_INBOX = factory(root.GM);
})(typeof window !== 'undefined' ? window : globalThis, function (GM) {
  var KINDS = { purchase: 'شراء', sale: 'بيع', expense: 'مصروف', collect: 'تحصيل من عميل', pay: 'دفعة لمورد' };

  function norm(s) { return String(s == null ? '' : s).trim().replace(/\s+/g, ' '); }
  function low(s) { return norm(s).toLowerCase(); }
  /* أرقام مصر: +20 100 000 0002 / 0020… / 0100… كلها نفس الرقم. بنقارن آخر 10 أرقام. */
  function phoneOf(p) {
    var d = norm(p).replace(/[^\d]/g, '').replace(/^00/, '');
    if (d.indexOf('20') === 0 && d.length > 10) d = d.slice(2);
    return d.slice(-10);
  }

  /* الشركة بتتحدد من رقم اللي بيبعت، مش من نص الرسالة */
  function resolveCompany(senders, phone) {
    var p = phoneOf(phone);
    if (!p) return { ok: false, error: 'الرسالة جاية من غير رقم' };
    var hit = (senders || []).filter(function (s) { return phoneOf(s.phone) === p; })[0];
    if (!hit) return { ok: false, error: 'الرقم ده مش متسجل على أي شركة' };
    return { ok: true, companyId: hit.company_id || hit.companyId, label: hit.label || '', role: hit.role || 'admin' };
  }

  function findItem(db, q) {
    var t = low(q);
    if (!t) return { error: 'الصنف مش مذكور' };
    var items = (db.items || []).filter(function (i) { return !i.isSet; });
    var exact = items.filter(function (i) { return low(i.name) === t || low(i.code) === t; })[0];
    if (exact) return { item: exact };
    var part = items.filter(function (i) { return low(i.name).indexOf(t) >= 0 || t.indexOf(low(i.name)) >= 0; });
    if (part.length === 1) return { item: part[0] };
    if (part.length > 1) return { error: 'الصنف مش واضح', suggestions: part.slice(0, 3).map(function (i) { return i.name; }) };
    var words = t.split(' ').filter(function (w) { return w.length > 1; });
    var near = items.filter(function (i) {
      var n = low(i.name);
      return words.some(function (w) { return n.indexOf(w) >= 0; });
    });
    return { error: 'الصنف مش موجود', suggestions: near.slice(0, 3).map(function (i) { return i.name; }) };
  }

  function findPartner(db, q, kind) {
    var t = low(q);
    var list = (db.partners || []).filter(function (p) { return !kind || p.kind === kind; });
    if (!t) return { error: 'الطرف مش مذكور' };
    var exact = list.filter(function (p) { return low(p.name) === t || phoneOf(p.phone) === phoneOf(t); })[0];
    if (exact) return { partner: exact };
    var part = list.filter(function (p) { return low(p.name).indexOf(t) >= 0 || t.indexOf(low(p.name)) >= 0; });
    if (part.length === 1) return { partner: part[0] };
    if (part.length > 1) return { error: 'الطرف مش واضح', suggestions: part.slice(0, 3).map(function (p) { return p.name; }) };
    return { error: 'الطرف مش موجود', suggestions: list.slice(0, 3).map(function (p) { return p.name; }) };
  }

  function pickWh(db, name) {
    var whs = db.whs || [];
    if (!whs.length) return { error: 'مفيش مخزن' };
    if (!norm(name)) return whs.length === 1 ? { wh: whs[0] } : { error: 'من أنهي مخزن؟', suggestions: whs.map(function (w) { return w.name; }) };
    var hit = whs.filter(function (w) { return low(w.name) === low(name); })[0];
    return hit ? { wh: hit } : { error: 'المخزن مش موجود', suggestions: whs.map(function (w) { return w.name; }) };
  }

  function pickAccount(db, name) {
    var accs = db.accounts || [];
    if (!accs.length) return { error: 'مفيش خزنة' };
    if (!norm(name)) return accs.length === 1 ? { acc: accs[0] } : { error: 'من أنهي خزنة؟', suggestions: accs.map(function (a) { return a.name; }) };
    var hit = accs.filter(function (a) { return low(a.name) === low(name); })[0];
    return hit ? { acc: hit } : { error: 'الخزنة مش موجودة', suggestions: accs.map(function (a) { return a.name; }) };
  }

  function money(n) { return Number(n) > 0 ? Number(n) : 0; }

  /* بيرجع إما حركة جاهزة للتسجيل، أو قايمة اللي ناقص وسؤال واحد بس */
  function validate(db, parsed) {
    var p = parsed || {};
    var missing = [], q = null, suggest = [];
    function need(field, question, s) { missing.push(field); if (!q) { q = question; suggest = s || []; } }

    var kind = norm(p.kind);
    if (!KINDS[kind]) {
      return { ok: false, missing: ['kind'], question: 'الحركة دي شراء ولا بيع ولا مصروف ولا تحصيل ولا دفعة؟', suggestions: [] };
    }
    var out = { kind: kind, kindAr: KINDS[kind], date: norm(p.date) || GM.today(), note: norm(p.note) || '' };

    if (kind === 'purchase' || kind === 'sale') {
      var fi = findItem(db, p.item);
      if (!fi.item) need('item', fi.error + (fi.suggestions && fi.suggestions.length ? ' — تقصد: ' + fi.suggestions.join(' / ') + '؟' : ' — اسم الصنف إيه بالظبط؟'), fi.suggestions);
      else out.itemId = fi.item.id;
      var qty = Number(p.qty);
      if (!(qty > 0)) need('qty', 'الكمية كام؟');
      else out.qty = qty;
      var price = Number(p.price);
      if (!(price > 0)) need('price', 'السعر كام للوحدة؟');
      else out.price = price;
      var fp = findPartner(db, p.partner, kind === 'purchase' ? 'supplier' : 'customer');
      if (!fp.partner) need('partner', fp.error + (fp.suggestions && fp.suggestions.length ? ' — الموجودين: ' + fp.suggestions.join(' / ') : ' — اسم الطرف إيه؟'), fp.suggestions);
      else out.partnerId = fp.partner.id;
      var fw = pickWh(db, p.wh);
      if (!fw.wh) need('wh', fw.error + (fw.suggestions && fw.suggestions.length ? ' — ' + fw.suggestions.join(' / ') : ''), fw.suggestions);
      else out.whId = fw.wh.id;
      /* مينفعش نفترض إنه دفع كاش: كلمة «اشتريت» مش معناها إن الفلوس خرجت من الخزنة.
         الافتراضي آجل، وكاش بس لو الرسالة قالت كده صريح. */
      out.payMode = (p.paid === true || low(p.payMode) === 'cash' || low(p.payMode) === 'كاش') ? 'cash' : 'credit';
      if (norm(p.unit) && fi.item) {
        var units = GM.unitsOf(fi.item) || [];
        var u = units.filter(function (x) { return low(x.name) === low(p.unit) || low(x) === low(p.unit); })[0];
        if (!u) need('unit', 'الوحدة «' + p.unit + '» مش في الصنف. الوحدات المتاحة: ' + units.map(function (x) { return x.name || x; }).join(' / '));
        else out.unitName = u.name || u;
      }
    } else {
      var amt = Number(p.amount);
      if (!(amt > 0)) need('amount', 'المبلغ كام؟');
      else out.amount = amt;
      var fa = pickAccount(db, p.account);
      if (!fa.acc) need('account', fa.error + (fa.suggestions && fa.suggestions.length ? ' — ' + fa.suggestions.join(' / ') : ''), fa.suggestions);
      else out.accountId = fa.acc.id;
      if (kind === 'collect' || kind === 'pay') {
        var fp2 = findPartner(db, p.partner, kind === 'collect' ? 'customer' : 'supplier');
        if (!fp2.partner) need('partner', fp2.error + (fp2.suggestions && fp2.suggestions.length ? ' — الموجودين: ' + fp2.suggestions.join(' / ') : ' — اسم الطرف إيه؟'), fp2.suggestions);
        else out.partnerId = fp2.partner.id;
      }
      if (kind === 'expense') {
        if (norm(p.cat)) out.catName = norm(p.cat);
        else need('cat', 'المصروف ده على أنهي بند؟ (بند المصروفات مطلوب، مفيش بند افتراضي)');
      }
    }

    if (missing.length) return { ok: false, missing: missing, question: q, suggestions: suggest };
    return { ok: true, draft: out };
  }

  /* التسجيل: كله بكود البرنامج نفسه — مفيش أي كتابة بإيد */
  /* meta = مصدر الأمر: الرقم اللي بعت، وقت الرسالة، ومعرّف الأمر.
     كل مستند بيتولد من أمر واتساب بيتكتب عليه مصدره ووقته — عشان أي حد يفتح المستند
     يعرف إنه جه من واتساب، من مين، وامتى. */
  function stampSrc(db, ids, meta) {
    var m = meta || {};
    var from = norm(m.from), at = String(m.at || new Date().toISOString());
    (ids || []).forEach(function (id) {
      if (!id) return;
      var doc = (db.docs || []).filter(function (x) { return x.id === id; })[0];
      if (!doc) return;
      doc.src = { kind: 'whatsapp', from: from, at: at, commandId: String(m.id || '') };
      var when = at.slice(0, 16).replace('T', ' ');
      doc.srcAr = 'من واتساب' + (from ? ' — ' + from : '') + ' — ' + when;
      try { GM.log(db, 'مصدر المستند', doc.no + ' — واتساب ' + (from || '') + ' ' + when); } catch (e) { }
    });
  }

  function apply(db, parsed, meta) {
    var v = validate(db, parsed);
    if (!v.ok) return v;
    var d = v.draft, made = [], ids = [], err = null, revId = null;
    try {
      if (d.kind === 'purchase') {
        var po = GM.createPO(db, { date: d.date, partnerId: d.partnerId, note: d.note, payMode: d.payMode, lines: [{ itemId: d.itemId, qty: d.qty, price: d.price, unitName: d.unitName || '' }] });
        made.push(po.no); ids.push(po.id);
        var grn = GM.receivePO(db, po.id, [{ poLineId: po.lines[0].id, qty: d.qty }]);
        if (grn && grn.error) err = grn.error;
        else { made.push(grn.no); ids.push(grn.id); revId = grn.id; }
      } else if (d.kind === 'sale') {
        var so = GM.createSO(db, { date: d.date, partnerId: d.partnerId, note: d.note, payMode: d.payMode, lines: [{ itemId: d.itemId, qty: d.qty, price: d.price, unitName: d.unitName || '' }] });
        made.push(so.no); ids.push(so.id);
        var dn = GM.deliverSO(db, so.id, [{ soLineId: so.lines[0].id, qty: d.qty }]);
        if (dn && dn.error) err = dn.error;
        else {
          made.push(dn.no); ids.push(dn.id);
          var inv = GM.invoiceSO(db, so.id, [{ soLineId: so.lines[0].id, qty: d.qty }]);
          if (inv && inv.error) err = inv.error;
          else { made.push(inv.no); ids.push(inv.id); revId = inv.id; }
        }
      } else if (d.kind === 'expense') {
        var ex = GM.addExpense(db, { date: d.date, amount: d.amount, accountId: d.accountId, note: d.note || d.catName, cat: GM.ensureExpCats(db) && (GM.ensureExpCats(db).filter(function (c) { return low(c.name) === low(d.catName); })[0] || {}).id });
        made.push(ex.no); ids.push(ex.id); revId = ex.id;
      } else if (d.kind === 'collect') {
        var rc = GM.addReceipt(db, { date: d.date, partnerId: d.partnerId, amount: d.amount, accountId: d.accountId, note: d.note, advance: true });
        made.push(rc.no); ids.push(rc.id); revId = rc.id;
      } else if (d.kind === 'pay') {
        var py = GM.addPayment(db, { date: d.date, partnerId: d.partnerId, amount: d.amount, accountId: d.accountId, note: d.note, advance: true });
        made.push(py.no); ids.push(py.id); revId = py.id;
      }
    } catch (e) { err = String((e && e.message) || e); }
    if (err) return { ok: false, error: err, made: made };
    stampSrc(db, ids, meta);
    return { ok: true, draft: d, made: made, reverseId: revId, ids: ids };
  }

  /* الإرجاع: عكس متسلسل بكود البرنامج، مفيش أي مسح */
  function reverse(db, docId, reason) {
    var r = GM.reverseDoc(db, docId, reason || 'إرجاع من صندوق أوامر واتساب');
    if (r && r.error) return { ok: false, error: r.error };
    return { ok: true, rev: r };
  }

  function describe(db, parsed) {
    var v = validate(db, parsed);
    if (!v.ok) return { ok: false, text: 'ناقص: ' + v.missing.join('، '), question: v.question };
    var d = v.draft;
    if (d.kind === 'purchase' || d.kind === 'sale') {
      var it = (db.items || []).filter(function (x) { return x.id === d.itemId; })[0] || {};
      var pr = (db.partners || []).filter(function (x) { return x.id === d.partnerId; })[0] || {};
      var wh = (db.whs || []).filter(function (x) { return x.id === d.whId; })[0] || {};
      return { ok: true, text: d.kindAr + ': ' + GM.fmt(d.qty) + ' ' + (d.unitName || it.unit || '') + ' ' + (it.name || '') +
        ' بسعر ' + GM.money(d.price) + ' — ' + (pr.name || '') + ' — ' + (wh.name || '') + ' — ' + d.date +
        ' — ' + (d.payMode === 'cash' ? 'مدفوع كاش' : 'آجل (على حساب الطرف)') };
    }
    var acc = (db.accounts || []).filter(function (x) { return x.id === d.accountId; })[0] || {};
    var pt = (db.partners || []).filter(function (x) { return x.id === d.partnerId; })[0] || {};
    return { ok: true, text: d.kindAr + ': ' + GM.money(d.amount) + (pt.name ? ' — ' + pt.name : '') + (d.catName ? ' — ' + d.catName : '') + ' — ' + (acc.name || '') + ' — ' + d.date };
  }


  /* الأمر بيتنفّذ مرة واحدة بالظبط. المستندات الناتجة بتتشال عليها بصمة الأمر
     (doc.src.commandId)، فلو الأمر اتقرا تاني — في نفس الدورة أو بعد إعادة تحميل —
     بنرجّع نفس المستندات بدل ما نعمل نسخة جديدة. */
  function alreadyApplied(db, commandId) {
    return (db.docs || []).filter(function (d) { return d && d.src && String(d.src.commandId) === String(commandId); });
  }
  function applyOnce(db, row, meta) {
    var id = row && row.id;
    var had = alreadyApplied(db, id);
    if (had.length) {
      return { ok: true, reused: true, ids: had.map(function (d) { return d.id; }),
        made: had.map(function (d) { return d.no; }), reverseId: had[had.length - 1].id };
    }
    var d = describe(db, (row && row.parsed) || {});
    if (!d.ok) return { ok: false, pending: true, question: d.question || '', missing: d.missing || [] };
    var r = apply(db, (row && row.parsed) || {}, meta || { id: id, from: row && row.from_phone, at: row && row.created_at, raw: row && row.raw_text });
    if (r && r.ok) r.reused = false;
    return r;
  }

  return { KINDS: KINDS, applyOnce: applyOnce, alreadyApplied: alreadyApplied, resolveCompany: resolveCompany, validate: validate, apply: apply, reverse: reverse, describe: describe, findItem: findItem, findPartner: findPartner };
});
