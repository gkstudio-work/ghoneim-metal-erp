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
    var T = GM_TEAM;
    var engine = null, tickT = null, clockT = null, zone = 'all', errCount = 0, errMsg = '', readyT = null;
    /* حضور الناس: المشهد هو المصدر الوحيد. مفيش أي مكان بيتقال هنا من غير ما المشهد يقوله. */
    var presence = {};
    try {
      window.addEventListener('error', function (ev) {
        var m = (ev && ev.message) ? String(ev.message).trim() : '';
        if (!m) return;   /* فشل تحميل ملف من غير رسالة مش خطأ يستاهل يخض المستخدم */
        errCount++; errMsg = m.slice(0, 60);
        var el = document.getElementById('tmStatus');
        if (el) { el.hidden = false; el.style.display = ''; el.classList.add('err'); el.querySelector('b').textContent = errMsg; }
      });
    } catch (e) { }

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
      return '<div class="tm3" id="tm3"></div>';
    }
    var ZT = [['all', 'الكل'], ['desks', 'مكاتب'], ['meet', 'اجتماعات'], ['brk', 'بريك'], ['wc', 'حمام']];
    function tabsHTML() {
      return '<div class="tm-tabs">' + ZT.map(function (z) {
        return '<button type="button" class="tm-tab' + (z[0] === zone ? ' on' : '') + '" data-tm-zone="' + z[0] + '">' + z[1] + '</button>';
      }).join('') + '</div>';
    }

    function chipsHTML() {
      var c = counts();
      return ['work', 'wait', 'idle'].map(function (k) {
        return '<span class="tm-chip s-' + k + '"><i class="tm-dot s-' + k + '"></i>' + T.STATE_AR[k] + ' <b>' + c[k] + '</b></span>';
      }).join('');
    }

    /* ---------- الشاشة: هيدر نضيف، تابس الزون، وبعدين المشهد ---------- */
    function screen() {
      var c = counts();
      return '<div class="tm-page2">' +
        '<div class="tm-bar">' +
          '<div class="tm-co"><b>' + H.esc(H.coName ? H.coName() : 'الشركة') + '</b><span>' + roster().length + ' موظفين</span></div>' +
          '<div class="tm-clk"><b id="tmClock">' + cairoTime() + '</b><span>بتوقيت القاهرة</span></div>' +
          '<div class="tm-chips">' + chipsHTML() + '</div>' +
          '<span class="tm-status" id="tmStatus" hidden><i></i><b>خطأ</b></span>' +
        '</div>' +
        '<div class="tm-tabs">' + ZT.map(function (z) {
          return '<button type="button" class="tm-tab' + (z[0] === zone ? ' on' : '') + '" data-tm-zone="' + z[0] + '">' + z[1] + '</button>';
        }).join('') + '<button type="button" class="tm-meet" data-team-meet>اجتماع سريع</button></div>' +
        /* كل واحد زرار: لوحة الموظف كانت مالهاش مدخل في الشاشة بعد ما المشهد بقى إطار */
        '<div class="tm-who">' + roster().map(function (e) {
          var s2 = T.stateOf(e, H);
          var l2 = T.lastAction ? T.lastAction(e, H.db()) : null;
          var sub = l2 ? (l2.text + ' · ' + l2.at) : (e.schedule ? ('تقرير ' + e.schedule) : 'مفيش شغل مسجل لسه');
          return '<button type="button" class="tm-wbtn s-' + s2.s + '" data-act="teamPerson" data-emp="' + H.esc(e.id) + '">' +
            '<i class="tm-dot s-' + s2.s + '"></i><span class="tm-wnm">' + H.esc(e.name) + '</span>' +
            '<span class="tm-wsub">' + H.esc(sub) + '</span></button>';
        }).join('') + '</div>' +
        '<div class="tm-stage"><iframe id="tm3f" class="tm3f" src="team-scene.html?embed=1" title="مكتب الشركة" allow="fullscreen"></iframe></div>' +
        '<div class="tm-ctrl">' +
          '<button type="button" class="tm-zoom" data-tm-zoom="in" aria-label="تكبير">+</button>' +
          '<button type="button" class="tm-zoom" data-tm-zoom="out" aria-label="تصغير">−</button>' +
          '<button type="button" class="tm-zoom tm-wide" data-tm-zoom="reset">الأوضة كلها</button>' +
          '<span class="tm-hint2">اسحب بصباعك تلف حوالين المشهد، وقرصة بإصبعين تقرّب</span>' +
        '</div>' +
      '</div>';
    }

    /* ---------- لوحة الموظف ---------- */
    function panel(id) {
      var e = roster().filter(function (x) { return x.id === id; })[0];
      if (!e) return;
      var s = T.stateOf(e, H);
      var place = engine ? engine.placeOf(id) : 'desk';
      var last = T.lastAction ? T.lastAction(e, H.db()) : null;
      var rep = e.report ? e.report() : null;
      var needs = e.needs ? e.needs(H.db(), H) : [];
      var li = function (arr) { return '<ul class="tm-ul">' + arr.map(function (x) { return '<li>' + H.esc(x) + '</li>'; }).join('') + '</ul>'; };
      var body =
        '<div class="tm-panel">' +
        '<div class="tm-p-h">' +
          '<div class="tm-p-av"><svg viewBox="0 0 56 84" aria-hidden="true"><circle cx="28" cy="20" r="12" fill="#e9c49f"/><rect x="14" y="35" width="28" height="42" rx="11" fill="' + (e.shirt || '#7dd3fc') + '"/></svg></div>' +
          '<div><b class="tm-p-n">' + H.esc(e.name) + '</b>' +
          '<span class="tm-p-t">' + H.esc(e.title) + '</span>' +
          '<span class="tm-pill s-' + s.s + '"><i class="tm-dot s-' + s.s + '"></i>' + T.STATE_AR[s.s] + '</span></div>' +
        '</div>' +
        '<p class="tm-p-line"><b>فين دلوقتي:</b> ' + (T.PLACE_AR[place] || 'في الأوضة') + '</p>' +
        '<p class="tm-p-line"><b>آخر حركة:</b> ' + (last ? (H.esc(last.text) + ' <span class="tm-none">' + H.esc(last.at) + '</span>') : '<span class="tm-none">مفيش داتا، مفيش شغل لسه</span>') + '</p>' +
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

    /* ---------- محادثة مع المدير: هو اللي بيرد، بأرقام الشركة المفتوحة ---------- */
    function chatKey() { try { return 'gm_team_chat:' + (H.coActive ? H.coActive() : 'x'); } catch (e) { return 'gm_team_chat:x'; } }
    function chatAll() { try { return JSON.parse(localStorage.getItem(chatKey()) || '{}') || {}; } catch (e) { return {}; } }
    function chatSave(o) { try { localStorage.setItem(chatKey(), JSON.stringify(o)); } catch (e) { } }
    function chat(id) {
      var e = roster().filter(function (x) { return x.id === id; })[0];
      if (!e) return;
      var all = chatAll();
      var msgs = all[id] = all[id] || [];
      var body = function () {
        var lines = msgs.length ? msgs.map(function (m) {
          return '<div class="tm-msg ' + (m.who === 'me' ? 'me' : 'them') + '">' + (m.who === 'me' ? '' : '<b>' + H.esc(e.name) + '</b> ') + H.esc(m.text) + '</div>';
        }).join('') : '<p class="tm-none">اسأله أي حاجة عن ' + H.esc(T.SCOPE[id] || 'شغله') + '.</p>';
        return '<div class="tm-chat-head"><span class="tm-pill s-work"><i class="tm-dot s-work"></i>' + H.esc(e.title) + '</span></div>' +
          '<div id="tmChatList" class="tm-chat-list">' + lines + '</div>' +
          '<div id="tmPlan"></div>' +
          '<div class="tm-chat-in"><input id="tmChatIn" placeholder="اكتب سؤالك…" autocomplete="off"><button class="btn primary" id="tmChatSend">ابعت</button></div>';
      };
      H.openModal(e.name, '<div class="tm-chat">' + body() + '</div>', '<button class="btn ghost" data-close>إغلاق</button><button class="btn" id="tmChatInfo">بياناته</button>');
      var PEND = null;
      function paintPlan() {
        var box = document.getElementById('tmPlan');
        if (!box) return;
        if (!PEND) { box.innerHTML = ''; return; }
        box.innerHTML = '<div style="background:#fff4e5;border:1px solid #f0b429;border-radius:8px;padding:8px 10px;margin:8px 0;line-height:1.9"><div><b>مستني تأكيدك:</b> ' + H.esc(PEND.plan.label) + '</div>' +
          '<div style="margin-top:6px"><button class="btn primary sm" id="tmPlanOk">أيوه، نفّذ</button> <button class="btn ghost sm" id="tmPlanNo">لأ</button></div></div>';
        var ok = document.getElementById('tmPlanOk'), no = document.getElementById('tmPlanNo');
        if (ok) ok.onclick = function () {
          var out = T.run(H.db(), PEND.plan, H.actor ? H.actor() : '');
          var line = (out && out.ok) ? ('تم ✓ ' + (out.no || '') + ' — ' + PEND.plan.label) : ('مش عارف أنفّذها: ' + ((out && out.error) || 'حصل خطأ'));
          msgs.push({ who: 'them', text: line, at: Date.now() });
          PEND = null;
          chatSave(all);
          if (out && out.ok) { try { H.save(); } catch (e1) { } try { H.render(); } catch (e2) { } }
          paintList();
          paintPlan();
        };
        if (no) no.onclick = function () { PEND = null; msgs.push({ who: 'them', text: 'تمام، مش هعمل حاجة.', at: Date.now() }); chatSave(all); paintList(); paintPlan(); };
      }
      function paintList() {
        var list = document.getElementById('tmChatList');
        if (list) list.innerHTML = msgs.map(function (m) {
          return '<div class="tm-msg ' + (m.who === 'me' ? 'me' : 'them') + '">' + (m.who === 'me' ? '' : '<b>' + H.esc(e.name) + '</b> ') + H.esc(m.text) + '</div>';
        }).join('');
        if (list) list.scrollTop = list.scrollHeight;
      }
      var wire = function () {
        var inp = document.getElementById('tmChatIn'), btn = document.getElementById('tmChatSend');
        if (!inp || !btn) return;
        var send = function () {
          var q = String(inp.value || '').trim(); if (!q) return;
          msgs.push({ who: 'me', text: q, at: Date.now() });
          var r = T.answer(id, q, H.db());
          var txt = r && r.text ? r.text : 'مفيش رد.';
          if (r && r.to) {
            var o = roster().filter(function (x) { return x.id === r.to; })[0];
            txt = txt + (o ? ' (' + o.name + ')' : '');
          }
          msgs.push({ who: 'them', text: txt, at: Date.now() });
          chatSave(all);
          /* أمر بيتنفذ بعد تأكيد صريح بس — والملخّص فوق بالأرقام */
          PEND = (r && r.plan) ? { plan: r.plan } : null;
          var list = document.getElementById('tmChatList');
          if (list) list.innerHTML = msgs.map(function (m) {
            return '<div class="tm-msg ' + (m.who === 'me' ? 'me' : 'them') + '">' + (m.who === 'me' ? '' : '<b>' + H.esc(e.name) + '</b> ') + H.esc(m.text) + '</div>';
          }).join('');
          inp.value = '';
          if (list) list.scrollTop = list.scrollHeight;
          paintPlan();
        };
        btn.onclick = send;
        inp.onkeydown = function (ev) { if (ev.key === 'Enter') send(); };
      };
      wire();
      var info = document.getElementById('tmChatInfo');
      if (info) info.onclick = function () { H.closeModal(); panel(id); };
    }


    /* ---------- الاجتماع: بنفتح محادثة بين المدراء نفسهم ----------
       مفيش وسيط ومفيش كلام متألّف: كل سطر من أرقام شغله هو، والقرار آخر سطر. */
    function meetingOpen() {
      var db = H.db();
      var m = null;
      try { m = T.meeting(db); } catch (e) { m = null; }
      if (!m || !(m.turns || []).length) { H.toast ? H.toast('مفيش بيانات كفاية للاجتماع لسه', true) : 0; return false; }
      var html = '<div class="tm-chat"><div class="tm-chat-head"><span class="tm-pill s-work"><i class="tm-dot s-work"></i>اجتماع المدراء — ' +
        H.esc(String(m.turns.length)) + ' مداخلة</span></div>' +
        '<div class="tm-chat-list tm-meet-list">' +
        m.turns.map(function (t) {
          return '<div class="tm-msg them tm-meet-msg' + (t.kind === 'ask' ? ' tm-ask' : (t.kind === 'ans' ? ' tm-ans' : '')) + '">' +
            '<b>' + H.esc(t.name) + '</b> ' + H.esc(t.text) + '</div>';
        }).join('') +
        '<div class="tm-decide"><b>القرار</b>' + H.esc(String(m.decision.text).replace(/^القرار:\s*/, '')) + '<span>' + H.esc(m.decision.name) + '</span></div>' +
        '</div></div>';
      H.openModal('اجتماع المدراء', html, '<button class="btn" data-close>تمام</button>');
      /* الاجتماع بيتقرأ من أوله — مش بننزّل لآخره، القرار في الآخر برضه */
      return true;
    }

    /* ---------- التركيب بعد الرسم ---------- */
    function mount() {
      var host = document.getElementById('tm3f');
      if (!host) return;
      var readyFlag = false;
      var push = function () {
        try {
          host.contentWindow.postMessage({ type: 'roster', list: roster().slice(0, 5).map(function (e) {
            return { id: e.id, name: e.name, role: e.title, kind: (e.sex === 'f' ? 'w' : (e.sex === 'm' ? 'm' : ''))   /* مفيش sex في الدفتر: نسيبها فاضية عشان المشهد يستنتج من الاسم */, status: T.stateOf(e, H).s };
          }) }, '*');
        } catch (x) { }
      };
      /* الضغط على اسم أي حد في المشهد بيفتح لوحته. المشهد في إطار منفصل، فالربط بيتم
         على عناصر الأسماء نفسها بعد ما المشهد يبقى جاهز — من غير أي وسيط. */
      var bindLabels = function () {
        try {
          var doc = host.contentDocument; if (!doc) return;
          var labels = doc.querySelectorAll('.lb');
          Array.prototype.forEach.call(labels, function (el, i) {
            if (el.__gmBound) return; el.__gmBound = true;
            el.style.pointerEvents = 'auto'; el.style.cursor = 'pointer';
            el.addEventListener('click', function () { var e2 = roster()[i]; if (e2) { try { panel(e2.id); } catch (x) { } } });
          });
        } catch (x) { }
      };
      host.addEventListener('load', function () { readyFlag = true; setTimeout(push, 900); setTimeout(push, 2600); setTimeout(bindLabels, 1200); setTimeout(bindLabels, 3000); });
      window.addEventListener('message', function (ev) {
        var d = ev && ev.data; if (!d || !d.type) return;
        /* الضغط على اسم أي حد في المشهد بيفتح لوحته — المشهد هو اللي شايف الناس */
        if (d.type === 'pick' && d.id) { try { panel(d.id); } catch (x) { try { window.__pickErr = String(x); } catch (y) { } } }
        if (d.type === 'presence' && d.list) {
          presence = {};
          d.list.forEach(function (x) { if (x && x.id) presence[x.id] = x.place || 'desk'; });
        }
      });
      engine = {
        init: function () { return true; },
        destroy: function () { readyFlag = false; if (readyT) { clearInterval(readyT); readyT = null; } },
        isReady: function () { return readyFlag; },
        placeOf: function (id) { return presence[id] || 'desk'; },
        zoom: function (d) { try { host.contentWindow.postMessage({ type: 'zoom', dir: d < 0 ? 'in' : 'out' }, '*'); } catch (x) { } },
        resetView: function () { try { host.contentWindow.postMessage({ type: 'zoom', dir: 'reset' }, '*'); } catch (x) { } },
        setZone: function () { push(); },
        /* الاجتماع: بنبعت للمشهد، وبنرجّع عدد اللي على مكاتبهم فعلاً (٣ بالكتير — نفس اللي المشهد بيحضّره).
           مفيش رفض: لو مفيش حد على مكتبه، المشهد بيحضّر أول ٣ وبرضه الاجتماع بيفتح. */
        callMeeting: function () {
          var atDesk = roster().filter(function (e) { return (presence[e.id] || 'desk') === 'desk'; }).length;
          var n = Math.min(atDesk, 3);
          try { host.contentWindow.postMessage({ type: 'meet' }, '*'); } catch (x) { }
          return n;
        },
        sendTo: function () { return false; }
      };
      engine.setZone(zone);
      var stEl = document.getElementById('tmStatus');
      var showStatus = function (t, isErr) {
        var e2 = document.getElementById('tmStatus');
        if (!e2) return;
        e2.hidden = false; e2.style.display = '';
        if (isErr) e2.classList.add('err'); else e2.classList.remove('err');
        e2.querySelector('b').textContent = t;
      };
      /* الجاهزية هي الحكم: أول ما المشهد يبقى جاهز، الشريط بيتشال مهما كان حصل خطأ قبله */
      var hideStatus = function () { var e2 = document.getElementById('tmStatus'); if (e2) { e2.hidden = true; e2.style.display = 'none'; e2.classList.remove('err'); } };
      if (stEl && errCount) showStatus(errMsg, true);
      /* الجاهزية: رسالة ready من الإطار، وكمان فحص مباشر على data-ready كخطة بديلة */
      window.addEventListener('message', function (ev) {
        if (!ev || !ev.data || ev.data.type !== 'ready') return;
        readyFlag = true;
        hideStatus();
      });
      readyT = setInterval(function () {
        var e2 = document.getElementById('tmStatus');
        if (!e2) { clearInterval(readyT); readyT = null; return; }
        var ok = false;
        /* الجاهزية الحقيقية: data-ready من المشهد نفسه، مش مجرد تحميل الإطار */
        try { ok = !!(host.contentDocument && host.contentDocument.documentElement.getAttribute('data-ready') === '1'); } catch (x) { }
        if (ok) { readyFlag = true; clearInterval(readyT); readyT = null; hideStatus(); }
        else if (!errCount) showStatus('بنجهّز المكتب…');
      }, 400);
      setTimeout(function () { if (readyT) { clearInterval(readyT); readyT = null; } }, 120000);
      var ctrl = document.querySelector('.tm-ctrl');
      if (ctrl && !ctrl.dataset.wired) {
        ctrl.dataset.wired = '1';
        ctrl.addEventListener('click', function (ev) {
          var b = ev.target.closest ? ev.target.closest('[data-tm-zoom]') : null;
          if (!b || !engine) return;
          var a = b.getAttribute('data-tm-zoom');
          if (a === 'in') engine.zoom(-1.1);
          else if (a === 'out') engine.zoom(1.1);
          else engine.resetView();
        });
      }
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
      el.title = 'افتح التيم';
    }

    function stop() { if (engine) { engine.destroy(); engine = null; } if (clockT) { clearInterval(clockT); clockT = null; } }

    return { screen: screen, mount: mount, pill: pill, stop: stop, panel: panel, chat: chat, counts: counts, cairoTime: cairoTime, meetingOpen: meetingOpen,
      callMeeting: function () { return engine ? engine.callMeeting() : 0; },
      sendTo: function (id, place, dwell) { return engine ? engine.sendTo(id, place, dwell) : false; },
      setZone: function (z) { zone = z; if (engine) engine.setZone(z); } };
  }

  return { create: create };
})();
