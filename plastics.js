/* GHONEIM METAL — وحدة البلاستيك (مفتاح بوتاجاز بلاستيك).
   ملف مستقل زي fastpartner.js: من غير DOM، من غير localStorage، ومن غير أي require.
   الدوال بتاخد الدفتر (book) وبترجّع { ok: ... } أو { error: ... }.

   الفكرة اللي الكابتن شرحها بنفسه (فويس ٢٥ ديسمبر ١:٣٩ ص):
   - البلاستيك شركة جوه نفس المجموعة، بدفتر لوحده — نفس محرك logic.js بالظبط.
   - الأسطمبة عنده، والماكينة مش عنده: بيبعت الخامة (بولي امايد) للراجل اللي بيحقن،
     والراجل بيرجّعله مفتاح جاهز. يعني تصنيع عند الغير (toll manufacturing).
   - عايز يعرف: كام جرام في المفتاح، نسبة الهالك، تكلفة المفتاح، ومقارنتها بمتوسط سعر البيع.
   - عايز يعرف الخامة اللي عنده واللي عند الراجل، والمفتاح الجاهز في مخزنه.
   - مصاريف صيانة الأسطمبة ومصاريف التشغيل بتتحسب.
   - الربح بيتقسم على تلاتة، وفيه تحويل أرباح بين الشركاء بسهولة.
   - مفيش رقم ثابت في الكود: كل جرام وكل نسبة وكل سعر بييجي من الإدخال.

   قرارات التصميم (مكتوبة عشان أي حد يقرا الملف يعرف ليه):
   1) التشغيلة مستند حقيقي في دفتر الشركة (kind='plastics')، عشان تبان في «كل المستندات»
      وفي حركات المخزون ومصدرها معروف. أثرها على المخزون حركتين بس:
      خامة بتطلع من مخزن الراجل، ومفتاح بيدخل مخزنك بتكلفته.
   2) تكلفة المفتاح = (كيلو الخامة × تكلفة الكيلو عند الراجل) + تكلفة التشغيل، مقسومة على
      عدد المفاتيح. الهالك داخل في التكلفة (الخامة اللي اتحقنت وضاعت مدفوعة زي الشغّالة).
   3) جرامات المفتاح = (الخامة المسلّمة − الهالك) × ١٠٠٠ ÷ عدد المفاتيح. لو الكابتن كتب
      جرامات مستهدفة في إعداد المنتج، بنقارنها بالواقع ونطلع الفرق.
   4) مصاريف الأسطمبة (صيانة/تشغيل) بتتسجل مصروف حقيقي في نفس الدفتر (kind='expense')،
      وعشان كده **مابتتحطش تاني في تكلفة المفتاح** — لو حطيناها في الاتنين يبقى الحساب
      غلط مرتين. الشاشة بتوري «تكلفة المفتاح بعد الأسطمبة» كرقم استرشادي بس
      (المصاريف ÷ عدد المفاتيح المنتجة).
   5) الربح اللي بيتقسم بيتحسب من محرك logic.js نفسه (إيراد − تكلفة مبيعة − مصروفات)
      والشاشة هي اللي بتجيبه؛ الوحدة هنا بتقسم المبلغ على الأنصبة وتسجّل الحقوق.
      التوزيع مش مصروف: هو تسجيل حق شريك، والفلوس اللي بتطلع من الخزنة بتتسجل في الخزنة.
   6) تقريب الأنصبة لقرشين، والباقي بيتحمّل على آخر شريك — المجموع بيساوي المبلغ بالظبط.
   7) مفيش أي رقم افتراضي: لحد ما الشركاء والأنصبة تتكتب، التوزيع مرفوض برسالة واضحة. */

var GM_PLASTICS = (function () {
  'use strict';

  var V = 1;
  var RUN_NO = 'PL';
  var DIST_NO = 'PLD';

  function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
  function num(n) { var v = Number(n); return isFinite(v) ? v : 0; }
  function todayStr() { return new Date().toISOString().slice(0, 10); }
  function isDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')); }
  function uid(p) { return (p || 'x') + Math.random().toString(36).slice(2, 9); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function fmt(n) {
    if (n === null || n === undefined || isNaN(n)) n = 0;
    var neg = n < 0, a = Math.abs(Number(n));
    var s = (Math.round(a * 100) / 100).toFixed(2).split('.');
    var ip = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + (s[1] === '00' ? ip : ip + '.' + s[1]);
  }
  function str(s) { return String(s == null ? '' : s).trim(); }

  /* ---------- الهيكل ---------- */
  function empty() {
    return { v: V, products: [], moulds: [], runs: [], partners: [], dists: [], transfers: [], moves: [] };
  }
  function ensure(book) {
    if (!book) return empty();
    if (!book.plastics || book.plastics.v !== V) book.plastics = empty();
    var p = book.plastics;
    ['products', 'moulds', 'runs', 'partners', 'dists', 'transfers', 'moves'].forEach(function (k) {
      if (!Array.isArray(p[k])) p[k] = [];
    });
    return p;
  }
  function read(book) { return (book && book.plastics && book.plastics.v === V) ? book.plastics : empty(); }

  /* ---------- قراءات على الدفتر ---------- */
  function item(book, id) {
    return ((book && book.items) || []).filter(function (x) { return x && x.id === id; })[0] || null;
  }
  function itemName(book, id) { var it = item(book, id); return it ? it.name : ''; }
  function wh(book, id) {
    return ((book && book.whs) || []).filter(function (x) { return x && x.id === id; })[0] || null;
  }
  function whName(book, id) { var w = wh(book, id); return w ? (w.party || w.name) : ''; }
  function otherWhs(book) {
    return ((book && book.whs) || []).filter(function (w) { return w && w.kind === 'other'; });
  }
  function firstStore(book) {
    var ws = ((book && book.whs) || []).filter(function (w) { return w && w.kind !== 'other'; });
    return ws.length ? ws[0].id : ((book && book.whs && book.whs[0]) ? book.whs[0].id : 'w1');
  }
  function physicalAt(book, itemId, whId) {
    return r2(((book && book.moves) || []).reduce(function (s, m) {
      if (!m || m.itemId !== itemId || m.whId !== whId) return s;
      return s + num(m.qty);
    }, 0));
  }
  /* تكلفة الكيلو في مخزن معيّن: متوسط الحركات الداخلة اللي ليها تكلفة.
     لو مفيش، بنرجع لسعر شراء الصنف — ولو ده كمان صفر، الشاشة بتعلّم التشغيلة
     «تكلفتها ناقصة» بدل ما تخترع رقم. */
  function costAt(book, itemId, whId) {
    var q = 0, v = 0;
    ((book && book.moves) || []).forEach(function (m) {
      if (!m || m.itemId !== itemId || m.whId !== whId) return;
      var qq = num(m.qty), cc = num(m.cost);
      if (qq > 0 && cc > 0) { q += qq; v += qq * cc; }
    });
    if (q > 1e-9) return r2(v / q);
    var it = item(book, itemId) || {};
    return r2(num(it.buy) || num(it.cost) || 0);
  }
  function addMove(book, m) {
    book.moves = book.moves || [];
    var rec = Object.assign({ id: uid('m'), date: todayStr() }, m);
    book.moves.push(rec);
    return rec;
  }
  function nextSeq(book, key, prefix) {
    book.seq = book.seq || {};
    book.seq[key] = (Number(book.seq[key]) || 0) + 1;
    return prefix + '-' + String(book.seq[key]).padStart(5, '0');
  }

  /* ---------- المنتج (المفتاح) ---------- */
  function products(book) { return read(book).products.slice(); }
  function product(book, id) {
    var ps = read(book).products;
    if (id) return ps.filter(function (x) { return x.id === id; })[0] || null;
    return ps[0] || null;
  }
  function saveProduct(book, data) {
    var p = ensure(book), d = data || {};
    var name = str(d.name);
    if (!name) return { error: 'اسم المنتج مطلوب' };
    if (!d.valveItemId) return { error: 'اختار صنف المفتاح الجاهز' };
    if (!d.rawItemId) return { error: 'اختار صنف الخامة (البولي امايد)' };
    if (d.valveItemId === d.rawItemId) return { error: 'المفتاح والخامة ماينفعوش يكونوا نفس الصنف' };
    if (!item(book, d.valveItemId)) return { error: 'صنف المفتاح مش موجود في الدفتر' };
    if (!item(book, d.rawItemId)) return { error: 'صنف الخامة مش موجود في الدفتر' };
    var grams = num(d.grams), waste = num(d.wastagePct);
    if (grams < 0) return { error: 'الجرامات ماينفعش تكون سالبة' };
    if (waste < 0) return { error: 'نسبة الهالك ماينفعش تكون سالبة' };
    if (waste >= 100) return { error: 'نسبة الهالك لازم تكون أقل من 100%' };
    var ex = d.id ? p.products.filter(function (x) { return x.id === d.id; })[0] : null;
    var rec = ex || { id: uid('plp'), name: '', valveItemId: '', rawItemId: '', grams: 0, wastagePct: 0, ownWhId: '', createdAt: new Date().toISOString() };
    rec.name = name;
    rec.valveItemId = d.valveItemId;
    rec.rawItemId = d.rawItemId;
    rec.grams = grams;
    rec.wastagePct = waste;
    rec.ownWhId = d.ownWhId && wh(book, d.ownWhId) ? d.ownWhId : (rec.ownWhId || firstStore(book));
    if (!ex) p.products.push(rec);
    rec.ok = true; return rec;
  }

  /* ---------- الأسطمبة ---------- */
  function moulds(book) { return read(book).moulds.slice(); }
  function mould(book, id) {
    return read(book).moulds.filter(function (x) { return x.id === id; })[0] || null;
  }
  function saveMould(book, data) {
    var p = ensure(book), d = data || {};
    var name = str(d.name);
    if (!name) return { error: 'اسم الأسطمبة مطلوب' };
    var cost = num(d.cost);
    if (cost < 0) return { error: 'تكلفة الأسطمبة ماينفعش تكون سالبة' };
    var ex = d.id ? p.moulds.filter(function (x) { return x.id === d.id; })[0] : null;
    var rec = ex || { id: uid('plm'), name: '', cost: 0, date: '', note: '', assetId: '', costs: [] };
    rec.name = name;
    rec.cost = cost;
    rec.date = isDate(d.date) ? d.date : (rec.date || todayStr());
    rec.note = str(d.note);
    if (!Array.isArray(rec.costs)) rec.costs = [];
    if (!ex) p.moulds.push(rec);
    rec.ok = true; return rec;
  }
  /* بند مصروف على الأسطمبة: صيانة أو تشغيل.
     المستند نفسه (مصروف حقيقي في الخزنة) بيتعمل برّه في الشاشة، والوحدة هنا بتسجّله
     على الأسطمبة. لو جاي من غير مستند (memo) بيتسجل كتنبيه إنه مش على الخزنة. */
  function addMouldCost(book, data) {
    var p = ensure(book), d = data || {};
    var m = p.moulds.filter(function (x) { return x.id === d.mouldId; })[0];
    if (!m) return { error: 'الأسطمبة مش موجودة' };
    var amount = r2(d.amount);
    if (!(amount > 0)) return { error: 'مبلغ المصروف لازم أكبر من صفر' };
    var type = d.type === 'running' ? 'running' : 'maintenance';
    var rec = { id: uid('plc'), date: isDate(d.date) ? d.date : todayStr(), type: type, amount: amount,
      note: str(d.note), docId: d.docId || '', docNo: d.docNo || '' };
    if (!Array.isArray(m.costs)) m.costs = [];
    m.costs.push(rec);
    rec.ok = true; return rec;
  }
  function mouldCosts(book, mouldId) {
    var m = mould(book, mouldId);
    if (!m) return { maintenance: 0, running: 0, total: 0, lines: [] };
    var lines = (m.costs || []).slice().sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
    var maintenance = r2(lines.filter(function (x) { return x.type === 'maintenance'; }).reduce(function (s, x) { return s + num(x.amount); }, 0));
    var running = r2(lines.filter(function (x) { return x.type !== 'maintenance'; }).reduce(function (s, x) { return s + num(x.amount); }, 0));
    return { maintenance: maintenance, running: running, total: r2(maintenance + running), lines: lines };
  }

  /* ---------- التشغيلات (تصنيع عند الغير) ---------- */
  function runs(book, productId) {
    return read(book).runs.filter(function (r) { return !r.reversed && (!productId || r.productId === productId); });
  }
  function run(book, id) { return read(book).runs.filter(function (r) { return r.id === id; })[0] || null; }

  /* الخامة بتتبعت للراجل بتحويل مخزون (شاشة التحويل)، وبتتسجل «عند الغير».
     التشغيلة بتستهلك من الرصيد اللي عند الراجل بالظبط، ومابتنقلش خامة بنفسها. */
  function addRun(book, data) {
    var p = ensure(book), d = data || {};
    var prod = p.products.filter(function (x) { return x.id === d.productId; })[0];
    if (!prod) return { error: 'اختار المنتج (المفتاح) الأول' };
    var inj = wh(book, d.injectorWhId);
    if (!inj) return { error: 'اختار الراجل اللي بيحقن (مخزن «عند الغير»)' };
    if (inj.kind !== 'other') return { error: 'المحقن لازم يكون مخزن «عند الغير» — ضيفه من شاشة المخازن' };
    var kg = num(d.kgIssued), qty = num(d.qtyProduced), wasteKg = num(d.wastageKg), runCost = num(d.runCost);
    if (!(kg > 0)) return { error: 'كيلو الخامة المسلّمة لازم يكون أكبر من صفر' };
    if (!(qty > 0)) return { error: 'عدد المفاتيح المنتجة لازم يكون أكبر من صفر' };
    if (wasteKg < 0) return { error: 'الهالك ماينفعش يكون سالب' };
    if (wasteKg >= kg) return { error: 'الهالك ' + fmt(wasteKg) + ' كجم أكبر من الخامة المسلّمة ' + fmt(kg) + ' كجم — راجع الأرقام' };
    if (runCost < 0) return { error: 'تكلفة التشغيل ماينفعش تكون سالبة' };
    var have = physicalAt(book, prod.rawItemId, inj.id);
    if (have + 1e-9 < kg) {
      return { error: 'الخامة عند ' + whName(book, inj.id) + ' أقل من كده: عندها ' + fmt(have) + ' كجم والمطلوب ' + fmt(kg) + ' — ابعت خامة الأول' };
    }
    var rawCost = costAt(book, prod.rawItemId, inj.id);
    var material = r2(kg * rawCost);
    var direct = r2(material + runCost);
    var perValve = r2(direct / qty);
    var grams = r2((kg - wasteKg) * 1000 / qty);
    var wastePct = r2(wasteKg / kg * 100);
    var date = isDate(d.date) ? d.date : todayStr();
    var no = nextSeq(book, RUN_NO, RUN_NO);
    var ownWhId = prod.ownWhId && wh(book, prod.ownWhId) ? prod.ownWhId : firstStore(book);
    var doc = {
      id: uid('d'), kind: 'plastics', no: no, date: date, status: 'posted', partnerId: d.injectorPartnerId || '',
      lines: [{ id: uid('l'), itemId: prod.valveItemId, qty: qty, price: perValve }],
      note: str(d.note),
      plastics: { productId: prod.id, mouldId: d.mouldId || '', injectorWhId: inj.id, kg: kg, wasteKg: wasteKg, runCost: runCost, rawCost: rawCost }
    };
    book.docs = book.docs || [];
    book.docs.push(doc);
    var rec = {
      id: doc.id, no: no, date: date, productId: prod.id, mouldId: d.mouldId || '', injectorWhId: inj.id,
      kg: kg, qty: qty, wasteKg: wasteKg, runCost: runCost, rawCost: rawCost,
      materialCost: material, directCost: direct, costPerValve: perValve,
      gramsPerValve: grams, wastagePct: wastePct,
      costIncomplete: !(rawCost > 0), note: str(d.note), reversed: false
    };
    p.runs.push(rec);
    addMove(book, { itemId: prod.rawItemId, whId: inj.id, qty: -kg, cost: rawCost, kind: 'production', docId: doc.id, docNo: no, src: 'plastics', date: date });
    addMove(book, { itemId: prod.valveItemId, whId: ownWhId, qty: qty, cost: perValve, kind: 'production', docId: doc.id, docNo: no, src: 'plastics', date: date });
    rec.ok = true; return rec;
  }

  /* عكس تشغيلة: حركات معاكسة، والمستند بيتعلّم معكوس. مفيش مسح لأي حركة. */
  function reverseRun(book, runId) {
    var p = ensure(book), rec = p.runs.filter(function (x) { return x.id === runId; })[0];
    if (!rec) return { error: 'التشغيلة مش موجودة' };
    if (rec.reversed) return { error: 'التشغيلة دي معكوسة بالفعل' };
    var prod = p.products.filter(function (x) { return x.id === rec.productId; })[0];
    if (!prod) return { error: 'منتج التشغيلة مش موجود' };
    var ownWhId = prod.ownWhId && wh(book, prod.ownWhId) ? prod.ownWhId : firstStore(book);
    var valvesNow = physicalAt(book, prod.valveItemId, ownWhId);
    if (valvesNow + 1e-9 < rec.qty) {
      return { error: 'مش هينفع نعكس: المفاتيح اللي في المخزن ' + fmt(valvesNow) + ' والكمية المطلوب عكسها ' + fmt(rec.qty) + ' — فيه مبيعات مسحوبة من التشغيلة' };
    }
    addMove(book, { itemId: prod.rawItemId, whId: rec.injectorWhId, qty: rec.kg, cost: rec.rawCost, kind: 'production', docId: rec.id, docNo: rec.no, src: 'plastics', date: todayStr() });
    addMove(book, { itemId: prod.valveItemId, whId: ownWhId, qty: -rec.qty, cost: rec.costPerValve, kind: 'production', docId: rec.id, docNo: rec.no, src: 'plastics', date: todayStr() });
    rec.reversed = true;
    rec.reversedAt = new Date().toISOString();
    var doc = (book.docs || []).filter(function (d) { return d && d.id === rec.id; })[0];
    if (doc) doc.reversed = true;
    rec.ok = true; return rec;
  }

  /* ---------- المتوسطات ---------- */
  function averages(book, productId) {
    var rs = runs(book, productId);
    var qty = 0, kg = 0, wasteKg = 0, direct = 0, gramsW = 0, wasteW = 0, costW = 0;
    rs.forEach(function (r) {
      qty += num(r.qty); kg += num(r.kg); wasteKg += num(r.wasteKg); direct += num(r.directCost);
      gramsW += num(r.gramsPerValve) * num(r.qty);
      wasteW += num(r.wastagePct) * num(r.kg);
      costW += num(r.costPerValve) * num(r.qty);
    });
    return {
      count: rs.length,
      qty: r2(qty), kg: r2(kg), wasteKg: r2(wasteKg), direct: r2(direct),
      grams: qty > 0 ? r2(gramsW / qty) : 0,
      wastagePct: kg > 0 ? r2(wasteW / kg) : 0,
      costPerValve: qty > 0 ? r2(costW / qty) : 0,
      /* الكابتن قال: مفيش داتا مظبوطة لسه، والمتوسط بيتظبط بعد أول ٢-٣ عمليات */
      settled: rs.length >= 2
    };
  }

  /* ---------- المبيعات (للمقارنة بمتوسط سعر البيع) ---------- */
  function lineBase(l) { return num(l && l.qty) * (num(l && l.factor) || 1); }
  function sales(book, productId) {
    var prod = product(book, productId);
    if (!prod) return { qty: 0, revenue: 0, avgPrice: 0, invoices: 0, setQty: 0, setRevenue: 0, setNames: [] };
    var valveId = prod.valveItemId, qty = 0, revenue = 0, invoices = 0, setQty = 0, setRevenue = 0, setNames = [];
    ((book && book.docs) || []).forEach(function (d) {
      if (!d || d.reversed || d.kind !== 'invoice') return;
      var hit = false;
      (d.lines || []).forEach(function (l) {
        if (!l || !l.itemId) return;
        var bq = lineBase(l);
        if (l.itemId === valveId) {
          qty += bq; revenue += bq * num(l.price); hit = true;
        } else {
          var it = item(book, l.itemId);
          var inSet = it && (it.recipe || []).some(function (x) { return x && x.itemId === valveId; });
          if (inSet) {
            setQty += bq; setRevenue += bq * num(l.price); hit = true;
            if (setNames.indexOf(it.name) < 0) setNames.push(it.name);
          }
        }
      });
      if (hit) invoices++;
    });
    return {
      qty: r2(qty), revenue: r2(revenue), avgPrice: qty > 0 ? r2(revenue / qty) : 0, invoices: invoices,
      setQty: r2(setQty), setRevenue: r2(setRevenue), setNames: setNames
    };
  }

  /* ---------- المخزون ---------- */
  function stock(book, productId) {
    var prod = product(book, productId);
    if (!prod) return { ownKg: 0, inj: [], valves: 0, valvesValue: 0, ownKgValue: 0 };
    var ownWhId = prod.ownWhId && wh(book, prod.ownWhId) ? prod.ownWhId : firstStore(book);
    var ownKg = physicalAt(book, prod.rawItemId, ownWhId);
    var ownCost = costAt(book, prod.rawItemId, ownWhId);
    var inj = otherWhs(book).map(function (w) {
      var kg = physicalAt(book, prod.rawItemId, w.id);
      return { whId: w.id, name: w.party || w.name, kg: kg, costPerKg: costAt(book, prod.rawItemId, w.id), value: r2(kg * costAt(book, prod.rawItemId, w.id)) };
    }).filter(function (x) { return Math.abs(x.kg) > 1e-9; });
    var valves = physicalAt(book, prod.valveItemId, ownWhId);
    var av = averages(book, prod.id);
    var valveCost = av.costPerValve || 0;
    return {
      ownWhId: ownWhId, ownKg: ownKg, ownCostPerKg: ownCost, ownKgValue: r2(ownKg * ownCost),
      inj: inj, valves: valves, valvesValue: r2(valves * valveCost), costPerValve: valveCost
    };
  }
  /* الخامة اللي عند الراجل بتعمل كام مفتاح تقريبًا — بالمتوسط الفعلي مش بتقدير */
  function estimateValves(book, productId, kg) {
    var av = averages(book, productId);
    var prod = product(book, productId);
    var grams = av.grams || (prod ? num(prod.grams) : 0);
    if (!(grams > 0) || !(num(kg) > 0)) return 0;
    var wastePct = av.count ? av.wastagePct : (prod ? num(prod.wastagePct) : 0);
    var net = num(kg) * 1000 * (1 - wastePct / 100);
    return Math.floor(net / grams);
  }

  /* ---------- الشركاء والتوزيع ---------- */
  function partners(book) { return read(book).partners.slice(); }
  function sharesTotal(book) {
    return r2(read(book).partners.reduce(function (s, x) { return s + num(x.share); }, 0));
  }
  function savePartners(book, list) {
    var p = ensure(book), arr = Array.isArray(list) ? list : [];
    if (!arr.length) return { error: 'اكتب اسم شريك واحد على الأقل' };
    var seen = {}, out = [];
    for (var i = 0; i < arr.length; i++) {
      var nm = str(arr[i].name), sh = num(arr[i].share);
      if (!nm) return { error: 'اسم الشريك رقم ' + (i + 1) + ' فاضي' };
      if (seen[nm]) return { error: 'الاسم «' + nm + '» مكرر — كل شريك باسم مختلف' };
      seen[nm] = 1;
      if (!(sh > 0)) return { error: 'نصيب ' + nm + ' لازم يكون أكبر من صفر' };
      if (sh > 100) return { error: 'نصيب ' + nm + ' أكبر من 100%' };
      var ex = p.partners.filter(function (x) { return x.id === arr[i].id || x.name === nm; })[0];
      out.push({ id: ex ? ex.id : uid('pls'), name: nm, share: sh });
    }
    var tot = r2(out.reduce(function (s, x) { return s + x.share; }, 0));
    if (Math.abs(tot - 100) > 0.01) return { error: 'مجموع الأنصبة لازم يكون 100% — دلوقتي ' + fmt(tot) + '%' };
    p.partners = out;
    return { ok: out };
  }
  function partner(book, id) {
    return read(book).partners.filter(function (x) { return x.id === id; })[0] || null;
  }

  /* توزيع ربح: المبلغ جاي من حساب الشركة (إيراد − تكلفة − مصروفات) في الشاشة.
     الوحدة بتقسمه بالأنصبة وتسجّل حق كل شريك. */
  function distribute(book, data) {
    var p = ensure(book), d = data || {};
    var amount = r2(d.amount);
    if (!(amount > 0)) return { error: 'مبلغ التوزيع لازم يكون أكبر من صفر' };
    if (!p.partners.length) return { error: 'حدّد الشركاء وأنصبتهم الأول' };
    var tot = sharesTotal(book);
    if (Math.abs(tot - 100) > 0.01) return { error: 'مجموع الأنصبة ' + fmt(tot) + '% — لازم 100% قبل التوزيع' };
    var date = isDate(d.date) ? d.date : todayStr();
    var no = nextSeq(book, DIST_NO, DIST_NO);
    var lines = [], left = amount;
    p.partners.forEach(function (x, i) {
      var amt = (i === p.partners.length - 1) ? r2(left) : r2(amount * num(x.share) / 100);
      left = r2(left - amt);
      lines.push({ partnerId: x.id, name: x.name, share: num(x.share), amount: amt, paid: false });
    });
    var rec = { id: uid('pld'), no: no, date: date, amount: amount, lines: lines,
      basis: str(d.basis), note: str(d.note), from: d.from || '', to: d.to || '', reversed: false };
    p.dists.push(rec);
    lines.forEach(function (l) {
      p.moves.push({ id: uid('plv'), date: date, partnerId: l.partnerId, amount: l.amount, kind: 'share', ref: no, note: str(d.note) });
    });
    rec.ok = true; return rec;
  }

  /* تحويل أرباح بين الشركاء: بيمنع التحويل أكبر من الرصيد المتاح للشريك */
  function transfer(book, data) {
    var p = ensure(book), d = data || {};
    var amount = r2(d.amount);
    if (!(amount > 0)) return { error: 'مبلغ التحويل لازم يكون أكبر من صفر' };
    if (!d.fromId || !d.toId) return { error: 'اختار الشريك اللي بيتحوّل منه واللي بيتحوّل له' };
    if (d.fromId === d.toId) return { error: 'نفس الشريك — اختار شريكين مختلفين' };
    var from = p.partners.filter(function (x) { return x.id === d.fromId; })[0];
    var to = p.partners.filter(function (x) { return x.id === d.toId; })[0];
    if (!from || !to) return { error: 'الشريك مش موجود' };
    var bal = balances(book).partners.filter(function (x) { return x.id === d.fromId; })[0];
    var avail = bal ? bal.available : 0;
    if (amount > avail + 0.005) {
      return { error: 'المتاح لـ' + from.name + ' ' + fmt(avail) + ' ج.م بس — مش هينفع نحوّل ' + fmt(amount) };
    }
    var date = isDate(d.date) ? d.date : todayStr();
    var rec = { id: uid('plt'), date: date, fromId: d.fromId, toId: d.toId, amount: amount, note: str(d.note) };
    p.transfers.push(rec);
    p.moves.push({ id: uid('plv'), date: date, partnerId: d.fromId, amount: -amount, kind: 'transfer_out', ref: to.name, note: str(d.note) });
    p.moves.push({ id: uid('plv'), date: date, partnerId: d.toId, amount: amount, kind: 'transfer_in', ref: from.name, note: str(d.note) });
    rec.ok = true; return rec;
  }

  function markPaid(book, distId, partnerId, paid) {
    var p = ensure(book);
    var dist = p.dists.filter(function (x) { return x.id === distId; })[0];
    if (!dist) return { error: 'التوزيع مش موجود' };
    var line = (dist.lines || []).filter(function (x) { return x.partnerId === partnerId; })[0];
    if (!line) return { error: 'الشريك مش في التوزيع ده' };
    line.paid = !!paid;
    if (paid) line.paidAt = todayStr(); else delete line.paidAt;
    line.ok = true; return line;
  }

  function balances(book) {
    var p = read(book);
    var out = (p.partners || []).map(function (x) {
      var share = 0, tin = 0, tout = 0, paid = 0;
      (p.dists || []).forEach(function (d) {
        if (d.reversed) return;
        (d.lines || []).forEach(function (l) {
          if (l.partnerId !== x.id) return;
          share += num(l.amount);
          if (l.paid) paid += num(l.amount);
        });
      });
      (p.moves || []).forEach(function (m) {
        if (m.partnerId !== x.id) return;
        if (m.kind === 'transfer_in') tin += num(m.amount);
        else if (m.kind === 'transfer_out') tout += num(m.amount);
      });
      return { id: x.id, name: x.name, share: num(x.share),
        shares: r2(share), transferIn: r2(tin), transferOut: r2(Math.abs(tout)), paid: r2(paid),
        available: r2(share + tin + tout - paid) };
    });
    var tot = r2(out.reduce(function (s, x) { return s + x.available; }, 0));
    return { partners: out, total: tot };
  }

  /* ---------- شيتات الإكسل ---------- */
  function sheets(book) {
    var H = function (a) { return a.map(function (t) { return { v: t, t: 'h' }; }); };
    var X = function (v) { return { v: v == null ? '' : String(v), t: 's' }; };
    var N = function (n) { return { v: num(n), t: 'n' }; };
    var B = function (n) { return { v: num(n), t: 'nb' }; };
    var D = function (d) { return { v: d || '', t: 'd' }; };
    var prod = product(book);
    var S = [];
    var sum = [[{ v: 'البلاستيك — ' + (prod ? prod.name : 'لسه مفيش منتج'), t: 'ttl' }],
      [{ v: 'من ' + ((book.meta && book.meta.startDate) || '') + ' لحد النهارده', t: 'tb' }], []];
    if (!prod) {
      sum.push([{ v: 'الوحدة لسه مش متظبطة: مفيش منتج ولا مخزن محقن.', t: 'tb' }]);
      S.push({ name: 'البلاستيك', widths: [30, 16, 16, 16, 16], rows: sum, freeze: 0, filter: null });
      return S;
    }
    var st = stock(book, prod.id), av = averages(book, prod.id), sl = sales(book, prod.id);
    sum.push([{ v: 'المخزون', t: 'tb' }]);
    sum.push(H(['البند', 'الكمية', 'الوحدة', 'القيمة']));
    sum.push([X('خامة عندي'), N(st.ownKg), X('كجم'), B(st.ownKgValue)]);
    st.inj.forEach(function (w) { sum.push([X('خامة عند ' + w.name), N(w.kg), X('كجم'), B(w.value)]); });
    sum.push([X('مفتاح جاهز في مخزني'), N(st.valves), X('قطعة'), B(st.valvesValue)]);
    sum.push([]);
    sum.push([{ v: 'المتوسطات', t: 'tb' }]);
    sum.push(H(['البند', 'القيمة', 'الوحدة', 'من كام تشغيلة']));
    sum.push([X('جرام في المفتاح'), N(av.grams), X('جرام'), N(av.count)]);
    sum.push([X('نسبة الهالك'), N(av.wastagePct), X('%'), N(av.count)]);
    sum.push([X('تكلفة المفتاح المباشرة'), N(av.costPerValve), X('ج.م'), N(av.count)]);
    sum.push([X('متوسط سعر البيع'), N(sl.avgPrice), X('ج.م'), N(sl.invoices)]);
    sum.push([X('الفرق في المفتاح'), N(r2(sl.avgPrice - av.costPerValve)), X('ج.م'), '']);
    sum.push([]);
    var mo = (read(book).moulds || []).map(function (m) {
      var c = mouldCosts(book, m.id);
      return { m: m, c: c };
    });
    if (mo.length) {
      sum.push([{ v: 'الأسطمبة', t: 'tb' }]);
      sum.push(H(['الأسطمبة', 'تكلفتها', 'صيانة', 'تشغيل', 'إجمالي المصاريف']));
      mo.forEach(function (x) { sum.push([X(x.m.name), B(x.m.cost), B(x.c.maintenance), B(x.c.running), B(x.c.total)]); });
      sum.push([]);
    }
    var bl = balances(book);
    if (bl.partners.length) {
      sum.push([{ v: 'الشركاء', t: 'tb' }]);
      sum.push(H(['الشريك', 'النصيب %', 'حقّه من التوزيع', 'تحويل داخل', 'تحويل خارج', 'اتصرف', 'المتاح']));
      bl.partners.forEach(function (x) { sum.push([X(x.name), N(x.share), B(x.shares), B(x.transferIn), B(x.transferOut), B(x.paid), B(x.available)]); });
      sum.push([{ v: 'الإجمالي', t: 'hn' }, '', '', '', '', '', B(bl.total)]);
    }
    S.push({ name: 'البلاستيك', widths: [30, 16, 16, 16, 16, 14, 14], rows: sum, freeze: 0, filter: null });

    var rr = [[{ v: 'تشغيلات البلاستيك', t: 'ttl' }], []];
    rr.push(H(['الرقم', 'التاريخ', 'المنتج', 'عند مين', 'خامة (كجم)', 'هالك (كجم)', 'هالك %', 'مفاتيح', 'جرام/مفتاح', 'تكلفة تشغيل', 'تكلفة المفتاح', 'إجمالي التكلفة']));
    var list = read(book).runs.slice().reverse();
    list.forEach(function (r) {
      rr.push([X(r.no), D(r.date), X(itemName(book, prod.valveItemId)), X(whName(book, r.injectorWhId)),
        N(r.kg), N(r.wasteKg), N(r.wastagePct), N(r.qty), N(r.gramsPerValve), B(r.runCost), B(r.costPerValve), B(r.directCost)]);
    });
    S.push({ name: 'تشغيلات البلاستيك', widths: [13, 12, 22, 18, 12, 12, 10, 10, 12, 14, 14, 16], rows: rr, freeze: 1, filter: null });
    return S;
  }

  return {
    V: V, empty: empty, ensure: ensure, read: read,
    fmt: fmt, r2: r2, isDate: isDate,
    products: products, product: product, saveProduct: saveProduct,
    moulds: moulds, mould: mould, saveMould: saveMould, addMouldCost: addMouldCost, mouldCosts: mouldCosts,
    runs: runs, run: run, addRun: addRun, reverseRun: reverseRun,
    averages: averages, sales: sales, stock: stock, estimateValves: estimateValves,
    physicalAt: physicalAt, costAt: costAt, otherWhs: otherWhs, firstStore: firstStore,
    partners: partners, partner: partner, savePartners: savePartners, sharesTotal: sharesTotal,
    distribute: distribute, transfer: transfer, markPaid: markPaid, balances: balances,
    sheets: sheets
  };
})();
if (typeof module !== 'undefined') module.exports = GM_PLASTICS;
