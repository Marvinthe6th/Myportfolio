/* ==========================================================
   marvin wtf — page 1
   1. Interactive ID card: a lanyard + badge simulated with Verlet physics.
      Grab the card, drag it, let go: it swings and settles.
   2. Selected work: cards stack over each other as you scroll.
   No libraries.
   ========================================================== */
(() => {
  'use strict';

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------------------------------------------------------
     1. ID CARD
     --------------------------------------------------------- */
  function initBadge() {
    const stage  = document.getElementById('badge-stage');
    const card   = document.getElementById('badge');
    const ribbon = document.getElementById('strap-ribbon');
    const stitch = document.getElementById('strap-stitch');
    const ribbonB = document.getElementById('strap-ribbon-b');
    const stitchB = document.getElementById('strap-stitch-b');
    if (!stage || !card || !ribbon || !stitch || !ribbonB || !stitchB) return;

    // Physics tuning
    const SEG = 9;               // lanyard segments
    const ITER = 22;             // constraint passes per step (higher = stiffer rope)
    const RELAX = 18;            // extra passes with no pull, so the rope never stretches
    const GRAVITY = 1.05;        // px per step²
    const DAMPING = 0.9925;      // air drag per step (settles in roughly 8-10 s)
    const STEP = 1000 / 60;      // fixed 60 Hz simulation step
    const MAX_SPEED = 38;        // px per step, keeps throws stable
    const SLEEP_SPEED = 0.1;     // below this the card counts as still
    const SLEEP_FRAMES = 45;

    let stageW = 0, cardW = 0, cardH = 0;
    let strapLen = 190, anchorX = 0, anchorY = 0, seg = 1;
    let drag = null;
    let raf = 0, last = 0, acc = 0, calm = 0;
    let visible = false, kicked = false;

    const pts = [];              // lanyard points; pts[0] is pinned, pts[SEG] is the card clip
    let tail = null;             // bottom-centre of the card

    const num = (v, fallback) => {
      const n = parseFloat(v);
      return Number.isNaN(n) ? fallback : n;
    };

    function measure() {
      const cs = getComputedStyle(stage);
      stageW   = stage.clientWidth;
      cardW    = card.offsetWidth;
      cardH    = card.offsetHeight;
      strapLen = num(cs.getPropertyValue('--strap'), 190);
      anchorY  = num(cs.getPropertyValue('--anchor-y'), -24);
      anchorX  = stageW / 2;
      seg      = strapLen / SEG;
    }

    function build() {
      pts.length = 0;
      for (let i = 0; i <= SEG; i++) {
        const x = anchorX;
        const y = anchorY + i * seg;
        // inverse mass: 0 = pinned, light rope, heavier clip
        pts.push({ x, y, px: x, py: y, w: i === 0 ? 0 : i === SEG ? 1 : 2.5 });
      }
      const c = pts[SEG];
      tail = { x: c.x, y: c.y + cardH, px: c.x, py: c.y + cardH, w: 1 };
    }

    /* ----- physics ----- */
    function integrate(p) {
      let vx = (p.x - p.px) * DAMPING;
      let vy = (p.y - p.py) * DAMPING;
      const sp = Math.hypot(vx, vy);
      if (sp > MAX_SPEED) { vx *= MAX_SPEED / sp; vy *= MAX_SPEED / sp; }
      p.px = p.x;
      p.py = p.y;
      p.x += vx;
      p.y += vy + GRAVITY;
    }

    function link(a, b, rest) {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 1e-6;
      const wsum = a.w + b.w;
      if (!wsum) return;
      const k = (d - rest) / d;
      const ca = a.w / wsum;
      const cb = b.w / wsum;
      a.x += dx * k * ca;  a.y += dy * k * ca;
      b.x -= dx * k * cb;  b.y -= dy * k * cb;
    }

    // Keeps the grabbed point of the card under the pointer.
    function applyDrag() {
      if (!drag) return;
      const c = pts[SEG];
      let ux = tail.x - c.x, uy = tail.y - c.y;
      const len = Math.hypot(ux, uy) || 1;
      ux /= len; uy /= len;
      const nx = -uy, ny = ux;                       // card's sideways direction
      const t = drag.t;
      const gx = c.x + (tail.x - c.x) * t;
      const gy = c.y + (tail.y - c.y) * t;
      let tx = drag.x - nx * drag.side;              // where that point should be
      let ty = drag.y - ny * drag.side;

      // never pull further than the lanyard + card can reach
      const reach = (strapLen + t * cardH) * 0.99;
      const ax = tx - anchorX, ay = ty - anchorY;
      const ad = Math.hypot(ax, ay);
      if (ad > reach) { tx = anchorX + ax / ad * reach; ty = anchorY + ay / ad * reach; }
      const dx = tx - gx, dy = ty - gy;
      const wc = 1 - t, wt = t;
      const s = wc * wc + wt * wt;
      c.x    += dx * wc / s;  c.y    += dy * wc / s;
      tail.x += dx * wt / s;  tail.y += dy * wt / s;
    }

    function stepOnce() {
      for (let i = 1; i <= SEG; i++) integrate(pts[i]);
      integrate(tail);

      for (let k = 0; k < ITER; k++) {
        applyDrag();
        for (let i = 0; i < SEG; i++) link(pts[i], pts[i + 1], seg);
        link(pts[SEG], tail, cardH);
        pts[0].x = anchorX;
        pts[0].y = anchorY;
      }
      for (let k = 0; k < RELAX; k++) {
        for (let i = 0; i < SEG; i++) link(pts[i], pts[i + 1], seg);
        link(pts[SEG], tail, cardH);
        pts[0].x = anchorX;
        pts[0].y = anchorY;
      }

      let fastest = 0;
      for (let i = 1; i <= SEG; i++) {
        fastest = Math.max(fastest, Math.hypot(pts[i].x - pts[i].px, pts[i].y - pts[i].py));
      }
      fastest = Math.max(fastest, Math.hypot(tail.x - tail.px, tail.y - tail.py));
      calm = (!drag && fastest < SLEEP_SPEED) ? calm + 1 : 0;
    }

    /* ----- drawing ----- */
    function render() {
      const c = pts[SEG];
      const angle = Math.atan2(-(tail.x - c.x), tail.y - c.y);
      card.style.transform =
        'translate3d(' + (c.x - cardW / 2).toFixed(2) + 'px,' + c.y.toFixed(2) + 'px,0) rotate(' + angle.toFixed(4) + 'rad)';

      // Two thin straps: they start apart at the top and come together at the clip.
      // when the hook is on screen (stacked layout) the straps start right at it
      const SPREAD_TOP = anchorY > 0 ? 7 : 26, SPREAD_END = 7;
      const strapPath = (side) => {
        const q = pts.map((p, i) => {
          const a = pts[Math.max(i - 1, 0)], b = pts[Math.min(i + 1, SEG)];
          let tx = b.x - a.x, ty = b.y - a.y;
          const tl = Math.hypot(tx, ty) || 1;
          tx /= tl; ty /= tl;
          const w = SPREAD_END + (SPREAD_TOP - SPREAD_END) * (1 - i / SEG);
          return { x: p.x - ty * w * side, y: p.y + tx * w * side };
        });
        let d = 'M' + q[0].x.toFixed(2) + ' ' + q[0].y.toFixed(2);
        for (let i = 1; i < SEG; i++) {
          const mx = (q[i].x + q[i + 1].x) / 2;
          const my = (q[i].y + q[i + 1].y) / 2;
          d += ' Q' + q[i].x.toFixed(2) + ' ' + q[i].y.toFixed(2) + ' ' + mx.toFixed(2) + ' ' + my.toFixed(2);
        }
        return d + ' L' + q[SEG].x.toFixed(2) + ' ' + q[SEG].y.toFixed(2);
      };
      const dA = strapPath(-1), dB = strapPath(1);
      ribbon.setAttribute('d', dA);
      stitch.setAttribute('d', dA);
      ribbonB.setAttribute('d', dB);
      stitchB.setAttribute('d', dB);
    }

    /* ----- loop ----- */
    function frame(now) {
      raf = 0;
      if (!visible && !drag) { last = 0; return; }
      if (!last) last = now;
      acc += Math.min(now - last, 100);
      last = now;

      let steps = 0;
      while (acc >= STEP && steps < 6) { stepOnce(); acc -= STEP; steps++; }
      if (acc > STEP) acc = 0;

      render();

      if (drag || calm < SLEEP_FRAMES) {
        raf = requestAnimationFrame(frame);
      } else {
        last = 0;
      }
    }

    function wake() {
      calm = 0;
      if (!raf) { last = 0; acc = 0; raf = requestAnimationFrame(frame); }
    }

    // A gentle first push so people notice the card is alive.
    function kick() {
      if (reduceMotion) return;
      tail.px   = tail.x - 6;
      pts[SEG].px = pts[SEG].x - 2.5;
    }

    /* ----- pointer ----- */
    function stagePoint(e) {
      const r = stage.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }

    card.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      card.setPointerCapture(e.pointerId);

      const p = stagePoint(e);
      const c = pts[SEG];
      let ux = tail.x - c.x, uy = tail.y - c.y;
      const len = Math.hypot(ux, uy) || 1;
      ux /= len; uy /= len;
      const nx = -uy, ny = ux;

      const along = (p.x - c.x) * ux + (p.y - c.y) * uy;
      const t = Math.min(Math.max(along / len, 0), 1);
      const gx = c.x + (tail.x - c.x) * t;
      const gy = c.y + (tail.y - c.y) * t;
      const side = (p.x - gx) * nx + (p.y - gy) * ny;

      drag = { id: e.pointerId, t, side, x: p.x, y: p.y };
      card.classList.add('is-dragging');
      stage.classList.add('has-interacted');
      wake();
    });

    // Hover: moving the cursor across the card pushes it, so it sways without a click.
    let hoverX = null, hoverY = null;
    card.addEventListener('pointerenter', (e) => { hoverX = e.clientX; hoverY = e.clientY; });
    card.addEventListener('pointerleave', () => { hoverX = hoverY = null; });

    card.addEventListener('pointermove', (e) => {
      if (drag) {
        if (e.pointerId !== drag.id) return;
        const p = stagePoint(e);
        drag.x = p.x;
        drag.y = p.y;
        return;
      }
      if (e.pointerType !== 'mouse' || reduceMotion) return;
      if (hoverX === null) { hoverX = e.clientX; hoverY = e.clientY; return; }
      const dx = e.clientX - hoverX;
      const dy = e.clientY - hoverY;
      hoverX = e.clientX;
      hoverY = e.clientY;
      // sideways motion swings the card; the lower half swings more, like pushing it with a hand
      const r = card.getBoundingClientRect();
      const lever = 0.35 + 0.65 * Math.min(Math.max((e.clientY - r.top) / r.height, 0), 1);
      const push = Math.max(-1.6, Math.min(1.6, dx * 0.07 * lever));
      const lift = Math.max(-1.2, Math.min(1.2, dy * 0.05));
      if (Math.abs(push) < 0.02 && Math.abs(lift) < 0.02) return;
      tail.px     -= push;
      tail.py     -= lift;
      pts[SEG].px -= push * 0.35;
      stage.classList.add('has-interacted');
      wake();
    });

    const release = (e) => {
      if (!drag || (e && e.pointerId !== drag.id)) return;
      drag = null;
      card.classList.remove('is-dragging');
      wake();
    };
    card.addEventListener('pointerup', release);
    card.addEventListener('pointercancel', release);
    card.addEventListener('lostpointercapture', release);

    // Keyboard: left / right arrows give the card a push.
    card.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const dir = e.key === 'ArrowRight' ? 1 : -1;
      tail.px     = tail.x - dir * 7;
      pts[SEG].px = pts[SEG].x - dir * 3;
      stage.classList.add('has-interacted');
      wake();
    });

    /* ----- lifecycle ----- */
    measure();
    build();
    render();
    card.classList.add('is-live');

    if ('ResizeObserver' in window) {
      new ResizeObserver(() => {
        const ox = anchorX, oy = anchorY;
        measure();
        const dx = anchorX - ox, dy = anchorY - oy;
        const all = pts.concat(tail);
        all.forEach((p) => { p.x += dx; p.px += dx; p.y += dy; p.py += dy; });
        wake();
      }).observe(stage);
    }

    if ('IntersectionObserver' in window) {
      new IntersectionObserver((entries) => {
        visible = entries[0].isIntersecting;
        if (visible) {
          if (!kicked) {
            kicked = true;
            // wait for the intro screen (it slides away at about 3.8 s) so the first push is seen
            setTimeout(() => { kick(); wake(); }, Math.max(0, 3700 - performance.now()));
          }
          wake();
        }
      }, { threshold: 0 }).observe(stage);
    } else {
      visible = true;
      kick();
      wake();
    }
  }

  /* ---------------------------------------------------------
     2. SELECTED WORK — overlapping scroll
     Each card is sticky. While the next card slides over it, the
     card underneath eases back (smaller + slightly darker).
     --------------------------------------------------------- */
  function initWorks() {
    const items = Array.from(document.querySelectorAll('.work'));
    if (items.length < 2 || reduceMotion) return;

    let stuckTops = [];
    let ticking = false;

    function measure() {
      stuckTops = items.map((el) => parseFloat(getComputedStyle(el).top) || 0);
    }

    function update() {
      ticking = false;
      const range = window.innerHeight * 0.75;
      items.forEach((el, i) => {
        const next = items[i + 1];
        const card = el.firstElementChild;
        if (!next || !card) { if (card) card.style.setProperty('--p', 0); return; }
        const dist = next.getBoundingClientRect().top - stuckTops[i + 1];
        const p = 1 - Math.min(Math.max(dist / range, 0), 1);
        card.style.setProperty('--p', p.toFixed(3));
      });
    }

    function onScroll() {
      if (!ticking) { ticking = true; requestAnimationFrame(update); }
    }

    measure();
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', () => { measure(); onScroll(); });
  }

  /* ---------------------------------------------------------
     3. RESUME PREVIEW
     Clicking "Resume" opens the CV over the page. Close it with the
     X button, the Escape key, or a click on the dark backdrop.
     --------------------------------------------------------- */
  function initResume() {
    const link  = document.getElementById('resume-link');
    const modal = document.getElementById('cv');
    const close = document.getElementById('cv-close');
    const scroller = document.getElementById('cv-scroll');
    if (!link || !modal || !close || !scroller) return;

    function open(e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;   // let "open in new tab" shortcuts work
      e.preventDefault();
      modal.hidden = false;
      document.body.classList.add('cv-open');
      scroller.scrollTop = 0;
      close.focus();
    }

    function shut() {
      if (modal.hidden) return;
      modal.hidden = true;
      document.body.classList.remove('cv-open');
      link.focus();
    }

    link.addEventListener('click', open);
    close.addEventListener('click', shut);
    scroller.addEventListener('click', (e) => { if (e.target === scroller) shut(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') shut(); });

    // keep Tab inside the dialog (it only has one control)
    modal.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') { e.preventDefault(); close.focus(); }
    });
  }

  /* ---------------------------------------------------------
     4. "View" bubble follows the cursor over a work card's visual
     --------------------------------------------------------- */
  function initViewBubbles() {
    document.querySelectorAll('.work-media').forEach((media) => {
      media.addEventListener('pointermove', (e) => {
        if (e.pointerType !== 'mouse') return;
        const r = media.getBoundingClientRect();
        media.style.setProperty('--x', (e.clientX - r.left).toFixed(1) + 'px');
        media.style.setProperty('--y', (e.clientY - r.top).toFixed(1) + 'px');
      });
    });
  }

  function initTestimonials() {
    const root = document.getElementById('testimonials');
    if (!root) return;
    const quotes = [...root.querySelectorAll('.t-quote')];
    const people = [...root.querySelectorAll('.t-person')];
    const avatars = [...root.querySelectorAll('.t-avatar')];
    const now = root.querySelector('[data-t-now]');
    const n = quotes.length;
    let i = 0;

    function show(next, focus) {
      i = (next + n) % n;
      quotes.forEach((el, k) => { el.classList.toggle('is-active', k === i); el.setAttribute('aria-hidden', k === i ? 'false' : 'true'); });
      people.forEach((el, k) => { el.classList.toggle('is-active', k === i); el.setAttribute('aria-hidden', k === i ? 'false' : 'true'); });
      avatars.forEach((el, k) => {
        el.classList.toggle('is-active', k === i);
        el.setAttribute('aria-selected', k === i ? 'true' : 'false');
        el.tabIndex = k === i ? 0 : -1;
      });
      if (now) now.textContent = String(i + 1).padStart(2, '0');
      if (focus) avatars[i].focus();
    }

    root.querySelector('[data-t-prev]').addEventListener('click', () => show(i - 1));
    root.querySelector('[data-t-next]').addEventListener('click', () => show(i + 1));
    avatars.forEach((a, k) => {
      a.addEventListener('click', () => show(k));
      a.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight') { e.preventDefault(); show(i + 1, true); }
        if (e.key === 'ArrowLeft') { e.preventDefault(); show(i - 1, true); }
      });
    });
  }

  function initShowcase() {
    const root = document.querySelector('[data-show]');
    if (!root) return;
    const slides = [...root.querySelectorAll('.show-slide')];
    const n = slides.length;
    let i = 0;
    function show(next) {
      i = (next + n) % n;
      slides.forEach((el, k) => {
        el.classList.toggle('is-active', k === i);
        el.setAttribute('aria-hidden', k === i ? 'false' : 'true');
      });
    }
    root.querySelector('[data-show-prev]').addEventListener('click', () => show(i - 1));
    root.querySelector('[data-show-next]').addEventListener('click', () => show(i + 1));
    root.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') { e.preventDefault(); show(i + 1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); show(i - 1); }
    });
  }

  initBadge();
  initWorks();
  initResume();
  initViewBubbles();
  initTestimonials();
  initShowcase();
  initRouter();
})();

/* Tiny hash router: #/about shows the About page, anything else shows the home page */
function initRouter() {
  var page = document.getElementById('about-page');
  if (!page) return;
  function route(first) {
    var about = location.hash === '#/about';
    page.hidden = !about;
    document.body.classList.toggle('is-about', about);
    if (about) {
      window.scrollTo(0, 0);
      document.title = 'About — marvin wtf';
    } else {
      document.title = 'marvin wtf — Product designer & Framer developer';
      var id = location.hash.slice(1);
      var el = id && document.getElementById(id);
      if (el) el.scrollIntoView();
      else if (!first) window.scrollTo(0, 0);
    }
  }
  window.addEventListener('hashchange', function () { route(false); });
  window.addEventListener('popstate', function () { route(false); });
  // Back button: go home even where a bare "#" link or hashchange is unreliable (previews, iframes)
  var back = page.querySelector('.about-back');
  if (back) back.addEventListener('click', function (e) {
    e.preventDefault();
    try { location.hash = '#/'; } catch (err) {}
    route(false);
    window.scrollTo(0, 0);
  });
  route(true);
}
