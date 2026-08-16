/* ============================================================
   PUR4MANCE — interactions
   ============================================================ */
(function () {
  "use strict";

  var prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ----------------------------------------------------------
     Particle wave (plexus) — the app's signature visual
     ---------------------------------------------------------- */
  function ParticleWave(canvas, opts) {
    if (!canvas) return null;
    var ctx = canvas.getContext("2d");
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var W = 0, H = 0, t = 0, raf = null, running = false;
    var cols, rows, gap, points;
    opts = opts || {};
    var AMP = opts.amp || 26;          // wave amplitude
    var LINK = opts.link || 1;         // draw links toggle
    var SPEED = opts.speed || 0.012;

    function resize() {
      var r = canvas.getBoundingClientRect();
      W = Math.max(1, r.width); H = Math.max(1, r.height);
      canvas.width = W * dpr; canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      gap = W > 900 ? 56 : 44;
      cols = Math.ceil(W / gap) + 2;
      rows = Math.ceil((H * 0.55) / gap) + 2;
      points = [];
      for (var j = 0; j < rows; j++) {
        for (var i = 0; i < cols; i++) {
          points.push({ i: i, j: j, ph: (i * 0.55 + j * 0.85) });
        }
      }
    }

    function pos(p) {
      // perspective-ish: lower rows are closer / larger spacing
      var depth = p.j / (rows - 1);                       // 0 far, 1 near
      var x = p.i * gap + Math.sin(t * 0.7 + p.ph) * 6;
      var yBase = H * 0.46 + depth * (H * 0.62);
      var y = yBase
        + Math.sin(t + p.ph) * AMP * (0.45 + depth)
        + Math.cos(t * 0.6 + p.i * 0.35) * AMP * 0.4 * depth;
      return { x: x - gap, y: y - H * 0.18, depth: depth };
    }

    function frame() {
      ctx.clearRect(0, 0, W, H);
      var pts = new Array(points.length);
      for (var k = 0; k < points.length; k++) pts[k] = pos(points[k]);

      if (LINK) {
        ctx.lineWidth = 1;
        for (var j = 0; j < rows; j++) {
          for (var i = 0; i < cols; i++) {
            var a = pts[j * cols + i];
            if (i < cols - 1) link(a, pts[j * cols + i + 1]);
            if (j < rows - 1) link(a, pts[(j + 1) * cols + i]);
          }
        }
      }
      for (var m = 0; m < pts.length; m++) {
        var p = pts[m];
        var alpha = 0.25 + p.depth * 0.55;
        var rad = 1 + p.depth * 1.8;
        ctx.beginPath();
        ctx.arc(p.x, p.y, rad, 0, 6.2832);
        // closer dots get the azure tint, far ones stay white
        ctx.fillStyle = p.depth > 0.72
          ? "rgba(0,176,240," + alpha + ")"
          : "rgba(255,255,255," + alpha * 0.85 + ")";
        ctx.fill();
      }
      t += SPEED;
      raf = requestAnimationFrame(frame);
    }

    function link(a, b) {
      var al = 0.04 + Math.min(a.depth, b.depth) * 0.10;
      ctx.strokeStyle = "rgba(145,219,249," + al + ")";
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }

    function start() { if (!running) { running = true; raf = requestAnimationFrame(frame); } }
    function stop() { running = false; if (raf) cancelAnimationFrame(raf); raf = null; }

    function drawStatic() {
      t = 2.2; ctx.clearRect(0, 0, W, H);
      points.map(pos).forEach(function (p) {
        ctx.beginPath(); ctx.arc(p.x, p.y, 1 + p.depth * 1.8, 0, 6.2832);
        ctx.fillStyle = "rgba(255,255,255," + (0.2 + p.depth * 0.4) + ")"; ctx.fill();
      });
    }

    resize();

    if (prefersReduced) {
      // static frame; repaint after resize/rotation so the canvas never blanks
      drawStatic();
      window.addEventListener("resize", function () { resize(); drawStatic(); }, { passive: true });
      return { start: function () {}, stop: function () {} };
    }

    window.addEventListener("resize", function () { resize(); }, { passive: true });

    // pause when not visible
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { e.isIntersecting ? start() : stop(); });
    }, { threshold: 0.05 });
    io.observe(canvas);

    return { start: start, stop: stop };
  }

  ParticleWave(document.getElementById("wave"), { amp: 28 });
  ParticleWave(document.getElementById("wave2"), { amp: 20, speed: 0.009 });

  /* ----------------------------------------------------------
     Nav: solid on scroll + burger
     ---------------------------------------------------------- */
  var nav = document.querySelector(".nav");
  function onScroll() {
    if (window.scrollY > 24) nav.classList.add("nav--solid");
    else nav.classList.remove("nav--solid");
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  var burger = document.querySelector(".nav__burger");
  var navLinks = document.querySelector(".nav__links");
  function closeMenu(returnFocus) {
    nav.classList.remove("nav--open");
    if (burger) burger.setAttribute("aria-expanded", "false");
    if (returnFocus && burger) burger.focus();
  }
  if (burger) {
    burger.addEventListener("click", function () {
      var open = nav.classList.toggle("nav--open");
      burger.setAttribute("aria-expanded", open ? "true" : "false");
      // send focus into the just-opened menu (DOM order puts the button last)
      if (open && navLinks) { var first = navLinks.querySelector("a"); if (first) first.focus(); }
    });
    document.querySelectorAll(".nav__links a").forEach(function (a) {
      a.addEventListener("click", function () { closeMenu(false); });
    });
    // Escape closes the menu and restores focus to the toggle
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && nav.classList.contains("nav--open")) closeMenu(true);
    });
  }

  /* ----------------------------------------------------------
     Reveal on scroll
     ---------------------------------------------------------- */
  var revealIO = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (e.isIntersecting) { e.target.classList.add("is-in"); revealIO.unobserve(e.target); }
    });
  }, { threshold: 0.18, rootMargin: "0px 0px -40px 0px" });
  document.querySelectorAll(".reveal").forEach(function (el) { revealIO.observe(el); });

  /* ----------------------------------------------------------
     Count-up stats
     ---------------------------------------------------------- */
  function countUp(el) {
    var target = parseInt(el.getAttribute("data-count"), 10);
    if (prefersReduced) { el.textContent = target; return; }
    var t0 = null, DUR = 1400;
    function tick(ts) {
      if (!t0) t0 = ts;
      var k = Math.min(1, (ts - t0) / DUR);
      k = 1 - Math.pow(1 - k, 3); // ease-out cubic
      el.textContent = Math.round(target * k);
      if (k < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }
  var statsIO = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (e.isIntersecting) {
        e.target.querySelectorAll("[data-count]").forEach(countUp);
        statsIO.unobserve(e.target);
      }
    });
  }, { threshold: 0.4 });
  var statsEl = document.querySelector(".stats");
  if (statsEl) statsIO.observe(statsEl);

  /* ----------------------------------------------------------
     FAQ: close others when one opens
     ---------------------------------------------------------- */
  var faqs = document.querySelectorAll(".faq__list details");
  faqs.forEach(function (d) {
    d.addEventListener("toggle", function () {
      if (d.open) faqs.forEach(function (o) { if (o !== d) o.open = false; });
    });
  });
})();
