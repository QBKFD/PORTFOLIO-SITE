// scene-kelly.js: illustrative Kelly Survival scenes for the Quant Competitions page.
// #kviz  bankrolls of three bettors on one simulated path, drawn round by round
// #kdist regret of each bettor over many simulated paths, median marked
//
// A deliberately simplified game (even odds, no bookmaker, no paid signal), labelled as
// such on the page; the competition engine and its parameters are private. Colours come
// from the page's CSS custom properties, so the scenes follow the theme.

(function () {
  "use strict";

  var kviz = document.getElementById("kviz");
  var kdist = document.getElementById("kdist");
  if (!kviz && !kdist) return;

  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var ease = window.OPARLI_EASE || function (p) { return 1 - Math.pow(1 - p, 3); };

  // ---- theme ----
  var C = {};
  function readTheme() {
    var cs = getComputedStyle(document.documentElement);
    function v(n, f) { return cs.getPropertyValue(n).trim() || f; }
    C.accent = v("--accent", "#e2ba4a");
    C.text = v("--text", "#f0f0f2");
    C.dim = v("--text-dim", "#8b8c93");
    C.grey = v("--grey-line", "#a8acb6");
    C.line = v("--line", "#222226");
    C.mono = v("--font-mono", "monospace");
  }
  readTheme();

  // ---- the simplified game ----
  var ROUNDS = 500, START = 1000, RUIN = 10;

  function rng(seed) {                       // mulberry32: small, seeded, deterministic
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function gauss(r) {
    var u = r() || 1e-9, w = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * w);
  }

  // All randomness for a path is drawn up front, before any bettor acts.
  function makePath(seed) {
    var r = rng(seed), p = 0.53 + r() * 0.08, ps = [], wins = [], sig = [], regimes = [];
    for (var t = 0; t < ROUNDS; t++) {
      if (r() < 0.006) { p = 0.43 + r() * 0.21; regimes.push(t); }   // regime jump
      p = Math.min(0.66, Math.max(0.40, p + gauss(r) * 0.004));       // drift
      ps.push(p);
      wins.push(r() < p);
      sig.push(p + gauss(r) * 0.09);                                  // noisy signal
    }
    return { p: ps, win: wins, sig: sig, regimes: regimes };
  }

  // fraction of bankroll each bettor stakes on "win" this round
  var BETTORS = [
    function oracle(path, t) { return Math.max(0, 2 * path.p[t] - 1); },             // full Kelly, true p
    function learner(path, t, st) {                                                   // half Kelly on an estimate
      st.est = st.est === undefined ? 0.5 : st.est;
      var f = Math.max(0, 2 * st.est - 1) * 0.5;
      st.est += 0.05 * (path.sig[t] - st.est);                                        // update after acting
      return f;
    },
    function fixed() { return 0.25; }                                                 // overbettor
  ];

  function play(path) {
    return BETTORS.map(function (bet) {
      var b = START, st = {}, curve = [b], ruinedAt = -1;
      for (var t = 0; t < ROUNDS; t++) {
        if (ruinedAt < 0) {
          var f = bet(path, t, st), stake = b * f;
          b += path.win[t] ? stake : -stake;
          if (b < RUIN) { ruinedAt = t + 1; b = RUIN; }
        }
        curve.push(b);
      }
      return { curve: curve, end: b, ruinedAt: ruinedAt };
    });
  }

  // ---- canvas helpers ----
  function setup(cv) {
    var W = cv.offsetWidth, H = cv.offsetHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    var g = cv.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { g: g, W: W, H: H };
  }
  function whenVisible(el, fn) {
    if (!("IntersectionObserver" in window)) { fn(); return; }
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { io.disconnect(); fn(); } });
    }, { threshold: 0.35 });
    io.observe(el);
  }
  function fmtReg(x) { return (x >= 0 ? "+" : "−") + Math.abs(x).toFixed(2); }

  // ================= #kviz: one path, three bankrolls =================
  if (kviz) (function () {
    var cv = kviz.querySelector("canvas"), btn = document.getElementById("kviz-new");
    var regEls = [0, 1, 2].map(function (i) { return document.getElementById("kviz-r" + i); });
    var seed = 20261206, path, res, raf = 0, shown = 0, ctx;
    var LO = Math.log(RUIN), HI = Math.log(1e4), TOP = 1e4;

    function compute() {
      path = makePath(seed); res = play(path);
      var mx = Math.max.apply(null, res.map(function (r) { return Math.max.apply(null, r.curve); }));
      TOP = Math.pow(10, Math.max(4, Math.ceil(Math.log10(mx * 1.05))));   // top gridline above the best curve
      HI = Math.log(TOP);
    }
    function money(b) {
      return b >= 1e9 ? "$" + b / 1e9 + "B" : b >= 1e6 ? "$" + b / 1e6 + "M" : b >= 1e3 ? "$" + b / 1e3 + "k" : "$" + b;
    }

    function draw(upTo) {
      ctx = setup(cv);
      var g = ctx.g, W = ctx.W, H = ctx.H, L = 44, R = 8, T = 10, B = 22;
      var pw = W - L - R, ph = H - T - B;
      function X(t) { return L + t / ROUNDS * pw; }
      function Y(b) { return T + (1 - (Math.log(Math.max(b, RUIN)) - LO) / (HI - LO)) * ph; }
      g.clearRect(0, 0, W, H);
      g.font = "10.5px " + C.mono; g.textBaseline = "middle";
      // grid + labels
      var stepPow = TOP > 1e7 ? 2 : 1;                        // fewer gridlines on very tall charts
      for (var b = RUIN; b <= TOP; b *= Math.pow(10, stepPow)) {
        var y = Y(b);
        g.strokeStyle = C.line; g.lineWidth = 1; g.globalAlpha = 1;
        g.beginPath(); g.moveTo(L, y); g.lineTo(W - R, y); g.stroke();
        g.fillStyle = C.dim; g.textAlign = "right";
        g.fillText(money(b), L - 6, y);
      }
      g.textAlign = "center";
      [0, 100, 200, 300, 400, 500].forEach(function (t) { g.fillText(String(t), X(t), H - 8); });
      // regime changes
      g.setLineDash([2, 4]); g.strokeStyle = C.grey; g.globalAlpha = 0.5;
      path.regimes.forEach(function (t) {
        if (t > upTo) return;
        g.beginPath(); g.moveTo(X(t), T); g.lineTo(X(t), T + ph); g.stroke();
      });
      g.globalAlpha = 1;
      // curves: fixed (back), learner, oracle (front, dashed)
      [[2, C.grey, [], 1.4], [1, C.accent, [], 2], [0, C.text, [5, 4], 1.4]].forEach(function (d) {
        var c = res[d[0]].curve;
        g.setLineDash(d[2]); g.strokeStyle = d[1]; g.lineWidth = d[3];
        g.beginPath();
        for (var t = 0; t <= upTo; t++) t ? g.lineTo(X(t), Y(c[t])) : g.moveTo(X(t), Y(c[t]));
        g.stroke();
      });
      g.setLineDash([]);
      // ruin markers
      res.forEach(function (r, i) {
        if (r.ruinedAt > 0 && r.ruinedAt <= upTo) {
          var x = X(r.ruinedAt), y = Y(RUIN);
          g.fillStyle = i === 1 ? C.accent : C.grey;
          g.beginPath(); g.arc(x, y, 3.5, 0, 6.2832); g.fill();
          g.textAlign = x > W - 120 ? "right" : "left";
          g.fillText("ruined, round " + r.ruinedAt, x + (x > W - 120 ? -8 : 8), y - 10);
        }
      });
    }

    function legend(done) {
      var o = Math.log(res[0].end);
      regEls.forEach(function (el, i) {
        if (!el) return;
        if (!done) { el.textContent = ""; return; }
        el.textContent = i === 0 ? "· regret 0" : "· regret " + fmtReg(Math.log(res[i].end) - o) + (res[i].ruinedAt > 0 ? ", ruined" : "");
      });
    }

    function animate() {
      cancelAnimationFrame(raf);
      legend(false);
      if (reduce) { shown = ROUNDS; draw(ROUNDS); legend(true); return; }
      var t0 = null, dur = 3200;
      function step(ts) {
        if (t0 === null) t0 = ts;
        var p = Math.min(1, (ts - t0) / dur);
        shown = Math.round(ease(p) * ROUNDS);
        draw(shown);
        if (p < 1) raf = requestAnimationFrame(step); else legend(true);
      }
      raf = requestAnimationFrame(step);
    }

    compute();
    draw(0);
    whenVisible(kviz, animate);
    if (btn) btn.addEventListener("click", function () { seed = (seed * 48271 + 11) % 2147483647; compute(); animate(); });
    window.addEventListener("resize", function () { if (path) draw(shown); });
  })();

  // ================= #kdist: regret over many paths =================
  if (kdist) (function () {
    var cv = kdist.querySelector("canvas"), N = 300, regs = [[], []], meds = [0, 0], prog = 0, raf = 0;
    var NAMES = ["Learns, half Kelly", "Always 25%"];

    (function compute() {
      for (var k = 0; k < N; k++) {
        var r = play(makePath(9000 + k)), o = Math.log(r[0].end);
        regs[0].push(Math.log(r[1].end) - o);
        regs[1].push(Math.log(r[2].end) - o);
      }
      meds = regs.map(function (a) {
        var s = a.slice().sort(function (x, y) { return x - y; });
        return (s[N / 2 - 1] + s[N / 2]) / 2;
      });
    })();

    var MIN = Math.floor(Math.min.apply(null, regs[0].concat(regs[1]))), MAX = 1;

    function draw() {
      var ctx = setup(cv), g = ctx.g, W = ctx.W, H = ctx.H, L = 120, R = 14, T = 16, B = 26;
      var pw = W - L - R, rowH = (H - T - B) / 2;
      function X(v) { return L + (v - MIN) / (MAX - MIN) * pw; }
      g.clearRect(0, 0, W, H);
      g.font = "10.5px " + C.mono; g.textBaseline = "middle";
      // axis
      g.fillStyle = C.dim; g.textAlign = "center";
      var tick = Math.max(1, Math.round((MAX - MIN) / 6));
      for (var v = 0; v >= MIN; v -= tick) g.fillText(v === 0 ? "0" : "−" + Math.abs(v), X(v), H - 9);
      g.strokeStyle = C.line; g.beginPath(); g.moveTo(X(0), T - 6); g.lineTo(X(0), H - B + 4); g.stroke();
      g.fillText("0 = as good as the oracle", Math.min(X(0), W - 80), T - 8 < 6 ? 6 : T - 8);
      var shownN = Math.round(prog * N);
      regs.forEach(function (a, row) {
        var cy = T + rowH * row + rowH / 2, col = row === 0 ? C.accent : C.grey;
        g.fillStyle = C.text; g.textAlign = "left";
        g.fillText(NAMES[row], 0, cy);
        g.fillStyle = col; g.globalAlpha = 0.45;
        for (var i = 0; i < shownN; i++) {
          var jitter = (((i * 7919) % 97) / 97 - 0.5) * rowH * 0.55;
          g.beginPath(); g.arc(X(a[i]), cy + jitter, 2.2, 0, 6.2832); g.fill();
        }
        g.globalAlpha = 1;
        if (prog >= 1) {
          var mx = X(meds[row]);
          g.strokeStyle = C.text; g.lineWidth = 2;
          g.beginPath(); g.moveTo(mx, cy - rowH * 0.36); g.lineTo(mx, cy + rowH * 0.36); g.stroke();
          var lab = "median " + fmtReg(meds[row]), right = mx + 6 + g.measureText(lab).width < W - 4;
          g.fillStyle = C.text; g.textAlign = right ? "left" : "right";
          g.fillText(lab, right ? mx + 6 : mx - 6, cy - rowH * 0.36);
        }
      });
    }

    function animate() {
      if (reduce) { prog = 1; draw(); return; }
      var t0 = null, dur = 1800;
      function step(ts) {
        if (t0 === null) t0 = ts;
        var p = Math.min(1, (ts - t0) / dur);
        prog = ease(p); if (p >= 1) prog = 1;
        draw();
        if (p < 1) raf = requestAnimationFrame(step);
      }
      raf = requestAnimationFrame(step);
    }

    draw();
    whenVisible(kdist, animate);
    window.addEventListener("resize", draw);
  })();
})();
