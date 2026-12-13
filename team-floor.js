/* GHONEIM METAL — أرضية «الشركة الافتراضية»: خريطة الدور، مواقع المكاتب، الأثاث، ورسم الشخص.
   الموديول ده مسؤول عن الرسم بس: مكاتب، قاعة اجتماعات، بريك، حمام، وكوريدور بينهم.
   كل المقاسات بوحدات أرضية (1000 × ارتفاع الدور) وبتتحوّل لنسب مئوية، فالخريطة بتتكيّف لوحدها.
   مفيش أي صورة من برة ولا أصل محمي — الأوض HTML/CSS والشخص SVG مرسوم هنا. */

var GM_TEAM_FLOOR = (function () {

  /* خريطتين: واحدة للاب توب (أفقي) وواحدة للموبايل (طولي).
     cs = معامل حجم الشخص — على الموبايل أكبر شوية عشان يبان وهو بيتحرك. */
  var MAPS = {
    wide: {
      w: 1000, h: 560, cs: 1,
      zones: {
        desks: { x: 492, y: 12, w: 496, h: 536, cols: 2, pad: 12, pt: 74 },
        meet:  { x: 12,  y: 12,  w: 410, h: 242 },
        brk:   { x: 12,  y: 264, w: 410, h: 140 },
        wc:    { x: 12,  y: 414, w: 410, h: 134 }
      },
      corridor: { x: 422, y: 12, w: 70, h: 536 }
    },
    tall: {
      w: 1000, h: 1300, cs: 1.3,
      zones: {
        desks: { x: 12, y: 12,  w: 976, h: 700, cols: 2, pad: 18, pt: 74 },
        meet:  { x: 12, y: 818, w: 976, h: 200 },
        brk:   { x: 12, y: 1030, w: 560, h: 258 },
        wc:    { x: 586, y: 1030, w: 402, h: 258 }
      },
      corridor: { x: 12, y: 720, w: 976, h: 90 }
    }
  };

  var ZONE_NAMES = { desks: 'المكاتب', meet: 'قاعة الاجتماعات', brk: 'منطقة البريك', wc: 'الحمام' };

  function mapName() {
    try { return (window.matchMedia && window.matchMedia('(max-width: 767px)').matches) ? 'tall' : 'wide'; }
    catch (e) { return 'wide'; }
  }
  function map(n) { return MAPS[n || mapName()]; }

  /* كراسي غرفة المكاتب: شبكة بتتظبط لوحدها على عدد الموظفين.
     موظف جديد = كرسي جديد في الشبكة، مفيش أي إحداثيات مكتوبة لحد بعينه. */
  function deskSlots(m, count) {
    var z = m.zones.desks, cols = z.cols || 3;
    var rows = Math.max(1, Math.ceil(count / cols));
    var pt = z.pt || z.pad;
    var cw = (z.w - z.pad * 2) / cols, ch = (z.h - pt - z.pad) / rows;
    var out = [];
    for (var i = 0; i < count; i++) {
      var col = i % cols, row = Math.floor(i / cols);
      var inRow = Math.min(cols, count - row * cols);
      var shift = (cols - inRow) * cw / 2;          /* آخر سطر ناقص بيتوسّط */
      out.push({
        cx: z.x + z.pad + shift + col * cw + cw / 2,
        cy: z.y + pt + row * ch + ch * 0.58,
        dw: Math.min(cw * 0.8, 200 * m.cs)
      });
    }
    return out;
  }

  /* مواقع الوقوف في باقي الأوض — نسب من مساحة الأوضة */
  function roomSlots(m) {
    var z = m.zones;
    function p(k, fx, fy) { var r = z[k]; return { x: r.x + r.w * fx, y: r.y + r.h * fy }; }
    return {
      meet: [p('meet', .28, .74), p('meet', .50, .74), p('meet', .72, .74)],
      brk:  [p('brk', .30, .80), p('brk', .52, .80), p('brk', .72, .80)],
      wc:   [p('wc', .52, .80)]
    };
  }

  /* المشي في الممر: من مكانه للكوريدور، جوه الكوريدور، وبعدين للمكان الجديد.
     كده الحركة بتبان ماشية في ممر مش طايرة في الهوا. */
  function route(m, from, to) {
    var c = m.corridor, pts = [from];
    if (m.h > m.w) {
      var cy = c.y + c.h / 2;
      pts.push({ x: from.x, y: cy });
      pts.push({ x: to.x, y: cy });
    } else {
      var cx = c.x + c.w / 2;
      pts.push({ x: cx, y: from.y });
      pts.push({ x: cx, y: to.y });
    }
    pts.push(to);
    return pts.filter(function (p, i) {
      if (!i) return true;
      var q = pts[i - 1];
      return Math.abs(p.x - q.x) > 6 || Math.abs(p.y - q.y) > 6;
    });
  }

  function pc(v, total) { return (v / total * 100).toFixed(3) + '%'; }

  /* ---------- الشخص ----------
     رسم بسيط زي الكونسيبت: راس، جسم، إيدين، رجلين — من غير وش ولا تفاصيل.
     اللي بيتغيّر لكل موظف: لون القميص. الحركة CSS على مجموعات جوّه الـSVG. */
  function charSVG(e) {
    var shirt = e.shirt || '#7dd3fc', skin = e.skin || '#e9c49f', pants = e.pants || '#31415a';
    return '<svg class="tm-svg" viewBox="0 0 56 84" aria-hidden="true">' +
      '<ellipse class="c-shadow" cx="28" cy="81.5" rx="11" ry="2.4"/>' +
      '<g class="c-legs">' +
        '<rect class="c-leg c-leg-l" x="20" y="56" width="7" height="25" rx="3.5" fill="' + pants + '"/>' +
        '<rect class="c-leg c-leg-r" x="29" y="56" width="7" height="25" rx="3.5" fill="' + pants + '"/>' +
      '</g>' +
      '<rect class="c-body" x="15.5" y="29" width="25" height="34" rx="9" fill="' + shirt + '"/>' +
      '<g class="c-arm c-arm-l"><rect x="10.5" y="33" width="6.5" height="24" rx="3.2" fill="' + shirt + '"/><circle cx="13.7" cy="58.5" r="3.4" fill="' + skin + '"/></g>' +
      '<g class="c-arm c-arm-r"><rect x="39" y="33" width="6.5" height="24" rx="3.2" fill="' + shirt + '"/><circle cx="42.3" cy="58.5" r="3.4" fill="' + skin + '"/></g>' +
      '<circle class="c-head" cx="28" cy="18" r="10.5" fill="' + skin + '"/>' +
      '</svg>';
  }

  /* ---------- الأوض ---------- */
  function roomStyle(m, k) {
    var z = m.zones[k];
    return 'left:' + pc(z.x, m.w) + ';top:' + pc(z.y, m.h) + ';width:' + pc(z.w, m.w) + ';height:' + pc(z.h, m.h);
  }
  /* المكاتب: مكتب لكل موظف + ساعة حيطة بتوقيت القاهرة */
  function furnDesks(m, slots) {
    var z = m.zones.desks, out = '<div class="tm-wallclock" title="توقيت القاهرة"><i class="h"></i><i class="m"></i><b></b></div>';
    slots.forEach(function (p, i) {
      var dw = p.dw, cs = m.cs;
      var left = (p.cx - dw / 2 - z.x) / z.w * 100, top = (p.cy - 30 * cs - z.y) / z.h * 100;
      var w = dw / z.w * 100;
      out += '<div class="tm-desk" data-desk="' + i + '" style="left:' + left.toFixed(2) + '%;top:' + top.toFixed(2) + '%;width:' + w.toFixed(2) + '%">' +
        '<div class="tm-mon"><i class="tm-scr"></i><b class="tm-mst"></b></div>' +
        '<div class="tm-dtop"></div><div class="tm-dleg"></div></div>';
    });
    return out;
  }
  function furnMeet() {
    return '<div class="tm-board"></div>' +
      '<div class="tm-mtable"><i class="tm-chair c1"></i><i class="tm-chair c2"></i><i class="tm-chair c3"></i>' +
      '<i class="tm-chair c4"></i><i class="tm-chair c5"></i><i class="tm-chair c6"></i></div>' +
      '<div class="tm-door dr-meet"></div>';
  }
  function furnBreak() {
    return '<div class="tm-counter"><i class="tm-coffee"></i><i class="tm-steam"></i></div>' +
      '<div class="tm-sofa"><i></i><i></i><b></b></div>' +
      '<div class="tm-ctable"></div>';
  }
  function furnWC() {
    return '<div class="tm-sink"><i></i></div><div class="tm-mirror"></div><div class="tm-stall"></div>' +
      '<div class="tm-door dr-wc"><b class="tm-wcsign">مشغول</b></div>';
  }
  function roomHTML(m, k, inner) {
    return '<div class="tm-room tm-r-' + k + '" data-zone="' + k + '" style="' + roomStyle(m, k) + '">' +
      '<span class="tm-rlbl">' + ZONE_NAMES[k] + '</span>' + inner + '</div>';
  }
  function corridorHTML(m) {
    var c = m.corridor;
    return '<div class="tm-corr" style="left:' + pc(c.x, m.w) + ';top:' + pc(c.y, m.h) + ';width:' + pc(c.w, m.w) + ';height:' + pc(c.h, m.h) + '"><i></i></div>';
  }
  /* الأرضية كاملة: الأوض + الكوريدور + مكان الشخصيات (بيتحط من موديول الحركة) */
  function stageHTML(m, count) {
    var slots = deskSlots(m, count);
    return '<div class="tm-stage" id="tmStage" data-map="' + (m.h > m.w ? 'tall' : 'wide') + '" style="--cs:' + m.cs + ';aspect-ratio:' + m.w + '/' + m.h + '">' +
      corridorHTML(m) +
      roomHTML(m, 'desks', furnDesks(m, slots)) +
      roomHTML(m, 'meet', furnMeet()) +
      roomHTML(m, 'brk', furnBreak()) +
      roomHTML(m, 'wc', furnWC()) +
      '<div class="tm-chars" id="tmChars"></div>' +
      '</div>';
  }

  return {
    stageHTML: stageHTML, deskSlots: deskSlots,
    MAPS: MAPS, mapName: mapName, map: map, deskSlots: deskSlots, roomSlots: roomSlots,
    route: route, pc: pc, charSVG: charSVG, ZONE_NAMES: ZONE_NAMES
  };
})();
