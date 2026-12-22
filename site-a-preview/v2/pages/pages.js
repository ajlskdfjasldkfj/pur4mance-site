// pur4mance · other pages · pricing modes, machine hour rate, checklist, contact form
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const press = (group, on) => group.forEach((b) => b.setAttribute('aria-pressed', String(b === on)));

  // ---------- pricing: monthly · yearly · one-time ----------
  const modes = $('[data-modes]');
  if (modes) {
    const buttons = $$('[data-mode]', modes);
    const hint = $('.mode-hint', modes);
    const set = (mode) => {
      press(buttons, buttons.find((b) => b.dataset.mode === mode));
      hint.textContent = hint.dataset[mode];
      const once = mode === 'once';
      $$('[data-panel]').forEach((p) => { p.hidden = (p.dataset.panel === 'once') !== once; });
      if (once) return;
      $$('[data-yearly][data-monthly]').forEach((el) => { el.textContent = el.dataset[mode]; });
      $$('[data-mode-show]').forEach((el) => { el.hidden = el.dataset.modeShow !== mode; });
    };
    buttons.forEach((b) => b.addEventListener('click', () => set(b.dataset.mode)));
    const scopes = $$('[data-scope]');
    scopes.forEach((b) => b.addEventListener('click', () => {
      press(scopes, b);
      $$('[data-scope-text]').forEach((el) => { el.textContent = b.dataset.scope; });
    }));
  }

  // ---------- line drawings: they move while they are in view ----------
  const draws = $$('.draw');
  if (draws.length && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const set = (el, on) => { el.classList.toggle('is-live', on); const s = $('svg', el); if (on) s.unpauseAnimations(); else s.pauseAnimations(); };
    const io = new IntersectionObserver((es) => es.forEach((e) => set(e.target, e.isIntersecting)), { threshold: 0.3 });
    draws.forEach((el) => { set(el, false); io.observe(el); });
  } else draws.forEach((el) => $('svg', el).pauseAnimations());

  // ---------- should-cost guide: the part opens into six slices; every cost element lifts its slice ----------
  // 62 pictures (home/3d/scenes.py, sc_guide): 26 for the opening, then 6 for every slice that rises.
  const guide = $('[data-guide]');
  if (guide) {
    const OPEN = 26, LIFT = 6, TOP = [[30.8, 36.2], [41.4, 18.4], [46.9, 12.2], [51.3, 13.4], [64.2, 24.9], [69.8, 50.6]];   // the top of the raised slice, % of the picture
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const cv = $('canvas', guide), c = cv.getContext('2d'), tag = $('.g-tag', guide), buttons = $$('[data-guide-list] button');
    const url = (f) => `${guide.dataset.guide}f_${String(f + 1).padStart(4, '0')}.webp`;
    const blobs = new Map(), maps = new Map();
    const blob = (f) => { if (!blobs.has(f)) blobs.set(f, fetch(url(f)).then((r) => { if (!r.ok) throw 0; return r.blob(); })); return blobs.get(f); };
    const bitmap = (f) => {
      if (!maps.has(f)) maps.set(f, blob(f).then((b) => createImageBitmap(b)).catch(() => { maps.delete(f); return null; }));
      const m = maps.get(f); maps.delete(f); maps.set(f, m);
      if (maps.size > 22) { const [k0, old] = maps.entries().next().value; maps.delete(k0); old.then((im) => im && im.close()); }
      return m;
    };
    const show = async (f) => { const im = await bitmap(f); if (!im) return; c.clearRect(0, 0, 1440, 960); c.drawImage(im, 0, 0); guide.classList.add('is-live'); };
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    let up = -1, want = -1, busy = false, seen = false, hand = false, timer = 0;
    const label = (k) => {
      buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === k)));
      if (k < 0) { tag.classList.remove('is-on'); return; }
      tag.textContent = $('b', buttons[k]).textContent;
      tag.style.setProperty('--x', `${TOP[k][0]}%`); tag.style.setProperty('--y', `${TOP[k][1]}%`);
      tag.classList.add('is-on');
    };
    // one slice goes down, the next one rises; the last wish wins
    const go = async () => {
      if (busy) return;
      busy = true;
      while (up !== want) {
        if (up >= 0) { tag.classList.remove('is-on'); for (let i = LIFT - 2; i >= -1; i -= calm ? LIFT : 1) { await show(i < 0 ? OPEN - 1 : OPEN + up * LIFT + i); await wait(20); } }
        up = -1;
        const k = want;
        if (k >= 0) { label(k); tag.classList.remove('is-on'); for (let i = calm ? LIFT - 1 : 0; i < LIFT; i++) { await show(OPEN + k * LIFT + i); await wait(28); } up = k; label(k); }
      }
      busy = false;
    };
    const pick = (k) => { want = k; if (opened) go(); else label(k); };
    const next = () => { clearTimeout(timer); if (calm || hand || !seen) return; timer = setTimeout(() => { pick((want + 1) % 6); next(); }, 2300); };
    let opened = false;
    const open = async () => {
      if (calm) { await show(OPEN - 1); opened = true; return; }
      for (let i = 0; i < OPEN; i++) blob(i).catch(() => {});
      await Promise.all([...Array(8).keys()].map(bitmap));
      for (let i = 0; i < OPEN; i++) { const t = performance.now(); if (i + 5 < OPEN) bitmap(i + 5); await show(i); await wait(Math.max(4, 38 - (performance.now() - t))); }
      opened = true;
      for (let i = OPEN; i < OPEN + 36; i++) blob(i).catch(() => {});
      if (want >= 0) go(); else { pick(0); next(); }
    };
    buttons.forEach((b, k) => {
      b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { hand = true; clearTimeout(timer); pick(k); } });
      b.addEventListener('click', () => { hand = true; clearTimeout(timer); pick(k); });
      b.addEventListener('focus', () => { if (b.matches(':focus-visible')) { hand = true; clearTimeout(timer); pick(k); } });
    });
    $('[data-guide-list]').addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { hand = false; next(); } });
    let first = true;
    new IntersectionObserver((es) => {
      seen = es[es.length - 1].isIntersecting;
      if (seen && first) { first = false; open(); } else if (seen && opened) next(); else clearTimeout(timer);
    }, { threshold: 0.3 }).observe(guide);
  }

  // ---------- machine hour rate ----------
  const calc = $('[data-calc]');
  if (calc) {
    const eur = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const eur0 = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
    const int = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });
    // 350,000 and 350 000 are thousands; 0,20 is a decimal comma
    const num = (s) => {
      s = String(s || '').replace(/[\s€%]/g, '');
      if (!s) return 0;
      if (s.includes(',') && s.includes('.')) s = s.replace(/,/g, '');
      else if (/^\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, '');
      else s = s.replace(',', '.');
      const v = parseFloat(s);
      return Number.isFinite(v) ? v : 0;
    };
    const shiftBtns = $$('[data-shifts]', calc);
    let shifts = 2;
    shiftBtns.forEach((b) => b.addEventListener('click', () => { shifts = Number(b.dataset.shifts); press(shiftBtns, b); update(); }));

    // sliders: each one walks a list of values ("10000 5000 100000 ..." = from, step, up to, step, ..., max)
    const round = (x) => Math.round(x * 1e6) / 1e6;
    const sliders = $$('.sl', calc).map((el) => {
      const range = $('input[type=range]', el);
      const label = $('label', el);
      const sc = el.dataset.scale.split(' ').map(Number);
      const list = [sc[0]];
      for (let i = 1; i < sc.length; i += 2) {
        for (let x = list[list.length - 1]; x < sc[i + 1] - 1e-9;) { x = round(x + sc[i]); list.push(x); }
      }
      const dec = Math.max(0, ...sc.filter((_, i) => i % 2).map((st) => (String(st).split('.')[1] || '').length));
      const fmt = el.dataset.fmt, unit = el.dataset.unit;
      const nf = new Intl.NumberFormat('en-GB', { maximumFractionDigits: dec });
      const show = (v) => (fmt === 'eur' ? (dec ? eur : eur0).format(v)
        : fmt === 'pct' ? `${nf.format(v)}%` : unit ? `${nf.format(v)} ${unit}` : nf.format(v));
      const near = (v) => list.reduce((best, x, i) => (Math.abs(x - v) < Math.abs(list[best] - v) ? i : best), 0);
      const head = document.createElement('div');
      head.className = 'sl-head';
      head.innerHTML = '<button type="button" class="sl-val"></button>'
        + '<span class="sl-step" aria-hidden="true"><button type="button" tabindex="-1" data-d="-1">−</button><button type="button" tabindex="-1" data-d="1">+</button></span>';
      range.before(head);
      const val = $('.sl-val', head);
      label.id = `${range.id}-l`;
      val.id = `${range.id}-v`;
      val.setAttribute('aria-labelledby', `${label.id} ${val.id}`);
      range.min = 0; range.max = list.length - 1; range.step = 1;
      const s = { name: range.name, v: Number(el.dataset.v), min: list[0], max: list[list.length - 1] };
      s.set = (v, idx) => {
        s.v = Math.min(s.max, Math.max(s.min, v));
        const i = idx ?? near(s.v);
        range.value = i;
        const text = show(s.v);
        val.textContent = text;
        range.setAttribute('aria-valuetext', text);
        el.style.setProperty('--f', (i / (list.length - 1)).toFixed(4));
        el.classList.toggle('is-zero', s.v === 0);
      };
      range.addEventListener('input', () => { const i = Number(range.value); s.set(list[i], i); update(); });
      $$('[data-d]', head).forEach((b) => b.addEventListener('click', () => {
        const d = Number(b.dataset.d);
        const next = d > 0 ? list.find((x) => x > s.v + 1e-9) : [...list].reverse().find((x) => x < s.v - 1e-9);
        if (next !== undefined) { s.set(next); update(); }
      }));
      // fine-tuning: tap the value to type an exact one
      val.addEventListener('click', () => {
        const ed = document.createElement('input');
        ed.className = 'sl-edit';
        ed.setAttribute('inputmode', 'decimal');
        ed.setAttribute('aria-labelledby', label.id);
        ed.value = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 6 }).format(s.v);
        val.hidden = true;
        val.after(ed);
        ed.focus(); ed.select();
        let done = false;
        const close = (keep) => {
          if (done) return;
          done = true;
          if (keep && ed.value.trim() !== '') { s.set(num(ed.value)); update(); }
          ed.remove();
          val.hidden = false;
          val.focus();
        };
        ed.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { e.preventDefault(); close(true); }
          if (e.key === 'Escape') close(false);
        });
        ed.addEventListener('blur', () => close(true));
      });
      s.set(s.v);
      return s;
    });
    const out = (k) => $(`[data-out="${k}"]`, calc);
    const LEVELS = [50, 60, 70, 80, 90];
    const run = () => {
      const v = Object.fromEntries(sliders.map((x) => [x.name, x.v]));
      const hoursAt = (u) => shifts * v.days * v.hours * u / 100;
      const H = hoursAt(v.util);
      const costs = [
        ['Depreciation', v.life > 0 ? (v.value - v.residual) / v.life : 0],
        ['Interest', (v.value + v.residual) / 2 * v.rate / 100],
        ['Floor space', v.area * v.rent * 12],
        ['Energy', v.kw * v.load / 100 * H * v.price],
        ['Maintenance', v.value * v.maint / 100],
        ['Other costs', v.other],
      ];
      const annual = costs.reduce((a, [, c]) => a + c, 0);
      const rate = H > 0 ? annual / H : 0;
      out('rate').textContent = eur.format(rate);
      out('perMin').textContent = `equals ${eur.format(rate / 60)} per minute`;
      out('hoursLine').textContent = `= ${int.format(H)} running hours per year`;
      out('annual').textContent = eur0.format(annual);
      out('hours').textContent = `${int.format(H)} h`;
      const ops = v.perop > 0 ? v.perop : 1;
      const withOp = rate + (v.wage > 0 ? v.wage / ops : 0);
      out('withOp').textContent = `${eur.format(withOp)} / h`;
      out('opLine').textContent = v.wage > 0
        ? `Machine ${eur.format(rate)} + wage ${eur.format(v.wage)} ÷ ${int.format(ops)} machine(s) per operator` : '';
      out('bars').innerHTML = costs.map(([name, c]) => {
        const pct = annual > 0 ? c / annual * 100 : 0;
        return `<li><span>${name}</span><span class="pct">${Math.round(pct)}%</span><span>${eur.format(H > 0 ? c / H : 0)}</span>`
          + `<small>${eur0.format(c)} per year</small><i style="--w:${pct.toFixed(1)}%"></i></li>`;
      }).join('');
      // the same numbers, written out step by step (How the calculator works)
      const sheet = $('[data-receipt]');
      if (sheet) {
        const HOW = {
          dep: `(${eur0.format(v.value)} − ${eur0.format(v.residual)}) ÷ ${int.format(v.life)} years`,
          int: `(${eur0.format(v.value)} + ${eur0.format(v.residual)}) ÷ 2 × ${v.rate}%`,
          space: `${int.format(v.area)} m² × ${eur.format(v.rent)} × 12`,
          energy: `${int.format(v.kw)} kW × ${v.load}% × ${int.format(H)} h × ${eur.format(v.price)}`,
          maint: `${v.maint}% × ${eur0.format(v.value)}`,
          other: '',
        };
        const top = Math.max(...costs.map((c) => c[1]), 1);
        $$('[data-r]', sheet).forEach((li, i) => {
          $('.rc-num', li).textContent = HOW[li.dataset.r];
          $('strong', li).textContent = eur0.format(costs[i][1]);
          li.style.setProperty('--w', (costs[i][1] / top).toFixed(4));
        });
        $('[data-out="rcAnnual"]').textContent = eur0.format(annual);
        $('[data-out="rcHours"]').textContent = `${int.format(H)} h`;
        $('[data-out="rcRate"]').textContent = `${eur.format(rate)} / h`;
      }
      // what the closed steps say
      if (steps) steps.say([
        `${eur0.format(v.value)} · ${int.format(v.life)} years · ${v.rate}%`,
        `${shifts} ${shifts === 1 ? 'shift' : 'shifts'} · ${int.format(H)} h per year`,
        `${int.format(v.area)} m² · ${int.format(v.kw)} kW`,
        `${v.maint}% · ${eur0.format(v.other)}`,
        v.wage > 0 ? `${eur0.format(v.wage)} per hour` : 'none',
      ]);
      const fixed = annual - costs[3][1];
      const levels = [...new Set([...LEVELS, v.util])].filter((u) => u > 0).sort((a, b) => a - b);
      out('levels').innerHTML = levels.map((u) => {
        const h = hoursAt(u);
        const r = h > 0 ? (fixed + v.kw * v.load / 100 * h * v.price) / h : 0;
        return `<tr${u === v.util ? ' class="is-now"' : ''}><td>${int.format(u)}%</td><td>${eur.format(r)} / h</td></tr>`;
      }).join('');
    };
    // one step at a time: the next step opens with Next; steps that were open before can be opened again
    let steps = null;
    {
      const sets = $$('fieldset', calc), box = $('.calc-in', calc), result = $('.calc-out', calc);
      const prog = document.createElement('p');
      prog.className = 'calc-prog';
      result.prepend(prog);
      let reached = 0, open = 0, done = false;
      const parts = sets.map((f, i) => {
        const legend = $('legend', f), name = legend.lastChild.textContent.trim();
        const inner = document.createElement('div'), body = document.createElement('div');
        body.className = 'cs-body'; inner.className = 'cs-in'; body.id = `calc-step-${i + 1}`;
        [...f.children].filter((c) => c !== legend).forEach((c) => inner.append(c));
        const next = document.createElement('button');
        next.type = 'button'; next.className = i < sets.length - 1 ? 'btn cs-next' : 'btn plastic cs-next';
        next.textContent = i < sets.length - 1 ? 'Next' : 'Show result';
        inner.append(next); body.append(inner); f.append(body);
        const head = document.createElement('button');
        head.type = 'button'; head.className = 'cs-head'; head.setAttribute('aria-controls', body.id);
        head.innerHTML = `<span class="num-chip">${String(i + 1).padStart(2, '0')}</span><b>${name}</b><small></small><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" /></svg>`;
        legend.textContent = ''; legend.append(head);
        head.addEventListener('click', () => { if (i <= reached) go(open === i ? -1 : i); });
        next.addEventListener('click', () => {
          reached = Math.max(reached, Math.min(i + 1, sets.length - 1));
          const glide = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
          if (i < sets.length - 1) {
            go(i + 1);
            const to = parts[i + 1].head;
            to.focus({ preventScroll: true });
            // the step above has closed by then: bring the new one back into view if it slid away
            setTimeout(() => { const t = to.getBoundingClientRect().top; if (t < 70 || t > innerHeight * 0.55) parts[i + 1].f.scrollIntoView({ behavior: glide, block: 'start' }); }, 540);
            return;
          }
          done = true; go(-1);
          result.classList.add('is-done');
          if (innerWidth < 1100) setTimeout(() => result.scrollIntoView({ behavior: glide, block: 'start' }), 540);
        });
        return { f, head, body, small: $('small', head) };
      });
      const go = (k) => {
        open = k;
        parts.forEach((q, i) => {
          const on = i === k;
          q.f.classList.toggle('is-open', on);
          q.f.classList.toggle('is-locked', i > reached);
          q.f.classList.toggle('is-ok', done || i < reached || (i === reached && !on && i !== k && done));
          q.head.setAttribute('aria-expanded', String(on));
          q.head.disabled = i > reached;
          q.body.inert = !on;
        });
        const left = sets.length - 1 - reached;
        prog.innerHTML = `<span>${done ? 'Your result' : `Step ${Math.max(open, 0) + 1} of ${sets.length}`}</span>`
          + `<i style="--p:${done ? 1 : reached / sets.length}"></i>`
          + `<small>${done ? 'Every value can still be changed.' : left ? `${left === 1 ? 'The last step still uses its' : `The next ${left} steps still use their`} example values.` : ''}</small>`;
      };
      box.classList.add('is-steps');
      steps = { say: (t) => parts.forEach((q, i) => { q.small.textContent = t[i]; }) };
      go(0);
    }
    // small screens: a pill with the rate while the inputs are in view and the result panel is not
    const pill = document.createElement('a');
    pill.className = 'calc-pill plastic';
    pill.href = '#calc-result';
    out('rate').closest('.calc-out').id = 'calc-result';
    document.body.append(pill);
    const paint = () => { pill.innerHTML = `Machine hour rate <b>${out('rate').textContent}</b>`; };
    function update() { run(); paint(); }
    update();
    // the pill never covers the button of the open step
    let inputsIn = false, resultIn = false, nextIn = false;
    const show = () => pill.classList.toggle('is-on', inputsIn && !resultIn && !nextIn);
    const nexts = $$('.cs-next', calc);
    const nextSeen = nexts.map(() => false);
    const nextWatch = new IntersectionObserver((es) => {
      es.forEach((e) => { nextSeen[nexts.indexOf(e.target)] = e.isIntersecting && e.intersectionRect.height > 0; });
      nextIn = nextSeen.some(Boolean); show();
    }, { rootMargin: '-55% 0px 0px 0px' });
    nexts.forEach((b) => nextWatch.observe(b));
    new IntersectionObserver(([e]) => { inputsIn = e.isIntersecting; show(); }).observe($('.calc-in', calc));
    new IntersectionObserver(([e]) => { resultIn = e.isIntersecting; show(); }, { threshold: 0.15 }).observe($('.calc-out', calc));
  }

  // how the calculator works: the lines light up one after another while the sheet is in view
  const receipt = $('[data-receipt]');
  if (receipt && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const rows = [...$$('li', receipt), ...$$('.rc-sum > div', receipt)];
    let at = -1, timer = 0;
    const tick = () => { rows.forEach((r, i) => r.classList.toggle('is-on', i === at)); at = (at + 1) % (rows.length + 1); timer = setTimeout(tick, at === 0 ? 1700 : 850); };
    new IntersectionObserver((es) => {
      const on = es[es.length - 1].isIntersecting;
      clearTimeout(timer);
      if (on) { receipt.classList.add('is-in'); tick(); }
    }, { threshold: 0.35 }).observe(receipt);
  } else if (receipt) receipt.classList.add('is-in');

  // ---------- checklist ----------
  const list = $('[data-checklist]');
  if (list) {
    const boxes = $$('input[type=checkbox]', list);
    const groups = $$('fieldset', list);
    const dots = $$('.check-dots li', list);
    const done = $('[data-out="done"]', list), bar = $('[data-out="bar"]', list);
    const run = () => {
      const n = boxes.filter((b) => b.checked).length;
      done.textContent = n;
      bar.style.width = `${n / boxes.length * 100}%`;
      groups.forEach((g, i) => dots[i] && dots[i].classList.toggle('is-done', $$('input', g).every((b) => b.checked)));
    };
    list.addEventListener('change', run);
    $('[data-print]', list).addEventListener('click', () => window.print());
    $('[data-reset]', list).addEventListener('click', () => { boxes.forEach((b) => { b.checked = false; }); run(); });
    run();
  }

  // ---------- contact form ----------
  // With data-endpoint the message is sent there (POST, form fields). Without it the form opens the visitor's email
  // app; if no app opens, the message can be copied.
  const form = $('form[data-mailto]');
  if (form) {
    // the button the visitor came from (…/contact/?about=demo&plan=starter) becomes the subject
    const ABOUT = { start: 'Get started free', demo: 'Request a demo', calculation: 'Request a calculation', pilot: 'Request a pilot' };
    const PLAN = { free: 'Free', starter: 'Starter', enterprise: 'Enterprise', standard: 'Standard', detailed: 'Detailed', pro: 'Pro' };
    const ERR = { name: 'Please enter your name.', email: 'Please enter a valid email address.', subject: 'Please enter a subject.', message: 'Please write a message.' };
    const to = form.dataset.mailto, endpoint = form.dataset.endpoint;
    const done = $('.form-done', form), send = $('[type="submit"]', form), how = $('[data-form-how]', form);
    if (endpoint) how.textContent = '';
    const q = new URLSearchParams(location.search);
    const about = ABOUT[q.get('about')];
    if (about && !form.elements.subject.value) form.elements.subject.value = [about, PLAN[q.get('plan')]].filter(Boolean).join(' · ');

    const check = (el) => {
      const v = el.value.trim();
      const bad = !v || (el.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v));
      let e = $('.err', el.parentElement);
      if (!e) {
        e = document.createElement('small');
        e.className = 'err'; e.id = `err-${el.name}`; e.textContent = ERR[el.name];
        el.after(e); el.setAttribute('aria-describedby', e.id);
      }
      e.hidden = !bad;
      el.setAttribute('aria-invalid', String(bad));
      return !bad;
    };
    const say = (text, copy) => {
      done.hidden = false;
      done.textContent = '';
      const p = document.createElement('p'); p.textContent = text; done.append(p);
      if (!copy) return;
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'btn ghost'; b.textContent = 'Copy message';
      b.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(copy); }
        catch (e) {
          const t = document.createElement('textarea');
          t.value = copy; t.style.cssText = 'position:fixed;opacity:0'; document.body.append(t); t.select();
          document.execCommand('copy'); t.remove();
        }
        b.textContent = 'Copied';
        setTimeout(() => { b.textContent = 'Copy message'; }, 2500);
      });
      done.append(b);
    };

    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const bad = $$('[required]', form).filter((el) => !check(el));
      if (bad.length) { done.hidden = true; bad[0].focus(); return; }
      const f = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, v.trim()]));
      const body = [f.message, '', f.name, f.email, f.phone].filter((x, i) => i < 3 || x).join('\n');
      const copy = `${f.subject}\n\n${body}`;
      if (!endpoint) {
        location.href = `mailto:${to}?subject=${encodeURIComponent(f.subject)}&body=${encodeURIComponent(body)}`;
        say(`Your email app opens with the message. If nothing opens, copy the message and send it to ${to}.`, copy);
        return;
      }
      send.disabled = true;
      try {
        const r = await fetch(endpoint, { method: 'POST', headers: { Accept: 'application/json' }, body: new FormData(form) });
        if (!r.ok) throw new Error(r.status);
        form.reset();
        say('Thank you. Your message has been sent.');
      } catch (e) {
        say(`The message could not be sent. Please copy it and send it to ${to}.`, copy);
      }
      send.disabled = false;
    });
    form.addEventListener('input', (e) => { if (e.target.getAttribute('aria-invalid') === 'true') check(e.target); });
  }

  // ---------- AI pages ----------
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const folder = $('.ai-folder');
  if (folder && !calm && 'IntersectionObserver' in window) {
    document.documentElement.classList.add('js-ai');
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { folder.classList.add('is-in'); io.disconnect(); } }, { threshold: .35 });
    io.observe(folder);
  }
  // the calculation loop: one order and one answer per variant, the table fills up; runs once in view, then on request
  const loop = $('[data-ai-loop]');
  if (loop && !calm && 'IntersectionObserver' in window) {
    const LAND = ['DE', 'CZ', 'CN'];
    const cells = $$('.ai-grid tbody tr', loop).flatMap((tr) => $$('td', tr).map((td, c) => (
      { td, vol: $('th', tr).textContent.replace(/,/g, ''), land: LAND[c], price: td.textContent.replace('€', '') })));
    const go = $('.ai-go', loop), back = $('.ai-back', loop), note = $('.ai-note', loop);
    const val = (box, k, v) => { const b = $(`[data-v="${k}"]`, box); if (b) b.textContent = v; };
    let n = 0, half = 0, timer = 0, seen = false, on = false;
    const foot = document.createElement('div'); foot.className = 'ai-foot';
    const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'btn ghost';
    note.before(foot); foot.append(btn);
    const label = () => { btn.textContent = on ? 'Stop' : 'Run again'; };
    const mark = (box, td) => {
      [go, back].forEach((b) => b.classList.toggle('is-on', b === box));
      cells.forEach((x) => x.td.classList.toggle('is-on', x.td === td));
    };
    // at rest the table is always complete
    const stop = () => { clearTimeout(timer); on = false; mark(null, null); cells.forEach((x) => x.td.classList.remove('is-wait')); label(); };
    const tick = () => {
      const c = cells[n];
      if (!c) { stop(); return; }
      if (!half) {
        val(go, 'vol', c.vol); val(go, 'ctry', c.land);
        mark(go, null);
      } else {
        val(back, 'vol', c.vol); val(back, 'ctry', c.land); val(back, 'price', c.price);
        c.td.classList.remove('is-wait');
        mark(back, c.td);
        n += 1;
      }
      half = half ? 0 : 1;
      timer = setTimeout(tick, half ? 650 : 850);
    };
    const start = () => { n = 0; half = 0; on = true; cells.forEach((x) => x.td.classList.add('is-wait')); label(); tick(); };
    btn.addEventListener('click', () => (on ? stop() : start()));
    label();
    new IntersectionObserver((es) => {
      const e = es[es.length - 1];
      if (e.intersectionRatio >= .4 && !seen) { seen = true; start(); } else if (!e.isIntersecting && on) stop();
    }, { threshold: [0, .4] }).observe(loop);
  }
})();
