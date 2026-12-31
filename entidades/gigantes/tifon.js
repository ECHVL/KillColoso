// =====================================================================
//  ENTIDAD: TIFÓN — EL PADRE DE LOS MONSTRUOS (v2)
//  Archivo: entidades/gigantes/tifon.js
// ---------------------------------------------------------------------
//  LÍNEA DE TIEMPO (62 s en total):
//   ENTRADA 12 s   0-5   la tierra exterior se derrumba (la cámara tiembla)
//                  5-8   vacío absoluto
//                  8-12  Tifón y 4 serpientes-dragón emergen
//   ATAQUES 40 s   12.8  5 puñetazos (200 c/u ........ 1000)
//                  26.5  4 mordidas en orden al azar (500 c/u = 2000)
//                  36.9  carga del aliento
//                  39.5  llamaradas 5 s ............. 2000
//                  44.5  arena ardiendo 5 s ......... 1000   TOTAL 6000
//   SALIDA 10 s    52-56.5 Tifón se desvanece en el vacío
//                  55-60   la tierra vuelve a subir ; 62 fin
//  El escudo del Coloso sigue reduciendo el daño (regla del juego).
//  Los números ajustables están en TF (abajo).
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

(function(){
'use strict';

// ================= CONSTANTES AJUSTABLES =================
const TF = {
  // Tiempos (s)
  DERRUMBE: 5, VACIO: 3, ENTRADA: 12, FIN_ATAQUES: 52, TOTAL: 62,
  T_PUNOS: 12.8, DUR_PUNO: 2.6, T_MORDIDAS: 26.5, DUR_MORDIDA: 2.6,
  T_CARGA: 36.9, T_ALIENTO: 39.5, T_ARDER: 44.5, T_FINAL: 49.5,
  // Daño
  DMG_PUNO: 200, DMG_MORDIDA: 500, DMG_ALIENTO: 2000, DMG_ARDER: 1000,
  // Cámara durante el evento (se restaura al terminar)
  CAM_ELEV: 43, CAM_ZOOM: 1.36, CAM_DIST_MIN: 1260,
  // Rendimiento: baja estos máximos si tu teléfono va lento
  MAX_FUEGO: 800, MAX_HUMO: 220, MAX_ROCA: 320
};

// Esquinas de las serpientes: [x, z]. Fuera de los muros (±188).
const ESQUINAS = [[-258, -70], [258, -70], [-226, 200], [226, 200]];
const ROJOS = [0xa31b1b, 0xc2361a, 0x7d1230, 0x9a2f14];

// ================= MATEMÁTICAS =================
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const c01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const sm = v => { v = c01(v); return v * v * (3 - 2 * v); };
const mix = (a, b, k) => a + (b - a) * k;
const tramo = (t, a, b) => c01((t - a) / (b - a));
const salida = v => 1 - Math.pow(1 - c01(v), 3);
const pasado = v => { v = c01(v) - 1; return 1 + v * v * (2.4 * v + 1.4); }; // ease con rebote
const az = (a, b) => a + Math.random() * (b - a);
const UP = V(0, 1, 0);

// ================= CONSTRUCTOR DE MALLAS LOW-POLY =================
// Junta muchas piezas en UNA sola geometría (pocas llamadas de dibujo).
function Malla(){
  const pos = [], col = [], tmp = new THREE.Color();
  function tri(a, b, c, color, centro, liso){
    // Orienta la cara hacia fuera del centro de la pieza
    if(centro){
      const n = V().subVectors(b, a).cross(V().subVectors(c, a));
      const m = V().add(a).add(b).add(c).multiplyScalar(1 / 3).sub(centro);
      if(n.dot(m) < 0){ const s = b; b = c; c = s; }
    }
    tmp.setHex(color).multiplyScalar(liso ? 1 : 0.91 + Math.random() * 0.18);
    for(const p of [a, b, c]){ pos.push(p.x, p.y, p.z); col.push(tmp.r, tmp.g, tmp.b); }
  }
  // Elipsoide facetado (músculos, cráneo, rocas)
  function bola(x, y, z, rx, ry, rz, color, lados = 8, anillos = 5, rz_rot = 0){
    const C = V(x, y, z), cr = Math.cos(rz_rot), sr = Math.sin(rz_rot);
    const P = (j, i) => {
      const th = j / anillos * Math.PI, ph = (i + (j % 2) * 0.5) / lados * Math.PI * 2;
      const lx = Math.sin(th) * Math.cos(ph) * rx, ly = Math.cos(th) * ry, lz = Math.sin(th) * Math.sin(ph) * rz;
      return V(x + lx * cr - ly * sr, y + lx * sr + ly * cr, z + lz);
    };
    for(let j = 0; j < anillos; j++) for(let i = 0; i < lados; i++){
      if(j > 0) tri(P(j, i), P(j, i + 1), P(j + 1, i), color, C);
      if(j < anillos - 1) tri(P(j, i + 1), P(j + 1, i + 1), P(j + 1, i), color, C);
    }
  }
  // Cilindro/cono entre dos puntos
  function tubo(a, b, r0, r1, color, lados = 7){
    const d = V().subVectors(b, a).normalize();
    const u = V().crossVectors(d, Math.abs(d.y) > 0.9 ? V(1, 0, 0) : UP).normalize();
    const w = V().crossVectors(d, u);
    const C = V().addVectors(a, b).multiplyScalar(0.5);
    const P = (base, r, i) => {
      const g = i / lados * Math.PI * 2;
      return base.clone().addScaledVector(u, Math.cos(g) * r).addScaledVector(w, Math.sin(g) * r);
    };
    for(let i = 0; i < lados; i++){
      tri(P(a, r0, i), P(a, r0, i + 1), P(b, r1, i), color, C);
      if(r1 > 0.01) tri(P(a, r0, i + 1), P(b, r1, i + 1), P(b, r1, i), color, C);
      tri(a, P(a, r0, i + 1), P(a, r0, i), color, C);
      if(r1 > 0.01) tri(b, P(b, r1, i), P(b, r1, i + 1), color, C);
    }
  }
  function geo(){
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  }
  return { tri, bola, tubo, geo };
}

// ================= PARTÍCULAS (InstancedMesh, sin crear objetos) =================
function Particulas(padre, max, geo, mat, modo){
  const m = new THREE.InstancedMesh(geo, mat, max);
  m.frustumCulled = false;
  const dummy = new THREE.Object3D(), col = new THREE.Color();
  for(let i = 0; i < max; i++) m.setColorAt(i, col);
  m.count = 0;
  padre.add(m);
  const L = [];
  for(let i = 0; i < max; i++) L.push({t: 1, vida: 0});
  let cursor = 0;
  return {
    emitir(x, y, z, vx, vy, vz, vida, tam, color, grav = 0, suelo = false){
      const p = L[cursor]; cursor = (cursor + 1) % max;
      p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz;
      p.t = 0; p.vida = vida; p.tam = tam; p.c = color; p.g = grav; p.s = suelo;
      p.r = Math.random() * 6;
    },
    actualizar(dt){
      let n = 0;
      for(let i = 0; i < max; i++){
        const p = L[i];
        if(p.t >= p.vida) continue;
        p.t += dt;
        if(p.t >= p.vida) continue;
        p.vy -= p.g * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        // Rebote solo sobre la arena
        if(p.s && p.y < p.tam && Math.abs(p.x) < 180 && Math.abs(p.z) < 180){
          p.y = p.tam; p.vy = Math.abs(p.vy) * 0.35; p.vx *= 0.7; p.vz *= 0.7;
        }
        const u = p.t / p.vida;
        let esc = p.tam;
        col.setHex(p.c);
        if(modo === 'fuego'){ esc *= (0.6 + Math.sin(u * Math.PI) * 0.7); col.multiplyScalar(1 - u * u); }
        else if(modo === 'humo'){ esc *= (0.5 + u * 1.6) * (u > 0.7 ? (1 - u) / 0.3 : 1); }
        else if(u > 0.75) esc *= (1 - u) / 0.25;
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(p.r + p.t * 3, p.r * 2 + p.t * 2, p.r);
        dummy.scale.setScalar(Math.max(0.01, esc));
        dummy.updateMatrix();
        m.setMatrixAt(n, dummy.matrix);
        m.setColorAt(n, col);
        n++;
      }
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
      if(m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  };
}

// ================= COLOCAR SEGMENTOS DE CADENAS =================
const _X = new THREE.Vector3(), _Y = new THREE.Vector3(), _Z = new THREE.Vector3();
const _M = new THREE.Matrix4(), _S = new THREE.Vector3();
// Base ortonormal: Y = dirección, Z lo más cercano posible a "guia"
function base(dir, guia){
  _Y.copy(dir).normalize();
  _Z.copy(guia).addScaledVector(_Y, -guia.dot(_Y));
  if(_Z.lengthSq() < 1e-4) _Z.set(1, 0, 0).addScaledVector(_Y, -_Y.x);
  _Z.normalize();
  _X.crossVectors(_Y, _Z);
}
function ponerSegmento(inst, i, a, b, r, guia, solape = 1.3){
  _S.subVectors(b, a);
  const len = Math.max(0.01, _S.length());
  base(_S, guia);
  _M.makeBasis(_X, _Y, _Z);
  _X.set(r, len * solape, r);
  _M.scale(_X);
  _M.setPosition(a.x, a.y, a.z);
  inst.setMatrixAt(i, _M);
}
function orientar(obj, dir, guia){
  base(dir, guia);
  _M.makeBasis(_X, _Y, _Z);
  obj.quaternion.setFromRotationMatrix(_M);
}

// ================= MODELO DE TIFÓN =================
const PIEL = 0xb98d58, PIEL2 = 0x916a40, PIEL3 = 0x6e4c2e, NEGRO = 0x2c2038,
      NEGRO2 = 0x49325a, FUEGO = 0xff7a12, ALA1 = 0x9a876c, ALA2 = 0x77654f,
      ALA3 = 0x54453a, HUESO = 0xe8dcc0;

function crearTifon(reg){
  const std = reg(new THREE.MeshStandardMaterial({vertexColors: true, flatShading: true, roughness: 0.8, emissive: 0x1c0e05, side: THREE.DoubleSide}));
  const luz = reg(new THREE.MeshBasicMaterial({color: 0xffb020}));
  const venas = reg(new THREE.MeshBasicMaterial({vertexColors: true}));
  const stdI = reg(new THREE.MeshStandardMaterial({vertexColors: true, flatShading: true, roughness: 0.8, emissive: 0x1c0e05, side: THREE.DoubleSide}));
  const malla = (M, mat = std) => { const x = new THREE.Mesh(reg(M.geo()), mat); x.frustumCulled = false; return x; };

  const titan = new THREE.Group();

  // ---------- TORSO (pivote en la cintura) ----------
  const torso = new THREE.Group(); torso.position.set(0, -20, -320); titan.add(torso);
  const T = Malla();
  T.bola(0, 8, 0, 92, 46, 62, NEGRO, 12, 6);                 // cadera serpentina
  T.bola(0, 55, -4, 76, 66, 50, PIEL2, 12, 7);               // vientre (tronco largo)
  T.bola(0, 112, -8, 118, 62, 56, PIEL2, 12, 7);             // caja torácica
  for(let f = 0; f < 4; f++) for(const s of [-1, 1])         // 8 abdominales
    T.bola(s * (20 - f), 82 - f * 21, 46 - f * 1.5, 19 - f, 11, 12, PIEL, 7, 4);
  for(const s of [-1, 1]){
    T.bola(s * 52, 128, 36, 58, 34, 27, PIEL, 10, 6, s * 0.16);    // pectorales
    T.bola(s * 100, 106, -6, 34, 70, 40, PIEL2, 9, 6, -s * 0.35);  // dorsales
    for(let k = 0; k < 4; k++){
      T.bola(s * (82 - k * 7), 90 - k * 17, 28 + k, 19, 7, 14, PIEL, 6, 4, s * 0.55); // serratos
      T.bola(s * (50 - k * 4), 60 - k * 16, 34, 12, 14, 14, PIEL2, 6, 4, -s * 0.4);   // oblicuos
    }
    T.bola(s * 58, 166, -8, 62, 24, 34, PIEL, 8, 5, -s * 0.38);    // trapecios
    T.bola(s * 172, 148, 4, 62, 56, 52, PIEL, 10, 7, -s * 0.3);    // deltoides
    T.bola(s * 138, 146, 2, 50, 36, 40, PIEL2, 8, 5);
    // escamas negras que trepan desde la cintura
    for(let k = 0; k < 9; k++) T.tubo(V(s * (8 + k * 10), 14, 56 - k * 4), V(s * (14 + k * 10), 46 + (k % 3) * 12, 52 - k * 4), 9, 0, NEGRO2, 4);
  }
  T.tubo(V(0, 158, 4), V(0, 220, 28), 46, 34, PIEL2, 10);    // cuello
  for(const s of [-1, 1]) T.tubo(V(s * 34, 192, 24), V(s * 9, 154, 46), 11, 8, PIEL, 6);
  torso.add(malla(T));
  // Venas de magma
  const Vn = Malla();
  const vena = pts => { for(let i = 0; i < pts.length - 1; i++) Vn.tubo(V(...pts[i]), V(...pts[i + 1]), 2.4, 1.6, 0xff6a00, 4); };
  vena([[0, 158, 60], [0, 120, 66], [-3, 92, 60], [2, 70, 61], [-1, 45, 60], [0, 18, 62]]);
  for(const s of [-1, 1]){
    vena([[0, 120, 66], [s * 30, 108, 64], [s * 52, 114, 66], [s * 88, 140, 54]]);
    vena([[s * 30, 108, 64], [s * 44, 84, 52], [s * 40, 64, 52]]);
  }
  torso.add(malla(Vn, venas));

  // ---------- CABEZA ----------
  const cabeza = new THREE.Group(); cabeza.position.set(0, 242, 40); torso.add(cabeza);
  const H = Malla();
  H.bola(0, 10, -4, 46, 50, 44, PIEL2, 12, 8);
  H.bola(0, 27, 26, 34, 12, 16, PIEL, 10, 5);               // frente / ceño
  // Cabellera negra: casquete, mechones que caen a los lados y flequillo
  H.bola(0, 42, -10, 49, 27, 44, NEGRO, 12, 7);
  for(const s of [-1, 1]){
    for(let k = 0; k < 4; k++){
      const a = V(s * (24 + k * 7), 52 - k * 9, 18 - k * 9);
      const b = V(s * (52 + k * 8), 20 - k * 12, 16 - k * 12);
      H.tubo(a, b, 13, 9, k % 2 ? NEGRO2 : NEGRO, 5);
      H.tubo(b, V(s * (62 + k * 16), -34 - k * 10, 4 - k * 14), 9, 0, NEGRO, 5);
    }
    H.tubo(V(s * 4, 56, 22), V(s * 36, 36, 40), 11, 0, NEGRO, 5);
  }
  for(const s of [-1, 1]){
    H.bola(s * 18, 20, 39, 20, 5.5, 9, NEGRO, 7, 4, s * 0.4);    // cejas furiosas
    H.bola(s * 26, -6, 32, 17, 14, 14, PIEL, 7, 5);             // pómulos
    H.bola(s * 45, 6, -2, 8, 16, 9, PIEL2, 6, 4);               // orejas
    H.tubo(V(s * 26, -10, 30), V(s * 36, -40, 16), 13, 8, PIEL2);
  }
  H.tubo(V(0, 14, 40), V(0, -6, 52), 7, 11, PIEL, 6);
  H.bola(0, -18, 33, 28, 9, 17, PIEL3, 10, 4);              // paladar
  for(let i = -4; i <= 4; i++){
    const col = Math.abs(i) === 3, x = i * 5.6, z = 47 - Math.abs(i) * 2.2;
    H.tubo(V(x, -20, z), V(x, col ? -40 : -30, z + 1), col ? 4 : 3, 0, HUESO, 5);
  }
  // Melena superior y cuernos
  for(let i = 0; i < 26; i++){
    const a = i / 26 * Math.PI * 2, r = 30 + (i % 3) * 6;
    const p = V(Math.cos(a) * r, 40 - (i % 3) * 5, Math.sin(a) * r * 0.8 - 12);
    H.tubo(p, V(p.x * 1.55, p.y + 24 - (i % 4) * 9, p.z - 24), 11, 0, NEGRO, 5);
  }
  for(const s of [-1, 1]){
    const pts = [V(s * 28, 42, 14), V(s * 58, 66, 6), V(s * 74, 98, 2), V(s * 68, 130, 14), V(s * 52, 150, 30)];
    for(let i = 0; i < 4; i++) H.tubo(pts[i], pts[i + 1], 14 - i * 3.3, 10.7 - i * 3.3, i < 2 ? NEGRO2 : PIEL3, 6);
  }
  cabeza.add(malla(H));
  const Oj = Malla();
  for(const s of [-1, 1]){
    Oj.bola(s * 17, 8, 45, 12, 6.5, 6, 0xff8c00, 8, 4, s * 0.35);
    Oj.bola(s * 16, 8, 50, 6, 3.5, 3, 0xfff27a, 7, 4, s * 0.35);
    // rayos naranjas que salen de las sienes (como en la referencia)
    const pts = [[38, 20, 24], [60, 30, 26], [68, 22, 26], [92, 40, 20], [100, 34, 20], [124, 56, 12]];
    for(let i = 0; i < pts.length - 1; i++)
      Oj.tubo(V(s * pts[i][0], pts[i][1], pts[i][2]), V(s * pts[i + 1][0], pts[i + 1][1], pts[i + 1][2]), 4 - i * 0.7, 3.3 - i * 0.65, 0xff8c10, 4);
  }
  const ojos = malla(Oj, venas); cabeza.add(ojos);
  // Resplandor dentro de la boca
  const boca = new THREE.Mesh(reg(new THREE.SphereGeometry(1, 10, 8)), luz);
  boca.position.set(0, -26, 28); boca.scale.set(19, 7, 14); cabeza.add(boca);
  // Mandíbula con barba de fuego
  const mandibula = new THREE.Group(); mandibula.position.set(0, -20, 4); cabeza.add(mandibula);
  const J = Malla();
  J.bola(0, -20, 22, 30, 13, 25, PIEL2, 10, 5);
  J.bola(0, -24, 40, 17, 10, 10, PIEL, 7, 4);
  for(let i = -4; i <= 4; i++){
    const col = Math.abs(i) === 2, x = i * 5.2, z = 42 - Math.abs(i) * 2.2;
    J.tubo(V(x, -13, z), V(x, col ? 7 : -3, z), col ? 3.6 : 2.8, 0, HUESO, 5);
  }
  for(let i = -5; i <= 5; i++){
    const x = i * 5.5, l = 46 - Math.abs(i) * 4;
    J.tubo(V(x, -26, 34 - Math.abs(i) * 2), V(x * 1.4, -26 - l, 38 - Math.abs(i) * 3), 7, 0, i % 2 ? NEGRO : NEGRO2, 5);
  }
  mandibula.add(malla(J));
  // Lenguas de fuego siempre visibles en la boca
  const Fl = Malla();
  Fl.tubo(V(0, 0, 0), V(0, 0, 1), 1, 0, 0xffffff, 6);
  const geoLlama = reg(Fl.geo());
  const matLlama = reg(new THREE.MeshBasicMaterial({color: 0xff6a00, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false}));
  const llamas = [];
  for(let i = 0; i < 7; i++){
    const f = new THREE.Mesh(geoLlama, matLlama);
    f.position.set((i - 3) * 6, -26, 36 - Math.abs(i - 3) * 2);
    cabeza.add(f); llamas.push(f);
  }

  // ---------- ALAS (3 huesos cada una, plumas en capas) ----------
  const alas = [];
  for(const s of [-1, 1]){
    const huesos = [];
    const tramos = [[s * 250, 180, -30], [s * 310, 50, -10], [s * 270, -120, 0]];
    let padre = torso, origen = V(s * 92, 134, -52);
    for(let k = 0; k < 3; k++){
      const g = new THREE.Group(); g.position.copy(origen); padre.add(g);
      const fin = V(...tramos[k]), W = Malla();
      W.tubo(V(), fin, 30 - k * 8, 22 - k * 8, ALA3, 7);
      W.bola(fin.x, fin.y, fin.z, 26 - k * 6, 26 - k * 6, 20, ALA3, 7, 4);
      for(let capa = 0; capa < 3; capa++){
        const n = 9 + capa * 2;
        for(let i = 0; i < n; i++){
          const u = (i + (capa % 2) * 0.5) / n;
          const p = fin.clone().multiplyScalar(u);
          const largo = [300, 190, 100][capa] * (0.75 + k * 0.17 + u * 0.12);
          const inc = s * (0.08 + (k + u) * 0.27);
          const d = V(Math.sin(inc), -Math.cos(inc), 0);
          const l = V(-d.y, d.x, 0).multiplyScalar(30 - capa * 6);
          const z = -16 + capa * 11 + (i % 2) * 2;
          p.z += z;
          const m1 = p.clone().addScaledVector(d, largo * 0.72).add(l);
          const m2 = p.clone().addScaledVector(d, largo * 0.72).sub(l);
          const punta = p.clone().addScaledVector(d, largo);
          const col = [ALA3, ALA2, ALA1][capa];
          W.tri(p, m1, m2, col); W.tri(m1, punta, m2, col);
          W.tubo(p, punta, 3, 0, ALA3, 3);              // cañón de la pluma
        }
      }
      W.tubo(fin, V(fin.x + s * 16, fin.y + 46, 10), 9, 0, HUESO, 5); // garra del ala
      g.add(malla(W));
      huesos.push(g); padre = g; origen = fin;
    }
    alas.push({s, huesos});
  }

  // ---------- BRAZOS (IK) ----------
  const brazos = [];
  const L1 = 240, L2 = 230;
  for(const s of [-1, 1]){
    const A1 = Malla();
    A1.tubo(V(0, 0, 0), V(0, L1, 0), 34, 26, PIEL2, 10);
    A1.bola(0, L1 * 0.46, 20, 38, 80, 32, PIEL, 10, 7);         // bíceps
    A1.bola(0, L1 * 0.40, -20, 36, 88, 30, PIEL, 10, 7);        // tríceps
    A1.bola(s * 14, L1 * 0.16, 6, 36, 52, 34, PIEL2, 8, 5);
    A1.bola(0, L1, 0, 31, 31, 31, PIEL2, 8, 5);
    A1.tubo(V(s * 26, 20, 26), V(s * 20, L1 * 0.8, 34), 3, 2, PIEL3, 4);
    const A2 = Malla();
    A2.tubo(V(0, 0, 0), V(0, L2, 0), 29, 19, PIEL2, 10);
    A2.bola(12, L2 * 0.27, 8, 31, 68, 29, PIEL, 10, 7);
    A2.bola(-14, L2 * 0.32, -6, 27, 72, 26, PIEL, 10, 7);
    A2.tubo(V(0, L2 * 0.76, 0), V(0, L2 * 0.95, 0), 28, 28, NEGRO, 10);   // brazalete
    A2.tubo(V(0, L2 * 0.78, 0), V(0, L2 * 0.81, 0), 31, 31, FUEGO, 10);
    for(let i = 0; i < 6; i++){
      const a = i / 6 * Math.PI * 2;
      A2.tubo(V(Math.cos(a) * 26, L2 * 0.86, Math.sin(a) * 26), V(Math.cos(a) * 46, L2 * 0.82, Math.sin(a) * 46), 7, 0, HUESO, 4);
    }
    const Mn = Malla();
    Mn.bola(0, 26, 0, 42, 36, 28, PIEL2, 10, 6);
    for(let i = 0; i < 4; i++) Mn.bola(-27 + i * 18, 54, 8, 11, 11, 14, PIEL, 6, 4); // nudillos
    const sup = malla(A1), inf = malla(A2), mano = new THREE.Group();
    mano.add(malla(Mn));
    const dedos = [];
    for(let i = 0; i < 5; i++){
      const F = Malla(), pulgar = i === 4;
      F.tubo(V(0, 0, 0), V(0, 28, 0), 10, 8.5, PIEL, 6);
      F.tubo(V(0, 28, 0), V(0, 50, 7), 8.5, 6, PIEL2, 6);
      F.tubo(V(0, 50, 7), V(0, 68, 20), 5.5, 0, NEGRO, 5);
      const d = malla(F);
      if(pulgar){ d.position.set(-s * 36, 20, 12); d.rotation.z = s * 0.8; }
      else d.position.set(-27 + i * 18, 54, 2);
      mano.add(d); dedos.push(d);
    }
    titan.add(sup, inf, mano);
    brazos.push({s, sup, inf, mano, dedos, L1, L2,
      pos: V(s * 300, 60, -210), hombro: V(), codo: V(), muneca: V(), puno: V()});
  }

  // ---------- CUERPO SERPENTINO Y CABELLERA (instanciados) ----------
  const Sg = Malla();
  Sg.tubo(V(0, 0, 0), V(0, 1, 0), 1, 0.86, NEGRO, 7);
  Sg.tubo(V(0, 0.2, -0.85), V(0, 0.9, -1.4), 0.25, 0, NEGRO2, 4);
  const geoCola = reg(Sg.geo());
  const N_COLAS = 10, SEG_COLA = 22;
  const colas = new THREE.InstancedMesh(geoCola, stdI, N_COLAS * SEG_COLA);
  colas.frustumCulled = false; titan.add(colas);
  const Pg = Malla();
  Pg.tubo(V(0, 0, 0), V(0, 1, 0), 1, 0.8, 0x3a2a48, 5);
  const N_PELO = 22, SEG_PELO = 9;
  const pelo = new THREE.InstancedMesh(reg(Pg.geo()), stdI, N_PELO * SEG_PELO);
  pelo.frustumCulled = false; titan.add(pelo);

  return {titan, torso, cabeza, mandibula, boca, ojos, llamas, alas, brazos, colas, pelo,
          N_COLAS, SEG_COLA, N_PELO, SEG_PELO, mats: [std, stdI, luz, venas]};
}

// ================= SERPIENTES-DRAGÓN =================
const SEG_SERP = 34;
function crearSerpiente(i, reg, padre){
  const rojo = ROJOS[i];
  const oscuro = new THREE.Color(rojo).multiplyScalar(0.55).getHex();
  const std = reg(new THREE.MeshStandardMaterial({vertexColors: true, flatShading: true, roughness: 0.65, emissive: 0x2a0500, side: THREE.DoubleSide}));
  const stdI = reg(new THREE.MeshStandardMaterial({vertexColors: true, flatShading: true, roughness: 0.65, emissive: 0x2a0500, side: THREE.DoubleSide}));
  const luz = reg(new THREE.MeshBasicMaterial({color: 0xffd530}));
  const aura = reg(new THREE.MeshBasicMaterial({color: 0xff2a00, transparent: true, opacity: 0.085, blending: THREE.AdditiveBlending, depthWrite: false}));
  const malla = M => { const x = new THREE.Mesh(reg(M.geo()), std); x.frustumCulled = false; return x; };

  // Segmento de cuerpo: escamas, vientre claro (+Z) y púas dorsales (-Z)
  const S = Malla();
  S.tubo(V(0, 0, 0), V(0, 1, 0), 1, 0.9, rojo, 9);
  S.tubo(V(0, 0.05, 0.5), V(0, 0.95, 0.5), 0.62, 0.56, 0xe0a458, 6);
  S.tubo(V(0, 0.1, -0.8), V(0, 1.15, -1.75), 0.34, 0, 0x2b0a0a, 4);
  for(const s of [-1, 1]){
    S.tubo(V(s * 0.75, 0, -0.45), V(s * 1.18, 0.75, -0.55), 0.3, 0, oscuro, 4);
    S.tubo(V(s * 0.9, 0.1, 0.15), V(s * 1.15, 0.8, 0.2), 0.28, 0, oscuro, 4);
  }
  const geoSeg = reg(S.geo());
  const cuerpo = new THREE.InstancedMesh(geoSeg, stdI, SEG_SERP);
  const halo = new THREE.InstancedMesh(geoSeg, aura, SEG_SERP);
  cuerpo.frustumCulled = halo.frustumCulled = false;
  padre.add(cuerpo, halo);

  // Cabeza de dragón (mira hacia +Z)
  const cabeza = new THREE.Group(); padre.add(cabeza);
  const H = Malla();
  H.bola(0, 6, 0, 29, 23, 33, rojo, 10, 7);
  H.tubo(V(0, 8, 18), V(0, 4, 76), 21, 11, rojo, 7);           // hocico
  H.bola(0, 5, 76, 13, 10, 10, oscuro, 7, 4);
  H.tubo(V(0, -4, 6), V(0, -3, 74), 16, 8, 0x3a0505, 6);       // paladar
  for(const s of [-1, 1]){
    H.tubo(V(s * 8, 25, 14), V(s * 30, 24, 34), 7, 4, oscuro, 5);   // cresta del ojo
    H.tubo(V(s * 16, 22, -6), V(s * 30, 46, -40), 9, 6, HUESO, 6);  // cuernos curvos
    H.tubo(V(s * 30, 46, -40), V(s * 34, 46, -72), 6, 0, HUESO, 6);
    H.tubo(V(s * 22, 8, -14), V(s * 48, 14, -42), 6, 0, oscuro, 5);
    H.tubo(V(s * 6, 11, 72), V(s * 9, 22, 66), 3.5, 0, HUESO, 4);   // cuerno nasal
    H.tubo(V(s * 9, 9, 70), V(s * 34, 2, 58), 2, 0, FUEGO, 4);      // bigotes
    // aletas laterales
    const o = V(s * 24, 4, -10);
    const p = [V(s * 58, 34, -36), V(s * 66, 8, -44), V(s * 54, -18, -34)];
    for(let k = 0; k < 3; k++) H.tubo(o, p[k], 3.5, 0, HUESO, 4);
    H.tri(o, p[0], p[1], 0xd8541a); H.tri(o, p[1], p[2], 0xb83a12);
    for(let k = 0; k < 6; k++){
      const z = 72 - k * 9, x = s * (7 + k * 1.7), largo = k === 1 ? 20 : 9;
      H.tubo(V(x, -2, z), V(x, -2 - largo, z), 3, 0, HUESO, 4);
    }
  }
  for(let k = 0; k < 5; k++) H.tubo(V(0, 26 - k, 8 - k * 9), V(0, 46 - k * 3, -8 - k * 11), 5, 0, FUEGO, 4);
  cabeza.add(malla(H));
  const O = Malla();
  for(const s of [-1, 1]) O.bola(s * 19, 17, 25, 6, 5, 8, 0xffffff, 6, 4);
  const ojos = new THREE.Mesh(reg(O.geo()), luz); cabeza.add(ojos);
  const mand = new THREE.Group(); mand.position.set(0, -7, 4); cabeza.add(mand);
  const J = Malla();
  J.tubo(V(0, -4, 0), V(0, -6, 66), 18, 7, oscuro, 7);
  J.tubo(V(0, 0, 4), V(0, -1, 62), 10, 4, 0x8a1010, 5);
  for(const s of [-1, 1]){
    for(let k = 0; k < 5; k++){
      const z = 62 - k * 10, x = s * (6 + k * 2), largo = k === 0 ? 17 : 8;
      J.tubo(V(x, 0, z), V(x, largo, z), 2.8, 0, HUESO, 4);
    }
    J.tubo(V(s * 10, -10, 14), V(s * 14, -30, -4), 4, 0, HUESO, 4);
  }
  mand.add(malla(J));

  const puntos = [];
  for(let k = 0; k <= SEG_SERP; k++) puntos.push(V());
  return {i, cx: ESQUINAS[i][0], cz: ESQUINAS[i][1], cuerpo, halo, cabeza, mand, puntos,
          pos: V(), mira: V(), dir: V(0, 0, 1), boca: 0.2, mats: [std, stdI, luz, aura]};
}

// ================= PILAR, TERRENO QUE CAE Y ABISMO =================
function crearMundo(reg, padre){
  const std = reg(new THREE.MeshStandardMaterial({vertexColors: true, flatShading: true, roughness: 0.95}));

  // Pilar gigante que sostiene la arena
  const P = Malla();
  const capas = [[-1.2, 1], [-28, 1.01], [-80, 0.93], [-160, 0.8], [-280, 0.7], [-430, 0.77], [-620, 0.68], [-850, 0.86], [-1200, 1.05]];
  const LADO = 8, N = LADO * 4;
  const borde = (k, c) => {
    const lado = Math.floor(k / LADO) % 4, u = (k % LADO) / LADO * 2 - 1;
    const p = [[u, 1], [1, -u], [-u, -1], [-1, u]][lado];
    const ruido = c < 2 ? 1 : 1 + Math.sin(k * 7.3 + c * 3.1) * 0.09;
    return V(p[0] * 189 * capas[c][1] * ruido, capas[c][0] + (c > 1 ? Math.sin(k * 2.7 + c) * 16 : 0), p[1] * 189 * capas[c][1] * ruido);
  };
  const tonos = [0x6b4a2c, 0x4f3824, 0x5d4a3a, 0x3f2e22, 0x56402c, 0x342a26, 0x2b2226, 0x1d171f];
  for(let c = 0; c < capas.length - 1; c++){
    const centro = V(0, (capas[c][0] + capas[c + 1][0]) / 2, 0);
    for(let k = 0; k < N; k++){
      const a = borde(k, c), b = borde(k + 1, c), d = borde(k, c + 1), e = borde(k + 1, c + 1);
      P.tri(a, b, d, tonos[c], centro); P.tri(b, e, d, tonos[c], centro);
    }
    P.tri(V(0, -1.2, 0), borde(c * 4, 0), borde(c * 4 + 4, 0), tonos[0]);
  }
  for(let k = 0; k < N; k++) P.tri(V(0, -1.2, 0), borde(k, 0), borde(k + 1, 0), tonos[0]);
  // Rocas salientes, púas colgantes y raíces (sobre todo al frente)
  for(let i = 0; i < 70; i++){
    const k = i % 3 ? i % 9 : 8 + (i % 24), c = 1 + (i % 5);
    const p = borde(k, c).lerp(borde(k + 1, c), Math.random());
    if(i % 2) P.bola(p.x, p.y, p.z, az(10, 26), az(8, 18), az(10, 22), tonos[(c + 1) % 8], 6, 4);
    else P.tubo(p, V(p.x * 1.03, p.y - az(35, 100), p.z * 1.03), az(9, 18), 0, tonos[c], 5);
  }
  for(let i = 0; i < 22; i++){
    let p = borde(i < 16 ? i % 9 : 8 + i, 1);
    for(let s = 0; s < 4; s++){
      const q = V(p.x + az(-9, 9) + p.x * 0.012, p.y - az(14, 34), p.z + az(-9, 9) + p.z * 0.012);
      P.tubo(p, q, 4.5 - s, 3.5 - s, 0x3a2414, 4); p = q;
    }
  }
  const pilar = new THREE.Mesh(reg(P.geo()), std);
  padre.add(pilar);

  // Terreno exterior fragmentado
  const cortes = [-900, -600, -380, -190, 0, 190, 380, 600, 900];
  const esq = [];
  for(let j = 0; j < 9; j++){
    esq.push([]);
    for(let i = 0; i < 9; i++){
      let x = cortes[i], z = cortes[j];
      const interior = Math.abs(x) <= 190 && Math.abs(z) <= 190;
      if(!interior && i > 0 && i < 8 && Math.abs(x) !== 190) x += az(-35, 35);
      if(!interior && j > 0 && j < 8 && Math.abs(z) !== 190) z += az(-35, 35);
      esq[j].push(V(x, 0, z));
    }
  }
  const trozos = [];
  for(let j = 0; j < 8; j++) for(let i = 0; i < 8; i++){
    if(i >= 3 && i <= 4 && j >= 3 && j <= 4) continue;
    const q = [esq[j][i], esq[j][i + 1], esq[j + 1][i + 1], esq[j + 1][i]];
    const c = V().add(q[0]).add(q[1]).add(q[2]).add(q[3]).multiplyScalar(0.25);
    const top = q.map(p => V(p.x - c.x, 0, p.z - c.z));
    const h = az(45, 100);
    const bot = top.map(p => V(p.x * 0.72, -h * az(0.7, 1.3), p.z * 0.72));
    const M = Malla(), cen = V(0, -h / 2, 0), fondo = V(0, -h * 1.7, 0);
    M.tri(top[0], top[2], top[1], 0x3a6b3f, null, true); M.tri(top[0], top[3], top[2], 0x3a6b3f, null, true);
    for(let k = 0; k < 4; k++){
      const n = (k + 1) % 4;
      M.tri(top[k], top[n], bot[k], 0x6b4a2c, cen); M.tri(top[n], bot[n], bot[k], 0x54392a, cen);
      M.tri(bot[k], bot[n], fondo, 0x3a2a22, cen);
    }
    const m = new THREE.Mesh(reg(M.geo()), std);
    m.position.set(c.x, -0.5, c.z); m.receiveShadow = true;
    padre.add(m);
    trozos.push({m, x: c.x, z: c.z,
      ret: 0.35 + c01((Math.max(Math.abs(c.x), Math.abs(c.z)) - 200) / 600) * 2.3 + Math.random() * 0.55,
      rx: az(-1.3, 1.3), rz: az(-1.3, 1.3)});
  }

  // Remolino en el fondo del abismo
  const abismo = [];
  const colores = [0x3b0f55, 0x5a1420, 0x24104a, 0x6a2606];
  for(let i = 0; i < 4; i++){
    const M = Malla();
    for(let brazo = 0; brazo < 5; brazo++){
      let prev = null;
      for(let k = 0; k <= 14; k++){
        const a = brazo * 1.2566 + k * 0.24, r = 80 + k * 55 + i * 30, w = 8 + Math.sin(k / 14 * Math.PI) * 55;
        const p = [V(Math.cos(a) * (r - w), 0, Math.sin(a) * (r - w)), V(Math.cos(a) * (r + w), 0, Math.sin(a) * (r + w))];
        if(prev){ M.tri(prev[0], prev[1], p[0], colores[i]); M.tri(prev[1], p[1], p[0], colores[i]); }
        prev = p;
      }
    }
    const m = new THREE.Mesh(reg(M.geo()), reg(new THREE.MeshBasicMaterial({vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide})));
    m.position.set(0, -620 - i * 110, -120); m.frustumCulled = false;
    padre.add(m); abismo.push(m);
  }
  return {pilar, trozos, abismo};
}

// ================= ESTADO, CÁMARA Y AMBIENTE =================
function crearEstado(e){
  const grupo = e.mesh;
  const recursos = [];
  const reg = r => { recursos.push(r); return r; };

  const mundo = crearMundo(reg, grupo);
  const tifon = crearTifon(reg);
  grupo.add(tifon.titan);
  const serp = [0, 1, 2, 3].map(i => crearSerpiente(i, reg, grupo));

  const geoChispa = reg(new THREE.TetrahedronGeometry(1));
  const geoRoca = reg(new THREE.DodecahedronGeometry(1));
  const fuego = Particulas(grupo, TF.MAX_FUEGO, geoChispa,
    reg(new THREE.MeshBasicMaterial({transparent: true, blending: THREE.AdditiveBlending, depthWrite: false})), 'fuego');
  const humo = Particulas(grupo, TF.MAX_HUMO, geoRoca,
    reg(new THREE.MeshBasicMaterial({transparent: true, opacity: 0.3, depthWrite: false})), 'humo');
  const roca = Particulas(grupo, TF.MAX_ROCA, geoRoca,
    reg(new THREE.MeshStandardMaterial({flatShading: true, roughness: 1})), 'roca');

  // Capa anaranjada de la arena ardiendo
  const Q = Malla();
  Q.tri(V(-180, 0, -180), V(-180, 0, 180), V(180, 0, 180), 0xffffff);
  Q.tri(V(-180, 0, -180), V(180, 0, 180), V(180, 0, -180), 0xffffff);
  const brasa = new THREE.Mesh(reg(Q.geo()), reg(new THREE.MeshBasicMaterial({color: 0xff5600, transparent: true, opacity: 0, depthWrite: false})));
  brasa.position.y = 0.45; brasa.visible = false; grupo.add(brasa);

  // Sombras falsas (puños y cabezas)
  const Sm = Malla();
  for(let i = 0; i < 20; i++){
    const a = i / 20 * Math.PI * 2, b = (i + 1) / 20 * Math.PI * 2;
    Sm.tri(V(), V(Math.cos(b), 0, Math.sin(b)), V(Math.cos(a), 0, Math.sin(a)), 0x000000);
  }
  const geoSombra = reg(Sm.geo());
  const sombras = [];
  for(let i = 0; i < 6; i++){
    const s = new THREE.Mesh(geoSombra, reg(new THREE.MeshBasicMaterial({color: 0x000000, transparent: true, opacity: 0, depthWrite: false})));
    s.visible = false; grupo.add(s); sombras.push(s);
  }

  // Guardar lo que vamos a modificar del juego para restaurarlo
  const esSuelo = o => o.isMesh && o.geometry && o.geometry.type === 'PlaneGeometry' &&
    (o.geometry.parameters || {}).width === 1800;
  const esPiedra = o => o.isMesh && o.geometry && o.geometry.type === 'SphereGeometry' &&
    (o.geometry.parameters || {}).widthSegments === 5 && o.position.y === 6;
  const ocultos = scene.children.filter(esSuelo);   // se restaura al terminar
  ocultos.forEach(o => o.visible = false);
  scene.children.filter(esPiedra).forEach(o => o.visible = false); // piedras del mapa: fuera
  const hemi = scene.children.find(o => o.isHemisphereLight) || null;

  const orden = [0, 1, 2, 3];
  for(let i = 3; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [orden[i], orden[j]] = [orden[j], orden[i]]; }

  return {
    grupo, recursos, mundo, tifon, serp, fuego, humo, roca, brasa, sombras, orden,
    ocultos, hemi,
    fondo: scene.background && scene.background.isColor ? scene.background.clone() : null,
    solColor: sun.color.clone(), solInt: sun.intensity, hemiInt: hemi ? hemi.intensity : 0,
    camOriginal: camBase.clone(), camEscrita: camBase.clone(),
    efectos: [], hechos: {}, t: 0, temblor: 0, aplaste: 0, danoAliento: 0, danoArder: 0,
    objetivo: V(), transparente: false, liberado: false, fase: 'entrada'
  };
}

function camara(st, dt){
  // Si el juego recalculó la cámara (giro o teclado), tomar el nuevo valor
  if(camBase.distanceTo(st.camEscrita) > 0.01) st.camOriginal.copy(camBase);
  const t = st.t;
  const k = sm(t / 4.5) * (1 - sm((t - 57) / 4.5));
  const o = st.camOriginal, d = o.length(), el0 = Math.atan2(o.y, o.z);
  const el = mix(el0, TF.CAM_ELEV * Math.PI / 180, k);
  const dist = mix(d, Math.max(d * TF.CAM_ZOOM, TF.CAM_DIST_MIN), k);
  st.temblor *= Math.exp(-dt * 4.5);
  let amp = st.temblor;
  if(t < TF.DERRUMBE) amp = Math.max(amp, 15 * Math.sqrt(Math.max(0, Math.sin(Math.PI * t / TF.DERRUMBE))));
  if(t > 55 && t < 60) amp = Math.max(amp, 11 * Math.sin(Math.PI * (t - 55) / 5));
  camBase.set(Math.sin(t * 53) * amp, Math.sin(el) * dist + Math.sin(t * 67) * amp, Math.cos(el) * dist);
  st.camEscrita.copy(camBase);
}

const _cA = new THREE.Color(), _cB = new THREE.Color();
function ambiente(st){
  const t = st.t;
  const k = sm(t / 5) * (1 - sm((t - 55) / 6));
  if(st.fondo){
    _cA.copy(st.fondo); _cB.setHex(0x0d0613); _cA.lerp(_cB, k);
    scene.background.copy(_cA);
  }
  _cA.copy(st.solColor); _cB.setHex(0xffc59a); _cA.lerp(_cB, k);
  sun.color.copy(_cA);
  sun.intensity = mix(st.solInt, st.solInt * 0.9, k);
  if(st.hemi) st.hemi.intensity = mix(st.hemiInt, st.hemiInt * 0.7, k);
  st.mundo.abismo.forEach((m, i) => {
    m.material.opacity = k * 0.55;
    // El remolino queda quieto durante el vacío
    if(t > TF.DERRUMBE + TF.VACIO) m.rotation.y += 0.0016 * (i + 1) * (i % 2 ? -1 : 1);
  });
}

// ================= EFECTOS =================
function sacudir(st, unidades, juego){
  st.temblor = Math.max(st.temblor, unidades);
  shake = Math.max(shake, juego);
}
function efecto(st, obj, vida, fn){
  st.grupo.add(obj);
  st.efectos.push({obj, t: 0, vida, fn});
}
function quitar(st, f){
  st.grupo.remove(f.obj);
  f.obj.traverse(o => { if(o.geometry) o.geometry.dispose(); if(o.material) o.material.dispose(); });
}

// Grietas ramificadas en 3 capas (borde roto, hueco negro y magma)
function grieta(st, x, z, radio){
  const trazos = [];
  const lim = v => Math.max(-177, Math.min(177, v));
  function rama(px, pz, ang, largo, ancho, nivel, d0){
    const pasos = 4;
    let ax = px, az_ = pz;
    for(let i = 0; i < pasos; i++){
      ang += az(-0.55, 0.55);
      const bx = lim(ax + Math.cos(ang) * largo / pasos), bz = lim(az_ + Math.sin(ang) * largo / pasos);
      const w0 = ancho * (1 - i / pasos), w1 = ancho * (1 - (i + 1) / pasos);
      trazos.push({ax, az: az_, bx, bz, w0, w1, d: d0 + i});
      if(nivel < 2 && i > 0 && Math.random() < 0.55)
        rama(bx, bz, ang + (Math.random() < 0.5 ? 1 : -1) * az(0.6, 1.2), largo * 0.5, w1 * 0.75, nivel + 1, d0 + i + 1);
      ax = bx; az_ = bz;
    }
  }
  for(let i = 0; i < 7; i++) rama(x, z, i / 7 * Math.PI * 2 + az(-0.3, 0.3), radio * az(0.7, 1.15), 9, 0, 0);
  trazos.sort((a, b) => a.d - b.d);

  const g = new THREE.Group(), mallas = [];
  [[0x9c8a66, 1.7, 0.65], [0x140c08, 1.0, 0.9], [0xff7a10, 0.28, 1.15]].forEach((capa, n) => {
    const M = Malla();
    for(const s of trazos){
      const dx = s.bx - s.ax, dz = s.bz - s.az, l = Math.hypot(dx, dz) || 1;
      const nx = -dz / l * capa[1], nz = dx / l * capa[1];
      const y = capa[2];
      const a = V(lim(s.ax + nx * s.w0), y, lim(s.az + nz * s.w0)), b = V(lim(s.ax - nx * s.w0), y, lim(s.az - nz * s.w0));
      const c = V(lim(s.bx + nx * s.w1), y, lim(s.bz + nz * s.w1)), d = V(lim(s.bx - nx * s.w1), y, lim(s.bz - nz * s.w1));
      M.tri(a, c, b, capa[0]); M.tri(b, c, d, capa[0]);
    }
    const m = new THREE.Mesh(M.geo(), new THREE.MeshBasicMaterial({vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide}));
    m.renderOrder = n + 1; g.add(m); mallas.push(m);
  });
  // Losas levantadas alrededor del cráter (dan profundidad)
  const R = Malla();
  for(let i = 0; i < 13; i++){
    const a = i / 13 * Math.PI * 2 + az(-0.15, 0.15), r = radio * az(0.34, 0.46);
    const p = V(lim(x + Math.cos(a) * r), 0, lim(z + Math.sin(a) * r));
    const punta = V(lim(x + Math.cos(a) * (r - 6)), az(9, 20), lim(z + Math.sin(a) * (r - 6)));
    R.tubo(p, punta, az(7, 11), 2, i % 2 ? 0x4c7a3f : 0x6b4a2c, 4);
  }
  const losas = new THREE.Mesh(R.geo(), new THREE.MeshStandardMaterial({vertexColors: true, flatShading: true, transparent: true}));
  g.add(losas);
  efecto(st, g, 9, (f) => {
    const crece = salida(f.t / 0.3), muere = 1 - sm((f.t - 6) / 3);
    mallas.forEach((m, n) => {
      const total = m.geometry.attributes.position.count;
      m.geometry.setDrawRange(0, Math.floor(total / 3 * crece) * 3);
      m.material.opacity = muere * (n === 2 ? c01(1 - f.t / 5) : 1);
    });
    losas.material.opacity = muere;
    losas.scale.y = Math.max(0.01, pasado(f.t / 0.35) * muere);
  });
}

// Anillo que avisa dónde caerá el golpe
function aviso(st, fnPos, radio, vida, color){
  const M = Malla();
  for(let i = 0; i < 28; i++){
    const a = i / 28 * Math.PI * 2, b = (i + 0.75) / 28 * Math.PI * 2;
    const p = (g, r) => V(Math.cos(g) * r, 0, Math.sin(g) * r);
    M.tri(p(a, 0.84), p(a, 1), p(b, 1), color); M.tri(p(a, 0.84), p(b, 1), p(b, 0.84), color);
  }
  const m = new THREE.Mesh(M.geo(), new THREE.MeshBasicMaterial({vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide}));
  efecto(st, m, vida, f => {
    const u = f.t / f.vida, p = fnPos();
    m.position.set(p.x, 2, p.z);
    const r = radio * mix(1.8, 0.75, sm(u));
    m.scale.setScalar(Math.max(1, Math.min(r, 180 - Math.max(Math.abs(p.x), Math.abs(p.z)))));
    m.rotation.y = f.t * 3;
    m.material.opacity = 0.4 + 0.6 * u * Math.abs(Math.sin(f.t * 14));
  });
}

function impacto(st, x, z, fuerza){
  const r = Math.max(20, Math.min(95 * fuerza, 180 - Math.max(Math.abs(x), Math.abs(z))));
  ring(x, z, r, 0xffb347);
  ring(x, z, r * 0.65, 0xffffff);
  boom(x, 20, z, 42 * fuerza, 0xff8a20, 0.4);
  grieta(st, x, z, 82 * fuerza);
  for(let i = 0; i < 40 * fuerza; i++){
    const a = Math.random() * 6.283, v = az(50, 170);
    st.roca.emitir(x, 8, z, Math.cos(a) * v, az(90, 260), Math.sin(a) * v, az(0.8, 1.5), az(3, 9), i % 3 ? 0x6b4a2c : 0x8d8f99, 480, true);
    if(i % 2) st.fuego.emitir(x, 6, z, Math.cos(a) * v * 1.3, az(30, 150), Math.sin(a) * v * 1.3, az(0.3, 0.7), az(4, 8), 0xffa522, 200);
  }
  for(let i = 0; i < 18; i++){
    const a = i / 18 * 6.283;
    st.humo.emitir(x + Math.cos(a) * 30, 10, z + Math.sin(a) * 30, Math.cos(a) * 55, az(8, 30), Math.sin(a) * 55, az(0.8, 1.4), az(10, 18), 0xb59a76);
  }
}

// ================= COREOGRAFÍA =================
function unaVez(st, id, cuando, fn){
  if(st.t >= cuando && !st.hechos[id]){ st.hechos[id] = true; fn(); }
}

function eventos(st){
  const t = st.t;
  unaVez(st, 'logEmerge', TF.DERRUMBE + TF.VACIO, () => log('🌋 ¡Tifón emerge del vacío!'));
  [10.8, 11.15, 11.5].forEach((tt, i) => unaVez(st, 'onda' + i, tt, () => {
    sacudir(st, 12, 0.7);
    ring(0, 0, 175 - i * 35, 0xff5a1a);
    boom(0, 200, -230, 130 + i * 50, 0xff7a12, 0.55);
  }));

  // 5 puñetazos
  for(let i = 0; i < 5; i++){
    const t0 = TF.T_PUNOS + i * TF.DUR_PUNO;
    unaVez(st, 'aviso' + i, t0 + 0.25, () => aviso(st, () => st.objetivo, i === 4 ? 80 : 55, 1.2, 0xff2a10));
    unaVez(st, 'golpe' + i, t0 + 1.45, () => {
      const p = st.objetivo;
      impacto(st, p.x, p.z, i === 4 ? 1.35 : 1);
      sacudir(st, i === 4 ? 22 : 16, 1);
      hurtNpc(TF.DMG_PUNO);
      st.aplaste = 1;
    });
  }

  // 4 mordidas en orden aleatorio
  for(let n = 0; n < 4; n++){
    const t0 = TF.T_MORDIDAS + n * TF.DUR_MORDIDA;
    unaVez(st, 'avisoM' + n, t0 + 0.1, () => aviso(st, () => ({x: npc.x, z: npc.z}), 50, 1.05, 0xffb000));
    unaVez(st, 'muerde' + n, t0 + 1.2, () => {
      hurtNpc(TF.DMG_MORDIDA);
      st.aplaste = 0.6;
      sacudir(st, 10, 0.8);
      boom(npc.x, 90, npc.z, 50, 0xff3a10, 0.35);
      for(let i = 0; i < 45; i++)
        st.fuego.emitir(npc.x, 95, npc.z, az(-160, 160), az(-40, 180), az(-160, 160), az(0.3, 0.8), az(4, 10), i % 3 ? 0xff5a10 : 0xffe060, 260);
    });
  }

  // Aliento
  unaVez(st, 'soplo', TF.T_ALIENTO, () => { log('🌋 ¡Tifón prende fuego la arena!'); ring(0, 0, 176, 0xff7a10); sacudir(st, 14, 0.9); });
  // Daño repartido en pulsos exactos, aunque haya fotogramas lentos
  const pulsosA = Math.min(20, Math.floor((t - TF.T_ALIENTO) / 0.25));
  while(st.danoAliento < pulsosA){ st.danoAliento++; hurtNpc(TF.DMG_ALIENTO / 20); }
  const pulsosB = Math.min(10, Math.floor((t - TF.T_ARDER) / 0.5));
  while(st.danoArder < pulsosB){ st.danoArder++; hurtNpc(TF.DMG_ARDER / 10); }

  unaVez(st, 'rugidoF', TF.T_FINAL + 0.5, () => {
    sacudir(st, 14, 0.8);
    ring(0, 0, 170, 0xff3a00);
    boom(0, 200, -230, 200, 0xff5a10, 0.8);
  });
  unaVez(st, 'adios', TF.FIN_ATAQUES, () => log('🌋 Tifón vuelve a desvanecerse en las profundidades...'));
}

// Trozos de tierra: caen al inicio y regresan al final
function terreno(st, dt){
  const t = st.t;
  for(const c of st.mundo.trozos){
    let caida = 0;
    if(t < 55){
      const s = Math.max(0, t - c.ret);
      caida = 520 * s * s;
      if(s > 0 && s < 0.35 && Math.random() < dt * 9){
        st.humo.emitir(c.x * 0.9, 5, c.z * 0.9, az(-20, 20), az(20, 60), az(-20, 20), 1.1, az(14, 30), 0x8a7255);
        st.roca.emitir(c.x, 0, c.z, az(-60, 60), az(20, 100), az(-60, 60), 1.2, az(5, 12), 0x6b4a2c, 420);
      }
    } else {
      const u = salida((t - 55 - (c.ret - 0.35) * 0.55) / 3.2);
      caida = 1400 * (1 - u);
      if(u > 0.93 && !c.llego){
        c.llego = true;
        for(let i = 0; i < 3; i++)
          st.humo.emitir(c.x + az(-60, 60), 5, c.z + az(-60, 60), az(-25, 25), az(15, 45), az(-25, 25), 1.2, az(12, 26), 0xa99470);
      }
    }
    const k = Math.min(1, caida / 600);
    c.m.visible = caida < 1350;
    c.m.position.y = -0.5 - caida + (t < 55 && t > 0.05 && t < c.ret ? Math.sin(t * 60 + c.x) * 2.5 : 0);
    c.m.rotation.set(c.rx * k, 0, c.rz * k);
  }
  // Polvo y piedras que caen desde los bordes de la arena
  const activo = t < TF.DERRUMBE || (t > 55 && t < 60);
  if(activo || (t > 12 && t < 52 && Math.random() < 0.15)){
    for(let i = 0; i < (activo ? 3 : 1); i++){
      const s = Math.random() < 0.5 ? -1 : 1, u = az(-188, 188), frente = Math.random() < 0.65;
      const x = frente ? u : s * 194, z = frente ? 194 : u;
      st.roca.emitir(x, -12, z, az(-8, 8), az(-30, 10), az(0, 12), az(1, 1.7), az(2, 7), 0x5d4a3a, 260);
    }
  }
}

// Objetivo actual de los puños (sigue al Coloso hasta justo antes del golpe)
function seguirObjetivo(st){
  const t = st.t - TF.T_PUNOS;
  const i = Math.floor(t / TF.DUR_PUNO), u = t - i * TF.DUR_PUNO;
  if(i < 0 || i > 4 || u < 1.25) st.objetivo.set(Math.max(-140, Math.min(140, npc.x)), 0, Math.max(-140, Math.min(140, npc.z)));
}

// ---------- Brazos ----------
const _d = new THREE.Vector3(), _p = new THREE.Vector3();
function resolverBrazo(b){
  let l1 = b.L1, l2 = b.L2;
  _d.subVectors(b.pos, b.hombro).normalize();
  b.muneca.copy(b.pos).addScaledVector(_d, -36);
  // 3 pasadas: la muñeca se coloca según la dirección REAL del antebrazo,
  // para que el centro del puño caiga exactamente en el objetivo
  for(let n = 0; n < 3; n++){
    _d.subVectors(b.muneca, b.hombro);
    let d = _d.length() || 1; _d.multiplyScalar(1 / d);
    const s = Math.max(1, d / ((b.L1 + b.L2) * 0.985));   // estirar si hace falta
    l1 = b.L1 * s; l2 = b.L2 * s;
    d = Math.max(d, Math.abs(l1 - l2) + 1);
    const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    _p.set(b.s * 0.75, 0.9, -0.15);
    _p.addScaledVector(_d, -_p.dot(_d)).normalize();
    b.codo.copy(b.hombro).addScaledVector(_d, a).addScaledVector(_p, h);
    _d.subVectors(b.muneca, b.codo).normalize();
    if(n < 2) b.muneca.copy(b.pos).addScaledVector(_d, -36);
  }
  const v1 = _S.subVectors(b.codo, b.hombro);
  orientar(b.sup, v1, UP.clone().set(0, 0, 1));
  b.sup.position.copy(b.hombro); b.sup.scale.set(1, v1.length() / b.L1, 1);
  const v2 = _S.subVectors(b.muneca, b.codo);
  orientar(b.inf, v2, _p.set(0, 0, 1));
  b.inf.position.copy(b.codo); b.inf.scale.set(1, v2.length() / b.L2, 1);
  orientar(b.mano, v2, _p.set(0, 0, 1));
  b.mano.position.copy(b.muneca);
  b.puno.copy(b.muneca).addScaledVector(v2.normalize(), 36);
}

function poseBrazo(st, b, out, t){
  // Reposo: manos abiertas respirando a los lados
  out.set(b.s * (310 + Math.sin(t * 0.9 + b.s) * 14), 70 + Math.sin(t * 1.3 + b.s * 2) * 20, -205 + Math.cos(t * 0.8) * 14);
  let puno = 0.25 + Math.sin(t * 2 + b.s) * 0.1;
  const tp = t - TF.T_PUNOS;
  const i = Math.floor(tp / TF.DUR_PUNO);
  if(i >= 0 && i < 5){
    const u = tp - i * TF.DUR_PUNO;
    const lado = i % 2 === 0 ? 1 : -1;
    if(i === 4 || lado === b.s){
      const obj = st.objetivo;
      const meta = V(obj.x + (i === 4 ? b.s * 30 : 0), i === 4 ? 46 : 42, obj.z);
      // alto de la preparación; los golpes 3 y 4 entran en arco lateral
      const gancho = (i === 2 || i === 3) ? 150 : 0;
      const alto = V(mix(b.s * 220, meta.x, 0.3) + b.s * gancho, i === 4 ? 380 : 320 - gancho * 0.5, mix(-200, meta.z, 0.3));
      if(u < 1.1){ const k = sm(u / 1.1); out.lerp(alto, k); out.y += Math.sin(k * Math.PI) * 30; }
      else if(u < 1.45){
        const k = (u - 1.1) / 0.35, kk = k * k * k;
        out.copy(alto).lerp(meta, kk);
        out.x += b.s * Math.sin(k * Math.PI) * gancho * 0.4;
      } else if(u < 1.9){
        out.copy(meta); out.y += Math.abs(Math.sin((u - 1.45) * 22)) * 9 * (1.9 - u);
      } else {
        const k = sm((u - 1.9) / 0.7), r = out.clone();
        out.copy(meta).lerp(r, k); out.y += Math.sin(k * Math.PI) * 90;
      }
      puno = u < 2 ? mix(0.3, 1.55, sm(u / 0.5)) : mix(1.55, 0.3, sm((u - 2) / 0.6));
    }
  }
  // Rugido de entrada y de cierre: brazos abiertos hacia el cielo
  const r = Math.max(sm(tramo(t, 10.4, 11)) * (1 - sm(tramo(t, 12, 12.8))), sm(tramo(t, 49.6, 50.3)) * (1 - sm(tramo(t, 51.3, 52))));
  if(r > 0){ out.lerp(V(b.s * 450, 250, -220), r); puno = mix(puno, 0, r); }
  // Carga y aliento: puños cerrados atrás
  const c = sm(tramo(t, TF.T_CARGA, TF.T_CARGA + 1.4)) * (1 - sm(tramo(t, TF.T_ARDER, TF.T_ARDER + 1.2)));
  if(c > 0){ out.lerp(V(b.s * (340 - Math.sin(t * 30) * 4), 110, -260), c); puno = mix(puno, 1.4, c); }
  return puno;
}

// ---------- Animación del titán ----------
const _q = new THREE.Vector3(), _q2 = new THREE.Vector3(), _meta = new THREE.Vector3();
function animarTifon(st, dt){
  const t = st.t, f = st.tifon;
  const visible = t > TF.DERRUMBE + TF.VACIO && t < 57.5;
  f.titan.visible = visible;
  if(!visible) return;

  const emerge = sm(tramo(t, 8, 11.3));
  const hunde = sm(tramo(t, 52.6, 57));
  f.titan.position.y = -760 * (1 - emerge) - 800 * hunde * hunde + Math.sin(t * 1.1) * 5;

  // Valores de cada acción
  const rugido = Math.max(sm(tramo(t, 10.5, 11)) * (1 - sm(tramo(t, 11.8, 12.5))),
                          sm(tramo(t, 49.6, 50.2)) * (1 - sm(tramo(t, 51.4, 52))),
                          sm(tramo(t, 52, 52.6)) * (1 - sm(tramo(t, 53.6, 54.4))));
  const carga = sm(tramo(t, TF.T_CARGA, TF.T_ALIENTO - 0.2)) * (1 - sm(tramo(t, TF.T_ALIENTO - 0.2, TF.T_ALIENTO + 0.2)));
  const sopla = sm(tramo(t, TF.T_ALIENTO - 0.2, TF.T_ALIENTO + 0.2)) * (1 - sm(tramo(t, TF.T_ARDER - 0.2, TF.T_ARDER + 0.4)));
  const risa = sm(tramo(t, TF.T_ARDER + 0.6, TF.T_ARDER + 1.4)) * (1 - sm(tramo(t, TF.T_FINAL - 0.5, TF.T_FINAL)));

  // Inclinación del tronco al golpear
  let giro = 0, lanza = 0;
  const tp = t - TF.T_PUNOS, i = Math.floor(tp / TF.DUR_PUNO);
  if(i >= 0 && i < 5){
    const u = tp - i * TF.DUR_PUNO, lado = i === 4 ? 0 : (i % 2 ? -1 : 1);
    const prep = sm(u / 1.1) * (1 - sm((u - 1.1) / 0.3));
    const golpe = sm((u - 1.15) / 0.3) * (1 - sm((u - 1.8) / 0.7));
    giro = lado * (prep * 0.2 - golpe * 0.2);
    lanza = golpe * 0.13 - prep * 0.1;
  }
  const resp = Math.sin(t * 1.7);
  f.torso.rotation.set(lanza - carga * 0.16 + sopla * 0.09 - rugido * 0.1, giro + Math.sin(t * 0.45) * 0.07, Math.sin(t * 0.7) * 0.025);
  f.torso.scale.set(1 + resp * 0.012 + carga * 0.08, 1 + resp * 0.008 + rugido * 0.03, 1 + resp * 0.02 + carga * 0.12);

  // Cabeza: vigila al Coloso y barre con el aliento
  const barrido = Math.sin((t - TF.T_ALIENTO) * 2.1) * sopla;
  const mirar = Math.atan2(npc.x, npc.z + 280) * 0.55;
  f.cabeza.rotation.set(
    -0.17 + Math.sin(t * 1.25) * 0.05 - rugido * 0.35 - carga * 0.3 + sopla * 0.4 + (risa ? Math.sin(t * 13) * 0.07 * risa : 0),
    mix(mirar + Math.sin(t * 0.8) * 0.09, barrido * 0.75, sopla) + rugido * Math.sin(t * 17) * 0.06,
    Math.sin(t * 0.6) * 0.05);
  const abre = Math.max(0.44 + Math.sin(t * 2.3) * 0.08, rugido * 0.75, carga * 0.35, sopla * 0.85, risa * (0.3 + Math.abs(Math.sin(t * 13)) * 0.3));
  f.mandibula.rotation.x = abre;
  f.boca.scale.set(19 + carga * 9, 6 + abre * 12 + carga * 8, 14 + carga * 8);
  f.llamas.forEach((m, k) => {
    const v = Math.sin(t * 17 + k * 2.1);
    m.scale.set(5 + v * 1.2, 5 + v, 18 + abre * 34 + v * 9 + carga * 14);
    m.rotation.set(-0.55 + Math.sin(t * 11 + k) * 0.25, (k - 3) * 0.12 + Math.sin(t * 9 + k) * 0.15, 0);
  });

  // Alas: plegadas al emerger y abiertas de golpe
  const abrir = pasado(tramo(t, 10, 11.4)) * (1 - hunde * 0.8);
  for(const al of f.alas){
    const bat = Math.sin(t * 1.35) * 0.11 + rugido * 0.16 + carga * 0.2 - sopla * 0.12;
    al.huesos[0].rotation.set(0, al.s * (1 - abrir) * 0.7, al.s * (bat - (1 - abrir) * 0.2));
    al.huesos[1].rotation.z = al.s * (Math.sin(t * 1.35 - 0.8) * 0.1 - (1 - abrir) * 1.5);
    al.huesos[2].rotation.z = al.s * (Math.sin(t * 1.35 - 1.6) * 0.13 - (1 - abrir) * 1.1);
  }

  f.titan.updateMatrixWorld(true);
  // Brazos
  for(const b of f.brazos){
    b.hombro.set(b.s * 184, 144, 6);
    f.torso.localToWorld(b.hombro).sub(f.titan.position);
    const puno = poseBrazo(st, b, _meta, t);
    _meta.y -= f.titan.position.y * (1 - hunde); // objetivo en coordenadas del mundo
    if(t < 10.4 || hunde > 0) _meta.lerp(V(b.s * 270, 60, -250), Math.max(1 - sm(tramo(t, 9.5, 10.4)), hunde));
    // Durante el impacto no se suaviza: el puño debe caer exactamente en el blanco
    const pu = (t - TF.T_PUNOS) % TF.DUR_PUNO;
    const golpeando = t > TF.T_PUNOS && t < TF.T_PUNOS + 5 * TF.DUR_PUNO && pu > 1.05 && pu < 1.9;
    b.pos.lerp(_meta, golpeando ? 1 : 1 - Math.exp(-dt * 24));
    resolverBrazo(b);
    b.dedos.forEach((d, k) => { d.rotation.x = puno * (k === 4 ? 0.7 : 1) + Math.sin(t * 2.6 + k) * 0.05; });
  }

  // Cuerpo serpentino
  const guia = _q.set(0, 0, -1);
  let n = 0;
  const a = V(), c = V();
  for(let k = 0; k < f.N_COLAS; k++){
    const s = k < 5 ? -1 : 1, j = k % 5;
    const fase = k * 1.7, largo = 250 + (j % 3) * 90;
    const punto = (u, out) => {
      const onda = Math.sin(u * (7 + j * 0.7) - t * (1.5 + j * 0.17) + fase);
      out.set(s * (26 + j * 17 + u * largo * (0.35 + j * 0.2) + onda * 36 * u),
        -6 - u * (270 - j * 48) + Math.sin(u * 5 - t * 1.2 + fase) * 34 * u + u * u * 80,
        -325 + Math.cos(u * 6 - t + fase) * 46 * u + (j - 2) * 14 + u * j * 16);
      if(Math.abs(out.x) < 225) out.z = Math.min(out.z, -250); // nunca entra en la arena
      return out;
    };
    punto(0, a);
    for(let m = 0; m < f.SEG_COLA; m++){
      punto((m + 1) / f.SEG_COLA, c);
      ponerSegmento(f.colas, n++, a, c, 31 * (1 - m / f.SEG_COLA) + 4, guia);
      a.copy(c);
    }
    if(Math.random() < dt * 2) st.humo.emitir(a.x, a.y + f.titan.position.y, a.z, 0, 30, 0, 1.4, 20, 0x2a1836);
  }
  f.colas.instanceMatrix.needsUpdate = true;

  // Cabellera
  n = 0;
  for(let k = 0; k < f.N_PELO; k++){
    const u = k / (f.N_PELO - 1) * 2 - 1;
    a.set(u * 42, 34 - Math.abs(u) * 14, -20 - (1 - Math.abs(u)) * 20);
    f.cabeza.localToWorld(a).sub(f.titan.position);
    for(let m = 0; m < f.SEG_PELO; m++){
      const v = (m + 1) / f.SEG_PELO;
      const onda = Math.sin(t * 2.6 - m * 0.75 + k * 0.9);
      c.set(a.x + u * 16 + onda * 8 * v + Math.sin(t * 0.9) * 5 * v,
        a.y + 11 - v * 36 + Math.sin(t * 2 - m * 0.6 + k) * 4 + (rugido + sopla) * 9 * v,
        a.z - 12 + Math.cos(t * 2.2 - m * 0.7 + k) * 5);
      ponerSegmento(f.pelo, n++, a, c, 8.5 * (1 - v) + 1.4, guia);
      a.copy(c);
    }
  }
  f.pelo.instanceMatrix.needsUpdate = true;

  // Partículas propias: boca, hombros y emersión
  const boca = f.cabeza.localToWorld(_q2.set(0, -26, 46));
  if(Math.random() < dt * 45)
    st.fuego.emitir(boca.x + az(-16, 16), boca.y, boca.z, az(-15, 15), az(15, 70), az(5, 35), az(0.35, 0.7), az(4, 9), Math.random() < 0.4 ? 0xffdd55 : 0xff5a10);
  if(Math.random() < dt * 30)
    st.fuego.emitir(az(-240, 240), f.titan.position.y + az(20, 180), az(-290, -250), 0, az(30, 80), 0, az(0.8, 1.6), az(2, 5), 0xff7a20);
  if(t < 11.4 || hunde > 0.02){
    for(let k = 0; k < 6; k++){
      const x = az(-330, 330), z = az(-430, -250);
      st.fuego.emitir(x, az(-230, -90), z, az(-20, 20), az(80, 260), 0, az(0.7, 1.3), az(5, 13), k % 2 ? 0x8a2be2 : 0xff5a10);
      if(k < 2) st.humo.emitir(x, az(-200, -100), z, az(-30, 30), az(40, 110), 0, 1.5, az(24, 44), 0x2a1a33);
    }
  }
  // Carga: energía que converge a la boca
  if(carga > 0.05){
    for(let k = 0; k < 4; k++){
      const rx = az(-150, 150), ry = az(-100, 120), rz = az(20, 160);
      st.fuego.emitir(boca.x + rx, boca.y + ry, boca.z + rz, -rx * 2.2, -ry * 2.2, -rz * 2.2, 0.45, az(4, 10) * (0.5 + carga), k % 2 ? 0xffe060 : 0xff6a10);
    }
    st.temblor = Math.max(st.temblor, carga * 4);
  }
  // Chorro de fuego
  if(t >= TF.T_ALIENTO && t < TF.T_ARDER){
    st.temblor = Math.max(st.temblor, 6);
    const u = t - TF.T_ALIENTO;
    const blancoX = Math.sin(u * 2.1) * 145, blancoZ = 10 - Math.cos(u * 1.55) * 145;
    for(let k = 0; k < 11; k++){
      const vuelo = az(0.34, 0.46);
      const x = blancoX + az(-35, 35), z = Math.max(-170, Math.min(170, blancoZ + az(-35, 35)));
      st.fuego.emitir(boca.x, boca.y, boca.z, (x - boca.x) / vuelo, (6 - boca.y) / vuelo, (z - boca.z) / vuelo,
        vuelo, az(9, 21), k % 4 === 0 ? 0xfff0a0 : k % 2 ? 0xff8c10 : 0xff3a00);
    }
    for(let k = 0; k < 7; k++){ // fuego que se extiende por toda la arena
      const cubierto = 40 + u * 60;
      st.fuego.emitir(az(-172, 172), 4, az(-172, Math.min(172, -172 + cubierto * 2)), 0, az(30, 100), 0, az(0.4, 0.8), az(6, 15), k % 2 ? 0xff7a10 : 0xff2a00);
    }
    if(Math.random() < dt * 20) st.humo.emitir(blancoX, 14, blancoZ, az(-20, 20), az(40, 90), az(-20, 20), 1.3, az(14, 26), 0x241a18);
  }
}

// ---------- Animación de las serpientes ----------
const _p0 = new THREE.Vector3(), _p1 = new THREE.Vector3(), _p2 = new THREE.Vector3();
const _lat = new THREE.Vector3(), _abajo = new THREE.Vector3(0, -1, 0);
function animarSerpientes(st, dt){
  const t = st.t;
  for(const s of st.serp){
    const i = s.i;
    const sube = tramo(t, 9.2 + i * 0.32, 11 + i * 0.32);
    const baja = sm(tramo(t, 52.2 + i * 0.4, 55 + i * 0.4));
    const visible = sube > 0 && baja < 1;
    s.cuerpo.visible = s.halo.visible = s.cabeza.visible = visible;
    if(!visible) continue;

    // Reposo: cada una con su propio estilo de ondulación
    const vel = [1.7, 2.3, 1.35, 2.0][i], frec = [8, 11, 6.5, 9.5][i], fase = i * 1.9;
    const dentro = s.cx < 0 ? 1 : -1;
    const idle = _meta.set(s.cx + Math.sin(t * vel * 0.6 + fase) * 16,
      (s.cz > 0 ? 112 : 140) + Math.sin(t * vel + fase) * 20,
      s.cz + Math.cos(t * vel * 0.5 + fase) * 18);
    s.mira.set(npc.x, 70, npc.z);
    let boca = 0.18 + Math.max(0, Math.sin(t * 0.9 + fase)) * 0.22;

    // Mordida
    const turno = st.orden.indexOf(i);
    const u = t - (TF.T_MORDIDAS + turno * TF.DUR_MORDIDA);
    if(u > 0 && u < TF.DUR_MORDIDA){
      const dx = npc.x - s.cx, dz = npc.z - s.cz, d = Math.hypot(dx, dz) || 1;
      const presa = V(npc.x - dx / d * 62, 100, npc.z - dz / d * 62);
      const atras = V(s.cx + Math.sign(s.cx) * 26, 235, s.cz);
      if(u < 0.9){ idle.lerp(atras, sm(u / 0.9)); idle.x += Math.sin(u * 45) * 3 * u; boca = mix(boca, 0.95, sm(u / 0.7)); }
      else if(u < 1.2){ const k = (u - 0.9) / 0.3; idle.copy(atras).lerp(presa, k * k); boca = 0.95; }
      else if(u < 1.75){
        idle.copy(presa);
        idle.x += Math.sin(u * 40) * 9 * (1.75 - u); idle.y += Math.cos(u * 33) * 7 * (1.75 - u);
        boca = 0.12;
      } else {
        const k = sm((u - 1.75) / 0.85), casa = idle.clone();
        idle.copy(presa).lerp(casa, k); idle.y += Math.sin(k * Math.PI) * 110;
        boca = mix(0.12, 0.2, k);
      }
    }
    // Las serpientes rugen con Tifón y observan durante el aliento
    const rugido = Math.max(sm(tramo(t, 11.1, 11.5)) * (1 - sm(tramo(t, 12, 12.6))), sm(tramo(t, 49.8, 50.3)) * (1 - sm(tramo(t, 51.4, 52))));
    if(rugido > 0){ idle.y += rugido * 70; s.mira.lerp(V(s.cx * 0.4, 330, s.cz), rugido); boca = mix(boca, 1, rugido); }

    const k = pasado(sube) * (1 - baja);
    idle.y = mix(-520, idle.y, k);
    if(sube < 1 || baja > 0){ idle.x = mix(s.cx, idle.x, c01(k)); idle.z = mix(s.cz, idle.z, c01(k)); }
    s.pos.lerp(idle, s.pos.lengthSq() === 0 ? 1 : 1 - Math.exp(-dt * 20));
    _d.subVectors(s.mira, s.pos).normalize();
    s.dir.lerp(_d, 1 - Math.exp(-dt * 8)).normalize();
    s.boca += (boca - s.boca) * (1 - Math.exp(-dt * 18));

    s.cabeza.position.copy(s.pos);
    _d.copy(s.dir);
    _lat.crossVectors(UP, _d).normalize();
    _M.makeBasis(_lat, _p.crossVectors(_d, _lat), _d);
    s.cabeza.quaternion.setFromRotationMatrix(_M);
    s.mand.rotation.x = s.boca * 0.75;

    // Cuerpo: curva Bézier desde el vacío hasta la nuca + ondulación
    const hundido = -720 * (1 - c01(pasado(sube))) - 720 * baja;
    const nuca = V().copy(s.pos).addScaledVector(s.dir, -22);
    _p0.set(s.cx * 1.08, -420 + hundido, s.cz);
    _p1.set(s.cx * 1.2, 130 + hundido * 0.3, s.cz * 1.04);
    _p2.copy(nuca).addScaledVector(s.dir, -105); _p2.y += 75;
    for(let m = 0; m <= SEG_SERP; m++){
      const v = m / SEG_SERP, w = 1 - v, p = s.puntos[m];
      p.set(0, 0, 0).addScaledVector(_p0, w * w * w).addScaledVector(_p1, 3 * w * w * v)
        .addScaledVector(_p2, 3 * w * v * v).addScaledVector(nuca, v * v * v);
      const amp = Math.sin(Math.PI * v);
      const onda = v * frec - t * vel * 2 + fase;
      p.addScaledVector(_lat, Math.sin(onda) * [30, 20, 38, 24][i] * amp);
      p.y += Math.cos(onda * (i === 1 ? 2 : 1)) * [8, 24, 10, 30][i] * amp;
      if(i === 3) p.z += Math.cos(onda) * 18 * amp;
      // Nunca atraviesa el suelo ni los muros de la arena
      if(Math.abs(p.x) < 214 && Math.abs(p.z) < 214 && p.y < 48) p.y = 48;
    }
    for(let m = 0; m < SEG_SERP; m++){
      const v = m / SEG_SERP;
      const r = 33 - v * 14 + Math.sin(v * Math.PI) * 4;
      ponerSegmento(s.cuerpo, m, s.puntos[m], s.puntos[m + 1], r, _abajo);
      ponerSegmento(s.halo, m, s.puntos[m], s.puntos[m + 1], r * (1.32 + Math.sin(t * 11 - m * 0.8 + i) * 0.18), _abajo, 1.1);
    }
    s.cuerpo.instanceMatrix.needsUpdate = s.halo.instanceMatrix.needsUpdate = true;

    // Aura de fuego
    for(let n = 0; n < 2; n++){
      if(Math.random() > dt * 38) continue;
      const p = s.puntos[8 + Math.floor(Math.random() * (SEG_SERP - 8))];
      st.fuego.emitir(p.x + az(-26, 26), p.y + az(-10, 26), p.z + az(-26, 26), az(-8, 8), az(35, 90), az(-8, 8), az(0.35, 0.75), az(4, 9), n ? 0xffa020 : 0xff3a00);
    }
    if(s.boca > 0.5 && Math.random() < dt * 40)
      st.fuego.emitir(s.pos.x + s.dir.x * 65, s.pos.y + s.dir.y * 65, s.pos.z + s.dir.z * 65,
        s.dir.x * 80 + az(-30, 30), s.dir.y * 80 + az(0, 50), s.dir.z * 80 + az(-30, 30), 0.45, az(6, 12), 0xff6a10);
  }
}

// ---------- Sombras, brasas, Coloso aplastado y desvanecimiento ----------
function detalles(st, dt){
  const t = st.t;
  const puntos = [];
  if(st.tifon.titan.visible && t > 12 && t < 52) for(const b of st.tifon.brazos) puntos.push([b.puno, 58]);
  for(const s of st.serp) if(s.cabeza.visible && t > 12 && t < 52) puntos.push([s.pos, 38]);
  st.sombras.forEach((m, i) => {
    const q = puntos[i];
    const dentro = q && Math.abs(q[0].x) < 150 && Math.abs(q[0].z) < 150;
    m.visible = !!dentro;
    if(!dentro) return;
    const alto = q[0].y + (i < 2 ? st.tifon.titan.position.y : 0);
    m.position.set(q[0].x, 1.3, q[0].z);
    const r = Math.min(q[1] * mix(1.2, 0.7, c01(alto / 300)), 178 - Math.max(Math.abs(q[0].x), Math.abs(q[0].z)));
    m.scale.setScalar(r);
    m.material.opacity = 0.45 * (1 - c01(alto / 420));
  });

  // Arena ardiendo
  const arde = sm(tramo(t, TF.T_ALIENTO + 0.5, TF.T_ARDER)) * (1 - sm(tramo(t, TF.T_ARDER + 4.6, TF.T_ARDER + 6)));
  st.brasa.visible = arde > 0.01;
  st.brasa.material.opacity = arde * (0.46 + Math.sin(t * 6) * 0.05);
  if(arde > 0.2){
    for(let k = 0; k < 3; k++){
      if(Math.random() > dt * 40) continue;
      const x = az(-172, 172), z = az(-172, 172);
      st.fuego.emitir(x, 3, z, az(-6, 6), az(25, 75), az(-6, 6), az(0.5, 1.1), az(3, 8), k ? 0xff6a10 : 0xffb030);
      if(k === 2) st.humo.emitir(x, 8, z, 0, az(30, 60), 0, 1.4, az(6, 12), 0x3a2c28);
    }
  }

  // Coloso aplastado por los golpes (solo visual)
  st.aplaste = Math.max(0, st.aplaste - dt * 2.2);
  if(npc.mesh){
    const a = st.aplaste * st.aplaste;
    npc.mesh.scale.set(1 + a * 0.22, 1 - a * 0.38, 1 + a * 0.22);
  }

  // Tifón se desvanece al irse
  const alfa = 1 - sm(tramo(t, 53.5, 57));
  if(alfa < 1){
    const mats = st.tifon.mats.concat(...st.serp.map(s => s.mats.slice(0, 3)));
    for(const m of mats){
      if(!st.transparente){ m.transparent = true; m.needsUpdate = true; }
      m.opacity = alfa;
    }
    st.transparente = true;
    st.serp.forEach(s => s.mats[3].opacity = 0.085 * alfa);
  }
}

// ================= CICLO DE VIDA =================
function actualizar(e, dt){
  const st = e.tf;
  if(!st || st.liberado) return;
  dt = Math.min(0.05, Math.max(0, dt || 0));
  st.t += dt;
  const t = st.t;

  // El juego coloca la malla en (e.x, e.z): el evento vive fijo en el centro
  e.x = 0; e.z = 0; e.rot = 0;
  e.invulnerable = true; e.ignoradoPorColoso = true; e.busy = true;

  if(t >= TF.TOTAL){ dropEnt(e); return; }
  st.fase = t < TF.DERRUMBE ? 'derrumbe' : t < 8 ? 'vacío' : t < TF.ENTRADA ? 'emergiendo' : t < TF.FIN_ATAQUES ? 'atacando' : 'retirada';

  seguirObjetivo(st);
  eventos(st);
  terreno(st, dt);
  animarTifon(st, dt);
  animarSerpientes(st, dt);
  detalles(st, dt);
  camara(st, dt);
  ambiente(st);

  for(let i = st.efectos.length - 1; i >= 0; i--){
    const f = st.efectos[i];
    f.t += dt;
    if(f.t >= f.vida){ quitar(st, f); st.efectos.splice(i, 1); }
    else f.fn(f);
  }
  st.fuego.actualizar(dt);
  st.humo.actualizar(dt);
  st.roca.actualizar(dt);
}

function destruir(e){
  const st = e.tf;
  if(!st || st.liberado) return;
  st.liberado = true;
  // Restaurar el mundo del juego
  st.ocultos.forEach(o => o.visible = true);   // solo el suelo
  if(st.fondo) scene.background.copy(st.fondo);
  sun.color.copy(st.solColor); sun.intensity = st.solInt;
  if(st.hemi) st.hemi.intensity = st.hemiInt;
  if(camBase.distanceTo(st.camEscrita) <= 0.01) camBase.copy(st.camOriginal);
  if(npc.mesh) npc.mesh.scale.set(1, 1, 1);
  // Liberar memoria
  st.efectos.forEach(f => quitar(st, f));
  st.efectos.length = 0;
  st.grupo.traverse(o => { if(o.isInstancedMesh && o.dispose) o.dispose(); });
  st.recursos.forEach(r => r.dispose());
  st.recursos.length = 0;
  while(st.grupo.children.length) st.grupo.remove(st.grupo.children[0]);
}

// ================= REGISTRO =================
window.ENTIDADES.tifon = {
  nombre: 'Tifón',
  alias: ['tifon', 'tifón', 'typhon', 'padre de los monstruos'],
  descripcion: 'derrumba la tierra y ataca con puños, 4 serpientes-dragón y fuego',
  tipo: 'evento',
  hp: 0,
  dmg: TF.DMG_PUNO,
  rate: TF.DUR_PUNO,
  rng: 999,
  spd: 0,
  r: 40,
  sinVida: true,
  build(){
    const g = new THREE.Group();
    g.name = 'tifon_root';
    g.userData.h = 200;
    return g;
  },
  init(e){
    e.invulnerable = true;
    e.ignoradoPorColoso = true;
    e.busy = true;
    e.x = 0; e.z = 0;
    e.mesh.position.set(0, 0, 0);
    e.tf = crearEstado(e);
  },
  update: actualizar,
  onDestroy: destruir,
  info(e){
    const st = e.tf;
    return st ? st.fase + ' (' + Math.max(0, TF.TOTAL - st.t).toFixed(0) + ' s)' : 'invocando';
  }
};
})();
