// pur4mance · first screen: the housing follows the cursor, four points on it light up what drives its price.
// The pictures are rendered poses (3d/scenes.py, sc_hero): a grid of turns and tilts around the front view, the rest of
// the full turn, and one lit picture per point. img/seq/hero-poses.json lists the poses and, for every pose, where the
// four points sit. The poses are drawn on a canvas over the still photo; two or four neighbours are mixed while the
// part moves, and at rest it settles on one sharp picture.
// The casting film plays when the page is really seen, again for late visitors and with the button.
const BASE = new URL('./', import.meta.url).href;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const hero = document.querySelector('.hero');
const desk = matchMedia('(min-width: 761px)').matches;
const mouse = matchMedia('(hover: hover) and (pointer: fine)').matches;
if (hero) start();

async function start() {
  const pre = desk ? 'hero-' : 'hero-m-';
  const stage = hero.querySelector('.stage'), hit = hero.querySelector('.spin-hit'), vid = hero.querySelector('.cast-video');
  const cv = hero.querySelector('.hero-live'), g = cv.getContext('2d');
  const spots = [...hero.querySelectorAll('.spot')];
  const deg = hero.querySelector('.deg'), replay = hero.querySelector('.replay');
  const P = await (await fetch(`${BASE}img/seq/${pre}poses.json`)).json();
  const NY = P.yaw.length, NT = P.tilt.length, GRID = NY * NT, MID = (NT - 1) / 2;
  const Y0 = P.yaw[0], DY = P.yaw[1] - P.yaw[0], T0 = P.tilt[0], DT = NT > 1 ? P.tilt[1] - P.tilt[0] : 1;
  const YM = P.yaw[NY - 1], TM = P.tilt[NT - 1];
  // the full turn at tilt 0: grid row in the middle, then the coarse poses; ring[i] = [yaw, frame]
  const ring = P.yaw.map((y, i) => [y, MID * NY + i]).concat(P.turn.map((y, i) => [y, GRID + i]));
  const LIT0 = GRID + P.turn.length;
  const WIN = desk ? [0.36, 0.255, 0.595, 0.545] : [0, 0.28, 1, 0.44];      // the part of the photo the pictures cover

  // ---------- pictures: fetched as needed, decoded off the main thread, the last ones used are kept ----------
  const blobs = new Map(), maps = new Map();
  const KEEP = desk ? 34 : 24;
  const url = (f) => `${BASE}img/seq/${pre}f_${String(f + 1).padStart(4, '0')}.webp`;
  const blob = (f) => { if (!blobs.has(f)) blobs.set(f, fetch(url(f)).then((r) => { if (!r.ok) throw 0; return r.blob(); }).catch(() => { blobs.delete(f); return null; })); return blobs.get(f); };
  const pending = new Set();
  const get = (f) => {
    const m = maps.get(f);
    if (m) { maps.delete(f); maps.set(f, m); return m; }
    if (!pending.has(f)) {
      pending.add(f);
      blob(f).then((b) => b && createImageBitmap(b)).then((im) => {
        pending.delete(f);
        if (!im) return;
        maps.set(f, im);
        while (maps.size > KEEP) { const [k, old] = maps.entries().next().value; maps.delete(k); old.close(); }
        if (!cv.width || cv.width !== im.width) { cv.width = im.width; cv.height = im.height; }
        wake();
      }).catch(() => pending.delete(f));
    }
    return null;
  };

  // ---------- state ----------
  const s = { yaw: 0, tilt: 0, gy: 0, gt: 0, vy: 0, held: false, lit: -1, litA: 0, free: 0, cast: false, castEnd: false, seen: false, raf: 0, last: 0, shown: '' };
  const norm = (a) => ((a % 360) + 540) % 360 - 180;         // −180 … 180
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  // two poses are mixed only for a short while, so there is no double picture
  const snap = (u) => { const v = clamp((u - .28) / .44, 0, 1); return v * v * (3 - 2 * v); };
  // the pictures around a pose with their weights
  function around(yaw, tilt) {
    const y = norm(yaw);
    if (y >= Y0 && y <= YM) {
      const u = (y - Y0) / DY, i = Math.min(NY - 2, Math.floor(u)), a = snap(u - i);
      const v = NT > 1 ? clamp((tilt - T0) / DT, 0, NT - 1) : 0, j = Math.min(Math.max(NT - 2, 0), Math.floor(v)), b = NT > 1 ? snap(v - j) : 0;
      const at = (ii, jj) => jj * NY + ii;
      return [[at(i, j), (1 - a) * (1 - b)], [at(i + 1, j), a * (1 - b)], ...(NT > 1 ? [[at(i, j + 1), (1 - a) * b], [at(i + 1, j + 1), a * b]] : [])];
    }
    const z = y < Y0 ? y + 360 : y;
    let k = ring.findIndex((r) => r[0] > z);
    const A = k < 0 ? ring[ring.length - 1] : ring[k - 1], B = k < 0 ? [360 + Y0, MID * NY] : ring[k];
    const a = snap((z - A[0]) / (B[0] - A[0]));
    return [[A[1], 1 - a], [B[1], a]];
  }

  function draw() {
    const ws = around(s.yaw, s.tilt).filter((w) => w[1] > 0.04).sort((a, b) => b[1] - a[1]);
    const key = ws.map((w) => w[0] + ':' + w[1].toFixed(2)).join() + '|' + s.lit + s.litA.toFixed(2);
    if (key === s.shown) return;
    const ims = ws.map((w) => [get(w[0]), w[1]]).filter((w) => w[0]);
    if (!ims.length) return;
    let sum = 0;
    g.globalAlpha = 1;
    ims.forEach(([im, w], i) => { sum += w; g.globalAlpha = i ? w / sum : 1; g.drawImage(im, 0, 0); });
    if (s.lit >= 0 && s.litA > 0.01) {
      const im = get(LIT0 + s.lit);
      if (im) { g.globalAlpha = s.litA; g.drawImage(im, 0, 0); }
    }
    if (ims.length === ws.length) s.shown = key;
    cv.classList.add('is-on');
    place(ws);
    if (deg) deg.textContent = Math.round((norm(s.yaw) + 360) % 360) + '°';
  }
  function place(ws) {
    let sum = 0;
    ws.forEach((w) => { sum += w[1]; });
    spots.forEach((el, k) => {
      let x = 0, y = 0;
      ws.forEach(([f, w]) => { x += P.at[f][k][0] * w / sum; y += P.at[f][k][1] * w / sum; });
      el.style.left = (x * 100).toFixed(2) + '%';
      el.style.top = (y * 100).toFixed(2) + '%';
      if (!desk) { el.style.setProperty('--x', (x * 100).toFixed(2)); el.style.setProperty('--y', (y * 100).toFixed(2)); }
    });
    const y = norm(s.yaw);
    hero.classList.toggle('is-away', y < Y0 - 1 || y > YM + 1);
  }

  // ---------- motion: a critically damped follow; at rest the nearest picture ----------
  function goal(now) {
    if (s.lit >= 0) { const [y, t] = P.lit[s.lit]; return [y, t, 5]; }
    if (s.held) return [s.gy, s.gt, 16];
    if (now < s.free) return [s.gy, s.gt, 4];
    const y = Math.round(clamp(s.py || 0, Y0, YM) / DY) * DY, t = NT > 1 ? Math.round(clamp(s.pt || 0, T0, TM) / DT) * DT : 0;
    // without a mouse the part sways on its own; it rests on every picture for a moment
    if (!mouse && !reduce) return [Math.round(Math.sin(now / 2600) * 16 / DY) * DY, 0, 3];
    return [y, t, 4.5];
  }
  function step(now) {
    const dt = Math.min(0.05, (now - s.last) / 1000); s.last = now;
    const [gy, gt, k] = goal(now);
    if (s.lit < 0 && !s.held && now >= s.free) s.yaw = norm(s.yaw);
    let d = s.lit >= 0 || now >= s.free ? norm(gy - s.yaw) : gy - s.yaw;
    const e = 1 - Math.exp(-dt * k);
    s.yaw += d * e; s.tilt += (gt - s.tilt) * e;
    if (Math.abs(d) < 0.04) s.yaw += d;
    if (Math.abs(gt - s.tilt) < 0.04) s.tilt = gt;
    const near = s.lit >= 0 && Math.abs(norm(P.lit[s.lit][0] - s.yaw)) < 1.4 && Math.abs(P.lit[s.lit][1] - s.tilt) < 1;
    s.litA = clamp(s.litA + (near ? dt * 4 : -dt * 7), 0, 1);
    draw();
    const still = Math.abs(d) < 0.05 && s.tilt === gt && (s.litA === 0 || s.litA === 1) && (mouse || reduce) && now >= s.free && !pending.size;
    s.raf = s.seen && !s.cast && !(still && !s.held) ? requestAnimationFrame(step) : 0;
  }
  function wake() {
    if (s.raf || !s.seen || s.cast) return;
    s.last = performance.now();
    s.raf = requestAnimationFrame(step);
  }

  // ---------- the cursor ----------
  let quiet = performance.now();
  if (mouse && !reduce) {
    hero.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      quiet = performance.now();
      const r = hero.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width - 0.62) / 0.5, y = ((e.clientY - r.top) / r.height - 0.5) * 2;
      s.py = clamp(x, -1.1, 1) * YM * -1; s.pt = clamp(y, -1, 1) * -TM;
      hero.style.setProperty('--mx', clamp(x, -1, 1).toFixed(3));
      hero.style.setProperty('--my', clamp(y, -1, 1).toFixed(3));
      wake();
    });
    hero.addEventListener('pointerleave', () => { s.py = 0; s.pt = 0; hero.style.setProperty('--mx', 0); hero.style.setProperty('--my', 0); wake(); });
  }
  // drag: the full turn
  let sx = 0, y0 = 0;
  const grab = (e) => {
    if (s.cast || !cv.classList.contains('is-on')) return;
    s.held = true; sx = e.clientX; y0 = s.yaw; s.gy = s.yaw; s.gt = 0; s.lit = -1; paint();
    hit.setPointerCapture(e.pointerId); hit.classList.add('is-dragging'); wake();
  };
  hit.addEventListener('pointerdown', grab);
  hit.addEventListener('pointermove', (e) => { if (s.held) { s.gy = y0 + (e.clientX - sx) * (desk ? 0.45 : 0.7); wake(); } });
  const drop = () => { if (!s.held) return; s.held = false; hit.classList.remove('is-dragging'); s.free = performance.now() + 2600; quiet = performance.now(); setTimeout(wake, 2650); wake(); };
  hit.addEventListener('pointerup', drop);
  hit.addEventListener('pointercancel', drop);
  hero.querySelectorAll('[data-turn]').forEach((b) => b.addEventListener('click', () => {
    if (s.cast) return;
    const now = performance.now(), from = now < s.free ? s.gy : s.yaw;
    s.lit = -1; paint();
    s.gy = Math.round(from / 90) * 90 + 90 * Number(b.dataset.turn); s.gt = 0; s.free = now + 6000; quiet = now + 4000;
    setTimeout(wake, 6050); wake();
  }));

  // ---------- the points ----------
  let pinned = -1, hx = null;
  const near = (e, p) => Math.hypot(e.clientX - p[0], e.clientY - p[1]) < 46;
  const byPoint = (e) => { const r = spots[s.lit].getBoundingClientRect(); return Math.hypot(e.clientX - r.left, e.clientY - r.top) < 60; };
  hero.addEventListener('pointermove', (e) => { if (hx && e.pointerType === 'mouse' && s.lit >= 0 && s.lit !== pinned && !near(e, hx) && !byPoint(e) && !e.target.closest('.spot')) { hx = null; light(pinned); } });
  hero.addEventListener('pointerleave', () => { if (hx) { hx = null; light(pinned); } });
  function paint() { spots.forEach((el, k) => { el.classList.toggle('is-on', k === s.lit); el.querySelector('button').setAttribute('aria-expanded', String(k === s.lit)); }); hero.classList.toggle('is-lit', s.lit >= 0); }
  const light = (k) => { if (s.cast) return; if (s.lit !== k) { if (k >= 0 && s.lit >= 0) s.litA = 0; s.lit = k; paint(); } quiet = performance.now(); wake(); };
  spots.forEach((el, k) => {
    const b = el.querySelector('button');
    // the part turns under the cursor, so the point may leave it: it stays lit until the cursor really goes away
    b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && !(hx !== null && s.lit >= 0 && near(e, hx))) { hx = [e.clientX, e.clientY]; light(k); } });
    // a finger that starts on a point and moves sideways turns the part
    let bx = null;
    b.addEventListener('pointerdown', (e) => { bx = e.pointerType === 'mouse' ? null : e.clientX; });
    b.addEventListener('pointermove', (e) => { if (bx !== null && !s.held && Math.abs(e.clientX - bx) > 8) { bx = null; pinned = -1; grab(e); } });
    b.addEventListener('click', () => { pinned = pinned === k ? -1 : k; light(pinned); });
    b.addEventListener('focus', () => { if (b.matches(':focus-visible')) light(k); });
    b.addEventListener('blur', () => { if (pinned !== k) light(pinned); });
    b.addEventListener('keydown', (e) => { if (e.key === 'Escape') { pinned = -1; light(-1); } });
  });
  hit.addEventListener('pointerdown', () => { pinned = -1; });

  // ---------- the casting film ----------
  const ready = () => { hero.classList.add('is-ready'); if (replay) replay.hidden = !desk || reduce; };
  const endCast = () => { s.cast = false; hero.classList.remove('is-casting'); vid.classList.remove('is-on'); quiet = performance.now(); ready(); wake(); };
  function playCast() {
    if (s.cast || s.held || !desk || reduce) return;
    pinned = -1; s.lit = -1; s.litA = 0; paint();
    s.cast = true; hero.classList.add('is-casting');
    vid.currentTime = 0; vid.classList.add('is-on');
    s.yaw = s.tilt = 0; s.free = 0; s.shown = '';
    cv.classList.remove('is-on');
    const p = vid.play();
    if (p) p.catch(endCast);
  }
  let first = true, left = 0;
  const onScreen = () => s.seen && !document.hidden;
  if (desk && !reduce) {
    vid.preload = 'auto'; vid.src = vid.dataset.src;
    vid.addEventListener('ended', endCast);
    vid.addEventListener('error', () => { first = false; endCast(); });
    const tryFirst = () => { if (first && onScreen() && vid.readyState >= 3) { first = false; playCast(); } };
    vid.addEventListener('canplay', tryFirst);
    document.addEventListener('visibilitychange', () => { if (document.hidden) { left = performance.now(); return; } if (first) tryFirst(); else if (performance.now() - left > 20000) playCast(); });
    new IntersectionObserver((es) => {
      const on = es[es.length - 1].isIntersecting;
      if (on === s.seen) return;
      s.seen = on;
      if (!on) { left = performance.now(); if (s.cast) { vid.pause(); endCast(); } return; }
      if (first) tryFirst(); else if (performance.now() - left > 20000) playCast(); else wake();
    }, { threshold: 0.35 }).observe(hero);
    setTimeout(() => { if (first) { first = false; ready(); wake(); } }, 9000);
    // nobody has touched the part for a while: show the film once more
    setInterval(() => { if (!first && onScreen() && !s.cast && s.lit < 0 && performance.now() - quiet > 16000) playCast(); }, 1000);
    if (replay) replay.addEventListener('click', playCast);
  } else {
    first = false; ready();
    new IntersectionObserver((es) => { s.seen = es[es.length - 1].isIntersecting; wake(); }, { threshold: 0.2 }).observe(hero);
  }
  cv.style.left = WIN[0] * 100 + '%'; cv.style.top = WIN[1] * 100 + '%'; cv.style.width = WIN[2] * 100 + '%'; cv.style.height = WIN[3] * 100 + '%';
  // the pictures near the front view first, the others in idle time
  const order = [...Array(GRID).keys()].sort((a, b) => Math.abs(a % NY - (NY - 1) / 2) + 3 * Math.abs(Math.floor(a / NY) - MID) - Math.abs(b % NY - (NY - 1) / 2) - 3 * Math.abs(Math.floor(b / NY) - MID))
    .concat([0, 1, 2, 3].map((k) => LIT0 + k), P.turn.map((_, k) => GRID + k));
  const feed = async () => { while (order.length) await Promise.all(order.splice(0, 5).map(blob)); };
  const idle = () => (window.requestIdleCallback ? requestIdleCallback(feed, { timeout: 2500 }) : setTimeout(feed, 600));
  if (document.readyState === 'complete') idle(); else addEventListener('load', idle, { once: true });
}
