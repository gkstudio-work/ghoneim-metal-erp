/* GM_SYNC — طبقة المزامنة: التخزين المحلي هو المصدر الأساسي، والسحابة مرآة.
   الفكرة: كل حفظ بيقارن الكتاب بالنسخة اللي اتزامنت آخر مرة، ويحط الفروق في طابور محلي.
   الطابور بيتفضّى أول ما النت يرجع. لو النت قطع، الطابور بيفضل زي ما هو ومفيش حاجة بتضيع.
   الملف ده منطق خالص: بياخد storage و transport من بره عشان يتجرّب في Node وفي المتصفح. */
(function (root) {
  /* الفاصل بين اسم الشريحة وهوية السجل في مفتاح gm_slices */
  var SLICE_SEP = '|';
  function create(opts) {
    var storage = opts.storage;
    var transport = opts.transport || null;
    var companyId = opts.companyId;
    var Q = 'gm_sync_queue:' + companyId;
    var R = 'gm_sync_rev:' + companyId;
    var S = 'gm_sync_snap:' + companyId;

    function read(k, d) { try { var v = storage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
    function write(k, v) { try { storage.setItem(k, JSON.stringify(v)); } catch (e) { } }

    /* ---- تحويل الكتاب لصفوف بنفس أعمدة قاعدة البيانات ---- */
    /* الشرائح اللي بتتزامن من خلال جدول واحد عام (gm_slices).
       القايمة صريحة بالقصد: أي شريحة مش مكتوبة هنا مابتترفعش ولا بتتنزل —
       عشان settings و users و roles و meta وسجل الفحص حاجات خاصة بالجهاز وماب تطلعش للسحابة. */
    /* الجرد بيتخزن في db.stocktakes (app.js: adoptStockBook) — لازم يفضل هنا.
       الشيكات وfastPartners/fastDeals/fastMoves موديولات محدش بينادي عليها من الواجهة،
       فمفيش داعي نرفع شرائح فاضية باسمها. */
    var SLICES = ['stocktakes', 'stages', 'assets'];
    /* إعدادات الأدوار (مين يشوف الأسعار) لازم تبقى واحدة على كل الأجهزة — بتتزامن كسجل واحد */
    var ROLES_SLICE = 'rolesCfg';

    function rowsOf(db) {
      var out = {};
      function put(table, id, row) { (out[table] = out[table] || {})[id] = row; }
      (db.whs || []).forEach(function (w) { put('warehouses', w.id, { id: w.id, name: w.name, kind: w.kind || null, party: w.party || null }); });
      (db.accounts || []).forEach(function (a) { put('accounts', a.id, { id: a.id, name: a.name, kind: a.kind, opening: Number(a.opening) || 0 }); });
      (db.items || []).forEach(function (i) {
        put('items', i.id, { id: i.id, code: i.code || null, name: i.name, unit: i.unit || null, price: Number(i.price) || 0,
          buy: Number(i.buy) || 0, min_qty: Number(i.min) || 0, cost: Number(i.cost) || 0, cat: i.cat || null,
          types: i.types || [], units: i.units || [], taxable: !!i.tax });
      });
      (db.partners || []).forEach(function (p) { put('partners', p.id, { id: p.id, kind: p.kind, name: p.name, phone: p.phone || null }); });
      (db.expCats || []).forEach(function (c) { put('expense_categories', c.id, { id: c.id, name: c.name }); });
      (db.partnerAccs || []).forEach(function (a) {
        put('partner_accounts', a.id, { id: a.id, name: a.name || null, phone: a.phone || null, note: a.note || null,
          status: a.status || null, entries: a.entries || [], deals: a.deals || [] });
      });
      (db.docs || []).forEach(function (d) {
        put('documents', d.id, {
          id: d.id, kind: d.kind, no: d.no, doc_date: d.date, status: d.status || 'posted',
          partner_id: d.partnerId || null, ref: d.ref || null, note: d.note || null, pay_mode: d.payMode || null,
          wh_id: d.whId || null, from_wh: d.fromWh || null, to_wh: d.toWh || null, dir: d.dir || null,
          cat_id: d.cat || null, cat_name: d.catName || null, item_id: d.itemId || null,
          qty: d.qty == null ? null : Number(d.qty), unit_cost: d.unitCost == null ? null : Number(d.unitCost),
          total_cost: d.totalCost == null ? null : Number(d.totalCost), net_amt: d.netAmt == null ? null : Number(d.netAmt),
          tax_amt: d.taxAmt == null ? null : Number(d.taxAmt), tax_reg_no: d.taxRegNo || null,
          auto: !!d.auto, source_id: d.sourceId || null, auto_pay_id: d.autoPayId || null,
          reversed: !!d.reversed, reversed_at: d.reversedAt || null, reason: d.reason || null,
          payload: d.stages ? { stages: d.stages } : {}
        });
        (d.lines || []).forEach(function (l, n) {
          put('document_lines', l.id || (d.id + '-' + n), {
            id: l.id || (d.id + '-' + n), document_id: d.id, line_no: n + 1,
            so_line_id: l.soLineId || null, item_id: l.itemId || null,
            qty: Number(l.qty) || 0, price: Number(l.price) || 0,
            cost: l.cost == null ? null : Number(l.cost), factor: Number(l.factor) || 1,
            unit_name: l.unitName || null, type: l.type || null, pieces: Number(l.pieces) || 0,
            tax_rate: Number(l.taxRate) || 0, tax_amt: Number(l.taxAmt) || 0,
            ret_cost: l.retCost == null ? null : Number(l.retCost), delivs: l.delivs || []
          });
        });
        (d.pay || []).forEach(function (p, n) {
          put('doc_payments', d.id + ':' + n, { id: d.id + ':' + n, document_id: d.id, account_id: p.accountId, amount: Number(p.amount) || 0 });
        });
      });
      (db.moves || []).forEach(function (m) {
        put('stock_moves', m.id, { id: m.id, move_date: m.date, item_id: m.itemId, wh_id: m.whId,
          qty: Number(m.qty) || 0, cost: Number(m.cost) || 0, kind: m.kind, document_id: m.docId || null, doc_no: m.docNo || null });
      });
      /* إعدادات الأدوار: سجل واحد بيتزامن، عشان المحاسب على أي جهاز يشوف نفس الصلاحيات */
      try { put('gm_slices', ROLES_SLICE + ':cfg', { slice: ROLES_SLICE, id: 'cfg', data: (db.rolesCfg || {}) }); } catch (eRC) { }
      /* أي شريحة جديدة في الدفتر بتتزامن من هنا — من غير كود جديد */
      SLICES.forEach(function (key) {
        (db[key] || []).forEach(function (rec) {
          if (!rec || !rec.id) return;
          put('gm_slices', key + SLICE_SEP + rec.id, { slice: key, id: rec.id, data: rec });
        });
      });
      return out;
    }

    function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

    /* ---- الفرق بين آخر نسخة اتزامنت والنسخة الحالية ---- */
    function diff(db) {
      var prev = read(S, {});
      var now = rowsOf(db);
      var changes = [];
      Object.keys(now).forEach(function (table) {
        Object.keys(now[table]).forEach(function (id) {
          var row = now[table][id];
          var old = prev[table] && prev[table][id];
          if (!old || !same(old, row)) changes.push({ table: table, id: id, op: 'upsert', row: row });
        });
        Object.keys(prev[table] || {}).forEach(function (id) {
          if (!now[table][id]) changes.push({ table: table, id: id, op: 'delete' });
        });
      });
      return changes;
    }

    /* ---- الطابور ---- */
    function queue() { return read(Q, []); }
    function enqueue(changes) {
      if (!changes || !changes.length) return queue();
      var q = queue();
      var byKey = {};
      q.forEach(function (c) { byKey[c.table + '|' + c.id] = c; });
      changes.forEach(function (c) { byKey[c.table + '|' + c.id] = c; });   /* آخر تعديل بيغلب اللي قبله */
      var list = Object.keys(byKey).map(function (k) { return byKey[k]; });
      write(Q, list);
      return list;
    }
    /* رفع الكتاب كله مرة واحدة: بيحوّل كل صف في الدفتر لمدخل طابور.
       ليه؟ لأن السحب الأول بيكتب «آخر صورة» من الصفوف، فأول capture بعديه بيلاقي مفيش فرق
       فماكانش بيرفع حاجة خالص — والأجهزة التانية كانت بتشوف صفر. */
    function pushAll(db) {
      var now = rowsOf(db), changes = [];
      Object.keys(now).forEach(function (table) {
        Object.keys(now[table]).forEach(function (id) {
          changes.push({ table: table, id: id, op: 'upsert', row: now[table][id] });
        });
      });
      if (changes.length) enqueue(changes);
      write(S, now);
      return changes.length;
    }
    function capture(db) {
      var changes = diff(db);
      if (changes.length) enqueue(changes);
      /* المستندات اللي اتغيّرت على الجهاز ده بس — سجل النشاط بيسجلها هي بس،
         مش كل مستند بيترفع (الرفعة الكاملة بترفع مستندات جاية من أجهزة تانية). */
      try {
        var mine = changes.filter(function (c) { return c.table === 'documents' && c.op === 'upsert'; })
          .map(function (c) { return String(c.id); });
        if (mine.length) {
          var cur = read(localDocsKey(), []);
          if (!Array.isArray(cur)) cur = [];
          mine.forEach(function (id) { if (cur.indexOf(id) < 0) cur.push(id); });
          write(localDocsKey(), cur.slice(-300));
        }
      } catch (eL) { }
      write(S, rowsOf(db));
      return changes.length;
    }
    function localDocsKey() { return 'gm_sync_localdocs:' + companyId; }
    function pending() { return queue().length; }
    function stuckKey() { return 'gm_sync_stuck:' + companyId; }
    function stuckList() { var a = read(stuckKey(), []); return Array.isArray(a) ? a : []; }
    function stuckSave(list) { write(stuckKey(), (Array.isArray(list) ? list : []).slice(-50)); }
    function stuckClear() { write(stuckKey(), []); }
    /* صف «محتاج تصحيح»: بيتسجل بمحاولاته. tries = 0 يعني لسه ماتعادش تلقائي،
       وtries = 1 يعني جربناه مرة بعد ما الجداول التانية طلعت — مابنعيدهوش لوحده تاني
       عشان مايفضلش يعيد للأبد على نفس الخطأ. */
    var okSeq = 0;   /* عدد الرفعات الناجحة من أول ما الجهاز اتفتح — بيه نعرف إن السيرفر بقى شغال */
    /* الصف بيتسجل بنسخته عشان نقدر نعيد رفعه من غير ما نضيّع بياناته */
    function stuckMark(table, id, error, tries, row) {
      var l = stuckList(), prev = l.filter(function (x) { return x.table === table && x.id === id; })[0] || null;
      var t = (tries == null) ? (prev ? (Number(prev.tries) || 0) : 0) : (Number(tries) || 0);
      var rest = l.filter(function (x) { return !(x.table === table && x.id === id); });
      rest.push({ table: table, id: id, error: String(error || '').slice(0, 200), at: new Date().toISOString(), tries: t,
        op: (prev && prev.op) || 'upsert', seq: prev ? (Number(prev.seq) || 0) : okSeq,
        row: row || (prev && prev.row) || null });
      stuckSave(rest);
    }
    /* مدخل الطابور لصف واقف: بنجيب أحدث نسخة من الدفتر لو البرنامج بيدينا دالة تقراها،
       وإلا بنستخدم النسخة اللي اتسجلت وقت الرفض. */
    function reqEntry(x) {
      if (x.op === 'delete') return { table: x.table, id: x.id, op: 'delete' };
      var rw = null;
      try { rw = (opts && opts.rowOf) ? opts.rowOf(x.table, x.id) : null; } catch (e) { rw = null; }
      if (!rw) rw = x.row || null;
      if (!rw) return null;   /* السطر بقى مش موجود في الدفتر — مفيش حاجة تترفع */
      return { table: x.table, id: x.id, op: 'upsert', row: rw };
    }
    function stuckDrop(table, id) {
      stuckSave(stuckList().filter(function (x) { return !(x.table === table && x.id === id); }));
    }
    /* رجوع تلقائي: صف «محتاج تصحيح» لسه ماتعادش، وعدّى عليه رفع ناجح واحد على الأقل
       (يعني الاتصال بالسيرفر شغال) — بيرجع للطابور مرة واحدة بس. لو لسه مرفوض
       بيرجع «محتاج تصحيح» بـ tries = 1 ومابيعيدش لوحده تاني. */
    function autoRequeue() {
      var pick = stuckList().filter(function (x) {
        return (Number(x.tries) || 0) < 1 && okSeq > (Number(x.seq) || 0);
      });
      if (!pick.length) return 0;
      var ents = [], n = 0;
      pick.forEach(function (x) {
        var e = reqEntry(x);
        if (!e) { stuckDrop(x.table, x.id); return; }   /* السطر اتمسح: مفيش حاجة تترفع */
        ents.push(e); stuckMark(x.table, x.id, x.error, 1); n++;
      });
      if (ents.length) enqueue(ents);
      return n;
    }
    /* «حاول تاني»: بترجّع الصفوف للطابور. من غير arguments = كل الصفوف. بترجّع العدد. */
    function stuckRetry(table, id) {
      var l = stuckList();
      var pick = l.filter(function (x) { return table ? (x.table === table && x.id === id) : true; });
      if (!pick.length) return 0;
      var ents = [];
      pick.forEach(function (x) {
        var e = reqEntry(x);
        if (e) { ents.push(e); return; }
        stuckDrop(x.table, x.id);   /* السطر اتمسح من الدفتر: مفيش حاجة تترفع */
      });
      if (!ents.length) return 0;
      enqueue(ents);
      var keys = {};
      ents.forEach(function (e) { keys[e.table + '|' + e.id] = true; });
      stuckSave(stuckList().filter(function (x) { return !keys[x.table + '|' + x.id]; }));
      return ents.length;
    }
    function lastRev() { return Number(read(R, 0)) || 0; }
    function setRev(n) { write(R, Number(n) || 0); }

    /* ---- الدفع ---- */
    function push() {
      try { autoRequeue(); } catch (eAr) { }
      var q = queue();
      if (!q.length) return Promise.resolve({ ok: true, pushed: 0 });
      if (!transport) return Promise.resolve({ ok: false, offline: true, pushed: 0, pending: q.length });
      return transport.push(companyId, q, { onDupNo: opts && opts.onDupNo }).then(function (res) {
        if (!res || res.ok !== true) return { ok: false, offline: true, pushed: 0, pending: q.length, error: (res || {}).error };
        /* الطابور بيتفضّى للجداول اللي نجحت بس — الجدول اللي فشل بيفضل مستني، ومفيش حاجة بتضيع */
        var failed = res.failed || {};
        /* خطأ ثابت (400 / نوع بيانات غلط / صف مرفوض) مش بيطيب بإعادة المحاولة:
           بيتشال من الطابور ويتحول لصف «محتاج تصحيح» — بدل ما يفضل يعيد للأبد. */
        /* 400/409 ونوع بيانات غلط = خطأ ثابت. أما 404/جدول مش موجود فبيفضل في الطابور
           (زي الشرائح: الجدول ممكن يتعمل بعدين والصف مايضيعش). */
        var PERM = /supabase 4(00|09|22)|22P02|23502|23505|invalid input|violates/i;
        var failOf = function (c) {
          return failed[c.table] || (c.table === 'gm_slices' ? failed['gm_slices:' + String(c.id).split(SLICE_SEP)[0]] : null);
        };
        var done = {};
        q.forEach(function (c) {
          var fe = failOf(c);
          if (fe) {
            if (PERM.test(String(fe))) {
              /* tries بتتحفظ زي ما هي: الصف اللي جربناه تلقائي مرة وفشل مابيرجعش لوحده تاني */
              try { stuckMark(c.table, c.id, fe, null, c.row); } catch (eS) { }
              done[c.table + '|' + c.id] = true;
            }
            return;
          }
          done[c.table + '|' + c.id] = true;
        });
        var rest = queue().filter(function (c) { return !done[c.table + '|' + c.id]; });  /* اللي اتضاف أثناء الدفع يفضل */
        write(Q, rest);
        /* رفع ناجح = السيرفر شغال. أي صف «محتاج تصحيح» عدّى في الرفعة دي بيتشال من القايمة،
           وأي صف لسه واقف بياخد فرصته التلقائية الواحدة في الرفعة الجاية. */
        okSeq++;
        try {
          stuckList().forEach(function (x) {
            if (done[x.table + '|' + x.id] && !failOf({ table: x.table, id: x.id })) stuckDrop(x.table, x.id);
          });
        } catch (eD) { }
        if (res.rev) setRev(Math.max(lastRev(), Number(res.rev) || 0));
        return { ok: true, pushed: q.length - rest.length, pending: rest.length, rev: lastRev(), failed: failed };
      }, function (err) {
        return { ok: false, offline: true, pushed: 0, pending: q.length, error: String(err && err.message || err) };
      });
    }

    /* ---- السحب: صفوف السيرفر اللي rev بتاعها أكبر من آخر rev شفناه ---- */
    /* دفتر فاضي = مفيش حاجة نحميها: بنسحب من الأول.
       كان بيحصل إن rev قديم محفوظ على الجهاز يخلّي السحب يتخطى كل الصفوف،
       فالجهاز يفضل أصفار للأبد وجهاز تاني جديد يشوف الشغل عادي. */
    function bookEmpty(db) {
      try {
        /* الحسابات والمخازن الافتراضية موجودة على أي جهاز — مابنحسبهاش شغل */
        return !((db.docs || []).length || (db.items || []).length || (db.partners || []).length || (db.moves || []).length);
      } catch (e) { return true; }
    }
    function pull(db, opts2) {
      if (!transport) return Promise.resolve({ ok: false, offline: true, applied: 0 });
      var since = bookEmpty(db) ? 0 : lastRev();
      return transport.pull(companyId, since).then(function (res) {
        if (!res || res.ok !== true) return { ok: false, offline: true, applied: 0 };
        var applied = applyRows(db, res.rows || [], opts2);
        if (res.rev) setRev(Math.max(since, Number(res.rev) || 0));
        if (applied) write(S, rowsOf(db));
        return { ok: true, applied: applied, rev: lastRev(), failed: res.failed || {} };
      }, function () { return { ok: false, offline: true, applied: 0 }; });
    }

    /* صف المستند من السيرفر → مستند بالشكل اللي المحرك بيفهمه */
    function docFromRow(row) {
      var d = {
        id: row.id, kind: row.kind, no: row.no, date: row.doc_date, status: row.status || 'posted',
        partnerId: row.partner_id || '', ref: row.ref || '', note: row.note || '', payMode: row.pay_mode || '',
        whId: row.wh_id || '', fromWh: row.from_wh || '', toWh: row.to_wh || '', dir: row.dir || '',
        cat: row.cat_id || '', catName: row.cat_name || '', itemId: row.item_id || '',
        qty: row.qty == null ? null : Number(row.qty),
        unitCost: row.unit_cost == null ? null : Number(row.unit_cost),
        totalCost: row.total_cost == null ? null : Number(row.total_cost),
        netAmt: row.net_amt == null ? null : Number(row.net_amt),
        taxAmt: row.tax_amt == null ? null : Number(row.tax_amt),
        taxRegNo: row.tax_reg_no || '', auto: !!row.auto, sourceId: row.source_id || '', autoPayId: row.auto_pay_id || '',
        reversed: !!row.reversed, reversedAt: row.reversed_at || null, reason: row.reason || '',
        lines: [], pay: []
      };
      var st = docStateFromRow(row);
      Object.keys(st).forEach(function (k) { d[k] = st[k]; });
      return d;
    }
    /* الحقول اللي بتتغير بعد الترحيل بس — هي الوحيدة اللي بتتاخد من السيرفر لمستند موجود */
    function docStateFromRow(row) {
      var st = { status: row.status || 'posted', reversed: !!row.reversed, reversedAt: row.reversed_at || null, reason: row.reason || '' };
      if (row.payload && row.payload.stages) st.stages = row.payload.stages;
      return st;
    }
    function lineFromRow(row) {
      return { id: row.id, soLineId: row.so_line_id || null, itemId: row.item_id || null,
        qty: Number(row.qty) || 0, price: Number(row.price) || 0, cost: row.cost == null ? null : Number(row.cost),
        factor: Number(row.factor) || 1, unitName: row.unit_name || null, type: row.type || null,
        pieces: Number(row.pieces) || 0, taxRate: Number(row.tax_rate) || 0, taxAmt: Number(row.tax_amt) || 0,
        retCost: row.ret_cost == null ? null : Number(row.ret_cost), delivs: row.delivs || [] };
    }

    /* دمج صفوف السيرفر في الكتاب: الأحدث بيفوز، والخاسر بيتسجل في سجل النشاط */
    function applyRows(db, rows, opts2) {
      var applied = 0;
      var log = (opts2 && opts2.onConflict) || function () { };
      rows.forEach(function (r) {
        var t = r.table, row = r.row;
        if (t === 'items') {
          var it = db.items.filter(function (x) { return x.id === row.id; })[0];
          var mapped = { id: row.id, code: row.code || '', name: row.name, unit: row.unit || '', price: Number(row.price) || 0,
            buy: Number(row.buy) || 0, min: Number(row.min_qty) || 0, cost: Number(row.cost) || 0,
            cat: row.cat || 'product', types: row.types || [], units: row.units || [], tax: !!row.taxable };
          if (!it) { db.items.push(mapped); applied++; }
          else if (JSON.stringify(it) !== JSON.stringify(mapped)) { log('items', it, mapped); Object.assign(it, mapped); applied++; }
        } else if (t === 'partners') {
          var p = db.partners.filter(function (x) { return x.id === row.id; })[0];
          var pm = { id: row.id, kind: row.kind, name: row.name, phone: row.phone || '' };
          if (!p) { db.partners.push(pm); applied++; }
          else if (JSON.stringify(p) !== JSON.stringify(pm)) { log('partners', p, pm); Object.assign(p, pm); applied++; }
        } else if (t === 'accounts') {
          var a = db.accounts.filter(function (x) { return x.id === row.id; })[0];
          var am = { id: row.id, name: row.name, kind: row.kind, opening: Number(row.opening) || 0 };
          if (!a) { db.accounts.push(am); applied++; }
          else if (JSON.stringify(a) !== JSON.stringify(am)) { log('accounts', a, am); Object.assign(a, am); applied++; }
        } else if (t === 'warehouses') {
          var w = db.whs.filter(function (x) { return x.id === row.id; })[0];
          var wm = { id: row.id, name: row.name, kind: row.kind, party: row.party };
          if (!w) { db.whs.push(wm); applied++; }
          else if (JSON.stringify(w) !== JSON.stringify(wm)) { log('warehouses', w, wm); Object.assign(w, wm); applied++; }
        }
        else if (t === 'expense_categories') {
          var ec = (db.expCats || []).filter(function (x) { return x.id === row.id; })[0];
          if (!ec) { db.expCats = db.expCats || []; db.expCats.push({ id: row.id, name: row.name || '' }); applied++; }
          else if (ec.name !== (row.name || '')) { ec.name = row.name || ''; applied++; }
        } else if (t === 'partner_accounts') {
          /* حساب الشريك سجل مستقل: الأحدث بيكسب على مستوى السجل بالكامل */
          var pa = (db.partnerAccs || []).filter(function (x) { return x.id === row.id; })[0];
          var pam = { id: row.id, name: row.name || '', phone: row.phone || '', note: row.note || '',
            status: row.status || 'open', entries: row.entries || [], deals: row.deals || [] };
          if (!pa) { db.partnerAccs = db.partnerAccs || []; db.partnerAccs.push(pam); applied++; }
          else if (JSON.stringify(pa) !== JSON.stringify(pam)) { log('partner_accounts', pa, pam); Object.assign(pa, pam); applied++; }
        }
        /* المستند نفسه: لو مش موجود بنبنيه كامل من الصف (جهاز جديد أو استرجاع).
           لو موجود، بنستقبل بس الحقول اللي بتتغير بعده — الحالة والعكس والسبب والمراحل.
           الرقم والسطور والمبالغ ماب تتلمسش أبدًا من السيرفر. */
        else if (t === 'documents') {
          var dd = db.docs.filter(function (x) { return x.id === row.id; })[0];
          if (!dd) { db.docs.push(docFromRow(row)); applied++; }
          else {
            /* نسخة «قبل» — لازم تتاخد قبل أي كتابة. التعارض بيتسجل بالحالة اللي كانت عندنا
               فعلاً قبل التطبيق؛ لو سجلناه بعد الكتابة، العمود اللي اسمه «نسخة الجهاز ده»
               هيبقى هو نفسه نسخة السيرفر، والقرار بيبقى كذبة. */
            var before = { status: dd.status, reversed: !!dd.reversed, reason: dd.reason || '',
              no: dd.no, date: dd.date, partnerId: dd.partnerId,
              netAmt: Number(dd.netAmt) || 0, totalCost: Number(dd.totalCost) || 0 };
            var st = docStateFromRow(row), ch = false;
            Object.keys(st).forEach(function (k) {
              if (JSON.stringify(dd[k]) !== JSON.stringify(st[k])) { dd[k] = st[k]; ch = true; }
            });
            /* تعديل من جهاز تاني على نفس المستند: بنقارن الحقول اللي مابتتغيرش بعد الترحيل.
               لو مختلفة يبقى السيرفر شايف حاجة غير اللي عندنا → الخاسر لازم يعرف */
            var sigL = [before.no, before.date, before.partnerId, before.netAmt, before.totalCost, before.status || '', before.reversed].join('|');
            var sigS = [row.no, row.doc_date, row.partner_id, Number(row.net_amt) || 0, Number(row.total_cost) || 0, row.status || '', !!row.reversed].join('|');
            if (sigL !== sigS) log('documents',
              { id: dd.id, no: before.no, date: before.date, partnerId: before.partnerId, netAmt: before.netAmt,
                totalCost: before.totalCost, status: before.status, reversed: before.reversed, reason: before.reason },
              { id: row.id, no: row.no, date: row.doc_date, partnerId: row.partner_id, netAmt: row.net_amt,
                totalCost: row.total_cost, status: row.status, reversed: !!row.reversed, reason: row.reason || '',
                by: row.updated_by || '', byAt: row.updated_at || '' });
            if (ch) applied++;
          }
        }
        /* سطور المستند: السطر بيتضاف لصاحبه، ولو موجود بيتحدّث في الحقول اللي بتتغير بعد الترحيل
           (الكميات المسلَّمة والتكلفة المرتجعة) */
        else if (t === 'document_lines') {
          var dline = db.docs.filter(function (x) { return x.id === row.document_id; })[0];
          if (dline) {
            dline.lines = dline.lines || [];
            var lmap = lineFromRow(row);
            var lold = dline.lines.filter(function (l) { return l.id === lmap.id; })[0];
            if (!lold) { dline.lines.push(lmap); applied++; }
            else if (JSON.stringify(lold) !== JSON.stringify(lmap)) { Object.assign(lold, lmap); applied++; }
          }
        }
        /* المدفوعات: حركة لكل حساب على المستند. المفتاح حساب واحد لكل مستند. */
        else if (t === 'doc_payments') {
          var dpay = db.docs.filter(function (x) { return x.id === row.document_id; })[0];
          if (dpay) {
            dpay.pay = dpay.pay || [];
            var amt = Number(row.amount) || 0;
            var pold = dpay.pay.filter(function (x) { return x.accountId === row.account_id; })[0];
            if (!pold) { dpay.pay.push({ accountId: row.account_id, amount: amt }); applied++; }
            else if (Number(pold.amount) !== amt) { pold.amount = amt; applied++; }
          }
        } else if (t === 'gm_slices') {
          if (row.slice === ROLES_SLICE) {
            /* إعدادات الأدوار جاية من جهاز تاني: بناخدها زي ما هي */
            var rc = row.data || {};
            if (JSON.stringify(db.rolesCfg || {}) !== JSON.stringify(rc)) { db.rolesCfg = rc; applied++; }
            return;
          }
          if (SLICES.indexOf(row.slice) < 0) return;   /* شريحة مش في القايمة: مابتتطبقش */
          var rec = row.data || {};
          if (!rec.id) return;
          var arr = db[row.slice] = db[row.slice] || [];
          var oldRec = arr.filter(function (x) { return x.id === rec.id; })[0];
          if (!oldRec) { arr.push(rec); applied++; }
          else if (JSON.stringify(oldRec) !== JSON.stringify(rec)) { log('gm_slices:' + row.slice, oldRec, rec); Object.assign(oldRec, rec); applied++; }
        } else if (t === 'stock_moves') {
          if (!db.moves.some(function (x) { return x.id === row.id; })) { db.moves.push({ id: row.id, date: row.move_date, itemId: row.item_id, whId: row.wh_id, qty: Number(row.qty), cost: Number(row.cost), kind: row.kind, docId: row.document_id, docNo: row.doc_no }); applied++; }
        }
      });
      return applied;
    }

    return { rowsOf: rowsOf, diff: diff, capture: capture, pushAll: pushAll, enqueue: enqueue, queue: queue, pending: pending,
      push: push, pull: pull, applyRows: applyRows, lastRev: lastRev, setRev: setRev,
      stuckList: stuckList, stuckClear: stuckClear, stuckRetry: stuckRetry, stuckMark: stuckMark, stuckDrop: stuckDrop,
      setTransport: function (t) { transport = t; } };
  }
  /* ---- ناقل Supabase (PostgREST). مستخدمش لسه: المفاتيح لسه ماوصلتش ---- */
  function postgrest(url, key, opts3) {
    var token = (opts3 && opts3.token) || null;
    var noRev = {};   /* جداول اتأكدنا إنها لسه من غير عمود rev — مانعملش نفس الطلب الفاشل كل مرة */
    function bearer() { return token || key; }
    function hdr(extra) {
      var h = { apikey: key, Authorization: 'Bearer ' + bearer(), 'Content-Type': 'application/json' };
      Object.keys(extra || {}).forEach(function (k) { h[k] = extra[k]; });
      return h;
    }
    function _busy(on) { try { if (typeof window !== 'undefined' && window.gmBusy) window.gmBusy(on); } catch (e) {} }
    function call(path, opt) {
      _busy(true);
      var _done = function () { _busy(false); };
      return fetch(url.replace(/\/+$/, '') + '/rest/v1/' + path, opt).then(function (r) {
        if (!r.ok) return r.text().then(function (t2) { _done(); throw new Error('supabase ' + r.status + ': ' + t2.slice(0, 200)); });
        _done();
        return r.text();
      }, function (e) { _done(); throw e; });
    }
    var PUSH_ORDER = ['warehouses', 'accounts', 'items', 'partners', 'expense_categories', 'partner_accounts',
      'documents', 'document_lines', 'doc_payments', 'stock_moves', 'gm_slices'];

    /* رفع جدول واحد. بيرمي الخطأ بره عشان push يعرف مين اللي فشل. */
    function pushTable(companyId, table, list, hooks) {
      var ups = list.filter(function (c) { return c.op === 'upsert'; }).map(function (c) {
        var row = {}; Object.keys(c.row).forEach(function (k) { row[k] = c.row[k]; }); row.company_id = companyId;
        /* تتبّع المصدر: كل مستند بيشيل اسم اللي عدّله فعلاً ووقت التعديل.
           الاسم جاي من المستخدم اللي داخل على البرنامج، مش قيمة ثابتة. */
        if (table === 'documents') {
          var who = (opts3 && opts3.actor) || '';
          if (who) row.updated_by = String(who);
          row.updated_at = new Date().toISOString();
        }
        /* كل صف لازم يطلع بـid — السيرفر بيرفض صف بـid فاضي (23502) ويسيب الجدول فاضي */
        if (row.id == null || row.id === '') row.id = c.id || (table + '-' + Math.random().toString(36).slice(2, 10));
        /* doc_payments في النسخة المنشورة id بتاعه bigserial، فمابنكتبوش من العميل.
           عشان إعادة المحاولة ماتعملش تكرار: بنمسح حركات المستند الأول وبعدين نكتبها. */
        if (table === 'doc_payments') delete row.id;
        return row;
      });
      var dels = list.filter(function (c) { return c.op === 'delete'; }).map(function (c) { return c.id; });
      var p = Promise.resolve();
      /* المدفوعات: ممنوع «امسح وبعدين اكتب» — صلاحية الحذف للأدمن بس،
         فالحساب العادي كان بياخد ٢٠٤ من غير ما يمسح صف واحد، وبعدها بيكتب،
         فكل رفعة كانت بتزوّد نسخة جديدة (الخزنة اتضاعفت ٤ مرات في الشيت).
         الحل: مطابقة صف بصف — اللي موجود بيتعدّل، واللي ناقص بيتضاف، والزيادة بتتشال لو مسموح. */
      var payDone = false;
      if (table === 'doc_payments' && ups.length) {
        payDone = true;
        var docIds = ups.map(function (r) { return r.document_id; }).filter(function (v, i, a) { return v && a.indexOf(v) === i; });
        p = p.then(function () {
          return call('doc_payments?select=id,document_id,account_id,amount&company_id=eq.' + companyId +
            '&document_id=in.(' + docIds.map(encodeURIComponent).join(',') + ')', { headers: hdr() }).then(function (txt) {
            var have = [];
            try { have = JSON.parse(txt || '[]') || []; } catch (e) { have = []; }
            var keyOf = function (d, a) { return String(d) + '|' + String(a); };
            var H = {};
            have.forEach(function (r) { if (!H[keyOf(r.document_id, r.account_id)]) H[keyOf(r.document_id, r.account_id)] = r; });
            var W = {};
            ups.forEach(function (r) { W[keyOf(r.document_id, r.account_id)] = r; });
            var jobs = [];
            Object.keys(W).forEach(function (k) {
              var row = W[k], old = H[k];
              if (old) {
                if (Number(old.amount) !== Number(row.amount)) {
                  jobs.push(call('doc_payments?id=eq.' + old.id, { method: 'PATCH', headers: hdr({ Prefer: 'return=minimal' }),
                    body: JSON.stringify({ amount: Number(row.amount) }) }));
                }
              } else {
                jobs.push(call('doc_payments', { method: 'POST', headers: hdr({ Prefer: 'return=minimal' }), body: JSON.stringify([row]) }));
              }
            });
            /* صفوف زيادة لنفس المستند: بتتشال (لو الحساب أدمن؛ غير كده بتتعامل كنسخة منسوخة) */
            have.forEach(function (r) { if (!W[keyOf(r.document_id, r.account_id)]) jobs.push(call('doc_payments?id=eq.' + r.id, { method: 'DELETE', headers: hdr() })); });
            return Promise.all(jobs);
          });
        });
      }
      /* الشرائح (جرد/شيكات/أصول/مراحل...) بتترفع شريحة شريحة، مش دفعة واحدة:
         لو شريحة واحدة وقعت (جدول مش موجود على السيرفر مثلًا) الباقي بيعدي،
         واللي وقع بيفضل في الطابور ومابيضيعش. */
      if (ups.length && table === 'gm_slices') {
        var bySlice = {};
        ups.forEach(function (r) { (bySlice[r.slice] = bySlice[r.slice] || []).push(r); });
        var sliceFails = {};
        p = p.then(function () {
          return Object.keys(bySlice).reduce(function (chain, sl) {
            return chain.then(function () {
              return call('gm_slices?on_conflict=company_id,slice,id', { method: 'POST', headers: hdr({ Prefer: 'resolution=merge-duplicates,return=minimal' }), body: JSON.stringify(bySlice[sl]) })
                .catch(function (e) { sliceFails[sl] = String((e && e.message) || e); });
            });
          }, Promise.resolve());
        }).then(function () {
          if (!Object.keys(sliceFails).length) return;
          var err = new Error(Object.keys(sliceFails).map(function (sl) { return sl + ': ' + sliceFails[sl]; }).join(' · '));
          err.failedSlices = sliceFails;
          throw err;
        });
      }
      if (ups.length && table !== 'gm_slices' && !payDone) p = p.then(function () {
        /* doc_payments مفيش عليه مفتاح مركّب في النسخة المنشورة، فبنكتبه إدخال عادي
           بعد ما مسحنا حركات المستند — مفيش تكرار ومفيش ON CONFLICT. */
        var path = (table === 'doc_payments') ? table : (table + '?on_conflict=company_id,id');
        var prefer = (table === 'doc_payments') ? 'return=minimal' : 'resolution=merge-duplicates,return=minimal';
        var one = function (row) { return call(path, { method: 'POST', headers: hdr({ Prefer: prefer }), body: JSON.stringify([row]) }); };
        return call(path, { method: 'POST', headers: hdr({ Prefer: prefer }), body: JSON.stringify(ups) }).catch(function (e) {
          /* رقم مستند متكرر (جهاز تاني خد نفس الرقم): بناخد رقم جديد من السيرفر ونعيد مرة واحدة.
             قاعدة البيانات هي الحكم — مفتاح فريد (company_id, no). */
          if (table !== 'documents' || !/409|23505/.test(String(e && e.message))) throw e;
          return ups.reduce(function (chain, row) {
            return chain.then(function () {
              return one(row).catch(function (e2) {
                if (!/409|23505/.test(String(e2 && e2.message))) throw e2;
                if (!hooks || typeof hooks.onDupNo !== 'function') throw e2;
                return Promise.resolve(hooks.onDupNo(row)).then(function (newNo) {
                  if (!newNo) throw e2;
                  row.no = newNo;
                  return one(row);
                });
              });
            });
          }, Promise.resolve());
        });
      });
      if (dels.length && table === 'gm_slices') {
        /* مفتاح مركّب: بنمسح السجل بمفتاحه (الشريحة + الهوية) */
        p = p.then(function () {
          return list.filter(function (c) { return c.op === 'delete'; }).reduce(function (chain, c) {
            return chain.then(function () {
              var parts = String(c.id).split(SLICE_SEP);
              var sl = parts.shift(), rid = parts.join(SLICE_SEP);
              return call('gm_slices?company_id=eq.' + companyId + '&slice=eq.' + encodeURIComponent(sl) + '&id=eq.' + encodeURIComponent(rid),
                { method: 'DELETE', headers: hdr() });
            });
          }, Promise.resolve());
        });
      } else if (dels.length && table === 'doc_payments') {
        /* id المدفوعة عندنا مركّب «معرّف المستند:رقم السطر»، والعمود id على السيرفر bigint.
           فممنوع نبعت الـid المركّب — بنمسح حركات المستند كلها بمفتاح document_id. */
        var delDocs = dels.map(function (x) { return String(x).split(':')[0]; })
          .filter(function (v, i, a) { return v && a.indexOf(v) === i; });
        p = p.then(function () {
          return call('doc_payments?company_id=eq.' + companyId + '&document_id=in.(' + delDocs.map(encodeURIComponent).join(',') + ')',
            { method: 'DELETE', headers: hdr() });
        });
      } else if (dels.length) p = p.then(function () {
        return call(table + '?company_id=eq.' + companyId + '&id=in.(' + dels.map(encodeURIComponent).join(',') + ')', { method: 'DELETE', headers: hdr() });
      });
      return p;
    }

    return {
      /* قراءة وتعديل صفوف (صندوق الأوامر) — نفس التوكن ونفس الحدود */
      get: function (path) {
        return call(path, { method: 'GET', headers: hdr() }).then(function (t) {
          var j = []; try { j = JSON.parse(t || '[]'); } catch (e) { j = []; }
          return j;
        }, function (e) { return { __error: String(e.message || e) }; });
      },
      /* إدخال صفوف (سجل الفحص مثلًا) — return=minimal عشان القراءة بعد الإدخال بتفشل مع RLS */
      post: function (table, rows) {
        return call(table, { method: 'POST', headers: hdr({ Prefer: 'return=minimal' }), body: JSON.stringify(rows) })
          .then(function () { return { ok: true }; }, function (e) { return { ok: false, error: String(e.message || e) }; });
      },
      /* حذف صفوف بمسار كامل — بيستخدمه النسخ الاحتياطي السحابي (تنضيف أجزاء اليوم) */
      del: function (path) {
        return call(path, { method: 'DELETE', headers: hdr() })
          .then(function () { return { ok: true }; }, function (e) { return { ok: false, error: String(e.message || e) }; });
      },
      patch: function (path, body) {
        return call(path, { method: 'PATCH', headers: hdr({ Prefer: 'return=minimal' }), body: JSON.stringify(body) })
          .then(function () { return { ok: true }; }, function (e) { return { ok: false, error: String(e.message || e) }; });
      },
      /* إنشاء شركة: الصف + مستخدم الجهاز + العضوية. كلهم return=minimal لأن القراءة بعد
         الإدخال بتفشل قبل ما العضوية تتكتب. */
      createCompany: function (companyId, name, userId, deviceLabel) {
        var chain = call('companies', { method: 'POST', headers: hdr({ Prefer: 'return=minimal' }),
          body: JSON.stringify([{ id: companyId, name: name }]) });
        if (userId) {
          chain = chain.then(function () {
            return call('app_users', { method: 'POST', headers: hdr({ Prefer: 'resolution=merge-duplicates,return=minimal' }),
              body: JSON.stringify([{ id: userId, name: deviceLabel || 'جهاز' }]) });
          }).then(function () {
            return call('company_members', { method: 'POST', headers: hdr({ Prefer: 'return=minimal' }),
              body: JSON.stringify([{ company_id: companyId, user_id: userId, role: 'admin', device_label: deviceLabel || null }]) });
          });
        }
        return chain.then(function () { return { ok: true }; }, function (e) { return { ok: false, error: String(e.message || e) }; });
      },
      /* ترتيب الرفع بالاعتماديات: الأب قبل الابن.
         المستند قبل سطوره ومدفوعاته، والصنف والطرف والمخزن قبل المستند اللي بيشاور عليهم. */
      push: function (companyId, changes, hooks) {
        var byTable = {};
        changes.forEach(function (c) { (byTable[c.table] = byTable[c.table] || []).push(c); });
        var tables = PUSH_ORDER.filter(function (t) { return byTable[t] && byTable[t].length; })
          .concat(Object.keys(byTable).filter(function (t) { return PUSH_ORDER.indexOf(t) < 0; }));
        /* كل جدول لوحده: فشل جدول مابيوقفش اللي بعده، واسمه بيرجع في failed */
        var failed = {};
        return tables.reduce(function (chain, table) {
          return chain.then(function () {
            return pushTable(companyId, table, byTable[table], hooks).catch(function (e) {
              /* شريحة وقعت لوحدها: بنسجلها بمفتاحها عشان طابور الشرايح التانية يفضى */
              if (e && e.failedSlices) {
                Object.keys(e.failedSlices).forEach(function (sl) { failed[table + ':' + sl] = e.failedSlices[sl]; });
                return;
              }
              failed[table] = String((e && e.message) || e);
            });
          });
        }, Promise.resolve()).then(function () {
          /* سجل النشاط: مين سجّل إيه وامتى. أفضل محاولة — مش بيوقف الرفع لو فشل. */
          var me = (opts3 && opts3.userId) || null;
          /* سجل النشاط بيسجل التغيير مرة واحدة بس: الرفعة الكاملة بترفع كل المستندات
             (نفس الصفوف بنفس القيم)، فلو سجلناها كل مرة السجل بيتضاعف (6 بقى 12).
             بنحتفظ ببصمة كل مستند، واللي بصمته اتغير بس هو اللي بيتسجل. */
          var docs = changes.filter(function (c) { return c.table === 'documents' && c.op === 'upsert'; })
            .map(function (c) { return c.row; });
          if (docs.length && !failed.documents) {
            var SIGK = 'gm_audit_doc_sig:' + companyId;
            var store = null;
            try { store = (opts3 && opts3.storage) || (typeof localStorage !== 'undefined' ? localStorage : null); } catch (eSt) { store = null; }
            var sig = {};
            try { sig = JSON.parse((store && store.getItem(SIGK)) || '{}') || {}; } catch (eSg) { sig = {}; }
            /* أول مزامنة على جهاز لسه ماعندهوش بصمات: بنبني البصمة من اللي على السيرفر
               قبل الرفع. غير كده كل مستند بيتحسب «جديد» والسجل بيتملى بسطور مالهاش معنى.
               المقارنة بالمحتوى (نوع/رقم/حالة/عكس/صافي/تكلفة/تاريخ) مش بالوجود. */
            var seedP = Promise.resolve();
            if (!Object.keys(sig).length) {
              seedP = call('documents?select=id,kind,no,status,reversed,net_amt,total_cost,doc_date&company_id=eq.' + encodeURIComponent(companyId))
                .then(function (txt) {
                  var rows = [];
                  try { rows = JSON.parse(txt || '[]') || []; } catch (eP) { rows = []; }
                  if (Array.isArray(rows)) rows.forEach(function (r) {
                    sig[String(r.id)] = [r.kind, r.no, r.status, r.reversed, r.net_amt, r.total_cost, r.doc_date].join('|');
                  });
                }, function () { /* ماقدرناش نقرا: بنكمل بالبصمة الفاضية زي الأول */ });
            }
            return seedP.then(function () {
            var fresh = docs.filter(function (r) {
              var k = String(r.id || '');
              if (!k) return false;
              var s2 = [r.kind, r.no, r.status, r.reversed, r.net_amt, r.total_cost, r.doc_date].join('|');
              if (sig[k] === s2) return false;
              sig[k] = s2;
              return true;
            });
            try { if (store) store.setItem(SIGK, JSON.stringify(sig)); } catch (eSg2) { }
            /* رفعة كاملة مالهاش أي تغيير: مفيش سطر في السجل خالص */
            if (!fresh.length) return { ok: true, failed: failed };
            var who2 = String((opts3 && opts3.actor) || '').trim();
            /* بس المستندات اللي اتعدلت على الجهاز ده — مش اللي جاية من جهاز تاني */
            var mineDocs = null;
            try { mineDocs = read(localDocsKey(), []); } catch (eM) { mineDocs = []; }
            if (Array.isArray(mineDocs) && mineDocs.length) {
              fresh = fresh.filter(function (r) { return mineDocs.indexOf(String(r.id)) >= 0; });
              try { write(localDocsKey(), mineDocs.filter(function (id) { return !fresh.some(function (r) { return String(r.id) === id; }); })); } catch (eM2) { }
            }
            if (!fresh.length) return { ok: true, failed: failed };
            var body = fresh.map(function (r) {
              /* الاسم الأول في التفاصيل: أي جهاز يفتح السجل يعرف مين عمل الحركة */
              var amt = Number(r.net_amt) || Number(r.total_cost) || 0;
              return { company_id: companyId, user_id: me, action: 'حفظ مستند',
                detail: (who2 ? who2 + ' — ' : '') + String(r.kind || '') + ' ' + String(r.no || '') + (amt ? ' — ' + amt : '') };
            });
            return call('audit_log', { method: 'POST', headers: hdr({ Prefer: 'return=minimal' }), body: JSON.stringify(body) })
              .catch(function () { })
              .then(function () { return { ok: true, failed: failed }; });
            });
          }
          return { ok: true, failed: failed };
        });
      },
      /* نداء دالة محمية على السحابة (rpc). بيرجع القيمة زي ما هي، وبيرفض لو حصل خطأ
         (عشان اللي بينادي يقدر يفرّق بين الشبكة والصلاحيات والدالة اللي مش موجودة). */
      rpc: function (fn, args) {
        return fetch(url.replace(/\/+$/, '') + '/rest/v1/rpc/' + encodeURIComponent(fn), {
          method: 'POST', headers: hdr(), body: JSON.stringify(args || {})
        }).then(function (r) {
          return r.text().then(function (txt) {
            if (!r.ok) {
              var e = new Error('supabase ' + r.status + ': ' + String(txt || '').slice(0, 200));
              e.status = r.status; throw e;
            }
            try { return txt ? JSON.parse(txt) : null; } catch (e2) { return txt; }
          });
        });
      },
      pull: function (companyId, sinceIn) {
        var tables = ['warehouses','accounts','items','partners','expense_categories','partner_accounts','documents','document_lines','doc_payments','stock_moves','gm_slices'];
        var failed = {};
        /* علامة السحب لو أعلى من أعلى rev موجود على السيرفر تبقى مستحيل تكون صح:
           الجهاز بيسأل «هات اللي بعد ٣٠٠٠» والسيرفر أقصى حاجة عنده ٢٠١٧، فيفضل فاضي للأبد.
           بنقيس أعلى rev الأول، ولو العلامة أعلى منه بنسحب من الأول. */
        var startSince = Promise.resolve(Number(sinceIn) || 0);
        if (Number(sinceIn) > 0) {
          startSince = call('documents?select=rev&company_id=eq.' + companyId + '&order=rev.desc&limit=1', { headers: hdr() })
            .then(function (txt) {
              var rows = []; try { rows = JSON.parse(txt || '[]') || []; } catch (e) { rows = []; }
              var mx = rows.length ? (Number(rows[0].rev) || 0) : 0;
              return (mx && Number(sinceIn) > mx) ? 0 : Number(sinceIn);
            }, function () { return Number(sinceIn); });
        }
        return startSince.then(function (since) {
        return tables.reduce(function (chain, table) {
          return chain.then(function (acc) {
            function read(withRev) {
              /* gm_slices بتتقرا كاملة كل مرة: صفوفها القديمة (اللي اتسجلت قبل ما الجدول يتوجد)
                 rev بتاعها ١، فلو مشينا بفلتر rev=gt.since جهاز اتزامن قبل كده مش هيشوفها أبدًا. */
              var useRev = withRev && !noRev[table] && table !== 'gm_slices';
              var qs = useRev
                ? '?select=*&company_id=eq.' + companyId + '&rev=gt.' + Number(since || 0) + '&order=rev.asc&limit=2000'
                : '?select=*&company_id=eq.' + companyId + '&limit=5000';
              return call(table + qs, { headers: hdr() }).then(function (txt) {
                var rows = JSON.parse(txt || '[]');
                rows.forEach(function (r) { acc.rows.push({ table: table, row: r }); if (Number(r.rev) > acc.rev) acc.rev = Number(r.rev); });
                return acc;
              });
            }
            /* لو الجدول لسه من غير عمود rev (نسخة مخطط أقدم) بنقراه كله ونعتمد على الـid.
               ولو القراءة التانية فشلت كمان (الجدول نفسه مش موجود): بنسجل الجدول ده كفاشل
               وبنسيبه فاضي — باقي الجداول بتنزل عادي. عطل جدول واحد مايوقفش السحب كله. */
            return read(true).catch(function (e) {
              if (/42703|does not exist|PGRST205/i.test(String(e && e.message))) {
                noRev[table] = true;
                return read(false).catch(function (e2) {
                  failed[table] = String((e2 && e2.message) || e2);
                  return acc;
                });
              }
              failed[table] = String((e && e.message) || e);
              return acc;
            });
          });
        }, Promise.resolve({ rows: [], rev: Number(since || 0) })).then(function (acc) { return { ok: true, rows: acc.rows, rev: acc.rev, failed: failed }; });
        });
      }
    };
  }
  /* دخول مجهول لكل جهاز: بيرجع توكن الجهاز اللي RLS بيستخدمه كـ auth.uid() */
  function anonSignIn(url, key) {
    return fetch(url.replace(/\/+$/, '') + '/auth/v1/signup', {
      method: 'POST',
      headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: '{}'
    }).then(function (r) {
      return r.text().then(function (t) {
        var j = {}; try { j = JSON.parse(t); } catch (e) { }
        if (!r.ok) throw new Error('signin ' + r.status + ': ' + (j.msg || j.message || t.slice(0, 160)));
        return { token: j.access_token, userId: (j.user || {}).id, refresh: j.refresh_token };
      });
    });
  }
  /* الشركة في قاعدة البيانات ليها uuid، والبرنامج بيستخدم id نصي. الخريطة دي بتربط الاتنين
     وبتتخزن على الجهاز، فمفيش داعي نغيّر شكل الجداول. */
  function ensureCompany(storage, transport, appCompanyId, name) {
    var MAP = 'gm_sync_co_map';
    var map = {};
    try { map = JSON.parse(storage.getItem(MAP) || '{}'); } catch (e) { }
    if (map[appCompanyId]) return Promise.resolve({ id: map[appCompanyId], created: false });
    var id = (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID()
      : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
        var r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 3 | 8); return v.toString(16);
      });
    return transport.createCompany(id, name).then(function (res) {
      if (!res || res.ok !== true) throw new Error((res && res.error) || 'company create failed');
      map[appCompanyId] = id;
      try { storage.setItem(MAP, JSON.stringify(map)); } catch (e) { }
      return { id: id, created: true };
    });
  }
  /* تجديد جلسة الجهاز: التوكن المجهول بيخلص بعد ساعة، فبنجدده بدل ما كل حاجة ترجع JWT expired */
  function refreshSession(url, key, refreshToken) {
    return fetch(url.replace(/\/+$/, '') + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: refreshToken })
    }).then(function (r) {
      return r.text().then(function (t) {
        var j = {}; try { j = JSON.parse(t); } catch (e) { }
        if (!r.ok || !j.access_token) throw new Error('refresh ' + r.status);
        return { token: j.access_token, userId: (j.user || {}).id, refresh: j.refresh_token || refreshToken };
      });
    });
  }
  var api = { create: create, postgrest: postgrest, anonSignIn: anonSignIn, refreshSession: refreshSession, ensureCompany: ensureCompany,
    setTransportToken: function (t) { transportToken = t; } };
  var transportToken = null;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GM_SYNC = api;
})(typeof window !== 'undefined' ? window : globalThis);
