/* DEEP DRILL — game.js
 * Bagian 1: Core (logika murni, dipakai browser dan simulator Node)
 * Bagian 2: UI (DOM), hanya jalan di browser. */
(function (root) {
  'use strict';
  var CFG = root.CONFIG || (typeof require !== 'undefined' ? require('./config.js') : null);

  /* ============================ UTIL ============================ */
  var SUFFIX = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];
  function fmt(n, dec) {
    if (!isFinite(n)) return '∞';
    if (n < 0) return '-' + fmt(-n, dec);
    if (n < 1000) {
      if (dec !== undefined) return n.toFixed(dec);
      if (n < 10) return (Math.round(n * 100) / 100).toString();
      if (n < 100) return (Math.round(n * 10) / 10).toString();
      return Math.floor(n).toString();
    }
    var e = Math.floor(Math.log10(n) / 3);
    if (e < SUFFIX.length) {
      var v = n / Math.pow(1000, e);
      return (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)) + SUFFIX[e];
    }
    return n.toExponential(2).replace('+', '');
  }
  function fmtInt(n) { return n < 1000 ? Math.floor(n).toString() : fmt(n); }
  function fmtTime(s) {
    if (!isFinite(s)) return '∞';
    if (s < 1) return '<1s';
    s = Math.floor(s);
    var d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), sec = s % 60;
    if (d) return d + 'h ' + h + 'j';
    if (h) return h + 'j ' + m + 'm';
    if (m) return m + 'm ' + sec + 's';
    return sec + 's';
  }
  function fmtDepth(m) { return fmt(m) + ' m'; }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function rand(a, b) { return a + Core.random() * (b - a); }

  /* ============================ CORE ============================ */
  var Core = {};
  Core.random = Math.random; // simulator bisa mengganti ini dengan RNG seeded
  Core.fmt = fmt; Core.fmtInt = fmtInt; Core.fmtTime = fmtTime; Core.fmtDepth = fmtDepth;

  Core.defaultState = function () {
    var rigs = {}, ups = {}, tree = {};
    CFG.rigs.forEach(function (r) { rigs[r.id] = 0; });
    CFG.upgrades.forEach(function (u) { ups[u.id] = 0; });
    CFG.coreTree.forEach(function (n) { tree[n.id] = 0; });
    return {
      version: CFG.version,
      ore: 0, depth: 0, runMaxDepth: 0, bestDepth: 0, totalOre: 0, runOre: 0,
      rigs: rigs, upgrades: ups, tree: tree,
      cores: 0, totalCores: 0, collapses: 0,
      overdrive: { charge: 0, active: false, timeLeft: 0 },
      combo: { count: 0, lastTap: -10 },
      events: { veinTimer: 0, vein: null, gasTimer: 0, gas: null, stall: 0 },
      stats: { taps: 0, crits: 0, veins: 0, gasWon: 0, gasLost: 0, playTime: 0, runTime: 0, maxCombo: 0 },
      seenStrata: [0],
      lastSave: 0,
      settings: { sound: true, particles: 2, buyQty: 1 },
      time: 0
    };
  };

  Core.create = function (saved) {
    var s = Core.defaultState();
    if (saved) Core.merge(s, saved);
    var g = { s: s, cfg: CFG, listeners: {} };
    g.on = function (ev, fn) { (g.listeners[ev] = g.listeners[ev] || []).push(fn); };
    g.emit = function (ev, data) { var l = g.listeners[ev]; if (l) for (var i = 0; i < l.length; i++) l[i](data); };
    Core.resetEventTimers(g);
    return g;
  };
  Core.merge = function (dst, src) {
    for (var k in src) {
      if (src[k] && typeof src[k] === 'object' && !Array.isArray(src[k]) && dst[k] && typeof dst[k] === 'object') Core.merge(dst[k], src[k]);
      else dst[k] = src[k];
    }
  };

  /* ---- derived ---- */
  Core.stratumIndex = function (depth) {
    var st = CFG.strata, i = st.length - 1;
    while (i > 0 && depth < st[i].from) i--;
    return i;
  };
  Core.stratum = function (g) { return CFG.strata[Core.stratumIndex(g.s.depth)]; };
  Core.tree = function (g, id) { return g.s.tree[id] || 0; };
  Core.effect = function (g, type) {
    var total = 0;
    for (var i = 0; i < CFG.coreTree.length; i++) {
      var n = CFG.coreTree[i];
      if (n.effect.type === type) total += n.effect.value * (g.s.tree[n.id] || 0);
    }
    return total;
  };
  Core.coreBonus = function (g) { return CFG.collapse.corePowerBonus * Math.pow(g.s.totalCores, CFG.collapse.corePowerExp || 1); };
  Core.powerMult = function (g) {
    var m = (1 + Core.coreBonus(g)) * (1 + Core.effect(g, 'powerMult'));
    if (g.s.overdrive.active) m *= CFG.overdrive.mult;
    return m;
  };
  Core.oreMult = function (g) { return 1 + Core.effect(g, 'oreMult'); };
  Core.milestoneMult = function (count) {
    var k = 0, ms = CFG.rigMilestones;
    for (var i = 0; i < ms.length; i++) if (count >= ms[i]) k++;
    return Math.pow(CFG.rigMilestoneMult, k);
  };
  Core.rigUnitPower = function (r, count) { return r.power * Core.milestoneMult(count); };
  Core.rigPowerRaw = function (g, overrides) {
    var p = 0;
    for (var i = 0; i < CFG.rigs.length; i++) {
      var r = CFG.rigs[i], c = g.s.rigs[r.id];
      if (overrides && overrides[r.id] !== undefined) c = overrides[r.id];
      p += c * Core.rigUnitPower(r, c);
    }
    return p;
  };
  Core.rigPower = function (g) { return Core.rigPowerRaw(g) * Core.powerMult(g); };
  Core.tapPower = function (g) {
    var u = g.s.upgrades;
    var base = CFG.tap.basePower * Math.pow(CFG.tap.bitMult, u.bit || 0);
    var share = (CFG.tap.rigShareBase + (CFG.upgrades[1].shareStep * (u.share || 0))) * Core.rigPowerRaw(g);
    return (base + share) * Core.powerMult(g);
  };
  Core.deepScale = function (g, idx) { // lapisan terakhir makin keras dan makin kaya tanpa batas
    var st = CFG.strata[idx];
    if (!st.deepScale || g.s.depth <= st.from) return 1;
    return Math.pow(g.s.depth / st.from, st.deepScale);
  };
  Core.hardness = function (g, idx) {
    if (idx === undefined) idx = Core.stratumIndex(g.s.depth);
    return CFG.strata[idx].hardness * Core.deepScale(g, idx) * (1 - CFG.upgrades[2].hardStep * (g.s.upgrades.hard || 0));
  };
  Core.richness = function (g, idx) {
    if (idx === undefined) idx = Core.stratumIndex(g.s.depth);
    return CFG.strata[idx].richness * Core.deepScale(g, idx);
  };
  Core.critChance = function (g) { return Math.min(0.75, CFG.tap.critChance + Core.effect(g, 'critChance')); };
  Core.critMult = function (g) { return CFG.tap.critMult + Core.effect(g, 'critMult'); };
  Core.metersPerSec = function (g) { return g.s.events.stall > 0 ? 0 : Core.rigPower(g) / Core.hardness(g); };
  Core.orePerSec = function (g) { return Core.metersPerSec(g) * Core.richness(g) * Core.oreMult(g); };
  Core.comboBonus = function (g) { return 1 + CFG.tap.comboBonusMax * Math.min(g.s.combo.count, CFG.tap.comboMax) / CFG.tap.comboMax; };
  Core.overdriveUnlocked = function (g) { return g.s.seenStrata.indexOf(CFG.overdrive.unlockStratum) >= 0 || Core.stratumIndex(g.s.bestDepth) >= CFG.overdrive.unlockStratum; };

  /* ---- kerja (power * detik) menjadi meter + ore, memotong tepat di batas lapisan ---- */
  Core.applyWork = function (g, work) {
    var s = g.s, meters = 0, ore = 0, guard = 0, oreMult = Core.oreMult(g);
    while (work > 1e-12 && guard++ < 64) {
      var idx = Core.stratumIndex(s.depth), st = CFG.strata[idx], hard = Core.hardness(g, idx);
      var next = idx + 1 < CFG.strata.length ? CFG.strata[idx + 1].from : Infinity;
      var maxM = next - s.depth, canM = work / hard;
      var m = Math.min(maxM, canM);
      if (m <= 0) { m = canM; }
      s.depth += m; meters += m;
      var o = m * Core.richness(g, idx) * oreMult; ore += o;
      work -= m * hard;
      if (m >= maxM - 1e-9 && isFinite(next)) {
        s.depth = next; // tepat di batas
        var ni = idx + 1;
        if (s.seenStrata.indexOf(ni) < 0) s.seenStrata.push(ni);
        g.emit('stratum', ni);
      }
    }
    s.ore += ore; s.totalOre += ore; s.runOre += ore;
    if (s.depth > s.runMaxDepth) s.runMaxDepth = s.depth;
    if (s.depth > s.bestDepth) s.bestDepth = s.depth;
    return { meters: meters, ore: ore };
  };

  /* ---- tap ---- */
  Core.tap = function (g, isHold) {
    var s = g.s, t = CFG.tap, now = s.time;
    if (!isHold) {
      s.combo.count = (now - s.combo.lastTap <= t.comboWindow) ? s.combo.count + 1 : 1;
      s.combo.lastTap = now;
      if (s.combo.count > s.stats.maxCombo) s.stats.maxCombo = s.combo.count;
      if (Core.overdriveUnlocked(g) && !s.overdrive.active) s.overdrive.charge = Math.min(CFG.overdrive.chargeMax, s.overdrive.charge + CFG.overdrive.chargePerTap);
    }
    var mult = isHold ? t.holdFactor : Core.comboBonus(g);
    var crit = Core.random() < Core.critChance(g), chain = 0;
    if (crit) {
      var cm = Core.critMult(g);
      if (Core.stratumIndex(s.depth) >= 4) { // Crystal ke bawah: resonansi
        var p = t.resonanceChance;
        while (Core.random() < p && chain < 6) { chain++; cm += Core.critMult(g) * 0.5; p *= t.resonanceDecay; }
      }
      mult *= cm; s.stats.crits++;
    }
    var res = Core.applyWork(g, Core.tapPower(g) * mult);
    s.stats.taps++;
    res.crit = crit; res.chain = chain; res.combo = s.combo.count; res.hold = !!isHold;
    g.emit('tap', res);
    return res;
  };

  /* ---- beli ---- */
  Core.rigById = function (id) { for (var i = 0; i < CFG.rigs.length; i++) if (CFG.rigs[i].id === id) return CFG.rigs[i]; return null; };
  Core.rigCost = function (g, id, qty) {
    var r = Core.rigById(id), c = g.s.rigs[id], m = CFG.rigCostMult;
    qty = qty || 1;
    return r.cost * Math.pow(m, c) * (Math.pow(m, qty) - 1) / (m - 1);
  };
  Core.rigMaxAffordable = function (g, id) {
    var r = Core.rigById(id), c = g.s.rigs[id], m = CFG.rigCostMult;
    var first = r.cost * Math.pow(m, c);
    if (g.s.ore < first) return 0;
    return Math.floor(Math.log(g.s.ore * (m - 1) / first + 1) / Math.log(m));
  };
  Core.rigUnlocked = function (g, id) { return g.s.bestDepth >= Core.rigById(id).unlockDepth || g.s.rigs[id] > 0; };
  Core.rigGainOrePerSec = function (g, id, qty) {
    var o = {}; o[id] = g.s.rigs[id] + (qty || 1);
    var dPower = (Core.rigPowerRaw(g, o) - Core.rigPowerRaw(g)) * Core.powerMult(g);
    return dPower / Core.hardness(g) * Core.richness(g) * Core.oreMult(g);
  };
  Core.rigPayoff = function (g, id, qty) {
    var gain = Core.rigGainOrePerSec(g, id, qty);
    return gain > 0 ? Core.rigCost(g, id, qty) / gain : Infinity;
  };
  Core.buyRig = function (g, id, qty) {
    if (!Core.rigUnlocked(g, id)) return 0;
    if (qty === 'max') qty = Core.rigMaxAffordable(g, id);
    qty = Math.max(0, Math.floor(qty || 1));
    if (qty === 0) return 0;
    var cost = Core.rigCost(g, id, qty);
    if (g.s.ore < cost) return 0;
    g.s.ore -= cost; g.s.rigs[id] += qty;
    g.emit('buy', { kind: 'rig', id: id, qty: qty });
    return qty;
  };
  Core.upById = function (id) { for (var i = 0; i < CFG.upgrades.length; i++) if (CFG.upgrades[i].id === id) return CFG.upgrades[i]; return null; };
  Core.upCost = function (g, id) { var u = Core.upById(id); return u.baseCost * Math.pow(u.costMult, g.s.upgrades[id] || 0); };
  Core.buyUpgrade = function (g, id) {
    var u = Core.upById(id), lv = g.s.upgrades[id] || 0;
    if (lv >= u.maxLevel) return false;
    var cost = Core.upCost(g, id);
    if (g.s.ore < cost) return false;
    g.s.ore -= cost; g.s.upgrades[id] = lv + 1;
    g.emit('buy', { kind: 'upgrade', id: id });
    return true;
  };
  Core.nodeById = function (id) { for (var i = 0; i < CFG.coreTree.length; i++) if (CFG.coreTree[i].id === id) return CFG.coreTree[i]; return null; };
  Core.nodeCost = function (g, id) { var n = Core.nodeById(id); return Math.ceil(n.cost * Math.pow(n.costMult, g.s.tree[id] || 0)); };
  Core.buyNode = function (g, id) {
    var n = Core.nodeById(id), lv = g.s.tree[id] || 0;
    if (lv >= n.maxLevel) return false;
    var cost = Core.nodeCost(g, id);
    if (g.s.cores < cost) return false;
    g.s.cores -= cost; g.s.tree[id] = lv + 1;
    g.emit('buy', { kind: 'core', id: id });
    return true;
  };

  /* ---- collapse ---- */
  Core.coresForDepth = function (d) {
    if (d < CFG.collapse.minDepth) return 0;
    return Math.floor(Math.pow(d / CFG.collapse.divisor, CFG.collapse.exponent));
  };
  Core.collapsePreview = function (g) { return Core.coresForDepth(g.s.runMaxDepth); };
  Core.canCollapse = function (g) { return g.s.runMaxDepth >= CFG.collapse.minDepth; };
  Core.collapse = function (g) {
    if (!Core.canCollapse(g)) return 0;
    var s = g.s, gained = Core.collapsePreview(g);
    s.cores += gained; s.totalCores += gained; s.collapses++;
    var startDepth = s.bestDepth * Core.effect(g, 'startDepthFrac');
    s.ore = 0; s.runOre = 0; s.depth = startDepth; s.runMaxDepth = startDepth;
    CFG.upgrades.forEach(function (u) { s.upgrades[u.id] = 0; });
    var kit = Core.effect(g, 'startRigs');
    CFG.rigs.forEach(function (r) { s.rigs[r.id] = (startDepth >= r.unlockDepth) ? kit : 0; });
    s.overdrive = { charge: 0, active: false, timeLeft: 0 };
    s.combo = { count: 0, lastTap: -10 };
    s.events = { veinTimer: 0, vein: null, gasTimer: 0, gas: null, stall: 0 };
    s.stats.runTime = 0;
    Core.resetEventTimers(g);
    g.emit('collapse', { cores: gained });
    return gained;
  };

  /* ---- overdrive ---- */
  Core.activateOverdrive = function (g) {
    var o = g.s.overdrive;
    if (o.active || o.charge < CFG.overdrive.chargeMax) return false;
    o.active = true; o.timeLeft = CFG.overdrive.duration; o.charge = 0;
    g.emit('overdrive', true);
    return true;
  };

  /* ---- events ---- */
  Core.resetEventTimers = function (g) {
    var e = g.s.events, v = CFG.events.vein, ga = CFG.events.gas;
    if (!e.veinTimer || e.veinTimer <= 0) e.veinTimer = rand(v.minInterval, v.maxInterval) / (1 + Core.effect(g, 'veinFreq'));
    if (!e.gasTimer || e.gasTimer <= 0) e.gasTimer = rand(ga.minInterval, ga.maxInterval);
  };
  Core.spawnVein = function (g) {
    var v = CFG.events.vein, ops = Core.orePerSec(g);
    var reward = Math.max(v.minReward, ops * rand(v.rewardSecondsMin, v.rewardSecondsMax) * (1 + Core.effect(g, 'veinReward')));
    g.s.events.vein = { timeLeft: v.lifetime, reward: reward, angle: Core.random() * Math.PI * 2 };
    g.emit('vein', g.s.events.vein);
  };
  Core.clickVein = function (g) {
    var e = g.s.events; if (!e.vein) return 0;
    var r = e.vein.reward;
    g.s.ore += r; g.s.totalOre += r; g.s.runOre += r; g.s.stats.veins++;
    e.vein = null;
    e.veinTimer = rand(CFG.events.vein.minInterval, CFG.events.vein.maxInterval) / (1 + Core.effect(g, 'veinFreq'));
    g.emit('veinClick', r);
    return r;
  };
  Core.spawnGas = function (g) {
    g.s.events.gas = { timeLeft: CFG.events.gas.autoVentAfter };
    g.emit('gas', g.s.events.gas);
  };
  Core.resolveGas = function (g, choice) {
    var e = g.s.events, ga = CFG.events.gas; if (!e.gas) return null;
    var out = { choice: choice };
    if (choice === 'ignite') {
      if (Core.random() < ga.igniteWinChance) {
        out.win = true; out.amount = Math.max(ga.winSeconds, Core.orePerSec(g) * ga.winSeconds);
        g.s.ore += out.amount; g.s.totalOre += out.amount; g.s.runOre += out.amount; g.s.stats.gasWon++;
      } else {
        out.win = false; out.amount = g.s.ore * ga.loseFraction; g.s.ore -= out.amount; g.s.stats.gasLost++;
      }
    } else { out.stall = ga.ventStallSeconds; e.stall = ga.ventStallSeconds; }
    e.gas = null; e.gasTimer = rand(ga.minInterval, ga.maxInterval);
    g.emit('gasResolved', out);
    return out;
  };

  /* ---- auto ---- */
  Core.bestPayoffRig = function (g) {
    var best = null, bestT = Infinity;
    for (var i = 0; i < CFG.rigs.length; i++) {
      var r = CFG.rigs[i]; if (!Core.rigUnlocked(g, r.id)) continue;
      var t = Core.rigPayoff(g, r.id, 1);
      if (t < bestT) { bestT = t; best = r.id; }
    }
    return best;
  };
  Core.autoBuyStep = function (g) {
    // beli rig dengan payoff tercepat yang terjangkau; juga upgrade jika murah relatif terhadap pendapatan
    var bought = 0, guard = 0;
    while (guard++ < 50) {
      var id = Core.bestPayoffRig(g);
      if (!id || g.s.ore < Core.rigCost(g, id, 1)) break;
      // kalau rig yang lebih baik hampir terjangkau (< 30 detik lagi), tunggu
      var ops = Core.orePerSec(g);
      var better = null;
      for (var i = 0; i < CFG.rigs.length; i++) {
        var r = CFG.rigs[i]; if (r.id === id || !Core.rigUnlocked(g, r.id)) continue;
        var c = Core.rigCost(g, r.id, 1);
        if (c > g.s.ore && ops > 0 && (c - g.s.ore) / ops < 30 && Core.rigPayoff(g, r.id, 1) < Core.rigPayoff(g, id, 1) * 1.1) better = r.id;
      }
      if (better) break;
      if (!Core.buyRig(g, id, 1)) break;
      bought++;
    }
    return bought;
  };

  /* ---- tick ---- */
  Core.tick = function (g, dt) {
    var s = g.s, e = s.events;
    s.time += dt; s.stats.playTime += dt; s.stats.runTime += dt;
    if (e.stall > 0) e.stall = Math.max(0, e.stall - dt);
    else {
      var p = Core.rigPower(g);
      if (p > 0) Core.applyWork(g, p * dt);
    }
    if (s.overdrive.active) { s.overdrive.timeLeft -= dt; if (s.overdrive.timeLeft <= 0) { s.overdrive.active = false; s.overdrive.timeLeft = 0; g.emit('overdrive', false); } }
    if (s.combo.count > 0 && s.time - s.combo.lastTap > CFG.tap.comboWindow) { s.combo.count = 0; }
    var si = Core.stratumIndex(s.depth);
    // vein
    if (e.vein) { e.vein.timeLeft -= dt; if (Core.effect(g, 'autoVein') > 0 && e.vein.timeLeft < CFG.events.vein.lifetime - 1) Core.clickVein(g); else if (e.vein && e.vein.timeLeft <= 0) { e.vein = null; e.veinTimer = rand(CFG.events.vein.minInterval, CFG.events.vein.maxInterval) / (1 + Core.effect(g, 'veinFreq')); g.emit('veinExpired'); } }
    else if (si >= CFG.events.vein.unlockStratum) { e.veinTimer -= dt; if (e.veinTimer <= 0) Core.spawnVein(g); }
    // gas
    if (e.gas) { e.gas.timeLeft -= dt; if (e.gas.timeLeft <= 0) Core.resolveGas(g, 'vent'); }
    else if (si >= CFG.events.gas.unlockStratum) { e.gasTimer -= dt; if (e.gasTimer <= 0) Core.spawnGas(g); }
    // auto buy, tiap ~1 detik
    if (Core.effect(g, 'autoBuy') > 0) { g._abAcc = (g._abAcc || 0) + dt; if (g._abAcc >= 1) { g._abAcc = 0; Core.autoBuyStep(g); } }
  };

  /* ---- offline ---- */
  Core.offlineCapSeconds = function (g) { return (CFG.offline.baseCapHours + Core.effect(g, 'offlineCapHours')) * 3600; };
  Core.offlineRate = function (g) { return Math.min(1, CFG.offline.baseRate + Core.effect(g, 'offlineRate')); };
  Core.applyOffline = function (g, elapsedSec) {
    if (elapsedSec < CFG.offline.minSeconds) return null;
    var capped = Math.min(elapsedSec, Core.offlineCapSeconds(g));
    var effective = capped * Core.offlineRate(g);
    var fromDepth = g.s.depth, ore = 0, meters = 0;
    g.s.events.stall = 0;
    var steps = 40, dt = effective / steps;
    for (var i = 0; i < steps; i++) {
      var p = Core.rigPower(g); if (p <= 0) break;
      var r = Core.applyWork(g, p * dt); ore += r.ore; meters += r.meters;
    }
    var out = { elapsed: elapsedSec, capped: capped, effective: effective, ore: ore, meters: meters, fromDepth: fromDepth, toDepth: g.s.depth };
    g.emit('offline', out);
    return out;
  };

  /* ---- save ---- */
  Core.serialize = function (g) { g.s.lastSave = Date.now(); return JSON.stringify(g.s); };
  Core.parse = function (str) { try { var o = JSON.parse(str); return (o && typeof o === 'object') ? o : null; } catch (e) { return null; } };

  root.DD = root.DD || {};
  root.DD.Core = Core;
  if (typeof module !== 'undefined') module.exports = Core;

  /* ============================ UI ============================ */
  if (typeof document === 'undefined') return;

  var UI = {};
  root.DD.UI = UI;
  var g, R, A, $ = function (id) { return document.getElementById(id); };
  var holdTimer = null, holdDown = false, lastStratum = 0, autosaveAcc = 0, uiAcc = 0, lastFrame = 0;
  var floatPool = [];

  function load() {
    var raw = null;
    try { raw = localStorage.getItem(CFG.save.key); } catch (e) {}
    return raw ? Core.parse(raw) : null;
  }
  function save() { if (UI.noSave) return; try { localStorage.setItem(CFG.save.key, Core.serialize(g)); } catch (e) {} }

  UI.init = function () {
    var saved = load();
    g = Core.create(saved);
    root.DD.game = g; // untuk debug di console
    R = root.DD.Render; A = root.DD.Audio;
    R.init($('gl'), g, Core);
    A.init();
    A.setMuted(!g.s.settings.sound);
    lastStratum = Core.stratumIndex(g.s.depth);
    bindCore();
    buildRigList(); buildUpgradeList(); buildTree();
    bindInput();
    updateAll(true);
    // offline
    if (saved && saved.lastSave) {
      var elapsed = (Date.now() - saved.lastSave) / 1000;
      var res = Core.applyOffline(g, elapsed);
      if (res && (res.ore > 0 || res.meters > 0)) showWelcome(res);
    }
    if (!saved) showHelp(true);
    lastFrame = performance.now();
    requestAnimationFrame(frame);
    window.addEventListener('beforeunload', save);
  };

  function frame(now) {
    var dt = Math.min(0.25, (now - lastFrame) / 1000); lastFrame = now;
    // logika di tick tetap
    g._acc = (g._acc || 0) + dt;
    var step = 1 / CFG.tickHz, n = 0;
    while (g._acc >= step && n++ < 20) { Core.tick(g, step); g._acc -= step; }
    uiAcc += dt; if (uiAcc >= 0.1) { uiAcc = 0; updateAll(false); }
    autosaveAcc += dt; if (autosaveAcc >= CFG.save.autosaveSeconds) { autosaveAcc = 0; save(); }
    R.frame(dt);
    requestAnimationFrame(frame);
  }

  /* ---- core event binding ---- */
  function bindCore() {
    g.on('tap', function (r) {
      R.onTap(r);
      A.strike(r.crit, Core.rigPower(g) + Core.tapPower(g), r.hold);
      if (!r.hold || r.crit) spawnFloat(r);
    });
    g.on('stratum', function (idx) {
      if (idx === lastStratum) return;
      lastStratum = idx;
      var st = CFG.strata[idx];
      showStratumCard(st);
      R.onStratum(idx); A.stratum(idx);
      buildRigList(); buildUpgradeList();
    });
    g.on('vein', function (v) { R.onVein(v); A.veinSpawn(); });
    g.on('veinClick', function (amt) { R.onVeinClick(); A.vein(); toast('ORE VEIN +' + fmt(amt), 'good'); });
    g.on('veinExpired', function () { R.onVeinClick(); });
    g.on('gas', function () { showGas(); A.gas(); });
    g.on('gasResolved', function (out) {
      hideGas();
      if (out.choice === 'ignite') { A.ignite(out.win); R.flash(out.win ? '#ffb040' : '#ff3020'); toast(out.win ? 'LEDAKAN TERKENDALI +' + fmt(out.amount) : 'MELEDAK. -' + fmt(out.amount) + ' ore', out.win ? 'good' : 'bad'); }
      else toast('GAS DIBUANG. Produksi berhenti ' + out.stall + 's', 'warn');
    });
    g.on('buy', function (b) { A.buy(); if (b.kind === 'rig') R.setRigs(g.s.rigs); buildRigList(); buildUpgradeList(); buildTree(); });
    g.on('overdrive', function (on) { A.overdrive(on); R.setOverdrive(on); document.body.classList.toggle('overdrive', on); });
    g.on('collapse', function (c) { /* ditangani doCollapse */ });
  }

  /* ---- input ---- */
  function bindInput() {
    var tapZone = $('tapzone');
    tapZone.addEventListener('mousedown', function (e) {
      if (e.button !== 0) return;
      A.unlock();
      if (e.target.closest('.vein-btn')) return;
      Core.tap(g, false);
      holdDown = true;
      clearTimeout(holdTimer);
      holdTimer = setTimeout(startHold, 350);
    });
    window.addEventListener('mouseup', function () { holdDown = false; clearTimeout(holdTimer); stopHold(); });
    tapZone.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    window.addEventListener('keydown', function (e) {
      if (e.repeat) return;
      if (e.target.tagName === 'INPUT') return;
      var k = e.key;
      if (k === ' ') { e.preventDefault(); A.unlock(); Core.tap(g, false); holdDown = true; clearTimeout(holdTimer); holdTimer = setTimeout(startHold, 350); return; }
      if (k >= '1' && k <= '8') { var r = CFG.rigs[+k - 1]; if (r) Core.buyRig(g, r.id, e.ctrlKey ? 'max' : e.shiftKey ? 10 : g.s.settings.buyQty); return; }
      if (k === 'b' || k === 'B') { buyMaxAll(); return; }
      if (k === 'o' || k === 'O') { Core.activateOverdrive(g); return; }
      if (k === 'c' || k === 'C') { askCollapse(); return; }
      if (k === 'm' || k === 'M') { toggleSound(); return; }
      if (k === 'Escape') { closeModals(); return; }
      if (k === 'h' || k === 'H' || k === '?') { showHelp(false); return; }
    });
    window.addEventListener('keyup', function (e) { if (e.key === ' ') { holdDown = false; clearTimeout(holdTimer); stopHold(); } });
    document.querySelectorAll('.tab').forEach(function (t) { t.addEventListener('click', function () { setTab(t.dataset.tab); }); });
    document.querySelectorAll('.qty').forEach(function (b) { b.addEventListener('click', function () { g.s.settings.buyQty = b.dataset.q === 'max' ? 'max' : +b.dataset.q; document.querySelectorAll('.qty').forEach(function (x) { x.classList.toggle('on', x === b); }); buildRigList(); }); });
    $('btn-overdrive').addEventListener('click', function () { Core.activateOverdrive(g); });
    $('btn-collapse').addEventListener('click', askCollapse);
    $('btn-sound').addEventListener('click', toggleSound);
    $('btn-help').addEventListener('click', function () { showHelp(false); });
    $('btn-export').addEventListener('click', exportSave);
    $('btn-import').addEventListener('click', function () { $('file-import').click(); });
    $('file-import').addEventListener('change', importSave);
    $('btn-reset').addEventListener('click', hardReset);
    $('btn-particles').addEventListener('click', function () { g.s.settings.particles = (g.s.settings.particles + 1) % 3; R.setQuality(g.s.settings.particles); updateSettingsButtons(); });
    $('gas-vent').addEventListener('click', function () { Core.resolveGas(g, 'vent'); });
    $('gas-ignite').addEventListener('click', function () { Core.resolveGas(g, 'ignite'); });
    $('collapse-yes').addEventListener('click', doCollapse);
    $('collapse-no').addEventListener('click', closeModals);
    $('welcome-ok').addEventListener('click', closeModals);
    $('help-ok').addEventListener('click', closeModals);
    $('vein-btn').addEventListener('mousedown', function (e) { e.stopPropagation(); A.unlock(); Core.clickVein(g); });
    window.addEventListener('blur', function () { holdDown = false; stopHold(); });
  }
  var holdInt = null;
  function startHold() { if (!holdDown || holdInt) return; holdInt = setInterval(function () { if (!holdDown) return stopHold(); Core.tap(g, true); }, CFG.tap.holdInterval * 1000); R.setHold(true); A.setHold(true); }
  function stopHold() { if (holdInt) { clearInterval(holdInt); holdInt = null; } R.setHold(false); A.setHold(false); }

  function buyMaxAll() {
    // dari rig termahal ke termurah, agar yang besar kebeli dulu
    for (var i = CFG.rigs.length - 1; i >= 0; i--) Core.buyRig(g, CFG.rigs[i].id, 'max');
  }

  /* ---- panels ---- */
  function setTab(name) {
    document.querySelectorAll('.tab').forEach(function (t) { t.classList.toggle('on', t.dataset.tab === name); });
    document.querySelectorAll('.panel').forEach(function (p) { p.classList.toggle('on', p.id === 'panel-' + name); });
  }

  function buildRigList() {
    var list = $('rig-list'); list.innerHTML = '';
    var qty = g.s.settings.buyQty;
    CFG.rigs.forEach(function (r, i) {
      var unlocked = Core.rigUnlocked(g, r.id);
      var el = document.createElement('div');
      el.className = 'item rig' + (unlocked ? '' : ' locked');
      el.dataset.id = r.id;
      if (!unlocked) {
        el.innerHTML = '<div class="row"><span class="name">???</span><span class="key">' + (i + 1) + '</span></div><div class="sub">Terbuka di ' + fmtDepth(r.unlockDepth) + '</div>';
      } else {
        var q = qty === 'max' ? Math.max(1, Core.rigMaxAffordable(g, r.id)) : qty;
        el.innerHTML =
          '<div class="row"><span class="name">' + r.name + '</span><span class="count" data-f="count"></span><span class="key">' + (i + 1) + '</span></div>' +
          '<div class="row"><span class="cost" data-f="cost"></span><span class="pay" data-f="pay"></span></div>' +
          '<div class="sub">' + r.desc + ' <span data-f="prod"></span></div>' +
          '<div class="ms" data-f="ms"></div>';
        el.addEventListener('click', function (e) { Core.buyRig(g, r.id, e.ctrlKey ? 'max' : e.shiftKey ? 10 : qty); });
        el.addEventListener('mouseenter', function () { showTip(el, rigTip(r)); });
        el.addEventListener('mouseleave', hideTip);
      }
      list.appendChild(el);
    });
    updateRigList();
  }
  function updateRigList() {
    var qty = g.s.settings.buyQty;
    document.querySelectorAll('#rig-list .item.rig:not(.locked)').forEach(function (el) {
      var id = el.dataset.id, r = Core.rigById(id), c = g.s.rigs[id];
      var q = qty === 'max' ? Math.max(1, Core.rigMaxAffordable(g, id)) : qty;
      var cost = Core.rigCost(g, id, q), can = g.s.ore >= cost;
      el.classList.toggle('can', can);
      el.querySelector('[data-f=count]').textContent = c;
      el.querySelector('[data-f=cost]').textContent = (q > 1 ? 'x' + q + ' · ' : '') + fmt(cost) + ' ore';
      var pay = Core.rigPayoff(g, id, q);
      el.querySelector('[data-f=pay]').textContent = 'balik modal ' + fmtTime(pay);
      el.querySelector('[data-f=prod]').textContent = c > 0 ? '· ' + fmt(c * Core.rigUnitPower(r, c) * Core.powerMult(g)) + ' m/s' : '';
      var ms = CFG.rigMilestones, next = null; for (var i = 0; i < ms.length; i++) if (c < ms[i]) { next = ms[i]; break; }
      var msEl = el.querySelector('[data-f=ms]');
      if (next) { msEl.style.setProperty('--p', (c / next * 100) + '%'); msEl.title = 'Milestone ' + next + ': output x2'; msEl.textContent = c + '/' + next; }
      else { msEl.style.setProperty('--p', '100%'); msEl.textContent = 'MAX'; }
    });
  }
  function rigTip(r) {
    var c = g.s.rigs[r.id];
    return '<b>' + r.name + '</b><br>' + r.desc + '<br><br>' +
      'Per unit: <b>' + fmt(Core.rigUnitPower(r, c) * Core.powerMult(g)) + ' m/s</b><br>' +
      'Milestone x2 di: ' + CFG.rigMilestones.join(', ') + '<br>' +
      '<span class="dim">Klik: beli · Shift: 10 · Ctrl: max · Hotkey ' + (CFG.rigs.indexOf(r) + 1) + '</span>';
  }

  function buildUpgradeList() {
    var list = $('upgrade-list'); list.innerHTML = '';
    CFG.upgrades.forEach(function (u) {
      var lv = g.s.upgrades[u.id] || 0, el = document.createElement('div');
      el.className = 'item up'; el.dataset.id = u.id;
      el.innerHTML = '<div class="row"><span class="name">' + u.name + '</span><span class="count">' + (lv >= u.maxLevel ? 'MAX' : 'Lv ' + lv) + '</span></div>' +
        '<div class="row"><span class="cost" data-f="cost"></span></div><div class="sub">' + u.desc + '</div>';
      el.addEventListener('click', function () { Core.buyUpgrade(g, u.id); });
      list.appendChild(el);
    });
    updateUpgradeList();
  }
  function updateUpgradeList() {
    document.querySelectorAll('#upgrade-list .item').forEach(function (el) {
      var u = Core.upById(el.dataset.id), lv = g.s.upgrades[u.id] || 0, max = lv >= u.maxLevel;
      var cost = Core.upCost(g, u.id);
      el.classList.toggle('can', !max && g.s.ore >= cost); el.classList.toggle('maxed', max);
      el.querySelector('[data-f=cost]').textContent = max ? '' : fmt(cost) + ' ore';
    });
  }

  function buildTree() {
    var wrap = $('tree'); wrap.innerHTML = '';
    var branches = ['POWER', 'YIELD', 'TIME', 'AUTO'];
    branches.forEach(function (b) {
      var col = document.createElement('div'); col.className = 'branch';
      col.innerHTML = '<div class="bname">' + b + '</div>';
      CFG.coreTree.filter(function (n) { return n.branch === b; }).forEach(function (n) {
        var lv = g.s.tree[n.id] || 0, max = lv >= n.maxLevel, cost = Core.nodeCost(g, n.id);
        var el = document.createElement('div');
        el.className = 'node' + (max ? ' maxed' : g.s.cores >= cost ? ' can' : '');
        el.innerHTML = '<div class="row"><span class="name">' + n.name + '</span><span class="count">' + (max ? 'MAX' : lv + '/' + n.maxLevel) + '</span></div>' +
          '<div class="sub">' + n.desc + '</div>' + (max ? '' : '<div class="cost">' + cost + ' core' + (cost > 1 ? 's' : '') + '</div>');
        el.addEventListener('click', function () { Core.buyNode(g, n.id); });
        col.appendChild(el);
      });
      wrap.appendChild(col);
    });
    $('tree-cores').textContent = g.s.cores;
  }

  /* ---- top stats ---- */
  function updateAll(force) {
    var s = g.s, st = Core.stratum(g), si = Core.stratumIndex(s.depth);
    $('depth').textContent = fmt(s.depth, s.depth < 1000 ? 1 : undefined);
    $('ore').textContent = fmt(s.ore);
    $('ops').textContent = fmt(Core.orePerSec(g)) + ' ore/s';
    $('mps').textContent = fmt(Core.metersPerSec(g), 2) + ' m/s';
    $('tapp').textContent = fmt(Core.tapPower(g)) + ' m/tap';
    $('stratum-name').textContent = st.name;
    $('stratum-desc').textContent = 'hardness ' + fmt(Core.hardness(g)) + ' · richness x' + fmt(Core.richness(g));
    $('stratum-badge').style.setProperty('--acc', '#' + st.accent.toString(16).padStart(6, '0'));
    var next = CFG.strata[si + 1];
    var prog = next ? (s.depth - st.from) / (next.from - st.from) : 1;
    $('stratum-bar').style.setProperty('--p', (clamp(prog, 0, 1) * 100) + '%');
    $('stratum-next').textContent = next ? 'ke ' + next.name + ' ' + fmtDepth(next.from) + (Core.metersPerSec(g) > 0 ? ' · ' + fmtTime((next.from - s.depth) / Core.metersPerSec(g)) : '') : 'lapisan terakhir';
    $('cores').textContent = s.cores;
    $('cores-total').textContent = s.totalCores > 0 ? '+' + Math.round(Core.coreBonus(g) * 100) + '% power' : '';
    $('best').textContent = fmtDepth(s.bestDepth);
    var cb = $('combo'); if (s.combo.count >= 5) { cb.textContent = 'COMBO ' + s.combo.count + ' · x' + Core.comboBonus(g).toFixed(2); cb.classList.add('on'); } else cb.classList.remove('on');
    // overdrive
    var o = s.overdrive, ob = $('btn-overdrive'), unlocked = Core.overdriveUnlocked(g);
    ob.classList.toggle('hidden', !unlocked);
    if (unlocked) {
      var p = o.active ? o.timeLeft / CFG.overdrive.duration : o.charge / CFG.overdrive.chargeMax;
      ob.style.setProperty('--p', (p * 100) + '%');
      ob.classList.toggle('ready', !o.active && o.charge >= CFG.overdrive.chargeMax);
      ob.classList.toggle('active', o.active);
      ob.querySelector('span').textContent = o.active ? 'OVERDRIVE ' + Math.ceil(o.timeLeft) + 's' : o.charge >= CFG.overdrive.chargeMax ? 'OVERDRIVE SIAP [O]' : 'OVERDRIVE ' + o.charge + '/' + CFG.overdrive.chargeMax;
    }
    // collapse
    var cbn = $('btn-collapse'), can = Core.canCollapse(g);
    cbn.classList.toggle('can', can);
    cbn.querySelector('span').textContent = can ? 'COLLAPSE → +' + Core.collapsePreview(g) + ' core' + (Core.collapsePreview(g) > 1 ? 's' : '') : 'COLLAPSE (min ' + fmtDepth(CFG.collapse.minDepth) + ')';
    // stall
    $('stall').classList.toggle('on', s.events.stall > 0);
    if (s.events.stall > 0) $('stall').textContent = 'VENTING ' + Math.ceil(s.events.stall) + 's';
    // vein
    var vb = $('vein-btn');
    if (s.events.vein) {
      vb.classList.add('on');
      var pos = R.veinScreenPos();
      if (pos) { vb.style.left = pos.x + 'px'; vb.style.top = pos.y + 'px'; }
      vb.querySelector('.vt').textContent = s.events.vein.timeLeft.toFixed(1);
      vb.querySelector('.vr').textContent = '+' + fmt(s.events.vein.reward);
    } else vb.classList.remove('on');
    if (s.events.gas) $('gas-timer').textContent = Math.ceil(s.events.gas.timeLeft) + 's';
    updateRigList(); updateUpgradeList();
    if (force) { updateSettingsButtons(); R.setRigs(s.rigs); R.setQuality(s.settings.particles); }
    $('tree-cores').textContent = s.cores;
    $('run-info').textContent = 'run ' + fmtTime(s.stats.runTime) + ' · collapse ' + s.collapses + ' · total ' + fmtTime(s.stats.playTime);
  }
  function updateSettingsButtons() {
    $('btn-sound').textContent = g.s.settings.sound ? '🔊 SUARA' : '🔇 SUARA';
    $('btn-particles').textContent = '✦ PARTIKEL: ' + ['RENDAH', 'SEDANG', 'TINGGI'][g.s.settings.particles];
  }
  function toggleSound() { g.s.settings.sound = !g.s.settings.sound; A.setMuted(!g.s.settings.sound); updateSettingsButtons(); }

  /* ---- floating numbers ---- */
  function spawnFloat(r) {
    var layer = $('floats'), el = floatPool.pop() || document.createElement('div');
    el.className = 'float' + (r.crit ? ' crit' : '') + (r.chain ? ' chain' : '');
    el.textContent = (r.crit ? (r.chain ? 'RESONANCE x' + (r.chain + 1) + ' ' : 'CRIT ') : '') + '+' + fmt(r.ore);
    var rect = $('tapzone').getBoundingClientRect();
    el.style.left = (rect.width * 0.5 + (Core.random() - 0.5) * rect.width * 0.3) + 'px';
    el.style.top = (rect.height * 0.55 + (Core.random() - 0.5) * 40) + 'px';
    layer.appendChild(el);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); floatPool.push(el); }, 900);
  }

  /* ---- toasts, cards, modals ---- */
  function toast(msg, cls) {
    var t = document.createElement('div'); t.className = 'toast ' + (cls || ''); t.textContent = msg;
    $('toasts').appendChild(t);
    setTimeout(function () { t.classList.add('out'); }, 2600);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 3200);
  }
  function showStratumCard(st) {
    var c = $('stratum-card');
    c.querySelector('.sc-name').textContent = st.name;
    c.querySelector('.sc-desc').textContent = st.desc;
    c.style.setProperty('--acc', '#' + st.accent.toString(16).padStart(6, '0'));
    c.classList.remove('show'); void c.offsetWidth; c.classList.add('show');
    R.flash('#' + st.accent.toString(16).padStart(6, '0'));
  }
  function showModal(id) { closeModals(); $(id).classList.add('on'); $('modals').classList.add('on'); }
  function closeModals() { document.querySelectorAll('.modal').forEach(function (m) { m.classList.remove('on'); }); $('modals').classList.remove('on'); }
  function showGas() { showModal('modal-gas'); }
  function hideGas() { if ($('modal-gas').classList.contains('on')) closeModals(); }
  function askCollapse() {
    if (!Core.canCollapse(g)) { toast('Belum cukup dalam untuk collapse.', 'warn'); return; }
    var c = Core.collapsePreview(g);
    $('collapse-text').innerHTML = 'Runtuhkan poros di <b>' + fmtDepth(g.s.runMaxDepth) + '</b>.<br>Ore, rig, dan upgrade run hilang.<br><br>Dapat <b class="acc">' + c + ' Core' + (c > 1 ? 's' : '') + '</b> → total power permanen +' + Math.round(CFG.collapse.corePowerBonus * Math.pow(g.s.totalCores + c, CFG.collapse.corePowerExp) * 100) + '%.' +
      (Core.effect(g, 'startDepthFrac') > 0 ? '<br>Run baru mulai di ' + fmtDepth(g.s.bestDepth * Core.effect(g, 'startDepthFrac')) + '.' : '');
    showModal('modal-collapse');
  }
  function doCollapse() {
    closeModals();
    var from = g.s.depth;
    var gained = Core.collapse(g);
    A.collapse();
    R.onCollapse(from, g.s.depth, g.s.collapses, function () {
      lastStratum = Core.stratumIndex(g.s.depth);
      R.onStratum(lastStratum);
      buildRigList(); buildUpgradeList(); buildTree(); setTab('cores');
      toast('COLLAPSE. +' + gained + ' Core' + (gained > 1 ? 's' : ''), 'good');
      save();
    });
  }
  function showWelcome(res) {
    $('welcome-text').innerHTML = 'Lu pergi <b>' + fmtTime(res.elapsed) + '</b>' + (res.capped < res.elapsed ? ' (dihitung ' + fmtTime(res.capped) + ', cap offline)' : '') +
      '.<br>Rig bekerja di <b>' + Math.round(Core.offlineRate(g) * 100) + '%</b> kecepatan.<br><br>' +
      'Turun <b class="acc">' + fmtDepth(res.meters) + '</b> · <b class="acc">+' + fmt(res.ore) + ' ore</b>';
    showModal('modal-welcome');
    R.timelapse(res.fromDepth, res.toDepth);
    countUp($('welcome-ore'), res.ore);
  }
  function countUp(el, target) {
    if (!el) return;
    var t0 = performance.now(), dur = 1800;
    (function step(now) { var p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3); el.textContent = '+' + fmt(target * e); if (p < 1) requestAnimationFrame(step); })(t0);
  }
  function showHelp(first) { $('help-title').textContent = first ? 'DEEP DRILL' : 'CARA MAIN'; showModal('modal-help'); }

  /* ---- tooltip ---- */
  function showTip(anchor, html) {
    var tip = $('tip'); tip.innerHTML = html; tip.classList.add('on');
    var r = anchor.getBoundingClientRect();
    tip.style.top = Math.min(window.innerHeight - tip.offsetHeight - 8, r.top) + 'px';
    tip.style.left = (r.left - tip.offsetWidth - 10) + 'px';
  }
  function hideTip() { $('tip').classList.remove('on'); }

  /* ---- save io ---- */
  function exportSave() {
    var blob = new Blob([Core.serialize(g)], { type: 'application/json' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = 'deepdrill-save-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.json';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    toast('Save diexport.', 'good');
  }
  function importSave(e) {
    var f = e.target.files[0]; if (!f) return;
    var rd = new FileReader();
    rd.onload = function () {
      var o = Core.parse(rd.result);
      if (!o || o.rigs === undefined) { toast('File save tidak valid.', 'bad'); return; }
      o.lastSave = Date.now();
      try { localStorage.setItem(CFG.save.key, JSON.stringify(o)); } catch (err) {}
      location.reload();
    };
    rd.readAsText(f); e.target.value = '';
  }
  function hardReset() {
    if (!confirm('Hapus SEMUA progres termasuk Cores? Tidak bisa dibatalkan.')) return;
    try { localStorage.removeItem(CFG.save.key); } catch (e) {}
    window.removeEventListener('beforeunload', save);
    location.reload();
  }

  UI.toast = toast;
  document.addEventListener('DOMContentLoaded', UI.init);
})(typeof window !== 'undefined' ? window : globalThis);
