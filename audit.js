/* المدقق الداخلي: بيفحص ثوابت الدفتر ويطلع أي فرق بالرقم والمسؤول عنه.
   مفيش أي تعديل على البيانات — فحص للقراءة بس. */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory(require('./logic.js'));
  else root.GM_AUDIT = factory(root.GM);
})(typeof window !== 'undefined' ? window : globalThis, function (GM) {
  var EPS = 1e-6;

  function near(a, b, eps) { return Math.abs((Number(a) || 0) - (Number(b) || 0)) <= (eps || 0.005); }

  function docSign(d) {
    /* إشارة تأثير المستند على رصيد الطرف: موجب = الطرف مدين لنا */
    if (d.reversed) return 0;
    switch (d.kind) {
      case 'invoice': return 1;
      case 'receipt': return -1;
      case 'grn': return -1;
      case 'payment': return 1;
      case 'opening': return d.partnerKind === 'supplier' ? -1 : 1;
      /* المرتجع: الصادر للمورد بيزوّد اللي علينا (+)، والوارد من العميل بيقلّل اللي عليه (−) */
      case 'ret': return d.dir === 'out' ? 1 : -1;
      default: return 0;
    }
  }

  function run(db) {
    var checks = [];
    function add(id, title, ok, detail, bad) {
      checks.push({ id: id, title: title, ok: !!ok, detail: detail || '', bad: bad || [] });
    }

    /* 1) حركات المخزون = سطور المستند (لكل مستند) */
    (function () {
      var bad = [];
      (db.docs || []).forEach(function (d) {
        var mv = (db.moves || []).filter(function (m) { return m.docId === d.id; });
        var STOCKY = { grn: 1, delivery: 1, damage: 1, opening: 1, production: 1, ret: 1, stocktake: 1 };
        /* أمر التشغيل مالوش سطور — كميته على المستند نفسه (itemId + qty) */
        var hasStock = (d.lines || []).some(function (l) { return l.itemId; }) || (d.kind === 'production' && d.itemId && Number(d.qty) > 0);
        /* أمر التشغيل المفتوح مالوش حركة مخزون — الحركة بتتسجل وقت الإنهاء بس */
        var openPR = d.kind === 'production' && d.status !== 'done';
        /* جرد بكل بنوده مطابقة (فرق صفر) مالوش حركة بطبيعته — مش مستند ناقص */
        var zeroDiffST = d.kind === 'stocktake' && (d.lines || []).length && (d.lines || []).every(function (l) { return Number(l.diff || 0) === 0; });
        if (!mv.length) {
          if (!d.reversed && !openPR && !zeroDiffST && STOCKY[d.kind] && hasStock)
            bad.push({ doc: d.no, item: '—', moves: 0, lines: 'مفروض يتحرك', note: 'مستند مفيهوش أي حركة مخزون' });
          return;
        }
        /* التحويل بين المخازن حركتين متعاكستين في نفس المستند — مش داخل الفحص ده */
        if (d.kind === 'transfer' || d.kind === 'cxout' || d.kind === 'cxin') return;
        /* مستندات بتخرج بضاعة: التسليم والتالف دايمًا، والمرتجع لو صادر للمورد.
           المرتجع الوارد من العميل بضاعة بتدخل، فإشارته موجبة. */
        var OUT = { delivery: 1, damage: 1 };
        var outgoing = (d.kind === 'ret') ? (d.dir === 'out') : !!OUT[d.kind];
        var sign = outgoing ? -1 : 1;
        var per = {};
        mv.forEach(function (m) { per[m.itemId] = (per[m.itemId] || 0) + (Number(m.qty) || 0); });
        var exp = {};
        (d.lines || []).forEach(function (l) {
          if (!l.itemId) return;
          /* سطر الجرد مالوش كمية: بيتسجل فيه المعدود والفرق، والحركة هي الفرق نفسه */
          if (d.kind === 'stocktake') {
            exp[l.itemId] = (exp[l.itemId] || 0) + (Number(l.diff) || 0);
            return;
          }
          var f = GM.lineFactor ? GM.lineFactor(db, l) : 1;
          var q = (Number(l.qty) || 0) * (Number(f) || 1);
          exp[l.itemId] = (exp[l.itemId] || 0) + q;
        });
        if (!(d.lines || []).length && d.kind === 'production' && d.itemId) exp[d.itemId] = Number(d.qty) || 0;
        Object.keys(per).forEach(function (itemId) {
          var want = (exp[itemId] || 0) * sign;
          if (d.reversed) want = 0;
          if (!near(per[itemId], want, 1e-4)) {
            var it = (db.items || []).filter(function (x) { return x.id === itemId; })[0] || {};
            bad.push({ doc: d.no, item: it.name || itemId, moves: per[itemId], lines: want });
          }
        });
      });
      add('moves', 'حركات المخزون = سطور المستند', bad.length === 0,
        bad.length ? (bad.length + ' مستند فيهم فرق') : 'كل المستندات متطابقة', bad);
    })();

    /* 2) قيمة المخزون = مجموع اللوطات، ومفيش لوط سالب ولا لوط بكمية صفر */
    (function () {
      var bad = [], total = 0;
      (db.items || []).forEach(function (it) {
        var lots = GM.lots(db, it.id);
        var lq = 0, lv = 0;
        lots.forEach(function (l) {
          lq += l.qty; lv += l.qty * l.cost;
          if (l.qty < -EPS) bad.push({ item: it.name, lot: l.qty + '@' + l.cost, note: 'لوط سالب' });
        });
        var phys = GM.physical(db, it.id);
        if (!near(lq, phys, 1e-4)) bad.push({ item: it.name, lots: lq, physical: phys, note: 'كمية اللوطات مختلفة عن الرصيد' });
        total += lv;
      });
      var sv = GM.stockValue(db);
      if (!near(total, sv, 0.02)) bad.push({ note: 'قيمة المخزون مش مطابقة لمجموع اللوطات', lotsValue: total, screen: sv });
      add('stock', 'قيمة المخزون = مجموع اللوطات', bad.length === 0,
        bad.length ? (bad.length + ' ملاحظة') : ('القيمة ' + GM.fmt(sv) + ' ومجموع اللوطات ' + GM.fmt(total)), bad);
    })();

    /* 3) رصيد كل طرف = مجموع مستنداته */
    (function () {
      var bad = [];
      (db.partners || []).forEach(function (p) {
        var calc = 0;
        (db.docs || []).forEach(function (d) {
          if (d.partnerId !== p.id) return;
          var s = docSign(d);
          if (!s) return;
          calc += s * GM.docTotal(d);
        });
        var shown = GM.partnerBalance(db, p.id);
        if (!near(calc, shown, 0.02)) bad.push({ partner: p.name, docs: calc, screen: shown });
      });
      add('partners', 'رصيد كل طرف = مجموع مستنداته', bad.length === 0,
        bad.length ? (bad.length + ' طرف فيهم فرق') : 'كل الأطراف متطابقة', bad);
    })();

    /* 4) رصيد كل خزنة = افتتاحي + كل الدفعات عليها */
    (function () {
      var bad = [];
      (db.accounts || []).forEach(function (a) {
        var calc = Number(a.opening) || 0;
        (db.docs || []).forEach(function (d) {
          if (d.reversed) return;
          (d.pay || []).forEach(function (p) { if (p.accountId === a.id) calc += Number(p.amount) || 0; });
        });
        var shown = GM.accountBalance(db, a.id);
        if (!near(calc, shown, 0.02)) bad.push({ account: a.name, docs: calc, screen: shown });
      });
      add('accounts', 'رصيد الخزائن = مجموع الدفعات', bad.length === 0,
        bad.length ? (bad.length + ' حساب فيهم فرق') : 'كل الحسابات متطابقة', bad);
    })();

    /* 5) الربح = الإيراد − تكلفة البيع − المصاريف (من المستندات مباشرة) */
    (function () {
      /* نفس قواعد شاشة الأرباح بالحرف (profitFor): نفس أنواع المستندات، ونفس حل التكلفة.
         تكلفة السطر مش لازم تكون مكتوبة على الفاتورة — ممكن تكون على سطر أمر البيع أو متوسط التكلفة. */
      var rev = 0, cogs = 0, exp = 0;
      (db.docs || []).forEach(function (d) {
        if (d.reversed) return;
        if (d.kind === 'expense') { exp += GM.docTotal(d); return; }
        /* مرتجع العميل: بيقلّل الإيراد والتكلفة بالتكلفة اللي رجعت بيها */
        if (d.kind === 'ret' && d.dir === 'in') {
          (d.lines || []).forEach(function (l) {
            var q = Number(l.qty) || 0;
            rev -= q * (Number(l.price) || 0);
            cogs -= q * (Number(l.retCost != null ? l.retCost : GM.avgCost(db, l.itemId)) || 0);
          });
          return;
        }
        if (d.kind === 'income') { rev += GM.docTotal(d); return; }
        if (d.kind !== 'invoice') return;
        (d.lines || []).forEach(function (l) {
          var q = Number(l.qty) || 0;
          rev += q * (Number(l.price) || 0);
          cogs += q * (Number(GM.lineCost ? GM.lineCost(db, d, l) : l.cost) || 0);
        });
        /* خصم الفاتورة (extra سالب) جزء من الإيراد — نفس اللي profitFor بيعمله بالحرف */
        rev += Number(d.extra) || 0;
      });
      var net = rev - cogs - exp;
      var bad = [];
      var pf = GM.profitFor ? GM.profitFor(db) : { profit: net, revenue: rev, cogs: cogs, expenses: exp };
      if (!near(rev, pf.revenue, 0.05)) bad.push({ field: 'الإيراد', docs: rev, screen: pf.revenue });
      if (!near(cogs, pf.cogs, 0.05)) bad.push({ field: 'التكلفة', docs: cogs, screen: pf.cogs });
      if (!near(exp, pf.expenses || 0, 0.05)) bad.push({ field: 'المصاريف', docs: exp, screen: pf.expenses || 0 });
      if (!near(net, pf.profit, 0.05)) bad.push({ field: 'الربح', docs: net, screen: pf.profit });
      add('profit', 'الربح = الإيراد − التكلفة − المصاريف', bad.length === 0,
        'إيراد ' + GM.fmt(rev) + ' − تكلفة ' + GM.fmt(cogs) + ' − مصاريف ' + GM.fmt(exp) + ' = ' + GM.fmt(net), bad);
    })();

    /* 6) سلامة الروابط: أرقام مكررة، سطور/حركات معلّقة، مستندات معكوسة لسه مؤثرة */
    (function () {
      var bad = [], seen = {};
      (db.docs || []).forEach(function (d) {
        if (seen[d.no]) bad.push({ doc: d.no, note: 'رقم مستند مكرر' });
        seen[d.no] = 1;
        (d.lines || []).forEach(function (l) {
          if (l.itemId && !(db.items || []).some(function (i) { return i.id === l.itemId; })) bad.push({ doc: d.no, note: 'سطر على صنف مش موجود', itemId: l.itemId });
        });
        if (d.partnerId && !(db.partners || []).some(function (p) { return p.id === d.partnerId; })) bad.push({ doc: d.no, note: 'طرف مش موجود', partnerId: d.partnerId });
      });
      (db.moves || []).forEach(function (m) {
        if (!(db.items || []).some(function (i) { return i.id === m.itemId; })) bad.push({ move: m.id, note: 'حركة على صنف مش موجود', itemId: m.itemId });
        if (m.docId && !(db.docs || []).some(function (d) { return d.id === m.docId; })) bad.push({ move: m.id, note: 'حركة على مستند مش موجود', docId: m.docId });
      });
      add('links', 'سلامة الروابط والأرقام', bad.length === 0,
        bad.length ? (bad.length + ' ملاحظة') : 'مفيش تكرار ولا روابط مقطوعة', bad);
    })();

    /* 6) الفاتورة النقدية لازم يكون معاها مستند تلقائي غير معكوس بنفس sourceId.
       ده اللي بيكشف تحصيل اتولد ناقص أو اتشال أو اتعكس — كان بيعدي من غير ما حد يشوفه */
    (function () {
      var bad = [];
      (db.docs || []).forEach(function (d) {
        if (d.reversed) return;
        if (d.kind !== 'invoice' && d.kind !== 'grn') return;
        if (String(d.payMode || '') !== 'cash') return;
        if (!(Number(GM.docTotal ? GM.docTotal(d) : 0) > 0)) return;
        var auto = (db.docs || []).filter(function (x) {
          return x.sourceId === d.id && x.auto && !x.reversed;
        });
        if (!auto.length) {
          var anyRev = (db.docs || []).filter(function (x) { return x.sourceId === d.id && x.auto; });
          var why = anyRev.length ? 'التحصيل/الدفعة التلقائية اتعكست'
            : (d.settleError ? ('التحصيل التلقائي مرفوض: ' + d.settleError) : 'مفيش تحصيل/دفعة تلقائية للفاتورة النقدية');
          bad.push({ doc: d.no, note: why, kind: d.kind });
        }
      });
      add('cashauto', 'كل فاتورة نقدية معاها مستند تلقائي غير معكوس', bad.length === 0,
        bad.length ? (bad.length + ' مستند ناقصه التحصيل التلقائي (السبب مكتوب في الملاحظات)') : 'كل المستندات النقدية ليها تحصيل/دفعة تلقائية', bad);
    })();

    var failed = checks.filter(function (c) { return !c.ok; }).length;
    return { ranAt: new Date().toISOString(), checks: checks, failed: failed, total: checks.length };
  }

  return { run: run };
});
