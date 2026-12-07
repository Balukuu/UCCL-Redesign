import { reducedMotion } from './util.js';

// Apple-style spring: a damping ratio (1 = no overshoot) and a response time in seconds.
// Springs carry velocity and start from the current value, so they can be grabbed and redirected at any instant.
export function spring({
  from,
  to,
  velocity = 0,
  damping = 1,
  response = 0.4,
  onUpdate,
  onDone,
  restDelta = 0.35,
  restSpeed = 12,
}) {
  const k = ((2 * Math.PI) / response) ** 2;
  const c = (4 * Math.PI * damping) / response;
  let x = from,
    v = velocity,
    raf = 0,
    last = performance.now(),
    done = false;
  const step = (now) => {
    const dt = Math.min((now - last) / 1000, 0.064);
    last = now;
    const n = Math.max(1, Math.ceil(dt * 240));
    const hstep = dt / n;
    for (let i = 0; i < n; i++) {
      v += (-k * (x - to) - c * v) * hstep;
      x += v * hstep;
    }
    if (Math.abs(x - to) < restDelta && Math.abs(v) < restSpeed) {
      x = to;
      v = 0;
      done = true;
      onUpdate(x, 0);
      onDone && onDone();
      return;
    }
    onUpdate(x, v);
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return {
    stop() {
      cancelAnimationFrame(raf);
    },
    get value() {
      return x;
    },
    get velocity() {
      return v;
    },
    get done() {
      return done;
    },
  };
}

// Where a flick will come to rest (exponential deceleration, as in scroll views)
export const project = (velocity, rate = 0.998) => ((velocity / 1000) * rate) / (1 - rate);

// Resistance grows the further you pull past an edge
export const rubberband = (over, dim, c = 0.55) => (over * dim * c) / (dim + c * Math.abs(over));

export function velocityTracker() {
  const pts = [];
  return {
    push(x) {
      const t = performance.now();
      pts.push([t, x]);
      while (pts.length > 2 && t - pts[0][0] > 100) pts.shift();
    },
    velocity() {
      if (pts.length < 2) return 0;
      const [t0, x0] = pts[0],
        [t1, x1] = pts[pts.length - 1];
      return t1 === t0 ? 0 : ((x1 - x0) / (t1 - t0)) * 1000;
    },
    reset() {
      pts.length = 0;
    },
  };
}

export { reducedMotion };
