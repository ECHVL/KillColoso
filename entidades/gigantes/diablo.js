// =====================================================================
//  ENTIDAD: DIABLO  —  v4 (rediseño completo)
//
//  CÓMO FUNCIONA
//  · Entrada (3 s, inmune): se dibuja el pentagrama, sube entre fuego,
//    abre las alas de golpe, atrapa el tridente y se ríe.
//  · Fase 1: persigue al Coloso y alterna 3 ataques con tridente
//    (estocada ígnea, barrido de fuego y clavada con erupción).
//  · Muerte falsa (5 s): retrocede, cae de rodillas, lo arrastran
//    manos de fuego y una grieta corre hacia el fondo de la arena.
//  · Fase 2 (10 s): gigante detrás de la arena. Lava alrededor, suelo
//    anaranjado con humo y 3 golpes distintos con brazos elásticos.
//  · Descenso (3.2 s): se despide, chasquea los dedos y se hunde.
//
//  Todo va dentro de una función (IIFE) para no chocar con nombres de
//  otras entidades. Lo único público es window.ENTIDADES.diablo.
//  Cada pieza fija de una articulación se fusiona en una sola malla
//  para que en el celular haya pocas llamadas de dibujo.
// =====================================================================
(function(){
'use strict';
window.ENTIDADES = window.ENTIDADES || {};

// ---------------------------------------------------------------------
//  1) CONSTANTES AJUSTABLES
// ---------------------------------------------------------------------
// Tiempos (segundos)
const ENTRADA_T = 3.0;        // aparición
const MUERTE_T  = 5.0;        // muerte falsa antes de la fase 2
const FASE2_T   = 10.0;       // duración de la fase 2
const SALIDA_T  = 3.2;        // descenso final (antes 1.4; solo visual)
// Combate (mismos valores que antes)
const SPD_F1       = 68;
const GOLPE_F2_CD  = 2.0;
const GOLPE_F2_DMG = 460;
const QUEMA_CD     = 3.0;
const QUEMA_DMG    = 20;
// Ritmo de los ataques (no cambian el daño por segundo)
const F1_IMPACTO   = 0.55;    // s desde que empieza el ataque hasta que pega
const F1_DURACION  = 0.95;    // debe ser menor que 'rate' (1.0)
const F2_PRIMERO   = 0.9;     // s de fase 2 en que arranca el primer puño
const F2_IMPACTO   = 0.65;
const F2_DURACION  = 1.45;
// Aspecto
const ESC_F1  = 0.75;                    // tamaño fase 1
const ESC_F2  = 0.68;                    // tamaño fase 2
const F2_X = 0, F2_Z = -285;             // posición del gigante
const F2_Y = -28;                        // cuánto queda hundido en la lava
const SUELO_COLOR = 0x97684a;            // suelo de la arena en fase 2
const SUELO_OPACIDAD = 0.92;
const MAX_FUEGO = 340;                   // partículas de fuego y chispas
const MAX_HUMO  = 170;                   // partículas de humo
const HUMO_SUELO_POR_S = 7;              // humo que sale del suelo

const C = {
  piel: 0xb3202a, piel2: 0x8c121c, piel3: 0xcf3a33,
  oscuro: 0x2a0d12, pelo: 0x1d1114, cuerno: 0x231a1c, cuerno2: 0x4a3a38,
  oro: 0xe2a12c, oro2: 0xf6c85a, hueso: 0xe9dcc2,
  membrana: 0x6d0f1c, membrana2: 0x8f1a22,
  ojo: 0xffe032, fuego: 0xff5a14, lava: 0xff9a1f, boca: 0x3a0608
};

// ---------------------------------------------------------------------
//  2) MATEMÁTICA Y UTILIDADES
// ---------------------------------------------------------------------
const sat = v => v < 0 ? 0 : v > 1 ? 1 : v;
const lerp = (a, b, t) => a + (b - a) * t;
const tramo = (t, a, b) => sat((t - a) / (b - a));
const suave = t => t * t * (3 - 2 * t);
const entra = t => t * t * t;
const sale = t => 1 - Math.pow(1 - t, 3);
const rebote = t => { const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
const damp = (k, dt) => 1 - Math.exp(-k * dt);

let V3 = null;            // vectores temporales (se crean una sola vez)
function temporales(){
  if(V3) return V3;
  const v = () => new THREE.Vector3();
  V3 = {a: v(), b: v(), c: v(), d: v(), u: v(), p: v(), w: v(), up: new THREE.Vector3(0, 1, 0),
        zp: new THREE.Vector3(0, 0, 1), q: new THREE.Quaternion()};
  return V3;
}

// Coloca una pieza (modelada con largo 1 en el eje Y) entre dos puntos.
function hueso(obj, a, b, rx, rz){
  const t = temporales();
  t.w.subVectors(b, a);
  const len = Math.max(0.001, t.w.length());
  obj.position.copy(a).add(b).multiplyScalar(0.5);
  obj.scale.set(rx, len, rz === undefined ? rx : rz);
  obj.quaternion.setFromUnitVectors(t.up, t.w.multiplyScalar(1 / len));
}

// Cinemática inversa de 2 huesos. Si el objetivo queda lejos, estira.
function ik(raiz, meta, l1, l2, polo, outMed, outFin){
  const t = temporales();
  t.u.subVectors(meta, raiz);
  let d = t.u.length();
  if(d < 0.001){ t.u.set(0, -1, 0); d = 0.001; } else t.u.multiplyScalar(1 / d);
  const est = Math.max(1, d / ((l1 + l2) * 0.999));
  const a1 = l1 * est, a2 = l2 * est;
  d = Math.max(d, Math.abs(a1 - a2) + 0.01);
  const x = (a1 * a1 - a2 * a2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, a1 * a1 - x * x));
  t.p.copy(polo).addScaledVector(t.u, -polo.dot(t.u));
  if(t.p.lengthSq() < 1e-6) t.p.set(t.u.y, -t.u.x, 0.3).addScaledVector(t.u, 0);
  t.p.normalize();
  outMed.copy(raiz).addScaledVector(t.u, x).addScaledVector(t.p, h);
  outFin.copy(raiz).addScaledVector(t.u, d);
  return est;
}

// Punto local de una pieza -> mundo (r128 no actualiza matrices por sí solo)
function aMundo(obj, v){ obj.updateWorldMatrix(true, false); return v.applyMatrix4(obj.matrixWorld); }

// Efectos que no se salen de la arena
function espacio(x, z){ return Math.max(6, A + 4 - Math.max(Math.abs(x), Math.abs(z))); }
function anillo(x, z, r, color){ ring(x, z, Math.min(r, espacio(x, z)), color); }
function estallido(x, y, z, r, color, vida){ boom(x, y, z, Math.min(r, espacio(x, z)), color, vida); }
function temblor(v){ shake = Math.max(shake, v); }

// ---------------------------------------------------------------------
//  3) MODELADO: fusión de piezas por articulación
// ---------------------------------------------------------------------
function crearMateriales(){
  return {
    piel: new THREE.MeshStandardMaterial({vertexColors: true, flatShading: true, roughness: 0.82, metalness: 0.05}),
    luz: new THREE.MeshBasicMaterial({vertexColors: true}),
    ala: new THREE.MeshStandardMaterial({vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0, side: THREE.DoubleSide})
  };
}

function Molde(){ this.items = []; this.brillos = []; }
Molde.prototype.meter = function(lista, geo, color, p, r, s){
  lista.push({geo, color, p: p || [0, 0, 0], r: r || [0, 0, 0], s: s || [1, 1, 1]});
  return this;
};
Molde.prototype.add = function(geo, color, p, r, s){ return this.meter(this.items, geo, color, p, r, s); };
Molde.prototype.glow = function(geo, color, p, r, s){ return this.meter(this.brillos, geo, color, p, r, s); };

function fusionar(lista){
  const pos = [], col = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler();
  const p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
  for(const it of lista){
    const base = it.geo.index ? it.geo.toNonIndexed() : it.geo.clone();
    q.setFromEuler(eu.set(it.r[0], it.r[1], it.r[2]));
    m.compose(p.set(it.p[0], it.p[1], it.p[2]), q, s.set(it.s[0], it.s[1], it.s[2]));
    base.applyMatrix4(m);
    const arr = base.attributes.position.array;
    c.setHex(it.color);
    for(let i = 0; i < arr.length; i += 3){
      pos.push(arr[i], arr[i + 1], arr[i + 2]);
      col.push(c.r, c.g, c.b);
    }
    base.dispose();
    it.geo.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

Molde.prototype.armar = function(padre, mats, sombra){
  const grupo = new THREE.Group();
  if(this.items.length){
    const m = new THREE.Mesh(fusionar(this.items), mats.piel);
    m.castShadow = sombra !== false;
    grupo.add(m);
  }
  if(this.brillos.length) grupo.add(new THREE.Mesh(fusionar(this.brillos), mats.luz));
  if(padre) padre.add(grupo);
  return grupo;
};

// Primitivas cortas
const Bx = (a, b, c) => new THREE.BoxGeometry(a, b, c);
const Cy = (rt, rb, h, s) => new THREE.CylinderGeometry(rt, rb, h, s || 7);
const Co = (r, h, s) => new THREE.ConeGeometry(r, h, s || 5);
const Ic = (r, d) => new THREE.IcosahedronGeometry(r, d || 0);
const To = (r, t, a, b) => new THREE.TorusGeometry(r, t, a || 5, b || 10);

// Cadena curva de conos (cuernos, garras largas, barba)
function curva(molde, puntos, radios, color, color2, lados){
  const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3();
  const q = new THREE.Quaternion(), e = new THREE.Euler(), up = new THREE.Vector3(0, 1, 0);
  for(let i = 0; i < puntos.length - 1; i++){
    a.fromArray(puntos[i]); b.fromArray(puntos[i + 1]);
    d.subVectors(b, a);
    const len = d.length();
    q.setFromUnitVectors(up, d.normalize());
    e.setFromQuaternion(q);
    a.add(b).multiplyScalar(0.5);
    molde.add(Cy(radios[i + 1], radios[i], len * 1.08, lados || 6), (i % 2 && color2) ? color2 : color,
      [a.x, a.y, a.z], [e.x, e.y, e.z]);
  }
}

// Segmento de miembro (largo 1, radio 1) con músculo
function segmento(mats, padre, rArriba, rAbajo, color, extra){
  const m = new Molde();
  m.add(Cy(rArriba, rAbajo, 1.04, 7), color);      // eje +Y apunta a la punta
  if(extra) extra(m);
  return m.armar(padre, mats);
}

// ---------------------------------------------------------------------
//  4) ALAS con membrana deformable (nunca se separan de los huesos)
// ---------------------------------------------------------------------
const ALA_TRIS = [ // índices a la lista de puntos del ala
  [0,1,7], [1,2,7], [2,3,8], [2,8,4], [2,4,9], [2,9,5], [2,5,10], [2,10,7]
];
function crearAla(mats, padre, lado, k){
  const grupo = new THREE.Group();
  padre.add(grupo);
  const pos = new Float32Array(ALA_TRIS.length * 9), col = new Float32Array(ALA_TRIS.length * 9);
  const c = new THREE.Color();
  for(let i = 0; i < ALA_TRIS.length; i++){
    c.setHex(i % 2 ? C.membrana2 : C.membrana);
    for(let j = 0; j < 3; j++) col.set([c.r, c.g, c.b], i * 9 + j * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const memb = new THREE.Mesh(geo, mats.ala);
  memb.frustumCulled = false;
  grupo.add(memb);

  const pts = [];
  for(let i = 0; i < 11; i++) pts.push(new THREE.Vector3());
  // huesos: hombro-codo, codo-muñeca, 3 dedos
  const pares = [[0,1,1.7], [1,2,1.35], [2,3,0.9], [2,4,0.85], [2,5,0.8]];
  const huesos = pares.map(p => segmento(mats, grupo, 0.55, 1, C.oscuro));
  const garra = new Molde().add(Co(1.1 * k, 4.5 * k, 4), C.hueso, [0, 1.8 * k, 0]).armar(grupo, mats);
  const nudo = new Molde().add(Ic(1.7 * k), C.oscuro).armar(grupo, mats);
  return {grupo, geo, pts, huesos, pares, garra, nudo, lado, k};
}

// abierta: 0 plegada … 1 extendida ; aleteo: radianes (+ = hacia atrás)
function moverAla(w, abierta, aleteo){
  const s = w.lado, k = w.k, a = abierta, P = w.pts;
  const def = [
    [0, 0, 0,        0, 0, 0],       // 0 raíz
    [5, 9, -6,       15, 13, -6],    // 1 codo
    [9, 17, -9,      27, 25, -8],    // 2 muñeca
    [13, 2, -12,     46, 19, -9],    // 3 punta alta
    [10, -10, -11,   39, 0, -9],     // 4 punta media
    [7, -17, -9,     24, -12, -8]    // 5 punta baja
  ];
  const ca = Math.cos(aleteo), sa = Math.sin(aleteo);
  for(let i = 0; i < 6; i++){
    const d = def[i];
    const x = lerp(d[0], d[3], a), y = lerp(d[1], d[4], a), z = lerp(d[2], d[5], a);
    P[i].set(s * x * ca * k, y * k, (z - x * sa) * k);
  }
  P[7].set(s * 1.5 * k, -13 * k, -1 * k);                  // 7 unión baja con la espalda
  P[8].addVectors(P[3], P[4]).multiplyScalar(0.5).lerp(P[2], 0.24);
  P[9].addVectors(P[4], P[5]).multiplyScalar(0.5).lerp(P[2], 0.24);
  P[10].addVectors(P[5], P[7]).multiplyScalar(0.5).lerp(P[2], 0.22);
  const arr = w.geo.attributes.position.array;
  let n = 0;
  for(const t of ALA_TRIS) for(const i of t){ arr[n++] = P[i].x; arr[n++] = P[i].y; arr[n++] = P[i].z; }
  w.geo.attributes.position.needsUpdate = true;
  w.pares.forEach((p, i) => hueso(w.huesos[i], P[p[0]], P[p[1]], p[2] * k));
  w.nudo.position.copy(P[2]);
  w.garra.position.copy(P[2]);
}

// ---------------------------------------------------------------------
//  5) PARTÍCULAS (dos nubes de puntos reutilizables)
// ---------------------------------------------------------------------
function crearNube(max, difusa, orden){
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(max * 3), col = new Float32Array(max * 3);
  const tam = new Float32Array(max), alfa = new Float32Array(max);
  const attr = (n, a, i) => { const at = new THREE.BufferAttribute(a, i); at.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(n, at); };
  attr('position', pos, 3); attr('aColor', col, 3); attr('aTam', tam, 1); attr('aAlfa', alfa, 1);
  const mat = new THREE.ShaderMaterial({
    uniforms: {uEscala: {value: 600}},
    vertexShader: [
      'attribute vec3 aColor; attribute float aTam; attribute float aAlfa;',
      'uniform float uEscala; varying vec3 vC; varying float vA;',
      'void main(){',
      '  vC = aColor; vA = aAlfa;',
      '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
      '  gl_PointSize = aTam * uEscala / max(1.0, -mv.z);',
      '  gl_Position = projectionMatrix * mv;',
      '}'
    ].join('\n'),
    fragmentShader: [
      'varying vec3 vC; varying float vA;',
      'void main(){',
      '  float d = length(gl_PointCoord - 0.5) * 2.0;',
      '  float a = (1.0 - smoothstep(' + (difusa ? '0.25' : '0.55') + ', 1.0, d)) * vA;',
      '  if(a < 0.01) discard;',
      '  gl_FragColor = vec4(vC, a);',
      '}'
    ].join('\n'),
    transparent: true, depthWrite: false
  });
  const obj = new THREE.Points(geo, mat);
  obj.frustumCulled = false;
  obj.renderOrder = orden;
  const lista = [];
  for(let i = 0; i < max; i++) lista.push({t: 0, vida: 1, x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, g: 0, fr: 0, t0: 1, t1: 1, a: 1, r0: 1, g0: 1, b0: 1, r1: 1, g1: 1, b1: 1});
  return {obj, geo, mat, lista, pos, col, tam, alfa, sig: 0};
}

const col0 = {}, col1 = {};
function rgb(hex, o){ o.r = ((hex >> 16) & 255) / 255; o.g = ((hex >> 8) & 255) / 255; o.b = (hex & 255) / 255; return o; }

function soltar(n, x, y, z, vx, vy, vz, vida, t0, t1, c0, c1, g, fr, a){
  const p = n.lista[n.sig];
  n.sig = (n.sig + 1) % n.lista.length;
  p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz;
  p.t = vida; p.vida = vida; p.t0 = t0; p.t1 = t1; p.g = g || 0; p.fr = fr || 0; p.a = a === undefined ? 1 : a;
  rgb(c0, col0); rgb(c1, col1);
  p.r0 = col0.r; p.g0 = col0.g; p.b0 = col0.b; p.r1 = col1.r; p.g1 = col1.g; p.b1 = col1.b;
}

function moverNube(n, dt){
  for(let i = 0; i < n.lista.length; i++){
    const p = n.lista[i];
    if(p.t <= 0){ n.alfa[i] = 0; n.tam[i] = 0; continue; }
    p.t -= dt;
    const q = sat(1 - p.t / p.vida), f = Math.max(0, 1 - p.fr * dt);
    p.vx *= f; p.vz *= f; p.vy = p.vy * f - p.g * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    if(p.y < 0.6 && p.g > 0){ p.y = 0.6; p.vy = -p.vy * 0.35; p.vx *= 0.7; p.vz *= 0.7; }
    n.pos[i * 3] = p.x; n.pos[i * 3 + 1] = p.y; n.pos[i * 3 + 2] = p.z;
    n.col[i * 3] = lerp(p.r0, p.r1, q); n.col[i * 3 + 1] = lerp(p.g0, p.g1, q); n.col[i * 3 + 2] = lerp(p.b0, p.b1, q);
    n.tam[i] = lerp(p.t0, p.t1, q);
    n.alfa[i] = p.a * Math.min(1, q * 8) * (1 - q * q);
  }
  const at = n.geo.attributes;
  at.position.needsUpdate = true; at.aColor.needsUpdate = true; at.aTam.needsUpdate = true; at.aAlfa.needsUpdate = true;
  n.mat.uniforms.uEscala.value = renderer.domElement.height * 0.5 * camera.projectionMatrix.elements[5];
}

// Recetas de partículas
function pFuego(e, x, y, z, n, radio, vel, tam){
  const f = e.d.fuego;
  for(let i = 0; i < n; i++){
    soltar(f, x + rnd(-radio, radio), y + rnd(-radio, radio) * 0.4, z + rnd(-radio, radio),
      rnd(-6, 6), rnd(vel * 0.5, vel), rnd(-6, 6), rnd(0.35, 0.8), tam, tam * 0.2, 0xffd45a, 0xc81800, -8, 0.8, 0.9);
  }
}
function pChispas(e, x, y, z, n, vel, color){
  const f = e.d.fuego;
  for(let i = 0; i < n; i++){
    const a = rnd(0, 6.283), v = rnd(vel * 0.35, vel);
    soltar(f, x, y, z, Math.cos(a) * v, rnd(vel * 0.3, vel * 1.1), Math.sin(a) * v,
      rnd(0.45, 1.0), rnd(2.5, 4.5), 1, color || 0xfff0a0, 0xff3a00, 130, 0.5, 1);
  }
}
function pHumo(e, x, y, z, n, radio, tam, color, alfa){
  const h = e.d.humo;
  for(let i = 0; i < n; i++){
    soltar(h, x + rnd(-radio, radio), y + rnd(0, 3), z + rnd(-radio, radio),
      rnd(-5, 5), rnd(8, 20), rnd(-5, 5), rnd(1.0, 2.0), tam * 0.5, tam * 1.7,
      color || 0x4a302c, 0x1c1414, -3, 0.6, alfa === undefined ? 0.5 : alfa);
  }
}
function pRocas(e, x, z, n, vel){
  const h = e.d.humo;
  for(let i = 0; i < n; i++){
    const a = rnd(0, 6.283), v = rnd(vel * 0.3, vel);
    soltar(h, x, 2, z, Math.cos(a) * v, rnd(vel * 0.6, vel * 1.4), Math.sin(a) * v,
      rnd(0.8, 1.3), rnd(3, 6), 1.5, 0x3a201c, 0x24140f, 190, 0.3, 1);
  }
}

// ---------------------------------------------------------------------
//  6) MODELO FASE 1
// ---------------------------------------------------------------------
function modelarCabeza(mats, padre){
  const g = new THREE.Group();
  padre.add(g);
  const m = new Molde();
  m.add(Ic(7.6, 1), C.piel, [0, 1.5, 0], null, [1, 1.02, 0.95]);       // cráneo
  m.add(Bx(9.4, 5, 6), C.piel, [0, -1.2, 4.2]);                         // cara
  m.add(Co(2.2, 5.4, 4), C.piel3, [0, 0.2, 8.4], [1.95, 0, 0]);         // nariz
  m.add(Bx(6.6, 2, 2.4), C.piel2, [-3.4, 4.1, 6.2], [0, 0.18, -0.42]);  // cejas
  m.add(Bx(6.6, 2, 2.4), C.piel2, [3.4, 4.1, 6.2], [0, -0.18, 0.42]);
  m.add(Bx(3.8, 3, 1.4), C.oscuro, [-3.1, 1.6, 6.9]);                   // cuencas
  m.add(Bx(3.8, 3, 1.4), C.oscuro, [3.1, 1.6, 6.9]);
  for(const s of [-1, 1]){
    m.glow(Ic(1.55), C.ojo, [s * 3.0, 1.5, 7.5], [0, 0, s * 0.45], [1.25, 0.65, 0.7]);
    m.add(Bx(0.55, 1.9, 0.5), C.oscuro, [s * 3.0, 1.5, 8.6]);           // pupila felina
    m.add(Ic(2.6), C.piel3, [s * 4.6, -0.8, 5.0], null, [1, 0.7, 0.9]); // pómulos
    m.add(Co(2.1, 8.5, 4), C.piel, [s * 9.2, 2.2, -0.5], [0, 0, -s * 1.15]); // orejas
    m.add(Co(1.0, 5, 4), C.piel2, [s * 9.0, 2.2, 0.3], [0, 0, -s * 1.15]);
    curva(m, [[s * 3.8, 6.8, 1.5], [s * 8.8, 11, 1], [s * 11.8, 16.4, -1.2], [s * 10.8, 21.6, -2.6], [s * 7.4, 24.6, -1.4]],
      [2.9, 2.35, 1.75, 1.05, 0.15], C.cuerno, C.cuerno2, 6);
    m.add(To(2.8, 0.55), C.oro, [s * 4.6, 7.4, 1.4], [1.3, s * 0.75, 0]);
    m.add(Co(0.75, 2.6, 4), C.hueso, [s * 2.5, -3.6, 7.1], [Math.PI, 0, 0]); // colmillos
  }
  m.add(Co(1.3, 4.5, 4), C.cuerno, [0, 8.6, 4.2], [0.55, 0, 0]);
  m.add(Bx(6.6, 1.1, 1), C.boca, [0, -3.2, 6.9]);
  m.armar(g, mats);

  const mand = new THREE.Group();
  mand.position.set(0, -3.6, 2.6);
  g.add(mand);
  const j = new Molde();
  j.add(Bx(7.6, 2.2, 5.8), C.piel2, [0, -1.2, 2.2]);
  j.add(Bx(5.4, 0.6, 4.6), 0xc2455a, [0, 0.05, 2.4]);
  for(const x of [-2.7, -0.9, 0.9, 2.7]) j.add(Co(0.55, 1.5, 4), C.hueso, [x, 0.55, 4.6]);
  curva(j, [[0, -2, 4.2], [0, -5.2, 5.2], [0, -8, 4.6], [0, -10, 5.8]], [1.9, 1.35, 0.8, 0.1], C.pelo, null, 5);
  j.armar(mand, mats);
  g.userData.mandibula = mand;
  return g;
}

function modelarTridente(mats){
  const g = new THREE.Group();
  const m = new Molde();
  m.add(Cy(0.95, 1.15, 50, 6), C.oscuro, [0, 3, 0]);
  for(const y of [-19, -4, 4, 24]) m.add(Cy(1.7, 1.7, 1.6, 8), C.oro, [0, y, 0]);
  m.add(Co(1.9, 6, 5), C.oro, [0, -25, 0], [Math.PI, 0, 0]);
  m.add(Bx(14, 2.6, 2.4), C.cuerno, [0, 29, 0]);
  m.add(Bx(5, 4.4, 3.2), C.oro, [0, 28.6, 0]);
  m.glow(Ic(1.7), C.ojo, [0, 28.6, 1.5]);
  for(const s of [-1, 0, 1]){
    const alto = s ? 0 : 3;
    curva(m, [[s * 6, 30, 0], [s * 7.2, 35 + alto, 0], [s * 6.2, 40 + alto, 0]], [1.3, 1.1, 0.8], C.cuerno, null, 5);
    m.glow(Co(1.5, 6, 4), C.fuego, [s * 6.2, 43 + alto, 0]);
    m.add(Co(1.2, 3.6, 3), C.cuerno2, [s * 6.2 + (s || 1) * 1.6, 39 + alto, 0], [0, 0, (s || 1) * 2.4]);
  }
  m.armar(g, mats);
  return g;
}

function construirF1(mats){
  const raiz = new THREE.Group();
  const escala = new THREE.Group();
  escala.scale.setScalar(ESC_F1);
  raiz.add(escala);
  const cuerpo = new THREE.Group();
  escala.add(cuerpo);
  const rig = {raiz, escala, cuerpo};

  // --- Pelvis: cinturón, faldón y pelaje ---
  const pelvis = new THREE.Group();
  pelvis.position.y = 30;
  cuerpo.add(pelvis);
  const pv = new Molde();
  pv.add(Cy(7.4, 6.6, 7, 8), C.pelo, [0, -0.5, 0], null, [1.1, 1, 0.82]);
  pv.add(Cy(8.1, 8.1, 2.4, 8), C.oscuro, [0, 2.6, 0], null, [1.1, 1, 0.82]);
  pv.add(Ic(2.9), C.hueso, [0, 2.4, 7], null, [1, 1.05, 0.6]);
  pv.add(Bx(2.6, 1.3, 1), C.hueso, [0, -0.3, 7.4]);
  pv.glow(Ic(0.65), C.fuego, [-1, 2.8, 8.7]);
  pv.glow(Ic(0.65), C.fuego, [1, 2.8, 8.7]);
  for(let i = 0; i < 10; i++){
    const a = i / 10 * 6.283;
    pv.add(Co(2.3, 6.5, 4), C.pelo, [Math.sin(a) * 8, -3.6, Math.cos(a) * 5.8], [Math.PI - Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3]);
  }
  pv.armar(pelvis, mats);
  const faldon = z => {
    const f = new THREE.Group();
    f.position.set(0, 1, z);
    pelvis.add(f);
    new Molde().add(Bx(6.4, 10, 0.9), C.piel2, [0, -5, 0])
      .add(Bx(7, 1.1, 1.1), C.oro, [0, -9.4, 0])
      .add(Co(3.3, 4.6, 4), C.piel2, [0, -12, 0], [Math.PI, 0.78, 0], [1, 1, 0.2])
      .armar(f, mats);
    return f;
  };
  rig.faldonF = faldon(7);
  rig.faldonB = faldon(-6.6);

  // --- Torso ---
  const torso = new THREE.Group();
  torso.position.y = 3;
  pelvis.add(torso);
  const tb = new Molde();
  tb.add(Cy(7.6, 6.4, 10, 8), C.piel, [0, 4.6, 0], null, [1.02, 1, 0.76]);
  for(let i = 0; i < 3; i++) for(const s of [-1, 1])
    tb.add(Bx(3.5, 2.4, 1.6), C.piel3, [s * 2.05, 1.6 + i * 2.9, 5.1 + i * 0.25]);
  tb.armar(torso, mats);

  const pecho = new THREE.Group();
  pecho.position.y = 9.5;
  torso.add(pecho);
  const pc = new Molde();
  pc.add(Cy(11.6, 7.8, 13, 8), C.piel, [0, 5.4, 0], null, [1.05, 1, 0.7]);
  for(const s of [-1, 1]){
    pc.add(Ic(5.6), C.piel3, [s * 4.8, 7.4, 5.2], [0, s * 0.25, s * 0.18], [1.05, 0.72, 0.52]);
    pc.add(Ic(4.6), C.piel, [s * 6.6, 12, -0.8], null, [1.25, 0.75, 1]);       // trapecios
    pc.add(Ic(4), C.piel2, [s * 5, 6, -6.2], null, [1.1, 1.3, 0.5]);           // omóplatos
    for(let i = 0; i < 3; i++) pc.add(Bx(2.6, 1.1, 5.6), C.piel2, [s * 8.5 - s * i * 0.55, 3.6 - i * 2.2, 1.4], [0, s * 0.3, s * 0.35]);
  }
  pc.glow(Ic(1.9), C.fuego, [0, 6.4, 7.8], null, [0.8, 1.35, 0.6]);           // corazón ígneo
  pc.add(To(2.6, 0.6, 5, 8), C.oro, [0, 6.4, 7.6], null, [0.85, 1.3, 1]);
  for(let i = 0; i < 4; i++) pc.add(Co(1.2, 4.6 - i * 0.5, 4), C.cuerno, [0, 11 - i * 3.6, -8], [-2.0, 0, 0]);
  pc.add(Cy(3.7, 4.8, 6, 7), C.piel, [0, 13.4, 0.8]);
  pc.add(To(4.5, 0.9, 5, 10), C.oro, [0, 12.6, 0.8], [Math.PI / 2, 0, 0]);
  pc.armar(pecho, mats);

  const cabeza = modelarCabeza(mats, pecho);
  cabeza.position.set(0, 19.5, 1.8);

  // --- Brazos (IK) ---
  const brazo = lado => {
    const hombro = new THREE.Vector3(lado * 12.4, 9.4, 0);
    const hm = new Molde();
    hm.add(Ic(4.9), C.piel2, [0, 0, 0]);
    hm.add(Ic(4.4), C.cuerno, [lado * 1, 2.2, 0], null, [1.2, 0.6, 1.15]);
    hm.add(Co(1.3, 6, 4), C.hueso, [lado * 2.6, 5.6, 0], [0, 0, -lado * 0.5]);
    hm.armar(pecho, mats).position.copy(hombro);
    const sup = segmento(mats, pecho, 2.5, 3.1, C.piel, m => m.add(Ic(3.6), C.piel3, [0, -0.05, 0.6], null, [1, 0.11, 1]));
    const inf = segmento(mats, pecho, 2.2, 3.0, C.piel, m => {
      m.add(Cy(2.75, 3.0, 0.36, 7), C.oro, [0, 0.24, 0]);
      m.add(Cy(3.0, 3.05, 0.07, 7), C.cuerno, [0, 0.24, 0]);
    });
    const codo = new Molde().add(Ic(2.7), C.piel2).add(Co(1.1, 5, 4), C.cuerno, [0, 0, -3.4], [-Math.PI / 2, 0, 0]).armar(pecho, mats);
    const mano = new THREE.Group();
    pecho.add(mano);
    const mm = new Molde();
    mm.add(Ic(3.3), C.piel2, [0, 0, 0], null, [1, 1.05, 0.9]);
    for(let i = -1; i <= 1; i++){
      mm.add(Bx(1.5, 1.8, 3.6), C.piel, [i * 1.8, -1.6, 2.2], [0.35, 0, 0]);
      mm.add(Co(0.7, 2.8, 4), C.cuerno, [i * 1.8, -2.9, 4.6], [2.1, 0, 0]);
    }
    mm.add(Bx(1.6, 3.2, 1.8), C.piel, [-lado * 3, 0.2, 1.8], [0, 0, lado * 0.4]);
    mm.armar(mano, mats);
    return {hombro, sup, inf, codo, mano, meta: new THREE.Vector3(lado * 16, -8, 4), pos: new THREE.Vector3(lado * 16, -8, 4),
            polo: new THREE.Vector3(lado, -0.2, -0.8), med: new THREE.Vector3(), fin: new THREE.Vector3()};
  };
  rig.brazoT = brazo(1);   // brazo del tridente
  rig.brazoL = brazo(-1);  // brazo libre
  rig.tridente = modelarTridente(mats);
  pecho.add(rig.tridente);
  rig.dirT = new THREE.Vector3(0.06, 1, 0.08).normalize();
  rig.metaDirT = rig.dirT.clone();

  // Llama en la mano libre (solo al provocar)
  rig.llama = new Molde().glow(Co(2.4, 7, 5), C.fuego, [0, 3.5, 0]).glow(Co(1.4, 4.6, 5), C.ojo, [0, 2.6, 0.6]).armar(rig.brazoL.mano, mats);

  // --- Alas ---
  rig.alaI = crearAla(mats, pecho, -1, 1);
  rig.alaD = crearAla(mats, pecho, 1, 1);
  rig.alaI.grupo.position.set(-5, 8, -6.4);
  rig.alaD.grupo.position.set(5, 8, -6.4);

  // --- Patas de cabra (IK, espacio del cuerpo) ---
  const pata = lado => {
    const muslo = segmento(mats, cuerpo, 2.6, 4.2, C.pelo, m => {
      for(let i = 0; i < 5; i++){
        const a = i / 5 * 6.283;
        m.add(Co(1.8, 0.38, 4), C.pelo, [Math.sin(a) * 3.2, -0.08, Math.cos(a) * 3.2], [Math.PI, 0, 0]);
      }
    });
    const tibia = segmento(mats, cuerpo, 1.9, 2.8, C.pelo);
    const cana = segmento(mats, cuerpo, 1.7, 2.1, C.piel2);
    const rodilla = new Molde().add(Ic(3.0), C.pelo).add(Co(1.2, 4, 4), C.cuerno, [0, 0, 3.4], [Math.PI / 2, 0, 0]).armar(cuerpo, mats);
    const corvejon = new Molde().add(Ic(2.2), C.piel2).add(Co(1.6, 5, 4), C.pelo, [0, -0.5, -2.8], [-2.2, 0, 0]).armar(cuerpo, mats);
    const pezuna = new THREE.Group();
    cuerpo.add(pezuna);
    const pz = new Molde();
    for(const s of [-1, 1]) pz.add(Cy(1.4, 2.4, 4.4, 5), C.cuerno, [s * 1.45, 2.2, 1.2], [0.1, 0, -s * 0.08], [1, 1, 1.35]);
    pz.add(Cy(2.6, 3.1, 1.8, 7), C.pelo, [0, 4.6, 0]);
    pz.armar(pezuna, mats);
    return {lado, muslo, tibia, cana, rodilla, corvejon, pezuna,
      hip: new THREE.Vector3(), pie: new THREE.Vector3(lado * 8, 0, 2), meta: new THREE.Vector3(),
      med: new THREE.Vector3(), fin: new THREE.Vector3(), polo: new THREE.Vector3(lado * 0.25, 0, 1)};
  };
  rig.pataI = pata(-1);
  rig.pataD = pata(1);

  // --- Cola ---
  rig.cola = [];
  rig.colaP = [new THREE.Vector3()];
  for(let i = 0; i < 9; i++){
    rig.cola.push(segmento(mats, cuerpo, 0.82, 1, i % 2 ? C.piel2 : C.piel));
    rig.colaP.push(new THREE.Vector3());
  }
  rig.punta = new Molde()
    .add(Co(4.2, 8.5, 4), C.cuerno, [0, 4, 0], null, [1, 1, 0.35])
    .add(Co(2, 3, 4), C.cuerno2, [-2.6, 0.2, 0], [0, 0, 2.5], [1, 1, 0.35])
    .add(Co(2, 3, 4), C.cuerno2, [2.6, 0.2, 0], [0, 0, -2.5], [1, 1, 0.35])
    .glow(Ic(1.1), C.fuego, [0, 3, 0.9]).armar(cuerpo, mats);

  Object.assign(rig, {pelvis, torso, pecho, cabeza, mandibula: cabeza.userData.mandibula});
  return rig;
}

// ---------------------------------------------------------------------
//  7) EFECTOS DE SUELO DE LA FASE 1 (pentagrama, portal, fuego)
// ---------------------------------------------------------------------
// Fuego plano. Mezcla normal: la aditiva se vuelve amarilla sobre el pasto.
function matFuego(color, op){
  return new THREE.MeshBasicMaterial({color, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide});
}
function disco(r, lados, mat, y){
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, lados), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  return m;
}

function construirSuelo(){
  const g = new THREE.Group();
  const portal = new THREE.Group();
  portal.add(disco(20, 20, new THREE.MeshBasicMaterial({color: 0x120204}), 0.7));
  const borde = new THREE.Mesh(new THREE.RingGeometry(18, 22, 20), matFuego(0xff5a14, 0.85));
  borde.rotation.x = -Math.PI / 2; borde.position.y = 0.8;
  portal.add(borde);
  const espiral = new THREE.Group();
  for(let i = 0; i < 3; i++){
    const arco = new THREE.Mesh(new THREE.RingGeometry(6 + i * 4, 7.6 + i * 4, 12, 1, i * 2.1, 3.6), matFuego(0xc81400, 0.7));
    arco.rotation.x = -Math.PI / 2; arco.position.y = 0.9 + i * 0.05;
    espiral.add(arco);
  }
  portal.add(espiral);
  g.add(portal);

  const penta = new THREE.Group();
  const matP = matFuego(0xff2a1a, 0.95);
  const circulo = new THREE.Mesh(new THREE.RingGeometry(25, 27.4, 32), matP);
  circulo.rotation.x = -Math.PI / 2; circulo.position.y = 1.0;
  penta.add(circulo);
  const lineas = [], pts = [];
  for(let i = 0; i < 5; i++){
    const a = i * 6.283 / 5;
    pts.push([Math.sin(a) * 25, Math.cos(a) * 25]);
  }
  const orden = [0, 2, 4, 1, 3, 0];
  for(let i = 0; i < 5; i++){
    const a = pts[orden[i]], b = pts[orden[i + 1]];
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    const piv = new THREE.Group();
    piv.position.set(a[0], 1.1, a[1]);
    piv.rotation.y = Math.atan2(dx, dz);
    const bar = new THREE.Mesh(Bx(1.3, 0.3, 1), matP);
    piv.add(bar);
    penta.add(piv);
    lineas.push({bar, len});
  }
  g.add(penta);

  const halo = disco(24, 18, matFuego(0x2a0500, 0.3), 0.55);
  g.add(halo);

  // columna de fuego (dos conos abiertos)
  const columna = new THREE.Group();
  const c1 = new THREE.Mesh(new THREE.CylinderGeometry(12, 19, 70, 10, 1, true), matFuego(0xff3a08, 0.4));
  const c2 = new THREE.Mesh(new THREE.CylinderGeometry(6, 13, 90, 8, 1, true), matFuego(0xffb020, 0.35));
  c1.position.y = 35; c2.position.y = 45;
  columna.add(c1, c2);
  columna.visible = false;
  g.add(columna);

  // manos de fuego que lo arrastran al morir
  const garras = [];
  for(let i = 0; i < 4; i++){
    const piv = new THREE.Group();
    const a = i * 1.571 + 0.785;
    piv.position.set(Math.sin(a) * 15, 0, Math.cos(a) * 15);
    piv.rotation.y = a + Math.PI;
    let padre = piv;
    const seg = [];
    for(let j = 0; j < 4; j++){
      const s = new THREE.Group();
      s.position.y = j ? 9 : 0;
      const m = new THREE.Mesh(Cy(2.4 - j * 0.5, 3 - j * 0.5, 10, 5), matFuego(j > 2 ? 0xffc030 : 0xff3a08, 0.8));
      m.position.y = 5;
      s.add(m);
      padre.add(s);
      padre = s;
      seg.push(s);
    }
    for(let k = -1; k <= 1; k++){
      const d = new THREE.Mesh(Co(1, 6, 4), matFuego(0xffc030, 0.85));
      d.position.set(k * 2, 11, 0); d.rotation.z = -k * 0.45;
      padre.add(d);
    }
    piv.visible = false;
    g.add(piv);
    garras.push({piv, seg});
  }
  return {g, portal, espiral, penta, lineas, halo, columna, garras};
}

// ---------------------------------------------------------------------
//  8) MODELO FASE 2 (GIGANTE)
// ---------------------------------------------------------------------
function construirF2(mats){
  const raiz = new THREE.Group();
  raiz.scale.setScalar(ESC_F2);
  raiz.position.set(F2_X, F2_Y - 300, F2_Z);
  const torso = new THREE.Group();
  raiz.add(torso);

  const t = new Molde();
  t.add(Cy(66, 52, 80, 9), C.piel, [0, 20, 0], null, [1, 1, 0.66]);               // vientre
  t.add(Cy(118, 68, 105, 9), C.piel, [0, 106, 0], null, [1, 1, 0.58]);            // caja torácica
  for(const s of [-1, 1]){
    t.add(Ic(52), C.piel3, [s * 46, 124, 46], [0, s * 0.28, s * 0.16], [1.08, 0.66, 0.5]);
    t.add(Ic(46), C.piel, [s * 56, 156, -4], null, [1.45, 0.66, 0.9]);
    t.add(Ic(40), C.piel2, [s * 118, 126, 2]);                                     // hombros
    t.add(Ic(38), C.cuerno, [s * 124, 147, 0], [0, 0, -s * 0.25], [1.2, 0.56, 1.15]);
    for(let i = 0; i < 3; i++)
      t.add(Co(10 - i, 46 - i * 7, 5), C.hueso, [s * (112 + i * 20), 178 - i * 11, -2], [0, 0, -s * (0.2 + i * 0.3)]);
    for(let i = 0; i < 3; i++)
      t.add(Bx(30, 7, 34), C.piel2, [s * (62 - i * 6), 82 - i * 19, 22], [0, s * 0.45, s * 0.38]);
    for(let i = 0; i < 3; i++)
      t.add(Ic(15), C.piel3, [s * 17, 68 - i * 26, 35 - i * 2], null, [1.05, 0.72, 0.5]);
    // grietas de lava del pecho
    t.glow(Bx(34, 4, 3), C.lava, [s * 26, 103, 62], [0, s * 0.3, s * 0.55]);
    t.glow(Bx(24, 3, 3), C.fuego, [s * 50, 96, 60], [0, s * 0.45, -s * 0.4]);
  }
  t.glow(Ic(17), C.fuego, [0, 103, 62], null, [0.82, 1.25, 0.45]);
  t.glow(Ic(9), C.ojo, [0, 103, 69], null, [0.82, 1.25, 0.45]);
  t.add(To(22, 4.5, 5, 10), C.oro, [0, 103, 64], null, [0.86, 1.28, 1]);
  t.add(Cy(58, 58, 16, 9), C.oscuro, [0, 0, 0], null, [1, 1, 0.72]);              // cinturón
  t.add(Ic(22), C.hueso, [0, 2, 42], null, [1, 1.05, 0.55]);
  t.add(Bx(20, 10, 9), C.hueso, [0, -20, 44]);
  for(const s of [-1, 1]){
    t.glow(Ic(5.5), C.fuego, [s * 8, 5, 53]);
    t.add(Co(5, 26, 4), C.hueso, [s * 24, 18, 42], [0, 0, -s * 0.9]);
  }
  for(let i = 0; i < 12; i++){
    const a = i / 12 * 6.283;
    t.add(Co(15, 46, 4), C.pelo, [Math.sin(a) * 52, -26, Math.cos(a) * 36], [Math.PI, 0, Math.sin(a) * 0.25]);
  }
  t.add(Cy(52, 46, 90, 8), C.pelo, [0, -48, 0], null, [1, 1, 0.68]);
  for(let i = 0; i < 4; i++) t.add(Co(12 - i, 42 - i * 4, 4), C.cuerno, [0, 150 - i * 34, -66 + i * 7], [-1.95, 0, 0]);
  t.add(Cy(27, 40, 40, 8), C.piel, [0, 168, 6]);
  t.add(To(36, 6, 5, 12), C.oro, [0, 160, 6], [Math.PI / 2 + 0.12, 0, 0]);
  t.armar(torso, mats, false);

  // --- Cabeza ---
  const cab = new THREE.Group();
  cab.position.set(0, 206, 16);
  torso.add(cab);
  const h = new Molde();
  h.add(Ic(42, 1), C.piel, [0, 8, 0], null, [1, 1, 0.9]);
  h.add(Bx(52, 28, 34), C.piel, [0, -6, 24]);
  h.add(Co(11, 30, 5), C.piel3, [0, 0, 47], [1.95, 0, 0]);
  for(const s of [-1, 1]){
    h.add(Bx(36, 11, 14), C.piel2, [s * 19, 23, 37], [0, -s * 0.2, s * 0.4]);
    h.add(Bx(22, 16, 8), C.oscuro, [s * 17, 9, 38]);
    h.glow(Ic(8.5), C.ojo, [s * 16.5, 8.5, 42], [0, 0, s * 0.42], [1.3, 0.66, 0.6]);
    h.add(Bx(3, 10, 3), C.oscuro, [s * 16.5, 8.5, 48]);
    h.add(Ic(14), C.piel3, [s * 26, -5, 29], null, [1, 0.7, 0.9]);
    h.add(Co(11, 46, 4), C.piel, [s * 53, 12, -4], [0, 0, -s * 1.15]);
    h.add(Co(5, 27, 4), C.piel2, [s * 52, 12, 1], [0, 0, -s * 1.15]);
    curva(h, [[s * 22, 36, 6], [s * 52, 56, 4], [s * 72, 86, -6], [s * 70, 116, -14], [s * 52, 136, -8], [s * 36, 138, 4]],
      [17, 14.5, 11.5, 8, 4.5, 0.6], C.cuerno, C.cuerno2, 7);
    h.add(To(17, 3.2), C.oro, [s * 28, 40, 6], [1.3, s * 0.75, 0]);
    h.add(Co(4.2, 17, 4), C.hueso, [s * 15, -24, 40], [Math.PI, 0, 0]);
    h.glow(Ic(2.2), C.fuego, [s * 5, -7, 52]);
  }
  for(let i = -1; i <= 1; i++) h.add(Co(6 - Math.abs(i), 26 - Math.abs(i) * 8, 4), C.cuerno, [i * 14, 47 - Math.abs(i) * 4, 24], [0.55, 0, 0]);
  h.add(Bx(40, 7, 5), C.boca, [0, -18, 39]);
  for(let i = -1; i <= 1; i++) h.add(Co(2.6, 8, 4), C.hueso, [i * 7, -20, 42], [Math.PI, 0, 0]);
  h.armar(cab, mats, false);

  const mand = new THREE.Group();
  mand.position.set(0, -20, 12);
  cab.add(mand);
  const j = new Molde();
  j.add(Bx(44, 12, 34), C.piel2, [0, -7, 14]);
  j.glow(Bx(32, 2, 24), C.fuego, [0, -0.6, 14]);
  for(let i = 0; i < 5; i++) j.add(Co(3, 9, 4), C.hueso, [-16 + i * 8, 2, 29]);
  curva(j, [[0, -11, 26], [0, -30, 34], [0, -46, 30], [0, -60, 40]], [12, 8.5, 5, 0.6], C.pelo, null, 5);
  for(const s of [-1, 1]) curva(j, [[s * 15, -11, 24], [s * 22, -26, 28], [s * 21, -40, 34]], [6, 3.6, 0.4], C.pelo, null, 4);
  j.armar(mand, mats, false);

  // aliento de fuego
  const aliento = new THREE.Group();
  aliento.position.set(0, -20, 46);
  const a1 = new THREE.Mesh(new THREE.ConeGeometry(34, 140, 9, 1, true), matFuego(0xff3a08, 0.6));
  const a2 = new THREE.Mesh(new THREE.ConeGeometry(18, 100, 7, 1, true), matFuego(0xffc030, 0.7));
  a1.rotation.x = -Math.PI / 2; a1.position.z = 70;
  a2.rotation.x = -Math.PI / 2; a2.position.z = 50;
  aliento.add(a1, a2);
  aliento.visible = false;
  cab.add(aliento);

  // --- Alas ---
  const alaI = crearAla(mats, torso, -1, 4.3), alaD = crearAla(mats, torso, 1, 4.3);
  alaI.grupo.position.set(-58, 122, -52);
  alaD.grupo.position.set(58, 122, -52);

  // --- Brazos elásticos ---
  const brazo = lado => {
    const sup = segmento(mats, raiz, 21, 27, C.piel, m => m.add(Ic(30), C.piel3, [0, -0.04, 4], null, [1, 0.0095, 1]));
    const inf = segmento(mats, raiz, 27, 20, C.piel, m => {
      m.add(Cy(29, 27, 0.14, 8), C.oscuro, [0, 0.3, 0]);
      m.add(Cy(30, 30, 0.035, 8), C.oro, [0, 0.3, 0]);
      m.glow(Bx(3, 0.34, 3), C.lava, [0, -0.08, 26], [0, 0, 0.14]);
    });
    const codo = new Molde().add(Ic(25), C.piel2).add(Co(9, 40, 4), C.cuerno, [0, 30, 0]).armar(raiz, mats, false);
    const puno = new THREE.Group();
    raiz.add(puno);
    const f = new Molde();     // nudillos hacia +Z
    f.add(Ic(34), C.piel, [0, 0, 6], null, [1.08, 0.9, 1]);
    f.add(Cy(24, 26, 16, 8), C.oscuro, [0, 0, -24], [Math.PI / 2, 0, 0]);
    f.add(To(25, 4, 5, 10), C.oro, [0, 0, -20]);
    for(let i = 0; i < 4; i++){
      const x = -24 + i * 16;
      f.add(Bx(14, 19, 22), C.piel2, [x, 8, 32], [0.3, 0, 0]);
      f.add(Ic(8.5), C.piel3, [x, 17, 36]);
      f.add(Bx(13, 13, 17), C.piel, [x, -10, 34], [-0.25, 0, 0]);
      f.add(Co(4, 15, 4), C.cuerno, [x, -19, 39], [2.5, 0, 0]);
    }
    f.add(Bx(17, 18, 36), C.piel3, [-lado * 31, -10, 24], [0, lado * 0.5, 0]);
    f.add(Co(5, 17, 4), C.cuerno, [-lado * 22, -12, 46], [1.6, 0, lado * 0.5]);
    // eslabones de cadena rota
    for(let i = 0; i < 3; i++) f.add(To(8, 2.4, 4, 8), C.cuerno2, [lado * 27, -16 - i * 11, -20], [0, i % 2 ? 1.57 : 0, 0]);
    f.armar(puno, mats, false);
    const rest = new THREE.Vector3(lado * 172, 46, 96);
    return {lado, sup, inf, codo, puno, rest, pos: rest.clone(), meta: rest.clone(), ini: rest.clone(),
      hombro: new THREE.Vector3(lado * 122, 126, 4), med: new THREE.Vector3(), fin: new THREE.Vector3(),
      polo: new THREE.Vector3(lado, 0.55, -0.35), dir: new THREE.Vector3(0, -0.3, 1).normalize(), est: 1};
  };
  return {raiz, torso, cab, mand, aliento, alaI, alaD, brI: brazo(-1), brD: brazo(1)};
}

// ---------------------------------------------------------------------
//  9) INFIERNO: lava exterior, suelo anaranjado, rocas, burbujas
// ---------------------------------------------------------------------
function texturaRuido(){
  const N = 128, data = new Uint8Array(N * N * 4);
  const capa = celdas => {
    const v = [];
    for(let i = 0; i < celdas * celdas; i++) v.push(Math.random());
    return (x, y) => {
      const fx = x / N * celdas, fy = y / N * celdas, ix = Math.floor(fx), iy = Math.floor(fy);
      const tx = suave(fx - ix), ty = suave(fy - iy);
      const g = (a, b) => v[((b % celdas) * celdas) + (a % celdas)];
      return lerp(lerp(g(ix, iy), g(ix + 1, iy), tx), lerp(g(ix, iy + 1), g(ix + 1, iy + 1), tx), ty);
    };
  };
  const c = [capa(8), capa(16), capa(32), capa(8), capa(16), capa(32)];
  for(let y = 0; y < N; y++) for(let x = 0; x < N; x++){
    const i = (y * N + x) * 4;
    data[i]     = 255 * (c[0](x, y) * 0.6 + c[1](x, y) * 0.28 + c[2](x, y) * 0.12);
    data[i + 1] = 255 * (c[3](x, y) * 0.6 + c[4](x, y) * 0.28 + c[5](x, y) * 0.12);
    data[i + 2] = 255 * c[1](x, y);
    data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

function materialLava(tex){
  return new THREE.ShaderMaterial({
    uniforms: {uRuido: {value: tex}, uT: {value: 0}, uAvance: {value: 0}, uAlfa: {value: 1}},
    vertexShader: [
      'varying vec2 vP;',
      'void main(){',
      '  vec4 w = modelMatrix * vec4(position, 1.0);',
      '  vP = w.xz;',
      '  gl_Position = projectionMatrix * viewMatrix * w;',
      '}'
    ].join('\n'),
    fragmentShader: [
      'uniform sampler2D uRuido; uniform float uT, uAvance, uAlfa;',
      'varying vec2 vP;',
      'void main(){',
      '  vec2 uv = vP / 330.0;',
      '  vec2 flujo = texture2D(uRuido, uv * 0.55 + vec2(uT * 0.008, uT * 0.005)).rg - 0.5;',
      '  float n = texture2D(uRuido, uv + flujo * 0.32 + vec2(-uT * 0.006, uT * 0.011)).r;',
      '  float m = texture2D(uRuido, uv * 2.3 - flujo * 0.22 + vec2(uT * 0.015, -uT * 0.009)).g;',
      // venas: brillan donde el ruido cruza el valor medio
      '  float vena = 1.0 - smoothstep(0.0, 0.082, abs(n - 0.5));',
      '  float charco = smoothstep(0.62, 0.8, m);',
      '  float calor = clamp(max(vena, charco * 0.85) + (m - 0.5) * 0.25, 0.0, 1.0);',
      '  vec3 costra = mix(vec3(0.11, 0.025, 0.02), vec3(0.27, 0.06, 0.03), m);',
      '  vec3 col = mix(costra, vec3(0.86, 0.13, 0.01), smoothstep(0.08, 0.5, calor));',
      '  col = mix(col, vec3(1.0, 0.47, 0.02), smoothstep(0.45, 0.82, calor));',
      '  col = mix(col, vec3(1.0, 0.86, 0.3), smoothstep(0.82, 1.0, calor));',
      '  col *= 0.86 + 0.07 * sin(uT * 2.6 + n * 14.0);',
      // zona más oscura detrás del gigante para que su silueta resalte
      '  col *= 1.0 - 0.5 * (1.0 - smoothstep(60.0, 230.0, length((vP - vec2(' + F2_X.toFixed(1) + ', ' + (F2_Z - 40).toFixed(1) + ')) * vec2(0.8, 1.15))));',
      // brota desde el pie del muro hacia afuera
      '  float d = max(abs(vP.x), abs(vP.y)) - 188.0;',
      '  float frente = uAvance - d + (n - 0.5) * 150.0;',
      '  if(frente < 0.0) discard;',
      '  col = mix(col, vec3(1.0, 0.72, 0.12), 1.0 - smoothstep(0.0, 34.0, frente));',
      '  col += vec3(0.3, 0.07, 0.0) * (1.0 - smoothstep(0.0, 26.0, d));',
      '  gl_FragColor = vec4(col, uAlfa);',
      '}'
    ].join('\n'),
    transparent: true, depthWrite: false
  });
}

function crearInfierno(mats){
  const g = new THREE.Group();
  const tex = texturaRuido();
  const lavaMat = materialLava(tex);
  const L = 1400, B = 188;
  for(const [x, z, w, d] of [[0, -(B + L) / 2, L * 2, L - B], [0, (B + L) / 2, L * 2, L - B],
                              [-(B + L) / 2, 0, L - B, B * 2], [(B + L) / 2, 0, L - B, B * 2]]){
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), lavaMat);
    p.rotation.x = -Math.PI / 2;
    p.position.set(x, 0.3, z);
    p.renderOrder = 1;
    g.add(p);
  }

  // suelo de la arena: anaranjado suave con leve variación
  const sg = new THREE.PlaneGeometry(A * 2, A * 2, 12, 12).toNonIndexed();
  const n = sg.attributes.position.count, cols = new Float32Array(n * 3), base = new THREE.Color(SUELO_COLOR);
  for(let i = 0; i < n; i += 3){
    const k = rnd(0.975, 1.02);
    for(let j = 0; j < 3; j++) cols.set([base.r * k, base.g * k, base.b * k], (i + j) * 3);
  }
  sg.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const sueloMat = new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.95, metalness: 0,
    transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2});
  const suelo = new THREE.Mesh(sg, sueloMat);
  suelo.rotation.x = -Math.PI / 2;
  suelo.position.y = 0.35;
  suelo.receiveShadow = true;
  suelo.renderOrder = 1;
  g.add(suelo);

  // rocas de basalto que emergen de la lava
  const rocas = [];
  const sitios = [[-222, -150, 1.2], [226, -175, 1.35], [-236, 20, 0.85], [238, 70, 0.9], [-215, 190, 0.8],
    [180, 232, 0.7], [-70, 250, 0.6], [95, 300, 0.75], [-290, -300, 1.7], [300, -320, 1.6],
    [-250, -430, 2.1], [262, -450, 1.9], [-225, 330, 1.0], [240, 370, 1.1]];
  for(const [x, z, k] of sitios){
    const m = new Molde();
    for(let i = 0; i < 3; i++){
      const a = i * 2.1 + rnd(-0.3, 0.3), r = i ? 17 : 0, alto = (i ? rnd(24, 36) : rnd(46, 62));
      m.add(Cy(3, 14 - i * 2, alto, 5), i % 2 ? 0x2b1c1c : 0x392423, [Math.cos(a) * r, alto / 2, Math.sin(a) * r], [rnd(-0.18, 0.18), a, rnd(-0.18, 0.18)]);
    }
    m.add(Ic(18), 0x241616, [0, 2, 0], null, [1.3, 0.4, 1.2]);
    m.glow(Ic(19), C.fuego, [0, 0.5, 0], [0, 0.5, 0], [1.45, 0.12, 1.35]);
    m.glow(Bx(2.4, 24, 2.4), C.lava, [3, 14, 9], [-0.2, 0, 0.16]);
    const roca = m.armar(g, mats, false);
    roca.position.set(x, -90 * k, z);
    roca.scale.setScalar(k);
    rocas.push({obj: roca, k, retraso: rnd(0, 0.7)});
  }

  // burbujas de lava
  const burbujas = [];
  const bg = new THREE.SphereGeometry(1, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2);
  const bm = new THREE.MeshBasicMaterial({color: 0xff8a14, transparent: true, opacity: 0.95});
  for(let i = 0; i < 12; i++){
    const m = new THREE.Mesh(bg, bm);
    m.renderOrder = 2;
    m.visible = false;
    g.add(m);
    burbujas.push({obj: m, t: rnd(0, 1.5), vida: 1, r: 8, activa: false});
  }

  // charco donde sale el gigante
  const charco = new THREE.Group();
  const c1 = disco(150, 22, matFuego(0xff6a00, 0.5), 0.9);
  const c2 = new THREE.Mesh(new THREE.RingGeometry(112, 134, 26), matFuego(0xffc030, 0.55));
  c2.rotation.x = -Math.PI / 2; c2.position.y = 1.2;
  charco.add(c1, c2);
  charco.position.set(F2_X, 0, F2_Z);
  charco.scale.set(1, 1, 0.6);
  g.add(charco);

  // aviso de golpe
  const aviso = new THREE.Group();
  const sombra = disco(36, 22, new THREE.MeshBasicMaterial({color: 0x3a0000, transparent: true, opacity: 0.4, depthWrite: false}), 0.9);
  const marco = new THREE.Mesh(new THREE.RingGeometry(34, 38, 30), matFuego(0xff2a10, 0.95));
  const cierre = new THREE.Mesh(new THREE.RingGeometry(36, 39, 30), matFuego(0xffd040, 0.9));
  marco.rotation.x = cierre.rotation.x = -Math.PI / 2;
  marco.position.y = 1.1; cierre.position.y = 1.2;
  sombra.renderOrder = 2; marco.renderOrder = cierre.renderOrder = 3;
  aviso.add(sombra, marco, cierre);
  aviso.visible = false;
  g.add(aviso);

  scene.add(g);
  return {g, tex, lavaMat, sueloMat, rocas, burbujas, charco, aviso, sombra, cierre};
}

// Tinte de luces del mapa (se restaura solo)
let luces = null, usosLuz = 0;
function tomarLuces(){
  if(usosLuz++ > 0 && luces) return;
  const hemi = scene.children.find(o => o.isHemisphereLight) || null;
  luces = {hemi, sol: sun.color.clone(), solI: sun.intensity, cielo: hemi && hemi.color.clone(),
    piso: hemi && hemi.groundColor.clone(), fondo: scene.background && scene.background.isColor ? scene.background.clone() : null};
}
const tinte = {};
function tintar(k){
  if(!luces) return;
  if(!tinte.a) Object.assign(tinte, {a: new THREE.Color(0xffc49a), b: new THREE.Color(0xffd2b4), c: new THREE.Color(0x8a3a28), d: new THREE.Color(0x3a130e)});
  sun.color.copy(luces.sol).lerp(tinte.a, k);
  sun.intensity = lerp(luces.solI, luces.solI * 0.9, k);
  if(luces.hemi){ luces.hemi.color.copy(luces.cielo).lerp(tinte.b, k); luces.hemi.groundColor.copy(luces.piso).lerp(tinte.c, k); }
  if(luces.fondo) scene.background.copy(luces.fondo).lerp(tinte.d, k);
}
function soltarLuces(){
  if(!luces) return;
  if(--usosLuz > 0) return;
  tintar(0);
  luces = null; usosLuz = 0;
}

// k: 0 nada … 1 infierno completo
function actualizarInfierno(e, dt, k){
  const inf = e.d.inf;
  if(!inf) return;
  e.d.tInf += dt;
  const t = e.d.tInf;
  inf.lavaMat.uniforms.uT.value = t;
  inf.lavaMat.uniforms.uAvance.value = k * 1350;
  inf.lavaMat.uniforms.uAlfa.value = sat(k * 4);
  inf.sueloMat.opacity = SUELO_OPACIDAD * sat(k * 1.4);
  tintar(k);
  for(const r of inf.rocas){
    const p = sat(k * 1.9 - r.retraso);
    r.obj.position.y = lerp(-90 * r.k, -2, suave(p)) + Math.sin(t * 1.3 + r.retraso * 9) * 1.2 * p;
  }
  inf.charco.scale.setScalar(Math.max(0.01, k * (1 + Math.sin(t * 5) * 0.035)));
  inf.charco.scale.z *= 0.6;

  for(const b of inf.burbujas){
    b.t -= dt;
    if(b.t <= 0){
      if(b.activa){
        b.activa = false; b.obj.visible = false; b.t = rnd(0.1, 0.8);
        const p = b.obj.position;
        for(let i = 0; i < 6; i++) soltar(e.d.fuego, p.x, 3, p.z, rnd(-26, 26), rnd(30, 75), rnd(-26, 26), rnd(0.5, 1), rnd(5, 9), 2, 0xffd040, 0xd01800, 130, 0.2, 1);
      } else if(k > 0.6){
        b.activa = true; b.vida = b.t = rnd(0.7, 1.5); b.r = rnd(7, 17);
        const lado = Math.floor(rnd(0, 4));
        const lejos = rnd(206, 265), largo = rnd(-200, 200);
        if(lado === 0) b.obj.position.set(-lejos, 0.4, largo);
        else if(lado === 1) b.obj.position.set(lejos, 0.4, largo);
        else if(lado === 2) b.obj.position.set(largo, 0.4, lejos + rnd(0, 150));
        else b.obj.position.set((largo < 0 ? -1 : 1) * rnd(150, 270), 0.4, -lejos);
        b.obj.visible = true;
      } else b.t = 0.2;
    }
    if(b.activa){
      const q = 1 - b.t / b.vida;
      b.obj.scale.set(b.r * sale(q), Math.max(0.1, b.r * 0.75 * entra(q)), b.r * sale(q));
    }
  }

  // humo tenue dentro de la arena y brasas fuera
  e.d.acHumo += dt * HUMO_SUELO_POR_S * k;
  while(e.d.acHumo >= 1){
    e.d.acHumo -= 1;
    const x = rnd(-160, 160), z = rnd(-160, 160);
    soltar(e.d.humo, x, 1, z, rnd(-3, 3), rnd(7, 15), rnd(-3, 3), rnd(1.8, 3.2), 8, rnd(26, 40), 0xa89088, 0x6a5a56, -1, 0.3, 0.45);
  }
  e.d.acBrasa += dt * 34 * k;
  while(e.d.acBrasa >= 1){
    e.d.acBrasa -= 1;
    const s = Math.random() < 0.5 ? -1 : 1;
    const lateral = Math.random() < 0.55;
    const x = lateral ? s * rnd(192, 270) : rnd(-260, 260);
    const z = lateral ? rnd(-330, 330) : s * rnd(192, 390);
    soltar(e.d.fuego, x, 1, z, rnd(-5, 5), rnd(14, 42), rnd(-5, 5), rnd(1.2, 2.6), rnd(3, 6.5), 1, 0xffc040, 0xd02000, -3, 0.15, 0.95);
  }
}

function soltarGeos(obj){
  const hechos = new Set();
  obj.traverse(o => {
    if(o.geometry && !hechos.has(o.geometry)){ hechos.add(o.geometry); o.geometry.dispose(); }
    const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for(const m of ms) if(!hechos.has(m)){ hechos.add(m); m.dispose(); }
  });
}

function limpiarInfierno(e){
  const d = e.d;
  if(!d) return;
  if(d.f2){ scene.remove(d.f2.raiz); soltarGeos(d.f2.raiz); d.f2 = null; }
  if(d.inf){
    scene.remove(d.inf.g);
    soltarGeos(d.inf.g);
    d.inf.tex.dispose();
    d.inf = null;
    soltarLuces();
  }
}

// ---------------------------------------------------------------------
//  10) FASE 1: POSE Y ANIMACIÓN
// ---------------------------------------------------------------------
// Pose base que cada estado modifica
function poseNueva(){
  return {pelvisY: 30, avance: 0, lado: 0, subir: 0, cuerpoY: 0, cuerpoX: 0, giro: 0,
    torsoX: 0.06, torsoY: 0, torsoZ: 0, cabX: 0, cabY: 0, cabZ: 0, boca: 0.08,
    alas: 0.6, aleteo: 0.15, estiraY: 1,
    tx: 17, ty: -4, tz: 8, dx: 0.1, dy: 1, dz: 0.06,
    lx: -17, ly: -9, lz: 5, llama: 0, k: 12, pasos: 0, rodillas: 0};
}

function aplicarPose(e, P, dt){
  const d = e.d, r = d.rig, a = d.act, t = temporales();
  // suavizado de todos los valores (nunca hay saltos entre poses)
  const k = damp(P.k, dt);
  for(const n in a) if(n !== 'k' && n !== 'pasos') a[n] += (P[n] - a[n]) * k;

  r.cuerpo.position.set(a.lado, a.cuerpoY + a.subir, a.avance);
  r.cuerpo.rotation.set(a.cuerpoX, a.giro, 0);
  r.cuerpo.scale.set(1 / Math.sqrt(a.estiraY), a.estiraY, 1 / Math.sqrt(a.estiraY));

  const andar = d.andar;
  const paso = d.paso;
  const bote = Math.abs(Math.sin(paso * Math.PI * 2)) * 2.2 * andar;
  r.pelvis.position.set(Math.sin(paso * Math.PI * 2) * 1.6 * andar, a.pelvisY + bote - 1.2 * andar, 0);
  r.pelvis.rotation.y = Math.sin(paso * Math.PI * 2) * 0.16 * andar;
  r.torso.rotation.set(a.torsoX + andar * 0.1, a.torsoY - Math.sin(paso * Math.PI * 2) * 0.3 * andar, a.torsoZ);
  const resp = Math.sin(e.t * 2.6);
  r.pecho.scale.set(1 + resp * 0.018, 1 + resp * 0.012, 1 + resp * 0.03);
  r.cabeza.rotation.set(a.cabX - andar * 0.08, a.cabY, a.cabZ);
  r.mandibula.rotation.x = Math.max(0, a.boca);

  // golpe recibido: sacudida
  const dol = d.dolor;
  if(dol > 0){
    r.torso.rotation.x -= Math.sin(dol * 14) * 0.2 * dol * 3;
    r.cabeza.rotation.z += Math.sin(dol * 40) * dol;
    r.cuerpo.position.x += Math.sin(dol * 60) * dol * 5;
  }

  // patas: pie plantado mientras apoya
  const vLocal = SPD_F1 / ESC_F1;
  const zancada = vLocal * 0.5 / d.cadencia;
  for(const p of [r.pataI, r.pataD]){
    const fase = (paso + (p.lado > 0 ? 0.5 : 0)) % 1;
    let pz, py = 0;
    if(fase < 0.5) pz = zancada * (0.5 - fase / 0.5);
    else {
      const q = (fase - 0.5) / 0.5;
      pz = zancada * (-0.5 + suave(q));
      py = Math.sin(q * Math.PI) * 9;
    }
    p.meta.set(p.lado * (8 + a.rodillas * 2), py * andar, lerp(2 + p.lado * 1.5, pz, andar) - a.rodillas * 6);
    if(andar > 0.6) p.pie.copy(p.meta);                 // al andar, sin retraso
    else p.pie.lerp(p.meta, damp(14, dt));
    p.hip.set(r.pelvis.position.x + p.lado * 6.4 * Math.cos(r.pelvis.rotation.y), r.pelvis.position.y - 1.5,
              -p.lado * 6.4 * Math.sin(r.pelvis.rotation.y));
    t.d.set(p.pie.x, p.pie.y + 9.5, p.pie.z - 5 - a.rodillas * 5);       // corvejón
    ik(p.hip, t.d, 13.5, 13.5, p.polo, p.med, p.fin);
    hueso(p.muslo, p.hip, p.med, 1);
    hueso(p.tibia, p.med, p.fin, 1);
    t.c.set(p.pie.x, p.pie.y + 4.2, p.pie.z);
    hueso(p.cana, p.fin, t.c, 1);
    p.rodilla.position.copy(p.med);
    p.corvejon.position.copy(p.fin);
    p.pezuna.position.copy(p.pie);
  }

  // brazos
  const br = [r.brazoT, r.brazoL];
  br[0].meta.set(a.tx, a.ty, a.tz);
  br[1].meta.set(a.lx, a.ly + Math.sin(paso * Math.PI * 2) * 2 * andar, a.lz + Math.sin(paso * Math.PI * 2) * 8 * andar);
  for(const b of br){
    ik(b.hombro, b.meta, 11.5, 11.5, b.polo, b.med, b.fin);
    hueso(b.sup, b.hombro, b.med, 1);
    hueso(b.inf, b.med, b.fin, 1);
    b.codo.position.copy(b.med);
    b.mano.position.copy(b.fin);
  }
  r.tridente.position.copy(r.brazoT.fin);
  r.metaDirT.set(a.dx, a.dy, a.dz);
  if(r.metaDirT.lengthSq() < 1e-4) r.metaDirT.set(0, 1, 0);
  r.dirT.copy(r.metaDirT).normalize();
  r.tridente.quaternion.setFromUnitVectors(t.up, r.dirT);
  r.llama.visible = a.llama > 0.05;
  r.llama.scale.set(a.llama, a.llama * (1 + Math.sin(e.t * 23) * 0.2), a.llama);

  // alas
  const flap = a.aleteo + Math.sin(e.t * (3.2 + andar * 5)) * (0.12 + andar * 0.18);
  moverAla(r.alaI, sat(a.alas), flap);
  moverAla(r.alaD, sat(a.alas), flap);

  // faldones y cola (movimiento secundario)
  r.faldonF.rotation.x = -andar * 0.3 + Math.sin(paso * Math.PI * 4) * 0.25 * andar - a.avance * 0.01;
  r.faldonB.rotation.x = andar * 0.55 + Math.sin(paso * Math.PI * 4 + 1) * 0.2 * andar;
  const P0 = r.colaP[0];
  P0.set(r.pelvis.position.x, r.pelvis.position.y - 1, -5.5);
  for(let i = 1; i <= 9; i++){
    const onda = Math.sin(e.t * (3 + andar * 4) - i * 0.62);
    const yaw = onda * (0.18 + i * 0.065) - d.colaGiro * i * 0.11;
    const pit = -0.95 + i * 0.22 + Math.sin(e.t * 2.1 - i * 0.5) * 0.1;
    const len = 5.2 - i * 0.18;
    t.c.set(Math.sin(yaw) * Math.cos(pit), Math.sin(pit), -Math.cos(yaw) * Math.cos(pit));
    const p = r.colaP[i];
    p.copy(r.colaP[i - 1]).addScaledVector(t.c, len);
    if(p.y < 2) p.y = 2;
    hueso(r.cola[i - 1], r.colaP[i - 1], p, 2.9 - i * 0.23);
  }
  t.c.subVectors(r.colaP[9], r.colaP[8]).normalize();
  r.punta.position.copy(r.colaP[9]);
  r.punta.quaternion.setFromUnitVectors(t.up, t.c);
}

// Posición del tridente (punta) en el mundo
function puntaTridente(e, out){
  return aMundo(e.d.rig.tridente, out.set(0, 44, 0));
}

// Si está junto a un muro, retrae el dibujo para que tridente, alas y
// cola no crucen la arena (no cambia su posición de juego).
function contenerEnArena(e){
  const r = e.d.rig, v = temporales().d;
  r.raiz.position.set(0, 0, 0);
  if(Math.max(Math.abs(e.x), Math.abs(e.z)) < A - 80) return;
  let mx = 0, mz = 0;
  const medir = (obj, x, y, z) => {
    aMundo(obj, v.set(x, y, z));
    const sx = v.x > A - 1 ? v.x - (A - 1) : v.x < 1 - A ? v.x + (A - 1) : 0;
    const sz = v.z > A - 1 ? v.z - (A - 1) : v.z < 1 - A ? v.z + (A - 1) : 0;
    if(Math.abs(sx) > Math.abs(mx)) mx = sx;
    if(Math.abs(sz) > Math.abs(mz)) mz = sz;
  };
  for(const x of [-8, 0, 8]) medir(r.tridente, x, 47, 0);
  medir(r.tridente, 0, -28, 0);
  for(const w of [r.alaI, r.alaD]) for(let i = 2; i <= 5; i++) medir(w.grupo, w.pts[i].x, w.pts[i].y, w.pts[i].z);
  medir(r.punta, 0, 8, 0);
  medir(r.cabeza, -12, 20, 0);
  medir(r.cabeza, 12, 20, 0);
  const c = Math.cos(e.rot), sn = Math.sin(e.rot);
  r.raiz.position.set(-(c * mx - sn * mz), 0, -(sn * mx + c * mz));
}

// ---- Ataques de fase 1 --------------------------------------------
function poseAtaque(P, tipo, t){
  const prep = suave(tramo(t, 0, 0.34)), golpe = entra(tramo(t, 0.34, 0.5)), rec = suave(tramo(t, 0.68, F1_DURACION));
  const mz = (base, pre, hit) => lerp(lerp(lerp(base, pre, prep), hit, golpe), base, rec);
  P.k = 26;
  P.alas = mz(0.6, 1, 0.75);
  P.aleteo = mz(0.15, -0.3, 0.65);
  P.boca = mz(0.08, 0.2, 0.75);
  if(tipo === 0){            // ESTOCADA ÍGNEA
    P.tx = mz(17, 16, 7); P.ty = mz(-4, 3, 4); P.tz = mz(8, -8, 24);
    P.dx = mz(0.1, -0.05, -0.02); P.dy = mz(1, 0.12, 0.02); P.dz = mz(0.06, 1, 1);
    P.avance = mz(0, -7, 20); P.torsoY = mz(0, 0.55, -0.45); P.torsoX = mz(0.06, -0.12, 0.45);
    P.pelvisY = mz(30, 26, 25); P.lx = mz(-17, -8, -22); P.ly = mz(-9, 4, -4); P.lz = mz(5, 18, -10);
    P.cabX = mz(0, 0.1, -0.3); P.estiraY = mz(1, 0.92, 1.03);
  } else if(tipo === 1){     // BARRIDO DE FUEGO
    P.tx = mz(17, 23, -10); P.ty = mz(-4, 7, -1); P.tz = mz(8, -6, 17);
    P.dx = mz(0.1, 1, -0.9); P.dy = mz(1, 0.35, 0.05); P.dz = mz(0.06, -0.5, 0.45);
    P.torsoY = mz(0, 0.95, -0.95); P.torsoZ = mz(0, -0.15, 0.2); P.giro = mz(0, 0.35, -0.35);
    P.avance = mz(0, -3, 9); P.pelvisY = mz(30, 27, 26);
    P.lx = mz(-17, -20, -24); P.ly = mz(-9, 6, 2); P.lz = mz(5, 10, -6); P.cabY = mz(0, -0.6, 0.5);
  } else {                   // CLAVADA CON ERUPCIÓN
    P.tx = mz(17, 9, 9); P.ty = mz(-4, 27, -6); P.tz = mz(8, 1, 21);
    P.dx = mz(0.1, 0, 0); P.dy = mz(1, 1, -0.7); P.dz = mz(0.06, -0.3, 0.7);
    P.subir = mz(0, 15, 0); P.avance = mz(0, -2, 12); P.pelvisY = mz(30, 31, 21);
    P.torsoX = mz(0.06, -0.35, 0.6); P.lx = mz(-17, -13, -20); P.ly = mz(-9, 22, -2); P.lz = mz(5, 3, 14);
    P.cabX = mz(0, -0.35, 0.3); P.estiraY = mz(1, 1.1, 0.86);
  }
}

// Proyectil/onda desde el tridente hasta el Coloso (visual)
function lanzarAtaque(e, tipo){
  const t = temporales();
  puntaTridente(e, t.a);
  const x0 = t.a.x, y0 = Math.max(8, t.a.y), z0 = t.a.z;
  const x1 = npc.x, z1 = npc.z;
  const vida = F1_IMPACTO - 0.42;
  const ang = Math.atan2(x1 - x0, z1 - z0);
  const g = new THREE.Group();
  if(tipo === 0){
    const a = new THREE.Mesh(Co(5, 24, 7), matFuego(0xff4a08, 0.95));
    const b = new THREE.Mesh(Co(2.4, 18, 6), matFuego(0xfff0a0, 1));
    a.rotation.x = b.rotation.x = Math.PI / 2;
    g.add(a, b);
    g.rotation.y = ang;
    addFx(g, vida, (o, p) => {
      o.position.set(lerp(x0, x1, p), lerp(y0, 45, p), lerp(z0, z1, p));
      pFuegoFx(e, o.position, 2, 3, 11);
    });
  } else if(tipo === 1){
    const a = new THREE.Mesh(new THREE.TorusGeometry(20, 3.4, 4, 14, 2.3), matFuego(0xff5a10, 0.9));
    const b = new THREE.Mesh(new THREE.TorusGeometry(20, 1.4, 4, 14, 2.3), matFuego(0xfff0a0, 1));
    a.rotation.set(Math.PI / 2, 0, (Math.PI - 2.3) / 2); b.rotation.copy(a.rotation);
    g.add(a, b);
    g.rotation.y = ang;
    addFx(g, vida, (o, p) => {
      o.position.set(lerp(x0, x1, p * 0.85), 26, lerp(z0, z1, p * 0.85));
      o.scale.setScalar(0.6 + p * 0.9);
      pFuegoFx(e, o.position, 2, 16, 8);
    });
  } else {
    let hechos = 0;
    addFx(g, vida, (o, p) => {
      while(hechos < Math.ceil(p * 5)){
        hechos++;
        const q = hechos / 5, x = lerp(x0, x1, q), z = lerp(z0, z1, q);
        columnaFuego(x, z, 6 + q * 6, 22 + q * 34);
        if(e.d){ pRocas(e, x, z, 3, 40); pHumo(e, x, 2, z, 1, 3, 14); }
      }
    });
  }
}
function pFuegoFx(e, p, n, radio, tam){ if(e.d && e.d.fuego) pFuego(e, p.x, p.y, p.z, n, radio, 14, tam); }

function columnaFuego(x, z, r, alto){
  const g = new THREE.Group();
  const a = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 7, 1, true), matFuego(0xff4a08, 0.9));
  const b = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.75, 6, 1, true), matFuego(0xffe060, 0.95));
  a.position.y = 0.5; b.position.y = 0.375;
  g.add(a, b);
  g.position.set(x, 0, z);
  g.scale.set(0.1, 0.1, 0.1);
  addFx(g, 0.42, (o, p) => {
    const s = p < 0.3 ? rebote(p / 0.3) : 1 - (p - 0.3) / 0.7;
    o.scale.set(r * (0.6 + p * 0.5), Math.max(0.1, alto * s), r * (0.6 + p * 0.5));
    a.material.opacity = 0.9 * (1 - p); b.material.opacity = 0.95 * (1 - p);
  });
}

function impactoF1(e, tipo){
  const x = npc.x, z = npc.z;
  estallido(x, 40, z, 34, 0xff5a1a, 0.3);
  anillo(x, z, tipo === 2 ? 52 : 34, 0xff5a1a);
  if(tipo === 2){ columnaFuego(x, z, 18, 82); anillo(x, z, 70, 0xffd060); }
  pChispas(e, x, 42, z, 18, 80);
  pFuego(e, x, 34, z, 12, 12, 34, 14);
  pHumo(e, x, 20, z, 4, 10, 22);
  temblor(tipo === 2 ? 0.45 : 0.25);
}

// ---------------------------------------------------------------------
//  11) ESTADOS
// ---------------------------------------------------------------------
function ocultar(e){
  e.invulnerable = true;
  e.ignoradoPorColoso = true;
  e.busy = true;
  e.spd = 0;
  if(e.lab) e.lab.visible = false;
}

function estadoEntrada(e, P, dt){
  const d = e.d, s = d.suelo, r = d.rig;
  ocultar(e);
  e.te += dt;
  const t = e.te;

  // pentagrama que se traza línea a línea
  s.penta.visible = true;
  s.lineas.forEach((l, i) => {
    const p = Math.max(0.001, suave(tramo(t, 0.05 + i * 0.13, 0.22 + i * 0.13)));
    l.bar.scale.z = l.len * p; l.bar.position.z = l.len * p * 0.5;
  });
  s.penta.scale.setScalar(0.3 + 0.7 * rebote(tramo(t, 0, 0.5)) * (1 - tramo(t, 2.6, 3.0) * 0.7));
  s.portal.visible = t > 0.45 && t < 2.55;
  s.portal.scale.setScalar(Math.max(0.01, suave(tramo(t, 0.45, 0.9)) * (1 - suave(tramo(t, 2.15, 2.55)))));
  const col = suave(tramo(t, 0.7, 1.0)) * (1 - suave(tramo(t, 1.9, 2.4)));
  s.columna.visible = col > 0.02;
  s.columna.scale.set(col, col * (1 + Math.sin(t * 31) * 0.06), col);

  if(t > 0.3 && t < 2.3){
    d.ac += dt * 60;
    while(d.ac >= 1){ d.ac--; pFuego(e, e.x + rnd(-18, 18), 2, e.z + rnd(-18, 18), 1, 2, 55, rnd(8, 14)); }
  }
  if(d.hito < 1 && t >= 0.8){ d.hito = 1; pRocas(e, e.x, e.z, 24, 70); pHumo(e, e.x, 2, e.z, 12, 18, 30); temblor(0.45); }

  const sube = suave(tramo(t, 0.8, 2.0));
  r.cuerpo.visible = t >= 0.75;
  // brazos cruzados y alas cerradas mientras sube
  P.k = 14; P.subir = lerp(-105, 0, sube); d.act.subir = P.subir;
  P.giro = (1 - sube) * 3.14; d.act.giro = P.giro;
  P.cabX = 0.5; P.torsoX = 0.2; P.alas = 0.02; P.lx = 3; P.ly = 4; P.lz = 12;
  P.tx = -3; P.ty = 2; P.tz = 13; P.dx = -0.7; P.dy = 0.7;
  if(t >= 2.0){                       // estallido de alas
    const q = tramo(t, 2.0, 2.3);
    P.k = 20; P.alas = 1; P.aleteo = lerp(-0.4, 0.3, q); P.cabX = -0.35; P.torsoX = -0.18;
    P.lx = -27; P.ly = 4; P.lz = 6; P.tx = 24; P.ty = 14; P.tz = 4; P.dx = 0.25; P.dy = 1; P.boca = 0.55;
    P.subir = Math.sin(tramo(t, 2.0, 2.6) * Math.PI) * 7;
  }
  if(t >= 2.45){                      // carcajada
    P.boca = 0.3 + Math.abs(Math.sin(t * 22)) * 0.45; P.cabX = -0.3; P.torsoX = -0.1 + Math.sin(t * 22) * 0.07;
    P.lx = -12; P.ly = -5; P.lz = 9;
  }
  // el tridente cae girando y lo atrapa
  r.tridente.visible = t >= 1.85;
  if(d.hito < 2 && t >= 2.0){
    d.hito = 2;
    anillo(e.x, e.z, 70, 0xff4a1a); estallido(e.x, 36, e.z, 55, 0xff3a10, 0.45);
    pChispas(e, e.x, 34, e.z, 30, 95); temblor(0.6);
  }

  if(t >= ENTRADA_T){
    e.estado = 'normal';
    e.invulnerable = false;
    e.ignoradoPorColoso = false;
    e.spd = SPD_F1;
    e.cd = 0.25;
    s.portal.visible = false; s.penta.visible = false; s.columna.visible = false;
    r.cuerpo.visible = true; r.tridente.visible = true;
    if(e.lab) e.lab.visible = true;
  }
}

function estadoCombate(e, P, dt){
  const d = e.d;
  const dx = npc.x - e.x, dz = npc.z - e.z, dist = Math.hypot(dx, dz) || 1;
  const reach = e.r + 36 + e.rng;
  e.busy = true;                      // el golpe lo aplica esta entidad, sincronizado
  let andando = false;

  if(npc.dead){                       // victoria
    d.atq = null;
    d.tVic += dt;
    const risa = Math.sin(d.tVic * 15);
    P.tx = 17; P.ty = 22 + risa * 2; P.tz = 6; P.dx = 0.1; P.dy = 1;
    P.cabX = -0.4 + risa * 0.08; P.boca = 0.35 + Math.abs(risa) * 0.4; P.torsoX = -0.15 + risa * 0.05;
    P.lx = -16; P.ly = 6; P.lz = 12; P.llama = 1; P.alas = 0.9; P.aleteo = 0.2 + Math.sin(d.tVic * 3) * 0.3;
    P.subir = Math.max(0, Math.sin(d.tVic * 3)) * 6;
  } else {
    d.tVic = 0;
    const antes = e.rot;
    e.rot = turn(e.rot, Math.atan2(dx, dz), Math.min(1, dt * 8));
    d.giroV = Math.atan2(Math.sin(e.rot - antes), Math.cos(e.rot - antes)) / Math.max(dt, 0.001);

    if(!d.atq && dist > reach){
      andando = true;
      e.x += dx / dist * SPD_F1 * dt;
      e.z += dz / dist * SPD_F1 * dt;
      e.moving = true;
      P.torsoX = 0.3; P.alas = 0.5; P.cabX = -0.22;
      P.tx = 18; P.ty = -1; P.tz = 6; P.dy = 0.75; P.dz = 0.65; P.lx = -18;
    } else if(!d.atq && dist <= reach && e.cd <= 0){
      e.cd = e.rate;
      d.atq = {t: 0, tipo: d.nAtq % 3, lanzado: false, golpe: false};
      d.nAtq++;
    }
    if(d.atq){
      const a = d.atq;
      a.t += dt;
      poseAtaque(P, a.tipo, a.t);
      // aviso: brasas que se concentran en el tridente
      if(a.t < 0.36){
        const v = temporales().b;
        puntaTridente(e, v);
        for(let i = 0; i < 2; i++){
          const ox = rnd(-14, 14), oy = rnd(-10, 14), oz = rnd(-14, 14);
          soltar(d.fuego, v.x + ox, v.y + oy, v.z + oz, -ox * 4, -oy * 4, -oz * 4, 0.24, 6, 2, 0xffe070, 0xff3000, 0, 0, 1);
        }
      }
      if(!a.lanzado && a.t >= 0.42){ a.lanzado = true; lanzarAtaque(e, a.tipo); }
      if(!a.golpe && a.t >= F1_IMPACTO){
        a.golpe = true;
        if(Math.hypot(npc.x - e.x, npc.z - e.z) <= reach + 14 && e.dmg > 0){
          hurtNpc(e.dmg);
          impactoF1(e, a.tipo);
        }
      }
      if(a.t >= F1_DURACION) d.atq = null;
    } else if(!andando){              // espera viva entre golpes
      const s = Math.sin(e.t * 2.6);
      P.ty = -4 + s; P.torsoX = 0.08 + s * 0.02; P.cabZ = Math.sin(e.t * 0.9) * 0.18;
      P.llama = Math.sin(e.t * 0.7) > 0.6 ? 1 : 0;
      if(P.llama){ P.lx = -18; P.ly = 4; P.lz = 14; P.boca = 0.35; }
    }
    if(!andando && !d.atq) P.cabY = clamp(Math.atan2(dx, dz) - e.rot, -0.7, 0.7);
  }

  // paso: cadencia fija para que el pie no patine
  const antesPaso = d.paso;
  d.andar += ((andando ? 1 : 0) - d.andar) * damp(9, dt);
  if(d.andar > 0.05) d.paso = (d.paso + dt * d.cadencia) % 1;
  if(andando && ((antesPaso < 0.5 && d.paso >= 0.5) || d.paso < antesPaso)){
    const px = e.x - Math.cos(e.rot) * (d.paso < 0.5 ? 6 : -6), pz = e.z + Math.sin(e.rot) * (d.paso < 0.5 ? 6 : -6);
    pHumo(e, px, 1, pz, 3, 4, 13, 0x6a4a3a, 0.45);
    pChispas(e, px, 2, pz, 3, 30, 0xff9a30);
  }
}

function estadoMuerte(e, P, dt){
  const d = e.d, s = d.suelo, r = d.rig;
  ocultar(e);
  e.te += dt;
  const t = e.te;
  d.andar += -d.andar * damp(10, dt);
  d.atq = null;
  r.tridente.visible = t < 2.9;
  P.k = 12;

  if(t < 1.1){                        // 1) retrocede herido
    const q = tramo(t, 0, 1.1);
    P.avance = -12 * sale(q); P.subir = Math.sin(q * Math.PI) * 12;
    P.torsoX = -0.5; P.cabX = -0.6; P.boca = 0.8; P.alas = 1; P.aleteo = Math.sin(t * 26) * 0.5;
    P.tx = 25; P.ty = 12; P.tz = -4; P.dx = 0.7; P.lx = -26; P.ly = 16; P.lz = -2;
    P.torsoZ = Math.sin(t * 17) * 0.2;
  } else if(t < 2.4){                 // 2) cae de rodillas apoyado en el tridente
    P.k = 9; P.avance = -12; P.pelvisY = 17; P.rodillas = 1; P.torsoX = 0.55; P.cabX = 0.55;
    P.boca = 0.2 + Math.abs(Math.sin(t * 7)) * 0.2; P.alas = 0.35; P.aleteo = 0.6;
    P.tx = 13; P.ty = -5; P.tz = 16; P.dy = 1; P.dz = -0.1; P.lx = -9; P.ly = -16; P.lz = 16;
    P.torsoZ = Math.sin(t * 30) * 0.03;
  } else {                            // 3) lo arrastran; 4) se hunde riéndose
    const q = entra(tramo(t, 3.1, 4.4));
    P.k = 10; P.avance = -12; P.pelvisY = 19; P.rodillas = 1;
    P.subir = -110 * q + (t < 3.1 ? Math.sin(t * 34) * 1.5 : 0); d.act.subir += (P.subir - d.act.subir) * 0.5;
    P.giro = q * 2.6; P.torsoX = -0.25; P.cabX = -0.5; P.alas = 0.7 - q * 0.6; P.aleteo = Math.sin(t * 22) * 0.4;
    P.boca = 0.35 + Math.abs(Math.sin(t * 20)) * 0.45;
    P.lx = -12; P.ly = 30; P.lz = 8; P.llama = 1; P.tx = 18; P.ty = 4; P.tz = 10; P.dx = 0.5;
    P.estiraY = 1 + q * 0.18;
  }

  const abre = suave(tramo(t, 1.5, 2.3)), cierra = suave(tramo(t, 4.35, 4.85));
  s.portal.visible = abre > 0.01 && cierra < 0.99;
  s.portal.scale.setScalar(Math.max(0.01, abre * (1 - cierra) * 1.25));
  s.penta.visible = s.portal.visible;
  s.penta.scale.setScalar(Math.max(0.01, abre * (1 - cierra) * 0.95));
  s.lineas.forEach(l => { l.bar.scale.z = l.len; l.bar.position.z = l.len * 0.5; });
  const garra = suave(tramo(t, 2.2, 2.7)) * (1 - suave(tramo(t, 4.1, 4.55)));
  s.garras.forEach((g, i) => {
    g.piv.visible = garra > 0.02;
    g.piv.scale.setScalar(Math.max(0.01, garra * 0.9));
    const cierreM = suave(tramo(t, 2.5, 3.1));
    g.seg.forEach((sg, j) => { sg.rotation.x = (j ? 0.34 : -0.3) * cierreM + Math.sin(t * 9 + i + j) * 0.12; });
  });

  if(t > 1.6 && t < 4.6){
    d.ac += dt * 30;
    while(d.ac >= 1){ d.ac--; pFuego(e, e.x + rnd(-16, 16), 2, e.z + rnd(-16, 16), 1, 2, 42, rnd(7, 13)); }
  }
  if(d.hito < 1 && t >= 1.15){ d.hito = 1; temblor(0.35); pHumo(e, e.x, 2, e.z, 9, 14, 26); }
  if(d.hito < 2 && t >= 2.3){ d.hito = 2; temblor(0.45); anillo(e.x, e.z, 60, 0xff4a1a); pRocas(e, e.x, e.z, 14, 55); }
  if(d.hito < 3 && t >= 4.4){
    d.hito = 3;
    estallido(e.x, 8, e.z, 70, 0xff3a10, 0.5); anillo(e.x, e.z, 90, 0xff4a1a);
    pChispas(e, e.x, 4, e.z, 36, 100); pHumo(e, e.x, 2, e.z, 14, 16, 34); temblor(0.7);
    r.cuerpo.visible = false;
  }
  // 5) la grieta ardiente corre hacia el fondo de la arena
  if(t > 4.4){
    const q = tramo(t, 4.4, MUERTE_T);
    const x = lerp(e.x, F2_X, q), z = lerp(e.z, -A + 6, q);
    pFuego(e, x, 2, z, 3, 7, 40, 14);
    pRocas(e, x, z, 1, 32);
    temblor(0.2 + q * 0.4);
  }
  if(t >= MUERTE_T) iniciarFase2(e);
}

function iniciarFase2(e){
  const d = e.d;
  e.forma = 2;
  e.estado = 'fase2_cuphead';        // nombre que game.js ya reconoce
  e.f2Timer = 0;
  e.f2ExitTimer = 0;
  e.f2BurnCd = QUEMA_CD;
  d.rig.raiz.parent.visible = false;
  tomarLuces();
  d.inf = crearInfierno(d.mats);
  d.f2 = construirF2(d.mats);
  scene.add(d.f2.raiz);
  d.golpe = null;
  d.nGolpe = 0;
  d.sigGolpe = F2_PRIMERO;
  d.hito = 0;
  temblor(0.9);
}

// ---- Gigante -------------------------------------------------------
function ponerBrazo(b, dt, sigue){
  const t = temporales();
  b.pos.lerp(b.meta, damp(sigue, dt));
  b.est = ik(b.hombro, b.pos, 98, 98, b.polo, b.med, b.fin);
  const grosor = 1 / Math.pow(b.est, 0.28);
  hueso(b.sup, b.hombro, b.med, grosor);
  hueso(b.inf, b.med, b.fin, grosor);
  b.codo.position.copy(b.med);
  b.codo.scale.setScalar(grosor);
  b.puno.position.copy(b.fin);
  t.c.subVectors(b.fin, b.med).normalize();
  b.dir.lerp(t.c, damp(14, dt)).normalize();
  // orientación estable: nudillos al frente y pulgar hacia dentro
  t.q.setFromUnitVectors(t.zp, b.dir);
  b.puno.quaternion.copy(t.q);
}

// punto del mundo -> coordenadas del gigante
function aLocal(out, f2, x, y, z){
  return out.set((x - f2.raiz.position.x) / ESC_F2, (y - f2.raiz.position.y) / ESC_F2, (z - f2.raiz.position.z) / ESC_F2);
}

function actualizarGolpe(e, dt){
  const d = e.d, f2 = d.f2, inf = d.inf, g = d.golpe, t = temporales();
  g.t += dt;
  const bs = g.tipo === 2 ? [f2.brI, f2.brD] : [g.lado > 0 ? f2.brD : f2.brI];
  const prep = suave(tramo(g.t, 0, F2_IMPACTO - 0.2));
  const baja = entra(tramo(g.t, F2_IMPACTO - 0.17, F2_IMPACTO));
  const vuelve = suave(tramo(g.t, F2_IMPACTO + 0.28, F2_DURACION));

  inf.aviso.visible = g.t < F2_IMPACTO && !npc.dead;
  if(inf.aviso.visible){
    inf.aviso.position.set(npc.x, 0, npc.z);
    inf.aviso.scale.setScalar(Math.min(1, 0.4 + g.t * 3));
    inf.cierre.scale.setScalar(lerp(2.4, 0.9, tramo(g.t, 0, F2_IMPACTO)));
    inf.sombra.material.opacity = 0.18 + 0.4 * tramo(g.t, 0, F2_IMPACTO);
  }

  for(const b of bs){
    const s = b.lado;
    const alto = t.a, impacto = t.b;
    if(g.tipo === 0){                 // MARTILLAZO desde arriba
      aLocal(alto, f2, npc.x * 0.55 + s * 80, 330, -175);
      aLocal(impacto, f2, npc.x, 52, npc.z);
    } else if(g.tipo === 1){          // DIRECTO: recoge y dispara
      alto.set(s * 190, 120, -30);
      aLocal(impacto, f2, npc.x, 46, npc.z - 16);
    } else {                          // PALMADA doble
      aLocal(alto, f2, npc.x + s * 165, 135, Math.max(-150, npc.z - 130));
      aLocal(impacto, f2, npc.x + s * 27, 44, npc.z);
    }
    b.meta.copy(b.rest).lerp(alto, prep).lerp(impacto, baja).lerp(b.rest, vuelve);
    if(baja > 0 && baja < 1 && g.tipo === 0) b.meta.y += Math.sin(baja * Math.PI) * 46;
    // temblor de carga
    if(prep > 0.7 && baja === 0){ b.meta.x += rnd(-4, 4); b.meta.y += rnd(-4, 4); }
    // estela
    const v = t.d;
    b.puno.getWorldPosition(v);
    if(g.t > 0.15 && g.t < F2_IMPACTO){
      for(let i = 0; i < 2; i++) soltar(d.fuego, v.x + rnd(-22, 22), v.y + rnd(-18, 18), v.z + rnd(-22, 22), 0, rnd(5, 25), 0, rnd(0.2, 0.45), baja > 0 ? 34 : 22, 3, 0xffc040, 0xc81800, 0, 0, 0.85);
    }
  }

  if(!g.golpe && g.t >= F2_IMPACTO){
    g.golpe = true;
    for(const b of bs) b.pos.copy(b.meta);
    if(!npc.dead){
      hurtNpc(GOLPE_F2_DMG);
      impactoF2(e, npc.x, npc.z);
    }
  }
  if(g.t >= F2_DURACION){ d.golpe = null; inf.aviso.visible = false; }
}

function impactoF2(e, x, z){
  estallido(x, 26, z, 105, 0xff3a10, 0.55);
  anillo(x, z, 130, 0xff4a20);
  anillo(x, z, 72, 0xffe082);
  grieta(x, z);
  columnaFuego(x, z, 34, 110);
  for(let i = 0; i < 6; i++){
    const a = i * 1.047 + rnd(-0.3, 0.3);
    columnaFuego(clamp(x + Math.cos(a) * 48, -172, 172), clamp(z + Math.sin(a) * 48, -172, 172), 8, rnd(30, 52));
  }
  pRocas(e, x, z, 26, 110);
  pChispas(e, x, 20, z, 30, 130);
  pHumo(e, x, 3, z, 14, 36, 42);
  temblor(0.95);
}

// marca de impacto que se enfría
function grieta(x, z){
  const g = new THREE.Group();
  const mancha = disco(38, 14, new THREE.MeshBasicMaterial({color: 0x240806, transparent: true, opacity: 0.6, depthWrite: false}), 0.62);
  g.add(mancha);
  const barras = [];
  const lim = v => clamp(v, -A + 3, A - 3);
  for(let i = 0; i < 7; i++){
    let ang = i / 7 * 6.283 + rnd(-0.3, 0.3), px = x, pz = z;
    for(let j = 0; j < 3; j++){
      ang += rnd(-0.55, 0.55);
      const paso = rnd(14, 25);
      const nx = lim(px + Math.cos(ang) * paso), nz = lim(pz + Math.sin(ang) * paso);
      const len = Math.hypot(nx - px, nz - pz);
      if(len < 1) break;
      const b = new THREE.Mesh(Bx(3.6 - j, 0.2, len), matFuego(0xff6a10, 0.95));
      b.position.set((px + nx) / 2, 0.8, (pz + nz) / 2);
      b.rotation.y = Math.atan2(nx - px, nz - pz);
      g.add(b); barras.push(b);
      px = nx; pz = nz;
    }
  }
  addFx(g, 1.7, (o, p) => {
    mancha.material.opacity = 0.6 * (1 - p * p);
    for(const b of barras) b.material.opacity = 0.95 * (1 - p);
  });
}

function poseGigante(e, dt, abre, risa, ruge){
  const d = e.d, f2 = d.f2, T2 = d.tInf;
  const g = d.golpe;
  const resp = Math.sin(T2 * 2.4);
  const incl = g ? Math.sin(tramo(g.t, F2_IMPACTO - 0.2, F2_IMPACTO + 0.4) * Math.PI) : 0;
  const lado = g && g.tipo !== 2 ? g.lado : 0;
  const k = damp(9, dt);
  f2.torso.position.y += (resp * 6 - incl * 16 - f2.torso.position.y) * k;
  f2.torso.rotation.x += (incl * 0.2 - ruge * 0.12 - f2.torso.rotation.x) * k;
  f2.torso.rotation.y += (-lado * incl * 0.22 - f2.torso.rotation.y) * k;
  f2.torso.rotation.z += (Math.sin(T2 * 1.3) * 0.045 + lado * incl * 0.07 - f2.torso.rotation.z) * k;
  const mira = clamp(Math.atan2(npc.x - F2_X, npc.z - F2_Z), -0.45, 0.45);
  f2.cab.rotation.y += (mira - f2.cab.rotation.y) * k;
  f2.cab.rotation.x += ((0.16 + incl * 0.18 - ruge * 0.62 - risa * 0.3 + Math.sin(T2 * 17) * 0.05 * risa) - f2.cab.rotation.x) * k;
  f2.cab.rotation.z += (Math.sin(T2 * 0.9) * 0.08 - f2.cab.rotation.z) * k;
  const boca = 0.08 + ruge * 0.7 + risa * (0.15 + Math.abs(Math.sin(T2 * 17)) * 0.4) + incl * 0.35;
  f2.mand.rotation.x += (boca - f2.mand.rotation.x) * damp(22, dt);
  const flap = Math.sin(T2 * 2.7) * 0.24 + 0.14;
  moverAla(f2.alaI, abre, flap);
  moverAla(f2.alaD, abre, flap);

  // fuego en cuernos y pecho
  d.acCab += dt * 26;
  const v = temporales().d;
  while(d.acCab >= 1){
    d.acCab--;
    const s = Math.random() < 0.5 ? -1 : 1;
    aMundo(f2.cab, v.set(s * rnd(36, 68), rnd(100, 140), rnd(-12, 4)));
    soltar(d.fuego, v.x, v.y, v.z, rnd(-6, 6), rnd(20, 45), rnd(-4, 4), rnd(0.35, 0.8), rnd(12, 22), 2, 0xffc040, 0xb81000, -10, 0.5, 0.8);
  }
  // salpicaduras donde emerge
  if(Math.random() < dt * 30){
    const a = rnd(0, 6.283);
    soltar(d.fuego, F2_X + Math.cos(a) * 105, 4, F2_Z + Math.sin(a) * 62, Math.cos(a) * 20, rnd(30, 80), Math.sin(a) * 20, rnd(0.6, 1.2), rnd(9, 17), 3, 0xffd040, 0xc81800, 110, 0.2, 1);
  }
}

function reposoBrazos(e, dt){
  const f2 = e.d.f2, T2 = e.d.tInf;
  for(const b of [f2.brI, f2.brD]){
    b.meta.copy(b.rest);
    b.meta.y += Math.sin(T2 * 2.4 + b.lado) * 9;
    b.meta.x += Math.cos(T2 * 1.7 + b.lado) * 6;
  }
}

function estadoFase2(e, dt){
  const d = e.d, f2 = d.f2;
  ocultar(e);
  e.f2Timer += dt;
  const t = e.f2Timer;
  actualizarInfierno(e, dt, suave(tramo(t, 0, 1.7)));

  const emerge = tramo(t, 0.1, 1.35);
  f2.raiz.position.set(F2_X, F2_Y - 300 + 300 * (emerge < 1 ? suave(emerge) + Math.sin(emerge * Math.PI) * 0.07 : 1), F2_Z);
  const ruge = suave(tramo(t, 1.0, 1.3)) * (1 - suave(tramo(t, 1.75, 2.0)));
  f2.aliento.visible = ruge > 0.3;
  f2.aliento.scale.set(ruge, ruge, ruge * (1 + Math.sin(t * 40) * 0.1));
  if(emerge > 0 && emerge < 1){
    for(let i = 0; i < 4; i++) soltar(d.fuego, F2_X + rnd(-130, 130), 5, F2_Z + rnd(-50, 60), rnd(-30, 30), rnd(60, 170), rnd(-20, 30), rnd(0.6, 1.3), rnd(18, 34), 5, 0xffd040, 0xc81800, 150, 0.2, 1);
    temblor(0.3 + Math.sin(emerge * Math.PI) * 0.45);
  }
  if(d.hito < 1 && t >= 1.0){ d.hito = 1; boom(F2_X, 70, F2_Z + 40, 170, 0xff4a10, 0.8); ring(F2_X, F2_Z + 40, 200, 0xff7a10); temblor(0.9); }

  // golpes
  if(!npc.dead && !d.golpe && t >= d.sigGolpe && d.sigGolpe + F2_IMPACTO < FASE2_T){
    d.golpe = {t: 0, tipo: d.nGolpe % 3, lado: (d.nGolpe % 2) ? -1 : 1, golpe: false};
    d.nGolpe++;
    d.sigGolpe += GOLPE_F2_CD;
  }
  reposoBrazos(e, dt);
  if(d.golpe) actualizarGolpe(e, dt);
  else d.inf.aviso.visible = false;

  // risa entre golpes, o sin fin si el Coloso cayó
  const risa = npc.dead ? 1 : (!d.golpe && t > 2.2 ? 0.8 : 0);
  poseGigante(e, dt, suave(tramo(t, 0.8, 1.35)), risa, ruge);
  ponerBrazo(f2.brI, dt, 18);
  ponerBrazo(f2.brD, dt, 18);

  e.f2BurnCd -= dt;
  if(e.f2BurnCd <= 0){
    e.f2BurnCd = QUEMA_CD;
    if(!npc.dead){
      hurtNpc(QUEMA_DMG);
      anillo(npc.x, npc.z, 46, 0xff8a3a);
      for(let i = 0; i < 5; i++) columnaFuego(clamp(npc.x + rnd(-30, 30), -170, 170), clamp(npc.z + rnd(-24, 28), -170, 170), 6, rnd(24, 46));
      pFuego(e, npc.x, 4, npc.z, 22, 24, 60, 13);
    }
  }

  if(t >= FASE2_T){
    e.estado = 'saliendo_cuphead';
    e.f2ExitTimer = 0;
    d.golpe = null;
    d.hito = 0;
    d.inf.aviso.visible = false;
    log('👹 El Diablo desciende nuevamente al infierno');
  }
}

function estadoSalida(e, dt){
  const d = e.d, f2 = d.f2;
  ocultar(e);
  e.f2ExitTimer += dt;
  const t = e.f2ExitTimer;
  actualizarInfierno(e, dt, 1 - suave(tramo(t, 2.4, SALIDA_T - 0.02)));

  const baja = tramo(t, 0.9, 2.55);
  f2.raiz.position.y = F2_Y - 340 * entra(baja) + Math.sin(tramo(t, 0.6, 1.0) * Math.PI) * 22;
  f2.raiz.position.x = F2_X + Math.sin(t * 38) * 4 * baja;
  f2.aliento.visible = false;

  reposoBrazos(e, dt);
  // señala al Coloso y chasquea los dedos; esa mano es lo último en hundirse
  const b = f2.brD, t3 = temporales();
  const alza = suave(tramo(t, 0.1, 0.55));
  t3.a.set(132, 250, 120);
  aLocal(t3.b, f2, 135, 120 - 210 * entra(tramo(t, 2.45, 2.9)), -232);
  t3.a.lerp(t3.b, suave(tramo(t, 0.9, 1.4)));
  b.meta.lerp(t3.a, alza);
  if(d.hito < 1 && t >= 2.3){
    d.hito = 1;
    const v = t3.d; b.puno.getWorldPosition(v);
    boom(v.x, v.y, v.z, 60, 0xffe060, 0.35);
    pChispas(e, v.x, v.y, v.z, 40, 120);
    temblor(0.45);
  }
  if(d.hito < 2 && t >= 2.75){
    d.hito = 2;
    boom(F2_X, 12, F2_Z + 30, 130, 0xff4a10, 0.4); ring(F2_X, F2_Z + 30, 170, 0xff7a10);
    pHumo(e, F2_X, 8, F2_Z + 30, 24, 100, 80, 0x3a1812, 0.6);
    temblor(0.8);
  }
  const risa = 1 - tramo(t, 2.0, 2.6);
  poseGigante(e, dt, 1 - suave(tramo(t, 1.0, 2.2)) * 0.95, risa, 0);
  ponerBrazo(f2.brI, dt, 10);
  ponerBrazo(f2.brD, dt, 12);
  if(t > 0.8 && t < 2.7){
    for(let i = 0; i < 3; i++) soltar(d.fuego, F2_X + rnd(-120, 120), 5, F2_Z + rnd(-40, 60), rnd(-20, 20), rnd(40, 110), rnd(-10, 20), rnd(0.5, 1.1), rnd(14, 28), 4, 0xffd040, 0xc81800, 140, 0.2, 1);
  }

  if(t >= SALIDA_T) dropEnt(e);
}

// ---------------------------------------------------------------------
//  12) CREACIÓN Y LIBERACIÓN
// ---------------------------------------------------------------------
function buildDiablo(){
  const out = new THREE.Group();
  const mats = crearMateriales();
  const rig = construirF1(mats);
  const suelo = construirSuelo();
  out.add(suelo.g, rig.raiz);
  const cont = new THREE.Group();     // permite ocultar todo en fase 2
  while(out.children.length) cont.add(out.children[0]);
  out.add(cont);
  suelo.portal.visible = false;
  suelo.penta.visible = false;
  out.userData = {h: 66, rig, suelo, mats};
  return out;
}

function destruir(e){
  const d = e.d;
  if(!d) return;
  limpiarInfierno(e);
  for(const n of [d.fuego, d.humo]){
    scene.remove(n.obj);
    n.geo.dispose();
    n.mat.dispose();
  }
  soltarGeos(e.mesh);
  for(const m of Object.values(d.mats)) m.dispose();
  e.d = null;
}

// ---------------------------------------------------------------------
//  13) DEFINICIÓN DE LA ENTIDAD
// ---------------------------------------------------------------------
window.ENTIDADES.diablo = {
  nombre: 'Diablo',
  alias: [
    'diablo', 'satan', 'satanas', 'demonio', 'lucifer', 'belcebu',
    'el diablo', 'el demonio', 'archidemonio', 'hell'
  ],
  descripcion: 'emerge de pentagrama 3 s; fase 1 con tridente (100/s); resurrección gigante 10 s (460/2s + suelo ardiente)',
  tipo: 'unidad',
  hp: 3800,
  dmg: 100,
  rate: 1.0,
  rng: 32,
  spd: SPD_F1,
  r: 22,
  spawnPadding: 72,     // margen al muro para que alas y tridente no se salgan
  movimientoPropio: true,
  build: buildDiablo,

  init(e){
    const ud = e.mesh.userData;
    const fuego = crearNube(MAX_FUEGO, false, 7), humo = crearNube(MAX_HUMO, true, 5);
    scene.add(fuego.obj, humo.obj);
    e.d = {
      rig: ud.rig, suelo: ud.suelo, mats: ud.mats, fuego, humo,
      act: poseNueva(), andar: 0, paso: 0, cadencia: 2.7, atq: null, nAtq: 0, tVic: 0,
      dolor: 0, hpAntes: e.hp, colaGiro: 0, giroV: 0, ac: 0, hito: 0,
      f2: null, inf: null, golpe: null, nGolpe: 0, sigGolpe: 0, tInf: 0, acHumo: 0, acBrasa: 0, acCab: 0, acAmb: 0
    };
    e.forma = 1;
    e.estado = 'emergiendo';
    e.te = 0;
    e.f2Timer = 0;
    e.f2ExitTimer = 0;
    e.f2BurnCd = QUEMA_CD;
    ocultar(e);
    e.rot = Math.atan2(npc.x - e.x, npc.z - e.z);
    e.d.rig.cuerpo.visible = false;
    log('👹 El Diablo ha sido invocado...');
  },

  onBeforeKill(e){
    if(e.forma === 1 && e.estado !== 'cayendo_infierno' && e.estado !== 'fase2_cuphead' && e.estado !== 'saliendo_cuphead'){
      e.hp = 1;
      e.estado = 'cayendo_infierno';
      e.te = 0;
      ocultar(e);
      if(e.d){
        e.d.atq = null;
        e.d.hito = 0;
        e.d.dolor = 0.35;
        pChispas(e, e.x, 36, e.z, 40, 110);
        pHumo(e, e.x, 20, e.z, 8, 10, 30);
      }
      estallido(e.x, 36, e.z, 90, 0xff2a2a, 0.9);
      anillo(e.x, e.z, 110, 0xd91e2a);
      temblor(0.75);
      return true;
    }
    return false;
  },

  onDestroy(e){
    destruir(e);
  },

  update(e, dtReal){
    const d = e.d;
    if(!d) return;
    const dt = Math.min(0.05, Math.max(0, dtReal || 0));
    const estado = e.estado;

    // reacción al daño
    if(e.hp < d.hpAntes - 0.5 && estado === 'normal'){
      d.dolor = 0.28;
      pChispas(e, e.x, 34, e.z, 10, 70, 0xff8060);
    }
    d.hpAntes = e.hp;
    d.dolor = Math.max(0, d.dolor - dt);
    d.mats.piel.emissive.setRGB(d.dolor * 2.6, d.dolor * 1.7, d.dolor * 1.2);

    if(estado === 'fase2_cuphead') estadoFase2(e, dt);
    else if(estado === 'saliendo_cuphead') estadoSalida(e, dt);
    else {
      const P = poseNueva();
      if(estado === 'emergiendo') estadoEntrada(e, P, dt);
      else if(estado === 'cayendo_infierno') estadoMuerte(e, P, dt);
      else estadoCombate(e, P, dt);
      if(!e.d) return;
      if(e.estado !== 'fase2_cuphead'){
        d.colaGiro += (clamp(d.giroV * 0.25, -1.2, 1.2) - d.colaGiro) * damp(5, dt);
        e.mesh.position.set(e.x, 0, e.z);
        e.mesh.rotation.y = e.rot;
        aplicarPose(e, P, dt);
        contenerEnArena(e);
        d.suelo.espiral.rotation.y += dt * 3.4;
        d.suelo.halo.material.opacity = e.estado === 'normal' ? 0.26 + Math.sin(e.t * 5) * 0.05 : 0.4;
        d.suelo.halo.visible = d.rig.cuerpo.visible;
        // brasas ambientales (más si está malherido)
        if(e.estado === 'normal'){
          d.acAmb += dt * (e.hp < e.max * 0.4 ? 22 : 9);
          while(d.acAmb >= 1){
            d.acAmb--;
            soltar(d.fuego, e.x + rnd(-20, 20), rnd(2, 30), e.z + rnd(-20, 20), rnd(-4, 4), rnd(10, 30), rnd(-4, 4), rnd(0.7, 1.5), rnd(2.5, 5), 1, 0xffb040, 0xd01800, -4, 0.3, 0.9);
          }
          if(Math.random() < dt * 4) pHumo(e, e.x, 1, e.z, 1, 14, 16, 0x3a2222, 0.3);
        }
      }
    }
    if(!e.d) return;                  // pudo eliminarse en este fotograma
    moverNube(d.fuego, dt);
    moverNube(d.humo, dt);
  },

  info(e){
    if(e.estado === 'emergiendo') return 'emergiendo del pentagrama';
    if(e.estado === 'cayendo_infierno') return 'resucitando en ' + Math.max(0, MUERTE_T - e.te).toFixed(1) + ' s';
    if(e.estado === 'fase2_cuphead') return 'FASE 2 (fondo) ' + Math.max(0, FASE2_T - e.f2Timer).toFixed(1) + ' s';
    if(e.estado === 'saliendo_cuphead') return 'hundiéndose...';
    return 'fase 1 (tridente)';
  }
};
})();
