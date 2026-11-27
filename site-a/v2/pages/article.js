/* pur4mance · article pages: reading progress, contents (active section), figures that draw when in view */
(() => {
  const root = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- figures, key figures and quotes: draw / appear once in view ----------
  const parts = [...document.querySelectorAll('.ar-fig, .ar-stat, .ar-quote')];
  if (reduce || !('IntersectionObserver' in window)) parts.forEach((el) => el.classList.add('is-in'));
  else {
    root.classList.add('js-reveal');
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
    }), { threshold: 0.3, rootMargin: '0px 0px -8% 0px' });
    parts.forEach((el) => io.observe(el));
  }

  const body = document.querySelector('.ar-body');
  if (!body) return;
  const bar = document.querySelector('.ar-progress');
  const heads = [...body.querySelectorAll('h2[id]')];
  const links = [...document.querySelectorAll('.ar-toc a, .ar-sheet a')];
  const pill = document.querySelector('.ar-pill-wrap');
  const btn = pill && pill.querySelector('.ar-pill');
  const sheet = pill && pill.querySelector('.ar-sheet');

  // ---------- progress and the current section ----------
  let ticking = false;
  const update = () => {
    ticking = false;
    const r = body.getBoundingClientRect();
    const vh = innerHeight;
    const p = Math.min(1, Math.max(0, (vh * 0.35 - r.top) / Math.max(1, r.height - vh * 0.35)));
    if (bar) bar.style.setProperty('--p', p.toFixed(4));
    if (pill) {
      pill.style.setProperty('--p', p.toFixed(4));
      pill.classList.toggle('is-on', r.top < vh * 0.4 && r.bottom > vh * 0.6);
    }
    let cur = '';
    for (const h of heads) if (h.getBoundingClientRect().top < vh * 0.3) cur = h.id;
    links.forEach((a) => a.classList.toggle('is-on', a.getAttribute('href') === '#' + cur));
  };
  const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);
  update();

  // ---------- contents on small screens: a pill that opens the list ----------
  if (btn && sheet) {
    const close = () => { sheet.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = sheet.hidden;
      sheet.hidden = !open;
      btn.setAttribute('aria-expanded', String(open));
    });
    sheet.addEventListener('click', (e) => { if (e.target.closest('a')) close(); });
    document.addEventListener('click', (e) => { if (!pill.contains(e.target)) close(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  }
})();
