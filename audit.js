/* المدقق الداخلي: بيفحص ثوابت الدفتر ويطلع أي فرق بالرقم والمسؤول عنه.
   مفيش أي تعديل على البيانات — فحص للقراءة بس. */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory(require('./logic.js'));
  else root.GM_AUDIT = factory(root.GM);
})(typeof window !== 'undefined' ? window : globalThis, function (GM) {
  var EPS = 1e-6;

  function near(a, b, eps) { return Math.abs((Number(a) || 0) - (Number(b) || 0)) <= (eps || 0.005); }

  /* خامة تشغيلة البلاستيك: بتخرج من مخزن «عند الغير» ومالهاش سطر في المستند
     (سطر المستند هو المفتاح المنتج). بترجّع صنف الخامة من سجل منتجات البلاستيك. */
  function plasticsRawItem(db, productId) {
    var ps = (db && db.plastics && db.plastics.products) || [];
    for (var i = 0; i < ps.length; i++) if (ps[i].id === productId) return ps[i].rawItemId || '';
    return '';
  }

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

  function run(db, opts) {
    var checks = [];
    var O = opts || {};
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
          /* الطقم بيتفكّ لقطعه عند التسليم والتالف والمرتجع: سطر المستند هو الطقم،
             والحركات على المكوّنات — فبنفكّ السطر بنفس قاعدة البرنامج قبل المقارنة.
             من غير كده المقارنة عمرها ما تتطابق وكل تسليم فيه طقم بيطلع «فيه فرق». */
          var li = (db.items || []).filter(function (x) { return x.id === l.itemId; })[0];
          if (li && GM.isSet && GM.isSet(li) && GM.expandQty) {
            GM.expandQty(db, l.itemId, q).forEach(function (p) { exp[p.itemId] = (exp[p.itemId] || 0) + p.qty; });
            return;
          }
          exp[l.itemId] = (exp[l.itemId] || 0) + q;
        });
        if (!(d.lines || []).length && d.kind === 'production' && d.itemId) exp[d.itemId] = Number(d.qty) || 0;
        /* أمر تشغيل: خاماته بتتصرف بحركة مخزون ومالهاش سطر (سطر/كمية المستند للمنتج الناتج)،
           فبنحسبها من الخامات المسجلة على الأمر نفسه — والفرق الحقيقي بيظهر زي أي مستند. */
        if (d.kind === 'production' && (d.mats || []).length) {
          d.mats.forEach(function (m) {
            var q = Number(m && m.qty) || 0;
            if (m && m.itemId && q > 0) exp[m.itemId] = (exp[m.itemId] || 0) - q;
          });
        }
        /* تشغيلة بلاستيك: الخامة المسلّمة للراجل بتخرج بحركة مخزون من غير سطر مستند،
           فبنحسبها من الكيلو المسجّل في التشغيلة نفسها. لو الحركة اتغيّرت عن الكيلو،
           الفرق بيظهر عادي زي أي مستند تاني. */
        if (d.kind === 'plastics' && d.plastics) {
          var rawId = plasticsRawItem(db, d.plastics.productId);
          var kgOut = Number(d.plastics.kg) || 0;
          if (rawId && kgOut > 0) exp[rawId] = (exp[rawId] || 0) - kgOut;
        }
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

    /* 8) شغل الموظفين: أي مستند/حركة لسه في مفتاح نسخة «من غير أسعار» بره دفتر الشركة.
       (الأرقام بتيجي من app.js اللي بيقدر يقرا localStorage — المدقق نفسه مابيلمسش تخزين.) */
    (function () {
      if (!O.np) return;
      var bad = (O.np || []).filter(function (x) { return x && (Number(x.docs) || 0) + (Number(x.moves) || 0) > 0; })
        .map(function (x) {
          return { note: (x.who || 'موظف') + ': ' + (Number(x.docs) || 0) + ' مستند و' + (Number(x.moves) || 0) + ' حركة بره دفتر الشركة — محتاجين ترحيل' };
        });
      add('npbooks', 'شغل كل الموظفين داخل دفتر الشركة', bad.length === 0,
        bad.length ? (bad.length + ' نسخة موظف لسه بره الدفتر') : 'مفيش نسخ موظفين بره الدفتر', bad);
    })();

    /* 9) مستند/حركة دخلت الدفتر بسعر صفر وصنفها له تكلفة معروفة — عيب صامت بيلخبط
       قيمة المخزون ومتوسط التكلفة والأرباح. بيفضل أحمر لحد ما يتظبط. */
    (function () {
      var bad = [];
      var costOf = function (itemId) {
        var num = 0, den = 0;
        (db.moves || []).forEach(function (m) {
          if (!m || m.itemId !== itemId) return;
          var q = Number(m.qty) || 0, c = Number(m.cost) || 0;
          if (q > 0 && c > 0) { num += q * c; den += q; }
        });
        if (den > 1e-9) return num / den;
        var it = (db.items || []).filter(function (x) { return x && x.id === itemId; })[0] || {};
        return Number(it.buy || it.cost || it.price) || 0;
      };
      var nameOf = function (itemId) { var it = (db.items || []).filter(function (x) { return x && x.id === itemId; })[0]; return (it && it.name) || itemId; };
      (db.moves || []).forEach(function (m) {
        if (!m || Number(m.cost) > 0 || !(Number(m.qty) || 0)) return;
        var kc = costOf(m.itemId);
        bad.push({ doc: m.docNo || '', item: nameOf(m.itemId), note: kc > 0 ? ('حركة مخزون بتكلفة صفر — الصنف تكلفته ' + kc) : 'حركة مخزون بتكلفة صفر ومفيش تكلفة معروفة للصنف' });
      });
      var PRICED = { invoice: 1, purchase: 1, grn: 1, ret: 1 };
      (db.docs || []).forEach(function (d) {
        if (!d || d.reversed || !PRICED[d.kind]) return;
        (d.lines || []).forEach(function (l) {
          if (!l || Number(l.price) > 0 || !l.itemId) return;
          var it = (db.items || []).filter(function (x) { return x && x.id === l.itemId; })[0] || {};
          var pr = Number(it.buy || it.cost || it.price) || 0;
          bad.push({ doc: d.no || '', item: nameOf(l.itemId), note: pr > 0 ? ('سطر بسعر صفر — الصنف سعره ' + pr) : 'سطر بسعر صفر ومفيش سعر معروف للصنف' });
        });
      });
      add('zeroprice', 'مفيش مستند مرحّل بسعر صفر', bad.length === 0,
        bad.length ? (bad.length + ' سطر دخل الدفتر بسعر صفر — بيخلي قيمة المخزون والأرباح غلط') : 'كل السطور والحركات ليها سعر', bad.slice(0, 20));
    })();

    /* 9) مستند بيع بسعر صفر: بيتحصّل من العميل، فممنوع يتسعّر تلقائيًا.
       البند بيفضل أحمر لحد ما المالك يكتب السعر الحقيقي. */
    (function () {
      var zs = (GM.zeroSaleLines ? GM.zeroSaleLines(db) : []);
      var bad = zs.map(function (x) {
        return { doc: x.no || '', note: 'سطر «' + x.item + '» بكمية ' + GM.fmt(x.qty) + ' سعره صفر — محتاج تصحيح من المالك' };
      });
      add('saleprice', 'مفيش مستند بيع بسعر صفر', bad.length === 0,
        bad.length ? (bad.length + ' سطر في مستندات بيع سعره صفر — الرقم ده بيتحصّل من العميل ومحدش يقدر يخترعه') : 'كل سطور البيع مسعّرة', bad.slice(0, 20));
    })();

    /* 10) أسعار كتبها البرنامج تلقائيًا: بند أحمر لحد ما المالك يأكدها بنفسه */
    (function () {
      var est = (GM.estPrices ? GM.estPrices(db) : []);
      var ack = Number((db.meta || {}).priceAckCount) || 0;
      var openN = Math.max(0, est.length - ack);
      var bad = est.slice(ack).slice(0, 20).map(function (x) {
        return { doc: x.no || '', note: x.kind + ' ' + GM.fmt(x.amt) + ' — كتبها البرنامج ومحتاجة تأكيدك' };
      });
      add('priceest', 'الأسعار المُقدّرة اتأكدت من المالك', openN === 0,
        openN ? (openN + ' سعر/تكلفة كتبها البرنامج تلقائيًا ولحد دلوقتي المالك ماأكدهاش') : (est.length ? 'كل الأسعار المُقدّرة اتأكدت' : 'مفيش أسعار مُقدّرة'), bad);
    })();

    /* 11) شرائح التسليم في أوامر البيع لازم تطابق المسلَّم والمفوتر.
       عكس فاتورة من غير ما يرجّع الشرائح بيسيب السطر «مسلَّم مش مفوتر» والشرائح مستهلكة،
       فأي إعادة إصدار بتطلع بتكلفة صفر وربح وهمي — من غير ما أي ثابت تاني يمسكها. */
    (function () {
      var bad = [];
      var nm = function (id) {
        var it = (db.items || []).filter(function (x) { return x && x.id === id; })[0];
        return (it && it.name) || id || '—';
      };
      (db.docs || []).forEach(function (d) {
        if (!d || d.kind !== 'sale' || d.reversed) return;
        (d.lines || []).forEach(function (l) {
          var dv = l.delivs || [];
          if (!dv.length) return;
          var rest = 0, inv = 0;
          dv.forEach(function (x) { rest += Number(x.qty) || 0; inv += Number(x.invoiced) || 0; });
          var delivered = Number(l.delivered) || 0, invoiced = Number(l.invoiced) || 0;
          if (Math.abs(rest + inv - delivered) > EPS || Math.abs(inv - invoiced) > EPS) {
            bad.push({ doc: d.no || '', item: nm(l.itemId),
              note: 'شرائح التسليم ' + GM.fmt(rest + inv) + ' (منها مفوتر ' + GM.fmt(inv) + ') — والسطر مسلَّم ' + GM.fmt(delivered) + ' ومفوتر ' + GM.fmt(invoiced) + ' — العكس مارجّعش الشرائح' });
          }
        });
      });
      add('invslices', 'شرائح التسليم متطابقة مع المسلَّم والمفوتر في أوامر البيع', bad.length === 0,
        bad.length ? (bad.length + ' بند شرائحه مش متطابقة — إعادة إصدار الفاتورة هتطلع بتكلفة غلط') : 'شرائح التسليم متطابقة', bad.slice(0, 20));
    })();

    /* 14) أمر تشغيل اتقفل من غير خامات: المنتج دخل المخزن من غير ما خامة تتصرف من المخزن.
       ده اللي كان بيخلي تكلفة الأسورة صفر أو رقم مكتوب بالإيد. */
    (function () {
      var bad = [];
      var nm = function (id) {
        var it = (db.items || []).filter(function (x) { return x && x.id === id; })[0];
        return (it && it.name) || id || '—';
      };
      (db.docs || []).forEach(function (d) {
        if (!d || d.kind !== 'production' || d.reversed) return;
        if (d.status !== 'done') return;
        var mats = (d.mats || []).filter(function (m) { return m && m.itemId && Number(m.qty) > 0; });
        if (mats.length) return;
        var typed = Number(d.materials) || 0;
        bad.push({ doc: d.no || '', item: nm(d.itemId),
          note: 'اتقفل من غير خامة واحدة — ' + (typed > 0 ? 'تكلفة المواد ' + GM.fmt(typed) + ' ج.م مكتوبة بالإيد ومش من المخزن' : 'تكلفة المواد صفر') + ' — اعكسه واعمله بخاماته' });
      });
      add('prmats', 'كل أمر تشغيل اتقفل بيسجل الخامات اللي استهلكها من المخزن', bad.length === 0,
        bad.length ? (bad.length + ' أمر تشغيل اتقفل من غير خامات — المنتج دخل المخزن من غير ما خامة تتصرف') : 'كل أوامر التشغيل المقفولة مسجّلة خاماتها', bad.slice(0, 20));
    })();

    var failed = checks.filter(function (c) { return !c.ok; }).length;
    return { ranAt: new Date().toISOString(), checks: checks, failed: failed, total: checks.length };
  }

  return { run: run };
});
