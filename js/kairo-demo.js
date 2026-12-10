// kairo-demo.js: the demo video on the Kairo case page. Plays (muted) while it is on
// screen and pauses when it leaves; with reduced motion it never starts by itself.
// The chapter buttons jump to a part of the recording and mark the part now playing.

(function () {
  "use strict";

  var video = document.getElementById("kairo-video");
  var toggle = document.getElementById("kairo-toggle");
  var group = document.getElementById("kairo-chapters");
  if (!video || !toggle || !group) return;

  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var buttons = [].slice.call(group.querySelectorAll("[data-t]"));
  var marks = buttons.map(function (b) { return parseFloat(b.getAttribute("data-t")) || 0; });
  var userPaused = false;

  function setLabel() {
    var playing = !video.paused;
    toggle.textContent = playing ? "Pause" : "Play";
    toggle.setAttribute("aria-pressed", playing ? "true" : "false");
  }

  function play() {
    var p = video.play();
    if (p && p.catch) p.catch(function () { setLabel(); });
  }

  toggle.addEventListener("click", function () {
    if (video.paused) { userPaused = false; play(); }
    else { userPaused = true; video.pause(); }
  });
  video.addEventListener("click", function () { toggle.click(); });
  video.addEventListener("play", setLabel);
  video.addEventListener("pause", setLabel);

  buttons.forEach(function (b, i) {
    b.addEventListener("click", function () {
      video.currentTime = marks[i];
      userPaused = false;
      play();
    });
  });

  video.addEventListener("timeupdate", function () {
    var t = video.currentTime, cur = 0;
    for (var i = 0; i < marks.length; i++) if (t >= marks[i] - 0.05) cur = i;
    buttons.forEach(function (b, i) { b.setAttribute("aria-pressed", i === cur ? "true" : "false"); });
  });

  if (!reduce && "IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting && e.intersectionRatio >= 0.5) { if (!userPaused) play(); }
        else if (!video.paused) video.pause();
      });
    }, { threshold: [0, 0.5] }).observe(video);
  }

  setLabel();
})();
