// motion.js: scroll reveals, count-ups and smooth scrolling for the front page.
//
// Every effect has a switch: a word in <html data-fx="..."> in index.html. Remove the
// word and the effect is gone (CSS and JS both read it):
//   hero    hero headline reveal (CSS only, style.css "MOTION: hero")
//   reveal  fade + slide-up of section labels, cards, rows, about, contact (here)
//   lines   research row hairlines drawing in left to right (here + CSS)
//   count   numbers in the text counting up when they scroll into view (here)
//   hover   project card lift + border light on hover (CSS only)
//   glow    very soft cursor-following glow inside project cards (here + CSS)
//   smooth  Lenis smooth scrolling, desktop mouse/trackpad only (here)
//
// Nothing is hidden unless <html> has the "anim" class, set by the inline script in
// <head> only when motion is allowed; that script also drops the class if GSAP has
// not loaded within 3 s, so the page can never get stuck invisible.

(function () {
  "use strict";

  var root = document.documentElement;
  var fx = (root.getAttribute("data-fx") || "").split(/\s+/);
  function on(name) { return fx.indexOf(name) !== -1; }

  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  var small = window.matchMedia("(max-width: 640px)").matches;
  var ease = window.OPARLI_EASE;

  // Cursor glow needs no GSAP and no scroll work, so it is wired first.
  if (on("glow") && finePointer && !reduce) {
    [].forEach.call(document.querySelectorAll(".card"), function (card) {
      var frame = 0, x = 0, y = 0;
      card.addEventListener("pointermove", function (e) {
        var r = card.getBoundingClientRect();
        x = e.clientX - r.left; y = e.clientY - r.top;
        if (!frame) frame = requestAnimationFrame(function () {
          frame = 0;
          card.style.setProperty("--mx", x + "px");
          card.style.setProperty("--my", y + "px");
        });
      });
    });
  }

  if (reduce || !root.classList.contains("anim") || !window.gsap || !window.ScrollTrigger) return;

  var gsap = window.gsap, ST = window.ScrollTrigger;
  gsap.registerPlugin(ST);
  gsap.defaults({ ease: ease, duration: 0.8 });

  // ---- smooth scrolling (Lenis), desktop pointer only; touch keeps native scroll ----
  if (on("smooth") && finePointer && window.Lenis) {
    var lenis = new window.Lenis({ lerp: 0.1, wheelMultiplier: 1 });
    lenis.on("scroll", ST.update);
    gsap.ticker.add(function (t) { lenis.raf(t * 1000); });
    gsap.ticker.lagSmoothing(0);

    document.addEventListener("click", function (e) {
      var a = e.target.closest && e.target.closest('a[href^="#"]');
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
      var id = a.getAttribute("href").slice(1);
      var target = id === "top" ? 0 : document.getElementById(id);
      if (target === null) return;
      e.preventDefault();
      // sections carry scroll-margin-top for the nav, and Lenis honours it: no extra offset
      lenis.scrollTo(target, { duration: 0.9, easing: ease });
      history.pushState(null, "", "#" + id);
    });
  }

  // ---- reveals: one batch per group so siblings stagger as they arrive ----
  var DIST = small ? 16 : 24;
  // clamp(): elements near the page bottom (contact) could otherwise have a start point
  // past the end of the scroll, and would never reveal
  var START = "clamp(top 88%)";

  function reveal(selector, stagger) {
    var els = gsap.utils.toArray(selector);
    if (!els.length) return;
    gsap.set(els, { opacity: 0, y: DIST });
    ST.batch(els, {
      start: START,
      once: true,
      onEnter: function (batch) {
        gsap.to(batch, {
          opacity: 1, y: 0, stagger: stagger,
          clearProps: "opacity,transform",            // hand transform back to CSS (card hover)
          onStart: function () { batch.forEach(function (el) { el.classList.add("is-in"); }); },   // starts row lines
          onComplete: function () { batch.forEach(function (el) { el.classList.add("is-done"); }); }
        });
      }
    });
  }

  if (on("reveal")) {
    reveal(".section .eyebrow", 0);
    reveal(".section__title", 0);
    reveal(".card", 0.08);
    reveal(".row", 0.08);
    reveal(".about__text > p, .about__photo", 0.08);
    reveal(".contact__links > a", 0.06);
  } else if (on("lines")) {
    // lines without reveal: draw each row's hairline as the row arrives
    gsap.utils.toArray(".row").forEach(function (row) {
      ST.create({ trigger: row, start: START, once: true, onEnter: function () { row.classList.add("is-in"); } });
    });
  }

  // ---- count-ups: the real number is in the HTML; it is zeroed only here, only for
  //      numbers still below the fold, and its width is pinned so the line never reflows ----
  if (on("count")) {
    gsap.utils.toArray("[data-count]").forEach(function (el) {
      var target = parseFloat(el.getAttribute("data-count"));
      var dec = parseInt(el.getAttribute("data-decimals") || "0", 10);
      if (isNaN(target) || el.getBoundingClientRect().top < window.innerHeight) return;
      function fmt(v) {
        return v.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
      }
      el.style.width = el.getBoundingClientRect().width + "px";
      el.textContent = fmt(0);
      var state = { v: 0 };
      ST.create({
        trigger: el, start: "clamp(top 85%)", once: true,
        onEnter: function () {
          gsap.to(state, {
            v: target, duration: 0.9, delay: 0.15,
            onUpdate: function () { el.textContent = fmt(state.v); },
            onComplete: function () { el.textContent = fmt(target); el.style.width = ""; }
          });
        }
      });
    });
  }

  // fonts change line heights after load; re-measure trigger positions once they are in
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { ST.refresh(); });
})();
