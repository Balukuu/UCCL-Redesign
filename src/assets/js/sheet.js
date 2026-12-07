import { spring, project, rubberband, velocityTracker, reducedMotion } from './motion.js';

/*
 * A modal sheet built on <dialog>. Expected markup:
 *   <dialog class="sheet sheet--right|left|bottom">
 *     <div class="sheet__scrim" data-sheet-close></div>
 *     <div class="sheet__panel">…</div>
 *   </dialog>
 * The panel follows the pointer 1:1 (respecting where it was grabbed), rubber-bands past its open
 * position, projects the flick to decide, and hands the release velocity to the closing/return spring.
 * Open and close travel the same path. Grabbing it mid-flight stops the spring at its live value.
 */
const AXIS = { right: { prop: 'x', sign: 1 }, left: { prop: 'x', sign: -1 }, bottom: { prop: 'y', sign: 1 } };

export function createSheet(dialog, { onOpen, onClose } = {}) {
  const side = ['right', 'left', 'bottom'].find((s) => dialog.classList.contains(`sheet--${s}`)) || 'right';
  const { prop, sign } = AXIS[side];
  const panel = dialog.querySelector('.sheet__panel');
  const scrim = dialog.querySelector('.sheet__scrim');
  const vt = velocityTracker();
  let offset = 0,
    size = 0,
    anim = null,
    trigger = null,
    drag = null,
    closing = false;

  const paint = (o) => {
    offset = o;
    const d = o * sign;
    panel.style.transform = prop === 'x' ? `translate3d(${d}px,0,0)` : `translate3d(0,${d}px,0)`;
    scrim.style.opacity = String(Math.max(0, Math.min(1, 1 - Math.max(o, 0) / size)));
  };
  const measure = () => {
    size = prop === 'x' ? panel.offsetWidth : panel.offsetHeight;
  };
  const settle = (to, velocity, damping, done) => {
    anim && anim.stop();
    anim = spring({
      from: offset,
      to,
      velocity: velocity * 1,
      damping,
      response: 0.4,
      onUpdate: (x) => paint(x),
      onDone: done,
    });
  };

  function open(from) {
    if (dialog.open && !closing) return;
    trigger = from || document.activeElement;
    closing = false;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    document.documentElement.classList.add('has-sheet');
    measure();
    if (reducedMotion()) {
      dialog.classList.add('is-open');
      panel.style.transform = '';
      scrim.style.opacity = '';
    } else {
      paint(size);
      settle(0, 0, 1);
    }
    onOpen && onOpen();
  }

  function finish() {
    dialog.classList.remove('is-open');
    if (dialog.open) dialog.close();
    dialog.removeAttribute('open');
    document.documentElement.classList.remove('has-sheet');
    closing = false;
    onClose && onClose();
    if (trigger && trigger.isConnected) trigger.focus({ preventScroll: true });
  }

  function close(velocity = 0, damping = 1) {
    if (!dialog.open || closing) return;
    closing = true;
    if (reducedMotion()) {
      dialog.classList.remove('is-open');
      setTimeout(finish, 180);
      return;
    }
    settle(size + 24, velocity, damping, finish);
  }

  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    close();
  });
  dialog.addEventListener('click', (e) => {
    if (e.target.closest('[data-sheet-close]')) close();
  });

  // Direct manipulation
  const gripArea = side === 'bottom' ? '.sheet__head, .sheet__grab' : '.sheet__panel';
  panel.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || reducedMotion()) return;
    if (!e.target.closest(gripArea)) return;
    if (e.target.closest('input, textarea, select, [contenteditable]')) return;
    if (anim && !anim.done) {
      anim.stop();
      offset = anim.value;
    }
    const grabbed = prop === 'x' ? e.clientX : e.clientY;
    drag = { id: e.pointerId, startX: e.clientX, startY: e.clientY, grab: grabbed, base: offset, active: false };
    vt.reset();
    vt.push(grabbed * sign);
  });
  panel.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.startX,
      dy = e.clientY - drag.startY;
    if (!drag.active) {
      // hysteresis, then commit to the axis that is winning; decide in the direction of the gesture
      if (Math.hypot(dx, dy) < 10) return;
      const along = prop === 'x' ? Math.abs(dx) > Math.abs(dy) : Math.abs(dy) > Math.abs(dx);
      if (!along) {
        drag = null;
        return;
      }
      drag.active = true;
      panel.setPointerCapture(e.pointerId);
      drag.base = offset - ((prop === 'x' ? e.clientX : e.clientY) - drag.grab) * sign;
    }
    const pos = (prop === 'x' ? e.clientX : e.clientY) * sign;
    vt.push(pos);
    const raw = drag.base + ((prop === 'x' ? e.clientX : e.clientY) - drag.grab) * sign;
    paint(raw < 0 ? -rubberband(-raw, size) : raw);
  });
  const release = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const was = drag;
    drag = null;
    if (!was.active) return;
    const v = vt.velocity();
    const projected = offset + project(v, 0.995);
    const shouldClose = Math.abs(v) > 250 ? v > 0 : projected > size * 0.5;
    if (shouldClose) close(v, 1);
    else settle(0, v, Math.abs(v) > 250 ? 0.8 : 1);
  };
  panel.addEventListener('pointerup', release);
  panel.addEventListener('pointercancel', release);
  // Swallow the click that follows a drag so links under the finger don't fire
  panel.addEventListener(
    'click',
    (e) => {
      if (drag && drag.active) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true,
  );
  window.addEventListener('resize', () => {
    if (dialog.open) measure();
  });

  return {
    open,
    close,
    get isOpen() {
      return dialog.open;
    },
    el: dialog,
  };
}
