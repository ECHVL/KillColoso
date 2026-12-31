// =====================================================================
//  ENTIDAD: HULK (coloso verde veloz, caída con cráter visual y sprint)
//  v2: tamaño reducido a ~mitad (HK_ESC 1.28 → 0.66), ~1.6x Zeus
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

const HK_ESC = 0.66;                // antes 1.28 → mitad de tamaño
const HK_SPD = 86;
const HK_CAIDA_ALTURA = 220;        // antes 320, proporcional al nuevo tamaño
const HK_CAIDA_TIEMPO = 0.78;
const HK_CRATER_VIDA = 3.0;

window.ENTIDADES.hulk = {
  nombre: 'Hulk',
  alias: [
    'hulk', 'increible hulk', 'el hulk', 'bruce banner',
    'goliat verde', 'hulkk', 'hulck'
  ],
  descripcion: 'coloso verde veloz (2200 HP, 90 DMG): cae con cráter visual de 3 s y corre hacia el Coloso',
  tipo: 'unidad', hp: 2200, dmg: 90, rate: 0.9, rng: 14, spd: HK_SPD, r: 13,
  build: buildHulk,

  init(e){
    const ud = e.mesh.userData;
    e.estado = 'caida';
    e.te = 0;
    e.spd = 0;
    e.busy = true;
    e.cd = 0.45;
    e.atkPrev = 0;
    e.nGolpes = 0;
    e.faseCarrera = rnd(0, Math.PI * 2);
    e.pasoPrev = -1;
    e.lx = e.x;
    e.lz = e.z;
    e.vel = 0;
    e.corriendo = false;
    e.rot = Math.atan2(npc.x - e.x, npc.z - e.z);

    if(e.lab) e.lab.visible = false;
    if(ud && ud.raiz) ud.raiz.position.y = HK_CAIDA_ALTURA;
    hkSombraCaida(e.x, e.z, HK_CAIDA_TIEMPO);
  },

  update(e, dt){
    const ud = e.mesh.userData;
    if(!ud) return;

    e.te += dt;
    const dx = npc.x - e.x, dz = npc.z - e.z;
    const dist = Math.hypot(dx, dz) || 1;
    const alcanceCombate = e.r + 36 + e.rng;
    const enRango = dist <= alcanceCombate;

    // 1) Caída del cielo + aterrizaje con cráter visual de 3 s (sin daño)
    if(e.estado === 'caida'){
      e.busy = true;
      e.spd = 0;
      if(!npc.dead) e.rot = turn(e.rot, Math.atan2(dx, dz), Math.min(1, dt * 4));

      if(e.te >= HK_CAIDA_TIEMPO){
        e.estado = 'normal';
        e.te = 0;
        e.busy = false;
        e.spd = HK_SPD;
        e.cd = 0.35;
        if(e.lab) e.lab.visible = true;

        shake = Math.max(shake, 0.72);
        ring(e.x, e.z, 90, 0x4caf50);
        ring(e.x, e.z, 56, 0x6a2c91);
        boom(e.x, 18, e.z, 52, 0x81c784, 0.42);
        hkCraterVisual(e.x, e.z, HK_CRATER_VIDA);
        hkPolvo(e.x, e.z, 12, 8, 1.15);
        log('💚 ¡Hulk aterriza y deja un cráter en la arena!');
      }
    } else {
      e.busy = false;
      if(npc.dead){
        e.corriendo = false;
        e.spd = 0;
      } else if(enRango){
        e.corriendo = false;
        e.spd = HK_SPD;
      } else {
        e.corriendo = true;
        e.spd = HK_SPD;
      }
    }

    // 2) Velocidad real y fase de carrera
    const vel = Math.hypot(e.x - e.lx, e.z - e.lz) / Math.max(dt, 1e-3);
    e.vel += (vel - e.vel) * Math.min(1, dt * 12);
    e.lx = e.x;
    e.lz = e.z;

    const runBlend = (e.estado === 'normal' && e.corriendo)
      ? clamp(e.vel / Math.max(1, HK_SPD * 0.55), 0.35, 1)
      : 0;

    if(runBlend > 0.05){
      e.faseCarrera += Math.max(e.vel, HK_SPD * 0.85) * dt * 0.16;
    }

    // 3) Detectar golpe nuevo
    const nuevoGolpe = e.atk > (e.atkPrev || 0) + 0.02;
    e.atkPrev = e.atk;
    if(nuevoGolpe){
      e.nGolpes++;
      shake = Math.max(shake, 0.34);
      ring(npc.x, npc.z, 46, 0x4caf50);
      boom(npc.x, 44, npc.z, 26, 0xa5d6a7, 0.24);
    }

    // 4) Pose y animación
    const P = hkPose(e, runBlend, enRango);
    const k = Math.min(1, dt * (e.estado === 'caida' ? 24 : 15));
    hkAplicar(ud, P, k);
    hkPisadas(e, runBlend);
  },

  info(e){
    if(e.estado === 'caida') return 'cayendo del cielo';
    return e.corriendo ? 'corriendo hacia el Coloso' : 'combate cuerpo a cuerpo';
  }
};

const hkSuave = t => {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
};

function hkPose(e, runBlend, enRango){
  const t = e.t, te = e.te;
  const f = e.faseCarrera;
  const s = Math.sin(f) * runBlend;
  const c = Math.cos(f) * runBlend;
  const resp = Math.sin(t * 3.6);
  const idle = 1 - runBlend;

  const P = {
    raizY: 0,
    raizRx: 0,
    pelY: 22 - Math.abs(s) * 4.2 + idle * resp * 0.65,
    pelRz: c * 0.08,
    torRx: 0.08 + runBlend * 0.34 + idle * resp * 0.03,
    torRy: -s * 0.24,
    headRx: -0.05 - runBlend * 0.20 + idle * resp * 0.03,
    headRy: s * 0.12 + idle * Math.sin(t * 1.4) * 0.09,
    jaw: 0.06 + runBlend * 0.16,
    legL: -s * 0.92,
    legR: s * 0.92,
    kneeL: Math.max(0, c) * 0.95,
    kneeR: Math.max(0, -c) * 0.95,
    armLx: s * 0.95 - runBlend * 0.25 + idle * (resp * 0.06 - 0.12),
    armRx: -s * 0.95 - runBlend * 0.25 + idle * (-resp * 0.06 - 0.12),
    elbowL: -0.55 - runBlend * 0.55,
    elbowR: -0.55 - runBlend * 0.55,
    linesVisible: false
  };

  if(e.estado === 'caida'){
    const p = clamp(te / HK_CAIDA_TIEMPO, 0, 1);
    const ease = p * p;
    P.raizY = HK_CAIDA_ALTURA * (1 - ease);
    P.raizRx = -0.15 * (1 - p);
    P.torRx = -0.22;
    P.headRx = -0.25;
    P.jaw = 0.55;
    P.armLx = -2.35;
    P.armRx = -2.35;
    P.elbowL = -0.35;
    P.elbowR = -0.35;
    P.legL = -0.35;
    P.legR = 0.25;
    P.kneeL = 0.65;
    P.kneeR = 0.45;
    P.linesVisible = P.raizY > 25;
    return P;
  }

  const lado = e.nGolpes % 2;
  const prep = (enRango && e.atk <= 0 && e.cd > 0 && e.cd < 0.24)
    ? hkSuave(1 - e.cd / 0.24) : 0;
  const q = e.atk > 0 ? clamp(1 - e.atk / 0.25, 0, 1) : -1;

  if(prep > 0 || q >= 0){
    const sg = lado ? 1 : -1;
    let golpe, giro, incl;
    if(q < 0){
      golpe = -0.25 - 1.75 * prep;
      giro = sg * 0.36 * prep;
      incl = 0.08 - 0.14 * prep;
    } else {
      const k = hkSuave(clamp(q * 1.85, 0, 1));
      golpe = -2.0 + 1.65 * k;
      giro = sg * (0.36 - 0.72 * k);
      incl = -0.06 + 0.58 * k;
    }

    if(lado){
      P.armRx = golpe;
      P.elbowR = -0.25;
      P.armLx = -0.65;
    } else {
      P.armLx = golpe;
      P.elbowL = -0.25;
      P.armRx = -0.65;
    }
    P.torRy = giro;
    P.torRx = incl;
    P.headRx = -0.18 * (q < 0 ? prep : 1 - q);
    P.jaw = Math.max(P.jaw, 0.42 * (q < 0 ? prep : 1 - q));
    P.pelY -= 2.5 * (q < 0 ? prep : 1 - q);
  }

  return P;
}

function hkAplicar(ud, P, k){
  const L = (o, prop, v) => { o[prop] += (v - o[prop]) * k; };
  if(ud.raiz){
    ud.raiz.position.y = P.raizY;
    L(ud.raiz.rotation, 'x', P.raizRx);
  }
  if(ud.pelvis){
    L(ud.pelvis.position, 'y', P.pelY);
    L(ud.pelvis.rotation, 'z', P.pelRz);
  }
  if(ud.torso){
    L(ud.torso.rotation, 'x', P.torRx);
    L(ud.torso.rotation, 'y', P.torRy);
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
  if(ud.armL) L(ud.armL.rotation, 'x', P.armLx);
  if(ud.armR) L(ud.armR.rotation, 'x', P.armRx);
  if(ud.elbowL) L(ud.elbowL.rotation, 'x', P.elbowL);
  if(ud.elbowR) L(ud.elbowR.rotation, 'x', P.elbowR);
  if(ud.lines) ud.lines.visible = P.linesVisible;
}

// =====================================================================
//  EFECTOS VISUALES (reescalados al nuevo tamaño)
// =====================================================================
function hkSombraCaida(x, z, dur){
  const g = new THREE.Group();
  g.position.set(x, 0.55, z);
  const disco = new THREE.Mesh(
    new THREE.CircleGeometry(1, 24),
    new THREE.MeshBasicMaterial({color: 0x000000, transparent: true, opacity: 0.12, depthWrite: false})
  );
  disco.rotation.x = -Math.PI / 2;
  const aro = new THREE.Mesh(
    new THREE.RingGeometry(0.86, 1, 32),
    new THREE.MeshBasicMaterial({color: 0x66bb6a, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false})
  );
  aro.rotation.x = -Math.PI / 2;
  aro.position.y = 0.05;
  g.add(disco, aro);

  addFx(g, dur + 0.05, (grp, p) => {
    const q = clamp(p * (dur + 0.05) / dur, 0, 1);
    const r = 40 - 18 * q;
    disco.scale.setScalar(r);
    aro.scale.setScalar(r);
    disco.material.opacity = 0.12 + 0.45 * q * q;
    aro.material.opacity = 0.25 + 0.45 * Math.abs(Math.sin(q * 12));
  });
}

function hkCraterVisual(cx, cz, vida){
  const grp = new THREE.Group();
  grp.position.set(cx, 0.35, cz);

  // Mancha suave de impacto (sin boquete negro de emergencia)
  const impactGeo = new THREE.CircleGeometry(1, 22);
  impactGeo.rotateX(-Math.PI / 2);
  const impactMat = new THREE.MeshBasicMaterial({
    color: 0x263228, transparent: true, opacity: 0.48, depthWrite: false
  });
  const impactMesh = new THREE.Mesh(impactGeo, impactMat);
  impactMesh.position.y = 0.04;
  impactMesh.scale.setScalar(14);
  grp.add(impactMesh);

  // Grietas en zigzag + bifurcaciones (reescaladas para leerse bien en Hulk)
  const segs = [];
  const branchCount = 8;

  function addZigZagBranch(startX, startZ, baseAngle, length, thickness, depth, delay){
    let curX = startX, curZ = startZ, ang = baseAngle;
    const steps = depth === 0 ? rnd(3, 5) : rnd(2, 3);
    const stepLen = length / steps;

    for(let s = 0; s < steps; s++){
      ang += rnd(-0.68, 0.68);
      const nextX = curX + Math.cos(ang) * stepLen;
      const nextZ = curZ + Math.sin(ang) * stepLen;
      const segLen = Math.hypot(nextX - curX, nextZ - curZ);
      const w = Math.max(1.15, thickness * (1 - s / (steps + 1.1)));
      const rotY = Math.PI / 2 - Math.atan2(nextZ - curZ, nextX - curX);
      const yBase = 0.14 + depth * 0.03;

      const crackMat = new THREE.MeshBasicMaterial({
        color: 0x161d17, transparent: true, opacity: 0, depthWrite: false
      });
      const crackGeo = new THREE.BoxGeometry(w, 0.24, segLen);
      crackGeo.translate(0, 0, segLen * 0.5);
      const crackMesh = new THREE.Mesh(crackGeo, crackMat);
      crackMesh.position.set(curX, yBase, curZ);
      crackMesh.rotation.y = rotY;
      crackMesh.scale.z = 0.05;
      grp.add(crackMesh);

      let glowMesh = null, glowMat = null;
      if(depth === 0 && s < 3){
        glowMat = new THREE.MeshBasicMaterial({
          color: 0x66bb6a, transparent: true, opacity: 0,
          blending: THREE.AdditiveBlending, depthWrite: false
        });
        const glowGeo = new THREE.BoxGeometry(Math.max(0.55, w * 0.42), 0.16, segLen * 0.92);
        glowGeo.translate(0, 0, segLen * 0.5);
        glowMesh = new THREE.Mesh(glowGeo, glowMat);
        glowMesh.position.set(curX, yBase + 0.12, curZ);
        glowMesh.rotation.y = rotY;
        glowMesh.scale.z = 0.05;
        grp.add(glowMesh);
      }

      const segDelay = delay + s * 0.04;
      segs.push({
        crackMesh, crackMat, glowMesh, glowMat,
        delay: segDelay,
        maxCrack: depth === 0 ? 0.92 : 0.78,
        maxGlow: depth === 0 ? 0.62 : 0
      });

      if(depth < 2 && s >= 1 && Math.random() < 0.55){
        const side = Math.random() < 0.5 ? -1 : 1;
        addZigZagBranch(
          nextX, nextZ,
          ang + side * rnd(0.45, 0.95),
          length * rnd(0.36, 0.56),
          w * 0.72,
          depth + 1,
          segDelay + 0.05
        );
      }

      curX = nextX;
      curZ = nextZ;
    }
  }

  for(let i = 0; i < branchCount; i++){
    const baseAng = (i / branchCount) * Math.PI * 2 + rnd(-0.26, 0.26);
    const startR = rnd(5, 11);
    addZigZagBranch(
      Math.cos(baseAng) * startR,
      Math.sin(baseAng) * startR,
      baseAng + rnd(-0.18, 0.18),
      rnd(24, 44),
      rnd(2.4, 3.8),
      0,
      0.02 + i * 0.025
    );
  }

  addFx(grp, vida, (_g, p) => {
    const totalTime = p * vida;
    const fadeStart = vida * 0.65;
    const fade = totalTime > fadeStart
      ? Math.max(0, 1 - (totalTime - fadeStart) / Math.max(0.01, vida - fadeStart))
      : 1;

    const open = hkSuave(Math.min(1, totalTime / 0.22));
    impactMesh.scale.setScalar(11 + 8 * open);
    impactMat.opacity = 0.48 * fade;

    const pulse = 0.7 + 0.3 * Math.sin(p * 18);
    for(const seg of segs){
      const localT = totalTime - seg.delay;
      const grow = localT <= 0 ? 0 : clamp(localT * 7.5, 0, 1);
      const sz = 0.05 + 0.95 * grow;
      seg.crackMesh.scale.z = sz;
      seg.crackMat.opacity = seg.maxCrack * grow * fade;
      if(seg.glowMesh && seg.glowMat){
        seg.glowMesh.scale.z = sz;
        seg.glowMat.opacity = seg.maxGlow * grow * fade * pulse * (1 - p * 0.65);
      }
    }
  });
}

function hkPolvo(x, z, n, r, vida){
  const g = new THREE.Group(), pf = [];
  const geo = new THREE.SphereGeometry(1, 6, 5);
  const mat = new THREE.MeshBasicMaterial({color: 0x8ea38c, transparent: true, opacity: 0.45, depthWrite: false});
  for(let i = 0; i < n; i++){
    const m = new THREE.Mesh(geo, mat);
    pf.push({m, a: (i / n) * Math.PI * 2 + rnd(-0.3, 0.3), v: rnd(14, 36), h: rnd(6, 18)});
    g.add(m);
  }
  addFx(g, vida, (grp, p) => {
    for(const q of pf){
      q.m.position.set(x + Math.cos(q.a) * q.v * p, 2 + q.h * p, z + Math.sin(q.a) * q.v * p);
      q.m.scale.setScalar(r * (0.45 + p * 1.1));
    }
    mat.opacity = 0.45 * (1 - p) * (1 - p);
  });
}

function hkPisadas(e, runBlend){
  if(e.estado !== 'normal' || runBlend < 0.45) return;
  const paso = Math.floor((e.faseCarrera + Math.PI / 2) / Math.PI);
  if(paso === e.pasoPrev) return;
  e.pasoPrev = paso;
  shake = Math.max(shake, 0.14 * runBlend);
  const lado = (paso % 2 ? 1 : -1) * 11;
  hkPolvo(e.x + Math.cos(e.rot) * lado, e.z - Math.sin(e.rot) * lado, 3, 5.5, 0.65);
}

// =====================================================================
//  MODELO 3D DETALLADO
// =====================================================================
function buildHulk(){
  const out = new THREE.Group();
  const g = new THREE.Group();
  const raiz = new THREE.Group();
  g.scale.setScalar(HK_ESC);
  out.add(g);
  g.add(raiz);

  const green = 0x3bb84c;
  const darkGreen = 0x268534;
  const highlight = 0x5cd66d;
  const pants = 0x6a2c91;
  const pantsDark = 0x4b1c69;

  const pelvis = new THREE.Group();
  pelvis.position.set(0, 22, 0);
  raiz.add(pelvis);
  pelvis.add(
    part(box(25, 10, 17), pants, 0, 0, 0),
    part(box(26.5, 3.2, 18.5), pantsDark, 0, 4.2, 0)
  );

  const crearPierna = x => {
    const leg = new THREE.Group();
    leg.position.set(x, -2, 0);
    leg.add(
      part(box(11.5, 14, 13), pants, 0, -7, 0),
      part(box(9.5, 4.5, 13.5), pantsDark, 0, -13.5, 0.6)
    );
    const knee = new THREE.Group();
    knee.position.set(0, -14, 0);
    knee.add(
      part(sph(5.6, 6), green, 0, 0, 1.5),
      part(box(10.2, 13, 11.2), green, 0, -6.5, 0),
      part(box(12.2, 5.2, 16.5), darkGreen, 0, -13.2, 2.6)
    );
    leg.add(knee);
    pelvis.add(leg);
    return {leg, knee};
  };
  const pL = crearPierna(-7.5);
  const pR = crearPierna(7.5);

  const torso = new THREE.Group();
  torso.position.set(0, 4, 0);
  pelvis.add(torso);
  torso.add(
    part(box(24, 11, 16), green, 0, 5.5, 0),
    part(box(33, 16, 21), green, 0, 17.5, 0),
    part(box(14, 9, 4), highlight, -7.2, 19.5, 9.8),
    part(box(14, 9, 4), highlight, 7.2, 19.5, 9.8),
    part(box(19, 9, 4), darkGreen, 0, 10.5, 8.2),
    part(box(36, 7, 17), darkGreen, 0, 25.5, -1.5)
  );

  const crearBrazo = lado => {
    const arm = new THREE.Group();
    arm.position.set(lado * 20.5, 22, 0);
    torso.add(arm);
    arm.add(
      part(sph(8.4, 7), green, 0, 0, 0),
      part(box(11.8, 17, 12.2), green, 0, -8.5, 0),
      part(box(8.5, 11, 5), highlight, lado * 2.4, -8.5, 5.2)
    );

    const elbow = new THREE.Group();
    elbow.position.set(0, -17, 0);
    arm.add(elbow);
    elbow.add(
      part(sph(6.8, 6), darkGreen, 0, 0, 0),
      part(box(12.2, 16, 12.6), darkGreen, 0, -8, 1.2)
    );

    elbow.add(
      part(box(13.2, 10.5, 13.5), green, 0, -19.5, 2.2),
      part(box(11.5, 3.2, 4), highlight, 0, -23.2, 8.2)
    );
    return {arm, elbow};
  };
  const bL = crearBrazo(-1);
  const bR = crearBrazo(1);

  const head = new THREE.Group();
  head.position.set(0, 28, 2.5);
  torso.add(head);
  head.add(
    part(box(14.5, 12.5, 14), green, 0, 6.2, 0),
    part(box(15.5, 3.5, 7), darkGreen, 0, 9.8, 5.2),
    part(box(10, 4.5, 4), highlight, 0, 12.6, 1.5)
  );
  const jaw = new THREE.Group();
  jaw.position.set(0, 2.2, 2.2);
  jaw.add(part(box(11.5, 4.8, 11.2), darkGreen, 0, -1.8, 1.2));
  head.add(jaw);
  head.add(
    glow(box(3.6, 2.2, 1.5), 0xd8ff66, -3.6, 6.8, 7.2),
    glow(box(3.6, 2.2, 1.5), 0xd8ff66, 3.6, 6.8, 7.2)
  );

  const lines = new THREE.Group();
  lines.visible = false;
  const matL = new THREE.MeshBasicMaterial({color: 0xd8ff66, transparent: true, opacity: 0.32, depthWrite: false});
  for(let i = 0; i < 8; i++){
    const a = (i / 8) * Math.PI * 2;
    const r = 24 + (i % 2) * 8;
    const ln = new THREE.Mesh(box(1.4, 72 + (i % 3) * 18, 1.4), matL);
    ln.position.set(Math.cos(a) * r, 85 + (i % 2) * 20, Math.sin(a) * r);
    lines.add(ln);
  }
  raiz.add(lines);

  out.userData = {
    h: 52,
    raiz, pelvis, torso, head, jaw,
    legL: pL.leg, legR: pR.leg, kneeL: pL.knee, kneeR: pR.knee,
    armL: bL.arm, armR: bR.arm, elbowL: bL.elbow, elbowR: bR.elbow,
    lines
  };
  return out;
}
