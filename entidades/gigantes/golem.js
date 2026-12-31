// =====================================================================
//  ENTIDAD GIGANTE: EL GÓLEM (golem.js) — v3
//
//  CÓMO FUNCIONA
//   1) SURGIR:    las rocas de su cuerpo brotan en zonas aleatorias de la
//                 arena (tierra, polvo y temblor de cámara).
//   2) REUNIR:    saltan hasta un punto aleatorio, caen con gravedad,
//                 rebotan y se amontonan.
//   3) ENSAMBLAR: una a una se elevan y encajan: pies → piernas → torso →
//                 brazos → cabeza.
//   4) DESPERTAR: las vetas se encienden en amarillo, se levanta y ruge.
//                 Hasta aquí es intocable y el Coloso lo ignora.
//   5) COMBATE:   camina pesado y alterna puños (recto, gancho y martillo).
//   6) MUERTE:    se apaga la primera letra de su frente (emet → met),
//                 cae de rodillas, se sobrecarga y estalla en rocas (sin
//                 fuego). La onda daña al Coloso si está dentro del radio.
//
//  v3:
//   • Solo un log al invocar. El resto de mensajes de estado silenciados.
//   • Grietas de suelo rehechas: fisuras orgánicas con zigzag fuerte,
//     ramificaciones, borde oscuro y núcleo luminoso.
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

const GOLEM_CFG = {
  // ---- equilibrio (igual que antes) ----
  hp: 6200,
  dmg: 140,
  rate: 2.0,
  spd: 14,
  rng: 46,
  r: 32,
  spawnPadding: 48,
  escala: 1.22,
  durGolpe: 0.78,
  momentoImpacto: 0.56,

  // ---- explosión al morir ----
  explosionRadio: 135,
  explosionNucleo: 85,
  explosionDmgMax: 600,
  explosionDmgMin: 200,

  // ---- animaciones (segundos) ----
  durSurgir: 3.4,
  pasoEnsamble: 0.11,
  durPieza: 0.75,
  durEncender: 1.0,
  durDespertar: 1.7,
  durMuerte: 1.8,

  margenMuro: 80,
  colorEnergia: 0xffd21f
};

const GOLEM_COL = {base: 0x6b6963, osc: 0x46443f, claro: 0x8d897e, junta: 0x302e2b, musgo: 0x4d6b38, hoja: 0x79a84a, flor: 0xfff1c2};
const GOLEM_L1 = 26, GOLEM_L2 = 35;
const GOLEM_P1 = 20, GOLEM_P2 = 20;
const GOLEM_PELVIS_Y = 44, GOLEM_SUELA = 5.5;
const GOLEM_ZANCADA = 22, GOLEM_APOYO = 0.62;
const GOLEM_GRAV = 260;

const _golV = new THREE.Vector3(), _golV2 = new THREE.Vector3(), _golV3 = new THREE.Vector3();
const _golQ = new THREE.Quaternion(), _golQ2 = new THREE.Quaternion();
const _golE = new THREE.Euler();
const _golM = new THREE.Matrix4(), _golM2 = new THREE.Matrix4();
const _golS = new THREE.Vector3(), _golC = new THREE.Color();

const golSuave = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const golMix = (a, b, t) => a + (b - a) * t;
const golTramo = (t, a, b) => golSuave((t - a) / (b - a));

// =====================================================================
//  GEOMETRÍA: rocas irregulares fusionadas por articulación
// =====================================================================
function golHash(x, y, z){
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return s - Math.floor(s) - 0.5;
}

function golRugoso(g, amp){
  const a = g.attributes.position;
  for(let i = 0; i < a.count; i++){
    const x = a.getX(i), y = a.getY(i), z = a.getZ(i);
    const k = Math.round(x * 10) / 10, m = Math.round(y * 10) / 10, n = Math.round(z * 10) / 10;
    a.setXYZ(i, x + golHash(k, m, n) * amp, y + golHash(m, n, k) * amp, z + golHash(n, k, m) * amp);
  }
  return g;
}

const golBloque = (w, h, d, amp) => golRugoso(new THREE.BoxGeometry(w, h, d, 2, 2, 2), amp === undefined ? Math.min(w, h, d) * 0.16 : amp);
const golPiedra = (r, amp) => golRugoso(new THREE.DodecahedronGeometry(r, 0), amp === undefined ? r * 0.22 : amp);

function golFusionar(piezas){
  const pos = [], col = [];
  for(const p of piezas){
    const g = p.g.index ? p.g.toNonIndexed() : p.g;
    _golQ.setFromEuler(_golE.set(p.rx || 0, p.ry || 0, p.rz || 0));
    _golM.compose(_golV.set(p.x || 0, p.y || 0, p.z || 0), _golQ, _golS.set(p.sx || 1, p.sy || 1, p.sz || 1));
    _golC.setHex(p.c === undefined ? 0xffffff : p.c);
    const a = g.attributes.position;
    for(let i = 0; i < a.count; i++){
      _golV2.fromBufferAttribute(a, i).applyMatrix4(_golM);
      pos.push(_golV2.x, _golV2.y, _golV2.z);
      col.push(_golC.r, _golC.g, _golC.b);
    }
    if(g !== p.g) g.dispose();
    p.g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

function golVeta(lista, puntos, z, grosor){
  for(let i = 0; i < puntos.length - 1; i++){
    const [x1, y1] = puntos[i], [x2, y2] = puntos[i + 1];
    lista.push({g: new THREE.BoxGeometry(Math.hypot(x2 - x1, y2 - y1) + grosor * 0.6, grosor, 1.6),
      x: (x1 + x2) / 2, y: (y1 + y2) / 2, z, rz: Math.atan2(y2 - y1, x2 - x1)});
  }
}

// =====================================================================
//  MODELO
// =====================================================================
function buildGolemModel(){
  const C = GOLEM_COL;
  const g = new THREE.Group();
  const cuerpo = new THREE.Group();
  cuerpo.scale.setScalar(GOLEM_CFG.escala);
  g.add(cuerpo);

  const matRoca = new THREE.MeshStandardMaterial({vertexColors: true, flatShading: true, roughness: 0.95, metalness: 0});
  const matBrillo = [0, 1, 2].map(() => new THREE.MeshStandardMaterial({color: 0x3a3218, emissive: GOLEM_CFG.colorEnergia, emissiveIntensity: 0, flatShading: true, roughness: 0.6}));
  const matHalo = new THREE.MeshBasicMaterial({color: 0xffe066, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false});

  const huesos = [];
  const hueso = (padre, x, y, z, orden, oleada, rocas, brillos) => {
    const piv = new THREE.Group();
    piv.position.set(x, y, z);
    padre.add(piv);
    const mallas = [];
    if(rocas && rocas.length){
      const m = new THREE.Mesh(golFusionar(rocas), matRoca);
      m.castShadow = true; m.receiveShadow = true;
      piv.add(m); mallas.push(m);
    }
    if(brillos && brillos.length){
      const m = new THREE.Mesh(golFusionar(brillos), matBrillo[oleada]);
      piv.add(m); mallas.push(m);
    }
    if(mallas.length) huesos.push({piv, mallas, orden});
    return piv;
  };

  // ---------------- PELVIS ----------------
  const pR = [
    {g: golBloque(40, 16, 30), c: C.osc},
    {g: golBloque(20, 17, 10), c: C.claro, y: -6, z: 14, rx: -0.12},
    {g: golBloque(30, 14, 8), c: C.base, y: -3, z: -15}
  ];
  const pB = [{g: new THREE.OctahedronGeometry(4, 0), y: -5, z: 20.5, sz: 0.5}];
  for(let i = 0; i < 12; i++){
    const a = i / 12 * Math.PI * 2;
    pR.push({g: golPiedra(4.2 + (i % 3)), c: i % 2 ? C.claro : C.base, x: Math.sin(a) * 21, y: 5, z: Math.cos(a) * 16});
  }
  for(let i = 0; i < 5; i++) pR.push({g: new THREE.ConeGeometry(2, 8 + (i % 2) * 5, 4), c: C.musgo, x: -16 + i * 8, y: -10, z: -18, rx: Math.PI});
  const pelvis = hueso(cuerpo, 0, GOLEM_PELVIS_Y, 0, 6, 0, pR, pB);

  // ---------------- TORSO ----------------
  const tR = [
    {g: golBloque(36, 18, 27), c: C.junta, y: 8},
    {g: golBloque(30, 7, 8), c: C.base, y: 3, z: 13},
    {g: golBloque(34, 7, 8), c: C.osc, y: 11, z: 13.5},
    {g: golBloque(62, 32, 36), c: C.base, y: 30},
    {g: golBloque(52, 18, 30), c: C.osc, y: 44, z: -8},
    {g: golPiedra(17), c: C.base, x: -15, y: 45, z: -14},
    {g: golPiedra(19), c: C.osc, x: 14, y: 47, z: -15},
    {g: golBloque(26, 20, 10), c: C.claro, x: -15, y: 34, z: 17, ry: -0.18, rz: 0.06},
    {g: golBloque(26, 20, 10), c: C.claro, x: 15, y: 34, z: 17, ry: 0.18, rz: -0.06},
    {g: golBloque(22, 9, 8), c: C.osc, x: -13, y: 20, z: 18},
    {g: golBloque(22, 9, 8), c: C.osc, x: 13, y: 20, z: 18},
    {g: golPiedra(10), c: C.junta, y: 46, z: 8}
  ];
  const tB = [{g: new THREE.OctahedronGeometry(7.5, 0), y: 29, z: 22, sz: 0.6}];
  for(let i = 0; i < 8; i++){
    const a = i / 8 * Math.PI * 2;
    tR.push({g: golPiedra(3.4), c: i % 2 ? C.junta : C.osc, x: Math.cos(a) * 10, y: 29 + Math.sin(a) * 10, z: 21.5});
  }
  golVeta(tB, [[-9, 33], [-15, 38], [-21, 36], [-26, 42]], 22.6, 1.7);
  golVeta(tB, [[9, 26], [16, 29], [19, 24], [26, 26]], 22.6, 1.7);
  golVeta(tB, [[0, 19], [3, 13], [-1, 8], [1, 2]], 18.2, 1.6);
  golVeta(tB, [[-4, 40], [-2, 45], [-7, 50]], 19, 1.4);
  golVeta(tB, [[0, 16], [-5, 27], [2, 35], [-3, 46]], -24.5, 2.4);
  golVeta(tB, [[-5, 27], [-14, 32]], -24.5, 1.8);
  golVeta(tB, [[2, 35], [13, 30]], -24.5, 1.8);
  for(let i = 0; i < 5; i++){
    const x = -22 + i * 11, alto = 22 - Math.abs(i - 2) * 4;
    tR.push({g: golRugoso(new THREE.ConeGeometry(6.5, alto, 5), 1.6), c: i % 2 ? C.claro : C.osc, x, y: 52 + (2 - Math.abs(i - 2)) * 2.5, z: -22, rx: -0.65, rz: -x * 0.014});
    if(i < 4) tB.push({g: new THREE.ConeGeometry(2.6, 11, 4), x: x + 5.5, y: 44 - (i % 2) * 7, z: -28, rx: -1.15, rz: -x * 0.02});
  }
  [[-27, 20, 17], [27, 39, 17], [-24, 46, 15], [23, 17, 18], [-31, 32, 6], [31, 24, -4], [-30, 18, -10], [29, 44, -8], [-8, 51, -22], [20, 34, -19]]
    .forEach((p, i) => tR.push({g: golPiedra(3 + (i % 3)), c: i % 2 ? C.claro : C.junta, x: p[0], y: p[1], z: p[2]}));
  [[-20, 48, 12, 1], [-26, 46, 2, 0.8], [18, 53, -8, 1.1], [-6, 55, -16, 0.7], [26, 45, 10, 0.6]]
    .forEach(p => tR.push({g: golPiedra(6 * p[3]), c: C.musgo, x: p[0], y: p[1], z: p[2], sy: 0.4, sx: 1.4}));
  for(let i = 0; i < 6; i++){
    const x = [-29, -23, -19, 24, 29, 9][i], largo = 8 + (i * 5) % 11;
    tR.push({g: new THREE.ConeGeometry(1.7, largo, 4), c: i % 2 ? C.musgo : C.hoja, x, y: 46 - largo / 2, z: i === 5 ? -24 : 18.5, rx: Math.PI});
  }
  const torso = hueso(pelvis, 0, 4, 0, 7, 1, tR, tB);

  const haloNucleo = new THREE.Mesh(sph(12, 8), matHalo);
  haloNucleo.position.set(0, 29, 23); haloNucleo.scale.set(1, 1, 0.45);
  torso.add(haloNucleo);

  // ---------------- CABEZA ----------------
  const hR = [
    {g: golBloque(27, 19, 23), c: C.osc, y: 8},
    {g: golBloque(31, 6, 11), c: C.claro, y: 15, z: 9, rx: 0.12},
    {g: golBloque(10, 6, 7), c: C.base, x: -10, y: 5, z: 11},
    {g: golBloque(10, 6, 7), c: C.base, x: 10, y: 5, z: 11},
    {g: golBloque(6, 9, 7), c: C.claro, y: 7, z: 13},
    {g: golBloque(22, 7, 6), c: C.base, y: 20, z: 9},
    {g: golPiedra(6), c: C.base, x: -15, y: 8},
    {g: golPiedra(6), c: C.base, x: 15, y: 8},
    {g: golPiedra(8), c: C.musgo, x: -4, y: 20, z: -4, sy: 0.4, sx: 1.5},
    {g: golPiedra(4), c: C.claro, x: 9, y: 19, z: -7}
  ];
  for(let i = 0; i < 4; i++) hR.push({g: new THREE.ConeGeometry(1.3, 3.6, 4), c: C.claro, x: -7.5 + i * 5, y: 2.2, z: 11.4, rx: Math.PI});
  hR.push({g: golRugoso(new THREE.CylinderGeometry(3, 5, 11, 5), 1), c: C.claro, x: -15, y: 20, rz: 0.6});
  hR.push({g: golRugoso(new THREE.ConeGeometry(3, 11, 5), 0.8), c: C.base, x: -19.5, y: 28, rz: 0.3});
  hR.push({g: golRugoso(new THREE.CylinderGeometry(3.4, 5, 10, 5), 2), c: C.claro, x: 15, y: 20, rz: -0.6});
  const hB = [];
  for(const s of [-1, 1]) hB.push({g: new THREE.BoxGeometry(7, 3.2, 2), x: s * 6.8, y: 11, z: 12.6, rz: s * 0.16});
  const head = hueso(torso, 0, 42, 14, 16, 2, hR, hB);

  const letras = [];
  const matLetra = matBrillo[2].clone();
  const trazo = (w, h, x, y, rz) => ({g: new THREE.BoxGeometry(w, h, 1.2), x, y, rz});
  [
    [trazo(1, 5.2, 0, 0, 0.7), trazo(0.9, 2.3, 1.1, 1.3, -0.3), trazo(0.9, 2.3, -1.1, -1.3, -0.3)],
    [trazo(4.2, 0.9, 0, 2, 0), trazo(0.9, 4.4, 1.8, 0, 0), trazo(0.9, 4.4, -0.4, 0, -0.18)],
    [trazo(4.4, 0.9, 0, 2, 0), trazo(0.9, 4.4, 1.6, 0, 0), trazo(0.9, 4.2, -1.3, -0.1, 0), trazo(1.6, 0.9, -1.9, -2, 0)]
  ].forEach((t, i) => {
    const m = new THREE.Mesh(golFusionar(t), i === 0 ? matLetra : matBrillo[2]);
    m.position.set(6 - i * 6, 19.8, 12.9);
    head.add(m); letras.push(m);
  });

  const haloOjos = [];
  for(const s of [-1, 1]){
    const h = new THREE.Mesh(sph(4.6, 8), matHalo);
    h.position.set(s * 6.8, 11, 13); h.scale.set(1.2, 0.7, 0.5);
    head.add(h); haloOjos.push(h);
  }

  const jR = [
    {g: golBloque(24, 8, 18), c: C.base, y: -3, z: 3},
    {g: golBloque(12, 5, 6), c: C.claro, y: -5, z: 12},
    {g: golPiedra(3.5), c: C.junta, x: -12, y: -2, z: 8}
  ];
  for(let i = 0; i < 5; i++) jR.push({g: new THREE.ConeGeometry(1.4, 4 + (i % 2), 4), c: C.claro, x: -8 + i * 4, y: 2, z: 11});
  for(let i = 0; i < 5; i++) jR.push({g: new THREE.ConeGeometry(1.6, 6 + (i * 3) % 5, 4), c: C.musgo, x: -8 + i * 4, y: -10, z: 9, rx: Math.PI});
  const jaw = hueso(head, 0, 0, 1, 17, 2, jR, null);

  // ---------------- BRAZOS ----------------
  const brazos = {};
  for(const s of [-1, 1]){
    const sR = [
      {g: golPiedra(18), c: C.claro, y: 3, sx: 1.12, sy: 0.95},
      {g: golBloque(20, 7, 24), c: C.base, x: s * 5, y: 16, rz: -s * 0.32},
      {g: golRugoso(new THREE.ConeGeometry(5.5, 18, 5), 1.5), c: C.osc, x: s * 13, y: 21, z: -3, rz: -s * 0.62},
      {g: golRugoso(new THREE.ConeGeometry(4, 12, 5), 1), c: C.claro, x: s * 3, y: 22, z: -9, rx: -0.5, rz: -s * 0.2},
      {g: golBloque(17, 24, 19), c: C.base, y: -13},
      {g: golBloque(6, 14, 14), c: C.osc, x: s * 10, y: -13},
      {g: golPiedra(7), c: C.musgo, x: -s * 4, y: 18, z: 6, sy: 0.4, sx: 1.4},
      {g: golPiedra(4), c: C.junta, x: s * 8, y: 6, z: 16}
    ];
    for(let i = 0; i < 3; i++) sR.push({g: golPiedra(2.2), c: C.junta, x: s * (16 - i * 2), y: 8 - i * 5, z: 11 + i});
    const sB = [{g: new THREE.ConeGeometry(3, 12, 4), x: s * 7, y: 23, z: 3, rz: -s * 0.4}];
    golVeta(sB, [[s * -8, 2], [s * -1, 7], [s * 5, 1], [s * 10, 4]], 17.5, 1.5);
    golVeta(sB, [[s * -3, -8], [s * 2, -15], [s * -1, -20]], 10.4, 1.3);
    const sh = hueso(torso, s * 40, 36, 0, s < 0 ? 8 : 9, 2, sR, sB);

    const eR = [
      {g: golPiedra(10), c: C.junta},
      {g: golBloque(22, 22, 24), c: C.base, y: -15, z: 1},
      {g: golBloque(26, 7, 28), c: C.osc, y: -20, z: 1},
      {g: golBloque(8, 14, 9), c: C.claro, x: s * 12, y: -10, z: -2},
      {g: golRugoso(new THREE.ConeGeometry(4.5, 13, 5), 1), c: C.claro, y: -4, z: -12, rx: -2.1},
      {g: golPiedra(5), c: C.musgo, x: s * 7, y: -5, z: 9, sy: 0.6},
      {g: golPiedra(3), c: C.junta, x: -s * 10, y: -10, z: 11}
    ];
    const eB = [];
    golVeta(eB, [[-5, -6], [1, -10], [-3, -14], [2, -17]], 13.6, 1.4);
    const el = hueso(sh, 0, -GOLEM_L1, 0, s < 0 ? 10 : 11, 2, eR, eB);

    const wR = [
      {g: golBloque(27, 19, 27), c: C.osc, y: -9, z: 1},
      {g: golBloque(30, 6, 22), c: C.base, y: 0},
      {g: golBloque(7, 11, 9), c: C.base, x: -s * 15, y: -11, z: 9, rz: -s * 0.35},
      {g: golPiedra(3), c: C.claro, x: s * 14, y: -4, z: -9}
    ];
    for(let i = 0; i < 4; i++){
      const x = -9.6 + i * 6.4;
      wR.push({g: golBloque(5.8, 7, 8), c: C.claro, x, y: -17, z: 11});
      wR.push({g: golBloque(5.4, 5, 9), c: C.base, x, y: -21, z: 5});
      wR.push({g: golPiedra(2), c: C.junta, x, y: -12, z: 15});
    }
    const wB = [{g: new THREE.BoxGeometry(20, 2.2, 2), y: -7, z: 15.2}];
    golVeta(wB, [[-6, -7], [-2, -1], [4, -2]], 14.8, 1.2);
    const wr = hueso(el, 0, -(GOLEM_L2 - 9), 0, s < 0 ? 12 : 13, 2, wR, wB);
    brazos[s < 0 ? 'L' : 'R'] = {sh, el, wr};
  }

  const brote = new THREE.Group();
  brote.position.set(-7, 20, 1);
  const hojas = new THREE.Mesh(golFusionar([
    {g: new THREE.CylinderGeometry(0.5, 0.9, 11, 4), c: C.musgo, y: 5},
    {g: new THREE.ConeGeometry(2.4, 7, 4), c: C.hoja, x: -2.8, y: 5, rz: 1.2, sz: 0.35},
    {g: new THREE.ConeGeometry(2.4, 7, 4), c: C.hoja, x: 2.8, y: 7, rz: -1.2, sz: 0.35},
    {g: new THREE.OctahedronGeometry(2.6, 0), c: C.flor, y: 12, sy: 0.6},
    {g: new THREE.OctahedronGeometry(1.1, 0), c: GOLEM_CFG.colorEnergia, y: 13.6}
  ]), matRoca);
  brote.add(hojas);
  brazos.L.sh.add(brote);

  // ---------------- PIERNAS ----------------
  const piernas = {};
  for(const s of [-1, 1]){
    const lR = [
      {g: golBloque(19, 20, 21), c: C.base, y: -9},
      {g: golBloque(8, 13, 15), c: C.claro, x: s * 9, y: -8, z: 2},
      {g: golBloque(12, 9, 7), c: C.osc, y: -6, z: 11},
      {g: golPiedra(3), c: C.junta, x: s * 8, y: -17, z: 9}
    ];
    const lB = [];
    golVeta(lB, [[s * -4, -10], [s * 1, -13], [s * -2, -17]], 11, 1.2);
    const hip = hueso(pelvis, s * 15, -2, 0, s < 0 ? 4 : 5, 0, lR, lB);

    const kR = [
      {g: golPiedra(9.5), c: C.claro, z: 6, sz: 0.85},
      {g: golBloque(19, 19, 20), c: C.osc, y: -11},
      {g: golBloque(21, 6, 22), c: C.junta, y: -17},
      {g: golPiedra(5), c: C.musgo, x: s * 8, y: -7, z: 8, sy: 0.5},
      {g: golRugoso(new THREE.ConeGeometry(4, 10, 4), 1), c: C.base, y: -7, z: -12, rx: -2.2}
    ];
    const kB = [{g: new THREE.OctahedronGeometry(3, 0), z: 14, sz: 0.5}];
    const knee = hueso(hip, 0, -GOLEM_P1, 0, s < 0 ? 2 : 3, 0, kR, kB);

    const aR = [
      {g: golBloque(23, 9, 28, 2), c: C.base, y: -1, z: 4},
      {g: golBloque(18, 7, 14), c: C.osc, y: 3, z: -1},
      {g: golBloque(16, 6, 8), c: C.osc, y: -2, z: -11}
    ];
    for(let i = 0; i < 3; i++) aR.push({g: golBloque(6.4, 6, 9, 1.2), c: C.claro, x: -7.5 + i * 7.5, y: -2.4, z: 20});
    aR.push({g: golPiedra(3.5), c: C.musgo, x: -s * 7, y: 4, z: 8, sy: 0.5});
    const ankle = hueso(knee, 0, -GOLEM_P2, 0, s < 0 ? 0 : 1, 0, aR, null);
    piernas[s < 0 ? 'L' : 'R'] = {hip, knee, ankle};
  }

  const matAviso = new THREE.MeshBasicMaterial({color: GOLEM_CFG.colorEnergia, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false});
  const avisoPuno = new THREE.Mesh(new THREE.RingGeometry(15, 20, 24), matAviso);
  avisoPuno.rotation.x = -Math.PI / 2;
  avisoPuno.visible = false;
  g.add(avisoPuno);

  g.userData = {
    cuerpo, pelvis, torso, head, jaw, brote, letras, haloOjos, haloNucleo, huesos,
    armL: brazos.L.sh, armR: brazos.R.sh, elbL: brazos.L.el, elbR: brazos.R.el, fistL: brazos.L.wr, fistR: brazos.R.wr,
    legL: piernas.L.hip, legR: piernas.R.hip, kneeL: piernas.L.knee, kneeR: piernas.R.knee, ankleL: piernas.L.ankle, ankleR: piernas.R.ankle,
    avisoPuno, matRoca, matBrillo, matLetra, matHalo, h: 122
  };
  return g;
}

// =====================================================================
//  CINEMÁTICA INVERSA
// =====================================================================
function golIKBrazo(sh, el, obj, polo){
  const v = _golV.copy(obj).sub(sh.position);
  const d = clamp(v.length(), Math.abs(GOLEM_L1 - GOLEM_L2) + 3, GOLEM_L1 + GOLEM_L2 - 0.3);
  v.normalize();
  const B = Math.acos(clamp((GOLEM_L1 * GOLEM_L1 + GOLEM_L2 * GOLEM_L2 - d * d) / (2 * GOLEM_L1 * GOLEM_L2), -1, 1));
  const flex = Math.PI - B;
  el.rotation.set(-flex, 0, 0);
  const hy = -GOLEM_L1 - GOLEM_L2 * Math.cos(flex), hz = GOLEM_L2 * Math.sin(flex), hl = Math.hypot(hy, hz);
  const a = hy / hl, b = hz / hl;
  _golM.makeBasis(_golV2.set(0, a, b), _golV3.set(0, -b, a), _golS.set(1, 0, 0));
  const dot = polo.x * v.x + polo.y * v.y + polo.z * v.z;
  _golV2.set(polo.x - v.x * dot, polo.y - v.y * dot, polo.z - v.z * dot);
  if(_golV2.lengthSq() < 1e-5) _golV2.set(1, 0, 0).addScaledVector(v, -v.x);
  _golV2.normalize();
  _golV3.crossVectors(v, _golV2);
  _golM2.makeBasis(v, _golV2, _golV3);
  _golM.transpose();
  _golM2.multiply(_golM);
  sh.quaternion.setFromRotationMatrix(_golM2);
}

function golIKPierna(hip, knee, ankle, z, y){
  const d = clamp(Math.hypot(z, y), 4, GOLEM_P1 + GOLEM_P2 - 0.05);
  const a = Math.atan2(z, -y);
  const alfa = Math.acos(clamp((GOLEM_P1 * GOLEM_P1 + d * d - GOLEM_P2 * GOLEM_P2) / (2 * GOLEM_P1 * d), -1, 1));
  const beta = Math.acos(clamp((GOLEM_P2 * GOLEM_P2 + d * d - GOLEM_P1 * GOLEM_P1) / (2 * GOLEM_P2 * d), -1, 1));
  const t1 = -(a + alfa), t2 = alfa + beta;
  hip.rotation.x = t1; knee.rotation.x = t2; ankle.rotation.x = -(t1 + t2);
}

// =====================================================================
//  POSES
// =====================================================================
function golPoseBase(){
  return {pelY: -1.5, torX: 0.1, torY: 0, torZ: 0, headX: 0, headY: 0, jaw: 0,
    lx: -47, ly: -21, lz: 10, rx: 47, ry: -21, rz: 10,
    plx: -0.6, ply: 0, plz: -0.8, prx: 0.6, pry: 0, prz: -0.8,
    pieLz: 0, pieLy: 0, pieRz: 0, pieRy: 0};
}

const _golObj = new THREE.Vector3(), _golPolo = new THREE.Vector3();
function golAplicar(ud, P){
  ud.pelvis.position.y = GOLEM_PELVIS_Y + P.pelY;
  ud.torso.rotation.set(P.torX, P.torY, P.torZ);
  ud.head.rotation.set(P.headX, P.headY, 0);
  ud.jaw.rotation.x = P.jaw;
  const cadera = GOLEM_PELVIS_Y + P.pelY - 2;
  golIKPierna(ud.legL, ud.kneeL, ud.ankleL, P.pieLz, GOLEM_SUELA + P.pieLy - cadera);
  golIKPierna(ud.legR, ud.kneeR, ud.ankleR, P.pieRz, GOLEM_SUELA + P.pieRy - cadera);
  golIKBrazo(ud.armL, ud.elbL, _golObj.set(P.lx, P.ly, P.lz), _golPolo.set(P.plx, P.ply, P.plz));
  golIKBrazo(ud.armR, ud.elbR, _golObj.set(P.rx, P.ry, P.rz), _golPolo.set(P.prx, P.pry, P.prz));
}

function golPoseDormida(){
  const P = golPoseBase();
  P.pelY = -12; P.torX = 0.5; P.headX = 0.4; P.lx = -42; P.rx = 42; P.ly = P.ry = -20; P.lz = P.rz = 30;
  return P;
}

// =====================================================================
//  PARTÍCULAS PROPIAS
// =====================================================================
function golCrearPool(geo, mat, n){
  const inst = new THREE.InstancedMesh(geo, mat, n);
  inst.frustumCulled = false;
  _golM.makeScale(0, 0, 0);
  const q = [];
  for(let i = 0; i < n; i++){
    inst.setMatrixAt(i, _golM);
    q.push({vivo: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, vida: 1, r: 1, giro: 0});
  }
  return {inst, q, i: 0};
}

function golEmitir(pool, x, y, z, vx, vy, vz, r, vida){
  const p = pool.q[pool.i];
  pool.i = (pool.i + 1) % pool.q.length;
  p.vivo = true; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz;
  p.r = r; p.t = 0; p.vida = vida; p.giro = rnd(-8, 8);
}

function golMoverPool(pool, dt, tipo){
  const lim = ARENA.mitad - 3;
  for(let i = 0; i < pool.q.length; i++){
    const p = pool.q[i];
    let s = 0;
    if(p.vivo){
      p.t += dt;
      const k = p.t / p.vida;
      if(k >= 1) p.vivo = false;
      else {
        if(tipo === 1){ p.vx *= 1 - 2 * dt; p.vz *= 1 - 2 * dt; p.vy *= 1 - 1.2 * dt; }
        else p.vy -= (tipo === 0 ? GOLEM_GRAV : 90) * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if(p.y < 1){ p.y = 1; p.vy = Math.abs(p.vy) * 0.35; p.vx *= 0.6; p.vz *= 0.6; }
        const margen = tipo === 1 ? p.r * 1.8 : p.r;
        p.x = clamp(p.x, -lim + margen, lim - margen); p.z = clamp(p.z, -lim + margen, lim - margen);
        s = tipo === 1 ? p.r * (0.5 + 1.2 * k) * (1 - golSuave((k - 0.55) / 0.45)) : p.r * (1 - golSuave((k - 0.7) / 0.3));
      }
    }
    _golQ.setFromEuler(_golE.set(p.t * p.giro, p.t * p.giro * 0.7, 0));
    _golM.compose(_golV.set(p.x, p.y, p.z), _golQ, _golS.set(s, s, s));
    pool.inst.setMatrixAt(i, _golM);
  }
  pool.inst.instanceMatrix.needsUpdate = true;
}

function golCrearMundo(){
  const grupo = new THREE.Group();
  const grava = golCrearPool(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({color: 0x77736a, flatShading: true, roughness: 1}), 110);
  const polvo = golCrearPool(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({color: 0xb7a98e, transparent: true, opacity: 0.38, depthWrite: false}), 80);
  const chispas = golCrearPool(new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial({color: 0xffe14a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false}), 60);
  grupo.add(grava.inst, polvo.inst, chispas.inst);
  scene.add(grupo);
  return {grupo, grava, polvo, chispas};
}

function golNube(M, x, z, n, r, fuerza){
  for(let i = 0; i < n; i++){
    const a = rnd(0, Math.PI * 2), v = rnd(0.4, 1) * fuerza;
    golEmitir(M.polvo, x + Math.cos(a) * r * 0.4, 3, z + Math.sin(a) * r * 0.4, Math.cos(a) * v, rnd(8, 24), Math.sin(a) * v, rnd(r * 0.25, r * 0.5), rnd(0.7, 1.2));
  }
}

function golEsquirlas(M, x, y, z, n, fuerza){
  for(let i = 0; i < n; i++){
    const a = rnd(0, Math.PI * 2), v = rnd(0.3, 1) * fuerza;
    golEmitir(M.grava, x, y, z, Math.cos(a) * v, rnd(0.4, 1.3) * fuerza, Math.sin(a) * v, rnd(1.4, 3.8), rnd(0.8, 1.5));
  }
}

function golDestellos(M, x, y, z, n, fuerza){
  for(let i = 0; i < n; i++){
    const a = rnd(0, Math.PI * 2), v = rnd(0.3, 1) * fuerza;
    golEmitir(M.chispas, x, y, z, Math.cos(a) * v, rnd(-0.2, 1) * fuerza, Math.sin(a) * v, rnd(1.2, 2.8), rnd(0.35, 0.8));
  }
}

// =====================================================================
//  EFECTOS SUELTOS
// =====================================================================
function golAnillo(x, z, r, color){
  const lim = ARENA.mitad - Math.max(Math.abs(x), Math.abs(z)) - 2;
  if(lim > 6) ring(x, z, Math.min(r, lim), color);
}
function golEstallido(x, y, z, r, color, vida){
  const lim = ARENA.mitad - Math.max(Math.abs(x), Math.abs(z)) - 2;
  if(lim > 6) boom(x, y, z, Math.min(r, lim), color, vida);
}

// =====================================================================
//  GRIETAS DE SUELO ORGÁNICAS (v3)
//  — Zigzag fuerte, ramificaciones, borde oscuro + fosa + labio elevado
//    y núcleo luminoso. Se construye en el plano XZ del suelo.
// =====================================================================
function golGrietas(x, z, radio, vida){
  const lim = ARENA.mitad - Math.max(Math.abs(x), Math.abs(z)) - 3;
  radio = Math.min(radio, lim);
  if(radio < 8) return;

  const grp = new THREE.Group();
  grp.position.set(x, 0, z);

  const matBorde = new THREE.MeshBasicMaterial({color: 0x1c1710, transparent: true, opacity: 0.92, depthWrite: false});
  const matFosa  = new THREE.MeshBasicMaterial({color: 0x060402, transparent: true, opacity: 0.98, depthWrite: false});
  const matLuz   = new THREE.MeshBasicMaterial({color: GOLEM_CFG.colorEnergia, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false});
  const matLabio = new THREE.MeshStandardMaterial({color: 0x8a8175, flatShading: true, roughness: 0.95});

  // Trazado de una fisura: polilínea en zigzag que se va ramificando.
  // Cada tramo añade un prisma con borde oscuro, fosa negra, labio y núcleo.
  const tramos = [];
  const dibujarRama = (x0, z0, ang, largo, ancho, prof, acumulada) => {
    let px = x0, pz = z0, angActual = ang, restante = largo, anchoActual = ancho;
    let distAcum = acumulada;
    while(restante > 1.5){
      // giro irregular fuerte → sensación de roca quebrada real
      angActual += rnd(-0.75, 0.75);
      // a veces un tramo corto con giro casi recto (fractura joven)
      const seg = Math.min(restante, rnd(anchoActual * 2.2, anchoActual * 4.6) + 3.5);
      const nx = px + Math.cos(angActual) * seg;
      const nz = pz + Math.sin(angActual) * seg;
      const dx = nx - px, dz = nz - pz;
      const len = Math.hypot(dx, dz);
      const rot = -Math.atan2(dz, dx);
      const cx = (px + nx) * 0.5, cz = (pz + nz) * 0.5;

      // cuña: cada tramo es más fino cuanto más lejos del centro
      const afinar = clamp(1 - distAcum / (radio * 1.05), 0.12, 1);
      const aAct = anchoActual * afinar;
      const alto = 0.5 + prof * 0.6;

      // 1) borde oscuro (silueta de la grieta)
      const mBorde = new THREE.Mesh(new THREE.BoxGeometry(len + 1.2, 0.3, aAct * 2.4), matBorde);
      mBorde.position.set(cx, 0.32, cz);
      mBorde.rotation.y = rot;
      grp.add(mBorde);

      // 2) fosa negra (profundidad)
      const mFosa = new THREE.Mesh(new THREE.BoxGeometry(len + 0.4, 0.32, aAct * 1.35), matFosa);
      mFosa.position.set(cx, 0.36, cz);
      mFosa.rotation.y = rot;
      grp.add(mFosa);

      // 3) labio elevado (tierra levantada en el borde)
      const labio = new THREE.Mesh(new THREE.BoxGeometry(len, alto, aAct * 0.5), matLabio);
      labio.position.set(cx + Math.sin(rot) * aAct * 1.55, 0.32 + alto * 0.4, cz - Math.cos(rot) * aAct * 1.55);
      labio.rotation.y = rot;
      labio.rotation.z = rnd(-0.1, 0.1);
      grp.add(labio);
      const labio2 = new THREE.Mesh(new THREE.BoxGeometry(len, alto * 0.85, aAct * 0.45), matLabio);
      labio2.position.set(cx - Math.sin(rot) * aAct * 1.55, 0.32 + alto * 0.35, cz + Math.cos(rot) * aAct * 1.55);
      labio2.rotation.y = rot;
      labio2.rotation.z = rnd(-0.1, 0.1);
      grp.add(labio2);

      // 4) núcleo luminoso interior (solo en la primera mitad del recorrido)
      if(distAcum < radio * 0.72){
        const mLuz = new THREE.Mesh(new THREE.BoxGeometry(len * 0.94, 0.2, aAct * 0.55), matLuz);
        mLuz.position.set(cx, 0.55, cz);
        mLuz.rotation.y = rot;
        grp.add(mLuz);
        tramos.push({m: mLuz, orden: distAcum / radio});
      }

      // ramificaciones: aparecen a partir del 25 % del recorrido, más finas y cortas
      if(prof < 2 && distAcum > radio * 0.22 && Math.random() < 0.6){
        const lado = Math.random() < 0.5 ? 1 : -1;
        dibujarRama(nx, nz, angActual + lado * rnd(0.6, 1.2), restante * rnd(0.35, 0.6),
                    anchoActual * 0.7, prof + 1, distAcum);
      }

      px = nx; pz = nz;
      anchoActual *= rnd(0.82, 0.94);
      restante -= seg;
      distAcum += seg;
    }
  };

  // fisura principal del centro hacia afuera
  const nRamas = 3 + Math.floor(rnd(0, 2.5));      // 3–5 fisuras principales
  const fase = rnd(0, Math.PI * 2);
  for(let i = 0; i < nRamas; i++){
    const ang = fase + (i / nRamas) * Math.PI * 2 + rnd(-0.28, 0.28);
    dibujarRama(0, 0, ang, radio * rnd(0.85, 1.0), rnd(4.2, 6.8), 0, 0);
  }

  // segunda corona de fisuras más cortas entre las principales
  for(let i = 0; i < nRamas; i++){
    const ang = fase + (i / nRamas) * Math.PI * 2 + Math.PI / nRamas + rnd(-0.2, 0.2);
    dibujarRama(0, 0, ang, radio * rnd(0.35, 0.6), rnd(2.8, 4.4), 1, radio * 0.15);
  }

  // cráter central irregular (discos y prisma central)
  const crMat = new THREE.MeshBasicMaterial({color: 0x050302, transparent: true, opacity: 0.98, depthWrite: false});
  const crGeo = new THREE.CircleGeometry(radio * 0.22, 14);
  const cr = new THREE.Mesh(crGeo, crMat);
  cr.rotation.x = -Math.PI / 2; cr.position.y = 0.42;
  cr.scale.set(1, 0.72, 1);
  grp.add(cr);

  const crLuz = new THREE.Mesh(new THREE.CircleGeometry(radio * 0.09, 12),
    new THREE.MeshBasicMaterial({color: GOLEM_CFG.colorEnergia, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false}));
  crLuz.rotation.x = -Math.PI / 2; crLuz.position.y = 0.62;
  grp.add(crLuz);

  // animación: se abre rápidamente y luego se va apagando (lava que enfría)
  addFx(grp, vida, (o, p) => {
    const abrir = golSuave(clamp(p / 0.18, 0, 1));
    const enfriar = clamp((p - 0.45) / 0.55, 0, 1);
    const desvanece = golSuave(clamp((p - 0.62) / 0.38, 0, 1));
    o.scale.set(golMix(0.35, 1, abrir), 1, golMix(0.35, 1, abrir));

    matBorde.opacity = 0.92 * (1 - desvanece * 0.85);
    matFosa.opacity = 0.98 * (1 - desvanece * 0.75);
    matLabio.opacity = 1;

    // las luces se apagan primero (centro → borde) y parpadean
    const parpadeo = 0.82 + 0.18 * Math.sin(p * 42);
    const caida = 1 - enfriar;
    matLuz.opacity = caida * parpadeo;
    for(const tr of tramos){
      const delay = tr.orden * 0.3;
      const k = clamp((p - delay) / 0.9, 0, 1);
      tr.m.material.opacity = (1 - k) * caida * parpadeo;
    }
    crLuz.material.opacity = (1 - enfriar) * parpadeo;
    crLuz.scale.setScalar(1 + enfriar * 0.6);
    crMat.opacity = 0.98 * (1 - desvanece * 0.7);
  });
}

// =====================================================================
//  ENTRADA: surgir, reunirse, ensamblarse y despertar
// =====================================================================
function golElegirPunto(){
  const lim = ARENA.mitad - GOLEM_CFG.margenMuro;
  let mejor = null, md = -1;
  for(let i = 0; i < 30; i++){
    const x = rnd(-lim, lim), z = rnd(-lim, lim);
    const d = Math.hypot(x - npc.x, z - npc.z);
    if(d > md){ md = d; mejor = {x, z}; }
    if(d >= 120) return {x, z};
  }
  return mejor;
}

function golPrepararEntrada(e){
  const ud = e.mesh.userData, M = e.golemMundo;
  golAplicar(ud, golPoseDormida());
  e.mesh.position.set(e.x, 0, e.z);
  e.mesh.rotation.y = e.rot;
  e.mesh.updateMatrixWorld(true);

  const huesos = ud.huesos.slice().sort((a, b) => a.orden - b.orden);
  const lim = ARENA.mitad - 24;
  e.golemRocas = huesos.map((h, i) => {
    const malla = h.mallas[0];
    malla.geometry.computeBoundingBox();
    const caja = malla.geometry.boundingBox, centro = new THREE.Vector3(), tam = new THREE.Vector3();
    caja.getCenter(centro); caja.getSize(tam);
    const roca = new THREE.Group();
    for(const m of h.mallas){
      const c = new THREE.Mesh(m.geometry, m.material);
      c.position.copy(centro).multiplyScalar(-1);
      c.castShadow = m.castShadow;
      roca.add(c);
    }
    const fin = centro.clone().applyMatrix4(h.piv.matrixWorld);
    const finQ = new THREE.Quaternion(), finS = new THREE.Vector3();
    h.piv.matrixWorld.decompose(_golV, finQ, finS);
    roca.scale.copy(finS);
    const radio = clamp(Math.max(tam.x, tam.y, tam.z) * finS.x * 0.42, 7, 24);

    const col = (i * 7) % 16, fil = Math.floor(col / 4);
    const ox = clamp(-lim + ((col % 4) + rnd(0.15, 0.85)) * lim / 2, -lim, lim);
    const oz = clamp(-lim + (fil + rnd(0.15, 0.85)) * lim / 2, -lim, lim);
    const ang = i * 2.4 + rnd(-0.3, 0.3), rad = 16 + (i % 4) * 12;
    roca.position.set(ox, -radio * 2, oz);
    roca.rotation.set(rnd(-3, 3), rnd(-3, 3), rnd(-3, 3));
    roca.visible = false;
    M.grupo.add(roca);
    return {
      g: roca, fin, finQ, radio, orden: i,
      ox, oz, retraso: i * 0.065 + rnd(0, 0.1),
      sx: clamp(e.x + Math.cos(ang) * rad, -lim, lim), sz: clamp(e.z + Math.sin(ang) * rad, -lim, lim),
      fase: 0, vx: 0, vy: 0, vz: 0, gx: rnd(-7, 7), gz: rnd(-7, 7),
      desde: new THREE.Vector3(), desdeQ: new THREE.Quaternion(), rebotes: 0
    };
  });
  e.mesh.visible = false;
}

function golFisicaRoca(e, R, t, dt){
  const M = e.golemMundo, g = R.g, p = g.position;
  if(R.fase === 0){
    if(t < R.retraso) return;
    R.fase = 1; g.visible = true;
    golNube(M, R.ox, R.oz, 4, R.radio * 1.3, 45);
    golEsquirlas(M, R.ox, 3, R.oz, 4, 75);
    golAnillo(R.ox, R.oz, R.radio * 2.2, 0xb7a98e);
    shake = Math.max(shake, 0.24);
  }
  if(R.fase === 1){
    const k = clamp((t - R.retraso) / 0.55, 0, 1);
    p.set(R.ox + Math.sin(t * 60 + R.orden) * 1.4 * (1 - k), golMix(-R.radio, R.radio * 0.8, golSuave(k)), R.oz);
    if(k >= 1){
      R.fase = 2;
      const vuelo = 1.0;
      R.vx = (R.sx - p.x) / vuelo; R.vz = (R.sz - p.z) / vuelo;
      R.vy = (R.radio - p.y + 0.5 * GOLEM_GRAV * vuelo * vuelo) / vuelo;
      golNube(M, R.ox, R.oz, 2, R.radio, 30);
    }
    return;
  }
  R.vy -= GOLEM_GRAV * dt;
  p.x += R.vx * dt; p.y += R.vy * dt; p.z += R.vz * dt;
  g.rotation.x += R.gx * dt; g.rotation.z += R.gz * dt;
  const suelo = R.radio * 0.75;
  if(p.y <= suelo){
    p.y = suelo;
    if(R.vy < -45){
      R.vy = -R.vy * 0.32; R.vx *= 0.45; R.vz *= 0.45; R.gx *= 0.5; R.gz *= 0.5; R.rebotes++;
      golNube(M, p.x, p.z, 2, R.radio, 28);
      shake = Math.max(shake, 0.14);
    } else R.vy = 0;
    const roce = Math.max(0, 1 - 6 * dt);
    R.vx *= roce; R.vz *= roce; R.gx *= roce; R.gz *= roce;
  }
  const lim = ARENA.mitad - R.radio;
  if(Math.abs(p.x) > lim){ p.x = clamp(p.x, -lim, lim); R.vx *= -0.4; }
  if(Math.abs(p.z) > lim){ p.z = clamp(p.z, -lim, lim); R.vz *= -0.4; }
}

function golEntrada(e, ud, dt){
  const M = e.golemMundo, C = GOLEM_CFG;
  e.golemT += dt;
  const t = e.golemT;
  const tArma = C.durSurgir, nRocas = ud.huesos.length;
  const tEnc = tArma + (nRocas - 1) * C.pasoEnsamble + C.durPieza + 0.1;
  const tDes = tEnc + C.durEncender, tFin = tDes + C.durDespertar;

  if(e.golemRocas){
    for(const R of e.golemRocas){
      if(R.fase < 3 && t >= tArma + R.orden * C.pasoEnsamble){
        R.fase = 3; R.g.visible = true;
        R.desde.copy(R.g.position); R.desdeQ.copy(R.g.quaternion);
        golNube(M, R.desde.x, R.desde.z, 2, R.radio, 22);
      }
      if(R.fase < 3) golFisicaRoca(e, R, t, dt);
      else if(R.fase === 3){
        const k = clamp((t - tArma - R.orden * C.pasoEnsamble) / C.durPieza, 0, 1);
        const s = golSuave(k), rebote = k > 0.75 ? Math.sin((k - 0.75) * 4 * Math.PI) * 2.5 * (1 - k) * 4 : 0;
        R.g.position.lerpVectors(R.desde, R.fin, s);
        R.g.position.y += Math.sin(k * Math.PI) * 38 + rebote;
        R.g.quaternion.copy(R.desdeQ).slerp(R.finQ, golSuave(k * 1.15));
        if(Math.random() < dt * 14) golDestellos(M, R.g.position.x, R.g.position.y, R.g.position.z, 1, 22);
        if(k >= 1){
          R.fase = 4;
          R.g.position.copy(R.fin); R.g.quaternion.copy(R.finQ);
          golDestellos(M, R.fin.x, R.fin.y, R.fin.z, 5, 60);
          golEsquirlas(M, R.fin.x, R.fin.y, R.fin.z, 2, 55);
          shake = Math.max(shake, 0.2);
        }
      }
    }
    if(t > tArma && t < tEnc && Math.random() < dt * 40){
      const a = rnd(0, Math.PI * 2), r = rnd(35, 60);
      golEmitir(M.grava, e.x + Math.cos(a) * r, rnd(2, 10), e.z + Math.sin(a) * r, -Math.sin(a) * 70 - Math.cos(a) * 30, rnd(90, 170), Math.cos(a) * 70 - Math.sin(a) * 30, rnd(1.2, 3), 0.9);
    }
    if(t >= tEnc){
      for(const R of e.golemRocas) M.grupo.remove(R.g);
      e.golemRocas = null;
      e.mesh.visible = true;
      golNube(M, e.x, e.z, 14, 30, 70);
      golGrietas(e.x, e.z, 65, 2.6);
      shake = Math.max(shake, 0.4);
    }
  }

  const P = golPoseDormida();
  if(t >= tEnc && t < tDes){
    const k = (t - tEnc) / C.durEncender;
    ud.matBrillo.forEach((m, i) => {
      const w = golTramo(k, i * 0.24, i * 0.24 + 0.3);
      m.emissiveIntensity = w * (1.15 + Math.max(0, Math.sin((k - i * 0.24) * 14)) * 0.8 * (1 - k));
    });
    ud.matLetra.emissiveIntensity = ud.matBrillo[2].emissiveIntensity;
    ud.matHalo.opacity = 0.42 * golTramo(k, 0.45, 0.8);
    P.torX += Math.sin(t * 40) * 0.012 * k;
    if(Math.random() < dt * 30) golDestellos(M, e.x + rnd(-30, 30), rnd(20, 90), e.z + rnd(-30, 30), 1, 30);
  } else if(t >= tDes){
    const k = clamp((t - tDes) / C.durDespertar, 0, 1);
    golEncendido(ud, 1.15, 0.42);
    const sube = golTramo(k, 0, 0.35), ruge = golTramo(k, 0.28, 0.45) * (1 - golTramo(k, 0.82, 1));
    const B = golPoseBase();
    for(const key in P) P[key] = golMix(P[key], B[key], sube);
    P.torX = golMix(P.torX, -0.24, ruge); P.headX = golMix(P.headX, -0.42, ruge); P.jaw = 0.55 * ruge;
    P.pelY -= 5 * ruge;
    P.lx = golMix(P.lx, -76, ruge); P.rx = golMix(P.rx, 76, ruge);
    P.ly = golMix(P.ly, 34, ruge); P.ry = golMix(P.ry, 34, ruge);
    P.lz = golMix(P.lz, 4, ruge); P.rz = golMix(P.rz, 4, ruge);
    const tiembla = Math.sin(t * 46) * ruge;
    P.headY = tiembla * 0.09; P.ly += tiembla * 2; P.ry -= tiembla * 2;
    if(!e.golemRugio && k >= 0.36){
      e.golemRugio = true;
      golAnillo(e.x, e.z, 120, C.colorEnergia); golAnillo(e.x, e.z, 70, 0xffffff);
      golEstallido(e.x, 90, e.z, 70, C.colorEnergia, 0.45);
      golNube(M, e.x, e.z, 18, 34, 110);
      golEsquirlas(M, e.x, 4, e.z, 22, 110);
      golDestellos(M, e.x, 70, e.z, 24, 110);
    }
    if(ruge > 0.4) shake = Math.max(shake, 0.45 * ruge);
  }
  e.golemPose = P;
  golAplicar(ud, P);

  if(t >= tFin){
    e.golemFase = 'acechar';
    e.estado = undefined;
    e.invulnerable = false;
    e.ignoradoPorColoso = false;
    e.golemCd = 0.4;
    if(e.lab){ e.lastPct = -1; syncEntLabel(e); e.lab.visible = true; }
  }
}

function golEncendido(ud, intensidad, halo){
  for(const m of ud.matBrillo) m.emissiveIntensity = intensidad;
  ud.matLetra.emissiveIntensity = intensidad;
  ud.matHalo.opacity = halo;
}

// =====================================================================
//  COMBATE
// =====================================================================
const GOLEM_ESTILOS = ['recto', 'gancho', 'martillo'];

function golGolpeEnMundo(e, ud, lado, out){
  const brazo = lado === 'L' ? ud.fistL : ud.fistR;
  return out.set(0, -9, 4).applyMatrix4(brazo.matrixWorld);
}

function golemGolpearConPuno(e, lado){
  const dmg = GOLEM_CFG.dmg;
  const ud = e.mesh.userData, M = e.golemMundo;
  e.mesh.updateMatrixWorld(true);
  const punto = golGolpeEnMundo(e, ud, lado, new THREE.Vector3());
  const lim = ARENA.mitad - 6;
  const hx = clamp(punto.x, -lim, lim), hz = clamp(punto.z, -lim, lim), hy = Math.max(6, punto.y);
  let acierto = false;

  if(typeof npc !== 'undefined' && npc && !npc.dead){
    const distBoss = Math.hypot(npc.x - e.x, npc.z - e.z);
    if(distBoss <= GOLEM_CFG.r + 36 + GOLEM_CFG.rng + 18){
      acierto = true;
      hurtNpc(dmg);
      golEstallido(hx, hy, hz, 34, GOLEM_CFG.colorEnergia, 0.28);
      golDestellos(M, hx, hy, hz, 18, 120);
      golEsquirlas(M, hx, hy, hz, 14, 90);
      golNube(M, hx, hz, 6, 16, 50);
    }
  }

  if(e.golemEstilo === 'martillo'){
    golAnillo(hx, hz, 72, GOLEM_CFG.colorEnergia); golAnillo(hx, hz, 40, 0xffffff);
    golGrietas(hx, hz, 48, 1.8);
    golNube(M, hx, hz, 12, 26, 85);
    golEsquirlas(M, hx, 3, hz, 16, 100);
  } else {
    golAnillo(hx, hz, 44, acierto ? GOLEM_CFG.colorEnergia : 0xb7a98e);
    golNube(M, hx, hz, 4, 14, 45);
  }
  shake = Math.max(shake, e.golemEstilo === 'martillo' ? 0.5 : 0.32);
}

function golPoseGolpe(e, ud, P){
  const p = clamp(e.golemTimer / GOLEM_CFG.durGolpe, 0, 1), imp = GOLEM_CFG.momentoImpacto;
  const izq = e.golemLado === 'L', s = izq ? -1 : 1, est = e.golemEstilo;
  const prep = golTramo(p, 0, 0.36), baja = Math.pow(clamp((p - 0.36) / (imp - 0.36), 0, 1), 1.8);
  const vuelve = golTramo(p, 0.7, 1);
  const peso = prep * (1 - vuelve);

  if(est === 'recto'){
    P.torY += s * (0.45 * prep - 0.85 * baja) * (1 - vuelve);
    P.torX = golMix(P.torX, golMix(-0.05, 0.34, baja), peso);
    P.pelY = golMix(P.pelY, -4 - 2 * baja, peso);
  } else if(est === 'gancho'){
    P.torY += s * (0.62 * prep - 1.15 * baja) * (1 - vuelve);
    P.torZ += -s * 0.14 * baja * (1 - vuelve);
    P.torX = golMix(P.torX, golMix(0.05, 0.3, baja), peso);
    P.pelY = golMix(P.pelY, -5, peso);
  } else {
    P.torY += s * (0.22 * prep - 0.4 * baja) * (1 - vuelve);
    P.torX = golMix(P.torX, golMix(-0.32, 0.52, baja), peso);
    P.pelY = golMix(P.pelY, golMix(1, -10, baja), peso);
  }
  P.headX = golMix(-0.15, 0.1, baja) * peso;
  P.headY = -P.torY * 0.6;
  P.jaw = 0.35 * baja * (1 - vuelve);
  if(izq) P.pieRz += 9 * peso; else P.pieLz += 9 * peso;

  golAplicar(ud, P);
  e.mesh.updateMatrixWorld(true);
  let wx, wz, wy = est === 'martillo' ? 72 : 56;
  if(npc && !npc.dead){
    const dx = e.x - npc.x, dz = e.z - npc.z, d = Math.hypot(dx, dz) || 1;
    wx = npc.x + dx / d * 24; wz = npc.z + dz / d * 24;
  } else {
    wx = e.x + Math.sin(e.rot) * 70; wz = e.z + Math.cos(e.rot) * 70; wy = 14;
  }
  const tope = ARENA.mitad - 24;
  const meta = ud.torso.worldToLocal(_golV3.set(clamp(wx, -tope, tope), wy, clamp(wz, -tope, tope)));
  const mx = meta.x, my = meta.y, mz = meta.z;

  let ax, ay, az, cx, cy, cz;
  if(est === 'recto'){ ax = s * 50; ay = 24; az = -30; cx = s * 40; cy = 34; cz = 14; }
  else if(est === 'gancho'){ ax = s * 80; ay = 36; az = -8; cx = s * 82; cy = 44; cz = 52; }
  else { ax = s * 34; ay = 96; az = -10; cx = s * 30; cy = 98; cz = 46; }

  const bx = izq ? P.lx : P.rx, by = izq ? P.ly : P.ry, bz = izq ? P.lz : P.rz;
  let x = golMix(bx, ax, prep), y = golMix(by, ay, prep), z = golMix(bz, az, prep);
  if(p > 0.36){
    const q = baja, v = 1 - q;
    x = v * v * ax + 2 * v * q * cx + q * q * mx;
    y = v * v * ay + 2 * v * q * cy + q * q * my;
    z = v * v * az + 2 * v * q * cz + q * q * mz;
  }
  x = golMix(x, bx, vuelve); y = golMix(y, by, vuelve); z = golMix(z, bz, vuelve);

  const polo = golTramo(p, 0, 0.3) * (1 - vuelve);
  if(izq){
    P.lx = x; P.ly = y; P.lz = z;
    P.plx = golMix(-0.6, -1, polo); P.ply = golMix(0, est === 'gancho' ? 0.5 : 0, polo); P.plz = golMix(-0.8, -0.4, polo);
    P.rx += 6 * peso; P.rz += 16 * peso; P.ry += 8 * peso;
  } else {
    P.rx = x; P.ry = y; P.rz = z;
    P.prx = golMix(0.6, 1, polo); P.pry = golMix(0, est === 'gancho' ? 0.5 : 0, polo); P.prz = golMix(-0.8, -0.4, polo);
    P.lx -= 6 * peso; P.lz += 16 * peso; P.ly += 8 * peso;
  }

  if(p < imp){
    const a = ud.avisoPuno, k = golSuave(p / imp);
    a.visible = true;
    const local = e.mesh.worldToLocal(_golV2.set(clamp(wx, -tope, tope), 1.4, clamp(wz, -tope, tope)));
    a.position.copy(local);
    a.scale.setScalar(golMix(1.5, 0.75, k));
    a.material.opacity = 0.25 + 0.5 * k;
  }
}

function golPieMarcha(fase){
  fase = fase - Math.floor(fase);
  if(fase < GOLEM_APOYO) return {z: GOLEM_ZANCADA / 2 - GOLEM_ZANCADA * (fase / GOLEM_APOYO), y: 0, apoyo: true};
  const u = (fase - GOLEM_APOYO) / (1 - GOLEM_APOYO);
  return {z: -GOLEM_ZANCADA / 2 + GOLEM_ZANCADA * golSuave(u), y: Math.sin(u * Math.PI) * 9, apoyo: false};
}

function golAnimar(e, ud, dt, movido, bossVivo){
  const M = e.golemMundo, t = e.t;
  const P = golPoseBase();

  e.golemAndar += ((movido > 0.001 ? 1 : 0) - e.golemAndar) * Math.min(1, dt * 5);
  const w = e.golemAndar;
  e.golemPaso += movido / GOLEM_CFG.escala * GOLEM_APOYO / GOLEM_ZANCADA;
  const L = golPieMarcha(e.golemPaso), R = golPieMarcha(e.golemPaso + 0.5);
  P.pieLz = L.z * w; P.pieLy = L.y * w; P.pieRz = R.z * w; P.pieRy = R.y * w;
  const onda = Math.sin(e.golemPaso * Math.PI * 2);
  P.pelY += (-2.2 * Math.abs(Math.cos(e.golemPaso * Math.PI * 2)) + 0.6) * w;
  P.torZ = onda * 0.085 * w;
  P.torY = Math.cos(e.golemPaso * Math.PI * 2) * 0.13 * w;
  P.torX += 0.08 * w;
  P.lz -= Math.cos(e.golemPaso * Math.PI * 2) * 17 * w; P.rz += Math.cos(e.golemPaso * Math.PI * 2) * 17 * w;
  P.headY = -P.torY * 0.7;

  if(w > 0.6){
    for(const [pie, clave, lado] of [[L, 'golemApoyoL', -1], [R, 'golemApoyoR', 1]]){
      if(pie.apoyo && !e[clave]){
        const k = GOLEM_CFG.escala, ox = lado * 15 * k, oz = pie.z * k;
        const x = e.x + ox * Math.cos(e.rot) + oz * Math.sin(e.rot), z = e.z - ox * Math.sin(e.rot) + oz * Math.cos(e.rot);
        golNube(M, x, z, 5, 15, 40);
        golEsquirlas(M, x, 2, z, 3, 45);
        golAnillo(x, z, 24, 0xb7a98e);
        shake = Math.max(shake, 0.16);
      }
      e[clave] = pie.apoyo;
    }
  }

  const quieto = 1 - w, resp = Math.sin(t * 1.9);
  P.pelY += resp * 0.7 * quieto;
  P.torX += resp * 0.022;
  P.ly += resp * 1.5 * quieto; P.ry += resp * 1.5 * quieto;
  P.headY += Math.sin(t * 0.7) * 0.22 * quieto * (e.golemFase === 'golpe' ? 0 : 1);
  P.jaw = Math.max(0, Math.sin(t * 0.9)) * 0.08;

  if(!bossVivo){
    const c = golTramo(Math.sin(t * 0.8), 0.2, 0.7);
    const a = Math.max(0, Math.sin(t * 11)), b = Math.max(0, -Math.sin(t * 11));
    P.lx = golMix(P.lx, -16 - 20 * a, c); P.ly = golMix(P.ly, 30, c); P.lz = golMix(P.lz, 34 + 12 * a, c);
    P.rx = golMix(P.rx, 16 + 20 * b, c); P.ry = golMix(P.ry, 30, c); P.rz = golMix(P.rz, 34 + 12 * b, c);
    P.torX -= 0.18 * c; P.headX -= 0.3 * c; P.jaw += 0.3 * c;
  }

  ud.avisoPuno.visible = false;
  if(e.golemFase === 'golpe') golPoseGolpe(e, ud, P);

  if(e.golemDano > 0){
    const d = e.golemDano / 0.25;
    P.torX -= 0.12 * d; P.torZ += Math.sin(e.golemDano * 60) * 0.06 * d; P.headX -= 0.22 * d; P.jaw += 0.25 * d;
  }

  const enGolpe = e.golemFase === 'golpe' && e.golemTimer / GOLEM_CFG.durGolpe > 0.3 && e.golemTimer / GOLEM_CFG.durGolpe < 0.72;
  const k = Math.min(1, dt * (enGolpe ? 60 : 12)), S = e.golemPose;
  const kPie = Math.min(1, dt * 40);
  for(const key in P) S[key] += (P[key] - S[key]) * (key.startsWith('pie') ? kPie : k);
  golAplicar(ud, S);
}

function golVida(e, ud, dt){
  const M = e.golemMundo, t = e.t;
  if(e.hp < e.golemPrevHp - 0.01){
    if(e.golemDano <= 0){
      golEsquirlas(M, e.x + rnd(-20, 20), rnd(50, 100), e.z + rnd(-20, 20), 5, 60);
      golDestellos(M, e.x, rnd(60, 100), e.z, 4, 55);
    }
    e.golemDano = 0.25;
  }
  e.golemPrevHp = e.hp;
  if(e.golemDano > 0) e.golemDano -= dt;

  const herido = e.hp < e.max * 0.35;
  let brillo = 1.1 + Math.sin(t * (herido ? 9 : 2.2)) * (herido ? 0.45 : 0.18);
  if(e.golemFase === 'golpe') brillo += 0.9 * golTramo(e.golemTimer / GOLEM_CFG.durGolpe, 0, GOLEM_CFG.momentoImpacto);
  if(e.golemDano > 0) brillo += 1.2 * e.golemDano / 0.25;
  golEncendido(ud, brillo, 0.3 + Math.sin(t * 2.2) * 0.07 + (brillo - 1.1) * 0.15);
  const pulso = 1 + (brillo - 1.1) * 0.25;
  ud.haloNucleo.scale.set(pulso, pulso, 0.45);

  if(herido && Math.random() < dt * 6) golEmitir(M.grava, e.x + rnd(-35, 35), rnd(45, 100), e.z + rnd(-30, 30), 0, -10, 0, rnd(1.2, 2.6), 0.9);
  if(Math.random() < dt * 3) golEmitir(M.chispas, e.x + rnd(-30, 30), rnd(40, 90), e.z + rnd(-30, 30), rnd(-6, 6), rnd(45, 75), rnd(-6, 6), rnd(0.8, 1.5), 0.9);

  const obj = -ud.torso.rotation.z * 2.2 + Math.sin(t * 2.4) * 0.08;
  e.golemBroteV += ((obj - e.golemBrote) * 90 - e.golemBroteV * 7) * dt;
  e.golemBrote += e.golemBroteV * dt;
  ud.brote.rotation.z = clamp(e.golemBrote, -0.8, 0.8);
  ud.brote.rotation.x = clamp(-ud.torso.rotation.x * 0.5, -0.5, 0.5);
}

// =====================================================================
//  MUERTE
// =====================================================================
function golMorir(e, ud, dt){
  const M = e.golemMundo, C = GOLEM_CFG;
  e.golemT += dt;
  const k = clamp(e.golemT / C.durMuerte, 0, 1);
  const tambalea = golTramo(k, 0, 0.2) * (1 - golTramo(k, 0.3, 0.5));
  const cae = golTramo(k, 0.28, 0.58), carga = golTramo(k, 0.55, 1);

  const P = golPoseBase();
  P.torX = 0.1 - 0.35 * tambalea + 0.42 * cae - 0.55 * carga;
  P.headX = -0.3 * tambalea + 0.45 * cae - 0.95 * carga;
  P.jaw = 0.3 * tambalea + 0.6 * carga;
  P.pelY = -1.5 - 17 * cae;
  P.pieLz = -5 * cae; P.pieRz = 7 * cae;
  P.lx = -47 - 22 * carga; P.rx = 47 + 22 * carga;
  P.ly = -21 - 5 * cae + 40 * carga + 24 * tambalea; P.ry = P.ly;
  P.lz = P.rz = 10 + 22 * cae - 26 * carga;
  const S = e.golemPose, ks = Math.min(1, dt * 14);
  for(const key in P) S[key] += (P[key] - S[key]) * ks;
  golAplicar(ud, S);
  ud.cuerpo.position.set(Math.sin(e.golemT * 71) * 2.2 * carga, 0, Math.cos(e.golemT * 63) * 2.2 * carga);

  const parpadeo = Math.sin(e.golemT * (14 + 60 * carga)) * 0.5 + 0.5;
  golEncendido(ud, 0.4 + parpadeo * (0.8 + 2.4 * carga), 0.15 + 0.6 * carga);
  ud.matLetra.emissiveIntensity = k > 0.18 ? 0 : 2.5 * parpadeo;
  const h = 1 + carga * 1.3;
  ud.haloNucleo.scale.set(h, h, 0.45 * h);

  if(!e.golemCayo && k >= 0.55){
    e.golemCayo = true;
    golNube(M, e.x, e.z, 14, 26, 70);
    golAnillo(e.x, e.z, 55, 0xb7a98e);
    shake = Math.max(shake, 0.45);
  }
  if(carga > 0){
    if(Math.random() < dt * 45){
      const a = rnd(0, Math.PI * 2);
      golEmitir(M.chispas, e.x + Math.cos(a) * 55, rnd(20, 100), e.z + Math.sin(a) * 55, -Math.cos(a) * 110, 30, -Math.sin(a) * 110, rnd(1.4, 2.8), 0.45);
    }
    if(Math.random() < dt * 20) golEmitir(M.grava, e.x + rnd(-40, 40), 3, e.z + rnd(-40, 40), 0, rnd(90, 160), 0, rnd(1.5, 3.5), 0.9);
    shake = Math.max(shake, 0.3 * carga);
  }
  if(k >= 1) golExplotar(e, ud);
}

function golDanoExplosion(dist){
  const C = GOLEM_CFG;
  if(dist > C.explosionRadio) return 0;
  const k = clamp((dist - C.explosionNucleo) / (C.explosionRadio - C.explosionNucleo), 0, 1);
  return Math.round(golMix(C.explosionDmgMax, C.explosionDmgMin, k));
}

function golExplotar(e, ud){
  const C = GOLEM_CFG;
  e.golemExploto = true;
  e.mesh.updateMatrixWorld(true);
  const cy = 70;

  const grupo = new THREE.Group(), trozos = [];
  for(const h of ud.huesos){
    const geo = h.mallas[0].geometry;
    geo.computeBoundingBox();
    const centro = new THREE.Vector3(), tam = new THREE.Vector3();
    geo.boundingBox.getCenter(centro); geo.boundingBox.getSize(tam);
    const roca = new THREE.Group();
    roca.position.copy(centro).applyMatrix4(h.piv.matrixWorld);
    h.piv.matrixWorld.decompose(_golV, roca.quaternion, roca.scale);
    for(const m of h.mallas){
      h.piv.remove(m);
      m.position.copy(centro).multiplyScalar(-1);
      roca.add(m);
    }
    grupo.add(roca);
    let dx = roca.position.x - e.x, dz = roca.position.z - e.z;
    const d = Math.hypot(dx, dz);
    const a = d < 5 ? rnd(0, Math.PI * 2) : Math.atan2(dz, dx) + rnd(-0.4, 0.4);
    const v = rnd(55, 150);
    trozos.push({g: roca, radio: clamp(Math.max(tam.x, tam.y, tam.z) * roca.scale.x * 0.38, 5, 20),
      vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: rnd(60, 190), wx: rnd(-9, 9), wz: rnd(-9, 9), s: roca.scale.x});
  }

  const N = 90;
  const lascas = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({color: 0x6f6b63, flatShading: true, roughness: 1}), N);
  lascas.frustumCulled = false; lascas.castShadow = true;
  const q = [];
  for(let i = 0; i < N; i++){
    const a = rnd(0, Math.PI * 2), v = rnd(40, 210);
    q.push({x: e.x + rnd(-20, 20), y: cy + rnd(-35, 35), z: e.z + rnd(-20, 20), vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: rnd(20, 230), r: rnd(1.6, 6), w: rnd(-10, 10)});
  }
  grupo.add(lascas);

  const vida = 4.2;
  let antes = 0;
  const mats = [ud.matBrillo[0], ud.matBrillo[1], ud.matBrillo[2], ud.matLetra];
  const fisica = (p, radio, dt) => {
    p.vy -= GOLEM_GRAV * dt;
    p.pos.x += p.vx * dt; p.pos.y += p.vy * dt; p.pos.z += p.vz * dt;
    if(p.pos.y < radio){
      p.pos.y = radio;
      p.vy = p.vy < -30 ? -p.vy * 0.34 : 0;
      const roce = Math.max(0, 1 - 4 * dt);
      p.vx *= roce; p.vz *= roce; p.w *= roce; p.wx *= roce; p.wz *= roce;
    }
    const lim = ARENA.mitad - radio * 1.5;
    if(Math.abs(p.pos.x) > lim){ p.pos.x = clamp(p.pos.x, -lim, lim); p.vx *= -0.4; }
    if(Math.abs(p.pos.z) > lim){ p.pos.z = clamp(p.pos.z, -lim, lim); p.vz *= -0.4; }
  };
  for(const t of trozos){ t.pos = t.g.position; t.w = 0; }
  for(const p of q){ p.pos = new THREE.Vector3(p.x, p.y, p.z); p.wx = p.wz = 0; }

  const mover = (o, k) => {
    const t = k * vida, dt = Math.min(0.05, Math.max(0, t - antes)); antes = t;
    const fin = 1 - golSuave((k - 0.72) / 0.28);
    for(const tr of trozos){
      fisica(tr, tr.radio, dt);
      tr.g.rotation.x += tr.wx * dt; tr.g.rotation.z += tr.wz * dt;
      tr.g.scale.setScalar(Math.max(0.001, tr.s * fin));
    }
    for(let i = 0; i < N; i++){
      const p = q[i];
      fisica(p, p.r, dt);
      const s = p.r * fin;
      _golQ.setFromEuler(_golE.set(t * p.w, t * p.w * 0.6, 0));
      _golM.compose(p.pos, _golQ, _golS.set(s, s, s));
      lascas.setMatrixAt(i, _golM);
    }
    lascas.instanceMatrix.needsUpdate = true;
    for(const m of mats) m.emissiveIntensity = Math.max(0, 1.8 * (1 - k * 2.2));
    if(k >= 1 && lascas.dispose) lascas.dispose();
  };
  addFx(grupo, vida, mover);
  mover(grupo, 0);

  const R = C.explosionRadio;
  golEstallido(e.x, cy, e.z, 95, C.colorEnergia, 0.4);
  golEstallido(e.x, cy * 0.6, e.z, R, 0xd9d2c2, 0.6);
  golAnillo(e.x, e.z, R, C.colorEnergia);
  golAnillo(e.x, e.z, R * 0.66, 0xffffff);
  golAnillo(e.x, e.z, R * 0.4, 0xb7a98e);
  golGrietas(e.x, e.z, 80, 3.5);
  golDestello(e.x, cy, e.z);
  golPolvareda(e.x, e.z);
  shake = Math.max(shake, 1);

  if(npc && !npc.dead){
    const dmg = golDanoExplosion(Math.hypot(npc.x - e.x, npc.z - e.z));
    if(dmg > 0){
      hurtNpc(dmg);
      golEstallido(npc.x, 55, npc.z, 40, 0xd9d2c2, 0.3);
    }
  }
  dropEnt(e);
}

function golDestello(x, y, z){
  const g = new THREE.Group();
  const m = new THREE.MeshBasicMaterial({color: 0xfff2a8, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false});
  const bola = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), m);
  const luz = new THREE.PointLight(GOLEM_CFG.colorEnergia, 2.5, 320);
  g.add(bola, luz);
  g.position.set(x, y, z);
  addFx(g, 0.45, (o, p) => {
    bola.scale.setScalar(12 + 55 * golSuave(p));
    m.opacity = 0.9 * (1 - p);
    luz.intensity = 2.5 * (1 - p);
  });
}

function golPolvareda(x, z){
  const g = new THREE.Group(), ps = [];
  const mat = new THREE.MeshBasicMaterial({color: 0xaea38e, transparent: true, opacity: 0.45, depthWrite: false});
  const geo = new THREE.IcosahedronGeometry(1, 0);
  for(let i = 0; i < 26; i++){
    const m = new THREE.Mesh(geo, mat);
    ps.push({m, a: i / 26 * Math.PI * 2 + rnd(-0.2, 0.2), v: rnd(30, 105), h: rnd(14, 65), r: rnd(7, 17)});
    g.add(m);
  }
  const tope = ARENA.mitad - 22;
  addFx(g, 2.4, (o, p) => {
    const s = 1 - Math.pow(1 - p, 2.5);
    for(const q of ps){
      q.m.position.set(clamp(x + Math.cos(q.a) * q.v * s, -tope, tope), 5 + q.h * s, clamp(z + Math.sin(q.a) * q.v * s, -tope, tope));
      q.m.scale.setScalar(Math.max(0.01, q.r * (0.5 + s * 0.7) * (1 - golSuave((p - 0.6) / 0.4))));
    }
    mat.opacity = 0.45 * (1 - p);
  });
}

// =====================================================================
//  ENTIDAD
// =====================================================================
window.ENTIDADES.golem = {
  nombre: 'Gólem',
  alias: ['golem', 'gólem', 'golem de roca', 'gólem de piedra', 'gigante de roca'],
  descripcion: 'gigante de roca que se ensambla; 140 DMG cada 2 s con puños alternados y estalla al morir',
  tipo: 'unidad',
  movimientoPropio: true,
  hp: GOLEM_CFG.hp,
  dmg: GOLEM_CFG.dmg,
  rate: GOLEM_CFG.rate,
  rng: GOLEM_CFG.rng,
  spd: GOLEM_CFG.spd,
  r: GOLEM_CFG.r,
  spawnPadding: GOLEM_CFG.spawnPadding,
  build: buildGolemModel,

  init(e){
    e.golemFase = 'entrada';
    e.estado = 'invocando';
    e.invulnerable = true;
    e.ignoradoPorColoso = true;
    e.golemLado = 'L';
    e.golemNum = 0;
    e.golemEstilo = GOLEM_ESTILOS[0];
    e.golemTimer = 0; e.golemT = 0;
    e.golemImpactado = false;
    e.golemCd = 0.4;
    e.golemPaso = 0; e.golemAndar = 0; e.golemDano = 0;
    e.golemApoyoL = true; e.golemApoyoR = true;
    e.golemBrote = 0; e.golemBroteV = 0;
    e.golemPrevHp = e.hp;
    e.golemRugio = false; e.golemCayo = false; e.golemExploto = false;
    e.busy = true; e.moving = false;

    const punto = golElegirPunto();
    e.x = punto.x; e.z = punto.z;
    e.rot = Math.atan2(npc.x - e.x, npc.z - e.z);
    if(e.lab) e.lab.visible = false;

    e.golemMundo = golCrearMundo();
    e.golemPose = golPoseDormida();
    golEncendido(e.mesh.userData, 0, 0);
    golPrepararEntrada(e);
    shake = Math.max(shake, 0.4);
    log('🪨 Gólem ha sido invocado...');
  },

  onBeforeKill(e){
    if(e.golemFase === 'muriendo') return true;
    e.golemFase = 'muriendo';
    e.estado = 'muriendo';
    e.golemT = 0;
    e.invulnerable = true;
    e.ignoradoPorColoso = true;
    e.hpRespaldo = 0;
    e.mesh.userData.avisoPuno.visible = false;
    return true;
  },

  update(e, dt){
    const ud = e.mesh && e.mesh.userData;
    if(!ud || !e.golemMundo) return;
    const M = e.golemMundo;
    const stepDt = Math.min(dt, 0.05);
    e.busy = true;
    e.moving = false;

    golMoverPool(M.grava, stepDt, 0);
    golMoverPool(M.polvo, stepDt, 1);
    golMoverPool(M.chispas, stepDt, 2);

    if(e.golemFase === 'entrada'){ golEntrada(e, ud, stepDt); return; }
    if(e.golemFase === 'muriendo'){ golMorir(e, ud, stepDt); return; }

    const bossVivo = (typeof npc !== 'undefined' && npc && !npc.dead);
    const x0 = e.x, z0 = e.z;
    const limite = ARENA.mitad - GOLEM_CFG.margenMuro;

    if(bossVivo){
      const dx = npc.x - e.x, dz = npc.z - e.z;
      const dist = Math.hypot(dx, dz) || 0.0001;
      const giro = e.golemFase === 'golpe' && e.golemTimer > GOLEM_CFG.durGolpe * 0.36 ? 1.2 : 2.6;
      e.rot = turn(e.rot, Math.atan2(dx, dz), Math.min(1, stepDt * giro));
      const alcance = GOLEM_CFG.r + 36 + GOLEM_CFG.rng;

      if(e.golemFase === 'acechar'){
        e.golemCd = Math.max(0, e.golemCd - stepDt);
        if(dist > alcance * 0.82){
          e.x += (dx / dist) * GOLEM_CFG.spd * stepDt;
          e.z += (dz / dist) * GOLEM_CFG.spd * stepDt;
          e.moving = true;
        } else if(dist < 66){
          e.x -= (dx / dist) * GOLEM_CFG.spd * stepDt;
          e.z -= (dz / dist) * GOLEM_CFG.spd * stepDt;
        }
        if(e.golemCd <= 0 && dist <= alcance * 0.82){
          e.golemFase = 'golpe';
          e.golemTimer = 0;
          e.golemImpactado = false;
          e.golemEstilo = GOLEM_ESTILOS[e.golemNum % GOLEM_ESTILOS.length];
        }
      }
    }

    e.x = clamp(e.x, -limite, limite);
    e.z = clamp(e.z, -limite, limite);
    const movido = Math.hypot(e.x - x0, e.z - z0);
    e.moving = movido > 0.001;
    e.mesh.position.set(e.x, 0, e.z);
    e.mesh.rotation.y = e.rot;

    if(e.golemFase === 'golpe') e.golemTimer += stepDt;
    golVida(e, ud, stepDt);
    golAnimar(e, ud, stepDt, movido, bossVivo);

    if(e.golemFase === 'golpe'){
      const p = e.golemTimer / GOLEM_CFG.durGolpe;
      if(!e.golemImpactado && p >= GOLEM_CFG.momentoImpacto){
        e.golemImpactado = true;
        golemGolpearConPuno(e, e.golemLado);
      }
      if(p >= 1 || !bossVivo){
        e.golemLado = e.golemLado === 'L' ? 'R' : 'L';
        e.golemNum++;
        e.golemCd = Math.max(0.2, GOLEM_CFG.rate - GOLEM_CFG.durGolpe);
        e.golemFase = 'acechar';
      }
    }
  },

  onDestroy(e){
    const ud = e.mesh && e.mesh.userData;
    if(e.golemMundo){
      const M = e.golemMundo;
      scene.remove(M.grupo);
      for(const pool of [M.grava, M.polvo, M.chispas]){
        pool.inst.geometry.dispose();
        pool.inst.material.dispose();
        if(pool.inst.dispose) pool.inst.dispose();
      }
      e.golemMundo = null;
    }
    e.golemRocas = null;
    if(ud){
      const enEscombros = e.golemExploto ? [ud.matRoca, ud.matLetra, ...ud.matBrillo] : [];
      const geos = new Set(), mats = new Set([ud.matRoca, ud.matLetra, ud.matHalo, ...ud.matBrillo]);
      e.mesh.traverse(o => {
        if(o.geometry) geos.add(o.geometry);
        if(o.material) mats.add(o.material);
      });
      geos.forEach(g => g.dispose());
      mats.forEach(m => { if(!enEscombros.includes(m)) m.dispose(); });
    }
    if(e.lab && e.lab.material) e.lab.material.dispose();
  },

  info(e){
    if(e.golemFase === 'entrada') return 'ensamblándose';
    if(e.golemFase === 'muriendo') return 'sobrecargándose';
    if(e.golemFase === 'golpe') return `${e.golemEstilo} con puño ${e.golemLado === 'L' ? 'izquierdo' : 'derecho'}`;
    return e.moving ? 'avanzando lento' : 'preparando puño';
  }
};