/* GHONEIM METAL — شاشة «التيم»: الهيدر، الدور، لوحة الموظف، والمؤشر الصغير اللي في كل شاشة.
   الرسم في team-floor.js، والحركة في team-motion.js، والقايمة والحالة في team.js. */

var GM_TEAM_SCREEN = (function () {

  /* عقارب ساعة الحيطة: بنحسب الساعة والدقيقة بتوقيت القاهرة، مش بتوقيت الجهاز */
  function cairoHM() {
    try {
      var parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
      var o = {};
      parts.forEach(function (p) { o[p.type] = p.value; });
      return { h: Number(o.hour) % 24, m: Number(o.minute) };
    } catch (e) { var d = new Date(); return { h: d.getHours(), m: d.getMinutes() }; }
  }
  function setHands() {
    var el = document.querySelector('.tm-wallclock');
    if (!el) return;
    var t = cairoHM();
    var hh = el.querySelector('.h'), mm = el.querySelector('.m');
    if (hh) hh.style.transform = 'rotate(' + ((t.h % 12) * 30 + t.m * 0.5) + 'deg)';
    if (mm) mm.style.transform = 'rotate(' + (t.m * 6) + 'deg)';
  }

  function cairoTime() {
    try {
      return new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit' }).format(new Date());
    } catch (e) { return ''; }
  }

  function create(H) {
    var T = GM_TEAM, F = GM_TEAM_FLOOR;
    var engine = null, tickT = null, clockT = null;

    function roster() { return T.ROSTER; }
    function states() {
      var o = {};
      roster().forEach(function (e) { o[e.id] = T.stateOf(e, H); });
      return o;
    }
    function counts() {
      var st = states(), c = { work: 0, wait: 0, idle: 0 };
      roster().forEach(function (e) { c[st[e.id].s]++; });
      return c;
    }

    function shell() {
      var m = F.map();
      return F.stageHTML(m, roster().length);
    }

    function chipsHTML() {
      var c = counts();
      return ['work', 'wait', 'idle'].map(function (k) {
        return '<span class="tm-chip s-' + k + '"><i class="tm-dot s-' + k + '"></i>' + T.STATE_AR[k] + ' <b>' + c[k] + '</b></span>';
      }).join('');
    }

    /* ---------- الشاشة ---------- */
    function screen() {
      var st = states(), c = counts();
      var chips = chipsHTML();
      return '<div class="page-head tm-page"><div><h1>التيم</h1>' +
        '<p class="muted">الشركة الافتراضية — كل موظف على مكتبه، وشغله من دفاتر البرنامج نفسه</p></div>' +
        '<div class="qa"><button class="btn primary" data-team-meet>اجتماع سريع</button></div></div>' +
        '<div class="tm-head">' +
          '<div class="tm-hl"><span class="tm-eye">الشركة الافتراضية</span><b>' + roster().length + ' موظف</b></div>' +
          '<div class="tm-clock"><span>بتوقيت القاهرة</span><b id="tmClock">' + cairoTime() + '</b></div>' +
          '<div class="tm-chips">' + chips + '</div>' +
        '</div>' +
        '<div class="tm-card"><div class="tm-host" id="tmHost">' + shell() + '</div>' +
        '<div class="tm-legend">' +
          '<span><i class="tm-dot s-work"></i>شغال</span><span><i class="tm-dot s-wait"></i>مستني بيانات</span><span><i class="tm-dot s-idle"></i>متوقف</span>' +
          '<span class="tm-hint">دوس على أي موظف تشوف شغله</span>' +
        '</div></div>' +
        '<p class="muted tm-note">الموظف اللي مالوش بيانات في البرنامج بيقف «مستني بيانات» — مفيش أرقام ولا تقارير متألّفة.</p>';
    }

    /* ---------- لوحة الموظف ---------- */
    function panel(id) {
      var e = roster().filter(function (x) { return x.id === id; })[0];
      if (!e) return;
      var s = T.stateOf(e, H);
      var place = engine ? engine.placeOf(id) : 'desk';
      var rep = e.report ? e.report() : null;
      var needs = e.needs ? e.needs(H.db(), H) : [];
      var li = function (arr) { return '<ul class="tm-ul">' + arr.map(function (x) { return '<li>' + H.esc(x) + '</li>'; }).join('') + '</ul>'; };
      var body =
        '<div class="tm-panel">' +
        '<div class="tm-p-h">' +
          '<div class="tm-p-av">' + F.charSVG(e) + '</div>' +
          '<div><b class="tm-p-n">' + H.esc(e.name) + '</b>' +
          '<span class="tm-p-t">' + H.esc(e.title) + '</span>' +
          '<span class="tm-pill s-' + s.s + '"><i class="tm-dot s-' + s.s + '"></i>' + T.STATE_AR[s.s] + '</span></div>' +
        '</div>' +
        '<p class="tm-p-line"><b>فين دلوقتي:</b> ' + T.PLACE_AR[place] + '</p>' +
        (s.why ? '<p class="tm-p-line tm-why">' + H.esc(s.why) + '</p>' : '') +
        '<div class="tm-p-sec"><b>مسؤول عن</b>' + li(e.duties) + '</div>' +
        '<div class="tm-p-sec"><b>بيراجع كل ليلة</b>' + li(e.nightly) + '</div>' +
        '<div class="tm-p-sec"><b>آخر تقرير</b>' +
          (rep ? '<p class="tm-rep">' + H.esc(rep.text) + '<span>' + H.fmtDate(rep.at) + '</span></p>'
               : '<p class="tm-none">لسه مفيش تقرير</p>') + '</div>' +
        '<div class="tm-p-sec"><b>محتاج منك</b>' +
          (needs.length ? li(needs) : '<p class="tm-none">مفيش حاجة ناقصة دلوقتي</p>') + '</div>' +
        '</div>';
      H.openModal(e.name, body, '<button class="btn" data-close>تمام</button>');
    }

    /* ---------- التركيب بعد الرسم ---------- */
    function mount() {
      var stage = document.getElementById('tmStage'), layer = document.getElementById('tmChars');
      if (!stage || !layer) return;
      if (engine) engine.stop();
      engine = GM_TEAM_MOTION.create({
        stage: stage, layer: layer, roster: roster(),
        stateOf: function (id) { var e = roster().filter(function (x) { return x.id === id; })[0]; return e ? T.stateOf(e, H).s : 'work'; },
        placeLabel: function (p) { return T.PLACE_AR[p] || ''; },
        esc: H.esc,
        host: function () { return document.getElementById('tmHost'); },
        shell: shell,
        after: function () { },
        onChange: function () { },
        onStates: function () {
          var box = document.querySelector('.tm-chips');
          if (box) box.innerHTML = chipsHTML();
        }
      });
      engine.init();
      setHands();
      if (clockT) clearInterval(clockT);
      clockT = setInterval(function () {
        var el = document.getElementById('tmClock');
        if (el) { el.textContent = cairoTime(); setHands(); } else { clearInterval(clockT); clockT = null; }
      }, 15000);
    }

    /* ---------- المؤشر الصغير اللي في كل شاشة ---------- */
    function pill() {
      var el = document.getElementById('tmPill');
      var here = (location.hash || '#/') === '#/team';
      var ok = H.allowed('#/team');
      if (!ok || here) { if (el && el.parentNode) el.parentNode.removeChild(el); return; }
      var c = counts();
      if (!el) {
        el = document.createElement('button');
        el.id = 'tmPill'; el.type = 'button'; el.className = 'tm-pillbtn';
        el.setAttribute('data-go', '#/team');
        document.body.appendChild(el);
      }
      el.innerHTML = '<i class="tm-dot s-work"></i><b>التيم</b><span>' + c.work + ' شغال</span>' +
        (c.wait ? '<em>' + c.wait + ' مستني</em>' : '') +
        '<i class="tm-arrow">›</i>';
      el.title = 'الشركة الافتراضية — افتح التيم';
    }

    function stop() { if (engine) engine.stop(); if (clockT) { clearInterval(clockT); clockT = null; } }

    return { screen: screen, mount: mount, pill: pill, stop: stop, panel: panel, counts: counts, cairoTime: cairoTime,
      callMeeting: function () { return engine ? engine.callMeeting() : 0; },
      sendTo: function (id, place, dwell) { return engine ? engine.sendTo(id, place, dwell) : false; } };
  }

  return { create: create };
})();
