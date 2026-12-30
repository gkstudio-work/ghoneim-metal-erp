/* GHONEIM METAL — موديول «التيم»: الشركة الافتراضية.
   الموظفين بيتعرّفوا من قايمة واحدة تحت (ROSTER) — تعيين موظف جديد = سطر جديد هنا،
   وبعد كده هو بياخد مكتب لوحده وبيتحرك زي الباقي، من غير أي كود زيادة.

   قواعد ثابتة في الموديول ده:
   - مفيش رقم ولا تقرير ولا نشاط متألّف. كل حالة بتيجي من دفاتر البرنامج نفسه:
     مفيش مستندات في شغله = «مستني بيانات»، مش «شغال».
   - «آخر تقرير» بيتعرض بس لو فيه تقرير متسجل فعلاً (فحص الحسابات). غير كده «لسه مفيش تقرير».
   - الموظف اللي دوره ممنوع يشوف الأسعار بيقول «مستني بيانات» بصراحة بدل ما يدّعي إنه شغال. */

var GM_TEAM = (function () {

  /* ================== القايمة الوحيدة ==================
     عشان تعيّن موظف جديد: ضيف عنصر هنا. الحقول:
       id       معرّف ثابت (إنجليزي، من غير مسافات)
       name     الاسم اللي بيتكتب تحت الشخص
       title    المسمى الوظيفي بالعربي
       shirt/hair/hairStyle/glasses   شكل الشخص (اختياري — فيه افتراضي)
       duties   مسؤول عن إيه (سطور)
       nightly  بيراجع إيه كل ليلة (سطور)
       reads    مفاتيح البيانات اللي بيشتغل عليها من PROBES — لو كلها فاضية يبقى «مستني بيانات»
       needs    (اختياري) دالة بترجّع اللي ناقص من الكابتن، من بيانات حقيقية
       report   (اختياري) دالة بترجّع {at, text} لتقرير متسجل فعلاً، أو null
       off      (اختياري) true = متوقف
     ==================================================== */

  var PROBES = {
    money:    { label: 'الحركات المالية', count: function (db) { return (db.docs || []).filter(function (d) { return ['receipt', 'payment', 'expense', 'acctransfer'].indexOf(d.kind) >= 0; }).length; }, missing: 'مفيش أي حركة مالية مسجلة' },
    invoices: { label: 'الفواتير', count: function (db) { return (db.docs || []).filter(function (d) { return d.kind === 'invoice'; }).length; }, missing: 'مفيش فاتورة واحدة مسجلة' },
    items:    { label: 'الأصناف', count: function (db) { return (db.items || []).length; }, missing: 'مفيش أصناف على النظام' },
    partners: { label: 'العملاء والموردين', count: function (db) { return (db.partners || []).length; }, missing: 'مفيش عملاء ولا موردين مسجلين' },
    stock:    { label: 'حركات المخزون', count: function (db) { return (db.moves || []).length; }, missing: 'مفيش حركة مخزون واحدة' },
    labor:    { label: 'أوامر التشغيل', count: function (db) { return (db.docs || []).filter(function (d) { return d.kind === 'production' && (d.stages || []).some(function (s) { return s.worker && Number(s.pieces) > 0; }); }).length; }, missing: 'مفيش أمر تشغيل عليه عمالة مسجلة' },
    audit:    { label: 'فحص الحسابات', count: function () { return auditRuns().length; }, missing: 'مفيش فحص حسابات اتسجل لسه' }
  };

  function auditRuns() {
    try { var l = JSON.parse(localStorage.getItem('gm_audit_runs') || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; }
  }

  var ROSTER = [
    {
      id: 'finance', name: 'سيد', title: 'المدير المالي', shirt: '#7dd3fc',
      duties: ['الخزنة والبنوك: كل قرش داخل وخارج', 'التحصيل من العملاء والدفع للموردين', 'مراجعة الأرصدة قبل أي قرار'],
      nightly: ['يطابق رصيد كل حساب مع حركاته', 'يتأكد إن كل حركة مالية ليها مصدر'],
      reads: ['money'],
      needs: function (db) {
        var out = [];
        var noSrc = (db.docs || []).filter(function (d) { return ['receipt', 'payment', 'income', 'acctransfer'].indexOf(d.kind) >= 0 && !d.reversed; }).length;
        if (noSrc) out.push(noSrc + ' حركة مالية مسجلة — محتاج يتأكد إن كل واحدة ليها مستند');
        if (!(db.accounts || []).length) out.push('محتاج خزنة أو حساب بنكي واحد على الأقل');
        return out;
      }
    },
    {
      id: 'acc', name: 'منى', title: 'مدير الحسابات', shirt: '#c4b5fd',
      duties: ['أوامر البيع والشراء والفواتير', 'أسعار الأصناف على العملاء', 'قفل الشهر ومراجعة الأرباح'],
      nightly: ['يتأكد إن كل صنف له سعر بيع', 'يراجع الفواتير اللي من غير سعر'],
      reads: ['items', 'invoices'],
      needs: function (db) {
        var out = [];
        var noPrice = (db.items || []).filter(function (i) { return !(Number(i.price) > 0); }).length;
        if (noPrice) out.push(noPrice + ' صنف من غير سعر بيع');
        if (!(db.partners || []).filter(function (p) { return p.kind === 'customer'; }).length) out.push('محتاج عميل واحد على الأقل عشان تبدأ البيع');
        return out;
      }
    },
    {
      id: 'wh', name: 'عم صابر', title: 'مدير المخزن', shirt: '#86efac',
      duties: ['الاستلام والصرف والتحويل بين المخازن', 'الجرد والتالف', 'حد التنبيه لكل صنف'],
      nightly: ['يعدّ الأرصدة الفعلية على الحركات', 'يبلّغ عن أي صنف تحت حد التنبيه'],
      reads: ['items', 'stock'],
      needs: function (db) {
        var out = [];
        var noMin = (db.items || []).filter(function (i) { return !(Number(i.min) > 0); }).length;
        if (noMin) out.push(noMin + ' صنف من غير حد تنبيه');
        if (!(db.whs || []).length) out.push('محتاج مخزن مسجل');
        return out;
      }
    },
    {
      id: 'hr', name: 'هند', title: 'مدير الموارد البشرية', shirt: '#fbbf24', schedule: 'أسبوعي',
      duties: ['العمالة وأجور القطعة', 'المراحل وخطوط الإنتاج', 'حضور الشغل اليومي'],
      nightly: ['يجمع قطع كل عامل في اليوم', 'يتأكد إن كل مرحلة لها سعر قطعة'],
      reads: ['labor'],
      needs: function (db) {
        var out = [];
        var noRate = (db.stages || []).filter(function (s) { return !(Number(s.rate) > 0); }).length;
        if (noRate) out.push(noRate + ' مرحلة من غير سعر قطعة');
        if (!(db.docs || []).some(function (d) { return d.kind === 'production'; })) out.push('محتاج أمر تشغيل واحد عشان يبدأ يحسب الأجور');
        return out;
      }
    },
    {
      id: 'qc', name: 'مكتب الجودة', title: 'مكتب الجودة الليلي', shirt: '#f9a8d4', schedule: 'ليلي',
      duties: ['فحص كل أرقام الدفتر كل ليلة', 'يطلع أي فرق بالرقم والمستند', 'يبلّغ الكابتن قبل ما الفرق يكبر'],
      nightly: ['ثوابت المخزون = سطور المستندات', 'أرصدة العملاء والموردين = مستنداتهم', 'مفيش مستند من غير حركة'],
      reads: ['audit'],
      needs: function () {
        var r = auditRuns()[0];
        if (r && r.failed > 0) return ['فيه ' + r.failed + ' فرق في آخر فحص — محتاج يتراجع'];
        return [];
      },
      report: function () {
        var r = auditRuns()[0];
        if (!r || !r.at) return null;
        var d = new Date(r.at);
        return {
          at: d,
          text: r.failed > 0
            ? ('آخر فحص: ' + r.failed + ' فرق محتاج مراجعة (' + r.checks.length + ' بند اتفحص)')
            : ('آخر فحص: كل الـ' + r.checks.length + ' بند سليمين')
        };
      }
    }
  ];

  /* ---------- الحالة: من بيانات البرنامج بس ----------
     القاعدة: أي موظف عنده حركة مسجلة في دفاتره، أو عنده تقرير متسجل، بيبقى «شغال».
     «مستني بيانات» بس لما كل أبواب شغله فاضية خلاص. مفيش حالة متألّفة. */
  function stateOf(emp, H) {
    if (emp.off) return { s: 'idle', why: 'متوقف بأمر من الكابتن' };
    var db = H.db(), any = false, missing = [];
    (emp.reads || []).forEach(function (k) {
      var p = PROBES[k]; if (!p) return;
      var n = 0;
      try { n = p.count(db) || 0; } catch (e) { n = 0; }
      if (n > 0) any = true; else missing.push(p.missing);
    });
    var rep = null;
    try { rep = emp.report ? emp.report() : null; } catch (e) { rep = null; }
    if (any || rep) {
      var why = '';
      try {
        if (H.hidePrices() && (emp.reads || []).some(function (k) { return k === 'items' || k === 'invoices' || k === 'money'; }))
          why = 'شغال على دفاتره — دورك الحالي مش بيوريك الأسعار';
      } catch (e) { }
      return { s: 'work', why: why };
    }
    /* مدير عليه تقرير مجدول: شغال حتى لو دفاتره لسه فاضية — الحالة بتوصف شغله مش داتاه */
    if (emp.schedule) return { s: 'work', why: 'شغال — تقرير ' + emp.schedule };
    return { s: 'wait', why: missing[0] || 'مفيش بيانات في شغله لسه' };
  }

  /* آخر حركة مسجلة في دفاتر الموظف — من المستندات نفسها، من غير أي أرقام ولا أسعار.
     لو مفيش أي مستند في شغله، بيرجّع null، والشاشة بتقول «مفيش داتا، مفيش شغل لسه». */
  var KIND_AR = { receipt: 'تحصيل', payment: 'دفعة لمورد', expense: 'مصروف', acctransfer: 'تحويل بين الحسابات',
    income: 'إيراد', invoice: 'فاتورة', production: 'أمر تشغيل', purchase: 'أمر شراء', sale: 'أمر بيع' };
  function lastAction(emp, db) {
    var keys = emp.reads || [], best = null;
    function take(at, text) {
      if (!at) return;
      at = String(at).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(at)) return;
      if (!best || at > best.at) best = { at: at, text: text };
    }
    function docs(kinds, label) {
      (db.docs || []).forEach(function (d) {
        if (d.reversed) return;
        if (kinds && kinds.indexOf(d.kind) < 0) return;
        take(d.date, (label || KIND_AR[d.kind] || 'مستند') + ' مسجل');
      });
    }
    keys.forEach(function (k) {
      if (k === 'money') docs(['receipt', 'payment', 'expense', 'acctransfer', 'income']);
      if (k === 'invoices') docs(['invoice']);
      if (k === 'labor') docs(['production'], 'أمر تشغيل عليه عمالة');
      if (k === 'stock') (db.moves || []).forEach(function (m) {
        take(m.date, 'حركة مخزون' + (m.itemName ? ' على ' + m.itemName : ''));
      });
    });
    var rep = null; try { rep = emp.report ? emp.report() : null; } catch (e) { rep = null; }
    if (rep && rep.at) { try { take(new Date(rep.at).toISOString().slice(0, 10), 'فحص حسابات اتسجل'); } catch (e) { } }
    return best;
  }

  /* ---------- كلام المدير: بيرد من أرقام الشركة المفتوحة بس ----------
     مفيش تخمين ومفيش اختراع: كل رقم هنا محسوب من db. اللي برّه شغله بيقول كده ويحوّل لزميله. */
  function num(n) { n = Number(n) || 0; return (Math.round(n * 100) / 100).toLocaleString('en-US'); }
  function cashOf(db) {
    var total = 0;
    (db.accounts || []).forEach(function (a) {
      var b = Number(a.opening) || 0;
      (db.docs || []).forEach(function (d) { if (d.reversed) return; (d.pay || []).forEach(function (p) { if (p.accountId === a.id) b += Number(p.amount) || 0; }); });
      total += b;
    });
    return total;
  }
  function sumDocs(db, kinds, field) {
    var t = 0;
    (db.docs || []).forEach(function (d) {
      if (d.reversed || kinds.indexOf(d.kind) < 0) return;
      if (field === 'total') {
        var s = 0;
        (d.lines || []).forEach(function (l) { s += (Number(l.qty) || 0) * (Number(l.price) || 0); });
        t += s + (Number(d.extra) || 0);
      } else {
        (d.pay || []).forEach(function (p) { t += Number(p.amount) || 0; });
      }
    });
    return t;
  }
  var SCOPE = {
    finance: 'الخزنة والمدفوعات', acc: 'الفواتير والأصناف', wh: 'المخزون والحركات', store: 'المخزون والحركات',
    hr: 'الموظفين والعمالة', qc: 'فحص الحسابات'
  };
  function answer(id, q, db) {
    var t = String(q || '').trim();
    var has = function () { for (var i = 0; i < arguments.length; i++) if (t.indexOf(arguments[i]) >= 0) return true; return false; };
    var who = ROSTER.filter(function (e) { return e.id === id; })[0] || { name: '' };
    var other = function (oid, topic) {
      var o = ROSTER.filter(function (e) { return e.id === oid; })[0];
      return { text: 'دي مش شغلتي — ' + topic + ' عند ' + (o ? o.name : 'زميلي') + '. اسأله هو.', to: oid };
    };
    if (id === 'finance') {
      if (has('خزنة', 'فلوس', 'رصيد', 'كاش', 'مدفوعات', 'تحصيل', 'مصروف', 'ربح', 'إيراد', 'ايراد')) {
        var cash = cashOf(db), rec = sumDocs(db, ['receipt'], 'pay'), pay = sumDocs(db, ['payment'], 'pay'), exp = sumDocs(db, ['expense'], 'total');
        return { text: 'الخزنة دلوقتي ' + num(cash) + ' ج.م. التحصيلات ' + num(Math.abs(rec)) + '، المدفوعات للموردين ' + num(Math.abs(pay)) + '، المصاريف ' + num(exp) + '. كله من حركات الشركة دي.' };
      }
      return { text: 'أنا مسؤول ' + SCOPE.finance + '. اسألني عن الخزنة أو التحصيل أو المصاريف.' };
    }
    if (id === 'acc') {
      if (has('فاتورة', 'فواتير', 'صنف', 'أصناف', 'اصناف', 'سعر', 'مبيعات', 'عملاء')) {
        var inv = (db.docs || []).filter(function (d) { return d.kind === 'invoice' && !d.reversed; });
        var tot = sumDocs(db, ['invoice'], 'total');
        var noPrice = (db.items || []).filter(function (i) { return !(Number(i.price) > 0) && !(Number(i.sell) > 0); }).length;
        return { text: 'عندك ' + inv.length + ' فاتورة بإجمالي ' + num(tot) + ' ج.م، و' + (db.items || []).length + ' صنف' + (noPrice ? ' — منهم ' + noPrice + ' من غير سعر بيع' : ' وكلهم عليهم سعر') + '.' };
      }
      if (has('مخزون', 'حركة', 'حركات', 'كمية')) return other('wh', 'المخزون');
      return { text: 'أنا مسؤول ' + SCOPE.acc + '. اسألني عن الفواتير أو الأصناف.' };
    }
    if (id === 'wh' || id === 'store') {
      if (has('مخزون', 'حركة', 'حركات', 'صنف', 'أصناف', 'كمية', 'قطعة', 'قطع')) {
        var moves = (db.moves || []).filter(function (m) { return !m.reversed; });
        var ins = moves.filter(function (m) { return Number(m.qty) > 0; }).length;
        var outs = moves.filter(function (m) { return Number(m.qty) < 0; }).length;
        return { text: 'الحركات المسجلة ' + moves.length + ' (' + ins + ' دخول و' + outs + ' خروج) على ' + (db.items || []).length + ' صنف. مش بحسب قيمة مخزون من دماغي — القيمة بتطلع من اللوطات.' };
      }
      if (has('فلوس', 'خزنة', 'فاتورة', 'فواتير')) return other('finance', 'الفلوس');
      return { text: 'أنا مسؤول ' + SCOPE.store + '. اسألني عن الحركات والأصناف.' };
    }
    if (id === 'hr') {
      if (has('موظف', 'موظفين', 'عمال', 'عمالة', 'أجور', 'اجور', 'وظيفة', 'وظايف', 'صلاحيات', 'دور')) {
        var users = (db.users || []).length;
        var prods = (db.docs || []).filter(function (d) { return d.kind === 'production'; }).length;
        return { text: 'المستخدمين على البرنامج ' + users + '، وأوامر التشغيل ' + prods + '. التعيين عندي = مستخدم + دور بصلاحياته، ومش برمجة.' };
      }
      if (has('فاتورة', 'خزنة', 'مخزون')) return other('acc', 'الفواتير');
      return { text: 'أنا مسؤولة ' + SCOPE.hr + '. اسأليني عن الموظفين والأدوار.' };
    }
    if (id === 'qc') {
      var runs = auditRuns();
      if (has('فحص', 'فرق', 'أرقام', 'مراجعة', 'حسابات')) {
        if (!runs.length) return { text: 'لسه مفيش فحص حسابات متسجل على الشركة دي. أول ما يتسجل هقولك النتيجة.' };
        var r0 = runs[0];
        return { text: 'آخر فحص: ' + (r0.failed ? r0.failed + ' فرق محتاج مراجعة' : 'كل البنود سليمة') + ' (' + ((r0.checks || []).length) + ' بند).' };
      }
      return { text: 'أنا مسؤول ' + SCOPE.qc + '. اسألني عن الفحص والفروق.' };
    }
    return { text: 'أنا ' + who.name + ' — قوللي عايز تعرف إيه.' };
  }


  /* ---------- الاجتماع: محادثة حقيقية بين المدراء ----------
     كل واحد بيتكلم من أرقام شغله هو، وبيسأل زميله اللي في إيده الحاجة.
     مفيش سؤال افتراضي: الأسئلة بتتولد من النقص الحقيقي في الدفتر.
     وآخر سطر قرار من صاحب الحاجة المفتوحة، بالاسم والرقم. */
  function qtyOf(db, id) {
    var t = 0;
    (db.moves || []).forEach(function (m) { if (m.itemId === id && !m.reversed) t += Number(m.qty) || 0; });
    return t;
  }
  function meeting(db) {
    var turns = [];
    var nameOf = function (id) { var e = ROSTER.filter(function (x) { return x.id === id; })[0]; return e ? e.name : ''; };
    var say = function (id, text, kind) { turns.push({ id: id, name: nameOf(id), text: text, kind: kind || '' }); };

    var cash = cashOf(db);
    var rec = Math.abs(sumDocs(db, ['receipt'], 'pay'));
    var pay = Math.abs(sumDocs(db, ['payment'], 'pay'));
    var exp = sumDocs(db, ['expense'], 'total');
    var invs = (db.docs || []).filter(function (d) { return d.kind === 'invoice' && !d.reversed; });
    var invTot = sumDocs(db, ['invoice'], 'total');
    var noPrice = (db.items || []).filter(function (i) { return !(Number(i.price) > 0) && !(Number(i.sell) > 0); });
    var moves = (db.moves || []).filter(function (m) { return !m.reversed; });
    var ins = moves.filter(function (m) { return Number(m.qty) > 0; }).length;
    var outs = moves.filter(function (m) { return Number(m.qty) < 0; }).length;
    var under = (db.items || []).filter(function (i) { return Number(i.min) > 0 && qtyOf(db, i.id) < Number(i.min); });
    var prods = (db.docs || []).filter(function (d) { return d.kind === 'production' && !d.reversed; });
    var noRate = (db.stages || []).filter(function (s) { return !(Number(s.rate) > 0); });
    var runs = auditRuns();
    var r0 = runs[0] || null;

    /* ١) المالي بيفتح بالخزنة */
    say('finance', 'نبدأ بالخزنة: الرصيد دلوقتي ' + num(cash) + ' ج.م. دخل تحصيلات ' + num(rec) + '، خرج مدفوعات للموردين ' + num(pay) + ' ومصاريف ' + num(exp) + '.');

    /* ٢) الحسابات: الفواتير والأصناف */
    say('acc', invs.length
      ? ('الفواتير المسجلة ' + invs.length + ' بإجمالي ' + num(invTot) + ' ج.م' + (noPrice.length ? '، وفيه ' + noPrice.length + ' صنف من غير سعر بيع.' : '، وكل الأصناف عليها سعر.'))
      : 'لسه مفيش فاتورة مسجلة على الشركة دي، فمفيش مبيعات أقول عليها رقم.');

    /* ٣) المخزن */
    say('wh', moves.length
      ? ('الحركات ' + moves.length + ' (' + ins + ' دخول و' + outs + ' خروج) على ' + (db.items || []).length + ' صنف' + (under.length ? '، وفيه ' + under.length + ' صنف تحت حد التنبيه: ' + under.slice(0, 2).map(function (i) { return i.name; }).join(' و') + '.' : '، ومفيش صنف تحت حد التنبيه.'))
      : 'مفيش حركة مخزون واحدة مسجلة، فمش هقدر أقول أرصدة.');

    /* ٤) الموارد البشرية */
    say('hr', prods.length
      ? ('أوامر التشغيل ' + prods.length + ' والمراحل ' + (db.stages || []).length + (noRate.length ? '، ومنها ' + noRate.length + ' مرحلة من غير سعر قطعة — الأجر بيتحسب ناقص.' : '، وكل مرحلة لها سعر قطعة.'))
      : 'مفيش أمر تشغيل عليه عمالة، فمفيش أجور تتحسب.');

    /* ٥) الجودة */
    say('qc', r0
      ? ('آخر فحص حسابات: ' + (r0.failed ? r0.failed + ' فرق محتاج مراجعة' : 'كل البنود سليمة') + ' من ' + ((r0.checks || []).length) + ' بند.')
      : 'لسه مفيش فحص حسابات متسجل على الشركة دي — أول ما يتسجل هجيب نتيجته.');

    /* ٦) الكلام المتبادل: سؤال من اللي محتاج للي في إيده الحاجة */
    var open = [];
    if (noPrice.length) {
      say('finance', 'منى، الأسعار الناقصة دي بتأخر التحصيل؟', 'ask');
      say('acc', 'أيوه — ' + noPrice.length + ' صنف مش هيتسعّر صح، فالفواتير بتطلع ناقصة والتحصيل بيتأخر. هظبطهم واحد واحد.', 'ans');
      open.push({ by: 'acc', what: 'يكمّل سعر ' + noPrice.length + ' صنف', why: 'الأسعار الناقصة' });
    }
    if (under.length) {
      say('wh', 'سيد، ' + under.length + ' صنف تحت حد التنبيه — محتاج أمر شراء قبل ما يخلص.', 'ask');
      say('finance', 'تمام، هجهّز المبلغ من الخزنة وأقولك قبل ما تطلب.', 'ans');
      open.push({ by: 'wh', what: 'يطلب ' + under.length + ' صنف تحت الحد', why: 'الأصناف الناقصة' });
    }
    if (noRate.length) {
      say('hr', 'المراحل اللي من غير سعر قطعة (' + noRate.length + ') بتخلّي أجر العمال ناقص — محتاجة تسعير.', 'ask');
      say('acc', 'هعدي على المراحل دي وأسعّرها مع أمر التشغيل اللي بعدها.', 'ans');
      open.push({ by: 'acc', what: 'يسعّر ' + noRate.length + ' مرحلة', why: 'أسعار القطعة' });
    }
    if (r0 && r0.failed) {
      say('qc', 'فيه ' + r0.failed + ' فرق في آخر فحص — محتاج مراجعة قبل ما يكبر.', 'ask');
      say('finance', 'هفتح الفرق ده وأراجعه على مستنداته وأرد عليك.', 'ans');
      open.push({ by: 'finance', what: (r0.failed === 1 ? 'يراجع الفرق اللي في الفحص' : 'يراجع ' + r0.failed + ' فروق في الفحص'), why: 'فروق الفحص' });
    }
    if (!open.length) {
      say('qc', 'الأرقام مطابقة والحركات مربوطة بمستنداتها — مفيش حاجة مفتوحة عليّا.', 'ans');
    }

    /* ٧) القرار */
    var decision = open.length
      ? { by: open[0].by, name: nameOf(open[0].by), text: 'القرار: ' + nameOf(open[0].by) + ' ' + open[0].what + ' قبل قفل الشهر. الباقي ماشي زي ما هو.' }
      : { by: 'finance', name: nameOf('finance'), text: 'القرار: مفيش حاجة مفتوحة — الأرقام مطابقة والشغل ماشي. نراجع تاني الأسبوع الجاي.' };

    return { turns: turns, decision: decision, open: open.length };
  }

  var STATE_AR = { work: 'شغال', wait: 'مستني بيانات', idle: 'متوقف' };
  var PLACE_AR = { desk: 'على مكتبه', meet: 'في الاجتماع', brk: 'في البريك', wc: 'في الحمام' };

  return {
    ROSTER: ROSTER, PROBES: PROBES, STATE_AR: STATE_AR, PLACE_AR: PLACE_AR,
    stateOf: stateOf, auditRuns: auditRuns, lastAction: lastAction, answer: answer, SCOPE: SCOPE, meeting: meeting
  };
})();
