// =====================================================================
//  ENTIDAD: HEROBRINE (v2 — diseño enriquecido, aura glitch procedural,
//  ataque glitch con cubos, animaciones procedurales, vuelo 5 s)
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

window.ENTIDADES.herobrine = {
  nombre: 'Herobrine',
  alias: [
    'herobrine', 'hero brine', 'herobrin', 'steve maldito', 'herobrine mc'
  ],
  descripcion: '2600 HP, sin caminar; TP cada 2 s, vuela 5 s cada 7 s (inmune), ataque glitch 105 DMG/2s',
  tipo: 'unidad', hp: 2600, dmg: 0, rate: 2.0, rng: 320, spd: 0, r: 12,

  TP_CADA: 2.0,
  DIST_MIN_CUADRICULAS: 3,
  CICLO_VUELO: 7.0,
  DURACION_VUELO: 5.0,
  ALTURA_VUELO: 135,
  GLITCH_DANO: 105,

  build: buildHerobrine,

  init(e){
    e.cd = 1.2;
    e.tpCd = this.TP_CADA;
    e.flyCycle = this.CICLO_VUELO;
    e.flyTimer = 0;
    e.volador = false;
    e.castAnim = 0;
    e.glitchBurst = 0;
    e.glitchPhase = 0;
    e.auraParts = [];
    e.tpFlash = 0;

    crearAuraHerobrine(e);
    teletransportarHerobrine(e, true);
  },

  update(e, dt){
    const def = this;
    e.busy = true;
    e.moving = false;

    e.tpCd -= dt;
    if(e.tpCd <= 0 && !npc.dead){
      e.tpCd = def.TP_CADA;
      teletransportarHerobrine(e, false);
    }

    if(e.volador){
      e.flyTimer -= dt;
      const targetY = def.ALTURA_VUELO + Math.sin(e.t * 5) * 6;
      e.mesh.position.y += (targetY - e.mesh.position.y) * Math.min(1, dt * 8);
      if(e.flyTimer <= 0){
        e.volador = false;
        e.flyCycle = def.CICLO_VUELO;
        e.glitchBurst = Math.max(e.glitchBurst, 0.6);
        boom(e.x, e.mesh.position.y, e.z, 40, 0x7ef9ff, 0.45);
        ring(e.x, e.z, 46, 0x7ef9ff);
        log('⬇️ Herobrine desciende y vuelve a ser vulnerable.');
      }
    } else {
      e.mesh.position.y += (0 - e.mesh.position.y) * Math.min(1, dt * 10);
      e.flyCycle -= dt;
      if(e.flyCycle <= 0 && !npc.dead){
        e.volador = true;
        e.flyTimer = def.DURACION_VUELO;
        e.glitchBurst = Math.max(e.glitchBurst, 0.5);
        ring(e.x, e.z, 40, 0x7ef9ff);
        ring(e.x, e.z, 62, 0x7b3fe4);
        boom(e.x, 40, e.z, 45, 0xb37cff, 0.45);
        shake = Math.max(shake, 0.15);
        log('⬆️ ¡Herobrine alza el vuelo por 5 s (inmune)!');
      }
    }

    if(!npc.dead){
      e.rot = Math.atan2(npc.x - e.x, npc.z - e.z);
      if(e.cd <= 0){
        e.cd = def.rate;
        e.atk = 0.32;
        e.castAnim = 1.0;
        const yOrigen = e.volador ? e.mesh.position.y + 20 : 34;
        dispararGlitchHerobrine(e, e.x, yOrigen, e.z, npc.x, 56, npc.z);
        hurtNpc(def.GLITCH_DANO);
        e.glitchBurst = Math.max(e.glitchBurst, 0.55);
      }
    }

    animarHerobrine(e, dt);
    actualizarAuraHerobrine(e, dt);
  },

  info(e){
    if(e.volador) return 'VOLANDO (inmune) ' + Math.max(0, e.flyTimer).toFixed(1) + ' s';
    return 'TP en ' + Math.max(0, e.tpCd).toFixed(1) + ' s';
  }
};

// =====================================================================
//  TELETRANSPORTE (con rastro glitch)
// =====================================================================
function teletransportarHerobrine(e, silencioso){
  const def = window.ENTIDADES.herobrine;
  const tamCuadricula = (A * 2) / 12;
  const minDist = tamCuadricula * def.DIST_MIN_CUADRICULAS;
  let tx = e.x, tz = e.z;

  for(let i = 0; i < 20; i++){
    const candX = rnd(-A + 25, A - 25);
    const candZ = rnd(-A + 25, A - 25);
    if(Math.hypot(candX - npc.x, candZ - npc.z) >= minDist){
      tx = candX; tz = candZ;
      break;
    }
  }

  const yActual = e.volador ? e.mesh.position.y : 18;
  estelaGlitchHerobrine(e.x, yActual, e.z, 0.45, 12);
  boom(e.x, yActual, e.z, 24, 0x7b3fe4, 0.25);

  e.x = tx; e.z = tz;
  e.mesh.position.set(e.x, e.volador ? e.mesh.position.y : 0, e.z);
  e.tpFlash = 1;

  estelaGlitchHerobrine(e.x, e.volador ? e.mesh.position.y + 18 : 30, e.z, 0.5, 14);
  ring(e.x, e.z, 30, 0x00e5ff);
  ring(e.x, e.z, 46, 0x7b3fe4);

  if(!silencioso) log('👾 ¡Herobrine se teletransportó!');
}

function estelaGlitchHerobrine(x, y, z, life, count){
  const palette = [0x09090b, 0x7b3fe4, 0x00e676, 0x2979ff, 0xffffff];
  for(let i = 0; i < count; i++){
    const size = rnd(2.5, 6.5);
    const col = palette[Math.floor(rnd(0, palette.length))];
    const m = new THREE.Mesh(
      box(size, size, size),
      new THREE.MeshBasicMaterial({color: col, transparent: true, opacity: 0.95})
    );
    const ang = rnd(0, Math.PI * 2);
    const rad = rnd(0, 18);
    m.position.set(x + Math.cos(ang) * rad, y + rnd(-12, 22), z + Math.sin(ang) * rad);
    m.rotation.set(rnd(0, 3), rnd(0, 3), rnd(0, 3));
    const sp = rnd(-4, 4);
    addFx(m, life * rnd(0.7, 1.3), (mesh, p) => {
      mesh.rotation.x += 0.3 * sp;
      mesh.rotation.y += 0.25;
      const s = Math.max(0.02, 1 - p);
      mesh.scale.setScalar(s);
      if(Math.random() < 0.12) mesh.visible = !mesh.visible;
      mesh.material.opacity = 0.95 * (1 - p * 0.85);
    });
  }
}

// =====================================================================
//  ATAQUE GLITCH — cubos que se materializan, rotan y explotan
// =====================================================================
function dispararGlitchHerobrine(e, ax, ay, az, bx, by, bz){
  const palette = [0x09090b, 0x7b3fe4, 0x00e676, 0x2979ff, 0xffffff];

  beam(ax, ay, az, bx, by, bz, 0x7b3fe4, 5.5, 0.24);
  beam(ax, ay, az, bx, by, bz, 0xd7c4ff, 1.8, 0.2);

  const N = 14;
  for(let i = 0; i < N; i++){
    const t = (i + rnd(0.2, 0.9)) / N;
    const spread = 6 + t * 14;
    const gx = ax + (bx - ax) * t + rnd(-spread, spread);
    const gy = ay + (by - ay) * t + rnd(-spread, spread);
    const gz = az + (bz - az) * t + rnd(-spread, spread);
    const col = palette[i % palette.length];
    const size = rnd(3.5, 8.5);
    const m = new THREE.Mesh(
      box(size, size, size),
      new THREE.MeshBasicMaterial({color: col, transparent: true, opacity: 0.95})
    );
    m.position.set(gx, gy, gz);
    m.rotation.set(rnd(0, 3), rnd(0, 3), rnd(0, 3));
    const rx = rnd(-4, 4), ry = rnd(-4, 4);
    const delay = t * 0.16;
    const life = 0.32;
    addFx(m, life + delay, (mesh, p) => {
      const local = Math.max(0, p - delay / (life + delay));
      const q = Math.min(1, local * (life + delay) / life);
      if(q <= 0) { mesh.visible = false; return; }
      mesh.visible = Math.random() > 0.1;
      mesh.rotation.x += rx * 0.04;
      mesh.rotation.y += ry * 0.04;
      const s = Math.max(0.05, 1 - q * q);
      mesh.scale.setScalar(s);
      mesh.material.opacity = 0.95 * (1 - q * 0.9);
    });
  }

  boom(bx, by, bz, 34, 0x00e676, 0.3);
  boom(bx, by, bz, 20, 0x7b3fe4, 0.22);
  estelaGlitchHerobrine(bx, by, bz, 0.4, 10);
  ring(bx, bz, 30, 0xb37cff);

  if(e) e.glitchBurst = Math.max(e.glitchBurst, 0.4);
}

// =====================================================================
//  AURA GLITCH PROCEDURAL
// =====================================================================
function crearAuraHerobrine(e){
  const palette = [0x09090b, 0x7b3fe4, 0x00e676, 0x2979ff];
  const N = 12;
  e.auraParts = [];

  for(let i = 0; i < N; i++){
    const size = rnd(1.4, 2.6);
    const col = palette[i % palette.length];
    const m = new THREE.Mesh(
      box(size, size, size),
      new THREE.MeshBasicMaterial({color: col, transparent: true, opacity: 0.85})
    );
    const orbit = {
      mesh: m,
      ang: (i / N) * Math.PI * 2 + rnd(-0.2, 0.2),
      rad: rnd(8, 14),
      height: rnd(10, 46),
      speed: rnd(1.4, 2.6) * (Math.random() < 0.5 ? 1 : -1),
      bobPhase: rnd(0, Math.PI * 2),
      bobAmp: rnd(1.5, 3.5),
      flickerPhase: rnd(0, Math.PI * 2),
      flickerSpeed: rnd(3, 7)
    };
    e.auraParts.push(orbit);
    if(e.mesh) e.mesh.add(m);
  }
}

function actualizarAuraHerobrine(e, dt){
  if(!e.auraParts || !e.auraParts.length) return;
  const energy = 0.6 + (e.volador ? 0.5 : 0) + (e.castAnim || 0) * 0.8 + (e.glitchBurst || 0) * 0.9;

  for(const p of e.auraParts){
    p.ang += dt * p.speed * (0.7 + energy * 0.6);
    const y = p.height + Math.sin(e.t * 2.4 + p.bobPhase) * p.bobAmp;
    const rad = p.rad + Math.sin(e.t * 1.8 + p.bobPhase) * 1.8;
    p.mesh.position.set(
      Math.cos(p.ang) * rad,
      y,
      Math.sin(p.ang) * rad
    );
    p.mesh.rotation.x += dt * 2.4;
    p.mesh.rotation.y += dt * 3.1;
    const flick = Math.sin(e.t * p.flickerSpeed + p.flickerPhase);
    const scale = 0.75 + energy * 0.55 + flick * 0.25;
    p.mesh.scale.setScalar(Math.max(0.1, scale));
    p.mesh.visible = (flick > -0.7) || (e.glitchBurst > 0.2);
    p.mesh.material.opacity = 0.55 + energy * 0.35;
  }
  if(e.glitchBurst > 0) e.glitchBurst = Math.max(0, e.glitchBurst - dt * 1.4);
}

// =====================================================================
//  ANIMACIÓN PROCEDURAL DE HEROBRINE
// =====================================================================
function animarHerobrine(e, dt){
  const ud = e.mesh.userData;
  if(!ud) return;
  const k = Math.min(1, dt * 10);

  if(e.castAnim > 0) e.castAnim = Math.max(0, e.castAnim - dt * 2.2);
  if(e.tpFlash > 0) e.tpFlash = Math.max(0, e.tpFlash - dt * 4);

  const t = e.t;
  const hovering = e.volador ? 1 : 0;
  const casting = Math.sin((1 - e.castAnim) * Math.PI);
  const tpFlash = e.tpFlash;

  const bob = Math.sin(t * 2.4) * 1.0 + Math.sin(t * 3.7 + 1.2) * 0.5;
  const hoverBob = hovering * Math.sin(t * 4.5) * 2.5;
  if(ud.raiz){
    ud.raiz.position.y = bob + hoverBob;
    ud.raiz.rotation.x += ((hovering * -0.15) - ud.raiz.rotation.x) * k;
    ud.raiz.rotation.z += (Math.sin(t * 1.8) * 0.04 - ud.raiz.rotation.z) * k;
  }

  if(ud.head){
    const lookYaw = clamp(Math.atan2(npc.x - e.x, npc.z - e.z) - e.rot, -0.6, 0.6);
    ud.head.rotation.y += (lookYaw * 0.6 - ud.head.rotation.y) * Math.min(1, dt * 7);
    const tic = (Math.random() < 0.02) ? rnd(-0.12, 0.12) : 0;
    ud.head.rotation.z += (tic + Math.sin(t * 2.1) * 0.03 - ud.head.rotation.z) * k;
    ud.head.rotation.x += (Math.sin(t * 1.6) * 0.04 - ud.head.rotation.x) * k;
  }

  if(ud.armL && ud.armR){
    const idleL = -0.18 + Math.sin(t * 1.8) * 0.05;
    const idleR = -0.18 + Math.sin(t * 1.8 + 1) * 0.05;
    const castL = -1.6 - casting * 0.4;
    const castR = -1.6 - casting * 0.4;
    const hoverL = -0.6 - hovering * 0.5;
    const hoverR = -0.6 - hovering * 0.5;

    const targetL = casting > 0.05 ? castL : (hovering ? hoverL : idleL);
    const targetR = casting > 0.05 ? castR : (hovering ? hoverR : idleR);

    ud.armL.rotation.x += (targetL - ud.armL.rotation.x) * k;
    ud.armR.rotation.x += (targetR - ud.armR.rotation.x) * k;

    ud.armL.rotation.z += ((hovering * 0.35) - ud.armL.rotation.z) * k;
    ud.armR.rotation.z += ((-hovering * 0.35) - ud.armR.rotation.z) * k;
  }

  if(ud.legL && ud.legR){
    ud.legL.rotation.x += ((hovering * 0.15) - ud.legL.rotation.x) * k;
    ud.legR.rotation.x += ((hovering * -0.15) - ud.legR.rotation.x) * k;
  }

  if(ud.eyes){
    const pulse = 1.2 + Math.sin(t * 6) * 0.3
      + (e.castAnim * 1.5)
      + (hovering * 1.0)
      + (e.glitchBurst || 0) * 1.5
      + tpFlash * 2.0;
    for(const eye of ud.eyes){
      eye.material.emissiveIntensity = pulse;
      const flick = pulse > 2.2 ? (Math.random() > 0.15 ? 1 : 0.3) : 1;
      eye.scale.setScalar(flick);
    }
  }

  if(ud.torso){
    ud.torso.rotation.x += ((casting * 0.15) - ud.torso.rotation.x) * k;
  }

  const glitchAmt = Math.max(e.castAnim, e.glitchBurst || 0, tpFlash * 0.8);
  if(glitchAmt > 0.05 && ud.raiz){
    ud.raiz.position.x = rnd(-1, 1) * glitchAmt * 2.5;
    ud.raiz.position.z = rnd(-1, 1) * glitchAmt * 2.5;
  } else if(ud.raiz){
    ud.raiz.position.x *= 0.7;
    ud.raiz.position.z *= 0.7;
  }
}

// =====================================================================
//  MODELO HEROBRINE (diseño corregido: brazos en hombros, torso visible)
// =====================================================================
function buildHerobrine(){
  const g = new THREE.Group();
  const raiz = new THREE.Group();
  g.add(raiz);

  const skin = 0xd9a077, skinHi = 0xedb98a;
  const hair = 0x3b2416;
  const shirt = 0x29b6f6, shirtDark = 0x0288d1, shirtHi = 0x81d4fa;
  const pants = 0x1e40af, pantsDark = 0x172c7c, shoe = 0x3a3a3a;

  // ---- Piernas con zapatos ----
  const crearPierna = x => {
    const leg = new THREE.Group();
    leg.position.set(x, 14, 0);
    leg.add(part(box(5.5, 12, 5.5), pants, 0, -6, 0));
    leg.add(part(box(5.6, 1.4, 5.6), pantsDark, 0, -11.5, 0));
    leg.add(part(box(5.8, 3, 6.5), shoe, 0, -13.7, 0.6));
    raiz.add(leg);
    return leg;
  };
  const legL = crearPierna(-3);
  const legR = crearPierna(3);

  // ---- Torso ----
  const torso = new THREE.Group();
  torso.position.set(0, 14, 0);
  raiz.add(torso);

  // Camisa celeste (llega hasta y=13 dentro del torso → 27 total)
  torso.add(part(box(12, 14, 6.5), shirt, 0, 7, 0));
  torso.add(part(box(12, 1.2, 6.6), shirtHi, 0, 13.4, 0));
  torso.add(part(box(1.8, 1.6, 6.7), shirtDark, 0, 13.0, 0));
  torso.add(part(box(12.2, 1.2, 6.7), 0x111111, 0, 0.5, 0));
  torso.add(glow(box(1.6, 1.2, 0.8), 0xcccccc, 0, 0.5, 3.4));

  // ---- Brazos: pivote en el hombro (y=12.5 en coords de torso = 26.5 mundo) ----
  // Los bloques descienden desde el pivote: manga → antebrazo → mano
  const crearBrazo = x => {
    const arm = new THREE.Group();
    arm.position.set(x, 12.5, 0);
    // Manga (hombro→codo): 5 de alto, centrada en y=-2.5 → ocupa 0..-5
    arm.add(part(box(5, 5, 5.5), shirt, 0, -2.5, 0));
    // Dobladillo de la manga (línea oscura)
    arm.add(part(box(5.1, 0.8, 5.6), shirtDark, 0, -5.0, 0));
    // Antebrazo de piel: 5.5 de alto, centrado en y=-8 → ocupa -5.2..-10.7
    arm.add(part(box(4.5, 5.5, 5.2), skin, 0, -7.9, 0));
    // Mano ligeramente más clara: 1.6 de alto, centrada en y=-11.2 → ocupa -10.4..-12
    arm.add(part(box(4.7, 1.6, 5.4), skinHi, 0, -11.2, 0));
    torso.add(arm);
    return arm;
  };
  const armL = crearBrazo(-8.6);
  const armR = crearBrazo(8.6);

  // ---- Cabeza (arriba del torso, sin solaparse con los hombros) ----
  const head = new THREE.Group();
  head.position.set(0, 19.5, 0); // 19.5 + 14 = 33.5 mundo
  torso.add(head);

  head.add(part(box(11, 11, 11), skin, 0, 0, 0));
  head.add(part(box(11.6, 3.8, 11.6), hair, 0, 4.2, 0));
  head.add(part(box(11.8, 1.2, 11.8), hair, 0, 6.2, 0));
  head.add(part(box(11.6, 6.5, 4), hair, 0, 1.5, -4.2));
  head.add(part(box(1.2, 3.5, 5.5), hair, -5.9, 0.5, -1.5));
  head.add(part(box(1.2, 3.5, 5.5), hair, 5.9, 0.5, -1.5));

  head.add(part(box(3.8, 0.6, 0.6), hair, -2.6, 2.2, 5.6));
  head.add(part(box(3.8, 0.6, 0.6), hair, 2.6, 2.2, 5.6));

  const eyeL = glow(box(2.8, 1.8, 1.0), 0xffffff, -2.6, 0.8, 5.7);
  const eyeR = glow(box(2.8, 1.8, 1.0), 0xffffff, 2.6, 0.8, 5.7);
  head.add(eyeL, eyeR);

  head.add(part(box(1.8, 2.2, 1.2), 0xc98e63, 0, -1.0, 5.9));
  head.add(part(box(4.0, 1.2, 0.8), 0x111111, 0, -3.4, 5.6));
  head.add(part(box(1.2, 1.6, 0.8), 0x111111, -2.6, -3.8, 5.6));
  head.add(part(box(1.2, 1.6, 0.8), 0x111111, 2.6, -3.8, 5.6));

  if(typeof THREE.PointLight === 'function'){
    const eyeLight = new THREE.PointLight(0xffffff, 0.6, 30);
    eyeLight.position.set(0, 0.8, 6);
    head.add(eyeLight);
  }

  g.userData = {
    h: 48,
    raiz, torso, head,
    armL, armR, legL, legR,
    eyes: [eyeL, eyeR]
  };
  return g;
}