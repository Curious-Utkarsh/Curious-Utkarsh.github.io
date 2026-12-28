/* Staged docking, as the page describes it: Nav2 to a pre-dock pose, a proportional controller on the
   QR marker, LiDAR to stop. The robot is a unicycle; nothing is keyframed, so it docks from wherever you put it. */
(function () {
  var fig = document.querySelector('[data-docking]'); if (!fig) return;
  var svg = fig.querySelector('.field'), $ = function (s) { return svg.querySelector(s); };
  var world = $('.world'), bot = $('.bot'), plan = $('.plan'), trail = $('.trail'), cone = $('.cone'), sight = $('.sight'), rays = $('.rays'), grab = $('.grab');
  rays.innerHTML = new Array(14).join('<g><line class="ray"/><circle class="hit" r="3.2"/></g>');
  var tx = [].slice.call(document.querySelectorAll('.stage-tx'));
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches, phone = matchMedia('(max-width:640px)');
  /* world units: dock opens to the left, marker on its back wall */
  var PRE = [610, 170], MARK = [838, 170], WALL = [[752, 102, 838, 102], [838, 102, 838, 238], [838, 238, 752, 238]], NOSE = 33, STOP = NOSE + 16;
  var X0 = 60, STARTS = [[96, 262, -.5], [150, 70, .9], [330, 286, -2.2], [110, 160, 0]], turn = 0;
  var r = { x: 0, y: 0, a: 0 }, path = [], k = 0, stage = 0, pts = [], raf = 0, last = 0, seen = false, visible = false, off = 0, held = false;

  function wrap(a) { return Math.atan2(Math.sin(a), Math.cos(a)); }
  function layout() {   /* phones: the same world turned a quarter, so the robot drives down into the dock */
    var p = phone.matches; X0 = p ? 330 : 60;
    svg.setAttribute('viewBox', p ? '0 0 340 590' : '0 0 900 340');
    world.setAttribute('transform', p ? 'translate(340 -292) rotate(90)' : '');
  }
  function planPath() {
    var d = Math.hypot(PRE[0] - r.x, PRE[1] - r.y), c = Math.max(50, d * .45), n = 60; path = [];
    var ax = r.x + Math.cos(r.a) * c, ay = r.y + Math.sin(r.a) * c, bx = PRE[0] - c, by = PRE[1];
    for (var i = 0; i <= n; i++) { var t = i / n, u = 1 - t; path.push([u * u * u * r.x + 3 * u * u * t * ax + 3 * u * t * t * bx + t * t * t * PRE[0], u * u * u * r.y + 3 * u * u * t * ay + 3 * u * t * t * by + t * t * t * PRE[1]]); }
    plan.setAttribute('points', path.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' '));
  }
  function cast(a) {
    var c = Math.cos(a), s = Math.sin(a), best = 1e9;
    WALL.forEach(function (w) {
      var ex = w[2] - w[0], ey = w[3] - w[1], den = c * ey - s * ex; if (Math.abs(den) < 1e-6) return;
      var t = ((w[0] - r.x) * ey - (w[1] - r.y) * ex) / den, u = ((w[0] - r.x) * s - (w[1] - r.y) * c) / den;
      if (t > 0 && u >= 0 && u <= 1 && t < best) best = t;
    });
    return best;
  }
  function setStage(s) { stage = s; tx.forEach(function (e) { e.classList.toggle('on', +e.getAttribute('data-s') === s); }); }
  function step(dt) {
    var v = 0, w = 0;
    if (stage === 1) {          /* follow the plan; localisation is a little off, so it ends near the pose, not on it */
      while (k < path.length - 1 && Math.hypot(path[k][0] - r.x, path[k][1] + off * k / path.length - r.y) < 34) k++;
      var g = path[k], e = wrap(Math.atan2(g[1] + off * k / path.length - r.y, g[0] - r.x) - r.a);
      v = 150 * Math.max(.25, 1 - Math.abs(e)); w = 3.4 * e;
      if (k === path.length - 1 && r.x > PRE[0] - 22) setStage(2);
    } else if (stage === 2) {   /* turn rate proportional to how far the marker sits from the middle of the image */
      var b = wrap(Math.atan2(MARK[1] - r.y, MARK[0] - r.x) - r.a);
      w = 2.2 * b; v = 52 * Math.max(0, 1 - Math.abs(b) * 5);
      if (r.x > 716) setStage(3);
    } else if (stage === 3) {   /* keep the marker centred, slow down on range, stop on range */
      var d = cast(r.a), b2 = wrap(Math.atan2(MARK[1] - r.y, MARK[0] - r.x) - r.a);
      w = 2.2 * b2; v = Math.min(52, 9 + (d - STOP) * 1.1);
      if (d <= STOP) { setStage(4); v = w = 0; }
    }
    r.a = wrap(r.a + w * dt); r.x += Math.cos(r.a) * v * dt; r.y += Math.sin(r.a) * v * dt;
    var q = pts[pts.length - 1]; if (!q || Math.hypot(q[0] - r.x, q[1] - r.y) > 4) pts.push([r.x, r.y]);
  }
  function draw() {
    bot.setAttribute('transform', 'translate(' + r.x.toFixed(2) + ' ' + r.y.toFixed(2) + ') rotate(' + (r.a * 57.29578).toFixed(2) + ')');
    trail.setAttribute('points', pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' '));
    var fx = r.x + Math.cos(r.a) * NOSE, fy = r.y + Math.sin(r.a) * NOSE, L = Math.max(0, MARK[0] - fx);
    cone.classList.toggle('off', stage < 2 || stage > 3); sight.classList.toggle('off', stage !== 2 && stage !== 3); rays.classList.toggle('off', stage < 3);
    if (stage === 2 || stage === 3) {
      cone.setAttribute('points', [fx, fy, fx + Math.cos(r.a - .3) * L, fy + Math.sin(r.a - .3) * L, fx + Math.cos(r.a + .3) * L, fy + Math.sin(r.a + .3) * L].map(function (n) { return n.toFixed(1); }).join(' '));
      sight.setAttribute('x1', fx); sight.setAttribute('y1', fy); sight.setAttribute('x2', MARK[0] - 6); sight.setAttribute('y2', MARK[1]);
    }
    if (stage >= 3) {
      [].forEach.call(rays.children, function (g, i) {
        var a = r.a + (i - 6) * .13, d = cast(a), hit = d < 1e8, ln = g.firstElementChild, dot = g.lastElementChild; g.style.display = hit ? '' : 'none'; if (!hit) return;
        d -= 6; ln.setAttribute('x1', r.x + Math.cos(a) * 13); ln.setAttribute('y1', r.y + Math.sin(a) * 13);
        ln.setAttribute('x2', r.x + Math.cos(a) * d); ln.setAttribute('y2', r.y + Math.sin(a) * d); dot.setAttribute('cx', r.x + Math.cos(a) * d); dot.setAttribute('cy', r.y + Math.sin(a) * d);
      });
    }
  }
  function tick(now) {
    raf = 0; var dt = Math.min(.05, (now - last) / 1000 || .016); last = now;
    step(dt / 2); step(dt / 2); draw();
    if (visible && !held && stage > 0 && stage < 4) raf = requestAnimationFrame(tick);
  }
  function wake() { if (!raf && visible && !held && stage > 0 && stage < 4) { last = performance.now(); raf = requestAnimationFrame(tick); } }
  function go() { k = 0; pts = []; off = (Math.random() < .5 ? -1 : 1) * (10 + Math.random() * 10); planPath(); setStage(1); if (reduce) { for (var i = 0; i < 4000 && stage < 4; i++) step(.016); draw(); } else { draw(); wake(); } }
  function place(s) { r.x = Math.max(X0, s[0]); r.y = s[1]; r.a = s[2]; }

  layout(); phone.addEventListener('change', function () { layout(); place(STARTS[0]); go(); });
  place(STARTS[0]); planPath(); if (reduce) go(); else draw();
  new IntersectionObserver(function (es) { visible = es[es.length - 1].isIntersecting; if (visible && !seen && !reduce) { seen = true; go(); } else wake(); }, { threshold: .6 }).observe(svg);
  fig.querySelector('.again').addEventListener('click', function () { turn = (turn + 1) % STARTS.length; place(STARTS[turn]); go(); });

  function at(e) { var p = new DOMPoint(e.clientX, e.clientY).matrixTransform(world.getScreenCTM().inverse()); return [p.x, p.y]; }
  /* touch-action does not hold on an SVG child in Chrome, so the touch itself is cancelled; the rest of the figure still scrolls */
  grab.addEventListener('touchstart', function (e) { e.preventDefault(); }, { passive: false });
  grab.addEventListener('pointerdown', function (e) { e.preventDefault(); held = true; seen = true; grab.setPointerCapture(e.pointerId); fig.classList.add('held'); setStage(0); pts = []; draw(); });
  grab.addEventListener('pointermove', function (e) {
    if (!held) return; var p = at(e);
    r.x = Math.max(X0, Math.min(PRE[0] - 90, p[0])); r.y = Math.max(44, Math.min(296, p[1])); r.a = Math.atan2(PRE[1] - r.y, PRE[0] - r.x) * .6; planPath(); draw();
  });
  function drop() { if (!held) return; held = false; fig.classList.remove('held'); go(); }
  grab.addEventListener('pointerup', drop); grab.addEventListener('pointercancel', drop);
})();
