import { $, $$ } from './util.js';
import { createSheet } from './sheet.js';

export function initHeader() {
  const header = $('.site-header'),
    bar = $('.action-bar');
  if (!header) return;

  // Hide on scroll-down, return on scroll-up. Never hides while a menu or the search panel is open or focus is inside.
  let lastY = scrollY,
    ticking = false;
  const update = () => {
    const y = Math.max(scrollY, 0);
    const dy = y - lastY;
    header.classList.toggle('is-scrolled', y > 8);
    // :focus-visible, not :focus-within: a tapped (or restored) button must not pin the header open for a touch user
    const pinned =
      header.querySelector('[aria-expanded="true"]') ||
      header.querySelector(':focus-visible') ||
      document.documentElement.classList.contains('has-sheet');
    if (y < 80 || pinned || dy < -4) {
      header.classList.remove('is-hidden');
      bar && bar.classList.remove('is-hidden');
    } else if (dy > 8) {
      header.classList.add('is-hidden');
      bar && bar.classList.add('is-hidden');
    }
    if (Math.abs(dy) > 4) lastY = y;
    ticking = false;
  };
  // Adding to the list changes the badge: bring the action bar back so the change is seen where it happens
  document.addEventListener('order:change', () => bar && bar.classList.remove('is-hidden'));
  addEventListener(
    'scroll',
    () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    },
    { passive: true },
  );
  update();

  // Mega-menu: a disclosure button next to the Products link (the link itself still navigates)
  const toggle = $('[data-mega-toggle]'),
    mega = $('#mega');
  if (toggle && mega) {
    const setOpen = (open, refocus) => {
      toggle.setAttribute('aria-expanded', String(open));
      mega.hidden = !open;
      if (!open && refocus) toggle.focus();
    };
    toggle.addEventListener('click', () => setOpen(mega.hidden));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !mega.hidden) setOpen(false, true);
    });
    document.addEventListener('click', (e) => {
      if (!mega.hidden && !e.target.closest('#mega, [data-mega-toggle]')) setOpen(false);
    });
    mega.addEventListener('focusout', (e) => {
      if (!mega.contains(e.relatedTarget) && e.relatedTarget !== toggle) setOpen(false);
    });
  }

  // Mobile navigation drawer
  const navDlg = $('#nav-drawer');
  if (navDlg) {
    const nav = createSheet(navDlg);
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-open-nav]');
      if (b) {
        e.preventDefault();
        nav.open(b);
      }
    });
    navDlg.addEventListener('click', (e) => {
      if (e.target.closest('a[href]')) nav.close();
    });
  }

  // Mobile search reveal
  const st = $('[data-search-toggle]'),
    sb = $('#search-bar-m');
  if (st && sb)
    st.addEventListener('click', () => {
      const open = sb.hidden;
      sb.hidden = !open;
      st.setAttribute('aria-expanded', String(open));
      if (open) $('input', sb).focus();
    });

  // Mark the current section in navigation
  const path = location.pathname;
  for (const a of $$('.nav__link[href]')) {
    const href = a.getAttribute('href');
    if (href !== '/' && path.startsWith(href)) a.setAttribute('aria-current', 'page');
  }
}
