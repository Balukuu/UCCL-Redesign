import { $, $$, reducedMotion } from './util.js';

// Dynamic Home Hero slideshow (WCAG 2.2.2 compliant with Pause/Play + slide tabs)
export function initHeroSlider() {
  const root = $('[data-hero-slider]');
  if (!root) return;
  const slides = $$('.hero__bg', root);
  const dots = $$('[data-hero-dot]', root);
  const pauseBtn = $('[data-hero-pause]', root);
  if (slides.length < 2) return;

  let idx = 0;
  let paused = reducedMotion();
  let timer = 0;

  const setPauseIcon = () => {
    if (!pauseBtn) return;
    pauseBtn.setAttribute('aria-label', paused ? 'Play hero slideshow' : 'Pause hero slideshow');
    const useEl = $('use', pauseBtn);
    if (useEl) useEl.setAttribute('href', paused ? '#i-play' : '#i-pause');
    root.classList.toggle('is-paused', paused);
  };

  const go = (next) => {
    idx = (next + slides.length) % slides.length;
    slides.forEach((el, i) => el.classList.toggle('is-active', i === idx));
    dots.forEach((d, i) => {
      const on = i === idx;
      d.classList.toggle('is-active', on);
      d.setAttribute('aria-selected', String(on));
    });
  };

  const start = () => {
    clearInterval(timer);
    if (paused) return;
    timer = setInterval(() => go(idx + 1), 6500);
  };

  dots.forEach((d, i) => {
    d.addEventListener('click', () => {
      go(i);
      start();
    });
  });

  if (pauseBtn) {
    pauseBtn.addEventListener('click', () => {
      paused = !paused;
      setPauseIcon();
      start();
    });
  }

  root.addEventListener('mouseenter', () => clearInterval(timer));
  root.addEventListener('mouseleave', () => start());
  root.addEventListener('focusin', () => clearInterval(timer));
  root.addEventListener('focusout', () => start());

  setPauseIcon();
  start();
}

// Sitewide staggered scroll reveals (never hides content under reduced motion or no-JS)
export function initReveal() {
  if (reducedMotion() || !('IntersectionObserver' in window)) return;
  const groups = [
    '.mission__collage, .mission__copy',
    '.process-card',
    '.bento-intro, .bento-card',
    '.grid--cards > .card',
    '.partner-card',
    '.stories-grid > .news-card',
    '.faq-split__lead, .faq-accordion details',
    '.cta-photo',
    '.crop-card',
    '.about-stat',
    '.sector-card',
    '.about-visit',
    '.contact-channel',
    '.contact-form-card, .contact-dark-card, .contact-map',
    '.doc-library, .safety-card, .emergency-card, .restricted-card',
    '.crop-group, .problem',
    '.anticounterfeit',
  ];

  const targets = [];
  for (const sel of groups) {
    const els = $$(sel);
    els.forEach((el, i) => {
      if (el.hasAttribute('data-reveal')) return;
      // Don't hide elements already above the fold on initial paint
      const r = el.getBoundingClientRect();
      if (r.top < window.innerHeight * 0.92) return;
      el.setAttribute('data-reveal', '');
      if (i > 0 && i < 6) el.style.setProperty('--reveal-delay', `${i * 55}ms`);
      targets.push(el);
    });
  }

  if (!targets.length) return;
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.classList.add('is-revealed');
        io.unobserve(e.target);
      }
    },
    { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
  );
  targets.forEach((el) => io.observe(el));
}
