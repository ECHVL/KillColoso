// =====================================================================
//  ENTIDAD: CUCARACHA (cucaracha.js) — categoría insectos
//  Emerge lejos del Coloso, abre las alas, vuela hasta él, aterriza y
//  ataca con mordida y golpe de patas. Al morir patalea boca arriba.
// =====================================================================
const CUC = {
  hp: 1500,
  danio: 60,            // daño por golpe
  intervalo: 1,         // un golpe por segundo
  caminar: 34,          // velocidad en el suelo
  volar: 85,            // velocidad en el aire
  alturaVuelo: 70,
  distancia: 58,        // distancia al Coloso para atacar
  emerger: 1.6,         // segundos de cada fase
  abrirAlas: 0.7,
  aterrizar: 0.7,
  patalear: 2,
  hundirse: 1.3,
  aleteo: 78,           // velocidad de las alas
  paso: 0.16,           // segundos por paso
  tamano: 1             // 1 = unas 60 unidades de largo
};

window.ENTIDADES = window.ENTIDADES || {};

const CUC_CACHE = {};
const cucS = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const cucV = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const cucMat = () => CUC_CACHE.mat || (CUC_CACHE.mat = new THREE.MeshPhongMaterial({
  vertexColors: true, shininess: 75, specular: 0x8a5a48, side: THREE.DoubleSide}));

// ---------- Geometría ----------
function cucPintar(geo, hex){
  const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for(let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}
function cucUnir(lista){
  const pos = [], nor = [], col = [];
  lista.forEach(g => {
    const n = g.index ? g.toNonIndexed() : g;
    pos.push(...n.attributes.position.array); nor.push(...n.attributes.normal.array); col.push(...n.attributes.color.array);
  });
  const r = new THREE.BufferGeometry();
  r.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  r.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  r.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return r;
}
// superficie curva suave con color por vértice
function cucSuperficie(nu, nv, punto, color){
  const pos = [], col = [], idx = [], c = new THREE.Color();
  for(let i = 0; i <= nu; i++) for(let j = 0; j <= nv; j++){
    const u = i / nu, v = j / nv;
    pos.push(...punto(u, v)); color(u, v, c); col.push(c.r, c.g, c.b);
    if(i < nu && j < nv){ const a = i * (nv + 1) + j, b = a + nv + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const cucMez = (c, a, b, t) => c.set(a).lerp(new THREE.Color(b), clamp(t, 0, 1));
function cucBola(col, sx, sy, sz, x, y, z){
  const g = new THREE.SphereGeometry(1, 16, 12); g.scale(sx, sy, sz); g.translate(x, y, z);
  return cucPintar(g, col);
}
// segmento de pata o antena: va de y=0 a y=1, con púas opcionales
function cucSegmento(r0, r1, largo, col, puas){
  const g = new THREE.CylinderGeometry(r1, r0, 1, 7); g.translate(0, 0.5, 0);
  const partes = [cucPintar(g, col), cucBola(col, r0 * 1.15, r0 * 1.15 / largo, r0 * 1.15, 0, 0, 0)];
  for(let i = 0; i < puas; i++){
    const lado = i % 2 ? 1 : -1, p = new THREE.ConeGeometry(0.34, 2.6, 4);
    p.translate(0, 1.3, 0); p.rotateZ(-lado * 0.95); p.scale(1, 1 / largo, 1);
    p.translate(lado * r0 * 0.6, (i + 1) / (puas + 1), 0);
    partes.push(cucPintar(p, 0x4a0d04));
  }
  return cucUnir(partes);
}
function cucMalla(padre, geo, mat){
  const m = new THREE.Mesh(geo, mat || cucMat()); m.castShadow = true; padre.add(m); return m;
}
const cucEje = new THREE.Vector3(0, 1, 0);
function cucEntre(m, a, b){
  const d = b.clone().sub(a), l = d.length();
  m.position.copy(a); m.scale.set(1, l, 1); m.quaternion.setFromUnitVectors(cucEje, d.divideScalar(l || 1));
}

// ala dura (tégmina): u = de los hombros a la punta, v = del centro al borde
function cucTegmina(lado){
  const ancho = u => 12.8 * Math.pow(Math.sin(Math.PI * (0.16 + u * 0.8)), 0.75) * (1 - Math.pow(u, 6) * 0.45);
  const alto = u => 6.2 * Math.sin(Math.PI * (0.22 + u * 0.7)) + 0.6;
  const g = cucSuperficie(36, 30, (u, v) => {
    const vena = Math.sin(v * 44 + u * 5) * 0.13 * v;
    return [lado * (0.15 + v * ancho(u)), alto(u) * Math.sqrt(1 - v * v * 0.9) + vena + (lado > 0 ? 0.12 : 0), -u * 42];
  }, (u, v, c) => {
    cucMez(c, 0x210403, 0x8c1606, cucS((v - 0.25) / 0.6) + cucS((u - 0.55) / 0.5) * 0.6);
    const vena = Math.pow(Math.abs(Math.sin(v * 44 + u * 5)), 6) * cucS(u * 3);
    c.lerp(new THREE.Color(0xc9451a), vena * 0.4);
    if(u > 0.86) c.lerp(new THREE.Color(0xe0700f), (u - 0.86) / 0.14);
    if(v > 0.93) c.lerp(new THREE.Color(0xd93208), 0.8);
  });
  return g;
}
// ala membranosa para volar (translúcida)
function cucMembrana(lado){
  const mat = new THREE.MeshPhongMaterial({vertexColors: true, transparent: true, opacity: 0.5, shininess: 90,
    specular: 0xffe0b0, side: THREE.DoubleSide, depthWrite: false});
  const g = cucSuperficie(22, 18, (u, v) => {
    const largo = 46 * Math.sqrt(Math.max(0.02, 1 - Math.pow(u * 2 - 1.05, 2) * 0.6));
    return [lado * u * 44, Math.sin(v * 14) * 0.5 * u, 5 - v * largo * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(0.92, u * 0.85 + 0.08)))];
  }, (u, v, c) => {
    cucMez(c, 0xd98b45, 0xf4d9a8, u);
    if(Math.pow(Math.abs(Math.sin((v * 9 + u * 2) * Math.PI)), 12) > 0.4 || v < 0.05) c.set(0x7a2a0c);
  });
  return {g, mat};
}

function cucConstruir(){
  const raiz = new THREE.Group();
  const vuelo = new THREE.Group(), volteo = new THREE.Group(), cuerpo = new THREE.Group();
  raiz.add(vuelo); vuelo.add(volteo); volteo.add(cuerpo);
  volteo.position.y = 9; cuerpo.position.y = -9;

  // abdomen con anillos
  cucMalla(cuerpo, cucSuperficie(40, 22, (u, v) => {
    const a = v * Math.PI * 2, s = Math.pow(Math.sin(Math.PI * (0.06 + u * 0.9)), 0.6);
    const anillo = 1 + Math.pow(Math.abs(Math.sin(u * 22)), 0.4) * 0.07;
    return [Math.cos(a) * 11.6 * s * anillo, 8 + Math.sin(a) * 4.6 * s * anillo, -27 + u * 40];
  }, (u, v, c) => cucMez(c, 0x5c0d04, 0xd96a10, Math.pow(Math.abs(Math.sin(u * 22)), 8) * 0.7 + (1 - u) * 0.35)));

  // escudo (pronoto): centro rojo brillante, manchas naranjas y borde negro
  cucMalla(cuerpo, cucSuperficie(28, 32, (u, v) => {
    const x = v * 2 - 1, z = u * 2 - 1, w = 12 * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(z), 2.6) * 0.86));
    return [x * w, 9.5 + 7.6 * Math.sqrt(Math.max(0, 1 - x * x)) * (1 - z * z * 0.38), 9 + u * 15];
  }, (u, v, c) => {
    const x = Math.abs(v * 2 - 1);
    cucMez(c, 0xb3240a, 0x470603, x * 0.9);
    const mancha = Math.exp(-Math.pow((x - 0.55) / 0.17, 2) - Math.pow((u - 0.28) / 0.22, 2));
    c.lerp(new THREE.Color(0xffa51a), clamp(mancha * 1.3, 0, 1));
    c.lerp(new THREE.Color(0xd9705a), Math.exp(-Math.pow(x / 0.2, 2) - Math.pow((u - 0.5) / 0.22, 2)) * 0.75);
    if(u < 0.09 || u > 0.94 || x > 0.9) c.set(0x160202);
  }));

  // cabeza con ojos, palpos y mandíbulas
  const cabeza = new THREE.Group(); cabeza.position.set(0, 9.5, 23); cuerpo.add(cabeza);
  cucMalla(cabeza, cucUnir([cucBola(0x3a0603, 6, 4.4, 4.6, 0, 0.6, 1.8),
    cucBola(0x090202, 2, 2.4, 2.2, -4.6, 1.8, 3), cucBola(0x090202, 2, 2.4, 2.2, 4.6, 1.8, 3),
    cucBola(0x8c3a0c, 2.8, 1.4, 1.8, 0, -1.6, 5)]));
  const mandibulas = [-1, 1].map(s => {
    const m = new THREE.Group(); m.position.set(s * 2, -2.2, 5); cabeza.add(m);
    const g = new THREE.ConeGeometry(0.9, 3.8, 6); g.rotateX(Math.PI / 2); g.translate(-s * 0.4, 0, 1.6);
    cucMalla(m, cucPintar(g, 0x1a0402)); return m;
  });
  const palpos = [-1, 1].map(s => [0, 1].map(() => cucMalla(cuerpo, cucSegmento(0.5, 0.35, 4, 0xb0420c, 0))));

  const antenas = [-1, 1].map(s => ({s, seg: Array.from({length: 18}, (_, i) =>
    cucMalla(cuerpo, cucSegmento(0.55 - i * 0.022, 0.55 - (i + 1) * 0.022, 3.2, i % 2 ? 0x5a1004 : 0x8a2408, 0)))}));

  // 6 patas: cadera, reposo del pie y longitudes (fémur, tibia)
  const patas = [];
  [[14, [20, 31], 10, 13], [5, [28, 2], 12.5, 15], [-6, [23, -32], 15, 21]].forEach((d, fila) => {
    for(const s of [-1, 1]){
      const [z, rep, l1, l2] = d;
      patas.push({s, fila, l1, l2,
        cadera: cucV(s * 7.5, 6.5, z), reposo: cucV(s * rep[0], 0.6, rep[1]),
        grupo: (fila + (s > 0 ? 1 : 0)) % 2,                       // marcha en trípode
        femur: cucMalla(cuerpo, cucSegmento(1.9, 1.15, l1, 0x9c1f08, 2)),
        tibia: cucMalla(cuerpo, cucSegmento(1.15, 0.7, l2, 0x7a1606, 7)),
        tarso: cucMalla(cuerpo, cucSegmento(0.65, 0.35, 5, 0xc2520c, 3)),
        pie: cucV(), mundo: cucV(), de: cucV(), p: 1});
    }
  });

  // cercos de la cola
  for(const s of [-1, 1]){
    const m = cucMalla(cuerpo, cucSegmento(1.3, 0.15, 11, 0xb3330a, 6));
    cucEntre(m, cucV(s * 6, 7, -25), cucV(s * 15, 5, -33));
  }

  const tegminas = [-1, 1].map(s => {
    const g = new THREE.Group(); g.position.set(s * 0.2, 10.2, 11); cuerpo.add(g);
    cucMalla(g, cucTegmina(s)); g.userData.s = s; return g;
  });
  const alas = [-1, 1].map(s => {
    const a = cucMembrana(s), g = new THREE.Group(); g.position.set(s * 3, 12.5, 6); cuerpo.add(g);
    const eco = a.mat.clone(); eco.opacity = 0.18;          // estela del aleteo
    const ala = new THREE.Mesh(a.g, a.mat), sombra = new THREE.Mesh(a.g, eco);
    g.add(ala, sombra); g.visible = false;
    return {s, g, sombra, geo: a.g, mats: [a.mat, eco]};
  });

  raiz.scale.setScalar(CUC.tamano);
  raiz.userData = {h: 20, vuelo, volteo, cuerpo, cabeza, mandibulas, palpos, antenas, patas, tegminas, alas};
  return raiz;
}

// ---------- Partículas (en coordenadas del mundo) ----------
function cucParticulas(n){
  if(!CUC_CACHE.punto){
    const d = new Uint8Array(32 * 32 * 4);
    for(let y = 0; y < 32; y++) for(let x = 0; x < 32; x++)
      d.set([255, 255, 255, 255 * clamp((1 - Math.hypot(x - 15.5, y - 15.5) / 15.5) * 2.2, 0, 1)], (y * 32 + x) * 4);
    CUC_CACHE.punto = new THREE.DataTexture(d, 32, 32, THREE.RGBAFormat); CUC_CACHE.punto.needsUpdate = true;
  }
  const geo = new THREE.BufferGeometry(), pos = new Float32Array(n * 3).fill(-999), col = new Float32Array(n * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({size: 3.2, map: CUC_CACHE.punto, vertexColors: true, transparent: true, alphaTest: 0.1, depthWrite: false});
  const p = new THREE.Points(geo, mat); p.frustumCulled = false;
  return {p, geo, mat, pos, col, i: 0, d: Array.from({length: n}, () => ({vida: 0}))};
}
function cucSoltar(s, n, x, y, z, color, abre, sube, grav = 90){
  const c = new THREE.Color(color);
  for(let k = 0; k < n; k++){
    const i = s.i = (s.i + 1) % s.d.length, a = rnd(0, 6.28), v = rnd(0.2, 1) * abre, tono = rnd(0.75, 1.15);
    s.d[i] = {vida: rnd(0.35, 1), vx: Math.cos(a) * v, vy: rnd(0.3, 1) * sube, vz: Math.sin(a) * v, grav};
    s.pos.set([x + rnd(-2, 2), y, z + rnd(-2, 2)], i * 3);
    s.col.set([c.r * tono, c.g * tono, c.b * tono], i * 3);
  }
  s.geo.attributes.color.needsUpdate = true;
}
function cucMoverParticulas(s, dt){
  s.d.forEach((q, i) => {
    if(q.vida <= 0) return;
    const k = i * 3; q.vida -= dt; q.vy -= q.grav * dt;
    s.pos[k] += q.vx * dt; s.pos[k + 1] = Math.max(0.6, s.pos[k + 1] + q.vy * dt); s.pos[k + 2] += q.vz * dt;
    if(q.vida <= 0) s.pos[k + 1] = -999;
  });
  s.geo.attributes.position.needsUpdate = true;
}

// ---------- Patas con cinemática inversa ----------
function cucPata(l, pie){
  const ankle = pie.clone(); ankle.x -= l.s * 3; ankle.y += 1.4;
  const d = ankle.clone().sub(l.cadera);
  const dist = clamp(d.length(), Math.abs(l.l2 - l.l1) + 0.5, l.l1 + l.l2 - 0.2);
  d.normalize();
  const a = (l.l1 * l.l1 - l.l2 * l.l2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, l.l1 * l.l1 - a * a));
  const polo = cucV(l.s * 0.35, 1, 0);                              // la rodilla sube
  polo.addScaledVector(d, -polo.dot(d)).normalize();
  const rodilla = l.cadera.clone().addScaledVector(d, a).addScaledVector(polo, h);
  const fin = l.cadera.clone().addScaledVector(d, dist);
  cucEntre(l.femur, l.cadera, rodilla);
  cucEntre(l.tibia, rodilla, fin);
  cucEntre(l.tarso, fin, pie);
}

// marcha: los pies quedan plantados en el mundo y avanzan en trípodes alternos
function cucAndar(e, f, ud, dt){
  const c = Math.cos(e.rot), s = Math.sin(e.rot), k = CUC.tamano;
  const aMundo = v => cucV(e.x + (v.x * c + v.z * s) * k, v.y, e.z + (-v.x * s + v.z * c) * k);
  const enAire = g => ud.patas.some(l => l.grupo === g && l.p < 1);
  for(const l of ud.patas){
    const casa = aMundo(l.reposo);
    if(l.p >= 1 && Math.hypot(casa.x - l.mundo.x, casa.z - l.mundo.z) > 6 && !enAire(1 - l.grupo)){
      l.p = 0; l.de.copy(l.mundo);
    }
    let alto = 0;
    if(l.p < 1){
      l.p = Math.min(1, l.p + dt / CUC.paso);
      const meta = casa.clone();
      meta.x += f.vx * CUC.paso; meta.z += f.vz * CUC.paso;
      l.mundo.lerpVectors(l.de, meta, cucS(l.p));
      alto = Math.sin(l.p * Math.PI) * 4.5;
      if(l.p >= 1 && l.fila === 2) cucSoltar(f.part, 3, l.mundo.x, 1, l.mundo.z, 0x8f7a52, 10, 12);
    }
    const dx = (l.mundo.x - e.x) / k, dz = (l.mundo.z - e.z) / k;
    l.pie.set(dx * c - dz * s, 0.6 + alto, dx * s + dz * c);
  }
}
function cucPlantar(e, ud){
  const c = Math.cos(e.rot), s = Math.sin(e.rot), k = CUC.tamano;
  ud.patas.forEach(l => {
    const v = l.reposo; l.p = 1;
    l.mundo.set(e.x + (v.x * c + v.z * s) * k, v.y, e.z + (-v.x * s + v.z * c) * k);
  });
}

// antenas y palpos: siempre vivos
function cucApendices(ud, t, atras, agitado){
  ud.antenas.forEach(({s, seg}) => {
    const p = cucV(s * 3.2, 12.5, 27);
    seg.forEach((m, i) => {
      const u = i / seg.length;
      const ola = Math.sin(t * (2.1 + agitado * 9) + s * 1.7 - i * 0.28) * (0.25 + agitado * 0.3) * u;
      const giro = s * (0.34 + u * 0.25) + ola + s * atras * u * 2;
      const sube = 0.75 - u * 1.25 + Math.sin(t * 3 + s - i * 0.2) * 0.2 * u;
      const dir = cucV(Math.sin(giro) * Math.cos(sube), Math.sin(sube), Math.cos(giro) * Math.cos(sube));
      const q = p.clone().addScaledVector(dir, 3.2);
      q.y = Math.max(q.y, 1);
      cucEntre(m, p, q); p.copy(q);
    });
  });
  ud.palpos.forEach((par, i) => {
    const s = i ? 1 : -1, w = Math.sin(t * 7 + i * 2);
    const a = cucV(s * 2.5, 7.5, 28), b = cucV(s * 4.5, 6 + w, 31), c = cucV(s * 3.5, 3 + w * 1.4, 32.5);
    cucEntre(par[0], a, b); cucEntre(par[1], b, c);
  });
}

// abierto: 0 = alas guardadas, 1 = desplegadas; bate = intensidad del aleteo
function cucAlas(ud, t, abierto, bate){
  const golpe = Math.sin(t * CUC.aleteo);
  ud.tegminas.forEach(g => {
    const s = g.userData.s;
    g.rotation.set(abierto * 0.3, -s * abierto * 0.85, s * (abierto * 0.55 + golpe * 0.09 * bate));
  });
  ud.alas.forEach(a => {
    a.g.visible = abierto > 0.05;
    a.g.scale.setScalar(0.2 + abierto * 0.8);
    a.g.rotation.set(Math.cos(t * CUC.aleteo) * 0.22 * bate, -a.s * (1 - abierto) * 1.4, a.s * (0.2 + golpe * 0.75 * bate));
    a.sombra.visible = bate > 0.5;
    a.sombra.rotation.z = -a.s * Math.cos(t * CUC.aleteo) * 0.55;
  });
}

function cucPuntoLejano(){
  const m = A - 45;
  const lejos = [[-m, -m], [m, -m], [-m, m], [m, m], [0, -m], [0, m], [-m, 0], [m, 0]]
    .map(([x, z]) => ({x, z, d: Math.hypot(x - npc.x, z - npc.z)}))
    .sort((a, b) => b.d - a.d);
  return lejos[Math.floor(Math.random() * 3)];
}

window.ENTIDADES.cucaracha = {
  nombre: 'Cucaracha',
  alias: ['cucaracha', 'cucarachas', 'cucaracha gigante', 'cockroach'],
  descripcion: 'cucaracha gigante que vuela hasta el Coloso y lo ataca (60 de daño por segundo, 1500 de vida)',
  tipo: 'unidad',
  movimientoPropio: true,
  hp: CUC.hp, dmg: CUC.danio, rate: CUC.intervalo, rng: 8, spd: CUC.caminar, r: 20,
  spawnPadding: 35,

  build: cucConstruir,

  init(e){
    e.dmg = 0;                                   // el daño lo aplica esta entidad, en el momento del golpe
    e.invulnerable = true; e.ignoradoPorColoso = true;
    const q = cucPuntoLejano();
    e.x = q.x; e.z = q.z; e.rot = Math.atan2(npc.x - e.x, npc.z - e.z);
    const part = cucParticulas(420); scene.add(part.p);
    e.cuc = {estado: 'emerge', te: 0, part, reloj: 0, golpes: 0, vx: 0, vz: 0, emite: 0};
    e.mesh.position.set(e.x, 0, e.z); e.mesh.rotation.y = e.rot;
    e.mesh.userData.vuelo.position.y = -30;
    cucPlantar(e, e.mesh.userData);
    ring(e.x, e.z, 45, 0x8a6a40);
  },

  update(e, dt){
    const f = e.cuc, ud = e.mesh.userData, vuelo = ud.vuelo;
    dt = Math.min(dt, 0.05);
    f.te += dt;
    const t = e.t, px = e.x, pz = e.z;
    const protegida = f.estado !== 'suelo';
    e.invulnerable = protegida; e.ignoradoPorColoso = protegida;

    const mirar = (a, rap) => { e.rot += Math.atan2(Math.sin(a - e.rot), Math.cos(a - e.rot)) * Math.min(1, dt * rap); };
    const alNpc = () => Math.atan2(npc.x - e.x, npc.z - e.z);
    let abierto = 0, bate = 0, atras = 0, agitado = 0, cabeceo = 0, adelante = 0, mordida = 0.12, patasListas = false;

    if(f.estado === 'emerge'){
      const p = cucS(f.te / CUC.emerger);
      vuelo.position.y = -30 * (1 - p);
      vuelo.position.x = Math.sin(t * 34) * 1.2 * (1 - p);
      vuelo.rotation.x = -0.35 * Math.sin(p * Math.PI);
      agitado = 0.6;
      if(p < 0.95){
        cucSoltar(f.part, 3, e.x + rnd(-16, 16), 1, e.z + rnd(-24, 24), 0x7a5c36, 30, 55);
        cucSoltar(f.part, 1, e.x + rnd(-18, 18), 1, e.z + rnd(-26, 26), 0x4d6b35, 20, 35);
      }
      if(f.te >= CUC.emerger){ f.estado = 'abre'; f.te = 0; vuelo.position.x = 0; }
    } else if(f.estado === 'abre'){
      abierto = cucS(f.te / (CUC.abrirAlas * 0.7));
      bate = cucS((f.te - CUC.abrirAlas * 0.45) / (CUC.abrirAlas * 0.55));
      vuelo.rotation.x = -0.18 * abierto; vuelo.position.y = bate * 3;
      if(bate > 0.3) cucSoltar(f.part, 2, e.x, 2, e.z, 0xbfa77a, 55, 14, 30);
      if(f.te >= CUC.abrirAlas){ f.estado = 'vuela'; f.te = 0; f.ini = {x: e.x, z: e.z}; f.avance = 0; }
    } else if(f.estado === 'vuela'){
      // curva desde el origen hasta un punto junto al Coloso (aunque él se mueva)
      const dx = f.ini.x - npc.x, dz = f.ini.z - npc.z, d = Math.hypot(dx, dz) || 1;
      const fx = npc.x + dx / d * CUC.distancia, fz = npc.z + dz / d * CUC.distancia;
      const largo = Math.max(60, Math.hypot(fx - f.ini.x, fz - f.ini.z)), dur = Math.max(2, largo / CUC.volar);
      f.avance = Math.min(1, f.avance + dt / dur);
      const p = cucS(f.avance), curva = Math.sin(p * Math.PI) * 38;
      e.x = f.ini.x + (fx - f.ini.x) * p - dz / d * curva;
      e.z = f.ini.z + (fz - f.ini.z) * p + dx / d * curva;
      const arco = Math.pow(Math.sin(Math.PI * f.avance), 0.8);
      vuelo.position.y = 3 * (1 - f.avance) + arco * CUC.alturaVuelo + Math.sin(t * 9) * 2.4 * arco;
      const rumbo = f.avance < 0.85 ? Math.atan2(e.x - px, e.z - pz) : alNpc();
      const antes = e.rot; mirar(rumbo, 6);
      const giro = Math.atan2(Math.sin(e.rot - antes), Math.cos(e.rot - antes)) / (dt || 1);
      vuelo.rotation.z += (clamp(-giro * 0.4, -0.5, 0.5) + Math.sin(t * 5.3) * 0.07 - vuelo.rotation.z) * Math.min(1, dt * 6);
      vuelo.rotation.x = -Math.cos(Math.PI * f.avance) * 0.32 - cucS((f.avance - 0.75) / 0.25) * 0.4 + Math.sin(t * 11) * 0.03;
      abierto = 1; bate = 1; atras = arco;
      cucSoltar(f.part, 2, e.x + rnd(-14, 14), vuelo.position.y + 8, e.z + rnd(-14, 14), 0xf0dcb0, 12, 6, 12);
      if(f.avance >= 1){ f.estado = 'aterriza'; f.te = 0; cucPlantar(e, ud); cucSoltar(f.part, 70, e.x, 2, e.z, 0x9a8158, 65, 28); shake = Math.max(shake, 0.25); }
    } else if(f.estado === 'aterriza'){
      const p = cucS(f.te / CUC.aterrizar);
      abierto = 1 - cucS((f.te - 0.15) / (CUC.aterrizar - 0.15)); bate = 1 - cucS(f.te / (CUC.aterrizar * 0.6));
      vuelo.position.y = -Math.sin(Math.min(1, f.te * 4) * Math.PI) * 3;   // amortigua el peso
      vuelo.rotation.x *= 1 - Math.min(1, dt * 10); vuelo.rotation.z *= 1 - Math.min(1, dt * 10);
      mirar(alNpc(), 7);
      if(p >= 1){ f.estado = 'suelo'; f.te = 0; vuelo.rotation.set(0, 0, 0); cucPlantar(e, ud); }
    } else if(f.estado === 'suelo'){
      const d = Math.hypot(npc.x - e.x, npc.z - e.z) || 1;
      mirar(alNpc(), 6);
      const lejos = !npc.dead && d > CUC.distancia + 3;
      if(lejos){
        const paso = Math.min(CUC.caminar * dt, d - CUC.distancia);
        e.x += (npc.x - e.x) / d * paso; e.z += (npc.z - e.z) / d * paso;
        e.moving = true; f.reloj = 0; agitado = 0.3;
      } else if(!npc.dead){
        const antes = f.reloj / CUC.intervalo;
        f.reloj += dt;
        const u = f.reloj / CUC.intervalo, tipo = f.golpes % 2;      // 0 mordida, 1 golpe de patas
        const prep = cucS(u / 0.4) * (1 - cucS((u - 0.4) / 0.12));
        const ataque = cucS((u - 0.4) / 0.12) * (1 - cucS((u - 0.65) / 0.35));
        agitado = 0.4 + ataque * 0.6;
        if(tipo === 0){
          adelante = ataque * 7 - prep * 3; cabeceo = ataque * 0.14 - prep * 0.12;
          mordida = 0.12 + prep * 0.75 - ataque * 0.1;
        } else {
          cabeceo = -prep * 0.24 + ataque * 0.08; adelante = ataque * 3;
          patasListas = {prep, ataque};
        }
        if(antes < 0.52 && u >= 0.52){
          hurtNpc(CUC.danio);
          const gx = e.x + Math.sin(e.rot) * 38, gz = e.z + Math.cos(e.rot) * 38;
          cucSoltar(f.part, 22, gx, 12, gz, tipo ? 0xffc04a : 0xb7e03a, 40, 50);
        }
        if(u >= 1){ f.reloj -= CUC.intervalo; f.golpes++; }
      }
      vuelo.position.y = Math.sin(t * 2.6) * 0.5;
    } else {
      // ---------- muerte: se voltea, patalea y se hunde ----------
      const vuelta = cucS(f.te / 0.45), fin = cucS((f.te - 0.45 - CUC.patalear) / CUC.hundirse);
      ud.volteo.rotation.z = Math.PI * vuelta;
      vuelo.position.y = Math.sin(vuelta * Math.PI) * 18 - fin * 28;
      vuelo.position.x = Math.sin(t * 19) * 1.3 * vuelta * (1 - fin);
      const fuerza = 1 - cucS((f.te - 1.7) / 0.8);
      agitado = fuerza; mordida = 0.4 * fuerza;
      if(f.te - dt < 0.4 && f.te >= 0.4){ cucSoltar(f.part, 60, e.x, 3, e.z, 0x9a8158, 60, 30); shake = Math.max(shake, 0.3); }
      if(f.te > 0.45 && fuerza > 0.3) cucSoltar(f.part, 1, e.x + rnd(-22, 22), 2, e.z + rnd(-26, 26), 0x9a8158, 18, 25);
      if(fin > 0 && fin < 0.9) cucSoltar(f.part, 4, e.x + rnd(-14, 14), 1, e.z + rnd(-26, 26), 0x6e5232, 24, 38);
      if(f.te >= 0.45 + CUC.patalear + CUC.hundirse){ dropEnt(e); return; }
    }

    f.vx = (e.x - px) / (dt || 1); f.vz = (e.z - pz) / (dt || 1);

    // ---------- patas ----------
    if(f.estado === 'suelo'){
      cucAndar(e, f, ud, dt);
      ud.patas.forEach(l => {
        const pie = l.pie.clone();
        if(patasListas && l.fila === 0){                              // levanta y descarga las delanteras
          const {prep, ataque} = patasListas;
          pie.y += prep * 20 + ataque * 7; pie.z += ataque * 12 - prep * 2; pie.x -= l.s * ataque * 7;
        }
        cucPata(l, pie);
      });
    } else if(f.estado === 'muere'){
      const fuerza = 1 - cucS((f.te - 1.7) / 0.8);
      ud.patas.forEach((l, i) => {
        const w = t * (17 + i * 1.7) + i * 2.1;
        l.pie.set(l.reposo.x * (0.55 + (1 - fuerza) * -0.15) + Math.sin(w * 0.7) * 6 * fuerza,
          -7 - Math.sin(w) * 8 * fuerza, l.reposo.z * 0.75 + Math.cos(w) * 9 * fuerza);
        cucPata(l, l.pie);
      });
    } else {
      const aire = f.estado === 'vuela' ? Math.sin(Math.PI * f.avance) : 0;
      ud.patas.forEach((l, i) => {
        l.pie.copy(l.reposo);
        const w = t * 8 + i;
        l.pie.x *= 1 - aire * 0.3; l.pie.y += aire * (-3 + Math.sin(w) * 1.5);
        l.pie.z -= aire * (7 + l.fila * 3);                           // cuelgan hacia atrás
        if(f.estado === 'emerge') l.pie.z += Math.sin(t * 16 + i * 2) * 3.5;
        cucPata(l, l.pie);
      });
    }

    ud.cuerpo.position.z = adelante;
    ud.cuerpo.rotation.x = cabeceo;
    ud.cabeza.rotation.set(cabeceo * 0.8 + Math.sin(t * 3.4) * 0.04, Math.sin(t * 1.3) * 0.1, 0);
    ud.mandibulas.forEach((m, i) => m.rotation.y = (i ? 1 : -1) * (mordida + Math.sin(t * 9) * 0.05));
    cucApendices(ud, t, atras, agitado);
    cucAlas(ud, t, abierto, bate);
    cucMoverParticulas(f.part, dt);
    e.mesh.rotation.y = e.rot;
  },

  onBeforeKill(e){
    const f = e.cuc;
    if(!f) return false;
    if(f.estado !== 'muere'){
      f.estado = 'muere'; f.te = 0;
      e.invulnerable = true; e.ignoradoPorColoso = true;
      e.hp = 0; e.hpRespaldo = 0;
      if(e.lab) e.lab.visible = false;
      cucSoltar(f.part, 45, e.x, 14, e.z, 0xb7e03a, 60, 70);
      log('🪳 Cucaracha ha sido aplastada...');
    }
    return true;
  },

  onDestroy(e){
    const f = e.cuc, ud = e.mesh.userData;
    if(f){ scene.remove(f.part.p); f.part.geo.dispose(); f.part.mat.dispose(); e.cuc = null; }
    e.mesh.traverse(o => { if(o.isMesh) o.geometry.dispose(); });   // los materiales compartidos se conservan
    ud.alas.forEach(a => a.mats.forEach(m => m.dispose()));
  },

  info(e){
    const s = e.cuc && e.cuc.estado;
    return s === 'suelo' ? 'atacando al Coloso' : s === 'muere' ? 'pataleando' : s === 'vuela' ? 'volando hacia el Coloso' : 'apareciendo';
  }
};
