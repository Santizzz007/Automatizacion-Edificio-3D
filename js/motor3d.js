/* =========================================================
   motor3d.js · Mini motor 3D hecho solo con transformaciones CSS
   - box()     caja con 5–6 caras (<div>)
   - flat()    plano horizontal (piso, marcas, sensores)
   - vplane()  plano vertical (muros, letreros, puertas)
   - sprite()  figura que siempre mira a la cámara (personas, etiquetas)
   - Cámara orbital: arrastrar = girar, rueda / pellizco = zoom
   Ejes del mundo: X → derecha, Y → hacia el frente, Z → arriba
   ========================================================= */
'use strict';

window.M3 = (() => {
  const el = (tag, cls, parent) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (parent) parent.appendChild(e);
    return e;
  };
  const tr = (x, y, z) => `translate3d(${x}px,${y}px,${z}px)`;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /* ---------- Geometría ---------- */
  function group(parent, x = 0, y = 0, z = 0, cls = '') {
    const g = el('div', 'g3' + (cls ? ' ' + cls : ''), parent);
    g.style.transform = tr(x, y, z);
    return g;
  }
  function setPos(e, x, y, z, extra = '') { e.style.transform = tr(x, y, z) + extra; }

  // Caja: (x, y) esquina sobre el plano, z = base. w → X, d → Y, h → Z
  function box(parent, o) {
    const { x = 0, y = 0, z = 0, w, d, h, cls = '', skip = '', bottom = false } = o;
    const b = el('div', 'box' + (cls ? ' ' + cls : ''), parent);
    b.style.width = w + 'px';
    b.style.height = d + 'px';
    b.style.transform = tr(x, y, z);
    const f = {};
    const add = (name, fw, fh, t) => {
      if (skip.split(' ').includes(name)) return;
      const e = el('div', 'face f-' + name, b);
      e.style.cssText = `width:${fw}px;height:${fh}px;left:${(w - fw) / 2}px;top:${(d - fh) / 2}px;transform:${t}`;
      f[name] = e;
    };
    add('top', w, d, `translateZ(${h}px)`);
    add('front', w, h, `translateZ(${h / 2}px) rotateX(-90deg) translateZ(${d / 2}px)`);
    add('back', w, h, `translateZ(${h / 2}px) rotateZ(180deg) rotateX(-90deg) translateZ(${d / 2}px)`);
    add('right', d, h, `translateZ(${h / 2}px) rotateZ(-90deg) rotateX(-90deg) translateZ(${w / 2}px)`);
    add('left', d, h, `translateZ(${h / 2}px) rotateZ(90deg) rotateX(-90deg) translateZ(${w / 2}px)`);
    if (bottom) add('bottom', w, d, 'translateZ(0.6px)');
    b.f = f;
    return b;
  }

  // Plano horizontal
  function flat(parent, o) {
    const { x = 0, y = 0, z = 0, w, d, cls = '' } = o;
    const e = el('div', 'flat' + (cls ? ' ' + cls : ''), parent);
    e.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${d}px;transform:translateZ(${z}px)`;
    return e;
  }

  // Plano vertical. (x, y) = esquina inferior izquierda vista desde el frente.
  // rot = 0 mira a +Y, 90 mira a −X, −90 mira a +X, 180 mira a −Y
  function vplane(parent, o) {
    const { x = 0, y = 0, z = 0, w, h, rot = 0, cls = '' } = o;
    const g = el('div', 'g3', parent);
    g.style.transform = `${tr(x, y, z)} rotateZ(${rot}deg)`;
    const p = el('div', 'vp' + (cls ? ' ' + cls : ''), g);
    p.style.cssText = `width:${w}px;height:${h}px;top:${-h}px;left:0`;
    return p;
  }

  /* ---------- Cámara ---------- */
  const VIEWS = {
    iso:             { spin: -30, tilt: 57, zoom: 0.97, fx: 800,  fy: 610, fz: 250, px: 0, py: 0 },
    edificio:        { spin: -34, tilt: 60, zoom: 1.4,  fx: 1090, fy: 300, fz: 330, px: 0, py: 0 },
    estacionamiento: { spin: -12, tilt: 50, zoom: 1.65, fx: 440,  fy: 700, fz: 0,   px: 0, py: 0 },
    superior:        { spin: 0,   tilt: 0,  zoom: 0.88, fx: 800,  fy: 575, fz: 0,   px: 0, py: 0 },
    frente:          { spin: 0,   tilt: 74, zoom: 1.05, fx: 800,  fy: 620, fz: 260, px: 0, py: 0 }
  };
  const KEYS = ['spin', 'tilt', 'zoom', 'fx', 'fy', 'fz', 'px', 'py'];
  const cam = {
    cur: { ...VIEWS.iso }, tgt: { ...VIEWS.iso },
    fit: 0.6, auto: false, dirty: true, el: null, vp: null, world: null, base: { w: 1480, h: 1020 },
    onUser: null
  };

  /* ---------- Sprites (miran siempre a la cámara) ---------- */
  const sprites = new Set();
  function sprite(parent, cls) {
    const e = el('div', 'sprite' + (cls ? ' ' + cls : ''), parent);
    const s = { el: e, x: 0, y: 0, z: 0 };
    sprites.add(s);
    return s;
  }
  function placeSprite(s) {
    // el punto de apoyo es el centro inferior del sprite
    s.el.style.transform = `${tr(s.x, s.y, s.z)} rotateZ(${-cam.cur.spin}deg) rotateX(${-cam.cur.tilt}deg) translate(-50%,-100%)`;
  }
  function dropSprite(s) { sprites.delete(s); }

  function applyCam() {
    const c = cam.cur, s = cam.fit * c.zoom;
    cam.vp.style.perspective = (2600 * s) + 'px';
    cam.el.style.transform =
      `translate(${c.px}px,${c.py}px) scale3d(${s},${s},${s}) rotateX(${c.tilt}deg) rotateZ(${c.spin}deg)`;
    cam.world.style.transform = tr(-c.fx, -c.fy, -c.fz);
    sprites.forEach(placeSprite);
  }

  function stepCamera(dt) {
    if (cam.auto) cam.tgt.spin += 9 * dt;
    const k = 1 - Math.exp(-dt * 9);
    let moved = false;
    for (const key of KEYS) {
      const d = cam.tgt[key] - cam.cur[key];
      if (Math.abs(d) > (key === 'zoom' ? 1e-4 : 0.01)) { cam.cur[key] += d * k; moved = true; }
      else cam.cur[key] = cam.tgt[key];
    }
    if (moved || cam.dirty) { cam.dirty = false; applyCam(); }
    return moved;
  }

  function view(name) {
    const v = VIEWS[name];
    if (!v) return;
    cam.auto = false;
    const cur = cam.cur.spin;
    let s = v.spin;
    while (s - cur > 180) s -= 360;
    while (s - cur < -180) s += 360;
    Object.assign(cam.tgt, v, { spin: s });
  }
  const rotate = deg => { cam.tgt.spin += deg; };
  const zoomBy = f => { cam.tgt.zoom = clamp(cam.tgt.zoom * f, 0.45, 3.4); };

  function initCamera({ viewport, camera, world, W, H, base }) {
    cam.vp = viewport; cam.el = camera; cam.world = world;
    if (base) cam.base = base;
    world.style.width = W + 'px';
    world.style.height = H + 'px';

    const fit = () => {
      const r = viewport.getBoundingClientRect();
      if (!r.width || !r.height) return;
      cam.fit = Math.min(r.width / cam.base.w, r.height / cam.base.h);
      cam.dirty = true;
    };
    new ResizeObserver(fit).observe(viewport);
    fit();

    const ptrs = new Map();
    let mode = 'rot', pinch = null;
    const pinchInfo = () => {
      const [a, b] = [...ptrs.values()];
      return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
    };
    const user = () => { cam.auto = false; if (cam.onUser) cam.onUser(); };

    viewport.addEventListener('contextmenu', e => e.preventDefault());
    viewport.addEventListener('pointerdown', e => {
      viewport.setPointerCapture(e.pointerId);
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      mode = (e.button === 1 || e.button === 2 || e.shiftKey) ? 'pan' : 'rot';
      pinch = ptrs.size === 2 ? pinchInfo() : null;
      viewport.classList.add('dragging');
      user();
    });
    viewport.addEventListener('pointermove', e => {
      const p = ptrs.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (ptrs.size === 1) {
        if (mode === 'rot') {
          cam.tgt.spin += dx * 0.35;
          cam.tgt.tilt = clamp(cam.tgt.tilt - dy * 0.3, 0, 84);
        } else {
          cam.tgt.px += dx; cam.tgt.py += dy;
        }
      } else if (ptrs.size === 2 && pinch) {
        const n = pinchInfo();
        cam.tgt.zoom = clamp(cam.tgt.zoom * n.d / pinch.d, 0.45, 3.4);
        cam.tgt.px += n.cx - pinch.cx;
        cam.tgt.py += n.cy - pinch.cy;
        pinch = n;
      }
    });
    const end = e => {
      ptrs.delete(e.pointerId);
      pinch = ptrs.size === 2 ? pinchInfo() : null;
      if (!ptrs.size) viewport.classList.remove('dragging');
    };
    viewport.addEventListener('pointerup', end);
    viewport.addEventListener('pointercancel', end);
    viewport.addEventListener('wheel', e => {
      e.preventDefault();
      zoomBy(Math.exp(-e.deltaY * 0.0012));
      user();
    }, { passive: false });
    viewport.addEventListener('dblclick', () => view('iso'));

    window.addEventListener('keydown', e => {
      if (e.target.closest('input, textarea, select')) return;
      const k = e.key;
      if (k === 'ArrowLeft') rotate(-10);
      else if (k === 'ArrowRight') rotate(10);
      else if (k === 'ArrowUp') cam.tgt.tilt = clamp(cam.tgt.tilt - 6, 0, 84);
      else if (k === 'ArrowDown') cam.tgt.tilt = clamp(cam.tgt.tilt + 6, 0, 84);
      else if (k === '+' || k === '=') zoomBy(1.15);
      else if (k === '-' || k === '_') zoomBy(1 / 1.15);
      else return;
      e.preventDefault();
      user();
    });
    applyCam();
    return cam;
  }

  return { el, group, setPos, box, flat, vplane, sprite, placeSprite, dropSprite, initCamera, stepCamera, view, rotate, zoomBy, cam };
})();
