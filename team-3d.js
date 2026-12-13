/* GHONEIM METAL — التيم 3D: مكتب حقيقي بكاميرا منظور، مبني بـthree.js محمّل من الريبو (مفيش CDN).
   القواعد: مباني low-poly، ظل واحد بسيط تحت كل شخص، بيكسل ريشيو متحدد، ومفيش أي حركة
   لما الجهاز يطلب تقليل الحركة. الحالة بتيجي من الدفتر (team.js) — مفيش حالة متألّفة. */

var GM_TEAM_3D = (function () {
  var W = { floor: 0xd9c9b0, wall: 0xfbfaf7, desk: 0xd9cfc0, deskTop: 0xd8d0c2, metal: 0x9aa4b2,
    glass: 0xbfe0f5, chair: 0x59677a, plant: 0x5f9e70, pot: 0xb9a794, rug: 0xdbe6f3 };

  function mat(c, o) {
    var m = new THREE.MeshLambertMaterial({ color: c });
    if (o && o.emissive) { m.emissive = new THREE.Color(o.emissive); m.emissiveIntensity = o.ei || 1; }
    if (o && o.transparent) { m.transparent = true; m.opacity = o.opacity == null ? .5 : o.opacity; }
    return m;
  }
  function box(w, h, d, c, o) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c, o));
    m.castShadow = false; m.receiveShadow = false;
    return m;
  }
  function cyl(rt, rb, h, c, seg) { return new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 10), mat(c)); }

  /* لوحة اسم فوق الراس: canvas → sprite. الاسم والمسمى والحالة بس. */
  function labelSprite(name, title, color) {
    var c = document.createElement('canvas'); c.width = 512; c.height = 160;
    var g = c.getContext('2d');
    g.fillStyle = 'rgba(255,255,255,.96)'; g.strokeStyle = 'rgba(20,41,67,.16)'; g.lineWidth = 4;
    var r = 26;
    g.beginPath();
    g.moveTo(28 + r, 16); g.lineTo(484 - r, 16); g.quadraticCurveTo(484, 16, 484, 16 + r);
    g.lineTo(484, 144 - r); g.quadraticCurveTo(484, 144, 484 - r, 144);
    g.lineTo(28 + r, 144); g.quadraticCurveTo(28, 144, 28, 144 - r);
    g.lineTo(28, 16 + r); g.quadraticCurveTo(28, 16, 28 + r, 16); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = color; g.beginPath(); g.arc(56, 58, 11, 0, 6.3); g.fill();
    g.direction = 'rtl'; g.textAlign = 'right';
    g.fillStyle = '#142943'; g.font = 'bold 44px Tajawal, system-ui, sans-serif';
    g.fillText(name, 456, 74);
    g.fillStyle = '#6b7a8d'; g.font = '32px Tajawal, system-ui, sans-serif';
    g.fillText(title, 456, 120);
    var t = new THREE.CanvasTexture(c);
    t.anisotropy = 2;
    var s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false }));
    s.scale.set(1.95, .61, 1);
    s.renderOrder = 10;
    return s;
  }

  function create(cfg) {
    var host = cfg.host, roster = cfg.roster, stateOf = cfg.stateOf, onPick = cfg.onPick;
    var reduced = false;
    try { reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { }

    var renderer, scene, cam, raf = null, t0 = performance.now(), W3 = 0, H3 = 0;
    var chars = {}, labelH = {}, camTarget = new THREE.Vector3(0, .9, -1.4), camPos = new THREE.Vector3(5.6, 5.5, 8.0);
    var zone = 'all', timers = [], busy = null, nextMove = 0, cursor = 0;

    /* مواقع: كراسي المكاتب، الاجتماعات، البريك، الحمام */
    function seats(n) {
      var out = [];
      for (var i = 0; i < n; i++) {
        var col = i % 3, row = Math.floor(i / 3);
        out.push({ x: -3.6 + col * 3.4 + (row === 1 ? 1.7 : 0), z: -1.6 + row * 3.1 });
      }
      return out;
    }
    var ZONES = {
      meet: [{ x: -6.2, z: -4.6 }, { x: -4.9, z: -5.4 }, { x: -3.6, z: -4.6 }],
      brk: [{ x: 6.1, z: -3.6 }, { x: 7.1, z: -3.1 }, { x: 5.3, z: -3.0 }],
      wc: [{ x: 7.4, z: 3.4 }]
    };
    var AISLE = { x: 0, z: 1.0 };

    function build() {
      scene = new THREE.Scene();
      scene.background = new THREE.Color(0xe9eff6);
      scene.fog = new THREE.Fog(0xe9eff6, 22, 40);

      var hemi = new THREE.HemisphereLight(0xffffff, 0xd6dbe3, .72); scene.add(hemi);
      var dir = new THREE.DirectionalLight(0xffffff, .42); dir.position.set(-6, 12, 7); scene.add(dir);

      /* أرضية */
      var floor = box(19, .2, 13, W.floor); floor.position.y = -.1; scene.add(floor);
      var rug = box(9.6, .04, 6.4, W.rug); rug.position.set(0, .02, .4); scene.add(rug);

      /* حيطة ورا + شبابيك كبيرة */
      var back = box(19, 3.6, .18, W.wall); back.position.set(0, 1.8, -6.5); scene.add(back);
      var skirt = box(19, .16, .22, 0xdfe6ee); skirt.position.set(0, .08, -6.4); scene.add(skirt);
      for (var i = 0; i < 5; i++) {
        var g = box(2.5, 1.7, .06, W.glass, { transparent: true, opacity: .55 });
        g.position.set(-7.2 + i * 3.6, 2.1, -6.36); scene.add(g);
        var fr = box(2.6, .08, .1, 0xffffff); fr.position.set(-7.2 + i * 3.6, 1.24, -6.34); scene.add(fr);
        var fr2 = box(2.6, .08, .1, 0xffffff); fr2.position.set(-7.2 + i * 3.6, 2.96, -6.34); scene.add(fr2);
      }
      /* حيطة شمال + يمين */
      var rw = box(.18, 3.2, 13, W.wall); rw.position.set(9.5, 1.6, 0); scene.add(rw);

      /* لافتة الشركة على الحيطة */
      var sc = document.createElement('canvas'); sc.width = 512; sc.height = 128;
      var sg = sc.getContext('2d');
      sg.fillStyle = '#142943'; sg.fillRect(0, 0, 512, 128);
      sg.direction = 'rtl'; sg.textAlign = 'center'; sg.fillStyle = '#fff';
      sg.font = 'bold 62px Tajawal, system-ui, sans-serif';
      sg.fillText('غنيم ميتل', 256, 86);
      var sign = new THREE.Mesh(new THREE.PlaneGeometry(2.6, .65), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc) }));
      sign.position.set(0, 3.1, -6.34); scene.add(sign);

      /* لمبات السقف */
      for (var c1 = -1; c1 <= 1; c1++) for (var c2 = -1; c2 <= 1; c2++) {
        var l = cyl(.28, .28, .06, 0xffffff, 14);
        l.material.emissive = new THREE.Color(0xfff3d6); l.material.emissiveIntensity = .9;
        l.position.set(c1 * 5, 3.4, c2 * 3.6); scene.add(l);
      }

      /* مكاتب */
      var s = seats(roster.length);
      s.forEach(function (p) {
        var g2 = new THREE.Group();
        var top = box(2.2, .12, 1.05, W.deskTop); top.position.y = .78; g2.add(top);
        [[-.9, -.4], [.9, -.4], [-.9, .4], [.9, .4]].forEach(function (q) {
          var leg = box(.09, .78, .09, W.metal); leg.position.set(q[0], .39, q[1]); g2.add(leg);
        });
        var mon = box(.66, .4, .05, 0x2a3442); mon.position.set(0, 1.02, -.3); g2.add(mon);
        var scr = new THREE.Mesh(new THREE.PlaneGeometry(.58, .32), new THREE.MeshBasicMaterial({ color: 0x9ad7ff }));
        scr.position.set(0, 1.02, -.27); g2.add(scr);
        var st = box(.12, .17, .12, 0x2a3442); st.position.set(0, .86, -.3); g2.add(st);
        var kb = box(.7, .04, .22, 0xdfe6ee); kb.position.set(0, .84, .18); g2.add(kb);
        var chS = box(.58, .07, .55, 0x5d6b7e); chS.position.set(0, .45, 1.12); g2.add(chS);
        var chB = box(.58, .5, .07, 0x5d6b7e); chB.position.set(0, .72, 1.4); g2.add(chB);
        var chP = box(.07, .42, .07, 0x9aa4b2); chP.position.set(0, .21, 1.12); g2.add(chP);
        var front = box(2.14, .5, .06, 0xcfc6b6); front.position.set(0, .55, -.5); g2.add(front);
        g2.position.set(p.x, 0, p.z); scene.add(g2);
      });

      /* قاعة اجتماعات: زجاج + طربيزة + كراسي */
      var mw = box(5.2, 2.6, .06, W.glass, { transparent: true, opacity: .22 }); mw.position.set(-5, 1.3, -3.2); scene.add(mw);
      var mw2 = box(.06, 2.6, 2.2, W.glass, { transparent: true, opacity: .22 }); mw2.position.set(-2.4, 1.3, -4.3); scene.add(mw2);
      var mf1 = box(5.3, .1, .1, 0xffffff); mf1.position.set(-5, 2.62, -3.2); scene.add(mf1);
      var mf2 = box(.1, 2.7, .1, 0xffffff); mf2.position.set(-7.6, 1.3, -3.2); scene.add(mf2);
      var mf3 = box(.1, 2.7, .1, 0xffffff); mf3.position.set(-2.4, 1.3, -3.2); scene.add(mf3);
      var mf4 = box(.1, .1, 2.2, 0xffffff); mf4.position.set(-2.4, 2.62, -4.3); scene.add(mf4);
      var mdoor = box(.9, 2.2, .06, 0xdff0fb, { transparent: true, opacity: .35 }); mdoor.position.set(-3.6, 1.1, -3.18); scene.add(mdoor);
      var mt = box(3.4, .12, 1.5, W.deskTop); mt.position.set(-5, .76, -4.9); scene.add(mt);
      var mleg = box(.3, .76, .3, W.metal); mleg.position.set(-5, .38, -4.9); scene.add(mleg);

      /* بريك: كاونتر + كنبة + ماكينة قهوة */
      var ct = box(2.4, .9, .6, 0xe8e0d4); ct.position.set(6.6, .45, -5.7); scene.add(ct);
      var cm = box(.34, .44, .3, 0x33404f); cm.position.set(7.1, 1.12, -5.7); scene.add(cm);
      var sof = box(2.2, .55, .85, 0x8a6f56); sof.position.set(5.9, .3, -3.1); scene.add(sof);
      var sofB = box(2.2, .55, .2, 0x7a6149); sofB.position.set(5.9, .62, -3.45); scene.add(sofB);

      /* حمام: غرفة صغيرة بباب */
      var wcw = box(2.4, 2.4, .1, 0xdfe8ee); wcw.position.set(7.4, 1.2, 2.6); scene.add(wcw);
      var wcw2 = box(.1, 2.4, 2.0, 0xdfe8ee); wcw2.position.set(6.2, 1.2, 3.6); scene.add(wcw2);
      var wcd = box(.9, 2.1, .08, 0xb9c9d6); wcd.position.set(7.8, 1.05, 2.62); scene.add(wcd);

      /* نباتات */
      [[-8.6, 2.2], [8.8, 1.4], [-8.7, -2.2], [2.6, -5.6]].forEach(function (p) {
        var pot = cyl(.26, .2, .42, W.pot, 10); pot.position.set(p[0], .21, p[1]); scene.add(pot);
        var bush = new THREE.Mesh(new THREE.SphereGeometry(.42, 10, 8), mat(W.plant));
        bush.position.set(p[0], .78, p[1]); scene.add(bush);
      });
    }

    function makeChar(e, i) {
      var g = new THREE.Group();
      var col = new THREE.Color(e.shirt || '#7dd3fc').getHex();
      var body = new THREE.Mesh(new THREE.CapsuleGeometry(.19, .42, 4, 8), mat(col));
      body.position.y = .82; g.add(body);
      var head = new THREE.Mesh(new THREE.SphereGeometry(.17, 12, 10), mat(0xe9c49f));
      head.position.y = 1.3; g.add(head);
      var sh = new THREE.Mesh(new THREE.CircleGeometry(.26, 12), new THREE.MeshBasicMaterial({ color: 0x203040, transparent: true, opacity: .18 }));
      sh.rotation.x = -Math.PI / 2; sh.position.y = .012; g.add(sh);
      var lab = labelSprite(e.name, e.title, e.shirt || '#7dd3fc');
      lab.position.y = 1.9; g.add(lab); labelH[e.id] = lab;
      g.userData.id = e.id;
      scene.add(g);
      return g;
    }

    function seatOf(id) {
      var st = chars[id].state;
      var i = chars[id].idx;
      if (st.place === 'desk') { var d = seats(roster.length)[i]; return { x: d.x, z: d.z + .58 }; }
      var arr = ZONES[st.place] || ZONES.brk;
      return arr[i % arr.length];
    }

    function setDot(id) {
      var s = stateOf(id);
      var col = s === 'work' ? '#4ade80' : (s === 'wait' ? '#fbbf24' : '#94a3b8');
      var e = roster.filter(function (x) { return x.id === id; })[0];
      var old = labelH[id];
      if (old) { old.material.map.dispose(); old.material.dispose(); chars[id].g.remove(old); }
      var lab = labelSprite(e.name, e.title, col);
      lab.position.y = 1.9; chars[id].g.add(lab); labelH[id] = lab;
      chars[id].dataState = s;
    }

    function walkTo(id, place, dwell) {
      if (busy) return false;
      busy = id;
      var c = chars[id];
      c.state.place = place;
      var to = seatOf(id);
      var from = { x: c.g.position.x, z: c.g.position.z };
      var path = [from, { x: AISLE.x, z: from.z }, { x: AISLE.x, z: to.z }, to];
      var k = 1;
      var stepMs = 620;
      function step() {
        if (k >= path.length) {
          busy = null; nextMove = performance.now() + 14000 + Math.random() * 12000;
          chars[id].state.until = performance.now() + (dwell || 0);
          return;
        }
        var p = path[k];
        c.g.userData.walk = { fx: c.g.position.x, fz: c.g.position.z, tx: p.x, tz: p.z, at: performance.now(), dur: reduced ? 1 : stepMs };
        c.g.userData.walkDone = function () { };
        k++;
        timers.push(setTimeout(step, reduced ? 0 : stepMs + 30));
      }
      step();
      return true;
    }

    function tick(now) {
      if (!renderer) return;
      raf = requestAnimationFrame(tick);
      var dt = Math.min(50, now - t0); t0 = now;
      Object.keys(chars).forEach(function (id) {
        var g = chars[id].g, w = g.userData.walk;
        if (w) {
          var p = Math.min(1, (now - w.at) / w.dur);
          g.position.x = w.fx + (w.tx - w.fx) * p;
          g.position.z = w.fz + (w.tz - w.fz) * p;
          g.position.y = reduced ? 0 : Math.abs(Math.sin(p * 8)) * .05;
          if (p >= 1) g.userData.walk = null;
        }
        /* الحالة بتتحدّث من الدفتر كل شوية */
        if (!chars[id].lastState || now - chars[id].lastState > 1200) {
          chars[id].lastState = now;
          if (chars[id].dataState !== stateOf(id)) setDot(id);
        }
      });
      /* الحركة الهادية: واحد بس كل فترة */
      if (!reduced && !busy && now > nextMove) {
        var live = roster.filter(function (e) { return stateOf(e.id) === 'work' && chars[e.id].state.place === 'desk'; });
        if (live.length) {
          var e = live[cursor % live.length]; cursor++;
          var r = Math.random();
          walkTo(e.id, r < .7 ? 'brk' : (r < .9 ? 'meet' : 'wc'), 12000);
        }
        nextMove = now + 18000;
      }
      /* الرجوع للمكتب */
      if (!reduced && !busy) {
        Object.keys(chars).forEach(function (id) {
          var s = chars[id].state;
          if (s.place !== 'desk' && s.until && now > s.until) walkTo(id, 'desk', 0);
        });
      }
      /* كاميرا */
      cam.position.lerp(camPos, .06); cam.lookAt(camTarget);
      renderer.render(scene, cam);
    }

    function resize() {
      if (!renderer) return;
      var r = host.getBoundingClientRect();
      W3 = Math.max(200, r.width); H3 = Math.max(220, r.height);
      renderer.setSize(W3, H3, false);
      cam.aspect = W3 / H3; cam.updateProjectionMatrix();
    }

    function setZone(z) {
      zone = z;
      var presets = {
        all: [{ p: [5.6, 5.5, 8.0], t: [0, .9, -1.4] }],
        desks: [{ p: [4.2, 4.6, 6.2], t: [0, .9, -1.0] }],
        meet: [{ p: [-2.2, 3.4, 1.4], t: [-5.2, .8, -4.6] }],
        brk: [{ p: [4.4, 3.2, 1.2], t: [6.2, .8, -4.4] }],
        wc: [{ p: [4.6, 3.8, 7.6], t: [7.4, 1.0, 3.0] }]
      };
      var q = (presets[z] || presets.all)[0];
      camPos.set(q.p[0], q.p[1], q.p[2]);
      camTarget.set(q.t[0], q.t[1], q.t[2]);
    }

    function init() {
      if (typeof THREE === 'undefined') return false;
      if (renderer) return true;
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      host.appendChild(renderer.domElement);
      cam = new THREE.PerspectiveCamera(42, 1.6, .1, 60);
      cam.position.copy(camPos);
      build();
      roster.forEach(function (e, i) {
        chars[e.id] = { g: makeChar(e, i), idx: i, state: { place: 'desk', until: 0 }, dataState: stateOf(e.id), lastState: 0 };
        var p = seats(roster.length)[i];
        chars[e.id].g.position.set(p.x, 0, p.z + .58);
      });
      resize();
      window.addEventListener('resize', resize);
      renderer.domElement.addEventListener('pointerdown', function (ev) {
        var r = renderer.domElement.getBoundingClientRect();
        var m = new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
        var ray = new THREE.Raycaster(); ray.setFromCamera(m, cam);
        var hits = ray.intersectObjects(Object.keys(chars).map(function (k) { return chars[k].g; }), true);
        if (hits.length) {
          var o = hits[0].object; while (o && !o.userData.id) o = o.parent;
          if (o && o.userData.id && onPick) onPick(o.userData.id);
        }
      });
      nextMove = performance.now() + 14000;
      raf = requestAnimationFrame(tick);
      return true;
    }

    return {
      init: init, resize: resize, setZone: setZone, destroy: function () {
        if (raf) cancelAnimationFrame(raf); raf = null;
        timers.forEach(clearTimeout); timers = [];
        if (renderer) { renderer.dispose(); if (renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement); }
        renderer = null; scene = null; chars = {}; labelH = {};
      },
      sendTo: function (id, place, dwell) { return walkTo(id, place, dwell); },
      placeOf: function (id) { return (chars[id] && chars[id].state.place) || 'desk'; }
    };
  }

  return { create: create };
})();
