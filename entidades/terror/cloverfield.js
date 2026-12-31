// =====================================================================
//  ENTIDAD (cloverfield.js): TECTÓN — bestia pétrea (cría clara y adulto oscuro)
// ---------------------------------------------------------------------
//  Secuencia: 1) La CRÍA emerge (3 s, el Coloso la ignora) y combate.
//  2) Al morir cae, abre una grieta y se desvanece. 3) 5 s de calma.
//  4) La cámara se aleja, llega la niebla y el ADULTO camina de derecha
//  a izquierda (10 s), ruge (5 s), da 8 pisotones (1 cada 3 s), ruge
//  (3 s), suelta 5 LARVAS y se marcha. La cámara vuelve a su sitio.
//  Colores: PALETAS en ajustes (cría y parásitos claros; adulto oscuro
//  con sangre seca en las cuatro patas).
//  Ambiente: niebla de nubes en capas, motas, vapor, polvo, goteo y un
//  cráter agrietado en cada pisotón. La sombra se desvanece con el cuerpo.
//  Secciones: ajustes, geometría, modelos, IK y marcha, efectos,
//  cría, cámara/niebla, adulto, larvas, registro de la entidad.
//  Tamaño del adulto: TAM_ADULTO. Sus efectos, recorrido y nubes se escalan
//  solos con K; la cámara (CAMARA), la niebla (NIEBLA) y el cráter (CRATER)
//  se ajustan a mano.
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

(function(){
// ---------- AJUSTES ----------
const NOMBRE = 'Cloverfield';
const ALIAS = ['Cloverfield', 'Clover', 'Clovey', 'hakaisha'];
const MENSAJES = {
  cria: '👾 ¡' + NOMBRE + ' emerge a la arena!',
  adulto: '👾 ¡' + NOMBRE + ' adulto aparece!',
  larvas: '👾 ¡Los parásitos de ' + NOMBRE + ' invaden la arena!'
};
const CRIA = { hp: 3000, dmg: 190, rate: 2.0, spd: 45, r: 26, rng: 24, h: 145, emerger: 3.0, margen: 96 };
const TAM_ADULTO = 850;           // altura del adulto (antes 2000); parecido a Seth en fase 2
const K = TAM_ADULTO / 2000;      // factor para todo lo que depende de su tamaño
const ADULTO = {
  altura: TAM_ADULTO,  // altura total aproximada
  z: -1506 * K,        // dónde camina y se planta: siempre por detrás de la arena
  avance: 320 * K,     // cuánto echa el cuerpo adelante al pisotear
  niebla: 3.2,       // segundos de niebla ANTES de que la cámara empiece a alejarse
  entradaX: 2235 * K, salidaX: -2470 * K,   // recorrido corto: sigue caminando lento
  llegada: 10, rugido1: 5, golpes: 8, cadaGolpe: 3, dmgGolpe: 250,
  rugido2: 3, retirada: 9, regreso: 3, calma: 5
};
const LARVA = { n: 5, hp: 100, dmg: 7, rate: 0.7, spd: 48, r: 8, caidaMin: 4, caidaMax: 6 };
const CAMARA = { dist: 1750, elev: 20, mirarY: 300, mirarZ: -220, fov: 50 };  // vista lejana
const NIEBLA = { color: 0xa3b1b8, cerca: 1380, lejos: 2600, previaCerca: 620, previaLejos: 1900,
  densidad: 1 };   // nubes de niebla: 0.7 = más clara, 1.3 = más espesa
const PARTICULAS = 1;                          // cantidad: 0.5 = mitad (si bajan los FPS)
const CRATER = { radio: 75, vida: 5 };              // grieta de cada pisotón

// Colores de efectos (partículas, anillos y destellos)
const C = { placa: 0xcfc3a4, ambar: 0xffa320 };

// ---------- PALETAS DE LOS CUERPOS (ajustables) ----------
// piel, panza, placa, placaOsc, roca (púas), garra, boca, diente, ojo,
// brillo (grietas y garganta) y fuerza (intensidad de ese brillo).
const PALETAS = {
  cria: {      // grises claros sucios, sin tintes
    piel: 0xa6a6a6, panza: 0x959595, placa: 0xbababa, placaOsc: 0x888888, roca: 0x727272,
    garra: 0x5c5c5c, boca: 0x686868, diente: 0xc4c4c4, ojo: 0x8f0e0e, brillo: 0x9a9a9a, fuerza: 0.12,
    suciedad: 0.34   // manchas: 0 = limpio, 0.5 = muy sucio
  },
  larva: {     // parásitos: blancos y grises claros
    piel: 0xd3d6d8, panza: 0xbfc3c6, placa: 0xf1f2f2, placaOsc: 0xb4b9bd, roca: 0x979ca2,
    ojo: 0x2a2d31, brillo: 0xc9d0d4, fuerza: 0.22
  },
  adulto: {    // grises oscuros y gris verdoso (sin negro)
    piel: 0x454b47, panza: 0x525a4f, placa: 0x6b7266, placaOsc: 0x565f52, roca: 0x383f3c,
    garra: 0x303533, boca: 0x452526, diente: 0xb9bcae, ojo: 0x8f0e0e, brillo: 0x87927f, fuerza: 0.3,
    sangre: 0x4e1113, sangreOsc: 0x35090c
  }
};

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const lim = v => Math.max(0, Math.min(1, v));
const suave = t => { t = lim(t); return t * t * (3 - 2 * t); };
const mez = (a, b, t) => a + (b - a) * t;
const tramo = (t, a, b) => suave((t - a) / (b - a));
const azarFijo = i => { const s = Math.sin(i * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

// ---------- GEOMETRÍA: varias piezas unidas en una sola malla ----------
function lote(){
  const piezas = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler();
  const L = {
    add(geo, col, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]){
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      if(g !== geo) geo.dispose();
      eu.set(r[0], r[1], r[2]); q.setFromEuler(eu);
      m.compose(V(p[0], p[1], p[2]), q, V(s[0], s[1], s[2]));
      g.applyMatrix4(m);
      piezas.push({ g, col });
      return L;
    },
    // cono que apunta desde a hasta b (cuernos, garras, dientes, púas)
    punta(col, a, b, radio, lados = 5){
      const d = V(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length();
      const g0 = cone(radio, len, lados), g = g0.index ? g0.toNonIndexed() : g0;
      if(g !== g0) g0.dispose();
      q.setFromUnitVectors(V(0, 1, 0), d.normalize());
      m.compose(V((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), q, V(1, 1, 1));
      g.applyMatrix4(m);
      piezas.push({ g, col });
      return L;
    },
    malla(material, padre){
      let n = 0;
      for(const it of piezas) n += it.g.attributes.position.count;
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
      const c = new THREE.Color();
      let o = 0, k = 0;
      for(const it of piezas){
        const cnt = it.g.attributes.position.count;
        pos.set(it.g.attributes.position.array, o * 3);
        nor.set(it.g.attributes.normal.array, o * 3);
        c.setHex(it.col);
        const tono = 0.9 + azarFijo(k++) * 0.2;   // variación sutil de color por pieza
        for(let i = 0; i < cnt; i++){
          col[(o + i) * 3] = c.r * tono; col[(o + i) * 3 + 1] = c.g * tono; col[(o + i) * 3 + 2] = c.b * tono;
        }
        const sucio = (material.userData && material.userData.suciedad) || 0;
        if(sucio) for(let i = 0; i < cnt; i += 3){   // manchas irregulares, triángulo a triángulo
          const v = azarFijo(k * 17 + i * 0.37);
          const f = 1 - sucio * (v > 0.62 ? (v - 0.62) / 0.38 : v * 0.12);
          for(let j = (o + i) * 3; j < (o + i + 3) * 3; j++) col[j] *= f;
        }
        o += cnt; it.g.dispose();
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const mesh = new THREE.Mesh(g, material);
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      if(material.userData && material.userData.sombra) mesh.customDepthMaterial = material.userData.sombra;
      padre.add(mesh);
      return mesh;
    }
  };
  return L;
}

// Material de sombra con tramado: permite que la sombra se desvanezca poco a poco.
function sombraGradual(){
  const fade = { value: 1 };
  const mat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  mat.onBeforeCompile = sh => {
    sh.uniforms.uFade = fade;
    sh.fragmentShader = 'uniform float uFade;\n' + sh.fragmentShader.replace('void main() {',
      'void main() {\n if(fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) >= uFade) discard;');
  };
  mat.userData = { fade };
  return mat;
}
function materiales(P){
  const M = {
    sombra: sombraGradual(),
    cuerpo: new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0.05 }),
    brillo: new THREE.MeshStandardMaterial({ color: P.brillo, emissive: P.brillo, emissiveIntensity: P.fuerza, flatShading: true })
  };
  M.cuerpo.userData.sombra = M.brillo.userData.sombra = M.sombra;
  M.cuerpo.userData.suciedad = P.suciedad || 0;
  return M;
}
const grupo = (padre, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); padre.add(g); return g; };

// ---------- MODELO DE LA BESTIA (cría y adulto; unidades de la cría) ----------
function crearBestia(adulto){
  const P = adulto ? PALETAS.adulto : PALETAS.cria;
  const M = materiales(P), root = new THREE.Group();
  const body = grupo(root, 0, 64, -10), chest = grupo(body, 0, 10, 12);
  const head = grupo(chest, 0, 16, 32);
  const jawL = grupo(head, -7, -6, 8), jawR = grupo(head, 7, -6, 8), jawB = grupo(head, 0, -8, 2);

  // Pelvis y lomo trasero
  let L = lote();
  L.add(sph(22, 9), P.piel, [0, 0, -8], [0, 0, 0], [1.05, 0.9, 1.2]);
  L.add(sph(17, 8), P.panza, [0, -6, -4], [0, 0, 0], [1, 0.8, 1.2]);
  for(let i = 0; i < 3; i++){
    L.add(box(30 - i * 5, 5, 11), i % 2 ? P.placaOsc : P.placa, [0, 19 - i * 3, -4 - i * 10], [-0.25 - i * 0.12, 0, 0]);
    L.punta(P.roca, [0, 20 - i * 3, -4 - i * 10], [0, 38 - i * 5, -12 - i * 11], 5);
    for(const s of [-1, 1]) L.punta(P.placaOsc, [s * 14, 12 - i * 2, -6 - i * 9], [s * 26, 20 - i * 3, -12 - i * 10], 3.5, 4);
  }
  L.malla(M.cuerpo, body);

  // Pecho, caparazón y hombros
  L = lote();
  L.add(sph(28, 10), P.piel, [0, 6, 6], [-0.2, 0, 0], [1.15, 0.95, 1.05]);
  L.add(sph(21, 8), P.panza, [0, -5, 13], [0, 0, 0], [1, 0.85, 1]);
  for(let i = 0; i < 4; i++) L.add(box(26 - i * 4, 4, 5), P.placaOsc, [0, -2 - i * 6, 33 - i * 4], [0.5, 0, 0]);
  for(const s of [-1, 1]){
    L.add(sph(14, 7), P.roca, [s * 27, 14, 6], [0, 0, s * -0.3], [1, 0.9, 1.15]);
    L.add(box(17, 6, 24), P.placa, [s * 27, 26, 4], [0, 0, s * -0.35]);
    L.add(box(12, 4, 16), P.placaOsc, [s * 35, 21, 4], [0, 0, s * -0.75]);
    for(let i = 0; i < 3; i++){
      L.punta(P.placa, [s * 30, 26, -5 + i * 9], [s * (43 + i), 40 - i * 2, -10 + i * 10], 3.6);
      L.add(box(3, 15, 4), P.placaOsc, [s * 30, 1 - i * 2, 4 + i * 7], [0.4, 0, s * 0.45]);   // costillas
    }
  }
  for(let i = 0; i < 4; i++) L.add(box(24 - i * 3, 6, 10), i % 2 ? P.placaOsc : P.placa, [0, 34 - i * 2.5, 14 - i * 10], [-0.15 - i * 0.1, 0, 0]);
  L.malla(M.cuerpo, chest);

  // Grietas tenues del pecho y los costados
  L = lote();
  for(const s of [-1, 1]) for(let i = 0; i < 4; i++)
    L.add(box(1.4, 1.6, 11 - i), P.brillo, [s * (30.5 - i * 1.8), 4 - i * 5, 13 + i * 2], [0.5 - i * 0.2, s * 0.5, s * 0.6]);
  L.add(box(2.4, 16, 2), P.brillo, [0, -8, 34], [0.55, 0, 0]);
  L.malla(M.brillo, chest);

  // Cabeza: cráneo, corona de cuernos, dientes y ojos
  L = lote();
  L.add(cyl(10, 15, 20, 8), P.piel, [0, -4, -7], [1.15, 0, 0]);
  L.add(sph(13, 8), P.piel, [0, 3, 7], [0, 0, 0], [1.1, 0.85, 1.1]);
  L.add(box(19, 7, 20), P.placa, [0, 9, 11], [0.18, 0, 0]);
  L.add(box(11, 6, 12), P.placaOsc, [0, 4, 23], [0.32, 0, 0]);
  L.punta(P.placa, [0, 5, 27], [0, -7, 34], 4.5);
  L.add(box(12, 3, 16), P.boca, [0, -4, 15]);
  for(const s of [-1, 1]){
    L.add(box(9, 4, 9), P.roca, [s * 9, 8, 15], [0, s * 0.3, s * -0.3]);   // ceja
    L.punta(P.placa, [s * 8, 11, 6], [s * 21, 28, -8], 4.2);
    L.punta(P.placa, [s * 21, 28, -8], [s * 22, 40, -6], 2);
    L.punta(P.placaOsc, [s * 11, 6, 2], [s * 24, 10, -12], 3.4);
    L.punta(P.placaOsc, [s * 3, 12, 8], [s * 5, 24, -4], 2.4, 4);
    for(let i = 0; i < 4; i++) L.punta(P.diente, [s * (6 - i * 0.5), -3, 9 + i * 5], [s * (6 - i * 0.5), -9 + (i % 2) * 2, 10 + i * 5], 1.3, 4);
  }
  for(const s of [-1, 1]){   // ojos
    L.add(sph(2.8, 6), P.ojo, [s * 10.5, 4.5, 17.5], [0, 0, 0], [1, 0.75, 1]);
    L.add(sph(1.6, 5), P.ojo, [s * 13, 2, 11.5]);
  }
  L.malla(M.cuerpo, head);
  L = lote();
  L.add(sph(5, 6), P.brillo, [0, -3, 8]);    // garganta
  L.malla(M.brillo, head);

  // Mandíbulas laterales en forma de tenaza y mandíbula inferior
  for(const [jaw, s] of [[jawL, -1], [jawR, 1]]){
    L = lote();
    L.punta(P.placaOsc, [0, 0, 0], [s * 8, -3, 17], 4.6);
    L.punta(P.placa, [s * 7, -3, 15], [s * -3, -2, 30], 2.8);
    for(let i = 0; i < 3; i++) L.punta(P.diente, [s * (2 + i * 2), -1, 5 + i * 4], [s * (-4 + i), 0, 6 + i * 5], 1.1, 4);
    L.malla(M.cuerpo, jaw);
  }
  L = lote();
  L.add(box(12, 5, 20), P.piel, [0, -2, 11]);
  L.add(box(9, 2, 18), P.boca, [0, 1, 11]);
  for(let i = 0; i < 4; i++) for(const s of [-1, 1]) L.punta(P.diente, [s * 4, 1, 6 + i * 4.5], [s * 4, 7 - (i % 2) * 2, 7 + i * 4.5], 1.1, 4);
  L.malla(M.cuerpo, jawB);

  // Barbas de piedra colgantes (movimiento secundario)
  const barbas = [];
  for(const s of [-1, -0.35, 0.35, 1]){
    const a = grupo(head, s * 9, -10, -2), b = grupo(a, 0, -9, 0);
    lote().punta(P.roca, [0, 1, 0], [0, -11, 0], 2.4, 4).malla(M.cuerpo, a);
    lote().punta(P.placaOsc, [0, 1, 0], [0, -9, 0], 1.5, 4).malla(M.cuerpo, b);
    barbas.push([a, b]);
  }

  // Cola: cadena de 7 segmentos con maza de púas
  const cola = [];
  let padre = grupo(body, 0, 2, -28);
  for(let i = 0; i < 7; i++){
    const seg = i ? grupo(padre, 0, 0, -10) : padre;
    const r = 11 - i * 1.25;
    const T = lote();
    T.add(cyl(r, r - 1.2, 13, 7), P.piel, [0, 0, -5], [Math.PI / 2, 0, 0]);
    T.add(box(r * 1.5, 3, 8), i % 2 ? P.placaOsc : P.placa, [0, r * 0.85, -5]);
    T.punta(P.roca, [0, r, -3], [0, r + 10 - i, -11], 2.6, 4);
    for(const s of [-1, 1]) T.punta(P.placaOsc, [s * r * 0.8, 0, -4], [s * (r + 5), 1, -10], 1.7, 4);
    T.malla(M.cuerpo, seg);
    cola.push(seg); padre = seg;
  }
  const maza = grupo(padre, 0, 0, -12);
  L = lote();
  L.add(sph(6, 6), P.roca);
  for(let i = 0; i < 6; i++){ const a = i * Math.PI / 3; L.punta(P.placa, [0, 0, 0], [Math.cos(a) * 13, Math.sin(a) * 11, -5], 2.5, 4); }
  L.malla(M.cuerpo, maza);

  if(adulto){   // detalle extra del adulto: agujas de roca, losas y raíces colgantes
    L = lote();
    for(let i = 0; i < 22; i++){
      const s = i % 2 ? 1 : -1, x = s * (6 + azarFijo(i) * 27), z = -18 + azarFijo(i + 7) * 32, y = 27 - Math.abs(x) * 0.25;
      L.punta(i % 3 ? P.roca : P.placaOsc, [x, y, z], [x * 1.3, y + 9 + azarFijo(i + 3) * 17, z - 8], 2.6 + azarFijo(i + 5) * 2, 4);
      L.add(box(5, 2, 7), i % 2 ? P.placa : P.placaOsc, [x * 1.05, -2 + azarFijo(i + 9) * 16, 27 - Math.abs(x) * 0.45], [0.3, s * 0.6, s * 0.5]);
    }
    for(let i = 0; i < 14; i++){
      const x = (azarFijo(i + 40) - 0.5) * 46;
      L.punta(P.roca, [x, -12, 2 + azarFijo(i + 50) * 18], [x * 1.05, -24 - azarFijo(i + 55) * 14, 4 + azarFijo(i + 50) * 18], 1.1, 4);
    }
    L.malla(M.cuerpo, chest);
  }

  // Patas: hueso superior, inferior y pie, resueltas con IK
  const patas = [];
  const def = [   // lado, delantera, anclaje, L1, L2, reposo (x,z), grosor
    [-1, true, V(-30, 8, 8), 46, 50, -52, 34, 10.5], [1, true, V(30, 8, 8), 46, 50, 52, 34, 10.5],
    [-1, false, V(-18, -4, -12), 36, 38, -34, -40, 9], [1, false, V(18, -4, -12), 36, 38, 34, -40, 9]
  ];
  for(const [s, del, anc, l1, l2, rx, rz, g] of def){
    const up = grupo(root), lo = grupo(root), pie = grupo(root);
    L = lote();
    L.add(cyl(g, g * 0.72, l1, 7), P.piel, [0, -l1 / 2, 0]);
    L.add(sph(g * 1.08, 7), P.piel);
    L.add(box(g * 1.3, l1 * 0.55, g * 0.7), del ? P.placa : P.placaOsc, [s * g * 0.55, -l1 * 0.4, 0], [0, s * 1.2, 0]);
    L.punta(P.placaOsc, [s * g * 0.6, -l1 * 0.25, 0], [s * g * 2, -l1 * 0.1, -6], 2.8, 4);
    L.malla(M.cuerpo, up);
    L = lote();
    L.add(sph(g * 0.86, 7), P.roca);
    L.punta(P.placa, [0, 0, -g * 0.4], [s * 3, 9, -g * 2], 3.4);                       // espolón de codo/rodilla
    L.add(cyl(g * (del ? 0.75 : 0.66), g * (del ? 1.05 : 0.5), l2, 7), P.piel, [0, -l2 / 2, 0]);
    for(let i = 0; i < 3; i++) L.add(cyl(g * (del ? 1.1 : 0.72) - (2 - i) * (del ? 1 : -0.3), g * (del ? 1.15 : 0.75) - (2 - i), 3.5, 7), i % 2 ? P.placaOsc : P.placa, [0, -l2 * (0.48 + i * 0.16), 0]);
    if(adulto){   // sangre seca: baja por el tobillo con borde irregular
      const rArr = g * (del ? 0.75 : 0.66), rAba = g * (del ? 1.05 : 0.5);
      const radio = f => mez(rArr, rAba, f) * 1.04 + (del ? g * 0.12 : g * 0.2);
      L.add(cyl(radio(0.82), radio(1), l2 * 0.18, 7), P.sangre, [0, -l2 * 0.91, 0]);
      for(let i = 0; i < 9; i++){   // chorretones
        const a = i * 0.698 + s, f = 0.56 + azarFijo(i + g) * 0.2, r = radio(0.84) * 0.94;
        L.punta(i % 2 ? P.sangre : P.sangreOsc, [Math.cos(a) * r, -l2 * 0.85, Math.sin(a) * r],
          [Math.cos(a) * radio(f) * 0.9, -l2 * f, Math.sin(a) * radio(f) * 0.9], g * 0.17, 4);
      }
    }
    L.malla(M.cuerpo, lo);
    L = lote();
    const gordo = del ? 1 : 0.7;
    L.add(sph(11.5 * gordo, 8), adulto ? P.sangre : P.roca, [0, 0, 1], [0, 0, 0], [1.1, 0.68, 1.15]);
    L.add(box(19 * gordo, 5, 11 * gordo), adulto ? P.sangre : P.placa, [0, 6 * gordo, 4], [0.2, 0, 0]);
    for(let i = -1; i <= 1; i++){
      const x = i * 7.5 * gordo;
      L.add(box(6 * gordo, 6, 11 * gordo), adulto ? P.sangreOsc : P.placaOsc, [x, -3.5, 11 * gordo]);
      L.punta(adulto ? P.sangreOsc : P.garra, [x, -3, 14 * gordo], [x * 1.35, -7, 27 * gordo], 2.8 * gordo);
      L.punta(adulto ? P.sangre : P.placa, [x, 7 * gordo, 6], [x * 1.1, 13 * gordo, 10], 2.2 * gordo, 4);
    }
    L.punta(adulto ? P.sangreOsc : P.garra, [s * 8 * gordo, -3, -5], [s * 16 * gordo, -7, -12], 2.6 * gordo);
    L.malla(M.cuerpo, pie);
    patas.push({ s, del, anc, l1, l2, rest: V(rx, 0, rz), up, lo, pie, pos: V(), de: V(), a: V(), paso: -1,
      grupo: (s < 0) === del ? 0 : 1, over: V(), w: 0 });
  }

  return { curva: adulto ? 0 : 0.3, root, body, chest, head, jawL, jawR, jawB, cola, barbas, patas, M,
    p: { y: 64, pitch: 0, roll: 0, yaw: 0, chest: 0, head: 0, headY: 0, jaw: 0, cola: 0.14, colaX: 0 } };
}

// ---------- POSE, IK DE 2 HUESOS Y MARCHA ----------
const ABAJO = () => V(0, -1, 0);
function aLocal(out, w, px, py, pz, rot, S){
  const dx = w.x - px, dz = w.z - pz, c = Math.cos(rot), s = Math.sin(rot);
  return out.set((dx * c - dz * s) / S, (w.y - py) / S, (dx * s + dz * c) / S);
}
function aMundo(out, l, px, py, pz, rot, S){
  const c = Math.cos(rot), s = Math.sin(rot);
  return out.set(px + (l.x * c + l.z * s) * S, py + l.y * S, pz + (-l.x * s + l.z * c) * S);
}
function ik(pata, hombro, obj){
  const { l1, l2 } = pata;
  const d = obj.clone().sub(hombro);
  const real = d.length() || 0.001;
  const k = pata.estira ? Math.max(1, Math.min(1.4, real / (l1 + l2 - 1))) : 1;   // estiramiento al pisotear
  pata.up.scale.y = k; pata.lo.scale.y = k;
  const len = Math.max(Math.abs(l1 - l2) + 0.5, Math.min((l1 + l2) * k - 0.5, real));
  d.multiplyScalar(1 / real);
  const polo = pata.del ? V(pata.s * 0.9, 0.55, -0.5) : V(pata.s * 0.35, 0.15, 1);   // hacia dónde dobla
  polo.addScaledVector(d, -polo.dot(d)).normalize();
  const a1 = l1 * k, a2 = l2 * k;
  const a = (a1 * a1 - a2 * a2 + len * len) / (2 * len), h = Math.sqrt(Math.max(0, a1 * a1 - a * a));
  const codo = hombro.clone().addScaledVector(d, a).addScaledVector(polo, h);
  const fin = hombro.clone().addScaledVector(d, len);
  pata.up.position.copy(hombro);
  pata.up.quaternion.setFromUnitVectors(ABAJO(), codo.clone().sub(hombro).normalize());
  pata.lo.position.copy(codo);
  pata.lo.quaternion.setFromUnitVectors(ABAJO(), fin.clone().sub(codo).normalize());
  pata.pie.position.copy(fin);
  return fin;
}

function plantarTodo(b, px, pz, rot, S){
  for(const l of b.patas){ aMundo(l.pos, l.rest, px, 0, pz, rot, S); l.pos.y = 8 * S; l.paso = -1; }
}

// Marcha diagonal: cada pie queda clavado y solo se levanta cuando el cuerpo se aleja.
function marcha(b, dt, px, pz, rot, S, durPaso, alPisar){
  const ocupado = [false, false];
  for(const l of b.patas) if(l.paso >= 0) ocupado[l.grupo] = true;
  for(const l of b.patas){
    const ideal = aMundo(V(), l.rest, px, 0, pz, rot, S); ideal.y = 8 * S;
    if(l.paso < 0){
      const lejos = Math.hypot(ideal.x - l.pos.x, ideal.z - l.pos.z);
      if(l.w < 0.05 && lejos > 13 * S && (!ocupado[1 - l.grupo] || lejos > 34 * S)){
        l.paso = 0; l.de.copy(l.pos); ocupado[l.grupo] = true;
        l.a.copy(ideal).addScaledVector(ideal.clone().sub(l.pos).setY(0).normalize(), 9 * S);
      }
    }
    if(l.paso >= 0){
      l.paso += dt / durPaso;
      const t = suave(l.paso);
      l.pos.lerpVectors(l.de, l.a, t);
      l.pos.y = 8 * S + Math.sin(lim(l.paso) * Math.PI) * 17 * S;
      if(l.paso >= 1){ l.paso = -1; l.pos.y = 8 * S; if(alPisar) alPisar(l); }
    }
  }
}

// Aplica la pose suavizada (tgt), respiración, cola, barbas y patas.
function posar(b, tgt, dt, t, px, py, pz, rot, S, rapidez = 8){
  const p = b.p, k = 1 - Math.exp(-dt * rapidez);
  for(const n in p) p[n] += ((tgt[n] !== undefined ? tgt[n] : (n === 'y' ? 64 : n === 'cola' ? 0.14 : 0)) - p[n]) * k;
  b.root.scale.setScalar(S);
  const resp = Math.sin(t * 2.3);
  b.body.position.y = p.y + resp * 1.2;
  b.body.rotation.set(p.pitch, p.yaw + Math.sin(t * 0.9) * 0.025, p.roll + Math.sin(t * 1.3) * 0.018);
  b.chest.rotation.x = p.chest + resp * 0.025;
  b.chest.scale.set(1 + resp * 0.022, 1 + resp * 0.03, 1);
  b.head.rotation.set(p.head + Math.sin(t * 1.7) * 0.05, p.headY + Math.sin(t * 0.8) * 0.12, Math.sin(t * 1.1) * 0.05);
  const tic = Math.max(0, Math.sin(t * 5.3) - 0.82) * 1.4;
  b.jawL.rotation.y = -(p.jaw * 0.75 + tic * 0.3);
  b.jawR.rotation.y = p.jaw * 0.75 + tic * 0.3;
  b.jawB.rotation.x = p.jaw * 0.7 + 0.04 + resp * 0.03;
  b.cola.forEach((c, i) => {
    c.rotation.y = Math.sin(t * 2.4 - i * 0.65) * p.cola * (0.6 + i * 0.14) + (b.curva || 0);
    c.rotation.x = p.colaX + Math.sin(t * 1.6 - i * 0.5) * 0.04 + (i < 2 ? -0.16 : i > 3 ? 0.14 : 0);
  });
  b.barbas.forEach((par, i) => {
    par[0].rotation.set(Math.sin(t * 3 + i) * 0.18 - p.head * 0.6, 0, Math.sin(t * 2.2 + i * 2) * 0.14);
    par[1].rotation.x = Math.sin(t * 3 + i - 0.9) * 0.28;
  });
  b.body.updateMatrix(); b.chest.updateMatrix();
  for(const l of b.patas){
    const hombro = l.anc.clone();
    if(l.del) hombro.applyMatrix4(b.chest.matrix);
    hombro.applyMatrix4(b.body.matrix);
    const obj = aLocal(V(), l.pos, px, py, pz, rot, S);
    if(l.w > 0.001) obj.lerp(aLocal(V(), l.over, px, py, pz, rot, S), l.w);
    ik(l, hombro, obj);
    l.pie.rotation.set(l.paso >= 0 ? Math.sin(l.paso * Math.PI) * 0.45 : Math.sin(t * 2.1 + l.s * 2 + (l.del ? 0 : 3)) * 0.025, l.s * 0.14, 0);
  }
}

// ---------- EFECTOS ----------
// Partículas instanciadas: polvo (sube y crece) o escombros (gravedad y rebote).
function particulas(x, y, z, o){
  const n = o.n || 12;
  const mat = new THREE.MeshBasicMaterial({ color: o.color, transparent: true, opacity: o.op || 0.7, depthWrite: !o.polvo });
  const im = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 5, 3), mat, n);
  im.frustumCulled = false;
  const d = [], dum = new THREE.Object3D(), vida = o.vida || 1;
  for(let i = 0; i < n; i++){
    const a = rnd(0, 6.283), v = rnd(0.35, 1) * o.vel;
    d.push({ vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: rnd(0.4, 1) * (o.sube || o.vel), r: rnd(0.5, 1.2) * o.radio });
  }
  addFx(im, vida, (m, p) => {
    const t = p * vida;
    for(let i = 0; i < n; i++){
      const q = d[i];
      let py, s;
      if(o.polvo){ py = y + q.vy * t * (1 - p * 0.5); s = q.r * (0.5 + p * 1.3); }
      else {
        const g = o.vel * 3.2;
        py = y + q.vy * t - g * t * t / 2;
        if(py < 1) py = 1 + Math.abs(Math.sin(t * 9)) * q.r * 2 * (1 - p);
        s = q.r * (1 - Math.max(0, p - 0.65) / 0.35);
      }
      dum.position.set(clamp(x + q.vx * t, -o.lim || -9999, o.lim || 9999), py, clamp(z + q.vz * t, -o.lim || -9999, o.lim || 9999));
      dum.rotation.set(t * 4 + i, t * 3, 0);
      dum.scale.setScalar(Math.max(0.01, s));
      dum.updateMatrix();
      m.setMatrixAt(i, dum.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
    mat.opacity = (o.op || 0.7) * (o.polvo ? 1 - p : 1);
  });
}

// Grieta ramificada con relieve: labios de tierra levantados, pared, fondo negro y brasa.
function crearGrieta(x, z, radio){
  const capas = [
    { col: 0x7d9a62, tri: [] }, { col: 0x4a3827, tri: [] }, { col: 0x0b0705, tri: [] }, { col: 0xb85a12, tri: [] }
  ];
  const tope = v => clamp(v, -176, 176);
  const quad = (c, a, b, d, e) => c.tri.push({ v: [a, b, d, b, e, d], d: Math.hypot(a[0] - x, a[2] - z) });
  function rama(ox, oz, ang, largo, ancho, nivel){
    const n = 6;
    let px = ox, pz = oz, w = ancho, prev = null;
    for(let i = 0; i <= n; i++){
      const wi = ancho * (1 - i / n) + 0.15;
      const nx = -Math.sin(ang), nz = Math.cos(ang);
      const cur = [[1.75, 0.45], [1.05, 2.1], [0.55, 0.8], [0.18, 0.95]].map(([m, h]) =>
        [[tope(px + nx * wi * m), h, tope(pz + nz * wi * m)], [tope(px - nx * wi * m), h, tope(pz - nz * wi * m)]]);
      if(prev){
        quad(capas[0], prev[0][0], prev[1][0], cur[0][0], cur[1][0]);   // labio izquierdo (inclinado)
        quad(capas[0], prev[1][1], prev[0][1], cur[1][1], cur[0][1]);   // labio derecho
        quad(capas[1], prev[1][0], prev[1][1], cur[1][0], cur[1][1]);   // tierra
        quad(capas[2], prev[2][0].map((v, j) => j === 1 ? 2.2 : v), prev[2][1].map((v, j) => j === 1 ? 2.2 : v),
          cur[2][0].map((v, j) => j === 1 ? 2.2 : v), cur[2][1].map((v, j) => j === 1 ? 2.2 : v)); // fondo
        if(nivel === 0 && i < 4) quad(capas[3], prev[3][0].map((v, j) => j === 1 ? 2.35 : v), prev[3][1].map((v, j) => j === 1 ? 2.35 : v),
          cur[3][0].map((v, j) => j === 1 ? 2.35 : v), cur[3][1].map((v, j) => j === 1 ? 2.35 : v));
      }
      prev = cur;
      if(nivel < 2 && (i === 2 || i === 4)) rama(px, pz, ang + (rnd(0, 1) < 0.5 ? -1 : 1) * rnd(0.55, 1.1), largo * 0.5, wi * 0.65, nivel + 1);
      ang += rnd(-0.5, 0.5);
      px += Math.cos(ang) * largo / n; pz += Math.sin(ang) * largo / n;
    }
  }
  const giro = rnd(0, 6.28);
  for(let i = 0; i < 6; i++) rama(x, z, giro + i * 1.047 + rnd(-0.3, 0.3), radio * rnd(0.65, 1), radio * 0.085, 0);
  const g = new THREE.Group(), mats = [], geos = [];
  for(const c of capas){
    c.tri.sort((a, b) => a.d - b.d);
    const pos = new Float32Array(c.tri.length * 18);
    c.tri.forEach((q, i) => q.v.forEach((v, j) => pos.set(v, i * 18 + j * 3)));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    const m = new THREE.MeshBasicMaterial({ color: c.col, transparent: true, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, m);
    mesh.frustumCulled = false;
    g.add(mesh); mats.push(m); geos.push(geo);
  }
  scene.add(g);
  return {
    g,
    crecer(u){ for(const geo of geos){ const n = geo.attributes.position.count; geo.setDrawRange(0, Math.floor(n * lim(u) / 3) * 3); } },
    opacidad(o){ for(const m of mats) m.opacity = o; },
    liberar(){ scene.remove(g); geos.forEach(q => q.dispose()); mats.forEach(m => m.dispose()); }
  };
}

// ---------- PARTÍCULAS PERMANENTES (grupo fijo, sin crear objetos al vuelo) ----------
const CAPAS = {   // color, opacidad, cupo, gravedad, freno, mezcla aditiva
  ceniza: { col: 0xe6eaec, op: 0.8, n: 240, g: -4, freno: 0.6 },
  polvo:  { col: 0x8b7a5e, op: 0.75, n: 220, g: 120, freno: 1.2 },
  vapor:  { col: 0xd4dde1, op: 0.28, n: 140, g: -18, freno: 0.9 },
  brasa:  { col: 0xc98a2c, op: 0.9, n: 140, g: -10, freno: 0.8, add: true },
  sangre: { col: 0x5a0e10, op: 0.95, n: 130, g: 420, freno: 0.2 }
};
const chispas = (function(){
  const usuarios = new Set(), dum = new THREE.Object3D();
  let capas = null;
  function crear(){
    capas = {};
    for(const nombre in CAPAS){
      const c = CAPAS[nombre];
      const mat = new THREE.MeshBasicMaterial({ color: c.col, transparent: true, opacity: c.op, depthWrite: false });
      if(c.add) mat.blending = THREE.AdditiveBlending;
      const im = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 5, 3), mat, c.n);
      im.frustumCulled = false;
      const lista = [];
      dum.scale.setScalar(0); dum.updateMatrix();
      for(let i = 0; i < c.n; i++){ lista.push({ t: 0, vida: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, tam: 1 }); im.setMatrixAt(i, dum.matrix); }
      scene.add(im);
      capas[nombre] = { c, im, lista, i: 0 };
    }
  }
  return {
    usar(e){ usuarios.add(e); if(!capas) crear(); },
    // o: n, disp (dispersión), vel (lateral), sube, vida, tam, lim (no salir de ±lim)
    emitir(nombre, x, y, z, o){
      if(!capas) return;
      const k = capas[nombre], n = o.n || 1, disp = o.disp || 0, vel = o.vel || 0, lm = o.lim || 99999;
      for(let j = 0; j < n; j++){
        const q = k.lista[k.i];
        k.i = (k.i + 1) % k.lista.length;
        q.t = q.vida = (o.vida || 1) * rnd(0.7, 1.3);
        q.x = clamp(x + rnd(-disp, disp), -lm, lm); q.y = Math.max(1, y + rnd(-disp, disp) * 0.5); q.z = clamp(z + rnd(-disp, disp), -lm, lm);
        q.vx = rnd(-vel, vel); q.vz = rnd(-vel, vel); q.vy = (o.sube || 0) * rnd(0.4, 1);
        q.tam = (o.tam || 2) * rnd(0.6, 1.4); q.lm = lm;
      }
    },
    // solo avanza el primero de la lista, para no acelerar con varias copias
    tick(e, dt){
      if(!capas || usuarios.values().next().value !== e) return;
      for(const nombre in capas){
        const k = capas[nombre], c = k.c, f = Math.exp(-c.freno * dt);
        k.lista.forEach((q, i) => {
          if(q.t <= 0) return;
          q.t -= dt;
          q.vx *= f; q.vz *= f; q.vy = q.vy * f - c.g * dt;
          q.x = clamp(q.x + q.vx * dt, -q.lm, q.lm); q.z = clamp(q.z + q.vz * dt, -q.lm, q.lm); q.y += q.vy * dt;
          if(q.y < 1){ q.y = 1; q.vy = 0; q.vx *= 0.8; q.vz *= 0.8; }
          const u = 1 - Math.max(0, q.t) / q.vida;
          dum.position.set(q.x, q.y, q.z);
          dum.scale.setScalar(q.t > 0 ? Math.max(0.001, q.tam * Math.min(1, u * 5) * (1 - u * u)) : 0);
          dum.updateMatrix();
          k.im.setMatrixAt(i, dum.matrix);
        });
        k.im.instanceMatrix.needsUpdate = true;
      }
    },
    soltar(e){
      usuarios.delete(e);
      if(usuarios.size || !capas) return;
      for(const nombre in capas) liberarObjeto(capas[nombre].im);
      capas = null;
    }
  };
})();
// Emisión continua: «porSeg» partículas por segundo.
function goteo(d, clave, porSeg, dt, fn){
  const ac = d.ac || (d.ac = {});
  ac[clave] = (ac[clave] || 0) + porSeg * PARTICULAS * dt;
  while(ac[clave] >= 1){ ac[clave]--; fn(); }
}
const rafaga = (nombre, x, y, z, o) => chispas.emitir(nombre, x, y, z, Object.assign({}, o, { n: Math.ceil((o.n || 1) * PARTICULAS) }));

// Textura de nube: muchos manchones suaves superpuestos.
function texturaNube(semilla){
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  for(let i = 0; i < 60; i++){
    const a = azarFijo(semilla + i) * 6.283, r = azarFijo(semilla + i + 100) * 40;
    const x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r * 0.7, rad = 9 + azarFijo(semilla + i + 200) * 15;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    const al = 0.07 + azarFijo(semilla + i + 300) * 0.13;
    gr.addColorStop(0, 'rgba(255,255,255,' + al + ')'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  return new THREE.CanvasTexture(cv);
}

// ---------- CRÁTER DEL PISOTÓN: huella hundida, grietas ramificadas y losas levantadas ----------
function crearCrater(x, z){
  const grieta = crearGrieta(x, z, CRATER.radio);
  const tope = v => clamp(v, -176, 176);
  const q = CRATER.radio / 165;   // proporción respecto al cráter de diseño
  const extras = [], geos = [];
  // fondo hundido: anillos irregulares cada vez más oscuros y corridos, para dar profundidad
  [[0x5a4630, 80, 3.2, 0], [0x3a2a1c, 64, 3.5, 4], [0x21170f, 48, 3.8, 8], [0x100a06, 32, 4.1, 11], [0x030201, 17, 4.4, 13]].forEach(([col, r, y, corr], capa) => {
    const n = 18, borde = [];
    for(let i = 0; i < n; i++){
      const a = i / n * 6.283, ri = r * q * (0.75 + azarFijo(i + capa * 31 + x) * 0.45);
      borde.push([tope(x + Math.cos(a) * ri * 0.85), y, tope(z - corr * q + Math.sin(a) * ri * 1.1)]);
    }
    const pos = [];
    for(let i = 0; i < n; i++) pos.push(tope(x), y, tope(z - corr * q), ...borde[(i + 1) % n], ...borde[i]);
    if(capa === 1) for(let d = -1; d <= 1; d++){   // surcos de las tres garras
      const bx = x + d * 46 * q, bz = z + 62 * q;
      pos.push(tope(bx - 17 * q), y + 0.1, tope(bz), tope(bx + 17 * q), y + 0.1, tope(bz), tope(bx + d * 24 * q), y + 0.1, tope(bz + 82 * q));
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshBasicMaterial({ color: col, transparent: true, side: THREE.DoubleSide, depthWrite: false });
    const mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = 1 + capa * 0.1; mesh.frustumCulled = false;
    grieta.g.add(mesh); extras.push(mat); geos.push(geo);
  });
  // losas de suelo levantadas alrededor del borde
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, transparent: true });
  const L = lote();
  for(let i = 0; i < 22; i++){
    const a = i / 22 * 6.283 + rnd(-0.12, 0.12), r = rnd(84, 112) * q, w = rnd(14, 30) * q;
    const px = clamp(x + Math.cos(a) * r * 0.85, -160, 160), pz = clamp(z + Math.sin(a) * r * 1.1, -160, 160);
    const giro = [rnd(0.25, 0.6), Math.PI / 2 - a, rnd(-0.2, 0.2)];
    L.add(box(w, 5 * q, w * 0.7), 0x6b5138, [px, 3 * q, pz], giro);
    L.add(box(w * 0.92, 1.6 * q, w * 0.62), 0x6f9a5c, [px, 3 * q + 3.3 * q, pz], giro);
    L.add(box(rnd(4, 9) * q, rnd(4, 8) * q, rnd(4, 9) * q), 0x55493c, [tope(px + rnd(-16, 16) * q), 3 * q, tope(pz + rnd(-16, 16) * q)], [rnd(0, 3), rnd(0, 3), 0]);
  }
  const losas = L.malla(mat, grieta.g);
  losas.castShadow = false;
  extras.push(mat); geos.push(losas.geometry);
  return {
    g: grieta.g, t: 0,
    avanzar(dt){
      this.t += dt;
      grieta.crecer(this.t / 0.3);
      const o = 1 - tramo(this.t, CRATER.vida - 4, CRATER.vida);
      grieta.opacidad(o);
      for(const m of extras) m.opacity = o;
      return this.t < CRATER.vida;
    },
    liberar(){ grieta.liberar(); geos.forEach(q => q.dispose()); extras.forEach(m => m.dispose()); }
  };
}

function liberarObjeto(o){
  if(!o) return;
  const geos = new Set(), mats = new Set();
  o.traverse(c => { if(c.geometry) geos.add(c.geometry); if(c.material) mats.add(c.material); if(c.customDepthMaterial) mats.add(c.customDepthMaterial); });
  geos.forEach(g => g.dispose()); mats.forEach(m => m.dispose());
  if(o.parent) o.parent.remove(o);
}
function opacar(M, o){
  M.sombra.userData.fade.value = o;
  for(const m of [M.cuerpo, M.brillo]){
    const tr = o < 0.999;
    if(m.transparent !== tr){ m.transparent = tr; m.needsUpdate = true; }
    m.opacity = o;
  }
}

// ---------- CRÍA ----------
const ESCALA_CRIA = 1.08;   // altura de la cría ≈ 145
function actualizarCria(e, dt){
  const d = e.tc, b = d.b;
  d.pt += dt; d.t += dt;
  const t = d.t;
  e.busy = true;                        // los golpes los controla esta entidad
  const m = CRIA.margen;
  e.x = clamp(e.x, -A + m, A - m); e.z = clamp(e.z, -A + m, A - m);
  if(e.hp < d.hpPrev - 0.5 && d.fase === 'vivo'){ d.herida = 0.45; particulas(e.x, 70, e.z, { n: 7, color: C.placa, radio: 2.4, vel: 55, vida: 0.6 }); }
  d.hpPrev = e.hp;
  d.herida = Math.max(0, d.herida - dt);
  b.M.brillo.emissiveIntensity = PALETAS.cria.fuerza * (1 + Math.sin(t * 3.5) * 0.3) + d.herida * 1.2;

  const tg = {};
  let py = 0, rap = 9, caminando = false;
  for(const l of b.patas) l.w = Math.max(0, l.w - dt * 5);
  const frente = (dist, lado, y) => V(e.x + Math.sin(e.rot) * dist + Math.cos(e.rot) * lado, y, e.z + Math.cos(e.rot) * dist - Math.sin(e.rot) * lado);
  const poner = (l, v, w) => { l.over.copy(v); l.w = w; };

  if(d.fase === 'emerger'){
    const p = d.pt;
    py = -175 * (1 - tramo(p, 0.75, 2.2)) + Math.sin(tramo(p, 2.0, 2.45) * Math.PI) * 9;
    d.grieta.crecer(p / 0.8);
    d.polvoT -= dt;
    if(p < 2.3 && d.polvoT <= 0){
      d.polvoT = 0.2;
      particulas(e.x + rnd(-30, 30), 2, e.z + rnd(-30, 30), { n: 7, color: 0x6e5a40, radio: 4.5, vel: 70, sube: 120, vida: 0.9, lim: 170 });
      particulas(e.x, 3, e.z, { n: 6, color: 0x9a8b70, radio: 9, vel: 35, vida: 1, polvo: true, op: 0.45 });
      shake = Math.max(shake, 0.22 + p * 0.08);
    }
    for(const l of b.patas){
      const r = aMundo(V(), l.rest, e.x, 0, e.z, e.rot, ESCALA_CRIA);
      if(l.del){   // las garras salen primero, arañan el aire y se apoyan
        const sale = tramo(p, 0.45 + (l.s > 0 ? 0.18 : 0), 1.05 + (l.s > 0 ? 0.18 : 0)), baja = tramo(p, 1.35, 1.75);
        r.y = mez(-45, mez(58 + Math.sin(p * 14 + l.s) * 7, 8 * ESCALA_CRIA, baja), sale);
      } else r.y = Math.min(8, py + 40) - 20 * (1 - tramo(p, 1.4, 2.1));
      poner(l, r, 1 - tramo(p, 2.55, 2.95));
    }
    const rugido = tramo(p, 2.15, 2.45) * (1 - tramo(p, 2.75, 3));
    tg.pitch = -0.6 * (1 - tramo(p, 1.3, 2.2)) - rugido * 0.22;
    tg.head = -rugido * 0.55 + (1 - tramo(p, 1.4, 2)) * 0.35;
    tg.jaw = rugido + Math.sin(p * 9) * 0.12;
    tg.roll = Math.sin(p * 34) * 0.12 * tramo(p, 2.45, 2.6) * (1 - tramo(p, 2.8, 3));   // se sacude la tierra
    tg.cola = 0.3;
    if(p > 2.3 && !d.rugio){ d.rugio = true; ring(e.x, e.z, 95, C.ambar); shake = Math.max(shake, 0.7); particulas(e.x, 60, e.z, { n: 16, color: 0x6e5a40, radio: 3.5, vel: 110, vida: 1, lim: 170 }); }
    d.grieta.opacidad(1 - tramo(p, 2.4, 3));
    if(p >= CRIA.emerger){
      d.fase = 'vivo'; d.pt = 0;
      e.estado = 'normal'; e.ignoradoPorColoso = false;
      d.grieta.liberar(); d.grieta = null;
    }
  } else if(d.fase === 'vivo'){
    const dx = npc.x - e.x, dz = npc.z - e.z, dist = Math.hypot(dx, dz) || 1, reach = e.r + 36 + e.rng;
    if(!npc.dead) e.rot = turn(e.rot, Math.atan2(dx, dz), Math.min(1, dt * (d.atk ? 3 : 5)));
    if(!d.atk && !npc.dead){
      if(dist > reach - 4){
        const paso = Math.min(e.spd * dt, dist - reach + 4);
        e.x = clamp(e.x + dx / dist * paso, -A + m, A - m);
        e.z = clamp(e.z + dz / dist * paso, -A + m, A - m);
        caminando = paso > 0.01;
      }
      if(Math.hypot(npc.x - e.x, npc.z - e.z) <= reach && e.cd <= 0){
        e.cd = e.rate;
        d.atk = { tipo: d.n++ % 4, t: 0, hecho: false };
      }
    }
    if(caminando){
      tg.pitch = 0.08; tg.roll = Math.sin(t * 5) * 0.07; tg.yaw = Math.sin(t * 5) * 0.09;
      tg.y = 62 + Math.abs(Math.sin(t * 5)) * 4; tg.head = -0.06; tg.cola = 0.24;
    } else if(!d.atk){ tg.headY = Math.sin(t * 0.7) * 0.3; tg.jaw = 0.12; if(npc.dead){ tg.head = -0.5; tg.jaw = 0.7; } }
    if(d.atk){
      const a = d.atk; a.t += dt;
      const carga = tramo(a.t, 0, 0.55), golpe = tramo(a.t, 0.6, 0.8), fin = tramo(a.t, 1.05, 1.5);
      const w = carga * (1 - fin);
      const del = b.patas.filter(l => l.del);
      rap = 16;
      if(a.tipo === 0 || a.tipo === 2){        // zarpazo alterno: derecho / izquierdo
        const s = a.tipo === 0 ? 1 : -1, l = del[s > 0 ? 1 : 0];
        poner(l, frente(mez(20, 72, golpe), mez(78 * s, -22 * s, golpe), mez(92, 26, golpe)), w);
        tg.yaw = mez(0.4 * s * carga, -0.45 * s, golpe) * (1 - fin);
        tg.chest = golpe * 0.2 * (1 - fin); tg.roll = s * 0.14 * w; tg.jaw = 0.5 * w; tg.cola = 0.34;
      } else if(a.tipo === 1){                 // mazazo con ambos puños
        for(const l of del) poner(l, frente(mez(30, 68, golpe), l.s * mez(42, 20, golpe), mez(125, 9, golpe)), w);
        tg.pitch = mez(-0.42 * carga, 0.22, golpe) * (1 - fin);
        tg.y = mez(mez(64, 76, carga), 50, golpe * (1 - fin)); tg.head = -0.35 * carga * (1 - golpe); tg.jaw = 0.8 * w;
      } else {                                 // embestida con mordida de tenazas
        tg.pitch = mez(-0.14 * carga, 0.2, golpe) * (1 - fin);
        tg.y = mez(64 - 14 * carga, 62, golpe);
        tg.chest = golpe * 0.28 * (1 - fin); tg.head = mez(-0.25 * carga, 0.1, golpe) * (1 - fin);
        tg.jaw = a.t < 0.74 ? carga * 1.15 : -0.1;
        b.root.position.z = 0; d.salto = mez(-10 * carga, 34, golpe) * (1 - fin);
      }
      if(!a.hecho && a.t >= 0.8){
        a.hecho = true;
        const hx = e.x + Math.sin(e.rot) * 62, hz = e.z + Math.cos(e.rot) * 62;
        if(!npc.dead && Math.hypot(npc.x - e.x, npc.z - e.z) <= reach + 14){
          hurtNpc(e.dmg);
          boom(npc.x, 55, npc.z, 28, C.ambar, 0.3);
          particulas(npc.x, 55, npc.z, { n: 10, color: 0xffd27a, radio: 2.2, vel: 90, vida: 0.55, lim: 176 });
        }
        if(a.tipo === 1){ ring(clamp(hx, -130, 130), clamp(hz, -130, 130), 48, C.placa); particulas(hx, 2, hz, { n: 10, color: 0x8b7a5e, radio: 7, vel: 55, polvo: true, vida: 0.8, lim: 165 }); }
        shake = Math.max(shake, a.tipo === 1 ? 0.55 : 0.28);
      }
      if(a.t >= 1.55) d.atk = null;
    }
    if(d.herida > 0){ tg.head = -0.45; tg.roll = Math.sin(t * 45) * 0.1; tg.jaw = 0.8; }
  } else if(d.fase === 'morir'){
    const p = d.pt, cae = tramo(p, 0.7, 1.6), reb = Math.sin(tramo(p, 1.6, 2.0) * Math.PI) * 6;
    rap = 7;
    const tiembla = (1 - tramo(p, 0.5, 0.9)) * Math.sin(p * 40);
    tg.y = mez(mez(64, 74, tramo(p, 0, 0.5)), 27, cae) + reb;
    tg.pitch = mez(-0.35 * tramo(p, 0, 0.5), 0.05, cae); tg.roll = tiembla * 0.14 + cae * 0.3;
    tg.head = mez(-0.6 * tramo(p, 0.05, 0.6), 0.2, tramo(p, 1.3, 2.1));
    tg.jaw = mez(1, 0.3, tramo(p, 1.5, 3)) + Math.max(0, Math.sin(p * 7)) * 0.25 * (1 - tramo(p, 2, 3.2));
    tg.chest = cae * 0.14; tg.headY = cae * 0.4;
    tg.cola = 0.45 * (1 - tramo(p, 1.4, 3)); tg.colaX = -0.04 * cae;
    for(const l of b.patas){
      const sale = tramo(p, l.del ? 0.55 : 0.9, l.del ? 1.45 : 1.75);
      const v = aMundo(V(), V(l.rest.x * 1.38, 0, l.rest.z * (l.del ? 1.45 : 1.3)), e.x, 0, e.z, e.rot, ESCALA_CRIA);
      v.y = 8 * ESCALA_CRIA + Math.sin(sale * Math.PI) * 9 + Math.max(0, Math.sin(p * 13 + l.s + (l.del ? 2 : 0))) * 7 * tramo(p, 1.9, 2.1) * (1 - tramo(p, 2.4, 3.1));
      poner(l, v, sale);
    }
    if(p > 1.55 && !d.cayo){
      d.cayo = true;
      shake = Math.max(shake, 0.85);
      if(d.grieta) d.grieta.liberar();   // por si murió mientras aún emergía
      d.grieta = crearGrieta(e.x, e.z, 74);
      particulas(e.x, 3, e.z, { n: 16, color: 0x8b7a5e, radio: 12, vel: 75, polvo: true, vida: 1.3, lim: 165 });
      particulas(e.x, 3, e.z, { n: 14, color: 0x5a4630, radio: 3.5, vel: 80, sube: 110, vida: 1.1, lim: 170 });
    }
    if(d.grieta) d.grieta.crecer((p - 1.55) / 0.45);
    b.M.brillo.emissiveIntensity = PALETAS.cria.fuerza * 2 * (1 - tramo(p, 1.2, 3.4));
    const fade = tramo(p, 3.4, 5.2);
    opacar(b.M, 1 - fade);
    py = -18 * fade;
    if(d.grieta) d.grieta.opacidad(1 - tramo(p, 4.2, 5.6));
    d.brasaT = (d.brasaT || 0) - dt;
    if(p > 3.2 && p < 5 && d.brasaT <= 0){ d.brasaT = 0.18; particulas(e.x + rnd(-28, 28), rnd(8, 45), e.z + rnd(-28, 28), { n: 5, color: C.ambar, radio: 1.6, vel: 14, sube: 55, polvo: true, vida: 1 }); }
    if(p >= 5.6){
      if(d.grieta){ d.grieta.liberar(); d.grieta = null; }
      liberarObjeto(b.root); d.b = null;
      d.fase = 'calma'; d.pt = 0;
      return;
    }
  }

  d.salto = d.atk && d.atk.tipo === 3 ? d.salto : 0;
  const px = e.x + Math.sin(e.rot) * d.salto, pz = e.z + Math.cos(e.rot) * d.salto;
  if(d.fase !== 'morir') marcha(b, dt, e.x, e.z, e.rot, ESCALA_CRIA, 0.27, l => {
    rafaga('polvo', l.pos.x, 3, l.pos.z, { n: 6, disp: 9, vel: 30, sube: 45, vida: 0.6, tam: 2, lim: 176 });
    if(d.fase === 'vivo') particulas(e.x, 2, e.z, { n: 4, color: 0x9a8b70, radio: 4, vel: 28, polvo: true, vida: 0.5, op: 0.35, lim: 170 });
  });
  {
    const sx = Math.sin(e.rot), sz = Math.cos(e.rot), muere = d.fase === 'morir';
    const vivo = muere ? 1 - tramo(d.pt, 3, 4.8) : 1;
    goteo(d, 'motas', 12 * vivo, dt, () => chispas.emitir('ceniza', e.x + rnd(-55, 55), rnd(20, 125), e.z + rnd(-55, 55),
      { vel: 6, sube: 16, vida: 1.6, tam: rnd(0.8, 1.7), lim: 176 }));
    if(!muere) goteo(d, 'vaho', d.atk ? 16 : 5, dt, () => chispas.emitir('vapor', e.x + sx * 56, 82, e.z + sz * 56,
      { disp: 4, vel: 14, sube: 14, vida: 0.9, tam: 3.5, lim: 174 }));
    if(d.fase === 'emerger') goteo(d, 'tierra', 60, dt, () => chispas.emitir('polvo', e.x + rnd(-45, 45), 3, e.z + rnd(-45, 45),
      { vel: 45, sube: 140, vida: 1, tam: rnd(1.5, 4), lim: 174 }));
    if(muere && d.pt > 2.4 && d.pt < 5.2) goteo(d, 'deshace', 55, dt, () => chispas.emitir(rnd(0, 1) < 0.8 ? 'ceniza' : 'vapor', e.x + rnd(-45, 45), rnd(4, 60), e.z + rnd(-45, 45),
      { vel: 12, sube: 60, vida: 1.5, tam: rnd(1.5, 3.5), lim: 174 }));
    if(d.atk && d.atk.t > 0.5 && d.atk.t < 1) for(const l of b.patas) if(l.del && l.w > 0.5)
      goteo(d, 'estela' + l.s, 40, dt, () => chispas.emitir('ceniza', l.over.x, l.over.y, l.over.z, { disp: 7, vida: 0.4, tam: 2.4, lim: 176 }));
    if(d.herida > 0.3) goteo(d, 'herida', 50, dt, () => chispas.emitir('sangre', e.x, rnd(50, 80), e.z,
      { disp: 18, vel: 60, sube: 90, vida: 0.7, tam: 2, lim: 176 }));
  }
  posar(b, tg, dt, t, px, py, pz, e.rot, ESCALA_CRIA, rap);
  b.root.position.set(px - e.x, py, pz - e.z);
  // e.mesh ya está rotado por el juego: el desplazamiento se expresa en local
  aLocal(b.root.position, V(px, py, pz), e.x, 0, e.z, e.rot, 1);
}

// ---------- CÁMARA Y NIEBLA DEL EVENTO ----------
function crearAmbiente(){
  const amb = { w: 0, activo: true, fog0: scene.fog, bg0: scene.background.clone(), fov0: camera.fov, far0: camera.far };
  const colN = new THREE.Color(NIEBLA.color);
  amb.fog = new THREE.Fog(NIEBLA.color, 9000, 20000);
  scene.fog = amb.fog;
  amb.suelo = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000), new THREE.MeshStandardMaterial({ color: 0x3a6b3f, roughness: 1 }));
  amb.suelo.rotation.x = -Math.PI / 2; amb.suelo.position.y = -2;
  scene.add(amb.suelo);
  // nubes de niebla en capas. [cantidad, x, y, z mín, z máx, ancho, alto, opacidad, delante]
  const texturas = [texturaNube(3), texturaNube(57), texturaNube(131)];
  const nubes = [];
  amb.bruma = new THREE.Group(); scene.add(amb.bruma);
  [ [9, 2400 * K, [100 * K, 1700 * K], -1150, -950, 1500 * K, 950 * K, 0.6, 0],     // fondo
    [8, 1600 * K, [150 * K, 1500 * K], -640, -540, 950 * K, 650 * K, 0.48, 0],       // entre las patas
    [14, 1500 * K, [300 * K, 1650 * K], -300, -200, 1000 * K, 680 * K, 0.55, 1],     // velo delante del cuerpo
    [10, 1500 * K, [60 * K, 260 * K], -440, -240, 850 * K, 330 * K, 0.55, 0],        // banco bajo
    [16, 0, [10, 26], 0, 0, 170, 70, 0.4, 2]                      // jirones junto a los muros
  ].forEach(([n, ax, ay, z0, z1, w, h, op, tipo], c) => {
    for(let i = 0; i < n; i++){
      const mat = new THREE.SpriteMaterial({ map: texturas[(i + c) % 3], color: i % 2 ? 0xa6b4bb : 0xb9c4ca,
        transparent: true, opacity: 0, depthWrite: false, fog: false });
      mat.rotation = rnd(-0.3, 0.3);
      const sp = new THREE.Sprite(mat);
      let x = -ax + (i + 0.5) * 2 * ax / n + rnd(-120, 120) * (tipo === 2 ? 1 : K), z = rnd(z0, z1);
      const y = mez(ay[0], ay[1], azarFijo(i * 7 + c));
      if(tipo === 2){ const lado = i % 4, k = -200 + (i >> 2) * 130; x = lado === 0 ? -250 : lado === 1 ? 250 : k; z = lado === 2 ? -250 : lado === 3 ? 260 : k; }
      sp.position.set(x, y, z);
      sp.scale.set(w, h, 1);
      amb.bruma.add(sp);
      nubes.push({ sp, mat, x, y, w, h, op, tipo, f: rnd(0, 6.28), v: rnd(0.12, 0.3) });
    }
  });
  const orig = renderer.render;
  const envuelto = function(sc, cam){
    if(amb.activo && cam === camera && amb.w > 0){
      const w = suave(amb.w), el = CAMARA.elev * Math.PI / 180;
      const lejos = V(0, CAMARA.mirarY + Math.sin(el) * CAMARA.dist, CAMARA.mirarZ + Math.cos(el) * CAMARA.dist);
      lejos.x += rnd(-1, 1) * shake * 11; lejos.y += rnd(-1, 1) * shake * 11;   // temblor visible de lejos
      cam.position.lerp(lejos, w);
      cam.lookAt(0, CAMARA.mirarY * w, CAMARA.mirarZ * w);
      cam.fov = mez(amb.fov0, CAMARA.fov, w); cam.far = 16000;
      cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    }
    return orig.call(renderer, sc, cam);
  };
  renderer.render = envuelto;
  amb.aplicar = (niebla, camara, t) => {
    amb.w = lim(camara);
    const u = suave(niebla), c = suave(camara);
    // con la cámara cerca la niebla es corta (se ve enseguida); al alejarse se abre con ella
    amb.fog.near = mez(NIEBLA.previaCerca, NIEBLA.cerca, c);
    amb.fog.far = mez(NIEBLA.previaLejos, NIEBLA.lejos, c) / Math.max(u, 0.001);   // se nota desde el primer segundo
    scene.background.copy(amb.bg0).lerp(colN, u * 0.85);
    for(const n of nubes){
      const onda = Math.sin(t * n.v + n.f), amp = n.tipo === 2 ? 22 : 190 * K;
      n.sp.position.x = n.x + onda * amp;
      n.sp.position.y = n.y + Math.sin(t * n.v * 1.7 + n.f * 2) * amp * 0.14;
      n.sp.scale.set(n.w * (1 + Math.sin(t * n.v * 2.3 + n.f) * 0.12), n.h * (1 + Math.cos(t * n.v * 1.9 + n.f) * 0.12), 1);
      n.mat.rotation += Math.cos(t * n.v + n.f) * 0.0006;
      // las nubes grandes aparecen al alejarse la cámara, para no tapar la vista cercana
      n.mat.opacity = Math.min(1, n.op * NIEBLA.densidad * u * (n.tipo === 2 ? 1 - c * 0.4 : c));
    }
  };
  amb.liberar = () => {
    amb.activo = false;
    if(renderer.render === envuelto) renderer.render = orig;
    scene.fog = amb.fog0; scene.background.copy(amb.bg0);
    camera.fov = amb.fov0; camera.far = amb.far0; camera.updateProjectionMatrix();
    liberarObjeto(amb.suelo);
    nubes.forEach(n => n.mat.dispose()); texturas.forEach(x => x.dispose());
    scene.remove(amb.bruma);
  };
  return amb;
}

// ---------- ADULTO ----------
const ESCALA_ADULTO = ADULTO.altura / 138;
const FASES = ['niebla', 'llegada', 'rugido1', 'pisoteo', 'rugido2', 'retirada', 'regreso'];

function iniciarAdulto(e){
  const d = e.tc;
  d.amb = crearAmbiente();
  d.ad = crearBestia(true);
  d.ad.patas.forEach(l => { if(l.del) l.pie.scale.setScalar(0.8); l.rest.x *= l.del ? 0.73 : 0.82; });
  d.ad.root.traverse(o => { o.castShadow = false; });
  scene.add(d.ad.root);
  d.ax = ADULTO.entradaX; d.az = ADULTO.z - 120 * K; d.arot = -Math.PI / 2;
  plantarTodo(d.ad, d.ax, d.az, d.arot, ESCALA_ADULTO);
  // Se deja ya posado, a su tamaño y fuera de la arena: recién creado mide lo mismo que la
  // cría y está en el centro, y se veía así en el primer fotograma al hacerse visible.
  posar(d.ad, {}, 1, 0, d.ax, 0, d.az, d.arot, ESCALA_ADULTO);
  d.ad.root.position.set(d.ax, 0, d.az); d.ad.root.rotation.y = d.arot;
  if(renderer.compile) renderer.compile(scene, camera);   // prepara los materiales antes de mostrarlo
  d.ad.root.visible = false;
  d.fase = 'niebla'; d.pt = 0; d.golpe = 0; d.crateres = [];
}

function squash(v){ if(npc.mesh) npc.mesh.scale.set(1 + (1 - v) * 0.6, v, 1 + (1 - v) * 0.6); }

function impactoPisoton(x, z){
  shake = Math.max(shake, 1);
  if(!npc.dead) hurtNpc(ADULTO.dmgGolpe);
  ring(x, z, 70 * K, 0xffffff); ring(x, z, 105 * K, C.ambar);
  boom(x, 30 * K, z, 60 * K, C.ambar, 0.45);
  particulas(x, 4, z, { n: 16, color: 0x8b7a5e, radio: 16 * K, vel: 120 * K, polvo: true, vida: 1.2, lim: 160 });
  particulas(x, 6, z, { n: 14, color: 0x4a3827, radio: 5 * K, vel: 100 * K, sube: 190 * K, vida: 1.1, lim: 170 });
  rafaga('polvo', x, 8 * K, z, { n: 60, disp: 70 * K, vel: 130 * K, sube: 190 * K, vida: 1.5, tam: 5 * K, lim: 172 });
  rafaga('vapor', x, 14 * K, z, { n: 24, disp: 80 * K, vel: 60 * K, sube: 45 * K, vida: 1.8, tam: 16 * K, lim: 160 });
  rafaga('brasa', x, 10 * K, z, { n: 30, disp: 60 * K, vel: 90 * K, sube: 140 * K, vida: 1.3, tam: 2.4 * K, lim: 172 });
  rafaga('sangre', x, 20 * K, z, { n: 26, disp: 50 * K, vel: 110 * K, sube: 170 * K, vida: 1.2, tam: 3 * K, lim: 172 });
}

function actualizarAdulto(e, dt){
  const d = e.tc, b = d.ad, S = ESCALA_ADULTO;
  d.pt += dt; d.t += dt;
  const t = d.t, p = d.pt, tg = {};
  let rap = 4, rugido = 0, opac = 1, meta = 0;
  const siguiente = () => { d.fase = FASES[FASES.indexOf(d.fase) + 1]; d.pt = 0; };
  for(const l of b.patas) l.w = Math.max(0, l.w - dt * 1.5);

  if(d.fase === 'niebla'){               // primero solo niebla, con la cámara quieta
    d.amb.aplicar(p / ADULTO.niebla, 0, t);
    if(p >= ADULTO.niebla){ siguiente(); b.root.visible = true; log(MENSAJES.adulto); }
    return;
  } else if(d.fase === 'llegada'){
    const u = lim(p / (ADULTO.llegada - 1.5));
    d.ax = mez(ADULTO.entradaX, 0, u * u * (2 - u) * 0.35 + u * 0.65);
    d.az = mez(ADULTO.z - 120 * K, ADULTO.z, suave(u));
    d.arot = -Math.PI / 2 * (1 - tramo(p, ADULTO.llegada - 3, ADULTO.llegada - 0.3));
    d.amb.aplicar(1, p / 3.5, t);
    if(p >= ADULTO.llegada) siguiente();
  } else if(d.fase === 'rugido1' || d.fase === 'rugido2'){
    const dur = d.fase === 'rugido1' ? ADULTO.rugido1 : ADULTO.rugido2;
    rugido = tramo(p, 0.2, 1.1) * (1 - tramo(p, dur - 0.7, dur));
    d.ondaT = (d.ondaT || 0) - dt;
    if(rugido > 0.7 && d.ondaT <= 0){
      d.ondaT = 0.45;
      const boca = V(d.ax, 1150 * K, d.az + 850 * K);
      boom(boca.x, boca.y, boca.z, 420 * K, 0x6e1212, 0.8);
      boom(boca.x, boca.y, boca.z, 330 * K, 0xb07a22, 0.8);
      rafaga('brasa', boca.x, boca.y, boca.z, { n: 22, disp: 120 * K, vel: 420 * K, sube: 260 * K, vida: 1.1, tam: 20 * K });
      rafaga('sangre', boca.x, boca.y, boca.z, { n: 14, disp: 100 * K, vel: 320 * K, sube: 220 * K, vida: 1.2, tam: 18 * K });
      particulas(rnd(-400, 400) * K, 3, -330, { n: 8, color: 0x9a8b70, radio: 9 * K, vel: 40 * K, polvo: true, vida: 1.1, lim: 340 });
    }
    if(rugido > 0.3) shake = Math.max(shake, 0.55 * rugido);
    if(d.fase === 'rugido2' && p > 1.5 && !d.soltadas){ d.soltadas = true; soltarLarvas(e); }
    if(p >= dur) siguiente();
  } else if(d.fase === 'pisoteo'){
    const n = d.golpe, c = d.pt, lado = n % 2 ? -1 : 1;
    const l = b.patas[lado > 0 ? 1 : 0];
    if(!d.obj || d.obj.n !== n) d.obj = { n, x: npc.x, z: npc.z, aviso: false, hecho: false };
    const o = d.obj;
    if(c < 1.6){ o.x += (clamp(npc.x, -150, 150) - o.x) * Math.min(1, dt * 6); o.z += (clamp(npc.z, -150, 150) - o.z) * Math.min(1, dt * 6); }
    if(!o.aviso && c > 0.9){
      o.aviso = true;
      const sombra = new THREE.Mesh(new THREE.CircleGeometry(1, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthWrite: false }));
      sombra.rotation.x = -Math.PI / 2;
      addFx(sombra, 1.45, (m, q) => { m.position.set(o.x, 1.2, o.z); m.scale.setScalar(13 + q * 27); m.material.opacity = 0.15 + q * 0.4; });
    }
    const sube = tramo(c, 0, 1.5), cae = lim((c - 2.0) / 0.35), golpe = cae * cae, vuelve = tramo(c, 2.55, 3);
    const reposo = aMundo(V(), l.rest, d.ax, 0, d.az, d.arot, S); reposo.y = 8 * S;
    const alto = V(mez(reposo.x, o.x, 0.45), 1250 * K, mez(reposo.z, o.z, 0.35));
    const abajo = V(o.x, 95 * K, o.z);
    l.over.copy(reposo).lerp(alto, sube).lerp(abajo, golpe).lerp(reposo, vuelve);
    l.w = 1;
    l.estira = true;
    rap = 7;
    meta = ADULTO.avance * sube * (1 - vuelve);
    tg.pitch = -0.2 * sube * (1 - golpe) + 0.14 * golpe * (1 - vuelve);
    tg.roll = lado * 0.13 * sube * (1 - vuelve); tg.chest = 0.16 * golpe * (1 - vuelve);
    tg.head = 0.3 + 0.15 * golpe; tg.jaw = 0.25 + 0.6 * golpe * (1 - vuelve);
    if(!o.hecho && c >= 2.35){
      o.hecho = true;
      impactoPisoton(o.x, o.z);
      const cr = crearCrater(o.x, o.z);
      cr.g.position.y = (n % 8) * 0.04;
      d.crateres.push(cr);
    }
    // polvo y sangre que caen de la pata mientras está en alto
    if(c < 2.35) goteo(d, 'pata', 45, dt, () => chispas.emitir(rnd(0, 1) < 0.5 ? 'sangre' : 'polvo', l.over.x + rnd(-90, 90) * K, l.over.y, l.over.z + rnd(-90, 90) * K, { vida: 1.5, tam: rnd(8, 15) * K }));
    squash(o.hecho ? mez(0.55, 1, tramo(c, 2.5, 2.95)) : 1);
    if(c >= ADULTO.cadaGolpe){ squash(1); d.golpe++; d.pt = 0; l.w = 0; l.estira = false; l.pos.copy(reposo); if(d.golpe >= ADULTO.golpes) siguiente(); }
  } else if(d.fase === 'retirada'){
    const u = lim(p / ADULTO.retirada);
    d.arot = -Math.PI / 2 * tramo(p, 0, 2);
    d.ax = mez(0, ADULTO.salidaX, u * u * 0.6 + u * 0.4);
    opac = 1 - tramo(p, ADULTO.retirada - 2.2, ADULTO.retirada);
    tg.head = 0.12;
    if(p >= ADULTO.retirada){ liberarObjeto(b.root); d.ad = null; siguiente(); return; }
  }

  if(rugido > 0){
    rap = 6;
    tg.pitch = -0.3 * rugido; tg.chest = -0.12 * rugido; tg.head = mez(0, -0.35, rugido) + Math.sin(t * 27) * 0.03;
    tg.jaw = 1.25 * rugido + Math.sin(t * 31) * 0.08 * rugido; tg.y = 64 + 9 * rugido; tg.cola = 0.4;
  }
  const andando = d.fase === 'llegada' || d.fase === 'retirada';
  if(andando){ tg.roll = Math.sin(t * 2.4) * 0.07; tg.yaw = Math.sin(t * 2.4) * 0.07; tg.y = 62 + Math.abs(Math.sin(t * 2.4)) * 4; tg.headY = Math.sin(t * 1.2) * 0.15; }
  b.M.brillo.emissiveIntensity = PALETAS.adulto.fuerza * (1 + Math.sin(t * 2) * 0.3) + rugido * 0.5;
  if(d.fase !== 'pisoteo') marcha(b, dt, d.ax, d.az, d.arot, S, andando ? 0.72 : 0.9, l => {
    shake = Math.max(shake, 0.38);
    particulas(l.pos.x, 10 * K, l.pos.z, { n: 9, color: 0x9a8b70, radio: 70 * K, vel: 150 * K, polvo: true, vida: 1.4, op: 0.5 });
    rafaga('polvo', l.pos.x, 20 * K, l.pos.z, { n: 30, disp: 130 * K, vel: 260 * K, sube: 300 * K, vida: 1.6, tam: 18 * K });
    rafaga('vapor', l.pos.x, 40 * K, l.pos.z, { n: 10, disp: 150 * K, vel: 110 * K, sube: 50 * K, vida: 2.2, tam: 70 * K });
  });
  d.avance = (d.avance || 0) + (meta - (d.avance || 0)) * Math.min(1, dt * 8);
  {
    const az = d.az + d.avance, fx0 = Math.sin(d.arot), fz0 = Math.cos(d.arot);
    goteo(d, 'aliento', 10 + rugido * 60, dt, () => chispas.emitir('vapor', d.ax + fx0 * 820 * K, 1130 * K, az + fz0 * 820 * K,
      { disp: 60 * K, vel: (80 + rugido * 220) * K, sube: 60 * K, vida: 1.7, tam: (30 + rugido * 25) * K }));
    goteo(d, 'costra', 16 + rugido * 30, dt, () => chispas.emitir('polvo', d.ax + rnd(-450, 450) * K, rnd(600, 1300) * K, az + rnd(-350, 450) * K,
      { vida: 2, tam: rnd(7, 13) * K }));
    goteo(d, 'gotas', 18, dt, () => { const l = b.patas[(rnd(0, 4) | 0) % 4];
      chispas.emitir('sangre', l.pos.x + rnd(-90, 90) * K, l.pos.y + rnd(60, 220) * K, l.pos.z + rnd(-60, 120) * K, { vida: 0.9, tam: rnd(9, 15) * K }); });
    goteo(d, 'aire', 26, dt, () => chispas.emitir('ceniza', rnd(-1300, 1300) * K, rnd(100, 1600) * K, rnd(-900, -250) * K,
      { vel: 45 * K, sube: 30 * K, vida: 3.5, tam: rnd(6, 12) * K }));
    goteo(d, 'fuego', 9 + rugido * 25, dt, () => chispas.emitir('brasa', d.ax + rnd(-500, 500) * K, rnd(300, 1300) * K, az + rnd(100, 500) * K,
      { vel: 40 * K, sube: 110 * K, vida: 2.2, tam: rnd(5, 10) * K }));
  }
  posar(b, tg, dt, t * 0.6, d.ax, 0, d.az + d.avance, d.arot, S, rap);
  b.root.position.set(d.ax, 0, d.az + d.avance); b.root.rotation.y = d.arot;
  opacar(b.M, opac);
  if(d.fase !== 'llegada') d.amb.aplicar(1, 1, t);
}

// ---------- LARVAS DE BRASA ----------
function crearLarva(){
  const P = PALETAS.larva;
  const M = materiales(P), mesh = new THREE.Group(), rig = grupo(mesh), cuerpo = grupo(rig, 0, 7, 0);
  let L = lote();
  L.add(sph(4.6, 7), P.piel, [0, 0.5, 1], [0, 0, 0], [1.1, 0.8, 1.15]);
  for(let i = 0; i < 3; i++) L.add(box(8 - i, 1.4, 2.6), i % 2 ? P.placaOsc : P.placa, [0, 4.1, 3.5 - i * 2.8], [0.1 - i * 0.12, 0, 0]);
  L.add(sph(3, 6), P.roca, [0, 0, 7]);
  for(const s of [-1, 1]) L.add(sph(0.9, 5), P.ojo, [s * 1.7, 1.2, 9.4]);
  for(const s of [-1, 1]){ L.punta(P.placa, [s * 1.8, 2, 7], [s * 3.6, 6, 4], 0.8, 4); L.punta(P.roca, [s * 3, 3, -2], [s * 5.5, 7, -5], 0.9, 4); }
  L.malla(M.cuerpo, cuerpo);
  const abd = grupo(cuerpo, 0, 1, -4);
  lote().add(sph(4.4, 7), P.brillo, [0, 0, -3], [0, 0, 0], [1, 0.85, 1.25]).malla(M.brillo, abd);
  L = lote();
  for(let i = 0; i < 3; i++) L.add(cyl(4.5 - i, 4.6 - i, 0.9, 7), P.roca, [0, 0, -1.6 - i * 2.4], [Math.PI / 2, 0, 0]);
  L.punta(P.placaOsc, [0, 0, -7], [0, 2, -12], 1.3, 4).malla(M.cuerpo, abd);
  const tenazas = [-1, 1].map(s => {
    const g = grupo(cuerpo, s * 1.8, -1, 8.5);
    lote().punta(P.placa, [0, 0, 0], [s * 2.4, -0.6, 3.6], 1, 4).punta(P.placa, [s * 2.2, -0.6, 3.3], [s * -0.6, -0.8, 6], 0.65, 4).malla(M.cuerpo, g);
    return g;
  });
  const patas = [];
  for(const s of [-1, 1]) for(let i = 0; i < 3; i++){
    const cad = grupo(cuerpo, s * 3.5, -0.5, 4 - i * 3.6), rod = grupo(cad, s * 5, 3, (1 - i) * 1.2);
    lote().punta(P.placaOsc, [s * 6.2, 3.7, (1 - i) * 1.5], [0, 0, 0], 1.3, 5).malla(M.cuerpo, cad);
    lote().punta(P.roca, [0, 0, 0], [s * 3.4, -9.5, (1 - i)], 1, 4).malla(M.cuerpo, rod);
    patas.push({ cad, rod, s, fase: (i + (s > 0 ? 1 : 0)) % 2 * Math.PI + i * 0.25 });
  }
  mesh.userData = { h: 20 };
  return { mesh, rig, cuerpo, abd, tenazas, patas, M };
}

function soltarLarvas(padre){
  const d = padre.tc;
  log(MENSAJES.larvas);
  for(let i = 0; i < LARVA.n; i++){
    const l = crearLarva();
    const x = clamp(-112 + i * 56 + rnd(-16, 16), -130, 130), z = rnd(-125, 110);
    const sombra = new THREE.Mesh(new THREE.CircleGeometry(9, 14), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthWrite: false }));
    sombra.rotation.x = -Math.PI / 2; sombra.position.set(x, 1, z); scene.add(sombra);
    const e = {
      key: padre.key, subtipo: 'larva', txt: 'Parásito de ' + NOMBRE, tipo: 'unidad', volador: false, fijo: false,
      invulnerable: false, ignoradoPorColoso: true, estado: 'bajando',
      x, z, rot: 0, t: 0, cd: 0, atk: 0, busy: true, moving: false, lastPct: 100,
      hp: LARVA.hp, max: LARVA.hp, hpRespaldo: LARVA.hp, dmg: LARVA.dmg, rate: LARVA.rate, rng: 0, spd: LARVA.spd, r: LARVA.r,
      h: 20, mesh: l.mesh, lab: null,
      tc: { fase: 'caida', l, sombra, pt: -i * 0.42 - rnd(0, 0.25), dur: rnd(LARVA.caidaMin, LARVA.caidaMax), t: rnd(0, 9),
        origen: V(d.ax + rnd(-200, 200) * K, rnd(650, 850) * K, d.az + rnd(280, 420) * K), ang: rnd(-0.9, 0.9) + i * 1.26 }
    };
    l.mesh.position.set(x, 0, z);
    l.mesh.visible = false;
    scene.add(l.mesh);
    ents.push(e);
  }
  window.ents = ents;
}

function actualizarLarva(e, dt){
  const d = e.tc, l = d.l;
  d.pt += dt; d.t += dt;
  const t = d.t;
  e.busy = true;
  let paso = 0, patasAmp = 0.12, abre = 0.15, rotX = 0, rotZ = 0;
  l.rig.position.set(0, 0, 0);

  if(d.fase === 'caida'){
    if(d.pt < 0){ l.mesh.visible = false; return; }
    l.mesh.visible = true;
    const u = lim(d.pt / d.dur), rest = 1 - u;
    e.rot = 0;
    l.rig.position.set((d.origen.x - e.x) * rest, d.origen.y * (1 - u * u), (d.origen.z - e.z) * rest);
    rotX = rest * d.dur * 2.4; rotZ = Math.sin(t * 3) * 0.5 * rest; patasAmp = 0.75; paso = 17; abre = 0.6;
    d.sombra.material.opacity = 0.45 * u; d.sombra.scale.setScalar(0.3 + u);
    if(u >= 1){
      d.fase = 'aterrizar'; d.pt = 0;
      liberarObjeto(d.sombra); d.sombra = null;
      ring(e.x, e.z, 22, C.ambar);
      particulas(e.x, 2, e.z, { n: 9, color: 0x8b7a5e, radio: 4, vel: 36, polvo: true, vida: 0.7, lim: 170 });
    }
  } else if(d.fase === 'aterrizar'){        // animación de inicio: rebota y despliega las patas
    const u = lim(d.pt / 0.8);
    l.rig.position.y = Math.abs(Math.sin(u * Math.PI * 2)) * 9 * (1 - u);
    rotZ = (1 - tramo(u, 0.1, 0.8)) * 2.6; patasAmp = 0.5; paso = 14; abre = Math.sin(u * Math.PI);
    if(u >= 1){ d.fase = 'vivo'; d.pt = 0; e.estado = 'normal'; e.ignoradoPorColoso = false; }
  } else if(d.fase === 'vivo'){
    const dx = npc.x - e.x, dz = npc.z - e.z, dist = Math.hypot(dx, dz) || 1, reach = e.r + 36;
    const meta = { x: npc.x + Math.sin(d.ang) * (reach - 5), z: npc.z + Math.cos(d.ang) * (reach - 5) };
    const mx = meta.x - e.x, mz = meta.z - e.z, md = Math.hypot(mx, mz);
    if(!npc.dead && (dist > reach || md > 10) && md > 0.5){
      const v = Math.min(e.spd * dt, md);
      e.x += mx / md * v; e.z += mz / md * v;
      e.rot = turn(e.rot, Math.atan2(mx, mz), Math.min(1, dt * 8));
      paso = 19; patasAmp = 0.55;
    } else if(!npc.dead){
      e.rot = turn(e.rot, Math.atan2(dx, dz), Math.min(1, dt * 9));
      paso = 5;
    }
    for(const o of ents){    // separación entre larvas
      if(o === e || o.subtipo !== 'larva' || !o.tc || o.tc.fase !== 'vivo') continue;
      const sx = e.x - o.x, sz = e.z - o.z, s = Math.hypot(sx, sz);
      if(s > 0.01 && s < 18){ e.x += sx / s * (18 - s) * dt * 4; e.z += sz / s * (18 - s) * dt * 4; }
    }
    if(!npc.dead && e.cd <= 0 && Math.hypot(npc.x - e.x, npc.z - e.z) <= reach){
      e.cd = e.rate; d.mord = 0; d.alto = !d.alto;
    }
    if(d.mord !== undefined && d.mord !== null){
      const antes = d.mord; d.mord += dt;
      const u = lim(d.mord / 0.45), arco = Math.sin(u * Math.PI);
      l.rig.position.set(0, arco * (d.alto ? 14 : 4), arco * 13);
      abre = u < 0.45 ? 1 : -0.2; rotX = -arco * 0.45;
      if(antes < 0.22 && d.mord >= 0.22 && !npc.dead){
        hurtNpc(e.dmg);
        particulas(npc.x, 20, npc.z, { n: 4, color: 0xffd27a, radio: 1.2, vel: 40, vida: 0.35 });
      }
      if(u >= 1) d.mord = null;
    }
    e.x = clamp(e.x, -160, 160); e.z = clamp(e.z, -160, 160);
  } else if(d.fase === 'morir'){
    const u = lim(d.pt / 2.2);
    rotZ = Math.PI * tramo(d.pt, 0, 0.45);
    l.rig.position.y = Math.sin(lim(d.pt / 0.45) * Math.PI) * 18 - 10 * tramo(d.pt, 1.3, 2.2);
    patasAmp = 0.6 * (1 - u); paso = 24; abre = 1 - u;
    l.M.brillo.emissiveIntensity = PALETAS.larva.fuerza * 1.5 * (1 - u);
    opacar(l.M, 1 - tramo(d.pt, 1.2, 2.2));
    if(d.pt >= 2.2){ dropEnt(e); return; }
  }

  {
    const lx = e.x + l.rig.position.x, lz = e.z + l.rig.position.z, ly = l.rig.position.y + 8;
    if(d.fase === 'caida') goteo(d, 'cola', 30, dt, () => chispas.emitir('vapor', lx, ly, lz, { disp: 3, vida: 0.7, tam: 4 }));
    else if(d.fase === 'morir') goteo(d, 'fin', 22 * (1 - tramo(d.pt, 1.2, 2)), dt, () => chispas.emitir(rnd(0, 1) < 0.5 ? 'sangre' : 'ceniza', lx, ly, lz,
      { disp: 7, vel: 25, sube: 45, vida: 0.8, tam: 1.3, lim: 176 }));
    else goteo(d, 'rastro', paso > 6 ? 14 : 4, dt, () => chispas.emitir(paso > 6 ? 'polvo' : 'ceniza', lx, 4, lz,
      { disp: 7, vel: 8, sube: 22, vida: 0.6, tam: 1.1, lim: 176 }));
  }

  // Animación de cada parte
  l.cuerpo.rotation.set(rotX, 0, rotZ + Math.sin(t * paso) * 0.06);
  l.cuerpo.position.y = 7 + Math.sin(t * (paso ? paso * 2 : 4)) * 0.5;
  l.abd.rotation.set(Math.sin(t * 5) * 0.12, Math.sin(t * 3.3) * 0.18, 0);
  l.abd.scale.setScalar(1 + Math.sin(t * 7) * 0.08);
  l.tenazas[0].rotation.y = -(abre * 0.5 + Math.sin(t * 9) * 0.1);
  l.tenazas[1].rotation.y = abre * 0.5 + Math.sin(t * 9) * 0.1;
  const encoge = d.fase === 'morir' ? tramo(d.pt, 0.4, 1.4) : 0;
  for(const q of l.patas){
    const w = t * (paso || 3) + q.fase;
    q.cad.rotation.set(0, Math.sin(w) * patasAmp, q.s * (Math.max(0, Math.cos(w)) * patasAmp * 0.6 + encoge * 0.8));
    q.rod.rotation.z = -q.s * (encoge * 1.5 - Math.sin(w) * patasAmp * 0.25);
  }
  if(d.fase !== 'morir') l.M.brillo.emissiveIntensity = PALETAS.larva.fuerza * (1 + Math.sin(t * 6) * 0.4);
}

// ---------- REGISTRO DE LA ENTIDAD ----------
window.ENTIDADES.cloverfield = {
  nombre: 'Cría de ' + NOMBRE,
  alias: ALIAS,
  descripcion: 'cría de Cloverfield que emerge; al morir llega el Clover adulto, pisotea y suelta larvas',
  tipo: 'unidad',
  hp: CRIA.hp, dmg: CRIA.dmg, rate: CRIA.rate, rng: CRIA.rng, spd: CRIA.spd, r: CRIA.r,
  movimientoPropio: true,
  spawnRandomArea: true,
  spawnPadding: CRIA.margen,

  build(){
    const mesh = new THREE.Group();
    const b = crearBestia(false);
    mesh.add(b.root);
    b.root.position.y = -175;
    mesh.userData = { h: CRIA.h, subtipoNombre: 'Cría de ' + NOMBRE, bestia: b };
    return mesh;
  },

  init(e){
    // game.js anuncia «Apareció: ...» justo después de init: se cambia ese único aviso por el nuestro
    const original = window.log;
    window.log = texto => {
      window.log = original;
      original(String(texto).startsWith('✨ Apareció') ? MENSAJES.cria : texto);
    };
    e.subtipo = 'cria';
    e.estado = 'emergiendo';
    e.ignoradoPorColoso = true;
    e.rot = Math.atan2(npc.x - e.x, npc.z - e.z);
    e.h = CRIA.h;
    e.tc = { fase: 'emerger', pt: 0, t: 0, b: e.mesh.userData.bestia, hpPrev: e.hp, herida: 0, atk: null, n: 0, polvoT: 0, salto: 0,
      grieta: crearGrieta(e.x, e.z, 50) };
    e.tc.grieta.crecer(0);
    plantarTodo(e.tc.b, e.x, e.z, e.rot, ESCALA_CRIA);
  },

  update(e, dt){
    const d = e.tc;
    if(!d) return;
    dt = Math.min(dt, 0.05);
    chispas.usar(e);
    chispas.tick(e, dt);
    if(d.crateres) d.crateres = d.crateres.filter(c => c.avanzar(dt) || (c.liberar(), false));
    if(e.subtipo === 'larva') return actualizarLarva(e, dt);
    if(d.fase === 'emerger' || d.fase === 'vivo' || d.fase === 'morir') return actualizarCria(e, dt);
    if(d.fase === 'calma'){
      d.pt += dt; d.t += dt;
      if(d.pt >= ADULTO.calma) iniciarAdulto(e);
    } else if(d.fase === 'regreso'){
      d.pt += dt; d.t += dt;
      d.amb.aplicar(1 - tramo(d.pt, 1.2, ADULTO.regreso), 1 - d.pt / (ADULTO.regreso - 0.6), d.t);
      if(d.pt >= ADULTO.regreso) dropEnt(e);
    } else actualizarAdulto(e, dt);
  },

  onBeforeKill(e){
    const d = e.tc;
    if(!d) return false;
    e.ignoradoPorColoso = true;
    e.hpRespaldo = 0;
    d.pt = 0; d.atk = null;
    if(e.subtipo === 'larva'){
      d.fase = 'morir';
      particulas(e.x, 9, e.z, { n: 10, color: C.ambar, radio: 2, vel: 45, vida: 0.7, lim: 176 });
    } else {
      d.fase = 'morir'; d.salto = 0; e.estado = 'muriendo';
      particulas(e.x, 75, e.z, { n: 14, color: C.ambar, radio: 3, vel: 80, vida: 0.9, lim: 170 });
    }
    return true;
  },

  onDestroy(e){
    const d = e.tc;
    chispas.soltar(e);
    if(d){
      if(d.crateres){ d.crateres.forEach(c => c.liberar()); d.crateres = null; }
      if(d.grieta){ d.grieta.liberar(); d.grieta = null; }
      if(d.sombra){ liberarObjeto(d.sombra); d.sombra = null; }
      if(d.ad){ liberarObjeto(d.ad.root); d.ad = null; }
      if(d.amb){ d.amb.liberar(); d.amb = null; squash(1); }
      e.tc = null;
    }
    liberarObjeto(e.mesh);
  },

  info(e){
    return e.subtipo === 'larva' ? 'Parásito de ' + NOMBRE + ' (débil y rápido)' : 'Cría de ' + NOMBRE + ' (al morir llega el adulto)';
  }
};
})();
