/* =========================================================
   edificio.js · Construye la escena 3D
   Terreno, estacionamiento con plumas, edificio cortado
   (PB + 4 pisos), elevador, puerta corrediza, servicios y azotea.
   ========================================================= */
'use strict';

window.Edificio = (() => {
  const { el, group, box, flat, vplane, sprite } = M3;

  // Medidas del mundo (px = unidades 3D)
  const C = {
    W: 1600, H: 1150,                 // terreno
    BX: 860, BY: 170, BW: 460, BD: 240, // huella del edificio
    FH: 110, SLAB: 8, N: 5,           // altura de piso, losa, niveles (PB + 4)
    GAP: 85, explode: 0,              // separación de pisos (vista explosionada)
    DOORX: 1090,                      // centro de la puerta corrediza
    CAB: { x: 893, y: 283, w: 84, d: 84, h: 92 }, // cabina del elevador
    LANDY: 394                        // línea de espera frente al elevador
  };
  C.FRONT = C.BY + C.BD; // 410: fachada frontal
  C.floorZ = n => n * (C.FH + C.GAP * C.explode);

  /* ---------- Piezas reutilizables ---------- */
  function tag(parent, html, x, y, z, cls = '') {
    const s = sprite(parent, 'tag' + (cls ? ' ' + cls : ''));
    s.el.innerHTML = `<div class="tin">${html}</div>`;
    s.x = x; s.y = y; s.z = z;
    M3.placeSprite(s);
    return s;
  }

  function tree(parent, x, y, k = 1) {
    const w = 120 * k, h = 160 * k;
    flat(parent, { x: x - 34 * k, y: y - 34 * k, z: 1.5, w: 68 * k, d: 68 * k, cls: 'tshadow' });
    vplane(parent, { x: x - w / 2, y, w, h, cls: 'tree' });
    vplane(parent, { x, y: y - w / 2, w, h, rot: 90, cls: 'tree' });
    flat(parent, { x: x - 0.3 * w, y: y - 0.3 * w, z: 0.6 * h, w: 0.6 * w, d: 0.6 * w, cls: 'tcanopy' });
  }

  function makeCar(parent, color) {
    const g = group(parent, 0, 0, 0, 'car');
    g.style.setProperty('--car', color);
    flat(g, { x: -32, y: -52, w: 64, d: 104, z: 0.5, cls: 'car-shadow' });
    box(g, { x: -26, y: -36, z: 0, w: 52, d: 16, h: 13, cls: 'axle' });
    box(g, { x: -26, y: 20, z: 0, w: 52, d: 16, h: 13, cls: 'axle' });
    box(g, { x: -23, y: -45, z: 6, w: 46, d: 90, h: 18, cls: 'cbody' });
    box(g, { x: -20, y: -16, z: 24, w: 40, d: 44, h: 15, cls: 'ccabin' });
    return g;
  }

  // Pórtico de acceso vehicular con semáforo y pluma
  function portal(world, { x0, x1, y, title, dir }) {
    box(world, { x: x0, y, w: 12, d: 12, h: 150, cls: 'column' });
    box(world, { x: x1 - 12, y, w: 12, d: 12, h: 150, cls: 'column' });
    box(world, { x: x0, y, z: 150, w: x1 - x0, d: 12, h: 14, cls: 'beam' });
    const sign = vplane(world, { x: x0 + 8, y: y + 13, z: 112, w: x1 - x0 - 16, h: 38, cls: 'psign' });
    sign.innerHTML = title;
    const light = box(world, { x: dir > 0 ? x0 - 15 : x1 - 1, y: y - 2, z: 96, w: 16, d: 16, h: 38, cls: 'tlight' });
    light.f.front.innerHTML = light.f.back.innerHTML = '<i class="lr"></i><i class="lg"></i>';
    const px = dir > 0 ? x0 + 22 : x1 - 22;
    const ay = y + 6 + dir * 15;
    box(world, { x: px - 7, y: ay - 7, w: 14, d: 14, h: 44, cls: 'post' });
    const pivot = group(world, px, ay, 46);
    box(pivot, { x: dir > 0 ? 0 : -114, y: -3, z: -3, w: 114, d: 6, h: 6, cls: 'arm' });
    return { pivot, px, ay, light, sign, dir };
  }

  /* ---------- Escena completa ---------- */
  function build(world) {
    const R = { floors: [], spots: [], tags: [] };

    // Terreno, calle, banqueta, estacionamiento y plaza
    flat(world, { x: 0, y: 0, w: C.W, d: C.H, cls: 'grass' });
    flat(world, { x: 0, y: 1040, w: C.W, d: 110, z: 1, cls: 'road' });
    flat(world, { x: 0, y: 1008, w: C.W, d: 32, z: 2, cls: 'sidewalk' });
    flat(world, { x: 80, y: 380, w: 720, d: 628, z: 1, cls: 'asphalt' });
    flat(world, { x: 800, y: C.FRONT, w: 640, d: 598, z: 1, cls: 'plaza' });
    flat(world, { x: C.BX - 40, y: C.BY - 50, w: C.BW + 150, d: C.BD + 80, z: 1.3, cls: 'bshadow' });

    // Marcas viales
    flat(world, { x: 120, y: 400, w: 604, d: 160, z: 2, cls: 'stalls' });
    flat(world, { x: 270, y: 720, w: 304, d: 160, z: 2, cls: 'stalls rev' });
    flat(world, { x: 250, y: 638, w: 350, d: 4, z: 2, cls: 'dash' });
    flat(world, { x: 112, y: 770, w: 116, d: 40, z: 2, cls: 'paint' }).textContent = '▲ ENTRADA';
    flat(world, { x: 622, y: 720, w: 116, d: 40, z: 2, cls: 'paint' }).textContent = 'SALIDA ▼';
    flat(world, { x: 812, y: 625, w: 40, d: 30, z: 2, cls: 'paint small' }).textContent = '🚶';
    R.loopIn = flat(world, { x: 120, y: 952, w: 100, d: 50, z: 2.4, cls: 'loop' });
    R.loopOut = flat(world, { x: 630, y: 810, w: 100, d: 50, z: 2.4, cls: 'loop' });

    // Cajones con sensor de ocupación (6 arriba, 3 abajo)
    const SP = [];
    for (let i = 0; i < 6; i++) SP.push({ x: 170 + i * 100, y: 480, h: 0, row: 0 });
    for (let i = 0; i < 3; i++) SP.push({ x: 320 + i * 100, y: 800, h: 180, row: 1 });
    SP.forEach((s, i) => {
      s.id = i + 1;
      s.led = flat(world, { x: s.x - 9, y: s.row ? 858 : 406, w: 18, d: 18, z: 3, cls: 'led' });
      flat(world, { x: s.x - 20, y: s.row ? 820 : 500, w: 40, d: 30, z: 2.5, cls: 'snum' }).textContent = s.id;
    });
    R.spots = SP;

    // Pórticos de entrada y salida
    R.gateIn = portal(world, { x0: 98, x1: 252, y: 924, dir: 1, title: 'ESTACIONAMIENTO<b class="free">LIBRES 9</b>' });
    R.gateOut = portal(world, { x0: 606, x1: 760, y: 924, dir: -1, title: 'SALIDA<b class="bye">GRACIAS</b>' });
    R.signFree = R.gateIn.sign.querySelector('.free');

    // ---------- Edificio por niveles ----------
    const wh = C.FH - C.SLAB;
    for (let n = 0; n < C.N; n++) {
      const g = group(world, 0, 0, C.floorZ(n), 'floor');
      const F = { n, g };
      const slab = box(g, { x: C.BX, y: C.BY, w: C.BW, d: C.BD, h: C.SLAB, cls: 'slab' + (n ? ' cut' : ' base') });
      if (n) {
        slab.f.top.style.clipPath = `path(evenodd, 'M0 0H${C.BW}V${C.BD}H0Z M30 110H120V200H30Z')`;
        slab.f.front.innerHTML = `<span>CORTE · PISO ${n}</span>`;
      }
      vplane(g, { x: C.BX, y: C.BY, z: C.SLAB, w: C.BW, h: wh, cls: 'wall win wb' });
      vplane(g, { x: C.BX, y: C.BY, z: C.SLAB, w: C.BD, h: wh, rot: 90, cls: 'wall win wl' });
      vplane(g, { x: C.BX + C.BW, y: C.FRONT, z: C.SLAB, w: C.BD, h: wh, rot: -90, cls: 'wall win wr' });
      box(g, { x: 890, y: 280, w: 90, d: 90, h: C.FH, cls: 'shaft', skip: 'top' });

      F.glow = flat(g, { x: C.BX + 4, y: C.BY + 4, z: C.SLAB + 0.6, w: C.BW - 8, d: C.BD - 8, cls: 'glow' });
      F.lamps = [1010, 1130, 1240].map(x => flat(g, { x, y: 384, z: C.FH - 16, w: 56, d: 10, cls: 'lamp' }));

      // Unidad de clima (fan & coil) con display de temperatura
      F.ac = box(g, { x: 874, y: 378, z: C.SLAB, w: 30, d: 22, h: 64, cls: 'hvac' });
      F.ac.f.front.innerHTML = '<b class="tdisp">24°</b><i class="grille"></i><i class="aled"></i>';
      F.tdisp = F.ac.f.front.querySelector('.tdisp');
      F.air = vplane(g, { x: 868, y: 402, z: C.SLAB + 20, w: 42, h: 46, cls: 'airflow' });

      // Montante de agua (sube a la azotea)
      F.pipe = box(g, { x: 1308, y: 382, w: 8, d: 8, h: C.FH, cls: 'pipe' });

      // Panel de piso del elevador (indicador + botón de llamada)
      F.hall = vplane(g, { x: 984, y: 371, z: C.SLAB + 34, w: 26, h: 36, cls: 'hall' });
      F.hall.innerHTML = '<b>PB</b><i></i><span></span>';
      F.hDigit = F.hall.querySelector('b');
      F.hArrow = F.hall.querySelector('i');
      F.hLamp = F.hall.querySelector('span');

      if (n === 0) {
        // Planta baja: recepción y fachada de vidrio con puerta corrediza
        const desk = box(g, { x: 1150, y: 290, z: C.SLAB, w: 90, d: 30, h: 32, cls: 'reception' });
        desk.f.front.textContent = 'RECEPCIÓN';
        F.dzone = flat(g, { x: 1032, y: 336, z: C.SLAB + 0.8, w: 116, d: 70, cls: 'dzone' });
        const fa = vplane(g, { x: C.BX, y: C.FRONT, z: C.SLAB, w: C.BW, h: wh, cls: 'facade' });
        fa.innerHTML = '<div class="dframe"></div><div class="dleaf l"></div><div class="dleaf r"></div>' +
          '<div class="dhead">ACCESO AUTOMÁTICO<i class="dsensor"></i></div>';
        R.door = {
          l: fa.querySelector('.dleaf.l'), r: fa.querySelector('.dleaf.r'),
          sensor: fa.querySelector('.dsensor'), zoneIn: F.dzone
        };
        box(g, { x: 1278, y: 214, z: C.SLAB, w: 26, d: 26, h: 18, cls: 'planter' });
        vplane(g, { x: 1273, y: 227, z: C.SLAB + 14, w: 36, h: 46, cls: 'bush' });
      } else {
        // Oficinas: escritorios, sanitarios con lavabo
        box(g, { x: 1010, y: 320, z: C.SLAB, w: 80, d: 34, h: 28, cls: 'desk' });
        box(g, { x: 1120, y: 320, z: C.SLAB, w: 80, d: 34, h: 28, cls: 'desk' });
        vplane(g, { x: 1036, y: 330, z: C.SLAB + 28, w: 28, h: 18, cls: 'monitor' });
        vplane(g, { x: 1146, y: 330, z: C.SLAB + 28, w: 28, h: 18, cls: 'monitor' });
        vplane(g, { x: 1212, y: 356, z: C.SLAB, w: 96, h: 74, cls: 'partition' }).innerHTML = '<span>🚻 SANITARIOS</span>';
        box(g, { x: 1220, y: 366, z: C.SLAB, w: 84, d: 26, h: 30, cls: 'sink' });
        box(g, { x: 1258, y: 366, z: C.SLAB + 30, w: 4, d: 10, h: 22, cls: 'faucet' });
        F.stream = vplane(g, { x: 1257, y: 377, z: C.SLAB + 31, w: 6, h: 20, cls: 'stream' });
        // fachada de vidrio opcional (botón «Fachada»)
        vplane(g, { x: C.BX, y: C.FRONT, z: C.SLAB, w: C.BW, h: wh, cls: 'gfront' });
      }
      F.tag = tag(g, n ? `Piso ${n}` : 'Planta baja', 838, C.FRONT, 64, 'ftag');
      R.floors.push(F);
    }

    // ---------- Azotea ----------
    const rg = group(world, 0, 0, C.floorZ(C.N), 'floor roofg');
    R.roof = { g: rg };
    box(rg, { x: C.BX, y: C.BY, w: C.BW, d: C.BD, h: 12, cls: 'roof' });
    vplane(rg, { x: C.BX, y: C.BY, z: 12, w: C.BW, h: 14, cls: 'parapet' });
    vplane(rg, { x: C.BX, y: C.FRONT, z: 12, w: C.BW, h: 14, cls: 'parapet' });
    vplane(rg, { x: C.BX, y: C.BY, z: 12, w: C.BD, h: 14, rot: 90, cls: 'parapet' });
    vplane(rg, { x: C.BX + C.BW, y: C.FRONT, z: 12, w: C.BD, h: 14, rot: -90, cls: 'parapet' });
    const mr = box(rg, { x: 885, y: 275, z: 12, w: 100, d: 100, h: 48, cls: 'machine' });
    mr.f.front.innerHTML = '<span>CUARTO DE<br>MÁQUINAS</span>';
    const tank = box(rg, { x: 1232, y: 286, z: 12, w: 70, d: 70, h: 78, cls: 'tank' });
    tank.f.front.innerHTML = '<div class="gauge"><i></i></div><b>45%</b><small>AGUA</small>';
    R.tankFill = tank.f.front.querySelector('.gauge i');
    R.tankTxt = tank.f.front.querySelector('b');
    R.cond = box(rg, { x: 1030, y: 210, z: 12, w: 110, d: 60, h: 34, cls: 'condenser' });
    R.cond.f.top.innerHTML = '<i class="fan"></i><i class="fan b"></i>';
    R.cond.f.front.innerHTML = '<span>CLIMA</span>';
    R.roofPipes = [
      box(rg, { x: 1308, y: 382, z: 0, w: 8, d: 8, h: 50, cls: 'pipe' }),
      box(rg, { x: 1266, y: 382, z: 42, w: 50, d: 8, h: 8, cls: 'pipe' }),
      box(rg, { x: 1266, y: 356, z: 42, w: 8, d: 30, h: 8, cls: 'pipe' })
    ];

    // Cisterna y bomba (planta baja, exterior)
    R.pump = box(world, { x: 1334, y: 340, z: 0, w: 44, d: 34, h: 30, cls: 'pump' });
    R.pump.f.front.innerHTML = '<span>BOMBA</span><i></i>';
    R.pumpPipe = box(world, { x: 1316, y: 352, z: 10, w: 18, d: 8, h: 8, cls: 'pipe' });

    // ---------- Elevador ----------
    const cab = box(world, { x: C.CAB.x, y: C.CAB.y, z: C.SLAB, w: C.CAB.w, d: C.CAB.d, h: C.CAB.h, cls: 'cabin', bottom: true });
    cab.f.front.innerHTML = '<div class="cleaf l"></div><div class="cleaf r"></div>';
    cab.f.top.innerHTML = '<i></i>';
    R.cab = { box: cab, l: cab.f.front.querySelector('.cleaf.l'), r: cab.f.front.querySelector('.cleaf.r') };
    const cable = vplane(world, { x: 934, y: 325, z: 100, w: 2, h: 100, cls: 'cable' });
    R.cable = { p: cable, wrap: cable.parentElement };

    // ---------- Vegetación ----------
    box(world, { x: 1352, y: 440, z: 0, w: 96, d: 96, h: 16, cls: 'planter' });
    tree(world, 1400, 488, 1.15);
    tree(world, 1500, 660, 0.95);
    tree(world, 1470, 850, 1);
    tree(world, 40, 300, 0.85);
    tree(world, 36, 760, 0.9);
    tree(world, 760, 250, 0.9);

    // ---------- Etiquetas ----------
    R.tags = [
      tag(world, '🅿️ Estacionamiento · 9 cajones', 430, 600, 150),
      tag(world, '🚗 Acceso vehicular', 175, 930, 225),
      tag(world, '🚙 Salida vehicular', 683, 930, 225),
      tag(world, '🚪 Puerta corrediza automática', C.DOORX, C.FRONT + 4, 150),
      tag(R.roof.g, '🛗 Elevador', 935, 325, 95),
      tag(R.roof.g, '🛢️ Tanque de agua', 1267, 321, 120),
      tag(R.roof.g, '❄️ Condensadora', 1085, 240, 75),
      tag(world, '💧 Cisterna y bomba', 1356, 357, 70)
    ];
    return R;
  }

  function setExplode(R, v) {
    C.explode = v;
    R.floors.forEach(F => { F.g.style.transform = `translate3d(0,0,${C.floorZ(F.n)}px)`; });
    R.roof.g.style.transform = `translate3d(0,0,${C.floorZ(C.N)}px)`;
  }

  return { C, build, makeCar, setExplode };
})();
