// scene-rbc.js: a short, scripted Reconnaissance Blind Chess sequence for the Quant
// Competitions page. Left: the true board. Right: what White's bot knows (its own
// pieces, what its last sense revealed, and stale memories drawn faded). A 3x3 sense
// window slides over the right board. Steps auto-advance while visible; reduced motion
// turns auto-play off and leaves the "Next step" button.

(function () {
  "use strict";

  var root = document.getElementById("bviz");
  if (!root) return;
  var trueEl = document.getElementById("bviz-true");
  var viewEl = document.getElementById("bviz-view");
  var win = viewEl.querySelector(".bviz__window");
  var stepEl = document.getElementById("bviz-step");
  var noteEl = document.getElementById("bviz-note");
  var nextBtn = document.getElementById("bviz-next");
  var playBtn = document.getElementById("bviz-play");
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // solid glyphs for both sides (colour tells them apart); U+FE0E keeps them as text, not emoji
  var GLYPH = { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
  var FILES = "abcdefgh";

  function start() {
    var b = {}, back = "rnbqkbnr";
    for (var i = 0; i < 8; i++) {
      b[FILES[i] + "1"] = back[i].toUpperCase(); b[FILES[i] + "2"] = "P";
      b[FILES[i] + "8"] = back[i]; b[FILES[i] + "7"] = "p";
    }
    return b;
  }
  function clone(o) { var c = {}; for (var k in o) c[k] = o[k]; return c; }
  function mv(b, from, to) { b = clone(b); b[to] = b[from]; delete b[from]; return b; }
  function isWhite(pc) { return pc === pc.toUpperCase(); }
  function whiteOnly(b) { var v = {}; for (var k in b) if (isWhite(b[k])) v[k] = { pc: b[k] }; return v; }
  function windowSquares(c) {
    var f = FILES.indexOf(c[0]), r = +c[1], out = [];
    for (var df = -1; df <= 1; df++) for (var dr = -1; dr <= 1; dr++) out.push(FILES[f + df] + (r + dr));
    return out;
  }

  // ---- the script: each step = true board, White's knowledge, sense window, text ----
  var steps = [], T = start(), V = whiteOnly(T);
  function push(label, note, sense, fresh) {
    steps.push({ T: clone(T), V: JSON.parse(JSON.stringify(V)), sense: sense, fresh: fresh || [], label: label, note: note });
  }
  function ghostBlack() { for (var k in V) if (!isWhite(V[k].pc)) V[k].ghost = true; }
  function sense(c) {
    windowSquares(c).forEach(function (sq) {
      if (T[sq]) V[sq] = { pc: T[sq] }; else delete V[sq];
    });
  }

  push("START", "White sees its own pieces and nothing else. The hatched squares are unknown.", null);
  sense("e7");
  push("TURN 1 · SENSE", "White reveals one 3×3 window, here around e7, and sees six black pieces.", "e7", ["d7", "e7", "f7", "d8", "e8", "f8"]);
  T = mv(T, "e2", "e4"); V = mv(V, "e2", "e4");
  push("TURN 1 · MOVE", "White plays e2–e4. The move succeeds, and White is told the move it actually made.", "e7", ["e4"]);
  T = mv(T, "d7", "d5"); ghostBlack();
  push("BLACK MOVES", "Black plays d7–d5, out of sight. White's picture is now stale: it still remembers a pawn on d7.", null);
  sense("d5"); delete V.d7;
  push("TURN 2 · SENSE", "White looks around d5, finds the pawn, and infers it came from d7.", "d5", ["d5"]);
  T = mv(T, "e4", "d5"); V = mv(V, "e4", "d5");
  push("TURN 2 · MOVE", "e4×d5. White captures, and is told that a capture happened.", "d5", ["d5"]);
  T = mv(T, "d8", "d5"); V.d5 = { pc: "?", mark: true };
  push("BLACK RECAPTURES", "Black plays queen ×d5. White learns only that its pawn on d5 was taken, not by what.", null, ["d5"]);
  sense("d5"); delete V.d8;
  push("TURN 3 · SENSE", "White looks at d5 again and finds the queen. There is no check in this game: you win by capturing the king, so knowing where pieces are is everything.", "d5", ["d5"]);

  // ---- rendering ----
  function cells(el) {
    var list = [];
    for (var r = 8; r >= 1; r--) for (var f = 0; f < 8; f++) {
      var sq = document.createElement("span");
      sq.className = "bviz__sq" + ((f + r) % 2 === 0 ? " bviz__sq--dark" : "");
      sq.dataset.sq = FILES[f] + r;
      el.appendChild(sq); list.push(sq);
    }
    return list;
  }
  var trueCells = cells(trueEl), viewCells = cells(viewEl);
  viewEl.appendChild(win);                         // keep the window above the squares

  function piece(pc, ghost) {
    if (pc === "?") return '<span class="pc pc--q">?</span>';
    var w = isWhite(pc);
    return '<span class="pc ' + (w ? "pc--w" : "pc--b") + (ghost ? " pc--ghost" : "") + '">' + GLYPH[pc.toLowerCase()] + "︎</span>";
  }

  var idx = 0;
  function render(i) {
    var s = steps[i], seen = {};
    if (s.sense) windowSquares(s.sense).forEach(function (q) { seen[q] = true; });
    var prev = i > 0 ? steps[i - 1].T : s.T;
    trueCells.forEach(function (c) {
      var q = c.dataset.sq, pc = s.T[q];
      c.innerHTML = pc ? piece(pc) : "";
      c.classList.remove("is-new");
      if (pc && prev[q] !== pc) { void c.offsetWidth; c.classList.add("is-new"); }   // moved here this step
    });
    viewCells.forEach(function (c) {
      var q = c.dataset.sq, k = s.V[q];
      c.innerHTML = k ? piece(k.pc, k.ghost) : "";
      var known = (k && isWhite(k.pc) && k.pc !== "?") || seen[q];
      c.classList.toggle("bviz__sq--fog", !known);
      c.classList.remove("is-new");
      if (s.fresh.indexOf(q) !== -1 && k) { void c.offsetWidth; c.classList.add("is-new"); }
    });
    if (s.sense) {
      var f = FILES.indexOf(s.sense[0]) - 1, r = 8 - (+s.sense[1] + 1);
      win.style.transform = "translate(" + (f / 3 * 100) + "%, " + (r / 3 * 100) + "%)";
      win.classList.add("is-on");
    } else {
      win.classList.remove("is-on");
    }
    stepEl.textContent = (i + 1) + " / " + steps.length + " · " + s.label;
    noteEl.textContent = s.note;
  }

  // ---- playback ----
  var auto = !reduce, timer = 0, visible = false;
  function schedule() {
    clearTimeout(timer);
    if (auto && visible) timer = setTimeout(function () { next(); }, idx === steps.length - 1 ? 5200 : 3200);
  }
  function next() { idx = (idx + 1) % steps.length; render(idx); schedule(); }
  function setAuto(on) {
    auto = on;
    playBtn.setAttribute("aria-pressed", on ? "true" : "false");
    playBtn.textContent = "Auto-play: " + (on ? "on" : "off");
    schedule();
  }
  nextBtn.addEventListener("click", function () { next(); });
  playBtn.addEventListener("click", function () { setAuto(!auto); });
  setAuto(auto);

  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (es) {
      es.forEach(function (e) { visible = e.isIntersecting; schedule(); });
    }, { threshold: 0.4 }).observe(root);
  } else { visible = true; schedule(); }

  render(0);
})();
