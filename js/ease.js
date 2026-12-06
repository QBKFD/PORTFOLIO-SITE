// ease.js: the site's one easing curve, cubic-bezier(0.22, 1, 0.36, 1), as a JS
// function for tweens that CSS cannot run (GSAP reveals, count-ups, Lenis jumps).
// The CSS side is the --ease custom property in style.css; keep the two in step.

(function () {
  "use strict";

  function bezier(x1, y1, x2, y2) {
    function a(p1, p2) { return 1 - 3 * p2 + 3 * p1; }
    function b(p1, p2) { return 3 * p2 - 6 * p1; }
    function c(p1) { return 3 * p1; }
    function at(t, p1, p2) { return ((a(p1, p2) * t + b(p1, p2)) * t + c(p1)) * t; }
    function slope(t, p1, p2) { return 3 * a(p1, p2) * t * t + 2 * b(p1, p2) * t + c(p1); }
    return function (x) {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      var t = x;                                   // Newton-Raphson on x(t) = x
      for (var i = 0; i < 8; i++) {
        var s = slope(t, x1, x2);
        if (Math.abs(s) < 1e-6) break;
        t -= (at(t, x1, x2) - x) / s;
      }
      return at(t, y1, y2);
    };
  }

  window.OPARLI_EASE = bezier(0.22, 1, 0.36, 1);

  // OPARLI_RGB("--accent", "226,186,74") -> "r,g,b" from a CSS custom property, so canvas
  // scenes follow the theme. Accepts #rgb, #rrggbb and rgb()/rgba(); falls back otherwise.
  window.OPARLI_RGB = function (name, fallback) {
    var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    var m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v);
    if (m) {
      var h = m[1].length === 3 ? m[1].replace(/./g, "$&$&") : m[1];
      return [0, 2, 4].map(function (i) { return parseInt(h.substr(i, 2), 16); }).join(",");
    }
    m = /rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(v);
    return m ? m[1] + "," + m[2] + "," + m[3] : fallback;
  };
})();
