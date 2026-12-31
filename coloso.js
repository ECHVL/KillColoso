// =====================================================================
//  COLOSO — configuración, modelo 3D, vida, ataques y comportamiento
// =====================================================================
const COLOSO_CFG = {
  hpBase: 40000,
  regenPctPorCiclo: 0.01,
  regenDelay: 5,
  regenInterval: 2,
  umbralFase2: 0.20,
  hpFase2: 400000,
  velBase: 30,
  velFase2: 60,
  cdMultFase2: 0.5,
  dmgMultFase2: 1.5,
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
  log('🔥 ¡El Coloso llegó al 20% y subió a 400,000 HP (x2 velocidad y ataques)!');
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
  const cdScale = npc.phase2 ? COLOSO_CFG.cdMultFase2 : 1;
  const dmgScale = npc.phase2 ? COLOSO_CFG.dmgMultFase2 : 1;

  if(a === 'pisoton' && npc.cd.pisoton <= 0){
    npc.cd.pisoton = COLOSO_CFG.cdPisoton * cdScale;
    npc.pose = 'stomp';
    npc.poseT = .7 * cdScale;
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
    npc.cd.laser = COLOSO_CFG.cdLaser * cdScale;
    npc.pose = 'sky';
    npc.poseT = 1 * cdScale;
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
    npc.cd.escudo = COLOSO_CFG.cdEscudo * cdScale;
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
  const cdRate = npc.phase2 ? 2 : 1;
  const moveSpd = npc.phase2 ? COLOSO_CFG.velFase2 : COLOSO_CFG.velBase;
  npc.poseT -= dt;
  npc.shield -= dt;
  npc.rest -= dt;
  for(const k in npc.cd) npc.cd[k] -= dt * cdRate;

  if(!npc.dead && npc.hp < npc.max){
    if(npc.hitTimer > 0){
      npc.hitTimer = Math.max(0, npc.hitTimer - dt);
    } else {
      npc.regenTick += dt;
      if(npc.regenTick >= COLOSO_CFG.regenInterval){
        npc.regenTick -= COLOSO_CFG.regenInterval;
        npc.hp = Math.min(npc.max, npc.hp + npc.max * COLOSO_CFG.regenPctPorCiclo);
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
    } else if(npc.cd.laser <= 0 && Math.random() < dt * (npc.phase2 ? 1.2 : 0.6)){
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
  const u = n.mesh.userData, k = Math.min(1, dt * 14), sw = Math.sin(T * (n.phase2 ? 12 : 6));
  n.rot = turn(n.rot, n.face, Math.min(1, dt * (n.phase2 ? 14 : 8)));
  n.mesh.rotation.y = n.rot;
  const walking = n.pose === 'walk';
  n.mesh.position.set(n.x, walking ? Math.abs(sw) * 2 : 0, n.z);
  const armX = {stomp: -2.6, laser: -1.5, sky: -3.0, wave: 0};
  const aL = n.pose in armX ? armX[n.pose] : walking ? sw * .5 : .08;
  const aR = n.pose in armX ? armX[n.pose] : walking ? -sw * .5 : .08;
  u.armL.rotation.x += (aL - u.armL.rotation.x) * k;
  u.armR.rotation.x += (aR - u.armR.rotation.x) * k;
  const rz = n.pose === 'wave' ? 2.4 + Math.sin(T * 10) * .35 : 0;
  u.armR.rotation.z += (rz - u.armR.rotation.z) * k;
  u.legL.rotation.x += ((walking ? -sw * .6 : 0) - u.legL.rotation.x) * k;
  u.legR.rotation.x += ((walking ? sw * .6 : 0) - u.legR.rotation.x) * k;
  if(shieldMesh){
    shieldMesh.visible = n.shield > 0;
    shieldMesh.position.set(n.x, 76, n.z);
  }
}