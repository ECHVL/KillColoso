// =====================================================================
//  ENTIDAD: TANQUE (v3 — diseño detallado, ensamblaje procedural de 2 s,
//  torreta+cañón animados, retroceso, explosión detallada, 70 DMG)
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

const TN_TURRET_SPEED = 3.0;
const TN_BARREL_LEN   = 26;
const TN_RECOIL_T     = 0.28;
const TN_RECOIL_DIST  = 5.5;
const TN_ASSEMBLY_T   = 2.0;      // duración de la animación de ensamblaje

window.ENTIDADES.tanque = {
  nombre: 'Tanque',
  alias: [
    'tanque', 'tank', 'tanque de guerra', 'blindado',
    'carro de combate', 'panzer', 'artilleria', 'tanqueta'
  ],
  descripcion: 'vehículo blindado lento con cañón a distancia (1500 HP, 70 DMG cada 1.5 s)',
  tipo: 'unidad', hp: 1500, dmg: 70, rate: 1.5, rng: 165, spd: 14, r: 20,
  build: buildTanque,

  init(e){
    e.cd = 1.5;
    e.recoilT = 0;
    e.muzzleT = 0;
    e.turretYaw = 0;
    e.hullPitch = 0;
    e.hullRoll = 0;
    e.trackOffset = 0;
    e.wheelSpin = 0;
    e.lx = e.x;
    e.lz = e.z;
    e.velPrev = 0;

    // ---- Ensamblaje de 2 s ----
    e.estado = 'ensamblando';
    e.invulnerable = true;
    e.ignoradoPorColoso = true;
    e.spd = 0;
    e.busy = true;
    e.te = 0;
    e.ensamblajeFase = 0;      // 0 = explosión inversa, 1 = settling
    e.rot = Math.atan2(npc.x - e.x, npc.z - e.z);

    if(e.lab) e.lab.visible = false;

    // Preparamos las piezas con sus posiciones "explosionadas"
    prepararEnsamblajeTanque(e);

    // Aviso visual/sonoro del inicio
    ring(e.x, e.z, 60, 0xffb74d);
    boom(e.x, 8, e.z, 26, 0xffd27a, 0.3);
    shake = Math.max(shake, 0.12);
    log('🔧 Tanque invocado — ensamblándose (2 s, inmune)...');
  },

  update(e, dt){
    const def = this;
    const ud = e.mesh.userData;
    if(!ud) return;

    // ---- FASE DE ENSAMBLAJE ----
    if(e.estado === 'ensamblando'){
      e.busy = true;
      e.spd = 0;
      e.invulnerable = true;
      e.ignoradoPorColoso = true;
      e.te += dt;
      if(e.lab) e.lab.visible = false;

      // Animación procedural de ensamblaje
      actualizarEnsamblajeTanque(e, dt);

      if(e.te >= TN_ASSEMBLY_T){
        // Fin de la animación: pasamos a modo normal
        finalizarEnsamblajeTanque(e);
        e.estado = 'normal';
        e.invulnerable = false;
        e.ignoradoPorColoso = false;
        e.spd = def.spd;
        e.busy = false;
        e.te = 0;
        if(e.lab) e.lab.visible = true;
        e.cd = 0.3;

        // Efecto de "click" final de piezas encajando
        ring(e.x, e.z, 46, 0xffb74d);
        boom(e.x, 10, e.z, 20, 0xfff2b0, 0.3);
        shake = Math.max(shake, 0.18);
        log('✅ ¡Tanque ensamblado!');
      }
      return;
    }

    // ---- MODO NORMAL ----
    const dx = npc.x - e.x, dz = npc.z - e.z;
    const d = Math.hypot(dx, dz) || 1;

    e.rot = Math.atan2(dx, dz);

    if(ud.turret){
      const worldYaw = Math.atan2(dx, dz);
      let rel = worldYaw - e.rot;
      while(rel > Math.PI) rel -= Math.PI * 2;
      while(rel < -Math.PI) rel += Math.PI * 2;
      const step = clamp(rel - e.turretYaw, -TN_TURRET_SPEED * dt, TN_TURRET_SPEED * dt);
      e.turretYaw += step;
      e.turretYaw = clamp(e.turretYaw, -Math.PI * 0.85, Math.PI * 0.85);
      ud.turret.rotation.y = e.turretYaw;

      const pitchTarget = clamp((d - 60) / 260, -0.15, 0.32) * -1;
      if(ud.cannonGroup){
        ud.cannonGroup.rotation.x += (pitchTarget - ud.cannonGroup.rotation.x) * Math.min(1, dt * 4);
      }
    }

    if(!npc.dead && d <= def.rng + 36){
      e.busy = true;
      if(e.cd <= 0){
        e.cd = def.rate;
        e.atk = 0.25;
        e.recoilT = 1.0;
        e.muzzleT = 1.0;

        const yawWorld = e.rot + e.turretYaw;
        const pitch = ud.cannonGroup ? ud.cannonGroup.rotation.x : 0;
        const mx = e.x + Math.sin(yawWorld) * Math.cos(pitch) * TN_BARREL_LEN;
        const mz = e.z + Math.cos(yawWorld) * Math.cos(pitch) * TN_BARREL_LEN;
        const my = 16 + Math.sin(pitch) * TN_BARREL_LEN * -1;

        boom(mx, my, mz, 14, 0xffd27a, 0.18);
        ring(mx, mz, 16, 0xffb74d);

        beam(mx, my, mz, npc.x, 48, npc.z, 0xff9800, 3.4, 0.24);
        beam(mx, my, mz, npc.x, 48, npc.z, 0xfff4c2, 1.2, 0.20);

        tnEstelaProyectil(mx, my, mz, npc.x, 48, npc.z);
        tnExplosionImpacto(npc.x, 48, npc.z);

        shake = Math.max(shake, 0.28);
        hurtNpc(def.dmg);
      }
    }

    tnAnimar(e, ud, dt);
  },

  info(e){
    if(e.estado === 'ensamblando'){
      return 'ensamblando (' + Math.max(0, TN_ASSEMBLY_T - e.te).toFixed(1) + ' s)';
    }
    return 'cañón listo en ' + Math.max(0, e.cd).toFixed(1) + ' s';
  }
};

// =====================================================================
//  ENSAMBLAJE PROCEDURAL (Reverse Explosion + Exploded View + Assembly)
// =====================================================================
function prepararEnsamblajeTanque(e){
  const ud = e.mesh.userData;
  if(!ud) return;

  // Lista de piezas animables: cada grupo/bloque relevante con:
  // - posInicial: offset "explosionado" respecto a su posición final
  // - rotInicial: rotación extra inicial
  // - delay: pequeño desfase para que no lleguen todas a la vez
  // - tiempoLlegada: cuándo termina su interpolación (0..1)
  e.piezasEnsamblaje = [];

  // Capturamos las posiciones "finales" (current) de las piezas importantes
  const agregar = (obj, off, rotOff, delay, dur) => {
    if(!obj) return;
    e.piezasEnsamblaje.push({
      obj,
      posFinal: obj.position.clone(),
      rotFinal: {x: obj.rotation.x, y: obj.rotation.y, z: obj.rotation.z},
      offsetInicial: off,        // vector THREE.Vector3
      rotInicial: rotOff,        // {x,y,z}
      delay: delay || 0,
      dur: dur || 0.75,
      visible: true
    });
  };

  // Piezas del chasis/hull: las sacamos radialmente hacia afuera
  if(ud.chassis){
    // Chasis principal: se eleva desde el suelo
    agregar(ud.chassis, new THREE.Vector3(0, -50, 0), {x: 0, y: Math.PI * 0.6, z: 0}, 0, 0.9);
  }
  if(ud.hull){
    agregar(ud.hull, new THREE.Vector3(0, -14, 0), {x: 0, y: 0, z: 0}, 0.05, 0.85);
  }

  // Orugas: salen hacia los lados y hacia atrás
  const orugas = [];
  if(ud.chassis) ud.chassis.children.forEach(c => orugas.push(c));
  // La primera y segunda pieza del chassis suelen ser las orugas
  // (creadas con crearOruga antes de hull)
  if(orugas[0]) agregar(orugas[0], new THREE.Vector3(-30, 10, -10), {x: 0, y: 0, z: -0.4}, 0.15, 0.85);
  if(orugas[1]) agregar(orugas[1], new THREE.Vector3(30, 10, -10), {x: 0, y: 0, z: 0.4}, 0.15, 0.85);

  // Torreta: cae desde arriba con giro
  if(ud.turret){
    agregar(ud.turret, new THREE.Vector3(0, 60, 0), {x: 0, y: Math.PI, z: 0}, 0.3, 0.85);
  }

  // Cañón: viene desde el frente (lejos, hacia +Z del cuerpo)
  if(ud.cannonGroup){
    agregar(ud.cannonGroup, new THREE.Vector3(0, 8, 40), {x: -0.5, y: 0, z: 0}, 0.45, 0.8);
  }

  // Flash del muzzle: aparece al final
  if(ud.muzzleFlash){
    ud.muzzleFlash.visible = false;
  }

  // Antena: brota hacia arriba más tarde
  if(ud.antenna){
    agregar(ud.antenna, new THREE.Vector3(0, 18, 0), {x: 0, y: 0, z: 0.5}, 0.55, 0.7);
  }

  // Ruedas: giran mucho al inicio y se asientan
  // (solo como referencia; la animación de ruedas ya se aplica por wheelSpin)
  e.ensamblajeTiempo = 0;

  // Aplicar posiciones iniciales a todas las piezas
  for(const p of e.piezasEnsamblaje){
    p.obj.position.copy(p.posFinal).add(p.offsetInicial);
    p.obj.rotation.x = p.rotFinal.x + p.rotInicial.x;
    p.obj.rotation.y = p.rotFinal.y + p.rotInicial.y;
    p.obj.rotation.z = p.rotFinal.z + p.rotInicial.z;
  }
}

function actualizarEnsamblajeTanque(e, dt){
  const ud = e.mesh.userData;
  e.ensamblajeTiempo = e.te / TN_ASSEMBLY_T;

  // Fase 0: todas las piezas llegan a su sitio (0..0.85)
  // Fase 1: "click" final, micro-overshoot y asentamiento (0.85..1)
  const prog = clamp(e.te / (TN_ASSEMBLY_T * 0.85), 0, 1);
  const faseFinal = clamp((e.te - TN_ASSEMBLY_T * 0.82) / (TN_ASSEMBLY_T * 0.18), 0, 1);

  // Recorremos todas las piezas
  for(const p of e.piezasEnsamblaje){
    // Progreso local de esta pieza
    const localRaw = (prog - p.delay) / p.dur;
    const local = clamp(localRaw, 0, 1);
    // Ease-out-back con un ligero overshoot para "click" al encajar
    const ease = easeOutBack(local);

    // Posición: interpola de final + offset → final
    p.obj.position.x = p.posFinal.x + p.offsetInicial.x * (1 - ease);
    p.obj.position.y = p.posFinal.y + p.offsetInicial.y * (1 - ease);
    p.obj.position.z = p.posFinal.z + p.offsetInicial.z * (1 - ease);

    // Rotación: misma interpolación
    p.obj.rotation.x = p.rotFinal.x + p.rotInicial.x * (1 - ease);
    p.obj.rotation.y = p.rotFinal.y + p.rotInicial.y * (1 - ease);
    p.obj.rotation.z = p.rotFinal.z + p.rotInicial.z * (1 - ease);
  }

  // Micro "settle" final: el chasis rebota un poco y se asienta
  if(ud.chassis && faseFinal > 0){
    const bounce = Math.sin(faseFinal * Math.PI) * 2.5;
    ud.chassis.position.y = bounce;
  }

  // Chispas y partes volando durante la explosión inversa (primeros ~0.6 s)
  if(e.te < 0.7 && Math.random() < dt * 24){
    const ang = rnd(0, Math.PI * 2);
    const rad = rnd(10, 22);
    const col = Math.random() < 0.5 ? 0xffd27a : 0xff8a50;
    const sz = rnd(1.0, 2.2);
    const m = new THREE.Mesh(
      box(sz, sz, sz),
      new THREE.MeshBasicMaterial({color: col, transparent: true, opacity: 0.9})
    );
    m.position.set(e.x + Math.cos(ang) * rad, rnd(2, 14), e.z + Math.sin(ang) * rad);
    const vx = Math.cos(ang) * rnd(6, 14);
    const vz = Math.sin(ang) * rnd(6, 14);
    const vy = rnd(4, 10);
    addFx(m, 0.5, (mesh, pp) => {
      mesh.position.x += vx * 0.016;
      mesh.position.y += vy * 0.016;
      mesh.position.z += vz * 0.016;
      mesh.rotation.x += 0.15;
      mesh.rotation.y += 0.12;
      mesh.material.opacity = 0.9 * (1 - pp);
    });
  }

  // Anillo de "reconstrucción" que se cierra conforme llega a su fin
  if(e.te < TN_ASSEMBLY_T * 0.9 && Math.random() < dt * 12){
    // Pulso ocasional
    if(Math.random() < 0.35){
      ring(e.x, e.z, 20 + e.te * 30, 0xffb74d);
    }
  }

  // "Explosión inversa": un flash grande al inicio (los primeros 0.25 s)
  if(e.te < 0.25 && !e.flashInicialHecho){
    e.flashInicialHecho = true;
    boom(e.x, 8, e.z, 40, 0xfff2b0, 0.35);
    boom(e.x, 8, e.z, 30, 0xff8a50, 0.45);
    shake = Math.max(shake, 0.25);
  }
}

function finalizarEnsamblajeTanque(e){
  const ud = e.mesh.userData;
  if(!ud) return;

  // Asegurar posiciones finales exactas (por si acaso el último frame dejó residuo)
  for(const p of e.piezasEnsamblaje){
    p.obj.position.copy(p.posFinal);
    p.obj.rotation.x = p.rotFinal.x;
    p.obj.rotation.y = p.rotFinal.y;
    p.obj.rotation.z = p.rotFinal.z;
  }
  if(ud.chassis) ud.chassis.position.y = 0;

  // Inicializar estado de combate
  e.turretYaw = 0;
  if(ud.turret) ud.turret.rotation.y = 0;
  if(ud.cannonGroup) ud.cannonGroup.rotation.x = 0;
  e.recoilT = 0;
  e.muzzleT = 0;
  if(ud.muzzleFlash) ud.muzzleFlash.visible = false;

  // Limpiar referencias de ensamblaje
  e.piezasEnsamblaje = null;
  e.flashInicialHecho = false;
}

function easeOutBack(t){
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

// =====================================================================
//  EFECTOS DEL TANQUE (combate normal)
// =====================================================================
function tnEstelaProyectil(ax, ay, az, bx, by, bz){
  const N = 6;
  for(let i = 0; i < N; i++){
    const t = (i + 0.5) / N;
    const x = ax + (bx - ax) * t;
    const y = ay + (by - ay) * t;
    const z = az + (bz - az) * t;
    const m = new THREE.Mesh(
      box(1.8, 1.8, 1.8),
      new THREE.MeshBasicMaterial({color: i % 2 === 0 ? 0xffe082 : 0xff8a50, transparent: true, opacity: 0.95})
    );
    m.position.set(x + rnd(-1.2, 1.2), y + rnd(-1.2, 1.2), z + rnd(-1.2, 1.2));
    const delay = t * 0.1;
    addFx(m, 0.26 + delay, (mesh, p) => {
      const q = clamp((p * (0.26 + delay) - delay) / 0.26, 0, 1);
      if(q <= 0) { mesh.visible = false; return; }
      mesh.scale.setScalar(1 - q * 0.85);
      mesh.material.opacity = 0.95 * (1 - q);
    });
  }
}

function tnExplosionImpacto(x, y, z){
  boom(x, y, z, 42, 0xfff2b0, 0.32);
  boom(x, y, z, 28, 0xff9800, 0.42);
  boom(x, y, z, 46, 0xff5722, 0.52);

  ring(x, z, 54, 0xffb74d);
  ring(x, z, 34, 0xffe082);

  const palette = [0xfff59d, 0xffb74d, 0xff7043, 0xff5722, 0xffffff];
  for(let i = 0; i < 14; i++){
    const s = rnd(1.4, 3.2);
    const col = palette[i % palette.length];
    const m = new THREE.Mesh(
      box(s, s, s),
      new THREE.MeshBasicMaterial({color: col, transparent: true, opacity: 0.95})
    );
    const ang = rnd(0, Math.PI * 2);
    const elv = rnd(0.4, 1.4);
    const sp = rnd(22, 52);
    m.position.set(x + Math.cos(ang) * 4, y, z + Math.sin(ang) * 4);
    m.rotation.set(rnd(0, 3), rnd(0, 3), rnd(0, 3));
    const vx = Math.cos(ang) * sp * Math.cos(elv);
    const vy = Math.sin(elv) * sp;
    const vz = Math.sin(ang) * sp * Math.cos(elv);
    const life = rnd(0.45, 0.75);
    let lastT = 0;
    addFx(m, life, (mesh, p) => {
      const t = p * life;
      const dt = Math.max(0, t - lastT);
      lastT = t;
      mesh.position.x += vx * dt;
      mesh.position.z += vz * dt;
      mesh.position.y += vy * dt;
      mesh.position.y -= 30 * dt * (t + 0.2);
      mesh.rotation.x += dt * 12;
      mesh.rotation.y += dt * 9;
      const q = 1 - p;
      mesh.scale.setScalar(Math.max(0.05, q));
      mesh.material.opacity = 0.95 * q;
    });
  }

  for(let i = 0; i < 5; i++){
    const m = new THREE.Mesh(
      sph(rnd(3, 5), 6),
      new THREE.MeshBasicMaterial({color: 0x333333, transparent: true, opacity: 0.55, depthWrite: false})
    );
    const ang = rnd(0, Math.PI * 2);
    const rad = rnd(4, 12);
    m.position.set(x + Math.cos(ang) * rad, y + rnd(-6, 6), z + Math.sin(ang) * rad);
    const life = rnd(0.5, 0.85);
    addFx(m, life, (mesh, p) => {
      mesh.position.y += p * 22 * 0.016;
      mesh.scale.setScalar(1 + p * 2.2);
      mesh.material.opacity = 0.55 * (1 - p) * (1 - p);
    });
  }
}

// =====================================================================
//  ANIMACIÓN PROCEDURAL DEL TANQUE (combate normal)
// =====================================================================
function tnAnimar(e, ud, dt){
  const k = Math.min(1, dt * 10);

  if(e.recoilT > 0) e.recoilT = Math.max(0, e.recoilT - dt / TN_RECOIL_T);
  if(e.muzzleT > 0) e.muzzleT = Math.max(0, e.muzzleT - dt * 5);

  const recoil = e.recoilT > 0 ? Math.sin((1 - e.recoilT) * Math.PI) : 0;

  if(ud.cannonGroup){
    ud.cannonGroup.position.z = -recoil * TN_RECOIL_DIST;
  }
  if(ud.muzzleFlash){
    ud.muzzleFlash.visible = e.muzzleT > 0.05;
    ud.muzzleFlash.scale.setScalar(0.7 + e.muzzleT * 1.8);
    ud.muzzleFlash.material.opacity = e.muzzleT;
  }

  const vel = Math.hypot(e.x - e.lx, e.z - e.lz) / Math.max(dt, 1e-3);
  e.lx = e.x; e.lz = e.z;
  const movAmt = clamp(vel / Math.max(1, e.spd), 0, 1);

  e.trackOffset += vel * dt * 0.02;
  e.wheelSpin += vel * dt * 0.12;

  const terrainNoise = movAmt * (Math.sin(e.t * 11) * 0.02 + Math.sin(e.t * 13.7) * 0.015);
  e.hullPitch += (terrainNoise - e.hullPitch) * k;
  e.hullRoll  += (terrainNoise * 1.2 - e.hullRoll) * k;

  if(ud.chassis){
    ud.chassis.rotation.x = e.hullPitch;
    ud.chassis.rotation.z = e.hullRoll;
    ud.chassis.position.z = -recoil * 2.5;
  }

  if(ud.wheels){
    for(const w of ud.wheels){
      w.rotation.x = e.wheelSpin;
    }
  }

  if(ud.turret && !npc.dead){
    ud.turret.position.y = 11.5 + Math.sin(e.t * 1.6) * 0.15;
  }

  if(ud.antenna){
    ud.antenna.rotation.z = Math.sin(e.t * 3.2) * 0.12 + recoil * 0.35;
    ud.antenna.rotation.x = Math.sin(e.t * 2.4) * 0.06;
  }
}

// =====================================================================
//  MODELO DEL TANQUE (detallado, mismas dimensiones totales ~28×42×14)
// =====================================================================
function buildTanque(){
  const g = new THREE.Group();
  const chassis = new THREE.Group();
  g.add(chassis);

  const verdeOscuro = 0x3a4a2c;
  const verdeBase   = 0x4d5d3a;
  const verdeMedio  = 0x5c6e45;
  const verdeClaro  = 0x6b7f52;
  const metalOscuro = 0x2b3026;
  const metalGris   = 0x373d32;
  const acero       = 0x4a5044;

  const crearOruga = xSide => {
    const og = new THREE.Group();
    og.position.set(xSide * 15, 0, 0);

    og.add(part(box(6.5, 13, 44), metalOscuro, 0, 6.5, 0));
    og.add(part(box(6.7, 1.4, 44), metalGris, 0, 13.0, 0));
    const faldon = part(box(1.2, 9, 40), verdeOscuro, xSide > 0 ? 3.4 : -3.4, 7.5, 0);
    og.add(faldon);

    const ruedas = [];
    for(let i = 0; i < 5; i++){
      const zPos = -16 + i * 8;
      const r = part(cyl(3.2, 3.2, 4.6, 10), metalGris, xSide * 1.8, 4.5, zPos);
      r.rotation.z = Math.PI / 2;
      og.add(r);
      const hub = part(cyl(1.4, 1.4, 5.0, 8), acero, xSide * 1.8, 4.5, zPos);
      hub.rotation.z = Math.PI / 2;
      og.add(hub);
      ruedas.push(r);
    }
    const sprocketF = part(cyl(3.8, 3.8, 5.0, 8), verdeOscuro, xSide * 1.8, 7.5, 20);
    sprocketF.rotation.z = Math.PI / 2;
    og.add(sprocketF);
    const sprocketR = part(cyl(3.8, 3.8, 5.0, 8), verdeOscuro, xSide * 1.8, 7.5, -20);
    sprocketR.rotation.z = Math.PI / 2;
    og.add(sprocketR);

    chassis.add(og);
    return { group: og, wheels: ruedas };
  };

  const orugaL = crearOruga(-1);
  const orugaR = crearOruga(1);
  const allWheels = [...orugaL.wheels, ...orugaR.wheels];

  const hull = new THREE.Group();
  chassis.add(hull);

  hull.add(part(box(26, 8, 40), verdeBase, 0, 7, 0));

  const glacis = part(box(24, 2.2, 10), verdeMedio, 0, 10.5, 18);
  glacis.rotation.x = -0.55;
  hull.add(glacis);
  const trasera = part(box(24, 2.2, 9), verdeMedio, 0, 10.2, -18);
  trasera.rotation.x = 0.45;
  hull.add(trasera);

  hull.add(part(box(1.6, 5, 30), verdeClaro, -12.6, 8, 0));
  hull.add(part(box(1.6, 5, 30), verdeClaro, 12.6, 8, 0));

  hull.add(part(box(5, 1.2, 36), verdeOscuro, -15.5, 12.5, 0));
  hull.add(part(box(5, 1.2, 36), verdeOscuro, 15.5, 12.5, 0));

  hull.add(part(box(22, 3.5, 8), verdeMedio, 0, 12, -14));
  for(let i = 0; i < 5; i++){
    const rej = part(box(19, 0.5, 0.9), metalOscuro, 0, 14.0, -17.5 + i * 1.8);
    hull.add(rej);
  }
  hull.add(part(cyl(1.2, 1.2, 5, 8), metalOscuro, -8, 15, -19));
  hull.add(part(cyl(1.2, 1.2, 5, 8), metalOscuro, 8, 15, -19));
  hull.add(glow(cyl(1.0, 1.0, 1.0, 8), 0x333333, -8, 17.5, -19));
  hull.add(glow(cyl(1.0, 1.0, 1.0, 8), 0x333333, 8, 17.5, -19));

  hull.add(part(box(3.4, 2.2, 1.4), acero, -9.5, 10.5, 20.3));
  hull.add(part(box(3.4, 2.2, 1.4), acero, 9.5, 10.5, 20.3));
  hull.add(glow(box(1.6, 1.2, 0.6), 0xfff3b0, -9.5, 10.5, 21.1));
  hull.add(glow(box(1.6, 1.2, 0.6), 0xfff3b0, 9.5, 10.5, 21.1));

  hull.add(part(box(28, 2.6, 2.0), metalGris, 0, 6, 21));
  hull.add(part(cyl(0.9, 0.9, 3, 6), acero, -10, 4.5, 21.8));
  hull.add(part(cyl(0.9, 0.9, 3, 6), acero, 10, 4.5, 21.8));
  hull.add(part(box(24, 2.0, 1.4), metalGris, 0, 6, -20.5));
  hull.add(glow(box(2.4, 1.4, 0.5), 0xff3b30, -8, 6, -21.3));
  hull.add(glow(box(2.4, 1.4, 0.5), 0xff3b30, 8, 6, -21.3));

  hull.add(part(box(3.2, 4.2, 8), verdeOscuro, -13.2, 10.5, 8));
  hull.add(part(box(3.2, 4.2, 8), verdeOscuro, 13.2, 10.5, 8));
  hull.add(part(box(2.4, 3.0, 5), verdeOscuro, 13.2, 10, -8));
  hull.add(part(box(2.4, 3.0, 5), verdeOscuro, -13.2, 10, -8));

  // ---------- TORRETA ----------
  const turret = new THREE.Group();
  turret.position.set(0, 11.5, -2);
  hull.add(turret);

  turret.add(part(cyl(10.5, 11, 1.2, 20), verdeOscuro, 0, 0.6, 0));
  turret.add(part(cyl(9.5, 10.5, 8, 6), verdeMedio, 0, 4.8, 0));
  turret.add(part(box(18, 3.6, 12), verdeBase, 0, 7.5, 0));
  turret.add(part(box(16, 2.2, 10), verdeClaro, 0, 9.6, 0));

  turret.add(part(cyl(3.2, 3.4, 1.6, 10), verdeOscuro, -3.5, 11.2, -1));
  turret.add(part(cyl(2.2, 2.4, 1.4, 10), verdeMedio, 3.5, 11.2, -1));
  turret.add(part(box(1.6, 3.0, 1.6), metalGris, 3.5, 13.0, -1));
  turret.add(glow(box(1.0, 0.8, 0.4), 0x7ef9ff, 3.5, 14.4, -0.2));

  turret.add(part(box(1.2, 1.6, 6), metalOscuro, -5.5, 11.2, 2));
  turret.add(part(cyl(0.7, 0.7, 5, 6), metalGris, -5.5, 11.2, 6.5));

  const cannonGroup = new THREE.Group();
  cannonGroup.position.set(0, 5.5, 9.5);
  turret.add(cannonGroup);

  cannonGroup.add(part(box(11, 8, 5), verdeMedio, 0, 0, -1));
  cannonGroup.add(part(box(9, 6, 3), verdeClaro, 0, 0, -2));

  const cannonBarrel = part(cyl(2.4, 2.8, TN_BARREL_LEN, 12), metalGris, 0, 0, 6 + TN_BARREL_LEN / 2);
  cannonBarrel.rotation.x = Math.PI / 2;
  cannonGroup.add(cannonBarrel);

  for(let i = 0; i < 3; i++){
    const zR = 6 + 3 + i * 7;
    const anillo = part(cyl(3.0, 3.0, 1.2, 12), acero, 0, 0, zR);
    anillo.rotation.x = Math.PI / 2;
    cannonGroup.add(anillo);
  }

  const muzzleEnd = 6 + TN_BARREL_LEN - 1.5;
  const muzzleBrake = part(box(6.2, 6.2, 4), metalOscuro, 0, 0, muzzleEnd);
  cannonGroup.add(muzzleBrake);
  cannonGroup.add(part(box(6.6, 2.2, 1.2), metalGris, 0, 0, muzzleEnd + 1.2));
  cannonGroup.add(part(box(6.6, 2.2, 1.2), metalGris, 0, 0, muzzleEnd - 1.2));

  const muzzleFlashMat = new THREE.MeshBasicMaterial({color: 0xfff2b0, transparent: true, opacity: 1});
  const muzzleFlash = new THREE.Mesh(new THREE.SphereGeometry(3.6, 8, 6), muzzleFlashMat);
  muzzleFlash.position.set(0, 0, muzzleEnd + 4);
  muzzleFlash.visible = false;
  cannonGroup.add(muzzleFlash);

  const antenna = new THREE.Group();
  antenna.position.set(-8.5, 10.5, -8);
  antenna.add(part(cyl(0.4, 0.4, 22, 5), metalOscuro, 0, 11, 0));
  antenna.add(glow(sph(0.9, 5), 0xff3b30, 0, 22.5, 0));
  turret.add(antenna);

  chassis.add(part(cyl(1.5, 1.5, 8, 6), metalOscuro, -6, 14, -19));
  chassis.add(part(cyl(1.5, 1.5, 8, 6), metalOscuro, 6, 14, -19));

  g.userData = {
    h: 42,
    chassis,
    hull,
    turret,
    cannonGroup,
    muzzleFlash,
    antenna,
    wheels: allWheels
  };
  return g;
}