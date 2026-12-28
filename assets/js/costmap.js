/* Costmap on a real floor, as the page describes it: marking alone leaves the obstacle's old cells behind;
   ray tracing clears every cell a beam passes through, out to the ray tracing range (drag the ring). */
(function () {
  var fig = document.querySelector('[data-costmap]'); if (!fig) return;
  var cv = fig.querySelector('canvas'), g = cv.getContext('2d'), reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var root = document.documentElement, C, W, H, s, cols, rows, cell, map, bot, R, ob, t = 0, raf = 0, last = 0, visible = false, drag = null, auto = true, col = {}, shown = -1;
  function css() { var c = getComputedStyle(root), v = function (n) { return c.getPropertyValue(n).trim(); }; col = { line: v('--line'), wall: v('--line-2'), blue: v('--robot'), red: v('--red'), green: v('--green'), ink: v('--ink'), muted: v('--muted'), sunk: v('--sunk'), surf: v('--surface') }; }
  function size() {
    var r = cv.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2); W = r.width; H = r.height; cv.width = Math.round(W * d); cv.height = Math.round(H * d); s = d;
    cell = W < 500 ? 11.8 : 15; cols = Math.floor(W / cell); rows = Math.floor(H / cell); cell = W / cols; map = new Float32Array(cols * rows);
    bot = W < 500 ? [W * .5, H * .76] : [W * .2, H * .5]; R = 0; t = 0; auto = true; ob = null; pose();
  }
  /* the obstacle walks a slow line past the robot, then waits */
  function pose() { var k = Math.min(1, t / 3.6), e = k * k * (3 - 2 * k); ob = W < 500 ? [W * (.14 + .72 * e), H * (.2 + .12 * Math.sin(e * 3.1))] : [W * (.5 + .36 * e), H * (.24 + .5 * e)]; }
  var OB = 24, full = function () { return W < 500 ? H * .7 : W * .74; };
  function hitBox(dx, dy) {   /* ray against the square obstacle */
    var x0 = (ob[0] - OB - bot[0]) / dx, x1 = (ob[0] + OB - bot[0]) / dx, y0 = (ob[1] - OB - bot[1]) / dy, y1 = (ob[1] + OB - bot[1]) / dy, a = Math.max(Math.min(x0, x1), Math.min(y0, y1)), b = Math.min(Math.max(x0, x1), Math.max(y0, y1));
    return b > Math.max(a, 0) ? a : 1e9;
  }
  function wallAt(dx, dy) { var m = cell * .5; return Math.min(dx > 0 ? (W - m - bot[0]) / dx : (m - bot[0]) / dx, dy > 0 ? (H - m - bot[1]) / dy : (m - bot[1]) / dy); }
  function scan() {
    for (var i = 0; i < 420; i++) {
      var a = i / 420 * 6.28319 + .0007, dx = Math.cos(a), dy = Math.sin(a), h = hitBox(dx, dy), w = wallAt(dx, dy), d = Math.min(h, w);
      for (var q = 0, lim = Math.min(d - cell * .6, R); q < lim; q += cell * .5) map[((bot[1] + dy * q) / cell | 0) * cols + ((bot[0] + dx * q) / cell | 0)] = 0;
      if (h < w) { var x = (bot[0] + dx * (h + 1)) / cell | 0, y = (bot[1] + dy * (h + 1)) / cell | 0; if (x >= 0 && y >= 0 && x < cols && y < rows) map[y * cols + x] = 1; }
    }
  }
  function draw() {
    var pc = Math.round(R / full() * 100); if (pc !== shown) { shown = pc; cv.setAttribute('aria-valuenow', Math.min(100, pc)); }
    g.setTransform(s, 0, 0, s, 0, 0); g.clearRect(0, 0, W, H);
    g.strokeStyle = col.line; g.lineWidth = 1; g.beginPath();
    for (var x = 1; x < cols; x++) { g.moveTo(x * cell, 0); g.lineTo(x * cell, H); } for (var y = 1; y * cell < H; y++) { g.moveTo(0, y * cell); g.lineTo(W, y * cell); } g.stroke();
    if (R > 26) { g.globalAlpha = .1; g.fillStyle = col.blue; g.beginPath(); for (var i = 0; i <= 240; i++) { var a = i / 240 * 6.28319 + .0007, d = Math.min(R, hitBox(Math.cos(a), Math.sin(a)), wallAt(Math.cos(a), Math.sin(a))); g.lineTo(bot[0] + Math.cos(a) * d, bot[1] + Math.sin(a) * d); } g.fill(); g.globalAlpha = 1; }
    g.fillStyle = col.red;
    for (var n = 0; n < map.length; n++) if (map[n]) { var cx = n % cols, cy = n / cols | 0; g.fillRect(cx * cell + 1, cy * cell + 1, cell - 2, cell - 2); }
    g.fillStyle = col.green; g.beginPath(); g.roundRect(ob[0] - OB + 3, ob[1] - OB + 3, OB * 2 - 6, OB * 2 - 6, 6); g.fill();
    var rr = Math.max(R, 34); g.strokeStyle = col.blue; g.lineWidth = 2; g.setLineDash([6, 6]); g.beginPath(); g.arc(bot[0], bot[1], rr, 0, 7); g.stroke(); g.setLineDash([]);
    var k = knob(); g.fillStyle = col.surf; g.beginPath(); g.arc(k[0], k[1], 11, 0, 7); g.fill(); g.fillStyle = col.blue; g.beginPath(); g.arc(k[0], k[1], 8, 0, 7); g.fill();
    /* Mobi from above: a square extrusion frame with a LiDAR */
    g.lineWidth = 5; g.strokeStyle = col.muted; g.fillStyle = col.surf; g.beginPath(); g.roundRect(bot[0] - 19, bot[1] - 19, 38, 38, 4); g.fill(); g.stroke(); g.fillStyle = '#12151b'; g.beginPath(); g.arc(bot[0], bot[1], 9, 0, 7); g.fill(); g.fillStyle = '#59616d'; g.beginPath(); g.arc(bot[0], bot[1], 4, 0, 7); g.fill();
  }
  function knob() { var a = W < 500 ? -1.5708 : 0, rr = Math.max(R, 34); return [bot[0] + Math.cos(a) * rr, bot[1] + Math.sin(a) * rr]; }
  function tick(now) {
    raf = 0; var dt = Math.min(.05, (now - last) / 1000 || .016); last = now;
    if (auto) { t += dt; pose(); if (t > 4.6) { var u = Math.min(1, (t - 4.6) / 2.6); R = full() * u * u * (3 - 2 * u); } if (t > 7.3) auto = false; }
    scan(); draw(); if (visible && (auto || drag)) raf = requestAnimationFrame(tick);
  }
  function wake() { if (!raf && visible) { last = performance.now(); raf = requestAnimationFrame(tick); } }
  function finish() { for (t = 0; t < 3.7; t += .03) { pose(); scan(); } auto = false; R = full() * .62; scan(); draw(); }
  css(); size(); if (reduce) finish(); else { scan(); draw(); }
  new IntersectionObserver(function (e) { visible = e[e.length - 1].isIntersecting; if (!reduce) wake(); }, { threshold: .5 }).observe(cv);
  var w0 = W; new ResizeObserver(function () { if (Math.abs(cv.getBoundingClientRect().width - w0) > 1) { w0 = cv.getBoundingClientRect().width; size(); reduce ? finish() : (draw(), wake()); } }).observe(cv);
  new MutationObserver(function () { css(); draw(); }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () { css(); draw(); });
  function at(e) { var r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  function what(p) { var k = knob(); if (Math.hypot(p[0] - k[0], p[1] - k[1]) < 26) return 'ring'; if (Math.abs(p[0] - ob[0]) < OB + 12 && Math.abs(p[1] - ob[1]) < OB + 12) return 'ob'; }
  /* only the ring handle and the block take the touch; a swipe anywhere else still scrolls the page */
  cv.addEventListener('touchstart', function (e) { var q = e.touches[0]; if (what(at(q))) e.preventDefault(); }, { passive: false });
  cv.addEventListener('pointerdown', function (e) { drag = what(at(e)); if (!drag) return; auto = false; cv.setPointerCapture(e.pointerId); wake(); });
  cv.addEventListener('pointermove', function (e) {
    var p = at(e); if (!drag) { cv.style.cursor = what(p) ? 'grab' : ''; return; }
    if (drag === 'ring') R = Math.max(0, Math.min(full() * 1.15, Math.hypot(p[0] - bot[0], p[1] - bot[1]))); else ob = [Math.max(OB, Math.min(W - OB, p[0])), Math.max(OB, Math.min(H - OB, p[1]))];
    if (R < 36) R = 0; if (reduce) { scan(); draw(); }
  });
  function up() { drag = null; } cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  var b = fig.querySelector('.again'); b.addEventListener('click', function () { size(); if (reduce) finish(); else wake(); });
  cv.tabIndex = 0; cv.addEventListener('keydown', function (e) { var k = { ArrowRight: 30, ArrowUp: 30, ArrowLeft: -30, ArrowDown: -30 }[e.key]; if (!k) return; e.preventDefault(); auto = false; R = Math.max(0, Math.min(full(), R + k)); scan(); draw(); });
})();
