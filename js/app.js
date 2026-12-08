// 都道府県を壊そう！ 本体（炎上・爆発演出版）
(function () {
  'use strict';
  var C = window.CONFIG, PREFS = window.PREFS, SIZE = window.MAP_SIZE, S = window.Sfx;
  var NS = 'http://www.w3.org/2000/svg';
  var $ = function (id) { return document.getElementById(id); };
  var stage = $('stage'), world = $('world'), svg = $('map'), fx = $('fx'), ctx = fx.getContext('2d'), video = $('video');
  var VW = SIZE.w, VH = SIZE.h;

  // ---------- 状態 ----------
  var state = 'play';          // play | boom | suck | video
  var current = null, lastInput = performance.now(), lastHit = 0;
  var combo = 0, lastComboAt = 0, stopUntil = 0, shakeAmp = 0;
  var cam = { s: 1, x: 0, y: 0 }, camT = { s: 1, x: 0, y: 0 }, camSpeed = 0.12;
  var byCode = {};

  // ---------- 地図 ----------
  svg.setAttribute('viewBox', '0 0 ' + VW + ' ' + VH);
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  var defs = el('defs', {}, svg);
  defs.innerHTML = '<filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2" result="b"/>' +
    '<feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>';
  var gMap = el('g', {}, svg);
  var ob = window.OKINAWA_BOX;
  el('rect', { 'class': 'okibox', x: ob[0], y: ob[1], width: ob[2] - ob[0], height: ob[3] - ob[1] }, gMap);
  var okl = el('text', { x: ob[0] + 10, y: ob[3] - 10, fill: 'rgba(255,255,255,.6)', 'font-size': 16, 'font-weight': 700 }, gMap);
  okl.textContent = '沖縄県';

  // 面積が大きい県ほどHPが多い（いちばん小さい県＝HP_MIN回、そこから面積に応じて増える）
  var HP_UNIT = 3333;
  var minKm2 = Math.min.apply(null, PREFS.map(function (p) { return p.km2; }));
  PREFS.forEach(function (p) {
    p.hp = Math.round(C.HP_MIN * Math.pow(p.km2 / minKm2, C.HP_CURVE));
    p.hp = Math.max(C.HP_MIN, Math.min(C.HP_MAX, p.hp));
  });
  PREFS.forEach(function (p) {
    var g = el('g', {}, gMap);
    p.path = el('path', { 'class': 'pref', d: p.d, 'data-code': p.code }, g);
    var cp = el('clipPath', { id: 'cp' + p.code }, defs); el('path', { d: p.d }, cp);
    p.heat = el('path', { 'class': 'heat', d: p.d }, g);
    p.cracks = el('g', { 'clip-path': 'url(#cp' + p.code + ')', filter: 'url(#glow)' }, g);
    p.g = g; p.dmg = 0; p.clicks = 0; p.last = 0; p.path2d = new Path2D(p.d);
    byCode[p.code] = p;
  });
  function el(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e); return e;
  }

  // 県の中の点をサンプリング（煙の発生位置・チリ・カメラの寄り先に使う）
  function samples(p, want) {
    var key = 's' + want; if (p[key]) return p[key];
    var bw = p.b[2] - p.b[0], bh = p.b[3] - p.b[1];
    var k = Math.sqrt(want * 3 / Math.max(1, bw * bh)); k = Math.min(Math.max(k, 0.05), 6);
    var w = Math.max(2, Math.ceil(bw * k)), h = Math.max(2, Math.ceil(bh * k));
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var x = c.getContext('2d'); x.setTransform(k, 0, 0, k, -p.b[0] * k, -p.b[1] * k); x.fill(p.path2d);
    var d = x.getImageData(0, 0, w, h).data, pts = [];
    for (var yy = 0; yy < h; yy++) for (var xx = 0; xx < w; xx++) if (d[(yy * w + xx) * 4 + 3] > 100) pts.push([p.b[0] + (xx + 0.5) / k, p.b[1] + (yy + 0.5) / k]);
    if (!pts.length) pts.push([p.c[0], p.c[1]]);
    pts.cell = 1 / k; p[key] = pts; return pts;
  }
  function focusBox(p) {   // 離島を除いた「本体」（いちばん大きい陸地）の範囲
    if (p.fb) return p.fb;
    var best = null, bestA = -1;
    p.d.split('M').forEach(function (sub) {
      var n = sub.match(/-?\d+(\.\d+)?/g); if (!n || n.length < 6) return;
      var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (var i = 0; i + 1 < n.length; i += 2) { var x = +n[i], y = +n[i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      var a = (x1 - x0) * (y1 - y0); if (a > bestA) { bestA = a; best = [x0, y0, x1, y1]; }
    });
    p.fb = best || p.b; return p.fb;
  }
  var hitCtx = document.createElement('canvas').getContext('2d');
  function inside(p, wx, wy) { return hitCtx.isPointInPath(p.path2d, wx, wy); }

  // ---------- 座標 ----------
  function M() { return gMap.getScreenCTM(); }
  function toWorld(cx, cy) { var pt = svg.createSVGPoint(); pt.x = cx; pt.y = cy; return pt.matrixTransform(M().inverse()); }
  function toScreen(wx, wy, m) { m = m || M(); return [m.a * wx + m.c * wy + m.e, m.b * wx + m.d * wy + m.f]; }

  // ---------- カメラ ----------
  function zoomTo(p) {
    var fb = focusBox(p), bw = Math.max(20, fb[2] - fb[0]), bh = Math.max(20, fb[3] - fb[1]);
    var s = Math.min(VW * 0.62 / bw, VH * 0.42 / bh); s = Math.max(1.5, Math.min(10, s));
    var cx = (fb[0] + fb[2]) / 2, cy = (fb[1] + fb[3]) / 2;
    camT = { s: s, x: VW / 2 - s * cx, y: VH / 2 - s * cy }; camSpeed = 0.1;
  }
  function zoomOut() { camT = { s: 1, x: 0, y: 0 }; camSpeed = 0.07; }
  function applyCam() { gMap.setAttribute('transform', 'translate(' + cam.x.toFixed(2) + ' ' + cam.y.toFixed(2) + ') scale(' + cam.s.toFixed(4) + ')'); }

  // ---------- パーティクル ----------
  var dpr = 1;
  function resize() { dpr = Math.min(window.devicePixelRatio || 1, 2); fx.width = innerWidth * dpr; fx.height = innerHeight * dpr; }
  addEventListener('resize', resize); resize();
  function sprite(rgb, a) {
    var c = document.createElement('canvas'); c.width = c.height = 64; var x = c.getContext('2d');
    var g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(' + rgb + ',' + a + ')'); g.addColorStop(0.4, 'rgba(' + rgb + ',' + a * 0.55 + ')'); g.addColorStop(1, 'rgba(' + rgb + ',0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64); return c;
  }
  var FIRE = [sprite('255,250,220', 1), sprite('255,200,60', 1), sprite('255,110,10', 1), sprite('200,30,0', 0.9), sprite('60,20,10', 0.7)];
  var SMOKE = sprite('40,40,46', 0.55), SMOKE2 = sprite('90,85,90', 0.4);
  var parts = [], rings = [], CHUNK = ['#6aa84f', '#8a7a55', '#4a3326', '#2a1a14', '#b39b62', '#1c1410', '#ff7a1a'];

  // kind: chunk / fire / smoke / ember / spark。位置・速度はワールド座標、size は画面px
  function add(kind, wx, wy, vx, vy, size, life, o) {
    o = o || {}; parts.push({ k: kind, x: wx, y: wy, vx: vx, vy: vy, s: size, t: 0, max: life, g: o.g || 0, c: o.c, delay: o.delay || 0, grow: o.grow || 0, drag: o.drag || 0.985 });
  }
  function burst(wx, wy, n, kind, speed, size, life, o) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, sp = speed * (0.3 + Math.random());
      add(kind, wx, wy, Math.cos(a) * sp / cam.s, Math.sin(a) * sp / cam.s - (o && o.up || 0) / cam.s, size * (0.5 + Math.random()), life * (0.6 + Math.random() * 0.8), o);
    }
  }
  function drawFx(dt, now) {
    var m = M();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, innerWidth, innerHeight);
    var k = dt / 16.7;
    for (var i = parts.length - 1; i >= 0; i--) {
      var q = parts[i];
      if (q.delay > 0) { q.delay -= dt; if (q.k === 'chunk') { var sp0 = toScreen(q.x, q.y, m); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.fillStyle = q.c; ctx.fillRect(sp0[0], sp0[1], q.s, q.s); } continue; }
      q.t += dt; if (q.t >= q.max) { parts.splice(i, 1); continue; }
      q.vx *= Math.pow(q.drag, k); q.vy = q.vy * Math.pow(q.drag, k) + q.g * k / cam.s;
      q.x += q.vx * k; q.y += q.vy * k;
      var u = q.t / q.max, sp = toScreen(q.x, q.y, m), s = q.s * (1 + q.grow * u);
      if (q.k === 'chunk') {
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1 - u * u; ctx.fillStyle = q.c; ctx.fillRect(sp[0], sp[1], s * (1 - u * 0.5), s * (1 - u * 0.5));
      } else if (q.k === 'fire') {
        ctx.globalCompositeOperation = u < 0.7 ? 'lighter' : 'source-over';
        ctx.globalAlpha = 1 - u; ctx.drawImage(FIRE[Math.min(4, Math.floor(u * 5))], sp[0] - s / 2, sp[1] - s / 2, s, s);
      } else if (q.k === 'smoke') {
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = Math.min(1, u * 4) * (1 - u);
        ctx.drawImage(q.c ? SMOKE2 : SMOKE, sp[0] - s / 2, sp[1] - s / 2, s, s);
      } else { // ember / spark
        ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = (1 - u) * (q.k === 'ember' ? 0.6 + 0.4 * Math.sin(now / 40 + i) : 1);
        ctx.fillStyle = q.c || '#ffb040'; ctx.fillRect(sp[0] - s / 2, sp[1] - s / 2, s, s);
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    for (var j = rings.length - 1; j >= 0; j--) {
      var r = rings[j]; r.t += dt; if (r.t < 0) continue; if (r.t >= r.max) { rings.splice(j, 1); continue; }
      var v = r.t / r.max, e = 1 - Math.pow(1 - v, 3), c = toScreen(r.x, r.y, m);
      ctx.globalAlpha = 0.95 * (1 - v); ctx.strokeStyle = r.c; ctx.lineWidth = r.w * (1 - v) + 1;
      ctx.beginPath(); ctx.arc(c[0], c[1], r.r * e, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // ---------- ひび（中が燃えて光る） ----------
  function addCrack(p, sx, sy) {
    var frac = p.dmg / p.hp, len = Math.max(12, (p.b[2] - p.b[0] + p.b[3] - p.b[1]) * (0.08 + Math.random() * 0.18));
    var ang = Math.random() * Math.PI * 2, x = sx, y = sy, pts = [[x, y]], segs = 4 + ((Math.random() * 4) | 0);
    for (var i = 0; i < segs; i++) {
      ang += (Math.random() - 0.5) * 1.3; x += Math.cos(ang) * len / segs; y += Math.sin(ang) * len / segs; pts.push([x, y]);
      if (Math.random() < 0.35) crackLine(p, branchPts(x, y, ang + (Math.random() < .5 ? 1 : -1) * (0.7 + Math.random() * 0.5), len * 0.45), 1 + frac * 2);
    }
    crackLine(p, pts, 2 + frac * 5);
  }
  function branchPts(x, y, ang, len) { var pts = [[x, y]]; for (var i = 0; i < 3; i++) { ang += Math.random() - 0.5; x += Math.cos(ang) * len / 3; y += Math.sin(ang) * len / 3; pts.push([x, y]); } return pts; }
  function crackLine(p, pts, w) {
    var s = pts.map(function (a) { return a[0].toFixed(1) + ',' + a[1].toFixed(1); }).join(' ');
    el('polyline', { 'class': 'crackO', points: s, 'stroke-width': w * 1.8 }, p.cracks);
    el('polyline', { 'class': 'crackI', points: s, 'stroke-width': Math.max(1, w * 0.55) }, p.cracks);
    while (p.cracks.childNodes.length > C.MAX_CRACKS * 2) { p.cracks.removeChild(p.cracks.firstChild); p.cracks.removeChild(p.cracks.firstChild); }
  }
  function clearCracks(p) { while (p.cracks.firstChild) p.cracks.removeChild(p.cracks.firstChild); p.heat.style.opacity = 0; }

  // 焦げていく色：緑 → 焼け茶 → 炭
  var C0 = [143, 207, 107], C1 = [150, 92, 40], C2 = [38, 24, 18];
  function tint(p) {
    var t = Math.min(1, p.dmg / p.hp), a, b, u;
    if (t === 0) { p.path.style.fill = ''; return; }
    if (t < 0.5) { a = C0; b = C1; u = t / 0.5; } else { a = C1; b = C2; u = (t - 0.5) / 0.5; }
    p.path.style.fill = 'rgb(' + a.map(function (v, i) { return Math.round(v + (b[i] - v) * u); }).join(',') + ')';
  }

  // ---------- 表示 ----------
  function fmt(n) { return n.toLocaleString('en-US'); }
  function hud(p) {
    var r = Math.max(0, 1 - p.dmg / p.hp);
    $('hudName').textContent = p.name;
    $('hudHp').textContent = 'HP ' + fmt(Math.round(p.hp * HP_UNIT * r));
    $('hudBar').style.width = (r * 100) + '%'; $('hudLag').style.width = (r * 100) + '%';
    $('hudCount').textContent = '面積 ' + fmt(p.km2) + ' km²　／　ヒット ' + p.clicks + '回';
    $('hud').classList.add('on');
  }
  function setTarget(p) {
    if (current && current !== p) current.path.classList.remove('target');
    current = p; svg.classList.toggle('locked', !!p);
    if (p) { p.path.classList.add('target'); p.g.parentNode.appendChild(p.g); hud(p); zoomTo(p); $('label').style.display = 'none'; }
    else { $('hud').classList.remove('on'); zoomOut(); }
  }
  function dmgText(x, y, val, crit) {
    var d = document.createElement('div'); d.className = 'dmg' + (crit ? ' crit' : '');
    d.style.left = (x + (Math.random() - 0.5) * 60) + 'px'; d.style.top = (y - 20) + 'px';
    d.style.fontSize = (crit ? 64 : 40 + Math.random() * 10) + 'px';
    d.innerHTML = (crit ? '<small>CRITICAL!!</small>' : '') + '-' + fmt(val);
    stage.appendChild(d); setTimeout(function () { d.remove(); }, 800);
  }
  function bumpCombo() {
    $('comboN').textContent = combo; var c = $('combo');
    if (combo >= 3) c.classList.add('on');
    c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump');
  }
  function flash(op, ms) { var f = $('flash'); f.style.transition = 'none'; f.style.opacity = op; void f.offsetWidth; f.style.transition = 'opacity ' + ms + 'ms ease-out'; f.style.opacity = 0; }

  // ---------- 叩く ----------
  stage.addEventListener('pointerdown', function (e) {
    lastInput = performance.now(); $('idle').classList.remove('on');
    S.init(); if (C.BGM) S.bgm(state === 'play');
    if (state !== 'play') return;
    if (e.target.closest && e.target.closest('button')) return;
    e.preventDefault();
    var p = current;
    var t = e.target.closest ? e.target.closest('.pref') : null;
    if (!p) { if (!t) return; p = byCode[t.getAttribute('data-code')]; setTarget(p); }
    hit(p, e.clientX, e.clientY);
  });

  function hit(p, cx, cy) {
    var now = performance.now();
    var crit = Math.random() < 0.15;
    p.dmg += crit ? 2 : 1; p.clicks += 1; p.last = now; lastHit = now;
    combo = (now - lastComboAt < 1200) ? combo + 1 : 1; lastComboAt = now; bumpCombo();
    var w = toWorld(cx, cy);
    if (!inside(p, w.x, w.y)) { var sm = samples(p, 600), q = sm[(Math.random() * sm.length) | 0]; w = { x: q[0], y: q[1] }; var sc = toScreen(w.x, w.y); cx = sc[0]; cy = sc[1]; }
    var frac = Math.min(1, p.dmg / p.hp);
    addCrack(p, w.x, w.y); if (crit) addCrack(p, w.x, w.y);
    tint(p); hud(p);
    burst(w.x, w.y, 10 + frac * 18, 'spark', 7 + frac * 8, 4, 380, { c: '#fff3c0', drag: 0.93 });
    burst(w.x, w.y, 6 + frac * 10, 'chunk', 4 + frac * 4, 5, 700, { c: CHUNK[(Math.random() * 4) | 0], g: 0.35, up: 3 });
    burst(w.x, w.y, crit ? 8 : 3, 'fire', 2, 40 + frac * 40, 420, { drag: 0.9 });
    rings.push({ x: w.x, y: w.y, t: 0, max: 280, r: crit ? 140 : 70, w: crit ? 8 : 4, c: crit ? '#ffd000' : '#ffffff' });
    dmgText(cx, cy, Math.round(HP_UNIT * (0.8 + Math.random() * 0.4)) * (crit ? 2 : 1), crit);
    S.hit(frac, crit);
    stopUntil = now + (crit ? 90 : 45);           // ヒットストップ
    shakeAmp = Math.max(shakeAmp, (crit ? 22 : 10) + frac * 10);
    if (crit) flash(0.35, 160);
    if (p.dmg >= p.hp) destroy(p);
  }

  // マウスのときは県名を出す
  var label = $('label');
  svg.addEventListener('pointermove', function (e) {
    if (e.pointerType !== 'mouse' || current || state !== 'play') { label.style.display = 'none'; return; }
    var t = e.target.closest ? e.target.closest('.pref') : null;
    if (t) { label.textContent = byCode[t.getAttribute('data-code')].name; label.style.left = e.clientX + 'px'; label.style.top = e.clientY + 'px'; label.style.display = 'block'; }
    else label.style.display = 'none';
  });

  // ---------- 大爆発 ----------
  var boomAt = 0, suckAt = 0, holeP = null, holeC = null;
  // iPad/iPhoneのSafariは「タップした瞬間」でないと音つき動画を再生させてくれない。
  // 最後の一撃（＝タップ）の瞬間に動画を読み込んで一度だけ再生→停止しておき、数秒後の本再生を許可してもらう
  var primedSrc = null;
  function primeVideo(p) {
    var first = C.videoCandidates(p.code)[0];
    try {
      video.muted = false; video.src = first; primedSrc = first;
      var pr = video.play(); video.pause();
      if (pr && pr.catch) pr.catch(function () {});
    } catch (e) { primedSrc = null; }
  }
  function destroy(p) {
    primeVideo(p);
    state = 'boom'; boomAt = performance.now(); holeP = p;
    label.style.display = 'none'; $('hud').classList.remove('on'); $('combo').classList.remove('on');
    stopUntil = boomAt + 220;
    var fb = focusBox(p); holeC = [(fb[0] + fb[2]) / 2, (fb[1] + fb[3]) / 2];
    var cx = holeC[0], cy = holeC[1], size = Math.max(fb[2] - fb[0], fb[3] - fb[1]) * cam.s;
    // 県の形のまま、燃えるかけらになって飛び散る
    var pts = samples(p, 1400), cell = pts.cell * cam.s;
    pts.forEach(function (q) {
      var dx = q[0] - cx, dy = q[1] - cy, d = Math.hypot(dx, dy) || 1, sp = (3 + Math.random() * 9) / cam.s;
      add('chunk', q[0], q[1], dx / d * sp + (Math.random() - 0.5) * 3 / cam.s, dy / d * sp - Math.random() * 6 / cam.s, Math.max(3, cell * (0.9 + Math.random() * 0.6)), 1200 + Math.random() * 1400,
        { c: CHUNK[(Math.random() * CHUNK.length) | 0], g: 0.18, delay: 200 + Math.random() * 90 });
      if (Math.random() < 0.12) add('fire', q[0], q[1], dx / d * sp * 0.4, dy / d * sp * 0.4 - 1 / cam.s, 50 + Math.random() * 80, 700 + Math.random() * 700, { delay: 200, drag: 0.94 });
    });
    burst(cx, cy, 160, 'fire', 14, 90 + size * 0.15, 1300, { drag: 0.93, delay: 200 });
    burst(cx, cy, 90, 'spark', 26, 5, 900, { c: '#ffe7a0', drag: 0.95, g: 0.12, delay: 200 });
    for (var i = 0; i < 50; i++) add('smoke', cx + (Math.random() - 0.5) * 60 / cam.s, cy + (Math.random() - 0.5) * 60 / cam.s, (Math.random() - 0.5) * 4 / cam.s, -(1 + Math.random() * 3) / cam.s, 120 + Math.random() * 160, 2500 + Math.random() * 1500, { grow: 2, drag: 0.97, delay: 450 + Math.random() * 400, c: Math.random() < .3 });
    [[0, 900, 260, 18, '#ffffff'], [120, 1200, 520, 14, '#ffb000'], [260, 1500, 900, 10, '#ff4000']].forEach(function (r) {
      rings.push({ x: cx, y: cy, t: -200 - r[0], max: r[1], r: r[2] + size * 0.6, w: r[3], c: r[4] });
    });
    setTimeout(function () {
      S.explode(); flash(1, 700); shakeAmp = 60;
      clearCracks(p); p.path.classList.add('hole'); p.path.style.fill = '';
      $('brkText').textContent = p.name + ' 消滅';
      var b = $('breaking'); b.classList.remove('on'); void b.offsetWidth; b.classList.add('on');
    }, 200);
    setTimeout(startSuck, 2700);
  }

  // ---------- 穴に吸い込まれる ----------
  var SUCK_MS = 1500, suckS0 = 1;
  function startSuck() {
    state = 'suck'; suckAt = performance.now(); suckS0 = cam.s; S.whoosh(SUCK_MS / 1000); S.bgm(false); S.setSiren(0);
  }
  function suckFrame(now) {
    var u = Math.min(1, (now - suckAt) / SUCK_MS), e = u * u * u;
    var s = suckS0 * (1 + 60 * e);
    cam = { s: s, x: VW / 2 - s * holeC[0], y: VH / 2 - s * holeC[1] }; camT = cam;
    // スピード線
    var W = innerWidth, H = innerHeight, cxs = W / 2, cys = (H + 56) / 2;
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < 40 + 160 * u; i++) {
      var a = Math.random() * Math.PI * 2, r1 = Math.max(W, H) * (0.5 + Math.random() * 0.4), r2 = r1 * (0.55 - 0.4 * u);
      ctx.globalAlpha = 0.15 + 0.6 * u; ctx.strokeStyle = Math.random() < 0.3 ? '#ffb040' : '#ffffff'; ctx.lineWidth = 1 + Math.random() * 3 * u;
      ctx.beginPath(); ctx.moveTo(cxs + Math.cos(a) * r1, cys + Math.sin(a) * r1); ctx.lineTo(cxs + Math.cos(a) * r2, cys + Math.sin(a) * r2); ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    $('black').style.opacity = Math.max(0, (u - 0.55) / 0.45);
    shakeAmp = Math.max(shakeAmp, 6 + 20 * u);
    if (u >= 1) { state = 'video'; parts = []; rings = []; playVideo(holeP); }
  }

  // ---------- 動画 ----------
  var playing = null, guard = null;
  function resetCam() { cam = { s: 1, x: 0, y: 0 }; camT = { s: 1, x: 0, y: 0 }; applyCam(); }
  function playVideo(p) {
    playing = p; resetCam();
    var done = false, list = C.videoCandidates(p.code), idx = -1;
    function fail() { if (done) return; done = true; clearTimeout(guard); noVideo(p); }
    function tryNext() {
      idx++; if (idx >= list.length) { fail(); return; }
      if (idx === 0 && primedSrc === list[0] && !video.error) { try { video.currentTime = 0; } catch (e) {} }
      else video.src = list[idx];
      primedSrc = null;
      var pr = video.play();
      if (pr && pr.catch) pr.catch(function (err) { if (err && err.name === 'NotAllowedError') { video.muted = true; video.play().catch(function () {}); } });
    }
    video.onerror = function () { if (!done) tryNext(); };
    video.onplaying = function () { clearTimeout(guard); $('black').style.opacity = 0; };
    video.onended = function () { finish(); };
    video.volume = C.VIDEO_VOLUME;
    var pl = $('player'); pl.classList.add('on'); pl.classList.remove('enter'); void pl.offsetWidth; pl.classList.add('enter');
    tryNext();
    guard = setTimeout(function () { if (video.readyState < 2) fail(); }, 8000);
  }
  function noVideo(p) {
    $('player').classList.remove('on'); video.removeAttribute('src'); video.load();
    $('black').style.opacity = 0; $('novName').textContent = p.name; $('nov').classList.add('on');
    setTimeout(function () { $('nov').classList.remove('on'); restore(p); }, C.NO_VIDEO_SECONDS * 1000);
  }
  function finish() {
    clearTimeout(guard); video.pause(); video.onerror = null;
    $('player').classList.remove('on', 'enter'); video.removeAttribute('src'); video.load(); video.muted = false;
    $('black').style.opacity = 0;
    if (playing) restore(playing);
  }
  $('skip').addEventListener('click', function () { if (state === 'video') finish(); });

  function restore(p) {
    p.dmg = 0; p.clicks = 0; tint(p); clearCracks(p);
    p.path.classList.remove('hole', 'target');
    p.path.classList.remove('back'); void p.path.getBoundingClientRect(); p.path.classList.add('back');
    current = null; svg.classList.remove('locked'); $('hud').classList.remove('on'); resetCam(); playing = null; holeP = null;
    combo = 0; state = 'play'; lastInput = performance.now();
    if (C.BGM) S.bgm(true);
  }

  // ---------- 毎フレーム ----------
  var prev = performance.now(), vig = $('vig'), warnT = $('warnT'), warnB = $('warnB'), bgHeat = $('bgHeat');
  function tick(now) {
    var real = Math.min(50, now - prev); prev = now;
    var dt = now < stopUntil ? 0 : real;
    if (state === 'play') {
      PREFS.forEach(function (p) {
        if (p.dmg > 0 && now - p.last > C.RECOVER_AFTER_SECONDS * 1000) {
          p.dmg = Math.max(0, p.dmg - real / 400); if (p.dmg === 0) { clearCracks(p); p.clicks = 0; }
          tint(p); if (current === p) hud(p);
        }
      });
      if (current && now - lastHit > C.RELEASE_SECONDS * 1000) setTarget(null);
      if (now - lastInput > C.IDLE_SECONDS * 1000) $('idle').classList.add('on');
      if (now - lastComboAt > 1200) $('combo').classList.remove('on');
    }
    // カメラ
    if (state !== 'suck' && dt > 0) {
      var f = 1 - Math.pow(1 - camSpeed, dt / 16.7);
      cam.s += (camT.s - cam.s) * f; cam.x += (camT.x - cam.x) * f; cam.y += (camT.y - cam.y) * f;
    }
    applyCam();
    // 揺れ
    shakeAmp *= Math.pow(0.88, real / 16.7);
    var sx = (Math.random() - 0.5) * 2 * shakeAmp * C.SHAKE, sy = (Math.random() - 0.5) * 2 * shakeAmp * C.SHAKE;
    world.style.transform = shakeAmp > 0.3 ? 'translate(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px) rotate(' + (sx * 0.02).toFixed(3) + 'deg)' : '';
    // 燃え具合・警報
    var p = current && state === 'play' ? current : null, frac = p ? Math.min(1, p.dmg / p.hp) : (state === 'boom' ? 1 : 0);
    if (p && frac > 0.25 && dt > 0) {
      var sm = samples(p, 600), n = frac * 3;
      for (var i = 0; i < n; i++) {
        var q = sm[(Math.random() * sm.length) | 0];
        if (Math.random() < 0.5) add('smoke', q[0], q[1], (Math.random() - 0.5) * 0.6 / cam.s, -(0.8 + Math.random() * 1.2) / cam.s, 30 + frac * 70, 1500 + Math.random() * 1200, { grow: 1.6, drag: 0.99 });
        add('ember', q[0], q[1], (Math.random() - 0.5) * 2 / cam.s, -(1 + Math.random() * 3) / cam.s, 2 + Math.random() * 3, 900 + Math.random() * 900, { c: Math.random() < .5 ? '#ffb040' : '#ff5a00', drag: 0.99, g: -0.01 });
      }
      if (frac > 0.5 && Math.random() < frac * 0.25) add('fire', sm[(Math.random() * sm.length) | 0][0], sm[(Math.random() * sm.length) | 0][1], 0, -1 / cam.s, 20 + frac * 40, 500, { drag: 0.95 });
      p.heat.style.opacity = (0.15 + 0.5 * frac) * (0.7 + 0.3 * Math.sin(now / 70));
    }
    var w = Math.max(0, (frac - 0.45) / 0.45);
    vig.style.opacity = state === 'boom' ? 0.9 : w * (0.55 + 0.45 * Math.sin(now / 110));
    var warnOn = p && frac > 0.6;
    warnT.style.opacity = warnB.style.opacity = warnOn ? 1 : 0;
    if (warnOn && warnT.dataset.name !== p.name) { warnT.dataset.name = p.name; $('warnTxtT').textContent = $('warnTxtB').textContent = '⚠ 崩壊警報　' + p.name + '　崩壊寸前　直ちに避難してください　⚠'; }
    bgHeat.style.opacity = state === 'boom' ? 1 : frac * 0.9;
    S.setSiren(warnOn ? (frac - 0.6) / 0.4 : 0); S.setTension(frac); S.update();

    drawFx(dt, now);
    if (state === 'suck') suckFrame(now);
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  // ---------- iPad / タッチ端末向け ----------
  // 音の許可：タップのたびに音声エンジンを起こす（Safariは指を離した瞬間でないと許可しないことがある）
  ['touchend', 'click', 'pointerup'].forEach(function (ev) { document.addEventListener(ev, function () { S.init(); }, { passive: true }); });
  // ピンチ・ダブルタップでの拡大、スクロール、長押しメニューを止める
  ['gesturestart', 'gesturechange', 'gestureend', 'dblclick'].forEach(function (ev) { document.addEventListener(ev, function (e) { e.preventDefault(); }, { passive: false }); });
  document.addEventListener('touchmove', function (e) { e.preventDefault(); }, { passive: false });
  // 全画面ボタン
  function goFull() {
    var d = document.documentElement, f = d.requestFullscreen || d.webkitRequestFullscreen;
    if (f) { try { var r = f.call(d); if (r && r.catch) r.catch(function () {}); } catch (e) {} }
  }
  var fsBtn = $('fsBtn');
  fsBtn.addEventListener('click', function (e) { e.stopPropagation(); goFull(); });
  fsBtn.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
  document.addEventListener('fullscreenchange', function () { fsBtn.style.display = document.fullscreenElement ? 'none' : ''; });
  document.addEventListener('webkitfullscreenchange', function () { fsBtn.style.display = document.webkitFullscreenElement ? 'none' : ''; });
  // 左上のタイトルを3秒長押し → 準備画面（動画を端末に保存）
  var lp = null, title = document.querySelector('#bar .title');
  title.addEventListener('pointerdown', function (e) { e.stopPropagation(); lp = setTimeout(function () { location.href = 'setup.html'; }, 3000); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) { title.addEventListener(ev, function () { clearTimeout(lp); }); });
  // オフライン対応（http/https で開いたときだけ）
  if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(function () {});

  // ---------- キーボード ----------
  addEventListener('keydown', function (e) {
    if (e.key === 'f' || e.key === 'F') { if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(function () {}); else document.exitFullscreen(); }
    if (e.key === 'Escape' && state === 'video') finish();
    if (e.key === 'r' || e.key === 'R') location.reload();
  });
  addEventListener('contextmenu', function (e) { e.preventDefault(); });

  window.__kowasou = { byCode: byCode, get state() { return state; }, get current() { return current; } };
})();
