// pur4mance · home · interactions
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // other pages reuse this file: <html data-assets="../home/"> points img/… back to the home folder
  const ASSETS = document.documentElement.dataset.assets || '';

  // ---------- menu (≤1080 px) ----------
  const bar = document.querySelector('.bar');
  const menu = bar && bar.querySelector('.menu');
  if (menu) {
    const isOpen = () => bar.classList.contains('is-open');
    const set = (open) => {
      bar.classList.toggle('is-open', open);
      menu.setAttribute('aria-expanded', String(open));
      menu.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      // the links stand before the button in the document: move the focus into the open menu
      if (open) { const first = bar.querySelector('.nav a'); if (first) first.focus({ preventScroll: true }); }
    };
    menu.addEventListener('click', () => set(!isOpen()));
    bar.querySelectorAll('.nav a').forEach((a) => a.addEventListener('click', () => set(false)));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) { set(false); menu.focus(); } });
    bar.addEventListener('focusout', (e) => { if (isOpen() && e.relatedTarget && !bar.contains(e.relatedTarget)) set(false); });
    document.addEventListener('pointerdown', (e) => { if (isOpen() && !bar.contains(e.target)) set(false); });
  }

  // ---------- the header stays on screen ----------
  // two observers, no scroll handler: is-stuck = the page is scrolled; is-past = the first screen's own button is gone
  if (bar && 'IntersectionObserver' in window) {
    const sense = document.createElement('i');
    sense.className = 'bar-sense';
    sense.setAttribute('aria-hidden', 'true');
    document.body.prepend(sense);
    const own = document.querySelector('#main > :first-child a.plastic');
    new IntersectionObserver((es) => {
      const on = !es[es.length - 1].isIntersecting;
      bar.classList.toggle('is-stuck', on);
      if (!own) bar.classList.toggle('is-past', on);
    }).observe(sense);
    if (own) new IntersectionObserver((es) => {
      const e = es[es.length - 1];
      bar.classList.toggle('is-past', !e.isIntersecting && e.boundingClientRect.top < innerHeight / 2);
    }, { rootMargin: '-56px 0px 0px 0px' }).observe(own);
    bar.classList.add('is-fixed');
  }

  // ---------- turntable: a rendered 36-frame turn, scrubbed by drag ----------
  // frames: img/seq/<name>-f_0001.jpg … f_0036.jpg (frame 1 = the still)
  function turntable({ name, frameImg, still, hit, onTurn, intro, locked }) {
    const N = 36;
    const src = (i) => `img/seq/${name}-f_${String(i + 1).padStart(4, '0')}.jpg`;
    const frames = new Array(N);
    let loaded = 0, ready = false, pos = 0, shown = -1, anim = 0;
    const load = () => {
      if (frames[0]) return;
      for (let i = 0; i < N; i++) {
        const im = new Image();
        im.decoding = 'async';
        im.onload = () => { if (++loaded === N) { ready = true; if (intro) intro(); } };
        im.src = src(i);
        frames[i] = im;
      }
    };
    const show = (p) => {
      pos = ((p % N) + N) % N;
      const i = Math.round(pos) % N;
      if (!ready || i === shown) return;
      shown = i;
      frameImg.src = frames[i].src;
      frameImg.hidden = false;
      if (onTurn) onTurn(i * (360 / N));
    };
    // at rest on the first frame the full-size still under it (same pose) shows again: sharp on large and retina screens
    const rest = () => {
      if (!still || shown !== 0) return;
      (still.decode ? still.decode() : Promise.resolve()).catch(() => {}).then(() => {
        if (shown === 0 && !dragging) frameImg.hidden = true;
      });
    };
    const turnTo = (target, ms) => {
      cancelAnimationFrame(anim);
      const from = pos, t0 = performance.now();
      const step = (t) => {
        const k = Math.min(1, (t - t0) / ms);
        const e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        show(from + (target - from) * e);
        if (k < 1) anim = requestAnimationFrame(step); else rest();
      };
      anim = requestAnimationFrame(step);
    };
    let startX = 0, startPos = 0, dragging = false;
    hit.addEventListener('pointerdown', (e) => {
      if (!ready || (locked && locked())) return;
      dragging = true; startX = e.clientX; startPos = pos;
      cancelAnimationFrame(anim);
      hit.setPointerCapture(e.pointerId);
      hit.classList.add('is-dragging');
    });
    hit.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      show(startPos - (e.clientX - startX) / 14);
    });
    const end = () => { dragging = false; hit.classList.remove('is-dragging'); rest(); };
    hit.addEventListener('pointerup', end);
    hit.addEventListener('pointercancel', end);
    const io = new IntersectionObserver((es) => {
      if (es.some((x) => x.isIntersecting)) { load(); io.disconnect(); }
    }, { rootMargin: '400px' });
    io.observe(hit);
    return { turnTo, get pos() { return pos; }, get ready() { return ready; } };
  }

  const wide = matchMedia('(min-width: 761px)');
  const hero = document.querySelector('.hero');
  if (hero) {
    // 1 · the die casts the housing (a rendered film, played once, desktop only), 2 · the part turns on its plinth
    // phones turn their own portrait frames: img/seq/hero-m-f_0001.jpg … f_0036.jpg
    const desk = wide.matches;
    const deg = hero.querySelector('.deg');
    const vid = hero.querySelector('.cast-video');
    const replay = hero.querySelector('.replay');
    let casting = false, castDone = false, framesReady = false, introDone = false;
    const t = turntable({
      name: desk ? 'hero' : 'hero-m',
      frameImg: hero.querySelector('.spin-frame'),
      still: hero.querySelector('.photo'),
      hit: hero.querySelector('.spin-hit'),
      onTurn: (d) => { if (deg) deg.textContent = Math.round(d % 360) + '°'; },
      intro: () => { framesReady = true; maybeIntro(); },
      locked: () => casting,
    });
    const maybeIntro = () => {
      if (reduce || introDone || !framesReady || !castDone) return;
      introDone = true;
      setTimeout(() => t.turnTo(36, 2800), 200);
    };
    const endCast = () => {
      casting = false;
      castDone = true;
      vid.classList.remove('is-on');
      if (replay) replay.hidden = false;
      maybeIntro();
    };
    const playCast = () => {
      casting = true;
      vid.currentTime = 0;
      vid.classList.add('is-on');
      const p = vid.play();
      if (p) p.catch(endCast);
    };
    if (desk && vid && !reduce) {
      vid.addEventListener('ended', endCast);
      vid.addEventListener('error', () => { if (!castDone) endCast(); });
      vid.addEventListener('canplaythrough', () => { if (!castDone && !casting) playCast(); }, { once: true });
      setTimeout(() => { if (!castDone && !casting) endCast(); }, 9000);
      vid.preload = 'auto';
      vid.src = vid.dataset.src;
    } else {
      castDone = true;
    }
    hero.querySelectorAll('[data-turn]').forEach((b) => b.addEventListener('click', () => {
      if (t.ready && !casting) t.turnTo(Math.round(t.pos) + 9 * Number(b.dataset.turn), 700);
    }));
    if (desk && replay && vid) replay.addEventListener('click', () => {
      if (casting) return;
      const back = Math.round(t.pos / 36) * 36;
      if (t.ready && Math.round(t.pos) !== back) { t.turnTo(back, 500); setTimeout(playCast, 520); }
      else playCast();
    });
  }

  // objects drawn in real time with the baked studio light (objects3d.js); the others stay sprite sheets
  const BAKED = new Set(['free', 'once', 'mail', 'check', 'level']);
  const isBaked = (el) => BAKED.has(el.dataset.spin || '');

  // ---------- objects on white: follow the pointer a little ----------
  if (!reduce) {
    document.querySelectorAll('.obj3d').forEach((el) => {
      if (isBaked(el)) return;   // the real-time objects turn by themselves
      el.addEventListener('pointermove', (e) => {
        const r = el.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
        el.style.setProperty('--ry', (x * 14).toFixed(2) + 'deg');
        el.style.setProperty('--rx', (-y * 10).toFixed(2) + 'deg');
      });
      el.addEventListener('pointerleave', () => { el.style.setProperty('--ry', '0deg'); el.style.setProperty('--rx', '0deg'); });
    });
  }

  // ---------- three steps: short rendered loops, played while in view ----------
  const loops = [...document.querySelectorAll('video.loop')];
  if (loops.length && !reduce) {
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      const v = e.target;
      if (e.isIntersecting) {
        if (!v.getAttribute('src')) {
          v.addEventListener('playing', () => v.classList.add('is-on'), { once: true });
          v.src = v.dataset.src;
        }
        const p = v.play();
        if (p) p.catch(() => {});
      } else if (v.getAttribute('src')) v.pause();
    }), { threshold: 0.35 });
    loops.forEach((v) => io.observe(v));
  }

  // ---------- objects on white: rendered sprite sheets (object + shadow) drawn on canvas ----------
  // data-spin="name"            a 30-frame turn: once in view, on hover, tap or drag
  // + data-loop data-frames data-cols   a seamless loop (gears turn, the coin hops...): plays while in view,
  //                                      faster on hover, a short burst on tap, scrubbed by drag
  // A sheet is decoded once, off the main thread (a worker), and cut into one small bitmap per frame at the size
  // the figure shows. Drawing a big sheet straight from an <img> makes the browser decode it again for every frame.
  const SLICER = `self.onmessage = async (m) => {
    const { id, url, cols, rows, n, max } = m.data;
    try {
      const full = await createImageBitmap(await (await fetch(url)).blob());
      const fw = full.width / cols, fh = full.height / rows;
      const w = Math.min(fw, max), h = Math.round(fh * w / fw);
      const frames = [];
      for (let i = 0; i < n; i++) {
        frames.push(await createImageBitmap(full, (i % cols) * fw, Math.floor(i / cols) * fh, fw, fh,
          w < fw ? { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' } : {}));
      }
      full.close();
      self.postMessage({ id, frames }, frames);
    } catch (e) { self.postMessage({ id, error: String(e) }); }
  };`;
  let slicer = null, slicerFailed = false, sliceId = 0;
  const waiting = new Map();
  const getSlicer = () => {
    if (slicer || slicerFailed) return slicer;
    try {
      slicer = new Worker(URL.createObjectURL(new Blob([SLICER], { type: 'text/javascript' })));
      slicer.onmessage = (m) => { const cb = waiting.get(m.data.id); waiting.delete(m.data.id); if (cb) cb(m.data); };
    } catch (e) { slicerFailed = true; slicer = null; }
    return slicer;
  };
  // resolves to the frames as ImageBitmaps, or to null (then the sheet is drawn from an <img> as before)
  const sliceSheet = (url, cols, rows, n, max) => new Promise((res) => {
    const w = 'createImageBitmap' in window && getSlicer();
    if (!w) { res(null); return; }
    const id = ++sliceId;
    waiting.set(id, (d) => res(d.error ? null : d.frames));
    w.postMessage({ id, url: new URL(url, document.baseURI).href, cols, rows, n, max });
  });

  document.querySelectorAll('.obj3d[data-spin]').forEach((fig, idx) => {
    if (isBaked(fig)) return;
    const name = fig.dataset.spin, loop = fig.hasAttribute('data-loop');
    const N = Number(fig.dataset.frames) || 30, COLS = Number(fig.dataset.cols) || 6, ROWS = Math.ceil(N / COLS);
    const kinds = [['o-shadow', 'shadow'], ['o-body', 'obj']];
    const sheets = [], frames = [], cvs = [], ctxs = [], fw = [], fh = [];
    let ready = false, pos = 0, shown = -1, anim = 0;
    const draw = (p) => {
      pos = p;
      const i = ((Math.round(p) % N) + N) % N;
      if (i === shown) return;
      shown = i;
      cvs.forEach((c, k) => {
        const w = fw[k], h = fh[k], g = ctxs[k];
        g.clearRect(0, 0, w, h);
        if (frames[k]) g.drawImage(frames[k][i], 0, 0);
        else g.drawImage(sheets[k], (i % COLS) * w, Math.floor(i / COLS) * h, w, h, 0, 0, w, h);
      });
    };
    // loop playback: the speed eases toward its goal (0 off screen, 1 in view, faster on hover or after a tap)
    const FPS = 16;
    let speed = 0, last = 0, ticking = false, visible = false, hover = false, burst = 0;
    const tick = (t) => {
      const dt = Math.min(0.1, (t - last) / 1000);
      last = t;
      const goal = !visible || reduce ? 0 : t < burst ? 3 : hover ? 2.4 : 1;
      speed += (goal - speed) * Math.min(1, dt * 3.5);
      if (!dragging) draw((pos + speed * FPS * dt) % N);
      if (goal === 0 && speed < 0.02) { speed = 0; ticking = false; return; }
      requestAnimationFrame(tick);
    };
    const play = () => {
      if (ticking || !ready || reduce) return;
      ticking = true;
      last = performance.now();
      requestAnimationFrame(tick);
    };
    const turn = (count, ms) => {
      cancelAnimationFrame(anim);
      const from = pos, t0 = performance.now();
      const step = (t) => {
        const k = Math.min(1, (t - t0) / ms);
        draw(from + count * (1 - Math.pow(1 - k, 3)));
        if (k < 1) anim = requestAnimationFrame(step);
        else { pos = Math.round(pos) % N; }
      };
      anim = requestAnimationFrame(step);
    };
    const setup = () => {
      kinds.forEach(([cls], k) => {
        // each sheet keeps its own frame size (the shadow may be smaller); CSS scales both canvases to the figure
        if (frames[k]) { fw[k] = frames[k][0].width; fh[k] = frames[k][0].height; }
        else { fw[k] = sheets[k].naturalWidth / COLS; fh[k] = sheets[k].naturalHeight / ROWS; }
        const c = document.createElement('canvas');
        c.width = fw[k]; c.height = fh[k];
        c.className = cls;
        c.setAttribute('aria-hidden', 'true');
        fig.insertBefore(c, fig.querySelector('.badge'));
        cvs[k] = c;
        ctxs[k] = c.getContext('2d');
      });
      draw(0);
      fig.classList.add('has-spin');
      ready = true;
      if (loop) {
        const seen = new IntersectionObserver((es) => {
          visible = es.some((e) => e.isIntersecting);
          if (visible) play();
        }, { threshold: 0.2 });
        seen.observe(fig);
      } else if (!reduce) {
        const once = new IntersectionObserver((es) => {
          if (es.some((e) => e.intersectionRatio > .6)) { setTimeout(() => turn(N, 1500), (idx % 4) * 160); once.disconnect(); }
        }, { threshold: [0, .6, 1] });
        once.observe(fig);
      }
    };
    const loadImg = (k, kind) => new Promise((res) => {
      const im = new Image();
      im.decoding = 'async';
      im.onload = () => { sheets[k] = im; (im.decode ? im.decode() : Promise.resolve()).catch(() => {}).then(res); };
      im.onerror = () => res();
      im.src = `${ASSETS}img/spin/${name}-${kind}.webp`;
    });
    const load = (box) => {
      // frames as large as the figure is on this screen (device pixels), never larger than rendered
      const max = Math.ceil(Math.max(120, box.width) * Math.min(window.devicePixelRatio || 1, 3));
      Promise.all(kinds.map(([, kind], k) => sliceSheet(`${ASSETS}img/spin/${name}-${kind}.webp`, COLS, ROWS, N, max)
        .then((f) => (f ? (frames[k] = f) : loadImg(k, kind)))))
        .then(() => { if (kinds.every((x, k) => frames[k] || sheets[k])) setup(); });
    };
    const io = new IntersectionObserver((es) => {
      const e = es.find((x) => x.isIntersecting);
      if (e) { load(e.boundingClientRect); io.disconnect(); }
    }, { rootMargin: '1500px 0px' });
    io.observe(fig);
    let startX = 0, startPos = 0, dragging = false, moved = false;
    fig.addEventListener('pointerenter', (e) => {
      if (!ready || reduce || e.pointerType !== 'mouse' || dragging) return;
      if (loop) { hover = true; play(); } else turn(N - (Math.round(pos) % N), 1400);
    });
    fig.addEventListener('pointerleave', () => { hover = false; });
    fig.addEventListener('pointerdown', (e) => {
      if (!ready) return;
      dragging = true; moved = false; startX = e.clientX; startPos = pos;
      cancelAnimationFrame(anim);
      fig.setPointerCapture(e.pointerId);
      fig.classList.add('is-dragging');
    });
    fig.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      if (Math.abs(e.clientX - startX) > 3) moved = true;
      // a turn follows the finger; a loop runs forward when dragged to the right
      draw(loop ? startPos + (e.clientX - startX) / 7 : startPos - (e.clientX - startX) / 9);
    });
    const end = (e) => {
      if (!dragging) return;
      dragging = false;
      fig.classList.remove('is-dragging');
      pos = ((pos % N) + N) % N;
      if (moved || e.pointerType === 'mouse' || reduce) return;
      if (loop) { burst = performance.now() + 1200; play(); } else turn(N, 1400);
    };
    fig.addEventListener('pointerup', end);
    fig.addEventListener('pointercancel', end);
  });

  // ---------- real-time 3D: the resin block (viewer3d.js) and the objects on white (objects3d.js), three.js ----------
  // Both modules start in idle time after the page has loaded (or at once when their block comes near), so the
  // WebGL start, the light, the models and the shaders are ready before the visitor scrolls to them.
  // The still images stay as the poster and as the fallback without WebGL.
  const modules = [];
  const baked = [...document.querySelectorAll('.obj3d[data-spin]')].filter(isBaked);
  if (baked.length) modules.push({ file: 'objects3d.js', els: baked });
  const cube = document.querySelector('.data2 [data-model]');
  if (cube) modules.push({ file: 'viewer3d.js', els: [cube] });
  // the app showcase: the screens (appshow.html) and their logic (appshow.js), home and how-it-works
  const shows = [...document.querySelectorAll('[data-appshow]')];
  if (shows.length) modules.unshift({ file: 'appshow.js', els: shows });
  if (modules.length && 'IntersectionObserver' in window) {
    const idle = (fn, ms) => setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 2000 }) : fn()), ms);
    const go = (m) => {
      if (m.done) return;
      m.done = true;
      if (m.io) m.io.disconnect();
      import(new URL(`${ASSETS}${m.file}`, document.baseURI).href).catch(() => {});
    };
    modules.forEach((m) => {
      m.io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) go(m); }, { rootMargin: '900px 0px' });
      m.els.forEach((el) => m.io.observe(el));
    });
    const later = () => modules.forEach((m, i) => idle(() => go(m), 300 + i * 700));
    if (document.readyState === 'complete') later(); else addEventListener('load', later, { once: true });
  }

  // the hint goes once the block has been turned
  const ring = document.querySelector('.d-ring');
  if (ring) ring.querySelector('.d-cube').addEventListener('pointerdown', () => ring.classList.add('is-used'), { once: true });

  // ---------- closing: parts flow from right to left (a rendered loop, 3 s per part) ----------
  const flow = document.querySelector('.closing-plate');
  if (flow) {
    const v = flow.querySelector('.closing-video');
    const dots = [...flow.querySelectorAll('.flow-dots i')];
    const next = flow.querySelector('.flow-next');
    const toggle = flow.querySelector('.flow-play');
    let stopped = false;   // by the visitor
    const TICK = 3, P = dots.length, DUR = TICK * P;
    let ff = 0;
    // the larger film where the block is drawn with more pixels than the small one has
    const big = v.dataset.src2x && v.offsetWidth * Math.min(window.devicePixelRatio || 1, 2) > 1500;
    const ensure = () => { if (!v.getAttribute('src')) v.src = big ? v.dataset.src2x : v.dataset.src; };
    const sync = () => {
      const k = Math.floor((v.currentTime + 0.01) / TICK) % P;
      dots.forEach((d, i) => d.classList.toggle('is-on', i === k));
    };
    const seek = (t) => {
      ensure();
      if (v.readyState >= 1) v.currentTime = t;
      else v.addEventListener('loadedmetadata', () => { v.currentTime = t; }, { once: true });
    };
    v.addEventListener('timeupdate', sync);
    v.addEventListener('seeked', sync);
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) {
        if (reduce || stopped) return;
        ensure();
        const p = v.play();
        if (p) p.catch(() => {});
      } else if (v.getAttribute('src')) v.pause();
    }, { threshold: 0.25 });
    io.observe(v);
    const advance = () => {
      const k = Math.floor((v.currentTime + 0.01) / TICK);
      if (reduce) { seek((((k + 1) % P) * TICK + TICK - 0.07)); return; }
      ensure();
      const goal = ((k + 1) * TICK) % DUR;
      v.playbackRate = 4;
      const p = v.play();
      if (p) p.catch(() => {});
      cancelAnimationFrame(ff);
      const step = () => {
        const t = v.currentTime;
        if (goal === 0 ? t < 0.4 : t >= goal) { v.playbackRate = 1; sync(); if (stopped) v.pause(); return; }
        ff = requestAnimationFrame(step);
      };
      ff = requestAnimationFrame(step);
    };
    next.addEventListener('click', advance);
    v.addEventListener('click', advance);
    if (toggle) {
      toggle.hidden = reduce;   // nothing moves by itself then
      toggle.addEventListener('click', () => {
        stopped = !stopped;
        toggle.classList.toggle('is-off', stopped);
        toggle.setAttribute('aria-label', stopped ? 'Play' : 'Pause');
        if (stopped) v.pause();
        else { ensure(); const p = v.play(); if (p) p.catch(() => {}); }
      });
    }
  }

  // ---------- location comparison ----------
  // Illustrative data from the live site. Top match = cheapest country that meets all active criteria.
  const COUNTRIES = [
    { code: 'CN', name: 'China', price: 2.38, fails: 'lead' },
    { code: 'MX', name: 'Mexico', price: 2.71, fails: 'logistics' },
    { code: 'CZ', name: 'Czechia', price: 2.86, fails: null },
    { code: 'DE', name: 'Germany', price: 3.17, fails: null },
    { code: 'US', name: 'USA', price: 3.64, fails: null },
  ];
  const WHY = { lead: 'Lead time 9 wks', logistics: 'Logistics 14%' };
  // The criteria are shared: the switches on the hero card and in the comparison block always agree.
  const crit = { lead: true, logistics: true };
  const onCrit = [];
  const critSwitches = [...document.querySelectorAll('.switch[data-crit]')];
  const isOut = (c) => !!c.fails && crit[c.fails];
  const topMatch = () => COUNTRIES.filter((c) => !isOut(c)).reduce((a, b) => (b.price < a.price ? b : a));
  critSwitches.forEach((s) => s.addEventListener('click', () => {
    crit[s.dataset.crit] = !crit[s.dataset.crit];
    critSwitches.forEach((x) => x.setAttribute('aria-checked', String(crit[x.dataset.crit])));
    onCrit.forEach((fn) => fn());
  }));

  // hero card: the marker moves to the country that wins under the chosen criteria
  const card = document.querySelector('.hero .w-price');
  if (card) {
    const X = { CN: 12, MX: 45, CZ: 60, DE: 91, US: 138 };   // marks on the scale (its SVG units)
    const value = card.querySelector('.value'), sub = card.querySelector('.sub'), pin = card.querySelector('.pin-on');
    const codes = [...card.querySelectorAll('.codes text')];
    onCrit.push(() => {
      const top = topMatch();
      value.textContent = `€${top.price.toFixed(2)}`;
      sub.textContent = `${top.name} · criteria met`;
      pin.style.transform = `translateX(${X[top.code] - X.CZ}px)`;
      codes.forEach((t) => t.classList.toggle('on', t.textContent === top.code));
    });
  }

  const loc = document.querySelector('.loc');
  if (loc) {
    const imgs = [...loc.querySelectorAll('.loc-img')];
    const tags = [...loc.querySelectorAll('.tag')];
    const cols = [...loc.querySelectorAll('.col')];
    const rows = [...loc.querySelectorAll('.ui-rank li')];
    const live = loc.querySelector('.match-live');
    let selected = null;

    const update = () => {
      const top = topMatch();
      const sel = selected || top;
      imgs.forEach((img) => img.classList.toggle('is-on', img.dataset.top === sel.code));
      tags.forEach((t) => {
        const c = COUNTRIES.find((x) => x.code === t.dataset.c);
        t.classList.toggle('is-top', c === top && c !== sel);
        t.classList.toggle('is-sel', c === sel);
        t.classList.toggle('is-out', isOut(c));
      });
      rows.forEach((li) => {
        const c = COUNTRIES.find((x) => x.code === li.dataset.c);
        const out = isOut(c);
        li.classList.toggle('is-top', c === top);
        li.classList.toggle('is-sel', c === sel);
        li.classList.toggle('is-out', out);
        li.querySelector('small').textContent = c === top ? 'Top match' : out ? WHY[c.fails] : 'criteria met';
        li.querySelector('button').setAttribute('aria-pressed', String(c === sel));
      });
      if (live) live.textContent = `Top match: ${top.name}, €${top.price.toFixed(2)}`
        + (sel !== top ? `. ${sel.name}, €${sel.price.toFixed(2)}` : '');
      imgs[0].alt = `Five price columns; the ${sel.name} column is orange`;
    };

    onCrit.push(() => { selected = null; update(); });
    const pick = (code) => {
      const c = COUNTRIES.find((x) => x.code === code);
      selected = selected === c ? null : c;
      update();
    };
    cols.forEach((b) => b.addEventListener('click', () => pick(b.dataset.c)));
    rows.forEach((li) => li.querySelector('button').addEventListener('click', () => pick(li.dataset.c)));
    const warm = () => imgs.forEach((img) => { img.loading = 'eager'; });
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { warm(); io.disconnect(); } }, { rootMargin: '600px' });
    const seen = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { loc.classList.add('is-live'); seen.disconnect(); } }, { threshold: .25 });
    seen.observe(loc);
    io.observe(loc);
    update();
  }

  // ---------- billing toggle ----------
  const billing = document.querySelector('.billing:not([data-own])');  // [data-own]: the pricing page runs its own
  if (billing) {
    const buttons = [...billing.querySelectorAll('button')];
    const swap = [...document.querySelectorAll('[data-yearly][data-monthly]')];
    buttons.forEach((b) => b.addEventListener('click', () => {
      const mode = b.dataset.bill;
      buttons.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      swap.forEach((el) => { el.textContent = el.dataset[mode]; });
    }));
  }
})();
