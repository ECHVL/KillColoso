// =====================================================================
//  ENTIDAD GIGANTE: EL LEVIATÁN (leviatan.js) — v9 "Coloso del abismo"
//
//  CÓMO FUNCIONA
//   1) INUNDANDO: el mar sube fuera de la arena y aparecen burbujas al oeste.
//   2) RODEANDO: la cabeza entra por la izquierda y da LEV_CFG.vueltas vueltas.
//      El cuerpo sigue el camino de la cabeza, ondulando: los lomos salen y
//      se hunden; la cola nunca sale.
//   3) EMERGIENDO: la cabeza se alza por el norte y se despliegan las aletas
//      pectorales, unidas al cuello (hombro, codo y abanico articulados).
//   4) ATACANDO: 5 mordiscos; la aleta del lado del golpe se alza y azota.
//   5) HUNDIENDO + ESPERA: rugido final, zambullida y el cuerpo se sumerge.
//   6) El mar se retira y la entidad se elimina.
//
//  SEGURIDAD: la cabeza y el cuello nunca bajan de LEV_CFG.alturaSegura
//  mientras estén sobre la arena o sus muros; cuerpo y aletas van por fuera.
//  UNIÓN: el primer anillo del cuello se ancla SIEMPRE a la nuca, así que
//  cabeza y cuerpo no se separan en ninguna fase.
//  CÁMARA: se aleja un poco (zoomCamara) mientras dura la entidad y luego
//  vuelve sola a su sitio, también si se reinicia la partida.
//
//  AJUSTABLE (LEV_CFG): vueltas, duracionAcecho (tiempo de las vueltas),
//  radioCuerpo (grosor), largoCuerpo, escalaCabeza, oleaje, ondaVertical,
//  zoomCamara (1 = sin alejar) y aletaEn (punto del cuello donde nacen).
//  Si subes radioCuerpo, sube también rutaX, rutaSur y rutaNorte lo mismo.
//
//  El modelo está en el origen (e.x = e.z = 0), así que sus coordenadas
//  locales son las del mundo. Solo usa ayudantes de game.js.
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

const LEV_CFG = {
  // ---- tiempos (segundos) ----
  duracionInundacion: 3.2,
  duracionAcecho: 30.0,    // tiempo total de las vueltas
  vueltas: 4,              // veces que rodea la arena
  duracionEmerger: 2.5,
  duracionHundir: 2.5,
  esperaTrasHundir: 5.0,
  duracionDesvanecerAgua: 2.8,

  // ---- cámara y aletas ----
  zoomCamara: 1.18,        // 1.18 = 18 % más lejos
  aletaEn: 228,            // distancia desde la cabeza donde nacen las aletas

  // ---- combate (sin cambios de equilibrio) ----
  mordiscosTotales: 5,
  dmgPorMordisco: 800,
  intervaloMordisco: 3.0,

  // ---- agua ----
  aguaMinY: -26,
  aguaMaxY: 6.5,
  aguaOpacity: 0.78,
  bordeMuro: 188,          // cara exterior de los muros de game.js
  oleaje: 3.2,             // altura de las olas

  // ---- camino de nado (centro del cuerpo) ----
  rutaX: 260,              // lados este y oeste
  rutaSur: 268,
  rutaNorte: 272,
  radioCurva: 90,

  // ---- cuerpo ----
  largoCuerpo: 2300,       // longitud total
  largoCuello: 270,        // tramo delantero que se alza
  radioCuerpo: 64,         // grosor máximo (radio)
  ondaLateral: 5,          // zigzag de serpiente
  ondaVertical: 42,        // altura de los lomos
  velocidadOnda: 2.3,      // rapidez de la ondulación

  // ---- cabeza ----
  escalaCabeza: 1.28,
  reposo: {x: 0, y: 166, z: -272},
  alturaMordisco: 80,      // altura del Coloso donde cierra la boca
  alturaSegura: 16         // altura mínima sobre la arena y sus muros
};

// punto de la boca (local de la cabeza) que se cierra sobre la presa
const LEV_BOCA = {x: 0, y: -17, z: 112};

// puntos de control de la silueta para no tocar el suelo
const LEV_HULL_CRANEO = [[0,44,-40],[48,0,-30],[-48,0,-30],[50,-6,10],[-50,-6,10],[0,-18,60],[26,-12,100],[-26,-12,100],[22,-8,152],[-22,-8,152],[0,20,156],[62,-6,-40],[-62,-6,-40]];
const LEV_HULL_MAND = [[0,-22,0],[40,-18,10],[-40,-18,10],[0,-26,70],[18,-14,132],[-18,-14,132],[0,-16,138]];

const _levV = new THREE.Vector3();
const _levV2 = new THREE.Vector3();
const _levQ = new THREE.Quaternion();
const _levE = new THREE.Euler(0, 0, 0, 'YXZ');
const _levM = new THREE.Matrix4();
const _levS = new THREE.Vector3();
const _levC = new THREE.Color();

const levSuave = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const levMix = (a, b, t) => a + (b - a) * t;
const levTramo = (t, a, b) => levSuave((t - a) / (b - a));

// =====================================================================
//  CAMINO ALREDEDOR DE LA ARENA
// =====================================================================
let _levCamino = null;
function levCamino(){
  if(_levCamino) return _levCamino;
  const pts = [], paso = 6;
  const linea = (ax, az, bx, bz) => {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / paso);
    for(let i = 0; i < n; i++) pts.push([ax + (bx - ax) * i / n, az + (bz - az) * i / n]);
  };
  const arco = (cx, cz, a0, a1) => {
    const r = LEV_CFG.radioCurva, n = Math.ceil(r * Math.abs(a1 - a0) * Math.PI / 180 / paso);
    for(let i = 0; i < n; i++){
      const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180;
      pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
    }
  };
  // entra por el oeste (lado sur) y gira: este, norte, oeste, sur
  const X = LEV_CFG.rutaX, S = LEV_CFG.rutaSur, N = LEV_CFG.rutaNorte, r = LEV_CFG.radioCurva;
  const cx = X - r, zs = S - r, zn = -N + r;
  const esteYNorte = () => { arco(cx, zs, 90, 0); linea(X, zs, X, zn); arco(cx, zn, 0, -90); };
  linea(-900, S, cx, S);
  for(let v = 1; v < LEV_CFG.vueltas; v++){
    esteYNorte();
    linea(cx, -N, -cx, -N); arco(-cx, zn, -90, -180);
    linea(-X, zn, -X, zs); arco(-cx, zs, 180, 90);
    linea(-cx, S, cx, S);
  }
  esteYNorte();
  linea(cx, -N, -180, -N);
  pts.push([-180, -N]);
  const acc = [0];
  for(let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  _levCamino = {pts, acc, total: acc[acc.length - 1]};
  return _levCamino;
}

// punto y tangente a una distancia d (antes del inicio sigue hacia el oeste)
function levEnCamino(d, out){
  const C = levCamino();
  if(d <= 0){ out.x = -900 + d; out.z = LEV_CFG.rutaSur; out.tx = 1; out.tz = 0; return out; }
  d = Math.min(d, C.total);
  let lo = 0, hi = C.acc.length - 1;
  while(hi - lo > 1){ const m = (lo + hi) >> 1; if(C.acc[m] <= d) lo = m; else hi = m; }
  const a = C.pts[lo], b = C.pts[hi], len = C.acc[hi] - C.acc[lo] || 1, k = (d - C.acc[lo]) / len;
  out.x = a[0] + (b[0] - a[0]) * k; out.z = a[1] + (b[1] - a[1]) * k;
  out.tx = (b[0] - a[0]) / len; out.tz = (b[1] - a[1]) / len;
  return out;
}

// =====================================================================
//  FUSIÓN DE PIEZAS (una sola malla por articulación = pocos dibujos)
// =====================================================================
function levFusionar(piezas){
  const pos = [], col = [];
  for(const p of piezas){
    const g = p.g.index ? p.g.toNonIndexed() : p.g;
    _levQ.setFromEuler(_levE.set(p.rx || 0, p.ry || 0, p.rz || 0, 'XYZ'));
    _levM.compose(_levV.set(p.x || 0, p.y || 0, p.z || 0), _levQ, _levS.set(p.sx || 1, p.sy || 1, p.sz || 1));
    _levC.setHex(p.c);
    const a = g.attributes.position;
    for(let i = 0; i < a.count; i++){
      _levV2.fromBufferAttribute(a, i).applyMatrix4(_levM);
      pos.push(_levV2.x, _levV2.y, _levV2.z);
      col.push(_levC.r, _levC.g, _levC.b);
    }
    if(g !== p.g) g.dispose();
    p.g.dispose();
  }
  _levE.order = 'YXZ';
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

// bloque que se estrecha hacia +z (hocico, mandíbula)
function levCuna(w0, h0, w1, h1, largo, caida){
  const g = box(1, 1, 1), a = g.attributes.position;
  for(let i = 0; i < a.count; i++){
    const f = a.getZ(i) > 0;
    a.setXYZ(i, a.getX(i) * (f ? w1 : w0), a.getY(i) * (f ? h1 : h0) - (f ? (caida || 0) : 0), (a.getZ(i) + 0.5) * largo);
  }
  return g;
}

const LEV_COL = {lomo: 0x0f4a63, osc: 0x08273a, flanco: 0x1a7085, vientre: 0x9fd0c4, aleta: 0x22b5c4, hueso: 0xeef6e8, boca: 0x5a1626, lengua: 0xc2486a};

// =====================================================================
//  CABEZA
// =====================================================================
function levCrearCabeza(){
  const C = LEV_COL, g = new THREE.Group();
  const piel = new THREE.MeshStandardMaterial({vertexColors: true, flatShading: true, roughness: 0.45, metalness: 0.08, emissive: 0x03161f});
  const membrana = new THREE.MeshStandardMaterial({vertexColors: true, flatShading: true, roughness: 0.5, side: THREE.DoubleSide, emissive: 0x06303a});
  const malla = (piezas, m) => { const x = new THREE.Mesh(levFusionar(piezas), m || piel); x.castShadow = true; return x; };

  // ---- cráneo y hocico ----
  const P = [
    {g: levCuna(84, 50, 96, 48, 50), c: C.lomo, y: 6, z: -48},
    {g: levCuna(96, 48, 76, 36, 40, 4), c: C.lomo, y: 6, z: 2},
    {g: levCuna(72, 30, 40, 20, 112, 3), c: C.flanco, y: 3, z: 40},
    {g: levCuna(34, 14, 14, 8, 104, 4), c: C.lomo, y: 20, z: 36},
    {g: cone(9, 26, 4), c: C.hueso, y: 6, z: 156, rx: 2.0},                  // pico
    {g: box(66, 5, 108), c: C.boca, y: -11, z: 88, sx: 0.8}                  // paladar
  ];
  for(const s of [-1, 1]){
    // ceja, cuenca, pómulo, fosas nasales
    P.push({g: levCuna(22, 13, 9, 7, 58, 4), c: C.osc, x: s * 34, y: 32, z: -6, ry: s * 0.12, rx: 0.06});
    P.push({g: sph(15, 8), c: C.osc, x: s * 36, y: 13, z: 26, sx: 0.7, sy: 0.9});
    P.push({g: levCuna(18, 24, 10, 10, 66), c: C.flanco, x: s * 40, y: -3, z: -16, ry: -s * 0.14});
    P.push({g: sph(7, 6), c: C.osc, x: s * 13, y: 14, z: 140, sy: 0.7});
    P.push({g: sph(3, 5), c: 0x01080c, x: s * 14, y: 17, z: 144});
    // cuernos curvos en tres tramos
    P.push({g: cyl(8, 11, 36, 6), c: C.osc, x: s * 34, y: 39, z: -30, rx: -1.05, rz: -s * 0.35});
    P.push({g: cyl(4.5, 8, 34, 6), c: C.hueso, x: s * 43, y: 52, z: -58, rx: -1.3, rz: -s * 0.3});
    P.push({g: cone(4.5, 34, 6), c: C.hueso, x: s * 50, y: 56, z: -90, rx: -1.62, rz: -s * 0.2});
    for(let i = 0; i < 4; i++) P.push({g: cone(4.5 - i * 0.6, 16, 4), c: C.hueso, x: s * (50 - i * 2), y: -8, z: -36 + i * 17, rz: -s * 1.9, rx: -0.5});
    // dentadura superior: colmillos y dientes
    for(let i = 0; i < 9; i++){
      const z = 56 + i * 11, col = i === 7 || i === 1;
      const x = s * levMix(32, 17, i / 8);
      P.push({g: cone(col ? 5 : 3.2, col ? 34 : 15, 5), c: C.hueso, x, y: col ? -26 : -17, z, rx: Math.PI, rz: -s * 0.06});
    }
  }
  for(let i = 0; i < 4; i++) P.push({g: cone(3.2, 13, 5), c: C.hueso, x: -12 + i * 8, y: -13, z: 150, rx: Math.PI});
  // placas y escamas
  for(let i = 0; i < 6; i++){
    P.push({g: box(30 - i * 3, 6, 17), c: i % 2 ? C.flanco : C.osc, y: 30 - i * 1.6, z: -34 + i * 26, rx: 0.14});
    for(const s of [-1, 1]) P.push({g: sph(6.5 - i * 0.6, 5), c: i % 2 ? C.lomo : C.osc, x: s * (46 - i * 4.4), y: 10 - i, z: -30 + i * 24, sy: 0.6});
  }
  // nuca: rótula que tapa la unión con el cuello en cualquier ángulo
  P.push({g: sph(27, 10), c: C.lomo, y: -1, z: -36, sy: 0.92, sz: 1.15});
  P.push({g: sph(23, 8), c: C.vientre, y: -10, z: -32, sy: 0.7});
  for(let i = 0; i < 3; i++) P.push({g: cone(7 - i, 26 - i * 3, 4), c: C.aleta, y: 26 - i * 3, z: -40 - i * 11, rx: -0.9, sx: 0.3});
  g.add(malla(P));

  // resplandor de garganta (avisa del mordisco)
  const garganta = new THREE.Mesh(sph(13, 10), new THREE.MeshBasicMaterial({color: 0x7dfff0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false}));
  garganta.position.set(0, -13, 62); garganta.visible = false;
  g.add(garganta);

  // ---- cresta dorsal de la cabeza (ondea) ----
  const cresta = [];
  for(let i = 0; i < 5; i++){
    const piv = new THREE.Group();
    piv.position.set(0, 30, 20 - i * 17);
    const alto = 24 + i * 7;
    piv.add(malla([
      {g: cone(9, alto, 4), c: C.aleta, y: alto / 2, sx: 0.22},
      {g: cyl(0.8, 2.2, alto * 1.15, 4), c: C.hueso, y: alto / 2, z: 6}
    ], membrana));
    piv.rotation.x = -0.75;
    g.add(piv); cresta.push(piv);
  }

  // ---- ojos amarillos con pupila vertical ----
  const matOjo = new THREE.MeshStandardMaterial({color: 0xffd414, emissive: 0xffc400, emissiveIntensity: 1.2, roughness: 0.25});
  const matPupila = new THREE.MeshBasicMaterial({color: 0x150800});
  const matHalo = new THREE.MeshBasicMaterial({color: 0xffc400, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false});
  const pupilas = [], halos = [], ojos = [];
  for(const s of [-1, 1]){
    const ojo = new THREE.Group();
    ojo.position.set(s * 43, 15, 28); ojo.rotation.y = s * 0.75;
    const bola = new THREE.Mesh(sph(11, 10), matOjo); bola.scale.set(1, 0.9, 0.75);
    const pu = new THREE.Mesh(sph(3, 8), matPupila); pu.scale.set(0.8, 2.7, 0.8); pu.position.z = 8;
    const halo = new THREE.Mesh(sph(16, 10), matHalo); halo.scale.set(1, 0.85, 0.6);
    ojo.add(bola, pu, halo); g.add(ojo);
    pupilas.push(pu); halos.push(halo); ojos.push(ojo);
  }

  // ---- aletas laterales tipo abanico (se abren al rugir) ----
  const abanicos = [];
  for(const s of [-1, 1]){
    const piv = new THREE.Group();
    piv.position.set(s * 46, 0, -26);
    const piezas = [];
    for(let i = 0; i < 5; i++){
      const ang = -0.75 + i * 0.38, largo = 58 - Math.abs(i - 2) * 9;
      piezas.push({g: cone(10, largo, 3), c: C.aleta, y: Math.sin(ang) * largo / 2, z: -Math.cos(ang) * largo / 2, rx: -Math.PI / 2 + ang, sx: 0.16});
      piezas.push({g: cyl(0.5, 2.4, largo * 1.12, 4), c: C.hueso, y: Math.sin(ang) * largo / 2, z: -Math.cos(ang) * largo / 2, rx: -Math.PI / 2 + ang});
    }
    piv.add(malla(piezas, membrana));
    g.add(piv); abanicos.push({piv, s});
  }

  // ---- mandíbula articulada ----
  const jaw = new THREE.Group();
  jaw.position.set(0, -14, 8);
  const J = [
    {g: levCuna(78, 22, 60, 18, 50), c: C.flanco, y: -9, z: -8},
    {g: levCuna(60, 18, 30, 11, 96, -2), c: C.vientre, y: -10, z: 42},
    {g: box(48, 4, 112), c: C.boca, y: 0, z: 62, sx: 0.85},
    {g: cone(8, 24, 4), c: C.hueso, y: -12, z: 144, rx: 1.3}
  ];
  for(const s of [-1, 1]){
    for(let i = 0; i < 9; i++){
      const col = i === 6;
      J.push({g: cone(col ? 4.5 : 2.8, col ? 28 : 13, 5), c: C.hueso, x: s * levMix(28, 13, i / 8), y: col ? 13 : 6, z: 44 + i * 10.5});
    }
    for(let i = 0; i < 4; i++) J.push({g: cone(3.6, 17, 4), c: C.aleta, x: s * (34 - i * 5), y: -20, z: 8 + i * 24, rx: Math.PI - 0.6, rz: s * 0.3});
  }
  for(let i = 0; i < 6; i++) J.push({g: box(40 - i * 4, 4, 13), c: C.osc, y: -19 + i * 0.6, z: 2 + i * 19});
  jaw.add(malla(J));

  // lengua bífida articulada
  const lengua = [];
  let padre = jaw;
  for(let i = 0; i < 4; i++){
    const seg = new THREE.Group();
    seg.position.set(0, i === 0 ? 4 : 0, i === 0 ? 30 : 22);
    const piezas = [{g: levCuna(20 - i * 4, 5, 16 - i * 4, 4, 24), c: C.lengua}];
    if(i === 3) for(const s of [-1, 1]) piezas.push({g: cone(2.6, 20, 4), c: C.lengua, x: s * 4, z: 31, rx: Math.PI / 2, rz: -s * 0.3});
    seg.add(malla(piezas));
    padre.add(seg); padre = seg; lengua.push(seg);
  }
  g.add(jaw);

  // ---- bigotes largos con seguimiento ----
  const bigotes = [];
  for(const s of [-1, 1]){
    let p = new THREE.Group();
    p.position.set(s * 24, -2, 130);
    g.add(p);
    const cadena = [];
    for(let i = 0; i < 6; i++){
      const seg = new THREE.Group();
      seg.position.z = i ? -17 : 0;
      seg.add(malla([{g: cyl(2.8 - i * 0.4, 3.2 - i * 0.4, 18, 5), c: i === 5 ? 0xffd76a : C.aleta, z: -8.5, rx: Math.PI / 2}]));
      p.add(seg); p = seg; cadena.push(seg);
    }
    bigotes.push({cadena, s});
  }

  g.scale.setScalar(LEV_CFG.escalaCabeza);
  g.userData = {jaw, cresta, abanicos, lengua, bigotes, pupilas, halos, ojos, matOjo, matHalo, piel, membrana, garganta};
  return g;
}

// =====================================================================
//  CUERPO — columna continua (se recalcula sobre los mismos buffers)
// =====================================================================
const LEV_LADOS = 16;
const LEV_CUELLO = 22;                 // anillos del cuello
const LEV_ALETAS = 64, LEV_PLACAS = 96, LEV_LUCES = 72;

function levCrearCuerpoTubo(){
  const L = LEV_CFG.largoCuerpo, Ln = LEV_CFG.largoCuello, dist = [];
  for(let i = 0; i < LEV_CUELLO; i++) dist.push(30 + (Ln - 30) * i / LEV_CUELLO);
  for(let i = 0; i <= 132; i++) dist.push(Ln + (L - Ln) * i / 132);
  const N = dist.length, S = LEV_LADOS;
  const pos = new Float32Array(N * S * 3), col = new Float32Array(N * S * 3), idx = [];
  for(let i = 0; i < N; i++){
    const banda = i % 5 === 0;
    for(let j = 0; j < S; j++){
      const s = Math.sin(j / S * Math.PI * 2);
      let c = s > 0.7 ? LEV_COL.osc : s > 0.1 ? LEV_COL.lomo : s > -0.4 ? LEV_COL.flanco : LEV_COL.vientre;
      _levC.setHex(c);
      if(banda && s > -0.4) _levC.multiplyScalar(0.62);
      if((i + j) % 2 && s > -0.4) _levC.multiplyScalar(0.86);     // escamas
      if(s <= -0.4 && i % 2) _levC.multiplyScalar(0.82);
      col.set([_levC.r, _levC.g, _levC.b], (i * S + j) * 3);
    }
  }
  for(let i = 0; i < N - 1; i++) for(let j = 0; j < S; j++){
    const a = i * S + j, b = i * S + (j + 1) % S, c = a + S, d = b + S;
    idx.push(a, c, b, b, c, d);   // caras hacia FUERA
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  const mat = new THREE.MeshStandardMaterial({vertexColors: true, flatShading: true, roughness: 0.42, metalness: 0.1, emissive: 0x03161f});
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.castShadow = true;

  // espinas dorsales, placas acorazadas y manchas luminosas instanciadas
  const gAleta = levFusionar([
    {g: cone(15, 52, 4), c: LEV_COL.aleta, y: 22, sx: 0.2, rx: -0.55},
    {g: cyl(0.8, 4.2, 62, 4), c: LEV_COL.hueso, y: 24, z: -5, rx: -0.55},
    {g: cone(9, 30, 4), c: LEV_COL.aleta, y: 10, z: 13, sx: 0.2, rx: -0.75},
    {g: cyl(0.5, 2.6, 36, 4), c: LEV_COL.hueso, y: 11, z: 10, rx: -0.75},
    {g: sph(9, 6), c: LEV_COL.osc, sy: 0.6, sz: 1.5}
  ]);
  const aletas = new THREE.InstancedMesh(gAleta, new THREE.MeshStandardMaterial({vertexColors: true, flatShading: true, roughness: 0.5, emissive: 0x06303a}), LEV_ALETAS);
  aletas.frustumCulled = false; aletas.castShadow = true;
  // placa de coraza con púa y percebes (simétrica: sirve para ambos costados)
  const gPlaca = levFusionar([
    {g: new THREE.OctahedronGeometry(17, 0), c: LEV_COL.osc, sx: 0.42, sz: 1.35},
    {g: new THREE.OctahedronGeometry(11, 0), c: LEV_COL.flanco, sx: 0.85, sy: 0.75, z: -4},
    {g: cone(3.4, 24, 5), c: LEV_COL.hueso, y: 4, z: -19, rx: -1.25},
    {g: sph(3.6, 5), c: 0x8fa79c, y: -9, z: 8},
    {g: sph(2.4, 5), c: 0xb7c9b8, y: -11, z: 0}
  ]);
  const placas = new THREE.InstancedMesh(gPlaca, new THREE.MeshStandardMaterial({vertexColors: true, flatShading: true, roughness: 0.65, emissive: 0x03161f}), LEV_PLACAS);
  placas.frustumCulled = false; placas.castShadow = true;
  const luces = new THREE.InstancedMesh(new THREE.OctahedronGeometry(5.6, 0), new THREE.MeshBasicMaterial({color: 0x7dfff0}), LEV_LUCES);
  luces.frustumCulled = false;

  const group = new THREE.Group();
  group.add(mesh, aletas, placas, luces);
  group.visible = false;
  const anillos = dist.map(s => ({s, x: 0, y: -200, z: 0, r: 1, sx: 1, sy: 0, sz: 0, ux: 0, uy: 1, uz: 0, fx: 0, fy: 0, fz: 1}));
  group.userData = {mesh, mat, aletas, placas, luces, anillos};
  return group;
}

function levRadio(s){
  const R = LEV_CFG.radioCuerpo, L = LEV_CFG.largoCuerpo;
  // fino en la nuca para quedar encajado dentro del cráneo
  if(s <= 30 || s >= L) return 1;           // extremos cerrados en punta
  if(s < LEV_CFG.largoCuello) return R * levMix(0.52, 1, levSuave((s - 30) / 150));
  return R * levMix(1, 0.24, levSuave((s - L * 0.45) / (L * 0.55)));
}

const _levP = {x: 0, z: 0, tx: 1, tz: 0};

// posición del centro del cuerpo nadando, a "s" unidades detrás de la cabeza
function levPosNado(e, s, surf, out){
  const d = e.dist - s;
  levEnCamino(d, _levP);
  const t = e.t * LEV_CFG.velocidadOnda;
  const crece = levSuave(s / 230);
  const lat = (Math.sin(s * 0.021 - t * 1.25) * 0.82 + Math.sin(s * 0.047 - t * 1.9) * 0.18) * LEV_CFG.ondaLateral * crece;
  out.x = _levP.x + _levP.tz * lat;
  out.z = _levP.z - _levP.tx * lat;
  const lomo = Math.sin(s * 0.0135 - t) * LEV_CFG.ondaVertical + Math.sin(s * 0.039 - t * 1.6) * 5;
  const L = LEV_CFG.largoCuerpo;
  out.y = levMix(surf + 8, surf - 30 + lomo, crece) - levSuave((s - L * 0.68) / (L * 0.24)) * 100;
  // zambullida: lo que pasa el punto de inmersión se hunde, y luego el resto
  if(e.hundido > 0){
    const frente = e.hundido * L * 0.15 - Math.max(0, s - LEV_CFG.largoCuello);
    out.y -= levSuave(frente / 220) * 150 * levSuave(e.hundido * 4);
  }
  return out;
}

const _levA = {x: 0, y: 0, z: 0};
const _levB = {x: 0, y: 0, z: 0};

function levActualizarCuerpo(e, cuerpo, surf){
  const U = cuerpo.userData, R = U.anillos, N = R.length, Ln = LEV_CFG.largoCuello;
  const w = e.alzado;
  // nuca (mundo) y diferencia con el camino de nado: el cuello nace siempre ahí
  _levV.set(0, -2, -28 * LEV_CFG.escalaCabeza).applyQuaternion(e.headQuat).add(e.headPos);
  const nx0 = _levV.x, ny0 = _levV.y, nz0 = _levV.z;
  levPosNado(e, 30, surf, _levA);
  const ox = nx0 - _levA.x, oy = ny0 - _levA.y, oz = nz0 - _levA.z;
  let p1x = 0, p1y = 0, p1z = 0, p2x = 0, p2y = 0, p2z = 0, p3x = 0, p3y = 0, p3z = 0;
  if(w > 0){
    levPosNado(e, Ln, surf, _levB);
    p3x = nx0; p3y = ny0; p3z = nz0;
    _levV.set(0, 0, -1).applyQuaternion(e.headQuat);
    const ola = Math.sin(e.t * 1.9) * 26;
    p2x = p3x + _levV.x * 95 + ola; p2y = p3y + _levV.y * 95 + 45 * w; p2z = p3z + _levV.z * 95;
    p1x = _levB.x - ola * 0.7; p1y = _levB.y + Math.max(40, p3y + 45) * w; p1z = _levB.z - 55;
  }

  for(let i = 0; i < N; i++){
    const a = R[i];
    levPosNado(e, a.s, surf, _levA);
    a.r = levRadio(a.s) * (1 + Math.sin(a.s * 0.05 - e.t * 5) * 0.025);
    if(a.s < Ln){
      // el desfase con la cabeza se reparte a lo largo del cuello
      const u = (a.s - 30) / (Ln - 30), v = 1 - u, f = 1 - levSuave(u);
      _levA.x += ox * f; _levA.y += oy * f; _levA.z += oz * f;
      const b0 = v * v * v, b1 = 3 * v * v * u, b2 = 3 * v * u * u, b3 = u * u * u;
      // Bézier: cabeza → base sumergida
      const bx = b0 * p3x + b1 * p2x + b2 * p1x + b3 * _levB.x;
      const by = b0 * p3y + b1 * p2y + b2 * p1y + b3 * _levB.y;
      const bz = b0 * p3z + b1 * p2z + b2 * p1z + b3 * _levB.z;
      _levA.x = levMix(_levA.x, bx, w); _levA.y = levMix(_levA.y, by, w); _levA.z = levMix(_levA.z, bz, w);
    }
    // nunca tocar la arena ni sus muros
    // (solo el cuello alzado: el cuerpo nada siempre por fuera)
    const borde = LEV_CFG.bordeMuro + a.r;
    if(w > 0 && a.s > 60 && a.s < Ln && Math.abs(_levA.x) < borde && Math.abs(_levA.z) < borde){
      _levA.y = Math.max(_levA.y, LEV_CFG.alturaSegura + a.r + 2);
    }
    a.x = _levA.x; a.y = _levA.y; a.z = _levA.z;
  }

  // ---- orientación de cada anillo ----
  // El cuerpo usa el costado horizontal (lomo siempre arriba). El cuello lo
  // hereda hacia delante y reparte la torsión hasta encajar con la cabeza.
  const marcar = (i, sx, sy, sz) => {
    const a = R[i], p = R[Math.max(0, i - 1)], n = R[Math.min(N - 1, i + 1)];
    let fx = p.x - n.x, fy = p.y - n.y, fz = p.z - n.z;      // hacia la cabeza
    const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
    if(sx === null){ sx = fz; sy = 0; sz = -fx; }
    const dot = sx * fx + sy * fy + sz * fz;
    sx -= fx * dot; sy -= fy * dot; sz -= fz * dot;
    let sl = Math.hypot(sx, sy, sz);
    if(sl < 1e-4){ sx = 1; sy = 0; sz = 0; sl = 1; }
    a.sx = sx / sl; a.sy = sy / sl; a.sz = sz / sl; a.fx = fx; a.fy = fy; a.fz = fz;
  };
  const CUELLO = LEV_CUELLO;             // primer anillo del cuerpo
  for(let i = CUELLO; i < N; i++) marcar(i, null);
  for(let i = CUELLO - 1; i >= 0; i--) marcar(i, R[i + 1].sx, R[i + 1].sy, R[i + 1].sz);

  // torsión necesaria para que el anillo 0 coincida con la cabeza
  _levV.set(1, 0, 0).applyQuaternion(e.headQuat);
  const c0 = R[0];
  const u0x = c0.fy * c0.sz - c0.fz * c0.sy, u0y = c0.fz * c0.sx - c0.fx * c0.sz, u0z = c0.fx * c0.sy - c0.fy * c0.sx;
  const torsion = Math.atan2(_levV.x * u0x + _levV.y * u0y + _levV.z * u0z, _levV.x * c0.sx + _levV.y * c0.sy + _levV.z * c0.sz) * w;

  const attr = U.mesh.geometry.attributes.position, P = attr.array;
  for(let i = 0; i < N; i++){
    const a = R[i];
    let sx = a.sx, sy = a.sy, sz = a.sz;
    let ux = a.fy * sz - a.fz * sy, uy = a.fz * sx - a.fx * sz, uz = a.fx * sy - a.fy * sx;
    if(i < CUELLO && torsion !== 0){
      const g = torsion * levSuave(1 - i / CUELLO), c = Math.cos(g), s = Math.sin(g);
      const nx = sx * c + ux * s, ny = sy * c + uy * s, nz = sz * c + uz * s;
      ux = ux * c - sx * s; uy = uy * c - sy * s; uz = uz * c - sz * s;
      sx = nx; sy = ny; sz = nz;
      a.sx = sx; a.sy = sy; a.sz = sz;
    }
    a.ux = ux; a.uy = uy; a.uz = uz;
    for(let j = 0; j < LEV_LADOS; j++){
      const g = j / LEV_LADOS * Math.PI * 2, sn = Math.sin(g);
      // anillos escalonados (coraza), cresta en el lomo y vientre algo plano
      const rr = a.r * (i > 1 && i % 2 ? 0.945 : 1) * (j === LEV_LADOS / 4 ? 1.13 : 1);
      const c = Math.cos(g) * rr, s = sn * rr * (sn < 0 ? 0.86 : 0.96);
      const k = (i * LEV_LADOS + j) * 3;
      P[k] = a.x + sx * c + ux * s; P[k + 1] = a.y + sy * c + uy * s; P[k + 2] = a.z + sz * c + uz * s;
    }
  }
  attr.needsUpdate = true;

  const colocar = (inst, idx, a, lado, alto, escala) => {
    _levM.set(
      a.sx * escala, a.ux * escala, a.fx * escala, a.x + a.sx * lado + a.ux * alto,
      a.sy * escala, a.uy * escala, a.fy * escala, a.y + a.sy * lado + a.uy * alto,
      a.sz * escala, a.uz * escala, a.fz * escala, a.z + a.sz * lado + a.uz * alto,
      0, 0, 0, 1);
    inst.setMatrixAt(idx, _levM);
  };
  for(let i = 0; i < U.aletas.count; i++){
    const a = R[Math.min(N - 1, 3 + Math.floor(i * 2.3))];
    // sumergidas no se dibujan: así ninguna asoma hacia los muros
    const k = a.y + a.r < -8 ? 0 : a.r / LEV_CFG.radioCuerpo * (1 + Math.sin(e.t * 5 - i * 0.55) * 0.12) * (i % 2 ? 0.72 : 1.08);
    colocar(U.aletas, i, a, 0, a.r * 0.9, k);
  }
  for(let i = 0; i < U.placas.count; i++){
    const a = R[Math.min(N - 1, 9 + (i >> 1) * 3)], lado = i % 2 ? 1 : -1;
    const k = a.y + a.r * 0.4 < -12 ? 0 : a.r / LEV_CFG.radioCuerpo;
    colocar(U.placas, i, a, lado * a.r * 0.9, a.r * 0.36, k);
  }
  for(let i = 0; i < U.luces.count; i++){
    const a = R[Math.min(N - 1, 4 + (i >> 1) * 4)], lado = i % 2 ? 1 : -1;
    const pulso = 0.6 + 0.4 * Math.max(0, Math.sin(e.t * 3.5 - (i >> 1) * 0.5));
    colocar(U.luces, i, a, lado * a.r * 0.96, -a.r * 0.04, a.y + a.r * 0.2 < -12 ? 0 : pulso * a.r / LEV_CFG.radioCuerpo);
  }
  U.aletas.instanceMatrix.needsUpdate = true;
  U.placas.instanceMatrix.needsUpdate = true;
  U.luces.instanceMatrix.needsUpdate = true;
}

// =====================================================================
//  ALETAS PECTORALES (nacen del cuello: hombro → codo → abanico)
// =====================================================================
const LEV_BRAZO = 56, LEV_ANTEBRAZO = 46;

function levCrearAleton(s){
  const C = LEV_COL, g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({vertexColors: true, flatShading: true, roughness: 0.5, side: THREE.DoubleSide, emissive: 0x06303a});
  const malla = piezas => { const x = new THREE.Mesh(levFusionar(piezas), m); x.castShadow = true; return x; };
  const tela = v => { const t = new THREE.BufferGeometry(); t.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); return {g: t, c: C.aleta}; };

  // hombro: base ancha hundida en el cuerpo + brazo + membrana trasera
  g.add(malla([
    {g: sph(30, 10), c: C.lomo, sx: 0.9, sy: 0.8, sz: 1.2},
    {g: cyl(19, 26, LEV_BRAZO, 7), c: C.lomo, x: s * LEV_BRAZO / 2, rz: -s * Math.PI / 2, sz: 1.15},
    {g: box(30, 6, 22), c: C.osc, x: s * 30, y: 20, rz: -s * 0.1},
    {g: cone(7, 30, 4), c: C.hueso, x: s * 36, y: 24, z: -8, rz: -s * 0.8, rx: -0.5},
    tela([0, 0, -18, s * LEV_BRAZO, 0, -10, s * LEV_BRAZO * 0.7, -2, -58])
  ]));
  const codo = new THREE.Group();
  codo.position.x = s * LEV_BRAZO;
  codo.add(malla([
    {g: sph(20, 8), c: C.flanco},
    {g: cyl(14, 19, LEV_ANTEBRAZO, 7), c: C.flanco, x: s * LEV_ANTEBRAZO / 2, rz: -s * Math.PI / 2},
    {g: cone(6, 36, 4), c: C.hueso, y: 8, z: -24, rx: -1.35},
    tela([0, 0, -12, s * LEV_ANTEBRAZO, 0, -8, -s * 12, -2, -52])
  ]));
  g.add(codo);

  // abanico: 5 radios con membrana festoneada
  const mano = new THREE.Group();
  mano.position.x = s * LEV_ANTEBRAZO;
  const P = [{g: sph(16, 7), c: C.flanco, sy: 0.65}], puntas = [];
  for(let i = 0; i < 5; i++){
    const ang = -0.85 + i * 0.3, largo = 118 - Math.abs(i - 2.6) * 13;
    const dx = s * Math.cos(ang), dz = Math.sin(ang);
    puntas.push([dx * largo, dz * largo]);
    P.push({g: cyl(1.8, 6.5, largo, 5), c: C.hueso, x: dx * largo / 2, y: 2, z: dz * largo / 2, rz: -s * Math.PI / 2, ry: -s * ang});
    P.push({g: cone(4.2, 22, 4), c: C.hueso, x: dx * (largo + 9), y: 2, z: dz * (largo + 9), rz: -s * Math.PI / 2, ry: -s * ang});
  }
  const v = [];
  for(let i = 0; i < 4; i++){
    const a = puntas[i], b = puntas[i + 1], mx = (a[0] + b[0]) * 0.39, mz = (a[1] + b[1]) * 0.39;
    v.push(0, 0, 0, a[0], 0, a[1], mx, 0, mz,  0, 0, 0, mx, 0, mz, b[0], 0, b[1]);
  }
  P.push(tela(v));
  mano.add(malla(P));
  codo.add(mano);

  g.rotation.order = 'YZX';
  g.visible = false;
  g.userData = {s, codo, mano, punta: {x: 0, y: 0, z: 0}};
  return g;
}

// se llama DESPUÉS de actualizar el cuerpo: las aletas siguen a su anillo
function levAnimarAletones(e, ud, surf, dt){
  const R = ud.cuerpo.userData.anillos;
  let k = 0;
  while(k < R.length - 1 && R[k].s < LEV_CFG.aletaEn) k++;
  const a = R[k], abre = levSuave(e.alzado), t = e.t;
  for(const f of ud.aletones){
    const {s, codo, mano, punta} = f.userData;
    f.visible = ud.cuerpo.visible && a.y + a.r > -30;
    if(!f.visible) continue;
    const golpe = s === e.ladoAleta ? e.golpeAleta : 0;
    const carga = s === e.ladoAleta ? e.cargaAleta : 0;
    // hacia dónde mira la aleta: con el cuello erguido, hacia los lados del
    // mapa (lejos de la arena); nadando, al costado del cuerpo (se mezcla sin saltos)
    let hx = levMix(a.sx, 1, abre), hz = a.sz * (1 - abre);
    const hl = Math.hypot(hx, hz) || 1; hx /= hl; hz /= hl;
    // raíz: ese costado proyectado sobre el anillo (siempre dentro del cuerpo)
    const d = hx * a.fx + hz * a.fz;
    let px = hx - a.fx * d, py = -a.fy * d, pz = hz - a.fz * d;
    const pl = Math.hypot(px, py, pz);
    const m = pl > 0.001 ? s * a.r * 0.72 / Math.max(pl, 0.6) : 0;
    f.position.set(a.x + px * m, a.y + py * m, a.z + pz * m);
    f.scale.setScalar(levMix(0.55, 1, abre));      // recogida al nadar
    const rema = Math.sin(t * 2.2 + s * 0.5);
    // plegadas (nadando) → abiertas (erguido); el codo y el abanico van con retraso
    const barrido = levMix(1.5 + rema * 0.05, 0.12 + Math.sin(t * 1.1) * 0.1, abre) - carga * 0.25 + golpe * 0.2;
    const aleteo = levMix(-0.3 + rema * 0.1, 0.16 + Math.sin(t * 2.2) * 0.2, abre);
    // al azotar, el brazo baja justo hasta el agua
    const bajo = Math.asin(clamp((surf - f.position.y) / 215, -0.85, 0.1));
    f.rotation.set(Math.sin(t * 2.2 - 0.6) * 0.18 * abre, Math.atan2(-hz, hx) + s * barrido,
      s * levMix(aleteo + carga * 0.6, bajo, golpe));
    codo.rotation.set(0, s * levMix(0.2, 0.08, abre), s * (Math.sin(t * 2.2 - 0.9) * 0.2 * abre - golpe * 0.06));
    mano.rotation.set(0, s * levMix(0.12, 0.1, abre), s * (Math.sin(t * 2.2 - 1.8) * 0.24 * abre + carga * 0.3 - golpe * 0.05));
    mano.scale.set(levMix(0.45, 1, abre), 1, levMix(0.12, 1, abre) * (1 + Math.sin(t * 2.2 - 1.2) * 0.07 * abre));
    // posición aproximada de la punta, para las salpicaduras
    _levV.set(s * 205, 0, 0).applyQuaternion(_levQ.setFromEuler(f.rotation)).add(f.position);
    punta.x = _levV.x; punta.y = _levV.y; punta.z = _levV.z;
    // gotas que escurren de las puntas
    if(abre > 0.5 && e.mojado > 0 && Math.random() < dt * 14)
      levGota(ud.parts, levMix(f.position.x, punta.x, rnd(0.4, 1)), levMix(f.position.y, punta.y, 0.7), levMix(f.position.z, punta.z, rnd(0.4, 1)), 0, -rnd(0, 30), 0, rnd(1.4, 3), 1.4);
  }
}

// azote de una aleta: salpicaduras y espuma donde cae
function levAzote(e, ud, surf){
  const f = ud.aletones[e.ladoAleta < 0 ? 0 : 1], P = f.userData.punta;
  for(const k of [0.62, 0.95]){
    const x = levMix(f.position.x, P.x, k), z = levMix(f.position.z, P.z, k);
    if(Math.max(Math.abs(x), Math.abs(z)) < LEV_CFG.bordeMuro + 20) continue;
    levSalpicar(ud.parts, x, surf, z, 24, 190, 28);
    levEspuma(ud.parts, x, z, 62, 1.2);
  }
  shake = Math.max(shake, 0.45);
}

// =====================================================================
//  CÁMARA (game.js la mira desde camBase; aquí solo se aleja un poco)
// =====================================================================
const _levCamOrig = new THREE.Vector3(), _levCamPuesta = new THREE.Vector3();
let _levCamActiva = false;

function levCamara(k){
  if(typeof camBase === 'undefined') return;
  // si el juego recalculó la cámara (girar el teléfono), se toma la nueva base
  if(!_levCamActiva || camBase.distanceTo(_levCamPuesta) > 0.01) _levCamOrig.copy(camBase);
  camBase.copy(_levCamOrig).multiplyScalar(levMix(1, LEV_CFG.zoomCamara, levSuave(k)));
  _levCamPuesta.copy(camBase);
  _levCamActiva = true;
}

function levRestaurarCamara(){
  if(_levCamActiva && camBase.distanceTo(_levCamPuesta) < 0.01) camBase.copy(_levCamOrig);
  _levCamActiva = false;
}

// =====================================================================
//  MAR EXTERIOR CON OLEAJE
// =====================================================================
function levCrearAguaExterior(){
  const g = new THREE.Group(), m = LEV_CFG.bordeMuro;
  const lado = [m, m + 14, m + 34, m + 58, m + 86, m + 118, m + 154, m + 196, m + 250, m + 330, m + 460, m + 700, m + 1100];
  const eje = lado.map(v => -v).reverse().concat([-126, -63, 0, 63, 126], lado);
  const n = eje.length;
  const pos = new Float32Array(n * n * 3), col = new Float32Array(n * n * 3), idx = [];
  for(let i = 0; i < n; i++) for(let j = 0; j < n; j++) pos.set([eje[j], 0, eje[i]], (i * n + j) * 3);
  for(let i = 0; i < n - 1; i++) for(let j = 0; j < n - 1; j++){
    const dentro = eje[j] >= -m && eje[j + 1] <= m && eje[i] >= -m && eje[i + 1] <= m;
    if(dentro) continue;
    const a = i * n + j;
    idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setIndex(idx);
  const matAgua = new THREE.MeshStandardMaterial({
    vertexColors: true, emissive: 0x06263a, emissiveIntensity: 0.6, flatShading: true,
    roughness: 0.3, metalness: 0.15, transparent: true, opacity: 0, depthWrite: false
  });
  const mar = new THREE.Mesh(geo, matAgua);
  mar.frustumCulled = false; mar.renderOrder = 1;
  g.add(mar);

  const matEspuma = new THREE.MeshBasicMaterial({color: 0xd6f6ff, transparent: true, opacity: 0, depthWrite: false});
  const matAnillo = new THREE.MeshBasicMaterial({color: 0xbfefff, transparent: true, opacity: 0, depthWrite: false});
  // espuma dentada pegada a los muros
  const piezasEspuma = [], piezasOla = [];
  for(let k = -m; k <= m; k += 17){
    const t = 5 + (Math.abs(k * 7) % 9);
    for(const s of [-1, 1]){
      piezasEspuma.push({g: cone(t, 1.5, 5), c: 0xffffff, x: k, z: s * (m + 4)});
      piezasEspuma.push({g: cone(t, 1.5, 5), c: 0xffffff, x: s * (m + 4), z: k});
      piezasOla.push({g: box(10, 0.8, 3), c: 0xffffff, x: k, z: s * (m + 30)});
      piezasOla.push({g: box(3, 0.8, 10), c: 0xffffff, x: s * (m + 30), z: k});
    }
  }
  const espuma = new THREE.Mesh(levFusionar(piezasEspuma), matEspuma);
  const olaMuro = new THREE.Mesh(levFusionar(piezasOla), matAnillo);
  espuma.renderOrder = 2; olaMuro.renderOrder = 2;
  g.add(espuma, olaMuro);

  g.position.y = LEV_CFG.aguaMinY;
  g.userData = {matAgua, matEspuma, anilloMat: matAnillo, mar, espuma, olaMuro, n};
  return g;
}

function levOlas(mar, t){
  const U = mar.userData, geo = U.mar.geometry;
  const P = geo.attributes.position.array, C = geo.attributes.color.array, m = LEV_CFG.bordeMuro;
  for(let k = 0; k < P.length; k += 3){
    const x = P[k], z = P[k + 2];
    const h = (Math.sin(x * 0.031 + t * 1.7) + Math.sin(z * 0.037 - t * 2.1) + Math.sin((x + z) * 0.019 + t * 1.2)) / 3;
    const borde = Math.max(Math.abs(x), Math.abs(z)) - m;
    P[k + 1] = h * LEV_CFG.oleaje * (borde < 20 ? 0.45 : 1);
    const orilla = clamp(1 - borde / 200, 0, 1), cresta = clamp((h - 0.35) * 1.8, 0, 1) * (0.25 + 0.75 * orilla);
    C[k] = 0.015 + orilla * 0.03 + cresta * 0.30;
    C[k + 1] = 0.14 + orilla * 0.22 + cresta * 0.45;
    C[k + 2] = 0.27 + orilla * 0.18 + cresta * 0.40;
  }
  geo.attributes.position.needsUpdate = true;
  geo.attributes.color.needsUpdate = true;
  U.olaMuro.position.y = Math.sin(t * 2.4) * 1.5 + 1.5;
  U.olaMuro.scale.set(1 + Math.sin(t * 1.6) * 0.018, 1, 1 + Math.sin(t * 1.6) * 0.018);
}

// =====================================================================
//  PARTÍCULAS DE AGUA (reserva fija, sin crear objetos al jugar)
// =====================================================================
const LEV_GOTAS = 320, LEV_ESPUMAS = 70;

function levCrearParticulas(){
  const g = new THREE.Group();
  const gotas = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial({transparent: true, opacity: 0.88, depthWrite: false}), LEV_GOTAS);
  const gEsp = new THREE.RingGeometry(0.78, 1, 18); gEsp.rotateX(-Math.PI / 2);
  const espumas = new THREE.InstancedMesh(gEsp, new THREE.MeshBasicMaterial({transparent: true, opacity: 0.7, depthWrite: false}), LEV_ESPUMAS);
  _levM.makeScale(0, 0, 0);
  for(const [inst, n] of [[gotas, LEV_GOTAS], [espumas, LEV_ESPUMAS]]){
    inst.frustumCulled = false; inst.renderOrder = 3;
    for(let i = 0; i < n; i++){ inst.setMatrixAt(i, _levM); inst.setColorAt(i, _levC.setHex(0xffffff)); }
    g.add(inst);
  }
  const crear = n => Array.from({length: n}, () => ({vivo: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, vida: 1, r: 1, burbuja: false, vapor: false}));
  g.userData = {gotas, espumas, P: crear(LEV_GOTAS), F: crear(LEV_ESPUMAS), iP: 0, iF: 0};
  return g;
}

function levGota(part_, x, y, z, vx, vy, vz, r, vida, burbuja, color){
  const U = part_.userData, i = U.iP, q = U.P[i];
  U.iP = (i + 1) % LEV_GOTAS;
  q.vivo = true; q.x = x; q.y = y; q.z = z; q.vx = vx; q.vy = vy; q.vz = vz;
  q.r = r; q.t = 0; q.vida = vida; q.burbuja = burbuja === true; q.vapor = burbuja === 2;
  U.gotas.setColorAt(i, _levC.setHex(color || (Math.random() < 0.5 ? 0xbfefff : 0x6fd3f0)));
  U.gotas.instanceColor.needsUpdate = true;
}

function levSalpicar(part_, x, y, z, n, fuerza, radio){
  for(let i = 0; i < n; i++){
    const a = rnd(0, Math.PI * 2), d = rnd(0, radio), v = rnd(0.15, 0.6) * fuerza;
    levGota(part_, x + Math.cos(a) * d, y, z + Math.sin(a) * d, Math.cos(a) * v, rnd(0.5, 1.25) * fuerza, Math.sin(a) * v, rnd(1.8, 4.6), rnd(0.8, 1.5));
  }
}

// anillo de espuma sobre el agua; su radio nunca invade la arena
function levEspuma(part_, x, z, r, vida){
  const lim = Math.max(Math.abs(x), Math.abs(z)) - LEV_CFG.bordeMuro;
  if(lim < 6) return;
  const U = part_.userData, q = U.F[U.iF];
  U.iF = (U.iF + 1) % LEV_ESPUMAS;
  q.vivo = true; q.x = x; q.z = z; q.r = Math.min(r, lim); q.t = 0; q.vida = vida;
}

function levActualizarParticulas(part_, dt, surf){
  const U = part_.userData;
  for(let i = 0; i < LEV_GOTAS; i++){
    const q = U.P[i];
    let s = 0;
    if(q.vivo){
      q.t += dt;
      if(q.burbuja){ q.y += q.vy * dt; if(q.y > surf + 3) q.t = q.vida; }
      else if(!q.vapor) q.vy -= 300 * dt;
      q.x += q.vx * dt; q.z += q.vz * dt;
      if(!q.burbuja){
        q.y += q.vy * dt;
        const enArena = Math.abs(q.x) < LEV_CFG.bordeMuro && Math.abs(q.z) < LEV_CFG.bordeMuro;
        if(!q.vapor && q.vy < 0 && q.y <= (enArena ? 1.5 : surf)) q.t = q.vida;
      }
      if(q.t >= q.vida) q.vivo = false;
      else s = q.r * (1 - levSuave((q.t / q.vida - 0.65) / 0.35)) * (q.vapor ? 0.6 + q.t / q.vida * 1.6 : 1);
    }
    const largo = q.burbuja || q.vapor ? 1 : 1 + Math.min(1.4, Math.abs(q.vy) / 160);
    _levM.makeScale(s, s * largo, s); _levM.setPosition(q.x, q.y, q.z);
    U.gotas.setMatrixAt(i, _levM);
  }
  for(let i = 0; i < LEV_ESPUMAS; i++){
    const q = U.F[i];
    let s = 0, k = 0;
    if(q.vivo){
      q.t += dt; k = q.t / q.vida;
      if(k >= 1) q.vivo = false; else s = q.r * (0.25 + 0.75 * (1 - (1 - k) * (1 - k)));
    }
    _levM.makeScale(s, 1, s); _levM.setPosition(q.x, surf + LEV_CFG.oleaje + 0.3, q.z);
    U.espumas.setMatrixAt(i, _levM);
    if(q.vivo){ U.espumas.setColorAt(i, _levC.setRGB(levMix(0.85, 0.08, k), levMix(0.97, 0.35, k), levMix(1, 0.5, k))); }
  }
  U.gotas.instanceMatrix.needsUpdate = true;
  U.espumas.instanceMatrix.needsUpdate = true;
  U.espumas.instanceColor.needsUpdate = true;
}

// espuma y salpicaduras donde el cuerpo rompe la superficie
function levInteraccionAgua(e, ud, dt, surf){
  e.splashCd -= dt;
  if(e.splashCd > 0) return;
  e.splashCd = 0.07;
  const R = ud.cuerpo.userData.anillos;
  // collar de espuma donde el cuello rompe el agua
  e.cuelloCd -= 0.07;
  if(e.alzado > 0.5 && e.cuelloCd <= 0){
    e.cuelloCd = 0.42;
    for(let i = 1; i < R.length; i++){
      if(R[i].y < surf){
        levEspuma(ud.parts, R[i].x, R[i].z, R[i].r * 1.7, 1.3);
        levSalpicar(ud.parts, R[i].x, surf, R[i].z, 3, 80, R[i].r);
        break;
      }
    }
  }
  for(let k = 0; k < 5; k++){
    const a = R[Math.floor(Math.random() * R.length)];
    const arriba = a.y + a.r - surf, abajo = a.y - a.r - surf;
    if(arriba > 0 && abajo < 0){
      levEspuma(ud.parts, a.x, a.z, a.r * rnd(1.1, 1.7), rnd(0.8, 1.3));
      if(arriba < 22) levSalpicar(ud.parts, a.x, surf, a.z, 2, 75, a.r * 0.7);
    }
    if(e.hundido > 0 && arriba < 0 && arriba > -90){
      levGota(ud.parts, a.x + rnd(-a.r, a.r), surf - rnd(2, 8), a.z + rnd(-a.r, a.r), 0, rnd(8, 20), 0, rnd(2, 5.5), rnd(0.5, 1), true);
      if(k === 0) levEspuma(ud.parts, a.x, a.z, a.r * 1.3, 1.2);
    }
  }
}

// =====================================================================
//  EFECTOS SUELTOS (game.js libera su geometría y material)
// =====================================================================
function levAnillo(x, z, r, color){
  const lim = ARENA.mitad - Math.max(Math.abs(x), Math.abs(z));
  if(lim > 8) ring(x, z, Math.min(r, lim), color);
}

// mira de aviso que se cierra sobre el Coloso
function levAviso(dur){
  const g = new THREE.Group();
  const m = new THREE.MeshBasicMaterial({color: 0xffc400, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false});
  const aro = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 30), m); aro.rotation.x = -Math.PI / 2; g.add(aro);
  for(let i = 0; i < 4; i++){
    const a = i * Math.PI / 2, d = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.42, 3), m);
    d.position.set(Math.cos(a) * 0.95, 0, Math.sin(a) * 0.95);
    d.rotation.set(0, -a, Math.PI / 2);
    g.add(d);
  }
  addFx(g, dur, (o, p) => {
    const lim = ARENA.mitad - Math.max(Math.abs(npc.x), Math.abs(npc.z));
    o.position.set(npc.x, 2.2, npc.z);
    o.scale.setScalar(Math.max(8, Math.min(lim, 92 - 50 * levSuave(p))));
    o.rotation.y = p * 3;
    m.opacity = 0.35 + 0.55 * Math.abs(Math.sin(p * p * 30));
  });
}

// daño al Coloso: placas arrancadas, chispas y marcas de colmillos
function levDanoColoso(x, y, z){
  const g = new THREE.Group(), ps = [];
  const mats = [0x5a6078, 0x2d3242, 0xff8a2a, 0xffe27a].map((c, i) => new THREE.MeshBasicMaterial({color: c, transparent: true, blending: i > 1 ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: i < 2}));
  for(let i = 0; i < 30; i++){
    const chispa = i >= 12;
    const m = new THREE.Mesh(chispa ? new THREE.BoxGeometry(1.2, 1.2, 9) : new THREE.BoxGeometry(rnd(4, 9), rnd(2, 4), rnd(4, 9)), mats[chispa ? 2 + i % 2 : i % 2]);
    const a = rnd(0, Math.PI * 2), v = rnd(30, chispa ? 190 : 100);
    ps.push({m, x: 0, y: 0, z: 0, vx: Math.cos(a) * v, vy: rnd(20, 160), vz: Math.sin(a) * v, giro: rnd(-10, 10), chispa});
    g.add(m);
  }
  const marcas = [];
  for(let i = 0; i < 3; i++){
    const mm = new THREE.MeshBasicMaterial({color: 0xfff1b0, transparent: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false});
    const c = new THREE.Mesh(new THREE.RingGeometry(34, 38, 20, 1, 0.4 + i * 0.09, 1.9), mm);
    c.position.set(0, 14 - i * 13, 24); c.rotation.z = -0.25;
    marcas.push(c); g.add(c);
  }
  g.position.set(x, y, z);
  const vida = 1.3; let antes = 0;
  addFx(g, vida, (o, p) => {
    const t = p * vida, dt = t - antes; antes = t;
    const fin = 1 - levSuave((p - 0.6) / 0.4);
    for(const q of ps){
      q.vy -= 320 * dt;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      if(y + q.y < 2){ q.y = 2 - y; q.vy = Math.abs(q.vy) * 0.3; q.vx *= 0.7; q.vz *= 0.7; }
      q.x = clamp(q.x, -ARENA.mitad - x, ARENA.mitad - x); q.z = clamp(q.z, -ARENA.mitad - z, ARENA.mitad - z);
      q.m.position.set(q.x, q.y, q.z);
      if(q.chispa) q.m.lookAt(x + q.x + q.vx, y + q.y + q.vy, z + q.z + q.vz);
      else q.m.rotation.set(q.giro * t, q.giro * t * 0.7, 0);
      q.m.scale.setScalar(Math.max(0.01, fin));
    }
    for(const c of marcas){
      c.material.opacity = Math.max(0, 1 - t * 2.6);
      c.scale.setScalar(0.7 + t * 0.9);
    }
  });
}

// ondas de sonido del rugido, delante de la boca
function levRugido(e){
  _levV.set(0, -18, 150).applyQuaternion(e.headQuat);
  const x = e.headPos.x + _levV.x, y = e.headPos.y + _levV.y, z = e.headPos.z + _levV.z;
  const q = e.headQuat.clone();
  const g = new THREE.Group(), aros = [];
  for(let i = 0; i < 3; i++){
    const a = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 28), new THREE.MeshBasicMaterial({color: 0xe8fbff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false}));
    aros.push(a); g.add(a);
  }
  g.position.set(x, y, z); g.quaternion.copy(q);
  addFx(g, 0.9, (o, p) => {
    aros.forEach((a, i) => {
      const k = clamp((p - i * 0.18) / 0.6, 0, 1);
      a.scale.setScalar(12 + k * 62); a.position.z = k * 40;
      a.material.opacity = k > 0 ? 0.6 * (1 - k) : 0;
    });
  });
}

// =====================================================================
//  CONSTRUCCIÓN
// =====================================================================
function buildLeviatanRoot(){
  const root = new THREE.Group();
  const mar = levCrearAguaExterior();
  const cuerpo = levCrearCuerpoTubo();
  const cuello = new THREE.Group();        // el cuello forma parte del cuerpo continuo
  const cabeza = levCrearCabeza();
  const parts = levCrearParticulas();
  cabeza.visible = false; cuello.visible = false;
  const aletones = [levCrearAleton(-1), levCrearAleton(1)];
  root.add(mar, cuerpo, cuello, cabeza, parts, ...aletones);
  root.userData = {mar, cuerpo, cuello, cabeza, parts, aletones, h: 200};
  return root;
}

// =====================================================================
//  POSE DE LA CABEZA
// =====================================================================
function levMirar(q, yaw, pitch, roll){
  return q.setFromEuler(_levE.set(pitch, yaw, roll || 0, 'YXZ'));
}

// sube la cabeza si cualquier punto de su silueta queda bajo sobre la arena
function levProtegerArena(e){
  const esc = LEV_CFG.escalaCabeza, a = e.jawCur, ca = Math.cos(a), sa = Math.sin(a);
  const lim = LEV_CFG.bordeMuro + 3;
  let subir = 0;
  const probar = (x, y, z) => {
    _levV.set(x * esc, y * esc, z * esc).applyQuaternion(e.headQuat).add(e.headPos);
    if(Math.abs(_levV.x) < lim && Math.abs(_levV.z) < lim) subir = Math.max(subir, LEV_CFG.alturaSegura - _levV.y);
  };
  for(const p of LEV_HULL_CRANEO) probar(p[0], p[1], p[2]);
  for(const p of LEV_HULL_MAND) probar(p[0], -14 + p[1] * ca - p[2] * sa, 8 + p[1] * sa + p[2] * ca);
  e.headPos.y += subir;
}

function levAplicarCabeza(e, cabeza, dt){
  const U = cabeza.userData, t = e.t;
  cabeza.position.copy(e.headPos);
  cabeza.quaternion.copy(e.headQuat);
  U.jaw.rotation.x = e.jawCur;
  
    // velocidad de la cabeza para el movimiento secundario
  const vy = (e.headPos.y - e.antesY) / Math.max(dt, 1e-3);
  e.antesY = e.headPos.y;
  e.arrastre += (clamp(vy / 500, -0.7, 0.7) - e.arrastre) * Math.min(1, dt * 7);
  e.abre += (e.abreObj - e.abre) * Math.min(1, dt * 8);
  e.furia += (e.furiaObj - e.furia) * Math.min(1, dt * 9);

  U.cresta.forEach((c, i) => { c.rotation.x = -0.9 + e.furia * 0.5 + Math.sin(t * 5 - i * 0.8) * 0.1; c.rotation.z = Math.sin(t * 3 - i * 0.7) * 0.09; });
  for(const a of U.abanicos){
    a.piv.rotation.y = -a.s * (0.08 + e.abre * 0.62 + Math.sin(t * 3.2) * 0.05);
    a.piv.rotation.z = a.s * Math.sin(t * 2.4) * 0.07;
  }
  U.lengua.forEach((s, i) => {
    s.rotation.x = Math.sin(t * 7 - i * 1.1) * 0.13 - (i > 1 ? e.jawCur * 0.18 : 0);
    s.rotation.y = Math.sin(t * 4.3 - i * 0.9) * 0.16 * e.furia;
  });
  for(const b of U.bigotes){
    b.cadena.forEach((s, i) => {
      s.rotation.y = b.s * (i === 0 ? 0.55 : -0.04) + Math.sin(t * 2.8 - i * 0.8 + b.s) * 0.17;
      s.rotation.x = (i === 0 ? -0.15 : -0.05) + e.arrastre * 0.22 + Math.cos(t * 2.2 - i * 0.7) * 0.1;
    });
  }
  const pulso = 1 + Math.sin(t * 6) * 0.08 + e.furia * 0.5;
  U.matOjo.emissiveIntensity = 1.0 + e.furia * 1.1;
  U.matHalo.opacity = 0.18 + e.furia * 0.3;
  for(const h of U.halos) h.scale.set(pulso, pulso * 0.85, 0.6);
  for(const p of U.pupilas) p.scale.x = 0.8 - e.furia * 0.4;
  const ciclo = t % 3.7;                      // parpadeo (no si está furioso)
  const cierra = e.furia < 0.5 && ciclo < 0.16 ? Math.sin(ciclo / 0.16 * Math.PI) : 0;
  for(const o of U.ojos) o.scale.y = 1 - cierra * 0.9;
}

// gotas que escurren de la cabeza y el cuello recién salidos
function levEscurrir(e, ud, dt){
  if(e.mojado <= 0) return;
  e.mojado -= dt;
  e.gotaAcc += dt * 55 * clamp(e.mojado / 3, 0, 1);
  const R = ud.cuerpo.userData.anillos;
  while(e.gotaAcc >= 1){
    e.gotaAcc--;
    if(Math.random() < 0.5){
      _levV.set(rnd(-56, 56), -28, rnd(-38, 154)).applyQuaternion(e.headQuat).add(e.headPos);
      levGota(ud.parts, _levV.x, _levV.y, _levV.z, 0, -rnd(0, 40), 0, rnd(1.4, 3), 1.6);
    } else {
      const a = R[Math.floor(Math.random() * LEV_CUELLO)];
      levGota(ud.parts, a.x + rnd(-a.r, a.r) * 0.8, a.y - a.r * 0.7, a.z, 0, -rnd(0, 40), 0, rnd(1.4, 3), 1.6);
    }
  }
}

// aliento frío por las fosas nasales y brillo de garganta
function levAliento(e, ud, dt){
  const G = ud.cabeza.userData.garganta, c = e.cargaAleta;
  G.visible = c > 0.03;
  G.material.opacity = c * 0.85;
  G.scale.setScalar(0.4 + c * (0.9 + Math.sin(e.t * 30) * 0.12));
  if(e.estado !== 'atacando' && e.estado !== 'emergiendo') return;
  e.alientoCd -= dt;
  if(e.alientoCd > 0) return;
  e.alientoCd = 2.1;
  for(const s of [-1, 1]) for(let i = 0; i < 6; i++){
    _levV.set(s * 14, 18, 146).multiplyScalar(LEV_CFG.escalaCabeza).applyQuaternion(e.headQuat).add(e.headPos);
    _levV2.set(s * rnd(0.1, 0.5), rnd(-0.1, 0.3), 1).applyQuaternion(e.headQuat).multiplyScalar(rnd(25, 75));
    levGota(ud.parts, _levV.x, _levV.y, _levV.z, _levV2.x, _levV2.y, _levV2.z, rnd(2.5, 5), rnd(0.5, 0.95), 2, 0xdffaff);
  }
}

// pose de acecho sobre el agua (balanceo lento en ocho)
function levPosReposo(e, out){
  const r = LEV_CFG.reposo, t = e.t;
  return out.set(r.x + Math.sin(t * 1.25) * 34, r.y + Math.sin(t * 2.5) * 9, r.z + Math.cos(t * 1.25) * 10);
}

const _levReposo = new THREE.Vector3();
const _levCarga = new THREE.Vector3();
const _levMorder = new THREE.Vector3();
const _levQobj = new THREE.Quaternion();

// =====================================================================
//  ENTIDAD
// =====================================================================
window.ENTIDADES.leviatan = {
  nombre: 'El Leviatán',
  alias: [
    'leviatan', 'leviatán', 'el leviatan', 'el leviatán',
    'serpiente marina', 'serpiente gigante', 'monstruo marino'
  ],
  descripcion: 'inunda el exterior, da 4 vueltas a la arena con un cuerpo gigantesco que ondula como serpiente, emerge y da 5 mordiscos de 800 DMG',
  tipo: 'desastre',
  fijo: true,
  sinEtiqueta: true,
  movimientoPropio: true,
  invulnerable: true,
  ignoradoPorColoso: true,
  hp: 99999,
  dmg: 0,
  rate: 1,
  rng: 0,
  spd: 0,
  r: 45,
  spawnPadding: 0,
  build: buildLeviatanRoot,

  init(e){
    e.x = 0; e.z = 0; e.rot = 0;
    e.invulnerable = true;
    e.ignoradoPorColoso = true;
    e.estado = 'inundando';
    e.faseT = 0;
    e.dist = 430;                 // avance de la cabeza por el camino
    e.alzado = 0;                 // 0 = nadando, 1 = cuello erguido
    e.hundido = 0;                // segundos de inmersión
    e.headPos = new THREE.Vector3(-470, -60, LEV_CFG.rutaSur);
    e.headQuat = levMirar(new THREE.Quaternion(), Math.PI / 2, 0, 0);
    e.desdePos = new THREE.Vector3();
    e.desdeQuat = new THREE.Quaternion();
    e.jawCur = 0.1;
    e.abre = 0; e.abreObj = 0; e.furia = 0; e.furiaObj = 0;
    e.antesY = -60; e.arrastre = 0;
    e.mojado = 0; e.gotaAcc = 0; e.splashCd = 0; e.estelaCd = 0;
    e.attackTime = 0;
    e.currentBite = -1;
    e.biteHitDone = false;
    e.mordiscosHechos = 0;
    e.rugio = false;
    e.cargaAleta = 0; e.golpeAleta = 0; e.ladoAleta = 1;
    e.cuelloCd = 0; e.alientoCd = 0; e.camK = 0;

    const ud = e.mesh.userData;
    e.mesh.position.set(0, 0, 0);
    e.mesh.rotation.y = 0;
    ud.mar.position.y = LEV_CFG.aguaMinY;
    ud.cuerpo.visible = false;
    ud.cabeza.visible = false;
    for(const f of ud.aletones) f.visible = false;
  },

  update(e, dt){
    const ud = e.mesh && e.mesh.userData;
    if(!ud) return;
    dt = Math.min(dt, 0.05);
    e.x = 0; e.z = 0; e.rot = 0;
    e.faseT += dt;

    const {mar, cuerpo, cabeza, parts} = ud;
    const M = mar.userData, t = e.t;
    const bossVivo = (typeof npc !== 'undefined' && npc && !npc.dead);

    levOlas(mar, t);
    const saliendo = e.estado === 'desvaneciendo_agua';
    e.camK = clamp(e.camK + (saliendo ? -dt : dt) / 2.4, 0, 1);
    levCamara(e.camK);

    switch(e.estado){
      case 'inundando': {
        const p = clamp(e.faseT / LEV_CFG.duracionInundacion, 0, 1);
        const k = 1 - Math.pow(1 - p, 3);
        mar.position.y = levMix(LEV_CFG.aguaMinY, LEV_CFG.aguaMaxY, k);
        M.matAgua.opacity = LEV_CFG.aguaOpacity * k;
        M.matEspuma.opacity = 0.55 * k;
        M.anilloMat.opacity = 0.24 * k;
        // presagio: burbujas y ondas al oeste
        e.estelaCd -= dt;
        if(p > 0.5 && e.estelaCd <= 0){
          e.estelaCd = 0.06;
          const x = rnd(-230, -150), z = rnd(LEV_CFG.rutaSur - 26, LEV_CFG.rutaSur + 22);
          levGota(parts, x, mar.position.y - 5, z, 0, rnd(12, 24), 0, rnd(2, 6), 0.8, true);
          if(Math.random() < 0.2) levEspuma(parts, x, z, rnd(16, 34), 1);
        }
        if(p >= 1){
          e.estado = 'rodeando'; e.faseT = 0;
          cuerpo.visible = true; cabeza.visible = true;
          shake = Math.max(shake, 0.35);
          log('🐍 El Leviatán es invocado...');
          break;                   // coloca cuerpo y cabeza en este mismo fotograma
        }
        levActualizarParticulas(parts, dt, mar.position.y);
        return;
      }

      case 'rodeando': {
        mar.position.y = LEV_CFG.aguaMaxY + Math.sin(t * 2.0) * 0.8;
        M.matAgua.opacity = LEV_CFG.aguaOpacity;
        M.matEspuma.opacity = 0.45 + Math.sin(t * 3.0) * 0.1;
        M.anilloMat.opacity = 0.18 + Math.sin(t * 2.5) * 0.08;
        const p = clamp(e.faseT / LEV_CFG.duracionAcecho, 0, 1);
        const avance = 0.7 * p + 0.3 * Math.sin(p * Math.PI / 2);
        e.dist = levMix(430, levCamino().total, avance);
        const surf = mar.position.y;
        levEnCamino(e.dist, _levP);
        const entra = levSuave(e.faseT / 2.2);
        const asoma = Math.sin(t * 2.6) * 8;
        e.headPos.set(_levP.x, levMix(-70, surf + 27 + asoma, entra), _levP.z);
        levMirar(_levQobj, Math.atan2(_levP.tx, _levP.tz) + Math.sin(t * 3.2) * 0.025, -Math.cos(t * 2.6) * 0.07, Math.sin(t * 1.6) * 0.05);
        e.headQuat.slerp(_levQobj, Math.min(1, dt * 10));
        e.jawCur += (0.06 + Math.max(0, Math.sin(t * 1.3)) * 0.1 - e.jawCur) * Math.min(1, dt * 6);
        e.abreObj = 0.05; e.furiaObj = 0.15;
        // estela en V de la cabeza
        e.estelaCd -= dt;
        if(e.estelaCd <= 0 && entra > 0.6){
          e.estelaCd = 0.09;
          const hx = _levP.x + _levP.tx * 140, hz = _levP.z + _levP.tz * 140;
          levSalpicar(parts, hx, surf, hz, 5, 110, 30);
          levEspuma(parts, _levP.x, _levP.z, 74, 1.1);
        }
        if(p >= 1){
          e.estado = 'emergiendo'; e.faseT = 0; e.rugio = false;
          e.desdePos.copy(e.headPos); e.desdeQuat.copy(e.headQuat);
          e.mojado = 6;
          shake = Math.max(shake, 0.85);
          levSalpicar(parts, e.headPos.x, surf, e.headPos.z, 70, 210, 50);
          levEspuma(parts, e.headPos.x, e.headPos.z, 62, 1.4);
        }
        break;
      }

      case 'emergiendo': {
        mar.position.y = LEV_CFG.aguaMaxY + Math.sin(t * 2.6) * 0.9;
        M.matAgua.opacity = LEV_CFG.aguaOpacity;
        const surf = mar.position.y;
        const p = clamp(e.faseT / LEV_CFG.duracionEmerger, 0, 1);
        levPosReposo(e, _levReposo);
        const sube = 1 - Math.pow(1 - clamp(p / 0.7, 0, 1), 3);
        const va = levTramo(p, 0.05, 0.85), gira = levTramo(p, 0.3, 0.8);
        e.alzado = levTramo(p, 0, 0.65);
        e.headPos.set(
          levMix(e.desdePos.x, _levReposo.x, va),
          levMix(e.desdePos.y, _levReposo.y, sube) + Math.sin(p * Math.PI) * 28,
          levMix(e.desdePos.z, _levReposo.z, va));
        // sale con el hocico al cielo y luego encara al Coloso
        const yaw = bossVivo ? Math.atan2(npc.x - _levReposo.x, npc.z - _levReposo.z) : 0;
        levMirar(_levQobj, yaw, levMix(-0.75, 0.26, levTramo(p, 0.55, 0.9)), 0);
        e.headQuat.copy(e.desdeQuat).slerp(_levQobj, gira);
        const ruge = levTramo(p, 0.5, 0.65) * (1 - levTramo(p, 0.9, 1));
        e.jawCur += (0.1 + ruge * 0.5 - e.jawCur) * Math.min(1, dt * 12);
        e.abreObj = ruge; e.furiaObj = 0.3 + ruge * 0.7;
        if(!e.rugio && p >= 0.6){
          e.rugio = true; levRugido(e);
        }
        if(ruge > 0.5) shake = Math.max(shake, 0.4 * ruge);
        e.estelaCd -= dt;
        if(e.estelaCd <= 0 && p < 0.6){
          e.estelaCd = 0.07;
          const x = levMix(e.headPos.x, 0, 0.3) + rnd(-45, 45);
          levSalpicar(parts, x, surf, -LEV_CFG.rutaNorte + rnd(-8, 26), 9, 190, 30);
          levEspuma(parts, x, -LEV_CFG.rutaNorte, rnd(45, 70), 1.1);
        }
        if(p >= 1){
          e.estado = 'atacando'; e.faseT = 0;
          e.attackTime = 0; e.currentBite = -1; e.biteHitDone = false; e.mordiscosHechos = 0;
        }
        break;
      }

      case 'atacando': {
        mar.position.y = LEV_CFG.aguaMaxY + Math.sin(t * 3.0) * 1.0;
        M.matAgua.opacity = LEV_CFG.aguaOpacity;
        const surf = mar.position.y;
        e.alzado = 1;
        e.attackTime += dt;
        const intervalo = LEV_CFG.intervaloMordisco;
        const n = Math.floor(e.attackTime / intervalo);
        const l = e.attackTime - n * intervalo;
        const activo = n < LEV_CFG.mordiscosTotales && bossVivo;

        if(n !== e.currentBite){
          e.currentBite = n; e.biteHitDone = false;
          if(activo) levAviso(1.0);
        }

        const tx = npc.x, tz = npc.z;      // si muere, termina el gesto donde cayó
        levPosReposo(e, _levReposo);
        const yaw = Math.atan2(tx - LEV_CFG.reposo.x, tz - LEV_CFG.reposo.z);
        const lado = n % 2 ? -1 : 1;

        // pesos de cada tramo (continuos)
        const carga = levTramo(l, 0, 0.55) * (1 - levTramo(l, 0.62, 0.85));
        let golpe = l < 0.62 ? 0 : l < 1.0 ? Math.pow((l - 0.62) / 0.38, 2.2) : l < 1.5 ? 1 : 1 - levTramo(l, 1.5, 2.35);
        const desgarro = levTramo(l, 1.0, 1.1) * (1 - levTramo(l, 1.3, 1.52));

        // orientación: carga hacia atrás, estocada ladeada, sacudida al desgarrar
        const pitch = 0.26 - carga * 0.55 + golpe * 0.02 + Math.sin(e.faseT * 2.2) * 0.04 * (1 - golpe);
        levMirar(_levQobj,
          yaw - lado * 0.75 * levTramo(l, 0.15, 0.8) * (1 - levTramo(l, 1.6, 2.4)) + Math.sin(l * 34) * 0.16 * desgarro,
          pitch,
          lado * 0.22 * golpe + Math.sin(l * 41) * 0.2 * desgarro);
        e.headQuat.slerp(_levQobj, Math.min(1, dt * 11));

        // posición exacta para que la boca caiga sobre el Coloso
        _levMorder.set(LEV_BOCA.x, LEV_BOCA.y, LEV_BOCA.z).multiplyScalar(LEV_CFG.escalaCabeza).applyQuaternion(e.headQuat);
        _levMorder.set(tx - _levMorder.x, LEV_CFG.alturaMordisco - _levMorder.y, tz - _levMorder.z);
        _levCarga.copy(_levReposo);
        _levCarga.x += lado * 45 * carga - Math.sin(yaw) * 36 * carga;
        _levCarga.y += 34 * carga;
        _levCarga.z -= Math.cos(yaw) * 36 * carga;
        e.headPos.copy(_levCarga).lerp(_levMorder, golpe);
        if(l > 0.62 && l < 1.0) e.headPos.y += Math.sin((l - 0.62) / 0.38 * Math.PI) * 34;

        const boca = l < 0.55 ? levMix(0.16, 0.55, levSuave(l / 0.55)) : l < 0.9 ? 0.6 : l < 1.02 ? levMix(0.6, 0.14, levSuave((l - 0.9) / 0.1)) : l < 1.5 ? 0.14 : 0.16;
        e.jawCur += (boca - e.jawCur) * Math.min(1, dt * 24);
        e.abreObj = Math.max(carga, golpe * 0.6); e.furiaObj = Math.max(0.35, carga, golpe);

        // la aleta del lado del golpe se alza en la carga y azota al morder
        if(l < 0.1) e.ladoAleta = lado;
        const suav = Math.min(1, dt * 12);
        e.cargaAleta += ((activo ? carga : 0) - e.cargaAleta) * suav;
        e.golpeAleta += ((activo ? golpe : 0) - e.golpeAleta) * Math.min(1, dt * 18);

        if(l >= 1.0 && !e.biteHitDone && n < LEV_CFG.mordiscosTotales){
          e.biteHitDone = true;
          if(bossVivo){
            levAzote(e, ud, surf);
            e.mordiscosHechos++;
            hurtNpc(LEV_CFG.dmgPorMordisco);
            levDanoColoso(npc.x, LEV_CFG.alturaMordisco, npc.z);
            boom(npc.x, LEV_CFG.alturaMordisco, npc.z, 58, 0xffd414, 0.35);
            boom(npc.x, LEV_CFG.alturaMordisco, npc.z, 36, 0xe8fbff, 0.22);
            levAnillo(npc.x, npc.z, 105, 0x56fff0);
            levAnillo(npc.x, npc.z, 66, 0xffc400);
            levSalpicar(parts, npc.x, LEV_CFG.alturaMordisco, npc.z, 40, 130, 30);
            shake = Math.max(shake, 0.95);
          }
        }

        const fin = e.attackTime >= LEV_CFG.mordiscosTotales * intervalo;
        const sinPresa = !bossVivo && golpe < 0.01;
        if(fin || sinPresa){
          e.estado = 'hundiendo'; e.faseT = 0; e.rugio = false;
          e.desdePos.copy(e.headPos); e.desdeQuat.copy(e.headQuat);
          log('🐍 El Leviatán se regresa al mar');
        }
        break;
      }

      case 'hundiendo': {
        mar.position.y = LEV_CFG.aguaMaxY + Math.sin(t * 2.4) * 0.7;
        M.matAgua.opacity = LEV_CFG.aguaOpacity;
        const surf = mar.position.y;
        const p = clamp(e.faseT / LEV_CFG.duracionHundir, 0, 1);
        // 1) rugido final alzándose  2) zambullida en arco hacia el oeste
        e.cargaAleta *= Math.max(0, 1 - dt * 6);
        e.golpeAleta *= Math.max(0, 1 - dt * 4);
        const N = LEV_CFG.rutaNorte;
        const alza = levTramo(p, 0, 0.3), k = clamp((p - 0.34) / 0.66, 0, 1);
        const q = k * k * (1.6 - 0.6 * k), v = 1 - q;
        const ax = e.desdePos.x, ay = e.desdePos.y + 30 * alza, az = e.desdePos.z - 12 * alza;
        e.headPos.set(
          v * v * ax + 2 * v * q * -40 - q * q * 175,
          v * v * ay + 2 * v * q * 290 + q * q * -175,
          v * v * az + 2 * v * q * (-N - 18) + q * q * -N);
        levMirar(_levQobj,
          levMix(Math.atan2(-ax, 180), -Math.PI / 2, levSuave(k * 2)),
          levMix(-0.55 * alza, 1.3, levSuave(k * 1.5)),
          Math.sin(k * Math.PI) * 0.45);
        e.headQuat.copy(e.desdeQuat).slerp(_levQobj, levTramo(p, 0, 0.45));
        const ruge = levTramo(p, 0.05, 0.18) * (1 - levTramo(p, 0.36, 0.55));
        e.jawCur += (0.08 + ruge * 0.55 - e.jawCur) * Math.min(1, dt * 12);
        e.abreObj = ruge; e.furiaObj = 0.25 + ruge * 0.75;
        if(!e.rugio && p >= 0.14){ e.rugio = true; levRugido(e); shake = Math.max(shake, 0.6); }
        e.alzado = 1 - levTramo(p, 0.5, 1);
        e.hundido = Math.max(0, e.faseT - LEV_CFG.duracionHundir * 0.6);
        // estallido de agua al clavar la cabeza
        _levV.set(0, 0, 100).applyQuaternion(e.headQuat).add(e.headPos);
        e.estelaCd -= dt;
        if(_levV.y < surf + 12 && k > 0.2 && e.headPos.y > -110 && e.estelaCd <= 0){
          e.estelaCd = 0.05;
          const x = clamp(_levV.x, -230, 230);
          levSalpicar(parts, x, surf, -N, 20, 250, 46);
          levEspuma(parts, x, -N, rnd(64, 90), 1.3);
          shake = Math.max(shake, 0.45);
        }
        if(p >= 1){
          e.estado = 'esperando_agua'; e.faseT = 0; e.alzado = 0;
          cabeza.visible = false;
        }
        break;
      }

      case 'esperando_agua': {
        mar.position.y = LEV_CFG.aguaMaxY + Math.sin(t * 2.0) * 0.6;
        const surf = mar.position.y;
        e.hundido += dt;
        e.dist = Math.min(levCamino().total, e.dist + 40 * dt);
        // remolino donde desapareció la cabeza
        e.estelaCd -= dt;
        if(e.estelaCd <= 0 && e.faseT < 4){
          e.estelaCd = 0.11;
          const a = e.faseT * 5, r = 42 * (1 - e.faseT / 5);
          const x = -110 + Math.cos(a) * r, z = -LEV_CFG.rutaNorte + Math.sin(a) * r * 0.7;
          levEspuma(parts, x, z, 18 + r * 0.6, 1.0);
          levGota(parts, x, surf - 6, z, 0, rnd(10, 22), 0, rnd(2.5, 7), 0.9, true);
        }
        if(e.faseT >= LEV_CFG.esperaTrasHundir){
          e.estado = 'desvaneciendo_agua'; e.faseT = 0;
          cuerpo.visible = false;
          for(const f of ud.aletones) f.visible = false;
        }
        break;
      }

      case 'desvaneciendo_agua': {
        const p = clamp(e.faseT / LEV_CFG.duracionDesvanecerAgua, 0, 1);
        const k = levSuave(p);
        mar.position.y = levMix(LEV_CFG.aguaMaxY, LEV_CFG.aguaMinY, k);
        M.matAgua.opacity = LEV_CFG.aguaOpacity * (1 - k);
        M.matEspuma.opacity = 0.45 * (1 - k);
        M.anilloMat.opacity = 0.3 * (1 - k);
        levActualizarParticulas(parts, dt, mar.position.y);
        if(p >= 1) dropEnt(e);
        return;
      }
    }

    // ---- común a las fases con criatura visible ----
    const surf = mar.position.y;
    if(cabeza.visible){
      if(e.estado !== 'rodeando') levProtegerArena(e);
      levAplicarCabeza(e, cabeza, dt);
    }
    if(cuerpo.visible){
      levActualizarCuerpo(e, cuerpo, surf);
      levAnimarAletones(e, ud, surf, dt);
      levInteraccionAgua(e, ud, dt, surf);
      if(cabeza.visible && e.estado !== 'rodeando') levEscurrir(e, ud, dt);
    }
    if(cabeza.visible) levAliento(e, ud, dt);
    levActualizarParticulas(parts, dt, surf);
  },

  onDestroy(e){
    levRestaurarCamara();
    if(!e.mesh) return;
    const geos = new Set(), mats = new Set();
    e.mesh.traverse(obj => {
      if(obj.geometry) geos.add(obj.geometry);
      if(obj.material) (Array.isArray(obj.material) ? obj.material : [obj.material]).forEach(m => mats.add(m));
      if(obj.isInstancedMesh) obj.dispose();
    });
    geos.forEach(g => g.dispose());
    mats.forEach(m => m.dispose());
  },

  info(e){
    if(e.estado === 'inundando') return 'inundando exterior';
    if(e.estado === 'rodeando') return 'rodeando por fuera';
    if(e.estado === 'emergiendo') return 'emergiendo';
    if(e.estado === 'atacando') return `mordisco ${e.mordiscosHechos}/${LEV_CFG.mordiscosTotales}`;
    if(e.estado === 'hundiendo') return 'sumergiéndose';
    if(e.estado === 'esperando_agua') return 'agua (5 s)';
    return 'desvaneciendo agua';
  }
};
