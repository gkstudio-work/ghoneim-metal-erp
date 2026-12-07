/* GHONEIM METAL — سكربت نقل بيانات الشريك السريع من النموذج القديم للوحدة الجديدة.
   تشغيل:
     node migrate-partner.js book.json --out book-new.json
     node migrate-partner.js book.json --dry-run
     node migrate-partner.js book.json --out book-new.json --json
   (بيقرا كمان شكل {doc: {...}} اللي بيتحفظ في gm_state، وبيكتب نفس الشكل اللي قراه.)

   اللي بيعمله:
   - بيقرا db.partnerAccs (حسابات الشريك القديمة في logic.js) وينتج دفتر جديد فيه
     fastPartners / fastDeals / fastMoves، والقديم بيفضل زي ما هو (مابيتشالش).
   - بيحسب أرقام كل شريك من الدلتات القديمة (capitalDelta / profitDelta / withdrawnDelta)،
     وبيتحقق إن الرصيد الجديد = الرصيد القديم بالقرش. أي فرق = العملية بتتلغي كلها.
   - بياخد نسخة احتياطية من الملف اللي دخل قبل ما يكتب أي حاجة.
   - لو مفيش partnerAccs: بيطلع تقرير «مفيش داتا» ومابيكتبش أي ملف.

   اللي مش بيعمله: مايخترعش أنصبة. الصفقات القديمة مسجّلة فيها نصيب الشريك بس (مفيش نصيب
   كابتن ولا حصة شركة)، فبتتنقل بأنصبة كابتن/شركة = صفر وملاحظة «مستورد». ومستندات إيراد
   الشركة القديمة (ref = PARTNER-SHARE) بتفضل زي ما هي — مفيش تسجيل جديد عشان مفيش ازدواج.
*/
var fs = require('fs');
var path = require('path');
var FP = require('./fastpartner.js');

function num(n) { var v = Number(n); return isFinite(v) ? v : 0; }
function r2(n) { return FP.r2(n); }
function str(s) { return String(s == null ? '' : s).trim(); }
function uid(p) { return (p || 'x') + Math.random().toString(36).slice(2, 9); }
function nowISO() { return new Date().toISOString(); }
function todayStr() { return new Date().toISOString().slice(0, 10); }

/* نفس حساب الرصيد القديم في logic.js (accBalances) — بنستخدمه للتحقق بس */
function oldBalances(acc) {
  var b = { capital: 0, profit: 0, withdrawn: 0 };
  (acc.entries || []).forEach(function (e) {
    b.capital = r2(b.capital + num(e.capitalDelta));
    b.profit = r2(b.profit + num(e.profitDelta));
    b.withdrawn = r2(b.withdrawn + num(e.withdrawnDelta));
  });
  b.remaining = r2(b.capital + b.profit);
  return b;
}

var KIND_MAP = {
  'capital-in': { kind: 'capital_in', ar: 'إيداع رأس مال' },
  'deal': { kind: 'deal_profit', ar: 'ربح صفقة' },
  'withdraw-profit': { kind: 'withdraw_profit', ar: 'سحب أرباح' },
  'withdrawal': { kind: 'withdraw_profit', ar: 'سحب' }
};

function migratePartner(book, opts) {
  var o = opts || {};
  if (!book || typeof book !== 'object') return { error: 'الملف فاضي أو مش JSON صالح' };
  var accs = book.partnerAccs;
  if (!(accs instanceof Array) || !accs.length) {
    return {
      noData: true,
      message: 'مفيش داتا: الدفتر مفيهوش partnerAccs — مفيش أي حساب شريك قديم يتنقل، ومفيش ملف اتكتب'
    };
  }
  if ((book.fastPartners instanceof Array) && book.fastPartners.length && !o.force) {
    return { error: 'الدفتر فيه ' + book.fastPartners.length + ' شريك سريع بالنموذج الجديد بالفعل — النقل مابيتعملش مرتين (لو متأكد استخدم --force)' };
  }

  var nb = FP.bookWithFast(book);
  var warnings = [];
  var partnersReport = [];

  accs.forEach(function (acc) {
    if (!acc || typeof acc !== 'object') { warnings.push('حساب شريك مش صالح — اتخطى'); return; }
    var name = str(acc.name) || 'شريك بدون اسم';
    var old = oldBalances(acc);
    var entries = (acc.entries || []).slice();

    /* أرقام الشريك: رأس المال من capitalDelta، والأرباح المكتسبة من حركات الصفقات بس */
    var capital = 0, profitBalance = 0, earned = 0;
    entries.forEach(function (e) {
      capital = r2(capital + num(e.capitalDelta));
      profitBalance = r2(profitBalance + num(e.profitDelta));
      var isDeal = e.type === 'deal';
      var isDealReversal = e.type === 'reversal' && /ربح صفقة/.test(String(e.label || ''));
      if (isDeal || isDealReversal) earned = r2(earned + num(e.profitDelta));
    });
    var withdrawn = r2(earned - profitBalance);
    if (withdrawn < 0) warnings.push(name + ': المسحوبات المحسوبة سالبة (' + withdrawn + ') — راجع كشف الحساب القديم');
    if (earned < 0) warnings.push(name + ': أرباح متراكمة سالبة (' + earned + ') — النموذج القديم كان بيخصم الخسارة من الشريك؛ ' +
      'الأرقام المستوردة اتحفظت زي ما هي (مش بنعيد كتابة تاريخ)، بس من هنا ورايح الخسارة على الكابتن لوحده');

    nb.seq.FP = (nb.seq.FP || 0) + 1;
    var p = {
      id: uid('fp'),
      no: 'FP-' + String(nb.seq.FP).padStart(5, '0'),
      name: name,
      phone: str(acc.phone),
      status: acc.status === 'closed' ? 'closed' : 'active',
      capital: r2(capital),
      profitEarned: r2(earned),
      profitWithdrawn: r2(withdrawn),
      profitCompounded: 0,
      captainEarned: 0,
      companyEarned: 0,
      note: str(acc.note) ? str(acc.note) : 'مستورد من نموذج حساب الشريك القديم',
      imported: true,
      oldAccountId: acc.id,
      createdAt: acc.createdAt || nowISO(),
      closedAt: ''
    };
    nb.fastPartners.push(p);

    /* الحركات: حركة لكل دلتا، والرصيد الجاري محسوب بالترتيب */
    var seq = 0, bal = 0;
    var addMove = function (date, kind, ar, amount, delta, ref, note) {
      seq += 1;
      bal = r2(bal + delta);
      nb.fastMoves.push({
        id: uid('fm'), partnerId: p.id, seq: seq, date: date || todayStr(),
        kind: kind, kindAr: ar, amount: r2(amount), delta: r2(delta),
        balanceBefore: r2(bal - delta), balanceAfter: bal,
        ref: ref || '', note: note || '', createdAt: nowISO(), imported: true
      });
    };
    entries.forEach(function (e) {
      var date = e.date || todayStr();
      var capD = num(e.capitalDelta), proD = num(e.profitDelta);
      var map = KIND_MAP[e.type];
      if (e.type === 'withdraw-all') {
        if (capD) addMove(date, 'capital_return', 'إرجاع رأس المال', -capD, capD, p.no, 'سحب كل حاجة (مستورد)');
        if (proD) addMove(date, 'profit_payout', 'صرف أرباح عند الإغلاق', -proD, proD, p.no, 'سحب كل حاجة (مستورد)');
        if (!capD && !proD) addMove(date, 'close', 'إغلاق الحساب', 0, 0, p.no, 'سحب كل حاجة (مستورد)');
        return;
      }
      if (map) {
        addMove(date, map.kind, map.ar, Math.abs(num(e.amount)) || Math.abs(capD + proD), capD + proD,
          e.dealNo || p.no, e.note || e.label || '');
        return;
      }
      /* عكس حركة أو أي نوع مش معروف: بنحافظ على تأثيرها بالظبط */
      addMove(date, 'reversal', 'عكس حركة (مستورد)', Math.abs(num(e.amount)) || Math.abs(capD + proD), capD + proD,
        e.dealNo || p.no, e.label || e.note || '');
    });

    /* الصفقات القديمة: مقفولة، بأنصبة الشريك اللي اتسجلت بس */
    (acc.deals || []).forEach(function (d, n) {
      var dealNo = str(d.no) || ('PD-' + String(n + 1).padStart(5, '0'));
      nb.fastDeals.push({
        id: p.no + '/' + dealNo,
        no: dealNo,
        partnerId: p.id,
        partnerName: p.name,
        status: 'closed',
        capital: r2(d.capital),
        allocations: [{ date: d.date || todayStr(), amount: r2(d.capital) }],
        date: d.date || todayStr(),
        closedDate: d.date || todayStr(),
        revenue: 0, cogs: 0, expenses: 0,
        net: r2(d.profit),
        shares: { partner: r2(d.partnerShare), captain: 0, company: 0 },
        docId: '', docNo: '',
        note: 'مستورد من النموذج القديم — إيراد/تكاليف الصفقة مش مسجلين فيه، والأنصبة زي ما هي',
        imported: true,
        createdAt: nowISO()
      });
    });

    var newBal = r2(p.capital + p.profitEarned - p.profitWithdrawn - p.profitCompounded);
    if (p.status === 'closed' && newBal > 0) {
      warnings.push(name + ': الحساب قديم مقفول بس لسه له رصيد ' + newBal + ' — اتحوّل لنشط');
      p.status = 'active';
    }
    partnersReport.push({
      name: name, no: p.no, oldAccountId: acc.id,
      oldRemaining: old.remaining, newBalance: newBal, match: newBal === old.remaining,
      oldCapital: old.capital, newCapital: p.capital,
      oldProfit: old.profit, newAvailableProfit: r2(p.profitEarned - p.profitWithdrawn),
      moves: seq, deals: (acc.deals || []).length, status: p.status
    });
  });

  var bad = partnersReport.filter(function (r) { return !r.match; });
  if (bad.length) {
    return {
      error: 'التحقق فشل: أرصدة مش مطابقة — ' + bad.map(function (r) {
        return r.name + ' (قديم ' + r.oldRemaining + ' / جديد ' + r.newBalance + ')';
      }).join('، ') + ' — مفيش أي حاجة اتكتبت'
    };
  }

  var totals = partnersReport.reduce(function (t, r) {
    t.oldRemaining = r2(t.oldRemaining + r.oldRemaining);
    t.newBalance = r2(t.newBalance + r.newBalance);
    t.moves += r.moves;
    t.deals += r.deals;
    return t;
  }, { oldRemaining: 0, newBalance: 0, moves: 0, deals: 0 });

  return {
    ok: true,
    book: nb,
    report: {
      partners: partnersReport,
      totals: totals,
      warnings: warnings,
      deals: nb.fastDeals.length,
      moves: nb.fastMoves.length
    }
  };
}

/* ---------- CLI ---------- */
function reportText(rep) {
  var L = [];
  L.push('نقل بيانات الشريك السريع — من النموذج القديم للوحدة الجديدة');
  L.push('');
  L.push('الشركاء: ' + rep.partners.length + ' — الحركات: ' + rep.moves + ' — الصفقات: ' + rep.deals);
  L.push('');
  rep.partners.forEach(function (r) {
    L.push('• ' + r.name + ' (' + r.no + ')' + (r.status === 'closed' ? ' — مقفول' : ''));
    L.push('    الرصيد: قديم ' + r.oldRemaining + ' / جديد ' + r.newBalance + (r.match ? '  ✔ مطابق' : '  ✘ مش مطابق'));
    L.push('    رأس المال: قديم ' + r.oldCapital + ' / جديد ' + r.newCapital +
      ' — الربح المتاح: قديم ' + r.oldProfit + ' / جديد ' + r.newAvailableProfit);
    L.push('    حركات ' + r.moves + ' — صفقات ' + r.deals);
  });
  if (rep.warnings && rep.warnings.length) {
    L.push('');
    L.push('تحذيرات:');
    rep.warnings.forEach(function (w) { L.push('  - ' + w); });
  }
  L.push('');
  L.push('الإجمالي: قديم ' + rep.totals.oldRemaining + ' / جديد ' + rep.totals.newBalance);
  return L.join('\n');
}

function main(argv) {
  var args = argv.slice(2);
  var input = null, out = null, backup = null, dry = false, asJson = false, force = false;
  for (var i = 0; i < args.length; i++) {
    var a = args[i];
    if (a === '--out') out = args[++i];
    else if (a === '--backup') backup = args[++i];
    else if (a === '--dry-run') dry = true;
    else if (a === '--json') asJson = true;
    else if (a === '--force') force = true;
    else if (a.indexOf('--') !== 0 && !input) input = a;
  }
  if (!input) {
    console.error('استخدام: node migrate-partner.js <book.json> [--out <new.json>] [--backup <file>] [--dry-run] [--json] [--force]');
    process.exit(2);
  }
  var raw;
  try { raw = fs.readFileSync(input, 'utf8'); } catch (e) {
    console.error('مش قادر أقرا الملف: ' + input + ' — ' + e.message);
    process.exit(1);
  }
  var parsed;
  try { parsed = JSON.parse(raw); } catch (e) {
    console.error('الملف مش JSON صالح: ' + e.message);
    process.exit(1);
  }
  var wrapped = !!(parsed && parsed.doc && typeof parsed.doc === 'object' && !parsed.partnerAccs);
  var book = wrapped ? parsed.doc : parsed;

  var res = migratePartner(book, { force: force });
  if (res.noData) {
    console.log(res.message);
    console.log('الملف اللي دخل زي ما هو، ومفيش ملف جديد اتكتب.');
    return 0;
  }
  if (res.error) {
    console.error('مفيش نقل: ' + res.error);
    return 1;
  }
  console.log(reportText(res.report));
  if (dry) {
    console.log('\n--dry-run: مفيش أي ملف اتكتب.');
    return 0;
  }
  if (!out) {
    console.error('\nمحتاج --out <file> عشان أكتب الدفتر الجديد (أو --dry-run للمعاينة بس).');
    return 2;
  }
  var bak = backup || (out + '.backup.json');
  fs.writeFileSync(bak, raw, 'utf8');
  console.log('\nنسخة احتياطية من الملف اللي دخل: ' + bak);
  var payload = wrapped ? Object.assign({}, parsed, { doc: res.book }) : res.book;
  fs.writeFileSync(out, JSON.stringify(payload, null, 2), 'utf8');
  console.log('الدفتر الجديد اتكتب: ' + out);
  if (asJson) console.log(JSON.stringify(res.report, null, 2));
  return 0;
}

if (require.main === module) {
  process.exit(main(process.argv));
}

module.exports = { migratePartner: migratePartner, oldBalances: oldBalances, reportText: reportText, main: main };
