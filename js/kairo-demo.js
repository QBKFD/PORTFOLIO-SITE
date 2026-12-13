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

  // Jump to a chapter. A position set before the browser knows the video's length is
  // silently dropped (Safari above all), which left the demo stuck on the first scene.
  // So: wait for metadata, then seek, and check after the seek that it landed.
  var pending = null, tries = 0;
  function markActive(i) {
    buttons.forEach(function (b, k) { b.setAttribute("aria-pressed", k === i ? "true" : "false"); });
  }
  function seekNow() {
    if (pending === null) return;
    if (video.readyState < 1) { video.load(); return; }        // metadata still missing
    try { video.currentTime = pending; } catch (e) { return; }  // retried on loadedmetadata
  }
  function seekTo(i) {
    pending = marks[i]; tries = 0; userPaused = false;
    markActive(i);
    seekNow();
    play();
  }
  video.addEventListener("loadedmetadata", seekNow);

  // Seeking needs the server to answer byte-range requests; when a host or cache doesn't,
  // every jump falls back to the start. So fetch the file once and play it from memory,
  // where seeking always works, keeping the current position and play state.
  if (window.fetch && window.URL && URL.createObjectURL) {
    fetch(video.currentSrc || video.src).then(function (r) {
      if (!r.ok) throw new Error("http " + r.status);
      return r.blob();
    }).then(function (blob) {
      var at = pending !== null ? pending : video.currentTime;
      var wasPlaying = !video.paused;
      video.src = URL.createObjectURL(blob);
      pending = at > 0.05 ? at : pending;
      video.load();
      if (wasPlaying) play();
    }).catch(function () { /* keep streaming from the server */ });
  }
  video.addEventListener("seeked", function () {
    if (pending === null) return;
    if (Math.abs(video.currentTime - pending) < 1.5 || tries >= 3) { pending = null; return; }
    tries += 1;                                                 // landed elsewhere: try again
    setTimeout(seekNow, 150);
  });
  video.addEventListener("canplay", function () {
    if (pending !== null && Math.abs(video.currentTime - pending) >= 1.5) seekNow();
  });

  buttons.forEach(function (b, i) {
    b.addEventListener("click", function () { seekTo(i); });
  });

  video.addEventListener("timeupdate", function () {
    if (pending !== null) return;                               // don't flicker mid-jump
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
