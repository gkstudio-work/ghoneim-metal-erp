/* GHONEIM METAL — التيم 3D: مكتب حقيقي بموديلات GLB محلية (Kenney CC0) + كاميرا منظور.
   مفيش CDN: three.min.js وGLTFLoader والموديلات كلها من الريبو. الحالة بتيجي من الدفتر (team.js)
   — مفيش حالة متألّفة. اللي مش عنده داتا بيظهر «مستني بيانات». */

var GM_TEAM_3D = (function () {
  var BASE = 'assets/team/';
  var CHAR_FILES = ['character-male-a.glb', 'character-male-c.glb', 'character-female-a.glb', 'character-female-c.glb'];
  var PROP_FILES = ['desk.glb', 'chairDesk.glb', 'computerScreen.glb', 'computerKeyboard.glb', 'computerMouse.glb',
    'kitchenCoffeeMachine.glb', 'pottedPlant.glb', 'plantSmall1.glb', 'loungeSofa.glb', 'tableCross.glb',
    'rugRectangle.glb', 'bookcaseOpenLow.glb', 'trashcan.glb', 'toilet.glb', 'bathroomSink.glb'];
  var LOADED = null, LOADING = false, WAITERS = [];

  /* تحميل كل الموديلات مرة واحدة، وبعدها أي حد بيستنى بيتنادى */
  function loadAll(cb) {
    if (LOADED) return cb(LOADED);
    WAITERS.push(cb);
    if (LOADING) return;
    LOADING = true;
    var files = CHAR_FILES.concat(PROP_FILES), out = {}, left = files.length;
    function done() { if (--left === 0) { LOADED = out; var w = WAITERS; WAITERS = []; w.forEach(function (f) { f(out); }); } }
    if (typeof THREE.GLTFLoader !== 'function') { left = 0; LOADED = out; var w0 = WAITERS; WAITERS = []; w0.forEach(function (f) { f(out); }); return; }
    files.forEach(function (f) {
      new THREE.GLTFLoader().load(BASE + f, function (g) { out[f] = g; done(); },
        undefined, function () { out[f] = null; done(); });
    });
  }

  function bboxOf(o) { return new THREE.Box3().setFromObject(o); }

  /* نسخة من بروب Kenney متظبطة على مقاس بالمتر، واقفة على الأرض ومتمركزة */
  function tint(o, c) { o.traverse(function (m) { if (m.isMesh && m.material && m.material.color) { m.material = m.material.clone(); m.material.color.multiplyScalar(1).lerp(new THREE.Color(c), .55); } }); return o; }

  function prop(src, tw, th, td) {
    if (!src) return null;
    var o = src.scene.clone(true), b = bboxOf(o), s = b.getSize(new THREE.Vector3());
    var k = Math.min(tw / s.x, th / s.y, td / s.z);
    o.scale.setScalar(k);
    b = bboxOf(o);
    o.position.set(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
    o.traverse(function (m) { if (m.isMesh) { m.castShadow = false; m.receiveShadow = false; } });
    return o;
  }

  function solid(c, o) {
    var m = new THREE.MeshLambertMaterial({ color: c });
    if (o && o.opacity != null) { m.transparent = true; m.opacity = o.opacity; }
    return m;
  }
  function box(w, h, d, c, o) { return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), solid(c, o)); }

  /* لوحة الاسم: canvas → sprite. الاسم والمسمى ونقطة الحالة. الحجم على الشاشة ثابت من tick */
  function labelCanvas(name, title, color) {
    var c = document.createElement('canvas'); c.width = 512; c.height = 128;
    var g = c.getContext('2d'), r = 24;
    g.fillStyle = 'rgba(255,255,255,.98)';
    g.shadowColor = 'rgba(20,41,67,.25)'; g.shadowBlur = 10; g.shadowOffsetY = 3;
    g.beginPath();
    g.moveTo(10 + r, 8); g.lineTo(502 - r, 8); g.quadraticCurveTo(502, 8, 502, 8 + r);
    g.lineTo(502, 120 - r); g.quadraticCurveTo(502, 120, 502 - r, 120);
    g.lineTo(10 + r, 120); g.quadraticCurveTo(10, 120, 10, 120 - r);
    g.lineTo(10, 8 + r); g.quadraticCurveTo(10, 8, 10 + r, 8); g.closePath(); g.fill();
    g.shadowColor = 'transparent';
    g.fillStyle = color; g.beginPath(); g.arc(42, 46, 11, 0, 6.3); g.fill();
    g.direction = 'rtl'; g.textAlign = 'right';
    g.fillStyle = '#142943'; g.font = 'bold 42px Tajawal, system-ui, sans-serif';
    g.fillText(name, 480, 60);
    g.fillStyle = '#6b7a8d'; g.font = '30px Tajawal, system-ui, sans-serif';
    g.fillText(title, 480, 100);
    var t = new THREE.CanvasTexture(c); t.anisotropy = 2;
    return t;
  }

  function create(cfg) {
    var host = cfg.host, roster = cfg.roster, stateOf = cfg.stateOf, onPick = cfg.onPick;
    var reduced = false;
    try { reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { }

    var renderer, scene, cam, raf = null, t0 = performance.now(), W3 = 1, H3 = 1, ready = false;
    var chars = {}, labels = {}, camTarget = new THREE.Vector3(0, 1.2, 0), camPos = new THREE.Vector3(8, 9, 14);
    var zone = 'all', timers = [], busy = null, nextMove = 0, cursor = 0;
    var tmpV = new THREE.Vector3();

    function seats(n) {
      var out = [];
      for (var i = 0; i < n; i++) {
        var col = i % 3, row = Math.floor(i / 3);
        out.push({ x: -3.6 + col * 3.4 + (row === 1 ? 1.7 : 0), z: -1.6 + row * 3.1 });
      }
      return out;
    }
    var ZONES = {
      meet: [{ x: -6.0, z: -4.4 }, { x: -5.0, z: -5.2 }, { x: -4.0, z: -4.4 }],
      brk: [{ x: 6.2, z: -3.6 }, { x: 7.2, z: -3.1 }, { x: 5.4, z: -3.0 }],
      wc: [{ x: 7.4, z: 3.4 }]
    };
    var AISLE = { x: 0, z: 1.2 };

    function build() {
      scene = new THREE.Scene();
      scene.background = new THREE.Color(0xe8eef6);
      scene.fog = new THREE.Fog(0xe8eef6, 26, 52);
      scene.add(new THREE.HemisphereLight(0xffffff, 0xc9d2dd, .55));
      var dir = new THREE.DirectionalLight(0xfff2dd, .5); dir.position.set(-7, 13, 9); scene.add(dir);
      var fill = new THREE.DirectionalLight(0xdfeaff, .16); fill.position.set(8, 8, -6); scene.add(fill);
      var outer = new THREE.Mesh(new THREE.PlaneGeometry(70, 70), new THREE.MeshLambertMaterial({ color: 0xdfe6ee }));
      outer.rotation.x = -Math.PI / 2; outer.position.y = -.22; scene.add(outer);

      function P(name, w, h, d) { return prop(LOADED[name], w, h, d); }
      function at(o, x, z, ry) { if (!o) return null; o.position.x += x; o.position.z += z; if (ry) o.rotation.y = ry; scene.add(o); return o; }

      /* أرضية + سجاد + بلاط المدخل */
      var floor = box(19, .2, 13, 0xd7c8b2); floor.position.y = -.1; scene.add(floor);
      var rug = box(10.6, .05, 6.6, 0xe4e8ef); rug.position.set(0, .012, .6); scene.add(rug);
      var tiles = box(6.4, .03, 2.4, 0xeceff3); tiles.position.set(0, .015, 5.0); scene.add(tiles);
      for (var ti = -2; ti <= 2; ti++) { var tl = box(.04, .035, 2.4, 0xd7dce4); tl.position.set(ti * 1.25, .02, 5.0); scene.add(tl); }

      /* حيطة ورا + شبابيك */
      var back = box(19, 3.6, .18, 0xfbfaf7); back.position.set(0, 1.8, -6.5); scene.add(back);
      var skirt = box(19, .16, .22, 0xdfe6ee); skirt.position.set(0, .08, -6.4); scene.add(skirt);
      for (var i = 0; i < 5; i++) {
        var gx = -7.2 + i * 3.6;
        var gl = box(2.5, 1.7, .05, 0xcfe8f7, { opacity: .5 }); gl.position.set(gx, 2.1, -6.38); scene.add(gl);
        var fr = box(2.62, .09, .12, 0xffffff); fr.position.set(gx, 1.24, -6.34); scene.add(fr);
        var fr2 = box(2.62, .09, .12, 0xffffff); fr2.position.set(gx, 2.96, -6.34); scene.add(fr2);
        var mull = box(.07, 1.7, .12, 0xffffff); mull.position.set(gx, 2.1, -6.34); scene.add(mull);
      }
      var rw = box(.18, 3.2, 13, 0xfbfaf7); rw.position.set(9.5, 1.6, 0); scene.add(rw);
      var lw = box(.18, 3.2, 13, 0xfbfaf7); lw.position.set(-9.5, 1.6, 0); scene.add(lw);

      /* لافتة الشركة */
      var sc = document.createElement('canvas'); sc.width = 512; sc.height = 128;
      var sg = sc.getContext('2d');
      sg.fillStyle = '#142943'; sg.fillRect(0, 0, 512, 128);
      sg.direction = 'rtl'; sg.textAlign = 'center'; sg.fillStyle = '#fff';
      sg.font = 'bold 64px Tajawal, system-ui, sans-serif';
      sg.fillText('غنيم ميتل', 256, 88);
      var sign = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.05), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc) }));
      sign.position.set(0, 2.62, -6.33); scene.add(sign);

      /* سقف على النص الخلفي + لمبات غاطسة */
      var ceil = box(19, .14, 3.4, 0xfdfcfa); ceil.position.set(0, 3.46, -4.8); scene.add(ceil);
      for (var c1 = -1; c1 <= 1; c1++) for (var c2 = 0; c2 <= 1; c2++) {
        var lamp = new THREE.Mesh(new THREE.CylinderGeometry(.26, .26, .05, 16), new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xffe9c2, emissiveIntensity: 1 }));
        lamp.position.set(c1 * 5.2, 3.36, -5.6 + c2 * 2.2); scene.add(lamp);
      }

      /* مكاتب: مكتب + كرسي + شاشة + كيبورد + ماوس */
      seats(roster.length).forEach(function (p) {
        var g2 = new THREE.Group();
        var d = P('desk.glb', 2.15, .76, 1.0); if (d) g2.add(d);
        var ch = tint(P('chairDesk.glb', .62, 1.05, .62), 0x5b6b80); if (ch) { ch.position.z = .82; ch.rotation.y = Math.PI; g2.add(ch); }
        var scr = P('computerScreen.glb', .62, .42, .2); if (scr) { scr.position.set(0, .76, -.26); scr.rotation.y = Math.PI; g2.add(scr); }
        var kb = P('computerKeyboard.glb', .46, .03, .16); if (kb) { kb.position.set(0, .765, .06); g2.add(kb); }
        var ms = P('computerMouse.glb', .07, .03, .1); if (ms) { ms.position.set(.3, .765, .1); g2.add(ms); }
        var part = box(2.05, .42, .05, 0xe4e7ec); part.position.set(0, .45, -.5); g2.add(part);
        g2.position.set(p.x, 0, p.z); scene.add(g2);
      });

      /* قاعة اجتماعات زجاجية */
      var mw = box(5.2, 2.6, .06, 0xbfe0f5, { opacity: .2 }); mw.position.set(-5, 1.3, -3.2); scene.add(mw);
      var mw2 = box(.06, 2.6, 2.2, 0xbfe0f5, { opacity: .2 }); mw2.position.set(-2.4, 1.3, -4.3); scene.add(mw2);
      [[-5, 2.62, -3.2, 5.3, .1, .1], [-7.6, 1.3, -3.2, .1, 2.7, .1], [-2.4, 1.3, -3.2, .1, 2.7, .1], [-2.4, 2.62, -4.3, .1, .1, 2.2], [-5, .05, -3.2, 5.3, .1, .1]].forEach(function (q) {
        var f = box(q[3], q[4], q[5], 0xffffff); f.position.set(q[0], q[1], q[2]); scene.add(f);
      });
      var mdoor = box(.92, 2.2, .05, 0xdff0fb, { opacity: .32 }); mdoor.position.set(-3.6, 1.1, -3.17); scene.add(mdoor);
      var mt = P('tableCross.glb', 3.2, .74, 1.5); if (mt) at(mt, -5, -4.6);
      for (var mi = 0; mi < 6; mi++) {
        var mc = tint(P('chairDesk.glb', .6, 1.0, .6), 0x5b6b80);
        if (!mc) break;
        var a = (mi / 6) * Math.PI * 2;
        mc.position.x += Math.cos(a) * 1.5; mc.position.z += Math.sin(a) * 1.0;
        mc.rotation.y = -a + Math.PI / 2; scene.add(mc);
      }
      var wb = box(2.4, 1.1, .04, 0xffffff); wb.position.set(-5, 1.9, -6.33); scene.add(wb);

      /* بريك: كاونتر + ماكينة قهوة + كنبة + نبات */
      var ct = box(2.6, .9, .65, 0xe8e0d4); ct.position.set(6.6, .45, -5.9); scene.add(ct);
      var cm = P('kitchenCoffeeMachine.glb', .42, .5, .38); if (cm) at(cm, 6.9, -5.9);
      [0, .24, .48].forEach(function (dx) {
        var cup = new THREE.Mesh(new THREE.CylinderGeometry(.045, .035, .1, 8), solid(0xffffff));
        cup.position.set(6.0 + dx, .95, -5.75); scene.add(cup);
      });
      var sof = P('loungeSofa.glb', 2.3, .8, .9); if (sof) { sof.rotation.y = Math.PI; at(sof, 6.0, -3.0); }

      /* حمام */
      var wcw = box(2.4, 2.4, .1, 0xe4ecf2); wcw.position.set(7.4, 1.2, 2.6); scene.add(wcw);
      var wcw2 = box(.1, 2.4, 2.0, 0xe4ecf2); wcw2.position.set(6.2, 1.2, 3.6); scene.add(wcw2);
      var wcd = box(.9, 2.1, .08, 0xb9c9d6); wcd.position.set(7.8, 1.05, 2.62); scene.add(wcd);
      var wct = P('toilet.glb', .7, .8, .7); if (wct) { wct.rotation.y = -Math.PI / 2; at(wct, 7.6, 4.2); }
      var wcs = P('bathroomSink.glb', .8, .9, .5); if (wcs) { wcs.rotation.y = -Math.PI / 2; at(wcs, 6.5, 3.0); }

      /* نباتات + رف كتب + سلة */
      [[-8.9, 2.2, 'pottedPlant.glb'], [8.9, 1.6, 'plantSmall1.glb'], [-8.9, -2.0, 'plantSmall1.glb'], [2.9, -6.0, 'pottedPlant.glb'], [4.6, 4.2, 'pottedPlant.glb']].forEach(function (q) {
        var pl = P(q[2], 1.1, 1.5, 1.1); if (pl) at(pl, q[0], q[1]);
      });
      var bk = P('bookcaseOpenLow.glb', 1.6, 1.1, .5); if (bk) { bk.rotation.y = -Math.PI / 2; at(bk, 9.3, 1.4); }
      var tr = P('trashcan.glb', .45, .6, .45); if (tr) at(tr, 3.4, 1.6);
    }

    var VIEWS = {
      all: { c: [0, 1.5, -.6], s: [18.0, 4.0, 12.4], dir: [.30, .46, .83] },
      desks: { c: [0, 1.3, -.8], s: [12.4, 3.4, 8.0], dir: [.30, .56, .77] },
      meet: { c: [-5, 1.3, -4.3], s: [6.6, 3.3, 4.4], dir: [.42, .52, .74] },
      brk: { c: [6.2, 1.3, -3.8], s: [6.4, 3.3, 5.2], dir: [-.46, .52, .72] },
      wc: { c: [7.3, 1.2, 3.4], s: [4.4, 3.1, 3.8], dir: [-.44, .54, .72] }
    };

    function seatOf(id) {
      var c = chars[id], st = c.state;
      if (st.place === 'desk') { var d = seats(roster.length)[c.idx]; return { x: d.x, z: d.z + .5 }; }
      var arr = ZONES[st.place] || ZONES.brk;
      return arr[c.idx % arr.length];
    }
    function seatPose(place) { return (place === 'desk' || place === 'meet') ? 'sit' : 'idle'; }

    function pose(c, st) {
      if (!c.acts) return;
      if (c.cur === st) return;
      ['idle', 'walk', 'sit'].forEach(function (k) { var a = c.acts[k]; if (a) a.fadeOut(.2); });
      var a = c.acts[st] || c.acts.idle;
      if (a) { a.reset(); a.setEffectiveWeight(1); a.fadeIn(.2); a.play(); }
      c.cur = st;
    }

    function makeChar(e, i) {
      var g = new THREE.Group();
      var gltf = LOADED && LOADED[CHAR_FILES[i % CHAR_FILES.length]];
      var c = { g: g, idx: i, acts: null, cur: '', state: { place: 'desk', until: 0 }, dataState: stateOf(e.id), lastState: 0, walk: null };
      if (gltf && THREE.SkeletonUtils) {
        var model = THREE.SkeletonUtils.clone(gltf.scene);
        var b = bboxOf(model), h = Math.max(.01, b.max.y - b.min.y);
        var s = (1.64 + (i % 3) * .05) / h;
        model.scale.setScalar(s);
        model.position.y = -b.min.y * s;
        g.add(model);
        var mixer = new THREE.AnimationMixer(model);
        var acts = {};
        gltf.animations.forEach(function (a) {
          var nm = (a.name || '').toLowerCase();
          if (nm === 'idle' || nm === 'walk' || nm === 'sit') acts[nm] = mixer.clipAction(a);
        });
        c.acts = acts; c.mixer = mixer;
      }
      /* ظل بيضاوي رخيص */
      var sh = new THREE.Mesh(new THREE.CircleGeometry(.34, 16), new THREE.MeshBasicMaterial({ color: 0x1a2634, transparent: true, opacity: .16 }));
      sh.rotation.x = -Math.PI / 2; sh.position.y = .015; g.add(sh);
      /* لوحة الاسم: sprite مستقل في المشهد عشان الحجم على الشاشة يتحكم فيه */
      var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelCanvas(e.name, e.title, dotColor(stateOf(e.id))), transparent: true, depthTest: false, depthWrite: false }));
      sp.renderOrder = 30; scene.add(sp);
      c.label = sp;
      g.userData.id = e.id;
      g.position.set(seats(roster.length)[i].x, 0, seats(roster.length)[i].z + .5);
      g.rotation.y = 0;
      scene.add(g);
      chars[e.id] = c;
      pose(c, 'sit');
      return c;
    }

    function dotColor(s) { return s === 'work' ? '#4ade80' : (s === 'wait' ? '#fbbf24' : '#94a3b8'); }

    function refreshLabel(id) {
      var c = chars[id], e = roster.filter(function (x) { return x.id === id; })[0];
      if (!c || !e) return;
      c.label.material.map.dispose(); c.label.material.dispose();
      c.label.material = new THREE.SpriteMaterial({ map: labelCanvas(e.name, e.title, dotColor(stateOf(id))), transparent: true, depthTest: false, depthWrite: false });
      c.dataState = stateOf(id);
    }

    function walkTo(id, place, dwell, force) {
      var c = chars[id];
      if (!ready || !c) return false;
      if (busy && !force && busy !== id) return false;
      busy = id;
      c.state.place = place;
      var to = seatOf(id), from = { x: c.g.position.x, z: c.g.position.z };
      var path = [from, { x: AISLE.x, z: from.z }, { x: AISLE.x, z: to.z }, to];
      var k = 1, stepMs = 760;
      pose(c, 'walk');
      function step() {
        if (k >= path.length) {
          busy = null; c.walk = null; c.state.until = performance.now() + (dwell || 0);
          pose(c, seatPose(place));
          nextMove = performance.now() + 16000 + Math.random() * 12000;
          return;
        }
        var p = path[k++];
        c.walk = { fx: c.g.position.x, fz: c.g.position.z, tx: p.x, tz: p.z, at: performance.now(), dur: reduced ? 1 : stepMs };
        timers.push(setTimeout(step, reduced ? 0 : stepMs + 20));
      }
      step();
      return true;
    }

    function frameView(z) {
      var v = VIEWS[z] || VIEWS.all;
      var dir = new THREE.Vector3(v.dir[0], v.dir[1], v.dir[2]).normalize();
      var c = new THREE.Vector3(v.c[0], v.c[1], v.c[2]);
      var portrait = (W3 / H3) < 1.05;
      var mx = portrait ? 1.0 : .94, my = .92;
      var ss = portrait ? .62 : 1;
      var corners = [];
      [-1, 1].forEach(function (a) { [-1, 1].forEach(function (b) { [-1, 1].forEach(function (d) {
        corners.push(new THREE.Vector3(c.x + a * v.s[0] * ss / 2, c.y + b * v.s[1] * ss / 2, c.z + d * v.s[2] * ss / 2));
      }); }); });
      var lo = 3, hi = 160;
      for (var k = 0; k < 26; k++) {
        var mid = (lo + hi) / 2;
        cam.position.copy(c).addScaledVector(dir, mid);
        cam.lookAt(c.x, c.y, c.z); cam.updateMatrixWorld();
        var ok = true;
        for (var i = 0; i < corners.length; i++) {
          var p = corners[i].clone().project(cam);
          if (p.z >= 1 || Math.abs(p.x) > mx || Math.abs(p.y) > my) { ok = false; break; }
        }
        if (ok) hi = mid; else lo = mid;
      }
      camPos.copy(c).addScaledVector(dir, hi * (portrait ? .92 : .55));
      camTarget.copy(c);
    }

    function tick(now) {
      if (!renderer) return;
      raf = requestAnimationFrame(tick);
      var dt = Math.min(.06, (now - t0) / 1000); t0 = now;
      var ids = Object.keys(chars);
      ids.forEach(function (id) {
        var c = chars[id];
        if (c.mixer) c.mixer.update(dt);
        var w = c.walk;
        if (w) {
          var p = Math.min(1, (now - w.at) / w.dur);
          c.g.position.x = w.fx + (w.tx - w.fx) * p;
          c.g.position.z = w.fz + (w.tz - w.fz) * p;
          var dx = w.tx - w.fx, dz = w.tz - w.fz;
          if (Math.abs(dx) + Math.abs(dz) > .002) c.g.rotation.y = Math.atan2(dx, dz) + Math.PI;
          if (p >= 1) c.walk = null;
        }
        if (!c.lastState || now - c.lastState > 1200) {
          c.lastState = now;
          if (c.dataState !== stateOf(id)) refreshLabel(id);
        }
      });
      /* حركة هادية: واحد بس كل فترة، وبترجع للمكتب بعد شوية */
      if (!reduced && ready) {
        if (!busy && now > nextMove) {
          var live = roster.filter(function (e) { return stateOf(e.id) === 'work' && chars[e.id] && chars[e.id].state.place === 'desk'; });
          if (live.length) {
            var e2 = live[cursor % live.length]; cursor++;
            var r = Math.random();
            walkTo(e2.id, r < .68 ? 'brk' : (r < .88 ? 'meet' : 'wc'), 12000);
          }
          nextMove = now + 18000;
        }
        if (!busy) ids.forEach(function (id) {
          var s = chars[id].state;
          if (s.place !== 'desk' && s.until && now > s.until) walkTo(id, 'desk', 0);
        });
      }
      /* لوحات الأسماء: حجم ثابت على الشاشة، ومفيش لوحة بره الكادر */
      var pxW = W3 < 560 ? 128 : 132, tanH = Math.tan(cam.fov * Math.PI / 360);
      var list = ids.map(function (id) {
        var c = chars[id], p = new THREE.Vector3();
        c.g.getWorldPosition(p);
        return { c: c, d: cam.position.distanceTo(p), p: p };
      }).sort(function (a, b) { return a.d - b.d; });
      var showN = W3 < 560 ? 3 : list.length, placed = [];
      var hpx = pxW * .25;
      list.forEach(function (it, i) {
        var sp = it.c.label, vis = i < showN;
        var q = it.p.clone(); q.y += 2.02; q.project(cam);
        if (q.z > 1 || Math.abs(q.x) > 1.04 || Math.abs(q.y) > 1.06) vis = false;
        sp.visible = vis;
        if (!vis) return;
        var visW = 2 * it.d * tanH * cam.aspect, visH = 2 * it.d * tanH;
        var cx = (q.x * .5 + .5) * W3, cy = (-q.y * .5 + .5) * H3;
        var r = { x0: cx - pxW / 2, x1: cx + pxW / 2, y0: cy - hpx / 2, y1: cy + hpx / 2 }, tries = 0;
        while (tries < 4 && placed.some(function (o) { return !(r.x1 < o.x0 || r.x0 > o.x1 || r.y1 < o.y0 || r.y0 > o.y1); })) {
          r.y0 -= hpx * 1.12; r.y1 -= hpx * 1.12; tries++;
        }
        if (r.x0 < 6 || r.x1 > W3 - 6) { sp.visible = false; return; }
        placed.push(r);
        var wW = (pxW / W3) * visW;
        sp.scale.set(wW, wW * .25, 1);
        var lift = ((cy - (r.y0 + r.y1) / 2) / H3) * visH;
        sp.position.set(it.p.x, it.p.y + 2.02 + lift, it.p.z);
      });
      cam.position.lerp(camPos, .08); cam.lookAt(camTarget);
      renderer.render(scene, cam);
    }

    function resize() {
      if (!renderer) return;
      var r = host.getBoundingClientRect();
      W3 = Math.max(200, r.width); H3 = Math.max(220, r.height);
      renderer.setSize(W3, H3, false);
      cam.aspect = W3 / H3; cam.updateProjectionMatrix();
      if (ready) frameView(zone);
    }

    function onPointer(ev) {
      var r = renderer.domElement.getBoundingClientRect();
      var m = new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
      var ray = new THREE.Raycaster(); ray.setFromCamera(m, cam);
      var hits = ray.intersectObjects(Object.keys(chars).map(function (k) { return chars[k].g; }), true);
      if (hits.length) {
        var o = hits[0].object;
        while (o && !o.userData.id) o = o.parent;
        if (o && o.userData.id && onPick) onPick(o.userData.id);
      }
    }

    function init() {
      if (typeof THREE === 'undefined') return false;
      if (renderer) return true;
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      try { renderer.outputEncoding = THREE.sRGBEncoding; } catch (e) { }
      host.appendChild(renderer.domElement);
      cam = new THREE.PerspectiveCamera(42, 1.6, .1, 220);
      cam.position.copy(camPos);
      resize();
      window.addEventListener('resize', resize);
      renderer.domElement.addEventListener('pointerdown', onPointer);
      loadAll(function () {
        build();
        roster.forEach(function (e, i) { makeChar(e, i); });
        ready = true;
        frameView(zone);
        t0 = performance.now();
        if (!raf) raf = requestAnimationFrame(tick);
      });
      return true;
    }

    return {
      init: init, resize: resize, setZone: function (z) { zone = z; if (ready) frameView(z); },
      isReady: function () { return ready; },
      destroy: function () {
        if (raf) cancelAnimationFrame(raf); raf = null;
        timers.forEach(clearTimeout); timers = [];
        window.removeEventListener('resize', resize);
        if (renderer) {
          renderer.domElement.removeEventListener('pointerdown', onPointer);
          renderer.dispose();
          if (renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
        }
        renderer = null; scene = null; chars = {}; ready = false;
      },
      sendTo: function (id, place, dwell, force) { return walkTo(id, place, dwell, force); },
      placeOf: function (id) { return (chars[id] && chars[id].state.place) || 'desk'; }
    };
  }

  return { create: create };
})();
