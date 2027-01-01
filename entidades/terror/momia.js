// =====================================================================
//  ENTIDAD: MOMIA (35 u) — llega dentro de un tornado de arena (5 s),
//  se arma con la arena y camina. Al morir se deshace en arena con
//  gravedad y el viento se la lleva. Compatible con Three.js r128.
// =====================================================================
window.ENTIDADES = window.ENTIDADES || {};

// ---------- AJUSTES (solo visuales) ----------
const MO_PASEO = 4, MO_TOTAL = 5;          // segundos: tornado / animación completa
const MO_DIST = 90;                        // distancia al Coloso al salir del tornado
const MO_GRANOS = 1800;                     // granos al morir (1 solo dibujo, ligero)
const MO_T_ALTO = 100;                     // altura del tornado
const MO_T_ANCHO = 22;                     // radio superior del tornado
const MO_T_GIRO = 3.2;                     // velocidad de giro del embudo
const MO_T_VEL = 85;                       // velocidad a la que recorre el mapa
const MO_T_GRANOS = 1100;                  // partículas del tornado
const MO_AURA = 130;                       // arena que flota alrededor de la momia
const MO_PASO = 7.5;                       // ritmo de la caminata
const MO_ZANCADA = 0.6;                    // apertura de las piernas
const MO_ENCORVE = 0.22;                   // inclinación del torso
const MO_ANTICIPO = 0.45;                  // s de preparación antes de cada golpe
const MO_OJOS = 0xffb21e;                  // color de ojos y escarabajo
const MO_LATIGO = true;                    // venda que azota al Coloso al golpear
const MO_POLVO = true;                     // polvo al pisar

const MO_VENDAS = [0xd8c295, 0xc4a973, 0xb2925f, 0xe3d2ab];
const MO_ORO = 0xe0a92e, MO_AZUL = 0x1f5f9e, MO_TURQ = 0x2fb7a8, MO_PIEL = 0x8a8058, MO_OSCURO = 0x1b120b;
const MO_C = {};
const moG = (k, f) => MO_C[k] || (MO_C[k] = f());
const moMat = () => moG('mat', () => new THREE.MeshStandardMaterial({vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0.05, side: THREE.DoubleSide}));
const moS = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

// Las piezas se describen sueltas y luego moFundir() las une por hueso (pocos dibujos)
function moMalla(padre, geo, col, x, y, z){
  const m = new THREE.Mesh(geo); m.userData.col = col;
  m.position.set(x, y, z); padre.add(m); return m;
}
const moNodo = (padre, x, y, z) => { const n = new THREE.Group(); n.position.set(x, y, z); padre.add(n); return n; };
const moBola = () => moG('bola', () => new THREE.IcosahedronGeometry(1, 1));
const moCaja = (p, col, x, y, z, a, b, c) => moMalla(p, moG(`b${a}_${b}_${c}`, () => new THREE.BoxGeometry(a, b, c)), col, x, y, z);
const moCil = (p, col, x, y, z, r1, r2, h, n = 10, abierto = true) =>
  moMalla(p, moG(`y${r1}_${r2}_${h}_${n}_${abierto}`, () => new THREE.CylinderGeometry(r1, r2, h, n, 1, abierto)), col, x, y, z);
function moElipse(p, col, x, y, z, sx, sy, sz){ const m = moMalla(p, moBola(), col, x, y, z); m.scale.set(sx, sy, sz); return m; }

function moUnir(mallas){
  const pos = [], nor = [], col = [], c = new THREE.Color();
  mallas.forEach(m => {
    m.updateMatrix();
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    g.applyMatrix4(m.matrix);
    const p = g.attributes.position, n = g.attributes.normal;
    c.set(m.userData.col);
    for(let i = 0; i < p.count; i++){
      pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); col.push(c.r, c.g, c.b);
    }
    g.dispose();
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return geo;
}
function moFundir(root){
  const nodos = [];
  root.traverse(o => { if(!o.isMesh) nodos.push(o); });
  nodos.forEach((n, i) => {                      // misma forma en cada invocación: se cachea
    const hijos = n.children.filter(h => h.isMesh && !h.userData.solo);
    if(!hijos.length) return;
    const m = new THREE.Mesh(moG('f' + i, () => moUnir(hijos)), moMat());
    m.castShadow = true; hijos.forEach(h => n.remove(h)); n.add(m);
  });
}

// miembro vendado: núcleo oscuro + vueltas de venda cruzadas e irregulares
function moVendado(p, largo, radio, y0, vueltas, ancho = 1){
  moCil(p, 0x6e5636, 0, y0 - largo / 2, 0, radio * 0.9, radio * 0.75, largo, 8, false).scale.x = ancho;
  const alto = +(largo / vueltas * 0.88).toFixed(2);
  for(let i = 0; i < vueltas; i++){
    const r = +(radio * (1.06 - 0.22 * i / vueltas)).toFixed(2);
    const v = moCil(p, MO_VENDAS[(i * 3 + vueltas) % 4], 0, y0 - (i + 0.5) * largo / vueltas, 0, r, r * 0.97, alto, 9);
    v.rotation.set((i % 3 - 1) * 0.13, i * 0.7, (i % 2 ? 1 : -1) * 0.13); v.scale.x = ancho;
  }
}
// tira suelta que cuelga y ondea (más fina hacia la punta)
function moTira(p, x, y, z, n, col){
  const cadena = []; let padre = moNodo(p, x, y, z);
  for(let i = 0; i < n; i++){
    moCaja(padre, col || MO_VENDAS[i % 4], 0, -1.1, 0, 1, 2.3, 0.18).scale.x = 1 - i * 0.14;
    cadena.push(padre); padre = moNodo(padre, 0, -2.1, 0);
  }
  return cadena;
}

function moBuild(){
  const root = new THREE.Group(), cuerpo = moNodo(root, 0, 0, 0), tiras = [], piernas = [], brazos = [], ojos = [];
  const cadera = moNodo(cuerpo, 0, 15, 0);
  moElipse(cadera, 0xb2925f, 0, 0, 0, 4, 2.6, 2.8);
  moCil(cadera, MO_ORO, 0, 0.8, 0, 4.3, 4.4, 1.3, 12).scale.z = 0.72;              // cinturón
  moElipse(cadera, MO_TURQ, 0, 0.8, 3.2, 0.9, 0.9, 0.5);
  for(let i = 0; i < 4; i++)                                                      // faldellín
    moCaja(cadera, i % 2 ? MO_ORO : MO_AZUL, 0, -0.8 - i * 1.5, 3.1 + i * 0.12, 3.2 - i * 0.2, 1.5, 0.3);

  const torso = moNodo(cadera, 0, 0, 0);
  moVendado(torso, 12, 4.3, 12, 9, 1.18);
  moElipse(torso, 0xc4a973, 0, 11.3, 0, 6, 2.6, 3.4);
  for(const s of [-1, 1]) moCaja(torso, MO_VENDAS[3], 0, 7, 3.9, 1.1, 10, 0.3).rotation.z = s * 0.55;  // vendas en X
  moCil(torso, MO_ORO, 0, 12.3, 0.2, 2.7, 5.6, 1.6, 14).scale.z = 0.72;            // collar ancho
  moCil(torso, MO_AZUL, 0, 11.4, 0.2, 5.6, 6.2, 0.6, 14).scale.z = 0.72;
  for(let i = -3; i <= 3; i++) moElipse(torso, i % 2 ? MO_TURQ : MO_ORO, i * 1.4, 10.6, 4.4 - i * i * 0.14, 0.45, 0.7, 0.35);
  moElipse(torso, MO_OJOS, 0, 8.4, 4.5, 0.9, 1.2, 0.5);
  for(const s of [-1, 1]) moCaja(torso, MO_ORO, s * 1.5, 8.8, 4.4, 1.8, 0.5, 0.25).rotation.z = s * 0.35;

  const cabeza = moNodo(torso, 0, 13, 0.4);
  moElipse(cabeza, MO_PIEL, 0, 3.4, 0, 3, 3.5, 3);
  for(let i = 0; i < 8; i++){
    if(i === 3 || i === 4) continue;                                              // franja de los ojos
    const y = 0.8 + i * 0.75, r = +(3.35 * Math.sqrt(Math.max(0.15, 1 - Math.pow((y - 3.4) / 3.9, 2)))).toFixed(2);
    moCil(cabeza, MO_VENDAS[i % 4], 0, y, 0, r, r, 0.72, 11).rotation.set(i % 2 ? 0.09 : -0.07, i, (i % 3 - 1) * 0.08);
  }
  moElipse(cabeza, MO_OSCURO, 0, 3.6, 2.2, 2.6, 0.9, 1.1);                          // cuencas
  moCaja(cabeza, MO_VENDAS[1], 0.2, 4.6, 2.9, 5, 0.6, 0.8).rotation.z = 0.08;       // ceño
  moCaja(cabeza, MO_PIEL, 0, 2.5, 3, 0.7, 1, 0.5);                                  // nariz
  const mandibula = moNodo(cabeza, 0, 1.6, 0.6);
  moElipse(mandibula, MO_PIEL, 0, -0.5, 1.4, 1.8, 0.8, 1.4);
  moCaja(mandibula, MO_OSCURO, 0, 0.15, 2.65, 2.2, 0.45, 0.2);
  for(let i = -2; i <= 2; i++) moCaja(mandibula, 0xe8dcb0, i * 0.42, 0.18, 2.8, 0.25, 0.4, 0.15);
  moCil(cabeza, MO_ORO, 0, 5.2, 0, 2.9, 3.15, 0.7, 14);                             // diadema
  moElipse(cabeza, MO_AZUL, 0, 5.5, -0.2, 2.85, 1.5, 2.85);                        // tocado superior
  moCaja(cabeza, MO_ORO, 0, 6.9, -0.2, 0.6, 0.25, 4.2);
  moElipse(cabeza, MO_ORO, 0, 5.7, 3, 0.5, 1.1, 0.4);                               // cobra
  moElipse(cabeza, 0xc0392b, 0, 6.2, 3.35, 0.25, 0.25, 0.2);
  for(const s of [-1, 1]) for(let i = 0; i < 5; i++)                                // paños del nemes
    moCaja(cabeza, i % 2 ? MO_ORO : MO_AZUL, s * (3.15 + i * 0.25), 4.5 - i * 1.05, 0.2 + i * 0.12, 0.6, 1.05, 2.8 - i * 0.2).rotation.z = s * 0.18;
  for(const s of [-1, 1]){
    const ojo = new THREE.Mesh(moBola(), moG('ojo', () => new THREE.MeshBasicMaterial({color: MO_OJOS})));
    ojo.userData.solo = true; ojo.position.set(s * 1.15, 3.6, 3.25); cabeza.add(ojo);
    ojos.push({m: ojo, t: s < 0 ? 0.58 : 0.46});                                  // un ojo más grande
  }

  for(const s of [-1, 1]){
    const muslo = moNodo(cadera, s * 2.2, -0.5, 0); moVendado(muslo, 7, 2.1, 0, 5);
    const rodilla = moNodo(muslo, 0, -7, 0); moVendado(rodilla, 6.5, 1.75, 0, 5);
    moElipse(rodilla, 0x9c7c4c, 0, -0.1, 0.8, 1.4, 1.2, 1.2);
    moElipse(rodilla, 0xb2925f, 0, -6.6, 1, 2.1, 1.1, 3);
    moCil(rodilla, MO_ORO, 0, -5, 0, 1.65, 1.65, 0.6);
    piernas.push({muslo, rodilla});

    const hombro = moNodo(torso, s * 6, 11, 0);
    moElipse(hombro, 0xd8c295, 0, 0, 0, 2.2, 2.1, 2.2); moVendado(hombro, 6.5, 1.65, 0, 5);
    moCil(hombro, MO_ORO, 0, -3.4, 0, 1.85, 1.8, 1);
    const codo = moNodo(hombro, 0, -6.5, 0); moVendado(codo, 6, 1.45, 0, 5);
    moCil(codo, MO_ORO, 0, -5.2, 0, 1.4, 1.5, 1.2); moCil(codo, MO_TURQ, 0, -5.2, 0, 1.55, 1.6, 0.35);
    const mano = moNodo(codo, 0, -6.3, 0);
    moElipse(mano, MO_PIEL, 0, -0.5, 0, 1.3, 1.4, 0.9);
    for(let i = -1; i <= 1; i++){
      moElipse(mano, MO_PIEL, i * 0.75, -2, 0.35, 0.32, 1.1, 0.32).rotation.x = -0.35;
      moElipse(mano, MO_OSCURO, i * 0.75, -2.95, 0.75, 0.18, 0.5, 0.18).rotation.x = -0.6;
    }
    moElipse(mano, MO_PIEL, -s * 1.3, -1, 0.5, 0.32, 0.9, 0.32).rotation.z = -s * 0.5;
    tiras.push(moTira(codo, s * 1.5, -3, 0, s < 0 ? 4 : 2));
    brazos.push({hombro, codo, mano});
  }
  tiras.push(moTira(torso, -3, 3, 3.9, 3), moTira(cadera, 2.5, -1, -2.8, 4),
             moTira(cabeza, 2.6, 2.5, -2.2, 3), moTira(torso, 1, 10, -3.8, 5));
  moFundir(root);
  root.userData = {h: 35, cuerpo, cadera, torso, cabeza, mandibula, ojos, tiras, piernas, brazos,
    piezas: [cabeza, torso, ...brazos.map(b => b.hombro), ...piernas.map(p => p.muslo)]};
  return root;
}

// ---------- Efectos de golpe y pisada (cada uno libera su propia memoria) ----------
function moPolvo(x, z, n, radio, vida){
  const s = moPuntos(n, 2.8), d = [];
  for(let i = 0; i < n; i++) d.push({a: rnd(0, 6.28), r: rnd(0.4, 1), y: rnd(1, 5)});
  addFx(s.p, vida, (o, p) => {
    d.forEach((q, i) => s.pos.set([x + Math.cos(q.a) * q.r * radio * p, 0.6 + Math.sin(p * Math.PI) * q.y, z + Math.sin(q.a) * q.r * radio * p], i * 3));
    s.geo.attributes.position.needsUpdate = true; s.mat.opacity = 1 - p;
  });
}
function moLatigo(a, b){
  const N = 14, g = new THREE.Group(), geo = new THREE.BoxGeometry(1.3, 0.35, 1);
  const mat = new THREE.MeshBasicMaterial({color: MO_VENDAS[3], transparent: true});
  const trozos = [], dir = b.clone().sub(a), lado = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
  for(let i = 0; i < N; i++){ const m = new THREE.Mesh(geo, mat); g.add(m); trozos.push(m); }
  moPolvo(b.x, b.z, 20, 10, 0.5);
  const punto = (u, onda) => a.clone().addScaledVector(dir, u).addScaledVector(lado, Math.sin(u * 9) * onda * Math.sin(u * Math.PI));
  addFx(g, 0.35, (o, p) => {
    const largo = Math.min(1, 0.35 + p * 4), onda = 5 * (1 - p);
    trozos.forEach((m, i) => {
      const p0 = punto(i / N * largo, onda), p1 = punto((i + 1) / N * largo, onda);
      m.position.copy(p0).lerp(p1, 0.5); m.lookAt(p1); m.scale.z = p0.distanceTo(p1) * 1.1;
    });
    mat.opacity = 1 - moS((p - 0.5) / 0.5);
  });
}

// ---------- Granos de arena ----------
// textura redonda y suave, para que los granos no se vean como cuadros
const moGrano = () => moG('grano', () => {
  const N = 32, d = new Uint8Array(N * N * 4);
  for(let y = 0; y < N; y++) for(let x = 0; x < N; x++){
    const r = Math.hypot(x - 15.5, y - 15.5) / 15.5;
    d.set([255, 255, 255, Math.round(255 * moS((1 - r) / 0.45))], (y * N + x) * 4);
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.needsUpdate = true; return t;
});
function moPuntos(n, tam){
  const geo = new THREE.BufferGeometry(), pos = new Float32Array(n * 3), col = new Float32Array(n * 3), c = new THREE.Color();
  for(let i = 0; i < n; i++){ c.set(MO_VENDAS[i % 4]); col.set([c.r, c.g, c.b], i * 3); }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({size: tam, map: moGrano(), vertexColors: true, transparent: true, alphaTest: 0.02, depthWrite: false});
  const p = new THREE.Points(geo, mat);
  p.frustumCulled = false;
  return {p, pos, geo, mat};
}

// arena en remolino lento alrededor del cuerpo
function moAura(){
  const s = moPuntos(MO_AURA, 1.9), d = [];
  for(let i = 0; i < MO_AURA; i++) d.push({a: rnd(0, 6.28), r: rnd(5, 13), h: rnd(0, 34), v: rnd(2, 6), w: rnd(0.5, 1.5)});
  s.d = d; s.mat.opacity = 0; return s;
}
function moMoverAura(s, t, op){
  s.d.forEach((q, i) => {
    const u = ((q.h + t * q.v) % 34) / 34, a = q.a + t * q.w, r = q.r * Math.sin(u * Math.PI);   // nace y muere junto al cuerpo
    s.pos.set([Math.cos(a) * (3 + r), u * 34, Math.sin(a) * (3 + r)], i * 3);
  });
  s.geo.attributes.position.needsUpdate = true; s.mat.opacity = op;
}

// ---------- Tornado: un embudo continuo que se curva, más arena en espiral ----------
const moRadio = u => 3 + (MO_T_ANCHO - 3) * Math.pow(u, 1.6);
const moEje = (u, t) => [(Math.sin(t * 1.4 + u * 3.2) * 7 + Math.sin(t * 0.7 + u * 5) * 2) * u, Math.cos(t * 1.1 + u * 2.6) * 6 * u];
function moEmbudo(escala, fase, opacidad){
  const geo = new THREE.CylinderGeometry(1, 1, 1, 28, 30, true), base = geo.attributes.position.array.slice();
  const col = [], c = new THREE.Color(), claro = new THREE.Color(0xe8d3a0), oscuro = new THREE.Color(0xa8854f);
  for(let i = 0; i < base.length; i += 3){
    const a = Math.atan2(base[i + 2], base[i]), u = base[i + 1] + 0.5;
    c.copy(oscuro).lerp(claro, 0.5 + 0.5 * Math.sin(a * 3 + u * 17 + fase)); col.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const mat = new THREE.MeshBasicMaterial({vertexColors: true, transparent: true, opacity: opacidad, depthWrite: false, side: THREE.DoubleSide});
  const m = new THREE.Mesh(geo, mat); m.frustumCulled = false;
  return {m, geo, mat, base, escala, fase, opacidad};
}
function moTornado(){
  const g = new THREE.Group(), granos = moPuntos(MO_T_GRANOS, 2.8), capas = [moEmbudo(1, 0, 0.42), moEmbudo(0.6, 2, 0.6)];
  capas.forEach(c => g.add(c.m)); g.add(granos.p);
  const datos = [];
  for(let i = 0; i < MO_T_GRANOS; i++){
    const suelo = i < MO_T_GRANOS * 0.22;            // parte de la arena barre el piso
    datos.push({suelo, a: rnd(0, 6.28), h: rnd(0, 1), v: rnd(0.08, 0.2), w: rnd(2.5, 5), o: rnd(0.9, 1.35), r: rnd(5, 24)});
  }
  return {g, capas, granos, datos};
}
function moGirar(t, tiempo, fuerza){
  const alto = 0.3 + 0.7 * fuerza;
  t.capas.forEach(c => {
    const p = c.geo.attributes.position, giro = tiempo * MO_T_GIRO * (c.escala < 1 ? 1.4 : 1);
    for(let i = 0; i < p.count; i++){
      const u = c.base[i * 3 + 1] + 0.5, a0 = Math.atan2(c.base[i * 3 + 2], c.base[i * 3]), a = a0 + giro;
      const r = moRadio(u) * c.escala * fuerza * (1 + 0.08 * Math.sin(a0 * 3 + u * 12 - tiempo * 4 + c.fase));
      const [x, z] = moEje(u, tiempo);
      p.setXYZ(i, x + Math.cos(a) * r, u * MO_T_ALTO * alto, z + Math.sin(a) * r);
    }
    p.needsUpdate = true; c.mat.opacity = c.opacidad * fuerza;
  });
  t.datos.forEach((q, i) => {
    const a = q.a + tiempo * q.w;                    // velocidad fija por grano: sin tirones
    if(q.suelo){
      const u = (q.h + tiempo * q.v * 3) % 1, r = (q.r * (1 - u) + 4) * fuerza;
      t.granos.pos.set([Math.cos(a) * r, 0.8 + u * u * 9, Math.sin(a) * r], i * 3);
    } else {
      const u = (q.h + tiempo * q.v) % 1, r = moRadio(u) * q.o * fuerza, [x, z] = moEje(u, tiempo);
      t.granos.pos.set([x + Math.cos(a) * r, u * MO_T_ALTO * alto, z + Math.sin(a) * r], i * 3);
    }
  });
  t.granos.geo.attributes.position.needsUpdate = true; t.granos.mat.opacity = fuerza;
}
function moSoltarTornado(t){
  t.capas.forEach(c => { c.geo.dispose(); c.mat.dispose(); });
  t.granos.geo.dispose(); t.granos.mat.dispose();
}

// ---------- Muerte: se derrumba en arena y se la lleva el viento ----------
function moArena(e){
  const ud = e.mesh.userData, VIDA = 5, mallas = [], v3 = new THREE.Vector3();
  e.mesh.updateMatrixWorld(true);
  ud.cuerpo.traverse(o => { if(o.isMesh) mallas.push(o); });
  const s = moPuntos(MO_GRANOS, 2.4), g = [];
  moPolvo(e.x, e.z, 160, 45, 1.8);
  for(let i = 0; i < MO_GRANOS; i++){          // los granos nacen sobre el cuerpo
    const m = mallas[i % mallas.length], a = m.geometry.attributes.position, j = Math.floor(rnd(0, a.count - 0.01));
    v3.set(a.getX(j), a.getY(j), a.getZ(j)).applyMatrix4(m.matrixWorld);
    g.push({x: v3.x, y: v3.y, z: v3.z, vx: rnd(-7, 7), vy: rnd(-3, 9), vz: rnd(-7, 7), cae: (1 - v3.y / 38) * 0.35 + rnd(0, 0.25), viento: rnd(0.4, 1.4)});
  }
  const rumbo = rnd(0, 6.28), wx = Math.cos(rumbo) * 55, wz = Math.sin(rumbo) * 55;
  let antes = 0, libre = false;
  addFx(s.p, VIDA, (o, p) => {
    const t = p * VIDA, dt = Math.min(0.05, t - antes); antes = t;
    g.forEach((q, i) => {
      if(t > q.cae){
        q.vy -= 70 * dt;
        if(t > 2.2 + q.viento * 0.4){                // ráfaga
          q.vx += wx * q.viento * dt; q.vz += wz * q.viento * dt; q.vy += (95 + Math.sin(t * 5 + i) * 25) * q.viento * dt;
        }
        q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
        if(q.y < 0.6){ q.y = 0.6; q.vy = 0; const roce = Math.exp(-5 * dt); q.vx *= roce; q.vz *= roce; }
        q.x = clamp(q.x, -A + 2, A - 2); q.z = clamp(q.z, -A + 2, A - 2);
      }
      s.pos.set([q.x, q.y, q.z], i * 3);
    });
    s.geo.attributes.position.needsUpdate = true;
    s.mat.opacity = 1 - moS((p - 0.65) / 0.33);
    if(p > 0.985 && !libre){ libre = true; o.visible = false; s.geo.dispose(); s.mat.dispose(); }
  });
}

window.ENTIDADES.momia = {
  nombre: 'Momia',
  alias: ['momia', 'momias', 'mummy', 'faraón', 'faraon'],
  descripcion: 'llega en un tornado de arena',
  tipo: 'unidad', count: 1, spawnPadding: 40,
  hp: 2000, dmg: 95, rate: 1, rng: 8, spd: 40, r: 11,
  build: moBuild,

  init(e){
    e.estado = 'asomando'; e.te = 0; e.spd = 0; e.paso = 0; e.golpes = 0; e.pisada = 0;
    e.meta = {x: rnd(-135, 135), z: rnd(-135, 135)}; e.fin = null;
    e.mesh.userData.cuerpo.visible = false;
    e.torn = moTornado(); e.mesh.add(e.torn.g);
    e.aura = moAura(); e.mesh.add(e.aura.p);
    e.vx = 0; e.vz = 0;
    e.mesh.userData.ojos.forEach(o => o.m.scale.setScalar(0.01));
  },

  onDestroy(e){
    if(e.torn){ moSoltarTornado(e.torn); e.torn = null; }
    if(e.aura){ e.aura.geo.dispose(); e.aura.mat.dispose(); e.aura = null; }
    if(e.hp <= 0) moArena(e);
  },

  update(e, dt){
    dt = Math.min(dt, 0.05);
    const ud = e.mesh.userData;
    let k = Math.min(1, dt * 10);
    const ir = (o, eje, v) => { o.rotation[eje] += (v - o.rotation[eje]) * k; };
    ud.tiras.forEach((c, j) => c.forEach((n, i) => {
      n.rotation.x = Math.sin(e.t * 3 + j - i * 0.8) * 0.22 + (e.moving ? 0.25 : 0);
      n.rotation.z = Math.sin(e.t * 2.2 + j * 2 - i) * 0.15;
    }));
    const brillo = 1 + Math.sin(e.t * 5) * 0.12;
    const ojos = f => ud.ojos.forEach(o => o.m.scale.set(o.t * brillo * f, 0.36 * brillo * f, 0.25));

    if(e.estado === 'asomando'){
      e.spd = 0; e.busy = true; e.te += dt;
      if(e.te < MO_PASEO){
        if(!e.fin && e.te > MO_PASEO - 1.3){         // elige dónde parar, a distancia media
          const a = Math.atan2(e.z - npc.z, e.x - npc.x);
          for(let i = 0; i < 12 && !e.fin; i++){
            const b = a + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.52;
            const x = npc.x + Math.cos(b) * MO_DIST, z = npc.z + Math.sin(b) * MO_DIST;
            if(Math.abs(x) < 145 && Math.abs(z) < 145) e.fin = {x, z};
          }
          e.fin = e.fin || {x: 0, z: 0}; e.ini = {x: e.x, z: e.z};
        }
        if(e.fin){                                   // curva de frenado que conserva la inercia
          const u = clamp((e.te - (MO_PASEO - 1.3)) / 1.3, 0, 1), u2 = u * u, u3 = u2 * u;
          const a = 2 * u3 - 3 * u2 + 1, b = (u3 - 2 * u2 + u) * 1.3, c = 3 * u2 - 2 * u3;
          e.x = clamp(a * e.ini.x + b * e.vx + c * e.fin.x, -145, 145);
          e.z = clamp(a * e.ini.z + b * e.vz + c * e.fin.z, -145, 145);
        } else {
          let dx = e.meta.x - e.x, dz = e.meta.z - e.z, d = Math.hypot(dx, dz);
          if(d < 30){ e.meta = {x: rnd(-110, 110), z: rnd(-110, 110)}; dx = e.meta.x - e.x; dz = e.meta.z - e.z; d = Math.hypot(dx, dz) || 1; }
          const giro = Math.min(1, dt * 2.2);        // cambia de rumbo poco a poco
          e.vx += (dx / d * MO_T_VEL - e.vx) * giro; e.vz += (dz / d * MO_T_VEL - e.vz) * giro;
          e.x = clamp(e.x + e.vx * dt, -145, 145); e.z = clamp(e.z + e.vz * dt, -145, 145);
        }
      }
      e.rot = Math.atan2(npc.x - e.x, npc.z - e.z);
      const fuerza = moS(e.te / 0.9) * (1 - moS((e.te - 3.9) / 1.1));
      if(e.torn) moGirar(e.torn, e.te, Math.max(0.01, fuerza));
      if(e.aura) moMoverAura(e.aura, e.te, moS((e.te - 3.3) / 1));
      // la arena forma el cuerpo: cada parte llega girando, una tras otra
      const p = moS((e.te - 3.3) / 1.3);
      ud.cuerpo.visible = e.te > 3.3;
      ud.cuerpo.rotation.y = (1 - p) * 14;
      ud.cuerpo.scale.set(0.2 + p * 0.8, 0.5 + p * 0.5, 0.2 + p * 0.8);
      ud.piezas.forEach((n, i) => {
        if(!n.base) n.base = n.position.clone();
        const q = moS((e.te - 3.3 - (ud.piezas.length - 1 - i) * 0.07) / 0.9);
        const a = i * 1.05 + (1 - q) * 9, r = (1 - q) * 13;
        n.position.set(n.base.x + Math.cos(a) * r, n.base.y + Math.sin(a * 2) * r * 0.4, n.base.z + Math.sin(a) * r);
      });
      // despertar: encogida -> abre brazos y ruge mientras se encienden los ojos
      const rugido = moS((e.te - 4.5) / 0.35);
      ud.torso.rotation.x = 0.7 - rugido * 0.9;
      ud.cabeza.rotation.x = 0.5 - rugido * 0.9;
      ud.mandibula.rotation.x = rugido * 0.65;
      ud.brazos.forEach((b, i) => {
        b.hombro.rotation.x = -rugido * 0.5; b.hombro.rotation.z = (i ? 1 : -1) * rugido * 1.25;
        b.codo.rotation.x = -rugido * 0.9;
      });
      ojos(moS((e.te - 4.4) / 0.3) * (1 + rugido * 0.5));
      if(e.te >= MO_TOTAL){
        e.estado = 'normal'; e.spd = this.spd; e.cd = 0.4;
        ud.cuerpo.rotation.y = 0; ud.cuerpo.scale.set(1, 1, 1);
        ud.piezas.forEach(n => n.position.copy(n.base));
        this.onDestroy({torn: e.torn, hp: 1}); e.mesh.remove(e.torn.g); e.torn = null;
        ring(e.x, e.z, 40, 0xd8c295); moPolvo(e.x, e.z, 180, 42, 1.3);
      }
      return;
    }

    e.spd = this.spd;
    if(e.aura) moMoverAura(e.aura, e.te + e.t, 0.85);
    // mismo alcance y mismo momento de daño que usa game.js (solo para sincronizar)
    const dist = Math.hypot(npc.x - e.x, npc.z - e.z);
    const enRango = !npc.dead && !e.moving && dist <= e.r + 36 + e.rng;
    const impacto = !npc.dead && dist <= e.r + 36 + e.rng && e.cd <= 0;
    if(impacto) e.golpes++;
    const tipo = (impacto ? e.golpes - 1 : e.golpes) % 3;     // 0 mazazo, 1 zarpazo, 2 agarrón
    const desde = impacto ? 0 : e.rate - e.cd;                // segundos desde el último golpe
    const recup = e.golpes && enRango ? 1 - moS((desde - 0.08) / 0.4) : 0;
    const prep = enRango && e.cd > 0.12 ? moS((MO_ANTICIPO - e.cd) / (MO_ANTICIPO - 0.12)) : 0;
    // el brazo baja justo antes del daño para que el impacto coincida
    const golpe = impacto ? 1 : (enRango && e.cd <= 0.12 ? moS(1 - e.cd / 0.12) : recup);
    // tipo del golpe que se está preparando o recuperando
    const t3 = (recup > 0 && !prep) ? (e.golpes - 1) % 3 : tipo;
    if(golpe > 0.05 || prep > 0) k = Math.min(1, dt * 22);

    const andar = e.moving ? 1 : 0;
    if(andar) e.paso += dt * MO_PASO;
    const s = Math.sin(e.paso) * andar, c = Math.cos(e.paso) * andar;
    const pie = Math.floor(e.paso / Math.PI);
    if(andar && pie !== e.pisada){ e.pisada = pie; if(MO_POLVO) moPolvo(e.x, e.z, 30, 13, 0.7); }
    const respira = Math.sin(e.t * 2);
    const tic = Math.pow(Math.max(0, Math.sin(e.t * 0.7)), 24);   // sacudida de cabeza ocasional

    // game.js sube el modelo 6 u mientras e.atk > 0 (también en el cuadro del impacto): se compensa
    ud.cuerpo.position.y = (impacto || e.atk > 0) ? -6 : 0;
    ud.cuerpo.position.z = golpe * 4 - prep * 1.5;
    ud.cadera.position.y = 15 + Math.abs(c) * 0.9 - andar * 0.5 + respira * 0.15 - (t3 === 0 ? golpe * 2 : golpe * 0.7);
    ir(ud.cadera, 'z', s * 0.1);
    ir(ud.cadera, 'y', s * 0.12);
    ir(ud.torso, 'x', MO_ENCORVE + Math.abs(s) * 0.08 + respira * 0.025 - (t3 === 0 ? prep * 0.6 : 0) + golpe * 0.5);
    ir(ud.torso, 'y', -s * 0.18 + (t3 === 1 ? prep * 0.8 - golpe * 0.9 : 0));
    ir(ud.torso, 'z', -s * 0.07);
    ir(ud.cabeza, 'x', -0.12 - prep * 0.2 + golpe * 0.15);
    ir(ud.cabeza, 'z', 0.14 + Math.sin(e.t * 1.3) * 0.1 + tic * 0.45);
    ir(ud.cabeza, 'y', andar || prep || golpe ? 0 : Math.sin(e.t * 0.9) * 0.3);
    ir(ud.mandibula, 'x', 0.1 + Math.max(0, respira) * 0.1 + prep * 0.45 + golpe * 0.25);
    ud.piernas.forEach((p, i) => {                    // la pierna derecha se arrastra
      const guardia = enRango ? (i ? 0.25 : -0.35) : 0;
      ir(p.muslo, 'x', (i ? s * 0.4 : -s) * MO_ZANCADA + guardia);
      ir(p.rodilla, 'x', Math.max(0, i ? -c : c) * (i ? 0.25 : 0.95) + (enRango ? 0.3 : 0.05));
      ir(p.muslo, 'z', i ? 0.07 : -0.07);
    });
    ud.brazos.forEach((b, i) => {
      const lado = i ? 1 : -1;
      let x = -1.25 + Math.sin(e.t * 2.4 + i * 3) * 0.1 + (i ? -s : s) * 0.2 + (i ? 0.2 : 0);
      let z = lado * 0.12, codo = -0.25 - Math.max(0, Math.sin(e.t * 1.7 + i * 2)) * 0.15;
      if(t3 === 0){ x += -prep * 1.6 + golpe * 0.85; codo -= prep * 0.7; }                      // mazazo a dos manos
      else if(t3 === 1){ if(i){ x += -prep * 0.9 + golpe * 0.4; z += prep * 1.1 - golpe * 0.9; } // zarpazo
                         else x += prep * 0.5; codo -= prep * 0.5; }
      else { x += -golpe * 0.35; z += lado * (prep * 1 - golpe * 0.55); codo -= golpe * 0.6; }   // agarrón
      ir(b.hombro, 'x', x); ir(b.hombro, 'z', z); ir(b.codo, 'x', codo);
      ir(b.mano, 'x', -prep * 0.5 + golpe * 0.6 + Math.sin(e.t * 4 + i) * 0.1);
    });
    ojos(1 + prep * 0.5);

    if(impacto){
      const golpeY = t3 === 0 ? 30 : 24, ux = (npc.x - e.x) / (dist || 1), uz = (npc.z - e.z) / (dist || 1);
      const fin = new THREE.Vector3(npc.x - ux * 16, golpeY, npc.z - uz * 16);
      if(MO_LATIGO) for(const lado of (t3 === 1 ? [1] : [-1, 1]))
        moLatigo(new THREE.Vector3(e.x + ux * 10 - uz * lado * 5, 23, e.z + uz * 10 + ux * lado * 5), fin);
      boom(fin.x, fin.y, fin.z, 14, 0xd8c295, 0.22); moPolvo(fin.x, fin.z, 60, 24, 0.8);
      shake = Math.max(shake, 0.2);
    }
  },

  info(e){ return e.estado === 'asomando' ? 'tormenta de arena' : 'maldición antigua'; }
};
