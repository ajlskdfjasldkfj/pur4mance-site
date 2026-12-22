// pur4mance · app showcase.
// Fills every [data-appshow] block with the app screens from appshow.html (HTML/CSS, no screenshots):
// a window with the desktop screens and step tabs (on phones: a phone with the mobile screens).
// The small films in the screens (processes, the part, the request) play only while their screen is shown.
// A demo cursor walks through each screen (clicks toggles, tabs, buttons) and the show moves on by itself.
// It pauses while the mouse is over the window, when the block is off screen and when the tab is hidden;
// the button under the window stops and starts it.
// On phones (up to 760 px) only the phone is shown: tap the dashes or swipe to change the screen.
// Loaded by main.js when a showcase comes near the screen.

const BASE = new URL('./', import.meta.url).href;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const phoneMQ = matchMedia('(max-width: 760px)');

// what the cursor does on each screen: s = target, c = click it, h = rest on it, f = focus field, w = wait after (ms)
const SCRIPTS = {
  dash: { start: 700, steps: [{ s: '.as-stat:nth-child(4)', h: 1, w: 500 }, { s: '.as-proj:nth-child(1)', h: 1, w: 800 }, { s: '.as-up .as-btn', c: 1, w: 200 }] },
  upload: { start: 1700, steps: [{ s: '.as-in-hot', f: 1, w: 900 }, { s: '.as-panel .as-btn', c: 1, w: 200 }] },
  proc: { start: 700, steps: [{ s: '.as-pc:nth-child(2) .as-tg', c: 1, w: 500 }, { s: '.as-pc:nth-child(3) .as-tg', c: 1, w: 700 }, { s: '.as-panel .as-btn', c: 1, w: 200 }] },
  cplx: { start: 700, steps: [{ s: '.as-seg[data-pre] span:nth-child(3)', c: 1, w: 700 }, { s: '.as-cb[data-pre]', c: 1, w: 600 }, { s: '.as-btn[data-go]', c: 1, w: 200 }] },
  test: { start: 700, steps: [{ s: '.as-seg[data-pre] span:nth-child(1)', c: 1, w: 600 }, { s: '.as-tg[data-pre]', c: 1, w: 700 }, { s: '.as-btn[data-go]', c: 1, w: 200 }] },
  result: { start: 1400, steps: [{ s: '.as-sup li.best', h: 1, w: 1300 }, { s: '.as-cost li.hot', h: 1, w: 900 }, { s: '.as-rtabs [data-go="compare"]', c: 1, w: 200 }] },
  compare: { start: 1000, steps: [{ s: '.as-tbl li.best', h: 1, w: 1400 }, { s: '.as-best .as-btn', c: 1, w: 200 }] },
  sent: { start: 4700, steps: [{ s: '.as-sent-c div:nth-child(2)', h: 1, w: 1900 }, { s: '.as-btn', c: 1, w: 200 }] },
};
const MOVE = 900;      // cursor travel (matches the CSS transition)
const PHONE_DWELL = 4200;
const MLABEL = { m1: 'Upload', m2: 'Technology', m3: 'Part data', m4: 'Processes', m5: 'Testing', m6: 'Result', m7: 'Request sent' };

const src = await (await fetch(BASE + 'appshow.html')).text();
const doc = new DOMParser().parseFromString(src.split('@@/').join(BASE), 'text/html');
if (!document.getElementById('as-sprite')) document.body.append(document.importNode(doc.getElementById('as-sprite'), true));
const sideTpl = doc.querySelector('[data-tpl="side"]');

function setSeg(seg, i) {
  const items = [...seg.children];
  seg.style.setProperty('--n', items.length);
  seg.style.setProperty('--i', i);
  items.forEach((x, k) => x.classList.toggle('on', k === i));
  const note = seg.parentElement.querySelector('.as-qnote');
  if (note && seg.hasAttribute('data-pre')) note.style.opacity = i === items.length - 1 ? '1' : '0';
}

function setProc(card, on) {
  const scr = card.closest('.as-scr');
  card.classList.toggle('sel', on);
  card.querySelector('.as-tg').classList.toggle('on', on);
  const chips = scr.querySelector('.as-chips');
  let chip = [...chips.children].find((c) => c.textContent === card.dataset.p);
  if (!chip && on) { chip = document.createElement('span'); chip.textContent = card.dataset.p; chips.append(chip); }
  if (chip) chip.classList.toggle('off', !on);
}

function make(name) {
  const el = document.importNode(doc.querySelector(`[data-scr="${name}"]`), true);
  if (el.classList.contains('as-scr')) el.prepend(document.importNode(sideTpl, true));
  el.classList.add('as-slide');
  el.setAttribute('aria-hidden', 'true');
  el.querySelectorAll('.as-seg').forEach((s) => setSeg(s, +(s.dataset.i || 0)));
  el.querySelectorAll('video').forEach((v) => { v.muted = true; if (reduce && v.dataset.still) v.poster = v.dataset.still; });
  return el;
}

// the state before the cursor acts (the screens are written in their final state)
function pre(el) {
  if (reduce) return;
  el.querySelectorAll('[data-pre]').forEach((x) => {
    if (x.classList.contains('as-seg')) setSeg(x, +x.dataset.pre);
    else if (x.classList.contains('as-pc')) setProc(x, false);
    else x.classList.remove('on');
  });
}

// clicks inside a screen (by the demo cursor or by the visitor)
function act(e, show) {
  const t = e.target;
  const go = t.closest('[data-go]');
  const seg = t.closest('.as-seg > span');
  const pc = t.closest('.as-pc');
  const mpc = t.closest('.as-m-pc');
  if (seg) setSeg(seg.parentElement, [...seg.parentElement.children].indexOf(seg));
  else if (pc) setProc(pc, !pc.classList.contains('sel'));
  else if (mpc && mpc.querySelector('.as-rad')) mpc.parentElement.querySelectorAll('.as-m-pc').forEach((c) => {
    c.classList.toggle('sel', c === mpc); c.querySelector('.as-rad').classList.toggle('on', c === mpc);
  });
  else if (mpc) { const tg = mpc.querySelector('.as-tg'); tg.classList.toggle('on'); mpc.classList.toggle('sel', tg.classList.contains('on')); }
  else if (t.closest('.as-tg')) t.closest('.as-tg').classList.toggle('on');
  else if (t.closest('.as-cbr')) t.closest('.as-cbr').querySelector('.as-cb').classList.toggle('on');
  else if (t.closest('.as-in')) focusIn(t.closest('.as-in'));
  if (go) show.goName(go.dataset.go, e.isTrusted);
}

function focusIn(el) {
  el.classList.add('is-focus');
  setTimeout(() => el.classList.remove('is-focus'), 1100);
}

// turn a screen on; when it is already on, turn it off for one frame so its live details play again
function restart(el) {
  if (!el.classList.contains('is-on')) { el.classList.add('is-on'); return; }
  el.classList.remove('is-on');
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('is-on')));
}

const ICONS = '<svg class="i-pause" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 3.5h2.4v9H4.5zM9.1 3.5h2.4v9H9.1z"/></svg>'
  + '<svg class="i-play" viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.2v9.6L12.6 8z"/></svg>';
let uid = 0;

// arrow keys move along a row of tabs
function arrows(tabs, go) {
  tabs.forEach((b, k) => b.addEventListener('keydown', (e) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const j = (k + d + tabs.length) % tabs.length;
    go(j); tabs[j].focus();   // first go: it opens the step the tab is in
  }));
}

class Show {
  constructor(host) {
    this.host = host;
    this.names = host.dataset.appshow.split(',');
    this.mmap = (host.dataset.m || '').split(',').filter(Boolean);
    this.mseq = (host.dataset.mobile || host.dataset.m || '').split(',').filter(Boolean);
    this.mseq = [...new Set(this.mseq)];
    this.tabs = [...host.querySelectorAll('.as-tabs button')];
    this.view = host.querySelector('.as-view');
    this.scale = host.querySelector('.as-scale');
    this.pview = host.querySelector('.as-pview');
    this.pscale = host.querySelector('.as-pscale');
    this.mlabel = host.querySelector('.as-mlabel');
    this.title = document.createElement('b');
    if (this.tabs.length > 1) host.querySelector('.as-chrome').append(this.title);
    this.parts = [...host.querySelectorAll('.as-parts li')].map((li) => ({ li, on: li.dataset.on.split(',') }));
    this.i = -1; this.mi = -1; this.pm = -1;
    this.inView = false; this.hover = false; this.off = false; this.timer = 0; this.left = 0; this.fn = null; this.t0 = 0;

    this.slides = this.names.map((n) => { const s = make(n); this.scale.append(s); return s; });
    this.cur = document.createElement('span');
    this.cur.className = 'as-cur';
    this.cur.setAttribute('aria-hidden', 'true');
    this.cur.innerHTML = '<svg viewBox="0 0 24 24"><use href="#as-i-cursor"/></svg>';
    this.scale.append(this.cur);
    this.phones = {};
    [...new Set([...this.mmap, ...this.mseq])].forEach((n) => { this.phones[n] = make(n); this.pscale.append(this.phones[n]); });

    const mt = host.querySelector('.as-mtabs');
    this.mtabs = this.mseq.map((n, k) => {
      const b = document.createElement('button');
      b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-label', MLABEL[n] || n);
      b.addEventListener('click', () => this.phoneGo(k, true));
      mt.append(b);
      return b;
    });

    arrows(this.mtabs, (j) => this.phoneGo(j, true));
    this.panel(host.querySelector('.as-win'), this.tabs);
    this.panel(host.querySelector('.as-phone'), this.mtabs);
    this.controls(host);

    new ResizeObserver(() => {
      if (this.view.clientWidth) this.scale.style.setProperty('--k', this.view.clientWidth / 1440);
      if (this.pview.clientWidth) this.pscale.style.setProperty('--pk', this.pview.clientWidth / 390);
    }).observe(host);

    this.scale.addEventListener('click', (e) => act(e, this));
    this.pscale.addEventListener('click', (e) => act(e, this));
    this.tabs.forEach((b, k) => b.addEventListener('click', () => this.go(k)));
    arrows(this.tabs, (j) => this.go(j));
    this.parts.forEach((p) => p.li.querySelector('button').addEventListener('click', () => this.partGo(p)));
    const stage = host.querySelector('.as-stage');
    stage.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { this.hover = true; this.sync(); } });
    stage.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { this.hover = false; this.sync(); } });

    // swipe on the phone
    let x0 = null, y0 = 0;
    this.pview.addEventListener('pointerdown', (e) => { x0 = e.clientX; y0 = e.clientY; });
    this.pview.addEventListener('pointerup', (e) => {
      if (x0 === null) return;
      const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.3 && phoneMQ.matches) this.phoneGo(this.mi + (dx < 0 ? 1 : -1), true);
    });
    this.pview.addEventListener('pointercancel', () => { x0 = null; });

    new IntersectionObserver((es) => {
      this.inView = es[es.length - 1].isIntersecting;
      if (this.inView && this.i < 0) { this.go(0); this.phoneGo(0); }
      this.sync();
    }, { threshold: .2 }).observe(host);
    document.addEventListener('visibilitychange', () => this.sync());
    phoneMQ.addEventListener('change', () => { this.stop(); this.sync(); if (!phoneMQ.matches) this.go(this.i); else this.phoneGo(this.mi); });
  }

  get running() { return this.inView && !this.hover && !this.off && !document.hidden && !reduce; }

  // the window (or the phone) is the panel its tabs switch
  panel(box, tabs) {
    if (!box || tabs.length < 2) return;
    box.id = `as-panel-${++uid}`;
    box.setAttribute('role', 'tabpanel');
    tabs.forEach((b, k) => { b.id = `${box.id}-tab-${k}`; b.setAttribute('aria-controls', box.id); });
    box.setAttribute('aria-labelledby', tabs[0].id);
    tabs.panel = box;
  }

  // pause / play, next to the note under the window
  controls(host) {
    if (reduce) return;   // nothing moves by itself then
    const bar = document.createElement('div');
    bar.className = 'as-ctl';
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'as-pause'; b.innerHTML = ICONS;
    b.setAttribute('aria-label', 'Pause');
    b.addEventListener('click', () => {
      this.off = !this.off;
      b.classList.toggle('is-off', this.off);
      b.setAttribute('aria-label', this.off ? 'Play' : 'Pause');
      if (this.off) this.stop();
      this.sync();
    });
    const note = host.querySelector('.as-note');
    if (note) { note.replaceWith(bar); bar.append(b, note); } else { host.append(bar); bar.append(b); }
  }

  // ---------- pausable timer ----------
  later(fn, ms) { clearTimeout(this.timer); this.fn = fn; this.left = ms; this.t0 = performance.now(); if (this.running) this.timer = setTimeout(() => this.fire(), ms); }
  fire() { const f = this.fn; this.fn = null; if (f) f(); }
  stop() { clearTimeout(this.timer); if (this.fn) this.left = Math.max(0, this.left - (performance.now() - this.t0)); }
  sync() {
    const run = this.running;
    this.host.classList.toggle('is-run', run || this.hover);
    this.host.classList.toggle('is-paused', !run);
    clearTimeout(this.timer);
    if (run && this.fn) { this.t0 = performance.now(); this.timer = setTimeout(() => this.fire(), this.left); }
    this.films();
  }

  // the films of the screen on show play (also while the mouse rests on the window), all others stop
  films() {
    const on = this.inView && !this.off && !document.hidden && !reduce;
    const live = phoneMQ.matches ? this.phones[this.pm] : this.slides[this.i];
    this.host.querySelectorAll('.as-slide video').forEach((v) => {
      if (on && live && live.contains(v)) { if (v.paused) v.play().catch(() => {}); } else if (!v.paused) v.pause();
    });
  }

  // ---------- the steps above the window: the one on screen is marked, a click opens its first screen ----------
  part(name) {
    const k = this.parts.findIndex((p) => p.on.includes(name));
    this.parts.forEach((p, j) => {
      p.li.classList.toggle('is-done', j < k);
      p.li.classList.toggle('is-now', j === k);
      if (j === k) p.li.setAttribute('aria-current', 'step'); else p.li.removeAttribute('aria-current');
    });
    return k;
  }
  partGo(p) {
    const phone = phoneMQ.matches, seq = phone ? this.mseq : this.names;
    const k = seq.indexOf(p.on.find((n) => seq.includes(n)));
    if (k < 0) return;
    if (!phone) { this.go(k); return; }
    this.phoneGo(k, true);
    // the row of steps goes under the header when the phone is not fully on screen
    if (this.host.querySelector('.as-stage').getBoundingClientRect().bottom > innerHeight) p.li.querySelector('h3').scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
  }

  // ---------- desktop window ----------
  goName(name, byVisitor) {
    if (phoneMQ.matches || name.startsWith('m')) { this.phoneGo(this.mseq.indexOf(name) < 0 ? this.mi + 1 : this.mseq.indexOf(name), byVisitor); return; }
    const k = this.names.indexOf(name);
    this.go(k < 0 ? (this.i + 1) % this.names.length : k);
  }

  go(k) {
    if (k < 0) k = 0;
    this.stop(); this.fn = null;
    const prev = this.slides[this.i];
    const next = this.slides[k];
    if (prev && prev !== next) prev.classList.remove('is-on');
    pre(next);
    restart(next);
    this.i = k;
    const step = phoneMQ.matches ? -1 : this.part(this.names[k]);
    if (this.tabs[k]) this.title.textContent = this.tabs[k].textContent;
    if (step >= 0) { const n = document.createElement('em'); n.textContent = step + 1; this.title.prepend(n); }
    next.querySelectorAll('video[data-still]').forEach((v) => { if (v.currentTime) v.currentTime = 0; });   // from the start, in step with "Sent"
    this.films();
    const script = SCRIPTS[this.names[k]] || { start: 0, steps: [] };
    const dur = script.start + script.steps.reduce((t, s) => t + MOVE + (s.c ? 260 : 0) + s.w, 0) + 400;
    this.tabs.forEach((b, j) => {
      b.setAttribute('aria-selected', String(j === k));
      b.tabIndex = j === k ? 0 : -1;
      if (j === k && this.tabs.panel) this.tabs.panel.setAttribute('aria-labelledby', b.id);
      if (j === k) {
        b.style.setProperty('--dur', dur + 'ms');
        const row = b.closest('.as-tabs');   // a row wider than the screen (tablet): keep the tab in view
        if (row.scrollWidth > row.clientWidth + 1) row.scrollTo({ left: row.scrollLeft + b.getBoundingClientRect().left - row.getBoundingClientRect().left - row.clientWidth / 3, behavior: reduce ? 'auto' : 'smooth' });
        const bar = b.querySelector('i');
        bar.style.animation = 'none';
        requestAnimationFrame(() => { bar.style.animation = ''; });
      }
    });
    if (this.mmap.length && !phoneMQ.matches) this.phoneShow(this.mmap[k]);
    if (reduce) return;
    this.cur.classList.remove('is-shown');
    this.run(script, 0);
  }

  run(script, n) {
    if (n === 0) { this.later(() => this.run(script, 1), script.start); return; }
    const step = script.steps[n - 1];
    const scr = this.slides[this.i];
    if (!step) { this.later(() => this.go((this.i + 1) % this.names.length), 400); return; }
    const el = scr.querySelector(step.s);
    if (!el) { this.run(script, n + 1); return; }
    const k = this.view.clientWidth / 1440 || 1;
    const r = el.getBoundingClientRect(), s = scr.getBoundingClientRect();
    const x = (r.left - s.left) / k + Math.min(r.width / k * .55, 160);
    const y = (r.top - s.top) / k + r.height / k * .6;
    this.cur.style.setProperty('--x', x + 'px');
    this.cur.style.setProperty('--y', y + 'px');
    this.cur.classList.add('is-shown');
    this.later(() => {
      if (step.h) { el.classList.add('is-hov'); setTimeout(() => el.classList.remove('is-hov'), step.w + 300); }
      if (step.f) focusIn(el);
      if (!step.c) { this.later(() => this.run(script, n + 1), step.w); return; }
      this.cur.classList.remove('is-click'); void this.cur.offsetWidth; this.cur.classList.add('is-click');
      el.classList.add('is-press');
      this.later(() => {
        el.classList.remove('is-press');
        const idx = this.i;
        el.click();
        if (this.i === idx) this.later(() => this.run(script, n + 1), step.w);
      }, 260);
    }, MOVE);
  }

  // ---------- phone ----------
  phoneShow(name) {
    const el = this.phones[name];
    if (!el || this.pm === name) return;
    if (this.phones[this.pm]) this.phones[this.pm].classList.remove('is-on');
    pre(el); restart(el);
    this.pm = name;
    el.querySelectorAll('video[data-still]').forEach((v) => { if (v.currentTime) v.currentTime = 0; });   // from the start, in step with "Sent"
    this.films();
  }

  phoneGo(k, byVisitor) {
    if (!this.mseq.length) return;
    k = (k + this.mseq.length) % this.mseq.length;
    this.mi = k;
    const name = this.mseq[k];
    if (this.pm === name) restart(this.phones[name]); else this.phoneShow(name);
    this.mtabs.forEach((b, j) => { b.setAttribute('aria-selected', String(j === k)); b.tabIndex = j === k ? 0 : -1; });
    if (this.mtabs.panel) this.mtabs.panel.setAttribute('aria-labelledby', this.mtabs[k].id);
    const step = phoneMQ.matches ? this.part(name) : -1;
    if (this.mlabel) {
      this.mlabel.textContent = MLABEL[name] || '';
      if (step >= 0) this.mlabel.dataset.step = step + 1;
    }
    if (!phoneMQ.matches || reduce) return;
    this.stop(); this.fn = null;
    const dwell = name === 'm7' ? 7600 : PHONE_DWELL;   // the request scene tells its story once
    this.later(() => this.phoneGo(this.mi + 1), byVisitor ? dwell * 2 : dwell);
  }
}

document.querySelectorAll('[data-appshow]').forEach((host) => { if (!host.dataset.ready) { host.dataset.ready = '1'; new Show(host); } });
