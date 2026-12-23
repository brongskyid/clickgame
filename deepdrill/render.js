/* DEEP DRILL — render.js : scene Three.js (UMD r159). Poros vertikal, bor, rig, partikel.
 * Tidak menyimpan state game; membaca g.s tiap frame. */
(function (root) {
  'use strict';
  var R = {}, T = root.THREE;
  var CFG, g, Core, renderer, scene, camera, clock = 0;
  var rings = [], RING_N = 44, flecks, FLECK_PER_RING = 7, fleckDummy, floor, drill, drillHead, drillBit, headlamp, lampSprite, glowSprite;
  var rigMeshes = [], rigGroup, rigCounts = {};
  var debris, debrisVel, debrisLife, DEBRIS_N = 600, dust, dustVel, DUST_N = 160, stars;
  var surface, buildings = [];
  var vein = null, veinMesh;
  var shake = 0, holdOn = false, overdrive = false, fovPunch = 0, quality = 2;
  var displayDepth = 0, timelapseFrom = null, timelapseTo = 0, timelapseT = 0, timelapseDur = 0;
  var targetFog = new T.Color(), curFog = new T.Color(), tmpC = new T.Color(), tmpV = new T.Vector3();
  var flashEl, fadeEl, collapseAnim = null;
  var V;

  /* ---------- depth -> y visual ---------- */
  function visualDepth(d) {
    var st = CFG.strata, i = Core.stratumIndex(d), s = st[i], per = V.ringsPerStratum * V.ringHeight;
    var frac;
    if (i + 1 < st.length) frac = (d - s.from) / (st[i + 1].from - s.from);
    else frac = d > s.from ? Math.log10(d / s.from) : 0; // lapisan terakhir: tiap x10 = satu band
    return i * per + Math.max(0, frac) * per;
  }
  function slotStratum(slot) { // ring slot (0..) -> index strata
    if (slot < 0) return -1;
    return Math.min(CFG.strata.length - 1, Math.floor(slot / V.ringsPerStratum));
  }

  /* ---------- ring ---------- */
  function hexJitter(hex, amt) {
    tmpC.setHex(hex); var hsl = {}; tmpC.getHSL(hsl);
    tmpC.setHSL(hsl.h + (Math.random() - 0.5) * 0.02, Math.max(0, Math.min(1, hsl.s + (Math.random() - 0.5) * amt)), Math.max(0, Math.min(1, hsl.l * (1 + (Math.random() - 0.5) * amt * 2))));
    return tmpC;
  }
  function makeRingGeo() {
    var geo = new T.CylinderGeometry(V.shaftRadius, V.shaftRadius, V.ringHeight, 12, 1, true).toNonIndexed();
    // sedikit distorsi radial biar tidak sempurna
    var pos = geo.attributes.position; var v = new T.Vector3();
    for (var i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); var a = Math.atan2(v.z, v.x), rr = 1 + 0.05 * Math.sin(a * 5 + v.y * 2.1) + 0.04 * Math.cos(a * 11); pos.setXYZ(i, v.x * rr, v.y, v.z * rr); }
    geo.setAttribute('color', new T.BufferAttribute(new Float32Array(pos.count * 3), 3));
    geo.computeVertexNormals();
    return geo;
  }
  function colorRing(ring, si) {
    var st = CFG.strata[Math.max(0, si)], col = ring.geometry.attributes.color, n = col.count;
    for (var f = 0; f < n; f += 3) {
      var c = hexJitter(st.wall, 0.25);
      if (Math.random() < 0.06 + si * 0.01) c = hexJitter(st.accent, 0.2);
      for (var k = 0; k < 3; k++) col.setXYZ(f + k, c.r, c.g, c.b);
    }
    col.needsUpdate = true;
    // flecks
    var base = ring.userData.idx * FLECK_PER_RING;
    var em = st.emissive !== 0 || si >= 3;
    for (var i = 0; i < FLECK_PER_RING; i++) {
      var id = base + i;
      if (!em || Math.random() > 0.55 + si * 0.05) { fleckDummy.position.set(0, -9999, 0); fleckDummy.scale.set(0.001, 0.001, 0.001); }
      else {
        var a = Math.random() * Math.PI * 2, r = V.shaftRadius * 0.96;
        fleckDummy.position.set(Math.cos(a) * r, ring.position.y + (Math.random() - 0.5) * V.ringHeight, Math.sin(a) * r);
        fleckDummy.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
        var s = 0.1 + Math.random() * 0.26; fleckDummy.scale.set(s, s * (1 + Math.random()), s);
        flecks.setColorAt(id, tmpC.setHex(st.accent));
      }
      fleckDummy.updateMatrix(); flecks.setMatrixAt(id, fleckDummy.matrix);
    }
    flecks.instanceMatrix.needsUpdate = true; if (flecks.instanceColor) flecks.instanceColor.needsUpdate = true;
  }
  function placeRings(vd) {
    var top = Math.floor(vd / V.ringHeight) - 8;
    for (var i = 0; i < RING_N; i++) {
      var slot = top + i, ring = rings[(slot % RING_N + RING_N) % RING_N];
      if (ring.userData.slot !== slot) {
        ring.userData.slot = slot;
        ring.position.y = -slot * V.ringHeight - V.ringHeight / 2;
        ring.rotation.set(0, (slot * 0.37) % (Math.PI * 2), 0);
        ring.scale.set(1, 1, 1);
        var si = slotStratum(slot);
        ring.visible = slot >= 0;
        if (slot >= 0) colorRing(ring, si);
        else { var base = ring.userData.idx * FLECK_PER_RING; for (var k = 0; k < FLECK_PER_RING; k++) { fleckDummy.position.set(0, -9999, 0); fleckDummy.scale.set(0.001, 0.001, 0.001); fleckDummy.updateMatrix(); flecks.setMatrixAt(base + k, fleckDummy.matrix); } flecks.instanceMatrix.needsUpdate = true; }
      }
    }
  }

  /* ---------- rigs ---------- */
  function rigGeometry(i) {
    switch (i) {
      case 0: return new T.BoxGeometry(0.5, 0.7, 0.5);
      case 1: return new T.CylinderGeometry(0.3, 0.4, 0.9, 6);
      case 2: return new T.BoxGeometry(1.1, 0.25, 0.5);
      case 3: return new T.BoxGeometry(0.6, 0.6, 0.6);
      case 4: return new T.CylinderGeometry(0.12, 0.2, 1.3, 6);
      case 5: return new T.SphereGeometry(0.45, 6, 5);
      case 6: return new T.TorusGeometry(0.4, 0.12, 6, 10);
      default: return new T.OctahedronGeometry(0.55, 0);
    }
  }
  var RIG_COLORS = [0x9a7a50, 0x8a8a90, 0x6a7a50, 0xc04030, 0x40c0e0, 0xe06020, 0xa060e0, 0xd0d0ff];
  function buildRigs() {
    rigGroup = new T.Group(); drill.add(rigGroup);
    for (var i = 0; i < CFG.rigs.length; i++) {
      var mat = new T.MeshPhongMaterial({ color: RIG_COLORS[i], flatShading: true, shininess: 20, emissive: i >= 4 ? RIG_COLORS[i] : 0x000000, emissiveIntensity: i >= 4 ? 0.35 : 0 });
      var m = new T.InstancedMesh(rigGeometry(i), mat, V.maxVisibleRigsPerType);
      m.count = 0; m.frustumCulled = false; rigGroup.add(m); rigMeshes.push(m);
    }
  }
  R.setRigs = function (counts) {
    rigCounts = counts;
    for (var i = 0; i < CFG.rigs.length; i++) {
      var c = counts[CFG.rigs[i].id] || 0, vis = Math.min(V.maxVisibleRigsPerType, c);
      rigMeshes[i].count = vis;
      rigMeshes[i].userData.scale = 1 + Math.min(1.2, Math.log10(Math.max(1, c)) * 0.35);
    }
  };
  function layoutRigs(t) {
    for (var i = 0; i < rigMeshes.length; i++) {
      var m = rigMeshes[i], n = m.count, sc = m.userData.scale || 1;
      for (var k = 0; k < n; k++) {
        var a = i * 0.785 + k * 0.52 + t * 0.03, r = V.shaftRadius - 0.75, y = 0.2 + (k % 6) * 0.62 + Math.floor(k / 6) * 0.3 + Math.sin(t * 2 + k + i) * 0.06;
        fleckDummy.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
        fleckDummy.rotation.set(0, -a + Math.PI / 2, i === 4 ? 0.5 : 0);
        fleckDummy.scale.set(sc * 0.6, sc * 0.6, sc * 0.6);
        fleckDummy.updateMatrix(); m.setMatrixAt(k, fleckDummy.matrix);
      }
      m.instanceMatrix.needsUpdate = true;
    }
  }

  /* ---------- particles ---------- */
  function makePoints(n, size, opacity) {
    var geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute('color', new T.BufferAttribute(new Float32Array(n * 3), 3));
    var mat = new T.PointsMaterial({ size: size, vertexColors: true, transparent: true, opacity: opacity, depthWrite: false, sizeAttenuation: true });
    var p = new T.Points(geo, mat); p.frustumCulled = false; return p;
  }
  function spawnDebris(n, strong, accentOnly) {
    var st = CFG.strata[Core.stratumIndex(g.s.depth)], pos = debris.geometry.attributes.position, col = debris.geometry.attributes.color;
    var fy = drill.position.y - 1.2;
    for (var i = 0; i < n; i++) {
      var id = debrisNext; debrisNext = (debrisNext + 1) % DEBRIS_N;
      var a = Math.random() * Math.PI * 2, r = Math.random() * 1.5;
      pos.setXYZ(id, Math.cos(a) * r, fy, Math.sin(a) * r);
      var sp = (strong ? 7 : 4) * (0.5 + Math.random());
      debrisVel[id * 3] = Math.cos(a) * sp * 0.6; debrisVel[id * 3 + 1] = sp * (0.6 + Math.random() * 0.8); debrisVel[id * 3 + 2] = Math.sin(a) * sp * 0.6;
      debrisLife[id] = 0.6 + Math.random() * 0.6;
      var c = (accentOnly || Math.random() < 0.3) ? hexJitter(st.accent, 0.2) : hexJitter(st.wall, 0.4);
      col.setXYZ(id, c.r * 1.3, c.g * 1.3, c.b * 1.3);
    }
    pos.needsUpdate = true; col.needsUpdate = true;
  }
  var debrisNext = 0;
  function updateDebris(dt) {
    var pos = debris.geometry.attributes.position, any = false;
    for (var i = 0; i < DEBRIS_N; i++) {
      if (debrisLife[i] <= 0) continue; any = true;
      debrisLife[i] -= dt; debrisVel[i * 3 + 1] -= 18 * dt;
      pos.setXYZ(i, pos.getX(i) + debrisVel[i * 3] * dt, pos.getY(i) + debrisVel[i * 3 + 1] * dt, pos.getZ(i) + debrisVel[i * 3 + 2] * dt);
      if (debrisLife[i] <= 0) pos.setXYZ(i, 0, -99999, 0);
    }
    if (any) pos.needsUpdate = true;
  }
  function updateDust(dt, si) {
    var pos = dust.geometry.attributes.position, col = dust.geometry.attributes.color, cy = drill.position.y, up = si >= 5; // magma+ : bara naik
    var st = CFG.strata[si];
    for (var i = 0; i < DUST_N; i++) {
      var x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (y < -99990 || Math.abs(y - cy) > 14 || Math.random() < 0.002) {
        var a = Math.random() * Math.PI * 2, r = Math.random() * (V.shaftRadius - 0.5);
        x = Math.cos(a) * r; z = Math.sin(a) * r; y = cy + (Math.random() - 0.5) * 20;
        dustVel[i * 3] = (Math.random() - 0.5) * 0.3; dustVel[i * 3 + 1] = up ? 0.8 + Math.random() : -0.2 - Math.random() * 0.4; dustVel[i * 3 + 2] = (Math.random() - 0.5) * 0.3;
        var c = hexJitter(si >= 3 ? st.accent : st.wall, 0.3); var b = si >= 3 ? 1.2 : 0.7; col.setXYZ(i, c.r * b, c.g * b, c.b * b);
      }
      pos.setXYZ(i, x + dustVel[i * 3] * dt, y + dustVel[i * 3 + 1] * dt, z + dustVel[i * 3 + 2] * dt);
    }
    pos.needsUpdate = true; col.needsUpdate = true;
  }

  /* ---------- surface ---------- */
  function buildSurface() {
    surface = new T.Group();
    var ground = new T.Mesh(new T.RingGeometry(V.shaftRadius + 0.3, 80, 24, 1), new T.MeshPhongMaterial({ color: 0x3a3630, flatShading: true, side: T.DoubleSide }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = 0.0; surface.add(ground);
    var rim = new T.Mesh(new T.TorusGeometry(V.shaftRadius + 0.4, 0.35, 6, 16), new T.MeshPhongMaterial({ color: 0x6a6a70, flatShading: true }));
    rim.rotation.x = Math.PI / 2; rim.position.y = 0.2; surface.add(rim);
    // headframe
    var steel = new T.MeshPhongMaterial({ color: 0x8a4a2a, flatShading: true });
    for (var i = 0; i < 4; i++) { var leg = new T.Mesh(new T.BoxGeometry(0.4, 9, 0.4), steel); var a = i * Math.PI / 2 + Math.PI / 4; leg.position.set(Math.cos(a) * 7.6, 4.5, Math.sin(a) * 7.6); leg.rotation.y = -a; leg.rotation.z = Math.cos(a) * 0.22; leg.rotation.x = -Math.sin(a) * 0.22; surface.add(leg); }
    var top = new T.Mesh(new T.TorusGeometry(2.4, 0.28, 6, 12), steel); top.rotation.x = Math.PI / 2; top.position.y = 9.2; surface.add(top);
    var wheel = new T.Mesh(new T.TorusGeometry(1.1, 0.15, 6, 12), new T.MeshPhongMaterial({ color: 0xc08040, flatShading: true })); wheel.position.set(2.6, 10.2, 0); surface.add(wheel); surface.userData.wheel = wheel;
    var sky = new T.Mesh(new T.SphereGeometry(200, 12, 8), new T.MeshBasicMaterial({ color: 0x0b0d14, side: T.BackSide })); sky.position.y = 0; surface.add(sky); surface.userData.sky = sky;
    var moon = new T.DirectionalLight(0x9fb0ff, 0); moon.position.set(20, 30, -10); surface.add(moon); surface.userData.moon = moon;
    var warm = new T.PointLight(0xffb060, 0, 60, 2); warm.position.set(0, 12, 0); surface.add(warm); surface.userData.warm = warm;
    scene.add(surface);
  }
  R.setBuildings = function (n) {
    buildings.forEach(function (b) { surface.remove(b); }); buildings = [];
    var mats = [new T.MeshPhongMaterial({ color: 0x4a4a52, flatShading: true }), new T.MeshPhongMaterial({ color: 0x5a4a3a, flatShading: true }), new T.MeshPhongMaterial({ color: 0x3a4a5a, flatShading: true })];
    for (var i = 0; i < Math.min(n, 40); i++) {
      var a = i * 2.39996 + 0.7, r = 10 + (i % 4) * 2.6 + Math.floor(i / 4) * 0.6, h = 2 + (i % 4) * 1.4 + Math.floor(i / 8) * 1.5;
      var b = new T.Mesh(new T.BoxGeometry(2 + (i % 3), h, 2 + ((i + 1) % 3)), mats[i % 3]);
      b.position.set(Math.cos(a) * r, h / 2, Math.sin(a) * r); b.rotation.y = a;
      surface.add(b); buildings.push(b);
      if (i % 3 === 0) { var l = new T.Mesh(new T.BoxGeometry(0.3, 0.3, 0.3), new T.MeshBasicMaterial({ color: 0xffc060 })); l.position.set(Math.cos(a) * r, h + 0.3, Math.sin(a) * r); surface.add(l); buildings.push(l); }
    }
  };

  /* ---------- init ---------- */
  R.init = function (canvas, game, core) {
    g = game; Core = core; CFG = game.cfg; V = CFG.visual;
    renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    scene = new T.Scene();
    camera = new T.PerspectiveCamera(60, 1, 0.1, 400);
    scene.fog = new T.Fog(0x000000, 8, 46);
    scene.add(new T.AmbientLight(0x8090b0, 0.22));
    var hemi = new T.HemisphereLight(0x404860, 0x201810, 0.25); scene.add(hemi);
    headlamp = new T.PointLight(0xffd9a0, 120, 40, 2); scene.add(headlamp);

    // rings
    var ringGeoProto = makeRingGeo();
    var ringMat = new T.MeshPhongMaterial({ vertexColors: true, flatShading: true, side: T.BackSide, shininess: 6 });
    for (var i = 0; i < RING_N; i++) { var m = new T.Mesh(ringGeoProto.clone(), ringMat); m.userData = { idx: i, slot: null }; scene.add(m); rings.push(m); }
    fleckDummy = new T.Object3D();
    flecks = new T.InstancedMesh(new T.OctahedronGeometry(1, 0), new T.MeshBasicMaterial({ color: 0xffffff }), RING_N * FLECK_PER_RING);
    flecks.frustumCulled = false; scene.add(flecks);
    for (var f = 0; f < RING_N * FLECK_PER_RING; f++) { fleckDummy.position.set(0, -9999, 0); fleckDummy.scale.set(0.001, 0.001, 0.001); fleckDummy.updateMatrix(); flecks.setMatrixAt(f, fleckDummy.matrix); flecks.setColorAt(f, tmpC.setHex(0xffffff)); }

    // drill
    drill = new T.Group(); scene.add(drill);
    var shaftMat = new T.MeshPhongMaterial({ color: 0x3a3a42, flatShading: true, shininess: 40 });
    var shaft = new T.Mesh(new T.CylinderGeometry(0.55, 0.65, 80, 8), shaftMat); shaft.position.y = 40; drill.add(shaft);
    drillHead = new T.Group(); drill.add(drillHead);
    var collar = new T.Mesh(new T.CylinderGeometry(1.8, 1.5, 1.2, 8), new T.MeshPhongMaterial({ color: 0x8a5a30, flatShading: true, shininess: 30 })); collar.position.y = 0.4; drillHead.add(collar);
    drillBit = new T.Mesh(new T.ConeGeometry(1.7, 3.0, 8), new T.MeshPhongMaterial({ color: 0xb8b8c8, flatShading: true, shininess: 80, specular: 0x888899 })); drillBit.rotation.x = Math.PI; drillBit.position.y = -1.5; drillHead.add(drillBit);
    for (var k = 0; k < 4; k++) { var tooth = new T.Mesh(new T.BoxGeometry(0.35, 0.9, 0.35), new T.MeshPhongMaterial({ color: 0xe0e0f0, flatShading: true })); var ang = k * Math.PI / 2; tooth.position.set(Math.cos(ang) * 1.2, -0.6, Math.sin(ang) * 1.2); tooth.rotation.y = -ang; drillHead.add(tooth); }
    floor = new T.Mesh(new T.CircleGeometry(V.shaftRadius + 0.2, 14), new T.MeshPhongMaterial({ color: 0x5a4030, flatShading: true })); floor.rotation.x = -Math.PI / 2; floor.position.y = -2.6; drill.add(floor);
    // glow sprite (bloom palsu)
    var cvs = document.createElement('canvas'); cvs.width = cvs.height = 128; var cx = cvs.getContext('2d'); var grd = cx.createRadialGradient(64, 64, 0, 64, 64, 64); grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.3, 'rgba(255,255,255,0.35)'); grd.addColorStop(1, 'rgba(255,255,255,0)'); cx.fillStyle = grd; cx.fillRect(0, 0, 128, 128);
    var glowTex = new T.CanvasTexture(cvs);
    glowSprite = new T.Sprite(new T.SpriteMaterial({ map: glowTex, color: 0xffb060, transparent: true, opacity: 0.55, blending: T.AdditiveBlending, depthWrite: false })); glowSprite.scale.set(5, 5, 1); glowSprite.position.y = -1.4; drill.add(glowSprite);
    lampSprite = new T.Sprite(new T.SpriteMaterial({ map: glowTex, color: 0xffe0b0, transparent: true, opacity: 0.25, blending: T.AdditiveBlending, depthWrite: false })); lampSprite.scale.set(9, 9, 1); lampSprite.position.y = 0.4; drill.add(lampSprite);
    R.glowTex = glowTex; R.camera = camera; R.scene = scene;
    R.debug = function () { return { displayDepth: displayDepth, vd: visualDepth(displayDepth), tl: timelapseFrom, ca: !!collapseAnim, drillY: drill.position.y }; };

    buildRigs();

    // vein
    veinMesh = new T.Group();
    var vcore = new T.Mesh(new T.OctahedronGeometry(0.7, 1), new T.MeshBasicMaterial({ color: 0xffd040 })); veinMesh.add(vcore);
    var vglow = new T.Sprite(new T.SpriteMaterial({ map: glowTex, color: 0xffd040, transparent: true, opacity: 0.8, blending: T.AdditiveBlending, depthWrite: false })); vglow.scale.set(4, 4, 1); veinMesh.add(vglow);
    veinMesh.visible = false; scene.add(veinMesh);

    // particles
    debris = makePoints(DEBRIS_N, 0.22, 1); debrisVel = new Float32Array(DEBRIS_N * 3); debrisLife = new Float32Array(DEBRIS_N);
    var dp = debris.geometry.attributes.position; for (var d = 0; d < DEBRIS_N; d++) dp.setXYZ(d, 0, -99999, 0);
    scene.add(debris);
    dust = makePoints(DUST_N, 0.12, 0.7); dustVel = new Float32Array(DUST_N * 3);
    var dd = dust.geometry.attributes.position; for (var q = 0; q < DUST_N; q++) dd.setXYZ(q, 0, -99999, 0);
    scene.add(dust);
    // bintang (void)
    var sg = new T.BufferGeometry(), sp = new Float32Array(900 * 3); for (var s = 0; s < 900; s++) { var th = Math.random() * Math.PI * 2, ph = Math.acos(Math.random() * 2 - 1), rr = 120; sp[s * 3] = Math.cos(th) * Math.sin(ph) * rr; sp[s * 3 + 1] = Math.cos(ph) * rr; sp[s * 3 + 2] = Math.sin(th) * Math.sin(ph) * rr; }
    sg.setAttribute('position', new T.BufferAttribute(sp, 3));
    stars = new T.Points(sg, new T.PointsMaterial({ color: 0xc0c8ff, size: 0.9, transparent: true, opacity: 0, depthWrite: false, fog: false })); scene.add(stars);

    buildSurface();
    R.setBuildings(g.s.collapses);

    flashEl = document.getElementById('flash'); fadeEl = document.getElementById('fade');
    displayDepth = g.s.depth;
    var si = Core.stratumIndex(g.s.depth); targetFog.setHex(CFG.strata[si].fog); curFog.copy(targetFog);
    applyStratumLook(si);
    window.addEventListener('resize', resize); resize();
    placeRings(visualDepth(displayDepth));
  };
  function resize() {
    var c = renderer.domElement, w = c.clientWidth || c.parentNode.clientWidth, h = c.clientHeight || c.parentNode.clientHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  R.setQuality = function (q) { quality = q; debris.material.size = q === 0 ? 0.18 : 0.22; dust.visible = q > 0; flecks.visible = q > 0; renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q === 2 ? 1.5 : 1)); };

  function applyStratumLook(si) {
    var st = CFG.strata[si];
    targetFog.setHex(st.fog);
    floor.material.color.setHex(st.wall);
    floor.material.emissive.setHex(st.emissive);
    glowSprite.material.color.setHex(si >= 3 ? st.accent : 0xffb060);
    stars.material.opacity = si === CFG.strata.length - 1 ? 0.9 : 0;
    headlamp.color.setHex(si >= 4 ? 0xe0f0ff : 0xffd9a0);
  }

  /* ---------- events dari game ---------- */
  R.onTap = function (res) {
    shake = Math.min(1.2, shake + (res.crit ? 0.55 : res.hold ? 0.08 : 0.18));
    if (quality > 0 || res.crit) spawnDebris(res.crit ? 26 : res.hold ? 4 : 9, res.crit, false);
    drillHead.position.y = -0.35;
    if (res.crit) { fovPunch = Math.max(fovPunch, 0.6); glowSprite.material.opacity = 1; }
  };
  R.onStratum = function (si) { applyStratumLook(si); fovPunch = 1.2; shake = Math.min(1.5, shake + 0.8); spawnDebris(60, true, true); };
  R.onVein = function (v) { vein = v; veinMesh.visible = true; };
  R.onVeinClick = function () { vein = null; veinMesh.visible = false; spawnDebris(40, true, true); fovPunch = Math.max(fovPunch, 0.4); };
  R.veinScreenPos = function () {
    if (!veinMesh.visible) return null;
    tmpV.copy(veinMesh.position).project(camera);
    var w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight;
    return { x: (tmpV.x + 1) / 2 * w, y: (1 - tmpV.y) / 2 * h };
  };
  R.setOverdrive = function (on) { overdrive = on; };
  R.setHold = function (on) { holdOn = on; };
  R.flash = function (color) {
    if (!flashEl) return; flashEl.style.background = color; flashEl.style.transition = 'none'; flashEl.style.opacity = 0.55;
    void flashEl.offsetWidth; flashEl.style.transition = 'opacity 0.7s ease-out'; flashEl.style.opacity = 0;
  };
  R.onCollapse = function (fromDepth, toDepth, collapses, cb) {
    collapseAnim = { t: 0, phase: 0, cb: cb, toDepth: toDepth, collapses: collapses };
    shake = 1.5;
  };
  R.timelapse = function (from, to) {
    if (to <= from) return;
    timelapseFrom = from; timelapseTo = to; timelapseT = 0; timelapseDur = Math.min(3.5, 1.5 + Math.log10(1 + to - from) * 0.4);
    displayDepth = from;
  };

  /* ---------- frame ---------- */
  var camShakeOff = new T.Vector3();
  R.cam = [0, 11.5, 2.4, -3.6, -0.4, 56];
  R.surfCam = [1.5, 3.5, 5.5, 7]; // dekat permukaan: tambahan y kamera, z kamera, y lookAt, z lookAt // x, y-offset, z, lookAt y-offset, lookAt z, fov
  R.frame = function (dt) {
    clock += dt;
    var s = g.s;
    // collapse animasi
    if (collapseAnim) {
      var ca = collapseAnim; ca.t += dt;
      if (ca.phase === 0) {
        rings.forEach(function (r, i) { var k = Math.max(0, ca.t - (i % 7) * 0.05); r.rotation.z += dt * (0.6 + (i % 3) * 0.3); r.position.y -= dt * 6 * k; r.scale.x = r.scale.z = Math.max(0.2, 1 - k * 0.5); });
        fadeEl.style.opacity = Math.min(1, ca.t / 0.9);
        if (ca.t > 1.0) { ca.phase = 1; ca.t = 0; displayDepth = ca.toDepth; timelapseFrom = null; rings.forEach(function (r) { r.userData.slot = null; }); placeRings(visualDepth(displayDepth)); R.setBuildings(ca.collapses); var si0 = Core.stratumIndex(ca.toDepth); applyStratumLook(si0); curFog.copy(targetFog); if (ca.cb) ca.cb(); }
      } else {
        fadeEl.style.opacity = Math.max(0, 1 - ca.t / 1.1);
        if (ca.t > 1.2) { fadeEl.style.opacity = 0; collapseAnim = null; }
      }
    }
    // timelapse / display depth
    if (timelapseFrom !== null) {
      timelapseT += dt; var p = Math.min(1, timelapseT / timelapseDur), e = 1 - Math.pow(1 - p, 3);
      displayDepth = timelapseFrom + (timelapseTo - timelapseFrom) * e;
      shake = Math.max(shake, 0.25);
      if (p >= 1) timelapseFrom = null;
    } else if (!collapseAnim) displayDepth = s.depth;

    var vd = visualDepth(displayDepth), si = Core.stratumIndex(displayDepth);
    if (!collapseAnim) placeRings(vd);
    drill.position.y = -vd + 1.0;
    floor.position.y = -2.6;
    // bor berputar sesuai power
    var pw = Core.rigPower(g) + Core.tapPower(g), spin = 1.5 + Math.log10(1 + pw) * 2.2 + (holdOn ? 4 : 0) + (overdrive ? 6 : 0);
    drillHead.rotation.y += spin * dt;
    drillHead.position.y += (0 - drillHead.position.y) * Math.min(1, dt * 14);
    if (s.events.stall > 0) drillHead.rotation.y -= spin * dt * 0.9;
    if (surface.userData.wheel) surface.userData.wheel.rotation.z += spin * dt * 0.3;
    layoutRigs(clock);
    // vein posisi
    if (veinMesh.visible && s.events.vein) {
      var a = s.events.vein.angle, rr = V.shaftRadius - 0.6;
      veinMesh.position.set(Math.cos(a) * rr, drill.position.y + 2.2 + Math.sin(clock * 3) * 0.1, Math.sin(a) * rr);
      var sc = 1 + Math.sin(clock * 9) * 0.18; veinMesh.scale.set(sc, sc, sc); veinMesh.rotation.y += dt * 2;
      var st = CFG.strata[si]; veinMesh.children[0].material.color.setHex(si >= 4 ? st.accent : 0xffd040); veinMesh.children[1].material.color.setHex(si >= 4 ? st.accent : 0xffd040);
    } else if (!s.events.vein) veinMesh.visible = false;
    // partikel
    updateDebris(dt); if (quality > 0) updateDust(dt, si);
    if (holdOn && quality > 0 && Math.random() < 0.5) spawnDebris(1, false, false);
    if (overdrive && Math.random() < 0.6) spawnDebris(2, true, true);
    // lampu dan glow
    var lampI = overdrive ? 220 : 120; headlamp.intensity += (lampI - headlamp.intensity) * Math.min(1, dt * 5);
    headlamp.position.set(0, drill.position.y + 1.2, 0);
    glowSprite.material.opacity += ((overdrive ? 0.9 : si >= 3 ? 0.6 : 0.4) - glowSprite.material.opacity) * Math.min(1, dt * 4);
    glowSprite.material.color.lerp(tmpC.setHex(overdrive ? 0xff8040 : si >= 3 ? CFG.strata[si].accent : 0xffb060), Math.min(1, dt * 3));
    // fog
    curFog.lerp(targetFog, Math.min(1, dt * 1.5)); scene.fog.color.copy(curFog); renderer.setClearColor(curFog);
    surface.visible = vd < 60;
    var surfL = Math.max(0, Math.min(1, 1 - vd / 24)); if (surface.userData.moon) { surface.userData.moon.intensity = surfL * 1.6; surface.userData.warm.intensity = surfL * 260; }
    if (surface.userData.sky) surface.userData.sky.visible = vd < 20;
    stars.position.y = drill.position.y;
    // kamera
    shake = Math.max(0, shake - dt * 3.2);
    fovPunch = Math.max(0, fovPunch - dt * 2);
    var sh = shake * shake * 0.35 + (holdOn ? 0.03 : 0) + (overdrive ? 0.04 : 0);
    camShakeOff.set((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh * 0.5);
    var cy = drill.position.y, cp = R.cam;
    var surf = Math.max(0, Math.min(1, 1 - vd / 24)); // dekat permukaan: kamera mendongak sedikit agar markas terlihat
    var sc = R.surfCam;
    camera.position.set(cp[0] + camShakeOff.x, cy + cp[1] + surf * sc[0] + camShakeOff.y, cp[2] + surf * sc[1] + camShakeOff.z);
    camera.lookAt(0, cy + cp[3] + surf * sc[2], cp[4] - surf * sc[3]);
    camera.fov = cp[5] + fovPunch * 10; camera.updateProjectionMatrix();
    if (root.DD.Audio && root.DD.Audio.setPowerLevel) root.DD.Audio.setPowerLevel(Math.min(1, Math.log10(1 + pw) / 7));
    renderer.render(scene, camera);
  };

  root.DD = root.DD || {}; root.DD.Render = R;
})(window);
