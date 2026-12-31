// =====================================================================
//  ENTIDAD: EL CÍCLOPE (ciclope.js) — v2
//  Gigante medieval de un ojo, un poco más alto que el Coloso. Viste solo
//  falda y cinturón de cuero. Garrote nudoso con piedras incrustadas.
//
//  CÓMO FUNCIONA
//   · Entrada (5 s): emerge acostado y dormido, abre el ojo a los 2 s, se
//     sienta, se levanta y ruge con el garrote en alto. Es intocable.
//   · Combate: acecha y alterna mazazo, barrido y pisotón. Un golpe por
//     segundo. Con poca vida se enfurece (solo visual).
//   · Muerte: se tambalea, cae de espaldas, agrieta el suelo, cierra el ojo
//     y se desvanece. 3 s después se borra la grieta y se libera todo.
//
//  SECCIONES: ajustes · utilidades · modelo · partículas y suelo ·
//             poses · aplicación de la pose · combate · entidad
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

// ---------------------------- AJUSTES --------------------------------
const CICLOPE_CFG = {
  hp: 3300,            // vida
  dmg: 110,            // daño por golpe
  rate: 1.0,           // segundos por golpe (105 de daño cada segundo)
  durGolpe: 1.0,       // duración de la animación de ataque (no mayor que rate)
  momentoImpacto: 0.55,// fracción del ataque en la que pega
  rng: 42,
  spd: 35,
  r: 30,
  spawnPadding: 48,
  margenMuro: 65,      // distancia mínima al muro al caminar
  durEntrada: 5.0,     // animación de invocación (las fases se escalan solas si la cambias)
  escala: 1.0,         // tamaño del modelo
  furiaPct: 0.35,      // por debajo de esta vida se ve furioso
  esperaGrieta: 3.0,   // segundos que la grieta sigue tras desvanecerse el cuerpo
  colorOjo: 0xffb32b,
  colorFuria: 0xff3a1a
};

const CIC_COL = {
  piel: 0xbd8c64, pielOsc: 0x966a48, pielClara: 0xd0a179, unha: 0x6e5a45,
  pelo: 0x3a2416, cuero: 0x6e4327, cueroOsc: 0x432816, costura: 0xc9a773,
  hierro: 0x7a7f88, hierroOsc: 0x4a4e56, bronce: 0xb98a3a,
  piedra: 0x8a867c, piedraOsc: 0x5b5850, madera: 0x7a5433, maderaOsc: 0x523620,
  hueso: 0xe4d9c0, boca: 0x3a0f10, lengua: 0xa8434a, blanco: 0xf3eee2, pupila: 0x150b04
};

// Momentos de la muerte (segundos desde el golpe final)
const CIC_MUERTE = {caida: 0.95, impacto: 1.6, ojo: 2.2, desvanece: 3.0, fuera: 4.8, fundeGrieta: 1.5};

// --------------------------- UTILIDADES ------------------------------
const CIC_PI2 = Math.PI * 2, CIC_MEDIO = Math.PI / 2;
const cicSuave = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const cicMix = (a, b, t) => a + (b - a) * t;
const cicTramo = (t, a, b) => cicSuave((t - a) / (b - a));
const _cicV = new THREE.Vector3(), _cicV2 = new THREE.Vector3(), _cicS = new THREE.Vector3();
const _cicM = new THREE.Matrix4(), _cicQ = new THREE.Quaternion(), _cicE = new THREE.Euler();
const _cicC = new THREE.Color();

// Interpola entre poses clave: claves = [[tiempo, {valores}], ...]
function cicClaves(o, t, claves){
  let i = 0;
  while(i < claves.length - 2 && t > claves[i + 1][0]) i++;
  const [ta, a] = claves[i], [tb, b] = claves[i + 1];
  const k = cicTramo(t, ta, tb);
  for(const n in o){
    const va = n in a ? a[n] : o[n], vb = n in b ? b[n] : o[n];
    o[n] = cicMix(va, vb, k);
  }
}

// ----------------------------- MODELO --------------------------------
// Las piezas fijas de cada articulación se fusionan en una sola malla:
// mucho detalle con pocas llamadas de dibujo (importante en celular).
function cicPieza(nodo, geo, color, p, r, s, metal){
  const u = nodo.userData;
  if(!u.piezas) u.piezas = [];
  u.piezas.push({geo, color, p: p || [0, 0, 0], r: r || [0, 0, 0], s: s || [1, 1, 1], metal: !!metal});
}

function cicFusionar(nodo, mats){
  const piezas = nodo.userData.piezas;
  if(!piezas) return;
  for(const metal of [false, true]){
    const lista = piezas.filter(x => x.metal === metal);
    if(!lista.length) continue;
    const pos = [], col = [];
    for(const x of lista){
      const g = x.geo.index ? x.geo.toNonIndexed() : x.geo;
      _cicM.compose(_cicV.set(x.p[0], x.p[1], x.p[2]),
        _cicQ.setFromEuler(_cicE.set(x.r[0], x.r[1], x.r[2])),
        _cicS.set(x.s[0], x.s[1], x.s[2]));
      _cicC.setHex(x.color);
      const a = g.attributes.position;
      let tono = 1;
      for(let i = 0; i < a.count; i++){
        _cicV2.set(a.getX(i), a.getY(i), a.getZ(i)).applyMatrix4(_cicM);
        pos.push(_cicV2.x, _cicV2.y, _cicV2.z);
        if(i % 3 === 0) tono = 0.94 + Math.random() * 0.12;   // textura por cara
        col.push(_cicC.r * tono, _cicC.g * tono, _cicC.b * tono);
      }
      if(g !== x.geo) g.dispose();
      x.geo.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const malla = new THREE.Mesh(geo, metal ? mats.metal : mats.mate);
    malla.castShadow = true;
    nodo.add(malla);
  }
  delete nodo.userData.piezas;
}

const cicDod = r => new THREE.DodecahedronGeometry(r, 0);
const cicIco = (r, d) => new THREE.IcosahedronGeometry(r, d || 0);
const cicCil = (a, b, h, s) => new THREE.CylinderGeometry(a, b, h, s || 7);
const cicAro = (r, t, s) => new THREE.TorusGeometry(r, t, 5, s || 10);

function cicNodo(padre, x, y, z){
  const g = new THREE.Group();
  g.position.set(x, y, z);
  padre.add(g);
  return g;
}

function buildCiclopeModel(){
  const C = CIC_COL;
  const root = new THREE.Group();
  const cuerpo = cicNodo(root, 0, 0, 0);
  cuerpo.scale.setScalar(CICLOPE_CFG.escala);
  const mats = {
    mate: new THREE.MeshStandardMaterial({color: 0xffffff, vertexColors: true, flatShading: true, roughness: 0.88, metalness: 0}),
    metal: new THREE.MeshStandardMaterial({color: 0xffffff, vertexColors: true, flatShading: true, roughness: 0.45, metalness: 0.35}),
    ojo: new THREE.MeshStandardMaterial({color: CICLOPE_CFG.colorOjo, emissive: CICLOPE_CFG.colorOjo, emissiveIntensity: 0.9, flatShading: true})
  };
  const nodos = [];
  const N = (padre, x, y, z) => { const n = cicNodo(padre, x, y, z); nodos.push(n); return n; };

  // ---------------- Cadera, cinturón y accesorios ----------------
  const cadera = N(cuerpo, 0, 58, 0);
  cicPieza(cadera, cicCil(22, 20, 15, 9), C.pielOsc, [0, 0, 0], null, [1, 1, 0.72]);
  cicPieza(cadera, cicCil(23.5, 23.5, 9, 12), C.cueroOsc, [0, 5, 0], null, [1, 1, 0.76]);
  for(const y of [1.2, 8.8]) cicPieza(cadera, cicCil(24.2, 24.2, 1.2, 12), C.costura, [0, y, 0], null, [1, 1, 0.76]);
  for(let i = 0; i < 14; i++){
    const a = i / 14 * CIC_PI2;
    if(Math.cos(a) > 0.92) continue;
    cicPieza(cadera, cicIco(1.7), C.hierro, [Math.sin(a) * 24, 5, Math.cos(a) * 18.4], null, null, true);
  }
  // Hebilla: marco de hierro, escudo de bronce y clavo
  cicPieza(cadera, cicCil(8.5, 8.5, 3, 8), C.hierroOsc, [0, 5, 18.6], [CIC_MEDIO, 0, 0], null, true);
  cicPieza(cadera, cicCil(5.5, 5.5, 3, 6), C.bronce, [0, 5, 19.8], [CIC_MEDIO, 0, 0], null, true);
  cicPieza(cadera, cone(2.2, 6, 5), C.hierro, [0, 5, 23], [CIC_MEDIO, 0, 0], null, true);
  // Bolsa de cuero con solapa (cadera izquierda)
  cicPieza(cadera, cicDod(7.5), C.cuero, [23, -7, 9], [0, 0.4, 0], [0.85, 1, 0.75]);
  cicPieza(cadera, box(11, 3.5, 9), C.cueroOsc, [23, -1.5, 9], [0, 0.4, 0]);
  cicPieza(cadera, cicIco(1.4), C.bronce, [25, -3, 13.6], null, null, true);
  // Calavera colgada (cadera derecha)
  cicPieza(cadera, cicDod(5.8), C.hueso, [-23, -7, 10], null, [1, 0.95, 0.95]);
  cicPieza(cadera, box(5.5, 3, 4), C.hueso, [-23.4, -12, 12]);
  for(const dx of [-2.1, 2.1]) cicPieza(cadera, cicIco(1.55), C.pupila, [-23.5 + dx, -7, 15]);
  cicPieza(cadera, box(1.2, 8, 1.2), C.cueroOsc, [-23, 0, 11]);
  // Cuerno de beber (atrás) y aro de llaves de hierro
  for(let i = 0; i < 5; i++){
    cicPieza(cadera, cicCil(4.6 - i * 0.8, 3.8 - i * 0.72, 4.6, 6), i === 0 ? C.bronce : C.hueso,
      [13 + i * 2.4, -3 - i * 3.3, -18 - i * 0.3], [0, 0, 0.55 + i * 0.16]);
  }
  cicPieza(cadera, cicAro(4, 0.9), C.hierro, [-13, -3, 18], null, null, true);
  for(const dx of [-2, 1.5]){
    cicPieza(cadera, box(1.4, 9, 1.4), C.hierroOsc, [-13 + dx, -10, 18.5], [0, 0, dx * 0.08], null, true);
    cicPieza(cadera, box(3.6, 1.6, 1.4), C.hierroOsc, [-12 + dx, -14, 18.5], null, null, true);
  }

  // ---------------- Falda: 14 tiras de cuero articuladas ----------------
  const falda = [];
  for(let i = 0; i < 14; i++){
    const a = i / 14 * CIC_PI2;
    const giro = N(cadera, Math.sin(a) * 21, 1, Math.cos(a) * 16);
    giro.rotation.y = a;
    const t = N(giro, 0, 0, 0);
    const largo = 24 + (i % 3) * 3.5;
    const cA = i % 2 ? C.cuero : C.cueroOsc;
    cicPieza(t, box(10.4, largo, 2.4), cA, [0, -largo / 2, (i % 2) * 0.7]);
    cicPieza(t, cone(5.2, 7, 4), cA, [0, -largo - 3.3, (i % 2) * 0.7], [Math.PI, CIC_PI2 / 8, 0], [1.4, 1, 0.3]);
    for(const dx of [-3.8, 3.8])
      for(let y = 4; y < largo - 2; y += 5) cicPieza(t, box(0.8, 2.4, 0.6), C.costura, [dx, -y, 1.5 + (i % 2) * 0.7]);
    cicPieza(t, cicIco(1.5), C.hierro, [0, -largo + 3, 2.3], null, null, true);
    falda.push({nodo: t, a});
  }

  // ---------------- Piernas (muslo, rodilla, pie con dedos) ----------------
  const piernas = [-1, 1].map(s => {     // -1 = derecha del cíclope, 1 = izquierda
    const muslo = N(cadera, s * 14, 0, 0);
    cicPieza(muslo, cicCil(11.5, 8.6, 29, 8), C.piel, [0, -13.5, 0]);
    cicPieza(muslo, cicIco(8, 1), C.piel, [0, -9, 3.5], null, [1, 1.5, 0.85]);
    const rodilla = N(muslo, 0, -28, 0);
    cicPieza(rodilla, cicIco(8.6, 1), C.pielOsc, [0, 0, 0.8]);
    cicPieza(rodilla, cicCil(8.4, 5.8, 27, 8), C.piel, [0, -13, 0]);
    cicPieza(rodilla, cicIco(7, 1), C.piel, [0, -9, -3.5], null, [1, 1.45, 0.85]);
    for(let i = 0; i < 6; i++)
      cicPieza(rodilla, box(0.8, 3.4, 0.8), C.pelo, [(i % 3 - 1) * 3.4, -7 - i * 2.4, 7.6 - i * 0.3], [0.3, 0, (i % 2 - 0.5) * 0.7]);
    if(s > 0){                            // grillete roto con eslabones
      cicPieza(rodilla, cicCil(7.2, 7.2, 4.5, 9), C.hierroOsc, [0, -23, 0], null, null, true);
      for(let i = 0; i < 3; i++)
        cicPieza(rodilla, cicAro(2.3, 0.7, 8), C.hierro, [8.3 + i * 0.7, -24 - i * 3.1, 0], [0, i % 2 * CIC_MEDIO, 0], null, true);
    } else {                              // tobillera de cuerda
      for(const y of [-21.5, -24]) cicPieza(rodilla, cicAro(6.3, 1.1), C.costura, [0, y, 0], [CIC_MEDIO, 0, 0]);
    }
    const pie = N(rodilla, 0, -27, 0);
    cicPieza(pie, cicDod(8), C.piel, [0, -1, 1], null, [1, 0.72, 1.15]);
    cicPieza(pie, box(14, 6, 15), C.pielOsc, [0, -3, 7]);
    for(let i = 0; i < 4; i++){
      const x = (i - 1.5) * 3.9;
      cicPieza(pie, cicDod(2.7), C.piel, [x, -3.4, 15], null, [1, 0.85, 1.25]);
      cicPieza(pie, box(2.6, 1.2, 2.6), C.unha, [x, -1.6, 17], [0.3, 0, 0]);
    }
    return {muslo, rodilla, pie, s};
  });

  // ---------------- Abdomen y pecho ----------------
  const torso = N(cadera, 0, 7, 0);
  cicPieza(torso, cicCil(23, 20, 22, 9), C.piel, [0, 9, 0], null, [1, 1, 0.74]);
  for(let f = 0; f < 3; f++)
    for(const dx of [-5, 5]) cicPieza(torso, box(8, 5.2, 3), C.pielClara, [dx, 4 + f * 6, 14.6 + f * 0.5]);
  cicPieza(torso, cicIco(1.3), C.pielOsc, [0, 2, 16.5]);

  const pecho = N(torso, 0, 19, 0);
  cicPieza(pecho, cicCil(31, 22, 27, 9), C.piel, [0, 12, 0], null, [1, 1, 0.68]);
  for(const s of [-1, 1]){
    cicPieza(pecho, cicDod(12.5), C.pielClara, [s * 11.5, 16, 12], [0, s * 0.2, s * 0.18], [1.1, 0.8, 0.62]);
    cicPieza(pecho, cicIco(2), C.pielOsc, [s * 14, 13, 20]);
    cicPieza(pecho, cicDod(14), C.piel, [s * 15, 24, -5], null, [1.1, 0.75, 1]);      // trapecio
    cicPieza(pecho, cicDod(10), C.pielOsc, [s * 17, 10, -12], null, [0.9, 1.3, 0.6]); // dorsal
  }
  for(let i = 0; i < 6; i++) cicPieza(pecho, cicDod(3.2), C.pielOsc, [0, 1 + i * 5, -18], null, [1, 0.8, 0.8]);
  for(let i = 0; i < 16; i++)     // vello del pecho
    cicPieza(pecho, cone(1, 4.5, 4), C.pelo, [((i * 7) % 11 - 5) * 1.3, 8 + (i % 6) * 2.6, 19.6], [CIC_MEDIO + 0.7, 0, (i % 3 - 1) * 0.5]);
  for(let i = 0; i < 3; i++)      // cicatrices
    cicPieza(pecho, box(1.2, 12 - i * 2, 1), C.pielOsc, [10 + i * 3.5, 20 - i, 20.2 - i * 0.4], [0, 0.2, -0.65]);
  // Collar de colmillos en cordón
  for(let i = 0; i <= 10; i++){
    const u = (i - 5) / 5;
    const y = 25 - (1 - u * u) * 8, z = 14.5 + (1 - u * u) * 8;
    cicPieza(pecho, cicIco(1.8), C.cueroOsc, [u * 19, y, z]);
    if(i % 2 === 1 || i === 4 || i === 6)
      cicPieza(pecho, cone(1.9, i === 5 ? 11 : 7.5, 5), C.hueso, [u * 19, y - (i === 5 ? 6 : 4.5), z + 0.6], [Math.PI, 0, u * 0.3]);
  }

  // ---------------- Cabeza ----------------
  const cuello = N(pecho, 0, 27, 1);
  cicPieza(cuello, cicCil(10.5, 13, 12, 8), C.pielOsc, [0, 2, 0]);
  const cabeza = N(cuello, 0, 6, 1);
  cicPieza(cabeza, cicIco(19, 1), C.piel, [0, 15, -1], null, [1.02, 1.02, 0.92]);
  cicPieza(cabeza, box(27, 14, 22), C.piel, [0, 6, 1]);
  for(const s of [-1, 1]){
    cicPieza(cabeza, cicDod(6.5), C.pielClara, [s * 11.5, 9, 11], null, [1, 0.8, 0.75]);   // pómulos
    cicPieza(cabeza, box(5, 13, 4), C.pelo, [s * 17.2, 9, 3], [0, 0, s * -0.08]);          // patillas
  }
  // Cuenca, globo ocular y nariz
  cicPieza(cabeza, cicAro(11, 2.6, 14), C.pielOsc, [0, 18, 16.2], null, [1.1, 0.98, 1]);
  cicPieza(cabeza, cicIco(10, 1), C.blanco, [0, 18, 12.6]);
  cicPieza(cabeza, cicDod(5.2), C.piel, [0, 7.8, 17.5], null, [1.25, 0.8, 0.95]);
  for(const dx of [-2.8, 2.8]) cicPieza(cabeza, cicIco(1.5), C.boca, [dx, 5.6, 21]);
  cicPieza(cabeza, cicAro(2.4, 0.55, 8), C.bronce, [0, 4.4, 21.5], null, null, true);       // argolla
  // Ceja única, espesa y en pico
  for(let i = -4; i <= 4; i++){
    cicPieza(cabeza, cicDod(4.2), C.pelo, [i * 3.7, 29.5 + Math.abs(i) * 0.45 - (i === 0 ? 1 : 0), 17 - Math.abs(i) * 0.9],
      [0.3, 0, i * 0.08], [1.1, 0.72, 0.9]);
  }
  // Melena café: coronilla, nuca y mechones en punta
  for(let i = 0; i < 26; i++){
    const a = i * 2.4, f = i / 26;
    const y = 33 - f * 24, rr = 8 + Math.sin(f * Math.PI * 0.75) * 11;
    const x = Math.sin(a) * rr;
    let z = Math.cos(a) * rr - 4;
    if(z > 5 && y < 30) z = -z - 2;
    cicPieza(cabeza, cicDod(5.6 - f * 1.4), C.pelo, [x, y, z], [a, a * 0.7, 0], [1, 1.15, 1]);
    if(i % 2 === 0) cicPieza(cabeza, cone(2.6, 10, 5), C.pelo, [x * 1.22, y + 2, z * 1.15], [z < 0 ? -0.9 : 0.4, 0, -x * 0.07]);
  }
  // Verrugas
  cicPieza(cabeza, cicIco(1.6), C.pielOsc, [10, 5, 16]);
  cicPieza(cabeza, cicIco(1.1), C.pielOsc, [-13, 24, 13]);
  // Boca: hueco, dientes superiores
  cicPieza(cabeza, box(21, 7, 5), C.boca, [0, 0.5, 11]);
  for(let i = 0; i < 6; i++)
    cicPieza(cabeza, box(2.7, i % 2 ? 2.4 : 3.6, 2), C.hueso, [-7.5 + i * 3, i % 2 ? 2.6 : 2, 14], [0, 0, (i % 3 - 1) * 0.12]);
  const mandibula = N(cabeza, 0, 1, 2);
  cicPieza(mandibula, box(25, 7, 17), C.pielOsc, [0, -6.5, 5.5]);
  cicPieza(mandibula, cicDod(7), C.piel, [0, -8, 13], null, [1.3, 0.75, 0.7]);
  cicPieza(mandibula, box(16, 2, 9), C.lengua, [0, -2.8, 6]);
  for(const s of [-1, 1]){
    cicPieza(mandibula, cone(2.3, 9, 5), C.hueso, [s * 9, 0, 13.2], [0, 0, s * -0.18]);   // colmillos
    cicPieza(mandibula, box(2.4, 2.4, 2), C.hueso, [s * 3, -2.4, 13.4]);
  }
  for(let i = 0; i < 18; i++)   // barba corta
    cicPieza(mandibula, cone(1.3, 4.5, 4), C.pelo, [-11 + (i % 9) * 2.75, -10 - (i > 8 ? 0 : 1.5), 14 - (i > 8 ? 4 : 0)], [Math.PI - 0.3, 0, 0]);
  // Orejas puntiagudas (se mueven con resorte); la derecha lleva arete
  const orejas = [-1, 1].map(s => {
    const o = N(cabeza, s * 18, 15, -1);
    cicPieza(o, cicDod(5.5), C.piel, [s * 2.5, 0, 0], null, [0.6, 1.1, 0.9]);
    cicPieza(o, cone(3.4, 11, 5), C.piel, [s * 5.5, 5, -1], [0, 0, s * -0.85]);
    cicPieza(o, cicIco(2.4), C.pielOsc, [s * 3.6, 0, 3]);
    if(s < 0) cicPieza(o, cicAro(3.6, 0.8), C.bronce, [-3.5, -8, 1], null, null, true);
    return o;
  });
  // Párpado (media esfera que baja sobre el ojo) e iris
  const parpado = N(cabeza, 0, 18, 12.6);
  cicPieza(parpado, new THREE.SphereGeometry(10.9, 14, 6, 0, CIC_PI2, 0, CIC_MEDIO), C.pielClara);
  cicPieza(parpado, cicAro(10.8, 0.7, 16), C.pielOsc, [0, 0, 0], [CIC_MEDIO, 0, 0]);
  const mirada = N(cabeza, 0, 18, 12.6);
  const iris = new THREE.Mesh(new THREE.SphereGeometry(5.4, 12, 8), mats.ojo);
  iris.position.set(0, 0, 8.9); iris.scale.set(1, 1, 0.38); mirada.add(iris);
  cicPieza(mirada, cicIco(2.5, 1), C.pupila, [0, 0, 10.6], null, [0.8, 1.15, 0.4]);
  cicPieza(mirada, cicIco(0.9), 0xffffff, [1.7, 1.8, 11.4]);

  // ---------------- Brazos ----------------
  const brazos = [-1, 1].map(s => {
    const hombro = N(pecho, s * 34, 19, 0);
    cicPieza(hombro, cicIco(13.5, 1), C.piel, [0, -1, 0]);
    cicPieza(hombro, cicCil(10.5, 8, 28, 8), C.piel, [0, -13, 0]);
    cicPieza(hombro, cicIco(9, 1), C.pielClara, [0, -13, 3], null, [1, 1.35, 0.9]);
    const codo = N(hombro, 0, -27, 0);
    cicPieza(codo, cicIco(8.4, 1), C.pielOsc);
    cicPieza(codo, cicCil(9.6, 6.8, 26, 8), C.piel, [0, -12, 0]);
    // Muñequera medieval: cuero, flejes de hierro, remaches y cordones
    cicPieza(codo, cicCil(9.7, 8, 14, 9), C.cueroOsc, [0, -17, 0]);
    for(const y of [-11, -23]) cicPieza(codo, cicCil(10.2 - (y < -15 ? 1.7 : 0), 10.2 - (y < -15 ? 1.7 : 0), 2.2, 9), C.hierro, [0, y, 0], null, null, true);
    for(let i = 0; i < 6; i++){
      const a = i / 6 * CIC_PI2;
      cicPieza(codo, cone(1.6, 4, 4), C.hierroOsc, [Math.sin(a) * 9.8, -17, Math.cos(a) * 9.8], [CIC_MEDIO, 0, -a], null, true);
    }
    const mano = N(codo, 0, -26, 0);
    cicPieza(mano, cicDod(8), C.piel, [0, -4, 0], null, [1.05, 1.05, 0.95]);
    for(let i = 0; i < 4; i++){
      cicPieza(mano, box(3.3, 4.2, 6), C.pielOsc, [(i - 1.5) * 3.5, -9.5, 2.5], [0.35, 0, 0]);
      cicPieza(mano, cicDod(2), C.piel, [(i - 1.5) * 3.5, -6, 7]);
    }
    cicPieza(mano, cicDod(3.3), C.piel, [-s * 6.5, -3, 4.5], null, [0.9, 1.5, 0.9]);
    return {hombro, codo, mano, s};
  });

  // ---------------- Garrote (en la mano derecha) ----------------
  const garrote = N(brazos[0].mano, 0, -5, 2);
  const tramos = [[-13, 4.6, 4.2], [-2, 4.2, 4.6], [9, 4.6, 5.4], [20, 5.4, 6.8], [31, 6.8, 9], [42, 9, 11.6], [53, 11.6, 10.4]];
  tramos.forEach(([y, abajo, arriba], i) =>
    cicPieza(garrote, cicCil(arriba, abajo, 11.6, 8), i % 2 ? C.madera : C.maderaOsc, [Math.sin(i * 1.9) * 0.7, y, Math.cos(i * 2.3) * 0.7], [0, i * 0.5, 0]));
  cicPieza(garrote, cicDod(10.4), C.madera, [0, 59, 0], null, [1, 0.65, 1]);
  cicPieza(garrote, cicIco(5.8), C.bronce, [0, -19, 0], null, null, true);                         // pomo
  for(let i = 0; i < 6; i++) cicPieza(garrote, cicAro(4.8, 1), i % 2 ? C.cuero : C.cueroOsc, [0, -12 + i * 3.4, 0], [CIC_MEDIO + 0.18, 0, 0]);
  for(const [y, r] of [[30, 8.6], [57, 11.2]]){                                                     // flejes
    cicPieza(garrote, cicCil(r, r - 0.4, 3.6, 10), C.hierroOsc, [0, y, 0], null, null, true);
    for(let i = 0; i < 8; i++){
      const a = i / 8 * CIC_PI2;
      cicPieza(garrote, cicIco(1.4), C.hierro, [Math.sin(a) * r, y, Math.cos(a) * r], null, null, true);
    }
  }
  [[0.3, 42, 7.6], [1.6, 49, 6.4], [2.7, 38, 6], [3.7, 51, 7.8], [4.8, 44, 6.6], [5.7, 52, 5.6], [2.1, 61, 5.4], [5.2, 34, 4.6]]
    .forEach(([a, y, r], i) => {                                                                     // piedras incrustadas
      const d = y > 58 ? 4 : y < 36 ? 8 : 10.6;
      cicPieza(garrote, cicDod(r), i % 2 ? C.piedra : C.piedraOsc, [Math.sin(a) * d, y, Math.cos(a) * d], [a, i, 0], [1, 1.12, 0.92]);
    });
  for(const [a, y] of [[1, 56], [3.1, 45], [4.2, 58]])                                              // nudos de la madera
    cicPieza(garrote, cone(2.6, 8, 5), C.maderaOsc, [Math.sin(a) * 12, y, Math.cos(a) * 12], [Math.cos(a) * 1.3, 0, -Math.sin(a) * 1.3]);
  const punta = cicNodo(garrote, 0, 62, 0);

  for(const n of nodos) cicFusionar(n, mats);

  root.userData = {cuerpo, cadera, torso, pecho, cuello, cabeza, mandibula, parpado, mirada,
    orejas, piernas, brazos, garrote, punta, falda, mats, h: 152 * CICLOPE_CFG.escala};
  return root;
}

// ------------------- PARTÍCULAS Y SUELO (en el mundo) -----------------
// Todo lo que debe quedarse quieto en el suelo vive en e.cic.mundo y se
// libera en onDestroy (también al reiniciar la arena).
function cicEnjambre(mundo, geo, mat, max){
  const malla = new THREE.InstancedMesh(geo, mat, max);
  malla.frustumCulled = false;
  _cicM.makeScale(0, 0, 0);
  for(let i = 0; i < max; i++){ malla.setMatrixAt(i, _cicM); malla.setColorAt(i, _cicC.setHex(0xffffff)); }
  mundo.add(malla);
  const p = [];
  for(let i = 0; i < max; i++) p.push({vida: 0, dur: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, giro: 0, tam: 1, g: 0, crece: 0});
  return {malla, p, sig: 0, vivos: 0};
}

function cicSoltar(en, color, x, y, z, vx, vy, vz, tam, dur, g, crece){
  const i = en.sig; en.sig = (i + 1) % en.p.length;
  const q = en.p[i];
  if(q.vida <= 0) en.vivos++;
  q.vida = q.dur = dur; q.x = x; q.y = y; q.z = z; q.vx = vx; q.vy = vy; q.vz = vz;
  q.rx = Math.random() * 6; q.ry = Math.random() * 6; q.giro = rnd(-7, 7); q.tam = tam; q.g = g; q.crece = crece || 0;
  en.malla.setColorAt(i, _cicC.setHex(color));
  if(en.malla.instanceColor) en.malla.instanceColor.needsUpdate = true;
}

function cicMoverEnjambre(en, dt){
  if(!en.vivos) return;
  const lim = ARENA.mitad - 5;
  for(let i = 0; i < en.p.length; i++){
    const q = en.p[i];
    if(q.vida <= 0) continue;
    q.vida -= dt;
    let s = 0;
    if(q.vida > 0){
      q.vy -= q.g * dt;
      q.x = clamp(q.x + q.vx * dt, -lim, lim);
      q.z = clamp(q.z + q.vz * dt, -lim, lim);
      q.y += q.vy * dt;
      const suelo = q.tam * 0.5;
      if(q.g > 0 && q.y < suelo){           // rebote con fricción
        q.y = suelo; q.vy = Math.abs(q.vy) * 0.34; q.vx *= 0.6; q.vz *= 0.6; q.giro *= 0.5;
      }
      if(q.g <= 0){ q.vx *= 0.95; q.vz *= 0.95; q.vy *= 0.97; }
      q.rx += q.giro * dt;
      const u = 1 - q.vida / q.dur;
      s = q.tam * (1 + q.crece * u) * Math.min(1, (1 - u) * 3);
    } else en.vivos--;
    _cicM.compose(_cicV.set(q.x, q.y, q.z), _cicQ.setFromEuler(_cicE.set(q.rx, q.ry, 0)), _cicS.set(s, s, s));
    en.malla.setMatrixAt(i, _cicM);
  }
  en.malla.instanceMatrix.needsUpdate = true;
}

function cicEscombros(c, x, z, n, radio, fuerza){
  const tierra = [0x7a5433, 0x5e3f26, 0x8d6b45], piedra = [0x8a867c, 0x6a665e, 0xa29d92];
  for(let i = 0; i < n; i++){
    const a = Math.random() * CIC_PI2, d = Math.sqrt(Math.random()) * radio, v = rnd(0.35, 1) * fuerza;
    const roca = i % 3 === 0;
    cicSoltar(c.rocas, (roca ? piedra : tierra)[i % 3 === 0 ? (i / 3 | 0) % 3 : i % 3],
      x + Math.cos(a) * d, rnd(1, 7), z + Math.sin(a) * d,
      Math.cos(a) * v, rnd(0.8, 1.9) * fuerza, Math.sin(a) * v,
      roca ? rnd(2.4, 5.4) : rnd(1, 2.8), rnd(1.1, 2.1), 230);
  }
}

function cicPolvo(c, x, y, z, n, radio, tam){
  for(let i = 0; i < n; i++){
    const a = Math.random() * CIC_PI2, v = rnd(8, 34);
    cicSoltar(c.polvo, i % 2 ? 0xb8a184 : 0x9b866c,
      x + Math.cos(a) * radio * Math.random(), y + rnd(0, 4), z + Math.sin(a) * radio * Math.random(),
      Math.cos(a) * v, rnd(5, 20), Math.sin(a) * v, rnd(0.6, 1.2) * tam, rnd(0.7, 1.5), 0, 1.6);
  }
}

// Grieta ramificada aleatoria: borde de tierra levantada + fisura oscura.
// Se revela desde el centro (drawRange) y se libera junto con e.cic.mundo.
function cicCrearGrieta(mundo, centros, escala){
  const lim = ARENA.mitad - 4;
  const trozos = [];
  const rama = (x, z, ang, largo, ancho, dist, nivel) => {
    let rec = 0;
    while(rec < largo && ancho > 0.25){
      const paso = rnd(4, 9) * escala;
      ang += rnd(-0.6, 0.6);
      const nx = clamp(x + Math.cos(ang) * paso, -lim, lim), nz = clamp(z + Math.sin(ang) * paso, -lim, lim);
      const fin = ancho * rnd(0.72, 0.92);
      trozos.push({x, z, nx, nz, a: ancho, b: rec + paso >= largo ? 0 : fin, d: dist + rec});
      if(nivel < 2 && Math.random() < 0.3)
        rama(nx, nz, ang + (Math.random() < 0.5 ? -1 : 1) * rnd(0.6, 1.3), largo * rnd(0.25, 0.5), fin * 0.62, dist + rec, nivel + 1);
      x = nx; z = nz; ancho = fin; rec += paso;
    }
  };
  centros.forEach(([cx, cz, ramas, largo], k) => {
    const base = Math.random() * CIC_PI2;
    for(let i = 0; i < ramas; i++)
      rama(cx, cz, base + i / ramas * CIC_PI2 + rnd(-0.35, 0.35), largo * rnd(0.55, 1.15), rnd(3.2, 5.6) * escala, k * 6, 0);
  });
  trozos.sort((p, q) => p.d - q.d);

  const capa = (factor, y, color, opacidad) => {
    const pos = [];
    for(const t of trozos){
      const dx = t.nx - t.x, dz = t.nz - t.z, l = Math.hypot(dx, dz) || 1;
      const px = -dz / l, pz = dx / l, a = t.a * factor * 0.5, b = t.b * factor * 0.5;
      const ex = dx / l * a * 0.6, ez = dz / l * a * 0.6;     // solape entre tramos
      const p1 = [t.x - ex + px * a, t.z - ez + pz * a], p2 = [t.x - ex - px * a, t.z - ez - pz * a];
      const p3 = [t.nx + px * b, t.nz + pz * b], p4 = [t.nx - px * b, t.nz - pz * b];
      for(const p of [p1, p3, p2, p2, p3, p4]) pos.push(clamp(p[0], -lim, lim), y, clamp(p[1], -lim, lim));
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setDrawRange(0, 0);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({color, transparent: true, opacity: opacidad, depthWrite: false, side: THREE.DoubleSide}));
    m.userData.base = opacidad;
    mundo.add(m);
    return m;
  };
  const capas = [capa(2.3, 0.45, 0x8c6a43, 0.85), capa(1, 0.65, 0x1d130a, 0.95)];

  // Losas rotas levantadas alrededor de cada punto de impacto
  const losas = [];
  const matLosa = new THREE.MeshStandardMaterial({color: 0x6d5236, flatShading: true, roughness: 1, transparent: true});
  for(const [cx, cz, ramas] of centros){
    for(let i = 0; i < ramas; i++){
      const a = i / ramas * CIC_PI2 + rnd(-0.3, 0.3), d = rnd(8, 24) * escala, s = rnd(3, 6.5) * escala;
      const m = new THREE.Mesh(cicDod(s), matLosa);
      m.position.set(clamp(cx + Math.cos(a) * d, -lim, lim), s * 0.1, clamp(cz + Math.sin(a) * d, -lim, lim));
      m.scale.y = 0.34;
      m.rotation.set(rnd(-0.45, 0.45), a, rnd(-0.45, 0.45));
      m.userData.base = 1;
      mundo.add(m);
      losas.push(m);
    }
  }
  return {capas, losas, total: trozos.length * 6, t: 0};
}

function cicRevelarGrieta(g, dt){
  if(!g) return;
  g.t += dt;
  const n = Math.floor(g.total * clamp(g.t / 0.35, 0, 1) / 6) * 6;
  for(const m of g.capas) m.geometry.setDrawRange(0, n);
}

function cicOpacidadGrieta(g, k){
  if(!g) return;
  for(const m of g.capas) m.material.opacity = m.userData.base * k;
  for(const m of g.losas){ m.material.opacity = k; m.scale.y = 0.34 * (0.3 + 0.7 * k); }
}

function cicLiberar(obj){
  const geos = new Set(), mats = new Set(), inst = [];
  obj.traverse(o => {
    if(o.geometry) geos.add(o.geometry);
    if(o.material) mats.add(o.material);
    if(o.isInstancedMesh) inst.push(o);
  });
  if(obj.userData.mats) for(const k in obj.userData.mats) mats.add(obj.userData.mats[k]);
  geos.forEach(g => g.dispose());
  mats.forEach(m => m.dispose());
  inst.forEach(m => { if(m.dispose) m.dispose(); });
}

function cicCrearMundo(){
  const mundo = new THREE.Group();
  const rocas = cicEnjambre(mundo, cicDod(1), new THREE.MeshStandardMaterial({color: 0xffffff, flatShading: true, roughness: 1}), 110);
  const polvo = cicEnjambre(mundo, cicIco(1), new THREE.MeshBasicMaterial({color: 0xffffff, transparent: true, opacity: 0.38, depthWrite: false}), 80);
  const chispas = cicEnjambre(mundo, new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial({color: 0xffffff}), 40);

  // Aviso de golpe: aro que se cierra + disco de sombra
  const aviso = new THREE.Group();
  const aro = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 32),
    new THREE.MeshBasicMaterial({color: CICLOPE_CFG.colorOjo, transparent: true, side: THREE.DoubleSide, depthWrite: false}));
  const disco = new THREE.Mesh(new THREE.CircleGeometry(1, 28),
    new THREE.MeshBasicMaterial({color: 0x2a1500, transparent: true, side: THREE.DoubleSide, depthWrite: false}));
  aro.rotation.x = disco.rotation.x = -CIC_MEDIO;
  disco.position.y = -0.1;
  aviso.add(aro, disco);
  aviso.visible = false;
  mundo.add(aviso);

  // Estela del garrote (cinta aditiva)
  const gEstela = new THREE.BufferGeometry();
  gEstela.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(9 * 18), 3));
  gEstela.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(9 * 18), 3));
  const estela = new THREE.Mesh(gEstela, new THREE.MeshBasicMaterial({vertexColors: true, transparent: true, opacity: 0.6,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false}));
  estela.frustumCulled = false;
  estela.visible = false;
  mundo.add(estela);

  // Letras "Z" del sueño
  const zetas = [];
  const matZ = new THREE.MeshBasicMaterial({color: 0xeaf6ff, transparent: true, depthWrite: false});
  for(let i = 0; i < 3; i++){
    const z = new THREE.Group();
    for(const [y, rz, w] of [[4, 0, 9], [0, 0.75, 11], [-4, 0, 9]]){
      const b = new THREE.Mesh(box(w, 1.8, 1.8), matZ);
      b.position.y = y; b.rotation.z = rz; z.add(b);
    }
    z.visible = false;
    mundo.add(z);
    zetas.push(z);
  }
  scene.add(mundo);
  return {mundo, rocas, polvo, chispas, aviso, aro, disco, estela, muestras: [], zetas};
}

function cicEstela(c, ud, activa){
  if(activa){
    const a = _cicV.set(0, 66, 0).applyMatrix4(ud.garrote.matrixWorld).clone();
    const b = _cicV.set(0, 34, 0).applyMatrix4(ud.garrote.matrixWorld).clone();
    c.muestras.unshift([a, b]);
    if(c.muestras.length > 10) c.muestras.pop();
  } else if(c.muestras.length) c.muestras.pop();
  const m = c.muestras;
  c.estela.visible = m.length > 1;
  if(!c.estela.visible) return;
  const pos = c.estela.geometry.attributes.position, col = c.estela.geometry.attributes.color;
  let v = 0;
  for(let i = 0; i < 9; i++){
    const s = m[Math.min(i, m.length - 1)], t = m[Math.min(i + 1, m.length - 1)];
    const ka = 1 - i / 9, kb = 1 - (i + 1) / 9;
    for(const [p, k] of [[s[0], ka], [s[1], ka], [t[0], kb], [t[0], kb], [s[1], ka], [t[1], kb]]){
      pos.setXYZ(v, p.x, p.y, p.z);
      col.setXYZ(v, k * 0.9, k * 0.7, k * 0.35);
      v++;
    }
  }
  pos.needsUpdate = col.needsUpdate = true;
}

// ------------------------------- POSES --------------------------------
// Ángulos en radianes. Brazos: x negativo = hacia delante/arriba,
// z positivo = hacia fuera. R = derecha (garrote), L = izquierda.
function cicPoseBase(){
  return {cy: 57, cz: 0, cadX: 0, cadY: 0, cadZ: 0, tX: 0.06, tY: 0, tZ: 0, cX: 0, cY: 0, cZ: 0,
    boca: 0.1, ojo: 1, ik: 1, fLz: 4, fLy: 6, fRz: -4, fRy: 6, mL: 0, rL: 0.05, mR: 0, rR: 0.05,
    aRx: -0.35, aRz: 0.34, eR: -1.85, wRx: 1.39, wRz: 0, aLx: 0.08, aLz: 0.24, eL: -0.45, wL: 0};
}

const CIC_DORMIDO = {cy: 19, cadX: -CIC_MEDIO, tX: 0, ik: 0, mL: 0.03, rL: 0.1, mR: -0.03, rR: 0.14, cX: 0.12, cY: 0.25,
  ojo: 0, boca: 0.2, aRx: 0.08, aRz: 0.62, eR: -0.1, wRx: Math.PI, wRz: -0.62, aLx: 0.08, aLz: 0.55, eL: -0.15};

function cicPoseEntrada(o, tn){       // tn: tiempo normalizado a 5 s
  cicClaves(o, tn, [
    [0, CIC_DORMIDO],
    [2.0, CIC_DORMIDO],
    [2.4, Object.assign({}, CIC_DORMIDO, {ojo: 1, boca: 0.5})],
    [2.85, Object.assign({}, CIC_DORMIDO, {ojo: 1, cX: 0.7, cY: -0.45, boca: 0.1, aLx: 0.25})],
    [3.35, {cy: 20, cadX: -0.35, tX: 0.3, ik: 0, mL: -1.2, rL: 0.35, mR: -1.25, rR: 0.55, cX: 0.05,
      aRx: 0.45, aRz: 0.6, eR: -0.3, wRx: 2.6, aLx: 0.75, aLz: 0.4, eL: -0.1}],
    [3.75, {cy: 38, cadX: 0.25, tX: 0.45, ik: 1, fLz: 12, fRz: -10, cX: -0.35, aRx: -0.5, aRz: 0.5, eR: -0.9, wRx: 2.0, aLx: -0.8, eL: -0.6}],
    [4.15, {}],
    [4.45, {cy: 58, tX: -0.22, cX: -0.3, boca: 1, aRx: -2.85, aRz: 0.22, eR: -0.3, wRx: 3.37, aLx: -0.3, aLz: 1.0, eL: -1.5, fLz: 10, fRz: -10}],
    [4.8, {cy: 55, tX: -0.26, cX: -0.34, boca: 1, aRx: -2.95, aRz: 0.22, eR: -0.2, wRx: 3.37, aLx: -0.45, aLz: 1.1, eL: -1.7, fLz: 10, fRz: -10}],
    [5.0, {}]
  ]);
}

function cicPoseAtaque(o, tipo, p, lanza){
  const quieto = Object.assign({}, o);
  let prep, golpe, sigue;
  if(tipo === 0){          // Mazazo vertical
    prep  = {cy: 60, tX: -0.3, cX: -0.15, boca: 0.5, aRx: -2.7, aRz: 0.25, eR: -0.7, wRx: 1.9, aLx: -1.0, aLz: 0.6, eL: -0.9, fLz: 10, fRz: -9};
    golpe = {cy: 47, cz: lanza, tX: 0.52, cX: -0.3, boca: 0.95, aRx: -1.15, aRz: 0.05, eR: -0.15, wRx: 3.18, aLx: 0.55, aLz: 0.6, eL: -0.7, fLz: 16 + lanza, fRz: -12};
    sigue = Object.assign({}, golpe, {cy: 45, tX: 0.58});
  } else if(tipo === 1){   // Barrido horizontal
    prep  = {cy: 54, tY: -0.9, cY: 0.7, tX: 0.05, boca: 0.4, aRx: -1.15, aRz: 1.1, eR: -0.6, wRx: 2.9, aLx: -1.1, aLz: 0.2, eL: -0.9, fLz: 10, fRz: -9};
    golpe = {cy: 51, cz: lanza, tY: 0.7, cY: -0.55, tX: 0.28, boca: 0.9, aRx: -1.45, aRz: 0.12, eR: -0.12, wRx: 3.05, aLx: 0.35, aLz: 0.9, eL: -0.5, fLz: 14 + lanza, fRz: -10};
    sigue = Object.assign({}, golpe, {tY: 1.05, cY: -0.8, aRz: -0.3, eR: -0.4});
  } else {                 // Pisotón con la pierna derecha
    prep  = {cy: 58, cadZ: -0.13, tX: -0.18, tZ: 0.14, boca: 0.45, fRy: 36, fRz: 18, fLz: 0, aRz: 0.85, aLx: -0.5, aLz: 1.1, eL: -0.8};
    golpe = {cy: 45, cz: lanza * 0.5, tX: 0.38, cX: -0.25, boca: 1, fRy: 6, fRz: 30, fLz: -6, aRx: -0.9, aRz: 0.75, eR: -1.3, wRx: 1.7, aLx: -0.9, aLz: 0.8, eL: -1.1};
    sigue = Object.assign({}, golpe, {cy: 47});
  }
  cicClaves(o, p, [[0, quieto], [0.38, prep], [0.53, golpe], [0.72, sigue], [1, quieto]]);
}

function cicPoseMuerte(o, t){
  const aturdido = {cy: 56, tX: -0.3, cX: -0.35, cZ: 0.2, boca: 1, aRx: -1.1, aRz: 0.8, eR: -0.8, wRx: 2.2, aLx: -1.5, aLz: 0.8, eL: -0.7};
  const tambalea = {cy: 52, cadZ: 0.08, tX: 0.2, tZ: -0.16, cX: 0.3, boca: 0.7, fRz: -16, fLz: 6, aRx: 0.2, aRz: 0.55, eR: -0.6, wRx: 2.4, aLx: -0.4, aLz: 0.6, eL: -0.9};
  const ant = Object.assign({}, o);
  cicClaves(o, t, [[0, ant], [0.25, aturdido], [0.6, tambalea], [CIC_MUERTE.caida, {cy: 57, tX: -0.15, cX: -0.2, boca: 1, aRz: 0.7, aLx: -1.0, aLz: 0.9, wRx: 2.4}]]);
  if(t > CIC_MUERTE.caida){
    const k = Math.pow(clamp((t - CIC_MUERTE.caida) / (CIC_MUERTE.impacto - CIC_MUERTE.caida), 0, 1), 2.1);
    const ang = k * CIC_MEDIO;
    o.cadX = -ang;                                   // cae girando sobre los talones
    o.cz = -57 * Math.sin(ang);
    o.cy = 57 * Math.cos(ang) + 19 * Math.sin(ang);
    o.ik = 1 - cicSuave(k * 2.5);
    o.tX = cicMix(-0.15, 0, k); o.cX = cicMix(-0.2, 0.45, Math.sin(k * Math.PI) + k * 0.2);
    o.mL = -0.25 * Math.sin(ang * 2); o.rL = 0.1 + 0.4 * Math.sin(ang * 2); o.mR = o.mL * 0.5; o.rR = o.rL * 1.3;
    const m = cicSuave(k);
    o.aRx = cicMix(-0.35, 0.1, m) - Math.sin(k * Math.PI) * 1.2; o.aRz = cicMix(0.7, 0.75, m); o.eR = cicMix(-1.0, -0.1, m);
    o.wRx = cicMix(2.4, Math.PI, m); o.wRz = -0.75 * m;
    o.aLx = cicMix(-1.0, 0.1, m) - Math.sin(k * Math.PI) * 1.0; o.aLz = cicMix(0.9, 0.95, m); o.eL = cicMix(-0.45, -0.15, m);
    const r = t - CIC_MUERTE.impacto;                // rebote al golpear el suelo
    if(r > 0 && r < 0.5){
      const b = Math.sin(r / 0.5 * Math.PI) * (1 - r / 0.5);
      o.cy += b * 13; o.cX += b * 0.7; o.mL -= b * 0.5; o.mR -= b * 0.3; o.aRx -= b * 0.7; o.aLx -= b * 0.9;
    }
    const q = cicTramo(t, CIC_MUERTE.impacto, CIC_MUERTE.ojo + 0.4);
    o.cX = cicMix(o.cX, 0.05, q); o.cY = 0.35 * q; o.boca = cicMix(1, 0.35, q);
  }
  // Ojo: muy abierto y al final se cierra con un último parpadeo
  o.ojo = 1 - cicTramo(t, CIC_MUERTE.ojo, CIC_MUERTE.ojo + 0.55);
  if(t > CIC_MUERTE.impacto && t < CIC_MUERTE.ojo) o.ojo = 0.55 + 0.35 * Math.cos((t - CIC_MUERTE.impacto) * 14);
}

// ------------------------- APLICAR LA POSE ----------------------------
// Cinemática inversa de 2 huesos para que los pies pisen de verdad.
function cicIK(hy, hz, ay, az){
  const L1 = 28, L2 = 27;
  const dy = ay - hy, dz = az - hz;
  const d = clamp(Math.hypot(dy, dz), 6, L1 + L2 - 0.05);
  const base = Math.atan2(-dz, -dy);
  const alfa = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
  const beta = Math.PI - Math.acos(clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1));
  return {muslo: base - alfa, rodilla: beta};
}

function cicAplicar(e, ud, o, dt){
  const c = e.cic;
  ud.cadera.position.set(0, o.cy, o.cz);
  ud.cadera.rotation.set(o.cadX, o.cadY, o.cadZ);
  ud.torso.rotation.set(o.tX * 0.55, o.tY * 0.5, o.tZ);
  ud.pecho.rotation.set(o.tX * 0.45, o.tY * 0.5, 0);
  ud.cuello.rotation.set(o.cX * 0.4, o.cY * 0.4, o.cZ * 0.4);
  ud.cabeza.rotation.set(o.cX * 0.6, o.cY * 0.6, o.cZ * 0.6);
  ud.mandibula.rotation.x = o.boca * 0.42;
  ud.parpado.rotation.x = cicMix(CIC_MEDIO, -0.72, clamp(o.ojo, 0, 1));
  ud.mirada.visible = o.ojo > 0.08;

  const fy = [o.fRy, o.fLy], fz = [o.fRz, o.fLz], fkM = [o.mR, o.mL], fkR = [o.rR, o.rL];
  const muslos = [];
  ud.piernas.forEach((p, i) => {
    const ik = cicIK(o.cy, o.cz, fy[i], fz[i]);
    const m = cicMix(fkM[i], ik.muslo - o.cadX, o.ik);
    const r = cicMix(fkR[i], ik.rodilla, o.ik);
    p.muslo.rotation.set(m, 0, -o.cadZ * o.ik);
    p.rodilla.rotation.x = r;
    p.pie.rotation.x = cicMix(0.1, -(o.cadX + m + r), o.ik);
    muslos.push(m);
  });

  const [R, L] = ud.brazos;
  R.hombro.rotation.set(o.aRx, 0, -o.aRz); R.codo.rotation.x = o.eR; R.mano.rotation.set(0, 0, 0);
  L.hombro.rotation.set(o.aLx, 0, o.aLz);  L.codo.rotation.x = o.eL; L.mano.rotation.x = o.wL;
  ud.garrote.rotation.set(o.wRx, 0, o.wRz);

  // Falda: las tiras se apartan de los muslos y se balancean con retraso
  c.faldaV += (c.velSuave * 0.012 - c.faldaA) * 60 * dt - c.faldaV * 6 * dt;
  c.faldaA += c.faldaV * dt;
  for(const f of ud.falda){
    const lado = Math.sin(f.a) < 0 ? muslos[0] : muslos[1];
    const empuje = Math.max(0, -lado * Math.cos(f.a)) * 0.85 * (1 - 0.7 * Math.abs(Math.sin(f.a)));
    const vaiven = Math.sin(e.t * 2.3 + f.a * 2) * 0.025 + c.faldaA * Math.cos(f.a);
    f.nodo.rotation.x = -clamp(0.13 + empuje + vaiven, 0.04, 1.6);
  }
  // Orejas con resorte (reaccionan a la cabeza y a los golpes)
  c.orejaV += (-c.orejaA * 90 - c.orejaV * 7) * dt;
  c.orejaA = clamp(c.orejaA + c.orejaV * dt, -0.6, 0.6);
  ud.orejas[0].rotation.z = c.orejaA;
  ud.orejas[1].rotation.z = -c.orejaA;
}

// ------------------------------ COMBATE -------------------------------
function cicImpacto(e, ud){
  const c = e.cic, lim = ARENA.mitad - 8;
  e.mesh.updateMatrixWorld(true);
  const origen = c.ataque === 2 ? ud.piernas[0].pie : ud.punta;
  _cicV.set(0, 0, 0).applyMatrix4(origen.matrixWorld);
  const x = clamp(_cicV.x, -lim, lim), z = clamp(_cicV.z, -lim, lim), y = Math.max(3, _cicV.y);

  if(c.ataque === 0){
    ring(x, z, 58, CICLOPE_CFG.colorOjo); ring(x, z, 32, 0xd6cbb6);
    cicEscombros(c, x, z, 26, 12, 58); cicPolvo(c, x, 3, z, 12, 14, 6);
  } else if(c.ataque === 1){
    cicPolvo(c, x, y, z, 10, 8, 5);
  } else {
    ring(x, z, 72, 0xd6cbb6); ring(x, z, 45, 0x8d6b45);
    cicEscombros(c, x, z, 30, 18, 52); cicPolvo(c, x, 3, z, 18, 20, 7);
  }
  shake = Math.max(shake, c.ataque === 1 ? 0.35 : 0.6);

  if(typeof npc === 'undefined' || !npc || npc.dead) return;
  if(Math.hypot(npc.x - e.x, npc.z - e.z) > CICLOPE_CFG.r + 36 + CICLOPE_CFG.rng + 16) return;
  hurtNpc(CICLOPE_CFG.dmg);
  // Punto del Coloso que mira al cíclope
  const dx = e.x - npc.x, dz = e.z - npc.z, d = Math.hypot(dx, dz) || 1;
  const hx = npc.x + dx / d * 22, hz = npc.z + dz / d * 22, hy = c.ataque === 2 ? 30 : 66;
  boom(hx, hy, hz, 30, 0xfff1c0, 0.18);
  boom(hx, hy, hz, 44, CICLOPE_CFG.colorOjo, 0.3);
  ring(npc.x, npc.z, 44, 0xff7a2a);
  for(let i = 0; i < 18; i++){
    const a = Math.random() * CIC_PI2, v = rnd(40, 110);
    cicSoltar(c.chispas, i % 3 ? 0xffc24a : 0xffffff, hx, hy, hz,
      Math.cos(a) * v, rnd(-20, 100), Math.sin(a) * v, rnd(1.2, 2.6), rnd(0.25, 0.6), 220);
  }
}

// Punto aleatorio donde el cuerpo acostado cabe y lejos del Coloso
function cicPuntoAparicion(){
  const lim = 76;
  let mx = 0, mz = 0, md = -1;
  for(let i = 0; i < 30; i++){
    const x = rnd(-lim, lim), z = rnd(-lim, lim);
    const d = (typeof npc !== 'undefined' && npc) ? Math.hypot(x - npc.x, z - npc.z) : 999;
    if(d > md){ md = d; mx = x; mz = z; }
    if(d >= 110) break;
  }
  return {x: mx, z: mz};
}

// Posición desde la que, al caer de espaldas, nada queda fuera de la arena
function cicSitioCaida(x, z, rot){
  const fx = Math.sin(rot), fz = Math.cos(rot), px = fz, pz = -fx, lim = ARENA.mitad - 6;
  const s = CICLOPE_CFG.escala;
  const puntos = [[0, 0], [-152, 0], [-95, 95], [-95, -95], [62, 0]];
  const xs = puntos.map(([a, b]) => (fx * a + px * b) * s), zs = puntos.map(([a, b]) => (fz * a + pz * b) * s);
  return {
    x: clamp(x, -lim - Math.min(...xs), lim - Math.max(...xs)),
    z: clamp(z, -lim - Math.min(...zs), lim - Math.max(...zs))
  };
}

function cicEmpezarAtaque(e, resto){
  const c = e.cic;
  c.fase = 'golpe'; c.timer = resto || 0; c.impactado = false;
  let n = Math.floor(Math.random() * 3);
  if(n === c.ataque) n = (n + 1) % 3;       // nunca repite dos veces seguidas
  c.ataque = n;
}

// --------------------------- ACTUALIZACIÓN ----------------------------
function cicCicloEntrada(e, c, o, dt){
  c.timer += dt;
  const dur = CICLOPE_CFG.durEntrada, tn = c.timer * 5 / dur;
  cicPoseEntrada(o, tn);
  c.hundido = -66 * (1 - cicTramo(tn, 0.2, 1.2));

  if(tn < 1.35){                         // emerge: tierra y piedras
    shake = Math.max(shake, 0.22 * Math.sin(clamp(tn / 1.35, 0, 1) * Math.PI) + 0.08);
    c.reloj -= dt;
    if(c.reloj <= 0 && tn > 0.15){
      c.reloj = 0.11;
      const k = rnd(-75, 55);
      const x = e.x + Math.sin(e.rot) * k + rnd(-24, 24), z = e.z + Math.cos(e.rot) * k + rnd(-24, 24);
      cicEscombros(c, x, z, 8, 14, 55);
      cicPolvo(c, x, 2, z, 3, 16, 8);
    }
  }
  if(tn > 0.2 && !c.grieta){
    const fx = Math.sin(e.rot), fz = Math.cos(e.rot);
    c.grieta = cicCrearGrieta(c.mundo, [[e.x, e.z, 8, 62], [e.x - fx * 48, e.z - fz * 48, 5, 40]], 0.8);
    ring(e.x, e.z, 85, 0x8d6b45);
  }
  if(tn > 3.0) cicOpacidadGrieta(c.grieta, 1 - cicTramo(tn, 3.0, 4.6));

  // Zzz mientras duerme
  c.zetas.forEach((z, i) => {
    const u = ((tn * 0.9 + i / 3) % 1);
    z.visible = tn > 1.0 && tn < 2.05;
    z.position.set(e.x - Math.sin(e.rot) * 75 + u * 22, 48 + u * 55, e.z - Math.cos(e.rot) * 75);
    z.scale.setScalar(0.5 + u * 0.9);
    z.quaternion.copy(camera.quaternion);
  });
  if(!c.despierto && tn >= 2.0){ c.despierto = true; boom(e.x - Math.sin(e.rot) * 72, 44, e.z - Math.cos(e.rot) * 72, 18, CICLOPE_CFG.colorOjo, 0.4); }
  if(!c.levantado && tn >= 3.3){ c.levantado = true; cicPolvo(c, e.x, 2, e.z, 20, 30, 7); shake = Math.max(shake, 0.35); }
  if(!c.rugido && tn >= 4.45){
    c.rugido = true;
    ring(e.x, e.z, 100, CICLOPE_CFG.colorOjo); ring(e.x, e.z, 62, 0xfff1c0);
    cicPolvo(c, e.x, 2, e.z, 24, 36, 8);
    shake = Math.max(shake, 0.75);
  }
  if(c.timer >= dur){
    c.fase = 'acechar'; c.hundido = 0;
    c.grieta = c.grieta && (cicQuitarGrieta(c), null);
    for(const z of c.zetas) z.visible = false;
    e.estado = null; e.invulnerable = false; e.ignoradoPorColoso = false;
    log('👁️ ¡El Cíclope ha despertado!');
  }
}

function cicQuitarGrieta(c){
  const g = c.grieta;
  if(!g) return;
  for(const m of g.capas.concat(g.losas)){
    c.mundo.remove(m);
    m.geometry.dispose();
    m.material.dispose();
  }
  c.grieta = null;
}

function cicCicloCombate(e, c, o, dt){
  const vivo = typeof npc !== 'undefined' && npc && !npc.dead;
  const lim = ARENA.mitad - CICLOPE_CFG.margenMuro;
  c.aviso.visible = false;

  if(vivo){
    const dx = npc.x - e.x, dz = npc.z - e.z, dist = Math.hypot(dx, dz) || 0.001;
    const lento = c.fase === 'golpe' && c.timer > CICLOPE_CFG.durGolpe * 0.36;
    e.rot = turn(e.rot, Math.atan2(dx, dz), Math.min(1, dt * (lento ? 1.1 : 2.8)));
    const alcance = CICLOPE_CFG.r + 36 + CICLOPE_CFG.rng;
    if(c.fase === 'acechar'){
      c.cd = Math.max(0, c.cd - dt);
      let dir = dist > alcance * 0.85 ? 1 : dist < 64 ? -1 : 0;
      e.x = clamp(e.x + dx / dist * CICLOPE_CFG.spd * dt * dir, -lim, lim);
      e.z = clamp(e.z + dz / dist * CICLOPE_CFG.spd * dt * dir, -lim, lim);
      if(c.cd <= 0 && dist <= alcance * 0.92) cicEmpezarAtaque(e, 0);
    }
  } else if(c.fase === 'golpe'){ c.fase = 'acechar'; }
  e.x = clamp(e.x, -lim, lim);
  e.z = clamp(e.z, -lim, lim);

  if(c.fase === 'golpe'){
    c.timer += dt;
    const p = c.timer / CICLOPE_CFG.durGolpe;
    const dist = Math.hypot(npc.x - e.x, npc.z - e.z);
    cicPoseAtaque(o, c.ataque, clamp(p, 0, 1), clamp(dist - 84, 0, 16));
    if(p < CICLOPE_CFG.momentoImpacto){
      const k = cicSuave(p / CICLOPE_CFG.momentoImpacto), l = ARENA.mitad - 50;
      c.aviso.visible = true;
      c.aviso.position.set(clamp(npc.x, -l, l), 1.1, clamp(npc.z, -l, l));
      c.aro.scale.setScalar(cicMix(48, 26, k));
      c.disco.scale.setScalar(cicMix(8, 26, k));
      c.aro.material.opacity = 0.3 + 0.6 * k;
      c.disco.material.opacity = 0.35 * k;
    }
    if(!c.impactado && p >= CICLOPE_CFG.momentoImpacto){
      c.impactado = true;
      c.golpear = true;                  // se resuelve tras aplicar la pose
    }
  } else if(!vivo){                      // celebra: garrote arriba y golpes al pecho
    const s = Math.sin(e.t * 7), alza = cicSuave(Math.sin(e.t * 1.6) * 2);
    o.aRx = cicMix(o.aRx, -2.8 + s * 0.2, alza); o.eR = cicMix(o.eR, -0.4, alza); o.wRx = cicMix(o.wRx, 3.3, alza);
    o.aLx = -0.9 + s * 0.25 * alza; o.eL = -1.8 - s * 0.35 * alza; o.aLz = 0.15;
    o.boca = 0.5 + 0.5 * alza; o.tX = -0.15 * alza; o.cX = -0.2 * alza; o.cy += Math.abs(s) * 2 * alza;
  }
}

// Marcha: el pie apoyado retrocede a la velocidad del cuerpo (no patina)
function cicCaminar(e, c, o, avance, giro, dt){
  const PASO = 24, APOYO = 0.6;
  const distancia = Math.abs(avance) > 0.0005 ? avance : Math.abs(giro) * 14;
  c.paso += distancia / (PASO / APOYO);
  const quiere = c.fase === 'acechar' && Math.abs(distancia) / Math.max(dt, 0.001) > 3 ? 1 : 0;
  c.andar += (quiere - c.andar) * Math.min(1, dt * 4);
  const w = c.andar;
  if(w < 0.01) return;
  const pie = fase => {
    const u = ((fase % 1) + 1) % 1;
    if(u < APOYO) return {z: PASO * (0.5 - u / APOYO), y: 6};
    const v = (u - APOYO) / (1 - APOYO);
    return {z: PASO * (cicSuave(v) - 0.5), y: 6 + Math.sin(v * Math.PI) * 11};
  };
  const R = pie(c.paso), L = pie(c.paso + 0.5);
  o.fRz = cicMix(o.fRz, R.z, w); o.fRy = cicMix(o.fRy, R.y, w);
  o.fLz = cicMix(o.fLz, L.z, w); o.fLy = cicMix(o.fLy, L.y, w);
  const s = Math.sin(c.paso * CIC_PI2);
  o.cy -= (2.6 - Math.abs(s) * 3) * w;         // cae el peso en cada pisada
  o.cadZ += s * 0.06 * w; o.cadY += s * 0.1 * w;
  o.tY -= s * 0.2 * w; o.tX += 0.1 * w; o.cY += s * 0.08 * w;
  o.aLx += s * 0.55 * w; o.eL -= Math.abs(s) * 0.25 * w;
  o.aRx += Math.abs(s) * 0.08 * w;

  // Pisada: polvo y temblor
  const tramo = Math.floor(c.paso * 2);
  if(tramo !== c.tramo){
    c.tramo = tramo;
    if(w > 0.5){
      const lado = tramo % 2 === 0 ? -14 : 14;
      const x = e.x + Math.cos(e.rot) * lado + Math.sin(e.rot) * 12, z = e.z - Math.sin(e.rot) * lado + Math.cos(e.rot) * 12;
      cicPolvo(c, x, 1, z, 7, 9, 4);
      shake = Math.max(shake, 0.14);
    }
  }
}

function cicCicloMuerte(e, c, o, dt){
  const antes = c.timer;
  c.timer += dt;
  const t = c.timer, M = CIC_MUERTE, ud = e.mesh.userData;
  const paso = cicTramo(t, 0.2, M.caida);
  e.x = cicMix(c.desdeX, c.hastaX, paso);
  e.z = cicMix(c.desdeZ, c.hastaZ, paso);
  cicPoseMuerte(o, t);
  const fx = Math.sin(e.rot), fz = Math.cos(e.rot), s = CICLOPE_CFG.escala;
  const en = k => [e.x + fx * k * s, e.z + fz * k * s];

  if(antes < M.impacto && t >= M.impacto){
    const [cx, cz] = en(-80), [hx, hz] = en(-128);
    cicQuitarGrieta(c);
    c.grieta = cicCrearGrieta(c.mundo, [[cx, cz, 11, 82], [hx, hz, 6, 44]], 1.15);
    for(const k of [-20, -65, -95, -128]){
      const [x, z] = en(k);
      cicEscombros(c, x, z, 24, 26, 62);
      cicPolvo(c, x, 3, z, 14, 30, 10);
    }
    ring(cx, cz, 105, 0xd6cbb6); ring(cx, cz, 70, 0x8d6b45); ring(hx, hz, 55, 0xfff1c0);
    shake = Math.max(shake, 1.1);
  }
  if(t >= M.desvanece && t < M.fuera){
    const k = cicTramo(t, M.desvanece, M.fuera);
    if(!c.fundiendo){
      c.fundiendo = true;
      for(const n in ud.mats){ ud.mats[n].transparent = true; ud.mats[n].needsUpdate = true; }
    }
    for(const n in ud.mats) ud.mats[n].opacity = 1 - k;
    if(k > 0.55) ud.cuerpo.traverse(m => { if(m.isMesh) m.castShadow = false; });
    c.hundido = -16 * k;
    c.reloj -= dt;
    if(c.reloj <= 0){                         // cenizas que ascienden
      c.reloj = 0.08;
      for(let i = 0; i < 3; i++){
        const [x, z] = en(rnd(-135, 0));
        cicSoltar(c.chispas, i ? 0xc9a773 : CICLOPE_CFG.colorOjo, x + rnd(-28, 28), rnd(8, 30), z + rnd(-28, 28),
          rnd(-6, 6), rnd(20, 48), rnd(-6, 6), rnd(1, 2.4), rnd(0.7, 1.4), 0);
      }
      const [x, z] = en(rnd(-130, -20));
      cicPolvo(c, x, 8, z, 1, 24, 6);
    }
  }
  if(t >= M.fuera) e.mesh.visible = false;
  const inicioFundido = M.fuera + CICLOPE_CFG.esperaGrieta;
  if(t > inicioFundido) cicOpacidadGrieta(c.grieta, 1 - cicTramo(t, inicioFundido, inicioFundido + M.fundeGrieta));
  return t >= inicioFundido + M.fundeGrieta + 0.05;   // ya se puede borrar todo
}

// ------------------------------ ENTIDAD -------------------------------
window.ENTIDADES.ciclope = {
  nombre: 'Cíclope',
  alias: ['ciclope', 'cíclope', 'gigante de un ojo', 'monstruo ciclope'],
  descripcion: 'gigante medieval de un ojo con falda de cuero y garrote de piedra; 110 DMG por segundo',
  tipo: 'unidad',
  movimientoPropio: true,
  hp: CICLOPE_CFG.hp,
  dmg: CICLOPE_CFG.dmg,
  rate: CICLOPE_CFG.rate,
  rng: CICLOPE_CFG.rng,
  spd: CICLOPE_CFG.spd,
  r: CICLOPE_CFG.r,
  spawnPadding: CICLOPE_CFG.spawnPadding,
  build: buildCiclopeModel,

  init(e){
    const p = cicPuntoAparicion();
    e.x = p.x; e.z = p.z;
    if(typeof npc !== 'undefined' && npc) e.rot = Math.atan2(npc.x - e.x, npc.z - e.z);
    e.cic = Object.assign(cicCrearMundo(), {
      fase: 'entrada', timer: 0, cd: 0, ataque: -1, impactado: false, golpear: false,
      paso: 0, andar: 0, tramo: 0, velSuave: 0, faldaA: 0, faldaV: 0, orejaA: 0, orejaV: 0,
      sacude: 0, sacudeV: 0, destello: 0, hpPrevio: e.hp, hundido: -66, reloj: 0, humo: 0,
      grieta: null, despierto: false, levantado: false, rugido: false, fundiendo: false,
      parpadeo: 2.5, furioso: false, pose: null
    });
    // Intocable mientras dura la entrada
    e.estado = 'emergiendo'; e.invulnerable = true; e.ignoradoPorColoso = true; e.busy = true;
    if(e.lab) e.lab.visible = false;
    const ud = e.mesh.userData;
    e.cic.pose = Object.assign(cicPoseBase(), CIC_DORMIDO);
    cicAplicar(e, ud, e.cic.pose, 0.016);
    ud.cuerpo.position.y = -66;
    e.mesh.position.set(e.x, 0, e.z);
    e.mesh.rotation.y = e.rot;
  },

  // El motor llama esto al llegar a 0 de vida: devolvemos true para animar la muerte
  onBeforeKill(e){
    const c = e.cic;
    if(!c) return false;
    if(c.fase === 'muerte') return true;
    c.fase = 'muerte'; c.timer = 0; c.reloj = 0; c.golpear = false;
    e.estado = 'muriendo'; e.invulnerable = true; e.ignoradoPorColoso = true;
    e.hp = 0; e.hpRespaldo = 0;               // evita que el motor le devuelva la vida
    c.desdeX = e.x; c.desdeZ = e.z;
    const s = cicSitioCaida(e.x, e.z, e.rot);
    c.hastaX = s.x; c.hastaZ = s.z;
    c.aviso.visible = false;
    boom(e.x, 90, e.z, 50, 0xff5252, 0.45);
    shake = Math.max(shake, 0.5);
    if(e.lab) e.lab.visible = false;
    return true;
  },

  update(e, dt){
    const c = e.cic, ud = e.mesh && e.mesh.userData;
    if(!c || !ud) return;
    dt = Math.min(dt, 0.05);
    e.busy = true;          // evita el ataque automático del motor (daño doble)
    const x0 = e.x, z0 = e.z, r0 = e.rot;
    const o = cicPoseBase();

    // Reposo vivo: respiración y miradas
    const resp = Math.sin(e.t * (c.furioso ? 4.2 : 2.1));
    o.cy += resp * 0.6; o.tX += resp * 0.022; o.aLz += resp * 0.025; o.aRz += resp * 0.02;
    o.cY = Math.sin(e.t * 0.7) * 0.22 + Math.sin(e.t * 1.9) * 0.05;
    o.boca += Math.max(0, Math.sin(e.t * 1.3)) * 0.1;

    let borrar = false;
    if(c.fase === 'entrada') cicCicloEntrada(e, c, o, dt);
    else if(c.fase === 'muerte') borrar = cicCicloMuerte(e, c, o, dt);
    else cicCicloCombate(e, c, o, dt);
    if(borrar){ dropEnt(e); return; }

    // Movimiento real de este fotograma
    const avance = (e.x - x0) * Math.sin(e.rot) + (e.z - z0) * Math.cos(e.rot);
    let giro = e.rot - r0;
    giro = Math.atan2(Math.sin(giro), Math.cos(giro));
    c.velSuave += (avance / Math.max(dt, 0.001) - c.velSuave) * Math.min(1, dt * 5);
    e.moving = Math.abs(avance) > 0.001;
    if(c.fase === 'acechar' || c.fase === 'golpe') cicCaminar(e, c, o, avance, giro, dt);

    // Daño recibido: sacudida con resorte y destello
    if(e.hp < c.hpPrevio - 0.01 && c.fase !== 'muerte'){ c.sacudeV += 5; c.destello = 1; c.orejaV += 6; }
    c.hpPrevio = e.hp;
    c.sacudeV += (-c.sacude * 130 - c.sacudeV * 11) * dt;
    c.sacude += c.sacudeV * dt;
    o.tX -= c.sacude * 0.75; o.cX -= c.sacude * 0.9; o.tZ += c.sacude * 0.3;
    c.destello = Math.max(0, c.destello - dt * 5);
    ud.mats.mate.emissive.setRGB(c.destello * 0.6, c.destello * 0.12, c.destello * 0.05);

    // Furia (solo visual): ojo rojo y bufidos de vapor
    if(!c.furioso && c.fase !== 'muerte' && e.hp < e.max * CICLOPE_CFG.furiaPct){
      c.furioso = true;
      ud.mats.ojo.color.setHex(CICLOPE_CFG.colorFuria);
      ud.mats.ojo.emissive.setHex(CICLOPE_CFG.colorFuria);
      ring(e.x, e.z, 70, CICLOPE_CFG.colorFuria);
    }
    ud.mats.ojo.emissiveIntensity = 0.85 + Math.sin(e.t * (c.furioso ? 11 : 3)) * 0.25;

    // Parpadeo y mirada hacia el Coloso
    if(c.fase === 'acechar' || c.fase === 'golpe'){
      c.parpadeo -= dt;
      if(c.parpadeo < 0.18) o.ojo = Math.abs(c.parpadeo - 0.09) / 0.09;
      if(c.parpadeo <= 0) c.parpadeo = rnd(2, 5);
    }

    // Suavizado entre poses (sin saltos al cambiar de estado)
    const k = 1 - Math.exp(-dt * (c.fase === 'acechar' ? 12 : 26));
    for(const n in o) c.pose[n] += (o[n] - c.pose[n]) * k;
    cicAplicar(e, ud, c.pose, dt);
    ud.mirada.rotation.set(Math.sin(e.t * 0.9) * 0.05, clamp(-c.pose.cY * 0.5, -0.2, 0.2), 0);
    ud.cuerpo.position.set(c.fase === 'entrada' && c.hundido < -1 && c.hundido > -65 ? Math.sin(e.t * 55) * 1.3 : 0, c.hundido, 0);

    e.mesh.position.set(e.x, 0, e.z);
    e.mesh.rotation.y = e.rot;
    e.mesh.updateMatrixWorld(true);

    if(c.golpear){ c.golpear = false; cicImpacto(e, ud); }
    // Siguiente ataque: conserva el sobrante para pegar exactamente cada 'rate'
    if(c.fase === 'golpe' && c.timer >= CICLOPE_CFG.rate){
      c.fase = 'acechar'; c.cd = 0;
      if(typeof npc !== 'undefined' && npc && !npc.dead &&
         Math.hypot(npc.x - e.x, npc.z - e.z) <= (CICLOPE_CFG.r + 36 + CICLOPE_CFG.rng) * 0.92)
        cicEmpezarAtaque(e, c.timer - CICLOPE_CFG.rate);
    }
    cicEstela(c, ud, c.fase === 'golpe' && c.ataque < 2 && c.timer > 0.34 && c.timer < 0.68);

    // Vapor de furia por la nariz
    if(c.furioso && c.fase !== 'muerte'){
      c.humo -= dt;
      if(c.humo <= 0){
        c.humo = 0.7;
        _cicV.set(0, 5, 24).applyMatrix4(ud.cabeza.matrixWorld);
        for(const lado of [-1, 1]) cicSoltar(c.polvo, 0xf2f2f2, _cicV.x, _cicV.y, _cicV.z,
          Math.sin(e.rot) * 26 + Math.cos(e.rot) * lado * 12, 6, Math.cos(e.rot) * 26 - Math.sin(e.rot) * lado * 12, 2.2, 0.55, 0, 1.8);
      }
    }
    cicRevelarGrieta(c.grieta, dt);
    cicMoverEnjambre(c.rocas, dt);
    cicMoverEnjambre(c.polvo, dt);
    cicMoverEnjambre(c.chispas, dt);
  },

  onDestroy(e){
    if(e.cic){
      scene.remove(e.cic.mundo);
      cicLiberar(e.cic.mundo);
      e.cic.zetas.length = 0;
      e.cic.muestras.length = 0;
      e.cic = null;
    }
    if(e.mesh) cicLiberar(e.mesh);
    if(e.lab && e.lab.material) e.lab.material.dispose();
  },

  info(e){
    const c = e.cic;
    if(!c) return 'cíclope';
    if(c.fase === 'entrada') return 'despertando';
    if(c.fase === 'muerte') return 'cayendo';
    if(c.fase === 'golpe') return ['descargando un mazazo', 'barriendo con el garrote', 'dando un pisotón'][c.ataque];
    return e.moving ? 'avanzando con garrote' : 'acechando al Coloso';
  }
};
