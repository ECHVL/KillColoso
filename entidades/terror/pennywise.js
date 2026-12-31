// =====================================================================
//  ENTIDAD: PENNYWISE  (v6)
//
//  1) BAJA EN GLOBO (3 s): cuelga de un globo rojo que se mece. Una sombra en
//     el suelo avisa dónde aterriza. Intocable e ignorado por el Coloso. Al
//     tocar tierra el globo revienta, aterriza agachado y se levanta sonriendo.
//  2) PAYASO: marcha inquietante, giros suaves, se queda mirando fijamente,
//     se ríe, saluda y ladea la cabeza. Embiste con tirón de aviso, derrape y
//     polvo. Ataca con zarpazos y mordiscos.
//  3) MUTACIÓN (al 50% de vida): se convulsiona, la cabeza se tuerce, el
//     disfraz revienta y la araña se despliega.
//  4) ARAÑA: 8 patas con cinemática inversa (el pie se clava en el suelo y da
//     pasos reales), salta sobre su presa, muerde y blande dos brazos-cuchilla.
//  Al morir se deshace en globos rojos que suben al cielo.
//
//  Todo es procedural. Compatible con las banderas de tu game.js
//  (invulnerable / ignoradoPorColoso / onDestroy).
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

// ---------- ajustes (cámbialos a tu gusto) ----------
const PW_BAJADA_T = 3.0;          // segundos bajando en globo
const PW_ATERRIZA_T = 0.65;       // aterrizaje y levantarse
const PW_ALTURA_GLOBO = 170;      // altura desde la que baja
const PW_SPD_PAYASO = 58;
const PW_SPD_ARANA = 72;
const PW_DASH_PREP = 0.22;        // el tirón de aviso antes de embestir (payaso)
const PW_DASH_T = 0.34;           // duración de la embestida (payaso)
const PW_DASH_REC = 0.28;         // derrape al terminar
const PW_MORDISCO_CD = 2.0;       // mordisco de la araña cada X segundos
const PW_MORDISCO_DUR = 0.46;
const PW_MUT_ROMPE = 1.15;        // instante en que revienta el disfraz
const PW_MUT_T = 2.0;             // duración total de la mutación
const PW_CLOWN_ESC = 0.9;         // tamaño del payaso

// --- araña ---
const SP_BODY_BASE_Y = 34;
const SP_FEMUR_LEN = 42;
const SP_TIBIA_LEN = 46;
const SP_BLADE = 24;              // largo de la cuchilla del pie
const SP_STEP_H = 12;             // altura de cada paso
const SP_UMBRAL = 13;             // cuánto se aleja el pie antes de dar un paso
const SP_HIP_X = 12;
const SP_HIP_Z = [26, 8, -10, -28];
const SP_REST_OFFSETS = [         // dónde cae cada pie (lado +, se espeja)
  {x: 50, z: 46},
  {x: 60, z: 18},
  {x: 58, z: -14},
  {x: 48, z: -46}
];

window.ENTIDADES.pennywise = {
  nombre: 'Pennywise',
  alias: [
    'pennywise', 'penywise', 'peniwise', 'it', 'payaso',
    'payaso asesino', 'payaso diabolico', 'clown', 'arana payaso', 'derry'
  ],
  descripcion: 'baja en globo rojo 3 s; payaso que muta en araña con mordisco cada 2 s e IK de suelo',
  tipo: 'unidad', hp: 3100, dmg: 40, rate: 0.82, rng: 26, spd: PW_SPD_PAYASO, r: 18,
  build: buildPennywise,

  init(e){
    e.forma = 1;
    e.estado = 'bajando';
    e.invulnerable = true;
    e.ignoradoPorColoso = true;
    e.hpRespaldo = e.max;
    e.te = 0;
    e.spd = 0; e.busy = true;
    e.atkPrev = 0; e.nGolpes = 0;
    e.fasePaso = rnd(0, Math.PI * 2);
    e.lx = e.x; e.lz = e.z; e.vel = 0; e.vx = 0; e.vz = 0; e.velPrev = 0; e.acc = 0;
    e.spr = {};
    e.prevHp = e.hp; e.hitT = 0; e.hitDir = 1;
    e.yawVis = e.rot = Math.atan2(npc.x - e.x, npc.z - e.z);
    e.dash = {fase: 0, t: 0, dirx: 0, dirz: 0, dist: 0, x0: 0, z0: 0, dur: PW_DASH_T};
    e.lungeCd = 2.1;
    e.biteCd = 1.2; e.biteT = 0; e.biteHit = false;
    e.pausaCd = rnd(5, 8); e.pausaT = 0;
    e.idleAct = null; e.idleCd = rnd(2.5, 5);
    e.risaT = 0; e.risaCd = rnd(3, 6);
    e.unfold = 1; e.mutT = 0; e.mutRoto = false; e.mutAro = 0;
    e.h = 58;
    if(e.lab) e.lab.visible = false;
    const ud = e.mesh.userData;
    ud.raiz.visible = true; ud.sp.rig.visible = false;
    ud.globoRig.visible = true;
    ud.raiz.position.y = PW_ALTURA_GLOBO;
    pwSombra(e.x, e.z, PW_BAJADA_T);
  },

  update(e, dt){
    const ud = e.mesh.userData;
    if(!ud) return;

    // el daño recibido sacude al payaso un instante
    if(e.hp < e.prevHp - 0.01 && e.estado !== 'bajando'){ e.hitT = 0.2; e.hitDir = Math.random() < 0.5 ? 1 : -1; }
    e.prevHp = e.hp;
    if(e.hitT > 0) e.hitT -= dt;

    // el juego fija e.rot de golpe: el modelo gira suavizado
    e.yawVis = turn(e.yawVis, e.rot, Math.min(1, dt * 9));
    ud.yawRig.rotation.y = pwDif(e.yawVis, e.rot);

    // velocidad real y aceleración (para el movimiento secundario)
    const vx = (e.x - e.lx) / Math.max(dt, 1e-3), vz = (e.z - e.lz) / Math.max(dt, 1e-3);
    e.vx += (vx - e.vx) * Math.min(1, dt * 14); e.vz += (vz - e.vz) * Math.min(1, dt * 14);
    e.lx = e.x; e.lz = e.z;
    const vel = Math.hypot(e.vx, e.vz);
    e.acc += ((vel - e.velPrev) / Math.max(dt, 1e-3) - e.acc) * Math.min(1, dt * 8);
    e.velPrev = vel; e.vel = vel;

    if(e.estado === 'bajando') return pwBajando(e, ud, dt);
    if(e.estado === 'aterriza') return pwAterriza(e, ud, dt);
    if(e.estado === 'mutando') return pwMutando(e, ud, dt);
    pwNormal(e, ud, dt);
  },

  onDestroy(e){
    if(e.hp <= 0) pwMuerte(e);
  },

  info(e){
    if(e.estado === 'bajando') return 'bajando en globo (' + Math.max(0, PW_BAJADA_T - e.te).toFixed(1) + ' s)';
    if(e.estado === 'mutando') return 'mutando en araña';
    if(e.forma === 2) return 'araña: salta, muerde y corta con sus brazos-cuchilla';
    return 'payaso: acecha, embiste y se ríe (muta al 50% de vida)';
  }
};

// =====================================================================
//  UTILIDADES
// =====================================================================
const pwSuave = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const pwMezcla = (a, b, t) => a + (b - a) * t;
const pwBackOut = k => { k = clamp(k, 0, 1); return 1 + 2.70158 * Math.pow(k - 1, 3) + 1.70158 * Math.pow(k - 1, 2); };
const pwDif = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const pwL = (o, p, v, k) => { o[p] += (v - o[p]) * k; };

// resorte amortiguado: da el "rebote" natural al movimiento secundario
function pwSpr(e, key, objetivo, dt, k, c){
  k = k || 110; c = c || 12;
  const s = e.spr[key] || (e.spr[key] = {x: objetivo, v: 0});
  const sub = Math.max(1, Math.ceil(dt / 0.012)), h = dt / sub;
  for(let i = 0; i < sub; i++){ s.v += (k * (objetivo - s.x) - c * s.v) * h; s.x += s.v * h; }
  return s.x;
}

// mezcla una pose con otra parcial (w = 0 no cambia nada, w = 1 la reemplaza)
function pwMix(P, Q, w){
  if(w <= 0) return P;
  for(const k in Q) P[k] = pwMezcla(P[k], Q[k], w);
  return P;
}

// =====================================================================
//  EFECTOS (cada uno crea su geometría y material: game.js los libera)
// =====================================================================
function pwPolvo(x, z, n, r, vida, color){
  const g = new THREE.Group(), pf = [];
  const mat = new THREE.MeshBasicMaterial({color: color || 0xc9b498, transparent: true, opacity: 0.5, depthWrite: false});
  for(let i = 0; i < n; i++){
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 7, 5), mat);
    pf.push({m, a: rnd(0, Math.PI * 2), v: rnd(10, 34), h: rnd(5, 16)});
    g.add(m);
  }
  addFx(g, vida, (grp, p) => {
    for(const q of pf){
      q.m.position.set(x + Math.cos(q.a) * q.v * p, 2 + q.h * p, z + Math.sin(q.a) * q.v * p);
      q.m.scale.setScalar(r * (0.4 + p * 1.1));
    }
    mat.opacity = 0.5 * (1 - p) * (1 - p);
  });
}

// sombra roja en el suelo que avisa dónde aterriza
function pwSombra(x, z, T){
  const g = new THREE.Group();
  g.position.set(x, 0.55, z);
  const disco = new THREE.Mesh(new THREE.CircleGeometry(1, 28), new THREE.MeshBasicMaterial({color: 0x000000, transparent: true, opacity: 0.1, depthWrite: false}));
  disco.rotation.x = -Math.PI / 2;
  const aro = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 36), new THREE.MeshBasicMaterial({color: 0xff2a3c, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false}));
  aro.rotation.x = -Math.PI / 2; aro.position.y = 0.05;
  g.add(disco, aro);
  const vida = T + 0.05;
  addFx(g, vida, (grp, p) => {
    const q = clamp(p * vida / T, 0, 1), r = 46 - 18 * q;
    disco.scale.setScalar(r); aro.scale.setScalar(r);
    disco.material.opacity = 0.1 + 0.45 * q * q;
    aro.material.opacity = 0.2 + 0.5 * Math.abs(Math.sin(q * 11)) * q;
  });
}

// trozos flotantes (globo reventado, restos de ropa): n piezas con caída lenta
function pwTrozos(x, y, z, n, colores, tam, vel, grav, vida, plano){
  const g = new THREE.Group(), ps = [];
  const mats = colores.map(c => new THREE.MeshStandardMaterial({color: c, roughness: 0.4, emissive: 0x200204, emissiveIntensity: 0.4, side: THREE.DoubleSide, flatShading: true}));
  for(let i = 0; i < n; i++){
    const s = rnd(tam * 0.6, tam * 1.3);
    const m = new THREE.Mesh(plano ? new THREE.PlaneGeometry(s, s * rnd(0.6, 1.2)) : new THREE.BoxGeometry(s, s * 0.5, s * 0.8), mats[i % mats.length]);
    m.position.set(x + rnd(-3, 3), y + rnd(-3, 5), z + rnd(-3, 3));
    const a = rnd(0, Math.PI * 2), v = rnd(vel * 0.3, vel);
    ps.push({m, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: rnd(vel * 0.2, vel * 0.9), rx: rnd(-9, 9), ry: rnd(-9, 9)});
    g.add(m);
  }
  let last = 0;
  addFx(g, vida, (grp, p) => {
    const t = p * vida, dt = Math.max(0, t - last); last = t;
    const fin = clamp((vida - t) / 0.4, 0.001, 1);
    for(const q of ps){
      q.vy -= grav * dt; q.vx *= 1 - 0.9 * dt; q.vz *= 1 - 0.9 * dt;
      q.m.position.x += q.vx * dt; q.m.position.z += q.vz * dt; q.m.position.y = Math.max(0.4, q.m.position.y + q.vy * dt);
      q.m.rotation.x += q.rx * dt; q.m.rotation.y += q.ry * dt;
      q.m.scale.setScalar(fin);
    }
  });
}

// globito rojo que sube al cielo (muerte)
function pwGlobitoSube(x, z, retraso, color){
  const g = new THREE.Group();
  const bola = new THREE.Mesh(new THREE.SphereGeometry(5, 10, 8), new THREE.MeshStandardMaterial({color, roughness: 0.25, emissive: 0x400508, emissiveIntensity: 0.5}));
  bola.scale.set(0.95, 1.2, 0.95); bola.position.y = 6;
  const hilo = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 16, 4), new THREE.MeshBasicMaterial({color: 0xf2f2f2}));
  hilo.position.y = -6;
  g.add(bola, hilo);
  const vida = 2.8 + retraso;
  g.position.set(x, 4, z); g.scale.setScalar(0.001);
  const fase = rnd(0, 6);
  addFx(g, vida, (grp, p) => {
    const t = p * vida - retraso;
    if(t < 0) return;
    const q = t / (vida - retraso);
    g.scale.setScalar(Math.max(0.001, pwBackOut(q * 6) * (1 - pwSuave((q - 0.8) / 0.2))));
    g.position.set(x + Math.sin(t * 2.2 + fase) * 6, 4 + q * 150, z + Math.cos(t * 1.7 + fase) * 5);
    g.rotation.z = Math.sin(t * 2.2 + fase) * 0.2;
  });
}

function pwMuerte(e){
  ring(e.x, e.z, 70, 0xff2a3c);
  pwPolvo(e.x, e.z, 10, 12, 1.2, 0x3a2a30);
  pwTrozos(e.x, 20, e.z, 10, [0xe6decb, 0xc94a38, 0xd94324], 4, 60, 120, 1.6, false);
  const cols = [0xd91e2a, 0xe83a45, 0xc01624];
  for(let i = 0; i < 6; i++) pwGlobitoSube(e.x + rnd(-14, 14), e.z + rnd(-14, 14), i * 0.12, cols[i % 3]);
  boom(e.x, 25, e.z, 50, 0xff2a3c, 0.4);
}

// =====================================================================
//  ESTADO 1: BAJA EN GLOBO Y ATERRIZA
// =====================================================================
function pwBajando(e, ud, dt){
  e.te += dt;
  e.busy = true; e.spd = 0; e.invulnerable = true; e.ignoradoPorColoso = true;
  if(e.lab) e.lab.visible = false;
  if(!npc.dead) e.rot = turn(e.rot, Math.atan2(npc.x - e.x, npc.z - e.z), Math.min(1, dt * 2.5));
  const p = clamp(e.te / PW_BAJADA_T, 0, 1), ease = p * p * (3 - 2 * p);
  ud.raiz.position.y = PW_ALTURA_GLOBO * (1 - ease);

  // se mece colgado del globo
  const sway = Math.sin(e.te * 2.1) * 0.13 * (1 - ease * 0.85);
  ud.raiz.rotation.z = sway; ud.raiz.rotation.x = Math.cos(e.te * 1.6) * 0.05 * (1 - ease);
  ud.raiz.rotation.y = Math.sin(e.te * 1.2) * 0.45 * (1 - ease * 0.8);
  const gr = ud.globoRig;
  gr.rotation.z = -sway * 1.5 + Math.sin(e.te * 3.3) * 0.05; gr.rotation.x = Math.cos(e.te * 2.6) * 0.06;
  const wob = Math.sin(e.te * 5.2) * 0.025;
  ud.globoBola.scale.set(1 + wob, 1.2 - wob, 1 + wob);

  pwAplicarClown(e, ud, pwPoseColgado(e, p), dt);
  if(e.te >= PW_BAJADA_T) pwAterrizarGlobo(e, ud);
}

function pwAterrizarGlobo(e, ud){
  e.estado = 'aterriza'; e.te = 0;
  e.invulnerable = false; e.ignoradoPorColoso = false;                   // desde aquí el Coloso ya puede verlo
  ud.raiz.position.y = 0; ud.raiz.rotation.set(0, 0, 0);
  ud.globoRig.visible = false;
  pwTrozos(e.x + 6, 54, e.z, 16, [0xd91e2a, 0xe83a45], 5, 48, 70, 2.2, true);
  ring(e.x, e.z, 70, 0xff2a3c); ring(e.x, e.z, 36, 0xffffff);
  boom(e.x + 8, 56, e.z, 26, 0xff4d5a, 0.25);
  pwPolvo(e.x, e.z, 8, 8, 0.9);
  shake = Math.max(shake, 0.3);
}

function pwAterriza(e, ud, dt){
  e.te += dt;
  e.busy = true; e.spd = 0;
  if(!npc.dead) e.rot = turn(e.rot, Math.atan2(npc.x - e.x, npc.z - e.z), Math.min(1, dt * 6));
  const te = e.te, c = Math.exp(-te * 7) * Math.cos(te * 9), arriba = pwSuave((te - 0.28) / 0.3);
  const P = pwBaseClown();
  P.pelY = 18.4 - 6.2 * c; P.hL = P.hR = -1.0 * c; P.kL = P.kR = 1.7 * c; P.aL = P.aR = -(P.hL + P.kL) * 0.8;
  P.torRx = 0.3 * c + 0.07; P.headRx = 0.22 * c - 0.18 * arriba; P.chRx = 0.1 * c;
  P.sLx = P.sRx = pwMezcla(-3.0, -0.3, pwSuave(te / 0.25)) * (1 - 0.3 * c); P.sLz = P.sRz = 0.15 + 0.2 * c;
  P.jaw = 0.12 + 0.35 * arriba; P.smile = 1 + 0.55 * arriba; P.eyeGlow = 0.7 + 0.6 * arriba; P.brow = -0.25 * arriba;
  pwAplicarClown(e, ud, P, dt);
  if(te >= PW_ATERRIZA_T){
    e.estado = 'normal'; e.te = 0; e.busy = false; e.spd = PW_SPD_PAYASO; e.cd = 0.2;
    if(e.lab){ e.lastPct = -1; if(typeof syncEntLabel === 'function') syncEntLabel(e); e.lab.visible = true; }
    log('🎈 ¡Pennywise cae al campo de batalla!');
  }
}

// =====================================================================
//  ESTADO 2: NORMAL (payaso o araña)
// =====================================================================
function pwNormal(e, ud, dt){
  const spider = e.forma === 2;
  const baseSpd = spider ? PW_SPD_ARANA : PW_SPD_PAYASO;
  const dx = npc.x - e.x, dz = npc.z - e.z, dist = Math.hypot(dx, dz) || 1;
  const reach = e.r + 36 + e.rng;
  const enRango = dist <= reach;

  if(!spider && e.hp > 0 && e.hp <= e.max * 0.5){ pwIniciarMutacion(e, ud); return pwMutando(e, ud, dt); }

  e.busy = false; e.spd = baseSpd;

  // --- el payaso se queda mirando fijamente de vez en cuando ---
  if(!spider){
    if(e.pausaT > 0){
      e.pausaT -= dt; e.spd = 0;
      if(!npc.dead) e.rot = turn(e.rot, Math.atan2(dx, dz), Math.min(1, dt * 5));
    } else if(e.dash.fase === 0){
      e.pausaCd -= dt;
      if(e.pausaCd <= 0 && dist > 130 && !npc.dead){ e.pausaT = rnd(0.8, 1.35); e.pausaCd = rnd(6, 10); }
    }
  }

  // --- embestida (payaso) / salto (araña) ---
  const embistiendo = pwEmbestida(e, dt, dx, dz, dist, reach, baseSpd, spider);

  // --- mordisco de la araña ---
  if(spider && !embistiendo){
    e.biteCd -= dt;
    if(e.biteT > 0){
      e.biteT -= dt; e.busy = true;
      if(!e.biteHit && e.biteT <= PW_MORDISCO_DUR * 0.45){
        e.biteHit = true;
        if(!npc.dead && dist <= reach + 12){
          hurtNpc(e.dmg);
          boom(npc.x, 46, npc.z, 30, 0xff1744, 0.25);
          ring(npc.x, npc.z, 44, 0xff2a3c);
          shake = Math.max(shake, 0.35);
        }
      }
    } else if(enRango && e.biteCd <= 0 && !npc.dead){
      e.biteT = PW_MORDISCO_DUR; e.biteCd = PW_MORDISCO_CD; e.biteHit = false;
    }
  }

  // --- golpe nuevo (el juego pone e.atk al aplicar el daño) ---
  const nuevo = e.atk > e.atkPrev + 0.02;
  e.atkPrev = e.atk;
  if(nuevo){ e.nGolpes++; shake = Math.max(shake, spider ? 0.22 : 0.12); }

  // --- risa y actos de reposo del payaso ---
  if(!spider) pwReposo(e, dt, enRango);

  // fase del paso (según la velocidad real)
  const mov = clamp(e.vel / (baseSpd * 0.85), 0, 1.4);
  if(mov > 0.05) e.fasePaso += Math.max(e.vel, 14) * dt * (spider ? 0.17 : 0.2);

  if(spider) pwAnimArana(e, ud, dt, {mov: Math.min(1, mov), enRango, dist, reach});
  else pwAnimPayaso(e, ud, dt, {mov: Math.min(1.15, mov), enRango, dist, reach});
}

// ---------- embestida / salto ----------
function pwEmbestida(e, dt, dx, dz, dist, reach, baseSpd, spider){
  const D = e.dash;
  if(D.fase === 0){
    e.lungeCd -= dt;
    if(!npc.dead && e.pausaT <= 0 && e.biteT <= 0 && dist > reach + 14 && dist < 250 && e.lungeCd <= 0){
      D.fase = 1; D.t = 0;
      ring(e.x, e.z, 34, spider ? 0xff2a3c : 0xffb347);
    } else return false;
  }
  D.t += dt;
  e.busy = true; e.spd = 0;
  if(!npc.dead && D.fase === 1) e.rot = turn(e.rot, Math.atan2(dx, dz), Math.min(1, dt * 12));

  if(D.fase === 1){
    const prep = spider ? 0.3 : PW_DASH_PREP;
    if(D.t < prep) return true;
    D.fase = 2; D.t = 0;
    D.dirx = dx / dist; D.dirz = dz / dist;
    D.dist = Math.max(0, Math.min(dist - reach * 0.9, spider ? 150 : 110));
    D.x0 = e.x; D.z0 = e.z;
    D.dur = spider ? 0.62 : PW_DASH_T;
    pwPolvo(e.x, e.z, 5, 7, 0.7);
  }
  if(D.fase === 2){
    const q = clamp(D.t / D.dur, 0, 1), s = D.dist * (1 - Math.pow(1 - q, 2.2));
    e.x = D.x0 + D.dirx * s; e.z = D.z0 + D.dirz * s;
    if(!spider && Math.random() < dt * 24) pwPolvo(e.x - D.dirx * 8, e.z - D.dirz * 8, 1, 5, 0.5);
    if(q >= 1){
      D.fase = 3; D.t = 0;
      if(spider){ ring(e.x, e.z, 80, 0xff2a3c); pwPolvo(e.x, e.z, 9, 10, 1.0); shake = Math.max(shake, 0.4); }
      else pwPolvo(e.x, e.z, 6, 8, 0.8);
    }
    return true;
  }
  const rec = spider ? 0.34 : PW_DASH_REC;
  e.x += D.dirx * baseSpd * 0.9 * Math.max(0, 1 - D.t / rec) * dt;       // derrape
  e.z += D.dirz * baseSpd * 0.9 * Math.max(0, 1 - D.t / rec) * dt;
  if(!spider && D.t < rec * 0.6 && Math.random() < dt * 18) pwPolvo(e.x, e.z, 1, 5, 0.5);
  if(D.t >= rec){ D.fase = 0; D.t = 0; e.lungeCd = (spider ? 2.0 : 2.9) + rnd(0, 0.6); return false; }
  return true;
}

// ---------- risa y actos de reposo ----------
function pwReposo(e, dt, enRango){
  if(e.risaT > 0) e.risaT -= dt;
  const quieto = e.vel < 14 && e.dash.fase === 0;
  e.risaCd -= dt;
  if(e.risaCd <= 0 && quieto && e.biteT <= 0){ e.risaT = rnd(0.8, 1.3); e.risaCd = rnd(4, 8); }
  if(e.idleAct){
    e.idleAct.t += dt;
    if(e.idleAct.t >= e.idleAct.dur) e.idleAct = null;
  } else {
    e.idleCd -= dt;
    if(e.idleCd <= 0 && quieto && !enRango && e.risaT <= 0){
      const tipos = ['saludo', 'ladeo', 'tapa'];
      e.idleAct = {tipo: tipos[Math.floor(Math.random() * tipos.length)], t: 0, dur: rnd(1.4, 2.1)};
      e.idleCd = rnd(4, 8);
    }
  }
}

// =====================================================================
//  ESTADO 3: MUTACIÓN
// =====================================================================
function pwIniciarMutacion(e, ud){
  e.estado = 'mutando'; e.mutT = 0; e.mutRoto = false; e.mutAro = 0;
  e.busy = true; e.spd = 0; e.dash.fase = 0; e.biteT = 0; e.idleAct = null; e.risaT = 0; e.pausaT = 0;
  log('🤡 Pennywise empieza a convulsionarse…');
}

function pwMutando(e, ud, dt){
  e.mutT += dt;
  e.busy = true; e.spd = 0;
  const mt = e.mutT;
  if(!npc.dead) e.rot = turn(e.rot, Math.atan2(npc.x - e.x, npc.z - e.z), Math.min(1, dt * 4));

  if(!e.mutRoto){
    const q = pwSuave(mt / PW_MUT_ROMPE);
    pwAplicarClown(e, ud, pwPoseMuta(e, mt, q), dt);
    // el cuerpo vibra y se estira antes de reventar
    ud.raiz.rotation.z = Math.sin(mt * 55) * 0.05 * q; ud.raiz.rotation.x = Math.cos(mt * 47) * 0.04 * q;
    ud.chest.scale.y = 1 + q * 0.16; ud.neck.scale.y = 1 + q * 0.5;
    ud.shL.scale.y = ud.shR.scale.y = 1 + q * 0.32;
    shake = Math.max(shake, 0.18 + q * 0.4);
    const aro = Math.floor(mt * 5);
    if(aro !== e.mutAro){ e.mutAro = aro; ring(e.x, e.z, 38 + q * 50, 0xff2a3c); }
    if(mt >= PW_MUT_ROMPE) pwRomperDisfraz(e, ud);
    return;
  }

  // la araña se despliega
  e.unfold = clamp((mt - PW_MUT_ROMPE) / (PW_MUT_T - PW_MUT_ROMPE), 0, 1);
  pwAnimArana(e, ud, dt, {mov: 0, enRango: false, dist: 200, reach: 100, modo: 'unfold'});
  if(mt >= PW_MUT_T){
    e.estado = 'normal'; e.te = 0; e.busy = false; e.spd = PW_SPD_ARANA; e.cd = 0.3; e.unfold = 1;
    shake = Math.max(shake, 0.4); ring(e.x, e.z, 110, 0xff2a3c);
    log('🕷️ ¡Pennywise muta en su forma arácnida con mordisco cada 2 s!');
  }
}

function pwRomperDisfraz(e, ud){
  e.mutRoto = true; e.forma = 2; e.unfold = 0;
  ud.raiz.visible = false; ud.raiz.rotation.set(0, 0, 0);
  ud.chest.scale.y = 1; ud.neck.scale.y = 1; ud.shL.scale.y = ud.shR.scale.y = 1;
  ud.sp.rig.visible = true;
  e.rng = 42; e.dmg = 78; e.rate = 0.54; e.r = 30; e.h = 90; e.spd = 0;
  e.txt = 'Pennywise (araña)';
  e.biteCd = 1.0; e.lungeCd = 1.6; e.dash.fase = 0;
  if(e.lab){ e.lastPct = -1; if(typeof syncEntLabel === 'function') syncEntLabel(e); }
  // las patas empiezan recogidas bajo el cuerpo
  pwColocarPies(e, ud, 0.4, true);
  boom(e.x, 30, e.z, 90, 0xffffff, 0.3);
  boom(e.x, 30, e.z, 130, 0xff2a3c, 0.55);
  ring(e.x, e.z, 150, 0xff2a3c); ring(e.x, e.z, 95, 0xffffff);
  pwTrozos(e.x, 28, e.z, 18, [0xe6decb, 0xf4ece2, 0xc94a38, 0xd94324], 5, 95, 140, 2.0, false);
  pwPolvo(e.x, e.z, 10, 12, 1.1, 0x3a2a30);
  shake = Math.max(shake, 0.9);
  log('🕷️ ¡El disfraz revienta!');
}

// =====================================================================
//  PAYASO: POSES Y ANIMACIÓN
// =====================================================================
function pwBaseClown(){
  return {
    pelY: 18.4, pelRx: 0, pelRy: 0, pelRz: 0,
    torRx: 0.07, torRy: 0, torRz: 0, chRx: 0, chRy: 0, chRz: 0,
    headRx: 0, headRy: 0, headRz: 0, jaw: 0.14, smile: 1, brow: 0, pupil: 1, eyeGlow: 0.7,
    hL: 0, hR: 0, hLz: 0.04, hRz: 0.04, kL: 0, kR: 0, aL: 0, aR: 0,
    sLx: -0.12, sLz: 0.14, sRx: -0.12, sRz: 0.14, eL: -0.3, eR: -0.3, wL: 0, wR: 0,
    curlL: 0.3, curlR: 0.3, splayL: 0, splayR: 0, hair: 0, ruffle: 0
  };
}

// colgado del globo: brazo derecho agarrando el hilo, piernas colgando
function pwPoseColgado(e, p){
  const P = pwBaseClown(), te = e.te, fin = pwSuave((p - 0.82) / 0.18);
  const bal = Math.sin(te * 2.4);
  P.pelY = 18.4;
  P.sRx = -3.0; P.sRz = 0.1; P.eR = -0.15; P.curlR = 1.0; P.wR = Math.sin(te * 3) * 0.05;
  P.sLx = -0.35 + Math.sin(te * 2.8) * 0.3; P.sLz = 0.35 + Math.sin(te * 2.8 + 1) * 0.15; P.eL = -0.5; P.curlL = 0.1; P.splayL = 0.3;
  P.hL = (-0.3 + bal * 0.38) * (1 - fin) - 0.1 * fin; P.hR = (-0.18 - bal * 0.38) * (1 - fin) - 0.1 * fin;
  P.kL = (0.6 + Math.max(0, bal) * 0.5) * (1 - fin) + 0.2 * fin; P.kR = (0.6 + Math.max(0, -bal) * 0.5) * (1 - fin) + 0.2 * fin;
  P.aL = -(P.hL + P.kL) * 0.5 - 0.4; P.aR = -(P.hR + P.kR) * 0.5 - 0.4;
  P.torRz = bal * 0.05; P.torRx = -0.05;
  P.headRz = 0.14 + Math.sin(te * 1.8) * 0.12; P.headRx = -0.12; P.headRy = Math.sin(te * 1.2) * 0.25;
  P.jaw = 0.2; P.smile = 1.15; P.eyeGlow = 0.9; P.brow = -0.15;
  P.hair = 0.3 + Math.abs(Math.sin(te * 2.4)) * 0.3;
  return P;
}

// convulsión previa a la mutación
function pwPoseMuta(e, mt, q){
  const P = pwBaseClown(), giro = pwSuave((mt - 0.8) / 0.35);
  P.pelY = 18.4 - 2 * q; P.kL = P.kR = 0.4 * q; P.hL = P.hR = -0.2 * q; P.aL = P.aR = -(P.hL + P.kL) * 0.8; P.hLz = P.hRz = 0.05 + 0.2 * q;
  P.sLx = P.sRx = -0.3 - 0.7 * q; P.sLz = P.sRz = 0.2 + 1.0 * q; P.eL = P.eR = -0.2 - 0.9 * q;
  P.curlL = P.curlR = 0.1; P.splayL = P.splayR = 0.55 * q;
  P.wL = Math.sin(mt * 62) * 0.5 * q; P.wR = Math.sin(mt * 58 + 1) * 0.5 * q;
  P.torRx = 0.07 - 0.4 * q; P.torRz = Math.sin(mt * 41) * 0.05 * q; P.chRx = -0.12 * q;
  P.headRx = -0.2 - 0.6 * q; P.headRz = Math.sin(mt * 40) * 0.16 * q; P.headRy = giro * 1.45 * (mt % 0.2 < 0.1 ? 1 : 0.92);
  P.jaw = 0.14 + 0.9 * q; P.smile = 1 + 0.5 * q; P.eyeGlow = 0.7 + 1.7 * q; P.pupil = 1 - 0.65 * q; P.brow = 0.5 * q;
  P.hair = 0.9 * q; P.ruffle = q;
  return P;
}

// pose normal: marcha, reposo, embestida, ataque y reacciones
function pwPoseClown(e, mov, enRango){
  const P = pwBaseClown(), t = e.t, f = e.fasePaso, D = e.dash;
  const s = Math.sin(f) * mov, c = Math.cos(f) * mov, idle = Math.max(0, 1 - mov), resp = Math.sin(t * 3.4);
  const stare = e.pausaT > 0 ? pwSuave(Math.min(1, (1.0 - Math.min(e.pausaT, 1.0)) * 4)) : 0;

  // --- marcha ---
  P.hL = s * 0.78; P.hR = -s * 0.78;
  P.kL = Math.max(0, c) * 1.05; P.kR = Math.max(0, -c) * 1.05;
  P.aL = -(P.hL + P.kL) * 0.75; P.aR = -(P.hR + P.kR) * 0.75;
  P.hLz = P.hRz = 0.04 + mov * 0.03;
  P.pelY = 18.4 - 13 * (1 - Math.cos(0.78 * Math.abs(s))) + idle * resp * 0.35;
  P.pelRz = c * 0.08; P.pelRy = s * 0.12;
  P.torRy = -s * 0.22; P.torRz = -c * 0.07; P.torRx = 0.07 + mov * 0.1;
  P.chRy = -s * 0.1; P.chRz = c * 0.05;
  P.sLx = -s * 0.64 - 0.2; P.sRx = s * 0.64 - 0.2;
  P.sLz = P.sRz = 0.14 + Math.abs(s) * 0.05;
  P.eL = -0.35 - Math.max(0, -P.sLx - 0.2) * 0.6; P.eR = -0.35 - Math.max(0, -P.sRx - 0.2) * 0.6;
  P.wL = Math.sin(f - 1.0) * 0.4 * mov; P.wR = Math.sin(f - 1.0 + Math.PI) * 0.4 * mov;
  P.curlL = P.curlR = 0.3 + 0.15 * Math.sin(t * 3.1);
  P.headRy = s * 0.14 + idle * Math.sin(t * 1.1) * 0.22;
  P.headRz = idle * Math.sin(t * 2.3) * 0.16 + s * 0.08;
  P.headRx = -0.07 + Math.abs(s) * 0.05;
  P.hair = mov * 0.25; P.ruffle = mov * 0.3;

  // --- se queda mirando: cabeza ladeada, sonrisa que se ensancha, pupilas pequeñas ---
  if(stare > 0){
    pwMix(P, {headRz: 0.5 * Math.sign(Math.sin(e.t * 0.7) || 1), headRx: 0.1, smile: 1.6, jaw: 0.28, pupil: 0.45, eyeGlow: 1.3, brow: 0.3,
              torRx: 0.14, sLz: 0.1, curlL: 0.8, curlR: 0.8, splayL: 0.2, splayR: 0.2}, stare);
  }

  // --- actos de reposo ---
  const A = e.idleAct;
  if(A){
    const w = Math.sin(Math.min(1, A.t / A.dur) * Math.PI), osc = Math.sin(A.t * 9);
    if(A.tipo === 'saludo') pwMix(P, {sRx: -2.35, sRz: 0.35, eR: -0.35, wR: osc * 0.55, curlR: 0, splayR: 0.4, smile: 1.45, headRz: -0.18, jaw: 0.3}, w);
    else if(A.tipo === 'ladeo') pwMix(P, {headRz: 0.62, headRx: 0.1, smile: 1.7, jaw: 0.35, pupil: 0.5, torRz: 0.06}, w);
    else pwMix(P, {sRx: -1.25, sRz: 0.1, eR: -2.3, curlR: 0.4, headRz: 0.2, smile: 1.1, eyeGlow: 1.2, jaw: 0.05, wR: osc * 0.12}, w);
  }
  if(e.risaT > 0){                                    // carcajada: hombros que tiemblan
    const w = pwSuave(Math.min(1, e.risaT * 3)), sh = Math.sin(t * 38);
    pwMix(P, {jaw: 0.62 + sh * 0.12, smile: 1.7, headRx: -0.32 + sh * 0.05, torRx: -0.12 + sh * 0.04, pelY: 18.4 + sh * 0.35,
              sLz: 0.3, sRz: 0.3, curlL: 0.1, curlR: 0.1, eyeGlow: 1.2, brow: -0.3}, w);
  }

  // --- embestida: aviso agachado, carrera, derrape ---
  if(D.fase === 1){
    const pp = pwSuave(D.t / PW_DASH_PREP);
    pwMix(P, {pelY: 18.4 - 5.5, hL: -0.7, hR: -0.7, kL: 1.1, kR: 1.1, aL: 0.3, aR: 0.3, torRx: 0.5, sLx: 0.95, sRx: 0.95, eL: -0.4, eR: -0.4, sLz: 0.5, sRz: 0.5,
              headRx: 0.25, jaw: 0.6, smile: 1.6, pupil: 0.5, eyeGlow: 1.4, brow: 0.45, hair: 0.2, splayL: 0.4, splayR: 0.4, curlL: 0.05, curlR: 0.05}, pp);
  } else if(D.fase === 2){
    const w = Math.sin(clamp(D.t / D.dur, 0, 1) * Math.PI * 0.5 + 0.4) , sw = Math.sin(t * 28);
    pwMix(P, {torRx: 0.7, sLx: 1.0 + sw * 0.15, sRx: 1.0 - sw * 0.15, eL: -0.25, eR: -0.25, sLz: 0.35, sRz: 0.35, headRx: 0.15, jaw: 0.85, smile: 1.7,
              pupil: 0.5, eyeGlow: 1.5, brow: 0.5, hair: 1.0, ruffle: 1.0, splayL: 0.5, splayR: 0.5, curlL: 0.05, curlR: 0.05,
              hL: -0.4 + sw * 0.7, hR: -0.4 - sw * 0.7, kL: Math.max(0, sw) * 1.1 + 0.3, kR: Math.max(0, -sw) * 1.1 + 0.3, pelY: 18.4 - 2.5}, Math.min(1, w + 0.3));
  } else if(D.fase === 3){
    const w = 1 - clamp(D.t / PW_DASH_REC, 0, 1);
    pwMix(P, {hL: -0.7, hR: 0.2, kL: 0.2, kR: 0.5, torRx: -0.18, sLz: 0.8, sRz: 0.8, sLx: -0.5, sRx: -0.5, pelY: 18.4 - 3, headRx: -0.1,
              smile: 1.5, jaw: 0.3, hair: 0.6, ruffle: 0.8, eyeGlow: 1.2}, w);
  }

  // --- ataque: preparación (antes de que el juego aplique el daño) y descarga ---
  const mordisco = e.nGolpes % 3 === 2, lado = e.nGolpes % 2 ? -1 : 1;           // 1 = izquierda
  const prep = (enRango && e.atk <= 0 && e.cd > 0 && e.cd < 0.22 && D.fase === 0) ? pwSuave(1 - e.cd / 0.22) : 0;
  const q = e.atk > 0 ? clamp(1 - e.atk / 0.25, 0, 1) : -1;
  if(prep > 0 || q >= 0){
    const ataca = pwSuave(clamp(q * 1.7, 0, 1)), recup = q >= 0 ? pwSuave((q - 0.55) / 0.45) : 0;
    if(mordisco){
      // cabeza atrás con la boca abierta → se lanza hacia adelante y cierra de golpe
      const Q = q < 0
        ? {headRx: -0.4 * prep, jaw: 0.25 + 0.75 * prep, torRx: 0.07 - 0.25 * prep, smile: 1.5, pupil: 0.5}
        : {headRx: pwMezcla(-0.4, 0.55, ataca) * (1 - recup * 0.7), jaw: pwMezcla(1.0, 0.05, ataca), torRx: pwMezcla(-0.2, 0.65, ataca) * (1 - recup * 0.7), smile: 1.6, pupil: 0.45, pelY: 18.4 - 2 * ataca};
      pwMix(P, Q, 1);
      P.sLx = -0.6; P.sRx = -0.6; P.sLz = 0.4; P.sRz = 0.4; P.splayL = P.splayR = 0.4; P.curlL = P.curlR = 0.05;
    } else {
      // zarpazo desde arriba con los dedos abiertos
      const alto = -2.7, bajo = -0.3;
      const ang = q < 0 ? pwMezcla(-0.2, alto, prep) : pwMezcla(alto, bajo, ataca);
      const giro = (q < 0 ? lado * 0.4 * prep : pwMezcla(lado * 0.4, -lado * 0.38, ataca));
      const incl = q < 0 ? 0.07 - 0.2 * prep : pwMezcla(-0.13, 0.62, ataca) * (1 - recup * 0.75) + 0.07 * recup;
      if(lado > 0){ P.sLx = ang; P.sLz = 0.3; P.eL = -0.5 + 0.35 * ataca; P.splayL = 0.5; P.curlL = 0.02; P.sRx = -0.7; P.eR = -0.9; }
      else { P.sRx = ang; P.sRz = 0.3; P.eR = -0.5 + 0.35 * ataca; P.splayR = 0.5; P.curlR = 0.02; P.sLx = -0.7; P.eL = -0.9; }
      P.torRy = giro; P.torRx = incl;
      P.headRx = q < 0 ? -0.12 * prep : 0.3 * (1 - recup); P.jaw = 0.5 * (q < 0 ? prep : 1 - recup); P.smile = 1.6; P.pupil = 0.5;
      P.pelY = 18.4 - 2.4 * (q < 0 ? prep : (1 - recup));
    }
    P.eyeGlow = 1.3; P.brow = 0.4; P.hair = 0.5;
  }

  // --- sacudida al recibir daño ---
  if(e.hitT > 0){
    const w = e.hitT / 0.2;
    P.torRz += e.hitDir * 0.18 * w; P.headRz += e.hitDir * 0.35 * w; P.headRx -= 0.2 * w; P.pelY -= 0.8 * w;
    P.eyeGlow = 1.6; P.pupil = 0.4; P.jaw += 0.2 * w;
  }
  return P;
}

function pwAnimPayaso(e, ud, dt, ctx){
  const P = pwPoseClown(e, ctx.mov, ctx.enRango);
  ud.raiz.position.y = 0; ud.raiz.rotation.set(0, 0, 0);
  pwAplicarClown(e, ud, P, dt);
  // polvo en las pisadas de la embestida y la marcha rápida
  if(ctx.mov > 0.9 && e.dash.fase === 0){
    const paso = Math.floor((e.fasePaso + Math.PI / 2) / Math.PI);
    if(paso !== e.pasoPrev){ e.pasoPrev = paso; if(Math.random() < 0.6) pwPolvo(e.x, e.z, 2, 5, 0.6); }
  }
}

// aplica la pose con suavizado; cabeza, pelo y volantes usan resortes (rebotan)
function pwAplicarClown(e, ud, P, dt){
  const k = Math.min(1, dt * 16), kl = Math.min(1, dt * 10);
  const acc = clamp(e.acc, -400, 400);
  pwL(ud.pelvis.position, 'y', P.pelY, k);
  pwL(ud.pelvis.rotation, 'x', P.pelRx, k); pwL(ud.pelvis.rotation, 'y', P.pelRy, k); pwL(ud.pelvis.rotation, 'z', P.pelRz, k);
  pwL(ud.torso.rotation, 'x', P.torRx, k); pwL(ud.torso.rotation, 'y', P.torRy, k); pwL(ud.torso.rotation, 'z', P.torRz, k);
  pwL(ud.chest.rotation, 'x', P.chRx, k); pwL(ud.chest.rotation, 'y', P.chRy, k); pwL(ud.chest.rotation, 'z', P.chRz, k);
  // piernas
  pwL(ud.hipL.rotation, 'x', P.hL, k); pwL(ud.hipR.rotation, 'x', P.hR, k);
  pwL(ud.hipL.rotation, 'z', -P.hLz, k); pwL(ud.hipR.rotation, 'z', P.hRz, k);
  pwL(ud.kneeL.rotation, 'x', P.kL, k); pwL(ud.kneeR.rotation, 'x', P.kR, k);
  pwL(ud.ankleL.rotation, 'x', P.aL, k); pwL(ud.ankleR.rotation, 'x', P.aR, k);
  // brazos: los hombros siguen rápido, las muñecas y dedos con retraso (movimiento natural)
  pwL(ud.shL.rotation, 'x', P.sLx, k); pwL(ud.shR.rotation, 'x', P.sRx, k);
  pwL(ud.shL.rotation, 'z', -P.sLz, k); pwL(ud.shR.rotation, 'z', P.sRz, k);
  pwL(ud.elL.rotation, 'x', P.eL, k); pwL(ud.elR.rotation, 'x', P.eR, k);
  ud.wrL.rotation.x = pwSpr(e, 'wlx', P.wL, dt, 140, 11); ud.wrR.rotation.x = pwSpr(e, 'wrx', P.wR, dt, 140, 11);
  ud.wrL.rotation.z = pwSpr(e, 'wlz', -P.wL * 0.3, dt, 140, 11); ud.wrR.rotation.z = pwSpr(e, 'wrz', P.wR * 0.3, dt, 140, 11);
  for(const [dedos, pulgar, curl, splay, lado] of [[ud.fingL, ud.thumbL, P.curlL, P.splayL, -1], [ud.fingR, ud.thumbR, P.curlR, P.splayR, 1]]){
    dedos.forEach((d, i) => {
      pwL(d.prox.rotation, 'x', -curl * (0.8 + i * 0.07), kl); pwL(d.dist.rotation, 'x', -curl * (1.0 + i * 0.05), kl);
      pwL(d.prox.rotation, 'z', (i - 1.5) * splay * 0.5, kl);
    });
    pwL(pulgar.rotation, 'x', -curl * 0.6, kl);
  }
  // cabeza con resorte (rebota al frenar y al golpear)
  ud.head.rotation.x = pwSpr(e, 'hx', P.headRx - acc * 0.0006, dt, 120, 10);
  ud.head.rotation.y = pwSpr(e, 'hy', P.headRy, dt, 110, 11);
  ud.head.rotation.z = pwSpr(e, 'hz', P.headRz, dt, 110, 10);
  pwL(ud.neck.rotation, 'x', P.headRx * 0.25, k);
  // cara
  const F = ud.cara;
  pwL(F.jaw.rotation, 'x', P.jaw, Math.min(1, dt * 22));
  pwL(F.labios.scale, 'x', P.smile, kl);
  F.browL.rotation.z = pwSpr(e, 'bl', P.brow * 0.5, dt, 160, 14); F.browR.rotation.z = pwSpr(e, 'br', -P.brow * 0.5, dt, 160, 14);
  const pu = P.pupil + 0.0;
  F.pupilL.scale.x = F.pupilR.scale.x = pwMezcla(F.pupilL.scale.x, pu, kl);
  for(const m of F.ojoMats){ m.emissiveIntensity += (P.eyeGlow - m.emissiveIntensity) * kl; }
  // pelo y volantes
  const flow = clamp(e.vel / 60, 0, 1.4);
  const hairBack = P.hair * 0.5 + flow * 0.35;
  ud.hairL.rotation.z = pwSpr(e, 'hrl', 0.18 * P.hair, dt, 70, 5); ud.hairR.rotation.z = pwSpr(e, 'hrr', -0.18 * P.hair, dt, 70, 5);
  ud.hairL.rotation.x = pwSpr(e, 'hxl', -hairBack, dt, 60, 5); ud.hairR.rotation.x = pwSpr(e, 'hxr', -hairBack, dt, 60, 5);
  ud.hairBack.rotation.x = pwSpr(e, 'hb', -hairBack * 1.2, dt, 60, 5);
  ud.ruffle.rotation.x = pwSpr(e, 'rfx', -acc * 0.0009 + P.ruffle * 0.2, dt, 90, 5);
  ud.ruffle.rotation.z = pwSpr(e, 'rfz', ud.head.rotation.z * 0.25, dt, 90, 5);
  ud.ruffle.scale.setScalar(1 + P.ruffle * 0.08);
  ud.botones.rotation.x = pwSpr(e, 'bt', -acc * 0.0007, dt, 100, 6);
}

// =====================================================================
//  ARAÑA: ANIMACIÓN, PATAS CON CINEMÁTICA INVERSA Y SALTO
// =====================================================================
function pwAnimArana(e, ud, dt, ctx){
  const S = ud.sp, t = e.t, D = e.dash, unf = e.unfold;
  const mov = ctx.mov, enRango = ctx.enRango;
  const unfolding = ctx.modo === 'unfold';
  const k = Math.min(1, dt * 14);
  const air = D.fase === 2, agacha = D.fase === 1 ? pwSuave(D.t / 0.3) : 0;
  const aterriza = D.fase === 3 ? Math.exp(-D.t * 10) * Math.cos(D.t * 14) : 0;
  const bq = e.biteT > 0 ? 1 - e.biteT / PW_MORDISCO_DUR : -1;
  const idle = 1 - mov, esc = unfolding ? pwMezcla(0.5, 1, pwBackOut(unf)) : 1;

  // ----- cuerpo -----
  const wob = Math.sin(e.fasePaso * 2) * 1.3 * mov;
  let alturaObj = SP_BODY_BASE_Y + wob + idle * Math.sin(t * 2.2) * 0.6 - agacha * 8 - aterriza * 7;
  if(air){ const q = clamp(D.t / D.dur, 0, 1); alturaObj += 4 * 30 * q * (1 - q); }
  if(unfolding) alturaObj = pwMezcla(16, SP_BODY_BASE_Y, pwBackOut(unf));
  const y = pwSpr(e, 'by', alturaObj, dt, 220, 22);
  S.body.position.y = y;
  S.rig.scale.setScalar(esc);
  const giro = clamp(pwDif(e.rot, e.yawVis), -1, 1);
  const pitch = -0.04 + mov * 0.06 + (bq >= 0 ? (bq < 0.4 ? -0.18 * pwSuave(bq / 0.4) : 0.3 * pwSuave((bq - 0.4) / 0.2) * (1 - pwSuave((bq - 0.65) / 0.35))) : 0)
                - agacha * 0.14 + (air ? -0.22 : 0) + aterriza * 0.12 + (unfolding ? -0.35 * (1 - pwSuave(unf * 1.5)) : 0);
  S.body.rotation.x = pwSpr(e, 'bx', pitch, dt, 150, 14);
  S.body.rotation.z = pwSpr(e, 'bz', Math.sin(e.fasePaso) * 0.04 * mov - giro * 0.12, dt, 120, 12);
  S.abd.scale.set(1 + Math.sin(t * 2.6) * 0.012, 1 + Math.sin(t * 2.6) * 0.02, 1);
  if(unfolding) S.abd.scale.multiplyScalar(pwMezcla(0.55, 1, pwSuave(unf)));
  S.abd.rotation.x = pwSpr(e, 'abx', -e.acc * 0.0006 - (air ? 0.15 : 0), dt, 70, 6);

  // ----- cabeza: mira al Coloso, ruge al agacharse y abre la boca al morder -----
  const bear = clamp(pwDif(Math.atan2(npc.x - e.x, npc.z - e.z), e.yawVis), -0.8, 0.8);
  let jaw = 0.22 + Math.sin(t * 3) * 0.04, hrx = -0.12;
  if(agacha > 0){ jaw = 0.7 * agacha; hrx = -0.2; }
  if(bq >= 0){
    if(bq < 0.4){ jaw = pwMezcla(0.25, 1.0, pwSuave(bq / 0.4)); hrx = -0.35 * pwSuave(bq / 0.4); }
    else { const w = pwSuave((bq - 0.4) / 0.25); jaw = pwMezcla(1.0, 0.02, w); hrx = pwMezcla(-0.35, 0.5, w) * (1 - pwSuave((bq - 0.65) / 0.35)); }
  }
  if(unfolding){ const roar = pwSuave((unf - 0.15) / 0.3) * (1 - pwSuave((unf - 0.85) / 0.15)); jaw = 0.3 + 0.7 * roar; hrx = -0.45 * roar; }
  S.head.rotation.x = pwSpr(e, 'shx', hrx, dt, 140, 11);
  S.head.rotation.y = pwSpr(e, 'shy', bear * 0.55, dt, 90, 10);
  S.head.rotation.z = pwSpr(e, 'shz', Math.sin(t * 1.9) * 0.08 * idle, dt, 90, 10);
  S.cara.jaw.rotation.x = pwSpr(e, 'sj', jaw, dt, 260, 18);
  S.cara.labios.scale.x = 1.3;
  for(const m of S.cara.ojoMats) m.emissiveIntensity += ((agacha > 0 || bq >= 0 ? 1.6 : 0.9) - m.emissiveIntensity) * Math.min(1, dt * 10);
  S.cara.pupilL.scale.x = S.cara.pupilR.scale.x = 0.6;
  S.hairL.rotation.z = pwSpr(e, 'shl', 0.2 + mov * 0.1, dt, 70, 5); S.hairR.rotation.z = pwSpr(e, 'shr', -0.2 - mov * 0.1, dt, 70, 5);
  S.ruffle.rotation.x = pwSpr(e, 'srf', -e.acc * 0.0007 + (bq >= 0 ? 0.2 : 0), dt, 80, 5);
  S.torso.rotation.x = pwSpr(e, 'stx', 0.5 + (bq >= 0 && bq > 0.35 ? 0.2 : 0) - agacha * 0.1, dt, 120, 12);

  // ----- brazos-cuchilla: amenaza en reposo, tajo al golpear -----
  const prep = (enRango && e.atk <= 0 && e.cd > 0 && e.cd < 0.2) ? pwSuave(1 - e.cd / 0.2) : 0;
  const q = e.atk > 0 ? clamp(1 - e.atk / 0.25, 0, 1) : -1;
  const lado = e.nGolpes % 2 ? -1 : 1;
  const amen = enRango ? 1 : 0, sw = Math.sin(t * 1.8);
  let aL = -0.7 + sw * 0.12 * amen - mov * 0.3, aR = -0.7 - sw * 0.12 * amen - mov * 0.3, zL = 0.25, zR = 0.25, eL = -0.9, eR = -0.9;
  if(agacha > 0){ aL = aR = pwMezcla(aL, -2.4, agacha); zL = zR = 0.5; }
  if(air){ aL = aR = -2.2; zL = zR = 0.7; eL = eR = -0.5; }
  if(unfolding){ const w = pwSuave((unf - 0.2) / 0.5); aL = aR = pwMezcla(-0.2, -2.3, w) * (1 - pwSuave((unf - 0.8) / 0.2) * 0.6); zL = zR = pwMezcla(0.2, 0.9, w); }
  if(prep > 0 || q >= 0){
    const ataca = pwSuave(clamp(q * 1.7, 0, 1)), recup = q >= 0 ? pwSuave((q - 0.55) / 0.45) : 0;
    const ang = q < 0 ? pwMezcla(-0.7, -2.5, prep) : pwMezcla(-2.5, -0.35, ataca);
    if(lado > 0){ aL = ang; zL = 0.35 - (q >= 0 ? 0.35 * ataca : 0); eL = -0.6 + 0.3 * ataca; aR = pwMezcla(-0.7, -1.4, 1 - recup); }
    else { aR = ang; zR = 0.35 - (q >= 0 ? 0.35 * ataca : 0); eR = -0.6 + 0.3 * ataca; aL = pwMezcla(-0.7, -1.4, 1 - recup); }
  }
  pwL(S.armL.rotation, 'x', aL, k); pwL(S.armR.rotation, 'x', aR, k);
  pwL(S.armL.rotation, 'z', -zL, k); pwL(S.armR.rotation, 'z', zR, k);
  pwL(S.elbowL.rotation, 'x', eL, k); pwL(S.elbowR.rotation, 'x', eR, k);

  // ----- patas -----
  pwPatasArana(e, ud, dt, {air, agacha, unfolding, unf});
}

// ---------- mundo → coordenadas del cuerpo (inversa exacta de la jerarquía del modelo) ----------
function pwMundoACuerpo(e, S, wx, wy, wz, out){
  const yaw = e.yawVis, c = Math.cos(yaw), s = Math.sin(yaw);
  let x = wx - e.x, y = wy, z = wz - e.z;
  const lx = c * x - s * z, lz = s * x + c * z;
  const sc = S.rig.scale.x;
  x = lx / sc; z = lz / sc; y = y / sc - S.body.position.y;
  const R = S.body.rotation;
  // R = Rx * Ry * Rz  →  inversa: primero Rx⁻¹, luego Ry⁻¹, luego Rz⁻¹
  let a = Math.cos(-R.x), b = Math.sin(-R.x), y1 = y * a - z * b, z1 = y * b + z * a;
  a = Math.cos(-R.y); b = Math.sin(-R.y);
  const x2 = x * a + z1 * b, z2 = -x * b + z1 * a;
  a = Math.cos(-R.z); b = Math.sin(-R.z);
  out.x = x2 * a - y1 * b; out.y = x2 * b + y1 * a; out.z = z2;
  return out;
}

// pies: pasos reales con el pie clavado al suelo
function pwColocarPies(e, ud, restK, forzar){
  const S = ud.sp, c = Math.cos(e.yawVis), s = Math.sin(e.yawVis);
  for(const leg of S.legs){
    const U = leg.userData, r = SP_REST_OFFSETS[U.idx];
    const lx = U.side * r.x * restK, lz = r.z * restK;
    U.fx = e.x + c * lx + s * lz; U.fz = e.z - s * lx + c * lz; U.fy = 0; U.stepping = false;
  }
}

const _pwTmp = {x: 0, y: 0, z: 0};
function pwPatasArana(e, ud, dt, m){
  const S = ud.sp, c = Math.cos(e.yawVis), sn = Math.sin(e.yawVis);
  const unf = m.unfolding ? m.unf : 1;
  const restK = pwMezcla(0.4, 1, pwBackOut(unf));
  const vel = Math.hypot(e.vx, e.vz), ux = vel > 4 ? e.vx / vel : 0, uz = vel > 4 ? e.vz / vel : 0;
  const lead = clamp(vel * 0.18, 0, 18);
  const dur = clamp(0.3 - vel * 0.0022, 0.13, 0.26);
  const alcanceMax = (SP_FEMUR_LEN + SP_TIBIA_LEN) * 0.95;

  for(const leg of S.legs){
    const U = leg.userData, r = SP_REST_OFFSETS[U.idx];
    const lx = U.side * r.x * restK, lz = r.z * restK;
    const hx = e.x + c * lx + sn * lz, hz = e.z - sn * lx + c * lz;          // casa del pie en el mundo

    if(m.air || m.unfolding){
      // en el aire o desplegándose: el pie va a su lugar (recogido en el salto)
      const kx = m.air ? 0.55 : 1;
      const tx = e.x + (hx - e.x) * kx, tz = e.z + (hz - e.z) * kx, ty = m.air ? 20 : Math.sin(unf * Math.PI) * 10;
      const kk = Math.min(1, dt * (m.air ? 16 : 20));
      U.fx += (tx - U.fx) * kk; U.fz += (tz - U.fz) * kk; U.fy += (ty - U.fy) * kk; U.stepping = false;
    } else if(U.stepping){
      U.p += dt / U.dur;
      const q = Math.min(1, U.p), k = pwSuave(q);
      const bx = hx + ux * lead, bz = hz + uz * lead;
      U.fx = U.ax + (bx - U.ax) * k; U.fz = U.az + (bz - U.az) * k;
      U.fy = Math.sin(q * Math.PI) * SP_STEP_H;
      if(q >= 1){ U.stepping = false; U.fy = 0; }
    } else {
      U.fy += (0 - U.fy) * Math.min(1, dt * 20);
      const d = Math.hypot(U.fx - hx, U.fz - hz);
      const ocupado = U.vecinos.some(v => v.userData.stepping);
      // ¿el pie se está quedando sin alcance?
      pwMundoACuerpo(e, S, U.fx, 0 + SP_BLADE, U.fz, _pwTmp);
      const hxl = U.side * SP_HIP_X, hyl = -2, hzl = SP_HIP_Z[U.idx];
      const casiFuera = Math.hypot(_pwTmp.x - hxl, _pwTmp.y - hyl, _pwTmp.z - hzl) > alcanceMax;
      if(casiFuera || (d > SP_UMBRAL && (!ocupado || d > SP_UMBRAL * 1.8))){
        U.stepping = true; U.p = 0; U.ax = U.fx; U.az = U.fz; U.dur = dur;
      }
    }

    // cinemática inversa en el espacio del cuerpo
    pwMundoACuerpo(e, S, U.fx, U.fy + SP_BLADE, U.fz, _pwTmp);
    pwResolverPata(leg, _pwTmp.x, _pwTmp.y, _pwTmp.z);
  }
}

// IK analítica de 2 huesos: rodilla hacia arriba, cuchilla siempre apuntando al suelo
function pwResolverPata(leg, tx, ty, tz){
  const U = leg.userData, hx = U.side * SP_HIP_X, hy = -2, hz = SP_HIP_Z[U.idx];
  const dx = tx - hx, dy = ty - hy, dz = tz - hz;
  const horiz = Math.hypot(dx, dz), alto = -dy;
  const L = SP_FEMUR_LEN, M = SP_TIBIA_LEN;
  const D = clamp(Math.hypot(horiz, alto), Math.abs(L - M) + 2, L + M - 1.5);
  const phi = Math.atan2(alto, horiz);
  const A = Math.acos(clamp((L * L + D * D - M * M) / (2 * L * D), -1, 1));
  const B = Math.acos(clamp((L * L + M * M - D * D) / (2 * L * M), -1, 1));
  const th1 = phi - A, th2 = Math.PI - B;
  leg.rotation.y = Math.atan2(dx, dz);
  U.femur.rotation.x = th1; U.tibia.rotation.x = th2;
  U.blade.rotation.x = Math.PI / 2 - (th1 + th2);
}

// =====================================================================
//  MODELO: CABEZA, VOLANTES, MANOS
// =====================================================================
const PW_PIEL = 0xf4ece2, PW_TELA = 0xe6decb, PW_TELA2 = 0xd3c9b1, PW_ROJO = 0xc94a38, PW_NARANJA = 0xd94324;

function pwVolantes(radio, capas, n){
  const g = new THREE.Group(), c1 = 0xe8e0cc, c2 = 0xf7f2e6;
  for(let c = 0; c < capas; c++){
    const cnt = n || 9, r = radio + c * 1.3;
    for(let i = 0; i < cnt; i++){
      const a = (i / cnt) * Math.PI * 2 + c * 0.3;
      const p = part(sph(radio * 0.37, 5), (i + c) % 2 === 0 ? c1 : c2, Math.cos(a) * r, c * 1.4, Math.sin(a) * r);
      p.scale.set(1.15, 0.7, 1.15); g.add(p);
    }
  }
  g.add(part(cyl(radio + 0.3, radio + 0.3, 0.7, 12), PW_ROJO, 0, -0.9, 0));
  return g;
}

function pwMano(lado){
  const g = new THREE.Group();
  g.add(part(box(3.6, 3.0, 1.9), PW_PIEL, 0, -1.5, 0));
  const dedos = [], xs = [-1.25, -0.42, 0.42, 1.25], largos = [2.4, 2.9, 2.8, 2.2];
  xs.forEach((x, i) => {
    const prox = new THREE.Group(); prox.position.set(x, -3.0, 0);
    prox.add(part(box(0.85, largos[i], 0.85), PW_PIEL, 0, -largos[i] / 2, 0));
    const dist = new THREE.Group(); dist.position.set(0, -largos[i], 0);
    dist.add(part(box(0.75, largos[i] * 0.9, 0.75), PW_PIEL, 0, -largos[i] * 0.45, 0));
    const una = part(cone(0.5, 1.3, 4), 0x2a1218, 0, -largos[i] * 0.9 - 0.4, 0); una.rotation.x = Math.PI; dist.add(una);
    prox.add(dist); g.add(prox); dedos.push({prox, dist});
  });
  const pulgar = new THREE.Group(); pulgar.position.set(lado * 1.9, -0.9, 0.4); pulgar.rotation.z = -lado * 0.7;
  pulgar.add(part(box(0.9, 2.4, 0.9), PW_PIEL, 0, -1.2, 0));
  g.add(pulgar);
  return {g, dedos, pulgar};
}

// cabeza con frente abultada, pelo rojo, ojos amarillos de pupila vertical, líneas pintadas y sonrisa con dientes
function pwCabeza(escala, grande){
  const head = new THREE.Group(); head.scale.setScalar(escala);
  const rojo = 0xb01222, rojoOsc = 0x4a0a12;
  const craneo = part(sph(7.4, 12), PW_PIEL, 0, 0, 0); craneo.scale.set(1, 1.1, 0.98); head.add(craneo);
  const frente = part(sph(4.4, 9), PW_PIEL, 0, 4.7, 4.2); frente.scale.set(1.35, 0.8, 0.8); head.add(frente);
  head.add(part(sph(2.8, 7), PW_PIEL, -4.6, -1.4, 5.2), part(sph(2.8, 7), PW_PIEL, 4.6, -1.4, 5.2));
  for(const sx of [-1, 1]){ const o = part(sph(1.6, 6), PW_PIEL, sx * 7.4, -0.2, 0.2); o.scale.set(0.5, 1.2, 0.9); head.add(o); }

  // cejas
  const mkBrow = sx => { const g = new THREE.Group(); g.position.set(sx * 3.1, 4.0, 6.9); g.add(part(box(3.8, 0.8, 1.2), 0x4a0a0a, 0, 0, 0)); head.add(g); return g; };
  const browL = mkBrow(-1), browR = mkBrow(1);

  // ojos amarillos con pupila vertical
  const ojoMats = [], pupilas = [];
  for(const sx of [-1, 1]){
    const mat = new THREE.MeshStandardMaterial({color: 0xffd24c, emissive: 0xffb300, emissiveIntensity: 0.7, roughness: 0.3});
    ojoMats.push(mat);
    const ojo = new THREE.Mesh(sph(1.95, 9), mat); ojo.scale.set(1, 1.1, 0.62); ojo.position.set(sx * 3.1, 1.6, 6.45); head.add(ojo);
    const pu = part(box(0.55, 1.9, 0.5), 0x120406, 0, 0, 1.2); ojo.add(pu); pupilas.push(pu);
  }
  // líneas rojas pintadas del ojo a la boca
  for(const sx of [-1, 1]){
    const l = part(box(0.8, 6.0, 0.4), rojo, sx * 3.5, -1.7, 7.0); l.rotation.z = -sx * 0.1; head.add(l);
    const r2 = part(box(0.8, 2.4, 0.4), rojo, sx * 3.9, 2.6, 6.9); r2.rotation.z = sx * 0.1; head.add(r2);
  }
  head.add(part(sph(1.5, 8), 0xd42a2a, 0, -0.5, 7.6));                              // nariz roja

  // boca: cavidad, labios y dientes; la mandíbula se abre
  head.add(part(box(8.8, 3.6, 2.4), rojoOsc, 0, -3.5, 5.7));
  const labios = new THREE.Group(); labios.position.set(0, -3.4, 6.6); head.add(labios);
  const pts = []; for(let i = -4; i <= 4; i++) pts.push([i * 1.2, 0.12 * i * i - 0.4]);
  for(let i = 0; i < pts.length - 1; i++){
    const [x1, y1] = pts[i], [x2, y2] = pts[i + 1], len = Math.hypot(x2 - x1, y2 - y1) + 0.2, ang = Math.atan2(y2 - y1, x2 - x1);
    const lb = part(box(len, 0.85, 0.9), rojo, (x1 + x2) / 2, (y1 + y2) / 2, 0); lb.rotation.z = ang; labios.add(lb);
  }
  const nDientes = grande ? 9 : 7;
  for(let i = 0; i < nDientes; i++){
    const x = (i - (nDientes - 1) / 2) * (9.2 / nDientes), y = 0.12 * Math.pow(x / 1.2, 2) - 0.4;
    const d = part(cone(0.62, grande ? 2.8 : 2.0, 4), 0xfaf7ee, x, y - 1.0, 0.1); d.rotation.x = Math.PI; labios.add(d);
  }
  const jaw = new THREE.Group(); jaw.position.set(0, -3.4, 3.4); head.add(jaw);
  jaw.add(part(box(8.8, 3.2, 6.2), PW_PIEL, 0, -1.7, 2.6), part(box(7.6, 0.9, 1.0), rojo, 0, -0.3, 5.6));
  jaw.add(part(sph(2.2, 7), 0xc9577e, 0, -0.9, 3.2));
  for(let i = 0; i < nDientes - 1; i++){
    const x = (i - (nDientes - 2) / 2) * (8.4 / nDientes);
    jaw.add(part(cone(0.55, grande ? 2.4 : 1.7, 4), 0xfaf7ee, x, 0.3, 5.4));
  }

  // pelo rojo a los lados y atrás
  const mkHair = sx => {
    const g = new THREE.Group(); g.position.set(sx * 5.8, 4.6, -0.4); head.add(g);
    const cols = [0xd94b26, 0xb83a1d, 0xe85a2a, 0x9c2817, 0xd94b26];
    for(let i = 0; i < 5; i++){
      const len = 7 + (i % 3) * 2.2, pv = new THREE.Group();
      pv.rotation.z = -sx * (0.55 + i * 0.22); pv.rotation.x = (i - 2) * 0.18;
      pv.add(part(cone(2.2 - i * 0.15, len, 5), cols[i], 0, len / 2 - 0.5, 0)); g.add(pv);
    }
    return g;
  };
  const hairL = mkHair(-1), hairR = mkHair(1);
  const hairBack = new THREE.Group(); hairBack.position.set(0, 6.5, -3.5); head.add(hairBack);
  for(let i = 0; i < 4; i++){
    const pv = new THREE.Group(); pv.rotation.x = -0.5 - i * 0.12; pv.rotation.z = (i - 1.5) * 0.35;
    pv.add(part(cone(1.9, 7 + (i % 2) * 2, 5), i % 2 ? 0xb83a1d : 0xd94b26, 0, 3.5, 0)); hairBack.add(pv);
  }
  if(grande){                                                                         // ojitos rojos de araña
    for(let i = 0; i < 4; i++){
      head.add(glow(sph(0.8, 6), 0xff2a3c, (i % 2 ? 1 : -1) * (1.6 + (i > 1 ? 2.2 : 0)), 7.0 + (i > 1 ? 0.8 : 0), 5.2));
    }
  }
  return {head, hairL, hairR, hairBack, cara: {jaw, labios, browL, browR, pupilL: pupilas[0], pupilR: pupilas[1], ojoMats}};
}

// =====================================================================
//  MODELO: PAYASO
// =====================================================================
function buildPennywise(){
  const out = new THREE.Group(), yawRig = new THREE.Group();
  out.add(yawRig);
  const cl = pwBuildPayaso();
  yawRig.add(cl.root);
  const sp = pwBuildArana();
  sp.rig.visible = false;
  yawRig.add(sp.rig);
  out.userData = Object.assign({h: 58, yawRig, sp}, cl.refs);
  return out;
}

function pwBuildPayaso(){
  const root = new THREE.Group(), raiz = new THREE.Group();
  raiz.scale.setScalar(PW_CLOWN_ESC); root.add(raiz);
  const tela = PW_TELA, tela2 = PW_TELA2, rojo = PW_ROJO, naranja = PW_NARANJA, zapato = 0x25181d;
  const G = () => new THREE.Group();

  // ---- pelvis y cinturón ----
  const pelvis = G(); pelvis.position.set(0, 18.4, 0); raiz.add(pelvis);
  pelvis.add(part(box(15.2, 2.4, 9.2), 0x8f2a20, 0, 1.6, 0), part(box(3.2, 2.6, 0.6), 0xe0b84a, 0, 1.6, 4.7));
  for(const sx of [-1, 1]){ const b = part(sph(5.4, 8), tela2, sx * 4.4, -1.8, 0); b.scale.set(1, 0.95, 0.95); pelvis.add(b); }

  // ---- piernas: pantalones holgados, rodilla, tobillo y zapatos enormes ----
  const crearPierna = sx => {
    const hip = G(); hip.position.set(sx * 5.0, -1.5, 0); pelvis.add(hip);
    const muslo = part(sph(5.0, 8), tela, 0, -3.4, 0); muslo.scale.set(1.08, 1.28, 1.0); hip.add(muslo);
    const knee = G(); knee.position.set(0, -6.5, 0); hip.add(knee);
    knee.add(part(sph(2.8, 6), tela2, 0, 0, 0.4));
    const sh = part(sph(4.1, 8), tela2, 0, -3.2, 0.2); sh.scale.set(1, 1.5, 0.95); knee.add(sh);
    const vol = pwVolantes(3.4, 1, 7); vol.position.y = -6.0; knee.add(vol);
    const ankle = G(); ankle.position.set(0, -6.5, 0); knee.add(ankle);
    const zap = part(sph(4.6, 9), zapato, 0, -1.2, 3.2); zap.scale.set(1, 0.58, 1.95); ankle.add(zap);
    const punta = part(cone(2.2, 4, 5), zapato, 0, -0.4, 9.4); punta.rotation.x = Math.PI / 2 - 0.35; ankle.add(punta);
    ankle.add(part(sph(1.6, 6), naranja, 0, 0.9, 1.4), part(box(5, 0.5, 5.6), rojo, 0, -0.2, 3.6));
    return {hip, knee, ankle};
  };
    const pL = crearPierna(-1), pR = crearPierna(1);

  // ---- torso ----
  const torso = G(); torso.position.set(0, 1.5, 0); pelvis.add(torso);
  torso.add(part(cyl(7.0, 8.6, 9, 10), tela, 0, 4.5, 0), part(cyl(8.7, 8.7, 0.9, 10), rojo, 0, 0.3, 0));
  const chest = G(); chest.position.set(0, 9, 0); torso.add(chest);
  chest.add(part(cyl(7.8, 9.4, 10, 10), tela, 0, 5, 0));
  const botones = G(); chest.add(botones);
  [[7.8, 8.7], [3.6, 9.1], [-0.6, 9.3]].forEach(([y, z]) => {
    botones.add(part(sph(2.0, 7), naranja, 0, y, z), glow(sph(0.55, 5), 0xffb27a, 0.5, y + 0.6, z + 1.5));
    botones.add(part(cyl(2.6, 2.6, 0.4, 8), rojo, 0, y, z - 1.2));
  });
  for(const sx of [-1, 1]) chest.add(part(box(0.7, 9, 0.5), rojo, sx * 3.3, 5, 9.15));         // ribetes

  // ---- brazos con hombreras, codos, volantes de puño, manos y dedos ----
  const crearBrazo = lado => {
    const sh = G(); sh.position.set(lado * 10.2, 8.4, 0); chest.add(sh);
    sh.add(part(sph(4.4, 8), tela, 0, 0, 0), part(sph(1.5, 6), naranja, lado * 3.4, 0.6, 0));
    sh.add(part(box(3.9, 7.5, 3.9), tela, 0, -3.75, 0));
    const el = G(); el.position.set(0, -7.5, 0); sh.add(el);
    el.add(part(sph(2.2, 6), tela2, 0, 0, 0), part(box(3.5, 7, 3.5), tela, 0, -3.5, 0));
    const vc = pwVolantes(2.7, 1, 6); vc.position.y = -6.6; el.add(vc);
    const wr = G(); wr.position.set(0, -7.1, 0); el.add(wr);
    const mano = pwMano(lado); wr.add(mano.g);
    return {sh, el, wr, mano};
  };
  const bL = crearBrazo(-1), bR = crearBrazo(1);

  // ---- cuello, golilla y cabeza ----
  const neck = G(); neck.position.set(0, 10, 0); chest.add(neck);
  neck.add(part(cyl(2.4, 2.8, 3.4, 8), PW_PIEL, 0, 1.7, 0));
  const ruffle = G(); ruffle.position.set(0, -0.2, 0); chest.add(ruffle); ruffle.position.y = 9.6;
  const col = pwVolantes(8.2, 3, 11); ruffle.add(col);
  const cab = pwCabeza(1, false);
  cab.head.position.set(0, 9.8, 0.4); neck.add(cab.head);

  // ---- globo rojo con hilo (solo mientras baja) ----
  const globoRig = G(); globoRig.position.set(10.2, 55, 0); raiz.add(globoRig);
  const hilo = part(cyl(0.18, 0.18, 34, 4), 0xf2f2f2, 0, 17, 0); hilo.castShadow = false; globoRig.add(hilo);
  const bolaMat = new THREE.MeshStandardMaterial({color: 0xd91e2a, roughness: 0.2, metalness: 0.15, emissive: 0x400508, emissiveIntensity: 0.55});
  const globoBola = new THREE.Mesh(sph(13, 14), bolaMat); globoBola.scale.set(1, 1.2, 1); globoBola.position.y = 49; globoRig.add(globoBola);
  globoRig.add(part(cone(1.6, 2.4, 6), 0xb0141f, 0, 34.8, 0), glow(sph(2.6, 6), 0xff8d95, -4.4, 56, 5.4));
  globoRig.visible = false;

  const refs = {
    raiz, pelvis, torso, chest, neck, botones, ruffle,
    head: cab.head, hairL: cab.hairL, hairR: cab.hairR, hairBack: cab.hairBack, cara: cab.cara,
    hipL: pL.hip, hipR: pR.hip, kneeL: pL.knee, kneeR: pR.knee, ankleL: pL.ankle, ankleR: pR.ankle,
    shL: bL.sh, shR: bR.sh, elL: bL.el, elR: bR.el, wrL: bL.wr, wrR: bR.wr,
    fingL: bL.mano.dedos, fingR: bR.mano.dedos, thumbL: bL.mano.pulgar, thumbR: bR.mano.pulgar,
    globoRig, globoBola
  };
  return {root, refs};
}

// =====================================================================
//  MODELO: ARAÑA
// =====================================================================
function pwCuchilla(){
  const g = new THREE.Group();                       // apunta hacia -y
  const hueso = 0xe9e4da, sangre = 0xb0101e;
  const base = part(cone(3.4, 14, 4), hueso, 0, -7, 0); base.rotation.x = Math.PI; g.add(base);
  const punta = part(cone(2.2, 10, 4), sangre, 0, -17.5, 0); punta.rotation.x = Math.PI; g.add(punta);
  const filo = glow(cone(1.5, 11, 4), 0xff2a3c, 0, -18.5, 0.9); filo.rotation.x = Math.PI; g.add(filo);
  g.add(part(cyl(3.9, 3.9, 1.6, 8), 0x5a1018, 0, 0.5, 0));
  g.add(glow(sph(0.8, 5), 0xff2a3c, 0.6, -13, 1.4));
  return g;
}

function pwCrearPataArana(side, idx){
  const leg = new THREE.Group();
  leg.position.set(side * SP_HIP_X, -2, SP_HIP_Z[idx]);
  const oscuro = 0x2a2128, hueso = 0xe3dccb, rojo = 0x7a1822;
  leg.add(part(sph(5.4, 7), oscuro, 0, 0, 0));
  const femur = new THREE.Group(); leg.add(femur);
  const seg = (parent, z0, len, r0, r1, col) => {
    const m = part(cyl(r1, r0, len, 6), col, 0, 0, z0 + len / 2); m.rotation.x = Math.PI / 2; parent.add(m);
  };
  const lf = SP_FEMUR_LEN / 3;
  seg(femur, 0, lf, 3.9, 3.7, hueso); seg(femur, lf, lf, 3.7, 3.4, oscuro); seg(femur, 2 * lf, lf, 3.4, 3.1, hueso);
  for(let i = 0; i < 3; i++){ const sp = part(cone(1.0, 3.6, 4), rojo, 0, 3.6, 7 + i * 13); femur.add(sp); }
  femur.add(part(sph(4.0, 7), oscuro, 0, 0, SP_FEMUR_LEN));
  const tibia = new THREE.Group(); tibia.position.set(0, 0, SP_FEMUR_LEN); femur.add(tibia);
  const lt = SP_TIBIA_LEN / 3;
  seg(tibia, 0, lt, 3.1, 2.7, oscuro); seg(tibia, lt, lt, 2.7, 2.3, hueso); seg(tibia, 2 * lt, lt, 2.3, 1.9, oscuro);
  for(let i = 0; i < 4; i++){ const sp = part(cone(0.8, 3.2, 4), rojo, 0, 2.6, 6 + i * 10); tibia.add(sp); }
  const blade = new THREE.Group(); blade.position.set(0, 0, SP_TIBIA_LEN); tibia.add(blade);
  const cu = pwCuchilla(); cu.rotation.x = -Math.PI / 2; blade.add(cu);              // -y → +z
  leg.userData = {side, idx, femur, tibia, blade, fx: 0, fy: 0, fz: 0, stepping: false, p: 0, dur: 0.2, ax: 0, az: 0, vecinos: []};
  return leg;
}

function pwBuildArana(){
  const rig = new THREE.Group(), body = new THREE.Group();
  body.position.set(0, SP_BODY_BASE_Y, 0); rig.add(body);
  const oscuro = 0x2c2530, rojo = 0xb0101e;

  // abdomen con bandas, mancha roja y espinerets
  const abd = new THREE.Group(); abd.position.set(0, 2, -26); body.add(abd);
  const ab = part(sph(20, 10), oscuro, 0, 0, 0); ab.scale.set(1.08, 0.9, 1.28); abd.add(ab);
  for(let i = 0; i < 4; i++){
    const b = part(new THREE.TorusGeometry(15.5 - Math.abs(i - 1.5) * 2.6, 0.9, 5, 14), 0x4a3a44, 0, 1, -14 + i * 9); b.rotation.y = Math.PI / 2; abd.add(b);
  }
  abd.add(glow(sph(3.2, 6), 0xff2a3c, 0, 16.5, -3), glow(sph(2.4, 6), 0xff2a3c, 0, 15, 4));
  for(let i = 0; i < 3; i++){ const sp = part(cone(2.2, 7, 5), 0x3a2a34, (i - 1) * 3.4, -1, -27); sp.rotation.x = -Math.PI / 2 - 0.2; abd.add(sp); }
  body.add(part(sph(13, 9), oscuro, 0, 3, -3), part(cyl(7, 9, 8, 8), oscuro, 0, 6, 6));

  // torso del payaso que emerge del lomo
  const torso = new THREE.Group(); torso.position.set(0, 8, 10); torso.rotation.x = 0.5; body.add(torso);
  torso.add(part(cyl(8.1, 9.6, 20, 10), PW_TELA, 0, 10, 0), part(cyl(9.8, 9.8, 1, 10), 0x8f2a20, 0, 1, 0));
  [[15.5, 9.2], [10, 9.7], [4.5, 9.9]].forEach(([y, z]) => { torso.add(part(sph(2.2, 7), PW_NARANJA, 0, y, z)); });
  const ruffle = new THREE.Group(); ruffle.position.set(0, 20, 1); torso.add(ruffle);
  ruffle.add(pwVolantes(9.4, 3, 12));
  const cab = pwCabeza(1.22, true);
  cab.head.position.set(0, 26, 2); torso.add(cab.head);

  // brazos con cuchillas (hombro, codo, antebrazo)
  const brazo = lado => {
    const a = new THREE.Group(); a.position.set(lado * 14, 24, 13); body.add(a);
    a.add(part(sph(4.8, 8), PW_TELA, 0, 0, 0), part(box(4.6, 11, 4.6), PW_TELA, 0, -5.5, 0));
    const el = new THREE.Group(); el.position.set(0, -11, 0); a.add(el);
    el.add(part(sph(3.0, 6), PW_TELA2, 0, 0, 0), part(box(4.0, 11, 4.0), PW_TELA, 0, -5.5, 0));
    const vc = pwVolantes(3.2, 1, 6); vc.position.y = -10.5; el.add(vc);
    const cu = pwCuchilla(); cu.position.y = -11; el.add(cu);
    return {a, el};
  };
  const bL = brazo(-1), bR = brazo(1);

  // 8 patas
  const legs = [];
  for(const side of [-1, 1]) for(let i = 0; i < 4; i++){ const l = pwCrearPataArana(side, i); body.add(l); legs.push(l); }
  legs.forEach(l => {                                                                  // vecinos para no levantar demasiadas a la vez
    const U = l.userData;
    U.vecinos = legs.filter(o => o !== l && ((o.userData.idx === U.idx && o.userData.side !== U.side) || (o.userData.side === U.side && Math.abs(o.userData.idx - U.idx) === 1)));
  });

  return {rig, body, abd, torso, ruffle, head: cab.head, hairL: cab.hairL, hairR: cab.hairR, cara: cab.cara,
          armL: bL.a, armR: bR.a, elbowL: bL.el, elbowR: bR.el, legs};
}
