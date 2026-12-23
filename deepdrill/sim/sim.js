/* Simulator balance Deep Drill. Jalankan: node sim/sim.js [jam] [cps] [menitAktif] [--tree p_power=3,y_ore=2] [--cores N]
 * Bot: klik cps per detik, beli rig/upgrade dengan balik modal tercepat, auto-klik vein, selalu vent gas. */
var path = require('path');
var CFG = require(path.join(__dirname, '..', 'config.js'));
global.CONFIG = CFG;
var Core = require(path.join(__dirname, '..', 'game.js'));

var args = process.argv.slice(2);
var hours = parseFloat(args[0]) || 3, cps = args[1] !== undefined ? parseFloat(args[1]) : 3;
var activeMin = (args[2] !== undefined && !isNaN(parseFloat(args[2]))) ? parseFloat(args[2]) : hours * 60;
var treeArg = (args.indexOf('--tree') >= 0) ? args[args.indexOf('--tree') + 1] : '';
var coresArg = (args.indexOf('--cores') >= 0) ? parseInt(args[args.indexOf('--cores') + 1]) : 0;
var quiet = args.indexOf('--quiet') >= 0;

// RNG seeded agar hasil stabil
var seed = 12345; Core.random = function () { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

var g = Core.create();
g.s.totalCores = coresArg;
if (treeArg) treeArg.split(',').forEach(function (kv) { var p = kv.split('='); g.s.tree[p[0]] = +p[1]; });
if (coresArg || treeArg) { // mulai seperti run setelah collapse
  g.s.bestDepth = coresArg ? Math.pow(coresArg, 1 / CFG.collapse.exponent) * CFG.collapse.divisor : 0;
  g.s.collapses = 1; g.s.cores = 0; g.s.runMaxDepth = 0;
  var sd = g.s.bestDepth * Core.effect(g, 'startDepthFrac'); g.s.depth = sd; g.s.runMaxDepth = sd;
  var kit = Core.effect(g, 'startRigs'); CFG.rigs.forEach(function (r) { g.s.rigs[r.id] = sd >= r.unlockDepth ? kit : 0; });
}
g.on('vein', function () { Core.clickVein(g); });
g.on('gas', function () { Core.resolveGas(g, 'vent'); });

var reached = {}, lastStratum = -1, log = [];
var dt = 0.1, T = hours * 3600, t = 0, tapAcc = 0, buyAcc = 0;
var bestCph = 0, bestCphT = 0, bestCores = 0, snapshots = [];

function tapOrePerSec() { // perkiraan ore/s dari klik
  return cps * Core.tapPower(g) * 1.5 / Core.hardness(g) * Core.richness(g) * Core.oreMult(g);
}
function buyStep() {
  var guard = 0;
  while (guard++ < 100) {
    var best = null, bestT = Infinity, kind = null;
    CFG.rigs.forEach(function (r) {
      if (!Core.rigUnlocked(g, r.id)) return;
      var pt = Core.rigPayoff(g, r.id, 1);
      if (pt < bestT) { bestT = pt; best = r.id; kind = 'rig'; }
    });
    CFG.upgrades.forEach(function (u) {
      var lv = g.s.upgrades[u.id] || 0; if (lv >= u.maxLevel) return;
      var cost = Core.upCost(g, u.id), gain = 0;
      var before = tapOrePerSec() + Core.orePerSec(g);
      g.s.upgrades[u.id] = lv + 1; var after = tapOrePerSec() + Core.orePerSec(g); g.s.upgrades[u.id] = lv;
      gain = after - before; if (gain <= 0) return;
      var pt = cost / gain;
      if (pt < bestT) { bestT = pt; best = u.id; kind = 'up'; }
    });
    if (!best) return;
    var cost = kind === 'rig' ? Core.rigCost(g, best, 1) : Core.upCost(g, best);
    if (g.s.ore < cost) {
      // tunggu kalau akan terjangkau dalam 60s, jangan beli yang jelek
      return;
    }
    if (kind === 'rig') Core.buyRig(g, best, 1); else Core.buyUpgrade(g, best);
  }
}

while (t < T) {
  Core.tick(g, dt); t += dt;
  tapAcc += (t < activeMin * 60 ? cps : 0) * dt; while (tapAcc >= 1) { Core.tap(g, false); tapAcc -= 1; }
  buyAcc += dt; if (buyAcc >= 1) { buyAcc = 0; buyStep(); }
  var si = Core.stratumIndex(g.s.depth);
  if (si !== lastStratum) { lastStratum = si; reached[CFG.strata[si].name] = t; }
  var cores = Core.collapsePreview(g), cph = cores / (t / 3600);
  if (cph > bestCph) { bestCph = cph; bestCphT = t; bestCores = cores; }
  if (Math.floor(t) % 600 === 0 && Math.abs(t - Math.round(t)) < dt / 2) snapshots.push({ t: t, depth: g.s.depth, ore: g.s.ore, ops: Core.orePerSec(g), mps: Core.metersPerSec(g), cores: cores, rigs: Object.values(g.s.rigs).join('/') });
}
if (!quiet) {
  console.log('=== Deep Drill sim: ' + hours + 'h, ' + cps + ' cps, startCores=' + coresArg + (treeArg ? ', tree ' + treeArg : '') + ' ===');
  console.log('Lapisan tercapai:');
  Object.keys(reached).forEach(function (k) { console.log('  ' + k.padEnd(8) + Core.fmtTime(reached[k])); });
  console.log('Depth akhir ' + Core.fmtDepth(g.s.depth) + ' | ore/s ' + Core.fmt(Core.orePerSec(g)) + ' | cores jika collapse sekarang: ' + Core.collapsePreview(g));
  console.log('Cores/jam terbaik: ' + bestCph.toFixed(2) + ' pada ' + Core.fmtTime(bestCphT) + ' (' + bestCores + ' cores)');
  console.log('Rig akhir: ' + CFG.rigs.map(function (r) { return r.id + '=' + g.s.rigs[r.id]; }).join(' ') + ' | up: ' + JSON.stringify(g.s.upgrades));
  console.log('Snapshot tiap 10 menit:');
  snapshots.forEach(function (s) { console.log('  ' + Core.fmtTime(s.t).padEnd(8) + Core.fmtDepth(s.depth).padEnd(12) + ('ore ' + Core.fmt(s.ore)).padEnd(14) + (Core.fmt(s.ops) + ' ore/s').padEnd(16) + (Core.fmt(s.mps, 2) + ' m/s').padEnd(14) + 'cores ' + s.cores + '  rigs ' + s.rigs); });
}
module.exports = { reached: reached, g: g };
