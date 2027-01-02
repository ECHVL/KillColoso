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
  tipo: 'unidad', hp: 1500, dmg: 65, rate: 0.85, rng: 16, spd: 48, r: 30,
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
    cpFiltrarLog();
    e.fx = cpParticulas(); e.prevAtk = 0; e.emergidos = 0; e.polvo = 0;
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
    cpEfectos(e, dt, this);
    cpDestello(e, dt);
  },

  onDestroy(e){
    if(!e.segs) return;
    if(e.hp <= 0 && e.segs.length) cpDerrota(e);
    else { e.segs.forEach(q => scene.remove(q.group)); e.fx.fin = true; }   // reinicio de partida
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
  const m = c => new THREE.MeshStandardMaterial({color: c, flatShading: true, roughness: .65, metalness: .08});
  return {
    shell: m(0x6a241a), plate: m(0x8e3522), belly: m(0xb98a55), head: m(0x7a2c1e),
    leg: m(0xd07a2e), leg2: m(0xe8a23c), pinza: m(0x8a2a16), punta: m(0x1d0d0a),
    ojo: new THREE.MeshBasicMaterial({color: 0xffd23a})
  };
}
function cpMesh(geo, material, x = 0, y = 0, z = 0){
  const mm = new THREE.Mesh(geo, material);
  mm.position.set(x, y, z);
  mm.castShadow = true;
  return mm;
}
function cpOval(mat, x, y, z, sx, sy, sz){
  const m = cpMesh(cpGeo.bola, mat, x, y, z); m.scale.set(sx, sy, sz); return m;
}
let cpGeo = null;
function cpGeometrias(def){
  if(!cpGeo){
    const eje = (rt, rb, L) => {                 // cono truncado que apunta hacia +z
      const g = new THREE.CylinderGeometry(rt, rb, L, 7); g.rotateX(Math.PI / 2); g.translate(0, 0, L / 2); return g;
    };
    cpGeo = {
      fem: eje(1.05, 1.6, def.PIERNA_1), tib: eje(0.55, 1.15, def.PIERNA_2 - 3), garra: eje(0.05, 0.55, 3),
      bola: new THREE.IcosahedronGeometry(1, 1),
      domo: new THREE.SphereGeometry(1, 12, 5, 0, Math.PI * 2, 0, Math.PI * 0.55),
      borde: new THREE.TorusGeometry(1, 0.085, 4, 14, Math.PI),
      colmillo1: eje(1.5, 2.3, 8), colmillo2: eje(0.08, 1.5, 7),
      antena: eje(0.45, 0.65, 8), antena2: eje(0.12, 0.45, 8), cerco: eje(0.15, 1.2, 14)
    };
  }
  return cpGeo;
}

// ---------- registro: solo 2 mensajes ----------
function cpFiltrarLog(){
  if(window.cpLogListo) return;
  window.cpLogListo = true;
  const original = window.log;
  window.log = t => {
    if(/Apareció.*Ciempiés/.test(t)) return original('🐛 ¡Ciempiés gigante aparece en la arena!');
    if(/derrotó a Ciempiés!/.test(t)) return original('🐛 Ciempiés ha sido aplastado...');
    original(t);
  };
}

// ---------- partículas (un solo dibujo, coordenadas del mundo) ----------
function cpParticulas(){
  const N = 260, pos = new Float32Array(N * 3).fill(-999), col = new Float32Array(N * 3), c = new THREE.Color();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({size: 3, vertexColors: true, transparent: true, depthWrite: false});
  const obj = new THREE.Points(geo, mat), L = [];
  obj.frustumCulled = false;
  for(let i = 0; i < N; i++) L.push({vida: 0});
  let sig = 0, antes = 0;
  const S = {fin: false, emitir(n, x, y, z, color, disp, vy, grav, vida){
    c.set(color);
    for(let k = 0; k < n; k++){
      const i = sig++ % N;
      L[i] = {x, y, z, vx: rnd(-disp, disp), vy: vy * rnd(0.4, 1.3), vz: rnd(-disp, disp), grav, vida: vida * rnd(0.6, 1.2)};
      col.set([c.r, c.g, c.b], i * 3);
    }
    geo.attributes.color.needsUpdate = true;
  }};
  addFx(obj, 1e6, (o, p) => {
    const t = p * 1e6, dt = Math.min(0.05, t - antes); antes = t;
    let vivas = 0;
    L.forEach((q, i) => {
      if(q.vida <= 0){ pos[i * 3 + 1] = -999; return; }
      vivas++; q.vida -= dt; q.vy -= q.grav * dt;
      q.x = clamp(q.x + q.vx * dt, -A + 2, A - 2); q.z = clamp(q.z + q.vz * dt, -A + 2, A - 2);
      q.y = Math.max(0.6, q.y + q.vy * dt);
      pos.set([q.x, q.y, q.z], i * 3);
    });
    geo.attributes.position.needsUpdate = true;
    if(S.fin && !vivas){ const f = fx.find(w => w.mesh === o); if(f){ f.t = 0; o.visible = false; geo.dispose(); mat.dispose(); } }
  });
  return S;
}

function cpEfectos(e, dt, def){
  const P = e.fx, segs = e.segs, h = segs[0];
  // invocación: tierra que salta segmento por segmento
  while(e.emergidos < segs.length && e.t >= e.emergidos * 0.03){
    const q = segs[e.emergidos++];
    P.emitir(9, q.x, 1, q.z, 0x7a5233, 22, 38, 90, 1);
    P.emitir(3, q.x, 2, q.z, 0xb99a70, 10, 10, -3, 1.1);
  }
  // polvo de las patas al correr
  e.polvo -= dt;
  if(e.moving && e.polvo <= 0){
    e.polvo = 0.05;
    const q = segs[Math.floor(rnd(1, segs.length - 0.01))];
    P.emitir(2, q.x + rnd(-12, 12), 1, q.z + rnd(-12, 12), 0xc2ad86, 7, 8, 6, 0.7);
  }
  // mordida: veneno desde las pinzas y salpicadura en el Coloso
  const bx = clamp(h.x + Math.sin(e.heading) * 20, -A + 3, A - 3), bz = clamp(h.z + Math.cos(e.heading) * 20, -A + 3, A - 3);
  if(e.atk > e.prevAtk + 0.02){
    P.emitir(26, bx, 9, bz, 0x9dff3a, 26, 22, 60, 0.6);
    P.emitir(24, npc.x, 30, npc.z, 0x9dff3a, 24, 26, 70, 0.7);
    P.emitir(10, npc.x, 30, npc.z, 0xfff1a0, 30, 20, 30, 0.35);
  }
  e.prevAtk = e.atk;
  if(Math.random() < dt * 8) P.emitir(1, bx, 8, bz, 0x9dff3a, 2, 0, 40, 0.5);            // goteo
  if(e.hp < e.prevHp - 0.01){                                                           // al recibir daño
    const q = segs[Math.floor(rnd(0, segs.length - 0.01))];
    P.emitir(22, q.x, 10, q.z, 0xb6e04a, 30, 30, 90, 0.8);
  }
}

// ---------- derrota: se retuerce, cae, queda tirado 2 s y se desvanece ----------
function cpDerrota(e){
  const segs = e.segs.slice(), mats = e.mats, P = e.fx, CAIDA = 1.2, TIRADO = 2, FADE = 1.2, VIDA = CAIDA + TIRADO + FADE;
  const lado = Math.random() < 0.5 ? -1 : 1, cero = new THREE.Group(), golpeados = [];
  const base = segs.map(q => ({y: q.y, roll: q.roll, rot: q.rot,
    patas: q.legs.map(l => ({l, f: l.femur.rotation.x, t: l.tibia.rotation.x}))}));
  for(const k in mats){ mats[k].transparent = true; if(mats[k].emissive) mats[k].emissive.setHex(0); }
  mats.ojo.color.set(0x3a2a14);                              // se le apagan los ojos
  segs.forEach(q => P.emitir(7, q.x, 10, q.z, 0xb6e04a, 30, 35, 90, 1.1));
  let fin = false;
  addFx(cero, VIDA, (o, p) => {
    const t = p * VIDA;
    segs.forEach((q, i) => {
      const b = base[i], k = cpSuave((t - i * 0.025) / (CAIDA - 0.45));
      const espasmo = t < CAIDA + 0.7 ? Math.sin(t * 28 + i * 1.3) * Math.max(0, 1 - t / (CAIDA + 0.7)) : 0;
      const salto = t < 0.4 ? Math.sin(t / 0.4 * Math.PI) * (i < 5 ? 9 - i * 1.6 : 0) : 0;   // la cabeza se alza antes de caer
      q.group.position.y = b.y - 4.8 * k + salto;
      q.group.rotation.set(i === 0 ? -0.4 * Math.sin(Math.min(1, t / 0.5) * Math.PI) + 0.12 * k : 0,
        b.rot + espasmo * 0.16, b.roll + lado * (0.55 + Math.sin(i * 1.7) * 0.15) * k + espasmo * 0.15);
      for(const pa of b.patas){
        pa.l.femur.rotation.x = pa.f + (-0.35 - pa.f) * k + espasmo * 0.5;
        pa.l.tibia.rotation.x = pa.t + (1.5 - pa.t) * k + espasmo * 0.4;
      }
      if(k >= 1 && !golpeados[i]){ golpeados[i] = true; P.emitir(6, q.x, 1, q.z, 0xc2ad86, 24, 14, 20, 0.9); }
    });
    const h = segs[0].head;
    for(const a of h.antenas){ a.a1.rotation.x = -0.35 + 0.75 * cpSuave(t / CAIDA); a.a2.rotation.x = 0.4 * cpSuave(t / CAIDA); }
    const f = cpSuave((t - CAIDA - TIRADO) / FADE);
    for(const m in mats) mats[m].opacity = 1 - f;
    if(f > 0 && f < 0.9 && Math.random() < 0.7){
      const q = segs[Math.floor(rnd(0, segs.length - 0.01))];
      P.emitir(4, q.x + rnd(-8, 8), 4, q.z + rnd(-8, 8), Math.random() < 0.5 ? 0x9dff3a : 0x8e3522, 5, 16, -8, 1);
    }
    if(p >= 1 && !fin){
      fin = true; P.fin = true;
      segs.forEach(q => scene.remove(q.group));
      for(const m in mats) mats[m].dispose();
    }
  });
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
    for(const k in e.mats) if(e.mats[k].emissive) e.mats[k].emissive.setHex(on ? 0x993311 : 0x000000);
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

  const mitad = w / 2, cy = y0 + h * 0.08;
  group.add(cpOval(mats.belly, 0, y0 - hb * 0.12, 0, mitad * 0.86, hb * 0.48, len * 0.5));
  if(!esCabeza){
    // caparazón abombado, borde solapado, cresta y placas laterales
    const domo = cpMesh(g.domo, par ? mats.plate : mats.shell, 0, cy, -0.4);
    domo.scale.set(mitad * 1.08, h * 0.6, len * 0.56); group.add(domo);
    const borde = cpMesh(g.borde, mats.belly, 0, cy + 0.2, -len * 0.4);
    borde.scale.set(mitad * 0.9, h * 0.47, 5); group.add(borde);
    for(let j = -1; j <= 1; j++) group.add(cpOval(mats.punta, 0, cy + h * 0.57 - Math.abs(j) * h * 0.07, j * len * 0.22 - 0.4, 0.8, 0.9, 2.1));
    for(const side of [-1, 1]){
      group.add(cpOval(mats.head, side * mitad * 0.88, y0 + h * 0.05, 0, mitad * 0.22, h * 0.2, len * 0.32));
      group.add(cpOval(mats.leg, side * mitad * 0.55, cy + h * 0.46, -len * 0.08, 1, 0.55, 2.4));
    }
  }
  const nodo = {
    group, x: 0, z: 0, px: 0, pz: 0, tx: 0, tz: 0, y: 0, rot: 0, roll: 0, legs: [], cercos: [],
    hipX: w * 0.48, hipY: y0 - hb * 0.15
  };
  nodo.homeLat = nodo.hipX + def.PATA_ALCANCE;

  if(esCabeza){
    const domo = cpMesh(g.domo, mats.head, 0, cy, 0); domo.scale.set(mitad * 1.08, h * 0.68, len * 0.6); group.add(domo);
    group.add(cpOval(mats.plate, 0, cy + h * 0.5, -3, mitad * 0.55, h * 0.18, len * 0.28));
    group.add(cpOval(mats.shell, 0, y0 - hb * 0.15, len * 0.44, mitad * 0.55, hb * 0.3, 3));
    for(const side of [-1, 1]){                        // racimo de ojos
      for(const [dx, dy, dz, r] of [[5.4, 0.3, 6.9, 1.35], [6.9, 0.22, 4.9, 0.95], [4.2, 0.46, 6.2, 0.8]])
        group.add(cpOval(mats.ojo, side * dx, cy + h * dy, dz, r, r, r));
    }
    const pinzas = [], antenas = [];
    for(const side of [-1, 1]){                        // forcípulas curvas
      const piv = new THREE.Group();
      piv.position.set(side * 5, y0 - hb * 0.1, len * 0.33);
      piv.add(cpOval(mats.pinza, side * 0.6, 0, 1, 2.7, 2.3, 3.2), cpMesh(g.colmillo1, mats.pinza, 0, 0, 0));
      const punta = new THREE.Group();
      punta.position.set(0, 0, 8);
      punta.add(cpOval(mats.pinza, 0, 0, 0, 1.6, 1.6, 1.6), cpMesh(g.colmillo2, mats.punta, 0, 0, 0));
      piv.add(punta);
      group.add(piv);
      pinzas.push({piv, punta, side});

      const a1 = new THREE.Group();
      a1.position.set(side * 3.2, y0 + h * 0.4, len / 2 - 1);
      a1.add(cpMesh(g.antena, mats.leg, 0, 0, 0));
      for(let j = 1; j < 4; j++) a1.add(cpOval(mats.leg2, 0, 0, j * 2.3, 0.85, 0.85, 0.65));
      const a2 = new THREE.Group();
      a2.position.set(0, 0, 8);
      a2.add(cpMesh(g.antena2, mats.leg2, 0, 0, 0));
      for(let j = 1; j < 4; j++) a2.add(cpOval(mats.leg, 0, 0, j * 2, 0.6, 0.6, 0.5));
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
      femur.add(cpMesh(g.fem, mats.leg, 0, 0, 0), cpOval(mats.shell, 0, 0, 0.5, 1.9, 1.9, 2));
      const tibia = new THREE.Group();
      tibia.position.set(0, 0, def.PIERNA_1);
      tibia.add(cpOval(mats.shell, 0, 0, 0, 1.55, 1.55, 1.55), cpMesh(g.tib, mats.leg2, 0, 0, 0), cpMesh(g.garra, mats.punta, 0, 0, def.PIERNA_2 - 3));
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
      gc.add(cpMesh(g.cerco, mats.leg, 0, 0, 0), cpOval(mats.shell, 0, 0, 4, 1.4, 1.4, 1.2));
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
