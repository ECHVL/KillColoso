// =====================================================================
//  ENTIDAD: SCP-096 "Shy Guy"
//  Ciclo: emerge sentado en una esquina → solloza → cuando el Coloso lo
//  fija como objetivo principal se levanta → llora y se desespera 35 s →
//  grita, corre y araña. Al "morir" huye a una esquina, se sienta y se
//  desvanece. Todo el movimiento es procedural y suavizado.
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

(function(){
// ---------- AJUSTES ----------
const CFG = {
  hp: 2700,
  dano: 50,
  cadencia: 0.5,        // segundos entre rasguños
  velocidad: 95,        // carrera
  velHuida: 45,         // caminata al morir
  esquina: 148,         // distancia al centro en X y Z
  tEmerger: 3,
  tLevantarse: 4,
  tLlanto: 35,
  distIgnorar: 110,     // el Coloso se acerca hasta aquí y luego lo ignora mientras llora
  alcance: 46,          // distancia al centro del Coloso para arañar
  danoEnReposo: 0       // 0 = inmune sentado/llorando; 1 = daño normal
};
let ultimaEsquina = -1;
const ESQ = [[-1,-1],[1,-1],[1,1],[-1,1]];

// ---------- MODELO (50 u de alto de pie) ----------
function build(){
  const g = new THREE.Group(), root = new THREE.Group();
  g.add(root);
  const M = {};
  const material = c => M[c] || (M[c] = new THREE.MeshStandardMaterial({color: c, flatShading: true, roughness: .9, transparent: true}));
  const PIEL = 0xd8d2d0, SOMBRA = 0xaa9da3, SANGRE = 0x8a2a30, NEGRO = 0x1a0507;
  const pieza = (p, geo, c, x, y, z, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Mesh(geo, material(c));
    m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; p.add(m); return m;
  };
  const grupo = (p, x, y, z) => { const n = new THREE.Group(); n.position.set(x, y, z); p.add(n); return n; };
  const hueso = (p, a, b, l) => pieza(p, cyl(a, b, l, 6), PIEL, 0, -l / 2, 0);

  const pelvis = grupo(root, 0, 24, 0);
  pieza(pelvis, sph(3, 7), PIEL, 0, 0, 0, 1.25, .8, .8);
  const espalda = grupo(pelvis, 0, 0, 0);
  pieza(espalda, cyl(2, 2.5, 6, 7), SOMBRA, 0, 3, 0, 1, 1, .7);
  const pecho = grupo(espalda, 0, 9, 0);
  pieza(pecho, cyl(5, 2.6, 8, 8), PIEL, 0, 0, 0, 1.1, 1, .65);
  for(let i = 0; i < 4; i++){
    for(const s of [-1, 1]) pieza(pecho, box(3.6, .45, .5), SOMBRA, s * 2.1, 1.6 - i * 1.4, 2.9 - i * .28).rotation.z = s * .22;
    pieza(espalda, sph(.7, 5), SOMBRA, 0, 3 + i * 2.5, -2.4 - (i > 1 ? .9 : 0));
  }
  for(const s of [-1, 1]) pieza(pecho, box(4.8, .7, .9), SOMBRA, s * 2.6, 3.8, 2.4).rotation.z = s * .18;
  pieza(espalda, cyl(1.3, 1.7, 4, 6), PIEL, 0, 14, 0);

  const cabeza = grupo(espalda, 0, 16, 0);
  pieza(cabeza, sph(4.5, 9), PIEL, 0, 4.2, 0, .85, 1.3, .95);
  pieza(cabeza, box(1, 2.4, 1.3), PIEL, 0, 3, 4.1);
  for(const s of [-1, 1]){
    pieza(cabeza, sph(1.35, 7), SOMBRA, s * 1.6, 4.5, 3.4, 1, 1, .5);
    const ojo = glow(sph(.75, 7), 0xeafffa, s * 1.6, 4.5, 4.1);
    cabeza.add(ojo);
    pieza(cabeza, box(.5, 1.8, 1.2), PIEL, s * 3.9, 3.8, 0);
  }
  const mandibula = grupo(cabeza, 0, 2, 2.6);
  const boca = pieza(mandibula, sph(1.8, 8), NEGRO, 0, -.6, .9, 1, 1, .55);
  const menton = pieza(mandibula, box(2.8, 1, 2), PIEL, 0, -2, .4);
  const dientes = [];
  for(let i = -2; i <= 2; i++) dientes.push(pieza(mandibula, cone(.22, .8, 4), 0xc9bfa8, i * .45, -1.4, 1.7));

  const brazo = s => {
    const hombro = grupo(pecho, s * 5.3, 3, 0);
    pieza(hombro, sph(1.6, 6), PIEL, 0, 0, 0);
    hueso(hombro, 1.25, .85, 12);
    const codo = grupo(hombro, 0, -12, 0);
    pieza(codo, sph(1.05, 6), SOMBRA, 0, 0, 0);
    hueso(codo, .9, .65, 13);
    const muneca = grupo(codo, 0, -13, 0);
    pieza(muneca, box(3.2, 3.4, 1.1), PIEL, 0, -1.6, 0);
    pieza(muneca, box(2, 2, .2), SANGRE, 0, -1.8, .6);
    const dedos = [];
    for(let i = 0; i < 4; i++){
      const d = grupo(muneca, (i - 1.5) * .85, -3.2, 0);
      d.rotation.z = (i - 1.5) * .12;
      hueso(d, .38, .28, 3);
      const punta = grupo(d, 0, -3, 0);
      pieza(punta, cone(.32, 2.6, 5), SANGRE, 0, -1.3, 0).rotation.x = Math.PI;
      dedos.push(d, punta);
    }
    pieza(muneca, cone(.45, 3, 5), SANGRE, -s * 2.1, -2.2, .3).rotation.z = -s * 2.5;
    return {hombro, codo, muneca, dedos};
  };
  const pierna = s => {
    const cadera = grupo(pelvis, s * 2.6, 0, 0);
    hueso(cadera, 1.6, 1, 11);
    const rodilla = grupo(cadera, 0, -11, 0);
    pieza(rodilla, sph(1.2, 6), SOMBRA, 0, 0, 0);
    hueso(rodilla, 1, .65, 12);
    const tobillo = grupo(rodilla, 0, -12, 0);
    pieza(tobillo, box(2.2, 1.1, 4.6), PIEL, 0, -.6, 1.6);
    for(let i = -1; i <= 1; i++) pieza(tobillo, box(.55, .6, 1.4), SOMBRA, i * .7, -.8, 4.4);
    return {cadera, rodilla, tobillo};
  };
  g.userData = {h: 50, root, pelvis, espalda, pecho, cabeza, mandibula, boca, menton, dientes,
    bI: brazo(-1), bD: brazo(1), pI: pierna(-1), pD: pierna(1), mats: M};
  return g;
}

// ---------- PARTÍCULAS Y EFECTOS (el juego libera geometría y material) ----------
function chispas(x, y, z, color, n, fuerza, grav, vida, tam){
  const pos = new Float32Array(n * 3), v = [];
  for(let i = 0; i < n; i++){
    pos.set([x, y, z], i * 3);
    v.push([rnd(-1, 1) * fuerza, rnd(0, 1) * fuerza, rnd(-1, 1) * fuerza]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({color, size: tam, transparent: true, depthWrite: false}));
  pts.frustumCulled = false;
  addFx(pts, vida, (m, p) => {
    const s = p * vida;
    for(let i = 0; i < n; i++){
      pos[i * 3] = clamp(x + v[i][0] * s, -175, 175);
      pos[i * 3 + 1] = Math.max(.6, y + v[i][1] * s - grav * s * s);
      pos[i * 3 + 2] = clamp(z + v[i][2] * s, -175, 175);
    }
    geo.attributes.position.needsUpdate = true;
    m.material.opacity = 1 - p;
  });
}
function zarpazo(x, y, z, rot, incl){
  const g = new THREE.Group();
  for(let i = -1; i <= 1; i++){
    const m = new THREE.Mesh(new THREE.TorusGeometry(11, .55, 4, 14, 1.9),
      new THREE.MeshBasicMaterial({color: i ? 0xb3121f : 0xffe5e5, transparent: true, depthWrite: false}));
    m.position.set(0, i * 3.2, 0); g.add(m);
  }
  g.position.set(x, y, z); g.rotation.set(0, rot, incl);
  addFx(g, .22, (o, p) => {
    o.scale.setScalar(.6 + p * .7);
    o.children.forEach(c => c.material.opacity = 1 - p);
  });
}

// ---------- POSES ----------
// lean, cabeza, ladeo, boca, caderaI, rodillaI, caderaD, rodillaD,
// brazoI[hombroX, abre, codoX, cierra, muñeca], brazoD[...], garra, abrePiernas
const brazos = (i, d) => i.concat(d || i);
const P = (lean, cab, lad, boca, ci, ri, cd, rd, bi, bd, garra, abre = 0) =>
  [lean, cab, lad, boca, ci, ri, cd, rd].concat(brazos(bi, bd), garra, abre);

function pose(e){
  const t = e.t, f = e.fase, s = Math.sin;
  const respira = s(t * 2.2), sollozo = Math.pow(Math.max(0, s(t * 5.1)), 3) * (.6 + .4 * s(t * .9));
  // Sentado en el suelo: rodillas arriba y separadas, codos abiertos y manos juntas al frente
  const sentado = () => P(.55 + respira * .03 + sollozo * .08, .45 + sollozo * .15, s(t * .7) * .12, .1 + sollozo * .15,
    -2.25, 1.57, -2.25 + s(t * .8) * .02, 1.57,
    [-1.73 - respira * .02, .7 + sollozo * .03, -1.16, 1.85, .7], null, .2 + s(t * 3) * .12, .3);
  if(f === 'emerge' || f === 'sentado' || f === 'fin') return sentado();
  if(f === 'levanta' || f === 'llora'){
    const k = f === 'llora' ? Math.min(1, e.ft / CFG.tLlanto) : 0;
    const ansia = k * k, tic = s(t * 31) * ansia * .09;
    const agarra = k > .55 ? s(t * 6) * .25 * k : 0;
    if(f === 'llora' && e.ft > CFG.tLlanto - 1.2)   // grito final
      return P(-.15 + tic, -.55, s(t * 40) * .1, 1.6, -.5, .9, .1, .5,
        [-.5, 1.25, -.8, -.2, -.4], null, -.4);
    return P(.3 + sollozo * .12 + s(t * (1.5 + 4 * k)) * .22 * ansia, .25 + sollozo * .2 + tic,
      s(t * (2 + 9 * k)) * (.08 + .3 * ansia), .2 + sollozo * .3 + ansia * .5,
      -.3 - ansia * .25, .6 + ansia * .5, -.2, .4 + sollozo * .1,
      [-1 + tic + agarra, .1 + ansia * .15, -2.35 + agarra, .27, -.35 + tic],
      [-1 - tic - agarra, .1 + ansia * .15, -2.35 - agarra, .27, -.35 - tic], .9 + s(t * 14) * .3 * k);
  }
  if(f === 'huye' || f === 'retira'){
    const w = s(e.paso), c = Math.cos(e.paso);
    return P(.45, .55 + respira * .05, s(t) * .1, .2,
      -.3 + w * .5, .4 + Math.max(0, -c) * .9, -.3 - w * .5, .4 + Math.max(0, c) * .9,
      [-.45 - w * .2, .12, -.3, 0, 0], [-.45 + w * .2, .12, -.3, 0, 0], .3);
  }
  if(f === 'corre'){
    const w = s(e.paso), c = Math.cos(e.paso);
    return P(.7 + Math.abs(c) * .1, -.65, s(t * 17) * .08, 1.35,
      -.6 + w, .35 + Math.max(0, -c) * 1.5, -.6 - w, .35 + Math.max(0, c) * 1.5,
      [-.7 + w * 1.1, .4, -.8, 0, -.3], [-.7 - w * 1.1, .4, -.8, 0, -.3], -.1);
  }
  // ataque: q = 0..1 (preparar, rasgar, recuperar)
  const q = Math.min(1, e.golpeT / CFG.cadencia);
  const suave = x => x * x * (3 - 2 * x);
  const g = q < .35 ? 0 : suave(Math.min(1, (q - .35) / .25));
  const mezcla = (a, b) => a.map((v, i) => v + (b[i] - v) * g);
  const guardia = [-1.1, .35, -1.1, 0, -.4];
  const alto = [-2.6, .8, -.7, -.2, -.6], bajo = [-.7, -.1, -.35, .55, .5];
  const abajo = [-.2, .6, -.9, 0, .4], arriba = [-2.2, .1, -.5, .4, -.5];
  const tipo = e.tipoGolpe;
  let bi = guardia, bd = guardia;
  if(tipo === 0) bd = mezcla(alto, bajo);              // diagonal derecha
  else if(tipo === 1) bi = mezcla(alto, bajo);         // diagonal izquierda
  else if(tipo === 2){ bi = mezcla(alto, bajo); bd = mezcla(alto, bajo); } // doble en cruz
  else bd = mezcla(abajo, arriba);                     // ascendente
  return P(.25 + g * .35, -.35, (tipo ? -1 : 1) * .2 * g + s(t * 23) * .06, 1.1 + s(t * 29) * .2,
    -.8, 1, .15, .6, bi, bd, -.35 + g * .9);
}

function animar(e, dt){
  const u = e.mesh.userData, meta = pose(e);
  const rapido = e.fase === 'ataca' || e.fase === 'corre';
  const k = 1 - Math.exp(-dt * (rapido ? 24 : e.fase === 'levanta' ? 1.1 : 6));
  const p = e.pose || (e.pose = meta.slice());
  for(let i = 0; i < p.length; i++) p[i] += (meta[i] - p[i]) * k;
  const [lean, cab, lad, boca, ci, ri, cd, rd] = p;
  u.espalda.rotation.x = lean;
  u.cabeza.rotation.set(cab, 0, lad);
  u.mandibula.scale.y = .55 + boca * 1.5;
  u.pecho.scale.setScalar(1 + Math.sin(e.t * 2.2) * .025);
  const abre = p[19];
  const pierna = (j, c, r, s) => {
    j.cadera.rotation.set(c, 0, s * abre);
    j.rodilla.rotation.set(r, 0, -s * abre * .9);
    j.tobillo.rotation.x = -c - r;
  };
  pierna(u.pI, ci, ri, -1); pierna(u.pD, cd, rd, 1);
  const alto = (c, r) => (11 * Math.cos(c) + 12 * Math.cos(c + r)) * Math.cos(abre) + 1.2;
  u.pelvis.position.y = Math.max(3.2, alto(ci, ri), alto(cd, rd));
  const garra = p[18];
  [[u.bI, -1, 8], [u.bD, 1, 13]].forEach(([b, s, i]) => {
    b.hombro.rotation.set(p[i], 0, s * p[i + 1]);
    b.codo.rotation.set(p[i + 2], 0, -s * p[i + 3]);
    b.muneca.rotation.x = p[i + 4];
    b.dedos.forEach((d, n) => d.rotation.x = -garra * (n % 2 ? .7 : .35));
  });
  e.golpeado = Math.max(0, (e.golpeado || 0) - dt);
  u.root.position.x = e.golpeado > 0 ? Math.sin(e.t * 80) * e.golpeado * 4 : 0;
  e.h = Math.max(20, u.pelvis.position.y + 26 * Math.cos(lean * .8));
}

// ---------- COMPORTAMIENTO ----------
function cambiar(e, fase){ e.fase = fase; e.ft = 0; }
function elegirEsquina(excluir){
  const libres = [0, 1, 2, 3].filter(i => i !== excluir);
  return libres[Math.floor(Math.random() * libres.length)];
}
function irA(e, x, z, vel, dt){
  const dx = x - e.x, dz = z - e.z, d = Math.hypot(dx, dz);
  const paso = Math.min(d, vel * dt);
  if(d > .01){ e.x += dx / d * paso; e.z += dz / d * paso; e.rot = turn(e.rot, Math.atan2(dx, dz), Math.min(1, dt * 12)); }
  e.paso += paso * (vel > 60 ? .19 : .26);
  e.moving = true;
  return d - paso;
}
// El Coloso puede fijarlo y caminar hacia él, pero no atacarlo (sin tocar coloso.js)
function frenarColoso(){
  npc.cd.laser = Math.max(npc.cd.laser, .25);
  npc.cd.pisoton = Math.max(npc.cd.pisoton, .25);
}
function retirarse(e, fase){
  if(fase === 'retira') e.ignoradoPorColoso = false;
  let cerca = 0, min = Infinity;
  ESQ.forEach((c, i) => {
    const d = Math.hypot(c[0] * CFG.esquina - npc.x, c[1] * CFG.esquina - npc.z);
    if(d < min){ min = d; cerca = i; }
  });
  e.destino = ESQ[elegirEsquina(cerca)];
  cambiar(e, fase);
}

window.ENTIDADES.scp = {
  nombre: 'Scp 096',
  alias: ['scp', 'scp96', 'scp096', 'scp-096', 'scp 096', '096', 'shy guy'],
  descripcion: 'SCP-096: al ser fijado llora 35 s y luego desata rasguños de 50 cada 0.5 s',
  tipo: 'unidad',
  hp: CFG.hp, dmg: CFG.dano, rate: CFG.cadencia, rng: 24, spd: CFG.velocidad, r: 18,
  movimientoPropio: true,
  build,

  init(e){
    ultimaEsquina = elegirEsquina(ultimaEsquina);
    const c = ESQ[ultimaEsquina];
    e.x = c[0] * CFG.esquina; e.z = c[1] * CFG.esquina;
    e.rot = Math.atan2(-e.x, -e.z);
    e.txt = 'Scp 096';
    e.paso = 0; e.golpeT = 0; e.tipoGolpe = 0; e.fx = 0; e.prevHp = e.hp;
    e.shield = 1; e.reduccionEscudo = CFG.danoEnReposo;
    cambiar(e, 'emerge');
    e.mesh.position.set(e.x, 0, e.z);
    e.mesh.rotation.y = e.rot;
    e.mesh.userData.root.position.y = -30;
    animar(e, .016);
    frenarColoso();
  },

  onBeforeKill(e){
    if(e.fase === 'huye' || e.fase === 'fin') return true;
    e.ignoradoPorColoso = true;
    e.hpRespaldo = 0;
    e.shield = 0;
    e.mesh.userData.root.position.y = 0;
    chispas(e.x, 30, e.z, 0x8a2a30, 40, 28, 40, 1, 2.2);
    chispas(e.x, 30, e.z, 0xd8d2d0, 30, 18, 12, 1.4, 3);
    log('😢 Scp 096 fue derrotado y se retira llorando...');
    retirarse(e, 'huye');
    return true;
  },

  update(e, dt){
    if(!e.mesh) return;
    const u = e.mesh.userData;
    e.busy = true;           // evita el golpe genérico de game.js
    e.atk = 0;               // evita el saltito genérico
    e.ft += dt; e.fx -= dt;
    if(e.hp < e.prevHp) e.golpeado = .25;
    e.prevHp = e.hp;
    const particulas = e.fx <= 0;
    if(particulas) e.fx = .18;
    const dx = npc.x - e.x, dz = npc.z - e.z, dist = Math.hypot(dx, dz);
    const lx = e.x + Math.sin(e.rot) * 6, lz = e.z + Math.cos(e.rot) * 6;
    const activo = e.fase === 'corre' || e.fase === 'ataca' || e.fase === 'llora' || e.fase === 'levanta';
    if(npc.dead && activo){ e.shield = 1; retirarse(e, 'retira'); }

    const enEspera = e.fase === 'emerge' || e.fase === 'sentado' || e.fase === 'levanta' || e.fase === 'llora';
    if(enEspera && !npc.dead && !e.ignoradoPorColoso && buscarAmenazaCercana() === e){
      frenarColoso();
      if((e.fase === 'levanta' || e.fase === 'llora') && dist <= CFG.distIgnorar){
        e.ignoradoPorColoso = true;
        e.hpRespaldo = e.hp;
        log('👁️ El Coloso observa a Scp 096 y decide ignorarlo por ahora.');
      }
    }

    switch(e.fase){
      case 'emerge': {
        const q = Math.min(1, e.ft / CFG.tEmerger);
        u.root.position.y = -30 * Math.pow(1 - q, 2);
        if(particulas){
          chispas(e.x, 1, e.z, 0x2b2b33, 14, 13, 8, 1.3, 3.5);
          chispas(e.x, 1, e.z, 0xbfc4d0, 6, 8, -4, 1.1, 1.8);
        }
        if(q >= 1) cambiar(e, 'sentado');
        break;
      }
      case 'sentado':
        if(particulas && Math.random() < .5) chispas(lx, e.h - 7, lz, 0x9fd8ff, 3, 2, 18, .8, 1.2);
        // Solo despierta si es el objetivo principal actual del Coloso
        if(!npc.dead && buscarAmenazaCercana() === e){
          cambiar(e, 'levanta');
          log('😭 Scp 096 ha sido visto... empieza a levantarse.');
        }
        break;
      case 'levanta':
        e.rot = turn(e.rot, Math.atan2(dx, dz), Math.min(1, dt * 1.5));
        if(particulas) chispas(lx, e.h - 7, lz, 0x9fd8ff, 4, 3, 22, .9, 1.3);
        if(e.ft >= CFG.tLevantarse) cambiar(e, 'llora');
        break;
      case 'llora': {
        const k = e.ft / CFG.tLlanto;
        e.rot = turn(e.rot, Math.atan2(dx, dz), Math.min(1, dt * 2));
        u.root.position.z = 0;
        u.pelvis.position.x = Math.sin(e.t * 37) * k * k * .7;
        if(particulas){
          chispas(lx, e.h - 7, lz, 0x9fd8ff, 3 + Math.floor(k * 8), 4 + k * 10, 25, .8, 1.3);
          if(k > .6) chispas(e.x, 2, e.z, 0x55202a, 8, 16 * k, 20, .7, 2);
        }
        if(e.ft >= CFG.tLlanto){
          u.pelvis.position.x = 0;
          e.shield = 0;
          e.ignoradoPorColoso = false;
          cambiar(e, 'corre');
          ring(e.x, e.z, 22, 0xffffff);
          shake = Math.max(shake, .5);
          log('😱 ¡Scp 096 grita y corre hacia el Coloso!');
        }
        break;
      }
      case 'corre':
        if(dist <= CFG.alcance){ cambiar(e, 'ataca'); e.golpeT = 0; e.pego = false; break; }
        irA(e, npc.x, npc.z, CFG.velocidad, dt);
        if(particulas){
          chispas(e.x, 1, e.z, 0xc8bfa8, 10, 10, 14, .6, 3);
          chispas(e.x, 24, e.z, 0xd8d2d0, 4, 4, 0, .35, 1.5);
        }
        break;
      case 'ataca': {
        e.rot = turn(e.rot, Math.atan2(dx, dz), Math.min(1, dt * 14));
        if(dist > CFG.alcance + 10){ cambiar(e, 'corre'); break; }
        e.golpeT += dt;
        if(!e.pego && e.golpeT >= CFG.cadencia * .48){
          e.pego = true;
          hurtNpc(CFG.dano);
          const hx = e.x + dx * .65, hz = e.z + dz * .65, hy = rnd(26, 40);
          zarpazo(hx, hy, hz, e.rot, [-.8, 3.9, rnd(-1, 1), .9][e.tipoGolpe]);
          chispas(hx, hy, hz, 0xb3121f, 16, 24, 45, .5, 2);
          shake = Math.max(shake, .15);
        }
        if(e.golpeT >= CFG.cadencia){
          e.golpeT -= CFG.cadencia; e.pego = false;
          e.tipoGolpe = (e.tipoGolpe + 1 + Math.floor(Math.random() * 3)) % 4;
        }
        break;
      }
      case 'huye':
      case 'retira': {
        u.pelvis.position.x = 0;
        const falta = irA(e, e.destino[0] * CFG.esquina, e.destino[1] * CFG.esquina, CFG.velHuida, dt);
        if(particulas) chispas(e.x, e.h - 8, e.z, 0x9fd8ff, 3, 4, 20, .8, 1.3);
        if(falta < .5){
          e.rot = Math.atan2(-e.x, -e.z);
          cambiar(e, e.fase === 'huye' ? 'fin' : 'sentado');
        }
        break;
      }
      case 'fin': {
        // ~1 s para sentarse, 2 s sentado, 1 s de desvanecimiento
        const q = Math.max(0, e.ft - 3);
        for(const c in u.mats) u.mats[c].opacity = Math.max(0, 1 - q);
        if(q > 0){
          u.root.traverse(o => { if(o.material){ o.material.transparent = true; o.material.opacity = Math.max(0, 1 - q); } });
          if(particulas) chispas(e.x, 10, e.z, 0xd8d2d0, 18, 12, -9, 1.2, 2.2);
        }
        if(q >= 1){ dropEnt(e); return; }
        break;
      }
    }
    animar(e, dt);
  },

  onDestroy(e){
    if(!e || !e.mesh) return;
    const res = new Set();
    e.mesh.traverse(o => {
      if(o.geometry) res.add(o.geometry);
      if(o.material) res.add(o.material);
    });
    res.forEach(r => r.dispose());
  }
};
})();
