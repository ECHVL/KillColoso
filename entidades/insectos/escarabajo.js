// =====================================================================
//  ENTIDAD: ESCARABAJO (verde, ciervo volante o hércules, al azar)
//  Emerge lejos del Coloso, espera 1 s, camina con marcha en trípode y
//  ataca con 2 movimientos propios de su especie. No vuela.
//  Al morir queda patas arriba, patalea y se hunde.
//  Compatible con Three.js r128.
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

// ---------- AJUSTES ----------
const ES_HP = 1650, ES_DANO = 65, ES_CADA = 1;       // vida, daño por golpe y segundos entre golpes
const ES_VEL = 65;                                   // velocidad (cucaracha 34, tarántula 60)
const ES_GIRO = 2.4;                                 // giro máximo (radianes/s)
const ES_MURO = 60;                                  // margen con los muros
const ES_LEJOS = 140;                                // distancia mínima al Coloso al aparecer
const ES_SALIR = 1.4, ES_QUIETO = 1;                 // entrada: emerge y espera
const ES_VUELCO = 0.6, ES_PATALEO = 2, ES_INMOVIL = 2, ES_HUNDE = 1.6;  // muerte
const ES_ATAQUE = 0.8, ES_IMPACTO = 0.55;            // duración del ataque y momento del golpe
// distancia de ataque según lo largo de la cabeza: verde, ciervo, hércules
const ES_DIST = [62, 80, 92];
const ES_TIPOS = ['verde', 'ciervo', 'hercules'];
const ES_GUARDADO = 'coloso_escarabajo_ultimo';      // recuerda la última variante entre partidas

// ---------- utilidades ----------
const esS = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const esMix = (a, b, k) => a + (b - a) * k;
const esAzar = (a, b = 0) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
function esRuido(x, y){
  const i = Math.floor(x), j = Math.floor(y), u = esS(x - i), v = esS(y - j);
  return esMix(esMix(esAzar(i, j), esAzar(i + 1, j), u), esMix(esAzar(i, j + 1), esAzar(i + 1, j + 1), u), v);
}
const esRGB = h => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];
const esTono = (a, b, k) => { k = clamp(k, 0, 1); return [esMix(a[0], b[0], k), esMix(a[1], b[1], k), esMix(a[2], b[2], k)]; };
const esNodo = (p, x, y, z) => { const n = new THREE.Group(); n.position.set(x, y, z); p.add(n); return n; };
function esClaves(x, c){
  for(let i = 1; i < c.length; i++) if(x <= c[i][0]) return esMix(c[i - 1][1], c[i][1], esS((x - c[i - 1][0]) / (c[i][0] - c[i - 1][0])));
  return c[c.length - 1][1];
}
// curva suave que pasa por los puntos de control
function esCurva(p, u){
  const n = p.length - 1, i = Math.min(n - 1, Math.floor(u * n)), t = u * n - i;
  const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(n, i + 2)];
  return b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t));
}
// junta muchas piezas en una sola malla (menos trabajo para el teléfono)
function esUnir(piezas, mat){
  const pos = [], col = [], idx = [];
  for(const g of piezas){
    const n = pos.length / 3;
    for(const v of g.pos) pos.push(v);
    for(const v of g.col) col.push(v);
    for(const v of g.idx) idx.push(v + n);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  return m;
}
// superficie cerrada alrededor de una columna: punto(u, v) y color(u, v, punto)
function esPiel(nu, nv, punto, color){
  const pos = [], col = [], idx = [];
  for(let i = 0; i <= nu; i++) for(let j = 0; j < nv; j++){
    const u = i / nu, v = j / nv * Math.PI * 2, p = punto(u, v);
    pos.push(...p); col.push(...color(u, v, p));
  }
  for(let i = 0; i < nu; i++) for(let j = 0; j < nv; j++){
    const a = i * nv + j, b = i * nv + (j + 1) % nv;
    idx.push(a, b, a + nv, b, b + nv, a + nv);
  }
  return {pos, col, idx};
}
// caparazón a lo largo de +z. filas: [z, medioAncho, alto, bajo, centroY]
function esCoraza(filas, color, surco = 0, nu = 48, nv = 56, cuadro = 0.82){
  const puntos = filas.map(f => [f[0], f[1], f[2], f[3], f[4]]);
  return esPiel(nu, nv, (u, v) => {
    const [z, w, h, b, y] = esCurva(puntos, u), s = Math.sin(v), c = Math.cos(v);
    const x = Math.max(0, w) * Math.sign(s) * Math.pow(Math.abs(s), cuadro);
    let alto = c >= 0 ? h * Math.pow(c, cuadro) : b * c;
    if(c > 0) alto -= surco * Math.exp(-Math.pow(x / 0.8, 2));                 // línea entre los élitros
    return [x, y + alto, z];
  }, color);
}
// tubo curvo de radio variable (patas, cuernos, antenas, espinas)
function esTubo(ctrl, radios, color, lados = 8, tramos = 14, plano = 1){
  const pos = [], col = [], idx = [], R = radios.map(r => [r]);
  for(let i = 0; i <= tramos; i++){
    const u = i / tramos, p = esCurva(ctrl, u), a = esCurva(ctrl, Math.max(0, u - 0.02)), b = esCurva(ctrl, Math.min(1, u + 0.02));
    const r = Math.max(0.05, esCurva(R, u)[0]);
    let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2];
    const L = Math.hypot(tx, ty, tz) || 1; tx /= L; ty /= L; tz /= L;
    let lx = tz, lz = -tx, M = Math.hypot(lx, lz);
    if(M < 0.05){ lx = 1; lz = 0; M = 1; }
    lx /= M; lz /= M;
    const ux = ty * lz, uy = tz * lx - tx * lz, uz = -ty * lx;
    for(let j = 0; j < lados; j++){
      const g = j / lados * Math.PI * 2, c = Math.cos(g) * r, s = Math.sin(g) * r * plano;
      pos.push(p[0] + lx * c + ux * s, p[1] + uy * s, p[2] + lz * c + uz * s);
      col.push(...(typeof color === 'function' ? color(u, j / lados) : esRGB(color)));
    }
  }
  for(let i = 0; i < tramos; i++) for(let j = 0; j < lados; j++){
    const a = i * lados + j, b = i * lados + (j + 1) % lados;
    idx.push(a, b, a + lados, b, b + lados, a + lados);
  }
  return {pos, col, idx};
}
const esPua = (p, q, r, c) => esTubo([p, q], [r, 0.05], c, 5, 3);
const esPerla = (p, r, c) => esTubo([[p[0], p[1], p[2] - r], p, [p[0], p[1], p[2] + r]], [r * 0.35, r, r * 0.35], c, 8, 6);

// ---------- colores de cada especie (según las fotos) ----------
function esColorVerde(u, v, p){
  const x = p[0], z = p[2];
  let c = esTono(esRGB(0x0b4a2a), esRGB(0x23a624), esRuido(x * 0.09 + 3, z * 0.07));
  const brillo = (cx, cz, ax, az) => Math.exp(-Math.pow((x - cx) / ax, 2) - Math.pow((z - cz) / az, 2));
  c = esTono(c, esRGB(0x14c6e6), brillo(-9, -6, 6, 15) * 1.1);
  c = esTono(c, esRGB(0xd6f21e), brillo(7, -1, 4.5, 10) + brillo(0, -24, 10, 5) + brillo(3, 14, 6, 3));
  c = esTono(c, esRGB(0x04160f), esS((Math.abs(Math.sin(v)) - 0.86) / 0.13) * 0.85);   // bordes oscuros
  if(Math.abs(x) < 0.6 && Math.cos(v) > 0) c = esRGB(0x020806);
  return esTono(c, esRGB(0x031008), (esAzar(u * 913, v * 71) - 0.62) * 0.9);            // punteado
}
function esColorCiervo(u, v, p){
  const x = Math.abs(p[0]);
  let c = esTono(esRGB(0x4a0f0c), esRGB(0x741e15), esRuido(p[0] * 0.16, p[2] * 0.05));
  c = esTono(c, esRGB(0x1d0605), esS((Math.abs(Math.sin(v)) - 0.88) / 0.1) + esS((1.6 - x) / 1.4) * 0.7);
  return esTono(c, esRGB(0x120303), (esAzar(u * 701, v * 53) - 0.7) * 1.1);
}
const esManchas = [[-9, -22, 1.3], [-6, -8, 0.8], [-12, -3, 1.5], [-4, -27, 1], [8, -16, 1.4], [11, -4, 0.9], [5, 3, 1.1], [13, -20, 1],
  [-10, 7, 0.9], [7, -29, 1.2], [-14, -14, 0.8], [3, -11, 0.6], [10, 9, 0.7], [-3, 2, 0.7], [14, -11, 1.1], [-7, -17, 0.6]];
function esColorHercules(u, v, p){
  const x = p[0], z = p[2];
  let c = esTono(esRGB(0x8d7a30), esRGB(0xc9b35c), esRuido(x * 0.13, z * 0.1));
  c = esTono(c, esRGB(0x5f5220), (esRuido(x * 0.7, z * 0.12) - 0.55) * 1.6);          // vetas
  for(const [mx, mz, r] of esManchas) if(Math.hypot(x - mx, (z - mz) * 0.85) < r * (0.75 + esRuido(x, z) * 0.6)) c = esRGB(0x17120a);
  if(Math.abs(x) < 0.9 || Math.abs(Math.sin(v)) > 0.975 || u > 0.97) c = esRGB(0x0d0b08);
  return c;
}
const esNegro = (base, luz) => (u, v, p) => esTono(esRGB(base), esRGB(luz), esRuido(p[0] * 0.3, p[2] * 0.3) * 0.8 + (esAzar(u * 500, v * 90) - 0.8));

// ---------- sorteo: nunca la misma variante 2 veces seguidas ----------
let esUltimo = -1;
try{
  const g = ES_TIPOS.indexOf(localStorage.getItem(ES_GUARDADO));
  if(g >= 0) esUltimo = g;
}catch(err){ /* sin almacenamiento: se recuerda solo mientras el juego está abierto */ }
function esElegir(){
  const opciones = [0, 1, 2].filter(t => t !== esUltimo);       // bloquea la anterior
  esUltimo = opciones[Math.floor(Math.random() * opciones.length)];
  try{ localStorage.setItem(ES_GUARDADO, ES_TIPOS[esUltimo]); }catch(err){ /* igual que arriba */ }
  return esUltimo;
}

// ---------- modelos ----------
function esBuild(){
  const tipo = esElegir();
  const brillo = new THREE.MeshStandardMaterial({vertexColors: true, roughness: [0.18, 0.34, 0.24][tipo], metalness: [0.35, 0.15, 0.2][tipo], side: THREE.DoubleSide});
  const root = new THREE.Group(), volteo = esNodo(root, 0, 14, 0), cuerpo = esNodo(volteo, 0, -14, 0), tronco = esNodo(cuerpo, 0, 0, 0);
  const pata = [[0x13803a, 0x0a3d22, 0x0b0f0c], [0x2c0b08, 0x1a0705, 0x120504], [0x15130f, 0x0c0b09, 0x070605]][tipo];
  const ancho = [1.26, 0.98, 1.04][tipo];

  // élitros y vientre
  tronco.add(esUnir([
    esCoraza([[-37, 0.3, 0.5, 0.3, 13], [-34, 8, 7, 3, 13], [-25, 15, 13, 6, 14], [-12, 17, 15, 7, 14], [0, 16, 14, 6, 15], [7, 14, 11, 5, 15], [9, 9, 7, 3, 15]]
      .map(f => [f[0], f[1] * ancho, f[2], f[3], f[4]]), [esColorVerde, esColorCiervo, esColorHercules][tipo], 1.4, 60, 72, 0.88),
    esCoraza([[-32, 2, 1, 2, 10], [-20, 12, 2, 6, 10], [0, 11, 2, 6, 11], [14, 7, 2, 4, 12], [22, 3, 1, 2, 12]],
      (u, v) => esTono(esRGB(pata[1]), esRGB(0x3a2410), Math.pow(Math.abs(Math.sin(u * 26)), 6) * 0.6), 0, 40, 24)
  ], brillo));

  const pronoto = esNodo(tronco, 0, 15, 8), cabeza = esNodo(tronco, 0, 13, 24);
  const mandibulas = [], antenas = [];
  let cp, ch;
  if(tipo === 0){
    cp = [esCoraza([[-1, 12.5, 9, 5, 0], [2, 17, 11.5, 6, 0], [8, 15.5, 11, 6, -0.5], [15, 9, 8, 5, -1], [19, 5, 4, 3, -1.5]],
      (u, v, p) => esColorVerde(u, v, [p[0] * 1.2, p[1], p[2] * 1.4 - 12]))];
    ch = [esCoraza([[-4, 4, 4, 3, 0], [0, 7, 5, 4, 0], [5, 5.5, 3.5, 3, -1], [9, 2.5, 1.5, 1.5, -2]], esNegro(0x06150d, 0x1e5a34), 0, 20, 28)];
    for(const s of [-1, 1]) ch.push(esPerla([s * 6.5, 1.5, 2], 2.6, 0x0a0806), esPerla([s * 2.6, -0.5, 9], 1.8, 0x0c100c),
      esPua([s * 2, -2, 8], [s * 1, -3, 13], 0.9, 0x0a0a08));
  } else if(tipo === 1){
    cp = [esCoraza([[-1, 11, 7, 5, 0], [1, 14.5, 9, 6, 0], [7, 15.5, 9.5, 6, 0], [13, 14, 8.5, 5, 0], [16, 10, 6, 4, 0]], esNegro(0x100b0a, 0x332624), 0.9, 30, 44, 0.65),
      esTubo([[-9, -1, 0], [0, 2, -0.5], [9, -1, 0]], [0.8, 1.2, 0.8], 0x8a5a1c, 6, 10)];
    ch = [esCoraza([[-1, 11, 5, 4, 0], [2, 14, 6.5, 5, 0], [8, 13.5, 6.5, 5, 0], [13, 10, 5, 4, -0.5], [16, 5, 3, 2, -1]], esNegro(0x130c0a, 0x2e201d), 0, 24, 40, 0.6)];
    const rojo = (u, v) => esTono(esRGB(0x6a1612), esRGB(0x1c0504), esS((u - 0.6) / 0.4) + esS((0.15 - u) / 0.15) + esAzar(u * 97, v * 31) * 0.25);
    for(const s of [-1, 1]){
      ch.push(esPerla([s * 13.5, 0, 8], 3, 0x1c0b06), esPua([s * 2.5, 0, 14], [s * 3, 2, 20], 0.7, 0x120807));
      const m = esNodo(cabeza, s * 6.5, -1, 14);
      const piezas = [esTubo([[0, 0, 0], [s * 5, 1, 8], [s * 7, 2, 19], [s * 3, 2.5, 29], [-s * 3.5, 1.5, 36]], [3.4, 3, 2.7, 2.2, 0.15], rojo, 10, 28, 0.6)];
      for(const [u, largo] of [[0.38, 5.5], [0.56, 3], [0.7, 3.6], [0.8, 2.8]]){
        const p = esCurva([[0, 0, 0], [s * 5, 1, 8], [s * 7, 2, 19], [s * 3, 2.5, 29], [-s * 3.5, 1.5, 36]], u);
        piezas.push(esPua(p, [p[0] - s * largo, p[1], p[2] + largo * 0.25], 1.3, 0x3a0c09));
      }
      m.add(esUnir(piezas, brillo)); mandibulas.push({m, s});
    }
  } else {
    // cuerno superior: nace del pronoto y baja en la punta
    const alto = [[0, 6, 6], [0, 13, 18], [0, 18, 34], [0, 19, 50], [0, 16, 63], [0, 12, 70]];
    cp = [esCoraza([[-1, 11, 8, 5, 0], [2, 14.5, 10.5, 6, 0], [8, 12, 11, 6, 0.5], [13, 7, 9, 4, 2], [17, 3, 6, 2, 5]], esNegro(0x070605, 0x24211c), 0, 30, 44, 0.75),
      esTubo(alto, [6, 4.2, 2.9, 2.4, 1.7, 0.2], esNegro2, 12, 34, 0.8),
      esTubo(alto.slice(1, 5).map(p => [p[0], p[1] - 2.4, p[2] + 0.5]), [0.7, 1.4, 1.2, 0.3], (u, v) => esTono(esRGB(0xd9700f), esRGB(0x7a3a08), esAzar(u * 200, v * 40)), 7, 26)];
    for(let i = 0; i < 22; i++){                                    // pelusa naranja bajo el cuerno
      const p = esCurva(alto, 0.22 + i / 21 * 0.55);
      cp.push(esPua([p[0], p[1] - 2.8, p[2]], [(i % 2 ? 1 : -1) * 0.7, p[1] - 5.6, p[2] + 0.8], 0.4, 0xe8861a));
    }
    for(const s of [-1, 1]) cp.push(esPua([s * 2.4, 14, 22], [s * 6, 14.5, 25], 1.4, 0x0b0a08));
    ch = [esCoraza([[-4, 5, 4, 4, 0], [0, 7.5, 5, 5, -1], [6, 5, 3.5, 4, -2], [10, 3, 2, 2, -2]], esNegro(0x0a0807, 0x23201a), 0, 20, 28)];
    const bajo = [[0, -3, 7], [0, -4.5, 22], [0, -3, 37], [0, 1, 50], [0, 6, 58], [0, 11, 59]];
    ch.push(esTubo(bajo, [4, 3, 2.5, 2.1, 1.5, 0.2], esNegro2, 10, 30, 0.85));
    for(const [u, l] of [[0.5, 4.5], [0.7, 3], [0.8, 2.2]]){ const p = esCurva(bajo, u); ch.push(esPua(p, [0, p[1] + l, p[2] - 1], 1.3, 0x0d0b09)); }
    for(const s of [-1, 1]) ch.push(esPerla([s * 7, 0, 3], 2.5, 0x1b1206));
  }
  pronoto.add(esUnir(cp, brillo));
  cabeza.add(esUnir(ch, brillo));

  // antenas: en cadena con cuentas (verde, hércules) o acodadas con peine (ciervo)
  for(const s of [-1, 1]){
    const a = esNodo(cabeza, s * 5, 2, [5, 12, 4][tipo]);
    const ruta = [[[0, 0, 0], [s * 5, 5, 5], [s * 10, 8, 7], [s * 13, 8, 12], [s * 10, 7, 14]],
      [[0, 0, 0], [s * 8, 4, 3], [s * 15, 5, 5], [s * 17, 5, 12], [s * 18, 5, 18]],
      [[0, 0, 0], [s * 5, 3, 5], [s * 9, 4, 9], [s * 12, 3, 13], [s * 13, 2, 16]]][tipo];
    const piezas = [esTubo(ruta, [1.2, 0.8, 0.6, 0.5, 0.4], pata[2], 6, 18)];
    for(let i = 0; i < 9; i++){
      const p = esCurva(ruta, 0.4 + i * 0.07);
      piezas.push(esPerla(p, tipo === 0 ? 1.25 : 0.8, pata[2]));
      if(tipo === 1 && i > 4) piezas.push(esPua(p, [p[0] - s * 3, p[1], p[2] + 1.5], 0.7, 0x2a0d08));
    }
    a.add(esUnir(piezas, brillo)); antenas.push({a, s});
  }

  // 6 patas: fémur, tibia con espinas y tarso con garras
  const patas = [], base = esNodo(cuerpo, 0, 0, 0);
  const datos = [[12, 27, 31, 14, 17], [0, 33, 2, 15, 19], [-12, 29, -31, 17, 23]];
  const metal = (a, b) => (u, v) => esTono(esRGB(a), esRGB(b), (Math.sin(v * 6.283) + 0.6) * 0.6 + esAzar(u * 60, v * 13) * 0.25 - 0.2);
  for(const s of [-1, 1]) datos.forEach(([hz, rx, rz, l1, l2], fila) => {
    const coxa = esNodo(base, s * 10, 11, hz), femur = esNodo(coxa, 0, 0, 0), tibia = esNodo(femur, 0, 0, l1), tarso = esNodo(tibia, 0, 0, l2);
    femur.add(esUnir([esTubo([[0, 0, 0], [0, 0, l1 * 0.5], [0, 0, l1]], [2, 3, 1.6], metal(pata[1], pata[0]), 9, 10, 0.75), esPerla([0, 0, 0], 2.4, pata[2])], brillo));
    const t = [esTubo([[0, 0, 0], [0, 0, l2 * 0.5], [0, 0, l2]], [1.5, 1.3, 1.6], metal(pata[1], pata[0]), 8, 10), esPerla([0, 0, 0], 1.9, pata[2])];
    for(let i = 0; i < 4; i++) t.push(esPua([0, 0.8, l2 * (0.35 + i * 0.18)], [(i % 2 ? 1.8 : -1.8), 3, l2 * (0.35 + i * 0.18) + 2], 0.65, pata[2]));
    tibia.add(esUnir(t, brillo));
    const p = [];
    for(let i = 0; i < 4; i++) p.push(esTubo([[0, 0, i * 2.3], [0, 0, i * 2.3 + 1.2], [0, 0, i * 2.3 + 2.4]], [0.55, 1.15 - i * 0.14, 0.45], pata[2], 6, 5));
    for(const k of [-1, 1]) p.push(esTubo([[0, 0, 9], [k * 1.6, 0.8, 11], [k * 2.2, -0.8, 12]], [0.6, 0.45, 0.05], pata[2], 5, 8));
    tarso.add(esUnir(p, brillo));
    patas.push({s, fila, l1, l2, coxa, femur, tibia, tarso, hx: s * 10, hz, rx: s * rx, rz,
      grupo: (fila + (s > 0 ? 1 : 0)) % 2, mundo: null, paso: 1});
  });
  root.userData = {h: 36, tipo, volteo, cuerpo, tronco, pronoto, cabeza, mandibulas, antenas, patas};
  return root;
}
// cuernos negros con reflejo
function esNegro2(u, v){ return esTono(esRGB(0x080706), esRGB(0x36302a), (Math.sin(v * 6.283) - 0.4) * 0.9 + esAzar(u * 90, v * 20) * 0.15); }

// ---------- patas: cinemática inversa y pasos en trípode ----------
function esIK(p, tx, ty, tz){
  const dx = tx - p.hx, dy = ty - p.coxa.position.y, dz = tz - p.hz, r = Math.hypot(dx, dz);
  const d = clamp(Math.hypot(r, dy), p.l2 - p.l1 + 0.5, p.l1 + p.l2 - 0.2);
  const A1 = Math.acos(clamp((p.l1 * p.l1 + d * d - p.l2 * p.l2) / (2 * p.l1 * d), -1, 1));
  const K = Math.acos(clamp((p.l1 * p.l1 + p.l2 * p.l2 - d * d) / (2 * p.l1 * p.l2), -1, 1));
  p.coxa.rotation.y = Math.atan2(dx, dz);
  p.femur.rotation.x = -(Math.atan2(dy, r) + A1);
  p.tibia.rotation.x = Math.PI - K;
  p.tarso.rotation.x = -(p.femur.rotation.x + p.tibia.rotation.x) + 0.08;       // el pie apoya plano
}
// alza/golpe: gesto de las patas delanteras
function esPatas(e, ud, dt, alza, golpe){
  const c = Math.cos(e.dir), s = Math.sin(e.dir), pasando = [0, 0];
  ud.patas.forEach(p => { if(p.paso < 1) pasando[p.grupo]++; });
  for(const p of ud.patas){
    const ix = clamp(e.x + p.rx * c + p.rz * s, -A + 2, A - 2), iz = clamp(e.z - p.rx * s + p.rz * c, -A + 2, A - 2);
    if(!p.mundo) p.mundo = {x: ix, z: iz, ax: ix, az: iz, bx: ix, bz: iz};
    const m = p.mundo;
    if(p.paso >= 1 && !pasando[1 - p.grupo] && Math.hypot(ix - m.x, iz - m.z) > 8){
      p.paso = 0; pasando[p.grupo]++;
      m.ax = m.x; m.az = m.z; m.bx = ix + (ix - m.x) * 0.6; m.bz = iz + (iz - m.z) * 0.6;
    }
    let alto = 0;
    if(p.paso < 1){
      p.paso = Math.min(1, p.paso + dt / 0.11);
      const k = esS(p.paso); m.x = esMix(m.ax, m.bx, k); m.z = esMix(m.az, m.bz, k); alto = Math.sin(p.paso * Math.PI) * 7;
    }
    const wx = m.x - e.x, wz = m.z - e.z;
    let lx = wx * c - wz * s, ly = 1.4 + alto, lz = wx * s + wz * c;
    if(p.fila === 0){
      const w = clamp(alza + golpe, 0, 1);
      lx = esMix(lx, p.s * (20 - golpe * 9), w);
      ly = esMix(ly, alza * 30 + golpe * 12, w);
      lz = esMix(lz, 34 + golpe * 16, w);
    }
    esIK(p, lx, ly - ud.cuerpo.position.y, lz);
  }
}

// ---------- partículas ----------
function esParticulas(){
  const N = 260, pos = new Float32Array(N * 3).fill(-999), col = new Float32Array(N * 3), c = new THREE.Color();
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
    if(S.fin && !vivas){ const f = fx.find(w => w.mesh === o); if(f){ f.t = 0; o.visible = false; } }
  });
  return S;
}
const ES_CHISPA = [0x7dff9a, 0xff7a4a, 0xffb030];

// ---------- muerte: patas arriba, patalea, se detiene y se hunde ----------
function esMorir(e){
  const ud = e.mesh.userData, P = e.fx, resto = new THREE.Group(), VIDA = ES_VUELCO + ES_PATALEO + ES_INMOVIL + ES_HUNDE;
  resto.position.set(e.x, 0, e.z); resto.rotation.y = e.dir;
  resto.add(ud.volteo);
  const lado = Math.random() < 0.5 ? 1 : -1;
  const ini = ud.patas.map(p => ({y: p.coxa.rotation.y, f: p.femur.rotation.x, t: p.tibia.rotation.x, r: p.tarso.rotation.x}));
  let antes = 0, fin = false, golpe = false;
  P.emitir(40, e.x, 20, e.z, 0xbfd95a, 34, 38, 100, 0.9);
  addFx(resto, VIDA, (o, pr) => {
    if(fin) return;
    const t = pr * VIDA, dt = Math.min(0.05, t - antes); antes = t;
    const k = esS(t / ES_VUELCO), hunde = esS((t - ES_VUELCO - ES_PATALEO - ES_INMOVIL) / ES_HUNDE);
    const furia = k * (1 - esS((t - ES_VUELCO - ES_PATALEO + 0.7) / 0.7));
    ud.volteo.rotation.z = lado * Math.PI * k + Math.sin(t * 9) * 0.11 * furia;
    ud.volteo.rotation.x = Math.sin(t * 7) * 0.05 * furia;
    ud.volteo.position.y = 14 + Math.sin(k * Math.PI) * 18 - hunde * 34;
    ud.cuerpo.position.y = -14;
    ud.patas.forEach((p, i) => {
      const a = ini[i], f = t * (17 + i * 1.7) + i * 2.1, quieto = 1 - furia;
      p.coxa.rotation.y = a.y + Math.sin(f * 0.8) * 0.55 * furia;
      p.femur.rotation.x = esMix(a.f, 0.85, k) - quieto * k * 0.3 + Math.sin(f) * 0.6 * furia;
      p.tibia.rotation.x = esMix(a.t, 0.8, k) + Math.sin(f + 1.4) * 0.8 * furia + quieto * k * 1.1;   // encogidas al morir
      p.tarso.rotation.x = esMix(a.r, 0.6, k) + Math.sin(f * 1.3) * 0.5 * furia;
    });
    for(const a of ud.antenas) a.a.rotation.set(Math.sin(t * 13 + a.s) * 0.35 * furia, a.s * Math.sin(t * 11) * 0.3 * furia, 0);
    for(const m of ud.mandibulas) m.m.rotation.y = m.s * (0.15 + Math.sin(t * 8) * 0.2 * furia);
    if(!golpe && t >= ES_VUELCO){ golpe = true; P.emitir(60, e.x, 2, e.z, 0xb59a74, 55, 22, 55, 1); shake = Math.max(shake, 0.25); }
    if(furia > 0.3 && Math.random() < dt * 22) P.emitir(2, e.x + rnd(-24, 24), 2, e.z + rnd(-24, 24), 0xa88a64, 16, 24, 80, 0.6);
    if(hunde > 0 && hunde < 0.9) P.emitir(4, e.x + rnd(-30, 30), 1, e.z + rnd(-35, 35), Math.random() < 0.5 ? 0x7a5233 : 0xb59a74, 10, 26, 75, 0.9);
    if(pr >= 1){ fin = true; o.visible = false; P.fin = true; }
  });
}

// ---------- solo 2 mensajes ----------
function esFiltrarLog(){
  if(window.esLogListo) return;
  window.esLogListo = true;
  const original = window.log;
  window.log = t => {
    if(t === '✨ Apareció: Escarabajo') return original('🪲 ¡Un escarabajo aparece en la arena!');
    if(/derrotó a Escarabajo!/.test(t)) return;
    original(t);
  };
}
// punto lejano al Coloso (el mejor de varios intentos)
function esLejos(){
  const lim = A - ES_MURO, buenos = [];
  let mejor = null, md = -1;
  for(let i = 0; i < 60; i++){
    const q = {x: rnd(-lim, lim), z: rnd(-lim, lim)}, d = Math.hypot(q.x - npc.x, q.z - npc.z);
    if(d >= ES_LEJOS) buenos.push(q);
    if(d > md){ md = d; mejor = q; }
  }
  return buenos.length ? buenos[Math.floor(rnd(0, buenos.length - 0.001))] : mejor;
}

window.ENTIDADES.escarabajo = {
  nombre: 'Escarabajo',
  alias: ['escarabajo', 'escarabajos', 'beetle'],
  descripcion: 'escarabajo gigante',
  tipo: 'unidad', count: 1, spawnPadding: 60, movimientoPropio: true,
  hp: ES_HP, dmg: ES_DANO, rate: ES_CADA, rng: 20, spd: ES_VEL, r: 20,
  build: esBuild,

  init(e){
    esFiltrarLog();                       // aquí, porque game.js (y su log) carga después
    const q = esLejos(); e.x = q.x; e.z = q.z;
    e.mesh.position.set(e.x, 0, e.z);
    e.dir = rnd(-Math.PI, Math.PI); e.rot = e.dir; e.mesh.rotation.y = e.dir;
    e.estado = 'asomando'; e.te = 0; e.an = 1; e.golpes = 0; e.pego = true; e.hpPrev = e.hp; e.polvo = 0; e.fase = 0;
    e.mesh.userData.cuerpo.position.y = -60;
    e.fx = esParticulas();
    esPatas(e, e.mesh.userData, 0.016, 0, 0);
  },

  onDestroy(e){
    if(e.hp > 0){                                               // reinicio de partida
      e.fx.fin = true;
      e.mesh.traverse(o => { if(o.geometry) o.geometry.dispose(); if(o.material) o.material.dispose(); });
      return;
    }
    log('🪲 Escarabajo ha sido aplastado...');
    esMorir(e);
  },

  update(e, dt){
    dt = Math.min(dt, 0.05);
    e.busy = true; e.atk = 0;                 // el daño lo aplica este archivo, en el momento del impacto
    const ud = e.mesh.userData, cu = ud.cuerpo, P = e.fx, t = e.t, tipo = ud.tipo;
    const dx = npc.x - e.x, dz = npc.z - e.z, d = Math.hypot(dx, dz) || 1;
    const dif = npc.dead ? 0 : Math.atan2(Math.sin(Math.atan2(dx, dz) - e.dir), Math.cos(Math.atan2(dx, dz) - e.dir));
    for(const a of ud.antenas) a.a.rotation.set(Math.sin(t * 5 + a.s * 2) * 0.12, a.s * Math.sin(t * 3.1 + a.s) * 0.14, 0);

    if(e.estado === 'asomando'){
      e.te += dt;
      const sube = esS(e.te / ES_SALIR);
      cu.position.y = -60 * (1 - sube);
      cu.position.x = e.te < ES_SALIR ? Math.sin(e.te * 34) * (1 - sube) * 1.3 : 0;
      ud.cabeza.rotation.y = Math.sin(e.te * 3) * 0.14 * sube;
      if(e.te < ES_SALIR){
        P.emitir(4, e.x + rnd(-25, 25), 1, e.z + rnd(-35, 35), Math.random() < 0.5 ? 0x7a5233 : 0xb59a74, 20, 44, 100, 0.9);
        shake = Math.max(shake, 0.12);
      }
      esPatas(e, ud, dt, 0, 0);
      if(e.te >= ES_SALIR + ES_QUIETO){ e.estado = 'normal'; e.cd = 0.2; e.hpPrev = e.hp; }
      return;
    }

    const dist = ES_DIST[tipo];
    if(e.an >= 1 && e.cd <= 0 && d <= dist + 8 && Math.abs(dif) < 0.35 && !npc.dead){
      e.an = 0; e.pego = false; e.ataque = e.golpes++ % 2; e.cd = e.rate;
    }
    const atacando = e.an < 1;
    e.an = Math.min(1, e.an + dt / ES_ATAQUE);

    // girar y caminar: primero se orienta, luego avanza acelerando
    const giro = atacando ? clamp(dif, -0.3, 0.3) : clamp(dif * 4, -ES_GIRO, ES_GIRO);
    e.dir += giro * dt; e.rot = e.dir; e.mesh.rotation.y = e.dir;
    const camina = !atacando && !npc.dead && d > dist;
    const meta = camina ? ES_VEL * clamp(1 - Math.abs(dif) / 1.3, 0, 1) * clamp((d - dist) / 25, 0.3, 1) : 0;
    e.vel = (e.vel || 0) + (meta - (e.vel || 0)) * Math.min(1, dt * 6);
    e.moving = e.vel > 4;
    if(camina){
      const paso = Math.min(e.vel * dt, d - dist);
      e.x = clamp(e.x + Math.sin(e.dir) * paso, -A + ES_MURO, A - ES_MURO);
      e.z = clamp(e.z + Math.cos(e.dir) * paso, -A + ES_MURO, A - ES_MURO);
    }
    e.fase += e.vel * dt * 0.28;

    // poses de ataque propias de cada especie
    const prep = !atacando && d <= dist + 8 && !npc.dead ? esS(1 - e.cd / 0.2) : 0;
    let adelante = 0, cabeceo = 0, cab = 0, pron = 0, abre = 0.05, alza = 0, golpe = 0, sube = 0;
    if(tipo === 1) abre = 0.1 + Math.max(0, Math.sin(t * 2.2)) * 0.08 + prep * 0.3;
    if(atacando){
      const m = esClaves(e.an, [[0, 0], [0.35, -1], [ES_IMPACTO, 1], [0.7, 0.8], [1, 0]]);
      const atras = Math.max(0, -m), pega = Math.max(0, m);
      adelante = pega * 13 - atras * 6;
      if(tipo === 0){
        if(e.ataque === 0){ cab = atras * 0.35 + pega * 0.25; cabeceo = pega * 0.14 - atras * 0.1; }   // embestida de cabeza
        else { alza = atras; golpe = pega; cabeceo = -atras * 0.3 + pega * 0.08; sube = atras * 5; }     // zarpazo
      } else if(tipo === 1){
        if(e.ataque === 0){ abre = 0.15 + atras * 0.5 - pega * 0.17; cab = pega * 0.1; }                // pinzada
        else {                                                                                      // atrapa y levanta
          const levanta = esClaves(e.an, [[0, 0], [ES_IMPACTO, 0], [0.72, 1], [1, 0]]);
          abre = 0.15 + atras * 0.5 - pega * 0.18; cabeceo = pega * 0.08 - levanta * 0.3; cab = -levanta * 0.25; sube = levanta * 6;
        }
      } else {
        if(e.ataque === 0){ cabeceo = atras * 0.16 - pega * 0.24; cab = atras * 0.22 - pega * 0.18; pron = cab * 0.4; sube = pega * 4; }  // cornada hacia arriba
        else { cab = atras * 0.3 - pega * 0.2; pron = -atras * 0.24 + pega * 0.15; cabeceo = pega * 0.06; }   // tenaza con los dos cuernos
      }
    }
    const anda = clamp(e.vel / ES_VEL, 0, 1);
    cu.position.set(0, Math.sin(t * 2.4) * 0.4 + Math.abs(Math.sin(e.fase)) * 1.5 * anda + sube, adelante);
    ud.tronco.rotation.set(cabeceo + Math.sin(e.fase * 2) * 0.018 * anda, 0, Math.sin(e.fase) * 0.035 * anda - giro * 0.035);
    ud.cabeza.rotation.set(cab + Math.sin(t * 1.9) * 0.025, clamp(dif, -0.35, 0.35), 0);
    ud.pronoto.rotation.set(pron, clamp(dif, -0.2, 0.2) * 0.5, 0);
    for(const m of ud.mandibulas) m.m.rotation.y = m.s * abre;
    esPatas(e, ud, dt, alza, golpe);

    const s = Math.sin(e.dir), c = Math.cos(e.dir);
    if(!e.pego && e.an >= ES_IMPACTO){
      e.pego = true;
      if(!npc.dead && d <= dist + 16){
        hurtNpc(e.dmg);
        const hx = npc.x - dx / d * 20, hz = npc.z - dz / d * 20;
        P.emitir(28, hx, 26, hz, ES_CHISPA[tipo], 40, 34, 90, 0.55);
        P.emitir(14, hx, 30, hz, 0xffffff, 55, 20, 40, 0.28);
        P.emitir(16, e.x + s * 30, 2, e.z + c * 30, 0xb59a74, 30, 22, 80, 0.6);
        shake = Math.max(shake, 0.22);
      }
    }
    e.polvo -= dt;
    if(e.moving && e.polvo <= 0){
      e.polvo = 0.06;
      P.emitir(3, e.x - s * 28 + rnd(-22, 22), 1, e.z - c * 28 + rnd(-22, 22), 0xb59a74, 10, 14, 30, 0.6);
    }
    if(Math.random() < dt * 4) P.emitir(1, e.x + rnd(-14, 14), rnd(20, 32), e.z + rnd(-14, 14), ES_CHISPA[tipo], 2, 5, -2, 0.8);
    if(e.hp < e.hpPrev - 0.01) P.emitir(20, e.x + rnd(-10, 10), 24, e.z + rnd(-10, 10), 0xbfd95a, 34, 30, 95, 0.7);
    e.hpPrev = e.hp;
  },

  info(e){ return e.estado === 'asomando' ? 'emergiendo' : 'al ataque'; }
};
