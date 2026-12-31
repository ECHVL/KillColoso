// =====================================================================
//  ENTIDAD: CARTOON CAT (v3 — "la tinta que camina")
//  Archivo: entidades/terror/cartooncat.js
//
//  CÓMO FUNCIONA
//  - APARICIÓN (5 s, invulnerable e ignorado): un televisor antiguo brota
//    de la tierra, la pantalla se llena de estática, salen los guantes,
//    se agarran al marco, Cartoon Cat se estira fuera de la pantalla,
//    cae, se levanta y ENTONCES el televisor explota detrás de él.
//  - FASE 1: figura de goma, flaca y desfigurada. Alterna latigazo,
//    bofetadas, mazo de guantes, mordida y coletazo.
//  - FASE 2 (50 % de vida): convulsiona y muta (2x): costillas abiertas,
//    mandíbula desencajada, ojos extra, púas, tentáculos de tinta.
//    Corre a cuatro patas. Frenesí, devorar, manos del suelo y rueda.
//  - MUERTE: cabeza a 180°, cuerpo de trapo, la arena lo absorbe y queda
//    un charco de tinta durante 3 s que luego se desvanece.
//
//  EQUILIBRIO: vida, daño, velocidad, cadencia y alcance SIN CAMBIOS.
//  Cada golpe de un combo sale con la misma cadencia de siempre.
// =====================================================================

window.ENTIDADES = window.ENTIDADES || {};

// ---------- CONSTANTES AJUSTABLES ----------
const CC_TV_T = 5.0;          // duración de la aparición con el televisor (s)
const CC_SPD = 86;            // velocidad de carrera
const CC_BASE_RATE = 0.72;    // segundos entre golpes en fase 1 (fase 2: la mitad)
const CC_GROW_DUR = 1.15;     // duración de la mutación (s)
const CC_PAUSA_MUTACION = true; // true: se queda quieto y no golpea mientras muta
const CC_CHARCO_T = 3.0;      // segundos que dura el charco de tinta antes de borrarse
const CC_CHARCO_R = 31;       // radio del charco (se multiplica por el tamaño del gato)
const CC_PARTICULAS = 1.0;    // cantidad de partículas (0.5 = mitad, para teléfonos lentos)

(function(){
'use strict';

// =====================================================================
//  1. UTILIDADES
// =====================================================================
const TAU = Math.PI * 2;
const lim = (v, a, b) => v < a ? a : (v > b ? b : v);
const suave = t => { t = lim(t, 0, 1); return t * t * (3 - 2 * t); };
const tramo = (t, a, b) => suave((t - a) / (b - a));
const mezcla = (a, b, t) => a + (b - a) * t;
const azar = (a, b) => a + Math.random() * (b - a);
const pulso = (t, a, b) => (t <= a || t >= b) ? 0 : Math.sin((t - a) / (b - a) * Math.PI);
const EJE_Y = new THREE.Vector3(0, 1, 0);
const MURO = 177;             // nada de efectos ni partes más allá de esto

// Proporciones del esqueleto (tamaño 1x)
const CADERA = 31, MUSLO = 15.5, PANTO = 15.5, BRAZO = 16, ANTEB = 17;

// =====================================================================
//  2. MATERIALES Y CONSTRUCCIÓN (materiales compartidos + mallas fusionadas)
// =====================================================================
function crearKit(){
  const m = (color, extra) => new THREE.MeshStandardMaterial(
    Object.assign({color, flatShading: true, roughness: 0.85, metalness: 0}, extra || {}));
  return {
    tinta:  m(0x0c0b10, {roughness: 0.62}),
    tinta2: m(0x211d29),
    blanco: m(0xe9e6da),
    ojo:    m(0xfbf8ea, {emissive: 0x8a8670, emissiveIntensity: 0.55, roughness: 0.3}),
    pupila: m(0x020203, {roughness: 0.3}),
    diente: m(0xd9c98a, {roughness: 0.55}),
    encia:  m(0x6e0f1c, {roughness: 0.5}),
    boca:   m(0x170206),
    lengua: m(0xa3233f, {roughness: 0.45}),
    sangre: m(0x8c0712, {roughness: 0.35}),
    hueso:  m(0xcfc6ac),
    nucleo: m(0xff2a36, {emissive: 0xff1020, emissiveIntensity: 1})
  };
}

// pieza simple (antes de fusionar)
function pz(padre, geo, mat, x, y, z, sx, sy, sz, rx, ry, rz){
  const q = new THREE.Mesh(geo, mat);
  q.position.set(x || 0, y || 0, z || 0);
  if(sx !== undefined) q.scale.set(sx, sy, sz);
  q.rotation.set(rx || 0, ry || 0, rz || 0);
  q.userData.fija = true;
  padre.add(q);
  return q;
}
function grupo(padre, x, y, z){
  const g = new THREE.Group();
  g.position.set(x || 0, y || 0, z || 0);
  if(padre) padre.add(g);
  return g;
}

// Fusiona las piezas fijas de cada grupo por material: muchas menos llamadas
// de dibujo en el teléfono sin perder detalle.
function fusionar(raiz){
  const grupos = [];
  raiz.traverse(o => { if(!o.isMesh) grupos.push(o); });
  const usadas = new Set();
  for(const g of grupos){
    const porMat = new Map();
    for(const c of g.children.slice()){
      if(!c.isMesh || !c.userData.fija || c.children.length) continue;
      if(!porMat.has(c.material)) porMat.set(c.material, []);
      porMat.get(c.material).push(c);
    }
    for(const [mat, lista] of porMat){
      const pos = [], nor = [];
      let grande = false;
      for(const c of lista){
        c.updateMatrix();
        const geo = c.geometry.index ? c.geometry.toNonIndexed() : c.geometry.clone();
        geo.applyMatrix4(c.matrix);
        const a = geo.attributes.position.array, n = geo.attributes.normal.array;
        for(let i = 0; i < a.length; i++){ pos.push(a[i]); nor.push(n[i]); }
        geo.computeBoundingSphere();
        if(geo.boundingSphere.radius > 3) grande = true;
        geo.dispose();
        usadas.add(c.geometry);
        g.remove(c);
      }
      const bg = new THREE.BufferGeometry();
      bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      bg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      const malla = new THREE.Mesh(bg, mat);
      malla.castShadow = grande;
      g.add(malla);
    }
  }
  for(const geo of usadas) geo.dispose();
}

function liberar(objeto){
  const geos = new Set(), mats = new Set();
  objeto.traverse(o => {
    if(o.geometry) geos.add(o.geometry);
    if(o.material) mats.add(o.material);
  });
  geos.forEach(g => g.dispose());
  mats.forEach(m => { if(m.map) m.map.dispose(); m.dispose(); });
}

// ---------- extremidad de goma: hombro -> codo -> muñeca (o cadera -> pie) ----------
function crearMiembro(padre, x, y, z, l1, l2, r1, r2, r3, mat){
  const base = grupo(padre, x, y, z);
  const huesoA = grupo(base);
  pz(huesoA, cyl(r1, r2, l1, 7), mat, 0, -l1 / 2, 0);
  pz(huesoA, sph(r1 * 1.15, 7), mat, 0, 0, 0);
  const codo = grupo(base, 0, -l1, 0);
  const huesoB = grupo(codo);
  pz(huesoB, cyl(r2, r3, l2, 7), mat, 0, -l2 / 2, 0);
  pz(codo, sph(r2 * 1.3, 7), mat, 0, 0, 0);
  const fin = grupo(codo, 0, -l2, 0);
  return {base, huesoA, huesoB, codo, fin, l1, l2};
}

// ---------- guante de caricatura años 30, roto y manchado ----------
function construirGuante(fin, lado, K, garrasP2){
  pz(fin, cyl(3.5, 2.6, 3.6, 10), K.blanco, 0, -0.8, 0);
  pz(fin, new THREE.TorusGeometry(3.5, 0.65, 5, 12), K.tinta2, 0, 0.9, 0, 1, 1, 1, Math.PI / 2);
  pz(fin, sph(4.2, 9), K.blanco, 0, -5, 0.2, 1.1, 1.05, 0.75);
  for(let i = -1; i <= 1; i++){ // costuras del dorso
    pz(fin, box(0.35, 4.2, 0.3), K.tinta, i * 1.5, -4.6, -3.0, 1, 1, 1, 0, 0, i * 0.12);
  }
  // cuatro dedos largos, torcidos y desiguales
  const largos = [4.2, 5.8, 5.0];
  for(let i = 0; i < 3; i++){
    const x = (i - 1) * 2.8, L = largos[i];
    pz(fin, cyl(1.35, 1.15, L, 6), K.blanco, x, -8 - L / 2 + 1, 0.6, 1, 1, 1, -0.12, 0, (i - 1) * 0.16);
    const yb = -8 - L + 1.2;
    pz(fin, sph(1.45, 6), K.blanco, x + (i - 1) * L * 0.16, yb, 1.1);
    pz(fin, cyl(1.1, 0.8, 3.2, 6), K.blanco, x + (i - 1) * L * 0.17, yb - 1.5, 2.0, 1, 1, 1, -0.55);
    pz(fin, cone(0.75, 3.0, 5), K.tinta, x + (i - 1) * L * 0.18, yb - 3.9, 3.1, 1, 1, 1, Math.PI - 0.4);
    pz(garrasP2, cone(1.0, 8.5, 5), K.hueso, x + (i - 1) * L * 0.2, yb - 6.2, 4.2, 1, 1, 1, Math.PI - 0.38);
    pz(garrasP2, cone(0.45, 3, 4), K.sangre, x + (i - 1) * L * 0.2, yb - 9.6, 5.5, 1, 1, 1, Math.PI - 0.38);
  }
  // pulgar
  pz(fin, cyl(1.5, 1.1, 4.6, 6), K.blanco, -lado * 4.6, -5.4, 1.4, 1, 1, 1, -0.3, 0, -lado * 0.75);
  pz(fin, cone(0.7, 2.6, 5), K.tinta, -lado * 6.3, -8.5, 2.3, 1, 1, 1, Math.PI - 0.4, 0, lado * 0.45);
  // manchas
  for(let i = 0; i < 4; i++){ // salpicaduras y chorretones secos
    pz(fin, box(0.45 + (i % 2) * 0.4, 2.2 + (i * 3) % 4, 0.25), K.sangre, lado * (2.6 - i * 1.6), -4.6 - (i % 3), 3.3, 1, 1, 1, 0, 0, lado * (0.5 - i * 0.28));
  }
  pz(fin, sph(0.8, 5), K.sangre, lado * 1.2, -7.4, 3.0, 1.5, 0.6, 0.4);
}

// superficie frontal del cráneo (elipsoide 11 x 9.5 x 9)
function zCara(x, y){
  return 9 * Math.sqrt(Math.max(0.04, 1 - (x / 11) * (x / 11) - (y / 9.5) * (y / 9.5)));
}

// ---------- cabeza desfigurada ----------
function construirCabeza(cabeza, K, rig){
  pz(cabeza, sph(10, 14), K.tinta, 0, 0, 0, 1.1, 0.95, 0.9);
  pz(cabeza, sph(5, 8), K.tinta, -5.8, -3.2, 1.2, 1.15, 1, 1);    // pómulo hinchado
  pz(cabeza, sph(3.6, 7), K.tinta, 6.6, -2.4, 2.0, 1.1, 1.2, 1);
  pz(cabeza, sph(3, 7), K.tinta, 3.6, 7.6, 2.2, 1.3, 0.8, 1);     // bulto en la frente

  // orejas: una entera y doblada, otra rasgada
  const orejaI = grupo(cabeza, -6.8, 6.8, 0);
  pz(orejaI, cone(4.2, 11, 5), K.tinta, 0, 5, 0, 1, 1, 0.6);
  pz(orejaI, cone(2.2, 7, 4), K.encia, 0, 4.2, 1.7, 1, 1, 0.35);
  pz(orejaI, cone(1.5, 5.5, 4), K.tinta, -1.7, 11.2, 0.3, 1, 1, 0.6, 0, 0, 0.85);
  const orejaD = grupo(cabeza, 6.8, 6.8, 0);
  pz(orejaD, cone(4.2, 7.5, 5), K.tinta, 0, 3.4, 0, 1, 1, 0.6);
  pz(orejaD, cone(1.7, 7.5, 4), K.tinta, -1.4, 7.6, 0, 1, 1, 0.6, 0, 0, 0.18);
  pz(orejaD, cone(1.2, 4.6, 4), K.tinta, 2.4, 6.4, 0, 1, 1, 0.6, 0, 0, -0.55);
  pz(orejaD, cone(2.0, 5, 4), K.encia, 0, 2.8, 1.7, 1, 1, 0.35);

  // ojos asimétricos con ojeras
  const crearOjo = (x, y, rx, ry) => {
    const g = grupo(cabeza, x, y, zCara(x, y) - 0.4);
    pz(g, sph(1, 12), K.encia, 0, -0.35, -0.35, rx * 1.2, ry * 1.18, 0.9);
    pz(g, sph(1, 12), K.ojo, 0, 0, 0.1, rx, ry, 1.35);
    for(let i = 0; i < 3; i++){ // venas
      const a = 0.5 + i * 2.3;
      pz(g, box(rx * 0.55, 0.16, 0.16), K.sangre, Math.cos(a) * rx * 0.62, Math.sin(a) * ry * 0.62, 1.2, 1, 1, 1, 0, 0, a);
    }
    const pup = grupo(g, 0, 0, 1.4);
    pz(pup, sph(1, 8), K.pupila, 0, 0, 0, rx * 0.25, ry * 0.36, 0.45);
    pz(pup, sph(0.28, 5), K.ojo, -rx * 0.08, ry * 0.14, 0.45);
    return {g, pup};
  };
  const ojoI = crearOjo(-4.3, 2.9, 3.5, 4.5);
  const ojoD = crearOjo(4.1, 2.2, 2.7, 3.4);
  // párpado caído, cejas y arrugas
  pz(ojoD.g, box(6.6, 2.0, 1.5), K.tinta, 0, 3.0, 0.9, 1, 1, 1, 0, 0, -0.22);
  pz(cabeza, box(7, 1.3, 1.5), K.tinta2, -4.5, 8.0, 6.0, 1, 1, 1, -0.4, 0, 0.3);
  pz(cabeza, box(6, 1.3, 1.5), K.tinta2, 4.4, 6.8, 6.8, 1, 1, 1, -0.4, 0, -0.45);
  for(let i = 0; i < 3; i++){
    pz(cabeza, box(3.6 - i * 0.7, 0.35, 0.4), K.tinta2, -0.2 + i * 0.3, 5.4 + i * 1.1, zCara(0, 5.4 + i * 1.1) + 0.1, 1, 1, 1, -0.5, 0, 0.1 * (i - 1));
    pz(cabeza, box(2.8, 0.3, 0.4), K.tinta2, -8.2, 2.2 - i * 1.3, zCara(-8.2, 2.2 - i * 1.3) + 0.2, 1, 1, 1, 0, -0.8, 0.45 - i * 0.3);
  }
  // nariz y bigotes quebrados
  pz(cabeza, sph(1.5, 7), K.tinta2, 0, -0.9, zCara(0, -0.9) + 0.5, 1.35, 0.9, 1);
  pz(cabeza, sph(0.4, 5), K.blanco, -0.5, -0.4, zCara(0, -0.4) + 1.7);
  for(const s of [-1, 1]){
    for(let i = 0; i < 3; i++){
      const y = -0.6 - i * 1.7;
      pz(cabeza, cyl(0.16, 0.22, 6.5, 4), K.blanco, s * 11.8, y + (i - 1) * 0.3, 4.4, 1, 1, 1, 0, 0, s * (1.57 - 0.28 + i * 0.22));
      pz(cabeza, cyl(0.08, 0.16, 3.6, 4), K.blanco, s * 15.7, y - 0.9 - i * 0.5, 4.4, 1, 1, 1, 0, 0, s * (0.75 + i * 0.3));
    }
  }

  // SONRISA: encías, fondo y dientes humanos sobre una curva que sube hasta los pómulos
  const mand = grupo(cabeza, 0, -1.5, 0);
  const curva = x => -5.2 + 0.052 * x * x;
  const hueco = x => 0.9 + 3.0 * Math.max(0, 1 - (x / 9.6) * (x / 9.6));
  const N = 14;
  for(let i = 0; i < N; i++){
    const x = -9.2 + (i + 0.5) * (18.4 / N), y = curva(x), h = hueco(x), z = zCara(x, y);
    const incl = Math.atan(0.104 * x), giro = Math.asin(lim(x / 12, -0.9, 0.9)) * 0.85;
    pz(cabeza, box(1.6, h + 0.5, 1.2), K.boca, x, y - h / 2, z - 0.25, 1, 1, 1, 0, giro, incl);
    pz(cabeza, box(1.55, 1.0, 1.5), K.encia, x, y + 0.45, z + 0.15, 1, 1, 1, 0, giro, incl);
    const ht = h * [0.66, 0.5, 0.74, 0.58, 0.45][i % 5];
    pz(cabeza, box(1.03, ht, 0.8), K.diente, x, y - ht / 2 + 0.1, z + 0.55, 1, 1, 1, 0, giro, incl + ((i * 7) % 5 - 2) * 0.055);
    // fila inferior (mandíbula)
    const yb = y - h + 1.5, hb = h * [0.45, 0.62, 0.4, 0.55][i % 4];
    if(i !== 4){ // hueco de un diente caído
      pz(mand, box(0.98, hb, 0.75), K.diente, x + 0.2, yb - 1.5 + hb / 2, z + 0.4, 1, 1, 1, 0, giro, incl + ((i * 3) % 5 - 2) * 0.07);
    }
    pz(mand, box(1.55, 1.0, 1.35), K.encia, x, yb - 1.9, z, 1, 1, 1, 0, giro, incl);
    pz(mand, box(1.62, 1.9, 1.5), K.tinta, x, yb - 3.2, z - 0.55, 1, 1, 1, 0, giro, incl);
  }
  // comisuras rajadas
  for(const s of [-1, 1]){
    pz(cabeza, box(3.6, 0.45, 0.5), K.sangre, s * 9.8, 0.3, zCara(9.6, 0.3) + 0.3, 1, 1, 1, 0, s * 0.9, s * 0.75);
    pz(cabeza, box(2.2, 0.35, 0.4), K.encia, s * 10.1, -1.0, zCara(10, -1) + 0.3, 1, 1, 1, 0, s * 0.9, s * 0.1);
  }
  pz(mand, sph(5, 10), K.tinta, 0, -7.6, 2.6, 1.15, 0.55, 0.95);    // barbilla
  pz(mand, sph(2.4, 8), K.tinta, -2.5, -9.6, 3.8, 1, 0.7, 0.8);
  // saliva y tinta colgando
  pz(mand, cyl(0.28, 0.12, 3.6, 4), K.sangre, 3.1, -8.4, 7.2);
  pz(mand, sph(0.55, 5), K.sangre, 3.1, -10.3, 7.2);
  pz(cabeza, cyl(0.5, 0.2, 3.2, 4), K.tinta, -8.6, -6.4, 3.4);

  // garganta que aparece al abrir la boca
  const garganta = grupo(cabeza, 0, -5.8, 5.4);
  pz(garganta, sph(4.6, 10), K.boca, 0, 0, 0, 1.3, 1, 0.75);
  pz(garganta, sph(2.6, 8), K.encia, 0, -0.6, 2.4, 1.3, 0.7, 0.45);

  // lengua en cadena (se ve en fase 2 y al morder)
  const lengua = [];
  let padre = grupo(cabeza, 0, -7.2, 6.6);
  const lenguaRaiz = padre;
  for(let i = 0; i < 6; i++){
    const s = grupo(padre, 0, 0, i ? 2.5 : 0);
    pz(s, sph(1, 8), K.lengua, 0, 0, 1.3, 2.1 - i * 0.24, 0.65, 2.0);
    lengua.push(s);
    padre = s;
  }
  lenguaRaiz.visible = false;

  Object.assign(rig, {orejaI, orejaD, ojoI, ojoD, mand, garganta, lengua, lenguaRaiz});
}

// ---------- mutación de fase 2: cada bloque se revela por separado ----------
function construirMutaciones(rig, K){
  const p2 = [];
  const nuevo = (padre, x, y, z) => { const g = grupo(padre, x, y, z); g.visible = false; p2.push(g); return g; };
  const T = rig.torso, C = rig.cabeza;

  // 1) pecho reventado con costillas y núcleo
  const costillas = nuevo(T, 0, 11, 0);
  pz(costillas, sph(4.6, 10), K.boca, 0, 0, 3.2, 1.05, 1.7, 0.55);
  for(let i = 0; i < 4; i++){
    const y = 6 - i * 3.7, r = 6.2 - i * 0.45;
    for(const s of [-1, 1]){
      pz(costillas, new THREE.TorusGeometry(r, 0.55, 4, 9, 1.7), K.hueso, s * 0.8, y, 1.2, 1, 1, 1, Math.PI / 2, 0, s > 0 ? -0.1 : Math.PI - 1.6);
      pz(costillas, cone(0.6, 2.6, 4), K.hueso, s * (1.6 + i * 0.1), y, 1.2 + r * 0.97, 1, 1, 1, 0.4, 0, s * 1.4);
    }
  }
  const nucleo = grupo(costillas, 0, 1, 5.2);
  pz(nucleo, sph(2.3, 8), K.nucleo, 0, 0, 0);
  pz(nucleo, sph(1.1, 6), K.nucleo, 1.8, -2.4, -0.4);
  pz(nucleo, sph(0.9, 6), K.nucleo, -1.5, 2.8, -0.6);

  // 2) púas de hueso en la columna
  const puas = nuevo(T, 0, 0, 0);
  for(let i = 0; i < 6; i++){
    const y = 1 + i * 3.7, h = 6 + Math.sin(i * 1.4) * 3;
    pz(puas, cone(1.3, h, 4), K.tinta2, 0, y + 1, -5 - h * 0.35, 1, 1, 1, -1.15);
    pz(puas, cone(0.6, h * 0.5, 4), K.hueso, 0, y + 1 + h * 0.3, -5 - h * 0.8, 1, 1, 1, -1.15);
  }

  // 3) ojos extra (hombro, frente y mejilla)
  const ojosX = [];
  const ojoExtra = (padre, x, y, z, r) => {
    const g = nuevo(padre, x, y, z);
    pz(g, sph(r * 1.3, 8), K.encia, 0, 0, -0.3, 1, 1, 0.7);
    pz(g, sph(r, 8), K.ojo, 0, 0, 0.2, 1, 1.15, 0.8);
    pz(g, sph(r * 0.36, 6), K.pupila, 0, 0, 0.2 + r * 0.8);
    ojosX.push(g);
  };
  ojoExtra(T, -8.6, 20.5, 3.4, 2.6);
  ojoExtra(C, 1.2, 8.2, 6.0, 1.7);
  ojoExtra(C, 8.8, -1.4, 5.2, 1.4);
  ojoExtra(T, 4.4, 2.5, 5.0, 1.5);

  // 4) mandíbula desencajada con colmillos de aguja
  const fauces = nuevo(rig.mand, 0, 0, 0);
  for(let i = 0; i < 9; i++){
    const x = -7.6 + i * 1.9, y = -7.8 + 0.045 * x * x, z = zCara(x, y * 0.6);
    pz(fauces, cone(0.55, 3.6 + (i % 3) * 1.3, 4), K.hueso, x, y + 1.2, z + 1.2, 1, 1, 1, 0.12, 0, (i % 2 ? 0.14 : -0.14));
  }
  pz(fauces, new THREE.TorusGeometry(7.4, 0.9, 5, 14, Math.PI), K.encia, 0, -5.8, 5.4, 1, 0.7, 1, -0.35, 0, Math.PI);
  const colmillosSup = nuevo(C, 0, 0, 0);
  for(const s of [-1, 1]){
    pz(colmillosSup, cone(0.9, 7, 5), K.hueso, s * 5.6, -6.4, zCara(5.6, -3) + 1.2, 1, 1, 1, Math.PI - 0.1, 0, s * 0.14);
    pz(colmillosSup, cone(0.6, 4.6, 4), K.hueso, s * 2.6, -5.9, zCara(2.6, -4) + 1.1, 1, 1, 1, Math.PI - 0.1);
  }

  // 5) grietas y venas de tinta roja
  const grietas = nuevo(C, 0, 0, 0);
  const trazo = [[-8, 6.4, 0.9], [-6.6, 5.2, -0.5], [-6.9, 3.4, 1.4], [6.6, 6.2, -1.0], [7.8, 4.4, 0.4], [1.2, 5.6, 1.35], [0.4, 3.6, 1.0]];
  for(const [x, y, a] of trazo) pz(grietas, box(2.8, 0.3, 0.4), K.nucleo, x, y, zCara(x, y) + 0.3, 1, 1, 1, 0, x / 12, a);

  // 6) tentáculos de tinta en la espalda
  const tentaculos = [];
  const tg = nuevo(T, 0, 13, -4.5);
  for(let n = 0; n < 4; n++){
    const s = n % 2 ? 1 : -1, alto = n < 2 ? 1 : -0.2;
    let padre = grupo(tg, s * 3, alto * 4, 0);
    padre.rotation.set(-0.3 + alto * 0.5, 0, -s * (0.95 - alto * 0.35));
    const cadena = [];
    for(let i = 0; i < 6; i++){
      const g = grupo(padre, 0, i ? 4.4 : 0, 0);
      pz(g, cyl(1.25 - i * 0.18, 1.45 - i * 0.18, 4.8, 5), K.tinta, 0, 2.2, 0);
      if(i === 5) pz(g, cone(0.6, 3.4, 4), K.sangre, 0, 6, 0);
      cadena.push(g); padre = g;
    }
    tentaculos.push({cadena, s, n});
  }
  return {p2, nucleo, ojosX, tentaculos};
}

// ---------- el gato completo ----------
function construirGato(K){
  const raiz = new THREE.Group();
  const rig = {};
  const pelvis = grupo(raiz, 0, CADERA, 0);
  pz(pelvis, sph(4.8, 9), K.tinta, 0, 0, 0, 1.15, 0.9, 0.85);

  const torso = grupo(pelvis, 0, 1, 0);
  pz(torso, cyl(2.7, 3.3, 10, 8), K.tinta, 0, 4, -0.4);              // cintura famélica
  pz(torso, sph(7, 11), K.tinta, 0, 14, -0.3, 1.05, 1.15, 0.72);     // caja torácica
  pz(torso, sph(5.6, 9), K.tinta, 0, 18, -2.4, 1.25, 0.9, 0.85);     // joroba
  for(const s of [-1, 1]){
    for(let i = 0; i < 4; i++){ // costillas marcadas bajo la piel
      pz(torso, box(5 - i * 0.5, 0.65, 1), K.tinta2, s * (3.3 - i * 0.2), 16 - i * 2.5, 4.9 - i * 0.25, 1, 1, 1, 0, s * 0.4, s * 0.24);
    }
    pz(torso, sph(3.4, 8), K.tinta, s * 7.2, 19, -0.4);
  }
  pz(torso, box(0.6, 11, 0.5), K.tinta2, 0, 11.5, 4.9);
  for(let i = 0; i < 7; i++){ // vértebras y mechones
    pz(torso, sph(1.15, 6), K.tinta2, 0, 1.5 + i * 3.1, -4 - Math.sin(i / 6 * Math.PI) * 2.4);
  }
  const mechon = (x, y, z, rz, rx) => pz(torso, cone(1.2, 5, 4), K.tinta, x, y, z, 1, 1, 0.5, rx || 0, 0, rz);
  mechon(-8.6, 21, -1, 0.9); mechon(8.6, 21, -1, -0.9); mechon(-6.8, 12, -2, 1.9); mechon(6.6, 9.5, -2, -2.1);
  mechon(-3.6, 23, -4, 0.5, -0.7); mechon(3.8, 22.6, -4.4, -0.5, -0.7);
  pz(torso, sph(0.9, 5), K.tinta, -2.8, 4.5, 3.0, 1, 2.6, 0.8);     // goterones
  pz(torso, sph(0.7, 5), K.tinta, 2.4, 7.4, 3.6, 1, 2.2, 0.8);

  const cuelloG = grupo(torso, 0, 21, -0.5);
  const cuello = grupo(cuelloG);
  pz(cuello, cyl(2.2, 2.7, 6, 7), K.tinta, 0, 2.5, 0);
  pz(cuello, sph(1.3, 6), K.tinta2, 0.8, 2.4, 1.8);
  const cabeza = grupo(cuelloG, 0, 11, 1.2);

  Object.assign(rig, {raiz, pelvis, torso, cuelloG, cuello, cabeza});
  construirCabeza(cabeza, K, rig);

  const garras = [];
  const brazos = [];
  for(const s of [-1, 1]){
    const b = crearMiembro(torso, s * 8.4, 19, 0, BRAZO, ANTEB, 2.3, 1.75, 1.55, K.tinta);
    pz(b.codo, cone(1.1, 4.6, 4), K.tinta, 0, 0.6, -2.4, 1, 1, 0.6, -1.9);
    pz(b.base, cone(1.7, 4.8, 4), K.tinta, s * 1.6, 1.8, 0, 1, 1, 0.6, 0, 0, -s * 0.8);
    const g = grupo(b.fin);
    const gp2 = grupo(g);
    gp2.visible = false;
    garras.push(gp2);
    construirGuante(g, s, K, gp2);
    b.mano = g;
    b.s = s;
    brazos.push(b);
  }

  const piernas = [];
  for(const s of [-1, 1]){
    const p = crearMiembro(pelvis, s * 3.9, -1, 0, MUSLO, PANTO, 2.6, 1.95, 1.6, K.tinta);
    const pie = grupo(p.fin);
    pz(pie, sph(3.6, 9), K.tinta, 0, -0.2, 2.6, 1.05, 0.66, 1.7);
    pz(pie, sph(2.3, 7), K.tinta, 0, 0.3, -1.2);
    for(let i = -1; i <= 1; i++){
      pz(pie, sph(1.35, 6), K.tinta2, i * 2.3, -0.7, 7.6 - Math.abs(i) * 0.6, 0.9, 0.8, 1.3);
      pz(pie, cone(0.55, 2.7, 4), K.hueso, i * 2.45, -1, 9.9 - Math.abs(i) * 0.7, 1, 1, 1, 1.75);
    }
    p.pie = pie;
    p.s = s;
    piernas.push(p);
  }

  const cola = [];
  let padre = grupo(pelvis, 0, 0.5, -3.4);
  for(let i = 0; i < 11; i++){
    const g = grupo(padre, 0, 0, i ? -4.1 : 0);
    const r = 1.7 - i * 0.09;
    pz(g, cyl(r, r, 4.5, 6), K.tinta, 0, 0, -2.05, 1, 1, 1, Math.PI / 2);
    pz(g, sph(r * 1.03, 6), K.tinta, 0, 0, -4.1);
    if(i === 10){
      for(let j = -1; j <= 1; j++) pz(g, cone(0.9, 4.6, 4), K.tinta, j * 1.2, Math.abs(j) * -0.4, -6, 1, 1, 0.6, -1.57, 0, j * 0.5);
    }
    cola.push(g);
    padre = g;
  }

  const mut = construirMutaciones(rig, K);
  Object.assign(rig, {brazos, piernas, cola, garras}, mut);
  fusionar(raiz);
  return rig;
}

// ---------- televisor antiguo ----------
function construirTV(){
  const tv = new THREE.Group();
  const m = (color, extra) => new THREE.MeshStandardMaterial(
    Object.assign({color, flatShading: true, roughness: 0.75, metalness: 0}, extra || {}));
  const madera = m(0x6b3f22), madera2 = m(0x3f2412), veta = m(0x8a5830),
        laton = m(0xb08d46, {metalness: 0.45, roughness: 0.4}), negro = m(0x141210),
        crema = m(0xd8ceb0), rojo = m(0xc0362c, {emissive: 0xc0362c, emissiveIntensity: 0.8}),
        tinta = m(0x0c0b10, {roughness: 0.35});

  // patas cónicas abiertas con casquillos
  for(const sx of [-1, 1]){
    for(const sz of [-1, 1]){
      pz(tv, cyl(1.5, 0.75, 10, 6), madera2, sx * 13.5, 4.8, sz * 7, 1, 1, 1, -sz * 0.18, 0, sx * 0.2);
      pz(tv, cyl(1.0, 1.0, 1.8, 6), laton, sx * 14.4, 0.9, sz * 7.8);
    }
  }
  // mueble
  pz(tv, box(38, 2.4, 20), madera2, 0, 10.2, 0);
  pz(tv, box(36, 24, 18), madera, 0, 23.2, 0);
  pz(tv, box(39, 2.6, 21), madera2, 0, 36.2, 0);
  pz(tv, box(34, 1.4, 17), madera, 0, 38.1, 0);
  for(const s of [-1, 1]){
    pz(tv, cyl(2, 2, 24, 8), madera2, s * 18, 23.2, 8);
    pz(tv, cyl(2, 2, 24, 8), madera2, s * 18, 23.2, -8);
    pz(tv, sph(2.1, 8), laton, s * 18, 38, 8);
    for(let i = 0; i < 4; i++) pz(tv, box(0.25, 0.7, 15), veta, s * 18.15, 16 + i * 5.3 + (i % 2), 0);
  }
  for(let i = 0; i < 5; i++) pz(tv, box(7 + (i * 5) % 9, 0.28, 0.5), veta, -8 + (i * 11) % 19, 38.95, -6 + i * 3);
  // joroba trasera del tubo, ventilación y cable
  pz(tv, box(24, 17, 6), madera2, 0, 23, -11.5);
  pz(tv, box(16, 11, 4), negro, 0, 23, -15.5);
  for(let i = 0; i < 5; i++) pz(tv, box(18, 0.7, 0.5), negro, 0, 17 + i * 3, -14.7);
  for(let i = 0; i < 6; i++) pz(tv, cyl(0.45, 0.45, 4.6, 5), negro, -8 - i * 2.6, Math.max(0.7, 14 - i * 3.6), -15 - Math.sin(i) * 1.6, 1, 1, 1, 0.3, 0, -0.75);

  // marco de la pantalla (latón) con esquinas y tornillos
  const PX = -4.5, PY = 23.8;
  pz(tv, box(27.4, 22.4, 0.8), negro, PX, PY, 9.2);
  pz(tv, box(27.4, 1.8, 2), laton, PX, PY + 10.4, 10);
  pz(tv, box(27.4, 1.8, 2), laton, PX, PY - 10.4, 10);
  for(const s of [-1, 1]){
    pz(tv, box(1.8, 22.4, 2), laton, PX + s * 12.8, PY, 10);
    for(const t of [-1, 1]){
      pz(tv, cyl(2.2, 2.2, 1.6, 8), laton, PX + s * 11.4, PY + t * 9, 10, 1, 1, 1, Math.PI / 2);
      pz(tv, sph(0.6, 5), negro, PX + s * 12.6, PY + t * 10.2, 11.2);
    }
  }
  // panel de mandos: dial, perillas, rejilla de altavoz, placa y piloto
  pz(tv, box(8, 24, 0.8), crema, 13.3, 23.2, 9.2);
  pz(tv, cyl(3.1, 3.1, 0.7, 14), laton, 13.3, 31.4, 9.9, 1, 1, 1, Math.PI / 2);
  pz(tv, cyl(2.6, 2.6, 0.5, 14), crema, 13.3, 31.4, 10.3, 1, 1, 1, Math.PI / 2);
  for(let i = 0; i < 9; i++){
    const a = -0.4 + i * 0.49;
    pz(tv, box(0.25, 0.8, 0.2), negro, 13.3 + Math.cos(a) * 2, 31.4 + Math.sin(a) * 2, 10.65, 1, 1, 1, 0, 0, a - 1.57);
  }
  const perillas = [];
  for(const [y, r] of [[25.4, 2.2], [20, 1.8]]){
    const k = grupo(tv, 13.3, y, 10.4);
    pz(k, cyl(r, r * 1.12, 2, 10), negro, 0, 0, 0, 1, 1, 1, Math.PI / 2);
    pz(k, cyl(r * 0.55, r * 0.55, 0.6, 8), laton, 0, 0, 1.2, 1, 1, 1, Math.PI / 2);
    pz(k, box(0.45, r, 0.35), crema, 0, r * 0.55, 1.55);
    for(let i = 0; i < 8; i++) pz(k, box(0.45, 0.45, 1.8), laton, Math.cos(i * 0.785) * r, Math.sin(i * 0.785) * r, -0.1);
    perillas.push(k);
  }
  for(let i = 0; i < 6; i++) pz(tv, box(6.2, 0.6, 0.8), negro, 13.3, 12.6 + i * 1.02, 9.8);
  pz(tv, box(9, 1.6, 0.6), laton, PX, 12.0, 9.6);
  for(let i = 0; i < 6; i++) pz(tv, box(0.7, 0.9, 0.3), negro, PX - 3 + i * 1.2, 12.0, 10);
  pz(tv, sph(0.7, 6), rojo, 16, 17.6, 9.9);
  // tinta que rezuma por debajo de la pantalla
  for(let i = 0; i < 6; i++){
    const x = PX - 9 + i * 3.6, h = 2 + (i * 7) % 5;
    pz(tv, cyl(0.55, 0.3, h, 5), tinta, x, 13.6 - h / 2, 10.9);
    pz(tv, sph(0.75, 5), tinta, x, 13.6 - h, 10.9, 1, 1.4, 1);
  }
  // antenas de conejo
  pz(tv, sph(3.4, 10), negro, 0, 38.8, -2, 1, 0.6, 1);
  const antenas = [];
  for(const s of [-1, 1]){
    const a = grupo(tv, s * 1.4, 40, -2);
    pz(a, cyl(0.35, 0.45, 12, 5), laton, 0, 6, 0);
    pz(a, cyl(0.22, 0.3, 9, 5), crema, 0, 16, 0);
    pz(a, sph(1.1, 7), negro, 0, 21, 0);
    for(let i = 0; i < 3; i++) pz(a, new THREE.TorusGeometry(0.8, 0.2, 4, 8), negro, 0, 2 + i * 1.1, 0, 1, 1, 1, Math.PI / 2);
    a.rotation.z = -s * 0.55;
    antenas.push(a);
  }

  // PANTALLA con estática real (textura diminuta que se regenera)
  const W = 32, H = 24, datos = new Uint8Array(W * H * 4);
  const textura = new THREE.DataTexture(datos, W, H, THREE.RGBAFormat);
  textura.needsUpdate = true;
  const pantallaMat = new THREE.MeshBasicMaterial({map: textura});
  const pantalla = new THREE.Mesh(new THREE.PlaneGeometry(23.8, 19), pantallaMat);
  pantalla.position.set(PX, PY, 10.3);
  tv.add(pantalla);

  // rostro que aparece dentro de la estática
  const cara = grupo(tv, PX, PY, 10.5);
  const blanco = new THREE.MeshBasicMaterial({color: 0xffffff});
  const pupila = new THREE.MeshBasicMaterial({color: 0x000000});
  pz(cara, sph(1, 10), pupila, 0, 0, -0.1, 10, 8, 0.15);
  pz(cara, sph(1, 10), blanco, -3.8, 2.6, 0.15, 2.4, 3.4, 0.15);
  pz(cara, sph(1, 10), blanco, 3.6, 2.2, 0.15, 1.9, 2.6, 0.15);
  pz(cara, sph(1, 8), pupila, -3.4, 2.2, 0.35, 0.6, 1.0, 0.1);
  pz(cara, sph(1, 8), pupila, 3.3, 1.9, 0.35, 0.5, 0.8, 0.1);
  for(let i = 0; i < 11; i++){
    const x = -6.5 + i * 1.3;
    pz(cara, box(1.0, 1.9 + (i % 3) * 0.4, 0.15), blanco, x, -4.6 + 0.07 * x * x, 0.3, 1, 1, 1, 0, 0, x * 0.1);
  }
  cara.visible = false;

  // grietas del vidrio
  const grieta = grupo(tv, PX, PY, 10.75);
  for(let i = 0; i < 11; i++){
    const a = i * 2.4, l = 3 + (i * 5) % 7;
    pz(grieta, box(l, 0.16, 0.05), blanco, Math.cos(a) * l / 2, Math.sin(a) * l / 2 * 0.75, 0, 1, 1, 1, 0, 0, Math.atan2(Math.sin(a) * 0.75, Math.cos(a)));
  }
  grieta.visible = false;

  fusionar(tv);
  return {grupo: tv, datos, textura, pantalla, cara, grieta, perillas, antenas, PX, PY, W, H};
}

function estatica(tv, intensidad, t){
  const d = tv.datos;
  for(let y = 0; y < tv.H; y++){
    const banda = Math.sin(y * 0.55 - t * 13) > 0.82 ? 80 : 0;
    for(let x = 0; x < tv.W; x++){
      const i = (y * tv.W + x) * 4;
      const v = lim((Math.random() * 190 + 30 + banda) * intensidad, 0, 255);
      d[i] = v * 0.86; d[i + 1] = v * 0.95; d[i + 2] = v; d[i + 3] = 255;
    }
  }
  tv.textura.needsUpdate = true;
}

function construirEntidad(){
  const root = new THREE.Group();
  const K = crearKit();
  const rig = construirGato(K);
  const tv = construirTV();
  tv.grupo.visible = false;
  root.add(tv.grupo, rig.raiz);
  root.userData = {
    h: 72, K, rig, tv,
    tvRig: tv.grupo, catRoot: rig.raiz, pelvis: rig.pelvis, torso: rig.torso,
    head: rig.cabeza, jaw: rig.mand, tail: rig.cola
  };
  return root;
}

// =====================================================================
//  3. PARTÍCULAS (4 mallas instanciadas = 4 llamadas de dibujo)
// =====================================================================
function crearBanco(geo, mat, max){
  const malla = new THREE.InstancedMesh(geo, mat, max);
  malla.frustumCulled = false;
  const col = new THREE.Color(0xffffff);
  for(let i = 0; i < max; i++) malla.setColorAt(i, col);
  malla.count = 0;
  const lista = [];
  for(let i = 0; i < max; i++) lista.push({col: new THREE.Color()});
  return {malla, lista, n: 0, max};
}

function crearParticulas(){
  const bancos = {
    trozo: crearBanco(box(1, 1, 1), new THREE.MeshStandardMaterial({color: 0xffffff, flatShading: true}), 110),
    gota: crearBanco(sph(1, 5), new THREE.MeshStandardMaterial({color: 0xffffff, flatShading: true, roughness: 0.5}), 260),
    luz: crearBanco(sph(1, 5), new THREE.MeshBasicMaterial({color: 0xffffff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false}), 150),
    humo: crearBanco(sph(1, 6), new THREE.MeshBasicMaterial({color: 0xffffff, transparent: true, opacity: 0.32, depthWrite: false}), 80)
  };
  for(const k in bancos) scene.add(bancos[k].malla);
  return bancos;
}

const MUDO = new THREE.Object3D();
function emitir(b, x, y, z, vx, vy, vz, vida, sx, sy, sz, color, o){
  if(b.n >= b.max) return;
  const p = b.lista[b.n++];
  p.x = lim(x, -MURO, MURO); p.y = y; p.z = lim(z, -MURO, MURO);
  p.vx = vx; p.vy = vy; p.vz = vz; p.t = 0; p.vida = vida;
  p.sx = sx; p.sy = sy; p.sz = sz;
  p.g = (o && o.g !== undefined) ? o.g : 130;
  p.freno = (o && o.freno) || 0.4;
  p.crece = (o && o.crece) || 0;
  p.suelo = (o && o.suelo) || 0;      // 0 nada, 1 rebota, 2 se aplasta
  p.giro = (o && o.giro) || 0;
  p.rx = Math.random() * 3; p.ry = Math.random() * 3;
  p.col.setHex(color);
}

function actualizarBanco(b, dt){
  for(let i = 0; i < b.n; i++){
    const p = b.lista[i];
    p.t += dt;
    if(p.t >= p.vida){ // se intercambia con el último (sin crear objetos)
      b.lista[i] = b.lista[--b.n];
      b.lista[b.n] = p;
      i--;
      continue;
    }
    const f = Math.max(0, 1 - p.freno * dt);
    p.vx *= f; p.vz *= f; p.vy = p.vy * f - p.g * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    if(p.x > MURO || p.x < -MURO){ p.x = lim(p.x, -MURO, MURO); p.vx *= -0.4; }
    if(p.z > MURO || p.z < -MURO){ p.z = lim(p.z, -MURO, MURO); p.vz *= -0.4; }
    let aplastado = false;
    if(p.suelo && p.y <= 0.6){
      p.y = 0.6;
      if(p.suelo === 2){ p.vx = p.vy = p.vz = 0; p.g = 0; aplastado = true; }
      else if(p.vy < 0){ p.vy *= -0.38; p.vx *= 0.65; p.vz *= 0.65; p.giro *= 0.6; }
    }
    p.rx += p.giro * dt; p.ry += p.giro * 0.7 * dt;
    const u = p.t / p.vida;
    const e = (u > 0.65 ? (1 - u) / 0.35 : 1) * (1 + p.crece * u);
    MUDO.position.set(p.x, p.y, p.z);
    if(aplastado){
      MUDO.rotation.set(0, p.ry, 0);
      MUDO.scale.set(p.sx * 1.9 * e, 0.25, p.sz * 1.9 * e);
    } else {
      MUDO.rotation.set(p.rx, p.ry, 0);
      MUDO.scale.set(p.sx * e, p.sy * e, p.sz * e);
    }
    MUDO.updateMatrix();
    b.malla.setMatrixAt(i, MUDO.matrix);
    b.malla.setColorAt(i, p.col);
  }
  b.malla.count = b.n;
  b.malla.instanceMatrix.needsUpdate = true;
  if(b.malla.instanceColor) b.malla.instanceColor.needsUpdate = true;
}

// ráfaga genérica
function rafaga(st, banco, n, x, y, z, o){
  const b = st.fx[banco];
  n = Math.max(1, Math.round(n * CC_PARTICULAS));
  for(let i = 0; i < n; i++){
    const a = Math.random() * TAU, v = azar(o.v0 || 10, o.v1 || 50);
    const t = azar(o.t0 || 1, o.t1 || 3);
    const col = o.colores[(Math.random() * o.colores.length) | 0];
    emitir(b, x + azar(-1, 1) * (o.r || 1), y + azar(-1, 1) * (o.r || 1) * 0.5, z + azar(-1, 1) * (o.r || 1),
      Math.cos(a) * v + (o.dx || 0), azar(o.u0 || 0, o.u1 || 40), Math.sin(a) * v + (o.dz || 0),
      azar(o.vida0 || 0.4, o.vida1 || 0.9),
      t * (o.ex || 1), t * (o.ey || 1), t * (o.ez || 1), col, o);
  }
}

const TINTA = [0x08070b, 0x141119, 0x08070b];
const CHISPA = [0xfff2b0, 0xffb347, 0xffffff];
const ARENA_C = [0x6fae5e, 0x8a6f45, 0xa98c5a, 0x4d8443];
const HUMO = [0x4b4852, 0x6d6974, 0x2e2b35];

// ---------- efectos que respetan las paredes ----------
function radioLibre(x, z, r){
  return Math.max(3, Math.min(r, MURO - Math.max(Math.abs(x), Math.abs(z))));
}
function anillo(x, z, r, c){
  x = lim(x, -MURO + 4, MURO - 4); z = lim(z, -MURO + 4, MURO - 4);
  ring(x, z, radioLibre(x, z, r), c);
}
function estallido(x, y, z, r, c, v){
  x = lim(x, -MURO + 4, MURO - 4); z = lim(z, -MURO + 4, MURO - 4);
  boom(x, y, z, radioLibre(x, z, r), c, v);
}
// efecto temporal que se oculta si la entidad ya no existe
function temporal(st, malla, vida, fn){
  addFx(malla, vida, (m, p) => {
    if(st.liberado){ m.visible = false; return; }
    fn(m, p);
  });
}
function destello(st, x, y, z, r, color){
  x = lim(x, -MURO + 6, MURO - 6); z = lim(z, -MURO + 6, MURO - 6);
  r = radioLibre(x, z, r);
  const m = new THREE.Mesh(sph(1, 10), new THREE.MeshBasicMaterial({color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false}));
  m.position.set(x, y, z);
  temporal(st, m, 0.28, (o, p) => { o.scale.setScalar(r * (0.35 + p * 0.65)); o.material.opacity = (1 - p) * 0.9; });
}
function marcaSuelo(st, x, z, r, color, vida){
  x = lim(x, -MURO + 5, MURO - 5); z = lim(z, -MURO + 5, MURO - 5);
  r = radioLibre(x, z, r);
  const m = new THREE.Mesh(new THREE.CircleGeometry(1, 18), new THREE.MeshBasicMaterial({color, transparent: true, opacity: 0.6, depthWrite: false}));
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, 0.45 + Math.random() * 0.1, z);
  m.scale.setScalar(r);
  temporal(st, m, vida, (o, p) => { o.material.opacity = 0.62 * (p < 0.6 ? 1 : (1 - p) / 0.4); });
}
// zarpazo: tres tajos curvos que se abren frente a la cámara
function tajo(st, x, y, z, ang, tam, color){
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({color, transparent: true, side: THREE.DoubleSide, depthWrite: false});
  for(let i = -1; i <= 1; i++){
    const a = new THREE.Mesh(new THREE.RingGeometry(tam - 1.6 + Math.abs(i) * 0.5, tam + 0.6 - Math.abs(i) * 0.5, 14, 1, 0.2, 2.2), mat);
    a.position.set(i * 2.6, i * 3.6, 0);
    g.add(a);
  }
  g.position.set(x, y, z);
  g.rotation.set(-0.75, 0, ang);
  temporal(st, g, 0.24, (o, p) => {
    o.scale.setScalar(0.6 + p * 0.75);
    o.rotation.z = ang - p * 0.9;
    mat.opacity = 1 - p * p;
  });
}
// mano de tinta que brota del suelo bajo el Coloso
function manoDeTinta(st, x, z, alto){
  x = lim(x, -MURO + 8, MURO - 8); z = lim(z, -MURO + 8, MURO - 8);
  const g = new THREE.Group();
  const mt = new THREE.MeshStandardMaterial({color: 0x0c0b10, flatShading: true});
  const mb = new THREE.MeshStandardMaterial({color: 0xe9e6da, flatShading: true});
  pz(g, cyl(2.2, 3.4, 30, 6), mt, 0, -15, 0);
  pz(g, sph(4, 8), mb, 0, 1.5, 0, 1.2, 1.1, 0.8);
  for(let i = -1; i <= 1; i++){
    pz(g, cyl(0.9, 1.2, 7, 5), mb, i * 3, 7, 0, 1, 1, 1, 0.15, 0, -i * 0.3);
    pz(g, cone(0.8, 3.4, 4), mt, i * 4.4, 11.6, 0.9, 1, 1, 1, 0.3, 0, -i * 0.35);
  }
  fusionar(g);
  g.position.set(x, -20, z);
  temporal(st, g, 0.5, (o, p) => {
    const s = p < 0.3 ? suave(p / 0.3) : (p > 0.65 ? 1 - suave((p - 0.65) / 0.35) : 1);
    o.position.y = -16 + (alto + 16) * s;
    o.rotation.y = p * 2.4;
  });
}

// =====================================================================
//  4. POSE Y ANIMACIÓN (todo pasa por una pose suavizada: sin saltos)
// =====================================================================
function poseBase(){
  return {
    x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sq: 1, est: 1,
    cad: CADERA, pIncl: 0, pGiro: 0, pLad: 0,
    tIncl: 0.16, tGiro: 0, tLad: 0,
    cuello: 1, hx: -0.1, hy: 0, hz: 0.12, boca: 0.04, leng: 0,
    mIx: -13, mIy: 20, mIz: 4, mDx: 13, mDy: 19, mDz: 5, mIg: 0, mDg: 0,
    pIx: -6, pIy: 2.2, pIz: -1, pDx: 6, pDy: 2.2, pDz: 2,
    cola: 0.5
  };
}
const CLAVES = Object.keys(poseBase());
const BASE = poseBase();

function mezclarPose(st, dt, k){
  const c = st.pose, o = st.obj;
  const a = 1 - Math.exp(-k * dt);
  for(let i = 0; i < CLAVES.length; i++){
    const n = CLAVES[i];
    c[n] += (o[n] - c[n]) * a;
  }
}
function reiniciarObjetivo(st){
  const o = st.obj;
  for(let i = 0; i < CLAVES.length; i++) o[CLAVES[i]] = BASE[CLAVES[i]];
}

// vectores de trabajo (no se crean objetos en cada fotograma)
const vS = new THREE.Vector3(), vT = new THREE.Vector3(), vD = new THREE.Vector3(),
      vP = new THREE.Vector3(), vU = new THREE.Vector3(), vE = new THREE.Vector3(),
      vF = new THREE.Vector3(), vX = new THREE.Vector3(), vY = new THREE.Vector3(),
      vZ = new THREE.Vector3(), vW = new THREE.Vector3();
const mB = new THREE.Matrix4();
const qA = new THREE.Quaternion(), qB = new THREE.Quaternion(), qC = new THREE.Quaternion();
const eA = new THREE.Euler();

function orientar(dir, frente, q){
  vY.copy(dir).multiplyScalar(-1).normalize();
  vZ.copy(frente).addScaledVector(vY, -frente.dot(vY));
  if(vZ.lengthSq() < 1e-4) vZ.set(0, -vY.z, vY.y);
  vZ.normalize();
  vX.crossVectors(vY, vZ).normalize();
  mB.makeBasis(vX, vY, vZ);
  q.setFromRotationMatrix(mB);
}

// IK de 2 huesos con estiramiento de goma.
// objetivo y polo están en el espacio del padre del hombro / cadera.
function resolver(m, objetivo, polo, signo, maxEst){
  vS.copy(m.base.position);
  vD.copy(objetivo).sub(vS);
  let L = vD.length();
  if(L < 0.001){ vD.set(0, -1, 0); L = 0.001; }
  vD.multiplyScalar(1 / L);
  const est = lim(L / ((m.l1 + m.l2) * 0.985), 1, maxEst);
  const a = m.l1 * est, b = m.l2 * est;
  const d = lim(L, Math.abs(a - b) + 0.5, a + b - 0.01);
  const cosA = lim((a * a + d * d - b * b) / (2 * a * d), -1, 1);
  vP.copy(polo).addScaledVector(vD, -polo.dot(vD));
  if(vP.lengthSq() < 1e-4) vP.set(vD.y, -vD.x, 0);
  vP.normalize();
  vU.copy(vD).multiplyScalar(cosA).addScaledVector(vP, Math.sqrt(1 - cosA * cosA));
  vE.copy(vS).addScaledVector(vU, a);
  vF.copy(vS).addScaledVector(vD, d).sub(vE).normalize();
  vW.copy(vP).multiplyScalar(signo);
  orientar(vU, vW, m.base.quaternion);
  orientar(vF, vW, qA);
  qB.copy(m.base.quaternion).invert();
  m.codo.quaternion.copy(qB).multiply(qA);
  const fino = 1 / Math.sqrt(est);
  m.huesoA.scale.set(fino, est, fino);
  m.huesoB.scale.set(fino, est, fino);
  m.codo.position.y = -a;
  m.fin.position.y = -b;
  m.est = est;
}

const vObj = new THREE.Vector3(), vPolo = new THREE.Vector3();

// hace que el giro lateral sea alrededor del centro del cuerpo, no de los pies
function ejeRuedaX(st, rz){ return Math.sin(rz) * 34 * st.escala; }
function ejeRuedaY(st, rz){ return (1 - Math.cos(rz)) * 34 * st.escala; }

function aplicarPose(st){
  const c = st.pose, r = st.rig;
  const s = st.escala;
  r.raiz.position.set(c.x + ejeRuedaX(st, c.rz), c.y + ejeRuedaY(st, c.rz), c.z);
  r.raiz.rotation.set(c.rx, c.ry, c.rz);
  const inv = 1 / Math.sqrt(Math.max(0.15, c.sq));
  r.raiz.scale.set(s * inv * c.est, s * c.sq, s * inv * c.est);
  r.pelvis.position.y = c.cad;
  r.pelvis.rotation.set(c.pIncl, c.pGiro, c.pLad);
  r.torso.rotation.set(c.tIncl, c.tGiro, c.tLad);
  r.cuello.scale.y = c.cuello;
  r.cabeza.position.y = 11 + (c.cuello - 1) * 7;
  r.cabeza.position.z = 1.2 + (c.cuello - 1) * 2.5;
  r.cabeza.rotation.set(c.hx, c.hy, c.hz);
  r.mand.rotation.x = c.boca * 0.62;
  r.mand.position.y = -1.5 - c.boca * 2.4;
  r.garganta.scale.set(0.8 + c.boca * 0.25, 0.25 + c.boca * 1.15, 0.6 + c.boca * 0.4);
  r.garganta.position.y = -4.4 - c.boca * 3;
  r.lenguaRaiz.visible = c.leng > 0.08;
  r.lenguaRaiz.position.y = -7.2 - c.boca * 4;
  r.lenguaRaiz.scale.setScalar(Math.max(0.01, c.leng));

  // brazos: objetivo en espacio del gato -> espacio del torso
  qA.setFromEuler(r.pelvis.rotation);
  const qPi = st.qPi.copy(qA).invert();
  qA.setFromEuler(r.torso.rotation);
  const qTi = st.qTi.copy(qA).invert();
  for(let i = 0; i < 2; i++){
    const b = r.brazos[i];
    if(i === 0) vObj.set(c.mIx, c.mIy, c.mIz); else vObj.set(c.mDx, c.mDy, c.mDz);
    vObj.sub(r.pelvis.position).applyQuaternion(qPi).sub(r.torso.position).applyQuaternion(qTi);
    vPolo.set(b.s * 0.8, 0.1, -1).normalize();
    resolver(b, vObj, vPolo, -1, st.maxEstBrazo);
    const g = i === 0 ? c.mIg : c.mDg;
    b.mano.rotation.set(-g, 0, 0);
    b.mano.scale.setScalar(1 + Math.max(0, b.est - 1) * 0.25);
  }
  // piernas
  for(let i = 0; i < 2; i++){
    const p = r.piernas[i];
    if(i === 0) vObj.set(c.pIx, c.pIy, c.pIz); else vObj.set(c.pDx, c.pDy, c.pDz);
    vObj.sub(r.pelvis.position).applyQuaternion(qPi);
    vPolo.set(p.s * 0.25, 0, 1).normalize();
    resolver(p, vObj, vPolo, 1, 1.9);
    // la planta queda paralela al suelo
    qA.copy(r.pelvis.quaternion).multiply(p.base.quaternion).multiply(p.codo.quaternion);
    p.pie.quaternion.copy(qA.invert());
  }
}

// cola, orejas, lengua, ojos y tentáculos (movimiento secundario con resortes)
function secundario(st, e, dt, vel){
  const r = st.rig, t = st.reloj;
  const flacido = st.flacido;
  // resorte del "rebote" de la cabeza
  st.velRebote += (-st.rebote * 140 - st.velRebote * 9 + (st.velAnt - vel) * 0.35) * dt;
  st.rebote = lim(st.rebote + st.velRebote * dt, -0.6, 0.6);
  st.velAnt = vel;
  r.cabeza.rotation.x += st.rebote * 0.35;

  // cola: se recoge hacia arriba si hay pared detrás
  const bx = e.x - Math.sin(e.rot) * 44 * st.escala, bz = e.z - Math.cos(e.rot) * 44 * st.escala;
  const pared = (Math.abs(bx) > 170 || Math.abs(bz) > 170) ? 1 : 0;
  st.pared += (pared - st.pared) * Math.min(1, dt * 6);
  for(let i = 0; i < r.cola.length; i++){
    const g = r.cola[i];
    const onda = Math.sin(t * (3.4 + vel * 0.07) - i * 0.62);
    let tx = (i < 4 ? 0.02 : 0.2) * st.pose.cola * 2 + Math.cos(t * 2.6 - i * 0.5) * 0.08 - (i === 0 ? 0.25 : 0);
    let ty = onda * (0.12 + i * 0.018);
    tx = mezcla(tx, i === 0 ? 1.25 : (i < 5 ? 0.05 : 0.42), st.pared);
    ty *= 1 - st.pared * 0.7;
    if(flacido > 0){ tx = mezcla(tx, i < 3 ? -0.3 : (i === 3 ? 0.9 : 0), flacido); ty = mezcla(ty, 0.22, flacido); }
    g.rotation.x += (tx - g.rotation.x) * Math.min(1, dt * 12);
    g.rotation.y += (ty - g.rotation.y) * Math.min(1, dt * 12);
  }
  const tic = Math.pow(Math.max(0, Math.sin(t * 1.7)), 24);
  r.orejaI.rotation.z = 0.28 + tic * 0.45 + st.rebote * 0.8 + flacido * 0.9;
  r.orejaD.rotation.z = -0.22 - Math.sin(t * 5.3) * 0.04 - st.rebote * 0.8 - flacido * 0.9;
  r.orejaI.rotation.x = r.orejaD.rotation.x = -lim(vel / 200, 0, 0.5);

  for(let i = 0; i < r.lengua.length; i++){
    const g = r.lengua[i];
    g.rotation.x = 0.28 + Math.sin(t * 9 - i * 0.9) * 0.22 - (i === 0 ? st.pose.boca * 0.1 : 0);
    g.rotation.y = Math.sin(t * 6.4 - i * 0.8) * 0.3;
  }
  // pupilas nerviosas y parpadeo desincronizado
  st.tMirada -= dt;
  if(st.tMirada <= 0){
    st.tMirada = azar(0.25, 1.1);
    st.miraX = azar(-0.9, 0.9);
    st.miraY = azar(-0.8, 0.8);
  }
  for(const [ojo, fase] of [[r.ojoI, 0], [r.ojoD, 2.1]]){
    ojo.pup.position.x += (st.miraX - ojo.pup.position.x) * Math.min(1, dt * 25);
    ojo.pup.position.y += (st.miraY - ojo.pup.position.y) * Math.min(1, dt * 25);
    ojo.g.scale.y = st.vivo ? 1 - Math.pow(Math.max(0, Math.sin(t * 1.3 + fase)), 60) * 0.85 : 1;
  }
  if(e.fase2){
    for(const tn of r.tentaculos){
      for(let i = 0; i < tn.cadena.length; i++){
        const g = tn.cadena[i];
        g.rotation.z = Math.sin(t * 5.2 - i * 0.8 + tn.n * 1.7) * 0.28 * (1 - flacido) - tn.s * flacido * 0.4;
        g.rotation.x = Math.cos(t * 3.7 - i * 0.7 + tn.n) * 0.2 * (1 - flacido) - flacido * 0.35;
      }
    }
    const lat = 1 + Math.pow(Math.max(0, Math.sin(t * 7)), 6) * 0.35;
    r.nucleo.scale.setScalar(lat);
    for(let i = 0; i < r.ojosX.length; i++){
      r.ojosX[i].scale.y = 1 - Math.pow(Math.max(0, Math.sin(t * 2.1 + i * 1.9)), 30) * 0.9;
      r.ojosX[i].rotation.y = Math.sin(t * 2.7 + i * 2) * 0.35;
    }
  }
}

// punto del gato (espacio local sin escalar) -> mundo
function aMundo(st, e, x, y, z, out){
  const c = st.rig.raiz;
  out.set(x, y, z).multiply(c.scale).applyQuaternion(c.quaternion).add(c.position);
  out.applyAxisAngle(EJE_Y, e.rot);
  out.x += e.x; out.z += e.z;
  return out;
}
// mundo -> espacio local del gato
function aGato(st, e, x, y, z, out){
  const o = st.obj, s = st.escala, inv = 1 / Math.sqrt(Math.max(0.15, o.sq));
  out.set(x - e.x, y, z - e.z).applyAxisAngle(EJE_Y, -e.rot);
  out.x -= o.x + ejeRuedaX(st, o.rz); out.y -= o.y + ejeRuedaY(st, o.rz); out.z -= o.z;
  eA.set(o.rx, o.ry, o.rz);
  out.applyQuaternion(qC.setFromEuler(eA).invert());
  out.x /= s * inv * o.est; out.y /= s * o.sq; out.z /= s * inv * o.est;
  return out;
}
const vM = new THREE.Vector3(), vG = new THREE.Vector3();

// =====================================================================
//  5. APARICIÓN DESDE EL TELEVISOR (0 – 5 s)
// =====================================================================
const SALIDA_Z = 34;   // distancia a la que aterriza delante del televisor

function marca(st, nombre, cond){
  if(st.hechos[nombre] || !cond) return false;
  st.hechos[nombre] = true;
  return true;
}

function animarAparicion(st, e, dt){
  const tv = st.tv, o = st.obj, g = tv.grupo;
  // la escena está pensada para 5 s; si cambias CC_TV_T se acelera o frena sola
  const t = st.te * (5 / CC_TV_T);
  const fx = Math.sin(e.rot), fz = Math.cos(e.rot);
  const lx = Math.cos(e.rot), lz = -Math.sin(e.rot);
  const mundo = (x, y, z, out) => out.set(e.x + lx * x + fx * z, y, e.z + lz * x + fz * z);

  if(marca(st, 'brota', t >= 0)){
    anillo(e.x, e.z, 46, 0x6d5a3a);
    marcaSuelo(st, e.x, e.z, 27, 0x241a10, 4.8);
  }
  // 0 - 0.9 s: brota de la tierra con rebote
  const sube = tramo(t, 0.05, 0.85);
  const rebote = pulso(t, 0.8, 1.15) * 2.4;
  g.position.y = -46 * (1 - sube) + rebote;
  const violencia = tramo(t, 0.9, 4.3);
  g.rotation.z = Math.sin(st.reloj * (19 + violencia * 30)) * (0.006 + violencia * 0.035) + (1 - sube) * 0.18;
  g.rotation.x = Math.cos(st.reloj * 17) * violencia * 0.012;
  const squash = 1 - pulso(t, 0.82, 1.05) * 0.1 + pulso(t, 2.5, 4.0) * Math.abs(Math.sin(t * 17)) * 0.07;
  g.scale.set(2 - squash, squash, 1);
  if(t < 1.0 && Math.random() < dt * 40){
    rafaga(st, 'trozo', 2, e.x, 1, e.z, {r: 17, v0: 14, v1: 48, u0: 35, u1: 85, t0: 1.2, t1: 3.6, colores: ARENA_C, g: 190, suelo: 1, giro: 9, vida0: 0.6, vida1: 1.3});
    rafaga(st, 'humo', 1, e.x, 3, e.z, {r: 18, v0: 6, v1: 20, u0: 8, u1: 22, t0: 2.5, t1: 4.5, colores: HUMO, g: -6, crece: 1.2, freno: 1.5});
  }

  // estática, perillas, antenas
  st.tEst -= dt;
  if(st.tEst <= 0){
    st.tEst = 0.066;
    estatica(tv, tramo(t, 0.55, 0.95) * (0.75 + violencia * 0.35), st.reloj);
  }
  tv.perillas[0].rotation.z += dt * (t > 1 ? 4 + violencia * 14 : 0);
  tv.perillas[1].rotation.z -= dt * (t > 1.2 ? 6 + violencia * 11 : 0);
  tv.antenas[0].rotation.z = 0.55 + Math.sin(st.reloj * 23) * violencia * 0.14;
  tv.antenas[1].rotation.z = -0.55 + Math.cos(st.reloj * 29) * violencia * 0.14;
  if(t > 1.0 && Math.random() < dt * (6 + violencia * 30)){
    const s = Math.random() < 0.5 ? -1 : 1;
    mundo(s * 12.5, 57, -2, vM);
    rafaga(st, 'luz', 3, vM.x, vM.y * g.scale.y, vM.z, {v0: 5, v1: 30, u0: -10, u1: 30, t0: 0.4, t1: 1.0, colores: [0xbfe6ff, 0xffffff], g: 80, vida0: 0.15, vida1: 0.4});
  }

  // 0.95 - 1.7 s: un rostro se asoma en la estática
  const asoma = tramo(t, 1.0, 1.55);
  tv.cara.visible = t > 1.0 && t < 2.25 && (t > 1.4 || Math.sin(t * 60) > 0);
  tv.cara.scale.set(0.45 + asoma * 0.6, 0.45 + asoma * 0.6, 1);
  if(marca(st, 'rostro', t >= 1.0)) destello(st, e.x + fx * 13, 24, e.z + fz * 13, 17, 0x9fd8ff);
  if(marca(st, 'vidrio', t >= 1.75)){
    tv.grieta.visible = true;
    mundo(tv.PX, tv.PY, 13, vM);
    rafaga(st, 'trozo', 14, vM.x, vM.y, vM.z, {r: 6, v0: 8, v1: 34, u0: 0, u1: 40, t0: 0.8, t1: 2, ez: 0.2, colores: [0xcfefff, 0x8fb8d0], suelo: 1, giro: 12});
    anillo(e.x + fx * 14, e.z + fz * 14, 26, 0x9fd8ff);
    shake = Math.max(shake, 0.2);
  }

  // ----- el gato sale de la pantalla -----
  const rig = st.rig;
  rig.raiz.visible = t >= 1.55;
  const PX = tv.PX, PY = tv.PY + g.position.y;
  // planos en coordenadas del gato: se dibuja solo lo que ya cruzó el vidrio
  const corte = t < 4.05;
  st.plano.normal.set(fx, 0, fz);
  st.plano.constant = corte ? -(fx * e.x + fz * e.z + 10.6) : 1e6;

  const manoI = tramo(t, 1.55, 2.0), manoD = tramo(t, 1.95, 2.4);
  const cabezaF = tramo(t, 2.35, 3.05), torsoF = tramo(t, 3.0, 3.6);
  const caida = tramo(t, 3.6, 4.05), levanta = tramo(t, 4.25, 4.95);
  const tira = pulso(t, 2.95, 3.6);

  if(t < 4.05){
    // cuerpo tumbado hacia fuera, encogido para caber y estirándose como goma
    const k = mezcla(mezcla(0.5, 0.78, cabezaF), 1, caida);
    st.escala = k;
    const rx = mezcla(1.5, 0.05, caida);
    o.rx = rx;
    o.est = 1 - tira * 0.12;
    o.sq = 1 + tira * 0.3;
    // la cabeza atraviesa primero el vidrio
    const zCabeza = mezcla(mezcla(-2, 19, cabezaF), 27, torsoF);
    const yCabeza = mezcla(PY, PY - 2, torsoF);
    const hy = 66 * k * o.sq;
    o.x = mezcla(PX, 0, caida);
    o.y = mezcla(yCabeza - hy * Math.cos(rx), 0, caida);
    o.z = mezcla(zCabeza - hy * Math.sin(rx), SALIDA_Z, caida);
    o.hx = -rx * 0.95 + Math.sin(t * 13) * 0.08;
    o.hz = Math.sin(t * 5.5) * 0.35 * (1 - caida);
    o.boca = 0.1 + pulso(t, 2.8, 3.7) * 0.75;
    o.leng = pulso(t, 2.9, 3.8) * 1.1;
    o.tIncl = 0.05; o.cola = 0.2;
    o.pIx = -3; o.pIy = 6; o.pIz = -2; o.pDx = 3; o.pDy = 6; o.pDz = -2;
    // manos: salen por la pantalla y se agarran al marco
    const manos = [[-1, manoI], [1, manoD]];
    for(const [s, f] of manos){
      mundo(PX + s * 13 * f, PY - 3 * f + pulso(f, 0, 1) * 7, mezcla(2, 13.5, suave(f * 1.7)), vM);
      aGato(st, e, vM.x, vM.y, vM.z, vG);
      const soltar = caida;
      const mx = mezcla(vG.x, s * 14, soltar), my = mezcla(vG.y, 4, soltar), mz = mezcla(vG.z, 14, soltar);
      if(s < 0){ o.mIx = mx; o.mIy = my; o.mIz = mz; o.mIg = 1.1 * f * (1 - soltar); }
      else { o.mDx = mx; o.mDy = my; o.mDz = mz; o.mDg = 1.1 * f * (1 - soltar); }
    }
  } else {
    // 4.05 - 5 s: aterriza aplastado, se incorpora crujiendo y sonríe
    st.escala = 1;
    o.x = 0; o.y = 0; o.z = SALIDA_Z; o.rx = 0;
    o.sq = 1 - pulso(t, 4.05, 4.4) * 0.34;
    o.cad = mezcla(15, CADERA, levanta);
    o.tIncl = mezcla(1.15, 0.16, levanta);
    o.hx = mezcla(-0.9, -0.12, levanta);
    o.hz = pulso(t, 4.45, 4.85) * 0.75 + 0.12;
    o.boca = 0.08 + tramo(t, 4.5, 4.75) * 0.3;
    o.mIx = -15; o.mIy = mezcla(3, 20, levanta); o.mIz = mezcla(13, 4, levanta);
    o.mDx = 15; o.mDy = mezcla(3, 19, levanta); o.mDz = mezcla(13, 5, levanta);
    o.pIx = -7; o.pIz = -2; o.pDx = 7; o.pDz = 3;
  }

  // salpicaduras de tinta por donde atraviesa
  if(t > 1.55 && t < 3.9 && Math.random() < dt * 34){
    mundo(PX + azar(-10, 10), PY + azar(-8, 8), 12, vM);
    rafaga(st, 'gota', 2, vM.x, vM.y, vM.z, {v0: 4, v1: 22, u0: -5, u1: 28, t0: 0.6, t1: 1.7, colores: TINTA, suelo: 2, dx: fx * 18, dz: fz * 18, vida0: 0.7, vida1: 1.4});
  }
  for(const [nombre, momento, s] of [['gI', 1.95, -1], ['gD', 2.35, 1]]){
    if(marca(st, nombre, t >= momento)){
      mundo(PX + s * 13, PY - 3, 13, vM);
      estallido(vM.x, vM.y, vM.z, 9, 0xe9e6da, 0.25);
      rafaga(st, 'trozo', 8, vM.x, vM.y, vM.z, {v0: 8, v1: 30, u0: 5, u1: 35, t0: 0.6, t1: 1.8, ey: 0.4, colores: [0x8a5830, 0xb08d46], suelo: 1, giro: 11});
      shake = Math.max(shake, 0.16);
    }
  }
  if(marca(st, 'aterriza', t >= 4.05)){
    const x = e.x + fx * SALIDA_Z, z = e.z + fz * SALIDA_Z;
    anillo(x, z, 40, 0x2a2733);
    marcaSuelo(st, x, z, 17, 0x08070b, 2.4);
    rafaga(st, 'gota', 30, x, 3, z, {r: 6, v0: 20, v1: 60, u0: 15, u1: 55, t0: 0.8, t1: 2.2, colores: TINTA, suelo: 2, vida0: 0.8, vida1: 1.6});
    rafaga(st, 'humo', 10, x, 3, z, {r: 12, v0: 15, v1: 36, u0: 4, u1: 16, t0: 3, t1: 5, colores: HUMO, g: -5, crece: 1, freno: 2.2});
    shake = Math.max(shake, 0.34);
  }
  // sobrecarga antes de estallar
  if(t > 4.3 && t < 4.65){
    const s = 1 + tramo(t, 4.3, 4.65) * 0.2 + Math.sin(st.reloj * 60) * 0.03;
    g.scale.set(s, s * (1 - Math.sin(st.reloj * 45) * 0.04), s);
    tv.cara.visible = Math.sin(st.reloj * 50) > 0;
    if(Math.random() < dt * 60) rafaga(st, 'luz', 3, e.x, azar(14, 36), e.z, {r: 18, v0: 10, v1: 40, u0: 0, u1: 40, t0: 0.5, t1: 1.3, colores: [0xbfe6ff, 0xffffff, 0xffe9a0], vida0: 0.15, vida1: 0.35});
  }
  if(marca(st, 'explota', t >= 4.65)) explotarTV(st, e);
}

function explotarTV(st, e){
  st.tv.grupo.visible = false;
  destello(st, e.x, 25, e.z, 55, 0xfff4cf);
  estallido(e.x, 25, e.z, 62, 0x9fd8ff, 0.45);
  estallido(e.x, 22, e.z, 38, 0xffb347, 0.35);
  anillo(e.x, e.z, 95, 0xe5e7eb);
  anillo(e.x, e.z, 62, 0xffb347);
  marcaSuelo(st, e.x, e.z, 34, 0x120d08, 4.5);
  // tablones, vidrio, perillas y antenas
  rafaga(st, 'trozo', 28, e.x, 24, e.z, {r: 12, v0: 30, v1: 95, u0: 25, u1: 120, t0: 3, t1: 7, ey: 0.3, ez: 0.6, colores: [0x6b3f22, 0x3f2412, 0x8a5830], g: 220, suelo: 1, giro: 10, vida0: 1.1, vida1: 2.2});
  rafaga(st, 'trozo', 22, e.x, 24, e.z, {r: 9, v0: 40, v1: 120, u0: 0, u1: 90, t0: 1, t1: 3, ez: 0.15, colores: [0xcfefff, 0x8fb8d0, 0xffffff], g: 200, suelo: 1, giro: 16});
  rafaga(st, 'trozo', 8, e.x, 30, e.z, {r: 6, v0: 30, v1: 80, u0: 50, u1: 120, t0: 2, t1: 3, ex: 0.4, ey: 4, ez: 0.4, colores: [0xb08d46, 0xd8ceb0], g: 210, suelo: 1, giro: 14, vida0: 1.2, vida1: 2});
  rafaga(st, 'luz', 55, e.x, 24, e.z, {r: 5, v0: 40, v1: 150, u0: -10, u1: 110, t0: 0.6, t1: 1.6, colores: CHISPA, g: 160, suelo: 1, vida0: 0.25, vida1: 0.9});
  rafaga(st, 'humo', 22, e.x, 18, e.z, {r: 15, v0: 5, v1: 30, u0: 12, u1: 45, t0: 4, t1: 8, colores: HUMO, g: -10, crece: 0.9, freno: 1.8, vida0: 0.9, vida1: 1.9});
  shake = Math.max(shake, 0.62);
}

function terminarAparicion(st, e){
  // el punto de aterrizaje pasa a ser la posición lógica (sin salto visual)
  const fx = Math.sin(e.rot), fz = Math.cos(e.rot);
  e.x += fx * SALIDA_Z; e.z += fz * SALIDA_Z;
  st.pose.z -= SALIDA_Z; st.obj.z = 0;
  st.tv.grupo.visible = false;
  st.rig.raiz.visible = true;
  st.plano.constant = 1e6;
  st.escala = 1;
  e.estado = 'normal';
  e.invulnerable = false;
  e.ignoradoPorColoso = false;
  e.hp = e.hpRespaldo;
  e.te = 0;
  e.lx = e.x; e.lz = e.z;
  e.cd = 0.25;
  e.spd = CC_SPD;
  if(e.lab){
    e.lastPct = -1;
    syncEntLabel(e);
    e.lab.visible = true;
  }
}

// =====================================================================
//  6. COMBATE
// =====================================================================
// "golpes" = cuántos impactos encadena el ataque (uno por cada cadencia)
const ATAQUES_1 = [['latigo', 1], ['bofetadas', 2], ['mazo', 2], ['mordida', 2], ['cola', 1]];
const ATAQUES_2 = [['frenesi', 4], ['devorar', 3], ['pozo', 2], ['rueda', 3], ['mazo', 2]];

function elegirAtaque(st, e){
  const lista = e.fase2 ? ATAQUES_2 : ATAQUES_1;
  if(!st.bolsa.length){
    st.bolsa = lista.slice();
    for(let i = st.bolsa.length - 1; i > 0; i--){
      const j = (Math.random() * (i + 1)) | 0;
      const tmp = st.bolsa[i]; st.bolsa[i] = st.bolsa[j]; st.bolsa[j] = tmp;
    }
    if(st.bolsa.length > 1 && st.bolsa[st.bolsa.length - 1][0] === st.ataque){
      st.bolsa.unshift(st.bolsa.pop());
    }
  }
  const [nombre, golpes] = st.bolsa.pop();
  st.ataque = nombre;
  st.golpes = golpes;
  st.paso = 0;
}

// pone una mano sobre el Coloso: lateral y altura en unidades del mundo
function manoAlColoso(st, e, lado, lateral, altura, frente, f){
  const dx = e.x - npc.x, dz = e.z - npc.z, d = Math.hypot(dx, dz) || 1;
  const ux = dx / d, uz = dz / d;
  aGato(st, e, npc.x + ux * frente + uz * lateral, altura, npc.z + uz * frente - ux * lateral, vG);
  const o = st.obj;
  if(lado < 0){ o.mIx = mezcla(o.mIx, vG.x, f); o.mIy = mezcla(o.mIy, vG.y, f); o.mIz = mezcla(o.mIz, vG.z, f); }
  else { o.mDx = mezcla(o.mDx, vG.x, f); o.mDy = mezcla(o.mDy, vG.y, f); o.mDz = mezcla(o.mDz, vG.z, f); }
}
function mano(o, lado, x, y, z, f){
  if(lado < 0){ o.mIx = mezcla(o.mIx, x, f); o.mIy = mezcla(o.mIy, y, f); o.mIz = mezcla(o.mIz, z, f); }
  else { o.mDx = mezcla(o.mDx, x, f); o.mDy = mezcla(o.mDy, y, f); o.mDz = mezcla(o.mDz, z, f); }
}

// u: 0 = recién golpeó, 1 = momento del impacto
function poseAtaque(st, e, u){
  const o = st.obj;
  const prep = tramo(u, 0.2, 0.68);       // anticipación
  const golpe = tramo(u, 0.72, 1.0);      // latigazo final
  const carga = prep * (1 - golpe);
  const resto = 1 - tramo(u, 0.0, 0.42);  // seguimiento del golpe anterior
  const paso = st.paso, nom = st.ataque;
  const d = Math.hypot(npc.x - e.x, npc.z - e.z);
  const lado = (paso + st.alt) % 2 ? 1 : -1;
  o.pIx = -8; o.pIz = -4; o.pDx = 8; o.pDz = 5;
  o.boca = 0.14 + carga * 0.2;

  if(nom === 'latigo'){
    // gira el torso, enrolla el brazo atrás y lo dispara estirado como goma
    o.tGiro = lado * (carga * 0.85 - golpe * 0.55);
    o.tIncl = 0.16 - carga * 0.3 + golpe * 0.4;
    o.hy = -o.tGiro * 0.7;
    o.z = -carga * 7 + golpe * 9;
    mano(o, lado, lado * 26, 46, -20, carga);
    manoAlColoso(st, e, lado, lado * 4, 62, 15, golpe);
    mano(o, -lado, -lado * 17, 38, -6, carga);
    if(lado < 0) o.mIg = golpe * 1.2; else o.mDg = golpe * 1.2;
  } else if(nom === 'bofetadas'){
    // bofetadas cruzadas de dibujo animado, con medio giro
    o.tGiro = lado * (carga * 0.7 - golpe * 0.8);
    o.tLad = lado * carga * 0.22;
    o.pGiro = o.tGiro * 0.35;
    o.hz = -lado * 0.4 * (carga + golpe * 0.5);
    mano(o, lado, lado * 34, 64, -4, carga);
    manoAlColoso(st, e, lado, -lado * 13, 58, 14, golpe);
    mano(o, -lado, -lado * 8, 44, 9, carga * 0.8);
    o.sq = 1 - carga * 0.08 + golpe * 0.07;
  } else if(nom === 'mazo'){
    if(paso === 0){
      // los dos guantes juntos, inflados como un mazo, sobre la cabeza
      o.tIncl = 0.16 - carga * 0.55 + golpe * 0.75;
      o.cad = CADERA - carga * 7 + golpe * 1;
      o.sq = 1 - carga * 0.15 + pulso(u, 0.7, 1) * 0.2;
      o.hx = -0.1 - carga * 0.4 + golpe * 0.3;
      for(const s of [-1, 1]){
        mano(o, s, s * 4, 96, -12, carga);
        manoAlColoso(st, e, s, s * 4, 52, 16, golpe);
      }
    } else {
      // rebote: apoya los guantes en el suelo y suelta una onda
      o.tIncl = mezcla(0.3, 0.95, golpe) - carga * 0.3;
      o.cad = CADERA - golpe * 9;
      o.hx = -0.6;
      for(const s of [-1, 1]){
        mano(o, s, s * 18, 66, 4, carga);
        mano(o, s, s * 8, 3, 30, golpe);
      }
    }
  } else if(nom === 'mordida'){
    // estira el cuello y la mandíbula se desencaja
    o.cuello = 1 + golpe * 1.9 - carga * 0.25 + (paso ? resto * 1.2 : 0);
    o.tIncl = 0.16 - carga * 0.45 + golpe * 0.85;
    o.cad = CADERA - carga * 5;
    o.z = -carga * 6 + golpe * lim((d - 62) / 1, 0, 14);
    o.boca = paso === 0 ? 0.15 + prep * 0.95 - golpe * golpe * 0.9 : 0.25 + carga * 0.4;
    o.leng = paso === 0 ? carga : 0.6;
    o.hx = -0.1 - carga * 0.35 - golpe * 0.45;
    o.hz = paso === 1 ? Math.sin(u * 40) * 0.45 * prep : 0.1;
    mano(o, -1, -24, 40, -12, Math.max(carga, golpe));
    mano(o, 1, 24, 40, -12, Math.max(carga, golpe));
  } else if(nom === 'cola'){
    // giro completo de peonza: la cola azota
    o.ry = TAU * tramo(u, 0.42, 1.0);
    o.cad = CADERA - prep * 6;
    o.cola = 0.05;
    o.tIncl = 0.45;
    o.hy = -Math.sin(o.ry) * 0.7;
    mano(o, -1, -30, 44, 0, prep);
    mano(o, 1, 30, 44, 0, prep);
  } else if(nom === 'frenesi'){
    // molinillo de garras, brazos alternados muy estirados
    o.tGiro = lado * (carga * 0.6 - golpe * 0.5);
    o.tIncl = 0.45 + Math.sin(u * TAU) * 0.12;
    o.cad = CADERA - 4;
    o.boca = 0.55 + golpe * 0.25;
    o.leng = 0.9;
    o.hz = lado * 0.3;
    mano(o, lado, lado * 30, 74, -8, carga);
    manoAlColoso(st, e, lado, lado * 6, 40 + ((paso * 23) % 45), 15, golpe);
    mano(o, -lado, -lado * 26, 62, -4, Math.max(0.3, prep) * (1 - resto));
    manoAlColoso(st, e, -lado, -lado * 8, 50, 16, resto);
  } else if(nom === 'devorar'){
    if(paso === 0){
      // agarra con las dos manos
      for(const s of [-1, 1]){
        mano(o, s, s * 34, 60, 0, carga);
        manoAlColoso(st, e, s, s * 21, 58, 4, golpe);
      }
      o.boca = 0.3 + prep * 0.5;
      o.tIncl = 0.1 + golpe * 0.3;
    } else {
      // mordisco con la cabeza entera
      for(const s of [-1, 1]) manoAlColoso(st, e, s, s * 21, 58, 4, 1);
      o.cuello = 1 + golpe * 1.7 + resto * 0.6;
      o.tIncl = 0.35 - carga * 0.55 + golpe * 0.6;
      o.boca = 0.2 + prep * 1.1 - golpe * golpe * 1.0;
      o.hz = Math.sin(u * 26) * 0.3 * carga + (paso === 2 ? 0.45 : -0.25) * golpe;
      o.leng = carga;
    }
  } else if(nom === 'pozo'){
    // hunde los brazos en la tierra; sus manos brotan bajo el Coloso
    const dentro = Math.max(golpe, paso === 1 ? 1 : 0);
    o.cad = CADERA - 10 - dentro * 4;
    o.tIncl = mezcla(-0.15, 1.05, dentro) + Math.sin(u * 34) * 0.06 * dentro;
    o.hx = -0.75 * dentro;
    o.hy = Math.sin(st.reloj * 8) * 0.35;
    o.boca = 0.5;
    for(const s of [-1, 1]){
      mano(o, s, s * 16, 92, -6, paso === 0 ? carga : 0);
      mano(o, s, s * 13, -9, 24, dentro);
    }
  } else if(nom === 'rueda'){
    // voltereta lateral imposible (rueda de caricatura)
    o.rz = -lado * TAU * tramo(u, 0.3, 1.0);
    const giro = pulso(u, 0.3, 1.0);
    o.y = giro * 14 * st.escala;    // el eje de giro se compensa en ejeRueda()
    o.boca = 0.6; o.leng = 0.8;
    o.tIncl = 0.05;
    for(const s of [-1, 1]) mano(o, s, s * 27, 62, 2, Math.min(1, prep * 1.5));
    o.pIx = -13; o.pIz = 0; o.pDx = 13; o.pDz = 0;
    if(golpe > 0.5) manoAlColoso(st, e, lado, lado * 5, 60, 15, (golpe - 0.5) * 2);
  }
}

function impacto(st, e){
  const nom = st.ataque, paso = st.paso;
  const dx = e.x - npc.x, dz = e.z - npc.z, d = Math.hypot(dx, dz) || 1;
  const hx = npc.x + dx / d * 25, hz = npc.z + dz / d * 25;
  const lado = (paso + st.alt) % 2 ? 1 : -1;
  const grande = e.fase2 ? 1.35 : 1;
  let y = 56;

  e.nGolpes++;
  hurtNpc(e.dmg);

  if(nom === 'latigo'){
    y = 62;
    tajo(st, hx, y, hz, lado * 0.8, 15, 0xffffff);
    estallido(hx, y, hz, 19, 0xfff2b0, 0.22);
  } else if(nom === 'bofetadas'){
    y = 58;
    destello(st, hx, y, hz, 14, 0xffffff);
    anillo(hx, hz, 30, 0xf8fafc);
    tajo(st, hx, y, hz, lado * 1.9, 12, 0xff5a5a);
  } else if(nom === 'mazo'){
    y = paso === 0 ? 62 : 4;
    const fx = Math.sin(e.rot), fz = Math.cos(e.rot);
    const x = paso === 0 ? hx : e.x + fx * 30 * st.escala, z = paso === 0 ? hz : e.z + fz * 30 * st.escala;
    destello(st, x, y + 3, z, 20 * grande, 0xfff2b0);
    anillo(x, z, paso === 0 ? 42 : 72, paso === 0 ? 0xffffff : 0x2a2733);
    marcaSuelo(st, x, z, 16 * grande, 0x08070b, 2.2);
    rafaga(st, 'trozo', 14, x, 3, z, {r: 8, v0: 20, v1: 60, u0: 25, u1: 70, t0: 1.4, t1: 3.4, colores: ARENA_C, g: 200, suelo: 1, giro: 10});
    shake = Math.max(shake, 0.4);
  } else if(nom === 'mordida' || nom === 'devorar'){
    y = 66;
    for(let i = 0; i < 2; i++) tajo(st, hx, y + (i ? -7 : 7), hz, i ? -1.57 - 0.2 : 1.57 - 0.2, 15 * grande, 0xf4ecc0);
    estallido(hx, y, hz, 22, 0xc0182a, 0.3);
    rafaga(st, 'gota', 12, hx, y, hz, {v0: 15, v1: 55, u0: 0, u1: 55, t0: 0.8, t1: 2, colores: [0x8c0712, 0xb91c2e], suelo: 2, vida0: 0.6, vida1: 1.2});
  } else if(nom === 'cola'){
    y = 34;
    anillo(e.x, e.z, 70, 0x1a1720);
    anillo(hx, hz, 30, 0xffffff);
    tajo(st, hx, y, hz, 0, 20, 0x8b8696);
  } else if(nom === 'pozo'){
    y = 40;
    for(let i = 0; i < 3; i++){
      const a = Math.random() * TAU, rr = 14 + i * 9;
      manoDeTinta(st, npc.x + Math.cos(a) * rr, npc.z + Math.sin(a) * rr, 30 + i * 12);
    }
    anillo(npc.x, npc.z, 52, 0x08070b);
    marcaSuelo(st, npc.x, npc.z, 34, 0x08070b, 1.8);
    shake = Math.max(shake, 0.28);
  } else {
    y = 40 + ((paso * 23) % 45);
    tajo(st, hx, y, hz, lado * (0.5 + paso * 0.4), 17, paso % 2 ? 0xff3b4a : 0xffffff);
    estallido(hx, y, hz, 17, 0xff5252, 0.2);
  }
  rafaga(st, 'gota', 9, hx, y, hz, {v0: 15, v1: 50, u0: 0, u1: 45, t0: 0.7, t1: 2, colores: TINTA, suelo: 2, vida0: 0.5, vida1: 1.1});
  rafaga(st, 'luz', 9, hx, y, hz, {v0: 30, v1: 90, u0: -10, u1: 60, t0: 0.5, t1: 1.2, colores: CHISPA, g: 150, vida0: 0.15, vida1: 0.4});
  shake = Math.max(shake, e.fase2 ? 0.24 : 0.15);
}

// ---------- locomoción ----------
function poseCarrera(st, e, b){
  const o = st.obj;
  const s = st.escala;
  const f = st.fase;
  const cuadr = e.fase2 ? 1 : 0;
  // apoyo: el pie retrocede a la velocidad del suelo; vuelo: avanza en arco
  const pie = desfase => {
    let c = ((f / TAU + desfase) % 1 + 1) % 1;
    const z = st.zancada / s;
    if(c < 0.5) return {z: z * (0.5 - c * 2), y: 0};
    const v = (c - 0.5) * 2;
    return {z: z * (-0.5 + suave(v)), y: Math.sin(v * Math.PI)};
  };
  const a = pie(0), c = pie(0.5);
  if(!cuadr){
    // zancada larga e inquietante, brazos sueltos arrastrando hacia atrás
    o.pIx = -5.5; o.pIz = a.z * b; o.pIy = 2.2 + a.y * 13 * b;
    o.pDx = 5.5; o.pDz = c.z * b; o.pDy = 2.2 + c.y * 13 * b;
    o.cad = CADERA - 2.5 * b - Math.abs(Math.cos(f)) * 2.4 * b;
    o.tIncl = 0.16 + 0.4 * b;
    o.tGiro = Math.sin(f) * 0.3 * b; o.pGiro = -o.tGiro * 0.6;
    o.tLad = Math.cos(f) * 0.1 * b; o.pLad = -o.tLad;
    o.hx = -0.45 * b; o.hz = Math.sin(f * 0.5) * 0.28;
    o.mIx = -19; o.mIy = 27 + Math.sin(f - 1.2) * 9; o.mIz = -13 + c.z * 0.75;
    o.mDx = 19; o.mDy = 27 + Math.sin(f + 1.9) * 9; o.mDz = -13 + a.z * 0.75;
    o.mIg = -0.4; o.mDg = -0.4;
    o.boca = 0.12;
  } else {
    // galope a cuatro patas, como una araña de goma
    const h = pie(0.62), i = pie(0.12);
    o.cad = 25 + Math.sin(f * 2) * 2.2 * b;
    o.pIncl = 0.35;
    o.pIx = -9; o.pIz = -9 + a.z * b; o.pIy = 2.2 + a.y * 11 * b;
    o.pDx = 9; o.pDz = -9 + c.z * b; o.pDy = 2.2 + c.y * 11 * b;
    o.tIncl = 1.05 + Math.sin(f * 2) * 0.12;
    o.tGiro = Math.sin(f) * 0.18;
    o.mIx = -17; o.mIy = 9 + h.y * 14 * b; o.mIz = 19 + h.z * b;
    o.mDx = 17; o.mDy = 9 + i.y * 14 * b; o.mDz = 19 + i.z * b;
    o.hx = -1.25; o.hz = Math.sin(f) * 0.35;
    o.boca = 0.5 + Math.sin(f * 2) * 0.15; o.leng = 1;
    o.cola = 0.75;
  }
}

function poseReposo(st, e){
  const o = st.obj, t = st.reloj;
  const resp = Math.sin(t * 2.6);
  o.cad = CADERA + resp * 0.8;
  o.tIncl = 0.16 + resp * 0.04 + (e.fase2 ? 0.2 : 0);
  o.hz = 0.12 + Math.sin(t * 0.9) * 0.28;
  o.hy = Math.sin(t * 0.55) * 0.3;
  o.mIy = 20 + resp; o.mDy = 19 - resp;
  o.mIg = Math.sin(t * 7) * 0.12; o.mDg = -o.mIg;
  o.boca = e.fase2 ? 0.45 + resp * 0.1 : 0.06;
  o.leng = e.fase2 ? 0.9 : 0;
}

// el Coloso cayó: baile burlón de los años 30
function poseBaile(st){
  const o = st.obj, t = st.reloj * 7;
  o.cad = CADERA - 3 - Math.abs(Math.sin(t)) * 5;
  o.x = Math.sin(t * 0.5) * 6;
  o.tLad = Math.sin(t * 0.5) * 0.25; o.hz = -o.tLad * 1.8;
  o.tIncl = -0.1; o.hx = -0.25;
  o.mIx = -24; o.mIy = 48 + Math.sin(t) * 16; o.mIz = 6;
  o.mDx = 24; o.mDy = 48 - Math.sin(t) * 16; o.mDz = 6;
  o.pIy = 2.2 + Math.max(0, Math.sin(t)) * 9; o.pDy = 2.2 + Math.max(0, -Math.sin(t)) * 9;
  o.pIx = -8; o.pDx = 8;
  o.boca = 0.5 + Math.sin(t * 2) * 0.35;
}

// =====================================================================
//  7. MUTACIÓN A FASE 2
// =====================================================================
function empezarMutacion(st, e){
  e.fase2 = true;
  e.scaleTarget = 2.0;
  e.growTimer = CC_GROW_DUR;
  e.rate = CC_BASE_RATE * 0.5;
  e.cd = Math.min(e.cd, e.rate);
  st.bolsa.length = 0;
  st.ataque = null;
  st.revelados = 0;
  log('🐈‍⬛ Cartoon Cat está enojado...');
  anillo(e.x, e.z, 50, 0x8c0712);
  marcaSuelo(st, e.x, e.z, 30, 0x2a0309, 3);
}

function revelar(st, e){
  // orden: grietas, ojos, púas, costillas, fauces, tentáculos
  const r = st.rig, p = e.growTimer > 0 ? 1 - e.growTimer / CC_GROW_DUR : 1;
  const total = r.p2.length;
  const hasta = Math.min(total, Math.floor(lim((p - 0.1) / 0.75, 0, 1) * total + 0.001));
  while(st.revelados < hasta){
    r.p2[st.revelados++].visible = true;
    aMundo(st, e, azar(-6, 6), azar(40, 64), 6, vM);
    estallido(vM.x, vM.y, vM.z, 13, 0xc0182a, 0.22);
    rafaga(st, 'gota', 8, vM.x, vM.y, vM.z, {v0: 20, v1: 65, u0: 0, u1: 60, t0: 1, t1: 3, colores: [0x08070b, 0x8c0712, 0x141119], suelo: 2, vida0: 0.7, vida1: 1.5});
    rafaga(st, 'trozo', 3, vM.x, vM.y, vM.z, {v0: 20, v1: 55, u0: 10, u1: 60, t0: 1, t1: 3, ey: 0.4, colores: [0xcfc6ac, 0x141119], suelo: 1, giro: 14});
    shake = Math.max(shake, 0.22);
  }
  if(st.revelados >= total && !st.hechos.garras){
    st.hechos.garras = true;
    for(const g of r.garras) g.visible = true;
  }
}

function poseMutacion(st, e){
  const o = st.obj;
  const p = 1 - e.growTimer / CC_GROW_DUR;
  const conv = 1 - tramo(p, 0.7, 0.85);
  const rugido = tramo(p, 0.72, 0.86);
  // convulsión: poses rotas a saltos, luego el rugido
  const n = Math.floor(st.reloj * 17);
  const r = k => (Math.sin(n * (12.9 + k * 7.7)) * 43758.5453 % 1);
  o.tIncl = mezcla(0.7 + r(1) * 0.5, -0.45, rugido);
  o.tGiro = r(2) * 0.8 * conv; o.tLad = r(3) * 0.5 * conv;
  o.hz = r(4) * 1.1 * conv; o.hy = r(5) * 0.8 * conv;
  o.hx = mezcla(r(6) * 0.5, -0.75, rugido);
  o.cuello = 1 + Math.abs(r(7)) * 0.9 * conv + rugido * 0.35;
  o.cad = CADERA - 8 * conv;
  o.sq = 1 + Math.sin(st.reloj * 38) * 0.11 * conv;
  o.boca = mezcla(0.35, 1.15, rugido);
  o.leng = 0.5 + rugido * 0.7;
  for(const s of [-1, 1]){
    mano(o, s, s * (10 + r(8 + s) * 9), 50 + r(10 + s) * 16, 12, conv);
    mano(o, s, s * 36, 62, -10, rugido);
  }
  o.pIx = -10; o.pDx = 10;
  if(rugido > 0.5 && !st.hechos.rugido){
    st.hechos.rugido = true;
    anillo(e.x, e.z, 105, 0xdc2626);
    anillo(e.x, e.z, 70, 0x08070b);
    estallido(e.x, 70, e.z, 70, 0xef4444, 0.45);
    destello(st, e.x, 75, e.z, 34, 0xff3040);
    rafaga(st, 'gota', 36, e.x, 6, e.z, {r: 12, v0: 40, v1: 95, u0: 10, u1: 60, t0: 1.2, t1: 3, colores: TINTA, suelo: 2, vida0: 0.8, vida1: 1.6});
    shake = Math.max(shake, 0.7);
  }
}

// =====================================================================
//  8. MUERTE: cabeza a 180°, cuerpo de trapo, absorción y charco
// =====================================================================
const T_GIRO = 1.35, T_TRAPO = 2.75, T_HUNDE = 4.6;

function iniciarMuerte(st, e){
  if(st.muriendo) return;
  st.muriendo = true;
  st.vivo = false;
  st.tm = 0;
  st.hechos = {};
  e.estado = 'muriendo';
  e.invulnerable = true;
  e.ignoradoPorColoso = true;
  e.hpRespaldo = null;    // evita que game.js le devuelva vida por estar oculto
  e.hp = 0;
  e.spd = 0;
  e.busy = true;
  if(e.lab) e.lab.visible = false;
  // completar la mutación si murió a mitad de ella
  if(e.fase2){
    for(const g of st.rig.p2) g.visible = true;
    for(const g of st.rig.garras) g.visible = true;
    st.revelados = st.rig.p2.length;
  }
  st.plano.constant = 1e6;
  st.tv.grupo.visible = false;
  st.rig.raiz.visible = true;
  st.ejeX = st.pose.x; st.ejeZ = st.pose.z;
  // péndulos para brazos y cabeza de trapo
  const c = st.pose;
  st.trapo = [
    {x: c.mIx, y: c.mIy, z: c.mIz, vx: -14, vy: 10, vz: -6},
    {x: c.mDx, y: c.mDy, z: c.mDz, vx: 14, vy: 16, vz: -10}
  ];
  log('🐈‍⬛ Cartoon Cat se ha desvanecido en tinta...');
  estallido(e.x, e.h * 0.55, e.z, 40, 0xffffff, 0.3);
  rafaga(st, 'gota', 26, e.x, e.h * 0.55, e.z, {r: 7, v0: 25, v1: 75, u0: 0, u1: 70, t0: 1, t1: 3, colores: TINTA, suelo: 2, vida0: 0.9, vida1: 1.8});
  shake = Math.max(shake, 0.4);
}

// charco: discos irregulares calculados en el mundo y recortados en las paredes
function crearCharco(st, x, z, radio){
  const SEG = 40, DISCOS = 9;
  const pos = new Float32Array(DISCOS * SEG * 9), nor = new Float32Array(pos.length);
  for(let i = 1; i < nor.length; i += 3) nor[i] = 1;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  const mat = new THREE.MeshStandardMaterial({color: 0x050408, roughness: 0.18, metalness: 0.35, transparent: true, opacity: 0.96, depthWrite: false});
  const malla = new THREE.Mesh(geo, mat);
  malla.frustumCulled = false;
  malla.receiveShadow = true;
  scene.add(malla);
  const discos = [{x: 0, z: 0, r: 1, f: Math.random() * 9}];
  for(let i = 1; i < DISCOS; i++){
    const a = i / (DISCOS - 1) * TAU + azar(-0.3, 0.3);
    discos.push({x: Math.cos(a) * azar(0.9, 1.2), z: Math.sin(a) * azar(0.9, 1.2), r: azar(0.09, 0.24), f: Math.random() * 9});
  }
  // los ojos y la sonrisa quedan flotando un momento en la tinta
  const cara = new THREE.Group();
  const blanco = new THREE.MeshBasicMaterial({color: 0xf4f1e4, transparent: true});
  const negro = new THREE.MeshBasicMaterial({color: 0x000000, transparent: true});
  for(const s of [-1, 1]){
    const rr = s < 0 ? 1.2 : 0.9;
    const oj = new THREE.Mesh(new THREE.CircleGeometry(1, 14), blanco);
    oj.scale.set(3.6 * rr, 5 * rr, 1); oj.position.set(s * 6, 5, 0);
    const pu = new THREE.Mesh(new THREE.CircleGeometry(1, 8), negro);
    pu.scale.set(1.1, 2.1, 1); pu.position.set(s * 5.6, 4.6, 0.1);
    cara.add(oj, pu);
  }
  for(let i = 0; i < 11; i++){
    const d = new THREE.Mesh(box(1.5, 2.6 + (i % 3) * 0.5, 0.2), blanco);
    const xx = -9 + i * 1.8;
    d.position.set(xx, -5 + 0.06 * xx * xx, 0);
    d.rotation.z = xx * 0.11;
    cara.add(d);
  }
  cara.rotation.x = -Math.PI / 2;
  cara.userData.tam = radio / 34;
  cara.position.set(lim(x, -MURO + radio * 0.4, MURO - radio * 0.4), 0.9, lim(z, -MURO + radio * 0.4, MURO - radio * 0.4));
  cara.visible = false;
  scene.add(cara);
  st.charco = {malla, geo, pos, discos, SEG, x, z, radio, cara, blanco, negro};
}

function dibujarCharco(ch, crece, t){
  const {pos, discos, SEG} = ch;
  let k = 0;
  for(let n = 0; n < discos.length; n++){
    const d = discos[n];
    const rad = ch.radio * d.r * (n === 0 ? crece : suave((crece - 0.4) / 0.6));
    const cx = lim(ch.x + d.x * ch.radio * crece, -MURO, MURO);
    const cz = lim(ch.z + d.z * ch.radio * crece, -MURO, MURO);
    const y = n === 0 ? 0.55 : 0.5;
    let px = 0, pz2 = 0, x0 = 0, z0 = 0;
    for(let i = 0; i <= SEG; i++){
      const a = i / SEG * TAU;
      const borde = 1 + Math.sin(a * 5 + d.f + t * 1.7) * 0.07 + Math.sin(a * 9 - d.f * 2 - t * 1.1) * 0.05;
      const x = i === SEG ? x0 : lim(cx + Math.cos(a) * rad * borde, -MURO, MURO);
      const z = i === SEG ? z0 : lim(cz + Math.sin(a) * rad * borde, -MURO, MURO);
      if(i === 0){ x0 = x; z0 = z; }
      else {
        pos[k++] = cx; pos[k++] = y; pos[k++] = cz;
        pos[k++] = x; pos[k++] = y; pos[k++] = z;
        pos[k++] = px; pos[k++] = y; pos[k++] = pz2;
      }
      px = x; pz2 = z;
    }
  }
  ch.geo.attributes.position.needsUpdate = true;
}

function quitarCharco(st){
  const ch = st.charco;
  if(!ch) return;
  scene.remove(ch.malla); scene.remove(ch.cara);
  liberar(ch.malla); liberar(ch.cara);
  ch.blanco.dispose(); ch.negro.dispose();
  st.charco = null;
}

function animarMuerte(st, e, dt){
  const t = st.tm;
  const o = st.obj;
  const r = st.rig;

  // 1) la cabeza gira 180° a tirones, crujiendo
  const giro = tramo(t, 0.18, 0.5) * 0.3 + tramo(t, 0.62, 0.86) * 0.3 + tramo(t, 1.0, 1.3) * 0.4;
  for(const [nombre, momento] of [['c1', 0.35], ['c2', 0.74], ['c3', 1.16]]){
    if(marca(st, nombre, t >= momento)){
      aMundo(st, e, 0, 56, 0, vM);
      estallido(vM.x, vM.y, vM.z, 11, 0xffffff, 0.16);
      rafaga(st, 'trozo', 6, vM.x, vM.y, vM.z, {v0: 10, v1: 40, u0: 0, u1: 35, t0: 0.7, t1: 1.8, ey: 0.35, colores: [0xcfc6ac, 0xffffff], suelo: 1, giro: 14});
      shake = Math.max(shake, 0.18);
    }
  }
  // 2) cuerpo aguado
  const flojo = tramo(t, T_GIRO, T_GIRO + 0.45);
  st.flacido = flojo;
  const caida = tramo(t, T_GIRO, T_GIRO + 0.9);
  const gel = Math.exp(-Math.max(0, t - T_GIRO) * 1.3) * flojo;
  const onda = k => Math.sin((t - T_GIRO) * 11 + k) * gel;

  o.x = st.ejeX; o.z = st.ejeZ; o.y = 0; o.ry = 0; o.rx = 0; o.rz = onda(0) * 0.12;
  o.hy = Math.PI * giro;
  o.hx = mezcla(-0.05, 0.42, caida) + onda(1) * 0.3;
  o.hz = mezcla(0.05, 0.65, caida) + onda(2) * 0.45;
  o.boca = mezcla(0.1, 0.75, caida);
  o.leng = flojo;
  o.cad = mezcla(CADERA, 12, caida) + Math.abs(onda(0.5)) * 6;
  o.tIncl = mezcla(0.05, 0.7, caida) + onda(2.5) * 0.35;
  o.tLad = onda(1.3) * 0.5 + caida * 0.22;
  o.tGiro = onda(3) * 0.4;
  o.cuello = 1 + flojo * 0.35 + Math.abs(onda(4)) * 0.4;
  o.sq = 1 + onda(0.7) * 0.16;
  o.pIx = mezcla(-6, -15, caida); o.pIz = mezcla(-1, 7, caida);
  o.pDx = mezcla(6, 16, caida); o.pDz = mezcla(2, -3, caida);
  // brazos: péndulos con gravedad y golpe contra el suelo
  if(t >= T_GIRO){
    for(let i = 0; i < 2; i++){
      const p = st.trapo[i], s = i ? 1 : -1;
      p.vy -= 150 * dt;
      p.vx += (s * 19 - p.x) * 5 * dt; p.vz += (4 - p.z) * 5 * dt;
      p.vx *= 1 - dt * 1.6; p.vz *= 1 - dt * 1.6;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if(p.y < 3){
        p.y = 3;
        if(p.vy < -30){
          aMundo(st, e, p.x, 2, p.z, vM);
          rafaga(st, 'gota', 5, vM.x, 2, vM.z, {v0: 8, v1: 26, u0: 8, u1: 26, t0: 0.6, t1: 1.6, colores: TINTA, suelo: 2});
        }
        p.vy *= -0.35;
      }
      mano(o, s, p.x, p.y, p.z, 1);
    }
  } else {
    o.mIx = -17; o.mIy = 24 + Math.sin(t * 40) * 1.5; o.mIz = 3;
    o.mDx = 17; o.mDy = 23 - Math.sin(t * 40) * 1.5; o.mDz = 3;
  }

  // 3) la arena lo absorbe
  const hunde = tramo(t, T_TRAPO, T_HUNDE);
  if(t >= T_TRAPO){
    o.y = -hunde * 46;
    o.sq = mezcla(1, 0.42, hunde) + onda(0.7) * 0.1;
    o.est = 1 + pulso(t, T_TRAPO, T_HUNDE) * 0.18;
    o.ry = hunde * 1.3;
    for(let i = 0; i < 2; i++){
      const s = i ? 1 : -1;
      mano(o, s, s * (19 - hunde * 9), 3 + Math.max(0, Math.sin(t * 9 + i)) * 5 * (1 - hunde), 6, 1);
    }
  }
  if(marca(st, 'absorbe', t >= T_TRAPO - 0.15)){
    crearCharco(st, e.x, e.z, CC_CHARCO_R * st.escala);
    anillo(e.x, e.z, 34 * st.escala, 0x8a6f45);
  }
  if(t >= T_TRAPO && t < T_HUNDE){
    // remolino de arena que se cierra sobre él
    if(Math.random() < dt * 45){
      const a = st.reloj * 5 + Math.random() * 2, rr = azar(20, 34) * st.escala;
      const x = e.x + Math.cos(a) * rr, z = e.z + Math.sin(a) * rr;
      emitir(st.fx.trozo, x, 1.5, z, -Math.cos(a) * rr * 1.1 - Math.sin(a) * 25, azar(14, 30), -Math.sin(a) * rr * 1.1 + Math.cos(a) * 25,
        azar(0.5, 0.9), 2, 1.4, 2, ARENA_C[(Math.random() * 4) | 0], {g: 70, suelo: 1, giro: 8});
    }
    if(Math.random() < dt * 14) rafaga(st, 'gota', 2, e.x, 2, e.z, {r: 18, v0: 3, v1: 14, u0: 20, u1: 45, t0: 0.8, t1: 2, colores: TINTA, suelo: 2});
  }
  if(t >= T_HUNDE) r.raiz.visible = false;

  // 4) charco: crece, permanece y se desvanece
  if(st.charco){
    const ch = st.charco;
    const crece = 0.1 + 0.9 * tramo(t, T_TRAPO - 0.15, T_HUNDE + 0.2);
    const fade = tramo(t, T_HUNDE + CC_CHARCO_T, T_HUNDE + CC_CHARCO_T + 1.3);
    dibujarCharco(ch, crece * (1 - fade * 0.25), t);
    ch.malla.material.opacity = 0.96 * (1 - fade);
    const cara = tramo(t, T_HUNDE - 0.1, T_HUNDE + 0.5) * (1 - tramo(t, T_HUNDE + 1.7, T_HUNDE + 2.6));
    ch.cara.visible = cara > 0.02;
    ch.blanco.opacity = cara * 0.9; ch.negro.opacity = cara;
    const tam = ch.cara.userData.tam;
    ch.cara.scale.set(tam, tam * (1 - pulso(t, T_HUNDE + 1.0, T_HUNDE + 1.25) * 0.92), 1);
    if(t > T_HUNDE && fade < 1 && Math.random() < dt * 9){
      const a = Math.random() * TAU, rr = Math.random() * ch.radio * 0.8;
      emitir(st.fx.gota, ch.x + Math.cos(a) * rr, 0.8, ch.z + Math.sin(a) * rr, 0, azar(3, 9), 0, azar(0.35, 0.8),
        1.8, 1.8, 1.8, 0x0b0a10, {g: 4, crece: 0.8});
    }
    if(marca(st, 'adios', t >= T_HUNDE + CC_CHARCO_T)){
      rafaga(st, 'gota', 30, ch.x, 2, ch.z, {r: ch.radio * 0.6, v0: 0, v1: 7, u0: 14, u1: 40, t0: 0.6, t1: 1.8, colores: TINTA, g: -8, vida0: 0.7, vida1: 1.3});
    }
  }
  return t >= T_HUNDE + CC_CHARCO_T + 1.5;
}

// =====================================================================
//  9. BUCLE PRINCIPAL
// =====================================================================
function crearEstado(e){
  const ud = e.mesh.userData;
  return {
    rig: ud.rig, tv: ud.tv, K: ud.K,
    fx: crearParticulas(),
    pose: poseBase(), obj: poseBase(),
    qPi: new THREE.Quaternion(), qTi: new THREE.Quaternion(),
    plano: new THREE.Plane(new THREE.Vector3(0, 0, 1), 1e6),
    escala: 1, maxEstBrazo: 3.4,
    reloj: 0, te: 0, tm: 0, fase: 0, zancada: 30,
    rebote: 0, velRebote: 0, velAnt: 0, pared: 0, flacido: 0,
    tMirada: 0, miraX: 0, miraY: 0,
    bolsa: [], ataque: null, golpes: 0, paso: 0, alt: 0,
    hechos: {}, revelados: 0, hpAnt: e.hp, sacude: 0, flash: 0, tEst: 0, tGota: 0,
    vivo: true, muriendo: false, liberado: false, charco: null, trapo: null
  };
}

function actualizar(e, dt){
  const st = e.cc;
  if(!st) return;
  dt = Math.min(0.05, Math.max(0, dt));
  st.reloj += dt;
  e.busy = true;                // los golpes los gestiona este archivo
  reiniciarObjetivo(st);
  let rigidez = 14, vel = 0;

  if(!st.muriendo && e.estado !== 'tv' && e.hp <= 0) iniciarMuerte(st, e);

  if(st.muriendo){
    // ---------- MUERTE ----------
    st.tm += dt;
    e.hp = 0;
    const fin = animarMuerte(st, e, dt);
    rigidez = st.tm > T_GIRO ? 18 : 22;
    if(fin){
      dropEnt(e);               // llama a onDestroy, que libera todo
      return;
    }
  } else if(e.estado === 'tv'){
    // ---------- APARICIÓN ----------
    e.invulnerable = true;
    e.ignoradoPorColoso = true;
    e.spd = 0;
    e.hp = e.hpRespaldo;
    if(e.lab) e.lab.visible = false;
    st.te += dt;
    e.te = st.te;
    rigidez = 20;
    animarAparicion(st, e, dt);
    if(st.te >= CC_TV_T) terminarAparicion(st, e);
  } else {
    // ---------- COMBATE ----------
    if(!e.fase2 && e.hp <= e.max * 0.5) empezarMutacion(st, e);

    let mutando = false;
    if(e.fase2 && e.growTimer > 0){
      e.growTimer = Math.max(0, e.growTimer - dt);
      const p = 1 - e.growTimer / CC_GROW_DUR;
      e.scaleCur = 1 + (e.scaleTarget - 1) * suave(p);
      revelar(st, e);
      mutando = CC_PAUSA_MUTACION && e.growTimer > 0;
    } else {
      e.scaleCur += (e.scaleTarget - e.scaleCur) * Math.min(1, dt * 8);
      if(e.fase2 && st.revelados < st.rig.p2.length) revelar(st, e);
    }
    st.escala = e.scaleCur;
    e.h = 72 * e.scaleCur;

    const dx = npc.x - e.x, dz = npc.z - e.z;
    const dist = Math.hypot(dx, dz) || 1;
    const alcance = e.r + 36 + e.rng;     // mismo alcance que usa game.js
    if(!npc.dead) e.rot = turn(e.rot, Math.atan2(dx, dz), Math.min(1, dt * 12));

    e.corriendo = false;
    if(mutando){
      if(e.cd < e.rate) e.cd = e.rate;
      poseMutacion(st, e);
      rigidez = 24;
    } else if(npc.dead){
      st.ataque = null;
      poseBaile(st);
      if(Math.random() < dt * 8) rafaga(st, 'gota', 2, e.x, 4, e.z, {r: 14, v0: 5, v1: 20, u0: 30, u1: 60, t0: 0.8, t1: 1.8, colores: TINTA, suelo: 2});
    } else {
      if(dist > alcance){
        const paso = Math.min(e.spd > 0 ? e.spd * dt : CC_SPD * dt, dist - alcance);
        e.x += dx / dist * paso;
        e.z += dz / dist * paso;
        e.corriendo = true;
        e.moving = true;
      }
      const movido = Math.hypot(e.x - e.lx, e.z - e.lz);
      vel = movido / Math.max(dt, 0.001);
      // el ciclo avanza según la distancia real: los pies no patinan
      st.zancada = 26 * st.escala + 8;
      st.fase = (st.fase + Math.min(movido, st.zancada * 0.4) / (st.zancada * 2) * TAU) % (TAU * 2);

      const cerca = dist <= alcance + 14;
      if(cerca){
        if(!st.ataque) elegirAtaque(st, e);
        let u = lim(1 - e.cd / e.rate, 0, 1);
        if(e.cd <= 0 && dist > alcance + 0.5) u = 0.7;   // mantiene la carga mientras se acerca
        poseAtaque(st, e, u);
        rigidez = u > 0.72 ? 38 : (st.ataque === 'cola' || st.ataque === 'rueda' ? 30 : 17);
        if(e.cd <= 0 && dist <= alcance + 0.5){
          // fija la pose de impacto y aplica el daño
          impacto(st, e);
          e.cd = e.rate;
          st.paso++;
          if(st.paso >= st.golpes){
            st.alt++;
            // los giros completos vuelven a cero sin desenrollarse
            st.pose.ry = st.pose.ry - TAU * Math.round(st.pose.ry / TAU);
            st.pose.rz = st.pose.rz - TAU * Math.round(st.pose.rz / TAU);
            elegirAtaque(st, e);
          } else if(st.ataque === 'rueda'){
            st.pose.rz = st.pose.rz - TAU * Math.round(st.pose.rz / TAU);
          }
        }
      } else {
        // fuera de alcance: interrumpe el combo y persigue
        if(st.ataque){
          st.pose.ry = st.pose.ry - TAU * Math.round(st.pose.ry / TAU);
          st.pose.rz = st.pose.rz - TAU * Math.round(st.pose.rz / TAU);
          st.ataque = null;
        }
        if(e.corriendo) poseCarrera(st, e, lim(vel / (CC_SPD * 0.6), 0, 1));
        else poseReposo(st, e);
        rigidez = e.fase2 ? 20 : 16;
        // polvo y huellas de tinta
        st.tGota -= movido;
        if(e.corriendo && st.tGota <= 0){
          st.tGota = st.zancada;
          rafaga(st, 'humo', 4, e.x, 2, e.z, {r: 7 * st.escala, v0: 4, v1: 16, u0: 4, u1: 16, t0: 2, t1: 3.6, colores: HUMO, g: -3, crece: 1, freno: 2});
          emitir(st.fx.gota, e.x + azar(-5, 5), 1, e.z + azar(-5, 5), 0, -5, 0, 1.6, 2.2 * st.escala, 1, 2.6 * st.escala, 0x08070b, {suelo: 2});
          if(e.fase2) shake = Math.max(shake, 0.09);
        }
      }
    }
    e.lx = e.x; e.lz = e.z;
    e.spd = npc.dead ? 0 : CC_SPD;

    // tinta que gotea de la boca y los guantes
    if(Math.random() < dt * (e.fase2 ? 16 : 5)){
      const c = st.pose, q = Math.random();
      if(q < 0.4) aMundo(st, e, c.mIx, c.mIy - 7, c.mIz, vM);
      else if(q < 0.8) aMundo(st, e, c.mDx, c.mDy - 7, c.mDz, vM);
      else aMundo(st, e, azar(-4, 4), 52, 9, vM);
      emitir(st.fx.gota, vM.x, Math.max(2, vM.y), vM.z, 0, -4, 0, 1.3, 0.9 * st.escala, 1.6 * st.escala, 0.9 * st.escala,
        e.fase2 && Math.random() < 0.3 ? 0x8c0712 : 0x08070b, {suelo: 2});
    }

    // reacción al daño: sacudida, destello y salpicadura
    if(e.hp < st.hpAnt - 0.5 && e.hp > 0){
      st.sacude = 0.34;
      st.flash = 0.14;
      st.velRebote += 7;
      rafaga(st, 'gota', 16, e.x, e.h * 0.55, e.z, {r: 6, v0: 20, v1: 65, u0: 0, u1: 60, t0: 0.8, t1: 2.4, colores: TINTA, suelo: 2, vida0: 0.7, vida1: 1.4});
      rafaga(st, 'luz', 8, e.x, e.h * 0.55, e.z, {v0: 30, v1: 80, u0: 0, u1: 50, t0: 0.6, t1: 1.3, colores: CHISPA, vida0: 0.2, vida1: 0.45});
    }
  }
  st.hpAnt = e.hp;

  // sacudida y destello
  if(st.sacude > 0){
    st.sacude = Math.max(0, st.sacude - dt);
    const f = st.sacude / 0.34;
    st.obj.x += Math.sin(st.reloj * 70) * 3 * f;
    st.obj.tIncl -= 0.35 * f;
    st.obj.hz += Math.sin(st.reloj * 48) * 0.3 * f;
    st.obj.sq *= 1 - 0.08 * f;
    rigidez = Math.max(rigidez, 30);
  }
  st.flash = Math.max(0, st.flash - dt);
  const brillo = st.flash > 0 ? 0.75 : 0;
  st.K.tinta.emissive.setRGB(brillo, brillo * 0.85, brillo * 0.85);
  st.K.tinta2.emissive.setRGB(brillo, brillo * 0.85, brillo * 0.85);
  if(e.fase2){
    st.K.ojo.emissive.setHex(0xffd0c8);
    st.K.ojo.emissiveIntensity = 0.55 + Math.sin(st.reloj * 8) * 0.2;
    st.K.nucleo.emissiveIntensity = 0.8 + Math.sin(st.reloj * 9) * 0.4;
  }

  mezclarPose(st, dt, rigidez);
  aplicarPose(st);
  secundario(st, e, dt, vel);
  mantenerDentro(st, e);
  for(const k in st.fx) actualizarBanco(st.fx[k], dt);
}

// cerca de un muro, desplaza el modelo hacia dentro para que no lo atraviese
function mantenerDentro(st, e){
  if(e.estado === 'tv') return;
  const radio = 31 * st.escala;
  const limite = 178 - radio;
  const ox = lim(e.x, -limite, limite) - e.x, oz = lim(e.z, -limite, limite) - e.z;
  if(ox === 0 && oz === 0) return;
  const c = Math.cos(e.rot), s = Math.sin(e.rot);
  st.rig.raiz.position.x += ox * c - oz * s;
  st.rig.raiz.position.z += ox * s + oz * c;
}

function destruir(e){
  const st = e.cc;
  if(!st || st.liberado) return;
  st.liberado = true;
  for(const k in st.fx){
    const m = st.fx[k].malla;
    scene.remove(m);
    m.geometry.dispose();
    m.material.dispose();
    if(m.dispose) m.dispose();
  }
  quitarCharco(st);
  liberar(e.mesh);
  if(e.lab && e.lab.material) e.lab.material.dispose();
}

// =====================================================================
//  10. REGISTRO DE LA ENTIDAD
// =====================================================================
window.ENTIDADES.cartooncat = {
  nombre: 'Cartoon Cat',
  alias: [
    'cartoon cat', 'cartooncat', 'gato cartoon', 'gato de caricatura',
    'gato caricatura', 'cartoon-cat', 'trevor henderson'
  ],
  descripcion: 'sale de un TV antiguo tras 5 s; corre rápido y al 50% HP crece 2x y ataca el doble de rápido',
  tipo: 'unidad', hp: 2900, dmg: 100, rate: CC_BASE_RATE, rng: 16, spd: CC_SPD, r: 17,
  spawnPadding: 42,
  spawnFarFromBoss: true,
  movimientoPropio: true,
  build: construirEntidad,

  init(e){
    e.estado = 'tv';
    e.invulnerable = true;
    e.ignoradoPorColoso = true;
    e.hpRespaldo = e.max;
    e.te = 0;
    e.fase2 = false;
    e.scaleCur = 1.0;
    e.scaleTarget = 1.0;
    e.growTimer = 0;
    e.spd = 0;
    e.busy = true;
    e.cd = 0.25;
    e.nGolpes = 0;
    e.corriendo = false;
    if(e.lab) e.lab.visible = false;

    // el televisor mira hacia la cámara, inclinado hacia el Coloso
    let ang = lim(Math.atan2(npc.x - e.x, npc.z - e.z), -0.65, 0.65);
    if(Math.abs(e.x + Math.sin(ang) * SALIDA_Z) > 148 || Math.abs(e.z + Math.cos(ang) * SALIDA_Z) > 148){
      ang = Math.atan2(-e.x, -e.z);
    }
    e.rot = ang;
    e.mesh.rotation.y = ang;
    e.lx = e.x; e.lz = e.z;

    const st = e.cc = crearEstado(e);
    // recorte para que el cuerpo "salga" de la pantalla
    if(typeof renderer !== 'undefined') renderer.localClippingEnabled = true;
    for(const k in st.K) st.K[k].clippingPlanes = [st.plano];
    st.plano.constant = -(Math.sin(ang) * e.x + Math.cos(ang) * e.z + 10.6);
    st.plano.normal.set(Math.sin(ang), 0, Math.cos(ang));

    st.rig.raiz.visible = false;
    st.tv.grupo.visible = true;
    st.tv.grupo.position.y = -46;
    estatica(st.tv, 0, 0);
    log('🐈‍⬛ ¡Cartoon Cat ha sido invocado!');
  },

  update: actualizar,

  // game.js lo llama al llegar a 0 de vida: true = "yo me encargo de la muerte"
  onBeforeKill(e){
    if(!e.cc) return false;
    iniciarMuerte(e.cc, e);
    return true;
  },

  onDestroy: destruir,

  info(e){
    if(e.estado === 'tv') return 'dentro del TV (' + Math.max(0, CC_TV_T - e.te).toFixed(1) + ' s)';
    if(e.estado === 'muriendo') return 'deshaciéndose en tinta';
    if(e.fase2 && e.growTimer > 0) return 'mutando';
    if(e.fase2) return e.corriendo ? 'fase 2 (2x) · corriendo' : 'fase 2 (2x) · atacando';
    return e.corriendo ? 'corriendo' : 'atacando';
  }
};
})();
