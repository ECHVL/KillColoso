// =====================================================================
//  ENTIDAD: CIEMPIÉS (estilo gusano de Slither.io)
//
//  • CABEZA   : gira con un límite de velocidad (no hace giros bruscos),
//               zigzaguea al avanzar y da vueltas alrededor del Coloso al atacar.
//               Esquiva los muros girando antes de llegar a ellos.
//  • CUERPO   : cada segmento sigue el rastro exacto de la cabeza (spline
//               Catmull-Rom) a distancia fija, más una ondulación lateral
//               que crece hacia la cola (locomoción de serpiente).
//  • PATAS    : cinemática inversa de 2 huesos con pasos reales. El pie queda
//               clavado en el suelo y da un paso cuando el cuerpo se aleja.
//  Todo es procedural: no hay animaciones pregrabadas.
//
//  Requiere en game.js la bandera "movimientoPropio" (ya incluida en game_1.js).
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

window.ENTIDADES.ciempies = {
  nombre: 'Ciempiés',
  alias: [
    'ciempies', 'cienpies', 'milpies', 'centipede', 'ciempies gigante', 'bicho largo'
  ],
  descripcion: 'ciempiés gigante que persigue como un gusano de Slither.io: cuerpo que sigue el rastro de la cabeza, ondulación y patas con cinemática inversa',
  tipo: 'unidad', hp: 2000, dmg: 85, rate: 0.85, rng: 16, spd: 48, r: 30,
  spawnPadding: 92,
  spawnCenterBias: 0.65,
  movimientoPropio: true,        // el juego no lo mueve: lo mueve este archivo

  // ---------- ajustes del cuerpo ----------
  SEG_COUNT: 18,                 // cantidad de segmentos
  SEG_SPACING: 13.5,             // distancia entre segmentos

  // ---------- ajustes del movimiento (cámbialos para probar) ----------
  GIRO_MAX: 2.6,                 // qué tan cerrado puede girar la cabeza (rad/s)
  ONDA_ANGULO: 0.5,              // cuánto zigzaguea la cabeza (más = serpentea más)
  ONDA_LARGO: 125,               // distancia entre una curva y la siguiente
  ONDA_CUERPO: 3.4,              // ondulación extra del cuerpo (crece hacia la cola)
  ORBITA: 68,                    // distancia a la que da vueltas alrededor del Coloso

  // ---------- ajustes de las patas ----------
  PIERNA_1: 10,                  // largo del fémur
  PIERNA_2: 12.5,                // largo de la tibia
  PATA_ALCANCE: 11,              // cuánto se separa el pie del cuerpo
  PASO_UMBRAL: 7.5,              // cuánto se aleja el pie antes de dar un paso
  PASO_ALTO: 4.5,                // altura del paso

  build: buildCiempies,

  init(e){
    const n = this.SEG_COUNT, sp = this.SEG_SPACING;
    e.mats = cpMateriales();
    e.hx = e.x; e.hz = e.z;                                   // posición real de la cabeza
    e.heading = Math.atan2(npc.x - e.x, npc.z - e.z);
    e.rot = e.heading;
    e.speed = 0;
    e.fase = rnd(0, Math.PI * 2);                             // fase del zigzag de la cabeza
    e.fcuerpo = rnd(0, Math.PI * 2);                          // fase de la onda del cuerpo
    e.giro = Math.random() < 0.5 ? 1 : -1;                    // hacia qué lado da vueltas
    e.cd = 0.6; e.prevHp = e.hp; e.flash = 0; e.flashOn = false;
    e.wx = e.x; e.wz = e.z; e.wt = 0; e.orbitando = false;

    // El cuerpo nace enrollado en un arco que cabe dentro de la arena
    e.trail = cpRastroInicial(e.hx, e.hz, e.heading, (n + 3) * sp, 3);
    e.cum = [];
    e.tgt = [];
    for(let i = 0; i < n; i++) e.tgt.push({x: 0, z: 0});
    e.segs = [];
    for(let i = 0; i < n; i++){
      const nodo = cpCrearSegmento(i, n, e.mats, this);
      scene.add(nodo.group);
      e.segs.push(nodo);
    }

    // Vecinos de cada pata: sirven para que no se levanten todas a la vez
    for(let i = 1; i < n; i++){
      for(let k = 0; k < 2; k++){
        const vec = [e.segs[i].legs[1 - k]];
        if(i > 1) vec.push(e.segs[i - 1].legs[k]);
        if(i < n - 1) vec.push(e.segs[i + 1].legs[k]);
        e.segs[i].legs[k].vecinos = vec;
      }
    }

    cpColocar(e, 0, this, true);
    for(let i = 1; i < n; i++){                               // cada pie empieza en su lugar
      const s = e.segs[i];
      for(const leg of s.legs){
        const lx = leg.side * s.homeLat;
        const atras = ((i * 0.41 + (leg.side > 0 ? 0.5 : 0)) % 1) * this.PASO_UMBRAL * 0.9;
        leg.fx = s.x + Math.cos(s.rot) * lx - Math.sin(s.rot) * atras;
        leg.fz = s.z - Math.sin(s.rot) * lx - Math.cos(s.rot) * atras;
      }
    }
    e.t = 0;
    ring(e.x, e.z, 55, 0xa85332);
  },

  update(e, dt){
    if(!e.segs || !e.segs.length) return;
    e.busy = e.t < 0.7;                                       // mientras sale de la tierra no ataca
    cpMoverCabeza(e, dt, this);
    e.x = e.hx; e.z = e.hz;
    e.rot = e.heading;
    e.moving = e.speed > 10;
    cpRastro(e, this);
    cpColocar(e, dt, this, false);
    cpPatas(e, dt, this);
    cpCabeza(e, dt);
    cpDestello(e, dt);
  },

  onDestroy(e){
    if(!e.segs) return;
    e.segs.forEach((s, i) => {
      if(e.hp <= 0 && i % 3 === 0) boom(s.x, 9, s.z, 16, 0xff8a65, .35);
      scene.remove(s.group);
    });
    e.segs = [];
  },

  info(e){
    if(e.t < 0.7) return 'saliendo de la tierra';
    return e.orbitando ? 'dando vueltas alrededor del Coloso' : 'persiguiendo al Coloso';
  }
};

// =====================================================================
//  AYUDANTES
// =====================================================================
const cpSuave = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
function cpAngulo(a, b){ return Math.atan2(Math.sin(b - a), Math.cos(b - a)); }   // diferencia a→b entre -PI y PI

function cpMateriales(){
  const m = c => new THREE.MeshStandardMaterial({color: c, flatShading: true, roughness: .9, metalness: 0});
  return {
    shell: m(0x5d241d), plate: m(0x7c3326), belly: m(0x3b1814), head: m(0x6b2a20),
    leg: m(0xa85332), leg2: m(0xc46b45), pinza: m(0xe6cbb8)
  };
}
function cpMesh(geo, material, x = 0, y = 0, z = 0){
  const mm = new THREE.Mesh(geo, material);
  mm.position.set(x, y, z);
  mm.castShadow = true;
  return mm;
}
let cpGeo = null;
function cpGeometrias(def){
  if(!cpGeo){
    cpGeo = {
      fem: box(2.6, 2.6, def.PIERNA_1), tib: box(2, 2, def.PIERNA_2),
      rodilla: sph(2, 5), punta: sph(1.5, 5)
    };
  }
  return cpGeo;
}

// ---------- rastro inicial: un arco que cabe en la arena ----------
function cpRastroInicial(hx, hz, heading, largo, ds){
  const n = Math.ceil(largo / ds) + 2, lim = A - 28;
  const signos = Math.random() < .5 ? [1, -1] : [-1, 1];
  let primero = null;
  for(const R of [140, 105, 80, 62, 48]){
    for(const sg of signos){
      const pts = [{x: hx, z: hz}];
      let x = hx, z = hz, ps = heading, ok = true;
      for(let k = 1; k < n; k++){
        x -= Math.sin(ps) * ds; z -= Math.cos(ps) * ds; ps += sg * ds / R;
        if(Math.abs(x) > lim || Math.abs(z) > lim) ok = false;
        pts.push({x, z});
      }
      if(ok) return pts;
      if(!primero) primero = pts;
    }
  }
  return primero.map(p => ({x: clamp(p.x, -lim, lim), z: clamp(p.z, -lim, lim)}));
}

// ---------- spline: punto del rastro a una distancia s de la cabeza ----------
function cpPunto(tr, cum, s, out){
  const m = tr.length;
  if(s <= 0){ out.x = tr[0].x; out.z = tr[0].z; return out; }
  if(s >= cum[m - 1]){ out.x = tr[m - 1].x; out.z = tr[m - 1].z; return out; }
  let lo = 0, hi = m - 1;
  while(hi - lo > 1){ const mid = (lo + hi) >> 1; if(cum[mid] <= s) lo = mid; else hi = mid; }
  const t = (s - cum[lo]) / (cum[hi] - cum[lo] || 1e-6);
  const p0 = tr[Math.max(lo - 1, 0)], p1 = tr[lo], p2 = tr[hi], p3 = tr[Math.min(hi + 1, m - 1)];
  const t2 = t * t, t3 = t2 * t;
  out.x = .5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
  out.z = .5 * ((2 * p1.z) + (-p0.z + p2.z) * t + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3);
  return out;
}

// =====================================================================
//  CABEZA: dirección, zigzag, órbita y muros
// =====================================================================
function cpMoverCabeza(e, dt, def){
  let ang, velObj = def.spd;
  if(!npc.dead){
    const dx = npc.x - e.hx, dz = npc.z - e.hz, dist = Math.hypot(dx, dz) || 1;
    const rumbo = Math.atan2(dx, dz);
    // lejos: va de frente · a la distancia ORBITA: va de lado (da vueltas) · muy cerca: se aleja
    const cerca = clamp((dist - def.ORBITA) / 60, -0.7, 1);
    ang = rumbo + e.giro * (Math.PI / 2) * (1 - cerca);
    e.orbitando = dist < def.ORBITA + 60;
  } else {                                                    // si el Coloso cae, pasea por la arena
    e.wt -= dt;
    if(e.wt <= 0 || Math.hypot(e.wx - e.hx, e.wz - e.hz) < 20){
      e.wx = rnd(-110, 110); e.wz = rnd(-110, 110); e.wt = rnd(3, 6);
    }
    ang = Math.atan2(e.wx - e.hx, e.wz - e.hz);
    velObj = def.spd * 0.55;
    e.orbitando = false;
  }

  // zigzag (ondulación de la cabeza): el cuerpo copia este camino
  const mov = clamp(e.speed / def.spd, 0, 1);
  ang += def.ONDA_ANGULO * (e.orbitando ? 0.45 : 1) * Math.sin(e.fase) * mov;

  // evitar muros: empuja la dirección hacia adentro cerca de los bordes
  const lim = A - 50, zona = 48;
  let px = 0, pz = 0;
  if(e.hx > lim - zona) px -= (e.hx - (lim - zona)) / zona;
  if(e.hx < -lim + zona) px += ((-lim + zona) - e.hx) / zona;
  if(e.hz > lim - zona) pz -= (e.hz - (lim - zona)) / zona;
  if(e.hz < -lim + zona) pz += ((-lim + zona) - e.hz) / zona;
  if(px || pz){
    ang = Math.atan2(Math.sin(ang) + px * 2.2, Math.cos(ang) + pz * 2.2);
  }

  // girar con límite de velocidad
  const da = cpAngulo(e.heading, ang), maxGiro = def.GIRO_MAX * dt;
  e.heading += clamp(da, -maxGiro, maxGiro);
  if(e.heading > Math.PI) e.heading -= Math.PI * 2;
  if(e.heading < -Math.PI) e.heading += Math.PI * 2;

  // velocidad: arranca despacio al salir de la tierra
  const arranque = clamp((e.t - 0.45) / 0.4, 0, 1);
  e.speed += (velObj * arranque - e.speed) * Math.min(1, dt * 3);
  e.fase += (Math.PI * 2 * e.speed / def.ONDA_LARGO) * dt;             // el zigzag depende de la distancia recorrida
  e.fcuerpo += dt * (0.8 + (0.62 / def.SEG_SPACING) * e.speed);        // la onda viaja de la cabeza a la cola

  e.hx = clamp(e.hx + Math.sin(e.heading) * e.speed * dt, -lim, lim);
  e.hz = clamp(e.hz + Math.cos(e.heading) * e.speed * dt, -lim, lim);

  // si el Coloso se le echa encima, la cabeza se aparta en vez de atravesarlo
  if(!npc.dead){
    const sx = e.hx - npc.x, sz = e.hz - npc.z, sd = Math.hypot(sx, sz) || 1;
    if(sd < 46){
      const push = Math.min(1, dt * 8) * (46 - sd);
      e.hx = clamp(e.hx + sx / sd * push, -lim, lim);
      e.hz = clamp(e.hz + sz / sd * push, -lim, lim);
    }
  }
}

// ---------- rastro: lista de puntos por donde pasó la cabeza ----------
function cpRastro(e, def){
  const tr = e.trail;
  tr[0].x = e.hx; tr[0].z = e.hz;                             // tr[0] es la cabeza en vivo
  if(Math.hypot(tr[0].x - tr[1].x, tr[0].z - tr[1].z) >= 3) tr.splice(1, 0, {x: tr[0].x, z: tr[0].z});
  const maxL = (def.SEG_COUNT + 3) * def.SEG_SPACING;
  let acc = 0;
  for(let k = 1; k < tr.length; k++){
    acc += Math.hypot(tr[k].x - tr[k - 1].x, tr[k].z - tr[k - 1].z);
    if(acc > maxL){ tr.length = k + 1; break; }
  }
}

// =====================================================================
//  CUERPO: seguir el rastro a distancia fija + ondulación + orientación
// =====================================================================
function cpColocar(e, dt, def, inicial){
  const segs = e.segs, n = segs.length, sp = def.SEG_SPACING, tr = e.trail, cum = e.cum, T_ = e.tgt;

  cum.length = tr.length; cum[0] = 0;
  for(let k = 1; k < tr.length; k++) cum[k] = cum[k - 1] + Math.hypot(tr[k].x - tr[k - 1].x, tr[k].z - tr[k - 1].z);

  // 1) Segment following: cada segmento va al punto del rastro que queda a "sp" del anterior
  T_[0].x = tr[0].x; T_[0].z = tr[0].z;
  let sPrev = 0;
  for(let i = 1; i < n; i++){
    const prev = T_[i - 1];
    let lo = sPrev, hi = sPrev + sp * 1.7;
    for(let it = 0; it < 14; it++){
      const mid = (lo + hi) / 2;
      cpPunto(tr, cum, mid, T_[i]);
      if(Math.hypot(T_[i].x - prev.x, T_[i].z - prev.z) < sp) lo = mid; else hi = mid;
    }
    sPrev = (lo + hi) / 2;
    cpPunto(tr, cum, sPrev, T_[i]);
  }

  // 2) Locomoción de serpiente: onda lateral perpendicular al camino, mayor en la cola
  const mov = clamp(e.speed / def.spd, 0, 1);
  const amp = def.ONDA_CUERPO * (0.3 + 0.7 * mov);
  segs[0].tx = e.hx; segs[0].tz = e.hz;
  for(let i = 1; i < n; i++){
    const a = T_[i - 1], b = T_[Math.min(n - 1, i + 1)];
    let tx = a.x - b.x, tz = a.z - b.z;
    const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    const w = Math.sin(e.fcuerpo - i * 0.62) * amp * Math.pow(i / (n - 1), 0.8);
    segs[i].tx = T_[i].x - tz * w;
    segs[i].tz = T_[i].z + tx * w;
  }

  // 3) Suavizar, mantener la distancia exacta entre segmentos y respetar los muros
  const k = Math.min(1, dt * 30);
  for(let i = 0; i < n; i++){
    const s = segs[i];
    s.px = inicial ? s.tx : s.x; s.pz = inicial ? s.tz : s.z;
    if(inicial){ s.x = s.tx; s.z = s.tz; }
    else { s.x += (s.tx - s.x) * k; s.z += (s.tz - s.z) * k; }
  }
  segs[0].x = e.hx; segs[0].z = e.hz;
  const pad = 8;
  for(let i = 1; i < n; i++){
    const p = segs[i - 1], s = segs[i];
    let dx = s.x - p.x, dz = s.z - p.z, d = Math.hypot(dx, dz);
    if(d < 1e-4){ dx = -Math.sin(e.heading); dz = -Math.cos(e.heading); d = 1; }
    s.x = clamp(p.x + dx / d * sp, -A + pad, A - pad);
    s.z = clamp(p.z + dz / d * sp, -A + pad, A - pad);
  }

  // 4) Orientación (yaw por el camino, roll al curvar), ondulación vertical y salida de la tierra
  for(let i = 0; i < n; i++){
    const s = segs[i];
    const yaw = i === 0 ? e.heading : Math.atan2(segs[i - 1].x - s.x, segs[i - 1].z - s.z);
    s.rot = inicial ? yaw : s.rot + cpAngulo(s.rot, yaw) * Math.min(1, dt * 20);
  }
  const mordida = e.atk > 0 ? Math.sin(clamp(e.atk / 0.25, 0, 1) * Math.PI) : 0;
  for(let i = 0; i < n; i++){
    const s = segs[i];
    const giro = i === 0 ? 0 : cpAngulo(s.rot, segs[i - 1].rot);
    const rollObj = clamp(-giro * 0.9, -0.22, 0.22);
    s.roll = inicial ? rollObj : s.roll + (rollObj - s.roll) * Math.min(1, dt * 10);
    const emerge = cpSuave((e.t - i * 0.03) / 0.45);
    const arco = i === 0 ? 0 : Math.sin(e.fcuerpo - i * 0.62) * 0.7 * mov;
    s.y = -(1 - emerge) * 16 + arco + (i === 0 ? mordida * 3 : 0);
    s.group.position.set(s.x, s.y, s.z);
    s.group.rotation.set(i === 0 ? mordida * 0.4 : 0, s.rot, s.roll);
  }
}

// =====================================================================
//  PATAS: cinemática inversa de 2 huesos + pasos con el pie clavado al suelo
// =====================================================================
function cpPatas(e, dt, def){
  const segs = e.segs, L1 = def.PIERNA_1, L2 = def.PIERNA_2, idt = Math.max(dt, 1e-3);
  for(let i = 1; i < segs.length; i++){
    const s = segs[i], c = Math.cos(s.rot), sn = Math.sin(s.rot);
    const vx = (s.x - s.px) / idt, vz = (s.z - s.pz) / idt, vel = Math.hypot(vx, vz);
    const ux = vel > 1 ? vx / vel : 0, uz = vel > 1 ? vz / vel : 0;
    const avance = clamp(vel * 0.13, 0, 9);                   // el pie cae un poco adelante

    for(const leg of s.legs){
      // "casa" del pie: su lugar ideal junto al cuerpo
      const lx = leg.side * s.homeLat;
      const hx = s.x + c * lx, hz = s.z - sn * lx;
      const bx = hx + ux * avance, bz = hz + uz * avance;

      if(leg.stepping){
        leg.p += dt / leg.dur;
        const q = Math.min(1, leg.p), kk = cpSuave(q);
        leg.fx = leg.ax + (bx - leg.ax) * kk;
        leg.fz = leg.az + (bz - leg.az) * kk;
        leg.fy = Math.sin(q * Math.PI) * def.PASO_ALTO;
        if(q >= 1){ leg.stepping = false; leg.fy = 0; }
      } else {
        const d = Math.hypot(leg.fx - hx, leg.fz - hz);
        const ocupado = leg.vecinos.some(v => v.stepping);
        const cx = s.x + c * leg.side * s.hipX, cz = s.z - sn * leg.side * s.hipX;
        const casiFuera = Math.hypot(Math.hypot(leg.fx - cx, leg.fz - cz), s.y + s.hipY) > (L1 + L2) * 0.93;
        if(casiFuera || (d > def.PASO_UMBRAL && (!ocupado || d > def.PASO_UMBRAL * 1.8))){
          leg.stepping = true; leg.p = 0; leg.ax = leg.fx; leg.az = leg.fz;
          leg.dur = clamp(0.30 - vel * 0.0035, 0.11, 0.30);
        }
      }

      // pie en coordenadas del segmento (mundo → local)
      const dx = leg.fx - s.x, dz = leg.fz - s.z;
      const ddx = (c * dx - sn * dz) - leg.side * s.hipX;
      const ddz = (sn * dx + c * dz);
      const dd = Math.hypot(ddx, ddz);                        // distancia horizontal cadera → pie
      const alto = (s.y + s.hipY) - leg.fy;                   // cuánto más abajo está el pie

      // IK analítica (ley de cosenos): rodilla hacia arriba, pie en el objetivo
      const D = clamp(Math.hypot(dd, alto), Math.abs(L1 - L2) + 0.3, L1 + L2 - 0.05);
      const phi = Math.atan2(alto, dd);
      const A_ = Math.acos(clamp((L1 * L1 + D * D - L2 * L2) / (2 * L1 * D), -1, 1));
      const B_ = Math.acos(clamp((L1 * L1 + L2 * L2 - D * D) / (2 * L1 * L2), -1, 1));
      leg.hip.rotation.y = Math.atan2(ddx, ddz);
      leg.femur.rotation.x = phi - A_;
      leg.tibia.rotation.x = Math.PI - B_;
    }
  }
}

// =====================================================================
//  CABEZA: pinzas y antenas
// =====================================================================
function cpCabeza(e, dt){
  const h = e.segs[0].head, t = e.t;
  const mordida = e.atk > 0 ? Math.sin(clamp(e.atk / 0.25, 0, 1) * Math.PI) : 0;
  for(const p of h.pinzas){
    const abre = 0.16 + Math.sin(t * 3 + p.side) * 0.07 + mordida * 0.75;
    p.piv.rotation.y = p.side * abre;
    p.punta.rotation.y = -p.side * (0.6 - mordida * 0.45);
  }
  for(const a of h.antenas){
    a.a1.rotation.y = a.side * 0.35 + Math.sin(t * 4 + a.side) * 0.25;
    a.a1.rotation.x = -0.35 + Math.sin(t * 3.1 + a.side * 2) * 0.15;
    a.a2.rotation.y = Math.sin(t * 5 + 1 + a.side) * 0.4;
  }
  const cola = e.segs[e.segs.length - 1].cercos;
  for(const c of cola) c.g.rotation.y = Math.PI - c.side * (0.35 + Math.sin(t * 3 + c.side * 2) * 0.15);
}

// ---------- parpadeo al recibir daño ----------
function cpDestello(e, dt){
  if(e.hp < e.prevHp - 0.01) e.flash = 0.14;
  e.prevHp = e.hp;
  const on = e.flash > 0;
  if(on) e.flash -= dt;
  if(on !== e.flashOn){
    e.flashOn = on;
    for(const k in e.mats) e.mats[k].emissive.setHex(on ? 0x993311 : 0x000000);
  }
}

// =====================================================================
//  MODELO: un segmento (la cabeza tiene pinzas y antenas; el resto, patas)
// =====================================================================
function cpCrearSegmento(index, total, mats, def){
  const g = cpGeometrias(def);
  const group = new THREE.Group();
  group.rotation.order = 'YXZ';
  const esCabeza = index === 0, esCola = index === total - 1, par = index % 2;
  const taper = Math.sin(Math.min(1, (index + 1.5) / (total + 1)) * Math.PI * 0.88);
  const w = esCabeza ? 16 : Math.max(8.5, 17.5 * (0.52 + taper * 0.52));
  const h = esCabeza ? 12 : Math.max(7, 12.5 * (0.52 + taper * 0.52));
  const len = esCabeza ? 17 : 15.2;
  const hb = h * 0.65, y0 = 5 + hb / 2;                       // el vientre deja espacio para las patas

  group.add(cpMesh(box(w, hb, len), mats.belly, 0, y0, 0));
  group.add(cpMesh(box(w * (par ? 1.1 : 1.04), h * 0.42 + par * 0.7, len * 0.94),
    esCabeza ? mats.head : (par ? mats.plate : mats.shell), 0, y0 + h * 0.34, 0));

  const nodo = {
    group, x: 0, z: 0, px: 0, pz: 0, tx: 0, tz: 0, y: 0, rot: 0, roll: 0, legs: [], cercos: [],
    hipX: w * 0.48, hipY: y0 - hb * 0.15
  };
  nodo.homeLat = nodo.hipX + def.PATA_ALCANCE;

  if(esCabeza){
    group.add(glow(box(3, 2.4, 2), 0xff5252, -5.5, y0 + h * 0.3, len / 2 - 0.2));
    group.add(glow(box(3, 2.4, 2), 0xff5252, 5.5, y0 + h * 0.3, len / 2 - 0.2));
    const pinzas = [], antenas = [];
    for(const side of [-1, 1]){
      const piv = new THREE.Group();
      piv.position.set(side * 4.2, y0 - hb * 0.1, len / 2);
      piv.add(cpMesh(box(2.6, 2.6, 8), mats.pinza, 0, 0, 4));
      const punta = new THREE.Group();
      punta.position.set(0, 0, 8);
      punta.add(cpMesh(box(2.2, 2.2, 6), mats.pinza, 0, 0, 3));
      piv.add(punta);
      group.add(piv);
      pinzas.push({piv, punta, side});

      const a1 = new THREE.Group();
      a1.position.set(side * 3.2, y0 + h * 0.35, len / 2 - 1);
      a1.add(cpMesh(box(0.9, 0.9, 8), mats.leg, 0, 0, 4));
      const a2 = new THREE.Group();
      a2.position.set(0, 0, 8);
      a2.add(cpMesh(box(0.8, 0.8, 7), mats.leg2, 0, 0, 3.5));
      a1.add(a2);
      group.add(a1);
      antenas.push({a1, a2, side});
    }
    nodo.head = {pinzas, antenas};
  } else {
    for(const side of [-1, 1]){
      const hip = new THREE.Group();
      hip.position.set(side * nodo.hipX, nodo.hipY, 0);
      const femur = new THREE.Group();
      femur.add(cpMesh(g.fem, mats.leg, 0, 0, def.PIERNA_1 / 2));
      const tibia = new THREE.Group();
      tibia.position.set(0, 0, def.PIERNA_1);
      tibia.add(cpMesh(g.rodilla, mats.leg, 0, 0, 0), cpMesh(g.tib, mats.leg2, 0, 0, def.PIERNA_2 / 2), cpMesh(g.punta, mats.leg2, 0, 0, def.PIERNA_2));
      femur.add(tibia);
      hip.add(femur);
      group.add(hip);
      nodo.legs.push({side, hip, femur, tibia, fx: 0, fz: 0, fy: 0, stepping: false, p: 0, dur: 0.2, ax: 0, az: 0, vecinos: []});
    }
  }

  if(esCola){                                                 // dos "colas" largas hacia atrás
    for(const side of [-1, 1]){
      const gc = new THREE.Group();
      gc.position.set(side * 3, y0, -len / 2);
      gc.rotation.y = Math.PI - side * 0.35;
      gc.add(cpMesh(box(1.6, 1.6, 12), mats.leg, 0, 0, 6));
      group.add(gc);
      nodo.cercos.push({g: gc, side});
    }
  }
  return nodo;
}

function buildCiempies(){
  const anchor = new THREE.Group();                           // ancla invisible: el cuerpo vive en la escena
  anchor.userData = {h: 36};
  return anchor;
}
