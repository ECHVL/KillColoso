// =====================================================================
//  ENTIDAD: KRAKEN (v4 — tentáculos detallados, charcos de agua,
//  entrada escalonada, 8 personalidades y muerte envenenada)
// ---------------------------------------------------------------------
//  CÓMO FUNCIONA
//  · Cada tentáculo es UNA malla continua que se deforma sobre una columna
//    curva (sin huecos entre segmentos). Lleva ventosas, ganchos, púas,
//    aletas, percebes, luces y heridas ocultas. Son solo 2 mallas por
//    tentáculo, para cuidar los FPS del celular.
//  · Entrada: 0 s aparecen 8 charcos -> 2 s empieza a salir el primero
//    -> 5 s ha salido el último. Hasta entonces el Coloso los ignora y
//    ellos no atacan.
//  · 8 movimientos de reposo distintos y 4 estilos de ataque.
//  · Muerte: se vuelve morado, se abren heridas, se hunde en su charco y
//    el charco desaparece 2 s después. Los demás se retuercen 1 s.
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

// ------------------------- CONSTANTES AJUSTABLES ----------------------
const KR_LARGO         = 132;   // largo del tentáculo en reposo
const KR_RADIO         = 13.5;  // grosor en la base
const KR_COUNT         = 8;
const KR_MAX_REACH     = 215;   // alcance base (ataca hasta KR_MAX_REACH + 35)
const KR_ALCANCE_VISUAL = 232;  // hasta dónde se estira la punta al golpear

const KR_T_CHARCOS     = 2.0;   // s entre aparecer los charcos y salir el primero
const KR_T_ESCALONADO  = 2.1;   // s entre el inicio del primero y del último
const KR_T_SALIDA      = 0.9;   // s que tarda cada uno en salir
const KR_T_INTRO       = KR_T_CHARCOS + KR_T_ESCALONADO + KR_T_SALIDA; // 5 s

const KR_T_DOLOR       = 1.0;   // s que se retuercen los demás
const KR_T_AGONIA      = 1.2;   // s herido antes de hundirse
const KR_T_HUNDIR      = 1.3;   // s que tarda en hundirse
const KR_T_CHARCO_FIN  = 2.0;   // s que dura el charco después de hundirse
const KR_T_CHARCO_FADE = 0.45;

const KR_DUR_ATAQUE    = 1.05;  // duración del ataque (la cadencia sigue en rate)
const KR_P_GOLPE       = 0.60;  // momento del impacto dentro del ataque (0..1)

const KR_MIN_SEP       = 58;    // separación mínima entre charcos
const KR_MIN_RADIUS    = 85;    // distancia preferida al Coloso
const KR_MAX_RADIUS    = 190;
const KR_PAD           = 48;    // margen con los muros
const KR_RADIO_CHARCO  = 27;
const KR_MAX_PART      = 280;   // tope de partículas por invocación
const KR_MENSAJE       = '🐙 El Kraken ha sido invocado...';
const KR_NOMBRE        = 'Tentáculo del Kraken';

const KR_N = 26;                // muestras de la columna (suavidad)

window._KR_POSICIONES = window._KR_POSICIONES || [];
window._KR_OCUPADAS   = window._KR_OCUPADAS   || [];

const KR = { lote: null, construidos: 0, ultimoVivo: -99 };

// ----------------------------- UTILIDADES -----------------------------
const krSuave  = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const krOut    = x => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
const krIn     = x => Math.pow(Math.max(0, Math.min(1, x)), 3);
const krBack   = x => { x = Math.max(0, Math.min(1, x)) - 1; return 1 + x * x * (2.6 * x + 1.6); };
const krMezcla = (a, b, k) => a + (b - a) * k;
const krRuido  = n => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

// =====================================================================
//  CONSTRUCTOR DE GEOMETRÍA
//  Cada vértice guarda: s (posición a lo largo del tentáculo, 0..1) y su
//  desplazamiento local x (lateral), y (a lo largo), z (frente/ventosas).
// =====================================================================
function krGeoNueva(){ return { s: [], o: [], c: [], idx: [], herida: [], n: 0 }; }

function krV(g, s, x, y, z, color, ancla){
  g.s.push(Math.max(0, Math.min(1, s)));
  g.o.push(x, y, z);
  g.c.push(((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255);
  if(ancla) g.herida.push({ v: g.n, ax: ancla[0], ay: ancla[1], az: ancla[2], x, y, z });
  return g.n++;
}

function krTri(g, a, b, c){ g.idx.push(a, b, c); }

function krRadioEn(s){
  const base = s < 0.12 ? (0.12 - s) * 26 : 0;
  return 1.3 + (KR_RADIO - 1.3) * Math.pow(1 - s, 0.88) + base;
}

// Punto sobre la piel: ángulo 0 = frente (ventosas), PI = lomo
function krPiel(s, ang, sep = 0){
  const r = krRadioEn(s) * 0.96 + sep;
  return [Math.sin(ang) * r, 0, Math.cos(ang) * r];
}

// Tronco de cono entre dos puntos locales (púas, ganchos, arpón, cadenas…)
function krPieza(g, s, p0, p1, r0, r1, lados, col0, col1 = col0){
  let dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2];
  const L = Math.hypot(dx, dy, dz) || 1;
  dx /= L; dy /= L; dz /= L;
  const ux0 = Math.abs(dy) < 0.9 ? 0 : 1, uy0 = Math.abs(dy) < 0.9 ? 1 : 0;
  let ax = -uy0 * dz, ay = ux0 * dz, az = uy0 * dx - ux0 * dy;
  const al = Math.hypot(ax, ay, az) || 1;
  ax /= al; ay /= al; az /= al;
  const bx = dy * az - dz * ay, by = dz * ax - dx * az, bz = dx * ay - dy * ax;
  const base = g.n;
  for(let i = 0; i < lados; i++){
    const a = i / lados * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
    const vx = ax * c + bx * sn, vy = ay * c + by * sn, vz = az * c + bz * sn;
    krV(g, s, p0[0] + vx * r0, p0[1] + vy * r0, p0[2] + vz * r0, col0);
    krV(g, s, p1[0] + vx * r1, p1[1] + vy * r1, p1[2] + vz * r1, col1);
  }
  for(let i = 0; i < lados; i++){
    const a = base + i * 2, b = base + ((i + 1) % lados) * 2;
    krTri(g, a, b, a + 1);
    if(r1 > 0.01) krTri(g, b, b + 1, a + 1);
  }
}

// Ventosa: aro exterior, labio levantado y fondo oscuro
function krVentosa(g, s, ang, r, colLabio, colAro, colFondo){
  const c = krPiel(s, ang);
  const tx = Math.cos(ang), tz = -Math.sin(ang), nx = Math.sin(ang), nz = Math.cos(ang);
  const base = g.n, L = 6;
  for(let i = 0; i < L; i++){
    const a = i / L * Math.PI * 2, u = Math.cos(a), v = Math.sin(a);
    krV(g, s, c[0] + tx * u * r + nx * 0.25, v * r, c[2] + tz * u * r + nz * 0.25, colAro);
    krV(g, s, c[0] + tx * u * r * 0.6 + nx * r * 0.55, v * r * 0.6, c[2] + tz * u * r * 0.6 + nz * r * 0.55, colLabio);
  }
  const centro = krV(g, s, c[0] + nx * r * 0.12, 0, c[2] + nz * r * 0.12, colFondo);
  for(let i = 0; i < L; i++){
    const a = base + i * 2, b = base + ((i + 1) % L) * 2;
    krTri(g, a, b, a + 1); krTri(g, b, b + 1, a + 1);
    krTri(g, a + 1, b + 1, centro);
  }
}

// Herida abierta: corte irregular con borde morado y centro brillante
function krHerida(g, s, ang, largo, ancho, semilla){
  const r = krRadioEn(s);
  const c = krPiel(s, ang, r * 0.05 + 0.35);
  const tx = Math.cos(ang), tz = -Math.sin(ang), nx = Math.sin(ang), nz = Math.cos(ang);
  const giro = (krRuido(semilla) - 0.5) * 2.4;
  const cg = Math.cos(giro), sg = Math.sin(giro);
  const ancla = [c[0] * 0.55, 0, c[2] * 0.55];
  const punto = (u, v, alza, col) => {
    const uu = u * cg - v * sg, vv = u * sg + v * cg;
    return krV(g, s, c[0] + tx * uu + nx * alza, vv, c[2] + tz * uu + nz * alza, col, ancla);
  };
  const forma = [[-1, 0], [-0.45, 0.8], [0.15, 0.45], [1, 0.05], [0.35, -0.75], [-0.3, -0.4]];
  const borde = forma.map(p => punto(p[0] * largo, p[1] * ancho, 0.1, 0x12001c));
  const dentro = forma.map(p => punto(p[0] * largo * 0.62, p[1] * ancho * 0.42, 0.6, 0xff2f9a));
  const centro = punto(0, 0, 0.75, 0xffd0f0);
  for(let i = 0; i < 6; i++){
    const j = (i + 1) % 6;
    krTri(g, borde[i], borde[j], dentro[i]);
    krTri(g, borde[j], dentro[j], dentro[i]);
    krTri(g, dentro[i], dentro[j], centro);
  }
  // Chorreón
  const a = punto(-largo * 0.15, -ancho * 0.4, 0.45, 0x8a2a9e);
  const b = punto(largo * 0.12, -ancho * 0.4, 0.45, 0x8a2a9e);
  const d = krV(g, s, c[0] + nx * 0.5, -ancho * 1.8 - krRuido(semilla + 3) * 3, c[2] + nz * 0.5, 0x5a1470, ancla);
  krTri(g, a, b, d);
}

// ------------------------- MODELO COMPLETO ----------------------------
function krGeometriaTentaculo(v){
  const cuerpo = krGeoNueva(), luz = krGeoNueva();
  const pieles = [0x7a141f, 0x6a0f22, 0x84191c, 0x5f1020, 0x781522, 0x6d1117, 0x80162a, 0x691019];
  const piel = pieles[v % 8];
  const oscuro = 0x3d0710, medio = 0x9a2a2c, vientre = 0xc96a6a, hueso = 0xe6d7b4;

  // 1) Tubo principal con vientre claro, bandas y manchas
  const FILAS = 30, L = 10;
  for(let f = 0; f <= FILAS; f++){
    const s = f / FILAS, r = krRadioEn(s);
    for(let i = 0; i < L; i++){
      const a = i / L * Math.PI * 2;
      const frente = Math.cos(a);
      let col = piel;
      if(frente > 0.75) col = vientre;
      else if(frente > 0.25) col = medio;
      else if(krRuido(f * 13 + i * 7 + v * 31) > 0.8) col = oscuro;
      else if(f % 5 === 0) col = 0x4d0a15;
      const bulto = 1 + (krRuido(f * 5.3 + i * 11.7 + v) - 0.5) * 0.09;
      krV(cuerpo, s, Math.sin(a) * r * bulto, 0, Math.cos(a) * r * bulto, col);
    }
  }
  for(let f = 0; f < FILAS; f++){
    for(let i = 0; i < L; i++){
      const a = f * L + i, b = f * L + (i + 1) % L, c = a + L, d = b + L;
      krTri(cuerpo, a, b, c); krTri(cuerpo, b, d, c);
    }
  }
  const punta = krV(cuerpo, 1, 0, 4.5, 0, oscuro);
  for(let i = 0; i < L; i++) krTri(cuerpo, FILAS * L + i, FILAS * L + (i + 1) % L, punta);

  // 2) Dos hileras de ventosas alternadas
  let s = 0.07, k = 0;
  while(s < 0.95){
    const r = krRadioEn(s);
    const tam = Math.max(0.75, r * 0.34);
    krVentosa(cuerpo, s, (k % 2 ? 0.42 : -0.42), tam, 0xf2b9ae, 0xb4545c, 0x4a0d18);
    s += Math.max(0.026, tam * 1.3 / KR_LARGO);
    k++;
  }

  // 3) Ganchos córneos cerca de la punta (guiño al calamar colosal)
  for(let i = 0; i < 6; i++){
    const q = 0.68 + i * 0.05, a = (i % 2 ? 0.95 : -0.95);
    const p = krPiel(q, a), m = krPiel(q, a, 3.2), f = krPiel(q, a, 3.6);
    krPieza(cuerpo, q, p, [m[0], 1.2, m[2]], 1.1, 0.6, 4, 0x8a6a4a, hueso);
    krPieza(cuerpo, q, [m[0], 1.2, m[2]], [f[0] * 0.82, 3.4, f[2] * 0.82], 0.6, 0, 4, hueso, 0xfff4d8);
  }

  // 4) Cresta de púas en el lomo (dos tamaños)
  const nPuas = 13 + (v % 3);
  for(let i = 0; i < nPuas; i++){
    const q = 0.09 + i / nPuas * 0.76;
    const r = krRadioEn(q), alto = r * (i % 2 ? 0.38 : 0.72);
    const p = krPiel(q, Math.PI, -0.5);
    krPieza(cuerpo, q, p, [0, alto * 0.9, p[2] - alto], r * 0.22, 0, 4, oscuro, i % 2 ? 0xb8453a : 0xd8745a);
  }

  // 5) Aletas membranosas laterales
  for(let i = 0; i < 9; i++){
    const q = 0.16 + i * 0.075, r = krRadioEn(q);
    for(const lado of [-1, 1]){
      const a = lado * 1.95;
      const p = krPiel(q, a, -0.4), e = krPiel(q, a, r * 0.62);
      const v0 = krV(cuerpo, q, p[0], -r * 0.45, p[2], piel);
      const v1 = krV(cuerpo, q, p[0], r * 0.55, p[2], piel);
      const v2 = krV(cuerpo, q, e[0], r * 0.85, e[2], 0xd0553f);
      krTri(cuerpo, v0, v1, v2);
    }
  }

  // 6) Percebes incrustados
  for(let i = 0; i < 9; i++){
    const q = 0.08 + krRuido(v * 9 + i) * 0.4;
    const a = 2.2 + krRuido(v * 17 + i * 3) * 1.9;
    const t = 1.1 + krRuido(i * 5 + v) * 1.3;
    const p = krPiel(q, a, -0.4), e = krPiel(q, a, t);
    krPieza(cuerpo, q, p, e, t * 1.15, t * 0.55, 5, 0x9d9a86, 0xe2ddc6);
    krPieza(cuerpo, q, e, krPiel(q, a, t * 0.5), t * 0.5, 0, 5, 0x1c1512);
  }

  // 7) Cicatrices pálidas
  for(let i = 0; i < 3; i++){
    const q = 0.2 + krRuido(v * 3 + i * 41) * 0.45;
    const a = 1.2 + krRuido(v + i * 19) * 3.6;
    const p = krPiel(q, a, 0.25), e = krPiel(q + 0.04, a + 0.5, 0.25);
    krPieza(cuerpo, q, p, [e[0], 4.5, e[2]], 0.55, 0.1, 3, 0xd99a92);
  }

  // 8) Recuerdos de naufragios (cada uno distinto)
  if(v === 1 || v === 7){                              // arpón clavado
    const q = 0.4, r = krRadioEn(q), lado = v === 1 ? 1 : -1;
    const cola = [lado * (r + 17), 9, -r - 8];
    krPieza(cuerpo, q, [lado * r * 0.3, -1, 0], cola, 1.15, 1.15, 5, 0x8a5a2b, 0xa9743c);
    krPieza(cuerpo, q, [cola[0] * 0.93, cola[1] * 0.91, cola[2] * 0.93], cola, 1.7, 1.7, 5, 0x6f737c);
    krPieza(cuerpo, q, [-lado * r * 0.6, -3, r * 0.3], [-lado * (r + 6), -6, r * 0.55], 1.5, 0, 4, 0xb9c0c8);
    krPieza(cuerpo, q, cola, [cola[0] * 0.9, -10, cola[2] * 1.05], 0.45, 0.45, 3, 0xc9ab73);
  }
  if(v === 4){                                         // cadena de ancla enrollada
    for(let i = 0; i < 26; i++){
      const q = 0.24 + i * 0.0085, a = i * 0.56;
      const p = krPiel(q, a, 1.0), e = krPiel(q + 0.006, a + 0.48, 1.0);
      krPieza(cuerpo, q, p, [e[0], 0.8, e[2]], i % 2 ? 1.25 : 0.7, i % 2 ? 1.25 : 0.7, 4, i % 3 ? 0x6b6f77 : 0x8c5a3a);
    }
    const q = 0.46, p = krPiel(q, 2.4, 1);
    krPieza(cuerpo, q, p, [p[0] * 1.5, -13, p[2] * 1.5], 1, 1, 4, 0x55585f);
    krPieza(cuerpo, q, [p[0] * 1.5 - 4, -10, p[2] * 1.5], [p[0] * 1.5 + 4, -15, p[2] * 1.5], 1.3, 0.3, 4, 0x55585f);
  }
  if(v === 6){                                         // tablón de barco astillado
    const q = 0.5, r = krRadioEn(q);
    krPieza(cuerpo, q, [-r - 9, -5, -r * 0.7], [r + 11, 6, -r * 0.9], 2.8, 2.4, 4, 0x6e4524, 0x9a6a38);
    krPieza(cuerpo, q, [r + 11, 6, -r * 0.9], [r + 17, 10, -r], 2.0, 0, 3, 0xc99a5c);
    for(const x of [-r - 5, r + 6]){
      krPieza(cuerpo, q, [x, x / (r + 9) * 5, -r * 0.8], [x, x / (r + 9) * 5, -r * 0.8 - 5], 0.8, 0.8, 4, 0x3a3d42);
    }
  }

  // 9) Luces abisales (malla aparte, sin sombreado = brillan)
  for(let i = 0; i < 9; i++){
    const q = 0.14 + i * 0.09, r = krRadioEn(q), t = Math.max(0.6, r * 0.16);
    for(const lado of [-1, 1]){
      const a = lado * 1.45;
      const c = krPiel(q, a, 0.35);
      const tx = Math.cos(a), tz = -Math.sin(a);
      const n = krPiel(q, a, 0.35 + t * 0.8);
      const v0 = krV(luz, q, c[0] + tx * t, 0, c[2] + tz * t, 0x1fbfb0);
      const v1 = krV(luz, q, c[0], t * 1.25, c[2], 0x1fbfb0);
      const v2 = krV(luz, q, c[0] - tx * t, 0, c[2] - tz * t, 0x1fbfb0);
      const v3 = krV(luz, q, c[0], -t * 1.25, c[2], 0x1fbfb0);
      const vc = krV(luz, q, n[0], 0, n[2], 0xc8fff4);
      krTri(luz, v0, v1, vc); krTri(luz, v1, v2, vc); krTri(luz, v2, v3, vc); krTri(luz, v3, v0, vc);
    }
  }

  // 10) Heridas (invisibles hasta que muere)
  for(let i = 0; i < 12; i++){
    const q = 0.13 + i * 0.062;
    const a = (i * 2.4 + v) % (Math.PI * 2);
    const r = krRadioEn(q);
    krHerida(cuerpo, q, a, r * 1.3, r * 0.85, i + v * 20);
  }

  return { cuerpo, luz };
}

function krCrearMalla(g, material){
  const geo = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(new Float32Array(g.n * 3), 3);
  pos.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', pos);
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.c), 3));
  geo.setIndex(g.idx);

  const seg = new Uint8Array(g.n), fr = new Float32Array(g.n);
  for(let i = 0; i < g.n; i++){
    const x = g.s[i] * KR_N;
    seg[i] = Math.min(KR_N - 1, Math.floor(x));
    fr[i] = x - seg[i];
  }
  const off = new Float32Array(g.o);
  for(const h of g.herida){ off[h.v * 3] = h.ax; off[h.v * 3 + 1] = h.ay; off[h.v * 3 + 2] = h.az; }

  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;   // la forma cambia en cada fotograma
  return { mesh, geo, seg, fr, off, colorBase: new Float32Array(g.c), herida: g.herida, n: g.n };
}

function buildTentaculoKraken(){
  const root = new THREE.Group();
  const raiz = new THREE.Group();
  root.add(raiz);

  const variante = KR.construidos++ % KR_COUNT;
  const geos = krGeometriaTentaculo(variante);

  const matCuerpo = new THREE.MeshStandardMaterial({
    color: 0xffffff, vertexColors: true, flatShading: true,
    roughness: 0.55, metalness: 0.05, side: THREE.DoubleSide
  });
  const matLuz = new THREE.MeshBasicMaterial({color: 0xffffff, vertexColors: true, side: THREE.DoubleSide});

  const cuerpo = krCrearMalla(geos.cuerpo, matCuerpo);
  const luz = krCrearMalla(geos.luz, matLuz);
  cuerpo.mesh.castShadow = true;
  raiz.add(cuerpo.mesh, luz.mesh);

  const columna = {
    p: new Float32Array((KR_N + 1) * 3),   // puntos
    x: new Float32Array((KR_N + 1) * 3),   // eje lateral
    f: new Float32Array((KR_N + 1) * 3),   // eje frontal (ventosas)
    t: new Float32Array((KR_N + 1) * 3),   // tangente
    q: new Float32Array((KR_N + 1) * 3),   // pose de reposo completa
    grosor: 1,
    radio: 0
  };

  root.userData = { h: 118, raiz, variante, cuerpo, luz, columna };
  return root;
}

// =====================================================================
//  ANIMACIÓN: 8 PERSONALIDADES DE REPOSO
//  th = inclinación hacia el Coloso, ph = inclinación lateral
// =====================================================================
const KR_ESTILOS = [
  { nombre: 'serpenteante', giro: 0.55 },
  { nombre: 'látigo',       giro: -0.7 },
  { nombre: 'remolino',     giro: 0.2 },
  { nombre: 'garfio',       giro: 0.9 },
  { nombre: 'acechante',    giro: -0.35 },
  { nombre: 'péndulo',      giro: 0.75 },
  { nombre: 'oleaje',       giro: -0.9 },
  { nombre: 'espiral',      giro: 1.05 }
];
const KR_ATAQUES = ['latigazo', 'estocada', 'barrido', 'mazazo'];
const KR_ATAQUE_DE = [0, 2, 1, 3, 2, 0, 3, 1];

const krAng = { th: 0, ph: 0 };

function krAngulos(v, s, t){
  let th = 0, ph = 0;
  switch(v){
    case 0:
      th = -0.15 + 0.5 * s + 1.3 * s * s * s;
      ph = 0.46 * Math.sin(s * 7 - t * 2.2) * (0.3 + s);
      break;
    case 1: {
      const tiron = Math.pow(Math.max(0, Math.sin(t * 1.5)), 8);
      th = 0.05 + 0.2 * Math.sin(t * 1.1) + s * s * (1.2 + 0.8 * Math.sin(t * 1.7 - s * 3)) - tiron * s * s * 1.1;
      ph = 0.3 * Math.sin(t * 1.3 - s * 2.5) * s;
      break;
    }
    case 2:
      th = -0.05 + 0.7 * s + 0.6 * s * Math.cos(s * 8.5 - t * 2.6);
      ph = 0.62 * s * Math.sin(s * 8.5 - t * 2.6);
      break;
    case 3:
      th = -0.4 + 0.25 * s + (2.6 + 0.35 * Math.sin(t * 1.6)) * Math.pow(s, 2.2);
      ph = 0.16 * Math.sin(t * 1.2 - s * 4) + 0.08 * Math.sin(t * 0.7);
      break;
    case 4:
      th = 0.6 + 0.25 * Math.sin(t * 0.85) - 1.25 * s + 2.0 * s * s * s;
      ph = 0.28 * Math.sin(t * 0.55) * (0.4 + s) + 0.12 * Math.sin(t * 3.1 - s * 5) * s * s;
      break;
    case 5:
      th = -0.12 + 1.25 * s * s + 0.08 * Math.sin(t * 2.7 - s * 3);
      ph = 0.36 * Math.sin(t * 1.35) * (0.3 + s * 0.7) + 0.42 * Math.sin(t * 1.35 - 1.7) * s * s;
      break;
    case 6:
      th = 0.12 + 0.55 * s + 0.6 * Math.sin(t * 2.05 - s * 6.2) * (0.2 + s);
      ph = 0.12 * Math.sin(t * 0.9 + s * 2);
      break;
    default: {
      const rollo = 0.5 + 0.5 * Math.sin(t * 0.8);
      th = -0.2 + Math.pow(s, 2.4) * (1.5 + 2.7 * rollo);
      ph = 0.18 * Math.sin(t * 1.5 - s * 3.2) + 0.1 * Math.sin(t * 0.6);
    }
  }
  krAng.th = th; krAng.ph = ph;
}

// -------------------------- POSES DE ATAQUE ---------------------------
// Curva Bézier desde la base: c1, c2 = control, e = punta. z = hacia delante
const krBz = { c1: [0, 0, 0], c2: [0, 0, 0], e: [0, 0, 0] };

function krPoseAtaque(estilo, p, obj, lado){
  const tx = obj[0], ty = obj[1], tz = obj[2], D = Math.max(20, tz);
  let w1, w2, we, h1, h2, arcoX = 0, arcoY = 0;
  if(estilo === 0){          // latigazo: recoge atrás y azota desde arriba
    w1 = [0, 72, -12]; w2 = [lado * 10, 132, -34]; we = [lado * 16, 98, -52];
    h1 = [0, 82, D * 0.15]; h2 = [tx * 0.6, ty + 62, D * 0.72]; arcoY = 48;
  } else if(estilo === 1){   // estocada: se enrosca en S y sale como lanza
    w1 = [lado * 18, 58, -30]; w2 = [-lado * 22, 100, -18]; we = [0, 66, 4];
    h1 = [0, 46, D * 0.2]; h2 = [tx * 0.7, ty + 8, D * 0.68];
  } else if(estilo === 2){   // barrido lateral
    w1 = [lado * 40, 52, -8]; w2 = [lado * 82, 62, -4]; we = [lado * 70, 48, D * 0.2];
    h1 = [lado * 30, 58, D * 0.2]; h2 = [tx + lado * 52, ty + 6, D * 0.8]; arcoX = lado * 34;
  } else {                   // mazazo: se yergue y cae sobre la cabeza
    w1 = [0, 72, -10]; w2 = [lado * 8, 142, -26]; we = [0, 164, 6];
    h1 = [0, 110, D * 0.08]; h2 = [tx, ty + 70, D * 0.75]; arcoY = 26;
  }

  const ini = 0.45;
  let k = 0, tiemblo = 0;
  if(p >= ini) k = krIn((p - ini) / (KR_P_GOLPE - ini));
  else tiemblo = Math.sin(p * 90) * krSuave((p - 0.2) / 0.25) * 2.2;

  for(let i = 0; i < 3; i++){
    krBz.c1[i] = krMezcla(w1[i], h1[i], k);
    krBz.c2[i] = krMezcla(w2[i], h2[i], k);
    krBz.e[i]  = krMezcla(we[i], obj[i], k);
  }
  const arco = Math.sin(Math.PI * k);
  krBz.e[0] += arco * arcoX + tiemblo;
  krBz.e[1] += arco * arcoY;

  // Peso de la pose frente al reposo (anticipación, golpe, retirada)
  if(p < ini) return krSuave(p / ini);
  if(p < 0.70) return 1;
  return 1 - krSuave((p - 0.70) / 0.30);
}

// =====================================================================
//  COLUMNA + DEFORMACIÓN DE LA MALLA
// =====================================================================
function krColumna(e){
  const k = e.kr, ud = e.mesh.userData, c = ud.columna, v = ud.variante;
  const t = e.t + k.fase;
  const P = c.p, Q = c.q, ds = KR_LARGO / KR_N;

  const dolorK = k.dolor > 0 ? Math.sin(Math.PI * krSuave(1 - k.dolor / KR_T_DOLOR) * 0.92 + 0.12) : 0;
  const agonia = k.muerte >= 0 ? Math.min(1, k.muerte / 0.25) : 0;
  const caida = k.muerte >= 0 ? krSuave(k.muerte / (KR_T_AGONIA + KR_T_HUNDIR)) : 0;
  const espasmo = Math.max(dolorK, agonia);
  const golpe = k.golpeado > 0 ? k.golpeado / 0.35 : 0;

  // 1) Pose de reposo completa (con dolor / agonía superpuestos)
  Q[0] = 0; Q[1] = 0; Q[2] = 0;
  for(let i = 0; i < KR_N; i++){
    const s = (i + 0.5) / KR_N;
    krAngulos(v, s, t);
    let th = krAng.th, ph = krAng.ph;
    if(espasmo > 0){
      th += espasmo * (0.62 * Math.sin(k.reloj * 21 - s * 11 + v) * (0.3 + s) - 0.35 + 1.5 * s * s * s);
      ph += espasmo * 0.66 * Math.sin(k.reloj * 17 - s * 9 + v * 2) * (0.3 + s);
    }
    th += caida * 0.9 * s;
    th -= golpe * 0.45 * Math.sin(golpe * 9) * s;
    ph += golpe * 0.3 * Math.sin(k.reloj * 38 + s * 8) * s;
    ph = clamp(ph, -1.3, 1.3);
    const cp = Math.cos(ph), j = i * 3;
    Q[j + 3] = Q[j] + Math.sin(ph) * ds;
    Q[j + 4] = Math.max(2, Q[j + 1] + cp * Math.cos(th) * ds);
    Q[j + 5] = Q[j + 2] + cp * Math.sin(th) * ds;
  }

  // 2) Peso del ataque
  let w = 0;
  if(k.atk) w = krPoseAtaque(k.atk.estilo, clamp(k.atk.t / KR_DUR_ATAQUE, 0, 1), k.atk.obj, k.atk.lado) * k.atk.peso;

  // 3) Mezcla y emergencia: el tentáculo "repta" saliendo del agujero
  const hundido = (1 - k.sale) * (KR_LARGO + 14);
  const rot = e.rot, cr = Math.cos(rot), sr = Math.sin(rot), lim = A - 16;
  let radio = 0;
  for(let i = 0; i <= KR_N; i++){
    const s = i / KR_N, j = i * 3;
    let x, y, z;
    const u = s * KR_LARGO - hundido;
    if(u <= 0){
      x = 0; y = u; z = 0;
    } else {
      const fi = Math.min(KR_N - 0.0001, u / ds), a = Math.floor(fi), f = fi - a, m = a * 3;
      x = Q[m] + (Q[m + 3] - Q[m]) * f;
      y = Q[m + 1] + (Q[m + 4] - Q[m + 1]) * f;
      z = Q[m + 2] + (Q[m + 5] - Q[m + 2]) * f;
    }
    if(w > 0){
      const n = 1 - s, a = 3 * n * n * s, b = 3 * n * s * s, d = s * s * s;
      const bx = a * krBz.c1[0] + b * krBz.c2[0] + d * krBz.e[0];
      const by = a * krBz.c1[1] + b * krBz.c2[1] + d * krBz.e[1];
      const bz = a * krBz.c1[2] + b * krBz.c2[2] + d * krBz.e[2];
      const onda = Math.sin(s * 10 - k.reloj * 14) * 3 * Math.sin(Math.PI * s);
      x += (bx + onda - x) * w;
      y += (by - y) * w;
      z += (bz - z) * w;
    }
    // Nunca fuera de la arena (se comprueba en coordenadas del mundo)
    let wx = e.x + x * cr + z * sr, wz = e.z - x * sr + z * cr;
    wx = clamp(wx, -lim, lim); wz = clamp(wz, -lim, lim);
    const dx = wx - e.x, dz = wz - e.z;
    P[j] = dx * cr - dz * sr; P[j + 1] = y; P[j + 2] = dx * sr + dz * cr;
    radio = i === 0 ? 0 : Math.max(radio, Math.hypot(P[j], P[j + 2]));
  }
  c.radio = radio;

  // 4) Marcos (transporte paralelo + giro propio de cada tentáculo)
  const T_ = c.t, X = c.x, F = c.f;
  let lx = 1, ly = 0, lz = 0, largo = 0;
  const giroBase = KR_ESTILOS[v].giro;
  // Si mira de espaldas a la cámara, se retuerce para que se vean las ventosas
  const deEspaldas = Math.max(0, -Math.cos(e.rot)) * (giroBase < 0 ? -2.1 : 2.1);
  for(let i = 0; i <= KR_N; i++){
    const j = i * 3, a = Math.max(0, i - 1) * 3, b = Math.min(KR_N, i + 1) * 3;
    let tx = P[b] - P[a], ty = P[b + 1] - P[a + 1], tz = P[b + 2] - P[a + 2];
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl; ty /= tl; tz /= tl;
    if(i > 0) largo += Math.hypot(P[j] - P[j - 3], P[j + 1] - P[j - 2], P[j + 2] - P[j - 1]);
    const d = lx * tx + ly * ty + lz * tz;
    lx -= tx * d; ly -= ty * d; lz -= tz * d;
    let ll = Math.hypot(lx, ly, lz);
    if(ll < 1e-4){ lx = 0; ly = 0; lz = 1; ll = 1; }
    lx /= ll; ly /= ll; lz /= ll;
    const fx0 = ly * tz - lz * ty, fy0 = lz * tx - lx * tz, fz0 = lx * ty - ly * tx;
    const s = i / KR_N;
    const giro = (giroBase * (0.45 + s * 0.75) + deEspaldas * (0.3 + s * 0.7) + 0.22 * Math.sin(t * 0.9 - s * 3)) * (1 - w);
    const cg = Math.cos(giro), sg = Math.sin(giro);
    T_[j] = tx; T_[j + 1] = ty; T_[j + 2] = tz;
    X[j] = lx * cg + fx0 * sg; X[j + 1] = ly * cg + fy0 * sg; X[j + 2] = lz * cg + fz0 * sg;
    F[j] = fx0 * cg - lx * sg; F[j + 1] = fy0 * cg - ly * sg; F[j + 2] = fz0 * cg - lz * sg;
  }
  // Estirar y aplastar: si se alarga, se adelgaza
  c.grosor = clamp(Math.sqrt(KR_LARGO / Math.max(1, largo)), 0.68, 1.12);
}

function krDeformar(parte, c, grosor, t, e){
  const pos = parte.geo.attributes.position, a = pos.array;
  const { seg, fr, off, n } = parte;
  const P = c.p, X = c.x, F = c.f, T_ = c.t;
  const cr = Math.cos(e.rot), sr = Math.sin(e.rot), lim = A - 1.5;
  // Solo cerca de un muro hace falta revisar vértice por vértice
  const cerca = Math.max(Math.abs(e.x), Math.abs(e.z)) + c.radio + 40 > lim;
  for(let i = 0; i < n; i++){
    const j = seg[i] * 3, f = fr[i], k = i * 3;
    // Peristalsis: un bulto suave que sube por el tentáculo
    const g = grosor * (1 + 0.055 * Math.sin((seg[i] + f) * 0.55 - t * 4.2));
    const x = off[k] * g, y = off[k + 1], z = off[k + 2] * g;
    for(let q = 0; q < 3; q++){
      const m = j + q, m2 = m + 3;
      a[k + q] = P[m] + (P[m2] - P[m]) * f
               + (X[m] + (X[m2] - X[m]) * f) * x
               + (T_[m] + (T_[m2] - T_[m]) * f) * y
               + (F[m] + (F[m2] - F[m]) * f) * z;
    }
    if(cerca){
      const wx = e.x + a[k] * cr + a[k + 2] * sr, wz = e.z - a[k] * sr + a[k + 2] * cr;
      if(wx > lim || wx < -lim || wz > lim || wz < -lim){
        const dx = clamp(wx, -lim, lim) - e.x, dz = clamp(wz, -lim, lim) - e.z;
        a[k] = dx * cr - dz * sr;
        a[k + 2] = dx * sr + dz * cr;
      }
    }
  }
  pos.needsUpdate = true;
}

// Posición mundial de un punto de la columna (0..1)
const krPm = { x: 0, y: 0, z: 0 };
function krPuntoMundo(e, s){
  const P = e.mesh.userData.columna.p, j = Math.round(s * KR_N) * 3;
  const cr = Math.cos(e.rot), sr = Math.sin(e.rot);
  krPm.x = e.x + P[j] * cr + P[j + 2] * sr;
  krPm.y = P[j + 1];
  krPm.z = e.z - P[j] * sr + P[j + 2] * cr;
  return krPm;
}

// Morado progresivo y heridas que se abren
function krHerir(parte, tinte, apertura){
  const col = parte.geo.attributes.color, a = col.array, base = parte.colorBase;
  const morado = [0.36, 0.13, 0.50];
  for(let i = 0; i < parte.n * 3; i += 3){
    const lum = 0.55 + (base[i] + base[i + 1] + base[i + 2]) * 0.5;
    for(let q = 0; q < 3; q++) a[i + q] = krMezcla(base[i + q], Math.min(1, morado[q] * lum), tinte * 0.88);
  }
  const off = parte.off;
  for(const h of parte.herida){
    const k = h.v * 3;
    for(let q = 0; q < 3; q++) a[k + q] = base[k + q];
    off[k]     = krMezcla(h.ax, h.x, apertura);
    off[k + 1] = krMezcla(h.ay, h.y, apertura);
    off[k + 2] = krMezcla(h.az, h.z, apertura);
  }
  col.needsUpdate = true;
}

// =====================================================================
//  CHARCOS (agujeros de agua)
// =====================================================================
function krGeoPlana(tris){
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tris), 3));
  return geo;
}

function krAnillo(r0, r1, lados, y, irregular){
  const v = [];
  const pt = (i, r, k) => {
    const n = i % lados, a = n / lados * Math.PI * 2;
    const rr = r * (1 + (krRuido(n * 7 + k) - 0.5) * irregular);
    return [Math.cos(a) * rr, y, Math.sin(a) * rr];
  };
  for(let i = 0; i < lados; i++){
    const a = pt(i, r0, 1), b = pt(i + 1, r0, 1), c = pt(i, r1, 2), d = pt(i + 1, r1, 2);
    v.push(...a, ...c, ...b, ...b, ...c, ...d);
  }
  return krGeoPlana(v);
}

function krGeoRemolino(){
  const v = [], R = KR_RADIO_CHARCO;
  for(let brazo = 0; brazo < 4; brazo++){
    for(let i = 0; i < 9; i++){
      const p = k => {
        const u = k / 9, a = brazo * Math.PI / 2 + u * 2.6, r = R * (0.88 - u * 0.5);
        const ancho = 2.4 * Math.sin(Math.PI * u) + 0.15;
        return [[Math.cos(a) * r, 1.25, Math.sin(a) * r], [Math.cos(a) * (r - ancho), 1.25, Math.sin(a) * (r - ancho)]];
      };
      const [a, b] = p(i), [c, d] = p(i + 1);
      v.push(...a, ...c, ...b, ...b, ...c, ...d);
    }
  }
  return krGeoPlana(v);
}

function krGeoRocas(){
  const g = krGeoNueva(), R = KR_RADIO_CHARCO;
  for(let i = 0; i < 17; i++){
    const a = i / 17 * Math.PI * 2 + krRuido(i) * 0.2;
    const r = R + 1 + krRuido(i * 3) * 2.5, t = 1.8 + krRuido(i * 5) * 2.2;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    krPieza(g, 0, [x, 0, z], [x * 1.04, t * 1.25, z * 1.04], t, t * 0.25, 4,
      krRuido(i * 11) > 0.5 ? 0x5b5146 : 0x6f665a, 0x9a9184);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(g.o), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.c), 3));
  geo.setIndex(g.idx);
  return geo;
}

function krCrearCharco(lote, x, z){
  const plano = (color, opacidad) => new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: opacidad, depthWrite: false, side: THREE.DoubleSide
  });
  const mats = {
    fondo: plano(0x03131f, 0.96),
    agua: plano(0x1c7fa6, 0.72),
    espuma: plano(0xc9f6ff, 0.8),
    onda: plano(0x8fe6ff, 0.5),
    onda2: plano(0x8fe6ff, 0.5),
    roca: new THREE.MeshStandardMaterial({
      vertexColors: true, flatShading: true, roughness: 0.95, metalness: 0,
      transparent: true, side: THREE.DoubleSide
    })
  };
  const g = lote.geos;
  const grupo = new THREE.Group();
  const fondo = new THREE.Mesh(g.fondo, mats.fondo);
  const agua = new THREE.Mesh(g.agua, mats.agua);
  const remolino = new THREE.Mesh(g.remolino, mats.espuma);
  const onda = new THREE.Mesh(g.onda, mats.onda);
  const onda2 = new THREE.Mesh(g.onda, mats.onda2);
  const rocas = new THREE.Mesh(g.rocas, mats.roca);
  fondo.renderOrder = 1; agua.renderOrder = 2; remolino.renderOrder = 3;
  grupo.add(fondo, agua, remolino, onda, onda2, rocas);
  grupo.position.set(x, 0, z);
  grupo.scale.set(0.01, 1, 0.01);
  scene.add(grupo);
  return { grupo, mats, remolino, onda, onda2, rocas };
}

function krAnimarCharco(e){
  const k = e.kr, c = k.charco;
  if(!c) return;
  const t = k.reloj;
  let esc = krBack(t / 0.55), alfa = 1;
  if(k.muerte >= 0){
    const hundido = k.muerte - KR_T_AGONIA - KR_T_HUNDIR;
    if(hundido > KR_T_CHARCO_FIN){
      const f = clamp((hundido - KR_T_CHARCO_FIN) / KR_T_CHARCO_FADE, 0, 1);
      esc *= 1 - krIn(f) * 0.85;
      alfa = 1 - f;
    }
    // El agua se contamina de morado
    c.mats.agua.color.setHex(k.muerte > 0.5 ? 0x4b2378 : 0x1c7fa6);
  }
  c.grupo.scale.set(Math.max(0.01, esc), Math.max(0.01, Math.min(1, esc)), Math.max(0.01, esc));
  c.remolino.rotation.y = -t * (k.sale > 0 && k.sale < 1 ? 5.5 : 1.5) - k.fase;
  for(const [malla, mat, des] of [[c.onda, c.mats.onda, 0], [c.onda2, c.mats.onda2, 0.5]]){
    const f = (t * 0.7 + des + k.fase) % 1;
    malla.scale.set(0.45 + f * 0.7, 1, 0.45 + f * 0.7);
    mat.opacity = 0.65 * (1 - f) * alfa;
  }
  c.mats.fondo.opacity = 0.96 * alfa;
  c.mats.agua.opacity = (0.66 + 0.07 * Math.sin(t * 2.3 + k.fase)) * alfa;
  c.mats.espuma.opacity = 0.75 * alfa;
  c.mats.roca.opacity = alfa;
}

// =====================================================================
//  PARTÍCULAS (una sola malla instanciada por invocación)
//  tipos: 0 agua, 1 tinta, 2 burbuja, 3 roca, 4 icor/chispa
// =====================================================================
function krCrearLote(){
  const geoPart = new THREE.OctahedronGeometry(1, 0);
  const matPart = new THREE.MeshBasicMaterial({color: 0xffffff});
  const malla = new THREE.InstancedMesh(geoPart, matPart, KR_MAX_PART);
  malla.frustumCulled = false;

  const lote = {
    malla, geoPart, matPart, miembros: new Set(), cuadro: -1, sig: 0, activas: 0,
    part: [],
    m: new THREE.Matrix4(), p: new THREE.Vector3(), e: new THREE.Euler(),
    q: new THREE.Quaternion(), s: new THREE.Vector3(), col: new THREE.Color(),
    geos: {
      fondo: krAnillo(0.1, KR_RADIO_CHARCO * 0.93, 13, 0.45, 0.14),
      agua: krAnillo(9, KR_RADIO_CHARCO, 13, 0.85, 0.2),
      remolino: krGeoRemolino(),
      onda: krAnillo(KR_RADIO_CHARCO * 0.8, KR_RADIO_CHARCO * 0.88, 14, 1.45, 0.08),
      rocas: krGeoRocas()
    }
  };
  lote.s.set(0, 0, 0);
  lote.m.compose(lote.p, lote.q, lote.s);
  for(let i = 0; i < KR_MAX_PART; i++){
    lote.part.push({x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, t: 0, dur: 1, tam: 0, tipo: 0});
    malla.setMatrixAt(i, lote.m);
    malla.setColorAt(i, lote.col);
  }
  scene.add(malla);
  return lote;
}

function krEmitir(lote, tipo, x, y, z, vx, vy, vz, tam, dur, color){
  const i = lote.sig;
  lote.sig = (lote.sig + 1) % KR_MAX_PART;
  const p = lote.part[i];
  p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz;
  p.tam = tam; p.dur = dur; p.t = dur; p.tipo = tipo;
  lote.col.setHex(color);
  lote.malla.setColorAt(i, lote.col);
  if(lote.malla.instanceColor) lote.malla.instanceColor.needsUpdate = true;
}

function krSalpicar(lote, x, z, n, fuerza, radio){
  const colores = [0x2f9fc4, 0x6fd3ee, 0xd8fbff];
  for(let i = 0; i < n; i++){
    const a = rnd(0, Math.PI * 2), r = rnd(radio * 0.3, radio), v = rnd(0.3, 1);
    krEmitir(lote, 0, x + Math.cos(a) * r, 2, z + Math.sin(a) * r,
      Math.cos(a) * v * fuerza * 0.45, rnd(0.6, 1.4) * fuerza, Math.sin(a) * v * fuerza * 0.45,
      rnd(1, 2.8), rnd(0.5, 1.0), colores[i % 3]);
  }
}

function krPiedras(lote, x, z, n){
  for(let i = 0; i < n; i++){
    const a = rnd(0, Math.PI * 2);
    krEmitir(lote, 3, x + Math.cos(a) * 20, 3, z + Math.sin(a) * 20,
      Math.cos(a) * rnd(12, 34), rnd(35, 80), Math.sin(a) * rnd(12, 34),
      rnd(1.4, 3), rnd(0.8, 1.3), i % 2 ? 0x6f665a : 0x4f6b38);
  }
}

function krTinta(lote, x, y, z, n, radio){
  const colores = [0x1a0826, 0x341048, 0x52196a];
  for(let i = 0; i < n; i++){
    const a = rnd(0, Math.PI * 2), r = rnd(0, radio);
    krEmitir(lote, 1, x + Math.cos(a) * r, y + rnd(0, 6), z + Math.sin(a) * r,
      Math.cos(a) * rnd(3, 18), rnd(8, 30), Math.sin(a) * rnd(3, 18),
      rnd(2.5, 5.5), rnd(0.8, 1.6), colores[i % 3]);
  }
}

function krActualizarLote(lote, dt){
  if(lote.cuadro === T) return;      // solo una vez por fotograma
  lote.cuadro = T;
  const lim = A - 7;
  let vivas = 0;
  for(let i = 0; i < KR_MAX_PART; i++){
    const p = lote.part[i];
    if(p.t <= 0) continue;
    p.t -= dt;
    if(p.tipo === 1){ p.vx *= 1 - 2 * dt; p.vz *= 1 - 2 * dt; p.vy *= 1 - 1.2 * dt; }
    else if(p.tipo === 2){ p.vx = Math.sin(p.t * 14 + i) * 3; }
    else p.vy -= 160 * dt;
    p.x = clamp(p.x + p.vx * dt, -lim, lim);
    p.z = clamp(p.z + p.vz * dt, -lim, lim);
    p.y += p.vy * dt;
    if(p.tipo === 3 && p.y < 1.5){ p.y = 1.5; p.vy = Math.abs(p.vy) * 0.35; p.vx *= 0.6; p.vz *= 0.6; }
    else if((p.tipo === 0 || p.tipo === 4) && p.y < 0){ p.t = 0; }

    const f = clamp(1 - p.t / p.dur, 0, 1);
    let tam = p.tam * (1 - f * f);
    if(p.tipo === 1) tam = p.tam * (0.6 + f * 1.3) * (1 - krIn(f));
    if(p.t <= 0){ tam = 0; } else vivas++;
    lote.p.set(p.x, p.y, p.z);
    lote.e.set(i + p.t * 4, i * 2 + p.t * 3, 0);
    lote.q.setFromEuler(lote.e);
    const alto = p.tipo === 0 ? 1.45 : 1;   // gotas alargadas
    lote.s.set(tam, tam * alto, tam);
    lote.m.compose(lote.p, lote.q, lote.s);
    lote.malla.setMatrixAt(i, lote.m);
  }
  if(vivas > 0 || lote.activas > 0) lote.malla.instanceMatrix.needsUpdate = true;
  lote.activas = vivas;
}

function krLiberarLote(lote){
  scene.remove(lote.malla);
  if(lote.malla.dispose) lote.malla.dispose();
  lote.geoPart.dispose();
  lote.matPart.dispose();
  for(const k in lote.geos) lote.geos[k].dispose();
  if(KR.lote === lote) KR.lote = null;
}

// =====================================================================
//  REGISTRO: un solo mensaje del Kraken (sin tocar game.js ni coloso.js)
// =====================================================================
function krFiltrarRegistro(){
  if(window._KR_LOG_FILTRADO || typeof window.log !== 'function') return;
  window._KR_LOG_FILTRADO = true;
  const original = window.log;
  window.log = function(txt){
    const s = String(txt);
    if(s.indexOf('🐙 El Kraken es Invocado') === 0) return original(KR_MENSAJE);
    if(s.indexOf(KR_NOMBRE) >= 0 && (s.indexOf('🏆') === 0 || s.indexOf('⚡') === 0)) return;
    if(s.indexOf('💥 Pisotón') === 0 && T - KR.ultimoVivo < 0.25 &&
       !ents.some(o => o.tipo === 'unidad' && !o.volador && o.key !== 'kraken')) return;
    return original(txt);
  };
}

// =====================================================================
//  ATAQUE
// =====================================================================
function krObjetivo(e, obj, estilo){
  const dx = npc.x - e.x, dz = npc.z - e.z, d = Math.hypot(dx, dz) || 1;
  const alcance = clamp(d - 17, 20, KR_ALCANCE_VISUAL);
  const lx = dx / d * alcance, lz = dz / d * alcance;
  const cr = Math.cos(e.rot), sr = Math.sin(e.rot);
  obj[0] = lx * cr - lz * sr;
  obj[1] = estilo === 3 ? 114 : 62;
  obj[2] = lx * sr + lz * cr;
}

function krIniciarAtaque(e){
  const estilo = KR_ATAQUE_DE[e.mesh.userData.variante];
  e.cd = e.rate;
  e.kr.atk = { t: 0, estilo, peso: 1, hecho: false, cancelado: false,
               lado: Math.random() < 0.5 ? -1 : 1, obj: [0, 0, 0] };
  krObjetivo(e, e.kr.atk.obj, estilo);
  if(estilo === 3){
    // Aviso: sombra que se cierra sobre el Coloso antes del mazazo
    const m = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 28),
      new THREE.MeshBasicMaterial({color: 0x56f0dc, transparent: true, side: THREE.DoubleSide, depthWrite: false}));
    m.rotation.x = -Math.PI / 2;
    m.position.set(npc.x, 2, npc.z);
    addFx(m, KR_DUR_ATAQUE * KR_P_GOLPE, (r, p) => {
      r.position.set(npc.x, 2, npc.z);
      r.scale.setScalar(52 - 36 * p);
      r.material.opacity = 0.25 + 0.7 * p;
    });
  }
}

function krImpacto(e){
  const k = e.kr, pt = krPuntoMundo(e, 1);
  const hx = pt.x, hy = pt.y, hz = pt.z;
  hurtNpc(e.dmg);
  const fuerte = k.atk.estilo === 3;
  boom(hx, hy, hz, fuerte ? 24 : 16, 0x8ff4ff, 0.24);
  boom(hx, hy, hz, fuerte ? 14 : 9, 0xc81e3a, 0.3);
  ring(npc.x, npc.z, fuerte ? 56 : 34, fuerte ? 0x56f0dc : 0x9e1b24);
  for(let i = 0; i < 9; i++){
    krEmitir(k.lote, 4, hx, hy, hz, rnd(-45, 45), rnd(5, 60), rnd(-45, 45),
      rnd(1.2, 2.6), rnd(0.35, 0.6), i % 2 ? 0x8ff4ff : 0xffffff);
  }
  shake = Math.max(shake, fuerte ? 0.28 : 0.14);
}

// =====================================================================
//  DEFINICIÓN DE LA ENTIDAD
// =====================================================================
window.ENTIDADES.kraken = {
  nombre: KR_NOMBRE,
  alias: [
    'kraken', 'pulpo', 'octopus', 'tentaculos', 'tentaculo',
    'calamar gigante', 'monstruo marino'
  ],
  descripcion: '8 tentáculos rojo oscuro con ventosas que se articulan hasta tocar al Coloso',
  tipo: 'unidad', fijo: true, count: KR_COUNT, spawnPadding: 44,
  hp: 1800, dmg: 15, rate: 1.4, rng: 220, spd: 0, r: 26,
  build: buildTentaculoKraken,

  init(e, i = 0){
    krFiltrarRegistro();
    if(i === 0 || !KR.lote){
      window._KR_POSICIONES.length = 0;
      generarPosicionesKraken();
      KR.lote = krCrearLote();
    }
    const lote = KR.lote;
    const pos = window._KR_POSICIONES.shift() || krPosicionAleatoria();
    e.x = pos.x;
    e.z = pos.z;
    e.mesh.position.set(e.x, 0, e.z);
    e.mesh.visible = false;
    window._KR_OCUPADAS.push({x: pos.x, z: pos.z});

    // Orden de salida barajado: nunca salen dos a la vez
    if(i === 0 || !lote.orden){
      lote.orden = [0, 1, 2, 3, 4, 5, 6, 7];
      for(let a = lote.orden.length - 1; a > 0; a--){
        const b = Math.floor(Math.random() * (a + 1));
        [lote.orden[a], lote.orden[b]] = [lote.orden[b], lote.orden[a]];
      }
    }

    e.rot = Math.atan2(npc.x - e.x, npc.z - e.z);
    e.kr = {
      lote,
      reloj: 0,
      fase: rnd(0, Math.PI * 2),
      retardo: KR_T_CHARCOS + lote.orden[i % KR_COUNT] * (KR_T_ESCALONADO / (KR_COUNT - 1)),
      sale: 0, brotado: false, activo: false,
      atk: null, dolor: 0, golpeado: 0, muerte: -1,
      hpPrevio: e.hp, goteo: 0,
      charco: krCrearCharco(lote, e.x, e.z)
    };
    lote.miembros.add(e);

    // Intocable durante la entrada
    e.invulnerable = true;
    e.ignoradoPorColoso = true;
    e.cd = 0;

    ring(e.x, e.z, 40, 0x6fd3ee);
    krSalpicar(lote, e.x, e.z, 7, 40, 18);
  },

  update(e, dt){
    const k = e.kr;
    if(!k) return;
    e.busy = true;
    const ud = e.mesh.userData, lote = k.lote;
    dt = Math.min(dt, 0.05);
    k.reloj += dt;

    // 1) Entrada escalonada
    if(k.muerte < 0){
      const s = clamp((k.reloj - k.retardo) / KR_T_SALIDA, 0, 1);
      k.sale = krOut(s);
      if(!k.brotado){
        // Burbujas de aviso, cada vez más intensas
        const aviso = clamp(k.reloj / k.retardo, 0, 1);
        if(Math.random() < dt * (3 + 22 * aviso * aviso)){
          const a = rnd(0, Math.PI * 2), r = rnd(0, 17);
          krEmitir(lote, 2, e.x + Math.cos(a) * r, 1, e.z + Math.sin(a) * r,
            0, rnd(8, 22), 0, rnd(0.9, 2.3), rnd(0.35, 0.7), 0xc9f6ff);
        }
        if(k.reloj >= k.retardo){
          k.brotado = true;
          e.mesh.visible = true;
          ring(e.x, e.z, 50, 0xc9f6ff);
          krSalpicar(lote, e.x, e.z, 22, 95, 20);
          krPiedras(lote, e.x, e.z, 6);
          shake = Math.max(shake, 0.2);
        }
      } else if(s < 1 && Math.random() < dt * 30){
        krSalpicar(lote, e.x, e.z, 1, 55, 17);
      }
      if(!k.activo && k.reloj >= KR_T_INTRO){
        k.activo = true;
        e.invulnerable = false;
        e.ignoradoPorColoso = false;
        e.cd = rnd(0.2, 1.2);
      }
    }

    // 2) Reacción al daño
    if(e.hp < k.hpPrevio && k.muerte < 0){
      k.golpeado = 0.35;
      const p = krPuntoMundo(e, 0.5);
      for(let i = 0; i < 6; i++){
        krEmitir(lote, 4, p.x, p.y, p.z, rnd(-35, 35), rnd(0, 45), rnd(-35, 35),
          rnd(1, 2.2), rnd(0.3, 0.6), 0x8a1430);
      }
    }
    k.hpPrevio = e.hp;
    k.golpeado = Math.max(0, k.golpeado - dt);
    k.dolor = Math.max(0, k.dolor - dt);

    // 3) Mirada y ataque
    const dx = npc.x - e.x, dz = npc.z - e.z, dist = Math.hypot(dx, dz);
    const mira = Math.atan2(dx, dz);

    if(k.muerte < 0){
      KR.ultimoVivo = T;
      if(k.activo && !npc.dead && !k.atk && k.dolor <= 0 && e.cd <= 0 && dist <= KR_MAX_REACH + 35){
        krIniciarAtaque(e);
      }
      e.rot = turn(e.rot, mira, Math.min(1, dt * (k.atk ? 12 : 2.2)));
    }

    if(k.atk){
      const a = k.atk;
      a.t += dt;
      const p = a.t / KR_DUR_ATAQUE;
      if(a.cancelado || (npc.dead && !a.hecho)) a.peso = Math.max(0, a.peso - dt * 4);
      if(!a.hecho && !a.cancelado) krObjetivo(e, a.obj, a.estilo);
      if(p >= 1 || a.peso <= 0) k.atk = null;
    }

    // 4) Muerte: agonía -> hundimiento -> charco -> fin
    if(k.muerte >= 0){
      k.muerte += dt;
      if(k.muerte < 0.75){
        const tinte = krSuave(k.muerte / 0.6), abre = krBack(k.muerte / 0.45);
        krHerir(ud.cuerpo, tinte, abre);
        krHerir(ud.luz, tinte, 0);
      }
      const hund = clamp((k.muerte - KR_T_AGONIA) / KR_T_HUNDIR, 0, 1);
      k.sale = 1 - krSuave(hund);
      if(hund < 1){
        k.goteo -= dt;
        if(k.goteo <= 0){
          k.goteo = 0.05;
          const p = krPuntoMundo(e, rnd(0.2, 0.95));
          if(p.y > 2) krEmitir(lote, 4, p.x + rnd(-7, 7), p.y, p.z + rnd(-7, 7),
            rnd(-8, 8), rnd(-5, 14), rnd(-8, 8), rnd(1.3, 2.8), rnd(0.5, 0.9), 0x9a2fc0);
          if(hund > 0) krTinta(lote, e.x, 2, e.z, 1, 16);
        }
      } else if(e.mesh.visible){
        e.mesh.visible = false;
        ring(e.x, e.z, 44, 0x7a2fa8);
        krTinta(lote, e.x, 3, e.z, 16, 14);
        krSalpicar(lote, e.x, e.z, 14, 60, 18);
      }
    }

    // 5) Dibujo
    if(e.mesh.visible){
      krColumna(e);
      const c = ud.columna;
      krDeformar(ud.cuerpo, c, c.grosor, e.t + k.fase, e);
      krDeformar(ud.luz, c, c.grosor, e.t + k.fase, e);

      // Destello al recibir daño
      const flash = k.golpeado / 0.35;
      ud.cuerpo.mesh.material.emissive.setRGB(flash * 0.55, flash * 0.3, flash * 0.3);

      // Las luces abisales pulsan y se encienden al preparar el golpe
      let brillo = 0.65 + 0.25 * Math.sin(k.reloj * 3 + k.fase);
      if(k.atk && k.atk.t < KR_DUR_ATAQUE * KR_P_GOLPE) brillo = 0.8 + k.atk.t * 1.3;
      if(k.muerte >= 0) brillo = Math.max(0.12, 0.9 - k.muerte * 0.7) * (Math.random() < 0.3 ? 0.4 : 1);
      ud.luz.mesh.material.color.setRGB(brillo, brillo, brillo);

      // Impacto (con la columna ya actualizada, la punta está en su sitio)
      const a = k.atk;
      if(a && !a.hecho && !a.cancelado && !npc.dead){
        if(a.t >= KR_DUR_ATAQUE * KR_P_GOLPE){
          a.hecho = true;
          krImpacto(e);
        } else if(Math.random() < dt * 22){
          const p = krPuntoMundo(e, 1);
          krEmitir(lote, 2, p.x + rnd(-8, 8), p.y + rnd(-8, 8), p.z + rnd(-8, 8),
            0, rnd(4, 14), 0, rnd(0.8, 1.8), 0.3, 0x56f0dc);
        }
      }
    }

    krAnimarCharco(e);
    krActualizarLote(lote, dt);

    // Las etiquetas y efectos ya se ocultan solos; aquí se retira el cuerpo
    if(k.muerte >= KR_T_AGONIA + KR_T_HUNDIR + KR_T_CHARCO_FIN + KR_T_CHARCO_FADE){
      dropEnt(e);
    }
  },

  // game.js lo llama al llegar a 0 de vida; true = "yo me encargo"
  onBeforeKill(e){
    const k = e.kr;
    if(!k) return false;
    if(k.muerte >= 0) return true;
    k.muerte = 0;
    k.atk = null;
    k.golpeado = 0.35;
    e.invulnerable = true;
    e.ignoradoPorColoso = true;
    e.hpRespaldo = 0;            // evita que game.js le devuelva la vida

    let quedan = 0;
    for(const o of k.lote.miembros){
      if(o === e || o.kr.muerte >= 0) continue;
      quedan++;
      o.kr.dolor = KR_T_DOLOR;
      if(o.kr.atk) o.kr.atk.cancelado = true;
      o.cd = Math.max(o.cd, KR_T_DOLOR);
    }

    const p = krPuntoMundo(e, 0.55);
    const px = p.x, py = p.y, pz = p.z;
    boom(px, py, pz, 34, 0xa83cff, 0.5);
    ring(e.x, e.z, 48, 0xa83cff);
    krTinta(k.lote, px, py, pz, 16, 9);
    shake = Math.max(shake, 0.32);
    if(quedan === 0){            // el último: estallido de tinta abisal
      boom(e.x, 30, e.z, 70, 0x3a0b52, 0.9);
      ring(e.x, e.z, 100, 0x56f0dc);
      krTinta(k.lote, e.x, 14, e.z, 55, 26);
      shake = Math.max(shake, 0.6);
    }
    return true;
  },

  onDestroy(e){
    const k = e.kr;
    if(!k) return;
    e.kr = null;
    if(k.charco){
      scene.remove(k.charco.grupo);
      for(const n in k.charco.mats) k.charco.mats[n].dispose();
      k.charco = null;
    }
    const ud = e.mesh.userData;
    for(const parte of [ud.cuerpo, ud.luz]){
      parte.geo.dispose();
      parte.mesh.material.dispose();
    }
    if(e.lab && e.lab.material) e.lab.material.dispose();
    const i = window._KR_OCUPADAS.findIndex(p => p.x === e.x && p.z === e.z);
    if(i >= 0) window._KR_OCUPADAS.splice(i, 1);
    k.lote.miembros.delete(e);
    if(k.lote.miembros.size === 0) krLiberarLote(k.lote);
  },

  info(e){
    const k = e.kr;
    if(!k) return 'rojo oscuro + ventosas';
    if(k.muerte >= 0) return 'herido, hundiéndose';
    if(!k.activo) return 'emergiendo de las profundidades';
    if(k.atk) return 'ataque: ' + KR_ATAQUES[k.atk.estilo];
    return 'movimiento ' + KR_ESTILOS[e.mesh.userData.variante].nombre;
  }
};

// =====================================================================
//  POSICIONES ÚNICAS REPARTIDAS POR LA ARENA
// =====================================================================
function generarPosicionesKraken(){
  if(typeof ents !== 'undefined' && ents){
    window._KR_OCUPADAS = window._KR_OCUPADAS.filter(p =>
      ents.some(o => o.key === 'kraken' && Math.hypot(o.x - p.x, o.z - p.z) < 12));
  }

  const generadas = [];
  const sector = Math.PI * 2 / KR_COUNT;
  const inicio = rnd(0, Math.PI * 2);

  for(let i = 0; i < KR_COUNT; i++){
    let mejor = null, puntos = -Infinity;
    const centro = inicio + i * sector;
    for(let intento = 0; intento < 90; intento++){
      const ang = intento < 30 ? centro + rnd(-sector * 0.55, sector * 0.55) : rnd(0, Math.PI * 2);
      const rad = rnd(KR_MIN_RADIUS, KR_MAX_RADIUS);
      const x = clamp(npc.x + Math.cos(ang) * rad, -A + KR_PAD, A - KR_PAD);
      const z = clamp(npc.z + Math.sin(ang) * rad, -A + KR_PAD, A - KR_PAD);

      let sep = 999;
      for(const o of generadas) sep = Math.min(sep, Math.hypot(x - o.x, z - o.z));
      for(const o of window._KR_OCUPADAS) sep = Math.min(sep, Math.hypot(x - o.x, z - o.z));
      const alColoso = Math.hypot(x - npc.x, z - npc.z);
      let dif = Math.atan2(z - npc.z, x - npc.x) - centro;
      dif = Math.atan2(Math.sin(dif), Math.cos(dif));

      const valor = Math.min(sep, KR_MIN_SEP) * 4 - Math.abs(dif) * 25
                  - Math.max(0, KR_MIN_RADIUS - alColoso) * 3;
      if(valor > puntos){ puntos = valor; mejor = {x, z}; }
      if(sep >= KR_MIN_SEP && alColoso >= KR_MIN_RADIUS && Math.abs(dif) < sector * 0.6) break;
    }
    generadas.push(mejor);
  }

  window._KR_POSICIONES = generadas;
}

// Respaldo por si init se llamara sin posiciones reservadas
function krPosicionAleatoria(){
  const ang = rnd(0, Math.PI * 2);
  const rad = rnd(KR_MIN_RADIUS, KR_MAX_RADIUS);
  return {
    x: clamp(npc.x + Math.cos(ang) * rad, -A + KR_PAD, A - KR_PAD),
    z: clamp(npc.z + Math.sin(ang) * rad, -A + KR_PAD, A - KR_PAD)
  };
}
