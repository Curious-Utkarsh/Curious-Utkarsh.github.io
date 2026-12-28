/* The SCARA cell as a small live digital twin. Raw WebGL2, no library.
   The arm is solved with two-link inverse kinematics and moves in joint space, like the real one.
   It picks only the colour chosen with the swatches and lets every other block pass. */
(function () {
  var stage = document.querySelector('[data-twin]');
  if (!stage) return;
  var root = document.documentElement;
  var canvas = stage.querySelector('canvas');
  var gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'low-power' });
  if (!gl) { root.classList.add('no-gl'); return; }
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- small matrix kit (column major) ---------- */
  function mul(a, b) {
    var o = new Float32Array(16);
    for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  }
  function T(x, y, z) { return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]); }
  function S(s) { return new Float32Array([s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1]); }
  /* turn about the vertical axis so that local +x points along (cos a, sin a) in the x-z plane */
  function RY(a) { var c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 0, 0, 0, 1]); }
  function RX(a) { var c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); }
  function RZ(a) { var c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); }
  function persp(f, asp, n, r) { var t = 1 / Math.tan(f / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (r + n) / (n - r), -1, 0, 0, 2 * r * n / (n - r), 0]); }
  function ortho(w, h, n, r) { return new Float32Array([1 / w, 0, 0, 0, 0, 1 / h, 0, 0, 0, 0, -2 / (r - n), 0, 0, 0, -(r + n) / (r - n), 1]); }
  function norm(v) { var l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function look(e, t) {
    var z = norm([e[0] - t[0], e[1] - t[1], e[2] - t[2]]), x = norm(cross([0, 1, 0], z)), y = cross(z, x);
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]);
  }

  /* ---------- shapes: everything is an extruded outline with a small chamfer ---------- */
  function arc(cx, cz, r, a0, a1, n) { var p = []; for (var i = 0; i <= n; i++) { var a = a0 + (a1 - a0) * i / n; p.push([cx + r * Math.cos(a), cz + r * Math.sin(a), Math.cos(a), Math.sin(a)]); } return p; }
  function circle(r, n) { return arc(0, 0, r, 0, Math.PI * 2 * (1 - 1 / n), n - 1); }
  function stadium(len, r) { return arc(len, 0, r, -Math.PI / 2, Math.PI / 2, 16).concat(arc(0, 0, r, Math.PI / 2, Math.PI * 1.5, 16)); }
  function rrect(w, d, r) {
    var x = w / 2 - r, z = d / 2 - r, h = Math.PI / 2;
    return arc(x, z, r, 0, h, 5).concat(arc(-x, z, r, h, 2 * h, 5), arc(-x, -z, r, 2 * h, 3 * h, 5), arc(x, -z, r, 3 * h, 4 * h, 5));
  }
  function extrude(p, h, b) {
    var v = [], n = p.length, k = Math.SQRT1_2;
    function tri(a, b, c) { v.push.apply(v, a); v.push.apply(v, b); v.push.apply(v, c); }
    function pt(i, y, inset, nx, ny, nz) { var q = p[i % n]; return [q[0] - q[2] * inset, y, q[1] - q[3] * inset, nx, ny, nz]; }
    for (var i = 0; i < n; i++) {
      var j = i + 1, A = p[i], B = p[j % n];
      var a0 = pt(i, b, 0, A[2], 0, A[3]), b0 = pt(j, b, 0, B[2], 0, B[3]), a1 = pt(i, h - b, 0, A[2], 0, A[3]), b1 = pt(j, h - b, 0, B[2], 0, B[3]);
      tri(a0, a1, b1); tri(a0, b1, b0);
      var c0 = pt(i, h - b, 0, A[2] * k, k, A[3] * k), d0 = pt(j, h - b, 0, B[2] * k, k, B[3] * k), c1 = pt(i, h, b, A[2] * k, k, A[3] * k), d1 = pt(j, h, b, B[2] * k, k, B[3] * k);
      tri(c0, c1, d1); tri(c0, d1, d0);
      var e0 = pt(i, b, 0, A[2] * k, -k, A[3] * k), f0 = pt(j, b, 0, B[2] * k, -k, B[3] * k), e1 = pt(i, 0, b, A[2] * k, -k, A[3] * k), f1 = pt(j, 0, b, B[2] * k, -k, B[3] * k);
      tri(e0, f0, f1); tri(e0, f1, e1);
      if (i > 0 && i < n - 1) { tri(pt(0, h, b, 0, 1, 0), pt(j, h, b, 0, 1, 0), pt(i, h, b, 0, 1, 0)); tri(pt(0, 0, b, 0, -1, 0), pt(i, 0, b, 0, -1, 0), pt(j, 0, b, 0, -1, 0)); }
    }
    return mesh(v);
  }
  function mesh(v) {
    var vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    return { vao: vao, n: v.length / 6 };
  }

  /* ---------- shaders ---------- */
  function prog(vs, fs) {
    var p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (s) {
      var o = gl.createShader(s[0]); gl.shaderSource(o, '#version 300 es\nprecision highp float;\n' + s[1]); gl.compileShader(o); gl.attachShader(p, o);
    });
    gl.bindAttribLocation(p, 0, 'p'); gl.bindAttribLocation(p, 1, 'n'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
    var u = {}, c = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < c; i++) { var nme = gl.getActiveUniform(p, i).name; u[nme] = gl.getUniformLocation(p, nme); }
    return { p: p, u: u };
  }
  var P, D, depthTex, fbo, M, SH = 2048;
  function build() {
    P = prog('in vec3 p;in vec3 n;uniform mat4 vp,m,lp;out vec3 N,W;out vec4 L;void main(){vec4 w=m*vec4(p,1.);W=w.xyz;N=mat3(m)*n;L=lp*w;gl_Position=vp*w;}',
      'in vec3 N,W;in vec4 L;uniform vec3 col,eye,ld;uniform float gloss,amb,flat_;uniform highp sampler2DShadow sm;out vec4 o;' +
      'void main(){vec3 n=normalize(N),v=normalize(eye-W);float nl=max(dot(n,ld),0.);vec3 q=L.xyz*.5+.5;float s=0.;' +
      'float b=.0016+.004*(1.-nl);for(int x=-2;x<=2;x++)for(int y=-2;y<=2;y++)s+=texture(sm,vec3(q.xy+vec2(x,y)*.0016,q.z-b));s/=25.;' +
      'vec3 h=normalize(ld+v);float sp=pow(max(dot(n,h),0.),48.)*gloss*s;float hemi=.5+.5*n.y;float rim=pow(1.-max(dot(n,v),0.),4.)*.16*gloss;' +
      'vec3 c=pow(col,vec3(2.2));vec3 r=c*(amb*(.55+.45*hemi)+nl*s*(1.12-amb*.42))+sp*.55+rim*.5;' +
      'r=mix(r,c,flat_);o=vec4(pow(r,vec3(1./2.2)),1.);}');
    D = prog('in vec3 p;uniform mat4 lp,m;void main(){gl_Position=lp*m*vec4(p,1.);}', 'void main(){}');
    if (!P || !D) return false;
    depthTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, depthTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SH, SH);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depthTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    M = {
      table: extrude(rrect(TW, TD, 5), 1.6, .3), foot: extrude(stadium(8, 4.6), 4, .3), disc: extrude(circle(4.4, 40), 3, .3),
      cap: extrude(circle(4.6, 40), 3.6, .3), rod: extrude(circle(.42, 14), 31, .05), screw: extrude(circle(.5, 10), 31, .05), motor: extrude(rrect(4.4, 4.4, .5), 4, .25),
      arm1: extrude(stadium(L1, 3.7), 4.2, .35), arm2: extrude(stadium(L2, 3.7), 4.6, .35), boss: extrude(circle(3.3, 36), 1.4, .2),
      wrist: extrude(circle(3.5, 36), 1.3, .2), palm: extrude(rrect(3.4, 3.2, .3), 5.2, .2), finger: extrude(rrect(.9, 3, .25), 8.2, .2), tip: extrude(rrect(1.1, 2.6, .2), 2.6, .15), slide: extrude(rrect(11, 1.7, .3), 1.3, .15), block2: extrude(rrect(1.9, 3.4, .3), 2, .2), servo: extrude(rrect(3.2, 2, .2), 2, .15),
      rail: extrude(rrect(BL, 1, .3), 4.6, .2), belt: extrude(rrect(BL - .6, 5.6, .3), .5, .1), leg: extrude(rrect(2, 6.4, .3), 1.1, .1), roller: extrude(circle(1.5, 24), 7.4, .15), bolt: extrude(circle(.32, 10), .25, .05),
      block: extrude(rrect(B, B, .25), B, .2), tray: extrude(rrect(12.4, 12.8, 1), .5, .15), rim: extrude(rrect(13.4, 13.8, 1.4), .35, .1), post: extrude(rrect(1.1, 1.1, .2), 15, .1), cam: extrude(rrect(3.6, 2, .4), 2, .2), lens: extrude(circle(.7, 20), .4, .1), mark: extrude(rrect(B + 1.6, .22, .05), .16, .02)
    };
    return true;
  }

  /* ---------- the cell ---------- */
  var L1 = 14, L2 = 12.5, B = 3.4, BL = 42, TOP = 6.7;           /* link lengths, block size, belt length and height */
  var TW = 48, TD = 36;
  var BASE = [7, -7], PICK = [-1, 9.5], TRAY = [-14.5, -5];      /* x, z on the table */
  var HI = 30.5, TOOL = 17.4, OPEN = .35;                                     /* travel height of the carriage, carriage to fingertips */
  var COL = { blue: [.1, .46, .93], red: [.86, .17, .12], green: [.16, .55, .24], yellow: [.96, .77, .1] };
  var NAMES = Object.keys(COL), want = 'green';
  var BLUE = COL.blue, WHITE = [.93, .94, .95], STEEL = [.68, .7, .73], BLACK = [.09, .1, .12], RED = COL.red;
  var theme = { table: [.97, .975, .98], tray: [.86, .88, .9], amb: .5 };

  function ik(x, z) {
    var dx = x - BASE[0], dz = z - BASE[1], r = Math.min(Math.hypot(dx, dz), L1 + L2 - .01);
    var b = Math.acos(Math.max(-1, Math.min(1, (r * r - L1 * L1 - L2 * L2) / (2 * L1 * L2))));
    var a = Math.atan2(dz, dx) - Math.atan2(L2 * Math.sin(b), L1 + L2 * Math.cos(b));
    if (a < -Math.PI / 2) a += Math.PI * 2;                        /* keep the base clear of the wrap-around */
    return [a, b, -(a + b)];                                       /* the wrist cancels both joints; left unwrapped, so it never takes the long way round */
  }
  function slot(i) { return [TRAY[0] + (i % 2 - .5) * 5.9, TRAY[1] + (Math.floor(i / 2) - 1) * 3.9]; }

  var q = { a: 0, b: 0, w: 0, y: HI, g: 1 }, blocks = [], tray = [], held = null, beltX = 0, run = 1, queue = [], move = null, since = 0, target = null;
  var home = ik(PICK[0], PICK[1]); q.a = home[0]; q.b = home[1]; q.w = home[2];

  function pickColour() {
    since++;
    if (since >= 3) { since = 0; return want; }
    var c = NAMES[Math.floor(Math.random() * 4)]; if (c === want) since = 0; return c;
  }
  ['yellow', 'red', want, 'blue', 'red'].forEach(function (c, i) { blocks.push({ c: c, x: PICK[0] + 11 - i * 7.6, s: 1 }); });
  tray.push({ c: want, s: 1, i: 0 }, { c: want, s: 1, i: 1 });

  /* until a visitor chooses, the swatches change by themselves every second pick, which shows what they do */
  var chosen = false, picks = 0, changed = null;
  function picked() {
    if (chosen || ++picks % 2) return;
    want = NAMES[(NAMES.indexOf(want) + 1) % NAMES.length]; since = 2; if (changed) changed();
  }
  function go(to, dur, done) { queue.push({ to: to, dur: dur, done: done }); }
  function plan(bl) {
    var sl = tray.length; if (sl >= 6) { tray.forEach(function (t) { t.out = true; }); sl = 0; }
    var s = slot(sl), p = ik(PICK[0], PICK[1]), t = ik(s[0], s[1]);
    var down = TOP + B * .28 + TOOL, put = 2.3 + B * .28 + TOOL;
    go({ a: p[0], b: p[1], w: p[2] }, .35);
    go({ y: down }, .7);
    go({ g: 0 }, .28, function () { blocks.splice(blocks.indexOf(bl), 1); held = bl; });
    go({ y: HI }, .65, function () { target = null; });
    go({ a: t[0], b: t[1], w: t[2] }, 1.15);
    go({ y: put }, .7);
    go({ g: OPEN }, .22, function () { tray.push({ c: held.c, s: 1, i: sl }); held = null; });  /* open just enough to clear the next block */
    go({ y: HI }, .6);
    go({ a: p[0], b: p[1], w: p[2], g: 1 }, 1.05, picked);
  }
  function step(dt) {
    if (!move && queue.length) { var n = queue.shift(); move = { to: n.to, dur: n.dur, done: n.done, t: 0, from: { a: q.a, b: q.b, w: q.w, y: q.y, g: q.g } }; }
    if (move) {
      move.t = Math.min(1, move.t + dt / move.dur);
      var u = move.t, e = u * u * u * (10 + u * (6 * u - 15));     /* minimum-jerk profile */
      for (var k in move.to) q[k] = move.from[k] + (move.to[k] - move.from[k]) * e;
      if (move.t >= 1) { var d = move.done; move = null; if (d) d(); }
    }
    if (!target) for (var i = 0; i < blocks.length; i++) if (blocks[i].c === want && blocks[i].x <= PICK[0] + .02 && blocks[i].x > PICK[0] - 9) { target = blocks[i]; break; }
    var gap = target ? PICK[0] - target.x : 99, stop = target && gap < .05;
    if (stop && !queue.length && !move && !held) plan(target);
    var goal = stop ? 0 : target ? Math.min(1, Math.max(.12, gap / 2.5)) : 1;
    run += (goal - run) * Math.min(1, dt * 9); if (stop) run = 0;
    var dx = Math.min(run * 5.2 * dt, target ? Math.max(0, gap) : 9);
    beltX += dx;
    var min = 1e9;
    blocks.forEach(function (b) { b.x += dx; min = Math.min(min, b.x); var end = BL / 2 - 2; b.s = Math.max(0, Math.min(1, (b.x + end + 1) / 2, (end + 1 - b.x) / 2)); });
    blocks = blocks.filter(function (b) { return b.x < BL / 2; });
    if (min > -BL / 2 + 1 + 7.6 - 2) blocks.push({ c: pickColour(), x: min - 7.6, s: 0 });
    tray.forEach(function (t) { if (t.out) t.s = Math.max(0, t.s - dt * 2.5); });
    tray = tray.filter(function (t) { return t.s > 0; });
  }

  /* ---------- draw list ---------- */
  var list = [];
  function add(m, mat, col, gloss, flat) { list.push([m, mat, col, gloss === undefined ? .5 : gloss, flat || 0]); }
  function scene() {
    list = [];
    add(M.table, T(0, 0, 0), theme.table, .15);
    var y0 = 1.6, i;
    /* conveyor */
    var cz = PICK[1];
    add(M.rail, T(0, y0 + .5, cz - 3.3), RED, .5); add(M.rail, T(0, y0 + .5, cz + 3.3), RED, .5);
    add(M.belt, T(0, TOP - .5, cz), BLACK, .1);
    for (i = -1; i <= 1; i++) add(M.leg, T(i * 14, y0 - .1, cz), RED, .4);
    [-1, 1].forEach(function (s) { add(M.roller, mul(T(s * (BL / 2 - .7), y0 + 3.3, cz - 3.7), RX(Math.PI / 2)), BLACK, .4); });
    for (i = 0; i < 6; i++) add(M.bolt, mul(T(-17.5 + i * 7, y0 + 3.4, cz + 3.75), RX(Math.PI / 2)), STEEL, 1);
    for (i = 0; i < 7; i++) { var lx = ((beltX + i * 6) % 42 + 42) % 42 - 21; if (Math.abs(lx) < 20) add(M.mark, mul(T(lx, TOP - .1, cz), RY(Math.PI / 2)), [.2, .22, .25], 0); }
    blocks.forEach(function (b) { if (b.s > .01) add(M.block, mul(T(b.x, TOP, cz), S(b.s)), COL[b.c], .35); });
    /* frame every block of the wanted colour that has not reached the arm yet */
    var h = (B + 1.6) / 2;
    blocks.forEach(function (b) {
      if (b.c !== want || b.x > PICK[0] + .1 || b.s < 1) return;
      [[0, h, 0], [0, -h, 0], [h, 0, 1], [-h, 0, 1]].forEach(function (k) { add(M.mark, mul(T(b.x + k[0], TOP + .02, cz + k[1]), RY(k[2] * Math.PI / 2)), [1, 1, 1], 0, 1); });
    });
    /* camera on its post, watching the belt upstream of the pick point */
    add(M.post, T(-13, y0, cz + 6), BLACK, .3); add(M.cam, mul(T(-13, y0 + 14.6, cz + 5), RX(.5)), BLACK, .6);
    add(M.lens, mul(T(-13, y0 + 14.9, cz + 4), RX(-2.1)), COL[want], 1, 1);
    /* tray */
    add(M.rim, T(TRAY[0], y0, TRAY[1]), COL[want], .3); add(M.tray, T(TRAY[0], y0 + .2, TRAY[1]), theme.tray, .2);
    tray.forEach(function (t) { var s = slot(t.i); add(M.block, mul(T(s[0], y0 + .7, s[1]), S(t.s)), COL[t.c], .35); });
    /* arm: base, turning column, carriage, two links, gripper */
    add(M.foot, mul(T(BASE[0], y0, BASE[1]), RY(-.35)), BLUE);
    var J1 = mul(T(BASE[0], 0, BASE[1]), RY(q.a));
    add(M.disc, mul(J1, T(0, y0 + 4, 0)), BLUE);
    [[-2.6, -2.2], [-2.6, 2.2], [2.4, -2.2], [2.4, 2.2]].forEach(function (r) { add(M.rod, mul(J1, T(r[0], y0 + 6.8, r[1])), STEEL, 1); });
    add(M.screw, mul(J1, T(0, y0 + 6.8, 0)), STEEL, .7);
    add(M.cap, mul(J1, T(0, y0 + 37.5, 0)), BLUE); add(M.motor, mul(J1, T(0, y0 + 41.1, 0)), BLACK, .5);
    add(M.arm1, mul(J1, T(0, q.y, 0)), BLUE); add(M.motor, mul(J1, T(5.2, q.y + 4.2, 0)), BLACK, .5);
    add(M.boss, mul(J1, T(L1, q.y - 1.2, 0)), BLUE);
    var J2 = mul(mul(J1, T(L1, 0, 0)), RY(q.b));
    add(M.arm2, mul(J2, T(0, q.y - 5.7, 0)), BLUE);
    var K = mul(mul(J2, T(L2, 0, 0)), RY(q.w));
    add(M.servo, mul(J2, T(L2 * .45, q.y - 7.6, 0)), BLACK, .5);
    add(M.wrist, mul(K, T(0, q.y - 7, 0)), BLUE); add(M.palm, mul(K, T(0, q.y - 12, 0)), BLUE);
    var o = B / 2 + .5 + q.g * 1.5;
    /* a parallel jaw: both fingers hang from carriages on one rail through the palm */
    add(M.slide, mul(K, T(0, q.y - 10.9, 0)), STEEL, .8);
    [-1, 1].forEach(function (s) {
      var fx = s * (o + .85);
      add(M.finger, mul(K, T(fx, q.y - 17.1, 0)), WHITE, .5); add(M.block2, mul(K, T(fx, q.y - 11.3, 0)), WHITE, .5); add(M.tip, mul(K, T(s * o, q.y - TOOL, 0)), BLUE, .4);
      [-.75, .75].forEach(function (z) { add(M.bolt, mul(mul(K, T(fx + s * .4, q.y - 15.2, z)), RZ(-s * Math.PI / 2)), STEEL, 1); });
      add(M.bolt, mul(mul(K, T(fx, q.y - 10.3, 1.65)), RX(Math.PI / 2)), STEEL, 1);
    });
    if (held) add(M.block, mul(K, T(0, q.y - TOOL - B * .28, 0)), COL[held.c], .35);
  }

  /* ---------- camera and frame ---------- */
  var tYaw = .5, tPitch = .4, yaw = reduce ? tYaw : 1.15, pitch = tPitch, intro = !reduce, px = 0, py = 0, cx = 0, cy = 0, W = 0, H = 0, level = 0;
  var LD = norm([-.45, 1, .55]), lightVP;
  function resize() {
    var r = canvas.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 2) * [1, .7, .5][level];
    W = Math.max(1, Math.round(r.width * d)); H = Math.max(1, Math.round(r.height * d));
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  }
  /* nearest camera that keeps the whole cell in frame from any angle, centred between its top and bottom edges */
  var HULL = [];
  [-1, 1].forEach(function (i) { [-1, 1].forEach(function (j) { [0, 1.6].forEach(function (h) { HULL.push([i * TW / 2, h, j * (TD / 2 - 5)], [i * (TW / 2 - 5), h, j * TD / 2], [i * (TW / 2 - 1.5), h, j * (TD / 2 - 1.5)]); }); HULL.push([BASE[0] + i * 3, 46.8, BASE[1] + j * 3]); }); });
  function fit(y, p, tan, asp) {
    var z = [Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)], x = norm(cross([0, 1, 0], z)), u = cross(z, x), best = null;
    for (var ty = 10; ty <= 26; ty += .5) {
      var d = 0;
      for (var i = 0; i < HULL.length; i++) {
        var q = [HULL[i][0], HULL[i][1] - ty, HULL[i][2]];
        d = Math.max(d, dot(q, z) + Math.max(Math.abs(dot(q, x)) / (tan * asp), Math.abs(dot(q, u)) / tan));
      }
      if (!best || d < best.d - .01) best = { d: d, t: [0, ty, 0] };
    }
    return best;
  }
  function pass(p, light) {
    for (var i = 0; i < list.length; i++) {
      var d = list[i];
      if (light && d[4]) continue;
      gl.uniformMatrix4fv(p.u.m, false, d[1]);
      if (!light) { gl.uniform3fv(p.u.col, d[2]); gl.uniform1f(p.u.gloss, d[3]); gl.uniform1f(p.u.flat_, d[4]); }
      gl.bindVertexArray(d[0].vao); gl.drawArrays(gl.TRIANGLES, 0, d[0].n);
    }
  }
  function draw() {
    scene();
    lightVP = mul(ortho(42, 42, 1, 140), look([LD[0] * 70, LD[1] * 70 + 12, LD[2] * 70], [0, 12, 0]));
    gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, SH, SH); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(D.p); gl.uniformMatrix4fv(D.u.lp, false, lightVP); pass(D, true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    var asp = W / H, fov = .5, y = yaw + cx * .1, pi = pitch + cy * .06, f = fit(y, pi, Math.tan(fov / 2) * .97, asp), t = f.t, need = f.d;
    var eye = [t[0] + need * Math.sin(y) * Math.cos(pi), t[1] + need * Math.sin(pi), t[2] + need * Math.cos(y) * Math.cos(pi)];
    gl.useProgram(P.p);
    gl.uniformMatrix4fv(P.u.vp, false, mul(persp(fov, asp, 10, 400), look(eye, t))); gl.uniformMatrix4fv(P.u.lp, false, lightVP);
    gl.uniform3fv(P.u.eye, eye); gl.uniform3fv(P.u.ld, LD); gl.uniform1f(P.u.amb, theme.amb); gl.uniform1i(P.u.sm, 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, depthTex);
    pass(P, false);
  }

  /* ---------- run only while visible and wanted ---------- */
  var playing = !reduce, slow = 0, count = 0, visible = false, raf = 0, last = 0;
  function settle() { var k = intro ? .035 : .14; yaw += (tYaw - yaw) * k; if (Math.abs(tYaw - yaw) < .01) intro = false; pitch += (tPitch - pitch) * .14; cx += (px - cx) * .06; cy += (py - cy) * .06; return Math.abs(tYaw - yaw) + Math.abs(tPitch - pitch) + Math.abs(px - cx) * .1 + Math.abs(py - cy) * .1 > .0008; }
  function frame(now) {
    raf = 0;
    var ms = now - last || 16, dt = Math.min(.1, ms / 1000); last = now;
    if (playing) {
      step(dt / 2); step(dt / 2);
      /* weak device: draw fewer pixels first, and if that is still not enough, stop and leave it to the play button */
      slow += (ms - slow) * .1;
      if (++count > 40 && slow > 42) { count = 0; if (level < 2) { level++; resize(); } else if (slow > 90) toggle(); }
    }
    var moving = settle();
    draw();
    if (visible && !document.hidden && (playing || moving)) raf = requestAnimationFrame(frame);
  }
  function wake() { if (!raf && visible && !document.hidden && !lost) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  function readTheme() {
    var a = root.getAttribute('data-theme'), dark = a ? a === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    theme = dark ? { table: [.17, .2, .25], tray: [.26, .3, .36], amb: .34 } : { table: [.975, .98, .985], tray: [.84, .86, .89], amb: .62 };
    wake();
  }

  var lost = false;
  canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); lost = true; cancelAnimationFrame(raf); raf = 0; });
  canvas.addEventListener('webglcontextrestored', function () { lost = !build(); wake(); });
  if (!build()) { root.classList.add('no-gl'); return; }
  readTheme(); resize();
  /* start mid-task so the first frame already shows the arm at work */
  for (var k = 0; k < 40; k++) step(.05);
  stage.classList.add('live');

  new ResizeObserver(function () { resize(); if (!raf && !lost) draw(); }).observe(canvas);
  new IntersectionObserver(function (es) { visible = es[es.length - 1].isIntersecting; wake(); }).observe(canvas);
  document.addEventListener('visibilitychange', wake);
  new MutationObserver(readTheme).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', readTheme);

  /* drag to orbit; vertical swipes still scroll the page */
  var drag = null;
  canvas.addEventListener('pointerdown', function (e) { intro = false; tYaw = yaw; drag = [e.clientX, e.clientY, tYaw, tPitch]; canvas.setPointerCapture(e.pointerId); stage.classList.add('drag'); });
  canvas.addEventListener('pointermove', function (e) {
    if (drag) { tYaw = drag[2] - (e.clientX - drag[0]) * .008; tPitch = Math.max(.08, Math.min(1.25, drag[3] + (e.clientY - drag[1]) * .006)); wake(); }
  });
  function drop() { drag = null; stage.classList.remove('drag'); }
  canvas.addEventListener('pointerup', drop); canvas.addEventListener('pointercancel', drop);
  if (!reduce && matchMedia('(hover: hover) and (pointer: fine)').matches) window.addEventListener('pointermove', function (e) {
    if (!visible) return; px = e.clientX / innerWidth * 2 - 1; py = e.clientY / innerHeight * 2 - 1; wake();
  }, { passive: true });

  var sw = stage.querySelectorAll('[data-pick]');
  function mark() { sw.forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-pick') === want ? 'true' : 'false'); }); }
  sw.forEach(function (b) {
    b.addEventListener('click', function () {
      chosen = true; want = b.getAttribute('data-pick'); since = 2; mark();
      if (target && target.c !== want && !queue.length && !move) target = null;
      if (!playing) toggle(); else wake();
    });
  });
  changed = function () {
    mark();
    var b = stage.querySelector('[data-pick="' + want + '"]'); b.classList.add('tap'); setTimeout(function () { b.classList.remove('tap'); }, 450);
  };
  mark();
  var pb = stage.querySelector('[data-pause]');
  function sync() { pb.setAttribute('aria-label', playing ? 'Pause the robot' : 'Run the robot'); pb.classList.toggle('paused', !playing); }
  function toggle() { playing = !playing; slow = count = 0; sync(); wake(); }
  pb.addEventListener('click', toggle); sync();
})();
