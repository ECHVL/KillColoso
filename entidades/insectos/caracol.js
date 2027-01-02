// =====================================================================
//  ENTIDADES: CARACOL y BABOSA (dos criaturas en un solo archivo)
//  Emergen del suelo, esperan 1 s, giran con calma hacia el Coloso,
//  reptan con ondas musculares y dejan rastro de baba azul.
//  Ataques: latigazo de antenas y cabezazo. El caparazón se agrieta,
//  se agujerea y al morir estalla en fragmentos con física.
//  Compatible con Three.js r128.
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

// ---------- AJUSTES ----------
const CA_HP = 1500, CA_DANO = 60, CA_CADA = 1.0;     // vida, daño por golpe y segundos entre golpes
const CA_VEL = 22;                                   // velocidad (la tarántula va a 60)
const CA_GIRO = 0.8;                                 // giro máximo (radianes/s)
const CA_ALCANCE = 36, CA_RADIO = 20;                // alcance extra y radio del cuerpo
const CA_ALTURA = 100;                               // altura total del caracol
const CA_MURO = 68;                                  // margen con los muros
const CA_SALIR = 1.8, CA_QUIETO = 1;                 // entrada: emerge y espera
const CA_RETUERCE = 2, CA_APLASTA = 0.7, CA_HUNDE = 2;  // muerte
const CA_RASTRO = 3, CA_RASTRO_FUNDE = 1.2;          // baba: segundos visible y desvanecido
const CA_ATAQUE_DUR = 0.95, CA_IMPACTO = 0.56;       // duración del ataque y momento del golpe
const CA_GRAVEDAD = 260, CA_TROZOS = 34;             // fragmentos del caparazón

// cuerpo: [avance 0 = cola, 1 = cara], medio ancho y alto
const CA_PERFIL = [[0, 0.5, 0.8], [0.06, 3.5, 3], [0.18, 8.5, 7.5], [0.34, 13, 15], [0.5, 15, 19],
  [0.66, 13.5, 20], [0.77, 11.5, 23], [0.86, 11, 26.5], [0.91, 10.2, 23], [0.95, 8.6, 18], [0.985, 5.5, 11.5], [1, 1.2, 6]];
const CA_COLA = -66, CA_CARA = 56;
const CA_NS = 110, CA_NV = 56;                       // resolución del cuerpo
const CA_NU = 220, CA_NW = 60;                       // resolución del caparazón
const CA_VUELTAS = 3.2, CA_CRECE = 2.35, CA_TUBO = 0.64, CA_BOCA = -1.05;

// ---------- utilidades ----------
const caS = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const caMix = (a, b, k) => a + (b - a) * k;
const caAzar = (a, b = 0) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
function caRuido(x, y){
  const xi = Math.floor(x), yi = Math.floor(y), u = caS(x - xi), v = caS(y - yi);
  return caMix(caMix(caAzar(xi, yi), caAzar(xi + 1, yi), u), caMix(caAzar(xi, yi + 1), caAzar(xi + 1, yi + 1), u), v);
}
const caRGB = h => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];
const caTono = (a, b, k) => { k = clamp(k, 0, 1); return [caMix(a[0], b[0], k), caMix(a[1], b[1], k), caMix(a[2], b[2], k)]; };
// curva con puntos [momento, valor] suavizada
function caClaves(x, claves){
  for(let i = 1; i < claves.length; i++){
    const a = claves[i - 1], b = claves[i];
    if(x <= b[0]) return caMix(a[1], b[1], caS((x - a[0]) / (b[0] - a[0])));
  }
  return claves[claves.length - 1][1];
}
function caPerfil(s){
  let i = 1;
  while(i < CA_PERFIL.length - 1 && s > CA_PERFIL[i][0]) i++;
  const a = CA_PERFIL[i - 1], b = CA_PERFIL[i], k = clamp((s - a[0]) / (b[0] - a[0]), 0, 1);
  return [caMix(a[1], b[1], k), caMix(a[2], b[2], k)];
}
function caGeo(pos, col, idx){
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const caMaterial = (rug, brillo = 0.05) => new THREE.MeshStandardMaterial({vertexColors: true, roughness: rug, metalness: brillo, side: THREE.DoubleSide});
function caMalla(geo, mat){
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true; m.frustumCulled = false;
  return m;
}

// ---------- piel granulada ----------
// celdas irregulares: centro abultado y claro, surcos oscuros (como la piel de la foto)
function caCelda(x, y){
  const xi = Math.floor(x), yi = Math.floor(y);
  let d1 = 9, d2 = 9;
  for(let i = -1; i <= 1; i++) for(let j = -1; j <= 1; j++){
    const d = Math.hypot(xi + i + caAzar(xi + i, yi + j) - x, yi + j + caAzar(yi + j, xi + i) - y);
    if(d < d1){ d2 = d1; d1 = d; } else if(d < d2) d2 = d;
  }
  return clamp((d2 - d1) * 1.8, 0, 1);
}

function caCuerpo(){
  const N = CA_NS, K = CA_NV, base = [], col = [], idx = [];
  const oscuro = caRGB(0x3a332c), medio = caRGB(0x6a5b4a), tostado = caRGB(0xb39670), borde = caRGB(0xcbb794), surco = caRGB(0x231d18);
  for(let i = 0; i < N; i++){
    const s = i / (N - 1), [w, h] = caPerfil(s);
    for(let j = 0; j < K; j++){
      const a = j / K * Math.PI * 2, sn = Math.sin(a), cs = Math.cos(a);
      const celda = caCelda(s * 52, j / K * 30), falda = Math.exp(-Math.pow((cs - 0.06) / 0.16, 2));
      let x = w * Math.sign(sn) * Math.pow(Math.abs(sn), 0.8) * (1 + falda * 0.16);
      let y = cs > 0 ? 1.2 + h * Math.pow(cs, 0.85) : 1.2 + cs * 1.1;
      const grano = cs > 0.08 ? celda * Math.min(1, w / 7) * 0.075 : 0;
      x *= 1 + grano; y *= 1 + grano;
      base.push(s, x, y);
      // color: lomo oscuro, flancos pardos, cabeza y cola tostadas, borde claro
      const punta = Math.max(caS((s - 0.72) / 0.2), caS((0.3 - s) / 0.24));
      let c = caTono(medio, oscuro, caS((cs - 0.35) / 0.5) * 0.85 + (caRuido(s * 11, j * 0.35) - 0.5) * 0.8);
      c = caTono(c, tostado, punta * (1 - caS((cs - 0.75) / 0.25) * 0.5) * 0.9);
      c = caTono(c, surco, (1 - celda) * 0.62);
      c = caTono(c, tostado, celda * celda * (caAzar(i, j) > 0.55 ? 0.42 : 0.12));
      c = caTono(c, borde, falda * 0.75 + (cs <= 0 ? 0.8 : 0));
      col.push(...c);
    }
  }
  for(let i = 0; i < N - 1; i++) for(let j = 0; j < K; j++){
    const a = i * K + j, b = i * K + (j + 1) % K;
    idx.push(a, a + K, b, b, a + K, b + K);
  }
  const geo = caGeo(new Array(N * K * 3).fill(0), col, idx);
  return {geo, base, malla: caMalla(geo, caMaterial(0.38, 0.08))};
}

// posición de un punto del lomo según la pose (se usa también para antenas y caparazón)
const CA_TMP = [0, 0, 0];           // reutilizado para no crear miles de arreglos por cuadro
function caDeformar(s, x, y, p){
  const cab = caS((s - 0.52) / 0.48), cola = caS((0.4 - s) / 0.4);
  const onda = Math.sin(p.fase - s * 17), lenta = Math.sin(p.t * 2.1 - s * 5);
  let z = caMix(CA_COLA, CA_CARA, s) * p.estira + onda * 1.3 * p.mover + p.empuje * cab;
  let yy = y * (1 + onda * 0.055 * p.mover + lenta * 0.028) * (1 - p.aplasta * 0.5) * (1 + (1 - p.estira) * 0.7);
  let xx = x * (1 - onda * 0.035 * p.mover - lenta * 0.012) * (1 + p.aplasta * 0.28) * (1 + (1 - p.estira) * 0.45);
  yy += p.alza * cab * cab;
  xx += p.curva * (24 * cab * cab + 11 * cola * cola);
  if(p.retuerce > 0){
    xx += (Math.sin(p.t * 5.2 - s * 5.5) * 7.5 + Math.sin(p.t * 8.3 + s * 9) * 2) * p.retuerce;
    yy += Math.max(0, Math.sin(p.t * 4.1 - s * 4)) * 7 * p.retuerce * (cab + cola * 0.5);
  }
  CA_TMP[0] = xx; CA_TMP[1] = yy; CA_TMP[2] = z;
  return CA_TMP;
}
function caPintarCuerpo(B, p){
  const a = B.geo.attributes.position.array, b = B.base;
  for(let i = 0, n = b.length; i < n; i += 3){
    const q = caDeformar(b[i], b[i + 1], b[i + 2], p);
    a[i] = q[0]; a[i + 1] = q[1]; a[i + 2] = q[2];
  }
  B.geo.attributes.position.needsUpdate = true;
  B.geo.computeVertexNormals();
}

// ---------- antenas (tubo continuo que se curva, encoge y estira) ----------
function caAntena(lado, larga){
  const R = 12, K = 8, col = [], idx = [];
  const pie = caRGB(larga ? 0x7a6b58 : 0x8a7a64), tallo = caRGB(larga ? 0x3c4149 : 0x5d5a55), punta = caRGB(0xa9845c), ojo = caRGB(0x4a3220);
  for(let i = 0; i < R; i++){
    const u = i / (R - 1);
    for(let j = 0; j < K; j++){
      let c = u < 0.3 ? caTono(pie, tallo, u / 0.3) : tallo;
      if(i >= R - 3) c = i === R - 2 && (j === 1 || j === 2) ? ojo : punta;
      col.push(...caTono(c, caRGB(0x1c1a18), caAzar(i * 3, j) * 0.22));
    }
  }
  for(let i = 0; i < R - 1; i++) for(let j = 0; j < K; j++){
    const a = i * K + j, b = i * K + (j + 1) % K;
    idx.push(a, a + K, b, b, a + K, b + K);
  }
  const geo = caGeo(new Array(R * K * 3).fill(0), col, idx);
  return {lado, larga, R, K, geo, malla: caMalla(geo, caMaterial(0.3, 0.1)),
    yaw: lado * (larga ? 0.2 : 0.55), pit: larga ? 0.9 : -0.25, vy: 0, vp: 0, largo: 0.05, punta: [0, 0, 0]};
}
// meta: {pit, yaw, largo}; resorte para que se muevan con inercia
function caMoverAntena(q, p, meta, dt){
  const fase = q.lado * 1.7 + (q.larga ? 0 : 2.4);
  const pit = meta.pit + Math.sin(p.t * 1.9 + fase) * 0.13 + Math.sin(p.t * 4.3 + fase * 2) * 0.04;
  const yaw = meta.yaw + Math.sin(p.t * 1.3 + fase * 3) * 0.16 + p.curva * 0.5;
  const k = meta.fuerza || 55, f = meta.fuerza ? 24 : 9;
  q.vp += ((pit - q.pit) * k - q.vp * f) * dt; q.pit += q.vp * dt;
  q.vy += ((yaw - q.yaw) * k - q.vy * f) * dt; q.yaw += q.vy * dt;
  q.largo += (meta.largo - q.largo) * Math.min(1, dt * (meta.largo > q.largo ? 14 : 9));

  const s = q.larga ? 0.875 : 0.965, [w, h] = caPerfil(s);
  let [x, y, z] = caDeformar(s, q.lado * w * (q.larga ? 0.42 : 0.5), q.larga ? 1.2 + h * 0.88 : h * 0.42, p);
  const largo = (q.larga ? 40 : 13) * q.largo, paso = largo / (q.R - 1), a = q.geo.attributes.position.array;
  let pitch = q.pit, giro = q.yaw;
  for(let i = 0; i < q.R; i++){
    const u = i / (q.R - 1);
    let r = q.larga ? caMix(2.7, 1.15, caS(u * 1.6)) : caMix(1.8, 1, u);
    if(i === q.R - 3) r *= 1.5; else if(i === q.R - 2) r *= q.larga ? 2 : 1.4; else if(i === q.R - 1) r *= 0.6;
    const dx = Math.sin(giro) * Math.cos(pitch), dy = Math.sin(pitch), dz = Math.cos(giro) * Math.cos(pitch);
    const lx = Math.cos(giro), lz = -Math.sin(giro);                       // lado del tubo
    const ux = dy * lz, uy = dz * lx - dx * lz, uz = -dy * lx;             // arriba del tubo
    for(let j = 0; j < q.K; j++){
      const g = j / q.K * Math.PI * 2, c = Math.cos(g) * r, sn = Math.sin(g) * r, k = (i * q.K + j) * 3;
      a[k] = x + lx * c + ux * sn; a[k + 1] = y + uy * sn; a[k + 2] = z + lz * c + uz * sn;
    }
    if(i === q.R - 1) q.punta = [x, y, z];
    x += dx * paso; y += dy * paso; z += dz * paso;
    pitch -= 0.022;
    giro += q.lado * 0.006;
  }
  q.geo.attributes.position.needsUpdate = true;
  q.geo.computeVertexNormals();
}

// ---------- caparazón en espiral ----------
let caForma = null;
// punto (u: ápice -> boca, v: alrededor del tubo; 0 = hacia fuera); prof < 1 = capa interior
function caCrudo(u, v, prof = 1){
  const atras = (1 - u) * CA_VUELTAS, fi = CA_BOCA + atras * Math.PI * 2, R = Math.pow(CA_CRECE, -atras);
  let a = (CA_TUBO + (1.3 - CA_TUBO) * (1 - caS(u / 0.4))) * R * (1 + Math.sin(u * 520) * 0.008 + Math.sin(u * 141) * 0.01);
  a *= (1 + caS((u - 0.94) / 0.06) * 0.07) * prof;
  const n = Math.cos(v) * a, lado = Math.sin(v) * a * 1.08;
  return [-0.85 * Math.pow(1 - R, 1.4) + lado, (R + n) * Math.sin(fi), (R + n) * Math.cos(fi)];
}
function caMedidas(){
  if(caForma) return caForma;
  const min = [9, 9, 9], max = [-9, -9, -9];
  for(let i = 0; i <= 80; i++) for(let j = 0; j < 32; j++){
    const p = caCrudo(i / 80, j / 32 * Math.PI * 2);
    for(let k = 0; k < 3; k++){ min[k] = Math.min(min[k], p[k]); max[k] = Math.max(max[k], p[k]); }
  }
  const base = 6, e = (CA_ALTURA - base) / (max[1] - min[1]);
  caForma = {e, ex: e * 0.95, ez: Math.min(e, 88 / (max[2] - min[2])), x: (min[0] + max[0]) / 2, y: min[1], z: (min[2] + max[2]) / 2, base};
  return caForma;
}
function caPunto(u, v, prof = 1){
  const F = caMedidas(), p = caCrudo(u, v, prof);
  const x = (p[0] - F.x) * F.ex, y = (p[1] - F.y) * F.e, z = (p[2] - F.z) * F.ez;
  return [x, y + F.base - z * 0.06, z - 12 - y * 0.08];            // se recuesta hacia atrás, como en la foto
}
// colores de la foto: ápice canela, naranja tostado, bandas vino y líneas de crecimiento
function caColorConcha(u, v){
  const vv = Math.atan2(Math.sin(v), Math.cos(v));
  let c = caTono(caRGB(0xd0a268), caRGB(0xb4581a), caS((u - 0.2) / 0.4));
  c = caTono(c, caRGB(0x8c3510), caS((u - 0.62) / 0.3));
  const banda = (centro, ancho) => Math.exp(-Math.pow((vv - centro - (caRuido(u * 30, 3) - 0.5) * 0.3) / ancho, 2));
  c = caTono(c, caRGB(0x3a1008), banda(-0.55, 0.28) * 0.9 + banda(0.75, 0.2) * 0.75 + banda(-2.1, 0.22) * 0.6);
  c = caTono(c, caRGB(0xd98a34), banda(0.15, 0.22) * 0.65 + banda(-1.25, 0.2) * 0.55);
  const raya = caRuido(u * 190 + vv * 1.6, vv * 0.8);
  c = caTono(c, caRGB(0x2a0c05), caS((raya - 0.56) / 0.3) * 0.72);
  c = caTono(c, caRGB(0xeab56a), caS((0.34 - raya) / 0.25) * 0.5);
  const mancha = Math.exp(-Math.pow((u - 0.875) / 0.06, 2)) * Math.exp(-Math.pow((vv - 0.15) / 0.8, 2));
  c = caTono(c, caRGB(0x35100a), mancha * (0.4 + caRuido(u * 90, vv * 5) * 0.7));
  c = caTono(c, caRGB(0xe6cb98), caS((u - 0.984) / 0.012));                  // labio claro
  return caTono(c, caRGB(0x1c0904), (caAzar(u * 991, v * 37) - 0.6) * 0.3);
}
function caIndicesConcha(quitadas){
  const idx = [], W = CA_NW;
  for(let i = 0; i < CA_NU; i++) for(let j = 0; j < W; j++){
    if(quitadas && quitadas.has(i * W + j)) continue;
    const a = i * W + j, b = i * W + (j + 1) % W;
    idx.push(a, a + W, b, b, a + W, b + W);
  }
  return idx;
}
// vértice de la rejilla un poco desordenado: así los bordes rotos salen irregulares
function caRejilla(i, j, prof){
  const w = (j + CA_NW) % CA_NW, libre = i > 0 && i < CA_NU ? 1 : 0;
  return caPunto((i + (caAzar(i, w) - 0.5) * 0.9 * libre) / CA_NU, (w + (caAzar(w + 7, i) - 0.5) * 0.9) / CA_NW * Math.PI * 2, prof);
}
function caTubo(prof, color){
  const pos = [], col = [];
  for(let i = 0; i <= CA_NU; i++) for(let j = 0; j < CA_NW; j++){
    const u = i / CA_NU, v = j / CA_NW * Math.PI * 2;
    pos.push(...caRejilla(i, j, prof)); col.push(...color(u, v));
  }
  return {pos, col};
}
function caConcha(){
  const nodo = new THREE.Group(), fuera = caTubo(1, caColorConcha);
  const geo = caGeo(fuera.pos, fuera.col, caIndicesConcha());
  const mat = caMaterial(0.22, 0.12);
  nodo.add(caMalla(geo, mat));
  // labio grueso de la boca
  const lp = [], lc = [], li = [], M = 8;
  for(let j = 0; j < CA_NW; j++){
    const v = j / CA_NW * Math.PI * 2, p = caPunto(1, v, 1), q = caPunto(1, v, 0.9), centro = caPunto(1, 0, 0);
    for(let k = 0; k < M; k++){
      const g = k / M * Math.PI * 2, t = 0.5 + Math.cos(g) * 0.5;
      const rad = [p[0] - centro[0], p[1] - centro[1], p[2] - centro[2]], L = Math.hypot(...rad) || 1;
      lp.push(caMix(q[0], p[0], t), caMix(q[1], p[1], t) + Math.sin(g) * 1.4 * rad[2] / L, caMix(q[2], p[2], t) + Math.sin(g) * 1.8);
      lc.push(...caTono(caRGB(0xf0dcb0), caRGB(0xa8743c), caAzar(j, 4) * 0.6));
    }
  }
  for(let j = 0; j < CA_NW; j++) for(let k = 0; k < M; k++){
    const a = j * M + k, b = j * M + (k + 1) % M, c = ((j + 1) % CA_NW) * M + k, d = ((j + 1) % CA_NW) * M + (k + 1) % M;
    li.push(a, c, b, b, c, d);
  }
  nodo.add(caMalla(caGeo(lp, lc, li), mat));
  // manto: la carne que sale por la boca y une el caparazón con el cuerpo
  const mp = [], mc = [], mi = [], ANILLOS = 9, aro = [], centro = [0, 0, 0];
  for(let j = 0; j < CA_NW; j++){
    aro.push(caPunto(1, j / CA_NW * Math.PI * 2, 0.93));
    for(let k = 0; k < 3; k++) centro[k] += aro[j][k] / CA_NW;
  }
  const f1 = caPunto(1, 0, 0), f0 = caPunto(0.96, 0, 0), sale = [f1[0] - f0[0], f1[1] - f0[1], f1[2] - f0[2]];
  const largo = Math.hypot(...sale) || 1, TAPA = [0.02, 0.4, 0.7, 0.9];
  for(const rad of TAPA) for(let j = 0; j < CA_NW; j++){          // tapa abombada que llena la boca
    const bulto = (1 - rad * rad) * 9 / largo;
    for(let k = 0; k < 3; k++) mp.push(caMix(centro[k], aro[j][k], rad) + sale[k] * bulto);
    mc.push(...caTono(caRGB(0x9c8666), caRGB(0x4d4337), caAzar(j, rad * 10) * 0.6));
  }
  for(let i = 0; i < ANILLOS; i++){
    const t = i / (ANILLOS - 1), k = caS(t);
    for(let j = 0; j < CA_NW; j++){
      const p = aro[j], ang = Math.atan2(p[0] - centro[0], p[2] - centro[2]);
      const pie = [Math.sin(ang) * 10, 9, -14 + Math.cos(ang) * 19], panza = 1 + Math.sin(t * Math.PI) * 0.06 + caRuido(j * 0.7, i * 1.3) * 0.05;
      mp.push(caMix(p[0], pie[0], k) * panza, caMix(p[1], pie[1], t), caMix(p[2], pie[2], k));
      mc.push(...caTono(caTono(caRGB(0xa99270), caRGB(0x6a5b4a), caS(t * 1.4 - 0.2)), caRGB(0x231d18), (1 - caCelda(t * 9, j * 0.5)) * 0.55));
    }
  }
  for(let i = 0; i < TAPA.length + ANILLOS - 1; i++) for(let j = 0; j < CA_NW; j++){
    const q = i * CA_NW + j, b = i * CA_NW + (j + 1) % CA_NW;
    mi.push(q, q + CA_NW, b, b, q + CA_NW, b + CA_NW);
  }
  nodo.add(caMalla(caGeo(mp, mc, mi), mat));
  return {nodo, geo, mat, fuera, etapa: 0, quitadas: new Set(), grietas: null, huecos: null};
}

// ---------- daño: grietas y agujeros ----------
function caCinta(pos, col, idx, puntos, ancho, color, alto, quitadas){
  const ini = pos.length / 3;
  puntos.forEach(([u, v], i) => {
    const a = puntos[Math.max(0, i - 1)], b = puntos[Math.min(puntos.length - 1, i + 1)];
    let du = b[0] - a[0], dv = b[1] - a[1];
    // dirección perpendicular medida sobre la superficie
    const pa = caPunto(a[0], a[1]), pb = caPunto(b[0], b[1]), pu = caPunto(u + 0.002, v), pv = caPunto(u, v + 0.02), o = caPunto(u, v);
    const mu = Math.hypot(pu[0] - o[0], pu[1] - o[1], pu[2] - o[2]) / 0.002 || 1, mv = Math.hypot(pv[0] - o[0], pv[1] - o[1], pv[2] - o[2]) / 0.02 || 1;
    du *= mu; dv *= mv;
    const L = Math.hypot(du, dv) || Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) || 1;
    const fino = ancho * Math.sin(Math.PI * (i + 0.6) / (puntos.length + 0.2)) / 2;
    const ou = -dv / L * fino / mu, ov = du / L * fino / mv;
    for(const k of [-1, 1]){
      pos.push(...caPunto(clamp(u + ou * k, 0, 1), v + ov * k, alto)); col.push(...color);
    }
  });
  for(let i = 0; i < puntos.length - 1; i++){
    const a = ini + i * 2;
    const roto = ([u, v]) => quitadas.has(Math.floor(u * CA_NU) * CA_NW + ((Math.floor(v / (Math.PI * 2) * CA_NW) % CA_NW) + CA_NW) % CA_NW);
    if(!roto(puntos[i]) && !roto(puntos[i + 1])) idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
}
function caTrazos(){
  const lista = [];
  const caminar = (u, v, rumbo, pasos, semilla) => {
    const pts = [[u, v]];
    for(let k = 0; k < pasos; k++){
      rumbo += (caAzar(semilla, k) - 0.5) * 1.8;
      u = clamp(u + Math.cos(rumbo) * 0.009, 0.6, 0.985); v += Math.sin(rumbo) * 0.16;
      pts.push([u, v]);
    }
    return pts;
  };
  [[0.93, -0.5, 3], [0.83, 0.6, 1.2], [0.86, -1.5, 5], [0.75, -0.2, 0.3], [0.96, 0.9, 3.6],
    [0.8, -1, 2.2], [0.9, 0.1, 4.4], [0.72, -1.4, 1], [0.88, 1.4, 5.6]].forEach(([u, v, r], i) => {
    const a = caminar(u, v, r, 9, i + 1);
    lista.push({pts: a, rama: false, n: i});
    lista.push({pts: caminar(a[4][0], a[4][1], r + 1.6, 5, i + 40), rama: true, n: i});
  });
  return lista;
}
function caAgrietar(C, etapa){
  if(C.grietas){ C.nodo.remove(C.grietas); C.grietas.geometry.dispose(); }
  const pos = [], col = [], idx = [];
  for(const t of caTrazos()){
    if(etapa === 1 && (t.rama || t.n > 5)) continue;
    if(etapa > 1) caCinta(pos, col, idx, t.pts, t.rama ? 2.2 : 3.6, caRGB(0xe3bd86), 1.008, C.quitadas);
    caCinta(pos, col, idx, t.pts, etapa === 1 ? 0.8 : t.rama ? 1.15 : 2, caRGB(0x140602), etapa === 1 ? 1.012 : 1.016, C.quitadas);
  }
  C.grietas = caMalla(caGeo(pos, col, idx), C.mat);
  C.nodo.add(C.grietas);
}
function caAgujerear(C){
  const centros = [[0.9, -0.75, 9], [0.82, 0.45, 7.5], [0.945, 0.55, 6], [0.77, -1.25, 6.5], [0.86, -0.05, 4.5], [0.89, 1.25, 7]];
  const W = CA_NW, paso = Math.PI * 2 / W;
  centros.forEach(([u, v, radio], n) => {
    const o = caPunto(u, v);
    for(let i = Math.floor(CA_NU * 0.62); i < CA_NU - 3; i++) for(let j = 0; j < W; j++){
      const p = caPunto((i + 0.5) / CA_NU, (j + 0.5) * paso), d = Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]);
      if(d > radio * 1.5) continue;
      const ang = Math.atan2(p[1] - o[1], p[2] - o[2] + p[0] - o[0]);
      if(d < radio * (0.55 + caRuido(ang * 2.6 + n * 9, n) * 0.8 + (caAzar(i, j) - 0.5) * 0.25)) C.quitadas.add(i * W + j);
    }
  });
  C.geo.setIndex(caIndicesConcha(C.quitadas));
  C.geo.computeVertexNormals();
  // interior oscuro + paredes rotas: dan profundidad real a los agujeros
  const dentro = caTubo(0.78, (u, v) => caTono(caRGB(0x120603), caRGB(0x4a2614), caRuido(u * 60, v * 3) * 0.6));
  const g = new THREE.Group();
  g.add(caMalla(caGeo(dentro.pos, dentro.col, caIndicesConcha()), caMaterial(0.9, 0)));
  const pos = [], col = [], idx = [], claro = caRGB(0xeac99a), hondo = caRGB(0x3a1a0c);
  const pared = (i1, j1, i2, j2) => {
    const n = pos.length / 3;
    for(const [i, j] of [[i1, j1], [i2, j2]]){
      pos.push(...caRejilla(i, j, 1.004), ...caRejilla(i, j, 0.8)); col.push(...claro, ...hondo);
    }
    idx.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
  };
  for(const k of C.quitadas){
    const i = Math.floor(k / W), j = k % W, hay = (a, b) => !C.quitadas.has(a * W + (b + W) % W);
    if(hay(i - 1, j)) pared(i, j, i, j + 1);
    if(hay(i + 1, j)) pared(i + 1, j, i + 1, j + 1);
    if(hay(i, j - 1)) pared(i, j, i + 1, j);
    if(hay(i, j + 1)) pared(i, j + 1, i + 1, j + 1);
  }
  g.add(caMalla(caGeo(pos, col, idx), C.mat));
  C.huecos = g; C.nodo.add(g);
}
// devuelve true si el caparazón acaba de empeorar
function caDanar(C, vida){
  const etapa = vida <= 0.25 ? 3 : vida <= 0.5 ? 2 : vida <= 0.75 ? 1 : 0;
  if(etapa <= C.etapa) return false;
  C.etapa = etapa;
  if(etapa >= 3 && !C.huecos) caAgujerear(C);
  caAgrietar(C, Math.min(etapa, 2));
  return true;
}

// ---------- estallido del caparazón en fragmentos con física ----------
function caRomper(C, x, z, dir, alturaNodo){
  const W = CA_NW, celdas = [], semillas = [], grupos = [], f = C.fuera.pos;
  for(let i = 4; i < CA_NU; i++) for(let j = 0; j < W; j++){
    if(C.quitadas.has(i * W + j)) continue;
    const ids = [i * W + j, (i + 1) * W + j, (i + 1) * W + (j + 1) % W, i * W + (j + 1) % W];
    const m = [0, 1, 2].map(k => ids.reduce((s, v) => s + f[v * 3 + k], 0) / 4);
    celdas.push({ids, m});
  }
  // semillas repartidas por superficie para que los trozos tengan tamaños creíbles
  semillas.push(celdas[celdas.length - 1].m);
  const lejos = celdas.map(() => 1e9);
  while(semillas.length < CA_TROZOS){
    const ult = semillas[semillas.length - 1];
    let mejor = 0;
    celdas.forEach((c, i) => {
      lejos[i] = Math.min(lejos[i], Math.hypot(c.m[0] - ult[0], c.m[1] - ult[1], c.m[2] - ult[2]) * (0.75 + caAzar(i, semillas.length) * 0.5));
      if(lejos[i] > lejos[mejor]) mejor = i;
    });
    semillas.push(celdas[mejor].m);
  }
  semillas.forEach(() => grupos.push([]));
  for(const c of celdas){
    let g = 0, d = 1e9;
    semillas.forEach((s, i) => { const q = Math.hypot(c.m[0] - s[0], c.m[1] - s[1], c.m[2] - s[2]); if(q < d){ d = q; g = i; } });
    grupos[g].push(c);
  }
  const cos = Math.cos(dir), sin = Math.sin(dir), trozos = [], medio = [0, 45, -12], mat = caMaterial(0.28, 0.1);
  const crema = caRGB(0xc49a68);
  for(const grupo of grupos){
    if(!grupo.length) continue;
    const c = [0, 1, 2].map(k => grupo.reduce((s, q) => s + q.m[k], 0) / grupo.length);
    const pos = [], col = [], idx = [], muestras = [], nf = [0, 0, 0];
    for(const q of grupo){                                         // normal media real de la superficie
      const [a, b, d] = q.ids.map(v => [f[v * 3], f[v * 3 + 1], f[v * 3 + 2]]);
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const signo = n[0] * (q.m[0] - medio[0]) + n[1] * (q.m[1] - medio[1]) + n[2] * (q.m[2] - medio[2]) < 0 ? -1 : 1;
      for(let k = 0; k < 3; k++) nf[k] += n[k] * signo;
    }
    const L = Math.hypot(...nf) || 1;
    for(const q of grupo){
      for(const capa of [0, 1]){                                   // cara exterior e interior (grosor)
        const n = pos.length / 3;
        q.ids.forEach(v => {
          for(let k = 0; k < 3; k++) pos.push(f[v * 3 + k] - c[k] - capa * nf[k] / L * 1.6);
          col.push(...(capa ? crema : [C.fuera.col[v * 3], C.fuera.col[v * 3 + 1], C.fuera.col[v * 3 + 2]]));
        });
        idx.push(n, n + 1, n + 3, n + 3, n + 1, n + 2);
      }
    }
    for(let i = 0; i < pos.length; i += 3 * Math.max(1, Math.floor(pos.length / 60))) muestras.push(new THREE.Vector3(pos[i], pos[i + 1], pos[i + 2]));
    const malla = caMalla(caGeo(pos, col, idx), mat);
    const wx = x + c[0] * cos + c[2] * sin, wz = z - c[0] * sin + c[2] * cos;
    malla.position.set(wx, c[1] + alturaNodo, wz);
    malla.rotation.y = dir;
    const ox = nf[0] / L * cos + nf[2] / L * sin, oz = -nf[0] / L * sin + nf[2] / L * cos;
    trozos.push({malla, muestras, x: wx, y: c[1] + alturaNodo, z: wz,
      vx: ox * rnd(14, 46) + rnd(-9, 9), vy: nf[1] / L * rnd(20, 55) + rnd(5, 35), vz: oz * rnd(14, 46) + rnd(-9, 9),
      eje: new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(), giro: rnd(2, 8),
      normal: new THREE.Vector3(nf[0] / L, nf[1] / L, nf[2] / L), golpes: 0});
  }
  return {trozos, mat};
}
const caQ = () => caQ.q || (caQ.q = new THREE.Quaternion());
const caV = () => caV.v || (caV.v = new THREE.Vector3());
function caFisica(T, dt, hundido, P){
  for(const q of T){
    q.vy -= CA_GRAVEDAD * dt;
    q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
    if(Math.abs(q.x) > A - 6){ q.x = Math.sign(q.x) * (A - 6); q.vx *= -0.4; }
    if(Math.abs(q.z) > A - 6){ q.z = Math.sign(q.z) * (A - 6); q.vz *= -0.4; }
    if(q.giro > 0.05){ caQ().setFromAxisAngle(q.eje, q.giro * dt); q.malla.quaternion.premultiply(caQ()); }
    let bajo = 1e9;
    for(const m of q.muestras) bajo = Math.min(bajo, caV().copy(m).applyQuaternion(q.malla.quaternion).y);
    if(q.y + bajo < 0.4){
      q.y = 0.4 - bajo;
      if(q.vy < -30){
        if(q.golpes++ === 0) P.emitir(3, q.x, 2, q.z, 0xb99a74, 12, 16, 60, 0.6);
        q.vy *= -0.32;
      } else q.vy = 0;
      const roce = Math.pow(0.04, dt);
      q.vx *= roce; q.vz *= roce; q.giro *= Math.pow(0.02, dt);
      // el peso lo hace acostarse sobre su cara
      const n = caV().copy(q.normal).applyQuaternion(q.malla.quaternion);
      const s = n.y >= 0 ? 1 : -1, ang = Math.acos(clamp(n.y * s, -1, 1)), L = Math.hypot(n.x, n.z);
      if(ang > 0.03 && L > 0.001){
        const eje = caV().set(-n.z * s / L, 0, n.x * s / L);
        caQ().setFromAxisAngle(eje, Math.min(ang, 7 * dt));
        q.malla.quaternion.premultiply(caQ());
      }
    }
    q.malla.position.set(q.x, q.y - hundido, q.z);
  }
}

// ---------- partículas ----------
function caParticulas(){
  const N = 300, pos = new Float32Array(N * 3).fill(-999), col = new Float32Array(N * 3), c = new THREE.Color();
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

// ---------- rastro de baba azul oscuro ----------
function caBaba(){
  const N = 90, pos = new Float32Array(N * 9), alfa = new Float32Array(N * 3), idx = [];
  for(let i = 0; i < N - 1; i++){
    const a = i * 3;
    idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('alfa', new THREE.BufferAttribute(alfa, 1));
  geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'attribute float alfa; varying float a; varying vec3 w; void main(){ a = alfa; w = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying float a; varying vec3 w; void main(){ float n = sin(w.x*0.9 + sin(w.z*0.6)*2.0) * sin(w.z*1.1 + sin(w.x*0.5)*2.0); vec3 c = mix(vec3(0.03,0.07,0.26), vec3(0.12,0.24,0.55), smoothstep(0.2,0.9,n)); c += vec3(0.5,0.65,0.9)*smoothstep(0.86,1.0,n); gl_FragColor = vec4(c, a); }'});
  const obj = new THREE.Mesh(geo, mat), P = [];
  obj.frustumCulled = false;
  let reloj = 0, antes = 0;
  const S = {fin: false, marcar(x, z, ancho){
    const u = P[P.length - 1];
    if(u && Math.hypot(x - u.x, z - u.z) < 3) return;
    P.push({x, z, t: reloj, w: ancho * rnd(0.8, 1.2)});
    if(P.length > N) P.shift();
  }};
  addFx(obj, 1e6, (o, p) => {
    const t = p * 1e6; reloj += Math.min(0.05, t - antes); antes = t;
    while(P.length && reloj - P[0].t > CA_RASTRO + CA_RASTRO_FUNDE) P.shift();
    for(let i = 0; i < N; i++){
      const q = P[Math.min(i, P.length - 1)];
      if(!q){ alfa.fill(0); break; }
      const k = Math.min(i, P.length - 1), a = P[Math.max(0, k - 1)], b = P[Math.min(P.length - 1, k + 1)];
      const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1;
      const vive = 1 - caS((reloj - q.t - CA_RASTRO) / CA_RASTRO_FUNDE);
      const ancho = q.w * (0.75 + vive * 0.25) * (i === 0 || i >= P.length - 1 ? 0.3 : 1);
      [-1, 0, 1].forEach((s, j) => {
        pos.set([clamp(q.x - dz / L * ancho * s, -A + 1, A - 1), 0.5, clamp(q.z + dx / L * ancho * s, -A + 1, A - 1)], (i * 3 + j) * 3);
        alfa[i * 3 + j] = j === 1 ? 0.9 * vive : 0.25 * vive;
      });
    }
    geo.attributes.position.needsUpdate = true; geo.attributes.alfa.needsUpdate = true;
    if(S.fin && !P.length){ const f = fx.find(w => w.mesh === o); if(f){ f.t = 0; o.visible = false; } }
  });
  return S;
}

// ---------- modelo ----------
function caBuild(conCaparazon){
  const root = new THREE.Group(), cuerpo = new THREE.Group(), B = caCuerpo();
  root.add(cuerpo); cuerpo.add(B.malla);
  const antenas = [caAntena(-1, true), caAntena(1, true), caAntena(-1, false), caAntena(1, false)];
  antenas.forEach(a => cuerpo.add(a.malla));
  let concha = null;
  if(conCaparazon){ concha = caConcha(); cuerpo.add(concha.nodo); }
  root.userData = {h: conCaparazon ? CA_ALTURA : 62, cuerpo, B, antenas, concha};
  return root;
}
const caPoseBase = () => ({t: 0, fase: 0, mover: 0, estira: 1, curva: 0, alza: 0, empuje: 0, aplasta: 0, retuerce: 0});
function caColocarConcha(C, p, golpe){
  const q = caDeformar(0.45, 0, 20, p);
  C.nodo.position.set(q[0] * 0.8, (q[1] - 20) * 0.8 + p.alza * 0.12, (p.estira - 1) * -10 + p.empuje * 0.18);
  C.nodo.rotation.set(-p.alza * 0.006 + golpe * 0.07 + Math.sin(p.fase * 0.5) * 0.022 * p.mover,
    -p.curva * 0.22, Math.sin(p.fase * 0.5 + 1.3) * 0.028 * p.mover + p.curva * 0.05);
}
function caAnimar(ud, p, metaLarga, metaCorta, golpe, dt){
  caPintarCuerpo(ud.B, p);
  for(const a of ud.antenas){
    const m = a.larga ? metaLarga : metaCorta;
    caMoverAntena(a, p, {pit: m.pit, yaw: a.lado * m.yaw, largo: m.largo, fuerza: m.fuerza}, dt);
  }
  if(ud.concha) caColocarConcha(ud.concha, p, golpe);
}

// ---------- muerte: se retuerce, se aplasta y se hunde ----------
function caMorir(e){
  const ud = e.mesh.userData, P = e.fx, resto = new THREE.Group(), p = e.pose, VIDA = CA_RETUERCE + CA_APLASTA + CA_HUNDE;
  resto.position.set(e.x, 0, e.z); resto.rotation.y = e.dir;
  resto.add(ud.cuerpo);
  let R = null;
  if(ud.concha){
    const C = ud.concha;
    R = caRomper(C, e.x, e.z, e.dir, C.nodo.position.y);
    ud.cuerpo.remove(C.nodo);
    C.nodo.traverse(o => { if(o.geometry) o.geometry.dispose(); });
    C.mat.dispose();
    ud.concha = null;
    R.trozos.forEach(t => scene.add(t.malla));
    P.emitir(90, e.x, 55, e.z, 0xd8a060, 60, 55, 150, 1);
    P.emitir(40, e.x, 55, e.z, 0x7a3212, 45, 45, 150, 0.9);
    shake = Math.max(shake, 0.45);
  }
  P.emitir(45, e.x, 20, e.z, 0x6f8fd8, 30, 35, 100, 0.9);
  const inicio = {estira: p.estira, alza: p.alza, empuje: p.empuje, curva: p.curva, mover: p.mover};
  let antes = 0, fin = false, polvo = false;
  addFx(resto, VIDA, (o, pr) => {
    if(fin) return;
    const t = pr * VIDA, dt = Math.min(0.05, t - antes); antes = t;
    const calma = caS(t / 0.4), aplasta = caS((t - CA_RETUERCE) / CA_APLASTA), hunde = caS((t - CA_RETUERCE - CA_APLASTA) / CA_HUNDE);
    const vive = caS(t / 0.25) * (1 - caS((t - CA_RETUERCE + 0.6) / 0.6));
    p.t += dt * (0.35 + vive * 0.65); p.retuerce = vive * 0.85; p.aplasta = aplasta;
    p.mover = inicio.mover * (1 - calma);
    p.estira = caMix(inicio.estira, 0.92, calma) + Math.sin(t * 6) * 0.045 * vive + aplasta * 0.07;
    p.alza = caMix(inicio.alza, 0, calma); p.empuje = caMix(inicio.empuje, 0, calma); p.curva = caMix(inicio.curva, 0, calma);
    const caidas = {pit: 0.35 - (1 - vive) * 0.45, yaw: 0.5, largo: caMix(0.75, 0.3, 1 - vive) * (1 - aplasta * 0.5)};
    caAnimar(ud, p, caidas, {pit: -0.35, yaw: 0.6, largo: caidas.largo}, 0, dt);
    ud.cuerpo.position.y = -(hunde * 30);
    if(vive > 0.2 && Math.random() < dt * 20) P.emitir(1, e.x + rnd(-30, 30), rnd(8, 24), e.z + rnd(-30, 30), 0x6f8fd8, 14, 22, 90, 0.7);
    if(hunde > 0 && hunde < 0.9){
      P.emitir(3, e.x + rnd(-40, 40), 1, e.z + rnd(-40, 40), 0x8a6038, 10, 22, 70, 0.8);
      if(!polvo){ polvo = true; P.emitir(50, e.x, 2, e.z, 0xb59a74, 50, 20, 45, 1); }
    }
    if(R) caFisica(R.trozos, dt, hunde * 30, P);
    if(pr >= 1){
      fin = true; o.visible = false; P.fin = true;
      if(R){ R.trozos.forEach(q => { scene.remove(q.malla); q.malla.geometry.dispose(); }); R.mat.dispose(); }
    }
  });
}

// ---------- solo 2 mensajes propios en el log ----------
function caFiltrarLog(){
  if(window.caLogListo) return;
  window.caLogListo = true;
  const original = window.log;
  window.log = t => {
    if(t === '✨ Apareció: Caracol') return original('🐌 ¡Un caracol aparece en la arena!');
    if(t === '✨ Apareció: Babosa') return original('🐌 ¡Una babosa aparece en la arena!');
    if(/derrotó a (Caracol|Babosa)!/.test(t)) return;
    original(t);
  };
}

// ---------- comportamiento común ----------
const caComun = {
  tipo: 'unidad', count: 1, spawnPadding: 60, movimientoPropio: true,
  hp: CA_HP, dmg: CA_DANO, rate: CA_CADA, rng: CA_ALCANCE, spd: CA_VEL, r: CA_RADIO,

  init(e){
    caFiltrarLog();                 // aquí, porque game.js (y su log) carga después
    e.x = clamp(e.x, -A + CA_MURO, A - CA_MURO); e.z = clamp(e.z, -A + CA_MURO, A - CA_MURO);
    e.mesh.position.set(e.x, 0, e.z);
    e.dir = rnd(-Math.PI, Math.PI); e.rot = e.dir; e.mesh.rotation.y = e.dir;
    e.estado = 'asomando'; e.te = 0; e.an = 1; e.golpes = 0; e.pego = true; e.hpPrev = e.hp; e.susto = 0; e.polvo = 0;
    e.pose = caPoseBase();
    e.pose.t = rnd(0, 20);
    e.mesh.userData.cuerpo.position.y = -(e.mesh.userData.h + 14);
    e.fx = caParticulas(); e.baba = caBaba();
    caAnimar(e.mesh.userData, e.pose, {pit: 1.1, yaw: 0.2, largo: 0.05}, {pit: -0.2, yaw: 0.5, largo: 0.05}, 0, 0.016);
  },

  onDestroy(e){
    e.baba.fin = true;
    if(e.hp > 0){                                               // reinicio de partida
      e.fx.fin = true;
      e.mesh.traverse(o => { if(o.geometry) o.geometry.dispose(); if(o.material) o.material.dispose(); });
      return;
    }
    log(e.key === 'babosa' ? '🐌 La babosa ha sido destruida...' : '🐌 El caracol ha sido destruido...');
    caMorir(e);
  },

  update(e, dt){
    dt = Math.min(dt, 0.05);
    e.busy = true;                          // el daño lo aplica este archivo, en el momento del impacto
    e.atk = 0;
    const ud = e.mesh.userData, P = e.fx, p = e.pose;
    p.t += dt;
    const dx = npc.x - e.x, dz = npc.z - e.z, d = Math.hypot(dx, dz);
    const dif = npc.dead ? 0 : Math.atan2(Math.sin(Math.atan2(dx, dz) - e.dir), Math.cos(Math.atan2(dx, dz) - e.dir));

    if(e.estado === 'asomando'){
      e.te += dt;
      const sube = caS(e.te / CA_SALIR), fuera = caS((e.te - CA_SALIR * 0.55) / 1);
      ud.cuerpo.position.y = -(ud.h + 14) * (1 - sube);
      p.estira = 0.86 + 0.14 * fuera + Math.sin(p.t * 3.2) * 0.022;
      p.fase += dt * 2.5; p.mover = 0.35;
      p.curva = Math.sin(p.t * 1.6) * 0.14 * fuera;
      p.alza = Math.sin(fuera * Math.PI) * 7;
      caAnimar(ud, p, {pit: 0.95, yaw: 0.25, largo: 0.06 + fuera * 0.94}, {pit: -0.25, yaw: 0.55, largo: 0.06 + fuera * 0.94}, 0, dt);
      if(e.te < CA_SALIR){
        P.emitir(4, e.x + rnd(-28, 28), 1, e.z + rnd(-45, 45), Math.random() < 0.5 ? 0x8a6038 : 0xc09a6a, 15, 38, 95, 0.9);
        if(Math.random() < dt * 22) P.emitir(1, e.x + rnd(-14, 14), Math.max(2, rnd(5, ud.h * 0.7) * sube), e.z + rnd(-30, 30), 0x8fb0ee, 6, 8, 60, 0.8);
        shake = Math.max(shake, 0.1);
      }
      if(e.te >= CA_SALIR + CA_QUIETO){ e.estado = 'normal'; e.cd = 0.2; e.hpPrev = e.hp; }
      return;
    }

    const alcance = e.r + 36 + e.rng;
    // ataque nuevo (alterna antenas y cabezazo)
    if(e.an >= 1 && e.cd <= 0 && d <= alcance && Math.abs(dif) < 0.4 && !npc.dead){
      e.an = 0; e.pego = false; e.ataque = e.golpes++ % 2; e.cd = e.rate;
    }
    const atacando = e.an < 1;
    e.an = Math.min(1, e.an + dt / CA_ATAQUE_DUR);

    // giro con calma; la cabeza se adelanta y el cuerpo la sigue
    const giro = atacando ? clamp(dif, -0.25, 0.25) : clamp(dif * 1.5, -CA_GIRO, CA_GIRO);
    e.dir += giro * dt; e.rot = e.dir; e.mesh.rotation.y = e.dir;
    p.curva += (clamp(dif * 0.75, -0.8, 0.8) - p.curva) * Math.min(1, dt * 2.2);

    // avance a impulsos de su pie muscular
    const camina = !atacando && !npc.dead && d > alcance - 6;
    const girando = Math.abs(dif) > 0.15 && !atacando;
    p.mover += ((camina ? 1 : girando ? 0.6 : 0.12) - p.mover) * Math.min(1, dt * 3);
    p.fase += dt * (2 + p.mover * 5);
    e.moving = camina;
    if(camina){
      const frente = clamp(1 - Math.abs(dif) / 1.6, 0.12, 1);
      const paso = CA_VEL * frente * (1 + Math.sin(p.fase * 0.75) * 0.28) * dt;
      e.x = clamp(e.x + Math.sin(e.dir) * paso, -A + CA_MURO, A - CA_MURO);
      e.z = clamp(e.z + Math.cos(e.dir) * paso, -A + CA_MURO, A - CA_MURO);
    }

    // poses
    const prep0 = !atacando && d <= alcance && !npc.dead ? caS(1 - e.cd / 0.35) : 0;
    let estira = 1 + Math.sin(p.fase * 0.75) * 0.05 * p.mover, alza = 0, empuje = 0, golpe = 0;
    const larga = {pit: 0.92, yaw: 0.22, largo: 1}, corta = {pit: -0.25, yaw: 0.55, largo: 1};
    if(atacando){
      const m = caClaves(e.an, [[0, 0], [0.38, -1], [CA_IMPACTO, 1], [0.68, 0.85], [1, 0]]);
      const atras = Math.max(0, -m);
      golpe = Math.max(0, m);
      larga.fuerza = 220;
      if(e.ataque === 0){                     // latigazo de antenas
        alza = atras * 11 - golpe * 2; empuje = golpe * 13 - atras * 5;
        estira += golpe * 0.07 - atras * 0.05;
        larga.pit = 0.92 + atras * 0.55 - golpe * 0.72; larga.yaw = 0.22 + atras * 0.5 - golpe * 0.2;
        larga.largo = 1 - atras * 0.35 + golpe * 0.85;
      } else {                                // cabezazo con el cuerpo
        alza = atras * 24 - golpe * 4; empuje = golpe * 22 - atras * 9;
        estira += golpe * 0.13 - atras * 0.13;
        larga.pit = 0.92 + atras * 0.2 - golpe * 0.35; larga.largo = 1 - golpe * 0.45 - atras * 0.15;
        corta.largo = 1 - golpe * 0.4;
      }
    }
    alza += prep0 * 3;
    if(e.hp < e.hpPrev - 0.01){               // al recibir daño encoge las antenas
      e.susto = 1;
      P.emitir(10, e.x + rnd(-12, 12), 26, e.z + rnd(-12, 12), 0x6f8fd8, 26, 30, 90, 0.7);
      if(ud.concha) P.emitir(8, e.x + rnd(-18, 18), 65, e.z + rnd(-18, 18), 0xd39a5c, 30, 28, 130, 0.8);
    }
    e.hpPrev = e.hp;
    e.susto = Math.max(0, e.susto - dt * 1.4);
    larga.largo *= 1 - e.susto * 0.55; corta.largo *= 1 - e.susto * 0.4;
    const k = Math.min(1, dt * (golpe > 0 ? 22 : 10));
    p.estira += (estira - e.susto * 0.06 - p.estira) * k;
    p.alza += (alza - p.alza) * k; p.empuje += (empuje - p.empuje) * k;
    ud.cuerpo.position.y = 0;
    caAnimar(ud, p, larga, corta, golpe, dt);

    if(ud.concha && caDanar(ud.concha, e.hp / e.max)){
      P.emitir(45, e.x, 68, e.z, 0xe0ae70, 42, 40, 140, 0.9);
      shake = Math.max(shake, 0.18);
    }

    const s = Math.sin(e.dir), c = Math.cos(e.dir);
    if(!e.pego && e.an >= CA_IMPACTO){
      e.pego = true;
      if(!npc.dead && d <= alcance + 8){
        hurtNpc(e.dmg);
        const hx = npc.x - dx / (d || 1) * 22, hz = npc.z - dz / (d || 1) * 22, hy = e.ataque ? 26 : 46;
        P.emitir(28, hx, hy, hz, e.ataque ? 0x8fb0ee : 0xffd890, 36, 30, 80, 0.6);
        P.emitir(14, hx, hy, hz, 0xffffff, 48, 22, 40, 0.3);
        if(e.ataque){ ring(hx, hz, 24, 0x5a78c8); P.emitir(18, hx, 2, hz, 0xb59a74, 30, 24, 80, 0.7); shake = Math.max(shake, 0.28); }
        else shake = Math.max(shake, 0.16);
      }
    }

    // rastro desde la cola, gotas y salpicaduras
    const cola = caDeformar(0.2, 0, 0, p).slice();
    e.baba.marcar(e.x + cola[0] * c + cola[2] * s, e.z - cola[0] * s + cola[2] * c, 10);
    e.polvo -= dt;
    if(camina && e.polvo <= 0){
      e.polvo = 0.16;
      P.emitir(2, e.x + cola[0] * c + cola[2] * s + rnd(-9, 9), 2, e.z - cola[0] * s + cola[2] * c + rnd(-9, 9), 0x4a66b8, 5, 10, 40, 0.8);
    }
    if(Math.random() < dt * 4){                                  // brillos de humedad
      const h = caDeformar(rnd(0.15, 0.95), rnd(-9, 9), rnd(10, 22), p);
      P.emitir(1, e.x + h[0] * c + h[2] * s, h[1], e.z - h[0] * s + h[2] * c, 0xcfe0ff, 1, 2, 18, 0.9);
    }
  },

  info(e){ return e.estado === 'asomando' ? 'emergiendo' : 'reptando'; }
};

window.ENTIDADES.caracol = Object.assign({}, caComun, {
  nombre: 'Caracol', alias: ['caracol', 'caracoles', 'snail'],
  descripcion: 'caracol gigante de caparazón en espiral', build: () => caBuild(true)
});
window.ENTIDADES.babosa = Object.assign({}, caComun, {
  nombre: 'Babosa', alias: ['babosa', 'babosas', 'slug'],
  descripcion: 'babosa gigante', build: () => caBuild(false)
});
