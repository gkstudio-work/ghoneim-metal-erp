/* GHONEIM METAL — ترقية عروض الأسعار القديمة (اللي أنشأها createQuotation في logic.js)
   للشكل اللي وحدة quotes.js بتشتغل بيه.
   تشغيل:
     node migrate-quotes.js book.json --dry-run
     node migrate-quotes.js book.json --out book-new.json
     node migrate-quotes.js book.json --out book-new.json --json

   المهم: العروض القديمة أصلاً مستندات في db.docs بـ kind='quotation'، فالسكربت
   مابينقلش داتا ولا بيحذف حاجة — بيكمّل الحقول الناقصة بس على نفس المستند:
   - open → draft، و closed (أو اللي عليه convertedTo) → converted.
   - تاريخ انتهاء: مفيش. العروض القديمة بتفضل **مفتوحة** من غير تاريخ انتهاء
     (مفيش اختراع تواريخ)، والمحرك بيعتبرها مابتنتهيش لحد ما حد يحدد لها صلاحية.
   - ضريبة: صفر على البنود القديمة (القديم ماكانش بيحسب ضريبة على العرض)،
     عشان الإجمالي يفضل زي ما هو بالظبط بعد الترقية.
   - خصم: صفر، ونوعه نسبة.
   - التحويلات: رقم أمر البيع اللي في convertedTo بيتحوّل لتفاصيل في conversions
     (بنطابق أمر البيع بالرقم لو موجود في الدفتر).
   - seq.QT بيترفع لأكبر رقم عرض موجود عشان الترقيم الجديد مايتصادمش.
   - كل مستند بياخد علامة quotesMigrated = 1، فالسكربت idempotent (مابيشتغلش مرتين).

   اللي مش بيعمله: مايغيّرش أي مبلغ، ولا أي كمية، ولا رقم عرض، ولا يحذف مستند.
   ولو أي إجمالي اتغيّر بعد الترقية، العملية بتتلغي كلها ومفيش ملف بيتكتب. */
var fs = require('fs');
var Q = require('./quotes.js');

function num(n) { var v = Number(n); return isFinite(v) ? v : 0; }
function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function str(s) { return String(s == null ? '' : s).trim(); }
function nowISO() { return new Date().toISOString(); }
function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }

var STATUS_IN = { open: 'draft', closed: 'converted' };
var STATUS_AR = { draft: 'مسودة', sent: 'مرسل', accepted: 'مقبول', rejected: 'مرفوض', expired: 'منتهي', converted: 'محوّل', cancelled: 'ملغي' };

function isLegacyQuote(d) {
  if (!d || d.kind !== 'quotation') return false;
  if (d.quotesMigrated) return false;
  return d.status === 'open' || d.status === 'closed' || d.validDays === undefined || d.expiryDate === undefined;
}
function quoteDocs(book) {
  return ((book && book.docs) || []).filter(function (d) { return d && d.kind === 'quotation'; });
}
/* الإجمالي القديم: نفس حساب GM.docTotal بدون أي ضريبة أو خصم */
function oldTotal(d) {
  var gross = (d.lines || []).reduce(function (s, l) { return s + num(l.qty) * num(l.price); }, 0);
  return r2(gross + num(d.extra) + num(d.taxAmt));
}

function migrateQuotes(book, opts) {
  var o = opts || {};
  if (!book || typeof book !== 'object') return { error: 'الملف فاضي أو مش JSON صالح' };
  if (!(book.docs instanceof Array)) return { error: 'الدفتر مفيهوش docs — الملف ده مش دفتر البرنامج' };

  var all = quoteDocs(book);
  if (!all.length) {
    return { noData: true, message: 'مفيش داتا: الدفتر مفيهوش أي عرض سعر (kind = quotation) — مفيش حاجة تترقّى، ومفيش ملف اتكتب' };
  }

  var nb = clone(book);
  if (!nb.seq) nb.seq = {};
  var warnings = [], rows = [];
  var totalsBefore = 0, totalsAfter = 0, migrated = 0, already = 0;

  quoteDocs(nb).forEach(function (d) {
    var before = oldTotal(d);
    if (!isLegacyQuote(d)) {
      already += 1;
      rows.push({ no: d.no || '', action: 'اتخطى', why: d.quotesMigrated ? 'مترقّى قبل كده' : 'بالشكل الجديد أصلاً',
        from: d.status, to: d.status, before: before, after: before, so: str(d.convertedTo) });
      totalsBefore = r2(totalsBefore + before);
      totalsAfter = r2(totalsAfter + before);
      return;
    }

    var from = d.status;
    var to = STATUS_IN[d.status] || (str(d.convertedTo) ? 'converted' : 'draft');

    d.status = to;
    d.validDays = null;                 /* مفيش صلاحية متسجلة — مابنهترفش تاريخ */
    d.expiryDate = '';
    d.currency = d.currency || (nb.meta && nb.meta.currency) || 'EGP';
    d.note = str(d.note);
    d.terms = str(d.terms);
    d.extra = num(d.extra);
    d.taxAmt = num(d.taxAmt);

    /* التحويلات: من convertedTo النص لتفاصيل */
    var conv = [];
    var soNo = str(d.convertedTo);
    if (soNo) {
      soNo.split(/[،,]/).map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (no) {
        var so = nb.docs.filter(function (x) { return x.kind === 'sale' && x.no === no; })[0];
        if (!so) warnings.push((d.no || 'عرض') + ': أمر البيع ' + no + ' مش موجود في الدفتر — التحويل اتسجل بالرقم بس');
        conv.push({
          soId: so ? so.id : '', soNo: no, date: so ? (so.date || d.date) : (d.date || ''),
          amount: so ? r2((so.lines || []).reduce(function (s, l) { return s + num(l.qty) * num(l.price); }, 0)) : 0,
          lines: so ? (so.lines || []).map(function (l) { return { lineId: '', itemId: l.itemId, qty: num(l.qty), price: num(l.price) }; }) : []
        });
      });
    }
    d.conversions = conv;
    d.convertedTo = conv.map(function (c) { return c.soNo; }).filter(Boolean).join('، ');

    /* البنود: خصم صفر، وضريبة صفر عشان الإجمالي يفضل زي ما هو */
    d.lines = (d.lines || []).map(function (l) {
      var line = clone(l) || {};
      line.discountType = line.discountType === 'amount' ? 'amount' : 'percent';
      line.discount = num(line.discount);
      if (line.taxRate == null) line.taxRate = 0;
      if (line.converted == null) line.converted = (to === 'converted' ? num(line.qty) : 0);
      return line;
    });

    d.netAmt = r2((d.lines || []).reduce(function (s, l) { return s + num(l.qty) * num(l.price); }, 0) + num(d.extra));
    d.quotesMigrated = 1;
    d.migratedAt = nowISO();
    d.updatedAt = d.updatedAt || nowISO();
    d.history = d.history || [];
    d.history.push({ at: nowISO(), action: 'migrate', status: to, note: 'ترقية من الشكل القديم (' + (from || '؟') + ' → ' + to + ')' });

    var after = r2(Q.quoteTotals(nb, d).total);
    if (Math.abs(after - before) > 0.005) {
      warnings.push((d.no || 'عرض') + ': الإجمالي اتغيّر من ' + before + ' لـ ' + after + ' — راجع البند');
    }
    migrated += 1;
    totalsBefore = r2(totalsBefore + before);
    totalsAfter = r2(totalsAfter + after);
    rows.push({
      no: d.no || '', action: 'اترقّى', from: from, to: to,
      before: before, after: after, so: d.convertedTo, openEnded: true
    });
  });

  /* seq.QT لأكبر رقم موجود عشان الترقيم الجديد مايتصادمش */
  var maxNo = 0;
  quoteDocs(nb).forEach(function (d) {
    var m = /^QT-(\d+)$/.exec(str(d.no));
    if (m) maxNo = Math.max(maxNo, Number(m[1]));
  });
  var seqBefore = num(nb.seq.QT);
  if (maxNo > seqBefore) nb.seq.QT = maxNo;

  var bad = rows.filter(function (r) { return Math.abs(r.after - r.before) > 0.005; });
  if (bad.length) {
    return {
      error: 'التحقق فشل: إجماليات مش مطابقة — ' + bad.map(function (r) { return (r.no || 'عرض') + ' (قبل ' + r.before + ' / بعد ' + r.after + ')'; }).join('، ') +
        ' — مفيش أي حاجة اتكتبت'
    };
  }

  return {
    book: nb,
    report: {
      total: all.length, migrated: migrated, already: already,
      totalsBefore: totalsBefore, totalsAfter: totalsAfter,
      seqBefore: seqBefore, seqAfter: num(nb.seq.QT),
      openEnded: migrated, warnings: warnings, rows: rows
    }
  };
}

function reportText(rep) {
  if (!rep) return '';
  var L = [];
  L.push('عروض الأسعار في الدفتر: ' + rep.total);
  L.push('اترقّت: ' + rep.migrated + ' — اتخطت: ' + rep.already);
  L.push('الإجمالي قبل: ' + rep.totalsBefore + ' — بعد: ' + rep.totalsAfter + (rep.totalsBefore === rep.totalsAfter ? ' (مطابق)' : ' (مش مطابق!)'));
  L.push('seq.QT: ' + rep.seqBefore + ' → ' + rep.seqAfter);
  if (rep.migrated) L.push('العروض المترقّية مفتوحة من غير تاريخ انتهاء (زي ما هي).');
  L.push('');
  L.push('التفاصيل:');
  rep.rows.forEach(function (r) {
    L.push('  ' + (r.no || 'بدون رقم') + ' — ' + r.action +
      (r.action === 'اترقّى' ? ': ' + (r.from || '؟') + ' → ' + r.to + ' — إجمالي ' + r.before : ' (' + r.why + ')') +
      (r.so ? ' — أمر بيع ' + r.so : ''));
  });
  if (rep.warnings.length) {
    L.push('');
    L.push('تحذيرات:');
    rep.warnings.forEach(function (w) { L.push('  - ' + w); });
  }
  return L.join('\n');
}

function main(argv) {
  var args = (argv || []).slice(2);
  var file = '', out = '', dry = false, asJson = false, backup = '';
  for (var i = 0; i < args.length; i++) {
    var a = args[i];
    if (a === '--out') { out = args[++i] || ''; continue; }
    if (a === '--dry-run') { dry = true; continue; }
    if (a === '--json') { asJson = true; continue; }
    if (a === '--backup') { backup = args[++i] || ''; continue; }
    if (a.indexOf('--') === 0) { console.error('خيار مش معروف: ' + a); return 2; }
    if (!file) { file = a; continue; }
  }
  if (!file) {
    console.error('الاستخدام: node migrate-quotes.js book.json --out book-new.json [--dry-run] [--json] [--backup file]');
    return 2;
  }
  var raw;
  try { raw = fs.readFileSync(file, 'utf8'); }
  catch (e) { console.error('مش قادر أقرا الملف: ' + e.message); return 1; }
  var parsed;
  try { parsed = JSON.parse(raw); }
  catch (e) { console.error('الملف مش JSON صالح: ' + e.message); return 1; }

  var wrapped = !!(parsed && parsed.doc && typeof parsed.doc === 'object' && !(parsed.docs instanceof Array));
  var book = wrapped ? parsed.doc : parsed;

  var res = migrateQuotes(book);
  if (res.noData) {
    console.log(res.message);
    console.log('الملف اللي دخل زي ما هو، ومفيش ملف جديد اتكتب.');
    return 0;
  }
  if (res.error) {
    console.error('مفيش ترقية: ' + res.error);
    return 1;
  }
  console.log(reportText(res.report));
  if (dry) {
    console.log('\n--dry-run: مفيش أي ملف اتكتب.');
    if (asJson) console.log(JSON.stringify(res.report, null, 2));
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

module.exports = { migrateQuotes: migrateQuotes, reportText: reportText, oldTotal: oldTotal, isLegacyQuote: isLegacyQuote, main: main };
