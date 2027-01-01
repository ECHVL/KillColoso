// =====================================================================
//  ENTIDAD: ZOMBIES — horda de 15, 20 u de alto
//  Tres diseños al azar (mismo comportamiento): normal, con cerebro
//  expuesto y sin un brazo. Emergen de la tierra, cojean con los brazos
//  al frente, atacan (zarpazo, golpe alto, mordisco) y al morir se
//  desarman en trozos con gravedad y rebote, dejando manchas verdes.
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

const ZB_SPD = 30;            // un poco más lentos que los esqueletos
const ZB_COUNT = 15;          // cuántos aparecen
const ZB_RISE_T = 1.1;        // segundos que tarda en salir
const ZB_PROF = -21;          // profundidad inicial
const ZB_GRAV = 110;          // gravedad de los huesos
const ZB_PIEL = 0x839a74, ZB_PIEL2 = 0x667d5c, ZB_OSC = 0x1f1b17, ZB_HUESO = 0xd8cfae,
  ZB_CARNE = 0x8e3b3b, ZB_SESO = 0xd9838f, ZB_PELO = 0x2f2a22, ZB_PANT = 0x44465a, ZB_ZAPATO = 0x33271f;
const ZB_CAMISAS = [0x6f6657, 0x4f6674, 0x7a4d45];
const ZB_HUESOS_VIDA = 5;      // segundos que duran los restos
const ZB_CRATER_VIDA = 4;
const ZB_CACHE = {};
let zbMat, zbOjo, zbBaba;

// une varias piezas en una sola malla con color por vértice (menos carga en el celular)
function zbUnir(nombre, piezas){
  if(ZB_CACHE[nombre]) return ZB_CACHE[nombre];
  const pos = [], col = [], c = new THREE.Color(), o = new THREE.Object3D();
  for(const [geo, color, p, r, s] of piezas){
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    o.position.set(...(p || [0, 0, 0]));
    o.rotation.set(...(r || [0, 0, 0]));
    o.scale.set(...(s || [1, 1, 1]));
    o.updateMatrix();
    g.applyMatrix4(o.matrix);
    c.set(color);
    const a = g.attributes.position.array;
    for(let i = 0; i < a.length; i += 3){ pos.push(a[i], a[i+1], a[i+2]); col.push(c.r, c.g, c.b); }
    g.dispose(); geo.dispose();
  }
  const u = new THREE.BufferGeometry();
  u.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  u.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  u.computeVertexNormals();
  u.computeBoundingBox();
  return ZB_CACHE[nombre] = u;
}
const zbBola = (r, d = 0) => new THREE.IcosahedronGeometry(r, d);
const zbCil = (a, b, h) => new THREE.CylinderGeometry(a, b, h, 6);
const zbArco = (R, t, ang) => new THREE.TorusGeometry(R, t, 4, 10, ang);

// miembro redondeado: más grueso arriba, con articulaciones suaves
const zbMiembro = (L, a, b, col) => [
  [zbCil(a, b, L), col, [0, -L / 2, 0]],
  [zbBola(a * 1.05, 1), col],
  [zbBola(b * 1.1, 1), col, [0, -L, 0]]
];

function zbGeos(camisa, cerebro){
  const tela = ZB_CAMISAS[camisa];
  const cabeza = [
    [zbBola(2.3, 1), ZB_PIEL, [0, 2.6, 0], null, [1, cerebro ? 0.86 : 1, 1]],
    [zbBola(1.3), ZB_PIEL2, [0, 1.3, 0.8], null, [1.2, 0.8, 1]],
    [zbCil(0.25, 0.25, 2.8), ZB_PIEL2, [0, 3.15, 2], [0, 0, Math.PI / 2 + 0.12]],
    [zbBola(0.62), ZB_OSC, [-0.85, 2.5, 1.9], null, [1.1, 1, 0.55]],
    [zbBola(0.5), ZB_OSC, [0.85, 2.4, 1.95], null, [1, 0.9, 0.55]],
    [zbBola(0.38), ZB_PIEL, [0, 1.9, 2.25], null, [0.9, 1.2, 1]],
    [zbBola(0.75), ZB_OSC, [0.15, 0.95, 1.75], null, [1.4, 0.65, 0.55]],
    [zbBola(0.55), ZB_PIEL, [-2.3, 2.3, 0], null, [0.5, 1, 0.8]],
    [zbBola(0.55), ZB_PIEL, [2.3, 2.3, 0], null, [0.5, 1, 0.8]]
  ];
  for(const x of [-0.45, 0.2, 0.65]) cabeza.push([zbCil(0.14, 0.08, 0.45), ZB_HUESO, [x, 1.15, 2.15]]);
  if(cerebro){
    cabeza.push([zbCil(1.85, 2.05, 0.4), ZB_CARNE, [0, 4.15, -0.1]]);
    for(let i = 0; i < 10; i++){
      const a = i * 2.4, r = 0.35 * Math.sqrt(i);
      cabeza.push([zbBola(0.68, 1), i % 3 ? ZB_SESO : 0xc06a7a, [Math.cos(a) * r, 5 - r * 0.35, Math.sin(a) * r], [a, a, 0]]);
    }
  } else {
    for(let i = 0; i < 9; i++){
      const a = i * 0.7, x = Math.cos(a) * 1.5, z = -Math.abs(Math.sin(a)) * 1.2 + 0.4;
      cabeza.push([new THREE.ConeGeometry(0.5, 1.4, 4), ZB_PELO, [x, 4.5 - Math.abs(x) * 0.3, z], [z * 0.4, 0, -x * 0.5]]);
    }
  }

  const torso = [
    [zbCil(2.5, 1.7, 5.2), tela, [0, 3, 0], null, [1, 1, 0.68]],
    [zbBola(2.6, 1), tela, [0, 5, -0.25], null, [1.15, 0.65, 0.75]],
    [zbCil(0.75, 0.85, 1.3), ZB_PIEL, [0, 6.6, 0]],
    [zbBola(1), ZB_CARNE, [1, 3, 1.4], null, [0.9, 1.15, 0.35]]
  ];
  for(let i = 0; i < 3; i++) torso.push([zbArco(0.8, 0.14, 2.2), ZB_HUESO, [0.95, 2.2 + i * 0.6, 1.4], [0.2, 0, 0.45]]);
  for(let i = 0; i < 7; i++){                     // jirones de la camisa
    const a = i * 0.9;
    torso.push([new THREE.ConeGeometry(0.65, 1.5, 3), tela, [Math.cos(a) * 1.6, 0.2, Math.sin(a) * 1.05], [Math.PI, a, 0]]);
  }

  const mano = [[zbBola(0.65, 1), ZB_PIEL2, [0, -3.6, 0], null, [1.1, 1, 0.7]]];
  for(let i = -1; i <= 1; i++) mano.push([zbCil(0.2, 0.07, 1.25), ZB_PIEL2, [i * 0.4, -4.4, 0.25], [-0.35, 0, i * 0.22]]);
  const pie = [[zbBola(0.85, 1), ZB_ZAPATO, [0, -4.2, 0.55], null, [1, 0.6, 1.6]]];

  return {
    craneo: zbUnir('cabeza' + cerebro, cabeza),
    quijada: zbUnir('quijada', [
      [zbArco(1.2, 0.4, Math.PI), ZB_PIEL2, [0, -0.25, 0.55], [Math.PI / 2, 0, 0]],
      [zbCil(0.1, 0.16, 0.45), ZB_HUESO, [-0.5, 0.1, 1.65]],
      [zbCil(0.1, 0.16, 0.45), ZB_HUESO, [0.45, 0.1, 1.65]]
    ]),
    torso: zbUnir('torso' + camisa, torso),
    pelvis: zbUnir('pelvis', [
      [zbBola(1.9, 1), ZB_PANT, [0, 0, 0], null, [1.1, 0.75, 0.75]],
      [zbArco(1.65, 0.25, Math.PI * 2), ZB_ZAPATO, [0, 0.7, 0], [Math.PI / 2, 0, 0], [1.05, 0.72, 1]]
    ]),
    brazo: zbUnir('brazo' + camisa, zbMiembro(3.6, 0.8, 0.55, ZB_PIEL).concat([[zbCil(0.95, 0.85, 1.9), tela, [0, -0.8, 0]]])),
    antebrazo: zbUnir('antebrazo', zbMiembro(3.3, 0.6, 0.42, ZB_PIEL).concat(mano)),
    muslo: zbUnir('muslo', zbMiembro(4.1, 0.95, 0.65, ZB_PANT)),
    canilla: zbUnir('canilla', zbMiembro(4, 0.65, 0.45, ZB_PANT).concat(pie)),
    munon: zbUnir('munon' + camisa, [
      [zbCil(0.9, 0.75, 1.6), tela, [0, -0.6, 0]],
      [zbBola(0.7), ZB_CARNE, [0, -1.5, 0], null, [1, 0.6, 1]],
      [zbCil(0.24, 0.2, 1.1), ZB_HUESO, [0, -2.1, 0]]
    ]),
    trozo: zbUnir('trozo', [[zbBola(0.75), ZB_CARNE], [zbBola(0.45), ZB_PIEL2, [0.5, 0.3, 0]]])
  };
}

function buildZombie(){
  if(!zbMat){
    zbMat = new THREE.MeshLambertMaterial({vertexColors: true, flatShading: true, side: THREE.DoubleSide});
    zbOjo = new THREE.MeshBasicMaterial({color: 0xf2ff6a});
    zbBaba = new THREE.MeshLambertMaterial({color: 0x4f6b2a});
    ZB_CACHE.ojo = new THREE.OctahedronGeometry(0.28);
    ZB_CACHE.mancha = new THREE.CircleGeometry(1, 9);
  }
  const tipo = Math.floor(Math.random() * 3);        // 0 normal, 1 cerebro, 2 sin brazo
  const manco = tipo === 2 ? (Math.random() < 0.5 ? 'L' : 'R') : '';
  const G = zbGeos(Math.floor(Math.random() * 3), tipo === 1);
  ZB_CACHE.costilla = G.trozo;
  const root = new THREE.Group(), raiz = new THREE.Group(), huesos = [];
  root.add(raiz);
  const nodo = (padre, x, y, z) => { const n = new THREE.Group(); n.position.set(x, y, z); padre.add(n); return n; };
  const malla = (padre, geo) => { const m = new THREE.Mesh(geo, zbMat); m.castShadow = true; padre.add(m); huesos.push(m); return m; };

  const pelvis = nodo(raiz, 0, 8.8, 0); malla(pelvis, G.pelvis);
  const torso = nodo(pelvis, 0, 0.5, 0); malla(torso, G.torso);
  const head = nodo(torso, 0, 6.5, 0.3); malla(head, G.craneo);
  const jaw = nodo(head, 0, 0.8, 0); malla(jaw, G.quijada);
  for(const x of [-0.85, 0.85]){
    const ojo = new THREE.Mesh(ZB_CACHE.ojo, zbOjo);
    ojo.position.set(x, 2.45, 2.35); head.add(ojo);
  }
  const ud = {h: 20, raiz, pelvis, torso, head, jaw, huesos, manco};
  for(const [k, s] of [['L', -1], ['R', 1]]){
    const leg = nodo(pelvis, s * 1.25, -0.2, 0); malla(leg, G.muslo);
    const knee = nodo(leg, 0, -4.2, 0); malla(knee, G.canilla);
    const arm = nodo(torso, s * 3.1, 5.3, 0);
    const elbow = nodo(arm, 0, -3.7, 0);
    if(manco === k) malla(arm, G.munon);
    else { malla(arm, G.brazo); malla(elbow, G.antebrazo); }
    Object.assign(ud, {['leg' + k]: leg, ['knee' + k]: knee, ['arm' + k]: arm, ['elbow' + k]: elbow});
  }
  root.scale.setScalar(0.98);
  root.userData = ud;
  return root;
}

// ---------- Registro: solo 2 mensajes para la horda ----------
function zbFiltrarLog(){
  if(window.zbLogListo || typeof window.log !== 'function') return;
  window.zbLogListo = true;
  const original = window.log;
  window.log = t => {
    if(/horda de \d+ Zombies/.test(t)) return original('🧟 ¡Una horda de zombies emerge a la arena!');
    if(/derrotó a Zombie!/.test(t)) return;
    original(t);
  };
}

const zbSuave = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const zbLim = v => clamp(v, -A + 4, A - 4);

// ---------- Tierra: grieta, borde de terrones, piedras y polvo ----------
function zbCrater(x, z){
  if(!ZB_CACHE.terron){
    ZB_CACHE.terron = new THREE.DodecahedronGeometry(1, 0);
    ZB_CACHE.disco = new THREE.CircleGeometry(1, 11);
    ZB_CACHE.grieta = new THREE.PlaneGeometry(1, 1);
    ZB_CACHE.mats = [0x5a3d26, 0x76533a, 0x3b281a, 0x8d7b62].map(c => new THREE.MeshLambertMaterial({color: c, flatShading: true}));
  }
  const g = new THREE.Group(), piezas = [], M = ZB_CACHE.mats;
  g.position.set(x, 0, z);
  const poner = (geo, m, px, py, pz) => { const o = new THREE.Mesh(geo, m); o.position.set(px, py, pz); g.add(o); return o; };
  poner(ZB_CACHE.disco, M[2], 0, 0.25, 0).rotation.x = -Math.PI / 2;
  g.children[0].scale.setScalar(5.5);
  for(let i = 0; i < 6; i++){
    const a = i * 1.05 + rnd(-0.3, 0.3), L = rnd(3, 5);
    const q = poner(ZB_CACHE.grieta, M[2], Math.cos(a) * 6, 0.3, Math.sin(a) * 6);
    q.rotation.set(-Math.PI / 2, 0, -a); q.scale.set(L, 0.45, 1);
  }
  const anadir = (s, m, a, r, vr, vy, espera) => {
    const o = poner(ZB_CACHE.terron, m, 0, -3, 0);
    o.rotation.set(rnd(0, 3), rnd(0, 3), 0);
    piezas.push({o, s, a, r, vr, vy, espera});
  };
  for(let i = 0; i < 11; i++) anadir(rnd(1, 2), M[i % 2], i * 0.57, rnd(4.5, 5.8), 0, 0, rnd(0, 0.3));  // borde
  for(let i = 0; i < 9; i++) anadir(rnd(0.4, 0.9), M[i % 3], rnd(0, 6.28), 2, rnd(6, 14), rnd(22, 40), rnd(0, 0.5)); // piedras
  for(let i = 0; i < 5; i++) anadir(rnd(1, 1.8), M[3], i * 1.26, 4, rnd(5, 9), 0, rnd(0, 0.4)); // polvo
  addFx(g, ZB_CRATER_VIDA, (grp, p) => {
    const t = p * ZB_CRATER_VIDA, fin = 1 - zbSuave((p - 0.8) / 0.2);
    for(const q of piezas){
      const u = Math.max(0, t - q.espera);
      let y, s = q.s, r = q.r + q.vr * Math.min(u, 0.7);
      if(q.vy){ y = Math.max(q.s * 0.6, q.vy * u - ZB_GRAV * u * u / 2); if(u > 0.8) r = q.r + q.vr * 0.7; }
      else if(q.vr){ y = 1 + u * 7; s *= Math.sin(clamp(u / 0.9, 0, 1) * Math.PI); }
      else y = -1 + zbSuave(u / 0.3) * 1.7;
      q.o.position.set(zbLim(x + Math.cos(q.a) * r) - x, y, zbLim(z + Math.sin(q.a) * r) - z);
      q.o.scale.setScalar(Math.max(0.001, s * fin * (u > 0 ? 1 : 0)));
    }
    grp.scale.set(1, Math.max(0.01, fin), 1);
    grp.visible = p < 0.99;
  });
}

// ---------- Muerte: los huesos salen volando con físicas ----------
function zbDesarmar(e){
  const ud = e.mesh.userData, g = new THREE.Group(), lista = [];
  e.mesh.updateMatrixWorld(true);
  const mallas = ud.huesos.slice();
  for(let i = 0; i < 4; i++){                       // costillas sueltas extra
    const c = new THREE.Mesh(ZB_CACHE.costilla, zbMat);
    c.position.set(0, 2 + i, 0); c.rotation.set(rnd(0, 6), rnd(0, 6), 0);
    ud.torso.add(c); c.updateMatrixWorld(true); mallas.push(c);
  }
  for(const m of mallas){
    const caja = m.geometry.boundingBox, centro = caja.getCenter(new THREE.Vector3());
    const h = new THREE.Group(), esc = new THREE.Vector3();
    h.position.copy(centro).applyMatrix4(m.matrixWorld);
    m.getWorldQuaternion(h.quaternion); m.getWorldScale(esc); h.scale.copy(esc);
    const medio = caja.getSize(new THREE.Vector3()).multiply(esc).multiplyScalar(0.5);
    if(m.parent) m.parent.remove(m);
    m.position.copy(centro).negate(); m.quaternion.identity(); m.scale.set(1, 1, 1);
    h.add(m); g.add(h);
    const a = rnd(0, 6.28), f = rnd(8, 34);
    lista.push({h, medio, esc: esc.x,
      v: new THREE.Vector3(Math.cos(a) * f, rnd(20, 55), Math.sin(a) * f),
      w: new THREE.Vector3(rnd(-12, 12), rnd(-12, 12), rnd(-12, 12))});
  }
  for(let i = 0; i < 5; i++){                       // manchas verdes
    const m = new THREE.Mesh(ZB_CACHE.mancha, zbBaba);
    m.rotation.x = -Math.PI / 2;
    m.position.set(zbLim(e.x + rnd(-8, 8)), 0.4 + i * 0.03, zbLim(e.z + rnd(-8, 8)));
    m.scale.setScalar(rnd(1, 3.2)); g.add(m);
  }
  let antes = 0;
  const q = new THREE.Quaternion(), eje = new THREE.Vector3(), plano = new THREE.Vector3();
  addFx(g, ZB_HUESOS_VIDA, (grp, p) => {
    const dt = Math.min(0.05, (p - antes) * ZB_HUESOS_VIDA); antes = p;
    const hundir = zbSuave((p - 0.78) / 0.22);
    for(const b of lista){
      const P = b.h.position;
      b.v.y -= ZB_GRAV * dt;
      P.addScaledVector(b.v, dt);
      const giro = b.w.length();
      if(giro > 0.01) b.h.quaternion.premultiply(q.setFromAxisAngle(eje.copy(b.w).divideScalar(giro), giro * dt));
      // rebote en los muros
      if(Math.abs(P.x) > A - 6){ P.x = zbLim(P.x); b.v.x *= -0.5; }
      if(Math.abs(P.z) > A - 6){ P.z = zbLim(P.z); b.v.z *= -0.5; }
      b.h.updateMatrix();
      const k = b.h.matrix.elements;                  // altura real según su rotación
      const alto = (Math.abs(k[1]) * b.medio.x + Math.abs(k[5]) * b.medio.y + Math.abs(k[9]) * b.medio.z) / b.esc;
      if(P.y <= alto + 0.2){
        if(b.v.y < -12){ b.v.y *= -0.35; b.w.multiplyScalar(0.6); } else b.v.y = 0;
        P.y = alto + 0.2;
        const roce = Math.exp(-6 * dt);
        b.v.x *= roce; b.v.z *= roce; b.w.multiplyScalar(roce);
        // los huesos largos terminan acostados
        eje.set(0, 1, 0).applyQuaternion(b.h.quaternion);
        plano.set(eje.x, 0, eje.z);
        if(b.medio.y > b.medio.x && plano.lengthSq() > 0.001){
          q.setFromUnitVectors(eje, plano.normalize());
          b.h.quaternion.premultiply(q.slerp(new THREE.Quaternion(), 1 - Math.min(1, dt * 6)));
        }
      }
      if(hundir > 0) P.y -= hundir * (alto * 2 + 1);
    }
    grp.visible = p < 0.99;
  });
}

window.ENTIDADES.zombies = {
  nombre: 'Zombie',
  alias: ['zombie', 'zombies', 'zombi', 'zombis', 'horda de zombies', 'horda de zombis', 'muertos vivientes'],
  descripcion: 'horda de 15 zombies que emergen de la tierra',
  tipo: 'unidad', count: ZB_COUNT,
  sinEtiqueta: true, spawnPadding: 38, spawnRandomArea: true,
  spreadBase: 20, spreadStep: 14, spawnGrid3x3: true,
  hp: 460, dmg: 10, rate: 0.95, rng: 8, spd: ZB_SPD, r: 10,
  build: buildZombie,

  init(e, idx = 0){
    zbFiltrarLog();
    if(idx === 0) this.centro = {x: clamp(e.x, -100, 100), z: clamp(e.z, -100, 100)};
    const a = idx * 2.39996, r = 15 + 17 * Math.sqrt(idx);   // reparto en espiral, sin encimarse
    e.x = clamp(this.centro.x + Math.cos(a) * r, -A + 25, A - 25);
    e.z = clamp(this.centro.z + Math.sin(a) * r, -A + 25, A - 25);
    e.mesh.position.set(e.x, 0, e.z);
    e.estado = 'esperando';
    e.spawnDelay = idx * 0.16 + rnd(0, 0.2);
    e.spd = 0; e.te = 0; e.fase = rnd(0, 6.28); e.golpes = idx; e.atkPrev = 0;
    e.lx = e.x; e.lz = e.z; e.mov = 0;
    e.mesh.userData.raiz.visible = false;
  },

  onDestroy(e){
    if(e.hp > 0) return;                       // reinicio de partida: sin restos
    if(e.estado !== 'esperando'){
      try { zbDesarmar(e); } catch(err){ console.error(err); }   // un fallo aquí nunca traba el juego
    }
    if(!ents.some(o => o !== e && o.key === 'zombies')) log('🧟 La horda de zombies ha caído...');
  },

  update(e, dt){
    dt = Math.min(dt, 0.05);
    const ud = e.mesh.userData;
    if(e.estado === 'esperando'){
      e.spd = 0; e.spawnDelay -= dt;
      if(e.spawnDelay <= 0){ e.estado = 'asomando'; ud.raiz.visible = true; zbCrater(e.x, e.z); }
      return;
    }
    const k = Math.min(1, dt * 12);
    const ir = (o, eje, v) => { o.rotation[eje] += (v - o.rotation[eje]) * k; };

    if(e.estado === 'asomando'){
      e.spd = 0; e.busy = true; e.te += dt;
      const p = clamp(e.te / ZB_RISE_T, 0, 1);
      // primero una mano, luego un tirón con rebote
      const sube = p < 0.35 ? zbSuave(p / 0.35) * 0.3 : 0.3 + zbSuave((p - 0.35) / 0.65) * 0.7;
      ud.raiz.position.y = ZB_PROF * (1 - sube) + Math.sin(zbSuave((p - 0.75) / 0.25) * Math.PI) * 1.5;
      ud.raiz.rotation.z = Math.sin(p * 22) * 0.12 * (1 - p);
      ir(ud.armR, 'x', -3 * (1 - zbSuave((p - 0.7) / 0.3)));
      ir(ud.armL, 'x', p > 0.4 && p < 0.85 ? -2.2 : 0);
      ir(ud.head, 'x', p < 0.7 ? -0.45 : 0.1);
      ir(ud.jaw, 'x', p > 0.6 ? 0.5 : 0);
      if(p >= 1){ e.estado = 'normal'; e.spd = ZB_SPD; e.cd = 0.35; ud.raiz.position.y = 0; ud.raiz.rotation.z = 0; }
      return;
    }

    e.spd = ZB_SPD;
    // separación suave entre compañeros
    for(const o of ents){
      if(o === e || o.key !== e.key || o.estado !== 'normal') continue;
      const dx = e.x - o.x, dz = e.z - o.z, d = Math.hypot(dx, dz);
      if(d > 0.01 && d < 12){ const f = (12 - d) * dt * 2; e.x += dx / d * f; e.z += dz / d * f; }
    }
    const vel = Math.hypot(e.x - e.lx, e.z - e.lz) / Math.max(dt, 0.001);
    e.lx = e.x; e.lz = e.z;
    e.mov += (clamp(vel / ZB_SPD, 0, 1) - e.mov) * k;
    e.fase += dt * 8 * e.mov;
    if(e.atk > (e.atkPrev || 0) + 0.02){ e.golpes++; boom(npc.x, 18, npc.z, 8, 0x9bd13f, 0.18); }
    e.atkPrev = e.atk;

    const s = Math.sin(e.fase) * e.mov, c = Math.cos(e.fase) * e.mov;
    const enRango = Math.hypot(npc.x - e.x, npc.z - e.z) <= e.r + 36 + e.rng && !npc.dead;
    const prep = enRango && e.atk <= 0 ? zbSuave(1 - e.cd / 0.3) : 0;     // aviso
    const golpe = e.atk > 0 ? Math.sin(clamp(1 - e.atk / 0.25, 0, 1) * Math.PI) : 0;
    const tipo = e.golpes % 3;                          // 0 tajo, 1 golpe alto, 2 mordisco
    const respira = Math.sin(e.t * 3 + e.fase);

    ud.pelvis.position.y = 8.8 + Math.abs(c) * 0.7 + respira * 0.12;
    ud.raiz.position.z = golpe * (tipo === 2 ? 4 : 2);
    ud.raiz.position.y = e.atk > 0 ? -5 : 0;            // compensa casi todo el salto de game.js
    ir(ud.pelvis, 'y', s * 0.18);
    ir(ud.torso, 'y', -s * 0.3 + (tipo === 0 ? prep * 0.7 - golpe * 1.1 : 0));
    ir(ud.torso, 'x', 0.34 - (tipo === 1 ? prep * 0.35 : 0) + golpe * 0.45);
    ir(ud.legL, 'x', -s * 0.65); ir(ud.legR, 'x', s * 0.3);      // cojera
    ir(ud.kneeL, 'x', Math.max(0, c) * 1.1 + 0.08); ir(ud.kneeR, 'x', Math.max(0, -c) * 1.1 + 0.08);
    const mordisco = tipo === 2 ? prep : 0;
    ir(ud.armR, 'x', -1.35 + s * 0.15 + respira * 0.08 - (tipo === 1 ? prep * 1.4 - golpe * 1.3 : prep * 0.7 - golpe * 0.5) - mordisco * 0.2);
    ir(ud.armL, 'x', -1.2 - s * 0.15 - respira * 0.08 - (tipo === 2 ? golpe * 0.4 : 0));
    ir(ud.armR, 'z', 0.2 + (tipo === 0 ? prep * 0.8 : 0)); ir(ud.armL, 'z', -0.2);
    ir(ud.elbowR, 'x', -0.25 - prep * 0.7 + golpe * 0.5); ir(ud.elbowL, 'x', -0.35);
    ir(ud.head, 'y', enRango ? 0 : Math.sin(e.t * 1.3 + e.golpes) * 0.4);
    ir(ud.head, 'z', 0.25 + Math.sin(e.t * 1.6 + e.golpes) * 0.12 - s * 0.1);
    ir(ud.jaw, 'x', golpe * 0.7 + mordisco * 0.6 + Math.max(0, Math.sin(e.t * 17)) * (respira > 0.9 ? 0.4 : 0));
  },

  info(e){
    if(e.estado === 'esperando') return 'bajo tierra';
    return e.estado === 'asomando' ? 'emergiendo' : 'horda podrida';
  }
};
