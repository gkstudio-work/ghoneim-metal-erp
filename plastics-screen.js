/* GHONEIM METAL — شاشة البلاستيك.
   زي team-screen.js: الشاشة بتاخد أدوات البرنامج (db/save/render/toast/formModal...) من app.js
   ومابتعملش أي حساب لوحدها — كل الحساب في plastics.js. */
var GM_PLASTICS_SCREEN = (function () {
  'use strict';

  function create(deps) {
    var D = deps, GM = deps.GM, PL = GM_PLASTICS;

    function db() { return D.db(); }
    function esc(s) { return D.esc(s == null ? '' : s); }
    function fmt(n) { return GM.fmt(n); }
    function money(n) { return GM.money(n); }

    function tabOf() {
      var h = String(location.hash || '');
      if (h.indexOf('#/plastics/runs') === 0) return 'runs';
      if (h.indexOf('#/plastics/mould') === 0) return 'mould';
      if (h.indexOf('#/plastics/partners') === 0) return 'partners';
      return 'home';
    }
    function plasticsCo() {
      var cos = D.cos() || [];
      return cos.filter(function (c) { return c && c.kind === 'plastics'; })[0] || null;
    }
    function isPlasticsOpen() {
      var c = plasticsCo();
      return !!(c && D.coActive() === c.id);
    }

    /* ---------- شاشة الشركة مش متعمولة / مش مفتوحة ---------- */
    function noCompany() {
      return D.pageHead('البلاستيك', 'خط مفتاح البوتاجاز البلاستيك — شركة جوه نفس المجموعة بدفتر لوحدها',
        D.isOwner() ? '<button class="btn primary" data-act="plMakeCo">اعمل شركة البلاستيك</button>' : '') +
        '<div class="card"><div class="card-h"><h3>لسه مفيش شركة بلاستيك</h3></div><div style="padding:4px 16px 16px">' +
        '<p class="muted" style="line-height:1.9;margin:0 0 10px">البلاستيك بيشتغل على نفس البرنامج، بس بدفتره لوحده: خزنته ومخزنه وأصنافه وعملاءه وتقاريره. ' +
        'مفيش رقم بيتجمع بينه وبين غنيم ميتل، والشركات التانية ماتتفتحش معاه.</p>' +
        '<p class="muted" style="line-height:1.9;margin:0">دوس الزرار اللي فوق، وهيتعمل فاضي تمامًا من غير أي رقم — الأرقام إنت اللي تدخّلها.</p>' +
        '</div></div>' +
        (D.isOwner() ? '' : '<div class="card"><p class="empty">إنشاء الشركة للمالك بس.</p></div>');
    }
    function switchCard() {
      var c = plasticsCo();
      var b = D.readBook(c.id);
      var line = '';
      if (b) {
        var st = PL.stock(b);
        line = '<p class="muted" style="line-height:1.9;margin:8px 0 0">اللي فيها دلوقتي: مفتاح جاهز ' + fmt(st.valves) + ' قطعة، وخامة عندك ' + fmt(st.ownKg) + ' كجم.</p>';
      }
      return D.pageHead('البلاستيك', 'الشركة موجودة بس مش مفتوحة', '') +
        '<div class="card"><div class="card-h"><h3>افتح شركة البلاستيك</h3></div><div style="padding:4px 16px 16px">' +
        '<p class="muted" style="line-height:1.9;margin:0">عشان تشتغل على البلاستيك، لازم تكون شركة البلاستيك هي المفتوحة — كده كل حركة بتتسجل عليها لوحدها، وماتلخبطش أرقام الشركات التانية.</p>' +
        line +
        '<div class="qa" style="margin-top:12px"><button class="btn primary" data-act="plOpenCo">افتح شركة ' + esc(c.name) + '</button>' +
        '<button class="btn ghost" data-go="#/companies">شاشة الشركات</button></div>' +
        '</div></div>';
    }

    /* ---------- رأس الشاشة والتابات ---------- */
    function head(b, active) {
      var t = tabOf();
      var tab = function (h, key, label) {
        return '<button class="btn sm ' + (t === key ? 'primary' : 'ghost') + '" data-go="' + h + '">' + label + '</button>';
      };
      var acts = '';
      if (t === 'runs') acts = '<button class="btn" data-act="plSendRaw">ابعت خامة للراجل</button><button class="btn primary" data-act="plNewRun">+ تشغيلة</button>';
      if (t === 'mould') acts = '<button class="btn" data-act="plMouldCost">+ مصروف أسطمبة</button><button class="btn primary" data-act="plSetupMould">+ أسطمبة</button>';
      if (t === 'partners') acts = '<button class="btn" data-act="plTransfer">تحويل أرباح</button><button class="btn primary" data-act="plDist">وزّع ربح</button>';
      if (t === 'home') acts = '<button class="btn primary" data-act="plNewRun">+ تشغيلة</button>';
      return D.pageHead('البلاستيك — ' + esc(D.coName ? D.coName() : ''), 'مفتاح بوتاجاز بلاستيك: خامة عند الراجل، مفتاح جاهز في مخزني، وربح بيتقسم على الشركاء', acts) +
        '<div class="card" style="margin-bottom:10px"><div class="qa wrap" style="padding:10px 12px">' +
        tab('#/plastics', 'home', 'لوحة البلاستيك') +
        tab('#/plastics/runs', 'runs', 'التشغيلات') +
        tab('#/plastics/mould', 'mould', 'الأسطمبة') +
        tab('#/plastics/partners', 'partners', 'الشركاء والتوزيع') +
        '</div></div>';
    }

    function kpi(label, val, unit, cls) {
      return '<div class="kpi ' + (cls || '') + '"><span>' + label + '</span><b>' + val + '</b><i>' + (unit == null ? 'ج.م' : unit) + '</i></div>';
    }

    /* ---------- لوحة البلاستيك ---------- */
    function homeTab(b) {
      var prod = PL.product(b);
      var setup = [];
      if (!prod) setup.push(['المنتج', 'حدّد صنف المفتاح وصنف الخامة', 'plSetupProduct', 'اظبط المنتج']);
      else {
        if (!(prod.grams > 0)) setup.push(['جرامات المفتاح', 'لسه مش مكتوبة — المتوسط بيتحسب من التشغيلات لحد ما تكتبها', 'plSetupProduct', 'اكتب الجرامات']);
        if (!(prod.wastagePct > 0)) setup.push(['نسبة الهالك', 'لسه مش مكتوبة — بتتحسب من التشغيلات برضه', 'plSetupProduct', 'اكتب النسبة']);
      }
      if (!PL.otherWhs(b).length) setup.push(['المحقن', 'مفيش مخزن «عند الغير» للراجل اللي بيحقن', 'plNewInjector', 'ضيف المحقن']);
      if (!PL.moulds(b).length) setup.push(['الأسطمبة', 'مسجّلة عندك كأصل؟ مصاريف الصيانة والتشغيل بتتحسب عليها', 'plSetupMould', 'ضيف الأسطمبة']);
      if (!PL.partners(b).length) setup.push(['الشركاء', 'حدّد التلاتة ونصيب كل واحد — من غيرهم مفيش توزيع', 'plPartners', 'حدّد الشركاء']);

      var setupCard = setup.length ? '<div class="card" style="border:2px solid var(--border)"><div class="card-h"><h3>ناقص ' + setup.length + ' حاجة عشان الحساب يبقى مظبوط</h3></div>' +
        '<div style="padding:4px 16px 14px">' + setup.map(function (s) {
          return '<div style="display:flex;gap:10px;align-items:center;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--border)">' +
            '<div><b>' + esc(s[0]) + '</b><div class="muted" style="font-size:12px;line-height:1.7">' + esc(s[1]) + '</div></div>' +
            '<button class="btn sm" data-act="' + s[2] + '">' + s[3] + '</button></div>';
        }).join('') + '</div></div>' : '';

      if (!prod) return setupCard + '<div class="card"><p class="empty">ابدأ بالمنتج: اختار صنف المفتاح الجاهز وصنف الخامة، وبعدها التشغيلات.</p></div>';

      var st = PL.stock(b, prod.id);
      var av = PL.averages(b, prod.id);
      var sl = PL.sales(b, prod.id);
      var margin = sl.avgPrice > 0 ? PL.r2(sl.avgPrice - av.costPerValve) : 0;
      var marginPct = sl.avgPrice > 0 ? PL.r2(margin / sl.avgPrice * 100) : 0;
      var injKg = st.inj.reduce(function (s, x) { return s + x.kg; }, 0);
      var est = PL.estimateValves(b, prod.id, injKg);

      var avgNote = av.count === 0
        ? 'لسه مفيش تشغيلة واحدة — مفيش متوسط. سجّل أول تشغيلة والأرقام هتتحسب من الواقع مش من تقدير.'
        : (av.settled
          ? 'المتوسط محسوب من ' + av.count + ' تشغيلة و' + fmt(av.qty) + ' مفتاح — رقم فعلي من شغلك.'
          : 'الرقم ده من تشغيلة واحدة بس (' + fmt(av.qty) + ' مفتاح). المتوسط بيثبت بعد 2-3 عمليات زي ما قلت.');

      return setupCard +
        '<div class="card"><div class="card-h"><h3>الأرقام دلوقتي</h3><span class="muted" style="font-size:12px">' + esc(prod.name) + '</span></div>' +
        '<div style="padding:12px 16px"><div class="kpis small" style="margin:0">' +
        kpi('مفتاح جاهز في مخزني', fmt(st.valves), 'قطعة', 'blue') +
        kpi('خامة عندي', fmt(st.ownKg), 'كجم') +
        kpi('خامة عند الراجل', fmt(injKg), 'كجم') +
        kpi('تكلفة المفتاح', fmt(av.costPerValve), 'ج.م') +
        kpi('متوسط سعر البيع', sl.avgPrice > 0 ? fmt(sl.avgPrice) : '—', 'ج.م', 'green') +
        kpi('الفرق في المفتاح', sl.avgPrice > 0 ? fmt(margin) : '—', 'ج.م', margin < 0 ? 'red' : 'green') +
        '</div>' +
        '<p class="muted" style="font-size:12px;line-height:1.9;margin:10px 0 0">' + esc(avgNote) + '</p>' +
        (sl.avgPrice > 0 ? '<p class="muted" style="font-size:12px;line-height:1.9;margin:4px 0 0">الهامش ' + fmt(marginPct) + '% — من ' + sl.invoices + ' فاتورة فيها ' + fmt(sl.qty) + ' مفتاح.</p>' : '') +
        (est > 0 ? '<p class="muted" style="font-size:12px;line-height:1.9;margin:4px 0 0">الخامة اللي عند الراجل تعمل حوالي <b>' + fmt(est) + '</b> مفتاح بالمتوسط الحالي.</p>' : '') +
        '</div></div>' +
        '<div class="card"><div class="card-h"><h3>المخزون بالتفصيل</h3></div><div style="padding:4px 16px 14px">' +
        '<div class="tblwrap"><table class="tbl"><thead><tr><th>الحاجة</th><th>فين</th><th>الكمية</th><th>تكلفة الوحدة</th></tr></thead><tbody>' +
        '<tr><td><b>' + esc(PL.product(b) ? (b.items.filter(function (i) { return i.id === prod.rawItemId; })[0] || {}).name : '') + '</b></td><td>مخزني</td><td>' + fmt(st.ownKg) + ' كجم</td><td>' + fmt(st.ownCostPerKg) + '</td></tr>' +
        st.inj.map(function (w) {
          return '<tr><td><b>خامة</b></td><td>' + esc(w.name) + '</td><td>' + fmt(w.kg) + ' كجم</td><td>' + fmt(w.costPerKg) + '</td></tr>';
        }).join('') +
        '<tr><td><b>' + esc(prod.name) + '</b></td><td>مخزني</td><td>' + fmt(st.valves) + ' قطعة</td><td>' + fmt(st.costPerValve) + '</td></tr>' +
        '</tbody></table></div>' +
        '<p class="muted" style="font-size:11.5px;line-height:1.8;margin:8px 0 0">الخامة اللي عند الراجل ملكك وبتتحسب في قيمة مخزونك — بتشوفها كمان في شاشة «مخزون عند الغير».</p>' +
        '</div></div>' +
        '<div class="card"><div class="card-h"><h3>الشيت والإكسل</h3></div><div style="padding:4px 16px 14px">' +
        '<p class="muted" style="line-height:1.9;margin:0 0 10px">شيتات البلاستيك بقت جوه تصدير الإكسل بتاع البرنامج (شيت «البلاستيك» وشيت «تشغيلات البلاستيك»). ' +
        'الشيت الأونلاين اللي بيتحدّث لوحده للشركاء متعطّل لحد ما اتصال جوجل يرجع — ساعتها الشيت ده هو اللي هيتبعت.</p>' +
        '<button class="btn" data-act="plExcel">نزّل شيت الإكسل دلوقتي</button>' +
        '</div></div>';
    }

    /* ---------- التشغيلات ---------- */
    function runsTab(b) {
      var prod = PL.product(b);
      if (!prod) return '<div class="card"><p class="empty">اظبط المنتج الأول من لوحة البلاستيك.</p></div>';
      var list = PL.read(b).runs.slice().reverse();
      var rows = list.map(function (r) {
        var st = r.reversed ? '<span class="pill rev">معكوس</span>' : '<span class="pill ok">محسوب</span>';
        return '<tr><td class="mono">' + esc(r.no) + '<div class="muted" style="font-size:11px">' + esc(r.date) + '</div></td>' +
          '<td>' + esc(D.whName ? D.whName(r.injectorWhId) : '') + '</td>' +
          '<td>' + fmt(r.kg) + ' كجم</td>' +
          '<td>' + fmt(r.wasteKg) + ' كجم<div class="muted" style="font-size:11px">' + fmt(r.wastagePct) + '%</div></td>' +
          '<td>' + fmt(r.qty) + '</td>' +
          '<td>' + fmt(r.gramsPerValve) + ' جم</td>' +
          '<td>' + fmt(r.costPerValve) + (r.costIncomplete ? '<div class="muted" style="font-size:11px;color:var(--danger)">تكلفة الخامة مش مسجّلة</div>' : '') + '</td>' +
          '<td>' + st + '</td>' +
          '<td class="row-act">' + (r.reversed ? '' : '<button class="btn sm ghost" data-act="plRevRun" data-pl-id="' + r.id + '">عكس</button>') + '</td></tr>';
      });
      var av = PL.averages(b, prod.id);
      return '<div class="card"><div class="card-h"><h3>المتوسطات</h3><span class="muted" style="font-size:12px">' + av.count + ' تشغيلة</span></div>' +
        '<div style="padding:12px 16px"><div class="kpis small" style="margin:0">' +
        kpi('جرام في المفتاح', fmt(av.grams), 'جرام') +
        kpi('نسبة الهالك', fmt(av.wastagePct), '%') +
        kpi('تكلفة المفتاح', fmt(av.costPerValve), 'ج.م') +
        kpi('خامة مستهلكة', fmt(av.kg), 'كجم') +
        '</div></div></div>' +
        D.cardTable(['الرقم', 'عند مين', 'خامة', 'هالك', 'مفاتيح', 'جرام/مفتاح', 'تكلفة المفتاح', 'الحالة', ''],
          rows, 'مفيش تشغيلات لسه. أول تشغيلة بتتسجل بزرار «+ تشغيلة».') +
        '<div class="card"><div class="card-h"><h3>إزاي بتتسجل</h3></div><div style="padding:4px 16px 14px">' +
        '<p class="muted" style="line-height:1.9;margin:0">1) بتبعت الخامة للراجل بزرار «ابعت خامة للراجل» — الخامة بتسيب مخزنك وتتسجل عنده (ملكك لسه).<br>' +
        '2) لما ترجعلك المفاتيح، بتسجّل تشغيلة: الكيلو اللي اتحقن، عدد المفاتيح، الهالك، وتكلفة التشغيل. البرنامج بيطلع الجرامات وتكلفة المفتاح لوحده.<br>' +
        '3) تكلفة الخامة بتيجي من سعر الكيلو اللي اشترت بيه فعلاً — مش رقم مكتوب في البرنامج.</p>' +
        '</div></div>';
    }

    /* ---------- الأسطمبة ---------- */
    function mouldTab(b) {
      var ms = PL.moulds(b);
      if (!ms.length) return '<div class="card"><p class="empty">مفيش أسطمبة مسجّلة. سجّل الأسطمبة كأصل، وبعدها مصاريف الصيانة والتشغيل بتتحسب عليها.</p></div>';
      var av = PL.averages(b, PL.product(b) ? PL.product(b).id : '');
      var produced = av.qty;
      var blocks = ms.map(function (m) {
        var c = PL.mouldCosts(b, m.id);
        var perValve = produced > 0 ? PL.r2(c.total / produced) : 0;
        var rows = c.lines.map(function (x) {
          return '<tr><td>' + esc(x.date) + '</td><td>' + (x.type === 'maintenance' ? 'صيانة' : 'تشغيل') + '</td>' +
            '<td>' + fmt(x.amount) + '</td><td>' + esc(x.note || '—') + '</td>' +
            '<td class="mono">' + esc(x.docNo || '—') + '</td></tr>';
        });
        return '<div class="card"><div class="card-h"><h3>' + esc(m.name) + '</h3>' +
          '<span class="muted" style="font-size:12px">تكلفة الأصل: ' + fmt(m.cost) + ' ج.م</span></div>' +
          '<div style="padding:12px 16px"><div class="kpis small" style="margin:0">' +
          kpi('صيانة', fmt(c.maintenance), 'ج.م', 'red') +
          kpi('تشغيل', fmt(c.running), 'ج.م', 'red') +
          kpi('إجمالي المصاريف', fmt(c.total), 'ج.م') +
          kpi('نصيب المفتاح', produced > 0 ? fmt(perValve) : '—', 'ج.م') +
          '</div>' +
          '<p class="muted" style="font-size:11.5px;line-height:1.8;margin:10px 0 0">' +
          'المصاريف دي مسجّلة مصروف حقيقي في الدفتر، فمابتتحطش تاني في تكلفة المفتاح — كده الحساب مبيتحسبش مرتين. ' +
          '«نصيب المفتاح» رقم استرشادي: المصاريف ÷ ' + fmt(produced) + ' مفتاح منتج.</p></div>' +
          (rows.length ? '<div class="tblwrap"><table class="tbl"><thead><tr><th>التاريخ</th><th>النوع</th><th>المبلغ</th><th>البيان</th><th>المستند</th></tr></thead><tbody>' + rows.join('') + '</tbody></table></div>'
            : '<p class="muted" style="padding:0 16px 14px;margin:0">مفيش مصاريف على الأسطمبة دي لسه.</p>') +
          '</div>';
      }).join('');
      return blocks;
    }

    /* ---------- الشركاء والتوزيع ---------- */
    function partnersTab(b) {
      var ps = PL.partners(b);
      var bal = PL.balances(b);
      var pr = GM.profitFor(b, (b.meta && b.meta.startDate) || '0000-01-01', '9999-12-31');
      var dists = PL.read(b).dists.slice().reverse();
      var distributed = PL.r2(dists.reduce(function (s, d) { return s + (d.reversed ? 0 : d.amount); }, 0));
      var remaining = PL.r2(pr.profit - distributed);

      var shareRows = bal.partners.map(function (x) {
        return '<tr><td><b>' + esc(x.name) + '</b></td><td>' + fmt(x.share) + '%</td>' +
          '<td>' + fmt(x.shares) + '</td><td>' + fmt(x.transferIn) + '</td><td>' + fmt(x.transferOut) + '</td>' +
          '<td>' + fmt(x.paid) + '</td><td><b>' + fmt(x.available) + '</b></td></tr>';
      });
      var distRows = dists.map(function (d) {
        return '<tr><td class="mono">' + esc(d.no) + '<div class="muted" style="font-size:11px">' + esc(d.date) + '</div></td>' +
          '<td>' + fmt(d.amount) + '</td>' +
          '<td>' + (d.lines || []).map(function (l) {
            return esc(l.name) + ' ' + fmt(l.amount) + ' <button class="btn sm ghost" style="padding:2px 6px;font-size:11px" data-act="plPaid" data-pl-id="' + d.id + '" data-pl-pid="' + l.partnerId + '" data-pl-paid="' + (l.paid ? '0' : '1') + '">' + (l.paid ? 'اتصرف ✓' : 'علّم كمصروف') + '</button>';
          }).join('<br>') + '</td>' +
          '<td>' + esc(d.note || '—') + '</td></tr>';
      });

      return '<div class="card"><div class="card-h"><h3>ربح البلاستيك</h3></div><div style="padding:12px 16px">' +
        '<div class="kpis small" style="margin:0">' +
        kpi('الإيراد', fmt(pr.revenue), 'ج.م', 'blue') +
        kpi('تكلفة المبيعة', fmt(pr.cogs), 'ج.م') +
        kpi('المصروفات', fmt(pr.expenses), 'ج.م', 'red') +
        kpi('الربح', fmt(pr.profit), 'ج.م', pr.profit < 0 ? 'red' : 'green') +
        kpi('اتوزّع', fmt(distributed), 'ج.م') +
        kpi('الباقي', fmt(remaining), 'ج.م', remaining < 0 ? 'red' : '') +
        '</div>' +
        '<p class="muted" style="font-size:11.5px;line-height:1.8;margin:10px 0 0">الربح محسوب من دفاتر شركة البلاستيك نفسها: المبيعات المفوترة − تكلفة البضاعة المبيعة − المصروفات. ' +
        'التوزيع بيسجّل حق كل شريك، ومش مصروف — الفلوس اللي بتطلع من الخزنة بتتسجل في الخزنة.</p></div></div>' +
        (ps.length ? '<div class="card"><div class="card-h"><h3>حقوق الشركاء</h3>' +
          '<button class="btn sm ghost" data-act="plPartners">تعديل الأنصبة</button></div>' +
          '<div class="tblwrap"><table class="tbl"><thead><tr><th>الشريك</th><th>النصيب</th><th>حقّه من التوزيع</th><th>تحويل داخل</th><th>تحويل خارج</th><th>اتصرف</th><th>المتاح</th></tr></thead><tbody>' +
          shareRows.join('') + '</tbody></table></div>' +
          '<p class="muted" style="padding:0 16px 12px;margin:0;font-size:11.5px">«المتاح» = حقه من التوزيع + اللي اتحوّل له − اللي اتحوّل منه − اللي اتصرف.</p></div>'
          : '<div class="card"><p class="empty">حدّد الشركاء وأنصبتهم — من غيرهم مفيش توزيع ولا تحويل.</p><div class="qa wrap" style="padding:0 16px 14px"><button class="btn primary" data-act="plPartnersEqual">التلاتة بالتساوي</button><button class="btn" data-act="plPartners">اكتبهم بإيدك</button></div></div>') +
        '<div class="card"><div class="card-h"><h3>التوزيعات</h3></div>' +
        (distRows.length ? '<div class="tblwrap"><table class="tbl"><thead><tr><th>الرقم</th><th>المبلغ</th><th>الأنصبة</th><th>ملاحظة</th></tr></thead><tbody>' + distRows.join('') + '</tbody></table></div>'
          : '<p class="empty">مفيش توزيعات لسه.</p>') + '</div>';
    }

    /* ---------- الشاشة ---------- */
    function screen() {
      var co = plasticsCo();
      if (!co) return noCompany();
      if (!isPlasticsOpen()) return switchCard();
      var b = db();
      var t = tabOf();
      var body = t === 'runs' ? runsTab(b) : t === 'mould' ? mouldTab(b) : t === 'partners' ? partnersTab(b) : homeTab(b);
      return head(b, t) + body;
    }

    /* ---------- الأدوات ---------- */
    function done(msg) { D.save(); D.render(); if (msg) D.toast(msg); }
    function fail(res) {
      if (res && res.error) { D.toast(res.error, true); return true; }
      return false;
    }
    function itemOpts(kind) {
      var b = db();
      var list = (b.items || []).filter(function (i) { return i && i.name; });
      return list.map(function (i) { return { value: i.id, label: i.name + (i.unit ? ' — ' + i.unit : '') }; });
    }
    function whOpts(onlyOther) {
      var b = db();
      return (b.whs || []).filter(function (w) { return onlyOther ? w.kind === 'other' : w.kind !== 'other'; })
        .map(function (w) { return { value: w.id, label: w.party || w.name }; });
    }
    function accOpts() {
      var b = db();
      return (b.accounts || []).map(function (a) { return { value: a.id, label: a.name }; });
    }
    function expCatFor(type) {
      var b = db();
      GM.ensureExpCats(b);
      var name = type === 'running' ? 'تشغيل الأسطمبة' : 'صيانة الأسطمبة';
      var found = b.expCats.filter(function (c) { return c.name === name; })[0];
      if (!found) { found = { id: GM.uid('ec'), name: name }; b.expCats.push(found); }
      return found;
    }

    /* ---------- الأفعال ---------- */
    function act(t) {
      var a = t.dataset ? t.dataset.act : '';
      if (!a || a.indexOf('pl') !== 0) return false;
      var b = db();

      if (a === 'plMakeCo') {
        if (!D.isOwner()) { D.toast('إنشاء شركة للمالك بس', true); return true; }
        D.formModal('شركة البلاستيك', [{ name: 'name', label: 'اسم الشركة', value: 'غنيم بلاستيك' }], 'إنشاء', function (d) {
          var nm = String(d.name || '').trim();
          if (!nm) return D.toast('اكتب اسم الشركة', true);
          D.coAdd(nm, 'plastics');
        });
        return true;
      }
      if (a === 'plOpenCo') {
        var co = plasticsCo();
        if (co) D.coSwitch(co.id);
        return true;
      }
      if (!isPlasticsOpen()) { D.toast('افتح شركة البلاستيك الأول', true); return true; }

      if (a === 'plMakeItems') {
        var nmV = 'مفتاح بوتاجاز بلاستيك', nmR = 'بولي امايد';
        b.items = b.items || [];
        b.units = b.units || [];
        if (!b.items.some(function (i) { return i.name === nmV; })) b.items.push({ id: GM.uid('i'), code: '', name: nmV, unit: 'قطعة', cat: 'product', catName: '', min: 0, buy: 0, price: 0, cost: 0, types: [], costRows: [], vendors: [], customers: [], units: [], lead: 0, terms: '', termDays: 0, moq: 0, waste: null, tax: false });
        if (!b.items.some(function (i) { return i.name === nmR; })) b.items.push({ id: GM.uid('i'), code: '', name: nmR, unit: 'كجم', cat: 'product', catName: '', min: 0, buy: 0, price: 0, cost: 0, types: [], costRows: [], vendors: [], customers: [], units: [], lead: 0, terms: '', termDays: 0, moq: 0, waste: null, tax: false });
        ['قطعة', 'كجم'].forEach(function (u) { if (b.units.indexOf(u) < 0) b.units.push(u); });
        done('اتعملوا الصنفين — من غير أي سعر، إنت اللي تكتبه');
        return true;
      }
      if (a === 'plSetupProduct') {
        var prod = PL.product(b);
        var opts = itemOpts();
        if (opts.length < 2) {
          D.confirmBox('الصنفين مش موجودين', 'محتاج صنف للمفتاح الجاهز وصنف للخامة (بولي امايد). أعملك الاتنين فاضيين من غير أسعار؟', 'اعملهم', function () { act({ dataset: { act: 'plMakeItems' } }); });
          return true;
        }
        D.formModal(prod ? 'إعداد المنتج' : 'منتج جديد', [
          { name: 'name', label: 'اسم المنتج', value: prod ? prod.name : 'مفتاح بوتاجاز بلاستيك' },
          { name: 'valveItemId', label: 'صنف المفتاح الجاهز', type: 'select', value: prod ? prod.valveItemId : '', options: opts },
          { name: 'rawItemId', label: 'صنف الخامة (بولي امايد)', type: 'select', value: prod ? prod.rawItemId : '', options: opts },
          { name: 'ownWhId', label: 'المخزن اللي المفتاح بيدخله', type: 'select', value: prod ? prod.ownWhId : '', options: whOpts(false) },
          { name: 'grams', label: 'جرامات المفتاح (لو معروفة — سيبها فاضية والمتوسط بيتحسب)', type: 'number', step: '0.01', value: prod ? (prod.grams || '') : '' },
          { name: 'wastagePct', label: 'نسبة الهالك % (لو معروفة)', type: 'number', step: '0.01', value: prod ? (prod.wastagePct || '') : '' }
        ], 'حفظ', function (d) {
          d.id = prod ? prod.id : '';
          if (fail(PL.saveProduct(b, d))) return;
          done('اتحفظ المنتج');
        });
        return true;
      }
      if (a === 'plNewInjector') {
        D.formModal('المحقن (اللي بيحقن عندنا)', [
          { name: 'name', label: 'اسم المخزن جوه البرنامج', value: 'المحقن' },
          { name: 'party', label: 'اسم الراجل أو الورشة (لو مش عارفه دلوقتي سيبه فاضي واكتبه بعدين)' }
        ], 'حفظ', function (d) {
          var nm = String(d.name || '').trim();
          if (!nm) return D.toast('الاسم مطلوب', true);
          b.whs.push({ id: GM.uid('w'), name: nm, kind: 'other', party: String(d.party || '').trim() });
          GM.log(b, 'مخزن عند الغير', nm);
          done('اتضاف المخزن — الخامة اللي هتبعتهاله بتتسجل «عند الغير»');
        });
        return true;
      }
      if (a === 'plSetupMould') {
        var m = t.dataset.plId ? PL.mould(b, t.dataset.plId) : null;
        D.formModal(m ? 'تعديل الأسطمبة' : 'أسطمبة جديدة', [
          { name: 'name', label: 'اسم الأسطمبة', value: m ? m.name : 'أسطمبة مفتاح بوتاجاز' },
          { name: 'cost', label: 'تكلفتها (الأصل)', type: 'number', step: '0.01', value: m ? m.cost : 0 },
          { name: 'date', label: 'تاريخ الشراء', type: 'date', value: m ? m.date : GM.today() },
          { name: 'note', label: 'ملاحظات', value: m ? m.note : '' }
        ], 'حفظ', function (d) {
          d.id = m ? m.id : '';
          var r = PL.saveMould(b, d);
          if (fail(r)) return;
          /* الأسطمبة أصل في الدفتر كمان — من غير ما تتسجل مصروف (الأصل مش مصروف) */
          if (!m) {
            b.assets = b.assets || [];
            var asset = { id: GM.uid('as'), name: 'أسطمبة: ' + String(d.name || '').trim(), cost: Number(d.cost) || 0, date: d.date || GM.today(), note: String(d.note || '') };
            b.assets.push(asset);
            r.assetId = asset.id;
          }
          done('اتحفظت الأسطمبة');
        });
        return true;
      }
      if (a === 'plMouldCost') {
        var ms = PL.moulds(b);
        if (!ms.length) { D.toast('ضيف الأسطمبة الأول', true); return true; }
        if (!accOpts().length) { D.toast('مفيش خزنة أو حساب — ضيفه من شاشة الخزنة الأول', true); return true; }
        D.formModal('مصروف على الأسطمبة', [
          { name: 'mouldId', label: 'الأسطمبة', type: 'select', options: ms.map(function (x) { return { value: x.id, label: x.name }; }) },
          { name: 'type', label: 'النوع', type: 'select', options: [{ value: 'maintenance', label: 'صيانة' }, { value: 'running', label: 'تشغيل' }] },
          { name: 'amount', label: 'المبلغ', type: 'number', step: '0.01', value: 0 },
          { name: 'date', label: 'التاريخ', type: 'date', value: GM.today() },
          { name: 'accountId', label: 'اتدفع من', type: 'select', options: accOpts() },
          { name: 'note', label: 'البيان' }
        ], 'حفظ', function (d) {
          var amount = Number(d.amount) || 0;
          if (!(amount > 0)) return D.toast('المبلغ لازم يكون أكبر من صفر', true);
          var cat = expCatFor(d.type);
          var doc = GM.addExpense(b, { date: d.date, amount: amount, note: String(d.note || '') || (d.type === 'maintenance' ? 'صيانة أسطمبة' : 'تشغيل أسطمبة'), accountId: d.accountId, cat: cat.id });
          if (!doc || doc.error) return D.toast((doc && doc.error) || 'مش هينفع نسجّل المصروف', true);
          var r = PL.addMouldCost(b, { mouldId: d.mouldId, type: d.type, amount: amount, date: d.date, note: d.note, docId: doc.id, docNo: doc.no });
          if (fail(r)) return;
          done('اتسجل المصروف ' + doc.no);
        });
        return true;
      }
      if (a === 'plSendRaw') {
        var prod0 = PL.product(b);
        if (!prod0) { D.toast('اظبط المنتج الأول', true); return true; }
        var injs = PL.otherWhs(b);
        if (!injs.length) { D.toast('ضيف المحقن الأول (مخزن عند الغير)', true); return true; }
        var stores = whOpts(false);
        if (!stores.length) { D.toast('مفيش مخزن عندك', true); return true; }
        D.formModal('ابعت خامة للراجل', [
          { name: 'fromWh', label: 'من مخزني', type: 'select', options: stores },
          { name: 'toWh', label: 'عند', type: 'select', options: injs.map(function (w) { return { value: w.id, label: w.party || w.name }; }) },
          { name: 'kg', label: 'الكيلو', type: 'number', step: '0.01', value: 0 },
          { name: 'date', label: 'التاريخ', type: 'date', value: GM.today() }
        ], 'تحويل', function (d) {
          var kg = Number(d.kg) || 0;
          if (!(kg > 0)) return D.toast('الكيلو لازم يكون أكبر من صفر', true);
          var have = PL.physicalAt(b, prod0.rawItemId, d.fromWh);
          if (have + 1e-9 < kg) return D.toast('الخامة في المخزن ده ' + fmt(have) + ' كجم بس', true);
          var tr = GM.createTransfer(b, { fromWh: d.fromWh, toWh: d.toWh, date: d.date, lines: [{ itemId: prod0.rawItemId, qty: kg }] });
          if (!tr || tr.error) return D.toast((tr && tr.error) || 'مش هينفع التحويل', true);
          done('اتبعت ' + fmt(kg) + ' كجم — ' + tr.no);
        });
        return true;
      }
      if (a === 'plNewRun') {
        var prod1 = PL.product(b);
        if (!prod1) { D.toast('اظبط المنتج الأول', true); return true; }
        var injs1 = PL.otherWhs(b);
        if (!injs1.length) { D.toast('ضيف المحقن الأول (مخزن عند الغير)', true); return true; }
        var mouldOpts = [{ value: '', label: 'من غير أسطمبة' }].concat(PL.moulds(b).map(function (x) { return { value: x.id, label: x.name }; }));
        D.formModal('تشغيلة جديدة', [
          { name: 'date', label: 'التاريخ', type: 'date', value: GM.today() },
          { name: 'injectorWhId', label: 'عند مين', type: 'select', options: injs1.map(function (w) { return { value: w.id, label: w.party || w.name }; }) },
          { name: 'mouldId', label: 'الأسطمبة', type: 'select', options: mouldOpts },
          { name: 'kgIssued', label: 'خامة اتحقنت (كجم)', type: 'number', step: '0.01', value: 0 },
          { name: 'qtyProduced', label: 'عدد المفاتيح الطالعة', type: 'number', step: '1', value: 0 },
          { name: 'wastageKg', label: 'الهالك (كجم)', type: 'number', step: '0.01', value: 0 },
          { name: 'runCost', label: 'تكلفة التشغيل (اللي بيدفعه للراجل)', type: 'number', step: '0.01', value: 0 },
          { name: 'note', label: 'ملاحظات' }
        ], 'حفظ التشغيلة', function (d) {
          d.productId = prod1.id;
          var r = PL.addRun(b, d);
          if (fail(r)) return;
          done('اتسجلت ' + r.no + ' — تكلفة المفتاح ' + fmt(r.costPerValve) + ' ج.م');
        });
        return true;
      }
      if (a === 'plRevRun') {
        var id = t.dataset.plId;
        D.confirmBox('عكس التشغيلة', 'هيترجع المخزون زي ما كان، والمستند بيتعلّم «معكوس». مفيش حاجة بتتمسح.', 'اعكس', function () {
          var r = PL.reverseRun(b, id);
          if (fail(r)) return;
          done('اتعكست');
        }, true);
        return true;
      }
      if (a === 'plPartners') {
        var ps = PL.partners(b);
        /* الكابتن سمّى التلاتة بنفسه (٢:٠١ ص، «غنيم / رضا / شيرين / النسبة بتساوي على ٣»)،
           فالفورم بيفتح مليان بيهم بالتساوي. الأنصبة قابلة للتعديل. */
        if (!ps.length) ps = [{ name: 'غنيم', share: 33.34 }, { name: 'رضا', share: 33.33 }, { name: 'شيرين', share: 33.33 }];
        var rows = [0, 1, 2, 3].map(function (i) {
          var p = ps[i] || {};
          return '<div style="display:flex;gap:8px;margin-bottom:8px">' +
            '<input class="pl-pn" data-i="' + i + '" placeholder="اسم الشريك" value="' + esc(p.name || '') + '" style="flex:2;padding:8px">' +
            '<input class="pl-ps" data-i="' + i + '" type="number" step="0.01" placeholder="%" value="' + (p.share == null ? '' : p.share) + '" style="flex:1;padding:8px">' +
            '</div>';
        }).join('');
        D.openModal('الشركاء وأنصبتهم',
          '<p class="muted" style="line-height:1.8;margin:0 0 10px">اكتب اسم كل شريك ونصيبه في المية. لازم المجموع 100%. اللي بيفضل فاضي بيتشال.</p>' + rows +
          '<p class="muted" style="font-size:11.5px;line-height:1.7;margin:0">مفيش نصيب ثابت في البرنامج — إنت اللي بتكتبه.</p>',
          '<button class="btn ghost" data-close>إلغاء</button><button class="btn primary" id="plPSave">حفظ</button>');
        document.getElementById('plPSave').onclick = function () {
          var names = document.querySelectorAll('.pl-pn'), shares = document.querySelectorAll('.pl-ps');
          var list = [];
          for (var i = 0; i < names.length; i++) {
            var nm = String(names[i].value || '').trim(), sh = String(shares[i].value || '').trim();
            if (!nm && !sh) continue;
            list.push({ name: nm, share: Number(sh) || 0 });
          }
          var r = PL.savePartners(b, list);
          if (fail(r)) return;
          D.closeModal(); done('اتحفظ الشركاء');
        };
        return true;
      }
      if (a === 'plPartnersEqual') {
        D.confirmBox('الشركاء بالتساوي',
          'هيتحفظوا: غنيم 33.34% · رضا 33.33% · شيرين 33.33% — المجموع 100% بالظبط. تقدر تعدّل الأنصبة بعدين من «تعديل الأنصبة».',
          'حفظ', function () {
            var r = PL.savePartners(b, [{ name: 'غنيم', share: 33.34 }, { name: 'رضا', share: 33.33 }, { name: 'شيرين', share: 33.33 }]);
            if (fail(r)) return;
            done('اتحفظوا بالتساوي — الفرق 0.01% على غنيم عشان المجموع 100%');
          });
        return true;
      }
      if (a === 'plDist') {
        var bal1 = PL.balances(b);
        if (!bal1.partners.length) { D.toast('حدّد الشركاء الأول', true); return true; }
        var pr1 = GM.profitFor(b, (b.meta && b.meta.startDate) || '0000-01-01', '9999-12-31');
        var dist0 = PL.read(b).dists.reduce(function (s, d) { return s + (d.reversed ? 0 : d.amount); }, 0);
        var left = PL.r2(pr1.profit - dist0);
        D.formModal('توزيع ربح', [
          { name: 'amount', label: 'المبلغ (الباقي من الربح ' + fmt(left) + ' ج.م)', type: 'number', step: '0.01', value: left > 0 ? left : 0 },
          { name: 'date', label: 'التاريخ', type: 'date', value: GM.today() },
          { name: 'note', label: 'ملاحظة' }
        ], 'وزّع', function (d) {
          var r = PL.distribute(b, { amount: Number(d.amount) || 0, date: d.date, note: d.note, basis: 'profit' });
          if (fail(r)) return;
          done('اتوزّع ' + fmt(r.amount) + ' ج.م على ' + r.lines.length + ' شريك — ' + r.no);
        });
        return true;
      }
      if (a === 'plTransfer') {
        var ps2 = PL.partners(b);
        if (ps2.length < 2) { D.toast('محتاج شريكين على الأقل', true); return true; }
        var opts2 = ps2.map(function (x) { return { value: x.id, label: x.name }; });
        D.formModal('تحويل أرباح بين الشركاء', [
          { name: 'fromId', label: 'من', type: 'select', options: opts2 },
          { name: 'toId', label: 'إلى', type: 'select', options: opts2 },
          { name: 'amount', label: 'المبلغ', type: 'number', step: '0.01', value: 0 },
          { name: 'date', label: 'التاريخ', type: 'date', value: GM.today() },
          { name: 'note', label: 'ملاحظة' }
        ], 'حوّل', function (d) {
          var r = PL.transfer(b, d);
          if (fail(r)) return;
          done('اتحوّل ' + fmt(r.amount));
        });
        return true;
      }
      if (a === 'plPaid') {
        var paid = t.dataset.plPaid === '1';
        var r2 = PL.markPaid(b, t.dataset.plId, t.dataset.plPid, paid);
        if (fail(r2)) return true;
        done(paid ? 'اتعلّم كمصروف' : 'اتشال علامة الصرف');
        return true;
      }
      if (a === 'plExcel') {
        if (D.hidePrices()) { D.toast('حساب الإدخال ممنوع يصدّر أسعار', true); return true; }
        D.exportWorkbook();
        return true;
      }
      return false;
    }

    return { screen: screen, act: act };
  }

  return { create: create };
})();
if (typeof module !== 'undefined') module.exports = GM_PLASTICS_SCREEN;
