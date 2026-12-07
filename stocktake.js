/* GHONEIM METAL — وحدة الجرد الفعلي (no DOM، ومن غير أي أثر على الدفتر اللي بيدخل).
   كل دالة بتاخد الدفتر وبترجّع نتيجة جديدة: {ok: ...} أو {error: ...}.
   الدفتر الأصلي مابيتلمسش خالص — اللي بيتغيّر بيبقى في نسخة جديدة بترجع في .book

   الفكرة الأساسية: الجرد مش مستند، الجرد «جلسة» بتتفتح على مخزن واحد:
   بنود متوقعة (اللي في الدفتر) + كميات فعلية بتتكتب بإيد اللي عدّ.
   الفرق = الفعلي − المتوقع، وبيتقسم زيادة / نقص / مطابق.
   الاعتماد بس هو اللي بيحرّك المخزن: لكل بند فيه فرق بيتسجل حركة تسوية من نوع stocktake
   على نفس مستند الجرد اللي رقمه زي رقم الجلسة (ST-00001) — نفس نوع الحركة اللي شاشة
   «الجرد المستقل» بتقراه في البرنامج.
   قيمة الفرق بتتحسب بسعر التكلفة FIFO: النقص بيتقيّم بتكلفة اللوطات اللي اتصرفت فعلاً
   (الأقدم الأول)، والزيادة بتكلفة المخزن الحالية (متوسط اللوطات الباقية).
   الجلسة بعد الاعتماد مابتتعدلش خالص، والعكس بيسجّل حركة عكسية مربوطة بالحركة الأصلية
   (ofMoveId) زي باقي البرنامج — مفيش مسح لأي حركة ولا مستند. */
var STOCKTAKE = (function () {
  var GMlib = (typeof module !== 'undefined' && module.exports) ? require('./logic.js')
    : (typeof GM !== 'undefined' ? GM : null);

  var STATUS = { open: 'open', closed: 'closed', reversed: 'reversed' };
  var STATUS_AR = { open: 'مفتوحة', closed: 'مقفولة ومعتمدة', reversed: 'معكوسة' };
  var STATE = { pending: 'pending', increase: 'increase', shortage: 'shortage', match: 'match' };
  var STATE_AR = { pending: 'لسه ما اتعدّش', increase: 'زيادة', shortage: 'نقص', match: 'مطابق' };

  function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
  function num(n) { var v = Number(n); return isFinite(v) ? v : 0; }
  /* الكميات بتتقارن وتتسجل بـ 4 خانات عشرية عشان كسور الكيلو ماتطلعش فروق وهمية */
  function qty(n) { var v = Number(n); return isFinite(v) ? Math.round(v * 10000) / 10000 : 0; }
  function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
  function nowISO() { return new Date().toISOString(); }
  function todayStr() { return new Date().toISOString().slice(0, 10); }
  function isDate(s) {
    return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z'));
  }
  function isCounted(l) { return l && l.counted !== null && l.counted !== undefined; }

  function whOf(book, whId) {
    return ((book && book.whs) || []).filter(function (w) { return w.id === whId; })[0] || null;
  }
  function itemOf(book, itemId) {
    return ((book && book.items) || []).filter(function (i) { return i.id === itemId; })[0] || null;
  }
  function findSession(book, id) {
    return ((book && book.stocktakes) || []).filter(function (s) { return s.id === id; })[0] || null;
  }

  /* نسخة جديدة من الدفتر فيها مكان الجرد — الدفتر اللي بيدخل مابيتغيّرش */
  function bookWithStocktakes(book) {
    var nb = clone(book) || GMlib.emptyDB();
    if (!(nb.stocktakes instanceof Array)) nb.stocktakes = [];
    if (!nb.seq) nb.seq = {};
    if (!(nb.seq.ST >= 0)) nb.seq.ST = 0;
    return nb;
  }
  function emptyBook(startDate) {
    var nb = GMlib.emptyDB(startDate);
    nb.stocktakes = [];
    nb.seq.ST = 0;
    return nb;
  }

  /* قيمة الفرق بسعر التكلفة FIFO — موجب = زيادة في قيمة المخزن، سالب = نقص */
  function diffValue(nb, itemId, whId, diff) {
    if (diff > 1e-9) {
      var c = num(GMlib.avgCostIn(nb, itemId, whId));
      return { unit: r2(c), value: r2(c * diff) };
    }
    if (diff < -1e-9) {
      var need = -diff;
      var fp = GMlib.fifoPortions(nb, itemId, need, whId);
      var val = num(fp.total);
      /* لو اللوطات مش مكفية (مخزن بالسالب) الباقي بيتقيّم بمتوسط المخزن */
      if (num(fp.short) > 1e-9) val += num(fp.short) * num(GMlib.avgCostIn(nb, itemId, whId));
      return { unit: need > 0 ? r2(val / need) : 0, value: -r2(val) };
    }
    return { unit: 0, value: 0 };
  }

  /* ---------- فتح جلسة جرد ---------- */
  function startStocktake(book, data) {
    if (!book || !(book.items instanceof Array) || !(book.whs instanceof Array)) return { error: 'الدفتر غير صالح' };
    var d = data || {};
    var wh = whOf(book, d.whId);
    if (!wh) return { error: 'المخزن مش موجود — اختار المخزن اللي بيتجرد' };
    var already = ((book.stocktakes) || []).filter(function (s) {
      return s.status === STATUS.open && s.whId === wh.id;
    })[0];
    if (already) return { error: 'فيه جلسة جرد مفتوحة على ' + wh.name + ' (' + already.no + ') — اقفلها الأول' };
    var date = d.date || todayStr();
    if (!isDate(date)) return { error: 'تاريخ الجرد لازم يكون بصيغة YYYY-MM-DD' };

    var nb = bookWithStocktakes(book);
    var wanted = null;
    if (d.itemIds instanceof Array && d.itemIds.length) {
      wanted = [];
      for (var i = 0; i < d.itemIds.length; i++) {
        var id = String(d.itemIds[i] == null ? '' : d.itemIds[i]).trim();
        if (!id || wanted.indexOf(id) >= 0) continue;
        if (!itemOf(nb, id)) return { error: 'الصنف مش موجود في المخزن: ' + id };
        wanted.push(id);
      }
      if (!wanted.length) return { error: 'اختار بند واحد على الأقل للجرد' };
    }
    var items = nb.items.filter(function (it) {
      if (wanted && wanted.indexOf(it.id) < 0) return false;
      if (GMlib.isSet(it)) return false;              /* الطقم بيتجرد بقطعه */
      return true;
    });
    if (!items.length) {
      return { error: 'مفيش أصناف تتجرد في ' + wh.name + ' — الطقم بيتجرد بقطعه مش كطقم' };
    }

    var s = {
      id: GMlib.uid('s'), no: GMlib.nextNo(nb, 'ST'),
      whId: wh.id, whName: wh.name, date: date,
      status: STATUS.open, partial: !!wanted,
      note: String(d.note || '').trim(), createdAt: nowISO(),
      lines: items.map(function (it) {
        return {
          itemId: it.id, itemName: it.name || '', unit: it.unit || '',
          expected: qty(GMlib.physical(nb, it.id, wh.id)),
          counted: null, diff: 0, state: STATE.pending, cost: 0, value: 0
        };
      })
    };
    nb.stocktakes.push(s);
    GMlib.log(nb, 'فتح جرد', s.no + ' — ' + wh.name + ' — ' + s.lines.length + ' بند');
    return { ok: s, book: nb };
  }

  /* ---------- كتابة العد الفعلي لبند ---------- */
  function setCount(book, sessionId, itemId, counted, data) {
    var d = data || {};
    var nb = bookWithStocktakes(book);
    var s = findSession(nb, sessionId);
    if (!s) return { error: 'جلسة الجرد مش موجودة' };
    if (s.status === STATUS.closed) return { error: 'الجلسة ' + s.no + ' مقفولة ومعتمدة — مينفعش تتعدل' };
    if (s.status === STATUS.reversed) return { error: 'الجلسة ' + s.no + ' معكوسة — اعمل جلسة جرد جديدة' };
    var ln = (s.lines || []).filter(function (l) { return l.itemId === itemId; })[0];
    if (!ln) return { error: 'البند مش في جلسة الجرد — الصنف مش موجود في المخزن أو مش متختار في الجرد ده' };
    if (counted === null || counted === undefined || counted === '') return { error: 'اكتب الكمية الفعلية' };
    var c = Number(counted);
    if (!isFinite(c)) return { error: 'الكمية الفعلية لازم تكون رقم' };
    if (c < 0) return { error: 'الكمية الفعلية مينفعش تكون سالبة' };
    var it = itemOf(nb, ln.itemId);
    if (!it) return { error: 'الصنف ' + (ln.itemName || ln.itemId) + ' اتشال من البرنامج — الجلسة محتاجة مراجعة' };

    var exp = qty(GMlib.physical(nb, ln.itemId, s.whId));
    var diff = qty(qty(c) - exp);
    var val = diffValue(nb, ln.itemId, s.whId, diff);
    ln.itemName = it.name || ln.itemName;
    ln.unit = it.unit || ln.unit || '';
    ln.expected = exp;
    ln.counted = qty(c);
    ln.diff = diff;
    ln.state = diff > 0 ? STATE.increase : (diff < 0 ? STATE.shortage : STATE.match);
    ln.cost = val.unit;
    ln.value = val.value;
    ln.countedAt = nowISO();
    ln.note = String(d.note || '').trim();
    s.updatedAt = nowISO();
    return { ok: ln, book: nb };
  }

  /* ---------- اعتماد الجرد: هنا بس المخزن بيتحرك ---------- */
  function closeStocktake(book, sessionId, data) {
    var d = data || {};
    var nb = bookWithStocktakes(book);
    var s = findSession(nb, sessionId);
    if (!s) return { error: 'جلسة الجرد مش موجودة' };
    if (s.status === STATUS.closed) return { error: 'الجلسة ' + s.no + ' معتمدة بالفعل — مينفعش تتعتمد مرتين' };
    if (s.status === STATUS.reversed) return { error: 'الجلسة ' + s.no + ' معكوسة — اعمل جلسة جرد جديدة' };
    var countedLines = (s.lines || []).filter(isCounted);
    if (!countedLines.length) return { error: 'مفيش أي بند متعد في الجلسة — اكتب الكميات الفعلية الأول' };
    var date = d.date || s.date || todayStr();
    if (!isDate(date)) return { error: 'تاريخ الاعتماد لازم يكون بصيغة YYYY-MM-DD' };
    var missing = countedLines.filter(function (l) { return !itemOf(nb, l.itemId); })[0];
    if (missing) return { error: 'الصنف ' + (missing.itemName || missing.itemId) + ' اتشال من البرنامج — الجلسة محتاجة مراجعة' };

    var doc = {
      id: GMlib.uid('d'), kind: 'stocktake', no: s.no, date: date,
      whId: s.whId, whName: s.whName, sessionId: s.id,
      note: String(d.note || s.note || '').trim(),
      status: 'posted', lines: [], totalValue: 0
    };
    var totalValue = 0, moved = 0;
    countedLines.forEach(function (l) {
      var before = qty(GMlib.physical(nb, l.itemId, s.whId));
      var diff = qty(qty(l.counted) - before);
      var val = diffValue(nb, l.itemId, s.whId, diff);
      /* لو المخزن اتحرك بين العد والاعتماد، الفرق المحسوب هو الفرق الحقيقي دلوقتي،
         واللي العدّ شافه بيتسجل في expectedAtCount عشان يبان في المراجعة */
      if (qty(l.expected) !== before) { l.expectedAtCount = qty(l.expected); l.stale = true; }
      else { l.expectedAtCount = null; l.stale = false; }
      l.expected = before;
      l.diff = diff;
      l.state = diff > 0 ? STATE.increase : (diff < 0 ? STATE.shortage : STATE.match);
      l.cost = val.unit;
      l.value = val.value;
      doc.lines.push({
        itemId: l.itemId, itemName: l.itemName || '', unit: l.unit || '',
        counted: qty(l.counted), before: before, diff: diff, cost: val.unit, value: val.value
      });
      totalValue = r2(totalValue + val.value);
      if (diff !== 0) {
        GMlib.addMove(nb, {
          itemId: l.itemId, whId: s.whId, qty: diff, cost: val.unit,
          kind: 'stocktake', docId: doc.id, docNo: doc.no, sessionId: s.id, date: date
        });
        moved++;
      }
    });
    /* كل البنود مطابقة = مفيش فرق يترحّل: مفيش مستند فاضي يتسجل */
    if (moved === 0) {
      return { error: 'العدّ مطابق للرصيد بالظبط — مفيش فرق يترحّل، فمفيش مستند جرد يتعمل' };
    }
    doc.totalValue = totalValue;
    doc.movedLines = moved;
    nb.docs.push(doc);

    s.status = STATUS.closed;
    s.closedAt = nowISO();
    s.docId = doc.id;
    s.docNo = doc.no;
    s.docDate = date;
    s.totals = totalsOfRows(rowsOf(s));
    GMlib.log(nb, 'اعتماد جرد', doc.no + ' — ' + s.whName + ' — ' + moved + ' بند بفرق — قيمة ' + GMlib.money(totalValue));
    return { ok: { session: s, doc: doc }, book: nb };
  }

  /* ---------- عكس جرد معتمد: حركة عكسية مربوطة بالأصل، مفيش مسح ---------- */
  function reverseStocktake(book, sessionId, data) {
    var d = data || {};
    var nb = bookWithStocktakes(book);
    var s = findSession(nb, sessionId);
    if (!s) return { error: 'جلسة الجرد مش موجودة' };
    if (s.status === STATUS.reversed) return { error: 'الجلسة ' + s.no + ' معكوسة بالفعل' };
    if (s.status !== STATUS.closed) return { error: 'الجلسة ' + s.no + ' لسه مفتوحة — مفيش جرد معتمد يتعكس' };
    var doc = ((nb.docs) || []).filter(function (x) { return x.id === s.docId; })[0];
    if (!doc) return { error: 'مستند الجرد ' + (s.docNo || '') + ' مش موجود في الدفتر' };
    if (doc.reversed) return { error: 'مستند الجرد ' + doc.no + ' معكوس بالفعل' };
    var date = d.date || todayStr();
    if (!isDate(date)) return { error: 'تاريخ العكس لازم يكون بصيغة YYYY-MM-DD' };
    var reason = String(d.reason || '').trim();
    var moves = ((nb.moves) || []).filter(function (m) {
      return m.docId === doc.id && m.kind !== 'reversal';
    });
    if (!moves.length) return { error: 'مستند الجرد ' + doc.no + ' ملهوش حركات مخزون تتعكس' };

    var n = 0;
    moves.forEach(function (m) {
      GMlib.addMove(nb, {
        itemId: m.itemId, whId: m.whId, qty: -num(m.qty), cost: num(m.cost),
        kind: 'reversal', docId: doc.id, docNo: 'عكس ' + doc.no, ofMoveId: m.id, date: date
      });
      n++;
    });
    doc.reversed = true;
    doc.reversedAt = nowISO();
    doc.reason = reason || 'عكس جرد';
    s.status = STATUS.reversed;
    s.reversedAt = doc.reversedAt;
    s.reverseReason = reason;
    GMlib.log(nb, 'عكس جرد', doc.no + ' — ' + s.whName + ' — ' + n + ' حركة' + (reason ? ' — ' + reason : ''));
    return { ok: { session: s, doc: doc, reversalMoves: n }, book: nb };
  }

  /* ---------- قراءة ---------- */
  function rowsOf(s) {
    return ((s && s.lines) || []).map(function (l) {
      var st = l.state || STATE.pending;
      return {
        itemId: l.itemId, itemName: l.itemName || '', unit: l.unit || '',
        expected: qty(l.expected),
        counted: isCounted(l) ? qty(l.counted) : null,
        diff: qty(l.diff), state: st, stateAr: STATE_AR[st] || '',
        cost: num(l.cost), value: num(l.value),
        stale: !!l.stale, expectedAtCount: (l.expectedAtCount === undefined ? null : l.expectedAtCount)
      };
    });
  }

  function totalsOfRows(rows) {
    var t = { counted: 0, uncounted: 0, increase: 0, shortage: 0, match: 0,
      increaseQty: 0, shortageQty: 0, diffQty: 0, value: 0 };
    rows.forEach(function (r) {
      if (r.counted === null || r.counted === undefined) { t.uncounted++; return; }
      t.counted++;
      if (r.state === STATE.increase) { t.increase++; t.increaseQty = qty(t.increaseQty + r.diff); }
      else if (r.state === STATE.shortage) { t.shortage++; t.shortageQty = qty(t.shortageQty + r.diff); }
      else t.match++;
      t.diffQty = qty(t.diffQty + num(r.diff));
      t.value = r2(t.value + num(r.value));
    });
    return t;
  }

  function stocktakeById(book, id) {
    var s = findSession(book, id);
    return s ? clone(s) : null;
  }

  /* ملخّص جلسة واحدة، أو ملخّص كل الجلسات لو مفيش رقم جلسة */
  function stocktakeSummary(book, sessionId) {
    if (!sessionId) {
      var all = (book && book.stocktakes) || [];
      var byStatus = {};
      Object.keys(STATUS).forEach(function (k) {
        var inS = all.filter(function (s) { return s.status === k; });
        var t = totalsOfRows(rowsOfAll(inS));
        byStatus[k] = { key: k, label: STATUS_AR[k], count: inS.length,
          lines: t.counted, increase: t.increase, shortage: t.shortage, match: t.match, value: t.value };
      });
      var tAll = totalsOfRows(rowsOfAll(all));
      return {
        sessions: all.length, byStatus: byStatus,
        totals: { counted: tAll.counted, increase: tAll.increase, shortage: tAll.shortage,
          match: tAll.match, increaseQty: tAll.increaseQty, shortageQty: tAll.shortageQty,
          diffQty: tAll.diffQty, value: tAll.value }
      };
    }
    var s = findSession(book, sessionId);
    if (!s) return { error: 'جلسة الجرد مش موجودة' };
    var rows = rowsOf(s);
    var t = totalsOfRows(rows);
    return {
      id: s.id, no: s.no, whId: s.whId, whName: s.whName,
      status: s.status, statusAr: STATUS_AR[s.status] || '',
      date: s.date, partial: !!s.partial, note: s.note || '',
      createdAt: s.createdAt, closedAt: s.closedAt || '',
      docId: s.docId || '', docNo: s.docNo || '', reversedAt: s.reversedAt || '',
      lines: { total: rows.length, counted: t.counted, uncounted: t.uncounted,
        increase: t.increase, shortage: t.shortage, match: t.match },
      totals: { increaseQty: t.increaseQty, shortageQty: t.shortageQty, diffQty: t.diffQty, value: t.value },
      rows: rows,
      increases: rows.filter(function (r) { return r.state === STATE.increase; }),
      shortages: rows.filter(function (r) { return r.state === STATE.shortage; }),
      matches: rows.filter(function (r) { return r.state === STATE.match; })
    };
  }
  function rowsOfAll(sessions) {
    var out = [];
    (sessions || []).forEach(function (s) { out = out.concat(rowsOf(s)); });
    return out;
  }

  function listStocktakes(book, filter) {
    var f = filter || {};
    var rows = ((book && book.stocktakes) || []).filter(function (s) {
      if (f.status && s.status !== f.status) return false;
      if (f.whId && s.whId !== f.whId) return false;
      if (f.from && s.date < f.from) return false;
      if (f.to && s.date > f.to) return false;
      return true;
    });
    rows.sort(function (a, b) { return a.no < b.no ? 1 : a.no > b.no ? -1 : 0; });
    return rows.map(function (s) {
      var t = totalsOfRows(rowsOf(s));
      return {
        id: s.id, no: s.no, whId: s.whId, whName: s.whName, date: s.date,
        status: s.status, statusAr: STATUS_AR[s.status] || '', partial: !!s.partial,
        lines: (s.lines || []).length, counted: t.counted,
        increase: t.increase, shortage: t.shortage, match: t.match,
        value: t.value, docNo: s.docNo || '', closedAt: s.closedAt || ''
      };
    });
  }

  return {
    STATUS: STATUS, STATUS_AR: STATUS_AR, STATE: STATE, STATE_AR: STATE_AR,
    emptyBook: emptyBook, bookWithStocktakes: bookWithStocktakes,
    startStocktake: startStocktake, setCount: setCount,
    closeStocktake: closeStocktake, reverseStocktake: reverseStocktake,
    stocktakeSummary: stocktakeSummary, listStocktakes: listStocktakes,
    stocktakeById: stocktakeById, diffValue: diffValue,
    isDate: isDate, r2: r2, qty: qty
  };
})();
if (typeof module !== 'undefined') module.exports = STOCKTAKE;
