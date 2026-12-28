/* Live workshops: a small working model of what each session built, on one stage beside the list.
   Raw WebGL2, no library. Every model runs its own little controller and hands over to the pointer or the arrow keys. */
(function () {
  var labs = document.querySelector('.labs'); if (!labs) return;
  var rows = [].slice.call(labs.querySelectorAll('tbody tr')), stage = labs.querySelector('.wslab'), canvas = stage.querySelector('canvas'), rail = stage.querySelector('.wslab-rail'), pb = stage.querySelector('button');
  var root = document.documentElement, reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var gl = null, PI = Math.PI, cos = Math.cos, sin = Math.sin, hyp = Math.hypot, abs = Math.abs, min = Math.min, max = Math.max;
  function clamp(v, a, b) { return max(a, min(b, v)); }
  function turn(a, b) { var d = (b - a) % (2 * PI); return d > PI ? d - 2 * PI : d < -PI ? d + 2 * PI : d; }

  /* ---------- matrices, column major ---------- */
  function mul(a, b) { var o = new Float32Array(16); for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; }
  function M() { var m = arguments[0]; for (var i = 1; i < arguments.length; i++) m = mul(m, arguments[i]); return m; }
  function T(x, y, z) { return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]); }
  function S(x, y, z) { if (y === undefined) y = z = x; return new Float32Array([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]); }
  /* RY turns local +x towards (cos a, sin a) in the x-z plane */
  function RY(a) { var c = cos(a), s = sin(a); return new Float32Array([c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 0, 0, 0, 1]); }
  function RX(a) { var c = cos(a), s = sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); }
  function RZ(a) { var c = cos(a), s = sin(a); return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); }
  function persp(f, asp, n, r) { var t = 1 / Math.tan(f / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (r + n) / (n - r), -1, 0, 0, 2 * r * n / (n - r), 0]); }
  function ortho(w, n, r) { return new Float32Array([1 / w, 0, 0, 0, 0, 1 / w, 0, 0, 0, 0, -2 / (r - n), 0, 0, 0, -(r + n) / (r - n), 1]); }
  function norm(v) { var l = hyp(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function look(e, t) { var z = norm([e[0] - t[0], e[1] - t[1], e[2] - t[2]]), x = norm(cross([0, 1, 0], z)), y = cross(z, x); return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]); }

  /* ---------- shapes, made once when first asked for ---------- */
  function arc(cx, cz, r, a0, a1, n) { var p = []; for (var i = 0; i <= n; i++) { var a = a0 + (a1 - a0) * i / n; p.push([cx + r * cos(a), cz + r * sin(a), cos(a), sin(a)]); } return p; }
  function mesh(v) {
    var vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12); return { vao: vao, n: v.length / 6 };
  }
  function extrude(p, h, b) {
    var v = [], n = p.length, k = Math.SQRT1_2;
    function tri(a, b, c) { v.push.apply(v, a); v.push.apply(v, b); v.push.apply(v, c); }
    function pt(i, y, e, x, u, z) { var q = p[i % n]; return [q[0] - q[2] * e, y, q[1] - q[3] * e, x, u, z]; }
    function band(i, y0, e0, y1, e1, u, s) { var A = p[i], C = p[(i + 1) % n], a = pt(i, y0, e0, A[2] * s, u, A[3] * s), c = pt(i + 1, y0, e0, C[2] * s, u, C[3] * s), d = pt(i, y1, e1, A[2] * s, u, A[3] * s), f = pt(i + 1, y1, e1, C[2] * s, u, C[3] * s); tri(a, d, f); tri(a, f, c); }
    for (var i = 0; i < n; i++) {
      band(i, b, 0, h - b, 0, 0, 1); band(i, h - b, 0, h, b, k, k); band(i, 0, b, b, 0, -k, k);
      if (i > 0 && i < n - 1) { tri(pt(0, h, b, 0, 1, 0), pt(i + 1, h, b, 0, 1, 0), pt(i, h, b, 0, 1, 0)); tri(pt(0, 0, b, 0, -1, 0), pt(i, 0, b, 0, -1, 0), pt(i + 1, 0, b, 0, -1, 0)); }
    }
    return mesh(v);
  }
  var kit = {};
  function make(k, f) { return kit[k] || (kit[k] = f()); }
  function box(w, h, d, r) { return make('b' + [w, h, d, r], function () { r = min(r === undefined ? .3 : r, w / 2 - .01, d / 2 - .01); var x = w / 2 - r, z = d / 2 - r, q = PI / 2; return extrude(arc(x, z, r, 0, q, 5).concat(arc(-x, z, r, q, 2 * q, 5), arc(-x, -z, r, 2 * q, 3 * q, 5), arc(x, -z, r, 3 * q, 4 * q, 5)), h, min(.18, h / 4, r)); }); }
  function cyl(r, h, n) { return make('c' + [r, h, n], function () { n = n || 32; return extrude(arc(0, 0, r, 0, 2 * PI * (1 - 1 / n), n - 1), h, min(.18, h / 4, r / 3)); }); }
  function pill(l, r, h) { return make('p' + [l, r, h], function () { return extrude(arc(l, 0, r, -PI / 2, PI / 2, 14).concat(arc(0, 0, r, PI / 2, 1.5 * PI, 14)), h, min(.2, h / 4)); }); }
  function ball(r) { return make('s' + r, function () { var v = [], n = 24, m = 14; function p(i, j) { var a = 2 * PI * i / n, b = PI * j / m - PI / 2, q = [cos(a) * cos(b), sin(b), sin(a) * cos(b)]; v.push(q[0] * r, q[1] * r, q[2] * r, q[0], q[1], q[2]); } for (var i = 0; i < n; i++) for (var j = 0; j < m; j++) { p(i, j); p(i, j + 1); p(i + 1, j + 1); p(i, j); p(i + 1, j + 1); p(i + 1, j); } return mesh(v); }); }

  /* ---------- drawing list ---------- */
  var hex = function (h) { return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4), 16) / 255]; };
  var BLUE = hex('1a75ed'), RED = hex('d42f20'), YEL = hex('f3c41c'), GRN = hex('2b8a3e'), BLK = hex('171a20'), WHT = hex('f7f8fa'), STL = hex('a9b0ba'), GRY = hex('5b6470'), SEA = hex('4556ff'), PCB = hex('0b7285'), ORG = hex('ff8a1f');
  var list = [], base = S(1), th = { table: WHT, amb: .6, mat: hex('dfe3e8') };
  function add(m, x, c, gloss, flat) { list.push([m, mul(base, x), c, gloss === undefined ? .35 : gloss, flat || 0]); }
  function rod(a, b, r, c, g, f) {
    var d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], y = norm(d), x = norm(cross(abs(y[1]) > .9 ? [1, 0, 0] : [0, 1, 0], y)), z = cross(x, y);
    add(cyl(r, 1, r < .4 ? 8 : 24), new Float32Array([x[0], x[1], x[2], 0, d[0], d[1], d[2], 0, z[0], z[1], z[2], 0, a[0], a[1], a[2], 1]), c, g, f);
  }
  function link(a, b, r, c) { rod(a, b, r, c); add(ball(r), T(a[0], a[1], a[2]), c); add(ball(r), T(b[0], b[1], b[2]), c); }
  /* the course robot; local +x is forward */
  function rover(m, roll) {
    add(box(7.4, 2.5, 5, 1.2), M(m, T(0, .9, 0)), WHT); add(box(7.4, .9, 5, 1.2), M(m, T(0, 3.4, 0)), RED); add(box(6.2, .3, 4.2, .8), M(m, T(0, 3.3, 0)), BLK);
    [-1, 1].forEach(function (s) { var w = M(m, T(.4, 1.7, s * 2.65), RX(s * PI / 2), RY(-s * (roll || 0))); add(cyl(1.7, 1), w, BLK, .2); add(cyl(1, 1.12), w, BLUE); add(box(1.5, 1.2, .3, .1), w, WHT); });
    add(cyl(1.25, 1.1), M(m, T(1.7, 4.3, 0)), BLK, .8); add(cyl(1.25, .18), M(m, T(1.7, 5.4, 0)), BLUE);
  }
  function board(m, c) { add(box(7.6, .5, 5.4, .4), m, c); add(box(2.2, 1.3, 1.9, .15), M(m, T(-3.2, .5, -1.2)), STL, 1); add(box(3.4, .4, 1, .1), M(m, T(.9, .5, .7)), BLK, .7); add(box(5.6, .9, .7, .1), M(m, T(.6, .5, 2.1)), BLK); add(box(4.6, .9, .7, .1), M(m, T(1, .5, -2.1)), BLK); }
  function drive(b, v, w, dt, lim) { b.a += w * dt; b.x += cos(b.a) * v * dt; b.z += sin(b.a) * v * dt; b.r = (b.r || 0) + v * dt / 1.7; if (lim) { b.x = clamp(b.x, lim[0], lim[1]); b.z = clamp(b.z, lim[2], lim[3]); } }

  /* ---------- the eight sessions. inp: on, x/z on the floor, sx/sy as a stick ---------- */
  var inp = { on: false, x: 0, z: 0, sx: 0, sy: 0, tap: null };
  var A = [
    /* edge-avoiding robot: it looks down ahead of itself and never drives where a beam finds no table */
    (function () {
      var b, st, H = 8, X = 15, Z = 13.5, beams;
      function sense() { beams = [-.75, -.38, 0, .38, .75].map(function (o) { var a = b.a + o, x = b.x + cos(a) * 7.2, z = b.z + sin(a) * 7.2; return { x: x, z: z, ok: abs(x) < X - .3 && abs(z) < Z - .3 }; }); }
      return { h: H, reset: function () { b = { x: -5, z: 4, a: -.5 }; st = { t: 0, w: 0 }; sense(); },
        step: function (dt) {
          sense(); var bad = beams.some(function (q) { return !q.ok; }), mid = !beams[1].ok || !beams[2].ok || !beams[3].ok, L = (beams[0].ok ? 0 : 1) + (beams[1].ok ? 0 : 1), R = (beams[4].ok ? 0 : 1) + (beams[3].ok ? 0 : 1);
          if (inp.on) { var d = turn(b.a, Math.atan2(inp.z - b.z, inp.x - b.x)), far = hyp(inp.z - b.z, inp.x - b.x); drive(b, mid || far < 1.5 || abs(d) > 1 ? 0 : 9, far < 1.5 ? 0 : clamp(d * 4, -2.6, 2.6), dt); st.t = 0; return; }
          if (st.t > 0) { st.t -= dt; drive(b, st.t > .75 ? -5 : 0, st.t > .75 ? 0 : st.w, dt); if (st.t <= 0 && mid) st.t = .4; }
          else if (mid) { st.t = 1.25; st.w = (L > R ? 1 : L < R ? -1 : Math.random() < .5 ? 1 : -1) * 2.5; } else drive(b, 8, bad ? (L ? 1.5 : -1.5) : sin(performance.now() / 1900) * .25, dt);
        },
        draw: function () {
          add(box(2 * X, 1.4, 2 * Z, 2.4), T(0, H - 1.4, 0), th.mat); [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(function (s) { add(cyl(.9, H - 1.4), T(s[0] * (X - 3), 0, s[1] * (Z - 3)), STL, .8); });
          rover(M(T(b.x, H, b.z), RY(b.a)), b.r); var o = [b.x + cos(b.a) * 1.7, H + 4.9, b.z + sin(b.a) * 1.7];
          beams.forEach(function (q) { var y = q.ok ? H : 0, k = q.ok ? 1 : 1.32, x = b.x + (q.x - b.x) * k, z = b.z + (q.z - b.z) * k; rod(o, [x, y + .05, z], .09, q.ok ? BLUE : RED, 0, 1); add(cyl(.45, .12), T(x, y + .02, z), q.ok ? BLUE : RED, 0, 1); });
        } };
    })(),
    /* turtlesim */
    (function () {
      var t, tr, way, i, L = 15;
      function star() { way = []; for (var k = 0; k <= 5; k++) { var a = -PI / 2 + k * 4 * PI / 5; way.push([cos(a) * 11, sin(a) * 11 + 1]); } }
      return { h: 1.2, reset: function () { star(); i = 1; t = { x: way[0][0], z: way[0][1], a: 1.2 }; tr = [[t.x, t.z]]; },
        step: function (dt) {
          var g = inp.on ? [clamp(inp.x, -L + 2, L - 2), clamp(inp.z, -L + 2, L - 2)] : way[i], d = hyp(g[0] - t.x, g[1] - t.z), e = turn(t.a, Math.atan2(g[1] - t.z, g[0] - t.x));
          if (d < .7) { if (!inp.on) { i = i % 5 + 1; } return; }
          drive(t, abs(e) > .5 ? 0 : min(9, d * 6), clamp(e * 7, -5, 5), dt); var l = tr[tr.length - 1]; if (hyp(l[0] - t.x, l[1] - t.z) > .9) { tr.push([t.x, t.z]); if (tr.length > 150) tr.shift(); }
        },
        draw: function () {
          add(box(2 * L, 1, 2 * L, .6), T(0, 0, 0), SEA, .15); for (var k = 1; k < tr.length; k++) rod([tr[k - 1][0], 1.05, tr[k - 1][1]], [tr[k][0], 1.05, tr[k][1]], .17, WHT, 0, 1);
          var m = M(T(t.x, 1, t.z), RY(t.a)), w = sin(performance.now() / 90) * .3; rod([tr[tr.length - 1][0], 1.05, tr[tr.length - 1][1]], [t.x, 1.05, t.z], .17, WHT, 0, 1);
          add(ball(2.4), M(m, T(0, .7, 0), S(1.15, .75, 1)), GRN, .6); add(cyl(2.7, .5), M(m, T(0, .45, 0), S(1.1, 1, 1)), YEL); add(ball(1), M(m, T(3.5, 1.1, 0)), YEL); [-1, 1].forEach(function (s) { add(ball(.2), M(m, T(4.2, 1.5, s * .45)), BLK, 1); [1, -1].forEach(function (f) { add(pill(1.3, .55, .5), M(m, T(f * 1.6, .2, s * 1.8), RY(s * (f > 0 ? .8 : 2.2) + w * f)), YEL); }); });
        } };
    })(),
    /* an Arduino joystick over serial */
    (function () {
      var b, s, t, bytes, C = [[-10, .6, 1], [-10, .5, -5], [-3, .5, -9], [2, .5, -9]];
      return { h: 0, reset: function () { b = { x: 9, z: -3, a: .5 }; s = [0, 0]; t = 0; bytes = 0; },
        step: function (dt) {
          t += dt; var g = inp.on ? [inp.sx, inp.sy] : [sin(t * .9) * .8, .75 + .2 * sin(t * 2.1)];
          s[0] += (g[0] - s[0]) * min(1, dt * 9); s[1] += (g[1] - s[1]) * min(1, dt * 9); bytes += dt * (.35 + hyp(s[0], s[1]));
          drive(b, s[1] * 8, s[0] * 2.4, dt); var d = hyp(b.x - 6, b.z - 0), R = 7; if (d > R) { b.x = 6 + (b.x - 6) * R / d; b.z = b.z * R / d; }
        },
        draw: function () {
          add(cyl(11.6, .5, 64), T(6, 0, 0), th.mat); rover(M(T(b.x, .5, b.z), RY(b.a), S(.9)), b.r);
          board(M(T(-11, .3, -9), RY(.05)), PCB);
          var m = M(T(-9.500, 0, 9), RY(-.08)); add(box(10, .7, 10, .8), m, RED); [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(function (q) { add(cyl(.55, .3), M(m, T(q[0] * 4.1, .6, q[1] * 4.1)), STL, 1); });
          add(box(6.4, 2.6, 6.4, .7), M(m, T(0, .7, 0)), BLK, .5); add(cyl(3, .7), M(m, T(0, 3.2, 0)), GRY);
          var k = M(m, T(0, 3.6, 0), RX(-s[1] * .5), RZ(-s[0] * .5)); add(cyl(.8, 4), k, STL, 1); add(ball(2), M(k, T(0, 0, 0), S(1, .6, 1)), BLK, .5); add(cyl(2.3, 1.3), M(k, T(0, 4, 0)), BLK, .8); add(cyl(1.7, .3), M(k, T(0, 5.2, 0)), GRY);
          var W = [[-10, .5, 4], [-10.5, .5, -5.5]], V = [[-7.5, 1.4, -10.3], [6 - 9.7, .7, -6.6]]; [[-.7, YEL], [0, RED], [.7, BLK]].forEach(function (q) { rod([W[0][0] + q[0], .5, W[0][2]], [W[1][0] + q[0], .5, W[1][2]], .16, q[1]); }); rod(V[0], V[1], .3, GRY);
          for (var i = 0; i < 3; i++) { var f = (bytes * .8 + i / 3) % 1; add(box(.8, .8, .8, .1), T(V[0][0] + (V[1][0] - V[0][0]) * f, V[0][1] + (V[1][1] - V[0][1]) * f, V[0][2] + (V[1][2] - V[0][2]) * f), YEL, 0, 1); add(box(.6, .6, .6, .1), T(W[0][0] + (W[1][0] - W[0][0]) * f, .5, W[0][2] + (W[1][2] - W[0][2]) * f), WHT, 0, 1); }
        } };
    })(),
    /* the beginner's course: nodes, a topic, and the messages between them */
    (function () {
      var P = [[-12, -7], [-12, 8], [0, 0], [12, -10], [12.500, 1], [10, 11]], C = [BLUE, BLUE, YEL, GRN, RED, GRN], msg, t, hit, t2;
      function pub(i) { msg.push({ a: i, b: 2, k: 0 }); hit[i] = 1; }
      return { h: 0, reset: function () { msg = []; t = 0; t2 = .6; hit = [0, 0, 0, 0, 0, 0]; pub(0); },
        step: function (dt) {
          t -= dt; t2 -= dt; if (t < 0) { t = 1.15; pub(0); } if (t2 < 0) { t2 = 1.7; pub(1); }
          if (inp.tap) { var q = inp.tap, best = hyp(q[0] - P[0][0], q[1] - P[0][1]) < hyp(q[0] - P[1][0], q[1] - P[1][1]) ? 0 : 1; pub(best); inp.tap = null; }
          for (var i = 0; i < 6; i++) hit[i] *= Math.exp(-dt * 6);
          msg = msg.filter(function (m) { m.k += dt * 1.5; if (m.k < 1) return true; hit[m.b] = 1; if (m.b === 2) [3, 4, 5].forEach(function (b) { more.push({ a: 2, b: b, k: 0, c: C[m.a] }); }); return false; }).concat(more); more.length = 0;
        },
        draw: function () {
          [[0, 2], [1, 2], [2, 3], [2, 4], [2, 5]].forEach(function (e) { rod([P[e[0]][0], .35, P[e[0]][1]], [P[e[1]][0], .35, P[e[1]][1]], .28, STL); });
          P.forEach(function (p, i) { var y = hit[i] * -.9; if (i === 2) { add(box(9, 2.4, 6, .5), T(p[0], y + .9, p[1]), C[i]); add(box(6.6, .3, 3.8, .3), T(p[0], y + 3.2, p[1]), BLK); } else { add(cyl(3.9, 2.2), T(p[0], y + .9, p[1]), C[i]); add(cyl(2.7, .3), T(p[0], y + 3, p[1]), WHT); } add(cyl(1.6, 1), T(p[0], 0, p[1]), STL, .8); });
          msg.forEach(function (m) { var a = P[m.a], b = P[m.b], k = m.k, y = 4.2 + 26 * k * (1 - k) * .9; add(box(1.8, 1.8, 1.8, .25), M(T(a[0] + (b[0] - a[0]) * k, y, a[1] + (b[1] - a[1]) * k), RY(k * 3), RZ(k * 3)), i2(m)); });
        } };
      function i2(m) { return m.c || C[m.a]; }
    })(),
    /* a hand with an IMU on it steers the robot */
    (function () {
      var b, s, t;
      return { h: 0, reset: function () { b = { x: 6, z: -4, a: .8 }; s = [0, 0]; t = 0; },
        step: function (dt) { t += dt; var g = inp.on ? [inp.sx, inp.sy] : [sin(t * .8) * .9, .7 + .3 * cos(t * 1.7)]; s[0] += (g[0] - s[0]) * min(1, dt * 5); s[1] += (g[1] - s[1]) * min(1, dt * 5); drive(b, s[1] * 8, s[0] * 2.4, dt); var d = hyp(b.x - 6, b.z + 5), R = 6.6; if (d > R) { b.x = 6 + (b.x - 6) * R / d; b.z = -5 + (b.z + 5) * R / d; } },
        draw: function () {
          add(cyl(11.2, .5, 64), T(6, 0, -5), th.mat); rover(M(T(b.x, .5, b.z), RY(b.a), S(.9)), b.r);
          /* palm down, fingers away from the viewer: tip it forward to go, roll it to turn */
          var h = M(T(-8.500, 9.5, 8.500), RY(-.95), RZ(-s[1] * .5), RX(s[0] * .7)), sk = hex('e9edf2');
          add(box(7, 1.9, 6.6, 1.4), M(h, T(0, 0, 0)), sk); [[-2.45, 4], [-.85, 5], [.8, 4.700], [2.4, 3.5]].forEach(function (f) { var m = M(h, T(2.700, .2, f[0]), RZ(-.12)); add(pill(f[1] * .55, .76, 1.5), m, sk); add(pill(f[1] * .5, .72, 1.4), M(m, T(f[1] * .55, .05, 0), RZ(-.22)), sk); }); add(pill(3.600, .85, 1.6), M(h, T(-1, .1, -2.600), RY(-.75)), sk); add(cyl(2.500, 5), M(h, T(-2.6, .95, 0), RZ(PI / 2), S(.42, 1, 1)), BLUE);
          add(box(3.6, .4, 2.8, .2), M(h, T(.2, 1.9, 0)), BLUE); add(box(1.1, .35, 1.1, .1), M(h, T(.3, 2.3, 0)), BLK, .9); add(ball(.22), M(h, T(-1.1, 2.4, .8)), sin(t * 9) > 0 ? RED : GRY, 0, 1);
          for (var i = 0; i < 3; i++) { var f = (t * .7 + i / 3) % 1, x = -6 + (b.x + 6) * f, z = 5 + (b.z - 5) * f; add(ball(.34), T(x, 11 - 6 * f + 9 * f * (1 - f), z), BLUE, 0, 1); }
        } };
    })(),
    /* colour sorting: find a cube, pick it, drop it in the tray of its colour */
    (function () {
      var C = [RED, GRN, BLUE], q, plan, held, cubes, bins = [[-10.500, -9.5], [0, -13], [10.500, -9.5]], H = 8, L = 9.6, done, pick;
      function spawn() { cubes = [0, 1, 2, 0, 2].map(function (c, i) { return { c: c, x: -9 + i * 4.5, z: 10.4 + (i % 2) * 2.6 - 1.3, y: 0, s: 1, a: i * .7 }; }); done = [0, 0, 0]; }
      function to(x, y, z, g, f) { plan.push({ a: Math.atan2(z, x), r: hyp(x, z), y: y, g: g, f: f }); }
      function next() {
        var c = pick || cubes.filter(function (k) { return !k.in; })[0]; pick = null; if (!c) { to(0, 14, 9, 1, function () { cubes.forEach(function (k) { k.out = 1; }); }); to(0, 13, 9.2, 1, spawn); return; }
        var b = bins[c.c]; to(c.x, 7, c.z, 1); to(c.x, 2.700, c.z, 1); to(c.x, 2.700, c.z, 0, function () { held = c; }); to(c.x, 10, c.z, 0);
        to(b[0], 10, b[1], 0); to(b[0], 5, b[1], 0); to(b[0], 5, b[1], 1, function () { held = null; c.in = 1; c.fall = 1; c.y = done[c.c]++ * 2.1 + .6; c.x = b[0]; c.z = b[1]; }); to(b[0], 9, b[1], 1);
      }
      return { h: 0, reset: function () { q = { a: PI / 2, r: 9, y: 13, g: 1 }; plan = []; held = null; spawn(); },
        step: function (dt) {
          if (inp.tap) { var p = inp.tap; inp.tap = null; cubes.forEach(function (k) { if (!k.in && k !== held && hyp(k.x - p[0], k.z - p[1]) < 3) { pick = k; if (!held && plan.length > 5) plan = []; } }); }
          if (!plan.length) next(); var g = plan[0], e = 0, sp = 1.25;
          [['a', 2.3], ['r', 12], ['y', 15], ['g', 5]].forEach(function (k) { var n = k[0], d = n === 'a' ? turn(q.a, g.a) : g[n] - q[n], v = clamp(d * 7, -k[1] * sp, k[1] * sp) * dt; if (abs(v) > abs(d)) v = d; q[n] += v; e = max(e, abs(d) / k[1]); });
          if (e < .025) { plan.shift(); if (g.f) g.f(); }
          cubes.forEach(function (k) { if (k.out) k.s = max(.01, k.s - dt * 4); });
          if (held) { held.x = cos(q.a) * q.r; held.z = sin(q.a) * q.r; held.y = q.y - 2.700 + .0; held.a = q.a; }
        },
        draw: function () {
          bins.forEach(function (b, i) { add(box(6.4, .6, 6.4, .6), T(b[0], 0, b[1]), C[i]); [[0, 3, 6.4, .5], [0, -3, 6.4, .5], [3, 0, .5, 6.4], [-3, 0, .5, 6.4]].forEach(function (w) { add(box(w[2], 2.200, w[3], .2), T(b[0] + w[0], 0, b[1] + w[1]), C[i]); }); });
          add(box(24, .3, 7.4, .8), T(0, 0, 10.4), th.mat); cubes.forEach(function (k) { add(box(2, 2, 2, .2), M(T(k.x, k.y + .3, k.z), RY(k.a), S(k.s)), C[k.c]); });
          var dx = cos(q.a), dz = sin(q.a), w = q.y + 3.4, r = q.r, d = min(2 * L - .1, hyp(r, w - H)), al = Math.atan2(w - H, r), be = Math.acos(d / (2 * L)), ex = cos(al + be) * L, ey = H + sin(al + be) * L;
          var s = [0, H, 0], el = [dx * ex, ey, dz * ex], wr = [dx * r, w, dz * r], sd = [-dz, 0, dx];
          function pin(p, r, l, c) { rod([p[0] - sd[0] * l, p[1], p[2] - sd[2] * l], [p[0] + sd[0] * l, p[1], p[2] + sd[2] * l], r, c, .6); }
          add(cyl(3.600, 1.2), T(0, 0, 0), BLK); add(cyl(2.700, H - 2.4), T(0, 1.2, 0), WHT, .7); pin(s, 2.200, 2.500, WHT); pin(s, 1.5, 2.65, BLK); link(s, el, 1.55, WHT); pin(el, 1.9, 2.200, WHT); pin(el, 1.3, 2.35, BLK); link(el, wr, 1.3, WHT); pin(wr, 1.45, 1.600, WHT); pin(wr, 1, 1.75, BLK);
          var m = M(T(wr[0], q.y, wr[2]), RY(q.a)); add(cyl(1.05, 2.4), M(m, T(0, 1.4, 0)), WHT); add(box(1.8, 1.1, 5, .4), M(m, T(0, .7, 0)), WHT, .6); [-1, 1].forEach(function (k) { add(box(.8, 2.6, .5, .12), M(m, T(0, -1.7, k * (1.25 + q.g * .8))), BLK); });
        } };
    })(),
    /* PX4 drone, flown from the keyboard */
    (function () {
      var p, v, a, t, spin, way = [[-9, -9], [10, -9], [10, 3], [-9, 3]], i, tr;
      return { h: 9, reset: function () { p = [-9, 9, 3]; v = [0, 0, 0]; a = [0, 0]; t = 0; spin = 0; i = 0; tr = []; },
        step: function (dt) {
          t += dt; spin += dt * 38; var g = inp.on ? [clamp(inp.x, -14, 14), clamp(inp.z, -13, 6)] : way[i], y = 9.500 + sin(t * 1.1) * 1.2, ax = clamp((g[0] - p[0]) * 2.4 - v[0] * 2.3, -11, 11), az = clamp((g[1] - p[2]) * 2.4 - v[2] * 2.3, -11, 11);
          if (!inp.on && hyp(g[0] - p[0], g[1] - p[2]) < 1.4) i = (i + 1) % 4;
          a[0] += (ax - a[0]) * min(1, dt * 7); a[1] += (az - a[1]) * min(1, dt * 7); v[0] += a[0] * dt; v[2] += a[1] * dt; p[0] += v[0] * dt; p[2] += v[2] * dt; p[1] += (y - p[1]) * dt * 3;
          if (!tr.length || hyp(tr[tr.length - 1][0] - p[0], tr[tr.length - 1][2] - p[2]) > 1.1) { tr.push(p.slice()); if (tr.length > 26) tr.shift(); }
        },
        draw: function () {
          add(cyl(4.2, .3, 48), T(0, 0, -4), BLK); add(cyl(3.500, .34, 48), T(0, 0, -4), YEL); add(cyl(3, .38, 48), T(0, 0, -4), BLK); [[-1.1, 0, .6, 3.2], [1.1, 0, .6, 3.2], [0, 0, 2, .6]].forEach(function (b) { add(box(b[2], .14, b[3], .05), T(b[0], .36, -4 + b[1]), WHT, 0, 1); });
          [[-14, -14, 3.6, 5], [14, -13, 4, 7], [14.500, -7, 3, 3.4], [-14.500, -8, 3, 3]].forEach(function (b) { add(box(b[2], b[3], b[2], .3), T(b[0], 0, b[1]), th.mat); });
          /* the arrow keys, pressed by whatever the drone is being asked to do */
          var K = [[0, 9.3, 0, -1], [0, 13.3, 0, 1], [-4, 13.3, -1, 0], [4, 13.3, 1, 0]]; add(box(13.4, .8, 9.200, .8), T(0, 0, 11.3), GRY); K.forEach(function (k) { var on = k[2] * v[0] + k[3] * v[2] > 2.2, y = on ? .5 : 1, m = T(k[0], y, k[1]), h = Math.atan2(k[3], k[2]); add(box(3.500, 1.3, 3.500, .5), m, on ? BLUE : WHT); [-1, 1].forEach(function (s) { add(box(1.3, .12, .36, .05), M(m, T(0, 1.26, 0), RY(h), T(.1, 0, s * .38), RY(s * -.75)), on ? WHT : BLK, 0, 1); }); });
          for (var k = 1; k < tr.length; k++) rod(tr[k - 1], tr[k], .1, BLUE, 0, 1);
          var m = M(T(p[0], p[1], p[2]), RX(clamp(a[1] * .05, -.5, .5)), RZ(clamp(-a[0] * .05, -.5, .5)), RY(PI / 4)); add(box(3.600, 1.3, 3.600, .8), M(m, T(0, -.4, 0)), BLK, .6); add(box(2.200, .5, 2.200, .4), M(m, T(0, .9, 0)), BLUE);
          [0, 1, 2, 3].forEach(function (n) { var c = M(m, RY(n * PI / 2)); add(box(5.4, .5, .8, .2), M(c, T(2.900, 0, 0)), WHT); add(cyl(.75, 1.1), M(c, T(5.200, -.1, 0)), n % 3 ? BLK : RED); add(box(5.4, .12, .5, .2), M(c, T(5.200, 1.1, 0), RY(spin * (n % 2 ? 1 : -1) + n)), GRY); add(box(5.4, .12, .5, .2), M(c, T(5.200, 1.1, 0), RY(spin * (n % 2 ? 1 : -1) + n + PI / 2)), GRY); add(cyl(.18, 2.2), M(c, T(2.300, -2.2, 0)), STL); });
        } };
    })(),
    /* a printed 3-DOF arm and its twin */
    (function () {
      var j, k, t, L1 = 8.500, L2 = 7.5, H = 5;
      function aim(x, y, z) { var r = clamp(hyp(x, z), 3, 14.5), h = y - H, d = clamp(hyp(r, h), 2, L1 + L2 - .1), be = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1)), g = Math.acos(clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1)); return [Math.atan2(z, x), Math.atan2(h, r) + be, g - PI]; }
      function arm(x, z, q, c, twin) {
        var o = M(T(x, 0, z)), m = M(o, T(0, 0, 0), RY(q[0])); add(cyl(3.4, 1.4), M(o, T(0, .5, 0)), twin ? c : BLK); add(cyl(2.600, 1.6), M(m, T(0, 1.900, 0)), c); add(box(2.600, 3.4, 1, .4), M(m, T(0, 2.900, 1.5)), c); add(box(2.600, 3.4, 1, .4), M(m, T(0, 2.900, -1.5)), c);
        var s = M(m, T(0, H, 0), RZ(q[1])), e = M(s, T(L1, 0, 0), RZ(q[2]));
        add(pill(L1, 1.25, 1.7), M(s, T(0, 0, -.85), RX(PI / 2)), c); add(pill(L2, 1.05, 1.5), M(e, T(0, 0, -.75), RX(PI / 2)), twin ? c : WHT);
        [[s, 1], [e, .85]].forEach(function (g) { add(cyl(g[1], 4.4), M(g[0], T(0, 0, -2.2), RX(PI / 2)), twin ? c : BLK, .6); if (!twin) { add(cyl(.45, 1), M(g[0], T(0, 0, 2.2), RX(PI / 2)), STL, 1); add(box(1.1, .2, .2, .05), M(g[0], T(.2, 0, 3.1)), YEL, 0, 1); } });
        add(ball(1.15), M(e, T(L2, 0, 0)), twin ? c : RED);
      }
      return { h: 5, reset: function () { t = 0; j = aim(5, 10, 8); k = j.slice(); },
        step: function (dt) {
          t += dt; var g = inp.on ? aim(inp.x + 9.500, 5.500 - inp.sy * -5.500, inp.z) : aim(5 + 5 * sin(t * .9), 9 + 5 * sin(t * 1.3), 9 * cos(t * .7)); for (var i = 0; i < 3; i++) { j[i] += (i ? g[i] - j[i] : turn(j[i], g[i])) * min(1, dt * 6); k[i] += turn(k[i], j[i]) * min(1, dt * 11); }
        },
        draw: function () {
          add(box(16.500, .5, 26, 1), T(-9.500, 0, 0), th.mat); arm(-9.500, 0, j, BLUE, false); board(M(T(-9.500, .5, -9.5), S(.8)), PCB); rod([-9.500, .9, -7.5], [-9.500, .9, -3], .22, YEL);
          add(box(16.500, .5, 26, 1), T(9.500, 0, 0), hex('262c36'), .1); for (var i = -3; i <= 3; i++) rod([9.500 + i * 2.4, .52, -12], [9.500 + i * 2.4, .52, 12], .06, GRY, 0, 1); for (i = -5; i <= 5; i++) rod([2.300, .52, i * 2.4], [16.700, .52, i * 2.4], .06, GRY, 0, 1);
          arm(9.500, 0, k, ORG, true); rod([9.500, .8, 0], [9.500 + 4.600, .8, 0], .2, RED, 0, 1); rod([9.500, .8, 0], [9.500, .8, 4.600], .2, BLUE, 0, 1);
          for (i = 0; i < 3; i++) { var f = (t * .9 + i / 3) % 1; add(box(.8, .8, .8, .1), T(-5.500 + 11 * f, 1 + 14 * f * (1 - f), -10), YEL, 0, 1); }
        } };
    })()
  ];
  var more = [];

  /* ---------- renderer, the same light and materials as the arm at the top of the page ---------- */
  function prog(vs, fs) {
    var p = gl.createProgram(); [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (s) { var o = gl.createShader(s[0]); gl.shaderSource(o, '#version 300 es\nprecision highp float;\n' + s[1]); gl.compileShader(o); gl.attachShader(p, o); });
    gl.bindAttribLocation(p, 0, 'p'); gl.bindAttribLocation(p, 1, 'n'); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
    var u = {}, c = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (var i = 0; i < c; i++) { var n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); } return { p: p, u: u };
  }
  var P, D, tex, fbo, SH = 1536, LD = norm([-.5, 1, .42]);
  function build() {
    kit = {};
    P = prog('in vec3 p;in vec3 n;uniform mat4 vp,m,lp;out vec3 N,W;out vec4 L;void main(){vec4 w=m*vec4(p,1.);W=w.xyz;N=mat3(m)*n;L=lp*w;gl_Position=vp*w;}',
      'in vec3 N,W;in vec4 L;uniform vec3 col,eye,ld;uniform float gloss,amb,flat_;uniform highp sampler2DShadow sm;out vec4 o;void main(){vec3 n=normalize(N),v=normalize(eye-W);float nl=max(dot(n,ld),0.);vec3 q=L.xyz*.5+.5;float s=0.;float b=.0018+.004*(1.-nl);for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)s+=texture(sm,vec3(q.xy+vec2(x,y)*.0013,q.z-b));s/=9.;' +
      'vec3 h=normalize(ld+v);float sp=pow(max(dot(n,h),0.),48.)*gloss*s;float rim=pow(1.-max(dot(n,v),0.),4.)*.16*gloss;vec3 c=pow(col,vec3(2.2));vec3 r=c*(amb*(.775+.225*n.y)+nl*s*(1.12-amb*.42))+sp*.55+rim*.5;r=mix(r,c,flat_);o=vec4(pow(r,vec3(1./2.2)),1.);}');
    D = prog('in vec3 p;uniform mat4 lp,m;void main(){gl_Position=lp*m*vec4(p,1.);}', 'void main(){}'); if (!P || !D) return false;
    tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SH, SH);
    [[gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(function (q) { gl.texParameteri(gl.TEXTURE_2D, q[0], q[1]); });
    fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null); return true;
  }

  var W = 1, H = 1, level = 0, R = 19, clock = 0, cam = null, now_ = 0, shown = 0, sw = 1, HULL = [];
  [-1, 1].forEach(function (i) { [-1, 1].forEach(function (j) { HULL.push([i * R, -1.6, j * (R - 3)], [i * (R - 3), -1.6, j * R], [i * R, 0, j * (R - 3)], [i * (R - 3), 0, j * R], [i * 12, 13, j * 12]); }); });
  function size() { var r = canvas.getBoundingClientRect(), d = min(window.devicePixelRatio || 1, 2) * [1, .7, .5][level]; W = max(1, Math.round(r.width * d)); H = max(1, Math.round(r.height * d)); if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; } }
  function camera() {
    var y = .36 + sin(clock * .23) * .13, p = .74, tan = Math.tan(.22), asp = W / H, z = [sin(y) * cos(p), sin(p), cos(y) * cos(p)], x = norm(cross([0, 1, 0], z)), u = cross(z, x), best = null;
    for (var ty = 0; ty <= 8; ty += .5) { var d = 0; for (var i = 0; i < HULL.length; i++) { var q = [HULL[i][0], HULL[i][1] - ty, HULL[i][2]]; d = max(d, dot(q, z) + max(abs(dot(q, x)) / (tan * asp), abs(dot(q, u)) / tan) / .98); } if (!best || d < best.d - .01) best = { d: d, ty: ty }; }
    cam = { x: x, u: u, z: z, tan: tan, asp: asp, eye: [z[0] * best.d, best.ty + z[1] * best.d, z[2] * best.d], t: [0, best.ty, 0] };
  }
  /* where the pointer meets the plane the current model lives on */
  function floorAt(nx, ny, h) { if (!cam) camera(); var d = [0, 1, 2].map(function (i) { return -cam.z[i] + cam.x[i] * nx * cam.tan * cam.asp + cam.u[i] * ny * cam.tan; }), k = (h - cam.eye[1]) / d[1]; return [cam.eye[0] + d[0] * k, cam.eye[2] + d[2] * k]; }
  function pass(p, light) { for (var i = 0; i < list.length; i++) { var d = list[i]; if (light && d[4]) continue; gl.uniformMatrix4fv(p.u.m, false, d[1]); if (!light) { gl.uniform3fv(p.u.col, d[2]); gl.uniform1f(p.u.gloss, d[3]); gl.uniform1f(p.u.flat_, d[4]); } gl.bindVertexArray(d[0].vao); gl.drawArrays(gl.TRIANGLES, 0, d[0].n); } }
  function draw() {
    if (!gl || lost) return; list.length = 0; camera();
    /* changing over: the old model sinks into the board, the next one comes up through it */
    var k = sw < .4 ? 1 - sw / .4 : (sw - .4) / .6; k = sw < .4 ? k * k : 1 - Math.pow(1 - k, 3) + sin(k * PI) * .06; k = max(.002, k);
    base = RY(sw < 1 ? (sw < .4 ? -1 : 1) * (1 - k) * .5 : 0); add(box(2 * R, 1.6, 2 * R, 4), T(0, -1.6, 0), th.table);
    base = mul(base, S(1, k, 1)); A[shown].draw(); base = S(1);
    var lvp = mul(ortho(31, 1, 120), look([LD[0] * 60, LD[1] * 60, LD[2] * 60], [0, 0, 0]));
    gl.enable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, SH, SH); gl.clear(gl.DEPTH_BUFFER_BIT); gl.useProgram(D.p); gl.uniformMatrix4fv(D.u.lp, false, lvp); pass(D, true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(P.p); gl.uniformMatrix4fv(P.u.vp, false, mul(persp(.44, W / H, 10, 500), look(cam.eye, cam.t))); gl.uniformMatrix4fv(P.u.lp, false, lvp); gl.uniform3fv(P.u.eye, cam.eye); gl.uniform3fv(P.u.ld, LD); gl.uniform1f(P.u.amb, th.amb); gl.uniform1i(P.u.sm, 0); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); pass(P, false);
  }

  /* ---------- which session is up ---------- */
  var want = 0, playing = !reduce, visible = false, raf = 0, last = 0, lost = false, slow = 0, count = 0, dwell = 0, keysOn = {}, free = 0, held = false;
  function settle(i) { A[i].reset(); for (var n = 0; n < 50; n++) A[i].step(.03); }
  function show(i, byHand) {
    if (byHand) dwell = -4; if (i === want) return; want = i; if (!byHand) dwell = 0; mark(); inp.on = false; inp.tap = null;
    if (!playing) { shown = i; sw = 1; settle(i); draw(); return; }
    if (sw >= .4) sw = sw >= 1 ? 0 : max(0, .4 - .4 * (sw - .4) / .6); wake();
  }
  function mark() { rows.forEach(function (r, i) { r.classList.toggle('on', i === want); }); if (rail) rail.style.setProperty('--at', rail.children[want].style.left); }
  function frame(t) {
    raf = 0; var ms = t - last || 16, dt = min(.05, ms / 1000); last = t; if (!playing) return;
    clock += dt;
    if (free > 0 && !held) { free -= dt; if (free <= 0) inp.on = false; }
    if (Object.keys(keysOn).length) { var sx = (keysOn.ArrowRight ? 1 : 0) - (keysOn.ArrowLeft ? 1 : 0), sy = (keysOn.ArrowUp ? 1 : 0) - (keysOn.ArrowDown ? 1 : 0); inp.on = true; inp.sx = sx; inp.sy = sy; inp.x = clamp(inp.x + sx * dt * 16, -R, R); inp.z = clamp(inp.z - sy * dt * 16, -R, R); free = 1.5; dwell = -4; }
    if (sw < 1) { var was = sw; sw = min(1, sw + dt / .75); if (was < .4 && sw >= .4) { shown = want; settle(shown); } }
    A[shown].step(dt / 2); A[shown].step(dt / 2);
    if (wide.matches && !inp.on) { dwell += dt; if (dwell > 7.5) show((want + 1) % rows.length); }
    slow += (ms - slow) * .1; if (++count > 40 && slow > 42) { count = 0; if (level < 2) { level++; size(); } else if (slow > 90) { toggle(); return; } }
    draw(); wake();
  }
  function wake() { if (!raf && playing && visible && !document.hidden && !lost && gl) { raf = requestAnimationFrame(frame); } }
  function start() { if (!raf) last = performance.now(); wake(); }
  function toggle() { playing = !playing; slow = count = 0; if (!playing && sw < 1) { sw = 1; shown = want; settle(shown); } sync(); draw(); start(); }
  function sync() { pb.setAttribute('aria-label', playing ? 'Pause the model' : 'Run the model'); pb.classList.toggle('paused', !playing); }
  function theme() { var a = root.getAttribute('data-theme'), dark = a ? a === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; th = dark ? { table: [.17, .2, .25], mat: [.25, .29, .35], amb: .36 } : { table: hex('fafbfc'), mat: hex('d3d9e0'), amb: .62 }; draw(); }

  /* ---------- wiring. Nothing is built until the section is close ---------- */
  var wide = matchMedia('(min-width:1000px)');
  function boot() {
    gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'low-power' }); if (!gl || !build()) { gl = null; root.classList.add('no-gl'); return; }
    labs.classList.add('live'); for (var i = 0; i < A.length; i++) A[i].reset(); settle(0); size(); mark(); sync(); theme(); pick();
    new ResizeObserver(function () { size(); if (!raf) draw(); }).observe(canvas);
    new IntersectionObserver(function (e) { visible = e[e.length - 1].isIntersecting; start(); }).observe(canvas);
    document.addEventListener('visibilitychange', start);
    new MutationObserver(theme).observe(root, { attributes: true, attributeFilter: ['data-theme'] }); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', theme);
    canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); lost = true; cancelAnimationFrame(raf); raf = 0; }); canvas.addEventListener('webglcontextrestored', function () { lost = !build(); draw(); start(); });
    rows.forEach(function (r, i) { r.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') show(i, true); }); r.addEventListener('click', function () { show(i, true); }); r.addEventListener('focusin', function () { show(i, true); }); });
    pb.addEventListener('click', toggle);
    function aim(e) { var r = canvas.getBoundingClientRect(), nx = (e.clientX - r.left) / r.width * 2 - 1, ny = 1 - (e.clientY - r.top) / r.height * 2, f = floorAt(nx, ny, A[shown].h); inp.x = f[0]; inp.z = f[1]; inp.sx = clamp(nx * 1.5, -1, 1); inp.sy = clamp(ny * 1.7 + .25, -1, 1); inp.on = true; dwell = -4; return f; }
    canvas.addEventListener('pointermove', function (e) { if (e.pointerType === 'mouse' || held) { aim(e); free = 1.2; } });
    canvas.addEventListener('pointerdown', function (e) { held = true; var f = aim(e); if (A[shown].h === 0) inp.tap = f; if (!playing) { A[shown].step(.03); draw(); } });
    function drop() { held = false; free = 2.5; } canvas.addEventListener('pointerup', drop); canvas.addEventListener('pointercancel', drop); canvas.addEventListener('pointerleave', function (e) { held = false; free = e.pointerType === 'mouse' ? .1 : 2.5; });
    canvas.addEventListener('keydown', function (e) { if (!/^Arrow/.test(e.key)) return; e.preventDefault(); if (!Object.keys(keysOn).length && !inp.on) { inp.x = inp.z = 0; } keysOn[e.key] = 1; if (!playing) toggle(); }); canvas.addEventListener('keyup', function (e) { delete keysOn[e.key]; }); canvas.addEventListener('blur', function () { keysOn = {}; });
    addEventListener('scroll', pick, { passive: true });
  }
  /* small screens: the stage stays put and the row passing under it is the one on show */
  var asked = 0;
  function pick() { if (wide.matches || asked) return; asked = requestAnimationFrame(function () { asked = 0; if (!visible) return; var y = stage.getBoundingClientRect().bottom + 70, b = 0; rows.forEach(function (r, i) { if (r.getBoundingClientRect().top < y) b = i; }); if (b !== want) show(b, true); }); }
  if (!('IntersectionObserver' in window)) return;
  var near = new IntersectionObserver(function (e) { if (e[0].isIntersecting) { near.disconnect(); boot(); } }, { rootMargin: '900px 0px' }); near.observe(labs);
})();
