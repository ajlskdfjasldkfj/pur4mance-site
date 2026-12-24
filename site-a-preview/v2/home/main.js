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

  // the first screen (the part that follows the cursor, its points, the casting film) lives in hero.js

  // ---------- objects on white: follow the pointer a little ----------
  if (!reduce) {
    document.querySelectorAll('.obj3d').forEach((el) => {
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

  // ---------- today vs. with pur4mance: the rows play one after another, once ----------
  document.querySelectorAll('[data-duel]').forEach((box) => {
    if (reduce) return;
    [...box.querySelectorAll('li')].forEach((li, i) => li.style.setProperty('--d', (i * .62).toFixed(2) + 's'));
    box.classList.add('is-armed');
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      io.disconnect();
      box.classList.add('is-run');
      box.classList.remove('is-armed');
    }, { threshold: .45 });
    io.observe(box);
  });

  // ---------- 40+ processes: the clip of the process whose name is lit ----------
  // the names take turns while the block is in view; a name under the pointer, focused or tapped stays
  document.querySelectorAll('[data-processes]').forEach((box) => {
    const dir = box.dataset.processes, view = box.querySelector('.processes-view'), still = view.querySelector('img');
    const names = [...box.querySelectorAll('[data-clip]')], clips = new Map();
    let cur = 0, held = false, seen = false, raf = 0;
    const clip = (i) => {
      const n = names[i].dataset.clip;
      if (!clips.has(n)) {
        const v = document.createElement('video');
        Object.assign(v, { muted: true, playsInline: true, preload: 'auto', src: `${dir}${n}.mp4` });
        v.setAttribute('aria-hidden', 'true');
        v.addEventListener('ended', () => {
          if (names[cur].dataset.clip !== n) return;
          if (held || document.hidden) { v.currentTime = 0; v.play().catch(() => {}); } else show((cur + 1) % names.length);
        });
        view.append(v);
        clips.set(n, v);
      }
      return clips.get(n);
    };
    const bar = () => {
      const v = clips.get(names[cur].dataset.clip);
      if (v && v.duration) names[cur].style.setProperty('--p', held ? 1 : Math.min(1, v.currentTime / v.duration).toFixed(3));
      raf = seen ? requestAnimationFrame(bar) : 0;
    };
    const show = (i) => {
      cur = i;
      names.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
      still.alt = names[i].textContent;
      if (reduce) { still.src = `${dir}${names[i].dataset.clip}.jpg`; return; }
      names[i].style.setProperty('--p', held ? 1 : 0);
      const v = clip(i);
      v.currentTime = 0;
      const on = () => { if (cur === i) clips.forEach((o) => { o.classList.toggle('is-now', o === v); if (o !== v) o.pause(); }); };
      v.addEventListener('playing', on, { once: true });
      v.play().catch(() => {});
      clip((i + 1) % names.length);          // the next one loads while this one plays
    };
    const hold = (i) => { held = true; if (i !== cur) show(i); else names[i].style.setProperty('--p', 1); };
    names.forEach((b, i) => {
      b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') hold(i); });
      b.addEventListener('click', () => hold(i));
      b.addEventListener('focus', () => { if (b.matches(':focus-visible')) hold(i); });
    });
    box.querySelector('.processes-list').addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') held = false; });
    if (reduce) return;
    new IntersectionObserver((es) => {
      const on = es[es.length - 1].isIntersecting;
      if (on === seen) return;
      seen = on;
      if (on) { if (!clips.size) show(cur); else clip(cur).play().catch(() => {}); if (!raf) raf = requestAnimationFrame(bar); }
      else clips.forEach((v) => v.pause());
    }, { threshold: .55 }).observe(box);
  });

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
        let wait = Number(fig.dataset.wait) || 0;       // ms: neighbours with the same motion start one after another
        const seen = new IntersectionObserver((es) => {
          visible = es.some((e) => e.isIntersecting);
          if (visible) { setTimeout(play, wait); wait = 0; }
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

  // ---------- real-time 3D: the resin block (viewer3d.js, three.js), the drawing, the app ----------
  // The modules start in idle time after the page has loaded (or at once when their block comes near), so the
  // WebGL start, the light, the models and the shaders are ready before the visitor scrolls to them.
  // The still images stay as the poster and as the fallback without WebGL.
  const modules = [];
  const cube = document.querySelector('.data2 [data-model]');
  if (cube) modules.push({ file: 'viewer3d.js', els: [cube] });
  // the closing block: the technical drawing, drawn live over the film
  const plates = [...document.querySelectorAll('.closing-plate')];
  if (plates.length) modules.push({ file: 'drawing3d.js', els: plates });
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
  const setCrit = (key, on, auto) => {
    if (crit[key] === on) return;
    crit[key] = on;
    critSwitches.forEach((x) => x.setAttribute('aria-checked', String(crit[x.dataset.crit])));
    onCrit.forEach((fn) => fn(auto));
  };
  critSwitches.forEach((s) => s.addEventListener('click', () => setCrit(s.dataset.crit, !crit[s.dataset.crit], false)));

  // hero panel: the marker moves to the country that wins under the chosen criteria, the price counts to its value
  const card = document.querySelector('.hero .w-price');
  if (card) {
    const value = card.querySelector('.value b'), sub = card.querySelector('.sub'), rows = [...card.querySelectorAll('.w-scale li')];
    const track = card.querySelector('.w-scale');
    let shown = 2.86, raf = 0;
    const show = () => {
      const top = topMatch();
      track.style.setProperty('--at', rows.findIndex((li) => li.dataset.c === top.code));
      rows.forEach((li) => {
        const c = COUNTRIES.find((x) => x.code === li.dataset.c);
        li.classList.toggle('is-on', c === top);
        li.classList.toggle('is-out', isOut(c));
      });
      sub.textContent = `${top.name} · criteria met`;
      cancelAnimationFrame(raf);
      const from = shown, t0 = performance.now(), ms = reduce ? 0 : 650;
      const step = (t) => {
        const k = ms ? Math.min(1, (t - t0) / ms) : 1;
        shown = from + (top.price - from) * (1 - Math.pow(1 - k, 3));
        value.textContent = shown.toFixed(2);
        if (k < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    };
    onCrit.push(show);
  }

  // The comparison is a set of short films (3d/scenes.py, sc_locfilm), 24 pictures a second. The columns grow; a glass
  // level rises and meets the lowest price first. A country that fails a criterion shakes and sinks; the level goes on to the
  // next one; the winner fills with orange. The tail of every film (after `run`) leads back to the full columns, where
  // the next film starts: so any change of the switches plays on without a cut.
  const loc = document.querySelector('.loc');
  if (loc) {
    const FILMS = {
      grow: { run: 32 },
      'cz-cn-mx': { run: 72, out: { CN: 15, MX: 29 }, win: 48 },
      cn: { run: 44, out: {}, win: 20 },
      'cn-mx': { run: 44, out: { MX: 18 }, win: 20 },
      'mx-cn': { run: 58, out: { CN: 15 }, win: 34 },
    };
    const stage = loc.querySelector('.loc-stage'), still = loc.querySelector('.loc-img'), list = loc.querySelector('.ui-rank');
    const tags = [...loc.querySelectorAll('.tag')], cols = [...loc.querySelectorAll('.col')], rows = [...loc.querySelectorAll('.ui-rank li')];
    const live = loc.querySelector('.match-live');
    const by = (code) => COUNTRIES.find((x) => x.code === code);
    const tagOf = (code) => tags.find((t) => t.dataset.c === code);
    const wanted = () => { const top = topMatch().code.toLowerCase(), o = COUNTRIES.filter(isOut).map((c) => c.code.toLowerCase()); return [top, ...o].join('-'); };
    let selected = null, films = null, cur = null, phase = 'wait', raf = 0, visible = false, touched = false;

    // the list on the right: best first, countries that are out go to the end
    const paint = (say) => {
      const top = topMatch();
      const order = [...COUNTRIES].sort((a, b) => (isOut(a) - isOut(b)) || a.price - b.price);
      const before = new Map(rows.map((li) => [li, li.getBoundingClientRect().top]));
      order.forEach((c) => list.append(rows.find((li) => li.dataset.c === c.code)));
      rows.forEach((li) => {
        const c = by(li.dataset.c), out = isOut(c);
        li.classList.toggle('is-top', c === top);
        li.classList.toggle('is-sel', c === selected);
        li.classList.toggle('is-out', out);
        li.querySelector('small').textContent = c === top ? 'Top match' : out ? WHY[c.fails] : c === selected ? `+€${(c.price - top.price).toFixed(2)} per part` : 'criteria met';
        li.querySelector('button').setAttribute('aria-pressed', String(c === selected));
        const d = before.get(li) - li.getBoundingClientRect().top;
        if (d && !reduce && li.animate) li.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 560, easing: 'ease-out' });
      });
      tags.forEach((t) => t.classList.toggle('is-sel', by(t.dataset.c) === selected));
      if (live && say) live.textContent = `Top match: ${top.name}, €${top.price.toFixed(2)}`;
    };
    // the price tags follow the film: `f` is the picture that shows
    const follow = (key, f) => {
      const F = FILMS[key], win = key.slice(0, 2).toUpperCase();
      tags.forEach((t) => {
        const c = t.dataset.c, back = f > F.run;
        t.classList.toggle('is-out', !back && F.out[c] !== undefined && f >= F.out[c]);
        t.classList.toggle('is-top', !back && c === win && f >= F.win);
      });
    };
    const show = (key) => Object.entries(films).forEach(([k, v]) => { v.classList.toggle('is-on', k === key); if (k !== key && !v.paused) v.pause(); });
    const playFrom = (key, frame, rate) => {
      const v = films[key];
      v.playbackRate = rate;
      if (frame !== null) v.currentTime = frame / 24;
      const p = v.play();
      if (p) p.catch(() => {});
    };
    const run = (key) => {
      cur = key; phase = 'run';
      playFrom(key, 0, 1); show(key);
      cancelAnimationFrame(raf); raf = requestAnimationFrame(tick);
    };
    const back = () => { phase = 'back'; playFrom(cur, null, 1.5); cancelAnimationFrame(raf); raf = requestAnimationFrame(tick); };
    const tick = () => {
      const v = films[cur], f = v.currentTime * 24, F = FILMS[cur];
      if (cur === 'grow') tags.forEach((t, i) => t.classList.toggle('is-in', f > 6 + i * 3.4));
      else follow(cur, f);
      const over = v.ended || f >= (phase === 'back' ? F.run + 13.4 : F.run - 0.5);
      if (over) {
        if (cur === 'grow') { tags.forEach((t) => t.classList.add('is-in')); run(wanted()); return; }
        if (phase === 'back') { run(wanted()); return; }
        v.pause(); phase = 'hold';
        if (wanted() !== cur) back(); else plan();
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    const change = () => {
      if (!films) return;
      if (reduce) { stand(); return; }
      if (phase === 'hold') back(); else if (phase === 'run' && cur !== 'grow') films[cur].playbackRate = 2.6;
    };
    // reduced motion: the last picture of the film, without playing it
    const stand = () => { cur = wanted(); const v = films[cur]; v.currentTime = (FILMS[cur].run - 1) / 24; show(cur); tags.forEach((t) => t.classList.add('is-in')); follow(cur, FILMS[cur].run); };

    // until the visitor takes over, the block shows by itself what the criteria do
    const DEMO = [['logistics', false], ['lead', false], ['logistics', true], ['lead', true]];
    let demo = 0, timer = 0;
    const plan = () => {
      clearTimeout(timer);
      if (touched || reduce) return;
      timer = setTimeout(() => {
        if (touched || !visible) return;
        const [k, on] = DEMO[demo++ % DEMO.length];
        setCrit(k, on, true);
      }, 3400);
    };
    ['pointerdown', 'keydown'].forEach((t) => document.addEventListener(t, (e) => { if (loc.contains(e.target) || (e.target.closest && e.target.closest('[data-crit]'))) { touched = true; clearTimeout(timer); } }, true));
    loc.addEventListener('pointerenter', () => clearTimeout(timer));
    loc.addEventListener('pointerleave', () => { if (phase === 'hold') plan(); });

    onCrit.push((auto) => { selected = null; paint(!auto); change(); });
    const pick = (code) => { const c = by(code); selected = selected === c || c === topMatch() ? null : c; paint(false); };
    cols.forEach((b) => b.addEventListener('click', () => pick(b.dataset.c)));
    rows.forEach((li) => li.querySelector('button').addEventListener('click', () => pick(li.dataset.c)));

    const load = () => {
      films = {};
      return Promise.all(Object.keys(FILMS).map((k) => new Promise((res) => {
        const v = document.createElement('video');
        v.className = 'loc-film'; v.muted = true; v.playsInline = true; v.preload = 'auto'; v.tabIndex = -1; v.setAttribute('aria-hidden', 'true');
        v.src = `${ASSETS}img/loc-${k}.mp4`;
        v.addEventListener('loadeddata', () => res(true), { once: true });
        v.addEventListener('error', () => res(false), { once: true });
        still.after(v);
        films[k] = v;
      })));
    };
    const near = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      near.disconnect();
      load().then((ok) => {
        if (!ok.every(Boolean)) { Object.values(films).forEach((v) => v.remove()); films = null; tags.forEach((t) => t.classList.add('is-in')); return; }
        loc.classList.add('has-films');
        if (reduce) { stand(); return; }
        show('grow');
        const seen = new IntersectionObserver((xs) => {
          visible = xs[xs.length - 1].isIntersecting;
          if (!visible) { clearTimeout(timer); return; }
          if (phase === 'wait') { phase = 'run'; cur = 'grow'; playFrom('grow', 0, 1); raf = requestAnimationFrame(tick); } else if (phase === 'hold') plan();
        }, { threshold: 0.45 });
        seen.observe(stage);
      });
    }, { rootMargin: '900px' });
    near.observe(loc);
    paint(false);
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
