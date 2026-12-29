// scene-deposits.js: the four scenes of the deposit pass-through page.
//   dp-history   Euribor and savings rates since 2000, with a month scrubber
//   dp-forecast  actual savings rate vs a model's dynamic forecast, 2022 on
//   dp-rule      a fixed-beta rule the reader sets, scored live against the models
//   dp-nii       the forecast error added up in EUR on a stylised EUR 100bn book
// Country, training window and model are shared between scenes. All numbers come from
// js/data-deposits.js; only the fixed-beta rule and the running NII are computed here.

(function () {
  "use strict";

  var D = window.OPARLI_DEPOSITS;
  if (!D) return;
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var ease = window.OPARLI_EASE || function (p) { return 1 - Math.pow(1 - p, 3); };
  var RGB = window.OPARLI_RGB || function (n, f) { return f; };
  var C = {
    accent: RGB("--accent", "42,95,143"), text: RGB("--text", "13,15,19"),
    grey: RGB("--grey-line", "154,163,174"), dim: RGB("--text-dim", "92,99,109"),
    line: RGB("--line", "205,210,217"), sell: RGB("--sell", "180,83,58"),
    baby: RGB("--baby", "169,207,238")
  };
  var MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
  var N = D.test.eur.length;                       // 55 test months from 2022-01
  var HIST0 = 2000, TEST0 = 264;                   // index of 2022-01 in the history series
  var EUR_PER_PP = 1000 / 12;                      // EUR m per month per pp on EUR 100bn

  function month(y0, i) { return MONTHS[i % 12] + " " + (y0 + Math.floor(i / 12)); }
  function minus(s) { return s.replace("-", "\u2212"); }
  function pct(v) { return v === null ? "no data" : minus(v.toFixed(2)) + "%"; }
  function signed(v, d) { return (v >= 0 ? "+" : "\u2212") + Math.abs(v).toFixed(d); }
  function q(root, name) { return root.querySelector('[data-out="' + name + '"]'); }
  function set(el, t) { if (el.textContent !== t) el.textContent = t; }

  // ---------------------------------------------------------------- canvas helpers
  function Chart(cv, pad, onsize) {
    var g = cv.getContext("2d"), self = this;
    this.g = g; this.cv = cv; this.pad = pad;
    this.size = function () {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      self.W = cv.offsetWidth; self.H = cv.offsetHeight;
      cv.width = Math.round(self.W * dpr); cv.height = Math.round(self.H * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    this.size();
    var raf = 0;
    window.addEventListener("resize", function () {
      if (!raf) raf = requestAnimationFrame(function () { raf = 0; self.size(); onsize(); });
    });
    // labels are drawn on the canvas, so repaint once the web font is in
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { onsize(); });
  }
  Chart.prototype.scale = function (n, lo, hi) {
    var p = this.pad; this.n = n; this.lo = lo; this.hi = hi;
    this.x0 = p.l; this.x1 = this.W - p.r; this.y0 = p.t; this.y1 = this.H - p.b;
  };
  Chart.prototype.x = function (i) { return this.x0 + (this.x1 - this.x0) * i / (this.n - 1); };
  Chart.prototype.y = function (v) { return this.y1 - (this.y1 - this.y0) * (v - this.lo) / (this.hi - this.lo); };
  Chart.prototype.index = function (px) {
    var i = Math.round((px - this.x0) / (this.x1 - this.x0) * (this.n - 1));
    return Math.max(0, Math.min(this.n - 1, i));
  };
  Chart.prototype.text = function (s, x, y, align, rgb) {
    var g = this.g;
    g.font = '11px "IBM Plex Mono", ui-monospace, monospace';
    g.fillStyle = "rgb(" + (rgb || C.dim) + ")"; g.textAlign = align || "left"; g.textBaseline = "middle";
    g.fillText(s, x, y);
  };
  Chart.prototype.grid = function (ticks, fmt) {
    var g = this.g, self = this;
    ticks.forEach(function (v) {
      var y = Math.round(self.y(v)) + 0.5;
      g.strokeStyle = "rgb(" + C.line + ")"; g.lineWidth = 1; g.globalAlpha = v === 0 ? 1 : 0.6;
      g.beginPath(); g.moveTo(self.x0, y); g.lineTo(self.x1, y); g.stroke(); g.globalAlpha = 1;
      self.text(fmt(v), self.x0 - 8, y, "right");
    });
  };
  Chart.prototype.years = function (y0, every) {
    for (var i = 0; i < this.n; i += 12 * every) this.text(String(y0 + i / 12), this.x(i), this.H - 9, i ? "center" : "left");
  };
  // path through s up to the fractional index `end`; gaps (null) break the line
  Chart.prototype.trace = function (s, end) {
    var g = this.g, pen = false, last = Math.floor(end);
    for (var i = 0; i <= last; i++) {
      if (s[i] === null) { pen = false; continue; }
      if (pen) g.lineTo(this.x(i), this.y(s[i])); else g.moveTo(this.x(i), this.y(s[i]));
      pen = true;
    }
    if (pen && last < s.length - 1 && s[last + 1] !== null) g.lineTo(this.x(end), this.y(at(s, end)));
  };
  Chart.prototype.line = function (s, end, rgb, width, dash) {
    var g = this.g;
    g.strokeStyle = "rgb(" + rgb + ")"; g.lineWidth = width; g.lineJoin = "round"; g.setLineDash(dash || []);
    g.beginPath(); this.trace(s, end); g.stroke(); g.setLineDash([]);
  };
  Chart.prototype.dot = function (i, v, rgb) {
    if (v === null) return;
    var g = this.g;
    g.fillStyle = "rgb(" + rgb + ")"; g.beginPath(); g.arc(this.x(i), this.y(v), 4, 0, 6.2832); g.fill();
  };
  Chart.prototype.cursor = function (i) {
    var g = this.g, x = this.x(i);
    g.strokeStyle = "rgba(" + C.dim + ",0.55)"; g.lineWidth = 1;
    g.beginPath(); g.moveTo(x, this.y0); g.lineTo(x, this.y1); g.stroke();
  };

  function at(s, t) {
    var i = Math.floor(t), f = t - i;
    return f && i < s.length - 1 ? s[i] + (s[i + 1] - s[i]) * f : s[i];
  }
  function mix(a, b, p) { return a.map(function (v, i) { return v + (b[i] - v) * p; }); }

  // one running tween per scene; a new one replaces the old
  function Tween() { this.raf = 0; }
  Tween.prototype.run = function (ms, fn, linear) {
    cancelAnimationFrame(this.raf);
    if (reduce) { fn(1); return; }
    var t0 = 0, self = this;
    this.raf = requestAnimationFrame(function step(ts) {
      if (!t0) t0 = ts;
      var p = Math.min(1, (ts - t0) / ms);
      fn(linear ? p : ease(p));
      if (p < 1) self.raf = requestAnimationFrame(step);
    });
  };
  Tween.prototype.stop = function () { cancelAnimationFrame(this.raf); };

  function onSeen(el, fn) {
    if (reduce || !("IntersectionObserver" in window)) { fn(); return; }
    var io = new IntersectionObserver(function (e) {
      if (e[0].isIntersecting) { io.disconnect(); fn(); }
    }, { threshold: 0.35 });
    io.observe(el);
  }

  // scrub by slider (keyboard too) or by moving over the chart
  function scrubber(chart, input, fn) {
    input.addEventListener("input", function () { fn(+input.value); });
    function move(e) {
      var i = chart.index(e.clientX - chart.cv.getBoundingClientRect().left);
      input.value = i; fn(i);
    }
    chart.cv.addEventListener("pointerdown", move);
    chart.cv.addEventListener("pointermove", move);
  }

  // ---------------------------------------------------------------- shared choice
  var pick = { country: "NL", window: "2013", model: "linear" };
  var listeners = [];
  var buttons = [].slice.call(document.querySelectorAll("[data-dp]"));
  function syncButtons() {
    buttons.forEach(function (b) {
      var on = pick[b.getAttribute("data-dp")] === b.getAttribute("data-v");
      b.classList.toggle("is-active", on); b.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }
  buttons.forEach(function (b) {
    b.addEventListener("click", function () {
      var k = b.getAttribute("data-dp"), v = b.getAttribute("data-v");
      if (pick[k] === v) return;
      pick[k] = v; syncButtons();
      listeners.forEach(function (fn) { fn(k); });
    });
  });
  syncButtons();
  function fc() { return D[pick.country].fc[pick.window][pick.model]; }

  // ---------------------------------------------------------------- 1. history
  (function () {
    var root = document.getElementById("dp-history");
    if (!root) return;
    var H = D.hist, n = H.eur.length, end = 0, cur = n - 1, tw = new Tween();
    var input = root.querySelector("input");
    var ch = new Chart(root.querySelector("canvas"), { l: 38, r: 10, t: 24, b: 24 }, draw);
    function draw() {
      ch.scale(n, -1, 6);
      var g = ch.g; g.clearRect(0, 0, ch.W, ch.H);
      g.fillStyle = "rgba(" + C.baby + ",0.32)";
      g.fillRect(ch.x(TEST0), ch.y0, ch.x1 - ch.x(TEST0), ch.y1 - ch.y0);
      ch.text("test", ch.x(TEST0) + 6, 12, "left", C.accent);
      ch.grid([0, 2, 4, 6], function (v) { return v + "%"; });
      ch.years(HIST0, ch.W < 480 ? 10 : 5);
      ch.line(H.eur, end, C.grey, 1.6, [4, 3]);
      ch.line(H.nl, end, C.text, 2);
      ch.line(H.be, end, C.accent, 2);
      if (end >= n - 1) {
        ch.cursor(cur);
        ch.dot(cur, H.eur[cur], C.grey); ch.dot(cur, H.nl[cur], C.text); ch.dot(cur, H.be[cur], C.accent);
      }
    }
    function read(i) {
      set(q(root, "date"), month(HIST0, i));
      set(q(root, "eur"), pct(H.eur[i])); set(q(root, "nl"), pct(H.nl[i])); set(q(root, "be"), pct(H.be[i]));
      input.setAttribute("aria-valuetext", month(HIST0, i));
    }
    read(cur); draw();
    scrubber(ch, input, function (i) { tw.stop(); end = n - 1; cur = i; read(i); draw(); });
    onSeen(root, function () { tw.run(2600, function (p) { end = (n - 1) * p; draw(); }); });
  })();

  // ---------------------------------------------------------------- 2. forecast
  var ABOUT = {
    linear: "The industry standard: follows 3M Euribor directly.",
    ma60: "Follows a 5-year average of Euribor, so it reacts slowly.",
    asym: "Lets rates correct faster in one direction than in the other.",
    asymma: "Combines the 5-year average with asymmetric correction."
  };
  (function () {
    var root = document.getElementById("dp-forecast");
    if (!root) return;
    var input = root.querySelector("input"), tw = new Tween();
    var act = D[pick.country].actual.slice(), pred = fc().p.slice(), hi = top(), end = 0, cur = N - 1;
    var ch = new Chart(root.querySelector("canvas"), { l: 38, r: 10, t: 12, b: 24 }, draw);

    function top() { return pick.country === "NL" ? 3 : 2; }
    function draw() {
      ch.scale(N, -0.4, hi);
      var g = ch.g; g.clearRect(0, 0, ch.W, ch.H);
      // the gap between forecast and reality
      var last = Math.floor(end), i;
      g.fillStyle = "rgba(" + C.baby + ",0.45)"; g.beginPath();
      ch.trace(act, end);
      g.lineTo(ch.x(end), ch.y(at(pred, end)));
      for (i = last; i >= 0; i--) g.lineTo(ch.x(i), ch.y(pred[i]));
      g.closePath(); g.fill();
      ch.grid(hi > 2.5 ? [0, 1, 2, 3] : [0, 0.5, 1, 1.5, 2], function (v) { return v + "%"; });
      ch.years(2022, 1);
      ch.line(act, end, C.text, 2.2);
      ch.line(pred, end, C.accent, 2.2);
      if (end >= N - 1) { ch.cursor(cur); ch.dot(cur, act[cur], C.text); ch.dot(cur, pred[cur], C.accent); }
      else { ch.dot(end, at(act, end), C.text); ch.dot(end, at(pred, end), C.accent); }
    }
    function read(i) {
      var a = D[pick.country].actual[i], p = fc().p[i];
      set(q(root, "date"), month(2022, i));
      set(q(root, "actual"), pct(a)); set(q(root, "pred"), pct(p)); set(q(root, "gap"), signed(p - a, 2) + " pp");
      input.setAttribute("aria-valuetext", month(2022, i));
    }
    function note() {
      var f = fc(), c = D[pick.country].fc, other = pick.window === "2013" ? "2021" : "2013";
      set(q(root, "rmse"), f.rmse.toFixed(2) + " pp");
      var dir = Math.abs(f.bias) < 0.1 ? "On average it is close: too high and too low roughly cancel out."
        : "On average it is " + Math.abs(f.bias).toFixed(2) + " percentage points too " + (f.bias > 0 ? "high." : "low.");
      set(q(root, "note"), ABOUT[pick.model] + " " + dir + " Trained to " + other +
        " instead, its error is " + c[other][pick.model].rmse.toFixed(2) + " pp.");
    }
    function play() {
      act = D[pick.country].actual.slice(); pred = fc().p.slice(); hi = top();
      cur = N - 1; input.value = cur; end = 0;
      tw.run(3200, function (p) { end = (N - 1) * p; read(Math.round(end)); draw(); }, true);
    }
    listeners.push(function () {
      var a0 = act.slice(), p0 = pred.slice(), h0 = hi, a1 = D[pick.country].actual, p1 = fc().p, h1 = top();
      end = N - 1; note(); read(cur);
      tw.run(700, function (p) { act = mix(a0, a1, p); pred = mix(p0, p1, p); hi = h0 + (h1 - h0) * p; draw(); });
    });
    root.querySelector("[data-replay]").addEventListener("click", play);
    scrubber(ch, input, function (i) {
      tw.stop(); act = D[pick.country].actual.slice(); pred = fc().p.slice(); hi = top();
      end = N - 1; cur = i; read(i); draw();
    });
    note(); read(cur); draw();
    onSeen(root, play);
  })();

  // ---------------------------------------------------------------- 3. one-number rule
  (function () {
    var root = document.getElementById("dp-rule");
    if (!root) return;
    var input = root.querySelector("input"), tw = new Tween(), beta = +input.value;
    var act = D[pick.country].actual.slice(), d0 = D[pick.country].d0, hi = 3.2;
    var ch = new Chart(root.querySelector(".sviz__canvas"), { l: 38, r: 10, t: 12, b: 24 }, draw);
    var st = new Chart(root.querySelector(".dp__strip"), { l: 12, r: 12, t: 0, b: 0 }, draw);

    function rule(b) { return D.test.eur.map(function (m) { return d0 + b * (m - D.test.eur0); }); }
    function rmse(s) {
      var a = D[pick.country].actual, t = 0;
      s.forEach(function (v, i) { t += (v - a[i]) * (v - a[i]); });
      return Math.sqrt(t / N);
    }
    function draw() {
      var r = rule(beta);
      ch.scale(N, -0.4, hi);
      ch.g.clearRect(0, 0, ch.W, ch.H);
      ch.grid([0, 1, 2, 3], function (v) { return v + "%"; });
      ch.years(2022, 1);
      ch.line(act, N - 1, C.text, 2.2);
      ch.line(r, N - 1, C.accent, 2.2);

      // strip: every model's error on one axis, with the reader's rule among them
      var specs = D[pick.country].specs, err = rmse(r), g = st.g, y = 40, max = 1.7;
      function sx(v) { return 12 + (st.W - 24) * Math.min(v, max) / max; }
      g.clearRect(0, 0, st.W, st.H);
      g.strokeStyle = "rgb(" + C.line + ")"; g.lineWidth = 1;
      g.beginPath(); g.moveTo(12, y + 0.5); g.lineTo(st.W - 12, y + 0.5); g.stroke();
      specs.forEach(function (v) {
        g.globalAlpha = 0.8; g.fillStyle = "rgb(" + (v > err ? C.baby : C.grey) + ")";
        g.strokeStyle = "rgb(" + C.dim + ")";
        g.beginPath(); g.arc(sx(v), y, 6, 0, 6.2832); g.fill(); g.stroke();
      });
      g.globalAlpha = 1; g.strokeStyle = "rgb(" + C.accent + ")"; g.lineWidth = 3;
      g.beginPath(); g.moveTo(sx(err), y - 14); g.lineTo(sx(err), y + 14); g.stroke();
      st.text("your rule", Math.max(44, Math.min(st.W - 44, sx(err))), 14, "center", C.accent);
      st.text("0 pp error", 12, 66, "left"); st.text("each dot is a model", st.W - 12, 66, "right");
    }
    function read() {
      var c = D[pick.country], err = rmse(rule(beta)), n = c.specs.length;
      var beaten = c.specs.filter(function (v) { return v > err; }).length;
      set(q(root, "beta"), beta.toFixed(2)); set(q(root, "rmse"), err.toFixed(2) + " pp");
      set(q(root, "beaten"), beaten + " of " + n);
      set(q(root, "note"),
        (beaten === n ? "You beat every model with one number. "
          : beaten === 0 ? "Every model does better than this. Try a different share. "
          : "One number, and " + beaten + " of the " + n + " models do worse. ") +
        (pick.country === "NL" ? "Fitted up to 2021, the Dutch linear model put β at " : "Fitted up to 2021, the Belgian linear model put β at ") +
        c.beta["2021"].toFixed(2) + ".");
    }
    input.addEventListener("input", function () { tw.stop(); settle(); beta = +input.value; read(); draw(); });
    function settle() { act = D[pick.country].actual.slice(); d0 = D[pick.country].d0; }
    listeners.push(function (k) {
      if (k !== "country") return;
      var a0 = act.slice(), e0 = d0, c = D[pick.country];
      d0 = c.d0; read(); d0 = e0;
      tw.run(700, function (p) { act = mix(a0, c.actual, p); d0 = e0 + (c.d0 - e0) * p; draw(); });
    });
    read(); draw();
    onSeen(root, function () {                     // sweep once so the slider explains itself
      if (reduce) return;
      var b1 = +input.value;
      tw.run(1800, function (p) { beta = Math.round((0.10 + (b1 - 0.10) * p) * 100) / 100; input.value = beta; read(); draw(); });
    });
  })();

  // ---------------------------------------------------------------- 4. NII
  (function () {
    var root = document.getElementById("dp-nii");
    if (!root) return;
    var tw = new Tween(), box = root.querySelector(".dp__money");
    function cumulative() {
      var a = D[pick.country].actual, t = 0;
      return fc().p.map(function (v, i) { t += EUR_PER_PP * (v - a[i]) / 1000; return t; });   // EUR bn
    }
    var s = cumulative(), end = 0;
    var ch = new Chart(root.querySelector("canvas"), { l: 46, r: 10, t: 14, b: 24 }, draw);
    function draw() {
      ch.scale(N, -4, 4);
      var g = ch.g, i, v = at(s, end); g.clearRect(0, 0, ch.W, ch.H);
      ch.grid([-4, -2, 0, 2, 4], function (t) { return (t > 0 ? "+" : t < 0 ? "\u2212" : "") + Math.abs(t) + "bn"; });
      ch.years(2022, 1);
      // fill above and below zero in their own colour
      [[C.accent, ch.y0, ch.y(0)], [C.sell, ch.y(0), ch.y1]].forEach(function (h) {
        g.save(); g.beginPath(); g.rect(0, h[1], ch.W, h[2] - h[1]); g.clip();
        g.fillStyle = "rgba(" + h[0] + ",0.18)"; g.beginPath(); g.moveTo(ch.x(0), ch.y(0));
        for (i = 0; i <= Math.floor(end); i++) g.lineTo(ch.x(i), ch.y(s[i]));
        g.lineTo(ch.x(end), ch.y(v)); g.lineTo(ch.x(end), ch.y(0)); g.closePath(); g.fill();
        ch.line(s, end, h[0], 2.4);
        g.restore();
      });
      ch.dot(end, v, v < 0 ? C.sell : C.accent);
      set(q(root, "money"), (v < 0 ? "\u2212" : "+") + "EUR " + Math.abs(v).toFixed(1) + "bn");
      set(q(root, "moneylabel"), "against plan, Jan 2022 to " + month(2022, Math.round(end)));
      box.classList.toggle("is-neg", v < 0);
    }
    function note() {
      var t = fc().nii;
      set(q(root, "note"), Math.abs(t) < 250
        ? "Close to plan in total, but look at the path: good and bad years cancel out, and a bank reports every year."
        : t > 0 ? "The model planned to pay savers more than banks really did, so income came in above plan. A nice surprise, but still a wrong plan."
          : "The model planned to pay savers less than banks really did, so income came in below plan.");
    }
    function play() {
      s = cumulative(); end = 0;
      tw.run(2800, function (p) { end = (N - 1) * p; draw(); }, true);
    }
    listeners.push(function () {
      var s0 = s.slice(), s1 = cumulative(); end = N - 1; note();
      tw.run(700, function (p) { s = mix(s0, s1, p); draw(); });
    });
    root.querySelector("[data-replay]").addEventListener("click", play);
    note(); draw();
    onSeen(root, play);
  })();
})();
