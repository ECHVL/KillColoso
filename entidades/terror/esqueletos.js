// =====================================================================
//  ENTIDAD: ESQUELETOS — horda de 15, 20 u de alto
//  Emergen de la tierra, marchan, atacan (tajo, golpe alto, mordisco)
//  y al morir se desarman en huesos con gravedad, rebote y giro.
//  Geometrías y materiales se crean una sola vez y se comparten.
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

const SK_SPD = 38;
const SK_COUNT = 15;          // cuántos aparecen
const SK_RISE_T = 1.1;        // segundos que tarda en salir
const SK_PROF = -21;          // profundidad inicial
const SK_GRAV = 110;          // gravedad de los huesos
const SK_HUESOS_VIDA = 5;     // segundos que duran los restos
const SK_CRATER_VIDA = 4;

// ---------- Geometrías compartidas (low poly redondeado) ----------
const SK_CACHE = {};
const SK_HUESO = 0xe9dfc4, SK_SOMBRA = 0xb9a983, SK_OSC = 0x221a16, SK_METAL = 0x8d8a86, SK_TELA = 0x7a2e2a;
let skMat, skOjo;

// une varias piezas en una sola malla con color por vértice (menos carga en el celular)
function skUnir(nombre, piezas){
  if(SK_CACHE[nombre]) return SK_CACHE[nombre];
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
  return SK_CACHE[nombre] = u;
}
const skBola = (r, d = 0) => new THREE.IcosahedronGeometry(r, d);
const skCil = (a, b, h) => new THREE.CylinderGeometry(a, b, h, 6);
const skArco = (R, t, ang) => new THREE.TorusGeometry(R, t, 4, 10, ang);

// hueso largo: caña fina con cabezas redondeadas
const skLargo = (L, r) => [
  [skCil(r, r * 0.75, L), SK_HUESO, [0, -L / 2, 0]],
  [skBola(r * 1.6), SK_SOMBRA, [0, -0.1, 0], null, [1.15, 0.85, 1]],
  [skBola(r * 1.4), SK_SOMBRA, [0, -L, 0], null, [1.2, 0.8, 1]]
];

function skGeos(){
  const craneo = [
    [skBola(2.25, 1), SK_HUESO, [0, 2.7, -0.1], null, [1, 0.95, 1.05]],
    [skBola(1.35, 0), SK_HUESO, [0, 1.35, 0.85], null, [1.15, 0.8, 0.9]],
    [skCil(0.22, 0.22, 3), SK_SOMBRA, [0, 3.2, 1.9], [0, 0, Math.PI / 2]],
    [skBola(0.68), SK_OSC, [-0.82, 2.45, 1.85], null, [1.1, 1, 0.55]],
    [skBola(0.68), SK_OSC, [0.82, 2.45, 1.85], null, [1.1, 1, 0.55]],
    [new THREE.ConeGeometry(0.3, 0.65, 3), SK_OSC, [0, 1.65, 2.0]]
  ];
  for(let i = -2; i <= 2; i++) craneo.push([skCil(0.17, 0.12, 0.55), SK_HUESO, [i * 0.42, 0.55, 1.75 - Math.abs(i) * 0.1]]);

  const torso = [];
  for(let i = 0; i < 6; i++) torso.push([skBola(0.62), SK_SOMBRA, [0, 0.4 + i, -0.8], null, [1.1, 0.75, 1]]);
  [1.7, 2.15, 2.4, 2.2].forEach((R, i) => torso.push(
    [skArco(R, 0.28, Math.PI * 1.7), SK_HUESO, [0, 2 + i * 1.05, 0.2], [Math.PI / 2 - 0.15, 0, Math.PI * 0.65], [1, 0.8, 1]]));
  torso.push(
    [skCil(0.3, 0.2, 2.8), SK_HUESO, [0, 3.7, 1.75]],
    [skCil(0.3, 0.3, 5.4), SK_SOMBRA, [0, 5.6, 0], [0, 0, Math.PI / 2]]);

  const quijada = [[skArco(1.25, 0.34, Math.PI), SK_SOMBRA, [0, -0.2, 0.5], [Math.PI / 2, 0, 0]]];
  for(let i = -1; i <= 1; i++) quijada.push([skCil(0.1, 0.16, 0.45), SK_HUESO, [i * 0.45, 0.1, 1.65]]);

  const pie = [[skBola(0.75), SK_HUESO, [0, -4.2, 0.6], null, [1, 0.45, 1.7]]];
  const mano = [[skBola(0.55), SK_HUESO, [0, -3.6, 0]]];
  for(let i = -1; i <= 1; i++) mano.push([skCil(0.16, 0.09, 1.1), SK_HUESO, [i * 0.35, -4.3, 0.25], [-0.35, 0, i * 0.2]]);

  return {
    craneo: skUnir('craneo', craneo),
    quijada: skUnir('quijada', quijada),
    torso: skUnir('torso', torso),
    pelvis: skUnir('pelvis', [
      [skArco(1.5, 0.5, Math.PI * 2), SK_SOMBRA, [0, 0, 0], [Math.PI / 2 - 0.3, 0, 0], [1.15, 0.8, 1]],
      [skBola(0.8), SK_HUESO, [0, 0.2, -0.8]],
      [new THREE.ConeGeometry(1.1, 2.8, 4), SK_TELA, [0, -1.3, 1.1], [Math.PI, 0.78, 0], [1, 1, 0.25]]
    ]),
    brazo: skUnir('brazo', skLargo(3.6, 0.42)),
    antebrazo: skUnir('antebrazo', skLargo(3.3, 0.36).concat(mano)),
    muslo: skUnir('muslo', skLargo(4.1, 0.52)),
    canilla: skUnir('canilla', skLargo(4.0, 0.42).concat(pie)),
    costilla: skUnir('costilla', [[skArco(2, 0.28, Math.PI * 0.8), SK_HUESO]]),
    espada: skUnir('espada', [
      [skCil(0.22, 0.22, 1.8), SK_TELA, [0, 0, 0]],
      [skCil(0.22, 0.22, 2.2), SK_SOMBRA, [0, 1, 0], [0, 0, Math.PI / 2]],
      [skCil(0.02, 0.55, 6), SK_METAL, [0, 4.1, 0], null, [1, 1, 0.3]]
    ]),
    escudo: skUnir('escudo', [
      [new THREE.CylinderGeometry(2.3, 2.3, 0.4, 9), SK_TELA, [0, 0, 0], [Math.PI / 2, 0, 0]],
      [skArco(2.3, 0.22, Math.PI * 2), SK_METAL],
      [skBola(0.65), SK_METAL, [0, 0, 0.3]]
    ]),
    casco: skUnir('casco', [
      [new THREE.SphereGeometry(2.4, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), SK_METAL, [0, 3.4, -0.2]],
      [new THREE.ConeGeometry(0.4, 1.2, 5), SK_SOMBRA, [0, 6.2, -0.2]]
    ])
  };
}

function buildEsqueleto(){
  if(!skMat){
    skMat = new THREE.MeshLambertMaterial({vertexColors: true, flatShading: true, side: THREE.DoubleSide});
    skOjo = new THREE.MeshBasicMaterial({color: 0x62ffd0});
    SK_CACHE.ojo = new THREE.OctahedronGeometry(0.3);
  }
  const G = skGeos(), root = new THREE.Group(), raiz = new THREE.Group(), huesos = [];
  root.add(raiz);
  const nodo = (padre, x, y, z) => { const n = new THREE.Group(); n.position.set(x, y, z); padre.add(n); return n; };
  const malla = (padre, geo) => { const m = new THREE.Mesh(geo, skMat); m.castShadow = true; padre.add(m); huesos.push(m); return m; };

  const pelvis = nodo(raiz, 0, 8.8, 0); malla(pelvis, G.pelvis);
  const torso = nodo(pelvis, 0, 0.5, 0); malla(torso, G.torso);
  const head = nodo(torso, 0, 6.3, 0); malla(head, G.craneo);
  const jaw = nodo(head, 0, 0.8, 0); malla(jaw, G.quijada);
  for(const x of [-0.82, 0.82]){
    const ojo = new THREE.Mesh(SK_CACHE.ojo, skOjo);
    ojo.position.set(x, 2.45, 2.3); head.add(ojo);
  }
  const ud = {h: 20, raiz, pelvis, torso, head, jaw, huesos};
  for(const [k, s] of [['L', -1], ['R', 1]]){
    const leg = nodo(pelvis, s * 1.3, -0.2, 0); malla(leg, G.muslo);
    const knee = nodo(leg, 0, -4.2, 0); malla(knee, G.canilla);
    const arm = nodo(torso, s * 3, 5.5, 0); malla(arm, G.brazo);
    const elbow = nodo(arm, 0, -3.7, 0); malla(elbow, G.antebrazo);
    Object.assign(ud, {['leg' + k]: leg, ['knee' + k]: knee, ['arm' + k]: arm, ['elbow' + k]: elbow});
  }
  // variedad: no todos llevan lo mismo
  if(Math.random() < 0.7){ const e = malla(ud.elbowR, G.espada); e.position.set(0, -3.6, 0.3); e.rotation.x = Math.PI / 2; }
  if(Math.random() < 0.4) malla(ud.elbowL, G.escudo).position.set(-0.6, -2.2, 0.9);
  if(Math.random() < 0.3) malla(head, G.casco);
  root.scale.setScalar(0.96);
  root.userData = ud;
  return root;
}

// ---------- Registro: solo 2 mensajes para la horda ----------
function skFiltrarLog(){
  if(window.skLogListo || typeof window.log !== 'function') return;
  window.skLogListo = true;
  const original = window.log;
  window.log = t => {
    if(/horda de \d+ Esqueletos/.test(t)) return original('💀 ¡Una horda de esqueletos emerge a la arena!');
    if(/derrotó a Esqueleto!/.test(t)) return;
    original(t);
  };
}

const skSuave = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const skLim = v => clamp(v, -A + 4, A - 4);

// ---------- Tierra: grieta, borde de terrones, piedras y polvo ----------
function skCrater(x, z){
  if(!SK_CACHE.terron){
    SK_CACHE.terron = new THREE.DodecahedronGeometry(1, 0);
    SK_CACHE.disco = new THREE.CircleGeometry(1, 11);
    SK_CACHE.grieta = new THREE.PlaneGeometry(1, 1);
    SK_CACHE.mats = [0x5a3d26, 0x76533a, 0x3b281a, 0x8d7b62].map(c => new THREE.MeshLambertMaterial({color: c, flatShading: true}));
  }
  const g = new THREE.Group(), piezas = [], M = SK_CACHE.mats;
  g.position.set(x, 0, z);
  const poner = (geo, m, px, py, pz) => { const o = new THREE.Mesh(geo, m); o.position.set(px, py, pz); g.add(o); return o; };
  poner(SK_CACHE.disco, M[2], 0, 0.25, 0).rotation.x = -Math.PI / 2;
  g.children[0].scale.setScalar(5.5);
  for(let i = 0; i < 6; i++){
    const a = i * 1.05 + rnd(-0.3, 0.3), L = rnd(3, 5);
    const q = poner(SK_CACHE.grieta, M[2], Math.cos(a) * 6, 0.3, Math.sin(a) * 6);
    q.rotation.set(-Math.PI / 2, 0, -a); q.scale.set(L, 0.45, 1);
  }
  const anadir = (s, m, a, r, vr, vy, espera) => {
    const o = poner(SK_CACHE.terron, m, 0, -3, 0);
    o.rotation.set(rnd(0, 3), rnd(0, 3), 0);
    piezas.push({o, s, a, r, vr, vy, espera});
  };
  for(let i = 0; i < 11; i++) anadir(rnd(1, 2), M[i % 2], i * 0.57, rnd(4.5, 5.8), 0, 0, rnd(0, 0.3));  // borde
  for(let i = 0; i < 9; i++) anadir(rnd(0.4, 0.9), M[i % 3], rnd(0, 6.28), 2, rnd(6, 14), rnd(22, 40), rnd(0, 0.5)); // piedras
  for(let i = 0; i < 5; i++) anadir(rnd(1, 1.8), M[3], i * 1.26, 4, rnd(5, 9), 0, rnd(0, 0.4)); // polvo
  addFx(g, SK_CRATER_VIDA, (grp, p) => {
    const t = p * SK_CRATER_VIDA, fin = 1 - skSuave((p - 0.8) / 0.2);
    for(const q of piezas){
      const u = Math.max(0, t - q.espera);
      let y, s = q.s, r = q.r + q.vr * Math.min(u, 0.7);
      if(q.vy){ y = Math.max(q.s * 0.6, q.vy * u - SK_GRAV * u * u / 2); if(u > 0.8) r = q.r + q.vr * 0.7; }
      else if(q.vr){ y = 1 + u * 7; s *= Math.sin(clamp(u / 0.9, 0, 1) * Math.PI); }
      else y = -1 + skSuave(u / 0.3) * 1.7;
      q.o.position.set(skLim(x + Math.cos(q.a) * r) - x, y, skLim(z + Math.sin(q.a) * r) - z);
      q.o.scale.setScalar(Math.max(0.001, s * fin * (u > 0 ? 1 : 0)));
    }
    grp.scale.set(1, Math.max(0.01, fin), 1);
    grp.visible = p < 0.99;
  });
}

// ---------- Muerte: los huesos salen volando con físicas ----------
function skDesarmar(e){
  const ud = e.mesh.userData, g = new THREE.Group(), lista = [];
  e.mesh.updateMatrixWorld(true);
  const mallas = ud.huesos.slice();
  for(let i = 0; i < 4; i++){                       // costillas sueltas extra
    const c = new THREE.Mesh(SK_CACHE.costilla, skMat);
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
  let antes = 0;
  const q = new THREE.Quaternion(), eje = new THREE.Vector3(), plano = new THREE.Vector3();
  addFx(g, SK_HUESOS_VIDA, (grp, p) => {
    const dt = Math.min(0.05, (p - antes) * SK_HUESOS_VIDA); antes = p;
    const hundir = skSuave((p - 0.78) / 0.22);
    for(const b of lista){
      const P = b.h.position;
      b.v.y -= SK_GRAV * dt;
      P.addScaledVector(b.v, dt);
      const giro = b.w.length();
      if(giro > 0.01) b.h.quaternion.premultiply(q.setFromAxisAngle(eje.copy(b.w).divideScalar(giro), giro * dt));
      // rebote en los muros
      if(Math.abs(P.x) > A - 6){ P.x = skLim(P.x); b.v.x *= -0.5; }
      if(Math.abs(P.z) > A - 6){ P.z = skLim(P.z); b.v.z *= -0.5; }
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

window.ENTIDADES.esqueletos = {
  nombre: 'Esqueleto',
  alias: ['esqueleto', 'esqueletos', 'horda de esqueletos', 'calaveras',
    'no muertos', 'skeleton', 'skeletons', 'huesos'],
  descripcion: 'horda de 15 esqueletos que emergen de la tierra',
  tipo: 'unidad', count: SK_COUNT,
  sinEtiqueta: true, spawnPadding: 38, spawnRandomArea: true,
  spreadBase: 20, spreadStep: 14, spawnGrid3x3: true,
  hp: 460, dmg: 5, rate: 0.95, rng: 8, spd: SK_SPD, r: 10,
  build: buildEsqueleto,

  init(e, idx = 0){
    skFiltrarLog();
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
      try { skDesarmar(e); } catch(err){ console.error(err); }   // un fallo aquí nunca traba el juego
    }
    if(!ents.some(o => o !== e && o.key === 'esqueletos')) log('💀 La horda de esqueletos ha caído...');
  },

  update(e, dt){
    dt = Math.min(dt, 0.05);
    const ud = e.mesh.userData;
    if(e.estado === 'esperando'){
      e.spd = 0; e.spawnDelay -= dt;
      if(e.spawnDelay <= 0){ e.estado = 'asomando'; ud.raiz.visible = true; skCrater(e.x, e.z); }
      return;
    }
    const k = Math.min(1, dt * 12);
    const ir = (o, eje, v) => { o.rotation[eje] += (v - o.rotation[eje]) * k; };

    if(e.estado === 'asomando'){
      e.spd = 0; e.busy = true; e.te += dt;
      const p = clamp(e.te / SK_RISE_T, 0, 1);
      // primero una mano, luego un tirón con rebote
      const sube = p < 0.35 ? skSuave(p / 0.35) * 0.3 : 0.3 + skSuave((p - 0.35) / 0.65) * 0.7;
      ud.raiz.position.y = SK_PROF * (1 - sube) + Math.sin(skSuave((p - 0.75) / 0.25) * Math.PI) * 1.5;
      ud.raiz.rotation.z = Math.sin(p * 22) * 0.12 * (1 - p);
      ir(ud.armR, 'x', -3 * (1 - skSuave((p - 0.7) / 0.3)));
      ir(ud.armL, 'x', p > 0.4 && p < 0.85 ? -2.2 : 0);
      ir(ud.head, 'x', p < 0.7 ? -0.45 : 0.1);
      ir(ud.jaw, 'x', p > 0.6 ? 0.5 : 0);
      if(p >= 1){ e.estado = 'normal'; e.spd = SK_SPD; e.cd = 0.35; ud.raiz.position.y = 0; ud.raiz.rotation.z = 0; }
      return;
    }

    e.spd = SK_SPD;
    // separación suave entre compañeros
    for(const o of ents){
      if(o === e || o.key !== e.key || o.estado !== 'normal') continue;
      const dx = e.x - o.x, dz = e.z - o.z, d = Math.hypot(dx, dz);
      if(d > 0.01 && d < 12){ const f = (12 - d) * dt * 2; e.x += dx / d * f; e.z += dz / d * f; }
    }
    const vel = Math.hypot(e.x - e.lx, e.z - e.lz) / Math.max(dt, 0.001);
    e.lx = e.x; e.lz = e.z;
    e.mov += (clamp(vel / SK_SPD, 0, 1) - e.mov) * k;
    e.fase += dt * 11 * e.mov;
    if(e.atk > (e.atkPrev || 0) + 0.02){ e.golpes++; boom(npc.x, 18, npc.z, 8, 0x62ffd0, 0.18); }
    e.atkPrev = e.atk;

    const s = Math.sin(e.fase) * e.mov, c = Math.cos(e.fase) * e.mov;
    const enRango = Math.hypot(npc.x - e.x, npc.z - e.z) <= e.r + 36 + e.rng && !npc.dead;
    const prep = enRango && e.atk <= 0 ? skSuave(1 - e.cd / 0.3) : 0;     // aviso
    const golpe = e.atk > 0 ? Math.sin(clamp(1 - e.atk / 0.25, 0, 1) * Math.PI) : 0;
    const tipo = e.golpes % 3;                          // 0 tajo, 1 golpe alto, 2 mordisco
    const respira = Math.sin(e.t * 3 + e.fase);

    ud.pelvis.position.y = 8.8 + Math.abs(c) * 0.7 + respira * 0.12;
    ud.raiz.position.z = golpe * (tipo === 2 ? 4 : 2);
    ud.raiz.position.y = e.atk > 0 ? -5 : 0;            // compensa casi todo el salto de game.js
    ir(ud.pelvis, 'y', s * 0.18);
    ir(ud.torso, 'y', -s * 0.3 + (tipo === 0 ? prep * 0.7 - golpe * 1.1 : 0));
    ir(ud.torso, 'x', 0.18 - (tipo === 1 ? prep * 0.35 : 0) + golpe * 0.45);
    ir(ud.legL, 'x', -s * 0.75); ir(ud.legR, 'x', s * 0.75);
    ir(ud.kneeL, 'x', Math.max(0, c) * 1.1 + 0.08); ir(ud.kneeR, 'x', Math.max(0, -c) * 1.1 + 0.08);
    const mordisco = tipo === 2 ? prep : 0;
    ir(ud.armR, 'x', -s * 0.6 - 0.2 - (tipo === 1 ? prep * 2.6 - golpe * 1.6 : prep * 1.4) - mordisco * 0.3);
    ir(ud.armL, 'x', s * 0.6 - 0.2 - (tipo === 2 ? golpe * 1.5 : 0));
    ir(ud.armR, 'z', 0.2 + (tipo === 0 ? prep * 0.8 : 0)); ir(ud.armL, 'z', -0.2);
    ir(ud.elbowR, 'x', -0.6 - prep * 0.7 + golpe * 0.6); ir(ud.elbowL, 'x', -0.6);
    ir(ud.head, 'y', enRango ? 0 : Math.sin(e.t * 1.3 + e.golpes) * 0.4);
    ir(ud.head, 'z', Math.sin(e.t * 2 + e.golpes) * 0.12 - s * 0.1);
    ir(ud.jaw, 'x', golpe * 0.7 + mordisco * 0.6 + Math.max(0, Math.sin(e.t * 17)) * (respira > 0.9 ? 0.4 : 0));
  },

  info(e){
    if(e.estado === 'esperando') return 'bajo tierra';
    return e.estado === 'asomando' ? 'emergiendo' : 'horda ósea';
  }
};
