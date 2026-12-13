/* GHONEIM METAL — التيم 3D: مكتب حقيقي بموديلات بشر GLB (CC0) وإضاءة نهارية وظلال.
   مفيش CDN: three.min.js وGLTFLoader والموديلات كلها من الريبو.
   الحالة بتيجي من الدفتر (team.js) — مفيش حالة متألّفة. الحركة مش مربوطة بالحالة. */

var GM_TEAM_3D = (function () {
  var BASE = 'assets/team/';
  var PEOPLE = ['person-man.glb', 'person-woman.glb'];
  var PROPS = ['desk.glb', 'chairDesk.glb', 'computerScreen.glb', 'computerKeyboard.glb', 'computerMouse.glb',
    'kitchenCoffeeMachine.glb', 'pottedPlant.glb', 'plantSmall1.glb', 'loungeSofa.glb', 'tableCross.glb',
    'bookcaseOpenLow.glb', 'trashcan.glb', 'toilet.glb', 'bathroomSink.glb'];
  var LOADED = null, LOADING = false, WAITERS = [];
  var PLACE_AR = { desk: 'على مكتبه', meet: 'في الاجتماع', brk: 'في البريك', wc: 'في الحمام' };

  function loadAll(cb) {
    if (LOADED) return cb(LOADED);
    WAITERS.push(cb);
    if (LOADING) return;
    LOADING = true;
    var files = PEOPLE.concat(PROPS), out = {}, left = files.length;
    function done() { if (--left === 0) { LOADED = out; var w = WAITERS; WAITERS = []; w.forEach(function (f) { f(out); }); } }
    if (typeof THREE.GLTFLoader !== 'function') { left = 0; LOADED = out; var w0 = WAITERS; WAITERS = []; w0.forEach(function (f) { f(out); }); return; }
    files.forEach(function (f) {
      new THREE.GLTFLoader().load(BASE + f, function (g) { out[f] = g; done(); }, undefined, function () { out[f] = null; done(); });
    });
  }

  function bboxOf(o) { return new THREE.Box3().setFromObject(o); }

  function prop(src, tw, th, td) {
    if (!src) return null;
    var o = src.scene.clone(true), b = bboxOf(o), s = b.getSize(new THREE.Vector3());
    var k = Math.min(tw / s.x, th / s.y, td / s.z);
    o.scale.setScalar(k);
    b = bboxOf(o);
    o.position.set(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
    o.traverse(function (m) { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    return o;
  }
  function tint(o, c, amt) {
    o.traverse(function (m) {
      if (m.isMesh && m.material && m.material.color) {
        m.material = m.material.clone();
        m.material.color.lerp(new THREE.Color(c), amt == null ? .5 : amt);
      }
    });
    return o;
  }
  function chair(o) {
    if (!o) return o;
    o.traverse(function (m) {
      if (m.isMesh && m.material) {
        m.material = new THREE.MeshStandardMaterial({ color: 0x556070, roughness: .75, metalness: .05 });
      }
    });
    return o;
  }
  function solid(c, o) {
    var m = new THREE.MeshStandardMaterial({ color: c, roughness: (o && o.rough) != null ? o.rough : .9, metalness: 0 });
    if (o && o.opacity != null) { m.transparent = true; m.opacity = o.opacity; }
    return m;
  }
  function box(w, h, d, c, o) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), solid(c, o));
    m.castShadow = !!(o && o.cast); m.receiveShadow = true;
    return m;
  }

  function labelCanvas(name, title, color, place) {
    var sub = (place && place !== 'desk') ? (PLACE_AR[place] || title) : title;
    var c = document.createElement('canvas'); c.width = 512; c.height = 128;
    var g = c.getContext('2d'), r = 24;
    g.fillStyle = 'rgba(252,251,248,.98)';
    g.shadowColor = 'rgba(20,41,67,.28)'; g.shadowBlur = 10; g.shadowOffsetY = 3;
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
    g.fillText(sub, 480, 100);
    var t = new THREE.CanvasTexture(c); t.anisotropy = 2;
    return t;
  }
  function dotColor(s) { return s === 'work' ? '#4ade80' : (s === 'wait' ? '#fbbf24' : '#94a3b8'); }

  function create(cfg) {
    var host = cfg.host, roster = cfg.roster, stateOf = cfg.stateOf, onPick = cfg.onPick;
    var reduced = false;
    try { reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { }

    var renderer, scene, cam, raf = null, t0 = performance.now(), W3 = 1, H3 = 1, ready = false;
    var chars = {}, people = [], timers = [], busy = null, nextMove = 0, cursor = 0, c_ro = null;
    var clock = new THREE.Clock();

    /* كاميرا مدارية: بتقرب وتلف، وبتبدأ جوه الأوضة عند المكاتب */
    var VIEW = { tx: 0, ty: .95, tz: -.7, theta: .78, phi: .9, radius: 9.6, min: 1.8, max: 13 };
    var goal = { theta: VIEW.theta, phi: VIEW.phi, radius: VIEW.radius, tx: VIEW.tx, ty: VIEW.ty, tz: VIEW.tz };
    var cur = { theta: VIEW.theta, phi: VIEW.phi, radius: VIEW.radius, tx: VIEW.tx, ty: VIEW.ty, tz: VIEW.tz };

    function seats(n) {
      var out = [];
      for (var i = 0; i < n; i++) {
        var col = i % 3, row = Math.floor(i / 3);
        out.push({ x: -2.8 + col * 2.8 + (row === 1 ? 1.4 : 0), z: -.9 + row * 2.4 });
      }
      return out;
    }
    var ZONES = {
      meet: [{ x: -5.3, z: -4.0 }, { x: -4.5, z: -4.7 }, { x: -5.9, z: -4.9 }],
      brk: [{ x: 4.7, z: -3.5 }, { x: 5.7, z: -4.0 }, { x: 4.2, z: -4.5 }],
      wc: [{ x: 5.9, z: 2.9 }]
    };
    var AISLE = { x: 0.1, z: 0.3 };
    var ROOM = { x0: -6.9, x1: 6.9, z0: -5.4, z1: 4.4, h: 3.2 };

    function build() {
      scene = new THREE.Scene();
      scene.background = new THREE.Color(0xdfe7f1);

      /* إضاءة نهارية: شمس من الشبابيك + سماوي + انعكاسات */
      var pm = new THREE.PMREMGenerator(renderer);
      var envScene = new THREE.Scene();
      envScene.add(new THREE.Mesh(new THREE.BoxGeometry(12, 12, 12), new THREE.MeshBasicMaterial({ color: 0xe7edf5, side: THREE.BackSide })));
      var sky = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      sky.position.set(0, 5.4, 0); sky.rotation.x = Math.PI / 2; envScene.add(sky);
      scene.environment = pm.fromScene(envScene, .04).texture;

      scene.add(new THREE.HemisphereLight(0xf4f7fb, 0xb9c2cc, .38));
      var sun = new THREE.DirectionalLight(0xfff2dc, 1.25);
      sun.position.set(-7, 8, 6); sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.camera.left = -9; sun.shadow.camera.right = 9; sun.shadow.camera.top = 9; sun.shadow.camera.bottom = -9;
      sun.shadow.camera.near = .5; sun.shadow.camera.far = 30; sun.shadow.bias = -.0009;
      scene.add(sun);
      var win = new THREE.DirectionalLight(0xdfeaff, .32); win.position.set(0, 3, -8); scene.add(win);

      function P(name, w, h, d) { return prop(LOADED[name], w, h, d); }
      function at(o, x, z, ry) { if (!o) return null; o.position.x += x; o.position.z += z; if (ry) o.rotation.y = ry; scene.add(o); return o; }

      /* أرضية خشب + سجاد + بلاط المدخل */
      var floor = box(14, .2, 10, 0xc9b89f, { rough: .62 }); floor.position.y = -.1; floor.receiveShadow = true; scene.add(floor);
      var rug = box(9.4, .04, 5.6, 0xdde2ea, { rough: .95 }); rug.position.set(0, .012, -.2); scene.add(rug);
      var tiles = box(5.0, .03, 1.5, 0xe8ebef, { rough: .5 }); tiles.position.set(0, .015, 3.6); scene.add(tiles);

      /* حيطان */
      var back = box(14, ROOM.h, .16, 0xded8ce, { rough: .95 }); back.position.set(0, ROOM.h / 2, -5.5); scene.add(back);
      var rw = box(.16, ROOM.h, 10, 0xded8ce, { rough: .95 }); rw.position.set(7, ROOM.h / 2, 0); scene.add(rw);
      var lw = box(.16, ROOM.h, 10, 0xded8ce, { rough: .95 }); lw.position.set(-7, ROOM.h / 2, 0); scene.add(lw);
      var skirt = box(14, .12, .2, 0xece8e2, { rough: .8 }); skirt.position.set(0, .06, -5.4); scene.add(skirt);

      /* شبابيك بنور نهار + ستارة خفيفة */
      for (var i = 0; i < 4; i++) {
        var gx = -5.4 + i * 3.6;
        var pane = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 1.9),
          new THREE.MeshBasicMaterial({ color: 0xeaf4ff }));
        pane.position.set(gx, 2.0, -5.41); scene.add(pane);
        var fr = box(2.62, .08, .1, 0xffffff, { rough: .6 }); fr.position.set(gx, 1.06, -5.38); scene.add(fr);
        var fr2 = box(2.62, .08, .1, 0xffffff, { rough: .6 }); fr2.position.set(gx, 2.94, -5.38); scene.add(fr2);
        var mull = box(.06, 1.9, .1, 0xffffff, { rough: .6 }); mull.position.set(gx, 2.0, -5.38); scene.add(mull);
      }

      /* لافتة الشركة بالعربي */
      var sc = document.createElement('canvas'); sc.width = 512; sc.height = 128;
      var sg = sc.getContext('2d');
      sg.fillStyle = '#142943'; sg.fillRect(0, 0, 512, 128);
      sg.direction = 'rtl'; sg.textAlign = 'center'; sg.fillStyle = '#fff';
      sg.font = 'bold 66px Tajawal, system-ui, sans-serif';
      sg.fillText('غنيم ميتل', 256, 88);
      var sign = new THREE.Mesh(new THREE.PlaneGeometry(3.4, .85), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc) }));
      sign.position.set(0, 2.62, -5.39); scene.add(sign);

      /* سقف كامل + لمبات غاطسة */
      var ceil = box(14, .1, 10, 0xfbfbfa, { rough: 1 }); ceil.position.set(0, ROOM.h, -.5); scene.add(ceil);
      for (var cx = -1; cx <= 1; cx++) for (var cz = -1; cz <= 1; cz++) {
        var lamp = new THREE.Mesh(new THREE.CylinderGeometry(.22, .22, .04, 18),
          new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffeccb, emissiveIntensity: 2.2, roughness: .4 }));
        lamp.position.set(cx * 4.0, ROOM.h - .06, -3.4 + cz * 3.2); scene.add(lamp);
      }

      /* مكاتب */
      seats(roster.length).forEach(function (p) {
        var g2 = new THREE.Group();
        var d = P('desk.glb', 2.05, .76, .95); if (d) g2.add(d);
        var ch = chair(P('chairDesk.glb', .6, 1.02, .6)); if (ch) { ch.position.z = .78; ch.rotation.y = Math.PI; g2.add(ch); }
        var scr = P('computerScreen.glb', .58, .4, .2); if (scr) { scr.position.set(0, .76, -.24); scr.rotation.y = Math.PI; g2.add(scr); }
        var kb = P('computerKeyboard.glb', .44, .03, .15); if (kb) { kb.position.set(0, .765, .06); g2.add(kb); }
        var ms = P('computerMouse.glb', .07, .03, .09); if (ms) { ms.position.set(.28, .765, .1); g2.add(ms); }
        g2.position.set(p.x, 0, p.z); scene.add(g2);
      });

      /* قاعة اجتماعات زجاجية */
      var glassMat = new THREE.MeshPhysicalMaterial({ color: 0xdff0fa, metalness: 0, roughness: .06, transparent: true, opacity: .22, transmission: 0, envMapIntensity: 1.2 });
      var mw = new THREE.Mesh(new THREE.BoxGeometry(3.7, 2.6, .05), glassMat); mw.position.set(-5.0, 1.3, -3.0); scene.add(mw);
      var mw2 = new THREE.Mesh(new THREE.BoxGeometry(.05, 2.6, 2.0), glassMat); mw2.position.set(-3.2, 1.3, -4.0); scene.add(mw2);
      [[-5.0, 2.62, -3.0, 3.8, .08, .08], [-6.8, 1.3, -3.0, .08, 2.7, .08], [-3.2, 1.3, -3.0, .08, 2.7, .08], [-3.2, 2.62, -4.0, .08, .08, 2.0], [-5.0, .04, -3.0, 3.8, .08, .08]].forEach(function (q) {
        var f = box(q[3], q[4], q[5], 0xffffff, { rough: .5 }); f.position.set(q[0], q[1], q[2]); scene.add(f);
      });
      var mdoor = new THREE.Mesh(new THREE.BoxGeometry(.86, 2.2, .04), glassMat); mdoor.position.set(-4.3, 1.1, -2.97); scene.add(mdoor);
      var mt = P('tableCross.glb', 2.5, .74, 1.2); if (mt) at(mt, -5.0, -4.4);
      for (var mi = 0; mi < 6; mi++) {
        var mc = chair(P('chairDesk.glb', .55, .95, .55));
        if (!mc) break;
        var a = (mi / 6) * Math.PI * 2;
        mc.position.x += Math.cos(a) * 1.15; mc.position.z += Math.sin(a) * .75;
        mc.rotation.y = -a + Math.PI / 2; scene.add(mc);
      }
      var wb = box(2.0, .95, .04, 0xffffff, { rough: .7 }); wb.position.set(-5.0, 1.9, -5.36); scene.add(wb);

      /* بريك */
      var ct = box(2.2, .9, .6, 0xe6e0d6, { rough: .8 }); ct.position.set(5.2, .45, -5.0); ct.castShadow = true; scene.add(ct);
      var cm = P('kitchenCoffeeMachine.glb', .4, .48, .36); if (cm) at(cm, 5.5, -5.0);
      var sof = P('loungeSofa.glb', 1.9, .75, .85); if (sof) { sof.rotation.y = Math.PI / 2; at(sof, 6.1, -3.6); }

      /* حمام */
      var wcw = box(2.0, 2.4, .08, 0xe9eef3, { rough: .8 }); wcw.position.set(5.9, 1.2, 1.9); scene.add(wcw);
      var wcw2 = box(.08, 2.4, 1.9, 0xe9eef3, { rough: .8 }); wcw2.position.set(4.9, 1.2, 2.85); scene.add(wcw2);
      var wct = P('toilet.glb', .62, .78, .62); if (wct) { wct.rotation.y = -Math.PI / 2; at(wct, 6.2, 3.2); }
      var wcs = P('bathroomSink.glb', .7, .85, .45); if (wcs) { wcs.rotation.y = -Math.PI / 2; at(wcs, 5.2, 2.5); }

      /* نباتات + رف + سلة */
      [[-6.4, 1.5, 'pottedPlant.glb'], [6.4, .4, 'plantSmall1.glb'], [-6.4, -1.6, 'plantSmall1.glb'], [2.4, -5.0, 'pottedPlant.glb'], [3.2, 3.0, 'pottedPlant.glb']].forEach(function (q) {
        var pl = P(q[2], 1.0, 1.4, 1.0); if (pl) at(pl, q[0], q[1]);
      });
      var bk = P('bookcaseOpenLow.glb', 1.4, 1.05, .45); if (bk) { bk.rotation.y = -Math.PI / 2; at(bk, 6.8, -.6); }
      var tr = P('trashcan.glb', .42, .55, .42); if (tr) at(tr, 2.6, 1.0);
    }

    /* ---------- الأشخاص: موديلات GLB حقيقية، قعدة على المكتب، مشي، تنفّس ---------- */
    var QX = new THREE.Quaternion();
    function rotX(bone, ang) { QX.setFromAxisAngle(new THREE.Vector3(1, 0, 0), ang); bone.quaternion.multiply(QX); }

    function makePerson(e, i) {
      var src = LOADED[PEOPLE[i % PEOPLE.length]];
      var g = new THREE.Group();
      var c = { g: g, idx: i, state: { place: 'desk', until: 0 }, walk: null, dataState: stateOf(e.id), lastState: 0, mode: '', t: Math.random() * 6 };
      if (src && THREE.SkeletonUtils) {
        var model = THREE.SkeletonUtils.clone(src.scene);
        model.scale.setScalar(1.0 + (i % 3) * .02);
        model.traverse(function (m) {
          if (m.isMesh) {
            m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
            if (m.material && m.material.color) {
              m.material = m.material.clone();
              m.material.roughness = .85; m.material.metalness = 0;
              if (i % 2) m.material.color.lerp(new THREE.Color(0x2f4a6d), .16);
              else m.material.color.lerp(new THREE.Color(0x6b5a3f), .12);
            }
          }
        });
        g.add(model);
        c.model = model;
        var mixer = new THREE.AnimationMixer(model);
        var wclip = (src.animations || []).filter(function (a) { return /walk/i.test(a.name); })[0];
        c.walkAction = wclip ? mixer.clipAction(wclip) : null;
        c.mixer = mixer;
        var names = ['LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'LeftFoot', 'RightFoot', 'Spine', 'Spine01', 'Spine02', 'Neck', 'Head', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm'];
        c.bones = {}; c.rest = {};
        names.forEach(function (n) { var b = model.getObjectByName(n); if (b) { c.bones[n] = b; c.rest[n] = b.quaternion.clone(); } });
      }
      var sh = new THREE.Mesh(new THREE.CircleGeometry(.34, 18), new THREE.MeshBasicMaterial({ color: 0x1a2634, transparent: true, opacity: .18 }));
      sh.rotation.x = -Math.PI / 2; sh.position.y = .02; g.add(sh);
      var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelCanvas(e.name, e.title, dotColor(stateOf(e.id)), 'desk'), transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
      sp.renderOrder = 30; scene.add(sp);
      c.label = sp;
      g.userData.id = e.id;
      var s = seats(roster.length)[i];
      g.position.set(s.x, 0, s.z + .78);
      g.rotation.y = Math.PI;
      scene.add(g);
      chars[e.id] = c; people.push(c);
      setMode(c, 'sit');
      return c;
    }

    function setMode(c, mode) {
      if (c.mode === mode) return;
      c.mode = mode;
      if (!c.bones) return;
      Object.keys(c.bones).forEach(function (k) { c.bones[k].quaternion.copy(c.rest[k]); });
      if (c.model) c.model.position.y = 0;
      if (c.walkAction) { c.walkAction.stop(); }
      if (mode === 'walk' && c.walkAction) {
        c.walkAction.reset(); c.walkAction.setEffectiveWeight(1); c.walkAction.play();
        return;
      }
      if (mode === 'sit') {
        if (c.bones.LeftUpLeg) rotX(c.bones.LeftUpLeg, -1.35);
        if (c.bones.RightUpLeg) rotX(c.bones.RightUpLeg, -1.35);
        if (c.bones.LeftLeg) rotX(c.bones.LeftLeg, 1.35);
        if (c.bones.RightLeg) rotX(c.bones.RightLeg, 1.35);
        if (c.bones.LeftArm) rotX(c.bones.LeftArm, -.55);
        if (c.bones.RightArm) rotX(c.bones.RightArm, -.55);
        if (c.bones.LeftForeArm) rotX(c.bones.LeftForeArm, -.55);
        if (c.bones.RightForeArm) rotX(c.bones.RightForeArm, -.55);
        if (c.model) c.model.position.y = -.9;
      }
    }

    function refreshLabel(id) {
      var c = chars[id], e = roster.filter(function (x) { return x.id === id; })[0];
      if (!c || !e) return;
      c.label.material.map.dispose(); c.label.material.dispose();
      c.label.material = new THREE.SpriteMaterial({ map: labelCanvas(e.name, e.title, dotColor(stateOf(id)), c.state.place), transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
      c.dataState = stateOf(id);
    }

    function seatOf(id) {
      var c = chars[id], st = c.state;
      if (st.place === 'desk') { var d = seats(roster.length)[c.idx]; return { x: d.x, z: d.z + .78 }; }
      var arr = ZONES[st.place] || ZONES.brk;
      return arr[c.idx % arr.length];
    }

    function walkTo(id, place, dwell, force) {
      var c = chars[id];
      if (!ready || !c) return false;
      if (busy && !force && busy !== id) return false;
      busy = id;
      c.state.place = place;
      refreshLabel(id);
      setMode(c, 'walk');
      var to = seatOf(id), from = { x: c.g.position.x, z: c.g.position.z };
      var path = [from, { x: AISLE.x, z: from.z }, { x: AISLE.x, z: to.z }, to];
      var k = 1, stepMs = 720;
      function step() {
        if (k >= path.length) {
          busy = null; c.walk = null; c.state.until = performance.now() + (dwell || 0);
          setMode(c, (place === 'desk' || place === 'meet') ? 'sit' : 'idle');
          refreshLabel(id);
          nextMove = performance.now() + 5000 + Math.random() * 4000;
          return;
        }
        var p = path[k++];
        c.walk = { fx: c.g.position.x, fz: c.g.position.z, tx: p.x, tz: p.z, at: performance.now(), dur: reduced ? 1 : stepMs };
        timers.push(setTimeout(step, reduced ? 0 : stepMs + 20));
      }
      step();
      return true;
    }

    /* ---------- كاميرا: مدار + قرصة + زرار ---------- */
    function clampCam(p) {
      p.x = Math.min(ROOM.x1 - .35, Math.max(ROOM.x0 + .35, p.x));
      p.z = Math.min(ROOM.z1 - .35, Math.max(ROOM.z0 + .35, p.z));
      p.y = Math.min(2.85, Math.max(1.05, p.y));
      return p;
    }
    function camPoint() {
      var r = cur.radius, ph = cur.phi, th = cur.theta;
      return clampCam(new THREE.Vector3(
        cur.tx + r * Math.sin(ph) * Math.sin(th),
        cur.ty + r * Math.cos(ph),
        cur.tz + r * Math.sin(ph) * Math.cos(th)
      ));
    }
    function zoomBy(d) {
      goal.radius = Math.min(VIEW.max, Math.max(VIEW.min, goal.radius + d));
    }
    function resetView() {
      goal.theta = VIEW.theta; goal.phi = VIEW.phi; goal.radius = VIEW.radius;
      goal.tx = VIEW.tx; goal.ty = VIEW.ty; goal.tz = VIEW.tz;
    }

    var ptrs = {}, dragging = false, lastX = 0, lastY = 0, pinch0 = 0, rad0 = 0;
    function onDown(ev) {
      ptrs[ev.pointerId] = { x: ev.clientX, y: ev.clientY };
      if (Object.keys(ptrs).length === 1) { dragging = true; lastX = ev.clientX; lastY = ev.clientY; }
      if (Object.keys(ptrs).length === 2) {
        var ids = Object.keys(ptrs);
        pinch0 = Math.hypot(ptrs[ids[0]].x - ptrs[ids[1]].x, ptrs[ids[0]].y - ptrs[ids[1]].y);
        rad0 = goal.radius;
        dragging = false;
      }
    }
    function onMove(ev) {
      if (!ptrs[ev.pointerId]) return;
      ptrs[ev.pointerId] = { x: ev.clientX, y: ev.clientY };
      var ids = Object.keys(ptrs);
      if (ids.length >= 2) {
        var d = Math.hypot(ptrs[ids[0]].x - ptrs[ids[1]].x, ptrs[ids[0]].y - ptrs[ids[1]].y);
        if (pinch0 > 10) goal.radius = Math.min(VIEW.max, Math.max(VIEW.min, rad0 * (pinch0 / Math.max(10, d))));
        return;
      }
      if (!dragging) return;
      var dx = ev.clientX - lastX, dy = ev.clientY - lastY;
      lastX = ev.clientX; lastY = ev.clientY;
      goal.theta -= dx * .006;
      goal.phi = Math.min(1.62, Math.max(.42, goal.phi - dy * .005));
    }
    function onUp(ev) {
      delete ptrs[ev.pointerId];
      if (Object.keys(ptrs).length === 0) dragging = false;
      pinch0 = 0;
    }
    function onWheel(ev) { ev.preventDefault(); zoomBy(ev.deltaY * .0016); }

    function tick() {
      if (!renderer) return;
      raf = requestAnimationFrame(tick);
      var dt = Math.min(.05, clock.getDelta());
      var now = performance.now();

      people.forEach(function (c) {
        if (c.mixer && c.mode === 'walk') c.mixer.update(dt);
        var w = c.walk;
        if (w) {
          var p = Math.min(1, (now - w.at) / w.dur);
          c.g.position.x = w.fx + (w.tx - w.fx) * p;
          c.g.position.z = w.fz + (w.tz - w.fz) * p;
          var dx = w.tx - w.fx, dz = w.tz - w.fz;
          if (Math.abs(dx) + Math.abs(dz) > .002) c.g.rotation.y = Math.atan2(dx, dz) + Math.PI;
          if (p >= 1) c.walk = null;
        }
        /* تنفّس خفيف لو واقف أو قاعد */
        if (c.bones && c.bones.Spine01 && c.mode !== 'walk') {
          c.t += dt;
          var br = Math.sin(c.t * 1.7) * .022;
          c.bones.Spine01.quaternion.copy(c.rest.Spine01);
          QX.setFromAxisAngle(new THREE.Vector3(1, 0, 0), br);
          c.bones.Spine01.quaternion.multiply(QX);
          if (c.bones.Head) {
            c.bones.Head.quaternion.copy(c.rest.Head);
            QX.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.sin(c.t * .5) * .09);
            c.bones.Head.quaternion.multiply(QX);
          }
        }
        if (!c.lastState || now - c.lastState > 1500) {
          c.lastState = now;
          if (c.dataState !== stateOf(c.g.userData.id)) refreshLabel(c.g.userData.id);
        }
      });

      /* حركة دايمة: من أول ثانية، ومش مربوطة بالحالة */
      if (ready && !reduced) {
        if (!busy && now > nextMove) {
          var free = roster.filter(function (e) { return !e.off && chars[e.id] && chars[e.id].state.place === 'desk'; });
          if (free.length) {
            var e2 = free[cursor % free.length]; cursor++;
            var r = Math.random();
            walkTo(e2.id, r < .62 ? 'brk' : (r < .85 ? 'meet' : 'wc'), 9000);
          }
          nextMove = now + 4200 + Math.random() * 3200;
        }
        if (!busy) people.forEach(function (c) {
          var s = c.state;
          if (s.place !== 'desk' && s.until && now > s.until) walkTo(c.g.userData.id, 'desk', 0);
        });
      }

      /* اللوحات: حجم ثابت على الشاشة + مفيش تراكب + مفيش بره الكادر */
      var pxW = W3 < 560 ? 112 : 132, tanH = Math.tan(cam.fov * Math.PI / 360);
      var list = people.map(function (c) {
        var p = new THREE.Vector3(); c.g.getWorldPosition(p);
        return { c: c, d: cam.position.distanceTo(p), p: p };
      }).sort(function (a, b) { return a.d - b.d; });
      var showN = W3 < 560 ? 4 : list.length, placed = [], hpx = pxW * .25;
      list.forEach(function (it, i) {
        var sp = it.c.label, vis = i < showN;
        var q = it.p.clone(); q.y += 2.0; q.project(cam);
        if (q.z > 1 || Math.abs(q.x) > 1.04 || Math.abs(q.y) > 1.06) vis = false;
        sp.visible = vis;
        if (!vis) return;
        var visW = 2 * it.d * tanH * cam.aspect, visH = 2 * it.d * tanH;
        var cx = (q.x * .5 + .5) * W3, cy = (-q.y * .5 + .5) * H3;
        var rr = { x0: cx - pxW / 2, x1: cx + pxW / 2, y0: cy - hpx / 2, y1: cy + hpx / 2 }, tries = 0;
        while (tries < 4 && placed.some(function (o) { return !(rr.x1 < o.x0 || rr.x0 > o.x1 || rr.y1 < o.y0 || rr.y0 > o.y1); })) {
          rr.y0 -= hpx * 1.12; rr.y1 -= hpx * 1.12; tries++;
        }
        if (rr.x0 < 6 || rr.x1 > W3 - 6) { sp.visible = false; return; }
        placed.push(rr);
        var wW = (pxW / W3) * visW;
        sp.scale.set(wW, wW * .25, 1);
        var lift = ((cy - (rr.y0 + rr.y1) / 2) / H3) * visH;
        sp.position.set(it.p.x, it.p.y + 2.0 + lift, it.p.z);
      });

      /* سلاسة الكاميرا */
      cur.theta += (goal.theta - cur.theta) * .18;
      cur.phi += (goal.phi - cur.phi) * .18;
      cur.radius += (goal.radius - cur.radius) * .18;
      cur.tx += (goal.tx - cur.tx) * .12; cur.ty += (goal.ty - cur.ty) * .12; cur.tz += (goal.tz - cur.tz) * .12;
      var cp = camPoint();
      cam.position.copy(cp);
      cam.lookAt(cur.tx, cur.ty, cur.tz);
      renderer.render(scene, cam);
    }

    function resize() {
      if (!renderer) return;
      var r = host.getBoundingClientRect();
      W3 = Math.max(200, r.width); H3 = Math.max(220, r.height);
      renderer.setSize(W3, H3, false);
      renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%';
      cam.aspect = W3 / H3; cam.updateProjectionMatrix();
    }

    function onPointerUpPick(ev) {
      if (dragging || Object.keys(ptrs).length) return;
      var r = renderer.domElement.getBoundingClientRect();
      var m = new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
      var ray = new THREE.Raycaster(); ray.setFromCamera(m, cam);
      var hits = ray.intersectObjects(people.map(function (c) { return c.g; }), true);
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
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
      try {
        renderer.outputEncoding = THREE.sRGBEncoding;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = .84;
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      } catch (e) { }
      host.appendChild(renderer.domElement);
      cam = new THREE.PerspectiveCamera(66, 1.4, .05, 120);
      resize();
      window.addEventListener('resize', resize);
      if (window.ResizeObserver) { try { var ro = new ResizeObserver(function () { resize(); }); ro.observe(host); c_ro = ro; } catch (e) { } }
      renderer.domElement.style.touchAction = 'none';
      renderer.domElement.addEventListener('pointerdown', onDown);
      renderer.domElement.addEventListener('pointermove', onMove);
      renderer.domElement.addEventListener('pointerup', onUp);
      renderer.domElement.addEventListener('pointercancel', onUp);
      renderer.domElement.addEventListener('pointerup', onPointerUpPick);
      renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
      loadAll(function () {
        build();
        roster.forEach(function (e, i) { makePerson(e, i); });
        ready = true;
        resize();
        setTimeout(resize, 60); setTimeout(resize, 260); setTimeout(resize, 700);
        nextMove = performance.now() + 400;
        clock.start();
        if (!raf) raf = requestAnimationFrame(tick);
      });
      return true;
    }

    return {
      init: init, resize: resize,
      setZone: function (z) {
        if (z === 'all') resetView();
        else if (z === 'desks') { goal.tx = 0; goal.ty = 1.05; goal.tz = -.4; goal.radius = 4.2; }
        else if (z === 'meet') { goal.tx = -5.0; goal.ty = 1.0; goal.tz = -4.0; goal.radius = 3.4; }
        else if (z === 'brk') { goal.tx = 5.0; goal.ty = 1.0; goal.tz = -3.8; goal.radius = 3.2; }
        else if (z === 'wc') { goal.tx = 5.6; goal.ty = 1.0; goal.tz = 2.8; goal.radius = 2.6; }
      },
      isReady: function () { return ready; },
      zoom: function (d) { zoomBy(d); },
      resetView: resetView,
      getView: function () { return { theta: cur.theta, phi: cur.phi, radius: cur.radius }; },
      destroy: function () {
        if (raf) cancelAnimationFrame(raf); raf = null;
        timers.forEach(clearTimeout); timers = [];
        window.removeEventListener('resize', resize);
        if (c_ro) { try { c_ro.disconnect(); } catch (e) { } c_ro = null; }
        if (renderer) {
          var el = renderer.domElement;
          el.removeEventListener('pointerdown', onDown); el.removeEventListener('pointermove', onMove);
          el.removeEventListener('pointerup', onUp); el.removeEventListener('pointercancel', onUp);
          el.removeEventListener('pointerup', onPointerUpPick); el.removeEventListener('wheel', onWheel);
          renderer.dispose();
          if (el.parentNode) el.parentNode.removeChild(el);
        }
        renderer = null; scene = null; chars = {}; people = []; ready = false;
      },
      sendTo: function (id, place, dwell, force) { return walkTo(id, place, dwell, force); },
      callMeeting: function () {
        var free = roster.filter(function (e) { return !e.off && chars[e.id] && chars[e.id].state.place === 'desk'; });
        var n = 0;
        for (var i = 0; i < free.length && n < 3; i++) { if (walkTo(free[i].id, 'meet', 20000, true)) n++; }
        return n;
      },
      placeOf: function (id) { return (chars[id] && chars[id].state.place) || 'desk'; }
    };
  }

  return { create: create };
})();
