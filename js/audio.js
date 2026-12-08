// 効果音とBGM（すべてブラウザで合成。音声ファイルは不要）
window.Sfx = (function () {
  'use strict';
  var C = window.CONFIG;
  var ac = null, master, sfxBus, bgmBus, noiseBuf, sirenG, sirenO1, sirenO2, sirenLfo, droneF, droneG;
  var tension = 0, nextBeat = 0, bgmOn = false;

  function init() {
    if (!C.SOUND) return false;
    if (ac) { if (ac.state === 'suspended') ac.resume(); return true; }
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { C.SOUND = false; return false; }
    var comp = ac.createDynamicsCompressor();
    comp.threshold.value = -10; comp.knee.value = 6; comp.ratio.value = 8; comp.attack.value = 0.002; comp.release.value = 0.2;
    master = ac.createGain(); master.gain.value = C.SOUND_VOLUME;
    master.connect(comp); comp.connect(ac.destination);
    sfxBus = ac.createGain(); sfxBus.connect(master);
    bgmBus = ac.createGain(); bgmBus.gain.value = 0; bgmBus.connect(master);
    // 2秒ぶんのホワイトノイズ
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    var d = noiseBuf.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    buildSiren(); buildDrone();
    return true;
  }
  function now() { return ac.currentTime; }
  function env(g, t, a, peak, dur) {
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }
  function noise(t, dur, type, f0, f1, q, peak, dest) {
    var s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    var f = ac.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    var g = ac.createGain(); env(g, t, 0.004, peak, dur);
    s.connect(f); f.connect(g); g.connect(dest || sfxBus); s.start(t); s.stop(t + dur + 0.05);
  }
  function tone(t, type, f0, f1, dur, peak, dest) {
    var o = ac.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    var g = ac.createGain(); env(g, t, 0.003, peak, dur);
    o.connect(g); g.connect(dest || sfxBus); o.start(t); o.stop(t + dur + 0.05);
  }
  var shaper = null;
  function dist() {
    if (shaper) return shaper;
    shaper = ac.createWaveShaper(); var n = 2048, c = new Float32Array(n);
    for (var i = 0; i < n; i++) { var x = i * 2 / n - 1; c[i] = (3 + 20) * x * 20 * Math.PI / 180 / (Math.PI + 20 * Math.abs(x)); }
    shaper.curve = c; shaper.connect(sfxBus); return shaper;
  }

  // 叩いた音：キック＋破砕音。ダメージが進むほど低く重く
  function hit(t01, crit) {
    if (!init()) return; var t = now(), p = 1 + (Math.random() - 0.5) * 0.15;
    tone(t, 'sine', 180 * p, 42, 0.22, 1.0);
    noise(t, 0.09, 'highpass', 1400 + Math.random() * 800, 0, 0.7, 0.7);
    noise(t, 0.16, 'bandpass', 700 - t01 * 400, 200, 1.2, 0.8, dist());
    if (crit) { tone(t, 'square', 900, 300, 0.12, 0.25); noise(t, 0.3, 'bandpass', 3000, 800, 2, 0.6); tone(t + 0.01, 'sine', 120, 30, 0.4, 1.0); }
  }
  // 大爆発
  function explode() {
    if (!init()) return; var t = now();
    noise(t, 3.2, 'lowpass', 9000, 60, 0.5, 1.6, dist());
    noise(t, 1.4, 'bandpass', 2500, 300, 0.6, 1.0);
    tone(t, 'sine', 90, 22, 2.8, 1.4);
    tone(t, 'sawtooth', 70, 25, 1.6, 0.5, dist());
    noise(t + 0.25, 2.5, 'lowpass', 1200, 80, 0.8, 0.9);   // 余韻のゴロゴロ
    for (var i = 0; i < 6; i++) noise(t + 0.3 + Math.random() * 1.5, 0.08, 'highpass', 3000, 0, 1, 0.35); // パチパチ
  }
  // 吸い込まれる音
  function whoosh(sec) {
    if (!init()) return; var t = now();
    var s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    var f = ac.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.5;
    f.frequency.setValueAtTime(150, t); f.frequency.exponentialRampToValueAtTime(5000, t + sec);
    var g = ac.createGain(); g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(1.3, t + sec * 0.95); g.gain.exponentialRampToValueAtTime(0.0001, t + sec + 0.15);
    s.connect(f); f.connect(g); g.connect(sfxBus); s.start(t); s.stop(t + sec + 0.2);
    var o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(60, t); o.frequency.exponentialRampToValueAtTime(900, t + sec);
    var g2 = ac.createGain(); g2.gain.setValueAtTime(0.02, t); g2.gain.exponentialRampToValueAtTime(0.35, t + sec); g2.gain.exponentialRampToValueAtTime(0.0001, t + sec + 0.1);
    o.connect(g2); g2.connect(sfxBus); o.start(t); o.stop(t + sec + 0.2);
    tone(t + sec, 'sine', 120, 30, 0.8, 1.2); // 着地のドスン
  }

  // サイレン（警報）
  function buildSiren() {
    sirenG = ac.createGain(); sirenG.gain.value = 0;
    var f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2200;
    sirenO1 = ac.createOscillator(); sirenO1.type = 'sawtooth'; sirenO1.frequency.value = 700;
    sirenO2 = ac.createOscillator(); sirenO2.type = 'square'; sirenO2.frequency.value = 703;
    sirenLfo = ac.createOscillator(); sirenLfo.frequency.value = 0.9;
    var lg = ac.createGain(); lg.gain.value = 220; sirenLfo.connect(lg); lg.connect(sirenO1.frequency); lg.connect(sirenO2.frequency);
    var mix = ac.createGain(); mix.gain.value = 0.18;
    sirenO1.connect(mix); sirenO2.connect(mix); mix.connect(f); f.connect(sirenG); sirenG.connect(sfxBus);
    sirenO1.start(); sirenO2.start(); sirenLfo.start();
  }
  function setSiren(level) {
    if (!ac) return;
    sirenG.gain.setTargetAtTime(level * 0.9, now(), 0.08);
    sirenLfo.frequency.setTargetAtTime(0.7 + level * 1.4, now(), 0.2);
  }

  // BGM：低いうなり＋心臓の鼓動。緊張度で速く・明るくなる
  function buildDrone() {
    droneF = ac.createBiquadFilter(); droneF.type = 'lowpass'; droneF.frequency.value = 180; droneF.Q.value = 6;
    droneG = ac.createGain(); droneG.gain.value = 0.32;
    [55, 55.4, 82.4, 27.5].forEach(function (fr, i) {
      var o = ac.createOscillator(); o.type = i === 3 ? 'sine' : 'sawtooth'; o.frequency.value = fr; o.connect(droneF); o.start();
    });
    droneF.connect(droneG); droneG.connect(bgmBus);
  }
  function bgm(on) {
    if (!init() || !C.BGM) return; bgmOn = on;
    bgmBus.gain.setTargetAtTime(on ? C.BGM_VOLUME : 0, now(), on ? 0.6 : 0.15);
  }
  function setTension(t) { tension = t; }
  function update() {
    if (!ac || !bgmOn) return;
    droneF.frequency.setTargetAtTime(160 + tension * 1600, now(), 0.15);
    if (now() >= nextBeat) {
      var t = Math.max(now(), nextBeat), iv = 0.95 - tension * 0.62;
      tone(t, 'sine', 70 + tension * 30, 35, 0.16, 0.9 * C.BGM_VOLUME + tension * 0.4, bgmBus);
      tone(t + 0.17, 'sine', 60 + tension * 30, 32, 0.14, 0.6 * C.BGM_VOLUME + tension * 0.3, bgmBus);
      if (tension > 0.45) noise(t + iv / 2, 0.05, 'highpass', 6000, 0, 1, 0.25 * tension, bgmBus);
      nextBeat = t + iv;
    }
  }
  return { init: init, hit: hit, explode: explode, whoosh: whoosh, setSiren: setSiren, bgm: bgm, setTension: setTension, update: update };
})();
