// pur4mance · home · interactions
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // other pages reuse this file: <html data-assets="../home/"> points img/… back to the home folder
  const ASSETS = document.documentElement.dataset.assets || '';

  // ---------- menu (≤1080 px) ----------
  const bar = document.querySelector('.bar');
  const menu = bar && bar.querySelector('.menu');
  if (menu) {
    const set = (open) => {
      bar.classList.toggle('is-open', open);
      menu.setAttribute('aria-expanded', String(open));
      menu.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    };
    menu.addEventListener('click', () => set(!bar.classList.contains('is-open')));
    bar.querySelectorAll('.nav a').forEach((a) => a.addEventListener('click', () => set(false)));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') set(false); });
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
      if (still) still.style.visibility = 'hidden';
      if (onTurn) onTurn(i * (360 / N));
    };
    const turnTo = (target, ms) => {
      cancelAnimationFrame(anim);
      const from = pos, t0 = performance.now();
      const step = (t) => {
        const k = Math.min(1, (t - t0) / ms);
        const e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        show(from + (target - from) * e);
        if (k < 1) anim = requestAnimationFrame(step);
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
    const end = () => { dragging = false; hit.classList.remove('is-dragging'); };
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

  // ---------- objects on white: real-time 3D (viewer3d.js, three.js), loaded when the first object comes near ----------
  // The stills (<img>) stay as the poster and as the fallback without WebGL.
  const gl3d = document.querySelectorAll('.obj3d[data-spin], [data-model]');
  if (gl3d.length && 'IntersectionObserver' in window) {
    const near = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      near.disconnect();
      import('./viewer3d.js').catch(() => {});
    }, { rootMargin: '900px 0px' });
    gl3d.forEach((el) => near.observe(el));
  }

  // ---------- closing: parts flow from right to left (a rendered loop, 3 s per part) ----------
  const flow = document.querySelector('.closing-plate');
  if (flow) {
    const v = flow.querySelector('.closing-video');
    const dots = [...flow.querySelectorAll('.flow-dots i')];
    const next = flow.querySelector('.flow-next');
    const TICK = 3, P = dots.length, DUR = TICK * P;
    let ff = 0;
    const ensure = () => { if (!v.getAttribute('src')) v.src = v.dataset.src; };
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
        if (reduce) return;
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
        if (goal === 0 ? t < 0.4 : t >= goal) { v.playbackRate = 1; sync(); return; }
        ff = requestAnimationFrame(step);
      };
      ff = requestAnimationFrame(step);
    };
    next.addEventListener('click', advance);
    v.addEventListener('click', advance);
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
  const loc = document.querySelector('.loc');
  if (loc) {
    const switches = [...loc.querySelectorAll('.switch[data-crit]')];
    const imgs = [...loc.querySelectorAll('.loc-img')];
    const tags = [...loc.querySelectorAll('.tag')];
    const cols = [...loc.querySelectorAll('.col')];
    const country = loc.querySelector('.match-country');
    const price = loc.querySelector('.match-price');
    const excluded = loc.querySelector('.excluded');
    const picked = loc.querySelector('.picked');
    const stage = loc.querySelector('.loc-stage');
    let selected = null;

    const update = () => {
      const active = new Set(switches.filter((s) => s.getAttribute('aria-checked') === 'true').map((s) => s.dataset.crit));
      const ok = COUNTRIES.filter((c) => !c.fails || !active.has(c.fails));
      const top = ok.reduce((a, b) => (b.price < a.price ? b : a));
      const sel = selected || top;
      imgs.forEach((img) => img.classList.toggle('is-on', img.dataset.top === sel.code));
      tags.forEach((t) => {
        const c = COUNTRIES.find((x) => x.code === t.dataset.c);
        t.classList.toggle('is-top', c === top && c !== sel);
        t.classList.toggle('is-sel', c === sel);
        t.classList.toggle('is-out', !!c.fails && active.has(c.fails));
      });
      cols.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.c === sel.code)));
      excluded.textContent = COUNTRIES.filter((c) => c.fails && active.has(c.fails)).map((c) => `${c.code} · ${WHY[c.fails]}`).join('   ');
      country.textContent = top.name;
      price.textContent = '€' + top.price.toFixed(2);
      if (sel !== top) {
        picked.hidden = false;
        picked.querySelector('.picked-country').textContent = sel.name;
        picked.querySelector('.picked-price').textContent = '€' + sel.price.toFixed(2);
        picked.querySelector('.picked-state').textContent = sel.fails && active.has(sel.fails) ? WHY[sel.fails] : 'criteria met';
      } else picked.hidden = true;
      imgs[0].alt = `Five price columns; the ${sel.name} column is orange`;
      if (stage.__api) stage.__api.select(sel.code);
    };

    switches.forEach((s) => s.addEventListener('click', () => {
      s.setAttribute('aria-checked', String(s.getAttribute('aria-checked') !== 'true'));
      selected = null;
      update();
    }));
    cols.forEach((b) => b.addEventListener('click', () => {
      const c = COUNTRIES.find((x) => x.code === b.dataset.c);
      selected = selected === c ? null : c;
      update();
    }));
    const warm = () => imgs.forEach((img) => { img.loading = 'eager'; });
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { warm(); io.disconnect(); } }, { rootMargin: '600px' });
    io.observe(loc);
    stage.addEventListener('gl-ready', update);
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
