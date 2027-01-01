// =====================================================================
//  ENTIDAD: LA PARCA (40 u) — esqueleto con túnica de tela simulada y
//  guadaña ensangrentada. 4 ataques. Emerge y ataca sin esperar; al
//  morir se hunde con la guadaña en alto. Compatible con Three.js r128.
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

const PA_SUBIR = 0.7, PA_HUNDIR = 2.4;      // segundos
const PA_N = 320;                           // partículas máximas
const PA_COL = 18, PA_FIL = 8;              // resolución de la túnica
const PA_C = {};
const paG = (k, f) => PA_C[k] || (PA_C[k] = f());
const paM = (c, em = 0) => paG('m' + c + '_' + em, () => new THREE.MeshLambertMaterial({color: c, emissive: em, flatShading: true, side: THREE.DoubleSide}));
const paS = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const paBola = () => paG('bola', () => new THREE.IcosahedronGeometry(1, 1));
const paNodo = (p, x, y, z) => { const n = new THREE.Group(); n.position.set(x, y, z); p.add(n); return n; };
function paPieza(p, geo, col, x, y, z, em){
  const m = new THREE.Mesh(geo, paM(col, em)); m.position.set(x, y, z); m.castShadow = true; p.add(m); return m;
}
function paElipse(p, col, x, y, z, sx, sy, sz, em){ const m = paPieza(p, paBola(), col, x, y, z, em); m.scale.set(sx, sy, sz); return m; }
const paCil = (a, b, h) => paG(`c${a}_${b}_${h}`, () => new THREE.CylinderGeometry(a, b, h, 7));

// ---------- Túnica: tela con gravedad, inercia y viento ----------
function paTela(){
  const n = PA_COL * PA_FIL, pos = new Float32Array(n * 3), idx = [], puntos = [];
  for(let f = 0; f < PA_FIL; f++) for(let c = 0; c < PA_COL; c++){
    const a = 0.22 + c / (PA_COL - 1) * (Math.PI * 2 - 0.44);     // abierta al frente
    const u = f / (PA_FIL - 1), r = 3.6 + u * 6.4;
    const largo = f === PA_FIL - 1 ? (c % 2 ? 1.5 : -1) : 0;        // borde rasgado
    const x = Math.sin(a) * r, z = Math.cos(a) * r * 0.8, y = 28 - u * 26 - largo;
    puntos.push({x, y, z, px: x, py: y, pz: z, hx: x, hy: y, hz: z, u});
    pos.set([x, y, z], puntos.length * 3 - 3);
    if(f && c){ const i = f * PA_COL + c; idx.push(i - PA_COL - 1, i - 1, i, i - PA_COL - 1, i, i - PA_COL); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx); geo.computeVertexNormals();
  const malla = new THREE.Mesh(geo, paM(0x121116));
  malla.frustumCulled = false; malla.castShadow = true;
  return {malla, geo, pos, puntos};
}
function paMoverTela(tela, dt, t, avance, giro){
  const P = tela.puntos, paso = dt * dt;
  for(let i = PA_COL; i < P.length; i++){
    const q = P[i], vx = (q.x - q.px) * 0.93, vy = (q.y - q.py) * 0.93, vz = (q.z - q.pz) * 0.93;
    q.px = q.x; q.py = q.y; q.pz = q.z;
    const duro = 55 * (1 - q.u * 0.7);          // arriba conserva la forma, abajo cuelga libre
    const viento = Math.sin(t * 3.1 + i * 0.6) * 9 * q.u;
    q.x += vx + ((q.hx - q.x) * duro + viento - giro * q.z * 5 * q.u) * paso;
    q.y += vy + ((q.hy - q.y) * duro - 28 * q.u) * paso;
    q.z += vz + ((q.hz - q.z) * duro + viento * 0.6 - avance * 95 * q.u + giro * q.x * 5 * q.u) * paso;
    // mantiene el largo con el punto de arriba y no atraviesa el cuerpo
    const s = P[i - PA_COL], dx = q.x - s.x, dy = q.y - s.y, dz = q.z - s.z;
    const d = Math.hypot(dx, dy, dz) || 1, L = Math.hypot(q.hx - s.hx, q.hy - s.hy, q.hz - s.hz);
    q.x = s.x + dx / d * L; q.y = s.y + dy / d * L; q.z = s.z + dz / d * L;
    const r = Math.hypot(q.x, q.z), min = 3.2;
    if(r < min && r > 0.01){ q.x *= min / r; q.z *= min / r; }
    if(q.y < 0.5) q.y = 0.5;
  }
  P.forEach((q, i) => tela.pos.set([q.x, q.y, q.z], i * 3));
  tela.geo.attributes.position.needsUpdate = true;
  tela.geo.computeVertexNormals();
}

// ---------- Partículas (un solo objeto por parca, en coordenadas del mundo) ----------
function paParticulas(){
  const pos = new Float32Array(PA_N * 3).fill(-999), col = new Float32Array(PA_N * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({size: 2.2, vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false});
  const obj = new THREE.Points(geo, mat), c = new THREE.Color(), L = [];
  obj.frustumCulled = false;
  for(let i = 0; i < PA_N; i++) L.push({vida: 0});
  let sig = 0, antes = 0;
  const S = {fin: false, emitir(n, x, y, z, color, disp, vy, grav, vida){
    c.set(color);
    for(let k = 0; k < n; k++){
      const i = sig++ % PA_N;
      L[i] = {x: x + rnd(-disp, disp) * 0.4, y: y + rnd(-1, 1), z: z + rnd(-disp, disp) * 0.4,
        vx: rnd(-disp, disp), vy: vy * rnd(0.5, 1.4), vz: rnd(-disp, disp), grav, vida: vida * rnd(0.6, 1.2)};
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
      q.y = Math.max(0.5, q.y + q.vy * dt);
      pos.set([q.x, q.y, q.z], i * 3);
    });
    geo.attributes.position.needsUpdate = true;
    if(S.fin && !vivas){ const f = fx.find(w => w.mesh === o); if(f){ f.t = 0; o.visible = false; geo.dispose(); mat.dispose(); } }
  });
  return S;
}

function paBuild(){
  const root = new THREE.Group(), cuerpo = paNodo(root, 0, 0, 0), HUESO = 0xd9d0b6, NEGRO = 0x121116;
  const tela = paTela(); cuerpo.add(tela.malla);
  const torso = paNodo(cuerpo, 0, 20, 0);
  for(let i = 0; i < 7; i++) paElipse(torso, HUESO, 0, i * 1.4 - 4, -0.4, 0.75, 0.55, 0.75);
  for(let i = 0; i < 4; i++){
    const r = 2 + (i % 3) * 0.35;
    const c = paPieza(torso, paG('arco' + r, () => new THREE.TorusGeometry(r, 0.3, 4, 12, Math.PI * 1.7)), HUESO, 0, 1 + i * 1.5, 0.2);
    c.rotation.set(Math.PI / 2, 0, Math.PI * 0.65);
  }
  paElipse(torso, NEGRO, 0, 7.6, -0.6, 6, 2.6, 3.4);                         // hombros de la túnica
  const cabeza = paNodo(torso, 0, 9.5, 0.4);
  paElipse(cabeza, HUESO, 0, 3.4, 0.6, 2.7, 2.9, 2.6);
  paElipse(cabeza, HUESO, 0, 1.4, 1.5, 1.8, 1.1, 1.7);
  for(const s of [-1, 1]){
    paElipse(cabeza, 0x060407, s * 1.05, 3.5, 2.85, 0.85, 0.8, 0.45);
    paElipse(cabeza, 0xff2430, s * 1.05, 3.45, 3.2, 0.34, 0.34, 0.25, 0xff1020);
  }
  paPieza(cabeza, paG('nariz', () => new THREE.ConeGeometry(0.4, 0.9, 3)), 0x060407, 0, 2.4, 3.15);
  for(let i = -2; i <= 2; i++) paPieza(cabeza, paCil(0.18, 0.12, 0.8), HUESO, i * 0.55, 0.65, 2.75);
  // capucha: cúpula abierta al frente, con pico hacia atrás
  paPieza(cabeza, paG('capucha', () => new THREE.SphereGeometry(4.4, 12, 9, Math.PI * 0.8, Math.PI * 1.4, 0, Math.PI * 0.78)), NEGRO, 0, 3.6, 0).scale.set(1, 1.12, 1.08);
  paPieza(cabeza, paG('pico', () => new THREE.ConeGeometry(2.6, 5.5, 8, 1, true)), NEGRO, 0, 6, -4).rotation.x = -1.9;
  const brazos = [];
  for(const s of [-1, 1]){
    const hombro = paNodo(torso, s * 5.2, 6.8, 0);
    paPieza(hombro, paCil(0.55, 0.45, 7), HUESO, 0, -3.5, 0);
    paPieza(hombro, paG('manga1', () => new THREE.CylinderGeometry(1.9, 2.3, 7, 9, 1, true)), NEGRO, 0, -3.2, 0);
    const codo = paNodo(hombro, 0, -7, 0);
    paPieza(codo, paCil(0.45, 0.35, 6.5), HUESO, 0, -3.2, 0);
    paPieza(codo, paG('manga2', () => new THREE.CylinderGeometry(1.7, 3.1, 5, 9, 1, true)), NEGRO, 0, -2.2, 0);
    paElipse(codo, HUESO, 0, -7, 0, 0.9, 1, 0.7);
    for(let i = -1; i <= 1; i++) paPieza(codo, paCil(0.22, 0.08, 2), HUESO, i * 0.55, -8.2, 0.5).rotation.x = -0.6;
    brazos.push({hombro, codo});
  }
  // guadaña larga (se mueve con su propio pivote junto a la mano derecha)
  const guadana = paNodo(cuerpo, 8, 19, 5);
  paPieza(guadana, paCil(0.55, 0.65, 40), 0x3b2618, 0, 3, 0);
  for(const y of [-5, 3, 21]) paPieza(guadana, paCil(0.85, 0.85, 1.2), 0x55555e, 0, y, 0);
  const hoja = paG('hoja', () => {
    const f = new THREE.Shape();
    f.moveTo(0, 1.4); f.quadraticCurveTo(-11, 5, -19, -6);
    f.quadraticCurveTo(-10, -0.5, 0, -2); f.lineTo(0, 1.4);
    return new THREE.ExtrudeGeometry(f, {depth: 0.45, bevelEnabled: false, curveSegments: 9});
  });
  paPieza(guadana, hoja, 0xaeb4bf, 0, 22, -0.2, 0x15171c);
  for(const [x, y, sx, sy] of [[-16.5, 18.2, 1.6, 0.9], [-12.5, 21, 2.4, 0.7], [-7, 22, 1.8, 1], [-17.8, 16.6, 0.8, 1.4], [-3, 21, 1, 1.6]])
    paElipse(guadana, 0x8c0712, x, y, 0, sx, sy, 0.45, 0x2a0003);
  const punta = paNodo(guadana, -18, 16.5, 0);
  root.userData = {h: 40, cuerpo, torso, cabeza, brazos, guadana, punta, tela};
  return root;
}

// ---------- Muerte: se hunde con la guadaña en alto ----------
function paMorir(e){
  const ud = e.mesh.userData, g = ud.guadana, [bi, bd] = ud.brazos, P = e.fx, x = e.x, z = e.z;
  const resto = new THREE.Group();
  resto.position.set(x, 0, z); resto.rotation.y = e.rot || 0;
  resto.add(ud.cuerpo);                              // sale del modelo antes de que el juego lo borre
  let antes = 0, fin = false;
  ring(x, z, 55, 0x7b3fd0);
  addFx(resto, PA_HUNDIR, (o, p) => {
    const t = p * PA_HUNDIR, dt = Math.min(0.033, t - antes); antes = t;
    const k = Math.min(1, dt * 9);
    g.position.x += (6 - g.position.x) * k; g.position.y += (30 - g.position.y) * k; g.position.z += (4 - g.position.z) * k;
    g.rotation.x -= g.rotation.x * k; g.rotation.y -= g.rotation.y * k; g.rotation.z += (-0.15 - g.rotation.z) * k;
    bd.hombro.rotation.set(-2.3, 0, 0.2); bd.codo.rotation.x = -0.5;
    bi.hombro.rotation.set(-2, 0, -0.6);
    ud.cabeza.rotation.x += (-0.6 - ud.cabeza.rotation.x) * k;
    ud.cuerpo.position.y = -46 * paS((t - 0.6) / (PA_HUNDIR - 0.6));
    ud.cuerpo.position.x = Math.sin(t * 35) * 0.5;
    paMoverTela(ud.tela, dt, t, 0, 0);
    if(Math.random() < dt * 40) P.emitir(4, x, 2, z, Math.random() < 0.5 ? 0x9d5cff : 0x2a2630, 16, 35, -6, 1.5);
    if(p >= 1 && !fin){ fin = true; o.visible = false; P.fin = true; ud.tela.geo.dispose(); }
  });
}

// ---------- Registro: solo 2 mensajes ----------
function paFiltrarLog(){
  if(window.paLogListo) return;
  window.paLogListo = true;
  const original = window.log;
  window.log = t => {
    if(/Apareció.*Parca/.test(t)) return original('⚰️ ¡La parca aparece en la arena!');
    if(/derrotó a Parca!/.test(t)) return original('⚰️ La muerte ha sido vencida...');
    original(t);
  };
}

// poses de la guadaña: [x, y, z, rotX, rotY, rotZ]  (preparación → golpe)
const PA_REPOSO = [8, 19, 5, 0.05, 0, -0.12];
const PA_ATAQUES = [
  [[12, 20, 0, 0, 0.6, -1.5], [-8, 18, 9, 0, -2.4, -1.4]],       // siega horizontal
  [[5, 27, -3, -0.9, -1.55, 0], [3, 18, 10, 1.9, -1.55, 0]],     // ejecución desde arriba
  [[9, 20, 3, 0, 0, -1.45], [9, 20, 3, 0, 0, -1.6]],             // torbellino (gira el cuerpo)
  [[9, 12, -4, 2.2, -1.55, 0], [6, 27, 8, -0.4, -1.55, 0]]       // gancho ascendente
];

window.ENTIDADES.parca = {
  nombre: 'Parca',
  alias: ['parca', 'la parca', 'muerte', 'la muerte', 'grim reaper', 'reaper', 'segador'],
  descripcion: 'la muerte con su guadaña',
  tipo: 'unidad', count: 1, spawnPadding: 42,
  hp: 2200, dmg: 110, rate: 1, rng: 14, spd: 38, r: 10,
  build: paBuild,

  init(e){
    paFiltrarLog();
    e.te = 0; e.an = 1; e.golpes = 0; e.atkPrev = 0;
    e.lx = e.x; e.lz = e.z; e.lr = e.rot || 0;
    e.mesh.userData.cuerpo.position.y = -42;
    e.fx = paParticulas();
    e.fx.emitir(90, e.x, 1, e.z, 0x3a2b20, 30, 30, 60, 1.4);
    e.fx.emitir(70, e.x, 2, e.z, 0x7b3fd0, 14, 28, -4, 1.6);
    ring(e.x, e.z, 45, 0x7b3fd0);
  },

  // El juego la elimina normalmente; la animación de muerte es solo un efecto,
  // así nunca puede quedarse trabada en la arena.
  onDestroy(e){
    if(e.hp <= 0) return paMorir(e);
    e.fx.fin = true;                               // reinicio de partida
    e.mesh.userData.tela.geo.dispose();
  },

  update(e, dt){
    dt = Math.min(dt, 0.05);
    const ud = e.mesh.userData, g = ud.guadana, [bi, bd] = ud.brazos, t = e.t;
    const vel = Math.hypot(e.x - e.lx, e.z - e.lz) / Math.max(dt, 0.001);
    let giro = Math.atan2(Math.sin((e.rot || 0) - e.lr), Math.cos((e.rot || 0) - e.lr)) / Math.max(dt, 0.001);
    e.lx = e.x; e.lz = e.z; e.lr = e.rot || 0; e.te += dt;

    if(e.atk > e.atkPrev + 0.02){ e.an = 0; e.ataque = e.golpes++ % PA_ATAQUES.length; e.golpeado = false; }
    e.atkPrev = e.atk;
    e.an = Math.min(1, e.an + dt / 0.6);

    let pose = PA_REPOSO, vueltas = 0, inclina = 0.08, k = Math.min(1, dt * 9);
    const sig = PA_ATAQUES[e.golpes % PA_ATAQUES.length];
    if(e.an < 1){
      const [a, b] = PA_ATAQUES[e.ataque], s = paS(e.an / 0.4), r = paS((e.an - 0.65) / 0.35);
      pose = a.map((v, i) => { const w = v + (b[i] - v) * s; return w + (PA_REPOSO[i] - w) * r; });
      if(e.ataque === 2) vueltas = paS(e.an / 0.75) * Math.PI * 2;
      inclina = e.ataque === 1 ? 0.5 * s * (1 - r) : 0.2;
      k = Math.min(1, dt * 30);
    } else if(!npc.dead && e.atk <= 0 && e.cd < 0.45 && Math.hypot(npc.x - e.x, npc.z - e.z) <= e.r + 36 + e.rng){
      pose = sig[0]; inclina = -0.18;               // aviso: toma impulso
    }
    const p = [g.position.x, g.position.y, g.position.z, g.rotation.x, g.rotation.y, g.rotation.z].map((v, i) => v + (pose[i] - v) * k);
    g.position.set(p[0], p[1], p[2]); g.rotation.set(p[3], p[4], p[5]);

    // los brazos acompañan a la guadaña
    const alto = clamp((p[1] - 19) / 10, -0.6, 1.2), lado = (p[0] - 8) * 0.05;
    bd.hombro.rotation.set(-0.8 - alto * 1.4, 0, 0.25 + lado); bd.codo.rotation.x = -0.9;
    bi.hombro.rotation.set(e.an < 1 ? -1.1 - alto : -0.2 + Math.sin(t * 2) * 0.1, 0, e.an < 1 ? 0.35 : -0.3);
    bi.codo.rotation.x = -0.6;
    ud.torso.rotation.x += (inclina - ud.torso.rotation.x) * k;
    ud.torso.rotation.y += (clamp(p[0] - 8, -10, 6) * -0.04 - ud.torso.rotation.y) * k;
    ud.cabeza.rotation.set(0.1 + Math.sin(t * 1.4) * 0.07, Math.sin(t * 0.7) * 0.25, Math.sin(t * 1.1) * 0.08);
    ud.cuerpo.rotation.y = vueltas;

    let y = Math.sin(t * 2.2) * 1.1 + 1;             // flota
    if(e.te < PA_SUBIR) y = -42 * (1 - paS(e.te / PA_SUBIR));
    ud.cuerpo.position.y = y - (e.atk > 0 ? 5 : 0);
    if(e.an < 1) giro += vueltas ? 7 : 0;
    paMoverTela(ud.tela, Math.min(dt, 0.033), t, clamp(vel / 38, 0, 1), clamp(giro, -7, 7));

    // partículas: almas, sangre que gotea, estela del filo
    e.mesh.position.x = e.x; e.mesh.position.z = e.z; e.mesh.rotation.y = e.rot || 0;
    e.mesh.updateMatrixWorld(true);
    const tip = ud.punta.getWorldPosition(new THREE.Vector3()), P = e.fx;
    if(Math.random() < dt * 22) P.emitir(1, e.x + rnd(-9, 9), 2, e.z + rnd(-9, 9), 0x7b3fd0, 2, 8, -2, 1.5);
    if(Math.random() < dt * 16) P.emitir(1, e.x + rnd(-8, 8), 1, e.z + rnd(-8, 8), 0x2a2630, 3, 4, 0, 1.2);
    if(Math.random() < dt * 7) P.emitir(1, tip.x, tip.y, tip.z, 0xa30d18, 0.3, 0, 60, 1);
    if(e.an < 0.75){
      P.emitir(5, tip.x, tip.y, tip.z, e.ataque === 2 ? 0x9d5cff : 0xd0182a, 3, 2, 8, 0.45);
      if(e.an > 0.35 && !e.golpeado){
        e.golpeado = true;
        P.emitir(35, npc.x, 24, npc.z, 0xc0101c, 28, 24, 80, 0.8);
        P.emitir(15, npc.x, 24, npc.z, 0x9d5cff, 16, 20, -5, 0.9);
        shake = Math.max(shake, 0.22);
        if(e.ataque === 2) ring(e.x, e.z, 45, 0x9d5cff);
      }
    }
    e.spd = this.spd;
  },

  info(e){ return 'viene por ti'; }
};
