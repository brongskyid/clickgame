/* Proyeksi 30 hari: 3 sesi/hari x 20 menit aktif (3 cps), sisanya offline (rate offline, cap).
 * Collapse saat cores run >= max(3, 60% total cores) atau run > 10 jam. Cores dibelanjakan ke node termurah.
 * Jalankan: node sim/month.js [hari] */
var path = require('path');
var CFG = require(path.join(__dirname, '..', 'config.js')); global.CONFIG = CFG;
var Core = require(path.join(__dirname, '..', 'game.js'));
var days = parseFloat(process.argv[2]) || 30;
var seed = 777; Core.random = function () { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
var g = Core.create();
g.on('vein', function () { Core.clickVein(g); });
g.on('gas', function () { Core.resolveGas(g, 'vent'); });
var cps = 3;
function tapOps() { return cps * Core.tapPower(g) * 1.5 / Core.hardness(g) * Core.richness(g) * Core.oreMult(g); }
function buyStep() {
  var guard = 0;
  while (guard++ < 200) {
    var best = null, bestT = Infinity, kind = null;
    CFG.rigs.forEach(function (r) { if (!Core.rigUnlocked(g, r.id)) return; var pt = Core.rigPayoff(g, r.id, 1); if (pt < bestT) { bestT = pt; best = r.id; kind = 'rig'; } });
    CFG.upgrades.forEach(function (u) { var lv = g.s.upgrades[u.id] || 0; if (lv >= u.maxLevel) return; var before = tapOps() + Core.orePerSec(g); g.s.upgrades[u.id] = lv + 1; var after = tapOps() + Core.orePerSec(g); g.s.upgrades[u.id] = lv; var gain = after - before; if (gain <= 0) return; var pt = Core.upCost(g, u.id) / gain; if (pt < bestT) { bestT = pt; best = u.id; kind = 'up'; } });
    if (!best) return;
    var cost = kind === 'rig' ? Core.rigCost(g, best, 1) : Core.upCost(g, best);
    if (g.s.ore < cost) return;
    if (kind === 'rig') Core.buyRig(g, best, 1); else Core.buyUpgrade(g, best);
  }
}
function spendCores() {
  var guard = 0;
  while (guard++ < 50) {
    var best = null, bc = Infinity;
    CFG.coreTree.forEach(function (n) { if ((g.s.tree[n.id] || 0) >= n.maxLevel) return; var c = Core.nodeCost(g, n.id); if (c < bc) { bc = c; best = n.id; } });
    if (!best || !Core.buyNode(g, best)) return;
  }
}
var t = 0, T = days * 86400, dt = 1, log = [], tapAcc = 0, buyAcc = 0, runs = [], runStart = 0, lastDay = -1, maxStratum = 0;
while (t < T) {
  var tod = t % 86400, inSession = (tod % 28800) < 1200; // 3 sesi/hari, 20 menit
  if (inSession) {
    Core.tick(g, dt); tapAcc += cps * dt; while (tapAcc >= 1) { Core.tap(g, false); tapAcc -= 1; }
    buyAcc += dt; if (buyAcc >= 1) { buyAcc = 0; buyStep(); }
    var pv = Core.collapsePreview(g);
    if (pv >= Math.max(3, 0.6 * g.s.totalCores) || (t - runStart) > 10 * 3600 && pv >= 1) {
      runs.push({ t: t, dur: t - runStart, depth: g.s.runMaxDepth, cores: pv });
      Core.collapse(g); spendCores(); runStart = t;
    }
  } else {
    // offline: hanya rig, rate offline, cap
    var sinceSession = (tod % 28800) - 1200, cap = Core.offlineCapSeconds(g);
    if (sinceSession < cap) Core.tick(g, dt * Core.offlineRate(g));
    t += 59; // percepat: offline tidak butuh resolusi tinggi
  }
  t += dt;
  var si = Core.stratumIndex(g.s.depth); if (si > maxStratum) maxStratum = si;
  var day = Math.floor(t / 86400);
  if (day !== lastDay) { lastDay = day; log.push({ day: day, best: g.s.bestDepth, cores: g.s.totalCores, collapses: g.s.collapses, stratum: CFG.strata[Core.stratumIndex(g.s.bestDepth)].name }); }
}
console.log('=== 30 hari, 3 sesi x 20 menit/hari ===');
log.forEach(function (l) { console.log('hari ' + String(l.day).padStart(2) + '  best ' + Core.fmtDepth(l.best).padEnd(10) + ' ' + l.stratum.padEnd(8) + ' cores total ' + String(l.cores).padEnd(6) + ' collapses ' + l.collapses); });
console.log('Run pertama: ' + runs.slice(0, 6).map(function (r) { return Core.fmtTime(r.dur) + '→' + r.cores + 'c@' + Core.fmtDepth(r.depth); }).join(' | '));
console.log('Tree: ' + JSON.stringify(g.s.tree));
