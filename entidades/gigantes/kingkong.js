// =====================================================================
//  ENTIDAD: KING KONG (titán simio)  —  v5
// =====================================================================
//  CÓMO FUNCIONA
//  - Modelo low-poly jerárquico. Las piezas estáticas de cada articulación
//    se fusionan en UNA sola malla (mucho detalle, pocas llamadas de dibujo).
//  - Brazos y piernas usan cinemática inversa de 2 huesos (IK): los puños
//    tocan de verdad el pecho y el suelo, y los pies no resbalan al andar.
//  - Estados: caida -> aterriza -> rugido (el Coloso lo ignora) -> normal
//             -> slam / transf (hacha) -> muerte.
//  - Todos los efectos crean y liberan su propia geometría y material.
//
//  CONSTANTES AJUSTABLES (visuales). El equilibrio (vida, daño, cadencia,
//  velocidad, alcance) está en window.ENTIDADES.kingkong, más abajo.
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

const KK_ESC = 1.4;            // escala del modelo (define su altura)
const KK_LIM = 98;             // límite de movimiento dentro de la arena
const KK_PARED = 177;          // ningún efecto pasa de esta distancia
const KK_ZANCADA = 20;         // longitud del paso (unidades del modelo)
const KK_APOYO = 0.6;          // fracción del ciclo con el pie en el suelo
const KK_GRIETA_CAIDA = 102;   // radio de la grieta al aterrizar
const KK_GRIETA_MUERTE = 84;   // radio de la grieta al arrodillarse
const KK_GOLPE_PECHO = 0.18;   // segundos entre golpes de pecho
const KK_T_MUERTE = 6.0;       // duración total de la animación de muerte

window.ENTIDADES.kingkong = {
  nombre: 'King Kong',
  alias: ['king kong', 'kingkong', 'kong', 'gorila gigante', 'simio gigante', 'mono gigante', 'king kon', 'kinkong'],
  descripcion: 'titán simio que cae del cielo; al 40% de vida recibe un hacha azul y su daño sube a 120',
  tipo: 'unidad', hp: 3400, dmg: 105, rate: 1.4, rng: 12, spd: 34, r: 34,

  // movimiento propio (misma velocidad) y margen para que no toque los muros
  movimientoPropio: true, spawnPadding: 80,

  CAIDA_ALTURA: 360, CAIDA_TIEMPO: 1.0, AGACHADO_T: 0.7, RUGIDO_T: 2.5,
  GRIETAS_VIDA: 4.5, SISMICO_CADA: 4.5, DANO_SISMICO: 140,
  FASE2_VIDA: 0.4, DANO_FASE2: 120, RATE_FASE2: 0.7,

  build: buildKingKong,

  init(e){
    e.estado = 'caida'; e.te = 0; e.spd = 0; e.busy = true;
    e.ignoradoPorColoso = true;            // intocable durante la entrada
    e.x = clamp(e.x, -KK_LIM, KK_LIM); e.z = clamp(e.z, -KK_LIM, KK_LIM);
    e.fase = 0; e.vel = 0; e.lx = e.x; e.lz = e.z; e.cuad = 0;
    e.slamCd = this.SISMICO_CADA - 1; e.slamHecho = false; e.slamTipo = 0; e.slamN = 0;
    e.atq = null; e.atqT = 0; e.atqUlt = -1; e.atqHecho = false;
    e.fase2 = false; e.hachaT = -1; e.transfRayo = false; e.transfAro = 0;
    e.golpeT = 0; e.hpPrev = e.hp; e.golpeN = -1; e.burlaT = 0; e.burlaCd = 2;
    e.parpadeo = rnd(1.5, 3.5); e.finLimpio = false; e.evento = null;
    e.fxTok = {vivo: true};
    e.rot = kkAnguloIntro(e);
    e.mesh.rotation.y = e.rot;
    if(e.lab) e.lab.visible = false;
    const md = e.mesh.userData;
    md.C = kkPoseNueva(); md.P = kkPoseNueva();
    md.C.rootY = this.CAIDA_ALTURA;
    md.raiz.position.y = this.CAIDA_ALTURA;
    md.estela = kkCrearEstela();
    kkSombraCaida(e.x, e.z, this.CAIDA_TIEMPO, e.fxTok);
    log('🦍 ¡King Kong cae a la arena!');
  },

  onBeforeKill(e){
    if(e.estado === 'muerte') return true;
    const md = e.mesh.userData;
    e.estado = 'muerte'; e.te = 0; e.atq = null; e.atk = 0;
    e.ignoradoPorColoso = true; e.hpRespaldo = 0; e.dmg = 0; e.spd = 0;
    e.muerteRug = false; e.muerteRod = false; e.muerteOnda = 0; e.muerteMota = 0;
    e.golpeT = 0.35;
    if(e.lab) e.lab.visible = false;
    md.estela.visible = false;
    boom(e.x, 75, e.z, kkRadio(e.x, e.z, 45), 0xffd9a0, 0.4);
    shake = Math.max(shake, 0.5);
    log('🦍 King Kong ha sido derrotado...');
    return true;
  },

  onDestroy(e){
    // Si se destruye sin terminar su animación (reinicio), se ocultan sus efectos.
    if(!e.finLimpio && e.fxTok) e.fxTok.vivo = false;
    const md = e.mesh.userData;
    if(md.estela){
      scene.remove(md.estela); md.estela.geometry.dispose(); md.estela.material.dispose(); md.estela = null;
    }
    const geos = new Set(), mats = new Set();
    e.mesh.traverse(o => {
      if(o.geometry) geos.add(o.geometry);
      if(o.material) mats.add(o.material);
    });
    geos.forEach(g => g.dispose()); mats.forEach(m => m.dispose());
    if(e.lab && e.lab.material) e.lab.material.dispose();
  },

  update(e, dt){
    const def = this, md = e.mesh.userData;
    dt = Math.min(dt, 0.05);
    e.te += dt;
    if(e.golpeT > 0) e.golpeT -= dt;
    if(e.hp < e.hpPrev && e.estado !== 'muerte') e.golpeT = 0.3;
    e.hpPrev = e.hp;

    const dx = npc.x - e.x, dz = npc.z - e.z, d = Math.hypot(dx, dz) || 1;
    const haciaNpc = Math.atan2(dx, dz);
    e.moving = false; e.evento = null;

    if(e.estado === 'caida'){
      e.rot = kkAnguloIntro(e);
      if(e.te >= def.CAIDA_TIEMPO) kkAterrizar(e, def);
    } else if(e.estado === 'aterriza'){
      e.rot = turn(e.rot, kkAnguloIntro(e), Math.min(1, dt * 4));
      if(e.te >= def.AGACHADO_T){ e.estado = 'rugido'; e.te = 0; e.golpeN = -1; }
    } else if(e.estado === 'rugido'){
      // Mira hacia la cámara para que se vea el pecho; al final encara al Coloso
      const meta = e.te > def.RUGIDO_T - 0.65 ? haciaNpc : kkAnguloIntro(e);
      e.rot = turn(e.rot, meta, Math.min(1, dt * 6));
      if(e.te >= def.RUGIDO_T){
        e.estado = 'normal'; e.te = 0; e.cd = 0.4;
        e.ignoradoPorColoso = false;      // ahora el Coloso ya puede atacarlo
        e.hpRespaldo = e.hp;
      }
    } else if(e.estado === 'normal'){
      kkComportamiento(e, def, dt, d, haciaNpc);
    } else if(e.estado === 'slam'){
      if(e.te < 0.55 && !npc.dead) e.rot = turn(e.rot, haciaNpc, Math.min(1, dt * 8));
      if(e.te >= 0.7 && !e.slamHecho){ e.slamHecho = true; e.evento = 'sismo'; }
      if(e.te >= 1.15){ e.estado = 'normal'; e.te = 0; }
    } else if(e.estado === 'transf'){
      if(!npc.dead) e.rot = turn(e.rot, haciaNpc, Math.min(1, dt * 5));
      kkTransformacion(e, def, md);
    } else if(e.estado === 'muerte'){
      kkMuerte(e, md);
    }

    e.busy = true;   // los ataques los gestiona King Kong (sincronizados con la animación)
    e.spd = e.estado === 'normal' ? def.spd : 0;

    // velocidad real y fase de la marcha (sin patinar)
    const paso = Math.hypot(e.x - e.lx, e.z - e.lz);
    e.lx = e.x; e.lz = e.z;
    e.vel += (paso / Math.max(dt, 1e-3) - e.vel) * Math.min(1, dt * 9);
    const faseAnt = e.fase;
    if(paso > 0.001) e.fase += paso / (KK_ZANCADA / KK_APOYO * KK_ESC);
    const mov = clamp(e.vel / def.spd, 0, 1);

    // pose objetivo -> suavizado -> huesos
    const P = md.P;
    const ritmo = kkPose(e, def, P, mov, d);
    kkSuavizar(md.C, P, ritmo, dt);
    kkAplicar(e, md, md.C);

    // posición real antes de calcular puntos del mundo
    e.mesh.position.set(e.x, e.atk > 0 ? 6 : 0, e.z);
    e.mesh.rotation.y = e.rot;
    e.mesh.updateMatrixWorld(true);

    kkEventos(e, def, md, mov, faseAnt);
    kkSecundario(e, md, dt);
    if(!ents.includes(e)) return;
    if(e.estado === 'muerte' && e.te >= KK_T_MUERTE){
      e.finLimpio = true;
      dropEnt(e);
    }
  },

  info(e){
    if(e.estado === 'caida') return 'cayendo del cielo';
    if(e.estado === 'muerte') return 'cayendo derrotado';
    if(e.fase2) return 'furia: hacha azul, ' + this.DANO_FASE2 + ' de daño cada ' + this.RATE_FASE2 + ' s';
    return 'golpe sísmico en ' + Math.max(0, e.slamCd).toFixed(0) + ' s';
  }
};

// =====================================================================
//  UTILIDADES
// =====================================================================
const kkSuave = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const kkMezcla = (a, b, t) => a + (b - a) * t;
const kkTramo = (t, a, b) => kkSuave((t - a) / (b - a));
const kkAnguloIntro = e => clamp(Math.atan2(npc.x - e.x, npc.z - e.z), -0.6, 0.6);
// radio máximo para que un efecto centrado en (x,z) no salga de la arena
const kkRadio = (x, z, r) => Math.max(4, Math.min(r, KK_PARED - Math.max(Math.abs(x), Math.abs(z))));
function kkAro(x, z, r, color){ ring(x, z, kkRadio(x, z, r), color); }

// =====================================================================
//  COMPORTAMIENTO
// =====================================================================
function kkComportamiento(e, def, dt, d, haciaNpc){
  const oculto = e.invulnerable || e.ignoradoPorColoso;
  const alcance = e.r + 36 + e.rng;

  if(!e.fase2 && e.hp <= e.max * def.FASE2_VIDA && !npc.dead && !e.atq){
    e.estado = 'transf'; e.te = 0; e.transfRayo = false; e.transfAro = 0;
    log('🦍 ¡King Kong saca su hacha!');
    return;
  }

  if(e.atq){
    const a = KK_ATAQUES[e.atq];
    e.atqT += dt / (e.fase2 ? Math.min(0.64, e.rate * 0.92) : 0.92);
    if(!npc.dead && e.atqT < a.golpe) e.rot = turn(e.rot, haciaNpc, Math.min(1, dt * 9));
    if(!e.atqHecho && e.atqT >= a.golpe){
      e.atqHecho = true;
      if(!npc.dead && !oculto && d <= alcance + 34){
        hurtNpc(e.dmg);
        e.atk = 0.25;
        e.evento = 'impacto';
      }
    }
    if(e.atqT >= 1) e.atq = null;
  }

  if(npc.dead){
    // victoria: se golpea el pecho de vez en cuando
    e.burlaCd -= dt;
    if(e.burlaT > 0) e.burlaT -= dt;
    else if(e.burlaCd <= 0){ e.burlaT = 1.6; e.burlaCd = rnd(4, 7); e.golpeN = -1; }
    if(e.burlaT > 0) e.rot = turn(e.rot, 0, Math.min(1, dt * 3));
    return;
  }
  if(oculto) return;

  e.slamCd -= dt;
  if(e.slamCd <= 0 && d < 120 && !e.atq){
    e.estado = 'slam'; e.te = 0; e.slamHecho = false; e.slamCd = def.SISMICO_CADA;
    e.slamTipo = (e.slamN++) % 2;       // alterna: martillazo / salto aplastante
    return;
  }

  if(!e.atq){
    e.rot = turn(e.rot, haciaNpc, Math.min(1, dt * 7));
    if(d > alcance){
      const avance = Math.min(e.spd * dt, d - alcance);
      e.x = clamp(e.x + (npc.x - e.x) / d * avance, -KK_LIM, KK_LIM);
      e.z = clamp(e.z + (npc.z - e.z) / d * avance, -KK_LIM, KK_LIM);
      e.moving = true;
    } else if(e.cd <= 0){
      const lista = e.fase2 ? KK_COMBO_HACHA : KK_COMBO_PUNOS;
      let i = Math.floor(Math.random() * lista.length);
      if(i === e.atqUlt) i = (i + 1) % lista.length;
      e.atqUlt = i; e.atq = lista[i]; e.atqT = 0; e.atqHecho = false;
      e.cd = e.rate;
    }
  }
}

// =====================================================================
//  ATAQUES (fotogramas clave). Coordenadas de manos en espacio del torso:
//  R = brazo en +X, L = brazo en -X.  a* = mango del hacha, b* = filo.
// =====================================================================
const KK_COMBO_PUNOS = ['ganchoR', 'ganchoL', 'martillo', 'ascendente', 'reves'];
const KK_COMBO_HACHA = ['barrido', 'tajo', 'revesHacha', 'giro'];
const KK_ATAQUES = {
  ganchoR: {golpe: 0.5, k: [
    {t: 0.33, hrx: 46, hry: 36, hrz: -16, prx: 1, pry: 0.3, prz: -0.5, hlx: -14, hly: 24, hlz: 30, torRy: 0.65, torRx: 0.05, pelRy: 0.2, pelY: 30, jaw: 0.45, frz: -8, flz: 9},
    {t: 0.5, hrx: 2, hry: 27, hrz: 50, prx: 1, pry: 0.2, prz: 0, hlx: -36, hly: 16, hlz: -6, torRy: -0.55, torRx: 0.4, pelRy: -0.2, pelZ: 7, pelY: 29, jaw: 0.9, frz: -6, flz: 14},
    {t: 0.7, hrx: -20, hry: 16, hrz: 34, torRy: -0.75, torRx: 0.42, pelZ: 6, jaw: 0.6, flz: 14}
  ]},
  ganchoL: {golpe: 0.5, k: [
    {t: 0.33, hlx: -46, hly: 36, hlz: -16, plx: -1, ply: 0.3, plz: -0.5, hrx: 14, hry: 24, hrz: 30, torRy: -0.65, torRx: 0.05, pelRy: -0.2, pelY: 30, jaw: 0.45, flz: -8, frz: 9},
    {t: 0.5, hlx: -2, hly: 27, hlz: 50, plx: -1, ply: 0.2, plz: 0, hrx: 36, hry: 16, hrz: -6, torRy: 0.55, torRx: 0.4, pelRy: 0.2, pelZ: 7, pelY: 29, jaw: 0.9, flz: -6, frz: 14},
    {t: 0.7, hlx: 20, hly: 16, hlz: 34, torRy: 0.75, torRx: 0.42, pelZ: 6, jaw: 0.6, frz: 14}
  ]},
  martillo: {golpe: 0.52, k: [
    {t: 0.36, hrx: 10, hry: 72, hrz: -4, hlx: -10, hly: 72, hlz: -4, prx: 1, pry: 0, prz: 0, plx: -1, ply: 0, plz: 0, torRx: -0.38, cabRx: -0.4, pelY: 35, jaw: 0.95, sy: 1.04},
    {t: 0.52, hrx: 7, hry: 12, hrz: 46, hlx: -7, hly: 12, hlz: 46, prx: 1, plx: -1, torRx: 0.72, cabRx: -0.35, pelY: 24, pelZ: 4, jaw: 0.6, sy: 0.93},
    {t: 0.72, hrx: 9, hry: 11, hrz: 44, hlx: -9, hly: 11, hlz: 44, torRx: 0.66, pelY: 25, cabRx: -0.3}
  ]},
  ascendente: {golpe: 0.5, k: [
    {t: 0.33, hrx: 34, hry: -2, hrz: -6, hlx: -22, hly: 20, hlz: 28, torRy: 0.5, torRx: 0.45, pelY: 23, jaw: 0.3, sy: 0.93},
    {t: 0.52, hrx: 8, hry: 62, hrz: 36, prx: 1, pry: -0.3, prz: 0, hlx: -34, hly: 8, hlz: -8, torRy: -0.45, torRx: -0.22, cabRx: -0.3, pelY: 35, jaw: 1, rootY: 7, sy: 1.07},
    {t: 0.72, hrx: 4, hry: 70, hrz: 14, torRy: -0.5, torRx: -0.28, pelY: 34, jaw: 0.7}
  ]},
  reves: {golpe: 0.52, k: [
    {t: 0.34, hlx: 16, hly: 36, hlz: 26, plx: -0.3, ply: -1, plz: 0.3, hrx: 36, hry: 14, hrz: 4, torRy: 0.7, torRx: 0.15, jaw: 0.4, cabRy: -0.4},
    {t: 0.52, hlx: -24, hly: 30, hlz: 46, plx: -0.6, ply: -0.8, plz: 0, torRy: -0.2, torRx: 0.3, pelZ: 6, jaw: 0.85, flz: 12},
    {t: 0.72, hlx: -52, hly: 34, hlz: -2, torRy: -0.65, torRx: 0.12, jaw: 0.5}
  ]},
  barrido: {golpe: 0.52, estela: [0.34, 0.75], k: [
    {t: 0.34, hrx: 42, hry: 34, hrz: -10, ax: 0.6, ay: 0.3, az: -0.75, bx: -0.75, by: 0, bz: -0.6, hlx: -26, hly: 24, hlz: 26, torRy: 0.8, pelRy: 0.25, pelY: 29, jaw: 0.55, frz: -9, flz: 10},
    {t: 0.52, hrx: 10, hry: 28, hrz: 48, ax: 0.1, ay: 0, az: 1, bx: -1, by: 0, bz: 0.1, hlx: -38, hly: 16, hlz: 2, torRy: -0.25, torRx: 0.35, pelZ: 6, jaw: 0.95, flz: 13},
    {t: 0.74, hrx: -18, hry: 24, hrz: 30, ax: -0.95, ay: -0.05, az: 0.2, bx: -0.2, by: 0, bz: -1, torRy: -0.9, torRx: 0.3, pelRy: -0.25, jaw: 0.6, flz: 13}
  ]},
  tajo: {golpe: 0.52, estela: [0.34, 0.68], k: [
    {t: 0.36, hrx: 10, hry: 70, hrz: 0, ax: 0.1, ay: 0.55, az: -0.83, bx: 0, by: 0.83, bz: 0.55, hlx: -8, hly: 66, hlz: 2, plx: -1, ply: 0, plz: 0, torRx: -0.4, cabRx: -0.35, pelY: 35, jaw: 0.9, sy: 1.05},
    {t: 0.52, hrx: 8, hry: 20, hrz: 44, ax: 0, ay: -0.25, az: 0.97, bx: 0, by: -0.97, bz: -0.25, hlx: -6, hly: 17, hlz: 40, torRx: 0.7, cabRx: -0.3, pelY: 25, pelZ: 5, jaw: 0.7, sy: 0.92},
    {t: 0.72, hrx: 8, hry: 12, hrz: 40, ax: 0, ay: -0.55, az: 0.83, bx: 0, by: -0.83, bz: -0.55, hlx: -8, hly: 10, hlz: 36, torRx: 0.68, pelY: 25}
  ]},
  revesHacha: {golpe: 0.52, estela: [0.34, 0.72], k: [
    {t: 0.34, hrx: 26, hry: -2, hrz: 2, ax: 0.4, ay: -0.5, az: -0.75, bx: 0, by: -0.8, bz: 0.55, torRy: 0.6, torRx: 0.4, pelY: 24, jaw: 0.3, sy: 0.94},
    {t: 0.52, hrx: 6, hry: 36, hrz: 46, ax: -0.15, ay: 0.3, az: 0.95, bx: -0.2, by: 0.93, bz: -0.3, torRy: -0.3, torRx: 0.05, pelY: 33, jaw: 0.95, rootY: 6},
    {t: 0.74, hrx: 4, hry: 66, hrz: 14, ax: -0.4, ay: 0.85, az: -0.3, bx: 0, by: 0.3, bz: -0.95, torRy: -0.55, torRx: -0.28, pelY: 35, jaw: 0.6}
  ]},
  giro: {golpe: 0.5, estela: [0.3, 0.8], k: [
    {t: 0.3, rootRy: 0.8, hrx: 46, hry: 30, hrz: -2, ax: 1, ay: 0.1, az: -0.25, bx: 0.25, by: 0, bz: 1, hlx: -30, hly: 22, hlz: 16, torRy: 0.35, pelY: 27, jaw: 0.5, sy: 0.95},
    {t: 0.5, rootRy: -1.57, hrx: 52, hry: 30, hrz: 8, ax: 1, ay: 0, az: 0.1, bx: -0.1, by: 0, bz: 1, hlx: -50, hly: 30, hlz: 0, torRy: 0, torRx: 0.2, pelY: 29, jaw: 0.95, rootY: 8},
    {t: 0.8, rootRy: -6.2832, hrx: 48, hry: 28, hrz: 6, ax: 1, ay: 0, az: 0.1, bx: -0.1, by: 0, bz: 1, hlx: -44, hly: 24, hlz: 0, pelY: 29, jaw: 0.6},
    {t: 1, rootRy: -6.2832}
  ]}
};

// Interpola los fotogramas clave sobre la pose base (que ya está en P)
const kkBaseTmp = {};
function kkAplicarClaves(P, claves, t, golpe){
  Object.assign(kkBaseTmp, P);
  let ant = null, sig = null;
  for(const c of claves){
    if(c.t <= t) ant = c; else { sig = c; break; }
  }
  const t0 = ant ? ant.t : 0, t1 = sig ? sig.t : 1;
  let u = clamp((t - t0) / Math.max(1e-4, t1 - t0), 0, 1);
  u = (sig && Math.abs(sig.t - golpe) < 0.03) ? u * u * u : kkSuave(u);   // el golpe acelera
  for(const n in kkBaseTmp){
    if(typeof kkBaseTmp[n] !== 'number') continue;
    const a = ant && n in ant ? ant[n] : kkBaseTmp[n];
    let b = sig && n in sig ? sig[n] : kkBaseTmp[n];
    if(!sig && n === 'rootRy' && ant && n in ant) b = a;
    P[n] = kkMezcla(a, b, u);
  }
}

// =====================================================================
//  POSES
// =====================================================================
function kkPoseNueva(){ return kkPoseBase({}); }
function kkPoseBase(P){
  P.rootY = 0; P.rootRx = 0; P.rootRy = 0; P.rootRz = 0; P.sx = 1; P.sy = 1;
  P.pelX = 0; P.pelY = 32; P.pelZ = 0; P.pelRx = 0; P.pelRy = 0; P.pelRz = 0;
  P.torRx = 0.2; P.torRy = 0; P.torRz = 0; P.pecho = 1;
  P.cabRx = -0.3; P.cabRy = 0; P.cabRz = 0; P.jaw = 0; P.ceno = 0.07;
  P.hlx = -30; P.hly = -4; P.hlz = 9; P.hrx = 30; P.hry = -4; P.hrz = 9;
  P.plx = -0.8; P.ply = 0; P.plz = -0.7; P.prx = 0.8; P.pry = 0; P.prz = -0.7;
  P.wlx = 0; P.wrx = 0; P.curlL = 1; P.curlR = 1;
  P.flx = -16; P.fly = 3; P.flz = 0; P.frx = 16; P.fry = 3; P.frz = 0;
  P.fpl = 0; P.fpr = 0; P.kpy = 0;
  P.ax = 0.12; P.ay = 0.78; P.az = -0.62; P.bx = 0; P.by = 0.6; P.bz = 0.8;
  return P;
}

// Convierte un punto del suelo (espacio de la raíz) al espacio del torso
let kkQp = null, kkQt = null, kkVt = null, kkEu = null;
function kkManoSuelo(P, lado, x, y, z){
  if(!kkEu) kkPrepararTemp();
  kkQp.setFromEuler(kkEu.set(P.pelRx, P.pelRy, P.pelRz)).invert();
  kkVt.set(x - P.pelX, y - P.pelY, z - P.pelZ).applyQuaternion(kkQp);
  kkVt.y -= 5;
  kkQt.setFromEuler(kkEu.set(P.torRx, P.torRy, P.torRz)).invert();
  kkVt.applyQuaternion(kkQt);
  if(lado < 0){ P.hlx = kkVt.x; P.hly = kkVt.y; P.hlz = kkVt.z; }
  else { P.hrx = kkVt.x; P.hry = kkVt.y; P.hrz = kkVt.z; }
}

// Ciclo de un apoyo: en el suelo retrocede lineal (no patina), en el aire avanza
const kkP = {z: 0, y: 0};
function kkCiclo(f, amp, alto){
  const u = f - Math.floor(f);
  if(u < KK_APOYO){ kkP.z = amp * (0.5 - u / KK_APOYO); kkP.y = 0; }
  else {
    const v = (u - KK_APOYO) / (1 - KK_APOYO);
    kkP.z = amp * (-0.5 + kkSuave(v)); kkP.y = Math.sin(v * Math.PI) * alto;
  }
  return kkP;
}

// Golpes de pecho: cada puño llega a tocar el pectoral de forma alterna
function kkGolpesPecho(P, tb){
  const T2 = KK_GOLPE_PECHO * 2;
  for(let i = 0; i < 2; i++){
    let u = (tb - i * KK_GOLPE_PECHO) / T2; u -= Math.floor(u);
    const lejos = Math.pow(Math.max(0, Math.sin(u * Math.PI)), 0.6);
    const s = i ? 1 : -1;
    const x = s * kkMezcla(12, 30, lejos), y = kkMezcla(26, 33, lejos), z = kkMezcla(24, 42, lejos);
    if(i){ P.hrx = x; P.hry = y; P.hrz = z; P.prx = 1; P.pry = -0.35; P.prz = 0; P.wrx = -0.4; }
    else { P.hlx = x; P.hly = y; P.hlz = z; P.plx = -1; P.ply = -0.35; P.plz = 0; P.wlx = -0.4; }
  }
  const pulso = Math.pow(Math.abs(Math.cos(tb / KK_GOLPE_PECHO * Math.PI)), 6);
  P.pecho = 1.07 - 0.07 * pulso;
  P.torRy = Math.sin(tb / T2 * Math.PI * 2) * 0.13;
  P.torRx = -0.14 + 0.09 * pulso;
}

// Devuelve la velocidad de suavizado
function kkPose(e, def, P, mov, d){
  const est = e.estado, te = e.te, t = e.t;
  kkPoseBase(P);

  if(est === 'caida'){
    const p = clamp(te / def.CAIDA_TIEMPO, 0, 1), pre = kkTramo(p, 0.65, 1);
    P.rootY = def.CAIDA_ALTURA * (1 - p * p); P.rootRy = (1 - p) * 1.1; P.rootRx = -0.15 * (1 - p);
    P.hlx = -42; P.hly = kkMezcla(56, 40, pre); P.hlz = kkMezcla(6, -6, pre);
    P.hrx = kkMezcla(42, 14, pre); P.hry = kkMezcla(56, 70, pre); P.hrz = kkMezcla(6, 4, pre);
    P.fly = 14; P.flz = -6; P.fry = 9; P.frz = 9; P.flx = -17; P.frx = 17;
    P.pelY = 33; P.torRx = kkMezcla(-0.25, 0.15, pre); P.cabRx = -0.35; P.jaw = 0.95; P.ceno = 0.45;
    return 30;
  }
  if(est === 'aterriza'){
    const sube = kkTramo(te, def.AGACHADO_T * 0.55, def.AGACHADO_T), c = 1 - sube;
    const sq = Math.exp(-te * 13);
    P.pelY = 32 - 14 * c; P.torRx = 0.2 + 0.55 * c; P.cabRx = -0.12 - 0.38 * c; P.jaw = 0.35;
    P.flx = -19; P.frx = 19; P.flz = 9 * c; P.frz = -9 * c;
    P.sy = 1 - 0.2 * sq; P.sx = 1 + 0.12 * sq;
    if(c > 0.01){
      kkManoSuelo(P, 1, 15, 8, 36);
      P.hrx = kkMezcla(30, P.hrx, c); P.hry = kkMezcla(-4, P.hry, c); P.hrz = kkMezcla(9, P.hrz, c);
      P.hlx = kkMezcla(-30, -44, c); P.hly = kkMezcla(-4, 30, c); P.hlz = kkMezcla(9, -18, c);
    }
    return te < 0.25 ? 45 : 16;
  }
  if(est === 'rugido'){
    const fin = def.RUGIDO_T - 0.62;
    P.pelY = 30; P.flx = -18; P.frx = 18; P.ceno = 0.45;
    if(te < fin){
      // toma aire y golpea el pecho
      kkGolpesPecho(P, Math.max(0, te - 0.36) + (te < 0.36 ? KK_GOLPE_PECHO * 0.5 : 0));
      P.cabRx = -0.38 + Math.sin(te * 9) * 0.06; P.jaw = 0.65 + Math.sin(te * 31) * 0.1;
    } else {
      // rugido final con los brazos abiertos
      const u = kkTramo(te, fin, fin + 0.18);
      P.hlx = -40; P.hly = 22; P.hlz = 22; P.hrx = 40; P.hry = 22; P.hrz = 22;
      P.plx = -0.2; P.ply = -1; P.prx = 0.2; P.pry = -1; P.curlL = P.curlR = 0.15;
      P.torRx = -0.1 + 0.22 * u; P.pelY = 27; P.pelZ = 4; P.cabRx = -0.5; P.jaw = 1 + Math.sin(te * 42) * 0.07;
      P.torRz = Math.sin(te * 38) * 0.02; P.pecho = 1.1;
    }
    return 55;
  }
  if(est === 'slam'){
    const sube = kkTramo(te, 0.04, 0.48), baja = kkTramo(te, 0.56, 0.7), recupera = kkTramo(te, 0.9, 1.15);
    const w = sube * (1 - baja), g = baja * (1 - recupera);
    P.torRx = 0.2 - 0.6 * w + 0.6 * g; P.cabRx = -0.12 - 0.35 * w - 0.2 * g; P.jaw = 0.06 + 0.95 * w + 0.6 * g;
    P.pelY = 32 + 3 * w - 13 * g; P.ceno = 0.45; P.flx = -18; P.frx = 18;
    if(e.slamTipo === 1){   // salto aplastante
      const salto = clamp((te - 0.2) / 0.5, 0, 1);
      P.rootY = Math.sin(salto * Math.PI) * 34;
      const prep = kkTramo(te, 0, 0.18) * (1 - kkTramo(te, 0.18, 0.3));
      P.pelY -= 12 * prep; P.torRx += 0.35 * prep;
      const aire = Math.sin(salto * Math.PI);
      P.fly = 3 + 10 * aire; P.fry = 3 + 10 * aire; P.flz = -5 * aire; P.frz = 5 * aire;
    }
    kkManoSuelo(P, 1, 10, 6, 38); const rx = P.hrx, ry = P.hry, rz = P.hrz;
    kkManoSuelo(P, -1, -10, 6, 38); const lx = P.hlx, ly = P.hly, lz = P.hlz;
    const m = (a, b, c) => kkMezcla(kkMezcla(a, b, w), c, g);
    P.hrx = m(30, 12, rx); P.hry = m(-4, 74, ry); P.hrz = m(9, -2, rz);
    P.hlx = m(-30, -12, lx); P.hly = m(-4, 74, ly); P.hlz = m(9, -2, lz);
    P.prx = 1; P.plx = -1;
    if(e.fase2){
      P.ax = kkMezcla(kkMezcla(0.12, 0.05, w), 0, g);
      P.ay = kkMezcla(kkMezcla(0.78, 0.5, w), -0.8, g);
      P.az = kkMezcla(kkMezcla(-0.62, -0.86, w), 0.6, g);
      P.bx = 0; P.by = kkMezcla(kkMezcla(0.6, 0.86, w), -0.6, g); P.bz = kkMezcla(kkMezcla(0.8, 0.5, w), -0.8, g);
      if(g > 0.01){ P.hry += 18 * g; }
    }
    return te > 0.54 && te < 0.85 ? 40 : 18;
  }
  if(est === 'transf'){
    const conv = kkTramo(te, 0, 0.2) * (1 - kkTramo(te, 0.45, 0.6));
    const alza = kkTramo(te, 0.3, 0.55) * (1 - kkTramo(te, 1.35, 1.55));
    const tajo = kkTramo(te, 1.35, 1.55) * (1 - kkTramo(te, 1.7, 1.9));
    P.ceno = 0.55; P.flx = -19; P.frx = 19;
    P.pelY = 32 - 8 * conv + 2 * alza - 10 * tajo;
    P.torRx = 0.2 + 0.4 * conv - 0.45 * alza + 0.4 * tajo; P.torRz = Math.sin(te * 55) * 0.07 * conv;
    P.cabRz = Math.sin(te * 37) * 0.25 * conv; P.cabRx = -0.12 + 0.35 * conv - 0.42 * alza;
    P.jaw = 0.3 * conv + 0.95 * alza + 0.6 * tajo; P.pecho = 1 + 0.1 * alza;
    if(te < 0.55){
      kkGolpesPecho(P, te);
      P.torRx += 0.35 * conv;
    }
    const a = kkTramo(te, 0.32, 0.55);
    P.hrx = kkMezcla(P.hrx, 20, a); P.hry = kkMezcla(P.hry, 74, a); P.hrz = kkMezcla(P.hrz, 6, a);
    P.ax = kkMezcla(P.ax, 0, a); P.ay = kkMezcla(P.ay, 1, a); P.az = kkMezcla(P.az, 0, a);
    P.bx = 0; P.by = kkMezcla(P.by, 0, a); P.bz = kkMezcla(P.bz, 1, a);
    if(te >= 0.55){
      P.hlx = -40; P.hly = 14; P.hlz = 14; P.plx = -0.6; P.ply = -0.8; P.curlL = 0.2;
      const b = kkTramo(te, 1.35, 1.55), c = kkTramo(te, 1.65, 1.9);
      P.hrx = kkMezcla(kkMezcla(20, 10, b), 33, c); P.hry = kkMezcla(kkMezcla(74, 14, b), 14, c); P.hrz = kkMezcla(kkMezcla(6, 42, b), 18, c);
      P.ax = kkMezcla(0, 0.12, c); P.ay = kkMezcla(kkMezcla(1, -0.5, b), 0.78, c); P.az = kkMezcla(kkMezcla(0, 0.86, b), -0.62, c);
      P.by = kkMezcla(kkMezcla(0, -0.86, b), 0.6, c); P.bz = kkMezcla(kkMezcla(1, -0.5, b), 0.8, c);
    }
    return 28;
  }
  if(est === 'muerte') return kkPoseMuerte(e, P);

  // ------------------- NORMAL: reposo, marcha y ataques -------------------
  const quiere = !e.fase2 && e.moving && d > e.r + 36 + e.rng + 30 ? 1 : 0;
  e.cuad += (quiere - e.cuad) * 0.08;
  const c = kkSuave(e.cuad) * mov, quieto = 1 - mov;
  const f = e.fase, onda = Math.sin(f * Math.PI * 2), doble = Math.sin(f * Math.PI * 4);
  const resp = Math.sin(t * 2.1);

  P.pecho = 1 + resp * 0.025 * quieto;
  P.pelY = 32 + resp * 0.6 * quieto - mov * 1.5 + Math.abs(Math.cos(f * Math.PI * 2)) * 2 * mov - c * 6;
  P.pelX = -onda * 2.6 * mov; P.pelRz = onda * 0.07 * mov; P.pelRy = onda * 0.13 * mov;
  P.torRy = -onda * 0.2 * mov + Math.sin(t * 0.7) * 0.07 * quieto;
  P.torRx = 0.2 + 0.1 * mov + resp * 0.025 * quieto + c * 0.62 + doble * 0.035 * mov;
  P.torRz = -onda * 0.05 * mov;
  P.cabRx = -0.3 - c * 0.72 + doble * 0.04 * mov;
  P.cabRy = Math.sin(t * 0.9) * 0.22 * quieto * (0.6 + 0.4 * Math.sin(t * 0.37));
  P.cabRz = Math.sin(t * 0.53) > 0.9 ? 0.16 : 0;
  P.jaw = Math.max(0, Math.sin(t * 0.8) - 0.9) * 3;
  P.sy = 1 + resp * 0.008 * quieto;

  // pies
  const amp = KK_ZANCADA * clamp(mov * 1.6, 0, 1);
  let q = kkCiclo(f, amp, 9 * mov); P.flz = q.z + 2 * quieto; P.fly = 3 + q.y; P.fpl = q.y * 0.05;
  q = kkCiclo(f + 0.5, amp, 9 * mov); P.frz = q.z - 2 * quieto; P.fry = 3 + q.y; P.fpr = q.y * 0.05;

  // brazos: balanceo erguido
  P.hlz = 9 + onda * 17 * mov; P.hrz = 9 - onda * 17 * mov;
  P.hly = -4 + resp * 0.8 * quieto + Math.max(0, onda) * 6 * mov; P.hry = -4 + resp * 0.8 * quieto + Math.max(0, -onda) * 6 * mov;
  // guardia cuando tiene al Coloso cerca
  if(!npc.dead && d < e.r + 36 + e.rng + 12){
    const g = quieto;
    P.hlx = -28 + Math.sin(t * 3) * 1.5; P.hly += 9 * g; P.hlz += 14 * g;
    P.hrx = 28 - Math.sin(t * 3) * 1.5; P.hry += 9 * g; P.hrz += 14 * g;
    P.pelX += Math.sin(t * 1.6) * 2 * g; P.pelY -= 2 * g; P.ceno = 0.4;
  }
  // galope sobre los nudillos (cuando está lejos)
  if(c > 0.01){
    const hx = P.hlx, hy = P.hly, hz = P.hlz, ix = P.hrx, iy = P.hry, iz = P.hrz;
    q = kkCiclo(f + 0.55, KK_ZANCADA, 12); kkManoSuelo(P, -1, -31, 8 + q.y, 34 + q.z);
    q = kkCiclo(f + 0.05, KK_ZANCADA, 12); kkManoSuelo(P, 1, 31, 8 + q.y, 34 + q.z);
    P.hlx = kkMezcla(hx, P.hlx, c); P.hly = kkMezcla(hy, P.hly, c); P.hlz = kkMezcla(hz, P.hlz, c);
    P.hrx = kkMezcla(ix, P.hrx, c); P.hry = kkMezcla(iy, P.hry, c); P.hrz = kkMezcla(iz, P.hrz, c);
    P.plx = -1; P.prx = 1;
  }
  if(e.fase2){
    P.hrx = 30; P.hry = 16 + resp * 0.8 - onda * 2 * mov; P.hrz = 20 - onda * 6 * mov;
    P.prx = 1; P.pry = -0.5; P.prz = -0.4; P.ceno = 0.5;
  }

  let ritmo = 16;
  if(e.atq){
    const a = KK_ATAQUES[e.atq];
    kkAplicarClaves(P, a.k, e.atqT, a.golpe);
    ritmo = 34;
  }
  // provocación de victoria
  if(npc.dead && e.burlaT > 0){
    if(e.burlaT > 0.45){
      kkGolpesPecho(P, 1.6 - e.burlaT); P.cabRx = -0.45; P.jaw = 0.75;
      if(e.fase2){ P.hrx = 24; P.hry = 74; P.hrz = 6; P.ax = 0; P.ay = 1; P.az = 0; }
      ritmo = 45;
    } else {
      P.hlx = -40; P.hly = 24; P.hlz = 20; P.cabRx = -0.6; P.jaw = 1;
    }
  }
  // sacudida al recibir daño
  if(e.golpeT > 0){
    const k = e.golpeT / 0.3;
    P.torRx -= 0.22 * k; P.torRz += Math.sin(t * 48) * 0.07 * k; P.cabRz += Math.sin(t * 40) * 0.14 * k;
    P.pelZ -= 3 * k; P.jaw = Math.max(P.jaw, 0.6 * k);
  }
  return ritmo;
}

function kkPoseMuerte(e, P){
  const te = e.te;
  const herido = kkTramo(te, 0, 0.25) * (1 - kkTramo(te, 0.9, 1.2));
  const rugir = kkTramo(te, 1.05, 1.4) * (1 - kkTramo(te, 2.5, 2.75));
  const rodillas = kkTramo(te, 2.55, 2.98);
  const rendido = kkTramo(te, 3.15, 4.0);

  P.ceno = 0.45 - 0.45 * rendido;
  P.flx = -17; P.frx = 17;
  // tambaleo
  P.torRx = 0.2 - 0.38 * herido; P.torRz = Math.sin(te * 9) * 0.1 * herido;
  P.pelX = Math.sin(te * 7) * 4 * herido; P.pelZ = -6 * herido;
  P.flz = -10 * herido; P.cabRx = -0.12 + 0.25 * herido; P.jaw = 0.5 * herido;
  if(herido > 0.01){
    P.hrx = kkMezcla(30, 7, herido); P.hry = kkMezcla(-4, 25, herido); P.hrz = kkMezcla(9, 22, herido);
    P.prx = 1; P.pry = -0.5;
  }
  // último rugido hacia el cielo
  if(rugir > 0){
    const tiembla = Math.sin(te * 44) * rugir;
    P.torRx = kkMezcla(P.torRx, -0.42, rugir) + tiembla * 0.012;
    P.cabRx = kkMezcla(P.cabRx, -0.95, rugir) + tiembla * 0.025;
    P.jaw = kkMezcla(P.jaw, 1.15, rugir) + tiembla * 0.05;
    P.hlx = kkMezcla(P.hlx, -42, rugir); P.hly = kkMezcla(P.hly, 8, rugir); P.hlz = kkMezcla(P.hlz, -8, rugir);
    P.hrx = kkMezcla(P.hrx, 42, rugir); P.hry = kkMezcla(P.hry, 8, rugir); P.hrz = kkMezcla(P.hrz, -8, rugir);
    P.curlL = P.curlR = 1 - 0.85 * rugir;
    P.pelY = 32 - 2 * rugir; P.pecho = 1 + 0.13 * rugir;
    P.flx = -20; P.frx = 20;
  }
  // caída de rodillas
  if(rodillas > 0){
    const r = rodillas;
    P.pelY = kkMezcla(P.pelY, 18.5, r * r);
    P.pelZ = kkMezcla(P.pelZ, 0, r);
    P.flz = kkMezcla(P.flz, -1, r); P.frz = kkMezcla(P.frz, -1, r);
    P.fly = P.fry = kkMezcla(3, 4, r); P.fpl = P.fpr = -3.12 * r;   // los dedos giran por arriba, sin clavarse P.kpy = -0.35 * r;
    P.torRx = kkMezcla(P.torRx, 0.16, r); P.cabRx = kkMezcla(P.cabRx, -0.2, r);
    const rebote = Math.max(0, Math.sin((te - 2.98) * 14)) * Math.exp(-(te - 2.98) * 6);
    if(te > 2.98) P.pelY -= rebote * 3;
    const hx = P.hlx, hy = P.hly, hz = P.hlz, ix = P.hrx, iy = P.hry, iz = P.hrz;
    kkManoSuelo(P, -1, -29, 8, 26); kkManoSuelo(P, 1, 29, 8, 26);
    const k = kkTramo(te, 2.8, 3.4);
    P.hlx = kkMezcla(hx, P.hlx, k); P.hly = kkMezcla(hy, P.hly, k); P.hlz = kkMezcla(hz, P.hlz, k);
    P.hrx = kkMezcla(ix, P.hrx, k); P.hry = kkMezcla(iy, P.hry, k); P.hrz = kkMezcla(iz, P.hrz, k);
    P.plx = -1; P.prx = 1; P.plz = -0.4; P.prz = -0.4;
  }
  if(rendido > 0){
    P.cabRx += 0.38 * rendido; P.torRx += 0.1 * rendido + Math.sin(te * 3) * 0.02;
    P.jaw = kkMezcla(P.jaw, 0.18, rendido);
  }
  return 18;
}

// =====================================================================
//  APLICAR POSE (con cinemática inversa)
// =====================================================================
function kkSuavizar(C, P, ritmo, dt){
  const k = 1 - Math.exp(-ritmo * dt), kRaiz = 1 - Math.exp(-40 * dt);
  // el giro completo (hacha) se desenrolla por el camino más corto
  while(C.rootRy - P.rootRy > Math.PI) C.rootRy -= Math.PI * 2;
  while(C.rootRy - P.rootRy < -Math.PI) C.rootRy += Math.PI * 2;
  for(const n in C) C[n] += (P[n] - C[n]) * (n === 'rootY' || n === 'rootRy' ? kRaiz : k);
}

function kkPrepararTemp(){
  if(kkEu) return;
  kkQp = new THREE.Quaternion(); kkQt = new THREE.Quaternion(); kkVt = new THREE.Vector3(); kkEu = new THREE.Euler();
}
let kkT = null;
function kkTemp(){
  kkPrepararTemp();
  if(!kkT) kkT = {
    d: new THREE.Vector3(), p: new THREE.Vector3(), el: new THREE.Vector3(), x: new THREE.Vector3(),
    y: new THREE.Vector3(), z: new THREE.Vector3(), f: new THREE.Vector3(), abajo: new THREE.Vector3(0, -1, 0),
    m: new THREE.Matrix4(), q: new THREE.Quaternion(), q2: new THREE.Quaternion(), s: new THREE.Vector3(),
    t: new THREE.Vector3(), h: new THREE.Vector3()
  };
  return kkT;
}

// sentido: +1 piernas (rodilla hacia el polo), -1 brazos (codo hacia el polo)
function kkIK(alto, bajo, obj, polo, a, b, sentido){
  const T = kkTemp();
  T.d.copy(obj).sub(alto.position);
  let D = T.d.length();
  if(D < 1e-4){ T.d.set(0, -1, 0); D = 1; } else T.d.divideScalar(D);
  D = clamp(D, Math.abs(a - b) + 0.6, a + b - 0.05);
  T.p.copy(polo).addScaledVector(T.d, -polo.dot(T.d));
  if(T.p.lengthSq() < 1e-5) T.p.set(T.d.y, -T.d.x, 0.3).addScaledVector(T.d, -T.p.dot(T.d));
  T.p.normalize();
  const cosA = clamp((a * a + D * D - b * b) / (2 * a * D), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
  T.el.copy(T.d).multiplyScalar(a * cosA).addScaledVector(T.p, a * sinA);   // codo/rodilla
  T.y.copy(T.el).multiplyScalar(-1 / a);
  T.z.copy(T.p).multiplyScalar(sentido);
  T.z.addScaledVector(T.y, -T.z.dot(T.y)).normalize();
  T.x.crossVectors(T.y, T.z);
  alto.quaternion.setFromRotationMatrix(T.m.makeBasis(T.x, T.y, T.z));
  T.f.copy(T.d).multiplyScalar(D).sub(T.el).divideScalar(b).normalize();
  T.q.copy(alto.quaternion).invert();
  T.f.applyQuaternion(T.q);
  bajo.quaternion.setFromUnitVectors(T.abajo, T.f);
}

function kkAplicar(e, md, C){
  const T = kkTemp();
  md.raiz.position.y = C.rootY;
  md.raiz.rotation.set(C.rootRx, C.rootRy, C.rootRz);
  md.raiz.scale.set(C.sx, C.sy, C.sx);
  md.pelvis.position.set(C.pelX, C.pelY, C.pelZ);
  md.pelvis.rotation.set(C.pelRx, C.pelRy, C.pelRz);
  md.torso.rotation.set(C.torRx, C.torRy, C.torRz);
  md.pecho.scale.set(C.pecho, 1 + (C.pecho - 1) * 0.4, C.pecho);
  md.cabeza.rotation.set(C.cabRx, C.cabRy, C.cabRz);
  md.mandibula.rotation.x = C.jaw * 0.75;
  md.cejaL.rotation.z = -C.ceno; md.cejaR.rotation.z = C.ceno;

  // piernas
  T.q2.copy(md.pelvis.quaternion).invert();
  for(let i = 0; i < 2; i++){
    const p = md.piernas[i];
    T.t.set(i ? C.frx : C.flx, i ? C.fry : C.fly, i ? C.frz : C.flz).sub(md.pelvis.position).applyQuaternion(T.q2);
    T.h.set(i ? 0.22 : -0.22, C.kpy, 1);
    kkIK(p.l, p.shin, T.t, T.h, 16, 12.6, 1);
    // pie plano respecto al suelo
    T.q.copy(md.pelvis.quaternion).multiply(p.l.quaternion).multiply(p.shin.quaternion).invert();
    p.pie.quaternion.setFromEuler(kkEu.set(i ? C.fpr : C.fpl, i ? 0.12 : -0.12, 0)).premultiply(T.q);
  }
  // brazos
  for(let i = 0; i < 2; i++){
    const b = md.brazos[i];
    // hombros anchos: las manos abiertas se separan más (las del centro no)
    const hx = i ? C.hrx : C.hlx;
    T.t.set(hx + Math.sign(hx) * 7 * clamp((Math.abs(hx) - 18) / 15, 0, 1), i ? C.hry : C.hly, i ? C.hrz : C.hlz);
    T.h.set(i ? C.prx : C.plx, i ? C.pry : C.ply, i ? C.prz : C.plz);
    kkIK(b.a, b.fore, T.t, T.h, 23, 32, -1);   // 32 = codo -> centro del puño
    b.mano.rotation.set(i ? C.wrx : C.wlx, 0, 0);
    b.dedos.rotation.x = (i ? C.curlR : C.curlL) * 1.35;
  }
  // orientación del hacha (definida en el espacio del torso)
  if(md.hacha.visible && md.hacha.parent === md.brazos[1].mano){
    T.y.set(C.ax, C.ay, C.az).normalize();
    T.z.set(C.bx, C.by, C.bz).addScaledVector(T.y, -(C.bx * T.y.x + C.by * T.y.y + C.bz * T.y.z));
    if(T.z.lengthSq() < 1e-5) T.z.set(0, 0, 1).addScaledVector(T.y, -T.y.z);
    T.z.normalize();
    T.x.crossVectors(T.y, T.z);
    const b = md.brazos[1];
    T.q.copy(b.a.quaternion).multiply(b.fore.quaternion).multiply(b.mano.quaternion).invert();
    md.hacha.quaternion.setFromRotationMatrix(T.m.makeBasis(T.x, T.y, T.z)).premultiply(T.q);
  }
  md.lineas.visible = e.estado === 'caida' && C.rootY > 20;
}

// =====================================================================
//  MOVIMIENTO SECUNDARIO: ojos, parpadeo, destello, hacha
// =====================================================================
function kkSecundario(e, md, dt){
  const T = kkTemp();
  e.parpadeo -= dt;
  if(e.parpadeo <= -0.14) e.parpadeo = rnd(1.8, 4.5);
  let cierre = e.parpadeo < 0 ? Math.sin(-e.parpadeo / 0.14 * Math.PI) : 0;
  if(e.estado === 'muerte') cierre = Math.max(cierre, kkTramo(e.te, 3.3, 4.4));
  md.parpados.forEach(p => { p.scale.y = 0.12 + 0.98 * cierre; });
  const mira = clamp(turn(0, Math.atan2(npc.x - e.x, npc.z - e.z) - e.rot, 1) * 1.5, -0.8, 0.8);
  md.pupilas[0].position.x = mira; md.pupilas[1].position.x = mira;

  // destello al recibir daño
  const f = e.golpeT > 0 ? e.golpeT / 0.3 : 0;
  md.matCuerpo.emissive.setRGB(f * 0.55, f * 0.2, f * 0.1);

  if(e.hachaT >= 0){
    e.hachaT += dt;
    const k = clamp(e.hachaT / 0.45, 0, 1), s = 1 + 2.7 * Math.pow(k - 1, 3) + 1.7 * Math.pow(k - 1, 2);
    if(e.estado !== 'muerte') md.hacha.scale.setScalar(Math.max(0.001, s));
    const p = Math.sin(e.t * 7);
    md.matHoja.emissiveIntensity = 1.3 + p * 0.35; md.halo.material.opacity = 0.26 + p * 0.09;
    for(let i = 0; i < md.chispas.length; i++){
      const a = e.t * 4 + i * 2.1;
      md.chispas[i].position.set(Math.cos(a) * 6, 36 + Math.sin(a * 1.7) * 13, 12 + Math.sin(a) * 15);
      md.chispas[i].rotation.set(a, a * 1.3, 0);
    }
  }
  kkActualizarEstela(e, md, dt);
}

// =====================================================================
//  EVENTOS CON POSICIÓN EN EL MUNDO
// =====================================================================
const kkPuntoTmp = {v: null};
function kkPunto(obj, x, y, z){
  if(!kkPuntoTmp.v) kkPuntoTmp.v = new THREE.Vector3();
  return obj.localToWorld(kkPuntoTmp.v.set(x, y, z));
}

function kkEventos(e, def, md, mov, faseAnt){
  const tok = e.fxTok;

  // golpes de pecho: onda en el punto de contacto
  let tb = -1;
  if(e.estado === 'rugido' && e.te > 0.36 && e.te < def.RUGIDO_T - 0.62) tb = e.te - 0.36;
  else if(e.estado === 'normal' && npc.dead && e.burlaT > 0.45) tb = 1.6 - e.burlaT;
  else if(e.estado === 'transf' && e.te < 0.5) tb = e.te;
  if(tb >= 0){
    const n = Math.floor(tb / KK_GOLPE_PECHO);
    if(n !== e.golpeN){
      e.golpeN = n;
      const v = kkPunto(md.torso, n % 2 ? 11 : -11, 28, 27);
      boom(v.x, v.y, v.z, kkRadio(v.x, v.z, 17), 0xfff0cc, 0.22);
      kkParticulas(v.x, v.y, v.z, {n: 5, color: 0xffe6b8, tam: 2.4, vel: 70, vy: 30, grav: 160, vida: 0.35, brillo: true, tok});
      shake = Math.max(shake, 0.28);
    }
  }

  // rugido final de la entrada
  if(e.estado === 'rugido' && e.te >= def.RUGIDO_T - 0.55 && e.golpeN !== -9){
    e.golpeN = -9;
    kkAro(e.x, e.z, 120, 0xffe9c0); kkAro(e.x, e.z, 75, 0xffffff);
    const v = kkPunto(md.cabeza, 0, -2, 20);
    kkOndaVoz(v.x, v.y, v.z, 34, 0xfff3d6, 0.55, tok);
    shake = Math.max(shake, 0.75);
    kkPolvo(e.x, e.z, {n: 14, r: 8, vel: 70, alto: 8, vida: 0.9, tok});
  }

  // pisadas y apoyo de nudillos
  if(e.estado === 'normal' && mov > 0.3 && Math.floor(faseAnt * 2) !== Math.floor(e.fase * 2)){
    const izq = Math.floor(e.fase * 2) % 2 === 0;
    const v = kkPunto(md.piernas[izq ? 0 : 1].pie, 0, -2, 6);
    kkPolvo(v.x, v.z, {n: 5, r: 4.5, vel: 24, alto: 9, vida: 0.7, tok});
    shake = Math.max(shake, 0.13 * mov);
    if(e.cuad > 0.6){
      const m = kkPunto(md.brazos[izq ? 1 : 0].mano, 0, -12, 2);
      kkPolvo(m.x, m.z, {n: 4, r: 3.5, vel: 20, alto: 7, vida: 0.55, tok});
    }
  }

  if(e.evento === 'impacto') kkImpactoColoso(e, md);
  if(e.evento === 'sismo') kkGolpeSismico(e, def);
}

function kkImpactoColoso(e, md){
  const tok = e.fxTok;
  const dx = npc.x - e.x, dz = npc.z - e.z, d = Math.hypot(dx, dz) || 1;
  const px = npc.x - dx / d * 24, pz = npc.z - dz / d * 24, py = e.atq === 'ascendente' ? 78 : 56;
  const azul = e.fase2;
  boom(px, py, pz, kkRadio(px, pz, azul ? 40 : 30), azul ? 0x66d0ff : 0xffb347, 0.3);
  kkDestello(px, py, pz, azul ? 0x9fe4ff : 0xffe2a8, azul ? 34 : 26, tok);
  // chispas y trozos de blindaje del Coloso
  kkParticulas(px, py, pz, {n: 16, color: azul ? 0xbdeeff : 0xffd27a, tam: 2.6, vel: 135, vy: 55, grav: 270, vida: 0.6, brillo: true, tok});
  kkParticulas(px, py, pz, {n: 7, color: 0x4a5068, tam: 4.2, vel: 75, vy: 80, grav: 260, vida: 1.0, tok});
  kkAro(npc.x, npc.z, azul ? 72 : 55, azul ? 0x3aa7ff : 0xffc27a);
  if(e.atq === 'martillo' || e.atq === 'tajo'){
    kkPolvo(px, pz, {n: 10, r: 7, vel: 55, alto: 10, vida: 0.8, tok});
  }
  if(azul){
    const v = kkPunto(md.hoja, 0, 0, 0);
    beam(v.x, v.y, v.z, px, py, pz, 0x4db8ff, 3.5, 0.18);
    beam(v.x, v.y, v.z, px, py, pz, 0xe8fbff, 1.3, 0.18);
  }
  shake = Math.max(shake, azul ? 0.55 : 0.35);
}

function kkAterrizar(e, def){
  e.estado = 'aterriza'; e.te = 0; shake = 1.2;
  const tok = e.fxTok;
  boom(e.x, 22, e.z, kkRadio(e.x, e.z, 85), 0xfff1cf, 0.5);
  kkAro(e.x, e.z, 170, 0xffe3b0); kkAro(e.x, e.z, 110, 0xc49a6c);
  kkGrietas(e.x, e.z, {radio: KK_GRIETA_CAIDA, vida: def.GRIETAS_VIDA, brazos: 10, ancho: 6.2, brasas: true, tok});
  kkParticulas(e.x, 3, e.z, {n: 30, color: 0x6b4c33, tam: 6.5, vel: 105, vy: 135, grav: 280, vida: 1.8, disp: 24, tok});
  kkParticulas(e.x, 3, e.z, {n: 14, color: 0x8d8f99, tam: 4.5, vel: 135, vy: 100, grav: 280, vida: 1.5, disp: 16, tok});
  kkParticulas(e.x, 8, e.z, {n: 24, color: 0xffc46b, tam: 2.4, vel: 155, vy: 70, grav: 200, vida: 0.7, brillo: true, tok});
  kkPolvo(e.x, e.z, {n: 26, r: 13, vel: 92, alto: 24, vida: 1.6, tok});
  if(e.lab) e.lab.visible = false;
}

function kkGolpeSismico(e, def){
  const tok = e.fxTok;
  const x = clamp(e.x + Math.sin(e.rot) * 55, -165, 165), z = clamp(e.z + Math.cos(e.rot) * 55, -165, 165);
  kkAro(e.x, e.z, 85, 0xc49a6c); kkAro(x, z, 60, e.fase2 ? 0x66d0ff : 0xffe0b0);
  kkGrietas(x, z, {radio: 52, vida: 1.9, brazos: 6, ancho: 3.4, brasas: false, tok});
  kkParticulas(x, 3, z, {n: 14, color: 0x6b4c33, tam: 5, vel: 70, vy: 110, grav: 280, vida: 1.3, disp: 10, tok});
  kkPolvo(x, z, {n: 12, r: 9, vel: 52, alto: 16, vida: 1.0, tok});
  boom(x, 6, z, kkRadio(x, z, 40), e.fase2 ? 0x66d0ff : 0xffd9a0, 0.35);
  shake = Math.max(shake, 0.75);
  if(!npc.dead && Math.hypot(npc.x - e.x, npc.z - e.z) < 135){
    hurtNpc(def.DANO_SISMICO);
    e.atk = 0.3;
    kkDestello(npc.x, 30, npc.z, e.fase2 ? 0x9fe4ff : 0xffe2a8, 30, tok);
    kkParticulas(npc.x, 30, npc.z, {n: 14, color: 0xffd27a, tam: 2.5, vel: 100, vy: 70, grav: 260, vida: 0.6, brillo: true, tok});
  }
}

function kkTransformacion(e, def, md){
  const te = e.te, tok = e.fxTok;
  if(te > 0.15 && e.transfAro < 1){ e.transfAro = 1; kkAro(e.x, e.z, 70, 0x3aa7ff); }
  if(!e.transfRayo && te >= 0.55){
    e.transfRayo = true; md.hacha.visible = true; md.hacha.scale.setScalar(0.001); e.hachaT = 0;
    const v = kkPunto(md.brazos[1].mano, 0, -10, 0);
    const mx = v.x, my = v.y, mz = v.z;
    // rayo quebrado desde el cielo
    let ax = mx, ay = 500, az = mz;
    for(let i = 1; i <= 6; i++){
      const u = i / 6, j = i === 6 ? 0 : 18;
      const bx = mx + rnd(-j, j), by = 500 + (my - 500) * u, bz = mz + rnd(-j, j);
      beam(ax, ay, az, bx, by, bz, 0x4db8ff, 7, 0.35); beam(ax, ay, az, bx, by, bz, 0xffffff, 2.4, 0.35);
      ax = bx; ay = by; az = bz;
    }
    boom(mx, my, mz, kkRadio(mx, mz, 45), 0x66d0ff, 0.5);
    kkDestello(mx, my, mz, 0xbdeeff, 45, tok);
    kkParticulas(mx, my, mz, {n: 30, color: 0x9fe4ff, tam: 3, vel: 130, vy: 60, grav: 180, vida: 0.9, brillo: true, tok});
    kkAro(e.x, e.z, 140, 0x4db8ff); shake = Math.max(shake, 0.9);
    md.matOjo.color.setHex(0xff3322); md.matOjo.emissive.setHex(0xff3322);
  }
  if(te > 1.0 && e.transfAro < 2){
    e.transfAro = 2; kkAro(e.x, e.z, 170, 0x66d0ff); shake = Math.max(shake, 0.55);
    const v = kkPunto(md.cabeza, 0, -2, 20);
    kkOndaVoz(v.x, v.y, v.z, 36, 0x9fdcff, 0.6, tok);
  }
  if(te > 1.52 && e.transfAro < 3){
    e.transfAro = 3;
    const x = clamp(e.x + Math.sin(e.rot) * 45, -165, 165), z = clamp(e.z + Math.cos(e.rot) * 45, -165, 165);
    kkAro(x, z, 55, 0x66d0ff); kkPolvo(x, z, {n: 10, r: 7, vel: 50, alto: 10, vida: 0.8, tok});
    shake = Math.max(shake, 0.5);
  }
  if(te >= 1.9){
    e.estado = 'normal'; e.te = 0; e.fase2 = true;
    e.dmg = def.DANO_FASE2; e.rate = def.RATE_FASE2; e.cd = 0.5;
  }
}

function kkMuerte(e, md){
  const te = e.te, tok = e.fxTok;
  // suelta el hacha: queda clavada a su lado
  if(md.hacha.visible && md.hacha.parent === md.brazos[1].mano && te >= 2.55){
    e.mesh.updateMatrixWorld(true);
    md.g.attach(md.hacha);
    const h = md.hacha;
    e.hachaIni = {p: h.position.clone(), q: h.quaternion.clone()};
    e.hachaFin = {p: new THREE.Vector3(58, 36, 18), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(2.85, 0.5, 0.12))};
  }
  if(e.hachaIni){
    const k = clamp((te - 2.55) / 0.45, 0, 1);
    md.hacha.position.copy(e.hachaIni.p).lerp(e.hachaFin.p, k * k);
    md.hacha.quaternion.copy(e.hachaIni.q).slerp(e.hachaFin.q, k);
  }
  // ondas del rugido hacia el cielo
  if(te > 1.3 && te < 2.45){
    const n = Math.floor((te - 1.3) / 0.22);
    if(n >= e.muerteOnda){
      e.muerteOnda = n + 1;
      const v = kkPunto(md.cabeza, 0, 4, 18);
      kkOndaVoz(v.x, v.y + 6, v.z, 24 + n * 4, 0xfff0d0, 0.75, tok);
      kkParticulas(v.x, v.y, v.z, {n: 5, color: 0xf0e2c8, tam: 2.4, vel: 28, vy: 85, grav: 60, vida: 0.8, brillo: true, tok});
      if(n === 0) kkAro(e.x, e.z, 110, 0xfff0d0);
    }
    shake = Math.max(shake, 0.35);
  }
  if(!e.muerteRod && te >= 2.96){
    e.muerteRod = true;
    const x = clamp(e.x + Math.sin(e.rot) * 9, -165, 165), z = clamp(e.z + Math.cos(e.rot) * 9, -165, 165);
    kkGrietas(x, z, {radio: KK_GRIETA_MUERTE, vida: 5.5, brazos: 9, ancho: 5.2, brasas: false, tok});
    kkAro(x, z, 120, 0xd9b98c);
    kkParticulas(x, 3, z, {n: 22, color: 0x6b4c33, tam: 5.5, vel: 78, vy: 100, grav: 280, vida: 1.6, disp: 22, tok});
    kkPolvo(x, z, {n: 22, r: 11, vel: 72, alto: 18, vida: 1.7, tok});
    boom(x, 5, z, kkRadio(x, z, 50), 0xe8cfa4, 0.4);
    shake = Math.max(shake, 1);
  }
  // desvanecimiento
  if(te > 4.3){
    const k = kkTramo(te, 4.3, KK_T_MUERTE - 0.1), op = 1 - k;
    md.mats.forEach(m => {
      if(!m.transparent){ m.transparent = true; m.needsUpdate = true; }
      m.opacity = op * (m.userData.op || 1);
    });
    if(k > 0.35) e.mesh.traverse(o => { if(o.isMesh) o.castShadow = false; });
    md.g.position.y = -5 * k;
    if(te >= e.muerteMota && te < KK_T_MUERTE - 0.3){
      e.muerteMota = te + 0.12;
      kkParticulas(e.x, 18 + k * 45, e.z, {n: 9, color: Math.random() < 0.5 ? 0xffd99a : 0xb99a78, tam: 3.4, vel: 14, vy: 46, grav: -24, vida: 1.3, disp: 36, brillo: true, tok});
    }
  }
}

// =====================================================================
//  EFECTOS (cada uno crea y libera su geometría y material)
// =====================================================================
function kkSombraCaida(x, z, tCaida, tok){
  const g = new THREE.Group(); g.position.set(x, 0.6, z);
  const disco = new THREE.Mesh(new THREE.CircleGeometry(1, 28), new THREE.MeshBasicMaterial({color: 0x000000, transparent: true, opacity: 0.1, depthWrite: false}));
  disco.rotation.x = -Math.PI / 2;
  const aro = new THREE.Mesh(new THREE.RingGeometry(0.88, 1, 36), new THREE.MeshBasicMaterial({color: 0xff8a3a, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false}));
  aro.rotation.x = -Math.PI / 2; aro.position.y = 0.05;
  g.add(disco, aro);
  const vida = tCaida + 0.05, max = kkRadio(x, z, 72);
  addFx(g, vida, (grp, p) => {
    grp.visible = tok.vivo;
    const q = clamp(p * vida / tCaida, 0, 1), r = max * (1 - 0.42 * q);
    disco.scale.setScalar(r); aro.scale.setScalar(r);
    disco.material.opacity = 0.12 + 0.48 * q * q;
    aro.material.opacity = 0.3 + 0.55 * Math.abs(Math.sin(q * 14));
  });
}

// Grieta ramificada con profundidad: labios levantados, paredes (la que mira
// a la cámara iluminada, la opuesta en sombra), fondo negro y losas alzadas.
function kkGrietas(cx, cz, o){
  const capas = [[], [], [], []];       // labios, paredes, fondo, brasas
  const tri = (capa, dist, a, b, c, col) => capas[capa].push({dist, v: [a, b, c], col});
  const cuad = (capa, dist, a, b, c, d, col) => { tri(capa, dist, a, b, c, col); tri(capa, dist, a, c, d, col); };
  const lim = v => clamp(v, -KK_PARED, KK_PARED);

  function seccion(x, z, nx, nz, w){
    const pt = (off, y) => [lim(x + nx * off), y, lim(z + nz * off)];
    const alto = 0.6 + w * 0.3;
    return {
      oi: pt(w * 1.45 + 0.5, 0.32), li: pt(w, alto), fi: pt(w * 0.66, 0.42),
      fd: pt(-w * 0.66, 0.42), ld: pt(-w, alto), od: pt(-w * 1.45 - 0.5, 0.32),
      bi: pt(w * 0.2, 0.5), bd: pt(-w * 0.2, 0.5)
    };
  }
  function rama(x, z, ang, largo, ancho, dist, nivel){
    const pts = [[x, z]];
    let a = ang, hecho = 0, lado = Math.random() < 0.5 ? 1 : -1;
    while(hecho < largo){
      lado = -lado;                                   // quiebres en zigzag
      a = ang + lado * rnd(0.15, 0.8);
      const l = Math.min(rnd(5, 11), largo - hecho + 3);
      x += Math.cos(a) * l; z += Math.sin(a) * l; hecho += l;
      ang += rnd(-0.16, 0.16);
      if(Math.abs(x) > KK_PARED - 3 || Math.abs(z) > KK_PARED - 3) break;
      pts.push([x, z]);
    }
    if(pts.length < 2) return;
    let ant = null, d = dist;
    for(let i = 0; i < pts.length; i++){
      const p = pts[i], p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(pts.length - 1, i + 1)];
      const tx = p1[0] - p0[0], tz = p1[1] - p0[1], m = Math.hypot(tx, tz) || 1;
      const nx = -tz / m, nz = tx / m;
      const w = i === pts.length - 1 ? 0.05 : ancho * Math.pow(1 - i / pts.length, 0.85) * rnd(0.75, 1.2);
      const s = seccion(p[0], p[1], nx, nz, w);
      if(ant){
        const paso = Math.hypot(p[0] - p0[0], p[1] - p0[1]);
        const claro = nz < 0;           // qué pared queda de frente a la cámara
        cuad(0, d, ant.oi, s.oi, s.li, ant.li, claro ? 0x7d7446 : 0x4f6a36);
        cuad(0, d, ant.ld, s.ld, s.od, ant.od, claro ? 0x4f6a36 : 0x7d7446);
        cuad(1, d, ant.li, s.li, s.fi, ant.fi, claro ? 0x67462a : 0x2a1a0e);
        cuad(1, d, ant.fd, s.fd, s.ld, ant.ld, claro ? 0x2a1a0e : 0x67462a);
        cuad(2, d, ant.fi, s.fi, s.fd, ant.fd, 0x060302);
        if(o.brasas && nivel === 0 && d < o.radio * 0.5) cuad(3, d, ant.bi, s.bi, s.bd, ant.bd, 0xc24a0c);
        d += paso;
      }
      ant = s;
      if(nivel < 2 && i > 0 && i < pts.length - 1 && Math.random() < (nivel ? 0.22 : 0.4)){
        rama(p[0], p[1], ang + (Math.random() < 0.5 ? 1 : -1) * rnd(0.7, 1.25), largo * rnd(0.22, 0.42), w * 0.65, d, nivel + 1);
      }
    }
  }
  const R = o.radio, giro = rnd(0, 6.28);
  for(let i = 0; i < o.brazos; i++){
    const a = giro + i / o.brazos * Math.PI * 2 + rnd(-0.22, 0.22);
    rama(cx + Math.cos(a) * R * 0.1, cz + Math.sin(a) * R * 0.1, a, R * rnd(0.7, 0.92), o.ancho * rnd(0.75, 1.15), R * 0.1, 0);
  }
  // anillos de fractura que unen las grietas
  for(let i = 0; i < o.brazos; i++){
    const a = giro + (i + rnd(0.1, 0.4)) / o.brazos * Math.PI * 2, r = R * rnd(0.3, 0.46);
    rama(cx + Math.cos(a) * r, cz + Math.sin(a) * r, a + Math.PI / 2, r * 0.6, o.ancho * 0.4, r, 2);
  }
  // cráter central irregular y hundido
  const N = 14, borde = [], fondo = [], fuera = [];
  for(let i = 0; i < N; i++){
    const a = i / N * Math.PI * 2, r = R * rnd(0.15, 0.22);
    borde.push([lim(cx + Math.cos(a) * r), 2.2, lim(cz + Math.sin(a) * r)]);
    fondo.push([lim(cx + Math.cos(a) * r * 0.55), 0.4, lim(cz + Math.sin(a) * r * 0.55)]);
    fuera.push([lim(cx + Math.cos(a) * r * 1.35), 0.3, lim(cz + Math.sin(a) * r * 1.35)]);
  }
  for(let i = 0; i < N; i++){
    const j = (i + 1) % N, haciaCamara = Math.sin((i + 0.5) / N * Math.PI * 2) < 0;
    cuad(0, 0, fuera[i], fuera[j], borde[j], borde[i], haciaCamara ? 0x4f6a36 : 0x7d7446);
    cuad(1, 0, borde[i], borde[j], fondo[j], fondo[i], haciaCamara ? 0x6e4a2e : 0x2a1a0e);
    tri(2, 0, fondo[i], fondo[j], [cx, 0.38, cz], 0x100804);
  }

  const g = new THREE.Group(), mallas = [], color = new THREE.Color();
  for(let c = 0; c < 4; c++){
    const lista = capas[c];
    if(!lista.length) continue;
    lista.sort((a, b) => a.dist - b.dist);
    const pos = new Float32Array(lista.length * 9), col = new Float32Array(lista.length * 9);
    lista.forEach((t, i) => {
      color.setHex(t.col);
      for(let k = 0; k < 3; k++){
        pos.set(t.v[k], i * 9 + k * 3);
        col[i * 9 + k * 3] = color.r; col[i * 9 + k * 3 + 1] = color.g; col[i * 9 + k * 3 + 2] = color.b;
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setDrawRange(0, 0);
    const mat = new THREE.MeshBasicMaterial({vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false});
    if(c === 3) mat.blending = THREE.AdditiveBlending;
    const m = new THREE.Mesh(geo, mat); m.renderOrder = c + 1; m.frustumCulled = false;
    g.add(m);
    mallas.push({m, c, dist: lista.map(t => t.dist)});
  }
  // losas de tierra levantadas alrededor del cráter
  const nL = Math.round(R / 7);
  const losas = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({color: 0x6f5238, flatShading: true, roughness: 1, transparent: true}), nL);
  losas.frustumCulled = false; losas.castShadow = true;
  const dum = new THREE.Object3D(), datos = [];
  for(let i = 0; i < nL; i++){
    const a = i / nL * Math.PI * 2 + rnd(-0.2, 0.2), r = R * rnd(0.21, 0.31);
    datos.push({x: clamp(cx + Math.cos(a) * r, -KK_PARED + 9, KK_PARED - 9), z: clamp(cz + Math.sin(a) * r, -KK_PARED + 9, KK_PARED - 9), a, incl: rnd(0.3, 0.75),
      sx: R * rnd(0.07, 0.13), sy: R * rnd(0.022, 0.04), sz: R * rnd(0.06, 0.11)});
  }
  g.add(losas);

  addFx(g, o.vida, (grp, p) => {
    grp.visible = o.tok.vivo;
    const t = p * o.vida, frente = R * 1.5 * kkSuave(t / 0.32);
    const fade = clamp((o.vida - t) / 1.1, 0, 1);
    for(const s of mallas){
      let lo = 0, hi = s.dist.length;
      while(lo < hi){ const mid = (lo + hi) >> 1; if(s.dist[mid] <= frente) lo = mid + 1; else hi = mid; }
      s.m.geometry.setDrawRange(0, lo * 3);
      s.m.material.opacity = s.c === 3 ? clamp(1 - t / (o.vida * 0.45), 0, 1) * (0.65 + 0.35 * Math.sin(t * 14)) : fade;
    }
    const sube = kkSuave(t / 0.22);
    for(let i = 0; i < datos.length; i++){
      const q = datos[i];
      dum.position.set(q.x, q.sy * 0.7 * sube, q.z);
      dum.rotation.set(0, -q.a, q.incl * sube, 'YXZ');
      dum.scale.set(q.sx, q.sy, q.sz).multiplyScalar(Math.max(0.01, fade));
      dum.updateMatrix(); losas.setMatrixAt(i, dum.matrix);
    }
    losas.instanceMatrix.needsUpdate = true;
    losas.material.opacity = fade;
    if(p >= 1 && losas.dispose) losas.dispose();
  });
}

// Escombros, chispas y motas (una sola llamada de dibujo por ráfaga)
function kkParticulas(x, y, z, o){
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mat = o.brillo
    ? new THREE.MeshBasicMaterial({color: o.color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false})
    : new THREE.MeshStandardMaterial({color: o.color, flatShading: true, roughness: 1, metalness: 0});
  const im = new THREE.InstancedMesh(geo, mat, o.n);
  im.frustumCulled = false;
  const dum = new THREE.Object3D(), ps = [], disp = o.disp || 3;
  for(let i = 0; i < o.n; i++){
    const a = rnd(0, 6.28), v = o.vel * rnd(0.35, 1), r = rnd(0, disp);
    ps.push({x: x + Math.cos(a) * r, y: y + rnd(-2, 2), z: z + Math.sin(a) * r,
      vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: o.vy * rnd(0.35, 1.15),
      s: o.tam * rnd(0.55, 1.25), gir: rnd(-9, 9), rot: rnd(0, 6)});
  }
  let ant = 0;
  const pintar = (p, dt) => {
    const fin = clamp((1 - p) / 0.3, 0, 1);
    for(let i = 0; i < ps.length; i++){
      const q = ps[i];
      q.vy -= o.grav * dt;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      if(q.y < q.s / 2){ q.y = q.s / 2; q.vy = Math.abs(q.vy) * 0.3; q.vx *= 0.6; q.vz *= 0.6; q.gir *= 0.5; }
      q.x = clamp(q.x, -KK_PARED + 6, KK_PARED - 6); q.z = clamp(q.z, -KK_PARED + 6, KK_PARED - 6);
      q.rot += q.gir * dt;
      dum.position.set(q.x, q.y, q.z);
      dum.rotation.set(q.rot, q.rot * 0.7, 0);
      dum.scale.setScalar(Math.max(0.01, q.s * fin));
      dum.updateMatrix(); im.setMatrixAt(i, dum.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
  };
  pintar(0, 0);
  addFx(im, o.vida, (m, p) => {
    m.visible = o.tok.vivo;
    const t = p * o.vida, dt = Math.max(0, t - ant); ant = t;
    pintar(p, dt);
    if(p >= 1 && im.dispose) im.dispose();
  });
}

function kkPolvo(x, z, o){
  const mat = new THREE.MeshStandardMaterial({color: 0xbfa581, flatShading: true, roughness: 1, transparent: true, opacity: 0.6, depthWrite: false});
  const im = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 4), mat, o.n);
  im.frustumCulled = false;
  const dum = new THREE.Object3D(), ps = [];
  for(let i = 0; i < o.n; i++){
    ps.push({a: i / o.n * Math.PI * 2 + rnd(-0.3, 0.3), v: o.vel * rnd(0.4, 1), h: o.alto * rnd(0.3, 1.2), r: o.r * rnd(0.55, 1.2)});
  }
  const pintar = p => {
    const e = 1 - (1 - p) * (1 - p);
    for(let i = 0; i < ps.length; i++){
      const q = ps[i], r = q.r * (0.35 + e * 0.95);
      dum.position.set(clamp(x + Math.cos(q.a) * q.v * e, -KK_PARED + r, KK_PARED - r), 2 + q.h * e,
        clamp(z + Math.sin(q.a) * q.v * e, -KK_PARED + r, KK_PARED - r));
      dum.scale.set(r, r * 0.8, r);
      dum.updateMatrix(); im.setMatrixAt(i, dum.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
    mat.opacity = 0.6 * (1 - p) * (1 - p);
  };
  pintar(0);
  addFx(im, o.vida, (m, p) => {
    m.visible = o.tok.vivo;
    pintar(p);
    if(p >= 1 && im.dispose) im.dispose();
  });
}

// Destello de impacto: estrella luminosa (simula luz sin crear luces nuevas)
function kkDestello(x, y, z, color, r, tok){
  const g = new THREE.Group(); g.position.set(x, y, z);
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshBasicMaterial({color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false});
  const rayos = [[2, 0.12, 0.12], [0.12, 1.5, 0.12], [0.12, 0.12, 2]];
  for(const s of rayos){ const m = new THREE.Mesh(geo, mat); m.scale.set(s[0], s[1], s[2]); g.add(m); }
  const nucleo = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), mat); g.add(nucleo);
  g.rotation.set(rnd(-0.5, 0.5), rnd(0, 3), rnd(-0.5, 0.5));
  const max = kkRadio(x, z, r);
  g.scale.setScalar(max * 0.5);
  addFx(g, 0.22, (grp, p) => {
    grp.visible = tok.vivo;
    grp.scale.setScalar(max * (0.45 + 0.55 * Math.sin(Math.min(1, p * 1.6) * Math.PI / 2)));
    mat.opacity = 1 - p * p;
  });
}

// Onda del rugido: anillo que sale de la boca, crece y sube
function kkOndaVoz(x, y, z, r, color, vida, tok){
  const mat = new THREE.MeshBasicMaterial({color, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending});
  const m = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 30), mat);
  m.rotation.x = -Math.PI / 2; m.position.set(x, y, z);
  const max = kkRadio(x, z, r);
  m.scale.setScalar(3);
  addFx(m, vida, (o, p) => {
    o.visible = tok.vivo;
    o.scale.setScalar(3 + (max - 3) * p);
    o.position.y = y + p * 46;
    mat.opacity = 0.8 * (1 - p);
  });
}

// Estela del hacha / puños: cinta aditiva con historial de puntos
const KK_EST_N = 10;
function kkCrearEstela(){
  const pos = new Float32Array(KK_EST_N * 6), col = new Float32Array(KK_EST_N * 6), idx = [];
  for(let i = 0; i < KK_EST_N - 1; i++){
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending}));
  m.frustumCulled = false; m.visible = false;
  m.userData.n = 0;
  scene.add(m);
  return m;
}

function kkActualizarEstela(e, md, dt){
  const est = md.estela;
  if(!est) return;
  let activa = false, azul = e.fase2, obj = null, y0 = 0, z0 = 0, y1 = 0, z1 = 0;
  if(e.estado === 'normal' && e.atq){
    const a = KK_ATAQUES[e.atq];
    const v = a.estela || [0.34, 0.66];
    if(e.atqT >= v[0] && e.atqT <= v[1]){
      activa = true;
      if(azul){ obj = md.hacha; y0 = 24; z0 = 14; y1 = 46; z1 = 25; }
      else {
        const izq = e.atq === 'ganchoL' || e.atq === 'reves';
        obj = md.brazos[izq ? 0 : 1].mano; y0 = -3; y1 = -19;
      }
    }
  }
  const pos = est.geometry.attributes.position.array, col = est.geometry.attributes.color.array;
  if(!activa){
    if(est.userData.n > 0){ for(let i = 0; i < col.length; i++) col[i] *= Math.exp(-dt * 16); est.userData.n -= dt * 60; }
    else est.visible = false;
    est.geometry.attributes.color.needsUpdate = true;
    return;
  }
  const nuevo = !est.visible;
  for(let i = KK_EST_N - 1; i > 0; i--) pos.copyWithin(i * 6, (i - 1) * 6, i * 6);
  let v = kkPunto(obj, 0, y0, z0); pos[0] = v.x; pos[1] = v.y; pos[2] = v.z;
  v = kkPunto(obj, 0, y1, z1); pos[3] = v.x; pos[4] = v.y; pos[5] = v.z;
  if(nuevo) for(let i = 1; i < KK_EST_N; i++) pos.copyWithin(i * 6, 0, 6);
  const r = azul ? 0.25 : 0.5, g = azul ? 0.7 : 0.42, b = azul ? 1 : 0.28;
  for(let i = 0; i < KK_EST_N; i++){
    const f = Math.pow(1 - i / (KK_EST_N - 1), 1.6) * (azul ? 0.9 : 0.55);
    col.set([r * f * 0.4, g * f * 0.4, b * f * 0.4, r * f, g * f, b * f], i * 6);
  }
  est.geometry.attributes.position.needsUpdate = true;
  est.geometry.attributes.color.needsUpdate = true;
  est.visible = true; est.userData.n = 8;
}

// =====================================================================
//  CONSTRUCCIÓN DEL MODELO
// =====================================================================
// Acumula piezas y las fusiona en una sola malla por articulación
function kkLote(){
  const piezas = [];
  const add = (geo, col, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if(g !== geo) geo.dispose();
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
    g.applyMatrix4(m);
    piezas.push({g, col});
  };
  add.malla = (material, padre) => {
    let n = 0;
    for(const p of piezas) n += p.g.attributes.position.count;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
    const c = new THREE.Color();
    let o = 0;
    for(const p of piezas){
      const cnt = p.g.attributes.position.count;
      pos.set(p.g.attributes.position.array, o * 3);
      nor.set(p.g.attributes.normal.array, o * 3);
      c.setHex(p.col);
      for(let i = 0; i < cnt; i++){ col[(o + i) * 3] = c.r; col[(o + i) * 3 + 1] = c.g; col[(o + i) * 3 + 2] = c.b; }
      o += cnt; p.g.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const m = new THREE.Mesh(geo, material); m.castShadow = true;
    padre.add(m);
    return m;
  };
  return add;
}

function kkGrupo(padre, x = 0, y = 0, z = 0){
  const g = new THREE.Group(); g.position.set(x, y, z); padre.add(g);
  return g;
}

function kkCrearHacha(mats){
  const g = new THREE.Group();
  const matArma = new THREE.MeshStandardMaterial({vertexColors: true, flatShading: true, roughness: 0.45, metalness: 0.35});
  const MADERA = 0x4a2f1b, CUERO = 0x2b1a10, METAL = 0x8d97a8, OSCURO = 0x3c4352, HUESO = 0xe8dcc0, ORO = 0xc9972f;
  const a = kkLote();
  a(cyl(1.9, 2.3, 58, 7), MADERA, 0, 16, 0);
  for(let i = 0; i < 7; i++) a(cyl(2.7, 2.7, 1.5, 7), i % 2 ? CUERO : 0x6b4428, 0, -7 + i * 2.3, 0, 0, 0, i % 2 ? 0.1 : -0.1);
  a(cyl(3.4, 2.4, 3.4, 7), METAL, 0, -13, 0);
  a(cone(2.6, 7, 6), METAL, 0, -18, 0, Math.PI);
  a(cyl(3, 3, 2.4, 7), ORO, 0, 11, 0);
  a(cyl(3.6, 3.6, 3, 7), OSCURO, 0, 24, 0);
  a(box(5.6, 20, 7), OSCURO, 0, 36, 0);
  a(box(6.4, 2.6, 8), METAL, 0, 46, 0);
  a(box(6.4, 2.6, 8), METAL, 0, 26, 0);
  a(cone(2.8, 13, 4), METAL, 0, 53, 0);
  for(const s of [-1, 1]) for(const y of [30, 42]) a(sph(1, 5), ORO, s * 3.1, y, 0);
  // contrafilo con púas
  a(box(3.4, 8, 6), METAL, 0, 36, -6);
  a(cone(3.4, 13, 4), METAL, 0, 36, -15, -Math.PI / 2, 0, 0, 0.55, 1, 1);
  a(cone(2, 8, 4), METAL, 0, 42, -10, -Math.PI / 2 + 0.55, 0, 0, 0.55, 1, 1);
  a(cone(2, 8, 4), METAL, 0, 30, -10, -Math.PI / 2 - 0.55, 0, 0, 0.55, 1, 1);
  // tiras de cuero con colmillos
  for(const s of [-1, 1]){
    a(box(0.8, 11, 1.6), CUERO, s * 3.2, 18, -1, 0, 0, s * 0.22);
    a(cone(1.2, 4.6, 4), HUESO, s * 4.6, 10.5, -1, Math.PI, 0, s * 0.22);
  }
  a.malla(matArma, g);

  // hoja principal en forma de media luna
  const forma = (esc) => {
    const s = new THREE.Shape();
    const pts = [[0, 8], [7, 9], [13, 14], [18, 22], [23, 18], [27, 9], [28.5, 0], [27, -10], [22, -20], [15, -25], [16, -16], [11, -11], [6, -9], [0, -8]];
    s.moveTo(pts[0][0] * esc, pts[0][1] * esc);
    for(let i = 1; i < pts.length; i++) s.lineTo(pts[i][0] * esc, pts[i][1] * esc);
    s.lineTo(pts[0][0] * esc, pts[0][1] * esc);
    return s;
  };
  const geoHoja = new THREE.ExtrudeGeometry(forma(1), {depth: 2.2, bevelEnabled: false});
  geoHoja.translate(0, 0, -1.1);
  const matHoja = new THREE.MeshStandardMaterial({color: 0x1878d8, emissive: 0x0d5fbf, emissiveIntensity: 1.3, roughness: 0.25, metalness: 0.3, flatShading: true});
  const hoja = new THREE.Mesh(geoHoja, matHoja);
  hoja.rotation.y = -Math.PI / 2; hoja.position.set(0, 36, 2.5); hoja.castShadow = true;
  g.add(hoja);
  // placa central de acero, filo brillante, runas y gema
  const placa = kkLote();
  for(const z of [-1.7, 1.7]){
    placa(box(9, 11, 1), OSCURO, 5, 0, z);
    placa(box(7, 2, 1), METAL, 10, 6, z, 0, 0, 0.6);
    placa(box(7, 2, 1), METAL, 10, -6, z, 0, 0, -0.6);
    placa(sph(1.1, 5), ORO, 2.5, 3.8, z * 1.2); placa(sph(1.1, 5), ORO, 2.5, -3.8, z * 1.2);
  }
  placa.malla(matArma, hoja);

  const luz = kkLote();
  const filo = [[18, 22], [23, 18], [27, 9], [28.5, 0], [27, -10], [22, -20], [15, -25]];
  for(let i = 0; i < filo.length - 1; i++){
    const [x1, y1] = filo[i], [x2, y2] = filo[i + 1];
    luz(box(Math.hypot(x2 - x1, y2 - y1) + 0.6, 1.5, 3), 0xdff6ff, (x1 + x2) / 2, (y1 + y2) / 2, 0, 0, 0, Math.atan2(y2 - y1, x2 - x1));
  }
  for(const z of [-1.4, 1.4]){
    luz(box(1.2, 8, 0.5), 0x9fe8ff, 16, 5, z, 0, 0, -0.5);
    luz(box(1.2, 7, 0.5), 0x9fe8ff, 19, -1, z, 0, 0, 0.55);
    luz(box(1.2, 8, 0.5), 0x9fe8ff, 17, -8, z, 0, 0, -0.35);
    luz(sph(2.6, 6), 0xbff4ff, 5.5, 0, z * 1.35, 0, 0, 0, 1, 1, 0.5);
  }
  const matLuz = new THREE.MeshBasicMaterial({vertexColors: true, transparent: true});
  luz.malla(matLuz, hoja);

  const matHalo = new THREE.MeshBasicMaterial({color: 0x3fb4ff, transparent: true, opacity: 0.26, blending: THREE.AdditiveBlending, depthWrite: false});
  const geoHalo = new THREE.ExtrudeGeometry(forma(1.13), {depth: 4.4, bevelEnabled: false});
  geoHalo.translate(-1, 0, -2.2);
  const halo = new THREE.Mesh(geoHalo, matHalo); hoja.add(halo);
  matHalo.userData.op = 0.26;

  // esquirlas de energía que orbitan la hoja
  const geoCh = new THREE.BoxGeometry(1.5, 1.5, 1.5);
  const chispas = [0, 1, 2].map(() => { const m = new THREE.Mesh(geoCh, matLuz); g.add(m); return m; });
  mats.push(matArma, matHoja, matLuz, matHalo);
  g.userData = {hoja, matHoja, halo, chispas};
  return g;
}

function buildKingKong(){
  const out = new THREE.Group(), g = new THREE.Group(), raiz = new THREE.Group();
  g.scale.setScalar(KK_ESC); out.add(g); g.add(raiz);

  // pelaje pardo oscuro, piel negra/gris (según la referencia del personaje)
  const P1 = 0x2b2219, P2 = 0x3d3124, P3 = 0x4e402d, LOMO = 0x59534b,
        PIEL = 0x1d1b1a, PIEL2 = 0x2c2a28, PECHO = 0x343230, ABDOMEN = 0x352a20,
        CARA = 0x3b3835, CEJA = 0x44413d, LABIO = 0x494541,
        DIENTE = 0xe8e0cc, BOCA = 0x5e1516, CICATRIZ = 0x77706a;
  const matCuerpo = new THREE.MeshStandardMaterial({vertexColors: true, flatShading: true, roughness: 0.94, metalness: 0});
  const mats = [matCuerpo];
  const PI = Math.PI;
  // bola facetada deformada y mechón redondeado (sin puntas: un gorila no es un lobo)
  const bola = (a, r, col, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0, lados = 8) =>
    a(sph(r, lados), col, x, y, z, rx, ry, rz, sx, sy, sz);
  const mechon = (a, r, col, x, y, z, rx = 0, rz = 0) => a(sph(r, 5), col, x, y, z, rx, 0, rz, 0.8, 1.55, 0.8);

  // ---------- PELVIS (estrecha, para que el torso se vea enorme) ----------
  const pelvis = kkGrupo(raiz, 0, 32, 0);
  let a = kkLote();
  bola(a, 13.5, P1, 0, 0, -0.5, 1.15, 0.85, 0.9);
  for(let i = 0; i < 9; i++){
    const an = i / 9 * PI * 2;
    mechon(a, 3.4, i % 2 ? P1 : P2, Math.sin(an) * 13, -4, Math.cos(an) * 10);
  }
  a.malla(matCuerpo, pelvis);

  // ---------- PIERNAS (gruesas, con pies anchos y negros) ----------
  const pierna = s => {
    const l = kkGrupo(pelvis, s * 12, -3, 0);
    a = kkLote();
    bola(a, 11.4, P1, 0, -1.5, 0);
    a(cyl(11.8, 8.8, 15, 8), P2, 0, -8.5, 0);
    bola(a, 6.5, P3, s * 3.2, -7, 3, 1, 1.5, 0.9);
    mechon(a, 3.6, P2, s * 6.5, -10, -3, 0.2, s * 0.25);
    a.malla(matCuerpo, l);
    const shin = kkGrupo(l, 0, -16, 0);
    a = kkLote();
    bola(a, 9, P2, 0, 0, 0.5);
    a(cyl(8.8, 9.4, 11, 8), P1, 0, -6, 0);
    for(let i = 0; i < 6; i++){
      const an = i / 6 * PI * 2;
      mechon(a, 2.7, i % 2 ? P1 : P2, Math.sin(an) * 7, -6.8, Math.cos(an) * 6.6);
    }
    a.malla(matCuerpo, shin);
    const pie = kkGrupo(shin, 0, -12.6, 0);
    a = kkLote();
    bola(a, 8.5, PIEL2, 0, 0.3, 3, 1.05, 0.48, 1.3);
    a(box(16, 3.4, 13), PIEL, 0, -1.3, 4);
    for(let i = 0; i < 4; i++){
      const x = (i - 1.5) * 4.1;
      bola(a, 2.4, PIEL, x, -0.7, 13.6 - Math.abs(x) * 0.25, 0.95, 0.9, 1.45, 0, 0, 0, 6);
      a(box(2, 0.8, 1.8), LABIO, x, 1.3, 15.4 - Math.abs(x) * 0.25);
    }
    bola(a, 3, PIEL, -s * 9.6, -0.6, 7, 0.95, 0.8, 1.7, 0, -s * 0.55, 0, 6);
    a.malla(matCuerpo, pie);
    return {l, shin, pie};
  };
  const piernas = [pierna(-1), pierna(1)];

  // ---------- TORSO (en V: cintura media, pecho y hombros descomunales) ----------
  const torso = kkGrupo(pelvis, 0, 5, 0);
  a = kkLote();
  a(cyl(19, 13.5, 20, 9), P1, 0, 7, -0.5, 0, 0, 0, 1.08, 1, 0.8);
  for(let i = 0; i < 3; i++) for(const s of [-1, 1])
    bola(a, 4.2, ABDOMEN, s * (3.7 + i * 0.3), 1.5 + i * 5.2, 9 + i * 1.2, 1.05, 0.68, 0.45, 0, 0, 0, 6);
  // joroba, lomo y trapecios que suben hasta la nuca
  bola(a, 19, P1, 0, 31, -6, 1.45, 0.98, 0.82);
  bola(a, 13, LOMO, 0, 24, -15.5, 1.3, 1.15, 0.45);
  for(const s of [-1, 1]){
    bola(a, 12, P2, s * 13, 40, -1.5, 1.45, 0.72, 0.95, 0, 0, -s * 0.34);
    for(let i = 0; i < 3; i++) mechon(a, 3.8, i % 2 ? P1 : P2, s * (6 + i * 6), 44 - i * 2.4, -11, -0.7, -s * 0.3);
  }
  a.malla(matCuerpo, torso);

  // caja torácica (se hincha al respirar y rugir)
  const pecho = kkGrupo(torso, 0, 25, 0);
  a = kkLote();
  a(cyl(24, 18, 23, 10), P1, 0, 1, -1.5, 0, 0, 0, 1.12, 1, 0.68);
  for(const s of [-1, 1]){
    bola(a, 12, PECHO, s * 10.6, 3.5, 9.5, 1.1, 0.82, 0.62, 0, s * 0.2, s * 0.14);
    bola(a, 1.1, PIEL, s * 13, -1.5, 16.4, 1, 1, 0.6, 0, 0, 0, 5);
    bola(a, 8, P2, s * 21, -1, 3, 0.8, 1.5, 1);
    for(let i = 0; i < 3; i++) mechon(a, 3.4, i % 2 ? P2 : P3, s * (23 - i * 1.5), 9 - i * 7, 8, 0.2, s * 0.35);
  }
  // cicatrices de viejas batallas
  for(let i = 0; i < 3; i++) a(box(0.8, 12 - i * 2, 0.6), CICATRIZ, 8 + i * 3.4, 6 - i * 0.6, 17.2 - i * 0.5, -0.1, 0.18, -0.72);
  for(let i = 0; i < 3; i++) bola(a, 0.9, PIEL, -14 + i * 3, 7 - i * 2.3, 16.4 + i * 0.2, 1, 1, 0.6, 0, 0, 0, 5);
  a(box(0.7, 15, 0.6), PIEL, 0, 0, 14.4);                           // surco del esternón
  a.malla(matCuerpo, pecho);

  // ---------- CABEZA DE GORILA: cráneo en cúpula, cara plana y ancha ----------
  const cabeza = kkGrupo(torso, 0, 40, 13);
  cabeza.scale.setScalar(1.12);
  a = kkLote();
  bola(a, 11.5, P1, 0, 6, -2.5, 1.12, 1, 0.96, 0, 0, 0, 9);
  bola(a, 8.6, P2, 0, 11.2, -3.4, 0.98, 0.96, 1.05);                // cúpula (cresta sagital redondeada)
  for(const s of [-1, 1]){
    bola(a, 6.4, P1, s * 8.2, 0, 1, 0.9, 1.35, 1);                  // músculos de la mandíbula
    bola(a, 3, CARA, s * 12.6, 5.5, -2.5, 0.55, 1.05, 0.9, 0, 0, 0, 7);   // orejas pequeñas y redondas
    bola(a, 1.5, PIEL, s * 13.7, 5.5, -2.3, 0.5, 1, 0.9, 0, 0, 0, 6);
    bola(a, 5, CARA, s * 5.6, 3.6, 7.2, 1.05, 1.05, 0.72);          // pómulos / antifaz
    a(box(6, 4.2, 1), PIEL, s * 4.4, 5.9, 10.6);                    // cuenca del ojo
  }
  bola(a, 6, CARA, 0, 6.5, 6.5, 1.1, 1.1, 0.72);
  // nariz chata y ancha con dos grandes fosas
  bola(a, 2.6, CARA, 0, 4.4, 10.8, 1, 1.35, 0.9, 0, 0, 0, 6);
  for(const s of [-1, 1]){
    bola(a, 2.9, LABIO, s * 2.5, 1.9, 12.3, 1.05, 0.85, 0.9, 0, 0, -s * 0.3, 7);
    bola(a, 1.35, 0x070605, s * 2.3, 1.6, 14.6, 1.25, 0.8, 0.6, 0, 0, s * 0.45, 6);
  }
  a(box(0.7, 3.4, 0.8), PIEL, 0, 2.3, 15);
  // belfo superior redondo y corto (nada de hocico largo)
  bola(a, 7.4, CARA, 0, -1.6, 8.6, 1.3, 0.62, 0.85, 0, 0, 0, 9);
  a(box(9, 0.9, 1.4), PIEL, 0, -4.3, 14.2);                         // línea de la boca
  for(const s of [-1, 1]) a(box(4, 0.9, 1.4), PIEL, s * 5.8, -5, 13, 0, s * 0.45, -s * 0.38);
  a(box(10, 1, 7), BOCA, 0, -4, 9);                                 // paladar
  for(const s of [-1, 1]){
    a(cone(1.15, 3.8, 5), DIENTE, s * 4.6, -5.6, 12.4, PI);         // colmillos superiores
    a(box(1.6, 1.5, 0.8), DIENTE, s * 1.1, -4.8, 13);
  }
  a.malla(matCuerpo, cabeza);

  // ojos ámbar, pequeños y hundidos bajo el arco de la ceja
  const ojo0 = glow(box(3.9, 2.6, 1.2), 0x9c4a0a, -4.4, 5.9, 11.4);
  const matOjo = ojo0.material; matOjo.emissiveIntensity = 0.55; mats.push(matOjo);
  const ojo1 = new THREE.Mesh(box(3.9, 2.6, 1.2), matOjo); ojo1.position.set(4.4, 5.9, 11.4);
  cabeza.add(ojo0, ojo1);
  const matPup = new THREE.MeshBasicMaterial({color: 0x0a0503}); mats.push(matPup);
  const matBril = new THREE.MeshBasicMaterial({color: 0xffffff}); mats.push(matBril);
  const pupilas = [ojo0, ojo1].map(o => {
    const h = kkGrupo(o, 0, 0, 0.7);
    const p = new THREE.Mesh(box(1.7, 2.1, 0.4), matPup); h.add(p);
    const b = new THREE.Mesh(box(0.5, 0.5, 0.3), matBril); b.position.set(0.5, 0.6, 0.25); h.add(b);
    return h;
  });
  const parpados = [-1, 1].map(s => {
    const h = kkGrupo(cabeza, s * 4.4, 7.35, 12.15);
    const geo = box(4.8, 3.1, 0.5); geo.translate(0, -1.55, 0);
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({color: CARA, flatShading: true, roughness: 0.9}));
    mats.push(m.material); h.add(m); h.scale.y = 0.12;
    return h;
  });
  // arco superciliar grueso y prominente
  const cejas = [-1, 1].map(s => {
    const h = kkGrupo(cabeza, s * 4.9, 9.4, 10);
    a = kkLote();
    bola(a, 4.6, CEJA, 0, 0, 0, 1.3, 0.55, 0.65, 0, 0, 0, 7);
    bola(a, 3.6, P1, s * 1.2, 2, -1.4, 1.45, 0.6, 0.8, 0, 0, 0, 6);
    a.malla(matCuerpo, h);
    return h;
  });

  const mandibula = kkGrupo(cabeza, 0, -4, 3);
  a = kkLote();
  bola(a, 8, CARA, 0, -3, 5.6, 1.22, 0.56, 1.02, 0, 0, 0, 9);       // mentón ancho
  bola(a, 6, P1, 0, -5.4, 2.6, 1.3, 0.7, 1);
  a(box(10.5, 1.2, 4), LABIO, 0, -1.1, 11.4);                       // labio inferior
  a(box(9, 0.8, 8), BOCA, 0, -0.7, 6.4);
  a(box(5, 0.8, 6), 0x9a3d42, 0, -0.3, 6.8);                        // lengua
  for(const s of [-1, 1]){
    a(cone(1.1, 3.4, 5), DIENTE, s * 4.6, 0.3, 10.4);               // colmillos inferiores
    a(box(1.5, 1.4, 0.8), DIENTE, s * 1.1, -0.4, 11);
  }
  a.malla(matCuerpo, mandibula);
  // colmillo que asoma con la boca cerrada
  a = kkLote();
  a(cone(0.75, 2.6, 4), DIENTE, 4.9, -5.2, 13.9);
  a.malla(matCuerpo, cabeza);

  // ---------- BRAZOS COLOSALES ----------
  const brazo = s => {
    const b = kkGrupo(torso, s * 31, 34, 0);
    a = kkLote();
    bola(a, 14.5, P2, -s * 1.5, 0, 0, 1.08, 1, 1.02, 0, 0, 0, 9);    // deltoides
    a(cyl(12.5, 10.2, 20, 9), P1, 0, -12, 0);
    bola(a, 9.5, P2, 0, -11, 4, 1.05, 1.3, 0.9);                     // bíceps
    bola(a, 8.5, P1, s * 2, -13, -4.5, 1.05, 1.4, 0.95);             // tríceps
    for(let i = 0; i < 3; i++) mechon(a, 4.2, i % 2 ? P3 : P2, s * (11.5 - i), -3 - i * 6.5, -3, 0.2, s * 0.3);
    a.malla(matCuerpo, b);
    const fore = kkGrupo(b, 0, -23, 0);
    a = kkLote();
    bola(a, 10, P1, 0, 0, 0);
    bola(a, 12.6, P2, s * 0.8, -10, 0, 1, 1.18, 1, 0, 0, 0, 9);      // antebrazo de gorila
    a(cyl(11.2, 9.8, 9, 9), P1, 0, -18, 0);
    for(let i = 0; i < 9; i++){
      const an = i / 9 * PI * 2;
      mechon(a, 3.7, i % 3 === 0 ? P3 : (i % 2 ? P1 : P2), Math.sin(an) * 9.6, -18.5 - (i % 2) * 1.5, Math.cos(an) * 9.2);
    }
    for(let i = 0; i < 3; i++) mechon(a, 4.4, i % 2 ? P2 : P3, s * 8.5, -6 - i * 4, -6, 0.3, s * 0.2);
    a.malla(matCuerpo, fore);
    const mano = kkGrupo(fore, 0, -22, 0);
    a = kkLote();
    bola(a, 9, PIEL2, 0, -4.5, 0, 1.12, 0.82, 0.85);
    a(box(16, 8, 10), PIEL, 0, -6, 0.6);
    bola(a, 8.6, P1, 0, -2, -3.4, 1.1, 0.75, 0.7);
    for(let i = 0; i < 4; i++) bola(a, 2.8, PIEL2, -6.3 + i * 4.2, -9.2, 5.2, 1, 1, 0.9, 0, 0, 0, 6);
    bola(a, 3.3, PIEL, -s * 9.6, -6, 3.4, 1, 1.7, 1, 0, 0, -s * 0.4, 6);
    bola(a, 2.6, PIEL2, -s * 10.6, -11.4, 4.6, 1, 1.4, 1, -0.2, 0, -s * 0.1, 6);
    a.malla(matCuerpo, mano);
    const dedos = kkGrupo(mano, 0, -10, 3);
    a = kkLote();
    for(let i = 0; i < 4; i++){
      a(cyl(2.15, 2.05, 6.4, 6), PIEL, -6.3 + i * 4.2, -2.6, 0.4);
      bola(a, 2.1, PIEL2, -6.3 + i * 4.2, -5.8, 0.4, 1, 1, 1, 0, 0, 0, 6);
      a(cyl(1.95, 1.7, 3.8, 6), PIEL, -6.3 + i * 4.2, -7.6, 0.1);
      a(box(2, 1.6, 0.8), LABIO, -6.3 + i * 4.2, -8.4, 1.8);
    }
    a.malla(matCuerpo, dedos);
    return {a: b, fore, mano, dedos};
  };
  const brazos = [brazo(-1), brazo(1)];

  const hacha = kkCrearHacha(mats);
  hacha.position.set(0, -10, 2); hacha.visible = false; hacha.scale.setScalar(0.001);
  brazos[1].mano.add(hacha);

  // líneas de velocidad de la caída
  const lineas = new THREE.Group(); lineas.visible = false;
  const matL = new THREE.MeshBasicMaterial({color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false});
  matL.userData.op = 0.35; mats.push(matL);
  for(let i = 0; i < 9; i++){
    const an = i / 9 * PI * 2, r = 30 + (i % 3) * 7;
    const ln = new THREE.Mesh(box(1.2, 70 + (i % 3) * 25, 1.2), matL);
    ln.position.set(Math.cos(an) * r, 110 + (i % 2) * 20, Math.sin(an) * r);
    lineas.add(ln);
  }
  raiz.add(lineas);

  out.userData = {
    h: 135, g, raiz, pelvis, torso, pecho, cabeza, mandibula, piernas, brazos,
    cejaL: cejas[0], cejaR: cejas[1], parpados, pupilas, matOjo, matCuerpo, mats,
    ojos: [ojo0, ojo1], manoR: brazos[1].mano, armL: brazos[0].a, armR: brazos[1].a,
    foreL: brazos[0].fore, foreR: brazos[1].fore, legL: piernas[0].l, legR: piernas[1].l,
    shinL: piernas[0].shin, shinR: piernas[1].shin, pieL: piernas[0].pie, pieR: piernas[1].pie,
    hacha, hoja: hacha.userData.hoja, matHoja: hacha.userData.matHoja, halo: hacha.userData.halo,
    chispas: hacha.userData.chispas, lineas, estela: null, C: null, P: null
  };
  return out;
}
