// =====================================================================
//  ENTIDAD: MIST — "La niebla"   (entidades/mist.js)
//
//  CÓMO FUNCIONA
//   · Aparición (4 s): grieta, emerge del suelo y ruge. El Coloso la ignora.
//   · Vida: camina despacio con 6 patas procedurales (IK, marcha alternada,
//     pies clavados al suelo), mantiene la distancia y alterna 3 ataques:
//       1) CABEZAZO   95 de daño
//       2) TENTÁCULOS 5 golpes de 20 (dura 1.5 s)
//       3) PISOTÓN    100 de daño (las dos patas delanteras)
//   · Muerte (5 s): se desploma de lado, abre una grieta y se hunde.
//
//  Los números ajustables están en MI_CFG.
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

(function(){
'use strict';

// ----------------------------- AJUSTES -------------------------------
const MI_CFG = {
  hp: 3300,            // vida
  vel: 14,             // velocidad (lenta)
  pausa: 1.45,         // segundos de espera DESPUÉS de cada ataque
  radio: 44,           // tamaño para colisiones/pisotón del Coloso
  alcance: 42,         // rng (igual que antes)
  distancia: 102,      // se acerca hasta aquí para que los golpes conecten
  dmgCabeza: 400,
  dmgTentaculo: 60,    // x5 golpes
  dmgPisoton: 420,
  altura: 160,
  tEmerge: 4.0,        // segundos de aparición (intocable)
  tMuerte: 5.0,
  tGrieta: 4.2,        // vida de cada grieta
  nieblaOpacidad: 0.30 // 0 = sin niebla en las patas
};

const LIM = 178;       // borde visual de la arena (los muros empiezan en 180)
const CY = 105;        // altura del pivote del cuerpo
// Medidas del modelo en el suelo (para no salirse de la arena)
const EXT_FRENTE = 104, EXT_ATRAS = 84, EXT_LADO = 60;

const C = {
  lomo: 0x8f9187, piel: 0x787a6f, sombra: 0x5f6157, pata: 0x4e5046,
  tent: 0x55564d, punta: 0x34342e, cara: 0x6d665a, hueco: 0x181815,
  ojo: 0xd9b35c, diente: 0xb9b29c
};

const lim01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const suave = v => { v = lim01(v); return v * v * (3 - 2 * v); };
const mezcla = (a, b, k) => a + (b - a) * k;
const tramo = (t, a, b) => suave((t - a) / (b - a));
const azar = (a, b) => a + Math.random() * (b - a);
const dentro = v => v < -LIM + 2 ? -LIM + 2 : v > LIM - 2 ? LIM - 2 : v;
// ruido fijo según la posición (los vértices compartidos no se separan)
const ruido = (x, y, z) => {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return s - Math.floor(s);
};
function temblor(v){ shake = Math.max(shake, v); }

// ============================ GEOMETRÍA ==============================
// Tubo facetado a lo largo de Y. anillos = [cy, rx, rz, cx, cz] con cy creciente
function tubo(anillos, lados){
  const v = [];
  const punto = (a, k) => {
    const g = (k % lados) / lados * Math.PI * 2;
    return [(a[3] || 0) + Math.cos(g) * a[1], a[0], (a[4] || 0) + Math.sin(g) * a[2]];
  };
  const tri = (a, b, c) => v.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  for(let i = 0; i < anillos.length - 1; i++){
    const lo = anillos[i], hi = anillos[i + 1];
    for(let k = 0; k < lados; k++){
      tri(punto(lo, k), punto(hi, k), punto(lo, k + 1));
      tri(punto(lo, k + 1), punto(hi, k), punto(hi, k + 1));
    }
  }
  const pri = anillos[0], ult = anillos[anillos.length - 1];
  const cP = [pri[3] || 0, pri[0], pri[4] || 0], cU = [ult[3] || 0, ult[0], ult[4] || 0];
  for(let k = 0; k < lados; k++){
    tri(cP, punto(pri, k), punto(pri, k + 1));
    tri(cU, punto(ult, k + 1), punto(ult, k));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3));
  return g;
}

// Junta muchas piezas en UNA sola malla (pocas llamadas de dibujo)
function crearLote(){
  const pos = [], col = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler();
  const p = new THREE.Vector3(), s = new THREE.Vector3(), color = new THREE.Color();
  const lote = {
    add(geo, hex, o = {}){
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      eu.set(o.rx || 0, o.ry || 0, o.rz || 0);
      q.setFromEuler(eu);
      p.set(o.x || 0, o.y || 0, o.z || 0);
      s.set(o.sx || 1, o.sy || 1, o.sz || 1);
      m.compose(p, q, s);
      g.applyMatrix4(m);
      const a = g.attributes.position.array;
      const j = o.j || 0;
      for(let i = 0; i < a.length; i += 9){
        const cx = (a[i] + a[i+3] + a[i+6]) / 3, cy = (a[i+1] + a[i+4] + a[i+7]) / 3, cz = (a[i+2] + a[i+5] + a[i+8]) / 3;
        const r = ruido(cx, cy, cz);
        const tono = 0.90 + r * 0.18 - (r > 0.88 ? 0.16 : 0); // moteado de piedra
        color.setHex(hex);
        for(let k = 0; k < 3; k++){
          const x = a[i+k*3], y = a[i+k*3+1], z = a[i+k*3+2];
          const rx = Math.round(x * 10), ry = Math.round(y * 10), rz = Math.round(z * 10);
          pos.push(x + (ruido(rx, ry, rz) - .5) * j, y + (ruido(ry, rz, rx) - .5) * j, z + (ruido(rz, rx, ry) - .5) * j);
          col.push(color.r * tono, color.g * tono, color.b * tono);
        }
      }
      g.dispose();
      geo.dispose();
    },
    malla(material, padre){
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3));
      g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, material);
      mesh.castShadow = true;
      padre.add(mesh);
      return mesh;
    }
  };
  return lote;
}
const roca = (r, d = 1) => new THREE.IcosahedronGeometry(r, d);

// ======================= TENTÁCULOS (dinámicos) ======================
// Todos los de un grupo comparten una malla; los vértices se recalculan
// cada fotograma sin crear objetos nuevos.
function crearTentaculos(lista, lados, material, padre){
  let nv = 0;
  for(const t of lista){
    t.ini = nv;
    nv += (t.n + 1) * lados;
    t.pts = new Float32Array((t.n + 1) * 3);
  }
  const pos = new Float32Array(nv * 3), col = new Float32Array(nv * 3), idx = [];
  const c1 = new THREE.Color(C.tent), c2 = new THREE.Color(C.punta), c = new THREE.Color();
  for(const t of lista){
    for(let i = 0; i <= t.n; i++){
      for(let k = 0; k < lados; k++){
        const v = t.ini + i * lados + k;
        c.copy(c1).lerp(c2, i / t.n);
        const tono = 0.9 + ruido(v, i, k) * 0.2;
        col[v*3] = c.r * tono; col[v*3+1] = c.g * tono; col[v*3+2] = c.b * tono;
        if(i < t.n){
          const a = v, b = t.ini + i * lados + (k + 1) % lados;
          idx.push(a, a + lados, b, b, a + lados, b + lados);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  const attr = new THREE.BufferAttribute(pos, 3);
  g.setAttribute('position', attr);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, material);
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  padre.add(mesh);
  return { lista, lados, pos, attr, mesh };
}

// Forma libre: ondas que viajan de la base a la punta
function formaTentaculo(t, T, amp, caida){
  const P = t.pts, paso = t.L / t.n;
  let x = t.x, y = t.y, z = t.z;
  P[0] = x; P[1] = y; P[2] = z;
  for(let i = 1; i <= t.n; i++){
    const s = i / t.n, peso = 0.25 + s * 0.75;
    const punta = s > 0.65 ? (s - 0.65) / 0.35 : 0;
    const yaw = t.yaw + t.cy * s * s + Math.sin(T * t.f1 + t.ph - s * t.k) * t.a1 * peso * amp;
    let pit = t.pit + t.cp * s * s + punta * punta * t.rizo
      + Math.sin(T * t.f2 + t.ph * 1.7 - s * t.k * 1.3) * t.a2 * peso * amp;
    pit = mezcla(pit, -1.45, caida * s);
    const cp = Math.cos(pit);
    x += cp * Math.sin(yaw) * paso;
    y += Math.sin(pit) * paso;
    z += cp * Math.cos(yaw) * paso;
    P[i*3] = x; P[i*3+1] = y; P[i*3+2] = z;
  }
}

function escribirTentaculos(grupo){
  const { lista, lados, pos } = grupo;
  for(const t of lista){
    const P = t.pts;
    for(let i = 0; i <= t.n; i++){
      const a = Math.max(0, i - 1) * 3, b = Math.min(t.n, i + 1) * 3;
      let tx = P[b] - P[a], ty = P[b+1] - P[a+1], tz = P[b+2] - P[a+2];
      const l = Math.hypot(tx, ty, tz) || 1;
      tx /= l; ty /= l; tz /= l;
      // lado = tangente x arriba (o x eje X si la tangente es vertical)
      let sx, sy, sz;
      if(Math.abs(ty) < 0.95){ sx = -tz; sy = 0; sz = tx; }
      else { sx = 0; sy = tz; sz = -ty; }
      const ls = Math.hypot(sx, sy, sz) || 1;
      sx /= ls; sy /= ls; sz /= ls;
      const ux = sy * tz - sz * ty, uy = sz * tx - sx * tz, uz = sx * ty - sy * tx;
      const s = i / t.n;
      const r = t.r * (1 - s * 0.9) * (1 + 0.08 * Math.sin(i * 2.4));
      for(let k = 0; k < lados; k++){
        const g = k / lados * Math.PI * 2, co = Math.cos(g) * r, se = Math.sin(g) * r;
        const v = (t.ini + i * lados + k) * 3;
        pos[v]   = P[i*3]   + sx * co + ux * se;
        pos[v+1] = P[i*3+1] + sy * co + uy * se;
        pos[v+2] = P[i*3+2] + sz * co + uz * se;
      }
    }
  }
  grupo.attr.needsUpdate = true;
}

function defTent(x, y, z, yaw, pit, L, r, o = {}){
  return Object.assign({
    x, y, z, yaw, pit, L, r, n: 11, cy: 0, cp: 0, rizo: 0,
    f1: azar(1.1, 2.2), f2: azar(1.3, 2.6), ph: azar(0, 6.28), k: azar(3.2, 5.5),
    a1: azar(0.3, 0.6), a2: azar(0.25, 0.5)
  }, o);
}

// ============================== MODELO ===============================
let texNieblaRefs = 0;
function texturaNiebla(){
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)');
  gr.addColorStop(0.55, 'rgba(255,255,255,0.45)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  texNieblaRefs++;
  return new THREE.CanvasTexture(c);
}

function construirMist(){
  const out = new THREE.Group();
  const caida = new THREE.Group(); out.add(caida);
  const rig = new THREE.Group(); caida.add(rig);
  const torso = new THREE.Group(); torso.position.set(0, CY, 0); rig.add(torso);

  const matPiel = new THREE.MeshStandardMaterial({vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0.02});
  const matOjo = new THREE.MeshStandardMaterial({color: C.ojo, emissive: C.ojo, emissiveIntensity: 0.5, flatShading: true});

  // ---------- CUERPO: lomo encorvado, giba y cola en punta ----------
  let L = crearLote();
  // tubo definido en vertical y girado: (cy -> z), (cz -> -altura)
  const aro = (z, y, w, h) => [z, w, h, 0, -(y - CY)];
  L.add(tubo([
    aro(-80, 76, 0.8, 0.8), aro(-70, 90, 5, 6), aro(-57, 104, 11, 12), aro(-42, 110, 18, 17),
    aro(-24, 111, 21, 22), aro(-6, 113, 22, 24), aro(12, 121, 27, 31), aro(28, 122, 25, 31),
    aro(40, 114, 17, 22), aro(48, 108, 9, 11)
  ], 9), C.piel, {rx: Math.PI / 2, j: 3.2});
  // giba y omóplatos
  L.add(roca(20), C.lomo, {y: 137 - CY, z: 17, sx: 1.05, sy: 1.08, sz: 1.2, j: 3});
  for(const s of [-1, 1]){
    L.add(roca(13), C.lomo, {x: s * 18, y: 129 - CY, z: 27, sy: 1.25, sz: 1.1, rz: -s * 0.35, j: 2.5});
    L.add(roca(10), C.piel, {x: s * 14, y: 118 - CY, z: -35, sy: 1.1, sz: 1.5, j: 2});
    L.add(roca(12), C.sombra, {x: s * 19, y: 108 - CY, z: -3, sz: 1.3, j: 2});
    // costillas marcadas
    for(let i = 0; i < 4; i++){
      L.add(new THREE.CylinderGeometry(1.2, 2.4, 22, 4), C.sombra,
        {x: s * (22.5 - i * 0.8), y: 108 - CY - i, z: 12 - i * 11, rz: -s * 0.3, rx: 0.35});
    }
  }
  // crestas del lomo
  const crestas = [[-4, 137, 5], [-16, 133, 5.5], [-29, 130, 5], [-42, 126, 4.5], [-53, 117, 4], [-63, 104, 3]];
  for(const [z, y, r] of crestas) L.add(roca(r, 0), C.lomo, {y: y - CY, z, sy: 0.8, sz: 1.6, rx: -0.35, j: 1});
  // púas colgantes de la parte trasera
  for(const [x, y, z, l] of [[0, 74, -73, 20], [-6, 88, -62, 13], [6, 88, -62, 13]]){
    L.add(new THREE.ConeGeometry(2.6, l, 5), C.pata, {x, y: y - CY, z, rx: Math.PI + 0.3});
  }
  // manchas oscuras (poros)
  for(let i = 0; i < 46; i++){
    const z = -52 + ruido(i, 1, 2) * 76, s = i % 2 ? 1 : -1, alto = ruido(i, 3, 4);
    L.add(roca(0.9 + ruido(i, 5, 6) * 1.6, 0), C.sombra,
      {x: s * (z > 4 ? 25.5 : 20.5), y: 103 - CY + alto * 24, z, sx: 0.4});
  }
  L.malla(matPiel, torso);

  // ---------- CABEZA ----------
  const cabeza = new THREE.Group(); cabeza.position.set(0, 106 - CY, 46); torso.add(cabeza);
  L = crearLote();
  L.add(roca(13.5), C.cara, {y: 2, z: 4, sx: 1.05, sy: 1.02, sz: 1.15, j: 2.2});
  L.add(roca(9), C.piel, {y: 12, z: 1, sx: 1.35, sy: 0.75, sz: 1.2, j: 2});        // frente
  L.add(roca(6), C.cara, {y: -2, z: 17, sx: 1.2, sz: 0.9, j: 1.2});                 // hocico
  for(const s of [-1, 1]){
    L.add(roca(4.6, 0), C.sombra, {x: s * 7, y: 7, z: 15, sx: 1.4, sy: 0.55, rz: s * 0.3, j: 0.6}); // ceja
    L.add(roca(5, 0), C.cara, {x: s * 10, y: -4, z: 9, j: 1});                     // pómulo
    for(let i = 0; i < 3; i++){                                                    // arrugas
      L.add(new THREE.BoxGeometry(7, 0.9, 1.2), C.sombra, {x: s * 6.5, y: -1 - i * 2.4, z: 17 - i * 0.6, rz: s * (0.35 + i * 0.1), ry: s * 0.45});
    }
    L.add(new THREE.ConeGeometry(1.5, 9, 4), C.diente, {x: s * 5, y: -8, z: 17, rx: Math.PI - 0.15});
  }
  // racimo de agujeros de la frente
  const huecos = [[-8,14,8,1.8],[-3.5,16,9,1.4],[2,16.5,8.5,1.7],[7,14.5,8.5,1.5],[-5,12,12,1.2],[4.5,12,12,1.3],[0,13,12,1],[10,11,9,1.1],[-10.5,10.5,9,1.1]];
  for(const [x, y, z, r] of huecos){
    L.add(new THREE.TorusGeometry(r, 0.55, 4, 7), C.sombra, {x, y, z: z + 0.6, rx: -0.75});
    L.add(roca(r * 0.85, 0), C.hueco, {x, y, z, sz: 0.6});
  }
  L.malla(matPiel, cabeza);
  L = crearLote();
  for(const s of [-1, 1]){
    L.add(roca(1.7, 0), C.ojo, {x: s * 7, y: 3.6, z: 18});
    L.add(roca(1, 0), C.ojo, {x: s * 10.5, y: 5, z: 15});
  }
  L.malla(matOjo, cabeza).castShadow = false;

  // mandíbula articulada
  const quijada = new THREE.Group(); quijada.position.set(0, -8, 5); cabeza.add(quijada);
  L = crearLote();
  L.add(roca(8), C.cara, {y: -2, z: 6, sx: 1.15, sy: 0.55, sz: 1.2, j: 1.2});
  L.add(roca(5, 0), C.hueco, {y: 0.5, z: 6, sx: 1.3, sy: 0.35, sz: 1.2});
  for(let i = -2; i <= 2; i++){
    L.add(new THREE.ConeGeometry(0.9, 4.2, 4), C.diente, {x: i * 2.8, y: 2, z: 13.5 - Math.abs(i) * 1.2});
  }
  L.malla(matPiel, quijada);

  // ---------- TENTÁCULOS DE LA CARA (17 distintos) ----------
  const dC = [];
  const largos = [ // x, y, z, yaw, pitch, largo, grosor, giroY, giroV, rizo
    [-6,13,4, -0.55,0.85,62,3.1, -0.5, 1.2,-1.6], [ 6,13,4, 0.55,0.75,58,3.0, 0.6, 1.4,-1.4],
    [-2,15,2, -0.20,1.15,52,2.8, -0.9, 1.5,-1.8], [ 3,15,0, 0.30,1.30,46,2.5, 1.1, 1.3, 1.7],
    [-10,8,7, -1.00,0.35,60,2.9, -0.3, 1.6,-1.9], [10,8,7, 1.00,0.30,54,2.8, 0.4, 1.3, 2.0],
    [-4,9,14, -0.35,0.30,42,2.3, -0.6, 1.3, 2.1], [ 4,9,14, 0.40,0.20,40,2.2, 0.7,-1.2,-1.8],
    [-11,2,7, -1.35,-0.05,44,2.4, 0.5, 1.5,-2.0], [11,2,7, 1.35,0.05,46,2.4, -0.5, 1.4, 1.9]
  ];
  for(const a of largos) dC.push(defTent(a[0],a[1],a[2],a[3],a[4],a[5],a[6], {cy: a[7], cp: a[8], rizo: a[9]}));
  for(let i = 0; i < 7; i++){ // cortos y rizados bajo la boca
    const s = (i - 3) / 3;
    dC.push(defTent(s * 9, -7 - (i % 2) * 2, 14 - Math.abs(s) * 4, s * 0.9, -0.75, 19 + (i % 3) * 5, 1.7,
      {n: 8, cp: -0.5, rizo: i % 2 ? 2.8 : -2.4, a1: 0.55, a2: 0.45}));
  }
  const tentCara = crearTentaculos(dC, 5, matPiel, cabeza);

  // ---------- GARRAS / TENTÁCULOS DE PECHO Y ABDOMEN ----------
  const dV = [];
  for(let i = 0; i < 24; i++){
    const s = i % 2 ? 1 : -1, f = Math.floor(i / 2);
    const z = 36 - f * 5.4 + ruido(i, 7, 1) * 3;
    dV.push(defTent(s * (5 + (f % 3) * 4.5), (z > 4 ? 96 : 92) - CY, z, s * azar(0.5, 1.6), -1.35,
      15 + ruido(i, 2, 9) * 15 + (f < 3 ? 6 : 0), 2.3,
      {n: 7, cp: azar(-0.3, 0.5), rizo: s * 0.4 + 2.2, a1: 0.5, a2: 0.28}));
  }
  const tentVientre = crearTentaculos(dV, 4, matPiel, torso);

  // ---------- 6 PATAS (muslo + espinilla + pie) ----------
  const L1 = 57, L2 = 57;
  const def = [
    // cadera (relativa al torso)   reposo del pie    polo de la rodilla   grupo
    {h: [-23, 16, 31], r: [-40, 47], p: [-0.6, 0, 1],  g: 0, k: 1.12},
    {h: [ 23, 16, 31], r: [ 40, 47], p: [ 0.6, 0, 1],  g: 1, k: 1.12},
    {h: [-22, -2, -3], r: [-47,  2], p: [-1, 0, 0.35], g: 1, k: 1},
    {h: [ 22, -2, -3], r: [ 47,  2], p: [ 1, 0, 0.35], g: 0, k: 1},
    {h: [-17,  0,-39], r: [-37,-52], p: [-0.5, 0, -1], g: 0, k: 1},
    {h: [ 17,  0,-39], r: [ 37,-52], p: [ 0.5, 0, -1], g: 1, k: 1}
  ];
  const patas = def.map((d, i) => {
    const k = d.k;
    const muslo = new THREE.Group(), espinilla = new THREE.Group(), pie = new THREE.Group();
    rig.add(muslo, espinilla, pie);
    let M = crearLote();
    M.add(tubo([[-L1, 5.4*k, 5.4*k], [-L1*0.72, 4.4*k, 4.6*k], [-L1*0.35, 6*k, 6.4*k], [-L1*0.1, 8*k, 8.6*k], [3, 6*k, 6*k]], 6), C.sombra, {j: 1.6});
    M.add(roca(9 * k), C.piel, {y: -3, sy: 1.3, j: 1.5});
    M.add(roca(5.8 * k, 0), C.sombra, {y: -L1, j: 1});
    M.malla(matPiel, muslo);
    M = crearLote();
    M.add(tubo([[-L2, 7.6*k, 7.6*k], [-L2*0.86, 5.2*k, 5.6*k], [-L2*0.55, 4*k, 4.3*k], [-L2*0.18, 5.2*k, 5.4*k], [1, 5.4*k, 5.4*k]], 6), C.pata, {j: 1.5});
    for(let n = 0; n < 7; n++){
      const a = ruido(n, i, 3) * 6.28, y = -L2 * (0.15 + ruido(n, i, 8) * 0.75);
      M.add(roca(1.3 + ruido(n, i, 4) * 1.2, 0), C.punta, {x: Math.cos(a) * 4.4 * k, y, z: Math.sin(a) * 4.6 * k, sy: 1.6});
    }
    M.malla(matPiel, espinilla);
    M = crearLote();
    M.add(tubo([[-12, 12.5*k, 13*k, 0, 2], [-8, 11*k, 11.5*k, 0, 1.5], [-2, 7.4*k, 8*k], [3, 6.6*k, 6.6*k]], 7), C.pata, {j: 2});
    for(let n = 0; n < 5; n++){
      const a = -0.2 + n / 4 * (Math.PI + 0.4);
      M.add(roca(4.2 * k, 0), C.sombra, {x: Math.cos(a) * 11 * k, y: -9.4, z: Math.sin(a) * 11.5 * k + 2, sy: 0.65, j: 0.8});
    }
    M.malla(matPiel, pie);
    return {
      muslo, espinilla, pie, L1, L2, grupo: d.g, i,
      h: new THREE.Vector3(d.h[0], d.h[1], d.h[2]),
      polo: new THREE.Vector3(d.p[0], d.p[1], d.p[2]).normalize(),
      rx: d.r[0], rz: d.r[1],
      wx: 0, wz: 0, wy: 0, paso: -1, ox: 0, oz: 0, dx: 0, dz: 0,
      lx: d.r[0], ly: 12, lz: d.r[1],          // tobillo en coordenadas del rig
      rodilla: new THREE.Vector3(), tobillo: new THREE.Vector3()
    };
  });

  // ---------- BRUMA A LOS PIES ----------
  const tex = texturaNiebla();
  const matNiebla = new THREE.SpriteMaterial({map: tex, color: 0xd3dbd8, transparent: true, opacity: 0, depthWrite: false});
  const bruma = [];
  for(let i = 0; i < 16; i++){
    const s = new THREE.Sprite(matNiebla);
    out.add(s);
    bruma.push({s, ph: i * 1.37, tam: i < 6 ? 38 : 30 + (i % 3) * 8});
  }

  out.userData = {
    h: MI_CFG.altura, subtipoNombre: 'Mist',
    caida, rig, torso, cabeza, quijada, patas, tentCara, tentVientre, bruma,
    matPiel, matOjo, matNiebla, tex,
    v1: new THREE.Vector3(), v2: new THREE.Vector3(), v3: new THREE.Vector3(),
    abajo: new THREE.Vector3(0, -1, 0)
  };
  return out;
}

// ============================= EFECTOS ===============================
const _d = new THREE.Object3D();

// Partículas instanciadas: polvo, piedras, chispas, motas
function chorro(x, y, z, o){
  const n = o.n || 14, vida = o.vida || 1;
  const geo = o.humo ? new THREE.IcosahedronGeometry(1, 0) : new THREE.TetrahedronGeometry(1, 0);
  const mat = new THREE.MeshBasicMaterial({color: o.color, transparent: true, opacity: o.op || 1, depthWrite: !o.humo});
  if(o.luz) mat.blending = THREE.AdditiveBlending;
  const im = new THREE.InstancedMesh(geo, mat, n);
  im.frustumCulled = false;
  const d = [];
  for(let i = 0; i < n; i++){
    const a = azar(0, 6.283), vh = azar(o.vh[0], o.vh[1]), r = azar(0, o.radio || 3);
    d.push({x: x + Math.cos(a) * r, z: z + Math.sin(a) * r, vx: Math.cos(a) * vh, vz: Math.sin(a) * vh,
      vy: azar(o.vy[0], o.vy[1]), tam: azar(o.tam[0], o.tam[1]), rot: azar(0, 6)});
  }
  const paso = p => {
    const t = p * vida, freno = o.humo ? (1 - Math.exp(-2 * t)) / 2 : t;
    for(let i = 0; i < n; i++){
      const q = d[i];
      let py = y + q.vy * freno - (o.g || 0) * t * t * 0.5;
      if(py < 0.8) py = 0.8 + Math.abs(Math.sin(t * 9 + q.rot)) * 3 * (1 - p);
      const tam = o.humo ? q.tam * (0.5 + p * 1.3) : q.tam * (p > 0.7 ? (1 - p) / 0.3 : 1);
      _d.position.set(dentro(q.x + q.vx * freno), py, dentro(q.z + q.vz * freno));
      _d.rotation.set(q.rot + t * 3, q.rot * 2 + t * 2, 0);
      _d.scale.setScalar(Math.max(0.01, tam));
      _d.updateMatrix();
      im.setMatrixAt(i, _d.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
  };
  paso(0);
  addFx(im, vida, (m, p) => {
    paso(p);
    mat.opacity = (o.op || 1) * (o.humo ? 1 - p : 1);
    if(p >= 1 && m.dispose) m.dispose();
  });
}
const polvo = (x, y, z, n, r, tam = 4) => chorro(x, y, z, {n, color: 0xa9a58f, radio: r, vh: [8, 34], vy: [6, 24], tam: [tam * 0.6, tam * 1.5], vida: 1.3, humo: true, op: 0.55});
const piedras = (x, z, n, r, fuerza = 1) => chorro(x, 2, z, {n, color: 0x6a5a45, radio: r, vh: [12, 55 * fuerza], vy: [35, 95 * fuerza], g: 160, tam: [1.5, 4.5], vida: 1.4});
const chispas = (x, y, z, n, color) => chorro(x, y, z, {n, color, radio: 3, vh: [25, 70], vy: [-20, 55], g: 110, tam: [1, 2.6], vida: 0.6, luz: true});

// Anillo que no se sale de la arena. cierra=true => aviso que se contrae
function anillo(x, y, z, r, color, vida, cierra, dueno){
  x = dentro(x); z = dentro(z);
  const max = Math.max(4, Math.min(r, LIM - Math.abs(x), LIM - Math.abs(z)));
  const m = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 36), new THREE.MeshBasicMaterial({color, transparent: true, side: THREE.DoubleSide, depthWrite: false}));
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y, z);
  m.scale.setScalar(0.1);
  addFx(m, vida, (o, p) => {
    if(dueno && dueno.cancelado){ o.visible = false; return; }
    o.scale.setScalar(Math.max(0.1, cierra ? max * (1 - 0.75 * p) : max * (1 - (1 - p) * (1 - p))));
    o.material.opacity = cierra ? 0.25 + 0.65 * p : 1 - p;
  });
}

function destello(x, y, z, r, color){
  const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({color, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending}));
  m.position.set(dentro(x), y, dentro(z));
  addFx(m, 0.28, (o, p) => { o.scale.setScalar(1 + r * p); o.material.opacity = 0.8 * (1 - p); });
}

// Ondas del rugido
function ondaRugido(x, y, z, rot){
  const m = new THREE.Mesh(new THREE.TorusGeometry(1, 0.035, 4, 30), new THREE.MeshBasicMaterial({color: 0xe8efe6, transparent: true, depthWrite: false}));
  m.position.set(dentro(x), y, dentro(z));
  m.rotation.y = rot;
  const max = Math.max(8, Math.min(70, LIM - Math.abs(m.position.x), LIM - Math.abs(m.position.z)));
  m.scale.setScalar(0.1);
  addFx(m, 0.7, (o, p) => { o.scale.setScalar(4 + max * p); o.material.opacity = 0.75 * (1 - p); });
}

// Grieta con ramificaciones: labio de tierra, pared oscura, fondo negro
// y losas levantadas. Se propaga desde el centro y luego se desvanece.
function grieta(x, z, o){
  const segs = [], losas = [];
  const rama = (px, pz, ang, largo, ancho, dist, nivel) => {
    const n = Math.max(2, Math.round(largo / 9));
    for(let i = 0; i < n; i++){
      ang += azar(-0.55, 0.55);
      const l = largo / n;
      const nx = dentro(px + Math.sin(ang) * l), nz = dentro(pz + Math.cos(ang) * l);
      const w0 = ancho * (1 - i / n), w1 = ancho * (1 - (i + 1) / n);
      segs.push({x0: px, z0: pz, x1: nx, z1: nz, w0, w1, d: dist + i * l});
      if(nivel < 2 && Math.random() < 0.45){
        rama(nx, nz, ang + (Math.random() < 0.5 ? -1 : 1) * azar(0.6, 1.2), largo * azar(0.28, 0.48), w1 * 0.7, dist + (i + 1) * l, nivel + 1);
      }
      if(nivel === 0 && Math.random() < 0.7) losas.push({x: nx + azar(-3, 3), z: nz + azar(-3, 3), s: w0 * azar(0.5, 1) + 1, d: dist + i * l});
      px = nx; pz = nz;
    }
  };
  x = dentro(x); z = dentro(z);
  for(const r of o.ramas) rama(x + (r.ox || 0), z + (r.oz || 0), r.ang, r.largo, r.ancho, r.dist || 0, 0);
  segs.sort((a, b) => a.d - b.d);
  const pos = [], col = [], c = new THREE.Color();
  const tri = (p, hex) => {
    c.setHex(hex);
    for(let i = 0; i < 9; i += 3){ pos.push(dentro(p[i]), p[i+1], dentro(p[i+2])); col.push(c.r, c.g, c.b); }
  };
  const capa = (s, k, y, hex) => {
    const dx = s.x1 - s.x0, dz = s.z1 - s.z0, l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l;
    const a = s.w0 * k, b = s.w1 * k;
    const A0 = [s.x0 + nx * a, y, s.z0 + nz * a], A1 = [s.x0 - nx * a, y, s.z0 - nz * a];
    const B0 = [s.x1 + nx * b, y, s.z1 + nz * b], B1 = [s.x1 - nx * b, y, s.z1 - nz * b];
    tri([...A0, ...B0, ...A1], hex);
    tri([...A1, ...B0, ...B1], hex);
  };
  for(const s of segs){
    capa(s, 1.0, 0.45, 0x7a6647);
    capa(s, 0.62, 0.75, 0x372a1c);
    capa(s, 0.3, 1.05, 0x080605);
  }
  // losas rotas inclinadas (dan relieve)
  for(const l of losas){
    const a = azar(0, 6.28), s = l.s;
    const p0 = [l.x + Math.cos(a) * s, 1.1, l.z + Math.sin(a) * s];
    const p1 = [l.x + Math.cos(a + 2.2) * s, 1.1, l.z + Math.sin(a + 2.2) * s];
    const p2 = [l.x + Math.cos(a + 4.1) * s, 1.1, l.z + Math.sin(a + 4.1) * s];
    const top = [l.x + azar(-1, 1), 1.5 + s * 0.6, l.z + azar(-1, 1)];
    tri([...p0, ...top, ...p1], 0x8b7654);
    tri([...p1, ...top, ...p2], 0x5d4b33);
    tri([...p2, ...top, ...p0], 0x6f5b3e);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3));
  const mat = new THREE.MeshBasicMaterial({vertexColors: true, transparent: true, side: THREE.DoubleSide});
  const m = new THREE.Mesh(g, mat);
  const total = pos.length / 3, vida = o.vida || MI_CFG.tGrieta;
  g.setDrawRange(0, 0);
  addFx(m, vida, (mesh, p) => {
    if(o.dueno && o.dueno.cancelado){ mesh.visible = false; return; }
    const t = p * vida;
    g.setDrawRange(0, Math.floor(total * suave(t / 0.7) / 3) * 3);
    mat.opacity = 1 - tramo(p, 0.45, 1);
  });
}

function grietaRadial(x, z, largo, ancho, n, dueno){
  const ramas = [];
  for(let i = 0; i < n; i++) ramas.push({ang: i / n * 6.283 + azar(-0.3, 0.3), largo: largo * azar(0.65, 1), ancho});
  grieta(x, z, {ramas, dueno});
}

// ============================= ANIMACIÓN =============================
const aMundoX = (e, lx, lz) => e.x + lx * Math.cos(e.rot) + lz * Math.sin(e.rot);
const aMundoZ = (e, lx, lz) => e.z - lx * Math.sin(e.rot) + lz * Math.cos(e.rot);

// Mantiene la huella completa dentro de la arena según hacia dónde mira
function encajar(e){
  const s = Math.sin(e.rot), c = Math.cos(e.rot);
  let x0 = 0, x1 = 0, z0 = 0, z1 = 0;
  for(const lx of [-EXT_LADO, EXT_LADO]) for(const lz of [-EXT_ATRAS, EXT_FRENTE]){
    const x = lx * c + lz * s, z = -lx * s + lz * c;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
  }
  e.x = clamp(e.x, -LIM - x0, LIM - x1);
  e.z = clamp(e.z, -LIM - z0, LIM - z1);
}

function plantarPatas(e, ud){
  for(const p of ud.patas){
    p.wx = dentro(aMundoX(e, p.rx, p.rz));
    p.wz = dentro(aMundoZ(e, p.rx, p.rz));
    p.wy = 0; p.paso = -1;
  }
}

// Marcha alternada: el pie queda clavado y solo se levanta si el cuerpo se aleja
function caminar(e, ud, st, dt, vx, vz){
  const andando = Math.hypot(vx, vz) > 1;
  let activo = -1;
  for(const p of ud.patas) if(p.paso >= 0) activo = p.grupo;
  let pedir = -1, peor = andando ? 10 : 7;
  for(const p of ud.patas){
    if(p.paso >= 0) continue;
    const d = Math.hypot(aMundoX(e, p.rx, p.rz) + vx * 0.8 - p.wx, aMundoZ(e, p.rx, p.rz) + vz * 0.8 - p.wz);
    if(d > peor){ peor = d; pedir = p.grupo; }
  }
  if(activo < 0 && pedir >= 0){
    for(const p of ud.patas){
      if(p.grupo !== pedir) continue;
      p.paso = 0; p.ox = p.wx; p.oz = p.wz;
      p.dx = dentro(aMundoX(e, p.rx, p.rz) + vx * 1.3);
      p.dz = dentro(aMundoZ(e, p.rx, p.rz) + vz * 1.3);
    }
  }
  // pequeño tic en reposo: tantea el suelo con una pata
  st.tic -= dt;
  if(!andando && activo < 0 && pedir < 0 && st.tic <= 0){
    st.tic = azar(2.5, 5);
    const p = ud.patas[Math.floor(Math.random() * 6)];
    p.paso = 0; p.ox = p.dx = p.wx; p.oz = p.dz = p.wz;
  }
  let pisadas = 0;
  for(const p of ud.patas){
    if(p.paso < 0) continue;
    p.paso += dt / 0.85;
    const u = lim01(p.paso), s = suave(u);
    p.wx = mezcla(p.ox, p.dx, s);
    p.wz = mezcla(p.oz, p.dz, s);
    p.wy = Math.sin(u * Math.PI) * 17;
    if(u >= 1){
      p.paso = -1; p.wy = 0;
      polvo(p.wx, 2, p.wz, 6, 9, 3);
      pisadas++;
    }
  }
  if(pisadas) temblor(andando ? 0.16 : 0.06);
}

// Pies en coordenadas del rig a partir de su posición en el mundo
function piesDesdeMundo(e, ud){
  const s = Math.sin(e.rot), c = Math.cos(e.rot), r = ud.rig.position;
  for(const p of ud.patas){
    const dx = p.wx - e.x, dz = p.wz - e.z;
    p.lx = dx * c - dz * s - r.x;
    p.lz = dx * s + dz * c - r.z;
    p.ly = 12 + p.wy - r.y * (ud.patasSiguen ? 0 : 1);
  }
}

// Cinemática inversa de dos huesos
function resolverPatas(ud){
  const { torso, patas, v1, v2, v3, abajo } = ud;
  torso.updateMatrix();
  for(const p of patas){
    const H = v1.copy(p.h).applyMatrix4(torso.matrix);
    const u = v2.set(p.lx - H.x, p.ly - H.y, p.lz - H.z);
    let d = u.length() || 1;
    u.multiplyScalar(1 / d);
    d = clamp(d, 8, p.L1 + p.L2 - 0.05);
    const cosA = clamp((p.L1 * p.L1 + d * d - p.L2 * p.L2) / (2 * p.L1 * d), -1, 1);
    const sinA = Math.sqrt(1 - cosA * cosA);
    const pole = v3.copy(p.polo);
    pole.addScaledVector(u, -pole.dot(u)).normalize();
    p.rodilla.copy(H).addScaledVector(u, p.L1 * cosA).addScaledVector(pole, p.L1 * sinA);
    p.tobillo.copy(H).addScaledVector(u, d);
    p.muslo.position.copy(H);
    p.muslo.quaternion.setFromUnitVectors(abajo, v3.copy(p.rodilla).sub(H).normalize());
    p.espinilla.position.copy(p.rodilla);
    p.espinilla.quaternion.setFromUnitVectors(abajo, v3.copy(p.tobillo).sub(p.rodilla).normalize());
    p.pie.position.copy(p.tobillo);
  }
}

// ------------------------------ ATAQUES ------------------------------
const DUR = {cabeza: 1.9, tentaculos: 1.5, pisoton: 2.4};
const GOLPES = [0.46, 0.63, 0.80, 0.97, 1.14];
const AZOTES = [0, 1, 6, 7, 4];   // índices de los 5 tentáculos que golpean

function iniciarAtaque(e, st, ud, dist){
  let op = ['cabeza', 'tentaculos', 'pisoton'].filter(a => a !== st.ultimo);
  if(!st.ultimo) op = ['cabeza'];
  const tipo = op[Math.floor(Math.random() * op.length)];
  st.ultimo = tipo;
  const a = st.atk = {tipo, t: 0, golpes: 0, dio: false, lunge: clamp(dist - 76, 6, 40)};
  if(tipo === 'cabeza'){
    anillo(npc.x, 1.6, npc.z, 42, 0xffb45a, 0.9, true, st);
  } else if(tipo === 'pisoton'){
    const ux = (npc.x - e.x) / dist, uz = (npc.z - e.z) / dist;
    a.pies = [];
    for(const i of [0, 1]){
      const p = ud.patas[i];
      p.paso = -1; p.wy = 0;
      const lado = i === 0 ? -1 : 1;
      const lejos = clamp(dist - 14, 55, 100);
      // lado -1 = izquierda del modelo (-x local)
      const tx = dentro(e.x + ux * lejos + Math.cos(e.rot) * 21 * lado);
      const tz = dentro(e.z + uz * lejos - Math.sin(e.rot) * 21 * lado);
      a.pies.push({ox: p.wx, oz: p.wz, tx, tz});
      anillo(tx, 1.6, tz, 30, 0xff7a3d, 1.1, true, st);
    }
  }
}

const enRango = (e) => !npc.dead && Math.hypot(npc.x - e.x, npc.z - e.z) <= e.r + 36 + e.rng + 20;

function avanzarAtaque(e, st, ud, dt, pose){
  const a = st.atk;
  a.t += dt;
  const t = a.t;
  if(a.tipo === 'cabeza'){
    // prepara (se agacha sin retroceder) -> embiste -> recupera
    const prep = tramo(t, 0, 0.55) * (1 - tramo(t, 0.55, 0.8));
    const golpe = tramo(t, 0.55, 0.95) * (1 - tramo(t, 1.15, 1.85));
    pose.y += -7 * prep - 20 * golpe;
    pose.px += 0.05 * prep + 0.2 * golpe;
    pose.z += a.lunge * golpe;
    pose.hx += -0.28 * prep + 0.34 * golpe;
    pose.jaw += 0.25 * prep;
    pose.amp += 0.7 * prep;
    pose.ojo += 1.6 * prep + golpe;
    if(!a.dio && t >= 0.95){
      a.dio = true;
      const d = Math.hypot(npc.x - e.x, npc.z - e.z) || 1;
      const ix = npc.x - (npc.x - e.x) / d * 20, iz = npc.z - (npc.z - e.z) / d * 20;
      if(enRango(e)){
        hurtNpc(MI_CFG.dmgCabeza);
        chispas(ix, 90, iz, 22, 0xffd9a0);
      }
      destello(ix, 90, iz, 22, 0xfff0d0);
      anillo(npc.x, 2, npc.z, 70, 0xe9e2c8, 0.55, false, st);
      polvo(npc.x, 6, npc.z, 16, 26, 5);
      temblor(0.8);
    }
  } else if(a.tipo === 'tentaculos'){
    const env = tramo(t, 0, 0.35) * (1 - tramo(t, 1.2, 1.5));
    pose.y += -6 * env;
    pose.z += Math.max(0, a.lunge - 14) * env;
    pose.hx += 0.1 * env;
    pose.jaw += 0.35 * env;
    pose.amp += 0.6 * env;
    pose.ojo += 1.4 * env;
    while(a.golpes < 5 && t >= GOLPES[a.golpes]){
      const lado = (a.golpes % 2 ? 1 : -1) * 9;
      const ix = npc.x + Math.cos(e.rot) * lado, iz = npc.z - Math.sin(e.rot) * lado;
      const iy = 100 - a.golpes * 9;
      if(enRango(e)){
        hurtNpc(MI_CFG.dmgTentaculo);
        chispas(ix, iy, iz, 9, 0xfff2b0);
      }
      destello(ix, iy, iz, 12, 0xdfe8d8);
      temblor(0.25);
      a.golpes++;
    }
  } else {
    // levanta las dos patas delanteras -> estampa -> vuelve a plantarse
    const alza = tramo(t, 0, 0.8), baja = suave(Math.pow(lim01((t - 0.95) / 0.2), 2));
    const imp = tramo(t, 0.95, 1.15) * (1 - tramo(t, 1.5, 2.3));
    const arriba = alza * (1 - tramo(t, 0.95, 1.15));
    pose.px += -0.17 * arriba + 0.13 * imp;
    pose.y += 4 * arriba - 14 * imp;
    pose.z += -0 + 20 * tramo(t, 0.7, 1.15) * (1 - tramo(t, 1.55, 2.35));
    pose.hx += -0.15 * arriba + 0.2 * imp;
    pose.jaw += 0.4 * arriba;
    pose.ojo += 1.5 * arriba;
    for(let i = 0; i < 2; i++){
      const p = ud.patas[i], q = a.pies[i];
      if(t < 1.55){
        const mx = mezcla(q.ox, q.tx, 0.45 * alza), mz = mezcla(q.oz, q.tz, 0.45 * alza);
        p.wx = mezcla(mx, q.tx, baja);
        p.wz = mezcla(mz, q.tz, baja);
        p.wy = 52 * alza * (1 - baja);
      } else {
        const u = tramo(t, 1.55, 2.35);
        p.wx = mezcla(q.tx, dentro(aMundoX(e, p.rx, p.rz)), u);
        p.wz = mezcla(q.tz, dentro(aMundoZ(e, p.rx, p.rz)), u);
        p.wy = Math.sin(u * Math.PI) * 24;
      }
    }
    if(!a.dio && t >= 1.15){
      a.dio = true;
      if(enRango(e)){
        hurtNpc(MI_CFG.dmgPisoton);
        chispas(npc.x, 30, npc.z, 18, 0xffc37a);
      }
      for(const q of a.pies){
        anillo(q.tx, 2.2, q.tz, 62, 0xe9e2c8, 0.6, false, st);
        polvo(q.tx, 3, q.tz, 18, 14, 6);
        piedras(q.tx, q.tz, 14, 10);
        grietaRadial(q.tx, q.tz, 34, 3.4, 6, st);
      }
      temblor(1.25);
    }
  }
  if(t >= DUR[a.tipo]){
    st.atk = null;
    e.cd = e.rate;
  }
}

// Los 5 tentáculos que azotan: se mezclan con una curva hacia el objetivo
function azotar(e, st, ud){
  const a = st.atk;
  if(!a || a.tipo !== 'tentaculos') return;
  const obj = ud.v1, lista = ud.tentCara.lista;
  for(let j = 0; j < 5; j++){
    const tr = a.t - GOLPES[j];
    if(tr < -0.42 || tr > 0.3) continue;
    const w = tramo(tr, -0.42, -0.2) * (1 - tramo(tr, 0.05, 0.3));
    if(w <= 0) continue;
    const q = lista[AZOTES[j]];
    const latigo = Math.pow(lim01((tr + 0.16) / 0.16), 2);   // 0 = cargado, 1 = impacto
    const lado = (j % 2 ? 1 : -1) * 9;
    obj.set(npc.x + Math.cos(e.rot) * lado, 100 - j * 9, npc.z - Math.sin(e.rot) * lado);
    ud.cabeza.worldToLocal(obj);
    let ex = obj.x - q.x, ey = obj.y - q.y, ez = obj.z - q.z;
    const d = Math.hypot(ex, ey, ez), max = q.L * 2;
    if(d > max){ const k = max / d; ex *= k; ey *= k; ez *= k; }
    // punto cargado: arriba y a un lado, sin echar el cuerpo atrás
    const cx = q.x + (j % 2 ? 1 : -1) * 26, cy = q.y + 34, cz = q.z + 14;
    const fx_ = mezcla(cx, q.x + ex, latigo), fy = mezcla(cy, q.y + ey, latigo), fz = mezcla(cz, q.z + ez, latigo);
    const mx = q.x + (fx_ - q.x) * 0.4 + (j % 2 ? 1 : -1) * 14 * (1 - latigo * 0.6);
    const my = q.y + (fy - q.y) * 0.4 + 24 * (1 - latigo * 0.5);
    const mz = q.z + (fz - q.z) * 0.4;
    const P = q.pts;
    for(let i = 1; i <= q.n; i++){
      const s = i / q.n, a0 = (1 - s) * (1 - s), a1 = 2 * (1 - s) * s, a2 = s * s;
      const onda = Math.sin(s * 9 - a.t * 18 + j) * 2.5 * s * (1 - latigo);
      P[i*3]   = mezcla(P[i*3],   a0 * q.x + a1 * mx + a2 * fx_ + onda, w);
      P[i*3+1] = mezcla(P[i*3+1], a0 * q.y + a1 * my + a2 * fy, w);
      P[i*3+2] = mezcla(P[i*3+2], a0 * q.z + a1 * mz + a2 * fz, w);
    }
  }
}

// ------------------------------ BRUMA --------------------------------
function moverBruma(ud, T, opacidad){
  ud.matNiebla.opacity = opacidad;
  for(let i = 0; i < ud.bruma.length; i++){
    const b = ud.bruma[i];
    let x, z;
    if(i < 6){
      const p = ud.patas[i];
      x = p.tobillo.x + Math.sin(T * 0.7 + b.ph) * 5;
      z = p.tobillo.z + ud.rig.position.z + Math.cos(T * 0.6 + b.ph) * 5;
    } else {
      const ang = b.ph + T * 0.13 * (i % 2 ? 1 : -1);
      x = Math.cos(ang) * (28 + (i % 4) * 9);
      z = Math.sin(ang) * (34 + (i % 3) * 14);
    }
    const tam = b.tam * (1 + 0.15 * Math.sin(T * 1.1 + b.ph));
    b.s.position.set(x, 9 + Math.sin(T * 0.9 + b.ph) * 3, z);
    b.s.scale.set(tam, tam * 0.6, 1);
  }
}

// =========================== ACTUALIZACIÓN ===========================
function animar(e, st, ud, pose, dt){
  const T = st.T;
  const k = Math.min(1, dt * 9);
  const c = st.cur;
  for(const n in pose) c[n] = mezcla(c[n], pose[n], k);

  const sacude = st.hitT > 0 ? st.hitT / 0.35 : 0;
  ud.rig.position.set(c.x, c.ry, c.z);
  ud.torso.position.set(0, CY + c.y + Math.sin(T * 1.25) * 1.5, 0);
  ud.torso.rotation.set(
    c.px + Math.sin(T * 1.25 + 1) * 0.012 - sacude * 0.07 * Math.sin(sacude * 14),
    Math.sin(T * 0.43) * 0.025,
    c.roll + sacude * 0.07 * Math.sin(sacude * 22));
  ud.cabeza.rotation.set(
    c.hx + Math.sin(T * 0.9) * 0.05 - sacude * 0.2,
    c.hy + Math.sin(T * 0.55) * 0.09,
    Math.sin(T * 0.7) * 0.04);
  const s = 1 + Math.sin(T * 1.25) * 0.012;              // respiración
  ud.torso.scale.set(s, s, 1);
  ud.quijada.rotation.x = c.jaw + Math.max(0, Math.sin(T * 1.7)) * 0.06;

  const furia = e.hp < e.max * 0.5 ? 1 : 0;
  ud.matOjo.emissiveIntensity = c.ojo + furia * (0.7 + Math.sin(T * 8) * 0.3);
  ud.matPiel.emissive.setRGB(sacude * 0.35, sacude * 0.3, sacude * 0.22);
}

function tentaculos(e, st, ud){
  // tFase acumula tiempo: subir la agitación no provoca saltos
  const amp = st.cur.amp;
  for(const q of ud.tentCara.lista) formaTentaculo(q, st.tFase, amp, st.lacio);
  if(st.estado === 'vivo') azotar(e, st, ud);
  escribirTentaculos(ud.tentCara);
  for(const q of ud.tentVientre.lista) formaTentaculo(q, st.tFase, 0.8 + amp * 0.3, st.lacio * 0.6);
  escribirTentaculos(ud.tentVientre);
}

const poseBase = () => ({x: 0, y: 0, z: 0, ry: 0, px: 0, roll: 0, hx: 0, hy: 0, jaw: 0, amp: 1, ojo: 0.5});

function emerger(e, st, ud, dt, pose){
  const t = st.t;
  const sube = tramo(t, 0.35, 2.9);
  st.cur.ry = pose.ry = -178 * (1 - sube);
  const tiembla = t > 0.3 && t < 2.9 ? 1 : 0;
  pose.x = st.cur.x = tiembla * Math.sin(t * 37) * 1.6 * (1 - sube * 0.6);
  pose.px = -0.12 * (1 - tramo(t, 2.2, 3));
  st.fxT -= dt;
  if(tiembla && st.fxT <= 0){
    st.fxT = 0.17;
    const px = e.x + azar(-42, 42), pz = e.z + azar(-55, 55);
    piedras(px, pz, 8, 12);
    polvo(px, 3, pz, 7, 18, 6);
    temblor(0.45);
  }
  // rugido
  const rug = tramo(t, 2.75, 3.15) * (1 - tramo(t, 3.65, 4.0));
  pose.hx += -0.55 * rug;
  pose.jaw += 0.75 * rug;
  pose.amp += 1.1 * rug;
  pose.ojo += 2 * rug;
  pose.y += 6 * rug;
  pose.hy += Math.sin(t * 24) * 0.05 * rug;
  if(t > 2.95 && t < 3.75){
    st.ondaT -= dt;
    if(st.ondaT <= 0){
      st.ondaT = 0.18;
      ondaRugido(aMundoX(e, 0, 72), 112, aMundoZ(e, 0, 72), e.rot);
      temblor(0.75);
    }
    if(!st.rugio){
      st.rugio = true;
      anillo(e.x, 2, e.z, 130, 0xdfe8e0, 0.9, false, st);
    }
  }
  // al salir, sacude las patas
  if(t > 1.8 && t < 2.9){
    for(const p of ud.patas) p.wy = Math.max(0, Math.sin((t - 1.8) * 8 + p.i * 2.1)) * 10 * (1 - tramo(t, 2.5, 2.9));
  } else {
    for(const p of ud.patas) p.wy = 0;
  }
  if(t >= MI_CFG.tEmerge){
    st.estado = 'vivo';
    e.estado = 'activa';
    e.invulnerable = false;
    e.ignoradoPorColoso = false;
    e.cd = 0.5;
    for(const p of ud.patas) p.wy = 0;
  }
}

function empezarMuerte(e, st, ud){
  st.estado = 'muerte';
  st.t = 0;
  st.atk = null;
  st.hitT = 0.35;
  e.estado = 'muriendo';
  e.invulnerable = true;
  e.ignoradoPorColoso = true;
  e.hp = 0;
  e.hpRespaldo = 0;
  e.atk = 0;
  // cae hacia el lado con más espacio
  const lx = Math.cos(e.rot), lz = -Math.sin(e.rot);
  st.lado = (e.x * lx + e.z * lz) <= 0 ? 1 : -1;
  const dx = lx * st.lado, dz = lz * st.lado, fx_ = Math.sin(e.rot), fz = Math.cos(e.rot);
  let mx = 0, mz = 0;
  for(const f of [-EXT_ATRAS, EXT_FRENTE]){
    const px = e.x + dx * 172 + fx_ * f, pz = e.z + dz * 172 + fz * f;
    if(Math.abs(px) > LIM && Math.abs(px - Math.sign(px) * LIM) > Math.abs(mx)) mx = Math.sign(px) * LIM - px;
    if(Math.abs(pz) > LIM && Math.abs(pz - Math.sign(pz) * LIM) > Math.abs(mz)) mz = Math.sign(pz) * LIM - pz;
  }
  st.x0 = e.x; st.z0 = e.z; st.mx = mx; st.mz = mz;
  destello(e.x, 120, e.z, 45, 0xf0f4ea);
  chispas(aMundoX(e, 0, 45), 110, aMundoZ(e, 0, 45), 26, 0xd9b35c);
  temblor(0.6);
  log('☠️ La niebla se desploma ante El Coloso...');
}

function morir(e, st, ud, dt, pose){
  const t = st.t;
  const grito = tramo(t, 0, 0.3) * (1 - tramo(t, 1.0, 1.5));
  const doblar = tramo(t, 0.8, 1.7);
  const u = lim01((t - 1.4) / 1.6);
  const rodar = u * u * (0.35 + 0.65 * u);             // cae lento y acelera
  const rebote = t > 3 && t < 3.45 ? Math.sin((t - 3) / 0.45 * Math.PI) * 0.045 : 0;
  const hundir = tramo(t, 3.4, MI_CFG.tMuerte);
  const fi = rodar * 1.45 - rebote;

  pose.hx += -0.5 * grito + 0.35 * doblar;
  pose.jaw += 0.7 * grito + 0.3 * doblar;
  pose.amp = 1 + grito * 1.2 - 0.8 * tramo(t, 2.8, 4);
  pose.roll += Math.sin(t * 17) * 0.05 * grito;
  pose.y += -36 * doblar;
  pose.ojo = 0.5 * (1 - tramo(t, 1.5, 3.5));
  st.lacio = tramo(t, 2.4, 3.8) * 0.75;

  const s = st.lado, P = 44;
  ud.caida.rotation.z = -s * fi;
  ud.caida.position.set(s * P * (1 - Math.cos(fi)), P * Math.sin(fi) - 185 * hundir, 0);

  const desliza = tramo(t, 1.4, 3.0);
  e.x = st.x0 + st.mx * desliza;
  e.z = st.z0 + st.mz * desliza;

  // las patas se quedan colgando del cuerpo y se retuercen al caer
  if(t > 1.4){
    for(const p of ud.patas){
      const agita = (1 - tramo(t, 3, 4.4)) * Math.sin(t * 7 + p.i * 1.9);
      p.lx = mezcla(p.lx, p.rx * 0.92 + agita * 7, Math.min(1, dt * 3));
      p.lz = mezcla(p.lz, p.rz + agita * 9, Math.min(1, dt * 3));
      p.ly = mezcla(p.ly, 16 + Math.max(0, agita) * 10, Math.min(1, dt * 3));
    }
  }

  const dx = Math.cos(e.rot) * s, dz = -Math.sin(e.rot) * s;
  if(!st.golpeSuelo && t >= 3.0){
    st.golpeSuelo = true;
    const fx_ = Math.sin(e.rot), fz = Math.cos(e.rot);
    const cx = e.x + dx * 108, cz = e.z + dz * 108;
    const largoEje = Math.atan2(fx_, fz), ramas = [];
    for(const g of [0, Math.PI]) ramas.push({ang: largoEje + g, largo: 88, ancho: 7});
    for(let i = 0; i < 6; i++){
      const off = -55 + i * 22;
      ramas.push({ox: fx_ * off, oz: fz * off, ang: largoEje + (i % 2 ? 1 : -1) * azar(1, 1.9), largo: azar(36, 58), ancho: 4.5, dist: Math.abs(off)});
    }
    grieta(cx, cz, {ramas, dueno: st});
    for(let i = -2; i <= 2; i++){
      const px = dentro(cx + fx_ * i * 30), pz = dentro(cz + fz * i * 30);
      polvo(px, 4, pz, 20, 24, 8);
      piedras(px, pz, 12, 20, 1.1);
    }
    anillo(cx, 2.5, cz, 140, 0xe9e2c8, 0.9, false, st);
    temblor(1.7);
  }
  st.fxT -= dt;
  if(st.fxT <= 0 && t > 3.3){
    st.fxT = 0.2;
    const f = azar(-70, 80), l = azar(50, 160);
    const px = dentro(e.x + dx * l + Math.sin(e.rot) * f), pz = dentro(e.z + dz * l + Math.cos(e.rot) * f);
    polvo(px, 3, pz, 7, 12, 6);
    chorro(px, 4, pz, {n: 7, color: 0xcdd8d0, radio: 14, vh: [2, 9], vy: [18, 45], tam: [0.8, 1.8], vida: 1.4, luz: true});
  }
}

function actualizar(e, dt){
  const ud = e.mesh && e.mesh.userData, st = e.mist;
  if(!ud || !st) return;
  dt = Math.min(0.05, dt || 0);
  e.busy = true;                 // el daño lo hacen sus 3 ataques, no el genérico
  st.T += dt;
  st.t += dt;
  if(e.hp < st.prevHp - 0.01 && st.estado === 'vivo') st.hitT = 0.35;
  st.prevHp = e.hp;
  st.hitT = Math.max(0, st.hitT - dt);

  const pose = poseBase();
  let vx = 0, vz = 0;

  if(st.estado === 'emerge'){
    emerger(e, st, ud, dt, pose);
  } else if(st.estado === 'vivo'){
    const dx = npc.x - e.x, dz = npc.z - e.z, dist = Math.hypot(dx, dz) || 1;
    const a = st.atk;
    if(!npc.dead){
      // gira despacio; se queda fija mientras golpea
      if(!a || a.t < 0.45) e.rot = turn(e.rot, Math.atan2(dx, dz), Math.min(1, dt * 1.5));
      if(!a){
        let paso = 0;
        if(dist > MI_CFG.distancia) paso = Math.min(e.spd * dt, dist - MI_CFG.distancia);
        else if(dist < 58) paso = -e.spd * 0.6 * dt;       // recula para tener sitio
        if(paso){
          const x0 = e.x, z0 = e.z;
          e.x += dx / dist * paso;
          e.z += dz / dist * paso;
          encajar(e);
          if(dt > 0){ vx = (e.x - x0) / dt; vz = (e.z - z0) / dt; }
          e.moving = Math.hypot(vx, vz) > 1;
        }
        if(e.cd <= 0 && dist <= e.r + 36 + e.rng) iniciarAtaque(e, st, ud, dist);
      }
    } else if(!st.festejo){
      st.festejo = 2.4;
    }
  }

  encajar(e);
  if(st.estado === 'vivo'){
    if(st.atk){
      // las patas que no golpean terminan su paso
      if(st.atk.tipo !== 'pisoton') caminar(e, ud, st, dt, 0, 0);
      avanzarAtaque(e, st, ud, dt, pose);
    } else {
      caminar(e, ud, st, dt, vx, vz);
      if(e.moving){
        let alza = 0;
        for(const p of ud.patas) alza += (p.grupo ? 1 : -1) * p.wy;
        pose.y += -2 + Math.abs(alza) * 0.06;
        pose.roll += alza * 0.001;
        pose.px += 0.03;
      }
      pose.hy += clamp(turn(0, Math.atan2(npc.x - e.x, npc.z - e.z) - e.rot, 1), -0.4, 0.4);
      // provoca a media vida y celebra la victoria con un rugido
      if(!st.furia && e.hp < e.max * 0.5){ st.furia = true; st.festejo = 1.3; }
      if(st.festejo > 0){
        const r = suave(st.festejo / 0.5);
        st.festejo = npc.dead && st.festejo <= dt ? -1 : st.festejo - dt;
        pose.hx -= 0.45 * r; pose.jaw += 0.6 * r; pose.amp += r; pose.ojo += 1.5 * r;
      }
    }
  }

  // muerte: se calcula después para conservar la última pose de las patas
  if(st.estado === 'muerte') morir(e, st, ud, dt, pose);

  st.tFase += dt * (1 + (st.cur.amp - 1) * 0.45);
  animar(e, st, ud, pose, dt);

  e.mesh.position.set(e.x, 0, e.z);
  e.mesh.rotation.y = e.rot;
  e.mesh.updateMatrixWorld(true);

  if(st.estado !== 'muerte' || st.t <= 1.4){
    ud.patasSiguen = st.estado === 'emerge';   // al emerger suben junto al cuerpo
    piesDesdeMundo(e, ud);
  }
  resolverPatas(ud);
  tentaculos(e, st, ud);

  const nieblaK = st.estado === 'emerge' ? tramo(st.t, 0.2, 1.5)
    : st.estado === 'muerte' ? 1 - tramo(st.t, 3.6, MI_CFG.tMuerte) : 1;
  moverBruma(ud, st.T, MI_CFG.nieblaOpacidad * nieblaK);

  // motas de bruma que ascienden
  st.motaT -= dt;
  if(st.motaT <= 0 && st.estado === 'vivo'){
    st.motaT = 0.8;
    chorro(e.x + azar(-35, 35), azar(5, 30), e.z + azar(-45, 45),
      {n: 6, color: 0xc9d4cc, radio: 14, vh: [2, 8], vy: [8, 20], tam: [0.7, 1.6], vida: 2, op: 0.7, luz: true});
  }

  if(st.estado === 'muerte' && st.t >= MI_CFG.tMuerte){
    st.terminada = true;
    dropEnt(e);
  }
}

// ============================== REGISTRO =============================
window.ENTIDADES.mist = {
  nombre: 'Mist',
  alias: ['mist', 'la niebla', 'niebla', 'mist.js'],
  descripcion: 'La niebla: criatura colosal de 160 de altura, 6 patas y decenas de tentáculos',
  tipo: 'unidad',
  hp: MI_CFG.hp,
  dmg: MI_CFG.dmgPisoton,
  rate: MI_CFG.pausa,
  rng: MI_CFG.alcance,
  spd: MI_CFG.vel,
  r: MI_CFG.radio,
  movimientoPropio: true,
  spawnPadding: 80,
  build: construirMist,

  init(e){
    const ud = e.mesh.userData;
    e.txt = 'Mist';
    e.h = MI_CFG.altura;
    e.estado = 'emergiendo';
    e.invulnerable = true;
    e.ignoradoPorColoso = true;
    e.hpRespaldo = e.hp;
    e.rot = Math.atan2(npc.x - e.x, npc.z - e.z);
    encajar(e);
    const st = e.mist = {
      estado: 'emerge', t: 0, T: azar(0, 20), tFase: azar(0, 20), prevHp: e.hp, hitT: 0,
      atk: null, ultimo: null, tic: 3, fxT: 0, ondaT: 0, motaT: 1, lacio: 0, festejo: 0,
      cur: poseBase(), cancelado: false, terminada: false
    };
    st.cur.ry = -178;
    ud.rig.position.y = -178;
    e.mesh.position.set(e.x, 0, e.z);
    e.mesh.rotation.y = e.rot;
    plantarPatas(e, ud);
    ud.patasSiguen = true;
    piesDesdeMundo(e, ud);
    resolverPatas(ud);
    tentaculos(e, st, ud);
    moverBruma(ud, 0, 0);

    grietaRadial(e.x, e.z, 100, 8, 10, st);
    anillo(e.x, 1.8, e.z, 95, 0xcfd8d2, 1.2, true, st);
    polvo(e.x, 3, e.z, 30, 40, 8);
    temblor(0.7);
    log('🌫️ El suelo se abre... ¡La niebla está emergiendo!');
  },

  update: actualizar,

  onBeforeKill(e){
    const st = e.mist, ud = e.mesh && e.mesh.userData;
    if(!st || !ud) return false;
    if(st.estado !== 'muerte') empezarMuerte(e, st, ud);
    return true;                 // se retira sola al terminar la animación
  },

  onDestroy(e){
    if(!e || !e.mesh) return;
    // si la quitan antes de terminar (reinicio), sus efectos se ocultan
    if(e.mist && !e.mist.terminada) e.mist.cancelado = true;
    const geos = new Set(), mats = new Set();
    e.mesh.traverse(o => {
      if(o.geometry && !o.isSprite) geos.add(o.geometry);
      if(o.material) mats.add(o.material);
    });
    geos.forEach(g => g.dispose());
    mats.forEach(m => m.dispose());
    if(e.mesh.userData.tex) e.mesh.userData.tex.dispose();
  },

  info(){
    return 'Mist (La niebla): cabezazo, azote de tentáculos y pisotón doble';
  }
};
})();
