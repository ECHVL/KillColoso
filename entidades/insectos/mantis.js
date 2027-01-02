// =====================================================================
//  ENTIDAD: MANTIS RELIGIOSA (110 u de alto)
//  Emerge, espera 1 s y caza. Camina con 4 patas (pasos reales) y ataca
//  alternando zarpazo y mordida. Al morir cae, espera 2 s y se hunde.
//  Compatible con Three.js r128.
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

const MN_GIRO = 2.5;                  // giro máximo (radianes/s)
const MN_MURO = 58;                   // margen con los muros
const MN_SUBIR = 1.2, MN_ESPERA = 1;  // entrada: emerge y espera
const MN_F = 36, MN_T = 46;           // largo de los huesos de las patas
const MN_VERDE = 0x6fae2a, MN_CLARO = 0xa4cf48, MN_OSCURO = 0x4a8220, MN_BORDE = 0xd3d96a,
  MN_PATA = 0x8c9a2c, MN_NARANJA = 0xb9822a, MN_ANTENA = 0xa5561a, MN_GARRA = 0x6a2410;
const MN_C = {};
const mnS = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const mnNodo = (p, x, y, z) => { const n = new THREE.Group(); n.position.set(x, y, z); p.add(n); return n; };
let mnMat;

// une muchas piezas (incluidos cientos de pelos) en una sola malla
function mnUnir(nombre, piezas){
  if(!MN_C[nombre]){
    const pos = [], col = [], c = new THREE.Color(), o = new THREE.Object3D(), arriba = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3();
    for(const q of piezas){
      const g = q.geo.index ? q.geo.toNonIndexed() : q.geo.clone();
      o.position.set(...q.p); o.scale.set(...(q.s || [1, 1, 1])); o.rotation.set(0, 0, 0);
      if(q.dir) o.quaternion.setFromUnitVectors(arriba, v.set(...q.dir).normalize());
      o.updateMatrix(); g.applyMatrix4(o.matrix); c.set(q.c);
      const a = g.attributes.position.array;
      for(let i = 0; i < a.length; i += 3){ pos.push(a[i], a[i+1], a[i+2]); col.push(c.r, c.g, c.b); }
      g.dispose(); q.geo.dispose();
    }
    const u = new THREE.BufferGeometry();
    u.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    u.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    u.computeVertexNormals();
    MN_C[nombre] = u;
  }
  const m = new THREE.Mesh(MN_C[nombre], mnMat); m.castShadow = true; return m;
}
// ---------- partículas ----------
function mnParticulas(){
  const N = 260, pos = new Float32Array(N * 3).fill(-999), col = new Float32Array(N * 3), c = new THREE.Color();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({size: 2.8, vertexColors: true, transparent: true, depthWrite: false});
  const obj = new THREE.Points(geo, mat), L = [];
  obj.frustumCulled = false;
  for(let i = 0; i < N; i++) L.push({vida: 0});
  let sig = 0, antes = 0;
  const S = {fin: false, emitir(n, x, y, z, color, disp, vy, grav, vida){
    c.set(color);
    for(let k = 0; k < n; k++){
      const i = sig++ % N;
      L[i] = {x, y, z, vx: rnd(-disp, disp), vy: vy * rnd(0.4, 1.3), vz: rnd(-disp, disp), grav, vida: vida * rnd(0.6, 1.2)};
      col.set([c.r, c.g, c.b], i * 3);
    }
    geo.attributes.color.needsUpdate = true;
  }};
  addFx(obj, 1e6, (o, p) => {
    const t = p * 1e6, dt = Math.min(0.05, t - antes); antes = t;
    let vivas = 0;
    L.forEach((q, i) => {
      if(q.vida <= 0){ pos[i * 3 + 1] = -999; return; }
      vivas++; q.vida -= dt; q.vy -= q.grav * dt;
      q.x = clamp(q.x + q.vx * dt, -A + 2, A - 2); q.z = clamp(q.z + q.vz * dt, -A + 2, A - 2);
      q.y = Math.max(0.6, q.y + q.vy * dt);
      pos.set([q.x, q.y, q.z], i * 3);
    });
    geo.attributes.position.needsUpdate = true;
    if(S.fin && !vivas){ const f = fx.find(w => w.mesh === o); if(f){ f.t = 0; o.visible = false; geo.dispose(); mat.dispose(); } }
  });
  return S;
}

const mnOval = (c, p, s, d = 1) => ({geo: new THREE.IcosahedronGeometry(1, d), c, p, s});
const mnEspina = (c, p, dir, largo, grosor = 0.7) => {
  const L = Math.hypot(...dir) || 1;
  return {geo: new THREE.ConeGeometry(grosor, largo, 4), c, p: p.map((x, i) => x + dir[i] / L * largo / 2), dir};
};
// forma torneada a lo largo de +z: perfil = [[radio, avance 0..1], ...]
function mnTorno(c, L, perfil, ancho, alto, p = [0, 0, 0]){
  const geo = new THREE.LatheGeometry(perfil.map(([r, u]) => new THREE.Vector2(r, u * L)), 12);
  geo.rotateX(Math.PI / 2); geo.scale(ancho, alto, 1);
  return {geo, c, p};
}
const mnHueso = (c, L, r, extra = []) => [mnTorno(c, L, [[0.4, 0], [1, 0.12], [0.85, 0.45], [0.6, 0.9], [0.3, 1]], r, r),
  mnOval(MN_OSCURO, [0, 0, 0], [r * 0.9, r * 0.9, r * 0.9])].concat(extra);

function mnBuild(){
  mnMat = mnMat || new THREE.MeshStandardMaterial({vertexColors: true, flatShading: true, roughness: 0.55, metalness: 0.05, side: THREE.DoubleSide});
  const root = new THREE.Group(), cuerpo = mnNodo(root, 0, 0, 0), tronco = mnNodo(cuerpo, 0, 38, 0);
  tronco.add(mnUnir('mesotorax', [mnOval(MN_VERDE, [0, 0, -1], [6, 6, 11], 2), mnOval(MN_CLARO, [0, -3, 0], [4.5, 3.5, 9])]));

  // abdomen en forma de hoja, con alas plegadas encima
  const abdomen = mnNodo(tronco, 0, 0, -7), atras = mnNodo(abdomen, 0, 0, 0); atras.rotation.y = Math.PI;
  const ab = [mnTorno(MN_VERDE, 46, [[3, 0], [8, 0.2], [10, 0.5], [8, 0.75], [3.5, 0.93], [0.4, 1]], 0.95, 0.65)];
  for(let i = 1; i < 8; i++){                                   // anillos del vientre
    const r = 9.6 * Math.sin(0.35 + i / 8 * 2.4);
    ab.push(mnOval(MN_OSCURO, [0, -r * 0.5, i * 5.4], [r * 0.85, r * 0.2, 0.9]));
  }
  for(const s of [-1, 1]){
    ab.push(mnTorno(MN_CLARO, 50, [[0.5, 0], [4.6, 0.2], [5.4, 0.5], [3.2, 0.85], [0.2, 1]], 0.95, 0.26, [s * 3.6, 6.2, -1]));
    for(let i = 0; i < 9; i++) ab.push(mnOval(MN_BORDE, [s * (6 + Math.sin(i / 8 * 2.7) * 2.8), 6.4, 3 + i * 5], [0.5, 0.5, 3.2]));
    ab.push(mnOval(MN_OSCURO, [s * 2.4, 7.5, 24], [0.4, 0.5, 20]));
    ab.push(mnEspina(MN_PATA, [s * 1.5, -0.5, 45], [s * 0.4, 0, 1], 5, 0.6));      // cercos
  }
  atras.add(mnUnir('abdomen', ab));

  // protórax largo y erguido
  const cuello = mnNodo(tronco, 0, 2, 4); cuello.rotation.x = -0.95;
  const cu = [mnTorno(MN_VERDE, 46, [[3.5, 0], [5, 0.15], [3.4, 0.4], [3, 0.65], [4.4, 0.85], [2.6, 1]], 1, 0.8)];
  for(const s of [-1, 1]) for(let i = 0; i < 10; i++) cu.push(mnOval(MN_BORDE, [s * (3.4 + Math.sin(i * 0.33) * 0.7), 1.6, 4 + i * 4], [0.45, 0.5, 2.6]));
  cu.push(mnOval(MN_CLARO, [0, 2.8, 22], [0.7, 0.8, 19]));
  cuello.add(mnUnir('cuello', cu));

  // cabeza triangular, ojos grandes, boca y antenas
  const cabeza = mnNodo(cuello, 0, 0, 47), cara = mnNodo(cabeza, 0, 0, 0);
  const ca = [
    {geo: new THREE.LatheGeometry([[0.3, -9], [2.6, -6.5], [6, -1], [8.4, 3], [6.5, 5.5], [0.3, 6.5]].map(v => new THREE.Vector2(v[0], v[1])), 10), c: MN_CLARO, p: [0, 0, 0], s: [1.15, 1, 0.65]},
    mnOval(MN_VERDE, [0, 0, 3.8], [2, 5.5, 2]), mnOval(MN_BORDE, [0, -8.5, 2.5], [1.6, 2.2, 1.4])
  ];
  for(const s of [-1, 1]){
    ca.push(mnOval(0x93bd3a, [s * 8.6, 3, 1], [4.4, 5, 4.2], 2), mnOval(0x2c3a0c, [s * 10.4, 3.2, 4.6], [0.9, 1.1, 0.7]), mnOval(MN_OSCURO, [s * 1.6, 4.6, 4.4], [0.7, 0.7, 0.6]));
  }
  ca.push(mnOval(MN_OSCURO, [0, 3.2, 5], [0.6, 0.6, 0.5]));
  cara.add(mnUnir('cabeza', ca));
  const mandibulas = [], antenas = [];
  for(const s of [-1, 1]){
    const m = mnNodo(cara, s * 1.5, -8.5, 3);
    m.add(mnUnir('mandibula' + s, [mnOval(MN_NARANJA, [0, -1.5, 0.5], [1, 2.2, 1]), mnEspina(MN_GARRA, [0, -3, 0.5], [-s * 0.6, -1, 0.2], 3, 0.8)]));
    mandibulas.push({m, s});
    const cadena = []; let padre = mnNodo(cara, s * 3, 6, 3);
    for(let i = 0; i < 7; i++){
      const r = 0.62 - i * 0.06, n = mnNodo(padre, 0, 0, 0);
      n.add(mnUnir('antena' + i, [mnTorno(MN_ANTENA, 5.4, [[r, 0], [r * 1.25, 0.15], [r * 0.85, 1]], 1, 1)]));
      cadena.push(n); padre = mnNodo(n, 0, 0, 5.2);
    }
    antenas.push({cadena, s});
  }

  // brazos raptores con espinas y garras
  const brazos = [];
  for(const s of [-1, 1]){
    const hombro = mnNodo(cuello, s * 4, -1, 31), base = mnNodo(hombro, 0, 0, 0); base.rotation.x = 0.95;
    const coxa = mnNodo(base, 0, 0, 0); coxa.add(mnUnir('coxa', mnHueso(MN_VERDE, 22, 3)));
    const femur = mnNodo(coxa, 0, 0, 22), espF = [];
    for(let i = 0; i < 8; i++) espF.push(mnEspina(i % 2 ? MN_GARRA : MN_BORDE, [i % 2 ? 1 : -1, -2.4, 5 + i * 2.5], [0, -1, 0.35], i % 2 ? 4.4 : 3, 0.65));
    femur.add(mnUnir('bfemur', mnHueso(MN_CLARO, 27, 3.8, espF)));
    const tibia = mnNodo(femur, 0, 0, 27), espT = [];
    for(let i = 0; i < 7; i++) espT.push(mnEspina(MN_GARRA, [0, 1.4, 4 + i * 2.2], [0, 1, 0.5], 2.6, 0.5));
    tibia.add(mnUnir('btibia', mnHueso(MN_VERDE, 19, 2.2, espT)));
    const garra = mnNodo(tibia, 0, 0, 19);
    garra.add(mnUnir('garra', [mnTorno(MN_NARANJA, 14, [[1.3, 0], [1, 0.5], [0.35, 1]], 1, 1),
      mnEspina(MN_GARRA, [0, 0, 14], [0, 1, 0.4], 3.6, 0.5), mnEspina(MN_GARRA, [0, 0.4, 6], [0, 1, 0.6], 3, 0.4), mnEspina(MN_GARRA, [0, 0.4, 10], [0, 1, 0.6], 2.6, 0.4)]));
    brazos.push({s, hombro, coxa, femur, tibia, garra});
  }

  // 4 patas para caminar: verdes arriba, anaranjadas abajo
  const patas = [];
  for(const s of [-1, 1]) [[4, 36, 24], [-6, 40, -40]].forEach(([hz, rx, rz], i) => {
    const coxa = mnNodo(cuerpo, s * 4.5, 36, hz), femur = mnNodo(coxa, 0, 0, 0), tibia = mnNodo(femur, 0, 0, MN_F);
    femur.add(mnUnir('femur', mnHueso(MN_VERDE, MN_F, 2.4)));
    const pie = [mnTorno(MN_PATA, MN_T * 0.6, [[1.5, 0], [1, 0.6], [0.8, 1]], 1, 1), mnOval(MN_OSCURO, [0, 0, 0], [1.9, 1.9, 1.9]),
      mnTorno(MN_NARANJA, MN_T * 0.4, [[0.85, 0], [0.7, 0.7], [0.25, 1]], 1, 1, [0, 0, MN_T * 0.6])];
    for(const k of [-1, 1]) pie.push(mnEspina(MN_GARRA, [0, 0, MN_T - 2], [k * 0.8, 0, 1], 3, 0.4));
    tibia.add(mnUnir('tibia', pie));
    patas.push({coxa, femur, tibia, hx: s * 4.5, hz, rx: s * rx, rz, grupo: (i + (s > 0 ? 1 : 0)) % 2, mundo: null, paso: 1});
  });
  root.userData = {h: 100, cuerpo, tronco, abdomen, cuello, cabeza, mandibulas, antenas, brazos, patas};
  return root;
}

// cinemática inversa: rodilla hacia arriba
function mnIK(p, tx, ty, tz){
  const dx = tx - p.hx, dy = ty - p.coxa.position.y, dz = tz - p.hz, r = Math.hypot(dx, dz);
  const d = clamp(Math.hypot(r, dy), MN_T - MN_F + 0.5, MN_F + MN_T - 0.2);
  const A1 = Math.acos(clamp((MN_F * MN_F + d * d - MN_T * MN_T) / (2 * MN_F * d), -1, 1));
  const K = Math.acos(clamp((MN_F * MN_F + MN_T * MN_T - d * d) / (2 * MN_F * MN_T), -1, 1));
  p.coxa.rotation.y = Math.atan2(dx, dz);
  p.femur.rotation.x = -(Math.atan2(dy, r) + A1);
  p.tibia.rotation.x = Math.PI - K;
}
function mnPatas(e, ud, dt){
  const c = Math.cos(e.dir), s = Math.sin(e.dir), pasando = [0, 0];
  ud.patas.forEach(p => { if(p.paso < 1) pasando[p.grupo]++; });
  for(const p of ud.patas){
    const ix = clamp(e.x + p.rx * c + p.rz * s, -A + 2, A - 2), iz = clamp(e.z - p.rx * s + p.rz * c, -A + 2, A - 2);
    if(!p.mundo) p.mundo = {x: ix, z: iz, ax: ix, az: iz, bx: ix, bz: iz};
    const m = p.mundo;
    if(p.paso >= 1 && !pasando[1 - p.grupo] && Math.hypot(ix - m.x, iz - m.z) > 11){
      p.paso = 0; pasando[p.grupo]++;
      m.ax = m.x; m.az = m.z; m.bx = ix + (ix - m.x) * 0.45; m.bz = iz + (iz - m.z) * 0.45;
    }
    let alto = 0;
    if(p.paso < 1){
      p.paso = Math.min(1, p.paso + dt / 0.17);
      const k = mnS(p.paso); m.x = m.ax + (m.bx - m.ax) * k; m.z = m.az + (m.bz - m.az) * k; alto = Math.sin(p.paso * Math.PI) * 12;
    }
    const wx = m.x - e.x, wz = m.z - e.z;
    mnIK(p, wx * c - wz * s, 1 + alto - ud.cuerpo.position.y, wx * s + wz * c);
  }
}

// poses de brazos [coxa, fémur, tibia, garra] en ángulos (+ = hacia abajo)
const MN_REPOSO = [1.15, -1.65, 2.45, -0.35], MN_ALZA = [0.35, -1.75, 2.7, -0.5], MN_ZARPA = [0.35, -0.2, 0.75, 0.9], MN_MUERTO = [0.9, -0.6, 1.3, 0.2];
function mnBrazo(q, pose, abre, k){
  [q.coxa, q.femur, q.tibia, q.garra].forEach((n, i) => { n.rotation.x += (pose[i] - n.rotation.x) * k; });
  q.coxa.rotation.y += (q.s * abre - q.coxa.rotation.y) * k;
}
function mnAntenas(ud, t, caidas){
  for(const a of ud.antenas) a.cadena.forEach((n, i) => {
    n.rotation.x = (i ? 0.14 : -1.05 + caidas * 1.3) + Math.sin(t * 2.3 - i * 0.7 + a.s) * 0.07;
    n.rotation.y = (i ? 0 : a.s * 0.4) + Math.sin(t * 1.6 - i * 0.6 + a.s * 2) * 0.08;
  });
}

// ---------- muerte ----------
function mnMorir(e){
  const ud = e.mesh.userData, P = e.fx, resto = new THREE.Group(), CAE = 1.1, QUIETA = 2, HUNDE = 1.8, VIDA = CAE + QUIETA + HUNDE;
  resto.position.set(e.x, 0, e.z); resto.rotation.y = e.dir;
  resto.add(ud.cuerpo);
  // se desploma hacia el lado con más espacio
  const lado = e.x * Math.cos(e.dir) - e.z * Math.sin(e.dir) > 0 ? 1 : -1;
  const patas = ud.patas.map(p => ({p, f: p.femur.rotation.x, t: p.tibia.rotation.x}));
  const c0 = ud.cuello.rotation.x;
  let golpe = false, fin = false, antes = 0;
  P.emitir(40, e.x, 55, e.z, 0xc4e85a, 34, 30, 90, 1);
  addFx(resto, VIDA, (o, p) => {
    const t = p * VIDA, dt = Math.min(0.05, t - antes); antes = t;
    const k = mnS(t / CAE), hunde = mnS((t - CAE - QUIETA) / HUNDE);
    const temblor = t < CAE + 0.4 ? Math.sin(t * 28) * Math.max(0, 1 - t / (CAE + 0.4)) : 0;
    ud.cuerpo.rotation.z = lado * 1.38 * k * k;
    ud.cuerpo.position.set(0, Math.sin(Math.min(1, t / 0.3) * Math.PI) * 4 + 7 * k - 55 * hunde, 0);
    ud.tronco.position.y = 38 - 10 * k;
    ud.cuello.rotation.x = c0 + (0.05 - c0) * k;
    ud.cabeza.rotation.set(0.3 * k, 0, -lado * 0.4 * k);
    for(const q of ud.brazos) mnBrazo(q, MN_MUERTO, 0.15, Math.min(1, dt * 5));
    patas.forEach((q, i) => {
      q.p.femur.rotation.x = q.f + (0.1 - q.f) * k + temblor * 0.2 * (i % 2 ? 1 : -1);
      q.p.tibia.rotation.x = q.t + (1.2 - q.t) * k + temblor * 0.3;
    });
    mnAntenas(ud, t * (1 - k), k);
    if(!golpe && t >= CAE){ golpe = true; P.emitir(80, o.position.x, 2, o.position.z, 0xc2a374, 55, 24, 60, 1); shake = Math.max(shake, 0.28); }
    if(hunde > 0 && hunde < 0.9) P.emitir(4, o.position.x + rnd(-35, 35), 1, o.position.z + rnd(-35, 35), 0x9a7048, 10, 24, 70, 0.9);
    if(p >= 1 && !fin){ fin = true; o.visible = false; P.fin = true; }
  });
}

window.ENTIDADES.mantis = {
  nombre: 'Mantis',
  alias: ['mantis', 'mantis religiosa', 'la mantis', 'santateresa'],
  descripcion: 'mantis religiosa gigante',
  tipo: 'unidad', count: 1, spawnPadding: 60,
  hp: 1650, dmg: 70, rate: 1, rng: 14, spd: 55, r: 20,
  build: mnBuild,

  init(e){
    e.x = clamp(e.x, -A + MN_MURO, A - MN_MURO); e.z = clamp(e.z, -A + MN_MURO, A - MN_MURO);
    e.mesh.position.set(e.x, 0, e.z);
    e.dir = rnd(-3.14, 3.14); e.rot = e.dir; e.mesh.rotation.y = e.dir;
    e.estado = 'asomando'; e.te = 0; e.spd = 0; e.an = 1; e.golpes = 0; e.atkPrev = 0; e.hpPrev = e.hp; e.polvo = 0;
    const ud = e.mesh.userData;
    ud.cuerpo.position.y = -125;
    for(const q of ud.brazos) mnBrazo(q, MN_REPOSO, 0.1, 1);
    mnAntenas(ud, 0, 0);
    e.fx = mnParticulas();
  },

  onDestroy(e){
    if(e.hp > 0){ e.fx.fin = true; return; }          // reinicio de partida
    mnMorir(e);
  },

  update(e, dt){
    dt = Math.min(dt, 0.05);
    e.x = clamp(e.x, -A + MN_MURO, A - MN_MURO); e.z = clamp(e.z, -A + MN_MURO, A - MN_MURO);
    const ud = e.mesh.userData, cu = ud.cuerpo, P = e.fx, t = e.t;
    const rumbo = Math.atan2(npc.x - e.x, npc.z - e.z);
    const dif = npc.dead ? 0 : Math.atan2(Math.sin(rumbo - e.dir), Math.cos(rumbo - e.dir));
    mnAntenas(ud, t, 0);

    if(e.estado === 'asomando'){
      e.spd = 0; e.busy = true; e.te += dt; e.rot = e.dir; e.mesh.rotation.y = e.dir;
      const sube = mnS(e.te / MN_SUBIR);
      cu.position.y = -125 * (1 - sube);
      cu.position.x = e.te < MN_SUBIR ? Math.sin(e.te * 36) * (1 - sube) * 1.4 : 0;
      if(e.te < MN_SUBIR + 0.1){ P.emitir(5, e.x + rnd(-30, 30), 1, e.z + rnd(-35, 35), Math.random() < 0.5 ? 0x8a6038 : 0xc09a6a, 16, 46, 95, 1); shake = Math.max(shake, 0.12); }
      mnPatas(e, ud, dt);
      if(e.te >= MN_SUBIR + MN_ESPERA){ e.estado = 'normal'; e.cd = 0.35; e.hpPrev = e.hp; }
      return;
    }

    // gira paso a paso hacia el Coloso
    e.dir += clamp(dif * 4, -MN_GIRO, MN_GIRO) * dt;
    e.rot = e.dir; e.mesh.rotation.y = e.dir;
    const girando = Math.abs(dif) > 0.5;
    e.spd = girando ? 0 : this.spd;
    if(girando){ e.cd = Math.max(e.cd, 0.25); e.atk = 0; }

    if(e.atk > e.atkPrev + 0.02){ e.an = 0; e.ataque = e.golpes++ % 2; e.pego = false; }
    e.atkPrev = e.atk; e.an = Math.min(1, e.an + dt / 0.65);
    const golpe = e.an < 1 ? mnS(e.an / 0.28) * (1 - mnS((e.an - 0.5) / 0.5)) : 0;
    const enRango = Math.hypot(npc.x - e.x, npc.z - e.z) <= e.r + 36 + e.rng;
    const prep = e.an >= 1 && enRango && !npc.dead ? mnS(1 - e.cd / 0.4) : 0;
    const sigue = e.golpes % 2, zarpa = e.ataque === 0 ? golpe : 0, muerde = e.ataque === 1 ? golpe : 0;
    const prepZ = sigue === 0 ? prep : 0, prepM = sigue === 1 ? prep : 0;

    const mece = Math.sin(t * 2.1);                   // balanceo típico de mantis
    cu.position.set(e.moving ? 0 : mece * 1.6, (e.atk > 0 ? -5 : 0) + Math.sin(t * 3) * 0.6 + (e.moving ? Math.abs(Math.sin(t * 11)) * 1.4 : 0), golpe * 9 - prep * 4);
    ud.tronco.rotation.set(muerde * 0.18 - prep * 0.08, 0, e.moving ? Math.sin(t * 5.5) * 0.04 : mece * 0.025);
    ud.cuello.rotation.x = -0.95 - prep * 0.22 + muerde * 0.65 + zarpa * 0.18;
    ud.abdomen.rotation.set(Math.sin(t * 2.6) * 0.05 - prep * 0.1 + muerde * 0.1, clamp(dif, -0.5, 0.5) * -0.35, 0);
    // la cabeza mira al Coloso mientras el cuerpo termina de girar
    ud.cabeza.rotation.set(-ud.cuello.rotation.x * 0.9 + muerde * 0.25, clamp(dif, -1.1, 1.1), Math.sin(t * 1.3) * 0.12);
    for(const m of ud.mandibulas) m.m.rotation.z = m.s * (prepM * 0.8 + (e.ataque === 1 && e.an < 0.28 ? 0.8 : 0) + Math.max(0, Math.sin(t * 9)) * 0.12);
    for(const q of ud.brazos){
      const pose = zarpa > 0.02 ? MN_REPOSO.map((v, i) => v + (MN_ZARPA[i] - v) * zarpa)
        : prepZ > 0 || (e.ataque === 0 && e.an < 0.12) ? MN_REPOSO.map((v, i) => v + (MN_ALZA[i] - v) * Math.max(prepZ, 0.6))
        : MN_REPOSO;
      mnBrazo(q, pose, 0.1 + prepZ * 0.45 - zarpa * 0.28 + (prepM + muerde) * 0.4 + mece * 0.03 * q.s, Math.min(1, dt * (golpe > 0 ? 26 : 9)));
    }
    mnPatas(e, ud, dt);

    if(golpe > 0.85 && !e.pego){
      e.pego = true;
      P.emitir(30, npc.x, e.ataque ? 44 : 30, npc.z, e.ataque ? 0xc4e85a : 0xffd878, 34, 28, 70, 0.55);
      P.emitir(14, npc.x, 30, npc.z, 0xfff6d0, 44, 20, 40, 0.3);
      P.emitir(14, e.x + Math.sin(e.dir) * 40, 2, e.z + Math.cos(e.dir) * 40, 0xc2a374, 26, 22, 80, 0.6);
      shake = Math.max(shake, 0.25);
    }
    e.polvo -= dt;
    if(e.moving && e.polvo <= 0){ e.polvo = 0.08; P.emitir(3, e.x + rnd(-38, 38), 1, e.z + rnd(-40, 30), 0xc2ad86, 8, 12, 20, 0.7); }
    if(Math.random() < dt * 5) P.emitir(1, e.x + rnd(-22, 22), rnd(20, 90), e.z + rnd(-22, 22), 0xd8ff7a, 3, 7, -3, 1.4);   // motas de polen
    if(e.hp < e.hpPrev - 0.01) P.emitir(24, e.x + rnd(-8, 8), 52, e.z + rnd(-8, 8), 0xc4e85a, 30, 30, 90, 0.8);
    e.hpPrev = e.hp;
  },

  info(e){ return e.estado === 'asomando' ? 'emergiendo' : 'cazando'; }
};
