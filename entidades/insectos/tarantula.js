// =====================================================================
//  ENTIDAD: ARAÑA / TARÁNTULA (unas 120 u de pata a pata)
//  Emerge (2 s), se voltea hacia el Coloso, lanza UNA telaraña que lo
//  ralentiza 50 % durante 3 s, camina y muerde con colmillos y patas.
//  Al morir cae, espera 2 s y se hunde. Compatible con Three.js r128.
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

const AR_GIRO = 2.6;                          // giro máximo (radianes/s)
const AR_MURO = 58;                           // margen con los muros
const AR_TELA_DUR = 5, AR_TELA_LENTO = 0.5;   // duración y velocidad del Coloso
const AR_F = 27, AR_T = 37;                   // largo de los dos huesos de la pata
const AR_NEGRO = 0x17100e, AR_NARANJA = 0xd9581b, AR_MIEL = 0xd98a3c, AR_CREMA = 0xe8d3ad, AR_PELO = 0xf0e4d2, AR_PUNTA = 0x8d8580;
const AR_C = {};
const arS = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const arNodo = (p, x, y, z) => { const n = new THREE.Group(); n.position.set(x, y, z); p.add(n); return n; };
let arMat;

// une muchas piezas (incluidos cientos de pelos) en una sola malla
function arUnir(nombre, piezas){
  if(!AR_C[nombre]){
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
    AR_C[nombre] = u;
  }
  const m = new THREE.Mesh(AR_C[nombre], arMat); m.castShadow = true; return m;
}
const arOval = (c, p, s, d = 1) => ({geo: new THREE.IcosahedronGeometry(1, d), c, p, s});
const arPelo = (c, p, dir, largo, grosor = 0.22) => {
  const L = Math.hypot(...dir) || 1;
  return {geo: new THREE.ConeGeometry(grosor, largo, 3), c, p: p.map((x, i) => x + dir[i] / L * largo / 2), dir};
};
// pelos repartidos sobre un elipsoide, peinados hacia atrás
function arPelaje(lista, n, centro, radios, color, largo, peina){
  for(let i = 0; i < n; i++){
    const y = 1 - (i + 0.5) / n * 1.55, r = Math.sqrt(1 - y * y), a = i * 2.39996;
    const d = [Math.cos(a) * r, y, Math.sin(a) * r];
    lista.push(arPelo(i % 5 ? color : AR_MIEL, d.map((v, k) => centro[k] + v * radios[k] * 0.93), [d[0], d[1] + 0.15, d[2] - peina], largo * (0.65 + (i % 7) / 10)));
  }
}
// segmento de pata sobre +z: tramos de color abultados y pelos
function arHueso(nombre, L, tramos, pelos){
  const lista = [];
  let z = 0;
  tramos.forEach(([frac, r, color]) => {
    const l = L * frac;
    lista.push(arOval(color, [0, 0, z + l / 2], [r, r, l * 0.62]));
    z += l;
  });
  for(let i = 0; i < pelos; i++){
    const u = (i + 0.5) / pelos, a = i * 2.39996, d = [Math.cos(a), Math.sin(a), 0.75];
    let acum = 0; const t = tramos.find(q => (acum += q[0]) >= u) || tramos[tramos.length - 1];
    lista.push(arPelo(t[2] === AR_NEGRO ? 0x3a2c28 : AR_PELO, [d[0] * t[1] * 0.85, d[1] * t[1] * 0.85, u * L], d, t[2] === AR_NEGRO ? 2.6 : 5, 0.2));
  }
  return arUnir(nombre, lista);
}

function arBuild(){
  arMat = arMat || new THREE.MeshLambertMaterial({vertexColors: true, flatShading: true});
  const root = new THREE.Group(), cuerpo = arNodo(root, 0, 0, 0), tronco = arNodo(cuerpo, 0, 19, 0);
  // cefalotórax naranja con borde crema y ojos
  const ce = [arOval(AR_CREMA, [0, -0.5, 4], [15, 6, 16], 2), arOval(AR_NARANJA, [0, 2.6, 3], [11.5, 5.6, 12.5], 2),
    arOval(0x8a3a14, [0, 7.3, 5], [4, 1.4, 6]), arOval(AR_CREMA, [0, 1, 17], [7, 4.5, 5])];
  [[-1.6, 8, 12], [1.6, 8, 12], [-3.6, 7, 12.5], [3.6, 7, 12.5], [-0.9, 7.4, 14], [0.9, 7.4, 14]].forEach(p => ce.push(arOval(0x050303, p, [1, 1, 1])));
  arPelaje(ce, 150, [0, -0.5, 4], [15, 6, 16], AR_PELO, 3.6, 0.3);
  tronco.add(arUnir('cefalo', ce));
  // abdomen negro muy peludo
  const abdomen = arNodo(tronco, 0, 1, -10);
  const ab = [arOval(AR_NEGRO, [0, 2, -17], [16, 12, 20], 2), arOval(0x2c1c17, [0, 9, -17], [9, 5, 13]),
    arOval(AR_NEGRO, [0, 0, -2], [6, 5, 7]), arOval(0x120b09, [-3, -1, -36], [1.6, 1.6, 4]), arOval(0x120b09, [3, -1, -36], [1.6, 1.6, 4])];
  arPelaje(ab, 420, [0, 2, -17], [16, 12, 20], AR_PELO, 8, 0.85);
  abdomen.add(arUnir('abdomen', ab));
  // quelíceros con colmillos curvos
  const colmillos = [];
  for(const s of [-1, 1]){
    const q = arNodo(tronco, s * 3.6, -0.5, 18), lista = [arOval(0x3b241c, [0, 0, 3], [3.2, 3.6, 5])];
    arPelaje(lista, 40, [0, 0, 3], [3.2, 3.6, 5], AR_PELO, 3, 0);
    q.add(arUnir('quel', lista));
    const u = arNodo(q, 0, -1.5, 6.5);
    u.add(arUnir('colmillo', [[0, 0, 0, 1.6], [0, -2.1, 1, 1.25], [0, -4.2, 1.2, 0.85], [0, -6, 0.6, 0.5]].map(([x, y, z, r]) => arOval(0x0a0504, [x, y, z], [r, r * 1.7, r]))));
    colmillos.push({q, u, s});
    const palpo = arNodo(tronco, s * 8, -2, 15);
    palpo.add(arHueso('palpo', 20, [[0.35, 2.4, AR_NEGRO], [0.3, 2.5, AR_NARANJA], [0.35, 2, AR_CREMA]], 40));
    colmillos[colmillos.length - 1].palpo = palpo;
  }
  const patas = [];
  for(const s of [-1, 1]) [[32, 53], [68, 51], [112, 50], [148, 55]].forEach(([grados, radio], i) => {
    const a = grados * Math.PI / 180, hx = s * Math.sin(a) * 11, hz = Math.cos(a) * 11 + 2;
    const coxa = arNodo(cuerpo, hx, 18, hz), femur = arNodo(coxa, 0, 0, 0), tibia = arNodo(femur, 0, 0, AR_F);
    femur.add(arHueso('femur', AR_F, [[0.18, 2.8, AR_CREMA], [0.56, 3.5, AR_NEGRO], [0.26, 3.9, AR_NARANJA]], 65));
    tibia.add(arHueso('tibia', AR_T, [[0.14, 3.6, AR_NARANJA], [0.38, 3.2, AR_MIEL], [0.36, 2.5, AR_CREMA], [0.12, 1.7, AR_PUNTA]], 110));
    patas.push({coxa, femur, tibia, hx, hz, rx: s * Math.sin(a) * radio, rz: Math.cos(a) * radio + 2,
      grupo: (i + (s > 0 ? 1 : 0)) % 2, delantera: i === 0, s, mundo: null, paso: 1});
  });
  root.userData = {h: 38, cuerpo, tronco, abdomen, colmillos, patas};
  return root;
}

// cinemática inversa de 2 huesos con la rodilla hacia arriba
function arIK(p, tx, ty, tz){
  const dx = tx - p.hx, dy = ty - p.coxa.position.y, dz = tz - p.hz, r = Math.hypot(dx, dz);
  const d = clamp(Math.hypot(r, dy), AR_T - AR_F + 0.5, AR_F + AR_T - 0.2);
  const A1 = Math.acos(clamp((AR_F * AR_F + d * d - AR_T * AR_T) / (2 * AR_F * d), -1, 1));
  const K = Math.acos(clamp((AR_F * AR_F + AR_T * AR_T - d * d) / (2 * AR_F * AR_T), -1, 1));
  p.coxa.rotation.y = Math.atan2(dx, dz);
  p.femur.rotation.x = -(Math.atan2(dy, r) + A1);
  p.tibia.rotation.x = Math.PI - K;
}
// el pie queda clavado; solo avanza cuando el cuerpo se aleja. alza = patas delanteras levantadas
function arPatas(e, ud, dt, alza, golpe){
  const c = Math.cos(e.dir), s = Math.sin(e.dir), pasando = [0, 0];
  ud.patas.forEach(p => { if(p.paso < 1) pasando[p.grupo]++; });
  for(const p of ud.patas){
    const ix = clamp(e.x + p.rx * c + p.rz * s, -A + 2, A - 2), iz = clamp(e.z - p.rx * s + p.rz * c, -A + 2, A - 2);
    if(!p.mundo) p.mundo = {x: ix, z: iz, ax: ix, az: iz, bx: ix, bz: iz};
    const m = p.mundo;
    if(p.paso >= 1 && !pasando[1 - p.grupo] && Math.hypot(ix - m.x, iz - m.z) > 10){
      p.paso = 0; pasando[p.grupo]++;
      m.ax = m.x; m.az = m.z; m.bx = ix + (ix - m.x) * 0.4; m.bz = iz + (iz - m.z) * 0.4;
    }
    let alto = 0;
    if(p.paso < 1){
      p.paso = Math.min(1, p.paso + dt / 0.15);
      const k = arS(p.paso); m.x = m.ax + (m.bx - m.ax) * k; m.z = m.az + (m.bz - m.az) * k; alto = Math.sin(p.paso * Math.PI) * 10;
    }
    const wx = m.x - e.x, wz = m.z - e.z;
    let lx = wx * c - wz * s, ly = 1 + alto, lz = wx * s + wz * c;
    if(p.delantera){                                    // levanta y descarga las patas delanteras
      const w = clamp(alza + golpe, 0, 1);
      lx += (p.s * (22 - golpe * 11) - lx) * w;
      ly += (alza * 42 + golpe * 12 - ly) * w;
      lz += (34 + golpe * 24 - lz) * w;
    }
    arIK(p, lx, ly - ud.cuerpo.position.y, lz);
  }
}

// ---------- partículas ----------
function arParticulas(){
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

// ---------- telaraña: ralentiza caminar y recargas del Coloso, no su daño ----------
let arLento = 0;
function arInstalarLentitud(){
  if(window.arLentitudLista || typeof window.updateNpc !== 'function') return;
  window.arLentitudLista = true;
  const original = window.updateNpc;
  window.updateNpc = dt => {
    const x = npc.x, z = npc.z, antes = {...npc.cd};
    original(dt);
    if(arLento <= 0) return;
    arLento -= dt;
    npc.x = x + (npc.x - x) * AR_TELA_LENTO; npc.z = z + (npc.z - z) * AR_TELA_LENTO;
    for(const k in npc.cd) if(k !== 'escudo' && npc.cd[k] < antes[k]) npc.cd[k] = antes[k] - (antes[k] - npc.cd[k]) * AR_TELA_LENTO;
  };
}
function arTelarana(x, y, z){
  const g = new THREE.Group(), mat = new THREE.MeshBasicMaterial({color: 0xf4f4ff, transparent: true, opacity: 0.85, depthWrite: false});
  const unidad = new THREE.CylinderGeometry(1, 1, 1, 4), aro = new THREE.TorusGeometry(1, 0.018, 3, 22);
  const hilos = [0, 1, 2].map(() => { const m = new THREE.Mesh(unidad, mat); g.add(m); return m; });
  const vueltas = [12, 22, 33, 44].map((h, i) => {
    const m = new THREE.Mesh(aro, mat); m.position.y = h; m.rotation.set(Math.PI / 2 + (i % 2 ? 0.3 : -0.25), (i - 1.5) * 0.12, i); g.add(m); return m;
  });
  const VIAJE = 0.4, VIDA = VIAJE + AR_TELA_DUR, ini = new THREE.Vector3(x, y, z), fin = new THREE.Vector3(), eje = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3();
  let pego = false, acabado = false;
  addFx(g, VIDA, (o, p) => {
    const t = p * VIDA, viaje = arS(t / VIAJE), suelta = arS((t - VIAJE) / 0.35);
    hilos.forEach((h, i) => {
      fin.set(npc.x + (i - 1) * 7, 20 + i * 10, npc.z);
      dir.copy(fin).sub(ini).multiplyScalar(viaje);
      const L = dir.length() || 0.01;
      h.position.copy(ini).addScaledVector(dir, 0.5);
      h.quaternion.setFromUnitVectors(eje, dir.normalize());
      h.scale.set(0.45, L, 0.45); h.visible = suelta < 1;
      if(suelta > 0) h.scale.x = h.scale.z = 0.45 * (1 - suelta) + 0.01;
    });
    vueltas.forEach((v, i) => {
      const k = arS((t - VIAJE - i * 0.06) / 0.25);
      v.visible = k > 0 && t >= VIAJE;
      v.position.x = npc.x; v.position.z = npc.z;
      v.scale.setScalar(21 + (i % 2) * 3 + (1 - k) * 18);
    });
    if(!pego && t >= VIAJE){ pego = true; if(!npc.dead) arLento = AR_TELA_DUR; }
    mat.opacity = 0.85 * (1 - arS((t - VIDA + 0.5) / 0.5));
    if(npc.dead) arLento = 0;
    if(p >= 1 && !acabado){ acabado = true; o.visible = false; unidad.dispose(); aro.dispose(); mat.dispose(); }
  });
}

// ---------- muerte: cae, 2 s quieta y se hunde ----------
function arMorir(e){
  const ud = e.mesh.userData, P = e.fx, resto = new THREE.Group(), CAE = 0.9, QUIETA = 2, HUNDE = 1.8, VIDA = CAE + QUIETA + HUNDE;
  resto.position.set(e.x, 0, e.z); resto.rotation.y = e.dir;
  resto.add(ud.cuerpo);
  const patas = ud.patas.map(p => ({p, f: p.femur.rotation.x, t: p.tibia.rotation.x}));
  let golpe = false, fin = false;
  P.emitir(40, e.x, 22, e.z, 0x9fbf4a, 34, 40, 90, 1);
  addFx(resto, VIDA, (o, p) => {
    const t = p * VIDA, k = arS(t / CAE), hunde = arS((t - CAE - QUIETA) / HUNDE);
    const temblor = t < CAE + 0.3 ? Math.sin(t * 30) * Math.max(0, 1 - t / (CAE + 0.3)) : 0;
    // primero se alza un poco y después se desploma
    ud.cuerpo.position.set(0, Math.sin(Math.min(1, t / 0.35) * Math.PI) * 6 - 10 * k - 48 * hunde, 0);
    ud.tronco.rotation.set(-0.25 * Math.sin(k * Math.PI), 0, 0.13 * k);
    ud.abdomen.rotation.x = -0.18 * k;
    patas.forEach((q, i) => {
      q.p.femur.rotation.x = q.f + (-0.3 - q.f) * k + temblor * 0.18 * (i % 2 ? 1 : -1);
      q.p.tibia.rotation.x = q.t + (1.15 - q.t) * k + temblor * 0.25;
    });
    if(!golpe && t >= CAE){ golpe = true; P.emitir(70, o.position.x, 2, o.position.z, 0xa06a42, 55, 25, 60, 1); shake = Math.max(shake, 0.25); }
    if(hunde > 0 && hunde < 0.9) P.emitir(4, o.position.x + rnd(-35, 35), 1, o.position.z + rnd(-35, 35), 0x8a5a34, 10, 24, 70, 0.9);
    if(p >= 1 && !fin){ fin = true; o.visible = false; P.fin = true; }
  });
}

// ---------- nombre según lo escrito, y solo 2 mensajes ----------
const arCaja = document.getElementById('txt');
if(arCaja) arCaja.addEventListener('input', () => { window.arEscrito = arCaja.value; });
function arFiltrarLog(){
  if(window.arLogListo) return;
  window.arLogListo = true;
  const original = window.log;
  window.log = t => {
    if(/Apareció.*(Araña|Tarantula)/.test(t)) return original('🕷️ ¡Una ' + (window.arNombre || 'Araña').toLowerCase() + ' aparece en la arena!');
    if(/derrotó a (Araña|Tarantula)!/.test(t)) return;
    original(t);
  };
}

window.ENTIDADES.arana = {
  nombre: 'Araña',
  alias: ['araña', 'arana', 'arañas', 'tarantula', 'tarántula', 'tarantulas', 'aracnido', 'arácnido', 'aracnidos', 'spider'],
  descripcion: 'tarántula gigante',
  tipo: 'unidad', count: 1, spawnPadding: 60,
  hp: 1650, dmg: 75, rate: 1, rng: 14, spd: 60, r: 22,
  build: arBuild,

  init(e){
    arFiltrarLog(); arInstalarLentitud();
    window.arNombre = e.nombreDicho = /tar[aá]ntul/i.test(window.arEscrito || '') ? 'Tarantula' : 'Araña';
    window.arEscrito = ''; e.txt = e.nombreDicho;
    e.x = clamp(e.x, -A + AR_MURO, A - AR_MURO); e.z = clamp(e.z, -A + AR_MURO, A - AR_MURO);
    e.mesh.position.set(e.x, 0, e.z);
    e.dir = rnd(-3.14, 3.14); e.rot = e.dir; e.mesh.rotation.y = e.dir;
    e.estado = 'asomando'; e.te = 0; e.spd = 0; e.an = 1; e.atkPrev = 0; e.hpPrev = e.hp; e.tela = -1; e.polvo = 0;
    e.mesh.userData.cuerpo.position.y = -55;
    e.fx = arParticulas();
  },

  onDestroy(e){
    if(e.hp > 0){ e.fx.fin = true; arLento = 0; return; }       // reinicio de partida
    log('🕷️ ' + e.nombreDicho + ' ha sido aplastada...');
    arMorir(e);
  },

  update(e, dt){
    dt = Math.min(dt, 0.05);
    e.x = clamp(e.x, -A + AR_MURO, A - AR_MURO); e.z = clamp(e.z, -A + AR_MURO, A - AR_MURO);
    const ud = e.mesh.userData, cu = ud.cuerpo, P = e.fx, t = e.t;
    const rumbo = Math.atan2(npc.x - e.x, npc.z - e.z);
    const dif = npc.dead ? 0 : Math.atan2(Math.sin(rumbo - e.dir), Math.cos(rumbo - e.dir));

    if(e.estado === 'asomando'){
      e.spd = 0; e.busy = true; e.te += dt; e.rot = e.dir; e.mesh.rotation.y = e.dir;
      const sube = arS(e.te);
      cu.position.y = -55 * (1 - sube);
      cu.position.x = e.te < 1 ? Math.sin(e.te * 38) * (1 - sube) * 1.5 : 0;
      if(e.te < 1.1){ P.emitir(5, e.x + rnd(-40, 40), 1, e.z + rnd(-40, 40), Math.random() < 0.5 ? 0x7a3f1f : 0xb07a4a, 16, 42, 95, 1); shake = Math.max(shake, 0.12); }
      arPatas(e, ud, dt, 0, 0);
      if(e.te >= 2){ e.estado = 'normal'; e.cd = 0.3; e.hpPrev = e.hp; }
      return;
    }

    e.dir += clamp(dif * 4, -AR_GIRO, AR_GIRO) * dt;
    e.rot = e.dir; e.mesh.rotation.y = e.dir;

    // una sola telaraña, en cuanto queda mirando al Coloso
    if(e.tela < 0 && Math.abs(dif) < 0.3 && !npc.dead) e.tela = 0;
    const lanzando = e.tela >= 0 && e.tela < 0.8;
    let teje = 0;
    if(lanzando){
      const antes = e.tela; e.tela += dt; teje = Math.sin(clamp(e.tela / 0.8, 0, 1) * Math.PI);
      if(antes < 0.35 && e.tela >= 0.35){
        const x = e.x + Math.sin(e.dir) * 27, z = e.z + Math.cos(e.dir) * 27;
        arTelarana(x, 18, z);
        P.emitir(35, x, 18, z, 0xffffff, 18, 12, 20, 0.7);
      }
    }
    const girando = Math.abs(dif) > 0.5, sinTejer = e.tela >= 0.8;
    e.spd = girando || !sinTejer ? 0 : this.spd;
    if(girando || !sinTejer){ e.cd = Math.max(e.cd, 0.25); e.atk = 0; }   // no muerde mientras gira o teje

    if(e.atk > e.atkPrev + 0.02){ e.an = 0; e.pego = false; }
    e.atkPrev = e.atk; e.an = Math.min(1, e.an + dt / 0.6);
    const golpe = e.an < 1 ? arS(e.an / 0.3) * (1 - arS((e.an - 0.5) / 0.5)) : 0;
    const enRango = Math.hypot(npc.x - e.x, npc.z - e.z) <= e.r + 36 + e.rng;
    const prep = e.an >= 1 && sinTejer && enRango && !npc.dead ? arS(1 - e.cd / 0.4) : e.an < 0.3 ? 1 - arS(e.an / 0.3) : 0;

    cu.position.set(0, (e.atk > 0 ? -5 : 0) + Math.sin(t * 2.6) * 0.7 + (e.moving ? Math.abs(Math.sin(t * 13)) * 1.2 : 0), golpe * 10 - prep * 4);
    ud.tronco.rotation.set(-prep * 0.32 + golpe * 0.2 - teje * 0.2, 0, e.moving ? Math.sin(t * 9) * 0.035 : 0);
    ud.abdomen.rotation.set(Math.sin(t * 2.6) * 0.04 + teje * 0.4 + prep * 0.15, clamp(dif, -0.5, 0.5) * -0.3 + Math.sin(t * 1.7) * 0.04, 0);
    for(const q of ud.colmillos){
      q.q.rotation.set(-prep * 0.55 + golpe * 0.35, q.s * (prep * 0.35), 0);
      q.u.rotation.x = -prep * 0.8 + golpe * 0.5 + Math.max(0, Math.sin(t * 2 + q.s)) * 0.12;
      q.palpo.rotation.set(0.25 - prep * 0.9 + Math.sin(t * 5 + q.s * 2) * 0.18, q.s * 0.35, 0);
    }
    arPatas(e, ud, dt, Math.max(prep * 0.85, teje * 0.5), golpe);

    if(golpe > 0.85 && !e.pego){
      e.pego = true;
      P.emitir(30, npc.x, 22, npc.z, 0x9dff3a, 28, 26, 70, 0.6);
      P.emitir(18, npc.x, 22, npc.z, 0xfff0c0, 40, 22, 40, 0.35);
      P.emitir(16, e.x + Math.sin(e.dir) * 45, 2, e.z + Math.cos(e.dir) * 45, 0x9a6a42, 30, 25, 80, 0.6);
      shake = Math.max(shake, 0.25);
    }
    e.polvo -= dt;
    if(e.moving && e.polvo <= 0){ e.polvo = 0.07; P.emitir(3, e.x + rnd(-45, 45), 1, e.z + rnd(-45, 45), 0xb08a68, 8, 12, 20, 0.7); }
    if(Math.random() < dt * 4) P.emitir(1, e.x + Math.sin(e.dir) * 27, 13, e.z + Math.cos(e.dir) * 27, 0x9dff3a, 1, 0, 45, 0.6);
    if(e.hp < e.hpPrev - 0.01) P.emitir(24, e.x + rnd(-14, 14), 24, e.z + rnd(-14, 14), 0x9fbf4a, 32, 32, 85, 0.8);
    e.hpPrev = e.hp;
  },

  info(e){ return e.estado === 'asomando' ? 'emergiendo' : 'al acecho'; }
};
