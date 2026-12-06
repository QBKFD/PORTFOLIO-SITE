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
})();
