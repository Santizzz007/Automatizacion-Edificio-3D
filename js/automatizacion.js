/* =========================================================
   automatizacion.js · Lógica de control y simulación
   1) Estacionamiento  2) Puerta corrediza  3) Elevador
   4) Servicios (iluminación, clima, agua, bomba) + monitoreo
   ========================================================= */
'use strict';

(() => {
  /* ---------- Utilidades ---------- */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const tog = (e, c, on) => { if (e && e.classList.contains(c) !== on) e.classList.toggle(c, on); };
  const fname = f => (f === 0 ? 'PB' : `piso ${f}`);
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

  const C = Edificio.C;
  const world = $('#world');
  const R = Edificio.build(world);
  const cam = M3.initCamera({ viewport: $('#viewport'), camera: $('#camera'), world, W: C.W, H: C.H });

  /* =========================================================
     Tiempo simulado: 1 s de simulación = 1 min en el reloj
     ========================================================= */
  const SIM = { t: 0, speed: 1, paused: false, clock: 8 * 60, running: false, lastSample: -1 };
  const CANCEL = new Error('cancelado');
  let waiters = [];
  const until = check => new Promise((res, rej) => { if (check()) res(); else waiters.push({ check, res, rej }); });
  const sleep = s => { const end = SIM.t + s; return until(() => SIM.t >= end); };
  function runWaiters() {
    if (!waiters.length) return;
    const keep = [];
    for (const w of waiters) {
      let ok = false;
      try { ok = w.check(); } catch (e) { w.rej(e); continue; }
      if (ok) w.res(); else keep.push(w);
    }
    waiters = keep;
  }
  function cancelAll() { const w = waiters; waiters = []; w.forEach(x => x.rej(CANCEL)); }
  const spawn = fn => fn().catch(e => { if (e !== CANCEL) console.error(e); });
  const lock = () => ({ busy: false });
  const acquire = m => until(() => (m.busy ? false : (m.busy = true)));
  const release = m => { m.busy = false; };
  const clockStr = () => {
    const m = Math.floor(SIM.clock) % 1440;
    return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  };

  /* ---------- Bitácora ---------- */
  const LOG = [];
  const logEl = $('#log');
  function log(icon, msg, kind = '') {
    const e = { t: clockStr(), icon, msg, kind };
    LOG.push(e);
    if (LOG.length > 800) LOG.shift();
    const li = document.createElement('li');
    li.className = kind;
    li.innerHTML = `<time>${e.t}</time><span>${icon}</span><p></p>`;
    li.querySelector('p').textContent = msg;
    logEl.prepend(li);
    while (logEl.children.length > 40) logEl.lastChild.remove();
    $('#logCount').textContent = LOG.length;
  }

  /* =========================================================
     Personas (sprites) y autos
     ========================================================= */
  const people = new Set();
  const SHIRTS = ['#e74c3c', '#3498db', '#9b59b6', '#f39c12', '#16a085', '#d35400', '#34495e', '#c2185b', '#27ae60'];
  const parentOf = f => (f === null ? world : f === 'cab' ? R.cab.box : R.floors[f].g);

  function newPerson(x, y, floor = null) {
    const s = M3.sprite(parentOf(floor), 'person');
    s.el.innerHTML = '<i class="pin"><b></b></i>';
    s.el.style.setProperty('--shirt', pick(SHIRTS));
    const p = { s, x, y, floor, path: [], speed: rand(64, 82) };
    people.add(p);
    placePerson(p);
    return p;
  }
  function placePerson(p) {
    const s = p.s;
    if (p.floor === 'cab') { s.x = p.x - C.CAB.x; s.y = p.y - C.CAB.y; s.z = 1; }
    else { s.x = p.x; s.y = p.y; s.z = p.floor === null ? 2 : C.SLAB + 0.5; }
    M3.placeSprite(s);
  }
  function setFloor(p, f) { p.floor = f; parentOf(f).appendChild(p.s.el); placePerson(p); }
  function removePerson(p) {
    people.delete(p);
    M3.dropSprite(p.s);
    p.s.el.classList.add('bye');
    setTimeout(() => p.s.el.remove(), 500);
  }
  const walk = (p, pts) => { p.path = pts.map(([x, y]) => ({ x, y })); return until(() => p.path.length === 0); };

  function updatePeople(dt) {
    for (const p of people) {
      if (!p.path.length) { tog(p.s.el, 'walk', false); continue; }
      let step = p.speed * dt;
      while (step > 0 && p.path.length) {
        const t = p.path[0], dx = t.x - p.x, dy = t.y - p.y, d = Math.hypot(dx, dy);
        if (d <= step) { p.x = t.x; p.y = t.y; p.path.shift(); step -= d; }
        else { p.x += dx / d * step; p.y += dy / d * step; step = 0; }
      }
      tog(p.s.el, 'walk', true);
      placePerson(p);
    }
  }

  const cars = new Set();
  const CAR_COLORS = ['#e53935', '#1e88e5', '#fdd835', '#43a047', '#8e24aa', '#fb8c00', '#eceff1', '#37474f', '#00acc1', '#6d4c41'];
  function newCar(x, y, h, color) {
    const g = Edificio.makeCar(world, color || pick(CAR_COLORS));
    const c = { g, x, y, h, path: [], rev: false, spot: null, owner: null };
    cars.add(c);
    placeCar(c);
    return c;
  }
  function placeCar(c) { c.g.style.transform = `translate3d(${c.x}px,${c.y}px,1px) rotateZ(${c.h}deg)`; }
  function removeCar(c) { cars.delete(c); c.g.classList.add('bye'); setTimeout(() => c.g.remove(), 600); }
  const drive = (c, pts, rev = false) => { c.path = pts.map(([x, y]) => ({ x, y })); c.rev = rev; return until(() => c.path.length === 0); };

  function updateCars(dt) {
    for (const c of cars) {
      if (!c.path.length) continue;
      const t = c.path[0], dx = t.x - c.x, dy = t.y - c.y, d = Math.hypot(dx, dy);
      if (d < 0.5) { c.path.shift(); continue; }
      let want = Math.atan2(dx, -dy) * 180 / Math.PI;
      if (c.rev) want += 180;
      const diff = ((want - c.h) % 360 + 540) % 360 - 180;
      c.h += clamp(diff, -250 * dt, 250 * dt);
      const v = (c.rev ? 70 : 150) * (Math.abs(diff) > 30 ? 0.35 : 1) * dt;
      if (d <= v) { c.x = t.x; c.y = t.y; c.path.shift(); }
      else { c.x += dx / d * v; c.y += dy / d * v; }
      placeCar(c);
    }
  }

  /* =========================================================
     1) ESTACIONAMIENTO
     ========================================================= */
  const P = {};
  const spots = R.spots;
  function resetParking() {
    Object.assign(P, {
      gateIn: { arm: 0, tgt: 0, moving: false }, gateOut: { arm: 0, tgt: 0, moving: false },
      mode: 'auto', inLock: lock(), outLock: lock(), queue: 0, entries: 0, exits: 0, denied: 0, loopIn: false, loopOut: false
    });
    spots.forEach(s => { s.occ = false; s.res = false; s.car = null; });
  }
  const freeCount = () => spots.filter(s => !s.occ && !s.res).length;
  function pickSpot() {
    const f = spots.filter(s => !s.occ && !s.res);
    if (!f.length) return null;
    f.sort((a, b) => Math.hypot(a.x - 800, a.y - 640) - Math.hypot(b.x - 800, b.y - 640));
    return Math.random() < 0.55 ? f[0] : pick(f);
  }
  const pathToSpot = s => (s.x === 170 && s.row === 0 ? [[170, s.y]] : [[170, 640], [s.x, 640], [s.x, s.y]]);

  async function carArrives(color) {
    P.queue++;
    await acquire(P.inLock);
    P.queue--;
    const c = newCar(-70, 1115, 90, color);
    try {
      await drive(c, [[170, 1115], [170, 1000]]);
      P.loopIn = true;
      log('🚗', 'Lazo inductivo de entrada: vehículo detectado', 'park');
      await sleep(0.7);
      const s = pickSpot();
      if (!s) {
        P.denied++;
        log('⛔', 'Estacionamiento LLENO: acceso denegado, la pluma permanece abajo', 'warn');
        await sleep(1.6);
        P.loopIn = false;
        await drive(c, [[170, 1115]], true);
        await drive(c, [[-90, 1115]]);
        removeCar(c);
        return null;
      }
      s.res = true; c.spot = s;
      P.gateIn.tgt = 1;
      log('✅', `Cajón ${s.id} asignado: semáforo verde y sube la pluma de entrada`, 'park');
      await until(() => P.gateIn.arm > 0.96);
      await drive(c, [[170, 900]]);
      P.loopIn = false;
      await drive(c, [[170, 830]]);
      P.gateIn.tgt = 0;
      P.entries++;
    } finally { release(P.inLock); }
    await drive(c, pathToSpot(c.spot));
    c.spot.res = false; c.spot.occ = true; c.spot.car = c;
    log('🅿️', `Auto estacionado en el cajón ${c.spot.id} (sensor: ocupado)`, 'park');
    return c;
  }

  async function carLeaves(c) {
    await acquire(P.outLock);
    try {
      const s = c.spot;
      await drive(c, [[s.x, 640]], true);
      s.occ = false; s.car = null; c.spot = null;
      log('🅿️', `Cajón ${s.id} liberado`, 'park');
      await drive(c, [[680, 640], [680, 858]]);
      P.loopOut = true;
      log('🚙', 'Lazo de salida: vehículo detectado, sube la pluma de salida', 'park');
      P.gateOut.tgt = 1;
      await until(() => P.gateOut.arm > 0.96);
      await drive(c, [[680, 960]]);
      P.loopOut = false;
      await drive(c, [[680, 1012]]);
      P.gateOut.tgt = 0;
      P.exits++;
    } finally { release(P.outLock); }
    await drive(c, [[680, 1115], [1700, 1115]]);
    removeCar(c);
  }

  function updateParking(dt) {
    for (const G of [P.gateIn, P.gateOut]) {
      const tgt = P.mode === 'open' ? 1 : G.tgt;
      const d = tgt - G.arm;
      G.moving = Math.abs(d) > 1e-3;
      if (G.moving) G.arm = clamp(G.arm + Math.sign(d) * dt / 1.1, 0, 1);
    }
  }

  /* =========================================================
     2) PUERTA CORREDIZA
     ========================================================= */
  const D = {};
  function resetDoor() { Object.assign(D, { mode: 'auto', pos: 0, tgt: 0, hold: 0, openings: 0, sensor: false, obstacle: false, moving: false }); }
  const inZone = p => (p.floor === null || p.floor === 0) && p.x > 1025 && p.x < 1155 && p.y > 330 && p.y < 495;
  const inDoorway = p => (p.floor === null || p.floor === 0) && p.x > 1036 && p.x < 1144 && p.y > 394 && p.y < 428;

  function updateDoor(dt) {
    const list = [...people];
    D.sensor = D.obstacle || list.some(inZone);
    let tgt;
    if (D.mode === 'open') tgt = 1;
    else if (D.mode === 'locked') tgt = 0;
    else if (D.sensor) { tgt = 1; D.hold = 1.5; }
    else { D.hold -= dt; tgt = D.hold > 0 ? 1 : 0; }
    if (tgt === 0 && D.pos > 0 && D.mode !== 'locked' && list.some(inDoorway)) {
      if (D.tgt === 0) log('⚠️', 'Seguridad: persona en el umbral, la puerta se reabre', 'warn');
      tgt = 1;
    }
    if (tgt === 1 && D.tgt === 0 && D.pos < 0.05) {
      D.openings++;
      if (D.mode === 'auto') log('🚪', 'Sensor de presencia activo: abre la puerta corrediza', 'door');
    }
    if (tgt === 0 && D.tgt === 1 && D.mode === 'auto') log('🚪', 'Zona libre: la puerta se cierra', 'door');
    D.tgt = tgt;
    const before = D.pos;
    D.pos = tgt > D.pos ? Math.min(1, D.pos + dt / 0.9) : Math.max(0, D.pos - dt / 1.1);
    D.moving = D.pos !== before;
  }

  async function enterBuilding(p) {
    await walk(p, [[C.DOORX + rand(-12, 12), 486]]);
    if (D.mode === 'locked') log('🔒', 'Puerta bloqueada: una persona espera afuera', 'warn');
    await until(() => D.pos > 0.85);
    await walk(p, [[p.x, 404]]);
    setFloor(p, 0);
    await walk(p, [[p.x, 372]]);
  }
  async function exitBuilding(p) {
    await walk(p, [[C.DOORX + rand(-12, 12), 372]]);
    if (D.mode === 'locked') log('🔒', 'Puerta bloqueada: una persona espera para salir', 'warn');
    await until(() => D.pos > 0.85);
    await walk(p, [[p.x, 414]]);
    setFloor(p, null);
    await walk(p, [[p.x, 486]]);
  }

  /* =========================================================
     3) ELEVADOR · control selectivo-colectivo
     ========================================================= */
  const E = {};
  function resetElevator() {
    Object.assign(E, { pos: 0, dir: 0, moving: false, target: null, v: 0, door: 0, st: 'closed', openT: 0, hold: 0, req: new Set(), stop: false, trips: 0, slot: 0 });
  }
  const atFloor = f => !E.moving && Math.abs(E.pos - f) < 1e-3;

  function elevCall(f, who = 'Llamada') {
    if (E.stop) log('⛔', `Elevador en paro de emergencia: ${who.toLowerCase()} en espera`, 'warn');
    if (atFloor(f) && E.st !== 'closed') {
      if (E.st === 'closing') E.st = 'opening';
      E.openT = Math.max(E.openT, 1.6);
      return;
    }
    if (!E.req.has(f)) { E.req.add(f); log('🛗', `${who} registrada: ${fname(f)}`, 'elev'); }
  }
  function nextTarget() {
    const r = [...E.req];
    const up = r.filter(f => f > E.pos + 1e-3), dn = r.filter(f => f < E.pos - 1e-3);
    if (E.dir >= 0 && up.length) return [Math.min(...up), 1];
    if (E.dir <= 0 && dn.length) return [Math.max(...dn), -1];
    if (up.length) return [Math.min(...up), 1];
    if (dn.length) return [Math.max(...dn), -1];
    return null;
  }
  function updateElevator(dt) {
    if (E.stop) { E.v = 0; return; }
    if (E.st === 'opening') { E.door = Math.min(1, E.door + dt / 0.7); if (E.door >= 1) { E.st = 'open'; E.openT = Math.max(E.openT, 2.2); } return; }
    if (E.st === 'open') { if (E.hold > 0) E.openT = Math.max(E.openT, 0.9); E.openT -= dt; if (E.openT <= 0) E.st = 'closing'; return; }
    if (E.st === 'closing') {
      if (E.hold > 0) { E.st = 'opening'; return; }
      E.door = Math.max(0, E.door - dt / 0.8);
      if (E.door <= 0) E.st = 'closed';
      return;
    }
    if (!E.moving) {
      const cur = Math.round(E.pos);
      if (E.req.has(cur)) { E.req.delete(cur); E.st = 'opening'; E.openT = 2.2; return; }
      const nt = nextTarget();
      if (!nt) { E.dir = 0; return; }
      [E.target, E.dir] = nt;
      E.moving = true; E.v = 0;
      log('🛗', `Cabina sale de ${fname(cur)} hacia ${fname(E.target)} ${E.dir > 0 ? '▲' : '▼'}`, 'elev');
      return;
    }
    // paradas intermedias en el mismo sentido
    const cand = [...E.req].filter(f => (f - E.pos) * E.dir > 0.3);
    if (cand.length) {
      const near = E.dir > 0 ? Math.min(...cand) : Math.max(...cand);
      if ((near - E.target) * E.dir < 0) E.target = near;
    }
    const dist = Math.abs(E.target - E.pos);
    E.v = Math.min(0.95, E.v + 1.3 * dt, Math.sqrt(2 * 1.1 * dist) + 0.06);
    const step = E.v * dt;
    if (step >= dist) {
      E.pos = E.target; E.moving = false; E.v = 0; E.trips++;
      E.req.delete(E.target);
      E.st = 'opening'; E.openT = 2.2;
      log('🛗', `Cabina en ${fname(E.target)}: abre puertas`, 'elev');
    } else E.pos += step * E.dir;
  }

  const SLOTS = [[28, 40], [56, 40], [28, 62], [56, 62]];
  const land = () => [935 + rand(-12, 12), C.LANDY + rand(-5, 5)];
  async function useElevator(p, from, to) {
    if (from === to) return;
    await walk(p, [land()]);
    elevCall(from, 'Llamada de piso');
    await until(() => atFloor(from) && E.st === 'open');
    E.hold++;
    try {
      const sl = SLOTS[E.slot++ % SLOTS.length];
      await walk(p, [[C.CAB.x + sl[0], C.CAB.y + sl[1]]]);
      setFloor(p, 'cab');
    } finally { E.hold = Math.max(0, E.hold - 1); }
    elevCall(to, 'Botón de cabina');
    await until(() => atFloor(to) && E.st === 'open');
    E.hold++;
    try {
      setFloor(p, to);
      await walk(p, [land()]);
    } finally { E.hold = Math.max(0, E.hold - 1); }
  }

  /* =========================================================
     4) SERVICIOS: iluminación, clima, agua y bomba
     ========================================================= */
  const S = {};
  function resetServices() {
    Object.assign(S, {
      setpoint: 23, sel: 1,
      floors: [0, 1, 2, 3, 4].map(n => ({
        n, light: { mode: 'auto', on: false, off: 0 }, hvac: { mode: 'auto', on: false },
        temp: rand(25.4, 27.2), users: 0, manual: 0, water: false, seats: new Set()
      })),
      pump: { mode: 'auto', on: false }, tank: 360, cap: 1000,
      energy: 0, waterTotal: 0, power: 0, flow: 0
    });
  }
  const occ = n => { let k = 0; for (const p of people) if (p.floor === n) k++; return k; };
  const pct = () => Math.round(S.tank / S.cap * 100);

  function updateServices(dt) {
    let lights = 0, acs = 0, taps = 0;
    for (const F of S.floors) {
      const o = occ(F.n);
      const L = F.light;
      if (L.mode === 'on') L.on = true;
      else if (L.mode === 'off') L.on = false;
      else if (o > 0) {
        if (!L.on) log('💡', `Presencia en ${fname(F.n)}: se enciende la iluminación`, 'serv');
        L.on = true; L.off = 3;
      } else if (L.on) {
        L.off -= dt;
        if (L.off <= 0) { L.on = false; log('💡', `${cap(fname(F.n))} sin ocupantes: iluminación apagada (ahorro)`, 'serv'); }
      }
      const H = F.hvac, was = H.on;
      if (H.mode === 'on') H.on = true;
      else if (H.mode === 'off') H.on = false;
      else if (o > 0) { if (F.temp > S.setpoint + 0.4) H.on = true; else if (F.temp < S.setpoint - 0.6) H.on = false; }
      else H.on = false;
      if (H.mode === 'auto' && H.on !== was) {
        log('❄️', H.on ? `Clima de ${fname(F.n)} encendido (${F.temp.toFixed(1)} °C > ${S.setpoint} °C)` : `Clima de ${fname(F.n)} apagado`, 'serv');
      }
      const target = H.on ? S.setpoint - 1 : 27.5 + o * 0.35;
      F.temp += (target - F.temp) * (H.on ? 0.1 : 0.025) * dt;
      F.manual = Math.max(0, F.manual - dt);
      F.water = (F.users > 0 || F.manual > 0) && S.tank > 1;
      if (L.on) lights++;
      if (H.on) acs++;
      if (F.water) taps++;
    }
    // Agua: 8 L/min por llave; bomba de 120 L/min; tanque de 1000 L
    S.flow = taps * 8;
    const used = Math.min(S.tank, S.flow * dt);
    const PU = S.pump, pb = PU.on;
    if (PU.mode === 'on') PU.on = true;
    else if (PU.mode === 'off') PU.on = false;
    else if (S.tank < 0.3 * S.cap) PU.on = true;
    else if (S.tank >= 0.92 * S.cap) PU.on = false;
    if (PU.on !== pb && PU.mode === 'auto') log('💧', PU.on ? `Tanque al ${pct()} %: arranca la bomba de la cisterna` : `Tanque al ${pct()} %: bomba detenida`, 'serv');
    S.tank = clamp(S.tank - used + (PU.on ? 120 * dt : 0), 0, S.cap);
    S.waterTotal += used;
    // Potencia (kW) y energía (kWh): dt simulado = minutos de reloj
    S.power = 0.8 + lights * 0.6 + acs * 1.8 + (E.moving ? 7.5 : 0.3) + (D.moving ? 0.25 : 0) +
      (P.gateIn.moving ? 0.2 : 0) + (P.gateOut.moving ? 0.2 : 0) + (PU.on ? 1.5 : 0);
    S.energy += S.power * dt / 60;
  }

  /* =========================================================
     Rutinas de personas (usadas por los botones y la simulación)
     ========================================================= */
  const SEATS = [[1050, 372], [1160, 372], [1105, 304], [1190, 304], [1020, 304]];
  function takeSeat(n) {
    const F = S.floors[n];
    for (let i = 0; i < SEATS.length; i++) if (!F.seats.has(i)) { F.seats.add(i); return i; }
    return Math.floor(Math.random() * SEATS.length);
  }
  async function work(p, n, stay) {
    if (n === 0) { await walk(p, [[1195, 345]]); await sleep(stay); return; }
    const F = S.floors[n], i = takeSeat(n), seat = SEATS[i];
    try {
      await walk(p, [[seat[0], 398], seat]);
      await sleep(stay * 0.45);
      if (Math.random() < 0.85) {
        await walk(p, [[seat[0], 398], [1262, 404]]);
        F.users++;
        log('💧', `Uso de agua en ${fname(n)} (lavabo)`, 'serv');
        try { await sleep(4); } finally { F.users--; }
        await walk(p, [[seat[0], 398], seat]);
      }
      await sleep(stay * 0.55);
      await walk(p, [[seat[0], 398]]);
    } finally { F.seats.delete(i); }
  }

  async function employee(floor, stay, { car = true } = {}) {
    let c = null, p, s;
    if (car) {
      c = await carArrives();
      if (!c) return;
      s = c.spot;
      p = newPerson(s.x + 34, s.y, null);
      c.owner = p;
      log('👤', `Conductor baja del auto en el cajón ${s.id}`, 'people');
      await walk(p, [[s.x + 34, 640], [792, 640], [940, 560], [C.DOORX, 486]]);
    } else {
      p = newPerson(1590, 1024, null);
      log('🚶', 'Peatón llega por la banqueta', 'people');
      await walk(p, [[1300, 1024], [1230, 760], [C.DOORX, 486]]);
    }
    await enterBuilding(p);
    await useElevator(p, 0, floor);
    await work(p, floor, stay);
    await useElevator(p, floor, 0);
    await exitBuilding(p);
    if (c) {
      await walk(p, [[940, 560], [792, 640], [s.x + 34, 640], [s.x + 34, s.y]]);
      removePerson(p);
      c.owner = null;
      log('👤', `Conductor regresa a su auto (cajón ${s.id})`, 'people');
      await sleep(0.6);
      await carLeaves(c);
    } else {
      await walk(p, [[1230, 760], [1300, 1024], [1620, 1024]]);
      removePerson(p);
    }
  }

  async function visitorIn() {
    const p = newPerson(1250, 760, null);
    await walk(p, [[C.DOORX, 486]]);
    await enterBuilding(p);
    await walk(p, [[1195, 345]]);
    log('🛎️', 'Visitante se registra en recepción', 'people');
    await sleep(4);
    removePerson(p);
  }
  async function visitorOut() {
    const p = newPerson(1195, 345, 0);
    log('🚶', 'Persona sale desde recepción', 'people');
    await exitBuilding(p);
    await walk(p, [[1250, 760], [1300, 1024], [1620, 1024]]);
    removePerson(p);
  }
  async function passenger(floor) {
    const p = newPerson(1195, 345, 0);
    log('👤', `Pasajero en PB con destino a ${fname(floor)}`, 'people');
    await useElevator(p, 0, floor);
    await work(p, floor, 10);
    await useElevator(p, floor, 0);
    await walk(p, [[1195, 345]]);
    removePerson(p);
  }

  /* =========================================================
     Simulación integral
     ========================================================= */
  const INITIAL_PARKED = [2, 4, 5, 7, 9];
  function parkInitialCars() {
    INITIAL_PARKED.forEach(id => {
      const s = spots[id - 1];
      const c = newCar(s.x, s.y, s.h);
      c.spot = s; s.occ = true; s.car = c;
    });
  }

  async function fullSimulation() {
    resetAll(false);
    SIM.running = true;
    setPaused(false);
    if (SIM.speed === 1) setSpeed(2);
    log('▶️', 'Inicia la simulación integral del edificio', 'sim');
    const plan = [
      [0.3, () => employee(3, 26)],
      [5, () => employee(1, 22, { car: false })],
      [9, () => employee(4, 24)],
      [14, () => employee(2, 18)],
      [19, () => employee(3, 16, { car: false })],
      [23, () => employee(1, 14)],
      [29, () => carArrives()],                       // ya no hay lugar: acceso denegado
      [33, () => employee(4, 12, { car: false })]
    ];
    const t0 = SIM.t, tasks = [];
    try {
      for (const [at, fn] of plan) {
        await until(() => SIM.t - t0 >= at);
        tasks.push(fn());
      }
      await Promise.all(tasks);
      await sleep(4);
      log('🏁', `Fin de la simulación: ${S.energy.toFixed(2)} kWh, ${Math.round(S.waterTotal)} L de agua, ${E.trips} paradas de elevador, ${D.openings} aperturas de puerta, ${P.entries} entradas y ${P.exits} salidas de autos`, 'sim');
    } catch (e) {
      if (e !== CANCEL) console.error(e);
    } finally {
      tasks.forEach(t => t.catch(() => {}));
      SIM.running = false;
    }
  }

  function resetAll(withLog = true) {
    cancelAll();
    people.forEach(p => { M3.dropSprite(p.s); p.s.el.remove(); });
    people.clear();
    cars.forEach(c => c.g.remove());
    cars.clear();
    resetParking(); resetDoor(); resetElevator(); resetServices();
    parkInitialCars();
    SIM.t = 0; SIM.clock = 8 * 60; SIM.running = false; SIM.lastSample = -1;
    samples.length = 0;
    LOG.length = 0;
    logEl.innerHTML = '';
    syncControls();
    if (withLog) log('↺', 'Sistema reiniciado: 5 de 9 cajones ocupados, edificio vacío', 'sim');
  }

  /* =========================================================
     Render 3D del estado
     ========================================================= */
  let lastFree = -1;
  function render() {
    // Estacionamiento
    R.gateIn.pivot.style.transform = `translate3d(${R.gateIn.px}px,${R.gateIn.ay}px,46px) rotateY(${-80 * P.gateIn.arm}deg)`;
    R.gateOut.pivot.style.transform = `translate3d(${R.gateOut.px}px,${R.gateOut.ay}px,46px) rotateY(${80 * P.gateOut.arm}deg)`;
    tog(R.gateIn.light, 'go', P.mode === 'open' || P.gateIn.tgt === 1);
    tog(R.gateOut.light, 'go', P.mode === 'open' || P.gateOut.tgt === 1);
    tog(R.loopIn, 'on', P.loopIn);
    tog(R.loopOut, 'on', P.loopOut);
    spots.forEach(s => tog(s.led, 'occ', s.occ || s.res));
    const free = freeCount();
    if (free !== lastFree) {
      lastFree = free;
      R.signFree.textContent = free ? `LIBRES ${free}` : 'LLENO';
      tog(R.signFree, 'full', !free);
    }
    // Puerta
    R.door.l.style.transform = `translateX(${-46 * D.pos}px)`;
    R.door.r.style.transform = `translateX(${46 * D.pos}px)`;
    tog(R.door.sensor, 'on', D.sensor);
    tog(R.door.zoneIn, 'on', D.sensor);
    // Elevador
    const z = C.floorZ(E.pos) + C.SLAB;
    M3.setPos(R.cab.box, C.CAB.x, C.CAB.y, z);
    R.cab.l.style.transform = `translateX(${-100 * E.door}%)`;
    R.cab.r.style.transform = `translateX(${100 * E.door}%)`;
    const top = z + C.CAB.h, len = Math.max(2, C.floorZ(C.N) - top);
    R.cable.wrap.style.transform = `translate3d(934px,325px,${top}px)`;
    R.cable.p.style.height = len + 'px';
    R.cable.p.style.top = -len + 'px';
    tog(R.cab.box, 'stop', E.stop);
    // Servicios
    let anyAC = false, anyWater = false;
    S.floors.forEach((F, n) => {
      const V = R.floors[n];
      tog(V.glow, 'on', F.light.on);
      V.lamps.forEach(l => tog(l, 'on', F.light.on));
      tog(V.ac, 'on', F.hvac.on);
      tog(V.air, 'on', F.hvac.on);
      if (V.stream) tog(V.stream, 'on', F.water);
      anyAC = anyAC || F.hvac.on;
      anyWater = anyWater || F.water;
    });
    const flowing = anyWater || S.pump.on;
    R.floors.forEach(V => tog(V.pipe, 'flow', flowing));
    R.roofPipes.forEach(b => tog(b, 'flow', flowing));
    tog(R.pumpPipe, 'flow', S.pump.on);
    tog(R.pump, 'on', S.pump.on);
    tog(R.cond, 'on', anyAC);
    R.tankFill.style.height = pct() + '%';
    tog(R.tankFill, 'low', S.tank < 0.3 * S.cap);
  }

  // Textos 3D y panel (4 veces por segundo)
  function renderSlow() {
    const cur = Math.round(E.pos);
    const digit = E.stop ? '⛔' : cur === 0 ? 'PB' : String(cur);
    const arrow = E.moving ? (E.dir > 0 ? '▲' : '▼') : '';
    R.floors.forEach((V, n) => {
      V.hDigit.textContent = digit;
      V.hArrow.textContent = arrow;
      tog(V.hLamp, 'on', E.req.has(n));
      V.tdisp.textContent = Math.round(S.floors[n].temp) + '°';
    });
    R.tankTxt.textContent = pct() + '%';
    updatePanel();
  }

  /* =========================================================
     Panel de control y monitoreo
     ========================================================= */
  // Mapa de cajones
  const pmap = $('#parkMap');
  const pcells = spots.map(s => {
    const d = document.createElement('i');
    d.textContent = s.id;
    d.style.gridArea = s.row ? `2 / ${s.id - 5}` : `1 / ${s.id}`;
    pmap.appendChild(d);
    return d;
  });

  // Tabla por piso
  const ftab = $('#ftab');
  const frows = [4, 3, 2, 1, 0].map(n => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<th>${n ? 'P' + n : 'PB'}</th><td class="o"></td><td class="l"></td><td class="h"></td><td class="w"></td>`;
    ftab.appendChild(tr);
    return { n, o: tr.querySelector('.o'), l: tr.querySelector('.l'), h: tr.querySelector('.h'), w: tr.querySelector('.w'), tr };
  });

  const txt = (id, v) => { const e = typeof id === 'string' ? $(id) : id; if (e && e.textContent !== String(v)) e.textContent = v; };
  function updatePanel() {
    const free = freeCount(), used = spots.length - free;
    txt('#clock', clockStr());
    txt('#simPill', SIM.paused ? 'En pausa' : SIM.running ? 'Simulando…' : 'Modo manual');
    tog($('#simPill'), 'live', SIM.running && !SIM.paused);
    tog($('#btnSim'), 'running', SIM.running);
    txt('#btnSim span:last-child', SIM.running ? 'Reiniciar simulación integral' : 'Simular uso de todo el edificio');
    // Estacionamiento
    pcells.forEach((d, i) => { tog(d, 'occ', spots[i].occ); tog(d, 'res', spots[i].res); });
    txt('#pkFree', free); txt('#pkIn', P.entries); txt('#pkOut', P.exits); txt('#pkQueue', P.queue);
    // Puerta
    const ds = D.pos >= 1 ? 'Abierta' : D.pos <= 0 ? 'Cerrada' : (D.tgt ? 'Abriendo…' : 'Cerrando…');
    txt('#doorState', ds);
    txt('#doorSensor', D.sensor ? 'presencia detectada' : 'zona libre');
    tog($('#doorSensor'), 'hot', D.sensor);
    txt('#doorCount', D.openings);
    $('#dvL').style.transform = `translateX(${-90 * D.pos}%)`;
    $('#dvR').style.transform = `translateX(${90 * D.pos}%)`;
    // Elevador
    const cur = Math.round(E.pos);
    txt('#eFloor', E.stop ? '⛔' : cur === 0 ? 'PB' : cur);
    txt('#eDir', E.moving ? (E.dir > 0 ? '▲' : '▼') : '•');
    const est = E.stop ? 'Paro de emergencia' : E.moving ? `En marcha hacia ${fname(E.target)}` :
      ({ closed: 'Detenido · puertas cerradas', opening: 'Abriendo puertas', open: 'Puertas abiertas', closing: 'Cerrando puertas' })[E.st];
    txt('#eState', est);
    $$('#eKeys button').forEach(b => tog(b, 'lit', E.req.has(+b.dataset.f)));
    txt('#eTrips', E.trips);
    txt('#eRiders', [...people].filter(p => p.floor === 'cab').length);
    txt('#eReq', E.req.size);
    tog($('#bEStop'), 'on', E.stop);
    // Servicios (piso seleccionado)
    const F = S.floors[S.sel];
    segSet('#segLight', F.light.mode); segSet('#segHvac', F.hvac.mode); segSet('#segPump', S.pump.mode);
    txt('#tSet', S.setpoint + ' °C');
    txt('#srvTemp', F.temp.toFixed(1) + ' °C');
    txt('#srvState', `${F.light.on ? '💡 encendida' : '💡 apagada'} · ${F.hvac.on ? '❄️ clima on' : '❄️ clima off'} · ${F.water ? '💧 agua abierta' : '💧 cerrada'}`);
    $('#tankBar').style.width = pct() + '%';
    tog($('#tankBar'), 'low', S.tank < 0.3 * S.cap);
    txt('#tankTxt', `${pct()} % · ${Math.round(S.tank)} L · bomba ${S.pump.on ? 'ON' : 'OFF'}`);
    // KPIs
    txt('#kPark', `${used}/${spots.length}`);
    $('#kParkBar').style.width = (used / spots.length * 100) + '%';
    const inside = [...people].filter(p => p.floor !== null).length;
    txt('#kPeople', inside);
    txt('#kPower', S.power.toFixed(1));
    txt('#kEnergy', S.energy.toFixed(2));
    txt('#kWater', Math.round(S.waterTotal));
    txt('#kFlow', `${S.flow} L/min`);
    txt('#kTank', pct() + '%');
    $('#kTankBar').style.width = pct() + '%';
    tog($('#kTankBar'), 'low', S.tank < 0.3 * S.cap);
    txt('#kPump', S.pump.on ? 'Bomba encendida' : 'Bomba apagada');
    txt('#kTrips', E.trips);
    txt('#kDoor', D.openings);
    // Tabla por piso
    frows.forEach(r => {
      const f = S.floors[r.n];
      txt(r.o, occ(r.n));
      txt(r.l, f.light.on ? 'ON' : '—');
      txt(r.h, (f.hvac.on ? '❄ ' : '') + f.temp.toFixed(1));
      txt(r.w, r.n === 0 ? '·' : f.water ? '8' : '—');
      tog(r.l, 'on', f.light.on); tog(r.h, 'on', f.hvac.on); tog(r.w, 'on', f.water);
      tog(r.tr, 'sel', r.n === S.sel);
    });
    drawChart();
  }

  /* ---------- Gráfica de potencia (SVG, una serie) ---------- */
  const samples = [];
  const svg = $('#chartSvg'), tip = $('#chartTip'), chartBox = $('#chartBox');
  let hoverX = null;
  function niceMax(v) { const s = [5, 10, 15, 20, 30, 40, 60]; return s.find(x => x >= v) || Math.ceil(v / 20) * 20; }
  function drawChart() {
    const w = chartBox.clientWidth, h = chartBox.clientHeight;
    if (!w || !h) return;
    const L = 26, T = 6, B = 4, iw = w - L - 4, ih = h - T - B;
    const max = niceMax(Math.max(5, ...samples.map(s => s.kw)) * 1.1);
    const N = 60;
    const X = i => L + (i / (N - 1)) * iw;
    const Y = v => T + ih - (v / max) * ih;
    let grid = '';
    [0, 0.5, 1].forEach(f => {
      const y = Y(max * f);
      grid += `<line x1="${L}" x2="${L + iw}" y1="${y}" y2="${y}" class="gl"/><text x="${L - 5}" y="${y + 3}" class="gt">${+(max * f).toFixed(1)}</text>`;
    });
    let line = '', area = '';
    if (samples.length > 1) {
      const off = N - samples.length;
      const pts = samples.map((s, i) => `${X(i + off).toFixed(1)},${Y(s.kw).toFixed(1)}`);
      line = `<polyline points="${pts.join(' ')}" class="ln"/>`;
      area = `<polygon points="${X(off).toFixed(1)},${Y(0)} ${pts.join(' ')} ${X(N - 1).toFixed(1)},${Y(0)}" class="ar"/>`;
    }
    let hov = '';
    tip.hidden = true;
    if (hoverX !== null && samples.length) {
      const off = N - samples.length;
      const i = clamp(Math.round((hoverX - L) / iw * (N - 1)) - off, 0, samples.length - 1);
      const s = samples[i], x = X(i + off), y = Y(s.kw);
      hov = `<line x1="${x}" x2="${x}" y1="${T}" y2="${T + ih}" class="ch"/><circle cx="${x}" cy="${y}" r="4" class="dot"/>`;
      tip.hidden = false;
      tip.innerHTML = `<b>${s.kw.toFixed(1)} kW</b><span>${s.t}</span>`;
      tip.style.left = clamp(x - 40, 0, w - 84) + 'px';
      tip.style.top = Math.max(0, y - 46) + 'px';
    }
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.innerHTML = grid + area + line + hov;
  }
  chartBox.addEventListener('pointermove', e => { hoverX = e.clientX - chartBox.getBoundingClientRect().left; drawChart(); });
  chartBox.addEventListener('pointerleave', () => { hoverX = null; drawChart(); });
  new ResizeObserver(() => drawChart()).observe(chartBox);

  /* ---------- Controles ---------- */
  function segSet(sel, v) { $$(sel + ' button').forEach(b => tog(b, 'on', b.dataset.v === String(v))); }
  function onSeg(sel, fn) { $(sel).addEventListener('click', e => { const b = e.target.closest('button'); if (b) { fn(b.dataset.v); segSet(sel, b.dataset.v); } }); }
  function setSpeed(v) { SIM.speed = +v; segSet('#segSpeed', v); }
  function setPaused(v) { SIM.paused = v; txt('#btnPause', v ? '▶ Continuar' : '⏸ Pausar'); }
  function syncControls() {
    segSet('#segGates', P.mode); segSet('#segDoor', D.mode); segSet('#segFloor', S.sel);
    tog($('#bObst'), 'on', D.obstacle);
  }

  // Pestañas
  $('#tabs').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    $$('#tabs button').forEach(x => tog(x, 'on', x === b));
    $$('.tab').forEach(t => tog(t, 'on', t.dataset.tab === b.dataset.tab));
  });

  // Simulación
  $('#btnSim').addEventListener('click', () => spawn(fullSimulation));
  $('#btnPause').addEventListener('click', () => setPaused(!SIM.paused));
  onSeg('#segSpeed', v => setSpeed(v));
  $('#btnReset').addEventListener('click', () => resetAll(true));

  // Estacionamiento
  $('#bCarIn').addEventListener('click', () => spawn(() => carArrives()));
  $('#bCarOut').addEventListener('click', () => {
    const list = [...cars].filter(c => c.spot && c.spot.occ && !c.owner && !c.leaving);
    if (!list.length) return log('ℹ️', 'No hay autos estacionados disponibles para salir', 'warn');
    const c = pick(list); c.leaving = true;
    spawn(() => carLeaves(c));
  });
  $('#bFill').addEventListener('click', () => { const n = freeCount() - P.queue; for (let i = 0; i < n; i++) spawn(() => carArrives()); if (n > 0) log('🚗', `Llegan ${n} autos para llenar el estacionamiento`, 'park'); });
  $('#bEmpty').addEventListener('click', () => {
    const list = [...cars].filter(c => c.spot && c.spot.occ && !c.owner && !c.leaving);
    list.forEach(c => { c.leaving = true; spawn(() => carLeaves(c)); });
    if (list.length) log('🚙', `Salen ${list.length} autos`, 'park');
  });
  onSeg('#segGates', v => { P.mode = v; log('🚧', v === 'open' ? 'Barreras en modo abierto (mantenimiento)' : 'Barreras en modo automático', 'park'); });

  // Puerta
  onSeg('#segDoor', v => { D.mode = v; log('🚪', { auto: 'Puerta en modo automático', open: 'Puerta fijada abierta', locked: 'Puerta bloqueada (fuera de horario)' }[v], 'door'); });
  $('#bPIn').addEventListener('click', () => spawn(visitorIn));
  $('#bPOut').addEventListener('click', () => spawn(visitorOut));
  $('#bObst').addEventListener('click', () => { D.obstacle = !D.obstacle; tog($('#bObst'), 'on', D.obstacle); log('⚠️', D.obstacle ? 'Obstáculo en el umbral: la fotocelda mantiene la puerta abierta' : 'Umbral despejado', 'door'); });

  // Elevador
  $('#eKeys').addEventListener('click', e => { const b = e.target.closest('button'); if (b) elevCall(+b.dataset.f, 'Botón de cabina'); });
  $('#bEOpen').addEventListener('click', () => {
    if (E.moving || E.stop) return;
    if (E.st === 'closed' || E.st === 'closing') E.st = 'opening';
    E.openT = 3;
  });
  $('#bEClose').addEventListener('click', () => { if (E.st === 'open' && !E.hold) E.openT = 0; });
  $('#bPass').addEventListener('click', () => spawn(() => passenger(1 + Math.floor(Math.random() * 4))));
  $('#bEStop').addEventListener('click', () => { E.stop = !E.stop; log(E.stop ? '⛔' : '✅', E.stop ? 'Paro de emergencia activado: la cabina se detiene' : 'Paro liberado: el elevador reanuda el servicio', E.stop ? 'warn' : 'elev'); });

  // Servicios
  onSeg('#segFloor', v => { S.sel = +v; updatePanel(); });
  onSeg('#segLight', v => { S.floors[S.sel].light.mode = v; log('💡', `Iluminación de ${fname(S.sel)}: ${v === 'auto' ? 'automática' : v.toUpperCase()}`, 'serv'); });
  onSeg('#segHvac', v => { S.floors[S.sel].hvac.mode = v; log('❄️', `Clima de ${fname(S.sel)}: ${v === 'auto' ? 'automático' : v.toUpperCase()}`, 'serv'); });
  onSeg('#segPump', v => { S.pump.mode = v; log('💧', `Bomba: ${v === 'auto' ? 'automática por nivel' : v.toUpperCase()}`, 'serv'); });
  $('#tDown').addEventListener('click', () => { S.setpoint = Math.max(18, S.setpoint - 1); log('🌡️', `Consigna de temperatura: ${S.setpoint} °C`, 'serv'); });
  $('#tUp').addEventListener('click', () => { S.setpoint = Math.min(28, S.setpoint + 1); log('🌡️', `Consigna de temperatura: ${S.setpoint} °C`, 'serv'); });
  $('#bWater').addEventListener('click', () => {
    if (S.sel === 0) return log('ℹ️', 'La planta baja no tiene lavabos: elige un piso del 1 al 4', 'warn');
    S.floors[S.sel].manual = 10;
    log('💧', `Llave abierta 10 min en ${fname(S.sel)}`, 'serv');
  });
  $('#bSend').addEventListener('click', () => {
    if (S.sel === 0) spawn(visitorIn); else spawn(() => passenger(S.sel));
  });

  // Exportar bitácora
  $('#btnCsv').addEventListener('click', () => {
    const rows = [['hora', 'tipo', 'evento'], ...LOG.map(e => [e.t, e.kind, e.msg])];
    const csv = '﻿' + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'bitacora-edificio.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  // Barra de vista
  let explodeT = 0;
  $('#toolbar').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    const act = b.dataset.act, v = b.dataset.view, t = b.dataset.tog;
    if (act === 'rotL') M3.rotate(-45);
    if (act === 'rotR') M3.rotate(45);
    if (act === 'zoomIn') M3.zoomBy(1.25);
    if (act === 'zoomOut') M3.zoomBy(1 / 1.25);
    if (v) { M3.view(v); $$('#toolbar [data-view]').forEach(x => tog(x, 'on', x === b)); tog($('[data-tog="auto"]'), 'on', false); }
    if (t) {
      const on = !b.classList.contains('on');
      tog(b, 'on', on);
      if (t === 'auto') cam.auto = on;
      if (t === 'explode') explodeT = on ? 1 : 0;
      if (t === 'xray') tog(world, 'xray', on);
      if (t === 'facade') tog(world, 'closed', on);
      if (t === 'tags') tog(world, 'no-tags', !on);
    }
  });
  cam.onUser = () => { tog($('[data-tog="auto"]'), 'on', false); $$('#toolbar [data-view]').forEach(x => tog(x, 'on', false)); };

  // Ayuda y paneles en móvil
  $('#btnHelp').addEventListener('click', () => { $('#help').hidden = !$('#help').hidden; });
  $('#help').addEventListener('click', e => { if (e.target.closest('.help-x') || e.target === $('#help')) $('#help').hidden = true; });
  $('#btnPanelL').addEventListener('click', () => { document.body.classList.toggle('show-l'); document.body.classList.remove('show-r'); });
  $('#btnPanelR').addEventListener('click', () => { document.body.classList.toggle('show-r'); document.body.classList.remove('show-l'); });

  /* =========================================================
     Bucle principal
     ========================================================= */
  let last = performance.now(), slowAcc = 0;
  function frame(now) {
    const dtReal = Math.min(0.05, (now - last) / 1000);
    last = now;
    M3.stepCamera(dtReal);
    // vista explosionada animada
    if (Math.abs(C.explode - explodeT) > 1e-3) {
      const k = 1 - Math.exp(-dtReal * 6);
      Edificio.setExplode(R, Math.abs(explodeT - C.explode) < 0.004 ? explodeT : C.explode + (explodeT - C.explode) * k);
    }
    const dt = SIM.paused ? 0 : dtReal * SIM.speed;
    if (dt > 0) {
      SIM.t += dt;
      SIM.clock += dt;
      updatePeople(dt);
      updateCars(dt);
      updateParking(dt);
      updateDoor(dt);
      updateElevator(dt);
      updateServices(dt);
      runWaiters();
      const sec = Math.floor(SIM.t);
      if (sec !== SIM.lastSample) {
        SIM.lastSample = sec;
        samples.push({ t: clockStr(), kw: S.power });
        if (samples.length > 60) samples.shift();
      }
    }
    render();
    slowAcc += dtReal;
    if (slowAcc > 0.25) { slowAcc = 0; renderSlow(); }
    requestAnimationFrame(frame);
  }

  resetAll(false);
  log('🏢', 'Sistema listo: prueba cada automatización o pulsa «Simular uso de todo el edificio»', 'sim');
  renderSlow();
  requestAnimationFrame(frame);

  // Acceso para pruebas desde la consola
  window.EDIFICIO = { SIM, P, D, E, S, fullSimulation: () => spawn(fullSimulation), resetAll };
})();
