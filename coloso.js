// =====================================================================
//  COLOSO — configuración, modelo 3D, vida, ataques y comportamiento
// =====================================================================
const COLOSO_CFG = {
  hpBase: 40000,
  regenPctPorCiclo: 0.01,
  regenDelay: 5,
  regenInterval: 2,        // cura 400 cada 2 s (200 por segundo) en ambas fases
  umbralFase2: 0.20,
  hpFase2: 400000,
  velBase: 30,
  velocidadFase2: 1.5,     // movimiento y ataques x1.5
  dmgMultFase2: 1,         // mismo daño que en fase 1
  cdPisoton: 20,
  cdLaser: 2,
  cdEscudo: 8,
  duracionEscudo: 4,
  reduccionEscudo: 0.2,
  dmgPisoton: 420,
  radioPisoton: 125,
  dmgLaser: 500,
  startX: 0,
  startZ: 40,
  limiteBorde: 40
};

const npc = {
  x: COLOSO_CFG.startX,
  z: COLOSO_CFG.startZ,
  face: Math.PI,
  rot: Math.PI,
  pose: 'idle',
  poseT: 0,
  shield: 0,
  rest: 0,
  hp: COLOSO_CFG.hpBase,
  max: COLOSO_CFG.hpBase,
  dead: false,
  phase2: false,
  hitTimer: 0,
  regenTick: 0,
  cd: {pisoton: 0, laser: 0, escudo: 0},
  wt: 0,
  gx: 0,
  gz: 0,
  bubbleT: 0,
  mesh: null
};

let shieldMesh = null;

// =====================================================================
//  MODELO 3D DEL COLOSO — DISEÑO DETALLADO E INTIMIDANTE
// =====================================================================
function buildColosoModel(){
  const g = new THREE.Group();
  const m = 0x5a6078, dk = 0x3b4054, armor = 0x4a5068, darkMetal = 0x2d3242;
  const accent = 0xff6a1a, glowColor = 0xff8a2a;

  // ---------- PIERNAS ----------
  const legL = new THREE.Group(), legR = new THREE.Group();
  legL.position.set(-12, 30, 0);
  legR.position.set(12, 30, 0);

  const crearPierna = (leg, side) => {
    const muslo = part(box(16, 14, 16), armor, 0, -7, 0);
    muslo.castShadow = true;
    leg.add(muslo);

    const placa1 = part(box(17, 3, 17), darkMetal, 0, -2, 0);
    leg.add(placa1);
    const placa2 = part(box(17, 3, 17), darkMetal, 0, -12, 0);
    leg.add(placa2);

    const rodilla = part(sph(9, 8), dk, 0, -16, 0);
    rodilla.scale.set(1, 0.8, 1);
    leg.add(rodilla);

    const piston = part(cyl(1.5, 1.5, 8, 6), darkMetal, side * 7, -16, 0);
    piston.rotation.z = side * 0.3;
    leg.add(piston);

    const pantorrilla = part(box(14, 18, 14), armor, 0, -28, 0);
    leg.add(pantorrilla);

    const placaL = part(box(2, 16, 15), darkMetal, side * 8, -28, 0);
    leg.add(placaL);

    const tobillo = part(sph(7, 6), dk, 0, -38, 0);
    leg.add(tobillo);

    const bota = part(box(16, 8, 20), darkMetal, 0, -44, 2);
    leg.add(bota);

    const punta = part(box(14, 6, 8), m, 0, -44, 10);
    leg.add(punta);

    const suela = part(box(17, 2, 21), 0x1a1a1a, 0, -48, 2);
    leg.add(suela);

    for(let i = 0; i < 3; i++){
      const tornillo = part(cyl(0.8, 0.8, 1, 6), 0x888888, side * 7, -25 - i * 5, 7);
      tornillo.rotation.x = Math.PI / 2;
      leg.add(tornillo);
    }
  };

  crearPierna(legL, -1);
  crearPierna(legR, 1);
  g.add(legL, legR);

  // ---------- TORSO ----------
  const torsoBase = part(box(48, 42, 28), armor, 0, 51, 0);
  g.add(torsoBase);

  const pecho = part(box(44, 38, 4), darkMetal, 0, 52, 14);
  g.add(pecho);

  const ladoL = part(box(4, 36, 26), darkMetal, -24, 52, 0);
  const ladoR = part(box(4, 36, 26), darkMetal, 24, 52, 0);
  g.add(ladoL, ladoR);

  const nucleo = glow(sph(9, 10), glowColor, 0, 54, 16);
  g.add(nucleo);

  const anilloNucleo = part(new THREE.TorusGeometry(11, 1.5, 8, 16), accent, 0, 54, 16);
  anilloNucleo.rotation.x = Math.PI / 2;
  g.add(anilloNucleo);

  for(let i = 0; i < 3; i++){
    const vent = part(box(8, 1.5, 1), 0x1a1a1a, -15 + i * 15, 65, 16);
    g.add(vent);
  }

  const abdomen = part(box(40, 12, 26), dk, 0, 36, 0);
  g.add(abdomen);

  // ---------- HOMBROS Y BRAZOS ----------
  const armL = new THREE.Group(), armR = new THREE.Group();
  armL.position.set(-34, 70, 0);
  armR.position.set(34, 70, 0);

  const crearBrazo = (arm, side) => {
    const hombrera = part(sph(14, 10), armor, 0, 0, 0);
    hombrera.scale.set(1.2, 0.9, 1.1);
    arm.add(hombrera);

    const placaHombro = part(box(18, 4, 16), darkMetal, 0, 8, 0);
    arm.add(placaHombro);

    for(let i = 0; i < 4; i++){
      const remache = part(cyl(0.6, 0.6, 1, 6), 0x888888, side * 8, 6 - i * 4, 7);
      remache.rotation.x = Math.PI / 2;
      arm.add(remache);
    }

    const bicep = part(box(13, 20, 13), armor, 0, -14, 0);
    arm.add(bicep);

    const placaBicepL = part(box(2, 18, 14), darkMetal, side * 7, -14, 0);
    arm.add(placaBicepL);

    const codo = part(sph(8, 8), dk, 0, -26, 0);
    arm.add(codo);

    if(side === 1){
      const antebrazo = part(box(14, 22, 14), armor, 0, -38, 0);
      arm.add(antebrazo);

      const canon = part(cyl(4, 5, 16, 8), darkMetal, 0, -48, 6);
      canon.rotation.x = Math.PI / 2;
      arm.add(canon);

      const puntaCanon = glow(cyl(3, 3, 2, 8), glowColor, 0, -48, 14);
      puntaCanon.rotation.x = Math.PI / 2;
      arm.add(puntaCanon);

      for(let i = 0; i < 3; i++){
        const detalle = part(cyl(5.5, 5.5, 1, 8), dk, 0, -42 - i * 4, 6);
        detalle.rotation.x = Math.PI / 2;
        arm.add(detalle);
      }
    } else {
      const antebrazo = part(box(14, 22, 14), armor, 0, -38, 0);
      arm.add(antebrazo);
    }

    const muneca = part(sph(7, 6), dk, 0, -50, 0);
    arm.add(muneca);

    const mano = part(box(16, 14, 16), darkMetal, 0, -58, 0);
    arm.add(mano);

    for(let i = 0; i < 4; i++){
      const dedo = part(box(3, 8, 3), armor, -5 + i * 3.5, -68, 0);
      arm.add(dedo);
    }

    const pulgar = part(box(3, 7, 3), armor, side * 8, -62, 4);
    arm.add(pulgar);
  };

  crearBrazo(armL, -1);
  crearBrazo(armR, 1);
  g.add(armL, armR);

  // ---------- CUELLO Y CABEZA ----------
  const cuello = part(cyl(10, 12, 8, 8), dk, 0, 76, 0);
  g.add(cuello);

  for(let i = 0; i < 2; i++){
    const anillo = part(new THREE.TorusGeometry(11, 1, 6, 12), darkMetal, 0, 74 + i * 4, 0);
    anillo.rotation.x = Math.PI / 2;
    g.add(anillo);
  }

  const cabeza = part(box(24, 20, 22), armor, 0, 88, 0);
  g.add(cabeza);

  const visor = part(box(20, 6, 2), 0x1a1a1a, 0, 88, 11);
  g.add(visor);

  const ojoL = glow(box(6, 4, 2), 0xff2a2a, -6, 88, 12);
  const ojoR = glow(box(6, 4, 2), 0xff2a2a, 6, 88, 12);
  g.add(ojoL, ojoR);

  const placaCabeza = part(box(22, 4, 20), darkMetal, 0, 98, 0);
  g.add(placaCabeza);

  const antenaL = part(cyl(1.5, 1.5, 12, 6), dk, -13, 92, 0);
  const antenaR = part(cyl(1.5, 1.5, 12, 6), dk, 13, 92, 0);
  g.add(antenaL, antenaR);

  const puntaAntL = glow(sph(2, 6), glowColor, -13, 98, 0);
  const puntaAntR = glow(sph(2, 6), glowColor, 13, 98, 0);
  g.add(puntaAntL, puntaAntR);

  for(let i = 0; i < 4; i++){
    const rejilla = part(box(14, 1, 1), 0x1a1a1a, 0, 82 - i * 2, 11);
    g.add(rejilla);
  }

  // ---------- DETALLES FINALES ----------
  for(let i = 0; i < 3; i++){
    const tubo = part(cyl(2, 2, 30, 6), dk, -8 + i * 8, 50, -14);
    tubo.rotation.x = Math.PI / 2;
    g.add(tubo);
  }

  for(let i = 0; i < 4; i++){
    for(let j = 0; j < 2; j++){
      const tornillo = part(cyl(0.8, 0.8, 1, 6), 0x888888, -18 + i * 12, 40 + j * 20, 14);
      tornillo.rotation.x = Math.PI / 2;
      g.add(tornillo);
    }
  }

  // ---- CORRECCIÓN DE ALTURA ----
  // El punto más bajo del modelo queda en la suela:
  //   leg.y (30) + suela.y (-48) = -18.
  // Al caminar, las piernas rotan sobre y=30, bajando ~5 unidades el pie.
  // Subimos el modelo 26 (18 + 8 margen) para que la suela pise el suelo
  // (y=0) en reposo y nunca entre a la arena durante el caminar.
  g.position.y = 26;

  g.userData = {legL, legR, armL, armR, h: 126};
  return g;
}

function initColoso(){
  npc.mesh = buildColosoModel();
  scene.add(npc.mesh);
  shieldMesh = new THREE.Mesh(
    new THREE.SphereGeometry(72, 16, 12),
    new THREE.MeshBasicMaterial({color: 0x66f0ff, transparent: true, opacity: .25})
  );
  shieldMesh.visible = false;
  scene.add(shieldMesh);
  syncHpBar();
}

// =====================================================================
//  ANIMACIÓN PROCEDURAL (la usan el Coloso y el Coloso Aliado)
//  Rodillas, tobillos y codos con cinemática inversa: los pies se quedan
//  plantados y solo se mueven dando pasos. El diseño no cambia.
// =====================================================================
const ANIM = {
  cadera: 47.5,      // altura de la cadera (la suela queda en y = 0)
  paso: 0.38,        // segundos que dura un paso
  altura: 9,         // cuánto levanta el pie
  giro: 2.6,         // velocidad máxima de giro del cuerpo (rad/s)
  umbral: 3,         // desviación del pie que obliga a dar un paso
  respira: 0.8,      // respiración mecánica
  pisotonAlto: 20    // altura del pie en el pisotón
};
const suave = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const difAng = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

// Reagrupa las piezas ya construidas en articulaciones (una sola vez)
function prepararRig(root, ud){
  const nodo = (padre, x, y, z) => { const n = new THREE.Group(); n.position.set(x, y, z); padre.add(n); return n; };
  const mover = (o, destino, dy) => { destino.add(o); o.position.y -= dy; };
  const legs = [ud.legL, ud.legR];
  const piernas = legs.map((leg, i) => {
    const piezas = leg.children.slice();
    const rodilla = nodo(leg, 0, -16, 0), pie = nodo(rodilla, 0, -22, 0);
    piezas.forEach(o => {
      if(o.position.y < -40) mover(o, pie, -38);
      else if(o.position.y < -17) mover(o, rodilla, -16);
    });
    leg.rotation.order = 'ZXY'; pie.rotation.order = 'XZY';
    return {cadera: leg, rodilla, pie, lado: i ? 1 : -1};
  });
  const resto = root.children.filter(o => !legs.includes(o) && o !== ud.shield);
  const torso = nodo(root, 0, 30, 0), cabeza = nodo(torso, 0, 46, 0);
  resto.forEach(o => {
    if(o.position.y >= 75.9) mover(o, cabeza, 76);
    else mover(o, torso, 30);
  });
  const brazos = [ud.armL, ud.armR].map(arm => {
    const piezas = arm.children.slice(), codo = nodo(arm, 0, -26, 0);
    piezas.forEach(o => { if(o.position.y < -26.5) mover(o, codo, -26); });
    return {hombro: arm, codo};
  });
  return {piernas, torso, cabeza, brazos, pies: null, vuelo: null, turno: 0, t: 0, pose: '', poseT: 0, dur: 1, golpe: false};
}

// d = {x, z, rot, face, pose, poseT, tempo, muerto, escala}
function animarColoso(root, ud, d, dt){
  const r = ud.anim || (ud.anim = prepararRig(root, ud));
  const S = d.escala || 1;
  r.t += dt * d.tempo;
  const giroMax = ANIM.giro * d.tempo * dt;
  const rot = d.muerto ? d.rot : d.rot + clamp(difAng(d.rot, d.face) * Math.min(1, dt * 6), -giroMax, giroMax);
  const cos = Math.cos(rot), sin = Math.sin(rot);
  const casa = i => { const l = (i ? 12 : -12) * S; return {x: d.x + l * cos, z: d.z - l * sin, yaw: rot}; };

  // velocidad real del cuerpo (para adelantar los pasos)
  if(!r.pies || Math.hypot(d.x - r.px, d.z - r.pz) > 25){
    r.pies = [casa(0), casa(1)]; r.vuelo = null; r.vx = r.vz = 0; r.px = d.x; r.pz = d.z;
  }
  const kv = Math.min(1, dt * 10);
  r.vx += ((d.x - r.px) / (dt || 1) - r.vx) * kv; r.vz += ((d.z - r.pz) / (dt || 1) - r.vz) * kv;
  r.px = d.x; r.pz = d.z;
  const andando = Math.hypot(r.vx, r.vz) > 6;
  const T_PASO = ANIM.paso / d.tempo;

  if(d.pose !== r.pose || d.poseT > r.poseT + 0.05){ r.dur = Math.max(0.1, d.poseT); r.golpe = false; r.pieGolpe = r.vuelo ? r.vuelo.i : 1; }
  r.pose = d.pose; r.poseT = d.poseT;
  const u = clamp(1 - d.poseT / r.dur, 0, 1);

  // ---- pasos: un pie a la vez ----
  if(!r.vuelo && !d.muerto && d.pose !== 'stomp'){
    const error = [0, 1].map(i => {
      const h = casa(i);
      return Math.hypot(h.x - r.pies[i].x, h.z - r.pies[i].z) / S + Math.abs(difAng(r.pies[i].yaw, rot)) * 10;
    });
    let i = andando ? 1 - r.turno : (error[0] > error[1] ? 0 : 1);
    if(error[i] > (andando ? 1 : ANIM.umbral)){ r.vuelo = {i, p: 0, de: {...r.pies[i]}}; r.turno = i; }
  }
  let alzado = [0, 0];
  if(r.vuelo){
    const v = r.vuelo, h = casa(v.i), resta = (1 - v.p) * T_PASO + T_PASO * 0.5;
    v.p = Math.min(1, v.p + dt / T_PASO);
    const e = suave(v.p), pie = r.pies[v.i];
    pie.x = v.de.x + (h.x + r.vx * resta - v.de.x) * e;
    pie.z = v.de.z + (h.z + r.vz * resta - v.de.z) * e;
    pie.yaw = v.de.yaw + difAng(v.de.yaw, rot) * e;
    alzado[v.i] = Math.sin(v.p * Math.PI) * ANIM.altura;
    if(v.p >= 1) r.vuelo = null;
  }

  // ---- postura según la acción ----
  const resp = Math.sin(r.t * 2.1);
  const apoyo = r.vuelo ? (r.vuelo.i ? -1 : 1) : 0;                 // se inclina sobre el pie firme
  let cad = ANIM.cadera + resp * ANIM.respira * 0.5 - (r.vuelo ? 0 : 0.3);
  let tx = andando ? 0.09 : 0.02 + resp * 0.012, ty = clamp(difAng(rot, d.face) * 0.5, -0.5, 0.5), tz = -apoyo * 0.05;
  let cx = 0, cy = clamp(difAng(rot, d.face) - ty, -0.7, 0.7), cz = 0;
  // brazos: [hombro x, hombro z, codo x] -> izquierdo y derecho
  const adelante = i => ((r.pies[i].x - d.x) * sin + (r.pies[i].z - d.z) * cos) / S;
  const br = [0, 1].map(i => {
    const sw = andando ? clamp(adelante(i) * 0.07, -0.55, 0.55) : resp * 0.03;
    return [sw, (i ? 1 : -1) * 0.06, -0.22 - Math.abs(sw) * 0.5];
  });
  if(andando) ty += clamp((adelante(0) - adelante(1)) * 0.009, -0.14, 0.14);
  else if(d.pose === 'idle') cy += Math.round(Math.sin(r.t * 0.6) * 2) * 0.22;   // barrido de servomotor
  let rapidez = 11;

  if(d.pose === 'stomp'){
    const sube = suave(u / 0.24), baja = suave((u - 0.24) / 0.1), rec = suave((u - 0.55) / 0.45);
    const arriba = sube * (1 - baja), impacto = baja * (1 - rec);
    alzado[r.pieGolpe] += arriba * ANIM.pisotonAlto;
    cad += arriba * 1 - impacto * 7;
    tx += -arriba * 0.16 + impacto * 0.32; tz += arriba * 0.1 * (r.pieGolpe ? 1 : -1);
    br.forEach((b, i) => { b[0] = -arriba * 2.4 - impacto * 0.5; b[1] = (i ? 1 : -1) * (0.15 + arriba * 0.4); b[2] = -0.3 - arriba * 1.1; });
    cx = impacto * 0.25; rapidez = 24;
    if(baja >= 1 && !r.golpe){
      r.golpe = true; shake = Math.max(shake, 0.3);
      ring(r.pies[r.pieGolpe].x, r.pies[r.pieGolpe].z, 38, 0xd2b48c); boom(r.pies[r.pieGolpe].x, 3, r.pies[r.pieGolpe].z, 26, 0xd2b48c, 0.35);
    }
  } else if(d.pose === 'sky' || d.pose === 'laser'){
    const carga = suave(u / 0.18), fin = suave((u - 0.7) / 0.3), f = carga * (1 - fin);
    const retroceso = Math.sin(clamp((u - 0.18) * 5, 0, 1) * Math.PI);
    cad -= f * 4; tx += -f * 0.12 - retroceso * 0.1; cx = -f * 0.5;
    br[1] = [-f * 2.95 + retroceso * 0.25, 0.1, -0.1 - (1 - f) * 0.3];
    br[0] = [-f * 1.1, -0.15 - f * 0.25, -0.3 - f * 1.4]; rapidez = 20;
  } else if(d.pose === 'wave'){
    const vaiven = Math.sin(r.t * 10);
    br[1] = [0, 2.4 + vaiven * 0.35, -0.25 - vaiven * 0.3];
    br[0] = [0.1, -0.12, -0.35];
    cz = -0.14 + vaiven * 0.04; tz -= 0.04;
  }
  if(d.muerto){ cad = 31; tx = 0.5; cx = 0.5; br.forEach((b, i) => { b[0] = -0.35; b[1] = (i ? 1 : -1) * 0.25; b[2] = -0.15; }); rapidez = 3; }

  const k = Math.min(1, dt * rapidez * d.tempo);
  const ir = (o, x, y, z) => { o.rotation.x += (x - o.rotation.x) * k; o.rotation.y += (y - o.rotation.y) * k; o.rotation.z += (z - o.rotation.z) * k; };
  r.alto = r.alto === undefined ? cad : r.alto + (cad - r.alto) * k;
  r.lado = (r.lado || 0) + (apoyo * 2 - (r.lado || 0)) * Math.min(1, dt * 8);
  r.torso.position.set(r.lado, r.alto, 0);
  r.torso.scale.y = 1 + resp * 0.006;
  ir(r.torso, tx, ty, tz); ir(r.cabeza, cx, cy, cz);
  r.brazos.forEach((b, i) => { ir(b.hombro, br[i][0], 0, br[i][1]); ir(b.codo, br[i][2], 0, 0); });

  // ---- cinemática inversa de las piernas ----
  r.piernas.forEach((p, i) => {
    const wx = (r.pies[i].x - d.x) / S, wz = (r.pies[i].z - d.z) / S;
    const hx = p.lado * 12 + r.lado * 0.6;
    p.cadera.position.set(hx, r.alto, 0);
    const vx = wx * cos - wz * sin - hx, vy = 11 + alzado[i] - r.alto, vz = wx * sin + wz * cos;
    const roll = Math.atan2(vx, -vy), abajo = Math.hypot(vx, vy);
    const dist = clamp(Math.hypot(abajo, vz), 8, 37.99);
    const t1 = Math.atan2(vz, abajo) + Math.acos(clamp((256 + dist * dist - 484) / (32 * dist), -1, 1));
    const dobla = Math.PI - Math.acos(clamp((740 - dist * dist) / 704, -1, 1));
    p.cadera.rotation.set(-t1, 0, roll);
    p.rodilla.rotation.x = dobla;
    p.pie.rotation.set(t1 - dobla, difAng(rot, r.pies[i].yaw), -roll);
  });
  return rot;
}

// =====================================================================
//  VIDA, FASE 2 Y DAÑO
// =====================================================================
function pct(){
  return Math.max(0, Math.round(npc.hp / npc.max * 100));
}

function syncHpBar(){
  const p = pct();
  bossFill.style.width = p + '%';
  bossPct.textContent = p + '% (' + Math.round(npc.hp).toLocaleString() + ')';
}

function esEntidadIgnoradaPorColoso(e){
  if(!e) return true;
  if(e.invulnerable || e.ignoradoPorColoso) return true;
  if(typeof esEstadoOculto === 'function' && esEstadoOculto(e)) return true;   // no dispara a quien está apareciendo o muriendo
  if(e.estado === 'tv' || e.estado === 'esperando' || e.estado === 'asomando') return true;
  return false;
}

function buscarAmenazaCercana(){
  let mejor = null;
  let mejorDist = Infinity;
  for(const e of ents){
    if(e.tipo !== 'unidad' || e.volador) continue;
    if(esEntidadIgnoradaPorColoso(e)) continue;
    if(typeof window.esObjetivoColoso === 'function' && !window.esObjetivoColoso(e)) continue;
    const d = Math.hypot(e.x - npc.x, e.z - npc.z);
    if(d < mejorDist){
      mejorDist = d;
      mejor = e;
    }
  }
  return mejor;
}

function awakenNpcPhase2(){
  npc.phase2 = true;
  npc.max = COLOSO_CFG.hpFase2;
  npc.hp = npc.max;
  npc.shield = 6;
  npc.hitTimer = 0;
  npc.regenTick = 0;
  npc.cd.pisoton = 0;
  npc.cd.laser = 0;
  ring(npc.x, npc.z, 175, 0xff2a2a);
  boom(npc.x, 55, npc.z, 120, 0xff5252, .9);
  shake = Math.max(shake, .95);
  bossFill.style.background = 'linear-gradient(#ff4d4d,#8b00ff)';
  say('¡DESPERTAR 10,000%! 400,000 HP y furia máxima.', 5);
  log('🔥 ¡El Coloso llegó al 20% y subió a 400,000 HP (x1.5 velocidad de movimiento y ataques)!');
  syncHpBar();
}

function hurtNpc(dmg, silent){
  if(npc.dead) return;
  const mult = npc.shield > 0 ? COLOSO_CFG.reduccionEscudo : 1;
  const danoReal = dmg * mult;
  npc.hp = Math.max(0, npc.hp - danoReal);
  if(danoReal > 0){
    npc.hitTimer = COLOSO_CFG.regenDelay;
    npc.regenTick = 0;
  }
  if(!npc.phase2 && npc.hp <= npc.max * COLOSO_CFG.umbralFase2 && npc.hp > 0){
    awakenNpcPhase2();
    return;
  }
  syncHpBar();
  if(npc.hp <= 0 && !npc.dead){
    npc.dead = true;
    if(!silent) log('💥 ¡El Coloso ha sido derrotado!');
  }
}

// =====================================================================
//  ACCIONES Y COMBATE
// =====================================================================
function doAction(a){
  if(npc.dead) return;
  const dmgScale = npc.phase2 ? COLOSO_CFG.dmgMultFase2 : 1;

  if(a === 'pisoton' && npc.cd.pisoton <= 0){
    npc.cd.pisoton = COLOSO_CFG.cdPisoton;
    npc.pose = 'stomp';
    npc.poseT = .7 / (npc.phase2 ? COLOSO_CFG.velocidadFase2 : 1);
    ring(npc.x, npc.z, 110, 0xffb347);
    shake = Math.max(shake, .4);
    let hit = 0;
    for(const e of [...ents]){
      if(e.tipo !== 'unidad' || e.volador) continue;
      if(esEntidadIgnoradaPorColoso(e)) continue;
      if(typeof window.esObjetivoColoso === 'function' && !window.esObjetivoColoso(e)) continue;
      const d = Math.hypot(e.x - npc.x, e.z - npc.z);
      if(d <= COLOSO_CFG.radioPisoton + e.r){
        hurtEnt(e, Math.round(COLOSO_CFG.dmgPisoton * dmgScale));
        hit++;
      }
    }
    if(hit) log('💥 Pisotón del Coloso golpeó a ' + hit + ' entidad(es).');
  } else if(a === 'laser_al_cielo' && npc.cd.laser <= 0){
    const target = buscarAmenazaCercana();
    if(!target) return;
    npc.cd.laser = COLOSO_CFG.cdLaser;
    npc.pose = 'sky';
    npc.poseT = 1 / (npc.phase2 ? COLOSO_CFG.velocidadFase2 : 1);
    beam(npc.x, 70, npc.z, npc.x, 700, npc.z, 0x66f0ff, 5, .6);
    shake = Math.max(shake, .25);
    beam(npc.x, 110, npc.z, target.x, target.h * .6, target.z, 0x66f0ff, 6, .35);
    hurtEnt(target, Math.round(COLOSO_CFG.dmgLaser * dmgScale));
    log('⚡ Láser del Coloso impactó a ' + target.txt + '.');
  } else if(a === 'saludar'){
    npc.pose = 'wave';
    npc.poseT = 2.4;
  } else if(a === 'escudo' && npc.cd.escudo <= 0){
    npc.shield = COLOSO_CFG.duracionEscudo;
    npc.cd.escudo = COLOSO_CFG.cdEscudo;
    ring(npc.x, npc.z, 80, 0x66f0ff);
    log('🛡️ Escudo activado (reduce daño un 80% por ' + COLOSO_CFG.duracionEscudo + ' s).');
  } else if(a === 'descansar'){
    npc.rest = 3;
  } else if(a === 'pasear'){
    npc.rest = 0;
    npc.wt = 0;
  }
}

// =====================================================================
//  ACTUALIZACIÓN Y ANIMACIÓN
// =====================================================================
function updateNpc(dt){
  const cdRate = npc.phase2 ? COLOSO_CFG.velocidadFase2 : 1;
  const moveSpd = COLOSO_CFG.velBase * cdRate;
  npc.poseT -= dt;
  npc.shield -= dt;
  npc.rest -= dt;
  for(const k in npc.cd) npc.cd[k] -= dt * (k === 'escudo' ? 1 : cdRate);   // el escudo recarga como en fase 1

  if(!npc.dead && npc.hp < npc.max){
    if(npc.hitTimer > 0){
      npc.hitTimer = Math.max(0, npc.hitTimer - dt);
    } else {
      npc.regenTick += dt;
      if(npc.regenTick >= COLOSO_CFG.regenInterval){
        npc.regenTick -= COLOSO_CFG.regenInterval;
        npc.hp = Math.min(npc.max, npc.hp + COLOSO_CFG.hpBase * COLOSO_CFG.regenPctPorCiclo);
        syncHpBar();
      }
    }
  }

  let moving = false;
  const amenaza = buscarAmenazaCercana();

  if(!npc.dead && amenaza){
    const dx = amenaza.x - npc.x, dz = amenaza.z - npc.z, d = Math.hypot(dx, dz);
    npc.face = Math.atan2(dx, dz);
    if(d > 105 && npc.poseT <= 0){
      npc.x += dx / d * moveSpd * dt;
      npc.z += dz / d * moveSpd * dt;
      moving = true;
    }
    if(d < 130 && npc.cd.pisoton <= 0){
      doAction('pisoton');
    } else if(npc.cd.laser <= 0 && Math.random() < dt * 0.6 * (npc.phase2 ? COLOSO_CFG.velocidadFase2 : 1)){
      doAction('laser_al_cielo');
    } else if(npc.hp < npc.max * 0.5 && npc.shield <= 0 && npc.cd.escudo <= 0){
      doAction('escudo');
    }
  } else if(!npc.dead && npc.rest <= 0 && npc.poseT <= 0){
    npc.wt -= dt;
    if(npc.wt <= 0){
      npc.gx = rnd(-120, 120);
      npc.gz = rnd(-120, 120);
      npc.wt = rnd(2, 5);
    }
    const dx = npc.gx - npc.x, dz = npc.gz - npc.z, d = Math.hypot(dx, dz);
    if(d > 8){
      npc.face = Math.atan2(dx, dz);
      npc.x += dx / d * moveSpd * dt;
      npc.z += dz / d * moveSpd * dt;
      moving = true;
    }
  }

  npc.x = clamp(npc.x, -A + COLOSO_CFG.limiteBorde, A - COLOSO_CFG.limiteBorde);
  npc.z = clamp(npc.z, -A + COLOSO_CFG.limiteBorde, A - COLOSO_CFG.limiteBorde);
  if(npc.poseT <= 0) npc.pose = moving ? 'walk' : 'idle';
}

function syncNpc(dt){
  const n = npc;
  if(!n.mesh) return;
  n.mesh.position.set(n.x, 0, n.z);
  n.rot = animarColoso(n.mesh, n.mesh.userData, {
    x: n.x, z: n.z, rot: n.rot, face: n.face, pose: n.pose, poseT: Math.max(0, n.poseT),
    tempo: n.phase2 ? COLOSO_CFG.velocidadFase2 : 1, muerto: n.dead
  }, dt);
  n.mesh.rotation.y = n.rot;
  if(shieldMesh){
    shieldMesh.visible = n.shield > 0;
    shieldMesh.position.set(n.x, 76, n.z);
  }
}

// =====================================================================
//  DIÁLOGOS (se conectan aquí sin modificar interprete.js ni game.js)
// =====================================================================
const DIALOGOS = {
  despedida: {re: /\b(adios|chao|chau|bye|hasta luego|hasta pronto|nos vemos)\b/, accion: 'saludar',
    frases: ['¡Que te vaya bien jugador!', '¡Hasta la próxima mi querido amigo!']},
  estado: {re: /\b(como (estas|esta|te encuentras|te sientes|andas|te va)|que tal)\b/, accion: 'nada',
    frases: ['Bien, tratando de sobrevivir...', 'Solo otro día más peleando...']},
  saludo: {re: /\b(hola|holaa|holi|holis|ola|hello|hey|buenas|buenos dias|saludos|saluda)\b/, accion: 'saludar',
    frases: ['¡Hola mi amigo!', '¡Hola jugador detrás de la pantalla!']}
};
const buscarDialogo = texto => Object.values(DIALOGOS).find(x => x.re.test(normTexto(texto)));

(function conectarDialogos(){
  const decidirOriginal = decidirColoso, entidadOriginal = entidadLocal;
  decidirColoso = async function(ctx){
    const dlg = buscarDialogo(ctx.jugador_escribio);
    if(dlg) return {accion: dlg.accion, dice: dlg.frases[Math.floor(Math.random() * dlg.frases.length)]};
    const d = await decidirOriginal(ctx);
    if(d.dice === 'Te observo.') d.dice = '';
    return d;
  };
  // "hola coloso" o "adiós coloso" no deben invocar al Coloso Aliado
  entidadLocal = function(texto){
    if(buscarDialogo(texto)){
      let resto = normTexto(texto);
      Object.values(DIALOGOS).forEach(x => { resto = resto.replace(new RegExp(x.re.source, 'g'), ''); });
      if(!resto.replace(/\b(coloso|amigo|mi|y|tu|hoy)\b/g, '').trim()) return null;
    }
    return entidadOriginal(texto);
  };
})();
