/* The course robot on a floor it has not seen: it solves a maze, maps the rooms with a simulated LiDAR, plans, and docks.
   Everything on screen is computed here: rays, occupancy grid, frontier search, A*, pursuit. No recorded data. */
(function () {
  var box = document.querySelector('[data-floor]'); if (!box) return;
  var cv = box.querySelector('canvas'), g = cv.getContext('2d'); if (!g) { box.remove(); return; }
  var W = 64, H = 21, N = W * H;
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  /* the stage names in the sentence become its controls; without JavaScript they stay plain words */
  var stages = [].slice.call(document.querySelectorAll('[data-stage]')).map(function (s) { var b = document.createElement('button'); b.type = 'button'; b.dataset.stage = s.dataset.stage; b.textContent = s.textContent; s.replaceWith(b); return b; });

  /* ---------- the floor: a 5 x 5 maze on the left, two rooms on the right ---------- */
  var wall = new Uint8Array(N);
  function rect(x, y, w, h, v) { for (var j = y; j < y + h; j++) for (var i = x; i < x + w; i++) wall[j * W + i] = v; }
  rect(0, 0, W, 1, 1); rect(0, H - 1, W, 1, 1); rect(0, 0, 1, H, 1); rect(W - 1, 0, 1, H, 1);
  rect(0, 0, 21, 21, 1);
  var seed = 11; function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
  var open = {}, D = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  (function carve(x, y) {
    open[x + ',' + y] = 1; rect(1 + x * 4, 1 + y * 4, 3, 3, 0);
    var o = [0, 1, 2, 3].sort(function () { return rnd() - .5; });
    o.forEach(function (d) {
      var a = x + D[d][0], b = y + D[d][1]; if (a < 0 || b < 0 || a > 4 || b > 4 || open[a + ',' + b]) return;
      if (d === 0) rect(1 + x * 4, y * 4, 3, 1, 0); if (d === 2) rect(1 + x * 4, 4 + y * 4, 3, 1, 0);
      if (d === 1) rect(4 + x * 4, 1 + y * 4, 1, 3, 0); if (d === 3) rect(x * 4, 1 + y * 4, 1, 3, 0);
      carve(a, b);
    });
  })(0, 4);
  rect(20, 1, 1, 3, 0);                                       /* the way out, top right */
  rect(41, 0, 1, 8, 1); rect(41, 13, 1, 8, 1);                /* wall between the rooms, with a doorway */
  rect(26, 6, 5, 2, 1); rect(33, 13, 3, 4, 1); rect(25, 14, 3, 3, 1); rect(36, 4, 2, 2, 1);
  rect(47, 5, 6, 2, 1); rect(47, 14, 2, 4, 1); rect(54, 14, 4, 2, 1);
  var DOCK = { x: 60.6, y: 10.5 }, PRE = { x: 55.5, y: 10.5 };

  var fat = new Uint8Array(N);                                /* cells the robot's centre must keep out of */
  function near(src, x, y, r) { for (var j = -r; j <= r; j++) for (var i = -r; i <= r; i++) { var a = x + i, b = y + j; if (a < 0 || b < 0 || a >= W || b >= H || src[b * W + a] === 1) return true; } return false; }
  var shy = new Float32Array(N);                              /* and cells it would rather not hug */
  for (var q = 0; q < N; q++) { fat[q] = near(wall, q % W, q / W | 0, 1) ? 1 : 0; shy[q] = near(wall, q % W, q / W | 0, 2) ? 1.2 : 0; }

  /* ---------- state ---------- */
  var bot, map, scan, path, trace, goal, mode, hold, auto = true, paused = false, keys = {}, aim = null, tours;
  function reset() {
    map = new Uint8Array(N);                                  /* 0 unknown, 1 occupied, 2 free */
    bot = { x: 2.5, y: 18.5, a: -Math.PI / 2, v: 0 }; path = []; trace = []; scan = []; goal = null; hold = 0; tours = 0; set('maze');
  }
  function set(m) {
    mode = m; path = []; goal = null; if (m !== 'slam') trace = []; aim = null; hold = 0;
    if (m === 'maze') path = follow();
    stages.forEach(function (s) { s.setAttribute('aria-pressed', s.dataset.stage === m ? 'true' : 'false'); });
  }
  /* right-hand rule, cell by cell, from wherever the robot is in the maze */
  function follow() {
    var x = Math.floor((bot.x - 1) / 4), y = Math.floor((bot.y - 1) / 4), out = [], n = 0;
    if (x > 4 || x < 0) { bot.x = 2.5; bot.y = 18.5; bot.a = -Math.PI / 2; x = 0; y = 4; trace = []; map = new Uint8Array(N); }
    var d = (Math.round(bot.a / (Math.PI / 2)) + 5) % 4;
    while (n++ < 80 && x < 5) {
      out.push({ x: x * 4 + 2.5, y: y * 4 + 2.5 });
      for (var t = 1; t > -3; t--) { var e = (d + t + 4) % 4, cx = x * 4 + 2 + D[e][0] * 2, cy = y * 4 + 2 + D[e][1] * 2; if (!wall[cy * W + cx]) { d = e; x += D[e][0]; y += D[e][1]; break; } }
    }
    out.push({ x: 23.5, y: 2.5 }); return out;
  }
  function look() {
    scan = [];
    for (var k = 0; k < 120; k++) {
      var a = k / 120 * 6.28319, c = Math.cos(a), s = Math.sin(a);
      for (var r = .3; r < 11; r += .25) {
        var i = Math.floor(bot.x + c * r), j = Math.floor(bot.y + s * r), p = j * W + i;
        if (i < 0 || j < 0 || i >= W || j >= H) break;
        if (wall[p]) { map[p] = 1; scan.push(bot.x + c * r, bot.y + s * r); break; }
        map[p] = 2;
      }
    }
  }
  function push(q, v) { var i = q.push(v) - 1; while (i) { var p = (i - 1) >> 1; if (q[p][0] <= v[0]) break; q[i] = q[p]; i = p; } q[i] = v; }
  function pop(q) { var top = q[0], v = q.pop(), n = q.length, i = 0; if (!n) return top; for (;;) { var c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && q[c + 1][0] < q[c][0]) c++; if (q[c][0] >= v[0]) break; q[i] = q[c]; i = c; } q[i] = v; return top; }
  /* A* on the floor plan. While mapping (known) it may only use cells the robot has seen, and with no target
     it stops at the nearest frontier; navigation and docking plan on the finished floor. */
  function plan(tx, ty, known) {
    var s = Math.floor(bot.y) * W + Math.floor(bot.x), T = tx == null ? -1 : Math.floor(ty) * W + Math.floor(tx);
    var cost = new Float32Array(N).fill(1e9), from = new Int32Array(N).fill(-1), openq = [[0, s]], end = -1, done = new Uint8Array(N); cost[s] = 0;
    while (openq.length) {
      var c = pop(openq)[1]; if (done[c]) continue; done[c] = 1; var x = c % W, y = c / W | 0;
      if (c === T) { end = c; break; }
      if (T < 0 && c !== s) { var f = 0; for (var d = 0; d < 4; d++) if (map[(y + D[d][1] * 2) * W + x + D[d][0] * 2] === 0) f++; if (f && cost[c] > 2) { end = c; break; } }
      for (var j = -1; j < 2; j++) for (var i = -1; i < 2; i++) {
        if (!i && !j) continue; var e = (y + j) * W + x + i;
        if (fat[e] || (known && map[e] !== 2) || (i && j && (fat[y * W + x + i] || fat[(y + j) * W + x]))) continue;
        var w = cost[c] + (i && j ? 1.414 : 1) + shy[e];
        if (w < cost[e] - 1e-4) { cost[e] = w; from[e] = c; push(openq, [w + (T < 0 ? 0 : Math.hypot(x + i - T % W, y + j - (T / W | 0))), e]); }
      }
    }
    if (end < 0) return null;
    var out = []; for (var n = end; n >= 0; n = from[n]) out.unshift({ x: n % W + .5, y: (n / W | 0) + .5 });
    for (var it = 0; it < 3; it++) for (var m = 1; m < out.length - 1; m++) { out[m].x = (out[m - 1].x + 2 * out[m].x + out[m + 1].x) / 4; out[m].y = (out[m - 1].y + 2 * out[m].y + out[m + 1].y) / 4; }
    return out;
  }
  function wrap(a) { while (a > Math.PI) a -= 6.28319; while (a < -Math.PI) a += 6.28319; return a; }
  /* pure pursuit for a differential drive: turn towards a point a little ahead, slow down in turns */
  function drive(tx, ty, dt, top) {
    var e = wrap(Math.atan2(ty - bot.y, tx - bot.x) - bot.a), v = Math.abs(e) > .9 ? 0 : top * (1 - Math.abs(e) / 1.2);
    bot.v += Math.max(-14 * dt, Math.min(9 * dt, v - bot.v)); bot.a = wrap(bot.a + Math.max(-4.2, Math.min(4.2, e * 5)) * dt);
    var nx = bot.x + Math.cos(bot.a) * bot.v * dt, ny = bot.y + Math.sin(bot.a) * bot.v * dt;
    if (!wall[Math.floor(ny) * W + Math.floor(nx)]) { bot.x = nx; bot.y = ny; }
  }
  function along(dt, top) {
    while (path.length > 1 && Math.hypot(path[0].x - bot.x, path[0].y - bot.y) < 1.15) path.shift();
    var p = path[0]; if (!p) return true;
    if (path.length === 1 && Math.hypot(p.x - bot.x, p.y - bot.y) < .35) { path = []; bot.v = 0; return true; }
    drive(p.x, p.y, dt, top); return false;
  }
  var TOUR = [[38.5, 17.5], [58.5, 3.5], [23.5, 11.5]];
  function step(dt) {
    if (mode === 'joy') {
      var tv = (keys.ArrowUp ? 7 : 0) - (keys.ArrowDown ? 5 : 0), tw = (keys.ArrowRight ? 2.8 : 0) - (keys.ArrowLeft ? 2.8 : 0);
      if (aim) { if (Math.hypot(aim.x - bot.x, aim.y - bot.y) > 1) drive(aim.x, aim.y, dt, 8); else bot.v = 0; if (near(wall, Math.floor(bot.x), Math.floor(bot.y), 0)) bot.v = 0; }
      else { bot.a = wrap(bot.a + tw * dt); bot.v += (tv - bot.v) * Math.min(1, 8 * dt); }
      if (!aim) { var nx = bot.x + Math.cos(bot.a) * bot.v * dt, ny = bot.y + Math.sin(bot.a) * bot.v * dt; if (!fat[Math.floor(ny) * W + Math.floor(nx)]) { bot.x = nx; bot.y = ny; } else bot.v = 0; }
    } else if (mode === 'maze') { if (along(dt, 7.5) && auto) set('slam'); }
    else if (mode === 'slam') { if (!path.length || along(dt, 11)) { path = plan(null, null, true) || []; if (path.length < 2) { path = []; if (auto) { tours = 0; set('nav'); } } } }
    else if (mode === 'nav') {
      if (!goal && !hold) { var t = TOUR[tours % 3]; aimAt(t[0], t[1]); }
      if (goal && along(dt, 10)) { goal = null; hold = .7; tours++; }
      if (hold) { hold -= dt; if (hold <= 0) { hold = 0; if (auto && tours >= 2) set('dock'); } }
    } else if (mode === 'dock') {
      if (!hold) {
        if (!path.length && Math.hypot(PRE.x - bot.x, PRE.y - bot.y) > .5 && bot.x < PRE.x - .3) path = plan(PRE.x, PRE.y, false) || [];
        if (!path.length && bot.x > PRE.x + .5 && Math.abs(bot.y - PRE.y) > .3) path = plan(PRE.x, PRE.y, false) || [];
        if (path.length) along(dt, 9); else if (DOCK.x - bot.x > .12) drive(DOCK.x + 2, DOCK.y, dt, Math.min(3, .5 + (DOCK.x - bot.x) * 1.1)); else { bot.v = 0; hold = 4; }
      } else if (auto) { hold -= dt; if (hold <= 0) reset(); }
    }
    var l = trace[trace.length - 1]; if (!l || Math.hypot(l.x - bot.x, l.y - bot.y) > .5) { trace.push({ x: bot.x, y: bot.y }); if (trace.length > 900) trace.shift(); }
  }
  function aimAt(x, y) { var p = plan(x, y, false); if (p) { path = p; goal = { x: Math.floor(x) + .5, y: Math.floor(y) + .5 }; } }

  /* ---------- drawing ---------- */
  var C = {}, cell = 20, cam = 0, dpr = 1, vw = 0, tile = document.createElement('canvas'); tile.width = W; tile.height = H; var tg = tile.getContext('2d');
  function colours() { var s = getComputedStyle(box); ['--unk', '--free', '--occ', '--infl', '--robot', '--red', '--yellow', '--ink', '--panel', '--trace', '--dot'].forEach(function (k) { C[k.slice(2)] = s.getPropertyValue(k).trim(); }); }
  function size() { var w = box.clientWidth; dpr = Math.min(2, devicePixelRatio || 1); cell = Math.max(15, w / W); vw = w; cv.width = Math.round(w * dpr); cv.height = Math.round(cell * H * dpr); cv.style.height = cell * H + 'px'; }
  function rr(x, y, w, h, r, f) { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = f; g.fill(); }
  function line(pts, col, w, dash) { if (pts.length < 2) return; g.beginPath(); pts.forEach(function (p, i) { i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y); }); g.strokeStyle = col; g.lineWidth = w; g.setLineDash(dash || []); g.lineCap = g.lineJoin = 'round'; g.stroke(); g.setLineDash([]); }
  function draw() {
    var max = W - vw / cell, want = Math.max(0, Math.min(max, bot.x - vw / cell / 2)); cam += (want - cam) * (reduce ? 1 : .08);
    tg.fillStyle = C.unk; tg.fillRect(0, 0, W, H);
    for (var i = 0; i < N; i++) if (map[i]) { var x = i % W, y = i / W | 0; tg.fillStyle = map[i] === 1 ? C.occ : near(map, x, y, 1) ? C.infl : C.free; tg.fillRect(x, y, 1, 1); }
    var k = cell * dpr; g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = false; g.drawImage(tile, -cam * k, 0, W * k, H * k);
    g.setTransform(k, 0, 0, k, -cam * k, 0);
    g.fillStyle = C.dot; for (var gy = 1; gy < H; gy += 2) for (var gx = 1; gx < W; gx += 2) if (!map[gy * W + gx]) g.fillRect(gx + .44, gy + .44, .12, .12);   /* unknown space keeps a survey grid */
    if (map[10 * W + 60]) {                                    /* the dock: the blue printed cradle */
      g.beginPath(); g.moveTo(59.4, 8.9); g.lineTo(61.4, 8.9); g.arcTo(62.5, 8.9, 62.5, 10, 1.1); g.lineTo(62.5, 11); g.arcTo(62.5, 12.1, 61.4, 12.1, 1.1); g.lineTo(59.4, 12.1);
      g.strokeStyle = C.robot; g.lineWidth = .42; g.lineCap = 'round'; g.stroke();
    }
    line(trace, C.trace, .12);
    if (path.length && mode !== 'maze') line([bot].concat(path), C.robot, .2, mode === 'slam' ? [.1, .5] : null);
    if (goal) rr(goal.x - .55, goal.y - .55, 1.1, 1.1, .22, C.yellow);
    if (mode === 'dock' && !path.length && !hold && Math.abs(bot.a) < .5) { g.beginPath(); g.moveTo(bot.x + 1, bot.y); g.lineTo(62.3, 9.6); g.lineTo(62.3, 11.4); g.closePath(); g.fillStyle = C.yellow; g.globalAlpha = .45; g.fill(); g.globalAlpha = 1; }
    g.fillStyle = C.red; for (var s = 0; s < scan.length; s += 2) g.fillRect(scan[s] - .11, scan[s + 1] - .11, .22, .22);
    g.save(); g.translate(bot.x, bot.y); g.rotate(bot.a + Math.PI / 2); g.scale(.052, .052); g.translate(-19, -22);
    rr(0, 11, 7, 16, 2.5, '#12151b'); rr(31, 11, 7, 16, 2.5, '#12151b'); g.strokeStyle = 'rgba(148,157,171,.8)'; g.lineWidth = 1.4; [0, 31].forEach(function (x) { g.beginPath(); g.roundRect(x, 11, 7, 16, 2.5); g.stroke(); }); rr(3, 0, 32, 44, 10, 'rgba(13,17,23,.3)'); rr(4, 1, 30, 42, 9, '#fff'); rr(7.5, 4.5, 23, 35, 6.5, '#d42f20');
    g.beginPath(); g.arc(19, 27, 6, 0, 7); g.fillStyle = '#12151b'; g.fill(); g.beginPath(); g.arc(19, 27, 2.6, 0, 7); g.fillStyle = '#59616d'; g.fill(); g.restore();
  }
  var last = 0, acc = 0, raf = 0, seen = false;
  function frame(t) {
    raf = 0; if (!seen || paused || document.hidden) return;
    var dt = Math.min(.05, (t - last) / 1000 || .016); last = t; step(dt); acc += dt; if (acc > .066) { acc = 0; look(); }
    draw(); raf = requestAnimationFrame(frame);
  }
  function go() { if (!raf && !reduce) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  /* reduced motion: work the whole stage out at once and show the result as a still */
  function still(m) { for (var i = 0; i < 9000 && (mode === m) && !(m === 'dock' && hold) && !(m === 'nav' && goal && i > 200); i++) { step(.03); if (i % 3 === 0) look(); } look(); draw(); }

  colours(); size(); reset(); look();
  if (!reduce) for (var w0 = 0; w0 < 90; w0++) { step(.03); if (w0 % 3 === 0) look(); }     /* a little of the maze is already known on arrival */
  if (reduce) { still('maze'); still('slam'); draw(); }
  draw();
  new ResizeObserver(function () { size(); draw(); }).observe(box);
  function theme() { colours(); draw(); }
  new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', theme);
  new IntersectionObserver(function (e) { seen = e[0].isIntersecting; if (seen) go(); }, { threshold: .15 }).observe(box);
  document.addEventListener('visibilitychange', go);

  stages.forEach(function (s) { s.addEventListener('click', function () { auto = s.dataset.stage !== 'joy'; if (paused) pause(false); set(s.dataset.stage); if (mode === 'joy') cv.focus({ preventScroll: true }); if (reduce) still(mode); go(); }); });
  function at(e) { var r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / cell + cam, y: (e.clientY - r.top) / cell }; }
  cv.addEventListener('pointerdown', function (e) { if (mode !== 'joy') return; if (paused) pause(false); aim = at(e); cv.setPointerCapture(e.pointerId); });
  /* click, not pointerdown, so a thumb scrolling past does not set a goal */
  cv.addEventListener('click', function (e) { if (mode === 'joy') return; if (paused) pause(false); var p = at(e); if (fat[Math.floor(p.y) * W + Math.floor(p.x)]) return; set('nav'); auto = false; aimAt(p.x, p.y); if (reduce) { still('nav'); } go(); });
  cv.addEventListener('pointermove', function (e) { if (aim) aim = at(e); });
  ['pointerup', 'pointercancel'].forEach(function (n) { cv.addEventListener(n, function () { aim = null; }); });
  cv.addEventListener('keydown', function (e) { if (!/^Arrow/.test(e.key)) return; if (mode !== 'joy') { auto = false; set('joy'); } keys[e.key] = 1; e.preventDefault(); if (reduce) { step(.12); look(); draw(); } go(); });
  cv.addEventListener('keyup', function (e) { delete keys[e.key]; }); cv.addEventListener('blur', function () { keys = {}; });
  var pb = box.querySelector('[data-hold]');
  function pause(v) { paused = v; pb.classList.toggle('paused', v); pb.setAttribute('aria-label', v ? 'Resume the simulation' : 'Pause the simulation'); go(); }
  if (reduce) pb.hidden = true; else pb.addEventListener('click', function () { pause(!paused); });
})();
