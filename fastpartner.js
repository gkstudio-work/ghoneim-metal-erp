/* GHONEIM METAL — وحدة «الشريك السريع» (ملف مستقل تمامًا: من غير DOM، من غير قاعدة بيانات،
   من غير localStorage، ومن غير أي require). نفس روح cheques.js: دوال نقية بتاخد الدفتر
   وبترجّع {ok: ...} أو {error: ...}، والدفتر الأصلي مابيتغيّرش خالص — اللي بيتغيّر بيبقى
   في نسخة جديدة بترجع في .book

   الفكرة الأساسية:
   - الشريك السريع شخص من برّه بيدّي الشركة فلوس (رأس مال) نتاجر بيها. منفصل تمامًا عن
     «الشريك الأساسي» اللي دخل مع الكابتن 50/50 في الشركة — مفيش أي خلط بينهم.
   - الفلوس بتفضل «دايرة»: رأس المال يفضل في الشركة ويشتغل في صفقة ورا صفقة، شهر ورا شهر.
     عشان كده رأس المال بيتقسم لـ:
       محجوز في صفقات مفتوحة  +  رصيد حر (مش شغال في حاجة دلوقتي)
     ولازم المحجوز ما يزيدش عن رأس المال أبدًا.
   - كل صفقة: رأس مال مخصص + إيراد − (تكلفة البضاعة + مصاريف الصفقة) = ربح صافي.
     الربح الصافي بيتقسم:
       50% للشريك السريع، و50% للجهة بتاعتنا مقسومة نصين:
       25% لحساب الكابتن شخصيًا و25% لحساب شركة غنيم ميتال.
     حصة الشركة بتتسجل مستند إيراد حقيقي في نفس دفتر logic.js (kind='income'، ref='PARTNER-SHARE').
   - حساب الشريك: رأس المال + الأرباح المتراكمة − المسحوبات = الرصيد.
     الشريك يقدر يسحب من أرباحه، أو يسيّب أرباحه تزوّد رأس ماله (compound)، أو يمشي:
     يستلم أصل رأس ماله ويقفل حسابه — بشرط مفيش صفقات مفتوحة ليه.

   قرارات التصميم (مكتوبة هنا عشان أي حد يقرا الملف يعرف ليه):
   1) التقريب: كل مبلغ بيتقرّب لقرشين (r2)، والفرق اللي بيفضل من التقريب بيتحمّل على حصة
      الشركة — يعني حصة الشريك وحصة الكابتن بيتحسبوا الأول بالتقريب، وحصة الشركة =
      الربح الصافي − الاتنين. كده مجموع الأنصبة الأربعة = الربح الصافي بالظبط، ومافيش قرش بيضيع.
   2) الصفقة الخسرانة (ربح صافي سالب) مسموحة، وبالقاعدة اللي الكابتن حددها بنفسه:
      «الشريك السريع عشان أجيبه وأكسبه ليا، أنا اللي هبقى متحمل خسارته».
      يعني: نصيب الشريك = صفر ومابيتحملش أي خسارة ورأس ماله بيفضل زي ما هو ويرجع له كامل،
      والخسارة كلها على الكابتن (نصيبه = الربح الصافي السالب)، وحصة الشركة = صفر ومن غير
      مستند إيراد. كشف حساب الشريك بيوري الخسارة كسطر «خسارة على الكابتن» بتأثير صفر على
      رصيده — مش خصم من فلوسه. الصفقة اللي ربحها صفر بتتقفل عادي ومن غير أي أنصبة.
   3) إغلاق حساب الشريك بيرجّع له أصل رأس ماله + أي أرباح متبقية لسه ما سحبهاش، وبعدها
      الرصيد = صفر والحساب مقفول. مفيش أرباح بتتبلع ولا رصيد بيعلّق.
   4) مستند إيراد الشركة بيتسجل من غير أي حركة خزنة (pay فاضية): فلوس الصفقة نفسها مش
      داخلة دفتر الشركة (مفيش خزنة اتحددت للصفقة)، والمستند هنا بيسجل حصة الشركة في الربح
      بس. لو الكابتن عايز الحصة تدخل الخزنة كمان، دي خطوة تانية منفصلة.
   5) التخصيص لصفقة مفتوحة بيقبل زيادة (top-up): الصفقة الواحدة ممكن تتخصص لها دفعات
      ورا بعض، وكل دفعة بتتسجل في allocations. الصفقة المقفولة مابتتلمسش خالص.
   6) الحركة اللي مابتعملش تغيير في الرصيد (زي تراكم الأرباح: من الأرباح لرأس المال)
      بتتسجل في الكشف بمبلغها وبتأثير صفر على الرصيد — عشان تبان في التاريخ من غير ما
      تلبّس الرصيد.

   الاستخدام:
     var r = FASTPARTNER.addFastPartner(book, { name: 'عمرو', phone: '0100...', capital: 10000, date: '2026-12-01' });
     if (r.error) ... else book = r.book;
*/
var FASTPARTNER = (function () {
  'use strict';

  /* ---------- الثوابت ---------- */
  var SPLIT = { partner: 0.5, captain: 0.25, company: 0.25 };

  var P_STATUS = { active: 'active', closed: 'closed' };
  var P_STATUS_AR = { active: 'نشط', closed: 'مقفول' };
  var DEAL_STATUS = { open: 'open', closed: 'closed' };
  var DEAL_STATUS_AR = { open: 'مفتوحة', closed: 'مقفولة' };

  var MOVE = {
    capitalIn: 'capital_in',
    dealProfit: 'deal_profit',
    withdrawProfit: 'withdraw_profit',
    compound: 'compound',
    withdrawCapital: 'withdraw_capital',
    capitalReturn: 'capital_return',
    profitPayout: 'profit_payout',
    close: 'close',
    reversal: 'reversal',
    captainLoss: 'captain_loss'
  };
  var MOVE_AR = {
    capital_in: 'إيداع رأس مال',
    deal_profit: 'ربح صفقة',
    withdraw_profit: 'سحب أرباح',
    compound: 'تراكم أرباح في رأس المال',
    withdraw_capital: 'سحب من رأس المال',
    capital_return: 'إرجاع رأس المال',
    profit_payout: 'صرف أرباح عند الإغلاق',
    close: 'إغلاق الحساب',
    reversal: 'عكس حركة',
    captain_loss: 'خسارة على الكابتن'
  };

  /* ---------- أدوات صغيرة ---------- */
  function num(n) { var v = Number(n); return isFinite(v) ? v : 0; }
  /* التقريب لقرشين — بنزوّد جزء صغير جدًا عشان الحالات اللي زي 1.005 ما تنزلش لـ1.00 */
  function r2(n) {
    var v = num(n);
    return Math.round(v * 100 + (v < 0 ? -1e-7 : 1e-7)) / 100;
  }
  function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
  function nowISO() { return new Date().toISOString(); }
  function todayStr() { return new Date().toISOString().slice(0, 10); }
  function isDate(s) {
    return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z'));
  }
  function uid(p) { return (p || 'x') + Math.random().toString(36).slice(2, 9); }
  function fmt(n) {
    if (n === null || n === undefined || isNaN(n)) n = 0;
    var neg = n < 0, a = Math.abs(Number(n));
    var s = (Math.round(a * 100) / 100).toFixed(2).split('.');
    var ip = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    var out = (s[1] === '00' ? ip : ip + '.' + s[1]);
    return (neg ? '-' : '') + out;
  }
  function money(n) { return fmt(n) + ' ج.م'; }
  function str(s) { return String(s == null ? '' : s).trim(); }

  /* ---------- الدفتر ---------- */
  function emptyBook(startDate) {
    return {
      v: 1,
      meta: { company: 'GHONEIM METAL', startDate: startDate || todayStr(), currency: 'EGP' },
      items: [], whs: [{ id: 'w1', name: 'المخزن الرئيسي' }],
      partners: [], accounts: [{ id: 'a1', name: 'الخزنة', kind: 'cash', opening: 0 }],
      docs: [], moves: [], audit: [], users: [], stages: [], assets: [],
      seq: {},
      fastPartners: [], fastDeals: [], fastMoves: []
    };
  }
  /* نسخة جديدة من الدفتر فيها أماكن الشريك السريع — الدفتر اللي بيدخل مابيتغيّرش */
  function bookWithFast(book) {
    var nb = clone(book) || {};
    if (!(nb.fastPartners instanceof Array)) nb.fastPartners = [];
    if (!(nb.fastDeals instanceof Array)) nb.fastDeals = [];
    if (!(nb.fastMoves instanceof Array)) nb.fastMoves = [];
    if (!(nb.docs instanceof Array)) nb.docs = [];
    if (!nb.seq || typeof nb.seq !== 'object') nb.seq = {};
    if (!nb.meta || typeof nb.meta !== 'object') nb.meta = {};
    return nb;
  }
  function takeNo(nb, key) {
    nb.seq[key] = (nb.seq[key] || 0) + 1;
    return key + '-' + String(nb.seq[key]).padStart(5, '0');
  }
  function isBook(b) { return !!b && typeof b === 'object' && !(b instanceof Array); }

  /* ---------- قراءة أساسية ---------- */
  function partnerById(book, id) {
    return ((book && book.fastPartners) || []).filter(function (p) { return p.id === id; })[0] || null;
  }
  function dealById(book, dealId) {
    var key = str(dealId);
    return ((book && book.fastDeals) || []).filter(function (d) { return d.id === key; })[0] || null;
  }
  function partnerBalance(p) {
    if (!p) return 0;
    return r2(num(p.capital) + num(p.profitEarned) - num(p.profitWithdrawn) - num(p.profitCompounded));
  }
  function availableProfit(p) {
    if (!p) return 0;
    return r2(num(p.profitEarned) - num(p.profitWithdrawn) - num(p.profitCompounded));
  }
  /* رأس المال المحجوز في صفقات مفتوحة */
  function allocatedCapital(book, partnerId) {
    return r2(((book && book.fastDeals) || []).reduce(function (s, d) {
      if (d.partnerId !== partnerId) return s;
      if (d.status !== DEAL_STATUS.open) return s;
      return s + num(d.capital);
    }, 0));
  }
  function freeCapital(book, partnerId) {
    var p = partnerById(book, partnerId);
    if (!p) return 0;
    return r2(num(p.capital) - allocatedCapital(book, partnerId));
  }
  function openDealsOf(book, partnerId) {
    return ((book && book.fastDeals) || []).filter(function (d) {
      return d.partnerId === partnerId && d.status === DEAL_STATUS.open;
    });
  }
  /* كل أرقام الشريك في مكان واحد */
  function partnerBalances(book, partnerId) {
    var p = partnerById(book, partnerId);
    if (!p) return null;
    var alloc = allocatedCapital(book, partnerId);
    return {
      capital: r2(p.capital),
      allocated: alloc,
      free: r2(num(p.capital) - alloc),
      profitEarned: r2(p.profitEarned),
      profitWithdrawn: r2(p.profitWithdrawn),
      profitCompounded: r2(p.profitCompounded),
      availableProfit: availableProfit(p),
      balance: partnerBalance(p),
      captainEarned: r2(p.captainEarned),
      companyEarned: r2(p.companyEarned),
      captainLoss: r2(p.lossOnCaptain),
      openDeals: openDealsOf(book, p.id).length,
      status: p.status
    };
  }

  /* ---------- تسجيل حركة في كشف الحساب ----------
     الحركة بتتسجل بعد ما حالة الشريك اتغيّرت، فرصيد الشريك ساعتها هو «الرصيد بعد الحركة»
     بالظبط، واللي قبله = بعد − تأثير الحركة. */
  function pushMove(nb, p, data) {
    var delta = r2(num(data.delta));
    var after = partnerBalance(p);
    var before = r2(after - delta);
    var move = {
      id: uid('fm'),
      partnerId: p.id,
      seq: (nb.fastMoves.length || 0) + 1,
      date: data.date || todayStr(),
      kind: data.kind,
      kindAr: MOVE_AR[data.kind] || data.kind,
      amount: r2(num(data.amount)),
      delta: delta,
      balanceBefore: before,
      balanceAfter: after,
      ref: str(data.ref),
      note: str(data.note),
      createdAt: nowISO()
    };
    nb.fastMoves.push(move);
    return move;
  }

  /* ================================================================
     1) إضافة شريك سريع
     ================================================================ */
  function addFastPartner(book, data) {
    if (!isBook(book)) return { error: 'الدفتر غير صالح' };
    var i = data || {};
    var name = str(i.name);
    if (!name) return { error: 'اسم الشريك مطلوب' };
    var capital = r2(i.capital);
    if (!(capital > 0)) return { error: 'رأس المال لازم يكون رقم أكبر من صفر' };
    var date = i.date || todayStr();
    if (!isDate(date)) return { error: 'تاريخ الإيداع لازم يكون بصيغة YYYY-MM-DD' };
    var phone = str(i.phone);
    if (phone) {
      var digits = phone.replace(/[^0-9]/g, '');
      if (digits.length < 7) return { error: 'رقم تليفون الشريك مش مظبوط — اكتبه أرقام كفاية' };
    }
    var dup = ((book && book.fastPartners) || []).filter(function (p) {
      return p.name === name && p.status !== P_STATUS.closed;
    })[0];
    if (dup) return { error: 'فيه شريك سريع مسجل بنفس الاسم (' + dup.no + ') — لو ده شخص تاني زوّد حاجة تميّزه' };

    var nb = bookWithFast(book);
    var p = {
      id: uid('fp'),
      no: takeNo(nb, 'FP'),
      name: name,
      phone: phone,
      status: P_STATUS.active,
      capital: capital,
      profitEarned: 0,
      profitWithdrawn: 0,
      profitCompounded: 0,
      captainEarned: 0,
      companyEarned: 0,
      lossOnCaptain: 0,
      note: str(i.note),
      createdAt: nowISO(),
      closedAt: ''
    };
    nb.fastPartners.push(p);
    pushMove(nb, p, {
      date: date, kind: MOVE.capitalIn, amount: capital, delta: capital,
      ref: p.no, note: 'رأس مال داخل الشركة'
    });
    return { ok: p, book: nb };
  }

  /* ================================================================
     2) تخصيص رأس مال لصفقة
     ================================================================ */
  function allocateToDeal(book, partnerId, data) {
    if (!isBook(book)) return { error: 'الدفتر غير صالح' };
    var i = data || {};
    var p = partnerById(book, partnerId);
    if (!p) return { error: 'الشريك السريع مش موجود' };
    if (p.status === P_STATUS.closed) return { error: 'حساب ' + p.name + ' مقفول — مينفعش تخصص له رأس مال' };
    var dealId = str(i.dealId);
    if (!dealId) return { error: 'رقم الصفقة مطلوب' };
    var capital = r2(i.capital);
    if (!(capital > 0)) return { error: 'المبلغ المخصص للصفقة لازم يكون أكبر من صفر' };
    var date = i.date || todayStr();
    if (!isDate(date)) return { error: 'تاريخ التخصيص لازم يكون بصيغة YYYY-MM-DD' };

    var existing = dealById(book, dealId);
    if (existing) {
      if (existing.status === DEAL_STATUS.closed) {
        return { error: 'الصفقة ' + dealId + ' مقفولة — مابتتعدلش' };
      }
      if (existing.partnerId !== p.id) {
        return { error: 'الصفقة ' + dealId + ' مخصصة لشريك تاني (' + existing.partnerName + ')' };
      }
    }
    var free = freeCapital(book, p.id);
    if (capital > free) {
      return { error: 'المتاح من رأس مال ' + p.name + ' ' + money(free) + ' بس — الطلب ' + money(capital) +
        (allocatedCapital(book, p.id) > 0 ? ' (فيه ' + money(allocatedCapital(book, p.id)) + ' محجوز في صفقات مفتوحة)' : '') };
    }

    var nb = bookWithFast(book);
    var deal = dealById(nb, dealId);
    if (!deal) {
      deal = {
        id: dealId,
        no: takeNo(nb, 'FD'),
        partnerId: p.id,
        partnerName: p.name,
        status: DEAL_STATUS.open,
        capital: 0,
        allocations: [],
        date: date,
        closedDate: '',
        revenue: 0, cogs: 0, expenses: 0, net: 0,
        shares: { partner: 0, captain: 0, company: 0 },
        docId: '', docNo: '',
        note: str(i.note),
        createdAt: nowISO()
      };
      nb.fastDeals.push(deal);
    }
    deal.capital = r2(num(deal.capital) + capital);
    deal.allocations.push({ date: date, amount: capital });
    if (i.note) deal.note = str(i.note);
    var np = partnerById(nb, p.id);
    return { ok: deal, book: nb, partner: np };
  }

  /* ================================================================
     3) إغلاق صفقة: حساب الربح الصافي وتوزيع الأنصبة
     ================================================================ */
  function splitProfit(net) {
    var total = r2(net);
    /* صفقة خسرانة: الشريك مابيتحملش خسارة (صفر)، والخسارة كلها على الكابتن، والشركة صفر.
       المجموع بيساوي الربح الصافي بالظبط (0 + السالب + 0). */
    if (total < 0) return { net: total, partner: 0, captain: total, company: 0, loss: true };
    var partnerShare = r2(total * SPLIT.partner);
    var captainShare = r2(total * SPLIT.captain);
    /* فرق التقريب كله على الشركة — كده المجموع بيساوي الربح الصافي بالظبط */
    var companyShare = r2(total - partnerShare - captainShare);
    return { net: total, partner: partnerShare, captain: captainShare, company: companyShare, loss: false };
  }

  function closeDeal(book, dealId, data) {
    if (!isBook(book)) return { error: 'الدفتر غير صالح' };
    var i = data || {};
    var deal = dealById(book, dealId);
    if (!deal) return { error: 'الصفقة ' + str(dealId) + ' مش موجودة' };
    if (deal.status === DEAL_STATUS.closed) {
      return { error: 'الصفقة ' + deal.id + ' مقفولة قبل كده — مابتتقفلش مرتين ومابتتعدلش' };
    }
    var p = partnerById(book, deal.partnerId);
    if (!p) return { error: 'شريك الصفقة مش موجود في الدفتر' };
    var date = i.date || todayStr();
    if (!isDate(date)) return { error: 'تاريخ الإغلاق لازم يكون بصيغة YYYY-MM-DD' };

    var revenue = r2(i.revenue);
    var cogs = r2(i.cogs);
    var expenses = r2(i.expenses);
    if (!(revenue >= 0)) return { error: 'الإيراد لازم يكون رقم صفر أو أكبر' };
    if (!(cogs >= 0)) return { error: 'تكلفة البضاعة لازم تكون رقم صفر أو أكبر' };
    if (!(expenses >= 0)) return { error: 'مصاريف الصفقة لازم تكون رقم صفر أو أكبر' };

    var net = r2(revenue - cogs - expenses);
    var sh = splitProfit(net);
    if (r2(sh.partner + sh.captain + sh.company) !== sh.net) {
      return { error: 'خطأ داخلي في تقريب الأنصبة — العملية اتلغت' };
    }

    var nb = bookWithFast(book);
    var nd = dealById(nb, deal.id);
    var np = partnerById(nb, deal.partnerId);
    nd.status = DEAL_STATUS.closed;
    nd.closedDate = date;
    nd.revenue = revenue;
    nd.cogs = cogs;
    nd.expenses = expenses;
    nd.net = sh.net;
    nd.shares = { partner: sh.partner, captain: sh.captain, company: sh.company };
    nd.loss = !!sh.loss;

    if (sh.partner > 0) {
      np.profitEarned = r2(num(np.profitEarned) + sh.partner);
      pushMove(nb, np, {
        date: date, kind: MOVE.dealProfit, amount: sh.partner, delta: sh.partner,
        ref: nd.id, note: 'نصيب ' + np.name + ' من ربح الصفقة ' + nd.id
      });
    }
    np.captainEarned = r2(num(np.captainEarned) + sh.captain);
    np.companyEarned = r2(num(np.companyEarned) + sh.company);
    /* خسارة: بتتسجل في كشف الشريك كسطر بيوري الخسارة، بتأثير صفر على رصيده */
    if (sh.loss) {
      np.lossOnCaptain = r2(num(np.lossOnCaptain) + Math.abs(sh.net));
      pushMove(nb, np, {
        date: date, kind: MOVE.captainLoss, amount: r2(Math.abs(sh.net)), delta: 0, ref: nd.id,
        note: 'الصفقة خسرت ' + money(Math.abs(sh.net)) + ' — الخسارة على الكابتن، والشريك مابيتحملش حاجة'
      });
    }

    /* حصة الشركة: مستند إيراد حقيقي في نفس دفتر logic.js */
    var doc = null;
    if (sh.company > 0) {
      doc = {
        id: uid('d'),
        kind: 'income',
        no: takeNo(nb, 'IN'),
        date: date,
        note: 'حصة شركة غنيم ميتال من ربح الصفقة ' + nd.id + ' — شريك ' + np.name,
        source: 'PARTNER-SHARE',
        ref: 'PARTNER-SHARE',
        status: 'posted',
        lines: [{ id: uid('l'), qty: 1, price: sh.company }],
        pay: [],
        fastPartnerId: np.id,
        dealId: nd.id
      };
      nb.docs.push(doc);
      nd.docId = doc.id;
      nd.docNo = doc.no;
    }

    return {
      ok: {
        deal: nd,
        shares: { net: sh.net, partner: sh.partner, captain: sh.captain, company: sh.company, loss: !!sh.loss },
        doc: doc,
        partner: np
      },
      book: nb
    };
  }

  /* ================================================================
     4) سحب أرباح
     ================================================================ */
  function withdrawProfit(book, partnerId, data) {
    if (!isBook(book)) return { error: 'الدفتر غير صالح' };
    var i = data || {};
    var p = partnerById(book, partnerId);
    if (!p) return { error: 'الشريك السريع مش موجود' };
    if (p.status === P_STATUS.closed) return { error: 'حساب ' + p.name + ' مقفول — مفيش سحب' };
    var amount = r2(i.amount);
    if (!(amount > 0)) return { error: 'مبلغ السحب لازم يكون أكبر من صفر' };
    var date = i.date || todayStr();
    if (!isDate(date)) return { error: 'تاريخ السحب لازم يكون بصيغة YYYY-MM-DD' };
    var avail = availableProfit(p);
    if (amount > avail) {
      return { error: 'الأرباح المتاحة لـ' + p.name + ' ' + money(avail) + ' بس — الطلب ' + money(amount) };
    }

    var nb = bookWithFast(book);
    var np = partnerById(nb, p.id);
    np.profitWithdrawn = r2(num(np.profitWithdrawn) + amount);
    var move = pushMove(nb, np, {
      date: date, kind: MOVE.withdrawProfit, amount: amount, delta: -amount,
      ref: p.no, note: str(i.note) || 'سحب من الأرباح'
    });
    return { ok: move, book: nb, partner: np };
  }

  /* ================================================================
     5) تراكم الأرباح: الأرباح تتحول رأس مال
     ================================================================ */
  function compoundProfit(book, partnerId, data) {
    if (!isBook(book)) return { error: 'الدفتر غير صالح' };
    var i = data || {};
    var p = partnerById(book, partnerId);
    if (!p) return { error: 'الشريك السريع مش موجود' };
    if (p.status === P_STATUS.closed) return { error: 'حساب ' + p.name + ' مقفول — مفيش تراكم' };
    var amount = r2(i.amount);
    if (!(amount > 0)) return { error: 'مبلغ التراكم لازم يكون أكبر من صفر' };
    var date = i.date || todayStr();
    if (!isDate(date)) return { error: 'تاريخ التراكم لازم يكون بصيغة YYYY-MM-DD' };
    var avail = availableProfit(p);
    if (amount > avail) {
      return { error: 'الأرباح المتاحة لـ' + p.name + ' ' + money(avail) + ' بس — الطلب ' + money(amount) };
    }

    var nb = bookWithFast(book);
    var np = partnerById(nb, p.id);
    np.profitCompounded = r2(num(np.profitCompounded) + amount);
    np.capital = r2(num(np.capital) + amount);
    /* الرصيد الكلي مابيتغيّرش: الفلوس اتنقلت من خانة الأرباح لخانة رأس المال */
    var move = pushMove(nb, np, {
      date: date, kind: MOVE.compound, amount: amount, delta: 0,
      ref: p.no, note: 'أرباح اتحوّلت لرأس مال — الرصيد زي ما هو'
    });
    return { ok: move, book: nb, partner: np };
  }

  /* ================================================================
     6) سحب من رأس المال
     ================================================================ */
  function withdrawCapital(book, partnerId, data) {
    if (!isBook(book)) return { error: 'الدفتر غير صالح' };
    var i = data || {};
    var p = partnerById(book, partnerId);
    if (!p) return { error: 'الشريك السريع مش موجود' };
    if (p.status === P_STATUS.closed) return { error: 'حساب ' + p.name + ' مقفول — مفيش سحب' };
    var amount = r2(i.amount);
    if (!(amount > 0)) return { error: 'مبلغ السحب لازم يكون أكبر من صفر' };
    var date = i.date || todayStr();
    if (!isDate(date)) return { error: 'تاريخ السحب لازم يكون بصيغة YYYY-MM-DD' };
    var free = freeCapital(book, p.id);
    if (amount > free) {
      return { error: 'رأس المال الحر لـ' + p.name + ' ' + money(free) + ' بس — الطلب ' + money(amount) +
        (allocatedCapital(book, p.id) > 0 ? ' (فيه ' + money(allocatedCapital(book, p.id)) + ' محجوز في صفقات مفتوحة)' : '') };
    }
    if (r2(partnerBalance(p) - amount) < 0) {
      return { error: 'السحب ده هيخلّي رصيد ' + p.name + ' بالسالب — العملية مرفوضة' };
    }

    var nb = bookWithFast(book);
    var np = partnerById(nb, p.id);
    np.capital = r2(num(np.capital) - amount);
    var move = pushMove(nb, np, {
      date: date, kind: MOVE.withdrawCapital, amount: amount, delta: -amount,
      ref: p.no, note: str(i.note) || 'سحب من أصل رأس المال'
    });
    return { ok: move, book: nb, partner: np };
  }

  /* ================================================================
     7) إغلاق حساب الشريك: إرجاع الأصل والخروج
     ================================================================ */
  function closePartner(book, partnerId, data) {
    if (!isBook(book)) return { error: 'الدفتر غير صالح' };
    var i = data || {};
    var p = partnerById(book, partnerId);
    if (!p) return { error: 'الشريك السريع مش موجود' };
    if (p.status === P_STATUS.closed) return { error: 'حساب ' + p.name + ' مقفول بالفعل' };
    var open = openDealsOf(book, p.id);
    if (open.length) {
      return { error: 'فيه ' + open.length + ' صفقة مفتوحة لـ' + p.name + ' (' +
        open.map(function (d) { return d.id; }).join('، ') + ') — اقفلها الأول وبعدين اقفل الحساب' };
    }
    var date = i.date || todayStr();
    if (!isDate(date)) return { error: 'تاريخ الإغلاق لازم يكون بصيغة YYYY-MM-DD' };

    var nb = bookWithFast(book);
    var np = partnerById(nb, p.id);
    var capitalBack = r2(np.capital);
    var profitLeft = availableProfit(np);
    var paid = r2(capitalBack + profitLeft);

    if (capitalBack > 0) {
      np.capital = 0;
      pushMove(nb, np, {
        date: date, kind: MOVE.capitalReturn, amount: capitalBack, delta: -capitalBack,
        ref: np.no, note: 'إرجاع أصل رأس المال للشريك'
      });
    }
    if (profitLeft > 0) {
      np.profitWithdrawn = r2(num(np.profitWithdrawn) + profitLeft);
      pushMove(nb, np, {
        date: date, kind: MOVE.profitPayout, amount: profitLeft, delta: -profitLeft,
        ref: np.no, note: 'أرباح متبقية اتصرفت عند الإغلاق'
      });
    }
    np.status = P_STATUS.closed;
    np.closedAt = date;
    pushMove(nb, np, {
      date: date, kind: MOVE.close, amount: 0, delta: 0,
      ref: np.no, note: 'الحساب اتقفل — إجمالي اللي اتصرف ' + money(paid)
    });

    return {
      ok: { partner: np, capitalReturned: capitalBack, profitPaid: profitLeft, totalPaid: paid },
      book: nb
    };
  }

  /* ================================================================
     8) كشف حساب الشريك
     ================================================================ */
  function partnerStatement(book, partnerId) {
    var p = partnerById(book, partnerId);
    if (!p) return { error: 'الشريك السريع مش موجود' };
    var moves = ((book && book.fastMoves) || []).filter(function (m) { return m.partnerId === p.id; });
    moves.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      return a.seq - b.seq;
    });
    var running = 0;
    var rows = moves.map(function (m) {
      running = r2(running + num(m.delta));
      return {
        id: m.id,
        date: m.date,
        kind: m.kind,
        kindAr: m.kindAr,
        amount: r2(m.amount),
        delta: r2(m.delta),
        balance: running,
        ref: m.ref,
        note: m.note,
        reversed: !!m.reversed,
        reverses: m.reverses || '',
        imported: !!m.imported
      };
    });
    var bal = partnerBalances(book, p.id);
    var deals = ((book && book.fastDeals) || []).filter(function (d) { return d.partnerId === p.id; })
      .map(function (d) {
        return {
          id: d.id, no: d.no, status: d.status, statusAr: DEAL_STATUS_AR[d.status] || d.status,
          capital: r2(d.capital), date: d.date, closedDate: d.closedDate,
          net: r2(d.net), shares: d.shares, docNo: d.docNo
        };
      });
    return {
      ok: {
        partner: { id: p.id, no: p.no, name: p.name, phone: p.phone, status: p.status, statusAr: P_STATUS_AR[p.status] || p.status, closedAt: p.closedAt },
        moves: rows,
        deals: deals,
        summary: {
          capital: bal.capital,
          allocated: bal.allocated,
          free: bal.free,
          profitEarned: bal.profitEarned,
          profitWithdrawn: bal.profitWithdrawn,
          profitCompounded: bal.profitCompounded,
          availableProfit: bal.availableProfit,
          balance: bal.balance,
          captainEarned: bal.captainEarned,
          companyEarned: bal.companyEarned,
          captainLoss: bal.captainLoss,
          openDeals: bal.openDeals,
          status: bal.status
        }
      }
    };
  }

  /* ================================================================
     9) ملخص كل الشركاء السريعين
     ================================================================ */
  function partnersSummary(book) {
    var list = ((book && book.fastPartners) || []).map(function (p) {
      var b = partnerBalances(book, p.id);
      return {
        id: p.id, no: p.no, name: p.name, phone: p.phone, status: p.status,
        statusAr: P_STATUS_AR[p.status] || p.status,
        capital: b.capital, allocated: b.allocated, free: b.free,
        profitEarned: b.profitEarned, profitWithdrawn: b.profitWithdrawn,
        profitCompounded: b.profitCompounded, availableProfit: b.availableProfit,
        balance: b.balance, captainEarned: b.captainEarned, companyEarned: b.companyEarned,
        captainLoss: b.captainLoss, openDeals: b.openDeals
      };
    });
    var totals = list.reduce(function (t, r) {
      t.capital = r2(t.capital + r.capital);
      t.allocated = r2(t.allocated + r.allocated);
      t.free = r2(t.free + r.free);
      t.profitEarned = r2(t.profitEarned + r.profitEarned);
      t.profitWithdrawn = r2(t.profitWithdrawn + r.profitWithdrawn);
      t.profitCompounded = r2(t.profitCompounded + r.profitCompounded);
      t.availableProfit = r2(t.availableProfit + r.availableProfit);
      t.balance = r2(t.balance + r.balance);
      t.captainEarned = r2(t.captainEarned + r.captainEarned);
      t.companyEarned = r2(t.companyEarned + r.companyEarned);
      t.captainLoss = r2(t.captainLoss + r.captainLoss);
      return t;
    }, { capital: 0, allocated: 0, free: 0, profitEarned: 0, profitWithdrawn: 0,
      profitCompounded: 0, availableProfit: 0, balance: 0, captainEarned: 0, companyEarned: 0, captainLoss: 0 });
    totals.partners = list.length;
    totals.active = list.filter(function (r) { return r.status === P_STATUS.active; }).length;
    return { ok: { partners: list, totals: totals } };
  }

  /* ================================================================
     10) مستند إيراد الشركة (حصة الشركة من صفقة)
     ================================================================ */
  function toCompanyIncome(book, dealId) {
    var deal = dealById(book, dealId);
    if (!deal) return { error: 'الصفقة ' + str(dealId) + ' مش موجودة' };
    if (deal.status !== DEAL_STATUS.closed) return { error: 'الصفقة ' + deal.id + ' لسه مفتوحة — مفيش ربح اتقسم' };
    var doc = ((book && book.docs) || []).filter(function (d) {
      return d.kind === 'income' && d.dealId === deal.id && !d.reversed;
    })[0];
    if (!doc) return { error: 'مفيش مستند إيراد للصفقة ' + deal.id + ' (حصة الشركة كانت صفر)' };
    return { ok: clone(doc) };
  }

  /* ================================================================
     11) عكس حركة — بنفس منطق البرنامج: الحركة الأصلية مابتتمسحش،
     بتتعلم «معكوسة» وبيتسجل جنبها حركة عكسية، والاتنين بيفضلوا في الكشف.
     ================================================================ */
  function findMove(book, partnerId, moveId) {
    return ((book && book.fastMoves) || []).filter(function (m) {
      return m.id === moveId && m.partnerId === partnerId;
    })[0] || null;
  }
  function markReversed(nb, p, m, date, reason, kindAr) {
    var rev = pushMove(nb, p, {
      date: date, kind: MOVE.reversal, amount: m.amount, delta: r2(-num(m.delta)),
      ref: m.ref, note: (kindAr ? 'عكس ' + kindAr : 'عكس حركة') + ' بتاريخ ' + m.date + (reason ? ' — ' + reason : '')
    });
    rev.reverses = m.id;
    m.reversed = true;
    m.reversedAt = nowISO();
    m.reversedBy = rev.id;
    return rev;
  }

  function reverseMove(book, partnerId, moveId, data) {
    if (!isBook(book)) return { error: 'الدفتر غير صالح' };
    var i = data || {};
    var p = partnerById(book, partnerId);
    if (!p) return { error: 'الشريك السريع مش موجود' };
    var m = findMove(book, p.id, moveId);
    if (!m) return { error: 'الحركة مش موجودة في كشف حساب ' + p.name };
    if (m.reversed) return { error: 'الحركة دي معكوسة بالفعل' };
    if (m.kind === MOVE.reversal) return { error: 'حركة العكس نفسها مابتتعكش — اعكس الحركة الأصلية بس' };
    if (m.kind === MOVE.dealProfit) {
      return { error: 'ده ربح صفقة — اعكس الصفقة نفسها (reverseDeal) عشان ترجع مفتوحة وتتقفل بالأرقام الصح' };
    }
    var date = i.date || todayStr();
    if (!isDate(date)) return { error: 'تاريخ العكس لازم يكون بصيغة YYYY-MM-DD' };
    var reason = str(i.reason);
    var amount = r2(m.amount);

    var nb = bookWithFast(book);
    var np = partnerById(nb, p.id);
    var nm = findMove(nb, p.id, moveId);

    if (nm.kind === MOVE.capitalIn) {
      var alloc = allocatedCapital(nb, np.id);
      if (r2(num(np.capital) - amount) < alloc) {
        return { error: 'رأس المال ده محجوز في صفقات مفتوحة (' + money(alloc) + ') — اقفل الصفقات الأول وبعدين اعكس الإيداع' };
      }
      np.capital = r2(num(np.capital) - amount);
    } else if (nm.kind === MOVE.withdrawProfit) {
      if (r2(num(np.profitWithdrawn) - amount) < 0) {
        return { error: 'المسحوبات المسجلة أقل من كده — راجع الكشف' };
      }
      np.profitWithdrawn = r2(num(np.profitWithdrawn) - amount);
    } else if (nm.kind === MOVE.compound) {
      var alloc2 = allocatedCapital(nb, np.id);
      if (r2(num(np.capital) - amount) < alloc2 || r2(num(np.profitCompounded) - amount) < 0) {
        return { error: 'الأرباح المتراكمة دي بقت في رأس المال وشغالة في صفقات — اقفل الصفقات الأول' };
      }
      np.capital = r2(num(np.capital) - amount);
      np.profitCompounded = r2(num(np.profitCompounded) - amount);
    } else if (nm.kind === MOVE.withdrawCapital) {
      np.capital = r2(num(np.capital) + amount);
    } else if (nm.kind === MOVE.capitalReturn || nm.kind === MOVE.profitPayout) {
      if (np.status === P_STATUS.closed) {
        return { error: 'حساب ' + np.name + ' مقفول — اعكس حركة الإغلاق الأول وبعدين اعكس ' + (nm.kindAr || 'الحركة') };
      }
      if (nm.kind === MOVE.capitalReturn) np.capital = r2(num(np.capital) + amount);
      else np.profitWithdrawn = r2(num(np.profitWithdrawn) - amount);
    } else if (nm.kind === MOVE.close) {
      np.status = P_STATUS.active;
      np.closedAt = '';
    } else {
      return { error: 'نوع الحركة ده مابيتعكش من هنا: ' + (nm.kindAr || nm.kind) };
    }

    if (partnerBalance(np) < 0) {
      return { error: 'العكس ده هيخلّي رصيد ' + np.name + ' بالسالب — العملية مرفوضة' };
    }
    var rev = markReversed(nb, np, nm, date, reason);
    return { ok: { reversal: rev, reversed: nm, partner: np }, book: nb };
  }

  /* عكس إغلاق صفقة: بيرجّع الربح، بيعكس مستند إيراد الشركة، وبيفتح الصفقة تاني */
  function reverseDeal(book, dealId, data) {
    if (!isBook(book)) return { error: 'الدفتر غير صالح' };
    var i = data || {};
    var deal = dealById(book, dealId);
    if (!deal) return { error: 'الصفقة ' + str(dealId) + ' مش موجودة' };
    if (deal.status !== DEAL_STATUS.closed) return { error: 'الصفقة ' + deal.id + ' لسه مفتوحة — مفيش إغلاق يتعكس' };
    var p = partnerById(book, deal.partnerId);
    if (!p) return { error: 'شريك الصفقة مش موجود في الدفتر' };
    if (p.status === P_STATUS.closed) return { error: 'حساب ' + p.name + ' مقفول — اعكس الإغلاق الأول' };
    var date = i.date || todayStr();
    if (!isDate(date)) return { error: 'تاريخ العكس لازم يكون بصيغة YYYY-MM-DD' };
    var reason = str(i.reason);
    var share = r2((deal.shares && deal.shares.partner) || 0);
    if (availableProfit(p) < share) {
      return { error: 'أرباح الصفقة دي اتصرفت أو اتراكمت (' + money(share) + ') — اعكس السحب أو التراكم الأول وبعدين اعكس الصفقة' };
    }

    var nb = bookWithFast(book);
    var nd = dealById(nb, deal.id);
    var np = partnerById(nb, deal.partnerId);
    var shares = nd.shares || { partner: 0, captain: 0, company: 0 };

    np.profitEarned = r2(num(np.profitEarned) - num(shares.partner));
    np.captainEarned = r2(num(np.captainEarned) - num(shares.captain));
    np.companyEarned = r2(num(np.companyEarned) - num(shares.company));

    var revs = [];
    (nb.fastMoves || []).filter(function (m) {
      return m.partnerId === np.id && m.ref === nd.id && !m.reversed &&
        (m.kind === MOVE.dealProfit || m.kind === MOVE.captainLoss);
    }).forEach(function (m) {
      revs.push(markReversed(nb, np, m, date, reason, (m.kind === MOVE.captainLoss ? 'خسارة صفقة ' : 'ربح صفقة ') + nd.id));
    });
    var rev = revs[0] || null;
    if (num(shares.captain) < 0) {
      np.lossOnCaptain = r2(num(np.lossOnCaptain) - Math.abs(num(shares.captain)));
    }

    var doc = (nb.docs || []).filter(function (d) {
      return d.kind === 'income' && d.dealId === nd.id && !d.reversed;
    })[0] || null;
    if (doc) {
      doc.reversed = true;
      doc.reversedAt = nowISO();
      doc.reason = 'عكس حصة الشركة من الصفقة ' + nd.id + (reason ? ' — ' + reason : '');
    }

    nd.reversals = nd.reversals || [];
    nd.reversals.push({
      at: nowISO(), date: date, reason: reason,
      net: r2(nd.net), shares: { partner: r2(shares.partner), captain: r2(shares.captain), company: r2(shares.company) },
      docNo: nd.docNo || ''
    });
    nd.status = DEAL_STATUS.open;
    nd.closedDate = '';
    nd.revenue = 0; nd.cogs = 0; nd.expenses = 0; nd.net = 0;
    nd.shares = { partner: 0, captain: 0, company: 0 };
    nd.docId = ''; nd.docNo = '';

    return { ok: { deal: nd, reversal: rev, reversals: revs, reversedDoc: doc, partner: np }, book: nb };
  }

  /* ================================================================
     12) التصدير والطباعة — بنفس شكل تصدير باقي البرنامج
     (sheet: {name, widths, rows, freeze, filter} وخلايا {v, t})
     ================================================================ */
  function H(a) { return a.map(function (t) { return { v: t, t: 'h' }; }); }
  function X(v) { return { v: v == null ? '' : v, t: 's' }; }
  function Dc(d) { return { v: d, t: 'd' }; }
  function Nc(n) { return { v: Number(n) || 0, t: 'n' }; }
  function Bc(n) { return { v: Number(n) || 0, t: 'nb' }; }

  function statementSheet(book, partnerId) {
    var st = partnerStatement(book, partnerId);
    if (st.error) return st;
    var s = st.ok;
    var rows = [];
    rows.push([{ v: 'كشف حساب شريك — ' + s.partner.name, t: 'ttl' }]);
    rows.push([{ v: 'رقم ' + s.partner.no + ' — ' + (s.partner.statusAr || '') +
      (s.partner.phone ? ' — ' + s.partner.phone : ''), t: 'tb' }]);
    rows.push([]);
    rows.push(H(['التاريخ', 'الحركة', 'المرجع', 'داخل', 'خارج', 'الرصيد', 'ملاحظات']));
    var totalIn = 0, totalOut = 0;
    s.moves.forEach(function (m) {
      var din = m.delta > 0 ? m.delta : 0;
      var dout = m.delta < 0 ? -m.delta : 0;
      totalIn = r2(totalIn + din);
      totalOut = r2(totalOut + dout);
      rows.push([Dc(m.date), X(m.kindAr + (m.reversed ? ' (معكوسة)' : '')), X(m.ref || ''),
        din ? Nc(din) : '', dout ? Nc(dout) : '', Nc(m.balance), X(m.note || '')]);
    });
    rows.push([{ v: 'الإجمالي', t: 'hn' }, '', '', Bc(totalIn), Bc(totalOut), Bc(s.summary.balance), '']);
    rows.push([]);
    rows.push([{ v: 'الملخص', t: 'tb' }]);
    var sum = s.summary;
    var pairs = [
      ['رأس المال', sum.capital], ['محجوز في صفقات مفتوحة', sum.allocated], ['الرصيد الحر', sum.free],
      ['إجمالي الأرباح', sum.profitEarned], ['المسحوب', sum.profitWithdrawn], ['أرباح متراكمة في رأس المال', sum.profitCompounded],
      ['الأرباح المتاحة', sum.availableProfit], ['الرصيد', sum.balance],
      ['نصيب الكابتن من صفقاته', sum.captainEarned], ['حصة الشركة من صفقاته', sum.companyEarned],
      ['خسائر على الكابتن', sum.captainLoss || 0]
    ];
    pairs.forEach(function (pr) {
      rows.push([X(pr[0]), Nc(pr[1]), '', '', '', '', '']);
    });
    rows.push([]);
    rows.push([{ v: 'الصفقات', t: 'tb' }]);
    rows.push(H(['الصفقة', 'التاريخ', 'الحالة', 'رأس المال المخصص', 'الربح الصافي', 'نصيب الشريك', 'مستند الشركة']));
    s.deals.forEach(function (d) {
      rows.push([X(d.id), Dc(d.closedDate || d.date), X(d.statusAr || ''), Nc(d.capital),
        Nc(d.net), Nc((d.shares && d.shares.partner) || 0), X(d.docNo || '')]);
    });
    return { name: 'كشف حساب الشريك — ' + s.partner.name, widths: [12, 24, 12, 13, 13, 13, 34], rows: rows, freeze: 0, filter: null };
  }

  /* نسخة نصية للطباعة أو النسخ — سطر لكل حركة */
  function statementText(book, partnerId) {
    var st = partnerStatement(book, partnerId);
    if (st.error) return st;
    var s = st.ok, sum = s.summary;
    var lines = [];
    lines.push('كشف حساب شريك — ' + s.partner.name + ' (' + s.partner.no + ')');
    lines.push('الحالة: ' + (s.partner.statusAr || '') + (s.partner.closedAt ? ' — اتقفل في ' + s.partner.closedAt : ''));
    lines.push('');
    lines.push('التاريخ | الحركة | المرجع | داخل | خارج | الرصيد');
    s.moves.forEach(function (m) {
      lines.push(m.date + ' | ' + m.kindAr + (m.reversed ? ' (معكوسة)' : '') + ' | ' + (m.ref || '-') +
        ' | ' + (m.delta > 0 ? fmt(m.delta) : '-') + ' | ' + (m.delta < 0 ? fmt(-m.delta) : '-') + ' | ' + fmt(m.balance));
    });
    lines.push('');
    lines.push('رأس المال: ' + money(sum.capital) + ' — محجوز: ' + money(sum.allocated) + ' — حر: ' + money(sum.free));
    lines.push('إجمالي الأرباح: ' + money(sum.profitEarned) + ' — المسحوب: ' + money(sum.profitWithdrawn) +
      ' — المتراكم: ' + money(sum.profitCompounded) + ' — المتاح: ' + money(sum.availableProfit));
    lines.push('الرصيد: ' + money(sum.balance));
    return { ok: { name: s.partner.name, text: lines.join('\n'), lines: lines } };
  }

  /* ---------- قراءة مساعدة للشاشات ---------- */
  function listDeals(book, filter) {
    var f = filter || {};
    return ((book && book.fastDeals) || []).filter(function (d) {
      if (f.partnerId && d.partnerId !== f.partnerId) return false;
      if (f.status && d.status !== f.status) return false;
      return true;
    }).map(clone);
  }

  return {
    SPLIT: SPLIT,
    P_STATUS: P_STATUS, P_STATUS_AR: P_STATUS_AR,
    DEAL_STATUS: DEAL_STATUS, DEAL_STATUS_AR: DEAL_STATUS_AR,
    MOVE: MOVE, MOVE_AR: MOVE_AR,
    emptyBook: emptyBook, bookWithFast: bookWithFast,
    addFastPartner: addFastPartner,
    allocateToDeal: allocateToDeal,
    closeDeal: closeDeal,
    withdrawProfit: withdrawProfit,
    compoundProfit: compoundProfit,
    withdrawCapital: withdrawCapital,
    closePartner: closePartner,
    partnerStatement: partnerStatement,
    partnersSummary: partnersSummary,
    toCompanyIncome: toCompanyIncome,
    reverseMove: reverseMove,
    reverseDeal: reverseDeal,
    statementSheet: statementSheet,
    statementText: statementText,
    findMove: findMove,
    listDeals: listDeals,
    partnerById: partnerById,
    dealById: dealById,
    partnerBalances: partnerBalances,
    partnerBalance: partnerBalance,
    availableProfit: availableProfit,
    allocatedCapital: allocatedCapital,
    freeCapital: freeCapital,
    splitProfit: splitProfit,
    r2: r2, fmt: fmt, money: money, isDate: isDate
  };
})();
if (typeof module !== 'undefined') module.exports = FASTPARTNER;
