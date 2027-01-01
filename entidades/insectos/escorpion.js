// =====================================================================
//  ENTIDAD: ESCORPIÓN / ALACRÁN (75 u de largo, cola a 60 u)
//  Emerge y chasquea 3 veces (4 s). Ataca con las pinzas. Al morir da
//  un último aguijonazo con veneno, cae y se hunde. Three.js r128.
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

const EC_ESCALA = 1.2;                             // tamaño (1.2 = unas 90 u de largo)
const EC_MURO = 58;                                  // distancia mínima del centro a los muros
const EC_GIRO = 2.4;                                 // velocidad máxima de giro (radianes/s)
const EC_INTRO = 4, EC_DIST = 115;                  // s de entrada / distancia de aparición
const EC_VENENO = 400, EC_VENENO_T = 5;             // daño total y segundos
const EC_F = 14, EC_T = 19;                         // largo de fémur y tibia
const EC_COLA = [13, 13, 12, 12, 11];               // segmentos de la cola
const EC_CURVA = [0.62, 0.6, 0.55, 0.6, 0.52];      // curvatura en reposo
const EC_GOLPE = [1.35, 0.75, 0.7, 0.35, 0.05];     // curvatura al clavar
const EC_C = {};
const ecG = (k, f) => EC_C[k] || (EC_C[k] = f());
const ecM = (c, em = 0) => ecG('m' + c + '_' + em, () => new THREE.MeshStandardMaterial({color: c, emissive: em, roughness: 0.28, metalness: 0.25, flatShading: true}));
const ecS = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const EC_NEGRO = 0x1a1d22, EC_BRILLO = 0x2b3038, EC_ROJO = 0x35140f, EC_VIENTRE = 0x9b9284, EC_AGUIJON = 0x9a2a14;

const ecNodo = (p, x, y, z) => { const n = new THREE.Group(); n.position.set(x, y, z); p.add(n); return n; };
function ecOval(p, col, x, y, z, sx, sy, sz, em){
  const m = new THREE.Mesh(ecG('bola', () => new THREE.IcosahedronGeometry(1, 1)), ecM(col, em));
  m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; p.add(m); return m;
}
// segmento abultado (torneado) que va de 0 a L sobre +z
function ecSeg(p, col, L, r, ancho = 1){
  const geo = ecG(`s${L}_${r}`, () => {
    const g = new THREE.LatheGeometry([[0.45, 0], [0.9, 0.14], [1, 0.42], [0.82, 0.72], [0.9, 0.86], [0.4, 1]].map(v => new THREE.Vector2(v[0] * r, v[1] * L)), 9);
    g.rotateX(Math.PI / 2); g.computeVertexNormals(); return g;
  });
  const m = new THREE.Mesh(geo, ecM(col)); m.scale.x = ancho; m.castShadow = true; p.add(m); return m;
}
// uña curva
function ecGarfio(p, col, largo, r, curva){
  let n = p;
  for(let i = 0; i < 4; i++){
    const L = largo / 4, k = 1 - i * 0.23;
    const geo = ecG(`g${L}_${r}_${i}`, () => { const g = new THREE.CylinderGeometry(r * (k - 0.22), r * k, L * 1.08, 6); g.rotateX(Math.PI / 2); g.translate(0, 0, L / 2); return g; });
    const m = new THREE.Mesh(geo, ecM(col)); m.castShadow = true; n.add(m);
    n = ecNodo(n, 0, 0, L); n.rotation.y = curva;
  }
}

function ecBuild(){
  const root = new THREE.Group(), cuerpo = ecNodo(root, 0, 0, 0);
  const tronco = ecNodo(cuerpo, 0, 12, 0);
  // caparazón de la cabeza
  ecOval(tronco, EC_NEGRO, 0, 0.6, 11, 9.5, 5, 9);
  ecOval(tronco, EC_BRILLO, 0, 3.6, 11, 5, 2.6, 6.5);
  for(const s of [-1, 1]){
    ecOval(tronco, 0x050506, s * 1.6, 6, 13, 1, 0.9, 1);
    ecOval(tronco, EC_ROJO, s * 2.4, 0, 20, 2, 1.8, 3);                 // quelíceros
    ecOval(tronco, EC_NEGRO, s * 2, -0.6, 22.6, 0.8, 0.8, 2);
  }
  // 6 placas solapadas + vientre claro
  for(let i = 0; i < 6; i++){
    const z = 4 - i * 4.4, w = 10.5 - Math.abs(i - 2) * 1.05;
    ecOval(tronco, i % 2 ? EC_NEGRO : EC_BRILLO, 0, 1.2 - i * 0.1, z, w, 4.6 - i * 0.2, 3.4);
    ecOval(tronco, 0x0b0c0e, 0, 5.3 - i * 0.28, z - 2, w * 0.7, 0.55, 0.8);
    ecOval(tronco, EC_VIENTRE, 0, -1.9, z, w * 0.9, 2.7, 2.9);
  }
  // cola
  const cola = []; let n = ecNodo(tronco, 0, 1, -20);
  EC_COLA.forEach((L, i) => {
    const giro = ecNodo(n, 0, 0, 0), vis = ecNodo(giro, 0, 0, 0); vis.rotation.y = Math.PI;   // apunta hacia atrás
    const r = 3.9 - i * 0.25;
    ecSeg(vis, i % 2 ? EC_BRILLO : EC_NEGRO, L, r);
    for(const s of [-1, 1]) ecOval(vis, 0x0b0c0e, s * r * 0.6, r * 0.7, L * 0.5, 0.6, 0.6, L * 0.3);
    ecOval(vis, EC_ROJO, 0, 0, 0, r * 0.7, r * 0.7, r * 0.7);
    cola.push(giro); n = ecNodo(giro, 0, 0, -L);
  });
  const telson = ecNodo(n, 0, 0, 0), tv = ecNodo(telson, 0, 0, 0); tv.rotation.y = Math.PI;
  ecOval(tv, EC_AGUIJON, 0, 0, 3.6, 3.5, 3.3, 4.6, 0x220400);
  const pua = ecNodo(tv, 0, -0.4, 7.2);
  let g = pua;
  for(let i = 0; i < 4; i++){
    const geo = ecG('pua' + i, () => { const q = new THREE.CylinderGeometry(1.1 - (i + 1) * 0.26, 1.1 - i * 0.26 + 0.02, 1.9, 6); q.rotateX(Math.PI / 2); q.translate(0, 0, 0.95); return q; });
    g.add(new THREE.Mesh(geo, ecM(i < 2 ? EC_AGUIJON : 0x120604)));
    g = ecNodo(g, 0, 0, 1.8); g.rotation.x = 0.28;
  }
  const punta = ecNodo(g, 0, 0, 0);
  // pinzas
  const pinzas = [];
  for(const s of [-1, 1]){
    const hombro = ecNodo(tronco, s * 7, -0.5, 15); ecSeg(hombro, EC_NEGRO, 12, 2.5);
    const codo = ecNodo(hombro, 0, 0, 11.5); ecOval(codo, EC_ROJO, 0, 0, 0, 2.4, 2.4, 2.4); ecSeg(codo, EC_BRILLO, 11, 3.1);
    const mano = ecNodo(codo, 0, 0, 10.5);
    ecOval(mano, EC_ROJO, 0, 0, 5.5, 5.6, 4.4, 7);
    for(let i = 0; i < 16; i++){                                   // textura granulada
      const a = i * 2.4, u = (i % 8) / 8 - 0.45;
      ecOval(mano, EC_NEGRO, Math.cos(a) * 4.6, Math.abs(Math.sin(a)) * 3.6 + 0.4, 5.5 + u * 11, 0.7, 0.6, 0.7);
    }
    const fijo = ecNodo(mano, s * 2.6, 0, 10); fijo.rotation.y = s * 0.28; ecGarfio(fijo, 0x101114, 11, 1.9, -s * 0.23);
    const movil = ecNodo(mano, -s * 2.6, 0, 10); movil.rotation.y = -s * 0.28; ecGarfio(movil, 0x101114, 11, 1.9, s * 0.23);
    pinzas.push({s, hombro, codo, mano, movil});
  }
  // 8 patas
  const patas = [];
  for(const s of [-1, 1]) for(let i = 0; i < 4; i++){
    const hx = s * 7.5, hz = 9 - i * 5.2;
    const coxa = ecNodo(cuerpo, hx, 11, hz);
    const femur = ecNodo(coxa, 0, 0, 0); ecSeg(femur, EC_NEGRO, EC_F, 1.9);
    const tibia = ecNodo(femur, 0, 0, EC_F); ecOval(tibia, EC_ROJO, 0, 0, 0, 1.7, 1.7, 1.7);
    ecSeg(tibia, EC_BRILLO, EC_T * 0.72, 1.4);
    const tarso = ecNodo(tibia, 0, 0, EC_T * 0.72); ecGarfio(tarso, 0x2a1a12, EC_T * 0.28, 0.9, 0);
    patas.push({coxa, femur, tibia, hx, hz, rx: s * (25 + (i === 1 || i === 2 ? 3 : 0)), rz: 18 - i * 11, grupo: (i + (s > 0 ? 1 : 0)) % 2, mundo: null, paso: 1});
  }
  root.scale.setScalar(EC_ESCALA);
  root.userData = {h: 43, cuerpo, tronco, cola, telson, punta, pinzas, patas};
  return root;
}

// cinemática inversa de 2 huesos: apunta la pata a un punto local (rodilla arriba)
function ecIK(p, tx, ty, tz){
  const dx = tx - p.hx, dy = ty - p.coxa.position.y, dz = tz - p.hz, r = Math.hypot(dx, dz);
  const d = clamp(Math.hypot(r, dy), EC_T - EC_F + 0.5, EC_F + EC_T - 0.2);
  const A1 = Math.acos(clamp((EC_F * EC_F + d * d - EC_T * EC_T) / (2 * EC_F * d), -1, 1));
  const K = Math.acos(clamp((EC_F * EC_F + EC_T * EC_T - d * d) / (2 * EC_F * EC_T), -1, 1));
  p.coxa.rotation.y = Math.atan2(dx, dz);
  p.femur.rotation.x = -(Math.atan2(dy, r) + A1);
  p.tibia.rotation.x = Math.PI - K;
}
// pasos: el pie queda clavado y solo avanza cuando el cuerpo se aleja
function ecPatas(e, ud, dt){
  const c = Math.cos(e.rot), s = Math.sin(e.rot), pasando = [0, 0];
  ud.patas.forEach(p => { if(p.paso < 1) pasando[p.grupo]++; });
  for(const p of ud.patas){
    const rx = p.rx * EC_ESCALA, rz = p.rz * EC_ESCALA;
    const ix = clamp(e.x + rx * c + rz * s, -A + 2, A - 2), iz = clamp(e.z - rx * s + rz * c, -A + 2, A - 2);
    if(!p.mundo) p.mundo = {x: ix, z: iz, ax: ix, az: iz, bx: ix, bz: iz};
    const m = p.mundo;
    if(p.paso >= 1 && !pasando[1 - p.grupo] && Math.hypot(ix - m.x, iz - m.z) > 8){
      p.paso = 0; pasando[p.grupo]++;
      m.ax = m.x; m.az = m.z; m.bx = ix + (ix - m.x) * 0.45; m.bz = iz + (iz - m.z) * 0.45;
    }
    let alto = 0;
    if(p.paso < 1){
      p.paso = Math.min(1, p.paso + dt / 0.13);
      const k = ecS(p.paso); m.x = m.ax + (m.bx - m.ax) * k; m.z = m.az + (m.bz - m.az) * k; alto = Math.sin(p.paso * Math.PI) * 6;
    }
    const wx = m.x - e.x, wz = m.z - e.z;
    ecIK(p, (wx * c - wz * s) / EC_ESCALA, (0.6 + alto) / EC_ESCALA - ud.cuerpo.position.y, (wx * s + wz * c) / EC_ESCALA);
  }
}

// ---------- partículas ----------
function ecParticulas(){
  const N = 300, pos = new Float32Array(N * 3).fill(-999), col = new Float32Array(N * 3), c = new THREE.Color();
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

// pose de cola: g = golpe (0..1), baja = desplome (0..1)
function ecCola(ud, t, g, baja, prep){
  ud.cola.forEach((n, i) => {
    const onda = Math.sin(t * 2.6 - i * 0.7) * 0.055;
    const viva = EC_CURVA[i] + (EC_GOLPE[i] - EC_CURVA[i]) * g + onda + (i ? prep * 0.08 : -prep * 0.1);
    n.rotation.x = viva * (1 - baja) + (i === 0 ? -0.05 : -0.015) * baja;
    n.rotation.y = Math.sin(t * 1.7 - i * 0.6) * 0.06 * (1 - g) * (1 - baja) + 0.6 * baja;
  });
  ud.telson.rotation.x = (0.55 - g * 0.5) * (1 - baja);
}
// pose de pinzas: abre = separación de dedos, lanza = estocada
function ecPinza(p, t, abre, lanza, alza, k){
  const ir = (o, eje, v) => { o.rotation[eje] += (v - o.rotation[eje]) * k; };
  ir(p.hombro, 'y', p.s * (0.85 - lanza * 0.55) + Math.sin(t * 1.8 + p.s) * 0.05);
  ir(p.hombro, 'x', -alza * 0.35);
  ir(p.codo, 'y', -p.s * (0.95 - lanza * 0.75));
  ir(p.mano, 'y', p.s * (0.05 - lanza * 0.1));
  ir(p.mano, 'x', alza * 0.2 + Math.sin(t * 2.3 + p.s * 2) * 0.05);
  p.movil.rotation.y = -p.s * (0.28 + abre * 0.6 - 0.3);
}

// ---------- veneno: 400 de daño en 5 s ----------
function ecVeneno(){
  let tick = 0, hp = npc.hp, cortado = false;
  const P = ecParticulas();
  addFx(new THREE.Group(), EC_VENENO_T, (o, p) => {
    if(npc.dead || npc.hp > hp + 200) cortado = true;              // murió o se reinició
    hp = npc.hp;
    while(!cortado && tick < EC_VENENO_T && p * EC_VENENO_T >= tick + 0.5){
      tick++; hurtNpc(EC_VENENO / EC_VENENO_T);
      P.emitir(20, npc.x, 26, npc.z, 0x8dff2e, 18, 24, 55, 0.9);
    }
    if(!cortado && Math.random() < 0.35) P.emitir(2, npc.x + rnd(-10, 10), rnd(8, 40), npc.z + rnd(-10, 10), 0x62c81e, 3, 10, -4, 0.8);
    if(p >= 1) P.fin = true;
  });
}

// ---------- muerte: último aguijonazo, cae y se hunde ----------
function ecMorir(e){
  const ud = e.mesh.userData, P = e.fx, resto = new THREE.Group(), VIDA = 4.6;
  resto.position.set(e.x, 0, e.z); resto.rotation.y = e.rot; resto.scale.setScalar(EC_ESCALA);
  resto.add(ud.cuerpo);                                  // el cuerpo queda como efecto
  const x0 = e.x, z0 = e.z, d = Math.hypot(npc.x - x0, npc.z - z0) || 1, ux = (npc.x - x0) / d, uz = (npc.z - z0) / d;
  const x1 = clamp(x0 + ux * Math.max(0, d - 42), -A + EC_MURO + 8, A - EC_MURO - 8), z1 = clamp(z0 + uz * Math.max(0, d - 42), -A + EC_MURO + 8, A - EC_MURO - 8);
  let picado = false, fin = false;
  const punta = new THREE.Vector3(), patas = ud.patas.map(p => ({p, f: p.femur.rotation.x, t: p.tibia.rotation.x}));
  addFx(resto, VIDA, (o, p) => {
    const t = p * VIDA, salto = ecS(t / 0.55), g = ecS((t - 0.5) / 0.35) * (1 - ecS((t - 1.15) / 0.4));
    o.position.set(x0 + (x1 - x0) * salto, 0, z0 + (z1 - z0) * salto);
    const meta = Math.atan2(ux, uz) - e.rot;
    o.rotation.y = e.rot + Math.atan2(Math.sin(meta), Math.cos(meta)) * salto;
    const cae = ecS((t - 1.5) / 0.8), hunde = ecS((t - 2.9) / 1.7);
    ecCola(ud, t, g, ecS((t - 1.6) / 1), 0);
    for(const z of ud.pinzas) ecPinza(z, t, g, g * 0.6, (1 - cae) * 0.4 - cae * 0.8, 0.2);
    ud.cuerpo.position.set(t > 1.4 && t < 2.6 ? Math.sin(t * 40) * 0.4 * (1 - cae) : 0, -6 * cae - 55 * hunde, 0);
    ud.tronco.rotation.x = g * 0.14;
    for(const q of patas){
      q.p.femur.rotation.x = q.f + (-0.15 - q.f) * cae;
      q.p.tibia.rotation.x = q.t + (1.1 - q.t) * cae;
    }
    if(t >= 0.85 && !picado){
      picado = true;
      if(!npc.dead) ecVeneno();
      o.updateMatrixWorld(true); ud.punta.getWorldPosition(punta);
      for(let i = 0; i <= 10; i++)                       // chorro de veneno hasta el Coloso
        P.emitir(4, punta.x + (npc.x - punta.x) * i / 10, punta.y + (26 - punta.y) * i / 10, punta.z + (npc.z - punta.z) * i / 10, 0x8dff2e, 5, 6, 30, 0.6);
      P.emitir(45, npc.x, 26, npc.z, 0x8dff2e, 34, 30, 60, 0.9);
      ring(npc.x, npc.z, 36, 0x8dff2e); shake = Math.max(shake, 0.4);
    }
    if(cae > 0.9 && hunde < 0.8 && Math.random() < 0.6) P.emitir(3, o.position.x + rnd(-22, 22), 1, o.position.z + rnd(-22, 22), 0x9a7048, 12, 24, 60, 0.9);
    if(p >= 1 && !fin){ fin = true; o.visible = false; P.fin = true; }
  });
}

// ---------- nombre según lo que escribió el jugador, y solo 2 mensajes ----------
const ecCaja = document.getElementById('txt');
if(ecCaja) ecCaja.addEventListener('input', () => { window.ecEscrito = ecCaja.value; });
function ecFiltrarLog(){
  if(window.ecLogListo) return;
  window.ecLogListo = true;
  const original = window.log;
  window.log = t => {
    if(/Apareció.*(Escorpión|Alacrán)/.test(t)) return original('🦂 ¡Un ' + (window.ecNombre || 'Escorpión').toLowerCase() + ' aparece en la arena!');
    if(/derrotó a (Escorpión|Alacrán)!/.test(t)) return;
    original(t);
  };
}

window.ENTIDADES.escorpion = {
  nombre: 'Escorpión',
  alias: ['escorpion', 'escorpión', 'alacran', 'alacrán', 'escorpiones', 'alacranes', 'scorpion'],
  descripcion: 'escorpión gigante con veneno',
  tipo: 'unidad', count: 1, spawnPadding: 60,
  hp: 1650, dmg: 70, rate: 1, rng: 8, spd: 58, r: 18,
  build: ecBuild,

  init(e){
    ecFiltrarLog();
    window.ecNombre = e.nombreDicho = /alacr/i.test(window.ecEscrito || '') ? 'Alacrán' : 'Escorpión';
    window.ecEscrito = ''; e.txt = e.nombreDicho;
    // a distancia considerable del Coloso, dentro de la arena
    let mejor = null, nota = 1e9;
    for(let i = 0; i < 24; i++){
      const a = rnd(0, 6.28), x = clamp(npc.x + Math.cos(a) * EC_DIST, -A + EC_MURO, A - EC_MURO), z = clamp(npc.z + Math.sin(a) * EC_DIST, -A + EC_MURO, A - EC_MURO);
      const err = Math.abs(Math.hypot(x - npc.x, z - npc.z) - EC_DIST);
      if(err < nota){ nota = err; mejor = {x, z}; }
    }
    e.x = mejor.x; e.z = mejor.z; e.mesh.position.set(e.x, 0, e.z);
    e.dir = e.mesh.rotation.y || 0; e.rot = e.dir;          // emerge sin encarar; luego gira
    e.estado = 'asomando'; e.te = 0; e.spd = 0; e.an = 1; e.golpes = 0; e.atkPrev = 0; e.hpPrev = e.hp; e.chasq = 0; e.polvo = 0;
    e.mesh.userData.cuerpo.position.y = -62;
    e.fx = ecParticulas();
    ring(e.x, e.z, 50, 0xb08050);
  },

  onDestroy(e){
    if(e.hp > 0){ e.fx.fin = true; return; }             // reinicio de partida
    log('🦂 ' + e.nombreDicho + ' ha sido aplastado...');
    ecMorir(e);
  },

  update(e, dt){
    dt = Math.min(dt, 0.05);
    e.x = clamp(e.x, -A + EC_MURO, A - EC_MURO);         // la cola nunca atraviesa los muros
    e.z = clamp(e.z, -A + EC_MURO, A - EC_MURO);
    const ud = e.mesh.userData, cu = ud.cuerpo, P = e.fx, t = e.t;
    // giro gradual: el juego apunta de golpe al Coloso, aquí se gira paso a paso
    const dif = npc.dead ? 0 : Math.atan2(Math.sin(Math.atan2(npc.x - e.x, npc.z - e.z) - e.dir), Math.cos(Math.atan2(npc.x - e.x, npc.z - e.z) - e.dir));
    if(e.estado !== 'asomando') e.dir += clamp(dif * 4, -EC_GIRO, EC_GIRO) * dt;
    e.rot = e.dir; e.mesh.rotation.y = e.dir;
    const c = Math.cos(e.rot), s = Math.sin(e.rot);
    const frente = (d, lat = 0) => [clamp(e.x + (s * d + c * lat) * EC_ESCALA, -A + 3, A - 3), clamp(e.z + (c * d - s * lat) * EC_ESCALA, -A + 3, A - 3)];

    if(e.estado === 'asomando'){
      e.spd = 0; e.busy = true; e.te += dt;
      const sube = ecS(e.te / 2.1);
      cu.position.y = -62 * (1 - sube);
      cu.position.x = e.te < 2.1 ? Math.sin(e.te * 34) * 1.2 * (1 - sube) : 0;
      if(e.te < 2.2){ P.emitir(4, e.x + rnd(-24, 24), 1, e.z + rnd(-30, 30), Math.random() < 0.5 ? 0x8a6038 : 0xc09a6a, 20, 40, 95, 1.1); shake = Math.max(shake, 0.12); }
      const u = (e.te - 2.35) / 0.48, ciclo = u >= 0 && u < 3 ? u % 1 : -1;        // 3 chasquidos
      const abre = ciclo < 0 ? 0.35 : ciclo < 0.62 ? ecS(ciclo / 0.5) : 1 - ecS((ciclo - 0.62) / 0.12);
      if(ciclo > 0.74 && e.chasq === Math.floor(u)){
        e.chasq++;
        for(const lat of [-22, 22]){ const [x, z] = frente(34, lat); P.emitir(14, x, 14, z, 0xffd878, 30, 22, 50, 0.35); }
        shake = Math.max(shake, 0.18);
      }
      for(const p of ud.pinzas) ecPinza(p, t, abre, 0, ciclo < 0 ? 0 : 1, Math.min(1, dt * 14));
      ecCola(ud, t, 0, 1 - ecS((e.te - 0.8) / 1.5), 0);
      ecPatas(e, ud, dt);
      if(e.te >= EC_INTRO){ e.estado = 'normal'; e.cd = 0.4; e.hpPrev = e.hp; }
      return;
    }

    const girando = Math.abs(dif) > 0.5;
    e.spd = girando ? 0 : this.spd;                     // si está muy de lado, primero se voltea
    if(girando) e.cd = Math.max(e.cd, 0.2);
    if(e.atk > e.atkPrev + 0.02){ e.an = 0; e.golpes++; e.pego = false; }
    e.atkPrev = e.atk; e.an = Math.min(1, e.an + dt / 0.55);
    const lado = e.golpes % 3;                          // izquierda, derecha, ambas
    const golpe = e.an < 1 ? ecS(e.an / 0.28) * (1 - ecS((e.an - 0.5) / 0.5)) : 0;
    const prep = e.an >= 1 && e.atk <= 0 && !npc.dead && Math.hypot(npc.x - e.x, npc.z - e.z) <= e.r + 36 + e.rng ? ecS(1 - e.cd / 0.35) : 0;
    ud.pinzas.forEach((p, i) => {
      const usa = lado === 2 || lado === i, toca = usa ? golpe : 0;
      const abre = usa && e.an < 0.28 ? 1 : usa && golpe > 0 ? 0 : 0.35 + prep * 0.65 + Math.max(0, Math.sin(t * 2 + i * 3)) * 0.15;
      ecPinza(p, t, abre, toca - prep * 0.25, prep * 0.8, Math.min(1, dt * (golpe > 0 ? 28 : 10)));
    });
    ecCola(ud, t, golpe * 0.2, 0, prep);
    cu.position.set(0, (e.atk > 0 ? -5 : 0) + Math.sin(t * 3) * 0.4, golpe * 5 - prep * 2);
    ud.tronco.rotation.set(golpe * 0.08 - prep * 0.1, (lado === 0 ? 1 : lado === 1 ? -1 : 0) * golpe * 0.16 + clamp(dif, -0.6, 0.6) * 0.35, e.moving ? Math.sin(t * 11) * 0.035 : 0);
    ecPatas(e, ud, dt);

    if(golpe > 0.85 && !e.pego){
      e.pego = true;
      P.emitir(30, npc.x, 24, npc.z, 0xffcf70, 40, 28, 70, 0.5);
      P.emitir(12, npc.x, 24, npc.z, 0x8a2418, 20, 20, 60, 0.7);
      shake = Math.max(shake, 0.25);
    }
    e.polvo -= dt;
    if(e.moving && e.polvo <= 0){ e.polvo = 0.07; P.emitir(3, e.x + rnd(-24, 24), 1, e.z + rnd(-24, 24), 0xc0a880, 8, 10, 10, 0.7); }
    if(Math.random() < dt * 5){ e.mesh.updateMatrixWorld(true); const q = ud.punta.getWorldPosition(new THREE.Vector3()); P.emitir(1, q.x, q.y, q.z, 0x8dff2e, 0.4, 0, 55, 1.3); }
    if(e.hp < e.hpPrev - 0.01) P.emitir(22, e.x + rnd(-10, 10), 16, e.z + rnd(-10, 10), 0x9fb83a, 28, 30, 85, 0.8);
    e.hpPrev = e.hp;
  },

  info(e){ return e.estado === 'asomando' ? 'emergiendo' : 'aguijón cargado'; }
};
