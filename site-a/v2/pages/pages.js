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
    shiftBtns.forEach((b) => b.addEventListener('click', () => { shifts = Number(b.dataset.shifts); press(shiftBtns, b); run(); }));
    const out = (k) => $(`[data-out="${k}"]`, calc);
    const LEVELS = [50, 60, 70, 80, 90];
    const run = () => {
      const v = Object.fromEntries($$('input', calc).map((i) => [i.name, num(i.value)]));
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
      const fixed = annual - costs[3][1];
      const levels = [...new Set([...LEVELS, v.util])].filter((u) => u > 0).sort((a, b) => a - b);
      out('levels').innerHTML = levels.map((u) => {
        const h = hoursAt(u);
        const r = h > 0 ? (fixed + v.kw * v.load / 100 * h * v.price) / h : 0;
        return `<tr${u === v.util ? ' class="is-now"' : ''}><td>${int.format(u)}%</td><td>${eur.format(r)} / h</td></tr>`;
      }).join('');
    };
    calc.addEventListener('input', run);
    run();
    // small screens: a pill with the rate while the inputs are in view and the result panel is not
    const pill = document.createElement('a');
    pill.className = 'calc-pill plastic';
    pill.href = '#calc-result';
    out('rate').closest('.calc-out').id = 'calc-result';
    document.body.append(pill);
    const paint = () => { pill.innerHTML = `Machine hour rate <b>${out('rate').textContent}</b>`; };
    calc.addEventListener('input', paint);
    shiftBtns.forEach((b) => b.addEventListener('click', paint));
    paint();
    let inputsIn = false, resultIn = false;
    const show = () => pill.classList.toggle('is-on', inputsIn && !resultIn);
    new IntersectionObserver(([e]) => { inputsIn = e.isIntersecting; show(); }).observe($('.calc-in', calc));
    new IntersectionObserver(([e]) => { resultIn = e.isIntersecting; show(); }, { threshold: 0.15 }).observe($('.calc-out', calc));
  }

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

  // ---------- contact form: no server here, so it opens the visitor's email app ----------
  const form = $('form[data-mailto]');
  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(form));
      let ok = true;
      $$('[required]', form).forEach((el) => {
        const bad = !el.value.trim() || (el.type === 'email' && !/^\S+@\S+\.\S+$/.test(el.value.trim()));
        el.setAttribute('aria-invalid', String(bad));
        if (bad && ok) { el.focus(); ok = false; }
      });
      if (!ok) return;
      const body = [f.message, '', f.name, f.email, f.phone].filter((x, i) => i < 3 || x).join('\n');
      location.href = `mailto:${form.dataset.mailto}?subject=${encodeURIComponent(f.subject)}&body=${encodeURIComponent(body)}`;
    });
    form.addEventListener('input', (e) => { if (e.target.getAttribute('aria-invalid') === 'true') e.target.setAttribute('aria-invalid', 'false'); });
  }
})();
