// =====================================================================
//  ENTIDAD: SIREN HEAD
//
//  CÓMO FUNCIONA
//  • APARICIÓN (3 s): las manos rompen el suelo, emerge y hace sonar su
//    alarma (-200 al Coloso). Mientras dura, el Coloso lo ignora.
//  • COMBATE: camina con zancadas largas (pies plantados con IK) y alterna
//    3 ataques de 2 golpes cada uno (un golpe de 95 cada segundo):
//      1) Zarpazos de cosecha   2) Aplastamiento y desgarro
//      3) Pisotón y revés
//    Cada 5 s usa su ALARMA (110 de daño, alcance 320).
//  • MUERTE: último alarido (-200), cae de espaldas, se abre una grieta,
//    a los 2 s se hunde. La grieta desaparece 4 s después de la caída.
//  • El daño pasa por hurtNpc(): el escudo del Coloso lo reduce como siempre.
//
//  Modelo de 145 unidades. Las piezas de cada articulación se fusionan en
//  una sola malla para que rinda bien en celular. Solo usa game.js tal cual.
// =====================================================================
(function(){
window.ENTIDADES = window.ENTIDADES || {};

// ---------------------------------------------------------------------
//  AJUSTES
// ---------------------------------------------------------------------
const SH_ALTO          = 145;   // altura total del modelo
const SH_SPD           = 34;    // velocidad al caminar
const SH_HP            = 2500;  // vida
const SH_DMG           = 95;    // daño de cada golpe (uno por segundo)
const SH_ALARMA_DMG    = 110;   // daño de la alarma
const SH_ALARMA_CADA   = 5.0;   // segundos entre alarmas
const SH_ALARMA_ALCANCE= 320;   // alcance de la alarma
const SH_DMG_APARECE   = 200;   // alarma de entrada
const SH_DMG_MUERTE    = 200;   // último alarido

const SH_INTRO_T   = 3.0;    // duración total de la aparición
const SH_INTRO_GRITO = 1.6;  // momento de la primera alarma
const SH_ATK_T     = 2.0;    // duración de cada combo
const SH_GOLPE1    = 0.78;   // primer golpe del combo
const SH_GOLPE2    = 1.78;   // segundo golpe (exactamente 1 s después)
const SH_ALARMA_T  = 2.0;    // duración de la animación de alarma
const SH_ALARMA_GOLPE = 0.9;
const SH_MUERTE_GRITO = 0.7;
const SH_CAIDA_INI = 1.8;
const SH_CAIDA_FIN = 3.2;    // impacto contra el suelo
const SH_HUNDE_INI = SH_CAIDA_FIN + 2.0;
const SH_HUNDE_FIN = SH_HUNDE_INI + 1.7;
const SH_GRIETA_T  = 4.0;    // vida de la grieta desde el impacto
const SH_FIN_T     = SH_CAIDA_FIN + SH_GRIETA_T;
const SH_ZANCADA   = 62;     // distancia recorrida por ciclo de dos pasos
const SH_APOYO     = 0.62;   // fracción del ciclo con el pie en el suelo
const SH_MUSLO = 32, SH_PIERNA = 31, SH_TOBILLO = 5;
const SH_LIM = 177;          // ningún efecto pasa de aquí (muro en 180)

// Colores (sacados de la referencia)
const SH_C = {
  piel: 0x4f2b20, piel2: 0x6a3a2a, sombra: 0x2c1712, hueso: 0x7a4a35,
  metal: 0x141112, metal2: 0x2b2527, brillo: 0x6b6468, oxido: 0x3b1f17,
  diente: 0xd9c8a0, una: 0x1b0f0c, rojo: 0xff3a1f, onda: 0xff5a36, onda2: 0xffd2b0
};

// ---------------------------------------------------------------------
//  UTILIDADES
// ---------------------------------------------------------------------
const V = (x, y, z) => new THREE.Vector3(x || 0, y || 0, z || 0);
const suave = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const tramo = (t, a, b) => suave((t - a) / (b - a));
const enArena = v => clamp(v, -SH_LIM, SH_LIM);
const cruza = (t0, t1, m) => t0 < m && t1 >= m;
const ruido = (x, y, z) => {
  const n = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return n - Math.floor(n);
};

// ---------------------------------------------------------------------
//  CONSTRUCTOR DE MALLAS (muchas piezas -> una sola geometría)
// ---------------------------------------------------------------------
function Malla(){ this.p = []; this.n = []; this.c = []; }

Malla.prototype.tri = function(a, b, c, col){
  const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
  const vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz);
  if(l < 1e-7) return;
  nx /= l; ny /= l; nz /= l;
  // Moteado por cara: piel reseca y metal gastado
  const m = 0.84 + ruido(a.x + b.x, a.y + c.y, b.z + c.z) * 0.32;
  const k = new THREE.Color(col);
  for(const q of [a, b, c]){
    this.p.push(q.x, q.y, q.z);
    this.n.push(nx, ny, nz);
    this.c.push(k.r * m, k.g * m, k.b * m);
  }
};

// Tubo orgánico: puntos [x,y,z], radios (número o [rx,rz]) por anillo
Malla.prototype.tubo = function(pts, rad, lados, col, opt){
  opt = opt || {};
  const P = pts.map(p => V(p[0], p[1], p[2])), anillos = [];
  let nPrev = null;
  for(let i = 0; i < P.length; i++){
    const t = V().subVectors(P[Math.min(i + 1, P.length - 1)], P[Math.max(i - 1, 0)]).normalize();
    let n = nPrev ? nPrev.clone() : (Math.abs(t.x) > 0.9 ? V(0, 1, 0) : V(1, 0, 0));
    n.addScaledVector(t, -n.dot(t)).normalize();
    nPrev = n;
    const b = V().crossVectors(n, t);
    const r = Array.isArray(rad[i]) ? rad[i] : [rad[i], rad[i]];
    const a = [];
    for(let j = 0; j < lados; j++){
      const g = j / lados * Math.PI * 2;
      a.push(P[i].clone().addScaledVector(n, Math.cos(g) * r[0]).addScaledVector(b, Math.sin(g) * r[1]));
    }
    anillos.push(a);
  }
  const inv = !!opt.dentro;
  const cara = (a, b, c) => inv ? this.tri(a, c, b, col) : this.tri(a, b, c, col);
  for(let i = 0; i < P.length - 1; i++){
    for(let j = 0; j < lados; j++){
      const k = (j + 1) % lados;
      const a = anillos[i][j], b = anillos[i + 1][j], c = anillos[i][k], d = anillos[i + 1][k];
      cara(a, b, c);
      cara(c, b, d);
    }
  }
  if(!opt.abierto){
    const u = P.length - 1;
    for(let j = 0; j < lados; j++){
      const k = (j + 1) % lados;
      cara(P[0], anillos[0][j], anillos[0][k]);
      cara(P[u], anillos[u][k], anillos[u][j]);
    }
  }
  return this;
};

// Púa / diente / garra: cono desde la base hasta la punta
Malla.prototype.pua = function(a, b, r, col, lados){
  return this.tubo([a, b], [r, 0.02], lados || 4, col);
};

// Nudo (articulación o bulto)
Malla.prototype.nudo = function(x, y, z, rx, ry, rz, col){
  return this.tubo(
    [[x, y - ry, z], [x, y - ry * 0.55, z], [x, y, z], [x, y + ry * 0.55, z], [x, y + ry, z]],
    [[rx * 0.15, rz * 0.15], [rx * 0.8, rz * 0.8], [rx, rz], [rx * 0.8, rz * 0.8], [rx * 0.15, rz * 0.15]],
    6, col
  );
};

Malla.prototype.crear = function(padre, material, sombra){
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
  const m = new THREE.Mesh(g, material);
  m.castShadow = sombra !== false;
  padre.add(m);
  return m;
};

function pivote(padre, x, y, z){
  const g = new THREE.Group();
  g.position.set(x, y, z);
  padre.add(g);
  return g;
}

// ---------------------------------------------------------------------
//  MODELO
// ---------------------------------------------------------------------
function construirSirena(cabeza, lado, y, z, mat, matBrillo, glows){
  const g = pivote(cabeza, lado * 1.5, y, z);
  const s = lado;
  const M = new Malla();
  const X = v => v * s;

  // Caja del motor, tapa trasera y soporte al poste
  M.tubo([[X(-2), 0, 0], [X(0), 0, 0], [X(5), 0, 0], [X(7), 0, 0]], [2.4, 4.6, 4.3, 3.0], 9, SH_C.metal2);
  M.tubo([[X(1.2), 0, 0], [X(2.4), 0, 0]], [5.0, 5.0], 9, SH_C.metal);
  M.tubo([[X(0), 0, 0], [X(-2), -3.5, 0]], [1.5, 1.2], 5, SH_C.oxido);

  // Campana exterior acampanada
  const perfil = [[6.5, 2.9], [10, 3.6], [13.5, 5.2], [16.5, 7.4], [19, 10.0]];
  M.tubo(perfil.map(p => [X(p[0]), 0, 0]), perfil.map(p => p[1]), 14, SH_C.metal, {abierto: true});
  // Interior (cara hacia dentro)
  M.tubo(perfil.map(p => [X(p[0] + 0.25), 0, 0]), perfil.map(p => p[1] - 0.7), 14, SH_C.sombra, {abierto: true, dentro: true});

  // Labio grueso, remaches, nervios y garganta
  const aro = [];
  for(let i = 0; i <= 16; i++){
    const a = i / 16 * Math.PI * 2;
    aro.push([X(19.2), Math.cos(a) * 9.8, Math.sin(a) * 9.8]);
  }
  M.tubo(aro, aro.map(() => 0.95), 5, SH_C.metal2);
  for(let i = 0; i < 10; i++){
    const a = i / 10 * Math.PI * 2 + 0.2, cy = Math.cos(a), cz = Math.sin(a);
    M.nudo(X(19.9), cy * 9.8, cz * 9.8, 0.6, 0.6, 0.6, SH_C.brillo);
  }
  for(let i = 0; i < 6; i++){
    const a = i / 6 * Math.PI * 2, cy = Math.cos(a), cz = Math.sin(a);
    M.tubo([[X(6.5), cy * 3.0, cz * 3.0], [X(13.5), cy * 5.4, cz * 5.4], [X(18.6), cy * 9.6, cz * 9.6]],
      [0.45, 0.45, 0.45], 4, SH_C.brillo);
  }

  // Dientes: dos coronas irregulares dentro de la boca
  for(let i = 0; i < 14; i++){
    const a = i / 14 * Math.PI * 2, cy = Math.cos(a), cz = Math.sin(a);
    const largo = (i % 2 ? 3.4 : 5.2);
    M.pua([X(18.6), cy * 8.9, cz * 8.9], [X(19.8 + ruido(i, s, 1)), cy * (8.9 - largo), cz * (8.9 - largo)], 0.85, SH_C.diente);
  }
  for(let i = 0; i < 10; i++){
    const a = (i + 0.5) / 10 * Math.PI * 2, cy = Math.cos(a), cz = Math.sin(a);
    M.pua([X(14.5), cy * 5.4, cz * 5.4], [X(16.3), cy * 3.0, cz * 3.0], 0.55, SH_C.diente);
  }
  // Lengua carnosa
  M.tubo([[X(9), -1.5, 0], [X(14), -3.4, 0.4], [X(18), -5.6, -0.3], [X(20.5), -8.8, 0.2]],
    [[1.4, 1.4], [0.9, 1.9], [0.7, 1.5], [0.15, 0.3]], 5, 0x7a2418);
  M.crear(g, mat);

  // Núcleo luminoso de la garganta
  const n = new Malla();
  n.nudo(X(9.5), 0, 0, 2.1, 2.1, 2.1, 0xffffff);
  const nucleo = n.crear(g, matBrillo, false);
  glows.push(nucleo);
  return g;
}

function construirBrazo(torax, lado, mat){
  const hombro = pivote(torax, lado * 12.5, 23, 0);
  hombro.rotation.order = 'ZXY';
  let M = new Malla();
  M.nudo(0, 0, 0, 3.8, 4.0, 3.8, SH_C.piel);
  M.tubo([[0, 0, 0], [lado * 0.8, -7, 0], [lado * 0.4, -18, -0.4], [0, -30, 0], [0, -37, 0]],
    [2.9, 3.0, 2.0, 1.6, 2.3], 7, SH_C.piel);
  M.tubo([[lado * 2.4, -1, 1], [lado * 1.6, -14, 2.0], [lado * 0.4, -35, 1.6]], [0.8, 0.7, 0.45], 4, SH_C.piel2);
  M.tubo([[-lado * 1.5, -3, -1.5], [-lado * 2.1, -20, -0.8], [-lado * 0.8, -36, -0.8]], [0.6, 0.5, 0.4], 4, SH_C.sombra);
  M.crear(hombro, mat);

  const codo = pivote(hombro, 0, -37, 0);
  M = new Malla();
  M.nudo(0, 0, 0, 2.7, 2.9, 2.7, SH_C.hueso);
  M.pua([0, 0, -1.6], [0, 2.2, -5.2], 1.2, SH_C.hueso);
  // Antebrazo: dos huesos separados (radio y cúbito)
  M.tubo([[-1.0, 0, 0], [-1.8, -10, 0.3], [-1.4, -26, 0], [-1.2, -38, 0]], [1.6, 1.7, 1.0, 1.3], 6, SH_C.piel);
  M.tubo([[1.0, 0, 0], [1.7, -13, -0.5], [1.4, -28, -0.2], [1.2, -38, 0]], [1.4, 1.2, 0.9, 1.2], 6, SH_C.sombra);
  M.tubo([[0, -5, 1.2], [0.6, -18, 1.6], [-0.3, -37, 1.1]], [0.55, 0.5, 0.35], 4, SH_C.piel2);
  M.crear(codo, mat);

  const muneca = pivote(codo, 0, -38, 0);
  M = new Malla();
  M.nudo(0, 0, 0, 2.3, 1.8, 1.8, SH_C.hueso);
  M.tubo([[0, 0, 0], [0, -3.5, 0], [0, -7, 0]], [[1.8, 1.4], [3.0, 1.5], [3.4, 1.2]], 6, SH_C.piel);
  for(let i = 0; i < 4; i++){
    const x = -2.6 + i * 1.73;
    M.tubo([[x * 0.3, -0.5, 0.8], [x, -7, 1.0]], [0.45, 0.65], 4, SH_C.hueso);
  }
  M.crear(muneca, mat);

  const dedos = [];
  const dedo = (x, y, z, abre, l1, l2, pulgar) => {
    const a = pivote(muneca, x, y, z);
    a.rotation.order = 'ZXY';
    a.rotation.z = abre;
    let D = new Malla();
    D.nudo(0, 0, 0, 0.95, 0.95, 0.95, SH_C.hueso);
    D.tubo([[0, 0, 0], [0, -l1 * 0.5, 0.2], [0, -l1, 0]], [0.95, 0.65, 0.8], 5, SH_C.piel);
    D.crear(a, mat, false);
    const b = pivote(a, 0, -l1, 0);
    D = new Malla();
    D.nudo(0, 0, 0, 0.9, 0.9, 0.9, SH_C.hueso);
    D.tubo([[0, 0, 0], [0, -l2 * 0.65, 0.2]], [0.75, 0.55], 5, SH_C.sombra);
    D.pua([0, -l2 * 0.6, 0.2], [0, -l2 - 1.5, 1.8], 0.65, SH_C.una);
    D.crear(b, mat, false);
    dedos.push({a, b, pulgar});
  };
  for(let i = 0; i < 4; i++){
    const largo = (i === 1 || i === 2) ? 1 : 0.84;
    dedo(-2.6 + i * 1.73, -7, 0, (i - 1.5) * 0.1, 9 * largo, 9.5 * largo, false);
  }
  dedo(-lado * 3.0, -3, 0.8, -lado * 0.5, 6, 6.5, true);
  return {hombro, codo, muneca, dedos, lado};
}

function construirPierna(pelvis, lado, mat){
  const cadera = pivote(pelvis, lado * 7, -2, 0);
  cadera.rotation.order = 'ZXY';
  let M = new Malla();
  M.nudo(0, 0, 0, 3.6, 3.8, 3.6, SH_C.piel);
  M.tubo([[0, 0, 0], [lado * 0.6, -8, 0.4], [0, -20, 0], [0, -28, 0], [0, -32, 0]],
    [3.6, 3.4, 2.0, 1.9, 2.6], 7, SH_C.piel);
  M.tubo([[lado * 2, 0, 2], [-lado * 0.3, -16, 2.6], [0, -31, 2.2]], [1.0, 0.8, 0.5], 4, SH_C.piel2);
  M.tubo([[-lado * 2, -2, -2], [-lado * 1.4, -18, -2], [-lado * 1.6, -30, -1.4]], [0.8, 0.6, 0.45], 4, SH_C.sombra);
  M.crear(cadera, mat);

  const rodilla = pivote(cadera, 0, -SH_MUSLO, 0);
  M = new Malla();
  M.nudo(0, 0, 0.3, 3.1, 3.3, 3.1, SH_C.hueso);
  M.nudo(0, 0.5, 2.6, 1.9, 2.2, 1.3, SH_C.hueso);
  M.tubo([[0, 0, 0], [0, -8, -0.6], [0, -22, 0], [0, -31, 0]], [2.3, 2.5, 1.4, 1.9], 7, SH_C.piel);
  M.tubo([[0, -2, 2.0], [0.2, -15, 1.6], [0, -30, 1.4]], [0.75, 0.65, 0.55], 4, SH_C.hueso);
  M.tubo([[0, -3, -2.2], [0, -17, -2.6], [0, -30, -1.6]], [0.7, 0.45, 0.6], 4, SH_C.sombra);
  M.crear(rodilla, mat);

  const tobillo = pivote(rodilla, 0, -SH_PIERNA, 0);
  M = new Malla();
  M.nudo(0, 0, 0, 2.3, 2.0, 2.3, SH_C.hueso);
  M.tubo([[0, -1.5, -4], [0, -2.5, 0], [0, -3.4, 4.5], [0, -3.9, 8]],
    [[1.5, 1.4], [2.5, 2.3], [3.3, 1.5], [3.7, 1.0]], 7, SH_C.piel);
  for(let i = 0; i < 4; i++){
    const x = -2.8 + i * 1.87, z = 14 - Math.abs(i - 1.5) * 1.3;
    M.tubo([[x * 0.6, -2.4, 1], [x, -3.6, 8], [x * 1.45, -4.0, z]], [0.6, 1.0, 0.75], 5, SH_C.piel);
    M.pua([x * 1.45, -4.0, z - 0.3], [x * 1.65, -4.8, z + 2.8], 0.7, SH_C.una);
  }
  M.crear(tobillo, mat);
  return {cadera, rodilla, tobillo, lado};
}

function buildSirenHead(){
  const out = new THREE.Group();
  const raiz = pivote(out, 0, 0, 0);
  const caida = pivote(raiz, 0, 0, 0);

  const mat = new THREE.MeshStandardMaterial({vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0.05});
  const matMetal = new THREE.MeshStandardMaterial({vertexColors: true, flatShading: true, roughness: 0.55, metalness: 0.25});
  const matBrillo = new THREE.MeshBasicMaterial({color: SH_C.rojo});
  const glows = [];

  // ---- Pelvis huesuda ----
  const pelvis = pivote(caida, 0, 68, 0);
  let M = new Malla();
  M.tubo([[0, -5, 0], [0, -1, 0], [0, 4, 0], [0, 8, 0]], [[3, 2.6], [7.5, 4.2], [6.5, 3.8], [3.2, 3]], 9, SH_C.sombra);
  for(const s of [-1, 1]){
    M.tubo([[0, 3, -3], [s * 6, 8, -1.5], [s * 9.5, 5.5, 1], [s * 6, 0, 3], [0, -3, 3.6]],
      [1.6, 1.9, 1.7, 1.3, 1.1], 5, SH_C.piel2);
    M.nudo(s * 7, -2, 0, 3.2, 3.2, 3.2, SH_C.piel);
  }
  M.crear(pelvis, mat);

  // ---- Vientre hundido ----
  const lumbar = pivote(pelvis, 0, 5, 0);
  M = new Malla();
  M.tubo([[0, 0, -0.5], [0, 6, -1.6], [0, 11, -2.0], [0, 17, -1.2]], [[4.6, 3.4], [3.6, 2.6], [3.8, 2.6], [5.8, 3.8]], 9, SH_C.sombra);
  for(let i = 0; i < 5; i++) M.nudo(0, 2 + i * 3.4, -4.1, 1.5, 1.2, 1.5, SH_C.hueso);
  for(const s of [-1, 1]){
    M.tubo([[s * 4.5, -1, 2], [s * 2.6, 8, 0.6], [s * 6.5, 17, 1.8]], [1.0, 0.65, 0.9], 4, SH_C.piel);
    M.tubo([[s * 1.2, -2, 2.8], [s * 1.0, 8, 0.4], [s * 1.6, 17, 2.6]], [0.8, 0.55, 0.7], 4, SH_C.piel2);
  }
  M.crear(lumbar, mat);

  // ---- Caja torácica ----
  const torax = pivote(lumbar, 0, 15, 0);
  M = new Malla();
  M.tubo([[0, 0, -1], [0, 4, -0.6], [0, 11, 0], [0, 19, -0.2], [0, 25, -0.8], [0, 28, -1]],
    [[5.6, 3.6], [7.6, 5.0], [9.4, 6.0], [10.4, 5.8], [11.0, 4.4], [3.6, 2.8]], 12, SH_C.sombra);
  // Costillas: 6 pares que bajan desde la columna hasta el frente
  for(let i = 0; i < 6; i++){
    const y = 4.5 + i * 3.55;
    const rx = [8.4, 9.6, 10.6, 11.2, 11.7, 11.6][i];
    const rz = [5.9, 6.6, 7.1, 7.1, 6.7, 5.9][i];
    const fin = i < 2 ? 0.52 : 0.83;   // las de abajo quedan abiertas
    for(const s of [-1, 1]){
      const pts = [], rad = [];
      for(let j = 0; j <= 8; j++){
        const u = j / 8, a = Math.PI * (1 - u * fin);
        pts.push([s * Math.sin(a) * rx, y + 2.2 - u * u * 4.0, Math.cos(a) * rz]);
        rad.push(j === 0 || j === 8 ? 0.55 : 0.92);
      }
      M.tubo(pts, rad, 5, i % 2 ? SH_C.hueso : SH_C.piel2);
    }
  }
  M.tubo([[0, 9, 6.6], [0, 16, 7.1], [0, 23, 5.6]], [0.8, 1.4, 1.1], 5, SH_C.hueso);
  for(let i = 0; i < 8; i++){
    const y = 2 + i * 3.4;
    M.nudo(0, y, -6.0 + (i === 0 ? 1.8 : 0), 1.5, 1.3, 1.4, SH_C.hueso);
    M.pua([0, y, -6.4], [0, y + 1.6, -9.2], 0.9, SH_C.hueso);
  }
  for(const s of [-1, 1]){
    // Clavículas, omóplatos y trapecios
    M.tubo([[0, 24, 5], [s * 6, 25.6, 4.4], [s * 12.5, 24, 1]], [1.1, 0.9, 1.3], 5, SH_C.hueso);
    M.tubo([[s * 4, 25, -4.6], [s * 7, 19, -7.0], [s * 5, 12, -5.6]], [[1.8, 1.2], [3.0, 1.4], [0.6, 0.5]], 6, SH_C.piel);
    M.tubo([[s * 1.6, 31, -0.8], [s * 6, 27, -1.4], [s * 12.5, 24, -0.4]], [1.3, 2.2, 2.0], 6, SH_C.piel);
  }
  // Pellejo colgante
  for(let i = 0; i < 9; i++){
    const x = -8 + i * 2 + (ruido(i, 2, 3) - 0.5), z = i % 2 ? 5.2 : -5.4;
    M.pua([x, 4 + ruido(i, 4, 1) * 5, z * 0.75], [x * 1.05, -4 - ruido(i, 1, 7) * 6, z * 0.6], 0.65, SH_C.piel, 3);
  }
  M.crear(torax, mat);

  // ---- Cuello: poste oxidado rodeado de tendones ----
  const cuello = pivote(torax, 0, 26, -0.5);
  M = new Malla();
  M.tubo([[0, 0, 0], [0, 4, 0], [0, 17, 0]], [3.4, 2.1, 1.7], 8, SH_C.oxido);
  M.tubo([[0, 3, 0], [0, 4.6, 0]], [2.7, 2.7], 8, SH_C.metal2);
  M.tubo([[0, 11, 0], [0, 12.4, 0]], [2.3, 2.3], 8, SH_C.metal2);
  for(let i = 0; i < 4; i++){
    const a = i * Math.PI / 2 + 0.7;
    M.tubo([[Math.cos(a) * 5.5, -2, Math.sin(a) * 3.5], [Math.cos(a + 0.7) * 2.3, 7, Math.sin(a + 0.7) * 2.3],
      [Math.cos(a + 1.5) * 1.8, 16, Math.sin(a + 1.5) * 1.8]], [0.85, 0.6, 0.45], 4, i % 2 ? SH_C.piel : SH_C.sombra);
  }
  M.crear(cuello, mat);

  // ---- Cabeza: poste superior y las dos sirenas ----
  const cabeza = pivote(cuello, 0, 17, 0);
  M = new Malla();
  M.tubo([[0, -1, 0], [0, 6, 0], [0, 13.6, 0]], [1.9, 1.7, 1.5], 8, SH_C.oxido);
  M.tubo([[0, 12.6, 0], [0, 14, 0]], [2.2, 1.3], 8, SH_C.metal);
  M.nudo(0, 2, 0, 3.2, 2.6, 3.2, SH_C.metal2);
  M.nudo(0, 8, 0, 2.8, 2.2, 2.8, SH_C.metal2);
  M.crear(cabeza, matMetal);

  const sL = construirSirena(cabeza, -1, 2.5, 1.2, matMetal, matBrillo, glows);
  const sR = construirSirena(cabeza, 1, 6.5, -1.2, matMetal, matBrillo, glows);

  const brazos = [construirBrazo(torax, -1, mat), construirBrazo(torax, 1, mat)];
  const piernas = [construirPierna(pelvis, -1, mat), construirPierna(pelvis, 1, mat)];

  // ---- Cables negros que cuelgan (se redibujan cada fotograma) ----
  // [nodoA, ax,ay,az, nodoB, bx,by,bz, comba, grosor]
  const defs = [
    [sL, -3, -3, 2.5, torax, -10.5, 24, 3.5, 5, 0.75],
    [sR,  3, -3, 2.5, torax,  10.5, 24, 3.5, 6, 0.75],
    [sL, -7, -2, -2,  torax,  -7, 21, -6.5, 9, 0.6],
    [sR,  7, -2, -2,  torax,   7, 21, -6.5, 10, 0.6],
    [sL, -2, -4, 1,   cuello,  1.5, 3, 2.5, 7, 0.45],
    [sL, -12, -5, 0,  sR,      9, -4, 0, 15, 0.45]
  ];
  const NP = 11, LADOS = 4;
  const geoC = new THREE.BufferGeometry();
  const posC = new THREE.Float32BufferAttribute(new Float32Array(defs.length * (NP - 1) * LADOS * 18), 3);
  geoC.setAttribute('position', posC);
  const cables = new THREE.Mesh(geoC, new THREE.MeshBasicMaterial({color: 0x0c0a0b, side: THREE.DoubleSide}));
  cables.frustumCulled = false;
  torax.add(cables);

  out.userData = {
    h: SH_ALTO,
    raiz, caida, pelvis, lumbar, torso: torax, torax, neck: cuello, cuello, cabeza,
    sL, sR, brazos, piernas,
    sirenGlows: glows, mat, matMetal, matBrillo,
    cables: {defs, posC, NP, LADOS, pts: Array.from({length: NP}, () => V())}
  };
  return out;
}

// ---------------------------------------------------------------------
//  CABLES
// ---------------------------------------------------------------------
const _a = V(), _b = V(), _t = V(), _n = V(), _bi = V(), _up = V(0, 1, 0), _x = V(1, 0, 0);   // temporales reutilizados
const _q = [];
for(let i = 0; i < 8; i++) _q.push(V());

function actualizarCables(ud, t, sway){
  const C = ud.cables, arr = C.posC.array;
  let o = 0;
  const poner = v => { arr[o++] = v.x; arr[o++] = v.y; arr[o++] = v.z; };
  for(let c = 0; c < C.defs.length; c++){
    const d = C.defs[c];
    d[0].localToWorld(_a.set(d[1], d[2], d[3])); ud.torax.worldToLocal(_a);
    d[4].localToWorld(_b.set(d[5], d[6], d[7])); ud.torax.worldToLocal(_b);
    for(let i = 0; i < C.NP; i++){
      const u = i / (C.NP - 1), k = Math.sin(u * Math.PI), p = C.pts[i];
      p.copy(_b).sub(_a).multiplyScalar(u).add(_a);
      p.y -= d[8] * k;
      p.x += Math.sin(t * 2.1 + c * 1.7 + u * 3) * k * (0.6 + sway);
      p.z += Math.cos(t * 1.7 + c * 2.3 + u * 2) * k * (0.6 + sway);
    }
    for(let i = 0; i < C.NP - 1; i++){
      for(let e = 0; e < 2; e++){
        const j = i + e;
        _t.copy(C.pts[Math.min(j + 1, C.NP - 1)]).sub(C.pts[Math.max(j - 1, 0)]).normalize();
        _n.crossVectors(_t, Math.abs(_t.y) > 0.9 ? _x : _up).normalize();
        _bi.crossVectors(_t, _n);
        for(let s = 0; s < C.LADOS; s++){
          const g = s / C.LADOS * Math.PI * 2;
          _q[e * 4 + s].copy(C.pts[j]).addScaledVector(_n, Math.cos(g) * d[9]).addScaledVector(_bi, Math.sin(g) * d[9]);
        }
      }
      for(let s = 0; s < C.LADOS; s++){
        const s2 = (s + 1) % C.LADOS;
        poner(_q[s]); poner(_q[4 + s]); poner(_q[s2]);
        poner(_q[s2]); poner(_q[4 + s]); poner(_q[4 + s2]);
      }
    }
  }
  C.posC.needsUpdate = true;
}

// ---------------------------------------------------------------------
//  EFECTOS (todos usan addFx: game.js libera geometría y material)
// ---------------------------------------------------------------------
// st.cancelado = true al reiniciar la partida: el efecto se apaga
function fxSH(st, obj, vida, fn){
  addFx(obj, vida, (o, p) => {
    if(st && st.cancelado){ o.visible = false; return; }
    fn(o, p);
  });
}
const matFx = (color, opacidad, aditivo) => new THREE.MeshBasicMaterial({
  color, transparent: true, opacity: opacidad, depthWrite: false, side: THREE.DoubleSide,
  blending: aditivo ? THREE.AdditiveBlending : THREE.NormalBlending
});

function fxTemblor(st, fuerza, vida){
  fxSH(st, new THREE.Group(), vida, (o, p) => { shake = Math.max(shake, fuerza * Math.sin(Math.PI * Math.min(1, p * 0.85 + 0.15))); });
}

function fxPolvo(st, x, z, n, tam, vel, vida, color){
  const g = new THREE.Group(), L = [];
  const geo = new THREE.SphereGeometry(1, 6, 4), m = matFx(color || 0x8a6a52, 0.45);
  for(let i = 0; i < n; i++){
    const o = new THREE.Mesh(geo, m);
    g.add(o);
    L.push({o, a: rnd(0, 6.28), v: rnd(0.35, 1) * vel, h: rnd(4, 18), r: rnd(0.6, 1.2) * tam});
  }
  fxSH(st, g, vida, (grp, p) => {
    const q = 1 - (1 - p) * (1 - p);
    for(const d of L){
      const r = d.r * (0.4 + q * 1.2), lim = SH_LIM - r;
      d.o.position.set(clamp(x + Math.cos(d.a) * d.v * q, -lim, lim), 2 + d.h * q, clamp(z + Math.sin(d.a) * d.v * q, -lim, lim));
      d.o.scale.set(r, r * 0.75, r);
    }
    m.opacity = 0.45 * (1 - p) * (1 - p);
  });
}

function fxEscombros(st, x, z, n, fuerza){
  const g = new THREE.Group(), L = [];
  const geo = new THREE.TetrahedronGeometry(1);
  const m1 = new THREE.MeshStandardMaterial({color: 0x5c4030, flatShading: true, roughness: 1});
  const m2 = new THREE.MeshStandardMaterial({color: 0x3c6a36, flatShading: true, roughness: 1});
  for(let i = 0; i < n; i++){
    const o = new THREE.Mesh(geo, i % 4 ? m1 : m2);
    const a = rnd(0, 6.28), v = rnd(0.3, 1) * fuerza;
    g.add(o);
    L.push({o, x, y: 2, z, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: rnd(0.6, 1.6) * fuerza, r: rnd(1.2, 3.4), g: rnd(3, 9)});
  }
  const VIDA = 1.5;
  let prev = 0;
  fxSH(st, g, VIDA, (grp, p) => {
    const dt = (p - prev) * VIDA;
    prev = p;
    for(const d of L){
      d.vy -= 180 * dt;
      d.x = enArena(d.x + d.vx * dt); d.z = enArena(d.z + d.vz * dt); d.y += d.vy * dt;
      if(d.y < 1){ d.y = 1; d.vy = Math.abs(d.vy) * 0.32; d.vx *= 0.6; d.vz *= 0.6; }
      d.o.position.set(d.x, d.y, d.z);
      d.o.rotation.set(p * d.g, p * d.g * 0.7, 0);
      d.o.scale.setScalar(d.r * (p > 0.7 ? Math.max(0.01, (1 - p) / 0.3) : 1));
    }
  });
}

function fxChispas(st, x, y, z, n, color, vel, vida, tam, grav){
  const geo = new THREE.BufferGeometry(), arr = new Float32Array(n * 3), v = [];
  for(let i = 0; i < n; i++){
    const a = rnd(0, 6.28), b = rnd(-0.6, 1), s = rnd(0.35, 1) * vel;
    v.push([Math.cos(a) * s, b * s, Math.sin(a) * s]);
    arr[i * 3] = enArena(x); arr[i * 3 + 1] = y; arr[i * 3 + 2] = enArena(z);
  }
  geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  const m = new THREE.PointsMaterial({color, size: tam || 3.5, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending});
  const pts = new THREE.Points(geo, m);
  pts.frustumCulled = false;
  const G = grav === undefined ? 70 : grav;
  fxSH(st, pts, vida, (o, p) => {
    const t = p * vida;
    for(let i = 0; i < n; i++){
      arr[i * 3] = enArena(x + v[i][0] * t);
      arr[i * 3 + 1] = Math.max(1, y + v[i][1] * t - G * t * t * 0.5);
      arr[i * 3 + 2] = enArena(z + v[i][2] * t);
    }
    geo.attributes.position.needsUpdate = true;
    m.opacity = 1 - p * p;
  });
}

// Anillo con forma de onda de audio. Si dir es null queda en el suelo;
// si no, se coloca perpendicular a dir y avanza "avance" unidades.
function fxOnda(st, o, dir, r0, r1, avance, color, vida, grosor, retraso){
  const N = 64, arr = new Float32Array(N * 18);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  const m = matFx(color, 0, true);
  const mesh = new THREE.Mesh(geo, m);
  mesh.frustumCulled = false;
  const d = dir ? V(dir.x, dir.y, dir.z).normalize() : V(0, 1, 0);
  const u = V().crossVectors(d, Math.abs(d.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0)).normalize();
  const w = V().crossVectors(d, u);
  const cx = o.x, cy = o.y, cz = o.z, esp = retraso || 0, total = vida + esp;
  const P = [V(), V(), V(), V()];
  const fase = rnd(0, 6.28);
  const punto = (v, i, r, av, amp) => {
    const a = i / N * Math.PI * 2;
    // Zigzag de "señal de alarma" modulado en paquetes
    const onda = (i % 2 ? 1 : -1) * amp * Math.pow(Math.abs(Math.sin(a * 3 + fase)), 2);
    const R = r + onda, c = Math.cos(a) * R, s = Math.sin(a) * R;
    v.set(enArena(cx + d.x * av + u.x * c + w.x * s), Math.max(1.2, cy + d.y * av + u.y * c + w.y * s),
      enArena(cz + d.z * av + u.z * c + w.z * s));
  };
  fxSH(st, mesh, total, (mm, p) => {
    const q = clamp((p * total - esp) / vida, 0, 1);
    if(p * total < esp){ m.opacity = 0; return; }
    const e = 1 - (1 - q) * (1 - q);
    const r = r0 + (r1 - r0) * e, av = avance * e, g = grosor * (1 - q * 0.6);
    const amp = Math.min(r * 0.16, 9) * (1 - q);
    let k = 0;
    for(let i = 0; i < N; i++){
      punto(P[0], i, r, av, amp); punto(P[1], i + 1, r, av, amp);
      punto(P[2], i, Math.max(0, r - g), av, amp); punto(P[3], i + 1, Math.max(0, r - g), av, amp);
      for(const j of [0, 1, 2, 2, 1, 3]){ arr[k++] = P[j].x; arr[k++] = P[j].y; arr[k++] = P[j].z; }
    }
    geo.attributes.position.needsUpdate = true;
    m.opacity = 0.95 * Math.min(1, q * 8) * (1 - q);
  });
}

function fxDestello(st, x, y, z, r, color, vida){
  const m = matFx(color, 0.8, true);
  const o = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), m);
  o.position.set(enArena(x), y, enArena(z));
  fxSH(st, o, vida, (oo, p) => {
    oo.scale.setScalar(Math.max(0.1, Math.min(r * (0.3 + p), SH_LIM - Math.max(Math.abs(oo.position.x), Math.abs(oo.position.z)) + 3)));
    m.opacity = 0.8 * (1 - p) * (1 - p);
  });
}

// Aviso en el suelo: anillo que se cierra sobre el objetivo
function fxAviso(st, x, z, r, vida){
  const m = matFx(SH_C.rojo, 0.7);
  const o = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 28), m);
  const R = Math.max(6, Math.min(r, SH_LIM - Math.max(Math.abs(x), Math.abs(z))));
  o.rotation.x = -Math.PI / 2;
  o.position.set(enArena(x), 1.3, enArena(z));
  fxSH(st, o, vida, (oo, p) => {
    oo.scale.setScalar(R * (1 - p * 0.7));
    m.opacity = 0.25 + p * 0.55;
  });
}

// Tres cortes curvos de garra delante del objetivo
function fxZarpazo(st, x, y, z, rot, inclina, color){
  const N = 12, arr = new Float32Array(3 * N * 18);
  const rx = Math.cos(rot), rz = -Math.sin(rot);
  let k = 0;
  const pt = (c, u, lado) => {
    const s = (u - 0.5) * 2, ancho = 1.9 * (1 - s * s) * lado;
    const h = s * 24 * Math.sin(inclina), l = s * 24 * Math.cos(inclina);
    const sep = (c - 1) * 8;
    const lat = l - Math.sin(inclina) * sep, alto = h + Math.cos(inclina) * sep + ancho + (1 - s * s) * 5;
    arr[k++] = enArena(x + rx * lat); arr[k++] = Math.max(1, y + alto); arr[k++] = enArena(z + rz * lat);
  };
  for(let c = 0; c < 3; c++){
    for(let i = 0; i < N; i++){
      const a = i / N, b = (i + 1) / N;
      pt(c, a, 1); pt(c, a, -1); pt(c, b, 1);
      pt(c, b, 1); pt(c, a, -1); pt(c, b, -1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  const m = matFx(color, 1, true);
  const o = new THREE.Mesh(geo, m);
  o.frustumCulled = false;
  fxSH(st, o, 0.34, (oo, p) => {
    geo.setDrawRange(0, p < 0.33 ? Math.max(6, Math.floor(p * 3 * 3 * N) * 6) : 3 * N * 6);
    m.opacity = 1 - p * p;
  });
}

// Grieta: fisuras ramificadas con fondo negro y labios de tierra levantada
function fxGrieta(st, cx, cz, rot, radio, vida){
  const g = new THREE.Group();
  const fondo = new Malla(), borde = new Malla(), labio = new Malla();
  const P = (x, y, z) => V(enArena(cx + x), y, enArena(cz + z));
  const cuad = (M, a, b, c, d, col) => { M.tri(a, b, c, col); M.tri(c, b, d, col); };
  const rama = (x, z, ang, largo, ancho, nivel) => {
    const N = 6;
    let px = x, pz = z, a = ang, ant = null;
    for(let i = 0; i <= N; i++){
      const w = ancho * (1 - i / (N + 0.15));
      const nx = -Math.sin(a), nz = Math.cos(a);
      const h = 0.5 + w * 0.55;
      const s = [
        P(px + nx * w * 1.55, 0.3, pz + nz * w * 1.55), P(px + nx * w * 1.1, h, pz + nz * w * 1.1),
        P(px + nx * w * 0.7, 0.5, pz + nz * w * 0.7), P(px - nx * w * 0.7, 0.5, pz - nz * w * 0.7),
        P(px - nx * w * 1.1, h, pz - nz * w * 1.1), P(px - nx * w * 1.55, 0.3, pz - nz * w * 1.55)
      ];
      if(ant){
        cuad(labio, ant[0], s[0], ant[1], s[1], 0x80603f);
        cuad(borde, ant[1], s[1], ant[2], s[2], 0x3a2418);
        cuad(fondo, ant[2], s[2], ant[3], s[3], 0x050302);
        cuad(borde, ant[3], s[3], ant[4], s[4], 0x3a2418);
        cuad(labio, ant[4], s[4], ant[5], s[5], 0x6e5236);
      }
      ant = s;
      if(nivel < 1 && (i === 2 || i === 4)){
        rama(px, pz, a + (i === 2 ? 0.95 : -0.85) + rnd(-0.2, 0.2), largo * 0.48, w * 0.6, nivel + 1);
      }
      a += rnd(-0.55, 0.55);
      px += Math.cos(a) * largo / N;
      pz += Math.sin(a) * largo / N;
    }
  };
  for(let i = 0; i < 6; i++){
    const a = rot + i / 6 * Math.PI * 2 + rnd(-0.25, 0.25);
    rama(0, 0, a, radio * rnd(0.85, 1.2), i % 3 === 0 ? 3.4 : 2.4, 0);
  }
  // Losas partidas alrededor del centro
  for(let i = 0; i < 12; i++){
    const a = rnd(0, 6.28), r = rnd(7, radio * 0.32), x = Math.cos(a) * r, z = Math.sin(a) * r;
    borde.tubo([[enArena(cx + x), 0.2, enArena(cz + z)], [enArena(cx + x + rnd(-1, 1)), rnd(1.8, 3.6), enArena(cz + z + rnd(-1, 1))]],
      [rnd(1.2, 2.4), 0.4], 4, 0x6b4b32);
  }
  const mats = [];
  for(const M of [labio, borde, fondo]){   // el fondo negro se pinta al final
    const m = new THREE.MeshBasicMaterial({vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false});
    mats.push(m);
    const o = M.crear(g, m, false);
    o.renderOrder = mats.length;
  }
  fxSH(st, g, vida, (gg, p) => {
    const t = p * vida;
    const op = t < vida - 1.1 ? 1 : clamp((vida - t) / 1.1, 0, 1);
    for(const m of mats) m.opacity = op;
  });
}

// Aparición: tierra removida que se hunde
function fxHoyo(st, x, z, r, vida){
  const g = new THREE.Group();
  const m = matFx(0x1c100b, 0.85);
  const d = new THREE.Mesh(new THREE.RingGeometry(0, 1, 18), m);
  const R = Math.min(r, SH_LIM - Math.max(Math.abs(x), Math.abs(z)));
  d.rotation.x = -Math.PI / 2;
  d.position.set(x, 0.7, z);
  g.add(d);
  fxSH(st, g, vida, (gg, p) => {
    d.scale.setScalar(Math.max(1, R * suave(p * 5)));
    m.opacity = 0.85 * (p > 0.75 ? (1 - p) / 0.25 : 1);
  });
}

// ---------------------------------------------------------------------
//  POSES Y CLIPS
// ---------------------------------------------------------------------
// Canales. a = brazo (x adelante/arriba negativo), b = abrir, c = codo,
// w = muñeca, g = cerrar dedos, f = pie (y altura, z adelante)
const CAN = ['py', 'pz', 'prx', 'pry', 'prz', 'lrx', 'lry', 'trx', 'try', 'trz', 'nrx', 'nry', 'nrz', 'hrx', 'hry', 'hrz',
  'aLx', 'bL', 'cL', 'wL', 'gL', 'aRx', 'bR', 'cR', 'wR', 'gR', 'fLy', 'fLz', 'fRy', 'fRz', 'boca', 'lat'];
const poseVacia = () => { const o = {}; for(const c of CAN) o[c] = 0; return o; };

// Pista: [t0,v0, t1,v1, ...] con suavizado entre claves
function pista(a, t){
  if(t <= a[0]) return a[1];
  for(let i = 2; i < a.length; i += 2){
    if(t <= a[i]) return a[i - 1] + (a[i + 1] - a[i - 1]) * suave((t - a[i - 2]) / (a[i] - a[i - 2]));
  }
  return a[a.length - 1];
}
function sumarClip(P, clip, t, peso){
  const w = peso === undefined ? 1 : peso;
  for(const c in clip) P[c] += pista(clip[c], t) * w;
}

// 1) Zarpazos de cosecha: derecha en 0.78, izquierda en 1.78
const CLIP_ZARPA = {
  aRx: [0,0, .55,-2.6, .8,-1.15, 1.05,-.5, 1.5,0, 2,0],
  bR:  [0,0, .55,.55, .8,-.25, 1.05,-.4, 1.5,0, 2,0],
  cR:  [0,0, .55,-1.1, .8,-.2, 1.05,-.5, 1.5,0, 2,0],
  wR:  [0,0, .55,.6, .8,-.4, 1.1,0, 2,0],
  gR:  [0,0, .55,-.35, .8,.7, 1.3,0, 2,0],
  aLx: [0,0, .55,.35, .95,.2, 1.5,-2.6, 1.8,-1.15, 2,0],
  bL:  [0,0, .55,.25, 1.0,0, 1.5,.55, 1.8,-.25, 2,0],
  cL:  [0,0, .55,-.5, 1.0,0, 1.5,-1.1, 1.8,-.2, 2,0],
  wL:  [0,0, 1.0,0, 1.5,.6, 1.8,-.4, 2,0],
  gL:  [0,0, 1.0,0, 1.5,-.35, 1.8,.7, 2,0],
  try: [0,0, .55,.45, .82,-.38, 1.1,-.25, 1.5,-.45, 1.8,.38, 2,0],
  lry: [0,0, .55,.18, .82,-.16, 1.5,-.18, 1.8,.16, 2,0],
  trx: [0,0, .55,-.16, .82,.32, 1.15,.18, 1.5,-.14, 1.8,.32, 2,0],
  hrz: [0,0, .55,-.3, .85,.2, 1.5,.3, 1.8,-.2, 2,0],
  py:  [0,0, .55,1.5, .82,-4, 1.5,1, 1.8,-4, 2,0],
  boca:[0,0, .55,.08, .8,.2, 1.1,0, 1.8,.2, 2,0]
};
// 2) Aplastamiento (0.78) y desgarro hacia arriba (1.78)
const CLIP_APLASTA = {
  aLx: [0,0, .55,-2.95, .8,-1.0, 1.3,-.75, 1.55,-.35, 1.8,-2.15, 2,0],
  aRx: [0,0, .55,-2.95, .8,-1.0, 1.3,-.75, 1.55,-.35, 1.8,-2.15, 2,0],
  bL:  [0,0, .55,.3, .8,-.04, 1.5,-.05, 1.8,.45, 2,0],
  bR:  [0,0, .55,.3, .8,-.04, 1.5,-.05, 1.8,.45, 2,0],
  cL:  [0,0, .55,-.55, .8,-.05, 1.5,-.7, 1.8,-.35, 2,0],
  cR:  [0,0, .55,-.55, .8,-.05, 1.5,-.7, 1.8,-.35, 2,0],
  gL:  [0,0, .55,-.4, .8,.4, 1.5,.9, 1.8,.5, 2,0],
  gR:  [0,0, .55,-.4, .8,.4, 1.5,.9, 1.8,.5, 2,0],
  trx: [0,0, .55,-.3, .8,.55, 1.3,.5, 1.55,.6, 1.8,-.22, 2,0],
  lrx: [0,0, .55,-.14, .8,.3, 1.55,.3, 1.8,-.1, 2,0],
  py:  [0,0, .55,2, .8,-11, 1.5,-11, 1.8,1, 2,0],
  pz:  [0,0, .55,-3, .8,5, 1.5,3, 1.8,-2, 2,0],
  hrx: [0,0, .55,.3, .8,-.45, 1.5,-.5, 1.8,.25, 2,0],
  boca:[0,0, .55,.1, .8,.22, 1.2,0, 1.8,.2, 2,0]
};
// 3) Pisotón (0.78) y revés con el brazo izquierdo (1.78)
const CLIP_PISOTON = {
  fRy: [0,0, .5,32, .64,34, .78,0, 2,0],
  fRz: [0,0, .5,12, .78,20, 1.55,20, 2,0],
  py:  [0,0, .5,3, .8,-8, 1.3,-4, 2,0],
  prz: [0,0, .5,.1, .8,-.05, 1.2,0, 2,0],
  pry: [0,0, .5,.12, .8,-.1, 1.5,.2, 1.8,-.22, 2,0],
  trx: [0,0, .5,-.14, .8,.3, 1.2,.1, 1.8,.25, 2,0],
  try: [0,0, .8,-.1, 1.45,-.6, 1.8,.45, 2,0],
  aLx: [0,0, .5,-.5, .8,.25, 1.45,-1.6, 1.8,-1.35, 2,0],
  bL:  [0,0, .5,.45, .8,.2, 1.45,-.4, 1.8,.6, 2,0],
  cL:  [0,0, .5,-.6, .8,-.2, 1.45,-1.3, 1.8,-.1, 2,0],
  wL:  [0,0, 1.45,.5, 1.8,-.4, 2,0],
  aRx: [0,0, .5,-.7, .8,.3, 1.4,.15, 2,0],
  bR:  [0,0, .5,.45, .8,.15, 2,0],
  hrz: [0,0, .5,.25, .8,-.2, 1.45,.3, 1.8,-.25, 2,0],
  boca:[0,0, .78,.18, 1.1,0, 1.8,.2, 2,0]
};
const CLIPS = [CLIP_ZARPA, CLIP_APLASTA, CLIP_PISOTON];
const NOMBRES = ['zarpazos de cosecha', 'aplastamiento', 'pisotón y revés'];

// Alarma: toma aire, se abre y ruge
const CLIP_ALARMA = {
  trx: [0,0, .75,-.36, .95,.3, 1.55,.18, 2,0],
  lrx: [0,0, .75,-.16, .95,.16, 1.55,.1, 2,0],
  nrx: [0,0, .75,-.3, .95,.18, 1.55,.08, 2,0],
  hrx: [0,0, .75,-.25, .95,.12, 2,0],
  aLx: [0,0, .75,.3, .95,-.55, 1.55,-.5, 2,0],
  aRx: [0,0, .75,.3, .95,-.55, 1.55,-.5, 2,0],
  bL:  [0,0, .75,.25, .95,.6, 1.55,.55, 2,0],
  bR:  [0,0, .75,.25, .95,.6, 1.55,.55, 2,0],
  cL:  [0,0, .75,-1.0, .95,-.55, 1.55,-.65, 2,0],
  cR:  [0,0, .75,-1.0, .95,-.55, 1.55,-.65, 2,0],
  gL:  [0,0, .75,.8, .95,-.4, 1.55,-.3, 2,0],
  gR:  [0,0, .75,.8, .95,-.4, 1.55,-.3, 2,0],
  py:  [0,0, .75,2, .95,-6, 1.55,-5, 2,0],
  boca:[0,0, .75,.1, .95,.34, 1.55,.26, 2,0]
};

function poseBase(P, e, s){
  const t = e.t, m = s.mov, f = s.fase * Math.PI * 2;
  const resp = Math.sin(t * 1.7), q = 1 - m;
  for(const c of CAN) P[c] = 0;
  P.py = -2.5 * m + Math.cos(f * 2) * 2.0 * m + resp * 0.5 * q;
  P.prz = Math.sin(f) * 0.07 * m + Math.sin(t * 0.7) * 0.025 * q;
  P.pry = Math.sin(f) * 0.14 * m;
  P.lrx = 0.06 + 0.06 * m;
  P.trx = 0.1 + 0.1 * m + resp * 0.025;
  P.try = -Math.sin(f) * 0.2 * m + Math.sin(t * 0.55) * 0.09 * q;
  P.trz = -Math.sin(f) * 0.05 * m;
  P.nrx = -0.06 - 0.05 * m;
  P.nry = Math.sin(t * 0.43) * 0.3 * q;
  // Tics: ladea la cabeza de golpe cada cierto tiempo
  const tic = Math.pow(Math.max(0, Math.sin(t * 0.9 + s.semilla)), 14);
  P.hrz = Math.sin(t * 0.6 + s.semilla) * 0.12 * q + tic * 0.34;
  P.hry = Math.sin(t * 0.37) * 0.28 * q;
  P.hrx = Math.sin(f * 2 - 0.9) * 0.07 * m;
  P.aLx = -0.04 + Math.sin(f - 0.5) * 0.34 * m;
  P.aRx = -0.04 - Math.sin(f - 0.5) * 0.34 * m;
  P.bL = 0.09 + Math.sin(t * 1.3) * 0.025;
  P.bR = 0.09 + Math.sin(t * 1.3 + 2) * 0.025;
  P.cL = -0.2 - Math.max(0, Math.sin(f - 0.9)) * 0.3 * m;
  P.cR = -0.2 - Math.max(0, -Math.sin(f - 0.9)) * 0.3 * m;
  P.wL = Math.sin(f - 1.5) * 0.3 * m + Math.sin(t * 1.1) * 0.07;
  P.wR = -Math.sin(f - 1.5) * 0.3 * m + Math.sin(t * 1.1 + 1.6) * 0.07;
  P.gL = 0.2; P.gR = 0.2;

  // Pies: en apoyo retroceden justo lo que avanza el cuerpo (no patinan)
  const paso = (desfase) => {
    const c = ((s.fase + desfase) % 1 + 1) % 1, S = SH_ZANCADA * SH_APOYO;
    if(c < SH_APOYO) return [0, S * (0.5 - c / SH_APOYO)];
    const u = (c - SH_APOYO) / (1 - SH_APOYO);
    return [Math.sin(Math.PI * u) * 13, S * (suave(u) - 0.5)];
  };
  const L = paso(0), R = paso(0.5);
  P.fLy = L[0] * m; P.fLz = L[1] * m + 2.5 * q;
  P.fRy = R[0] * m; P.fRz = R[1] * m - 2.5 * q;
}

// ---------------------------------------------------------------------
//  APLICAR POSE AL ESQUELETO
// ---------------------------------------------------------------------
const _v = V(), _inv = new THREE.Matrix4();

function resolverPierna(ud, pierna, fx, fy, fz){
  const p = ud.pelvis, c = pierna.cadera;
  p.updateMatrix();
  _inv.copy(p.matrix).invert();
  _v.set(fx, fy, fz).applyMatrix4(_inv).sub(c.position);
  const abre = Math.atan2(_v.x, -_v.y);
  const abajo = Math.hypot(_v.x, _v.y);
  const d = clamp(Math.hypot(abajo, _v.z), Math.abs(SH_MUSLO - SH_PIERNA) + 0.5, SH_MUSLO + SH_PIERNA - 0.05);
  const base = Math.atan2(-_v.z, abajo);
  const al = Math.acos(clamp((SH_MUSLO * SH_MUSLO + d * d - SH_PIERNA * SH_PIERNA) / (2 * SH_MUSLO * d), -1, 1));
  const gam = Math.acos(clamp((SH_MUSLO * SH_MUSLO + SH_PIERNA * SH_PIERNA - d * d) / (2 * SH_MUSLO * SH_PIERNA), -1, 1));
  c.rotation.set(base - al, 0, abre);
  pierna.rodilla.rotation.x = Math.PI - gam;
  pierna.tobillo.rotation.set(-(p.rotation.x + base - al + Math.PI - gam), 0, -(abre + p.rotation.z));
}

function aplicar(e, ud, S, extra){
  const s = e.sh;
  ud.pelvis.position.set(0, 68 + S.py, S.pz);
  ud.pelvis.rotation.set(S.prx, S.pry, S.prz);
  ud.lumbar.rotation.set(S.lrx, S.lry, 0);
  ud.torax.rotation.set(S.trx + extra, S.try, S.trz + extra * 0.6);
  ud.cuello.rotation.set(S.nrx - extra * 1.2, S.nry, S.nrz);
  ud.cabeza.rotation.set(S.hrx, S.hry, S.hrz - extra);

  // Cerca de un muro los brazos se recogen para no atravesarlo
  const sitio = SH_LIM - Math.max(Math.abs(e.x), Math.abs(e.z));
  const libre = clamp((sitio - 24) / 55, 0.12, 1);
  for(const br of ud.brazos){
    const L = br.lado < 0;
    const abre = L ? S.bL : S.bR;
    br.hombro.rotation.set(L ? S.aLx : S.aRx, 0, br.lado * (abre > 0 ? abre * libre : abre));
    br.codo.rotation.x = L ? S.cL : S.cR;
    br.muneca.rotation.x = L ? S.wL : S.wR;
    const g = L ? S.gL : S.gR;
    for(let i = 0; i < br.dedos.length; i++){
      const d = br.dedos[i];
      const vivo = Math.sin(e.t * 2.3 + i * 1.3 + br.lado) * 0.08;
      d.a.rotation.x = -(g * (d.pulgar ? 0.5 : 0.65) + vivo);
      d.b.rotation.x = -(g * 0.9 + 0.18 + vivo);
    }
  }
  resolverPierna(ud, ud.piernas[0], -8.5, SH_TOBILLO + S.fLy, S.fLz);
  resolverPierna(ud, ud.piernas[1], 8.5, SH_TOBILLO + S.fRy, S.fRz);

  const b = 1 + S.boca;
  ud.sL.scale.set(1 + S.boca * 0.25, b, b);
  ud.sR.scale.set(1 + S.boca * 0.25, b, b);
  ud.sL.rotation.set(0, 0.09 + Math.sin(e.t * 1.9) * 0.05, 0.04 + Math.sin(e.t * 1.4) * 0.05 + S.boca * 0.25);
  ud.sR.rotation.set(0, -0.02 - Math.sin(e.t * 1.6) * 0.05, -0.03 - Math.sin(e.t * 1.2) * 0.05 - S.boca * 0.25);
}

// Si una mano asomaría por el muro, recoge ese brazo hacia el cuerpo
function contenerBrazos(e, ud){
  if(Math.max(Math.abs(e.x), Math.abs(e.z)) < 60) return;
  const vertical = -(ud.torax.rotation.x + ud.lumbar.rotation.x);
  for(const br of ud.brazos){
    for(let i = 0; i < 8; i++){
      let fuera = 0;
      br.hombro.updateMatrixWorld(true);
      // Muñeca, codo y puntas de los dedos
      for(const d of br.dedos){
        d.b.localToWorld(_v.set(0, -11, 1.8));
        fuera = Math.max(fuera, Math.abs(_v.x) - 174, Math.abs(_v.z) - 174);
      }
      br.codo.localToWorld(_v.set(0, 0, 0));
      fuera = Math.max(fuera, Math.abs(_v.x) - 172, Math.abs(_v.z) - 172);
      if(fuera <= 0) break;
      const f = Math.min(0.4, 0.05 + fuera * 0.02);
      const h = br.hombro.rotation;
      h.x += (vertical - h.x) * f;
      h.z *= 1 - f;
      br.codo.rotation.x *= 1 - f;
      br.muneca.rotation.x *= 1 - f;
    }
  }
}

// Posición en el mundo de un punto de una pieza del modelo
function mundo(e, nodo, x, y, z, destino){
  e.mesh.position.set(e.x, e.mesh.position.y, e.z);
  e.mesh.rotation.y = e.rot;
  e.mesh.updateMatrixWorld(true);
  return nodo.localToWorld(destino.set(x, y, z));
}

// ---------------------------------------------------------------------
//  ALARMA (efecto sonoro visible)
// ---------------------------------------------------------------------
function ondaSirenas(e, fuerza){
  const ud = e.mesh.userData, s = e.sh;
  for(const [nodo, lado] of [[ud.sL, -1], [ud.sR, 1]]){
    const boca = mundo(e, nodo, lado * 21, 0, 0, V());
    const dir = V(lado, 0, 0).transformDirection(nodo.matrixWorld);
    // Ondas ")))" que salen de cada bocina
    for(let i = 0; i < 3; i++){
      fxOnda(s, boca, dir, 7, (24 + i * 4) * fuerza, 30 * fuerza, i === 1 ? SH_C.onda2 : SH_C.onda, 0.55, 2.6, i * 0.11);
    }
    fxChispas(s, boca.x, boca.y, boca.z, 10, SH_C.onda2, 45, 0.6, 3, 20);
    fxDestello(s, boca.x, boca.y, boca.z, 9 * fuerza, SH_C.onda, 0.25);
  }
}

// Gran estallido: ondas en el suelo y tren de ondas hacia el Coloso
function alarmaGrande(e, alColoso, alcance){
  const s = e.sh;
  ondaSirenas(e, 1.25);
  const suelo = V(e.x, 2, e.z);
  for(let i = 0; i < 3; i++){
    fxOnda(s, suelo, null, 12, alcance - i * 18, 0, i === 1 ? SH_C.onda2 : SH_C.onda, 0.9, 6 - i, i * 0.16);
  }
  const c = mundo(e, e.mesh.userData.cabeza, 0, 5, 6, V());
  fxDestello(s, c.x, c.y, c.z, 26, SH_C.rojo, 0.4);
  if(alColoso){
    const dir = V(npc.x - c.x, 60 - c.y, npc.z - c.z);
    const dist = dir.length();
    for(let i = 0; i < 6; i++){
      fxOnda(s, c, dir, 6, 26, dist, i % 2 ? SH_C.onda2 : SH_C.onda, 0.5, 3.4, i * 0.09);
    }
    fxSH(s, new THREE.Group(), 0.45, (() => {
      let hecho = false;
      return (o, p) => {
        if(hecho || p < 0.9) return;
        hecho = true;
        fxChispas(s, npc.x, 60, npc.z, 30, SH_C.onda, 80, 0.7, 4);
        fxDestello(s, npc.x, 60, npc.z, 30, SH_C.onda, 0.3);
      };
    })());
  }
  fxPolvo(s, e.x, e.z, 14, 7, 55, 1.1);
  fxTemblor(s, 0.75, 0.9);
}

// ---------------------------------------------------------------------
//  GOLPES
// ---------------------------------------------------------------------
function golpear(e, tipo, num){
  const s = e.sh;
  const fx = Math.sin(e.rot), fz = Math.cos(e.rot);
  const d = Math.hypot(npc.x - e.x, npc.z - e.z);
  const acierta = !npc.dead && d <= e.r + 36 + e.rng + 16;
  // Punto de impacto: la superficie del Coloso si alcanza, si no, delante
  const q = acierta ? Math.max(20, d - 22) : 55;
  const px = enArena(e.x + fx * q), pz = enArena(e.z + fz * q);

  if(tipo === 0){
    fxZarpazo(s, px, 62, pz, e.rot, num === 1 ? 0.75 : -0.75, SH_C.onda2);
    fxChispas(s, px, 62, pz, 18, SH_C.onda, 70, 0.55, 3.5);
    fxTemblor(s, 0.35, 0.3);
  } else if(tipo === 1){
    if(num === 1){
      for(const br of e.mesh.userData.brazos){
        const h = mundo(e, br.muneca, 0, -16, 0, V());
        fxPolvo(s, enArena(h.x), enArena(h.z), 7, 6, 26, 0.8);
        fxEscombros(s, enArena(h.x), enArena(h.z), 9, 48);
      }
      fxOnda(s, V(px, 2, pz), null, 6, 62, 0, 0xffb080, 0.5, 6, 0);
      fxTemblor(s, 0.7, 0.55);
    } else {
      fxZarpazo(s, px, 55, pz, e.rot, 1.45, SH_C.onda);
      fxEscombros(s, px, pz, 14, 65);
      fxTemblor(s, 0.45, 0.35);
    }
  } else {
    if(num === 1){
      const pie = mundo(e, e.mesh.userData.piernas[1].tobillo, 0, -3, 6, V());
      fxOnda(s, V(pie.x, 2, pie.z), null, 4, 75, 0, 0xc9a27a, 0.55, 8, 0);
      fxPolvo(s, enArena(pie.x), enArena(pie.z), 12, 6, 40, 0.9);
      fxEscombros(s, enArena(pie.x), enArena(pie.z), 14, 55);
      fxTemblor(s, 0.8, 0.6);
    } else {
      fxZarpazo(s, px, 68, pz, e.rot, 0.1, SH_C.onda2);
      fxTemblor(s, 0.4, 0.3);
    }
    if(acierta) fxChispas(s, px, 40, pz, 14, SH_C.onda, 60, 0.5, 3.5);
  }
  if(acierta){
    fxDestello(s, px, tipo === 2 ? 45 : 60, pz, 16, SH_C.onda, 0.22);
    hurtNpc(e.dmg);
  }
}

function iniciarAlarma(e, ud){
  const s = e.sh;
  e.estado = 'alarma';
  s.ta = 0;
  e.waveCd = SH_ALARMA_CADA;
  const c = mundo(e, ud.cabeza, 0, 5, 0, V());
  fxAviso(s, npc.x, npc.z, 58, SH_ALARMA_GOLPE);
  // Anillos que se cierran sobre las sirenas mientras toman aire
  let n = -1;
  fxSH(s, new THREE.Group(), SH_ALARMA_GOLPE - 0.1, (o, p) => {
    const k = Math.floor(p * 5);
    if(k === n) return;
    n = k;
    fxOnda(s, c, V(Math.sin(e.rot), 0, Math.cos(e.rot)), 34 - k * 3, 3, 0, SH_C.rojo, 0.35, 2, 0);
    fxChispas(s, c.x, c.y, c.z, 6, SH_C.onda, 22, 0.35, 2.6, 0);
  });
}

// ---------------------------------------------------------------------
//  MUERTE
// ---------------------------------------------------------------------
// Elige hacia dónde mirar para que al caer de espaldas quepa en la arena
function rumboCaida(e){
  const deseado = npc.dead ? e.rot : Math.atan2(npc.x - e.x, npc.z - e.z);
  for(let i = 0; i <= 32; i++){
    const a = deseado + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.2;
    const x = e.x - Math.sin(a) * 160, z = e.z - Math.cos(a) * 160;
    if(Math.abs(x) <= 145 && Math.abs(z) <= 145) return a;
  }
  return Math.atan2(e.x, e.z);   // de espaldas al centro
}

function actualizarMuerte(e, ud, dt){
  const s = e.sh, t0 = e.te, t = (e.te += dt), P = s.P;
  poseBase(P, e, s);
  e.rot = turn(e.rot, s.rumbo, Math.min(1, dt * 2.5));

  // 1) Último alarido, convulsionando
  const grito = tramo(t, 0.2, SH_MUERTE_GRITO) * (1 - tramo(t, 1.45, SH_CAIDA_INI));
  const conv = Math.sin(t * 31) * 0.07 * grito;
  P.trx += -0.42 * grito + conv; P.hrz += conv * 3; P.nrx += -0.3 * grito;
  P.aLx += -0.9 * grito + conv * 2; P.aRx += -0.9 * grito - conv * 2;
  P.bL += 0.5 * grito; P.bR += 0.5 * grito;
  P.cL += -1.0 * grito; P.cR += -1.0 * grito;
  P.gL += -0.6 * grito; P.gR += -0.6 * grito;
  P.boca += 0.36 * grito; P.py += -5 * grito;

  // 2) Se le doblan las rodillas y cae de espaldas
  const u = clamp((t - SH_CAIDA_INI) / (SH_CAIDA_FIN - SH_CAIDA_INI), 0, 1);
  const caida = u * u * (1.6 - 0.6 * u);                  // acelera al caer
  const rebote = t > SH_CAIDA_FIN ? Math.abs(Math.sin((t - SH_CAIDA_FIN) * 9)) * Math.exp(-(t - SH_CAIDA_FIN) * 6) : 0;
  const doblar = Math.sin(Math.PI * clamp(u * 1.15, 0, 1));
  const tumbado = tramo(t, SH_CAIDA_FIN - 0.12, SH_CAIDA_FIN + 0.35);
  P.py += -15 * doblar;
  P.pz += -4 * doblar;
  P.trx += 0.3 * doblar - 0.12 * u;
  P.lrx -= 0.06 * u;
  P.nrx += 0.45 * doblar - 0.25 * rebote;
  P.hrx += 0.25 * doblar;
  P.fRz += 9 * u; P.fLz -= 2 * u;
  // Los brazos quedan atrás (arriba) y luego golpean el suelo
  const vuelo = tramo(t, SH_CAIDA_INI, SH_CAIDA_INI + 0.6) * (1 - tumbado);
  P.aLx += -2.1 * vuelo - 0.05 * tumbado; P.aRx += -1.75 * vuelo - 0.05 * tumbado;
  P.bL += 0.22 * tumbado; P.bR += 0.3 * tumbado;
  P.cL += -0.5 * vuelo; P.cR += -0.7 * vuelo;
  P.lrx *= 1 - tumbado; P.trx *= 1 - tumbado * 0.9; P.nrx *= 1 - tumbado;
  P.hrz += 0.5 * tumbado; P.nry *= 1 - tumbado; P.hry *= 1 - tumbado;
  // Últimos espasmos
  const esp = tumbado * Math.max(0, 1 - (t - SH_CAIDA_FIN) / 1.8) * Math.pow(Math.max(0, Math.sin(t * 7)), 6);
  P.gR += esp * 0.8; P.cR -= esp * 0.25; P.hrz += esp * 0.2; P.boca += esp * 0.08;

  if(cruza(t0, t, SH_MUERTE_GRITO)){
    alarmaGrande(e, !npc.dead, 210);
    if(!npc.dead){ hurtNpc(SH_DMG_MUERTE); log('📢 ¡Último alarido de Siren Head! -' + SH_DMG_MUERTE); }
  }
  if(t < 1.6 && Math.floor(t0 / 0.3) !== Math.floor(t / 0.3) && t > SH_MUERTE_GRITO) ondaSirenas(e, 0.9);

  const hundir = tramo(t, SH_HUNDE_INI, SH_HUNDE_FIN);
  ud.raiz.position.y = 8 * caida + rebote * 4 - 36 * hundir;
  ud.caida.rotation.x = -Math.PI / 2 * caida + rebote * 0.035;

  if(cruza(t0, t, SH_CAIDA_FIN)){
    const bx = -Math.sin(e.rot), bz = -Math.cos(e.rot);
    fxGrieta(s, enArena(e.x + bx * 88), enArena(e.z + bz * 88), e.rot, 50, SH_GRIETA_T);
    for(const q of [20, 65, 100, 135]){
      const x = enArena(e.x + bx * q), z = enArena(e.z + bz * q);
      fxPolvo(s, x, z, 9, 8, 38, 1.5);
      fxEscombros(s, x, z, 8, 50);
    }
    fxOnda(s, V(enArena(e.x + bx * 88), 2, enArena(e.z + bz * 88)), null, 10, 100, 0, 0xc9a27a, 0.6, 9, 0);
    fxTemblor(s, 1.0, 0.8);
    log('💀 Siren Head se desploma...');
  }
  // Las sirenas se apagan echando chispas y humo
  if(t > SH_CAIDA_FIN && t < SH_HUNDE_FIN && Math.floor(t0 / 0.28) !== Math.floor(t / 0.28)){
    const h = mundo(e, ud.cabeza, rnd(-14, 14), 4, 0, V());
    fxChispas(s, h.x, Math.max(2, h.y), h.z, 8, 0xffa050, 32, 0.45, 2.8);
    fxPolvo(s, enArena(h.x), enArena(h.z), 2, 4, 8, 1.2, 0x2a2422);
    if(t > SH_HUNDE_INI){
      const q = rnd(0, 135);
      const x = enArena(e.x - Math.sin(e.rot) * q), z = enArena(e.z - Math.cos(e.rot) * q);
      fxPolvo(s, x, z, 6, 6, 18, 0.9, 0x4a3022);
    }
  }
  s.brillo = t < SH_CAIDA_INI ? 1 : Math.max(0, 1 - (t - SH_CAIDA_INI) / 3) * (Math.sin(t * 23) > -0.2 ? 1 : 0.15);
}

// ---------------------------------------------------------------------
//  DEFINICIÓN DE LA ENTIDAD
// ---------------------------------------------------------------------
window.ENTIDADES.sirenhead = {
  nombre: 'Siren Head',
  alias: [
    'siren head', 'sirenhead', 'cabeza de sirena', 'sirena',
    'siren-head', 'siren hed', 'monstruo sirena'
  ],
  descripcion: 'gigante de 145: golpes de 95 cada segundo, alarma de 110 cada 5 s, 200 al aparecer y al morir',
  tipo: 'unidad', hp: SH_HP, dmg: SH_DMG, rate: 1.0, rng: 12, spd: SH_SPD, r: 18,
  ONDA_DANO: SH_ALARMA_DMG, ONDA_CADA: SH_ALARMA_CADA, ONDA_ALCANCE: SH_ALARMA_ALCANCE,
  movimientoPropio: true,
  spawnPadding: 80,        // deja 48 de margen a los muros (su tamaño lo necesita)
  build: buildSirenHead,

  init(e){
    const ud = e.mesh.userData;
    const s = e.sh = {
      cancelado: false, mov: 0, fase: 0, semilla: rnd(0, 6.28),
      P: poseVacia(), S: poseVacia(), lx: e.x, lz: e.z,
      atk: -1, ta: 0, resto: 0, restoT: 0, restoClip: 0, ultimo: -1, hpPrev: e.hp, dolor: 0, brillo: 1, rumbo: 0, pisada: 0
    };
    e.estado = 'intro';
    e.te = 0;
    e.busy = true;
    e.spd = 0;
    e.invulnerable = true;
    e.ignoradoPorColoso = true;
    e.waveCd = 3.0;
    e.rot = Math.atan2(npc.x - e.x, npc.z - e.z);
    ud.raiz.position.y = -235;

    poseBase(s.S, e, s);
    s.S.aLx = s.S.aRx = -3.0;
    aplicar(e, ud, s.S, 0);
    e.mesh.rotation.y = e.rot;
    e.mesh.updateMatrixWorld(true);
    actualizarCables(ud, 0, 0);

    fxHoyo(s, e.x, e.z, 34, SH_INTRO_T + 1.2);
    fxAviso(s, e.x, e.z, 60, 0.7);
    fxGrieta(s, e.x, e.z, e.rot, 38, SH_INTRO_T + 0.6);
    fxTemblor(s, 0.45, 1.5);
  },

  onBeforeKill(e){
    if(!e.sh) return false;
    if(e.estado === 'muerte') return true;
    e.estado = 'muerte';
    e.te = 0;
    e.hp = 0;
    e.hpRespaldo = 0;           // game.js no debe devolverle la vida
    e.invulnerable = true;
    e.ignoradoPorColoso = true;
    e.sh.atk = -1;
    e.sh.mov = 0;
    e.sh.rumbo = rumboCaida(e);
    if(e.lab) e.lab.visible = false;
    log('🏆 ¡El Coloso derrotó a ' + e.txt + '!');
    return true;
  },

  onDestroy(e){
    // Si no terminó su muerte (reinicio de arena), apaga sus efectos
    if(e.sh && !(e.estado === 'muerte' && e.te >= SH_FIN_T)) e.sh.cancelado = true;
    const vistos = new Set();
    e.mesh.traverse(o => {
      if(o.geometry && !vistos.has(o.geometry)){ vistos.add(o.geometry); o.geometry.dispose(); }
      if(o.material && !vistos.has(o.material)){ vistos.add(o.material); o.material.dispose(); }
    });
  },

  update(e, dt){
    const ud = e.mesh.userData, s = e.sh;
    if(!ud || !s) return;
    dt = Math.min(dt, 0.05);
    e.busy = true;              // el daño lo controla esta entidad, no game.js
    const P = s.P;
    let dolorExtra = 0;

    // Sacudida al recibir daño
    if(e.hp < s.hpPrev) s.dolor = 0.45;
    s.hpPrev = e.hp;
    if(s.dolor > 0){
      s.dolor = Math.max(0, s.dolor - dt);
      dolorExtra = Math.sin(s.dolor * 40) * s.dolor * 0.22;
    }
    const herido = e.estado !== 'muerte' && e.hp < e.max * 0.35;

    if(e.estado === 'muerte'){
      actualizarMuerte(e, ud, dt);
      if(e.te >= SH_FIN_T){ dropEnt(e); return; }
    } else {
      const t0 = e.te;
      const t = (e.te += dt);
      const dx = npc.x - e.x, dz = npc.z - e.z, d = Math.hypot(dx, dz) || 1;
      const reach = e.r + 36 + e.rng;
      const haciaColoso = Math.atan2(dx, dz);

      if(e.estado === 'intro'){
        poseBase(P, e, s);
        const sube = tramo(t, 0.3, 1.45);
        const brazos = 1 - tramo(t, 0.75, 1.45);
        ud.raiz.position.y = -235 * (1 - sube);
        P.aLx += -3.0 * brazos + Math.sin(t * 9) * 0.25 * brazos;
        P.aRx += -3.0 * brazos - Math.sin(t * 9) * 0.25 * brazos;
        P.cL += -0.5 * brazos; P.cR += -0.5 * brazos;
        P.gL += 0.6 * brazos; P.gR += 0.6 * brazos;
        P.trx += 0.5 * brazos; P.hrx += 0.35 * brazos;
        if(t > SH_INTRO_GRITO - 0.55) sumarClip(P, CLIP_ALARMA, clamp((t - SH_INTRO_GRITO) + SH_ALARMA_GOLPE, 0.35, SH_ALARMA_T));
        if(!npc.dead) e.rot = turn(e.rot, haciaColoso, Math.min(1, dt * 3));
        if(t < 1.45 && Math.floor(t0 / 0.16) !== Math.floor(t / 0.16)){
          fxPolvo(s, e.x, e.z, 6, 5, 34, 0.9, 0x5a3c2a);
          fxEscombros(s, e.x, e.z, 7, 55);
        }
        if(cruza(t0, t, SH_INTRO_GRITO)){
          alarmaGrande(e, !npc.dead, 240);
          if(!npc.dead) hurtNpc(SH_DMG_APARECE);
          log('📢 ¡Siren Head emerge y hace sonar su alarma!');
        }
        if(t > SH_INTRO_GRITO && t < 2.5 && Math.floor(t0 / 0.28) !== Math.floor(t / 0.28)) ondaSirenas(e, 1);
        if(t >= SH_INTRO_T){
          e.estado = 'normal';
          e.te = 0;
          e.invulnerable = false;
          e.ignoradoPorColoso = false;
          e.spd = SH_SPD;
          ud.raiz.position.y = 0;
        }
      } else {
        ud.raiz.position.y = 0;
        e.waveCd -= dt;
        let camina = false;

        if(e.estado === 'normal'){
          if(!npc.dead){
            e.rot = turn(e.rot, haciaColoso, Math.min(1, dt * 3.2));
            if(e.waveCd <= 0 && d <= SH_ALARMA_ALCANCE){
              iniciarAlarma(e, ud);
            } else if(d <= reach + 1 && e.waveCd >= 0.7){
              // Elige un ataque distinto al anterior
              let n = Math.floor(rnd(0, 3)) % 3;
              if(n === s.ultimo) n = (n + 1) % 3;
              s.ultimo = s.atk = n;
              s.ta = 0;
              e.estado = 'atacar';
              fxAviso(s, npc.x, npc.z, 44, SH_GOLPE1);
            } else if(d > reach + 1 && e.spd > 0){
              const paso = Math.min(e.spd * dt, d - reach);
              e.x += dx / d * paso;
              e.z += dz / d * paso;
              camina = true;
              e.moving = true;
            }
          }
        }

        const vel = Math.hypot(e.x - s.lx, e.z - s.lz) / Math.max(dt, 1e-3);
        const obj = camina ? clamp(vel / SH_SPD, 0, 1) : 0;
        s.mov += (obj - s.mov) * Math.min(1, dt * 5);
        const antes = s.fase;
        s.fase += Math.min(vel, SH_SPD * 1.5) * dt / SH_ZANCADA;
        poseBase(P, e, s);
        // Un combo interrumpido se desvanece sin saltos
        if(s.resto > 0){
          s.resto = Math.max(0, s.resto - dt * 3.5);
          s.restoT += dt;
          sumarClip(P, CLIPS[s.restoClip], s.restoT, suave(s.resto));
        }
        // Si la alarma está por sonar, no empieza otro combo: acecha y provoca
        if(e.estado === 'normal' && !camina && !npc.dead){
          P.trx += 0.18; P.nrx -= 0.2; P.hrz += Math.sin(e.t * 2.6) * 0.28;
          P.gL += Math.sin(e.t * 9) * 0.35; P.gR += Math.cos(e.t * 9) * 0.35;
          P.bL += 0.16; P.bR += 0.16; P.cL -= 0.45; P.cR -= 0.45; P.py -= 4;
        }

        // Pisadas: polvo y temblor justo cuando el pie toca el suelo
        if(s.mov > 0.4){
          for(const [pi, des] of [[0, 0], [1, 0.5]]){
            if(Math.floor(antes + des) !== Math.floor(s.fase + des)){
              const h = mundo(e, ud.piernas[pi].tobillo, 0, -4, 5, V());
              fxPolvo(s, enArena(h.x), enArena(h.z), 5, 4, 17, 0.7);
              fxChispas(s, h.x, 3, h.z, 6, 0xc9a27a, 28, 0.4, 2.5);
              shake = Math.max(shake, 0.16);
            }
          }
        }

        if(e.estado === 'atacar'){
          const a0 = s.ta;
          s.ta += dt;
          sumarClip(P, CLIPS[s.atk], s.ta);
          // Gira hacia el Coloso solo al preparar cada golpe
          if(!npc.dead && (s.ta < 0.55 || (s.ta > 1.1 && s.ta < 1.55))) e.rot = turn(e.rot, haciaColoso, Math.min(1, dt * 3));
          if(cruza(a0, s.ta, SH_GOLPE1)) golpear(e, s.atk, 1);
          if(cruza(a0, s.ta, 1.25)) fxAviso(s, npc.x, npc.z, 36, SH_GOLPE2 - 1.25);
          if(cruza(a0, s.ta, SH_GOLPE2)) golpear(e, s.atk, 2);
          if(s.ta >= SH_ATK_T){ e.estado = 'normal'; s.atk = -1; }
          else if(e.waveCd <= 0 && s.ta >= 0.98 && !npc.dead && d <= SH_ALARMA_ALCANCE){
            // La alarma manda: corta el combo después de su primer golpe
            s.resto = 1; s.restoClip = s.atk; s.restoT = s.ta; s.atk = -1;
            iniciarAlarma(e, ud);
          }
        } else if(e.estado === 'alarma'){
          const a0 = s.ta;
          s.ta += dt;
          sumarClip(P, CLIP_ALARMA, s.ta);
          const fuerza = tramo(s.ta, 0.8, 1.0) * (1 - tramo(s.ta, 1.4, 1.8));
          P.trx += Math.sin(s.ta * 40) * 0.025 * fuerza;
          P.hrz += Math.sin(s.ta * 33) * 0.09 * fuerza;
          if(!npc.dead) e.rot = turn(e.rot, haciaColoso, Math.min(1, dt * 2));
          if(cruza(a0, s.ta, SH_ALARMA_GOLPE)){
            alarmaGrande(e, !npc.dead, 230);
            if(!npc.dead && d <= SH_ALARMA_ALCANCE){
              hurtNpc(SH_ALARMA_DMG);
              log('📢 ¡La alarma de Siren Head sacude al Coloso!');
            }
          }
          if(cruza(a0, s.ta, 1.2) || cruza(a0, s.ta, 1.45)) ondaSirenas(e, 1);
          if(s.ta >= SH_ALARMA_T) e.estado = 'normal';
        }
      }
      s.brillo = 0.75 + Math.sin(e.t * (herido ? 13 : 3)) * 0.25;
    }
    s.lx = e.x;
    s.lz = e.z;

    // Suavizado exponencial: nunca hay saltos entre poses
    const k = 1 - Math.exp(-dt * 22);
    for(const c of CAN){
      // Los pies no se suavizan para que no patinen
      s.S[c] += (P[c] - s.S[c]) * (c.charCodeAt(0) === 102 ? 1 - Math.exp(-dt * 45) : k);
    }
    const tiembla = herido ? Math.sin(e.t * 37) * Math.pow(Math.max(0, Math.sin(e.t * 1.7)), 8) * 0.07 : 0;
    aplicar(e, ud, s.S, dolorExtra + tiembla);

    // Brillo de las gargantas y destello al recibir daño
    const b = clamp(s.brillo + s.S.boca * 2, 0, 1.6);
    ud.matBrillo.color.setRGB(Math.min(1, b), 0.22 * b * b, 0.12 * b);
    const rojo = s.dolor * 0.7;
    ud.mat.emissive.setRGB(rojo, rojo * 0.12, 0);

    e.mesh.position.set(e.x, e.mesh.position.y, e.z);
    e.mesh.rotation.y = e.rot;
    e.mesh.updateMatrixWorld(true);
    contenerBrazos(e, ud);
    actualizarCables(ud, e.t, s.mov * 1.4 + s.S.boca * 4);

    // Ambiente: chispas de los cables y neblina de polvo a sus pies
    if(e.estado !== 'muerte' && e.estado !== 'intro'){
      const antes = Math.floor((e.t - dt) / 0.4), ahora = Math.floor(e.t / 0.4);
      if(antes !== ahora){
        const h = mundo(e, ud.cabeza, rnd(-10, 10), rnd(-4, 6), 0, V());
        fxChispas(s, h.x, h.y, h.z, herido ? 9 : 4, herido ? SH_C.onda : 0xffa060, 18, 0.55, 2.2);
        if(ahora % 2 === 0) fxPolvo(s, e.x, e.z, 3, 4, 26, 1.4, 0x3a2a26);
      }
    }
  },

  info(e){
    if(e.estado === 'intro') return 'emergiendo del suelo';
    if(e.estado === 'muerte') return 'último alarido';
    if(e.estado === 'alarma') return 'alarma sonando';
    if(e.estado === 'atacar' && e.sh && e.sh.atk >= 0) return NOMBRES[e.sh.atk];
    return 'alarma en ' + Math.max(0, e.waveCd).toFixed(1) + ' s';
  }
};
})();
