/* GHONEIM METAL — UI layer */
var GM_XLSX = (function () {
  var CRC = (function () {
    var t = new Array(256), c, n, k;
    for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c >>> 0; }
    return t;
  })();
  function crc32(u8) { var c = 0xFFFFFFFF; for (var i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function enc(str) { return new TextEncoder().encode(str); }
  function xesc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]; }); }
  function zip(files) {
    var parts = [], central = [], offset = 0;
    files.forEach(function (f) {
      var name = enc(f.name), data = f.data, crc = crc32(data);
      var lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);
      lh.setUint16(8, 0, true); lh.setUint16(10, 0, true); lh.setUint16(12, 0x21, true);
      lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true);
      lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), name, data);
      var ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
      ch.setUint16(10, 0, true); ch.setUint16(12, 0, true); ch.setUint16(14, 0x21, true);
      ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true);
      ch.setUint16(28, name.length, true); ch.setUint16(30, 0, true); ch.setUint16(32, 0, true);
      ch.setUint16(34, 0, true); ch.setUint16(36, 0, true); ch.setUint32(38, 0, true); ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), name);
      offset += 30 + name.length + data.length;
    });
    var cdStart = offset, cdSize = 0;
    central.forEach(function (p) { cdSize += p.length; });
    var eo = new DataView(new ArrayBuffer(22));
    eo.setUint32(0, 0x06054b50, true); eo.setUint16(8, files.length, true); eo.setUint16(10, files.length, true);
    eo.setUint32(12, cdSize, true); eo.setUint32(16, cdStart, true); eo.setUint16(20, 0, true);
    var buf = new Uint8Array(cdStart + cdSize + 22), pos = 0;
    parts.concat(central, [new Uint8Array(eo.buffer)]).forEach(function (p) { buf.set(p, pos); pos += p.length; });
    return buf;
  }
  function colName(n) { var s = ''; n = n + 1; while (n > 0) { var r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; }
  function serial(dateStr) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr || '')); if (!m) return null;
    return Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 86400000);
  }
  /* cell: string | number | {v,t:'s'|'n'|'d'|'h'|'hn'|'hl'|'ttl'|'tb'|'nb',b} */
  function cellXML(c, ref) {
    var s = 0, body = '', tattr = '';
    if (typeof c === 'number' && isFinite(c)) { s = 2; body = '<v>' + c + '</v>'; }
    else if (typeof c === 'object' && c !== null) {
      if (c.t === 'd') { var sn = serial(c.v); if (sn != null) { s = 3; body = '<v>' + sn + '</v>'; } else { s = 7; body = '<is><t>' + xesc(c.v) + '</t></is>'; tattr = ' t="inlineStr"'; } }
      else if (c.t === 'n') { s = 2; body = '<v>' + (Number(c.v) || 0) + '</v>'; }
      else if (c.t === 'nb') { s = 4; body = '<v>' + (Number(c.v) || 0) + '</v>'; }
      else if (c.t === 'h') { s = 1; body = '<is><t>' + xesc(c.v) + '</t></is>'; tattr = ' t="inlineStr"'; }
      else if (c.t === 'hn') { s = 6; body = '<is><t>' + xesc(c.v) + '</t></is>'; tattr = ' t="inlineStr"'; }
      else if (c.t === 'hl') { s = 8; body = '<is><t>' + xesc(c.v) + '</t></is>'; tattr = ' t="inlineStr"'; }
      else if (c.t === 'ttl') { s = 5; body = '<is><t>' + xesc(c.v) + '</t></is>'; tattr = ' t="inlineStr"'; }
      else if (c.t === 'tb') { s = 9; body = '<is><t>' + xesc(c.v) + '</t></is>'; tattr = ' t="inlineStr"'; }
      else { s = 7; body = '<is><t>' + xesc(c.v) + '</t></is>'; tattr = ' t="inlineStr"'; }
    } else { s = 7; body = '<is><t>' + xesc(c) + '</t></is>'; tattr = ' t="inlineStr"'; }
    return '<c r="' + ref + '" s="' + s + '"' + tattr + '>' + body + '</c>';
  }
  function sheetXML(sh) {
    var rows = sh.rows || [], out = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
      '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>'];
    var fr = Number(sh.freeze) || 0;
    out.push('<sheetViews><sheetView rightToLeft="1" workbookViewId="0" tabSelected="0">');
    if (fr > 0) out.push('<pane ySplit="' + fr + '" topLeftCell="A' + (fr + 1) + '" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A' + (fr + 1) + '" sqref="A' + (fr + 1) + '"/>');
    out.push('</sheetView></sheetViews><sheetFormatPr defaultRowHeight="16"/>');
    if (sh.widths && sh.widths.length) {
      out.push('<cols>');
      sh.widths.forEach(function (w, i) { out.push('<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'); });
      out.push('</cols>');
    }
    out.push('<sheetData>');
    rows.forEach(function (row, ri) {
      if (!row) row = [];
      var cells = [], ht = null;
      for (var ci = 0; ci < row.length; ci++) {
        var c = row[ci];
        if (c === null || c === undefined || c === '') continue;
        cells.push(cellXML(c, colName(ci) + (ri + 1)));
        if (typeof c === 'object' && c && c.t === 'ttl') ht = 26;
      }
      out.push('<row r="' + (ri + 1) + '"' + (ht ? ' ht="' + ht + '" customHeight="1"' : '') + '>' + cells.join('') + '</row>');
    });
    out.push('</sheetData>');
    if (sh.filter) out.push('<autoFilter ref="' + sh.filter + '"/>');
    out.push('<printOptions horizontalCentered="0"/><pageMargins left="0.35" right="0.35" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>',
      '<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>');
    return out.join('');
  }
  function build(sheets) {
    var files = [];
    var ct = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
      '<Default Extension="xml" ContentType="application/xml"/>',
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'];
    sheets.forEach(function (s, i) {
      ct.push('<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>');
    });
    ct.push('</Types>');
    files.push({ name: '[Content_Types].xml', data: enc(ct.join('')) });
    files.push({ name: '_rels/.rels', data: enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>') });
    var wb = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><workbookPr/><bookViews><workbookView/></bookViews><sheets>'];
    var rels = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'];
    sheets.forEach(function (s, i) {
      wb.push('<sheet name="' + xesc(s.name.slice(0, 31)) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>');
      rels.push('<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>');
      files.push({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', data: enc(sheetXML(s)) });
    });
    wb.push('</sheets></workbook>');
    rels.push('<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
    files.push({ name: 'xl/workbook.xml', data: enc(wb.join('')) });
    files.push({ name: 'xl/_rels/workbook.xml.rels', data: enc(rels.join('')) });
    var B = '<border><left style="thin"><color rgb="FFDDE3EA"/></left><right style="thin"><color rgb="FFDDE3EA"/></right><top style="thin"><color rgb="FFDDE3EA"/></top><bottom style="thin"><color rgb="FFDDE3EA"/></bottom><diagonal/></border>';
    var styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd"/></numFmts>' +
      '<fonts count="4">' +
      '<font><sz val="11"/><color rgb="FF1F2933"/><name val="Tajawal"/></font>' +
      '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Tajawal"/></font>' +
      '<font><b/><sz val="14"/><color rgb="FF142943"/><name val="Tajawal"/></font>' +
      '<font><b/><sz val="11"/><color rgb="FF142943"/><name val="Tajawal"/></font>' +
      '</fonts>' +
      '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FF142943"/><bgColor indexed="64"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFEDF2F7"/><bgColor indexed="64"/></patternFill></fill></fills>' +
      '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>' + B + '</borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="10">' +
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +                                     /* 0 plain */
      '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' + /* 1 header */
      '<xf numFmtId="4" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>' +  /* 2 number */
      '<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>' + /* 3 date */
      '<xf numFmtId="4" fontId="3" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>' + /* 4 total number */
      '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +                      /* 5 title */
      '<xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>' + /* 6 total label */
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>' +                     /* 7 text in table */
      '<xf numFmtId="0" fontId="3" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"/>' +       /* 8 bold text */
      '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +                       /* 9 subtitle */
      '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
    files.push({ name: 'xl/styles.xml', data: enc(styles) });
    return zip(files);
  }
  return { build: build };
})();

(function () {
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var el = function (tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var KEY = 'gm_erp_v1';
  var COS = 'gm_cos', CO_ACT = 'gm_cos_active';

  /* ---------- الشركات: كل شركة دفترها لوحده، ومفيش رقم بيتجمع بين شركتين ---------- */
  /* وزن دفتر الشركة: بندور على الشغل الحقيقي مش الاسم */
  function coWeight(id) {
    try {
      var raw = localStorage.getItem('gm_erp_v1:co:' + id);
      if (!raw) return 0;
      var b = JSON.parse(raw) || {};
      return (b.docs || []).length * 10 + (b.moves || []).length * 2 + (b.items || []).length + (b.partners || []).length;
    } catch (e) { return 0; }
  }
  function coList() {
    try {
      var a = JSON.parse(localStorage.getItem(COS) || 'null');
      if (a && a.length) {
        /* الشركات الفاضية بتتخفي من الشريط لما يبقى فيه شركة فيها شغل —
           من غير مسح أي بيانات: أول ما يبقى فيها شغل بترجع تظهر لوحدها. */
        var anyData = false;
        for (var i = 0; i < a.length; i++) { if (coWeight(a[i].id) > 0) { anyData = true; break; } }
        if (anyData && a.length > 1) {
          var act = '';
          try { act = localStorage.getItem(CO_ACT) || ''; } catch (e2) { }
          var vis = a.filter(function (c) { return coWeight(c.id) > 0 || c.id === act; });
          if (vis.length) return vis;
        }
        return a;
      }
    } catch (e) { }
    return null;
  }
  function coSaveList(a) { try { localStorage.setItem(COS, JSON.stringify(a)); return true; } catch (e) { return false; } }
  function coFind(id) { var a = coList() || []; for (var i = 0; i < a.length; i++) if (a[i].id === id) return a[i]; return null; }
  function coActive() {
    var id = '';
    try { id = localStorage.getItem(CO_ACT) || ''; } catch (e) { }
    /* ممنوع نفتح شركة من نفسنا: الاختيار بمعرّف محفوظ وموجود بس.
       لو المعرّف مش موجود، بنعرض شاشة «اختار الشركة» — مش أول شركة في القائمة. */
    if (id && coFind(id)) return id;
    return '';
  }
  /* شاشة اختيار الشركة: بتظهر بس لما يبقى فيه شركات ومعرّف نشط مش موجود */
  function coGate() { return !coActive() && (coList() || []).length > 0; }
  function coPickShow() {
    if (!coGate()) return;
    if (document.getElementById('coPick')) return;
    var box = document.createElement('div');
    box.id = 'coPick';
    box.style.cssText = 'position:fixed;inset:0;z-index:10000;background:var(--bg);color:var(--fg);overflow:auto;padding:22px 16px;display:flex;align-items:center;justify-content:center;touch-action:auto';
    box.setAttribute('role', 'dialog');
    box.innerHTML = '<div style="max-width:460px;width:100%">' +
      '<h2 style="margin:0 0 6px">اختار الشركة</h2>' +
      '<p class="muted" style="margin:0 0 14px;line-height:1.9">الجهاز ده فيه أكتر من دفتر. اختار اللي تفتحه — البرنامج مابيفتحش شركة من نفسه.</p>' +
      (coList() || []).map(function (c) {
        return '<button class="btn" style="display:block;width:100%;margin:0 0 8px;text-align:right" data-copick="' + esc(c.id) + '">' + esc(c.name) + '</button>';
      }).join('') + '</div>';
    document.body.appendChild(box);
    box.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-copick]') : null;
      if (!b) return;
      var id = b.getAttribute('data-copick');
      if (!coFind(id)) return;
      try { localStorage.setItem(CO_ACT, id); } catch (e2) { return; }
      box.remove();
      db = load(); PC = null; GS = null; PA = null;
      render();
    });
  }
  function coName(id) { var c = coFind(id || coActive()); return c ? c.name : ''; }
  /* أي خطأ برمجي: رسالة عربي واحدة للمستخدم + النص التقني في السجل — مفيش stack على الشاشة */
  try {
    window.addEventListener('error', function (ev) {
      try {
        var msg = String((ev && ev.message) || 'خطأ');
        try { if (window.GM && GM.log && typeof db !== 'undefined' && db) GM.log(db, 'خطأ في الشاشة', msg.slice(0, 300)); } catch (eL) { }
        if (window.__gmErrShown) return;
        window.__gmErrShown = setTimeout(function () { window.__gmErrShown = null; }, 8000);
        try { toast('حصل خطأ في الشاشة دي — ابعتلي صورة الرسالة دي', true); } catch (eT) { }
      } catch (e) { }
    });
    window.addEventListener('unhandledrejection', function (ev) {
      try {
        var r = (ev && ev.reason) || {};
        var m = String(r.message || r || '');
        if (!m) return;
        try { if (window.GM && GM.log && typeof db !== 'undefined' && db) GM.log(db, 'وعد فشل', m.slice(0, 300)); } catch (eL) { }
      } catch (e) { }
    });
  } catch (eE) { }

  /* نوع الشركة اللي مفتوحة دلوقتي: شركة البلاستيك نوعها 'plastics' */
  function coKindNow() { var c = coFind(coActive()); return c ? String(c.kind || '') : ''; }
  /* شاشات حاسبة الشريك السريع بتاعة خط الحديد: 50% للشريك و50% علينا.
     جوه شركة البلاستيك مابتدخلش خالص — شركاء البلاستيك بالتساوي ونسبهم في سجلهم،
     وحاسبة 50/50/0 جنب شغل بالتساوي بتلبّس الرقم. */
  var METAL_PARTNER_ROUTES = ['#/partnerCalc', '#/ghoneimShare', '#/partnerAcc'];
  function metalPartnerBlocked(h) { return METAL_PARTNER_ROUTES.indexOf(h) >= 0 && coKindNow() === 'plastics'; }
  /* اسم الشركة بيتعرض بالعربي دايمًا على الشاشة */
  function arCo(n) { var t = String(n || '').trim(); if (/^ghoneim\s*metal$/i.test(t) || /^gm$/i.test(t)) return 'غنيم ميتل'; return t; }
  function bookKey(id) { return KEY + ':co:' + id; }
  function baseKey() { return bookKey(coActive()); }
  function readBook(id) {
    try { var r = localStorage.getItem(bookKey(id)); if (!r) return null; var d = JSON.parse(r); return (d && d.v === 1) ? d : null; } catch (e) { return null; }
  }
  function writeBook(id, d) { try { localStorage.setItem(bookKey(id), JSON.stringify(d)); return true; } catch (e) { return false; } }
  /* أول تشغيل للإصدار ده: الدفتر اللي على الجهاز يبقى شركة واحدة باسمه، والنسخة القديمة تتسيب مكانها */
  function coEnsure() {
    var a = coList();
    /* فيه قائمة شركات: مفيش فتح تلقائي لأول واحدة — الشاشة بتسأل «اختار الشركة» */
    if (a) return;
    var legacy = null;
    try { legacy = localStorage.getItem(KEY); } catch (e) { }
    var name = 'GHONEIM METAL';
    if (legacy) { try { var d0 = JSON.parse(legacy); if (d0 && d0.meta && d0.meta.company) name = String(d0.meta.company); } catch (e) { } }
    var id = 'co1';
    if (!coSaveList([{ id: id, name: name, createdAt: new Date().toISOString() }])) return;
    try { localStorage.setItem(CO_ACT, id); } catch (e) { }
    if (!legacy) return;
    try {
      localStorage.setItem(bookKey(id), legacy);
      var src = KEY + ':np:', dst = bookKey(id) + ':np:', keys = [];
      for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf(src) === 0) keys.push(k); }
      keys.forEach(function (k) { localStorage.setItem(dst + k.slice(src.length), localStorage.getItem(k)); });
      if (localStorage.getItem(bookKey(id)) !== legacy) throw new Error('copy');
      ['gm_cloud_rev', 'gm_cloud_dirty'].forEach(function (k) { var v = localStorage.getItem(k); if (v != null && localStorage.getItem(k + ':' + id) == null) localStorage.setItem(k + ':' + id, v); });
    } catch (e) { }
  }
  /* ---------- المستخدمون: حساب واحد لكل شخص، وله دور مختلف في كل شركة ---------- */
  var USERS_KEY = 'gm_users';
  function usersList() {
    try { var a = JSON.parse(localStorage.getItem(USERS_KEY) || 'null'); if (a && a.length) return a; } catch (e) { }
    return null;
  }
  var _inSaveUsers = false;
  function saveUsers(a) {
    try { localStorage.setItem(USERS_KEY, JSON.stringify(a)); } catch (e) { return false; }
    /* نسخة جوه دفتر الشركة كمان: كده المستخدمين بيسافروا مع المزامنة للاب والموبايل.
       الحارس ده بيمنع الحلقة: saveUsers → save → saveLocal → usersEnsure → saveUsers. */
    if (_inSaveUsers) return true;
    _inSaveUsers = true;
    try {
      if (typeof db !== 'undefined' && db && db.v === 1) {
        var cid = coActive();
        db.users = a.filter(function (u) { return u.owner || u.co[cid]; }).map(function (u) {
          return { id: u.id, name: u.name, phone: u.phone || '', pinHash: u.pinHash || '', pinSalt: u.pinSalt || '', pin: u.pin || '', role: u.owner ? 'admin' : u.co[cid] };
        });
        save();
      }
    } catch (e2) { } finally { _inSaveUsers = false; }
    return true;
  }
  function usersEnsure() {
    var a = usersList();
    if (a) {
      if (!a.some(function (x) { return x.owner; })) {
        a[0].owner = true;
        /* المالك بيعرض «كل حاجة» — فلازم الدور المخزّن يبقى admin، وإلا الشاشة تكدب */
        if (a[0].co) Object.keys(a[0].co).forEach(function (k) { if (a[0].co[k]) a[0].co[k] = 'admin'; });
        saveUsers(a);
      }
      return a;
    }
    a = [];
    (coList() || []).forEach(function (c) {
      var b = readBook(c.id); if (!b) return;
      (b.users || []).forEach(function (u) {
        var found = null;
        for (var i = 0; i < a.length; i++) if (a[i].id === u.id || (a[i].phone && u.phone && a[i].phone === u.phone) || (!a[i].phone && a[i].name === u.name)) found = a[i];
        if (!found) { found = { id: u.id || GM.uid('u'), name: u.name, phone: u.phone || '', pinHash: u.pinHash || '', pinSalt: u.pinSalt || '', pin: u.pin || '', owner: false, co: {} }; a.push(found); }
        found.co[c.id] = u.role || 'viewer';
      });
    });
    if (a.length && !a.some(function (x) { return x.owner; })) a[0].owner = true;
    saveUsers(a);
    return a;
  }
  function meUser() {
    if (!SESSION) return null;
    var a = usersEnsure();
    for (var i = 0; i < a.length; i++) if (a[i].id === SESSION.id) return a[i];
    return null;
  }
  function isOwner() { if (!SESSION) { var mr = memberRole(); return !mr || mr === 'admin'; } var u = meUser(); return !!(u && u.owner); }
  function myCompanies() {
    var cos = coList() || [];
    if (!SESSION) return cos;
    var u = meUser();
    if (!u) return [];
    if (u.owner) return cos;
    return cos.filter(function (c) { return !!u.co[c.id]; });
  }
  function myRoleKey(coId) {
    var u = meUser();
    if (!u) return 'admin';
    if (u.owner) return 'admin';
    return u.co[coId || coActive()] || '';
  }
  /* ---------- نسخة أمان قبل الترحيل ----------
     الترحيل بياخد شغل الموظف القديم (‎:np:‎) ويحطه في دفتر الشركة، وده مش رجوع فيه.
     قبل أي لمسة: نسخة كاملة من الدفتر الحالي + كل مفاتيح ‎:np:‎ زي ما هي، باسم واضح
     («قبل الترحيل — التاريخ»)، بتظهر في الإعدادات وبتنزل ملف. لو النسخة دي ماتحفظتش،
     الترحيل مايتنفذش خالص ومفيش مفتاح بيتلمس. */
  var NPBK = (function () {
    var PRE = 'gm_premig:';
    function k() { return PRE + (coActive() || 'co1'); }
    function label(at) { return 'قبل الترحيل — ' + String(at || '').slice(0, 16).replace('T', ' '); }
    function get() { try { return JSON.parse(localStorage.getItem(k()) || 'null'); } catch (e) { return null; } }
    function drop() { try { localStorage.removeItem(k()); } catch (e) { } }
    /* **الاسم savePack مش save** — كان اسمه save، وده كان بيخلي النداء جوه restore
       يروح للدالة دي (بتاعت الموديول) بدل دالة الحفظ بتاعة البرنامج، فالكتابة على
       الجهاز مكانت بتحصل والتوست كان بيقول «رجعت» وهو مارجعش. */
    function savePack(book, keys) {
      /* النسخة الأصلية مقدسة: لو فيه نسخة قبل الترحيل موجودة، مبنستبدلهاش */
      var had = get();
      if (had && had.book) return { ok: true, kept: true, at: had.at, label: had.label, docs: had.docs, keys: had.keys, bytes: had.bytes };
      if (typeof BACKUP === 'undefined' || !BACKUP || !BACKUP.exportBook) return { error: 'موديول النسخ مش محمّل' };
      var ex = null;
      try { ex = BACKUP.exportBook(book, { label: 'قبل الترحيل', by: (SESSION && (SESSION.name || SESSION.user)) || '' }); } catch (e0) { return { error: 'التصدير ماقدرش يكمل' }; }
      if (!ex || ex.error || !ex.json) return { error: (ex && ex.error) || 'التصدير رجع فاضي' };
      var np = {};
      (keys || []).forEach(function (key) { try { np[key] = localStorage.getItem(key); } catch (e) { } });
      var at = new Date().toISOString();
      var pack = { v: 1, at: at, label: label(at), book: ex.json, np: np,
        docs: ((ex.ok && ex.ok.counts) || {}).docs || 0, keys: (keys || []).length };
      var txt = '';
      try { txt = JSON.stringify(pack); } catch (e1) { return { error: 'النسخة ماقدرتش تتجمع' }; }
      pack.bytes = txt.length;
      try { txt = JSON.stringify(pack); } catch (e2) { }
      try { localStorage.setItem(k(), txt); }
      catch (eFull) { return { error: 'مساحة الجهاز مش كفاية لنسخة الأمان' }; }
      return { ok: true, at: at, label: pack.label, docs: pack.docs, keys: pack.keys, bytes: pack.bytes };
    }
    function download() {
      var p = get();
      if (!p || !p.book) return toast('مفيش نسخة قبل الترحيل على الجهاز ده', true);
      var blob = new Blob([JSON.stringify(p)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = el('a'); a.href = url;
      a.download = 'ghoneim-qabl-eltarhil-' + String(p.at || '').slice(0, 10) + '.json';
      a.click();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
      toast('نزلت نسخة «' + (p.label || '') + '»');
    }
    function restore() {
      var p = get();
      if (!p || !p.book) return toast('مفيش نسخة قبل الترحيل على الجهاز ده', true);
      if (!isOwner()) return toast('الرجوع لنسخة قبل الترحيل للمالك بس', true);
      var ins = BACKUP.inspectBackup(p.book).ok;
      if (!ins.isBackup) return toast('النسخة دي مش سليمة — مالمستش حاجة', true);
      if (ins.problems && ins.problems.length) return toast('النسخة مرفوضة: ' + ins.problems[0], true);
      confirmBox('رجوع لما قبل الترحيل', 'هيتم إرجاع دفتر شركة «' + (coName(coActive()) || '') + '» لحالته قبل الترحيل (' +
        String(p.at || '').slice(0, 16).replace('T', ' ') + ')، وشغل الموظف القديم هيرجع مكانه زي ما كان. ' +
        'أي حركة اتسجلت بعد الترحيل هتتشال من الدفتر، وفي نسخة رجوع بتتحفظ قبل الاستبدال.', 'رجوع', function () {
        var res = BACKUP.restoreBook(db, p.book, { by: (SESSION && (SESSION.name || SESSION.user)) || '', note: 'رجوع لما قبل الترحيل' });
        if (res.error) return toast(res.error, true);
        db = res.book;
        if (res.rollback && res.rollback.json) {
          try {
            localStorage.setItem('gm_rollback', JSON.stringify({ at: new Date().toISOString(), json: res.rollback.json,
              hashShort: res.rollback.hashShort || '', docs: (res.rollback.counts || {}).docs || 0, kind: 'restore', note: 'قبل الرجوع لما قبل الترحيل' }));
          } catch (eR) { }
        }
        /* مفاتيح الموظف ترجع مكانها زي ما كانت — مفيش شغل بيضيع */
        Object.keys(p.np || {}).forEach(function (key) { try { localStorage.setItem(key, p.np[key]); } catch (e) { } });
        /* الحفظ: نتحقق إن الكتابة حصلت فعلًا قبل أي رسالة نجاح */
        var restoredDocs = (db.docs || []).length;
        var wrote = false;
        try { wrote = !!writeBook(coActive(), db); } catch (eW) { wrote = false; }
        if (!wrote) { toast('الرجوع ماحصلش — الدفتر ماتحفظش على الجهاز. ابعتلي صورة الرسالة دي وأنا أظبطها', true); return; }
        /* الترحيل مايرجعش يشتغل لوحده بعد الرجوع — الرجوع لازم يفضل رجوع */
        try { localStorage.setItem('gm_np_hold:' + coActive(), new Date().toISOString()); } catch (eH) { }
        try { save(); } catch (eS) { }
        /* تأكيد بالقراءة من التخزين نفسه: مفيش «تم» من غير دليل */
        var back = null;
        try { back = JSON.parse(localStorage.getItem(bookKey(coActive())) || 'null'); } catch (eB) { }
        var backDocs = back ? (back.docs || []).length : -1;
        render();
        if (backDocs !== restoredDocs) { toast('الرجوع ماحصلش — الدفتر اللي على الجهاز مش نسخة الرجوع. ابعتلي صورة الرسالة دي وأنا أظبطها', true); return; }
        toast('رجعت لحالة ما قبل الترحيل (' + GM.fmt(restoredDocs) + ' مستند) — وشغل الموظف القديم رجع مكانه');
      });
    }
    function card() {
      var p = get();
      if (!p) return '<div class="card"><div class="card-h"><h3>نسخة ما قبل الترحيل</h3></div>' +
        '<div style="padding:0 16px 14px"><p class="muted">مفيش ترحيل حصل على الجهاز ده، فمفيش نسخة. أول ترحيل بيعمل نسخة لوحده قبل ما يلمس أي حاجة.</p></div></div>';
      return '<div class="card"><div class="card-h"><h3>نسخة ما قبل الترحيل</h3><span class="pill ok">محفوظة</span></div>' +
        '<div style="padding:0 16px 14px">' +
        '<div class="kv"><span>الاسم</span><b>' + esc(p.label || '') + '</b></div>' +
        '<div class="kv"><span>المستندات وقتها</span><b>' + GM.fmt(p.docs || 0) + '</b></div>' +
        '<div class="kv"><span>مفاتيح الموظف اللي اتضمنت</span><b>' + GM.fmt(p.keys || 0) + '</b></div>' +
        '<div class="kv"><span>الحجم</span><b>' + (Math.round((Number(p.bytes) || 0) / 102.4) / 10) + ' كيلوبايت</b></div>' +
        '<p class="muted" style="font-size:12px;line-height:1.8">دي صورة الدفتر وشغل الموظف قبل أي ترحيل. نزّلها ملف واحتفظ بيها بره الجهاز كمان.</p>' +
        '<div class="qa wrap"><button class="btn primary" data-act="premigDl">تنزيل النسخة</button>' +
        '<button class="btn" data-act="premigBack">رجوع لما قبل الترحيل</button>' +
        '<button class="btn ghost" data-act="premigDel">مسح النسخة</button></div></div></div>';
    }
    return { savePack: savePack, get: get, drop: drop, download: download, restore: restore, card: card, label: label };
  })();
  coEnsure();
  var db = load();
  /* رقم إصدار الداتا وقت التحميل نفسه — قبل أي حفظ يقدر يغيّره */
  var BOOT_DATA_V = 0;
  try { BOOT_DATA_V = Number((db.meta || {}).dataV) || 0; } catch (eBV) { }
  /* شغل قديم كان بيتحفظ في مفتاح خاص بكل موظف «من غير أسعار» — بيتضم لدفتر الشركة مرة واحدة عند الفتح */
  var NP_MOVED = 0;
  try { NP_MOVED = npMigrate(db); } catch (eNP) { NP_MOVED = 0; try { localStorage.setItem('gm_np_err', String((eNP && eNP.message) || eNP)); } catch (eNPE) { } }
  /* بعد الترحيل: أي سطر/حركة دخلت بسعر صفر وصنفه له تكلفة معروفة بيتظبط على طول */
  /* **مفيش أي تصحيح تلقائي عند فتح الصفحة.** البرنامج مابيغيّرش رقم في دفتر حد من
     غير علمه. اللي محتاج تصحيح بيتعلّم عليه وبيظهر للمالك في «محتاج تصحيح» وفي المدقق. */
  var ZERO_FIXED = 0;

  function load() {
    try {
      var r = localStorage.getItem(bookKey(coActive()));
      if (r) {
        var d = JSON.parse(r);
        if (d && d.v === 1) {
          if (!d.roles) d.roles = {};
          if (!d.roles.dataentry) d.roles.dataentry = 'داتا إنتري';
          if (!d.stages) d.stages = [];
          if (!d.assets) d.assets = [];
          if (!d.seq) d.seq = {};
          if (!d.whs || !d.whs.length) d.whs = [{ id: 'w1', name: 'المخزن الرئيسي' }];
          d.units = d.units || []; d.cats = d.cats || [];
          if (!d.meta) d.meta = {};
          if (d.meta.group == null) d.meta.group = 'مجموعة غنيم القابضة';
          /* ترحيل: أسعار النوعين القديمة بقت قائمة أنواع على الصنف */
          (d.items || []).forEach(function (i) {
            if (!i.types) {
              var ts0 = [];
              if (Number(i.priceMid)) ts0.push({ name: 'وسط', price: Number(i.priceMid) });
              if (Number(i.priceSide)) ts0.push({ name: 'جانبي', price: Number(i.priceSide) });
              if (ts0.length) i.types = ts0;
            }
            delete i.priceMid; delete i.priceSide; delete i.buyMid; delete i.buySide;
          });
          var nmCo = coName(coActive());
          if (nmCo) d.meta.company = nmCo;
          return d;
        }
      }
    } catch (e) { }
    var emptyB = GM.emptyDB();
    var nmCo0 = coName(coActive());
    if (nmCo0) emptyB.meta.company = nmCo0;
    return emptyB;
  }
  function sanitize(d) {
    var c = JSON.parse(JSON.stringify(d));
    (c.items || []).forEach(function (i) { i.buy = 0; i.price = 0; i.cost = 0; });
    (c.docs || []).forEach(function (x) {
      (x.lines || []).forEach(function (l) { l.price = 0; });
      (x.stages || []).forEach(function (st) { st.rate = 0; });
      (x.pay || []).forEach(function (py) { py.amount = 0; });
      x.extra = 0; x.unitCost = 0; x.materials = 0;
    });
    (c.assets || []).forEach(function (a) { a.cost = 0; });
    return c;
  }
  /* الدور الحقيقي للمستخدم في الشركة المفتوحة. SESSION مالوش role، فبنقراه من سجل المستخدمين.
     ده كان سبب إن حساب بدون أسعار كان بيكتب نسخته المنزوعة على دفتر الشركة نفسه. */
  function roleKeyOf(u) {
    if (!u) return 'admin';
    var rec = (usersEnsure() || []).filter(function (x) { return x.id === u.id; })[0] || u;
    if (rec.owner) return 'admin';
    var co = coActive();
    return (rec.co && rec.co[co]) || rec.role || '';
  }
  function noPriceUser(u) {
    if (!u) return false;
    var key = roleKeyOf(u);
    var cfg = (db && db.rolesCfg) ? db.rolesCfg[key] : null;
    if (cfg && typeof cfg.noPrices === 'boolean') return cfg.noPrices;
    return roleDefaultNoPrices(key);
  }
  /* ترحيل نسخ «من غير أسعار» القديمة (‎:np:‎) لدفتر الشركة الواحد.
     الدفتر بقى واحد لكل المستخدمين، والأسعار بتتخفي بالعرض بس. الدالة دي بتضم أي
     مستند أو حركة أو صنف مش موجود في دفتر الشركة، ومابتكتبش فوق أي حاجة موجودة
     (ممنوع نكتب فوق سعر أو رصيد أو رقم مستند). بعد النجاح المفاتيح القديمة بتتشال. */
  /* تكلفة الصنف المعروفة في دفتر الشركة: متوسط اللوطات اللي تكلفتها أكبر من صفر
     (اللوط اللي تكلفته صفر مايخفضش المتوسط — ده كان بيخلّي المتوسط 81.82 بدل 100)،
     ولو مفيش ولا لوط بتكلفة، بنرجع لسعر شراء الصنف. */
  function knownCost(book, itemId) {
    var b = book || db, num = 0, den = 0;
    (b.moves || []).forEach(function (m) {
      if (!m || m.itemId !== itemId) return;
      var q = Number(m.qty) || 0, c = Number(m.cost) || 0;
      if (q > 0 && c > 0) { num += q * c; den += q; }
    });
    if (den > 1e-9) return num / den;
    var it = (b.items || []).filter(function (x) { return x && x.id === itemId; })[0] || {};
    return Number(it.buy || it.cost || it.price) || 0;
  }
  /* عدّاد «محتاج تصحيح» — قراءة بس، مفيش أي كتابة ولا تعديل على الدفتر.
     مستند بيع بسعر صفر بيتعلّم عليه، وسعره بيفضل صفر لحد ما المالك يكتبه. */
  function markNeedsCorrection(book) {
    var b = book || db;
    if (!b || !b.v) return 0;
    try { return (GM.zeroSaleLines ? GM.zeroSaleLines(b) : []).length; } catch (e) { return 0; }
  }
  /* نسخ الموظفين اللي لسه بره دفتر الشركة — بيقراها الفحص كبند أحمر */
  function npLeftovers() {
    var out = [], pref = baseKey() + ':np:';
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k || k.indexOf(pref) !== 0) continue;
        var own = null;
        try { own = JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { own = null; }
        if (!own || !own.v) continue;
        var have = {};
        (db.docs || []).forEach(function (d) { have['d' + d.id] = 1; });
        (db.moves || []).forEach(function (m) { have['m' + m.id] = 1; });
        var docs = (own.docs || []).filter(function (d) { return d && d.id && !have['d' + d.id]; }).length;
        var moves = (own.moves || []).filter(function (m) { return m && m.id && !have['m' + m.id]; }).length;
        var uid = k.slice(pref.length);
        var u = (usersEnsure() || []).filter(function (x) { return x.id === uid; })[0];
        out.push({ user: uid, who: (u && u.name) || uid, docs: docs, moves: moves });
      }
    } catch (e) { }
    return out;
  }
  function npMigrate(book) {
    if (!book || !book.v) return 0;
    /* بعد «رجوع لما قبل الترحيل» الترحيل مايرجعش لوحده — المالك هو اللي يشغّله */
    try { if (localStorage.getItem('gm_np_hold:' + coActive())) return 0; } catch (eHd) { }
    var pref = baseKey() + ':np:', keys = [];
    try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf(pref) === 0) keys.push(k); } } catch (e) { return 0; }
    if (!keys.length) return 0;
    /* ** نسخة الأمان أولاً ** — قبل أي قراءة أو تعديل أو مسح.
       لو النسخة ماتحفظتش، الترحيل مايتنفذش ومفيش مفتاح بيتلمس. */
    var safe = NPBK.savePack(book, keys);
    if (!safe.ok) {
      try { GM.log(book, 'ترحيل اتوقف', 'مفيش نسخة أمان: ' + (safe.error || '')); } catch (eS) { }
      /* علامة ثابتة على الجهاز: التحذير مايفضلش معلّق على توست ممكن يعدّي */
      try { localStorage.setItem('gm_np_block:' + coActive(), JSON.stringify({ at: new Date().toISOString(), error: safe.error || '' })); } catch (eB) { }
      setTimeout(function () { toast('الترحيل ماتنفذش — مفيش نسخة أمان اتحفظت. ابعتلي صورة الرسالة دي وأنا أظبطها.', true); }, 2500);
      return 0;
    }
    var LIST = ['items', 'partners', 'accounts', 'whs', 'expCats', 'consumables', 'cheques', 'stocktakes',
      'assets', 'stages', 'partnerAccs', 'fastPartners', 'fastDeals', 'fastMoves'];
    function has(arr, id) { return (arr || []).some(function (x) { return x && x.id === id; }); }
    var movedDocs = 0, movedMoves = 0, movedRows = 0, whoAr = '', fixes = [], estList = [], costFilled = 0, priceFilled = 0, autoLog = [];
    keys.forEach(function (k) {
      /* اسم الموظف من آخر المفتاح (معرّف المستخدم) */
      try {
        var uidK = k.slice(pref.length);
        var uK = (usersEnsure() || []).filter(function (x) { return x.id === uidK; })[0];
        if (uK && uK.name) whoAr = whoAr ? (whoAr + ' و' + uK.name) : uK.name;
      } catch (eWho) { }
      var own = null;
      try { own = JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { own = null; }
      if (!own || !own.v) return;
      LIST.forEach(function (key) {
        (own[key] || []).forEach(function (x) {
          if (!x || !x.id || has(book[key], x.id)) return;
          (book[key] = book[key] || []).push(x); movedRows++;
        });
      });
      (own.moves || []).forEach(function (m) {
        if (!m || !m.id || has(book.moves, m.id)) return;
        /* نسخة الموظف كانت منزوعة الأسعار: ممكن الحركة تكون اتسجلت بتكلفة صفر.
           ممنوع تدخل الدفتر بصفر — بناخد تكلفة الصنف الحالية من دفتر الشركة (FIFO)،
           ولو مفيش أي تكلفة معروفة بتتحول لبند «محتاج تصحيح» بدل ما تسيب رقم غلط. */
        if (!(Number(m.cost) > 0)) {
          var fill = knownCost(book, m.itemId);
          if (fill > 0) {
            m.cost = fill; m.costFilled = 'ترحيل';
            /* الرقم ده مُقدّر (متوسط الدفتر أو سعر الصنف) — مش بالضرورة سعر الشراء الحقيقي.
               بيدخل عشان المخزون مايتقيّمش بصفر، وبنسجله «محتاج تصحيح» عشان مايفضلش ساكت. */
            m.costEst = true;
            costFilled++;
            estList.push({ kind: 'سعر مُقدّر', id: m.id, no: m.docNo || '',
              note: 'حركة مخزون اتسجلت بتكلفة مُقدّرة ' + GM.fmt(fill) + ' — راجع سعر الشراء الحقيقي' });
          }
          else fixes.push({ kind: 'حركة مخزون', id: m.id, no: m.docNo || '', note: 'تكلفتها صفر ومفيش تكلفة معروفة للصنف' });
        }
        (book.moves = book.moves || []).push(m); movedMoves++;
      });
      (own.docs || []).forEach(function (d) {
        if (!d || !d.id || has(book.docs, d.id)) return;
        /* سطور المستند كانت بأسعار صفر: بناخد سعر الصنف الحالي (بيع/شراء)،
           وأي مبلغ دفع كان مصفّر بيتحول لبند محتاج تصحيح — ممنوع نخترع فلوس. */
        /* **ممنوع تسعير مستند بيع.** الفاتورة وأمر البيع والمرتجع أرقامهم بتتحصّل من
           العميل، وسعر القايمة مش سعر الصفقة. سطر سعره صفر بيفضل صفر وبيتحول
           «محتاج تصحيح» — المالك هو اللي يكتب السعر الحقيقي.
           التسعير التلقائي مسموح على جانب الشراء بس (تكلفة داخلة للمخزون). */
        var COST_SIDE = { purchase: 1, grn: 1 };
        if (COST_SIDE[d.kind]) {
          (d.lines || []).forEach(function (l, li) {
            if (!l || Number(l.price) > 0 || !l.itemId) return;
            var pr = 0;
            try { pr = Number(GM.priceFor(book, l.itemId, '', 'purchase')) || 0; } catch (eP) { pr = 0; }
            var itName = ((book.items || []).filter(function (x) { return x.id === l.itemId; })[0] || {}).name || l.itemId;
            if (pr > 0) {
              l.price = pr; l.priceFilled = 'ترحيل'; l.priceEst = true; priceFilled++;
              autoLog.push('مستند ' + (d.no || '') + ' — سطر «' + itName + '»: سعر الشراء من 0 لـ ' + GM.fmt(pr) + ' (مُقدّر من الصنف)');
              estList.push({ kind: 'سعر مُقدّر', id: d.id, no: d.no,
                note: 'سطر «' + itName + '» اتسجل بسعر شراء مُقدّر ' + GM.fmt(pr) + ' — راجع سعر الشراء الحقيقي' });
            }
            else fixes.push({ kind: 'سطر مستند', id: d.id, no: d.no, note: 'سعر الشراء صفر ومفيش سعر معروف للصنف — محتاج تصحيح' });
          });
        }
        if (GM.zeroSaleLines && GM.needsCorrection && GM.needsCorrection(d)) {
          d.needsPrice = true;
          var zs = GM.zeroSaleLines({ docs: [d], items: book.items || [] });
          fixes.push({ kind: 'محتاج تصحيح', id: d.id, no: d.no,
            note: 'مستند بيع فيه ' + zs.length + ' سطر بسعر صفر — السعر بيتحصّل من العميل فمحدش يكتبه غير المالك' });
        }
        (d.pay || []).forEach(function (py) {
          if (py && !(Number(py.amount) > 0) && !(Number(py.amount) < 0)) fixes.push({ kind: 'دفعة', id: d.id, no: d.no, note: 'مبلغها صفر في نسخة الموظف' });
        });
        (book.docs = book.docs || []).push(d); movedDocs++;
        /* الترقيم: لازم الرقم الجاي يبقى بعد أعلى رقم موجود */
        var mm = String(d.no || '').match(/^([A-Za-z]+)-(\d+)$/);
        if (mm) {
          var key2 = mm[1].toUpperCase(), n2 = Number(mm[2]) || 0;
          book.seq = book.seq || {};
          if ((Number(book.seq[key2]) || 0) < n2) book.seq[key2] = n2;
        }
      });
    });
    var moved = movedDocs + movedMoves + movedRows;
    if (!moved) {
      keys.forEach(function (k) { try { localStorage.removeItem(k); } catch (e) { } });
      return 0;
    }
    if (!writeBook(coActive(), book)) return 0;   /* مساحة مش كفاية: المفاتيح بتفضل مكانها */
    if (fixes.length || estList.length) { try { localStorage.setItem('gm_np_fix:' + coActive(), JSON.stringify(fixes.concat(estList).slice(0, 50))); } catch (eF) { } }
    keys.forEach(function (k) { try { localStorage.removeItem(k); } catch (e) { } });
    try { localStorage.removeItem('gm_np_block:' + coActive()); } catch (eB2) { }
    try { GM.log(book, 'ترحيل نسخة المخزن', movedDocs + ' مستند و' + movedMoves + ' حركة اتضمّوا لدفتر الشركة'); } catch (e) { }
    /* كل رقم كتبه البرنامج بيتسجل بالاسم والمستند والرقم القديم والجديد */
    if (autoLog.length) {
      try {
        GM.log(book, 'تعديل تلقائي من البرنامج (ترحيل)',
          'البرنامج (ترحيل تلقائي) عدّل ' + autoLog.length + ' سطر: ' + autoLog.slice(0, 15).join(' · ') +
          (autoLog.length > 15 ? ' … و' + (autoLog.length - 15) + ' كمان' : ''));
      } catch (eAL) { }
    }
    setTimeout(function () {
      toast('اتنقل ' + movedDocs + ' مستند و' + movedMoves + ' حركة من شغل ' + (whoAr || 'الموظف') + ' لدفتر الشركة' +
        ((costFilled + priceFilled) ? ' — و' + (costFilled + priceFilled) + ' سعر مُقدّر راجعهم' : '') +
        (fixes.length ? ' — و' + fixes.length + ' محتاجة تصحيح' : '') +
        ' — وفي نسخة أمان «' + (safe.label || 'قبل الترحيل') + '» في الإعدادات');
    }, 3000);
    return moved;
  }
  function saveLocal() {
    try { localStorage.setItem(ROLES_KEY, JSON.stringify(ensureRoles(db))); } catch (e0) { }
    try {
      /* دفتر واحد للشركة، لكل المستخدمين. «من غير أسعار» فلتر عرض بس (hidePrices)
         — مش تخزين منفصل. كان فيه مفتاح :np: لكل موظف، وشغله كان بيضيع في الفراغ. */
      localStorage.setItem(baseKey(), JSON.stringify(db));
    } catch (e) { toast('تعذر الحفظ على الجهاز'); return; }
  }
  /* المزامنة: مطفية لحد ما المفاتيح توصل. لما تتشغّل، كل حفظ بيتحط في طابور محلي،
     والسحابة مرآة. التخزين المحلي هو المصدر الأساسي زي ما هو. */
  var SYNCX = null;
  /* إعدادات السحابة: مفتاح عام بس (آمن إنه يبان)، و service_role ممنوع هنا نهائي.
     المزامنة مطفية افتراضيًا لحد ما تتفعّل بـ gm_sync_on = 1 */
  var SYNC_CFG = { url: 'https://waxggskhblwpkvezeoxk.supabase.co', key: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndheGdnc2toYmx3cGt2ZXplb3hrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY1NzAyMTAsImV4cCI6MjExMjE0NjIxMH0.LYjIk18LYylwemP-0Ae0Xnywok_CKPdmcfYaskSdpd4' };
  var SYNC_STATE = { ready: false, last: '', applied: 0 };
  /* إعدادات المزامنة: الافتراضي هو مشروع الشركة. ممكن تتحول لمشروع تاني من
     gm_sync_url/gm_sync_key على الجهاز (اختبار أو مشروع نسخة) من غير أي كود. */
  function syncCfg() {
    var c = SYNC_CFG;
    try {
      var u = localStorage.getItem('gm_sync_url'), k = localStorage.getItem('gm_sync_key');
      if (u && k) return { url: String(u).replace(/\/+$/, ''), key: String(k) };
    } catch (e) { }
    return c;
  }
  /* صف اتغيّر على جهاز تاني: بنحفظ النسخة اللي كانت عندنا ونقول للمستخدم بالاسم */
  var SYNC_CONFLICTS = [];
  function onSyncConflict(table, oldRow, newRow) {
    var id = (oldRow && oldRow.id) || (newRow && newRow.id) || '';
    var no = (oldRow && (oldRow.no || oldRow.name)) || (newRow && (newRow.no || newRow.name)) || id;
    /* مين عدّل على الجهاز التاني: السيرفر بيشيل اسم آخر مستخدم عدّل الصف ووقته */
    var by = (newRow && (newRow.by || newRow.updated_by)) || '';
    var byAt = (newRow && (newRow.byAt || newRow.updated_at)) || '';
    SYNC_CONFLICTS.push({ table: table, id: id, label: String(no), old: oldRow || null, new: newRow || null,
      at: new Date().toISOString(), by: String(by || ''), byAt: String(byAt || '') });
  }
  function flushSyncConflicts() {
    if (!SYNC_CONFLICTS.length) return;
    var list = SYNC_CONFLICTS.slice(0, 20);
    SYNC_CONFLICTS = [];
    db.meta = db.meta || {};
    db.meta.syncConflicts = (db.meta.syncConflicts || []).concat(list).slice(-100);
    save();
    try {
      var cid = SYNC_STATE.companyId;
      if (SYNC_STATE.tr && cid) {
        SYNC_STATE.tr.post('audit_log', list.map(function (c) {
          /* السجل بياخد جملة عربي مفهومة؛ التفاصيل الكاملة بتفضل في شاشة التعارضات */
          var lbl = c.label || c.id || '';
          return { company_id: cid, action: 'تعارض مزامنة', detail: '«' + lbl + '» اتعدل على جهاز تاني' + (c.by ? ' (' + c.by + ')' : '') + ' — التفاصيل في شاشة التعارضات' };
        })).then(function () { }, function () { });
      }
    } catch (e) { }
    /* الشاشة مفتوحة والتعارض وصل دلوقتي: تعرضه فورًا من غير ما حد يتنقّل بره ويرجع */
    try { if (location.hash === '#/conflicts') render(); } catch (eR) { }
    var docs = list.filter(function (c) { return c.table === 'documents'; });
    if (docs.length === 1) toast('المستند ' + docs[0].label + ' اتعدّل على جهاز تاني — النسخة اللي كانت عندك اتحفظت في السجل', true);
    else if (docs.length > 1) toast(docs.length + ' مستندات اتعدّلت على جهاز تاني — النسخ القديمة اتحفظت في السجل', true);
    else toast(list.length + ' صف اتعدّل على جهاز تاني — النسخة القديمة اتحفظت في السجل', true);
  }

  /* شركة الجهاز دي متوصلة بشركة على السيرفر ولا لأ */
  function coMapped() {
    try { var m = JSON.parse(localStorage.getItem('gm_sync_co_map') || '{}'); return !!(m && m[coActive()]); } catch (e) { return false; }
  }
  /* هل الجهاز فيه شغل حقيقي؟ (ده اللي يمنع إنشاء شركة فاضية فوق دفتر كامل) */
  function deviceHasData() {
    return !!((db.docs || []).length || (db.items || []).length || (db.partners || []).length || (db.moves || []).length);
  }
  function syncChoicePending() { try { return localStorage.getItem('gm_sync_choose') === '1'; } catch (e) { return false; } }
  function setSyncChoice(v) { try { if (v) localStorage.setItem('gm_sync_choose', '1'); else localStorage.removeItem('gm_sync_choose'); } catch (e) { } }

  function syncStart(force) {
    if (!isOwner()) return;
    if (!syncOn() || typeof GM_SYNC === 'undefined' || !coActive()) return;
    /* جهاز فيه بيانات ولسه مربوطش بشركة على السيرفر: ممنوع نعمل شركة جديدة من غير قرار صريح */
    if (!force && !coMapped() && deviceHasData()) {
      setSyncChoice(true);
      if (location.hash === '#/settings') render();
      return;
    }
    SYNC_CFG = syncCfg();
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem('gm_sync_auth') || 'null'); } catch (e) { }
    var keep = function (r) { try { localStorage.setItem('gm_sync_auth', JSON.stringify(r)); } catch (e) { } return r; };
    var fresh = function () { return GM_SYNC.anonSignIn(SYNC_CFG.url, SYNC_CFG.key).then(keep); };
    /* بنجدّد الجلسة الأول: التوكن المجهول بيخلص بعد ساعة */
    var auth = (saved && saved.refresh)
      ? GM_SYNC.refreshSession(SYNC_CFG.url, SYNC_CFG.key, saved.refresh).then(keep, fresh)
      : (saved && saved.token ? Promise.resolve(saved) : fresh());
    auth.then(function (au) {
      var tr = GM_SYNC.postgrest(SYNC_CFG.url, SYNC_CFG.key, { token: au.token, userId: au.userId, storage: localStorage, actor: (GM.actorName ? GM.actorName() : '') });
      tr.userId = au.userId;
      return GM_SYNC.ensureCompany(localStorage, {
        createCompany: function (id, nm) { return tr.createCompany(id, nm, au.userId, 'جهاز'); }
      }, coActive(), coName(coActive()) || (db.meta && db.meta.company) || 'شركة').then(function (co) {
        SYNC_STATE.companyId = co.id;
        return co.id;
      }).then(function (dbCoId) {
      SYNCX = GM_SYNC.create({ storage: localStorage, companyId: dbCoId, transport: tr, onDupNo: onDupNo, rowOf: syncRowOf });
      SYNC_STATE.ready = true;
      SYNC_STATE.tr = tr;
      /* قاعدة صارمة: ممنوع أي رفع قبل ما نسحب ونتحقق.
         ده اللي كان بيخلي جهاز جديد يكتب صفوفه الافتراضية فوق صفوف الشركة. */
      var pushedFlag = 'gm_sync_pushed:' + dbCoId;
      return SYNCX.pull(db, { onConflict: onSyncConflict }).then(function (r0) {
        var pulled = (r0 && r0.ok === true) ? (r0.applied || 0) : -1;
        SYNC_STATE.pulled = pulled;
        /* جدول وقع في السحب مايوقفش السحب — بس لازم يتقال */
        if (r0 && r0.failed && Object.keys(r0.failed).length) SYNC_STATE.last = syncFailText(r0.failed);
        if (pulled < 0) {
          SYNC_STATE.blocked = 'pull';
          SYNC_STATE.last = 'مش قادر أسحب من السحابة — مفيش أي رفع';
          if (location.hash === '#/settings') render();
          return { blocked: 'pull' };
        }
        if (pulled > 0) render();
        try { flushSyncConflicts(); } catch (eC) { }
        /* أوامر واتساب المعلّقة بتتنفّذ بعد أي سحب ناجح — مش أول مزامنة بس.
           قبل كده كانت بتتنفّذ مرة واحدة في عمر الجهاز، فالأوامر الجديدة كانت تقعد مستنية. */
        try { inboxAuto(); } catch (eIA0) { }
        var localDocs = (db.docs || []).length;
        var pushedBefore = false; try { pushedBefore = localStorage.getItem(pushedFlag) === '1'; } catch (e) { }
        if (pulled > 0 && localDocs === 0) {
          /* السحابة فيها بيانات والجهاز ده فاضي: البيانات نزلت خلاص، ومفيش رفع */
          SYNC_STATE.blocked = ''; SYNC_STATE.last = '';
          try { localStorage.setItem(pushedFlag, '1'); } catch (e) { }
          if (location.hash === '#/settings') render();
          try { cloudBackupDaily(); } catch (e0) { }
          return { pulled: pulled, noPush: true };
        }
        if (pulled > 0 && !pushedBefore) {
          /* الاتنين فيهم بيانات: بنوقف ومش بنرفع حاجة لحد ما صاحب الشغل يقرر */
          SYNC_STATE.blocked = 'conflict';
          SYNC_STATE.last = 'السحابة فيها بيانات والجهاز ده فيه بيانات — محتاج قرار قبل أي رفع';
          if (location.hash === '#/settings') render();
          return { blocked: 'conflict' };
        }
        /* أول مرة على جهاز فيه شغل والسحابة فاضية: الكتاب كله بيترفع.
           pushAll مش capture: السحب اللي فوق كتب «آخر صورة» من الصفوف، فأي فرق كان بيطلع فاضي
           والكتاب ماكانش بيترفع أصلاً — والأجهزة التانية كانت بتشوف صفر. */
        try { SYNCX.pushAll(db); } catch (e) { }
        return SYNCX.push().then(function (r1) {
          if (r1 && r1.ok) { try { localStorage.setItem(pushedFlag, '1'); } catch (e) { } }
          return SYNCX.pull(db).then(function (r2) {
            SYNC_STATE.applied = r2.applied || 0;
            SYNC_STATE.blocked = '';
            SYNC_STATE.last = syncFailText(Object.assign({}, (r1 && r1.failed) || {}, (r2 && r2.failed) || {}));
            if (location.hash === '#/settings') render();
            if (r2.applied) render();
            try { flushSyncConflicts(); } catch (eC2) { }
            /* بعد أول مزامنة ناجحة: نسخة سحابية يومية لو لسه مفيش نسخة النهارده */
            try { cloudBackupDaily(); } catch (e0) { }
            /* أوامر الإنبوكس بتتنفّذ بعد السحب (فوق) — مش هنا كمان،
               عشان الأمر مايتقراش مرتين في نفس الدورة. */
            return { pushed: r1.pushed || 0, applied: r2.applied || 0 };
          });
        });
      });
      });
    }).catch(function (e) {
      /* رسالة المستخدم جملة واحدة مفهومة. النص التقني بيتسجل في السجل بس. */
      var tech = String((e && e.message) || e || '');
      try { if (GM && GM.log && db) GM.log(db, 'فشل مزامنة', tech.slice(0, 300)); } catch (e2) { }
      try { localStorage.setItem('gm_sync_fail', JSON.stringify({ table: 'sync', error: tech, at: Date.now() })); } catch (e3) { }
      SYNC_STATE.last = SYNC_FAIL_AR;
      /* السحابة مش بترد: النسخة اليومية ماحصلتش النهاردة، والعلامة بتظهر في الإعدادات */
      try { cloudDailyFailMark(); } catch (eDFM) { }
      if (location.hash === '#/settings') render();
    });
  }
  window.addEventListener('online', function () { syncStart(); });
  /* رقم جديد من جدول numbering على السيرفر — بيتستخدم لما رقم مستند يتصادم مع جهاز تاني */
  function serverNextNo(prefix) {
    return new Promise(function (resolve) {
      var au = null; try { au = JSON.parse(localStorage.getItem('gm_sync_auth') || 'null'); } catch (e) { }
      var cid = cloudCoId();
      if (!au || !au.token || !cid || !prefix) return resolve(null);
      var tr = GM_SYNC.postgrest(SYNC_CFG.url, SYNC_CFG.key, { token: au.token, userId: au.userId, storage: localStorage, actor: (GM.actorName ? GM.actorName() : '') });
      tr.rpc('next_doc_no', { cid: cid, prefix: String(prefix) }).then(function (no) {
        resolve(typeof no === 'string' && no ? no : null);
      }, function () { resolve(null); });
    });
  }
  /* مستند رقمه اتكرر على جهاز تاني: بناخد رقم جديد من السيرفر ونحدّث المستند وحركاته */
  function onDupNo(row) {
    var doc = (db.docs || []).filter(function (d) { return d.id === row.id; })[0];
    if (!doc) return Promise.resolve(null);
    var prefix = String(doc.no || row.no || '').split('-')[0];
    if (!prefix) return Promise.resolve(null);
    return serverNextNo(prefix).then(function (no) {
      if (!no) return null;
      doc.no = no;
      (db.moves || []).forEach(function (m) { if (m.docId === doc.id) m.docNo = no; });
      RENUMBERING = true;
      try { save(); } finally { RENUMBERING = false; }
      toast('رقم المستند اتكرر على جهاز تاني — اتغير لـ' + no);
      if (location.hash === '#/docs' || location.hash === '#/') render();
      return no;
    });
  }
  /* مُعرّف الشركة في قاعدة البيانات: بنقراه من الخريطة المحفوظة، فيشتغل حتى قبل أول اتصال */
  function mappedCoId(localId) {
    try { var m = JSON.parse(localStorage.getItem('gm_sync_co_map') || '{}'); return m[localId] || localId; } catch (e) { return localId; }
  }
  /* معرّف الشركة على السيرفر (uuid). ممنوع نرجع الـid المحلي زي «co1» هنا:
     أي نداء سيرفر بالـid المحلي بيرجع 400 invalid input syntax for type uuid. */
  /* المزامنة بتربط نفسها بالشركة الصح: اللي فيها شغل، مش اللي مفتوحة.
     ولو الخريطة القديمة بتشاور على شركة مش موجودة، بتتصلّح لوحدها. */
  function coTargetLocal() {
    var list = coList() || [];
    if (!list.length) return coActive();
    var best = '', bestW = 0, ties = 0;
    list.forEach(function (c) {
      var w = coWeight(c.id);
      if (w > bestW) { bestW = w; best = c.id; ties = 1; }
      else if (w === bestW && w > 0) ties++;
    });
    if (best && ties === 1) return best;
    return coActive();
  }
  function autoSyncBoot() {
    if (typeof GM_SYNC === 'undefined') return;
    var saved = null; try { saved = JSON.parse(localStorage.getItem('gm_sync_auth') || 'null'); } catch (e) { }
    var getAu = (saved && saved.token) ? Promise.resolve(saved) : GM_SYNC.anonSignIn(SYNC_CFG.url, SYNC_CFG.key).then(function (r) {
      try { localStorage.setItem('gm_sync_auth', JSON.stringify(r)); } catch (e) { }
      return r;
    });
    getAu.then(function (au) {
      if (!au || !au.token) { startSyncIfOn(); return; }
      var tr = GM_SYNC.postgrest(SYNC_CFG.url, SYNC_CFG.key, { token: au.token, userId: au.userId, storage: localStorage, actor: (GM.actorName ? GM.actorName() : '') });
      return tr.get('company_members?select=company_id&user_id=eq.' + encodeURIComponent(au.userId || '')).then(function (rows) {
        if (!Array.isArray(rows) || !rows.length) { startSyncIfOn(); return; }
        var ids = rows.map(function (r) { return r.company_id; }).filter(function (v, i, a) { return v && a.indexOf(v) === i; });
        if (ids.length !== 1) { startSyncIfOn(); return; }   /* عضو في أكتر من شركة: محتاج اختيار، مش تخمين */
        var target = coTargetLocal() || coActive();
        if (!target) return;
        var map = {}; try { map = JSON.parse(localStorage.getItem('gm_sync_co_map') || '{}'); } catch (e) { }
        var changed = (map[target] !== ids[0]);
        map[target] = ids[0];
        try {
          localStorage.setItem('gm_sync_co_map', JSON.stringify(map));
          localStorage.setItem('gm_sync_on', '1');
        } catch (e) { }
        try { SYNC_STATE.companyId = ids[0]; } catch (e0) { }
        if (changed && target !== coActive()) {
          try { localStorage.setItem(CO_ACT, target); } catch (e) { }
          try { db = load(); } catch (e) { }
          try { render(); } catch (e) { }
        }
        if (changed || !SYNC_STATE.started) { SYNC_STATE.started = true; syncStart(); }
      });
    }, function () { startSyncIfOn(); });
  }
  /* أي عطل في سؤال «أنا عضو في إيه؟» مايوقفش مزامنة كانت شغالة أصلاً */
  function startSyncIfOn() {
    if (!syncOn() || SYNC_STATE.started) return;
    SYNC_STATE.started = true;
    try { syncStart(); } catch (e) { }
  }
  /* ---------- الحساب: اسم مستخدم + باسورد — هوية الشخص مش الجهاز ----------
     الهوية عند Supabase Auth (الباسورد بيتخزن مشفّر هناك، إحنا مابنشوفهوش ولا بنخزنه).
     الاسم بيتحول لإيميل داخلي ثابت، فأي متصفح بيدخل بنفس الاسم والباسورد بياخد نفس الهوية. */
  var ACC_DOMAIN = '@gmail.com';
  var ACC_WEAK = ['12345678', '123456789', 'password', 'passw0rd', 'qwerty123', 'admin123', '11111111',
    '12341234', 'abcd1234', 'gmail123', 'instinct', 'welcome1', 'iloveyou', '00000000'];
  function accEmail(u) {
    var n = String(u || '').trim().toLowerCase();
    n = n.replace(/[^a-z0-9._-]/g, '');
    return n ? (n + ACC_DOMAIN) : '';
  }
  function accCheckName(u) {
    var n = String(u || '').trim();
    if (n.length < 3) return 'اسم المستخدم لازم ٣ حروف على الأقل';
    if (!/^[A-Za-z0-9._-]+$/.test(n)) return 'اسم المستخدم بحروف إنجليزي وأرقام بس (من غير مسافات)';
    return '';
  }
  /* قوة الباسورد: ٨ حروف، حروف + أرقام، ومفيش سنوات ولا كلمات شائعة */
  function accCheckPass(pw) {
    pw = String(pw || '');
    if (/^\d+$/.test(pw)) return 'الباسورد ده ضعيف — لازم حروف وأرقام، ٨ حروف على الأقل';
    if (pw.length < 8) return 'الباسورد لازم ٨ حروف على الأقل';
    if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return 'الباسورد لازم فيه حروف وأرقام';
    if (/^(19|20)\d{2}$/.test(pw)) return 'مينفعش الباسورد يكون سنة ميلاد — اختار حاجة تانية';
    if (ACC_WEAK.indexOf(pw.toLowerCase()) >= 0) return 'الباسورد ده شائع — اختار واحد تاني';
    return '';
  }
  function accAuthCall(path, body) {
    return fetch(SYNC_CFG.url.replace(/\/+$/, '') + '/auth/v1/' + path, {
      method: 'POST',
      headers: { apikey: SYNC_CFG.key, Authorization: 'Bearer ' + SYNC_CFG.key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {})
    }).then(function (r) {
      return r.text().then(function (t) {
        var j = {}; try { j = JSON.parse(t) || {}; } catch (e) { j = {}; }
        if (!r.ok) {
          var e = new Error(j.msg || j.message || j.error_description || ('خطأ ' + r.status));
          e.status = r.status; throw e;
        }
        return j;
      });
    });
  }
  function accSave(r, username) {
    var out = { token: r.access_token, userId: (r.user || {}).id || r.user_id || '', refresh: r.refresh_token || '', username: username || '' };
    try { localStorage.setItem('gm_sync_auth', JSON.stringify(out)); localStorage.setItem('gm_sync_on', '1'); } catch (e) { }
    return out;
  }
  /* ---------- شاشة الحساب: أول حاجة الكابتن يشوفها ---------- */
  function accHas() { try { var a = JSON.parse(localStorage.getItem('gm_sync_auth') || 'null'); return !!(a && a.username && a.token); } catch (e) { return false; } }
  /* فيه شغل حقيقي على الجهاز؟ أي شركة مسجلة أو دفتر فيه حركة = الجهاز مش جديد.
     القاعدة اللي الكابتن طلبها: مستحيل البرنامج يقفل على جهاز فيه شغله. */
  function localHasData() {
    try {
      var a = coList() || [];
      /* الوزن = شغل حقيقي (مستندات/حركات/أصناف/عملاء). شركة مفتوحة وفاضية مش «بيانات»،
         والجهاز الجديد بيعرض شاشة الحساب مرة واحدة وبعدها «كمّل من غير حساب». */
      for (var i = 0; i < a.length; i++) { if (coWeight(a[i].id) > 0) return true; }
    } catch (e) { }
    try { if (localStorage.getItem(KEY)) return true; } catch (e2) { }
    return false;
  }
  /* «كمّل من غير حساب»: اختيار الكابتن، وبيتفتكر — مفيش شاشة بتفتح كل شوية */
  function accSkipped() { try { return localStorage.getItem('gm_acc_skip') === '1'; } catch (e) { return false; } }
  /* الشاشة بتظهر بس لو الجهاز جديد ومفيش عليه أي بيانات ومحدش طلب يكمّل من غير حساب */
  function accGate() { return !accHas() && !localHasData() && !accSkipped(); }
  function accErr(msg) { var e = $('#accErr'); if (e) { e.textContent = msg || ''; e.style.display = msg ? 'block' : 'none'; } }
  function accBusy(on) { var b = $('#accGo'); if (b) { b.disabled = !!on; b.textContent = on ? 'لحظة…' : (accMode === 'new' ? 'اعمل حسابي' : 'دخول'); } }
  var accMode = 'new';
  function accShow(force) {
    if (!force && !accGate()) return;
    if (document.getElementById('accGate')) return;
    var box = document.createElement('div');
    box.id = 'accGate';
    /* الغطاء بيقفل اللي تحته بصراحة: بيغطي الشاشة كلها، بيمنع اللمس اللي وراه،
       ومابيخليش أي ضغطة توصل لحد غير العناصر اللي جواه. */
    box.style.cssText = 'position:fixed;inset:0;z-index:10000;background:var(--bg);color:var(--fg);overflow:auto;padding:22px 16px;display:flex;align-items:center;justify-content:center;touch-action:auto';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    try { document.body.style.overflow = 'hidden'; } catch (eOv) { }
    box.innerHTML = '<div style="width:100%;max-width:380px">' +
      '<div style="text-align:center;margin-bottom:14px"><div style="font-size:20px;font-weight:800">GHONEIM METAL</div>' +
      '<div class="muted" style="font-size:12.5px;margin-top:4px">حسابك هو هو في أي متصفح وأي جهاز</div></div>' +
      '<div class="card" style="padding:16px">' +
      '<div id="accTabs" class="qa wrap" style="margin-bottom:12px">' +
      '<button class="btn sm primary" data-accmode="new">اعمل حسابك</button>' +
      '<button class="btn sm ghost" data-accmode="in">عندي حساب</button></div>' +
      '<label class="fld"><span>اسم المستخدم</span><input id="accUser" dir="ltr" autocomplete="username" value="' + esc(accDefaultUser()) + '"></label>' +
      '<label class="fld"><span>الباسورد</span><input id="accPass" type="password" dir="ltr" autocomplete="new-password"></label>' +
      '<label class="fld" id="accPass2Wrap"><span>الباسورد تاني</span><input id="accPass2" type="password" dir="ltr" autocomplete="new-password"></label>' +
      '<div id="accErr" style="display:none;background:var(--note-bg);border:1px solid var(--note-bd);color:var(--note-fg);border-radius:10px;padding:9px 11px;font-size:12.5px;line-height:1.7;margin:6px 0"></div>' +
      '<button class="btn primary" id="accGo" style="width:100%;margin-top:6px">اعمل حسابي</button>' +
      '<button class="btn ghost" id="accSkip" style="width:100%;margin-top:8px">' + (localHasData() ? 'كمّل بالبيانات اللي على الجهاز' : 'كمّل من غير حساب') + '</button>' +
      '<p class="muted" style="font-size:11.5px;line-height:1.7;margin:10px 0 0">٨ حروف على الأقل، فيها حروف وأرقام. الباسورد بيتخزن مشفّر — إحنا مابنشوفهوش.</p>' +
      '</div></div>';
    document.body.appendChild(box);
    Array.prototype.forEach.call(box.querySelectorAll('[data-accmode]'), function (b) {
      b.onclick = function () {
        accMode = b.dataset.accmode;
        Array.prototype.forEach.call(box.querySelectorAll('[data-accmode]'), function (x) { x.className = 'btn sm ' + (x.dataset.accmode === accMode ? 'primary' : 'ghost'); });
        var w = $('#accPass2Wrap'); if (w) w.style.display = accMode === 'new' ? '' : 'none';
        accErr(''); accBusy(false);
      };
    });
    $('#accGo').onclick = accGo;
    var sk = $('#accSkip');
    if (sk) sk.onclick = function () {
      /* تخطي واضح: البرنامج بيفتح على اللي على الجهاز، والحساب يبقى اختياري بعد كده */
      try { localStorage.setItem('gm_acc_skip', '1'); } catch (eSk) { }
      try { document.body.style.overflow = ''; } catch (eSk2) { }
      var g2 = $('#accGate'); if (g2) g2.remove();
      try { render(); } catch (eSk3) { }
      toast(localHasData() ? 'تمام — شغال على بيانات الجهاز' : 'تمام — تقدر تربط حسابك في أي وقت من الإعدادات');
    };
    $('#accPass').onkeydown = function (e) { if (e.key === 'Enter') accGo(); };
    if (accMode === 'new') { var w2 = $('#accPass2Wrap'); if (w2) w2.style.display = ''; }
  }

  /* شريط اختياري (مش قفل): الجهاز فيه بيانات وشغال، وبنعرض عليه يربط حساب للمزامنة.
     لو مش عايز، بيقفله وخلاص — البرنامج بيفضل شغال محلي بالكامل. */
  function accLinkBar() {
    if (accHas() || !localHasData()) return;
    if (document.getElementById('accLinkBar') || document.getElementById('accGate')) return;
    if (document.querySelector('.login')) return;
    try { if (sessionStorage.getItem('gm_acc_bar_off') === '1') return; } catch (e) { }
    var b = document.createElement('div');
    b.id = 'accLinkBar';
    b.style.cssText = 'position:fixed;bottom:0;left:0;right:0;z-index:9000;background:var(--card);border-top:1px solid var(--border);' +
      'padding:8px 10px;display:flex;gap:8px;align-items:center;font-size:12.5px;direction:rtl;box-shadow:0 -2px 8px rgba(0,0,0,.12)';
    b.innerHTML = '<span style="flex:1 1 auto;line-height:1.6">شغال على بيانات الجهاز — اربط حسابك عشان تتزامن مع الأجهزة التانية</span>' +
      '<button class="btn sm primary" id="accLinkGo" style="flex:0 0 auto">اربط حسابك</button>' +
      '<button class="btn sm ghost" id="accLinkX" style="flex:0 0 auto">×</button>';
    document.body.appendChild(b);
    document.getElementById('accLinkGo').onclick = function () { b.remove(); try { accShow(true); } catch (e) { } };
    document.getElementById('accLinkX').onclick = function () { try { sessionStorage.setItem('gm_acc_bar_off', '1'); } catch (e) { } b.remove(); };
  }
  function accDefaultUser() { try { var a = JSON.parse(localStorage.getItem('gm_acc_name') || '""'); return a || 'moghoneim'; } catch (e) { return 'moghoneim'; } }
  function accGo() {
    var u = ($('#accUser') || {}).value || '', pw = ($('#accPass') || {}).value || '', pw2 = ($('#accPass2') || {}).value || '';
    var bad = accCheckName(u) || accCheckPass(pw);
    if (bad) return accErr(bad);
    if (accMode === 'new' && pw !== pw2) return accErr('الباسوردين مش زي بعض');
    var lk = accLock();
    if (lk.until > Date.now()) return accErr('محاولات كتير غلط — جرّب بعد ' + Math.ceil((lk.until - Date.now()) / 60000) + ' دقيقة');
    accBusy(true); accErr('');
    var run = (accMode === 'new' ? accSignUp(u, pw) : accSignIn(u, pw));
    run.then(function (au) {
      try { localStorage.setItem('gm_acc_name', JSON.stringify(u)); } catch (e) { }
      return accLinkCompany(au).then(function () {
        accBusy(false);
        try { localStorage.removeItem('gm_acc_skip'); } catch (eSk4) { }
        try { document.body.style.overflow = ''; } catch (eOv2) { }
        var g = $('#accGate'); if (g) g.remove();
        try { SYNC_STATE.started = true; syncStart(); } catch (e) { }
        render();
        toast('أهلاً ' + u);
      });
    }).catch(function (e) {
      accBusy(false);
      var m = String((e && e.message) || e);
      /* أي فشل اتصال = رسالة عربي، والبرنامج بيفضل شغال على بيانات الجهاز */
      if (/failed to fetch|networkerror|network error|load failed|offline|err_internet|err_network|fetch/i.test(m)) {
        m = 'مفيش نت دلوقتي — البرنامج شغال على البيانات اللي على الجهاز، والمزامنة هترجع لوحدها أول ما النت يرجع.';
      }
      else if (/invalid login|invalid_grant|400/i.test(m)) { accFail(); m = 'الاسم أو الباسورد مش صح'; }
      else if (/already registered|already exists|422/i.test(m)) m = 'الاسم ده مستخدم قبل كده — دوس «عندي حساب»';
      else if (/rate limit|429|too many/i.test(m)) m = 'محاولات كتير في وقت قصير — استنى دقيقة وجرّب';
      accErr(m);
    });
  }
  function accLock() { try { return JSON.parse(localStorage.getItem('gm_acc_lock') || '{"n":0,"until":0}'); } catch (e) { return { n: 0, until: 0 }; } }
  function accFail() {
    var l = accLock(); l.n = (Number(l.n) || 0) + 1;
    if (l.n >= 5) { l.until = Date.now() + 5 * 60000; l.n = 0; }
    try { localStorage.setItem('gm_acc_lock', JSON.stringify(l)); } catch (e) { }
  }
  function accSignUp(username, password) {
    var bad = accCheckName(username) || accCheckPass(password);
    if (bad) return Promise.reject(new Error(bad));
    return accAuthCall('signup', { email: accEmail(username), password: password }).then(function (r) {
      if (!r.access_token) return Promise.reject(new Error('الحساب اتعمل بس محتاج تأكيد — قوللي وأنا أظبطه'));
      return accSave(r, username);
    });
  }
  function accSignIn(username, password) {
    return accAuthCall('token?grant_type=password', { email: accEmail(username), password: password }).then(function (r) {
      return accSave(r, username);
    });
  }
  /* بعد أي دخول: نشوف الشركة اللي الحساب عضو فيها، ونربطها بالشركة المحلية المفتوحة */
  function accLinkCompany(au) {
    if (!au || !au.token) return Promise.resolve('');
    var tr = GM_SYNC.postgrest(SYNC_CFG.url, SYNC_CFG.key, { token: au.token, userId: au.userId, storage: localStorage, actor: (GM.actorName ? GM.actorName() : '') });
    /* الأولوية للحجز بالاسم: الحساب المالك بياخد شركته المحجوزة قبل أي عضوية تانية */
    var uname0 = String(au.username || '');
    var claim0 = uname0 ? fetch(SYNC_CFG.url.replace(/\/+$/, '') + '/rest/v1/rpc/claim_by_username', {
      method: 'POST',
      headers: { apikey: SYNC_CFG.key, Authorization: 'Bearer ' + au.token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_username: uname0 })
    }).then(function (r) { return r.text(); }).then(function (t) { try { return JSON.parse(t) || ''; } catch (e) { return ''; } }) : Promise.resolve('');
    return claim0.then(function (c0) {
      if (c0) return c0;
      return tr.get('company_members?select=company_id&user_id=eq.' + encodeURIComponent(au.userId || '')).then(function (rows) {
      if (Array.isArray(rows) && rows.length) return rows[0].company_id;
      /* مفيش عضوية: نجرب الربط برقم المالك لو معروف على الجهاز */
      var ph = '';
      try { var ou = usersEnsure().filter(function (u) { return u.owner && u.phone; })[0]; ph = ou ? String(ou.phone) : ''; } catch (e) { }
      if (!ph) return '';
      var uname = String(au.username || '');
      return fetch(SYNC_CFG.url.replace(/\/+$/, '') + '/rest/v1/rpc/claim_by_username', {
        method: 'POST',
        headers: { apikey: SYNC_CFG.key, Authorization: 'Bearer ' + au.token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_username: uname })
      }).then(function (r) { return r.text(); }).then(function (t) { try { return JSON.parse(t) || ''; } catch (e) { return ''; } });
      });
    }).then(function (cid) {
      if (!cid) return '';
      var map = {}; try { map = JSON.parse(localStorage.getItem('gm_sync_co_map') || '{}'); } catch (e) { }
      map[coActive()] = cid;
      try { localStorage.setItem('gm_sync_co_map', JSON.stringify(map)); } catch (e) { }
      try { SYNC_STATE.companyId = cid; } catch (e) { }
      return cid;
    });
  }
  function cloudCoId() {
    if (SYNC_STATE.companyId) return SYNC_STATE.companyId;
    try { var m = JSON.parse(localStorage.getItem('gm_sync_co_map') || '{}'); return m[coActive()] || ''; } catch (e) { return ''; }
  }
  var NOT_LINKED_AR = 'الشركة لسه مش مربوطة بالسحابة — استنى ثانية وجرّب تاني';
  function syncOn() { try { return localStorage.getItem('gm_sync_on') === '1'; } catch (e) { return false; } }
  /* اسم الجدول بالعربي — عشان الكارت يقول «فشل رفع: سطور المستندات» بدل رسالة عامة */
  var SYNC_TABLE_AR = { warehouses: 'المخازن', accounts: 'الحسابات', items: 'الأصناف', partners: 'العملاء والموردين',
    expense_categories: 'تصنيفات المصاريف', partner_accounts: 'حسابات الشركاء', documents: 'المستندات',
    document_lines: 'سطور المستندات', doc_payments: 'المدفوعات', stock_moves: 'حركات المخزون',
    /* الشرائح بتترفع على جدول gm_slices — ولو شريحة وقعت لوحدها اسمها بيوصل هنا */
    gm_slices: 'الجرد والأصول والمراحل',
    'gm_slices:stocktakes': 'الجرد', 'gm_slices:assets': 'الأصول', 'gm_slices:stages': 'مراحل الإنتاج' };
  /* جملة واحدة بس للكابتن — ممنوع أي اسم جدول أو كود أو SQL في أي رسالة يشوفها */
  var SYNC_FAIL_AR = 'حاجة مش بتترفع للسحابة دلوقتي — التعديلات محفوظة على الجهاز ومش هتضيع';
  function syncFailText(failed) {
    var ks = Object.keys(failed || {});
    if (!ks.length) { try { localStorage.removeItem('gm_sync_fail'); } catch (e0) { } return ''; }
    /* بنسجّل سبب الفشل نفسه، مش اسم الجدول بس — عشان المشكلة تبان في الكارت على طول */
    var first = String(failed[ks[0]] || '');
    try { localStorage.setItem('gm_sync_fail', JSON.stringify({ table: ks[0], error: first, at: Date.now() })); } catch (e1) { }
    /* التفاصيل التقنية للسجل، مش لرسالة المستخدم */
    try { if (GM && GM.log && db) GM.log(db, 'فشل مزامنة', (SYNC_TABLE_AR[ks[0]] || ks[0]) + ' — ' + first); } catch (e2) { }
    return SYNC_FAIL_AR;
  }
  function syncSet(on) { try { localStorage.setItem('gm_sync_on', on ? '1' : '0'); } catch (e) { } }
  var pushTimer = null;
  var RENUMBERING = false;
  function syncPushSoon() {
    if (!syncOn() || !SYNCX || RENUMBERING) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(function () {
      try {
        SYNCX.push().then(function (r) {
          if (!r || !r.ok) return;
          SYNC_STATE.last = syncFailText(r.failed);
          if (location.hash === '#/settings') render();
        }, function () { });
      } catch (e) { }
    }, 3000);
  }
  function syncCapture() {
    /* حساب من غير أسعار مابيرفعش حاجة للسحابة: دفتره هو مش دفتر الشركة */
    if (!syncOn() || typeof GM_SYNC === 'undefined' || !coActive() || hidePrices()) return;
    try {
      /* نفس مُعرّف الشركة اللي في قاعدة البيانات، مش الـid النصي المحلي */
      var cid = cloudCoId();
      if (!cid) return;                 /* لسه مربوطة بالسحابة: مفيش رفع بالـid المحلي */
      if (!SYNCX) SYNCX = GM_SYNC.create({ storage: localStorage, companyId: cid, rowOf: syncRowOf });
      SYNCX.capture(db);
      syncPushSoon();
    } catch (e) { }
  }
  /* رقم إصدار الداتا: بيزيد بس لما شكل البيانات يتغير. البوابة تحت بتقارنه
     عشان مانفتحش نسخة برنامج أقدم على بيانات أحدث. */
  var DATA_V = 1;
  function save() {
    try {
      db.meta = db.meta || {};
      db.meta.dataV = Math.max(Number(db.meta.dataV) || 0, DATA_V);
      db.meta.build = (typeof window !== 'undefined' && window.GM_BUILD) || '';
    } catch (eMV) { }
    saveLocal();
    /* المزامنة مقفولة = مفيش markDirty ومفيش رفع تلقائي. الرفع اليدوي بس، وبتحذير. */
    if (typeof CLOUD !== 'undefined' && CLOUD && syncOn()) CLOUD.markDirty();
    syncCapture(); auditSchedule('save');
    /* نسخة احتياطية تلقائية على الجهاز — مش على السيرفر، ومابتأثرش على الدفتر */
    try { if (typeof AUTO_BK !== 'undefined' && AUTO_BK) AUTO_BK.soon(); } catch (eBK) { }
  }

  /* ---------- المدقق التلقائي ----------
     بيفحص ثوابت الدفتر لوحده: بعد كل حفظ، وكل دقيقة طول ما البرنامج مفتوح.
     مابيعدّلش أي حاجة في الدفتر، ومابيكتبش فيه (التاريخ في localStorage عشان ميبقاش
     كل فحص بيعمل تعديل يرفع للسحابة). أول ما يلاقي فرق: شريط أحمر فيه الرقم والفرق
     ورقم المستند، ودوسة عليه تفتح المستند. والنتيجة الفاشلة بتتسجل في audit_log. */
  var AUDIT_T = null, AUDIT_LAST = null, AUDIT_KEY = 'gm_audit_runs', AUDIT_PREV_SIG = '';
  function auditRuns() { try { var l = JSON.parse(localStorage.getItem(AUDIT_KEY) || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; } }
  function auditKeep(r) {
    var list = auditRuns(); list.unshift(r);
    try { localStorage.setItem(AUDIT_KEY, JSON.stringify(list.slice(0, 50))); } catch (e) { }
  }
  function auditClearBar() { var b = document.getElementById('auditBar'); if (b && b.parentNode) b.parentNode.removeChild(b); }
  function auditSchedule(why) {
    if (typeof GM_AUDIT === 'undefined') return;
    clearTimeout(AUDIT_T);
    /* بعد الحفظ بنستنى شوية: المستند التلقائي (التحصيل) بيتعمل بعد الحفظ بلحظة،
       والفحص كان بيشوف الصفوف اللحظية فيطلع شريط أحمر بيومض. */
    var wait = (why === 'save') ? 2500 : (why === 'recheck' ? 2500 : 0);
    AUDIT_T = setTimeout(function () { auditRunNow(why || 'auto'); }, wait);
  }
  function auditRunNow(why) {
    if (typeof GM_AUDIT === 'undefined') return null;
    if (!coActive()) return null;   /* مفيش شركة مفتوحة */
    if (document.querySelector('.login')) return null;   /* شاشة الدخول */
    var r;
    try { r = GM_AUDIT.run(db, { np: npLeftovers() }); } catch (e) { return null; }
    r.why = why || 'auto';
    r.at = new Date().toISOString();
    r.who = (SESSION && (SESSION.name || SESSION.user)) || '';
    r.failedList = r.checks.filter(function (c) { return !c.ok; }).map(function (c) { return c.id; });
    AUDIT_LAST = r;
    auditKeep(r);
    /* الفحص مابيعلّيش شريط أحمر من أول مرة: لازم نفس الفرق يتكرر في فحصين ورا بعض.
       كده الصفوف اللحظية اللي بتتظبط في نفس الثانية مش بتعمل وميض. */
    var sig = r.failedList.join(',');
    var again = !!sig && sig === AUDIT_PREV_SIG;
    AUDIT_PREV_SIG = sig;
    if (r.failed > 0 && !again) {
      auditSchedule('recheck');
      return r;
    }
    auditBar(r);
    if (r.failed > 0 && again) auditSend(r);
    if (location.hash === '#/auditcheck') render();
    return r;
  }
  function auditBadLine(c, b) {
    if (!b) return c.detail || '';
    if (b.note === 'مستند مفيهوش أي حركة مخزون') return 'المستند ' + (b.doc || '') + ': مفيهوش أي حركة مخزون';
    /* ملاحظة جاهزة على مستند (زي البند السادس): بتتعرض زي ما هي، مش «الحركة undefined» */
    if (b.doc && b.note) return 'المستند ' + b.doc + ' — ' + b.note;
    if (b.note) return (b.doc ? 'المستند ' + b.doc + ' — ' : '') + b.note;
    if (b.doc) return 'المستند ' + b.doc + (b.item ? ' · ' + b.item : '') + ' · الحركة ' + GM.fmt(b.moves) + ' والسطور ' + (typeof b.lines === 'number' ? GM.fmt(b.lines) : b.lines);
    if (b.partner) return b.partner + ' · المستندات ' + GM.fmt(b.docs) + ' والشاشة ' + GM.fmt(b.screen);
    if (b.account) return b.account + ' · المستندات ' + GM.fmt(b.docs) + ' والشاشة ' + GM.fmt(b.screen);
    if (b.field) return b.field + ' · المستندات ' + GM.fmt(b.docs) + ' والشاشة ' + GM.fmt(b.screen);
    if (b.note) return b.note + (b.item ? ' · ' + b.item : '');
    return c.detail || '';
  }
  /* الشريط سطر واحد بس: العنوان + عدد الفروق. التفاصيل في شاشة فحص الحسابات. */
  function auditSig(r) {
    return (r.checks || []).filter(function (c) { return !c.ok; }).map(function (c) { return c.id; }).join(',') + '|' + r.failed;
  }
  function auditDismissed() { try { return localStorage.getItem('gm_audit_dismissed') || ''; } catch (e) { return ''; } }
  function auditBarVisibleNow() {
    /* مفيش شريط على شاشة الدخول ولا قبل اختيار الشركة */
    if (!coActive()) return false;
    if (document.querySelector('.login')) return false;
    return true;
  }
  function auditCountAr(n) {
    if (n === 1) return 'فيه فرق واحد';
    if (n === 2) return 'فيه فرقين';
    if (n <= 10) return 'فيه ' + n + ' فروق';
    return 'فيه ' + n + ' فرق';
  }
  /* الحل في خطوة واحدة: الشريط بيقول للمالك يعمل إيه بالظبط، مش بس «فيه فرق» */
  function auditFixHint(r) {
    var c = ((r && r.checks) || []).filter(function (x) { return !x.ok; })[0];
    if (!c) return '';
    if (c.id === 'priceest') return 'الحل: الإعدادات ← «أكّدت الأسعار المُقدّرة»';
    if (c.id === 'saleprice') return 'الحل: افتح المستند اللي سعره صفر واكتب السعر الحقيقي';
    if (c.id === 'zeroprice') return 'الحل: افتح المستند وكمّل السعر الناقص';
    return 'دوس «اعرض» تشوف التفاصيل';
  }
  function auditBar(r) {
    var bar = document.getElementById('auditBar');
    var kill = function () { if (bar && bar.parentNode) bar.parentNode.removeChild(bar); };
    if (!r || !r.failed || hidePrices() || !auditBarVisibleNow()) { kill(); return; }
    if (auditDismissed() === auditSig(r)) { kill(); return; }
    if (!bar) {
      bar = document.createElement('div'); bar.id = 'auditBar';
      bar.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:9999;background:#b3261e;color:#fff;' +
        'padding:7px 10px;display:flex;gap:8px;align-items:center;font-size:13px;direction:rtl;' +
        'box-shadow:0 2px 8px rgba(0,0,0,.3);white-space:nowrap;overflow:hidden';
      document.body.appendChild(bar);
    }
    bar.innerHTML = '<b style="flex:0 0 auto">⚠ فحص الحسابات</b>' +
      '<span style="flex:1 1 auto;overflow:hidden;text-overflow:ellipsis">' + auditCountAr(r.failed) +
      (auditFixHint(r) ? ' — ' + esc(auditFixHint(r)) : '') + '</span>' +
      '<button class="btn sm" id="auditBarAll" style="flex:0 0 auto;background:#fff;color:var(--danger)">اعرض</button>' +
      '<button class="btn sm" id="auditBarX" style="flex:0 0 auto;background:transparent;color:#fff;border:1px solid #fff;padding:2px 8px">×</button>';
    document.getElementById('auditBarAll').onclick = function () { go('#/auditcheck'); };
    document.getElementById('auditBarX').onclick = function () {
      try { localStorage.setItem('gm_audit_dismissed', auditSig(r)); } catch (e) { }
      kill();
    };
  }
  function auditSend(r) {
    if (!syncOn() || typeof GM_SYNC === 'undefined') return;
    var au = null; try { au = JSON.parse(localStorage.getItem('gm_sync_auth') || 'null'); } catch (e) { }
    var cid = cloudCoId();
    if (!au || !au.token || !cid) return;
    var tr = GM_SYNC.postgrest(SYNC_CFG.url, SYNC_CFG.key, { token: au.token, userId: au.userId, storage: localStorage, actor: (GM.actorName ? GM.actorName() : '') });
    var detail = r.checks.filter(function (c) { return !c.ok; })
      .map(function (c) { return c.title + ': ' + (c.detail || ''); }).join(' | ').slice(0, 600);
    try { tr.post('audit_log', [{ company_id: cid, user_id: au.userId || null, action: 'فحص الحسابات: فيه فرق', detail: detail }]).then(function () { }, function () { }); } catch (e) { }
  }
  setInterval(function () { if (!document.hidden) auditSchedule('minute'); }, 60000);
  setTimeout(function () { auditSchedule('boot'); }, 2500);   /* فحص أول ما البرنامج يفتح */
  document.addEventListener('visibilitychange', function () { if (!document.hidden) auditSchedule('focus'); });

  /* فتح شركة تانية: بنحفظ اللي مفتوح، وبعدين بنقرا دفتر الشركة التانية بالكامل.
     مفيش أي حاجة بتتنقل بين الشركتين. */
  function switchCompany(id) {
    if (!coFind(id)) return toast('الشركة دي مش موجودة', true);
    if (!myCompanies().some(function (c) { return c.id === id; })) return toast('مش مسموح لك تفتح الشركة دي', true);
    if (id === coActive()) return;
    save();
    try { localStorage.setItem(CO_ACT, id); } catch (e) { return toast('تعذر فتح الشركة', true); }
    db = load();
    PC = null; GS = null; PA = null;
    if (SESSION) { var mu = meUser(); if (mu) GM.setActor(mu.name); }
    if (location.hash === '#/') render(); else location.hash = '#/';
    render();
    if (!SESSION && usersEnsure().length) loginScreen();
    toast('فتحت شركة ' + coName(id));
    if (typeof CLOUD !== 'undefined' && CLOUD && !hidePrices()) CLOUD.boot();
  }
  function coAdd(name, kind) {
    name = String(name || '').trim();
    if (!name) return toast('اكتب اسم الشركة', true);
    var a = coList() || [];
    if (a.filter(function (c) { return c.name === name; }).length) return toast('فيه شركة بنفس الاسم', true);
    var id = GM.uid('co');
    var nb = GM.emptyDB();
    nb.meta.company = name;
    /* نفس المستخدمين والصلاحيات والإعدادات، والفلوس والمخزون والمستندات فاضية */
    nb.users = JSON.parse(JSON.stringify(db.users || []));
    if (db.rolesCfg) nb.rolesCfg = JSON.parse(JSON.stringify(db.rolesCfg));
    if (db.settings) nb.settings = JSON.parse(JSON.stringify(db.settings));
    a.push({ id: id, name: name, createdAt: new Date().toISOString(), kind: kind || '' });
    if (!coSaveList(a)) return toast('تعذر حفظ الشركة الجديدة', true);
    if (!writeBook(id, nb)) { coSaveList(a.filter(function (c) { return c.id !== id; })); return toast('مساحة الجهاز مش كفاية لشركة جديدة', true); }
    var us = usersEnsure();
    us.forEach(function (u) { if (u.owner) u.co[id] = 'admin'; });
    saveUsers(us);
    GM.log(db, 'شركة جديدة', name);
    render();
    toast('اتعملت شركة ' + name + ' — دوس «افتح»');
  }
  function coRename(id, name) {
    name = String(name || '').trim();
    if (!name) return toast('اكتب الاسم', true);
    var a = coList() || [], c = null;
    /* لازم نمسك نفس العنصر اللي جوه a — coFind بيرجع نسخة من localStorage فالتعديل عليها بيضيع */
    for (var ci = 0; ci < a.length; ci++) { if (a[ci].id === id) { c = a[ci]; break; } }
    if (!c) return;
    c.name = name;
    if (!coSaveList(a)) return toast('تعذر الحفظ', true);
    if (id === coActive()) { db.meta.company = name; save(); }
    else { var b = readBook(id); if (b) { b.meta.company = name; writeBook(id, b); } }
    render(); toast('اتغير الاسم');
  }

  /* عدّاد رسائل الخطأ: أي فورم بيحفظ ويطلع خطأ لازم يفضل مفتوح بنفس القيم،
     مش يتقفل ويضيع اللي المستخدم كتبه */
  var TOAST_ERR = 0;
  function toast(msg, bad) {
    if (bad) TOAST_ERR++;
    var t = el('div', 'toast' + (bad ? ' bad' : ''), esc(msg));
    document.body.appendChild(t);
    setTimeout(function () { t.classList.add('in'); }, 10);
    setTimeout(function () { t.classList.remove('in'); setTimeout(function () { t.remove(); }, 250); }, 2600);
  }

  /* ---------- cloud sync (Supabase) ---------- */
  var CLOUD = (function () {
    var CFG = 'gm_cloud_cfg', SES = 'gm_cloud_session', REV = 'gm_cloud_rev', DIRT = 'gm_cloud_dirty';
    /* كل شركة ليها نسختها ورقم نسختها على السيرفر — شركة مابتكتبش فوق التانية */
    function revKey() { return REV + ':' + coActive(); }
    function dirtKey() { return DIRT + ':' + coActive(); }
    function rowId() { return coActive() === 'co1' ? 'main' : ('co:' + coActive()); }
    var busy = false, timer = null, err = '';
    var DEF = { url: 'https://waxggskhblwpkvezeoxk.supabase.co', key: 'sb_publishable_YMPtDIT76fAQJWFJWIY-Jg_PfDhUA-n' };
    function cfg() { try { var c = JSON.parse(localStorage.getItem(CFG) || 'null'); if (c && c.url && c.key) return c; } catch (e) { } return { url: DEF.url, key: DEF.key }; }
    function setCfg(u, k) { localStorage.setItem(CFG, JSON.stringify({ url: String(u || '').trim().replace(/\/+$/, ''), key: String(k || '').trim() })); }
    function ses() { try { return JSON.parse(localStorage.getItem(SES) || 'null'); } catch (e) { return null; } }
    function setSes(s) { if (s) localStorage.setItem(SES, JSON.stringify(s)); else localStorage.removeItem(SES); }
    function rev() { return Number(localStorage.getItem(revKey()) || 0); }
    function setRev(n) { localStorage.setItem(revKey(), String(Number(n) || 0)); }
    function dirty() { return localStorage.getItem(dirtKey()) === '1'; }
    function setDirty(v) { if (v) localStorage.setItem(dirtKey(), '1'); else localStorage.removeItem(dirtKey()); }
    function ready() { var c = cfg(); return !!(c.url && c.key); }
    function authed() { return ready() && !!ses(); }
    function status() {
      if (!syncOn()) return { s: 'off', t: 'المزامنة مقفولة على الجهاز ده — مفيش رفع تلقائي للسحابة. الدفتر محفوظ على الجهاز بس.' };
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
        var e2 = new Error(String(m));
        /* جدول مش موجود في المشروع = المسار مش متاح، مش «مش مصرح لك» */
        e2.noTable = /PGRST205|42P01|does not exist|Could not find the table/i.test(String(m)) || r.status === 404;
        throw e2;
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
    /* مسار الدخول بالإيميل اتشال بالكامل: كان بيرجع «الحساب ده مش مضاف على الشركة»
       أو «المسار مش متاح» بعد ما المستخدم يكتب باسورد — رسالة غلط على شاشة مالهاش لازمة.
       المزامنة بتشتغل بجلسة الجهاز (anon) وبكود الدعوة/الاسترجاع. */
    /* gm_state مش موجود في المشروع (404 PGRST205). المسار القديم بيتقفل برسالة صحيحة
       بدل ما يسقط بـ«مش مصرح» أو يوعد بمزامنة مش موجودة. */
    var NO_STATE_MSG = 'المزامنة بين جهازين لسه مش متاحة على السيرفر ده — النسخة الاحتياطية والاسترجاع بكود الاسترجاع شغالين.';
    function legacyDown(e) {
      if (!e || !e.noTable) return false;
      err = NO_STATE_MSG;
      return true;
    }
    async function pull() {
      try {
        var rows = await call('/rest/v1/gm_state?id=eq.' + encodeURIComponent(rowId()) + '&select=doc,rev');
        return (rows && rows[0]) || null;
      } catch (e) { if (legacyDown(e)) return null; throw e; }
    }
    async function create() {
      try {
        var rows = await call('/rest/v1/gm_state', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify([{ id: rowId(), doc: db, rev: 1 }]) });
        return rows;
      } catch (e) { if (legacyDown(e)) return null; throw e; }
    }
    async function pushDoc() {
      try {
        var rows = await call('/rest/v1/gm_state?id=eq.' + encodeURIComponent(rowId()) + '&rev=eq.' + rev(), {
          method: 'PATCH', headers: { Prefer: 'return=representation' },
          body: JSON.stringify({ doc: db, rev: rev() + 1, updated_at: new Date().toISOString() })
        });
        return !!(rows && rows.length);
      } catch (e) { if (legacyDown(e)) return false; throw e; }
    }
    function adopt(row) {
      db = row.doc; setRev(row.rev); saveLocal(); setDirty(false); err = '';
      render();
      if (usersEnsure().length && !SESSION && !document.querySelector('.login')) loginScreen();
    }
    function hasData(x) {
      if (!x) return false;
      /* أي شريحة فيها شغل المستخدم بتتحسب — مش المستندات بس.
         جهاز فيه بيانات شريك سريع أو شيكات أو جرد بس، مش جهاز فاضي. */
      var slices = ['docs', 'items', 'partners', 'accounts', 'whs', 'stages', 'assets', 'consumables',
        'cheques', 'stocktakes', 'fastPartners', 'fastDeals', 'fastMoves'];
      for (var i = 0; i < slices.length; i++) {
        var a = x[slices[i]];
        if (a && a.length) {
          if (slices[i] === 'accounts' && a.length <= 1) continue;   /* حساب افتراضي واحد = فاضي */
          return true;
        }
      }
      return false;
    }
    async function pushOver(row) {
      try {
        var rows = await call('/rest/v1/gm_state?id=eq.' + encodeURIComponent(rowId()) + '&rev=eq.' + row.rev, { method: 'PATCH', headers: { Prefer: 'return=representation' },
          body: JSON.stringify({ doc: db, rev: row.rev + 1, updated_at: new Date().toISOString() }) });
        if (rows && rows.length) { setRev(row.rev + 1); setDirty(false); return true; }
        return false;
      } catch (e) { if (legacyDown(e)) return false; throw e; }
    }
    var asking = false;
    function conflictAsk(row) {
      if (asking) return;
      asking = true;
      try { localStorage.setItem('gm_erp_before_sync_' + Date.now(), JSON.stringify(db)); } catch (e) { }
      var body = '<p><b>الجهاز ده فيه بيانات، والسيرفر فيه بيانات تانية.</b></p>' +
        '<p class="muted">اختار واحد بس: ترفع بيانات الجهاز وتستبدل اللي على السيرفر، ولا تنزّل بيانات السيرفر على الجهاز. أنا حفظت نسخة من بيانات الجهاز على المتصفح قبل أي حاجة.</p>';
      openModal('بيانات على الجهاز وبيانات على السيرفر', body,
        '<button class="btn ghost" data-close>بعد كده</button><button class="btn" id="cfPull">نزّل بيانات السيرفر</button><button class="btn primary" id="cfPush">ارفع بيانات الجهاز</button>');
      $('#cfPush').onclick = async function () {
        asking = false; closeModal();
        try { var ok = await pushOver(row); toast(ok ? 'اترفعت بيانات الجهاز للسيرفر' : 'حد عدّل في نفس اللحظة — جرّب تاني', !ok); }
        catch (e) { toast('الرفع فشل: ' + e.message, true); }
      };
      $('#cfPull').onclick = function () { asking = false; closeModal(); adopt(row); toast('اتنزلت بيانات السيرفر على الجهاز'); };
    }
    async function sync(loud, force) {
      if (!force && !syncOn()) {
        err = 'المزامنة مقفولة — مفيش رفع للسحابة';
        if (loud) toast(err, true);
        return;
      }
      if (hidePrices()) { err = 'حساب إدخال: الرفع للسيرفر من حساب مسؤول فقط'; if (loud) toast(err, true); return; }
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
        } else if (rev() === 0 && !dirty()) {
          /* أول مرة الجهاز ده يتوصل: ماتمسحش بياناته من غير ما نسأله */
          if (!hasData(db)) { adopt(row); }
          else if (!hasData(row.doc)) { if (!(await pushOver(row))) throw new Error('حد عدّل في نفس اللحظة'); }
          else { conflictAsk(row); if (loud) toast('اختار بيانات مين تفضل', true); return; }
        } else if (!dirty()) {
          if (row.rev > rev()) adopt(row);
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
    function queue() {
      /* مفيش رفع تلقائي والمزامنة مقفولة — ولا حتى تعليم «فيه تغييرات» */
      if (!syncOn()) return;
      setDirty(true); clearTimeout(timer); timer = setTimeout(function () { sync(false); }, 1200);
    }
    function boot() { if (!syncOn()) return; if (authed() && !hidePrices()) sync(false); }
    return { cfg: cfg, setCfg: setCfg, ses: ses, setSes: setSes, rev: rev, dirty: dirty, ready: ready, authed: authed, status: status,
      /* مسار الدخول بالإيميل اتشال بالكامل — مفيش login/signup هنا */
      call: call,
      sync: sync, queue: queue, boot: boot, markDirty: function () { queue(); } };
  })();

  /* ---------- النسخة الاحتياطية السحابية (كاملة، يومية، بكود استرجاع) ----------
     الدفتر بيتقسم أجزاء وبيتخزن في gm_slices بشريحة gm_backup — من غير أي جدول جديد.
     المزامنة بتتجاهل الشريحة دي، فهي مش جزء من الدفتر. */
  var CLOUDBK_LAST = 'gm_cloud_backup_last', RESTORE_LOG = 'gm_restore_log', RESTORE_CODE = 'gm_restore_code';
  function cloudbkLast() { try { return JSON.parse(localStorage.getItem(CLOUDBK_LAST) || 'null'); } catch (e) { return null; } }
  function cloudbkSetLast(v) { try { localStorage.setItem(CLOUDBK_LAST, JSON.stringify(v)); } catch (e) { } }
  function restoreLogAdd(v) {
    try { var a = JSON.parse(localStorage.getItem(RESTORE_LOG) || '[]'); a.unshift(v); localStorage.setItem(RESTORE_LOG, JSON.stringify(a.slice(0, 30))); } catch (e) { }
  }
  function restoreCodeSaved() { try { return localStorage.getItem(RESTORE_CODE) || ''; } catch (e) { return ''; } }
  function restoreCodeSet(c) { try { localStorage.setItem(RESTORE_CODE, String(c || '')); } catch (e) { } }
  function restoreCode() { return (SYNC_STATE.companyId || restoreCodeSaved() || '').trim(); }

  /* ---------- كود الاسترجاع السري ----------
     كود عشوائي ٢٤ حرف بيتولد على الجهاز الأساسي. اللي بيطلع للسحابة هو الـhash بس
     (SHA-256)، فمحدش يقدر يقرا الكود من السحابة. التحقق بيحصل بدالة محمية على السحابة. */
  var SECRET_KEY = 'gm_restore_secret', SECRET_STATE = 'gm_restore_secret_state';
  function secretGet() { try { return localStorage.getItem(SECRET_KEY) || ''; } catch (e) { return ''; } }
  function secretState() { try { return localStorage.getItem(SECRET_STATE) || ''; } catch (e) { return ''; } }
  function secretSave(c, st) {
    try { localStorage.setItem(SECRET_KEY, String(c || '')); if (st) localStorage.setItem(SECRET_STATE, String(st)); } catch (e) { }
  }
  var CODE_ALPHA = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  function normCode(c) { return String(c || '').toUpperCase().replace(/[^0-9A-Z]/g, ''); }
  function fmtCode(c) { return normCode(c).replace(/(.{4})/g, '$1-').replace(/-+$/, ''); }
  function newSecretCode() {
    var a = new Uint8Array(24), out = '', i;
    try { (window.crypto || window.msCrypto).getRandomValues(a); }
    catch (e) { for (i = 0; i < 24; i++) a[i] = Math.floor(Math.random() * 256); }
    for (i = 0; i < 24; i++) out += CODE_ALPHA.charAt(a[i] % CODE_ALPHA.length);
    return fmtCode(out);
  }
  function isUuidCode(c) { return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(c || '').trim()); }
  /* SHA-256 خالص جافاسكريبت — بيشتغل حتى لو crypto.subtle مش متاح */
  function sha256Hex(msg) {
    function rr(n, x) { return (x >>> n) | (x << (32 - n)); }
    var K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var s = unescape(encodeURIComponent(String(msg == null ? '' : msg))), bytes = [], i;
    for (i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i));
    var bitLen = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    for (i = 7; i >= 0; i--) bytes.push(Math.floor(bitLen / Math.pow(2, i * 8)) & 0xff);
    var w = new Array(64), t, off;
    for (off = 0; off < bytes.length; off += 64) {
      for (t = 0; t < 16; t++) w[t] = (bytes[off + t * 4] << 24) | (bytes[off + t * 4 + 1] << 16) | (bytes[off + t * 4 + 2] << 8) | bytes[off + t * 4 + 3];
      for (t = 16; t < 64; t++) {
        var s0 = rr(7, w[t - 15]) ^ rr(18, w[t - 15]) ^ (w[t - 15] >>> 3);
        var s1 = rr(17, w[t - 2]) ^ rr(19, w[t - 2]) ^ (w[t - 2] >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (t = 0; t < 64; t++) {
        var S1 = rr(6, e) ^ rr(11, e) ^ rr(25, e), ch = (e & f) ^ (~e & g);
        var t1 = (h + S1 + ch + K[t] + w[t]) | 0;
        var S0 = rr(2, a) ^ rr(13, a) ^ rr(22, a), mj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + mj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    return H.map(function (x) { return ('00000000' + (x >>> 0).toString(16)).slice(-8); }).join('');
  }
  /* تصنيف خطأ السحابة: دالة مش موجودة / صلاحيات / شبكة / غير كده */
  function cloudErrKind(e) {
    var s = String((e && e.message) || e || '');
    if (/PGRST202|Could not find the function|404/i.test(s)) return 'nofn';
    if (/401|403|42501|permission|JWT|row-level/i.test(s)) return 'perm';
    if (/Failed to fetch|NetworkError|network|timeout|abort|load failed/i.test(s)) return 'net';
    return 'other';
  }
  /* أي خطأ جاي من السيرفر لازم يطلع عربي مفهوم — ممنوع JSON خام قدام الكابتن */
  function syncErrAr(e) {
    var m = String((e && (e.message || e.error_description || e.msg)) || e || '');
    var code = (e && (e.code || e.status)) || '';
    if (/code not found|P0001/i.test(m) || String(code) === 'P0001') return 'الكود مش موجود أو اتلغى — اطلب كود جديد من الجهاز الأساسي';
    if (/23505|duplicate key/i.test(m) || String(code) === '409') return 'فيه سجل بنفس الرقم على السيرفر — جرّب تاني وهيتولّد رقم جديد';
    if (/23502|null value in column/i.test(m)) return 'فيه سجل ناقصه رقم تعريف — التعديل اتحفظ على الجهاز وهنعيد المحاولة';
    if (/PGRST205|42P01|does not exist|Could not find the table/i.test(m)) return 'المزامنة محتاجة ضبط — التعديلات محفوظة على الجهاز ومش هتضيع';
    if (/jwt|token|expired/i.test(m)) return 'الجلسة انتهت — هنجددها لوحدنا، جرّب تاني';
    if (/Failed to fetch|NetworkError|network/i.test(m)) return 'السحابة مش بترد — بياناتك محفوظة على الجهاز، جرّب تاني بعد شوية';
    if (/permission|row-level security|42501|401|403/i.test(m)) return 'مش مسموح بالعملية دي على السيرفر';
    if (/^supabase \d+/i.test(m)) return 'حصل خطأ مؤقت — جرّب تاني بعد شوية';
    return 'حصل خطأ — جرّب تاني';
  }
  function cloudErrMsg(e) {
    var k = cloudErrKind(e);
    if (k === 'nofn') return 'الاسترجاع بالكود السري لسه مش مفعّل على السحابة — استخدم كود الدعوة من الجهاز الأساسي (المسار ده شغال).';
    if (k === 'perm') return 'الجهاز مش مسموح له يقرا النسخة — اطلب كود دعوة من الجهاز الأساسي واكتبه في «انضمام بكود».';
    if (k === 'net') return 'السحابة مش بترد — ده مش نتك، ده المشروع نفسه واقف. الكود ماتحققش، وبياناتك على الجهاز زي ما هي. جرّب تاني بعد شوية، ولو فضلت واقفة بلّغ المسؤول.';
    return 'الاسترجاع فشل: ' + syncErrAr(e);
  }
  function cloudReady() { return !!(typeof CLOUDBK !== 'undefined' && SYNC_STATE.tr && SYNC_STATE.companyId); }
  function bookHasData(b) {
    if (!b) return false;
    var ks = ['docs', 'items', 'partners', 'cheques', 'stocktakes', 'fastPartners', 'assets', 'stages'];
    for (var i = 0; i < ks.length; i++) { var a = b[ks[i]]; if (a && a.length) return true; }
    return false;
  }
  /* المستخدمون في الدفتر المسترجع: بنحوّلهم لسجل الدخول على الجهاز (بالـhash، من غير نص صريح) */
  function usersFromBook(book) {
    try {
      var cur = usersList() || [], cid = coActive();
      var next = (book.users || []).map(function (u, i) {
        var prev = null;
        for (var k = 0; k < cur.length; k++) { if (cur[k] && (cur[k].id === u.id || (u.phone && cur[k].phone === u.phone))) { prev = cur[k]; break; } }
        prev = prev || {};
        var rec = { id: u.id || prev.id || GM.uid('u'), name: u.name || prev.name || 'مستخدم', phone: u.phone || '', owner: (u.role === 'admin'), co: {} };
        if (u.pinHash && u.pinSalt) { rec.pinHash = u.pinHash; rec.pinSalt = u.pinSalt; }
        else if (prev.pinHash && prev.pinSalt) { rec.pinHash = prev.pinHash; rec.pinSalt = prev.pinSalt; }
        /* مفيش مسار بيرجّع رقم سري صريح: لو النسخة القديمة فيها pin نص، بيتجاهله
           والمستخدم بيتحول لترحيل عادي أول ما يدخل (migratePinsLocal). */
        rec.co[cid] = (u.role === 'admin') ? 'admin' : (u.role || 'viewer');
        return rec;
      });
      if (!next.length) return 0;
      next[0].owner = true; next[0].co[cid] = 'admin';
      saveUsers(next);
      return next.length;
    } catch (e) { return 0; }
  }
  function cloudBackupNow(loud) {
    if (typeof BACKUP === 'undefined' || typeof CLOUDBK === 'undefined') return Promise.resolve({ error: 'module' });
    if (!cloudReady()) { if (loud) toast('المزامنة مش جاهزة — شغّل النسخة السحابية من كارت المزامنة', true); return Promise.resolve({ error: 'not-ready' }); }
    /* ممنوع ترفع نسخة قبل ما تتأكد إن السحابة اتسحبت — النسخة الفاضية بتمسح الصح */
    if (SYNC_STATE.blocked === 'pull' || SYNC_STATE.blocked === 'conflict') {
      if (loud) toast(SYNC_STATE.blocked === 'conflict' ? 'لازم تحدد الأول: بيانات السحابة ولا بيانات الجهاز — مفيش رفع قبل كده' : 'مش قادر أسحب من السحابة — مفيش رفع نسخة قبل ما السحب يشتغل', true);
      return Promise.resolve({ error: 'blocked' });
    }
    var src = hidePrices() ? sanitize(db) : db;
    var ex = BACKUP.exportBook(src, { label: 'نسخة سحابية يومية', by: (SESSION && (SESSION.name || SESSION.user)) || '' });
    if (ex.error) { if (loud) toast(ex.error, true); return Promise.resolve({ error: ex.error }); }
    var at = new Date().toISOString(), day = CLOUDBK.dayOf(at), tr = SYNC_STATE.tr, cid = SYNC_STATE.companyId;
    var rows = CLOUDBK.rowsFor(cid, at, ex.json, { day: day, meta: { docs: (ex.ok.counts || {}).docs || 0, hashShort: ex.hashShort } });
    var q = 'gm_slices?company_id=eq.' + encodeURIComponent(cid) + '&slice=eq.' + CLOUDBK.SLICE;
    return tr.del(q + '&id=like.' + encodeURIComponent(CLOUDBK.dayPattern(day)))
      .then(function () { return tr.post('gm_slices', rows); })
      .then(function (res) {
        if (!res || !res.ok) throw new Error((res && res.error) || 'الرفع فشل');
        cloudbkSetLast({ at: at, day: day, docs: (ex.ok.counts || {}).docs || 0, hashShort: ex.hashShort, parts: rows.length, code: cid });
        /* الاحتفاظ بآخر ٣٠ يوم بس — القديم بيتشال */
        tr.del(q + '&id=lt.' + encodeURIComponent(CLOUDBK.cutoffDay(at, CLOUDBK.KEEP_DAYS)));
        if (loud) toast('اتعملت نسخة سحابية — ' + GM.fmt((ex.ok.counts || {}).docs || 0) + ' مستند، ' + rows.length + ' جزء');
        if (location.hash === '#/settings') render();
        return { ok: true, parts: rows.length };
      }, function (e) {
        try { if (GM && GM.log && db) GM.log(db, 'فشل النسخة السحابية', String((e && e.message) || e).slice(0, 300)); } catch (eL) { }
        if (loud) toast(SYNC_FAIL_AR, true);
        return { error: String(e.message || e) };
      });
  }
  /* النسخة اليومية اللي ماحصلتش: علامة محلية بتظهر في الإعدادات وفي الشريط */
  function cloudDailyFailMark() {
    try {
      var fk = 'gm_cloud_daily_fail', prevF = JSON.parse(localStorage.getItem(fk) || 'null');
      var todayF = CLOUDBK.dayOf(new Date().toISOString());
      if (!prevF || prevF.day !== todayF) localStorage.setItem(fk, JSON.stringify({ day: todayF, at: new Date().toISOString(), reason: 'cloud-not-ready' }));
    } catch (eDF) { }
  }
  function cloudBackupDaily() {
    try {
      /* السحابة مفتوحة بس مش جاهزة: بنسجل إن النسخة اليومية ماحصلتش، عشان تبان بدل ما تعدي في صمت */
      if (syncOn() && !cloudReady()) cloudDailyFailMark();
      if (!syncOn() || hidePrices() || !cloudReady() || !bookHasData(db)) return;
      var last = cloudbkLast(), today = CLOUDBK.dayOf(new Date().toISOString());
      if (last && last.day === today) return;
      cloudBackupNow(false);
    } catch (e) { }
  }
  /* استرجاع نسخة سحابية. المسارين:
     - كود سري (٢٤ حرف): بيتحقق على السحابة بدالة محمية (gm_restore_fetch) — مش محتاج عضوية.
     - كود شركة (uuid، الطريقة القديمة): بيشتغل بس لو الجهاز عضو في الشركة (كود دعوة + انضمام).
     الرسائل بتفرّق بين: الكود غلط / مش عضو / مفيش نسخة / الشبكة واقعة. */
  function cloudRestoreApply(rows, codeUsed, mapCid) {
    var asm = CLOUDBK.assemble(rows);
    if (asm.error) { toast(asm.error, true); return; }
    var v = BACKUP.validateBackup(asm.ok.json);
    if (v.error) { toast('النسخة مرفوضة — ' + v.error, true); return; }
    var t = v.ok.totals || {}, c = v.ok.counts || {};
    var localHas = bookHasData(db);
    var body = '<p class="muted">' + (v.ok.legacy ? 'نسخة قديمة (دفتر خام من غير بصمة) — ' : 'نسخة ') + esc(CLOUDBK.label(asm.ok.at)) + ' — ' + GM.fmt(c.docs || 0) + ' مستند، ' +
      GM.fmt(c.items || 0) + ' صنف، ' + GM.fmt(c.partners || 0) + ' طرف. بصمة <span dir="ltr">' + esc(asm.ok.hashShort) + '</span>.</p>' +
      (localHas ? '<p class="warnbar" style="margin:8px 0">الجهاز ده فيه بيانات. لو كمّلت، بيانات الجهاز هتتحفظ في نسخة رجوع على المتصفح، والسحابة هي اللي هتبقى المفتوحة.</p>' : '<p class="muted">الجهاز ده فاضي، فالنسخة هتنزل عليه كاملة.</p>') +
      '<p class="muted">الشركة المفتوحة: <b>' + esc(coName(coActive()) || '') + '</b>.</p>';
    confirmBox('استرجاع من السحابة', '', 'استرجاع', function () { }, true);
    var sb = document.querySelector('.sheet-body');
    if (sb) sb.innerHTML = body;
    var okBtn = $('#cOk');
    if (okBtn) okBtn.onclick = function () {
      var res = BACKUP.restoreBook(db, asm.ok.json, { by: (SESSION && (SESSION.name || SESSION.user)) || '', note: 'سحابي ' + asm.ok.day });
      closeModal();
      if (res.error) { toast(res.error, true); return; }
      db = res.book;
      db.meta = db.meta || {};
      db.meta.company = coName(coActive()) || db.meta.company;
      var un = usersFromBook(db);
      restoreCodeSet(codeUsed);
      /* الخريطة بتتربط بمعرّف الشركة على السحابة (مش بالكود السري) عشان المزامنة تكمل صح */
      var mc = String(mapCid || (isUuidCode(codeUsed) ? codeUsed : '') || '').trim();
      if (mc) {
        try { var m = JSON.parse(localStorage.getItem('gm_sync_co_map') || '{}'); m[coActive()] = mc; localStorage.setItem('gm_sync_co_map', JSON.stringify(m)); } catch (e) { }
        SYNC_STATE.companyId = mc;
      }
      if (res.rollback && res.rollback.json) {
        /* ملاحظة: مابنلمسش سطر «آخر نسخة» هنا — ده بيتكتب من النسخ الحقيقية بس،
           عشان مايبانش كأن نسخة نزلت وقت الاسترجاع. */
        /* نسخة رجوع كاملة حقيقية (الدفتر اللي كان على الجهاز قبل الاسترجاع) — مش ميتاداتا */
        try {
          localStorage.setItem('gm_rollback', JSON.stringify({ at: new Date().toISOString(), json: res.rollback.json,
            hashShort: res.rollback.hashShort || '', docs: (res.rollback.counts || {}).docs || 0,
            kind: 'restore', note: 'قبل استرجاع نسخة' }));
        } catch (eR) { try { localStorage.removeItem('gm_rollback'); } catch (e2) { } toast('اتعمل استرجاع، بس مفيش مساحة لنسخة رجوع — نزّل نسخة احتياطية دلوقتي', true); }
      }
      restoreLogAdd({ at: new Date().toISOString(), kind: 'cloud', code: codeUsed, day: asm.ok.day, docs: c.docs || 0, localHad: localHas, users: un });
      save(); render();
      toast('تم استرجاع بيانات الشركة من السحابة — ' + GM.fmt(c.docs || 0) + ' مستند' + (cloudReady() ? '' : ' (النسخة نزلت على الجهاز — شغّل النسخة السحابية من الإعدادات عشان تترفع من هنا)'), !cloudReady());
    };
  }
  function cloudRestore(code) {
    if (!isOwner()) return toast('الاسترجاع من السحابة للمالك بس — ده بيستبدل بيانات الشركة كلها', true);
    if (typeof BACKUP === 'undefined' || typeof CLOUDBK === 'undefined') return toast('موديول النسخ مش محمّل', true);
    var raw = String(code || '').trim();
    if (!raw) return toast('اكتب كود الاسترجاع', true);
    /* الاسترجاع بكود سري بيشتغل قبل ما الجهاز يعمل دخول للسحابة: الدالة gm_restore_fetch
       بتقبل الجهاز المجهول. كده الجهاز الجديد مايعملش شركة فاضية على السيرفر كل مرة. */
    var tr = SYNC_STATE.tr, anonGet = function (q) { return CLOUD.call('/rest/v1/' + q); };
    var anonRpc = function (fn, args) { return CLOUD.call('/rest/v1/rpc/' + encodeURIComponent(fn), { method: 'POST', body: JSON.stringify(args || {}) }); };
    toast('بندوّر على النسخة…');
    if (isUuidCode(raw)) {
      /* كود الشركة هو uuid السيرفر نفسه — بنستخدمه زي ما هو، وممنوع أي معرّف محلي */
      var codeId = String(raw).trim();
      /* كود شركة: لازم الجهاز يكون عضو، وإلا القراءة بترجع صفر صفوف من غير خطأ — وده اللي كان بيضلّل */
      var get = function (q) { return tr ? tr.get(q) : anonGet(q); };
      return get('company_members?company_id=eq.' + encodeURIComponent(raw) + '&select=company_id')
        .then(function (mem) {
          var member = Array.isArray(mem) && mem.length > 0;
          return get('gm_slices?company_id=eq.' + encodeURIComponent(raw) + '&slice=eq.' + CLOUDBK.SLICE + '&order=id.asc&limit=1000')
            .then(function (rows) {
              var list = Array.isArray(rows) ? rows : [];
              if (!list.length) {
                if (!member) return toast('الكود ده كود شركة، والجهاز ده مش عضو فيها. اعمل «كود دعوة» من الجهاز الأساسي، اكتبه في «انضمام بكود»، وبعدها الاسترجاع بيشتغل.', true);
                return toast('الجهاز عضو في الشركة، بس مفيش نسخة سحابية مرفوعة للشركة دي لسه.', true);
              }
              cloudRestoreApply(list, raw);
            });
        }, function (e) { toast(cloudErrMsg(e), true); });
    }
    /* كود سري: بنبعت الـhash بس، والسحابة بترجّع الأجزاء من غير ما تفتح الجدول */
    var hash = sha256Hex(normCode(raw));
    var callRpc = tr ? tr.rpc('gm_restore_fetch', { p_hash: hash }) : anonRpc('gm_restore_fetch', { p_hash: hash });
    return callRpc.then(function (res) {
      var list = Array.isArray(res) ? res : [];
      if (!list.length) return toast('الكود السري غلط أو اتلغى. راجع الكود من الجهاز الأساسي، أو استخدم كود الدعوة.', true);
      cloudRestoreApply(list, raw, list[0] && list[0].company_id);
    }, function (e) { toast(cloudErrMsg(e), true); });
  }
  /* الجهاز الأساسي = الجهاز اللي شغّلت عليه المزامنة وفيه شغل فعلي.
     ده اللي بياخد النسخة اليومية، والكود بتاعه هو اللي بيتكتب على الأجهزة الجديدة. */
  function isPrimaryDevice() {
    try { return !!(syncOn() && cloudReady() && bookHasData(db)); } catch (e) { return false; }
  }
  /* رفع hash الكود السري للسحابة (بيتخزن هناك كـhash بس) */
  function secretPush(code) {
    var c = String(code || secretGet() || '').trim();
    if (!c) return Promise.resolve({ error: 'no-code' });
    return new Promise(function (resolve) {
      withTeam(function (tc) {
        if (tc.error) { secretSave(c, 'pending'); return resolve({ error: tc.error }); }
        tc.tr.rpc('gm_restore_set_code', { p_company: tc.cid, p_hash: sha256Hex(normCode(c)) }).then(function (r) {
          if (r === true || r === 'true' || (r && r.ok === true)) { secretSave(c, 'active'); resolve({ ok: true }); }
          else { secretSave(c, 'pending'); resolve({ error: 'الكود اتخزن على الجهاز، بس السحابة مارجعتش تأكيد' }); }
        }, function (e) { secretSave(c, 'pending'); resolve({ error: cloudErrMsg(e) }); });
      });
    });
  }
  /* نسخة الرجوع الكاملة (الدفتر اللي كان على الجهاز قبل آخر استرجاع) */
  function rollbackInfo() { try { return JSON.parse(localStorage.getItem('gm_rollback') || 'null'); } catch (e) { return null; } }
  function rollbackRestore() {
    var rb = rollbackInfo();
    if (!rb || !rb.json) return toast('مفيش نسخة رجوع محفوظة على الجهاز ده', true);
    confirmBox('رجوع لنسخة ما قبل الاسترجاع', 'هيرجع الدفتر اللي كان على الجهاز قبل آخر استرجاع (' + GM.fmt(rb.docs || 0) + ' مستند).', 'رجوع', function () { }, true);
    var ok = $('#cOk');
    if (ok) ok.onclick = function () {
      var res = BACKUP.restoreBook(db, rb.json, { by: (SESSION && (SESSION.name || SESSION.user)) || '', note: 'رجوع' });
      closeModal();
      if (res.error) return toast(res.error, true);
      db = res.book;
      usersFromBook(db);
      save(); render();
      try { localStorage.removeItem('gm_rollback'); } catch (e) { }
      toast('رجعت نسخة ما قبل الاسترجاع');
    };
  }
  /* أحدث نسخة من الصف قبل ما نعيد رفعه: «حاول تاني» بيرفع اللي في الدفتر دلوقتي،
     مش نسخة قديمة اتسجلت وقت الرفض */
  function syncRowOf(table, id) {
    try {
      var all = (SYNCX && SYNCX.rowsOf) ? SYNCX.rowsOf(db) : null;
      return (all && all[table] && all[table][id]) || null;
    } catch (e) { return null; }
  }
  /* الطابور والصفوف المرفوضة: بنقراها من نفس التخزين حتى لو المزامنة لسه ماشتغلتش في الجلسة دي */
  function syncCtl() {
    if (SYNCX) return SYNCX;
    if (typeof GM_SYNC === 'undefined') return null;
    var cid = '';
    try { cid = cloudCoId() || ''; } catch (e) { cid = ''; }
    if (!cid) return null;
    try { SYNCX = GM_SYNC.create({ storage: localStorage, companyId: cid, rowOf: syncRowOf }); } catch (e) { return null; }
    return SYNCX;
  }
  /* سبب الرفض بجملة عربي واحدة — النص الإنجليزي بيتحفظ تحتها للصورة بس */
  function syncWhy(err) {
    var e = String(err || '');
    if (/23505|duplicate key/i.test(e)) return 'رقم مستند مكرر على السيرفر';
    if (/23502|null value|not-null/i.test(e)) return 'خانة مطلوبة فاضية';
    if (/22P02|invalid input syntax/i.test(e)) return 'تاريخ أو رقم مكتوب بشكل غلط';
    if (/42703|column .* does not exist/i.test(e)) return 'الجدول على السيرفر ناقصه عمود';
    if (/42P01|relation .* does not exist/i.test(e)) return 'الجدول لسه مش موجود على السيرفر';
    return 'السيرفر رفض التعديل';
  }
  /* كارت الإعدادات */
  function cloudBackupCard() {
    /* كود الاسترجاع مفتاح الشركة: غير المالك مابيقراهوش من التخزين أصلاً */
    var last = cloudbkLast(), ready = cloudReady(), sec = isOwner() ? secretGet() : '', secSt = isOwner() ? secretState() : '';
    var secPill = !sec ? '<span class="pill warn">لسه ماتولدش</span>'
      : (secSt === 'active' ? '<span class="pill ok">مفعّل على السحابة</span>' : '<span class="pill warn">مستني التفعيل</span>');
    var sep = 'border-top:1px solid hsl(214 18% 94%);margin-top:12px;padding-top:12px';
    var npFix = [];
    try { npFix = JSON.parse(localStorage.getItem('gm_np_fix:' + coActive()) || '[]') || []; } catch (eNp) { npFix = []; }
    var npBlock = null;
    try { npBlock = JSON.parse(localStorage.getItem('gm_np_block:' + coActive()) || 'null'); } catch (eNB) { npBlock = null; }
    /* فصل النوعين: رقم اتظبط ومحتاج مراجعة، وغير اللي مفيش له رقم خالص ومحتاج تصحيح.
       خلطهم في رقم واحد كان بيقول «محتاج تصحيح» على شغل اتظبط فعلاً. */
    var npEst = npFix.filter(function (x) { return x.kind === 'سعر مُقدّر'; });
    var npMiss = npFix.filter(function (x) { return x.kind !== 'سعر مُقدّر'; });
    return (npBlock ? '<div class="warnbar" style="margin:0 0 10px">الترحيل ماتنفذش لأن مفيش نسخة أمان اتحفظت على الجهاز. <b>شغل الموظف لسه مكانه ومفيش أي حاجة اتغيرت.</b> ابعتلي صورة الرسالة دي وأنا أظبطها.</div>' : '') +
      (npEst.length ? '<div class="warnbar" style="margin:0 0 10px">' + GM.fmt(npEst.length) + ' سعر مُقدّر محتاج مراجعة — الرقم موجود والدفتر متماسك، بس راجع سعر الشراء الحقيقي: ' +
        npEst.slice(0, 3).map(function (x) { return esc((x.no || x.kind || '') + ' — ' + (x.note || '')); }).join(' · ') +
        ' — راجعهم من المستندات.</div>' : '') +
      (function () {
        var hold = null;
        try { hold = localStorage.getItem('gm_np_hold:' + coActive()); } catch (eH2) { hold = null; }
        if (!hold) return '';
        return '<div class="warnbar" style="margin:0 0 10px">الترحيل متوقف بعد «الرجوع لما قبل الترحيل» (' + esc(String(hold).slice(0, 16).replace('T', ' ')) +
          '). شغل الموظف القديم رجع مكانه ومش هيتنقل لوحده. لو عايز تنقله تاني اضغط الزر.</div>' +
          '<div class="qa wrap" style="padding:0 0 10px"><button class="btn" data-act="npRunAgain">شغّل الترحيل تاني</button></div>';
      })() +
      (function () {
        /* الأسعار اللي كتبها البرنامج: المالك هو اللي يأكدها، والبند يفضل أحمر لحد ما يأكد */
        var est = (GM.estPrices ? GM.estPrices(db) : []);
        var ack = Number((db.meta || {}).priceAckCount) || 0;
        var openN = Math.max(0, est.length - ack);
        if (!est.length) return '';
        return '<div class="card"><div class="card-h"><h3>الأسعار المُقدّرة</h3>' +
          (openN ? '<span class="pill rev">' + GM.fmt(openN) + ' محتاج تأكيد</span>' : '<span class="pill ok">كلها متأكدة</span>') + '</div>' +
          '<div style="padding:0 16px 14px"><p class="muted" style="line-height:1.9">' +
          'الأسعار دي كتبها البرنامج لوحده وقت الترحيل، عشان مايفضلش المخزون بتكلفة صفر. ' +
          'الرقم مُقدّر — مش بالضرورة سعر الشراء الحقيقي. راجعها من المستندات، وبعد ما تتأكد اضغط «أكّدت».' +
          '</p>' +
          (openN ? '<div class="qa wrap"><button class="btn primary" data-act="ackPriceEst">أكّدت ' + GM.fmt(openN) + ' سعر مُقدّر</button></div>' : '') +
          '</div></div>';
      })() +
      (npMiss.length ? '<div class="warnbar" style="margin:0 0 10px">' + GM.fmt(npMiss.length) + ' سطر اتنقل من شغل موظف ومفيش له تكلفة معروفة خالص — محتاج تصحيح: ' +
        npMiss.slice(0, 3).map(function (x) { return esc((x.no || x.kind || '') + ' — ' + (x.note || '')); }).join(' · ') +
        ' — راجعهم من المستندات.</div>' : '') +
      (function () {
        /* «محتاج تصحيح»: كل صف السيرفر رفضه، بسبب إيه، وإمتى — وزرار «حاول تاني» */
        var SX = syncCtl();
        var stuck = [];
        try { stuck = (SX && SX.stuckList) ? (SX.stuckList() || []) : []; } catch (eS2) { stuck = []; }
        if (!stuck.length) return '';
        var rows = stuck.slice(-12).reverse().map(function (x) {
          var doc = (x.table === 'documents') ? (db.docs || []).filter(function (d) { return d.id === x.id; })[0] : null;
          var what = doc ? ((KIND[doc.kind] ? KIND[doc.kind].label : doc.kind) + ' ' + (doc.no || '')) : (SYNC_TABLE_AR[x.table] || 'تعديل');
          var when = doc ? dmy(doc.date) : (x.at ? dmy(String(x.at).slice(0, 10)) : '—');
          return '<tr><td>' + esc(what) + '</td><td class="date">' + esc(when) + '</td>' +
            '<td>' + esc(syncWhy(x.error)) +
              '<details class="m-hide" style="margin-top:4px"><summary class="muted" style="font-size:11px;cursor:pointer">تفاصيل للدعم</summary>' +
              '<div class="muted" dir="ltr" style="font-size:10.5px;line-height:1.5;word-break:break-word">' + esc(String(x.error || '').slice(0, 90)) + '</div></details></td>' +
            '<td class="row-act"><button class="btn sm" data-stuck-retry="' + esc(x.table) + '|' + esc(x.id) + '">حاول تاني</button></td></tr>';
        }).join('');
        return '<div class="card"><div class="card-h"><h3>محتاج تصحيح</h3><span class="pill rev">' + GM.fmt(stuck.length) + ' تعديل</span></div>' +
          '<div class="tblwrap"><table class="tbl"><thead><tr><th>التعديل</th><th>التاريخ</th><th>السبب</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
          '<div style="padding:10px 16px 14px"><p class="muted" style="line-height:1.8;margin:0 0 8px">التعديلات دي محفوظة على الجهاز ومش هتضيع، بس السيرفر رفضها. ' +
          'لو المشكلة اتصلحت على السيرفر هترجع تترفع لوحدها، ولو لسه دوس «حاول تاني». ولو فضلت واقفة ابعتلي صورة الرسالة دي وأنا أظبطها.</p>' +
          '<div class="qa wrap"><button class="btn primary" data-stuck-retry-all="1">حاول تاني للكل</button></div></div></div>';
      })() +
      (function () {
        /* النسخة اليومية اللي ماحصلتش: بند صريح في الكارت بدل السكوت */
        var f = null;
        try { f = JSON.parse(localStorage.getItem('gm_cloud_daily_fail') || 'null'); } catch (eDF) { f = null; }
        if (!f || !f.day) return '';
        return '<div class="warnbar" style="margin:0 0 10px">آخر محاولة للنسخة السحابية اليومية كانت <b dir="ltr">' + esc(String(f.day)) + '</b> وماحصلتش، لأن السحابة مش جاهزة. الشغل على الجهاز سليم، بس مفيش نسخة بتطلع بره.</div>';
      })() +
      '<div class="card"><div class="card-h"><h3>النسخة اليومية والاسترجاع</h3>' +
      (isPrimaryDevice() ? '<span class="pill ok">الجهاز الأساسي</span>' : '') +
      (last
        ? (ready
          ? '<span class="pill ok">آخر نسخة <span dir="ltr">' + esc(CLOUDBK.label(last.at)) + '</span></span>'
          : '<span class="pill rev">آخر نسخة <span dir="ltr">' + esc(CLOUDBK.label(last.at)) + '</span> — قديمة، السحابة واقفة</span>')
        : '<span class="pill rev">لسه مفيش نسخة</span>') + '</div>' +
      '<div style="padding:0 16px 14px">' +
      '<p class="muted" style="line-height:1.9"><b>الجهاز الأساسي</b> هو اللي فيه شغلك: عليه بتترفع النسخة اليومية، ومنه بتاخد الكود.</p>' +
      (last ? '<div class="kv"><span>آخر نسخة سحابية</span><b dir="ltr">' + esc(CLOUDBK.label(last.at)) + '</b></div>' +
        '<div class="kv"><span>مستندات النسخة</span><b>' + GM.fmt(last.docs || 0) + '</b></div>' : '') +
      (SYNC_STATE.blocked === 'conflict' ? '<div class="warnbar" style="margin:8px 0">السحابة فيها بيانات، والجهاز ده فيه بيانات كمان. مفيش أي رفع لحد ما تحدد: نسيب بيانات السحابة زي ما هي، ولا نرفع بيانات الجهاز فوقها.</div>' +
        '<div class="qa wrap" style="padding:0 0 8px"><button class="btn" data-act="syncCloudWins">سيب بيانات السحابة (مفيش رفع)</button>' +
        '<button class="btn ghost" data-act="syncLocalWins">ارفع بيانات الجهاز</button></div>' : '') +
      (SYNC_STATE.blocked === 'pull' ? '<div class="warnbar" style="margin:8px 0">مش قادر أسحب من السحابة، فمفيش رفع ولا نسخة سحابية لحد ما النت يرجع.</div>' : '') +
      '<div class="qa wrap" style="padding:8px 0"><button class="btn primary" data-act="cloudBk"' + (ready ? '' : ' disabled') + '>نسخة سحابية الآن</button>' +
      (rollbackInfo() ? '<button class="btn ghost" data-act="rollbackNow">رجوع لنسخة ما قبل الاسترجاع — ' + esc(CLOUDBK.label((rollbackInfo() || {}).at)) + ' (' + GM.fmt((rollbackInfo() || {}).docs || 0) + ' مستند)</button>' : '') + '</div>' +
      (ready ? '' : '<p class="muted" style="color:var(--note-fg)">المزامنة مش شغالة على الجهاز ده. شغّلها من كارت «النسخة الاحتياطية السحابية» تحت الأول.</p>') +

      (isOwner()
        ? '<div style="' + sep + '"><b>١) جهاز جديد — كود دعوة</b>' +
          '<p class="muted" style="line-height:1.85">اعمل كود دعوة هنا، وعلى الجهاز الجديد اكتبه في «انضمام بكود»، وبعدها الاسترجاع بينزل الدفتر كامل.</p>' +
          '<div class="qa wrap"><button class="btn" data-act="inviteDevice">اعمل كود دعوة لجهاز جديد</button></div>' +
          '<div id="invBox"></div>' +
          '<label class="fld" style="margin-top:8px"><span>انضمام بكود الدعوة (على الجهاز الجديد)</span><input id="joinCodeNew" placeholder="كود الدعوة" dir="ltr"></label>' +
          '<div class="qa wrap"><button class="btn" data-act="join">انضمام بكود</button></div></div>' +

          '<div style="' + sep + '"><b>٢) كود استرجاع سري ' + secPill + '</b>' +
          (sec
            ? '<div class="kv"><span>الكود</span><b class="mono" id="rcCode" dir="ltr">' + esc(sec) + '</b></div>' +
              '<div class="qa wrap" style="padding:6px 0"><button class="btn" data-act="copyCode">نسخ الكود</button>' +
              '<button class="btn ghost" data-act="secretPush">تفعيل على السحابة</button>' +
              '<button class="btn ghost" data-act="secretNew">تغيير الكود</button></div>'
            : '<p class="muted" style="line-height:1.85">كود عشوائي ٢٤ حرف، بيتخزن على السحابة كـhash ومحدش يقدر يقراه. تغييره بيلغي القديم.</p>' +
              '<div class="qa wrap"><button class="btn primary" data-act="secretNew">ولّد كود استرجاع سري</button></div>') +
          '</div>' +

          '<div style="' + sep + '"><b>٣) استرجاع على جهاز جديد</b>' +
          '<label class="fld"><span>اكتب الكود (السري أو كود الشركة)</span><input id="rcInput" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" dir="ltr"></label>' +
          '<div class="qa wrap"><button class="btn primary" data-act="cloudRestore">استرجاع من السحابة' + (last ? ' — نسخة ' + esc(CLOUDBK.label(last.at)) : '') + '</button></div></div>'
        /* كود الاسترجاع مفتاح الشركة: مش رقم شغل — مايتعرضش لأي حد غير المالك (ولا حتى المحاسب) */
        : '<div style="' + sep + '"><p class="muted" style="line-height:1.85">النسخة الاحتياطية والاسترجاع وإدارة الأجهزة وكود الاسترجاع <b>للمالك بس</b>. النسخة اليومية بتترفع لوحدها من غير أي إجراء منك.</p></div>') +
      '</div></div>';
  }

  /* النسخة الاحتياطية السحابية: مفتاح واحد بيشغّلها ويطفّيها. الدفتر الأساسي على الجهاز دايمًا. */
  function syncCard() {
    var on = syncOn(), pend = 0;
    try { pend = JSON.parse(localStorage.getItem('gm_sync_queue:' + (SYNC_STATE.companyId || mappedCoId(coActive()))) || '[]').length; } catch (e) { }
    var line;
    if (!on) line = 'البيانات على الجهاز بس. مفيش أي حاجة بتطلع للسحابة.';
    else if (SYNC_STATE.last) line = 'آخر محاولة فيها مشكلة: ' + esc(SYNC_STATE.last);
    else if (pend) line = 'مستني يترفع: ' + pend + ' تعديل.';
    else line = SYNC_STATE.ready ? 'كل التعديلات اترفعت.' : 'جاري التشغيل…';
    return '<div class="card" id="syncCard"><div class="card-h"><h3>النسخة الاحتياطية السحابية</h3>' +
      (isPrimaryDevice() ? '<span class="pill ok">الجهاز الأساسي</span>' : '') + '</div>' +
      /* رسالة واحدة واضحة: النسخ والاسترجاع شغالين، المزامنة بين جهازين لسه تحت التجهيز */
      '<p style="background:var(--hint-bg);color:#123;border:1px solid var(--hint-bd);border-radius:8px;padding:9px 12px;line-height:1.8;' +
      'font-weight:600;margin:0 0 8px;white-space:normal;overflow:visible;box-sizing:border-box">' +
      'النسخ الاحتياطي والاسترجاع بكود الاسترجاع شغالين. المزامنة بين جهازين لسه تحت التجهيز.</p>' +
      '<p class="muted" style="line-height:1.9"><b>شغّل المزامنة على الجهاز اللي فيه شغلك</b> — ده الجهاز الأساسي، وهو اللي بياخد النسخة اليومية.<br>' +
      'على أي جهاز جديد: خد كود الاسترجاع من الجهاز الأساسي، اكتبه في كارت الاسترجاع تحت، ودوس «استرجاع من السحابة».</p>' +
      '<p class="muted"><span class="pill ' + (on ? (SYNC_STATE.last ? 'rev' : 'ok') : 'warn') + '">' + (on ? 'شغالة' : 'مطفية') + '</span> ' + line + '</p>' +
      '<p class="muted">السحابة مرآة للاحتياطي بس. الدفتر الأساسي هو اللي على الجهاز، ومفيش رقم بيتحسب من السحابة.</p>' +
      (syncChoicePending() ? '<div style="margin:10px 0;padding:10px 12px;border:1px solid var(--note-bd);background:var(--note-bg-2);border-radius:8px">' +
        '<p style="margin:0 0 6px;font-weight:700">الجهاز ده فيه بيانات بالفعل</p>' +
        '<p class="muted" style="margin:0 0 8px;line-height:1.8">قبل ما نشغّل النسخة السحابية: تنضم لشركة موجودة بكود الدعوة، ولا ترفع دفتر الجهاز ده كشركة جديدة؟</p>' +
        '<div class="qa wrap"><button class="btn primary" data-act="syncNewCompany">ارفع بيانات الجهاز ده كشركة جديدة</button>' +
        '<button class="btn" data-act="syncJoinHere">انضم لشركتي بكود الدعوة</button></div></div>' : '') +
      '<div class="qa wrap"><button class="btn ' + (on ? 'ghost' : 'primary') + '" data-act="syncToggle">' + (on ? 'إيقاف النسخة السحابية' : 'تشغيل النسخة السحابية') + '</button>' +
      (on ? '<button class="btn" data-act="syncNow">مزامنة دلوقتي</button>' : '') + '</div></div>';
  }
  function cloudCard() {
    var c = CLOUD.cfg(), st = CLOUD.status(), s = CLOUD.ses();
    var tone = st.s === 'on' ? 'ok' : (st.s === 'err' ? 'rev' : 'warn');
    var label = st.s === 'on' ? 'متزامن' : (st.s === 'err' ? 'خطأ' : (st.s === 'pend' ? 'جاري الرفع' : 'غير متصل'));
    return '<div class="card"><div class="card-h"><h3>قاعدة البيانات الأونلاين</h3></div>' +
      '<p class="muted"><span class="pill ' + tone + '">' + label + '</span> ' + esc(st.t) + '</p>' +
      '<label class="fld"><span>Project URL</span><input id="clUrl" dir="ltr" placeholder="https://xxxx.supabase.co" value="' + esc(c.url) + '"></label>' +
      '<label class="fld"><span>anon / publishable key</span><input id="clKey" dir="ltr" placeholder="eyJhbGciOi..." value="' + esc(c.key) + '"></label>' +
      '<div class="qa wrap"><button class="btn" id="clSaveCfg">حفظ الإعدادات</button>' +
      (s ? '<button class="btn primary" id="clSync">مزامنة الآن</button><button class="btn ghost" id="clOut">خروج</button>' : '') +
      '</div>' +
      '<p class="muted">مفيش تسجيل دخول بالإيميل. المزامنة بتشتغل بجلسة الجهاز، والانضمام لشركة بيتعمل بكود الدعوة من كارت «المستخدمون والدعوات».</p>' +
      (s ? '<p class="muted">نسخة البيانات على الجهاز: ' + CLOUD.rev() + '</p>' : '') +
      '<p class="muted">المفتاح ده آمن للنشر لأنه محمي بصلاحيات الصفوف. مفتاح service_role مايتكتبش هنا أبداً.</p>' +
      '</div>';
  }

  /* ---------- modal ---------- */
  var MODAL_TIMER = null;
  /* rel12: المودال بيقفل بنفس النعومة اللي فتح بيها — ومحتوى المودال بيتفضّى بعد الحركة بس */
  function closeModal(now) {
    var m = $('#modal'); if (!m) return;
    document.body.classList.remove('modal-open');
    if (MODAL_TIMER) { clearTimeout(MODAL_TIMER); MODAL_TIMER = null; }
    if (now || !m.classList.contains('open')) { m.classList.remove('open'); m.classList.remove('closing'); m.innerHTML = ''; return; }
    m.classList.remove('open'); m.classList.add('closing');
    MODAL_TIMER = setTimeout(function () {
      MODAL_TIMER = null;
      if (!m.classList.contains('open')) { m.classList.remove('closing'); m.innerHTML = ''; }
    }, 170);
  }
  var LOCKS = {};
  function lockNow(k) { var t = Date.now(); if (LOCKS[k] && t - LOCKS[k] < 1500) return true; LOCKS[k] = t; return false; }
  function wrapTables(root) {
    (root || document).querySelectorAll('table.tbl').forEach(function (t) {
      var par = t.parentElement;
      if (par && par.classList && par.classList.contains('tblwrap')) return;
      var w = document.createElement('div'); w.className = 'tblwrap';
      t.parentNode.insertBefore(w, t); w.appendChild(t);
    });
  }
  function openModal(title, bodyHTML, footHTML, wide) {
    var m = $('#modal');
    if (MODAL_TIMER) { clearTimeout(MODAL_TIMER); MODAL_TIMER = null; }
    m.classList.remove('closing');
    document.body.classList.add('modal-open');
    m.innerHTML = '<div class="sheet' + (wide ? ' wide' : '') + '"><div class="sheet-head"><h3>' + esc(title) + '</h3><button class="icon-btn" data-close>&#10005;</button></div><div class="sheet-body">' + bodyHTML + '</div>' + (footHTML ? '<div class="sheet-foot">' + footHTML + '</div>' : '') + '</div>';
    m.classList.add('open');
    LOCKS = {}; // كل مودال جديد بيبدأ من غير قفل، والقفل بيمنع الدبل كليك جوه نفس المودال
    m.querySelectorAll('[data-close]').forEach(function (b) { b.onclick = closeModal; });
    m.onclick = function (e) { if (e.target === m) closeModal(); };
    wrapTables(m);
    markNegatives(m);
    return m;
  }
  /* «منين؟» — شجرة مصدر الرقم: المستندات والحركات اللي كوّنته */
  function traceOpen(what, id) {
    var t;
    try { t = GM.trace(db, what, id); } catch (e) { return toast('مش قادر أطلع مصدر الرقم ده', true); }
    if (!t || t.error) return toast((t && t.error) || 'مش قادر أطلع مصدر الرقم ده', true);
    var body = '<div style="padding:4px 2px 10px"><div class="muted">' + (t.kind === 'avg' ? 'المتوسط: ' : 'المجموع من المستندات: ') + '<b>' + GM.fmt(t.total) + '</b>' +
      (t.screen != null && Math.abs(Number(t.screen) - Number(t.total)) < 0.005 ? ' — مطابق للشاشة' : (t.screen != null ? ' — الشاشة بتقول ' + GM.fmt(t.screen) : '')) + '</div></div>' +
      (t.groups || []).map(function (g) {
        var rows = (g.rows || []);
        return '<div class="card" style="margin:0 0 8px"><div class="card-h" style="padding:8px 12px"><h3 style="font-size:13px">' + esc(g.label) + '</h3><b>' + GM.fmt(g.subtotal) + '</b></div>' +
          (rows.length ? '<div class="tblwrap"><table class="tbl"><thead><tr><th>المستند</th><th>التاريخ</th><th>البيان</th><th>المبلغ</th></tr></thead><tbody>' +
            rows.map(function (r) {
              return '<tr><td class="mono">' + (r.docId ? '<a href="#" data-view="' + esc(r.docId) + '">' + esc(r.no || '—') + '</a>' : esc(r.no || '—')) + '</td><td class="mono">' + esc(r.date || '') +
                '</td><td>' + esc(r.label || '') + '</td><td>' + GM.fmt(r.amount) + '</td></tr>';
            }).join('') + '</tbody></table></div>' : '<p class="muted" style="padding:8px 12px">مفيش حركات</p>') + '</div>';
      }).join('') +
      (t.note ? '<p class="muted" style="font-size:12px">' + esc(t.note) + '</p>' : '');
    openModal(t.title || 'مصدر الرقم', body, '', true);
  }
  function confirmBox(title, msg, okLabel, cb, danger, raw) {
    /* raw = الرسالة جاهزة ومتأمّنة من الكود نفسه (فيها تنسيق)، مش نص المستخدم */
    openModal(title, '<p class="muted">' + (raw ? msg : esc(msg)) + '</p><label class="fld"><span>السبب (اختياري)</span><input id="cReason" type="text"></label>',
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
      if (lockNow('fOk')) return;
      var data = {};
      $('#frm').querySelectorAll('[name]').forEach(function (i) { data[i.name] = i.value; });
      /* onSubmit بيرجّع false = الفورم يفضل مفتوح والقيم زي ما هي (حارس صلاحية مثلاً).
         وأي رسالة خطأ أثناء الحفظ كمان = الفورم يفضل مفتوح، مش يتقفل ويضيع الإدخال. */
      var errsBefore = TOAST_ERR;
      var keep = onSubmit(data);
      if (keep === false || TOAST_ERR > errsBefore) { LOCKS = {}; return; }
      closeModal();
    };
    var first = $('#frm').querySelector('input,select'); if (first) first.focus();
  }

  /* ---------- data helpers ---------- */
  function item(id) { return db.items.find(function (i) { return i.id === id; }) || { name: '—' }; }
  function partner(id) { return db.partners.find(function (p) { return p.id === id; }) || { name: '—' }; }
  function acc(id) { return db.accounts.find(function (a) { return a.id === id; }) || { name: '—' }; }
  var KIND = {
    purchase: { label: 'أمر شراء' }, grn: { label: 'إذن استلام' },
    sale: { label: 'أمر بيع' }, delivery: { label: 'إذن تسليم' },
    invoice: { label: 'فاتورة' }, receipt: { label: 'تحصيل' },
    payment: { label: 'دفعة مورد' }, expense: { label: 'مصروف' },
    quotation: { label: 'عرض سعر' }, ret: { label: 'مرتجع' },
    transfer: { label: 'تحويل مخزون' }, stocktake: { label: 'جرد' }, damage: { label: 'تالف' },
    production: { label: 'أمر تشغيل' }, prodorder: { label: 'أمر إنتاج' },
    plastics: { label: 'تشغيلة بلاستيك' },
    acctransfer: { label: 'تحويل بين الحسابات' }, opening: { label: 'رصيد افتتاحي' }, income: { label: 'إيراد' }
  };
  var QUOTE_ST_AR = { draft: 'مسودة', sent: 'مرسل', accepted: 'مقبول', rejected: 'مرفوض', expired: 'منتهي', cancelled: 'ملغي', converted: 'محوّل' };
  var QUOTE_ST_CLS = { draft: 'warn', sent: 'info', accepted: 'ok', rejected: 'rev', expired: 'rev', cancelled: 'rev', converted: 'ok' };
  function statusLabel(d) {
    if (d.reversed) return '<span class="pill rev">معكوس</span>';
    if (d.kind === 'quotation') {
      var st = (typeof QUOTES !== 'undefined' && QUOTES.quoteById) ? (function () {
        var q = QUOTES.quoteById(db, d.id);
        return q ? QUOTES.effectiveStatus(q) : (d.status || 'draft');
      })() : (d.status || 'draft');
      return '<span class="pill ' + (QUOTE_ST_CLS[st] || 'warn') + '">' + (QUOTE_ST_AR[st] || st) + '</span>';
    }
    if (d.kind === 'purchase') return d.status === 'received' ? '<span class="pill ok">مستلم</span>' : d.status === 'partial' ? '<span class="pill info">مستلم جزئي</span>' : '<span class="pill warn">مفتوح</span>';
    if (d.kind === 'production') return d.status === 'done' ? '<span class="pill ok">منتهي</span>' : '<span class="pill warn">مفتوح</span>';
    if (d.kind === 'sale') return d.status === 'open' ? '<span class="pill warn">مفتوح</span>' : d.status === 'partial' ? '<span class="pill info">مسلّم جزئي</span>' : d.status === 'delivered' ? '<span class="pill info">مسلّم</span>' : '<span class="pill ok">مفوتر</span>';
    return '<span class="pill ok">مرحّل</span>';
  }
  function custOptions() { return db.partners.filter(function (p) { return p.kind === 'customer'; }).map(function (p) { return { value: p.id, label: p.name }; }); }
  function suppOptions() { return db.partners.filter(function (p) { return p.kind === 'supplier'; }).map(function (p) { return { value: p.id, label: p.name }; }); }
  function itemOptions() { return db.items.map(function (i) { return { value: i.id, label: i.name }; }); }
  function accOptions() { return db.accounts.map(function (a) { return { value: a.id, label: a.name }; }); }

  /* ---------- document builder ---------- */
  function listOf(key, seed) {
    db[key] = db[key] || [];
    (seed || []).forEach(function (v) { v = String(v || '').trim(); if (v && db[key].indexOf(v) < 0) db[key].push(v); });
    return db[key];
  }
  /* إنشاء صنف سريع من أي شاشة (سطر مستند أو عرض سعر). الفاليديشن في مكان واحد:
     مالك بس، اسم مطلوب، سعر الشراء مطلوب وأكبر من صفر، مفيش سالب، ومفيش اسم مكرر */
  function createItemQuick(v) {
    if (!isOwner()) return { error: 'إضافة صنف للمالك بس' };
    var nm = String(v.name || '').trim();
    if (!nm) return { error: 'اسم الصنف مطلوب' };
    var unit = String(v.unit || '').trim() || 'قطعة';
    var buy = moneyVal(v.buy), sell = moneyVal(v.price);
    if (buy < 0 || sell < 0) return { error: 'السعر ماينفعش يكون سالب' };
    if (!(buy > 0)) return { error: 'سعر الشراء مطلوب وأكبر من صفر' };
    var dup = db.items.filter(function (x) { return String(x.name || '').trim() === nm; })[0];
    if (dup) return { ok: dup, dup: true };
    var it2 = { id: GM.uid('i'), code: '', name: nm, unit: unit, cat: 'product', catName: '', min: 0,
      buy: buy, price: sell, cost: 0, types: [], costRows: [], vendors: [], customers: [],
      units: [], lead: 0, terms: '', termDays: 0, moq: 0, waste: null, tax: false };
    db.items.push(it2);
    listOf('units', [unit]);
    GM.log(db, 'إضافة صنف', nm);
    save();
    return { ok: it2 };
  }
  /* ---------- الكتابة اليدوية في خانات الاختيار ----------
     تطبيع الاسم العربي عشان «مورد تجربة» و«مورد تجربـة» يتحسبوا واحد */
  function normAr(x) {
    return String(x || '').replace(/[\u064B-\u065F\u0670\u0640]/g, '')
      .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627').replace(/\u0649/g, '\u064A').replace(/\u0629/g, '\u0647')
      .replace(/\u0624/g, '\u0648').replace(/\u0626/g, '\u064A').replace(/\s+/g, ' ').trim().toLowerCase();
  }
  function lev(a, b) {
    a = String(a); b = String(b);
    if (a === b) return 0;
    var m = a.length, n = b.length, i, j, prev = [], cur = [];
    if (!m) return n; if (!n) return m;
    for (j = 0; j <= n; j++) prev[j] = j;
    for (i = 1; i <= m; i++) {
      cur[0] = i;
      for (j = 1; j <= n; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1));
      }
      prev = cur.slice();
    }
    return prev[n];
  }
  function nearName(names, nm) {
    var t = normAr(nm), best = null;
    if (!t) return null;
    var tt = t.split(' ');
    names.forEach(function (x) {
      var c = normAr(x); if (!c || c === t) return;
      var sc = 1 - lev(c, t) / Math.max(c.length, t.length);
      var ct = c.split(' ');
      var shortT = tt.length <= ct.length ? tt : ct;
      var longT = tt.length <= ct.length ? ct : tt;
      /* كل كلمات الأقصر موجودة في الأطول = نفس الاسم بكلمة زيادة («النور» جوه «شركة النور») */
      var allIn = shortT.every(function (w) { return longT.indexOf(w) >= 0; });
      if (allIn) sc = Math.max(sc, 0.9);
      else if (c.indexOf(t) === 0 || t.indexOf(c) === 0) sc = Math.max(sc, 0.85);   /* بداية واحدة */
      if (!best || sc > best.score) best = { name: x, score: sc };
    });
    return (best && best.score >= 0.75) ? best : null;
  }
  function docBuilder(kind, partnerKind, dir, existing) {
    if (!existing) {
      var hh0 = kind === 'sale' ? '#/sales' : (kind === 'purchase' ? '#/purchases' : '#/quotations');
      if (!canEdit(hh0)) return toast('دورك مابيسمحش بالتسجيل في الشاشة دي', true);
    }
    var opts = partnerKind === 'supplier' ? suppOptions() : custOptions();
    if (!opts.length && !isOwner()) { toast('أضف ' + (partnerKind === 'supplier' ? 'مورد' : 'عميل') + ' أول', true); return; }
    if (!db.items.length) { toast('أضف صنف أول', true); return; }
    function blank(i) {
      var du = GM.defaultUnit(db, i.id, kind);
      return { itemId: i.id, qty: 1, pieces: 0, type: '', unitName: du.name, factor: du.per, price: hidePrices() ? 0 : GM.priceFor(db, i.id, '', kind, $('#dPartner') ? $('#dPartner').value : '') * du.per };
    }
    /* فورم «صنف جديد» جوه السطر نفسه: {idx, name, unit, buy, price} — القيم محفوظة هنا
       عشان لو الصفحة اتعادت رسمها ماتضيعش اللي اتكتب */
    var niDraft = null;
    var pendP = null;   /* طرف جديد اتكتب بالإيد: بيتعمل وقت الحفظ بس */
    var unDraft = null;   /* وحدة جديدة للصنف: {idx, name} */
    var focusIdx = 0;          /* آخر سطر اتلمس — أزرار «آخر الأصناف» بتشتغل عليه */
    var lines = existing
      ? existing.lines.map(function (l) { return { id: l.id, itemId: l.itemId, qty: l.qty, pieces: l.pieces || 0, type: l.type || '', unitName: l.unitName || '', factor: GM.lineFactor(db, l), price: l.price, manual: true }; })
      : [blank(db.items[0])];
    var html = '<label class="fld"><span>' + (partnerKind === 'supplier' ? 'المورد' : 'العميل') + '</span>' +
      '<input id="dPartnerT" list="dPartnerL" autocomplete="off" placeholder="اكتب الاسم — لو جديد اكتبه وهيتعمل لوحده"' +
      ' value="' + esc(((opts.filter(function (o) { return existing && existing.partnerId === o.value; })[0] || opts[0] || {}).label) || '') + '">' +
      '<datalist id="dPartnerL">' + opts.map(function (o) { return '<option value="' + esc(o.label) + '"></option>'; }).join('') + '</datalist>' +
      '<select id="dPartner" style="display:none">' +
      opts.map(function (o) { return '<option value="' + o.value + '"' + (existing && existing.partnerId === o.value ? ' selected' : '') + '>' + esc(o.label) + '</option>'; }).join('') + '</select>' +
      '<div id="dPSug" style="margin-top:6px"></div></label>' +
      '<label class="fld"><span>التاريخ</span><input id="dDate" type="date" value="' + (existing ? existing.date : GM.today()) + '"></label>' +
      ((kind === 'purchase' || kind === 'sale')
        ? '<label class="fld"><span>الدفع</span><select id="dPay">' +
          [['cash', 'نقدي — يتحصّل تلقائي على الخزنة'], ['credit', 'آجل / دفعات — أسجّل التحصيل بإيدي']].map(function (o) {
            var cur = existing ? (existing.payMode || 'cash') : GM.settingsOf(db).defaultPayMode;
            return '<option value="' + o[0] + '"' + (cur === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
          }).join('') + '</select></label>'
        : '') +
      ((kind === 'sale' || kind === 'purchase' || kind === 'quotation')
        ? '<label class="fld"><span>خصم على المستند</span><input id="dDisc" type="number" min="0" step="0.01" value="' + ((existing && Number(existing.extra)) ? Math.abs(Number(existing.extra)) : 0) + '"></label>'
        : '') +
      '<div class="lines" id="dLines"></div>' +
      '<button class="btn ghost sm" id="dAdd">+ سطر</button>' +
      '<div id="dRecent" style="margin-top:8px"></div>' +
      '<div class="tot">الإجمالي بعد الخصم: <b id="dTotal">0</b></div>';
    var ttl = existing ? ('تعديل ' + (KIND[existing.kind] ? KIND[existing.kind].label : 'مستند') + ' ' + existing.no)
      : (kind === 'purchase' ? 'أمر شراء جديد' : (kind === 'quotation' ? 'عرض سعر جديد' : (kind === 'ret' ? 'مرتجع جديد' : 'أمر بيع جديد')));
    openModal(ttl, html,
      '<button class="btn ghost" data-close>إلغاء</button><button class="btn primary" id="dSave">حفظ</button>', true);
    /* الفورم الصغير: اسم + وحدة + سعر شراء + سعر بيع اختياري — كله جوه السطر */
    function niPanel() {
      var d = niDraft;
      var p = el('div', 'ni-box');
      p.style.cssText = 'grid-column:1/-1;margin:2px 0 10px;padding:10px 12px;border:1px dashed var(--border);border-radius:10px;background:#fffdf6';
      p.innerHTML = '<div style="font-size:12px;font-weight:700;margin-bottom:8px">صنف جديد — بيتحفظ في الأصناف، وبيتختار في السطر ده على طول</div>' +
        '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end">' +
        '<label class="fld" style="flex:2;min-width:150px;margin:0"><span>اسم الصنف</span><input id="niName" value="' + esc(d.name) + '" placeholder="مثال: زاوية ٤٠×٤٠"></label>' +
        '<label class="fld" style="flex:1;min-width:90px;margin:0"><span>الوحدة</span><input id="niUnit" value="' + esc(d.unit) + '" placeholder="قطعة"></label>' +
        (hidePrices() ? '' :
          '<label class="fld" style="flex:1;min-width:100px;margin:0"><span>سعر الشراء</span><input id="niBuy" type="number" min="0" step="0.01" value="' + esc(d.buy) + '"></label>' +
          '<label class="fld" style="flex:1;min-width:100px;margin:0"><span>سعر البيع (اختياري)</span><input id="niPrice" type="number" min="0" step="0.01" value="' + esc(d.price) + '"></label>') +
        '<button type="button" class="btn primary sm" id="niSave">حفظ الصنف</button>' +
        '<button type="button" class="btn ghost sm" id="niCancel">إلغاء</button></div>';
      return p;
    }
    /* بيختار الصنف في السطر اللي فتحنا منه الفورم، وبيحط السعر المناسب لنوع المستند */
    function pickNewItem(it2) {
      var l = lines[niDraft.idx];
      if (!l) { niDraft = null; draw(); return; }
      var du = GM.defaultUnit(db, it2.id, kind);
      l.itemId = it2.id; l.unitName = du.name; l.factor = du.per; l.type = '';
      /* المرتجع بياخد سعر البيع لو مرتجع بيع (الطرف عميل)، وسعر الشراء لو مرتجع شراء */
      var isSell = (kind === 'sale' || kind === 'quotation') || (kind === 'ret' && partnerKind !== 'supplier');
      var base = isSell ? (Number(it2.price) || 0) : (Number(it2.buy) || 0);
      l.price = hidePrices() ? 0 : base * (Number(du.per) || 1);
      l.manual = true;
      niDraft = null;
      draw(); total();
    }
    function unPanel() {
      var p = el('div', 'ni-box');
      p.style.cssText = 'grid-column:1/-1;margin:2px 0 10px;padding:10px 12px;border:1px dashed var(--border);border-radius:10px;background:#f6fbff';
      p.innerHTML = '<div style="font-size:12px;font-weight:700;margin-bottom:8px">وحدة جديدة للصنف — بتتسجل بمعامل ١، وتقدر تعدّل المعامل بعدين من شاشة الوحدات</div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end">' +
        '<label class="fld" style="flex:2;min-width:150px;margin:0"><span>اسم الوحدة</span><input id="unName" value="' + esc(unDraft.name) + '" placeholder="مثال: كرتونة"></label>' +
        '<button type="button" class="btn primary sm" id="unSave">حفظ الوحدة</button>' +
        '<button type="button" class="btn ghost sm" id="unCancel">إلغاء</button></div>';
      return p;
    }
    function saveNewUnit() {
      var nm = String((($('#unName') || {}).value) || unDraft.name || '').trim();
      if (!nm) return toast('اكتب اسم الوحدة', true);
      var l = lines[unDraft.idx]; if (!l) { unDraft = null; draw(); return; }
      var it = db.items.filter(function (x) { return x.id === l.itemId; })[0];
      if (!it) return toast('اختار الصنف الأول', true);
      var ex = GM.unitsOf(it).filter(function (u) { return normAr(u.name) === normAr(nm); })[0];
      if (ex) { l.unitName = ex.name; l.factor = ex.per; unDraft = null; draw(); return toast('الوحدة «' + ex.name + '» موجودة بالفعل — اتختارت'); }
      if (!isOwner()) return toast('إضافة وحدة جديدة للمالك بس', true);
      it.units = it.units || [];
      it.units.push({ name: nm, per: 1, use: 'both' });
      listOf('units', [nm]);
      GM.log(db, 'إضافة وحدة من المستند', nm + ' — ' + it.name);
      save();
      l.unitName = nm; l.factor = 1;
      if (!l.manual && !hidePrices()) l.price = GM.priceFor(db, l.itemId, l.type, kind, $('#dPartner') ? $('#dPartner').value : '') * 1;
      unDraft = null; draw();
      toast('اتضافت الوحدة «' + nm + '» بمعامل ١ واتختارت');
    }
    function saveNewItem() {
      var elName = $('#niName'), elUnit = $('#niUnit'), elBuy = $('#niBuy'), elPrice = $('#niPrice');
      var r0 = createItemQuick({
        name: (elName ? elName.value : niDraft.name),
        unit: (elUnit ? elUnit.value : niDraft.unit),
        buy: (elBuy ? elBuy.value : niDraft.buy),
        price: (elPrice ? elPrice.value : niDraft.price)
      });
      if (r0.error) return toast(r0.error, true);
      if (r0.dup) toast('فيه صنف بالاسم ده بالفعل — اخترته في السطر');
      pushRecent(r0.ok.id);
      pickNewItem(r0.ok);
      if (!r0.dup) toast('اتضاف الصنف «' + r0.ok.name + '» واتختار في السطر');
    }
    /* آخر ٥ أصناف استخدمتها — بضغطة واحدة بتحطها في السطر الحالي */
    function recentIds() {
      try { var a = JSON.parse(localStorage.getItem('gm_recent_items') || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
    }
    function pushRecent(id) {
      if (!id) return;
      var r = recentIds().filter(function (x) { return x !== id; });
      r.unshift(id);
      try { localStorage.setItem('gm_recent_items', JSON.stringify(r.slice(0, 5))); } catch (e) { }
    }
    function drawRecent() {
      var box = $('#dRecent'); if (!box) return;
      var ids = recentIds().filter(function (id) { return db.items.some(function (i) { return i.id === id; }); }).slice(0, 5);
      if (!ids.length) { box.innerHTML = ''; return; }
      box.innerHTML = '<span class="muted" style="font-size:11.5px">آخر الأصناف:</span> ' + ids.map(function (id) {
        var i4 = db.items.filter(function (x) { return x.id === id; })[0];
        return '<button type="button" class="btn sm ghost" data-recent="' + id + '" style="margin:2px 3px 0 0;font-size:11.5px;padding:4px 8px">' + esc(i4.name) + '</button>';
      }).join('');
      box.querySelectorAll('[data-recent]').forEach(function (b) {
        b.onclick = function () {
          var id = b.getAttribute('data-recent');
          var l = lines[focusIdx] || lines[0]; if (!l) return;
          var hit = db.items.filter(function (x) { return x.id === id; })[0]; if (!hit) return;
          l.itemId = hit.id; l.manual = false;
          var du = GM.defaultUnit(db, hit.id, kind);
          l.unitName = du.name; l.factor = du.per;
          l.price = hidePrices() ? 0 : GM.priceFor(db, hit.id, l.type, kind, $('#dPartner') ? $('#dPartner').value : '') * du.per;
          pushRecent(hit.id);
          draw();
        };
      });
    }
    function draw() {
      var box = $('#dLines'); box.innerHTML = '';
      lines.forEach(function (l, idx) {
        var row = el('div', 'line');
        row.innerHTML = '<div class="cell item"><span class="lb">الصنف</span>' +
          '<input class="liq" data-i="' + idx + '" list="itL' + idx + '" value="' + esc((db.items.find(function (x) { return x.id === l.itemId; }) || {}).name || '') + '" placeholder="اكتب حروف الصنف" autocomplete="off">' +
          '<datalist id="itL' + idx + '">' + db.items.map(function (i) { return '<option value="' + esc(i.name) + '"></option>'; }).join('') + '</datalist>' +
          (isOwner() ? '<button type="button" class="btn sm ghost" data-newitem="' + idx + '" style="margin-top:4px;width:100%;font-size:11.5px">صنف جديد +</button>' : '') + '</div>' +
          '<div class="cell"><span class="lb">الكمية</span><input data-i="' + idx + '" class="lq" type="number" min="0" step="0.01" value="' + l.qty + '">' +
            (GM.unitsOf(db.items.find(function (x) { return x.id === l.itemId; })).length > 1
              ? '<select data-i="' + idx + '" class="lu" style="width:100%;margin-top:4px;padding:3px 4px;border:1px solid var(--border);border-radius:7px;font-family:inherit;font-size:11.5px;background:#fff">' +
                GM.unitsOf(db.items.find(function (x) { return x.id === l.itemId; })).map(function (u) { return '<option value="' + esc(u.name) + '" data-per="' + u.per + '"' + ((l.unitName || '') === u.name ? ' selected' : '') + '>' + esc(u.name) + '</option>'; }).join('') +
                '</select>'
              : '<div class="muted" style="font-size:11px;margin-top:3px">' + esc((db.items.find(function (x) { return x.id === l.itemId; }) || {}).unit || '') + '</div>') +
            '</div>' +
          (isOwner() ? '<button type="button" class="btn sm ghost" data-newunit="' + idx + '" style="grid-column:1/-1;font-size:11px;padding:3px 6px;margin:0 0 4px">+ وحدة جديدة للصنف</button>' : '') +
          '<div class="cell"><span class="lb">عدد القطع</span><input data-i="' + idx + '" class="lpc" type="number" min="0" step="1" value="' + (l.pieces || 0) + '"></div>' +
          '<div class="cell"><span class="lb">النوع</span><select data-i="' + idx + '" class="lt"><option value="">—</option>' +
            GM.typesOf(db.items.find(function (x) { return x.id === l.itemId; })).map(function (t) { return '<option value="' + esc(t.name) + '"' + (l.type === t.name ? ' selected' : '') + '>' + esc(t.name) + '</option>'; }).join('') + '</select></div>' +
          '<div class="cell price"><span class="lb">السعر</span>' + (hidePrices() ? '<div class="lsum">•••</div>' : '<input data-i="' + idx + '" class="lp" type="number" min="0" step="0.01" value="' + moneyVal(l.price) + '">') + '</div>' +
          '<div class="cell sum"><span class="lb">السعر × الكمية</span><div class="lsum" data-i="' + idx + '">' + (hidePrices() ? '•••' : GM.fmt(l.price) + ' × ' + GM.fmt(l.qty) + ' = ' + GM.fmt(l.price * l.qty)) + '</div></div>' +
          '<button class="icon-btn" data-del="' + idx + '">&#10005;</button>';
        box.appendChild(row);
        if (niDraft && niDraft.idx === idx) box.appendChild(niPanel());
        if (unDraft && unDraft.idx === idx) box.appendChild(unPanel());
      });
      /* اختيار الصنف بالكتابة: بنطابق الاسم بالظبط، ولو مش موجود بنرجّع الاسم القديم ونقولله */
      box.querySelectorAll('.liq').forEach(function (inp) {
        inp.onfocus = function () { focusIdx = +inp.dataset.i; };
        inp.onchange = function () {
          var i3 = +inp.dataset.i, l = lines[i3];
          var nmIn = String(inp.value || '').trim();
          var hit = db.items.filter(function (x) { return String(x.name || '').trim() === nmIn; })[0];
          if (!hit) {
            var near = nearName(db.items.map(function (x) { return x.name; }), nmIn);
            if (nmIn && isOwner() && !near) {
              niDraft = { idx: i3, name: nmIn, unit: '', buy: '', price: '' };
              draw();
              var nf = $('#niName'); if (nf) { nf.focus(); nf.select(); }
              toast('الصنف «' + nmIn + '» مش موجود — كمّل بياناته هنا وهيتحفظ ويتختار على طول');
              return;
            }
            var cur = db.items.filter(function (x) { return x.id === l.itemId; })[0];
            inp.value = cur ? cur.name : '';
            if (nmIn && near) toast('فيه صنف قريب من «' + nmIn + '»: «' + near.name + '» — اختاره من القايمة', true);
            else if (nmIn) toast('الصنف «' + nmIn + '» مش موجود — الإضافة للمالك بس', true);
            return;
          }
          l.itemId = hit.id; l.manual = false;
          var du = GM.defaultUnit(db, hit.id, kind);
          l.unitName = du.name; l.factor = du.per;
          l.price = hidePrices() ? 0 : GM.priceFor(db, hit.id, l.type, kind, $('#dPartner') ? $('#dPartner').value : '') * du.per;
          pushRecent(hit.id);
          draw();
        };
      });
      box.querySelectorAll('.lq').forEach(function (s) { var h = function () { lines[+s.dataset.i].qty = Number(s.value) || 0; total(); }; s.onchange = h; s.oninput = h; });
      box.querySelectorAll('.lpc').forEach(function (s) { s.onchange = function () { lines[+s.dataset.i].pieces = Number(s.value) || 0; }; });
      box.querySelectorAll('.lu').forEach(function (s) {
        s.onchange = function () {
          var l = lines[+s.dataset.i];
          var it = db.items.find(function (x) { return x.id === l.itemId; });
          l.unitName = s.value; l.factor = GM.factorFor(it, s.value);
          if (!l.manual && !hidePrices()) l.price = GM.priceFor(db, l.itemId, l.type, kind, $('#dPartner') ? $('#dPartner').value : '') * l.factor;
          draw();
        };
      });
      box.querySelectorAll('.lt').forEach(function (s) { s.onchange = function () { var l = lines[+s.dataset.i]; l.type = s.value; if (!l.manual) { l.price = hidePrices() ? 0 : GM.priceFor(db, l.itemId, l.type, kind, $('#dPartner') ? $('#dPartner').value : '') * (Number(l.factor) || 1); draw(); } }; });
      box.querySelectorAll('.lp').forEach(function (s) { var h = function () { var l = lines[+s.dataset.i]; l.price = moneyVal(s.value); l.manual = true; total(); }; s.onchange = h; s.oninput = h; });
      box.querySelectorAll('[data-del]').forEach(function (b) { b.onclick = function () { if (lines.length > 1) { lines.splice(+b.dataset.del, 1); draw(); } }; });
      box.querySelectorAll('[data-newitem]').forEach(function (b) {
        b.onclick = function () {
          if (!isOwner()) return toast('إضافة صنف من هنا للمالك بس', true);
          niDraft = { idx: +b.dataset.newitem, name: '', unit: '', buy: '', price: '' };
          draw();
          var f = $('#niName'); if (f) f.focus();
        };
      });
      box.querySelectorAll('[data-newunit]').forEach(function (b) {
        b.onclick = function () {
          if (!isOwner()) return toast('إضافة وحدة جديدة للمالك بس', true);
          unDraft = { idx: +b.dataset.newunit, name: '' };
          draw();
          var f = $('#unName'); if (f) f.focus();
        };
      });
      if (unDraft) {
        var unI = $('#unName'); if (unI) unI.oninput = function () { unDraft.name = unI.value; };
        var unC = $('#unCancel'); if (unC) unC.onclick = function () { unDraft = null; draw(); };
        var unS = $('#unSave'); if (unS) unS.onclick = function () { saveNewUnit(); };
      }
      drawRecent();
      if (niDraft) {
        var keepVal = function (sel, key) { var x = $(sel); if (x) x.oninput = function () { niDraft[key] = x.value; }; };
        keepVal('#niName', 'name'); keepVal('#niUnit', 'unit'); keepVal('#niBuy', 'buy'); keepVal('#niPrice', 'price');
        var cbtn = $('#niCancel'); if (cbtn) cbtn.onclick = function () { niDraft = null; draw(); };
        var sbtn = $('#niSave'); if (sbtn) sbtn.onclick = function () { saveNewItem(); };
      }
      /* الكتابة في خانة المورد/العميل: موجود = يتختار، جديد = يتعمل ويتسجل ويتختار على طول */
      var pT = $('#dPartnerT');
      if (pT && !pT.dataset.bound) {
        pT.dataset.bound = '1';
        var pSug = $('#dPSug');
        var curName = function () { var s = $('#dPartner'); var p = db.partners.filter(function (x) { return x.id === (s ? s.value : ''); })[0]; return p ? p.name : ''; };
        var applyPrice = function () {
          var s = $('#dPartner'); if (!s || hidePrices()) return;
          lines.forEach(function (l) { if (!l.manual) l.price = GM.priceFor(db, l.itemId, l.type, kind, s.value) * (Number(l.factor) || 1); });
          draw();
        };
        var choosePartner = function (id) {
          var s = $('#dPartner'); if (!s) return;
          pendP = null;
          var tmp = s.querySelector('option[value="__new__"]'); if (tmp) tmp.parentNode.removeChild(tmp);
          var o = s.querySelector('option[value="' + id + '"]');
          if (!o) { o = document.createElement('option'); o.value = id; s.appendChild(o); }
          var p = db.partners.filter(function (x) { return x.id === id; })[0];
          o.textContent = p ? p.name : '';
          s.value = id; pT.value = p ? p.name : '';
          if (pSug) pSug.innerHTML = '';
          var dl = $('#dPartnerL');
          if (dl && p && !Array.prototype.some.call(dl.options, function (z) { return z.value === p.name; })) {
            var z2 = document.createElement('option'); z2.value = p.name; dl.appendChild(z2);
          }
          applyPrice();
        };
        /* الاسم الجديد مابيتعملش هنا: بيتسجل مبدئيًا ويتعمل وقت الحفظ — لو المستند اتلغى مفيش طرف */
        var queuePartner = function (nm) {
          pendP = { kind: partnerKind, name: nm };
          var s = $('#dPartner');
          if (s) {
            var o = s.querySelector('option[value="__new__"]');
            if (!o) { o = document.createElement('option'); o.value = '__new__'; s.appendChild(o); }
            o.textContent = nm + ' (جديد — هيتضاف عند الحفظ)';
            s.value = '__new__';
          }
          pT.value = nm;
          if (pSug) pSug.innerHTML = '';
          toast('«' + nm + '» هيتضاف لما تحفظ المستند');
        };
        pT.onchange = function () {
          var nm = String(pT.value || '').trim();
          if (!nm) { pT.value = curName(); if (pSug) pSug.innerHTML = ''; return; }
          var list = db.partners.filter(function (x) { return x.kind === partnerKind; });
          var hit = list.filter(function (x) { return normAr(x.name) === normAr(nm); })[0];
          if (hit) { choosePartner(hit.id); return; }
          if (!isOwner()) { pT.value = curName(); if (pSug) pSug.innerHTML = ''; return toast('«' + nm + '» مش موجود — الإضافة للمالك بس', true); }
          var near = nearName(list.map(function (x) { return x.name; }), nm);
          if (near) {
            var nearP = list.filter(function (x) { return x.name === near.name; })[0];
            if (pSug) pSug.innerHTML = '<div style="border:1px solid var(--note-bd);background:var(--note-bg-2);border-radius:9px;padding:8px 10px;font-size:12px">' +
              'فيه بالفعل «' + esc(near.name) + '» — تقصده؟' +
              '<div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap">' +
              '<button type="button" class="btn sm primary" id="pUseNear">أيوه، اختار «' + esc(near.name) + '»</button>' +
              '<button type="button" class="btn sm ghost" id="pMakeNew">لأ، اعمل جديد «' + esc(nm) + '»</button></div></div>';
            var b1 = $('#pUseNear'); if (b1) b1.onclick = function () { choosePartner(nearP.id); };
            var b2 = $('#pMakeNew'); if (b2) b2.onclick = function () { queuePartner(nm); };
            pT.value = curName();
            return;
          }
          queuePartner(nm);
        };
      }
      var ps = $('#dPartner');
      if (ps && !ps.dataset.bound) {
        ps.dataset.bound = '1';
        ps.onchange = function () {
          if (ps.value !== '__new__') pendP = null;   /* اختار طرف موجود = مفيش طرف جديد */
          if (hidePrices()) return;
          lines.forEach(function (l) { if (!l.manual) l.price = GM.priceFor(db, l.itemId, l.type, kind, ps.value) * (Number(l.factor) || 1); });
          draw();
        };
      }
      total();
    }
    function discNow() {
      var e = $('#dDisc');
      var v = e ? moneyVal(e.value) : 0;
      return v > 0 ? v : 0;
    }
    function total() {
      var gross = lines.reduce(function (s, l) { return s + l.qty * l.price; }, 0);
      var net = gross - discNow();
      var elT = $('#dTotal');
      if (elT) elT.textContent = hidePrices() ? '•••' : GM.money(net);
      if (elT) elT.style.color = (net <= 0 && gross !== 0) ? '#b3261e' : '';
      document.querySelectorAll('#dLines .lsum').forEach(function (e) {
        var l = lines[+e.dataset.i]; if (!l) return;
        e.textContent = hidePrices() ? '•••' : GM.fmt(l.price) + ' × ' + GM.fmt(l.qty) + ' = ' + GM.fmt(l.price * l.qty);
        var f = Number(l.factor) || 1, it = db.items.find(function (x) { return x.id === l.itemId; });
        if (f !== 1 && it && !hidePrices()) {
          var sp = document.createElement('div');
          sp.className = 'muted'; sp.style.fontSize = '11px';
          sp.textContent = 'في المخزون: ' + GM.fmt(l.qty * f) + ' ' + (it.unit || '');
          e.appendChild(sp);
        }
      });
    }
    $('#dAdd').onclick = function () { var last = lines[lines.length - 1]; var it = db.items.find(function (i) { return i.id === (last && last.itemId); }) || db.items[0]; lines.push(blank(it)); draw(); };
    if ($('#dDisc')) $('#dDisc').addEventListener('input', function () { total(); });
    $('#dSave').onclick = function () {
      if (lockNow('dSave')) return;
      var keep = lines.filter(function (l) { return l.qty > 0; }).map(function (l) {
        return { id: l.id, itemId: l.itemId, qty: l.qty, pieces: Number(l.pieces) || 0, type: l.type || '', price: l.price, unitName: l.unitName || '', factor: Number(l.factor) > 0 ? Number(l.factor) : 1 };
      });
      if (!keep.length) { toast('أضف كمية', true); return; }
      var data = { partnerId: $('#dPartner').value, date: $('#dDate').value || GM.today(), lines: keep };
      if ($('#dPay')) data.payMode = $('#dPay').value;
      /* طرف جديد مكتوب بالإيد: بيتعمل دلوقتي بس — ولو المستند اتلغى أو فشل بيتشال */
      var newP = null;
      if (pendP && data.partnerId === '__new__') {
        newP = { id: GM.uid('p'), kind: pendP.kind, name: pendP.name, phone: '' };
        db.partners.push(newP);
        data.partnerId = newP.id;
      }
      var dropNewP = function () {
        if (!newP) return;
        var ix = -1;
        for (var iN = 0; iN < db.partners.length; iN++) { if (db.partners[iN].id === newP.id) { ix = iN; break; } }
        if (ix >= 0) db.partners.splice(ix, 1);
        newP = null;
      };
      var logNewP = function () {
        if (!newP) return;
        GM.log(db, 'إضافة ' + (partnerKind === 'supplier' ? 'مورد' : 'عميل') + ' من المستند', newP.name);
      };
      var discVal = discNow();
      if (existing) {
        /* نفس فحص السطور على مسار التعديل — التعديل كان بيعدّي من غير أي فحص،
           فسعر سالب أو كمية سالبة كانوا بيتحفظوا على أمر قايم. */
        var badEdit = GM.checkLines(data.lines, kind === 'purchase' ? 'purchase' : (kind === 'ret' ? 'return' : 'sale'));
        if (badEdit) { dropNewP(); toast('مش هينفع نحفظ: ' + badEdit, true); return; }
        existing.partnerId = data.partnerId; existing.date = data.date; existing.lines = data.lines;
        if (data.payMode) existing.payMode = data.payMode;
        existing.extra = discVal > 0 ? -discVal : 0;
        existing.netAmt = GM.netTotal(existing);
        if (GM.docTotal(existing) <= 0 && !hidePrices()) {
          existing.extra = 0; existing.netAmt = GM.netTotal(existing);
          dropNewP();
          toast('الإجمالي بعد الخصم صفر أو بالسالب — راجع الخصم والأسعار', true);
          return;
        }
        logNewP();
        GM.log(db, 'تعديل مستند', existing.no);
        save(); closeModal(); render(); toast('تم تعديل ' + existing.no);
        return;
      }
      var d;
      if (kind === 'purchase') d = GM.createPO(db, data);
      else if (kind === 'ret') { var rr = GM.createReturn(db, Object.assign({ dir: dir || 'in' }, data)); if (rr.error) { dropNewP(); toast(rr.error, true); return; } d = rr.ok; }
      else d = GM.createSO(db, data);
      if (d && d.error) { dropNewP(); toast(d.error, true); return; }
      /* الخصم بيتحفظ كـ extra سالب على المستند نفسه، مش موزّع على أسعار السطور —
         عشان سعر البيع المسجل في التقارير يفضل زي ما هو. */
      if (discVal > 0 && d) { d.extra = -discVal; d.netAmt = GM.netTotal(d); }
      if (d && GM.docTotal(d) <= 0 && !hidePrices()) {
        db.docs = db.docs.filter(function (x) { return x.id !== d.id; });
        dropNewP();
        toast('الإجمالي بعد الخصم صفر أو بالسالب — راجع الخصم والأسعار', true);
        return;
      }
      logNewP();
      save(); closeModal(); toast('تم حفظ ' + d.no);
      go(kind === 'purchase' ? '#/purchases' : (kind === 'quotation' ? '#/quotations' : (kind === 'ret' ? '#/returns' : '#/sales')));
    };
    draw();
  }

  /* ---------- actions ---------- */
  function act(fn) { try { var r = fn(); if (r && r.error) { toast(r.error, true); return null; } save(); render(); return r; } catch (e) { toast('خطأ: ' + e.message, true); return null; } }

  function qtyForm(kind, id) {
    var d = db.docs.find(function (x) { return x.id === id; });
    if (!d) return;
    var rows = [];
    (d.lines || []).forEach(function (l) {
      var rem = kind === 'receive' ? GM.poRemaining(l) : (kind === 'deliver' ? GM.soRemaining(l) : GM.soToInvoice(l));
      if (rem > 0) rows.push({ l: l, rem: rem });
    });
    if (!rows.length) { toast(kind === 'invoice' ? 'مفيش كمية لسه ما اتفوترتش' : 'مفيش كمية متبقية', true); return; }
    var fields = rows.map(function (r) {
      var it = item(r.l.itemId);
      var un = GM.lineUnit(db, r.l);
      return { name: 'q_' + r.l.id, label: it.name + (r.l.type ? ' — ' + r.l.type : '') + ' — المتبقي ' + GM.fmt(r.rem) + (un ? ' ' + un : ''), type: 'number', step: '0.01', value: r.rem };
    });
    var ttl = kind === 'receive' ? ('استلام ' + d.no) : (kind === 'deliver' ? ('تسليم ' + d.no) : ('فاتورة ' + d.no));
    formModal(ttl, fields, kind === 'invoice' ? 'إصدار الفاتورة' : 'تأكيد', function (data) {
      var qtys = {};
      rows.forEach(function (r) { qtys[r.l.id] = Number(data['q_' + r.l.id]); });
      if (kind === 'receive') {
        var g = act(function () { return GM.receivePO(db, id, qtys); });
        if (g && !g.error) {
          /* فشل الدفعة التلقائية مايعديش في صمت: بيتقال للمستخدم في نفس اللحظة */
          var gw = g.settleError ? (' — تنبيه: الدفعة التلقائية مرفوضة: ' + g.settleError) : (g.settleNote ? (' — ' + g.settleNote) : '');
          var zcw = (g.zeroCost && g.zeroCost.length) ? (' — ⚠ تكلفة صفر: ' + g.zeroCost.join(' · ') + '. سجّل سعر الشراء عشان التكلفة تبان.') : '';
          toast('استلام ' + g.no + ' — ' + GM.money(GM.docTotal(g)) + gw + zcw, !!g.settleError || !!zcw);
        }
      }
      else if (kind === 'deliver') { var r2 = act(function () { return GM.deliverSO(db, id, qtys); }); if (r2 && r2.ok) toast('تسليم ' + r2.ok.no); }
      else {
        /* فاتورة ضريبية نظامية = بيانات الضريبة كاملة. ساعتها رقم المشتري الضريبي إلزامي.
           أي فاتورة عادية (البيانات ناقصة) مابتتقفلش عشان كده. */
        var stT = GM.settingsOf(db), tiT = GM.taxInfo(db);
        var statutory = tiT.rate != null && String(tiT.regNo || '').trim();
        var buyer = partner(d.partnerId) || {};
        if (statutory && !String(buyer.taxNo || '').trim()) {
          toast('الفاتورة دي فاتورة ضريبية نظامية — لازم رقم التسجيل الضريبي للعميل «' + (buyer.name || '') + '». سجّله من شاشة العملاء والموردين (تعديل) وبعدين أصدر الفاتورة.', true);
          return;
        }
        var r3 = act(function () { return GM.invoiceSO(db, id, qtys); });
        /* تكلفة صفر + سعر بيع = ربح ١٠٠٪: بنوقف ونشرح ونطلب تأكيد صريح */
        if (r3 && r3.needZeroCostOk) {
          var zc = r3.needZeroCostOk;
          confirmBox('ربح ١٠٠٪ — متأكد؟',
            '<div style="background:#fff4e5;border:1px solid #f0b429;border-radius:8px;padding:8px 10px;margin:0 0 8px;line-height:1.9"><b>⚠ تحذير:</b> الأصناف دي تكلفتها في المخزن <b>صفر</b>، فلو فوتّرتها بالسعر ده الربح هيطلع ١٠٠٪ ومش حقيقي:</div>' +
            '<div style="line-height:2">' + zc.map(function (x) { return '• ' + esc(x); }).join('<br>') + '</div>' +
            '<p class="muted" style="margin:10px 0 0">لو ده صح (هدية، عينة، بضاعة قديمة مسجلة من غير تكلفة) كمّل. لو مش صح، سجّل استلام أو أمر تشغيل بتكلفته الأول.</p>',
            'متأكد — أصدر الفاتورة', function () {
              var r4 = act(function () { return GM.invoiceSO(db, id, qtys, { allowZeroCost: true }); });
              if (r4 && r4.ok) { toast('فاتورة ' + r4.ok.no + ' — ' + GM.money(GM.docTotal(r4.ok))); save(); render(); }
            }, false, true);
          /* مهم: مانرجّعش undefined — الفورم بيقفل المودال ويتمسح التحذير قبل ما حد يشوفه */
          return false;
        }
        /* الترقيم بيتقفل بعد أول فاتورة متسلسلة فعلية — من غير ما يتغير أي رقم موجود */
        try {
          if (r3 && r3.ok && String(stT.invPrefix || '').trim() && !stT.invLocked) {
            stT.invLocked = { prefix: String(stT.invPrefix).trim(), start: Number(stT.invStart) || 1, no: r3.ok.no, at: GM.today() };
            GM.log(db, 'قفل ترقيم الفواتير', r3.ok.no + ' — البادئة ' + stT.invLocked.prefix);
            save();
          }
        } catch (eL) { }
        if (r3 && r3.ok) {
          var iw = r3.ok.settleError ? (' — تنبيه: التحصيل التلقائي مرفوض: ' + r3.ok.settleError) : (r3.ok.settleNote ? (' — ' + r3.ok.settleNote) : '');
          toast('فاتورة ' + r3.ok.no + ' — ' + GM.money(GM.docTotal(r3.ok)) + iw, !!r3.ok.settleError);
          waQueue('invoice', r3.ok.partnerId, { name: partner(r3.ok.partnerId).name, no: r3.ok.no, date: r3.ok.date, total: GM.money(GM.docTotal(r3.ok)) });
        }
      }
    });
    /* قيمة الفاتورة قبل الإصدار: الكميات في الفورم × سعر السطر */
    if (kind === 'invoice') {
      var note = document.createElement('div');
      note.className = 'muted';
      note.style.cssText = 'font-size:12.5px;margin:0 0 8px';
      var frmEl = $('#frm');
      if (frmEl && frmEl.parentNode) frmEl.parentNode.insertBefore(note, frmEl);
      var drawInv = function () {
        var t = 0;
        rows.forEach(function (r) {
          var inp = document.querySelector('[name="q_' + r.l.id + '"]');
          var v = inp ? Number(inp.value) || 0 : 0;
          t += v * (Number(r.l.price) || 0);
        });
        note.textContent = hidePrices() ? 'قيمة الفاتورة: •••' : ('قيمة الفاتورة قبل الإصدار: ' + GM.money(t));
      };
      rows.forEach(function (r) {
        var inp = document.querySelector('[name="q_' + r.l.id + '"]');
        if (inp) inp.addEventListener('input', drawInv);
      });
      drawInv();
    }
  }
  function receiveDoc(id) { if (!permCan('approve', 'grn')) return toast(permWhy('approve', 'grn'), true); qtyForm('receive', id); }
  function deliverDoc(id) { if (!permCan('approve', 'delivery')) return toast(permWhy('approve', 'delivery'), true); qtyForm('deliver', id); }
  function invoiceDoc(id) { if (!permCan('add', 'invoice')) return toast(permWhy('add', 'invoice'), true); qtyForm('invoice', id); }
  function docEditable(d) {
    if (!d || d.reversed) return false;
    if (['purchase', 'sale'].indexOf(d.kind) < 0) return false;   /* العروض بتتعدل من شاشتها */
    if (d.status !== 'open') return false;
    if ((d.lines || []).some(function (l) { return (l.delivered || 0) > 0 || (l.received || 0) > 0 || (l.invoiced || 0) > 0; })) return false;
    if (db.docs.some(function (x) { return !x.reversed && x.ref === d.no; })) return false;
    return true;
  }
  function editDoc(id) {
    var d = db.docs.find(function (x) { return x.id === id; });
    if (!d) return;
    /* عرض السعر بيتعدل بشاشته هو: الخصم والصلاحية والملاحظات. المسار القديم
       (createQuotation) كان بيعمل نسخة جديدة من غير أي حاجة من دول. */
    if (d.kind === 'quotation') { quoteForm(d.id); return; }
    if (!docEditable(d)) { toast('المستند ده اترحّلت عليه حركة — اعمل «عكس» بدل التعديل', true); return; }
    docBuilder(d.kind, d.kind === 'purchase' ? 'supplier' : 'customer', null, d);
  }
  function deleteDoc(id) {
    var d = db.docs.find(function (x) { return x.id === id; });
    if (!d) return;
    /* الحذف للمالك بس، ومستندات الشغل اللي الكابتن حددها — الفحص جوه الدالة مش في الزرار */
    if (!isOwner()) return toast('الحذف للمالك بس', true);
    if (!canDelKind(d.kind)) return toast('المستند ده مش من ضمن اللي بيتمسح', true);
    if (d.reversed) return toast('المستند ده متعكس بالفعل', true);
    if (docEditable(d)) {
      confirmBox('حذف ' + d.no, 'المستند لسه مامشاش عليه أي حركة مخزون ولا فلوس، فحذفه مش هيأثر على أي رصيد. يتحذف نهائي؟', 'حذف', function (reason) {
        db.docs = db.docs.filter(function (x) { return x.id !== id; });
        GM.log(db, 'حذف مستند', d.no + (reason ? ' — ' + reason : ''));
        save(); render(); toast('تم حذف ' + d.no);
      }, true);
      return;
    }
    /* مرحّل: بنعكس أثره الأول (مخزون + خزنة/حسابات + أي قيد) وبعدها بيتشال من كل الشاشات.
       المستند بيفضل في سجل الحركة مكتوب عليه «اتحذف» بمين وامتى — قرار الكابتن (ب). */
    var val = '';
    try { val = 'قيمته ' + GM.money(GM.docTotal(d)) + ' هتتشال من الأرصدة، '; } catch (e0) { }
    confirmBox('حذف ' + d.no, 'المستند ده مرحّل وفيه حركة. هنعكس أثره أوتوماتيك: ' + val + 'والمخزون هيرجع زي قبل المستند، وبعدها يختفي من كل الشاشات. الأثر بيفضل في سجل الحركة. متأكد؟', 'حذف وعكس', function (reason) {
      var r = act(function () { return GM.reverseDoc(db, id, reason || 'حذف من المالك'); });
      if (!r) return;
      /* بعد العكس المستند بيتشال من كل الشاشات والقوايم، وسجله بيفضل في سجل الحركة
         بالرقم والقيمة والسبب — قرار الكابتن (ب) */
      var kindAr = (KIND[d.kind] && KIND[d.kind].label) || d.kind;
      var valAr = '';
      try { valAr = ' — قيمته ' + GM.money(GM.docTotal(d)); } catch (e1) { }
      db.docs = db.docs.filter(function (x) { return x.id !== id; });
      GM.log(db, 'حذف مستند مرحّل', kindAr + ' ' + d.no + valAr + ' — اتعكس أثره قبل الحذف' + (reason ? ' — ' + reason : ''));
      save(); render(); toast('اتحذف ' + d.no + ' واتعكس أثره');
    }, true);
  }
  function reverseAsk(id) {
    /* العكس على صلاحية الاعتماد (approve) من المصفوفة — مش على مستوى الشاشة */
    var d = db.docs.find(function (x) { return x.id === id; });
    if (!d) return;
    /* العكس مش مسح: العكس على صلاحية الاعتماد، والمسح لوحده على delete */
    if (!permCan('approve', d.kind)) return toast(permWhy('approve', d.kind), true);
    confirmBox('عكس ' + d.no, 'هيتعمل قيد عكسي ويُحفظ المستند الأصلي. مفيش مسح.', 'تأكيد العكس', function (reason) {
      var r = act(function () { return GM.reverseDoc(db, id, reason); }); if (r) toast('تم العكس');
    }, true);
  }

  /* تحويل عرض سعر لأمر بيع — كل الحساب والتحقق جوه QUOTES.convertToSO */
  function quoteConvert(id) {
    var q = QUOTES.quoteById(db, id);
    if (!q) return toast('عرض السعر مش موجود', true);
    var st = QUOTES.effectiveStatus(q);
    var allowExpired = (st === 'expired');
    var open = (q.lines || []).map(function (l) {
      return { line: l, rem: QUOTES.remainingOf(q, l) };
    }).filter(function (x) { return x.rem > 0; });
    if (!open.length) return toast('مفيش كمية متبقية في العرض ' + q.no, true);
    var doConv = function (picks) {
      var r = qAct(function () {
        return QUOTES.convertToSO(db, id, { lines: picks, allowExpired: allowExpired });
      });
      if (r && r.so) { closeModal(); toast('أمر بيع ' + r.so.no + ' من ' + q.no); }
    };
    /* بند واحد ومفيش تحويل جزئي محتاج: حوّل الكل على طول */
    var multi = open.length > 1 || open.some(function (x) { return (x.line.converted || 0) > 0; });
    if (!multi) { doConv([{ lineId: open[0].line.id, qty: open[0].rem }]); return; }
    var rows = open.map(function (x, i) {
      return '<tr><td>' + esc(x.line.itemName || (item(x.line.itemId) || {}).name || '—') + (x.line.type ? ' — ' + esc(x.line.type) : '') + '</td>' +
        '<td>' + GM.fmt(x.line.qty) + '</td><td>' + GM.fmt(x.rem) + '</td>' +
        '<td><input class="qcv" data-line="' + x.line.id + '" data-rem="' + x.rem + '" type="number" min="0" max="' + x.rem + '" step="0.01" value="' + x.rem + '"></td></tr>';
    }).join('');
    openModal('تحويل ' + q.no + ' لأمر بيع', '<p class="muted" style="margin:0 0 8px">حدد الكمية اللي عايز تحولها لكل بند. الباقي بيفضل في العرض تقدر تحوله بعدين.' +
      (allowExpired ? '<br><b>العرض ده انتهت صلاحيته (' + dmy(q.expiryDate) + ') — التحويل مسموح بالاستثناء.</b>' : '') + '</p>' +
      '<div class="tblwrap"><table class="tbl"><thead><tr><th>الصنف</th><th>الكمية</th><th>المتبقي</th><th>هتحوّل</th></tr></thead><tbody>' + rows + '</tbody></table></div>',
      '<button class="btn ghost" data-close>إلغاء</button><button class="btn" id="qcAll">حوّل الكل</button><button class="btn primary" id="qcPart">حوّل المحدد</button>', true);
    $('#qcAll').onclick = function () { doConv(open.map(function (x) { return { lineId: x.line.id, qty: x.rem }; })); };
    $('#qcPart').onclick = function () {
      var picks = [], bad = '';
      document.querySelectorAll('.qcv').forEach(function (i) {
        var v = Number(i.value) || 0;
        if (v <= 0) return;
        if (v > Number(i.dataset.rem) + 1e-9) { bad = 'الكمية أكبر من المتبقي في بند'; return; }
        picks.push({ lineId: i.dataset.line, qty: v });
      });
      if (bad) return toast(bad, true);
      if (!picks.length) return toast('مفيش كمية محددة للتحويل', true);
      doConv(picks);
    };
  }

  function qSend(id) {
    var q = QUOTES.quoteById(db, id);
    if (!q) return toast('عرض السعر مش موجود', true);
    qAct(function () { return QUOTES.sendQuote(db, q.id); }, 'العرض ' + q.no + ' اتبعت للعميل');
  }
  function qAccept(id) {
    var q = QUOTES.quoteById(db, id);
    if (!q) return;
    if (QUOTES.effectiveStatus(q) === 'expired') {
      confirmBox('قبول عرض منتهي', 'العرض ' + q.no + ' انتهت صلاحيته في ' + q.expiryDate + '. تحب تقبله بالسماح؟', 'اقبله', function () {
        qAct(function () { return QUOTES.acceptQuote(db, q.id, { allowExpired: true }); }, 'العرض ' + q.no + ' اتقبل بعد انتهاء الصلاحية');
      });
      return;
    }
    qAct(function () { return QUOTES.acceptQuote(db, q.id); }, 'العرض ' + q.no + ' اتقبل');
  }
  function qReject(id) {
    var q = QUOTES.quoteById(db, id);
    if (!q) return;
    confirmBox('رفض ' + q.no, 'العرض هيتسجل مرفوض. مفيش مسح.', 'تأكيد الرفض', function (reason) {
      qAct(function () { return QUOTES.rejectQuote(db, q.id, { reason: reason }); }, 'العرض ' + q.no + ' اتسجل مرفوض');
    }, true);
  }
  function qCancel(id) {
    var q = QUOTES.quoteById(db, id);
    if (!q) return;
    confirmBox('إلغاء ' + q.no, 'العرض هيتسجل ملغي. مفيش مسح.', 'تأكيد الإلغاء', function (reason) {
      qAct(function () { return QUOTES.cancelQuote(db, q.id, { reason: reason }); }, 'العرض ' + q.no + ' اتلغى');
    }, true);
  }
  /* ---------- views ---------- */
  var R = {};
  /* ---------- التنبيهات (ALERTS.computeAlerts) ---------- */
  var _alertsCache = { key: '', list: [] };
  var ALERT_CAP = 60;
  function alertsList() {
    if (typeof ALERTS === 'undefined' || !ALERTS || typeof ALERTS.computeAlerts !== 'function') return [];
    /* نفس الدفتر ونفس اليوم → نفس النتيجة: الحساب مش بيتكرر مع كل رسم */
    var key = [ (db.docs || []).length, (db.moves || []).length, (db.items || []).length,
      (db.partners || []).length, (db.cheques || []).length, (db.accounts || []).length,
      (db.docs && db.docs.length ? String(db.docs[db.docs.length - 1].id) : ''), GM.today() ].join('|');
    if (_alertsCache.key === key) return _alertsCache.list;
    var list = [];
    try { list = ALERTS.computeAlerts(db, { today: GM.today() }) || []; } catch (e) { list = []; }
    _alertsCache = { key: key, list: list };
    return list;
  }
  var ALERT_AR = { danger: 'خطر', warn: 'تحذير', info: 'معلومة' };
  var ALERT_CLS = { danger: 'rev', warn: 'warn', info: 'ok' };
  function alertTarget(a) {
    var t = String(a.refType || ''), id = String(a.refId || '');
    if (t === 'item') return { go: '#/items' };
    if (t === 'account') return { go: '#/accounts' };
    if (t === 'partner') {
      var p2 = (db.partners || []).filter(function (x) { return x.id === id; })[0];
      return { go: (p2 && p2.kind === 'supplier') ? '#/suppliers' : '#/customers' };
    }
    if (t === 'cheque') return { go: '#/moves' };
    if (t === 'doc' || t === 'document') return { view: id };
    return { go: '#/reports' };
  }
  /* فشل المزامنة بيظهر هنا كمان، مش في الإعدادات بس — اللي مابيفتحش الإعدادات لازم يعرف */
  function syncFailBanner() {
    var f = null;
    try { f = JSON.parse(localStorage.getItem('gm_sync_fail') || 'null'); } catch (e) { return ''; }
    if (!f || !f.table) return '';
    return '<div class="card" style="border-right:6px solid var(--danger);padding:12px 16px">' +
      '<div><span class="pill rev">مزامنة</span> <b>حاجة مش بتترفع للسحابة دلوقتي.</b></div>' +
      '<div class="muted" style="font-size:12.5px;line-height:1.7;margin-top:4px">التعديلات محفوظة على الجهاز ومش هتضيع. ' +
      'ابعتلي صورة الرسالة دي وأنا أظبطها.</div>' +
      '<div class="qa" style="margin-top:8px"><button class="btn sm ghost" data-go="#/settings">الإعدادات</button></div></div>';
  }
  /* ---------- شريط السحابة الواقفة ----------
     المزامنة مفتوحة على الجهاز، بس السحابة نفسها مش جاهزة (مش بترد أو المشروع واقف).
     في الحالة دي مفيش أي نسخة بتطلع بره الجهاز، ولازم تبان فوق أي شاشة مش مستخبية في الإعدادات. */
  /* البانر بيظهر بس لما محاولة اتصال حقيقية تفشل — مش لمجرد إن المزامنة لسه مابدأتش.
     (كان بيظهر أحمر على شاشة أول ما يفتح، وهو لسه ماجربش يتصل أصلاً.) */
  function cloudIsDown() {
    try {
      if (!syncOn() || cloudReady()) return false;
      var f = null; try { f = JSON.parse(localStorage.getItem('gm_sync_fail') || 'null'); } catch (e2) { f = null; }
      return !!(f && f.table);
    } catch (e) { return false; }
  }
  function cloudDownBar() {
    if (!cloudIsDown()) return '';
    /* آخر نسخة بتتحسب من مسار النسخ السحابي الشغال دلوقتي (gm_cloud_backup_last) وبس،
       وللشركة المفتوحة نفسها — مش من أي أثر سابه مسار قديم اتشال. */
    var last = null;
    try { last = cloudbkLast(); } catch (e) { last = null; }
    try {
      var curCo = SYNC_STATE.companyId || mappedCoId(coActive());
      if (last && last.code && curCo && last.code !== curCo) last = null;
    } catch (e2) { }
    var when = last
      ? ('آخر نسخة سحابية ناجحة للشركة دي كانت <b dir="ltr">' + esc(CLOUDBK.label(last.at)) + '</b> — أي شغل بعد التاريخ ده على الجهاز بس.')
      : 'ومفيش نسخة سحابية اتسجلت من الجهاز ده للشركة دي.';
    /* على شاشة الإعدادات نفسها: مفيش معنى نبعتله لنفس الشاشة. بنوّديه على الكارت وننوّره. */
    var here = (location.hash === '#/settings');
    var action = here
      ? '<button class="btn sm" data-act="goCloudCard" style="margin-top:6px">وريني كارت النسخة السحابية</button>'
      : '<a href="#/settings" data-go="#/settings" style="color:inherit;text-decoration:underline;font-weight:700">افتح الإعدادات</a>';
    return '<div class="warnbar" id="cloudDownBar" style="margin:0 0 12px;background:#fff1f1;border:1px solid #e6b3b3;color:#8a1c1c;line-height:1.9">' +
      '<b>السحابة مش شغالة دلوقتي.</b> شغلك محفوظ على الجهاز ده ومش هيضيع، بس مفيش نسخة بتطلع بره، ومفيش مزامنة بين الأجهزة. ' +
      when + ' ' + action + '</div>';
  }
  R.alerts = function () {
    var all = alertsList();
    var shown = all.slice(0, ALERT_CAP);
    var n = function (lv) { return all.filter(function (x) { return x.level === lv; }).length; };
    return '<div class="page-head"><div><h1>التنبيهات</h1><p class="muted">' + GM.fmt(all.length) + ' تنبيه — ' +
      GM.fmt(n('danger')) + ' خطر، ' + GM.fmt(n('warn')) + ' تحذير، ' + GM.fmt(n('info')) + ' معلومة</p></div>' +
      '<div class="qa"><button class="btn" data-act="alertsRefresh">حدّث</button></div></div>' +
      syncFailBanner() +
      (!syncOn() ? '<div class="card" style="border-right:6px solid var(--note-fg);padding:12px 16px"><div><span class="pill warn">النسخ على النت</span> <b>النسخ على النت واقف.</b></div>' +
        '<div class="muted" style="font-size:12.5px;line-height:1.7;margin-top:4px">بياناتك على الجهاز ومحفوظة. النسخ الاحتياطي على النت مش شغال دلوقتي.</div></div>' : '') +
      (all.length ? '<div class="card" style="padding:6px 0">' + shown.map(function (a) {
        var tg = alertTarget(a);
        return '<div style="display:flex;gap:10px;justify-content:space-between;align-items:flex-start;padding:10px 14px;border-bottom:1px solid hsl(214 18% 95%)">' +
          '<div style="min-width:0"><span class="pill ' + (ALERT_CLS[a.level] || 'warn') + '">' + (ALERT_AR[a.level] || a.level) + '</span> ' +
          '<b>' + esc(a.title || '') + '</b><div class="muted" style="font-size:12.5px;line-height:1.7;margin-top:3px">' + esc(a.detail || '') + '</div></div>' +
          (tg.view ? '<button class="btn sm ghost" data-view="' + esc(tg.view) + '">افتح</button>'
                   : '<button class="btn sm ghost" data-go="' + esc(tg.go) + '">روح للشاشة</button>') +
          '</div>';
      }).join('') + '</div>' +
      (all.length > shown.length ? '<p class="muted" style="padding:8px 4px">بيظهر أول ' + GM.fmt(shown.length) + ' تنبيه من ' + GM.fmt(all.length) + ' — ظبّط اللي فوقهم وهما هيقلّوا.</p>' : '')
        : '<div class="card"><p class="empty">مفيش تنبيهات دلوقتي — كل حاجة تحت السيطرة.</p></div>');
  };
  /* كارت صغير على الداشبورد: العدد وأعلى ٣ */
  function alertsCard() {
    var all = alertsList();
    if (!all.length) return '<div class="card"><div class="card-h"><h3>التنبيهات</h3><span class="pill ok">مفيش</span></div>' +
      '<div style="padding:0 16px 14px"><p class="muted">مفيش حاجة محتاجة تصرف النهاردة.</p></div></div>';
    var top = all.slice(0, 3);
    var dg = all.filter(function (x) { return x.level === 'danger'; }).length;
    return '<div class="card"><div class="card-h"><h3>التنبيهات</h3>' +
      '<span class="pill ' + (dg ? 'rev' : 'warn') + '">' + GM.fmt(all.length) + ' تنبيه</span></div>' +
      '<div style="padding:0 16px 12px">' + top.map(function (a) {
        var tg = alertTarget(a);
        return '<div style="display:flex;gap:8px;justify-content:space-between;align-items:center;padding:7px 0;border-bottom:1px solid hsl(214 18% 95%)">' +
          '<div style="min-width:0"><span class="pill ' + (ALERT_CLS[a.level] || 'warn') + '">' + (ALERT_AR[a.level] || a.level) + '</span> ' +
          '<b style="font-size:13px">' + esc(a.title || '') + '</b></div>' +
          (tg.view ? '<button class="btn sm ghost" data-view="' + esc(tg.view) + '">افتح</button>'
                   : '<button class="btn sm ghost" data-go="' + esc(tg.go) + '">روح</button>') + '</div>';
      }).join('') +
      '<div class="qa wrap" style="padding:8px 0 0"><button class="btn" data-go="#/alerts">كل التنبيهات</button></div></div></div>';
  }

  /* ---------- الموديولات: صورة كاملة للبرنامج ---------- */
  var MODULES_INFO = [
    { id: 'sales', name: 'المبيعات', files: ['app.js (أوامر البيع/التسليم/الفواتير/المرتجعات)', 'quotes.js'],
      screens: ['#/sales', '#/deliveries', '#/invoices', '#/quotations', '#/returns'], kinds: ['sale', 'delivery', 'invoice', 'quotation', 'ret'] },
    { id: 'purchases', name: 'المشتريات', files: ['app.js (أوامر الشراء/إذن الاستلام)'],
      screens: ['#/purchases', '#/grn'], kinds: ['purchase', 'grn'] },
    { id: 'stock', name: 'المخزون', files: ['logic.js (الحركات والتقييم)', 'stocktake.js'],
      screens: ['#/items', '#/warehouses', '#/transfer', '#/stocktake', '#/damage', '#/movements'], kinds: ['transfer', 'stocktake', 'damage'] },
    { id: 'production', name: 'الإنتاج', files: ['app.js (أوامر التشغيل والمراحل)'],
      screens: ['#/prodorders', '#/production', '#/stages', '#/labor', '#/prodreports'], kinds: ['production'] },
    { id: 'finance', name: 'الحسابات والفلوس', files: ['logic.js (الأرصدة)', 'cheques.js', 'aging.js'],
      screens: ['#/accounts', '#/collect', '#/pay', '#/acctransfer', '#/expenses', '#/assets', '#/moves', '#/reconcile'],
      kinds: ['receipt', 'payment', 'expense', 'acctransfer', 'asset'] },
    { id: 'partners', name: 'الشركاء', files: ['app.js (شاشات الشراكة والقسمة)'],
      screens: ['#/partnerCalc', '#/ghoneimShare', '#/partnerAcc'], kinds: ['paDeal'] },
    { id: 'reports', name: 'التقارير', files: ['app.js (التقارير واليومية)', 'aging.js'],
      screens: ['#/reports', '#/dayreport', '#/insights', '#/truecost'], kinds: [] },
    { id: 'alerts', name: 'التنبيهات', files: ['alerts.js', 'audit.js'],
      screens: ['#/alerts', '#/auditcheck'], kinds: [] },
    { id: 'users', name: 'المستخدمون والصلاحيات', files: ['users.js', 'roles.js', 'perm.js', 'rolefix.js'],
      screens: ['#/users', '#/roles'], kinds: [] },
    { id: 'sync', name: 'المزامنة والنسخ الاحتياطي', files: ['sync.js', 'backup.js', 'cloudbackup.js'],
      screens: ['#/settings', '#/conflicts'], kinds: [], status: 'تحت التجهيز', note: 'النسخ والاسترجاع شغالين، والتعارضات ليها شاشة. المزامنة بين جهازين لسه تحت التجربة.' },
    { id: 'plastics', name: 'البلاستيك', files: ['plastics.js (الحساب والتشغيلات والتوزيع)', 'plastics-screen.js (الشاشة)'],
      screens: ['#/plastics', '#/plastics/runs', '#/plastics/mould', '#/plastics/partners'], kinds: ['plastics'],
      note: 'شركة البلاستيك بدفتر لوحدها: تصنيع عند الغير، تكلفة المفتاح، وتوزيع الربح.' },
    { id: 'print', name: 'الطباعة والإكسل', files: ['app.js (printDoc / xlsx)'],
      screens: ['كل شاشة مستند'], kinds: [] }
  ];
  function moduleStats(m) {
    var docs = (db.docs || []).filter(function (d) { return m.kinds.indexOf(d.kind) >= 0; });
    var last = '';
    docs.forEach(function (d) { if (String(d.date || '') > last) last = String(d.date || ''); });
    return { count: docs.length, last: last };
  }
  R.modules = function () {
    var rows = MODULES_INFO.map(function (m) {
      var st = moduleStats(m);
      var ready = m.status !== 'تحت التجهيز';
      /* كل موديول شغال ليه زرار بيوديك لشاشته فعلاً — الموديول اللي مفيش له مسار بيبان «تحت التجهيز» */
      var first = (m.screens || [])[0] || '';
      var openBtn = (ready && first && /^#\//.test(first))
        ? '<button class="btn sm" data-go="' + first + '">افتح</button>' : '';
      return '<tr><td><b>' + esc(m.name) + '</b><div class="muted" style="font-size:11.5px">' + esc(m.screens.join(' · ')) +
        (m.note ? '<br>' + esc(m.note) : '') + '</div></td>' +
        '<td><span class="pill ' + (ready ? 'ok' : 'warn') + '">' + esc(m.status || 'شغال') + '</span></td>' +
        '<td>' + (m.kinds.length ? GM.fmt(st.count) + ' مستند' : '—') + '</td>' +
        '<td class="date">' + (st.last ? dmy(st.last) : '—') + '</td>' +
        '<td class="row-act">' + openBtn + '</td></tr>';
    }).join('');
    return '<div class="page-head"><div><h1>الموديولات</h1><p class="muted">البرنامج مقسّم لموديولات — وكل واحد بملفاته وشاشاته</p></div></div>' +
      '<div class="card"><table class="tbl"><thead><tr><th>الموديول</th><th>الحالة</th><th>الحركة في الدفتر</th><th>آخر نشاط</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="muted" style="padding:6px 4px">الملفات المسؤولة عن كل موديول مكتوبة في MODULES.md في الريبو.</p>';
  };

  /* الرئيسية: ٦ أزرار كبيرة للحاجات اليومية، والباقي جوّه «كل الشاشات» */
  /* شريط تبديل الشركات: ظاهر في لوحة التحكم على طول، وبيشتغل مهما كان عدد الشركات.
     القايمة بتتفتح في مودال فيه بحث، والشركة المفتوحة معلّمة. */
  function coSwitchBar() {
    var list = myCompanies() || [];
    var cur = coName(coActive()) || (db.meta && db.meta.company) || 'الشركة';
    return '<button type="button" class="co-switch" data-act="coSwitch">' +
      '<span class="co-sw-ic">🏢</span>' +
      '<span class="co-sw-tx"><b>' + esc(cur) + '</b><i>' + GM.fmt(list.length) + ' شركة — دوس تبدّل</i></span>' +
      '<span class="co-sw-go">تبديل ›</span></button>';
  }
  function coSwitchModal() {
    var list = myCompanies() || [], cur = coActive();
    if (!list.length) return toast('مفيش شركات على الجهاز', true);
    var rows = function (q) {
      var f = list.filter(function (c) { return !q || String(c.name || '').indexOf(q) >= 0; });
      if (!f.length) return '<p class="empty">مفيش شركة بالاسم ده</p>';
      return '<div class="co-list">' + f.map(function (c) {
        return '<button type="button" class="co-row' + (c.id === cur ? ' on' : '') + '" data-act="coPick" data-co="' + esc(c.id) + '">' +
          '<span>' + esc(c.name || c.id) + '</span>' + (c.id === cur ? '<i class="pill ok">مفتوحة</i>' : '<i class="muted">افتح ›</i>') + '</button>';
      }).join('') + '</div>';
    };
    var m = openModal('تبديل الشركة', '<label class="fld"><span>دوّر على شركة</span><input id="coSearch" placeholder="اكتب اسم الشركة" autocomplete="off"></label><div id="coListBox">' + rows('') + '</div>',
      '<button class="btn" data-close>تمام</button>');
    var inp = m && m.querySelector('#coSearch'), box = m && m.querySelector('#coListBox');
    if (inp && box) inp.addEventListener('input', function () { box.innerHTML = rows(String(inp.value || '').trim()); });
  }
  function quick6() {
    var list = [
      ['#/sales/new', 'بيع', '🧾', permCan('add', 'sale')],
      ['#/purchases/new', 'شراء', '📦', permCan('add', 'purchase')],
      ['#/invoices', 'فاتورة', '🧮', true],
      ['#/collect', 'تحصيل', '💰', !hidePrices()],
      ['#/items', 'مخزون', '🏭', true],
      ['#/reports', 'تقارير', '📊', true]
    ].filter(function (x) { return x[3]; });
    if (!list.length) return '';
    return '<div class="quick6">' + list.map(function (x) {
      return '<button class="q6" data-go="' + x[0] + '"><span class="q6i">' + x[2] + '</span><b>' + x[1] + '</b></button>';
    }).join('') + '<button class="q6 all" data-go="#/modules"><span class="q6i">⋯</span><b>كل الشاشات</b></button></div>';
  }
  R.dashboard = function () {
    var k = GM.kpis(db, db.meta.startDate, '9999-12-31');
    var cards = [
      ['مستحقات العملاء', k.custDue, 'blue', '#/customers'], ['مستحقات الموردين', k.suppDue, 'amber', '#/suppliers'],
      ['أرصدة عملاء دائنة (علينا)', k.custCredit, 'amber', '#/customers'], ['أرصدة موردين دائنة (لينا)', k.suppCredit, 'blue', '#/suppliers'],
      ['أرصدة الخزائن', k.cash, 'green', '#/accounts', 'account'], ['أرصدة البنوك', k.bank, 'slate', '#/accounts', 'account'],
      ['تقييم المخزون', k.stock, 'violet', '#/movements', 'stock'], ['مبيعات الفترة', k.sales, 'blue', '#/sales'],
      ['تحصيلات الفترة', k.collections, 'green', '#/collect'], ['مصروفات الفترة', k.expenses, 'red', '#/expenses'],
      ['إجمالي المشتريات', (db.docs || []).reduce(function (s2, d) { return (!d.reversed && d.kind === 'grn') ? s2 + GM.docTotal(d) : s2; }, 0), 'amber', '#/grn']
    ];
    var low = db.items.filter(function (i) { var lv0 = Number(i.min) || 0; return lv0 > 0 && GM.available(db, i.id) <= lv0; });
    var negAcc = db.accounts.filter(function (a) { return GM.accountBalance(db, a.id) < -0.009; });
    return '<div class="page-head"><div><h1>لوحة تحكم ' + esc(db.meta.company) + '</h1><p class="muted">من ' + db.meta.startDate + ' لحد النهارده</p></div>' +
      '<div class="qa">' + (isOwner() ? '<button class="btn primary" data-act="fullbackup">نسخة كاملة</button>' : '') +
      (permCan('add', 'sale') ? '<button class="btn primary" data-go="#/sales/new">+ طلب بيع</button>' : '') +
      (permCan('add', 'purchase') ? '<button class="btn" data-go="#/purchases/new">+ أمر شراء</button>' : '') +
      (hidePrices() ? '' : '<button class="btn" data-act="receipt">+ تحصيل</button><button class="btn" data-act="payment">+ دفع</button>') +
      (hidePrices() ? '<button class="btn primary" data-act="empExport">تنزيل شغلي للمحاسب</button>' : '') + '</div></div>' +
      coSwitchBar() + quick6() +
      '<div class="kpis">' + cards.map(function (c) {
        return '<div class="kpi click ' + c[2] + '" data-go="' + c[3] + '" title="' + c[0] + '"><span>' + c[0] + '</span><b>' + (hidePrices() ? '•••' : GM.fmt(c[1])) + '</b><i>ج.م ›</i>' +
          (c[4] && !hidePrices() ? '<div style="margin-top:6px"><button class="btn sm ghost" style="padding:3px 8px;font-size:11px" data-trace="' + c[4] + '">منين؟</button></div>' : '') + '</div>';
      }).join('') + '</div>' +
      (negAcc.length && !hidePrices() ? '<div class="warnbar">تنبيه: ' + negAcc.map(function (a) { return esc(a.name) + ' ' + GM.fmt(GM.accountBalance(db, a.id)); }).join(' — ') + ' ج.م بالسالب. غالباً مصروف أو دفعة اتسجلت قبل الرصيد الافتتاحي — راجع «الحسابات والأرصدة».</div>' : '') +
      '<div class="kpis small">' +
      '<div class="kpi click" data-go="#/sales"><span>أوامر بيع مفتوحة</span><b>' + k.openSO + '</b><i>›</i></div>' +
      '<div class="kpi click" data-go="#/purchases"><span>أوامر شراء مفتوحة</span><b>' + k.openPO + '</b><i>›</i></div>' +
      '<div class="kpi click" data-go="#/items"><span>أصناف تحت الحد</span><b>' + low.length + '</b><i>›</i></div>' +
      '<div class="kpi click" data-go="#/items"><span>أصناف</span><b>' + db.items.length + '</b><i>›</i></div></div>' +
      ((!hidePrices() && otherStockValue() > 0) ? '<p class="muted" style="font-size:11.5px;margin:8px 0 0;line-height:1.7">قيمة المخزون ' + GM.fmt(k.stock) + ' ج.م — منها <a href="#/otherstock">' + GM.fmt(otherStockValue()) + ' ج.م عند الغير</a>، وفي مخازنك ' + GM.fmt(k.stock - otherStockValue()) + ' ج.م.</p>' : '') +
      alertsCard() +
      '<div class="card"><div class="card-h"><h3>تنبيهات المخزون</h3></div>' +
      (low.length ? '<div class="tblwrap"><table class="tbl"><thead><tr><th>الصنف</th><th>الرصيد</th><th>الحد</th></tr></thead><tbody>' +
        low.map(function (i) { return '<tr><td>' + esc(i.name) + '</td><td>' + GM.fmt(GM.physical(db, i.id)) + '</td><td>' + GM.fmt(i.min || 0) + '</td></tr>'; }).join('') + '</tbody></table>'
        : '<p class="empty">لا توجد أصناف تحت الحد حالياً</p>') + '</div>';
  };
  R.items = function () { return itemsScreen('product'); };
  R.consumables = function () { return itemsScreen('consumable'); };
  var ITQ = { q: '', cat: '', unit: '', attn: false };
  window.GM_FILT = function (k, v) {
    if (k === 'attn') ITQ.attn = !!v; else ITQ[k] = v || '';
    var rows = document.querySelectorAll('#itemsTbl tbody tr'), shown = 0;
    rows.forEach(function (tr) {
      var ok = true;
      if (ITQ.q && (tr.getAttribute('data-nm') || '').indexOf(ITQ.q) < 0) ok = false;
      if (ITQ.cat && tr.getAttribute('data-cat') !== ITQ.cat) ok = false;
      if (ITQ.unit && tr.getAttribute('data-unit') !== ITQ.unit) ok = false;
      if (ITQ.attn && tr.getAttribute('data-attn') !== '1') ok = false;
      tr.style.display = ok ? '' : 'none';
      if (ok) shown++;
    });
    var c = document.querySelector('#itCount'); if (c) c.textContent = shown;
    var e = document.querySelector('#itEmpty'); if (e) e.style.display = shown ? 'none' : 'block';
  };
  /* أصناف البداية اللي هو سمّاها — زر، مش كتابة فوق اللي هو عمله */
  var START_ITEMS = [
    { catName: 'حامل أواني زهر', names: ['حامل أواني ناردي', 'حامل أواني يونيفرسال', 'حامل أواني الألمانية', 'حامل أواني الإيطالية', 'حامل أواني الفرنسية'] },
    { catName: 'بلاستيك', names: ['مفتاح بوتاجاز بلاستيك'] }
  ];
  function seedStart() {
    var all = [];
    START_ITEMS.forEach(function (g) { g.names.forEach(function (n) { all.push({ name: n, catName: g.catName }); }); });
    var have = db.items.map(function (i) { return String(i.name || '').trim(); });
    var add = all.filter(function (x) { return have.indexOf(x.name) < 0; });
    var skip = all.length - add.length;
    if (!add.length) return toast('الأصناف دي كلها موجودة بالفعل', true);
    confirmBox('إضافة أصناف البداية',
      'هيتضاف ' + add.length + ' صنف لشركة ' + (coName(coActive()) || '') + '، الوحدة «قطعة»، من غير أي أسعار — الأسعار إنت اللي تكتبها.' +
      (skip ? ' وفيه ' + skip + ' صنف موجودين بالفعل ومش هيتلمسوا.' : ''), 'إضافة', function () {
        add.forEach(function (x) {
          db.items.push({ id: GM.uid('i'), name: x.name, code: '', unit: 'قطعة', catName: x.catName, buy: 0, price: 0, min: 0, cost: 0, cat: 'product', types: [] });
        });
        listOf('units', ['قطعة']);
        listOf('cats', add.map(function (x) { return x.catName; }));
        GM.log(db, 'إضافة أصناف البداية', add.length + ' صنف');
        save(); render();
        toast('اتضاف ' + add.length + ' صنف في ' + (coName(coActive()) || ''));
      });
  }
  function bulkAdd() {
    var html = '<label class="fld"><span>كل سطر صنف: الاسم، الكود، الوحدة، التصنيف، سعر الشراء، سعر البيع</span>' +
      '<textarea id="bulkTa" rows="8" style="width:100%;font-family:inherit;font-size:13px;padding:10px;border:1px solid var(--border);border-radius:10px;line-height:1.9" placeholder="مثال (الفاصلة أو Tab بين الأعمدة):&#10;اسم الصنف, CODE, كرتونة, تصنيف, 40, 60"></textarea></label>' +
      '<p class="muted" style="font-size:11.5px;line-height:1.7">الصق من إكسل على طول. الأعمدة اللي تسيبها فاضية بتتحسب صفر، وأي سطر من غير اسم بيتخطى.</p>';
    openModal('إضافة أصناف بالجملة', html, '<button class="btn ghost" data-close>إلغاء</button><button class="btn primary" id="bulkOk">إضافة</button>', true);
    $('#bulkOk').onclick = function () {
      var lines = ($('#bulkTa').value || '').split(/\r?\n/), add = 0, skip = 0;
      lines.forEach(function (ln) {
        if (!ln.trim()) return;
        var f = ln.split(/\t|,/).map(function (x) { return String(x || '').trim(); });
        var nm = f[0] || '';
        if (!nm) { skip++; return; }
        db.items.push({ id: GM.uid('i'), name: nm, code: f[1] || '', unit: f[2] || '', catName: f[3] || '',
          buy: Number(f[4]) || 0, price: Number(f[5]) || 0, min: 0, cost: 0, cat: 'product', types: [] });
        listOf('units', [f[2]]); listOf('cats', [f[3]]);
        add++;
      });
      if (!add) return toast('مفيش سطور فيها اسم', true);
      GM.log(db, 'إضافة أصناف بالجملة', add + ' صنف');
      save(); closeModal(); render();
      toast('اتضاف ' + add + ' صنف' + (skip ? ' — اتخطى ' + skip + ' سطر' : ''));
    };
  }
  function itemsScreen(cat) {
    var list = db.items.filter(function (i) { return (i.cat || 'product') === cat; });
    var hp = hidePrices();
    var head = '<th class="m-hide">الكود</th><th style="width:100%">الصنف</th><th class="m-hide">التصنيف</th><th class="m-hide">الرصيد</th><th class="m-hide">محجوز</th><th>متاح</th>' +
      (hp ? '' : '<th>سعر الشراء</th><th>سعر البيع</th><th class="m-hide">متوسط التكلفة (FIFO)</th><th class="m-hide">تكلفتي</th><th class="m-hide">القيمة</th>') + '<th></th>';
    var rows = list.map(function (i) {
      var isSet = GM.isSet(i);
      var rawSets = !!GM.settingsOf(db).decSets;
      /* نفس دالة التصدير: قيمة سطر الطقم صفر لأنها محسوبة في سطور مكوّناته */
      var rv = GM.rowValue(db, i.id, { rawSets: rawSets });
      var ph = rv.qty;
      var r = isSet ? GM.setReserved(db, i.id) : GM.reserved(db, i.id);
      var c = rv.unitCost;
      var leftTxt = isSet && !rawSets ? GM.setLeftover(db, i.id).map(function (x) { return GM.fmt(x.qty) + ' ' + esc(x.name); }).join(' + ') : '';
      var subStyle = 'display:block;font-size:10.5px;color:var(--muted);line-height:1.45';
      var recipeTxt = isSet ? '<span style="' + subStyle + '">' + i.recipe.map(function (x) { var ci = db.items.find(function (y) { return y.id === x.itemId; }); return GM.fmt(x.qty) + ' ' + esc(ci ? ci.name : '?'); }).join(' + ') + '</span>' + (leftTxt ? '<span style="' + subStyle + '">فاضل: ' + leftTxt + '</span>' : '') : '';
      var avail0 = GM.available(db, i.id), mn0 = Number(i.min || 0);
      var attnNow = (mn0 > 0 && avail0 <= mn0) || avail0 < 0 || ((i.buy || 0) > 0 && (i.price || 0) > 0 && (i.price || 0) < (i.buy || 0)) ? '1' : '0';
      return '<tr data-nm="' + esc(((i.name || '') + ' ' + (i.code || '')).toLowerCase()) + '" data-cat="' + esc(i.catName || '') + '" data-unit="' + esc(i.unit || '') + '" data-attn="' + attnNow + '"><td class="mono m-hide">' + esc(i.code || '') + '</td><td data-edit-item="' + i.id + '" style="cursor:pointer"><b>' + esc(i.name) + '</b>' + (isSet ? ' <span class="pill info">طقم</span>' : '') + (!isSet && i.unit ? ' <span class="muted">' + esc(i.unit) + '</span>' : '') + recipeTxt + '</td>' +
        '<td class="m-hide">' + esc(i.catName || '—') + '</td><td class="m-hide">' + GM.fmt(ph) + '</td><td class="m-hide">' + GM.fmt(r) + '</td><td class="' + (ph - r < 0 ? 'neg' : '') + '">' + GM.fmt(Math.max(0, ph - r)) + '</td>' +
        (hp ? '' : '<td>' + (isSet ? GM.fmt(GM.setRecipeBuy(db, i.id)) + '<span class="muted" style="font-size:10.5px">*</span>' : GM.fmt(i.buy || 0)) + '</td><td><b>' + GM.fmt(isSet ? GM.priceFor(db, i.id, '', 'sale') : (i.price || 0)) + '</b>' + (isSet && i.priceMode !== 'fixed' ? '<span class="muted" style="font-size:10.5px">*</span>' : '') + '</td><td class="m-hide">' + GM.fmt(c) + '</td><td class="m-hide">' + ((i.costRows || []).length ? GM.fmt((i.costRows || []).reduce(function (t2, r2) { return t2 + (Number(r2.amount) || 0); }, 0)) : '—') + '</td><td class="m-hide">' + GM.fmt(rv.value) + (rv.inComponents ? '<span style="' + subStyle + '">محسوب في مكوّناته</span>' : '') + '</td>') +
        '<td class="row-act"><button class="btn sm ghost" data-trace="stock" data-trace-id="' + i.id + '">منين؟</button><button class="btn sm primary only-mobile" style="padding:6px 7px" data-edit-item="' + i.id + '" title="تعديل">✎</button><span class="desk-only"><button class="icon-btn" data-edit-item="' + i.id + '">✎</button></span></td></tr>';
    });
    var catsNow = [], unitsNow = [];
    list.forEach(function (i) { if (i.catName && catsNow.indexOf(i.catName) < 0) catsNow.push(i.catName); if (i.unit && unitsNow.indexOf(i.unit) < 0) unitsNow.push(i.unit); });
    catsNow.sort(); unitsNow.sort();
    var filterBar = list.length ? '<div class="card" style="margin-bottom:10px"><div style="padding:10px 12px">' +
      '<input id="itQ" oninput="GM_FILT(\'q\',this.value.toLowerCase())" placeholder="دور بالاسم أو الكود" style="width:100%;padding:9px 12px;border:1px solid var(--border);border-radius:10px;font-family:inherit;font-size:14px">' +
      '<div class="qa wrap" style="margin-top:8px">' +
      '<select onchange="GM_FILT(\'cat\',this.value)" style="padding:8px 10px;border:1px solid var(--border);border-radius:10px;font-family:inherit;font-size:13px;background:#fff"><option value="">كل التصنيفات</option>' +
      catsNow.map(function (c) { return '<option value="' + esc(c) + '">' + esc(c) + '</option>'; }).join('') + '</select>' +
      '<select onchange="GM_FILT(\'unit\',this.value)" style="padding:8px 10px;border:1px solid var(--border);border-radius:10px;font-family:inherit;font-size:13px;background:#fff"><option value="">كل الوحدات</option>' +
      unitsNow.map(function (u) { return '<option value="' + esc(u) + '">' + esc(u) + '</option>'; }).join('') + '</select>' +
      '<button class="btn sm" onclick="this.classList.toggle(\'on\');GM_FILT(\'attn\',this.classList.contains(\'on\'))">محتاج انتباه</button>' +
      '</div><p class="muted" style="font-size:11.5px;margin:6px 0 0">ظاهر <b id="itCount">' + list.length + '</b> من ' + list.length + ' صنف</p></div></div>' : '';
    var title = cat === 'consumable' ? 'المستهلكات' : 'المنتجات';
      var setNote = (!hp && list.some(function (i) { return GM.isSet(i); })) ? '<p class="muted" style="font-size:10.5px;line-height:1.6;margin:0;padding:8px 12px 10px;border-top:1px solid hsl(214 18% 94%)">* الطقم: سعر الشراء = مجموع أسعار شراء مكوناته، وسعر البيع محسوب من مكوناته (إلا لو حطيت له سعر ثابت). وعمود «القيمة» في سطر الطقم صفر لأن قيمته محسوبة في سطور مكوناته — كده مجموع العمود يساوي قيمة المخزون الحقيقية.</p>' : '';
      return '<div class="page-head"><div><h1>' + title + '</h1><p class="muted">' + list.length + ' صنف</p></div>' +
      '<div class="qa"><button class="btn primary" data-act="newItem' + (cat === 'consumable' ? 'C' : '') + '">+ صنف</button><button class="btn" data-act="bulkAdd">+ بالجملة</button><button class="btn ghost" data-act="seedStart">أصناف البداية</button>' + (cat === 'consumable' ? '' : '<button class="btn" data-act="newSet">+ طقم</button>') + '</div></div>' +
      filterBar +
      '<div class="card">' + (list.length ? '<table class="tbl" id="itemsTbl"><thead><tr>' + head + '</tr></thead><tbody>' + rows.join('') + '</tbody></table>' + setNote
        : '<p class="empty">مفيش أصناف هنا. اضغط «+ صنف».</p>') + '</div>' +
      '<p class="empty" id="itEmpty" style="display:none">مفيش صنف مطابق للفلتر.</p>';
  }
  /* بيانات الطرف: الرقم الضريبي والعنوان اختياريين — بيظهروا في الفاتورة الضريبية بس */
  function partnerForm(pid) {
    var p = pid ? db.partners.filter(function (x) { return x.id === pid; })[0] : null;
    formModal(p ? ('تعديل ' + p.name) : 'طرف جديد', [
      { name: 'name', label: 'الاسم', value: p ? p.name : '' },
      { name: 'kind', label: 'النوع', type: 'select', value: p ? p.kind : 'customer', options: [{ value: 'customer', label: 'عميل' }, { value: 'supplier', label: 'مورد' }] },
      { name: 'phone', label: 'الهاتف', value: p ? (p.phone || '') : '' },
      { name: 'taxNo', label: 'الرقم الضريبي (اختياري — للفاتورة الضريبية)', value: p ? (p.taxNo || '') : '' },
      { name: 'addr', label: 'العنوان (اختياري)', value: p ? (p.addr || '') : '' }
    ], 'حفظ', function (d) {
      var nm = String(d.name || '').trim();
      if (!nm) return toast('الاسم مطلوب', true);
      if (p) {
        p.name = nm; p.kind = d.kind || p.kind; p.phone = String(d.phone || '').trim();
        p.taxNo = String(d.taxNo || '').trim(); p.addr = String(d.addr || '').trim();
        GM.log(db, 'تعديل طرف', nm + (p.taxNo ? ' — ضريبي ' + p.taxNo : ''));
        save(); render(); toast('اتحفظت بيانات ' + nm);
      } else {
        db.partners.push({ id: GM.uid('p'), kind: d.kind, name: nm, phone: String(d.phone || '').trim(),
          taxNo: String(d.taxNo || '').trim(), addr: String(d.addr || '').trim() });
        GM.log(db, 'إضافة طرف', nm); save(); render(); toast('تمت الإضافة');
      }
    });
  }
  R.partners = function () {
    return '<div class="page-head"><div><h1>العملاء والموردين</h1></div><div class="qa">' + (permCan('add', 'partner') ? '<button class="btn primary" data-act="newPartner">+ جديد</button>' : '') + '</div></div>' +
      '<div class="card">' + (db.partners.length ? '<table class="tbl"><thead><tr><th>الاسم</th><th>النوع</th><th>الهاتف</th><th>الرصيد</th><th></th></tr></thead><tbody>' +
        db.partners.map(function (p) {
          var b = GM.partnerBalance(db, p.id);
          return '<tr><td><b>' + esc(p.name) + '</b></td><td>' + (p.kind === 'customer' ? 'عميل' : 'مورد') + '</td><td class="mono">' + esc(p.phone || '') + '</td><td class="' + (b < 0 && !hidePrices() ? 'neg' : '') + '">' + balText(b) + '</td>' +
            '<td class="row-act"><button class="btn sm ghost" data-trace="partner" data-trace-id="' + p.id + '">منين؟</button>' +
            (isOwner() ? '<button class="btn sm ghost" data-edit-partner="' + p.id + '">تعديل</button>' +
              '<button class="btn sm ghost" data-partner-del="' + p.id + '">حذف</button>' : '') + '</td></tr>';
        }).join('') + '</tbody></table>' : '<p class="empty">مفيش عملاء أو موردين.</p>') + '</div>';
  };
  function docList(kind, title, actionsFn, newLink) {
    var docs = db.docs.filter(function (d) { return d.kind === kind; }).slice().reverse();
    /* عمود الفلوس بيتشال خالص لدور «من غير أسعار» — مش بيتطبع مخفي، مفيش عمود */
    var hpL = hidePrices();
    return '<div class="page-head"><div><h1>' + title + '</h1><p class="muted">' + docs.length + ' مستند</p></div><div class="qa">' + (newLink && permCan('add', kind) ? '<button class="btn primary" data-go="' + newLink + '">+ جديد</button>' : '') + '</div></div>' +
      '<div class="card">' + (docs.length ? '<table class="tbl"><thead><tr><th>الرقم</th><th>التاريخ</th><th>' + (kind === 'purchase' ? 'المورد' : 'العميل') + '</th>' + (hpL ? '' : '<th>الإجمالي</th>') + '<th>الحالة</th><th></th></tr></thead><tbody>' +
        docs.map(function (d) {
          return '<tr><td class="mono">' + esc(d.no) + '</td><td class="date m-hide">' + dmy(d.date) + '</td><td>' + esc(partner(d.partnerId).name) + '</td>' + (hpL ? '' : '<td><b>' + money2(GM.docTotal(d)) + '</b></td>') + '<td class="m-hide">' + statusLabel(d) + '</td>' +
            '<td class="row-act"><button class="btn sm primary only-mobile" data-view="' + d.id + '">إجراءات</button><span class="desk-only">' +
              '<button class="btn sm ghost" data-view="' + d.id + '">تفاصيل</button>' +
              '<button class="btn sm ghost" data-print="' + d.id + '">طباعة</button>' +
              (docEditable(d) && permCan('edit', kind) ? '<button class="btn sm ghost" data-edit-doc="' + d.id + '">تعديل</button>' : '') +
              (docEditable(d) && permCan('delete', kind) ? '<button class="btn sm ghost" data-del-doc="' + d.id + '">حذف</button>' : '') +
              (d.reversed ? '' : actionsFn(d)) + '</span></td></tr>';
        }).join('') + '</tbody></table>' : '<p class="empty">مفيش مستندات.</p>') + '</div>';
  }
  R.purchases = function () {
    return docList('purchase', 'أوامر الشراء', function (d) {
      if (d.status === 'open' || d.status === 'partial') return '<button class="btn sm" data-recv="' + d.id + '">' + (d.status === 'partial' ? 'استلام الباقي' : 'استلام') + '</button>';
      return revBtn(d);
    }, '#/purchases/new');
  };
  R.sales = function () {
    return docList('sale', 'أوامر البيع', function (d) {
      var b = '';
      if (d.status !== 'invoiced') b += '<button class="btn sm" data-dlv="' + d.id + '">تسليم</button>';
      if (d.status !== 'invoiced') b += '<button class="btn sm ghost" data-inv="' + d.id + '">فاتورة</button>';
      if (d.status === 'open') b += revBtn(d);
      return b;
    }, '#/sales/new');
  };
  R.invoices = function () {
    return docList('invoice', 'الفواتير', function (d) {
      return '<button class="btn sm" data-collect="' + d.id + '">تحصيل</button><button class="btn sm ghost" data-rev="' + d.id + '">عكس</button>' +
        (canDelKind(d.kind) ? '<button class="btn sm danger" data-del-doc="' + d.id + '">حذف</button>' : '');
    }, null);
  };
  R.finance = function () {
    var moves = db.docs.filter(function (d) { return ['receipt', 'payment', 'expense', 'income', 'opening'].indexOf(d.kind) >= 0; }).slice().reverse();
    return '<div class="page-head"><div><h1>الخزنة والبنوك</h1></div><div class="qa"><button class="btn primary" data-act="receipt">+ تحصيل</button><button class="btn" data-act="payment">+ دفع</button><button class="btn" data-act="expense">+ مصروف</button></div></div>' +
      '<div class="kpis">' + db.accounts.map(function (a) {
        return '<div class="kpi ' + (a.kind === 'cash' ? 'green' : 'slate') + '"><span>' + esc(a.name) + '</span><b>' + GM.fmt(GM.accountBalance(db, a.id)) + '</b><i>ج.م</i></div>';
      }).join('') + '<div class="kpi"><span>+ حساب</span><b><button class="btn sm" data-act="newAcc">إضافة</button></b></div></div>' +
      '<div class="card"><div class="card-h"><h3>الحركات المالية</h3></div>' + (moves.length ? '<table class="tbl"><thead><tr><th>الرقم</th><th>النوع</th><th>التاريخ</th><th>الطرف</th><th>المبلغ</th><th></th></tr></thead><tbody>' +
        moves.map(function (d) {
          return '<tr><td class="mono">' + esc(d.no) + '</td><td>' + KIND[d.kind].label + '</td><td>' + dmy(d.date) + '</td><td>' + esc(d.partnerId ? partner(d.partnerId).name : (d.note || (d.kind === 'opening' ? 'رصيد افتتاحي' : '—'))) + '</td><td><b>' + GM.fmt(docAmount(d)) + '</b></td>' +
            '<td class="row-act">' + (d.reversed ? '<span class="pill rev">معكوس</span>' : revBtn(d)) + '</td></tr>';
        }).join('') + '</tbody></table>' : '<p class="empty">مفيش حركات.</p>') + '</div>';
  };
  R.docs = function () {
    var docs = db.docs.slice().reverse();
    return '<div class="page-head"><div><h1>كل المستندات</h1><p class="muted">' + docs.length + ' مستند</p></div></div>' +
      '<div class="card">' + (docs.length ? '<table class="tbl"><thead><tr><th>الرقم</th><th>النوع</th><th>التاريخ</th><th>الطرف</th><th>الإجمالي</th><th>الحالة</th><th></th></tr></thead><tbody>' +
        docs.map(function (d) {
          return '<tr><td class="mono">' + esc(d.no) + '</td><td>' + (KIND[d.kind] ? KIND[d.kind].label : d.kind) + '</td><td>' + dmy(d.date) + '</td><td>' + esc(d.partnerId ? partner(d.partnerId).name : '—') + '</td><td>' + money2(docAmount(d)) + '</td><td>' + statusLabel(d) + ((d.needsPrice || (GM.needsCorrection && GM.needsCorrection(d))) ? ' <span class="pill rev">محتاج تصحيح</span>' : '') + '</td><td class="row-act"><button class="btn sm ghost" data-view="' + d.id + '">تفاصيل</button>' +
            '<button class="btn sm ghost" data-print="' + d.id + '">طباعة</button>' +
            (docEditable(d) ? '<button class="btn sm ghost" data-edit-doc="' + d.id + '">تعديل</button><button class="btn sm ghost" data-del-doc="' + d.id + '">حذف</button>' : '') +
            (d.reversed ? '<span class="pill rev">معكوس</span>' : revBtn(d)) + '</td></tr>';
        }).join('') + '</tbody></table>' : '<p class="empty">مفيش مستندات.</p>') + '</div>';
  };
  /* ---------- حاسبة ربح الشريك ---------- */
  var PC = null;
  function pcDefaults() {
    /* قاعدة الكابتن بنفسه: ٥٠٪ شريك / ٢٥٪ غنيم شخصي / ٢٥٪ غنيم ميتل، والخسارة على غنيم. */
    return { capital: 0, itemId: '', buyPer: 0, profitPer: 0, allInPer: 0, sellPer: 0, capitalCoversLabour: false,
      sharePct: 50, lossPct: 0, captainPct: 25, companyPct: 25, splitSet: false };
  }
  function pcState() {
    if (!PC) {
      PC = pcDefaults();
      var st = GM.settingsOf(db);
      if (st.pc && typeof st.pc === 'object') {
        Object.keys(PC).forEach(function (k) { if (st.pc[k] != null) PC[k] = st.pc[k]; });
        if (st.pc.labourPer != null && st.pc.allInPer == null) PC.allInPer = st.pc.labourPer;
      }
      if (!(PC.extras instanceof Array)) PC.extras = [];
      /* مفيش أي ترحيل لنسب محفوظة: اللي الكابتن ظبطه بإيده بيفضل زي ما هو بالحرف.
         بس لو الدفتر فيه نسب غير الافتراضي القديم (٥٠/٢٥)، الحاسبة السريعة بتعرضها زي ما هي
         بدل ما تفترض إنه مالمسهاش. */
      if (st.pc && (Number(st.pc.sharePct) !== 50 || Number(st.pc.captainPct) !== 25)) PC.splitSet = true;
    }
    return PC;
  }
  function pcSave() { GM.settingsOf(db).pc = JSON.parse(JSON.stringify(pcState())); save(); }
  /* نسب حاسبة الشريك السريع: الافتراضي هو قاعدة الكابتن — ٥٠ شريك / ٢٥ غنيم شخصي / ٢٥ غنيم ميتل.
     أي نسبة يكتبها على الشاشة بتتثبت (splitSet) وبتفضل زي ما هي. */
  function pcSplit() {
    var pc = pcState();
    if (pc.splitSet === true) {
      var sh = Number(pc.sharePct) || 0, cap = Number(pc.captainPct) || 0;
      return { sharePct: sh, captainPct: cap, companyPct: Math.max(0, Math.round((100 - sh - cap) * 100) / 100) };
    }
    var d = pcDefaults();
    return { sharePct: d.sharePct, captainPct: d.captainPct, companyPct: d.companyPct };
  }
  /* مدخلات الحاسبة كاملة: أرقام الشريك + نسب الحاسبة */
  function pcCalcInput() { return Object.assign({}, pcState(), pcSplit()); }
  function pcCoLine() { return 'نصيب الشركة: <b>' + GM.fmt(pcSplit().companyPct) + '%</b> (الباقي بعد الشريك ونصيبي)'; }
  function pcLabourFor(itemId) {
    var ds = db.docs.filter(function (d) { return d.kind === 'production' && d.itemId === itemId && d.status === 'done' && Number(d.qty) > 0; });
    var d = ds[ds.length - 1];
    return d ? Math.round(GM.labourTotal(d) / Number(d.qty) * 100) / 100 : 0;
  }
  function pcFillFromItem(itemId) {
    var it = db.items.find(function (x) { return x.id === itemId; });
    if (!it) return;
    PC.buyPer = GM.isSet(it) ? GM.setRecipeBuy(db, it.id) : (Number(it.buy) || GM.avgCost(db, it.id) || 0);
    var sp = GM.priceFor(db, it.id, '', 'sale') || Number(it.price) || 0;
    if (sp > 0) PC.sellPer = sp;
    pcDerive('itemId');
  }
  /* الحاسبة ٣ أرقام: رأس المال، سعر القطعة عليّا، سعر البيع. مكسب القطعة بيتحسب = البيع − التكلفة.
     ولو كتب المكسب بالجنيه بنفسه في التفاصيل الإضافية، سعر البيع بيتظبط عليه. */
  function pcDerive(k) {
    var pc = pcState();
    var buy = Number(pc.buyPer) || 0, allIn = Number(pc.allInPer) || 0;
    var sell = Number(pc.sellPer) || 0, per = Number(pc.profitPer) || 0;
    if (k === 'profitPer') pc.sellPer = Math.round((buy + allIn + per) * 100) / 100;
    else pc.profitPer = Math.round((sell - buy - allIn) * 100) / 100;
    /* نصيب الشركة = الباقي بعد الشريك ونصيبي. بنكتبه في الحالة بس لما النسب بقت نسبه هو،
       عشان ما نلمسش نسب شاشتي «حصة غنيم ميتل» و«حسابي الشخصي» من غير علمه. */
    if (pc.splitSet === true) {
      pc.companyPct = Math.max(0, Math.round((100 - (Number(pc.sharePct) || 0) - (Number(pc.captainPct) || 0)) * 100) / 100);
    }
  }
  /* الخانات على الشاشة بتتظبط على الحالة، من غير ما نلمس الخانة اللي هو بيكتب فيها */
  function pcMirror() {
    var pc = pcState();
    [['sellPer', pc.sellPer], ['profitPer', pc.profitPer]].forEach(function (pr) {
      var e = document.querySelector('[data-pc="' + pr[0] + '"]');
      if (e && document.activeElement !== e) e.value = (pr[1] === 0 || pr[1] == null) ? '' : pr[1];
    });
  }
  function pcBasisLine(r) {
    return 'الأرقام دي بتاعة الشريك لوحده — مش داخلة في خزنة الشركة ولا مستحقاتها';
  }
  function pcStepsTable(steps) {
    var rows = steps.map(function (st, n) {
      return '<tr><td class="muted" style="width:22px">' + (n + 1) + '</td><td>' + esc(st.label) +
        (st.formula ? '<div class="muted" style="font-size:10.5px;line-height:1.4">' + esc(st.formula) + '</div>' : '') + '</td>' +
        '<td style="white-space:nowrap;text-align:left"><b>' + (st.text || GM.fmt(st.value)) + '</b></td></tr>';
    }).join('');
    return '<div class="tblwrap"><table class="tbl"><thead><tr><th>#</th><th>البند والحساب</th><th>القيمة</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }
  function pcReport() {
    var r = GM.partnerSplit(db, pcCalcInput());
    var d = r.deal;
    var warn = '';
    if (!(d.gross > 0)) {
      warn = '<div style="margin:10px 16px 0;background:var(--note-bg);border:1px solid var(--note-bd);color:var(--note-fg);border-radius:10px;padding:9px 11px;font-size:12px;line-height:1.7">' +
        (d.gross < 0
          ? 'سعر البيع أقل من التكلفة — الصفقة خسرانة <b>' + GM.fmt(Math.abs(d.gross)) + ' ج.م</b>. الشريك مابيتحمّلش خسارة، والخسارة كلها عليك.'
          : 'مكسب القطعة صفر: سعر البيع = التكلفة، يعني مفيش ربح يتوزع.') +
        '</div>';
    }
    var overWarn = (Number(r.sharePct) + Number(r.captainPct) > 100)
      ? '<div style="margin:10px 16px 0;background:var(--note-bg);border:1px solid var(--note-bd);color:var(--note-fg);border-radius:10px;padding:9px 11px;font-size:12px;line-height:1.7">' +
        'النسب بتعدّي ١٠٠٪: شريك ' + GM.fmt(r.sharePct) + '% + أنا ' + GM.fmt(r.captainPct) + '% = ' + GM.fmt(Number(r.sharePct) + Number(r.captainPct)) + '%. ' +
        'نصيبي اتقصّ عند الحساب عشان مايتعداش الربح.</div>' : '';
    var kpi = function (label, val, big) {
      return '<div class="kpi"><span>' + label + '</span><b' + (big ? ' style="font-size:19px"' : '') + '>' + val + '</b></div>';
    };
    var companyPct = d.gross > 0 ? Math.round(r.companyAmt / d.gross * 1000) / 10 : 0;
    var box = '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:10px 16px">' +
      kpi('مكسب القطعة', GM.fmt(d.unitProfit) + ' ج.م') +
      kpi('عدد القطع', GM.fmt(d.units)) +
      kpi('إجمالي البيع', GM.fmt(d.revenue) + ' ج.م') +
      kpi('إجمالي المكسب', GM.fmt(d.gross) + ' ج.م', true) +
      kpi('نصيب الشريك (' + GM.fmt(r.sharePct) + '%)', GM.fmt(r.partnerShare) + ' ج.م', true) +
      kpi('نصيبي أنا (' + GM.fmt(r.captainPct) + '%)', GM.fmt(r.captainShare) + ' ج.م', true) +
      kpi('نصيب الشركة (' + GM.fmt(companyPct) + '%)', GM.fmt(r.companyAmt) + ' ج.م') +
      kpi('اللي يرجع للشريك (رأس ماله + نصيبه)', GM.fmt(r.partnerTake) + ' ج.م') +
      '</div>';
    return warn + overWarn + box + pcStepsTable(r.steps) +
      '<p class="muted" style="font-size:11px;line-height:1.7;margin:0;padding:8px 16px 0">' + esc(pcBasisLine(d)) +
      ' — والحاسبة دي حاسبة بس: مابتعملش مستند ولا حركة خزنة ولا مخزون.</p>';
  }
  R.partnerCalc = function () {
    if (hidePrices()) return '<div class="page-head"><div><h1>حاسبة الشريك السريع</h1></div></div><div class="card"><p class="empty">الشاشة دي فيها أسعار وتكاليف — للمالك أو المحاسب بس.</p></div>';
    var pc = pcState();
    var items = db.items.slice();
    var opt = function (i) { return '<option value="' + i.id + '"' + (pc.itemId === i.id ? ' selected' : '') + '>' + esc(i.name) + (GM.isSet(i) ? ' (طقم)' : '') + '</option>'; };
    var sets = items.filter(function (i) { return GM.isSet(i); });
    var prods = items.filter(function (i) { return !GM.isSet(i); });
    var sp = pcSplit();
    var fld = function (k, label, hint, step, v0) {
      var v = v0 == null ? pc[k] : v0;
      return '<label class="fld"><span>' + label + '</span><input data-pc="' + k + '" type="number" inputmode="decimal"' +
        (step ? ' step="' + step + '"' : '') + ' value="' + (v === 0 || v == null ? '' : v) + '" placeholder="' + (hint || '0') + '"></label>';
    };
    return '<div class="page-head"><div><h1>حاسبة الشريك السريع</h1><p class="muted">٣ أرقام وبس: رأس ماله، سعر القطعة عليّا، وسعر البيع — والباقي بيتطلع لوحده.</p></div></div>' +
      '<div class="card"><div class="card-h"><h3>الحسبة</h3></div><div style="padding:0 16px 14px">' +
        fld('capital', '١) رأس مال الشريك (ج.م)', '100000', '0.01') +
        fld('buyPer', '٢) سعر القطعة عليّا (ج.م)', '6', '0.01') +
        fld('sellPer', '٣) سعر البيع للقطعة (ج.م)', '7.75', '0.01') +
        '<p class="muted" style="font-size:11.5px;line-height:1.7;margin:-2px 0 0">مكسب القطعة بيتحسب لوحده = سعر البيع − التكلفة. لو عايز تختار صنف أو تكتب المكسب بالجنيه، هتلاقيهم في «تفاصيل إضافية» تحت.</p>' +
      '</div></div>' +
      '<div class="card"><div class="card-h"><h3>النتيجة</h3></div><div id="pcOut">' + pcReport() + '</div></div>' +
      '<div class="card"><div class="card-h"><h3>التوزيع بيني وبينه</h3></div><div style="padding:0 16px 14px">' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">' +
          '<label class="fld"><span>نصيب الشريك %</span><input data-pc="sharePct" type="number" inputmode="decimal" step="0.1" value="' + sp.sharePct + '" placeholder="50"></label>' +
          '<label class="fld"><span>نصيبي أنا %</span><input data-pc="captainPct" type="number" inputmode="decimal" step="0.1" value="' + sp.captainPct + '" placeholder="25"></label>' +
        '</div>' +
        '<p class="muted" id="pcCo" style="font-size:12px;margin:2px 0 0">' + pcCoLine() + '</p>' +
        '<p class="muted" style="font-size:11.5px;line-height:1.7;margin:6px 0 0">الافتراضي ٥٠٪ للشريك و٢٥٪ ليّ و٢٥٪ لشركة غنيم ميتل. اللي بتكتبه هنا بيثبت ويفضل زي ما هو.</p>' +
      '</div></div>' +
      '<div class="card"><details id="pcExtra"><summary style="padding:13px 16px;cursor:pointer;font-weight:700;font-size:13.5px">تفاصيل إضافية (اختياري) — صنف، مكسب بالجنيه، تكليف كلي، نصيب من الخسارة</summary><div style="padding:0 16px 14px">' +
        '<label class="fld"><span>الصنف (بيجيب سعر الشراء والبيع لوحده)</span><select data-pc="itemId"><option value="">— مفيش —</option>' +
          (sets.length ? '<optgroup label="أطقم">' + sets.map(opt).join('') + '</optgroup>' : '') +
          (prods.length ? '<optgroup label="منتجات">' + prods.map(opt).join('') + '</optgroup>' : '') +
        '</select></label>' +
        fld('profitPer', 'المكسب بالجنيه (لو عايز تحدده بنفسك)', '1.75', '0.01') +
        fld('allInPer', 'تكليف كلي إضافي للقطعة (غير الشراء)', '0', '0.01') +
        fld('lossPct', 'نصيب الشريك من الخسارة %', '0', '0.1') +
        '<label class="chk"><input type="checkbox" data-pc="capitalCoversLabour"' + (pc.capitalCoversLabour === true ? ' checked' : '') + '><span>المبلغ بيغطي التكليف الكلي كمان</span></label>' +
      '</div></details></div>' +
      '<div class="card"><div class="qa wrap" style="padding:12px 16px"><button class="btn primary" data-act="pcPrint">طباعة تقرير الشريك</button>' +
      '<button class="btn" data-go="#/ghoneimShare">حصة غنيم ميتل من الشريك ›</button>' +
      '<button class="btn ghost" data-act="pcReset">تصفير</button></div></div>';
  };

  /* ---------- حصة غنيم ميتل من الشريك (شاشة لوحدها) ---------- */
  var GS = null;
  function gsState() {
    if (!GS) {
      /* pct = null معناه «خد نسبة الشركة من حاسبة الشريك» — مفيش نسبة ثابتة */
      GS = { pct: null, basis: 'profit', base: '', accountId: '' };
      var st = GM.settingsOf(db);
      if (st.gs && typeof st.gs === 'object') Object.keys(GS).forEach(function (k) { if (st.gs[k] != null) GS[k] = st.gs[k]; });
    }
    return GS;
  }
  function gsSave() { GM.settingsOf(db).gs = JSON.parse(JSON.stringify(gsState())); save(); }
  function gsArgs() {
    var g = gsState(), p = pcState();
    /* بنبعت نسب التقسيم كمان عشان النسبة الافتراضية تبقى نصيب الشركة الفعلي */
    return { basis: g.basis, pct: (g.pct == null || g.pct === '') ? null : g.pct, base: g.base,
      sharePct: p.sharePct, captainPct: p.captainPct,
      capital: p.capital, buyPer: p.buyPer, allInPer: p.allInPer,
      sellPer: p.sellPer, capitalCoversLabour: p.capitalCoversLabour === true };
  }
  function gsAccount() {
    var g = gsState();
    var id = g.accountId && db.accounts.some(function (a) { return a.id === g.accountId; }) ? g.accountId : (GM.settingsOf(db).autoAccount || (db.accounts[0] || {}).id || '');
    return id;
  }
  /* تقريب لرقمين عشريين — الدالة اللي في logic.js جوّه الـclosure بتاعها ومش متاحة هنا */
  function r2v(n) { return Math.round((Number(n) || 0) * 100) / 100; }
  /* نصيبي أنا: نفس رقم حصة الشركة تقريباً — بس بيتسجل في حساب شخصي لوحده، مش في الخزنة */
  function gsMineBlock() {
    /* فلوسي أنا — المالك بس يشوفها. أي دور تاني مش بيشوف لا الزرار ولا الرصيد */
    if (!isOwner()) return '';
    var sh = GM.ownerShare(db, pcState());
    var oa = GM.ownerAcc(db);
    var ob = GM.ownerBalances(oa);
    var posted = GM.ownerShareToday(db);
    var act = posted
      ? '<p style="font-size:12px;line-height:1.6;margin:0;background:var(--ok-bg);border:1px solid var(--ok-bd);border-radius:10px;padding:8px 10px">نصيبي الشخصي مسجل النهارده: ' + GM.fmt(posted.amount) + ' في «حسابي الشخصي». لو عايز تغيّره، اعكسه من حسابي الشخصي الأول وبعدين سجّل تاني.</p>'
      : (sh.amount > 0
        ? '<button class="btn primary" data-act="gsPostMine">سجّل نصيبي الشخصي (' + GM.fmt(sh.amount) + ') في حسابي الشخصي</button>'
        : '<button class="btn" disabled>مفيش نصيب شخصي يتسجل</button>');
    return '<div class="card-h" style="border-top:1px solid hsl(214 18% 94%)"><h3>نصيبي أنا</h3></div>' +
      '<div style="padding:12px 16px 0">' + act + '</div>' +
      '<p class="muted" style="font-size:11.5px;line-height:1.7;margin:0;padding:8px 16px 0">نصيبي الشخصي = ربح الصفقة × نسبة غنيم الشخصي (' + GM.fmt(sh.pct) + '%). بيتسجل في «حسابي الشخصي» — حساب لوحده بره خزنة الشركة وحساباتها وتقاريرها.</p>' +
      '<div class="qa wrap" style="padding:12px 16px"><button class="btn" data-go="#/ownerAcc">حسابي الشخصي — الرصيد ' + GM.fmt(ob.balance) + ' ›</button></div>';
  }
  function gsReport() {
    var r = GM.companyShare(db, gsArgs());
    var pcNow = GM.partnerSplit(db, pcState());
    /* مقارنة بالحاسبة: الرقم لازم يبقى واحد. أي فرق بيظهر في تحذير، مش ساكت. */
    var pcPct = (pcNow.profit > 0) ? r2v(pcNow.companyAmt / pcNow.profit * 100) : 0;
    var mismatch = (gsState().basis === 'profit') && Math.abs(Number(r.amount) - Number(pcNow.companyAmt)) > 0.5;
    var pctWarn = (Number(pcState().sharePct) + Number(pcState().captainPct) > 100)
      ? '<div style="margin:0 16px 10px;background:var(--note-bg);border:1px solid var(--note-bd);color:var(--note-fg);border-radius:10px;padding:9px 11px;font-size:12px;line-height:1.7">' +
        'النسب في حاسبة الشريك بتعدّي 100% (شريك ' + GM.fmt(pcState().sharePct) + '% + غنيم ' + GM.fmt(pcState().captainPct) + '% = ' + GM.fmt(Number(pcState().sharePct) + Number(pcState().captainPct)) + '%). ' +
        'نصيب غنيم اتقصّ عند الحساب عشان مايتعداش الربح — راجع النسب لو ده مش قصدك.</div>' : '';
    var accId = gsAccount();
    var accName = (db.accounts.find(function (a) { return a.id === accId; }) || {}).name || '—';
    var postedDoc = GM.incomeDoc(db, 'PARTNER-SHARE', GM.today());
    var all = [['profit', 'ربح الصفقة'], ['revenue', 'قيمة البيع'], ['capital', 'رأس المال']].map(function (b) {
      var c2 = GM.companyShare(db, Object.assign(gsArgs(), { basis: b[0] }));
      return '<tr><td>' + b[1] + '</td><td>' + GM.fmt(c2.base) + '</td><td>' + GM.fmt(c2.pct) + '%</td><td><b>' + GM.fmt(c2.amount) + '</b></td></tr>';
    }).join('');
    return pctWarn +
      (mismatch ? '<div style="margin:0 16px 10px;background:var(--bad-bg);border:1px solid var(--bad-bd);color:var(--danger);border-radius:10px;padding:9px 11px;font-size:12px;line-height:1.7">' +
        'الرقمين مش متطابقين: الشاشة دي بتقول <b>' + GM.fmt(r.amount) + '</b> (' + GM.fmt(r.pct) + '%)، وحاسبة الشريك بتقول <b>' + GM.fmt(pcNow.companyAmt) + '</b> (' + GM.fmt(pcPct) + '%). ' +
        'نصيب الشركة لازم يبقى واحد في الشاشتين.' +
        '<div class="qa" style="margin-top:6px"><button class="btn sm" data-act="gsUsePc">خد نسبة الحاسبة (' + GM.fmt(pcPct) + '%)</button></div></div>' : '') +
      '<div style="padding:10px 16px"><div class="kpi" style="text-align:center"><span>حصة غنيم ميتل من الصفقة</span><b style="font-size:26px">' + GM.fmt(r.amount) + '</b>' +
        '<div class="muted" style="font-size:11.5px;margin-top:4px">' + GM.fmt(r.pct) + '% من ' + r.basisName + ' = ' + GM.fmt(r.base) +
        (gsState().pct == null || gsState().pct === '' ? ' — النسبة جاية من حاسبة الشريك' : ' — نسبة مكتوبة بإيدك') + '</div></div></div>' +
      pcStepsTable(r.steps) +
      (r.loss ? '<p style="font-size:12px;line-height:1.6;margin:0 16px;background:var(--note-bg);border:1px solid var(--note-bd);color:var(--note-fg);border-radius:10px;padding:8px 10px">الصفقة خسرت — مفيش حصة تتسجل في الخزنة.</p>' : '') +
      '<div class="card-h" style="border-top:1px solid hsl(214 18% 94%)"><h3>لو غيّرت الأساس</h3></div>' +
      '<div class="tblwrap"><table class="tbl"><thead><tr><th>الأساس</th><th>المبلغ</th><th>النسبة</th><th>حصة غنيم ميتل</th></tr></thead><tbody>' + all + '</tbody></table></div>' +
      '<div style="padding:10px 16px 0">' +
        (postedDoc
          ? '<p style="font-size:12px;line-height:1.6;margin:0;background:var(--ok-bg);border:1px solid var(--ok-bd);border-radius:10px;padding:8px 10px">حصة الشركة مسجلة النهارده: ' + esc(postedDoc.no) + ' — ' + GM.fmt(GM.docTotal(postedDoc)) + ' في ' + esc(accName) + '. لو عايز تغيّر المبلغ، اعكسها من الحركات المالية الأول وبعدين سجّل تاني.</p>'
          : (r.amount > 0
            ? '<button class="btn primary" data-act="gsPost">سجّل حصة الشركة (' + GM.fmt(r.amount) + ') في ' + esc(accName) + '</button>'
            : '<button class="btn" disabled>مفيش حصة تتسجل</button>')) +
      '</div>' +
      gsMineBlock() +
      '<p class="muted" style="font-size:11px;line-height:1.6;margin:0;padding:10px 16px 0">حصة الشركة بتتسجل كإيراد عادي في الخزنة. رأس مال الشريك وتكلفته وإيراده مش داخلين في حسابات الشركة خالص.</p>' +
      '<div class="qa wrap" style="padding:12px 16px"><button class="btn primary" data-act="gsPrint">طباعة الحصة</button>' +
      '<button class="btn" data-go="#/partnerCalc">‹ حاسبة الشريك</button></div>';
  }
  R.ghoneimShare = function () {
    if (hidePrices()) return '<div class="page-head"><div><h1>حصة غنيم ميتل من الشريك</h1></div></div><div class="card"><p class="empty">الشاشة دي فيها أرقام — للمالك أو المحاسب بس.</p></div>';
    var g = gsState();
    var accOpts = db.accounts.map(function (a) { return '<option value="' + a.id + '"' + (gsAccount() === a.id ? ' selected' : '') + '>' + esc(a.name) + '</option>'; }).join('');
    return '<div class="page-head"><div><h1>حصة غنيم ميتل من الشريك</h1><p class="muted">نصيب الشركة من صفقة الشريك — على شاشة لوحدها.</p></div></div>' +
      '<div class="card"><div class="card-h"><h3>الحصة</h3></div><div style="padding:0 16px 14px">' +
        '<label class="fld"><span>نسبة غنيم ميتل %</span><input data-gs="pct" type="number" inputmode="decimal" value="' + (g.pct === 0 ? '' : (g.pct == null ? '' : g.pct)) + '" placeholder="من الحاسبة"></label>' +
        '<p class="muted" style="font-size:11.5px;margin:-2px 0 8px;line-height:1.7">' +
          (g.pct == null || g.pct === ''
            ? 'سايبها فاضية = الحصة بتاخد نصيب شركة غنيم ميتال من حاسبة الشريك زي ما هو — نفس الرقم بالحرف.'
            : 'النسبة دي مكتوبة بإيدك (' + GM.fmt(g.pct) + '%). لو عايزها تمشي على حاسبة الشريك، فضّي الخانة.') +
        '</p>' +
        '<label class="fld"><span>بتتحسب على</span><select data-gs="basis">' +
          [['profit', 'ربح الصفقة'], ['revenue', 'قيمة البيع'], ['capital', 'رأس المال']].map(function (o) {
            return '<option value="' + o[0] + '"' + (g.basis === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
          }).join('') + '</select></label>' +
        '<label class="fld"><span>الأساس (سيبه فاضي = ياخده من حاسبة الشريك)</span><input data-gs="base" type="number" inputmode="decimal" value="' + (g.base === 0 ? '' : (g.base == null ? '' : g.base)) + '" placeholder="من حاسبة الشريك"></label>' +
        '<label class="fld"><span>تتسجل في</span><select data-gs="accountId">' + accOpts + '</select></label>' +
      '</div></div>' +
      '<div class="card"><div class="card-h"><h3>التقرير</h3></div><div id="gsOut">' + gsReport() + '</div></div>';
  };
  /* ---------- حسابي الشخصي: فلوس المالك بره حسابات الشركة ---------- */
  function oaHistory(acc) {
    var rows = (acc.entries || []).slice().reverse().map(function (e) {
      return '<tr' + (e.reversed ? ' style="opacity:.55"' : '') + '><td class="mono" style="white-space:nowrap;font-size:10.5px">' + e.date + '</td>' +
        '<td style="width:100%">' + esc(e.label) + (e.note ? '<div class="muted" style="font-size:10px">' + esc(e.note) + '</div>' : '') +
        (e.reversed ? ' <span class="pill rev">معكوسة</span>' : '') + '</td>' +
        '<td><b>' + GM.fmt(e.amount) + '</b></td>' +
        '<td>' + GM.fmt(e.balanceAfter) + '</td>' +
        '<td class="row-act">' + (e.reversed ? '' : '<button class="btn sm ghost" style="padding:6px 7px" data-oa-rev="' + e.id + '">عكس</button>') + '</td></tr>';
    }).join('');
    return rows ? '<div class="tblwrap"><table class="tbl"><thead><tr><th>التاريخ</th><th style="width:100%">الحركة</th><th>المبلغ</th><th>الرصيد بعده</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>'
      : '<p class="empty">مفيش حركات لسه. أول ما تسجل نصيبك من صفقة شريك هتلاقيه هنا.</p>';
  }
  R.ownerAcc = function () {
    if (!isOwner()) return '<div class="page-head"><div><h1>حسابي الشخصي</h1></div></div><div class="card"><p class="empty">الشاشة دي مش ضمن صلاحيتك — للمالك بس.</p></div>';
    if (hidePrices()) return '<div class="page-head"><div><h1>حسابي الشخصي</h1></div></div><div class="card"><p class="empty">الشاشة دي فيها أرقام — للمالك أو المحاسب بس.</p></div>';
    var acc = GM.ownerAcc(db);
    var b = GM.ownerBalances(acc);
    var sh = GM.ownerShare(db, pcState());
    var posted = GM.ownerShareToday(db);
    var last = (acc.entries || [])[(acc.entries || []).length - 1];
    return '<div class="page-head"><div><h1>حسابي الشخصي</h1><p class="muted">فلوسي أنا — بره حسابات الشركة والخزنة وتقاريرها خالص.</p></div>' +
      '<div class="qa">' + (posted
        ? '<button class="btn" data-go="#/ghoneimShare">مسجل النهارده — شوف الحصة ›</button>'
        : '<button class="btn primary" data-act="oaPost">سجّل نصيبي (' + GM.fmt(sh.amount) + ')</button>') + '</div></div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:0 0 10px">' +
        '<div class="kpi"><span>رصيدي</span><b>' + GM.fmt(b.balance) + '</b></div>' +
        '<div class="kpi"><span>اتسجل ليّ</span><b>' + GM.fmt(b.totalIn) + '</b></div>' +
        '<div class="kpi"><span>اتعكس</span><b>' + GM.fmt(b.totalOut) + '</b></div>' +
        '<div class="kpi"><span>آخر حركة</span><b style="font-size:13px">' + (last ? esc(last.date) : '—') + '</b></div>' +
      '</div>' +
      '<div class="card"><div class="card-h"><h3>الحركات — الأحدث الأول</h3></div>' + oaHistory(acc) +
      '<p class="muted" style="font-size:11.5px;line-height:1.7;padding:10px 16px 0">الحساب ده دفتر شخصي: مابيدخلش الخزنة ولا الملخص المالي ولا تقارير الشركة، ومش مستند. نصيبي بيتحسب من حاسبة الشريك: ربح الصفقة × نسبة غنيم الشخصي (' + GM.fmt(sh.pct) + '%).</p>' +
      '<div class="qa wrap" style="padding:12px 16px"><button class="btn" data-go="#/ghoneimShare">‹ حصة غنيم ميتل من الشريك</button>' +
      '<button class="btn" data-go="#/partnerCalc">‹ حاسبة الشريك</button></div></div>';
  };

  /* ---------- حساب الشريك ---------- */
  var PA = null;
  function paState() {
    var st = GM.settingsOf(db);
    var list = db.partnerAccs || [];
    if (PA && list.some(function (a) { return a.id === PA; })) return PA;
    if (st.pa && list.some(function (a) { return a.id === st.pa; })) { PA = st.pa; return PA; }
    PA = list.length ? list[list.length - 1].id : '';
    return PA;
  }
  function paSet(id) { PA = id; GM.settingsOf(db).pa = id; save(); render(); }
  function paCur() { var id = paState(); return (db.partnerAccs || []).find(function (a) { return a.id === id; }) || null; }
  function paTypeLabel(t) {
    return t === 'capital-in' ? 'رأس مال دخل' : t === 'deal' ? 'ربح صفقة' : t === 'withdraw-profit' ? 'سحب أرباح'
      : t === 'withdraw-all' ? 'سحب كل حاجة' : t === 'reversal' ? 'عكس حركة' : t;
  }
  function paHistory(acc) {
    var rows = (acc.entries || []).slice().reverse().map(function (e) {
      return '<tr' + (e.reversed ? ' style="opacity:.55"' : '') + '><td class="mono" style="white-space:nowrap;font-size:10.5px">' + e.date + '</td>' +
        '<td style="width:100%">' + paTypeLabel(e.type) + (e.dealNo ? '<div class="muted" style="font-size:10px">' + esc(e.dealNo) + '</div>' : '') + (e.reversed ? ' <span class="pill rev">معكوسة</span>' : '') + '</td>' +
        '<td><b>' + GM.fmt(e.amount) + '</b></td>' +
        '<td>' + GM.fmt(e.capitalAfter) + '</td><td>' + GM.fmt(e.profitAfter) + '</td><td class="m-hide">' + GM.fmt(e.withdrawnAfter) + '</td>' +
        '<td class="row-act">' + (e.reversed ? '' : '<button class="btn sm ghost" style="padding:6px 7px" data-pa-rev="' + e.id + '">عكس</button>') + '</td></tr>';
    }).join('');
    return rows ? '<div class="tblwrap"><table class="tbl"><thead><tr><th>التاريخ</th><th style="width:100%">الحركة</th><th>المبلغ</th><th>رأس المال</th><th>الربح</th><th class="m-hide">المسحوب</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>'
      : '<p class="empty">مفيش حركات لسه.</p>';
  }
  R.partnerAcc = function () {
    if (hidePrices()) return '<div class="page-head"><div><h1>حساب الشريك</h1></div></div><div class="card"><p class="empty">الشاشة دي فيها أرقام — للمالك أو المحاسب بس.</p></div>';
    var list = db.partnerAccs || [];
    var acc = paCur();
    var head = '<div class="page-head"><div><h1>حساب الشريك</h1><p class="muted">رأس مال الشريك وأرباحه — بره حسابات الشركة خالص.</p></div>' +
      '<div class="qa"><button class="btn primary" data-act="paNew">+ شريك</button></div></div>';
    if (!list.length) return head + '<div class="card"><p class="empty">مفيش حسابات شركاء. اضغط «+ شريك» وتكتب اسمه والمبلغ اللي داخل بيه.</p></div>';
    var sel = '<div class="card"><div style="padding:12px 16px"><label class="fld" style="margin:0"><span>الشريك</span><select id="paPick">' +
      list.map(function (a) { return '<option value="' + a.id + '"' + (acc && acc.id === a.id ? ' selected' : '') + '>' + esc(a.name) + (a.status === 'closed' ? ' — مقفول' : '') + '</option>'; }).join('') +
      '</select></label></div></div>';
    if (!acc) return head + sel;
    var b = GM.accBalances(acc);
    var lastDeal = (acc.deals || [])[(acc.deals || []).length - 1];
    return head + sel +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:0 0 10px">' +
        '<div class="kpi"><span>رأس المال</span><b>' + GM.fmt(b.capital) + '</b></div>' +
        '<div class="kpi"><span>الربح المستحق</span><b>' + GM.fmt(b.profit) + '</b></div>' +
        '<div class="kpi"><span>المسحوب</span><b>' + GM.fmt(b.withdrawn) + '</b></div>' +
        '<div class="kpi"><span>المتبقي</span><b>' + GM.fmt(b.remaining) + '</b></div>' +
      '</div>' +
      '<div class="card"><div class="card-h"><h3>الحركة الجديدة</h3></div><div style="padding:0 16px 14px">' +
        '<div class="qa wrap">' +
          '<button class="btn primary" data-act="paDeal">سجّل صفقة (يكمّل بفلوسه)</button>' +
          '<button class="btn" data-act="paProfit">اسحب الأرباح ورأس المال فاضل</button>' +
          '<button class="btn ghost" data-act="paAll">اسحب كل حاجة واقفل</button>' +
        '</div>' +
        '<p class="muted" style="font-size:11.5px;line-height:1.6;margin:8px 0 0">الصفقة بتتحسب برأس المال اللي في الحساب وبأرقام حاسبة الشريك: شراء ' + GM.fmt(pcState().buyPer) + ' + تكليف كلي ' + GM.fmt(pcState().allInPer) + ' ← بيع ' + GM.fmt(pcState().sellPer) + '، ونصيبه ' + GM.fmt(pcState().sharePct) + '%' + (lastDeal ? ' — آخر صفقة ' + esc(lastDeal.no) : '') + '. لو الأرقام مش مظبوطة، ظبطها في حاسبة الشريك.</p>' +
      '</div></div>' +
      '<div class="card"><div class="card-h"><h3>الحركات — الأحدث الأول</h3></div>' + paHistory(acc) +
        '<div class="qa wrap" style="padding:12px 16px"><button class="btn primary" data-act="paPrint">طباعة كشف الحساب</button>' +
        '<button class="btn" data-go="#/partnerCalc">‹ حاسبة الشريك</button></div></div>';
  };
  /* ---------- صندوق أوامر واتساب: الأوامر بتوصف الحركة، والبرنامج هو اللي بيسجلها ---------- */
  var INBOX_ROWS = [];
  function inboxCtx() {
    var id = cloudCoId();
    var au = null; try { au = JSON.parse(localStorage.getItem('gm_sync_auth') || 'null'); } catch (e) { }
    if (!syncOn()) return { error: 'النسخة السحابية مطفية. شغّلها من الإعدادات عشان الحركات توصلك.' };
    if (!au || !au.token) return { error: 'الجهاز لسه ماسجلش دخول للسحابة. شغّل النسخة السحابية من الإعدادات.' };
    if (!id) return { error: NOT_LINKED_AR };
    return { companyId: id, tr: GM_SYNC.postgrest(SYNC_CFG.url, SYNC_CFG.key, { token: au.token, storage: localStorage, actor: (GM.actorName ? GM.actorName() : '') }) };
  }
  function inboxLoad() {
    var box = $('#inboxList'); if (!box) return;
    var c = inboxCtx();
    if (c.error) { box.innerHTML = '<p class="muted">' + esc(c.error) + '</p>'; return; }
    c.tr.get('inbox_commands?company_id=eq.' + encodeURIComponent(c.companyId) +
      '&status=in.(pending,needs_info,applied)&order=created_at.desc&limit=50').then(function (rows) {
      if (rows && rows.__error) {
        /* ممنوع أي كلام تقني قدام المستخدم: جملة واحدة + السبب في السجل */
        try { if (GM && GM.log && db) GM.log(db, 'فشل صندوق واتساب', String(rows.__error).slice(0, 300)); } catch (eL) { }
        box.innerHTML = '<p class="muted">حاجة في صندوق واتساب مش شغالة دلوقتي. ابعتلي صورة الرسالة دي وأنا أظبطها.</p>';
        return;
      }
      INBOX_ROWS = rows || [];
      if (!INBOX_ROWS.length) { box.innerHTML = '<p class="muted">مفيش حركات جديدة.</p>'; return; }
      box.innerHTML = INBOX_ROWS.map(function (r, i) {
        /* الحالة بتتحسب من البيانات نفسها مش من عمود قديم على السيرفر:
           لو البيانات كمّلت، الشارة تقول «جاهزة للتسجيل» مش «محتاج بيانات». */
        var d = GM_INBOX.describe(db, r.parsed || {});
        var st = r.status === 'applied' ? 'ok' : (d.ok ? 'ok' : 'warn');
        var label = r.status === 'applied' ? 'اتسجلت' : (d.ok ? 'جاهزة للتسجيل' : 'محتاج بيانات');
        var line = r.status === 'applied'
          ? ('اتسجلت: ' + (r.document_no || ''))
          : (d.ok ? d.text : ('ناقص: ' + (d.question || r.question || '')));
        var when = String(r.raw_at || r.created_at || '');
        var whenAr = when ? (dmy(when.slice(0, 10)) + ' ' + when.slice(11, 16)) : '';
        return '<div class="card" style="margin:0 0 10px"><div style="padding:12px 16px">' +
          '<p><span class="pill ' + st + '">' + esc(label) + '</span> ' + esc(line) + '</p>' +
          '<p class="muted" style="font-size:12px">الرسالة: ' + esc(String(r.raw_text || '').slice(0, 140)) + ' — من <span dir="ltr">' + esc(r.from_phone || '') + '</span>' +
          (whenAr ? ' — الساعة ' + esc(whenAr) : '') + '</p>' +
          '<div class="qa wrap">' +
          (r.status !== 'applied' ? '<button class="btn primary" data-inbox-go="' + i + '">سجّل</button>' : '') +
          (r.status === 'applied' && r.document_id ? '<button class="btn ghost" data-inbox-rev="' + i + '">رجّع</button>' : '') +
          '</div></div></div>';
      }).join('');
      Array.prototype.forEach.call(box.querySelectorAll('[data-inbox-go]'), function (b) {
        b.onclick = function () { inboxApply(INBOX_ROWS[+b.dataset.inboxGo], c); };
      });
      Array.prototype.forEach.call(box.querySelectorAll('[data-inbox-rev]'), function (b) {
        b.onclick = function () { inboxReverse(INBOX_ROWS[+b.dataset.inboxRev], c); };
      });
    });
  }
  /* تنفيذ تلقائي: الأمر اللي بياناته كاملة بيتسجل لوحده من غير ما حد يدوس «سجّل».
     اللي ناقص بيفضل مستني وبيظهر بسؤاله في الشاشة — مفيش تخمين ومفيش مستند ناقص.

     قواعد صارمة في الدالة دي (كل واحدة اتكسرت قبل كده واتصلحت):
     ١) مفتاح لكل شركة، افتراضيًا مقفول: مفيش تنفيذ تلقائي على شركة غير لما حد يفعّله بنفسه.
     ٢) الترتيب: نفّذ → احفظ على الجهاز → ارفع → وبعد نجاح الرفع بس علّم الأمر applied.
        أي فشل في أي خطوة: الأمر يفضل pending والمستند يفضل محفوظ. مفيش مستند بيضيع.
     ٣) الأمر بيتنفّذ مرة واحدة: المستندات الناتجة بتتشال عليها بصمة الأمر (src.commandId)،
        فلو الأمر اتقرا تاني (نفس الدورة أو بعد إعادة تحميل) مابنعملش نسخة جديدة. */
  /* اسم اللي شغال على الجهاز ده: بيتسأل مرة واحدة بعد الانضمام، وبيتخزن،
     وكل حركة بتتسجل باسمه في سجل الحركة وعلى المستند */
  var ACTOR_KEY = 'gm_actor_name';
  function actorName() { try { return String(localStorage.getItem(ACTOR_KEY) || ''); } catch (e) { return ''; } }
  function actorSet(nm) {
    var v = String(nm || '').trim();
    if (!v) return '';
    try { localStorage.setItem(ACTOR_KEY, v); } catch (e) { }
    try { GM.setActor(v); } catch (e2) { }
    return v;
  }
  function actorAsk() {
    if (actorName()) return;
    formModal('اسمك إيه؟', [{ name: 'nm', label: 'الاسم اللي يظهر في سجل الحركة' }], 'حفظ', function (d) {
      var v = actorSet(d.nm);
      if (!v) { toast('اكتب اسمك الأول', true); return false; }
      toast('تمام يا ' + v + ' — حركاتك هتتسجل باسمك');
    });
  }
  function inboxAutoOn() {
    try { return localStorage.getItem('gm_inbox_auto:' + coActive()) === '1'; } catch (e) { return false; }
  }
  function inboxAutoSet(on) {
    try { localStorage.setItem('gm_inbox_auto:' + coActive(), on ? '1' : '0'); } catch (e) { }
  }
  function inboxAutoPullFlag(c) {
    /* المفتاح متخزن على السيرفر لكل شركة (companies.inbox_auto) وبيتقرا هنا */
    if (!c || !c.tr || !c.companyId) return;
    try {
      c.tr.get('companies?select=inbox_auto&id=eq.' + encodeURIComponent(c.companyId)).then(function (rows) {
        var v = (Array.isArray(rows) && rows[0] && rows[0].inbox_auto) ? '1' : '0';
        inboxAutoSet(v === '1');
      }, function () { });
    } catch (e) { }
  }
  /* أي نص جاي من خطأ برمجي إنجليزي بيتحول لرسالة عربي واحدة مفهومة،
     والتفاصيل التقنية تفضل في السجل مش على الشاشة */
  function arErr(msg) {
    var t = String(msg == null ? '' : msg);
    if (!t) return '';
    if (/[\u0600-\u06FF]/.test(t)) return t;      /* فيه عربي: سيبه زي ما هو */
    return 'حصل خطأ وأنا بأسجل الحركة — جرّب تاني، ولو اتكرر ابعتلي صورة الرسالة دي';
  }
  function inboxDocsOfCommand(cmdId) {
    return (db.docs || []).filter(function (d) { return d && d.src && String(d.src.commandId) === String(cmdId); });
  }
  function inboxCmdMark(c, row, patch) {
    try {
      c.tr.patch('inbox_commands?id=eq.' + encodeURIComponent(row.id), Object.assign({ rev: (Number(row.rev) || 0) + 1 }, patch))
        .then(function () { }, function () { });
    } catch (e) { }
  }
  function inboxAuto() {
    var c = inboxCtx(); if (c.error) return;
    /* المفتاح لكل شركة: أول مرة بنقراه من السيرفر، وبعد كده من الكاش.
       الافتراضي مقفول — مفيش تنفيذ تلقائي على أي شركة غير لما حد يفعّله بنفسه. */
    var cached = null;
    try { cached = localStorage.getItem('gm_inbox_auto:' + coActive()); } catch (eC0) { }
    if (cached === null) { inboxAutoPullFlag(c); return; }
    if (cached !== '1') return;
    c.tr.get('inbox_commands?company_id=eq.' + encodeURIComponent(c.companyId) + '&status=eq.pending&order=created_at.asc&limit=20')
      .then(function (rows) {
        if (!Array.isArray(rows) || !rows.length) return;
        var applied = [];                 /* أوامر اتنفّذت أو كانت مت نفّذة قبل كده */
        var seen = {};                    /* نفس الأمر مرتين في نفس الدورة */
        rows.forEach(function (row) {
          if (!row || !row.id) return;
          if (seen[row.id]) return;
          seen[row.id] = 1;
          /* applyOnce: بتنفّذ مرة واحدة بالظبط — لو الأمر اتنفّذ قبل كده بترجّع مستنداته */
          var r = GM_INBOX.applyOnce(db, row, { from: row.from_phone, at: row.created_at || row.raw_at, id: row.id, raw: row.raw_text });
          if (!r || !r.ok) {
            if (r && r.pending) {
              /* ناقص بيانات: بيفضل مستني، وسبب الانتظار بيتكتب على صف الأمر
                 عشان أي جهاز تاني يشوفه من غير ما يفتح الشاشة */
              inboxCmdMark(c, row, { question: String(r.question || 'البيانات ناقصة'), error: String(r.question || 'البيانات ناقصة') });
              return;
            }
            /* سبب الرفض بيتكتب على صف الأمر — أي جهاز يشوفه من غير ما يفتح الشاشة */
            inboxCmdMark(c, row, { error: arErr(r && (r.error || r.question)) || 'مش قادر أسجل الحركة', question: arErr((r && r.question) || '') || null });
            return;
          }
          applied.push({ row: row, docs: inboxDocsOfCommand(row.id), rev: r.reverseId });
        });
        if (!applied.length) return;

        /* ٢) الحفظ على الجهاز قبل أي شبكة — ده اللي بيمنع إن المستند يعيش في الذاكرة بس.
           مش بنثق في save() لوحدها: بنقرا اللي اتخزن فعلًا ونتأكد إن المستندات موجودة. */
        var saved = false;
        try { save(); } catch (eS) { saved = false; }
        try {
          var stored = JSON.parse(localStorage.getItem(bookKey(coActive())) || '{}') || {};
          var storedIds = {};
          (stored.docs || []).forEach(function (d) { storedIds[d.id] = 1; });
          saved = applied.every(function (x) {
            return (x.docs || []).every(function (d) { return !!storedIds[d.id]; });
          });
        } catch (eS2) { saved = false; }
        try { render(); } catch (eR) { }

        var finish = function (ok, why) {
          applied.forEach(function (x) {
            if (ok) {
              var last = x.docs.length ? x.docs[x.docs.length - 1] : null;
              inboxCmdMark(c, x.row, {
                status: 'applied', document_id: x.rev || (last && last.id) || '',
                document_no: (last && last.no) || '', applied_at: new Date().toISOString(),
                question: null, error: null
              });
            } else {
              /* الرفع فشل: الأمر يفضل pending والمستند يفضل محفوظ، والسبب مكتوب */
              inboxCmdMark(c, x.row, { error: why || 'اتسجل على الجهاز بس الرفع للسيرفر فشل — هيعيد المحاولة لوحده' });
            }
          });
          try { localStorage.setItem('gm_ia_dbg', (ok ? 'ok:' : 'pending:') + applied.length + (why ? ' ' + why : '')); } catch (e) { }
          if (ok) toast('اتسجل ' + applied.length + ' حركة جاية من بره');
          else toast('اتسجلت ' + applied.length + ' حركة على الجهاز. ' + (why || 'الرفع هيعيد لوحده'), true);
        };

        if (!saved) { finish(false, 'مش قادر أحفظ على الجهاز — مساحة التخزين ممكن تكون مليانة'); return; }

        /* ٣) الرفع، وبعد نجاحه بس بنعلّم applied */
        if (typeof SYNCX === 'undefined' || !SYNCX || !SYNCX.pushAll) { finish(false, 'المزامنة مش جاهزة'); return; }
        try { SYNCX.pushAll(db); } catch (eP) { finish(false, 'مش قادر أجهّز الرفع'); return; }
        var p;
        try { p = SYNCX.push(); } catch (eP2) { finish(false, 'مش قادر أرفع'); return; }
        Promise.resolve(p).then(function (rr) {
          var failed = (rr && rr.failed) || {};
          /* مفيش أسماء جداول ولا كلام داخلي في الرسالة اللي الكابتن بيشوفها */
          var bad = Object.keys(failed).filter(function (k) {
            return k === 'documents' || k === 'document_lines' || k === 'stock_moves' || k === 'doc_payments' || k === 'gm_slices';
          });
          if (!rr || rr.ok !== true || bad.length) return finish(false, 'الرفع فشل — البيانات لسه محفوظة على الجهاز والمزامنة هتحاول تاني');
          finish(true);
        }, function (ee) { finish(false, String((ee && ee.message) || ee || 'الرفع فشل')); });
      }, function () { });
  }
  function inboxApply(row, c) {
    if (!row) return;
    if (String(row.company_id) !== String(c.companyId)) return toast('الحركة دي متسجلة على شركة تانية — مش هتتسجل في الدفتر المفتوح', true);
    var r = GM_INBOX.apply(db, row.parsed || {}, { from: row.from_phone, at: row.created_at || row.raw_at, id: row.id, raw: row.raw_text });
    if (!r.ok) {
      var q = r.question || r.error || 'البيانات ناقصة';
      c.tr.patch('inbox_commands?id=eq.' + encodeURIComponent(row.id), { status: 'needs_info', question: q, error: r.error || null, rev: (Number(row.rev) || 0) + 1 });
      toast('ناقص: ' + q, true); render(); return;
    }
    save();
    c.tr.patch('inbox_commands?id=eq.' + encodeURIComponent(row.id), {
      status: 'applied', document_id: r.reverseId || '', document_no: (r.made || []).slice(-1)[0] || '',
      applied_at: new Date().toISOString(), question: null, error: null, rev: (Number(row.rev) || 0) + 1
    });
    toast('اتسجلت: ' + (r.made || []).join(' → '));
    render();
  }
  function inboxReverse(row, c) {
    if (!row || !row.document_id) return;
    var r = GM_INBOX.reverse(db, row.document_id, 'إرجاع من صندوق أوامر واتساب');
    if (!r.ok) return toast('مش هينفع ترجع: ' + (r.error || ''), true);
    save();
    c.tr.patch('inbox_commands?id=eq.' + encodeURIComponent(row.id), {
      status: 'reversed', reversed_at: new Date().toISOString(), rev: (Number(row.rev) || 0) + 1
    });
    toast('اترجعت. المستند الأصلي موجود ومعلّم كمعكوس');
    render();
  }
  R.inbox = function () {
    setTimeout(inboxLoad, 30);
    var autoOn = inboxAutoOn();
    return '<div class="page-head"><div><h1>حركات جاية من واتساب</h1></div><div class="qa">' +
      '<button class="btn sm ' + (autoOn ? 'primary' : 'ghost') + '" data-act="inboxAutoToggle">' +
      'التنفيذ التلقائي: ' + (autoOn ? 'شغال' : 'مقفول') + '</button></div></div>' +
      '<p class="muted" style="margin:-4px 0 10px;font-size:12.5px">التنفيذ التلقائي بيسجل الأمر اللي بياناته كاملة لوحده. مقفول افتراضيًا، وبيتفعّل لكل شركة لوحدها.</p>' +
      '<div class="card"><div class="card-h"><h3>الحركات المستنية</h3></div>' +
      '<p class="muted">الأمر بيوصف الحركة بس، والتسجيل بيتم بكود البرنامج نفسه. أي بيانات ناقصة بتوقف الحركة وبتسأل سؤال واحد.</p>' +
      '<div id="inboxList"><p class="muted">بنجيب الحركات…</p></div></div>';
  };
  /* ---------- المستخدمون والدعوات: كود دعوة، انضمام من جهاز تاني، وقايمة الأعضاء ---------- */
  /* توكن صالح دايمًا: بنجدده لو القديم خلص (الجلسة المجهولة بتخلص بعد ساعة) */
  function freshAuth() {
    var saved = null; try { saved = JSON.parse(localStorage.getItem('gm_sync_auth') || 'null'); } catch (e) { }
    if (saved && saved.refresh) {
      return GM_SYNC.refreshSession(SYNC_CFG.url, SYNC_CFG.key, saved.refresh).then(function (r) {
        try { localStorage.setItem('gm_sync_auth', JSON.stringify(r)); } catch (e) { }
        return r;
      }, function () { return saved; });
    }
    return Promise.resolve(saved);
  }
  function withTeam(fn) {
    freshAuth().then(function (au) {
      var cid = cloudCoId();
      if (!au || !au.token) return fn({ error: 'الجهاز لسه ماسجلش دخول للسحابة. شغّل النسخة السحابية من الكارت اللي فوق الأول.' });
      if (!cid) return fn({ error: 'الشركة مش مربوطة بالسحابة.' });
      fn({ cid: cid, au: au, tr: GM_SYNC.postgrest(SYNC_CFG.url, SYNC_CFG.key, { token: au.token, userId: au.userId, storage: localStorage, actor: (GM.actorName ? GM.actorName() : '') }) });
    });
  }
  function teamCtx() {
    var cid = cloudCoId();
    var au = null; try { au = JSON.parse(localStorage.getItem('gm_sync_auth') || 'null'); } catch (e) { }
    if (!au || !au.token) return { error: 'الجهاز لسه ماسجلش دخول للسحابة. شغّل النسخة السحابية من الكارت اللي فوق الأول.' };
    if (!cid) return { error: 'الشركة مش مربوطة بالسحابة.' };
    return { cid: cid, au: au, tr: GM_SYNC.postgrest(SYNC_CFG.url, SYNC_CFG.key, { token: au.token, userId: au.userId, storage: localStorage, actor: (GM.actorName ? GM.actorName() : '') }) };
  }
  function teamLoad() {
    var box = $('#teamList'); if (!box) return;
    /* السحابة مطفية: مفيش سيرفر نسأله — نوضّح بدل ما الكارت يفضل «بنجيب المستخدمين…» للأبد */
    if (!syncOn()) {
      box.innerHTML = '<div class="warnbar" style="margin:8px 0">قايمة المستخدمين والدعوات بتيجي من النسخة السحابية، وهي مطفية على الجهاز ده. شغّلها عشان تشوف المستخدمين وتضيف محاسب بكود دعوة.</div>' +
        '<div class="qa wrap"><button class="btn primary" data-act="syncToggle">تشغيل النسخة السحابية</button></div>';
      return;
    }
    withTeam(function (c) {
    if (c.error) { box.innerHTML = '<p class="muted">' + esc(c.error) + '</p>'; return; }
    c.tr.get('company_members?company_id=eq.' + encodeURIComponent(c.cid) + '&select=user_id,role,device_label,created_at&order=created_at.asc').then(function (rows) {
      if (!Array.isArray(rows)) { box.innerHTML = '<p class="muted">' + esc((rows && rows.__error) || 'مش هينفع نجيب قايمة المستخدمين') + '</p>'; return; }
      box.innerHTML = '<div class="tblwrap"><table class="tbl"><thead><tr><th>الدور</th><th>الجهاز</th><th>من إمتى</th></tr></thead><tbody>' +
        rows.map(function (r) {
          var ar = { admin: 'مسؤول', accountant: 'محاسب', store: 'مخزن', sales: 'مبيعات', dataentry: 'إدخال', viewer: 'قراءة فقط' }[r.role] || r.role;
          return '<tr><td>' + esc(ar) + '</td><td>' + esc(r.device_label || '—') + '</td><td class="mono">' + esc(String(r.created_at || '').slice(0, 10)) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    });
    });
  }
  function teamCard() {
    setTimeout(teamLoad, 40);
    return '<div class="card"><div class="card-h"><h3>المستخدمون والدعوات</h3></div>' +
      '<p class="muted">اعمل كود دعوة وابعته للمحاسب. يفتح نفس اللينك من جهازه، يكتب الكود، ويبقى عضو في الشركة — وأي حاجة يسجلها تظهر عندك.</p>' +
      '<div class="qa wrap"><button class="btn primary" data-act="invite">اعمل كود دعوة لمحاسب</button></div>' +
      '<div id="inviteBox"></div>' +
      '<div id="teamList"><p class="muted">بنجيب المستخدمين…</p></div>' +
      '<hr style="border:0;border-top:1px solid var(--border);margin:12px 0">' +
      '<p class="muted">على جهاز جديد: اكتب الكود اللي وصلك عشان تنضم للشركة (الجهاز لازم يكون دفتره فاضي).</p>' +
      '<label class="fld"><span>كود الدعوة</span><input id="joinCodeCard" dir="ltr" placeholder="ABCD1234" autocapitalize="characters"></label>' +
      '<div class="qa wrap"><button class="btn" data-act="join">انضم بالكود</button></div>' +
      '</div>';
  }
  /* آخر نسخة احتياطية اتنزلت من الجهاز ده — للعرض بس، مفيش أي رقم بيتحسب منها */
  var BACKUP_LAST_KEY = 'gm_backup_last';
  function backupLast() { try { return JSON.parse(localStorage.getItem(BACKUP_LAST_KEY) || 'null'); } catch (e) { return null; } }
  function backupSetLast(v) { try { localStorage.setItem(BACKUP_LAST_KEY, JSON.stringify(v)); } catch (e) { } }

  /* ---------- نسخة احتياطية تلقائية على الجهاز ----------
     كل ساعة من آخر حفظ، وآخر 5 نسخ بالتناوب، ونسخة عند قفل الصفحة لو الأخيرة بقالها أكتر من ساعة.
     النسخة ملف كامل بنفس صيغة backup.js (بصمة + تحقق)، ومابتترفعش للسيرفر خالص. */
  var AUTO_BK = (function () {
    var K = 'gm_autobk_meta:', L = 'gm_autobk_list:', S = 'gm_autobk_snap:';
    var EVERY = 60 * 60 * 1000, KEEP = 5, T = null, BUSY = false;
    function co() { return coActive() || 'co1'; }
    function meta() { try { return JSON.parse(localStorage.getItem(K + co()) || '{}') || {}; } catch (e) { return {}; } }
    function setMeta(m) { try { localStorage.setItem(K + co(), JSON.stringify(m)); } catch (e) { } }
    function list() { try { var a = JSON.parse(localStorage.getItem(L + co()) || '[]'); return a instanceof Array ? a : []; } catch (e) { return []; } }
    function setList(a) { try { localStorage.setItem(L + co(), JSON.stringify(a)); } catch (e) { } }
    function snapKey(at) { return S + co() + ':' + at; }
    function due() { var m = meta(); return !m.lastAt || (Date.now() - Date.parse(m.lastAt)) >= EVERY; }
    function lastLine() {
      var m = meta();
      if (!m.lastAt) return 'لسه مفيش نسخة تلقائية. البرنامج بيعمل نسخة لوحده كل ساعة من آخر حفظ.';
      var mins = Math.max(0, Math.round((Date.now() - Date.parse(m.lastAt)) / 60000));
      return 'آخر نسخة تلقائية: <b>' + esc(String(m.lastAt).slice(0, 16).replace('T', ' ')) + '</b> — ' +
        GM.fmt(m.docs || 0) + ' مستند، ' + kbAr(m.bytes || 0) + ' — بقالها ' + (mins < 60 ? mins + ' دقيقة' : Math.round(mins / 60) + ' ساعة');
    }
    function kbAr(n) { return (Math.round((Number(n) || 0) / 102.4) / 10) + ' كيلوبايت'; }
    /* لقطة واحدة. force = عند قفل الصفحة. */
    function take(force) {
      if (BUSY) return { skip: 'busy' };
      if (typeof BACKUP === 'undefined') return { error: 'موديول النسخ الاحتياطي مش محمّل' };
      /* مفيش استثناء لحساب من غير أسعار: دفتره هو دفتر الشركة، والنسخة بتحمي شغله */

      if (typeof bookHasData === 'function' && !bookHasData(db)) return { skip: 'empty' };
      if (!force && !due()) return { skip: 'fresh' };
      BUSY = true;
      try {
        var ex = BACKUP.exportBook(db, { label: 'نسخة تلقائية', by: (SESSION && (SESSION.name || SESSION.user)) || '' });
        if (ex.error) return { error: ex.error };
        var m = meta();
        var at = new Date().toISOString();
        /* نفس محتوى الدفتر = ماتغيرش: بنحدّث الوقت بس ومنكررش الملف.
           بصمة الـpayload بس (من غير وقت التصدير) — بصمة الملف كاملة كانت بتختلف كل مرة
           لأن فيها وقت التصدير، فمنع التكرار عمره ما كان بيشتغل. */
        var sig = ex.payloadHash || '';
        if (sig ? (m.lastSig === sig) : (m.lastHash && m.lastHash === ex.hashShort)) { m.lastAt = at; setMeta(m); return { skip: 'same' }; }
        var key = snapKey(at), ls = list();
        try { localStorage.setItem(key, ex.json); }
        catch (eFull) {
          /* المساحة ضاقت: بنمسح أقدم نسخة ونحاول تاني — النسخة الجديدة أهم من القديمة */
          if (!ls.length) return { error: 'مساحة الجهاز مش كفاية للنسخة التلقائية — نزّل نسخة يدوية وامسح القديمة' };
          var old = ls.pop();
          try { localStorage.removeItem(snapKey(old.at)); } catch (e2) { }
          setList(ls);
          try { localStorage.setItem(key, ex.json); }
          catch (e3) { return { error: 'مساحة الجهاز مش كفاية للنسخة التلقائية — نزّل نسخة يدوية وامسح القديمة' }; }
        }
        ls.unshift({ at: at, hash: ex.hashShort, sig: sig, docs: (ex.ok.counts || {}).docs || 0, bytes: ex.json.length });
        while (ls.length > KEEP) { var gone = ls.pop(); try { localStorage.removeItem(snapKey(gone.at)); } catch (e4) { } }
        setList(ls);
        setMeta({ lastAt: at, lastHash: ex.hashShort, lastSig: sig, docs: (ex.ok.counts || {}).docs || 0, bytes: ex.json.length });
        return { ok: true, at: at, hash: ex.hashShort, docs: (ex.ok.counts || {}).docs || 0 };
      } finally { BUSY = false; }
    }
    /* بعد الحفظ: بنستنى 5 ثواني عشان الحفظ المتتابع مايعملش نسخ كتير */
    function soon() {
      if (T) clearTimeout(T);
      T = setTimeout(function () { T = null; try { take(false); } catch (e) { } }, 5000);
    }
    function get(at) { try { return localStorage.getItem(snapKey(at)); } catch (e) { return null; } }
    function rowsHtml() {
      var ls = list();
      if (!ls.length) return '<p class="muted">مفيش نسخ تلقائية محفوظة على الجهاز ده لحد الآن.</p>';
      return '<div class="tblwrap"><table class="tbl"><thead><tr><th>الوقت</th><th>المستندات</th><th>الحجم</th><th>البصمة</th><th></th></tr></thead><tbody>' +
        ls.map(function (x) {
          return '<tr><td class="mono">' + esc(String(x.at || '').slice(0, 16).replace('T', ' ')) + '</td><td>' + GM.fmt(x.docs || 0) +
            '</td><td>' + kbAr(x.bytes) + '</td><td class="mono">' + esc(x.hash || '') + '</td>' +
            '<td><button class="btn sm ghost" data-autobk="' + esc(x.at) + '">استرجاع</button></td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    return { take: take, soon: soon, due: due, get: get, list: list, meta: meta, lastLine: lastLine, rowsHtml: rowsHtml };
  })();
  /* لو الجهاز/الصفحة بيتقفلوا والنسخة الأخيرة بقالها أكتر من ساعة: نسخة أخيرة */
  document.addEventListener('visibilitychange', function () {
    try { if (document.visibilityState === 'hidden' && AUTO_BK.due()) AUTO_BK.take(true); } catch (e) { }
  });
  window.addEventListener('pagehide', function () {
    try { if (AUTO_BK.due()) AUTO_BK.take(true); } catch (e) { }
  });
  function autoBackupCard() {
    return '<div class="card"><div class="card-h"><h3>النسخ التلقائي على الجهاز</h3><span class="muted">كل ساعة · آخر 5 نسخ</span></div>' +
      '<p class="muted">' + AUTO_BK.lastLine() + '</p>' +
      AUTO_BK.rowsHtml() +
      '<div class="qa wrap"><button class="btn" data-act="autobkNow">اعمل نسخة دلوقتي</button></div>' +
      '<p class="muted" style="font-size:12px">النسخ دي محفوظة على الجهاز ده بس، ومابتترفعش للسيرفر. لو الجهاز ضاع، النسخة اللي تنفع هي الملف اللي بتنزّله من فوق.</p></div>';
  }
  /* استرجاع نسخة تلقائية: تأكيد واحد، ونفس تحقق backup.js قبل أي استبدال */
  document.addEventListener('click', function (ev) {
    var b = ev.target && ev.target.closest ? ev.target.closest('[data-autobk]') : null;
    if (!b) return;
    try {
      if (!isOwner()) { toast('الاسترجاع من النسخ التلقائية للمالك بس', true); return; }
      var at = b.getAttribute('data-autobk');
      var json = AUTO_BK.get(at);
      if (!json) { toast('النسخة دي مش موجودة على الجهاز', true); return; }
      var ins = BACKUP.inspectBackup(json).ok;
      if (!ins.isBackup) { toast('الملف مش نسخة من البرنامج — الدفتر مالمسش', true); return; }
      if (ins.problems && ins.problems.length) { toast('النسخة مرفوضة: ' + ins.problems[0], true); return; }
      var t = ins.totals || {};
      confirmBox('استرجاع نسخة تلقائية', 'هيتم استبدال بيانات شركة «' + (coName(coActive()) || '') + '» بالنسخة اللي وقت ' +
        String(ins.createdAt || at).slice(0, 16).replace('T', ' ') + ' — ' + GM.fmt(ins.docCount || 0) + ' مستند، مبيعات ' +
        GM.fmt(t.sales || 0) + '، خزائن ' + GM.fmt(t.cash || 0) + '. بصمة ' + (ins.hashShort || '') +
        '. الشركات التانية ماتتأثرش، وفي نسخة رجوع بتتحفظ قبل الاستبدال.', 'استرجاع', function () {
        var res = BACKUP.restoreBook(db, json, { by: (SESSION && (SESSION.name || SESSION.user)) || '' });
        if (res.error) { toast(res.error, true); return; }
        db = res.book;
        db.meta = db.meta || {};
        db.meta.company = coName(coActive()) || db.meta.company;
        if (res.rollback && res.rollback.json) {
          try {
            localStorage.setItem('gm_rollback', JSON.stringify({ at: new Date().toISOString(), json: res.rollback.json,
              hashShort: res.rollback.hashShort || '', docs: (res.rollback.counts || {}).docs || 0, kind: 'restore', note: 'قبل استرجاع نسخة تلقائية' }));
          } catch (eR) { }
        }
        save(); render(); toast('تم الاسترجاع من نسخة ' + String(at).slice(0, 16).replace('T', ' '));
      });
    } catch (eAB) { toast('الاسترجاع ماقدرش يكمل', true); }
  });
  function backupLine() {
    var b = backupLast();
    if (!b) return '<p class="muted">لسه مفيش نسخة اتنزلت من الجهاز ده. النسخة ملف واحد تقدر تحفظه في أي مكان وترجع بيه.</p>';
    return '<p class="muted">آخر نسخة: <b>' + esc(String(b.at || '').slice(0, 16).replace('T', ' ')) + '</b> — ' +
      GM.fmt(b.docs || 0) + ' مستند — بصمة <span dir="ltr">' + esc(b.hashShort || '') + '</span></p>';
  }
  R.settings = function () {
    /* الإعدادات فيها كود الاسترجاع والدعوات والمسح والمزامنة — كلها مفتاح الشركة، فالشاشة للمالك بس */
    if (!isOwner()) return '<div class="page-head"><div><h1>الإعدادات</h1></div></div>' +
      '<div class="card"><p class="empty">الإعدادات والنسخة الاحتياطية والاسترجاع وكود الدعوة للمالك بس. لو محتاج حاجة منها، كلّم الكابتن.</p></div>';
    /* السحابة واقفة ومفيش أي نسخة: الكارت اللي بيحمي الدفتر بيبقى أول حاجة في الشاشة، مش تحت الطوية */
    var scCard = syncCard();
    var cloudFirst = false;
    try { cloudFirst = cloudIsDown() && !cloudbkLast(); } catch (eCF) { cloudFirst = false; }
    return '<div class="page-head"><div><h1>الإعدادات</h1></div></div>' +
      (cloudFirst ? scCard : '') +
      '<div class="card"><div class="card-h"><h3>البيانات</h3></div>' +
      '<p class="muted">البيانات محفوظة على هذا الجهاز في هذا المتصفح، وكل شركة ليها نسخة لوحدها. اعمل نسخة احتياطية بانتظام.</p>' +
      '<div class="kv"><span>الشركة المفتوحة</span><b>' + esc(coName(coActive()) || '—') + '</b></div>' +
      '<div class="qa wrap" style="margin-bottom:6px"><button class="btn" data-go="#/group">المجموعة</button><button class="btn" data-go="#/companies">الشركات</button></div>' +
      backupLine() +
      '<div class="qa wrap"><button class="btn primary" data-act="fullbackup">نسخة كاملة (كل حاجة في ملف واحد)</button>' +
      '<button class="btn" data-act="wbExport">تنزيل ملف إكسل (نسخة من البرنامج)</button>' +
      '<label class="btn">استرجاع نسخة<input type="file" id="restoreFile" accept="application/json" hidden></label>' +
      (hidePrices() ? '<button class="btn primary" data-act="empExport">تنزيل شغلي للمحاسب (بدون أسعار)</button>' : '<label class="btn">استيراد شغل موظف<input type="file" id="empFile" accept="application/json" hidden></label>') +
      '<button class="btn ghost" data-act="demo">تحميل بيانات تجريبية</button>' +
      '<button class="btn danger" data-act="wipe">مسح كل البيانات</button></div>' +
      '<label class="fld"><span>تاريخ بداية النظام</span><input id="startDate" type="date" value="' + db.meta.startDate + '"><button class="btn sm" id="saveStart">حفظ</button></label>' +
      '<label class="chk"><input type="checkbox" id="decSets"' + (GM.settingsOf(db).decSets ? ' checked' : '') + '><span>أعرض أرصدة الأطقم بأرقام عشرية (زي ٩.٥ طقم) بدل الأطقم الكاملة</span></label>' +
      '</div>' +
      autoBackupCard() +
      NPBK.card() +
      payCard() +
      taxCard() +
      (cloudFirst ? '' : scCard) +
      cloudBackupCard() +
      teamCard() +
      /* الكارت القديم (قاعدة البيانات الأونلاين) مخفي: بقى ملخبط جنب الكارت الجديد، وطريقة قديمة اتستبدلت.
         بيتفتح بالكود gmcloud=1 لو احتجناه يوم من الأيام. */
      (location.search.indexOf('gmcloud=1') >= 0 ? cloudCard() : '') +
      '<div class="card"><div class="card-h"><h3>إصدار البرنامج</h3></div><div style="padding:4px 16px 14px">' +
        '<p class="muted" style="line-height:1.9">من غير نت: <b>' + (offlineReady() ? 'شغال — البرنامج بيفتح من الجهاز' : 'لسه بيتجهز') + '</b>' +
        ' <button class="btn ghost sm" data-act="appUpdate" style="margin-inline-start:8px">نزّل آخر نسخة</button>' +
        (isOwner() ? ' <button class="btn ghost sm" data-act="wipeTest" style="margin-inline-start:8px;color:var(--danger)">مسح كل البيانات التجريبية</button>' : '') + '</p>' +
        '<p class="muted" style="line-height:1.9">الإصدار اللي شغال عندك دلوقتي: <b dir="ltr" style="font-family:monospace">' + esc((typeof window !== 'undefined' && window.GM_BUILD) || 'غير معروف') + '</b>' +
        ((typeof window !== 'undefined' && window.GM_BUILD_GIT) ? ' — كوميت <b dir="ltr" style="font-family:monospace">' + esc(window.GM_BUILD_GIT) + '</b>' : '') +
        ((typeof window !== 'undefined' && window.GM_BUILD_AT) ? ' — اتبنى <b dir="ltr">' + esc(String(window.GM_BUILD_AT).slice(0, 16).replace('T', ' ')) + '</b>' : '') +
        '<br>لو حد قال إن حاجة مش شغالة، الرقم ده هو اللي بيقول إذا كان عنده آخر نسخة ولا نسخة قديمة محفوظة في المتصفح. لو مش آخر إصدار: افتح اللينك ومعاه <span dir="ltr" style="font-family:monospace">?gmclean=1</span> مرة واحدة.</p></div></div>' +
      '<div class="card"><div class="card-h"><h3>المخازن</h3></div><table class="tbl"><thead><tr><th>المخزن</th><th>قيمة المخزون</th></tr></thead><tbody>' +
      db.whs.map(function (w) {
        var v = GM.whValue(db, w.id);
        return '<tr><td>' + esc(w.name) + '</td><td>' + GM.fmt(v) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  };
  /* فاتورة الضريبة: النسبة ورقم التسجيل والترقيم — كله هو اللي بيكتبه، ومفيش نسبة افتراضية */
  /* البرنامج بيفتح من غير نت لما الـservice worker يكون مسجّل ومسيطر على الصفحة */
  function offlineReady() {
    try { return !!(typeof navigator !== 'undefined' && 'serviceWorker' in navigator && navigator.serviceWorker.controller); } catch (e) { return false; }
  }
  function taxCard() {
    var st = GM.settingsOf(db);
    var lock = st.invLocked || null;
    var rate = (st.taxRate === '' || st.taxRate == null) ? '' : st.taxRate;
    var hasRate = rate !== '';
    return '<div class="card"><div class="card-h"><h3>فاتورة الضريبة</h3>' + (hasRate && String(st.taxRegNo || '').trim() ? '<span class="pill ok">جاهزة</span>' : '<span class="pill rev">ناقصة</span>') + '</div>' +
      '<div style="padding:0 16px 12px">' +
      '<p class="muted">الأرقام دي بتظهر في الفاتورة المطبوعة. مفيش نسبة افتراضية: لحد ما تكتبها، الفاتورة بتطلع وعليها مكتوب إنها ناقصة، ومش بنحسب ضريبة من عندنا.</p>' +
      '<label class="fld"><span>نسبة الضريبة %</span><input id="taxRate" type="number" min="0" step="0.01" value="' + esc(rate) + '" placeholder="اكتب النسبة اللي عندك"></label>' +
      '<label class="fld"><span>رقم التسجيل الضريبي</span><input id="taxRegNo" value="' + esc(st.taxRegNo || '') + '" placeholder="الرقم اللي على البطاقة الضريبية"></label>' +
      '<label class="fld"><span>عنوان الشركة (بيطلع في الفاتورة الضريبية)</span><input id="taxAddr" value="' + esc(st.coAddr || '') + '" placeholder="العنوان اللي على البطاقة الضريبية"></label>' +
      '<label class="fld"><span>تليفون الشركة</span><input id="taxPhone" value="' + esc(st.coPhone || '') + '" placeholder="تليفون يظهر على الفاتورة"></label>' +
      (lock ? '<div class="warnbar" style="margin:6px 0 10px">الترقيم مقفول بعد أول فاتورة متسلسلة (' + esc(lock.no || '') + '). البادئة وأول رقم مابيتغيروش بعد كده — عشان السلسلة ماتتكسرش.</div>' : '') +
      '<label class="fld"><span>بادئة رقم الفاتورة</span><input id="taxPrefix"' + (lock ? ' disabled' : '') + ' value="' + esc(st.invPrefix || '') + '" placeholder="مثال: INV أو 2026"></label>' +
      '<label class="fld"><span>أول رقم فاتورة</span><input id="taxStart"' + (lock ? ' disabled' : '') + ' type="number" min="1" step="1" value="' + (Number(st.invStart) || '') + '" placeholder="1"></label>' +
      '<button class="btn primary sm" id="taxSave">حفظ بيانات الضريبة</button>' +
      '<p class="muted" style="font-size:11.5px;margin:8px 0 0">الضريبة بتتحسب على بنود الأصناف اللي عليها علامة «يظهر في فاتورة الضريبة» بس. الباقي بيتطبع من غير ضريبة.</p>' +
      '</div></div>';
  }
  function payCard() {
    var st = GM.settingsOf(db);
    return '<div class="card"><div class="card-h"><h3>الدفع التلقائي على الخزنة</h3></div>' +
      '<div style="padding:0 16px 8px">' +
      '<p class="muted">كل أمر بيع أو شراء بتختار فيه: <b>نقدي</b> (الفاتورة بتتحصّل لوحدها على الخزنة) أو <b>آجل / دفعات</b> (إنت بتسجل التحصيل والدفعات بإيدك، جزئي أو كامل). الافتراضي هنا بيتطبق على الأوامر الجديدة، وتقدر تغيّره في كل مستند.</p>' +
      '<label class="fld"><span>الافتراضي للمستندات الجديدة</span><select id="pmDefault">' +
      [['cash', 'نقدي — يتحصّل تلقائي'], ['credit', 'آجل / دفعات — تسجيل يدوي']].map(function (o) {
        return '<option value="' + o[0] + '"' + (st.defaultPayMode === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('') + '</select></label>' +
      '<label class="fld"><span>الحساب اللي بيتحرك تلقائي</span><select id="pmAcc">' +
      db.accounts.map(function (a) { return '<option value="' + a.id + '"' + (st.autoAccount === a.id ? ' selected' : '') + '>' + esc(a.name) + '</option>'; }).join('') +
      '</select></label>' +
      '<p class="muted" style="color:var(--note-fg)">تنبيه: في وضع «نقدي» الخزنة هتوريك فلوس اتعملت فواتيرها ولسه ما استلمتهاش فعلاً، ومستحقات العملاء والموردين هتنزل للناقص. لو عايز تشوف اللي لسه متحصّلش، اختار «آجل» في المستند.</p>' +
      '<div class="qa" style="padding:8px 0 12px"><button class="btn primary sm" id="pmSave">حفظ</button></div>' +
      '</div></div>';
  }
  /* نفس فحوصات «فحص الحسابات» بالحرف — مصدر واحد، مش نسختين.
     البند السادس (كل فاتورة نقدية ليها مستند تلقائي) كان بيظهر في شاشة واحدة بس. */
  function auditChecksNow() {
    try {
      if (typeof GM_AUDIT === 'undefined' || !GM_AUDIT.run) return [];
      var a = GM_AUDIT.run(db);
      return (a.checks || []).map(function (c) {
        var bad = (c.bad && c.bad.length) ? (' — ' + c.bad.map(function (b) { return auditBadLine(c, b); }).join(' · ')) : '';
        return { ok: !!c.ok, label: c.title, detail: (c.detail || '') + bad };
      });
    } catch (e) { return []; }
  }

  /* ---------- شاشة التعارضات: مكان حقيقي للمستخدم يشوف فيه اللي اتغيّر من جهازين ----------
     التعارض بيتسجل في db.meta.syncConflicts وقت السحب، وبيتسجل كمان في سجل السيرفر.
     هنا بنعرض نسخة الجهاز ونسخة السيرفر جنب بعض، والقرار بضغطة واحدة من صاحب الشغل. */
  var CONF_TBL = { documents: 'مستند', document_lines: 'سطر مستند', doc_payments: 'دفعة على مستند',
    stock_moves: 'حركة مخزون', items: 'صنف', partners: 'عميل/مورد', accounts: 'خزنة/حساب',
    warehouses: 'مخزن', expense_categories: 'بند مصروف', partner_accounts: 'حساب شريك' };
  var CONF_FIELD = { no: 'رقم المستند', date: 'التاريخ', partnerId: 'الطرف', netAmt: 'الصافي',
    totalCost: 'التكلفة', status: 'الحالة', reversed: 'ملغي', name: 'الاسم', kind: 'النوع',
    opening: 'الرصيد الافتتاحي', price: 'سعر البيع', buy: 'سعر الشراء', min: 'حد التنبيه',
    qty: 'الكمية', cost: 'التكلفة', amount: 'المبلغ', phone: 'التليفون', note: 'ملاحظة', code: 'الكود',
    reason: 'السبب', ref: 'المرجع', payMode: 'طريقة الدفع', unit: 'الوحدة', types: 'الأنواع' };
  function confFieldAr(k) { return CONF_FIELD[k] || k; }
  /* حالات المستند بالعربي — القيمة على السيرفر إنجليزي، والكابتن بيقرا عربي */
  var CONF_STATUS = { posted: 'مرحّل', open: 'مفتوح', received: 'مستلم', draft: 'مسودة', archived: 'مؤرشف',
    done: 'منتهي', cancelled: 'ملغي', reversed: 'معكوس', pending: 'مستني', applied: 'اتنفّذ' };
  function confStatusAr(v) { var k = String(v || ''); return CONF_STATUS[k] || k; }
  function confVal(v) {
    if (v === true) return 'أيوه';
    if (v === false) return 'لأ';
    if (v == null || v === '') return '—';
    if (typeof v === 'number') return GM.fmt(v);
    return String(v);
  }
  function confTableAr(t) {
    var k = String(t || '');
    if (k.indexOf('gm_slices:') === 0) return 'شريحة: ' + k.split(':')[1];
    return CONF_TBL[k] || k;
  }
  function confList() { return ((db.meta || {}).syncConflicts || []); }
  function confTime(at) {
    try { var d = new Date(at); if (isNaN(d.getTime())) return String(at || ''); return H2(d); } catch (e) { return String(at || ''); }
  }
  function H2(d) {
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear() + ' — ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  /* اللي بيتغيّر فعلاً بين النسختين — مش كل الحقول */
  function confDiff(oldR, newR) {
    var o = oldR || {}, n = newR || {}, keys = {}, out = [];
    Object.keys(o).forEach(function (k) { keys[k] = 1; });
    Object.keys(n).forEach(function (k) { keys[k] = 1; });
    Object.keys(keys).forEach(function (k) {
      if (k === 'id' || k === 'company_id' || k === 'rev' || k === 'by' || k === 'byAt' || k === 'updated_by' || k === 'updated_at') return;
      if (JSON.stringify(o[k]) === JSON.stringify(n[k])) return;
      out.push({ k: k, old: o[k], new: n[k] });
    });
    return out.slice(0, 8);
  }
  /* القرار: «خد نسخة الجهاز ده» بيرجّع قيم الجهاز للدفتر، و«سيب نسخة السيرفر» بيقفل التعارض
     (نسخة السيرفر هي اللي اتطبقت أصلاً وقت السحب). */
  function confFindRec(table, id) {
    var t = String(table || '');
    if (t.indexOf('gm_slices:') === 0) return ((db[t.split(':')[1]] || []).filter(function (x) { return x.id === id; })[0]) || null;
    var arr = t === 'items' ? (db.items || [])
      : t === 'partners' ? (db.partners || [])
      : t === 'accounts' ? (db.accounts || [])
      : t === 'warehouses' ? (db.whs || [])
      : t === 'expense_categories' ? (db.expCats || [])
      : t === 'partner_accounts' ? (db.partnerAccs || [])
      : t === 'stock_moves' ? (db.moves || [])
      : (t === 'documents' || t === 'document_lines' || t === 'doc_payments') ? (db.docs || [])
      : null;
    if (!arr) return null;
    return arr.filter(function (x) { return x.id === id; })[0] || null;
  }
  function confResolve(i, mode) {
    var list = confList();
    var c = list[i];
    if (!c) { render(); return; }
    if (mode === 'local') {
      var rec = confFindRec(c.table, c.id);
      if (rec && c.old) {
        Object.keys(c.old).forEach(function (k) { if (k !== 'id') rec[k] = c.old[k]; });
        try { GM.log(db, 'تعارض مزامنة: رجعنا نسخة الجهاز', confTableAr(c.table) + ' ' + (c.label || c.id)); } catch (eL) { }
        try { if (typeof SYNCX !== 'undefined' && SYNCX) { SYNCX.capture(db); SYNCX.push(); } } catch (eP) { }
      }
      toast('رجّعنا نسخة الجهاز وهيترفع على السيرفر');
    } else {
      try { GM.log(db, 'تعارض مزامنة: سيبنا نسخة السيرفر', confTableAr(c.table) + ' ' + (c.label || c.id)); } catch (eL2) { }
      toast('سيبنا نسخة السيرفر');
    }
    list.splice(i, 1);
    db.meta = db.meta || {}; db.meta.syncConflicts = list;
    save(); render();
  }
  R.conflicts = function () {
    var list = confList();
    var rows = list.map(function (c, i) { return { c: c, i: i }; }).reverse();
    var body = rows.length ? rows.map(function (x) {
      var c = x.c, d = confDiff(c.old, c.new);
      return '<div class="card" style="margin-bottom:10px">' +
        '<div class="card-h"><h3>' + esc(confTableAr(c.table)) + ' — ' + esc(c.label || c.id) + '</h3>' +
        '<span class="muted" style="font-size:12px">' + (c.by
          ? ('عدّله ' + esc(c.by) + ' — ' + esc(confTime(c.byAt || c.at)))
          : ('اتغيّر على جهاز تاني — ' + esc(confTime(c.at)))) + '</span></div>' +
        '<div class="tblwrap"><table class="tbl"><thead><tr><th>الحقل</th><th>نسخة الجهاز ده</th><th>نسخة السيرفر</th></tr></thead><tbody>' +
        (d.length ? d.map(function (f) {
          var fmt = function (v) { return f.k === 'status' ? confStatusAr(v) : confVal(v); };
          return '<tr><td>' + esc(confFieldAr(f.k)) + '</td><td><b>' + esc(fmt(f.old)) + '</b></td><td>' + esc(fmt(f.new)) + '</td></tr>';
        }).join('') : '<tr><td colspan="3" class="muted">التعارض في تفاصيل جوه المستند — مفيش حقل ظاهر مختلف بين النسختين</td></tr>') +
        '</tbody></table></div>' +
        '<div class="qa" style="margin-top:8px">' +
        '<button class="btn sm primary" data-conf-keep="' + x.i + '">خد نسخة الجهاز ده</button>' +
        '<button class="btn sm" data-conf-server="' + x.i + '">سيب نسخة السيرفر</button></div>' +
        '</div>';
    }).join('') : '<div class="card"><p class="empty">مفيش تعارضات — كل الأجهزة متطابقة، ومفيش حاجة محتاجة قرار منك.</p></div>';
    return pageHead('التعارضات', 'لما حاجة تتعدل من جهازين، هنا بتشوف النسختين وتختار') +
      (rows.length ? '<p class="muted" style="margin:0 0 10px;font-size:12.5px">' + GM.fmt(rows.length) + ' تعارض محتاج قرار. الجهاز ده بيعرض نسخته، والسيرفر بيعرض نسخة الجهاز التاني.</p>' : '') +
      body;
  };

  R.reconcile = function () {
    var r = GM.reconcile(db);
    var hpR = hidePrices();
    var allChecks = auditChecksNow().concat(r.checks);
    var okAll = allChecks.every(function (c) { return c.ok; });
    var checkRow = allChecks.map(function (c) {
      return '<tr><td>' + (c.ok ? '<span class="pill ok">مطابق</span>' : '<span class="pill rev">مش مطابق</span>') + '</td><td>' + esc(c.label) + '</td><td class="muted">' + esc(c.detail) + '</td></tr>';
    }).join('');
    var accRows = r.accounts.map(function (a) {
      return '<tr><td>' + esc(a.name) + '</td><td>' + (hpR ? '•••' : GM.fmt(a.opening)) + '</td><td>' + (hpR ? '•••' : GM.fmt(a.ins)) + '</td><td>' + (hpR ? '•••' : GM.fmt(a.outs)) + '</td><td><b>' + (hpR ? '•••' : GM.fmt(a.calc)) + '</b></td><td>' + (hpR ? '•••' : GM.fmt(a.balance)) + '</td><td>' + a.docs.length + ' حركة</td><td>' + (a.ok ? '<span class="pill ok">مطابق</span>' : '<span class="pill rev">فرق</span>') + '</td></tr>';
    }).join('');
    var partRows = r.partners.map(function (p) {
      return '<tr><td>' + esc(p.name) + '</td><td>' + (p.kind === 'customer' ? 'عميل' : 'مورد') + '</td><td>' + (hpR ? '•••' : GM.fmt(p.balance)) + '</td><td>' + (hpR ? '•••' : GM.fmt(p.expect)) + '</td><td>' + p.docs + ' مستند</td><td>' + (p.ok ? '<span class="pill ok">مطابق</span>' : '<span class="pill rev">فرق</span>') + '</td></tr>';
    }).join('');
    var stRows = r.stock.map(function (x) {
      return '<tr><td>' + esc(x.name) + '</td><td>' + GM.fmt(x.physical) + '</td><td>' + GM.fmt(x.moves) + '</td><td>' + (hpR ? '•••' : GM.fmt(x.value)) + '</td><td>' + (x.ok ? '<span class="pill ok">مطابق</span>' : '<span class="pill rev">فرق</span>') + '</td></tr>';
    }).join('');
    return pageHead('مراجعة الأرصدة', 'كل رقم في اللوحة بيتربط بمستنداته وحركاته') +
      '<div class="card"><div class="card-h"><h3>الفحوصات</h3><div>' + (okAll ? '<span class="pill ok">كله مطابق</span>' : '<span class="pill rev">فيه فروق</span>') + '</div></div>' +
      '<div class="tblwrap"><table class="tbl"><thead><tr><th>النتيجة</th><th>الفحص</th><th>التفاصيل</th></tr></thead><tbody>' + checkRow + '</tbody></table></div></div>' +
      '<div class="card"><div class="card-h"><h3>الخزائن والبنوك</h3></div><div class="tblwrap"><table class="tbl"><thead><tr><th>الحساب</th><th>افتتاحي</th><th>داخل</th><th>خارج</th><th>المحسوب</th><th>الرصيد المعروض</th><th>حركات</th><th></th></tr></thead><tbody>' + (accRows || '<tr><td colspan="8" class="muted">مفيش حسابات</td></tr>') + '</tbody></table></div></div>' +
      '<div class="card"><div class="card-h"><h3>العملاء والموردون</h3></div><div class="tblwrap"><table class="tbl"><thead><tr><th>الطرف</th><th>النوع</th><th>الرصيد المعروض</th><th>من مستنداته</th><th>مستندات</th><th></th></tr></thead><tbody>' + (partRows || '<tr><td colspan="6" class="muted">مفيش أطراف</td></tr>') + '</tbody></table></div></div>' +
      '<div class="card"><div class="card-h"><h3>المخزون</h3></div><div class="tblwrap"><table class="tbl"><thead><tr><th>الصنف</th><th>الرصيد</th><th>مجموع الحركات</th><th>القيمة</th><th></th></tr></thead><tbody>' + (stRows || '<tr><td colspan="5" class="muted">مفيش أصناف</td></tr>') + '</tbody></table></div></div>';
  };
  function auditLoad() {
    var box = $('#auditServer'); if (!box) return;
    withTeam(function (c) {
    if (c.error) return;
    c.tr.get('audit_log?company_id=eq.' + encodeURIComponent(c.cid) + '&select=ts,action,detail,user_id&order=ts.desc&limit=100').then(function (rows) {
      if (!Array.isArray(rows) || !rows.length) { box.innerHTML = ''; return; }
      var meId = '';
      try { var auS = JSON.parse(localStorage.getItem('gm_sync_auth') || 'null'); meId = (auS && auS.userId) || ''; } catch (eMe) { }
      box.innerHTML = '<div class="card"><div class="card-h"><h3>سجل السيرفر — كل الأجهزة</h3></div><div class="tblwrap"><table class="tbl"><thead><tr><th>الوقت</th><th>المستخدم</th><th>العملية</th><th>التفاصيل</th></tr></thead><tbody>' +
        rows.map(function (r) {
          /* الاسم من الحساب اللي عمل الحركة: نفس الجهاز = اسم الحساب، غير كده «مستخدم غير معروف» */
          var who = (r.user_id && meId && String(r.user_id) === String(meId)) ? (deviceActorName() || 'مستخدم غير معروف') : 'مستخدم غير معروف';
          return '<tr><td class="mono">' + esc(String(r.ts || '').replace('T', ' ').slice(0, 16)) + '</td><td>' + esc(who) + '</td><td>' + esc(r.action || '') + '</td><td>' + esc(auditDetailAr(r.action, r.detail)) + '</td></tr>';
        }).join('') + '</tbody></table></div></div>';
    });
    });
  }
  /* تنزيل نسخة احتياطية كاملة على الجهاز — نفس صيغة زرار النسخة في الإعدادات */
  /* ---------- نسخة كاملة: ملف واحد فيه كل حاجة الشركة، بيتنزّل على الجهاز بضغطة ----------
     من غير شبكة، ومن غير أي تعديل في الدفتر: بيقرا الدفتر ويبني ملف وخلاص. */
  function fullBackupMake() {
    var co = null;
    (coList() || []).forEach(function (c) { if (c.id === coActive()) co = c; });
    if (typeof BACKUP === 'undefined' || !BACKUP.exportBook) return { error: 'موديول النسخ مش محمّل' };
    var ex = BACKUP.exportBook(db, {
      label: 'نسخة كاملة',
      by: (SESSION && (SESSION.name || SESSION.user)) || '',
      company: { id: coActive(), name: (co && co.name) || (db.meta || {}).company || '', kind: (co && co.kind) || '' }
    });
    if (ex.error) return { error: ex.error };
    var coFile = String((co && co.name) || (db.meta || {}).company || 'company').replace(/[\\/:*?"<>|]+/g, '').trim().replace(/\s+/g, '-').slice(0, 24);
    var name = 'نسخة-كاملة-' + coFile + '-' + GM.today() + '.json';
    try {
      var blob = new Blob([ex.json], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var link = el('a');
      link.href = url; link.download = name; link.rel = 'noopener';
      document.body.appendChild(link);
      link.click();
      setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) { } if (link.parentNode) link.parentNode.removeChild(link); }, 4000);
    } catch (e) { return { error: 'التنزيل مافيش' }; }
    return { ok: {
      name: name,
      kb: Math.max(1, Math.round((ex.fileBytes || 0) / 1024)),
      counts: ex.counts || {},
      hashShort: ex.hashShort || '',
      createdAt: ex.createdAt || ''
    } };
  }
  function fullBackupDone(r) {
    var c = r.counts || {};
    openModal('نسخة كاملة',
      '<p style="font-size:15px;line-height:1.9;margin:0 0 12px"><b>تم ✓</b> — النسخة اتنزلت على جهازك.</p>' +
      '<div class="kv"><span>الملف</span><b dir="ltr" style="font-family:monospace;font-size:12px;word-break:break-all">' + esc(r.name) + '</b></div>' +
      '<div class="kv"><span>الحجم</span><b>' + GM.fmt(r.kb) + ' كيلوبايت</b></div>' +
      '<div class="kv"><span>جواه</span><b>' + GM.fmt(c.docs || 0) + ' مستند · ' + GM.fmt(c.items || 0) + ' صنف · ' + GM.fmt(c.partners || 0) + ' طرف · ' + GM.fmt(c.moves || 0) + ' حركة مخزون</b></div>' +
      '<div class="kv"><span>بصمة النسخة</span><b dir="ltr" style="font-family:monospace">' + esc(r.hashShort) + '</b></div>' +
      '<p class="muted" style="font-size:12.5px;line-height:1.9;margin:12px 0 0">الملف في <b>«التنزيلات»</b> على جهازك — على الآيفون: تطبيق «الملفات» ← التنزيلات. ' +
      'ابعتهولي على تليجرام وهحفظه بره الجهاز.</p>',
      '<button class="btn primary" data-close>تمام</button>');
  }
  function downloadBackupFile(label) {
    var src = hidePrices() ? sanitize(db) : db;
    var ex = (typeof BACKUP !== 'undefined') ? BACKUP.exportBook(src, { label: label || 'نسخة يدوية', by: (SESSION && (SESSION.name || SESSION.user)) || '' }) : { error: 'موديول النسخ مش محمّل' };
    if (ex.error) return ex;
    var blob = new Blob([ex.json], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var coFile = (coName(coActive()) || 'backup').replace(/[\\/:*?"<>|]+/g, '').trim().replace(/\s+/g, '-');
    var link = el('a'); link.href = url; link.download = 'ghoneim-metal-' + coFile + '-' + GM.today() + '.json'; link.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    return ex;
  }
  /* بوابة إصدار البيانات: لو الدفتر مكتوب بنسخة أحدث من البرنامج اللي فتح،
     مابنفتحش خالص — بنقول للمستخدم ينزّل آخر نسخة، وبنوفّر نسخة احتياطية من نفس الشاشة */
  function dataGate(loadedV) {
    var dv = (loadedV == null) ? (Number((db.meta || {}).dataV) || 0) : Number(loadedV) || 0;
    if (!(dv > DATA_V)) return false;      /* مساوي أو أقدم = فتح عادي */
    try {
      var g = JSON.parse(localStorage.getItem('gm_gate_log') || '[]');
      if (!Array.isArray(g)) g = [];
      g.unshift({ at: new Date().toISOString(), dataV: dv, appV: DATA_V, build: (window.GM_BUILD || '') });
      localStorage.setItem('gm_gate_log', JSON.stringify(g.slice(0, 20)));
    } catch (e0) { }
    var ov = document.createElement('div');
    ov.id = 'dataGate';
    ov.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#f4f6f8;display:flex;align-items:center;justify-content:center;padding:16px;font-family:inherit;direction:rtl';
    ov.innerHTML = '<div style="max-width:540px;background:#fff;border:1px solid var(--border);border-radius:16px;padding:22px;text-align:center">' +
      '<div style="font-size:32px;margin-bottom:4px">⚠️</div>' +
      '<h3 style="margin:0 0 10px;color:var(--danger);font-size:17px">بياناتك أحدث من النسخة اللي فتحت</h3>' +
      '<p style="line-height:1.95;margin:0 0 14px;color:#444;font-size:14px">البرنامج اللي فتح دلوقتي أقدم من النسخة اللي كتبت بياناتك — غالبًا النت كان مقطوع فالبرنامج فتح من نسخة محفوظة على الجهاز. مش هنفتح بنسخة أقدم عشان مانكتبش على بياناتك بالغلط. دوس «نزّل آخر نسخة» والنت شغال، وكل حاجة هترجع زي ما هي.</p>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center">' +
      '<button id="gateUpd" style="background:var(--primary);color:#fff;border:0;border-radius:10px;padding:11px 16px;font-family:inherit;font-size:14px;font-weight:700;cursor:pointer">نزّل آخر نسخة</button>' +
      '<button id="gateBk" style="background:#fff;color:var(--primary);border:1px solid var(--border);border-radius:10px;padding:11px 16px;font-family:inherit;font-size:14px;font-weight:700;cursor:pointer">نزّل نسخة احتياطية</button>' +
      '</div><p id="gateMsg" style="font-size:12px;color:#0a7a3d;margin:12px 0 0;min-height:18px"></p>' +
      '<p style="font-size:11.5px;color:#777;margin:6px 0 0">بياناتك على الجهاز مااتلمستش. لو الزرار مافتحش البرنامج، افتح نفس اللينك ومعاه ?gmclean=1</p></div>';
    document.body.appendChild(ov);
    var msg = document.getElementById('gateMsg');
    document.getElementById('gateUpd').onclick = function () {
      msg.textContent = 'بننزّل آخر نسخة… لو النت شغال الصفحة هتتحدث لوحدها';
      location.href = location.pathname + '?v=' + Date.now() + (location.hash || '');
    };
    document.getElementById('gateBk').onclick = function () {
      var r = downloadBackupFile('قبل تحديث النسخة');
      msg.textContent = r && r.error ? ('مش عارف أنزّل النسخة: ' + r.error) : 'نزلت نسخة احتياطية كاملة على جهازك';
    };
    return true;
  }
  /* أرقام السجل بتتعرض زي باقي البرنامج: فاصلة آلاف وخانتين عشريتين.
     مابتنلمسش أرقام المستندات (INV-00001) ولا الكلمات */

  /* ---------- السجل بلغة الكابتن ----------
     أي سطر في السجل لازم يبقى جملة عربي يقدر يقراها ويحاسب عليها:
     مفيش JSON خام، مفيش أسماء جداول داخلية، ومفيش شرطة فاضية مكان الاسم. */
  var LOG_KIND = { receipt: 'تحصيل', payment: 'دفعة لمورد', expense: 'مصروف', acctransfer: 'تحويل بين الحسابات',
    income: 'إيراد', invoice: 'فاتورة', purchase: 'أمر شراء', sale: 'أمر بيع', grn: 'إذن استلام',
    delivery: 'إذن تسليم', ret: 'مرتجع', production: 'أمر تشغيل', damage: 'تالف', stocktake: 'جرد',
    transfer: 'تحويل مخزون', opening: 'رصيد افتتاحي', quotation: 'عرض سعر' };
  var LOG_TABLE = { items: 'الصنف', partners: 'الطرف', accounts: 'الحساب', warehouses: 'المخزن',
    documents: 'المستند', document_lines: 'سطر المستند', doc_payments: 'الدفعة', stock_moves: 'حركة المخزون',
    expense_categories: 'بند المصروف', partner_accounts: 'حساب الشريك' };
  var LOG_FIELD = { price: 'سعر البيع', buy: 'سعر الشراء', name: 'الاسم', min: 'حد التنبيه',
    qty: 'الكمية', cost: 'التكلفة', opening: 'الرصيد الافتتاحي', status: 'الحالة', amount: 'المبلغ',
    phone: 'التليفون', note: 'الملاحظة', code: 'الكود', unit: 'الوحدة' };
  function logTableAr(t) { var k = String(t || ''); if (k.indexOf('gm_slices:') === 0) return 'بيانات ' + k.split(':')[1]; if (/[\u0600-\u06FF]/.test(k)) return k; return LOG_TABLE[k] || 'بيانات'; }
  /* أكواد المستندات اللي بتظهر في السجل القديم */
  var LOG_CODE = { PO: 'أمر شراء', GRN: 'إذن استلام', SO: 'أمر بيع', DN: 'إذن تسليم', INV: 'فاتورة',
    RC: 'تحصيل', PY: 'دفعة لمورد', EX: 'مصروف', QT: 'عرض سعر', RET: 'مرتجع', TR: 'تحويل مخزون',
    ST: 'جرد', DM: 'تالف', PR: 'أمر تشغيل', PD: 'أمر إنتاج', AC: 'تحويل بين الحسابات' };
  function logKindAr(k) { var x = String(k || ''); return LOG_KIND[x] || LOG_CODE[x.toUpperCase()] || 'مستند'; }
  function logFieldAr(k) { return LOG_FIELD[String(k || '')] || String(k || ''); }
  function logValAr(v) {
    if (v === true) return 'أيوه';
    if (v === false) return 'لأ';
    if (v == null || v === '') return 'فاضي';
    if (typeof v === 'number') return GM.fmt(v);
    var st = { posted: 'مرحّل', open: 'مفتوح', received: 'مستلم', archived: 'مؤرشف', done: 'منتهي', cancelled: 'ملغي' }[String(v)];
    return st || String(v);
  }
  /* سطر تعارض قديم متسجل كـJSON: بنترجمه لجملة مفهومة */
  function logConflictAr(detail, action) {
    var j = null;
    try { j = JSON.parse(detail); } catch (e) { j = null; }
    var table = String(action || '').replace('تعارض مزامنة:', '').trim();
    if (!j) return 'اتعدل على جهاز تاني — التفاصيل في شاشة التعارضات';
    var label = j.label || j.id || '';
    var out = (label ? ('«' + label + '» ') : '') + 'اتعدل على جهاز تاني';
    var o = j.old || {}, n = j.new || {}, diffs = [];
    Object.keys(n).forEach(function (k) {
      if (['id', 'company_id', 'rev', 'by', 'byAt', 'updated_by', 'updated_at'].indexOf(k) >= 0) return;
      if (JSON.stringify(o[k]) === JSON.stringify(n[k])) return;
      if (o[k] === undefined) return;
      diffs.push(logFieldAr(k) + ' من ' + logValAr(o[k]) + ' لـ' + logValAr(n[k]));
    });
    if (diffs.length) out += ' — ' + diffs.slice(0, 3).join(' · ');
    if (j.by) out += ' (' + j.by + ')';
    return out + ' · التفاصيل في شاشة التعارضات';
  }
  /* مين عمل الحركة: الاسم اللي اتسجل مع السطر، وإلا اسم الحساب اللي على الجهاز ده */
  function deviceActorName() {
    try { if (typeof actorName === 'function' && actorName()) return actorName(); } catch (e0) { }
    try { var an = JSON.parse(localStorage.getItem('gm_acc_name') || '""'); if (an) return String(an); } catch (e1) { }
    try { if (typeof SESSION !== 'undefined' && SESSION && (SESSION.name || SESSION.phone)) return SESSION.name || SESSION.phone; } catch (e2) { }
    try { var au = JSON.parse(localStorage.getItem('gm_sync_auth') || 'null'); if (au && (au.username || au.email)) return au.username || au.email; } catch (e3) { }
    return '';
  }
  /* الاسم على السطر: مفيش شرطة ومفيش «غير معروف» والجهاز عارف مين شغال عليه */
  function auditWhoAr(a) {
    var u = (a && a.user != null) ? String(a.user).trim() : '';
    if (u && u !== '\u2014' && u !== '-' && u !== 'undefined' && u !== 'null') return u;
    var me = deviceActorName();
    if (me) return me + ' (من الجهاز ده)';
    return '\u0645\u0633\u062a\u062e\u062f\u0645 \u063a\u064a\u0631 \u0645\u0639\u0631\u0648\u0641';
  }
  /* سطر «حفظ مستند»: مين عمل إيه وبكام — كود المستند بيفضل مرجع، والكلام حواليه عربي */
  function logDocAr(detail) {
    var t = String(detail || '').trim();
    if (!t) return 'حفظ مستند من غير تفاصيل';
    var amt = '', no = '', code = '', who = '';
    var am = t.match(/\s*[\u2014\u2013-]\s*([\d.,]+)\s*$/);
    if (am) { amt = am[1]; t = t.slice(0, am.index).trim(); }
    var dm = t.match(/([A-Za-z_]+)?\s*([A-Za-z]{2,3}-\d{2,})/);
    if (dm) {
      no = dm[2]; code = dm[1] || '';
      who = (t.slice(0, dm.index) + ' ' + t.slice(dm.index + dm[0].length));
    } else {
      var km = t.match(/([A-Za-z_]+)\s*$/);
      if (km) { code = km[1]; who = t.slice(0, km.index); } else who = t;
    }
    who = who.replace(/[\u2014\u2013-]+/g, ' ').replace(/\s+/g, ' ').trim();
    var whoAr = who || auditWhoAr({});
    var line = whoAr + ' سجل ' + logKindAr(code) + (no ? ' ' + no : '');
    if (amt) line += ' بمبلغ ' + GM.fmt(Number(String(amt).replace(/[^\d.]/g, '')) || 0) + ' ج.م';
    return line;
  }
  /* الأحداث اللي كانت مكتوبة بأكواد وأسهم: بنحوّلها جملة عربي كاملة */
  var LOG_VERB = {
    'إضافة صنف': 'اتضاف صنف', 'إضافة أصناف البداية': 'اتضافت أصناف البداية', 'إضافة أصناف بالجملة': 'اتضافت أصناف',
    'إضافة طرف': 'اتضاف طرف', 'تعديل طرف': 'اتعدل طرف', 'حذف طرف': 'اتحذف طرف',
    'إضافة مخزن': 'اتضاف مخزن', 'حذف مخزن': 'اتحذف مخزن',
    'إضافة حساب': 'اتضاف حساب', 'حذف مستند': 'اتحذف مستند', 'حذف مستند مرحّل': 'اتحذف مستند مرحّل واتعكس أثره',
    'تعديل مستند': 'اتعدل مستند', 'شركة جديدة': 'اتعملت شركة',
    'إضافة صلاحية': 'اتضافت صلاحية', 'حذف صلاحية': 'اتشالت صلاحية', 'تعديل صلاحية': 'اتعدلت صلاحية',
    'تحويل بين الحسابات': 'اتعمل تحويل بين الحسابات', 'أمر إنتاج': 'اتحفظ أمر إنتاج',
    'إضافة مرحلة': 'اتضافت مرحلة', 'حذف مرحلة': 'اتشالت مرحلة',
    'إضافة أصل': 'اتضاف أصل', 'حذف أصل': 'اتحذف أصل',
    'قفل ترقيم الفواتير': 'اتقفل ترقيم الفواتير', 'أمر تشغيل': 'اتحفظ أمر تشغيل',
    'بدء تشغيل من أمر إنتاج': 'بدأ أمر تشغيل',
    'تأكيد الأسعار المُقدّرة': 'اتأكدت الأسعار المُقدّرة'
  };
  var LOG_SLICE = { rolesCfg: 'إعدادات الأدوار', settings: 'الإعدادات', items: 'الأصناف', partners: 'الأطراف', docs: 'المستندات', moves: 'حركة المخزون' };
  function logSyncFailAr(d) {
    var t = String(d || '');
    var head = t.split('\u2014')[0].trim();
    var what = '';
    if (head.indexOf('gm_slices:') === 0) what = LOG_SLICE[head.split(':')[1]] || 'بيانات الشركة';
    else what = logTableAr(head);
    return 'مزامنة ' + what + ' ما تمتش — السيرفر رفض الحفظ';
  }
  function logSentenceAr(action, detail) {
    var a = String(action || '').trim(), d = String(detail || '').trim();
    if (!d) return '';
    if (a === 'فشل مزامنة' || a === 'فشل النسخة السحابية' || a === 'فشل صندوق واتساب') return logSyncFailAr(d);
    if (a === 'خطأ في الشاشة' || a === 'وعد فشل') return 'حصل خطأ في الشاشة — اتبعت في تقرير الأخطاء';
    /* «X → Y (مبلغ)» */
    var arrow = d.match(/^(\S+)\s*\u2192\s*(\S+)\s*(?:\(([\d.,]+)\))?/);
    var verb = {
      'استلام أمر شراء': 'اتستلم في إذن استلام',
      'تسليم أمر بيع': 'اتسلّم في إذن تسليم',
      'إصدار فاتورة': 'اتعملت منه فاتورة',
      'تحويل عرض سعر': 'اتحوّل لأمر بيع',
      'بدء تشغيل من أمر إنتاج': 'بدأ منه أمر تشغيل'
    }[a];
    if (arrow && verb) {
      var s1 = arrow[1] + ' ' + verb + ' ' + arrow[2];
      if (arrow[3]) s1 += ' بمبلغ ' + GM.fmt(Number(arrow[3]) || 0) + ' ج.م';
      return s1;
    }
    /* «PR-00001 — 10 × 750» */
    var qm = d.match(/^(\S+)\s*[\u2014\u2013-]\s*([\d.,]+)\s*[\u00d7x]\s*([\d.,]+)/);
    if (qm && a === 'إنهاء أمر تشغيل') {
      return qm[1] + ' اتقفل: ' + GM.fmt(Number(qm[2]) || 0) + ' قطعة × ' + GM.fmt(Number(qm[3]) || 0) + ' ج.م للقطعة';
    }
    if (qm && a === 'خامات أمر تشغيل') return qm[1] + ': خاماته اتحدّثت';
    /* «RC-00001 15,000 ج.م — INV-00001»: تحصيل غطّى فاتورة */
    var pm = d.match(/^(\S+)\s+([\d.,]+)\s*ج\.م\s*[\u2014\u2013-]\s*(\S+)$/);
    if (pm) return pm[1] + ' غطّى فاتورة ' + pm[3] + ' بمبلغ ' + GM.fmt(Number(String(pm[2]).replace(/,/g, '')) || 0) + ' ج.م';
    var v = LOG_VERB[a];
    if (v) return v + ': ' + d;
    return '';
  }
  /* أي تفاصيل تانية: لو JSON خام بنقول حقيقة بسيطة، ومفيش أكواد على الشاشة */
  function auditDetailAr(action, detail) {
    var a = String(action || ''), d = String(detail || '');
    if (a.indexOf('تعارض مزامنة') === 0) return logConflictAr(d, a);
    if (a === 'حفظ مستند') return logDocAr(d);
    if (d && (d.charAt(0) === '{' || d.charAt(0) === '[')) {
      try { JSON.parse(d); return 'تفاصيل مسجلة — تفتح من الشاشة اللي ليها'; } catch (e) { }
    }
    var sent = logSentenceAr(a, d);
    if (sent) return sent;
    return fmtLogDetail(d);
  }
  function fmtLogDetail(t) {
    return String(t || '').replace(/(^|[^\dA-Za-z.,\-])(\d+(?:\.\d+)?)(?![\dA-Za-z\-\/])/g, function (m, pre, num) {
      if (num.indexOf('.') < 0 && num.length < 4) return m;
      var parts = num.split('.');
      var ip = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      return pre + (parts[1] != null ? ip + '.' + (parts[1].length === 1 ? parts[1] + '0' : parts[1].slice(0, 2)) : ip);
    });
  }
  R.audit = function () {
    setTimeout(auditLoad, 40);
    return '<div class="page-head"><div><h1>السجل</h1></div></div><div id="auditServer"></div><div class="card">' +
      (db.audit.length ? '<div class="tblwrap"><table class="tbl"><thead><tr><th>الوقت</th><th>المستخدم</th><th>العملية</th><th>التفاصيل</th></tr></thead><tbody>' +
        db.audit.map(function (a) { return '<tr><td class="mono">' + a.ts.replace('T', ' ').slice(0, 16) + '</td><td>' + esc(auditWhoAr(a)) + '</td><td>' + esc(a.action) + '</td><td>' + esc(auditDetailAr(a.action, a.detail)) + '</td></tr>'; }).join('') + '</tbody></table></div>'
        : '<p class="empty">مفيش عمليات مسجلة.</p>') + '</div>';
  };

  /* ---------- شاشة فحص الحسابات ---------- */
  R.auditCheck = function () {
    var r = AUDIT_LAST;
    if (!r) { try { var l = auditRuns(); r = l[0] || null; } catch (e) { r = null; } }
    var head = '<div class="page-head"><div><h1>فحص الحسابات</h1><p class="muted">البرنامج بيفحص الأرقام لوحده بعد كل حفظ وكل دقيقة. لو فيه أي فرق بيظهر شريط أحمر فوق، والنتيجة بتتسجل هنا وفي سجل النشاط.</p></div>' +
      '<div class="qa"><button class="btn primary" data-act="auditnow">افحص دلوقتي</button></div></div>';
    if (!r) return head + '<div class="card"><p class="empty">لسه مفيش فحص. دوس «افحص دلوقتي».</p></div>';
    var okAll = !r.failed;
    var state = '<div class="card" style="border-right:6px solid ' + (okAll ? 'var(--ok-fg)' : 'var(--danger)') + '"><div class="card-h"><h3>' +
      (okAll ? '✓ كل الأرقام متطابقة' : '⚠ فيه ' + r.failed + ' فرق من ' + r.total) + '</h3>' +
      '<span class="muted">آخر فحص: ' + esc(String(r.at || '').replace('T', ' ').slice(0, 16)) + ' · ' + esc(r.why || '') + '</span></div></div>';
    var rows = (r.checks || []).map(function (c) {
      var bad = (c.bad && c.bad.length) ? '<div class="muted" style="padding:2px 0 8px;font-size:12px">' + c.bad.slice(0, 4).map(function (b) { return esc(auditBadLine(c, b)); }).join('<br>') + (c.bad.length > 4 ? '<br>… و' + (c.bad.length - 4) + ' كمان' : '') + '</div>' : '';
      return '<div style="padding:8px 16px;border-top:1px solid var(--border)"><div><b style="color:' + (c.ok ? 'var(--ok-fg)' : 'var(--danger)') + '">' + (c.ok ? '✓' : '✗') + '</b> ' + esc(c.title) + '</div>' +
        '<div class="muted" style="font-size:12px">' + esc(c.detail || '') + '</div>' + bad + '</div>';
    }).join('');
    var hist = auditRuns().slice(1, 11).map(function (h) {
      return '<tr><td class="mono">' + esc(String(h.at || '').replace('T', ' ').slice(0, 16)) + '</td><td>' + (h.failed ? '<span class="pill rev">' + h.failed + ' فرق</span>' : '<span class="pill ok">سليم</span>') + '</td><td class="muted">' + esc(h.why || '') + '</td></tr>';
    }).join('');
    return head + state + '<div class="card"><div class="card-h"><h3>فحص الثوابت (' + ((r && r.checks) ? r.checks.length : 8) + ' بنود)</h3></div>' + rows + '</div>' +
      (hist ? '<div class="card"><div class="card-h"><h3>آخر الفحوصات</h3></div><div class="tblwrap"><table class="tbl"><thead><tr><th>الوقت</th><th>النتيجة</th><th>السبب</th></tr></thead><tbody>' + hist + '</tbody></table></div></div>' : '');
  };

  /* ---------- doc detail ---------- */
  function viewDoc(id) {
    var d = db.docs.find(function (x) { return x.id === id; });
    if (!d) return;
    var hpV = hidePrices();
    /* مصدر المستند لو جه من أمر واتساب: من مين وامتى — جوه المستند نفسه */
    var srcP = d.srcAr ? '<p class="muted" style="font-size:12px;background:var(--hint-bg);border:1px solid var(--hint-bd);border-radius:8px;padding:7px 10px;margin:8px 0">المصدر: ' + esc(d.srcAr) + '</p>' : '';
    if (d.kind === 'opening') {
      var accN = (d.pay && d.pay[0]) ? acc(d.pay[0].accountId).name : '—';
      var obBody = '<div class="doc-meta"><div><span>النوع</span><b>رصيد افتتاحي</b></div><div><span>التاريخ</span><b>' + dmy(d.date) + '</b></div>' +
        '<div><span>الحساب</span><b>' + esc(accN) + '</b></div><div><span>الحالة</span><b>' + statusLabel(d) + '</b></div></div>' +
        '<div class="tot">المبلغ: <b>' + money2(docAmount(d)) + '</b></div>' +
        (d.note ? '<p class="muted">' + esc(d.note) + '</p>' : '') +
        '<p class="muted">مستند افتتاحي — بيتعكس زي أي مستند، ومش بيتمسح.</p>';
      openModal(d.no, obBody + srcP, '<button class="btn ghost" data-close>إغلاق</button>' + revDocBtn(d), true);
      if ($('#dRev')) $('#dRev').onclick = function () { closeModal(); reverseAsk(id); };
      return;
    }
    if (d.kind === 'receipt' || d.kind === 'payment' || d.kind === 'income' || d.kind === 'acctransfer') {
      var ms = moveSource(d);
      var msRows = ms.lines.map(function (l) { return '<tr><td class="muted" style="width:40%">' + esc(l[0]) + '</td><td><b>' + esc(String(l[1])) + '</b></td></tr>'; }).join('');
      var msPay = (d.pay || []).map(function (p3) { var a3 = acc(p3.accountId) || {}; return '<div>' + esc(a3.name || '—') + ': <b>' + GM.money(p3.amount) + '</b></div>'; }).join('');
      var msBody = '<div class="doc-meta"><div><span>النوع</span><b>' + esc(ms.type) + '</b></div><div><span>التاريخ</span><b>' + dmy(d.date) + '</b></div>' +
        '<div><span>المبلغ</span><b>' + GM.money(docAmount(d)) + '</b></div><div><span>الحالة</span><b>' + statusLabel(d) + '</b></div></div>' +
        (ms.ok
          ? '<div class="card-h" style="border-top:1px solid hsl(214 18% 94%)"><h3>المصدر</h3></div><div class="tblwrap"><table class="tbl"><tbody>' + msRows + '</tbody></table></div>'
          : '<p style="font-size:12px;line-height:1.7;margin:10px 0;background:var(--note-bg);border:1px solid var(--note-bd);color:var(--note-fg);border-radius:10px;padding:9px 11px">مستند قديم من غير مصدر معروف — مفيش أي مصدر اتخترع له.</p>') +
        (msPay ? '<div class="tot" style="text-align:start">' + msPay + '</div>' : '') +
        (d.note ? '<p class="muted">' + esc(d.note) + '</p>' : '') + srcP;
      openModal(d.no, msBody, '<button class="btn ghost" data-close>إغلاق</button>' + revDocBtn(d), true);
      if ($('#dRev')) $('#dRev').onclick = function () { closeModal(); reverseAsk(id); };
      return;
    }
    if (d.kind === 'stocktake') {
      /* بنود الجرد فيها counted/before/diff — مش qty/price */
      var stRows = (d.lines || []).map(function (l) {
        var it = item(l.itemId) || {};
        var df = Number(l.diff) || 0;
        var col = df > 0 ? '#1a7f37' : (df < 0 ? '#b3261e' : '#666');
        return '<tr><td>' + esc(it.name || l.itemName || '—') + '</td><td>' + GM.fmt(l.counted) + '</td><td>' + GM.fmt(l.before) + '</td>' +
          '<td style="color:' + col + ';font-weight:700">' + (df > 0 ? '+' : '') + GM.fmt(df) + '</td>' +
          '<td>' + (hpV ? '•••' : GM.money(l.value || 0)) + '</td></tr>';
      }).join('');
      var stBody = '<div class="doc-meta"><div><span>النوع</span><b>جرد مستقل</b></div><div><span>التاريخ</span><b>' + dmy(d.date) + '</b></div>' +
        '<div><span>المخزن</span><b>' + esc(whName(d.whId)) + '</b></div><div><span>الحالة</span><b>' + statusLabel(d) + '</b></div></div>' +
        '<table class="tbl"><thead><tr><th>الصنف</th><th>عدّ فعلي</th><th>رصيد قبل</th><th>الفرق</th><th>قيمة الفرق</th></tr></thead><tbody>' + stRows + '</tbody></table>' +
        '<div class="tot">قيمة الفروق: <b>' + (hpV ? '•••' : GM.money(Number(d.totalValue) || 0)) + '</b></div>' +
        '<p class="muted">الجرد بيتعكس زي أي مستند — مفيش مسح ومفيش تعديل على أرقام قديمة.</p>';
      openModal(d.no, stBody + srcP, '<button class="btn ghost" data-close>إغلاق</button>' + revDocBtn(d), true);
      if ($('#dRev')) $('#dRev').onclick = function () { closeModal(); reverseAsk(id); };
      return;
    }
    if (d.kind === 'transfer') {
      var tc = Number(d.totalCost) || 0;
      var trows = (d.lines || []).map(function (l) {
        var it = item(l.itemId);
        return '<tr><td>' + esc(it ? it.name : '—') + '</td><td>' + GM.fmt(l.qty) + (GM.lineUnit(db, l) ? ' ' + esc(GM.lineUnit(db, l)) : '') + '</td><td>' + (hpV ? '•••' : GM.fmt(l.unitCost)) + '</td><td>' + (hpV ? '•••' : GM.fmt(l.cost)) + '</td></tr>';
      }).join('');
      var tbody = '<div class="doc-meta"><div><span>النوع</span><b>تحويل بين المخازن</b></div><div><span>التاريخ</span><b>' + dmy(d.date) + '</b></div>' +
        '<div><span>من</span><b>' + esc(whName(d.fromWh)) + '</b></div><div><span>إلى</span><b>' + esc(whName(d.toWh)) + '</b></div><div><span>الحالة</span><b>' + statusLabel(d) + '</b></div></div>' +
        '<table class="tbl"><thead><tr><th>الصنف</th><th>الكمية</th><th>تكلفة الوحدة</th><th>القيمة</th></tr></thead><tbody>' + trows + '</tbody></table>' +
        '<div class="tot">قيمة البضاعة المنقولة بتكلفتها: <b>' + (hpV ? '•••' : GM.money(tc)) + '</b></div>' +
        '<p class="muted">التحويل مابيغيّرش قيمة المخزون — البضاعة بتطلع بتكلفة لوطاتها وبتنزل بنفس التكلفة.</p>' +
        (d.reason ? '<p class="muted">سبب العكس: ' + esc(d.reason) + '</p>' : '');
      openModal(d.no, tbody + srcP, '<button class="btn ghost" data-close>إغلاق</button><button class="btn" id="dPrint">طباعة</button>' + revDocBtn(d), true);
      if ($('#dRev')) $('#dRev').onclick = function () { closeModal(); reverseAsk(id); };
      if ($('#dPrint')) $('#dPrint').onclick = function () { closeModal(); printDoc(d); };
      return;
    }
    var lines = (d.lines || []).map(function (l) {
      return '<tr><td>' + esc(item(l.itemId).name) + '</td><td>' + (l.type ? esc(l.type) : '—') + '</td><td>' + GM.fmt(l.qty) + (GM.lineUnit(db, l) ? ' ' + esc(GM.lineUnit(db, l)) : '') + '</td><td>' + (l.pieces ? GM.fmt(l.pieces) : '—') + '</td><td>' + (hpV ? '•••' : GM.fmt(l.price) + (l.priceEst ? ' <span class="pill warn" style="font-size:10px">مُقدّر</span>' : '')) + '</td><td>' + (hpV ? '•••' : GM.fmt(l.qty * l.price)) + '</td></tr>';
    }).join('');
    var collected = GM.collectedFor(db, d);
    var taxBox = ((Number(d.taxAmt) || 0) > 0 && !hpV) ? '<div class="tot" style="font-size:13px">قبل الضريبة: <b>' + GM.money(GM.netTotal(d)) + '</b> — الضريبة: <b>' + GM.money(d.taxAmt) + '</b></div>' : '';
    var payLine = (d.kind === 'invoice' || d.kind === 'grn' || d.kind === 'sale' || d.kind === 'purchase')
      ? '<div><span>الدفع</span><b>' + (d.payMode === 'credit' ? 'آجل / دفعات' : 'نقدي') + '</b></div>' : '';
    var body = '<div class="doc-meta"><div><span>النوع</span><b>' + (KIND[d.kind] ? KIND[d.kind].label : d.kind) + '</b></div><div><span>التاريخ</span><b>' + dmy(d.date) + '</b></div>' + payLine +
      '<div><span>الطرف</span><b>' + esc(d.partnerId ? partner(d.partnerId).name : '—') + '</b></div><div><span>الحالة</span><b>' + statusLabel(d) + '</b></div>' +
      (d.ref ? '<div><span>مرجع</span><b class="mono">' + esc(d.ref) + '</b></div>' : '') + '</div>' +
      ((d.kind === 'production' && !(d.lines || []).length) ? '' : '<table class="tbl"><thead><tr><th>الصنف</th><th>النوع</th><th>الكمية</th><th>القطع</th><th>السعر</th><th>الإجمالي</th></tr></thead><tbody>' + lines + '</tbody></table>') +
      ((d.kind === 'production' && (d.mats || []).length) ? '<p class="muted" style="font-size:12.5px;margin:8px 0 0">الخامات المستهلكة: ' + d.mats.map(function (m) { return esc(item(m.itemId).name) + ' ' + GM.fmt(m.qty) + (GM.lineUnit(db, { itemId: m.itemId }) ? ' ' + esc(GM.lineUnit(db, { itemId: m.itemId })) : ''); }).join(' · ') + '</p>' : '') +
      '<div class="tot">' +
        (d.kind === 'invoice' && !hidePrices() ? '<div class="tot-sub">المحصّل: <b>' + GM.fmt(collected) + '</b> — المتبقي: <b>' + GM.fmt(Math.max(0, GM.docTotal(d) - collected)) + '</b></div>' : '') +
        taxBox +
        ((Number(d.extra) || 0) !== 0 && !hidePrices() ? '<div class="tot-sub">قبل الخصم: <b>' + GM.money(GM.netTotal(d) - (Number(d.extra) || 0)) + '</b> — الخصم: <b>' + GM.money(Math.abs(Number(d.extra) || 0)) + '</b></div>' : '') +
        (d.kind === 'production'
          ? '<div class="tot-sub">مواد: <b>' + GM.money((Number(d.materials) || 0) || (d.status !== 'done' ? GM.prMatsCost(db, d) : 0)) + '</b>' +
            (d.status !== 'done' && !(Number(d.materials) > 0) && GM.prMatsCost(db, d) > 0 ? ' <span class="muted">(متوقعة من لوطات المخزن)</span>' : '') +
            ' — عمالة: <b>' + GM.money(GM.labourTotal(d)) + '</b>' +
            (d.qty > 0 ? ' — تكلفة الوحدة: <b>' + GM.money((((Number(d.materials) || 0) || (d.status !== 'done' ? GM.prMatsCost(db, d) : 0)) + GM.labourTotal(d)) / d.qty) + '</b>' : '') + '</div>'
          : '') +
        'الإجمالي: <b>' + money2(d.kind === 'production' ? ((Number(d.materials) || 0) || (d.status !== 'done' ? GM.prMatsCost(db, d) : 0)) + GM.labourTotal(d) : GM.docTotal(d)) + '</b></div>' +
      (d.auto ? '<p class="muted">مستند تلقائي — اتعمل مع ' + esc(d.ref || '') + ' وبيتعكس معاه.</p>' : '') +
      (d.reason ? '<p class="muted">سبب العكس: ' + esc(d.reason) + '</p>' : '');
    var corrP = (GM.needsCorrection && GM.needsCorrection(d))
      ? '<div class="warnbar" style="margin:8px 0">المستند ده فيه سطر سعره صفر. سعره بيتحصّل من العميل، فالبرنامج مابيحسبهوش لوحده — اكتب السعر الحقيقي من «تعديل».</div>' : '';
    var ops = '';
    if (d.kind === 'quotation') {
      var qq = QUOTES.quoteById(db, d.id);
      var qst = qq ? QUOTES.effectiveStatus(qq) : '';
      if (qst === 'draft') {
        if (permCan('edit', 'quotation')) ops += '<button class="btn" id="qEditBtn">تعديل</button>';
        if (permCan('add', 'quotation')) ops += '<button class="btn primary" id="qSendBtn">إرسال للعميل</button>';
      }
      if (qst === 'sent') {
        if (permCan('approve', 'quotation')) ops += '<button class="btn primary" id="qAccBtn">قبول</button>';
        ops += '<button class="btn" id="qRejBtn">رفض</button>';
      }
      if (qst === 'accepted' || qst === 'expired') ops += '<button class="btn primary" id="qConvBtn">تحويل لأمر بيع</button>';
      if (QUOTES.FINAL.indexOf(qst) < 0) ops += '<button class="btn danger" id="qCanBtn">إلغاء</button>';
      openModal(d.no, body + srcP, ops + '<button class="btn ghost" data-close>إغلاق</button><button class="btn" id="dPrint">طباعة</button>', true);
      if ($('#dPrint')) $('#dPrint').onclick = function () { closeModal(); printDoc(d); };
      var bind = function (sel, fn) { var el = $(sel); if (el) el.onclick = function () { closeModal(); fn(); }; };
      bind('#qEditBtn', function () { quoteForm(d.id); });
      bind('#qSendBtn', function () { qSend(d.id); });
      bind('#qAccBtn', function () { qAccept(d.id); });
      bind('#qRejBtn', function () { qReject(d.id); });
      bind('#qConvBtn', function () { quoteConvert(d.id); });
      bind('#qCanBtn', function () { qCancel(d.id); });
      return;
    }
    if (d.kind === 'sale' && d.status !== 'invoiced' && !d.reversed) {
      if (permCan('add', 'delivery')) ops += '<button class="btn primary" id="dDlv">تسليم</button>';
      if (permCan('add', 'invoice')) ops += '<button class="btn" id="dInv">فاتورة</button>';
    }
    if (d.kind === 'purchase' && d.status !== 'received' && !d.reversed && permCan('add', 'grn')) ops += '<button class="btn primary" id="dRcv">استلام البضاعة</button>';
    if (d.kind === 'invoice' && !d.reversed && permCan('add', 'receipt')) ops += '<button class="btn primary" id="dCol">تحصيل</button>';
    var foot = ops + '<button class="btn ghost" data-close>إغلاق</button><button class="btn" id="dPrint">طباعة</button>' +
      ((docEditable(d) && permCan('edit', d.kind)) ? '<button class="btn" id="dEdit">تعديل</button>' : '') +
      ((docEditable(d) && permCan('delete', d.kind)) ? '<button class="btn danger" id="dDel">حذف</button>' : '') +
      revDocBtn(d);
    openModal(d.no, corrP + body + srcP, foot, true);
    if ($('#dRev')) $('#dRev').onclick = function () { closeModal(); reverseAsk(id); };
    if ($('#dDlv')) $('#dDlv').onclick = function () { closeModal(); deliverDoc(id); };
    if ($('#dInv')) $('#dInv').onclick = function () { closeModal(); invoiceDoc(id); };
    if ($('#dRcv')) $('#dRcv').onclick = function () { closeModal(); receiveDoc(id); };
    if ($('#dCol')) $('#dCol').onclick = function () { closeModal(); collectForm(d.partnerId, Math.max(0, GM.docTotal(d) - GM.collectedFor(db, d)), d.no); };
    if ($('#dEdit')) $('#dEdit').onclick = function () { closeModal(); editDoc(id); };
    if ($('#dDel')) $('#dDel').onclick = function () { closeModal(); deleteDoc(id); };
    if ($('#dPrint')) $('#dPrint').onclick = function () { closeModal(); printDoc(d); };
  }

  /* ---------- production ---------- */
  R.production = function () {
    var docs = db.docs.filter(function (d) { return d.kind === 'production'; }).slice().reverse();
    var hp = hidePrices();
    var head = '<th>الرقم</th><th>التاريخ</th><th>الصنف</th><th>الكمية</th>' +
      (hp ? '' : '<th>مواد</th><th>أجور العمالة</th><th>إجمالي التكلفة</th><th>تكلفة الوحدة</th>') + '<th>الحالة</th><th></th>';
    return '<div class="page-head"><div><h1>أوامر التشغيل</h1><p class="muted">أجور بالقطعة على أمر التشغيل، مش مصروف عام</p></div><div class="qa"><button class="btn primary" data-act="newPR">+ أمر تشغيل</button></div></div>' +
      '<div class="card">' + (docs.length ? '<table class="tbl"><thead><tr>' + head + '</tr></thead><tbody>' +
        docs.map(function (d) {
          /* المواد: الرقم المثبت على المستند بعد الإنهاء، وقبل كده تكلفة لوطات المخزن المتوقعة
             لنفس الخامات المسجلة — عشان الأمر المفتوح مايبانش «مواد —» وهو مسجّل عليه خامات */
          var mc = Number(d.materials) || 0, planned = false;
          if (!mc && d.status !== 'done') { mc = GM.prMatsCost(db, d); planned = mc > 0; }
          var mtot = mc + GM.labourTotal(d);
          var munit = d.unitCost ? d.unitCost : (Number(d.qty) > 0 ? mtot / d.qty : 0);
          return '<tr><td class="mono">' + esc(d.no) + '</td><td>' + dmy(d.date) + '</td><td>' + esc(item(d.itemId).name) +
            ((d.mats || []).length ? '<span class="muted" title="' + esc((d.mats || []).map(function (m) { return GM.fmt(m.qty) + ' ' + item(m.itemId).name; }).join(' + ')) + '" style="font-size:10.5px;display:block;max-width:210px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + (d.mats || []).map(function (m) { return GM.fmt(m.qty) + ' ' + esc(item(m.itemId).name); }).join(' + ') + '</span>' : '') + '</td><td>' + GM.fmt(d.qty) + '</td>' +
            (hp ? '' : '<td>' + (mc ? GM.fmt(mc) + (planned ? '<span class="muted" style="font-size:10.5px"> متوقع</span>' : '') : '—') + '</td>' +
            '<td><b>' + GM.fmt(GM.labourTotal(d)) + '</b></td><td>' + GM.fmt(mtot) + '</td><td>' + (munit ? GM.fmt(munit) : '—') + '</td>') + '<td>' + statusLabel(d) + '</td>' +
            '<td class="row-act"><span class="desk-only">' + (d.reversed ? '' : (d.status === 'open' ? '<button class="btn sm" data-prmat="' + d.id + '">مواد</button> <button class="btn sm" data-finish="' + d.id + '">إنهاء وإدخال للمخزن</button>' : revBtn(d))) + '</span>' +
            (d.reversed ? '' : (d.status === 'open' ? '<button class="btn sm primary only-mobile" data-finish="' + d.id + '">إنهاء</button>' : revBtn(d, 'btn sm primary only-mobile'))) + '</td></tr>';
        }).join('') + '</tbody></table>' +
        (docs.some(function (d) { return d.status !== 'done' && !d.reversed && (d.mats || []).length; })
          ? '<p class="muted" style="font-size:11px;line-height:1.7;margin:8px 12px 0">«متوقع» = تكلفة لوطات المخزن للخامات المسجلة على الأمر. بتتثبت على المستند بالتكلفة الحقيقية وقت الإنهاء.</p>' : '')
        : '<p class="empty">مفيش أوامر تشغيل.</p>') + '</div>';
  };
  /* محرّر خامات الأمر: صنف + كمية، وتحت كل سطر بيبان المتاح في المخزن.
     مشترك بين إنشاء أمر جديد وتعديل خامات أمر مفتوح. */
  function matsEditor(box, mats, productId, onChange) {
    if (!box) return;
    var opts = db.items.filter(function (x) { return !x.isSet && x.id !== productId; });
    box.innerHTML = '';
    if (!opts.length) {
      box.innerHTML = '<p class="muted" style="font-size:12px;margin:4px 0">مفيش أصناف تتسحب كخامات — أضف الخام من شاشة الأصناف الأول.</p>';
      return;
    }
    mats.forEach(function (m, i) {
      var it = opts.filter(function (x) { return x.id === m.itemId; })[0];
      /* لو الخامة المسجلة بقت هي المنتج نفسه أو اتشالت من القايمة، السطر بيرجع لأول صنف متاح —
         والحالة بتتظبط مع اللي معروض في الـselect، مش العكس. */
      if (!it) { it = opts[0]; m.itemId = it.id; }
      var row = el('div', 'stage');
      row.innerHTML = '<select data-i="' + i + '" class="mi">' + opts.map(function (x) {
        return '<option value="' + x.id + '"' + (x.id === m.itemId ? ' selected' : '') + '>' + esc(x.name) + '</option>';
      }).join('') + '</select>' +
        '<input data-i="' + i + '" class="mq" type="number" min="0" step="0.01" value="' + (m.qty || '') + '" placeholder="الكمية">' +
        '<button class="icon-btn" data-delmat="' + i + '">&#10005;</button>' +
        '<div class="mq-hint" data-hint="' + i + '"></div>';
      box.appendChild(row);
    });
    function hints() {
      mats.forEach(function (m, i) {
        var h = box.querySelector('[data-hint="' + i + '"]');
        if (!h) return;
        var it = db.items.filter(function (x) { return x.id === m.itemId; })[0] || {};
        var have = GM.physical(db, m.itemId, 'w1');
        var q = Number(m.qty) || 0;
        var u = it.unit ? ' ' + it.unit : '';
        h.className = 'mq-hint' + (q > have + 1e-9 ? ' short' : '');
        h.textContent = 'المتاح في المخزن: ' + GM.fmt(have) + u + (q > have + 1e-9 ? ' — ناقص ' + GM.fmt(q - have) + u : '');
      });
    }
    box.querySelectorAll('.mi').forEach(function (x) { x.onchange = function () { mats[+x.dataset.i].itemId = x.value; hints(); if (onChange) onChange(); }; });
    box.querySelectorAll('.mq').forEach(function (x) { x.oninput = function () { mats[+x.dataset.i].qty = Number(x.value) || 0; hints(); if (onChange) onChange(); }; });
    box.querySelectorAll('[data-delmat]').forEach(function (b) { b.onclick = function () { mats.splice(+b.dataset.delmat, 1); matsEditor(box, mats, productId, onChange); if (onChange) onChange(); }; });
    hints();
  }
  /* تكلفة الخامات المتوقعة من لوطات المخزن (نفس حساب الإنهاء بالظبط) */
  function matsPreviewCost(mats) {
    var total = 0, short = [];
    (mats || []).forEach(function (m) {
      var q = Number(m.qty) || 0;
      if (!m.itemId || q <= 0) return;
      var it = db.items.filter(function (x) { return x.id === m.itemId; })[0] || {};
      var have = GM.physical(db, m.itemId, 'w1');
      if (q > have + 1e-9) { short.push(esc(it.name || '') + ': عندنا ' + GM.fmt(have) + ' والمطلوب ' + GM.fmt(q)); return; }
      var fp = GM.fifoPortions(db, m.itemId, q, 'w1');
      total += Number(fp.total) || 0;
    });
    return { total: Math.round(total * 100) / 100, short: short };
  }
  function prForm(opts) {
    opts = opts || {};
    if (!permCan('add', 'production')) return toast(permWhy('add', 'production'), true);
    if (!db.items.length) return toast('أضف صنف أول', true);
    var stages = opts.stages || [{ name: 'تشطيب', worker: '', pieces: 1, rate: 15 }];
    /* الخامات اللي الأمر بياكلها: بتتصرف من المخزن عند الإنهاء بتكلفتها الحقيقية (FIFO).
       مفيش خانة «تكلفة مواد» مكتوبة بالإيد — المبلغ بيطلع من اللوطات نفسها. */
    var mats = (opts.mats || []).slice();
    var prodId = opts.itemId || (db.items[0] || {}).id || '';
    var firstRaw = db.items.filter(function (x) { return !x.isSet && x.id !== prodId; })[0];
    if (!mats.length && firstRaw) mats.push({ itemId: firstRaw.id, qty: 0 });
    var html = '<label class="fld"><span>الصنف المنتج</span><select id="prItem">' + db.items.map(function (i) {
        return '<option value="' + i.id + '"' + (i.id === prodId ? ' selected' : '') + '>' + esc(i.name) + '</option>';
      }).join('') + '</select></label>' +
      '<label class="fld"><span>الكمية المنتجة</span><input id="prQty" type="number" min="1" step="1" value="' + (Number(opts.qty) || 1) + '"></label>' +
      '<label class="fld"><span>الخامات اللي الأمر بياكلها — بتتصرف من المخزن بتكلفة لوطاتها وقت الإنهاء</span></label>' +
      '<div class="lines" id="prMats"></div><button class="btn ghost sm" id="prAddMat">+ خامة</button>' +
      '<div class="lines" id="prStages"></div><button class="btn ghost sm" id="prAdd">+ مرحلة</button>' +
      '<div class="tot">مواد (من لوطات المخزن): <b id="prMatOut">0</b> · عمالة: <b id="prLabOut">0</b> · إجمالي: <b id="prTotal">0</b> · تكلفة الوحدة: <b id="prUnit">0</b></div>';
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
      box.querySelectorAll('.sr').forEach(function (x) { x.onchange = function () { stages[+x.dataset.i].rate = moneyVal(x.value); total(); }; });
      box.querySelectorAll('[data-del]').forEach(function (b) { b.onclick = function () { if (stages.length > 1) { stages.splice(+b.dataset.del, 1); draw(); } }; });
      total();
    }
    function total() {
      var lab = stages.reduce(function (s, x) { return s + (x.pieces || 0) * (x.rate || 0); }, 0);
      var q = Number($('#prQty').value) || 0;
      var pv = matsPreviewCost(mats);
      $('#prMatOut').textContent = pv.short.length ? 'الخامات مش كفاية' : GM.money(pv.total);
      $('#prLabOut').textContent = GM.money(lab);
      $('#prTotal').textContent = pv.short.length ? '—' : GM.money(lab + pv.total);
      $('#prUnit').textContent = (!pv.short.length && q > 0) ? GM.money((lab + pv.total) / q) : '—';
    }
    $('#prQty').oninput = total;
    $('#prItem').onchange = function () { matsEditor($('#prMats'), mats, this.value, total); total(); };
    $('#prAdd').onclick = function () { stages.push({ name: '', worker: '', pieces: 1, rate: 0 }); draw(); };
    $('#prAddMat').onclick = function () {
      var used = mats.map(function (m) { return m.itemId; });
      var free = db.items.filter(function (x) { return !x.isSet && x.id !== $('#prItem').value && used.indexOf(x.id) < 0; })[0];
      if (!free) return toast('كل الأصناف مضافة', true);
      mats.push({ itemId: free.id, qty: 0 }); matsEditor($('#prMats'), mats, $('#prItem').value, total); total();
    };
    $('#prSave').onclick = function () {
      var itemId = $('#prItem').value, qty = Number($('#prQty').value) || 0;
      var use = mats.filter(function (m) { return m.itemId && Number(m.qty) > 0; });
      if (!qty) return toast('الكمية مطلوبة', true);
      if (!use.length) return toast('أمر التشغيل لازم يستهلك خامة واحدة على الأقل من المخزن — حدد الصنف والكمية', true);
      var pv = matsPreviewCost(use);
      if (pv.short.length) return toast('الخامات مش كفاية في المخزن — ' + pv.short.join('، ') + '. سجّل شراء واستلام الأول، أو قلّل الكمية.', true);
      var pr = GM.createPR(db, { itemId: itemId, qty: qty, date: GM.today(), mats: use,
        stages: stages.filter(function (s) { return s.pieces > 0; }) });
      if (opts.onSaved) opts.onSaved(pr);
      save(); closeModal(); toast('أمر تشغيل ' + pr.no); render();
    };
    draw(); matsEditor($('#prMats'), mats, prodId, total); total();
  }
  /* خامات أمر تشغيل مفتوح: تتعدّل قبل الإنهاء — مفيش رقم مواد مكتوب بالإيد */
  function prMatsForm(d) {
    var mats = (d.mats || []).slice();
    if (!mats.length) {
      var firstRaw = db.items.filter(function (x) { return !x.isSet && x.id !== d.itemId; })[0];
      if (firstRaw) mats.push({ itemId: firstRaw.id, qty: 0 });
    }
    var html = '<label class="fld"><span>خامات ' + esc(d.no) + ' — بتتصرف من المخزن بتكلفة لوطاتها وقت الإنهاء</span></label>' +
      '<div class="lines" id="pmMats"></div><button class="btn ghost sm" id="pmAdd">+ خامة</button>';
    openModal('خامات أمر التشغيل ' + d.no, html, '<button class="btn ghost" data-close>إلغاء</button><button class="btn primary" id="pmSave">حفظ</button>', true);
    function paint() { matsEditor($('#pmMats'), mats, d.itemId); }
    $('#pmAdd').onclick = function () {
      var used = mats.map(function (m) { return m.itemId; });
      var free = db.items.filter(function (x) { return !x.isSet && x.id !== d.itemId && used.indexOf(x.id) < 0; })[0];
      if (!free) return toast('كل الأصناف مضافة', true);
      mats.push({ itemId: free.id, qty: 0 }); paint();
    };
    $('#pmSave').onclick = function () {
      var use = mats.filter(function (m) { return m.itemId && Number(m.qty) > 0; });
      if (!use.length) return toast('حدد خامة واحدة على الأقل بكمية', true);
      var r = act(function () { return GM.addPRMats(db, d.id, use); });
      if (r) { save(); closeModal(); render(); toast('خامات الأمر اتسجلت'); }
    };
    paint();
  }

  /* ---------- reports ---------- */
  /* تصدير الإكسل: الفلوس بألوف من غير كسور (.00)، والتاريخ يوم/شهر/سنة — نفس اللي بيشوفه في الشاشة */
  /* رقم خام من غير فاصلة ألوف عشان إكسل يجمعه (15000 مش 15,000)، وبيتقرب لأقرب قرش */
  function csvMoney(n) { var v = Math.round((Number(n) || 0) * 100) / 100; return String(v); }
  function csvDate(d) { return dmy(d); }
  function csv(name, rows) {
    var s = rows.map(function (r) { return r.map(function (c) { return '"' + String(c == null ? '' : c).replace(/"/g, '""') + '"'; }).join(','); }).join('\r\n');
    var blob = new Blob(['\ufeff' + s], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob); var a = el('a'); a.href = url; a.download = name + '-' + GM.today() + '.csv'; a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000); toast('تم التصدير');
  }
  /* تقرير آخر اليوم: نفس دوال التقارير والأرباح، نص مرتب + واتساب + ملف */
  R.dayReport = function () {
    var d = GM.today();
    var full = GM.dayReportText(db, d);
    var short = GM.dayReportText(db, d, 'short');
    var wa = 'https://wa.me/201025563612?text=' + encodeURIComponent(full);
    var box = 'white-space:pre-wrap;word-break:break-word;font:13px/1.9 Tajawal,system-ui,Tahoma,sans-serif;margin:0;background:#f7f8fa;border:1px solid #e3e6ea;border-radius:10px;padding:12px';
    return '<div class="page-head"><div><h1>تقرير آخر اليوم</h1><p class="muted">أرقام اليوم من نفس مصدر التقارير والأرباح — ' + esc(d) + '</p></div></div>' +
      '<div class="card"><div class="card-h"><h3>التقرير الكامل</h3></div>' +
      '<div class="qa wrap" style="margin-bottom:10px">' +
        '<a class="btn primary" href="' + wa + '" target="_blank" rel="noopener">إرسال على واتساب</a>' +
        '<button class="btn" data-act="dayTxt">تنزيل ملف نصي</button>' +
        '<button class="btn" data-act="dayCopy">نسخ النص</button>' +
      '</div>' +
      '<pre id="dayFull" style="' + box + '">' + esc(full) + '</pre></div>' +
      '<div class="card"><div class="card-h"><h3>نسخة المكالمة — 30 ثانية</h3></div>' +
      '<pre id="dayShort" style="' + box + '">' + esc(short) + '</pre>' +
      '<div class="qa wrap" style="margin-top:10px"><a class="btn" href="https://wa.me/201025563612?text=' + encodeURIComponent(short) + '" target="_blank" rel="noopener">إرسال الملخص على واتساب</a></div></div>';
  };
  /* أعمار الديون: جاري / 0-30 / 31-60 / 61-90 / +90 لكل عميل ومورد — الكابتن طلبها بالاسم */
  function agingCard() {
    if (typeof ANALYTICS === 'undefined' || !ANALYTICS.agingReport) return '';
    var r = ANALYTICS.agingReport(db, { asOf: GM.today() });
    var head = '<tr><th>الاسم</th><th>الإجمالي</th><th>جاري</th><th>0-30</th><th>31-60</th><th>61-90</th><th>+90</th><th>متأخر</th></tr>';
    var line = function (x) {
      return '<tr><td>' + esc(x.name || '—') + '</td><td>' + GM.fmt(x.total) + '</td><td>' + GM.fmt(x.current) + '</td>' +
        '<td>' + GM.fmt(x.b0_30) + '</td><td>' + GM.fmt(x.b31_60) + '</td><td>' + GM.fmt(x.b61_90) + '</td>' +
        '<td>' + GM.fmt(x.b90plus) + '</td><td' + (x.overdue > 0 ? ' style="color:var(--danger);font-weight:700"' : '') + '>' + GM.fmt(x.overdue) + '</td></tr>';
    };
    var tot = function (rows) {
      var t = { total: 0, current: 0, b0_30: 0, b31_60: 0, b61_90: 0, b90plus: 0, overdue: 0 };
      rows.forEach(function (x) { Object.keys(t).forEach(function (k) { t[k] += Number(x[k]) || 0; }); });
      return t;
    };
    var block = function (title, rows) {
      if (!rows.length) return '<div class="card"><div class="card-h"><h3>' + title + '</h3></div><p class="empty">مفيش أرصدة.</p></div>';
      var t = tot(rows);
      return '<div class="card"><div class="card-h"><h3>' + title + '</h3><span class="pill ' + (t.overdue > 0 ? 'rev' : 'ok') + '">متأخر ' + GM.fmt(t.overdue) + '</span></div>' +
        '<div class="tblwrap"><table class="tbl"><thead>' + head + '</thead><tbody>' + rows.map(line).join('') +
        '<tr><td><b>الإجمالي</b></td><td><b>' + GM.fmt(t.total) + '</b></td><td><b>' + GM.fmt(t.current) + '</b></td><td><b>' + GM.fmt(t.b0_30) + '</b></td><td><b>' + GM.fmt(t.b31_60) + '</b></td><td><b>' + GM.fmt(t.b61_90) + '</b></td><td><b>' + GM.fmt(t.b90plus) + '</b></td><td><b>' + GM.fmt(t.overdue) + '</b></td></tr>' +
        '</tbody></table></div><p class="muted" style="padding:6px 12px 10px;font-size:11.5px">الأعمار محسوبة بتاريخ ' + esc(r.asOf || GM.today()) + ' على أساس تاريخ الاستحقاق.</p></div>';
    };
    return block('أعمار ديون العملاء', r.customers || []) + block('أعمار مستحقات الموردين', r.suppliers || []);
  }
  R.reports = function () {
    var invs = db.docs.filter(function (d) { return d.kind === 'invoice' && !d.reversed; });
    var rows = db.items.map(function (i) {
      var p = GM.physical(db, i.id), c = GM.avgCost(db, i.id);
      return { n: i.name, q: p, c: c, v: p * c };
    });
    return '<div class="page-head"><div><h1>التقارير</h1></div></div>' +
      agingCard() +
      '<div class="card"><div class="card-h"><h3>المخزون والتقييم</h3></div>' +
      (rows.length ? '<table class="tbl"><thead><tr><th>الصنف</th><th>الرصيد</th><th>متوسط التكلفة</th><th>القيمة</th></tr></thead><tbody>' +
        rows.map(function (r) { return '<tr><td>' + esc(r.n) + '</td><td>' + GM.fmt(r.q) + '</td><td>' + GM.fmt(r.c) + '</td><td>' + GM.fmt(r.v) + '</td></tr>'; }).join('') +
        '<tr><td><b>الإجمالي</b></td><td></td><td></td><td><b>' + GM.fmt(GM.stockValue(db)) + '</b></td></tr></tbody></table>' : '<p class="empty">مفيش بيانات.</p>') +
      '<div class="qa" style="padding:12px 16px"><button class="btn sm" data-act="csvStock">تصدير إكسل (CSV)</button></div></div>' +
      '<div class="card"><div class="card-h"><h3>الفواتير</h3></div>' +
      (invs.length ? '<table class="tbl"><thead><tr><th>الفاتورة</th><th>التاريخ</th><th>العميل</th><th>الإجمالي</th></tr></thead><tbody>' +
        invs.map(function (d) { return '<tr><td class="mono">' + esc(d.no) + '</td><td>' + dmy(d.date) + '</td><td>' + esc(partner(d.partnerId).name) + '</td><td>' + GM.fmt(GM.docTotal(d)) + '</td></tr>'; }).join('') +
        '<tr><td><b>الإجمالي</b></td><td></td><td></td><td><b>' + GM.fmt(invs.reduce(function (s, d) { return s + GM.docTotal(d); }, 0)) + '</b></td></tr></tbody></table>' : '<p class="empty">مفيش فواتير.</p>') +
      '<div class="qa" style="padding:12px 16px"><button class="btn sm" data-act="csvInv">تصدير إكسل (CSV)</button></div></div>' +
      '<div class="card"><div class="card-h"><h3>أرصدة الأطراف</h3></div><div style="padding:14px 16px">' +
      (db.partners.length ? db.partners.map(function (p) {
        var b = GM.partnerBalance(db, p.id);
        return '<div class="kv"><span>' + esc(p.name) + ' (' + (p.kind === 'customer' ? 'عميل' : 'مورد') + ')</span><b class="' + (b < 0 && !hidePrices() ? 'neg' : '') + '">' + balText(b) + '</b></div>';
      }).join('') : '<p class="empty">مفيش أطراف.</p>') + '</div></div>';
  };

  /* ---------- print ---------- */
  /* ---------- قالب الفاتورة الضريبية النظامية ----------
     منفصل بالقصد: بائع ومشتري ببياناتهم الضريبية، وحدات وأسعار وخصم لكل سطر،
     وتفصيل الضريبة لكل نسبة. مابيتلمسش طباعة أي مستند تاني. */
  function printTaxInvoice(d, ti) {
    var p = partner(d.partnerId) || {};
    var seller = {
      name: db.meta.company || '', addr: String(ti.addr || (GM.settingsOf(db).coAddr) || '').trim(),
      phone: String(GM.settingsOf(db).coPhone || '').trim(), reg: String(ti.regNo || '').trim()
    };
    var buyer = { name: p.name || '—', addr: String(p.addr || '').trim(), reg: String(p.taxNo || '').trim() };
    var rows = (d.lines || []).map(function (l, i) {
      var it = item(l.itemId) || {};
      var un = GM.lineUnit(db, l) || it.unit || '';
      var disc = Math.abs(Number(l.disc) || 0);
      var lineTotal = (Number(l.qty) || 0) * (Number(l.price) || 0);
      return '<tr><td>' + (i + 1) + '</td><td>' + esc(it.name || '—') + (l.type ? ' — ' + esc(l.type) : '') + '</td>' +
        '<td>' + esc(un) + '</td><td>' + GM.fmt(l.qty) + '</td><td>' + GM.fmt(l.price) + '</td>' +
        '<td>' + (disc ? GM.fmt(disc) : '—') + '</td><td>' + GM.fmt(lineTotal) + '</td>' +
        '<td>' + ((Number(l.taxRate) || 0) ? GM.fmt(l.taxRate) + '%' : '—') + '</td>' +
        '<td>' + ((Number(l.taxRate) || 0) ? GM.money(l.taxAmt) : '—') + '</td></tr>';
    }).join('');
    var gross = (d.lines || []).reduce(function (a, l) { return a + (Number(l.qty) || 0) * (Number(l.price) || 0); }, 0);
    var ddVal = Math.abs(Number(d.extra) || 0);
    var rates = {};
    (d.lines || []).forEach(function (l) { var r = Number(l.taxRate) || 0; if (r) rates[r] = (rates[r] || 0) + (Number(l.taxAmt) || 0); });
    var taxRows = Object.keys(rates).map(function (r) { return '<div>ضريبة ' + GM.fmt(Number(r)) + '%: <b>' + GM.money(rates[r]) + '</b></div>'; }).join('');
    var box = function (title, x) {
      return '<div class="p-box"><b>' + title + '</b><div>' + esc(x.name || '—') + '</div>' +
        '<div>' + (x.addr ? esc(x.addr) : '<span class="muted">العنوان مش مسجل</span>') + '</div>' +
        (x.phone ? '<div>ت: <span dir="ltr">' + esc(x.phone) + '</span></div>' : '') +
        '<div>الرقم الضريبي: <b>' + (x.reg ? '<span dir="ltr">' + esc(x.reg) + '</span>' : '<span class="muted">مش مسجل</span>') + '</b></div></div>';
    };
    $('#printArea').innerHTML =
      '<div class="p-head tax"><div class="p-ttl"><h2>' + esc(seller.name) + '</h2><p>فاتورة ضريبية نظامية</p></div>' +
      '<div class="p-meta"><div><b>رقم الفاتورة: <span dir="ltr">' + esc(d.no) + '</span></b></div>' +
      '<div>التاريخ: ' + dmy(d.date) + '</div>' +
      (d.ref ? '<div>مرجع: <span dir="ltr">' + esc(d.ref) + '</span></div>' : '') + '</div></div>' +
      '<div class="p-parties">' + box('البائع', seller) + box('المشتري', buyer) + '</div>' +
      '<table class="p-tbl tax"><colgroup><col style="width:4%"><col style="width:31%"><col style="width:8%"><col style="width:8%"><col style="width:11%"><col style="width:9%"><col style="width:11%"><col style="width:8%"><col style="width:10%"></colgroup>' +
      '<thead><tr><th>#</th><th>الصنف</th><th>الوحدة</th><th>الكمية</th><th>السعر</th><th>الخصم</th><th>الإجمالي</th><th>الضريبة</th><th>قيمة الضريبة</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<div class="p-tot" style="text-align:start">' +
      '<div>إجمالي البنود: <b>' + GM.money(gross) + '</b></div>' +
      (ddVal ? '<div>خصم على المستند: <b>' + GM.money(ddVal) + '</b></div>' : '') +
      '<div>الإجمالي قبل الضريبة: <b>' + GM.money(GM.netTotal(d)) + '</b></div>' +
      (taxRows || '<div class="muted">مفيش بند عليه ضريبة في الفاتورة دي.</div>') +
      '<div style="margin-top:4px">الإجمالي المستحق: <b>' + GM.money(GM.docTotal(d)) + '</b></div>' +
      '</div>' +
      '<p class="muted" style="font-size:11px;margin-top:10px">فاتورة ضريبية صادرة من نظام ' + esc(seller.name) + ' — ' + dmy(d.date) + '.</p>';
    document.body.classList.add('printing');
    setTimeout(function () { window.print(); document.body.classList.remove('printing'); }, 100);
  }
  /* ذيل طباعة عرض السعر: الصلاحية والملاحظات والشروط */
  function quotePrintFoot(d) {
    var q = (typeof QUOTES !== 'undefined' && QUOTES.quoteById) ? QUOTES.quoteById(db, d.id) : null;
    var exp = (q && q.expiryDate) || d.expiryDate || '';
    var note = (q && q.note) || d.note || '';
    var terms = (q && q.terms) || d.terms || '';
    var valid = (q && q.validDays) || d.validDays || '';
    return '<div class="p-tot" style="text-align:start;font-weight:400;font-size:12.5px;margin-top:10px">' +
      (exp ? '<div>صالح لحد: <b>' + dmy(exp) + '</b>' + (valid ? ' (' + GM.fmt(valid) + ' يوم من تاريخ العرض)' : '') + '</div>' : '') +
      '</div>' +
      (note ? '<div style="margin-top:10px;font-size:12.5px"><b>ملاحظات:</b><div style="margin-top:3px;line-height:1.7">' + esc(note) + '</div></div>' : '') +
      (terms ? '<div style="margin-top:8px;font-size:12.5px"><b>الشروط:</b><div style="margin-top:3px;line-height:1.7">' + esc(terms) + '</div></div>' : '');
  }
  function printDoc(d) {
    var hp = hidePrices();
    if (d.kind === 'expense') {
      var eAcc = (d.pay && d.pay[0]) ? (acc(d.pay[0].accountId) || {}).name : '';
      $('#printArea').innerHTML = '<div class="p-head"><div><h2>' + esc(db.meta.company) + '</h2><p>نظام الإدارة</p></div>' +
        '<div class="p-meta"><b>مصروف ' + esc(d.no) + '</b><br>التاريخ: ' + dmy(d.date) + '</div></div>' +
        '<table class="p-tbl"><thead><tr><th>البيان</th><th>القسم</th><th>يُخصم من</th><th>المبلغ</th></tr></thead><tbody>' +
        '<tr><td>' + esc(d.note || '—') + '</td><td>' + esc(GM.expCatName(db, d)) + '</td><td>' + esc(eAcc || '—') + '</td><td>' + GM.money(GM.docTotal(d)) + '</td></tr>' +
        '</tbody></table><div class="p-tot">الإجمالي: ' + GM.money(GM.docTotal(d)) + '</div>';
      document.body.classList.add('printing');
      setTimeout(function () { window.print(); document.body.classList.remove('printing'); }, 100);
      return;
    }
    if (d.kind === 'stocktake') {
      var stRows = (d.lines || []).map(function (l) {
        var it = item(l.itemId) || {};
        var u = GM.lineUnit(db, l) || it.unit || '';
        var diff = Number(l.diff) || 0;
        var col = diff > 0 ? '#1a7f37' : (diff < 0 ? '#b3261e' : '#666');
        return '<tr><td>' + esc(it.name || '—') + '</td><td>' + GM.fmt(l.counted) + (u ? ' ' + esc(u) : '') + '</td><td>' + GM.fmt(l.before) + (u ? ' ' + esc(u) : '') + '</td>' +
          '<td style="color:' + col + ';font-weight:700">' + (diff > 0 ? '+' : '') + GM.fmt(diff) + '</td></tr>';
      }).join('');
      var stDiff = (d.lines || []).filter(function (l) { return (Number(l.diff) || 0) !== 0; }).length;
      $('#printArea').innerHTML = '<div class="p-head"><div><h2>' + esc(db.meta.company) + '</h2><p>نظام الإدارة</p></div>' +
        '<div class="p-meta"><b>جرد مستقل ' + esc(d.no) + '</b><br>التاريخ: ' + dmy(d.date) + '<br>المخزن: ' + esc(whName(d.whId)) + '</div></div>' +
        '<table class="p-tbl"><thead><tr><th>الصنف</th><th>عدّ فعلي</th><th>رصيد قبل</th><th>الفرق</th></tr></thead><tbody>' + stRows + '</tbody></table>' +
        '<div class="p-tot">' + (d.lines || []).length + ' صنف اتعدّوا — ' + stDiff + ' عليهم فرق</div>' +
        '<p class="muted" style="font-size:11px">الفرق هو اللي اترحّل على المخزون كتسوية. الرصيد قبل هو رصيد الصنف قبل الترحيل.</p>';
      document.body.classList.add('printing');
      setTimeout(function () { window.print(); document.body.classList.remove('printing'); }, 100);
      return;
    }
    if (d.kind === 'transfer') {
      var tcp = Number(d.totalCost) || 0;
      var tprow = (d.lines || []).map(function (l) {
        var it = item(l.itemId);
        return '<tr><td>' + esc(it ? it.name : '—') + '</td><td>' + GM.fmt(l.qty) + (GM.lineUnit(db, l) ? ' ' + esc(GM.lineUnit(db, l)) : '') + '</td><td>' + GM.fmt(l.unitCost) + '</td><td>' + GM.fmt(l.cost) + '</td></tr>';
      }).join('');
      $('#printArea').innerHTML = '<div class="p-head"><div><h2>' + esc(db.meta.company) + '</h2><p>نظام الإدارة</p></div>' +
        '<div class="p-meta"><b>تحويل مخزون ' + esc(d.no) + '</b><br>التاريخ: ' + dmy(d.date) + '<br>من: ' + esc(whName(d.fromWh)) + '<br>إلى: ' + esc(whName(d.toWh)) + '</div></div>' +
        '<table class="p-tbl"><thead><tr><th>الصنف</th><th>الكمية</th><th>تكلفة الوحدة</th><th>القيمة</th></tr></thead><tbody>' + tprow + '</tbody></table>' +
        '<div class="p-tot">قيمة البضاعة المنقولة بتكلفتها: ' + GM.money(tcp) + '</div>' +
        '<p class="muted" style="font-size:11px">التحويل مابيغيّرش قيمة المخزون ولا بيعمل ربح.</p>';
      document.body.classList.add('printing');
      setTimeout(function () { window.print(); document.body.classList.remove('printing'); }, 100);
      return;
    }
    var ti = GM.taxInfo(db);
    var isTaxDoc = (d.kind === 'invoice' || d.kind === 'ret');
    /* الفاتورة الضريبية النظامية: قالب منفصل تمامًا، بيشتغل بس لما بيانات الضريبة كاملة.
       أي مستند تاني (أو فاتورة بضريبة ناقصة) بيفضل على القالب القديم زي ما هو. */
    if (isTaxDoc && !hp && ti.rate != null && String(ti.regNo || '').trim()) {
      printTaxInvoice(d, ti);
      return;
    }
    var hasTax = (Number(d.taxAmt) || 0) > 0;
    var taxCol = (isTaxDoc || hasTax) && !hp;
    var rows = (d.lines || []).map(function (l) {
      var uTxt = GM.lineUnit(db, l) ? ' ' + esc(GM.lineUnit(db, l)) : '';
      var taxCell = taxCol ? '<td>' + ((Number(l.taxRate) || 0) ? GM.fmt(l.taxAmt) + ' <span class="muted">(' + GM.fmt(l.taxRate) + '%)</span>' : '—') + '</td>' : '';
      if (hp) return '<tr><td>' + esc(item(l.itemId).name) + '</td><td>' + (l.type ? esc(l.type) : '—') + '</td><td>' + GM.fmt(l.qty) + uTxt + '</td><td>' + (l.pieces ? GM.fmt(l.pieces) : '—') + '</td></tr>';
      return '<tr><td>' + esc(item(l.itemId).name) + '</td><td>' + (l.type ? esc(l.type) : '—') + '</td><td>' + GM.fmt(l.qty) + uTxt + '</td><td>' + (l.pieces ? GM.fmt(l.pieces) : '—') + '</td><td>' + GM.fmt(l.price) + '</td><td>' + GM.fmt(l.qty * l.price) + '</td>' + taxCell + '</tr>';
    }).join('');
    var regLine = isTaxDoc ? ('<br>الرقم الضريبي: ' + (ti.regNo ? esc(ti.regNo) : '<b>مش مسجل</b>')) : '';
    var warn = '';
    if (isTaxDoc) {
      var miss = [];
      if (!ti.regNo) miss.push('رقم التسجيل الضريبي مش متسجل في الإعدادات');
      if (ti.rate == null && !hasTax) miss.push('نسبة الضريبة مش متسجلة في الإعدادات — مفيش ضريبة اتحسبت');
      if (miss.length) warn = '<div class="p-warn" style="border:1px solid #c00;border-radius:8px;padding:8px 10px;margin:10px 0;font-size:12px;color:#900"><b>فاتورة غير مكتملة — مش فاتورة ضريبية معتمدة:</b><br>' + miss.map(esc).join('<br>') + '</div>';
    }
    var rates = {};
    (d.lines || []).forEach(function (l) { var r = Number(l.taxRate) || 0; if (r) rates[r] = (rates[r] || 0) + (Number(l.taxAmt) || 0); });
    /* سطر الخصم في الطباعة: من غير كده السطور بتبان أعلى من الإجمالي على الورق */
    var ddVal = Math.abs(Number(d.extra) || 0);
    var discRows = (!hp && ddVal !== 0) ? ('<div>قبل الخصم: <b>' + GM.money(GM.netTotal(d) + ddVal) + '</b></div>' +
        '<div>خصم على المستند: <b>' + GM.money(ddVal) + '</b></div>') : '';
    var breakdown = '';
    if (!hp && (isTaxDoc || hasTax)) {
      breakdown = '<div class="p-tot" style="text-align:start">' +
        discRows +
        '<div>الإجمالي قبل الضريبة: <b>' + GM.money(GM.netTotal(d)) + '</b></div>' +
        Object.keys(rates).map(function (r) { return '<div>ضريبة ' + GM.fmt(Number(r)) + '%: <b>' + GM.money(rates[r]) + '</b></div>'; }).join('') +
        (!Object.keys(rates).length && ti.rate != null ? '<div class="muted">مفيش بند عليه ضريبة في الفاتورة دي.</div>' : '') +
        '<div style="margin-top:4px">الإجمالي: <b>' + GM.money(GM.docTotal(d)) + '</b></div>' +
        '</div>';
    } else if (discRows) {
      breakdown = '<div class="p-tot" style="text-align:start">' + discRows +
        '<div style="margin-top:4px">الإجمالي: <b>' + GM.money(GM.docTotal(d)) + '</b></div>' +
        '</div>';
    }
    $('#printArea').innerHTML = '<div class="p-head"><div><h2>' + esc(db.meta.company) + '</h2><p>نظام الإدارة</p>' + regLine + '</div><div class="p-meta"><b>' + (KIND[d.kind] ? KIND[d.kind].label : d.kind) + ' ' + esc(d.no) + '</b><br>التاريخ: ' + dmy(d.date) + '<br>الطرف: ' + esc(d.partnerId ? partner(d.partnerId).name : '—') + '</div></div>' +
      warn +
      '<table class="p-tbl"><thead><tr>' + (hp ? '<th>الصنف</th><th>النوع</th><th>الكمية</th><th>القطع</th>' : '<th>الصنف</th><th>النوع</th><th>الكمية</th><th>القطع</th><th>السعر</th><th>الإجمالي</th>' + (taxCol ? '<th>الضريبة</th>' : '')) + '</tr></thead><tbody>' + rows + '</tbody></table>' +
      (hp ? '' : (breakdown || '<div class="p-tot">الإجمالي: ' + GM.money(GM.docTotal(d)) + '</div>')) +
      (d.kind === 'quotation' && !hp ? quotePrintFoot(d) : '');
    document.body.classList.add('printing');
    setTimeout(function () { window.print(); document.body.classList.remove('printing'); }, 100);
  }

  /* ---------- stock ops ---------- */
  R.stock = function () {
    var trs = db.docs.filter(function (d) { return d.kind === 'transfer'; }).slice().reverse();
    var sts = db.docs.filter(function (d) { return d.kind === 'stocktake'; }).slice().reverse();
    var dms = db.docs.filter(function (d) { return d.kind === 'damage'; }).slice().reverse();
    function row(d, cols) { return '<tr><td class="mono">' + esc(d.no) + '</td><td>' + dmy(d.date) + '</td>' + cols + '<td class="row-act">' + (d.reversed ? '<span class="pill rev">معكوس</span>' : (revBtn(d, 'btn sm ghost desk-only') + revBtn(d, 'btn sm primary only-mobile'))) + '</td></tr>'; }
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
  /* خانة المخزن بالكتابة: موجود = يتختار، جديد = يتعمل ويتسجل ويتختار على طول */
  function whFieldHtml(label, selId, sugId, selected) {
    return '<label class="fld"><span>' + label + '</span>' +
      '<input id="' + selId + 'T" list="' + selId + 'L" autocomplete="off" placeholder="اكتب اسم المخزن" value="' + esc(whName(selected)) + '">' +
      '<datalist id="' + selId + 'L">' + db.whs.map(function (w) { return '<option value="' + esc(w.name) + '"></option>'; }).join('') + '</datalist>' +
      '<select id="' + selId + '" style="display:none">' + db.whs.map(function (w) { return '<option value="' + w.id + '"' + (w.id === selected ? ' selected' : '') + '>' + esc(w.name) + '</option>'; }).join('') + '</select>' +
      '<div id="' + sugId + '" style="margin-top:6px"></div></label>';
  }
  function bindWhField(selId, sugId) {
    var inp = $('#' + selId + 'T'), sel = $('#' + selId), sug = $('#' + sugId);
    if (!inp || !sel || inp.dataset.bound) return;
    inp.dataset.bound = '1';
    var curName = function () { return whName(sel.value); };
    var choose = function (id) {
      var o = sel.querySelector('option[value="' + id + '"]');
      if (!o) { o = document.createElement('option'); o.value = id; sel.appendChild(o); }
      var w = db.whs.filter(function (x) { return x.id === id; })[0];
      o.textContent = w ? w.name : '';
      sel.value = id; inp.value = w ? w.name : '';
      if (sug) sug.innerHTML = '';
      var dl = $('#' + selId + 'L');
      if (dl && w && !Array.prototype.some.call(dl.options, function (z) { return z.value === w.name; })) {
        var z2 = document.createElement('option'); z2.value = w.name; dl.appendChild(z2);
      }
    };
    var make = function (nm) {
      var w = { id: GM.uid('w'), name: nm, kind: 'mine', party: '' };
      db.whs.push(w);
      GM.log(db, 'إضافة مخزن من المستند', nm);
      save();
      choose(w.id);
      toast('اتضاف المخزن «' + nm + '» واتختار');
    };
    inp.onchange = function () {
      var nm = String(inp.value || '').trim();
      if (!nm) { inp.value = curName(); if (sug) sug.innerHTML = ''; return; }
      var hit = db.whs.filter(function (x) { return normAr(x.name) === normAr(nm); })[0];
      if (hit) { choose(hit.id); return; }
      if (!isOwner()) { inp.value = curName(); if (sug) sug.innerHTML = ''; return toast('«' + nm + '» مش موجود — إضافة المخازن للمالك بس', true); }
      var near = nearName(db.whs.map(function (x) { return x.name; }), nm);
      if (near) {
        var np = db.whs.filter(function (x) { return x.name === near.name; })[0];
        if (sug) sug.innerHTML = '<div style="border:1px solid var(--note-bd);background:var(--note-bg-2);border-radius:9px;padding:8px 10px;font-size:12px">' +
          'فيه بالفعل «' + esc(near.name) + '» — تقصده؟<div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap">' +
          '<button type="button" class="btn sm primary" data-whuse="' + np.id + '">أيوه، اختار «' + esc(near.name) + '»</button>' +
          '<button type="button" class="btn sm ghost" data-whnew="1">لأ، اعمل جديد «' + esc(nm) + '»</button></div></div>';
        var u = sug.querySelector('[data-whuse]'); if (u) u.onclick = function () { choose(u.getAttribute('data-whuse')); };
        var k = sug.querySelector('[data-whnew]'); if (k) k.onclick = function () { make(nm); };
        inp.value = curName();
        return;
      }
      make(nm);
    };
  }
  function transferForm() {
    if (!permCan('add', 'transfer')) return toast(permWhy('add', 'transfer'), true);
    if (db.whs.length < 2 && !isOwner()) return toast('لازم مخزنين على الأقل', true);
    if (!db.items.length) return toast('أضف صنف أول', true);
    var html = whFieldHtml('من مخزن', 'tfFrom', 'tfFromSug', (db.whs[0] || {}).id) +
      whFieldHtml('إلى مخزن', 'tfTo', 'tfToSug', (db.whs[1] || db.whs[0] || {}).id) +
      '<label class="fld"><span>الصنف</span><select id="tfItem">' + db.items.map(function (i) { return '<option value="' + i.id + '">' + esc(i.name) + ' — متاح ' + GM.fmt(GM.physical(db, i.id)) + '</option>'; }).join('') + '</select></label>' +
      '<label class="fld"><span>الكمية</span><input id="tfQty" type="number" min="0" step="0.01" value="1"></label>';
    openModal('تحويل مخزون', html, '<button class="btn ghost" data-close>إلغاء</button><button class="btn primary" id="tfOk">تحويل</button>');
    bindWhField('tfFrom', 'tfFromSug'); bindWhField('tfTo', 'tfToSug');
    $('#tfOk').onclick = function () {
      var r = act(function () { return GM.createTransfer(db, { fromWh: $('#tfFrom').value, toWh: $('#tfTo').value, lines: [{ itemId: $('#tfItem').value, qty: Number($('#tfQty').value) || 0 }] }); });
      if (r) { closeModal(); toast('تم التحويل'); }
    };
  }
  function stocktakeForm() {
    if (!db.items.length) return toast('أضف صنف أول', true);
    var rows = db.items.filter(function (i) { return !GM.isSet(i); }).map(function (i) {
      return '<tr><td>' + esc(i.name) + '</td><td>' + GM.fmt(GM.physical(db, i.id)) + '</td><td><input class="stk" data-id="' + i.id + '" type="number" step="0.01" placeholder="—"></td></tr>';
    }).join('');
    var whOpts = db.whs.map(function (w) { return '<option value="' + w.id + '">' + esc(w.name) + '</option>'; }).join('');
    openModal('جرد', '<p class="muted" style="margin:0 0 8px">اكتب العد الفعلي للأصناف اللي عدّيتها بس. أي خانة تسيبها فاضية يبقى الصنف مش متعدّ ومش هيتغير.</p>' +
      whFieldHtml('المخزن', 'stWh', 'stWhSug', (db.whs[0] || {}).id) +
      '<div class="tblwrap"><table class="tbl"><thead><tr><th>الصنف</th><th>الرصيد الحالي</th><th>العد الفعلي</th></tr></thead><tbody>' + rows + '</tbody></table></div>',
      '<button class="btn ghost" data-close>إلغاء</button><button class="btn primary" id="stOk">ترحيل الفروق</button>', true);
    bindWhField('stWh', 'stWhSug');
    $('#stOk').onclick = function () {
      var lines = [];
      var negBad = false;
      document.querySelectorAll('.stk').forEach(function (i) {
        if (String(i.value).trim() === '') return;
        if (!isFinite(Number(i.value)) || Number(i.value) < 0) { negBad = true; return; }
        lines.push({ itemId: i.dataset.id, counted: Number(i.value) });
      });
      if (negBad) return toast('العد الفعلي مينفعش يكون سالب — صحّح الخانات الحمرا', true);
      if (!lines.length) return toast('مفيش أصناف اتعدّت', true);
      var r = act(function () { return GM.createStocktake(db, { whId: $('#stWh').value, lines: lines }); });
      if (r) { closeModal(); toast('تم الجرد وترحيل الفروق'); }
    };
  }
  function damageForm() {
    if (!permCan('add', 'damage')) return toast(permWhy('add', 'damage'), true);
    if (!db.items.length) return toast('أضف صنف أول', true);
    var html = whFieldHtml('المخزن', 'dmWh', 'dmWhSug', (db.whs[0] || {}).id) +
      '<label class="fld"><span>الصنف</span><select id="dmItem">' + db.items.map(function (i) { return '<option value="' + i.id + '">' + esc(i.name) + '</option>'; }).join('') + '</select></label>' +
      '<label class="fld"><span>الكمية التالفة</span><input id="dmQty" type="number" min="0" step="0.01" value="1"></label>' +
      '<label class="fld"><span>السبب</span><input id="dmReason" type="text"></label>';
    openModal('تالف / مرفوض', html, '<button class="btn ghost" data-close>إلغاء</button><button class="btn primary" id="dmOk">تسجيل</button>');
    bindWhField('dmWh', 'dmWhSug');
    $('#dmOk').onclick = function () {
      var r = act(function () { return GM.createDamage(db, { whId: ($('#dmWh') || {}).value || 'w1', reason: $('#dmReason').value, lines: [{ itemId: $('#dmItem').value, qty: Number($('#dmQty').value) || 0 }] }); });
      if (r) { closeModal(); toast('اتسجل التالف'); }
    };
  }
  /* ---------- عروض الأسعار: الشاشة مربوطة بموديول QUOTES ----------
     الموديول بيمسك الحالة والصلاحية والخصم والتحويل، والشاشة بتقرا منه وبتكتب فيه.
     كل دالة في QUOTES بترجّع دفتر جديد (مبتعدلش اللي دخل)، فبننسخ الناتج على db. */
  function adoptQuoteBook(nb) {
    if (!nb) return;
    Object.keys(nb).forEach(function (k) { db[k] = nb[k]; });
  }
  function qAct(fn, okMsg) {
    try {
      var r = fn();
      if (r && r.error) { toast(r.error, true); return null; }
      if (r && r.book) adoptQuoteBook(r.book);
      save(); render();
      if (okMsg) toast(okMsg);
      return r;
    } catch (e) { toast('خطأ: ' + e.message, true); return null; }
  }
  function quotePill(st) {
    var cls = { draft: 'warn', sent: 'info', accepted: 'ok', rejected: 'rev', expired: 'rev', converted: 'ok', cancelled: 'rev' }[st] || 'warn';
    return '<span class="pill ' + cls + '">' + esc(QUOTES.STATUS_AR[st] || st) + '</span>';
  }
  function quoteForm(qid) {
    if (hidePrices()) return toast('حساب من غير أسعار ميعملش عروض سعر', true);
    var want = qid ? 'edit' : 'add';
    if (!permCan(want, 'quotation')) return toast(permWhy(want, 'quotation'), true);
    var customers = db.partners.filter(function (p) { return !p.kind || p.kind === 'customer'; });
    if (!customers.length) return toast('مفيش عميل مسجّل — أضف عميل من شاشة العملاء الأول، وبعدين اعمل العرض');
    if (!db.items.length) return toast('أضف صنف أول', true);
    var q = qid ? QUOTES.quoteById(db, qid) : null;
    if (qid && (!q || q.error)) return toast('عرض السعر مش موجود', true);
    var itemOpts = function (sel) {
      return db.items.map(function (i) { return '<option value="' + i.id + '"' + (i.id === sel ? ' selected' : '') + '>' + esc(i.name) + '</option>'; }).join('');
    };
    var rowHtml = function (l) {
      return '<tr><td><select class="qi">' + itemOpts(l.itemId) + '</select>' +
        (isOwner() ? '<button type="button" class="btn sm ghost" data-qni="1" style="margin-top:4px;width:100%;font-size:11.5px">صنف جديد +</button>' : '') + '</td>' +
        '<td><input class="qq" type="number" step="0.01" min="0" value="' + (Number(l.qty) || 0) + '"></td>' +
        '<td><input class="qp" type="number" step="0.01" min="0" value="' + moneyVal(l.price) + '"></td>' +
        '<td><select class="qd"><option value="percent"' + (l.discountType !== 'amount' ? ' selected' : '') + '>%</option>' +
        '<option value="amount"' + (l.discountType === 'amount' ? ' selected' : '') + '>ج.م</option></select></td>' +
        '<td><input class="qv" type="number" step="0.01" min="0" value="' + (Number(l.discount) || 0) + '"></td>' +
        '<td class="qsum"></td>' +
        '<td><button class="btn sm ghost" data-qdel="1">×</button></td></tr>';
    };
    var defLines = q ? q.lines : [{ itemId: db.items[0].id, qty: 1, price: Number(db.items[0].price) || 0, discountType: 'percent', discount: 0 }];
    var body = '<label class="fld"><span>العميل</span><select id="qPartner">' + customers.map(function (p) {
        return '<option value="' + p.id + '"' + (q && q.partnerId === p.id ? ' selected' : '') + '>' + esc(p.name) + '</option>';
      }).join('') + '</select></label>' +
      '<div style="display:flex;gap:8px"><label class="fld" style="flex:1"><span>التاريخ</span><input id="qDate" type="date" value="' + (q ? q.date : GM.today()) + '"></label>' +
      '<label class="fld" style="flex:1"><span>الصلاحية (يوم)</span><input id="qValid" type="number" min="0" step="1" value="' + (q ? q.validDays : QUOTES.DEFAULT_VALID_DAYS) + '"></label></div>' +
      '<div class="tblwrap"><table class="tbl"><thead><tr><th>الصنف</th><th>الكمية</th><th>السعر</th><th>خصم</th><th>قيمة الخصم</th><th>الإجمالي</th><th></th></tr></thead>' +
      '<tbody id="qLines">' + defLines.map(rowHtml).join('') + '</tbody></table></div>' +
      '<div id="qNiBox"></div>' +
      '<div class="qa" style="margin:8px 0;align-items:center"><button class="btn sm" id="qAdd">+ بند</button><span id="qTotal" style="margin-inline-start:auto;font-weight:700"></span></div>' +
      '<label class="fld"><span>خصم على المستند (ج.م)</span><input id="qDisc" type="number" min="0" step="0.01" value="' + (Number(q && q.docDiscount) || 0) + '"></label>' +
      '<label class="fld"><span>ملاحظات (بتطلع في الطباعة)</span><input id="qNote" value="' + esc(q ? q.note || '' : '') + '"></label>' +
      '<label class="fld"><span>شروط</span><input id="qTerms" value="' + esc(q ? q.terms || '' : '') + '"></label>';
    openModal(q ? 'تعديل عرض سعر ' + q.no : 'عرض سعر جديد', body,
      '<button class="btn ghost" data-close>إلغاء</button><button class="btn primary" id="qOk">حفظ</button>');
    var tb = $('#qLines');
    function readLines() {
      var out = [];
      tb.querySelectorAll('tr').forEach(function (tr) {
        out.push({
          itemId: tr.querySelector('.qi').value,
          qty: Number(tr.querySelector('.qq').value) || 0,
          price: moneyVal(tr.querySelector('.qp').value),
          discountType: tr.querySelector('.qd').value,
          discount: Number(tr.querySelector('.qv').value) || 0
        });
      });
      return out;
    }
    function redraw() {
      var sub = 0, disc = 0, tax = 0, total = 0;
      tb.querySelectorAll('tr').forEach(function (tr) {
        var m = QUOTES.lineMath(db, {
          itemId: tr.querySelector('.qi').value,
          qty: Number(tr.querySelector('.qq').value) || 0,
          price: moneyVal(tr.querySelector('.qp').value),
          discountType: tr.querySelector('.qd').value,
          discount: Number(tr.querySelector('.qv').value) || 0
        });
        sub += m.gross; disc += m.discountAmt; tax += m.taxAmt; total += m.total;
        tr.querySelector('.qsum').textContent = GM.fmt(m.total);
      });
      var dd = moneyVal(($('#qDisc') || {}).value);
      if (dd < 0) dd = 0;
      /* سقف خصم المستند = صافي البنود، وإلا الإجمالي يطلع سالب في الشاشة وفي المستند */
      var capDd = Math.max(0, sub - disc);
      var over = dd > capDd + 0.005;
      if (over) dd = capDd;
      var netAll = total - dd;
      $('#qTotal').textContent = 'الإجمالي ' + GM.money(netAll) + (disc ? ' — خصم بنود ' + GM.money(disc) : '') + (dd ? ' — خصم مستند ' + GM.money(dd) : '') + (tax ? ' — ضريبة ' + GM.money(tax) : '') + (over ? ' — الخصم اتسقّف على صافي البنود ' + GM.money(capDd) : '');
      if ($('#qTotal')) $('#qTotal').style.color = netAll <= 0 ? '#b3261e' : '';
    }
    if ($('#qDisc')) $('#qDisc').addEventListener('input', redraw);
    tb.addEventListener('input', redraw);
    tb.addEventListener('change', function (e) {
      var tr = e.target.closest('tr');
      if (tr && e.target.classList.contains('qi')) {
        var it = db.items.filter(function (i) { return i.id === e.target.value; })[0];
        if (it) tr.querySelector('.qp').value = moneyVal(it.price);   /* رقم خام — الفاصلة بتكسر input type=number */
      }
      redraw();
    });
    tb.addEventListener('click', function (e) {
      var qni = e.target.closest('[data-qni]');
      if (qni) {
        if (!isOwner()) return toast('إضافة صنف من هنا للمالك بس', true);
        var tr0 = qni.closest('tr'), box = $('#qNiBox');
        box.innerHTML = '<div style="margin:8px 0;padding:10px 12px;border:1px dashed var(--border);border-radius:10px;background:var(--note-bg-2)">' +
          '<div style="font-size:12px;font-weight:700;margin-bottom:8px">صنف جديد — بيتحفظ في الأصناف، وبيتختار في البند ده على طول</div>' +
          '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end">' +
          '<label class="fld" style="flex:2;min-width:140px;margin:0"><span>اسم الصنف</span><input id="qniName" placeholder="مثال: زاوية ٤٠×٤٠"></label>' +
          '<label class="fld" style="flex:1;min-width:90px;margin:0"><span>الوحدة</span><input id="qniUnit" placeholder="قطعة"></label>' +
          '<label class="fld" style="flex:1;min-width:100px;margin:0"><span>سعر الشراء</span><input id="qniBuy" type="number" min="0" step="0.01"></label>' +
          '<label class="fld" style="flex:1;min-width:100px;margin:0"><span>سعر البيع</span><input id="qniPrice" type="number" min="0" step="0.01"></label>' +
          '<button type="button" class="btn primary sm" id="qniSave">حفظ الصنف</button>' +
          '<button type="button" class="btn ghost sm" id="qniCancel">إلغاء</button></div></div>';
        $('#qniCancel').onclick = function () { box.innerHTML = ''; };
        $('#qniSave').onclick = function () {
          var r0 = createItemQuick({ name: $('#qniName').value, unit: $('#qniUnit').value, buy: $('#qniBuy').value, price: $('#qniPrice').value });
          if (r0.error) return toast(r0.error, true);
          var sel = tr0.querySelector('.qi');
          var o = document.createElement('option'); o.value = r0.ok.id; o.textContent = r0.ok.name; sel.appendChild(o); sel.value = r0.ok.id;
          tr0.querySelector('.qp').value = moneyVal(r0.ok.price);
          box.innerHTML = ''; redraw();
          toast(r0.dup ? ('الصنف موجود — اتختار: ' + r0.ok.name) : ('اتضاف الصنف «' + r0.ok.name + '» واتختار في البند'));
        };
        return;
      }
      var b = e.target.closest('[data-qdel]'); if (!b) return;
      if (tb.querySelectorAll('tr').length <= 1) return toast('لازم بند واحد على الأقل', true);
      b.closest('tr').remove(); redraw();
    });
    $('#qAdd').onclick = function () {
      tb.insertAdjacentHTML('beforeend', rowHtml({ itemId: db.items[0].id, qty: 1, price: Number(db.items[0].price) || 0, discountType: 'percent', discount: 0 }));
      redraw();
    };
    $('#qOk').onclick = function () {
      if (lockNow('qOk')) return;
      var data = {
        partnerId: $('#qPartner').value,
        date: $('#qDate').value || GM.today(),
        validDays: $('#qValid').value,
        note: $('#qNote').value,
        terms: $('#qTerms').value,
        docDiscount: moneyVal(($('#qDisc') || {}).value),
        lines: readLines()
      };
      var r = qid ? QUOTES.updateQuote(db, qid, data) : QUOTES.createQuote(db, data);
      if (r && r.error) return toast(r.error, true);
      adoptQuoteBook(r.book);
      save(); closeModal(); render();
      toast(qid ? 'اتحفظ تعديل ' + r.ok.no : 'عرض سعر ' + r.ok.no + ' — صالح لحد ' + r.ok.expiryDate);
    };
    redraw();
  }
  R.quotations = function () {
    var qs = QUOTES.listQuotes(db);
    var open = qs.filter(function (q) { return QUOTES.FINAL.indexOf(q.effectiveStatus) < 0; });
    var sum = open.reduce(function (s2, q) { var t = QUOTES.quoteTotals(db, q); return s2 + (t.error ? 0 : t.total); }, 0);
    var acts = function (q) {
      var s2 = q.effectiveStatus, b = [];
      /* مسودة انتهت صلاحيتها = لسه مسودة: تتعدل وتتبعت، مش طريق مسدود */
      if (s2 === 'draft' || (q.status === 'draft' && s2 === 'expired')) {
        if (permCan('edit', 'quotation')) b.push('<button class="btn sm ghost" data-qedit="' + q.id + '">تعديل</button>');
        if (permCan('add', 'quotation')) b.push('<button class="btn sm" data-qsend="' + q.id + '">إرسال</button>');
      }
      if (s2 === 'sent') {
        if (permCan('approve', 'quotation')) b.push('<button class="btn sm primary" data-qaccept="' + q.id + '">قبول</button>');
        b.push('<button class="btn sm ghost" data-qreject="' + q.id + '">رفض</button>');
      }
      /* مسودة منتهية ملهاش تحويل — لازم تتبعت وتتقبل الأول */
      if ((s2 === 'accepted' || s2 === 'expired') && q.status !== 'draft') b.push('<button class="btn sm primary" data-qconv="' + q.id + '">تحويل لأمر بيع</button>');
      if (QUOTES.FINAL.indexOf(s2) < 0) b.push('<button class="btn sm ghost" data-qcancel="' + q.id + '">إلغاء</button>');
      b.push('<button class="btn sm ghost" data-print="' + q.id + '">طباعة</button>');
      return '<button class="btn sm primary only-mobile" data-view="' + q.id + '">إجراءات</button><span class="desk-only">' + b.join(' ') + '</span>';
    };
    /* على الموبايل: العميل ومعاه التاريخ والصلاحية تحت بعض، عشان الأزرار متتقصّش */
    var rows = qs.map(function (q) {
      var t = QUOTES.quoteTotals(db, q);
      return '<tr><td class="mono">' + esc(q.no) + '</td>' +
        '<td class="desk-only">' + q.date + '</td>' +
        '<td>' + esc(q.partnerName || partner(q.partnerId).name) +
          '<div class="muted only-mobile" style="font-size:11px">صالح لحد ' + (q.expiryDate ? dmy(q.expiryDate) : '—') + '</div></td>' +
        '<td class="desk-only">' + (q.expiryDate || '—') + '</td>' +
        '<td>' + money2(t.error ? 0 : t.total) + '</td><td>' + quotePill(q.effectiveStatus) + '</td>' +
        '<td class="row-act">' + acts(q) + '</td></tr>';
    }).join('');
    return pageHead('عروض الأسعار', 'مسودة → إرسال → قبول → أمر بيع، بالصلاحية والخصم', '<button class="btn primary" data-act="newQuote">+ عرض سعر</button>') +
      '<div class="card">' + (qs.length
        ? '<div class="tblwrap"><table class="tbl"><thead><tr><th>الرقم</th><th class="desk-only">التاريخ</th><th>العميل</th><th class="desk-only">الصلاحية</th><th>الإجمالي</th><th>الحالة</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
          '<div style="padding:8px 16px 14px" class="muted">' + open.length + ' عرض مفتوح — إجمالي ' + money2(sum) + '</div>'
        : '<p class="empty">مفيش عروض أسعار.</p>') + '</div>';
  };
  R.returns = function () {
    var rs = db.docs.filter(function (d) { return d.kind === 'ret'; }).slice().reverse();
    return '<div class="page-head"><div><h1>المرتجعات</h1></div><div class="qa"><button class="btn primary" data-act="newReturn">+ مرتجع</button></div></div>' +
      '<div class="card">' + (rs.length ? '<table class="tbl"><thead><tr><th>الرقم</th><th>التاريخ</th><th>النوع</th><th>الطرف</th><th>الإجمالي</th><th></th></tr></thead><tbody>' +
        rs.map(function (d) {
          return '<tr><td class="mono">' + esc(d.no) + '</td><td>' + dmy(d.date) + '</td><td>' + (d.dir === 'in' ? 'مرتجع عميل' : 'مرتجع لمورد') + '</td><td>' + esc(partner(d.partnerId).name) + '</td><td>' + money3(GM.docTotal(d)) + '</td>' +
            '<td class="row-act">' + (d.reversed ? '<span class="pill rev">معكوس</span>' : revBtn(d)) + '</td></tr>';
        }).join('') + '</tbody></table>' : '<p class="empty">مفيش مرتجعات.</p>') + '</div>';
  };

  /* ---------- users & session ---------- */
  var SESSION = null;
  /* الجلسة بتتحفظ على الجهاز، وب تتقفل لوحدها بعد ٣٠ دقيقة من غير أي تفاعل
     (جهاز مشترك في المكتب). آخر تفاعل بيتكتب في localStorage. */
  var SESS_KEY = 'gm_session', IDLE_MS = 30 * 60 * 1000, _sessAt = 0;
  /* ---------- ترحيل الأرقام السرية القديمة ----------
     الأرقام اللي اتخزنت صريحة قبل التشفير بتتحول hash وقت تحميل البرنامج،
     مش بس أول دخول. بيكتب على قايمة المستخدمين بس؛ دفتر الشركة بيتصلح
     بعد الدخول (saveUsers) عشان جهاز بحساب من غير أسعار ممنوع يكتب الدفتر. */
  function scrubBookPins() {
    try {
      if (typeof db === 'undefined' || !db || db.v !== 1) return;
      if (hidePrices()) return;
      var a = usersList() || [];
      var dirty = false;
      (db.users || []).forEach(function (b) {
        if (!b) return;
        var m = null;
        for (var i = 0; i < a.length; i++) if (a[i] && a[i].id === b.id) { m = a[i]; break; }
        if (m && m.pinHash && (b.pin || !b.pinHash)) { b.pinHash = m.pinHash; b.pinSalt = m.pinSalt; delete b.pin; dirty = true; }
      });
      if (dirty) save();
    } catch (e) { }
  }
  function migratePinsLocal() {
    try {
      if (!USERS.cryptoOk()) return;
      var a = usersList();
      if (!a || !a.length) return;
      var todo = a.filter(USERS.needsHash);
      if (!todo.length) { scrubBookPins(); return; }
      Promise.all(todo.map(function (u) { return USERS.setPin(u, u.pin); })).then(function (res) {
        if (!res.some(Boolean)) return;
        try { localStorage.setItem(USERS_KEY, JSON.stringify(a)); } catch (e) { }
        scrubBookPins();
      }).catch(function () { });
    } catch (e2) { }
  }
  function sessWrite(at) {
    if (!SESSION) return;
    _sessAt = at || Date.now();
    try { localStorage.setItem(SESS_KEY, JSON.stringify({ id: SESSION.id, name: SESSION.name, phone: SESSION.phone || '', at: _sessAt })); } catch (e) { }
  }
  function sessTouch() { if (SESSION && Date.now() - _sessAt > 60000) sessWrite(); }
  function sessClear() { try { localStorage.removeItem(SESS_KEY); } catch (e) { } _sessAt = 0; }
  function sessIdleLeft() {
    if (!SESSION) return 0;
    return Math.max(0, IDLE_MS - (Date.now() - _sessAt));
  }
  function sessRestore() {
    try {
      var st = JSON.parse(localStorage.getItem(SESS_KEY) || 'null');
      if (!st || !st.id) return false;
      _sessAt = Number(st.at) || 0;
      if (!_sessAt || Date.now() - _sessAt > IDLE_MS) { sessClear(); return false; }
      var u = (usersEnsure() || []).filter(function (x) { return x.id === st.id; })[0];
      if (!u) { sessClear(); return false; }
      SESSION = { id: u.id, name: u.name, phone: u.phone || '' };
      try { GM.setActor(u.name); } catch (e2) { }
      return true;
    } catch (e) { return false; }
  }
  var ROUTE_ROLES = {
    '#/': ['admin', 'accountant', 'store', 'sales', 'viewer', 'dataentry'],
    '#/auditcheck': ['admin', 'accountant'],
    '#/conflicts': ['admin', 'accountant'],
    '#/companies': ['admin'],
    '#/group': ['admin'],
    '#/otherstock': ['admin', 'store', 'accountant'],
    '#/crossco': ['admin', 'accountant'],
    '#/plastics': ['admin', 'accountant', 'store'],
    '#/plastics/runs': ['admin', 'accountant', 'store'],
    '#/plastics/mould': ['admin', 'accountant'],
    '#/plastics/partners': ['admin'],
    '#/items': ['admin', 'store', 'sales', 'accountant', 'dataentry'],
    '#/consumables': ['admin', 'store', 'dataentry'],
    '#/stock': ['admin', 'store'],
    '#/purchases': ['admin', 'store', 'dataentry'],
    '#/grn': ['admin', 'store', 'accountant', 'dataentry'],
    '#/production': ['admin', 'store', 'dataentry'],
    '#/prodorders': ['admin', 'store', 'dataentry'],
    '#/stages': ['admin', 'store'],
    '#/labor': ['admin', 'accountant'],
    '#/prodreports': ['admin', 'store', 'accountant'],
    '#/sales': ['admin', 'sales', 'dataentry'],
    '#/quotations': ['admin', 'sales', 'dataentry'],
    '#/returns': ['admin', 'sales'],
    '#/deliveries': ['admin', 'store', 'sales', 'accountant'],
    '#/movements': ['admin', 'store', 'accountant'],
    '#/warehouses': ['admin', 'store'],
    '#/transfer': ['admin', 'store'],
    '#/stocktake': ['admin', 'store'],
    '#/damage': ['admin', 'store'],
    '#/customers': ['admin', 'sales', 'accountant'],
    '#/suppliers': ['admin', 'store', 'accountant'],
    '#/accounts': ['admin', 'accountant'],
    '#/collect': ['admin', 'accountant'],
    '#/pay': ['admin', 'accountant'],
    '#/acctransfer': ['admin', 'accountant'],
    '#/expenses': ['admin', 'accountant'],
    '#/moves': ['admin', 'accountant'],
    '#/assets': ['admin', 'accountant'],
    '#/invoices': ['admin', 'sales', 'accountant'],
    '#/finance': ['admin', 'accountant'],
    '#/reports': ['admin', 'accountant', 'viewer'],
    '#/partners': ['admin', 'sales', 'store'],
    '#/docs': ['admin', 'accountant', 'store', 'sales', 'viewer', 'dataentry'],
    '#/inbox': ['admin', 'accountant', 'sales', 'store', 'viewer'],
    '#/settings': ['admin'],
    '#/audit': ['admin', 'accountant'],
    '#/users': ['admin'],
    '#/roles': ['admin'],
    '#/partnerCalc': ['admin', 'accountant'],
    '#/ghoneimShare': ['admin', 'accountant'],
    '#/partnerAcc': ['admin', 'accountant'],
    '#/ownerAcc': ['admin'],
    '#/truecost': ['admin', 'accountant', 'store', 'viewer'],
    '#/insights': ['admin', 'accountant', 'sales', 'store', 'viewer']
  };
  var ALL_ROUTES = ['#/','#/reports','#/sales','#/quotations','#/deliveries','#/invoices','#/returns','#/purchases','#/grn','#/items','#/consumables','#/warehouses','#/transfer','#/stocktake','#/damage','#/movements','#/stock','#/prodorders','#/production','#/stages','#/labor','#/prodreports','#/customers','#/suppliers','#/partners','#/accounts','#/collect','#/pay','#/acctransfer','#/expenses','#/assets','#/moves','#/finance','#/reconcile','#/docs','#/inbox','#/users','#/roles','#/whatsapp','#/settings','#/audit','#/auditcheck','#/conflicts','#/partnerCalc','#/ghoneimShare','#/partnerAcc','#/ownerAcc','#/truecost','#/insights','#/team','#/companies','#/group','#/otherstock','#/crossco','#/plastics','#/plastics/runs','#/plastics/mould','#/plastics/partners'];
  var ROLES_KEY = 'gm_roles';
  var PARTNER_VIEW_ONLY = ['#/partners', '#/customers', '#/suppliers'];
  /* شاشات إدارة النظام: للمالك بس. المحاسب بيدخل كل شاشات الشغل ما عداها. */
  /* المحاسب زي المالك: الإعدادات مفتوحة له. إدارة المستخدمين والصلاحيات والشركات لأ. */
  var ACCOUNTANT_HIDDEN = ['#/users', '#/roles', '#/companies', '#/group'];
  function makeDefaultRoles() {
    var base = {
      admin: { name: 'المالك', screens: '*', noPrices: false, readOnly: false },
      /* المحاسب مابيشوفش أسعار ولا تكاليف افتراضيًا — وده قابل للتغيير من شاشة الصلاحيات */
      accountant: { name: 'محاسب', screens: [], noPrices: true, readOnly: false },
      store: { name: 'مخزن', screens: [], noPrices: true, readOnly: false },
      sales: { name: 'مبيعات', screens: [], noPrices: false, readOnly: false },
      dataentry: { name: 'إدخال بيانات', screens: [], noPrices: true, readOnly: false },
      partner: { name: 'شريك', screens: ['#/', '#/reports'], noPrices: false, readOnly: true },
      viewer: { name: 'قراءة فقط', screens: '*', noPrices: false, readOnly: true },
      /* «موظف» هو الدور اللي مصفوفة الصلاحيات بتستخدمه للمخزن والمبيعات والإدخال.
         قبل كده ماكانش له مدخل في الخرائط، فأي مستخدم متسجل بيه كان بياخد صفر
         على كل الشاشات في حين إن المصفوفة بتديه صلاحيات. */
      employee: { name: 'موظف', screens: [], noPrices: false, readOnly: false }
    };
    /* شاشات الموظف: اللي المصفوفة بتديه عليها «يشوف» على الأقل */
    var EMP_SCREENS = ['#/', '#/reports', '#/sales', '#/quotations', '#/deliveries', '#/invoices', '#/returns',
      '#/purchases', '#/grn', '#/items', '#/consumables', '#/warehouses', '#/stock', '#/movements', '#/stocktake',
      '#/transfer', '#/damage', '#/customers', '#/suppliers', '#/partners', '#/collect', '#/pay', '#/expenses',
      '#/assets', '#/docs', '#/inbox', '#/truecost', '#/insights'];
    Object.keys(base).forEach(function (k) {
      if (base[k].screens === '*' || (base[k].screens || []).length) return;
      base[k].screens = ALL_ROUTES.filter(function (h) { var rr = ROUTE_ROLES[h]; return !rr || rr.indexOf(k) >= 0; });
    });
    var lvOf = function (sc, n) { var m = {}; if (sc === '*') ALL_ROUTES.forEach(function (h) { m[h] = n; }); else (sc || []).forEach(function (h) { m[h] = n; }); return m; };
    base.admin.levels = lvOf('*', 3);
    /* المحاسب = المالك ناقص المسح: كل شاشات الشغل، ما عدا إدارة النظام.
       ده الافتراضي وقت إنشاء الشركة بس — أي شركة ليها مستويات محفوظة بتفضل زي ما هي. */
    base.accountant.screens = ALL_ROUTES.filter(function (h) { return ACCOUNTANT_HIDDEN.indexOf(h) < 0; });
    base.accountant.levels = lvOf(base.accountant.screens, 3);
    ['store', 'sales', 'dataentry'].forEach(function (k) { base[k].levels = lvOf(base[k].screens, 2); });
    ['partner', 'viewer'].forEach(function (k) { base[k].levels = lvOf(base[k].screens, 1); });
    base.employee.screens = EMP_SCREENS.slice();
    base.employee.levels = lvOf(base.employee.screens, 2);
    /* العملاء والموردين: عرض بس لكل دور غير المالك والمحاسب (قرار الكابتن). */
    PARTNER_VIEW_ONLY.forEach(function (h) {
      ['store', 'sales', 'dataentry', 'employee', 'partner', 'viewer'].forEach(function (k) {
        if (base[k].levels && base[k].levels[h]) base[k].levels[h] = 1;
      });
    });
    return base;
  }
  /* الأدوار واحدة لكل الشركات: الشخص له دور مختلف في كل شركة، بس الدور نفسه معرّف مرة واحدة */
  var _rolesCache = null, _rolesFixed = false;
  function ensureRoles(d) {
    if (!_rolesCache) {
      try { _rolesCache = JSON.parse(localStorage.getItem(ROLES_KEY) || 'null'); } catch (e) { _rolesCache = null; }
      if (!_rolesCache || typeof _rolesCache !== 'object' || !Object.keys(_rolesCache).length) {
        _rolesCache = (d && d.rolesCfg && typeof d.rolesCfg === 'object' && Object.keys(d.rolesCfg).length)
          ? JSON.parse(JSON.stringify(d.rolesCfg)) : makeDefaultRoles();
        try { localStorage.setItem(ROLES_KEY, JSON.stringify(_rolesCache)); } catch (e2) { }
      }
    }
    /* خرائط محفوظة من نسخ قديمة ناقصة مفاتيح: الشاشة اللي مش في الخريطة بتتقرا صفر،
       فالمحاسب كان مقفول من شاشات المستندات. بنضيف اللي الدور مستحقه بمستواه هو،
       واللي اتحدد صراحةً مبيتلمسش. */
    if (!_rolesFixed) {
      _rolesFixed = true;
      /* خرائط محفوظة من نسخة قديمة ممكن تكون ناقصة دور كامل (زي «موظف»).
         من غير السطر ده، أي مستخدم بالدور ده بياخد مستوى صفر على كل شاشة. */
      var defs = makeDefaultRoles(), added = false;
      Object.keys(defs).forEach(function (k) { if (!_rolesCache[k]) { _rolesCache[k] = defs[k]; added = true; } });
      if (added) { try { localStorage.setItem(ROLES_KEY, JSON.stringify(_rolesCache)); } catch (e4) { } }
      if (typeof ROLEFIX !== 'undefined') {
        var ch = ROLEFIX.reconcile(_rolesCache, ALL_ROUTES, makeDefaultRoles());
        if (ch && ch.length) {
          try { localStorage.setItem(ROLES_KEY, JSON.stringify(_rolesCache)); } catch (e3) { }
          if (d) d.rolesCfg = _rolesCache;
        }
      }
    }
    if (d) d.rolesCfg = _rolesCache;
    return _rolesCache;
  }
  /* الجهاز اللي انضم بكود دعوة مش مالك: دوره جاي من الدعوة (محاسب)،
     فبيشتغل بصلاحيات المحاسب — مش شايف أسعار ولا تكاليف، ومابيعملش حاجات المالك. */
  function memberRole() {
    try { return String(localStorage.getItem('gm_member_role:' + coActive()) || ''); } catch (e) { return ''; }
  }
  function memberRoleSet(k) {
    try { if (k) localStorage.setItem('gm_member_role:' + coActive(), String(k)); } catch (e) { }
  }
  function role() { if (!SESSION) return memberRole() || 'admin'; var k = myRoleKey(); return k || 'viewer'; }
  function roleCfg() {
    var k = role(), all = ensureRoles(db);
    if (all[k]) return all[k];
    /* دور مكتوب بمفردات المصفوفة (employee) ومش في الخرائط: بنستخدم صف الموظف */
    if (typeof PERM !== 'undefined' && PERM.canon(k) === 'employee' && all.employee) return all.employee;
    return { name: 'بدون صلاحية', levels: {}, noPrices: true, readOnly: true };
  }
  function roleName(k) { var c = ensureRoles(db)[k]; return c ? c.name : k; }
  /* كل شاشة ليها مستوى: 0 مخفي | 1 عرض | 2 إضافة وتعديل | 3 كامل (حذف وترحيل) */
  function roleLevels(c) {
    if (!c) return {};
    if (c.levels && typeof c.levels === 'object' && Object.keys(c.levels).length) return c.levels;
    var m = {};
    if (c.screens === '*') { ALL_ROUTES.forEach(function (h) { m[h] = c.readOnly ? 1 : 3; }); return m; }
    (c.screens || []).forEach(function (h) { m[h] = c.readOnly ? 1 : 2; });
    return m;
  }
  var OWNER_ONLY = { '#/users': 1, '#/roles': 1, '#/ownerAcc': 1 };
  function lvl(h) {
    h = canonRoute(h || location.hash || '#/');
    if (!SESSION) return 3;
    if (isOwner()) return 3;
    if (OWNER_ONLY[h]) return 0;
    if (h === '#/companies') return myCompanies().length > 1 ? 1 : 0;
    if (h === '#/group') return myCompanies().length > 1 ? 1 : 0;
    var all = ensureRoles(db), c = all[role()];
    if (!c && typeof PERM !== 'undefined' && PERM.canon(role()) === 'employee') c = all.employee;
    return Number(roleLevels(c)[h] || 0);
  }
  /* أسماء بديلة للشاشات: #/expense و #/parties مكتوبين في كذا مكان وفي كلام الكابتن،
     وكانوا بيرجعوا «الشاشة دي مش ضمن صلاحيتك» لأنهم مش في خريطة المسارات. */
  var ROUTE_ALIAS = { '#/expense': '#/expenses', '#/parties': '#/partners', '#/customer': '#/customers', '#/supplier': '#/suppliers' };
  function canonRoute(h) { return ROUTE_ALIAS[h] || h; }
  function allowed(h) { h = canonRoute(h); return lvl(h) > 0; }
  /* قرار الصلاحية بييجي من مصفوفة roles.js وقت التشغيل — مفيش صلاحية مكتوبة هنا */
  /* الصلاحيات مش محمّلة = مفيش كتابة. القراءة والشاشات تفضل شغالة عشان البرنامج مايقفش،
     بس أي إضافة أو تعديل أو مسح أو عكس أو اعتماد يترفض برسالة واضحة، وبانر ثابت فوق. */
  function permLoaded() { return typeof PERM !== 'undefined' && !!PERM && typeof PERM.loaded === 'function' && PERM.loaded(); }
  /* إلغاءات المستخدم بعينه: {userId: {entity: {action: false}}} — الكابتن بيلغي صلاحية شخص مش دور */
  var PERM_OVER = 'gm_perm_over';
  function permOverAll() { try { var o = JSON.parse(localStorage.getItem(PERM_OVER) || '{}'); return (o && typeof o === 'object') ? o : {}; } catch (e) { return {}; } }
  function permOverSet(o) { try { localStorage.setItem(PERM_OVER, JSON.stringify(o || {})); } catch (e) { } }
  function permOverMe() {
    var u = meUser();
    if (!u) return null;
    var o = permOverAll()[u.id];
    return (o && typeof o === 'object' && Object.keys(o).length) ? o : null;
  }
  /* ---------- مصدر صلاحيات واحد ----------
     خريطة الشاشات والمستويات المحفوظة (شاشة «الصلاحيات والأدوار») هي الحكم الوحيد.
     مصفوفة roles.js بقت القيمة الابتدائية وقت إنشاء الشركة بس — مفيش حكم تاني بيشتغل
     معاها، عشان اللي المالك بيعلّمه في الشاشة ينفّذ فعلًا. */
  var KIND_ROUTE = {
    invoice: '#/invoices', sale: '#/sales', salesOrder: '#/sales', quotation: '#/quotations',
    purchase: '#/purchases', purchaseOrder: '#/purchases', grn: '#/grn', delivery: '#/deliveries',
    ret: '#/returns', return: '#/returns', expense: '#/expenses', income: '#/finance',
    salary: '#/expenses', opening: '#/expenses', asset: '#/assets',
    receipt: '#/collect', collection: '#/collect', payment: '#/pay', supplierPayment: '#/pay',
    cheque: '#/pay', acctransfer: '#/acctransfer',
    item: '#/items', partner: '#/partners', stocktake: '#/stocktake',
    damage: '#/damage', production: '#/production', prodorder: '#/production',
    transfer: '#/transfer', cxout: '#/crossco', cxin: '#/crossco',
    partnerShare: '#/partnerCalc'
  };
  var LVL_NEED = { view: 1, add: 2, edit: 2, delete: 3, approve: 3 };
  /* إلغاءات المستخدم بعينه لسه بتشتغل: دي إلغاءات شخص مش دور */
  function permOverDeny(action, kind) {
    var ov = permOverMe();
    if (!ov) return false;
    var e = (typeof PERM !== 'undefined' && PERM.entityOfKind) ? (PERM.entityOfKind(kind) || '') : '';
    var hit = function (o) { return !!o && (o[action] === false || o['*'] === false); };
    return hit(ov['*']) || (!!e && hit(ov[e]));
  }
  /* المستندات المالية: مصفوفة المستندات هي المرجع، مش مستوى الشاشة.
     مستوى الشاشة بيقول «الشاشة دي مفتوحة»، لكن **مين** يعمل سند تحصيل أو دفع أو
     مصروف ده قرار مصفوفة المستندات (roles.js). قبل كده كان مستوى الشاشة لوحده كفاية،
     فأي دور عنده «إضافة» على #/collect كان يقدر يعمل سند تحصيل — وده ثقب مالي حقيقي. */
  var MONEY_KINDS = { receipt: 1, collection: 1, payment: 1, supplierPayment: 1, expense: 1,
    income: 1, salary: 1, opening: 1, acctransfer: 1, cheque: 1, partnerShare: 1 };
  function matrixAllows(action, kind) {
    if (typeof PERM === 'undefined' || !PERM.canOnDoc) return false;
    var rk = '';
    try { rk = myRoleKey() || role(); } catch (eR) { try { rk = role(); } catch (eR2) { rk = ''; } }
    try { return !!PERM.canOnDoc(rk, action, kind); } catch (eP) { return false; }
  }
  function permCan(action, kind) {
    if (!permLoaded()) return action === 'view';
    var h = KIND_ROUTE[kind] || '';
    if (!h) return false;
    if (lvl(h) < (LVL_NEED[action] || 3)) return false;
    if (permOverDeny(action, kind)) return false;
    /* الفلوس: لازم المصفوفة توافق كمان — الشاشة لوحدها مش إذن */
    if (action !== 'view' && MONEY_KINDS[kind] && !matrixAllows(action, kind)) return false;
    return true;
  }
  /* الحذف للمالك بس، وفي مستندات الشغل اللي الكابتن حددها — مش الإعدادات ولا المستخدمين ولا التقارير */
  var DEL_KINDS = ['purchase', 'sale', 'invoice', 'ret', 'receipt', 'payment'];
  function canDelKind(kind) { return isOwner() && DEL_KINDS.indexOf(kind) >= 0; }
  /* عكس المستند = صلاحية اعتماد على نوع المستند ده، مش على مستوى الشاشة */
  function revBtn(d, cls) {
    var out = '';
    if (permCan('approve', d.kind)) out += '<button class="' + (cls || 'btn sm ghost') + '" data-rev="' + d.id + '" data-kind="' + d.kind + '">عكس</button>';
    if (canDelKind(d.kind) && !d.reversed) out += '<button class="btn sm danger" data-del-doc="' + d.id + '">حذف</button>';
    return out;
  }
  function revDocBtn(d) {
    var out = '';
    if (permCan('approve', d.kind)) out += '<button class="btn danger" id="dRev">عكس المستند</button>';
    if (canDelKind(d.kind) && !d.reversed) out += '<button class="btn danger" id="dDel">حذف المستند</button>';
    return out;
  }
  /* الشاشة نفسها محكومة بالمستوى المحفوظ (lvl) — مفيش فلتر تاني فوقه */
  function permScreen() { return true; }
  function permDeadMsg() { return 'الصلاحيات مش محمّلة، أعد تحميل الصفحة'; }
  function permBanner() {
    var b = document.getElementById('permBar');
    var need = !permLoaded() && !!coActive() && !document.querySelector('.login');
    if (!need) { if (b && b.parentNode) b.parentNode.removeChild(b); return; }
    if (b) return;
    b = document.createElement('div'); b.id = 'permBar';
    b.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:9998;background:#7a4a00;color:#fff;' +
      'padding:7px 10px;font-size:13px;direction:rtl;text-align:center;box-shadow:0 2px 8px rgba(0,0,0,.3)';
    b.textContent = '⚠ الصلاحيات مش محمّلة — البرنامج فاتح للقراءة بس. أعد تحميل الصفحة.';
    document.body.appendChild(b);
  }
  function permWhy(action, kind) {
    var e = (typeof PERM !== 'undefined' && PERM.entityOfKind(kind)) || '';
    var ent = (typeof ROLES !== 'undefined' && e && ROLES.entityOf(e)) || null;
    /* الجملة بعد «إنك» لازم تبقى بصيغة المخاطب: «إنك تضيف» مش «إنك يضيف» */
    var ar = { add: 'تضيف', edit: 'تعدّل', 'delete': 'تمسح', approve: 'تعتمد', view: 'تشوف' }[action] || action;
    return 'صلاحيتك ماتسمحش إنك ' + ar + ' ' + ((ent && ent.ar) || 'المستند ده');
  }
  function canEdit(h) { return lvl(h || location.hash) >= 2; }
  function canFull(h) { return lvl(h || location.hash) >= 3; }
  function readOnly() { return !canEdit(); }
  /* «من غير أسعار» بيتقرا من خريطة الدور المحفوظة. وخريطة قديمة مكتوب فيهاش العلم ده
     أصلاً (اتعملت قبل ما الخيار يتولد) كانت بتتقري «مسموح بالأسعار» — يعني الصلاحية
     بتتفتح لوحدها على شركة قديمة. الغياب بيرجع لافتراضي الدور، مش لفتح الأسعار. */
  function roleDefaultNoPrices(key) {
    var defs = makeDefaultRoles();
    var c = defs[key] || (typeof PERM !== 'undefined' ? defs[PERM.canon(key)] : null);
    return !!(c && c.noPrices);
  }
  function hidePrices() {
    var c = roleCfg();
    if (c && typeof c.noPrices === 'boolean') return c.noPrices;
    return roleDefaultNoPrices(role());
  }
  /* مسار واحد للفلوس: أي رقم فلوس بيطلع من هنا. لو الدور من غير أسعار بترجّع ••• */
  /* أي رقم فلوس بيدخل الدفتر بيتقرب لأقرب قرش: مفيش 140.625 في دفتر فلوس */
  function moneyVal(n) { var v = Number(n); if (!isFinite(v)) return 0; return Math.round(v * 100) / 100; }
  function money2(n) { return hidePrices() ? '•••' : GM.money(n); }
  /* نفس الحجب من غير «ج.م» — لخلايا الجداول اللي عمودها بيقول العملة */
  function money3(n) { return hidePrices() ? '•••' : GM.fmt(n); }
  /* رصيد طرف لدور ممنوع من الأسعار: بيتخفي بالكامل. ممنوع يتحسب ويتطبع ٠ —
     لأن صفر معناها «الحساب مظبوط» وده رقم غلط بثقة. */
  /* التاريخ بيتخزن سنة-شهر-يوم (صح للترتيب والمقارنة) وبيتعرض يوم/شهر/سنة. */
  function dmy(s) {
    var t = String(s == null ? '' : s);
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
    return m ? (m[3] + '/' + m[2] + '/' + m[1]) : t;
  }
  function balText(b) { return hidePrices() ? '•••' : (GM.fmt(Math.abs(b)) + ' ' + (b < 0 ? 'علينا' : 'لينا')); }
  function docAmount(d) {
    if (d && d.kind === 'opening') return (d.pay || []).reduce(function (s2, p) { return s2 + p.amount; }, 0);
    return GM.docTotal(d);
  }
  /* قفل الدخول بعد ٥ محاولات غلط: ٥ دقايق. محفوظ على الجهاز لكل مستخدم. */
  var LOCK_KEY = 'gm_lock';
  function lockAll() { try { return JSON.parse(localStorage.getItem(LOCK_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function lockSave(o) { try { localStorage.setItem(LOCK_KEY, JSON.stringify(o)); } catch (e) { } }
  function lockInfo(u) { var o = lockAll(); var r = (u && o[u.id]) || { n: 0, until: 0 }; return { n: Number(r.n) || 0, until: Number(r.until) || 0 }; }
  function lockFail(u) {
    var o = lockAll(); if (!u) return { n: 0, until: 0 };
    var r = o[u.id] || { n: 0, until: 0 };
    r.n = (Number(r.n) || 0) + 1;
    if (r.n >= 5) { r.until = Date.now() + 5 * 60 * 1000; r.n = 0; }
    o[u.id] = r; lockSave(o); return { n: Number(r.n) || 0, until: Number(r.until) || 0 };
  }
  function lockClear(u) { if (!u) return; var o = lockAll(); delete o[u.id]; lockSave(o); }
  function loginScreen() {
    document.body.classList.add('logging-in');
    auditClearBar();   /* شاشة الدخول: مفيش شريط فحص قبل ما حد يدخل */
    var html = '<div class="login"><div class="login-card"><div class="brand" style="border:0;padding-bottom:8px"><div class="logo">GM</div><div><b>' + esc(coName(coActive()) || (db.meta && db.meta.group) || 'نظام الإدارة') + '</b><span>نظام الإدارة</span></div></div>' +
      '<label class="fld"><span>المستخدم</span><select id="lgUser">' + usersEnsure().map(function (u) {
        var cs = (coList() || []).filter(function (c) { return u.owner || u.co[c.id]; });
        return '<option value="' + u.id + '">' + esc(u.name) + (u.owner ? ' — المالك' : (cs.length === 1 ? ' — شركة واحدة' : ' — ' + cs.length + ' شركات')) + '</option>';
      }).join('') + '</select></label>' +
      '<p class="muted" id="lgCos" style="font-size:11.5px;margin:-4px 0 8px"></p>' +
      '<label class="fld"><span>الرقم السري</span><input id="lgPin" type="password" inputmode="numeric"></label>' +
      '<button class="btn primary" id="lgOk" style="width:100%">دخول</button><p class="muted" id="lgErr" style="color:var(--danger);margin-top:10px"></p></div></div>';
    document.body.insertAdjacentHTML('beforeend', html);
    function drawCos() {
      var u = usersEnsure().filter(function (x) { return x.id === $('#lgUser').value; })[0];
      var el2 = $('#lgCos'); if (!el2) return;
      var cs = (coList() || []).filter(function (c) { return u && (u.owner || u.co[c.id]); }).map(function (c) { return c.name; });
      el2.textContent = !u ? '' : (u.owner ? 'بيفتح كل الشركات: ' + cs.join('، ') : (cs.length ? 'شركاته: ' + cs.join('، ') : 'مش متسجل في أي شركة'));
    }
    $('#lgUser').onchange = drawCos;
    drawCos();
    $('#lgOk').onclick = async function () {
      var ul = usersEnsure();
      var u = ul.filter(function (x) { return x.id === $('#lgUser').value; })[0];
      var lock = lockInfo(u);
      if (lock.until > Date.now()) {
        $('#lgErr').textContent = 'الحساب مقفول مؤقتًا بعد محاولات غلط. جرّب تاني بعد ' + Math.ceil((lock.until - Date.now()) / 60000) + ' دقيقة.';
        return;
      }
      var pinOk = u ? await USERS.checkPin(u, $('#lgPin').value) : false;
      if (!pinOk) {
        var st = lockFail(u);
        $('#lgErr').textContent = st.until > Date.now()
          ? ('الحساب مقفول ٥ دقايق بعد ٥ محاولات غلط.')
          : ('الرقم السري غلط — فاضل ' + (5 - st.n) + ' محاولة قبل القفل.');
        return;
      }
      lockClear(u);
      /* ترحيل: أول دخول ناجح بيحوّل الرقم الصريح القديم لـ hash */
      /* لازم نحفظ نفس المصفوفة اللي فيها u: usersEnsure() بتقرا من localStorage
         وترجّع مصفوفة جديدة، فالحفظ بيها كان بيرجّع الرقم الصريح مكانه. */
      if (USERS.needsHash(u)) { try { var okH = await USERS.setPin(u, $('#lgPin').value); if (okH) saveUsers(ul); } catch (eH) { } }
      scrubBookPins();
      SESSION = { id: u.id, name: u.name, phone: u.phone || '' };
      sessWrite();
      setTimeout(function () { auditSchedule('login'); }, 600);
      GM.setActor(u.name);
      var mine = myCompanies();
      if (!mine.length) { SESSION = null; $('#lgErr').textContent = 'الحساب ده مش متسجل في أي شركة'; return; }
      if (!mine.some(function (c) { return c.id === coActive(); })) {
        try { localStorage.setItem(CO_ACT, mine[0].id); } catch (e) { }
        db = load();
      }
      /* دفتر واحد: كل الأدوار بتقرا نفس دفتر الشركة، والأسعار بتتخفي بالعرض (hidePrices) */
      document.querySelector('.login').remove();
      document.body.classList.remove('logging-in');
      syncOutBtn();
      render();
      /* بعد ما شاشة الدخول تختفي: شريط «اربط حسابك» الاختياري يبان (لو الجهاز فيه بيانات) */
      try { accLinkBar(); } catch (eLB) { }
    };
    $('#lgPin').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('#lgOk').click(); });
  }
  var SCREEN_NAMES = {};
  var ROUTE_NAMES = { '#/companies': 'الشركات', '#/group': 'المجموعة', '#/otherstock': 'مخزون عند الغير', '#/crossco': 'نقل بين الشركات', '#/plastics': 'البلاستيك', '#/plastics/runs': 'تشغيلات البلاستيك', '#/plastics/mould': 'أسطمبة البلاستيك', '#/plastics/partners': 'شركاء البلاستيك', '#/stock': 'أرصدة المخزون', '#/partners': 'العملاء والموردون', '#/moves': 'كل الحركات', '#/finance': 'الملخص المالي', '#/docs': 'كل المستندات', '#/assets': 'الأصول', '#/acctransfer': 'تحويل بين الخزائن', '#/pay': 'دفعة لمورد', '#/collect': 'تحصيل من عميل', '#/grn': 'إذن استلام', '#/deliveries': 'التسليمات', '#/invoices': 'الفواتير', '#/returns': 'المرتجعات', '#/quotations': 'عروض الأسعار', '#/consumables': 'المستهلكات', '#/warehouses': 'المخازن', '#/transfer': 'تحويل بين المخازن', '#/stocktake': 'الجرد المستقل', '#/damage': 'التالف والمرفوض', '#/movements': 'الحركات', '#/prodorders': 'أوامر الإنتاج', '#/production': 'التشغيل والتشطيب', '#/stages': 'المراحل وخطوط الإنتاج', '#/labor': 'العمالة والأجور', '#/prodreports': 'تقارير الإنتاج', '#/accounts': 'الحسابات والأرصدة', '#/expenses': 'المصروفات العامة', '#/audit': 'سجل النشاط', '#/reconcile': 'مراجعة الأرصدة', '#/conflicts': 'التعارضات', '#/reports': 'التقارير', '#/roles': 'الصلاحيات والشاشات', '#/partnerCalc': 'حاسبة الشريك السريع', '#/ghoneimShare': 'حصة غنيم ميتل من الشريك', '#/partnerAcc': 'حساب الشريك', '#/ownerAcc': 'حسابي الشخصي', '#/truecost': 'التكلفة الحقيقية', '#/insights': 'غنيم AI', '#/whatsapp': 'تنبيهات واتساب', '#/users': 'المستخدمون', '#/settings': 'الإعدادات', '#/team': 'التيم', '#/': 'لوحة التحكم' };
  function screenLabel(h) {
    if (SCREEN_NAMES[h]) return SCREEN_NAMES[h];
    NAV.forEach(function (g) { g.items.forEach(function (i) { SCREEN_NAMES[i.h] = i.t; }); });
    return SCREEN_NAMES[h] || ROUTE_NAMES[h] || h;
  }
  R.roles = function () {
    var cfg = ensureRoles(db);
    var LVL = [['0', 'مخفي'], ['1', 'عرض'], ['2', 'إضافة وتعديل'], ['3', 'كامل']];
    var groups = NAV.map(function (grp) {
      var items = grp.items.filter(function (i) { return i.h !== '#/roles' && i.h !== '#/users' && i.h !== '#/companies' && i.h !== '#/ownerAcc'; });
      if (!items.length) return '';
      return '<div class="lvl-grp"><b>' + esc(grp.g) + '</b>' + items.map(function (i) { return { h: i.h, t: i.t }; })
        .concat([]).map(function (i) { return '<span class="lvl-name" data-lvlname="' + i.h + '">' + esc(i.t) + '</span>'; }).join('') + '</div>';
    }).join('');
    /* شاشة الأدوار كانت بتبني ~٩٩ كيلو HTML في المرة (٧ أدوار × ٥٠ شاشة).
       بقى أول دور بس هو اللي بيتبني، والباقي بيتفتح بالضغط — نفس الشغل، سُبع الحجم. */
    var roleBody = function (k) {
      var c = cfg[k], lv = roleLevels(c);
      var rows = NAV.map(function (grp) {
        var items = grp.items.filter(function (i) { return i.h !== '#/roles' && i.h !== '#/users' && i.h !== '#/companies' && i.h !== '#/ownerAcc'; });
        if (!items.length) return '';
        return '<div class="lvl-grp"><b>' + esc(grp.g) + '</b>' + items.map(function (i) {
          var v = String(lv[i.h] || 0);
          return '<label class="lvl-row"><span>' + esc(i.t) + '</span><select data-lvl="' + k + '|' + i.h + '">' +
            LVL.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === v ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') +
            '</select></label>';
        }).join('') + '</div>';
      }).join('');
      return '<div style="padding:12px 16px">' +
        '<label class="fld"><span>اسم الصلاحية</span><input id="rn_' + k + '" value="' + esc(c.name) + '"></label>' +
        '<label class="chk"><input type="checkbox" id="rnp_' + k + '"' + (c.noPrices ? ' checked' : '') + '> مايشوفش أي أسعار (شاشة، طباعة، تصدير)</label>' +
        '<div class="qa wrap" style="margin:8px 0"><button class="btn sm" data-lvlall="' + k + '|3">الكل كامل</button>' +
        '<button class="btn sm" data-lvlall="' + k + '|2">الكل تعديل</button><button class="btn sm" data-lvlall="' + k + '|1">الكل عرض</button>' +
        '<button class="btn sm ghost" data-lvlall="' + k + '|0">لا شيء</button></div>' +
        '<div class="lvl-box">' + rows + '</div>' +
        '<div class="qa wrap" style="margin-top:10px"><button class="btn primary sm" data-save-role="' + k + '">حفظ</button>' +
        (k !== 'admin' ? '<button class="btn danger sm" data-del-role="' + k + '">حذف الصلاحية</button>' : '') + '</div>' +
        '</div>';
    };
    R.roles.__body = roleBody;   /* نفس الباني، بيتنادى لما الكارت يتفتح */
    var keys = Object.keys(cfg);
    var cards = keys.map(function (k, i) {
      var c = cfg[k];
      /* العدّاد كان بيقيس u.co[الشركة] بس — والمالك مالوش co، فكان بيطلع «٠ مستخدم» على كارت المالك
         وهو المالك الوحيد. بنعدّ بالدور الحقيقي (نفس الدالة اللي الصلاحيات بتتحسب بيها). */
      var used = usersEnsure().filter(function (u) { return roleKeyOf(u) === k; }).length;
      /* الكارت كله بيفتح بالضغط (كان لازم تدوس زرار صغير جواه، والناس بتدوس على العنوان) */
      return '<div class="card" data-rolecard="' + k + '"><div class="card-h"' + (i === 0 ? '' : ' data-roleopen="' + k + '" style="cursor:pointer"') + '><h3>' + esc(c.name) + '</h3>' +
        '<span class="muted">' + used + ' مستخدم في الشركة دي</span></div>' +
        (i === 0 ? roleBody(k) : '<div style="padding:12px 16px"><button class="btn sm" data-roleopen="' + k + '">اعرض شاشات الصلاحية دي</button></div>') +
        '</div>';
    }).join('');
    return '<div class="page-head"><div><h1>الصلاحيات والأدوار</h1><p class="muted">دي قوالب الصلاحيات — الأشخاص نفسهم في شاشة المستخدمون والدعوات.</p><p class="muted">كل دور: اسمه، واللي مسموح له بيه في كل شاشة. الأدوار واحدة لكل الشركات — وكل مستخدم بتحدد له دوره في كل شركة لوحدها.</p></div>' +
      '<div class="qa"><button class="btn primary" data-act="newRole">+ دور جديد</button></div></div>' +
      '<div class="card"><div class="card-h"><h3>المستويات</h3></div><div style="padding:6px 16px 14px"><p class="muted">مخفي = الشاشة مش موجودة له خالص. عرض = يشوف بس. إضافة وتعديل = يسجل ويعدّل من غير حذف ولا ترحيل. كامل = كل حاجة.</p></div></div>' +
      cards;
  };
  R.users = function () {
    setTimeout(teamLoad, 40);
    var ul = usersEnsure(), cos = coList() || [];
    var rows = ul.map(function (u) {
      var mine = cos.filter(function (c) { return u.owner || u.co[c.id]; });
      return '<tr><td><b>' + esc(u.name) + '</b>' + (u.owner ? ' <span class="pill ok">المالك</span>' : '') + '<div class="muted" style="font-size:11px">' + esc(u.phone || 'من غير رقم') + '</div></td>' +
        '<td>' + (mine.length ? mine.map(function (c) { return esc(c.name) + ': ' + esc(u.owner ? 'كل حاجة' : roleName2(u.co[c.id], c.id)); }).join('<br>') : '<span class="muted">مش في أي شركة</span>') + '</td>' +
        '<td class="row-act"><button class="btn sm ghost" data-edit-user="' + u.id + '">تعديل</button>' +
        (!u.owner ? '<button class="btn sm ghost" data-user-perm="' + u.id + '">صلاحيات' + permOverBadge(u.id) + '</button>' : '') +
        (!u.owner ? '<button class="btn sm ghost" data-del-user="' + u.id + '">حذف</button>' : '') + '</td></tr>';
    }).join('');
    return '<div class="page-head"><div><h1>المستخدمون</h1><p class="muted">' + ul.length + ' مستخدم — الشخص الواحد ممكن يكون له دور مختلف في كل شركة</p></div><div class="qa"><button class="btn primary" data-act="newUser">+ مستخدم</button></div></div>' +
      '<div class="card"><div class="card-h"><h3>الأعضاء في السحابة</h3></div>' +
      '<p class="muted">اللي دخلوا الشركة بكود الدعوة على أجهزتهم — دي القايمة الحقيقية.</p>' +
      '<div id="teamList"><p class="muted">بنجيب الأعضاء…</p></div></div>' +
      permCard() +
      '<div class="card">' + (ul.length ? '<table class="tbl"><thead><tr><th>الاسم</th><th>الشركات والدور</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>' : '<p class="empty">مفيش مستخدمين — النظام مفتوح من غير دخول.</p>') + '</div>';
  };
  function permOverBadge(uid) {
    var o = permOverAll()[uid];
    if (!o || !Object.keys(o).length) return '';
    var n = 0;
    Object.keys(o).forEach(function (e) { n += Object.keys(o[e] || {}).length; });
    return n ? ' (' + n + ' ملغي)' : '';
  }
  /* صلاحيات مستخدم بعينه: الأساس من دوره، والكابتن بيشيل اللي مش عايزه.
     اللي مش في الدور مش بيتفتح من هنا — الإلغاء بس. */
  function permUserForm(uid) {
    if (!isOwner()) return toast('الصلاحيات للمالك بس', true);
    var u = usersEnsure().filter(function (x) { return x.id === uid; })[0];
    if (!u) return toast('المستخدم مش موجود', true);
    var rk = PERM.canon(u.co && u.co[coActive()] ? u.co[coActive()] : 'viewer');
    var ov = permOverAll()[uid] || {};
    var acts = ROLES.actions, ents = ROLES.entityKeys;
    var head = '<tr><th>المستند</th>' + acts.map(function (a) { return '<th style="text-align:center;font-size:11.5px">' + esc(ROLES.actionsAr[a] || a) + '</th>'; }).join('') + '</tr>';
    var rows = ents.map(function (e) {
      var ent = ROLES.entityOf(e);
      return '<tr><td>' + esc(ent.ar || e) + '</td>' + acts.map(function (a) {
        var base = ROLES.can(rk, a, e);
        var off = !!(ov[e] && ov[e][a] === false) || !!(ov['*'] && ov['*'][a] === false);
        return '<td style="text-align:center"><input type="checkbox" class="pv" data-e="' + e + '" data-a="' + a + '"' +
          (base && !off ? ' checked' : '') + (base ? '' : ' disabled') + '></td>';
      }).join('') + '</tr>';
    }).join('');
    openModal('صلاحيات ' + u.name, '<p class="muted" style="margin:0 0 8px">دوره: <b>' + esc(ROLES.roleNames[rk] || rk) +
      '</b>. شيل العلامة عن أي حاجة مش عايزه يعملها — ده بيلغيها للمستخدم ده بس، ومش بيأثر على باقي اللي بنفس الدور.</p>' +
      '<div class="tblwrap"><table class="tbl"><thead>' + head + '</thead><tbody>' + rows + '</tbody></table></div>',
      '<button class="btn ghost" data-close>إلغاء</button><button class="btn" id="pvReset">رجّع زي الدور</button><button class="btn primary" id="pvSave">حفظ</button>', true);
    $('#pvReset').onclick = function () { var all = permOverAll(); delete all[uid]; permOverSet(all); closeModal(); toast('رجعت صلاحيات ' + u.name + ' زي دوره'); render(); };
    $('#pvSave').onclick = function () {
      var all = permOverAll(), mine = {};
      document.querySelectorAll('.pv').forEach(function (cb) {
        if (cb.disabled || cb.checked) return;
        (mine[cb.dataset.e] = mine[cb.dataset.e] || {})[cb.dataset.a] = false;
      });
      if (Object.keys(mine).length) all[uid] = mine; else delete all[uid];
      permOverSet(all); closeModal(); toast('اتحفظت صلاحيات ' + u.name); render();
    };
  }
  /* كارت الأدوار التلاتة — كل سطر بيتقري من مصفوفة roles.js نفسها */
  function permCard() {
    if (typeof ROLES === 'undefined' || typeof PERM === 'undefined') return '';
    var roles = [ROLES.ROLE.ADMIN, ROLES.ROLE.ACCOUNTANT, ROLES.ROLE.EMPLOYEE];
    /* الشيكات لسه مش موصولة بأي شاشة — مش بنعرض صلاحيات على نوع مستند مش موجود */
    var ents = ROLES.entityKeys.filter(function (e) { return e !== 'cheque'; });
    var head = '<tr><th>المستند</th>' + roles.map(function (r) { return '<th>' + esc(ROLES.roleNames[r] || r) + '</th>'; }).join('') + '</tr>';
    var rows = ents.map(function (e) {
      var ent = ROLES.entityOf(e);
      return '<tr><td>' + esc(ent.ar || e) + '</td>' + roles.map(function (r) {
        var acts = ROLES.actionsFor(r, e);
        return '<td style="font-size:12px">' + (acts.length ? esc(acts.map(function (a) { return ROLES.actionsAr[a] || a; }).join('، ')) : '<span class="muted">—</span>') + '</td>';
      }).join('') + '</tr>';
    }).join('');
    var mine = PERM.canon(role());
    return '<div class="card"><div class="card-h"><h3>الأدوار التلاتة</h3><span class="muted">دورك الحالي: ' + esc(ROLES.roleNames[mine] || mine) + '</span></div>' +
      '<div class="tblwrap"><table class="tbl"><thead>' + head + '</thead><tbody>' + rows + '</tbody></table></div>' +
      '<div style="padding:8px 16px 14px"><p class="muted">الجدول ده بيتقري من مصفوفة الصلاحيات نفسها اللي بتحكم الزراير والحقول. أي تعديل فيها بيظهر هنا وفي البرنامج على طول.</p></div></div>';
  }
  function roleName2(k, coId) {
    var b = readBook(coId);
    var cfg = b ? ensureRoles(b) : ensureRoles(db);
    return cfg[k] ? cfg[k].name : (k || 'بدون');
  }
  function userForm(uid) {
    var ul = usersEnsure(), cos = coList() || [];
    var u = uid ? ul.filter(function (x) { return x.id === uid; })[0] : null;
    /* أول مستخدم في البرنامج بيبقى المالك تلقائيًا — نقولها صريحة بدل ما نخبيها،
       ونقفل اختيار الدور عشان اللي بيتخزن يبقى هو اللي بيتعرض. */
    var firstOwner = !u && !ul.some(function (x) { return x.owner; });
    var body = (firstOwner ? '<p style="background:var(--hint-bg);border:1px solid var(--hint-bd);border-radius:8px;padding:8px 10px;margin:0 0 10px;line-height:1.7">' +
      '<b>أول مستخدم في البرنامج هو المالك</b> — بيشوف كل الشركات وكل حاجة. الدور هنا مقفول على «كل حاجة».</p>' : '') +
      '<label class="fld"><span>الاسم</span><input id="uName" value="' + esc(u ? u.name : '') + '"></label>' +
      '<label class="fld"><span>الموبايل (للدخول)</span><input id="uPhone" inputmode="tel" value="' + esc(u ? (u.phone || '') : '') + '"></label>' +
      '<label class="fld"><span>الرقم السري</span><input id="uPin" type="password" inputmode="numeric" value="" placeholder="' + (u ? 'سيبه فاضي = من غير تغيير' : '٤ أرقام') + '"></label>' +
      (u && u.owner ? '<p class="muted">ده حساب المالك — بيشوف كل الشركات وكل حاجة، ومحدش يقدر يقفله.</p>' : '') +
      '<div class="lvl-box" style="margin-top:8px"><b>الدور في كل شركة</b>' + cos.map(function (c) {
        var b = readBook(c.id);
        var cfg = b ? ensureRoles(b) : {};
        var cur = u && u.co[c.id] ? u.co[c.id] : '';
        var lockSel = firstOwner ? ' disabled' : '';
        if (firstOwner && !cur) cur = 'admin';
        return '<label class="lvl-row"><span>' + esc(c.name) + '</span><select data-uco="' + c.id + '"' + lockSel + '>' +
          (firstOwner ? '' : '<option value="">بدون — مش في الشركة دي</option>') +
          Object.keys(cfg).map(function (k) { return '<option value="' + k + '"' + (cur === k ? ' selected' : '') + '>' + esc(cfg[k].name) + '</option>'; }).join('') +
          '</select></label>';
      }).join('') + '</div>';
    openModal(u ? 'تعديل مستخدم' : 'مستخدم جديد', body,
      '<button class="btn ghost" data-close>إلغاء</button><button class="btn primary" id="uOk">حفظ</button>');
    $('#uOk').onclick = function () {
      if (lockNow('uOk')) return;
      var nm = ($('#uName').value || '').trim(), ph = ($('#uPhone').value || '').trim(), pin = ($('#uPin').value || '').trim();
      if (!nm) return toast('الاسم مطلوب', true);
      /* ممنوع نقرا القايمة تاني هنا: القراءة التانية بترجّع مصفوفة جديدة، والتعديل
         بيتكتب على القديمة — فالتوست بيقول «اتحفظ» والبيانات زي ما هي. */
      var coSel = {};
      document.querySelectorAll('[data-uco]').forEach(function (sel) { coSel[sel.getAttribute('data-uco')] = sel.value; });
      var res = USERS.applyEdit(ul, uid, { name: nm, phone: ph, pin: '', co: coSel }, GM.uid('u'));
      if (res.error) return toast(res.error, true);
      var finish = function () {
        saveUsers(ul);
        closeModal(); render();
        toast(u ? 'اتحفظت بيانات ' + nm : 'اتضاف ' + nm);
      };
      /* الرقم السري بيتخزن hash بس. لو التشفير مش متاح، بنرفض بدل ما نكتبه صريح. */
      if (!USERS.cryptoOk()) {
        if (res.created && res.rec) { var ix = ul.indexOf(res.rec); if (ix >= 0) ul.splice(ix, 1); }
        toast(USERS.NO_CRYPTO_MSG, true);
        return;
      }
      if (pin) USERS.setPin(res.rec, pin).then(function (ok) { if (!ok) { toast(USERS.NO_CRYPTO_MSG, true); return; } finish(); });
      else if (res.created) USERS.setPin(res.rec, '0000').then(function (ok) { if (!ok) { toast(USERS.NO_CRYPTO_MSG, true); return; } finish(); });
      else { if (res.rec.pin && !res.rec.pinHash) USERS.setPin(res.rec, res.rec.pin).then(function () { finish(); }); else finish(); }
    };
  }
  /* ---------- ملف إكسل: نسخة من شكل البرنامج ---------- */
  function wbSheets() {
    var H = function (a) { return a.map(function (t) { return { v: t, t: 'h' }; }); };
    var D = function (d) { return { v: d, t: 'd' }; };
    var N = function (n) { return { v: Number(n) || 0, t: 'n' }; };
    var B = function (n) { return { v: Number(n) || 0, t: 'nb' }; };
    var X = function (v) { return { v: v == null ? '' : v, t: 's' }; };
    var pn = function (id) { return partner(id).name; };
    var plain = function (v) { return String(v == null ? '' : v).replace(/<[^>]+>/g, '').trim(); };
    var k = GM.kpis(db, db.meta.startDate, '9999-12-31');
    var S = [];
    var filt = function (rows, cols) { return 'A1:' + String.fromCharCode(64 + cols) + rows; };

    /* 1) لوحة التحكم — نفس ترتيب الرئيسية */
    var d1 = [[{ v: 'لوحة تحكم ' + (coName(coActive()) || db.meta.company), t: 'ttl' }],
              [{ v: 'من ' + db.meta.startDate + ' لحد النهارده', t: 'tb' }], []];
    var cards1 = [['مستحقات العملاء', k.custDue], ['مستحقات الموردين', k.suppDue], ['أرصدة عملاء دائنة (علينا)', k.custCredit], ['أرصدة موردين دائنة (لينا)', k.suppCredit], ['أرصدة الخزائن', k.cash], ['أرصدة البنوك', k.bank]];
    var cards2 = [['تقييم المخزون', k.stock], ['مبيعات الفترة', k.sales], ['تحصيلات الفترة', k.collections], ['مصروفات الفترة', k.expenses]];
    var small = [['أوامر بيع مفتوحة', k.openSO], ['أوامر شراء مفتوحة', k.openPO], ['أصناف تحت الحد', k.lowStock], ['أصناف', db.items.length]];
    [cards1, cards2, small].forEach(function (grp) {
      d1.push(H(grp.map(function (c) { return c[0]; })));
      d1.push(grp.map(function (c) { return B(c[1]); }));
      d1.push([]);
    });
    var low = db.items.filter(function (i) { var lv0 = Number(i.min) || 0; return lv0 > 0 && GM.available(db, i.id) <= lv0; });
    d1.push([{ v: 'تنبيهات المخزون', t: 'tb' }]);
    d1.push(H(['الصنف', 'الرصيد', 'الحد']));
    low.forEach(function (i) { d1.push([X(i.name), N(GM.physical(db, i.id)), N(i.min || 0)]); });
    var er4 = expRange(), es4 = GM.expenseSummary(db, er4.from, er4.to);
    d1.push([]);
    d1.push([{ v: 'المصروفات حسب القسم — ' + er4.label, t: 'tb' }]);
    d1.push(H(['القسم', 'عدد المستندات', 'الإجمالي']));
    es4.rows.forEach(function (r) { d1.push([X(r.name), N(r.count), N(r.total)]); });
    d1.push([{ v: 'إجمالي المصروفات', t: 'hn' }, N(es4.count), B(es4.total)]);
    S.push({ name: 'لوحة التحكم', widths: [26, 18, 18, 18], rows: d1, freeze: 0, filter: null });

    /* مستندات: نفس الأعمدة اللي على الشاشة بالحرف */
    function docSheet(name, kinds, head, rowFn, amountCol) {
      var list = db.docs.filter(function (d) { return kinds.indexOf(d.kind) >= 0; }).slice().reverse();
      var rows = [H(head)];
      list.forEach(function (d) { rows.push(rowFn(d)); });
      var tot = [];
      for (var i = 0; i < head.length; i++) tot.push(i === 0 ? { v: 'الإجمالي', t: 'hn' } : (i === amountCol ? B(list.reduce(function (s, d) { return s + GM.docTotal(d); }, 0)) : ''));
      rows.push(tot);
      var cols = head.length;
      return { name: name, widths: head.map(function (h, i) { return i === 0 ? 14 : (i === 1 ? 13 : 20); }), rows: rows, freeze: 1, filter: 'A1:' + String.fromCharCode(64 + cols) + (rows.length - 1) };
    }
    S.push(docSheet('أوامر البيع', ['sale'], ['الرقم', 'التاريخ', 'العميل', 'الإجمالي', 'الحالة'], function (d) {
      return [X(d.no), D(d.date), X(pn(d.partnerId)), N(GM.docTotal(d)), X(plain(statusLabel(d)))];
    }, 3));
    S.push(docSheet('عروض الأسعار', ['quotation'], ['الرقم', 'التاريخ', 'العميل', 'الإجمالي', 'الحالة'], function (d) {
      return [X(d.no), D(d.date), X(pn(d.partnerId)), N(GM.docTotal(d)), X(plain(statusLabel(d)))];
    }, 3));
    S.push(docSheet('التسليمات', ['delivery'], ['الرقم', 'التاريخ', 'العميل', 'أمر البيع', 'الإجمالي'], function (d) {
      return [X(d.no), D(d.date), X(pn(d.partnerId)), X(d.ref || ''), N(GM.docTotal(d))];
    }, 4));
    /* الفواتير والمرتجعات: الضريبة مفصولة عن الصافي، زي ما هي على الشاشة */
    function taxSheet(name, kind) {
      var rows = [H(kind === 'invoice' ? ['الرقم', 'التاريخ', 'العميل', 'قبل الضريبة', 'الضريبة', 'الإجمالي', 'الرقم الضريبي', 'الحالة'] : ['الرقم', 'التاريخ', 'النوع', 'الطرف', 'قبل الضريبة', 'الضريبة', 'الإجمالي'])];
      var list = db.docs.filter(function (d) { return d.kind === kind; }).slice().reverse();
      list.forEach(function (d) {
        if (kind === 'invoice') rows.push([X(d.no), D(d.date), X(pn(d.partnerId)), N(GM.netTotal(d)), N(d.taxAmt || 0), N(GM.docTotal(d)), X(d.taxRegNo || ''), X(plain(statusLabel(d)))]);
        else rows.push([X(d.no), D(d.date), X(d.dir === 'in' ? 'وارد' : 'صادر'), X(pn(d.partnerId)), N(GM.netTotal(d)), N(d.taxAmt || 0), N(GM.docTotal(d))]);
      });
      var tot = [{ v: 'الإجمالي', t: 'hn' }];
      var pad = kind === 'invoice' ? 3 : 4;
      for (var i = 1; i < pad; i++) tot.push('');
      tot.push(B(list.reduce(function (t, d) { return t + GM.netTotal(d); }, 0)));
      tot.push(B(list.reduce(function (t, d) { return t + (Number(d.taxAmt) || 0); }, 0)));
      tot.push(B(list.reduce(function (t, d) { return t + GM.docTotal(d); }, 0)));
      if (kind === 'invoice') { tot.push(''); tot.push(''); }
      rows.push(tot);
      var cols = rows[0].length;
      return { name: name, widths: [14, 13, 24, 14, 12, 14, 16, 14].slice(0, cols), rows: rows, freeze: 1, filter: 'A1:' + String.fromCharCode(64 + cols) + (rows.length - 1) };
    }
    S.push(taxSheet('الفواتير', 'invoice'));
    S.push(taxSheet('المرتجعات', 'ret'));
    S.push(docSheet('أوامر الشراء', ['purchase'], ['الرقم', 'التاريخ', 'المورد', 'الإجمالي', 'الحالة'], function (d) {
      return [X(d.no), D(d.date), X(pn(d.partnerId)), N(GM.docTotal(d)), X(plain(statusLabel(d)))];
    }, 3));
    S.push(docSheet('إذن الاستلام', ['grn'], ['الرقم', 'التاريخ', 'المورد', 'أمر الشراء', 'الإجمالي'], function (d) {
      return [X(d.no), D(d.date), X(pn(d.partnerId)), X(d.ref || ''), N(GM.docTotal(d))];
    }, 4));
    S.push(docSheet('تحويل بين المخازن', ['transfer'], ['الرقم', 'التاريخ', 'من', 'إلى'], function (d) {
      return [X(d.no), D(d.date), X(whName(d.fromWh)), X(whName(d.toWh))];
    }, 0));
    /* الجرد: سطوره {counted, before, diff} مش qty — فله شكل عرض خاص بيه */
    var stk = [H(['الرقم', 'التاريخ', 'المخزن', 'الصنف', 'الوحدة', 'عدّ فعلي', 'رصيد قبل', 'الفرق', 'قيمة الفرق (FIFO)'])];
    var stkDiffVal = 0, stkLines = 0, stkCounted = 0;
    db.docs.filter(function (d) { return d.kind === 'stocktake'; }).slice().reverse().forEach(function (d) {
      (d.lines || []).forEach(function (l) {
        var it = item(l.itemId) || {};
        var counted = Number(l.counted) || 0, before = Number(l.before) || 0, diff = Number(l.diff) || 0;
        var unitCost = Number(GM.avgCost(db, l.itemId)) || 0;
        stkDiffVal += diff * unitCost;
        stkLines++; stkCounted += counted;
        stk.push([X(d.no), D(d.date), X(whName(d.whId)), X(it.name || ''), X(GM.lineUnit(db, l) || it.unit || ''),
          N(counted), N(before), N(diff), N(diff * unitCost)]);
      });
    });
    stk.push([{ v: 'الإجمالي', t: 'hn' }, '', '', '', X(stkLines + ' بند'), N(stkCounted), '', '', B(stkDiffVal)]);
    S.push({ name: 'الجرد المستقل', widths: [14, 13, 18, 28, 12, 12, 12, 12, 16], rows: stk, freeze: 1, filter: 'A1:I' + (stk.length - 1) });
    S.push(docSheet('التالف والمرفوض', ['damage'], ['الرقم', 'التاريخ', 'المخزن', 'السبب'], function (d) {
      return [X(d.no), D(d.date), X(whName(d.whId)), X(d.note || '')];
    }, 0));

    /* المنتجات / المستهلكات — نفس أعمدة شاشة الأصناف */
    function itemsSheet(name, cat) {
      var rows = [H(['الكود', 'الصنف', 'الوحدة الأساسية', 'وحدات تانية', 'الرصيد', 'محجوز', 'متاح', 'سعر الشراء', 'سعر البيع', 'متوسط التكلفة (FIFO)', 'تكلفتي', 'الفرق', 'القيمة'])];
      var rawSets = !!GM.settingsOf(db).decSets;
      var rowsVal = 0, anySet = false;
      db.items.filter(function (i) { return (i.cat || 'product') === cat; }).forEach(function (i) {
        var isS = GM.isSet(i);
        var rv = GM.rowValue(db, i.id, { rawSets: rawSets });
        var ph = rv.qty, c = rv.unitCost;
        var rs = isS ? GM.setReserved(db, i.id) : GM.reserved(db, i.id);
        if (isS) anySet = true;
        rowsVal += rv.value;
        var extra = (i.units || []).map(function (u) { return u.name + ' = ' + GM.fmt(u.per) + (u.use === 'buy' ? ' (شراء)' : (u.use === 'sell' ? ' (بيع)' : '')); }).join('، ');
        var mine = (i.costRows || []).reduce(function (t, r) { return t + (Number(r.amount) || 0); }, 0);
        var hasMine = (i.costRows || []).length > 0;
        rows.push([X(i.code || ''), X(i.name), X(isS ? '' : (i.unit || '')), X(extra), N(ph), N(rs), N(ph - rs), N(i.buy || 0), N(i.price || 0), N(c), hasMine ? N(mine) : X('—'), hasMine ? N(mine - c) : X('—'), N(rv.value)]);
      });
      var totRow = [{ v: 'الإجمالي', t: 'hn' }];
      for (var z = 1; z < 12; z++) totRow.push('');
      /* الإجمالي = مجموع نفس أرقام السطور بالظبط، مش معادلة تانية */
      totRow.push(B(rowsVal));
      rows.push(totRow);
      var filterTo = rows.length - 1;
      if (anySet) rows.push([{ v: 'الطقم مابيتحركش لوحده في المخزون: الشراء والتسليم والتالف بيتفكّوا لمكوّناته، فقيمة سطر الطقم صفر هنا ومحسوبة في سطور مكوّناته — عشان مجموع العمود ما يتضاعفش.', t: 'tb' }]);
      return { name: name, widths: [12, 30, 14, 26, 10, 10, 10, 12, 12, 16, 12, 12, 14], rows: rows, freeze: 1, filter: 'A1:M' + filterTo };
    }
    S.push(itemsSheet('المنتجات', 'product'));
    S.push(itemsSheet('المستهلكات', 'consumable'));

    /* المخازن */
    var wh = [H(['المخزن', 'النوع', 'قيمة المخزون'])];
    db.whs.forEach(function (w) {
      wh.push([X(w.name), X(whKindName(w)), N(GM.whValue(db, w.id))]);
    });
    var osr = otherStockRows();
    wh.push([]);
    wh.push([{ v: 'مخزون عند الغير — ملك الشركة بس مش في مخازنها', t: 'tb' }]);
    wh.push(H(['الجهة', 'الصنف', 'الكمية', 'الوحدة', 'القيمة (FIFO)', 'آخر حركة']));
    osr.forEach(function (r) { wh.push([X(r.wh.party || r.wh.name), X(r.item.name), N(r.qty), X(r.item.unit || ''), N(r.value), X(r.last || '')]); });
    wh.push([{ v: 'إجمالي عند الغير', t: 'hn' }, '', N(osr.reduce(function (t2, r) { return t2 + r.qty; }, 0)), '', B(osr.reduce(function (t2, r) { return t2 + r.value; }, 0)), '']);
    S.push({ name: 'المخازن', widths: [26, 16, 16], rows: wh, freeze: 1, filter: 'A1:C' + wh.length });

    /* الأرصدة والحركات */
    var mv = [H(['الصنف', 'الرصيد', 'مجموع الحركات', 'القيمة'])];
    db.items.forEach(function (i) {
      var ms = db.moves.filter(function (m) { return m.itemId === i.id; });
      mv.push([X(i.name), N(GM.physical(db, i.id)), N(ms.reduce(function (s, m) { return s + (Number(m.qty) || 0); }, 0)), N(GM.physical(db, i.id) * GM.avgCost(db, i.id))]);
    });
    S.push({ name: 'الأرصدة والحركات', widths: [30, 12, 16, 14], rows: mv, freeze: 1, filter: 'A1:D' + mv.length });

    /* العملاء / الموردون */
    function ptSheet(name, kind) {
      var rows = [H(['الاسم', 'الهاتف', 'الرصيد'])];
      var list = db.partners.filter(function (p) { return p.kind === kind; });
      list.forEach(function (p) { rows.push([X(p.name), X(p.phone || ''), N(GM.partnerBalance(db, p.id))]); });
      rows.push([{ v: 'الإجمالي', t: 'hn' }, '', B(list.reduce(function (s, p) { return s + GM.partnerBalance(db, p.id); }, 0))]);
      return { name: name, widths: [28, 16, 14], rows: rows, freeze: 1, filter: 'A1:C' + (rows.length - 1) };
    }
    S.push(ptSheet('العملاء', 'customer'));
    S.push(ptSheet('الموردون والمسبكات', 'supplier'));

    /* الحسابات والأرصدة */
    var ac = [H(['الحساب', 'النوع', 'الرصيد'])];
    db.accounts.forEach(function (a) { ac.push([X(a.name), X(a.kind === 'cash' ? 'خزنة' : 'بنك'), N(GM.accountBalance(db, a.id))]); });
    ac.push([{ v: 'الإجمالي', t: 'hn' }, '', B(db.accounts.reduce(function (s, a) { return s + GM.accountBalance(db, a.id); }, 0))]);
    S.push({ name: 'الحسابات والأرصدة', widths: [26, 12, 16], rows: ac, freeze: 1, filter: 'A1:C' + (ac.length - 1) });

    /* التحصيلات / الدفعات / تحويل بين الحسابات / المصروفات */
    S.push(docSheet('التحصيلات', ['receipt'], ['الرقم', 'التاريخ', 'العميل', 'المبلغ'], function (d) {
      return [X(d.no), D(d.date), X(pn(d.partnerId)), N(GM.docTotal(d))];
    }, 3));
    S.push(docSheet('الدفعات', ['payment'], ['الرقم', 'التاريخ', 'المورد', 'المبلغ'], function (d) {
      return [X(d.no), D(d.date), X(pn(d.partnerId)), N(GM.docTotal(d))];
    }, 3));
    S.push(docSheet('تحويل بين الحسابات', ['acctransfer'], ['الرقم', 'التاريخ', 'من', 'إلى', 'المبلغ'], function (d) {
      return [X(d.no), D(d.date), X(accName(d.fromAcc)), X(accName(d.toAcc)), N(GM.docTotal(d))];
    }, 4));
    S.push(docSheet('المصروفات', ['expense'], ['الرقم', 'التاريخ', 'البيان', 'القسم', 'المبلغ'], function (d) {
      return [X(d.no), D(d.date), X(d.note || ''), X(GM.expCatName(db, d)), N(GM.docTotal(d))];
    }, 4));

    /* الحركات المالية — نفس شاشة الخزنة والبنوك */
    var fm = [H(['الرقم', 'النوع', 'التاريخ', 'الطرف', 'المبلغ'])];
    var mlist = db.docs.filter(function (d) { return ['receipt', 'payment', 'expense', 'income', 'opening'].indexOf(d.kind) >= 0; }).slice().reverse();
    mlist.forEach(function (d) {
      fm.push([X(d.no), X(KIND[d.kind] ? KIND[d.kind].label : d.kind), D(d.date),
        X(d.partnerId ? pn(d.partnerId) : (d.note || (d.kind === 'opening' ? 'رصيد افتتاحي' : '—'))), N(docAmount(d))]);
    });
    S.push({ name: 'الحركات المالية', widths: [14, 16, 13, 26, 16], rows: fm, freeze: 1, filter: 'A1:E' + fm.length });

    /* حساب الشريك — نفس شاشة حساب الشريك، لكل شريك بلوكه */
    var pa = [];
    (db.partnerAccs || []).forEach(function (a, idx) {
      var b = GM.accBalances(a);
      if (idx) pa.push([]);
      pa.push([{ v: a.name, t: 'ttl' }]);
      pa.push(H(['رأس المال', 'الربح المستحق', 'المسحوب', 'المتبقي']));
      pa.push([N(b.capital), N(b.profit), N(b.withdrawn), B(b.remaining)]);
      pa.push([]);
      pa.push(H(['التاريخ', 'الحركة', 'المبلغ', 'رأس المال', 'الربح', 'المسحوب']));
      (a.entries || []).slice().reverse().forEach(function (e) {
        pa.push([D(e.date), X(paTypeLabel(e.type) + (e.dealNo ? ' ' + e.dealNo : '')), N(e.amount), N(e.capitalAfter), N(e.profitAfter), N(e.withdrawnAfter)]);
      });
    });
    if (!pa.length) pa.push([{ v: 'مفيش حسابات شركاء', t: 'tb' }]);
    S.push({ name: 'حساب الشريك', widths: [14, 28, 14, 14, 14, 14], rows: pa, freeze: 0, filter: null });

    /* بنود المستندات: الوحدة والمعامل والضريبة لكل بند */
    /* سطور الجرد مالهاش qty ولا سعر — بتتكتب في أعمدتها هي (عدّ / رصيد قبل / فرق) */
    var ln = [H(['المستند', 'النوع', 'التاريخ', 'الصنف', 'وحدة البند', 'الكمية', 'الكمية بالمخزون', 'السعر', 'الإجمالي', 'ضريبة %', 'الضريبة', 'عدّ الجرد', 'رصيد قبل', 'فرق الجرد'])];
    db.docs.slice().reverse().forEach(function (d) {
      (d.lines || []).forEach(function (l) {
        if (!l.itemId) return;
        var st = d.kind === 'stocktake';
        var f = GM.lineFactor(db, l), q = Number(l.qty) || 0;
        ln.push([X(d.no), X(KIND[d.kind] ? KIND[d.kind].label : d.kind), D(d.date), X(item(l.itemId).name),
          X(GM.lineUnit(db, l) || ''),
          st ? X('—') : N(q), st ? X('—') : N(q * f),
          st ? X('—') : N(l.price), st ? X('—') : N(q * (Number(l.price) || 0)),
          st ? X('—') : N(l.taxRate || 0), st ? X('—') : N(l.taxAmt || 0),
          st ? N(l.counted) : X('—'), st ? N(l.before) : X('—'), st ? N(l.diff) : X('—')]);
      });
    });
    S.push({ name: 'بنود المستندات', widths: [14, 16, 13, 28, 12, 10, 14, 12, 14, 10, 12, 11, 11, 11], rows: ln, freeze: 1, filter: 'A1:N' + ln.length });

    /* التكلفة الحقيقية: رقم المخزون ورقمه هو، جنب بعض */
    /* الهامش هنا بنفس وحدة الشاشة: جنيه للوحدة. النسبة في عمودين باسمهم عشان مفيش لبس. */
    var tc = [H(['الصنف', 'الوحدة', 'الرصيد', 'متوسط التكلفة (FIFO)', 'تكلفتي', 'الفرق', 'سعر البيع',
      'هامش على FIFO (ج.م/وحدة)', 'هامش على تكلفتي (ج.م/وحدة)', 'هامش FIFO %', 'هامش تكلفتي %', 'قيمة المخزون'])];
    db.items.forEach(function (i) {
      var isS2 = GM.isSet(i);
      var q2 = isS2 ? GM.setPhysical(db, i.id) : GM.physical(db, i.id);
      var c2 = isS2 ? GM.setCost(db, i.id) : GM.avgCost(db, i.id);
      var m2 = (i.costRows || []).reduce(function (t, r) { return t + (Number(r.amount) || 0); }, 0);
      var hm = (i.costRows || []).length > 0;
      var pr2 = GM.priceFor(db, i.id, '', 'sale');
      tc.push([X(i.name), X(isS2 ? '' : (i.unit || '')), N(q2), N(c2), hm ? N(m2) : X('—'), hm ? N(m2 - c2) : X('—'), N(pr2),
        pr2 ? N(pr2 - c2) : X('—'), (hm && pr2) ? N(pr2 - m2) : X('—'),
        pr2 ? N((pr2 - c2) / pr2 * 100) : X('—'), (hm && pr2) ? N((pr2 - m2) / pr2 * 100) : X('—'), N(isS2 ? 0 : q2 * c2)]);
    });
    S.push({ name: 'التكلفة الحقيقية', widths: [28, 12, 10, 18, 12, 12, 12, 18, 20, 12, 14, 14], rows: tc, freeze: 1, filter: 'A1:L' + tc.length });

    /* غنيم AI: نفس سطور الشاشة، كل سطر ومصدره */
    var ai = [[{ v: 'غنيم AI — قراءة الكتب', t: 'ttl' }], [{ v: 'من غير إنترنت ومن غير أي خدمة برة. كل سطر مكتوب جنبه الرقم اللي جاله منه.', t: 'tb' }], []];
    insightSections().forEach(function (x) {
      ai.push([{ v: x.title, t: 'tb' }]);
      if (x.note) ai.push([{ v: x.note, t: 'tb' }]);
      if (!x.lines.length) ai.push([{ v: x.empty, t: 'tb' }]);
      x.lines.forEach(function (l) {
        ai.push([X(String(l.t).replace(/<[^>]+>/g, '')), X(String(l.s).replace(/<[^>]+>/g, ''))]);
      });
      ai.push([]);
    });
    S.push({ name: 'غنيم AI', widths: [60, 44], rows: ai, freeze: 0, filter: null });
    /* شيتات البلاستيك بتتضاف لو الشركة دي فيها خط بلاستيك — نفس التصدير، ونفس الشيت الأونلاين لما يرجع */
    try { if (typeof GM_PLASTICS !== 'undefined' && db.plastics) GM_PLASTICS.sheets(db).forEach(function (sh) { S.push(sh); }); } catch (ePL) { }
    return S;
  }
  function accName(id) { var a = (db.accounts || []).filter(function (x) { return x.id === id; })[0]; return a ? a.name : '—'; }
  function exportWorkbook() {
    if (hidePrices()) return toast('حساب الإدخال ممنوع يصدّر أسعار', true);
    try {
      var sheets = wbSheets();
      var u8 = GM_XLSX.build(sheets);
      var blob = new Blob([u8], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      var url = URL.createObjectURL(blob);
      var coFile = (coName(coActive()) || 'ghoneim').replace(/[\\/:*?"<>|]+/g, '').trim().replace(/\s+/g, '-');
      var a = el('a'); a.href = url; a.download = 'ghoneim-metal-' + coFile + '-' + GM.today() + '.xlsx'; a.click();
      setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
      toast('تم تنزيل ملف إكسل — ' + sheets.length + ' ورقة');
    } catch (e) { toast('تعذر تجهيز ملف إكسل: ' + (e && e.message ? e.message : ''), true); }
  }
  /* ---------- غنيم AI: قراءة كتبه بقواعد على بياناته، من غير إنترنت ولا خدمة برة ---------- */
  function insightSections() {
    var hp = hidePrices();
    var today = GM.today();
    var monthStart = today.slice(0, 8) + '01';
    var sec = [];
    function dayDiff(d) {
      if (!d) return 0;
      var a = new Date(d + 'T00:00:00').getTime(), b = new Date(today + 'T00:00:00').getTime();
      return Math.max(0, Math.round((b - a) / 86400000));
    }
    function box(title, note, lines, emptyTxt) { sec.push({ title: title, note: note, lines: lines, empty: emptyTxt || 'مفيش حاجة هنا دلوقتي.' }); }
    function uTxt(i) { return i && i.unit ? ' ' + i.unit : ''; }
    var nowNote = 'الأرقام من كل الحركات لحد ' + today + '.';

    /* 1) حد التنبيه */
    var low = db.items.filter(function (i) { var av = GM.available(db, i.id); return (Number(i.min) || 0) > 0 && av <= (Number(i.min) || 0); });
    box('أصناف عند حد التنبيه أو تحته',
      'المتاح = الرصيد ناقص المحجوز لأوامر بيع. الحد هو اللي إنت كتبته على الصنف. ' + nowNote,
      low.map(function (i) {
        var av = GM.available(db, i.id), mn = Number(i.min) || 0;
        return { t: esc(i.name) + ' — متاح ' + GM.fmt(av) + uTxt(i) + '، الحد ' + GM.fmt(mn) + '، ناقص ' + GM.fmt(Math.max(0, mn - av)) + uTxt(i), s: 'الرصيد ' + GM.fmt(GM.physical(db, i.id)) + ' — محجوز ' + GM.fmt(GM.reserved(db, i.id)) + ' — الحد ' + GM.fmt(mn) };
      }), 'كل الأصناف فوق حد التنبيه اللي إنت محدده.');

    /* 2) بيع بأقل من التكلفة */
    var under = [], underCust = [];
    db.items.forEach(function (i) {
      if (GM.isSet(i)) return;
      var c = GM.avgCost(db, i.id), pr = Number(i.price) || 0;
      if (c > 0 && pr > 0 && pr < c) under.push({ t: esc(i.name) + ' — بيتباع ' + GM.fmt(pr) + ' والتكلفة ' + GM.fmt(c) + '، خسارة ' + GM.fmt(c - pr) + ' على كل ' + (i.unit || 'وحدة'), s: 'سعر البيع من الصنف، والتكلفة متوسط FIFO من حركات المخزون' });
      (i.customers || []).forEach(function (r) {
        if (!(Number(r.price) > 0) || !(c > 0)) return;
        if (Number(r.price) < c) {
          var pn2 = (db.partners.find(function (x) { return x.id === r.partnerId; }) || {}).name || '؟';
          underCust.push({ t: esc(i.name) + ' عند ' + esc(pn2) + ' — سعره ' + GM.fmt(r.price) + ' والتكلفة ' + GM.fmt(c), s: 'السعر من قائمة أسعار العميل على الصنف' });
        }
      });
    });
    box('أصناف بتتباع بأقل من تكلفتها', 'سعر البيع مقابل متوسط التكلفة (FIFO) من المخزون. ' + nowNote, under.concat(underCust), 'مفيش صنف سعره أقل من تكلفته.');

    /* 3) الكاش */
    var negAcc = [], dues = 0;
    db.accounts.forEach(function (a) { var b = GM.accountBalance(db, a.id); if (b < 0) negAcc.push({ t: esc(a.name) + ' — الرصيد ' + GM.money(b), s: 'الرصيد من الحركات المالية المسجلة على الحساب' }); });
    db.partners.forEach(function (p) { if (p.kind === 'supplier') { var b = GM.partnerBalance(db, p.id); if (b < 0) dues += -b; } });
    var cashNow = db.accounts.reduce(function (t, a) { return t + GM.accountBalance(db, a.id); }, 0);
    var cashLines = negAcc.slice();
    cashLines.push({ t: 'الخزائن والبنوك دلوقتي: ' + GM.money(cashNow), s: 'مجموع أرصدة الحسابات من الحركات المسجلة' });
    if (dues > 0) cashLines.push({ t: 'علينا للموردين: ' + GM.money(dues) + (cashNow - dues < 0 ? ' — لو اتسددوا كلهم الكاش يبقى ' + GM.money(cashNow - dues) : ''), s: 'مجموع أرصدة الموردين اللي علينا' });
    cashLines.push({ t: 'مش بنقدر نتوقع كاش الشهر الجاي', s: 'مفيش تواريخ استحقاق مسجلة على الفواتير. عشان نتوقع، لازم تاريخ استحقاق لكل فاتورة (أو مدة سداد للعميل والمورد)' });
    box('الكاش', 'أرصدة فعلية من المستندات، مش توقع. ' + nowNote, cashLines, '');

    /* 4) عملاء عليهم متأخر */
    var overdue = [];
    db.partners.forEach(function (p) {
      if (p.kind !== 'customer') return;
      var bal = GM.partnerBalance(db, p.id);
      if (!(bal > 0.5)) return;
      var invs = db.docs.filter(function (d) { return d.kind === 'invoice' && !d.reversed && d.partnerId === p.id; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
      var paid = db.docs.filter(function (d) { return d.kind === 'receipt' && !d.reversed && d.partnerId === p.id; }).reduce(function (t, d) { return t + GM.docTotal(d); }, 0);
      var rest = paid, oldest = null;
      invs.forEach(function (d) {
        var amt = GM.docTotal(d);
        if (rest >= amt) { rest -= amt; return; }
        if (!oldest) oldest = d;
      });
      var from = oldest ? oldest.date : (invs[0] ? invs[0].date : '');
      overdue.push({ t: esc(p.name) + ' — عليه ' + GM.money(bal) + (from ? '، أقدم فاتورة لسه مش متحصلة ' + esc(oldest ? oldest.no : invs[0].no) + ' من ' + dayDiff(from) + ' يوم' : ''), s: from ? 'العمر محسوب من أقدم فاتورة لسه مش متغطية بالتحصيلات (التحصيل بيتخصم من الأقدم)' : 'مفيش فاتورة مسجلة ليه' });
    });
    box('عملاء عليهم فلوس متأخرة', 'الرصيد اللي على العميل، وعمر أقدم فاتورة لسه مش متحصلة. ' + nowNote, overdue, 'مفيش عميل عليه رصيد.');

    /* 5) أوامر واقفة */
    var stuck = [];
    db.docs.forEach(function (d) {
      if (d.reversed) return;
      if (d.kind === 'sale' && (d.status === 'open' || d.status === 'partial')) {
        var rem = (d.lines || []).reduce(function (t, l) { return t + GM.soRemaining(l); }, 0);
        if (rem > 0) stuck.push({ t: 'أمر بيع ' + esc(d.no) + ' — ' + esc((db.partners.find(function (x) { return x.id === d.partnerId; }) || {}).name || '') + '، لسه ' + GM.fmt(rem) + ' مش مسلّمة، فاتح من ' + dayDiff(d.date) + ' يوم', s: 'من ' + dmy(d.date) + ' — الحالة ' + esc(d.status) });
      }
      if (d.kind === 'purchase' && (d.status === 'open' || d.status === 'partial')) {
        var remP = (d.lines || []).reduce(function (t, l) { return t + GM.poRemaining(l); }, 0);
        if (remP > 0) stuck.push({ t: 'أمر شراء ' + esc(d.no) + ' — لسه ' + GM.fmt(remP) + ' مش مستلمة، فاتح من ' + dayDiff(d.date) + ' يوم', s: 'من ' + dmy(d.date) + ' — الحالة ' + esc(d.status) });
      }
    });
    box('أوامر واقفة', 'أوامر بيع فيها كمية مش مسلّمة، وأوامر شراء فيها كمية مش مستلمة. ' + nowNote, stuck, 'مفيش أوامر واقفة.');

    /* 6) إعادة الطلب */
    box('إعادة الطلب',
      'القاعدة اللي استخدمتها: المقترح = (حد التنبيه × 2) − المتاح، ولو الناتج صفر أو أقل مفيش اقتراح. القاعدة دي مش رقم من عندنا، غيّرها زي ما تحب. ' + nowNote,
      low.map(function (i) {
        var av = GM.available(db, i.id), mn = Number(i.min) || 0, sug = Math.ceil((mn * 2 - av) * 100) / 100;
        if (!(sug > 0)) return null;
        return { t: esc(i.name) + ' — اطلب ' + GM.fmt(sug) + uTxt(i), s: '(الحد ' + GM.fmt(mn) + ' × 2) − المتاح ' + GM.fmt(av) + ' = ' + GM.fmt(sug) };
      }).filter(Boolean), 'مفيش صنف محتاج إعادة طلب.');

    /* 7) هامش كل صنف */
    var marg = db.items.filter(function (i) { return !GM.isSet(i) && (Number(i.price) || 0) > 0 && GM.avgCost(db, i.id) > 0; }).map(function (i) {
      var pr = Number(i.price) || 0, c = GM.avgCost(db, i.id);
      return { i: i, pr: pr, c: c, pct: (pr - c) / pr * 100 };
    }).sort(function (a, b) { return a.pct - b.pct; });
    box('هامش كل صنف — على المتوسط الحالي', 'الهامش = (سعر البيع − متوسط تكلفة المخزون الحالي) ÷ سعر البيع. ده مش التكلفة اللي اتسجلت وقت البيع. الأضعف الأول. ' + nowNote,
      marg.map(function (m) { return { t: esc(m.i.name) + ' — هامش ' + GM.fmt(m.pct) + '% (على المتوسط الحالي: ' + GM.fmt(m.pr) + ' − ' + GM.fmt(m.c) + ')', s: 'سعر البيع ' + GM.fmt(m.pr) + '، ومتوسط التكلفة الحالي ' + GM.fmt(m.c) + ' — مش التكلفة الفعلية اللي اتسجلت وقت البيع' }; }),
      'مفيش صنف عنده سعر وتكلفة معروفين.');

    /* 8) قراءة الشهر */
    var k = GM.kpis(db, monthStart, today), cp = GM.coProfit(db);
    var byItem = {};
    db.docs.forEach(function (d) {
      if (d.kind !== 'invoice' || d.reversed || d.date < monthStart) return;
      var so = d.ref ? db.docs.filter(function (x) { return x.kind === 'sale' && x.no === d.ref; })[0] : null;
      (d.lines || []).forEach(function (l) {
        var sl = so ? (so.lines || []).filter(function (x) { return x.id === l.soLineId; })[0] : null;
        var c = (sl && sl.cost != null) ? Number(sl.cost) : GM.avgCost(db, l.itemId) * GM.lineFactor(db, l);
        var gp = (Number(l.qty) || 0) * ((Number(l.price) || 0) - (Number(c) || 0));
        byItem[l.itemId] = (byItem[l.itemId] || 0) + gp;
      });
    });
    var top = Object.keys(byItem).map(function (id) { var it = db.items.find(function (x) { return x.id === id; }) || {}; return { name: it.name || id, gp: byItem[id] }; }).sort(function (a, b) { return b.gp - a.gp; }).slice(0, 3);
    var osRows = otherStockRows();
    var osTop = osRows.slice().sort(function (a, b) { return b.value - a.value; })[0];
    box('بضاعة عند الغير',
      'الكمية اللي عند مصنع أو جهة تانية: ملكك، مش في مخزنك، وبتحسب في قيمة مخزونك. ' + nowNote,
      osTop ? [
        { t: 'أكبر بضاعة عند الغير: ' + esc(osTop.item.name) + ' — ' + GM.fmt(osTop.qty) + ' ' + esc(osTop.item.unit || '') + ' عند ' + esc(osTop.wh.party || osTop.wh.name), s: 'قيمتها ' + GM.money(osTop.value) + ' — آخر حركة ' + (osTop.last || '—') },
        { t: 'إجمالي اللي عند الغير: ' + GM.money(osRows.reduce(function (t2, r) { return t2 + r.value; }, 0)), s: osRows.length + ' سطر عند ' + otherWhs().length + ' جهة' }
      ] : [],
      'مفيش حاجة عند الغير دلوقتي.');
    box('قراءة الشهر',
      'من ' + monthStart + ' لحد ' + today + '.',
      [
        { t: 'مبيعات الفترة: ' + GM.money(k.sales), s: 'مجموع الفواتير المرحّلة في الفترة' +
          ((GM.profitFor(db, monthStart, today).otherIncome || 0) > 0
            ? ' + إيراد آخر ' + GM.money(GM.profitFor(db, monthStart, today).otherIncome) + ' = إجمالي إيراد ' + GM.money(GM.profitFor(db, monthStart, today).revenue)
            : '') },
        { t: 'مصروفات الفترة: ' + GM.money(k.expenses), s: 'مستندات المصروفات في الفترة' },
        (function () {
          var es = GM.expenseSummary(db, monthStart, today);
          var topCat = es.rows.slice().sort(function (a, b) { return b.total - a.total; })[0];
          if (!topCat || !(topCat.total > 0)) return { t: 'أكتر قسم بياكل مصروفات: مفيش مصروفات في الفترة', s: 'من ' + monthStart + ' لحد ' + today };
          return { t: 'أكتر قسم بياكل مصروفات: ' + esc(topCat.name) + ' — ' + GM.money(topCat.total), s: topCat.count + ' مستند، من إجمالي ' + GM.money(es.total) + ' في الفترة (' + monthStart + ' لحد ' + today + ')' };
        })(),
        { t: 'ربح الشركة لحد النهارده: ' + GM.money(cp.profit), s: 'مبيعات − تكلفة البضاعة المبيعة − مصروفات، على كل الفترة مش الشهر بس' },
        { t: top.length ? 'أكتر أصناف بتجيب ربح في الفترة — بالفعلي المحقق: ' + top.map(function (x) { return esc(x.name) + ' ' + GM.money(x.gp); }).join(' — ') : 'مفيش فواتير في الشهر ده لسه', s: 'ربح كل صنف = الكمية × (سعر البيع − التكلفة الفعلية المحققة اللي اتسجلت وقت التسليم)' }
      ], '');

    return sec;
  }
  R.insights = function () {
    var sec = insightSections();
    var totalLines = sec.reduce(function (t, x) { return t + x.lines.length; }, 0);
    var cards = sec.map(function (x) {
      return '<div class="card" style="margin-bottom:10px"><div class="card-h"><h3>' + esc(x.title) + '</h3><span class="muted" style="font-size:11.5px">' + x.lines.length + '</span></div>' +
        (x.note ? '<p class="muted" style="font-size:11.5px;line-height:1.7;margin:0;padding:0 14px 8px">' + x.note + '</p>' : '') +
        (x.lines.length
          ? '<div style="padding:2px 14px 10px;font-size:13px;line-height:1.7">' + x.lines.map(function (l) { return '<div style="padding:7px 0;border-top:1px solid var(--border)"><div>' + l.t + '</div><div class="muted" style="font-size:11.5px">' + l.s + '</div></div>'; }).join('') + '</div>'
          : '<p class="muted" style="font-size:12.5px;margin:0;padding:0 14px 12px">' + esc(x.empty) + '</p>') +
        '</div>';
    }).join('');
    return '<div class="page-head"><div><h1>غنيم AI</h1><p class="muted" style="margin:4px 0 0;font-size:12.5px">بيقرا كتبك إنت بس — من غير إنترنت ومن غير أي خدمة برة. كل سطر مكتوب جنبه الرقم اللي جاله منه.</p></div></div>' +
      (totalLines === 0 ? '<div class="card"><p style="padding:16px 14px;margin:0">مفيش حاجة محتاجة انتباه دلوقتي.</p></div>' : '') + cards;
  };

  /* ---------- التكلفة الحقيقية: رقمه هو ورقم المخزون، جنب بعض ومش بنوفّق بينهم ---------- */
  R.truecost = function () {
    var hp = hidePrices();
    /* شاشة تكاليف بالكامل: دور «من غير أسعار» مابيشوفش ولا رقم منها —
       لا متوسط تكلفة ولا تكلفة مكتوبة ولا فرق. */
    if (hp) return '<div class="page-head"><div><h1>التكلفة الحقيقية</h1></div></div>' +
      '<div class="card"><p class="empty">الشاشة دي فيها تكاليف وأسعار — للمالك أو المحاسب بس.</p></div>';
    var rows = db.items.map(function (i) {
      var isSet = GM.isSet(i);
      var q = isSet ? GM.setPhysical(db, i.id) : GM.physical(db, i.id);
      var fifo = isSet ? GM.setCost(db, i.id) : GM.avgCost(db, i.id);
      var mine = (i.costRows || []).reduce(function (t, r) { return t + (Number(r.amount) || 0); }, 0);
      var hasMine = (i.costRows || []).length > 0;
      var sell = GM.priceFor(db, i.id, '', 'sale');
      return { it: i, isSet: isSet, q: q, fifo: fifo, mine: mine, hasMine: hasMine, sell: sell, diff: hasMine ? mine - fifo : 0,
        /* قيمة الطقم في العمود صفر: مكوّناته محسوبة في سطورها */
        val: isSet ? 0 : q * fifo };
    });
    rows.sort(function (a, b) {
      var ad = a.hasMine && Math.abs(a.diff) > 1e-9 ? 1 : 0, bd = b.hasMine && Math.abs(b.diff) > 1e-9 ? 1 : 0;
      if (ad !== bd) return bd - ad;
      return String(a.it.name || '').localeCompare(String(b.it.name || ''), 'ar');
    });
    var body = rows.map(function (r) {
      var d = r.diff;
      var pill = !r.hasMine ? '<span class="muted">—</span>'
        : (Math.abs(d) < 1e-9 ? '<span class="pill info">زي بعض</span>'
          : '<span class="pill ' + (d > 0 ? 'rev' : 'ok') + '">' + (d > 0 ? 'أعلى' : 'أقل') + ' ' + GM.fmt(Math.abs(d)) + '</span>');
      var mFifo = r.sell ? r.sell - r.fifo : 0, mMine = r.hasMine && r.sell ? r.sell - r.mine : 0;
      return '<tr><td><b>' + esc(r.it.name) + '</b>' + (!r.isSet && r.it.unit ? ' <span class="muted">' + esc(r.it.unit) + '</span>' : '') + (r.isSet ? ' <span class="pill info">طقم</span>' : '') +
        '<div style="margin-top:5px"><button class="btn sm ghost" style="padding:2px 7px;font-size:10.5px" data-trace="avgcost" data-trace-id="' + r.it.id + '">منين؟</button></div></td>' +
        '<td class="m-hide">' + GM.fmt(r.q) + '</td>' +
        '<td>' + (r.q > 0 || r.fifo ? GM.fmt(r.fifo) : '—') + '</td>' +
        '<td>' + (r.hasMine ? GM.fmt(r.mine) : '<span class="muted">—</span>') + '</td>' +
        '<td>' + pill + '</td>' +
        (hp ? '' : '<td class="m-hide">' + (r.sell ? GM.fmt(mFifo) : '—') + '</td><td class="m-hide">' + (r.hasMine && r.sell ? GM.fmt(mMine) : '—') + '</td><td class="m-hide">' + GM.fmt(r.val) + (r.isSet ? '<span style="font-size:10.5px;color:var(--muted);display:block">محسوب في مكوّناته</span>' : '') + '</td>') +
        '</tr>';
    }).join('');
    var totalFifo = GM.stockValue(db);
    var withMine = rows.filter(function (r) { return r.hasMine; });
    var diffCount = withMine.filter(function (r) { return Math.abs(r.diff) > 1e-9; }).length;
    return '<div class="page-head"><div><h1>التكلفة الحقيقية</h1><p class="muted" style="margin:4px 0 0;font-size:12.5px">رقمين لكل صنف: متوسط التكلفة من المخزون، وتكلفتك اللي إنت كتبتها. الاتنين ظاهرين باسمهم.</p></div></div>' +
      '<div class="card" style="margin-bottom:10px"><div style="padding:12px 14px;font-size:12.5px;line-height:1.9">' +
      '<b>متوسط التكلفة (FIFO)</b> — بيتحسب من حركات المخزون نفسها (شراء واستلام)، وهو اللي بيقيّم المخزون وبيطلع منه الربح.' +
      '<br><b>تكلفتي</b> — مجموع مكونات التكلفة اللي إنت كتبتها في الصنف (مسبك، تشطيب، أجرة، دهان، تغليف، هالك...). رقمك إنت، ومش بيغيّر المخزون ولا الربح.' +
      '<br><span class="muted">لو الرقمين مختلفين بنعرضهم الاتنين ومش بنوفّق بينهم. عشان تغيّر تكلفتك: افتح الصنف وعدّل مكوناته.</span></div></div>' +
      '<div class="card"><div class="card-h"><h3>الأصناف (' + rows.length + ')</h3>' + (hp ? '' : '<span class="muted" style="font-size:12px">قيمة المخزون على FIFO: <b>' + GM.money(totalFifo) + '</b></span>') + '</div>' +
      (rows.length ? '<div class="tblwrap"><table class="tbl"><thead><tr><th>الصنف</th><th class="m-hide">الرصيد</th><th>متوسط التكلفة (FIFO)</th><th>تكلفتي</th><th>الفرق</th>' + (hp ? '' : '<th class="m-hide">هامش على FIFO</th><th class="m-hide">هامش على تكلفتي</th><th class="m-hide">قيمة المخزون</th>') + '</tr></thead><tbody>' + body + '</tbody></table></div>' : '<p class="empty">مفيش أصناف لسه.</p>') +
      '</div>' +
      (withMine.length ? '<p class="muted" style="font-size:12px;margin-top:10px">' + withMine.length + ' صنف ليه تكلفة مكتوبة' + (diffCount ? '، والرقمين مختلفين في ' + diffCount + ' منهم.' : '، وكلهم زي متوسط المخزون.') + '</p>' : '<p class="muted" style="font-size:12px;margin-top:10px">مفيش صنف اتكتبت له مكونات تكلفة لسه.</p>');
  };

  /* ---------- الشركات ---------- */
  R.companies = function () {
    var a = myCompanies(), act = coActive(), hp = hidePrices();
    var cards = a.map(function (c) {
      var live = c.id === act;
      var b = live ? db : readBook(c.id);
      var body;
      if (!b) {
        body = '<p class="muted" style="color:var(--danger)">مقدرتش أقرأ بيانات الشركة دي على الجهاز. متلمسش حاجة، وقول للمحاسب.</p>';
      } else if (hp) {
        body = '<p class="muted">الأرقام مخفية لحسابك.</p>';
      } else {
        var k = GM.kpis(b, (b.meta && b.meta.startDate) || GM.today(), '9999-12-31');
        var pr = GM.coProfit(b);
        body = '<div class="kpis small" style="margin:0">' +
          '<div class="kpi green"><span>الكاش والبنوك</span><b>' + GM.fmt(k.cash + k.bank) + '</b><i>ج.م</i></div>' +
          '<div class="kpi ' + (pr.profit < 0 ? 'red' : 'blue') + '"><span>الربح حتى الآن</span><b>' + GM.fmt(pr.profit) + '</b><i>ج.م</i>' +
          '<div style="margin-top:6px"><button class="btn sm ghost" data-trace="profit">منين؟</button></div></div>' +
          '</div>' +
          '<p class="muted" style="font-size:11.5px;margin:10px 0 0;line-height:1.7">' + (pr.otherIncome > 0 ? 'إجمالي الإيراد ' + GM.fmt(pr.revenue) + ' (فواتير ' + GM.fmt(pr.invoices) + ' + إيراد آخر ' + GM.fmt(pr.otherIncome) + ')<br>' : '') + 'الربح = المبيعات المفوترة ' + GM.fmt(pr.revenue) +
          ' − تكلفة البضاعة المبيعة ' + GM.fmt(pr.cogs) + ' − المصروفات ' + GM.fmt(pr.expenses) +
          '<br>مبيعات الشركة دي لوحدها: ' + GM.fmt(k.sales) + ' — مستنداتها: ' + ((b.docs || []).length) + '</p>';
      }
      return '<div class="card"><div class="card-h"><h3>' + esc(c.name) + (live ? ' <span class="pill ok">مفتوحة</span>' : '') + '</h3>' +
        '<div class="qa">' + (isOwner() ? '<button class="btn sm ghost" data-co-rename="' + c.id + '">تغيير الاسم</button>' : '') +
        (live ? '' : '<button class="btn primary sm" data-co-open="' + c.id + '">افتح</button>') + '</div></div>' +
        '<div style="padding:12px 16px">' + body + '</div></div>';
    }).join('');
    return '<div class="card" style="margin-bottom:10px"><div style="padding:12px 14px"><label class="fld"><span>اسم المجموعة (اللي فوق كل الشركات)</span>' +
      '<input id="grpName" value="' + esc((db.meta && db.meta.group) || '') + '" placeholder="اكتب اسم المجموعة"></label>' +
      '<button class="btn primary sm" data-act="saveGroup">حفظ اسم المجموعة</button></div></div>' +
      '<div class="page-head"><div><h1>الشركات</h1><p class="muted">كل شركة دفترها لوحده: خزنتها ومخزنها وأصنافها وعملاءها وتقاريرها. الأرقام تحت كل شركة بتاعتها لوحدها، ومفيش جمع بين شركتين.</p></div>' +
      '<div class="qa">' + (myCompanies().length > 1 ? '<button class="btn" data-go="#/group">شاشة المجموعة</button>' : '') + (isOwner() ? '<button class="btn primary" data-act="coNew">+ شركة جديدة</button>' : '') + '</div></div>' +
      cards +
      '<div class="card"><div class="card-h"><h3>ملاحظة</h3></div><div style="padding:4px 16px 14px"><p class="muted">الشركة المفتوحة بس هي اللي بتتسجل عليها أي حركة. لو عايز تشتغل في التانية، دوس «افتح» جنبها. الاسم اللي فوق في كل شاشة وفي كل طباعة هو اسم الشركة المفتوحة.</p></div></div>';
  };

  /* ---------- شاشة المجموعة: فوق كل الشركات ---------- */
  R.group = function () {
    var a = myCompanies(), act = coActive(), hp = hidePrices();
    var rows = a.map(function (c) {
      var live = c.id === act;
      var b = live ? db : readBook(c.id);
      if (!b) return { c: c, live: live, bad: true };
      var k = GM.kpis(b, (b.meta && b.meta.startDate) || GM.today(), '9999-12-31');
      var pr = GM.coProfit(b);
      var rev = pr.revenue || 0;
      return { c: c, live: live, sales: k.sales, profit: pr.profit, rev: rev, cogs: pr.cogs || 0, exp: pr.expenses || 0,
        margin: rev > 0 ? (pr.profit / rev * 100) : null, cash: k.cash + k.bank, due: k.custDue, stock: k.stock, docs: (b.docs || []).length };
    });
    var good = rows.filter(function (r) { return !r.bad && !hp; });
    var ranked = good.slice().sort(function (x, y) { return y.profit - x.profit; });
    var best = ranked[0], worst = ranked[ranked.length - 1];
    var winners = ranked.filter(function (r) { return r.profit > 0; });
    var losers = ranked.filter(function (r) { return r.profit < 0; });
    var tot = good.reduce(function (s, r) { return { sales: s.sales + r.sales, profit: s.profit + r.profit, cash: s.cash + r.cash, due: s.due + r.due, stock: s.stock + r.stock }; }, { sales: 0, profit: 0, cash: 0, due: 0, stock: 0 });

    var verdict = '';
    if (hp) verdict = '<p class="muted">الأرقام مخفية لحسابك.</p>';
    else if (!ranked.length) verdict = '<p class="muted">مفيش شركة فيها أرقام لسه، فمفيش مين كسبان ومين خسران.</p>';
    else if (ranked.length === 1) verdict = '<p class="muted">فيه شركة واحدة بس مسجّلة: <b>' + esc(best.c.name) + '</b> — ربحها حتى الآن ' + GM.fmt(best.profit) + ' ج.م. مفيش مقارنة لسه.</p>';
    else {
      var lines = [];
      if (winners.length) {
        lines.push('اللي بيكسب: ' + winners.map(function (r) { return '<b>' + esc(r.c.name) + '</b> ' + GM.fmt(r.profit) + ' ج.م'; }).join('، '));
      }
      if (losers.length) {
        lines.push('اللي خسران: ' + losers.map(function (r) { return '<b>' + esc(r.c.name) + '</b> ' + GM.fmt(r.profit) + ' ج.م'; }).join('، '));
      }
      if (!winners.length && !losers.length) lines.push('كل الشركات على الصفر لحد الآن: مفيش ربح ولا خسارة.');
      else if (!winners.length) lines.push('مفيش شركة رابحة لحد الآن.');
      else if (!losers.length) lines.push('مفيش شركة خسرانة.');
      if (winners.length > 1) lines.push('الأعلى ربحًا: <b>' + esc(best.c.name) + '</b>' + (best.margin == null ? '' : ' (هامش ' + GM.fmt(best.margin) + '%)'));
      verdict = lines.map(function (t) { return '<p style="margin:0 0 6px">' + t + '</p>'; }).join('');
    }

    var kpi = function (label, val, cls, unit) {
      return '<div class="kpi ' + (cls || '') + '"><span>' + label + '</span><b>' + val + '</b><i>' + (unit == null ? 'ج.م' : unit) + '</i></div>';
    };
    var cards = rows.map(function (r) {
      var head = '<div class="card-h"><h3 style="flex:1 1 auto;min-width:0">' + esc(r.c.name) +
        (r.live ? ' <span class="pill">مفتوحة</span>' : '') +
        (ranked.length > 1 && !hp && r.profit > 0 && r.profit === best.profit ? ' <span class="pill ok">الأعلى ربحًا</span>' : '') +
        (ranked.length > 1 && !hp && r.profit < 0 ? ' <span class="pill bad">خسرانة</span>' : '') + '</h3>' +
        '<div class="qa" style="flex:0 0 auto">' + (r.live ? '' : '<button class="btn primary sm" data-co-open="' + r.c.id + '">افتح</button>') + '</div></div>';
      if (r.bad) return '<div class="card">' + head + '<div style="padding:12px 16px"><p class="muted" style="color:var(--danger)">مقدرتش أقرا دفتر الشركة دي على الجهاز. متلمسش حاجة وقول للمحاسب.</p></div></div>';
      if (hp) return '<div class="card">' + head + '<div style="padding:12px 16px"><p class="muted">الأرقام مخفية لحسابك.</p></div></div>';
      return '<div class="card">' + head + '<div style="padding:12px 16px">' +
        '<div class="kpis small" style="margin:0">' +
        kpi('المبيعات', GM.fmt(r.sales), 'blue') +
        kpi('الربح حتى الآن', GM.fmt(r.profit) + '<div style="margin-top:6px"><button class="btn sm ghost" style="padding:3px 8px;font-size:11px" data-trace="profit">منين؟</button></div>', r.profit < 0 ? 'red' : (r.profit > 0 ? 'green' : '')) +
        kpi('الهامش', r.margin == null ? '—' : GM.fmt(r.margin), '', '%') +
        kpi('كاش وبنوك', GM.fmt(r.cash), 'green') +
        kpi('مستحق على العملاء', GM.fmt(r.due), '') +
        kpi('قيمة المخزون (FIFO)', GM.fmt(r.stock), '') +
        '</div>' +
        '<p class="muted" style="font-size:11.5px;margin:10px 0 0;line-height:1.7">الربح = المبيعات المفوترة ' + GM.fmt(r.rev) + ' − تكلفة البضاعة المبيعة ' + GM.fmt(r.cogs) + ' − المصروفات ' + GM.fmt(r.exp) + '<br>مستندات الشركة: ' + r.docs + '</p>' +
        '</div></div>';
    }).join('');

    return '<div class="page-head"><div><h1>' + esc((db.meta && db.meta.group) || 'المجموعة') + '</h1>' +
      '<p class="muted">شاشة واحدة فوق كل الشركات: كل شركة بأرقامها لوحدها، ومين كسبان ومين خسران. الجمع اللي تحت موجود هنا بس — جوه أي شركة مش هتلاقي جمع بين شركتين.</p></div>' +
      '<div class="qa"><button class="btn" data-go="#/companies">إدارة الشركات</button></div></div>' +
      '<div class="card"><div class="card-h"><h3>مين كسبان ومين خسران</h3></div><div style="padding:4px 16px 14px">' + verdict + '</div></div>' +
      cards +
      (hp || !good.length ? '' : '<div class="card" style="border:2px solid var(--border)"><div class="card-h"><h3>إجمالي المجموعة</h3><span class="muted" style="font-size:12px">جمع بين الشركات — هنا بس</span></div>' +
        '<div style="padding:12px 16px"><div class="kpis small" style="margin:0">' +
        kpi('المبيعات', GM.fmt(tot.sales), 'blue') +
        kpi('الربح', GM.fmt(tot.profit), tot.profit < 0 ? 'red' : (tot.profit > 0 ? 'green' : '')) +
        kpi('كاش وبنوك', GM.fmt(tot.cash), 'green') +
        kpi('مستحق على العملاء', GM.fmt(tot.due), '') +
        kpi('قيمة المخزون (FIFO)', GM.fmt(tot.stock), '') +
        '</div></div></div>') +
      '<div class="card"><div class="card-h"><h3>ملاحظة</h3></div><div style="padding:4px 16px 14px"><p class="muted">دوس «افتح» جنب أي شركة تفتحها على طول. اللي بتفتحه هو اللي بيتسجل عليه أي حركة، واسمه هو اللي بيطلع في كل شاشة وكل طباعة. الأرقام هنا بتتحسب من دفاتر الشركات وقت فتح الشاشة، مش من صورة قديمة.</p></div></div>';
  };

  /* ---------- التيم: الشركة الافتراضية ----------
     الموديولات: team.js (القايمة والحالة) + team-floor.js (الرسم) + team-motion.js (الحركة) + team-screen.js (الشاشة). */
  var TEAM = GM_TEAM_SCREEN.create({
    db: function () { return db; },
    esc: esc,
    hidePrices: hidePrices,
    openModal: openModal,
    closeModal: closeModal,
    allowed: allowed,
    GM: GM,
    /* تنفيذ أوامر الشات: الحفظ والرسم والاسم اللي الحركة بتتسجل باسمه */
    save: function () { try { save(); } catch (e) { } },
    render: function () { try { render(); } catch (e) { } },
    actor: function () { try { return (typeof deviceActorName === 'function' ? deviceActorName() : ''); } catch (e) { return ''; } },
    toast: function (m, bad) { try { toast(m, bad); } catch (e) { } },
    coName: function () { try { return coName(coActive()) || 'الشركة'; } catch (e) { return 'الشركة'; } },
    coActive: function () { try { return coActive(); } catch (e) { return ''; } },
    fmtDate: function (d) {
      try {
        var hh = d.getHours(), mm = d.getMinutes();
        return dmy(d.toISOString().slice(0, 10)) + ' — ' + ((hh % 12) || 12) + ':' + (mm < 10 ? '0' : '') + mm + (hh < 12 ? ' ص' : ' م');
      } catch (e) { return ''; }
    }
  });
  R.team = function () { return TEAM.screen(); };
  window.GM_TEAM_API = TEAM;   /* مقبض للتجربة والفحص — مابيغيّرش أي بيانات */

  /* ---------- البلاستيك: خط مفتاح البوتاجاز ----------
     الحساب كله في plastics.js (من غير DOM وبيتختبر لوحده)، والشاشة في plastics-screen.js.
     البلاستيك شركة جوه نفس المجموعة بدفتر لوحدها — نفس محرك logic.js، مفيش جمع بين الشركات. */
  var PLASTICS = GM_PLASTICS_SCREEN.create({
    db: function () { return db; },
    esc: esc, save: save, render: render, toast: toast,
    formModal: formModal, confirmBox: confirmBox, openModal: openModal, closeModal: closeModal,
    pageHead: pageHead, cardTable: cardTable,
    isOwner: isOwner, hidePrices: hidePrices, exportWorkbook: exportWorkbook, GM: GM,
    cos: function () { return coList() || []; },
    coActive: coActive,
    coName: function () { return coName(coActive()); },
    coSwitch: switchCompany,
    coAdd: coAdd,
    readBook: readBook,
    whName: function (id) { var w = (db.whs || []).filter(function (x) { return x.id === id; })[0]; return w ? (w.party || w.name) : ''; }
  });
  R.plastics = function () { return PLASTICS.screen(); };

  /* شاشة بتشرح بدل حاسبة الشريك السريع لما تكون الشركة المفتوحة هي البلاستيك */
  R.metalPartnerOff = function () {
    return '<div class="page-head"><div><h1>حاسبة الشريك السريع</h1><p class="muted">لخط الحديد</p></div></div>' +
      '<div class="card"><p style="padding:16px 14px;margin:0;line-height:1.9">' +
      'الشاشة دي بتاعة خط الحديد: بتقسم ربح الشريك السريع <b>50% ليه و50% علينا</b>.<br>' +
      'شركة البلاستيك شركاؤها بالتساوي (غنيم / رضا / شيرين)، ونسبهم محفوظة في سجل البلاستيك — التوزيع بيتم من شاشة «الشركاء والتوزيع».</p>' +
      '<p style="padding:0 14px 16px;margin:0"><button class="btn primary" data-go="#/plastics/partners">الشركاء والتوزيع</button></p></div>';
  };

  /* ---------- router ---------- */
  function route() {
    var h = canonRoute(location.hash || '#/');
    if (metalPartnerBlocked(h)) return R.metalPartnerOff;
    var map = { '#/': R.dashboard, '#/alerts': R.alerts, '#/modules': R.modules, '#/items': R.items, '#/consumables': R.consumables, '#/partners': R.partners,
      '#/customers': R.customers, '#/suppliers': R.suppliers, '#/purchases': R.purchases, '#/grn': R.grn,
      '#/sales': R.sales, '#/deliveries': R.deliveries, '#/invoices': R.invoices, '#/quotations': R.quotations,
      '#/returns': R.returns, '#/movements': R.movements, '#/warehouses': R.warehouses, '#/transfer': R.transfer,
      '#/stocktake': R.stocktake, '#/damage': R.damage, '#/stock': R.stock, '#/production': R.production,
      '#/prodorders': R.prodorders, '#/stages': R.stages, '#/labor': R.labor, '#/prodreports': R.prodreports,
      '#/assets': R.assets, '#/accounts': R.accounts, '#/collect': R.collect, '#/pay': R.pay,
      '#/acctransfer': R.acctransfer, '#/expenses': R.expenses, '#/moves': R.moves, '#/finance': R.finance,
      '#/inbox': R.inbox, '#/docs': R.docs, '#/reconcile': R.reconcile, '#/conflicts': R.conflicts, '#/settings': R.settings, '#/audit': R.audit, '#/auditcheck': R.auditCheck, '#/users': R.users, '#/whatsapp': R.whatsapp,
      '#/reports': R.reports, '#/dayreport': R.dayReport, '#/stock': R.stock, '#/partners': R.partners, '#/roles': R.roles, '#/partnerCalc': R.partnerCalc, '#/ghoneimShare': R.ghoneimShare, '#/partnerAcc': R.partnerAcc, '#/ownerAcc': R.ownerAcc, '#/truecost': R.truecost, '#/insights': R.insights, '#/team': R.team, '#/companies': R.companies, '#/group': R.group, '#/otherstock': R.otherstock, '#/crossco': R.crossco,
      '#/plastics': R.plastics, '#/plastics/runs': R.plastics, '#/plastics/mould': R.plastics, '#/plastics/partners': R.plastics };
    return map[h] || R.dashboard;
  }
  function go(h) { if (location.hash === h) render(); else location.hash = h; }
  /* عرض المسار الفعلي للشاشة البديلة في العنوان */
  function routeTitle(h) { return h; }

  var NAV = [
    { g: 'الرئيسية', items: [{ h: '#/', t: 'لوحة التحكم' }, { h: '#/team', t: 'التيم' }, { h: '#/alerts', t: 'التنبيهات' }, { h: '#/modules', t: 'الموديولات' }, { h: '#/insights', t: 'غنيم AI' }, { h: '#/reports', t: 'التقارير' }, { h: '#/dayreport', t: 'تقرير آخر اليوم' }] },
    { g: 'البلاستيك', items: [{ h: '#/plastics', t: 'لوحة البلاستيك' }, { h: '#/plastics/runs', t: 'التشغيلات' }, { h: '#/plastics/mould', t: 'الأسطمبة' }, { h: '#/plastics/partners', t: 'الشركاء والتوزيع' }] },
    { g: 'المبيعات', items: [{ h: '#/sales', t: 'أوامر البيع' }, { h: '#/quotations', t: 'عروض الأسعار' }, { h: '#/deliveries', t: 'التسليمات' }, { h: '#/invoices', t: 'الفواتير' }, { h: '#/returns', t: 'المرتجعات' }] },
    { g: 'المشتريات', items: [{ h: '#/purchases', t: 'أوامر الشراء' }, { h: '#/grn', t: 'إذن استلام البضاعة' }] },
    { g: 'المخزون', items: [{ h: '#/items', t: 'المنتجات' }, { h: '#/consumables', t: 'المستهلكات' }, { h: '#/warehouses', t: 'المخازن' }, { h: '#/otherstock', t: 'مخزون عند الغير' }, { h: '#/crossco', t: 'نقل بين الشركات' }, { h: '#/transfer', t: 'تحويل بين المخازن' }, { h: '#/stocktake', t: 'الجرد المستقل' }, { h: '#/damage', t: 'التالف والمرفوض' }, { h: '#/movements', t: 'الأرصدة والحركات' }, { h: '#/truecost', t: 'التكلفة الحقيقية' }] },
    { g: 'الإنتاج', items: [{ h: '#/prodorders', t: 'أوامر الإنتاج' }, { h: '#/production', t: 'أوامر التشغيل والتشطيب' }, { h: '#/stages', t: 'المراحل وخطوط الإنتاج' }, { h: '#/labor', t: 'العمالة والأجور' }, { h: '#/prodreports', t: 'تقارير الإنتاج' }] },
    { g: 'الأطراف', items: [{ h: '#/customers', t: 'العملاء' }, { h: '#/suppliers', t: 'الموردون والمسبكات' }] },
    { g: 'المالية', items: [{ h: '#/accounts', t: 'الحسابات والأرصدة' }, { h: '#/collect', t: 'تحصيل من عميل' }, { h: '#/pay', t: 'دفعة لمورد' }, { h: '#/acctransfer', t: 'تحويل بين الحسابات' }, { h: '#/expenses', t: 'المصروفات العامة' }, { h: '#/assets', t: 'مصروفات التشغيل والأصول' }, { h: '#/moves', t: 'الحركات المالية' }, { h: '#/reconcile', t: 'مراجعة الأرصدة' }, { h: '#/partnerCalc', t: 'حاسبة الشريك السريع' }, { h: '#/ghoneimShare', t: 'حصة غنيم ميتل من الشريك' }, { h: '#/partnerAcc', t: 'حساب الشريك' }, { h: '#/ownerAcc', t: 'حسابي الشخصي' }] },
    { g: 'النظام', items: [{ h: '#/inbox', t: 'حركات جاية من واتساب' }, { h: '#/group', t: 'المجموعة' }, { h: '#/companies', t: 'الشركات' }, { h: '#/users', t: 'المستخدمون' }, { h: '#/roles', t: 'الصلاحيات والشاشات' }, { h: '#/whatsapp', t: 'تنبيهات واتساب' }, { h: '#/settings', t: 'الإعدادات والنسخ الاحتياطي' }, { h: '#/audit', t: 'سجل النشاط' }, { h: '#/auditcheck', t: 'فحص الحسابات' }, { h: '#/conflicts', t: 'التعارضات' }] }
  ];
  function drawNav() {
    var cur = location.hash || '#/';
    var sb = $('#navSide');
    sb.innerHTML = NAV.map(function (grp) {
      var items = grp.items.filter(function (i) { if ((i.h === '#/companies' || i.h === '#/group') && myCompanies().length < 2 && !isOwner()) return false; if (metalPartnerBlocked(i.h)) return false; return allowed(i.h); });
      if (!items.length) return '';
      return '<div class="ng"><span>' + grp.g + '</span>' + items.map(function (i) {
        return '<a href="' + i.h + '" class="' + (cur === i.h ? 'on' : '') + '">' + i.t + '</a>';
      }).join('') + '</div>';
    }).join('');
    var bb = $('#navBottom');
    /* التيم ليه مدخل ثابت في الشريط السفلي: إيد واحدة، ومن غير ما يدوّر عليه */
    bb.innerHTML = [['#/', 'الرئيسية'], ['#/sales', 'بيع'], ['#/purchases', 'شراء'], ['#/items', 'مخزون'], ['#/team', 'التيم'], ['#/settings', 'إعدادات']].filter(function (i) { return allowed(i[0]); }).map(function (i) {
      return '<a href="' + i[0] + '" class="' + (cur === i[0] ? 'on' : '') + '">' + i[1] + '</a>';
    }).join('');
  }
  function handleNew() {
    /* «+ جديد» مش بيتسيب يبان لدور ممنوع ويعمل حاجة ولا حاجة */
    var newKind = location.hash === '#/sales/new' ? 'sale' : (location.hash === '#/purchases/new' ? 'purchase' : '');
    if (!newKind) return false;
    location.hash = newKind === 'sale' ? '#/sales' : '#/purchases';
    if (!permCan('add', newKind)) { toast(permWhy('add', newKind), true); return true; }
    docBuilder(newKind, newKind === 'sale' ? 'customer' : 'supplier');
    return true;
  }
  /* أي رقم سالب في أي خلية: يتعرض LTR بالعلامة في أولها (-18,750) مش (18,750-) */
  function markNegatives(root) {
    var r = root || document;
    if (!r.querySelectorAll) return;
    r.querySelectorAll('td,b,span,strong').forEach(function (el) {
      if (el.children.length) return;
      var t = (el.textContent || '').trim();
      if (!t || t.charAt(0) !== '-') return;
      if (!/^-\s*[\d.,]+/.test(t)) return;
      el.classList.add('neg');
    });
  }
  /* rel11: حركة خفيفة — أرقام كروت الشاشة بتعد لحد قيمتها، وبنحترم إعداد تقليل الحركة */
  function motionOff() {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
  }
  function fmtCount(v, dec) {
    var s = Math.abs(v).toFixed(dec), parts = s.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (v < 0 ? '-' : '') + parts.join('.');
  }
  function countUp(el) {
    var raw = (el.textContent || '').trim();
    var m = raw.match(/^(-?)([\d,]+(?:\.\d+)?)([\s\S]*)$/);
    if (!m) return;
    var num = parseFloat(m[2].replace(/,/g, ''));
    if (!isFinite(num) || Math.abs(num) < 1 || raw.length > 20) return;
    var dec = (m[2].split('.')[1] || '').length;
    if (dec > 2) return;
    var t0 = null, dur = 420;
    function step(t) {
      if (t0 === null) t0 = t;
      var p = (t - t0) / dur; if (p > 1) p = 1;
      var e = 1 - Math.pow(1 - p, 3);
      el.textContent = m[1] + fmtCount(num * e, dec) + m[3];
      if (p < 1) requestAnimationFrame(step); else el.textContent = raw;
    }
    requestAnimationFrame(step);
  }
  function motionPolish(root) {
    if (!root || motionOff()) return;
    /* أرقام الفلوس مابتتعدّش من صفر: أي لحظة بيبان فيها رقم ناقص على شاشة فلوس = رقم غلط،
       وأي حد بيبص أو بيصوّر في اللحظة دي بيشوفه. الرقم النهائي بيظهر على طول. */
    void countUp;
  }
  /* rel11: «الخطوة اللي بعدها» و«ناقص كذا» — من بيانات الكتاب الحقيقية بس، وبيحترم الصلاحيات */
  function gdPartners(kind) { return (db.partners || []).filter(function (p) { return p.kind === kind; }); }
  function gdNoSrc() {
    return (db.docs || []).filter(function (d) {
      if (['receipt', 'payment', 'income', 'acctransfer'].indexOf(d.kind) < 0) return false;
      if (d.reversed) return false;
      try { return moveSource(d).ok !== true; } catch (e) { return false; }
    }).length;
  }
  function gdNoPrice() {
    return (db.items || []).filter(function (i) { return !GM.isSet(i) && !(Number(i.price) > 0); }).length;
  }
  var GUIDE = {
    '#/': function () {
      if (!(db.items || []).length) return { t: 'ابدأ بتسجيل الأصناف اللي بتشتغل فيها', go: '#/items', btn: 'الأصناف' };
      if (!(db.accounts || []).length) return { t: 'ضيف الخزنة أو الحساب البنكي الأول', go: '#/accounts', btn: 'الحسابات' };
      if (!gdPartners('customer').length) return { t: 'ضيف أول عميل عشان تقدر تبيع وتحصّل', go: '#/customers', btn: 'العملاء' };
      if (allowed('#/alerts')) return { t: 'راجع التنبيهات قبل ما تبدأ يومك', go: '#/alerts', btn: 'التنبيهات' };
      return { t: 'مفيش خطوة مطلوبة منك دلوقتي — افتح الشاشة اللي محتاجها من القايمة' };
    },
    '#/items': function () {
      if (!(db.items || []).length) return { t: 'ضيف أول صنف بالتكلفة وسعر البيع', go: '#/items', btn: 'ضيف صنف' };
      if (gdNoPrice()) return { t: 'فيه ' + gdNoPrice() + ' صنف من غير سعر بيع — كمّل أسعارهم' };
      return { t: 'راجع أرصدة المخزون والحركات', go: '#/movements', btn: 'الحركات' };
    },
    '#/customers': function () {
      if (!gdPartners('customer').length) return { t: 'ضيف أول عميل بالاسم والتليفون' };
      return { t: 'اعمل أمر بيع أو تحصيل من عميل', go: '#/collect', btn: 'تحصيل' };
    },
    '#/suppliers': function () {
      if (!gdPartners('supplier').length) return { t: 'ضيف أول مورد أو مسبك' };
      return { t: 'سجّل فاتورة شراء أو دفعة لمورد', go: '#/pay', btn: 'دفعة' };
    },
    '#/collect': function () {
      if (!gdPartners('customer').length) return { t: 'محتاج عميل الأول — ضيفه من شاشة العملاء', go: '#/customers', btn: 'العملاء' };
      if (!(db.accounts || []).length) return { t: 'محتاج خزنة أو حساب تستلم فيه', go: '#/accounts', btn: 'الحسابات' };
      return { t: 'اختار العميل والمبلغ وحدد المستند اللي بتحصل عليه' };
    },
    '#/pay': function () {
      if (!gdPartners('supplier').length) return { t: 'محتاج مورد الأول — ضيفه من شاشة الموردين', go: '#/suppliers', btn: 'الموردين' };
      return { t: 'اختار المورد والمبلغ واكتب مصدر الدفعة' };
    },
    '#/moves': function () {
      var ns = gdNoSrc();
      if (ns) return { t: 'فيه ' + ns + ' حركة من غير مصدر — دوس عليها وشوف جت منين', btn: '' };
      return { t: 'دوس على أي حركة تشوف مصدرها وتفتح المستند' };
    },
    '#/accounts': function () {
      if (!(db.accounts || []).length) return { t: 'ضيف الخزنة والبنوك اللي بتتعامل بيها' };
      return { t: 'طابق أرصدة الخزنة مع الواقع', go: '#/reconcile', btn: 'مراجعة الأرصدة' };
    },
    '#/expenses': function () { return { t: 'سجّل مصروف بقسمه وبيانه عشان يبقى ليه مصدر' }; },
    '#/sales': function () {
      if (!gdPartners('customer').length) return { t: 'ضيف عميل الأول عشان تعمل أمر بيع', go: '#/customers', btn: 'العملاء' };
      if (!(db.items || []).length) return { t: 'ضيف أصناف الأول عشان تعمل أمر بيع', go: '#/items', btn: 'الأصناف' };
      return { t: 'اعمل أمر بيع جديد', go: '#/sales/new', btn: '+ جديد' };
    },
    '#/purchases': function () {
      if (!gdPartners('supplier').length) return { t: 'ضيف مورد الأول عشان تعمل أمر شراء', go: '#/suppliers', btn: 'الموردين' };
      return { t: 'اعمل أمر شراء جديد', go: '#/purchases/new', btn: '+ جديد' };
    },
    '#/partnerCalc': function () { return { t: 'اكتب رأس مال الشريك وسعر القطعة عليّا وسعر البيع — والباقي بيتحسب لوحده' }; },
    '#/ghoneimShare': function () { return { t: 'سجّل حصة الشركة كمستند توريد عشان يبقى ليها مصدر' }; },
    '#/settings': function () { return { t: 'اعمل نسخة احتياطية قبل أي تغيير كبير' }; },
    '#/users': function () { return { t: 'ضيف مستخدم للكاشير وحدد صلاحياته من شاشة الصلاحيات', go: '#/roles', btn: 'الصلاحيات' }; },
    '#/alerts': function () { return { t: 'راجع كل تنبيه وقرر تعمل فيه إيه', go: '#/', btn: 'الرئيسية' }; },
    '#/reconcile': function () { return { t: 'طابق كل حساب بالرصيد اللي في إيدك فعلاً' }; }
  };
  function gdMissing() {
    /* كل نقص ومعاه الشاشة اللي بتحلّه — الشريط ده بيتحوّل لأزرار بتودّي على الحل
       بدل ما يقول «ناقص كذا» ويسيب المستخدم تايه */
    var out = [];
    if (!(db.items || []).length) out.push({ t: 'مفيش أصناف', go: '#/items' });
    if (!(db.accounts || []).length) out.push({ t: 'مفيش خزنة أو حساب', go: '#/accounts' });
    if (!(db.whs || []).length) out.push({ t: 'مفيش مخزن', go: '#/warehouses' });
    if (!gdPartners('customer').length) out.push({ t: 'مفيش عملاء', go: '#/customers' });
    if (!gdPartners('supplier').length) out.push({ t: 'مفيش موردين', go: '#/suppliers' });
    var ns = gdNoSrc(); if (ns) out.push({ t: ns + ' حركة من غير مصدر', go: '#/reconcile' });
    if (!hidePrices()) { var np = gdNoPrice(); if (np) out.push({ t: np + ' صنف من غير سعر بيع', go: '#/items' }); }
    return out.slice(0, 3);
  }
  function guideCard(h) {
    /* شاشات البلاستيك عندها شريط «الناقص» بتاعها جوه الشاشة نفسها، وشريط البرنامج العام
       بيقول «مفيش موردين» وهو مش ناقص للبلاستيك — فمابنعرضوش هنا. */
    if (String(h || '').indexOf('#/plastics') === 0) return '';
    var next = null, f = GUIDE[h] || GUIDE[canonRoute(h)];
    if (f) { try { next = f(); } catch (e) { next = null; } }
    /* الزرار مش بيتعرض غير لو الشاشة مفتوحة للدور ده — النص بيفضل، الزرار بيتشال */
    if (next && next.go && !allowed(next.go)) next = { t: next.t };
    var miss = gdMissing();
    if (!next && !miss.length) return '';
    var html = '<div class="guide">';
    if (next) {
      html += '<div class="gd-next"><span class="gd-lb">الخطوة اللي بعدها</span><span class="gd-t">' + esc(next.t) + '</span>' +
        (next.go ? '<button class="btn sm primary" data-go="' + next.go + '">' + esc(next.btn || 'روح') + '</button>' : '') + '</div>';
    }
    if (miss.length) {
      /* الزرار بيتبني كـbutton بـdata-go، وبيتشال لو الدور مش مسموح له بالشاشة دي —
         النص بيفضل عشان يعرف الناقص، بس مفيش زرار بيودّي على حاجة ممنوعة */
      html += '<div class="gd-miss"><span class="gd-lb">ناقص كذا</span>' + miss.map(function (m) {
        if (m.go && allowed(m.go)) return '<button type="button" class="pill warn gd-go" data-go="' + m.go + '">' + esc(m.t) + ' <b class="gd-arr">›</b></button>';
        return '<span class="pill warn">' + esc(m.t) + '</span>';
      }).join('') + '</div>';
    }
    return html + '</div>';
  }
  /* rel12: حركة التنقل بين الشاشات — View Transitions لو المتصفح بيدعمها،
     وإلا نفس الحركة الخفيفة القديمة. مفيش أي لمسة على المنطق أو الأرقام. */
  var LAST_ROUTE = null, VT_RUNNING = false;
  function prefersReduced() { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }
  function vtOK() { return !prefersReduced() && typeof document.startViewTransition === 'function'; }
  try { if (vtOK()) document.documentElement.classList.add('gm-vt'); } catch (e) { }
  function render() {
    drawNav();
    if (handleNew()) return;
    var hh = location.hash || '#/';
    var changed = LAST_ROUTE !== null && LAST_ROUTE !== hh;
    LAST_ROUTE = hh;
    if (changed) closeModal(true);
    var paint = function () { paintView(hh, changed); };
    if (changed && vtOK() && !VT_RUNNING) {
      try {
        VT_RUNNING = true;
        var tr = document.startViewTransition(paint);
        var done = function () { VT_RUNNING = false; };
        if (tr && tr.finished && tr.finished.then) tr.finished.then(done, done); else done();
        return;
      } catch (e) { VT_RUNNING = false; }
    }
    paint();
    if (changed && !vtOK()) { var vv = $('#view'); vv.classList.remove('gm-enter'); void vv.offsetWidth; vv.classList.add('gm-enter'); }
  }
  function paintView(hh, changed) {
    if (changed) { try { window.scrollTo(0, 0); } catch (e) { } }
    var v = route();
    if (!allowed(hh)) {
      $('#view').innerHTML = '<div class="card" style="max-width:520px;margin:26px auto;padding:20px;text-align:center">' +
        '<h3 style="margin:0 0 8px">الشاشة دي مش ضمن صلاحيتك</h3>' +
        '<p class="muted">اطلب من المالك يفتحهالك من شاشة الصلاحيات، أو ارجع للرئيسية.</p>' +
        '<div style="margin-top:14px"><button class="btn primary" data-go="#/">الرئيسية</button></div></div>';
      $('#topTitle').textContent = 'مش مسموح';
      return;
    }
    $('#view').innerHTML = v();
    /* السحابة الواقفة: شريط أحمر فوق أي شاشة — قبل أي حاجة تانية */
    var cdb = cloudDownBar();
    if (cdb) $('#view').insertAdjacentHTML('afterbegin', cdb);
    var gc = guideCard(canonRoute(hh));
    if (gc) {
      var ph = $('#view').querySelector('.page-head');
      if (ph) ph.insertAdjacentHTML('afterend', gc); else $('#view').insertAdjacentHTML('afterbegin', gc);
    }
    permBanner();
    wrapTables($('#view'));
    trimActions(lvl(hh));
    markNegatives($('#view'));
    motionPolish($('#view'));
    /* التيم: المؤشر الصغير في كل شاشة، والحركة بتشتغل بس وهو مفتوح */
    try { TEAM.pill(); if (canonRoute(hh) === '#/team') TEAM.mount(); else TEAM.stop(); } catch (eTm) { }
    var h = location.hash;
    var titles = { '#/dayreport': 'تقرير آخر اليوم', '#/items': 'المنتجات', '#/consumables': 'المستهلكات', '#/customers': 'العملاء', '#/suppliers': 'الموردون والمسبكات',
      '#/grn': 'إذن استلام البضاعة', '#/deliveries': 'التسليمات', '#/movements': 'الأرصدة والحركات', '#/warehouses': 'المخازن',
      '#/transfer': 'تحويل بين المخازن', '#/stocktake': 'الجرد المستقل', '#/damage': 'التالف والمرفوض',
      '#/prodorders': 'أوامر الإنتاج', '#/stages': 'المراحل وخطوط الإنتاج', '#/labor': 'العمالة والأجور',
      '#/prodreports': 'تقارير الإنتاج', '#/assets': 'مصروفات التشغيل والأصول', '#/accounts': 'الحسابات والأرصدة',
      '#/collect': 'تحصيل من عميل', '#/pay': 'دفعة لمورد', '#/acctransfer': 'تحويل بين الحسابات',
      '#/expenses': 'المصروفات العامة', '#/moves': 'الحركات المالية', '#/whatsapp': 'تنبيهات واتساب',
      '#/alerts': 'التنبيهات', '#/modules': 'الموديولات', '#/': 'لوحة التحكم', '#/items': 'الأصناف', '#/partners': 'العملاء والموردين', '#/purchases': 'أوامر الشراء', '#/sales': 'أوامر البيع', '#/invoices': 'الفواتير', '#/finance': 'الخزنة والبنوك', '#/docs': 'المستندات', '#/inbox': 'حركات جاية من واتساب', '#/settings': 'الإعدادات', '#/audit': 'السجل', '#/auditcheck': 'فحص الحسابات', '#/production': 'أوامر التشغيل', '#/reports': 'التقارير', '#/stock': 'عمليات المخزون', '#/truecost': 'التكلفة الحقيقية', '#/insights': 'غنيم AI', '#/team': 'التيم', '#/quotations': 'عروض الأسعار', '#/returns': 'المرتجعات', '#/users': 'المستخدمون', '#/companies': 'الشركات', '#/group': 'المجموعة', '#/otherstock': 'مخزون عند الغير', '#/crossco': 'نقل بين الشركات', '#/plastics': 'البلاستيك', '#/plastics/runs': 'تشغيلات البلاستيك', '#/plastics/mould': 'أسطمبة البلاستيك', '#/plastics/partners': 'شركاء البلاستيك', '#/roles': 'الصلاحيات', '#/reconcile': 'مطابقة الحسابات', '#/conflicts': 'التعارضات', '#/partnerCalc': 'حساب الشريك',
      '#/ghoneimShare': 'قسمة غنيم', '#/partnerAcc': 'حساب الشراكة', '#/settings': 'الإعدادات' };
    /* الهيدر بياخد عنوان الصفحة نفسه — أي مسار جديد يبان باسمه، مش «لوحة التحكم» */
    var h1el = $('#view').querySelector('h1');
    $('#topTitle').textContent = (h1el && h1el.textContent.trim()) || titles[h] || titles[canonRoute(h)] || screenLabel(canonRoute(h)) || 'لوحة التحكم';
    var chipEl = $('#coChip');
    if (chipEl) chipEl.textContent = arCo(coName(coActive()) || (db.meta && db.meta.company) || 'الشركة');
  }

  /* ---------- events ---------- */
  /* التيم: دوس على أي موظف تفتح لوحته، وزرار الاجتماع بيجمع اتنين من اللي شغالين */
  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('.tm-char') : null;
    if (el && el.dataset.emp) { e.preventDefault(); try { TEAM.panel(el.dataset.emp); } catch (e1) { } return; }
    var tz = e.target && e.target.closest ? e.target.closest('[data-tm-zone]') : null;
    if (tz) {
      try { TEAM.setZone(tz.getAttribute('data-tm-zone')); } catch (e3) { }
      Array.prototype.forEach.call(document.querySelectorAll('.tm-tab'), function (b) { b.classList.toggle('on', b === tz); });
      return;
    }
    var ck = e.target && e.target.closest ? e.target.closest('[data-conf-keep],[data-conf-server]') : null;
    if (ck) {
      if (ck.dataset.confKeep != null && ck.dataset.confKeep !== '') confResolve(Number(ck.dataset.confKeep), 'local');
      else confResolve(Number(ck.dataset.confServer), 'server');
      return;
    }
    var mt = e.target && e.target.closest ? e.target.closest('[data-team-meet]') : null;
    if (mt) {
      var n = 0; try { n = TEAM.callMeeting(); } catch (e2) { n = 0; }
      /* الاجتماع بقى محادثة بين المدراء نفسهم — كل واحد بأرقام شغله، وآخر سطر قرار.
         الاستدعاء في المشهد زي ما هو، وبعده الشاشة اللي فيها الكلام. */
      toast(n ? ('بنستدعي ' + n + ' للاجتماع') : 'الاجتماع فتح — مفيش حد على مكتبه دلوقتي، فنزّلنا أول تلاتة');
      try { if (TEAM.meetingOpen) TEAM.meetingOpen(); } catch (e4) { }
      return;
    }
  });
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-go],[data-act],[data-recv],[data-dlv],[data-inv],[data-rev],[data-view],[data-collect],[data-edit-item],[data-edit-partner],[data-st-count],[data-st-rev],[data-finish],[data-print],[data-conv],[data-edit-doc],[data-del-doc],[data-start-pr],[data-del-stage],[data-del-asset],[data-wh-del],[data-partner-del],[data-opening],[data-ledger],[data-save-role],[data-del-role],[data-co-open],[data-co-rename],[data-lvlall],[data-edit-user],[data-del-user],[data-user-perm],[data-roleopen],[data-prmat],[data-qedit],[data-qsend],[data-qaccept],[data-qreject],[data-qcancel],[data-qconv],[data-qdel],[data-trace],[data-stuck-retry],[data-stuck-retry-all]');
    if (!t) return;
    if (t.dataset.go) { go(t.dataset.go); return; }
    if (t.dataset.view) { viewDoc(t.dataset.view); return; }
    /* «منين؟»: قراءة بس — شغالة لأي حد شايف الشاشة */
    if (t.dataset.trace) { traceOpen(t.dataset.trace, t.getAttribute('data-trace-id') || ''); return; }
    /* «حاول تاني»: الصف المرفوض بيرجع للطابور، وبنطلب رفع فورًا */
    if (t.dataset.stuckRetryAll || t.dataset.stuckRetry) {
      var SXr = syncCtl(), nR = 0;
      try {
        if (t.dataset.stuckRetryAll) nR = SXr ? SXr.stuckRetry() : 0;
        else {
          var vS = t.getAttribute('data-stuck-retry') || '', iP = vS.indexOf('|');
          nR = (SXr && iP > 0) ? SXr.stuckRetry(vS.slice(0, iP), vS.slice(iP + 1)) : 0;
        }
      } catch (eR) { nR = 0; }
      if (!nR) { toast('مفيش حاجة اتعادت', true); return; }
      toast('رجعت ' + GM.fmt(nR) + ' تعديل للطابور — بحاول أرفعهم دلوقتي');
      syncPushSoon(); render(); return;
    }
    if (!permLoaded()) { toast(permDeadMsg(), true); return; }
    /* أفعال شاشة البلاستيك بتبدأ بـpl وبتتنفذ جوه الشاشة نفسها */
    if (t.dataset.act && String(t.dataset.act).indexOf('pl') === 0 && typeof PLASTICS !== 'undefined' && PLASTICS && PLASTICS.act) { if (PLASTICS.act(t)) return; }
    if (t.dataset.rev || t.dataset.delDoc) {
      var pd = db.docs.find(function (x) { return x.id === (t.dataset.rev || t.dataset.delDoc); });
      if (pd && pd.kind === 'quotation') { toast('عرض السعر بيتلغي أو يتحول — مفيش عكس على عرض', true); return; }
      if (pd) {
        var want = t.dataset.rev ? 'approve' : 'delete';   /* العكس = اعتماد، المسح = مسح */
        if (!permCan(want, pd.kind)) { toast(permWhy(want, pd.kind), true); return; }
      }
    }
    /* الترحيل (استلام/تسليم/فاتورة) بيتحكم فيه PERM جوه الدالة، مش مستوى الشاشة —
       المحاسب مستواه ٢ وبيترحّل زي المالك. اللي هنا للحذف والإدارة بس. */
    if (!canFull() && (t.dataset.delUser || t.dataset.delRole || t.dataset.delStage || t.dataset.delAsset || t.dataset.opening || t.dataset.startPr)) { toast('دورك مابيسمحش بالحذف', true); return; }
    /* «نزّل آخر نسخة»: بيشيل الـservice worker والكاش ويعيد التحميل — الداتا مابتتلمسش */
    if (t.dataset.act === 'appUpdate') {
      var jobs = ('serviceWorker' in navigator) ? navigator.serviceWorker.getRegistrations().then(function (rs) {
        return Promise.all(rs.map(function (r) { return r.unregister(); }));
      }) : Promise.resolve();
      var cj = (window.caches && caches.keys) ? caches.keys().then(function (ks) {
        return Promise.all(ks.map(function (k) { return caches.delete(k); }));
      }) : Promise.resolve();
      toast('بننزّل آخر نسخة…');
      Promise.all([jobs, cj]).then(function () { location.reload(); }).catch(function () { location.reload(); });
      return;
    }
    if (readOnly() && (t.dataset.saveRole || t.dataset.delRole || t.dataset.opening || t.dataset.act || t.dataset.recv || t.dataset.dlv || t.dataset.inv || t.dataset.rev || t.dataset.finish || t.dataset.collect || t.dataset.editItem || t.dataset.conv || t.dataset.delUser || t.dataset.editDoc || t.dataset.delDoc || t.dataset.startPr || t.dataset.delStage || t.dataset.delAsset)) { toast('صلاحية قراءة فقط', true); return; }
    if (t.dataset.editDoc) { editDoc(t.dataset.editDoc); return; }
    if (t.dataset.act === 'auditnow') { auditRunNow('يدوي'); toast('الفحص خلص'); render(); return; }
    if (t.dataset.prmat) {
      var prm = db.docs.find(function (x) { return x.id === t.dataset.prmat; });
      if (!prm) return;
      if (prm.status === 'done') {
        return toast('الخامات المسجلة على الأمر: ' + ((prm.mats || []).length ? prm.mats.map(function (m) { return GM.fmt(m.qty) + ' ' + item(m.itemId).name; }).join(' · ') : 'مفيش'), true);
      }
      /* أمر مفتوح: بنحدد خاماته من المخزن بدل ما نكتب رقم مواد بالإيد */
      prMatsForm(prm);
      return;
    }
    if (t.dataset.startPr) {
      var po = db.docs.find(function (x) { return x.id === t.dataset.startPr; });
      if (!po) return;
      var stages = (db.stages || []).length
        ? db.stages.map(function (st) { return { name: st.name, worker: '', pieces: 0, rate: st.rate || 0 }; })
        : [{ name: 'تشطيب', worker: '', pieces: 0, rate: 15 }];
      /* بدء التشغيل بيفتح شاشة أمر التشغيل بنفس الصنف والكمية — عشان الخامات تتحدد
         وتتصرف من المخزن. من غير كده الأمر كان بيقفل من غير أي خامة. */
      prForm({ itemId: po.itemId, qty: po.qty, stages: stages, onSaved: function (pr) {
        po.convertedTo = pr.no; po.status = 'closed';
        GM.log(db, 'بدء تشغيل من أمر إنتاج', po.no + ' → ' + pr.no);
      } });
      return;
    }
    if (t.dataset.whDel) {
      if (!isOwner()) { toast('حذف المخزن للمالك بس', true); return; }
      var wDel = (db.whs || []).filter(function (x) { return x.id === t.dataset.whDel; })[0];
      if (!wDel) return;
      if ((db.whs || []).length <= 1) { toast('لازم يفضل مخزن واحد على الأقل', true); return; }
      var wUsed = (db.moves || []).some(function (m) { return (m.whId || '') === wDel.id; }) ||
        (db.docs || []).some(function (d) { return d.whId === wDel.id || d.fromWh === wDel.id || d.toWh === wDel.id; });
      if (wUsed) { toast('المخزن ده عليه حركة أو رصيد — مينفعش يتمسح', true); return; }
      confirmBox('حذف مخزن', 'هيتشال «' + wDel.name + '» من القايمة. مفيش عليه أي حركة ولا رصيد.', 'احذف', function () {
        db.whs = (db.whs || []).filter(function (x) { return x.id !== wDel.id; });
        GM.log(db, 'حذف مخزن', wDel.name); save(); render(); toast('اتحذف');
      }, true); return;
    }
    if (t.dataset.partnerDel) {
      if (!isOwner()) { toast('حذف الطرف للمالك بس', true); return; }
      var pDel = (db.partners || []).filter(function (x) { return x.id === t.dataset.partnerDel; })[0];
      if (!pDel) return;
      var pUsed = (db.docs || []).some(function (d) { return d.partnerId === pDel.id; });
      if (pUsed) { toast('عليه مستندات — مينفعش يتمسح', true); return; }
      confirmBox('حذف طرف', 'هيتشال «' + pDel.name + '» من القايمة.', 'احذف', function () {
        db.partners = (db.partners || []).filter(function (x) { return x.id !== pDel.id; });
        GM.log(db, 'حذف طرف', pDel.name); save(); render(); toast('اتحذف');
      }, true); return;
    }
    if (t.dataset.delStage) {
      if (!isOwner()) { toast('حذف المرحلة للمالك بس', true); return; }
      var sid = t.dataset.delStage;
      confirmBox('حذف مرحلة', 'المرحلة هتتشال من القائمة (أوامر التشغيل القديمة مش هتتأثر).', 'حذف', function () {
        db.stages = (db.stages || []).filter(function (x) { return x.id !== sid; }); GM.log(db, 'حذف مرحلة', sid); save(); render();
      }, true); return;
    }
    if (t.dataset.delAsset) {
      if (!isOwner()) { toast('حذف الأصل للمالك بس', true); return; }
      var aid = t.dataset.delAsset;
      confirmBox('حذف أصل', 'الأصل هيتشال من القائمة.', 'حذف', function () {
        db.assets = (db.assets || []).filter(function (x) { return x.id !== aid; }); GM.log(db, 'حذف أصل', aid); save(); render();
      }, true); return;
    }
    if (t.dataset.delDoc) { deleteDoc(t.dataset.delDoc); return; }
    if (t.dataset.recv) { receiveDoc(t.dataset.recv); return; }
    if (t.dataset.dlv) { deliverDoc(t.dataset.dlv); return; }
    if (t.dataset.inv) { invoiceDoc(t.dataset.inv); return; }
    if (t.dataset.rev) { reverseAsk(t.dataset.rev); return; }
    if (t.dataset.saveRole) {
      var rk = t.dataset.saveRole, cfg2 = ensureRoles(db), c2 = cfg2[rk] || {};
      var nm = ($('#rn_' + rk) ? $('#rn_' + rk).value : c2.name || rk).trim() || c2.name || rk;
      var lvls = {};
      document.querySelectorAll('[data-lvl^="' + rk + '|"]').forEach(function (sel) { lvls[sel.getAttribute('data-lvl').split('|')[1]] = Number(sel.value) || 0; });
      var screens = ALL_ROUTES.filter(function (h) { return Number(lvls[h] || 0) > 0; });
      c2.name = nm;
      c2.noPrices = !!($('#rnp_' + rk) && $('#rnp_' + rk).checked);
      c2.levels = lvls;
      c2.readOnly = !screens.some(function (h) { return Number(lvls[h]) >= 2; });
      c2.screens = (screens.length === ALL_ROUTES.length) ? '*' : screens;
      cfg2[rk] = c2; db.roles = db.roles || {}; db.roles[rk] = nm;
      GM.log(db, 'تعديل صلاحية', nm + ' — ' + (c2.screens === '*' ? 'كل الشاشات' : screens.length + ' شاشة'));
      save(); render(); toast('تم حفظ صلاحية ' + nm); return;
    }
    if (t.dataset.delRole) {
      var dk = t.dataset.delRole;
      var inUse = usersEnsure().some(function (u) { return u.co[coActive()] === dk; });
      if (inUse) { toast('الدور ده مستخدم في الشركة دي — غيّر مستخدمينه الأول', true); return; }
      confirmBox('حذف صلاحية', 'الصلاحية هتتشال من القائمة. المستخدمين مش هيتأثروا لأن مفيش حد عليها.', 'حذف', function () {
        delete ensureRoles(db)[dk]; GM.log(db, 'حذف صلاحية', dk); save(); render(); toast('اتشالت');
      }); return;
    }
    if (t.dataset.opening) { openingForm(t.dataset.opening); return; }
    if (t.dataset.ledger) { ledgerModal(t.dataset.ledger); return; }
    if (t.dataset.editItem) { editItem(t.dataset.editItem); return; }
    if (t.dataset.userPerm) { permUserForm(t.dataset.userPerm); return; }
    if (t.dataset.roleopen) {
      var rc = document.querySelector('[data-rolecard="' + t.dataset.roleopen + '"]');
      if (rc) { rc.innerHTML = '<div class="card-h"><h3>' + esc((ensureRoles(db)[t.dataset.roleopen] || {}).name || '') + '</h3></div>' + R.roles.__body(t.dataset.roleopen); }
      return;
    }
    if (t.dataset.conv || t.dataset.qconv) { quoteConvert(t.dataset.conv || t.dataset.qconv); return; }
    if (t.dataset.qedit) { quoteForm(t.dataset.qedit); return; }
    if (t.dataset.qsend) { qSend(t.dataset.qsend); return; }
    if (t.dataset.qaccept) { qAccept(t.dataset.qaccept); return; }
    if (t.dataset.qreject) { qReject(t.dataset.qreject); return; }
    if (t.dataset.qcancel) { qCancel(t.dataset.qcancel); return; }
    if (t.dataset.print) { var pd = db.docs.find(function (x) { return x.id === t.dataset.print; }); printDoc(pd); return; }
    if (t.dataset.finish) {
      var pr = db.docs.find(function (x) { return x.id === t.dataset.finish; });
      var matsTxt = (pr.mats || []).length
        ? ' هيتصرف من المخزن: ' + pr.mats.map(function (m) { return GM.fmt(m.qty) + ' ' + item(m.itemId).name; }).join(' · ') + '.'
        : '';
      var noMats = !((pr.mats || []).some(function (m) { return m && m.itemId && Number(m.qty) > 0; }));
      var noLabour = !((Number(GM.labourTotal(pr)) || 0) > 0);
      var zeroWarn = (noMats && noLabour)
        ? '<div style="background:#fff4e5;border:1px solid #f0b429;border-radius:8px;padding:8px 10px;margin:8px 0;line-height:1.9"><b>⚠ تحذير:</b> الأمر ده مفيهوش خامات ولا أجور. يعني ' +
          item(pr.itemId).name + ' هيدخل المخزن <b>بتكلفة صفر</b>، وأي بيع ليه هيطلع <b>ربح ١٠٠٪</b> ومش هتبان تكلفته الحقيقية.</div>'
        : '';
      confirmBox('إنهاء ' + pr.no, zeroWarn + '<div>هيتضاف ' + GM.fmt(pr.qty) + ' ' + esc(item(pr.itemId).name) + ' للمخزن.' + matsTxt + ' أجور العمالة ' + GM.money(GM.labourTotal(pr)) + '.</div>', (noMats && noLabour) ? 'متأكد — اقفله بتكلفة صفر' : 'إنهاء', function () {
        var r = act(function () { return GM.finishPR(db, pr.id, { allowNoMats: true }); }); if (r) toast('اتقفل ودخل المخزن');
      }, false, true);
      return;
    }
    if (t.dataset.collect) {
      var d = db.docs.find(function (x) { return x.id === t.dataset.collect; });
      collectForm(d.partnerId, Math.max(0, GM.docTotal(d) - GM.collectedFor(db, d)), d.no);
      return;
    }
    var a = t.dataset.act;
    if (a === 'npRunAgain') {
      if (!isOwner()) { toast('الترحيل للمالك بس', true); return; }
      confirmBox('تشغيل الترحيل تاني', 'هيتنقل شغل الموظف القديم لدفتر الشركة من جديد، وهتتعمل نسخة أمان قبلها لو مفيش نسخة موجودة.', 'شغّل', function () {
        try { localStorage.removeItem('gm_np_hold:' + coActive()); } catch (eH3) { }
        location.reload();
      });
      return;
    }
    if (a === 'ackPriceEst') {
      var estN = (GM.estPrices ? GM.estPrices(db) : []).length;
      if (!isOwner()) { toast('تأكيد الأسعار للمالك بس', true); return; }
      confirmBox('تأكيد الأسعار المُقدّرة', 'هتتأكد إنك راجعت ' + GM.fmt(estN) + ' سعر/تكلفة كتبهم البرنامج. الأرقام نفسها مش هتتغير — البند الأحمر في الفحص هو اللي هيقفل.', 'أكّدت', function () {
        db.meta = db.meta || {};
        db.meta.priceAckCount = estN;
        db.meta.priceAckAt = new Date().toISOString();
        db.meta.priceAckBy = (SESSION && (SESSION.name || SESSION.user)) || '';
        try { GM.log(db, 'تأكيد الأسعار المُقدّرة', 'المالك أكّد ' + estN + ' سعر/تكلفة كتبهم البرنامج تلقائيًا'); } catch (eA) { }
        saveLocal(); render();
        toast('اتأكد ' + GM.fmt(estN) + ' سعر مُقدّر');
      });
      return;
    }
    if (a === 'newPR') prForm();
    if (a === 'newSet') { setForm(null); return; }
    if (a === 'newItem') { editItem(null, 'product'); return; }
    if (a === 'newItemC') { editItem(null, 'consumable'); return; }
    if (a === 'newUser') userForm();
    if (a === 'bulkAdd') { bulkAdd(); return; }
    if (a === 'seedStart') { seedStart(); return; }
    if (a === 'newRole') {
      var keys = Object.keys(ensureRoles(db)).map(function (k) { return { value: k, label: roleName(k) }; });
      formModal('صلاحية جديدة', [{ name: 'name', label: 'اسم الصلاحية' }, { name: 'base', label: 'تبدأ من', type: 'select', options: keys }], 'إضافة', function (d) {
        var nm2 = (d.name || '').trim(); if (!nm2) { toast('اكتب اسم', true); return; }
        var key = 'r' + Date.now().toString(36);
        var base = ensureRoles(db)[d.base] || { screens: '*', noPrices: false, readOnly: false };
        ensureRoles(db)[key] = { name: nm2, levels: JSON.parse(JSON.stringify(roleLevels(base))), screens: base.screens === '*' ? '*' : (base.screens || []).slice(), noPrices: !!base.noPrices, readOnly: !!base.readOnly };
        db.roles = db.roles || {}; db.roles[key] = nm2;
        GM.log(db, 'إضافة صلاحية', nm2); save(); render(); toast('اتضافت ' + nm2);
      });
      return;
    }
    if (a === 'newTransfer') transferForm();
    if (a === 'newStocktake') stocktakeForm();
    if (a === 'newDamage') damageForm();
    if (a === 'newQuote') quoteForm();
    if (a === 'newReturn') docBuilder('ret', 'customer', 'in');
    if ((a === 'csvStock' || a === 'csvInv') && hidePrices()) { toast('حساب الإدخال ممنوع يصدّر أسعار', true); return; }
    if (a === 'csvStock') csv('stock', [['الصنف','النوع','الرصيد','متوسط التكلفة','القيمة','سعر البيع','المكونات']].concat(db.items.map(function (i) {
      var isS = GM.isSet(i);
      var rawSets = !!GM.settingsOf(db).decSets;
      var q = isS ? (rawSets ? GM.setPhysical(db, i.id) : GM.setWhole(db, i.id)) : GM.physical(db, i.id);
      var c = isS ? GM.setCost(db, i.id) : GM.avgCost(db, i.id);
      var sell = isS ? GM.priceFor(db, i.id, '', 'sale') : (i.price || 0);
      var rec = isS ? i.recipe.map(function (r) { var ci = db.items.find(function (y) { return y.id === r.itemId; }); return GM.fmt(r.qty) + ' ' + (ci ? ci.name : ''); }).join(' + ') : '';
      if (isS && !rawSets) { var lf = GM.setLeftover(db, i.id).map(function (x) { return GM.fmt(x.qty) + ' ' + x.name; }).join(' + '); if (lf) rec += ' | فاضل ' + lf; }
      return [i.name, isS ? 'طقم' : 'صنف', q, c.toFixed(2), (isS ? 0 : q * c).toFixed(2), sell.toFixed(2), rec];
    })));
    if (a === 'csvInv') csv('invoices', [['الفاتورة','التاريخ','العميل','الإجمالي']].concat(db.docs.filter(function (d) { return d.kind === 'invoice' && !d.reversed; }).map(function (d) { return [d.no, csvDate(d.date), partner(d.partnerId).name, csvMoney(GM.docTotal(d))]; })));
    if (t.dataset.editPartner) { if (!isOwner()) return toast('تعديل العملاء والموردين للمالك بس', true); return partnerForm(t.dataset.editPartner); }
    if (a === 'newPartner') {
      /* إضافة/تعديل العملاء والموردين للمالك والمحاسب بس. الموظف والمخزن بيشوفوا بس. */
      if (!permCan('add', 'partner')) return toast(permWhy('add', 'partner'), true);
      return partnerForm(null);
    }
    if (a === 'receipt') collectForm(null);
    if (a === 'payment') payForm(null);
    if (a === 'expense') expenseForm();
    if (a === 'newWh') { if (!isOwner()) return toast('إضافة مخازن للمالك بس', true); whForm(''); return; }
    if (a === 'newOtherWh') { whForm('', true); return; }
    if (a === 'newStage') { formModal('مرحلة جديدة', [{ name: 'name', label: 'اسم المرحلة', value: '' }, { name: 'rate', label: 'سعر القطعة', type: 'number', step: '0.01', value: 15 }], 'حفظ', function (d) {
      if (!d.name.trim()) return toast('الاسم مطلوب', true);
      db.stages.push({ id: GM.uid('st'), name: d.name.trim(), rate: Number(d.rate) || 0 }); GM.log(db, 'إضافة مرحلة', d.name); save(); render(); toast('تمت الإضافة');
    }); return; }
    if (a === 'newAsset') { formModal('أصل جديد', [{ name: 'name', label: 'اسم الأصل' }, { name: 'cost', label: 'التكلفة', type: 'number', step: '0.01', value: 0 }, { name: 'date', label: 'التاريخ', type: 'date', value: GM.today() }, { name: 'note', label: 'ملاحظات' }], 'حفظ', function (d) {
      if (!d.name.trim()) return toast('الاسم مطلوب', true);
      db.assets.push({ id: GM.uid('as'), name: d.name.trim(), cost: Number(d.cost) || 0, date: d.date || GM.today(), note: d.note || '' });
      GM.log(db, 'إضافة أصل', d.name); save(); render(); toast('تمت الإضافة');
    }); return; }
    if (a === 'newProdOrder') {
      if (!permCan('add', 'production')) return toast(permWhy('add', 'production'), true);
      if (!db.items.length) return toast('أضف صنف أول', true);
      formModal('أمر إنتاج جديد', [{ name: 'itemId', label: 'الصنف', type: 'select', options: itemOptions() }, { name: 'qty', label: 'الكمية المطلوبة', type: 'number', step: '0.01', value: 1 }, { name: 'date', label: 'التاريخ', type: 'date', value: GM.today() }], 'حفظ', function (d) {
        var doc = { id: GM.uid('d'), kind: 'prodorder', no: GM.nextNo(db, 'PD'), date: d.date || GM.today(), itemId: d.itemId, qty: Number(d.qty) || 0, status: 'open' };
        db.docs.push(doc); GM.log(db, 'أمر إنتاج', doc.no); save(); render(); toast('تم حفظ ' + doc.no);
      }); return;
    }
    if (a === 'acctransfer') {
      if (db.accounts.length < 2) return toast('لازم حسابين على الأقل', true);
      formModal('تحويل بين الحسابات', [{ name: 'from', label: 'من حساب', type: 'select', options: accOptions() }, { name: 'to', label: 'إلى حساب', type: 'select', options: accOptions() }, { name: 'amount', label: 'المبلغ', type: 'number', step: '0.01', value: 0 }, { name: 'date', label: 'التاريخ', type: 'date', value: GM.today() }], 'تحويل', function (d) {
        var amt = Number(d.amount) || 0;
        if (d.from === d.to) return toast('اختار حسابين مختلفين', true);
        if (amt <= 0) return toast('المبلغ لازم أكبر من صفر', true);
        if (GM.accountBalance(db, d.from) < amt) return toast('الرصيد غير كافي في ' + accName(d.from), true);
        var doc = { id: GM.uid('d'), kind: 'acctransfer', no: GM.nextNo(db, 'AC'), date: d.date || GM.today(), status: 'posted',
          lines: [{ qty: 1, price: amt }], pay: [{ accountId: d.from, amount: -amt }, { accountId: d.to, amount: amt }] };
        db.docs.push(doc); GM.log(db, 'تحويل بين الحسابات', doc.no + ' ' + GM.money(amt)); save(); render(); toast('تم التحويل ' + doc.no);
      }); return;
    }
    if (a === 'newAcc') formModal('حساب جديد', [{ name: 'name', label: 'الاسم' }, { name: 'kind', label: 'النوع', type: 'select', options: [{ value: 'cash', label: 'خزنة' }, { value: 'bank', label: 'بنك' }] }, { name: 'opening', label: 'رصيد افتتاحي', type: 'number', value: 0 }], 'حفظ', function (d) {
      var newAccId = GM.uid('a');
      db.accounts.push({ id: newAccId, name: d.name.trim() || 'حساب', kind: d.kind, opening: 0 });
      if (Number(d.opening) > 0) GM.addOpening(db, { accountId: newAccId, amount: d.opening });
      GM.log(db, 'إضافة حساب', d.name); save(); render(); toast('تمت الإضافة');
    });
    if (t.dataset.editUser) { userForm(t.dataset.editUser); return; }
    if (t.dataset.delUser) {
      var du = usersEnsure().filter(function (x) { return x.id === t.dataset.delUser; })[0];
      confirmBox('حذف مستخدم', 'حذف ' + (du ? du.name : '') + '؟ مش هيقدر يدخل تاني.', 'حذف', function () {
        saveUsers(usersEnsure().filter(function (x) { return x.id !== t.dataset.delUser; })); render();
      }, true);
      return;
    }
    if (t.dataset.lvlall) {
      var pa0 = t.dataset.lvlall.split('|'), ck0 = ensureRoles(db)[pa0[0]];
      if (ck0) { ck0.levels = {}; ALL_ROUTES.forEach(function (h) { ck0.levels[h] = Number(pa0[1]); }); save(); render(); toast('اتظبطت — اضغط حفظ'); }
      return;
    }
    if (t.dataset.coOpen) { switchCompany(t.dataset.coOpen); return; }
    if (t.dataset.coRename) {
      var cid0 = t.dataset.coRename;
      formModal('اسم الشركة', [{ name: 'name', label: 'اسم الشركة', value: coName(cid0) }], 'حفظ', function (d) { coRename(cid0, d.name); });
      return;
    }
    if (a === 'coNew') {
      formModal('شركة جديدة', [{ name: 'name', label: 'اسم الشركة' }], 'إنشاء', function (d) { coAdd(d.name); });
      return;
    }
    if (a === 'saveGroup') {
      var gv = ($('#grpName') ? $('#grpName').value : '').trim();
      if (!gv) return toast('اكتب اسم المجموعة', true);
      db.meta = db.meta || {}; db.meta.group = gv; save(); render(); toast('اتحفظ اسم المجموعة');
      return;
    }
    if (a === 'wbExport') { exportWorkbook(); return; }
    if (a === 'cloudBk') {
      if (!isOwner()) return toast('النسخة السحابية للمالك بس', true); cloudBackupNow(true); return; }
    if (a === 'rollbackNow') {
      if (!isOwner()) return toast('الرجوع لنسخة ما قبل الاسترجاع للمالك بس', true); rollbackRestore(); return; }
    if (a === 'stNew') {
      if (!db.items.length) return toast('أضف صنف أول', true);
      /* لو فيه جلسة مفتوحة، «+ جرد جديد» بيفتح عدّها بدل ما يعمل جلسة تانية */
      var openS = (STOCKTAKE.listStocktakes(db, { status: 'open' }) || [])[0];
      if (openS) { stockCountForm(openS.id); return; }
      var wh = (db.whs || [])[0];
      if (!wh) return toast('مفيش مخزن', true);
      var r0 = stAct(function () { return STOCKTAKE.startStocktake(db, { whId: wh.id }); }, '');
      if (r0 && r0.ok) stockCountForm(r0.ok.id || (r0.ok.session || {}).id);
      return;
    }
    if (t.dataset.stCount) { stockCountForm(t.dataset.stCount); return; }
    if (t.dataset.stRev) {
      var sid = t.dataset.stRev;
      confirmBox('عكس جرد', 'هيتعمل مستند عكسي بيرجّع الأرصدة زي ما كانت. الجرد الأصلي بيفضل في السجل.', 'اعكس', function () { }, true);
      var rv = $('#cOk');
      if (rv) rv.onclick = function () { closeModal(); stAct(function () { return STOCKTAKE.reverseStocktake(db, sid); }, 'اتعكس الجرد'); };
      return;
    }
    if (a === 'alertsRefresh') { _alertsCache = { key: '', list: [] }; render(); return toast('اتحدّثت التنبيهات'); }
    if (a === 'syncCloudWins') {
      SYNC_STATE.blocked = ''; SYNC_STATE.last = '';
      try { localStorage.setItem('gm_sync_pushed:' + (SYNC_STATE.companyId || ''), '1'); } catch (e) { }
      render();
      return toast('تمام — بيانات السحابة هي اللي هتفضل، ومفيش رفع من الجهاز ده');
    }
    if (a === 'syncLocalWins') {
      if (!SYNCX) return toast('المزامنة مش جاهزة — شغّلها الأول', true);
      confirmBox('رفع بيانات الجهاز', 'ده هيرفع بيانات الجهاز فوق اللي في السحابة. اعمل نسخة احتياطية الأول لو مش متأكد.', 'ارفع', function () { }, true);
      var lok = $('#cOk');
      if (lok) lok.onclick = function () {
        closeModal();
        try { SYNCX.capture(db); } catch (e) { }
        SYNCX.push().then(function (r) {
          SYNC_STATE.blocked = '';
          SYNC_STATE.last = syncFailText(r && r.failed);
          try { localStorage.setItem('gm_sync_pushed:' + (SYNC_STATE.companyId || ''), '1'); } catch (e) { }
          render();
          toast('اترفعت بيانات الجهاز');
        });
      };
      return;
    }
    if (a === 'secretNew') {
      if (!isOwner()) return toast('كود الاسترجاع السري للمالك بس — الكود ده بيلغي كود الاسترجاع القديم', true);
      if (!cloudReady()) return toast('شغّل المزامنة الأول — الكود بيتفعّل على السحابة', true);
      var oldSec = secretGet();
      var nc = newSecretCode();
      secretSave(nc, 'pending');
      render();
      secretPush(nc).then(function (r) {
        render();
        if (r && r.ok) toast('اتولد كود استرجاع سري جديد واتفعّل على السحابة' + (oldSec ? ' — الكود القديم اتلغى' : ''));
        else toast('اتولد الكود على الجهاز. التفعيل على السحابة لسه: ' + ((r && r.error) || 'ماحصلش'), true);
      });
      return;
    }
    if (a === 'secretPush') {
      if (!isOwner()) return toast('تفعيل كود الاسترجاع للمالك بس', true);
      var sp = secretGet();
      if (!sp) return toast('مفيش كود سري على الجهاز ده — ولّد واحد الأول', true);
      toast('بنفعّل الكود على السحابة…');
      secretPush(sp).then(function (r) {
        render();
        toast(r && r.ok ? 'الكود اتفعّل على السحابة' : ('التفعيل ماحصلش: ' + ((r && r.error) || '')), !(r && r.ok));
      });
      return;
    }
    if (a === 'inviteDevice') {
      if (!isOwner()) return toast('كود الدعوة للمالك بس', true);
      withTeam(function (tc) {
        if (tc.error) return toast(tc.error, true);
        tc.tr.rpc('make_invite', { cid: tc.cid, p_role: 'accountant', p_label: 'جهاز جديد' }).then(function (code) {
          if (typeof code !== 'string' || !code) return toast('مش هينفع نعمل كود دعوة دلوقتي', true);
          var b = $('#invBox');
          if (b) b.innerHTML = '<div style="margin:10px 0;padding:12px 16px;border:1px dashed var(--hint-bd);border-radius:10px;text-align:center">' +
            '<p style="margin:0 0 6px">كود الدعوة</p><p style="margin:0;font-size:20px;letter-spacing:2px" dir="ltr"><b>' + esc(code) + '</b></p>' +
            '<p class="muted" style="margin:6px 0 0">صالح ٧ أيام ولمرة واحدة. اكتبه على الجهاز الجديد في «انضمام بكود».</p></div>';
          toast('اتعمل كود الدعوة');
        }, function (e) { toast(cloudErrMsg(e), true); });
      });
      return;
    }
    if (a === 'copyCode') {
      if (!isOwner()) return toast('الكود للمالك بس', true);
      var cc = secretGet() || restoreCode();
      if (!cc) return toast('مفيش كود استرجاع على الجهاز ده', true);
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(cc).then(function () { toast('اتنسخ الكود'); }, function () { toast('مقدرتش أنسخ — الكود مكتوب في الكارت', true); });
        } else toast('الكود: ' + cc);
      } catch (eC) { toast('الكود: ' + cc); }
      return;
    }
    if (a === 'cloudRestore') {
      if (!isOwner()) return toast('الاسترجاع من السحابة للمالك بس — ده بيستبدل بيانات الشركة كلها', true);
      cloudRestore(($('#rcInput') || {}).value || ''); return;
    }
    if (a === 'premigDl') { NPBK.download(); return; }
    if (a === 'premigBack') { NPBK.restore(); return; }
    if (a === 'premigDel') {
      if (!isOwner()) return toast('مسح النسخة للمالك بس', true);
      return confirmBox('مسح نسخة ما قبل الترحيل', 'النسخة دي هي صورة الدفتر وشغل الموظف قبل الترحيل. لو مسحتها، مفيش رجوع للوضع القديم. متأكد؟', 'مسح', function () {
        NPBK.drop(); render(); toast('اتمسحت نسخة ما قبل الترحيل');
      });
    }
    if (a === 'autobkNow') {
      if (!isOwner()) return toast('النسخ الاحتياطي للمالك بس', true);
      var abk = AUTO_BK.take(true);
      if (abk.error) return toast(abk.error, true);
      if (abk.skip) return toast(abk.skip === 'same' ? 'الدفتر ماتغيرش من آخر نسخة — مفيش نسخة جديدة' : 'مفيش بيانات كفاية للنسخة', true);
      render();
      return toast('اتعملت نسخة تلقائية — ' + GM.fmt(abk.docs || 0) + ' مستند، بصمة ' + abk.hash);
    }
    if (a === 'wipeTest') {
      if (!isOwner()) return toast('مسح البيانات للمالك بس', true);
      confirmBox('مسح كل البيانات التجريبية', 'قبل المسح هيتنزّل ملف نسخة احتياطية كاملة على جهازك (شرط، مش اختياري). بعدها يتمسح: المستندات والحركات والأصناف والعملاء والموردين وأقسام المصروفات والمخازن. الإعدادات والمستخدمين والصلاحيات واسم الشركة مابتتلمسش.', 'كمّل', function () {
        var ex = downloadBackupFile('قبل مسح البيانات التجريبية');
        if (!ex || ex.error) return toast('مش هنمسح: ' + ((ex && ex.error) || 'النسخة الاحتياطية مانزلتش'), true);
        confirmBox('تأكيد نهائي', 'النسخة الاحتياطية اتنزلت على جهازك. اكتب «امسح» في خانة السبب تحت عشان نكمل — مفيش رجوع غير من الملف ده.', 'امسح نهائي', function (typed) {
          if (String(typed || '').trim() !== 'امسح') return toast('مالمستش حاجة — لازم تكتب «امسح» بالظبط', true);
          db.docs = []; db.moves = []; db.items = []; db.partners = []; db.expCats = []; db.units = []; db.cats = [];
          db.stages = []; db.assets = [];
          db.whs = [{ id: 'w1', name: 'المخزن الرئيسي' }];
          GM.log(db, 'مسح كل البيانات التجريبية', 'اتمسحت المستندات والحركات والأصناف والأطراف — النسخة الاحتياطية اتنزلت قبل المسح');
          save(); closeModal(); render(); toast('اتمسحت البيانات التجريبية — النسخة الاحتياطية على جهازك');
        }, true);
      }, true);
    }
    if (a === 'fullbackup') {
      if (!isOwner()) return toast('النسخة الكاملة للمالك بس', true);
      var fb = fullBackupMake();
      if (fb.error) return toast(fb.error, true);
      fullBackupDone(fb.ok);
      return;
    }
    if (a === 'backup') {
      if (!isOwner()) return toast('النسخ الاحتياطي والاسترجاع للمالك بس', true);
      /* النسخة بقت ملف موقّع: علامة البرنامج + الإصدار + عدد كل حاجة + بصمة sha256 */
      var src = hidePrices() ? sanitize(db) : db;
      var ex = (typeof BACKUP !== 'undefined') ? BACKUP.exportBook(src, { label: 'نسخة يدوية', by: (SESSION && (SESSION.name || SESSION.user)) || '' }) : { error: 'موديول النسخ الاحتياطي مش محمّل' };
      if (ex.error) { toast(ex.error, true); return; }
      var blob = new Blob([ex.json], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var coFile = (coName(coActive()) || 'backup').replace(/[\\/:*?"<>|]+/g, '').trim().replace(/\s+/g, '-');
      var link = el('a'); link.href = url; link.download = 'ghoneim-metal-' + coFile + '-' + GM.today() + '.json'; link.click();
      setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
      backupSetLast({ at: new Date().toISOString(), docs: (ex.ok.counts || {}).docs || 0, hashShort: ex.hashShort });
      save(); render();
      toast('تم تنزيل النسخة — بصمة ' + ex.hashShort);
    }
    if (a === 'waSave') {
      var c0 = waCfg();
      c0.phoneId = ($('#waPhone').value || '').trim();
      var tk = ($('#waTok').value || '').trim();
      if (tk && tk.indexOf('•') < 0) { try { localStorage.setItem(WA_TOK_KEY, tk); } catch (e) {} }
      c0.ownerPhone = ($('#waOwner').value || '').trim();
      save();
      waApi('GET', '?fields=display_phone_number,verified_name', null, function (r) {
        if (r.ok) { c0.display = r.ok.display_phone_number || ''; c0.verifiedName = r.ok.verified_name || ''; toast('متصل: ' + (c0.verifiedName || '') + ' ' + (c0.display || '')); }
        else toast('الاتصال فشل: ' + r.error, true);
        save(); render();
      });
      return;
    }
    if (a === 'waToggle') {
      var c1 = waCfg(); c1.enabled = !c1.enabled; save(); render();
      toast(c1.enabled ? 'الإرسال اتفعّل' : 'الإرسال اتوقف');
      if (c1.enabled) waPump();
      return;
    }
    if (a === 'waTestMsg') {
      var c2 = waCfg();
      if (!c2.ownerPhone) return toast('اكتب رقم صاحب المصنع الأول', true);
      db.waQueue.push({ id: GM.uid('w'), at: new Date().toISOString(), to: String(c2.ownerPhone).replace(/[^0-9+]/g, ''), text: 'رسالة تجربة من نظام غنيم ميتل — لو وصلتك يبقى الربط تمام.', status: 'pending', tries: 0, key: 'test' });
      save(); render(); waPump(true);
      return;
    }
    if (a === 'waSaveTpl') {
      var c3 = waCfg();
      ['invoice', 'delivered', 'reminder', 'due'].forEach(function (k) { var elx = $('#waTpl_' + k); if (elx) c3.templates[k] = elx.value; });
      save(); toast('الرسائل اتحفظت');
      return;
    }
    if (a === 'waPumpNow') { waPump(true); return; }
    if (t.dataset.waRetry) {
      var e1 = db.waQueue.filter(function (x) { return x.id === t.dataset.waRetry; })[0];
      if (e1) { e1.status = 'pending'; e1.tries = 0; e1.err = ''; save(); render(); waPump(true); }
      return;
    }
    if (t.dataset.waDel) {
      db.waQueue = db.waQueue.filter(function (x) { return x.id !== t.dataset.waDel; }); save(); render(); return;
    }
    if (a === 'empExport') {
      var safe = sanitize(db);
      var pack = { v: 1, kind: 'employee', at: GM.today(), items: safe.items || [], partners: safe.partners || [], docs: safe.docs || [], moves: safe.moves || [] };
      var blob2 = new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json' });
      var u2 = URL.createObjectURL(blob2);
      var l2 = el('a'); l2.href = u2; l2.download = 'employee-data-' + GM.today() + '.json'; l2.click();
      setTimeout(function () { URL.revokeObjectURL(u2); }, 2000);
      toast('تم تنزيل ملف الشغل (بدون أي أسعار)');
    }
    if (a === 'invite') {
      withTeam(function (tc) {
      if (tc.error) return toast(tc.error, true);
      tc.tr.rpc('make_invite', { cid: tc.cid, p_role: 'accountant', p_label: 'محاسب' }).then(function (code) {
        if (typeof code !== 'string' || !code) return toast('مش هينفع نعمل كود دلوقتي', true);
        var b = $('#inviteBox');
        if (b) b.innerHTML = '<div style="margin:10px 0;padding:12px 16px;border:1px dashed var(--hint-bd);border-radius:10px;text-align:center">' +
          '<p style="margin:0 0 6px">كود الدعوة</p><p style="margin:0;font-size:22px;letter-spacing:3px" dir="ltr"><b>' + esc(code) + '</b></p>' +
          '<p class="muted" style="margin:6px 0 0">صالح 7 أيام ولمرة واحدة.</p></div>';
        toast('اتعمل كود الدعوة');
      }, function (e) { toast(cloudErrMsg(e), true); });
      });
      return;
    }
    if (a === 'join') {
      /* حقل الانضمام بقى ليه id مختلف: قبل كده كان نفس الـid مرتين، فالهاندلر كان
         بيقرا حقل تاني ويسكت من غير أي رسالة */
      /* كل حقل انضمام ليه id خاص، والقراءة من الكارت اللي فيه الزرار اللي اتضغط —
         قبل كده كان نفس الـid في مكانين فالهاندلر كان بيقرا حقل تاني ويسكت */
      var cardEl = (t.closest && t.closest('.card')) || null;
      var jcEl = cardEl ? cardEl.querySelector('input[id^="joinCode"]') : null;
      jcEl = jcEl || $('#joinCodeNew') || $('#joinCodeCard') || $('#joinCode');
      var code = String((jcEl && jcEl.value) || '').trim().toUpperCase();
      if (!code) return toast('اكتب الكود الأول', true);
      if ((db.docs || []).length || (db.items || []).length || (db.partners || []).length) {
        return toast('الجهاز ده فيه بيانات بالفعل. الانضمام بكود للجهاز الفاضي بس — نزّل نسخة احتياطية الأول لو محتاج', true);
      }
      var finish = function (au) {
        var tr = GM_SYNC.postgrest(SYNC_CFG.url, SYNC_CFG.key, { token: au.token, userId: au.userId, storage: localStorage, actor: (GM.actorName ? GM.actorName() : '') });
        toast('بندخل الكود…');
        tr.rpc('join_company', { p_code: code, p_device: 'جهاز ' + String(navigator.platform || '').slice(0, 20) }).then(function (uuid) {
          if (typeof uuid !== 'string' || !uuid) return toast('كود الدعوة مش صالح أو انتهت مدته (٧ أيام ولمرة واحدة) — اعمل كود جديد من الجهاز الأساسي', true);
          var map = {}; try { map = JSON.parse(localStorage.getItem('gm_sync_co_map') || '{}'); } catch (e) { }
          map[coActive()] = uuid;
          try { localStorage.setItem('gm_sync_co_map', JSON.stringify(map)); } catch (e) { }
          SYNC_STATE.companyId = uuid;
          /* الجهاز انضم بكود دعوة = عضو بدور (محاسب افتراضيًا): مش مالك، ومش شايف أسعار */
          try { memberRoleSet('accountant'); } catch (eMR) { }
          /* الجهاز اللي انضم لازم يكون ليه اسم — كل حركة بيعملها بتتسجل باسمه */
          try { actorAsk(); } catch (eA) { }
          tr.get('companies?id=eq.' + encodeURIComponent(uuid) + '&select=name').then(function (rows) {
            if (Array.isArray(rows) && rows[0] && rows[0].name) coRename(coActive(), rows[0].name);
            toast('اتضفت للشركة — بننزّل الدفتر دلوقتي');
            syncStart();
            render();
            /* بعد الانضمام الجهاز بقى عضو، فالاسترجاع بكود الشركة بيشتغل */
            cloudRestore(uuid);
          }, function () { syncStart(); render(); cloudRestore(uuid); });
        }, function (e) {
          /* كود غلط بيرجع 400/P0001 — الرسالة لازم تكون عن الكود نفسه مش عن الصلاحيات */
          var m = String((e && e.message) || '');
          if (/code not found|P0001/i.test(m) || (e && e.status === 400)) return toast('كود الدعوة مش صالح أو انتهت مدته (٧ أيام ولمرة واحدة) — اعمل كود جديد من الجهاز الأساسي', true);
          toast(syncErrAr(e), true);
        });
      };
      freshAuth().then(function (saved) {
        if (saved && saved.token) return finish(saved);
        GM_SYNC.anonSignIn(SYNC_CFG.url, SYNC_CFG.key).then(function (r) {
          try { localStorage.setItem('gm_sync_auth', JSON.stringify(r)); } catch (e) { }
          try { localStorage.setItem('gm_sync_on', '1'); } catch (e) { }
          finish(r);
        }, function (e) { toast('مش هينفع نسجل الجهاز: ' + ((e && e.message) || e), true); });
      });
      return;
    }
    if (a === 'syncNewCompany') {
      setSyncChoice(false);
      toast('بنرفع دفتر الجهاز ده كشركة جديدة على السيرفر');
      syncStart(true);
      setTimeout(function () { if (location.hash === '#/settings') render(); }, 3000);
      render(); return;
    }
    if (a === 'syncJoinHere') {
      setSyncChoice(false);
      location.hash = '#/users'; render();
      toast('اكتب كود الدعوة في كارت «المستخدمون والدعوات». الانضمام للجهاز الفاضي بس — لو الجهاز فيه شغل نزّل نسخة احتياطية الأول');
      return;
    }
    if (a === 'syncToggle') {
      if (!isOwner()) return toast('تشغيل المزامنة وإيقافها للمالك بس', true);
      if (syncOn()) {
        syncSet(false); render();
        return toast('اتقفلت. مفيش حاجة بتطلع للسحابة دلوقتي، وبياناتك على الجهاز زي ما هي');
      }
      syncSet(true);
      if (!coMapped() && deviceHasData()) {
        setSyncChoice(true); render();
        toast('الجهاز ده فيه بيانات بالفعل — اختار الأول قبل ما نرفع أي حاجة');
        return;
      }
      toast('بنشغّل المزامنة…'); syncStart();
      setTimeout(function () { if (location.hash === '#/settings') render(); }, 3000);
      render(); return;
    }
    if (a === 'teamPerson') {
      try { TEAM.chat(t.getAttribute('data-emp') || ''); } catch (eTP) { }
      return;
    }
    if (a === 'coSwitch') { coSwitchModal(); return; }
    if (a === 'coPick') {
      var cid2 = t.getAttribute('data-co') || '';
      closeModal();
      setTimeout(function () { switchCompany(cid2); }, 60);
      return;
    }
    if (a === 'goCloudCard') {
      var scEl = document.getElementById('syncCard');
      if (!scEl) return toast('كارت النسخة السحابية مش في الشاشة دي — افتح الإعدادات', true);
      try { scEl.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (eS) { try { scEl.scrollIntoView(); } catch (eS2) { } }
      scEl.style.transition = 'box-shadow .25s';
      scEl.style.boxShadow = '0 0 0 3px #142943';
      setTimeout(function () { try { scEl.style.boxShadow = ''; } catch (eB) { } }, 2400);
      return;
    }
    if (a === 'inboxAutoToggle') {
      if (!isOwner()) return toast('التنفيذ التلقائي للمالك بس', true);
      var cI = inboxCtx();
      if (cI.error) return toast('مش قادر أوصل للسحابة دلوقتي', true);
      var now = !inboxAutoOn();
      inboxAutoSet(now);
      try {
        cI.tr.patch('companies?id=eq.' + encodeURIComponent(cI.companyId), { inbox_auto: now })
          .then(function () { }, function () { toast('اتظبط على الجهاز — السيرفر هيتحدث مع أول مزامنة', true); });
      } catch (eIA2) { }
      toast(now ? 'التنفيذ التلقائي اتفعّل للشركة دي' : 'التنفيذ التلقائي اتقفل');
      render();
      return;
    }
    if (a === 'syncNow') {
      if (!isOwner()) return toast('المزامنة للمالك بس', true);
      toast('بنجرّب المزامنة…'); syncStart();
      setTimeout(function () { if (location.hash === '#/settings') render(); }, 3000);
      return;
    }
    if (a === 'demo') {
      if (!isOwner()) return toast('البيانات التجريبية للمالك بس', true);
      if (db.items.length || db.docs.length) return toast('البيانات مش فاضية. امسح الأول.', true);
      seedDemo(); save(); render(); toast('تم تحميل بيانات تجريبية');
    }
    if (a === 'dayTxt') {
      var txt = GM.dayReportText(db, GM.today());
      var bl = new Blob([txt], { type: 'text/plain;charset=utf-8' });
      var u3 = URL.createObjectURL(bl);
      var a3 = el('a'); a3.href = u3; a3.download = 'تقرير-' + GM.today() + '.txt'; a3.click();
      setTimeout(function () { URL.revokeObjectURL(u3); }, 4000);
      return;
    }
    if (a === 'dayCopy') {
      var txt2 = GM.dayReportText(db, GM.today());
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt2).then(function () { toast('التقرير اتنسخ'); }, function () { toast('مش قادر ينسخ', true); });
      else toast('النسخ مش متاح على المتصفح ده', true);
      return;
    }
    if (a === 'wipe') { if (!isOwner()) return toast('مسح كل البيانات للمالك بس — المحاسب يقدر يمسح مستند بس', true); }
    if (a === 'wipe') confirmBox('مسح بيانات الشركة المفتوحة', 'هيتم مسح كل الأصناف والمستندات والحركات من شركة «' + (coName(coActive()) || '') + '» على الجهاز ده. الشركات التانية ماتتأثرش. اعمل نسخة احتياطية الأول.', 'مسح', function () {
      var keepName = coName(coActive());
      db = GM.emptyDB(); if (keepName) db.meta.company = keepName; save(); render(); toast('تم المسح');
    }, true);
  });
  function pcSet(k, v, persist) {
    var pc = pcState();
    if (k === 'itemId') { pc.itemId = v || ''; if (v) pcFillFromItem(v); }
    else if (k === 'capitalCoversLabour') pc.capitalCoversLabour = !!v;
    else if (k === 'managerBasis') pc.managerBasis = v || '';
    else pc[k] = (v === '' || v == null) ? 0 : (isNaN(Number(v)) ? v : Number(v));
    if (k === 'sharePct' || k === 'captainPct') pc.splitSet = true;   /* عدّل النسب بنفسه */
    pcDerive(k);
    pcMirror();
    if (persist) pcSave();
    var out = $('#pcOut');
    if (out) out.innerHTML = pcReport();
    var co = $('#pcCo');
    if (co) co.innerHTML = pcCoLine();
  }
  function pcSetExtra(key, v, persist) {
    var parts = String(key).split('.'), idx = Number(parts[0]), fld = parts[1];
    var pc = pcState();
    pc.extras = pc.extras || [];
    if (!pc.extras[idx]) pc.extras[idx] = { name: '', pct: 0, basis: 'gross' };
    pc.extras[idx][fld] = fld === 'pct' ? (v === '' ? 0 : Number(v) || 0) : (fld === 'basis' ? (v || 'gross') : v);
    if (persist) pcSave();
    var out = $('#pcOut');
    if (out) out.innerHTML = pcReport();
  }
  function paPrintAcc() {
    var acc = paCur();
    if (!acc) { toast('اختار شريك الأول', true); return; }
    var b = GM.accBalances(acc);
    var rows = (acc.entries || []).map(function (e) {
      return '<tr><td>' + e.date + '</td><td>' + paTypeLabel(e.type) + (e.dealNo ? ' (' + esc(e.dealNo) + ')' : '') + (e.reversed ? ' — معكوسة' : '') + '</td><td>' + GM.fmt(e.amount) + '</td><td>' + GM.fmt(e.capitalAfter) + '</td><td>' + GM.fmt(e.profitAfter) + '</td><td>' + GM.fmt(e.withdrawnAfter) + '</td></tr>';
    }).join('');
    $('#printArea').innerHTML = '<div class="p-head"><div><h2>' + esc(db.meta.company) + '</h2><p>كشف حساب الشريك — ' + esc(acc.name) + '</p></div><div class="p-meta"><b>' + GM.today() + '</b></div></div>' +
      '<table class="p-tbl"><thead><tr><th>التاريخ</th><th>الحركة</th><th>المبلغ</th><th>رأس المال</th><th>الربح</th><th>المسحوب</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<div class="p-tot">رأس المال: ' + GM.money(b.capital) + ' — الربح المستحق: ' + GM.money(b.profit) + ' — المسحوب: ' + GM.money(b.withdrawn) + ' — المتبقي: ' + GM.money(b.remaining) + '</div>' +
      '<p style="font-size:11px;color:var(--muted);margin-top:8px">حساب الشريك بره حسابات الشركة: رأس ماله وأرباحه مش داخلة في الخزنة ولا المخزون ولا تقارير الشركة.</p>';
    document.body.classList.add('printing');
    setTimeout(function () { window.print(); document.body.classList.remove('printing'); }, 100);
  }
  function paDealFlow() {
    var acc = paCur();
    if (!acc) { toast('اختار شريك الأول', true); return; }
    var b = GM.accBalances(acc);
    if (!(b.capital > 0)) { toast('مفيش رأس مال في الحساب — اسحب أو ضيف الأول', true); return; }
    var p = pcState();
    if (!(Number(p.buyPer) > 0) || !(Number(p.sellPer) > 0)) { toast('حدد سعر الشراء وسعر البيع في حاسبة الشريك الأول', true); return; }
    var sp = GM.partnerSplit(db, { capital: b.capital, buyPer: p.buyPer, allInPer: p.allInPer, sellPer: p.sellPer,
      capitalCoversLabour: p.capitalCoversLabour === true, sharePct: p.sharePct, lossPct: p.lossPct });
    if (!(sp.deal.units > 0)) { toast('المبلغ مش كافي يشتري ولا وحدة — راجع أسعار حاسبة الشريك', true); return; }
    var msg = sp.deal.units + ' وحدة × ' + GM.fmt(sp.deal.sellPer) + ' — شراء ' + GM.fmt(sp.deal.purchase) + '، تكليف ' + GM.fmt(sp.deal.allIn) +
      '، بيع ' + GM.fmt(sp.deal.revenue) + '، ربح ' + GM.fmt(sp.profit) + '، نصيبه ' + GM.fmt(sp.partnerShare) + '. هيتضاف للربح المستحق ورأس المال بيفضل زي ما هو.';
    confirmBox('تسجيل صفقة للشريك', msg, 'سجّل', function () {
      pcSave();
      var r = GM.recordPartnerDeal(db, acc.id, { buyPer: p.buyPer, allInPer: p.allInPer, sellPer: p.sellPer,
        capitalCoversLabour: p.capitalCoversLabour === true, sharePct: p.sharePct, lossPct: p.lossPct });
      if (r.error) { toast(r.error, true); return; }
      save(); render(); toast('اتسجلت صفقة ' + r.ok.no + ' — الربح المستحق بقى ' + GM.money(r.ok.partnerShare));
    });
  }
  function printPartnerCalc() {
    var r = GM.partnerSplit(db, pcCalcInput());
    var rows = r.steps.map(function (st, n) {
      return '<tr><td>' + (n + 1) + '</td><td>' + esc(st.label) + (st.formula ? '<br><span style="color:var(--muted);font-size:11px">' + esc(st.formula) + '</span>' : '') + '</td><td><b>' + (st.text || GM.fmt(st.value)) + '</b></td></tr>';
    }).join('');
    $('#printArea').innerHTML = '<div class="p-head"><div><h2>' + esc(db.meta.company) + '</h2><p>حاسبة الشريك السريع — أرقام الشريك</p></div><div class="p-meta"><b>' + GM.today() + '</b></div></div>' +
      '<table class="p-tbl"><thead><tr><th>#</th><th>البند والحساب</th><th>القيمة</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<div class="p-tot">ربح الصفقة: ' + GM.money(r.profit) + ' — نصيب الشريك: ' + GM.money(r.profit < 0 ? -r.partnerLoss : r.partnerShare) + ' — اللي يرجعله: ' + GM.money(r.partnerTake) + '</div>' +
      '<p style="font-size:11px;color:var(--muted);margin-top:8px">الأرقام دي بتاعة الشريك لوحده — مش داخلة في خزنة الشركة ولا مستحقاتها.</p>';
    document.body.classList.add('printing');
    setTimeout(function () { window.print(); document.body.classList.remove('printing'); }, 100);
  }
  function printGhoneimShare() {
    var r = GM.companyShare(db, gsArgs());
    var rows = r.steps.map(function (st, n) {
      return '<tr><td>' + (n + 1) + '</td><td>' + esc(st.label) + (st.formula ? '<br><span style="color:var(--muted);font-size:11px">' + esc(st.formula) + '</span>' : '') + '</td><td><b>' + (st.text || GM.fmt(st.value)) + '</b></td></tr>';
    }).join('');
    $('#printArea').innerHTML = '<div class="p-head"><div><h2>' + esc(db.meta.company) + '</h2><p>حصة غنيم ميتل من الشريك</p></div><div class="p-meta"><b>' + GM.today() + '</b><br>' + GM.fmt(r.pct) + '% من ' + r.basisName + '</div></div>' +
      '<table class="p-tbl"><thead><tr><th>#</th><th>البند والحساب</th><th>القيمة</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<div class="p-tot">حصة غنيم ميتل: ' + GM.money(r.amount) + '</div>' +
      '<p style="font-size:11px;color:var(--muted);margin-top:8px">الحصة بتتسجل كإيراد عادي في الخزنة. رأس مال الشريك وتكلفته وإيراده مش داخلين في حسابات الشركة.</p>';
    document.body.classList.add('printing');
    setTimeout(function () { window.print(); document.body.classList.remove('printing'); }, 100);
  }
  function gsSet(k, v, persist) {
    var g = gsState();
    if (k === 'basis') g.basis = v || 'revenue';
    else if (k === 'companyBasis') g.companyBasis = v || 'revenue';
    else if (k === 'accountId') g.accountId = v || '';
    else if (['pct', 'base', 'companyPct', 'companyBase'].indexOf(k) >= 0) g[k] = (v === '' || v == null) ? '' : (Number(v) || 0);
    if (persist) gsSave();
    var out = $('#gsOut');
    if (out) out.innerHTML = gsReport();
  }
  document.addEventListener('input', function (e) {
    var gk = e.target.getAttribute && e.target.getAttribute('data-gs');
    if (gk && e.target.tagName !== 'SELECT') { gsSet(gk, e.target.value, false); return; }
    var k = e.target.getAttribute && e.target.getAttribute('data-pc');
    if (k && e.target.type !== 'checkbox') { pcSet(k, e.target.value, false); return; }
    var x = e.target.getAttribute && e.target.getAttribute('data-pcx');
    if (x && e.target.tagName !== 'SELECT') { pcSetExtra(x, e.target.value, false); }
  });
  document.addEventListener('change', function (e) {
    if (e.target.id === 'expPer') { EXP_PERIOD.mode = e.target.value; render(); return; }
    if (e.target.id === 'expFrom') { EXP_PERIOD.from = e.target.value; render(); return; }
    if (e.target.id === 'expTo') { EXP_PERIOD.to = e.target.value; render(); return; }
    if (e.target.id === 'paPick') { paSet(e.target.value); return; }
    var gsKey = e.target.getAttribute && e.target.getAttribute('data-gs');
    if (gsKey) { gsSet(gsKey, e.target.value, true); return; }
    var pcKey = e.target.getAttribute && e.target.getAttribute('data-pc');
    if (pcKey) { pcSet(pcKey, e.target.type === 'checkbox' ? e.target.checked : e.target.value, true); if (pcKey === 'itemId') render(); return; }
    var pcxKey = e.target.getAttribute && e.target.getAttribute('data-pcx');
    if (pcxKey) { pcSetExtra(pcxKey, e.target.value, true); return; }
    if (e.target.id === 'decSets') { GM.settingsOf(db).decSets = e.target.checked; save(); toast(e.target.checked ? 'هيتعرض بالكسور' : 'هيتعرض أطقم كاملة'); render(); return; }
    if (e.target.id === 'restoreFile' && e.target.files[0]) {
      var f = e.target.files[0], rd = new FileReader();
      rd.onload = function () {
        var txt = String(rd.result || '');
        if (typeof BACKUP === 'undefined') { toast('موديول النسخ الاحتياطي مش محمّل', true); return; }
        var ins = BACKUP.inspectBackup(txt).ok;
        /* ملف مش نسخة، أو نسخة ناقصة/معدّلة: بنقول السبب ومابنلمسش الدفتر */
        if (!ins.isBackup) { toast('الملف مش نسخة من البرنامج — الدفتر مالمسش', true); return; }
        if (ins.problems && ins.problems.length) { toast('النسخة مرفوضة: ' + ins.problems[0], true); return; }
        var t = ins.totals || {};
        var sum = 'نسخة ' + String(ins.createdAt || '').slice(0, 16).replace('T', ' ') + ' — ' + GM.fmt(ins.docCount || 0) + ' مستند، ' +
          GM.fmt((ins.counts || {}).items || 0) + ' صنف، ' + GM.fmt((ins.counts || {}).partners || 0) + ' طرف. ' +
          'مبيعات ' + GM.fmt(t.sales || 0) + '، خزائن ' + GM.fmt(t.cash || 0) + '. بصمة ' + (ins.hashShort || '') + '.';
        confirmBox('استرجاع نسخة', 'هيتم استبدال بيانات شركة «' + (coName(coActive()) || '') + '» بالنسخة دي. ' + sum +
          ' الشركات التانية ماتتأثرش، وفي نسخة رجوع بتتحفظ قبل الاستبدال.', 'استرجاع', function () {
          var res = BACKUP.restoreBook(db, txt, { by: (SESSION && (SESSION.name || SESSION.user)) || '' });
          if (res.error) { toast(res.error, true); return; }
          db = res.book;
          db.meta = db.meta || {};
          db.meta.company = coName(coActive()) || db.meta.company;
          /* نسخة الرجوع تتسجل على الجهاز، فلو الاسترجاع مش عاجبه يرجع بضغطة */
          if (res.rollback && res.rollback.json) {
        /* ملاحظة: مابنلمسش سطر «آخر نسخة» هنا — ده بيتكتب من النسخ الحقيقية بس،
           عشان مايبانش كأن نسخة نزلت وقت الاسترجاع. */
        /* نسخة رجوع كاملة حقيقية (الدفتر اللي كان على الجهاز قبل الاسترجاع) — مش ميتاداتا */
        try {
          localStorage.setItem('gm_rollback', JSON.stringify({ at: new Date().toISOString(), json: res.rollback.json,
            hashShort: res.rollback.hashShort || '', docs: (res.rollback.counts || {}).docs || 0,
            kind: 'restore', note: 'قبل استرجاع نسخة' }));
        } catch (eR) { try { localStorage.removeItem('gm_rollback'); } catch (e2) { } toast('اتعمل استرجاع، بس مفيش مساحة لنسخة رجوع — نزّل نسخة احتياطية دلوقتي', true); }
      }
          save(); render();
          toast('تم الاسترجاع — بصمة ' + (res.restored.hashShort || ''));
        }, true);
      };
      rd.readAsText(f);
    }
    if (e.target.id === 'empFile' && e.target.files[0]) {
      if (!isOwner()) { e.target.value = ''; return toast('استيراد شغل موظف للمالك بس', true); }
      var ef = e.target.files[0], er = new FileReader();
      er.onload = function () {
        try {
          var dd = JSON.parse(er.result);
          if (!dd || dd.kind !== 'employee') throw new Error('الملف مش ملف شغل موظف');
          var added = 0, addedMoves = 0;
          ['items', 'partners'].forEach(function (k) {
            (dd[k] || []).forEach(function (x) { if (x && x.id && !db[k].some(function (y) { return y.id === x.id; })) { db[k].push(x); added++; } });
          });
          (dd.docs || []).forEach(function (x) { if (x && x.id && !db.docs.some(function (y) { return y.id === x.id; })) { if ((x.kind === 'sale' || x.kind === 'purchase') && !(x.lines || []).some(function (l) { return Number(l.price) > 0; })) x.needsPrice = true; db.docs.push(x); added++; } });
          (dd.moves || []).forEach(function (x) { if (x && x.id && !db.moves.some(function (y) { return y.id === x.id; })) { db.moves.push(x); addedMoves++; } });
          save(); render();
          var np = db.docs.filter(function (x) { return x.needsPrice && !x.reversed; }).length;
          toast('تم الدمج: ' + added + ' مستند/طرف، ' + addedMoves + ' حركة مخزن' + (np ? ' — فيه ' + np + ' مستند محتاج تسعير' : ''));
        } catch (err) { toast('ملف غير صالح: ' + err.message, true); }
      };
      er.readAsText(ef);
    }
  });
  document.addEventListener('click', function (e) {
    var mvRow = e.target.closest('[data-move]');
    if (mvRow && !e.target.closest('button')) { moveModal(mvRow.getAttribute('data-move')); return; }
    if (e.target.id === 'taxSave') {
      var st2 = GM.settingsOf(db);
      var rv = ($('#taxRate').value || '').trim();
      st2.taxRate = rv === '' ? '' : (Number(rv) || 0);
      st2.taxRegNo = ($('#taxRegNo').value || '').trim();
      st2.coAddr = ($('#taxAddr').value || '').trim();
      st2.coPhone = ($('#taxPhone').value || '').trim();
      /* الترقيم مقفول بعد أول فاتورة متسلسلة: البادئة وأول رقم مابيتغيروش */
      if (st2.invLocked) {
        st2.invPrefix = st2.invLocked.prefix || '';
        st2.invStart = Number(st2.invLocked.start) || 0;
      } else {
        st2.invPrefix = ($('#taxPrefix').value || '').trim();
        st2.invStart = Number($('#taxStart').value) || 0;
      }
      GM.log(db, 'حفظ بيانات الضريبة', (st2.taxRate === '' ? 'من غير نسبة' : 'نسبة ' + st2.taxRate + '%') + ' — رقم ' + (st2.taxRegNo || 'مش مسجل'));
      save(); render(); toast('اتحفظت بيانات الضريبة'); return;
    }
    if (e.target.id === 'saveStart') { db.meta.startDate = $('#startDate').value || GM.today(); save(); toast('تم الحفظ'); render(); }
    if (e.target.closest('[data-act="pcAddExtra"]')) {
      var pcA = pcState(); pcA.extras = pcA.extras || [];
      var defs = [['gross', 'الربح الإجمالي']];
      pcA.extras.push({ name: '', pct: 0, basis: 'gross' }); pcSave(); render(); return;
    }
    if (e.target.closest('[data-act="pcDelExtra"]')) {
      var pcD = pcState(); pcD.extras.splice(Number(e.target.closest('[data-act="pcDelExtra"]').getAttribute('data-i')) || 0, 1); pcSave(); render(); return;
    }
    if (e.target.closest('[data-act="pcPrint"]')) { printPartnerCalc(); return; }
    if (e.target.closest('[data-act="gsPrint"]')) { printGhoneimShare(); return; }
    if (e.target.closest('[data-act="paNew"]')) {
      formModal('شريك جديد', [{ name: 'name', label: 'اسم الشريك' }, { name: 'phone', label: 'التليفون' }, { name: 'capital', label: 'المبلغ اللي داخل بيه', type: 'number' }], 'حفظ', function (d) {
        if (!d.name.trim()) { toast('الاسم مطلوب', true); return; }
        var acc = GM.partnerAccCreate(db, { name: d.name, phone: d.phone, capital: d.capital });
        save(); PA = acc.id; GM.settingsOf(db).pa = acc.id; save(); render(); toast('اتعمل حساب ' + acc.name);
      });
      return;
    }
    if (e.target.closest('[data-act="paDeal"]')) { paDealFlow(); return; }
    if (e.target.closest('[data-act="paProfit"]')) {
      var accP = paCur(); if (!accP) { toast('اختار شريك الأول', true); return; }
      var bP = GM.accBalances(accP);
      if (!(bP.profit > 0)) { toast('مفيش ربح مستحق يتسحب', true); return; }
      confirmBox('سحب الأرباح', 'هيتسحب ' + GM.money(bP.profit) + ' أرباح، ورأس المال (' + GM.fmt(bP.capital) + ') بيفضل شغال. متأكد؟', 'اسحب', function () {
        var r = GM.partnerWithdraw(db, accP.id, 'profit', {}); if (r.error) { toast(r.error, true); return; }
        save(); render(); toast('اتسحبت أرباح ' + GM.money(bP.profit) + ' — رأس المال فاضل زي ما هو');
      });
      return;
    }
    if (e.target.closest('[data-act="paAll"]')) {
      var accA = paCur(); if (!accA) { toast('اختار شريك الأول', true); return; }
      var bA = GM.accBalances(accA);
      if (!(bA.remaining > 0)) { toast('مفيش حاجة تتسحب', true); return; }
      confirmBox('سحب كل حاجة', 'هيتسحب ' + GM.money(bA.remaining) + ' (رأس مال ' + GM.fmt(bA.capital) + ' + ربح ' + GM.fmt(bA.profit) + ') والحساب يتقفل. متأكد؟', 'اسحب واقفل', function () {
        var r = GM.partnerWithdraw(db, accA.id, 'all', {}); if (r.error) { toast(r.error, true); return; }
        save(); render(); toast('اتسحب ' + GM.money(bA.remaining) + ' — الحساب اتقفل');
      }, true);
      return;
    }
    if (e.target.closest('[data-act="paPrint"]')) { paPrintAcc(); return; }
    var paRevBtn = e.target.closest('[data-pa-rev]');
    if (paRevBtn) {
      var accR = paCur(); if (!accR) return;
      var eId = paRevBtn.getAttribute('data-pa-rev');
      confirmBox('عكس حركة', 'الحركة هتتعكس بحركة عكسية والاتنين هيفضلوا في الكشف. متأكد؟', 'اعكس', function (reason) {
        var r = GM.reverseAccEntry(db, accR.id, eId, reason); if (r.error) { toast(r.error, true); return; }
        save(); render(); toast('اتعكست');
      }, true);
      return;
    }
    if (e.target.closest('[data-act="gsUsePc"]')) {
      var pcU = GM.partnerSplit(db, pcState());
      var pctU = pcU.profit > 0 ? Math.round(pcU.companyAmt / pcU.profit * 10000) / 100 : 0;
      gsState().pct = pctU; gsSave(); render();
      toast('اتاخدت نسبة الحاسبة: ' + GM.fmt(pctU) + '%');
      return;
    }
    if (e.target.closest('[data-act="gsPostMine"]') || e.target.closest('[data-act="oaPost"]')) {
      if (!isOwner()) { toast('الحساب ده للمالك بس', true); return; }
      var mine = GM.ownerShare(db, pcState());
      if (!(mine.amount > 0)) { toast('مفيش نصيب شخصي يتسجل — راجع أرقام حاسبة الشريك', true); return; }
      var minePrev = GM.ownerShareToday(db);
      if (minePrev) { toast('نصيبك الشخصي مسجل النهارده (' + GM.money(minePrev.amount) + ') — اعكسه الأول لو عايز تغيّره', true); return; }
      confirmBox('تسجيل نصيبي الشخصي', 'هيتسجل ' + GM.money(mine.amount) + ' في «حسابي الشخصي» بتاريخ ' + GM.today() + ' — حساب لوحده، مش داخل خزنة الشركة ولا حساباتها. متأكد؟', 'تسجيل', function () {
        var oaR = GM.recordOwnerShare(db, pcState());
        if (oaR.error) { toast(oaR.error, true); return; }
        save(); render(); toast('اتسجل في حسابي الشخصي: ' + GM.money(oaR.ok.amount) + ' — الرصيد بقى ' + GM.money(oaR.ok.balanceAfter));
      });
      return;
    }
    var oaRev = e.target.closest('[data-oa-rev]');
    if (oaRev) {
      if (!isOwner()) { toast('الحساب ده للمالك بس', true); return; }
      var oaId = oaRev.getAttribute('data-oa-rev');
      confirmBox('عكس حركة', 'الحركة هتتعكس بحركة عكسية والاتنين هيفضلوا في الكشف. متأكد؟', 'اعكس', function (reason) {
        var rOa = GM.reverseOwnerEntry(db, oaId, reason);
        if (rOa.error) { toast(rOa.error, true); return; }
        save(); render(); toast('اتعكست');
      }, true);
      return;
    }
    if (e.target.closest('[data-act="gsPost"]')) {
      var gsR = GM.companyShare(db, gsArgs());
      var gsAcc = gsAccount();
      var gsAccName = (db.accounts.find(function (a) { return a.id === gsAcc; }) || {}).name || '—';
      if (!(gsR.amount > 0)) { toast('مفيش حصة تتسجل', true); return; }
      var gsPrev = GM.incomeDoc(db, 'PARTNER-SHARE', GM.today());
      if (gsPrev) { toast('حصة الشركة مسجلة النهارده (' + gsPrev.no + ') — اعكسها الأول لو عايز تغيّرها', true); return; }
      /* توريد بمصدر: الشريك، الصفقة، الربح الأساسي، النسبة، والمبلغ — مش حركة خزنة عريانة */
      formModal('تسجيل حصة الشركة — ' + GM.money(gsR.amount), [
        { name: 'partnerName', label: 'اسم الشريك', value: (gsState().lastPartner || '') },
        { name: 'dealNo', label: 'رقم الصفقة (اختياري)', value: '' },
        { name: 'dealDate', label: 'تاريخ الصفقة', type: 'date', value: GM.today() }
      ], 'تسجيل في ' + gsAccName, function (f) {
        var nmP = String(f.partnerName || '').trim();
        if (!nmP) { toast('اكتب اسم الشريك — التوريد لازم يقول الفلوس جت منين', true); return false; }
        var gsD = GM.addIncome(db, {
          amount: gsR.amount, accountId: gsAcc, date: GM.today(), ref: 'PARTNER-SHARE', source: 'partner',
          src: { partnerName: nmP, dealNo: String(f.dealNo || '').trim(), dealDate: f.dealDate || GM.today(),
            base: gsR.base, pct: gsR.pct, basis: gsR.basisName, amount: gsR.amount },
          note: 'حصة غنيم ميتل من صفقة الشريك — ' + nmP + (String(f.dealNo || '').trim() ? ' (' + String(f.dealNo).trim() + ')' : '') +
            ' — ' + GM.fmt(gsR.pct) + '% من ' + gsR.basisName + ' ' + GM.money(gsR.base)
        });
        gsState().lastPartner = nmP; gsSave();
        save(); render(); toast('اتسجلت: ' + gsD.no + ' — ' + GM.money(gsR.amount));
      });
      return;
    }
    if (e.target.closest('[data-act="cxNew"]')) { cxForm(); return; }
    var whEd = e.target.closest('[data-wh-edit]');
    if (whEd) {
      if (!isOwner()) { toast('تعديل المخازن للمالك بس', true); return; }
      whForm(whEd.getAttribute('data-wh-edit')); return;
    }
    if (e.target.closest('[data-act="expCatAdd"]')) {
      var ncEl = $('#expCatNew'); var ncName = ncEl ? String(ncEl.value || '').trim() : '';
      if (!ncName) { toast('اكتب اسم القسم', true); return; }
      var cats0 = GM.ensureExpCats(db);
      if (cats0.some(function (c) { return c.name === ncName; })) { toast('فيه قسم بنفس الاسم', true); return; }
      cats0.push({ id: GM.uid('ec'), name: ncName });
      GM.log(db, 'قسم مصروف جديد', ncName); save(); render(); toast('اتضاف قسم ' + ncName);
      return;
    }
    var ecEd = e.target.closest('[data-expcat-edit]');
    if (ecEd) {
      if (!isOwner()) { toast('تعديل الأقسام للمالك بس', true); return; }
      var cc = GM.expCat(db, ecEd.getAttribute('data-expcat-edit')); if (!cc) return;
      var oldName = cc.name;
      formModal('تعديل قسم', [{ name: 'name', label: 'اسم القسم', value: cc.name }], 'حفظ', function (d) {
        var nm2 = String(d.name || '').trim();
        if (!nm2) { toast('الاسم مطلوب', true); return false; }
        if (nm2 === oldName) { toast('الاسم زي ما هو'); return; }
        cc.name = nm2;
        /* مصاريف القسم اللي اتسجلت قبل كده بتاخد الاسم الجديد كمان — الاسم بس، مفيش أي مبلغ بيتلمس */
        (db.docs || []).forEach(function (d) { if (d.kind === 'expense' && d.cat === cc.id) d.catName = nm2; });
        GM.log(db, 'تغيير اسم قسم', oldName + ' ← ' + nm2); save(); render(); toast('اتغير الاسم');
      });
      return;
    }
    var ecDel = e.target.closest('[data-expcat-del]');
    if (ecDel) {
      if (!isOwner()) { toast('حذف الأقسام للمالك بس', true); return; }
      var delId = ecDel.getAttribute('data-expcat-del');
      var dc = GM.expCat(db, delId); if (!dc) return;
      var used = (db.docs || []).filter(function (d) { return d.kind === 'expense' && d.cat === delId && !d.reversed; }).length;
      confirmBox('حذف قسم', 'هيتشال قسم «' + dc.name + '» من القايمة.' + (used ? ' مصروفاته (' + used + ' مستند) هتفضل باسمها زي ما هي.' : ' مفيش مصروفات عليه.'), 'احذف', function () {
        var cats1 = GM.ensureExpCats(db);
        var keep = cats1.filter(function (c) { return c.id !== delId; });
        if (!keep.length) { toast('لازم يفضل قسم واحد على الأقل', true); return; }
        db.expCats = keep;
        /* المصروفات القديمة بتفضل باسم القسم اللي اتشال — مش بترجع «بدون قسم» */
        (db.docs || []).forEach(function (d) { if (d.kind === 'expense' && d.cat === delId) d.catName = d.catName || dc.name; });
        if (GM.settingsOf(db).lastExpCat === delId) GM.settingsOf(db).lastExpCat = keep[0].id;
        GM.log(db, 'حذف قسم مصروف', dc.name); save(); render(); toast('اتحذف');
      }, true);
      return;
    }
    if (e.target.closest('[data-act="pcReset"]')) {
      confirmBox('تصفير الحاسبة', 'هترجع الأرقام كلها صفر والنسب للافتراضي. متأكد؟', 'تصفير', function () { PC = null; GM.settingsOf(db).pc = null; save(); render(); toast('اتصفرت'); });
      return;
    }
    if (e.target.id === 'pmSave') {
      var st = GM.settingsOf(db);
      st.defaultPayMode = $('#pmDefault').value;
      st.autoAccount = $('#pmAcc').value;
      GM.log(db, 'إعداد الدفع', (st.defaultPayMode === 'cash' ? 'نقدي' : 'آجل') + ' — ' + (acc(st.autoAccount).name || ''));
      save(); toast('تم الحفظ'); render();
    }
  });

  document.addEventListener('click', async function (e) {
    var id = e.target.id;
    if (id === 'clSaveCfg') { CLOUD.setCfg($('#clUrl').value, $('#clKey').value); toast('تم حفظ إعدادات القاعدة'); render(); return; }
    if (id === 'clSync') { cloudSyncNow(); return; }
    if (id === 'clOut') { CLOUD.setSes(null); toast('تم الخروج من القاعدة'); render(); return; }
  });

  /* الرفع اليدوي: لو المزامنة مقفولة، تحذير واضح الأول إن الدفتر هيروح للسحابة */
  function cloudSyncNow() {
    if (typeof CLOUD === 'undefined' || !CLOUD) { toast('النسخة السحابية مش متاحة', true); return; }
    if (!syncOn()) {
      confirmBox('المزامنة مقفولة', 'المزامنة مقفولة على الجهاز ده. لو رفعت دلوقتي، الدفتر كله (بالأصناف والأرصدة والمستندات) هيتحفظ على السحابة على حسابك. تحب ترفع برضه؟',
        'ارفع رغم كده', function () { CLOUD.sync(true, true); }, true);
      return;
    }
    CLOUD.sync(true);
  }
  function editItem(id, forceCat) {
    if (!permCan(id ? 'edit' : 'add', 'item')) return toast(permWhy(id ? 'edit' : 'add', 'item'), true);
    var it0 = id ? db.items.find(function (i) { return i.id === id; }) : null;
    if (it0 && GM.isSet(it0)) return setForm(id);
    var it = it0 || { code: '', name: '', unit: '', buy: 0, price: 0, min: 0, cat: forceCat || 'product', types: [] };
    var hp = hidePrices();
    var cats = listOf('cats', db.items.map(function (i) { return i.catName; }));
    var units = listOf('units', db.items.map(function (i) { return i.unit; }));
    var types = (it.types || []).map(function (t) { return { name: t.name || '', price: Number(t.price) || 0 }; });
    var unitRows = (it.units || []).map(function (u) { return { name: u.name || '', per: Number(u.per) || 0, use: u.use || 'both' }; });
    var costRows = (it.costRows || []).map(function (r) { return { name: r.name || '', amount: Number(r.amount) || 0 }; });
    var settingsBox = '<div class="lvl-box" style="margin-top:8px"><b>إعدادات الصنف (كلها اختيارية)</b>' +
      '<div class="lvl-row"><span>مدة التوريد (أيام)</span><input id="itLead" type="number" min="0" step="1" value="' + (Number(it.lead) || '') + '" style="width:100px;padding:6px 8px;border:1px solid var(--border);border-radius:9px;font-family:inherit;font-size:13px"></div>' +
      '<div class="lvl-row"><span>الدفع</span><span style="display:flex;gap:6px"><select id="itTerms" style="padding:6px 8px;border:1px solid var(--border);border-radius:9px;font-family:inherit;font-size:13px;background:#fff">' +
      '<option value="">زي إعدادات الشركة</option><option value="cash"' + (it.terms === 'cash' ? ' selected' : '') + '>نقدي</option><option value="credit"' + (it.terms === 'credit' ? ' selected' : '') + '>آجل</option></select>' +
      '<input id="itDays" type="number" min="0" step="1" placeholder="أيام" value="' + (Number(it.termDays) || '') + '" style="width:70px;padding:6px 8px;border:1px solid var(--border);border-radius:9px;font-family:inherit;font-size:13px"></span></div>' +
      '<div class="lvl-row"><span>أقل كمية للطلب</span><input id="itMoq" type="number" min="0" step="0.01" value="' + (Number(it.moq) || '') + '" style="width:100px;padding:6px 8px;border:1px solid var(--border);border-radius:9px;font-family:inherit;font-size:13px"></div>' +
      '<div class="lvl-row"><span>نسبة الهالك %</span><input id="itWaste" type="number" min="0" step="0.01" value="' + (it.waste == null ? '' : it.waste) + '" style="width:100px;padding:6px 8px;border:1px solid var(--border);border-radius:9px;font-family:inherit;font-size:13px"></div>' +
      '<div class="lvl-row"><span>يظهر في فاتورة الضريبة</span><input id="itTax" type="checkbox"' + (it.tax ? ' checked' : '') + ' style="width:20px;height:20px"></div></div>' +
      (hp ? '' : '<div class="lvl-box" style="margin-top:8px"><b>مكونات التكلفة (لكل وحدة) — الاسم والمبلغ</b>' +
        '<div id="itCosts"></div><button class="btn ghost sm" id="itCostAdd" style="margin-top:8px">+ مكوّن</button>' +
        '<div class="lvl-row" style="border:0;padding-top:10px"><span>إجمالي مكونات التكلفة</span><b id="itCostSum">0</b></div>' +
        '<p class="muted" style="font-size:11px;margin:6px 0 0">دي تكلفتك إنت للصنف (مسبك، تشطيب، أجرة، دهان، تغليف، هالك...). رقم المخزون والربح بيفضل على FIFO زي ما هو، ولو الرقمين اختلفوا بنعرض الاتنين كل واحد باسمه.</p></div>');
    var vendors = (it.vendors || []).map(function (r) { return { partnerId: r.partnerId || '', price: Number(r.price) || 0 }; });
    var custs = (it.customers || []).map(function (r) { return { partnerId: r.partnerId || '', price: Number(r.price) || 0 }; });
    var suppOpts = db.partners.filter(function (p) { return p.kind === 'supplier'; });
    var custOpts = db.partners.filter(function (p) { return p.kind === 'customer'; });
    function pOpts(list, sel) { return '<option value="">— اختر —</option>' + list.map(function (p) { return '<option value="' + p.id + '"' + (p.id === sel ? ' selected' : '') + '>' + esc(p.name) + '</option>'; }).join(''); }
    var peopleBox = (hp ? '' : '<div class="lvl-box" style="margin-top:8px"><b>موردوه وأسعاره (لكل مورد سعره)</b>' +
      '<div id="itVend"></div><button class="btn ghost sm" id="itVendAdd" style="margin-top:8px">+ مورد</button></div>' +
      '<div class="lvl-box" style="margin-top:8px"><b>عملاؤه وأسعارهم (لكل عميل سعره)</b>' +
      '<div id="itCust"></div><button class="btn ghost sm" id="itCustAdd" style="margin-top:8px">+ عميل</button></div>');
    var html = '<label class="fld"><span>الاسم</span><input id="itName" value="' + esc(it.name || '') + '"></label>' +
      '<label class="fld"><span>الكود</span><input id="itCode" value="' + esc(it.code || '') + '"></label>' +
      '<label class="fld"><span>الوحدة الأساسية (المخزون بيتحسب بيها)</span><input id="itUnit" list="itUnitsL" value="' + esc(it.unit || '') + '"></label>' +
      '<datalist id="itUnitsL">' + units.map(function (u) { return '<option value="' + esc(u) + '"></option>'; }).join('') + '</datalist>' +
      '<div class="lvl-box" style="margin-top:8px"><b>وحدات تانية لنفس الصنف (بتشتري بوحدة وبتيبيع بوحدة)</b>' +
      '<div class="muted" style="font-size:11px;margin:0 0 5px">الاسم — الواحدة = كام من الأساسية — شراء ولا بيع</div>' +
      '<div id="itUnitsBox"></div>' + (isOwner() ? '<button class="btn ghost sm" id="itUnitAdd" style="margin-top:8px">+ وحدة</button>' : '') +
      '<p class="muted" style="font-size:11px;margin:8px 0 0">المخزون بيفضل رقم واحد بالوحدة الأساسية. «الواحدة = كام» يعني الوحدة الواحدة بتساوي كام من الوحدة الأساسية.</p></div>' +
      '<label class="fld"><span>التصنيف</span><input id="itCat" list="itCatsL" value="' + esc(it.catName || '') + '"></label>' +
      '<datalist id="itCatsL">' + cats.map(function (c) { return '<option value="' + esc(c) + '"></option>'; }).join('') + '</datalist>' +
      (hp ? '' : '<label class="fld"><span>سعر الشراء</span><input id="itBuy" type="number" step="0.01" value="' + moneyVal(it.buy) + '"></label>' +
        '<label class="fld"><span>سعر البيع</span><input id="itPrice" type="number" step="0.01" value="' + moneyVal(it.price) + '"></label>') +
      '<label class="fld"><span>حد التنبيه</span><input id="itMin" type="number" step="0.01" value="' + (Number(it.min) || 0) + '"></label>' +
      (hp ? '' : '<div class="lvl-box" style="margin-top:8px"><b>أنواع أو مقاسات بسعر مختلف (لو الصنف ليه)</b>' +
        '<div id="itTypes"></div><button class="btn ghost sm" id="itTypeAdd" style="margin-top:8px">+ نوع</button>' +
        '<p class="muted" style="font-size:11px;margin:8px 0 0">أسماء وأسعار بس — المخزون بيفضل رقم واحد للصنف.</p></div>') + settingsBox + peopleBox;
    openModal(id ? 'تعديل صنف' : 'صنف جديد', html, '<button class="btn ghost" data-close>إلغاء</button>' + (id ? '<button class="btn danger" id="itDel">حذف الصنف</button>' : '') + '<button class="btn primary" id="itSave">حفظ</button>', true);
    function drawTypes() {
      var box = $('#itTypes'); if (!box) return;
      box.innerHTML = '';
      types.forEach(function (t, i) {
        var row = el('div', 'lvl-row');
        row.innerHTML = '<input data-i="' + i + '" class="tn" placeholder="النوع" value="' + esc(t.name) + '" style="flex:1;min-width:0;padding:6px 8px;border:1px solid var(--border);border-radius:9px;font-family:inherit;font-size:13px">' +
          '<input data-i="' + i + '" class="tp" type="number" step="0.01" placeholder="السعر" value="' + (t.price ? moneyVal(t.price) : '') + '" style="width:105px;padding:6px 8px;border:1px solid var(--border);border-radius:9px;font-family:inherit;font-size:13px">' +
          '<button class="icon-btn" data-delt="' + i + '">&#10005;</button>';
        box.appendChild(row);
      });
      box.querySelectorAll('.tn').forEach(function (x) { x.oninput = function () { types[+x.dataset.i].name = x.value; }; });
      box.querySelectorAll('.tp').forEach(function (x) { x.oninput = function () { types[+x.dataset.i].price = moneyVal(x.value); }; });
      box.querySelectorAll('[data-delt]').forEach(function (b) { b.onclick = function () { types.splice(+b.dataset.delt, 1); drawTypes(); }; });
    }
    drawTypes();
    if ($('#itTypeAdd')) $('#itTypeAdd').onclick = function () { types.push({ name: '', price: 0 }); drawTypes(); };
    function drawUnits() {
      var box = $('#itUnitsBox'); if (!box) return;
      box.innerHTML = '';
      unitRows.forEach(function (u, i) {
        var row = el('div', 'lvl-row');
        row.innerHTML = '<input data-i="' + i + '" class="un" placeholder="اسم الوحدة (كيس، لفة، قطعة)" value="' + esc(u.name) + '" style="flex:1;min-width:0;padding:6px 8px;border:1px solid var(--border);border-radius:9px;font-family:inherit;font-size:13px">' +
          '<input data-i="' + i + '" class="up" type="number" min="0" step="0.0001" placeholder="الواحدة = كام" value="' + (u.per || '') + '" style="width:92px;padding:6px 8px;border:1px solid var(--border);border-radius:9px;font-family:inherit;font-size:13px">' +
          '<select data-i="' + i + '" class="uu" style="width:86px;padding:6px 8px;border:1px solid var(--border);border-radius:9px;font-family:inherit;font-size:13px;background:#fff">' +
          [['both', 'شراء وبيع'], ['buy', 'شراء'], ['sell', 'بيع']].map(function (o) { return '<option value="' + o[0] + '"' + (u.use === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' +
          '<button class="icon-btn" data-delu="' + i + '">&#10005;</button>';
        box.appendChild(row);
      });
      box.querySelectorAll('.un').forEach(function (x) { x.oninput = function () { unitRows[+x.dataset.i].name = x.value; }; });
      box.querySelectorAll('.up').forEach(function (x) { x.oninput = function () { unitRows[+x.dataset.i].per = Number(x.value) || 0; }; });
      box.querySelectorAll('.uu').forEach(function (x) { x.onchange = function () { unitRows[+x.dataset.i].use = x.value; }; });
      box.querySelectorAll('[data-delu]').forEach(function (b) { b.onclick = function () { unitRows.splice(+b.dataset.delu, 1); drawUnits(); }; });
    }
    drawUnits();
    if ($('#itUnitAdd')) $('#itUnitAdd').onclick = function () {
      if (!isOwner()) return toast('إضافة وحدة جديدة للمالك بس', true);
      unitRows.push({ name: '', per: 0, use: 'both' }); drawUnits();
    };
    function drawCosts() {
      var box = $('#itCosts'); if (!box) return;
      box.innerHTML = '';
      costRows.forEach(function (r, i) {
        var row = el('div', 'lvl-row');
        row.innerHTML = '<input data-i="' + i + '" class="cn" placeholder="اسم المكوّن" value="' + esc(r.name) + '" style="flex:1;min-width:0;padding:6px 8px;border:1px solid var(--border);border-radius:9px;font-family:inherit;font-size:13px">' +
          '<input data-i="' + i + '" class="ca" type="number" step="0.01" placeholder="المبلغ" value="' + (r.amount || '') + '" style="width:105px;padding:6px 8px;border:1px solid var(--border);border-radius:9px;font-family:inherit;font-size:13px">' +
          '<button class="icon-btn" data-delc="' + i + '">&#10005;</button>';
        box.appendChild(row);
      });
      box.querySelectorAll('.cn').forEach(function (x) { x.oninput = function () { costRows[+x.dataset.i].name = x.value; }; });
      box.querySelectorAll('.ca').forEach(function (x) { x.oninput = function () { costRows[+x.dataset.i].amount = Number(x.value) || 0; sumCosts(); }; });
      box.querySelectorAll('[data-delc]').forEach(function (b) { b.onclick = function () { costRows.splice(+b.dataset.delc, 1); drawCosts(); }; });
      sumCosts();
    }
    function sumCosts() {
      var el2 = $('#itCostSum'); if (el2) el2.textContent = GM.fmt(costRows.reduce(function (t, r) { return t + (Number(r.amount) || 0); }, 0));
    }
    drawCosts();
    if ($('#itCostAdd')) $('#itCostAdd').onclick = function () { costRows.push({ name: '', amount: 0 }); drawCosts(); };
    function drawPeople() {
      [['#itVend', vendors, suppOpts, 'data-delv'], ['#itCust', custs, custOpts, 'data-delk']].forEach(function (cfg) {
        var box = $(cfg[0]); if (!box) return;
        box.innerHTML = '';
        cfg[1].forEach(function (r, i) {
          var row = el('div', 'lvl-row');
          row.innerHTML = '<select data-i="' + i + '" class="' + (cfg[0] === '#itVend' ? 'pv' : 'pk') + '" style="flex:1;min-width:0;padding:6px 8px;border:1px solid var(--border);border-radius:9px;font-family:inherit;font-size:13px;background:#fff">' + pOpts(cfg[2], r.partnerId) + '</select>' +
            '<input data-i="' + i + '" class="' + (cfg[0] === '#itVend' ? 'pvp' : 'pkp') + '" type="number" step="0.01" placeholder="السعر" value="' + (r.price || '') + '" style="width:100px;padding:6px 8px;border:1px solid var(--border);border-radius:9px;font-family:inherit;font-size:13px">' +
            '<button class="icon-btn" ' + cfg[3] + '="' + i + '">&#10005;</button>';
          box.appendChild(row);
        });
        box.querySelectorAll('select').forEach(function (x) { x.onchange = function () { cfg[1][+x.dataset.i].partnerId = x.value; }; });
        box.querySelectorAll('input').forEach(function (x) { x.oninput = function () { cfg[1][+x.dataset.i].price = Number(x.value) || 0; }; });
        box.querySelectorAll('[' + cfg[3] + ']').forEach(function (b) { b.onclick = function () { cfg[1].splice(+b.getAttribute(cfg[3]), 1); drawPeople(); }; });
      });
    }
    drawPeople();
    var delBtn = $('#itDel');
    if (delBtn) delBtn.onclick = function () {
      var used = (db.moves || []).some(function (m) { return m.itemId === it.id; }) ||
        (db.docs || []).some(function (d) { return (d.lines || []).some(function (l) { return l.itemId === it.id; }); }) ||
        (db.items || []).some(function (x) { return (x.recipe || []).some(function (r) { return r.itemId === it.id; }); });
      if (used) return toast('الصنف ده عليه حركة أو داخل في طقم — مش بينفع يتمسح، عشان المستندات القديمة تفضل صح', true);
      confirmBox('حذف ' + it.name, 'الصنف هيتشال من القائمة نهائي. مفيش عليه أي حركة مخزون ولا مستندات، فمش هيأثر على أي رصيد.', 'حذف', function () {
        db.items = db.items.filter(function (x) { return x.id !== it.id; });
        GM.log(db, 'حذف صنف', it.name); save(); closeModal(); render(); toast('اتمسح ' + it.name);
      }, true);
    };
    if ($('#itVendAdd')) $('#itVendAdd').onclick = function () { vendors.push({ partnerId: '', price: 0 }); drawPeople(); };
    if ($('#itCustAdd')) $('#itCustAdd').onclick = function () { custs.push({ partnerId: '', price: 0 }); drawPeople(); };
    $('#itSave').onclick = function () {
      if (!permCan(id ? 'edit' : 'add', 'item')) return toast(permWhy(id ? 'edit' : 'add', 'item'), true);
      var nm = ($('#itName').value || '').trim();
      if (!nm) return toast('الاسم مطلوب', true);
      /* الوحدة مش إجبارية: لو مكتوبتش بناخد «قطعة» بدل ما نوقف المستخدم عند حقل شكلي */
      var patch = { code: ($('#itCode').value || '').trim(), name: nm, unit: ($('#itUnit').value || '').trim() || 'قطعة',
        catName: ($('#itCat').value || '').trim(), min: Number($('#itMin').value) || 0, cat: it.cat || forceCat || 'product' };
      if (!hp) {
        /* تقريب لأقرب قرش: مفيش 140.625 في دفتر فلوس */
        patch.buy = moneyVal($('#itBuy').value);
        patch.price = moneyVal($('#itPrice').value);
        patch.types = types.filter(function (t) { return String(t.name || '').trim(); }).map(function (t) { return { name: String(t.name).trim(), price: Number(t.price) || 0 }; });
        patch.costRows = costRows.filter(function (r) { return String(r.name || '').trim(); }).map(function (r) { return { name: String(r.name).trim(), amount: Number(r.amount) || 0 }; });
        patch.vendors = vendors.filter(function (r) { return r.partnerId; }).map(function (r) { return { partnerId: r.partnerId, price: Number(r.price) || 0 }; });
        patch.customers = custs.filter(function (r) { return r.partnerId; }).map(function (r) { return { partnerId: r.partnerId, price: Number(r.price) || 0 }; });
      }
      patch.units = unitRows.filter(function (u) { return String(u.name || '').trim() && Number(u.per) > 0; }).map(function (u) { return { name: String(u.name).trim(), per: Number(u.per) || 0, use: (u.use === 'buy' || u.use === 'sell') ? u.use : 'both' }; });
      patch.lead = Number($('#itLead').value) || 0;
      patch.terms = $('#itTerms').value || '';
      patch.termDays = Number($('#itDays').value) || 0;
      patch.moq = Number($('#itMoq').value) || 0;
      patch.waste = $('#itWaste').value === '' ? null : Number($('#itWaste').value) || 0;
      patch.tax = !!($('#itTax') && $('#itTax').checked);
      listOf('units', [patch.unit]); listOf('cats', [patch.catName]);
      if (id) { Object.assign(it, patch); GM.log(db, 'تعديل صنف', nm); }
      else { patch.id = GM.uid('i'); patch.cost = 0; db.items.push(patch); GM.log(db, 'إضافة صنف', nm); }
      save(); closeModal(); render(); toast('تم الحفظ');
    };
  }
  /* ---------- الطقم: مكونات وكميات، والسعر إما من المكونات أو ثابت ---------- */
  function setForm(id) {
    var it = id ? db.items.find(function (i) { return i.id === id; }) : { code: '', name: '', unit: 'طقم', min: 0, isSet: true, priceMode: 'components', recipe: [{ itemId: (db.items.filter(function (x) { return !x.isSet; })[0] || {}).id, qty: 1 }] };
    var comps = db.items.filter(function (x) { return !x.isSet; });
    if (!comps.length) return toast('لازم يكون فيه أصناف عادية الأول', true);
    var recipe = (it.recipe || []).slice();
    if (!recipe.length) recipe = [{ itemId: comps[0].id, qty: 1 }];
    function compOpts(sel) { return comps.map(function (c) { return '<option value="' + c.id + '"' + (c.id === sel ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join(''); }
    var html = '<label class="fld"><span>اسم الطقم</span><input id="stName" value="' + esc(it.name || '') + '"></label>' +
      '<label class="fld"><span>الكود</span><input id="stCode" value="' + esc(it.code || '') + '"></label>' +
      '<label class="fld"><span>طريقة السعر</span><select id="stMode">' +
      '<option value="components"' + (it.priceMode !== 'fixed' ? ' selected' : '') + '>يتحسب من سعر المكونات</option>' +
      '<option value="fixed"' + (it.priceMode === 'fixed' ? ' selected' : '') + '>سعر ثابت أحدده أنا</option></select></label>' +
      '<label class="fld"><span>سعر ثابت (لو اخترت ثابت)</span><input id="stPrice" type="number" step="0.01" value="' + (Number(it.price) || 0) + '"></label>' +
      '<div class="card-h" style="padding:0 0 6px"><h3 style="font-size:14px">المكونات</h3></div>' +
      '<div id="stRows"></div><button class="btn ghost sm" id="stAdd">+ مكون</button>' +
      '<div class="tot" style="position:static;margin-top:10px">سعر المكونات: <b id="stSum">0</b></div>';
    openModal(id ? 'تعديل طقم' : 'طقم جديد', html, '<button class="btn ghost" data-close>إلغاء</button><button class="btn primary" id="stSave">حفظ</button>', true);
    function draw() {
      var box = $('#stRows'); box.innerHTML = '';
      recipe.forEach(function (r, i) {
        var row = el('div', 'strow');
        row.innerHTML = '<label><span>المكوّن</span><select data-i="' + i + '" class="sc">' + compOpts(r.itemId) + '</select></label>' +
          '<label><span>الكمية في الطقم</span><input data-i="' + i + '" class="sq" type="number" min="0" step="0.01" value="' + (r.qty || 1) + '"></label>' +
          '<button class="icon-btn" data-delr="' + i + '" title="حذف المكون">&#10005;</button>';
        box.appendChild(row);
      });
      box.querySelectorAll('.sc').forEach(function (x) { x.onchange = function () { recipe[+x.dataset.i].itemId = x.value; draw(); }; });
      box.querySelectorAll('.sq').forEach(function (x) { x.onchange = function () { recipe[+x.dataset.i].qty = Number(x.value) || 0; draw(); }; });
      box.querySelectorAll('[data-delr]').forEach(function (b) { b.onclick = function () { if (recipe.length > 1) { recipe.splice(+b.dataset.delr, 1); draw(); } }; });
      var sum = recipe.reduce(function (t, r) { return t + (Number(r.qty) || 0) * GM.priceFor(db, r.itemId, '', 'sale'); }, 0);
      $('#stSum').textContent = GM.fmt(sum);
    }
    $('#stAdd').onclick = function () { recipe.push({ itemId: comps[0].id, qty: 1 }); draw(); };
    $('#stSave').onclick = function () {
      var nm = ($('#stName').value || '').trim();
      if (!nm) return toast('الاسم مطلوب', true);
      if (!recipe.length || recipe.some(function (r) { return !r.itemId || !(Number(r.qty) > 0); })) return toast('كل مكون لازم يكون له صنف وكمية أكبر من صفر', true);
      var patch = { code: ($('#stCode').value || '').trim(), name: nm, unit: 'طقم', isSet: true, recipe: recipe.map(function (r) { return { itemId: r.itemId, qty: Number(r.qty) }; }), priceMode: $('#stMode').value, price: Number($('#stPrice').value) || 0, cat: 'product' };
      if (id) { Object.assign(it, patch); GM.log(db, 'تعديل طقم', nm); }
      else { patch.id = GM.uid('i'); patch.cost = 0; db.items.push(patch); GM.log(db, 'إضافة طقم', nm); }
      save(); closeModal(); render(); toast('تم حفظ الطقم');
    };
    draw();
  }
  function openingForm(accId) {
    if (!db.accounts.length) return toast('أضف حساب أول', true);
    var fields = [];
    if (!accId) fields.push({ name: 'accountId', label: 'الحساب', type: 'select', options: accOptions() });
    else fields.push({ name: 'accountId', label: 'الحساب', type: 'select', options: accOptions(), value: accId });
    fields.push({ name: 'amount', label: 'المبلغ', type: 'number', step: '0.01' });
    fields.push({ name: 'date', label: 'التاريخ', type: 'date', value: GM.today() });
    fields.push({ name: 'note', label: 'ملاحظة (اختياري)' });
    formModal('رصيد افتتاحي', fields, 'تسجيل', function (d) {
      var r = act(function () { return GM.addOpening(db, d); });
      if (r && r.ok) toast('رصيد افتتاحي ' + r.ok.no);
    });
  }
  function ledgerModal(accId) {
    var a = acc(accId), rows = GM.accountLedger(db, accId), bal = GM.accountBalance(db, accId);
    var body = '<div class="tot" style="position:static;margin:0 0 10px">الرصيد الحالي: <b>' + money2(bal) + '</b></div>' +
      (rows.length ? '<table class="tbl"><thead><tr><th>التاريخ</th><th>المستند</th><th>البيان</th><th>المبلغ</th><th>الرصيد</th></tr></thead><tbody>' +
        rows.map(function (r) {
          var lbl = KIND[r.kind] ? KIND[r.kind].label : r.kind;
          var desc = r.kind === 'opening' ? 'رصيد افتتاحي' : (r.label || lbl);
          return '<tr><td>' + r.date + '</td><td class="mono">' + esc(r.no) + '</td><td>' + esc(desc) + '</td><td><b>' + money2(r.amount) + '</b></td><td>' + money2(r.balance) + '</td></tr>';
        }).join('') + '</tbody></table>' : '<p class="empty">مفيش حركات على الحساب.</p>');
    var ob = GM.openingFor(db, accId);
    var foot = '<button class="btn ghost" data-close>إغلاق</button>' + (ob ? '<button class="btn danger" id="lgRev">عكس الرصيد الافتتاحي</button>' : '') + '<button class="btn" id="lgOpen">رصيد افتتاحي</button>';
    openModal('كشف حساب ' + a.name, body, foot);
    if ($('#lgOpen')) $('#lgOpen').onclick = function () { closeModal(); openingForm(accId); };
    if ($('#lgRev')) $('#lgRev').onclick = function () { closeModal(); reverseAsk(ob.id); };
  }
  /* طرف مكتوب بالإيد في شاشة تحصيل/دفع: الدالة دي بتقرر بس — مفيش أي حاجة بتتكتب في الدفتر هنا.
     موجود = {id}، جديد = {create: الاسم} (بيتعمل جوّه الحفظ)، قريب = {near, typed}. */
  function partnerFromTyped(nm0, kind) {
    var nm = String(nm0 || '').trim();
    if (!nm) return null;
    var list = db.partners.filter(function (x) { return x.kind === kind; });
    var hit = list.filter(function (x) { return normAr(x.name) === normAr(nm); })[0];
    if (hit) return { id: hit.id };
    if (!isOwner()) return { error: '«' + nm + '» مش موجود — الإضافة للمالك بس' };
    if (nearOkName() === nm) return { create: nm };     /* الكاشير أكّد «لأ، اعمل جديد» */
    var near = nearName(list.map(function (x) { return x.name; }), nm);
    if (near) {
      var np = list.filter(function (x) { return x.name === near.name; })[0];
      return { near: { id: np.id, name: np.name }, typed: nm };
    }
    return { create: nm };
  }
  /* تأكيد «اعمل جديد» على الفورم نفسه: عمره ما بيعمل طرف، بيسمح للحفظ إنه يعمله */
  function nearOkName() { var f = $('#frm'); return f ? String(f.getAttribute('data-newok') || '') : ''; }
  function nearOkSet(nm) { var f = $('#frm'); if (f) f.setAttribute('data-newok', String(nm || '')); }
  /* الطرف الجديد بيتعمل جوّه الحفظ نفسه: لو المستند فشل بيتشال، ولو الفورم اتقفل مفيش حاجة بتتعمل */
  function partnerPending(res, kind, where) {
    if (!res || !res.create) return { id: '', done: function () { } };
    var p = { id: GM.uid('p'), kind: kind, name: res.create, phone: '' };
    db.partners.push(p);
    return {
      id: p.id,
      done: function (r) {
        if (r && r.error) {
          var ix = -1;
          for (var i = 0; i < db.partners.length; i++) { if (db.partners[i].id === p.id) { ix = i; break; } }
          if (ix >= 0) db.partners.splice(ix, 1);
          return;
        }
        GM.log(db, 'إضافة ' + (kind === 'supplier' ? 'مورد' : 'عميل') + ' من ' + where, p.name);
        nearOkSet('');
        save();
      }
    };
  }
  /* سؤال الاسم القريب جوه فورم التحصيل/الدفع: «أيوه اختاره» أو «لأ اعمل جديد» — مش رفض */
  function askNearInForm(near, nm, kind, where) {
    var f = $('#frm'); if (!f) return;
    var box = $('#frmNear');
    if (!box) { box = document.createElement('div'); box.id = 'frmNear'; box.style.margin = '4px 0 8px'; f.appendChild(box); }
    box.innerHTML = '<div style="border:1px solid var(--note-bd);background:var(--note-bg-2);border-radius:9px;padding:8px 10px;font-size:12px">' +
      'فيه بالفعل «' + esc(near.name) + '» قريب من «' + esc(nm) + '» — تقصده؟' +
      '<div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap">' +
      '<button type="button" class="btn sm primary" id="frmNearUse">أيوه، اختار «' + esc(near.name) + '»</button>' +
      '<button type="button" class="btn sm ghost" id="frmNearNew">لأ، اعمل جديد «' + esc(nm) + '»</button></div></div>';
    /* السؤال بيتحط آخر الفورم — لازم يتشال قدام عين اللي بيدوس «تسجيل» مش يفضل تحت */
    try { box.scrollIntoView({ block: 'nearest' }); } catch (e) { }
    $('#frmNearUse').onclick = function () {
      var sel = $('#frm [name="partnerId"]'); if (sel) sel.value = near.id;
      var t = $('#frm [name="partnerNew"]'); if (t) t.value = '';
      nearOkSet('');
      box.innerHTML = '';
      var ok = $('#fOk'); if (ok) ok.click();
    };
    $('#frmNearNew').onclick = function () {
      /* مفيش طرف بيتعمل هنا: بنقول للحفظ إن الاسم ده جديد، والطرف بيتعمل وقت الحفظ بس */
      nearOkSet(nm);
      var t = $('#frm [name="partnerNew"]'); if (t) t.value = nm;
      box.innerHTML = '';
      var ok = $('#fOk'); if (ok) ok.click();
    };
  }
  function collectForm(partnerId, suggested, ref) {
    if (!permCan('add', 'collection')) return toast(permWhy('add', 'collection'), true);
    if (!db.partners.some(function (p) { return p.kind === 'customer'; }) && !isOwner()) return toast('مفيش عميل مسجّل — أضف عميل من شاشة العملاء الأول، وبعدين اعمل العرض');
    formModal('تحصيل من عميل', [
      { name: 'partnerId', label: 'العميل', type: 'select', options: custOptions(), value: partnerId || (custOptions()[0] || {}).value },
      { name: 'amount', label: 'المبلغ', type: 'number', step: '0.01', value: suggested || '' },
      { name: 'accountId', label: 'يُودع في', type: 'select', options: accOptions() },
      { name: 'date', label: 'التاريخ', type: 'date', value: GM.today() },
      { name: 'ref', label: 'مرجع / ملاحظة', value: ref || '' },
      { name: 'advance', label: 'نوع الحركة', type: 'select', options: [{ value: '', label: 'تحصيل على المديونية' }, { value: '1', label: 'دفعة مقدمة (أكبر من المديونية)' }] }
    ].concat(isOwner() ? [{ name: 'partnerNew', label: 'أو عميل جديد (اكتب اسمه هنا)' }] : []), 'تسجيل', function (d) {
      if (!permCan('add', 'collection')) return toast(permWhy('add', 'collection'), true);
      var pidN = partnerFromTyped(d.partnerNew, 'customer');
      if (pidN && pidN.error) return toast(pidN.error, true);
      if (pidN && pidN.near) { askNearInForm(pidN.near, pidN.typed, 'customer', 'التحصيل'); return false; }
      if (pidN && pidN.id) d.partnerId = pidN.id;
      if (!(Number(d.amount) > 0)) return toast('المبلغ لازم أكبر من صفر', true);
      var r = act(function () {
        var pend = partnerPending(pidN, 'customer', 'التحصيل');
        var res = GM.addReceipt(db, { partnerId: pend.id || d.partnerId, amount: d.amount, accountId: d.accountId, date: d.date, ref: d.ref, advance: d.advance === '1' });
        pend.done(res);
        return res;
      });
      if (r) toast('تم تسجيل التحصيل');
    });
    showDebtNote('partnerId', 'receipt');
  }
  /* المديونية جنب اسم الطرف قبل ما الكاشير يقبض — عشان مايقبضش أكتر من اللي عليه بالغلط */
  function showDebtNote(fieldName, kind) {
    var sel = $('#frm') ? $('#frm [name="' + fieldName + '"]') : null;
    if (!sel || !sel.closest) return;
    var note = document.createElement('p');
    note.className = 'muted';
    note.style.cssText = 'font-size:12px;margin:-4px 0 8px';
    sel.closest('.fld').insertAdjacentElement('afterend', note);
    function draw() {
      var b = GM.partnerBalance(db, sel.value);
      var due = kind === 'receipt' ? (b > 0 ? b : 0) : (b < 0 ? -b : 0);
      note.textContent = (kind === 'receipt' ? 'المديونية الحالية: ' : 'المستحق له: ') + GM.money(due) + (due <= 0 ? ' — مفيش مديونية، أي مبلغ هيتسجل دفعة مقدمة' : '');
    }
    sel.addEventListener('change', draw);
    draw();
  }
  function payForm() {
    if (!permCan('add', 'supplierPayment')) return toast(permWhy('add', 'supplierPayment'), true);
    if (!db.partners.some(function (p) { return p.kind === 'supplier'; }) && !isOwner()) return toast('أضف مورد أول', true);
    formModal('دفعة لمورد', [
      { name: 'partnerId', label: 'المورد', type: 'select', options: suppOptions() },
      { name: 'amount', label: 'المبلغ', type: 'number', step: '0.01' },
      { name: 'accountId', label: 'يُخصم من', type: 'select', options: accOptions() },
      { name: 'date', label: 'التاريخ', type: 'date', value: GM.today() },
      { name: 'ref', label: 'مرجع / ملاحظة' },
      { name: 'advance', label: 'نوع الحركة', type: 'select', options: [{ value: '', label: 'دفعة على المستحق' }, { value: '1', label: 'دفعة مقدمة (أكبر من المستحق)' }] }
    ].concat(isOwner() ? [{ name: 'partnerNew', label: 'أو مورد جديد (اكتب اسمه هنا)' }] : []), 'تسجيل', function (d) {
      if (!permCan('add', 'supplierPayment')) { toast(permWhy('add', 'supplierPayment'), true); return false; }
      var pidP = partnerFromTyped(d.partnerNew, 'supplier');
      if (pidP && pidP.error) return toast(pidP.error, true);
      if (pidP && pidP.near) { askNearInForm(pidP.near, pidP.typed, 'supplier', 'الدفع'); return false; }
      if (pidP && pidP.id) d.partnerId = pidP.id;
      if (!(Number(d.amount) > 0)) return toast('المبلغ لازم أكبر من صفر', true);
      var r = act(function () {
        var pendP = partnerPending(pidP, 'supplier', 'الدفع');
        var resP = GM.addPayment(db, { partnerId: pendP.id || d.partnerId, amount: d.amount, accountId: d.accountId, date: d.date, ref: d.ref, advance: d.advance === '1' });
        pendP.done(resP);
        return resP;
      });
      if (r) toast('تم تسجيل الدفعة');
    });
    showDebtNote('partnerId', 'payment');
  }
  function expenseForm() {
    if (!permCan('add', 'expense')) return toast(permWhy('add', 'expense'), true);
    var cats = GM.ensureExpCats(db);
    var st = GM.settingsOf(db);
    var last = st.lastExpCat && cats.some(function (c) { return c.id === st.lastExpCat; }) ? st.lastExpCat : (cats[0] || {}).id || '';
    formModal('مصروف', [
      { name: 'note', label: 'البيان' },
      { name: 'amount', label: 'المبلغ', type: 'number', step: '0.01' },
      { name: 'cat', label: 'القسم', type: 'select', value: last, options: cats.map(function (c) { return { value: c.id, label: c.name }; }) },
      { name: 'catNew', label: 'أو قسم جديد (اكتب اسمه هنا)' },
      { name: 'accountId', label: 'يُخصم من', type: 'select', options: accOptions() },
      { name: 'date', label: 'التاريخ', type: 'date', value: GM.today() }
    ], 'تسجيل', function (d) {
      /* الحارس جوّه الحفظ كمان: ممكن الفورم يفتح والصلاحية تتلغى قبل ما يدوس تسجيل */
      if (!permCan('add', 'expense')) { toast(permWhy('add', 'expense'), true); return false; }
      if (!(Number(d.amount) > 0)) return toast('المبلغ لازم أكبر من صفر', true);
      var catId = d.cat;
      if (String(d.catNew || '').trim()) {
        var nm = String(d.catNew).trim();
        var found = GM.ensureExpCats(db).filter(function (c) { return c.name === nm; })[0];
        if (found) catId = found.id;
        else { var nc = { id: GM.uid('ec'), name: nm }; GM.ensureExpCats(db).push(nc); catId = nc.id; }
      }
      if (!catId) return toast('اختار قسم للمصروف', true);
      d.cat = catId;
      GM.settingsOf(db).lastExpCat = catId;
      act(function () { return GM.addExpense(db, d); }); toast('تم تسجيل المصروف — ' + ((GM.expCat(db, catId) || {}).name || ''));
    });
  }

  function seedDemo() {
    db = GM.emptyDB();
    if (db.accounts && db.accounts[0]) db.accounts[0].opening = 60000;
    db.items.push({ id: 'i1', code: 'DEMO-1', name: 'منتج تجريبي ١', unit: 'قطعة', price: 300, min: 20, cost: 0 });
    db.items.push({ id: 'i2', code: 'DEMO-2', name: 'منتج تجريبي ٢', unit: 'قطعة', price: 250, min: 20, cost: 0 });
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

  /* ---------- Base44 parity screens ---------- */
  function pageHead(title, sub, actions) {
    return '<div class="page-head"><div><h1>' + title + '</h1>' + (sub ? '<p class="muted">' + sub + '</p>' : '') + '</div><div class="qa">' + (actions || '') + '</div></div>';
  }
  function cardTable(head, rows, empty) {
    return '<div class="card">' + (rows.length
      ? '<table class="tbl"><thead><tr>' + head.map(function (h) { return '<th>' + h + '</th>'; }).join('') + '</tr></thead><tbody>' + rows.join('') + '</tbody></table>'
      : '<p class="empty">' + empty + '</p>') + '</div>';
  }
  /* قايمة مستندات. moneyIdx = أرقام الأعمدة اللي فيها فلوس: دور «من غير أسعار»
     مابيشوفش العمود خالص — لا رقم ولا مجموع. */
  function splitCells(html) {
    var parts = String(html || '').split('</td>'), out = [];
    parts.forEach(function (p, i) {
      if (i === parts.length - 1) { if (p.trim()) out.push(p); return; }
      out.push(p + '</td>');
    });
    return out;
  }
  function docTable(kind, head, cols, emptyMsg, moneyIdx) {
    var docs = db.docs.filter(function (d) { return d.kind === kind; });
    var drop = hidePrices() ? (moneyIdx || []) : [];
    var H = head.filter(function (_, i) { return drop.indexOf(i) < 0; });
    var rows = docs.slice().reverse().map(function (d) {
      var cells = splitCells(cols(d)).filter(function (_, i) { return drop.indexOf(i + 2) < 0; }).join('');
      return '<tr><td class="mono">' + esc(d.no) + '</td><td class="date">' + dmy(d.date) + '</td>' + cells +
        '<td class="row-act"><button class="btn sm primary only-mobile" data-view="' + d.id + '">إجراءات</button><span class="desk-only">' +
        '<button class="btn sm ghost" data-view="' + d.id + '">تفاصيل</button>' +
        '<button class="btn sm ghost" data-print="' + d.id + '">طباعة</button>' +
        (d.reversed ? '<span class="pill rev">معكوس</span>' : revBtn(d)) + '</span></td></tr>';
    });
    return cardTable(H, rows, emptyMsg || 'مفيش مستندات.');
  }
  function pname(id) { var p = partner(id); return p ? esc(p.name) : '—'; }

  R.grn = function () {
    return pageHead('إذن استلام البضاعة', 'كل استلام بيرفع المخزون') +
      docTable('grn', ['الرقم', 'التاريخ', 'المورد', 'أمر الشراء', 'الإجمالي', ''], function (d) {
        return '<td>' + pname(d.partnerId) + '</td><td class="mono desk-only">' + esc(d.ref || '—') + '</td><td><b>' + GM.fmt(GM.docTotal(d)) + '</b></td>';
      }, 'مفيش أذون استلام. الاستلام بيتعمل من أوامر الشراء.', [4]);
  };
  R.deliveries = function () {
    return pageHead('التسليمات', 'كل تسليم بيخصم من المخزون') +
      docTable('delivery', ['الرقم', 'التاريخ', 'العميل', 'أمر البيع', 'الإجمالي', ''], function (d) {
        return '<td>' + pname(d.partnerId) + '</td><td class="mono desk-only">' + esc(d.ref || '—') + '</td><td><b>' + GM.fmt(GM.docTotal(d)) + '</b></td>';
      }, 'مفيش تسليمات. التسليم بيتعمل من أوامر البيع.', [4]);
  };
  R.movements = function () {
    var ms = db.moves.slice().reverse().slice(0, 300);
    var rows = ms.map(function (m) {
      var it = item(m.itemId);
      return '<tr><td class="mono">' + esc(m.date) + '</td><td>' + esc(it ? it.name : '—') + '</td><td>' + esc(whName(m.whId)) + '</td>' +
        '<td>' + esc(GM.kindAr(m.kind) || m.kind || '') + '</td><td class="' + (m.qty < 0 ? 'neg' : '') + '">' + GM.fmt(m.qty) + '</td>' +
        '<td class="mono">' + esc(m.docNo || '—') + '</td></tr>';
    });
    return pageHead('الأرصدة والحركات', db.moves.length + ' حركة مخزون') +
      cardTable(['التاريخ', 'الصنف', 'المخزن', 'الحركة', 'الكمية', 'المستند'], rows, 'مفيش حركات مخزون.');
  };
  /* ---------- نقل بضاعة بين شركتين: بتكلفتها، ومن غير أي ربح ---------- */
  function cxBook(id) { return id === coActive() ? db : readBook(id); }
  function cxSaveBooks(srcId, dstId, srcDb, dstDb) {
    var act = coActive(), okAll = true;
    if (srcId === act) { db = srcDb; saveLocal(); } else { okAll = writeBook(srcId, srcDb) && okAll; }
    if (dstId === act) { db = dstDb; saveLocal(); } else { okAll = writeBook(dstId, dstDb) && okAll; }
    return okAll;
  }
  function cxApply(data) {
    var srcId = data.fromId, dstId = data.toId;
    if (!srcId || !dstId) return { error: 'اختار الشركتين' };
    if (srcId === dstId) return { error: 'الشركة اللي بتطلع منها هي نفسها اللي بتدخل فيها' };
    var srcDb = cxBook(srcId), dstDb = cxBook(dstId);
    if (!srcDb || !dstDb) return { error: 'مقدرتش أقرا دفتر إحدى الشركتين على الجهاز' };
    var before = { src: GM.stockValue(srcDb), dst: GM.stockValue(dstDb) };
    var r = GM.crossTransfer(srcDb, dstDb, { itemId: data.itemId, qty: Number(data.qty) || 0, date: data.date, note: data.note, fromId: srcId, toId: dstId });
    if (r.error) return r;
    if (!cxSaveBooks(srcId, dstId, srcDb, dstDb)) return { error: 'تعذر الحفظ على الجهاز' };
    return { ok: r.ok, before: before, after: { src: r.ok.srcValueAfter, dst: r.ok.dstValueAfter } };
  }
  function cxForm() {
    var cos = myCompanies();
    if (cos.length < 2) return toast('محتاج شركتين على الأقل', true);
    var opts = function (sel) { return cos.map(function (c) { return '<option value="' + c.id + '"' + (c.id === sel ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join(''); };
    var itemsOf = function (id) {
      var b = cxBook(id) || { items: [] };
      /* بنوري المتاح جنب الرصيد: الكمية المحجوزة لأوامر بيع مفتوحة مش بتنقل */
      return (b.items || []).map(function (i) {
        var have = GM.physical(b, i.id), av = GM.available(b, i.id);
        return '<option value="' + i.id + '">' + esc(i.name) + ' — رصيد ' + GM.fmt(have) + ' ' + esc(i.unit || '') +
          (av < have - 1e-9 ? ' (المتاح ' + GM.fmt(av) + ')' : '') + '</option>';
      }).join('');
    };
    var html = '<label class="fld"><span>من شركة (بتطلع منها)</span><select id="cxFrom">' + opts(cos[0].id) + '</select></label>' +
      '<label class="fld"><span>إلى شركة (بتدخل فيها)</span><select id="cxTo">' + opts(cos[1].id) + '</select></label>' +
      '<label class="fld"><span>الصنف</span><select id="cxItem">' + itemsOf(cos[0].id) + '</select></label>' +
      '<label class="fld"><span>الكمية</span><input id="cxQty" type="number" min="0" step="0.01" value="1"></label>' +
      '<label class="fld"><span>التاريخ</span><input id="cxDate" type="date" value="' + GM.today() + '"></label>' +
      '<label class="fld"><span>ملاحظة</span><input id="cxNote" placeholder="مثال: أواني رايحة تتجمّع حوامل"></label>' +
      '<p class="muted" style="font-size:11.5px;line-height:1.7;margin:6px 0 0">البضاعة بتطلع بتكلفتها من لوطات المخزون وبتدخل الشركة التانية بنفس التكلفة. مفيش ربح ولا خسارة في أي شركة، ومجموع قيمة المخزون للشركتين بيفضل زي ما هو.</p>';
    openModal('نقل بضاعة بين شركتين', html, '<button class="btn ghost" data-close>إلغاء</button><button class="btn primary" id="cxOk">التالي</button>');
    $('#cxFrom').onchange = function () { $('#cxItem').innerHTML = itemsOf($('#cxFrom').value); };
    $('#cxOk').onclick = function () {
      var srcId = $('#cxFrom').value, dstId = $('#cxTo').value, itemId = $('#cxItem').value, qty = Number($('#cxQty').value) || 0;
      var dateV = $('#cxDate').value || GM.today(), noteV = $('#cxNote').value || '';
      if (srcId === dstId) return toast('اختار شركتين مختلفتين', true);
      if (!(qty > 0)) return toast('الكمية لازم أكبر من صفر', true);
      var srcDb = cxBook(srcId);
      var fp = GM.fifoPortions(srcDb, itemId, qty);
      var it = (srcDb.items || []).filter(function (x) { return x.id === itemId; })[0] || {};
      var dstItem = ((cxBook(dstId) || {}).items || []).filter(function (x) { return x.name === it.name; })[0];
      var msg = GM.fmt(qty) + ' ' + (it.unit || '') + ' من «' + it.name + '» من ' + coName(srcId) + ' لـ ' + coName(dstId) +
        '. تكلفتها من المخزون ' + GM.money(fp.total) + ' (المتوسط ' + GM.fmt(qty ? fp.total / qty : 0) + ' للوحدة).' +
        (dstItem ? '' : ' الصنف هيتضاف في الشركة التانية من غير أسعار — إنت اللي تكتبها.') +
        ' مفيش ربح في أي شركة، ومجموع قيمة المخزون للشركتين مش هيتغير.';
      closeModal();
      confirmBox('تأكيد النقل', msg, 'انقل', function () {
        var r = cxApply({ fromId: srcId, toId: dstId, itemId: itemId, qty: qty, date: dateV, note: noteV });
        if (r.error) { toast(r.error, true); return; }
        render();
        toast('اتنقلت ' + GM.fmt(qty) + ' — ' + r.ok.out.no + ' / ' + r.ok.in.no + ' بتكلفة ' + GM.money(r.ok.totalCost));
      });
    };
  }
  R.crossco = function () {
    var hp = hidePrices();
    var cos = myCompanies();
    var act = coActive();
    var vals = cos.map(function (c) {
      var b = cxBook(c.id);
      return { c: c, v: b ? GM.stockValue(b) : null };
    });
    var tot = vals.reduce(function (s, x) { return s + (x.v || 0); }, 0);
    var list = (db.docs || []).filter(function (d) { return d.kind === 'cxout' || d.kind === 'cxin'; }).slice().reverse();
    var rows = list.map(function (d) {
      var out = d.kind === 'cxout';
      var other = coName(out ? d.toCo : d.fromCo) || '—';
      return '<tr><td class="mono">' + esc(d.no) + '</td><td>' + dmy(d.date) + '</td>' +
        '<td>' + (out ? 'رايحة لـ ' + esc(other) : 'جاية من ' + esc(other)) + '</td>' +
        '<td>' + esc(d.itemName || '') + '</td><td>' + GM.fmt(d.qty) + '</td>' +
        (hp ? '' : '<td>' + GM.fmt(d.total) + '</td>') + '</tr>';
    });
    var head = '<div class="page-head"><div><h1>نقل بضاعة بين الشركات</h1><p class="muted">بضاعة بتطلع من شركة وتدخل شركة تانية بتكلفتها. مستند في كل شركة، والتكلفة مكتوبة عليه، ومفيش ربح ولا خسارة في النقل.</p></div>' +
      '<div class="qa"><button class="btn primary" data-act="cxNew">+ نقل بين شركتين</button></div></div>';
    if (cos.length < 2) return head + '<div class="card"><p class="empty">محتاج شركتين على الأقل عشان تنقل بينهم. ضيف شركة من شاشة «الشركات».</p></div>';
    var valsTable = '<div class="card"><div class="card-h"><h3>قيمة مخزون كل شركة</h3><span class="muted" style="font-size:11.5px">المجموع ثابت وقت النقل</span></div>' +
      '<div class="tblwrap"><table class="tbl"><thead><tr><th>الشركة</th><th>قيمة المخزون</th></tr></thead><tbody>' +
      vals.map(function (x) { return '<tr><td>' + esc(x.c.name) + (x.c.id === act ? ' <span class="pill">مفتوحة</span>' : '') + '</td><td>' + (hp ? '•••' : (x.v == null ? 'مقدرتش أقراها' : GM.fmt(x.v))) + '</td></tr>'; }).join('') +
      (hp ? '' : '<tr style="border-top:2px solid var(--border)"><td><b>المجموع</b></td><td><b>' + GM.fmt(tot) + '</b></td></tr>') +
      '</tbody></table></div></div>';
    return head + valsTable +
      '<div class="card"><div class="card-h"><h3>الحركات بين الشركات</h3></div>' +
      (list.length ? '<div class="tblwrap"><table class="tbl"><thead><tr><th>الرقم</th><th>التاريخ</th><th>الاتجاه</th><th>الصنف</th><th>الكمية</th>' + (hp ? '' : '<th>التكلفة</th>') + '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>'
        : '<p class="empty">مفيش نقل بين الشركات لسه.</p>') + '</div>';
  };

  /* ---------- مخزون عند الغير: بضاعته اللي في مصنع تاني ---------- */
  function whOther(w) { return !!(w && w.kind === 'other'); }
  function whKindName(w) { return whOther(w) ? ('عند الغير' + (w.party ? ' — ' + w.party : '')) : 'مخزني'; }
  function otherWhs() { return (db.whs || []).filter(whOther); }
  function otherStockRows() {
    var rows = [];
    otherWhs().forEach(function (w) {
      db.items.forEach(function (it) {
        var q = GM.physical(db, it.id, w.id);
        if (!q) return;
        var ms = db.moves.filter(function (m) { return m.itemId === it.id && m.whId === w.id; });
        rows.push({ wh: w, item: it, qty: q, value: GM.whValueFor(db, it.id, w.id), last: ms.length ? ms[ms.length - 1].date : '' });
      });
    });
    return rows;
  }
  function otherStockValue() { return otherStockRows().reduce(function (s, r) { return s + r.value; }, 0); }

  /* مخزن جديد أو تعديل مخزن: الاسم، والنوع (مخزني / عند الغير)، واسم الجهة */
  function whForm(id, forceOther) {
    if (!id && !isOwner()) return toast('إضافة مخازن للمالك بس', true);
    var w = id ? (db.whs || []).filter(function (x) { return x.id === id; })[0] : null;
    formModal(w ? 'تعديل مخزن' : 'مخزن جديد', [
      { name: 'name', label: 'اسم المخزن', value: w ? w.name : '' },
      { name: 'kind', label: 'النوع', type: 'select', value: (w ? (w.kind || 'store') : (forceOther ? 'other' : 'store')), options: [{ value: 'store', label: 'مخزني' }, { value: 'other', label: 'عند الغير (بضاعة عند مصنع أو جهة)' }] },
      { name: 'party', label: 'اسم الجهة (لو عند الغير)', value: w ? (w.party || '') : '' }
    ], 'حفظ', function (d) {
      var nm = String(d.name || '').trim();
      if (!nm) return toast('الاسم مطلوب', true);
      var kind = d.kind === 'other' ? 'other' : 'store';
      var party = String(d.party || '').trim();
      if (w) {
        w.name = nm; w.kind = kind; w.party = party;
        GM.log(db, 'تعديل مخزن', nm + ' — ' + (kind === 'other' ? 'عند الغير' : 'مخزني'));
        save(); render(); toast('اتحفظ');
      } else {
        db.whs.push({ id: GM.uid('w'), name: nm, kind: kind, party: party });
        GM.log(db, 'إضافة مخزن', nm + (kind === 'other' ? ' — عند الغير' : ''));
        save(); render(); toast('اتضاف ' + nm);
      }
    });
  }

  R.otherstock = function () {
    var hp = hidePrices();
    var rows = otherStockRows();
    var ext = otherWhs();
    var totalQty = rows.reduce(function (s, r) { return s + r.qty; }, 0);
    var totalVal = rows.reduce(function (s, r) { return s + r.value; }, 0);
    var head = '<div class="page-head"><div><h1>مخزون عند الغير</h1><p class="muted">بضاعة ملكك بس مش في مخزنك — عند مصنع أو جهة بتشتغل معاها. الكمية بتتنقل من مخزنك بتحويل، والقيمة بتفضل في فلوسك.</p></div>' +
      '<div class="qa"><button class="btn primary" data-act="newOtherWh">+ جهة عندها بضاعة</button><button class="btn" data-go="#/transfer">تحويل من مخزني</button></div></div>';
    if (!ext.length) {
      return head + '<div class="card"><p class="empty">مفيش حاجة عند الغير دلوقتي. لو عندك بضاعة في مصنع تاني، اضغط «+ جهة عندها بضاعة» وسمّيها، وبعدها حوّل لها اللي إنت باعته.</p></div>';
    }
    var partyBlocks = ext.map(function (w) {
      var pr = rows.filter(function (r) { return r.wh.id === w.id; });
      var pv = pr.reduce(function (s, r) { return s + r.value; }, 0);
      var body = pr.length ? '<div class="tblwrap"><table class="tbl"><thead><tr><th>الصنف</th><th>الكمية</th><th>الوحدة</th>' + (hp ? '' : '<th>القيمة (FIFO)</th>') + '<th>آخر حركة</th></tr></thead><tbody>' +
        pr.map(function (r) {
          return '<tr><td><b>' + esc(r.item.name) + '</b></td><td>' + GM.fmt(r.qty) + '</td><td>' + esc(r.item.unit || '') + '</td>' +
            (hp ? '' : '<td>' + GM.fmt(r.value) + '</td>') + '<td class="muted" style="font-size:11.5px">' + esc(r.last || '—') + '</td></tr>';
        }).join('') + '</tbody></table></div>'
        : '<p class="muted" style="padding:0 16px 12px;margin:0">مفيش بضاعة عند الجهة دي دلوقتي.</p>';
      return '<div class="card"><div class="card-h"><h3>' + esc(w.party || w.name) + '</h3><span class="muted" style="font-size:11.5px">' + (hp ? '' : 'القيمة: ' + GM.fmt(pv) + ' ج.م') + '</span></div>' +
        body + '<div class="qa wrap" style="padding:0 16px 12px"><button class="btn sm" data-go="#/transfer">حوّل بضاعة للجهة دي</button></div></div>';
    }).join('');
    var note = '<div class="card"><div class="card-h"><h3>الخلاصة</h3></div><div style="padding:4px 16px 14px">' +
      '<p class="muted" style="line-height:1.8;margin:0">' + rows.length + ' سطر عند ' + ext.length + ' جهة — إجمالي الكمية ' + GM.fmt(totalQty) +
      (hp ? '' : ' — القيمة ' + GM.fmt(totalVal) + ' ج.م، ودي داخلة في قيمة مخزونك الكلية لأنها لسه ملكك') +
      '. عشان ترجّعها لمخزنك، اعمل تحويل من الجهة دي للمخزن — مش بتتعدل بإيد.</p></div></div>';
    return head + note + partyBlocks;
  };

  R.warehouses = function () {
    var hp = hidePrices();
    var rows = db.whs.map(function (w) {
      var v = GM.whValue(db, w.id);
      var lines = db.items.filter(function (i) { return GM.physical(db, i.id, w.id) !== 0; }).length;
      return '<tr><td><b>' + esc(w.name) + '</b><div class="muted" style="font-size:11px">' + esc(whKindName(w)) + '</div></td><td>' + lines + ' صنف</td><td>' + (hp ? '•••' : GM.fmt(v)) + '</td>' +
        /* صف المخزن: «حذف» للمالك بس — مفيش «تعديل» على الصف */
        '<td class="row-act">' + (hp ? '' : '<button class="btn sm ghost" data-trace="whvalue" data-trace-id="' + w.id + '">منين؟</button>') +
          (isOwner() ? '<button class="btn sm ghost" data-wh-edit="' + w.id + '">تعديل</button>' +
            '<button class="btn sm ghost" data-wh-del="' + w.id + '">حذف</button>' : '') + '</td></tr>';
    });
    var tot = db.whs.reduce(function (s, w) { return s + GM.whValue(db, w.id); }, 0);
    var oth = otherStockValue();
    return pageHead('المخازن', db.whs.length + ' مخزن', (isOwner() ? '<button class="btn primary" data-act="newWh">+ مخزن</button>' : '')) +
      cardTable(['المخزن', 'أصناف فيها رصيد', 'قيمة المخزون', ''], rows, 'مفيش مخازن.') +
      (hp ? '' : '<p class="muted" style="font-size:12px;margin:10px 0 0;line-height:1.7">إجمالي قيمة المخزون ' + GM.fmt(tot) + ' ج.م — منها ' + GM.fmt(oth) + ' ج.م عند الغير، و' + GM.fmt(tot - oth) + ' ج.م في مخازنك.</p>');
  };
  R.transfer = function () {
    return pageHead('تحويل بين المخازن', '', '<button class="btn primary" data-act="newTransfer">+ تحويل</button>') +
      docTable('transfer', ['الرقم', 'التاريخ', 'من', 'إلى', ''], function (d) {
        return '<td>' + esc(whName(d.fromWh)) + '</td><td>' + esc(whName(d.toWh)) + '</td>';
      }, 'مفيش تحويلات.');
  };
  /* ---------- الجرد: الشاشة مربوطة بموديول STOCKTAKE ----------
     جلسة جرد (مفتوحة) → عدّ بند بند → اعتماد بينتج مستند وحركات → عكس لو غلط.
     مفيش مسح ومفيش تعديل على مستند معتمد. */
  function adoptStockBook(nb) {
    if (!nb) return;
    Object.keys(nb).forEach(function (k) { db[k] = nb[k]; });
  }
  function stAct(fn, okMsg) {
    var r = fn();
    if (r && r.error) { toast(r.error, true); return null; }
    if (r && r.book) adoptStockBook(r.book);
    save(); render();
    if (okMsg) toast(okMsg);
    return r;
  }
  function stockCountForm(sessionId) {
    var ses = STOCKTAKE.stocktakeById(db, sessionId) || null;
    if (!ses || !ses.lines) return toast('جلسة الجرد مش موجودة', true);
    var rows = ses.lines.map(function (l) {
      return '<tr><td>' + esc(l.itemName || (item(l.itemId) || {}).name || '—') + '</td><td>' + GM.fmt(l.expected) + '</td>' +
        '<td><input class="stkc" data-id="' + l.itemId + '" type="number" min="0" step="0.01" value="' + (l.counted == null ? '' : l.counted) + '" placeholder="—"></td></tr>';
    }).join('');
    openModal('عدّ ' + esc(ses.no || ''), '<p class="muted" style="margin:0 0 8px">اكتب العد الفعلي. أي خانة تسيبها فاضية = البند مش متعدّ ومش هيتغير. الكمية السالبة مرفوضة.</p>' +
      '<div class="tblwrap"><table class="tbl"><thead><tr><th>الصنف</th><th>رصيد المتوقع</th><th>العد الفعلي</th></tr></thead><tbody>' + rows + '</tbody></table></div>',
      '<button class="btn ghost" data-close>إغلاق</button><button class="btn" id="stkSave">حفظ العدّ</button><button class="btn primary" id="stkClose">اعتماد الجرد</button>', true);
    var collect = function () {
      var bad = false, list = [];
      document.querySelectorAll('.stkc').forEach(function (i) {
        if (String(i.value).trim() === '') return;
        if (!isFinite(Number(i.value)) || Number(i.value) < 0) { bad = true; return; }
        list.push({ itemId: i.dataset.id, counted: Number(i.value) });
      });
      return { bad: bad, list: list };
    };
    $('#stkSave').onclick = function () {
      var c = collect();
      if (c.bad) return toast('العد الفعلي مينفعش يكون سالب', true);
      if (!c.list.length) return toast('مفيش بند اتعدّ', true);
      var r = stAct(function () {
        var cur = null;
        c.list.forEach(function (x) { cur = STOCKTAKE.setCount(cur && cur.book ? cur.book : db, sessionId, x.itemId, x.counted) || cur; });
        return cur;
      }, 'اتحفظ العدّ');
      if (r) closeModal();
    };
    $('#stkClose').onclick = function () {
      var c = collect();
      if (c.bad) return toast('العد الفعلي مينفعش يكون سالب', true);
      var r = stAct(function () {
        var cur = null;
        c.list.forEach(function (x) { cur = STOCKTAKE.setCount(cur && cur.book ? cur.book : db, sessionId, x.itemId, x.counted) || cur; });
        return STOCKTAKE.closeStocktake(cur && cur.book ? cur.book : db, sessionId);
      }, 'اتعتمد الجرد واترحّلت الفروق');
      if (r) closeModal();
    };
  }
  R.stocktake = function () {
    var sessions = (typeof STOCKTAKE !== 'undefined' && STOCKTAKE.listStocktakes) ? (STOCKTAKE.listStocktakes(db) || []) : [];
    var list = Array.isArray(sessions) ? sessions : (sessions.rows || []);
    var ST_AR = { open: 'مفتوح', closed: 'معتمد', reversed: 'معكوس' };
    var ST_CLS = { open: 'warn', closed: 'ok', reversed: 'rev' };
    var rows = list.map(function (s) {
      var st = String(s.status || '');
      var acts = '';
      if (st === 'open') acts = '<button class="btn sm primary" data-st-count="' + s.id + '">عدّ واعتماد</button>';
      else if (st === 'closed') acts = '<button class="btn sm ghost" data-st-rev="' + s.id + '">عكس</button>';
      return '<tr><td class="mono">' + esc(s.no || '') + '</td><td class="date">' + dmy(s.date) + '</td><td>' + esc(s.whName || whName(s.whId)) + '</td>' +
        '<td><span class="pill ' + (ST_CLS[st] || 'warn') + '">' + (ST_AR[st] || st) + '</span></td>' +
        '<td>' + GM.fmt(s.counted || 0) + ' من ' + GM.fmt(s.lines || 0) + '</td>' +
        '<td class="row-act">' + acts + '</td></tr>';
    }).join('');
    return pageHead('الجرد المستقل', list.length + ' جلسة', permCan('add', 'stocktake') ? '<button class="btn primary" data-act="stNew">+ جرد جديد</button>' : '') +
      '<div class="card">' + (list.length ? '<table class="tbl"><thead><tr><th>الرقم</th><th>التاريخ</th><th>المخزن</th><th>الحالة</th><th>بنود متعددة</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>'
        : '<p class="empty">مفيش جلسات جرد. اضغط «+ جرد جديد».</p>') + '</div>' +
      '<p class="muted" style="padding:6px 4px;font-size:11.5px;line-height:1.7">الجرد بيمشي على جلسة: بتفتح جلسة على المخزن، بتعدّ، وبتعتمد. الاعتماد بينتج مستند وحركات — والعكس بيعكس الحركات بمستند عكسي، مفيش مسح.</p>';
  };
  R.damage = function () {
    return pageHead('التالف والمرفوض', '', '<button class="btn primary" data-act="newDamage">+ تالف</button>') +
      docTable('damage', ['الرقم', 'التاريخ', 'المخزن', 'السبب', ''], function (d) {
        return '<td>' + esc(whName(d.whId)) + '</td><td>' + esc(d.reason || '—') + '</td>';
      }, 'مفيش تالف.');
  };
  R.prodorders = function () {
    var docs = db.docs.filter(function (d) { return d.kind === 'prodorder'; });
    var rows = docs.slice().reverse().map(function (d) {
      var it = item(d.itemId);
      return '<tr><td class="mono">' + esc(d.no) + '</td><td>' + dmy(d.date) + '</td><td>' + esc(it ? it.name : '—') + '</td><td>' + GM.fmt(d.qty) + '</td>' +
        '<td>' + (d.convertedTo ? '<span class="pill ok">اتشغّل ' + esc(d.convertedTo) + '</span>' : '<span class="pill warn">مفتوح</span>') + '</td>' +
        '<td class="row-act">' + (d.convertedTo ? '' : '<button class="btn sm" data-start-pr="' + d.id + '">بدء تشغيل</button>') + '</td></tr>';
    });
    return pageHead('أوامر الإنتاج', 'الكمية المطلوبة إنتاجها', '<button class="btn primary" data-act="newProdOrder">+ أمر إنتاج</button>') +
      cardTable(['الرقم', 'التاريخ', 'الصنف', 'الكمية', 'الحالة', ''], rows, 'مفيش أوامر إنتاج.');
  };
  R.stages = function () {
    var hp = hidePrices();
    var rows = (db.stages || []).map(function (s) {
      return '<tr><td><b>' + esc(s.name) + '</b></td>' + (hp ? '' : '<td>' + GM.fmt(s.rate || 0) + '</td>') + '<td class="row-act">' + (hp || !isOwner() ? '' : '<button class="btn sm ghost" data-del-stage="' + s.id + '">حذف</button>') + '</td></tr>';
    });
    return pageHead('المراحل وخطوط الإنتاج', hp ? 'المراحل' : 'المراحل وأسعار القطعة الافتراضية', hp ? '' : '<button class="btn primary" data-act="newStage">+ مرحلة</button>') +
      cardTable(hp ? ['المرحلة', ''] : ['المرحلة', 'سعر القطعة', ''], rows, 'مفيش مراحل. أضف «جانبي» و«وسط» بأسعارهم.');
  };
  R.labor = function () {
    var rows = [], byWorker = {};
    db.docs.filter(function (d) { return d.kind === 'production'; }).forEach(function (d) {
      (d.stages || []).forEach(function (s) {
        var t = (Number(s.pieces) || 0) * (Number(s.rate) || 0);
        if (!t) return;
        rows.push('<tr><td>' + esc(s.worker || '—') + '</td><td>' + esc(s.name || '—') + '</td><td class="mono">' + esc(d.no) + '</td><td>' + GM.fmt(s.pieces) + '</td><td>' + GM.fmt(s.rate) + '</td><td><b>' + GM.fmt(t) + '</b></td></tr>');
        var w = s.worker || 'بدون اسم';
        byWorker[w] = (byWorker[w] || 0) + t;
      });
    });
    var sums = Object.keys(byWorker).map(function (w) {
      return '<div class="kpi green"><span>' + esc(w) + '</span><b>' + GM.fmt(byWorker[w]) + '</b><i>ج.م مستحقة</i></div>';
    }).join('');
    return pageHead('العمالة والأجور', 'أجور بالقطعة من أوامر التشغيل') +
      (sums ? '<div class="kpis small">' + sums + '</div>' : '') +
      cardTable(['العامل', 'المرحلة', 'أمر التشغيل', 'القطع', 'سعر القطعة', 'الإجمالي'], rows, 'مفيش أجور مسجلة.');
  };
  R.prodreports = function () {
    var hp = hidePrices();
    var docs = db.docs.filter(function (d) { return d.kind === 'production'; });
    var totalQty = 0, totalLab = 0;
    var rows = docs.slice().reverse().map(function (d) {
      var lab = GM.labourTotal(d); totalLab += lab;
      if (d.status === 'done') totalQty += Number(d.qty) || 0;
      return '<tr><td class="mono">' + esc(d.no) + '</td><td>' + dmy(d.date) + '</td><td>' + esc(item(d.itemId) ? item(d.itemId).name : '—') + '</td>' +
        '<td>' + GM.fmt(d.qty) + '</td>' + (hp ? '' : '<td>' + GM.fmt(lab) + '</td><td>' + (d.unitCost ? GM.fmt(d.unitCost) : '—') + '</td>') + '<td>' + statusLabel(d) + '</td></tr>';
    });
    return pageHead('تقارير الإنتاج', docs.length + ' أمر تشغيل') +
      '<div class="kpis small"><div class="kpi violet"><span>كمية منتجة</span><b>' + GM.fmt(totalQty) + '</b></div>' +
      (hp ? '' : '<div class="kpi green"><span>إجمالي الأجور</span><b>' + GM.fmt(totalLab) + '</b><i>ج.م</i></div>') +
      '<div class="kpi"><span>أوامر مفتوحة</span><b>' + docs.filter(function (d) { return d.status === 'open'; }).length + '</b></div>' +
      '<div class="kpi"><span>أوامر منتهية</span><b>' + docs.filter(function (d) { return d.status === 'done'; }).length + '</b></div></div>' +
      cardTable(hp ? ['الرقم', 'التاريخ', 'الصنف', 'الكمية', 'الحالة'] : ['الرقم', 'التاريخ', 'الصنف', 'الكمية', 'الأجور', 'تكلفة الوحدة', 'الحالة'], rows, 'مفيش أوامر تشغيل.');
  };
  R.assets = function () {
    var rows = (db.assets || []).map(function (a) {
      return '<tr><td><b>' + esc(a.name) + '</b></td><td>' + esc(a.date || '—') + '</td><td>' + GM.fmt(a.cost || 0) + '</td><td>' + esc(a.note || '—') + '</td>' +
        '<td class="row-act">' + (isOwner() ? '<button class="btn sm ghost" data-del-asset="' + a.id + '">حذف</button>' : '') + '</td></tr>';
    });
    var exps = db.docs.filter(function (d) { return d.kind === 'expense'; });
    var expRows = exps.slice().reverse().map(function (d) {
      return '<tr><td class="mono">' + esc(d.no) + '</td><td>' + dmy(d.date) + '</td><td>' + esc(d.note || '—') + '</td><td>' + GM.fmt(GM.docTotal(d)) + '</td></tr>';
    });
    return pageHead('مصروفات التشغيل والأصول', '', '<button class="btn primary" data-act="newAsset">+ أصل</button><button class="btn" data-act="expense">+ مصروف تشغيل</button>') +
      cardTable(['الأصل', 'التاريخ', 'التكلفة', 'ملاحظات', ''], rows, 'مفيش أصول مسجلة.') +
      '<div class="card-h" style="padding:14px 16px 0"><h3 style="font-size:15px;margin:0">مصروفات التشغيل</h3></div>' +
      cardTable(['الرقم', 'التاريخ', 'البيان', 'المبلغ'], expRows, 'مفيش مصروفات تشغيل.');
  };
  function partnerScreen(kind, title) {
    var list = db.partners.filter(function (p) { return p.kind === kind; });
    var rows = list.map(function (p) {
      var b = GM.partnerBalance(db, p.id);
      return '<tr><td><b>' + esc(p.name) + '</b>' + (p.taxNo ? '<div class="muted" style="font-size:11px">ضريبي <span dir="ltr">' + esc(p.taxNo) + '</span></div>' : '') + '</td><td class="mono">' + esc(p.phone || '') + '</td>' +
        '<td class="' + (b < 0 && !hidePrices() ? 'neg' : '') + '">' + balText(b) + '</td>' +
        /* صف الطرف: «حذف» للمالك بس — مفيش «تعديل» على الصف */
        '<td class="row-act">' + (isOwner() ? '<button class="btn sm ghost" data-edit-partner="' + p.id + '">تعديل</button>' +
          '<button class="btn sm ghost" data-partner-del="' + p.id + '">حذف</button>' : '') + '</td></tr>';
    });
    return pageHead(title, list.length + ' طرف', permCan('add', 'partner') ? '<button class="btn primary" data-act="newPartner">+ ' + (kind === 'customer' ? 'عميل' : 'مورد') + '</button>' : '') +
      cardTable(['الاسم', 'الهاتف', 'الرصيد', ''], rows, 'مفيش سجلات.');
  }
  R.customers = function () { return partnerScreen('customer', 'العملاء'); };
  R.suppliers = function () { return partnerScreen('supplier', 'الموردون والمسبكات'); };
  R.accounts = function () {
    var rows = db.accounts.map(function (a) {
      var ob = GM.openingFor(db, a.id);
      return '<tr><td><b>' + esc(a.name) + '</b><div class="muted" style="font-size:11px">' + (ob ? 'رصيد افتتاحي: ' + esc(ob.no) : 'من غير رصيد افتتاحي') + '</div></td>' +
        '<td>' + (a.kind === 'cash' ? 'خزنة' : 'بنك') + '</td><td><b>' + GM.fmt(GM.accountBalance(db, a.id)) + '</b></td>' +
        '<td class="row-act"><button class="btn sm" data-opening="' + a.id + '">رصيد افتتاحي</button>' +
        '<button class="btn sm ghost" data-ledger="' + a.id + '">كشف الحساب</button>' +
        '<button class="btn sm ghost" data-trace="account" data-trace-id="' + a.id + '">منين؟</button></td></tr>';
    });
    var total = db.accounts.reduce(function (s, a) { return s + GM.accountBalance(db, a.id); }, 0);
    return pageHead('الحسابات والأرصدة', 'إجمالي ' + GM.money(total), '<button class="btn primary" data-act="newAcc">+ حساب</button>') +
      cardTable(['الحساب', 'النوع', 'الرصيد', ''], rows, 'مفيش حسابات.');
  };
  R.collect = function () {
    return pageHead('تحصيل من عميل', '', '<button class="btn primary" data-act="receipt">+ تحصيل</button>') +
      docTable('receipt', ['الرقم', 'التاريخ', 'العميل', 'المبلغ', ''], function (d) {
        return '<td>' + pname(d.partnerId) + '</td><td><b>' + GM.fmt(GM.docTotal(d)) + '</b></td>';
      }, 'مفيش تحصيلات.', [3]);
  };
  R.pay = function () {
    return pageHead('دفعة لمورد', '', '<button class="btn primary" data-act="payment">+ دفعة</button>') +
      docTable('payment', ['الرقم', 'التاريخ', 'المورد', 'المبلغ', ''], function (d) {
        return '<td>' + pname(d.partnerId) + '</td><td><b>' + GM.fmt(GM.docTotal(d)) + '</b></td>';
      }, 'مفيش دفعات.', [3]);
  };
  R.acctransfer = function () {
    return pageHead('تحويل بين الحسابات', '', '<button class="btn primary" data-act="acctransfer">+ تحويل</button>') +
      docTable('acctransfer', ['الرقم', 'التاريخ', 'من', 'إلى', 'المبلغ', ''], function (d) {
        var pay = d.pay || [];
        var from = pay.filter(function (p) { return p.amount < 0; })[0], to = pay.filter(function (p) { return p.amount > 0; })[0];
        return '<td>' + esc(from ? accName(from.accountId) : '—') + '</td><td>' + esc(to ? accName(to.accountId) : '—') + '</td><td><b>' + GM.fmt(GM.docTotal(d)) + '</b></td>';
      }, 'مفيش تحويلات.', [4]);
  };
  function accName(id) { var a = db.accounts.find(function (x) { return x.id === id; }); return a ? a.name : '—'; }
  /* فترة ملخص المصروفات: الشهر الحالي / الشهر اللي فات / مدى بتختاره */
  var EXP_PERIOD = { mode: 'month', from: '', to: '' };
  function expRange() {
    var today = GM.today();
    if (EXP_PERIOD.mode === 'last') {
      var d0 = new Date(today + 'T00:00:00'); d0.setDate(1); d0.setMonth(d0.getMonth() - 1);
      var y = d0.getFullYear(), m = d0.getMonth();
      var lastDay = new Date(y, m + 1, 0).getDate();
      var pad = function (n) { return (n < 10 ? '0' : '') + n; };
      return { from: y + '-' + pad(m + 1) + '-01', to: y + '-' + pad(m + 1) + '-' + pad(lastDay), label: 'الشهر اللي فات' };
    }
    if (EXP_PERIOD.mode === 'custom') {
      return { from: EXP_PERIOD.from || '', to: EXP_PERIOD.to || today, label: 'من ' + (EXP_PERIOD.from || 'البداية') + ' لحد ' + (EXP_PERIOD.to || today) };
    }
    return { from: today.slice(0, 8) + '01', to: today, label: 'الشهر الحالي' };
  }
  R.expenses = function () {
    var cats = GM.ensureExpCats(db);
    var rg = expRange();
    var sm = GM.expenseSummary(db, rg.from, rg.to);
    /* صف القسم: للمالك خانة اسم + «حفظ الاسم» + «حذف»؛ لأي دور تاني اسم مقروء بس */
    var catRows = cats.map(function (c) {
      if (!isOwner()) return '<tr><td style="width:100%">' + esc(c.name) + '</td><td></td></tr>';
      return '<tr><td style="width:100%">' + esc(c.name) + '</td>' +
        '<td style="white-space:nowrap"><button class="btn sm ghost" data-expcat-edit="' + c.id + '">تعديل</button>' +
        '<button class="btn sm danger" data-expcat-del="' + c.id + '">حذف</button></td></tr>';
    }).join('');
    var sumRows = sm.rows.map(function (r) {
      return '<tr><td style="width:100%">' + esc(r.name) + '</td><td>' + r.count + '</td><td><b>' + GM.fmt(r.total) + '</b></td></tr>';
    }).join('');
    var sumTable = '<div class="card"><div class="card-h"><h3>ملخص المصروفات حسب القسم</h3><span class="muted" style="font-size:11.5px">' + esc(rg.label) + '</span></div>' +
      '<div style="padding:0 16px 10px"><div class="qa wrap">' +
        '<select id="expPer" style="border:1px solid var(--border);border-radius:8px;padding:8px;font:inherit;background:#fff">' +
          '<option value="month"' + (EXP_PERIOD.mode === 'month' ? ' selected' : '') + '>الشهر الحالي</option>' +
          '<option value="last"' + (EXP_PERIOD.mode === 'last' ? ' selected' : '') + '>الشهر اللي فات</option>' +
          '<option value="custom"' + (EXP_PERIOD.mode === 'custom' ? ' selected' : '') + '>مدى بتختاره</option>' +
        '</select>' +
        (EXP_PERIOD.mode === 'custom'
          ? '<input id="expFrom" type="date" value="' + esc(EXP_PERIOD.from) + '" style="border:1px solid var(--border);border-radius:8px;padding:7px;font:inherit"><input id="expTo" type="date" value="' + esc(EXP_PERIOD.to) + '" style="border:1px solid var(--border);border-radius:8px;padding:7px;font:inherit">'
          : '') +
      '</div></div>' +
      '<div class="tblwrap"><table class="tbl"><thead><tr><th>القسم</th><th>عدد المستندات</th><th>الإجمالي</th></tr></thead><tbody>' +
        sumRows +
        '<tr style="border-top:2px solid var(--border)"><td><b>الإجمالي</b></td><td><b>' + sm.count + '</b></td><td><b>' + GM.fmt(sm.total) + '</b></td></tr>' +
      '</tbody></table></div></div>';
    var catCard = '<div class="card"><div class="card-h"><h3>أقسام المصروفات</h3><span class="muted" style="font-size:11.5px">إنت اللي بتكتبها وتغيّرها</span></div>' +
      '<div class="tblwrap"><table class="tbl"><thead><tr><th>القسم</th><th></th></tr></thead><tbody>' + catRows + '</tbody></table></div>' +
      '<div style="padding:10px 16px 14px"><label class="fld"><span>قسم جديد</span><input id="expCatNew" placeholder="مثال: المصعد"></label>' +
      (permCan('add', 'expense') ? '<button class="btn primary sm" data-act="expCatAdd">+ ضيف القسم</button>' : '') +
      '<p class="muted" style="font-size:11.5px;line-height:1.7;margin:8px 0 0">لو حذفت قسم، مصروفاته القديمة بتفضل باسمها ومش بتضيع.</p></div></div>';
    return pageHead('المصروفات العامة', 'مصروفات مقسّمة بأقسامها — إداري، عمومي وتشغيل، والمصعد لوحده', '<button class="btn primary" data-act="expense">+ مصروف</button>') +
      sumTable + catCard +
      '<div class="card"><div class="card-h"><h3>كل المصروفات</h3></div>' +
      docTable('expense', ['الرقم', 'التاريخ', 'البيان', 'القسم', 'المبلغ', ''], function (d) {
        return '<td>' + esc(d.note || '—') + '</td><td>' + esc(GM.expCatName(db, d)) + '</td><td><b>' + GM.fmt(GM.docTotal(d)) + '</b></td>';
      }, 'مفيش مصروفات.', [4]) + '</div>';
  };
  /* مصدر كل حركة خزنة — من المستند نفسه. اللي مش معروف بيتعلّم «بدون مصدر»، ومفيش اختراع. */
  function moveSource(d) {
    var S = { ok: false, type: (KIND[d.kind] || {}).label || d.kind, who: '', lines: [] };
    var p = d.partnerId ? partner(d.partnerId) : null;
    var pay = d.pay || [];
    var accNameOf = function (id) { var a = acc(id); return a ? a.name : '—'; };
    if (d.kind === 'receipt') {
      S.type = 'تحصيل';
      if (p) { S.who = p.name; S.lines.push(['العميل', p.name + (p.phone ? ' — ' + p.phone : '')]); }
      S.lines.push(['نوع الحركة', d.advance ? 'دفعة مقدمة' : 'تحصيل على المديونية']);
      if (d.ref) S.lines.push(['مرجع', d.ref]);
      if (d.src && d.src.invoiceNo) S.lines.push(['فاتورة', d.src.invoiceNo]);
      if (d.auto && d.sourceId) { var sv = db.docs.filter(function (x) { return x.id === d.sourceId; })[0]; if (sv) S.lines.push(['اتعمل تلقائي من', sv.no]); }
    } else if (d.kind === 'payment') {
      S.type = 'دفعة مورد';
      if (p) { S.who = p.name; S.lines.push(['المورد', p.name + (p.phone ? ' — ' + p.phone : '')]); }
      S.lines.push(['نوع الحركة', d.advance ? 'دفعة مقدمة' : 'دفعة على المستحق']);
      if (d.ref) S.lines.push(['مرجع', d.ref]);
      if (d.auto && d.sourceId) { var sv2 = db.docs.filter(function (x) { return x.id === d.sourceId; })[0]; if (sv2) S.lines.push(['اتعمل تلقائي من', sv2.no]); }
    } else if (d.kind === 'expense') {
      S.type = 'مصروف';
      S.who = GM.expCatName(db, d);
      S.lines.push(['القسم', GM.expCatName(db, d)]);
      if (d.note) S.lines.push(['البيان', d.note]);
    } else if (d.kind === 'income') {
      if (d.src && d.src.partnerName) {
        S.type = 'حصة شريك';
        S.who = d.src.partnerName;
        S.lines.push(['الشريك', d.src.partnerName]);
        if (d.src.dealNo) S.lines.push(['رقم الصفقة', d.src.dealNo]);
        if (d.src.dealDate) S.lines.push(['تاريخ الصفقة', dmy(d.src.dealDate)]);
        if (d.src.base != null) S.lines.push(['الربح الأساسي', GM.money(d.src.base)]);
        if (d.src.pct != null) S.lines.push(['النسبة', GM.fmt(d.src.pct) + '%' + (d.src.basis ? ' من ' + d.src.basis : '')]);
      } else {
        S.type = 'إيراد';
        if (d.note) S.lines.push(['البيان', d.note]);
        if (d.ref) S.lines.push(['مرجع', d.ref]);
      }
    } else if (d.kind === 'acctransfer') {
      S.type = 'تحويل بين الحسابات';
      var from = pay.filter(function (x) { return Number(x.amount) < 0; })[0];
      var to = pay.filter(function (x) { return Number(x.amount) > 0; })[0];
      if (from) S.lines.push(['من حساب', accNameOf(from.accountId)]);
      if (to) { S.lines.push(['إلى حساب', accNameOf(to.accountId)]); S.who = accNameOf(to.accountId); }
    } else if (d.kind === 'opening') {
      S.type = 'رصيد افتتاحي';
      if (pay[0]) { S.lines.push(['الحساب', accNameOf(pay[0].accountId)]); S.who = accNameOf(pay[0].accountId); }
      if (d.note) S.lines.push(['البيان', d.note]);
    } else {
      if (p) { S.lines.push(['الطرف', p.name]); S.who = p.name; }
      if (d.note) S.lines.push(['البيان', d.note]);
    }
    S.ok = S.lines.length > 0;
    /* إيراد من غير src (حصة شريك قديمة من rel9 وقبله): البيان مش مصدر — يتعلّم «بدون مصدر» زي أي حركة قديمة */
    if (d.kind === 'income' && !(d.src && d.src.partnerName)) S.ok = false;
    if (!S.ok) S.who = 'بدون مصدر';
    return S;
  }
  function moveModal(id) {
    var d = db.docs.filter(function (x) { return x.id === id; })[0];
    if (!d) return;
    var s2 = moveSource(d);
    var rows = s2.lines.map(function (l) { return '<tr><td class="muted" style="width:40%">' + esc(l[0]) + '</td><td><b>' + esc(String(l[1])) + '</b></td></tr>'; }).join('');
    var payL = (d.pay || []).map(function (p2) { var a = acc(p2.accountId) || {}; return '<div>' + esc(a.name || '—') + ': <b>' + GM.money(p2.amount) + '</b></div>'; }).join('');
    var body = '<div class="doc-meta"><div><span>النوع</span><b>' + esc(s2.type) + '</b></div><div><span>المبلغ</span><b>' + GM.money(docAmount(d)) + '</b></div>' +
      '<div><span>التاريخ</span><b>' + dmy(d.date) + '</b></div><div><span>الحالة</span><b>' + statusLabel(d) + '</b></div></div>' +
      (s2.ok
        ? '<div class="card-h" style="border-top:1px solid hsl(214 18% 94%)"><h3>المصدر</h3></div><div class="tblwrap"><table class="tbl"><tbody>' + rows + '</tbody></table></div>'
        : '<p style="font-size:12px;line-height:1.7;margin:10px 0;background:var(--note-bg);border:1px solid var(--note-bd);color:var(--note-fg);border-radius:10px;padding:9px 11px">الحركة دي مسجلة من غير مصدر معروف. مش هنخترع ليها مصدر — لو تعرف جت منين، سجلها بمستند جديد.</p>') +
      (payL ? '<div class="tot" style="text-align:start">' + payL + '</div>' : '');
    openModal('تفاصيل الحركة — ' + d.no, body, '<button class="btn ghost" data-close>إغلاق</button><button class="btn" id="mvDoc">افتح المستند</button>' + revDocBtn(d), true);
    if ($('#mvDoc')) $('#mvDoc').onclick = function () { closeModal(); viewDoc(id); };
    if ($('#dRev')) $('#dRev').onclick = function () { closeModal(); reverseAsk(id); };
  }
  R.moves = function () {
    var docs = db.docs.filter(function (d) { return ['receipt', 'payment', 'expense', 'income', 'acctransfer', 'opening'].indexOf(d.kind) >= 0; });
    var noSrc = 0;
    var rows = docs.slice().reverse().map(function (d) {
      var s2 = moveSource(d);
      if (!s2.ok) noSrc++;
      return '<tr data-move="' + d.id + '" style="cursor:pointer">' +
        '<td class="mono">' + esc(d.no) + '</td>' +
        '<td>' + esc(s2.type) + '</td>' +
        '<td>' + dmy(d.date) + '</td>' +
        '<td>' + (s2.ok ? esc(s2.who || '—') : '<span class="pill rev">بدون مصدر</span>') + '</td>' +
        '<td><b>' + GM.fmt(docAmount(d)) + '</b></td>' +
        '<td class="row-act">' + (d.reversed ? '<span class="pill rev">معكوس</span>' : revBtn(d)) + '</td></tr>';
    });
    return pageHead('الحركات المالية', docs.length + ' حركة' + (noSrc ? ' — منها ' + noSrc + ' بدون مصدر' : '')) +
      '<div class="card"><p class="muted" style="font-size:12px;line-height:1.7;margin:0;padding:10px 16px 0">كل حركة هنا ليها مستند ومصدر. دوس على أي سطر تشوف جت منين وتفتح المستند.</p></div>' +
      cardTable(['الرقم', 'النوع', 'التاريخ', 'المصدر', 'المبلغ', ''], rows, 'مفيش حركات مالية.');
  };
  /* ---------- whatsapp ---------- */
  var WA_TOK_KEY = 'gm_wa_token';
  var WA_DEF = {
    invoice: 'أهلاً {name}، تم تسجيل فاتورة رقم {no} بتاريخ {date} بإجمالي {total} ج.م. شكراً لتعاملكم مع {company}.',
    delivered: 'أهلاً {name}، تم تجهيز وتسليم طلبكم رقم {no} بتاريخ {date}. {company}.',
    reminder: 'أهلاً {name}، تذكير ودّي: المتبقي على حضرتك {due} ج.م من فاتورة رقم {no}. {company}.',
    due: 'أهلاً {name}، إجمالي المتبقي على حضرتك {due} ج.م. {company}.'
  };
  function waCfg() {
    db.settings = db.settings || {};
    var c = db.settings.wa = db.settings.wa || { enabled: false, phoneId: '', verifiedName: '', display: '', ownerPhone: '' };
    c.templates = c.templates || {};
    Object.keys(WA_DEF).forEach(function (k) { if (!c.templates[k]) c.templates[k] = WA_DEF[k]; });
    if (!db.waQueue) db.waQueue = [];
    return c;
  }
  function waToken() { try { return localStorage.getItem(WA_TOK_KEY) || ''; } catch (e) { return ''; } }
  function waReady() { var c = waCfg(); return !!(c.enabled && c.phoneId && waToken()); }
  function waQueue(key, partnerId, vars) {
    var c = waCfg(); if (!c.enabled) return;
    var p = partner(partnerId); if (!p || !p.phone) return;
    var tpl = c.templates[key] || '';
    var allVars = { company: coName(coActive()) || (db.meta && db.meta.group) || '' };
    if (vars) Object.keys(vars).forEach(function (k) { allVars[k] = vars[k]; });
    var txt = tpl.replace(/\{(\w+)\}/g, function (m, k) { return allVars[k] !== undefined ? allVars[k] : m; });
    db.waQueue.push({ id: GM.uid('w'), at: new Date().toISOString(), to: String(p.phone).replace(/[^0-9+]/g, ''), text: txt, status: 'pending', tries: 0, key: key });
    save();
    waPump();
  }
  function waApi(method, path, body, cb) {
    var c = waCfg(), tok = waToken();
    if (!c.phoneId || !tok) return cb({ error: 'مفيش رقم ولا توكن محفوظين' });
    var opt = { method: method, headers: { Authorization: 'Bearer ' + tok } };
    if (body) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    fetch('https://graph.facebook.com/v19.0/' + encodeURIComponent(c.phoneId) + path, opt)
      .then(function (r) { return r.json().catch(function () { return {}; }); })
      .then(function (j) { if (j && j.error) cb({ error: j.error.message || 'خطأ من واتساب' }); else cb({ ok: j || {} }); })
      .catch(function (e) { cb({ error: (e && e.message) || 'مش قادر أوصل لواتساب' }); });
  }
  var waBusy = false;
  function waPump(force) {
    var c = waCfg();
    if (!force && !waReady()) return;
    if (waBusy) return;
    var pend = db.waQueue.filter(function (e) { return e.status === 'pending' && (e.tries || 0) < 5; });
    if (!pend.length) return;
    var e = pend[0];
    waBusy = true;
    e.tries = (e.tries || 0) + 1;
    waApi('POST', '/messages', { messaging_product: 'whatsapp', to: e.to, type: 'text', text: { body: e.text } }, function (r) {
      waBusy = false;
      if (r.ok) { e.status = 'sent'; e.sentAt = new Date().toISOString(); e.err = ''; }
      else { e.err = r.error; if (e.tries >= 5) e.status = 'failed'; }
      save();
      if ((location.hash || '') === '#/whatsapp') render();
      if (r.ok) setTimeout(function () { waPump(force); }, 300);
    });
  }
  R.whatsapp = function () {
    var c = waCfg(), tok = waToken(), q = db.waQueue.slice().reverse();
    var st = c.enabled ? (waReady() ? '<span class="pill ok">مفعّل وجاهز</span>' : '<span class="pill warn">مفعّل بس ناقص رقم أو توكن</span>') : '<span class="pill rev">موقوف</span>';
    var rows = q.slice(0, 30).map(function (e) {
      var pill = e.status === 'sent' ? '<span class="pill ok">اتبعتت</span>' : (e.status === 'failed' ? '<span class="pill rev">فشلت</span>' : '<span class="pill warn">في الانتظار</span>');
      return '<tr><td class="mono">' + esc((e.at || '').slice(0, 16).replace('T', ' ')) + '</td><td class="mono">' + esc(e.to) + '</td><td>' + esc((e.text || '').slice(0, 70)) + (e.tries ? ' <span class="muted">(' + e.tries + ' محاولة)</span>' : '') + (e.err ? '<div class="muted" style="color:var(--danger)">' + esc(String(e.err).slice(0, 90)) + '</div>' : '') + '</td><td>' + pill + '</td><td class="row-act">' +
        (e.status !== 'sent' ? '<button class="btn sm ghost" data-wa-retry="' + e.id + '">إعادة</button><button class="btn sm ghost" data-wa-del="' + e.id + '">حذف</button>' : '') + '</td></tr>';
    }).join('');
    return pageHead('تنبيهات واتساب', 'تأكيد فاتورة، تذكير تحصيل، تنبيه مخزون') +
      '<div class="card"><div class="card-h"><h3>الربط برقم واتساب</h3><div>' + st + '</div></div>' +
      '<div class="wa-form">' +
      '<label class="fld"><span>Phone number ID (من Meta)</span><input id="waPhone" value="' + esc(c.phoneId || '') + '" placeholder="123456789012345"></label>' +
      '<label class="fld"><span>التوكن السري (Access token)</span><input id="waTok" type="password" value="' + esc(tok ? '••••••••' : '') + '" placeholder="EAA..."></label>' +
      '<label class="fld"><span>رقم صاحب المصنع (للتنبيهات الداخلية)</span><input id="waOwner" value="' + esc(c.ownerPhone || '') + '" placeholder="2010xxxxxxxx"></label>' +
      '<div class="qa wrap"><button class="btn primary" data-act="waSave">حفظ واختبار الاتصال</button>' +
      '<button class="btn" data-act="waToggle">' + (c.enabled ? 'إيقاف الإرسال' : 'تشغيل الإرسال') + '</button>' +
      '<button class="btn ghost" data-act="waTestMsg">ابعت رسالة تجربة</button>' +
      '<button class="btn ghost" data-act="waPumpNow">ابعت اللي في الانتظار</button></div>' +
      (c.display ? '<p class="muted">الرقم المتصل: <b>' + esc(c.verifiedName || '') + '</b> — ' + esc(c.display) + '</p>' : '') +
      '<p class="muted" style="font-size:12px">التوكن بيتحفظ على الجهاز ده بس، ومش بيتزامن مع السحابة ومش بيظهر في النسخة الاحتياطية.</p>' +
      '</div></div>' +
      '<div class="card"><div class="card-h"><h3>الرسائل الجاهزة</h3></div><div class="wa-form">' +
      [['invoice', 'تأكيد فاتورة'], ['delivered', 'تم التسليم'], ['reminder', 'تذكير بفاتورة'], ['due', 'تذكير بالمتبقي']].map(function (t) {
        return '<label class="fld"><span>' + t[1] + '</span><textarea id="waTpl_' + t[0] + '" rows="3">' + esc(c.templates[t[0]]) + '</textarea></label>';
      }).join('') +
      '<p class="muted" style="font-size:12px">المتغيرات: {name} اسم العميل، {no} رقم المستند، {date} التاريخ، {total} الإجمالي، {due} المتبقي، {company} اسم الشركة. زر الحفظ بيلتقط أي تعديل هنا.</p>' +
      '<div class="qa wrap"><button class="btn primary" data-act="waSaveTpl">حفظ الرسائل</button></div></div></div>' +
      '<div class="card"><div class="card-h"><h3>قائمة الإرسال</h3><div class="muted">' + q.filter(function (e) { return e.status === 'pending'; }).length + ' في الانتظار</div></div>' +
      (q.length ? '<table class="tbl"><thead><tr><th>الوقت</th><th>الرقم</th><th>الرسالة</th><th>الحالة</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>' : '<p class="empty">مفيش رسائل. أي فاتورة جديدة بتتحط هنا أوتوماتيك لما الإرسال يكون مفعّل.</p>') +
      '</div>' +
      '<div class="card"><div class="card-h"><h3>المطلوب من حضرتك عشان واتساب يشتغل</h3></div><div style="padding:6px 16px 16px">' +
      '<p class="muted">١) حساب WhatsApp Business API على Meta (Business account) ورقم مخصص للتنبيهات، مش رقمك الشخصي.</p>' +
      '<p class="muted">٢) من لوحة Meta: Phone number ID و Permanent Access token — تدخلهم فوق.</p>' +
      '<p class="muted">٣) موافقة Meta على قالب رسالة (Template) قبل أي رسالة تبدأ إحنا بها. لحد ما توافق، الإرسال بيقف في الانتظار ومش بيتبعت.</p>' +
      '<p class="muted">٤) الأرقام تتكتب بصيغة دولية بدون + (مثال 201012345678).</p></div></div>';
  };

  /* ---------- boot ---------- */
  window.addEventListener('hashchange', function () { document.body.classList.remove('nav-open'); render(); });
  /* ESC بيقفل أي مودال مفتوح */
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && $('#modal').classList.contains('open')) closeModal(); });
  $('#menuBtn').onclick = function () { document.body.classList.toggle('nav-open'); };
  /* الوضع الداكن: زرار في الهيدر، والاختيار محفوظ على الجهاز وبيتطبق قبل الرسم */
  function darkOn() { try { return document.documentElement.classList.contains('gm-dark'); } catch (e) { return false; } }
  function darkSet(on) {
    try {
      if (on) document.documentElement.classList.add('gm-dark'); else document.documentElement.classList.remove('gm-dark');
      localStorage.setItem('gm_dark', on ? '1' : '0');
    } catch (e) { }
    var b = document.getElementById('darkBtn');
    if (b) b.textContent = on ? '☀️' : '🌙';
  }
  var darkBtnEl = document.getElementById('darkBtn');
  if (darkBtnEl) {
    darkBtnEl.textContent = darkOn() ? '☀️' : '🌙';
    darkBtnEl.onclick = function () { darkSet(!darkOn()); toast(darkOn() ? 'الوضع الداكن شغال' : 'رجعت للوضع الفاتح'); };
  }
  var chipBtn = $('#coChip');
  if (chipBtn) chipBtn.onclick = function () {
    if (myCompanies().length < 2) return toast('إنت في شركة واحدة', false);
    if (allowed('#/companies')) go('#/companies'); else toast('الشركات مش متاحة لحسابك', true);
  };
  /* خروج ظاهر: بيرجعك لشاشة الدخول ومحدش يفضل داخل من غير ما يعرف */
  function syncOutBtn() {
    var outBtn = $('#outBtn');
    if (!outBtn) return;
    if (SESSION) {
      outBtn.style.display = '';
      outBtn.title = 'خروج — ' + SESSION.name;
      outBtn.onclick = function () {
        confirmBox('خروج', 'هترجع لشاشة الدخول. مفيش أي بيانات بتتمسح.', 'خروج', function () {
          SESSION = null;
          sessClear();
          GM.setActor('');
          db = load();
          PC = null; GS = null; PA = null;
          syncOutBtn();
          if (!document.querySelector('.login')) loginScreen();
        });
      };
    } else { outBtn.style.display = 'none'; }
  }
  syncOutBtn();
  $('#navBack').onclick = function () { document.body.classList.remove('nav-open'); };
  $('#navSide').addEventListener('click', function (e) { if (e.target.closest('a')) document.body.classList.remove('nav-open'); });
  if (usersEnsure().length && !SESSION && !sessRestore()) loginScreen();
  /* الجلسة المترجعة من الريفريش بتتفتح بعد ما الزرار اتخفي، فبنعيد ضبطه هنا. */
  syncOutBtn();
  ['click', 'keydown', 'touchstart', 'input'].forEach(function (ev) {
    document.addEventListener(ev, sessTouch, { passive: true });
  });
  /* فحص السكون كل دقيقة: جلسة ساكتة ٣٠ دقيقة بتتقفل وبتطلب الرقم السري تاني */
  setInterval(function () {
    if (!SESSION) return;
    if (Date.now() - _sessAt <= IDLE_MS) return;
    SESSION = null; sessClear();
    db = load();
    if (!document.querySelector('.login')) loginScreen();
    render();
    toast('الجلسة اتقفلت بعد ٣٠ دقيقة من غير استخدام — ادخل الرقم السري تاني', true);
  }, 60000);
  /* نخفي الأزرار اللي الدور مابيسمحش بيها في الشاشة المفتوحة */
  var FULL_ONLY = ['[data-del-doc]', '[data-rev]', '[data-recv]', '[data-dlv]', '[data-inv]', '[data-finish]', '[data-conv]',
    '[data-start-pr]', '[data-del-stage]', '[data-del-asset]', '[data-opening]', '[data-del-user]', '[data-del-role]', '[data-gsPost]', '[data-act="gsPostMine"]', '[data-act="oaPost"]', '[data-oa-rev]', '[data-lvlall]'];
  var EDIT_ONLY = ['[data-edit-item]', '[data-edit-doc]', '[data-act="newItem"]', '[data-act="newItemC"]', '[data-act="newSet"]',
    '[data-act="newPartner"]', '[data-edit-partner]', '[data-act="newAcc"]', '[data-act="newWh"]', '[data-act="newStage"]', '[data-act="newPR"]',
    '[data-act="newProdOrder"]', '[data-act="newQuote"]', '[data-act="newReturn"]', '[data-act="newDamage"]',
    '[data-act="newTransfer"]', '[data-act="newStocktake"]', '[data-act="newAsset"]', '[data-act="receipt"]',
    '[data-act="payment"]', '[data-act="expense"]', '[data-act="newUser"]', '[data-act="newRole"]', '[data-act="coNew"]',
    '[data-act="paNew"]', '[data-act="paDeal"]', '[data-act="pcAddExtra"]', '[data-save-role]'];
  function trimActions(lvNow) {
    var v = $('#view'); if (!v) return;
    /* العكس والمسح: القرار لكل مستند على حدة من المصفوفة، مش من مستوى الشاشة.
       لو الصلاحيات مش محمّلة، بنرجع للقاعدة القديمة (مستوى ٣). */
    var docBtns = function (q, act) {
      v.querySelectorAll(q).forEach(function (b) {
        var id = b.getAttribute(q === '[data-rev]' ? 'data-rev' : 'data-del-doc');
        var d = db.docs.find(function (x) { return x.id === id; });
        var okGo = permLoaded() && d ? permCan(act, d.kind) : false;
        if (!okGo && !(permLoaded() === false && lvNow >= 3)) b.remove();
      });
    };
    docBtns('[data-rev]', 'approve');
    docBtns('[data-del-doc]', 'delete');
    /* أزرار الإضافة والتحصيل والتعديل: تختفي لو الدور مابيسمحش، مش ترفض عند الضغط */
    if (permLoaded()) {
      var addBtns = [['[data-act="expense"]', 'expense'], ['[data-act="receipt"]', 'collection'], ['[data-act="payment"]', 'supplierPayment'],
        ['[data-act="newItem"]', 'item'], ['[data-act="newItemC"]', 'item'], ['[data-act="newPartner"]', 'partner'],
        ['[data-act="newQuote"]', 'salesOrder'], ['[data-act="newReturn"]', 'return'], ['[data-act="newTransfer"]', 'item'],
        ['[data-act="newStocktake"]', 'item'], ['[data-act="newDamage"]', 'damage'], ['[data-collect]', 'collection'],
        ['[data-act="newAcc"]', 'collection'], ['[data-act="newWh"]', 'item'], ['[data-act="newAsset"]', 'expense'],
        ['[data-edit-item]', 'item'], ['[data-edit-partner]', 'partner'],
        /* كل زرار إنشاء بيتبع المصفوفة صراحةً — مكانش فيه ولا واحد منهم هنا */
        ['[data-act="bulkAdd"]', 'item'], ['[data-act="newSet"]', 'item'], ['[data-act="stNew"]', 'stocktake'],
        ['[data-act="newStage"]', 'production'], ['[data-act="newPR"]', 'production'], ['[data-act="newProdOrder"]', 'production']];
      addBtns.forEach(function (pr) {
        if (permCan('add', pr[1])) return;
        v.querySelectorAll(pr[0]).forEach(function (b) {
          if (b.tagName === 'BUTTON' || b.tagName === 'A') { b.remove(); return; }
          b.removeAttribute('data-edit-item'); b.removeAttribute('data-edit-partner'); b.style.cursor = '';
        });
      });
      v.querySelectorAll('[data-edit-doc]').forEach(function (b) {
        var dd = db.docs.find(function (x) { return x.id === b.getAttribute('data-edit-doc'); });
        if (dd && !permCan('edit', dd.kind)) b.remove();
      });
    }
    var FULL_REST = FULL_ONLY.filter(function (q) { return q !== '[data-rev]' && q !== '[data-del-doc]'; });
    /* حسابي الشخصي للمالك بس — مفيش دور تاني بيشوف الزرار ولا العكس */
    if (!isOwner()) {
      ['[data-act="gsPostMine"]', '[data-act="oaPost"]', '[data-oa-rev]'].forEach(function (q) {
        v.querySelectorAll(q).forEach(function (b) { b.remove(); });
      });
    }
    if (lvNow < 3) FULL_REST.forEach(function (q) { v.querySelectorAll(q).forEach(function (b) { b.remove(); }); });
    if (lvNow < 2) EDIT_ONLY.forEach(function (q) {
      v.querySelectorAll(q).forEach(function (b) {
        if (b.tagName === 'BUTTON' || b.tagName === 'A') { b.remove(); return; }
        /* خلية فيها اسم الصنف مثلاً: بنشيل زرار التعديل بس، والاسم بيفضل ظاهر */
        b.removeAttribute('data-edit-item'); b.removeAttribute('data-edit-doc'); b.style.cursor = '';
      });
    });
  }
  /* لو الصلاحية مش مسموح لها بالشاشة المفتوحة، نوديه أول شاشة مسموحة */
  function ensureAllowedRoute() {
    var h = location.hash || '#/';
    if (allowed(h)) return;
    var first = ALL_ROUTES.filter(function (x) { return allowed(x); })[0] || '#/';
    if (SESSION) toast('الشاشة دي مش متاحة لحسابك', true);
    location.hash = first;
  }
  ensureAllowedRoute();
  /* بيانات تجريبية للتجربة بس: مش بتشتغل غير بالكود الصريح ده، عشان أي لينك متبعتش يفتحها على دفاتر حقيقية */
  if (location.search.indexOf('gmseed=1') >= 0 && !db.items.length && !db.docs.length) { seedDemo(); save(); }
  /* مفتاح المزامنة من اللينك: gmsync=1 يشغّلها، gmsync=0 يطفّيها في ثانية */
  if (location.search.indexOf('gmsync=0') >= 0) syncSet(false);
  if (location.search.indexOf('gmsync=1') >= 0) syncSet(true);
  migratePinsLocal();
  /* اسم المستخدم في سجل الحركة: بيتقري من الجلسة المحفوظة عند فتح البرنامج،
     عشان السجل مايفضلش فيه «—» في كل سطر */
  try {
    var s0 = JSON.parse(localStorage.getItem('gm_session') || 'null');
    if (s0 && (s0.name || s0.phone)) GM.setActor(s0.name || s0.phone);
    else if (actorName()) GM.setActor(actorName());
    else {
      /* جهاز المالك: الاسم من الحساب اللي داخل بيه، مش شرطة */
      try {
        var acc0 = JSON.parse(localStorage.getItem('gm_acc_name') || '""');
        var au0 = JSON.parse(localStorage.getItem('gm_sync_auth') || 'null');
        if (acc0) GM.setActor(String(acc0));
        else if (au0 && (au0.username || au0.email)) GM.setActor(au0.username || au0.email);
      } catch (eA0) { }
    }
  } catch (e0) { }
  if (dataGate(BOOT_DATA_V)) return;   /* الدفتر أحدث من البرنامج: مفيش فتح، رسالة وزرار تنزيل */
  /* مفيش شركة نشطة معروفة على الجهاز: بنسأل قبل ما نفتح أي دفتر */
  if (coGate()) { try { coPickShow(); } catch (eCP) { } return; }
  render();
  CLOUD.boot();
  /* مفيش حساب = مفيش مزامنة ومفيش شركة جديدة — الشاشة الأول */
  if (!accGate()) { try { autoSyncBoot(); } catch (eAS) { } }
  try { accShow(); } catch (eAcc) { }
  try { accLinkBar(); } catch (eAcc2) { }
  setTimeout(function () { try { accLinkBar(); } catch (eAcc3) { } }, 1500);
  setTimeout(function () { waPump(); }, 4000);
  setInterval(function () { waPump(); }, 60000);
  if (location.search.indexOf('gmseed=1') >= 0 && location.search.indexOf('printdemo') >= 0) { seedDemo(); save(); render(); var pd0 = db.docs.filter(function (x) { return x.kind === 'invoice'; })[0]; if (pd0) printDoc(pd0); }
  window.GM_APP = { printDoc: printDoc, backup: (typeof BACKUP !== 'undefined' ? BACKUP : null), exportWorkbook: exportWorkbook, wbSheets: wbSheets, xlsx: function () { return GM_XLSX.build(wbSheets()); }, companies: coList, activeCompany: coActive, switchCompany: switchCompany, coAdd: coAdd, coRename: coRename, get db() { return db; }, get session() { return SESSION; }, login: function (n, p) { var u = usersEnsure().filter(function (x) { return x.name === n; })[0]; if (u && String(u.pin) === String(p)) { SESSION = { id: u.id, name: u.name, phone: u.phone || '' }; return true; } return false; },
    users: usersEnsure, saveUsers: saveUsers, myCompanies: myCompanies, lvl: lvl, meUser: meUser, isOwner: isOwner,
    cloudSyncNow: cloudSyncNow, syncOn: syncOn };
})();
