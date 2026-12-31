// =====================================================================
//  ENTIDAD: DINOSAURIO (T-Rex, Spinosaurus o Allosaurus)
//
//  • APARICIÓN : emerge desde el suelo con polvo y temblor, ruge
//                (solo animación, sin daño) y luego entra en combate.
//  • MOVIMIENTO: paso articulado (muslo, pantorrilla, garras), brazos,
//                cabeza/mandíbula y cola de 4 segmentos.
//  v4: modelos 3D detallados + selección de subtipo movida aquí
//      (resolverSubtipoDinosaurio) + mecánica random si no se elige.
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

const DINO_SPD = 36;
const DINO_EMERGER_T = 0.85;
const DINO_RUGIDO_T = 0.75;
const DINO_PROF = -85;

const DINO_TIPOS = {
  trex: {
    key: 'trex',
    nombre: 'T-Rex',
    color: 0x7c6a58,
    oscuro: 0x56483b,
    vientre: 0x9c8b78,
    diente: 0xf0e8d5,
    build: buildTRex
  },
  spinosaurus: {
    key: 'spinosaurus',
    nombre: 'Spinosaurus',
    color: 0x5f6d5a,
    oscuro: 0x3f4a3c,
    vientre: 0x8d846c,
    diente: 0xe8e0cc,
    build: buildSpinosaurus
  },
  allosaurus: {
    key: 'allosaurus',
    nombre: 'Allosaurus',
    color: 0x7a5c43,
    oscuro: 0x523d2c,
    vientre: 0x9e7d60,
    diente: 0xf0e8d5,
    build: buildAllosaurus
  }
};

// =====================================================================
//  DETECCIÓN DE SUBTIPO DE DINOSAURIO (antes en interprete.js)
//  Acepta guiones, espacios, acentos y variantes coloquiales.
//  La usa game.js vía window.ENTIDADES.dinosaurio.resolverSubtipo.
// =====================================================================
function resolverSubtipoDinosaurio(texto){
  // Normalización local para no depender de normTexto de interprete.js
  const q = String(texto || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/(.)\1{2,}/g, '$1$1')
    .replace(/\s+/g, ' ')
    .trim();
  if(!q) return null;

  // T-Rex
  if(/\bt ?rex\b/.test(q)) return 'trex';
  if(/\btiranosaurio\b/.test(q)) return 'trex';
  if(/\btirano ?saurio\b/.test(q)) return 'trex';
  if(/\btiran ?rex\b/.test(q)) return 'trex';

  // Spinosaurus
  if(/\bspinosaurus\b/.test(q)) return 'spinosaurus';
  if(/\bspinosaurio\b/.test(q)) return 'spinosaurus';
  if(/\bespinosaurio\b/.test(q)) return 'spinosaurus';
  if(/\bespinosaurus\b/.test(q)) return 'spinosaurus';
  if(/\bspino\b/.test(q)) return 'spinosaurus';

  // Allosaurus
  if(/\ballosaurus\b/.test(q)) return 'allosaurus';
  if(/\balosaurio\b/.test(q)) return 'allosaurus';
  if(/\balosaurus\b/.test(q)) return 'allosaurus';
  if(/\balosaur\b/.test(q)) return 'allosaurus';
  if(/\ballo\b/.test(q)) return 'allosaurus';

  return null;
}
// Acceso global (por si algún día se quiere usar directamente)
window.resolverSubtipoDinosaurio = resolverSubtipoDinosaurio;

window.ENTIDADES.dinosaurio = {
  nombre: 'Dinosaurio',
  alias: [
    'dinosaurio', 'dinosaurios', 'dino', 'dinosaur',
    't rex', 'trex', 't-rex', 'tiranosaurio', 'tirano',
    'spinosaurus', 'spinosaurio', 'espinosaurio', 'espinosaurus', 'spino',
    'allosaurus', 'alosaurio', 'alosaurus', 'alosaur'
  ],
  descripcion: 'carnívoro prehistórico (T-Rex, Spinosaurus o Allosaurus): 1800 HP, emerge rugiendo, 100 DMG/s',
  tipo: 'unidad', hp: 1800, dmg: 100, rate: 1.0, rng: 14, spd: DINO_SPD, r: 24,

  // Esta función la llama interprete.js vía resolverSubtipoDeEntidad(key, texto)
  resolverSubtipo: resolverSubtipoDinosaurio,

  // build(opts) — elige subtipo según opts.subtipo, o al azar si no se pasa
  build(opts){
    let chosen;
    if(opts && opts.subtipo && DINO_TIPOS[opts.subtipo]){
      chosen = DINO_TIPOS[opts.subtipo];
    } else {
      const keys = Object.keys(DINO_TIPOS);
      chosen = DINO_TIPOS[keys[Math.floor(rnd(0, keys.length))]];
    }
    const mesh = chosen.build();
    mesh.userData = Object.assign({}, mesh.userData, {
      subtipo: chosen.key,
      subtipoNombre: chosen.nombre
    });
    return mesh;
  },

  init(e){
    const subKey = (e.mesh.userData && e.mesh.userData.subtipo) || 'trex';
    const info = DINO_TIPOS[subKey] || DINO_TIPOS.trex;
    e.subtipo = info.key;
    e.txt = info.nombre;
    e.estado = 'emerger';
    e.te = 0;
    e.spd = 0;
    e.busy = true;
    e.fasePaso = rnd(0, Math.PI * 2);
    e.pasoPrev = -1;
    e.atkPrev = 0;
    e.lx = e.x;
    e.lz = e.z;
    e.vel = 0;
    e.rot = Math.atan2(npc.x - e.x, npc.z - e.z);

    const ud = e.mesh.userData;
    if(ud && ud.raiz) ud.raiz.position.y = DINO_PROF;
    if(e.lab){
      e.lastPct = -1;
      syncEntLabel(e);
      e.lab.visible = false;
    }
    ring(e.x, e.z, 72, info.oscuro);
    dinoPolvo(e.x, e.z, 8, 7, 0.8);
  },

  update(e, dt){
    const ud = e.mesh.userData;
    if(!ud) return;

    e.te += dt;
    const dx = npc.x - e.x, dz = npc.z - e.z, d = Math.hypot(dx, dz) || 1;

    if(e.estado === 'emerger'){
      e.busy = true;
      e.spd = 0;
      if(!npc.dead) e.rot = turn(e.rot, Math.atan2(dx, dz), Math.min(1, dt * 4));
      if(e.te > 0.25 && e.pasoPrev < 0){
        e.pasoPrev = 0;
        shake = Math.max(shake, 0.22);
        dinoPolvo(e.x, e.z, 6, 6, 0.7);
      }
      if(e.te >= DINO_EMERGER_T){
        e.estado = 'rugido';
        e.te = 0;
        e.pasoPrev = -1;
        shake = Math.max(shake, 0.35);
        ring(e.x, e.z, 95, 0xd8c3a5);
        dinoPolvo(e.x, e.z, 10, 8, 0.95);
        log('🦖 ¡' + e.txt + ' emerge del suelo y ruge!');
      }
    } else if(e.estado === 'rugido'){
      e.busy = true;
      e.spd = 0;
      if(!npc.dead) e.rot = turn(e.rot, Math.atan2(dx, dz), Math.min(1, dt * 5));
      const beat = Math.floor(e.te * 10);
      if(beat !== e.pasoPrev){
        e.pasoPrev = beat;
        shake = Math.max(shake, 0.12);
      }
      if(e.te >= DINO_RUGIDO_T){
        e.estado = 'normal';
        e.te = 0;
        e.busy = false;
        e.spd = DINO_SPD;
        e.cd = 0.25;
        if(e.lab) e.lab.visible = true;
      }
    } else {
      e.busy = false;
      e.spd = DINO_SPD;
      if(e.lab && !e.lab.visible) e.lab.visible = true;
    }

    const vel = Math.hypot(e.x - e.lx, e.z - e.lz) / Math.max(dt, 1e-3);
    e.vel += (vel - e.vel) * Math.min(1, dt * 10);
    e.lx = e.x;
    e.lz = e.z;
    const mov = clamp(e.vel / Math.max(1, DINO_SPD), 0, 1);
    if(mov > 0.04) e.fasePaso += e.vel * dt * 0.18;

    const nuevoGolpe = e.atk > (e.atkPrev || 0) + 0.02;
    e.atkPrev = e.atk;
    if(nuevoGolpe){
      boom(npc.x, 42, npc.z, 26, 0xffb74d, 0.22);
    }

    const P = dinoPose(e, mov);
    const k = Math.min(1, dt * 13);
    dinoAplicar(ud, P, k, e);
    dinoPisadas(e, mov);
  },

  info(e){
    if(e.estado === 'emerger') return (e.txt || 'Dino') + ' (emergiendo)';
    if(e.estado === 'rugido') return (e.txt || 'Dino') + ' (rugiendo)';
    return e.txt || 'Dinosaurio';
  }
};

const dinoSuave = t => {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
};

function dinoPose(e, mov){
  const t = e.t, te = e.te;
  const f = e.fasePaso;
  const s = Math.sin(f) * mov;
  const c = Math.cos(f) * mov;
  const resp = Math.sin(t * 3.0);

  const atkQ = e.atk > 0 ? clamp(1 - e.atk / 0.25, 0, 1) : -1;
  const atkWave = atkQ >= 0 ? Math.sin(atkQ * Math.PI) : 0;

  const P = {
    raizY: 0,
    raizRx: 0,
    cuerpoY: 38 - Math.abs(s) * 2.2 + resp * 0.5 * (1 - mov),
    cuerpoRx: 0.08 + mov * 0.08 - atkWave * 0.16,
    cuerpoRy: -s * 0.11,
    cuerpoRz: c * 0.04,
    headRx: -0.05 - atkWave * 0.28 + resp * 0.03,
    headRy: s * 0.08 + Math.sin(t * 1.4) * 0.07 * (1 - mov),
    jaw: 0.06 + atkWave * 0.55 + Math.max(0, resp) * 0.04,
    legL: s * 0.55,
    legR: -s * 0.55,
    kneeL: Math.max(0, -c) * 0.55,
    kneeR: Math.max(0, c) * 0.55,
    armL: -0.25 - s * 0.22 - atkWave * 0.35,
    armR: -0.25 + s * 0.22 - atkWave * 0.35,
    tailAmp: 0.06 + mov * 0.16,
    tailFreq: mov ? 5.2 : 3.2
  };

  if(e.estado === 'emerger'){
    const p = dinoSuave(te / DINO_EMERGER_T);
    P.raizY = DINO_PROF * (1 - p);
    P.raizRx = (1 - p) * 0.45;
    P.cuerpoRx = 0.28 * (1 - p);
    P.headRx = -0.25 * p;
    P.jaw = 0.35 * p;
    P.tailAmp = 0.04;
    return P;
  }

  if(e.estado === 'rugido'){
    const p = Math.sin((te / DINO_RUGIDO_T) * Math.PI);
    P.cuerpoRx = -0.14 * p;
    P.headRx = -0.52 * p;
    P.jaw = 0.78 * p + Math.sin(te * 30) * 0.06 * p;
    P.armL = P.armR = -0.55 * p - 0.2;
    P.tailAmp = 0.14 * p + 0.04;
    P.tailFreq = 7.0;
    return P;
  }

  return P;
}

function dinoAplicar(ud, P, k, e){
  const L = (o, prop, v) => { o[prop] += (v - o[prop]) * k; };
  if(ud.raiz){
    ud.raiz.position.y = P.raizY;
    L(ud.raiz.rotation, 'x', P.raizRx);
  }
  if(ud.cuerpo){
    L(ud.cuerpo.position, 'y', P.cuerpoY);
    L(ud.cuerpo.rotation, 'x', P.cuerpoRx);
    L(ud.cuerpo.rotation, 'y', P.cuerpoRy);
    L(ud.cuerpo.rotation, 'z', P.cuerpoRz);
  }
  if(ud.head){
    L(ud.head.rotation, 'x', P.headRx);
    L(ud.head.rotation, 'y', P.headRy);
  }
  if(ud.jaw) L(ud.jaw.rotation, 'x', P.jaw);
  if(ud.legL) L(ud.legL.rotation, 'x', P.legL);
  if(ud.legR) L(ud.legR.rotation, 'x', P.legR);
  if(ud.kneeL) L(ud.kneeL.rotation, 'x', P.kneeL);
  if(ud.kneeR) L(ud.kneeR.rotation, 'x', P.kneeR);
  if(ud.armL) L(ud.armL.rotation, 'x', P.armL);
  if(ud.armR) L(ud.armR.rotation, 'x', P.armR);
  if(ud.tail){
    ud.tail.forEach((seg, i) => {
      const targetY = Math.sin(e.t * P.tailFreq - i * 0.52) * P.tailAmp * (0.7 + i * 0.15);
      seg.rotation.y += (targetY - seg.rotation.y) * Math.min(1, k * 0.85);
    });
  }
}

function dinoPolvo(x, z, n, r, vida){
  const g = new THREE.Group(), pf = [];
  const geo = new THREE.SphereGeometry(1, 6, 5);
  const mat = new THREE.MeshBasicMaterial({color: 0x9c8b78, transparent: true, opacity: 0.42, depthWrite: false});
  for(let i = 0; i < n; i++){
    const m = new THREE.Mesh(geo, mat);
    pf.push({m, a: (i / n) * Math.PI * 2 + rnd(-0.3, 0.3), v: rnd(14, 34), h: rnd(6, 16)});
    g.add(m);
  }
  addFx(g, vida, (grp, p) => {
    for(const q of pf){
      q.m.position.set(x + Math.cos(q.a) * q.v * p, 2 + q.h * p, z + Math.sin(q.a) * q.v * p);
      q.m.scale.setScalar(r * (0.4 + p * 1.1));
    }
    mat.opacity = 0.42 * (1 - p) * (1 - p);
  });
}

function dinoPisadas(e, mov){
  if(e.estado !== 'normal' || mov < 0.35) return;
  const paso = Math.floor((e.fasePaso + Math.PI / 2) / Math.PI);
  if(paso === e.pasoPrev) return;
  e.pasoPrev = paso;
  shake = Math.max(shake, 0.08 * mov);
  const lado = (paso % 2 ? 1 : -1) * 10;
  dinoPolvo(e.x + Math.cos(e.rot) * lado, e.z - Math.sin(e.rot) * lado, 2, 4, 0.55);
}

// =====================================================================
//  BASE COMÚN DE LOS DINOSAURIOS
// =====================================================================
function crearBaseDino(cfg){
  const root = new THREE.Group(), raiz = new THREE.Group(), g = new THREE.Group();
  g.scale.setScalar(1.08);
  root.add(raiz);
  raiz.add(g);

  const color = cfg.color;
  const oscuro = cfg.oscuro;
  const vientre = cfg.vientre;
  const diente = cfg.diente;
  const garra = 0x2b241c;
  const cuerno = 0xd9c8a8;
  const ojoCol = 0xffd54a;

  const cuerpo = new THREE.Group();
  cuerpo.position.set(0, 38, 0);
  g.add(cuerpo);

  cuerpo.add(part(box(23, 25, 31), color, 0, 0, 0));
  cuerpo.add(part(box(17, 19, 8), vientre, 0, -3, 13.5));
  for(let i = 0; i < 4; i++){
    const y = -8 + i * 4.5;
    cuerpo.add(part(box(24.5, 1.2, 18), oscuro, 0, y, -1));
  }
  for(let i = 0; i < 7; i++){
    const z = 12 - i * 4.2;
    const h = 3.2 + Math.sin((i / 6) * Math.PI) * 2.8;
    cuerpo.add(part(cone(1.8, h, 4), oscuro, 0, 13.5, z));
  }
  for(const sx of [-1, 1]){
    for(let i = 0; i < 5; i++){
      const z = 10 - i * 5;
      cuerpo.add(part(box(2.5, 3.5, 4), oscuro, sx * 11.8, 3 - (i % 2) * 3, z));
    }
  }
  cuerpo.add(part(box(15, 13, 8), color, 0, 5, 14));
  cuerpo.add(part(box(13, 1.2, 8.5), oscuro, 0, 9, 14));
  cuerpo.add(part(box(13, 1.2, 8.5), oscuro, 0, 2, 14));

  const crearPierna = x => {
    const leg = new THREE.Group();
    leg.position.set(x, 26, 0);
    leg.add(part(box(10.5, 14.5, 13.5), oscuro, 0, -7, 0));
    leg.add(part(box(8, 10, 6), color, x < 0 ? 1.2 : -1.2, -6.5, 6));
    leg.add(part(sph(6.2, 6), color, 0, 1, 0));
    const knee = new THREE.Group();
    knee.position.set(0, -13, 0);
    knee.add(part(box(8.8, 14, 10.2), color, 0, -7, 1));
    knee.add(part(box(1.2, 12, 10.4), oscuro, 0, -7, 1));
    knee.add(part(box(10.2, 4, 13), oscuro, 0, -13, 3));
    knee.add(part(box(9.2, 2.4, 9), color, 0, -11.5, 2.6));
    for(const gx of [-3.4, 0, 3.4]){
      knee.add(part(cone(1.5, 4.2, 4), garra, gx, -13, 9.8));
      knee.add(part(box(1.2, 1.2, 1.2), cuerno, gx, -12.5, 8.4));
    }
    knee.add(part(cone(0.9, 2.2, 4), garra, 0, -13.2, -3.4));
    leg.add(knee);
    g.add(leg);
    return {leg, knee};
  };
  const pL = crearPierna(-8.5), pR = crearPierna(8.5);

  const crearBrazo = x => {
    const arm = new THREE.Group();
    arm.position.set(x, 4, 12);
    arm.add(part(box(5.2, 8, 5.8), color, 0, -4, 1));
    arm.add(part(box(4.4, 4, 4.8), oscuro, 0, -9, 1.6));
    arm.add(part(sph(3.2, 5), oscuro, 0, -7.5, 1));
    const sg = x < 0 ? -1 : 1;
    arm.add(part(cone(1.3, 3.6, 4), garra, sg * 1.6, -11.2, 3.4));
    arm.add(part(cone(1.0, 2.8, 4), garra, sg * 0.2, -11.4, 3.8));
    cuerpo.add(arm);
    return arm;
  };
  const armL = crearBrazo(-13.5), armR = crearBrazo(13.5);

  const head = new THREE.Group();
  head.position.set(0, 16, 12);

  head.add(part(box(15.5, 12.5, 16.5), color, 0, 3, 2));
  head.add(part(box(12.5, 8.5, 16.5), color, 0, 2, 15.5));
  head.add(part(box(10, 6, 6), oscuro, 0, 1.5, 24.5));
  head.add(part(box(1.8, 1.5, 1.5), 0x1a1612, -2.6, 4.5, 24.2));
  head.add(part(box(1.8, 1.5, 1.5), 0x1a1612, 2.6, 4.5, 24.2));

  head.add(part(box(15.5, 1.8, 7), oscuro, 0, 9.2, 3));
  head.add(part(box(9, 2.2, 4), oscuro, -4.5, 9, 8));
  head.add(part(box(9, 2.2, 4), oscuro, 4.5, 9, 8));

  head.add(part(cone(1.6, 4, 4), cuerno, -5.6, 8.2, 6.4));
  head.add(part(cone(1.6, 4, 4), cuerno, 5.6, 8.2, 6.4));

  const dientesSupX = [-4.8, -3.2, -1.6, 0, 1.6, 3.2, 4.8];
  for(const dx of dientesSupX){
    head.add(part(cone(1.0, 3.0, 4), diente, dx, -3.2, 11 + (Math.abs(dx) > 3 ? 4 : 7)));
  }
  for(const dx of [-2.4, 0, 2.4]){
    head.add(part(cone(0.85, 2.4, 4), diente, dx, -3.2, 21));
  }

  const jaw = new THREE.Group();
  jaw.position.set(0, -2.5, 6);
  jaw.add(part(box(11.5, 5.2, 14.5), oscuro, 0, -2, 6));
  jaw.add(part(box(8.5, 1.2, 12), 0x7a2a2a, 0, -0.2, 7));
  for(const dx of [-3.2, -1.2, 1.2, 3.2]){
    jaw.add(part(cone(0.85, 2.2, 4), diente, dx, 0.6, 11.5));
  }
  head.add(jaw);

  head.add(glow(box(3.4, 2.4, 1.6), ojoCol, -5.0, 5.4, 9.2));
  head.add(glow(box(3.4, 2.4, 1.6), ojoCol, 5.0, 5.4, 9.2));
  head.add(part(box(1.2, 2.0, 1.8), 0x1a0d00, -5.0, 5.4, 9.7));
  head.add(part(box(1.2, 2.0, 1.8), 0x1a0d00, 5.0, 5.4, 9.7));

  head.add(part(box(2.4, 2.4, 2.4), oscuro, -7.8, 6.5, 2.5));
  head.add(part(box(2.4, 2.4, 2.4), oscuro, 7.8, 6.5, 2.5));

  cuerpo.add(head);

  let prev = cuerpo;
  const tail = [];
  const lens = [15, 13, 11, 9];
  for(let i = 0; i < lens.length; i++){
    const pivot = new THREE.Group();
    pivot.position.set(0, i === 0 ? -4 : 0, i === 0 ? -15.5 : -lens[i - 1] + 2);

    const w = 12.5 - i * 2.2;
    const h = 11.5 - i * 1.8;
    pivot.add(part(box(w, h, lens[i]), i % 2 === 0 ? color : oscuro, 0, 0, -lens[i] * 0.5));
    pivot.add(part(cone(w * 0.18, 2.6, 4), oscuro, 0, h * 0.5 + 1, -lens[i] * 0.5));
    pivot.add(part(box(w * 0.6, 2, lens[i] * 0.8), vientre, 0, -h * 0.4, -lens[i] * 0.5));
    pivot.add(part(box(0.8, h * 0.85, lens[i] * 0.9), oscuro, w * 0.5 - 0.3, 0, -lens[i] * 0.5));
    pivot.add(part(box(0.8, h * 0.85, lens[i] * 0.9), oscuro, -w * 0.5 + 0.3, 0, -lens[i] * 0.5));

    prev.add(pivot);
    tail.push(pivot);
    prev = pivot;
  }
  tail[tail.length - 1].add(part(cone(3, 8, 6), oscuro, 0, 0, -lens[lens.length - 1] - 3));

  return {
    root, raiz, cuerpo, head, jaw,
    legL: pL.leg, legR: pR.leg, kneeL: pL.knee, kneeR: pR.knee,
    armL, armR, tail
  };
}

// =====================================================================
//  T-REX
// =====================================================================
function buildTRex(){
  const cfg = DINO_TIPOS.trex;
  const data = crearBaseDino(cfg);

  data.head.scale.set(1.24, 1.16, 1.16);
  data.head.add(part(box(12, 2.2, 6), cfg.oscuro, 0, 10.6, 4));
  for(const dx of [-3.6, 3.6]){
    data.head.add(part(cone(1.1, 4.2, 4), cfg.diente, dx, -4.0, 17));
  }
  data.cuerpo.add(part(box(3, 2, 10), cfg.oscuro, -11.6, 6, 4));
  data.cuerpo.add(part(box(3, 2, 10), cfg.oscuro, 11.6, 6, 4));
  for(let i = 0; i < 5; i++){
    data.cuerpo.add(part(box(3.2, 2.2, 4.2), cfg.oscuro, 0, 13.5, 10 - i * 5.5));
  }

  data.root.userData = {
    h: 78, raiz: data.raiz, cuerpo: data.cuerpo, head: data.head, jaw: data.jaw,
    legL: data.legL, legR: data.legR, kneeL: data.kneeL, kneeR: data.kneeR,
    armL: data.armL, armR: data.armR, tail: data.tail,
    subtipo: 'trex', subtipoNombre: 'T-Rex'
  };
  return data.root;
}

// =====================================================================
//  SPINOSAURUS
// =====================================================================
function buildSpinosaurus(){
  const cfg = DINO_TIPOS.spinosaurus;
  const data = crearBaseDino(cfg);

  for(let i = 0; i < 10; i++){
    const t = i / 9;
    const h = 12 + Math.sin(t * Math.PI) * 34;
    const z = 10 - i * 4.6;
    data.cuerpo.add(part(box(3.6, h, 5.4), i % 2 === 0 ? 0xa3522d : 0x7a3b1e, 0, 12 + h * 0.45, z));
    data.cuerpo.add(part(box(3.4, 3.2, 5.2), 0x4b2412, 0, 12 + h * 0.9, z));
    if(i < 9){
      const zNext = 10 - (i + 1) * 4.6;
      const zMid = (z + zNext) / 2;
      const hMid = (h + (12 + Math.sin(((i + 1) / 9) * Math.PI) * 34)) / 2;
      data.cuerpo.add(part(box(1.2, hMid * 0.7, 1.2), 0x5e2c15, 0, 12 + hMid * 0.45, zMid));
    }
  }
  for(let i = 0; i < 9; i++){
    const t = (i + 0.5) / 9;
    const h = 12 + Math.sin(t * Math.PI) * 30;
    const z = 10 - (i + 0.5) * 4.6;
    data.cuerpo.add(part(box(1.0, h * 0.7, 4.2), 0x8a4a22, 0, 12 + h * 0.45, z));
  }

  data.head.scale.set(0.95, 0.95, 1.38);
  data.head.add(part(box(6, 3.5, 5), cfg.oscuro, 0, 4.5, 20));
  data.head.add(part(cone(2.2, 4, 4), 0xb5644a, 0, 6.5, 20));
  for(const dx of [-2.2, 0, 2.2]){
    data.head.add(part(cone(0.9, 3.4, 4), cfg.diente, dx, -3.6, 19));
  }

  data.tail[data.tail.length - 1].scale.set(1.15, 1.15, 1.25);
  for(let i = 0; i < 3; i++){
    data.tail[i].add(part(box(2.4, 8 - i * 1.5, 3), 0x8a4a22, 0, 6, -4 - i * 4));
  }

  data.root.userData = {
    h: 98, raiz: data.raiz, cuerpo: data.cuerpo, head: data.head, jaw: data.jaw,
    legL: data.legL, legR: data.legR, kneeL: data.kneeL, kneeR: data.kneeR,
    armL: data.armL, armR: data.armR, tail: data.tail,
    subtipo: 'spinosaurus', subtipoNombre: 'Spinosaurus'
  };
  return data.root;
}

// =====================================================================
//  ALLOSAURUS
// =====================================================================
function buildAllosaurus(){
  const cfg = DINO_TIPOS.allosaurus;
  const data = crearBaseDino(cfg);

  data.head.add(
    part(cone(2.8, 6.5, 4), 0xc8a97e, -4.6, 9.5, 7.2),
    part(cone(2.8, 6.5, 4), 0xc8a97e, 4.6, 9.5, 7.2)
  );
  data.head.add(
    part(cone(1.6, 3.6, 4), 0xb0906a, -6.2, 8.8, 3.5),
    part(cone(1.6, 3.6, 4), 0xb0906a, 6.2, 8.8, 3.5)
  );

  data.head.scale.set(1.08, 1.06, 1.08);
  for(const dx of [-4.4, 4.4]){
    data.head.add(part(cone(1.2, 3.8, 4), cfg.diente, dx, -3.6, 15.5));
  }
  data.head.add(part(box(2.2, 1.8, 5), cfg.oscuro, 0, 6.5, 17));

  for(let i = 0; i < 4; i++){
    const z = 10 - i * 6;
    data.cuerpo.add(part(box(0.8, 3.5, 4), cfg.oscuro, 11.6, 4, z));
    data.cuerpo.add(part(box(0.8, 3.5, 4), cfg.oscuro, -11.6, 4, z));
  }
  for(let i = 0; i < data.tail.length; i++){
        data.tail[i].add(part(box(12 - i * 2, 1.2, 2.5), cfg.oscuro, 0, 0, -6));
  }

  data.root.userData = {
    h: 80, raiz: data.raiz, cuerpo: data.cuerpo, head: data.head, jaw: data.jaw,
    legL: data.legL, legR: data.legR, kneeL: data.kneeL, kneeR: data.kneeR,
    armL: data.armL, armR: data.armR, tail: data.tail,
    subtipo: 'allosaurus', subtipoNombre: 'Allosaurus'
  };
  return data.root;
}