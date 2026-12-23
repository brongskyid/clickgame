/* DEEP DRILL — audio.js : semua SFX disintesis WebAudio, tanpa file audio. */
(function (root) {
  'use strict';
  var A = {}, ctx = null, master = null, muted = false, hum = null, humGain = null, humFilter = null, holdOn = false, unlocked = false;

  A.init = function () { /* context dibuat saat gesture pertama (autoplay policy) */ };
  A.unlock = function () {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    try {
      ctx = new (root.AudioContext || root.webkitAudioContext)();
      master = ctx.createGain(); master.gain.value = muted ? 0 : 0.5; master.connect(ctx.destination);
      // dengung bor
      hum = ctx.createOscillator(); hum.type = 'sawtooth'; hum.frequency.value = 55;
      humFilter = ctx.createBiquadFilter(); humFilter.type = 'lowpass'; humFilter.frequency.value = 300; humFilter.Q.value = 2;
      humGain = ctx.createGain(); humGain.gain.value = 0;
      hum.connect(humFilter); humFilter.connect(humGain); humGain.connect(master); hum.start();
      unlocked = true;
    } catch (e) { ctx = null; }
  };
  A.setMuted = function (m) { muted = m; if (master) master.gain.setTargetAtTime(m ? 0 : 0.5, ctx.currentTime, 0.05); };

  function noise(dur) {
    var n = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    var src = ctx.createBufferSource(); src.buffer = buf; return src;
  }
  function env(gainNode, t, a, peak, d) { var g = gainNode.gain; g.cancelScheduledValues(t); g.setValueAtTime(0.0001, t); g.linearRampToValueAtTime(peak, t + a); g.exponentialRampToValueAtTime(0.0001, t + a + d); }
  function tone(type, f0, f1, dur, vol, t) {
    var o = ctx.createOscillator(), g = ctx.createGain(); o.type = type;
    o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    env(g, t, 0.005, vol, dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
  }

  A.strike = function (crit, power, hold) {
    if (!ctx || muted) return;
    var t = ctx.currentTime, v = hold ? 0.12 : 0.3;
    // thud
    tone('sine', crit ? 160 : 110, 40, crit ? 0.25 : 0.12, crit ? 0.7 : v, t);
    // debris
    var n = noise(0.08), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'bandpass'; f.frequency.value = crit ? 2400 : 1200 + Math.random() * 800; f.Q.value = 0.8;
    env(g, t, 0.002, crit ? 0.35 : v * 0.6, 0.08); n.connect(f); f.connect(g); g.connect(master); n.start(t);
    if (crit) { tone('square', 880, 1760, 0.12, 0.08, t + 0.02); }
  };
  A.setHold = function (on) {
    holdOn = on;
    if (!ctx) return;
    humGain.gain.setTargetAtTime(on ? 0.18 : 0, ctx.currentTime, 0.08);
  };
  A.setPowerLevel = function (lvl) { // 0..1 untuk pitch dengung
    if (!ctx) return;
    hum.frequency.setTargetAtTime(45 + lvl * 80, ctx.currentTime, 0.2);
    humFilter.frequency.setTargetAtTime(250 + lvl * 900, ctx.currentTime, 0.2);
  };
  A.buy = function () { if (!ctx || muted) return; var t = ctx.currentTime; tone('triangle', 520, 780, 0.07, 0.12, t); tone('triangle', 780, 1040, 0.07, 0.1, t + 0.06); };
  A.veinSpawn = function () { if (!ctx || muted) return; var t = ctx.currentTime; [660, 990].forEach(function (f, i) { tone('sine', f, f * 1.01, 0.3, 0.1, t + i * 0.12); }); };
  A.vein = function () { if (!ctx || muted) return; var t = ctx.currentTime; [523, 659, 784, 1047, 1319].forEach(function (f, i) { tone('triangle', f, f, 0.18, 0.16, t + i * 0.06); }); };
  A.gas = function () { if (!ctx || muted) return; var t = ctx.currentTime, n = noise(1.2), f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'highpass'; f.frequency.value = 3000; env(g, t, 0.3, 0.12, 0.9); n.connect(f); f.connect(g); g.connect(master); n.start(t); tone('sine', 220, 180, 0.6, 0.08, t); };
  A.ignite = function (win) {
    if (!ctx || muted) return; var t = ctx.currentTime;
    var n = noise(0.6), f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'lowpass'; f.frequency.setValueAtTime(3000, t); f.frequency.exponentialRampToValueAtTime(100, t + 0.6);
    env(g, t, 0.005, 0.8, 0.6); n.connect(f); f.connect(g); g.connect(master); n.start(t);
    tone('sine', 90, 30, 0.6, 0.7, t);
    if (win) [392, 494, 587, 784].forEach(function (fq, i) { tone('triangle', fq, fq, 0.3, 0.14, t + 0.4 + i * 0.09); });
    else tone('sawtooth', 200, 60, 0.7, 0.15, t + 0.3);
  };
  A.stratum = function (idx) {
    if (!ctx || muted) return; var t = ctx.currentTime, base = 196 * Math.pow(1.06, idx);
    [1, 1.25, 1.5, 2].forEach(function (r, i) { tone('triangle', base * r, base * r, 0.6, 0.14, t + i * 0.11); });
    var n = noise(1.5), f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'lowpass'; f.frequency.value = 180; env(g, t, 0.1, 0.35, 1.3); n.connect(f); f.connect(g); g.connect(master); n.start(t);
  };
  A.overdrive = function (on) { if (!ctx || muted) return; var t = ctx.currentTime; if (on) { tone('sawtooth', 110, 440, 0.5, 0.18, t); tone('square', 220, 880, 0.5, 0.08, t + 0.05); } else tone('sawtooth', 440, 110, 0.4, 0.1, t); };
  A.collapse = function () {
    if (!ctx || muted) return; var t = ctx.currentTime;
    var n = noise(2.5), f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'lowpass'; f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(60, t + 2.2);
    env(g, t, 0.15, 0.9, 2.2); n.connect(f); f.connect(g); g.connect(master); n.start(t);
    tone('sine', 70, 25, 2.0, 0.6, t);
    [262, 330, 392, 523].forEach(function (fq, i) { tone('triangle', fq, fq, 0.5, 0.12, t + 1.6 + i * 0.12); });
  };
  root.DD = root.DD || {}; root.DD.Audio = A;
})(window);
