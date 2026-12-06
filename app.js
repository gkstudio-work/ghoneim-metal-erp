/* GHONEIM METAL — UI layer */
(function () {
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var el = function (tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var KEY = 'gm_erp_v1';
  var db = load();

  function load() {
    try { var r = localStorage.getItem(KEY); if (r) { var d = JSON.parse(r); if (d && d.v === 1) return d; } } catch (e) { }
    return GM.emptyDB();
  }
  function saveLocal() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { toast('تعذر الحفظ على الجهاز'); } }
  function save() { saveLocal(); if (typeof CLOUD !== 'undefined' && CLOUD) CLOUD.markDirty(); }

  function toast(msg, bad) {
    var t = el('div', 'toast' + (bad ? ' bad' : ''), esc(msg));
    document.body.appendChild(t);
    setTimeout(function () { t.classList.add('in'); }, 10);
    setTimeout(function () { t.classList.remove('in'); setTimeout(function () { t.remove(); }, 250); }, 2600);
  }

  /* ---------- cloud sync (Supabase) ---------- */
  var CLOUD = (function () {
    var CFG = 'gm_cloud_cfg', SES = 'gm_cloud_session', REV = 'gm_cloud_rev', DIRT = 'gm_cloud_dirty';
    var busy = false, timer = null, err = '';
    var DEF = { url: 'https://waxggskhblwpkvezeoxk.supabase.co', key: 'sb_publishable_YMPtDIT76fAQJWFJWIY-Jg_PfDhUA-n' };
    function cfg() { try { var c = JSON.parse(localStorage.getItem(CFG) || 'null'); if (c && c.url && c.key) return c; } catch (e) { } return { url: DEF.url, key: DEF.key }; }
    function setCfg(u, k) { localStorage.setItem(CFG, JSON.stringify({ url: String(u || '').trim().replace(/\/+$/, ''), key: String(k || '').trim() })); }
    function ses() { try { return JSON.parse(localStorage.getItem(SES) || 'null'); } catch (e) { return null; } }
    function setSes(s) { if (s) localStorage.setItem(SES, JSON.stringify(s)); else localStorage.removeItem(SES); }
    function rev() { return Number(localStorage.getItem(REV) || 0); }
    function setRev(n) { localStorage.setItem(REV, String(Number(n) || 0)); }
    function dirty() { return localStorage.getItem(DIRT) === '1'; }
    function setDirty(v) { if (v) localStorage.setItem(DIRT, '1'); else localStorage.removeItem(DIRT); }
    function ready() { var c = cfg(); return !!(c.url && c.key); }
    function authed() { return ready() && !!ses(); }
    function status() {
      if (!ready()) return { s: 'off', t: 'مش متوصل بقاعدة أونلاين — البيانات محفوظة على الجهاز بس.' };
      if (!authed()) return { s: 'cfg', t: 'الإعدادات متسجلة، محتاج تسجيل دخول.' };
      if (err) return { s: 'err', t: 'آخر محاولة فشلت: ' + err };
      if (dirty()) return { s: 'pend', t: 'متوصل، وفيه تغييرات لسه بتترفع.' };
      return { s: 'on', t: 'متزامن مع السيرفر — نسخة ' + rev() + '.' };
    }
    async function call(path, opts) {
      opts = opts || {};
      var c = cfg(), s = ses();
      var h = Object.assign({ apikey: c.key, 'Content-Type': 'application/json' }, opts.headers || {});
      h.Authorization = 'Bearer ' + (s && s.access_token ? s.access_token : c.key);
      var init = { method: opts.method || 'GET', headers: h };
      if (opts.body != null) init.body = opts.body;
      var r = await fetch(c.url + path, init);
      var txt = await r.text(), body = null;
      if (txt) { try { body = JSON.parse(txt); } catch (e) { body = txt; } }
      if (!r.ok) {
        var m = (body && (body.message || body.error_description || body.msg || body.hint)) || ('HTTP ' + r.status);
        throw new Error(String(m));
      }
      return body;
    }
    async function refresh() {
      var s = ses();
      if (!s || !s.refresh_token) return false;
      try {
        var b = await call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: s.refresh_token }) });
        setSes({ access_token: b.access_token, refresh_token: b.refresh_token, email: (b.user && b.user.email) || s.email });
        return true;
      } catch (e) { setSes(null); return false; }
    }
    async function login(email, pass) {
      var b = await call('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email: email, password: pass }) });
      setSes({ access_token: b.access_token, refresh_token: b.refresh_token, email: (b.user && b.user.email) || email });
      try { await call('/rest/v1/rpc/gm_claim', { method: 'POST', body: '{}' }); } catch (e) { }
      return true;
    }
    async function pull() {
      var rows = await call('/rest/v1/gm_state?id=eq.main&select=doc,rev');
      return (rows && rows[0]) || null;
    }
    async function create() {
      var rows = await call('/rest/v1/gm_state', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify([{ id: 'main', doc: db, rev: 1 }]) });
      return rows;
    }
    async function pushDoc() {
      var rows = await call('/rest/v1/gm_state?id=eq.main&rev=eq.' + rev(), {
        method: 'PATCH', headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ doc: db, rev: rev() + 1, updated_at: new Date().toISOString() })
      });
      return !!(rows && rows.length);
    }
    function adopt(row) {
      db = row.doc; setRev(row.rev); saveLocal(); setDirty(false); err = '';
      render();
    }
    async function sync(loud) {
      if (busy || !authed()) return;
      busy = true; err = '';
      try {
        var row = null;
        try { row = await pull(); }
        catch (e) {
          if (/jwt|token|expired|401|invalid/i.test(String(e.message))) {
            if (await refresh()) row = await pull(); else throw e;
          } else throw e;
        }
        if (!row) {
          try { await create(); setRev(1); setDirty(false); }
          catch (e) { row = await pull(); if (row) adopt(row); else throw e; }
        } else if (!dirty()) {
          if (row.rev > rev() || rev() === 0) adopt(row);
        } else {
          var ok = await pushDoc();
          if (ok) { setRev(rev() + 1); setDirty(false); }
          else {
            var keep = 'gm_erp_conflict_' + Date.now();
            try { localStorage.setItem(keep, JSON.stringify(db)); } catch (e) {}
            adopt(row);
            toast('جهاز تاني عدّل في نفس اللحظة — حمّلت أحدث نسخة وحفظت تعديلك على الجهاز', true);
          }
        }
        if (loud) toast('تمت المزامنة');
      } catch (e) {
        err = String(e.message || e);
        if (loud) toast('المزامنة فشلت: ' + err, true);
      } finally {
        busy = false;
        if (location.hash === '#/settings') render();
      }
    }
    function queue() { setDirty(true); clearTimeout(timer); timer = setTimeout(function () { sync(false); }, 1200); }
    function boot() { if (authed()) sync(false); }
    return { cfg: cfg, setCfg: setCfg, ses: ses, setSes: setSes, rev: rev, dirty: dirty, ready: ready, authed: authed, status: status,
      login: login, sync: sync, queue: queue, boot: boot, markDirty: function () { queue(); } };
  })();

  function cloudCard() {
    var c = CLOUD.cfg(), st = CLOUD.status(), s = CLOUD.ses();
    var tone = st.s === 'on' ? 'ok' : (st.s === 'err' ? 'rev' : 'warn');
    var label = st.s === 'on' ? 'متزامن' : (st.s === 'err' ? 'خطأ' : (st.s === 'pend' ? 'جاري الرفع' : 'غير متصل'));
    return '<div class="card"><div class="card-h"><h3>قاعدة البيانات الأونلاين</h3></div>' +
      '<p class="muted"><span class="pill ' + tone + '">' + label + '</span> ' + esc(st.t) + '</p>' +
      '<label class="fld"><span>Project URL</span><input id="clUrl" dir="ltr" placeholder="https://xxxx.supabase.co" value="' + esc(c.url) + '"></label>' +
      '<label class="fld"><span>anon / publishable key</span><input id="clKey" dir="ltr" placeholder="eyJhbGciOi..." value="' + esc(c.key) + '"></label>' +
      (s ? '' : '<label class="fld"><span>إيميل المستخدم</span><input id="clEmail" dir="ltr" type="email" autocomplete="username"></label>' +
        '<label class="fld"><span>الباسورد</span><input id="clPass" dir="ltr" type="password" autocomplete="current-password"></label>') +
      '<div class="qa wrap"><button class="btn" id="clSaveCfg">حفظ الإعدادات</button>' +
      (CLOUD.ready() && !s ? '<button class="btn primary" id="clLogin">دخول ومزامنة</button>' : '') +
      (s ? '<button class="btn primary" id="clSync">مزامنة الآن</button><button class="btn ghost" id="clOut">خروج</button>' : '') +
      '</div>' +
      (s ? '<p class="muted">مسجل كـ ' + esc(s.email || '') + ' — نسخة البيانات ' + CLOUD.rev() + '</p>' : '') +
      '<p class="muted">المفتاح ده آمن للنشر لأنه محمي بصلاحيات الصفوف. مفتاح service_role مايتكتبش هنا أبداً.</p>' +
      '</div>';
  }

  /* ---------- modal ---------- */
  function closeModal() { var m = $('#modal'); m.classList.remove('open'); m.innerHTML = ''; }
  function openModal(title, bodyHTML, footHTML, wide) {
    var m = $('#modal');
    m.innerHTML = '<div class="sheet' + (wide ? ' wide' : '') + '"><div class="sheet-head"><h3>' + esc(title) + '</h3><button class="icon-btn" data-close>&#10005;</button></div><div class="sheet-body">' + bodyHTML + '</div>' + (footHTML ? '<div class="sheet-foot">' + footHTML + '</div>' : '') + '</div>';
    m.classList.add('open');
    m.querySelectorAll('[data-close]').forEach(function (b) { b.onclick = closeModal; });
    m.onclick = function (e) { if (e.target === m) closeModal(); };
    return m;
  }
  function confirmBox(title, msg, okLabel, cb, danger) {
    openModal(title, '<p class="muted">' + esc(msg) + '</p><label class="fld"><span>السبب (اختياري)</span><input id="cReason" type="text"></label>',
      '<button class="btn ghost" data-close>إلغاء</button><button class="btn ' + (danger ? 'danger' : 'primary') + '" id="cOk">' + esc(okLabel) + '</button>');
    $('#cOk').onclick = function () { var r = $('#cReason').value.trim(); closeModal(); cb(r); };
  }
  function formModal(title, fields, submitLabel, onSubmit) {
    var html = fields.map(function (f) {
      var v = f.value == null ? '' : f.value;
      if (f.type === 'select') {
        return '<label class="fld"><span>' + esc(f.label) + '</span><select name="' + f.name + '">' + f.options.map(function (o) {
          return '<option value="' + esc(o.value) + '"' + (String(o.value) === String(v) ? ' selected' : '') + '>' + esc(o.label) + '</option>';
        }).join('') + '</select></label>';
      }
      return '<label class="fld"><span>' + esc(f.label) + '</span><input name="' + f.name + '" type="' + (f.type || 'text') + '" value="' + esc(v) + '"' + (f.step ? ' step="' + f.step + '"' : '') + '></label>';
    }).join('');
    openModal(title, '<form id="frm">' + html + '</form>', '<button class="btn ghost" data-close>إلغاء</button><button class="btn primary" id="fOk">' + esc(submitLabel || 'حفظ') + '</button>');
    $('#fOk').onclick = function () {
      var data = {};
      $('#frm').querySelectorAll('[name]').forEach(function (i) { data[i.name] = i.value; });
      closeModal(); onSubmit(data);
    };
    var first = $('#frm').querySelector('input,select'); if (first) first.focus();
  }

  /* ---------- data helpers ---------- */
  function item(id) { return db.items.find(function (i) { return i.id === id; }) || { name: '—' }; }
  function partner(id) { return db.partners.find(function (p) { return p.id === id; }) || { name: '—' }; }
  function acc(id) { return db.accounts.find(function (a) { return a.id === id; }) || { name: '—' }; }
  var KIND = {
    purchase: { label: 'أمر شراء', cls: 'k-po' }, grn: { label: 'إذن استلام', cls: 'k-grn' },
    sale: { label: 'أمر بيع', cls: 'k-so' }, delivery: { label: 'إذن تسليم', cls: 'k-dn' },
    invoice: { label: 'فاتورة', cls: 'k-inv' }, receipt: { label: 'تحصيل', cls: 'k-rc' },
    payment: { label: 'دفعة مورد', cls: 'k-py' }, expense: { label: 'مصروف', cls: 'k-ex' }
  };
  function statusLabel(d) {
    if (d.reversed) return '<span class="pill rev">معكوس</span>';
    if (d.kind === 'purchase') return d.status === 'received' ? '<span class="pill ok">مستلم</span>' : '<span class="pill warn">مفتوح</span>';
    if (d.kind === 'production') return d.status === 'done' ? '<span class="pill ok">منتهي</span>' : '<span class="pill warn">مفتوح</span>';
    if (d.kind === 'sale') return d.status === 'open' ? '<span class="pill warn">مفتوح</span>' : d.status === 'delivered' ? '<span class="pill info">مسلّم</span>' : '<span class="pill ok">مفوتر</span>';
    return '<span class="pill ok">مرحّل</span>';
  }
  function custOptions() { return db.partners.filter(function (p) { return p.kind === 'customer'; }).map(function (p) { return { value: p.id, label: p.name }; }); }
  function suppOptions() { return db.partners.filter(function (p) { return p.kind === 'supplier'; }).map(function (p) { return { value: p.id, label: p.name }; }); }
  function itemOptions() { return db.items.map(function (i) { return { value: i.id, label: i.name }; }); }
  function accOptions() { return db.accounts.map(function (a) { return { value: a.id, label: a.name }; }); }

  /* ---------- document builder ---------- */
  var TYPES = ['وسط', 'جانبي'];
  function docBuilder(kind, partnerKind, dir, existing) {
    var opts = partnerKind === 'supplier' ? suppOptions() : custOptions();
    if (!opts.length) { toast('أضف ' + (partnerKind === 'supplier' ? 'مورد' : 'عميل') + ' أول', true); return; }
    if (!db.items.length) { toast('أضف صنف أول', true); return; }
    function blank(i) { return { itemId: i.id, qty: 1, pieces: 0, type: '', price: kind === 'purchase' ? (i.cost || 0) : (i.price || 0) }; }
    var lines = existing
      ? existing.lines.map(function (l) { return { itemId: l.itemId, qty: l.qty, pieces: l.pieces || 0, type: l.type || '', price: l.price }; })
      : [blank(db.items[0])];
    var html = '<label class="fld"><span>' + (partnerKind === 'supplier' ? 'المورد' : 'العميل') + '</span><select id="dPartner">' +
      opts.map(function (o) { return '<option value="' + o.value + '"' + (existing && existing.partnerId === o.value ? ' selected' : '') + '>' + esc(o.label) + '</option>'; }).join('') + '</select></label>' +
      '<label class="fld"><span>التاريخ</span><input id="dDate" type="date" value="' + (existing ? existing.date : GM.today()) + '"></label>' +
      '<div class="lines" id="dLines"></div>' +
      '<button class="btn ghost sm" id="dAdd">+ سطر</button>' +
      '<div class="tot">الإجمالي: <b id="dTotal">0</b></div>';
    var ttl = existing ? ('تعديل ' + (KIND[existing.kind] ? KIND[existing.kind].label : 'مستند') + ' ' + existing.no)
      : (kind === 'purchase' ? 'أمر شراء جديد' : (kind === 'quotation' ? 'عرض سعر جديد' : (kind === 'ret' ? 'مرتجع جديد' : 'أمر بيع جديد')));
    openModal(ttl, html,
      '<button class="btn ghost" data-close>إلغاء</button><button class="btn primary" id="dSave">حفظ</button>', true);
    function draw() {
      var box = $('#dLines'); box.innerHTML = '';
      lines.forEach(function (l, idx) {
        var row = el('div', 'line');
        row.innerHTML = '<div class="cell item"><span class="lb">الصنف</span><select data-i="' + idx + '" class="li">' + db.items.map(function (i) {
          return '<option value="' + i.id + '"' + (i.id === l.itemId ? ' selected' : '') + '>' + esc(i.name) + '</option>';
        }).join('') + '</select></div>' +
          '<div class="cell"><span class="lb">الكمية</span><input data-i="' + idx + '" class="lq" type="number" min="0" step="0.01" value="' + l.qty + '"></div>' +
          '<div class="cell"><span class="lb">عدد القطع</span><input data-i="' + idx + '" class="lpc" type="number" min="0" step="1" value="' + (l.pieces || 0) + '"></div>' +
          '<div class="cell"><span class="lb">النوع</span><select data-i="' + idx + '" class="lt"><option value="">—</option>' +
            TYPES.map(function (t) { return '<option value="' + t + '"' + (l.type === t ? ' selected' : '') + '>' + t + '</option>'; }).join('') + '</select></div>' +
          '<div class="cell"><span class="lb">السعر</span><input data-i="' + idx + '" class="lp" type="number" min="0" step="0.01" value="' + l.price + '"></div>' +
          '<button class="icon-btn" data-del="' + idx + '">&#10005;</button>';
        box.appendChild(row);
      });
      box.querySelectorAll('.li').forEach(function (s) { s.onchange = function () { lines[+s.dataset.i].itemId = s.value; var it = item(s.value); if (kind === 'purchase') lines[+s.dataset.i].price = it.cost || 0; else lines[+s.dataset.i].price = it.price || 0; draw(); }; });
      box.querySelectorAll('.lq').forEach(function (s) { s.onchange = function () { lines[+s.dataset.i].qty = Number(s.value) || 0; total(); }; });
      box.querySelectorAll('.lpc').forEach(function (s) { s.onchange = function () { lines[+s.dataset.i].pieces = Number(s.value) || 0; }; });
      box.querySelectorAll('.lt').forEach(function (s) { s.onchange = function () { lines[+s.dataset.i].type = s.value; }; });
      box.querySelectorAll('.lp').forEach(function (s) { s.onchange = function () { lines[+s.dataset.i].price = Number(s.value) || 0; total(); }; });
      box.querySelectorAll('[data-del]').forEach(function (b) { b.onclick = function () { if (lines.length > 1) { lines.splice(+b.dataset.del, 1); draw(); } }; });
      total();
    }
    function total() { $('#dTotal').textContent = GM.money(lines.reduce(function (s, l) { return s + l.qty * l.price; }, 0)); }
    $('#dAdd').onclick = function () { lines.push(blank(db.items[0])); draw(); };
    $('#dSave').onclick = function () {
      var keep = lines.filter(function (l) { return l.qty > 0; }).map(function (l) {
        return { itemId: l.itemId, qty: l.qty, pieces: Number(l.pieces) || 0, type: l.type || '', price: l.price };
      });
      if (!keep.length) { toast('أضف كمية', true); return; }
      var data = { partnerId: $('#dPartner').value, date: $('#dDate').value || GM.today(), lines: keep };
      if (existing) {
        existing.partnerId = data.partnerId; existing.date = data.date; existing.lines = data.lines;
        GM.log(db, 'تعديل مستند', existing.no);
        save(); closeModal(); render(); toast('تم تعديل ' + existing.no);
        return;
      }
      var d;
      if (kind === 'purchase') d = GM.createPO(db, data);
      else if (kind === 'quotation') d = GM.createQuotation(db, data);
      else if (kind === 'ret') { var rr = GM.createReturn(db, Object.assign({ dir: dir || 'in' }, data)); if (rr.error) { toast(rr.error, true); return; } d = rr.ok; }
      else d = GM.createSO(db, data);
      save(); closeModal(); toast('تم حفظ ' + d.no);
      go(kind === 'purchase' ? '#/purchases' : (kind === 'quotation' ? '#/quotations' : (kind === 'ret' ? '#/returns' : '#/sales')));
    };
    draw();
  }

  /* ---------- actions ---------- */
  function act(fn) { try { var r = fn(); if (r && r.error) { toast(r.error, true); return null; } save(); render(); return r; } catch (e) { toast('خطأ: ' + e.message, true); return null; } }

  function receiveDoc(id) { var r = act(function () { return GM.receivePO(db, id); }); if (r) toast('تم الاستلام ودخل المخزون'); }
  function deliverDoc(id) { var r = act(function () { return GM.deliverSO(db, id); }); if (r && r.ok) toast('تم التسليم: ' + r.ok.no); }
  function invoiceDoc(id) { var r = act(function () { return GM.invoiceSO(db, id); }); if (r && r.ok) { toast('فاتورة ' + r.ok.no + ' — ' + GM.money(GM.docTotal(r.ok))); } }
  function docEditable(d) {
    if (!d || d.reversed) return false;
    if (['purchase', 'sale', 'quotation'].indexOf(d.kind) < 0) return false;
    if (d.status !== 'open') return false;
    if ((d.lines || []).some(function (l) { return (l.delivered || 0) > 0; })) return false;
    if (db.docs.some(function (x) { return !x.reversed && x.ref === d.no; })) return false;
    return true;
  }
  function editDoc(id) {
    var d = db.docs.find(function (x) { return x.id === id; });
    if (!d) return;
    if (!docEditable(d)) { toast('المستند ده اترحّلت عليه حركة — اعمل «عكس» بدل التعديل', true); return; }
    docBuilder(d.kind, d.kind === 'purchase' ? 'supplier' : 'customer', null, d);
  }
  function deleteDoc(id) {
    var d = db.docs.find(function (x) { return x.id === id; });
    if (!d) return;
    if (!docEditable(d)) { toast('مينفعش يتحذف — عليه حركة مخزون أو فلوس. اعمل «عكس».', true); return; }
    confirmBox('حذف ' + d.no, 'المستند ده لسه مامشاش عليه أي حركة مخزون ولا فلوس، فحذفه مش هيأثر على أي رصيد. تحذفه نهائي؟', 'حذف', function (reason) {
      db.docs = db.docs.filter(function (x) { return x.id !== id; });
      GM.log(db, 'حذف مستند', d.no + (reason ? ' — ' + reason : ''));
      save(); render(); toast('تم حذف ' + d.no);
    }, true);
  }
  function reverseAsk(id) {
    var d = db.docs.find(function (x) { return x.id === id; });
    confirmBox('عكس ' + d.no, 'هيتعمل قيد عكسي ويُحفظ المستند الأصلي. مفيش مسح.', 'تأكيد العكس', function (reason) {
      var r = act(function () { return GM.reverseDoc(db, id, reason); }); if (r) toast('تم العكس');
    }, true);
  }

  /* ---------- views ---------- */
  var R = {};
  R.dashboard = function () {
    var k = GM.kpis(db, db.meta.startDate, '9999-12-31');
    var cards = [
      ['مستحقات العملاء', k.custDue, 'blue'], ['مستحقات الموردين', k.suppDue, 'amber'],
      ['أرصدة الخزائن', k.cash, 'green'], ['أرصدة البنوك', k.bank, 'slate'],
      ['تقييم المخزون', k.stock, 'violet'], ['مبيعات الفترة', k.sales, 'blue'],
      ['تحصيلات الفترة', k.collections, 'green'], ['مصروفات الفترة', k.expenses, 'red']
    ];
    var low = db.items.filter(function (i) { return GM.physical(db, i.id) <= (i.min || 0); });
    return '<div class="page-head"><div><h1>لوحة تحكم ' + esc(db.meta.company) + '</h1><p class="muted">من ' + db.meta.startDate + ' لحد النهارده</p></div>' +
      '<div class="qa"><button class="btn primary" data-go="#/sales/new">+ طلب بيع</button><button class="btn" data-go="#/purchases/new">+ أمر شراء</button>' +
      '<button class="btn" data-act="receipt">+ تحصيل</button><button class="btn" data-act="payment">+ دفع</button></div></div>' +
      '<div class="kpis">' + cards.map(function (c) {
        return '<div class="kpi ' + c[2] + '"><span>' + c[0] + '</span><b>' + GM.fmt(c[1]) + '</b><i>ج.م</i></div>';
      }).join('') + '</div>' +
      '<div class="kpis small">' +
      '<div class="kpi"><span>أوامر بيع مفتوحة</span><b>' + k.openSO + '</b></div>' +
      '<div class="kpi"><span>أوامر شراء مفتوحة</span><b>' + k.openPO + '</b></div>' +
      '<div class="kpi"><span>أصناف تحت الحد</span><b>' + low.length + '</b></div>' +
      '<div class="kpi"><span>أصناف</span><b>' + db.items.length + '</b></div></div>' +
      '<div class="card"><div class="card-h"><h3>تنبيهات المخزون</h3></div>' +
      (low.length ? '<table class="tbl"><thead><tr><th>الصنف</th><th>الرصيد</th><th>الحد</th></tr></thead><tbody>' +
        low.map(function (i) { return '<tr><td>' + esc(i.name) + '</td><td>' + GM.fmt(GM.physical(db, i.id)) + '</td><td>' + GM.fmt(i.min || 0) + '</td></tr>'; }).join('') + '</tbody></table>'
        : '<p class="empty">لا توجد أصناف تحت الحد حالياً</p>') + '</div>';
  };
  R.items = function () {
    return '<div class="page-head"><div><h1>الأصناف</h1><p class="muted">' + db.items.length + ' صنف</p></div><div class="qa"><button class="btn primary" data-act="newItem">+ صنف</button></div></div>' +
      '<div class="card">' + (db.items.length ? '<table class="tbl"><thead><tr><th>الكود</th><th>الصنف</th><th>الرصيد</th><th>محجوز</th><th>متاح</th><th>متوسط التكلفة</th><th>سعر البيع</th><th>القيمة</th><th></th></tr></thead><tbody>' +
        db.items.map(function (i) {
          var p = GM.physical(db, i.id), r = GM.reserved(db, i.id), c = GM.avgCost(db, i.id);
          return '<tr><td class="mono">' + esc(i.code || '') + '</td><td><b>' + esc(i.name) + '</b></td><td>' + GM.fmt(p) + '</td><td>' + GM.fmt(r) + '</td><td class="' + (p - r < 0 ? 'neg' : '') + '">' + GM.fmt(p - r) + '</td><td>' + GM.fmt(c) + '</td><td>' + GM.fmt(i.price || 0) + '</td><td>' + GM.fmt(p * c) + '</td>' +
            '<td class="row-act"><button class="icon-btn" data-edit-item="' + i.id + '">✎</button></td></tr>';
        }).join('') + '</tbody></table>' : '<p class="empty">مفيش أصناف. اضغط «+ صنف».</p>') + '</div>';
  };
  R.partners = function () {
    return '<div class="page-head"><div><h1>العملاء والموردين</h1></div><div class="qa"><button class="btn primary" data-act="newPartner">+ جديد</button></div></div>' +
      '<div class="card">' + (db.partners.length ? '<table class="tbl"><thead><tr><th>الاسم</th><th>النوع</th><th>الهاتف</th><th>الرصيد</th></tr></thead><tbody>' +
        db.partners.map(function (p) {
          var b = GM.partnerBalance(db, p.id);
          return '<tr><td><b>' + esc(p.name) + '</b></td><td>' + (p.kind === 'customer' ? 'عميل' : 'مورد') + '</td><td class="mono">' + esc(p.phone || '') + '</td><td class="' + (b < 0 ? 'neg' : '') + '">' + GM.fmt(Math.abs(b)) + ' ' + (b < 0 ? 'علينا' : 'لينا') + '</td></tr>';
        }).join('') + '</tbody></table>' : '<p class="empty">مفيش عملاء أو موردين.</p>') + '</div>';
  };
  function docList(kind, title, actionsFn, newLink) {
    var docs = db.docs.filter(function (d) { return d.kind === kind; }).slice().reverse();
    return '<div class="page-head"><div><h1>' + title + '</h1><p class="muted">' + docs.length + ' مستند</p></div><div class="qa">' + (newLink ? '<button class="btn primary" data-go="' + newLink + '">+ جديد</button>' : '') + '</div></div>' +
      '<div class="card">' + (docs.length ? '<table class="tbl"><thead><tr><th>الرقم</th><th>التاريخ</th><th>' + (kind === 'purchase' ? 'المورد' : 'العميل') + '</th><th>الإجمالي</th><th>الحالة</th><th></th></tr></thead><tbody>' +
        docs.map(function (d) {
          return '<tr><td class="mono">' + esc(d.no) + '</td><td>' + d.date + '</td><td>' + esc(partner(d.partnerId).name) + '</td><td><b>' + GM.fmt(GM.docTotal(d)) + '</b></td><td>' + statusLabel(d) + '</td>' +
            '<td class="row-act"><button class="btn sm ghost" data-view="' + d.id + '">تفاصيل</button>' +
              '<button class="btn sm ghost" data-print="' + d.id + '">طباعة</button>' +
              (docEditable(d) ? '<button class="btn sm ghost" data-edit-doc="' + d.id + '">تعديل</button><button class="btn sm ghost" data-del-doc="' + d.id + '">حذف</button>' : '') +
              (d.reversed ? '' : actionsFn(d)) + '</td></tr>';
        }).join('') + '</tbody></table>' : '<p class="empty">مفيش مستندات.</p>') + '</div>';
  }
  R.purchases = function () {
    return docList('purchase', 'أوامر الشراء', function (d) {
      return d.status === 'open' ? '<button class="btn sm" data-recv="' + d.id + '">استلام</button>' : '<button class="btn sm ghost" data-rev="' + d.id + '">عكس</button>';
    }, '#/purchases/new');
  };
  R.sales = function () {
    return docList('sale', 'أوامر البيع', function (d) {
      var b = '';
      if (d.status !== 'invoiced') b += '<button class="btn sm" data-dlv="' + d.id + '">تسليم</button>';
      if (d.status !== 'invoiced') b += '<button class="btn sm ghost" data-inv="' + d.id + '">فاتورة</button>';
      if (d.status === 'open') b += '<button class="btn sm ghost" data-rev="' + d.id + '">عكس</button>';
      return b;
    }, '#/sales/new');
  };
  R.invoices = function () {
    return docList('invoice', 'الفواتير', function (d) {
      return '<button class="btn sm" data-collect="' + d.id + '">تحصيل</button><button class="btn sm ghost" data-rev="' + d.id + '">عكس</button>';
    }, null);
  };
  R.finance = function () {
    var moves = db.docs.filter(function (d) { return ['receipt', 'payment', 'expense'].indexOf(d.kind) >= 0; }).slice().reverse();
    return '<div class="page-head"><div><h1>الخزنة والبنوك</h1></div><div class="qa"><button class="btn primary" data-act="receipt">+ تحصيل</button><button class="btn" data-act="payment">+ دفع</button><button class="btn" data-act="expense">+ مصروف</button></div></div>' +
      '<div class="kpis">' + db.accounts.map(function (a) {
        return '<div class="kpi ' + (a.kind === 'cash' ? 'green' : 'slate') + '"><span>' + esc(a.name) + '</span><b>' + GM.fmt(GM.accountBalance(db, a.id)) + '</b><i>ج.م</i></div>';
      }).join('') + '<div class="kpi"><span>+ حساب</span><b><button class="btn sm" data-act="newAcc">إضافة</button></b></div></div>' +
      '<div class="card"><div class="card-h"><h3>الحركات المالية</h3></div>' + (moves.length ? '<table class="tbl"><thead><tr><th>الرقم</th><th>النوع</th><th>التاريخ</th><th>الطرف</th><th>المبلغ</th><th></th></tr></thead><tbody>' +
        moves.map(function (d) {
          return '<tr><td class="mono">' + esc(d.no) + '</td><td>' + KIND[d.kind].label + '</td><td>' + d.date + '</td><td>' + esc(d.partnerId ? partner(d.partnerId).name : (d.note || '—')) + '</td><td><b>' + GM.fmt(GM.docTotal(d)) + '</b></td>' +
            '<td class="row-act">' + (d.reversed ? '<span class="pill rev">معكوس</span>' : '<button class="btn sm ghost" data-rev="' + d.id + '">عكس</button>') + '</td></tr>';
        }).join('') + '</tbody></table>' : '<p class="empty">مفيش حركات.</p>') + '</div>';
  };
  R.docs = function () {
    var docs = db.docs.slice().reverse();
    return '<div class="page-head"><div><h1>كل المستندات</h1><p class="muted">' + docs.length + ' مستند</p></div></div>' +
      '<div class="card">' + (docs.length ? '<table class="tbl"><thead><tr><th>الرقم</th><th>النوع</th><th>التاريخ</th><th>الطرف</th><th>الإجمالي</th><th>الحالة</th><th></th></tr></thead><tbody>' +
        docs.map(function (d) {
          return '<tr><td class="mono">' + esc(d.no) + '</td><td>' + (KIND[d.kind] ? KIND[d.kind].label : d.kind) + '</td><td>' + d.date + '</td><td>' + esc(d.partnerId ? partner(d.partnerId).name : '—') + '</td><td>' + GM.fmt(GM.docTotal(d)) + '</td><td>' + statusLabel(d) + '</td><td class="row-act"><button class="btn sm ghost" data-view="' + d.id + '">تفاصيل</button>' +
            '<button class="btn sm ghost" data-print="' + d.id + '">طباعة</button>' +
            (docEditable(d) ? '<button class="btn sm ghost" data-edit-doc="' + d.id + '">تعديل</button><button class="btn sm ghost" data-del-doc="' + d.id + '">حذف</button>' : '') +
            (d.reversed ? '<span class="pill rev">معكوس</span>' : '<button class="btn sm ghost" data-rev="' + d.id + '">عكس</button>') + '</td></tr>';
        }).join('') + '</tbody></table>' : '<p class="empty">مفيش مستندات.</p>') + '</div>';
  };
  R.settings = function () {
    return '<div class="page-head"><div><h1>الإعدادات</h1></div></div>' +
      '<div class="card"><div class="card-h"><h3>البيانات</h3></div>' +
      '<p class="muted">البيانات محفوظة على هذا الجهاز في هذا المتصفح. اعمل نسخة احتياطية بانتظام.</p>' +
      '<div class="qa wrap"><button class="btn primary" data-act="backup">تنزيل نسخة احتياطية</button>' +
      '<label class="btn">استرجاع نسخة<input type="file" id="restoreFile" accept="application/json" hidden></label>' +
      '<button class="btn ghost" data-act="demo">تحميل بيانات تجريبية</button>' +
      '<button class="btn danger" data-act="wipe">مسح كل البيانات</button></div>' +
      '<label class="fld"><span>تاريخ بداية النظام</span><input id="startDate" type="date" value="' + db.meta.startDate + '"><button class="btn sm" id="saveStart">حفظ</button></label>' +
      '</div>' +
      cloudCard() +
      '<div class="card"><div class="card-h"><h3>المخازن</h3></div><table class="tbl"><thead><tr><th>المخزن</th><th>قيمة المخزون</th></tr></thead><tbody>' +
      db.whs.map(function (w) {
        var v = db.items.reduce(function (s, i) { return s + GM.physical(db, i.id, w.id) * GM.avgCost(db, i.id); }, 0);
        return '<tr><td>' + esc(w.name) + '</td><td>' + GM.fmt(v) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  };
  R.audit = function () {
    return '<div class="page-head"><div><h1>السجل</h1></div></div><div class="card">' +
      (db.audit.length ? '<table class="tbl"><thead><tr><th>الوقت</th><th>العملية</th><th>التفاصيل</th></tr></thead><tbody>' +
        db.audit.map(function (a) { return '<tr><td class="mono">' + a.ts.replace('T', ' ').slice(0, 16) + '</td><td>' + esc(a.action) + '</td><td>' + esc(a.detail) + '</td></tr>'; }).join('') + '</tbody></table>'
        : '<p class="empty">مفيش عمليات مسجلة.</p>') + '</div>';
  };

  /* ---------- doc detail ---------- */
  function viewDoc(id) {
    var d = db.docs.find(function (x) { return x.id === id; });
    if (!d) return;
    var lines = (d.lines || []).map(function (l) {
      return '<tr><td>' + esc(item(l.itemId).name) + '</td><td>' + (l.type ? esc(l.type) : '—') + '</td><td>' + GM.fmt(l.qty) + '</td><td>' + (l.pieces ? GM.fmt(l.pieces) : '—') + '</td><td>' + GM.fmt(l.price) + '</td><td>' + GM.fmt(l.qty * l.price) + '</td></tr>';
    }).join('');
    var body = '<div class="doc-meta"><div><span>النوع</span><b>' + (KIND[d.kind] ? KIND[d.kind].label : d.kind) + '</b></div><div><span>التاريخ</span><b>' + d.date + '</b></div>' +
      '<div><span>الطرف</span><b>' + esc(d.partnerId ? partner(d.partnerId).name : '—') + '</b></div><div><span>الحالة</span><b>' + statusLabel(d) + '</b></div>' +
      (d.ref ? '<div><span>مرجع</span><b class="mono">' + esc(d.ref) + '</b></div>' : '') + '</div>' +
      '<table class="tbl"><thead><tr><th>الصنف</th><th>النوع</th><th>الكمية</th><th>القطع</th><th>السعر</th><th>الإجمالي</th></tr></thead><tbody>' + lines + '</tbody></table>' +
      '<div class="tot">الإجمالي: <b>' + GM.money(GM.docTotal(d)) + '</b></div>' +
      (d.reason ? '<p class="muted">سبب العكس: ' + esc(d.reason) + '</p>' : '');
    var foot = '<button class="btn ghost" data-close>إغلاق</button><button class="btn" id="dPrint">طباعة</button>' +
      (docEditable(d) ? '<button class="btn" id="dEdit">تعديل</button><button class="btn danger" id="dDel">حذف</button>' : '') +
      (d.reversed ? '' : '<button class="btn danger" id="dRev">عكس المستند</button>');
    openModal(d.no, body, foot, true);
    if ($('#dRev')) $('#dRev').onclick = function () { closeModal(); reverseAsk(id); };
    if ($('#dEdit')) $('#dEdit').onclick = function () { closeModal(); editDoc(id); };
    if ($('#dDel')) $('#dDel').onclick = function () { closeModal(); deleteDoc(id); };
    if ($('#dPrint')) $('#dPrint').onclick = function () { closeModal(); printDoc(d); };
  }

  /* ---------- production ---------- */
  R.production = function () {
    var docs = db.docs.filter(function (d) { return d.kind === 'production'; }).slice().reverse();
    return '<div class="page-head"><div><h1>أوامر التشغيل</h1><p class="muted">أجور بالقطعة على أمر التشغيل، مش مصروف عام</p></div><div class="qa"><button class="btn primary" data-act="newPR">+ أمر تشغيل</button></div></div>' +
      '<div class="card">' + (docs.length ? '<table class="tbl"><thead><tr><th>الرقم</th><th>التاريخ</th><th>الصنف</th><th>الكمية</th><th>أجور العمالة</th><th>تكلفة الوحدة</th><th>الحالة</th><th></th></tr></thead><tbody>' +
        docs.map(function (d) {
          return '<tr><td class="mono">' + esc(d.no) + '</td><td>' + d.date + '</td><td>' + esc(item(d.itemId).name) + '</td><td>' + GM.fmt(d.qty) + '</td>' +
            '<td><b>' + GM.fmt(GM.labourTotal(d)) + '</b></td><td>' + (d.unitCost ? GM.fmt(d.unitCost) : '—') + '</td><td>' + statusLabel(d) + '</td>' +
            '<td class="row-act">' + (d.reversed ? '' : (d.status === 'open' ? '<button class="btn sm" data-finish="' + d.id + '">إنهاء وإدخال للمخزن</button>' : '<button class="btn sm ghost" data-rev="' + d.id + '">عكس</button>')) + '</td></tr>';
        }).join('') + '</tbody></table>' : '<p class="empty">مفيش أوامر تشغيل.</p>') + '</div>';
  };
  function prForm() {
    if (!db.items.length) return toast('أضف صنف أول', true);
    var stages = [{ name: 'تشطيب', worker: '', pieces: 1, rate: 15 }];
    var html = '<label class="fld"><span>الصنف المنتج</span><select id="prItem">' + db.items.map(function (i) { return '<option value="' + i.id + '">' + esc(i.name) + '</option>'; }).join('') + '</select></label>' +
      '<label class="fld"><span>الكمية المنتجة</span><input id="prQty" type="number" min="1" step="1" value="1"></label>' +
      '<div class="lines" id="prStages"></div><button class="btn ghost sm" id="prAdd">+ مرحلة</button>' +
      '<div class="tot">إجمالي العمالة: <b id="prTotal">0</b></div>';
    openModal('أمر تشغيل جديد', html, '<button class="btn ghost" data-close>إلغاء</button><button class="btn primary" id="prSave">حفظ</button>', true);
    function draw() {
      var box = $('#prStages'); box.innerHTML = '';
      stages.forEach(function (s, i) {
        var row = el('div', 'stage');
        row.innerHTML = '<input data-i="' + i + '" class="sn" placeholder="المرحلة" value="' + esc(s.name) + '">' +
          '<input data-i="' + i + '" class="sw" placeholder="العامل" value="' + esc(s.worker) + '">' +
          '<input data-i="' + i + '" class="sp" type="number" min="0" step="1" value="' + s.pieces + '">' +
          '<input data-i="' + i + '" class="sr" type="number" min="0" step="0.01" value="' + s.rate + '">' +
          '<button class="icon-btn" data-del="' + i + '">&#10005;</button>';
        box.appendChild(row);
      });
      box.querySelectorAll('.sn').forEach(function (x) { x.onchange = function () { stages[+x.dataset.i].name = x.value; }; });
      box.querySelectorAll('.sw').forEach(function (x) { x.onchange = function () { stages[+x.dataset.i].worker = x.value; }; });
      box.querySelectorAll('.sp').forEach(function (x) { x.onchange = function () { stages[+x.dataset.i].pieces = Number(x.value) || 0; total(); }; });
      box.querySelectorAll('.sr').forEach(function (x) { x.onchange = function () { stages[+x.dataset.i].rate = Number(x.value) || 0; total(); }; });
      box.querySelectorAll('[data-del]').forEach(function (b) { b.onclick = function () { if (stages.length > 1) { stages.splice(+b.dataset.del, 1); draw(); } }; });
      total();
    }
    function total() { $('#prTotal').textContent = GM.money(stages.reduce(function (s, x) { return s + (x.pieces || 0) * (x.rate || 0); }, 0)); }
    $('#prAdd').onclick = function () { stages.push({ name: '', worker: '', pieces: 1, rate: 0 }); draw(); };
    $('#prSave').onclick = function () {
      var d = { itemId: $('#prItem').value, qty: Number($('#prQty').value) || 0, date: GM.today(), stages: stages.filter(function (s) { return s.pieces > 0; }) };
      if (!d.qty) return toast('الكمية مطلوبة', true);
      var pr = GM.createPR(db, d); save(); closeModal(); toast('أمر تشغيل ' + pr.no); render();
    };
    draw();
  }

  /* ---------- reports ---------- */
  function csv(name, rows) {
    var s = rows.map(function (r) { return r.map(function (c) { return '"' + String(c == null ? '' : c).replace(/"/g, '""') + '"'; }).join(','); }).join('\r\n');
    var blob = new Blob(['\ufeff' + s], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob); var a = el('a'); a.href = url; a.download = name + '-' + GM.today() + '.csv'; a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000); toast('تم التصدير');
  }
  R.reports = function () {
    var invs = db.docs.filter(function (d) { return d.kind === 'invoice' && !d.reversed; });
    var rows = db.items.map(function (i) {
      var p = GM.physical(db, i.id), c = GM.avgCost(db, i.id);
      return { n: i.name, q: p, c: c, v: p * c };
    });
    return '<div class="page-head"><div><h1>التقارير</h1></div></div>' +
      '<div class="card"><div class="card-h"><h3>المخزون والتقييم</h3></div>' +
      (rows.length ? '<table class="tbl"><thead><tr><th>الصنف</th><th>الرصيد</th><th>متوسط التكلفة</th><th>القيمة</th></tr></thead><tbody>' +
        rows.map(function (r) { return '<tr><td>' + esc(r.n) + '</td><td>' + GM.fmt(r.q) + '</td><td>' + GM.fmt(r.c) + '</td><td>' + GM.fmt(r.v) + '</td></tr>'; }).join('') +
        '<tr><td><b>الإجمالي</b></td><td></td><td></td><td><b>' + GM.fmt(GM.stockValue(db)) + '</b></td></tr></tbody></table>' : '<p class="empty">مفيش بيانات.</p>') +
      '<div class="qa" style="padding:12px 16px"><button class="btn sm" data-act="csvStock">تصدير إكسل (CSV)</button></div></div>' +
      '<div class="card"><div class="card-h"><h3>الفواتير</h3></div>' +
      (invs.length ? '<table class="tbl"><thead><tr><th>الفاتورة</th><th>التاريخ</th><th>العميل</th><th>الإجمالي</th></tr></thead><tbody>' +
        invs.map(function (d) { return '<tr><td class="mono">' + esc(d.no) + '</td><td>' + d.date + '</td><td>' + esc(partner(d.partnerId).name) + '</td><td>' + GM.fmt(GM.docTotal(d)) + '</td></tr>'; }).join('') +
        '<tr><td><b>الإجمالي</b></td><td></td><td></td><td><b>' + GM.fmt(invs.reduce(function (s, d) { return s + GM.docTotal(d); }, 0)) + '</b></td></tr></tbody></table>' : '<p class="empty">مفيش فواتير.</p>') +
      '<div class="qa" style="padding:12px 16px"><button class="btn sm" data-act="csvInv">تصدير إكسل (CSV)</button></div></div>' +
      '<div class="card"><div class="card-h"><h3>أرصدة الأطراف</h3></div><div style="padding:14px 16px">' +
      (db.partners.length ? db.partners.map(function (p) {
        var b = GM.partnerBalance(db, p.id);
        return '<div class="kv"><span>' + esc(p.name) + ' (' + (p.kind === 'customer' ? 'عميل' : 'مورد') + ')</span><b class="' + (b < 0 ? 'neg' : '') + '">' + GM.fmt(Math.abs(b)) + ' ' + (b < 0 ? 'علينا' : 'لينا') + '</b></div>';
      }).join('') : '<p class="empty">مفيش أطراف.</p>') + '</div></div>';
  };

  /* ---------- print ---------- */
  function printDoc(d) {
    var rows = (d.lines || []).map(function (l) {
      return '<tr><td>' + esc(item(l.itemId).name) + '</td><td>' + (l.type ? esc(l.type) : '—') + '</td><td>' + GM.fmt(l.qty) + '</td><td>' + (l.pieces ? GM.fmt(l.pieces) : '—') + '</td><td>' + GM.fmt(l.price) + '</td><td>' + GM.fmt(l.qty * l.price) + '</td></tr>';
    }).join('');
    $('#printArea').innerHTML = '<div class="p-head"><div><h2>' + esc(db.meta.company) + '</h2><p>نظام الإدارة</p></div><div class="p-meta"><b>' + (KIND[d.kind] ? KIND[d.kind].label : d.kind) + ' ' + esc(d.no) + '</b><br>التاريخ: ' + d.date + '<br>الطرف: ' + esc(d.partnerId ? partner(d.partnerId).name : '—') + '</div></div>' +
      '<table class="p-tbl"><thead><tr><th>الصنف</th><th>النوع</th><th>الكمية</th><th>القطع</th><th>السعر</th><th>الإجمالي</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<div class="p-tot">الإجمالي: ' + GM.money(GM.docTotal(d)) + '</div>';
    document.body.classList.add('printing');
    setTimeout(function () { window.print(); document.body.classList.remove('printing'); }, 100);
  }

  /* ---------- stock ops ---------- */
  R.stock = function () {
    var trs = db.docs.filter(function (d) { return d.kind === 'transfer'; }).slice().reverse();
    var sts = db.docs.filter(function (d) { return d.kind === 'stocktake'; }).slice().reverse();
    var dms = db.docs.filter(function (d) { return d.kind === 'damage'; }).slice().reverse();
    function row(d, cols) { return '<tr><td class="mono">' + esc(d.no) + '</td><td>' + d.date + '</td>' + cols + '<td class="row-act">' + (d.reversed ? '<span class="pill rev">معكوس</span>' : '<button class="btn sm ghost" data-rev="' + d.id + '">عكس</button>') + '</td></tr>'; }
    return '<div class="page-head"><div><h1>عمليات المخزون</h1></div></div>' +
      '<div class="card"><div class="card-h"><h3>تحويل بين المخازن</h3></div><div class="qa" style="padding:12px 16px"><button class="btn primary sm" data-act="newTransfer">+ تحويل</button></div>' +
      (trs.length ? '<table class="tbl"><thead><tr><th>الرقم</th><th>التاريخ</th><th>من</th><th>إلى</th><th></th></tr></thead><tbody>' +
        trs.map(function (d) { return row(d, '<td>' + esc(whName(d.fromWh)) + '</td><td>' + esc(whName(d.toWh)) + '</td>'); }).join('') + '</tbody></table>' : '<p class="empty">مفيش تحويلات.</p>') + '</div>' +
      '<div class="card"><div class="card-h"><h3>الجرد المستقل</h3></div><div class="qa" style="padding:12px 16px"><button class="btn primary sm" data-act="newStocktake">+ جرد</button></div>' +
      (sts.length ? '<table class="tbl"><thead><tr><th>الرقم</th><th>التاريخ</th><th>المخزن</th><th>فروق</th><th></th></tr></thead><tbody>' +
        sts.map(function (d) { return row(d, '<td>' + esc(whName(d.whId)) + '</td><td>' + d.lines.filter(function (l) { return l.diff !== 0; }).length + '</td>'); }).join('') + '</tbody></table>' : '<p class="empty">مفيش جرد.</p>') + '</div>' +
      '<div class="card"><div class="card-h"><h3>التالف والمرفوض</h3></div><div class="qa" style="padding:12px 16px"><button class="btn primary sm" data-act="newDamage">+ تالف</button></div>' +
      (dms.length ? '<table class="tbl"><thead><tr><th>الرقم</th><th>التاريخ</th><th>المخزن</th><th>السبب</th><th></th></tr></thead><tbody>' +
        dms.map(function (d) { return row(d, '<td>' + esc(whName(d.whId)) + '</td><td>' + esc(d.reason || '—') + '</td>'); }).join('') + '</tbody></table>' : '<p class="empty">مفيش تالف.</p>') + '</div>';
  };
  function whName(id) { var w = db.whs.find(function (x) { return x.id === id; }); return w ? w.name : '—'; }
  function transferForm() {
    if (db.whs.length < 2) return toast('لازم مخزنين على الأقل', true);
    if (!db.items.length) return toast('أضف صنف أول', true);
    var html = '<label class="fld"><span>من مخزن</span><select id="tfFrom">' + db.whs.map(function (w) { return '<option value="' + w.id + '">' + esc(w.name) + '</option>'; }).join('') + '</select></label>' +
      '<label class="fld"><span>إلى مخزن</span><select id="tfTo">' + db.whs.map(function (w, i) { return '<option value="' + w.id + '"' + (i === 1 ? ' selected' : '') + '>' + esc(w.name) + '</option>'; }).join('') + '</select></label>' +
      '<label class="fld"><span>الصنف</span><select id="tfItem">' + db.items.map(function (i) { return '<option value="' + i.id + '">' + esc(i.name) + ' — متاح ' + GM.fmt(GM.physical(db, i.id)) + '</option>'; }).join('') + '</select></label>' +
      '<label class="fld"><span>الكمية</span><input id="tfQty" type="number" min="0" step="0.01" value="1"></label>';
    openModal('تحويل مخزون', html, '<button class="btn ghost" data-close>إلغاء</button><button class="btn primary" id="tfOk">تحويل</button>');
    $('#tfOk').onclick = function () {
      var r = act(function () { return GM.createTransfer(db, { fromWh: $('#tfFrom').value, toWh: $('#tfTo').value, lines: [{ itemId: $('#tfItem').value, qty: Number($('#tfQty').value) || 0 }] }); });
      if (r) { closeModal(); toast('تم التحويل'); }
    };
  }
  function stocktakeForm() {
    if (!db.items.length) return toast('أضف صنف أول', true);
    var rows = db.items.map(function (i) {
      return '<tr><td>' + esc(i.name) + '</td><td>' + GM.fmt(GM.physical(db, i.id)) + '</td><td><input class="stk" data-id="' + i.id + '" type="number" step="0.01" value="' + GM.physical(db, i.id) + '"></td></tr>';
    }).join('');
    openModal('جرد', '<table class="tbl"><thead><tr><th>الصنف</th><th>الرصيد الحالي</th><th>العد الفعلي</th></tr></thead><tbody>' + rows + '</tbody></table>',
      '<button class="btn ghost" data-close>إلغاء</button><button class="btn primary" id="stOk">ترحيل الفروق</button>', true);
    $('#stOk').onclick = function () {
      var lines = []; document.querySelectorAll('.stk').forEach(function (i) { lines.push({ itemId: i.dataset.id, counted: Number(i.value) || 0 }); });
      var r = act(function () { return GM.createStocktake(db, { whId: 'w1', lines: lines }); });
      if (r) { closeModal(); toast('تم الجرد وترحيل الفروق'); }
    };
  }
  function damageForm() {
    if (!db.items.length) return toast('أضف صنف أول', true);
    var html = '<label class="fld"><span>الصنف</span><select id="dmItem">' + db.items.map(function (i) { return '<option value="' + i.id + '">' + esc(i.name) + '</option>'; }).join('') + '</select></label>' +
      '<label class="fld"><span>الكمية التالفة</span><input id="dmQty" type="number" min="0" step="0.01" value="1"></label>' +
      '<label class="fld"><span>السبب</span><input id="dmReason" type="text"></label>';
    openModal('تالف / مرفوض', html, '<button class="btn ghost" data-close>إلغاء</button><button class="btn primary" id="dmOk">تسجيل</button>');
    $('#dmOk').onclick = function () {
      var r = act(function () { return GM.createDamage(db, { whId: 'w1', reason: $('#dmReason').value, lines: [{ itemId: $('#dmItem').value, qty: Number($('#dmQty').value) || 0 }] }); });
      if (r) { closeModal(); toast('اتسجل التالف'); }
    };
  }
  R.quotations = function () {
    var qs = db.docs.filter(function (d) { return d.kind === 'quotation'; }).slice().reverse();
    return '<div class="page-head"><div><h1>عروض الأسعار</h1></div><div class="qa"><button class="btn primary" data-act="newQuote">+ عرض سعر</button></div></div>' +
      '<div class="card">' + (qs.length ? '<table class="tbl"><thead><tr><th>الرقم</th><th>التاريخ</th><th>العميل</th><th>الإجمالي</th><th>الحالة</th><th></th></tr></thead><tbody>' +
        qs.map(function (d) {
          return '<tr><td class="mono">' + esc(d.no) + '</td><td>' + d.date + '</td><td>' + esc(partner(d.partnerId).name) + '</td><td>' + GM.fmt(GM.docTotal(d)) + '</td>' +
            '<td>' + (d.convertedTo ? '<span class="pill ok">أمر بيع ' + esc(d.convertedTo) + '</span>' : '<span class="pill warn">مفتوح</span>') + '</td>' +
            '<td class="row-act">' + (d.convertedTo ? '' : '<button class="btn sm" data-conv="' + d.id + '">تحويل لأمر بيع</button>') + '</td></tr>';
        }).join('') + '</tbody></table>' : '<p class="empty">مفيش عروض أسعار.</p>') + '</div>';
  };
  R.returns = function () {
    var rs = db.docs.filter(function (d) { return d.kind === 'ret'; }).slice().reverse();
    return '<div class="page-head"><div><h1>المرتجعات</h1></div><div class="qa"><button class="btn primary" data-act="newReturn">+ مرتجع</button></div></div>' +
      '<div class="card">' + (rs.length ? '<table class="tbl"><thead><tr><th>الرقم</th><th>التاريخ</th><th>النوع</th><th>الطرف</th><th>الإجمالي</th><th></th></tr></thead><tbody>' +
        rs.map(function (d) {
          return '<tr><td class="mono">' + esc(d.no) + '</td><td>' + d.date + '</td><td>' + (d.dir === 'in' ? 'مرتجع عميل' : 'مرتجع لمورد') + '</td><td>' + esc(partner(d.partnerId).name) + '</td><td>' + GM.fmt(GM.docTotal(d)) + '</td>' +
            '<td class="row-act">' + (d.reversed ? '<span class="pill rev">معكوس</span>' : '<button class="btn sm ghost" data-rev="' + d.id + '">عكس</button>') + '</td></tr>';
        }).join('') + '</tbody></table>' : '<p class="empty">مفيش مرتجعات.</p>') + '</div>';
  };

  /* ---------- users & session ---------- */
  var SESSION = null;
  var ROUTE_ROLES = {
    '#/': ['admin', 'accountant', 'store', 'sales', 'viewer'],
    '#/items': ['admin', 'store', 'sales', 'accountant'],
    '#/stock': ['admin', 'store'],
    '#/purchases': ['admin', 'store'],
    '#/production': ['admin', 'store'],
    '#/sales': ['admin', 'sales'],
    '#/quotations': ['admin', 'sales'],
    '#/returns': ['admin', 'sales'],
    '#/invoices': ['admin', 'sales', 'accountant'],
    '#/finance': ['admin', 'accountant'],
    '#/reports': ['admin', 'accountant', 'viewer'],
    '#/partners': ['admin', 'sales', 'store'],
    '#/docs': ['admin', 'accountant', 'store', 'sales', 'viewer'],
    '#/settings': ['admin'],
    '#/audit': ['admin', 'accountant'],
    '#/users': ['admin']
  };
  function role() { return SESSION ? SESSION.role : 'admin'; }
  function allowed(h) { var r = ROUTE_ROLES[h]; if (!r) return true; return r.indexOf(role()) >= 0; }
  function readOnly() { return role() === 'viewer'; }
  function loginScreen() {
    var html = '<div class="login"><div class="login-card"><div class="brand" style="border:0;padding-bottom:8px"><div class="logo">GM</div><div><b>غنيم ميتل</b><span>نظام الإدارة</span></div></div>' +
      '<label class="fld"><span>المستخدم</span><select id="lgUser">' + db.users.map(function (u) { return '<option value="' + u.id + '">' + esc(u.name) + ' — ' + esc(db.roles[u.role] || u.role) + '</option>'; }).join('') + '</select></label>' +
      '<label class="fld"><span>الرقم السري</span><input id="lgPin" type="password" inputmode="numeric"></label>' +
      '<button class="btn primary" id="lgOk" style="width:100%">دخول</button><p class="muted" id="lgErr" style="color:#c0392b;margin-top:10px"></p></div></div>';
    document.body.insertAdjacentHTML('beforeend', html);
    $('#lgOk').onclick = function () {
      var u = db.users.find(function (x) { return x.id === $('#lgUser').value; });
      if (!u || String(u.pin) !== String($('#lgPin').value)) { $('#lgErr').textContent = 'الرقم السري غلط'; return; }
      SESSION = { id: u.id, name: u.name, role: u.role };
      document.querySelector('.login').remove();
      render();
    };
    $('#lgPin').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('#lgOk').click(); });
  }
  R.users = function () {
    return '<div class="page-head"><div><h1>المستخدمون</h1><p class="muted">' + db.users.length + ' مستخدم</p></div><div class="qa"><button class="btn primary" data-act="newUser">+ مستخدم</button></div></div>' +
      '<div class="card">' + (db.users.length ? '<table class="tbl"><thead><tr><th>الاسم</th><th>الصلاحية</th><th></th></tr></thead><tbody>' +
        db.users.map(function (u) {
          return '<tr><td><b>' + esc(u.name) + '</b></td><td>' + esc(db.roles[u.role] || u.role) + '</td><td class="row-act"><button class="btn sm ghost" data-del-user="' + u.id + '">حذف</button></td></tr>';
        }).join('') + '</tbody></table>' : '<p class="empty">مفيش مستخدمين — النظام مفتوح من غير دخول.</p>') + '</div>';
  };
  function userForm() {
    var opts = Object.keys(db.roles).map(function (k) { return { value: k, label: db.roles[k] }; });
    formModal('مستخدم جديد', [
      { name: 'name', label: 'الاسم' },
      { name: 'role', label: 'الصلاحية', type: 'select', options: opts },
      { name: 'pin', label: 'الرقم السري', type: 'password' }
    ], 'حفظ', function (d) {
      if (!d.name.trim()) return toast('الاسم مطلوب', true);
      db.users.push({ id: GM.uid('u'), name: d.name.trim(), role: d.role, pin: d.pin || '0000' });
      GM.log(db, 'إضافة مستخدم', d.name); save(); render(); toast('تمت الإضافة');
    });
  }

  /* ---------- router ---------- */
  function route() {
    var h = location.hash || '#/';
    var map = { '#/': R.dashboard, '#/items': R.items, '#/partners': R.partners, '#/purchases': R.purchases, '#/sales': R.sales, '#/invoices': R.invoices, '#/finance': R.finance, '#/docs': R.docs, '#/settings': R.settings, '#/audit': R.audit, '#/production': R.production, '#/reports': R.reports, '#/stock': R.stock, '#/quotations': R.quotations, '#/returns': R.returns, '#/users': R.users };
    return map[h] || R.dashboard;
  }
  function go(h) { if (location.hash === h) render(); else location.hash = h; }

  var NAV = [
    { g: 'الرئيسية', items: [{ h: '#/', t: 'لوحة التحكم' }] },
    { g: 'العمليات', items: [{ h: '#/sales', t: 'أوامر البيع' }, { h: '#/purchases', t: 'أوامر الشراء' }, { h: '#/invoices', t: 'الفواتير' }, { h: '#/docs', t: 'كل المستندات' }] },
    { g: 'المخزون', items: [{ h: '#/items', t: 'الأصناف' }, { h: '#/stock', t: 'عمليات المخزون' }] },
    { g: 'التشغيل', items: [{ h: '#/production', t: 'أوامر التشغيل' }] },
    { g: 'العروض', items: [{ h: '#/quotations', t: 'عروض الأسعار' }, { h: '#/returns', t: 'المرتجعات' }] },
    { g: 'التقارير', items: [{ h: '#/reports', t: 'التقارير' }] },
    { g: 'الأطراف', items: [{ h: '#/partners', t: 'العملاء والموردين' }] },
    { g: 'المالية', items: [{ h: '#/finance', t: 'الخزنة والبنوك' }] },
    { g: 'النظام', items: [{ h: '#/settings', t: 'الإعدادات' }, { h: '#/users', t: 'المستخدمون' }, { h: '#/audit', t: 'السجل' }] }
  ];
  function drawNav() {
    var cur = location.hash || '#/';
    var sb = $('#navSide');
    sb.innerHTML = NAV.map(function (grp) {
      var items = grp.items.filter(function (i) { return allowed(i.h); });
      if (!items.length) return '';
      return '<div class="ng"><span>' + grp.g + '</span>' + items.map(function (i) {
        return '<a href="' + i.h + '" class="' + (cur === i.h ? 'on' : '') + '">' + i.t + '</a>';
      }).join('') + '</div>';
    }).join('');
    var bb = $('#navBottom');
    bb.innerHTML = [['#/', 'الرئيسية'], ['#/sales', 'بيع'], ['#/purchases', 'شراء'], ['#/items', 'مخزون'], ['#/settings', 'إعدادات']].map(function (i) {
      return '<a href="' + i[0] + '" class="' + (cur === i[0] ? 'on' : '') + '">' + i[1] + '</a>';
    }).join('');
  }
  function handleNew() {
    if (location.hash === '#/sales/new') { location.hash = '#/sales'; docBuilder('sale', 'customer'); return true; }
    if (location.hash === '#/purchases/new') { location.hash = '#/purchases'; docBuilder('purchase', 'supplier'); return true; }
    return false;
  }
  function render() {
    drawNav();
    if (handleNew()) return;
    var v = route();
    $('#view').innerHTML = v();
    var h = location.hash;
    var titles = { '#/': 'لوحة التحكم', '#/items': 'الأصناف', '#/partners': 'العملاء والموردين', '#/purchases': 'أوامر الشراء', '#/sales': 'أوامر البيع', '#/invoices': 'الفواتير', '#/finance': 'الخزنة والبنوك', '#/docs': 'المستندات', '#/settings': 'الإعدادات', '#/audit': 'السجل', '#/production': 'أوامر التشغيل', '#/reports': 'التقارير', '#/stock': 'عمليات المخزون', '#/quotations': 'عروض الأسعار', '#/returns': 'المرتجعات', '#/users': 'المستخدمون' };
    $('#topTitle').textContent = titles[h] || 'لوحة التحكم';
  }

  /* ---------- events ---------- */
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-go],[data-act],[data-recv],[data-dlv],[data-inv],[data-rev],[data-view],[data-collect],[data-edit-item],[data-finish],[data-print],[data-conv],[data-edit-doc],[data-del-doc]');
    if (!t) return;
    if (t.dataset.go) { go(t.dataset.go); return; }
    if (readOnly() && (t.dataset.act || t.dataset.recv || t.dataset.dlv || t.dataset.inv || t.dataset.rev || t.dataset.finish || t.dataset.collect || t.dataset.editItem || t.dataset.conv || t.dataset.delUser || t.dataset.editDoc || t.dataset.delDoc)) { toast('صلاحية قراءة فقط', true); return; }
    if (t.dataset.view) { viewDoc(t.dataset.view); return; }
    if (t.dataset.editDoc) { editDoc(t.dataset.editDoc); return; }
    if (t.dataset.delDoc) { deleteDoc(t.dataset.delDoc); return; }
    if (t.dataset.recv) { receiveDoc(t.dataset.recv); return; }
    if (t.dataset.dlv) { deliverDoc(t.dataset.dlv); return; }
    if (t.dataset.inv) { invoiceDoc(t.dataset.inv); return; }
    if (t.dataset.rev) { reverseAsk(t.dataset.rev); return; }
    if (t.dataset.editItem) { editItem(t.dataset.editItem); return; }
    if (t.dataset.conv) { var r2 = act(function () { return GM.quoteToSale(db, t.dataset.conv); }); if (r2 && r2.ok) toast('أمر بيع ' + r2.ok.no); return; }
    if (t.dataset.print) { var pd = db.docs.find(function (x) { return x.id === t.dataset.print; }); printDoc(pd); return; }
    if (t.dataset.finish) {
      var pr = db.docs.find(function (x) { return x.id === t.dataset.finish; });
      confirmBox('إنهاء ' + pr.no, 'هيتضاف ' + GM.fmt(pr.qty) + ' للمخزن بتكلفة العمالة (' + GM.money(GM.labourTotal(pr)) + ').', 'إنهاء', function () {
        var r = act(function () { return GM.finishPR(db, pr.id); }); if (r) toast('اتقفل ودخل المخزن');
      });
      return;
    }
    if (t.dataset.collect) {
      var d = db.docs.find(function (x) { return x.id === t.dataset.collect; });
      collectForm(d.partnerId, GM.docTotal(d));
      return;
    }
    var a = t.dataset.act;
    if (a === 'newItem') editItem(null);
    if (a === 'newPR') prForm();
    if (a === 'newUser') userForm();
    if (a === 'newTransfer') transferForm();
    if (a === 'newStocktake') stocktakeForm();
    if (a === 'newDamage') damageForm();
    if (a === 'newQuote') docBuilder('quotation', 'customer');
    if (a === 'newReturn') docBuilder('ret', 'customer', 'in');
    if (a === 'csvStock') csv('stock', [['الصنف','الرصيد','متوسط التكلفة','القيمة']].concat(db.items.map(function (i) { var q = GM.physical(db, i.id), c = GM.avgCost(db, i.id); return [i.name, q, c.toFixed(2), (q*c).toFixed(2)]; })));
    if (a === 'csvInv') csv('invoices', [['الفاتورة','التاريخ','العميل','الإجمالي']].concat(db.docs.filter(function (d) { return d.kind === 'invoice' && !d.reversed; }).map(function (d) { return [d.no, d.date, partner(d.partnerId).name, GM.docTotal(d).toFixed(2)]; })));
    if (a === 'newPartner') formModal('طرف جديد', [
      { name: 'name', label: 'الاسم' },
      { name: 'kind', label: 'النوع', type: 'select', options: [{ value: 'customer', label: 'عميل' }, { value: 'supplier', label: 'مورد' }] },
      { name: 'phone', label: 'الهاتف' }
    ], 'حفظ', function (d) {
      if (!d.name.trim()) return toast('الاسم مطلوب', true);
      db.partners.push({ id: GM.uid('p'), kind: d.kind, name: d.name.trim(), phone: d.phone.trim() });
      GM.log(db, 'إضافة طرف', d.name); save(); render(); toast('تمت الإضافة');
    });
    if (a === 'receipt') collectForm(null);
    if (a === 'payment') payForm(null);
    if (a === 'expense') expenseForm();
    if (a === 'newAcc') formModal('حساب جديد', [{ name: 'name', label: 'الاسم' }, { name: 'kind', label: 'النوع', type: 'select', options: [{ value: 'cash', label: 'خزنة' }, { value: 'bank', label: 'بنك' }] }, { name: 'opening', label: 'رصيد افتتاحي', type: 'number', value: 0 }], 'حفظ', function (d) {
      db.accounts.push({ id: GM.uid('a'), name: d.name.trim() || 'حساب', kind: d.kind, opening: Number(d.opening) || 0 });
      GM.log(db, 'إضافة حساب', d.name); save(); render(); toast('تمت الإضافة');
    });
    if (t.dataset.delUser) {
      var du = db.users.find(function (x) { return x.id === t.dataset.delUser; });
      confirmBox('حذف مستخدم', 'حذف ' + (du ? du.name : '') + '؟', 'حذف', function () { db.users = db.users.filter(function (x) { return x.id !== t.dataset.delUser; }); save(); render(); }, true);
      return;
    }
    if (a === 'backup') {
      var blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var link = el('a'); link.href = url; link.download = 'ghoneim-metal-backup-' + GM.today() + '.json'; link.click();
      setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
      toast('تم تنزيل النسخة');
    }
    if (a === 'demo') {
      if (db.items.length || db.docs.length) return toast('البيانات مش فاضية. امسح الأول.', true);
      seedDemo(); save(); render(); toast('تم تحميل بيانات تجريبية');
    }
    if (a === 'wipe') confirmBox('مسح كل البيانات', 'هيتم مسح كل الأصناف والمستندات والحركات من هذا الجهاز. اعمل نسخة احتياطية الأول.', 'مسح', function () {
      db = GM.emptyDB(); save(); render(); toast('تم المسح');
    }, true);
  });
  document.addEventListener('change', function (e) {
    if (e.target.id === 'restoreFile' && e.target.files[0]) {
      var f = e.target.files[0], rd = new FileReader();
      rd.onload = function () {
        try { var d = JSON.parse(rd.result); if (!d || d.v !== 1) throw new Error('ملف غير صالح'); db = d; save(); render(); toast('تم الاسترجاع'); }
        catch (err) { toast('ملف غير صالح: ' + err.message, true); }
      };
      rd.readAsText(f);
    }
  });
  document.addEventListener('click', function (e) {
    if (e.target.id === 'saveStart') { db.meta.startDate = $('#startDate').value || GM.today(); save(); toast('تم الحفظ'); render(); }
  });

  document.addEventListener('click', async function (e) {
    var id = e.target.id;
    if (id === 'clSaveCfg') { CLOUD.setCfg($('#clUrl').value, $('#clKey').value); toast('تم حفظ إعدادات القاعدة'); render(); return; }
    if (id === 'clLogin') {
      var em = $('#clEmail') ? $('#clEmail').value : '', pw = $('#clPass') ? $('#clPass').value : '';
      if (!em || !pw) { toast('اكتب الإيميل والباسورد', true); return; }
      try { await CLOUD.login(em, pw); toast('تم الدخول'); CLOUD.sync(true); }
      catch (err) { toast('الدخول فشل: ' + err.message, true); }
      return;
    }
    if (id === 'clSync') { CLOUD.sync(true); return; }
    if (id === 'clOut') { CLOUD.setSes(null); toast('تم الخروج من القاعدة'); render(); return; }
  });

  function editItem(id) {
    var it = id ? db.items.find(function (i) { return i.id === id; }) : { code: '', name: '', unit: 'قطعة', price: 0, min: 0 };
    formModal(id ? 'تعديل صنف' : 'صنف جديد', [
      { name: 'code', label: 'الكود', value: it.code },
      { name: 'name', label: 'الاسم', value: it.name },
      { name: 'unit', label: 'الوحدة', value: it.unit },
      { name: 'price', label: 'سعر البيع', type: 'number', step: '0.01', value: it.price },
      { name: 'min', label: 'حد التنبيه', type: 'number', step: '0.01', value: it.min }
    ], 'حفظ', function (d) {
      if (!d.name.trim()) return toast('الاسم مطلوب', true);
      if (id) { Object.assign(it, { code: d.code, name: d.name, unit: d.unit, price: Number(d.price) || 0, min: Number(d.min) || 0 }); GM.log(db, 'تعديل صنف', d.name); }
      else { db.items.push({ id: GM.uid('i'), code: d.code, name: d.name.trim(), unit: d.unit, price: Number(d.price) || 0, min: Number(d.min) || 0, cost: 0 }); GM.log(db, 'إضافة صنف', d.name); }
      save(); render(); toast('تم الحفظ');
    });
  }
  function collectForm(partnerId, suggested) {
    if (!db.partners.some(function (p) { return p.kind === 'customer'; })) return toast('أضف عميل أول', true);
    formModal('تحصيل من عميل', [
      { name: 'partnerId', label: 'العميل', type: 'select', options: custOptions(), value: partnerId || custOptions()[0].value },
      { name: 'amount', label: 'المبلغ', type: 'number', step: '0.01', value: suggested || '' },
      { name: 'accountId', label: 'يُودع في', type: 'select', options: accOptions() },
      { name: 'date', label: 'التاريخ', type: 'date', value: GM.today() },
      { name: 'ref', label: 'مرجع / ملاحظة' }
    ], 'تسجيل', function (d) {
      if (!(Number(d.amount) > 0)) return toast('المبلغ لازم أكبر من صفر', true);
      act(function () { return GM.addReceipt(db, d); }); toast('تم تسجيل التحصيل');
    });
  }
  function payForm() {
    if (!db.partners.some(function (p) { return p.kind === 'supplier'; })) return toast('أضف مورد أول', true);
    formModal('دفعة لمورد', [
      { name: 'partnerId', label: 'المورد', type: 'select', options: suppOptions() },
      { name: 'amount', label: 'المبلغ', type: 'number', step: '0.01' },
      { name: 'accountId', label: 'يُخصم من', type: 'select', options: accOptions() },
      { name: 'date', label: 'التاريخ', type: 'date', value: GM.today() },
      { name: 'ref', label: 'مرجع / ملاحظة' }
    ], 'تسجيل', function (d) {
      if (!(Number(d.amount) > 0)) return toast('المبلغ لازم أكبر من صفر', true);
      act(function () { return GM.addPayment(db, d); }); toast('تم تسجيل الدفعة');
    });
  }
  function expenseForm() {
    formModal('مصروف', [
      { name: 'note', label: 'البيان' },
      { name: 'amount', label: 'المبلغ', type: 'number', step: '0.01' },
      { name: 'accountId', label: 'يُخصم من', type: 'select', options: accOptions() },
      { name: 'date', label: 'التاريخ', type: 'date', value: GM.today() }
    ], 'تسجيل', function (d) {
      if (!(Number(d.amount) > 0)) return toast('المبلغ لازم أكبر من صفر', true);
      act(function () { return GM.addExpense(db, d); }); toast('تم تسجيل المصروف');
    });
  }

  function seedDemo() {
    db = GM.emptyDB();
    db.items.push({ id: 'i1', code: 'SB-200', name: 'جانبي 200', unit: 'قطعة', price: 300, min: 20, cost: 0 });
    db.items.push({ id: 'i2', code: 'MD-150', name: 'وسط 150', unit: 'قطعة', price: 250, min: 20, cost: 0 });
    db.partners.push({ id: 'p1', kind: 'supplier', name: 'مورد تجريبي', phone: '' });
    db.partners.push({ id: 'p2', kind: 'customer', name: 'عميل تجريبي', phone: '' });
    var po = GM.createPO(db, { partnerId: 'p1', lines: [{ itemId: 'i1', qty: 200, price: 100 }, { itemId: 'i2', qty: 150, price: 90 }] });
    GM.receivePO(db, po.id);
    var so = GM.createSO(db, { partnerId: 'p2', lines: [{ itemId: 'i1', qty: 50, price: 300 }] });
    GM.deliverSO(db, so.id); GM.invoiceSO(db, so.id);
    GM.addReceipt(db, { partnerId: 'p2', amount: 15000, accountId: 'a1', ref: 'تجريبي' });
    var pr = GM.createPR(db, { itemId: 'i1', qty: 10, stages: [{ name: 'تشطيب', worker: 'ورشة التشطيب', pieces: 500, rate: 15 }] });
    GM.finishPR(db, pr.id);
  }

  /* ---------- boot ---------- */
  window.addEventListener('hashchange', function () { document.body.classList.remove('nav-open'); render(); });
  $('#menuBtn').onclick = function () { document.body.classList.toggle('nav-open'); };
  $('#navBack').onclick = function () { document.body.classList.remove('nav-open'); };
  $('#navSide').addEventListener('click', function (e) { if (e.target.closest('a')) document.body.classList.remove('nav-open'); });
  if (db.users.length && !SESSION) loginScreen();
  if (location.search.indexOf('demo') >= 0 && !db.items.length && !db.docs.length) { seedDemo(); save(); }
  render();
  CLOUD.boot();
  if (location.search.indexOf('printdemo') >= 0) { seedDemo(); save(); render(); var pd0 = db.docs.filter(function (x) { return x.kind === 'invoice'; })[0]; if (pd0) printDoc(pd0); }
  window.GM_APP = { printDoc: printDoc, get db() { return db; }, get session() { return SESSION; }, login: function (n, p) { var u = db.users.find(function (x) { return x.name === n; }); if (u && String(u.pin) === String(p)) { SESSION = { id: u.id, name: u.name, role: u.role }; return true; } return false; } };
})();
