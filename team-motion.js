/* GHINEIM METAL — حركة الشركة الافتراضية: مين فين، وإمتى يمشي، وإزاي يرجع.
   الحركة هادية بالقصد: واحد بس بيتحرك في المرة، وفيه وقفة بين كل حركة وحركة.
   اللي «مستني بيانات» أو «متوقف» بيفضل مكانه — مفيش تمثيل حركة على الفاضي.
   مع prefers-reduced-motion مفيش أي مشي خالص: الشخصيات ثابتة والحالة بس هي اللي بتتغير. */

var GM_TEAM_MOTION = (function () {

  function reduced() {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
  }

  function create(cfg) {
    var F = GM_TEAM_FLOOR;
    var stage = cfg.stage, layer = cfg.layer;
    var roster = cfg.roster;                 /* [{id, ...}] بالترتيب — نفس ترتيب الكراسي */
    var stateOf = cfg.stateOf;               /* (id) => 'work' | 'wait' | 'idle' */
    var onChange = cfg.onChange || function () { };
    var st = {}, els = {}, m = null, k = 1, timer = null, busy = null, cursor = 0;
    var nextMoveAt = Date.now() + 16000;
    var queue = [];

    function idx(id) { for (var i = 0; i < roster.length; i++) if (roster[i].id === id) return i; return 0; }

    function coords(id, place) {
      var i = idx(id);
      if (place === 'desk') { var s = F.deskSlots(m, roster.length)[i]; return { x: s.cx, y: s.cy }; }
      var rs = F.roomSlots(m)[place] || F.roomSlots(m).brk;
      return rs[i % rs.length];
    }

    function scale() { return stage ? (stage.clientWidth || 1) / m.w : 1; }

    function paint(id) {
      var el = els[id]; if (!el) return;
      var s = st[id];
      el.style.transform = 'translate3d(' + (s.x * k).toFixed(1) + 'px,' + (s.y * k).toFixed(1) + 'px,0)';
      el.dataset.place = s.place;
      el.dataset.state = stateOf(id);
      var dot = el.querySelector('.tm-dot');
      if (dot) dot.className = 'tm-dot s-' + stateOf(id);
      var wc = stage.querySelector('.tm-r-wc');
      if (wc) wc.classList.toggle('busy', !!Object.keys(st).some(function (q) { return st[q].place === 'wc'; }));
      var mt = stage.querySelector('.tm-r-meet');
      if (mt) mt.classList.toggle('has-people', !!Object.keys(st).some(function (q) { return st[q].place === 'meet'; }));
      onChange(id, s.place);
    }

    /* خطوة مشي: بنمشي نقطة نقطة في الممر، وكل نقطة ليها مدة على قد مسافتها */
    function walk(id, place, dwellMs, after) {
      if (busy || !els[id]) return false;
      busy = id;
      var s = st[id];
      var to = coords(id, place);
      var pts = reduced() ? [to] : F.route(m, { x: s.x, y: s.y }, to);
      var el = els[id];
      el.classList.add('walking');
      var i = 1;
      function step() {
        if (i >= pts.length) {
          s.place = place; s.until = Date.now() + (dwellMs || 0);
          el.classList.remove('walking');
          busy = null; paint(id);
          nextMoveAt = Date.now() + 15000 + Math.random() * 12000;
          if (after) after();
          return;
        }
        var p = pts[i], dist = Math.sqrt(Math.pow(p.x - s.x, 2) + Math.pow(p.y - s.y, 2));
        var dur = reduced() ? 0 : Math.max(450, Math.min(2600, dist / 105 * 1000));
        el.style.transitionDuration = dur + 'ms';
        s.x = p.x; s.y = p.y;
        el.style.transform = 'translate3d(' + (s.x * k).toFixed(1) + 'px,' + (s.y * k).toFixed(1) + 'px,0)';
        i++;
        setTimeout(step, dur + 60);
      }
      step();
      return true;
    }

    function back(id) { walk(id, 'desk', 0); }

    function pick() {
      /* واحد بس في المرة، وبنلف على الموظفين بالترتيب — مش نفس الشخص كل مرة */
      var live = roster.filter(function (e) { return stateOf(e.id) === 'work'; });
      if (!live.length) return null;
      for (var n = 0; n < roster.length; n++) {
        var e = roster[(cursor + n) % roster.length];
        if (stateOf(e.id) !== 'work') continue;
        if (st[e.id].place !== 'desk') continue;
        cursor = (cursor + n + 1) % roster.length;
        return e.id;
      }
      return null;
    }

    /* الحالة بتيجي من الدفتر، فبتتحدّث لوحدها: أول فحص حسابات بيقلب «مستني بيانات» لـ«شغال» */
    function refreshStates() {
      var ch = false;
      roster.forEach(function (e) {
        var el = els[e.id]; if (!el) return;
        var s = stateOf(e.id);
        if (el.dataset.state !== s) {
          el.dataset.state = s;
          var d = el.querySelector('.tm-dot');
          if (d) d.className = 'tm-dot s-' + s;
          ch = true;
        }
      });
      if (ch && cfg.onStates) cfg.onStates();
    }

    function tick() {
      if (!stage || !stage.isConnected) { stop(); return; }
      refreshStates();
      if (busy) return;
      var now = Date.now();
      /* 1) أي حد برة وقته خلص يرجع لمكتبه */
      for (var i = 0; i < roster.length; i++) {
        var id = roster[i].id;
        if (st[id].place !== 'desk' && st[id].until && now > st[id].until) { back(id); return; }
      }
      /* 2) اجتماع مستني */
      if (queue.length && now > nextMoveAt) {
        var q = queue.shift();
        if (st[q].place === 'desk' && stateOf(q) === 'work') { walk(q, 'meet', 20000); return; }
      }
      /* 3) حركة عادية: بريك أغلب الوقت، وساعات اجتماع، ونادرًا حمام */
      if (now < nextMoveAt) return;
      var who = pick(); if (!who) return;
      var r = Math.random();
      var dest = r < 0.68 ? 'brk' : (r < 0.9 ? 'meet' : 'wc');
      var dwell = dest === 'brk' ? 9000 + Math.random() * 6000 : (dest === 'meet' ? 12000 + Math.random() * 8000 : 5000 + Math.random() * 2500);
      walk(who, dest, dwell);
    }

    function stop() { if (timer) { clearInterval(timer); timer = null; } }

    function layout(snap) {
      m = F.map();
      k = scale();
      if (!stage) return;
      stage.style.setProperty('--k', k.toFixed(4));
      Object.keys(st).forEach(function (id) {
        var c = coords(id, st[id].place);
        if (snap) { st[id].x = c.x; st[id].y = c.y; }
        if (els[id]) {
          if (snap) { els[id].style.transitionDuration = '0ms'; }
          paint(id);
        }
      });
    }

    function init() {
      m = F.map(); k = scale();
      st = {};
      layer.innerHTML = '';
      roster.forEach(function (e, i) {
        var s = F.deskSlots(m, roster.length)[i];
        st[e.id] = { place: 'desk', x: s.cx, y: s.cy, until: 0 };
        var d = document.createElement('button');
        d.className = 'tm-char';
        d.type = 'button';
        d.dataset.emp = e.id;
        d.setAttribute('aria-label', e.name + ' — ' + e.title);
        d.innerHTML = '<div class="tm-cin">' + F.charSVG(e) + '</div>' +
          '<div class="tm-tag"><i class="tm-dot s-' + stateOf(e.id) + '"></i><b>' + cfg.esc(e.name) + '</b><span>' + cfg.esc(e.title || '') + '</span></div>';
        d.style.transitionDuration = '0ms';
        layer.appendChild(d);
        els[e.id] = d;
        paint(e.id);
      });
      stage.style.setProperty('--k', k.toFixed(4));
      nextMoveAt = Date.now() + 16000;
      stop();
      timer = setInterval(tick, 1100);
      window.addEventListener('resize', function () { layout(false); });
      try {
        window.matchMedia('(max-width: 767px)').addEventListener('change', function () { rebuild(); });
      } catch (e) { }
    }

    /* تغيير المقاس بين موبايل ولب: الخريطة بتتغيّر، فبنعيد بناء الأوض ونثبّت الناس في أماكنها */
    function rebuild() {
      var host = cfg.host();
      if (host) host.innerHTML = cfg.shell();
      stage = cfg.stage();
      layer = cfg.layer();
      if (stage) { init(); cfg.after(); }
    }

    return {
      init: init, layout: layout, stop: stop, placeOf: function (id) { return (st[id] || {}).place || 'desk'; },
      sendTo: function (id, place, dwell) {
        if (!st[id] || st[id].place === place) return false;
        return walk(id, place, dwell == null ? 14000 : dwell);
      },
      callMeeting: function () {
        var live = roster.filter(function (e) { return stateOf(e.id) === 'work' && st[e.id].place === 'desk'; }).slice(0, 2);
        live.forEach(function (e) { queue.push(e.id); });
        nextMoveAt = Date.now() + 800;
        return live.length;
      },
      walking: function () { return busy; }
    };
  }

  return { create: create, reduced: reduced };
})();
